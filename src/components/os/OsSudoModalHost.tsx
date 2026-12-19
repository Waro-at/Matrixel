import { MxSelect } from '../../core/ui/MxSelect';
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { KeyRound, ShieldAlert } from 'lucide-react';
import { defaultOsSudoClient, type SudoAnfrageDetail } from '../../core/os/OsSudoClient';
import { useTranslation } from '../../i18n/LanguageContext';

export const OsSudoModalHost: React.FC = () => {
  const { t } = useTranslation();
  const [anfrage, setAnfrage] = useState<SudoAnfrageDetail | null>(null);
  const [passwort, setPasswort] = useState('');
  const [minuten, setMinuten] = useState(5);
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);

  useEffect(() => {
    const onPrompt = (ev: Event) => {
      const detail = (ev as CustomEvent<SudoAnfrageDetail>).detail;
      setPasswort('');
      setFehler('');
      setAnfrage(detail);
    };
    window.addEventListener('matrixel:sudo-prompt', onPrompt);
    return () => window.removeEventListener('matrixel:sudo-prompt', onPrompt);
  }, []);

  if (!anfrage || typeof document === 'undefined') return null;

  const schliessen = (ok: boolean) => {
    const cb = anfrage.resolve;
    setAnfrage(null);
    setPasswort('');
    cb(ok);
  };

  const absenden = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwort) return;
    setLaeuft(true);
    setFehler('');
    const erg = await defaultOsSudoClient.entsperre(passwort, minuten);
    setLaeuft(false);
    if (erg.ok) schliessen(true);
    else setFehler(erg.nachricht || t('os.sudo.wrongPw'));
  };

  return createPortal(
    <div className="fixed inset-0 z-[9500] flex items-center justify-center bg-black/45 backdrop-blur-sm p-4">
      <form onSubmit={absenden} className="mx-ui-modal w-full max-w-sm p-5 space-y-3.5 select-none">
        <div className="flex items-center gap-2.5">
          <div className="mx-ui-chip p-2">
            <KeyRound className="w-5 h-5 text-[var(--lumina-accent)]" />
          </div>
          <div>
            <div className="text-sm font-extrabold">{t('os.sudo.title')}</div>
            <div className="text-[11px] mx-ui-muted">{t('os.sudo.subtitle')}</div>
          </div>
        </div>

        <div className="mx-ui-subcard p-2.5 text-xs font-semibold flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 text-[var(--lumina-accent)] shrink-0 mt-0.5" />
          <span>{anfrage.grund}</span>
        </div>

        <input
          type="password"
          autoFocus
          value={passwort}
          onChange={(e) => setPasswort(e.target.value)}
          placeholder={t('os.sudo.placeholder')}
          className="mx-ui-input w-full px-3 py-2 text-sm"
        />

        <label className="flex items-center justify-between text-xs mx-ui-muted">
          <span>{t('os.sudo.leaseLabel')}</span>
          <MxSelect
            value={String(minuten)}
            onChange={(val) => setMinuten(Number(val))}
            align="right"
            options={[
              { value: '1', label: '1 Min.' },
              { value: '5', label: '5 Min.' },
              { value: '15', label: '15 Min.' },
            ]}
          />
        </label>

        {fehler && <div className="mx-ui-danger-box px-3 py-1.5 text-xs font-bold">{fehler}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={() => schliessen(false)} className="mx-ui-btn px-3.5 py-1.5 text-xs font-bold cursor-pointer">
            {t('os.fm.no')}
          </button>
          <button type="submit" disabled={laeuft || !passwort} className="mx-ui-btn-primary px-4 py-1.5 text-xs font-extrabold cursor-pointer disabled:opacity-50">
            {laeuft ? '…' : t('os.sudo.unlockBtn')}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
};
