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

