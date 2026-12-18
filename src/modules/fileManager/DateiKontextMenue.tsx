import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FolderAiAccessLevel } from '../../core/settings/WorkspaceFolderDomain';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  Check,
  Copy,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Info,
  Lock,
  MessageSquarePlus,
  Pencil,
  RotateCcw,
  Trash2,
  Archive,
  FolderArchive,
  Printer,
  Shield,
  Unlock,
  Zap,
} from 'lucide-react';
import {
  defaultFileManagerClient,
  formatHumanBytes,
  type MatrixelFileItem,
} from './fileManagerClient';

export type DateiSortierModus = 'name' | 'datum' | 'groesse';

const BILD_ENDUNGEN = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);
const AUSFUEHRBAR_ENDUNGEN = new Set(['.sh', '.py', '.appimage', '.run', '.bin']);

export function istBildDatei(item: MatrixelFileItem): boolean {
  return !item.isDir && BILD_ENDUNGEN.has((item.ext || '').toLowerCase());
}

export function formatDateiDatumKurz(mtimeMs: number): string {
  if (!mtimeMs || !Number.isFinite(mtimeMs)) return '';
  const d = new Date(mtimeMs);
  const tag = String(d.getDate()).padStart(2, '0');
  const mon = String(d.getMonth() + 1).padStart(2, '0');
  const std = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${tag}.${mon}. ${std}:${min}`;
}

export function sortiereDateiEintraege(
  entries: readonly MatrixelFileItem[],
  modus: DateiSortierModus
): MatrixelFileItem[] {
  return [...entries].sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    if (modus === 'datum') return (b.mtimeMs || 0) - (a.mtimeMs || 0);
    if (modus === 'groesse') return (b.sizeBytes || 0) - (a.sizeBytes || 0);
    return a.name.localeCompare(b.name, 'de', { numeric: true, sensitivity: 'base' });
  });
}

const vorschauCache = new Map<string, string>();

export const MiniDateiBildVorschau: React.FC<{
  item: MatrixelFileItem;
  isRoot: boolean;
  largeTile?: boolean;
}> = ({ item, isRoot, largeTile = false }) => {
  const uid = defaultOsBenutzerDomain.gibAktivenBenutzer().id;
  const [thumbUrl, setThumbUrl] = useState<string | null>(
    () => vorschauCache.get(`${uid}:${item.relPath}:${item.mtimeMs}`) || null
  );

  useEffect(() => {
    if (!istBildDatei(item) || item.sizeBytes > 4 * 1024 * 1024) return;
    const key = `${uid}:${item.relPath}:${item.mtimeMs}`;
    const cached = vorschauCache.get(key);
    if (cached) {
      setThumbUrl(cached);
      return;
    }
    let aktiv = true;
    void defaultFileManagerClient.fetchHumanPreview(item.relPath).then((res) => {
      if (aktiv && res.ok && res.dataUrl) {
        vorschauCache.set(key, res.dataUrl);
        setThumbUrl(res.dataUrl);
      }
    });
    return () => {
      aktiv = false;
    };
  }, [item, uid]);

  if (thumbUrl) {
    return (
      <img
        src={thumbUrl}
        alt={item.name}
        className={largeTile ? "w-full h-20 rounded-xl object-cover border border-black/10 dark:border-white/15 bg-black/5" : "w-7 h-7 rounded-lg object-cover border border-black/10 dark:border-white/15 shrink-0 bg-black/5"}
      />
    );
  }

  return <>{renderDateiTypIcon(item, isRoot)}</>;
};

export function renderDateiTypIcon(item: MatrixelFileItem, isRoot: boolean): React.ReactNode {
  if (isRoot && item.isDir) {
    if (item.name === 'Dokumente') return <span className="text-base shrink-0">📂</span>;
    if (item.name === 'Atelier') return <span className="text-base shrink-0">🎨</span>;
    if (item.name === 'Privat') return <span className="text-base shrink-0">🔒</span>;
    if (item.name === 'Gemeinsam') return <span className="text-base shrink-0">🏠</span>;
    if (item.name === 'Wechselmedien') return <span className="text-base shrink-0">🔌</span>;
    if (item.name === 'Apps') return <span className="text-base shrink-0">🧩</span>;
    if (item.name === 'Papierkorb') return <span className="text-base shrink-0">🗑️</span>;
  }
  if (item.isDir) {
    return <Folder className="w-4 h-4 text-[var(--lumina-accent)] shrink-0" />;
  }
  const ext = (item.ext || '').toLowerCase();
  if (BILD_ENDUNGEN.has(ext)) {
    return <ImageIcon className="w-4 h-4 text-sky-500 shrink-0" />;
  }
  if (ext === '.pdf') {
    return (
      <span className="inline-flex items-center justify-center rounded-md bg-rose-500/18 border border-rose-500/40 px-1 py-0.5 text-[9px] font-extrabold text-rose-700 dark:text-rose-300 shrink-0">
        PDF
      </span>
    );
  }
  if (ext === '.md') {
    return (
      <span className="inline-flex items-center justify-center rounded-md bg-indigo-500/18 border border-indigo-500/40 px-1 py-0.5 text-[9px] font-extrabold text-indigo-700 dark:text-indigo-300 shrink-0">
        MD
      </span>
    );
  }
  if (['.csv', '.xlsx', '.xls'].includes(ext)) {
    return <FileSpreadsheet className="w-4 h-4 text-emerald-500 shrink-0" />;
  }
  if (['.ts', '.tsx', '.js', '.json', '.py', '.sh', '.html', '.css'].includes(ext)) {
    return <FileCode2 className="w-4 h-4 text-amber-500 shrink-0" />;
  }
  return <FileText className="w-4 h-4 text-[#64748B] dark:text-[#94A3B8] shrink-0" />;
}

export interface DateiKontextMenueProps {
  item: MatrixelFileItem;
  x: number;
  y: number;
  homePathLabel: string;
  isTrashDir: boolean;
  isRootCore: boolean;
  onClose: () => void;
  onOpen: (item: MatrixelFileItem) => void;
  onSendToChat?: (item: MatrixelFileItem) => void;
  onToggleLock: (item: MatrixelFileItem) => void;
  onUpdatePermissions?: (
    item: MatrixelFileItem,
    patch: { writable?: boolean; executable?: boolean; aiAccess?: FolderAiAccessLevel }
  ) => Promise<void> | void;
  onRename?: (item: MatrixelFileItem, newName: string) => Promise<void> | void;
  onTrashOrRestore?: (item: MatrixelFileItem) => void;
  onZipItem?: (item: MatrixelFileItem) => void;
  onUnzipItem?: (item: MatrixelFileItem) => void;
  onPrintItem?: (item: MatrixelFileItem) => void;
  onCopiedNotice?: (msg: string) => void;
}

export const DateiKontextMenue: React.FC<DateiKontextMenueProps> = ({
  item,
  x,
  y,
  homePathLabel,
  isTrashDir,
  isRootCore,
  onClose,
  onOpen,
  onSendToChat,
  onToggleLock,
  onUpdatePermissions,
  onRename,
  onTrashOrRestore,
  onZipItem,
  onUnzipItem,
  onPrintItem,
  onCopiedNotice,
}) => {
  const { t } = useTranslation();
  const lowerName = item.name.toLowerCase();
  const istArchiv = !item.isDir && /\.(zip|tar\.gz|tgz|tar)$/i.test(lowerName);
  const istDruckbar = !item.isDir && /\.(pdf|png|jpe?g|webp|txt|md|csv)$/i.test(lowerName);
  const kannAusfuehrbarSein = !item.isDir && AUSFUEHRBAR_ENDUNGEN.has((item.ext || '').toLowerCase());

  const menuRef = useRef<HTMLDivElement | null>(null);
  const [renameMode, setRenameMode] = useState(false);
  const [draftName, setDraftName] = useState(item.name);
  const [showPerms, setShowPerms] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [copied, setCopied] = useState(false);

  const safeLeft = Math.max(8, Math.min(x, window.innerWidth - 274));
  const safeTop = Math.max(8, Math.min(y, window.innerHeight - 400));

  useEffect(() => {
    const onDown = (ev: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        onClose();
      }
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('touchstart', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('touchstart', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const fullDisplayPath = `${homePathLabel.replace(/\/$/, '')}/${item.relPath}`;
  const isLocked = item.aiAccess === 'locked';
  const isReadOnly = item.aiAccess === 'read-only';
  const istBeschreibbar = item.writable !== false;
  const istAusfuehrbar = Boolean(item.executable);

  const handleCopyPath = async () => {
    try {
      await navigator.clipboard.writeText(fullDisplayPath);
      setCopied(true);
      onCopiedNotice?.(`📋 Pfad kopiert: ${fullDisplayPath}`);
      window.setTimeout(() => onClose(), 300);
    } catch {
      onCopiedNotice?.(fullDisplayPath);
      onClose();
    }
  };

  const submitRename = async () => {
    const clean = draftName.trim();
    if (!clean || clean === item.name || !onRename) {
      setRenameMode(false);
      return;
    }
    await onRename(item, clean);
    onClose();
  };

  const itemBtn =
    'w-full flex items-center gap-2.5 rounded-[var(--mx-radius-btn,10px)] px-2.5 py-2 text-xs font-semibold text-left hover:bg-[var(--lumina-surface)] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed';

  return createPortal(
    <div
      ref={menuRef}
      style={{ left: safeLeft, top: safeTop, zIndex: 9980 }}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className="mx-ui-modal fixed w-[264px] p-2 select-none text-xs"
    >
      <div className="px-2.5 py-1.5 border-b border-[var(--mx-divider-color)]">
        <div className="text-xs font-extrabold truncate flex items-center gap-1.5">
          {!istBeschreibbar && <span title="Schreibgeschützt">🛡️</span>}
          <span className="truncate">{item.name}</span>
        </div>
        <div className="text-[10px] mx-ui-muted truncate">
          {item.isDir ? 'Ordner' : formatHumanBytes(item.sizeBytes)}
          {!istBeschreibbar ? ' · Schreibgeschützt' : ''}
          {item.mtimeMs ? ` · ${formatDateiDatumKurz(item.mtimeMs)}` : ''}
        </div>
      </div>

      {renameMode ? (
        <div className="p-2 space-y-2">
          <div className="text-[11px] font-bold text-[var(--lumina-accent-text)]">
            ✏️ {item.isDir ? 'Ordner umbenennen:' : 'Datei umbenennen:'}
          </div>
          <input
            type="text"
            autoFocus
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submitRename();
              if (e.key === 'Escape') setRenameMode(false);
            }}
            className="mx-ui-input w-full px-2.5 py-1.5 text-xs font-semibold"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setRenameMode(false)}
              className="mx-ui-btn px-2.5 py-1 text-[11px] font-bold cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={() => void submitRename()}
              className="mx-ui-btn-primary px-2.5 py-1 text-[11px] font-extrabold cursor-pointer"
            >
              Speichern
            </button>
          </div>
        </div>
      ) : (
        <div className="py-1 space-y-0.5">
          <button
            type="button"
            onClick={() => {
              onOpen(item);
              onClose();
            }}
            className={itemBtn}
          >
            <FolderOpen className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
            <span>{item.isDir ? 'Ordner öffnen' : 'Öffnen / Bearbeiten'}</span>
          </button>

          {!isTrashDir && !item.isDir && !isLocked && onSendToChat && (
            <button
              type="button"
              onClick={() => {
                onSendToChat(item);
                onClose();
              }}
              className={itemBtn}
            >
              <MessageSquarePlus className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
              <span>In den Chat legen</span>
            </button>
          )}

          {!isTrashDir && onRename && (
            <button
              type="button"
              disabled={isRootCore}
              title={isRootCore ? 'Fester System-Ordner kann nicht umbenannt werden' : undefined}
              onClick={() => {
                setDraftName(item.name);
                setRenameMode(true);
              }}
              className={itemBtn}
            >
              <Pencil className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
              <span>{isRootCore ? 'Umbenennen (System-Ordner)' : 'Umbenennen…'}</span>
            </button>
          )}

          {/* Zahlenfreie Datei- & Ordner-Rechte */}
          {!isTrashDir && (
            <>
              <button
                type="button"
                onClick={() => setShowPerms((v) => !v)}
                className={itemBtn}
              >
                <Shield className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
                <span>Rechte & KI-Schutz {showPerms ? '▴' : '▾'}</span>
              </button>

              {showPerms && (
                <div className="mx-ui-subcard mx-1.5 my-1 p-2 space-y-2">
                  {/* 1. Menschen-Schutz ohne Zahlen */}
                  <div className="space-y-1">
                    <div className="text-[10px] uppercase tracking-wider font-extrabold mx-ui-muted">
                      👥 Änderungs-Schutz
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        disabled={!onUpdatePermissions}
                        onClick={async () => {
                          await onUpdatePermissions?.(item, { writable: true });
                          onClose();
                        }}
                        className={`${istBeschreibbar ? 'mx-ui-btn-primary' : 'mx-ui-btn'} py-1 px-1.5 text-[10px] font-extrabold cursor-pointer`}
                      >
                        ✏️ Bearbeitbar
                      </button>
                      <button
                        type="button"
                        disabled={!onUpdatePermissions}
                        onClick={async () => {
                          await onUpdatePermissions?.(item, { writable: false });
                          onClose();
                        }}
                        className={`${!istBeschreibbar ? 'mx-ui-btn-primary' : 'mx-ui-btn'} py-1 px-1.5 text-[10px] font-extrabold cursor-pointer`}
                      >
                        🛡️ Geschützt
                      </button>
                    </div>
                  </div>

                  {/* Optional: Skript/AppImage ausführbar */}
                  {kannAusfuehrbarSein && onUpdatePermissions && (
                    <button
                      type="button"
                      onClick={async () => {
                        await onUpdatePermissions(item, { executable: !istAusfuehrbar });
                        onClose();
                      }}
                      className={`${istAusfuehrbar ? 'mx-ui-btn-primary' : 'mx-ui-btn'} w-full py-1 px-2 text-[10px] font-extrabold flex items-center justify-center gap-1 cursor-pointer`}
                    >
                      <Zap className="w-3 h-3" />
                      <span>{istAusfuehrbar ? 'Als Programm ausführbar ✓' : 'Als Programm erlauben'}</span>
                    </button>
                  )}

                  {/* 2. KI-Zugriff in 3 klaren Stufen */}
                  <div className="space-y-1">
                    <div className="text-[10px] uppercase tracking-wider font-extrabold mx-ui-muted">
                      🤖 KI-Zugriff
                    </div>
                    {item.fixedLock ? (
                      <div className="text-[10px] font-bold">🔒 Privat-Ordner ist dauerhaft gesperrt</div>
                    ) : (
                      <div className="grid grid-cols-3 gap-1">
                        {([
                          { id: 'read-write' as const, label: '🔓 Offen', Icon: Unlock },
                          { id: 'read-only' as const, label: '👁️ Lesen', Icon: Eye },
                          { id: 'locked' as const, label: '🔒 Schloss', Icon: Lock },
                        ]).map((st) => {
                          const aktiv = item.aiAccess === st.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={async () => {
                                if (onUpdatePermissions) {
                                  await onUpdatePermissions(item, { aiAccess: st.id });
                                } else {
                                  onToggleLock(item);
                                }
                                onClose();
                              }}
                              className={`${aktiv ? 'mx-ui-btn-primary' : 'mx-ui-btn'} py-1 px-1 text-[10px] font-extrabold cursor-pointer truncate`}
                            >
                              {st.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          <button type="button" onClick={() => void handleCopyPath()} className={itemBtn}>
            {copied ? (
              <Check className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
            )}
            <span>Pfad kopieren</span>
          </button>

          {!isTrashDir && onZipItem && (
            <button type="button" onClick={() => { onZipItem(item); onClose(); }} className={itemBtn}>
              <Archive className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
              <span>{t('os.tools.zipMenu')}</span>
            </button>
          )}

          {!isTrashDir && istArchiv && onUnzipItem && (
            <button type="button" onClick={() => { onUnzipItem(item); onClose(); }} className={itemBtn}>
              <FolderArchive className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
              <span>{t('os.tools.unzipMenu')}</span>
            </button>
          )}

          {!isTrashDir && istDruckbar && onPrintItem && (
            <button type="button" onClick={() => { onPrintItem(item); onClose(); }} className={itemBtn}>
              <Printer className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
              <span>{t('os.tools.printMenu')}</span>
            </button>
          )}

          <button type="button" onClick={() => setShowInfo((v) => !v)} className={itemBtn}>
            <Info className="w-3.5 h-3.5 mx-ui-muted shrink-0" />
            <span>Eigenschaften {showInfo ? '▴' : '▾'}</span>
          </button>

          {showInfo && (
            <div className="mx-ui-subcard mx-1.5 my-1 p-2 text-[10px] space-y-0.5 break-all">
              <div><strong>Pfad:</strong> {fullDisplayPath}</div>
              {!item.isDir && <div><strong>Größe:</strong> {formatHumanBytes(item.sizeBytes)}</div>}
              {item.mtimeMs > 0 && <div><strong>Geändert:</strong> {new Date(item.mtimeMs).toLocaleString('de-DE')}</div>}
              <div><strong>Schutz:</strong> {istBeschreibbar ? '✏️ Frei bearbeitbar' : '🛡️ Schreibgeschützt'}</div>
              <div><strong>KI:</strong> {isLocked ? '🔒 Gesperrt' : isReadOnly ? '👁️ Nur Lesen' : '🔓 Offen'}</div>
            </div>
          )}

          {!isRootCore && istBeschreibbar && onTrashOrRestore && (
            <div className="pt-1 mt-1 border-t border-[var(--mx-divider-color)]">
              <button
                type="button"
                onClick={() => {
                  onTrashOrRestore(item);
                  onClose();
                }}
                className={`${itemBtn} ${isTrashDir ? 'text-[var(--lumina-accent-text)]' : 'text-rose-500'}`}
              >
                {isTrashDir ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>Aus Papierkorb retten</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>In den Papierkorb</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>,
    document.body
  );
};

export interface MatrixelKontextMenueEintrag {
  id: string;
  label?: string;
  trennlinie?: boolean;
  deaktiviert?: boolean;
  gefahr?: boolean;
  onClick?: () => void;
}

export interface MatrixelKontextMenueProps {
  x: number;
  y: number;
  titel?: string;
  untertitel?: string;
  eintraege: MatrixelKontextMenueEintrag[];
  onClose: () => void;
}

export class MatrixelKontextMenueBauer {
  protected eintraege: MatrixelKontextMenueEintrag[] = [];

  public fuegeEintragHinzu(eintrag: MatrixelKontextMenueEintrag): this {
    this.eintraege.push(eintrag);
    return this;
  }

  public fuegeTrennlinieHinzu(id = `sep-${this.eintraege.length}`): this {
    this.eintraege.push({ id, trennlinie: true });
    return this;
  }

  public fuegeSchliessenHinzu(onClose: () => void, label = 'Schließen'): this {
    return this.fuegeTrennlinieHinzu('sep-close').fuegeEintragHinzu({
      id: 'close',
      label,
      onClick: onClose,
    });
  }

  public baue(): MatrixelKontextMenueEintrag[] {
    return [...this.eintraege];
  }
}

export class MatrixelKontextMenue extends React.Component<MatrixelKontextMenueProps> {
  private readonly menuId = `mx-ctx-${Math.random().toString(36).slice(2)}`;

  private readonly handleWindowClick = () => this.props.onClose();
  private readonly handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') this.props.onClose();
  };
  private readonly handleOtherMenuOpen = (e: Event) => {
    const custom = e as CustomEvent<{ menuId?: string }>;
    if (custom.detail?.menuId && custom.detail.menuId !== this.menuId) {
      this.props.onClose();
    }
  };

  public componentDidMount(): void {
    window.dispatchEvent(new CustomEvent('matrixel:close-all-context-menus', { detail: { menuId: this.menuId } }));
    window.addEventListener('click', this.handleWindowClick);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('matrixel:close-all-context-menus', this.handleOtherMenuOpen);
  }

  public componentWillUnmount(): void {
    window.removeEventListener('click', this.handleWindowClick);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('matrixel:close-all-context-menus', this.handleOtherMenuOpen);
  }

  public render(): React.ReactNode {
    const { x, y, titel, untertitel, eintraege, onClose } = this.props;
    const safeLeft = Math.max(8, Math.min(x, window.innerWidth - 252));
    const safeTop = Math.max(8, Math.min(y, window.innerHeight - 280));
    const itemBtn =
      'w-full flex items-center gap-2.5 rounded-[var(--mx-radius-btn,10px)] px-2.5 py-2 text-xs font-semibold text-left hover:bg-[var(--lumina-surface)] transition-colors cursor-pointer disabled:opacity-40';

    return createPortal(
      <div
        style={{ left: safeLeft, top: safeTop, zIndex: 9980 }}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className="mx-ui-modal fixed w-[240px] p-1.5 select-none"
      >
        {titel && (
          <div className="px-2.5 py-1.5 border-b border-[var(--mx-divider-color)] mb-1">
            <div className="text-xs font-extrabold truncate">{titel}</div>
            {untertitel && <div className="text-[10px] mx-ui-muted truncate">{untertitel}</div>}
          </div>
        )}
        {eintraege.map((item) =>
          item.trennlinie ? (
            <div key={item.id} className="my-1 border-t border-[var(--mx-divider-color)]" />
          ) : (
            <button
              key={item.id}
              type="button"
              disabled={item.deaktiviert}
              onClick={() => {
                onClose();
                item.onClick?.();
              }}
              className={`${itemBtn} ${item.gefahr ? 'text-rose-500' : ''}`}
            >
              {item.label}
            </button>
          )
        )}
      </div>,
      document.body
    );
  }
}
