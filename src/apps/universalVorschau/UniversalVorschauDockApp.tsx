import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileText,
  Maximize2,
  Minimize2,
  Paperclip,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Lock,
} from 'lucide-react';
import { MatrixelDockApp, defaultOsDockAppRegistry } from '../../modules/osDock/OsDockAppRegistry';
import type { OsDockPanelRenderProps } from '../../modules/osDock/osDockTypes';
import {
  defaultFileManagerClient,
  type HumanFilePreviewPayload,
} from '../../modules/fileManager/fileManagerClient';

export const OPEN_UNIVERSAL_PREVIEW_EVENT = 'matrixel:universal-preview-open';
export const MATRIXEL_FILE_DND_MIME = 'application/x-matrixel-file';

export interface UniversalPreviewRequest {
  relPath: string;
  name?: string;
}

let lastPreviewRequest: UniversalPreviewRequest | null = null;

export function setLastUniversalPreviewRequest(req: UniversalPreviewRequest): void {
  lastPreviewRequest = req;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_UNIVERSAL_PREVIEW_EVENT, { detail: req }));
  }
}

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg', '.avif']);
const PDF_EXTS = new Set(['.pdf']);

function getExt(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

const UniversalVorschauInhalt: React.FC<{
  dockProps: OsDockPanelRenderProps;
  initialRequest?: UniversalPreviewRequest | null;
  listenToGlobalEvents?: boolean;
}> = ({ dockProps, initialRequest = null, listenToGlobalEvents = false }) => {
  const [req, setReq] = useState<UniversalPreviewRequest | null>(
    () => initialRequest ?? (listenToGlobalEvents ? lastPreviewRequest : null),
  );
  const [payload, setPayload] = useState<HumanFilePreviewPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [chatNotice, setChatNotice] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!listenToGlobalEvents) return;
    const onOpen = (ev: Event) => {
      const detail = (ev as CustomEvent<UniversalPreviewRequest>).detail;
      if (detail?.relPath) {
        setReq(detail);
        setZoom(1);
      }
    };
    window.addEventListener(OPEN_UNIVERSAL_PREVIEW_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_UNIVERSAL_PREVIEW_EVENT, onOpen);
  }, [listenToGlobalEvents]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!req?.relPath) return;
    const ext = getExt(req.name || req.relPath);
    const titleName = req.name || req.relPath.split('/').pop() || 'Vorschau';
    dockProps.onUpdateMeta({ title: titleName });

    if (IMAGE_EXTS.has(ext) || PDF_EXTS.has(ext)) {
      setPayload(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    defaultFileManagerClient
      .fetchHumanPreview(req.relPath)
      .then((res) => {
        if (cancelled) return;
        if (res.ok) {
          setPayload(res);
        } else {
          setError(res.error || 'Vorschau konnte nicht geladen werden.');
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Ladefehler');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [req, dockProps]);

  const toggleMonitorFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // Browser-Vollbild nicht verfügbar
    }
  }, []);

  const sendToChat = useCallback(async () => {
    if (!req?.relPath) return;
    const r = await defaultFileManagerClient.sendFileToChat(req.relPath);
    setChatNotice(r.ok ? 'An Chat übergeben ✓' : r.error || 'Blockiert');
    window.setTimeout(() => setChatNotice(null), 2600);
  }, [req]);

  const handleDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes(MATRIXEL_FILE_DND_MIME)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!isDragOver) setIsDragOver(true);
    }
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const raw = e.dataTransfer.getData(MATRIXEL_FILE_DND_MIME);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as { relPath?: string; name?: string };
      if (parsed?.relPath) {
        setReq({ relPath: parsed.relPath, name: parsed.name });
        setZoom(1);
      }
    } catch {
      // Ungültige Drop-Daten ignorieren
    }
  };

  const ext = getExt(req?.name || req?.relPath || '');
  const isImg = IMAGE_EXTS.has(ext);
  const isPdf = PDF_EXTS.has(ext);
  const streamUrl = req?.relPath ? defaultFileManagerClient.getStreamUrl(req.relPath) : '';

  return (
    <div
      ref={containerRef}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`h-full w-full flex flex-col bg-[var(--lumina-surface)]/95 text-[var(--lumina-text)] select-text overflow-hidden transition-all ${
        isDragOver ? 'ring-2 ring-inset ring-[var(--lumina-accent)]' : ''
      }`}
    >
      {/* Kompakte Werkzeugleiste */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-[var(--lumina-border)] bg-[var(--lumina-panel)]/70 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <FileText className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
          <span className="text-[11px] font-mono truncate opacity-85">
            {req?.relPath || 'Datei aus Dateimanager hierher ziehen'}
          </span>
          {payload?.aiAccess === 'locked' && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-500/20 text-amber-400 shrink-0">
              <Lock className="w-2.5 h-2.5" /> Privat
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isImg && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.25, +(z - 0.25).toFixed(2)))}
                title="Verkleinern"
                className="p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[10px] font-mono w-10 text-center opacity-80">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))}
                title="Vergrößern"
                className="p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                title="100%"
                className="p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </>
          )}

          {req?.relPath && (
            <button
              type="button"
              onClick={() => void sendToChat()}
              title="Datei an den Chat übergeben"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold border border-[var(--lumina-border)] hover:border-[var(--lumina-accent)] transition-colors cursor-pointer"
            >
              <Paperclip className="w-3 h-3" />
              <span>{chatNotice || 'In Chat'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void toggleMonitorFullscreen()}
            title={isFullscreen ? 'Monitor-Vollbild verlassen (ESC)' : 'Echtes Monitor-Vollbild'}
            className="p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Inhaltsfläche */}
      <div className="flex-1 min-h-0 overflow-auto relative flex items-center justify-center p-2">
        {isDragOver && (
          <div className="pointer-events-none absolute inset-2 rounded-xl border-2 border-dashed border-[var(--lumina-accent)] bg-[var(--lumina-accent)]/10 z-20 flex items-center justify-center text-xs font-semibold">
            Hier loslassen, um in diesem Fenster zu öffnen
          </div>
        )}

        {!req?.relPath ? (
          <div className="text-center opacity-60 text-xs px-6">
            Klicke links im Dateimanager auf ein Bild, ein PDF oder eine Textdatei – oder ziehe sie direkt hier hinein.
          </div>
        ) : isImg ? (
          <div className="w-full h-full overflow-auto flex items-center justify-center">
            <img
              src={streamUrl}
              alt={req.name || req.relPath}
              style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
              className="max-w-full max-h-full object-contain rounded-lg transition-transform duration-150 shadow-lg"
            />
          </div>
        ) : isPdf ? (
          <iframe
            src={streamUrl}
            title={req.name || req.relPath}
            className="w-full h-full rounded-lg border-0 bg-white"
          />
        ) : loading ? (
          <div className="text-xs opacity-70 animate-pulse">Lade Vorschau…</div>
        ) : error ? (
          <div className="text-xs text-rose-400 px-4 text-center">{error}</div>
        ) : payload?.kind === 'text' ? (
          <pre className="w-full h-full overflow-auto text-[12px] leading-relaxed font-mono whitespace-pre-wrap break-words p-3 rounded-xl bg-black/15 dark:bg-black/30">
            {payload.textContent || '(Leere Datei)'}
          </pre>
        ) : payload?.kind === 'image' && payload.dataUrl ? (
          <img
            src={payload.dataUrl}
            alt={payload.name}
            className="max-w-full max-h-full object-contain rounded-lg"
          />
        ) : (
          <div className="text-xs opacity-70 text-center px-4">
            {payload?.error || 'Für diesen Dateityp ist keine direkte Vorschau verfügbar.'}
          </div>
        )}
      </div>
    </div>
  );
};

export class UniversalVorschauDockApp extends MatrixelDockApp {
  public override erzeugeNeueInstanz(neueId: string): MatrixelDockApp {
    return new UniversalVorschauDockApp(neueId, this.initialRequest);
  }
  private readonly initialRequest: UniversalPreviewRequest | null;
  private readonly isDynamicInstance: boolean;

  public constructor(instanceId: string = 'universal-vorschau', initialRequest: UniversalPreviewRequest | null = null) {
    super({
      id: instanceId,
      title: initialRequest?.name || 'Universal-Vorschau',
      icon: '👁️',
      iconId: 'monitor',
      defaultZone: 'center-right',
      minWidthPx: 360,
      minHeightPx: 260,
    });
    this.initialRequest = initialRequest;
    this.isDynamicInstance = instanceId !== 'universal-vorschau';
  }

  public override renderContent(props: OsDockPanelRenderProps): React.ReactNode {
    const wrappedProps: OsDockPanelRenderProps = this.isDynamicInstance
      ? {
          ...props,
          onCloseCompletely: () => {
            props.onCloseCompletely();
            defaultOsDockAppRegistry.unregister(this.id);
          },
        }
      : props;
    return (
      <UniversalVorschauInhalt
        dockProps={wrappedProps}
        initialRequest={this.initialRequest}
        listenToGlobalEvents={!this.isDynamicInstance}
      />
    );
  }
}
