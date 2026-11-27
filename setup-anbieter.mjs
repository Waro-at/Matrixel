#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_PATH = path.join(__dirname, '.env');
const ENV_EXAMPLE_PATH = path.join(__dirname, '.env.example');

const PROVIDERS = [
  {
    num: '1',
    id: 'openrouter',
    name: 'OpenRouter',
    badge: 'Einsteiger-Tipp',
    envVar: 'OPENROUTER_API_KEY',
    hint: '1 Konto für Claude, ChatGPT, DeepSeek & Qwen · Keys: https://openrouter.ai/keys',
  },
  {
    num: '2',
    id: 'gemini',
    name: 'Google Gemini',
    badge: 'Direkt',
    envVar: 'GEMINI_API_KEY',
    hint: 'Websuche, Bilder & 1M Kontext · Keys: https://aistudio.google.com/apikey',
  },
  {
    num: '3',
    id: 'anthropic',
    name: 'Anthropic (Claude)',
    badge: 'Direkt',
    envVar: 'ANTHROPIC_API_KEY',
    hint: 'Starke deutsche Texte & Code · Keys: https://console.anthropic.com/',
  },
  {
    num: '4',
    id: 'openai',
    name: 'OpenAI (ChatGPT)',
    badge: 'Direkt',
    envVar: 'OPENAI_API_KEY',
    hint: 'GPT-5, GPT-4o & o4-mini · Keys: https://platform.openai.com/api-keys',
  },
  {
    num: '5',
    id: 'mistral',
    name: 'Mistral AI (EU)',
    badge: 'EU / Paris',
    envVar: 'MISTRAL_API_KEY',
    hint: 'Europäischer Anbieter · Keys: https://console.mistral.ai/',
  },
];

function ensureEnvFile() {
  if (!fs.existsSync(ENV_PATH)) {
    if (fs.existsSync(ENV_EXAMPLE_PATH)) {
      fs.copyFileSync(ENV_EXAMPLE_PATH, ENV_PATH);
    } else {
      fs.writeFileSync(ENV_PATH, '# Matrixel Konfiguration\n', 'utf8');
    }
  }
}

function unquote(raw) {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function parseEnvValues(content) {
  const values = new Map();
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = unquote(trimmed.slice(eqIdx + 1));
    values.set(key, val);
  }
  return values;
}

function maskKey(val) {
  if (!val) return '';
  if (val.length <= 10) return '••••••••';
  return `${val.slice(0, 6)}••••${val.slice(-4)}`;
}

function updateEnvKey(envVar, newValue) {
  ensureEnvFile();
  const content = fs.readFileSync(ENV_PATH, 'utf8');
  const lines = content.split(/\r?\n/);
  const cleanVal = unquote(newValue);
  const replacement = cleanVal ? `${envVar}="${cleanVal.replace(/"/g, '\\"')}"` : `# ${envVar}=""`;

  let replaced = false;
  const nextLines = lines.map((line) => {
    const trimmed = line.trim();
    const activeMatch = trimmed.startsWith(`${envVar}=`);
    const commentedMatch =
      trimmed.startsWith(`#`) &&
      trimmed.replace(/^#\s*/, '').startsWith(`${envVar}=`);
    if (!replaced && (activeMatch || commentedMatch)) {
      replaced = true;
      return replacement;
    }
    return line;
  });

  if (!replaced && cleanVal) {
    if (nextLines.length > 0 && nextLines[nextLines.length - 1] !== '') {
      nextLines.push('');
    }
    nextLines.push(replacement);
  }

  fs.writeFileSync(ENV_PATH, `${nextLines.join('\n').replace(/\n*$/, '\n')}`, 'utf8');
}

function printHeader(title) {
  console.log('');
  console.log('====================================================');
  console.log(`  ${title}`);
  console.log('====================================================');
}

function printStatusList(values) {
  console.log('');
  for (const p of PROVIDERS) {
    const val = values.get(p.envVar) ?? '';
    const status = val
      ? `[✓ eingerichtet: ${maskKey(val)}]`
      : '[  noch offen]';
    console.log(`  ${p.num}) ${p.name.padEnd(20)} ${status} (${p.badge})`);
  }
  console.log('');
}

async function promptForProviderKey(rl, provider, existingVal) {
  console.log('');
  console.log(`--- ${provider.name} ---`);
  console.log(provider.hint);
  if (existingVal) {
    console.log(`Aktueller Schlüssel: ${maskKey(existingVal)}`);
    console.log('Neuen Schlüssel einfügen, "-" eingeben zum Entfernen, oder Enter für Abbruch.');
  } else {
    console.log('Kopierten API-Schlüssel hier einfügen und Enter drücken (Enter ohne Text = Abbruch):');
  }
  const answer = await rl.question('> ');
  const cleaned = unquote(answer);
  if (!cleaned) {
    console.log('Keine Änderung vorgenommen.');
    return false;
  }
  if (cleaned === '-' || cleaned.toLowerCase() === 'entfernen' || cleaned.toLowerCase() === 'loeschen') {
    updateEnvKey(provider.envVar, '');
    console.log(`✓ Schlüssel für ${provider.name} entfernt.`);
    return true;
  }
  updateEnvKey(provider.envVar, cleaned);
  console.log(`✓ Schlüssel für ${provider.name} sicher gespeichert (${maskKey(cleaned)}).`);
  return true;
}

async function runFirstStartWizard(rl) {
  printHeader('Willkommen bei Matrixel — Erst-Einrichtung');
  console.log('Keine Sorge: Du musst keine versteckten Dateien suchen.');
  console.log('');
  console.log('Möchtest du direkt einen Cloud-KI-Schlüssel einrichten?');
  console.log('  1) OpenRouter einrichten (Einsteiger-Tipp: Claude, ChatGPT & mehr mit 1 Konto)');
  console.log('  2) Google Gemini einrichten');
  console.log('  3) Alle 5 Anbieter anzeigen (Claude, OpenAI, Mistral, …)');
  console.log('  0) Überspringen (erst einmal nur lokal mit Ollama / LM Studio starten)');
  console.log('');

  const choice = (await rl.question('Deine Auswahl [0-3, Enter = Überspringen]: ')).trim();
  if (!choice || choice === '0') {
    console.log('');
    console.log('Alles klar! Matrixel startet im lokalen Modus.');
    console.log('Tipp: Später kannst du jederzeit "anbieter-einrichten" öffnen.');
    return;
  }

  if (choice === '1') {
    await promptForProviderKey(rl, PROVIDERS[0], '');
  } else if (choice === '2') {
    await promptForProviderKey(rl, PROVIDERS[1], '');
  } else if (choice === '3') {
    await runFullMenu(rl, true);
  }
}

async function runFullMenu(rl, isSubmenu = false) {
  if (!isSubmenu) {
    printHeader('Matrixel — Cloud-Anbieter einfach einrichten');
    console.log('Trage hier jederzeit neue Anbieter ein oder ändere bestehende.');
    console.log('Alle Schlüssel werden automatisch sicher am Server gespeichert.');
  }

  while (true) {
    ensureEnvFile();
    const content = fs.readFileSync(ENV_PATH, 'utf8');
    const values = parseEnvValues(content);
    printStatusList(values);

    const choice = (
      await rl.question('Welchen Anbieter bearbeiten? (1-5, oder 0 / Enter zum Beenden): ')
    ).trim();

    if (!choice || choice === '0') {
      break;
    }

    const provider = PROVIDERS.find((p) => p.num === choice);
    if (!provider) {
      console.log('Bitte eine Ziffer von 1 bis 5 eingeben (oder 0 zum Beenden).');
      continue;
    }

    await promptForProviderKey(rl, provider, values.get(provider.envVar) ?? '');
  }

  console.log('');
  console.log('Fertig! Falls Matrixel gerade läuft, starte es bitte einmal neu,');
  console.log('damit neue Schlüssel sofort aktiv werden.');
}

async function main() {
  const isFirstRun = process.argv.includes('--first-run');
  if (!input.isTTY || !output.isTTY) {
    ensureEnvFile();
    return;
  }

  const rl = createInterface({ input, output });
  try {
    if (isFirstRun) {
      await runFirstStartWizard(rl);
    } else {
      await runFullMenu(rl, false);
    }
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error('Einrichtungs-Fehler:', err instanceof Error ? err.message : err);
  process.exit(1);
});
