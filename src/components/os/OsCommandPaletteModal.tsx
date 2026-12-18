import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Command, CornerDownLeft, X } from 'lucide-react';
import type { IOsBefehl, OsBefehlsKategorie } from '../../core/os/commandBus/OsBefehlsTypen';
import { defaultOsCommandBus } from '../../core/os/commandBus/OsCommandBus';
import { initialisiereOsKernBefehle } from '../../core/os/commandBus/OsKernBefehle';
import { useTranslation } from '../../i18n/LanguageContext';
import { SprachEingabeKnopf } from '../shared/SprachEingabeKnopf';

export interface OsCommandPaletteModalProps {
  offen: boolean;
  onClose: () => void;
}

const KATEGORIE_REIHENFOLGE: OsBefehlsKategorie[] = [
  'navigation',
  'dateien',
  'audio',
  'system',
  'apps',
];

export const OsCommandPaletteModal: React.FC<OsCommandPaletteModalProps> = ({
  offen,
  onClose,
}) => {
  const { t, language } = useTranslation();
  const [eingabe, setEingabe] = useState('');
  const [auswahlIndex, setAuswahlIndex] = useState(0);
  const [, setBusTick] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    initialisiereOsKernBefehle();
    return defaultOsCommandBus.subscribe(() => setBusTick((v) => v + 1));
  }, []);

  useEffect(() => {
    if (!offen) return;
    setEingabe('');
    setAuswahlIndex(0);
    window.setTimeout(() => inputRef.current?.focus(), 20);
  }, [offen]);

  const treffer = useMemo(() => {
    void offen;
    return defaultOsCommandBus.suche(eingabe);
  }, [eingabe, offen]);

  const ausstehend = defaultOsCommandBus.gibAusstehendeBestaetigung();
  const letzteMeldung = defaultOsCommandBus.gibLetzteMeldung();

  if (!offen || typeof document === 'undefined') return null;

  const fuehreBefehlAus = async (befehl: IOsBefehl) => {
    const erg = await defaultOsCommandBus.fuehreAus(befehl.id, {
      roherText: eingabe,
      sprache: language === 'en' ? 'en' : 'de',
    });
    if (erg.ok && befehl.sicherheit === 'gruen') {
      window.setTimeout(() => onClose(), 380);
    }
  };

  const verarbeiteFreitextOderSprache = async (satz: string) => {
    const sauber = satz.trim();
    if (!sauber) return;
    setEingabe(sauber);
    const { erkannt, ergebnis } = await defaultOsCommandBus.verarbeiteSprachOderTextBefehl(
      sauber,
      language === 'en' ? 'en' : 'de'
    );
    if (erkannt && ergebnis.ok && ergebnis.sicherheitsStufe === 'gruen') {
      window.setTimeout(() => onClose(), 520);
    }
  };

  const ampelBadge = (sicherheit: IOsBefehl['sicherheit']) => {
    if (sicherheit === 'rot') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/18 border border-rose-500/40 px-2 py-0.5 text-[10px] font-bold text-rose-400">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
          {t('os.cmd.safetyRed')}
        </span>
      );
    }
    if (sicherheit === 'gelb') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/18 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
          {t('os.cmd.safetyYellow')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
        {t('os.cmd.safetyGreen')}
      </span>
    );
  };

  return createPortal(
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[140] bg-black/55 backdrop-blur-xs flex items-start justify-center pt-14 sm:pt-20 px-3"
    >
      <div
        style={{
          background: 'var(--mx-surface, #11161F)',
          borderColor: 'var(--mx-card-border, rgba(255,255,255,0.16))',
          color: 'var(--mx-text, #f8fafc)',
        }}
        className="w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-black/10 dark:border-white/10">
          <div className="inline-flex items-center gap-2 text-xs font-bold">
            <Command className="w-4 h-4 text-[var(--lumina-accent)]" />
            <span>{t('os.cmd.modalTitle')}</span>
          </div>
          <div className="inline-flex items-center gap-2">
            <span className="rounded-md border border-black/10 dark:border-white/15 px-2 py-0.5 text-[10px] font-mono opacity-75">
              {t('os.cmd.shortcutHint')}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 px-3.5 py-2.5 border-b border-black/10 dark:border-white/10">
          <input
            ref={inputRef}
            type="text"
            value={eingabe}
            onChange={(e) => {
              setEingabe(e.target.value);
              setAuswahlIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setAuswahlIndex((i) => (treffer.length ? (i + 1) % treffer.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setAuswahlIndex((i) =>
                  treffer.length ? (i - 1 + treffer.length) % treffer.length : 0
                );
              } else if (e.key === 'Enter') {
                e.preventDefault();
                const hatZahl = /\d/.test(eingabe);
                if (hatZahl || treffer.length === 0 || ausstehend) {
                  void verarbeiteFreitextOderSprache(eingabe);
                } else {
                  const ziel = treffer[auswahlIndex] || treffer[0];
                  if (ziel) void fuehreBefehlAus(ziel);
                }
              }
            }}
            placeholder={t('os.cmd.searchPlaceholder')}
            className="flex-1 min-w-0 bg-transparent text-sm outline-none placeholder:opacity-55"
          />
          <SprachEingabeKnopf
            kompakt
            sprache={language === 'en' ? 'en-US' : 'de-DE'}
            titelStart={t('os.cmd.voiceStartTooltip')}
            onTextErkannt={(gesprochen) => void verarbeiteFreitextOderSprache(gesprochen)}
          />
        </div>

        {ausstehend && (
          <div className="m-3 rounded-xl border border-rose-500/50 bg-rose-500/15 p-3 space-y-2 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-rose-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{t('os.cmd.confirmHeader')}</span>
            </div>
            <p className="opacity-90">
              {t('os.cmd.confirmPrompt', {
                title: defaultOsCommandBus.gibBefehlsTitel(ausstehend.befehl),
              })}
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void defaultOsCommandBus.bestaetigeAusstehend()}
                className="rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-white font-bold"
              >
                {t('os.cmd.confirmYes')}
              </button>
              <button
                type="button"
                onClick={() => defaultOsCommandBus.brecheAusstehendAb()}
                className="rounded-lg border border-white/20 px-3 py-1.5 font-semibold hover:bg-white/10"
              >
                {t('os.cmd.confirmCancel')}
              </button>
            </div>
          </div>
        )}

        {letzteMeldung && !ausstehend && (
          <div
            className={`mx-3 mt-2.5 rounded-xl px-3 py-1.5 text-xs font-medium ${
              letzteMeldung.ok
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-200 border border-amber-500/30'
            }`}
          >
            {letzteMeldung.nachricht}
          </div>
        )}

        <div className="max-h-[52vh] overflow-y-auto p-2.5 space-y-2">
          {treffer.length === 0 ? (
            <div className="py-8 text-center text-xs opacity-65">{t('os.cmd.noMatches')}</div>
          ) : (
            KATEGORIE_REIHENFOLGE.map((kat) => {
              const gruppe = treffer.filter((b) => b.kategorie === kat);
              if (gruppe.length === 0) return null;
              return (
                <div key={kat} className="space-y-1">
                  <div className="px-2 pt-1 text-[10px] font-bold uppercase tracking-wider opacity-55">
                    {t(`os.cmd.cat.${kat}`)}
                  </div>
                  {gruppe.map((befehl) => {
                    const globalIdx = treffer.indexOf(befehl);
                    const aktiv = globalIdx === auswahlIndex;
                    return (
                      <button
                        key={befehl.id}
                        type="button"
                        onMouseEnter={() => setAuswahlIndex(globalIdx)}
                        onClick={() => void fuehreBefehlAus(befehl)}
                        className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                          aktiv
                            ? 'bg-[var(--lumina-accent-soft)]/55 border border-[var(--lumina-accent)]/45'
                            : 'border border-transparent hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2.5 min-w-0">
                          <span className="text-base shrink-0">{befehl.icon}</span>
                          <span className="font-semibold truncate">
                            {defaultOsCommandBus.gibBefehlsTitel(befehl)}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 shrink-0">
                          {ampelBadge(befehl.sicherheit)}
                          {aktiv && <CornerDownLeft className="w-3.5 h-3.5 opacity-65" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
