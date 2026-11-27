import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { isNativeApp } from './secureKeyStore';

export const APP_LOCK_ENABLED_KEY = 'matrixel.applock.enabled';
export const APP_LOCK_HASH_KEY = 'matrixel.applock.hash';
export const APP_LOCK_TIMEOUT_KEY = 'matrixel.applock.timeout';

const APP_LOCK_SALT = 'matrixel-applock-v1';

export type AppLockTimeout = 'start' | '1' | '5' | '15';

const appLockListeners = new Set<() => void>();

export function subscribeAppLockConfigChange(listener: () => void): () => void {
  appLockListeners.add(listener);
  return () => {
    appLockListeners.delete(listener);
  };
}

function notifyAppLockConfigChanged(): void {
  for (const listener of appLockListeners) {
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

export async function hydrateAppLockPersistentStorage(): Promise<void> {
  if (!isNativeApp() || typeof window === 'undefined') return;
  let changed = false;

  for (const key of [APP_LOCK_ENABLED_KEY, APP_LOCK_HASH_KEY, APP_LOCK_TIMEOUT_KEY]) {
    try {
      const val = await SecureStorage.getItem(key);
      if (typeof val === 'string' && val.length > 0) {
        if (window.localStorage.getItem(key) !== val) {
          window.localStorage.setItem(key, val);
          changed = true;
        }
      }
    } catch {
      // Ignore SecureStorage errors
    }
  }

  if (changed) {
    notifyAppLockConfigChanged();
  }
}

function encodeUtf8Fallback(str: string): Uint8Array<ArrayBuffer> {
  if (typeof TextEncoder !== 'undefined') {
    const encoded = new TextEncoder().encode(str);
    return new Uint8Array(encoded);
  }
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const low = str.charCodeAt(++i);
      code = 0x10000 + (((code & 0x3ff) << 10) | (low & 0x3ff));
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

/**
 * Deterministischer SHA-256-Fallback in reinem TypeScript (falls window.crypto.subtle
 * in unsicheren HTTP-LAN-Kontexten nicht verfügbar ist).
 */
function sha256HexFallback(input: string): string {
  const bytes = encodeUtf8Fallback(input);
  const k = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h[0];
    let b = h[1];
    let c = h[2];
    let d = h[3];
    let e = h[4];
    let f = h[5];
    let g = h[6];
    let hh = h[7];

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + k[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  return Array.from(h)
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('');
}

export async function hashAppLockSecret(secret: string): Promise<string> {
  const salted = `${APP_LOCK_SALT}:${secret}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    try {
      const digest = await window.crypto.subtle.digest('SHA-256', encodeUtf8Fallback(salted));
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fall back to synchronous SHA-256
    }
  }
  return sha256HexFallback(salted);
}

export function getAppLockEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(APP_LOCK_ENABLED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setAppLockEnabled(enabled: boolean): void {
  const str = enabled ? 'true' : 'false';
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(APP_LOCK_ENABLED_KEY, str);
    } catch {
      // Ignore storage errors
    }
  }
  mirrorNativeSecureItem(APP_LOCK_ENABLED_KEY, str);
  notifyAppLockConfigChanged();
}

export function getAppLockHash(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(APP_LOCK_HASH_KEY) || '';
  } catch {
    return '';
  }
}

export function hasAppLockHash(): boolean {
  return getAppLockHash().trim().length > 0;
}

export function isAppLockActive(): boolean {
  return getAppLockEnabled() && hasAppLockHash();
}

export function shouldStartLocked(): boolean {
  return isAppLockActive();
}

export async function setAppLockSecret(secret: string): Promise<void> {
  const trimmed = secret;
  if (!trimmed) {
    throw new Error('Bitte ein Passwort oder eine PIN eingeben.');
  }
  const hash = await hashAppLockSecret(trimmed);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(APP_LOCK_HASH_KEY, hash);
    } catch {
      // Ignore storage errors
    }
  }
  mirrorNativeSecureItem(APP_LOCK_HASH_KEY, hash);
  notifyAppLockConfigChanged();
}

export async function verifyAppLockSecret(secret: string): Promise<boolean> {
  const storedHash = getAppLockHash().trim();
  if (!storedHash) return false;
  const candidateHash = await hashAppLockSecret(secret);
  if (candidateHash.length !== storedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < candidateHash.length; i++) {
    diff |= candidateHash.charCodeAt(i) ^ storedHash.charCodeAt(i);
  }
  return diff === 0;
}

export function getAppLockTimeout(): AppLockTimeout {
  if (typeof window === 'undefined') return 'start';
  try {
    const raw = window.localStorage.getItem(APP_LOCK_TIMEOUT_KEY);
    if (raw === '1' || raw === '5' || raw === '15' || raw === 'start') {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'start';
}

export function setAppLockTimeout(timeout: AppLockTimeout): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(APP_LOCK_TIMEOUT_KEY, timeout);
    } catch {
      // Ignore storage errors
    }
  }
  mirrorNativeSecureItem(APP_LOCK_TIMEOUT_KEY, timeout);
  notifyAppLockConfigChanged();
}

export function resetLocalDeviceDataForForgottenLock(): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.clear();
    } catch {
      // Ignore storage errors
    }
  }
  mirrorNativeSecureItem(APP_LOCK_ENABLED_KEY, null);
  mirrorNativeSecureItem(APP_LOCK_HASH_KEY, null);
  mirrorNativeSecureItem(APP_LOCK_TIMEOUT_KEY, null);
  notifyAppLockConfigChanged();
}
