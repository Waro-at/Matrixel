import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Flag, Loader2, Scissors, Search, Sparkles, X } from 'lucide-react';
import type { ChatMessage, Conversation, EngineProfile } from '../../types/chat';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  defaultChatAbspaltungsEngine,
  type KiSchnittpunktVorschlag,
} from './ChatAbspaltungsEngine';

export interface ChatAbspaltungsModalProps {
  offen: boolean;
  quellChat: Conversation | null;
  alleNachrichten: ChatMessage[];
  ladeAlleNachrichten: boolean;
  fokusMessageId?: string;
  autoKiStart?: boolean;
  activeProfile: EngineProfile;
  activeModel: string;
  onClose: () => void;
  onConfirmSplit: (params: {
    startMessageId: string;
    endMessageId?: string;
    neuerTitel: string;
    uebergabeNotiz?: string;
  }) => Promise<void>;
}

export const ChatAbspaltungsModal: React.FC<ChatAbspaltungsModalProps> = ({
  offen,
  quellChat,
  alleNachrichten,
  ladeAlleNachrichten,
  fokusMessageId,
  autoKiStart,
  activeProfile,
  activeModel,
  onClose,
  onConfirmSplit,
}) => {
  const { t } = useTranslation();
  const [gewaehlteStartId, setGewaehlteStartId] = useState<string>('');
  const [gewaehlteEndId, setGewaehlteEndId] = useState<string>('');
  const [klickModus, setKlickModus] = useState<'start' | 'ende'>('start');
  const [suchText, setSuchText] = useState<string>('');
  const [neuerTitel, setNeuerTitel] = useState<string>('');
  const [mitUebergabeNotiz, setMitUebergabeNotiz] = useState<boolean>(true);
  const [uebergabeNotiz, setUebergabeNotiz] = useState<string>('');
  const [kiVorschlag, setKiVorschlag] = useState<KiSchnittpunktVorschlag | null>(null);
  const [kiLaeuft, setKiLaeuft] = useState<boolean>(false);
  const [speichert, setSpeichert] = useState<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);
  const listeRef = useRef<HTMLDivElement | null>(null);

  const schnellPunkte = useMemo(
    () => defaultChatAbspaltungsEngine.berechneSchnellSchnittpunkte(alleNachrichten, fokusMessageId),
    [alleNachrichten, fokusMessageId]
  );

  useEffect(() => {
    if (!offen || !quellChat || alleNachrichten.length === 0) return;
    const initial =
      (fokusMessageId && alleNachrichten.some((m) => m.id === fokusMessageId)
        ? fokusMessageId
        : schnellPunkte[0]?.startMessageId) ||
      alleNachrichten[Math.max(0, alleNachrichten.length - 1)]?.id ||
      '';
    setGewaehlteStartId(initial);
    setGewaehlteEndId('');
    setKlickModus('start');
    setSuchText('');
    const startMsg = alleNachrichten.find((m) => m.id === initial);
    setNeuerTitel(defaultChatAbspaltungsEngine.schlageStandardTitelVor(quellChat.title, startMsg));
    setKiVorschlag(null);
    setUebergabeNotiz('');
  }, [offen, quellChat?.id, alleNachrichten.length, fokusMessageId]);

  const starteKiAnalyse = async () => {
    if (!quellChat || alleNachrichten.length === 0 || kiLaeuft) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setKiLaeuft(true);
    try {
      const vorschlag = await defaultChatAbspaltungsEngine.analysiereKiSchnittpunkt({
        alleNachrichten,
        quellTitel: quellChat.title,
        profile: activeProfile,
        model: activeModel,
        fokusMessageId,
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      setKiVorschlag(vorschlag);
      setGewaehlteStartId(vorschlag.startMessageId);
      setNeuerTitel(vorschlag.neuerTitel);
      if (vorschlag.uebergabeNotiz) {
        setUebergabeNotiz(vorschlag.uebergabeNotiz);
        setMitUebergabeNotiz(true);
      }
    } finally {
      if (!ctrl.signal.aborted) setKiLaeuft(false);
    }
  };

  useEffect(() => {
    if (offen && autoKiStart && !ladeAlleNachrichten && alleNachrichten.length > 0 && !kiVorschlag) {
      void starteKiAnalyse();
    }
    return () => {
      if (!offen) abortRef.current?.abort();
    };
  }, [offen, autoKiStart, ladeAlleNachrichten, alleNachrichten.length]);

  useEffect(() => {
    if (!offen || !gewaehlteStartId || suchText.trim()) return;
    const tmr = window.setTimeout(() => {
      const esc = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(gewaehlteStartId) : gewaehlteStartId;
      const el = listeRef.current?.querySelector(`[data-split-msg="${esc}"]`);
      if (el && 'scrollIntoView' in el) {
        (el as HTMLElement).scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }, 80);
    return () => window.clearTimeout(tmr);
  }, [offen, gewaehlteStartId]);

  if (!offen || !quellChat) return null;

  const rawStartIdx = alleNachrichten.findIndex((m) => m.id === gewaehlteStartId);
  const startIdx = Math.max(0, rawStartIdx);
  const rawEndIdx = gewaehlteEndId ? alleNachrichten.findIndex((m) => m.id === gewaehlteEndId) : -1;
  const endIdx = rawEndIdx >= startIdx ? rawEndIdx : Math.max(0, alleNachrichten.length - 1);
  const behalten = alleNachrichten.length > 0 ? Math.max(0, endIdx - startIdx + 1) : 0;
  const abgeworfen = Math.max(0, alleNachrichten.length - behalten);

  const suchNeedle = suchText.trim().toLowerCase();
  const sichtbareEintraege = alleNachrichten
    .map((m, idx) => ({ m, idx }))
    .filter(({ m, idx }) => {
      if (!suchNeedle) return true;
      if (`#${idx + 1}`.includes(suchNeedle)) return true;
      return (m.content || '').toLowerCase().includes(suchNeedle);
    });

  const waehleNachricht = (msg: ChatMessage, idx: number) => {
    if (klickModus === 'start') {
      setGewaehlteStartId(msg.id);
      if (gewaehlteEndId && rawEndIdx >= 0 && rawEndIdx < idx) {
        setGewaehlteEndId('');
      }
      setNeuerTitel(defaultChatAbspaltungsEngine.schlageStandardTitelVor(quellChat.title, msg));
    } else {
      if (idx < startIdx) {
        setGewaehlteStartId(msg.id);
        setGewaehlteEndId(alleNachrichten[startIdx]?.id || '');
      } else if (idx === alleNachrichten.length - 1) {
        setGewaehlteEndId('');
      } else {
        setGewaehlteEndId(msg.id);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/65 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="mx-card w-full max-w-2xl max-h-[92vh] rounded-3xl border border-[var(--lumina-border)] bg-[var(--lumina-surface)] text-[var(--lumina-text)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-black/10 dark:border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)] flex items-center justify-center shrink-0">
              <Scissors className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold truncate">{t('chatSplit.modalTitle')}</h3>
              <p className="text-xs opacity-75 truncate">
                {t('chatSplit.modalSubtitle', { title: quellChat.title })} · {alleNachrichten.length} Nachrichten geladen
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="mx-btn p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
            aria-label="Schließen"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
          {ladeAlleNachrichten ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-sm opacity-80">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--lumina-accent)]" />
              <span>Lade vollständigen Gesprächsverlauf aus Tresor & Sync…</span>
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-[var(--lumina-accent)]/35 bg-[var(--lumina-accent-soft)]/30 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[var(--lumina-accent-text)]" />
                    <span>{t('chatSplit.aiSectionTitle')}</span>
                  </div>
                  <button
                    type="button"
                    disabled={kiLaeuft}
                    onClick={() => void starteKiAnalyse()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3 py-1.5 text-xs font-semibold shadow-sm hover:opacity-95 disabled:opacity-60"
                  >
                    {kiLaeuft ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{t('chatSplit.aiRunning')}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{kiVorschlag ? t('chatSplit.aiReanalyze') : t('chatSplit.aiSuggestBtn')}</span>
                      </>
                    )}
                  </button>
                </div>
                {kiVorschlag && (
                  <div className="text-xs leading-relaxed opacity-90 bg-black/5 dark:bg-white/5 rounded-xl px-3 py-2">
                    <span className="font-semibold">
                      {kiVorschlag.quelle === 'ki' ? '🤖 KI-Empfehlung: ' : '⚡ Themenblock-Erkennung: '}
                    </span>
                    {kiVorschlag.begruendung}
                  </div>
                )}
              </div>

              {schnellPunkte.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {schnellPunkte.map((p) => {
                    const aktiv = p.startMessageId === gewaehlteStartId && !gewaehlteEndId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setGewaehlteStartId(p.startMessageId);
                          setGewaehlteEndId('');
                          const m = alleNachrichten.find((x) => x.id === p.startMessageId);
                          setNeuerTitel(defaultChatAbspaltungsEngine.schlageStandardTitelVor(quellChat.title, m));
                        }}
                        title={p.beschreibung}
                        className={`rounded-xl px-2.5 py-1 text-xs font-semibold border transition ${
                          aktiv
                            ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)]'
                            : 'border-black/10 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/10'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2">
                  <div className="font-bold text-emerald-700 dark:text-emerald-300">
                    ✅ {behalten} Nachrichten übernehmen
                  </div>
                  <div className="text-[11px] opacity-85">
                    Von <b>#{startIdx + 1}</b> bis <b>#{endIdx + 1}</b>{' '}
                    {!gewaehlteEndId ? '(Chat-Ende)' : '(gewähltes Ende)'}
                  </div>
                </div>
                <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2">
                  <div className="font-bold text-amber-800 dark:text-amber-300">
                    🗂️ {abgeworfen} Nachrichten draußen lassen
                  </div>
                  <div className="text-[11px] opacity-85">
                    Bleiben im Original-Chat · Über-Gedächtnis & To-Dos bleiben aktiv!
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-xl border border-black/15 dark:border-white/15 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setKlickModus('start')}
                      className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                        klickModus === 'start'
                          ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)]'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      📍 Klick setzt Start (#{startIdx + 1})
                    </button>
                    <button
                      type="button"
                      onClick={() => setKlickModus('ende')}
                      className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                        klickModus === 'ende'
                          ? 'bg-emerald-600 text-white'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      🏁 Klick setzt Ende (#{endIdx + 1})
                    </button>
                  </div>

                  {gewaehlteEndId && (
                    <button
                      type="button"
                      onClick={() => setGewaehlteEndId('')}
                      className="text-xs font-semibold underline opacity-80 hover:opacity-100"
                    >
                      Ende zurück auf Chat-Ende (#{alleNachrichten.length})
                    </button>
                  )}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
                  <input
                    type="text"
                    value={suchText}
                    onChange={(e) => setSuchText(e.target.value)}
                    placeholder="Nachricht suchen (z. B. Hallo, Einstellungen, Canon, #140)…"
                    className="w-full rounded-xl border border-black/15 dark:border-white/15 bg-transparent pl-8 pr-8 py-1.5 text-xs focus:outline-none focus:border-[var(--lumina-accent)]"
                  />
                  {suchText && (
                    <button
                      type="button"
                      onClick={() => setSuchText('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs opacity-60 hover:opacity-100"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <div
                  ref={listeRef}
                  className="max-h-56 overflow-y-auto rounded-2xl border border-black/10 dark:border-white/12 divide-y divide-black/5 dark:divide-white/6"
                >
                  {sichtbareEintraege.map(({ m, idx }) => {
                    const istStart = idx === startIdx;
                    const istEnde = idx === endIdx;
                    const kommtMit = idx >= startIdx && idx <= endIdx;
                    const zeit = m.createdAt
                      ? new Date(m.createdAt).toLocaleString('de-AT', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '';
                    const vorschau =
                      (m.content || '')
                        .replace(/<think>[\s\S]*?<\/think>/gi, '')
                        .replace(/\s+/g, ' ')
                        .trim()
                        .slice(0, 110) || '[Anhang / Bild]';
                    return (
                      <button
                        key={m.id}
                        data-split-msg={m.id}
                        type="button"
                        onClick={() => waehleNachricht(m, idx)}
                        className={`w-full text-left px-3 py-2 text-xs flex items-start gap-2 transition ${
                          istStart || istEnde
                            ? 'bg-[var(--lumina-accent-soft)] font-semibold'
                            : kommtMit
                            ? 'bg-emerald-500/10 hover:bg-emerald-500/15'
                            : 'opacity-50 hover:opacity-85'
                        }`}
                      >
                        <span className="shrink-0 font-mono text-[10px] px-1.5 py-0.5 rounded bg-black/8 dark:bg-white/10">
                          #{idx + 1}
                        </span>
                        <span className="shrink-0 text-[11px]">
                          {m.type === 'system_notice' ? '📌' : m.role === 'user' ? '👤' : '🤖'}
                        </span>
                        <span className="flex-1 truncate">{vorschau}</span>
                        {zeit && <span className="shrink-0 text-[10px] opacity-65">{zeit}</span>}
                        {istStart && (
                          <span className="shrink-0 inline-flex items-center gap-0.5 text-[10px] font-bold text-[var(--lumina-accent-text)]">
                            <Check className="w-3 h-3" /> Start
                          </span>
                        )}
                        {istEnde && (
                          <span className="shrink-0 inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                            <Flag className="w-3 h-3" /> Ende
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider opacity-75 mb-1">
                    {t('chatSplit.newTitleLabel')}
                  </label>
                  <input
                    type="text"
                    value={neuerTitel}
                    onChange={(e) => setNeuerTitel(e.target.value)}
                    className="w-full rounded-xl border border-black/15 dark:border-white/15 bg-transparent px-3 py-1.5 text-sm focus:outline-none focus:border-[var(--lumina-accent)]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mitUebergabeNotiz}
                      onChange={(e) => setMitUebergabeNotiz(e.target.checked)}
                      className="rounded"
                    />
                    <span>{t('chatSplit.handoffCheckbox')}</span>
                  </label>
                  {mitUebergabeNotiz && (
                    <textarea
                      rows={2}
                      value={uebergabeNotiz}
                      onChange={(e) => setUebergabeNotiz(e.target.value)}
                      placeholder="Optionaler 1–2-Satz-Kontext aus dem alten Chat…"
                      className="w-full rounded-xl border border-black/15 dark:border-white/15 bg-transparent px-3 py-1.5 text-xs focus:outline-none focus:border-[var(--lumina-accent)]"
                    />
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-3 border-t border-black/10 dark:border-white/10 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="mx-btn rounded-xl px-3.5 py-2 text-xs font-semibold border border-black/10 dark:border-white/15"
          >
            {t('chatSplit.cancelBtn')}
          </button>
          <button
            type="button"
            disabled={ladeAlleNachrichten || speichert || !gewaehlteStartId}
            onClick={async () => {
              setSpeichert(true);
              try {
                await onConfirmSplit({
                  startMessageId: gewaehlteStartId,
                  endMessageId: gewaehlteEndId || undefined,
                  neuerTitel,
                  uebergabeNotiz: mitUebergabeNotiz ? uebergabeNotiz : undefined,
                });
                onClose();
              } finally {
                setSpeichert(false);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-4 py-2 text-xs font-bold shadow-md hover:opacity-95 disabled:opacity-50"
          >
            {speichert ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Scissors className="w-3.5 h-3.5" />}
            <span>
              ✂️ #{startIdx + 1}–#{endIdx + 1} ({behalten}) in neuen Chat importieren
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
