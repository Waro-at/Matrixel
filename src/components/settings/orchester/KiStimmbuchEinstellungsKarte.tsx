import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, ChevronUp, Copy, FileCode2, RefreshCw, RotateCcw, Save } from 'lucide-react';
import { defaultKiStimmbuchClient } from '../../../core/orchester/KiStimmbuchClient';
import type { KiStimmbuchDaten } from '../../../core/orchester/KiStimmbuchSchema';

type StimmbuchReiter = "denkRouter" | "gedaechtnis" | "audio" | "tts" | "web";

export const KiStimmbuchEinstellungsKarte: React.FC = () => {
  const [offen, setOffen] = useState(false);
  const [reiter, setReiter] = useState<StimmbuchReiter>("denkRouter");
  const [status, setStatus] = useState(() => defaultKiStimmbuchClient.gibStatus());
  const [entwurf, setEntwurf] = useState<KiStimmbuchDaten>(() => defaultKiStimmbuchClient.gibDaten());
  const [geaendert, setGeaendert] = useState(false);
  const [speichert, setSpeichert] = useState(false);
  const [kopiert, setKopiert] = useState(false);
  const [gespeichertToast, setGespeichertToast] = useState(false);

  useEffect(() => {
    const unsub = defaultKiStimmbuchClient.subscribe(() => {
      const st = defaultKiStimmbuchClient.gibStatus();
      setStatus(st);
      setEntwurf(st.daten);
    });
    void defaultKiStimmbuchClient.ladeVomServer();
    return unsub;
  }, []);

  const handleNeuLaden = async () => {
    const st = await defaultKiStimmbuchClient.ladeVomServer();
    setStatus(st);
    setEntwurf(st.daten);
    setGeaendert(false);
  };

  const handleSpeichern = async () => {
    setSpeichert(true);
    try {
      const st = await defaultKiStimmbuchClient.speichere(entwurf);
      setStatus(st);
      setEntwurf(st.daten);
      setGeaendert(false);
      setGespeichertToast(true);
      window.setTimeout(() => setGespeichertToast(false), 2200);
    } finally {
      setSpeichert(false);
    }
  };

  const handleWerksvorlage = async () => {
    setSpeichert(true);
    try {
      const st = await defaultKiStimmbuchClient.setzeZurueck();
      setStatus(st);
      setEntwurf(st.daten);
      setGeaendert(false);
    } finally {
      setSpeichert(false);
    }
  };

  const handlePfadKopieren = async () => {
    try {
      await navigator.clipboard.writeText(status.nutzerDateiPfad);
      setKopiert(true);
      window.setTimeout(() => setKopiert(false), 1800);
    } catch {}
  };

  return (
    <div className="mx-card rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setOffen((v) => !v)}
          className="flex-1 flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <FileCode2 className="w-4 h-4 text-[var(--lumina-accent)] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold truncate">
                📜 KI-Stimmbuch & Linux-Konfigurationsdatei (Prompts & Grenzwerte)
              </div>
              <div className="text-[11px] opacity-75 truncate font-mono">
                {status.nutzerDateiPfad}
              </div>
            </div>
          </div>
          {offen ? <ChevronUp className="w-4 h-4 shrink-0 opacity-75" /> : <ChevronDown className="w-4 h-4 shrink-0 opacity-75" />}
        </button>
        <button
          type="button"
          onClick={() => void handlePfadKopieren()}
          className="mx-btn rounded-xl px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
          title="Linux-Dateipfad in die Zwischenablage kopieren"
        >
          {kopiert ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{kopiert ? "Kopiert" : "Pfad"}</span>
        </button>
      </div>

      {status.parseFehler && (
        <div className="rounded-xl border border-[var(--lumina-accent)] px-3 py-2 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--lumina-accent)]" />
          <div className="min-w-0 break-words">{status.parseFehler}</div>
        </div>
      )}

      {offen && (
        <div className="space-y-3.5 pt-2 border-t border-black/10 dark:border-white/10">
          <p className="text-[11px] opacity-80 leading-relaxed">
            Alle Arbeitsaufträge, System-Prompts und Zeichenlimits liegen frei editierbar in dieser JSON-Datei (auch direkt per Texteditor oder durch die KI anpassbar – Änderungen greifen sofort ohne Neustart).
          </p>

          <div className="mx-segment flex flex-wrap gap-1 p-1 rounded-xl">
            {([
              ["denkRouter", "🧭 Denk-Router"],
              ["gedaechtnis", "🧠 Verdichter"],
              ["audio", "🎙️ Mikrofon"],
              ["tts", "🔊 Vorlese-Stimme"],
              ["web", "🌐 Web-Recherche"],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setReiter(id)}
                className={
                  "rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer transition " +
                  (reiter === id
                    ? "bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg,#ffffff)]"
                    : "opacity-80 hover:opacity-100")
                }
              >
                {label}
              </button>
            ))}
          </div>

          {reiter === "denkRouter" && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-3 gap-2">
                <label className="text-[11px] space-y-1">
                  <span className="font-bold opacity-80">Max. Nutzer-Zeichen</span>
                  <input type="number" value={entwurf.denkRouter.maxNutzerZeichen} onChange={(e) => { setGeaendert(true); setEntwurf({ ...entwurf, denkRouter: { ...entwurf.denkRouter, maxNutzerZeichen: Number(e.target.value) } }); }} className="mx-input w-full rounded-xl px-2.5 py-1.5 text-xs font-mono" />
                </label>
                <label className="text-[11px] space-y-1">
                  <span className="font-bold opacity-80">Max. Antwort-Auszug</span>
                  <input type="number" value={entwurf.denkRouter.maxAntwortZeichen} onChange={(e) => { setGeaendert(true); setEntwurf({ ...entwurf, denkRouter: { ...entwurf.denkRouter, maxAntwortZeichen: Number(e.target.value) } }); }} className="mx-input w-full rounded-xl px-2.5 py-1.5 text-xs font-mono" />
                </label>
                <label className="text-[11px] space-y-1">
                  <span className="font-bold opacity-80">Max. Tokens</span>
                  <input type="number" value={entwurf.denkRouter.maxAusgabeTokens} onChange={(e) => { setGeaendert(true); setEntwurf({ ...entwurf, denkRouter: { ...entwurf.denkRouter, maxAusgabeTokens: Number(e.target.value) } }); }} className="mx-input w-full rounded-xl px-2.5 py-1.5 text-xs font-mono" />
                </label>
              </div>
              <label className="block text-[11px] space-y-1">
                <span className="font-bold opacity-80">Klassifikations-Prompt</span>
                <textarea rows={5} value={entwurf.denkRouter.promptVorlage} onChange={(e) => { setGeaendert(true); setEntwurf({ ...entwurf, denkRouter: { ...entwurf.denkRouter, promptVorlage: e.target.value } }); }} className="mx-input w-full rounded-xl p-2.5 text-xs font-mono leading-relaxed" />
              </label>
            </div>
          )}

          {reiter === "gedaechtnis" && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-3 gap-2">
                <label className="text-[11px] space-y-1">
                  <span className="font-bold opacity-80">Max. Msg-Zeichen</span>
                  <input type="number" value={entwurf.gedaechtnisVerdichter.maxNachrichtZeichen} onChange={(e) => { setGeaendert(true); setEntwurf({ ...entwurf, gedaechtnisVerdichter: { ...entwurf.gedaechtnisVerdichter, maxNachrichtZeichen: Number(e.target.value) } }); }} className="mx-input w-full rounded-xl px-2.5 py-1.5 text-xs font-mono" />
                </label>
                <label className="text-[11px] space-y-1">
                  <span className="font-bold opacity-80">Max. Profil-Zeichen</span>
                  <input type="number" value={entwurf.gedaechtnisVerdichter.maxProfilZeichen} onChange={(e) => { setGeaendert(true); setEntwurf({ ...entwurf, gedaechtnisVerdichter: { ...entwurf.gedaechtnisVerdichter, maxProfilZeichen: Number(e.target.value) } }); }} className="mx-input w-full rounded-xl px-2.5 py-1.5 text-xs font-mono" />
                </label>
                <label className="text-[11px] space-y-1">
                  <span className="font-bold opacity-80">Temperatur</span>
                  <input type="number" step="0.05" value={entwurf.gedaechtnisVerdichter.temperatur} onChange={(e) => { setGeaendert(true); setEntwurf({ ...entwurf, gedaechtnisVerdichter: { ...entwurf.gedaechtnisVerdichter, temperatur: Number(e.target.value) } }); }} className="mx-input w-full rounded-xl px-2.5 py-1.5 text-xs font-mono" />
                </label>
              </div>
              <label className="block text-[11px] space-y-1">
                <span className="font-bold opacity-80">Regel 1 (Abschnitts-Zusammenfassung)</span>
                <textarea rows={4} value={entwurf.gedaechtnisVerdichter.regelZusammenfassungAbschnitt} onChange={(e) => { setGeaendert(true); setEntwurf({ ...entwurf, gedaechtnisVerdichter: { ...entwurf.gedaechtnisVerdichter, regelZusammenfassungAbschnitt: e.target.value } }); }} className="mx-input w-full rounded-xl p-2.5 text-xs font-mono leading-relaxed" />
              </label>
              <label className="block text-[11px] space-y-1">
                <span className="font-bold opacity-80">Regel 2 (Resonanz-Profil & Kontrast-Verstärkung)</span>
                <textarea rows={4} value={entwurf.gedaechtnisVerdichter.regelProfilNormal} onChange={(e) => { setGeaendert(true); setEntwurf({ ...entwurf, gedaechtnisVerdichter: { ...entwurf.gedaechtnisVerdichter, regelProfilNormal: e.target.value } }); }} className="mx-input w-full rounded-xl p-2.5 text-xs font-mono leading-relaxed" />
              </label>
            </div>
          )}

          {reiter === "audio" && (
            <div className="space-y-2.5">
              <label className="block text-[11px] space-y-1">
                <span className="font-bold opacity-80">Transkriptions-Anweisung ( Originalsprache ohne Zwangs-Übersetzung )</span>
                <textarea rows={4} value={entwurf.audioTranskription.prompt} onChange={(e) => { setGeaendert(true); setEntwurf({ ...entwurf, audioTranskription: { ...entwurf.audioTranskription, prompt: e.target.value } }); }} className="mx-input w-full rounded-xl p-2.5 text-xs font-mono leading-relaxed" />
              </label>
            </div>
          )}

          {reiter === "tts" && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[11px] space-y-1">
                  <span className="font-bold opacity-80">Standard-Stimme</span>
                  <input type="text" value={entwurf.vorleseStimme.standardStimme} onChange={(e) => { setGeaendert(true); setEntwurf({ ...entwurf, vorleseStimme: { ...entwurf.vorleseStimme, standardStimme: e.target.value } }); }} className="mx-input w-full rounded-xl px-2.5 py-1.5 text-xs font-mono" />
                </label>
                <label className="text-[11px] space-y-1">
                  <span className="font-bold opacity-80">Max. Zeichen</span>
                  <input type="number" value={entwurf.vorleseStimme.maxZeichen} onChange={(e) => { setGeaendert(true); setEntwurf({ ...entwurf, vorleseStimme: { ...entwurf.vorleseStimme, maxZeichen: Number(e.target.value) } }); }} className="mx-input w-full rounded-xl px-2.5 py-1.5 text-xs font-mono" />
                </label>
              </div>
              <label className="block text-[11px] space-y-1">
                <span className="font-bold opacity-80">Sprech-Stil (TTS)</span>
                <input type="text" value={entwurf.vorleseStimme.sprechStil} onChange={(e) => { setGeaendert(true); setEntwurf({ ...entwurf, vorleseStimme: { ...entwurf.vorleseStimme, sprechStil: e.target.value } }); }} className="mx-input w-full rounded-xl px-2.5 py-1.5 text-xs font-mono" />
              </label>
            </div>
          )}

          {reiter === "web" && (
            <div className="space-y-2.5">
              <label className="block text-[11px] space-y-1">
                <span className="font-bold opacity-80">URL-Zusammenfassung ({'{{url}}'})</span>
                <textarea rows={2} value={entwurf.webRecherche.urlZusammenfassungsPrompt} onChange={(e) => { setGeaendert(true); setEntwurf({ ...entwurf, webRecherche: { ...entwurf.webRecherche, urlZusammenfassungsPrompt: e.target.value } }); }} className="mx-input w-full rounded-xl p-2.5 text-xs font-mono" />
              </label>
              <label className="block text-[11px] space-y-1">
                <span className="font-bold opacity-80">Such-Zusammenfassung ({'{{query}}'})</span>
                <textarea rows={2} value={entwurf.webRecherche.suchZusammenfassungsPrompt} onChange={(e) => { setGeaendert(true); setEntwurf({ ...entwurf, webRecherche: { ...entwurf.webRecherche, suchZusammenfassungsPrompt: e.target.value } }); }} className="mx-input w-full rounded-xl p-2.5 text-xs font-mono" />
              </label>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={() => void handleNeuLaden()} className="mx-btn rounded-xl px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Neu laden</span>
              </button>
              <button type="button" onClick={() => void handleWerksvorlage()} disabled={speichert} className="mx-btn rounded-xl px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Werksvorlage</span>
              </button>
            </div>
            <button
              type="button"
              disabled={speichert || !geaendert}
              onClick={() => void handleSpeichern()}
              className="rounded-xl px-3.5 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg,#ffffff)]"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{gespeichertToast ? "✓ Gespeichert" : "In Datei speichern"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
