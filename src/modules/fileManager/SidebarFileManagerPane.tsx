import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  Lock,
  MessageSquarePlus,
  MoreVertical,
  RotateCcw,
  ShieldAlert,
  Unlock,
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
import {
  DateiKontextMenue,
  MiniDateiBildVorschau,
  formatDateiDatumKurz,
  sortiereDateiEintraege,
  type DateiSortierModus,
} from './DateiKontextMenue';
import { HeimatOrdnerKopfLeiste } from './HeimatOrdnerKopfLeiste';

export interface SidebarFileManagerPaneProps {
  initialRelPath?: string;
  onOpenWorkspaceSettings?: () => void;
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
  const [sortModus, setSortModus] = useState<DateiSortierModus>('name');
  const [ctxMenu, setCtxMenu] = useState<{
    item: MatrixelFileItem;
    x: number;
    y: number;
  } | null>(null);

  const longPressTimerRef = useRef<number | null>(null);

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

  const handleOpenItem = async (item: MatrixelFileItem) => {
    if (item.isDir) {
      void loadDir(item.relPath);
    } else {
      const prev = await defaultFileManagerClient.fetchHumanPreview(item.relPath);
      if (prev.ok) setActivePreview(prev);
    }
  };

  const isTrashDir = currentDir === 'Papierkorb';
  const parentDir = currentDir.includes('/')
    ? currentDir.slice(0, currentDir.lastIndexOf('/'))
    : '';

  const sortierteEintraege = useMemo(
    () => sortiereDateiEintraege(listing?.entries ?? [], sortModus),
    [listing?.entries, sortModus]
  );

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="flex-1 min-h-0 flex flex-col px-2.5 pb-2 select-none"
    >
      <HeimatOrdnerKopfLeiste
        currentDir={currentDir}
        parentDir={parentDir}
        isTrashDir={isTrashDir}
        listing={listing}
        sortModus={sortModus}
        createKind={createKind}
        draftName={draftName}
        confirmEmptyTrash={confirmEmptyTrash}
        onLoadDir={(dir) => void loadDir(dir)}
        onCycleSort={() =>
          setSortModus((p) => (p === 'name' ? 'datum' : p === 'datum' ? 'groesse' : 'name'))
        }
        onToggleZeroTrust={() => void handleToggleAllZeroTrust()}
        onSetCreateKind={setCreateKind}
        onSetDraftName={setDraftName}
        onCreateSubmit={() => void handleCreateSubmit()}
        onUploadFile={async (f) => {
          const res = await defaultFileManagerClient.uploadBrowserFile(currentDir, f);
          if (res.ok) setListing(res);
          else showTempNotice(res.error || 'Upload fehlgeschlagen.');
        }}
        onSetConfirmEmptyTrash={setConfirmEmptyTrash}
        onEmptyTrash={async () => {
          const res = await defaultFileManagerClient.emptyTrash();
          if (res.ok) setListing(res);
          setConfirmEmptyTrash(false);
        }}
      />

      {notice && (
        <div className="mt-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-[11px] font-medium text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <span className="leading-snug">{notice}</span>
        </div>
      )}

      {lastTrashed && (
        <div className="mt-2 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2">
          <span className="truncate text-[#1F1F1F] dark:text-[#E2E8F0]">🗑️ Im Papierkorb</span>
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

      <div className="flex-1 overflow-y-auto mt-2 space-y-1 pr-0.5">
        {loading && !listing ? (
          <div className="py-8 text-center text-xs text-[#64748B]">Lade Heimatordner…</div>
        ) : sortierteEintraege.length === 0 ? (
          <div className="py-8 px-3 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
            {isTrashDir
              ? 'Der Papierkorb ist blitzsauber und leer.'
              : 'Dieser Ordner ist noch leer. Lege oben eine Notiz, einen Ordner oder eine Datei hinein.'}
          </div>
        ) : (
          sortierteEintraege.map((item) => {
            const isLocked = item.aiAccess === 'locked';
            const isReadOnly = item.aiAccess === 'read-only';
            const datumKurz = formatDateiDatumKurz(item.mtimeMs);

            return (
              <div
                key={item.relPath}
                onClick={() => void handleOpenItem(item)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setCtxMenu({ item, x: e.clientX, y: e.clientY });
                }}
                onTouchStart={(e) => {
                  const t = e.touches[0];
                  if (!t) return;
                  if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
                  const tx = t.clientX;
                  const ty = t.clientY;
                  longPressTimerRef.current = window.setTimeout(() => {
                    setCtxMenu({ item, x: tx, y: ty });
                  }, 460);
                }}
                onTouchEnd={() => {
                  if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
                }}
                onTouchMove={() => {
                  if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
                }}
                className={`group flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 cursor-pointer border transition-all ${
                  isLocked
                    ? 'border-amber-500/30 bg-amber-500/[0.06] hover:bg-amber-500/[0.11]'
                    : 'border-transparent hover:border-black/8 dark:hover:border-white/10 hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <MiniDateiBildVorschau item={item} isRoot={currentDir === ''} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#F1F5F9] truncate">
                      {item.name}
                    </div>
                    <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate">
                      {item.trashOrigin
                        ? `aus: ${item.trashOrigin}`
                        : item.isDir
                          ? `${isLocked ? 'Ordner · 🔒 KI-sicher' : 'Ordner'}${datumKurz ? ` · ${datumKurz}` : ''}`
                          : `${formatHumanBytes(item.sizeBytes)}${datumKurz ? ` · ${datumKurz}` : ''}`}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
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
                      {!item.isDir && !isLocked && (
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            const r = await defaultFileManagerClient.sendFileToChat(item.relPath);
                            if (!r.ok) showTempNotice(r.error || 'Blockiert.');
                          }}
                          title="Datei in den Chat legen"
                          className="opacity-80 lg:opacity-0 lg:group-hover:opacity-100 p-1 rounded-lg hover:bg-black/8 dark:hover:bg-white/10 text-[var(--lumina-accent)] transition-opacity"
                        >
                          <MessageSquarePlus className="w-3.5 h-3.5" />
                        </button>
                      )}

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

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          setCtxMenu({ item, x: rect.left - 180, y: rect.bottom + 4 });
                        }}
                        title="Matrixel-Kontextmenü öffnen (Umbenennen, Pfad, Info, Papierkorb…)"
                        className="p-1 rounded-lg text-[#64748B] dark:text-[#94A3B8] hover:bg-black/8 dark:hover:bg-white/10"
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {onOpenWorkspaceSettings && (
        <button
          type="button"
          onClick={onOpenWorkspaceSettings}
          className="mt-2 w-full rounded-xl border border-black/8 dark:border-white/10 py-1.5 text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] hover:bg-black/5 dark:hover:bg-white/5 shrink-0"
        >
          ⚙️ Heimat-Ordner & KI-Schloss-Regeln…
        </button>
      )}

      {ctxMenu && (
        <DateiKontextMenue
          item={ctxMenu.item}
          x={ctxMenu.x}
          y={ctxMenu.y}
          homePathLabel={listing?.homePathInput || '~/Matrixel-Heimat'}
          isTrashDir={isTrashDir}
          isRootCore={
            currentDir === '' &&
            ['Dokumente', 'Atelier', 'Privat', 'Papierkorb'].includes(ctxMenu.item.name)
          }
          onClose={() => setCtxMenu(null)}
          onOpen={(it) => void handleOpenItem(it)}
          onSendToChat={async (it) => {
            const r = await defaultFileManagerClient.sendFileToChat(it.relPath);
            if (!r.ok) showTempNotice(r.error || 'Blockiert.');
          }}
          onToggleLock={async (it) => {
            const res = await defaultFileManagerClient.toggleLock(it.relPath, currentDir);
            if (res.ok) {
              setListing(res);
              if (res.lockNotice) showTempNotice(res.lockNotice);
            }
          }}
          onRename={async (it, newName) => {
            const res = await defaultFileManagerClient.renameItem(it.relPath, newName, currentDir);
            if (res.ok) {
              setListing(res);
              showTempNotice(`✏️ Umbenannt in „${newName}“`);
            } else {
              showTempNotice(res.error || 'Umbenennen fehlgeschlagen.');
            }
          }}
          onTrashOrRestore={async (it) => {
            if (isTrashDir) {
              const res = await defaultFileManagerClient.restoreFromTrash(it.relPath, currentDir);
              if (res.ok) {
                setListing(res);
                showTempNotice(`✓ Wiederhergestellt: ${res.restoredRelPath}`);
              }
            } else {
              const res = await defaultFileManagerClient.moveToTrash(it.relPath, currentDir);
              if (res.ok) {
                setListing(res);
                if (res.trashedItem) setLastTrashed(res.trashedItem);
              }
            }
          }}
          onCopiedNotice={showTempNotice}
        />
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
