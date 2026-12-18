import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BellRing, Delete, Keyboard, X } from 'lucide-react';
import { defaultOsBildschirmTastaturEngine } from '../../core/os/OsBildschirmTastaturEngine';
import { defaultOsWeckerUndKlangEngine } from '../../core/os/OsWeckerUndKlangEngine';
import { useTranslation } from '../../i18n/LanguageContext';

const REIHEN = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'ß'],
  ['q', 'w', 'e', 'r', 't', 'z', 'u', 'i', 'o', 'p', 'ü'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'ö', 'ä'],
  ['y', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.', '-', '?'],
];

export const OsAlarmUndTastaturHost: React.FC = () => {
  const { t } = useTranslation();
  const [weckerSt, setWeckerSt] = useState(() => defaultOsWeckerUndKlangEngine.gibZustand());
  const [tastaturSt, setTastaturSt] = useState(() => defaultOsBildschirmTastaturEngine.gibZustand());

  useEffect(() => {
    const u1 = defaultOsWeckerUndKlangEngine.subscribe(() => setWeckerSt({ ...defaultOsWeckerUndKlangEngine.gibZustand() }));
    const u2 = defaultOsBildschirmTastaturEngine.subscribe(() => setTastaturSt({ ...defaultOsBildschirmTastaturEngine.gibZustand() }));
    return () => { u1(); u2(); };
  }, []);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      {weckerSt.aktiverAlarm && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[9600] w-[92vw] max-w-md mx-ui-modal p-4 space-y-3 select-none animate-bounce">
          <div className="flex items-center gap-3">
            <div className="mx-ui-chip p-2.5">
              <BellRing className="w-6 h-6 text-[var(--lumina-accent)]" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs uppercase font-extrabold mx-ui-muted">{t('os.alarm.ringing')}</div>
              <div className="text-base font-extrabold truncate">{weckerSt.aktiverAlarm.titel}</div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => defaultOsWeckerUndKlangEngine.schlummern(5)} className="mx-ui-btn py-2 text-xs font-extrabold cursor-pointer">
              😴 {t('os.alarm.snooze5')}
            </button>
            <button type="button" onClick={() => defaultOsWeckerUndKlangEngine.stoppeKlingeln()} className="mx-ui-btn-primary py-2 text-xs font-extrabold cursor-pointer">
              ✓ {t('os.alarm.dismiss')}
            </button>
          </div>
        </div>
      )}

      {tastaturSt.offen && (
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="fixed bottom-2 left-1/2 -translate-x-1/2 z-[9400] w-[96vw] max-w-3xl mx-ui-modal p-3 space-y-1.5 select-none"
        >
          <div className="flex items-center justify-between px-1 pb-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
              <Keyboard className="w-4 h-4 text-[var(--lumina-accent)]" />
              {t('os.vkbd.title')}
            </span>
            <button type="button" onClick={() => defaultOsBildschirmTastaturEngine.schalteOffen(false)} className="mx-ui-btn p-1 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          {REIHEN.map((reihe, rIdx) => (
            <div key={rIdx} className="grid grid-cols-11 gap-1">
              {reihe.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => defaultOsBildschirmTastaturEngine.sendeTaste(ch)}
                  className="mx-ui-btn py-2.5 text-sm font-extrabold cursor-pointer"
                >
                  {tastaturSt.gross ? ch.toUpperCase() : ch}
                </button>
              ))}
            </div>
          ))}

          <div className="grid grid-cols-12 gap-1 pt-0.5">
            <button
              type="button"
              onClick={() => defaultOsBildschirmTastaturEngine.schalteGross()}
              className={`${tastaturSt.gross ? 'mx-ui-btn-primary' : 'mx-ui-btn'} col-span-2 py-2.5 text-xs font-extrabold cursor-pointer`}
            >
              ⇧ Shift
            </button>
            <button
              type="button"
              onClick={() => defaultOsBildschirmTastaturEngine.sendeTaste(' ')}
              className="mx-ui-btn col-span-6 py-2.5 text-xs font-extrabold cursor-pointer"
            >
              ␣ {t('os.vkbd.space')}
            </button>
            <button
              type="button"
              onClick={() => defaultOsBildschirmTastaturEngine.sendeTaste('BACKSPACE')}
              className="mx-ui-btn col-span-2 py-2.5 text-xs font-extrabold inline-flex items-center justify-center cursor-pointer"
            >
              <Delete className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => defaultOsBildschirmTastaturEngine.sendeTaste('ENTER')}
              className="mx-ui-btn-primary col-span-2 py-2.5 text-xs font-extrabold cursor-pointer"
            >
              ↵ Enter
            </button>
          </div>
        </div>
      )}
    </>,
    document.body
  );
};
