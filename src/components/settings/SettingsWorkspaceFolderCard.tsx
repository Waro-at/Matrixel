import { MxSpeicherortPille } from '../../modules/fileManager/MxDateiDialog';
import React, { useEffect, useState } from 'react';
import {
  Check,
  Eye,
  FilePlus2,
  FolderHeart,
  FolderOpen,
  FolderPlus,
  Lock,
  PenLine,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  defaultWorkspaceFolderDomain,
  type CoreRoomId,
  type FolderAiAccessLevel,
  type LiveWorkspaceServerStatus,
  type WorkspaceFolderConfig,
} from '../../core/settings/WorkspaceFolderDomain';
import { dispatchOpenOsTerminal } from '../../modules/osDock/osDockWorkspaceBridge';

export interface SettingsWorkspaceFolderCardProps {
  isLivingRoom: boolean;
  mode?: 'folder' | 'policy';
  onCloseSettings?: () => void;
}

const HOME_PRESETS = ['~/Matrixel-Heimat', '~/Dokumente/Matrixel', '~/Schreibtisch/Matrixel'];

const ROOM_META: ReadonlyArray<{
  id: CoreRoomId;
  emoji: string;
  title: string;
  desc: string;
}> = [
  { id: 'dokumente', emoji: '📂', title: 'Dokumente', desc: 'Texte, PDFs & Exporte' },
  { id: 'atelier', emoji: '🎨', title: 'Atelier', desc: 'Gemalte Bilder & Filme' },
  { id: 'privat', emoji: '🔒', title: 'Privat', desc: 'Immer 100 % KI-sicher' },
  { id: 'papierkorb', emoji: '🗑️', title: 'Papierkorb', desc: '1-Klick-Rettung ohne Popups' },
];

function renderAccessBadge(level: FolderAiAccessLevel) {
  if (level === 'locked') {
    return {
      icon: <Lock className="w-3 h-3" />,
      short: '🔒 KI-Sperre',
      cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
    };
  }
  if (level === 'read-only') {
    return {
      icon: <Eye className="w-3 h-3" />,
      short: '👁️ Nur Lesen',
      cls: 'bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/35',
    };
  }
  return {
    icon: <PenLine className="w-3 h-3" />,
    short: '✍️ KI hilft',
    cls: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/35',
  };
}

export const SettingsWorkspaceFolderCard: React.FC<SettingsWorkspaceFolderCardProps> = ({
  isLivingRoom,
  mode = 'folder',
  onCloseSettings,
}) => {
  const [config, setConfig] = useState<WorkspaceFolderConfig>(() =>
    defaultWorkspaceFolderDomain.load()
  );
  const [draftHome, setDraftHome] = useState(config.homePath);
  const [newMountPath, setNewMountPath] = useState('');
  const [serverStatus, setServerStatus] = useState<LiveWorkspaceServerStatus | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<CoreRoomId>('dokumente');
  const [busyConnect, setBusyConnect] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    void defaultWorkspaceFolderDomain.fetchServerStatus().then((st) => {
      if (st) setServerStatus(st);
    });
  }, []);

  const handleConnectFolder = async (targetPath: string) => {
    setBusyConnect(true);
    const { config: updated, serverStatus: live } =
      await defaultWorkspaceFolderDomain.applyToServer({ homePath: targetPath });
    setConfig(updated);
    setDraftHome(updated.homePath);
    if (live) {
      setServerStatus(live);
      setStatusNotice(`Verbunden auf Festplatte: ${live.resolvedHomePath}`);
    } else {
      setStatusNotice(
        `Pfad ${updated.homePath} gespeichert (Server-Brücke wird nach Neustart aktiv)`
      );
    }
    setBusyConnect(false);
    window.setTimeout(() => setStatusNotice(null), 3500);
  };

  const handleToggleRoomLock = async (roomId: CoreRoomId, e: React.MouseEvent) => {
    e.stopPropagation();
    if (roomId === 'privat') return;
    const nextCfg = defaultWorkspaceFolderDomain.cycleRoomLock(roomId);
    setConfig(nextCfg);
    const { serverStatus: live } = await defaultWorkspaceFolderDomain.applyToServer({
      roomLocks: nextCfg.roomLocks,
    });
    if (live) setServerStatus(live);
  };

  const handleCreateSampleNote = async (roomId: CoreRoomId) => {
    const live = await defaultWorkspaceFolderDomain.createSampleNoteInRoom(roomId);
    if (live) {
      setServerStatus(live);
      setStatusNotice('Willkommens-Notiz direkt auf deiner SSD angelegt!');
      window.setTimeout(() => setStatusNotice(null), 2600);
    }
  };

  const cardShell = isLivingRoom
    ? 'rounded-[26px] bg-white/60 dark:bg-white/[0.04] backdrop-blur-xl border border-black/10 dark:border-white/10 p-5 sm:p-6 space-y-5'
    : 'rounded-2xl bg-white/75 dark:bg-black/35 backdrop-blur-xl border border-[var(--lumina-accent)]/30 shadow-xs p-5 sm:p-6 space-y-5';

  if (mode === 'policy') {
    return (
      <div className={cardShell}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="text-base font-semibold text-[#1F1F1F] dark:text-[#F1F5F9]">
              🔒 Das KI-Schloss-Gesetz (Gemüsegarten-Prinzip)
            </div>
            <p className="text-xs sm:text-sm text-[#5F6368] dark:text-[#94A3B8] leading-relaxed max-w-2xl">
              Bestimme die Grundregel für{' '}
              <span className="font-mono font-semibold">{config.homePath}</span>. Dein Zimmer{' '}
              <span className="font-semibold">🔒 Privat</span> bleibt auf Server-Ebene immer für
              jede KI gesperrt.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/35 px-3 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
            <Lock className="w-3 h-3" />
            Nur Menschenhand
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <button
            type="button"
            onClick={() => {
              const next = defaultWorkspaceFolderDomain.updateDefaultPolicy('garden-open');
              setConfig(next);
              void defaultWorkspaceFolderDomain.applyToServer(next).then((r) => {
                if (r.serverStatus) setServerStatus(r.serverStatus);
              });
            }}
            className={`rounded-2xl p-4 text-left border transition-all ${
              config.defaultPolicy === 'garden-open'
                ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/35 shadow-xs'
                : 'border-black/10 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/5'
            }`}
          >
            <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#F1F5F9]">
              🌿 Offen im Heimat-Ordner (Empfohlen)
            </div>
            <div className="text-xs text-[#5F6368] dark:text-[#94A3B8] mt-1 leading-relaxed">
              KI darf in Dokumente & Atelier helfen. Alles in <strong>🔒 Privat</strong> ist tabu.
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = defaultWorkspaceFolderDomain.updateDefaultPolicy('zero-trust');
              setConfig(next);
              void defaultWorkspaceFolderDomain.applyToServer(next).then((r) => {
                if (r.serverStatus) setServerStatus(r.serverStatus);
              });
            }}
            className={`rounded-2xl p-4 text-left border transition-all ${
              config.defaultPolicy === 'zero-trust'
                ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/35 shadow-xs'
                : 'border-black/10 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/5'
            }`}
          >
            <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#F1F5F9]">
              🛡️ Strenges Zero-Trust (Alles verschlossen)
            </div>
            <div className="text-xs text-[#5F6368] dark:text-[#94A3B8] mt-1 leading-relaxed">
              Alle Zimmer starten mit <strong>🔒 KI-Sperre</strong>, bis du sie einzeln öffnest.
            </div>
          </button>
        </div>
      </div>
    );
  }

  const activeRoomLive = serverStatus?.rooms.find((r) => r.id === selectedRoomId);
  const activeRoomMeta = ROOM_META.find((r) => r.id === selectedRoomId) || ROOM_META[0];
  const isDirtyPath = draftHome.trim() !== config.homePath;

  return (
    <div className={cardShell}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-base font-semibold text-[#1F1F1F] dark:text-[#F1F5F9]">
            <FolderHeart className="w-5 h-5 text-[var(--lumina-accent)]" />
            <span>{isLivingRoom ? 'Mein Heimat-Ordner' : 'ROOT MOUNT // HEIMAT-ORDNER'}</span>
          </div>
          <p className="text-xs sm:text-sm text-[#5F6368] dark:text-[#94A3B8] leading-relaxed max-w-2xl">
            Dein zentrales Zuhause auf der Festplatte. Außerhalb dieses Ordners fasst Matrixel nichts an.
          </p>
        </div>

        {serverStatus?.connected && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 px-3 py-1 text-xs font-mono font-semibold text-emerald-800 dark:text-emerald-300">
            <Check className="w-3.5 h-3.5" />
            <span>SSD aktiv: {serverStatus.resolvedHomePath}</span>
          </span>
        )}
      </div>

      {/* Pfad-Eingabe + Echter Verbinden-Button */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <input
          type="text"
          value={draftHome}
          onChange={(e) => setDraftHome(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleConnectFolder(draftHome);
          }}
          placeholder="~/Matrixel-Heimat"
          className="flex-1 min-h-[44px] rounded-2xl border border-black/12 dark:border-white/15 bg-white/80 dark:bg-black/35 px-4 text-sm font-mono text-[#1F1F1F] dark:text-[#F1F5F9] outline-none focus:border-[var(--lumina-accent)]"
        />
        <button
          type="button"
          disabled={busyConnect}
          onClick={() => void handleConnectFolder(draftHome)}
          className="min-h-[44px] rounded-2xl bg-[var(--lumina-accent)] px-5 text-xs sm:text-sm font-semibold text-white shadow-xs hover:opacity-95 disabled:opacity-50 transition-opacity"
        >
          {busyConnect
            ? 'Verbinde…'
            : serverStatus?.connected && !isDirtyPath
              ? '✓ Ordner verbunden (Prüfen)'
              : 'Ordner verbinden & anlegen'}
        </button>
      </div>

      <div className="mt-3 rounded-xl border border-[var(--lumina-border)] bg-black/[0.02] dark:bg-white/[0.03] p-3 space-y-2">
        <div className="text-xs font-bold text-[var(--lumina-text)]">
          📂 Zielordner für Atelier-Bilder & Screenshots (frei wählbar)
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--lumina-text-muted)]">
          <div className="flex items-center gap-1.5">
            <span>🎨 Atelier-Bilder:</span>
            <MxSpeicherortPille typ="atelier" />
          </div>
          <div className="flex items-center gap-1.5">
            <span>📸 Screenshots:</span>
            <MxSpeicherortPille typ="screenshots" />
          </div>
        </div>
      </div>
      {statusNotice && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3.5 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-200">
          ✓ {statusNotice}
        </div>
      )}

      {/* Schnellwahl-Pfade */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-[#5F6368] dark:text-[#94A3B8] mr-1">
          Vorschläge zum Auswählen:
        </span>
        {HOME_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => void handleConnectFolder(preset)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-mono border transition-all ${
              config.homePath === preset
                ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/45 text-[#1F1F1F] dark:text-white font-semibold'
                : 'border-black/10 dark:border-white/12 text-[#5F6368] dark:text-[#94A3B8] hover:bg-black/5 dark:hover:bg-white/5'
            }`}
          >
            {preset}
          </button>
        ))}
      </div>

      {/* Die 4 echten, anklickbaren Grund-Zimmer mit eigenem KI-Schloss */}
      <div className="space-y-2.5 pt-1">
        <div className="text-xs font-semibold text-[#5F6368] dark:text-[#94A3B8]">
          Deine 4 Zimmer im Heimat-Ordner (antippen zum Reinschauen · Schloss schaltet KI-Recht):
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
          {ROOM_META.map((room) => {
            const liveRoom = serverStatus?.rooms.find((r) => r.id === room.id);
            const access =
              room.id === 'privat'
                ? 'locked'
                : liveRoom?.aiAccess || config.roomLocks[room.id] || 'read-write';
            const badge = renderAccessBadge(access);
            const isSelected = selectedRoomId === room.id;

            return (
              <div
                key={room.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedRoomId(room.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setSelectedRoomId(room.id);
                }}
                className={`rounded-2xl p-3.5 text-left border transition-all cursor-pointer select-none ${
                  isSelected
                    ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/30 shadow-xs'
                    : 'border-black/10 dark:border-white/10 bg-white/50 dark:bg-black/25 hover:bg-white/80 dark:hover:bg-white/[0.06]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#F1F5F9] truncate">
                    {room.emoji} {room.title}
                  </span>

                  {room.id === 'privat' ? (
                    <span
                      title="Eisernes Gesetz: Dieser Ordner ist für jede KI gesperrt"
                      className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold bg-amber-500/20 text-amber-900 dark:text-amber-300 border-amber-500/40 shrink-0"
                    >
                      <Lock className="w-2.5 h-2.5" />
                      Fix
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => void handleToggleRoomLock(room.id, e)}
                      title="KI-Zugriff für dieses Zimmer umschalten"
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-transform active:scale-95 shrink-0 ${badge.cls}`}
                    >
                      {badge.icon}
                      <span>{badge.short.replace(/^[^\s]+\s/, '')}</span>
                    </button>
                  )}
                </div>

                <div className="text-[11px] text-[#5F6368] dark:text-[#94A3B8] mt-1">
                  {room.desc}
                </div>

                <div className="mt-2 text-[11px] font-mono text-[var(--lumina-accent-text,var(--lumina-accent))]">
                  {liveRoom
                    ? `${liveRoom.fileCount} ${liveRoom.fileCount === 1 ? 'Datei' : 'Dateien'} auf SSD`
                    : 'Bereit zum Verbinden'}
                </div>
              </div>
            );
          })}
        </div>

        {/* Aufgeklappter Live-Einblick ins gewählte Zimmer */}
        <div className="rounded-2xl border border-black/10 dark:border-white/12 bg-white/65 dark:bg-black/30 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-white">
                <FolderOpen className="w-4 h-4 text-[var(--lumina-accent)] shrink-0" />
                <span>
                  Zimmer „{activeRoomMeta.title}“
                </span>
              </div>
              <div className="text-[11px] font-mono text-[#5F6368] dark:text-[#94A3B8] truncate mt-0.5">
                {activeRoomLive?.fullPath || `${config.homePath}/${activeRoomMeta.title}`}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {serverStatus?.connected && (
                <button
                  type="button"
                  onClick={() => void handleCreateSampleNote(selectedRoomId)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/15 bg-white/80 dark:bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-[#1F1F1F] dark:text-[#E2E8F0] hover:border-[var(--lumina-accent)]"
                >
                  <FilePlus2 className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
                  <span>+ Test-Notiz anlegen</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onCloseSettings?.();
                  dispatchOpenOsTerminal();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent-soft)]/70 px-3 py-1.5 text-xs font-semibold text-[var(--lumina-accent-text,var(--lumina-accent))] hover:opacity-90"
              >
                <Terminal className="w-3.5 h-3.5" />
                <span>Im Terminal öffnen</span>
              </button>
            </div>
          </div>

          {activeRoomLive ? (
            activeRoomLive.files.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {activeRoomLive.files.map((f) => (
                  <span
                    key={f.name}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-black/8 dark:border-white/10 bg-white/80 dark:bg-white/[0.05] px-2.5 py-1 text-xs font-mono text-[#1F1F1F] dark:text-[#E2E8F0]"
                  >
                    <span>{f.isDir ? '📁' : '📄'}</span>
                    <span className="truncate max-w-[210px]">{f.name}</span>
                  </span>
                ))}
              </div>
            ) : (
              <div className="text-xs text-[#5F6368] dark:text-[#94A3B8]">
                Dieser Ordner ist auf deiner SSD angelegt und aktuell noch leer.
              </div>
            )
          ) : (
            <div className="text-xs text-[#5F6368] dark:text-[#94A3B8]">
              Klicke oben auf <strong>„Ordner verbinden & anlegen“</strong>, um die 4 Zimmer live
              auf deiner Festplatte zu aktivieren.
            </div>
          )}
        </div>
      </div>

      {/* Hacker-Cockpit: Mehrere Zusatz-Mounts */}
      {!isLivingRoom && (
        <div className="pt-4 border-t border-white/10 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[var(--lumina-accent)]">
              <Terminal className="w-4 h-4" />
              <span>EXTENDED HACKER MOUNTS & TERMINAL-START</span>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
              <input
                type="checkbox"
                checked={config.terminalStartsInHome}
                onChange={() => {
                  const next = defaultWorkspaceFolderDomain.toggleTerminalInHome();
                  setConfig(next);
                  void defaultWorkspaceFolderDomain.applyToServer(next);
                }}
                className="rounded accent-[var(--lumina-accent)]"
              />
              <span>Terminal direkt in {config.homePath} starten</span>
            </label>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newMountPath}
              onChange={(e) => setNewMountPath(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newMountPath.trim()) {
                  setConfig(defaultWorkspaceFolderDomain.addExtraMount(newMountPath, 'locked'));
                  setNewMountPath('');
                }
              }}
              placeholder="Zusätzlichen Pfad einhängen (z. B. ~/Projekte oder /mnt/nas)…"
              className="flex-1 min-h-[38px] rounded-xl border border-black/12 dark:border-white/15 bg-white/85 dark:bg-black/40 px-3.5 text-xs font-mono text-[#1F1F1F] dark:text-[#F1F5F9] outline-none focus:border-[var(--lumina-accent)]"
            />
            <button
              type="button"
              onClick={() => {
                if (!newMountPath.trim()) return;
                setConfig(defaultWorkspaceFolderDomain.addExtraMount(newMountPath, 'locked'));
                setNewMountPath('');
              }}
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-xl border border-[var(--lumina-accent)]/45 bg-[var(--lumina-accent)]/15 px-3.5 text-xs font-mono font-semibold text-[#F1F5F9] hover:bg-[var(--lumina-accent)]/25"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>+ Mount (startet 🔒)</span>
            </button>
          </div>

          {config.extraMounts.length > 0 && (
            <div className="space-y-2">
              {config.extraMounts.map((mnt) => {
                const badge = renderAccessBadge(mnt.aiAccess);
                return (
                  <div
                    key={mnt.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/10 dark:border-white/10 bg-white/80 dark:bg-black/35 px-3.5 py-2"
                  >
                    <span className="text-xs font-mono font-semibold text-[#1F1F1F] dark:text-[#F1F5F9] truncate">
                      {mnt.path}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setConfig(defaultWorkspaceFolderDomain.cycleMountAccess(mnt.id))
                        }
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-mono font-semibold ${badge.cls}`}
                      >
                        {badge.icon}
                        <span>{badge.short}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfig(defaultWorkspaceFolderDomain.removeExtraMount(mnt.id))
                        }
                        className="p-1.5 rounded-lg text-[#94A3B8] hover:text-rose-400 hover:bg-white/5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
