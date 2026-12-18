import { defaultOsUniversalTrashClient } from '../../core/os/trash/OsUniversalTrashClient';
import React, { useCallback, useEffect, useState } from 'react';
import { Folder, FileText, MessageSquare, StickyNote, PenTool, Blocks, RotateCcw, Trash2, RefreshCw, FolderOpen } from 'lucide-react';
import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import { useTranslation } from '../../i18n/LanguageContext';
import { formatDateiDatumKurz } from '../../modules/fileManager/DateiKontextMenue';
import { formatHumanBytes } from '../../modules/fileManager/fileManagerClient';
import { MatrixelDockApp } from '../../modules/osDock/OsDockAppRegistry';
import type { OsDockPanelRenderProps } from '../../modules/osDock/osDockTypes';

interface OsTrashItemDto {
  trashName: string;
  originalRelPath: string;
  deletedAt: number;
  kind: 'file' | 'folder' | 'chat' | 'note' | 'sketch' | 'app';
  title?: string;
  sizeBytes?: number;
}

interface OsTrashListResponse {
  ok: boolean;
  count: number;
  totalBytes: number;
  items: OsTrashItemDto[];
}

const PapierkorbInhalt: React.FC<{ dockProps: OsDockPanelRenderProps }> = ({ dockProps }) => {
  const { t } = useTranslation();
  const [items, setItems] = useState<OsTrashItemDto[]>([]);
  const [totalBytes, setTotalBytes] = useState(0);
  const [loading, setLoading] = useState(false);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const ladePapierkorb = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await fetch('/api/os/trash/list', {
        headers: {
          ...defaultOsBenutzerDomain.gibAuthHeaders(false),
          'X-Requested-With': 'Matrixel',
        },
      });
      if (resp.ok) {
        const data = (await resp.json()) as OsTrashListResponse;
        if (data.ok) {
          setItems(data.items || []);
          setTotalBytes(data.totalBytes || 0);
          dockProps.onUpdateMeta({
            title: t('os.trash.windowTitle'),
            badge: data.count > 0 ? String(data.count) : undefined,
          });
        }
      }
    } catch {
      // Server kurzzeitig nicht erreichbar
    } finally {
      setLoading(false);
    }
  }, [dockProps, t]);

  useEffect(() => {
    void ladePapierkorb();
    const onChanged = () => void ladePapierkorb();
    window.addEventListener('matrixel:files-changed', onChanged);
    const unsubUser = defaultOsBenutzerDomain.subscribe(onChanged);
    return () => {
      window.removeEventListener('matrixel:files-changed', onChanged);
      unsubUser();
    };
  }, [ladePapierkorb]);

  const handleRestore = async (item: OsTrashItemDto) => {
    try {
      const resp = await fetch('/api/os/trash/restore', {
        method: 'POST',
        headers: {
          ...defaultOsBenutzerDomain.gibAuthHeaders(true),
          'X-Requested-With': 'Matrixel',
        },
        body: JSON.stringify({ trashName: item.trashName }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          restoredRelPath?: string;
          restoredObjectPayload?: unknown;
        };
        if (data.restoredObjectPayload) {
          defaultOsUniversalTrashClient.verarbeiteWiederhergestelltesObjekt(
            data.restoredObjectPayload
          );
          setNotice(
            t('os.trash.restoredObjectToast', {
              title: item.title || item.trashName,
            })
          );
        } else {
          setNotice(
            t('os.trash.restoredToast', {
              path: data.restoredRelPath || item.originalRelPath,
            })
          );
        }
        window.setTimeout(() => setNotice(null), 2800);
        window.dispatchEvent(new CustomEvent('matrixel:files-changed'));
      }
    } catch {
      // ignore
    }
  };

  const handleEmptyAll = async () => {
    try {
      const resp = await fetch('/api/os/trash/empty', {
        method: 'POST',
        headers: {
          ...defaultOsBenutzerDomain.gibAuthHeaders(true),
          'X-Requested-With': 'Matrixel',
        },
        body: JSON.stringify({}),
      });
      if (resp.ok) {
        setConfirmEmpty(false);
        window.dispatchEvent(new CustomEvent('matrixel:files-changed'));
      }
    } catch {
      // ignore
    }
  };

  const renderKindIcon = (kind: OsTrashItemDto['kind']) => {
    switch (kind) {
      case 'folder':
        return <Folder className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />;
      case 'chat':
        return <MessageSquare className="w-4 h-4 text-sky-400 shrink-0" />;
      case 'note':
        return <StickyNote className="w-4 h-4 text-amber-400 shrink-0" />;
      case 'sketch':
        return <PenTool className="w-4 h-4 text-emerald-400 shrink-0" />;
      case 'app':
        return <Blocks className="w-4 h-4 text-purple-400 shrink-0" />;
      default:
        return <FileText className="w-4 h-4 opacity-80 shrink-0" />;
    }
  };

  return (
    <div className="w-full h-full flex flex-col bg-[var(--mx-surface,transparent)] text-[var(--mx-card-fg)] select-none">
      {/* Werkzeugleiste */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--mx-card-border)]">
        <div className="text-[11px] font-medium opacity-80 truncate">
          {t('os.trash.itemCount', {
            count: items.length,
            size: formatHumanBytes(totalBytes),
          })}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent('matrixel:open-sidebar-files', { detail: { relPath: 'Papierkorb' } })
              )
            }
            title={t('os.trash.openInSidebar')}
            className="mx-btn p-1.5 text-xs opacity-80 hover:opacity-100 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void ladePapierkorb()}
            title={t('os.trash.refreshBtn')}
            className="mx-btn p-1.5 text-xs opacity-80 hover:opacity-100 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {items.length > 0 && !confirmEmpty && (
            <button
              type="button"
              onClick={() => setConfirmEmpty(true)}
              className="mx-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-rose-500 hover:bg-rose-500/15 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('os.trash.emptyBtn')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline-Sicherheitsabfrage statt Browser-Popup */}
      {confirmEmpty && (
        <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 bg-rose-500/12 border-b border-rose-500/30 text-xs">
          <span className="font-semibold text-rose-500 truncate">
            {t('os.trash.confirmEmptyQuestion')}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmEmpty(false)}
              className="mx-btn px-2.5 py-1 text-[11px] cursor-pointer"
            >
              {t('os.trash.confirmCancel')}
            </button>
            <button
              type="button"
              onClick={() => void handleEmptyAll()}
              className="mx-btn px-2.5 py-1 text-[11px] font-bold bg-rose-600 text-white hover:bg-rose-500 cursor-pointer"
            >
              {t('os.trash.confirmEmptyYes')}
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div className="shrink-0 px-3 py-1.5 text-[11px] font-medium bg-emerald-500/15 text-emerald-400 border-b border-emerald-500/25 truncate">
          ✓ {notice}
        </div>
      )}

      {/* Liste */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-1.5">
        {items.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 py-8 opacity-65 space-y-2">
            <span className="text-3xl">🗑️</span>
            <p className="text-xs leading-relaxed max-w-xs">{t('os.trash.emptyState')}</p>
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.trashName}
              className="mx-card flex items-center justify-between gap-2.5 px-3 py-2 text-xs hover:border-[var(--lumina-accent)]/40 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {renderKindIcon(item.kind)}
                <div className="min-w-0">
                  <div className="font-semibold truncate">{item.title || item.trashName}</div>
                  <div className="text-[10px] opacity-65 truncate">
                    {item.originalRelPath.startsWith(".os-objects/")
                      ? item.kind === "chat"
                        ? t("os.trash.originChat")
                        : item.kind === "sketch"
                          ? t("os.trash.originSketch")
                          : (item.title || "").startsWith("📅")
                            ? t("os.trash.originCalendar")
                            : (item.title || "").startsWith("☑️")
                              ? t("os.trash.originTodo")
                              : t("os.trash.originPinNote")
                      : t("os.trash.originLabel", { path: item.originalRelPath })}
                    {typeof item.sizeBytes === 'number' && item.kind !== 'folder'
                      ? ` · ${formatHumanBytes(item.sizeBytes)}`
                      : ''}
                    {item.deletedAt ? ` · ${formatDateiDatumKurz(item.deletedAt)}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleRestore(item)}
                className="mx-btn shrink-0 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-500 hover:bg-emerald-500/15 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('os.trash.restoreBtn')}</span>
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export class PapierkorbDockApp extends MatrixelDockApp {
  public constructor() {
    super({
      id: 'papierkorb',
      title: 'Papierkorb',
      icon: '🗑️',
      defaultZone: 'center-right',
      minWidthPx: 380,
      minHeightPx: 260,
    });
  }

  public override renderContent(props: OsDockPanelRenderProps): React.ReactNode {
    return <PapierkorbInhalt dockProps={props} />;
  }
}
