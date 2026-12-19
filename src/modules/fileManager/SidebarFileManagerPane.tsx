import React from 'react';
import { RotateCcw, ShieldAlert } from 'lucide-react';
import { defaultOsLinuxWerkzeugeClient } from '../../core/os/OsLinuxWerkzeugeClient';
import { DateiAnsichtenFluegel } from './DateiAnsichtenFluegel';
import { DateiKontextMenue } from './DateiKontextMenue';
import { DateiLinuxWerkzeugLeiste } from './DateiLinuxWerkzeugLeiste';
import { DateiSchnellOrteLeiste } from './DateiSchnellOrteLeiste';
import { defaultDateiZwischenablage } from './DateiZwischenablage';
import { defaultFileManagerClient } from './fileManagerClient';
import { FilePreviewModal } from './FilePreviewModal';
import { HeimatOrdnerKopfLeiste } from './HeimatOrdnerKopfLeiste';
import { LinuxDownloadsBrueckePanel } from './LinuxDownloadsBrueckePanel';
import { isNativeAndroidApp } from './tabletHomeVaultAdapter';
import {
  KERN_HAUPTORDNER,
  useDateimanagerController,
  type DateimanagerPickerConfig,
} from './useDateimanagerController';

export type { DateimanagerPickerConfig };

export interface SidebarFileManagerPaneProps {
  initialRelPath?: string;
  onOpenWorkspaceSettings?: () => void;
  onDirMetaChange?: (relDir: string) => void;
  onSpawnWindowAtDir?: (relDir: string) => void;
  allowSplitView?: boolean;
  isSecondarySplitPane?: boolean;
  listenGlobalNavEvent?: boolean;
  pickerConfig?: DateimanagerPickerConfig;
}

export const SidebarFileManagerPane: React.FC<SidebarFileManagerPaneProps> = ({
  initialRelPath = '',
  onOpenWorkspaceSettings,
  onDirMetaChange,
  onSpawnWindowAtDir,
  allowSplitView = true,
  isSecondarySplitPane = false,
  listenGlobalNavEvent = false,
  pickerConfig,
}) => {
  const c = useDateimanagerController({
    initialRelPath,
    onDirMetaChange,
    allowSplitView,
    isSecondarySplitPane,
    listenGlobalNavEvent,
    pickerConfig,
  });

  const zeigeSchnellSpalteLinks = c.paneWidth >= (c.splitAktiv ? 760 : 470);

  return (
    <div
      ref={c.rootRef}
      tabIndex={0}
      onKeyDown={c.handleKeyDown}
      data-mx-ki-locked={
        c.currentDir.toLowerCase().startsWith('privat') ||
        c.listing?.defaultPolicy === 'zero-trust'
          ? 'true'
          : undefined
      }
      onContextMenu={(e) => e.preventDefault()}
      onDragOver={(e) => {
        if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) e.preventDefault();
      }}
      onDrop={(e) => {
        if (
          e.dataTransfer?.files &&
          e.dataTransfer.files.length > 0 &&
          !c.showingLinuxDownloads &&
          !c.isTrashDir
        ) {
          e.preventDefault();
          const files = Array.from(e.dataTransfer.files);
          void (async () => {
            for (const f of files) {
              const res = await defaultFileManagerClient.uploadBrowserFile(c.currentDir, f);
              if (res.ok) c.setListing(res);
            }
            c.showTempNotice(
              `📥 ${files.length} Datei(en) abgelegt in /${c.currentDir || 'Heimat'}`
            );
          })();
        }
      }}
      className={`flex-1 min-h-0 flex ${
        c.splitAktiv ? 'flex-row gap-2' : 'flex-col'
      } px-2.5 pb-2 select-none outline-none`}
    >
      <div className="flex-1 min-w-0 min-h-0 flex flex-row">
        {zeigeSchnellSpalteLinks && (
          <DateiSchnellOrteLeiste
            currentDir={c.currentDir}
            showingLinuxDownloads={c.showingLinuxDownloads}
            hidePrivateForAi={Boolean(pickerConfig?.forAi)}
            onSelectDir={(dir) => void c.loadDir(dir)}
            onSelectLinuxDownloads={() => c.setShowingLinuxDownloads(true)}
            onDropFileIntoDir={(src, target, copy) =>
              void c.handleCopyOrMove(src, target, copy ? 'copy' : 'move')
            }
          />
        )}

        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          {!zeigeSchnellSpalteLinks && (
            <DateiSchnellOrteLeiste
              compact
              currentDir={c.currentDir}
              showingLinuxDownloads={c.showingLinuxDownloads}
              hidePrivateForAi={Boolean(pickerConfig?.forAi)}
              onSelectDir={(dir) => void c.loadDir(dir)}
              onSelectLinuxDownloads={() => c.setShowingLinuxDownloads(true)}
              onDropFileIntoDir={(src, target, copy) =>
                void c.handleCopyOrMove(src, target, copy ? 'copy' : 'move')
              }
            />
          )}

          <HeimatOrdnerKopfLeiste
            currentDir={c.currentDir}
            parentDir={c.parentDir}
            isTrashDir={c.isTrashDir}
            showingLinuxDownloads={c.showingLinuxDownloads}
            listing={c.listing}
            ansichtModus={c.ansichtModus}
            sortModus={c.sortModus}
            suchFilter={c.suchFilter}
            onSetSuchFilter={c.setSuchFilter}
            splitAktiv={c.splitAktiv}
            onToggleSplit={
              allowSplitView && !isSecondarySplitPane
                ? () => c.setSplitAktiv((v) => !v)
                : undefined
            }
            clipboardItem={c.clipboardItem}
            onPasteClipboard={() => void c.handlePasteClipboard()}
            onClearClipboard={() => defaultDateiZwischenablage.leere()}
            isPinnedCurrentDir={c.isPinnedDir}
            onTogglePinCurrentDir={() => {
              c.setIsPinnedDir(defaultDateiZwischenablage.toggleFavorit(c.currentDir));
            }}
            createKind={c.createKind}
            draftName={c.draftName}
            confirmEmptyTrash={c.confirmEmptyTrash}
            onLoadDir={(dir) => void c.loadDir(dir)}
            onOpenLinuxDownloads={() => c.setShowingLinuxDownloads((v) => !v)}
            onCycleAnsicht={c.handleCycleAnsicht}
            onCycleSort={() =>
              c.setSortModus((p) =>
                p === 'name' ? 'datum' : p === 'datum' ? 'groesse' : 'name'
              )
            }
            onToggleZeroTrust={() => void c.handleToggleAllZeroTrust()}
            onSetCreateKind={c.setCreateKind}
            onSetDraftName={c.setDraftName}
            onCreateSubmit={() => void c.handleCreateSubmit()}
            onSetConfirmEmptyTrash={c.setConfirmEmptyTrash}
            onEmptyTrash={async () => {
              const res = await defaultFileManagerClient.emptyTrash();
              if (res.ok) c.setListing(res);
              c.setConfirmEmptyTrash(false);
            }}
          />

          {!isNativeAndroidApp() && !pickerConfig && !c.showingLinuxDownloads && (
            <div className="pt-1.5">
              <DateiLinuxWerkzeugLeiste
                currentDir={c.currentDir}
                onRefreshDir={(dir) => void c.loadDir(dir ?? c.currentDir)}
                onNotice={c.showTempNotice}
              />
            </div>
          )}

          {c.notice && (
            <div className="mt-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-[11px] font-medium text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span className="leading-snug">{c.notice}</span>
            </div>
          )}

          {c.lastTrashed && (
            <div className="mt-2 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2">
              <span className="truncate">🗑️ {c.t('os.fm.inTrashBanner')}</span>
              <button
                type="button"
                onClick={async () => {
                  if (!c.lastTrashed) return;
                  const res = await defaultFileManagerClient.restoreFromTrash(
                    c.lastTrashed.trashRelPath,
                    c.currentDir
                  );
                  if (res.ok) c.setListing(res);
                  c.setLastTrashed(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                {c.t('os.fm.undo')}
              </button>
            </div>
          )}

          {c.showingLinuxDownloads ? (
            <LinuxDownloadsBrueckePanel
              targetHomeDir={c.currentDir}
              pickerMode={pickerConfig?.mode ?? null}
              onNotice={c.showTempNotice}
              onImportedToHome={(importedRel, destDir) => {
                void c.loadDir(destDir);
                if (pickerConfig?.mode === 'openFile') {
                  pickerConfig.onConfirmImportedRelPath?.(importedRel);
                }
              }}
            />
          ) : (
            <DateiAnsichtenFluegel
              eintraege={c.gefilterteSortierteEintraege}
              alleEintraege={c.listing?.entries ?? []}
              ansichtModus={c.ansichtModus}
              isRoot={c.currentDir === ''}
              isTrashDir={c.isTrashDir}
              loading={c.loading}
              hasListing={Boolean(c.listing)}
              selectedRelPath={c.selectedRelPath}
              onSelectItem={(it) => {
                c.setSelectedRelPath(it.relPath);
                if (pickerConfig && !it.isDir) {
                  if (pickerConfig.forAi && it.aiAccess === 'locked') {
                    c.showTempNotice('🔒 Diese Datei trägt ein aktives KI-Schloss.');
                    return;
                  }
                  pickerConfig.onSelectFile?.(it);
                }
              }}
              onOpenItem={(it) => {
                if (pickerConfig && !it.isDir) return;
                void c.handleOpenItem(it);
              }}
              onOpenContextMenu={(item, x, y) => c.setCtxMenu({ item, x, y })}
              onToggleLock={async (item) => {
                const res = await defaultFileManagerClient.toggleLock(item.relPath, c.currentDir);
                if (res.ok) {
                  c.setListing(res);
                  if (res.lockNotice) c.showTempNotice(res.lockNotice);
                }
              }}
              onSendToChat={async (item) => {
                const r = await defaultFileManagerClient.sendFileToChat(item.relPath);
                if (!r.ok) c.showTempNotice(r.error || c.t('os.fm.errBlocked'));
              }}
              onRestoreFromTrash={async (item) => {
                const res = await defaultFileManagerClient.restoreFromTrash(
                  item.relPath,
                  c.currentDir
                );
                if (res.ok) {
                  c.setListing(res);
                  c.showTempNotice(
                    c.t('os.fm.noticeRestored', { path: res.restoredRelPath || item.name })
                  );
                }
              }}
              onDropMatrixelItem={(srcRel, targetSubDir, copyMode) => {
                const dest = targetSubDir !== null ? targetSubDir : c.currentDir;
                void c.handleCopyOrMove(srcRel, dest, copyMode ? 'copy' : 'move');
              }}
            />
          )}

          {onOpenWorkspaceSettings && !pickerConfig && (
            <button
              type="button"
              onClick={onOpenWorkspaceSettings}
              className="mx-ui-btn mt-2 w-full rounded-xl py-1.5 text-[11px] font-medium mx-ui-muted shrink-0 cursor-pointer"
            >
              ⚙️ {c.t('os.fm.workspaceSettingsBtn')}
            </button>
          )}
        </div>
      </div>

      {c.splitAktiv && allowSplitView && !isSecondarySplitPane && (
        <div className="flex-1 min-w-0 min-h-0 flex flex-col border-l border-[var(--mx-divider-color,rgba(128,128,128,0.22))] pl-2">
          <SidebarFileManagerPane
            initialRelPath={c.currentDir === 'Dokumente' ? 'Atelier' : 'Dokumente'}
            allowSplitView={false}
            isSecondarySplitPane={true}
            onSpawnWindowAtDir={onSpawnWindowAtDir}
          />
        </div>
      )}

      {c.ctxMenu && (
        <DateiKontextMenue
          item={c.ctxMenu.item}
          x={c.ctxMenu.x}
          y={c.ctxMenu.y}
          homePathLabel={c.listing?.homePathInput || '~/Matrixel-Heimat'}
          isTrashDir={c.isTrashDir}
          isRootCore={c.currentDir === '' && KERN_HAUPTORDNER.includes(c.ctxMenu.item.name)}
          onClose={() => c.setCtxMenu(null)}
          onOpen={(it) => void c.handleOpenItem(it)}
          onOpenInNewWindow={
            onSpawnWindowAtDir && c.ctxMenu.item.isDir
              ? (it) => onSpawnWindowAtDir(it.relPath)
              : undefined
          }
          onTogglePinFolder={(it) => {
            const pinned = defaultDateiZwischenablage.toggleFavorit(it.relPath, it.name);
            c.showTempNotice(
              pinned
                ? `⭐ „${it.name}“ an Schnell-Orte angepinnt`
                : `„${it.name}“ aus Schnell-Orten gelöst`
            );
          }}
          isPinnedFolder={defaultDateiZwischenablage.istFavorit(c.ctxMenu.item.relPath)}
          onCopyOrCut={(it, mode) => {
            defaultDateiZwischenablage.merke(it.relPath, it.name, it.isDir, mode);
            c.showTempNotice(
              mode === 'move'
                ? `✂️ „${it.name}“ bereit zum Verschieben`
                : `📋 „${it.name}“ kopiert`
            );
          }}
          onSendToChat={async (it) => {
            const r = await defaultFileManagerClient.sendFileToChat(it.relPath);
            if (!r.ok) c.showTempNotice(r.error || c.t('os.fm.errBlocked'));
          }}
          onUpdatePermissions={async (it, patch) => {
            const res = await defaultFileManagerClient.setPermissions(
              it.relPath,
              patch,
              c.currentDir
            );
            if (res.ok) {
              c.setListing(res);
              if (res.lockNotice) c.showTempNotice(res.lockNotice);
            } else if (res.error) {
              c.showTempNotice(res.error);
            }
          }}
          onToggleLock={async (it) => {
            const res = await defaultFileManagerClient.toggleLock(it.relPath, c.currentDir);
            if (res.ok) {
              c.setListing(res);
              if (res.lockNotice) c.showTempNotice(res.lockNotice);
            }
          }}
          onRename={async (it, newName) => {
            const res = await defaultFileManagerClient.renameItem(
              it.relPath,
              newName,
              c.currentDir
            );
            if (res.ok) {
              c.setListing(res);
              c.showTempNotice(c.t('os.fm.noticeRenamed', { name: newName }));
            } else {
              c.showTempNotice(res.error || c.t('os.fm.errRename'));
            }
          }}
          onTrashOrRestore={async (it) => {
            if (c.isTrashDir) {
              const res = await defaultFileManagerClient.restoreFromTrash(
                it.relPath,
                c.currentDir
              );
              if (res.ok) {
                c.setListing(res);
                c.showTempNotice(
                  c.t('os.fm.noticeRestored', { path: res.restoredRelPath || it.name })
                );
              }
            } else {
              const res = await defaultFileManagerClient.moveToTrash(it.relPath, c.currentDir);
              if (res.ok) {
                c.setListing(res);
                if (res.trashedItem) c.setLastTrashed(res.trashedItem);
              }
            }
          }}
          onZipItem={async (it) => {
            const r = await defaultOsLinuxWerkzeugeClient.packeZip(it.relPath);
            c.showTempNotice(r.nachricht);
            if (r.ok) void c.loadDir(c.currentDir);
          }}
          onUnzipItem={async (it) => {
            const r = await defaultOsLinuxWerkzeugeClient.entpackeArchiv(it.relPath);
            c.showTempNotice(r.nachricht);
            if (r.ok) void c.loadDir(c.currentDir);
          }}
          onPrintItem={async (it) => {
            const r = await defaultOsLinuxWerkzeugeClient.druckeDatei(it.relPath);
            c.showTempNotice(r.nachricht);
          }}
          onCopiedNotice={c.showTempNotice}
        />
      )}

      {c.activePreview && (
        <FilePreviewModal
          preview={c.activePreview}
          hasPrev={c.previewIndex > 0}
          hasNext={c.previewIndex >= 0 && c.previewIndex < c.vorschauGeschwister.length - 1}
          onStepSibling={(delta) => {
            const target = c.vorschauGeschwister[c.previewIndex + delta];
            if (target) void c.openQuickLook(target.relPath);
          }}
          onClose={() => c.setActivePreview(null)}
          onSaveText={async (relPath, content) => {
            const res = await defaultFileManagerClient.writeTextFile(relPath, content);
            if (res.ok) c.setListing(res);
          }}
          onSendToChat={async (relPath) => {
            const r = await defaultFileManagerClient.sendFileToChat(relPath);
            if (r.ok) c.setActivePreview(null);
            else c.showTempNotice(r.error || c.t('os.fm.errBlocked'));
          }}
          onMoveToTrash={async (relPath) => {
            const res = await defaultFileManagerClient.moveToTrash(relPath, c.currentDir);
            if (res.ok) {
              c.setListing(res);
              if (res.trashedItem) c.setLastTrashed(res.trashedItem);
            }
            c.setActivePreview(null);
          }}
        />
      )}
    </div>
  );
};
