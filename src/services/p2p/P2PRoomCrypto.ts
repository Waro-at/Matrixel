// Matrixel P2P Sync — OOP Raum-Krypto (SHA-256 + PBKDF2/AES-GCM + Handshake-Token)
import { ROOM_WORDS_DE, type ManualHandshakeBundle } from './p2pTypes';
import { base64ToUint8, uint8ToBase64 } from './P2PAttachmentStore';

/**
 * Kompakter, standardkonformer Pure-JS SHA-256 Fallback (FIPS 180-4),
 * damit Geräte im ungesicherten HTTP-LAN (ohne crypto.subtle) exakt
 * denselben Raum-Hash berechnen wie HTTPS-/localhost-Geräte.
 */
function pureJsSha256Bytes(inputUtf8: string): Uint8Array {
  const bytes = new TextEncoder().encode(inputUtf8);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const W = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = ((W[i - 15] >>> 7) | (W[i - 15] << 25)) ^ ((W[i - 15] >>> 18) | (W[i - 15] << 14)) ^ (W[i - 15] >>> 3);
      const s1 = ((W[i - 2] >>> 17) | (W[i - 2] << 15)) ^ ((W[i - 2] >>> 19) | (W[i - 2] << 13)) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) outView.setUint32(i * 4, H[i], false);
  return out;
}

export class P2PRoomCrypto {
  public static generateRoomCode(): string {
    const word = ROOM_WORDS_DE[Math.floor(Math.random() * ROOM_WORDS_DE.length)] || 'Matrixel';
    const num = Math.floor(10 + Math.random() * 90);
    return `${word}-${num}`;
  }

  public static normalizeRoomCode(raw: string): string {
    return raw.trim().toLowerCase().replace(/\s+/g, '');
  }

  public static async sha256Hex(input: string, byteLen = 32): Promise<string> {
    const salted = `matrixel-p2p-room-v2:${input}`;
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      try {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salted));
        const arr = Array.from(new Uint8Array(digest).slice(0, byteLen));
        return arr.map((b) => b.toString(16).padStart(2, '0')).join('');
      } catch {
        // Fallback auf standardkonformes Pure-JS SHA-256
      }
    }
    const digest = pureJsSha256Bytes(salted).slice(0, byteLen);
    return Array.from(digest)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  public static async deriveRoomAesKey(normalizedRoom: string, roomHash: string): Promise<CryptoKey | null> {
    if (typeof crypto === 'undefined' || !crypto.subtle || typeof TextEncoder === 'undefined') {
      return null;
    }
    try {
      const enc = new TextEncoder();
      const baseKey = await crypto.subtle.importKey(
        'raw',
        enc.encode(`matrixel-p2p-e2e-key-v2:${normalizedRoom}`),
        'PBKDF2',
        false,
        ['deriveKey']
      );
      return await crypto.subtle.deriveKey(
        {
          name: 'PBKDF2',
          salt: enc.encode(`matrixel-p2p-salt-v2:${roomHash}`),
          iterations: 10_000,
          hash: 'SHA-256',
        },
        baseKey,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
    } catch {
      return null;
    }
  }

  public static async encryptRoomJson(key: CryptoKey | null, plainJson: string): Promise<string | null> {
    if (!key || typeof crypto === 'undefined' || !crypto.subtle) return null;
    try {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encoded = new TextEncoder().encode(plainJson);
      const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
      return `${uint8ToBase64(iv)}.${uint8ToBase64(new Uint8Array(cipherBuf))}`;
    } catch {
      return null;
    }
  }

  public static async decryptRoomJson(key: CryptoKey | null, packed: string): Promise<string | null> {
    if (!key || typeof crypto === 'undefined' || !crypto.subtle) return null;
    const dotIdx = packed.indexOf('.');
    if (dotIdx <= 0) return null;
    try {
      const iv = base64ToUint8(packed.slice(0, dotIdx));
      const cipher = base64ToUint8(packed.slice(dotIdx + 1));
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
        key,
        cipher.buffer as ArrayBuffer
      );
      return new TextDecoder().decode(plainBuf);
    } catch {
      return null;
    }
  }

  public static hexToTrackerBinaryString(hexStr: string): string {
    const clean = hexStr.slice(0, 40).padEnd(40, '0');
    let out = '';
    for (let i = 0; i < 40; i += 2) {
      out += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
    }
    return out;
  }

  public static makeFixedId(prefix = 'p', len = 20): string {
    const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let out = prefix;
    while (out.length < len) {
      out += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return out.slice(0, len);
  }

  public static encodeHandshakeToken(payload: ManualHandshakeBundle): string {
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    const b64 = uint8ToBase64(bytes);
    return `MXP2P1:${b64}`;
  }

  public static decodeHandshakeToken(rawCode: string): ManualHandshakeBundle {
    const trimmed = rawCode.trim();
    const cleaned = trimmed.startsWith('MXP2P1:') ? trimmed.slice(7).trim() : trimmed;
    const bytes = base64ToUint8(cleaned);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as ManualHandshakeBundle;
    if (!parsed || parsed.v !== 1 || !parsed.sdp || !parsed.peerId) {
      throw new Error('Ungültiger Matrixel-P2P-Verbindungscode.');
    }
    return parsed;
  }
}

export const generateRoomCode = P2PRoomCrypto.generateRoomCode;
