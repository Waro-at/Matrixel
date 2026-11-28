import { getFirebaseAuthHeaders } from '../firebase';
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
 * Keys that contain full chat histories, offline chat mirrors, or temporary drafts
 * and must be excluded from the lightweight settings backup.
 */
const EXCLUDED_LOCAL_STORAGE_PATTERNS: RegExp[] = [
  /^matrixel_conversations/i,
  /^matrixel\.conversations/i,
  /^lumina\.conversations/i,
  /^matrixel\.offlineBackupMirror/i,
  /^matrixel\.offlineMirror/i,
  /^matrixel\.draft\./i,
  /chat_history/i,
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
        'X-Requested-With': 'Matrixel',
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
  keys: Partial<Record<BackupProviderId, string>>
): Promise<number> {
  const nonEmptyEntries = Object.entries(keys).filter(
    ([provider, val]) =>
      ALLOWED_PROVIDER_SET.has(provider) && typeof val === 'string' && val.trim().length > 0
  );
  if (nonEmptyEntries.length === 0) return 0;

  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/config/import-keys', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
        'X-Requested-With': 'Matrixel',
      },
      body: JSON.stringify({
        keys: Object.fromEntries(nonEmptyEntries),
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

  // Ensure Level 3 Global Cross-Chat Memory is always included cleanly
  const globalMemory = loadGlobalMemory();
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

  if (typeof window !== 'undefined' && window.localStorage) {
    for (const [key, value] of Object.entries(payload.localStorage)) {
      if (typeof key !== 'string' || typeof value !== 'string') continue;
      if (isExcludedSettingsStorageKey(key)) continue;
      try {
        window.localStorage.setItem(key, value);
        restoredStorageCount += 1;
        if (key === GLOBAL_MEMORY_STORAGE_KEY) {
          restoredGlobalMemory = true;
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
    restoredGlobalMemory = true;
  }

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

  // b) Push keys to local server (/api/config/import-keys) so PCs/Laptops update process.env & .env
  const serverSyncedKeyCount = await pushImportedApiKeysToServer(mergedKeysToRestore);

  return {
    restoredStorageCount,
    restoredKeyCount,
    serverSyncedKeyCount,
    restoredGlobalMemory,
  };
}
