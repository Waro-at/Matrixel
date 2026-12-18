import { istNotepadTextDatei, oeffneDateiImNotepadDock } from '../../apps/notepad/NotepadDockApp';
import React, { useCallback, useEffect, useState } from 'react';
import { FileText, Folder, Image as ImageIcon, Music, Video } from 'lucide-react';
import {
  MediaplayerDockApp,
  detectMediaKind,
  type MediaTrackItem,
} from '../../apps/mediaplayer/MediaplayerDockApp';
import { UniversalVorschauDockApp } from '../../apps/universalVorschau/UniversalVorschauDockApp';
import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import { defaultOsDockAppRegistry } from '../osDock/OsDockAppRegistry';
import { dispatchOpenOsAppSchrank, dispatchOpenOsPapierkorb } from '../osDock/osDockWorkspaceBridge';
import { DateiKontextMenue, istBildDatei } from './DateiKontextMenue';
import {
  defaultFileManagerClient,
  type MatrixelFileItem,
} from './fileManagerClient';
import { MxSchreibtischKachel } from './MxSchreibtischKachel';
import { isNativeAndroidApp } from './tabletHomeVaultAdapter';

export interface DesktopHomeFoldersStripProps {
  onOpenTextNote?: (item: MatrixelFileItem) => void;
}

const TEXT_NOTE_EXTS = new Set(['.md', '.txt']);

export const DesktopHomeFoldersStrip: React.FC<DesktopHomeFoldersStripProps> = ({
  onOpenTextNote,
}) => {
  const [entries, setEntries] = useState<readonly MatrixelFileItem[]>([]);
  const [trashCount, setTrashCount] = useState(0);
  const [ctxMenu, setCtxMenu] = useState<{ item: MatrixelFileItem; x: number; y: number } | null>(null);

  const reload = useCallback(async () => {
    try {
      const res = await defaultFileManagerClient.list('');
      if (res.ok) {
        setEntries(res.entries);
        setTrashCount(res.trashCount);
      }
    } catch {
      // Server offline oder startet neu
    }
  }, []);

  useEffect(() => {
    void reload();
    const onChanged = () => void reload();
    window.addEventListener('matrixel:files-changed', onChanged);
    window.addEventListener('matrixel:workspace-config-changed', onChanged);
    const unsubUser = defaultOsBenutzerDomain.subscribe(onChanged);
    return () => {
      window.removeEventListener('matrixel:files-changed', onChanged);
      window.removeEventListener('matrixel:workspace-config-changed', onChanged);
      unsubUser();
    };
  }, [reload]);

  const getEntryVisual = (entry: MatrixelFileItem) => {
    if (entry.isDir) {
      if (entry.name === 'Dokumente') return <span className="text-lg">📂</span>;
      if (entry.name === 'Atelier') return <span className="text-lg">🎨</span>;
      if (entry.name === 'Privat') return <span className="text-lg">🔒</span>;
      if (entry.name === 'Papierkorb') return <span className="text-lg">🗑️</span>;
      if (entry.name.trim().toLowerCase() === 'apps') return <span className="text-lg">🧩</span>;
      return <Folder className="w-5 h-5 text-[var(--lumina-accent-text)]" />;
    }
    const media = detectMediaKind(entry.name);
    if (media === 'audio') return <Music className="w-5 h-5 text-[var(--lumina-accent-text)]" />;
    if (media === 'video') return <Video className="w-5 h-5 text-[var(--lumina-accent-text)]" />;
    if (istBildDatei(entry)) return <ImageIcon className="w-5 h-5 text-[var(--lumina-accent-text)]" />;
    return <FileText className="w-5 h-5 text-[var(--lumina-accent-text)]" />;
  };

  const handleOpenEntry = (entry: MatrixelFileItem) => {
    if (entry.isDir) {
      const clean = entry.name.trim().toLowerCase();
      if (clean === 'apps') {
        dispatchOpenOsAppSchrank();
        return;
      }
      if (entry.name === 'Papierkorb') {
        dispatchOpenOsPapierkorb();
        return;
      }
      window.dispatchEvent(
        new CustomEvent('matrixel:open-sidebar-files', {
          detail: { relPath: entry.relPath },
        })
      );
      return;
    }

    if (onOpenTextNote && TEXT_NOTE_EXTS.has(entry.ext.toLowerCase())) {
      onOpenTextNote(entry);
      return;
    }

    if (!isNativeAndroidApp()) {
      if (istNotepadTextDatei(entry.name)) {
        oeffneDateiImNotepadDock({ relPath: entry.relPath, name: entry.name });
        return;
      }
      const mediaKind = detectMediaKind(entry.name);
      if (mediaKind) {
        const playlist: MediaTrackItem[] = entries
          .filter((e) => !e.isDir)
          .map((e) => {
            const k = detectMediaKind(e.name);
            return k ? { relPath: e.relPath, name: e.name, kind: k } : null;
          })
          .filter((x): x is MediaTrackItem => x !== null);
        const track: MediaTrackItem = { relPath: entry.relPath, name: entry.name, kind: mediaKind };
        const instanceId = `mediaplayer::${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        defaultOsDockAppRegistry.register(new MediaplayerDockApp(instanceId, { track, playlist }));
        defaultOsDockAppRegistry.openApp(instanceId);
        return;
      }

      const instanceId = `universal-vorschau::${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      defaultOsDockAppRegistry.register(
        new UniversalVorschauDockApp(instanceId, { relPath: entry.relPath, name: entry.name })
      );
      defaultOsDockAppRegistry.openApp(instanceId);
      return;
    }

    window.dispatchEvent(
      new CustomEvent('matrixel:open-sidebar-files', { detail: { relPath: '' } })
    );
  };

  return (
    <>
      {entries.map((entry) => {
        const isLocked = entry.aiAccess === 'locked';
        const isTrash = entry.isDir && entry.name === 'Papierkorb';

        return (
          <MxSchreibtischKachel
            key={`real-home-${entry.relPath}`}
            titel={entry.name}
            icon={getEntryVisual(entry)}
            gesperrt={isLocked}
            zaehlerBadge={isTrash ? trashCount : 0}
            tooltip={
              isLocked
                ? `~/Matrixel-Heimat/${entry.relPath} (🔒 Für jede KI gesperrt)`
                : `~/Matrixel-Heimat/${entry.relPath}`
            }
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setCtxMenu({ item: entry, x: e.clientX, y: e.clientY });
            }}
            onClick={() => handleOpenEntry(entry)}
          />
        );
      })}
      {ctxMenu && (
        <DateiKontextMenue
          item={ctxMenu.item}
          x={ctxMenu.x}
          y={ctxMenu.y}
          homePathLabel="~/Matrixel-Heimat"
          isTrashDir={false}
          isRootCore={
            ctxMenu.item.isDir &&
            ['Privat', 'Papierkorb', 'Apps', 'Gemeinsam', 'Wechselmedien'].includes(ctxMenu.item.name)
          }
          onClose={() => setCtxMenu(null)}
          onOpen={(it) => handleOpenEntry(it)}
          onSendToChat={async (it) => {
            await defaultFileManagerClient.sendFileToChat(it.relPath);
          }}
          onUpdatePermissions={async (it, patch) => {
            await defaultFileManagerClient.setPermissions(it.relPath, patch, '');
            void reload();
          }}
          onToggleLock={async (it) => {
            await defaultFileManagerClient.toggleLock(it.relPath, '');
            void reload();
          }}
          onRename={async (it, newName) => {
            await defaultFileManagerClient.renameItem(it.relPath, newName, '');
            void reload();
          }}
          onTrashOrRestore={async (it) => {
            await defaultFileManagerClient.moveToTrash(it.relPath, '');
            void reload();
          }}
        />
      )}
    </>
  );
};
