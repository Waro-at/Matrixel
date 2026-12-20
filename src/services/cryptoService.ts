import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import type {
  Attachment,
  ChatMessage,
  Conversation,
  ConversationMemory,
  MemorySummaryBlock,
} from '../types/chat';
import { isNativeApp } from './secureKeyStore';

export const E2EE_ENABLED_STORAGE_KEY = 'matrixel.e2ee.enabled';
export const E2EE_PASSPHRASE_STORAGE_KEY = 'matrixel.e2ee.passphrase';
export const E2EE_PREFIX = 'e2ee:v1:';
export const E2EE_LOCKED_PLACEHOLDER =
  '🔒 [Verschlüsselter Inhalt – bitte passendes E2EE-Tresor-Passwort in den Cloud-Sync-Einstellungen eingeben]';

const E2EE_DOMAIN_SALT = 'matrixel-e2ee-v1-salt';
const E2EE_PBKDF2_ITERATIONS = 100_000;
const E2EE_IV_BYTES = 12;

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
const utf8Decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;

// Schneller In-Memory-Key-Cache (einmalige PBKDF2-Ableitung pro Passphrase)
const derivedKeyCache = new Map<string, Promise<CryptoKey>>();

const e2eeConfigListeners = new Set<() => void>();

export function subscribeE2EEConfigChange(listener: () => void): () => void {
  e2eeConfigListeners.add(listener);
  return () => {
    e2eeConfigListeners.delete(listener);
  };
}

function notifyE2EEConfigChanged(): void {
  for (const listener of e2eeConfigListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors
    }
  }
}

function mirrorNativeSecureItem(key: string, value: string | null): void {
  if (!isNativeApp()) return;
  void (value !== null && value !== ''
    ? SecureStorage.setItem(key, value).catch(() => undefined)
    : SecureStorage.removeItem(key).catch(() => undefined));
}

export async function hydrateE2EEPersistentStorage(): Promise<void> {
  if (!isNativeApp() || typeof window === 'undefined') return;
  let changed = false;
  try {
    const enabledVal = await SecureStorage.getItem(E2EE_ENABLED_STORAGE_KEY);
    if (typeof enabledVal === 'string' && (enabledVal === 'true' || enabledVal === 'false')) {
      if (window.localStorage.getItem(E2EE_ENABLED_STORAGE_KEY) !== enabledVal) {
        window.localStorage.setItem(E2EE_ENABLED_STORAGE_KEY, enabledVal);
        changed = true;
      }
    }
  } catch {
    // Ignore native SecureStorage errors
  }

  try {
    const passVal = await SecureStorage.getItem(E2EE_PASSPHRASE_STORAGE_KEY);
    if (typeof passVal === 'string') {
      const cleanPass = passVal.trim();
      if (cleanPass.length > 0 && window.localStorage.getItem(E2EE_PASSPHRASE_STORAGE_KEY) !== cleanPass) {
        window.localStorage.setItem(E2EE_PASSPHRASE_STORAGE_KEY, cleanPass);
        derivedKeyCache.clear();
        changed = true;
      }
    }
  } catch {
    // Ignore native SecureStorage errors
  }

  if (changed) {
    notifyE2EEConfigChanged();
  }
}

export function getE2EEEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(E2EE_ENABLED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setE2EEEnabled(enabled: boolean): void {
  const str = enabled ? 'true' : 'false';
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(E2EE_ENABLED_STORAGE_KEY, str);
    } catch {
      // Ignore storage errors
    }
  }
  mirrorNativeSecureItem(E2EE_ENABLED_STORAGE_KEY, str);
  notifyE2EEConfigChanged();
}

export function getE2EEPassphrase(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(E2EE_PASSPHRASE_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setE2EEPassphrase(passphrase: string): void {
  const cleanPass = passphrase.trim();
  if (typeof window !== 'undefined') {
    try {
      if (cleanPass) {
        window.localStorage.setItem(E2EE_PASSPHRASE_STORAGE_KEY, cleanPass);
      } else {
        window.localStorage.removeItem(E2EE_PASSPHRASE_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }
  mirrorNativeSecureItem(E2EE_PASSPHRASE_STORAGE_KEY, cleanPass || null);
  derivedKeyCache.clear();
  notifyE2EEConfigChanged();
}

export function isE2EEActive(): boolean {
  return getE2EEEnabled() && getE2EEPassphrase().trim().length > 0;
}

export function isE2EEEncryptedValue(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(E2EE_PREFIX);
}

export function isE2EELockedPlaceholder(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    (value.startsWith('🔒 [Verschlüsselter Inhalt') || value.startsWith('🔒 [Encrypted'))
  );
}

export function hasEncryptedOrLockedPrefix(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trimStart();
  return (
    value.startsWith(E2EE_PREFIX) ||
    trimmed.startsWith(E2EE_PREFIX) ||
    value.startsWith('🔒') ||
    trimmed.startsWith('🔒') ||
    isE2EELockedPlaceholder(value)
  );
}

function getSubtleCrypto(): SubtleCrypto | null {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    return null;
  }
  return window.crypto.subtle;
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    parts.push(String.fromCharCode.apply(null, Array.from(slice)));
  }
  return btoa(parts.join(''));
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function truncateUtf8Safe(value: string, maxBytes: number): string {
  if (!value || maxBytes <= 0) return '';
  if (!utf8Encoder || value.length * 4 <= maxBytes) return value.slice(0, maxBytes);
  if (utf8Encoder.encode(value).length <= maxBytes) return value;
  let out = '';
  let bytes = 0;
  for (const ch of value) {
    const chBytes = utf8Encoder.encode(ch).length;
    if (bytes + chBytes > maxBytes) break;
    out += ch;
    bytes += chBytes;
  }
  return out;
}

async function getDerivedAesKey(passphrase: string): Promise<CryptoKey> {
  const normalizedPass = passphrase.trim();
  const subtle = getSubtleCrypto();
  if (!subtle || !utf8Encoder) {
    throw new Error('Web Crypto API (AES-256-GCM) wird in dieser Umgebung nicht unterstützt.');
  }

  const cacheKey = `${E2EE_DOMAIN_SALT}|${normalizedPass}`;
  const existing = derivedKeyCache.get(cacheKey);
  if (existing) {
    return existing;
  }

  if (derivedKeyCache.size >= 4) {
    derivedKeyCache.clear();
  }

  const keyPromise = (async () => {
    const rawKey = await subtle.importKey(
      'raw',
      utf8Encoder.encode(normalizedPass),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );

    return subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: utf8Encoder.encode(E2EE_DOMAIN_SALT),
        iterations: E2EE_PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      rawKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  })().catch((err) => {
    derivedKeyCache.delete(cacheKey);
    throw err;
  });

  derivedKeyCache.set(cacheKey, keyPromise);
  return keyPromise;
}

export async function computeE2EEKeyCheckId(passphrase: string): Promise<string> {
  const clean = passphrase.trim();
  if (!clean) return '';

  const payload = `matrixel-e2ee-check-v1:${clean}`;
  const subtle = getSubtleCrypto();
  if (subtle && utf8Encoder) {
    try {
      const digestBuf = await subtle.digest('SHA-256', utf8Encoder.encode(payload));
      const bytes = new Uint8Array(digestBuf);
      const hex =
        bytes[0].toString(16).padStart(2, '0') + bytes[1].toString(16).padStart(2, '0');
      return `#${hex.toUpperCase()}`;
    } catch {
      // Fallback below
    }
  }

  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const code = ((hash >>> 16) ^ (hash & 0xffff)) & 0xffff;
  return `#${code.toString(16).padStart(4, '0').toUpperCase()}`;
}

export async function encryptTextIfActive(plainText: string): Promise<string> {
  // ALLERERSTE PRÜFUNG: Idempotenz-Sperre – niemals bereits verschlüsselten Text doppelt verschlüsseln!
  if (typeof plainText === 'string' && plainText.startsWith('e2ee:v1:')) {
    return plainText;
  }
  if (!plainText) {
    return plainText;
  }
  if (plainText.trimStart().startsWith(E2EE_PREFIX)) {
    return plainText.trimStart();
  }
  if (isE2EELockedPlaceholder(plainText)) {
    return plainText;
  }
  if (!isE2EEActive()) {
    return plainText;
  }

  const subtle = getSubtleCrypto();
  if (!subtle || !utf8Encoder || typeof window === 'undefined' || !window.crypto?.getRandomValues) {
    return plainText;
  }

  const passphrase = getE2EEPassphrase().trim();
  if (!passphrase) {
    return plainText;
  }
  const key = await getDerivedAesKey(passphrase);
  const iv = window.crypto.getRandomValues(new Uint8Array(E2EE_IV_BYTES));
  const plainBytes = utf8Encoder.encode(plainText);
  const cipherBuf = await subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBytes);

  return `${E2EE_PREFIX}${uint8ToBase64(iv)}:${uint8ToBase64(new Uint8Array(cipherBuf))}`;
}

export const encryptText = encryptTextIfActive;

async function decryptSingleStage(
  cipherText: string,
  key: CryptoKey,
  subtle: SubtleCrypto,
  decoder: TextDecoder
): Promise<string> {
  const rest = cipherText.slice(E2EE_PREFIX.length);
  const sepIndex = rest.indexOf(':');
  if (sepIndex <= 0) {
    throw new Error('Ungültiges E2EE-Format');
  }

  const ivB64 = rest.slice(0, sepIndex);
  const cipherB64 = rest.slice(sepIndex + 1);
  if (!cipherB64) {
    throw new Error('Leere E2EE-Nutzlast');
  }

  const iv = base64ToUint8(ivB64);
  if (iv.length !== E2EE_IV_BYTES) {
    throw new Error('Ungültiger E2EE-IV');
  }

  const cipherBytes = base64ToUint8(cipherB64);
  const plainBuf = await subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(iv) },
    key,
    new Uint8Array(cipherBytes)
  );
  return decoder.decode(plainBuf);
}

const secondaryE2EEPassphrases = new Set<string>();

export function setSecondaryE2EEPassphrases(passphrases: string[]): void {
  const clean = passphrases.map((p) => (p || '').trim()).filter(Boolean);
  const prev = Array.from(secondaryE2EEPassphrases).join('\n');
  const next = clean.join('\n');
  if (prev === next) return;
  secondaryE2EEPassphrases.clear();
  for (const p of clean) secondaryE2EEPassphrases.add(p);
}

export async function decryptTextIfNeeded(maybeCipherText: string): Promise<string> {
  if (typeof maybeCipherText !== 'string' || !maybeCipherText.startsWith(E2EE_PREFIX)) {
    return maybeCipherText;
  }

  const primary = getE2EEPassphrase().trim();
  const candidates: string[] = [];
  if (primary) candidates.push(primary);
  for (const sec of secondaryE2EEPassphrases) {
    if (sec && !candidates.includes(sec)) candidates.push(sec);
  }
  if (candidates.length === 0) {
    return E2EE_LOCKED_PLACEHOLDER;
  }

  const subtle = getSubtleCrypto();
  if (!subtle || !utf8Decoder) {
    return E2EE_LOCKED_PLACEHOLDER;
  }

  for (const candidatePass of candidates) {
    try {
      const key = await getDerivedAesKey(candidatePass);
      let current = maybeCipherText;

      for (let stage = 0; stage < 3; stage += 1) {
        if (!current.startsWith(E2EE_PREFIX)) {
          break;
        }
        try {
          current = await decryptSingleStage(current, key, subtle, utf8Decoder);
        } catch (stageErr) {
          if (stage === 0) {
            throw stageErr;
          }
          break;
        }
      }
      return current;
    } catch {
      // Nächsten Schlüssel aus dem Mehr-Schlüssel-Bund probieren (z. B. Haus-Key vs. Privat-Key)
    }
  }
  return E2EE_LOCKED_PLACEHOLDER;
}

export const decryptText = decryptTextIfNeeded;

export interface E2EEWrapperObject {
  __e2ee: string;
}

export function isE2EEWrapperObject(value: unknown): value is E2EEWrapperObject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = (value as Record<string, unknown>).__e2ee;
  return typeof candidate === 'string' && candidate.startsWith(E2EE_PREFIX);
}

export function isEncryptedPayload(value: unknown): boolean {
  return isE2EEEncryptedValue(value) || isE2EEWrapperObject(value);
}

export async function encryptJsonIfActive<T>(data: T): Promise<T | E2EEWrapperObject> {
  if (data === undefined || data === null) {
    return data;
  }
  if (isE2EEWrapperObject(data)) {
    return data;
  }
  if (typeof data === 'string' && data.startsWith(E2EE_PREFIX)) {
    return { __e2ee: data };
  }
  if (!isE2EEActive()) {
    return data;
  }
  const encrypted = await encryptTextIfActive(JSON.stringify(data));
  if (isE2EEEncryptedValue(encrypted)) {
    return { __e2ee: encrypted };
  }
  return data;
}

export async function decryptJsonIfNeeded<T>(raw: unknown, fallback: T): Promise<T> {
  if (raw === undefined || raw === null) {
    return fallback;
  }
  if (isE2EEWrapperObject(raw)) {
    const decrypted = await decryptTextIfNeeded(raw.__e2ee);
    if (isE2EELockedPlaceholder(decrypted)) {
      return fallback;
    }
    try {
      return JSON.parse(decrypted) as T;
    } catch {
      return fallback;
    }
  }
  if (typeof raw === 'string') {
    if (raw.startsWith(E2EE_PREFIX)) {
      const decrypted = await decryptTextIfNeeded(raw);
      if (isE2EELockedPlaceholder(decrypted)) {
        return fallback;
      }
      try {
        return JSON.parse(decrypted) as T;
      } catch {
        return fallback;
      }
    }
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (isE2EEWrapperObject(parsed)) {
        return decryptJsonIfNeeded<T>(parsed, fallback);
      }
      return parsed as T;
    } catch {
      return fallback;
    }
  }
  if (typeof raw === 'object') {
    return raw as T;
  }
  return fallback;
}

export async function decryptTextWithStatusAsync(raw: unknown): Promise<{
  text: string;
  locked: boolean;
  rawEncrypted?: string;
}> {
  if (typeof raw !== 'string' || !raw) {
    return { text: '', locked: false };
  }
  if (!raw.startsWith(E2EE_PREFIX)) {
    return { text: raw, locked: false };
  }
  const decrypted = await decryptTextIfNeeded(raw);
  if (isE2EELockedPlaceholder(decrypted)) {
    return {
      text: E2EE_LOCKED_PLACEHOLDER,
      locked: true,
      rawEncrypted: raw,
    };
  }
  return { text: decrypted, locked: false };
}

// ============================================================================
// Strukturierte Hilfsfunktionen für Firestore-Regel-konforme Feldverschlüsselung
// ============================================================================

function defaultMemoryFallback(): ConversationMemory {
  return {
    enabled: false,
    windowSize: 20,
    chunkSize: 10,
    styleAndFacts: '',
    summaryBlocks: [],
    lastCompressedMsgIndex: 0,
  };
}

export async function encryptMemoryFieldsIfActive(
  memory: ConversationMemory
): Promise<ConversationMemory> {
  if (!isE2EEActive()) {
    return memory;
  }

  const encryptedStyle = memory.styleAndFacts
    ? memory.styleAndFacts.startsWith(E2EE_PREFIX)
      ? memory.styleAndFacts
      : await encryptTextIfActive(truncateUtf8Safe(memory.styleAndFacts, 2900))
    : '';

  const encryptedBlocks: MemorySummaryBlock[] = [];
  for (const blk of memory.summaryBlocks) {
    encryptedBlocks.push({
      ...blk,
      text: blk.text
        ? blk.text.startsWith(E2EE_PREFIX)
          ? blk.text
          : await encryptTextIfActive(truncateUtf8Safe(blk.text, 5900))
        : '',
    });
  }

  return {
    ...memory,
    styleAndFacts: encryptedStyle,
    summaryBlocks: encryptedBlocks,
  };
}

export async function decryptMemoryWithStatusAsync(raw: unknown): Promise<{
  memory?: ConversationMemory;
  locked: boolean;
  rawEncrypted?: unknown;
}> {
  if (raw === undefined || raw === null) {
    return { memory: undefined, locked: false };
  }

  let obj: unknown = raw;
  if (isE2EEWrapperObject(raw)) {
    const decryptedStr = await decryptTextIfNeeded(raw.__e2ee);
    if (isE2EELockedPlaceholder(decryptedStr)) {
      return {
        memory: defaultMemoryFallback(),
        locked: true,
        rawEncrypted: raw,
      };
    }
    try {
      obj = JSON.parse(decryptedStr);
    } catch {
      return {
        memory: defaultMemoryFallback(),
        locked: true,
        rawEncrypted: raw,
      };
    }
  } else if (typeof raw === 'string') {
    if (raw.startsWith(E2EE_PREFIX)) {
      const decryptedStr = await decryptTextIfNeeded(raw);
      if (isE2EELockedPlaceholder(decryptedStr)) {
        return {
          memory: defaultMemoryFallback(),
          locked: true,
          rawEncrypted: raw,
        };
      }
      try {
        obj = JSON.parse(decryptedStr);
      } catch {
        return {
          memory: defaultMemoryFallback(),
          locked: true,
          rawEncrypted: raw,
        };
      }
    } else {
      try {
        const parsed = JSON.parse(raw);
        if (isE2EEWrapperObject(parsed)) {
          return decryptMemoryWithStatusAsync(parsed);
        }
        obj = parsed;
      } catch {
        return { memory: defaultMemoryFallback(), locked: false };
      }
    }
  }

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { memory: defaultMemoryFallback(), locked: false };
  }
  const m = obj as Record<string, unknown>;
  if (typeof m.enabled !== 'boolean') {
    return { memory: defaultMemoryFallback(), locked: false };
  }

  let anyLocked = false;
  const rawBlocks = Array.isArray(m.summaryBlocks) ? m.summaryBlocks : [];
  const summaryBlocks: MemorySummaryBlock[] = [];
  for (let idx = 0; idx < rawBlocks.length; idx++) {
    const b = rawBlocks[idx];
    if (!b || typeof b !== 'object') continue;
    const rec = b as Record<string, unknown>;
    const rawText = typeof rec.text === 'string' ? rec.text : '';
    const textRes = rawText ? await decryptTextWithStatusAsync(rawText) : { text: '', locked: false };
    if (textRes.locked || isE2EELockedPlaceholder(textRes.text)) {
      anyLocked = true;
    }
    summaryBlocks.push({
      id: typeof rec.id === 'string' ? rec.id : `blk-${idx + 1}`,
      fromMsgIndex: typeof rec.fromMsgIndex === 'number' ? rec.fromMsgIndex : 1,
      toMsgIndex: typeof rec.toMsgIndex === 'number' ? rec.toMsgIndex : 1,
      text: textRes.text,
      updatedAt: typeof rec.updatedAt === 'number' ? rec.updatedAt : Date.now(),
    });
  }

  const rawStyle = typeof m.styleAndFacts === 'string' ? m.styleAndFacts : '';
  const styleRes = rawStyle ? await decryptTextWithStatusAsync(rawStyle) : { text: '', locked: false };
  if (styleRes.locked || isE2EELockedPlaceholder(styleRes.text)) {
    anyLocked = true;
  }

  return {
    memory: {
      enabled: m.enabled,
      windowSize: typeof m.windowSize === 'number' ? m.windowSize : 20,
      chunkSize: typeof m.chunkSize === 'number' ? m.chunkSize : 10,
      styleAndFacts: styleRes.text,
      summaryBlocks,
      lastCompressedMsgIndex:
        typeof m.lastCompressedMsgIndex === 'number' ? m.lastCompressedMsgIndex : 0,
      updatedAt: typeof m.updatedAt === 'number' ? m.updatedAt : undefined,
    },
    locked: anyLocked,
    rawEncrypted: anyLocked ? raw : undefined,
  };
}

export async function decryptMemoryObjectAsync(
  raw: unknown
): Promise<ConversationMemory | undefined> {
  const res = await decryptMemoryWithStatusAsync(raw);
  return res.memory;
}

export interface SyncAttachmentLike {
  id: string;
  name: string;
  mimeType: string;
  dataBase64?: string;
  textContent?: string;
}

export async function encryptAttachmentFieldsIfActive(
  attachments: SyncAttachmentLike[],
  options?: {
    maxNameBytes?: number;
    maxTextBytes?: number;
  }
): Promise<SyncAttachmentLike[]> {
  if (!isE2EEActive()) {
    return attachments;
  }

  const maxNameBytes = options?.maxNameBytes ?? 145;
  const maxTextBytes = options?.maxTextBytes ?? 21_000;
  const encrypted: SyncAttachmentLike[] = [];

  for (const att of attachments) {
    const rawName = att.name || 'Anhang';
    const nextItem: SyncAttachmentLike = {
      id: att.id,
      name: rawName.startsWith(E2EE_PREFIX)
        ? rawName
        : await encryptTextIfActive(truncateUtf8Safe(rawName, maxNameBytes) || 'Anhang'),
      mimeType: att.mimeType,
    };
    if (att.dataBase64) {
      nextItem.dataBase64 = att.dataBase64.startsWith(E2EE_PREFIX)
        ? att.dataBase64
        : await encryptTextIfActive(att.dataBase64);
    }
    if (att.textContent) {
      nextItem.textContent = att.textContent.startsWith(E2EE_PREFIX)
        ? att.textContent
        : await encryptTextIfActive(truncateUtf8Safe(att.textContent, maxTextBytes));
    }
    encrypted.push(nextItem);
  }

  return encrypted;
}

export async function decryptAttachmentsWithStatusAsync(raw: unknown): Promise<{
  attachments?: Attachment[];
  locked: boolean;
  rawEncrypted?: unknown;
}> {
  if (raw === undefined || raw === null) {
    return { attachments: undefined, locked: false };
  }

  let list: SyncAttachmentLike[] | null = null;
  if (isE2EEWrapperObject(raw)) {
    const decrypted = await decryptJsonIfNeeded<SyncAttachmentLike[] | null>(raw, null);
    if (!Array.isArray(decrypted)) {
      return {
        attachments: [],
        locked: true,
        rawEncrypted: raw,
      };
    }
    list = decrypted;
  } else if (typeof raw === 'string') {
    const parsed = await decryptJsonIfNeeded<SyncAttachmentLike[] | null>(raw, null);
    if (Array.isArray(parsed)) {
      list = parsed;
    } else if (raw.startsWith(E2EE_PREFIX)) {
      return {
        attachments: [],
        locked: true,
        rawEncrypted: raw,
      };
    } else {
      return { attachments: [], locked: false };
    }
  } else if (Array.isArray(raw)) {
    list = raw as SyncAttachmentLike[];
  } else {
    return { attachments: [], locked: false };
  }

  if (!list) {
    return { attachments: [], locked: false };
  }

  let anyLocked = false;
  const decryptedList: Attachment[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const nameRes = item.name
      ? await decryptTextWithStatusAsync(item.name)
      : { text: 'Anhang', locked: false };
    if (nameRes.locked || isE2EELockedPlaceholder(nameRes.text)) anyLocked = true;

    let dataBase64 = '';
    if (item.dataBase64) {
      const decBase64Res = await decryptTextWithStatusAsync(item.dataBase64);
      if (decBase64Res.locked || isE2EELockedPlaceholder(decBase64Res.text)) {
        anyLocked = true;
      } else {
        dataBase64 = decBase64Res.text;
      }
    }

    let textContent: string | undefined;
    if (item.textContent) {
      const textRes = await decryptTextWithStatusAsync(item.textContent);
      if (textRes.locked || isE2EELockedPlaceholder(textRes.text)) {
        anyLocked = true;
      }
      textContent = textRes.text;
    }

    decryptedList.push({
      id: typeof item.id === 'string' ? item.id : `att-${decryptedList.length + 1}`,
      name: nameRes.text || 'Anhang',
      mimeType: typeof item.mimeType === 'string' ? item.mimeType : 'application/octet-stream',
      dataBase64,
      previewUrl:
        typeof item.mimeType === 'string' && item.mimeType.startsWith('image/') && dataBase64
          ? `data:${item.mimeType};base64,${dataBase64}`
          : undefined,
      textContent,
    });
  }

  if (anyLocked) {
    return {
      attachments: [],
      locked: true,
      rawEncrypted: raw,
    };
  }

  return {
    attachments: decryptedList,
    locked: false,
  };
}

export async function decryptAttachmentsAsync(raw: unknown): Promise<Attachment[] | undefined> {
  const res = await decryptAttachmentsWithStatusAsync(raw);
  return res.attachments;
}

function hasEncryptedAttachmentFields(attachments?: Attachment[]): boolean {
  if (!Array.isArray(attachments) || attachments.length === 0) return false;
  return attachments.some(
    (a) =>
      isE2EEEncryptedValue(a.name) ||
      isE2EEEncryptedValue(a.dataBase64) ||
      isE2EEEncryptedValue(a.textContent)
  );
}

function hasEncryptedMemoryFields(memory?: ConversationMemory): boolean {
  if (!memory) return false;
  if (isE2EEEncryptedValue(memory.styleAndFacts)) return true;
  if (isE2EELockedPlaceholder(memory.styleAndFacts)) return true;
  return Array.isArray(memory.summaryBlocks)
    ? memory.summaryBlocks.some(
        (b) => isE2EEEncryptedValue(b.text) || isE2EELockedPlaceholder(b.text)
      )
    : false;
}

export async function reDecryptConversationsInMemory(
  conversations: Conversation[]
): Promise<{ conversations: Conversation[]; changed: boolean }> {
  let anyConvChanged = false;
  const nextConversations: Conversation[] = [];

  for (const conv of conversations) {
    let convChanged = false;
    let nextTitle = conv.title;
    let nextRawTitle = conv._rawEncryptedTitle;
    let nextPreview = conv.lastMessagePreview;
    let nextRawPreview = conv._rawEncryptedPreview;
    let nextMemory = conv.memory;
    let nextRawMemory = conv._rawEncryptedMemory;

    // 1. Title
    const rawTitleCandidate = isE2EEEncryptedValue(conv.title)
      ? conv.title
      : isE2EELockedPlaceholder(conv.title) && isE2EEEncryptedValue(conv._rawEncryptedTitle)
      ? conv._rawEncryptedTitle
      : null;

    if (rawTitleCandidate) {
      const res = await decryptTextWithStatusAsync(rawTitleCandidate);
      if (!res.locked) {
        if (nextTitle !== res.text || nextRawTitle !== undefined) {
          nextTitle = res.text;
          nextRawTitle = undefined;
          convChanged = true;
        }
      } else if (nextTitle !== E2EE_LOCKED_PLACEHOLDER || nextRawTitle !== rawTitleCandidate) {
        nextTitle = E2EE_LOCKED_PLACEHOLDER;
        nextRawTitle = rawTitleCandidate;
        convChanged = true;
      }
    }

    // 2. Preview
    const rawPreviewCandidate = isE2EEEncryptedValue(conv.lastMessagePreview)
      ? conv.lastMessagePreview
      : isE2EELockedPlaceholder(conv.lastMessagePreview) &&
        isE2EEEncryptedValue(conv._rawEncryptedPreview)
      ? conv._rawEncryptedPreview
      : null;

    if (rawPreviewCandidate) {
      const res = await decryptTextWithStatusAsync(rawPreviewCandidate);
      if (!res.locked) {
        if (nextPreview !== res.text || nextRawPreview !== undefined) {
          nextPreview = res.text;
          nextRawPreview = undefined;
          convChanged = true;
        }
      } else if (nextPreview !== E2EE_LOCKED_PLACEHOLDER || nextRawPreview !== rawPreviewCandidate) {
        nextPreview = E2EE_LOCKED_PLACEHOLDER;
        nextRawPreview = rawPreviewCandidate;
        convChanged = true;
      }
    }

    // 3. Memory
    const rawMemCandidate =
      conv._rawEncryptedMemory !== undefined
        ? conv._rawEncryptedMemory
        : hasEncryptedMemoryFields(conv.memory)
        ? conv.memory
        : undefined;

    if (rawMemCandidate !== undefined) {
      const res = await decryptMemoryWithStatusAsync(rawMemCandidate);
      if (!res.locked && res.memory) {
        nextMemory = res.memory;
        nextRawMemory = undefined;
        convChanged = true;
      } else if (res.locked && res.rawEncrypted !== undefined && nextRawMemory !== res.rawEncrypted) {
        nextRawMemory = res.rawEncrypted;
        convChanged = true;
      }
    }

    // 4. Messages (immutable map)
    let messagesChanged = false;
    const nextMessages: ChatMessage[] = [];
    for (const msg of conv.messages) {
      let msgChanged = false;
      let nextContent = msg.content;
      let nextRawContent = msg._rawEncryptedContent;
      let nextThinking = msg.thinking;
      let nextRawThinking = msg._rawEncryptedThinking;
      let nextAttachments = msg.attachments;
      let nextRawAttachments = msg._rawEncryptedAttachments;

      const rawContentCandidate = isE2EEEncryptedValue(msg.content)
        ? msg.content
        : isE2EELockedPlaceholder(msg.content) && isE2EEEncryptedValue(msg._rawEncryptedContent)
        ? msg._rawEncryptedContent
        : null;

      if (rawContentCandidate) {
        const res = await decryptTextWithStatusAsync(rawContentCandidate);
        if (!res.locked) {
          if (nextContent !== res.text || nextRawContent !== undefined) {
            nextContent = res.text;
            nextRawContent = undefined;
            msgChanged = true;
          }
        } else if (nextContent !== E2EE_LOCKED_PLACEHOLDER || nextRawContent !== rawContentCandidate) {
          nextContent = E2EE_LOCKED_PLACEHOLDER;
          nextRawContent = rawContentCandidate;
          msgChanged = true;
        }
      }

      const rawThinkingCandidate = isE2EEEncryptedValue(msg.thinking)
        ? msg.thinking
        : isE2EELockedPlaceholder(msg.thinking) && isE2EEEncryptedValue(msg._rawEncryptedThinking)
        ? msg._rawEncryptedThinking
        : null;

      if (rawThinkingCandidate) {
        const res = await decryptTextWithStatusAsync(rawThinkingCandidate);
        if (!res.locked) {
          if (nextThinking !== res.text || nextRawThinking !== undefined) {
            nextThinking = res.text;
            nextRawThinking = undefined;
            msgChanged = true;
          }
        } else if (
          nextThinking !== E2EE_LOCKED_PLACEHOLDER ||
          nextRawThinking !== rawThinkingCandidate
        ) {
          nextThinking = E2EE_LOCKED_PLACEHOLDER;
          nextRawThinking = rawThinkingCandidate;
          msgChanged = true;
        }
      }

      const rawAttCandidate =
        msg._rawEncryptedAttachments !== undefined
          ? msg._rawEncryptedAttachments
          : hasEncryptedAttachmentFields(msg.attachments)
          ? msg.attachments
          : undefined;

      if (rawAttCandidate !== undefined) {
        const res = await decryptAttachmentsWithStatusAsync(rawAttCandidate);
        if (!res.locked && res.attachments) {
          nextAttachments = res.attachments;
          nextRawAttachments = undefined;
          msgChanged = true;
        } else if (
          res.locked &&
          res.rawEncrypted !== undefined &&
          nextRawAttachments !== res.rawEncrypted
        ) {
          nextRawAttachments = res.rawEncrypted;
          msgChanged = true;
        }
      }

      if (msgChanged) {
        messagesChanged = true;
        nextMessages.push({
          ...msg,
          content: nextContent,
          _rawEncryptedContent: nextRawContent,
          thinking: nextThinking,
          _rawEncryptedThinking: nextRawThinking,
          attachments: nextAttachments,
          _rawEncryptedAttachments: nextRawAttachments,
        });
      } else {
        nextMessages.push(msg);
      }
    }

    if (convChanged || messagesChanged) {
      anyConvChanged = true;
      nextConversations.push({
        ...conv,
        title: nextTitle,
        _rawEncryptedTitle: nextRawTitle,
        lastMessagePreview: nextPreview,
        _rawEncryptedPreview: nextRawPreview,
        memory: nextMemory,
        _rawEncryptedMemory: nextRawMemory,
        messages: messagesChanged ? nextMessages : conv.messages,
      });
    } else {
      nextConversations.push(conv);
    }
  }

  return {
    conversations: anyConvChanged ? nextConversations : conversations,
    changed: anyConvChanged,
  };
}
