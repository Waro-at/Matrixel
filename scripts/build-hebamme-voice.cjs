const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const esbuild = require('esbuild');
const { GoogleGenAI } = require('@google/genai');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public/hebamme-audio');
const MANIFEST = path.join(ROOT, 'src/modules/hebamme/hebammeAudioManifest.generated.ts');
fs.mkdirSync(OUT_DIR, { recursive: true });

function cleanTextForSpeech(raw) {
  return String(raw || '').replace(/\[willkommen-karte\]/gi, ' ')
    .replace(/\[(?:tür|tuer|wahl|ip):[^\]]*\]/gi, ' ')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '')
    .replace(/```[a-zA-Z0-9_-]*\n?/g, '\n')
    .replace(/```/g, '')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, (_, alt) => (alt ? `Bild: ${alt}` : ''))
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/@([A-Za-zÄÖÜäöüß0-9_-]+)/g, ' At $1')
    .replace(/@/g, ' At-Zeichen ')
    .replace(/[*#_~>→↔•]+/g, ' ')
    .replace(/\p{Extended_Pictographic}/gu, ' ')
    .replace(/\uFE0F/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function loadTsModule(relPath) {
  const out = esbuild.buildSync({ entryPoints: [path.join(ROOT, relPath)], bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent', external: ['react', 'lucide-react', '@capacitor/*'] });
  const m = { exports: {} };
  new Function('require', 'module', 'exports', out.outputFiles[0].text)(require, m, m.exports);
  return m.exports;
}

function hashCleanText(clean) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < clean.length; i++) {
    const c = clean.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ (c + (i & 255)), 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

function pcmOrWavToPaddedStereoWav(rawBuf, leadSec) {
  let sr = 24000, pcmOff = 0, pcmBytes = rawBuf.length;
  if (rawBuf.length > 44 && rawBuf.toString('ascii', 0, 4) === 'RIFF') {
    let off = 12;
    while (off + 8 <= rawBuf.length) {
      const id = rawBuf.toString('ascii', off, off + 4), sz = rawBuf.readUInt32LE(off + 4);
      if (id === 'fmt ') sr = rawBuf.readUInt32LE(off + 12) || 24000;
      else if (id === 'data') { pcmOff = off + 8; pcmBytes = Math.min(sz, rawBuf.length - pcmOff); break; }
      off += 8 + sz + (sz % 2);
    }
  }
  const inSamples = Math.floor(pcmBytes / 2), leadS = Math.round(sr * leadSec), tailS = Math.round(sr * 0.30);
  const totalS = leadS + inSamples + tailS, dataSz = totalS * 4, out = Buffer.alloc(44 + dataSz);
  out.write('RIFF', 0); out.writeUInt32LE(36 + dataSz, 4); out.write('WAVE', 8); out.write('fmt ', 12);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22); out.writeUInt32LE(sr, 24);
  out.writeUInt32LE(sr * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(dataSz, 40);
  let p = 44;
  for (let i = 0; i < leadS; i++, p += 4) { const d = i % 2 === 0 ? 3 : -3; out.writeInt16LE(d, p); out.writeInt16LE(d, p + 2); }
  for (let i = 0; i < inSamples; i++, p += 4) { const s = rawBuf.readInt16LE(pcmOff + i * 2); out.writeInt16LE(s, p); out.writeInt16LE(s, p + 2); }
  for (let i = 0; i < tailS; i++, p += 4) { const d = i % 2 === 0 ? 2 : -2; out.writeInt16LE(d, p); out.writeInt16LE(d, p + 2); }
  return out;
}

function readAllGeminiKeys() {
  const keys = [];
  for (const p of ['${REPO}-Tresor/geheim-env/.env', '${REPO}-Tresor/.env', (process.env.HOME || '') + '/.config/Matrixel/.env', path.join(ROOT, '.env')]) {
    if (!fs.existsSync(p)) continue;
    const m = fs.readFileSync(p, 'utf8').match(/^GEMINI_API_KEY\s*=\s*["']?([^"'\r\n#]+)["']?/m);
    if (m && m[1] && !/DEIN_|PLACEHOLDER|YOUR_/i.test(m[1]) && !keys.includes(m[1].trim())) keys.push(m[1].trim());
  }
  return keys;
}

function writeManifest(hashes) {
  fs.writeFileSync(MANIFEST, 'export const BUNDLED_HEBAMME_MP3S = new Set<string>(' + JSON.stringify(Array.from(hashes).sort(), null, 2) + ');\n', 'utf8');
}

function applyGermanPronunciationHint(clean, lang) {
  if (lang !== 'de') return clean;
  // Verhindert englische "Mäitrixel"-Aussprache neben Lehnwörtern wie System-Prompt, ohne den Datei-Hash zu verändern!
  return clean.replace(/\bMatrixel\b/g, 'Matricksel');
}

async function synthesizeWithRetry(clean, keys, lang) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await synthesizeOne(clean, keys, lang);
      if (res) return res;
    } catch (err) {
      const msg = String(err && err.message ? err.message : err);
      const waitMs = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') ? 15000 * attempt : 4000 * attempt;
      console.log(`   ⏳ Kurze API-Atempause (Versuch ${attempt}/5, warte ${Math.round(waitMs / 1000)}s)...`);
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }
    console.log(`   ⏳ Kurze API-Atempause (Versuch ${attempt}/5, warte ${6 * attempt}s)...`);
    await new Promise((r) => setTimeout(r, 6000 * attempt));
  }
  throw new Error('TTS nach 5 Versuchen nicht erreichbar');
}

async function synthesizeOne(clean, keys, lang = 'de') {
  const ttsInput = applyGermanPronunciationHint(clean, lang);
  // Weg 1: Laufender lokaler Matrixel-Server (hat exakt denselben Key + v1alpha-Konfig wie dein Browser!)
  for (const port of [3000, 5173]) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/gemini/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Matrixel' },
        body: JSON.stringify({ text: ttsInput, voiceName: 'Kore' }),
      });
      const j = await r.json().catch(() => null);
      if (r.ok && j?.audioBase64) return { b64: j.audioBase64 };
      if (j?.error && r.status !== 404) return { err: j.error, status: r.status };
    } catch { /* Server auf diesem Port nicht aktiv */ }
  }
  // Weg 2: Direkt über @google/genai mit v1alpha
  let lastErr = 'Kein gültiger API-Key';
  for (const apiKey of keys) {
    for (const apiVersion of ['v1alpha', undefined]) {
      const ai = new GoogleGenAI(apiVersion ? { apiKey, httpOptions: { apiVersion } } : { apiKey });
      for (const model of ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts']) {
        try {
          const resp = await ai.models.generateContent({
            model, contents: ttsInput,
            config: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } },
          });
          const part = resp?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
          if (part?.inlineData?.data) return { b64: part.inlineData.data };
        } catch (e) { lastErr = e?.message || String(e); }
      }
    }
  }
  return { err: lastErr };
}

(async () => {
  const keys = readAllGeminiKeys();
  const langArg = (process.argv.find((a) => a.startsWith('--lang=')) || '--lang=de').split('=')[1];
  const buildDe = langArg === 'de' || langArg === 'all';
  const buildEn = langArg === 'en' || langArg === 'all';

  const { HEBAMME_SPEECH_PART_1, HEBAMME_SPEECH_PART_2 } = loadTsModule('src/modules/hebamme/hebammeService.ts');
  const { HEBAMME_WINDOW_TOURS } = loadTsModule('src/modules/hebamme/hebammeTourCatalog.ts');
  const { HEBAMME_SPEECH_EN_PART_1, HEBAMME_SPEECH_EN_PART_2 } = loadTsModule('src/modules/hebamme/hebammeI18n.ts');
  const { HEBAMME_STEPS_EN } = loadTsModule('src/modules/hebamme/hebammeTourEn.ts');

  const deItems = [
    { label: 'de:intro-part1', text: HEBAMME_SPEECH_PART_1, lead: 1.25, lang: 'de' },
    { label: 'de:intro-part2', text: HEBAMME_SPEECH_PART_2, lead: 0.30, lang: 'de' },
  ];
  for (const [winId, steps] of Object.entries(HEBAMME_WINDOW_TOURS)) {
    for (const s of steps) deItems.push({ label: 'de:' + winId + ':' + s.spotId, text: s.spoken, lead: s.isOverview ? 1.25 : 0.40, lang: 'de' });
  }

  const enItems = [
    { label: 'en:intro-part1', text: HEBAMME_SPEECH_EN_PART_1, lead: 1.25, lang: 'en' },
    { label: 'en:intro-part2', text: HEBAMME_SPEECH_EN_PART_2, lead: 0.30, lang: 'en' },
  ];
  for (const [k, copy] of Object.entries(HEBAMME_STEPS_EN)) {
    const isOv = k.endsWith('overview');
    enItems.push({ label: 'en:' + k, text: copy.spoken, lead: isOv ? 1.25 : 0.40, lang: 'en' });
  }

  // Alle gültigen Hashes (DE + EN) vor dem Aufräumen vormerken, damit kein Sprachpaket das andere löscht!
  const allValidHashes = new Set();
  for (const it of [...deItems, ...enItems]) {
    const clean = cleanTextForSpeech(it.text);
    if (clean) allValidHashes.add(hashCleanText(clean));
  }
  for (const f of fs.readdirSync(OUT_DIR)) {
    if (f.endsWith('.mp3') && !allValidHashes.has(f.slice(0, -4))) fs.unlinkSync(path.join(OUT_DIR, f));
  }

  const wanted = new Map();
  for (const it of [...(buildDe ? deItems : []), ...(buildEn ? enItems : [])]) {
    const clean = cleanTextForSpeech(it.text);
    if (clean) wanted.set(hashCleanText(clean), { ...it, clean });
  }

  const ready = new Set(fs.readdirSync(OUT_DIR).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)));
  writeManifest(ready);
  console.log(`🎙️ Gesamt-Sätze: ${wanted.size} | Bereits fertig: ${ready.size} | Neu zu sprechen: ${wanted.size - ready.size}`);

  let done = 0, quotaHits = 0;
  for (const [hash, it] of wanted.entries()) {
    done++;
    const mp3Path = path.join(OUT_DIR, hash + '.mp3');
    if (fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 500) continue;
    process.stdout.write(`  [${done}/${wanted.size}] ${it.label} ... `);
    let res = await synthesizeWithRetry(it.clean, keys, it.lang);
    if (!res.b64 && /429|Limit|RESOURCE_EXHAUSTED/i.test(res.err || '')) {
      process.stdout.write('(kurze Rate-Pause 8s) ... ');
      await new Promise((r) => setTimeout(r, 8000));
      res = await synthesizeWithRetry(it.clean, keys, it.lang);
    }
    if (!res.b64) {
      console.log(`⚠️ ${String(res.err || 'Fehler').slice(0, 95)}`);
      quotaHits++;
      if (quotaHits >= 3) { console.log('⏸️ Abbruch nach 3 API-Fehlern in Folge – später mit "npm run build-voice" nahtlos fortsetzen!'); break; }
      continue;
    }
    quotaHits = 0;
    const tmpWav = '/tmp/mx_tts_' + hash + '.wav';
    fs.writeFileSync(tmpWav, pcmOrWavToPaddedStereoWav(Buffer.from(res.b64, 'base64'), it.lead));
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmpWav, '-codec:a', 'libmp3lame', '-b:a', '64k', '-ac', '2', mp3Path]);
    fs.unlinkSync(tmpWav);
    ready.add(hash);
    writeManifest(ready);
    console.log(`✓ (${Math.round(fs.statSync(mp3Path).size / 1024)} KB)`);
    await new Promise((r) => setTimeout(r, 800));
  }
  console.log(`\n✅ Stand: ${ready.size}/${wanted.size} MP3-Dateien in public/hebamme-audio/ gespeichert.`);
})();
