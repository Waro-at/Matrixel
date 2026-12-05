import type { EaselEmbeddedRecipe } from './easelTypes';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function makeTextChunk(keyword: string, text: string): Uint8Array {
  const enc = new TextEncoder();
  const kb = enc.encode(keyword);
  const safe = text.replace(/[\u007f-\uffff]/g, (ch) => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));
  const vb = enc.encode(safe);
  const len = kb.length + 1 + vb.length;
  const chunk = new Uint8Array(12 + len);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, len, false);
  chunk.set([0x74, 0x45, 0x58, 0x74], 4);
  chunk.set(kb, 8);
  chunk[8 + kb.length] = 0;
  chunk.set(vb, 9 + kb.length);
  view.setUint32(8 + len, crc32(chunk.subarray(4, 8 + len)), false);
  return chunk;
}

export async function injectPngRecipeChunk(pngBlob: Blob, recipe: EaselEmbeddedRecipe): Promise<Blob> {
  const buf = new Uint8Array(await pngBlob.arrayBuffer());
  if (buf.length < 24 || buf[0] !== 0x89 || buf[1] !== 0x50) return pngBlob;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let off = 8, iend = -1;
  while (off + 8 <= buf.length) {
    const l = view.getUint32(off, false);
    const tp = String.fromCharCode(buf[off + 4], buf[off + 5], buf[off + 6], buf[off + 7]);
    if (tp === 'IEND') { iend = off; break; }
    off += 12 + l;
  }
  if (iend === -1) return pngBlob;
  const c1 = makeTextChunk('MatrixelRecipe', JSON.stringify(recipe));
  const c2 = makeTextChunk('parameters', `${recipe.compiledPrompt || recipe.userWish}\nSeed: ${recipe.seed ?? -1}, Generator: Matrixel Studio`);
  const out = new Uint8Array(buf.length + c1.length + c2.length);
  out.set(buf.subarray(0, iend), 0);
  out.set(c1, iend);
  out.set(c2, iend + c1.length);
  out.set(buf.subarray(iend), iend + c1.length + c2.length);
  return new Blob([out], { type: 'image/png' });
}

export async function extractPngRecipeFromFile(file: File): Promise<EaselEmbeddedRecipe | null> {
  try {
    if (!file.type.includes('png') && !file.name.toLowerCase().endsWith('.png')) return null;
    const buf = new Uint8Array(await file.arrayBuffer());
    if (buf.length < 24 || buf[0] !== 0x89 || buf[1] !== 0x50) return null;
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const dec = new TextDecoder('utf-8');
    let off = 8, fb: string | null = null;
    while (off + 8 <= buf.length) {
      const l = view.getUint32(off, false);
      if (off + 12 + l > buf.length) break;
      const tp = String.fromCharCode(buf[off + 4], buf[off + 5], buf[off + 6], buf[off + 7]);
      if (tp === 'tEXt') {
        const d = buf.subarray(off + 8, off + 8 + l);
        const z = d.indexOf(0);
        if (z > 0) {
          const k = dec.decode(d.subarray(0, z));
          const v = dec.decode(d.subarray(z + 1));
          if (k === 'MatrixelRecipe') {
            return JSON.parse(v.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))));
          }
          if (k === 'parameters') fb = v;
        }
      }
      if (tp === 'IEND') break;
      off += 12 + l;
    }
    if (fb) {
      const lines = fb.split('\n');
      const sm = fb.match(/Seed:\s*(\d+)/i);
      return { generator: 'PNG', userWish: lines[0] || '', seed: sm ? Number(sm[1]) : undefined };
    }
  } catch {}
  return null;
}

export async function sanitizeImageFileToBase64(file: File, stripExif = true): Promise<{ base64: string; mimeType: string }> {
  if (!stripExif) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => { const s = String(r.result || ''); res({ base64: s.slice(s.indexOf(',') + 1), mimeType: file.type || 'image/png' }); };
      r.onerror = () => rej(new Error('Lesefehler'));
      r.readAsDataURL(file);
    });
  }
  const u = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const el = new Image(); el.onload = () => res(el); el.onerror = () => rej(new Error('Dekodierfehler')); el.src = u;
    });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || 1024; c.height = img.naturalHeight || 1024;
    c.getContext('2d')!.drawImage(img, 0, 0);
    const mimeType = file.type === 'image/png' || file.type === 'image/webp' ? file.type : 'image/jpeg';
    const dUrl = c.toDataURL(mimeType, 0.95);
    return { base64: dUrl.slice(dUrl.indexOf(',') + 1), mimeType };
  } finally { URL.revokeObjectURL(u); }
}
