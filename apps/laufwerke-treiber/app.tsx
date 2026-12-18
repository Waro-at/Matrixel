import React, { useCallback, useEffect, useState } from 'react';

const formatGb = (b: number) => (!b ? '0 GB' : b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : `${Math.round(b / 1048576)} MB`);

export default function LaufwerkeUndTreiberApp({ sdk }: { sdk: any }) {
  const en = Boolean(sdk.i18n?.istEnglisch);
  const [tab, setTab] = useState<'disks' | 'drivers'>('disks');
  const [daten, setDaten] = useState<any>(null);
  const [ziel, setZiel] = useState<string | null>(null);
  const [fsTyp, setFsTyp] = useState<'vfat' | 'exfat' | 'ext4'>('exfat');
  const [label, setLabel] = useState('MATRIXEL');
  const [meldung, setMeldung] = useState('');
  const [laeuft, setLaeuft] = useState(false);

  const lade = useCallback(async () => { const r = await sdk.os.leseLaufwerkeUndTreiber(); if (r) setDaten(r); }, [sdk.os]);
  useEffect(() => { void lade(); }, [lade]);

  return (
    <div className="mx-ui-shell h-full flex flex-col gap-3 p-4 overflow-y-auto select-none text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--mx-divider-color)]">
        <div>
          <div className="text-sm font-extrabold">💽 {en ? 'Disks, Partitions & Drivers' : 'Laufwerke, Partitionen & Treiber'}</div>
          <div className="text-[11px] mx-ui-muted">{daten?.kernelVersion || 'Linux'}</div>
        </div>
        <div className="flex gap-1.5">
          <button type="button" onClick={() => setTab('disks')} className={`${tab === 'disks' ? 'mx-ui-btn-primary' : 'mx-ui-btn'} px-3 py-1.5 font-extrabold cursor-pointer`}>💽 {en ? 'Partitions' : 'Partitionen'}</button>
          <button type="button" onClick={() => setTab('drivers')} className={`${tab === 'drivers' ? 'mx-ui-btn-primary' : 'mx-ui-btn'} px-3 py-1.5 font-extrabold cursor-pointer`}>🧩 {en ? 'Drivers' : 'Treiber'}</button>
        </div>
      </div>

      {meldung && <div className="mx-ui-chip px-3 py-2 font-bold">{meldung}</div>}

      {!daten ? (
        <div className="py-8 text-center mx-ui-muted">{en ? 'Reading hardware…' : 'Lese Linux-Hardware…'}</div>
      ) : tab === 'disks' ? (
        <div className="space-y-3">
          {(daten.laufwerke || []).map((disk: any) => (
            <div key={disk.pfad} className="mx-ui-card p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="font-extrabold text-sm">{disk.wechselmedium ? '🔌 ' : '💽 '}{disk.modell}</span>
                  <span className="ml-2 text-[11px] font-mono mx-ui-muted">{disk.pfad} · {disk.bus}</span>
                </div>
                <span className="mx-ui-chip px-2 py-0.5 font-extrabold">{formatGb(disk.groesseBytes)}</span>
              </div>

              <div className="mx-ui-subcard h-7 w-full overflow-hidden flex p-0.5 gap-0.5">
                {(disk.partitionen || []).map((p: any) => (
                  <div key={p.pfad} style={{ width: `${Math.max(14, Math.round((p.groesseBytes / Math.max(1, disk.groesseBytes)) * 100))}%` }} className="mx-ui-chip h-full flex items-center justify-center px-1.5 text-[10px] font-extrabold truncate">
                    {p.name} · {p.dateisystem || 'raw'}
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                {(disk.partitionen || []).map((p: any) => (
                  <div key={p.pfad} className="mx-ui-subcard flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
                    <div className="space-x-2">
                      <span className="font-mono font-bold">{p.pfad}</span>
                      <span className="font-bold text-[var(--lumina-accent-text)]">{p.dateisystem.toUpperCase()}</span>
                      <span className="mx-ui-muted">{formatGb(p.groesseBytes)}</span>
                      {p.mountpunkt && <span className="font-mono mx-ui-muted">→ {p.mountpunkt}</span>}
                    </div>
                    {disk.systemPlatte ? (
                      <span className="text-[10px] mx-ui-muted">🛡️ {en ? 'Protected' : 'System geschützt'}</span>
                    ) : (
                      <button type="button" onClick={() => setZiel(p.pfad)} className="mx-ui-btn px-2.5 py-1 text-[10px] font-extrabold cursor-pointer">
                        🧹 {en ? 'Format…' : 'Formatieren…'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}

          {ziel && (
            <div className="mx-ui-danger-box p-3.5 space-y-2.5">
              <div className="font-extrabold text-sm">⚠️ {en ? `Format ${ziel} (sudo)?` : `Wechselmedium ${ziel} formatieren (sudo)?`}</div>
              <div className="flex flex-wrap gap-2">
                <select value={fsTyp} onChange={(e) => setFsTyp(e.target.value as any)} className="mx-ui-input px-2.5 py-1.5 font-bold">
                  <option value="exfat">exFAT</option>
                  <option value="vfat">FAT32</option>
                  <option value="ext4">ext4</option>
                </select>
                <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} className="mx-ui-input px-2.5 py-1.5 font-bold w-32" />
                <button type="button" disabled={laeuft} onClick={async () => { setLaeuft(true); const e = await sdk.os.formatiereWechselmedium(ziel, fsTyp, label); setMeldung(e.nachricht); setZiel(null); setLaeuft(false); await lade(); }} className="mx-ui-btn-primary px-3 py-1.5 font-extrabold cursor-pointer">
                  {laeuft ? '…' : (en ? 'Format Now' : 'Jetzt formatieren')}
                </button>
                <button type="button" onClick={() => setZiel(null)} className="mx-ui-btn px-3 py-1.5 font-bold cursor-pointer">{en ? 'Cancel' : 'Abbrechen'}</button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {(daten.treiber || []).map((t: any) => (
            <div key={t.slot} className="mx-ui-card p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="text-[10px] uppercase tracking-wider font-bold text-[var(--lumina-accent-text)]">{t.kategorie} · PCI {t.slot}</div>
                <div className="font-bold truncate">{t.geraet}</div>
                <div className="text-[10px] mx-ui-muted">Module: {t.kernelModule}</div>
              </div>
              <div className="mx-ui-chip px-2.5 py-1 font-mono text-[11px] font-extrabold shrink-0">✓ {t.kernelTreiber}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
