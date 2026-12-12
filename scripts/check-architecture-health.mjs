#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const LOCALES_DIR = path.join(ROOT, 'src/i18n/locales');

console.log('🛡️ Matrixel Architektur- & 13-Sprachen-Wächter startet...');

const dePath = path.join(LOCALES_DIR, 'de.json');
const deData = JSON.parse(fs.readFileSync(dePath, 'utf8'));
const deKeys = Object.keys(deData);
const localeFiles = fs.readdirSync(LOCALES_DIR).filter((f) => f.endsWith('.json'));

let missingKeysCount = 0;
for (const file of localeFiles) {
  const data = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, file), 'utf8'));
  const missing = deKeys.filter((k) => !(k in data));
  if (missing.length > 0) {
    console.warn(`⚠️ [i18n] ${file}: ${missing.length} fehlende Keys!`);
    missingKeysCount += missing.length;
  }
}
if (missingKeysCount === 0) {
  console.log(`✅ [6A i18n-Wächter] Alle ${localeFiles.length} Sprachdateien sind 100% synchron (${deKeys.length} Keys)!`);
}

function walkSrc(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'i18n') walkSrc(full, out);
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      const lines = fs.readFileSync(full, 'utf8').split('\n').length;
      if (lines > 600) out.push({ lines, file: path.relative(ROOT, full) });
    }
  }
  return out;
}

const largeFiles = walkSrc(path.join(ROOT, 'src')).sort((a, b) => b.lines - a.lines);
console.log(`📏 [6B Modularitäts-Wächter] ${largeFiles.length} Dateien > 600 Zeilen (Top 5):`);
for (const item of largeFiles.slice(0, 5)) {
  console.log(`   - ${item.lines} Zeilen: ${item.file}`);
}
