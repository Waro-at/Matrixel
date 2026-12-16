import React, { useCallback, useEffect, useState } from 'react';
import { Folder, Lock } from 'lucide-react';
import {
  defaultFileManagerClient,
  type MatrixelFileItem,
} from './fileManagerClient';
import { DateiKontextMenue } from './DateiKontextMenue';

export const DesktopHomeFoldersStrip: React.FC = () => {
  const [folders, setFolders] = useState<readonly MatrixelFileItem[]>([]);
  const [trashCount, setTrashCount] = useState(0);
  const [ctxMenu, setCtxMenu] = useState<{ item: MatrixelFileItem; x: number; y: number } | null>(null);

  const reload = useCallback(async () => {
    try {
      const res = await defaultFileManagerClient.list('');
      if (res.ok) {
        setFolders(res.entries.filter((e) => e.isDir));
        setTrashCount(res.trashCount);
      }
    } catch {
      // Server offline or restarting
    }
  }, []);

  useEffect(() => {
    void reload();
    const onChanged = () => void reload();
    window.addEventListener('matrixel:files-changed', onChanged);
    window.addEventListener('matrixel:workspace-config-changed', onChanged);
    return () => {
      window.removeEventListener('matrixel:files-changed', onChanged);
      window.removeEventListener('matrixel:workspace-config-changed', onChanged);
    };
  }, [reload]);

  const getFolderVisual = (name: string) => {
    if (name === 'Dokumente') return <span className="text-lg">📂</span>;
    if (name === 'Atelier') return <span className="text-lg">🎨</span>;
    if (name === 'Privat') return <span className="text-lg">🔒</span>;
    if (name === 'Papierkorb') return <span className="text-lg">🗑️</span>;
    return <Folder className="w-5 h-5 text-[var(--lumina-accent-text)]" />;
  };

  return (
    <>
      {folders.map((folder) => {
        const isLocked = folder.aiAccess === 'locked';
        const isTrash = folder.name === 'Papierkorb';

        return (
          <div
            key={`real-home-${folder.relPath}`}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setCtxMenu({ item: folder, x: e.clientX, y: e.clientY });
            }}
            onClick={() => {
              window.dispatchEvent(
                new CustomEvent('matrixel:open-sidebar-files', {
                  detail: { relPath: folder.relPath },
                })
              );
            }}
            title={
              isLocked
                ? `~/Matrixel-Heimat/${folder.relPath} (🔒 Für jede KI gesperrt)`
                : `~/Matrixel-Heimat/${folder.relPath} öffnen`
            }
            className={`mx-fs-tile group relative w-full aspect-square flex flex-col items-center justify-center gap-1.5 p-2 text-center cursor-pointer transition-all hover:-translate-y-0.5 active:scale-95 text-[var(--mx-card-fg)] ${
              isLocked ? 'ring-1 ring-amber-500/55' : ''
            }`}
          >
            {isLocked && (
              <span
                title="🔒 KI-Schloss aktiv"
                className="absolute top-1 right-1 inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-500 text-slate-950 shadow-[0_0_10px_rgba(245,158,11,0.7)]"
              >
                <Lock className="w-3 h-3 stroke-[2.6]" />
              </span>
            )}

            {isTrash && trashCount > 0 && (
              <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--lumina-accent)] text-white text-[10px] font-bold flex items-center justify-center shadow">
                {trashCount}
              </span>
            )}

            <div
              style={{
                borderRadius: 'min(14px, var(--mx-radius-card, 14px))',
                background: isLocked ? 'rgba(245, 158, 11, 0.18)' : 'var(--lumina-accent-soft)',
                border: isLocked
                  ? '1px solid rgba(245, 158, 11, 0.55)'
                  : 'var(--mx-border-width, 1px) solid var(--mx-card-border)',
              }}
              className="w-11 h-11 flex items-center justify-center transition-transform group-hover:scale-105"
            >
              {getFolderVisual(folder.name)}
            </div>

            <span className="w-full text-[11px] sm:text-xs font-semibold leading-snug text-[var(--mx-card-fg)]  line-clamp-2 px-0.5">
              {folder.name}
            </span>
          </div>
        );
      })}
      {ctxMenu && (
        <DateiKontextMenue
          item={ctxMenu.item}
          x={ctxMenu.x}
          y={ctxMenu.y}
          homePathLabel="~/Matrixel-Heimat"
          isTrashDir={false}
          isRootCore={['Dokumente', 'Atelier', 'Privat', 'Papierkorb'].includes(ctxMenu.item.name)}
          onClose={() => setCtxMenu(null)}
          onOpen={(it) => {
            window.dispatchEvent(
              new CustomEvent('matrixel:open-sidebar-files', { detail: { relPath: it.relPath } })
            );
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
