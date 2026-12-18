import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, Eye, EyeOff, Lock, Plus, RefreshCw, Save, Trash2, Unlock } from 'lucide-react';
import {
  ueberGedaechtnisDbClient,
  type ClientWissensKarte,
} from './UeberGedaechtnisDbClient';

interface WerkzeugKurzAkte {
  id: string;
  titel: string;
  beschreibung: string;
  gesamtDateien: number;
  oopDateien: number;
  monolithen: number;
}

interface WerkzeugDetailAkte extends WerkzeugKurzAkte {
  kiWartungsNotizen: string[];
  dateien: Array<{ path: string; lines: number; isOop: boolean; overLimit: boolean; classes: string[]; exports: string[] }>;
}

interface ModulReadmeEintrag {
  modulPfad: string;
  titel: string;
  zusammenfassung: string;
}

export const UeberGedaechtnisKartenTab: React.FC<{ isActive: boolean }> = ({ isActive }) => {
  const [karten, setKarten] = useState<ClientWissensKarte[]>([]);
  const [readmes, setReadmes] = useState<ModulReadmeEintrag[]>([]);
  const [werkzeuge, setWerkzeuge] = useState<WerkzeugKurzAkte[]>([]);
  const [aktivesWerkzeug, setAktivesWerkzeug] = useState<WerkzeugDetailAkte | null>(null);
  const [offeneReadme, setOffeneReadme] = useState<{ pfad: string; text: string } | null>(null);
  const [suche, setSuche] = useState('');
  const [editKarte, setEditKarte] = useState<Partial<ClientWissensKarte> | null>(null);
  const [syncUrl, setSyncUrl] = useState(() => localStorage.getItem('mx.memdb.syncUrl') || '');
  const [statusMeldung, setStatusMeldung] = useState('');

  const ladeDaten = useCallback(async () => {
    try {
      const res = await fetch(`${ueberGedaechtnisDbClient.gibBasisUrl()}/api/memory-db`);
      if (!res.ok) return;
      const d = (await res.json()) as {
        cards?: ClientWissensKarte[];
        moduleReadmes?: ModulReadmeEintrag[];
      };
      setKarten(Array.isArray(d.cards) ? d.cards : []);
      setReadmes(Array.isArray(d.moduleReadmes) ? d.moduleReadmes : []);
      const tRes = await fetch(`${ueberGedaechtnisDbClient.gibBasisUrl()}/api/memory-db/tools`);
      if (tRes.ok) {
        const td = (await tRes.json()) as { tools?: WerkzeugKurzAkte[] };
        setWerkzeuge(Array.isArray(td.tools) ? td.tools : []);
      }
      await ueberGedaechtnisDbClient.aktualisiereVomServer();
    } catch {}
  }, []);

  useEffect(() => {
    if (isActive) void ladeDaten();
  }, [isActive, ladeDaten]);

  const speichereKarte = async (karte: Partial<ClientWissensKarte>) => {
    if (!karte.id?.trim() || !karte.titel?.trim()) return;
    const res = await fetch(`${ueberGedaechtnisDbClient.gibBasisUrl()}/api/memory-db/card`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...karte, allowLockedEdit: true }),
    });
    if (res.ok) {
      setEditKarte(null);
      setStatusMeldung('✅ Im Server-Tresor gespeichert');
      await ladeDaten();
    }
  };

  const umschaltenFeld = async (k: ClientWissensKarte, feld: 'gesperrt' | 'immerImPrompt') => {
    await speichereKarte({ ...k, [feld]: !k[feld] });
  };

  const loescheKarte = async (k: ClientWissensKarte) => {
    const res = await fetch(
      `/api/memory-db/card/${encodeURIComponent(k.id)}?allowLocked=true`,
      { method: 'DELETE' }
    );
    if (res.ok) await ladeDaten();
  };

  const oeffneReadme = async (pfad: string) => {
    if (offeneReadme?.pfad === pfad) {
      setOffeneReadme(null);
      return;
    }
    const res = await fetch(`${ueberGedaechtnisDbClient.gibBasisUrl()}/api/memory-db/readme?path=${encodeURIComponent(pfad)}`);
    if (res.ok) {
      const d = (await res.json()) as { content?: string };
      setOffeneReadme({ pfad, text: d.content || '' });
    }
  };

  const starteHeimSync = async () => {
    if (!syncUrl.trim()) return;
    localStorage.setItem('mx.memdb.syncUrl', syncUrl.trim());
    setStatusMeldung('🔄 Synchronisiere Wissens-DB…');
    const ok = await ueberGedaechtnisDbClient.synchronisiereMitHeimServer(syncUrl);
    setStatusMeldung(ok ? '✅ Mit Heim-Server synchronisiert!' : '⚠️ Heim-Server nicht erreichbar');
    if (ok) await ladeDaten();
  };

  const gefiltert = karten.filter((k) => {
    const q = suche.trim().toLowerCase();
    if (!q) return true;
    return (
      k.titel.toLowerCase().includes(q) ||
      k.kurzEssenz.toLowerCase().includes(q) ||
      k.inhalt.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
              🗄️ Server-Tresor Wissens-Datenbank (~/Matrixel-Tresor/ueber-gedaechtnis-db.json)
            </div>
            <div className="text-xs text-[#5F6368] dark:text-[#9AA0A6]">
              Unverwaschbare Fakten-Karten · 🔒 schützt vor KI-Überschreibung · nur Kurz-Essenz kostet Prompt-Tokens.
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              setEditKarte({
                id: `karte-${Date.now().toString().slice(-5)}`,
                titel: '',
                kategorie: 'architektur',
                kurzEssenz: '',
                inhalt: '',
                gesperrt: false,
                immerImPrompt: true,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] px-3 py-1.5 text-xs font-semibold text-white shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Neue Karte</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={suche}
            onChange={(e) => setSuche(e.target.value)}
            placeholder="Karten durchsuchen (z.B. Tresor, Raspberry, Build)…"
            className="flex-1 min-w-[180px] rounded-xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 py-1.5 text-xs text-[#1F1F1F] dark:text-[#E3E3E3]"
          />
          <input
            type="text"
            value={syncUrl}
            onChange={(e) => setSyncUrl(e.target.value)}
            placeholder="🍓 Heim-Server URL (z.B. http://192.168.0.145:3000)"
            className="min-w-[210px] rounded-xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 py-1.5 text-xs text-[#1F1F1F] dark:text-[#E3E3E3]"
          />
          <button
            type="button"
            onClick={() => void starteHeimSync()}
            className="inline-flex items-center gap-1 rounded-xl border border-black/10 dark:border-white/12 px-2.5 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/8"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sync</span>
          </button>
        </div>
        {statusMeldung && (
          <div className="text-xs font-medium text-[var(--lumina-accent-text)]">{statusMeldung}</div>
        )}
      </div>

      {editKarte && (
        <div className="rounded-2xl border-2 border-[var(--lumina-accent)]/40 bg-white dark:bg-[#1E1F20] p-4 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={editKarte.titel || ''}
              onChange={(e) => setEditKarte({ ...editKarte, titel: e.target.value })}
              placeholder="Titel (z.B. 🛡️ Sicherungs-Rezept)"
              className="rounded-xl border border-black/12 dark:border-white/15 bg-transparent px-3 py-1.5 text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]"
            />
            <input
              type="text"
              value={editKarte.id || ''}
              onChange={(e) => setEditKarte({ ...editKarte, id: e.target.value })}
              placeholder="Eindeutige ID (z.B. tresor-rezept)"
              className="rounded-xl border border-black/12 dark:border-white/15 bg-transparent px-3 py-1.5 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3]"
            />
          </div>
          <input
            type="text"
            value={editKarte.kurzEssenz || ''}
            onChange={(e) => setEditKarte({ ...editKarte, kurzEssenz: e.target.value })}
            placeholder="Kurz-Essenz (1 Zeile für den Token-sparenden KI-Prompt)"
            className="w-full rounded-xl border border-black/12 dark:border-white/15 bg-transparent px-3 py-1.5 text-xs text-[#1F1F1F] dark:text-[#E3E3E3]"
          />
          <textarea
            rows={4}
            value={editKarte.inhalt || ''}
            onChange={(e) => setEditKarte({ ...editKarte, inhalt: e.target.value })}
            placeholder="Ausführlicher Inhalt, exakte Pfade & Befehle…"
            className="w-full rounded-xl border border-black/12 dark:border-white/15 bg-transparent px-3 py-2 text-xs text-[#1F1F1F] dark:text-[#E3E3E3]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditKarte(null)}
              className="rounded-xl px-3 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6]"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={() => void speichereKarte(editKarte)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Speichern</span>
            </button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        {gefiltert.map((k) => (
          <div
            key={k.id}
            className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1B1C1D] p-3.5 space-y-1.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="font-semibold text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E3E3E3]">
                {k.titel}{' '}
                <span className="font-mono text-[10px] text-[#5F6368] dark:text-[#9AA0A6]">
                  ({k.id})
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => void umschaltenFeld(k, 'immerImPrompt')}
                  title={k.immerImPrompt ? 'Im KI-Prompt aktiv' : 'Nicht im Prompt'}
                  className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-xs"
                >
                  {k.immerImPrompt ? (
                    <Eye className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void umschaltenFeld(k, 'gesperrt')}
                  title={k.gesperrt ? '🔒 Schreibgeschützt vor KI' : 'Für KI beschreibbar'}
                  className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-xs"
                >
                  {k.gesperrt ? (
                    <Lock className="w-3.5 h-3.5 text-amber-500" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setEditKarte(k)}
                  className="px-2 py-1 rounded-lg text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/10 text-[#1F1F1F] dark:text-[#E3E3E3]"
                >
                  Bearbeiten
                </button>
                <button
                  type="button"
                  onClick={() => void loescheKarte(k)}
                  className="p-1.5 rounded-lg hover:bg-red-500/10 text-red-500"
                  title="Karte löschen"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="text-xs font-medium text-[var(--lumina-accent-text)]">
              {k.kurzEssenz}
            </div>
            {k.inhalt && (
              <pre className="whitespace-pre-wrap font-sans text-[11px] text-[#5F6368] dark:text-[#9AA0A6] pt-1">
                {k.inhalt}
              </pre>
            )}
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-3.5 space-y-2.5">
        <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
          🧰 OOP Werkzeug-Akten (sortiert nach Matrixel-Tools für KI & Raspberry-Wartung)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {werkzeuge.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={async () => {
                if (aktivesWerkzeug?.id === w.id) {
                  setAktivesWerkzeug(null);
                  return;
                }
                const r = await fetch(`${ueberGedaechtnisDbClient.gibBasisUrl()}/api/memory-db/tools/${encodeURIComponent(w.id)}`);
                if (r.ok) {
                  const d = (await r.json()) as { tool?: WerkzeugDetailAkte };
                  if (d.tool) setAktivesWerkzeug(d.tool);
                }
              }}
              className="text-left rounded-xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#1B1C1D] px-3 py-2 hover:border-[var(--lumina-accent)]/50 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">{w.titel}</span>
                <span className="font-mono text-[10px] text-[#5F6368] dark:text-[#9AA0A6]">
                  {w.gesamtDateien}D · {w.oopDateien} OOP · {w.monolithen} &gt;600Z
                </span>
              </div>
            </button>
          ))}
        </div>
        {aktivesWerkzeug && (
          <div className="rounded-xl border border-[var(--lumina-accent)]/35 bg-white dark:bg-[#1B1C1D] p-3 space-y-1.5">
            <div className="text-xs font-bold text-[#1F1F1F] dark:text-[#E3E3E3]">
              {aktivesWerkzeug.titel} — {aktivesWerkzeug.beschreibung}
            </div>
            <div className="max-h-56 overflow-y-auto space-y-1 pt-1">
              {aktivesWerkzeug.dateien.map((d) => (
                <div key={d.path} className="text-[11px] font-mono flex flex-wrap items-center justify-between gap-2 border-b border-black/5 dark:border-white/5 pb-1">
                  <span className="text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {d.isOop ? '🏛️ ' : '📄 '}{d.path}
                    {d.classes.length > 0 ? ` [class ${d.classes.join(', ')}]` : ''}
                  </span>
                  <span className={d.overLimit ? 'text-amber-600 font-bold' : 'text-[#5F6368] dark:text-[#9AA0A6]'}>
                    {d.lines} Z.
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-3.5 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
          <BookOpen className="w-4 h-4 text-[var(--lumina-accent-text)]" />
          <span>Automatisch gescannte Modul-READMEs ({readmes.length})</span>
        </div>
        <div className="space-y-1.5">
          {readmes.map((r) => (
            <div
              key={r.modulPfad}
              className="rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1B1C1D] p-2.5"
            >
              <button
                type="button"
                onClick={() => void oeffneReadme(r.modulPfad)}
                className="w-full text-left flex items-center justify-between gap-2"
              >
                <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                  {r.titel}
                </span>
                <span className="font-mono text-[10px] text-[#5F6368] dark:text-[#9AA0A6]">
                  {r.modulPfad}
                </span>
              </button>
              <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] mt-0.5">
                {r.zusammenfassung}
              </div>
              {offeneReadme?.pfad === r.modulPfad && (
                <pre className="mt-2 p-2.5 rounded-lg bg-black/5 dark:bg-white/5 whitespace-pre-wrap font-mono text-[11px] text-[#1F1F1F] dark:text-[#E3E3E3]">
                  {offeneReadme.text}
                </pre>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
