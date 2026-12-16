const fs = require('fs');
const path = require('path');

const packsDir = path.join(__dirname, '..', 'src', 'designs', 'packs');
const registryPath = path.join(__dirname, '..', 'src', 'designs', 'designRegistry.ts');

const REQUIRED_CAPABILITIES = ['shell', 'chatRoller', 'easel', 'codeStage', 'filesystem'];
const REQUIRED_TOKENS = [
  '--mx-font-sans',
  '--mx-font-mono',
  '--mx-selection-bg',
  '--mx-selection-fg',
  '--mx-tooltip-bg',
  '--mx-tooltip-fg',
  '--mx-tooltip-border',
  '--mx-tooltip-radius',
  '--mx-tooltip-shadow',
  '--mx-divider',
  '--mx-scrollbar-thumb',
  '--mx-radius-card',
  '--mx-radius-btn',
  '--mx-radius-icon',
  '--mx-radius-modal',
  '--mx-card-bg',
  '--mx-btn-primary-bg',
  '--mx-roller-bg',
  '--mx-code-bg',
  '--mx-code-fg',
  '--mx-code-header-bg',
  '--mx-code-border',
  '--mx-fs-tile-bg',
  '--mx-menu-bg',
  '--mx-menu-border',
  '--mx-menu-radius',
  '--mx-menu-shadow',
  '--mx-menuitem-radius',
];

const files = fs.readdirSync(packsDir).filter((f) => f.endsWith('.design.css'));
if (files.length < 10) {
  console.error(`❌ Design-TÜV: Zu wenige Design-Pakete in src/designs/packs/ gefunden (${files.length} statt mind. 10)!`);
  process.exit(1);
}

if (fs.existsSync(registryPath)) {
  const registryContent = fs.readFileSync(registryPath, 'utf8');
  const listMatch = registryContent.match(/BUILT_IN_ID_LIST[\s\S]*?=\s*\[([\s\S]*?)\]/);
  if (listMatch) {
    const registeredIds = [...listMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    for (const id of registeredIds) {
      const expectedFile = `${id}.design.css`;
      if (!files.includes(expectedFile)) {
        console.error(`❌ Design-TÜV: Registriertes Design "${id}" besitzt keine Datei src/designs/packs/${expectedFile}!`);
        process.exit(1);
      }
    }
  }
}

for (const file of files) {
  const designId = file.replace(/\.design\.css$/, '');
  const content = fs.readFileSync(path.join(packsDir, file), 'utf8');

  for (const cap of REQUIRED_CAPABILITIES) {
    if (!content.includes(cap)) {
      console.error(`❌ Design-TÜV [${file}]: Pflicht-Schicht "${cap}" fehlt im Header!`);
      process.exit(1);
    }
  }

  const lightSelector = `html[data-design="${designId}"]`;
  const darkSelector = `html.dark[data-design="${designId}"]`;

  if (!content.includes(lightSelector)) {
    console.error(`❌ Design-TÜV [${file}]: Hell-Block '${lightSelector}' fehlt!`);
    process.exit(1);
  }
  if (!content.includes(darkSelector)) {
    console.error(`❌ Design-TÜV [${file}]: Dunkel-Block '${darkSelector}' fehlt!`);
    process.exit(1);
  }

  for (const tok of REQUIRED_TOKENS) {
    if (!content.includes(tok)) {
      console.error(`❌ Design-TÜV [${file}]: Pflicht-Variable "${tok}" fehlt!`);
      process.exit(1);
    }
  }
}

console.log(
  `✅ Design-TÜV bestanden: ${files.length} austauschbare Design-Pakete vollständig geprüft (${REQUIRED_TOKENS.length} Pflicht-Tokens, Hell- & Dunkel-Blöcke, CodeStage & Dateisystem).`
);
