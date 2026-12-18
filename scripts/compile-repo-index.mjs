import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const t0 = Date.now();
const root = process.cwd();
const tresorDir = process.env.MATRIXEL_TRESOR_DIR || path.join(os.homedir(), 'Matrixel-Tresor');
fs.mkdirSync(tresorDir, { recursive: true });

const files = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.generated.ts')) {
      const text = fs.readFileSync(full, 'utf8');
      const lines = text.split(/\r?\n/).length;
      const classes = [...text.matchAll(/export\s+class\s+([A-Za-z0-9_]+)/g)].map((m) => m[1]);
      const exportsList = [
        ...text.matchAll(/export\s+(?:async\s+)?function\s+([A-Za-z0-9_]+)/g),
        ...text.matchAll(/export\s+const\s+([A-Za-z0-9_]+)\s*[:=]/g),
      ]
        .map((m) => m[1])
        .slice(0, 25);
      const routes = [
        ...text.matchAll(/app\.(?:get|post|put|patch|delete|use)\(\s*['"`]([^'"`]+)['"`]/g),
      ].map((m) => m[1]);

      files.push({
        path: path.relative(root, full),
        lines,
        isOop: classes.length > 0,
        overLimit: lines > 600,
        classes,
        exports: exportsList,
        routes,
      });
    }
  }
}

walk(path.join(root, 'src'));
walk(path.join(root, 'server'));

const monolithen = [...files]
  .filter((f) => f.overLimit)
  .sort((a, b) => b.lines - a.lines);

const oopDateien = files.filter((f) => f.isOop);

const modBase = path.join(root, 'src', 'modules');
const moduleOhneReadme = fs.existsSync(modBase)
  ? fs
      .readdirSync(modBase, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !fs.existsSync(path.join(modBase, d.name, 'README.md')))
      .map((d) => `src/modules/${d.name}`)
  : [];

const indexPayload = {
  generatedAt: Date.now(),
  totalFiles: files.length,
  oopFileCount: oopDateien.length,
  monolithCount: monolithen.length,
  moduleOhneReadme,
  monoliths: monolithen.map((m) => ({ path: m.path, lines: m.lines })),
  files,
};

fs.writeFileSync(
  path.join(tresorDir, 'repo-architektur-index.json'),
  JSON.stringify(indexPayload, null, 2),
  'utf8'
);

// Kompaktes Inhaltsverzeichnis (REPO_INDEX.md) im Projekt-Root erzeugen
const sortedFiles = [...files].sort((a, b) => a.path.localeCompare(b.path));
const allRoutes = sortedFiles
  .flatMap((f) => f.routes.map((r) => `- \`${r}\` → \`${f.path}\``))
  .sort();
const allClasses = sortedFiles
  .flatMap((f) => f.classes.map((c) => `- \`class ${c}\` → \`${f.path}\` (${f.lines}Z)`))
  .sort();

const mdLines = [
  "# Matrixel-OS Repo-Inhaltsverzeichnis (Auto-Build)",
  "",
  `Stand: ${new Date().toLocaleString("de-AT")} | Dateien: **${files.length}** | OOP-Dateien: **${oopDateien.length}** | Monolithen (>600Z): **${monolithen.length}**`,
  "",
  "## 1. Monolithen (> 600 Zeilen – Aufräum-Liste)",
  ...monolithen.map((m) => `- \`${m.path}\` (**${m.lines} Zeilen**)`),
  "",
  `## 2. OOP-Klassen (${allClasses.length})`,
  ...allClasses,
  "",
  `## 3. Server-API-Routen (${allRoutes.length})`,
  ...allRoutes,
  "",
  "## 4. Alle Dateien, Klassen & Exporte",
  ...sortedFiles.map((f) => {
    const tags = [];
    if (f.classes.length) tags.push("Klassen: " + f.classes.join(", "));
    if (f.exports.length) tags.push("Exporte: " + f.exports.slice(0, 12).join(", "));
    if (f.routes.length) tags.push("Routen: " + f.routes.join(", "));
    const warn = f.overLimit ? " ⚠️>600Z" : "";
    return `- \`${f.path}\` (${f.lines}Z${warn})${tags.length ? " — " + tags.join(" | ") : ""}`;
  }),
  "",
];
fs.writeFileSync(path.join(root, "REPO_INDEX.md"), mdLines.join("\n"), "utf8");

// Automatische Radar-Karte in ueber-gedaechtnis-db.json aktualisieren
const dbPath = path.join(tresorDir, 'ueber-gedaechtnis-db.json');
let db = { version: 1, updatedAt: Date.now(), cards: [] };
if (fs.existsSync(dbPath)) {
  try {
    db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
    if (!Array.isArray(db.cards)) db.cards = [];
  } catch {}
}

const topMonoText = monolithen
  .slice(0, 10)
  .map((m) => `  - ${m.path} (${m.lines} Zeilen)`)
  .join('\n');

const radarCard = {
  id: 'repo-architektur-radar',
  titel: '🧭 Live Repo-Röntgen & Architektur-Radar (Auto-Build)',
  kategorie: 'architektur',
  kurzEssenz: `${files.length} TS-Dateien (${oopDateien.length} mit OOP-Klassen, ${monolithen.length} >600Z). Details & Symbol-Suche via GET /api/memory-db/repo-search?q=...`,
  inhalt: [
    `Automatisch beim Build aktualisiert (${new Date().toLocaleString('de-AT')}):`,
    `• Gesamt: ${files.length} Code-Dateien | OOP-Klassen-Dateien: ${oopDateien.length} | Dateien > 600 Zeilen: ${monolithen.length}`,
    `• Top-10 Aufräum-Kandidaten (> 600 Zeilen):\n${topMonoText || '  - Keine!'}`,
    `• Module ohne README.md (${moduleOhneReadme.length}): ${moduleOhneReadme.join(', ') || 'Alle dokumentiert!'}`,
  ].join('\n'),
  gesperrt: false,
  immerImPrompt: true,
  updatedAt: Date.now(),
};

const existingIdx = db.cards.findIndex((c) => c.id === 'repo-architektur-radar');
if (existingIdx === -1) db.cards.push(radarCard);
else db.cards[existingIdx] = radarCard;
db.updatedAt = Date.now();
fs.writeFileSync(dbPath, JSON.stringify(db, null, 2), 'utf8');

console.log(
  `[compile-repo-index] ✓ ${files.length} Dateien (${oopDateien.length} OOP, ${monolithen.length} >600Z) in ${Date.now() - t0}ms geröntgt.`
);
