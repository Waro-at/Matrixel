import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  ExternalLink,
  Home,
  User,
  Cake,
  Clock,
} from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { MatrixelDockApp } from '../../modules/osDock/OsDockAppRegistry';
import type { OsDockPanelRenderProps } from '../../modules/osDock/osDockTypes';
import {
  defaultOsKalenderEngine,
  formatLocalIsoDate,
  type KalenderBereich,
  type KalenderFarbe,
} from './OsKalenderEngine';

const COLOR_DOT_CLASSES: Record<KalenderFarbe, string> = {
  accent: 'bg-[var(--lumina-accent)]',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  sky: 'bg-sky-500',
};

function baueMonatsTage(viewYear: number, viewMonth: number): Array<{ date: Date; iso: string; inMonth: boolean }> {
  const firstOfMonth = new Date(viewYear, viewMonth, 1);
  // Montag = 0 ... Sonntag = 6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(viewYear, viewMonth, 1 - startOffset);
  const cells: Array<{ date: Date; iso: string; inMonth: boolean }> = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    cells.push({
      date: d,
      iso: formatLocalIsoDate(d),
      inMonth: d.getMonth() === viewMonth,
    });
  }
  return cells;
}

const KalenderInhalt: React.FC<{ dockProps: OsDockPanelRenderProps }> = ({ dockProps }) => {
  const { language, t } = useTranslation();
  const isEn = language === 'en';

  const todayIso = formatLocalIsoDate(new Date());
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());
  const [selectedIso, setSelectedIso] = useState<string>(todayIso);
  const [dataRevision, setDataRevision] = useState(0);

  const [adding, setAdding] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftTime, setDraftTime] = useState('');
  const [draftScope, setDraftScope] = useState<KalenderBereich>('shared');
  const [draftYearly, setDraftYearly] = useState(false);

  useEffect(() => {
    return defaultOsKalenderEngine.abonniere(() => {
      setDataRevision((v) => v + 1);
    });
  }, []);

  useEffect(() => {
    const todayEntries = defaultOsKalenderEngine
      .gibEintraegeFuerTag(todayIso, isEn)
      .filter((e) => e.kind !== 'holiday' && !e.done);
    dockProps.onUpdateMeta({
      title: t('os.calendar.windowTitle'),
      badge: todayEntries.length > 0 ? String(todayEntries.length) : undefined,
    });
  }, [dataRevision, dockProps, isEn, t, todayIso]);

  const cells = useMemo(() => baueMonatsTage(viewYear, viewMonth), [viewYear, viewMonth]);

  const monthLabel = useMemo(() => {
    return new Date(viewYear, viewMonth, 1).toLocaleDateString(isEn ? 'en-US' : 'de-AT', {
      month: 'long',
      year: 'numeric',
    });
  }, [viewYear, viewMonth, isEn]);

  const selectedDateLabel = useMemo(() => {
    const [y, m, d] = selectedIso.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString(isEn ? 'en-US' : 'de-AT', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }, [selectedIso, isEn]);

  const selectedEntries = useMemo(
    () => defaultOsKalenderEngine.gibEintraegeFuerTag(selectedIso, isEn),
    [selectedIso, isEn, dataRevision]
  );

  const weekdays = useMemo(() => t('os.calendar.weekdaysShort').split(','), [t]);

  const stepMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const jumpToToday = () => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedIso(formatLocalIsoDate(now));
  };

  const handleSaveNewEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim()) return;
    defaultOsKalenderEngine.fuegeTerminHinzu({
      dateIso: selectedIso,
      timeStr: draftTime || undefined,
      title: draftTitle,
      scope: draftScope,
      yearly: draftYearly,
    });
    setDraftTitle('');
    setDraftTime('');
    setDraftYearly(false);
    setAdding(false);
    setDataRevision((v) => v + 1);
  };

  return (
    <div className="w-full h-full flex flex-col bg-[var(--mx-surface,transparent)] text-[var(--mx-card-fg)] select-none">
      {/* Kopfzeile */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--mx-card-border)]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => stepMonth(-1)}
            className="mx-btn p-1.5 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="min-w-[140px] text-center text-xs sm:text-sm font-bold capitalize">
            {monthLabel}
          </div>
          <button
            type="button"
            onClick={() => stepMonth(1)}
            className="mx-btn p-1.5 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={jumpToToday}
            className="mx-btn px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
          >
            {t('os.calendar.todayBtn')}
          </button>
          <button
            type="button"
            data-variant="primary"
            onClick={() => setAdding((v) => !v)}
            className="mx-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('os.calendar.newEventBtn')}</span>
          </button>
        </div>
      </div>

      {/* Hauptbereich: Monatsblatt + Tages-Agenda */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Monatsgitter */}
        <div className="lg:w-[58%] p-2.5 flex flex-col min-h-[220px] border-b lg:border-b-0 lg:border-r border-[var(--mx-card-border)]">
          <div className="grid grid-cols-7 gap-1 mb-1 text-center text-[10px] font-bold uppercase tracking-wider opacity-65">
            {weekdays.map((wd) => (
              <div key={wd}>{wd}</div>
            ))}
          </div>

          <div className="flex-1 grid grid-cols-7 grid-rows-6 gap-1">
            {cells.map((cell) => {
              const isToday = cell.iso === todayIso;
              const isSelected = cell.iso === selectedIso;
              const dayItems = defaultOsKalenderEngine.gibEintraegeFuerTag(cell.iso, isEn);
              const holiday = dayItems.find((x) => x.kind === 'holiday');
              const dots = dayItems.filter((x) => x.kind !== 'holiday').slice(0, 4);

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedIso(cell.iso)}
                  data-active={isSelected ? 'true' : undefined}
                  title={holiday ? `${holiday.emoji} ${holiday.title}` : cell.iso}
                  className={`mx-choice relative flex flex-col items-center justify-between p-1 rounded-xl text-xs transition-all cursor-pointer ${
                    cell.inMonth ? 'opacity-100' : 'opacity-40'
                  } ${
                    isToday
                      ? 'ring-2 ring-[var(--lumina-accent)] font-extrabold'
                      : 'font-semibold'
                  }`}
                >
                  <div className="w-full flex items-center justify-between px-0.5">
                    <span className={holiday ? 'text-rose-500 font-bold' : ''}>
                      {cell.date.getDate()}
                    </span>
                    {holiday?.emoji && (
                      <span className="text-[10px] leading-none">{holiday.emoji}</span>
                    )}
                  </div>

                  {dots.length > 0 && (
                    <div className="flex items-center gap-0.5 pb-0.5">
                      {dots.map((d) => (
                        <span
                          key={d.id}
                          className={`w-1.5 h-1.5 rounded-full ${COLOR_DOT_CLASSES[d.color]}`}
                        />
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Rechte / Untere Tages-Agenda */}
        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto p-3 space-y-2.5">
          <div className="text-xs font-bold text-[var(--lumina-accent-text)]">
            {selectedDateLabel}
          </div>

          {adding && (
            <form onSubmit={handleSaveNewEvent} className="mx-card p-2.5 space-y-2 text-xs">
              <input
                type="text"
                autoFocus
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder={t('os.calendar.titlePlaceholder')}
                className="mx-input w-full px-2.5 py-1.5 text-xs outline-none"
              />

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex items-center gap-1 mx-input px-2 py-1">
                  <Clock className="w-3.5 h-3.5 opacity-65" />
                  <input
                    type="time"
                    value={draftTime}
                    onChange={(e) => setDraftTime(e.target.value)}
                    className="bg-transparent text-xs outline-none font-mono"
                  />
                </div>

                <button
                  type="button"
                  data-active={draftScope === 'shared' ? 'true' : undefined}
                  onClick={() => setDraftScope('shared')}
                  className="mx-choice inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold cursor-pointer"
                >
                  <Home className="w-3 h-3 text-amber-500" />
                  <span>{t('os.calendar.scopeShared')}</span>
                </button>

                <button
                  type="button"
                  data-active={draftScope === 'user' ? 'true' : undefined}
                  onClick={() => setDraftScope('user')}
                  className="mx-choice inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold cursor-pointer"
                >
                  <User className="w-3 h-3 text-sky-500" />
                  <span>{t('os.calendar.scopeUser')}</span>
                </button>
              </div>

              <label className="flex items-center gap-1.5 text-[11px] opacity-85 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftYearly}
                  onChange={(e) => setDraftYearly(e.target.checked)}
                  className="accent-[var(--lumina-accent)]"
                />
                <Cake className="w-3.5 h-3.5 text-rose-400" />
                <span>{t('os.calendar.yearlyLabel')}</span>
              </label>

              <div className="flex items-center justify-end gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setAdding(false)}
                  className="mx-btn px-2.5 py-1 text-[11px] cursor-pointer"
                >
                  {t('os.calendar.cancelBtn')}
                </button>
                <button
                  type="submit"
                  data-variant="primary"
                  className="mx-btn px-3 py-1 text-[11px] font-semibold cursor-pointer"
                >
                  {t('os.calendar.saveBtn')}
                </button>
              </div>
            </form>
          )}

          {selectedEntries.length === 0 ? (
            <div className="py-6 text-center text-xs opacity-65 leading-relaxed px-2">
              {t('os.calendar.emptyDay')}
            </div>
          ) : (
            <div className="space-y-1.5">
              {selectedEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="mx-card flex items-center justify-between gap-2 px-2.5 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-base shrink-0">{entry.emoji || '📅'}</span>
                    <div className="min-w-0">
                      <div
                        className={`font-semibold truncate ${
                          entry.done ? 'line-through opacity-55' : ''
                        }`}
                      >
                        {entry.timeStr ? (
                          <span className="font-mono text-[11px] text-[var(--lumina-accent-text)] mr-1.5">
                            {entry.timeStr}
                          </span>
                        ) : null}
                        {entry.title}
                      </div>
                      <div className="text-[10px] opacity-65 truncate">
                        {entry.kind === 'holiday'
                          ? t('os.calendar.holidayBadge')
                          : entry.kind === 'todo'
                            ? `${t('os.calendar.todoBadge')} · ${entry.subtitle || ''}`
                            : entry.scope === 'shared'
                              ? `🏠 ${t('os.calendar.scopeShared')}`
                              : `👤 ${t('os.calendar.scopeUser')}`}
                      </div>
                    </div>
                  </div>

                  {entry.kind === 'event' && entry.rawEvent && (
                    <button
                      type="button"
                      onClick={() => {
                        defaultOsKalenderEngine.loescheTermin(
                          entry.rawEvent!.id,
                          entry.rawEvent!.scope
                        );
                        setDataRevision((v) => v + 1);
                      }}
                      title={t('os.calendar.deleteTooltip')}
                      className="mx-btn p-1.5 text-rose-500 opacity-75 hover:opacity-100 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {entry.kind === 'todo' && (
                    <button
                      type="button"
                      onClick={() =>
                        window.dispatchEvent(
                          new CustomEvent('matrixel:open-backdrop-stage', {
                            detail: { stage: 'notes-todo' },
                          })
                        )
                      }
                      title={t('os.calendar.openTodoBoard')}
                      className="mx-btn p-1.5 opacity-75 hover:opacity-100 cursor-pointer shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export class KalenderDockApp extends MatrixelDockApp {
  public constructor() {
    super({
      id: 'kalender',
      title: 'Kalender',
      icon: '📅',
      defaultZone: 'center-right',
      minWidthPx: 480,
      minHeightPx: 340,
    });
  }

  public override renderContent(props: OsDockPanelRenderProps): React.ReactNode {
    return <KalenderInhalt dockProps={props} />;
  }
}
