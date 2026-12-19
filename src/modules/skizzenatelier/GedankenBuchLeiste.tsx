import React, { useState } from 'react';
import {
  ArrowDownToLine,
  BookOpen,
  Download,
  ExternalLink,
  MessageSquarePlus,
  Sparkles,
  X,
} from 'lucide-react';
import { MxModelSelector } from '../../core/models/MxModelSelector';
import { SprachEingabeKnopf } from '../../components/shared/SprachEingabeKnopf';
import { exportFileCrossPlatform } from '../../utils/exportFile';
import type { SkizzenModusId } from './SkizzenModelle';
import { skizzenModusKatalog } from './SkizzenModusProfile';
import { skizzenRollerBruecke } from './SkizzenRollerBruecke';

interface GedankenBuchLeisteProps {
  pageId: string;
  pageTitle: string;
  folderName: string;
  modus: SkizzenModusId;
  linkedConversationId?: string | null;
  myThoughts: string;
  aiReflection: string;
  onChangeMyThoughts: (val: string) => void;
  onChangeAiReflection: (val: string) => void;
  onStartRollerDialog: (selectedModelKey: string) => void;
  onSendToCurrentChat: () => void;
  onClose: () => void;
}

export const GedankenBuchLeiste: React.FC<GedankenBuchLeisteProps> = ({
  pageId,
  pageTitle,
  folderName,
  modus,
  linkedConversationId,
  myThoughts,
  aiReflection,
  onChangeMyThoughts,
  onChangeAiReflection,
  onStartRollerDialog,
  onSendToCurrentChat,
  onClose,
}) => {
  const [kiModell, setKiModell] = useState<string>(() =>
    skizzenRollerBruecke.ladeGewaeltesKiModell()
  );
  const [savedDocToast, setSavedDocToast] = useState(false);
  const [sentToRollerToast, setSentToRollerToast] = useState(false);

  const modusDef = skizzenModusKatalog.holeModus(modus);

  const handleModellWechsel = (nextKey: string) => {
    const val = nextKey || 'auto';
    setKiModell(val);
    skizzenRollerBruecke.speichereGewaeltesKiModell(val);
  };

  const handleMarkdownSichern = async () => {
    const dateStr = new Date().toLocaleDateString('de-AT', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const md = [
      `# ${pageTitle}`,
      `*Mappe: ${folderName} · Modus: ${modusDef.emoji} ${modusDef.kurzName} · Stand: ${dateStr}*`,
      '',
      '---',
      '',
      '## 📝 Eigene Gedanken',
      myThoughts.trim() || '*(Keine eigenen Notizen eingetragen)*',
      '',
      '---',
      '',
      '## 🔮 Essenz, Spiegelung & Dokumentation',
      aiReflection.trim() || '*(Noch keine Essenz übernommen)*',
      '',
    ].join('\n');

    const safeName =
      pageTitle
        .toLowerCase()
        .replace(/[^a-z0-9äöüß]+/gi, '-')
        .replace(/^-+|-+$/g, '') || 'gedankenblatt';

    // WICHTIG: 1. Dateiname, 2. Inhalt, 3. MIME-Typ, 4. Ziel-Ordner
    await exportFileCrossPlatform(
      `${safeName}-dokumentation.md`,
      md,
      'text/markdown;charset=utf-8',
      'Dokumente'
    );
    setSavedDocToast(true);
    window.setTimeout(() => setSavedDocToast(false), 2000);
  };

  return (
    <aside
      data-mx-tint="studio"
      data-insel-flaeche="buch"
      className="absolute top-14 right-3 bottom-3 z-30 w-[350px] sm:w-[405px] max-w-[calc(100vw-1.5rem)] rounded-3xl border shadow-2xl flex flex-col overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-stone-200 flex items-center justify-between gap-2 bg-white/90">
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="w-4 h-4 text-amber-700 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 truncate">
              📖 Gedanken & {modusDef.kurzName}-Begleiter
            </div>
            <div className="text-[10px] text-slate-500 truncate">
              Fest verbunden mit „{pageTitle}“
            </div>
          </div>
        </div>
        <button
          type="button"
          data-insel-btn="werkzeug"
          onClick={onClose}
          className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
          title="Gedanken-Buch schließen"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
        {/* 1. Eigene Gedanken + gemeinsamer Mikrofon-Knopf */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-bold text-stone-800">
              📝 Meine Gedanken & Stichworte
            </label>
            <SprachEingabeKnopf
              kompakt
              titelStart="Gedanken zum Blatt per Mikrofon einsprechen"
              onTextErkannt={(gesprochen) =>
                onChangeMyThoughts(
                  myThoughts.trim() ? `${myThoughts.trim()}\n${gesprochen}` : gesprochen
                )
              }
            />
          </div>
          <textarea
            value={myThoughts}
            onChange={(e) => onChangeMyThoughts(e.target.value)}
            rows={3}
            placeholder="Frei schreiben oder rechts aufs Mikrofon tippen… (Optional – die KI erkennt auch reine Zeichnungen!)"
            style={{ backgroundColor: '#FFFFFF', color: '#0F172A' }}
            className="w-full rounded-2xl border border-stone-300 p-3 text-xs leading-relaxed outline-none focus:border-amber-500 resize-y"
          />
        </div>

        {/* 2. Freie zentrale Matrixel KI-Auswahlbox (MxModelSelector) */}
        <div
          data-mx-tint="studio"
          data-insel-flaeche="karte"
          className="rounded-2xl border p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-800">
              🤖 KI fürs Skizzen-Gespräch im Roller
            </span>
            <span className="text-[10px] text-slate-500">frei wählbar</span>
          </div>

          <MxModelSelector
            value={kiModell === 'auto' ? '' : kiModell}
            onChange={(val) => handleModellWechsel(val || 'auto')}
            autoOptionLabel="Automatisch (Aktive Chat- / Bild-KI)"
            autoOptionValue=""
            capability="text"
            slotId="skizzen-gedankenbuch"
            rememberSelection
            restoreRememberedOnMount
            compact
            fullWidth
          />

          <button
            type="button"
            onClick={() => {
              onStartRollerDialog(kiModell);
              setSentToRollerToast(true);
              window.setTimeout(() => setSentToRollerToast(false), 2600);
            }}
            style={{ backgroundColor: '#0F172A', color: '#FEF3C7' }}
            className="w-full rounded-xl py-2.5 px-3 text-xs font-bold shadow hover:opacity-95 transition flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              {sentToRollerToast
                ? '✨ Im Roller gestartet (🌿 Skizzen-Gespräche)…'
                : modusDef.rollerKnopfText}
            </span>
          </button>

          {linkedConversationId && (
            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                data-insel-btn="werkzeug"
                onClick={() =>
                  skizzenRollerBruecke.oeffneVerknuepftesGespraech(linkedConversationId)
                }
                className="flex-1 rounded-xl py-1.5 px-2.5 text-[11px] font-bold inline-flex items-center justify-center gap-1"
                title="Das zugehörige Gespräch im Roller-Chat öffnen"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Gespräch öffnen</span>
              </button>
              <button
                type="button"
                data-insel-btn="modus-aktiv"
                onClick={() =>
                  skizzenRollerBruecke.holeNeuesteAntwortAusGespraech(
                    pageId,
                    linkedConversationId
                  )
                }
                className="flex-1 rounded-xl py-1.5 px-2.5 text-[11px] font-bold inline-flex items-center justify-center gap-1"
                title="Neueste KI-Antwort aus dem Roller-Chat als Blatt-Essenz übernehmen"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span>Antwort holen</span>
              </button>
            </div>
          )}
        </div>

        {/* 3. Fest beim Blatt gespeicherte Essenz & Deutung */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-stone-800 flex items-center justify-between">
            <span>🔮 Blatt-Essenz & Deutung</span>
            <span className="text-[10px] font-normal text-stone-500">
              1. Antwort landet automatisch hier
            </span>
          </label>
          <textarea
            value={aiReflection}
            onChange={(e) => onChangeAiReflection(e.target.value)}
            rows={10}
            placeholder="Sobald die KI im Roller antwortet, wird die erste Deutung automatisch hier am Blatt festgehalten (spätere Antworten holst du jederzeit mit „Antwort holen“)."
            style={{ backgroundColor: '#FFFFFF', color: '#0F172A' }}
            className="w-full rounded-2xl border border-stone-300 p-3 text-xs leading-relaxed outline-none focus:border-amber-500 resize-y"
          />
        </div>
      </div>

      <div className="px-4 py-2.5 border-t border-stone-200 bg-white/90 flex items-center justify-between gap-2">
        <button
          type="button"
          data-insel-btn="werkzeug"
          onClick={() => void handleMarkdownSichern()}
          className="rounded-xl px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1.5"
          title="Sauber als Markdown-Datei in ~/Matrixel-Heimat/Dokumente speichern"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{savedDocToast ? '✅ In Dokumente!' : 'Dokument (.md)'}</span>
        </button>

        <button
          type="button"
          onClick={onSendToCurrentChat}
          style={{ backgroundColor: '#D97706', color: '#FFFFFF' }}
          className="rounded-xl px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1.5 shadow-xs hover:opacity-90"
        >
          <MessageSquarePlus className="w-3.5 h-3.5" />
          <span>In aktuellen Chat</span>
        </button>
      </div>
    </aside>
  );
};
