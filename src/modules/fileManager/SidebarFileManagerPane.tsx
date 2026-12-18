import { istNotepadTextDatei, oeffneDateiImNotepadDock } from '../../apps/notepad/NotepadDockApp';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RotateCcw, ShieldAlert } from 'lucide-react';
import {
  MediaplayerDockApp,
  detectMediaKind,
  type MediaTrackItem,
} from '../../apps/mediaplayer/MediaplayerDockApp';
import { UniversalVorschauDockApp } from '../../apps/universalVorschau/UniversalVorschauDockApp';
import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import { defaultOsZustandsClient } from '../../core/os/storage/OsZustandsClient';
import { defaultWorkspaceFolderDomain } from '../../core/settings/WorkspaceFolderDomain';
import { useTranslation } from '../../i18n/LanguageContext';
import { defaultOsDockAppRegistry } from '../osDock/OsDockAppRegistry';
import { DateiAnsichtenFluegel } from './DateiAnsichtenFluegel';
import {
  DateiKontextMenue,
  sortiereDateiEintraege,
  type DateiSortierModus,
} from './DateiKontextMenue';
import {
  defaultFileManagerClient,
  type DirectoryListingResponse,
  type HumanFilePreviewPayload,
  type MatrixelFileItem,
} from './fileManagerClient';
import { FilePreviewModal } from './FilePreviewModal';
import {
  HeimatOrdnerKopfLeiste,
  type DateiAnsichtModus,
} from './HeimatOrdnerKopfLeiste';
import { defaultOsLinuxWerkzeugeClient } from '../../core/os/OsLinuxWerkzeugeClient';
import { DateiLinuxWerkzeugLeiste } from './DateiLinuxWerkzeugLeiste';
import { isNativeAndroidApp } from './tabletHomeVaultAdapter';

const KERN_HAUPTORDNER = ['Gemeinsam', 'Wechselmedien', 'Apps', 'Privat', 'Papierkorb'];

const ANSICHT_SPEICHER_KEY = 'mx.fm.viewMode.v1';

export interface SidebarFileManagerPaneProps {
  initialRelPath?: string;
  onOpenWorkspaceSettings?: () => void;
}

export const SidebarFileManagerPane: React.FC<SidebarFileManagerPaneProps> = ({
  initialRelPath = '',
  onOpenWorkspaceSettings,
}) => {
  const { t } = useTranslation();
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
  const [ansichtModus, setAnsichtModus] = useState<DateiAnsichtModus>('liste');
  const [sortModus, setSortModus] = useState<DateiSortierModus>('name');
  const [ctxMenu, setCtxMenu] = useState<{
    item: MatrixelFileItem;
    x: number;
    y: number;
  } | null>(null);

  const loadDir = useCallback(
    async (targetDir: string) => {
      setLoading(true);
      try {
        const data = await defaultFileManagerClient.list(targetDir);
        if (data.ok) {
          setListing(data);
          setCurrentDir(data.currentRelDir);
        } else {
          setNotice(data.error || t('os.fm.errLoadFolder'));
        }
      } catch {
        setNotice(t('os.fm.errServerBridge'));
      } finally {
        setLoading(false);
      }
    },
    [t]
  );

  const ladeAnsichtModusFuerBenutzer = useCallback(async () => {
    const paket = defaultOsZustandsClient.leseSynchron<DateiAnsichtModus>(
      'user',
      ANSICHT_SPEICHER_KEY
    );
    const modus = paket?.data;
    if (modus === 'liste' || modus === 'kacheln' || modus === 'kompakt') {
      setAnsichtModus(modus);
    }
  }, []);

  useEffect(() => {
    void loadDir(initialRelPath);
    void ladeAnsichtModusFuerBenutzer();
  }, [initialRelPath, loadDir, ladeAnsichtModusFuerBenutzer]);

  // Automatischer Wechsel des Heimatordners beim OS-Benutzerwechsel (Walter <-> Romana <-> Gast)
  useEffect(() => {
    let gemerkteUserId = defaultOsBenutzerDomain.gibAktivenBenutzer().id;
    return defaultOsBenutzerDomain.subscribe(() => {
      const neueUserId = defaultOsBenutzerDomain.gibAktivenBenutzer().id;
      if (neueUserId !== gemerkteUserId) {
        gemerkteUserId = neueUserId;
        setLastTrashed(null);
        setActivePreview(null);
        void ladeAnsichtModusFuerBenutzer();
        void loadDir('');
      }
    });
  }, [loadDir, ladeAnsichtModusFuerBenutzer]);

  useEffect(() => {
    const onRefresh = () => void loadDir(currentDir);
    const onNav = (ev: Event) => {
      const dir = (ev as CustomEvent<{ dir?: string }>).detail?.dir ?? '';
      void loadDir(dir);
    };
    window.addEventListener('matrixel:fm-navigate', onNav);
    window.addEventListener('matrixel:workspace-config-changed', onRefresh);
    window.addEventListener('focus', onRefresh);
    return () => {
      window.removeEventListener('matrixel:fm-navigate', onNav);
      window.removeEventListener('matrixel:workspace-config-changed', onRefresh);
      window.removeEventListener('focus', onRefresh);
    };
  }, [currentDir, loadDir]);

  const showTempNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3200);
  };

  const handleCycleAnsicht = () => {
    const reihenfolge: DateiAnsichtModus[] = ['liste', 'kacheln', 'kompakt'];
    const naechste = reihenfolge[(reihenfolge.indexOf(ansichtModus) + 1) % reihenfolge.length];
    setAnsichtModus(naechste);
    void defaultOsZustandsClient.schreibe('user', ANSICHT_SPEICHER_KEY, naechste);
  };

  const handleToggleAllZeroTrust = async () => {
    const nextPolicy = listing?.defaultPolicy === 'zero-trust' ? 'garden-open' : 'zero-trust';
    const nextCfg = defaultWorkspaceFolderDomain.updateDefaultPolicy(nextPolicy);
    await defaultWorkspaceFolderDomain.applyToServer(nextCfg);
    await loadDir(currentDir);
    showTempNotice(
      nextPolicy === 'zero-trust' ? t('os.fm.noticeAllLocked') : t('os.fm.noticeGardenOpen')
    );
  };

  const handleCreateSubmit = async () => {
    const clean = draftName.trim();
    if (!clean || !createKind) return;
    if (createKind === 'folder') {
      const res = await defaultFileManagerClient.createFolder(currentDir, clean);
      if (res.ok) setListing(res);
      else showTempNotice(res.error || t('os.fm.errCreate'));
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
      return;
    }
    if (!isNativeAndroidApp()) {
      if (istNotepadTextDatei(item.name)) {
        oeffneDateiImNotepadDock({ relPath: item.relPath, name: item.name });
        return;
      }
      const mediaKind = detectMediaKind(item.name);
      if (mediaKind) {
        const playlist: MediaTrackItem[] = (listing?.entries ?? [])
          .filter((e) => !e.isDir)
          .map((e) => {
            const k = detectMediaKind(e.name);
            return k ? { relPath: e.relPath, name: e.name, kind: k } : null;
          })
          .filter((x): x is MediaTrackItem => x !== null);
        const track: MediaTrackItem = { relPath: item.relPath, name: item.name, kind: mediaKind };
        const instanceId = `mediaplayer::${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        defaultOsDockAppRegistry.register(new MediaplayerDockApp(instanceId, { track, playlist }));
        window.dispatchEvent(
          new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'desktop' } })
        );
        defaultOsDockAppRegistry.openApp(instanceId);
        return;
      }

      const instanceId = `universal-vorschau::${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      defaultOsDockAppRegistry.register(
        new UniversalVorschauDockApp(instanceId, { relPath: item.relPath, name: item.name })
      );
      window.dispatchEvent(
        new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'desktop' } })
      );
      defaultOsDockAppRegistry.openApp(instanceId);
      return;
    }

    const prev = await defaultFileManagerClient.fetchHumanPreview(item.relPath);
    if (prev.ok) setActivePreview(prev);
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
        ansichtModus={ansichtModus}
        sortModus={sortModus}
        createKind={createKind}
        draftName={draftName}
        confirmEmptyTrash={confirmEmptyTrash}
        onLoadDir={(dir) => void loadDir(dir)}
        onCycleAnsicht={handleCycleAnsicht}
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
          else showTempNotice(res.error || t('os.fm.errUpload'));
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
          <span className="truncate text-[#1F1F1F] dark:text-[#E2E8F0]">
            🗑️ {t('os.fm.inTrashBanner')}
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
            {t('os.fm.undo')}
          </button>
        </div>
      )}

      <DateiAnsichtenFluegel
        eintraege={sortierteEintraege}
        alleEintraege={listing?.entries ?? []}
        ansichtModus={ansichtModus}
        isRoot={currentDir === ''}
        isTrashDir={isTrashDir}
        loading={loading}
        hasListing={Boolean(listing)}
        onOpenItem={(it) => void handleOpenItem(it)}
        onOpenContextMenu={(item, x, y) => setCtxMenu({ item, x, y })}
        onToggleLock={async (item) => {
          const res = await defaultFileManagerClient.toggleLock(item.relPath, currentDir);
          if (res.ok) {
            setListing(res);
            if (res.lockNotice) showTempNotice(res.lockNotice);
          }
        }}
        onSendToChat={async (item) => {
          const r = await defaultFileManagerClient.sendFileToChat(item.relPath);
          if (!r.ok) showTempNotice(r.error || t('os.fm.errBlocked'));
        }}
        onRestoreFromTrash={async (item) => {
          const res = await defaultFileManagerClient.restoreFromTrash(item.relPath, currentDir);
          if (res.ok) {
            setListing(res);
            showTempNotice(t('os.fm.noticeRestored', { path: res.restoredRelPath || item.name }));
          }
        }}
      />

      {onOpenWorkspaceSettings && (
        <button
          type="button"
          onClick={onOpenWorkspaceSettings}
          className="mt-2 w-full rounded-xl border border-black/8 dark:border-white/10 py-1.5 text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] hover:bg-black/5 dark:hover:bg-white/5 shrink-0"
        >
          ⚙️ {t('os.fm.workspaceSettingsBtn')}
        </button>
      )}

      {ctxMenu && (
        <DateiKontextMenue
          item={ctxMenu.item}
          x={ctxMenu.x}
          y={ctxMenu.y}
          homePathLabel={listing?.homePathInput || '~/Matrixel-Heimat'}
          isTrashDir={isTrashDir}
          isRootCore={currentDir === '' && KERN_HAUPTORDNER.includes(ctxMenu.item.name)}
          onClose={() => setCtxMenu(null)}
          onOpen={(it) => void handleOpenItem(it)}
          onSendToChat={async (it) => {
            const r = await defaultFileManagerClient.sendFileToChat(it.relPath);
            if (!r.ok) showTempNotice(r.error || t('os.fm.errBlocked'));
          }}
          onUpdatePermissions={async (it, patch) => {
            const res = await defaultFileManagerClient.setPermissions(it.relPath, patch, currentDir);
            if (res.ok) {
              setListing(res);
              if (res.lockNotice) showTempNotice(res.lockNotice);
            } else if (res.error) {
              showTempNotice(res.error);
            }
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
              showTempNotice(t('os.fm.noticeRenamed', { name: newName }));
            } else {
              showTempNotice(res.error || t('os.fm.errRename'));
            }
          }}
          onTrashOrRestore={async (it) => {
            if (isTrashDir) {
              const res = await defaultFileManagerClient.restoreFromTrash(it.relPath, currentDir);
              if (res.ok) {
                setListing(res);
                showTempNotice(t('os.fm.noticeRestored', { path: res.restoredRelPath || it.name }));
              }
            } else {
              const res = await defaultFileManagerClient.moveToTrash(it.relPath, currentDir);
              if (res.ok) {
                setListing(res);
                if (res.trashedItem) setLastTrashed(res.trashedItem);
              }
            }
          }}
          onZipItem={async (it) => {
            const r = await defaultOsLinuxWerkzeugeClient.packeZip(it.relPath);
            showTempNotice(r.nachricht);
            if (r.ok) void loadDir(currentDir);
          }}
          onUnzipItem={async (it) => {
            const r = await defaultOsLinuxWerkzeugeClient.entpackeArchiv(it.relPath);
            showTempNotice(r.nachricht);
            if (r.ok) void loadDir(currentDir);
          }}
          onPrintItem={async (it) => {
            const r = await defaultOsLinuxWerkzeugeClient.druckeDatei(it.relPath);
            showTempNotice(r.nachricht);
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
            else showTempNotice(r.error || t('os.fm.errBlocked'));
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
