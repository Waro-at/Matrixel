export type SyncKeyScope = 'shared' | `personal:${string}` | 'local-only';

export const SYNC_E2EE_PREFIX = 'e2ee:v1:';
export const SYNC_LOCKED_TEXT =
  '🔒 [Verschlüsselter Inhalt – bitte passendes E2EE-Tresor-Passwort in den Cloud-Sync-Einstellungen eingeben]';

const DOMAIN_SALT = 'matrixel-e2ee-v1-salt';
const PBKDF2_ITERATIONS = 100_000;
const IV_BYTES = 12;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export interface E2EEJsonBox {
  __e2ee: string;
}

export function isE2EEJsonBox(val: unknown): val is E2EEJsonBox {
  return Boolean(
    val &&
      typeof val === 'object' &&
      typeof (val as { __e2ee?: unknown }).__e2ee === 'string' &&
      (val as E2EEJsonBox).__e2ee.startsWith(SYNC_E2EE_PREFIX)
  );
}

/**
 * Hält Haus-Schlüssel ("shared") und persönliche Raum-Schlüssel ("personal:<user>")
 * gleichzeitig im Speicher. Verhindert jede Schlüssel-Verwechslung bei Raumwechseln.
 */
export class SyncKeyRing {
  private enabled = false;
  private housePassphrase = '';
  private legacyFallbackPassphrase = '';
  private readonly personalPassphrases = new Map<string, string>();
  private readonly derivedCache = new Map<string, Promise<CryptoKey>>();

  public configure(params: {
    enabled: boolean;
    housePassphrase?: string;
    legacyFallbackPassphrase?: string;
    personalByUser?: Record<string, string>;
  }): void {
    this.enabled = Boolean(params.enabled);
    if (params.housePassphrase !== undefined) {
      this.housePassphrase = params.housePassphrase.trim();
    }
    if (params.legacyFallbackPassphrase !== undefined) {
      this.legacyFallbackPassphrase = params.legacyFallbackPassphrase.trim();
    }
    if (params.personalByUser) {
      for (const [uid, pass] of Object.entries(params.personalByUser)) {
        const cleanUid = uid.trim().toLowerCase();
        if (cleanUid) this.personalPassphrases.set(cleanUid, (pass || '').trim());
      }
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getEncryptionPassphrase(scope: SyncKeyScope): string {
    if (!this.enabled || scope === 'local-only') return '';
    if (scope === 'shared') {
      return this.housePassphrase || this.legacyFallbackPassphrase;
    }
    const userId = scope.slice('personal:'.length).trim().toLowerCase();
    return (
      this.personalPassphrases.get(userId) ||
      this.legacyFallbackPassphrase ||
      this.housePassphrase
    );
  }

  public getDecryptionCandidates(scope: SyncKeyScope): string[] {
    const ordered: string[] = [];
    const pushUnique = (p?: string) => {
      const clean = (p || '').trim();
      if (clean && !ordered.includes(clean)) ordered.push(clean);
    };

    if (scope === 'shared') {
      pushUnique(this.housePassphrase);
      pushUnique(this.legacyFallbackPassphrase);
      for (const p of this.personalPassphrases.values()) pushUnique(p);
    } else if (scope.startsWith('personal:')) {
      const uid = scope.slice('personal:'.length).trim().toLowerCase();
      pushUnique(this.personalPassphrases.get(uid));
      pushUnique(this.legacyFallbackPassphrase);
      pushUnique(this.housePassphrase);
    } else {
      pushUnique(this.legacyFallbackPassphrase);
      pushUnique(this.housePassphrase);
    }
    return ordered;
  }

  private async deriveKey(passphrase: string): Promise<CryptoKey> {
    const clean = passphrase.trim();
    const existing = this.derivedCache.get(clean);
    if (existing) return existing;

    const subtle = globalThis.crypto?.subtle;
    if (!subtle) {
      throw new Error('WebCrypto AES-256-GCM nicht verfügbar.');
    }
    if (this.derivedCache.size >= 8) this.derivedCache.clear();

    const promise = (async () => {
      const baseKey = await subtle.importKey(
        'raw',
        encoder.encode(clean),
        { name: 'PBKDF2' },
        false,
        ['deriveKey']
      );
      return subtle.deriveKey(
        {
          name: 'PBKDF2',
          salt: encoder.encode(DOMAIN_SALT),
          iterations: PBKDF2_ITERATIONS,
          hash: 'SHA-256',
        },
        baseKey,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
    })().catch((err) => {
      this.derivedCache.delete(clean);
      throw err;
    });

    this.derivedCache.set(clean, promise);
    return promise;
  }

  public async encryptTextForScope(plainText: string, scope: SyncKeyScope): Promise<string> {
    if (!plainText || plainText.startsWith(SYNC_E2EE_PREFIX)) return plainText;
    if (plainText.trimStart().startsWith('🔒 [E2EE') || plainText.trimStart().startsWith('🔒 [')) {
      return plainText;
    }
    const pass = this.getEncryptionPassphrase(scope);
    if (!pass) return plainText;

    const key = await this.deriveKey(pass);
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const cipherBuf = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      encoder.encode(plainText)
    );
    return `${SYNC_E2EE_PREFIX}${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuf))}`;
  }

  private async decryptOnceWithPassphrase(cipherText: string, passphrase: string): Promise<string> {
    const key = await this.deriveKey(passphrase);
    let current = cipherText;
    for (let stage = 0; stage < 3; stage++) {
      if (!current.startsWith(SYNC_E2EE_PREFIX)) break;
      const rest = current.slice(SYNC_E2EE_PREFIX.length);
      const sep = rest.indexOf(':');
      if (sep <= 0) throw new Error('Ungültiges E2EE-Format');
      const iv = base64ToBytes(rest.slice(0, sep));
      const data = base64ToBytes(rest.slice(sep + 1));
      if (iv.length !== IV_BYTES || data.length === 0) throw new Error('Ungültige E2EE-Daten');
      const plainBuf = await globalThis.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: new Uint8Array(iv) },
        key,
        new Uint8Array(data)
      );
      current = decoder.decode(plainBuf);
    }
    return current;
  }

  public async decryptTextForScope(
    raw: unknown,
    scope: SyncKeyScope
  ): Promise<{ text: string; locked: boolean; rawEncrypted?: string }> {
    if (typeof raw !== 'string' || !raw) return { text: '', locked: false };
    if (!raw.startsWith(SYNC_E2EE_PREFIX)) return { text: raw, locked: false };

    const candidates = this.getDecryptionCandidates(scope);
    for (const pass of candidates) {
      try {
        const plain = await this.decryptOnceWithPassphrase(raw, pass);
        return { text: plain, locked: false };
      } catch {
        // Nächsten Schlüssel im Schlüsselbund probieren
      }
    }
    return { text: SYNC_LOCKED_TEXT, locked: true, rawEncrypted: raw };
  }

  public async encryptJsonForScope<T>(value: T, scope: SyncKeyScope): Promise<T | E2EEJsonBox> {
    if (value === undefined || value === null) return value;
    if (isE2EEJsonBox(value)) return value;
    const pass = this.getEncryptionPassphrase(scope);
    if (!pass) return value;
    const enc = await this.encryptTextForScope(JSON.stringify(value), scope);
    return enc.startsWith(SYNC_E2EE_PREFIX) ? { __e2ee: enc } : value;
  }

  public async decryptJsonForScope<T>(
    raw: unknown,
    scope: SyncKeyScope,
    fallback: T
  ): Promise<{ value: T; locked: boolean; rawEncrypted?: unknown }> {
    if (raw === undefined || raw === null) return { value: fallback, locked: false };
    const cipherStr = isE2EEJsonBox(raw)
      ? raw.__e2ee
      : typeof raw === 'string' && raw.startsWith(SYNC_E2EE_PREFIX)
      ? raw
      : null;

    if (cipherStr) {
      const dec = await this.decryptTextForScope(cipherStr, scope);
      if (dec.locked) {
        return { value: fallback, locked: true, rawEncrypted: raw };
      }
      try {
        return { value: JSON.parse(dec.text) as T, locked: false };
      } catch {
        return { value: fallback, locked: false };
      }
    }

    if (typeof raw === 'string') {
      try {
        return { value: JSON.parse(raw) as T, locked: false };
      } catch {
        return { value: fallback, locked: false };
      }
    }
    if (typeof raw === 'object') {
      return { value: raw as T, locked: false };
    }
    return { value: fallback, locked: false };
  }
  public static async computeKeyCheckId(passphrase: string): Promise<string> {
    const clean = (passphrase || '').trim();
    if (!clean) return '';
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return '';
    const digest = await subtle.digest('SHA-256', encoder.encode(`matrixel-e2ee-check-v1:${clean}`));
    const bytes = new Uint8Array(digest);
    return `#${Array.from(bytes.slice(0, 2))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()}`;
  }

  public static async canDecryptSample(sampleCipher: string, passphrase: string): Promise<boolean> {
    const cipher = (sampleCipher || '').trim();
    const clean = (passphrase || '').trim();
    if (!cipher.startsWith(SYNC_E2EE_PREFIX) || !clean) return false;
    const probe = new SyncKeyRing();
    try {
      await probe.decryptOnceWithPassphrase(cipher, clean);
      return true;
    } catch {
      return false;
    }
  }

  public static async createSealCanary(
    ownerId: string,
    keyId: string,
    passphrase: string
  ): Promise<string> {
    const clean = (passphrase || '').trim();
    if (!clean) return '';
    const probe = new SyncKeyRing();
    probe.configure({ enabled: true, housePassphrase: clean });
    return probe.encryptTextForScope(`matrixel-seal-v1:${ownerId}:${keyId}`, 'shared');
  }
}

export const defaultSyncKeyRing = new SyncKeyRing();
