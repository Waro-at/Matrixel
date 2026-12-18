import React, { useState } from 'react';
import { Globe, HardDrive, Images, ScanLine } from 'lucide-react';
import { defaultOsLinuxWerkzeugeClient } from '../../core/os/OsLinuxWerkzeugeClient';
import { useTranslation } from '../../i18n/LanguageContext';
import { defaultOsDockAppRegistry } from '../osDock/OsDockAppRegistry';

interface Props {
  currentDir: string;
  onRefreshDir: (zielDir?: string) => void;
  onNotice: (msg: string) => void;
}

export const DateiLinuxWerkzeugLeiste: React.FC<Props> = ({ currentDir, onRefreshDir, onNotice }) => {
  const { t } = useTranslation();
  const [scanLaeuft, setScanLaeuft] = useState(false);
  const [netzOffen, setNetzOffen] = useState(false);
  const [netzLaeuft, setNetzLaeuft] = useState(false);
  const [serverListe, setServerListe] = useState<Array<{ id: string; name: string; host: string; vorschlagZiel: string; eingehaengtAls?: string }>>([]);
  const [aktiveMounts, setAktiveMounts] = useState<Array<{ name: string; relPath: string }>>([]);
  const [eigenName, setEigenName] = useState('Server');
  const [eigenQuelle, setEigenQuelle] = useState('matrixel@192.168.0.145:/home/matrixel');

  const ladeNetzwerk = async () => {
    setNetzLaeuft(true);
    try {
      const daten = await defaultOsLinuxWerkzeugeClient.ladeNetzwerkMounts();
      setServerListe(daten.server);
      setAktiveMounts(daten.eingehaengt);
    } catch {}
    setNetzLaeuft(false);
  };

  const oeffneApp = (id: string) => {
    window.dispatchEvent(new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'desktop', forceOpen: true } }));
    defaultOsDockAppRegistry.openApp(`runtime-app:${id}`);
  };

  return (
    <div className="space-y-1.5 shrink-0">
      <div className="grid grid-cols-4 gap-1">
        <button
          type="button"
          disabled={scanLaeuft}
          onClick={async () => {
            setScanLaeuft(true);
            onNotice(t('os.tools.scanningWait'));
            const erg = await defaultOsLinuxWerkzeugeClient.scanneDokument(currentDir, 200);
            onNotice(erg.nachricht);
            if (erg.ok) onRefreshDir(currentDir);
            setScanLaeuft(false);
          }}
          className="mx-ui-btn inline-flex items-center justify-center gap-1 py-1.5 px-1 text-[10px] font-semibold cursor-pointer"
          title={t('os.tools.scanTooltip')}
        >
          <ScanLine className="w-3 h-3 text-[var(--lumina-accent)] shrink-0" />
          <span className="truncate">{scanLaeuft ? '…' : t('os.tools.scanBtn')}</span>
        </button>

        <button
          type="button"
          onClick={() => { const n = !netzOffen; setNetzOffen(n); if (n) void ladeNetzwerk(); }}
          className={`${netzOffen ? 'mx-ui-btn-primary' : 'mx-ui-btn'} inline-flex items-center justify-center gap-1 py-1.5 px-1 text-[10px] font-semibold cursor-pointer`}
          title={t('os.tools.netTooltip')}
        >
          <Globe className="w-3 h-3 shrink-0" />
          <span className="truncate">{t('os.tools.netBtn')}</span>
        </button>

        <button type="button" onClick={() => oeffneApp('laufwerke-treiber')} className="mx-ui-btn inline-flex items-center justify-center gap-1 py-1.5 px-1 text-[10px] font-semibold cursor-pointer" title={t('os.tools.disksBtn')}>
          <HardDrive className="w-3 h-3 text-[var(--lumina-accent)] shrink-0" />
          <span className="truncate">{t('os.tools.disksShort')}</span>
        </button>

        <button type="button" onClick={() => oeffneApp('foto-galerie')} className="mx-ui-btn inline-flex items-center justify-center gap-1 py-1.5 px-1 text-[10px] font-semibold cursor-pointer" title={t('os.tools.galleryBtn')}>
          <Images className="w-3 h-3 text-[var(--lumina-accent)] shrink-0" />
          <span className="truncate">{t('os.tools.galleryShort')}</span>
        </button>
      </div>

      {netzOffen && (
        <div className="mx-ui-card p-2.5 space-y-2 text-xs">
          <div className="font-extrabold text-[11px] uppercase tracking-wider text-[var(--lumina-accent-text)]">
            🌐 {t('os.tools.netTitle')}
          </div>
          {serverListe.map((srv) => (
            <div key={srv.id} className="mx-ui-subcard flex items-center justify-between gap-2 px-2.5 py-1.5">
              <div className="min-w-0">
                <div className="font-bold truncate">{srv.name}</div>
                <div className="text-[10px] mx-ui-muted truncate">{srv.vorschlagZiel}</div>
              </div>
              {srv.eingehaengtAls ? (
                <button type="button" onClick={() => onRefreshDir(srv.eingehaengtAls)} className="mx-ui-btn-primary shrink-0 px-2.5 py-1 text-[11px] font-extrabold cursor-pointer">
                  {t('os.tools.openMount')}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={netzLaeuft}
                  onClick={async () => {
                    setNetzLaeuft(true);
                    const erg = await defaultOsLinuxWerkzeugeClient.steuereNetzwerkMount({ action: 'mount', name: srv.id === 'pi-lan' ? 'Matrixel-Pi' : srv.host, source: srv.vorschlagZiel });
                    onNotice(erg.nachricht);
                    await ladeNetzwerk();
                    if (erg.ok && erg.relPath) onRefreshDir(erg.relPath);
                    setNetzLaeuft(false);
                  }}
                  className="mx-ui-btn shrink-0 px-2.5 py-1 text-[11px] font-extrabold cursor-pointer"
                >
                  {t('os.tools.mountBtn')}
                </button>
              )}
            </div>
          ))}
          {aktiveMounts.map((m) => (
            <div key={m.name} className="flex items-center justify-between text-[11px] pt-1">
              <button type="button" onClick={() => onRefreshDir(m.relPath)} className="text-[var(--lumina-accent-text)] underline font-semibold cursor-pointer">📂 {m.relPath}</button>
              <button type="button" onClick={async () => { const e = await defaultOsLinuxWerkzeugeClient.steuereNetzwerkMount({ action: 'unmount', name: m.name }); onNotice(e.nachricht); await ladeNetzwerk(); onRefreshDir(''); }} className="mx-ui-muted hover:underline text-[10px] cursor-pointer">{t('os.tools.unmountBtn')}</button>
            </div>
          ))}
          <div className="pt-1 space-y-1.5">
            <div className="flex gap-1">
              <input type="text" value={eigenName} onChange={(e) => setEigenName(e.target.value)} className="mx-ui-input w-20 px-2 py-1 text-[11px]" />
              <input type="text" value={eigenQuelle} onChange={(e) => setEigenQuelle(e.target.value)} className="mx-ui-input flex-1 min-w-0 px-2 py-1 text-[11px]" />
            </div>
            <button type="button" disabled={netzLaeuft} onClick={async () => { setNetzLaeuft(true); const e = await defaultOsLinuxWerkzeugeClient.steuereNetzwerkMount({ action: 'mount', name: eigenName, source: eigenQuelle }); onNotice(e.nachricht); await ladeNetzwerk(); if (e.ok && e.relPath) onRefreshDir(e.relPath); setNetzLaeuft(false); }} className="mx-ui-btn-primary w-full py-1 text-[11px] font-bold cursor-pointer">
              ⚡ {t('os.tools.mountCustomBtn')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
