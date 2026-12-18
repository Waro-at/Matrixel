import React, { useEffect, useState } from 'react';
import { Cpu, HardDrive, Power, RefreshCw, RotateCcw, ShieldAlert } from 'lucide-react';
import type { AppSettings, CloudUser } from '../../types/chat';
import { OsLinuxMigrationCard } from './OsLinuxMigrationCard';
import { SettingsDataVaultSection } from './SettingsDataVaultSection';

interface OsHardwareStatus {
  ok: boolean;
  version: string;
  hostname: string;
  plattform: string;
  laufzeitMinuten: number;
  cpuKerne: number;
  cpuLast1m: number;
  ramGesamtGb: number;
  ramFreiGb: number;
  ssdGesamtGb: number;
  ssdFreiGb: number;
  ssdBelegtProzent: number;
  kioskGuiAktiv: boolean;
  recoveryAirbag: string | null;
}

export interface SystemUndSicherungStageProps {
  isLivingRoom: boolean;
  cloudUser: CloudUser | null;
  settings: AppSettings;
  totalChatsCount: number;
  onExportAllChats: () => void;
  onImportChats: (file: File) => void;
  onRefreshCloudHealth?: () => void | Promise<void>;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  setConfirmClear: React.Dispatch<React.SetStateAction<boolean>>;
}

export const SystemUndSicherungStage: React.FC<SystemUndSicherungStageProps> = ({
  isLivingRoom,
  cloudUser,
  settings,
  totalChatsCount,
  onExportAllChats,
  onImportChats,
  onRefreshCloudHealth,
  onUpdateSettings,
  setConfirmClear,
}) => {
  const [hw, setHw] = useState<OsHardwareStatus | null>(null);
  const [powerFeedback, setPowerFeedback] = useState<string | null>(null);

  const ladeHardware = async () => {
    try {
      const res = await fetch('/api/os/system/status', { cache: 'no-store' });
      if (res.ok) {
        setHw((await res.json()) as OsHardwareStatus);
      }
    } catch {
      // Auf Android-APK / ohne lokalen Node-Server bleibt die Karte im ruhigen App-Modus
    }
  };

  useEffect(() => {
    void ladeHardware();
  }, []);

  const sendePowerBefehl = async (
    aktion: 'restart-service' | 'restart-gui' | 'reboot' | 'poweroff',
    frage: string
  ) => {
    if (!window.confirm(frage)) return;
    try {
      const res = await fetch('/api/os/system/power', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aktion }),
      });
      const data = (await res.json()) as { ok?: boolean; nachricht?: string; fehler?: string };
      setPowerFeedback(data.nachricht || data.fehler || 'Befehl gesendet.');
    } catch {
      setPowerFeedback('Nur auf PC / Raspberry-Pi-Maschine verfügbar.');
    }
  };

  const cardShell = isLivingRoom
    ? 'rounded-[28px] bg-white/65 dark:bg-white/[0.045] backdrop-blur-xl border border-white/70 dark:border-white/10 shadow-[0_12px_36px_rgba(15,23,42,0.06)] p-6 space-y-4'
    : 'rounded-2xl bg-white/75 dark:bg-black/35 backdrop-blur-xl border border-[var(--lumina-accent)]/30 shadow-xs p-5 space-y-4';

  return (
    <div className="space-y-6">
      {/* Karte 1: Linux-Maschine, Hardware-Puls & Wohnzimmer-Power (ersetzt fehlenden Linux-Desktop!) */}
      <div className={cardShell}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-base font-bold text-[#1F1F1F] dark:text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[var(--lumina-accent)]" />
              <span>Linux-Maschine, Recovery-Airbag & ⏻ Stromsteuerung</span>
            </div>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
              Da Matrixel ohne Linux-Desktop direkt im Vollbild startet, steuerst du Hardware,
              Dienst-Neustart und Herunterfahren direkt hier.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void ladeHardware()}
            className="inline-flex items-center gap-1 rounded-xl border border-black/10 dark:border-white/15 px-3 py-1.5 text-xs font-semibold text-[#1F1F1F] dark:text-white"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Puls messen</span>
          </button>
        </div>

        {hw ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.03] p-3">
              <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">Maschine</div>
              <div className="text-xs font-bold text-[#1F1F1F] dark:text-white truncate mt-0.5">
                {hw.hostname} ({hw.plattform})
              </div>
              <div className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                Läuft seit {hw.laufzeitMinuten} Min.
              </div>
            </div>

            <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.03] p-3">
              <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">CPU & Arbeitsspeicher</div>
              <div className="text-xs font-bold text-[#1F1F1F] dark:text-white mt-0.5">
                {hw.cpuKerne} Kerne · Last {hw.cpuLast1m}
              </div>
              <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                RAM frei: {hw.ramFreiGb} / {hw.ramGesamtGb} GB
              </div>
            </div>

            <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.03] p-3">
              <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] flex items-center gap-1">
                <HardDrive className="w-3 h-3" /> SSD / Speicher
              </div>
              <div className="text-xs font-bold text-[#1F1F1F] dark:text-white mt-0.5">
                {hw.ssdFreiGb} GB frei ({100 - hw.ssdBelegtProzent}%)
              </div>
              <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                Gesamt: {hw.ssdGesamtGb} GB
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3">
              <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                🛡️ /recovery Airbag
              </div>
              <div className="text-xs font-bold text-[#1F1F1F] dark:text-white truncate mt-0.5">
                {hw.recoveryAirbag || '14-Tage-Tresor aktiv'}
              </div>
              <div className="text-[10px] text-emerald-700 dark:text-emerald-300 mt-0.5">
                {hw.kioskGuiAktiv ? 'Wayland-Kiosk aktiv' : 'Desktop-/Server-Modus'}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] p-3.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
            📱 Mobiler App-/APK-Modus: Lokale Gerätesicherung unten aktiv. Sobald du mit deinem
            Raspberry Pi oder PC-Server arbeitest, erscheinen hier live CPU, SSD, Kiosk-Airbag &
            Stromschalter.
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() =>
              void sendePowerBefehl(
                'restart-service',
                'Matrixel-Hintergrunddienst (matrixel.service) neu starten?'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/15 px-3.5 py-2 text-xs font-semibold text-[#1F1F1F] dark:text-white hover:border-[var(--lumina-accent)]"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
            <span>Matrixel-Dienst neu starten</span>
          </button>

          <button
            type="button"
            onClick={() =>
              void sendePowerBefehl('reboot', 'Maschine (PC / Raspberry Pi) jetzt sauber neu starten?')
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>System neu starten</span>
          </button>

          <button
            type="button"
            onClick={() =>
              void sendePowerBefehl(
                'poweroff',
                'Maschine jetzt sauber herunterfahren und ausschalten?'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/12 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300"
          >
            <Power className="w-3.5 h-3.5" />
            <span>Sauber herunterfahren</span>
          </button>

          {powerFeedback && (
            <span className="text-xs font-semibold text-[var(--lumina-accent)]">{powerFeedback}</span>
          )}
        </div>
      </div>

      <OsLinuxMigrationCard cardShell={cardShell} />

      {/* Karte 2: Komplett-Tresor-Export (Chats + verschlüsselte Matrixel-Einstellungen) */}
      <SettingsDataVaultSection
        cloudUser={cloudUser}
        onExportAllChats={onExportAllChats}
        onImportChats={onImportChats}
        onRefreshCloudHealth={onRefreshCloudHealth}
        onUpdateSettings={onUpdateSettings}
        renderAppLockSection={() => null}
        setConfirmClear={setConfirmClear}
        settings={settings}
        totalChatsCount={totalChatsCount}
      />
    </div>
  );
};
