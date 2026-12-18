import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  Unlock,
} from 'lucide-react';
import {
  defaultFileManagerClient,
  formatHumanBytes,
  type MatrixelFileItem,
} from './fileManagerClient';

export type DateiSortierModus = 'name' | 'datum' | 'groesse';

const BILD_ENDUNGEN = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);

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
  onRename?: (item: MatrixelFileItem, newName: string) => Promise<void> | void;
  onTrashOrRestore?: (item: MatrixelFileItem) => void;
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
  onRename,
  onTrashOrRestore,
  onCopiedNotice,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [renameMode, setRenameMode] = useState(false);
  const [draftName, setDraftName] = useState(item.name);
  const [showInfo, setShowInfo] = useState(false);
  const [copied, setCopied] = useState(false);

  const safeLeft = Math.max(8, Math.min(x, window.innerWidth - 252));
  const safeTop = Math.max(8, Math.min(y, window.innerHeight - 340));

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

  const handleCopyPath = async () => {
    try {
      await navigator.clipboard.writeText(fullDisplayPath);
      setCopied(true);
      onCopiedNotice?.(`📋 Pfad kopiert: ${fullDisplayPath}`);
      window.setTimeout(() => onClose(), 350);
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
    'w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-left text-[#1F1F1F] dark:text-[#F1F5F9] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer';

  return createPortal(
    <div
      ref={menuRef}
      style={{ left: safeLeft, top: safeTop }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[260] w-[240px] rounded-2xl border border-black/12 dark:border-white/15 bg-white/95 dark:bg-[#141821]/95 backdrop-blur-xl p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.28)] select-none"
    >
      <div className="px-2.5 py-1.5 border-b border-black/8 dark:border-white/10">
        <div className="text-xs font-bold text-[#1F1F1F] dark:text-white truncate">{item.name}</div>
        <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate">
          {item.isDir ? 'Ordner' : formatHumanBytes(item.sizeBytes)}
          {item.mtimeMs ? ` · ${formatDateiDatumKurz(item.mtimeMs)}` : ''}
        </div>
      </div>

      {renameMode ? (
        <div className="p-2 space-y-2">
          <div className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
            ✏️ Neuer Name:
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
            className="w-full rounded-xl border border-black/15 dark:border-white/20 bg-white dark:bg-black/40 px-2.5 py-1.5 text-xs text-[#1F1F1F] dark:text-white outline-none focus:border-[var(--lumina-accent)]"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setRenameMode(false)}
              className="rounded-lg px-2.5 py-1 text-[11px] bg-black/8 dark:bg-white/10 text-[#1F1F1F] dark:text-white"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={() => void submitRename()}
              className="rounded-lg px-2.5 py-1 text-[11px] font-bold bg-[var(--lumina-accent)] text-white"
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
            <span>{item.isDir ? 'Ordner öffnen' : 'Öffnen / Vorschau'}</span>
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

          {!isTrashDir && !isRootCore && onRename && (
            <button
              type="button"
              onClick={() => {
                setDraftName(item.name);
                setRenameMode(true);
              }}
              className={itemBtn}
            >
              <Pencil className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>Umbenennen…</span>
            </button>
          )}

          <button type="button" onClick={() => void handleCopyPath()} className={itemBtn}>
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-sky-500 shrink-0" />
            )}
            <span>Pfad kopieren</span>
          </button>

          {!isTrashDir && (
            <button
              type="button"
              disabled={item.fixedLock}
              onClick={() => {
                onToggleLock(item);
                onClose();
              }}
              className={`${itemBtn} ${item.fixedLock ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {isLocked ? (
                <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              ) : isReadOnly ? (
                <Eye className="w-3.5 h-3.5 text-sky-500 shrink-0" />
              ) : (
                <Unlock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              )}
              <span>
                {item.fixedLock
                  ? '🔒 Privat (dauerhaft geschützt)'
                  : isLocked
                    ? '🔒 KI-Schloss → Nur Lesen'
                    : isReadOnly
                      ? '👁️ Nur Lesen → KI erlauben'
                      : '🔓 Offen → 🔒 KI-Schloss zu!'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowInfo((v) => !v)}
            className={itemBtn}
          >
            <Info className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
            <span>Datei-Info {showInfo ? '▴' : '▾'}</span>
          </button>

          {showInfo && (
            <div className="mx-2 my-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] p-2 text-[10px] text-[#475569] dark:text-[#CBD5E1] space-y-0.5 font-mono break-all">
              <div>Pfad: {fullDisplayPath}</div>
              {!item.isDir && <div>Größe: {formatHumanBytes(item.sizeBytes)} ({item.sizeBytes} B)</div>}
              {item.mtimeMs > 0 && <div>Geändert: {new Date(item.mtimeMs).toLocaleString('de-DE')}</div>}
              <div>KI-Schutz: {isLocked ? '🔒 Gesperrt' : isReadOnly ? '👁️ Nur Lesen' : '🔓 Offen'}</div>
            </div>
          )}

          {!isRootCore && onTrashOrRestore && (
            <div className="pt-1 mt-1 border-t border-black/8 dark:border-white/10">
              <button
                type="button"
                onClick={() => {
                  onTrashOrRestore(item);
                  onClose();
                }}
                className={`${itemBtn} ${
                  isTrashDir
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/12'
                }`}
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

  public mitSchliessen(onClose: () => void, label = "✕ Schließen"): this {
    return this.fuegeTrennlinieHinzu("sep-close").fuegeEintragHinzu({
      id: "close",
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
    if (e.key === "Escape") this.props.onClose();
  };
  private readonly handleOtherMenuOpen = (e: Event) => {
    const custom = e as CustomEvent<{ menuId?: string }>;
    if (custom.detail?.menuId && custom.detail.menuId !== this.menuId) {
      this.props.onClose();
    }
  };

  public componentDidMount(): void {
    window.dispatchEvent(new CustomEvent("matrixel:close-all-context-menus", { detail: { menuId: this.menuId } }));
    window.addEventListener("click", this.handleWindowClick);
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("matrixel:close-all-context-menus", this.handleOtherMenuOpen);
  }

  public componentWillUnmount(): void {
    window.removeEventListener("click", this.handleWindowClick);
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("matrixel:close-all-context-menus", this.handleOtherMenuOpen);
  }

  public render(): React.ReactNode {
    const { x, y, titel, untertitel, eintraege, onClose } = this.props;
    const safeLeft = Math.max(8, Math.min(x, window.innerWidth - 252));
    const safeTop = Math.max(8, Math.min(y, window.innerHeight - 280));
    const itemBtn =
      "w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-left text-[#1F1F1F] dark:text-[#F1F5F9] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer disabled:opacity-40";

    return createPortal(
      <div
        style={{ left: safeLeft, top: safeTop }}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className="fixed z-[260] w-[240px] rounded-2xl border border-black/12 dark:border-white/15 bg-white/95 dark:bg-[#141821]/95 backdrop-blur-xl p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.28)] select-none"
      >
        {titel && (
          <div className="px-2.5 py-1.5 border-b border-black/8 dark:border-white/10 mb-1">
            <div className="text-xs font-bold text-[#1F1F1F] dark:text-white truncate">{titel}</div>
            {untertitel && (
              <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate">{untertitel}</div>
            )}
          </div>
        )}
        {eintraege.map((item) =>
          item.trennlinie ? (
            <div key={item.id} className="my-1 border-t border-black/8 dark:border-white/10" />
          ) : (
            <button
              key={item.id}
              type="button"
              disabled={item.deaktiviert}
              onClick={() => {
                onClose();
                item.onClick?.();
              }}
              className={`${itemBtn} ${item.gefahr ? "text-rose-500 dark:text-rose-400" : ""}`}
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
