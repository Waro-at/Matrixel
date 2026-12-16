import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  FilePlus2,
  FileText,
  Folder,
  FolderPlus,
  Home,
  Image as ImageIcon,
  Lock,
  MessageSquarePlus,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { defaultWorkspaceFolderDomain } from '../../core/settings/WorkspaceFolderDomain';
import {
  defaultFileManagerClient,
  formatHumanBytes,
  type DirectoryListingResponse,
  type HumanFilePreviewPayload,
  type MatrixelFileItem,
} from './fileManagerClient';
import { FilePreviewModal } from './FilePreviewModal';

export interface SidebarFileManagerPaneProps {
  initialRelPath?: string;
  onOpenWorkspaceSettings?: () => void;
}

function getRoomEmoji(item: MatrixelFileItem, isRoot: boolean): React.ReactNode {
  if (isRoot && item.isDir) {
    if (item.name === 'Dokumente') return <span className="text-base">📂</span>;
    if (item.name === 'Atelier') return <span className="text-base">🎨</span>;
    if (item.name === 'Privat') return <span className="text-base">🔒</span>;
    if (item.name === 'Papierkorb') return <span className="text-base">🗑️</span>;
  }
  if (item.isDir) {
    return <Folder className="w-4 h-4 text-[var(--lumina-accent)] shrink-0" />;
  }
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'].includes(item.ext)) {
    return <ImageIcon className="w-4 h-4 text-sky-500 shrink-0" />;
  }
  return <FileText className="w-4 h-4 text-[#64748B] dark:text-[#94A3B8] shrink-0" />;
}

export const SidebarFileManagerPane: React.FC<SidebarFileManagerPaneProps> = ({
  initialRelPath = '',
  onOpenWorkspaceSettings,
}) => {
  const [currentDir, setCurrentDir] = useState<string>(initialRelPath);
  const [listing, setListing] = useState<DirectoryListingResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastTrashed, setLastTrashed] = useState<{
    trashRelPath: string;
    originalRelPath: string;
  } | null>(null);
  const [createKind, setCreateKind] = useState<'folder' | 'note' | null>(null);
  const [draftName, setDraftName] = useState('');
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [activePreview, setActivePreview] = useState<HumanFilePreviewPayload | null>(null);

  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const loadDir = useCallback(async (targetDir: string) => {
    setLoading(true);
    try {
      const data = await defaultFileManagerClient.list(targetDir);
      if (data.ok) {
        setListing(data);
        setCurrentDir(data.currentRelDir);
      } else {
        setNotice(data.error || 'Ordner konnte nicht geladen werden.');
      }
    } catch {
      setNotice('Server-Brücke antwortet nicht – bitte Matrixel-Server kurz neu starten.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDir(initialRelPath);
  }, [initialRelPath, loadDir]);

  useEffect(() => {
    const onRefresh = () => void loadDir(currentDir);
    window.addEventListener('matrixel:workspace-config-changed', onRefresh);
    return () => window.removeEventListener('matrixel:workspace-config-changed', onRefresh);
  }, [currentDir, loadDir]);

  const showTempNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3200);
  };

  const handleToggleAllZeroTrust = async () => {
    const nextPolicy = listing?.defaultPolicy === 'zero-trust' ? 'garden-open' : 'zero-trust';
    const nextCfg = defaultWorkspaceFolderDomain.updateDefaultPolicy(nextPolicy);
    await defaultWorkspaceFolderDomain.applyToServer(nextCfg);
    await loadDir(currentDir);
    showTempNotice(
      nextPolicy === 'zero-trust'
        ? '🔒 Alle Schlösser zu! (Zero-Trust für alle Ordner aktiv)'
        : '🌿 Gemüsegarten-Modus aktiv (🔒 Privat bleibt eisern gesperrt)'
    );
  };

  const handleCreateSubmit = async () => {
    const clean = draftName.trim();
    if (!clean || !createKind) return;
    if (createKind === 'folder') {
      const res = await defaultFileManagerClient.createFolder(currentDir, clean);
      if (res.ok) setListing(res);
      else showTempNotice(res.error || 'Fehler beim Anlegen.');
    } else {
      const fileName = clean.includes('.') ? clean : `${clean}.md`;
      const rel = currentDir ? `${currentDir}/${fileName}` : fileName;
      const res = await defaultFileManagerClient.writeTextFile(rel, `# ${clean}\n\n`);
      if (res.ok) {
        setListing(res);
        const prev = await defaultFileManagerClient.fetchHumanPreview(rel);
        if (prev.ok) setActivePreview(prev);
      }
    }
    setDraftName('');
    setCreateKind(null);
  };

  const isTrashDir = currentDir === 'Papierkorb';
  const parentDir = currentDir.includes('/')
    ? currentDir.slice(0, currentDir.lastIndexOf('/'))
    : '';

  return (
    <div className="flex-1 min-h-0 flex flex-col px-2.5 pb-2 select-none">
      {/* Kopfzeile: Heimat-Pfad + 1-Klick Zero-Trust ("20 Schlösser!") + Papierkorb-Sprung */}
      <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-black/[0.025] dark:bg-white/[0.03] p-2.5 space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => void loadDir('')}
            title={listing?.resolvedHomePath || '~/Matrixel-Heimat'}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1F1F1F] dark:text-[#F1F5F9] hover:text-[var(--lumina-accent)] truncate"
          >
            <Home className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
            <span className="font-mono truncate">{listing?.homePathInput || '~/Matrixel-Heimat'}</span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void handleToggleAllZeroTrust()}
              title="1-Klick-Hauptschloss: Alle Ordner sofort mit 🔒 sperren oder öffnen"
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border transition-all ${
                listing?.defaultPolicy === 'zero-trust'
                  ? 'bg-amber-500/25 border-amber-500/60 text-amber-800 dark:text-amber-300 shadow-[0_0_10px_rgba(245,158,11,0.28)]'
                  : 'border-black/10 dark:border-white/15 text-[#64748B] dark:text-[#94A3B8] hover:border-amber-500/45'
              }`}
            >
              <Lock className="w-2.5 h-2.5" />
              <span>{listing?.defaultPolicy === 'zero-trust' ? 'Alle 🔒' : 'Garten'}</span>
            </button>

            <button
              type="button"
              onClick={() => void loadDir('Papierkorb')}
              title="Papierkorb öffnen"
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border transition-colors ${
                isTrashDir
                  ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text,var(--lumina-accent))]'
                  : 'border-black/10 dark:border-white/15 text-[#64748B] dark:text-[#94A3B8]'
              }`}
            >
              <Trash2 className="w-2.5 h-2.5" />
              <span>{listing?.trashCount ?? 0}</span>
            </button>
          </div>
        </div>

        {/* Brotkrumen-Navigation */}
        {currentDir && (
          <div className="flex items-center gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => void loadDir(parentDir)}
              className="inline-flex items-center gap-1 rounded-lg bg-black/[0.05] dark:bg-white/[0.08] px-2 py-1 text-[11px] font-semibold text-[#1F1F1F] dark:text-white hover:opacity-85 shrink-0"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>Zurück</span>
            </button>
            <span className="text-[11px] font-mono text-[#64748B] dark:text-[#94A3B8] truncate">
              /{currentDir}
            </span>
          </div>
        )}

        {/* Werkzeugleiste: + Ordner | + Notiz | Upload (oder Papierkorb leeren) */}
        {!isTrashDir ? (
          <div className="grid grid-cols-3 gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => {
                setCreateKind(createKind === 'folder' ? null : 'folder');
                setDraftName('');
              }}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-black/10 dark:border-white/12 bg-white/70 dark:bg-white/[0.05] py-1.5 text-[11px] font-semibold text-[#1F1F1F] dark:text-[#E2E8F0] hover:border-[var(--lumina-accent)]"
            >
              <FolderPlus className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
              <span>Ordner</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateKind(createKind === 'note' ? null : 'note');
                setDraftName('');
              }}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-black/10 dark:border-white/12 bg-white/70 dark:bg-white/[0.05] py-1.5 text-[11px] font-semibold text-[#1F1F1F] dark:text-[#E2E8F0] hover:border-[var(--lumina-accent)]"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
              <span>Notiz</span>
            </button>
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-black/10 dark:border-white/12 bg-white/70 dark:bg-white/[0.05] py-1.5 text-[11px] font-semibold text-[#1F1F1F] dark:text-[#E2E8F0] hover:border-[var(--lumina-accent)]"
            >
              <Upload className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
              <span>Datei</span>
            </button>
            <input
              ref={uploadInputRef}
              type="file"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.currentTarget.value = '';
                if (!f) return;
                const res = await defaultFileManagerClient.uploadBrowserFile(currentDir, f);
                if (res.ok) setListing(res);
                else showTempNotice(res.error || 'Upload fehlgeschlagen.');
              }}
            />
          </div>
        ) : (
          (listing?.entries.length ?? 0) > 0 && (
            <div className="pt-0.5">
              {!confirmEmptyTrash ? (
                <button
                  type="button"
                  onClick={() => setConfirmEmptyTrash(true)}
                  className="w-full rounded-xl border border-rose-500/35 bg-rose-500/12 py-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20"
                >
                  🗑️ Papierkorb endgültig leeren…
                </button>
              ) : (
                <div className="flex items-center justify-between gap-1.5 rounded-xl border border-rose-500/50 bg-rose-500/15 px-2.5 py-1.5 text-[11px]">
                  <span className="font-semibold text-rose-800 dark:text-rose-200">
                    Endgültig löschen?
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await defaultFileManagerClient.emptyTrash();
                        if (res.ok) setListing(res);
                        setConfirmEmptyTrash(false);
                      }}
                      className="rounded-lg bg-rose-600 px-2 py-0.5 text-white font-bold"
                    >
                      Ja
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmEmptyTrash(false)}
                      className="rounded-lg bg-black/10 dark:bg-white/15 px-2 py-0.5"
                    >
                      Nein
                    </button>
                  </div>
                </div>
              )}
            </div>
          )
        )}

        {createKind && (
          <div className="flex items-center gap-1.5 pt-1">
            <input
              type="text"
              autoFocus
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleCreateSubmit();
                if (e.key === 'Escape') setCreateKind(null);
              }}
              placeholder={createKind === 'folder' ? 'Neuer Ordnername…' : 'Notizname.md…'}
              className="flex-1 min-w-0 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-black/40 px-2.5 py-1.5 text-xs text-[#1F1F1F] dark:text-white outline-none focus:border-[var(--lumina-accent)]"
            />
            <button
              type="button"
              onClick={() => void handleCreateSubmit()}
              className="rounded-xl bg-[var(--lumina-accent)] px-3 py-1.5 text-xs font-semibold text-white"
            >
              OK
            </button>
          </div>
        )}
      </div>

      {/* Hinweis- oder 1-Klick-Papierkorb-Rettungsleiste */}
      {notice && (
        <div className="mt-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-[11px] font-medium text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <span className="leading-snug">{notice}</span>
        </div>
      )}

      {lastTrashed && (
        <div className="mt-2 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2">
          <span className="truncate text-[#1F1F1F] dark:text-[#E2E8F0]">
            🗑️ Im Papierkorb
          </span>
          <button
            type="button"
            onClick={async () => {
              const res = await defaultFileManagerClient.restoreFromTrash(
                lastTrashed.trashRelPath,
                currentDir
              );
              if (res.ok) setListing(res);
              setLastTrashed(null);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white shrink-0"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            Rückgängig
          </button>
        </div>
      )}

      {/* Datei- & Ordner-Liste mit unübersehbaren goldenen 🔒-Schlössern */}
      <div className="flex-1 overflow-y-auto mt-2 space-y-1 pr-0.5">
        {loading && !listing ? (
          <div className="py-8 text-center text-xs text-[#64748B]">Lade Heimatordner…</div>
        ) : (listing?.entries.length ?? 0) === 0 ? (
          <div className="py-8 px-3 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
            {isTrashDir
              ? 'Der Papierkorb ist blitzsauber und leer.'
              : 'Dieser Ordner ist noch leer. Lege oben eine Notiz, einen Ordner oder eine Datei hinein.'}
          </div>
        ) : (
          listing?.entries.map((item) => {
            const isRootCore =
              currentDir === '' &&
              ['Dokumente', 'Atelier', 'Privat', 'Papierkorb'].includes(item.name);
            const isLocked = item.aiAccess === 'locked';
            const isReadOnly = item.aiAccess === 'read-only';

            return (
              <div
                key={item.relPath}
                onClick={async () => {
                  if (item.isDir) {
                    void loadDir(item.relPath);
                  } else {
                    const prev = await defaultFileManagerClient.fetchHumanPreview(item.relPath);
                    if (prev.ok) setActivePreview(prev);
                  }
                }}
                className={`group flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 cursor-pointer border transition-all ${
                  isLocked
                    ? 'border-amber-500/30 bg-amber-500/[0.06] hover:bg-amber-500/[0.11]'
                    : 'border-transparent hover:border-black/8 dark:hover:border-white/10 hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {getRoomEmoji(item, currentDir === '')}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#F1F5F9] truncate">
                      {item.name}
                    </div>
                    <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate">
                      {item.trashOrigin
                        ? `aus: ${item.trashOrigin}`
                        : item.isDir
                          ? isLocked
                            ? 'Ordner · 🔒 KI-sicher'
                            : 'Ordner'
                          : formatHumanBytes(item.sizeBytes)}
                    </div>
                  </div>
                </div>

                {/* Rechts: Aktionen + DAS FETTE GOLDENE 🔒 SCHLOSS */}
                <div className="flex items-center gap-1 shrink-0">
                  {isTrashDir ? (
                    <button
                      type="button"
                      onClick={async (e) => {
                        e.stopPropagation();
                        const res = await defaultFileManagerClient.restoreFromTrash(
                          item.relPath,
                          currentDir
                        );
                        if (res.ok) {
                          setListing(res);
                          showTempNotice(`✓ Wiederhergestellt: ${res.restoredRelPath}`);
                        }
                      }}
                      title="Mit 1 Klick an den Ursprungsort zurücklegen"
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/18 border border-emerald-500/40 px-2 py-1 text-[10px] font-bold text-emerald-800 dark:text-emerald-300"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Retten</span>
                    </button>
                  ) : (
                    <>
                      {/* In den Chat legen (nur sichtbar & erlaubt, wenn NICHT 🔒 gesperrt!) */}
                      {!item.isDir && !isLocked && (
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            const r = await defaultFileManagerClient.sendFileToChat(item.relPath);
                            if (!r.ok) showTempNotice(r.error || 'Blockiert.');
                          }}
                          title="Datei in den Chat legen"
                          className="opacity-80 lg:opacity-0 lg:group-hover:opacity-100 p-1.5 rounded-lg hover:bg-black/8 dark:hover:bg-white/10 text-[var(--lumina-accent)] transition-opacity"
                        >
                          <MessageSquarePlus className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {/* 1-Klick in den Papierkorb (ohne Nerv-Popup!) */}
                      {!isRootCore && (
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            const res = await defaultFileManagerClient.moveToTrash(
                              item.relPath,
                              currentDir
                            );
                            if (res.ok) {
                              setListing(res);
                              if (res.trashedItem) setLastTrashed(res.trashedItem);
                            }
                          }}
                          title="Ohne Popup in den Papierkorb verschieben"
                          className="opacity-75 lg:opacity-0 lg:group-hover:opacity-100 p-1.5 rounded-lg hover:bg-rose-500/15 text-[#64748B] hover:text-rose-500 transition-opacity"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {/* DAS KI-SCHLOSS: Unübersehbar golden bei 🔒! */}
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const res = await defaultFileManagerClient.toggleLock(
                            item.relPath,
                            currentDir
                          );
                          if (res.ok) {
                            setListing(res);
                            if (res.lockNotice) showTempNotice(res.lockNotice);
                          }
                        }}
                        title={
                          item.fixedLock
                            ? '🔒 Privat ist eisern für jede KI gesperrt'
                            : isLocked
                              ? '🔒 KI-Gesperrt! (Klicken für 👁️ Nur Lesen)'
                              : isReadOnly
                                ? '👁️ KI darf nur lesen (Klicken für 🔓 Offen)'
                                : '🔓 KI erlaubt (1 Klick knallt sofort das 🔒 Schloss zu!)'
                        }
                        className={`inline-flex items-center justify-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold border transition-all active:scale-95 ${
                          isLocked
                            ? 'bg-amber-500/25 border-amber-500/70 text-amber-900 dark:text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.32)]'
                            : isReadOnly
                              ? 'bg-sky-500/18 border-sky-500/45 text-sky-800 dark:text-sky-300'
                              : 'border-black/10 dark:border-white/12 bg-black/[0.03] dark:bg-white/[0.04] text-[#64748B] dark:text-[#94A3B8] hover:border-amber-500/50 hover:text-amber-600'
                        }`}
                      >
                        {isLocked ? (
                          <>
                            <Lock className="w-3 h-3 shrink-0" />
                            <span>🔒</span>
                          </>
                        ) : isReadOnly ? (
                          <Eye className="w-3 h-3 shrink-0" />
                        ) : (
                          <Unlock className="w-3 h-3 shrink-0 opacity-65" />
                        )}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Fußzeile: Heimatordner im Rollo anpassen */}
      {onOpenWorkspaceSettings && (
        <button
          type="button"
          onClick={onOpenWorkspaceSettings}
          className="mt-2 w-full rounded-xl border border-black/8 dark:border-white/10 py-1.5 text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] hover:bg-black/5 dark:hover:bg-white/5 shrink-0"
        >
          ⚙️ Heimat-Ordner & KI-Schloss-Regeln…
        </button>
      )}

      {activePreview && (
        <FilePreviewModal
          preview={activePreview}
          onClose={() => setActivePreview(null)}
          onSaveText={async (relPath, content) => {
            const res = await defaultFileManagerClient.writeTextFile(relPath, content);
            if (res.ok) setListing(res);
          }}
          onSendToChat={async (relPath) => {
            const r = await defaultFileManagerClient.sendFileToChat(relPath);
            if (r.ok) setActivePreview(null);
            else showTempNotice(r.error || 'Blockiert.');
          }}
          onMoveToTrash={async (relPath) => {
            const res = await defaultFileManagerClient.moveToTrash(relPath, currentDir);
            if (res.ok) {
              setListing(res);
              if (res.trashedItem) setLastTrashed(res.trashedItem);
            }
            setActivePreview(null);
          }}
        />
      )}
    </div>
  );
};
