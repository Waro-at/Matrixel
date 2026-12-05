const fs = require('fs');
const path = require('path');

const packsDir = path.join(__dirname, '..', 'src', 'designs', 'packs');
const requiredCapabilities = ['shell', 'chatRoller', 'easel', 'codeStage', 'filesystem'];
const requiredTokens = ['--mx-radius-card', '--mx-radius-btn', '--mx-card-bg', '--mx-btn-primary-bg', '--mx-roller-bg', '--mx-code-bg', '--mx-fs-tile-bg'];

const files = fs.readdirSync(packsDir).filter((f) => f.endsWith('.design.css'));
if (files.length < 4) {
  console.error('❌ Design-TÜV: Zu wenige Design-Pakete in src/designs/packs/ gefunden!');
  process.exit(1);
}

for (const file of files) {
  const content = fs.readFileSync(path.join(packsDir, file), 'utf8');
  for (const cap of requiredCapabilities) {
    if (!content.includes(cap)) {
      console.error(`❌ Design-TÜV [${file}]: Pflicht-Schicht "${cap}" fehlt im Header!`);
      process.exit(1);
    }
  }
  for (const tok of requiredTokens) {
    if (!content.includes(tok)) {
      console.error(`❌ Design-TÜV [${file}]: Pflicht-Variable "${tok}" fehlt!`);
      process.exit(1);
    }
  }
}
console.log(`✅ Design-TÜV bestanden: ${files.length} austauschbare Design-Pakete vollständig (inkl. CodeStage & Dateisystem).`);
