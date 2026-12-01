#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const LOC_DIR = path.join(ROOT, 'src/i18n/locales');
const LANGS = ['de','en','fr','es','it','nl','pl','pt','uk','ru','tr','ja','zh'];

let errors = 0;
const dicts = {};
for (const lg of LANGS) {
  const p = path.join(LOC_DIR, lg + '.json');
  if (!fs.existsSync(p)) { console.error('❌ Fehlt:', p); errors++; continue; }
  dicts[lg] = JSON.parse(fs.readFileSync(p, 'utf8'));
}

const masterKeys = Object.keys(dicts.de);
const varsOf = (s) => [...new Set(Array.from(String(s).matchAll(/\{(\w+)\}/g), m => m[1]))].sort().join(',');

for (const lg of LANGS) {
  const ks = Object.keys(dicts[lg]);
  if (ks.length !== masterKeys.length) {
    console.error(`❌ [${lg}] Key-Anzahl weicht ab: ${ks.length} statt ${masterKeys.length}`);
    errors++;
  }
  for (const k of masterKeys) {
    if (!(k in dicts[lg]) || typeof dicts[lg][k] !== 'string' || !dicts[lg][k].trim()) {
      console.error(`❌ [${lg}] Fehlender/leerer Key: ${k}`);
      errors++;
    } else if (varsOf(dicts[lg][k]) !== varsOf(dicts.de[k]) && varsOf(dicts[lg][k]) !== varsOf(dicts.en[k])) {
      console.error(`❌ [${lg}] Platzhalter-Abweichung bei ${k}: {${varsOf(dicts[lg][k])}} statt {${varsOf(dicts.de[k])}}`);
      errors++;
    }
  }
}

// Prüfe UI-Komponenten auf verbotene l(de, en)-Helfer
function walkUi(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'locales') walkUi(full); }
    else if (/\.(tsx)$/.test(e.name)) {
      const c = fs.readFileSync(full, 'utf8');
      if (/const\s+l\s*=\s*\(\s*de\s*:\s*string/.test(c)) {
        console.error('❌ Verbotener lokaler l(de,en)-Helfer gefunden in:', path.relative(ROOT, full));
        errors++;
      }
    }
  }
}
walkUi(path.join(ROOT, 'src'));

if (errors > 0) { console.error(`\n❌ i18n-TÜV fehlgeschlagen (${errors} Probleme).`); process.exit(1); }
console.log(`✅ i18n-TÜV bestanden: 13 Sprachen × ${masterKeys.length} Keys synchron, alle {platzhalter} intakt!`);
