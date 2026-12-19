import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Lock,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { chatSprungBus } from '../../modules/chatNavigation/ChatSprungBus';
import { defaultOsDockAppRegistry } from '../../modules/osDock/OsDockAppRegistry';
import type { OsDockPanelRenderProps } from '../../modules/osDock/osDockTypes';
import { setLastUniversalPreviewRequest } from '../universalVorschau/UniversalVorschauDockApp';
import {
  defaultHausBibliothekarClient,
  type BibliothekarKapitelEintrag,
  type BibliothekarQuellTyp,
  type BibliothekarUebersicht,
} from './BibliothekarClient';

const FILTER_REITER: Array<{ id: BibliothekarQuellTyp | 'all'; icon: string; key: string }> = [
  { id: 'all', icon: '📚', key: 'bibliothekar.filter.all' },
  { id: 'chats', icon: '💬', key: 'bibliothekar.filter.chats' },
  { id: 'files', icon: '📁', key: 'bibliothekar.filter.files' },
  { id: 'notes', icon: '📌', key: 'bibliothekar.filter.notes' },
  { id: 'todos', icon: '☑️', key: 'bibliothekar.filter.todos' },
  { id: 'sketches', icon: '✒️', key: 'bibliothekar.filter.sketches' },
  { id: 'memory_db', icon: '🗄️', key: 'bibliothekar.filter.memoryDb' },
  { id: 'readmes', icon: '📖', key: 'bibliothekar.filter.readmes' },
];

export const HausBibliothekarView: React.FC<{ dockProps?: OsDockPanelRenderProps }> = ({
  dockProps,
}) => {
  const { t } = useTranslation();
  const [suchbegriff, setSuchbegriff] = useState('');
  const [aktiveQuelle, setAktiveQuelle] = useState<BibliothekarQuellTyp | 'all'>('all');
  const [nurKiFrei, setNurKiFrei] = useState(false);
  const [uebersicht, setUebersicht] = useState<BibliothekarUebersicht | null>(null);
  const [laedt, setLaedt] = useState(true);
  const [offeneId, setOffeneId] = useState<string | null>(null);

  const ladeDaten = useCallback(async () => {
    setLaedt(true);
    const daten = await defaultHausBibliothekarClient.ladeKapitelIndex(suchbegriff, aktiveQuelle);
    setUebersicht(daten);
    dockProps?.onUpdateMeta?.({ badge: String(daten.kapitel.length) });
    setLaedt(false);
  }, [aktiveQuelle, dockProps, suchbegriff]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void ladeDaten();
    }, 160);
    return () => window.clearTimeout(timer);
  }, [ladeDaten]);

  const sichtbareKapitel = useMemo(() => {
    const liste = uebersicht?.kapitel || [];
    return nurKiFrei ? liste.filter((k) => k.kiSichtbar) : liste;
  }, [nurKiFrei, uebersicht]);

  const gesamtStat = useMemo(() => {
    if (!uebersicht) return { gesamt: 0, kiFrei: 0, gesperrt: 0 };
    return Object.values(uebersicht.statistik).reduce(
      (acc, s) => ({
        gesamt: acc.gesamt + s.gesamt,
        kiFrei: acc.kiFrei + s.kiFrei,
        gesperrt: acc.gesperrt + s.gesperrt,
      }),
      { gesamt: 0, kiFrei: 0, gesperrt: 0 }
    );
  }, [uebersicht]);

  const oeffneKapitelZiel = (eintrag: BibliothekarKapitelEintrag) => {
    const ziel = eintrag.sprungZiel;
    if (ziel.typ === 'file' && ziel.relPath) {
      setLastUniversalPreviewRequest({ relPath: ziel.relPath, name: eintrag.titel });
      defaultOsDockAppRegistry.openApp('universal-vorschau');
      return;
    }
    if (ziel.typ === 'notes') {
      defaultOsDockAppRegistry.openApp('notes-todo');
      return;
    }
    if (ziel.typ === 'sketch') {
      window.dispatchEvent(
        new CustomEvent('matrixel:os-open-stage', { detail: { stage: 'whiteboard' } })
      );
      return;
    }
    if (ziel.typ === 'chat' && ziel.zielId) {
      const auftrag = {
        conversationId: ziel.zielId,
        messageIndex: ziel.messageIndex,
        highlightQuery: suchbegriff.trim() || undefined,
      };
      chatSprungBus.springeZuNachricht(auftrag);
    }
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden text-[var(--mx-card-fg)] p-3 gap-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="w-4 h-4 shrink-0 text-[var(--lumina-accent-text)]" />
          <div className="min-w-0">
            <div className="text-xs font-bold truncate">{t('bibliothekar.header.title')}</div>
            <div className="text-[11px] opacity-70 truncate">
              {t('bibliothekar.header.stats', {
                total: String(gesamtStat.gesamt),
                aiFree: String(gesamtStat.kiFrei),
                locked: String(gesamtStat.gesperrt),
              })}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setNurKiFrei((v) => !v)}
            className="mx-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
            data-variant={nurKiFrei ? 'primary' : undefined}
          >
            <Sparkles className="w-3 h-3" />
            <span>{t('bibliothekar.filter.onlyAiVisible')}</span>
          </button>
          <button
            type="button"
            onClick={() => void ladeDaten()}
            title={t('bibliothekar.action.refresh')}
            className="mx-btn p-1.5 cursor-pointer"
          >
            <RefreshCw className={'w-3.5 h-3.5 ' + (laedt ? 'animate-spin' : '')} />
          </button>
        </div>
      </div>

      <div className="relative">
        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 opacity-60" />
        <input
          type="text"
          value={suchbegriff}
          onChange={(e) => setSuchbegriff(e.target.value)}
          placeholder={t('bibliothekar.search.placeholder')}
          className="mx-input w-full pl-8 pr-3 py-1.5 text-xs outline-none"
        />
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 shrink-0">
        {FILTER_REITER.map((r) => {
          const aktiv = aktiveQuelle === r.id;
          const anzahl =
            r.id === 'all'
              ? gesamtStat.gesamt
              : uebersicht?.statistik?.[r.id]?.gesamt ?? 0;
          return (
            <button
              key={r.id}
              type="button"
              data-shape="pill"
              data-variant={aktiv ? 'primary' : undefined}
              onClick={() => setAktiveQuelle(r.id)}
              className="mx-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap cursor-pointer shrink-0"
            >
              <span>{r.icon}</span>
              <span>{t(r.key)}</span>
              <span className="opacity-70">({anzahl})</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
        {sichtbareKapitel.length === 0 ? (
          <div className="mx-card p-4 text-center text-xs opacity-75">
            {laedt ? t('bibliothekar.state.loading') : t('bibliothekar.state.empty')}
          </div>
        ) : (
          sichtbareKapitel.map((eintrag) => {
            const offen = offeneId === eintrag.id;
            const kannSpringen = eintrag.sprungZiel.typ !== 'memory';
            return (
              <div key={eintrag.id} className="mx-card p-2.5 space-y-1.5 transition-all">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setOffeneId(offen ? null : eintrag.id)}
                    className="flex-1 text-left min-w-0 cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 text-[10px] opacity-70">
                      {offen ? (
                        <ChevronDown className="w-3 h-3 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3 h-3 shrink-0" />
                      )}
                      <span className="truncate">{eintrag.kapitelPfad}</span>
                    </div>
                    <div className="text-xs font-semibold truncate mt-0.5">{eintrag.titel}</div>
                    <div className="text-[11px] opacity-70 truncate">{eintrag.untertitel}</div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      title={
                        eintrag.kiSichtbar
                          ? t('bibliothekar.badge.aiAllowedHint')
                          : t('bibliothekar.badge.aiLockedHint')
                      }
                      className="mx-pill inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium"
                    >
                      {eintrag.kiSichtbar ? (
                        <>
                          <Sparkles className="w-2.5 h-2.5 text-[var(--lumina-accent-text)]" />
                          <span>{t('bibliothekar.badge.aiAllowed')}</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-2.5 h-2.5 opacity-80" />
                          <span>{t('bibliothekar.badge.aiLocked')}</span>
                        </>
                      )}
                    </span>
                    {kannSpringen && (
                      <button
                        type="button"
                        onClick={() => oeffneKapitelZiel(eintrag)}
                        title={t('bibliothekar.action.openTarget')}
                        className="mx-btn p-1 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="text-[11px] opacity-85 leading-relaxed">
                  {offen && eintrag.volltext ? (
                    <pre className="whitespace-pre-wrap font-sans text-[11px] max-h-56 overflow-y-auto mx-input p-2">
                      {eintrag.volltext}
                    </pre>
                  ) : (
                    <p className="line-clamp-2">{eintrag.vorschau}</p>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
