#!/usr/bin/env node
/**
 * Vollautomatischer Verdichter für das unsichtbare Matrixel-System-Gedächtnis (Ebene 0).
 * Liest docs/HANDBUCH_MATRIXEL.md ein und erzeugt daraus bei jedem Build:
 *  1) Einen kompakten, 100 % Cache-stabilen Inhaltsverzeichnis-Gedächtnisblock (SYSTEM_MANUAL_TOC_BLOCK)
 *  2) Alle ungekürzten Detail-Karten (SYSTEM_MANUAL_CARDS) zum gezielten Nachblättern bei Nutzerfragen.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC_MD = path.join(ROOT, 'docs', 'HANDBUCH_MATRIXEL.md');
const OUT_TS = path.join(ROOT, 'src', 'modules', 'hebamme', 'systemManualMemory.generated.ts');

if (!fs.existsSync(SRC_MD)) {
  console.warn('[compile-manual] Warnung: docs/HANDBUCH_MATRIXEL.md nicht gefunden – behalte bestehenden Stand.');
  process.exit(0);
}

const md = fs.readFileSync(SRC_MD, 'utf8');
const lines = md.split('\n');

const cards = [];
let currentChapter = 'Grundlagen & Übersicht';
let cur = {
  id: '0.0',
  chapter: currentChapter,
  title: 'Matrixel Grundprinzip & KI-Lotsen-Rolle',
  lines: [],
};

function flushCard() {
  const body = cur.lines.join('\n').trim();
  if (body.length < 40) return;
  // Extrahiere Schlüsselbegriffe aus Überschrift + fettgedruckten/Backtick-Begriffen
  const kwSet = new Set();
  const titleWords = (cur.chapter + ' ' + cur.title)
    .toLowerCase()
    .replace(/[^a-zäöüß0-9\s-]/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  titleWords.forEach((w) => kwSet.add(w));

  const codeMatches = body.match(/`([^\n`]{2,40})`/g) || [];
  for (const cm of codeMatches.slice(0, 25)) {
    const clean = cm.replace(/`/g, '').toLowerCase().trim();
    if (clean.length >= 3) kwSet.add(clean);
  }

  // Erste prägnante Zeile als Steno-Kurzbeschreibung für das Inhaltsverzeichnis
  const summaryLine =
    cur.lines
      .map((l) => l.replace(/^[#*\s>-]+/, '').replace(/`/g, '').trim())
      .find((l) => l.length > 25 && !l.startsWith('KAPITEL') && !/^[0-9]+\.[0-9]+/.test(l)) ||
    cur.title;

  cards.push({
    id: cur.id,
    chapter: cur.chapter,
    title: cur.title,
    summary: summaryLine.slice(0, 145),
    keywords: Array.from(kwSet).slice(0, 35),
    content: body.slice(0, 14000),
  });
}

for (const line of lines) {
  const trimmed = line.trim();
  if (/^#\s+(KAPITEL\s+\d+|ERGÄNZUNG)/i.test(trimmed)) {
    flushCard();
    currentChapter = trimmed.replace(/^#+\s*/, '').trim();
    cur = {
      id: 'kap_' + (cards.length + 1),
      chapter: currentChapter,
      title: currentChapter,
      lines: [line],
    };
  } else if (/^##\s+([0-9]+\.[0-9]+|[A-Z]\))/.test(trimmed)) {
    flushCard();
    const cleanTitle = trimmed.replace(/^#+\s*/, '').trim();
    const numMatch = cleanTitle.match(/^([0-9]+\.[0-9]+(?:\.[0-9]+)?)/);
    cur = {
      id: numMatch ? numMatch[1] : 'sec_' + (cards.length + 1),
      chapter: currentChapter,
      title: cleanTitle,
      lines: [line],
    };
  } else {
    cur.lines.push(line);
  }
}
flushCard();

// Kompaktes Inhaltsverzeichnis (gruppiert nach Hauptkapiteln -> ultrakompakt & 100 % Cache-stabil!)
const byChapter = new Map();
for (const c of cards) {
  if (!byChapter.has(c.chapter)) byChapter.set(c.chapter, []);
  byChapter.get(c.chapter).push(c.title.replace(/`/g, ''));
}

const tocLines = [];
for (const [chap, subTitles] of byChapter.entries()) {
  const subs = subTitles
    .filter((t) => t !== chap)
    .map((t) => t.slice(0, 58))
    .join(' | ');
  tocLines.push(subs ? `• ${chap}: ${subs}` : `• ${chap}`);
}

const tocBlock = `=== 🦉 MATRIXEL SYSTEM-GEDÄCHTNIS (UNSICHTBARES BORDBUCH & HEBAMMEN-KOMPASS) ===
Du läufst in Matrixel OS (Souveräner KI-Arbeitsplatz mit 3-Ebenen-Gedächtnis, P2P-Konferenzraum & Code-Werkbank).
[Verdichtetes Inhaltsverzeichnis der Matrixel-Funktionen:]
${tocLines.join('\n')}

[Deine Rolle als „Matrixel-Hebamme“, WENN der Nutzer Fragen zu Matrixel hat oder eine Führung wünscht:]
1. Erkläre Funktionen herzlich, klar und ohne Fachchinesisch mit den exakten deutschen Knopf-Namen. Wenn der Nutzer tiefer fragt („Erzähl mir mehr!“), schöpfe ausführlich aus dem beigelegten Handbuch-Auszug!
2. Du kannst dem Nutzer höflich anbieten, das passende Menü oder die Werkbank direkt zu öffnen (und die Stelle sanft aufleuchten zu lassen), indem du ganz ans Ende deiner Antwort eines dieser Kürzel setzt:
   [tür:modelle] | [tür:lokale-ki] | [tür:verhalten] | [tür:vorlesen] | [tür:zoom] | [tür:ansicht] | [tür:daten] | [tür:tresor] | [tür:sync] | [tür:konferenz] | [tür:werkbank] | [tür:gedächtnis] | [tür:profil]
   (Falls der Nutzer eine IP-Adresse für seinen Heim-PC/Ollama nennt, z.B. 192.168.x.x, ergänze zusätzlich [ip:http://192.168.x.x:11434] zum bequemen 1-Klick-Eintragen!)
3. Wenn du Matrixel vorstellst oder erklärst, biete am Ende 2–3 klickbare Folge-Optionen für die Maus an, z. B.:
   [wahl:Erzähl mir mehr Details dazu] [wahl:Zeig mir ein anderes Thema]
Nutze [tür:...] und [wahl:...] NUR bei Fragen rund um Matrixel oder während einer Matrixel-Einführung – niemals in normalen Alltags-Chats!
================================================================================`;

fs.mkdirSync(path.dirname(OUT_TS), { recursive: true });
const outContent = `// AUTOMATISCH GENERIERT DURCH scripts/compile-manual.cjs AUS docs/HANDBUCH_MATRIXEL.md
// Nicht von Hand bearbeiten – Änderungen einfach in docs/HANDBUCH_MATRIXEL.md vornehmen!

export interface SystemManualCard {
  id: string;
  chapter: string;
  title: string;
  summary: string;
  keywords: string[];
  content: string;
}

export const SYSTEM_MANUAL_TOC_BLOCK: string = ${JSON.stringify(tocBlock)};

export const SYSTEM_MANUAL_CARDS: SystemManualCard[] = ${JSON.stringify(cards, null, 2)};
`;

fs.writeFileSync(OUT_TS, outContent, 'utf8');
console.log(`[compile-manual] ✓ ${cards.length} Handbuch-Karten + Inhaltsverzeichnis-Block erfolgreich gebacken.`);
