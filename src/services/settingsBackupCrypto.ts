import { STORAGE_KEYS } from '../app/appConfigHelpers';
import { getFirebaseAuthHeaders } from '../firebase';
import {
  getSupabaseConfigInfo,
  loadSupabaseServerConfig,
  SUPABASE_ANON_KEY_STORAGE_KEY,
  SUPABASE_URL_STORAGE_KEY,
} from '../supabase';
import {
  loadStateFromLocalVault,
  syncRestoredSettingsToVaultV2,
} from './localDiskVault';
import {
  GLOBAL_MEMORY_STORAGE_KEY,
  loadGlobalMemory,
  saveGlobalMemory,
  type GlobalCrossChatMemory,
} from './memoryService';
import { getApiKey, isNativeApp, setApiKey } from './secureKeyStore';

export const SETTINGS_BACKUP_FORMAT = 'matrixel-encrypted-settings-v1' as const;
export const SETTINGS_BACKUP_FILENAME = 'matrixel-tresor-config.enc.json';

const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTE_LENGTH = 16;
const IV_BYTE_LENGTH = 12;

const BACKUP_PROVIDER_IDS = [
  'gemini',
  'openai',
  'anthropic',
  'openrouter',
  'mistral',
] as const;

type BackupProviderId = (typeof BACKUP_PROVIDER_IDS)[number];

const ALLOWED_PROVIDER_SET = new Set<string>(BACKUP_PROVIDER_IDS);
const DANGEROUS_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Keys that contain full chat histories, device-unique identifiers, ephemeral session locks,
 * or temporary build caches and must be excluded so devices never clone each other's identity.
 */
const EXCLUDED_LOCAL_STORAGE_PATTERNS: RegExp[] = [
  /^matrixel_conversations/i,
  /^matrixel\.conversations/i,
  /^lumina\.conversations/i,
  /^matrixel\.offlineBackupMirror/i,
  /^matrixel\.offlineMirror/i,
  /^matrixel\.draft\./i,
  /chat_history/i,
  // Device-unique ID (prevents twin-device collisions in P2P / conference rooms!)
  /^matrixel[_.]device[_.]id/i,
  // Local chat-ID pointers & per-chat model overrides tied to local chat IDs
  /^matrixel_last_active_chat_id/i,
  /^matrixel\.deviceChatConfigs/i,
  // Ephemeral P2P session state (room code & AI persona mode ARE kept!)
  /^matrixel_p2p_is_host/i,
  /p2p[_.]bound[_.]conv/i,
  /p2p[_.]last[_.]active/i,
  // Temporary Workbench build logs, live bridge & per-project card caches
  /^matrixel_wb_forge_results/i,
  /^matrixel\.wb\.cards\./i,
  /^matrixel\.wb\.mobileModified\./i,
  /^matrixel[_.]workbench[_.]bridge/i,
  /^matrixel[_.]workbench[_.]context/i,
  // Ephemeral prompt-cache timestamps, quota mute timers & browser OAuth tokens
  /warm[_.]map/i,
  /quota[_.]mute/i,
  /^sb-.*-auth-token/i,
  /^firebase:authUser:/i,
  /^firebase:host:/i,
];

export interface EncryptedSettingsEnvelope {
  format: typeof SETTINGS_BACKUP_FORMAT;
  salt: string;
  iv: string;
  ciphertext: string;
  createdAt: string;
}

export interface SettingsBackupPayload {
  version: 2;
  exportedAt: string;
  localStorage: Record<string, string>;
  apiKeys: Partial<Record<BackupProviderId, string>>;
  secureApiKeys?: Partial<Record<BackupProviderId, string>>;
  globalMemory?: GlobalCrossChatMemory;
  vaultSettings?: Record<string, unknown>;
}

export interface RestoreSettingsResult {
  restoredStorageCount: number;
  restoredKeyCount: number;
  serverSyncedKeyCount: number;
  restoredGlobalMemory: boolean;
}

export function isExcludedSettingsStorageKey(key: string): boolean {
  if (!key || DANGEROUS_OBJECT_KEYS.has(key)) return true;
  return EXCLUDED_LOCAL_STORAGE_PATTERNS.some((pattern) => pattern.test(key));
}

function getLocalAccessHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'X-Requested-With': 'Matrixel' };
  try {
    const accessKey =
      window.localStorage.getItem('matrixel.localAccessKey') ||
      window.localStorage.getItem('lumina.localAccessKey') ||
      '';
    if (accessKey.trim()) {
      headers['X-Matrixel-Access-Key'] = accessKey.trim();
    }
  } catch {
    // Ignore storage read errors
  }
  return headers;
}

function assertWebCryptoAvailable(): SubtleCrypto {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('WEB_CRYPTO_UNAVAILABLE');
  }
  return crypto.subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(view: Uint8Array): ArrayBuffer {
  return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer;
}

async function deriveAes256GcmKey(
  password: string,
  salt: Uint8Array,
  usage: KeyUsage[]
): Promise<CryptoKey> {
  const subtle = assertWebCryptoAvailable();
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    usage
  );
}

async function fetchServerExportedApiKeys(): Promise<Partial<Record<BackupProviderId, string>>> {
  if (isNativeApp()) return {};
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/config/export-keys', {
      method: 'GET',
      headers: {
        ...authHeaders,
        ...getLocalAccessHeaders(),
      },
      cache: 'no-store',
    });
    if (!res.ok) return {};
    const data = (await res.json().catch(() => null)) as {
      keys?: Record<string, unknown>;
    } | null;
    if (!data?.keys || typeof data.keys !== 'object' || Array.isArray(data.keys)) {
      return {};
    }
    const result: Partial<Record<BackupProviderId, string>> = {};
    for (const provider of BACKUP_PROVIDER_IDS) {
      const val = data.keys[provider];
      if (typeof val === 'string' && val.trim().length > 0) {
        result[provider] = val.trim();
      }
    }
    return result;
  } catch {
    return {};
  }
}

async function pushImportedApiKeysToServer(
  keys: Partial<Record<BackupProviderId, string>>,
  supabaseConfig?: { url?: string; anonKey?: string }
): Promise<number> {
  if (isNativeApp()) return 0;
  const nonEmptyEntries = Object.entries(keys).filter(
    ([provider, val]) =>
      ALLOWED_PROVIDER_SET.has(provider) && typeof val === 'string' && val.trim().length > 0
  );
  const hasSupabase = Boolean(supabaseConfig?.url && supabaseConfig?.anonKey);
  if (nonEmptyEntries.length === 0 && !hasSupabase) return 0;

  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/config/import-keys', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
        ...getLocalAccessHeaders(),
      },
      body: JSON.stringify({
        keys: Object.fromEntries(nonEmptyEntries),
        ...(hasSupabase ? { supabaseConfig } : {}),
      }),
    });
    if (!res.ok) return 0;
    const data = (await res.json().catch(() => null)) as {
      importedCount?: number;
    } | null;
    return typeof data?.importedCount === 'number'
      ? data.importedCount
      : nonEmptyEntries.length;
  } catch {
    return 0;
  }
}

export async function collectSettingsBackupPayload(): Promise<SettingsBackupPayload> {
  const collectedStorage: Record<string, string> = Object.create(null);

  if (typeof window !== 'undefined' && window.localStorage) {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key || isExcludedSettingsStorageKey(key)) continue;
      const value = window.localStorage.getItem(key);
      if (typeof value === 'string') {
        collectedStorage[key] = value;
      }
    }
  }

  // Optional: falls Supabase in PC-.env hinterlegt ist, sauber mitnehmen (im reinen Lokal-Modus bleibt es leer!)
  if (!isNativeApp()) {
    try {
      await loadSupabaseServerConfig();
      const sbCfg = getSupabaseConfigInfo();
      if (sbCfg.url && sbCfg.anonKey) {
        if (!collectedStorage[SUPABASE_URL_STORAGE_KEY]) {
          collectedStorage[SUPABASE_URL_STORAGE_KEY] = sbCfg.url;
        }
        if (!collectedStorage[SUPABASE_ANON_KEY_STORAGE_KEY]) {
          collectedStorage[SUPABASE_ANON_KEY_STORAGE_KEY] = sbCfg.anonKey;
        }
      }
    } catch {
      // Offline / Lokal-Modus -> völlig okay!
    }
  }

  // Lokalen Vault v2 abgleichen (besonders wichtig im 100 % lokalen Offline-Modus!)
  let vaultSettings: Record<string, unknown> | undefined;
  let globalMemory = loadGlobalMemory();
  try {
    const vaultSnap = await loadStateFromLocalVault();
    if (vaultSnap?.settings && typeof vaultSnap.settings === 'object' && !Array.isArray(vaultSnap.settings)) {
      vaultSettings = vaultSnap.settings as Record<string, unknown>;
      if (!collectedStorage[STORAGE_KEYS.settings]) {
        collectedStorage[STORAGE_KEYS.settings] = JSON.stringify(vaultSettings);
      }
    }
    const hasLocalMemContent = Boolean(
      globalMemory.coreEssence?.trim() ||
      globalMemory.architectureDirective?.trim() ||
      globalMemory.projectStenogram?.trim() ||
      (globalMemory.pinnedBlocks && globalMemory.pinnedBlocks.length > 0)
    );
    if (!hasLocalMemContent && vaultSnap?.globalMemory && typeof vaultSnap.globalMemory === 'object') {
      globalMemory = vaultSnap.globalMemory as GlobalCrossChatMemory;
    }
  } catch {
    // Ignore vault read errors
  }

  if (!collectedStorage[GLOBAL_MEMORY_STORAGE_KEY]) {
    collectedStorage[GLOBAL_MEMORY_STORAGE_KEY] = JSON.stringify(globalMemory);
  }

  // Collect API keys from both local SecureStorage and (on Desktop/Web) local server .env
  const serverKeys = await fetchServerExportedApiKeys();
  const mergedKeys: Partial<Record<BackupProviderId, string>> = Object.create(null);

  for (const provider of BACKUP_PROVIDER_IDS) {
    if (serverKeys[provider]) {
      mergedKeys[provider] = serverKeys[provider];
    }
    try {
      const storedKey = await getApiKey(provider);
      if (typeof storedKey === 'string' && storedKey.trim().length > 0) {
        mergedKeys[provider] = storedKey.trim();
      }
    } catch {
      // Ignore unavailable keystore provider on web / locked environment
    }
  }

  const normalizedKeys = { ...mergedKeys };

  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    localStorage: { ...collectedStorage },
    apiKeys: normalizedKeys,
    secureApiKeys: normalizedKeys,
    globalMemory,
    ...(vaultSettings ? { vaultSettings } : {}),
  };
}

export async function encryptSettingsBackup(
  password: string
): Promise<EncryptedSettingsEnvelope> {
  const trimmedPassword = password.trim();
  if (!trimmedPassword) {
    throw new Error('EMPTY_PASSWORD');
  }

  const subtle = assertWebCryptoAvailable();
  const payload = await collectSettingsBackupPayload();
  const plaintextBytes = new TextEncoder().encode(JSON.stringify(payload));

  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTE_LENGTH));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTE_LENGTH));
  const aesKey = await deriveAes256GcmKey(trimmedPassword, salt, ['encrypt']);

  const encryptedBuffer = await subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    aesKey,
    plaintextBytes
  );

  return {
    format: SETTINGS_BACKUP_FORMAT,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuffer)),
    createdAt: new Date().toISOString(),
  };
}

export async function decryptAndRestoreSettingsBackup(
  rawFileText: string,
  password: string
): Promise<RestoreSettingsResult> {
  const trimmedPassword = password.trim();
  if (!trimmedPassword) {
    throw new Error('EMPTY_PASSWORD');
  }

  let parsedEnvelope: unknown;
  try {
    parsedEnvelope = JSON.parse(rawFileText);
  } catch {
    throw new Error('INVALID_FORMAT');
  }

  if (
    !parsedEnvelope ||
    typeof parsedEnvelope !== 'object' ||
    Array.isArray(parsedEnvelope)
  ) {
    throw new Error('INVALID_FORMAT');
  }

  const envelope = parsedEnvelope as Partial<EncryptedSettingsEnvelope>;
  if (
    envelope.format !== SETTINGS_BACKUP_FORMAT ||
    typeof envelope.salt !== 'string' ||
    typeof envelope.iv !== 'string' ||
    typeof envelope.ciphertext !== 'string' ||
    !envelope.salt ||
    !envelope.iv ||
    !envelope.ciphertext
  ) {
    throw new Error('INVALID_FORMAT');
  }

  let salt: Uint8Array;
  let iv: Uint8Array;
  let ciphertext: Uint8Array;
  try {
    salt = base64ToBytes(envelope.salt);
    iv = base64ToBytes(envelope.iv);
    ciphertext = base64ToBytes(envelope.ciphertext);
  } catch {
    throw new Error('INVALID_FORMAT');
  }

  if (salt.length < 8 || iv.length !== IV_BYTE_LENGTH || ciphertext.length < 16) {
    throw new Error('INVALID_FORMAT');
  }

  const subtle = assertWebCryptoAvailable();
  const aesKey = await deriveAes256GcmKey(trimmedPassword, salt, ['decrypt']);

  let decryptedBuffer: ArrayBuffer;
  try {
    decryptedBuffer = await subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      aesKey,
      toArrayBuffer(ciphertext)
    );
  } catch {
    throw new Error('DECRYPT_FAILED');
  }

  let parsedPayload: unknown;
  try {
    const decodedText = new TextDecoder().decode(decryptedBuffer);
    parsedPayload = JSON.parse(decodedText);
  } catch {
    throw new Error('INVALID_PAYLOAD');
  }

  if (
    !parsedPayload ||
    typeof parsedPayload !== 'object' ||
    Array.isArray(parsedPayload)
  ) {
    throw new Error('INVALID_PAYLOAD');
  }

  const payload = parsedPayload as Partial<SettingsBackupPayload>;
  if (
    !payload.localStorage ||
    typeof payload.localStorage !== 'object' ||
    Array.isArray(payload.localStorage)
  ) {
    throw new Error('INVALID_PAYLOAD');
  }

  let restoredStorageCount = 0;
  let restoredGlobalMemory = false;
  let parsedRestoredSettings: unknown = payload.vaultSettings;
  let parsedRestoredGlobalMemory: GlobalCrossChatMemory | undefined = undefined;

  if (typeof window !== 'undefined' && window.localStorage) {
    for (const [key, value] of Object.entries(payload.localStorage)) {
      if (typeof key !== 'string' || typeof value !== 'string') continue;
      if (isExcludedSettingsStorageKey(key)) continue;
      try {
        window.localStorage.setItem(key, value);
        restoredStorageCount += 1;
        if (key === STORAGE_KEYS.settings) {
          try {
            parsedRestoredSettings = JSON.parse(value);
          } catch {
            // Keep raw if unparseable
          }
        }
        if (key === GLOBAL_MEMORY_STORAGE_KEY) {
          restoredGlobalMemory = true;
          try {
            parsedRestoredGlobalMemory = JSON.parse(value) as GlobalCrossChatMemory;
          } catch {
            // Handled below via payload.globalMemory
          }
        }
      } catch {
        // Skip entries if browser storage quota rejects a single key
      }
    }
  }

  if (
    payload.globalMemory &&
    typeof payload.globalMemory === 'object' &&
    !Array.isArray(payload.globalMemory)
  ) {
    saveGlobalMemory(payload.globalMemory);
    parsedRestoredGlobalMemory = payload.globalMemory;
    restoredGlobalMemory = true;
  }

  // WICHTIG FÜR DEN 100 % LOKALEN MODUS (VAULT V2):
  // Vor dem App-Reload direkt in Vault v2 schreiben, damit Vault v2 nichts mit alten Werten überschreibt!
  await syncRestoredSettingsToVaultV2({
    settings: parsedRestoredSettings,
    globalMemory: parsedRestoredGlobalMemory,
  });

  // Merge apiKeys (v2) and secureApiKeys (v1 backwards compatibility)
  const mergedKeysToRestore: Partial<Record<BackupProviderId, string>> = {};
  const keySources = [payload.secureApiKeys, payload.apiKeys];
  for (const source of keySources) {
    if (!source || typeof source !== 'object' || Array.isArray(source)) continue;
    for (const [provider, apiKey] of Object.entries(source)) {
      if (!ALLOWED_PROVIDER_SET.has(provider)) continue;
      if (typeof apiKey !== 'string' || !apiKey.trim()) continue;
      mergedKeysToRestore[provider as BackupProviderId] = apiKey.trim();
    }
  }

  // a) Save every key to local SecureStorage (instant restore on Android smartphones & tablets)
  let restoredKeyCount = 0;
  for (const [provider, apiKey] of Object.entries(mergedKeysToRestore)) {
    if (!apiKey) continue;
    try {
      const saved = await setApiKey(provider as BackupProviderId, apiKey);
      if (saved) {
        restoredKeyCount += 1;
      }
    } catch {
      // Ignore keystore write failure on non-native environments
    }
  }

  // b) Push keys (+ optional Supabase config if present) to local server (/api/config/import-keys)
  const restoredSbUrl = payload.localStorage[SUPABASE_URL_STORAGE_KEY];
  const restoredSbKey = payload.localStorage[SUPABASE_ANON_KEY_STORAGE_KEY];
  const serverSyncedKeyCount = await pushImportedApiKeysToServer(
    mergedKeysToRestore,
    restoredSbUrl && restoredSbKey ? { url: restoredSbUrl, anonKey: restoredSbKey } : undefined
  );

  return {
    restoredStorageCount,
    restoredKeyCount,
    serverSyncedKeyCount,
    restoredGlobalMemory,
  };
}
