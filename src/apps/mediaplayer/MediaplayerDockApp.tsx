import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Film,
  Maximize2,
  Minimize2,
  Music2,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MatrixelDockApp, defaultOsDockAppRegistry } from '../../modules/osDock/OsDockAppRegistry';
import type { OsDockPanelRenderProps } from '../../modules/osDock/osDockTypes';
import { defaultFileManagerClient } from '../../modules/fileManager/fileManagerClient';
import { MATRIXEL_FILE_DND_MIME } from '../universalVorschau/UniversalVorschauDockApp';

export const OPEN_MEDIAPLAYER_EVENT = 'matrixel:mediaplayer-open';

export interface MediaTrackItem {
  relPath: string;
  name: string;
  kind: 'video' | 'audio';
}

export interface MediaplayerRequest {
  track: MediaTrackItem;
  playlist: MediaTrackItem[];
}

const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mkv', '.mov', '.m4v', '.ogv']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.ogg', '.flac', '.m4a', '.aac', '.opus']);

export function detectMediaKind(filename: string): 'video' | 'audio' | null {
  const idx = filename.lastIndexOf('.');
  if (idx < 0) return null;
  const ext = filename.slice(idx).toLowerCase();
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  return null;
}

let lastMediaRequest: MediaplayerRequest | null = null;

export function setLastMediaplayerRequest(req: MediaplayerRequest): void {
  lastMediaRequest = req;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_MEDIAPLAYER_EVENT, { detail: req }));
  }
}

const MediaplayerInhalt: React.FC<{
  dockProps: OsDockPanelRenderProps;
  initialRequest?: MediaplayerRequest | null;
  listenToGlobalEvents?: boolean;
}> = ({ dockProps, initialRequest = null, listenToGlobalEvents = false }) => {
  const [playlist, setPlaylist] = useState<MediaTrackItem[]>(
    () => initialRequest?.playlist ?? (listenToGlobalEvents ? lastMediaRequest?.playlist || [] : []),
  );
  const [currentTrack, setCurrentTrack] = useState<MediaTrackItem | null>(
    () => initialRequest?.track ?? (listenToGlobalEvents ? lastMediaRequest?.track || null : null),
  );
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!listenToGlobalEvents) return;
    const onOpen = (ev: Event) => {
      const detail = (ev as CustomEvent<MediaplayerRequest>).detail;
      if (detail?.track) {
        setCurrentTrack(detail.track);
        setPlaylist(detail.playlist?.length ? detail.playlist : [detail.track]);
      }
    };
    window.addEventListener(OPEN_MEDIAPLAYER_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_MEDIAPLAYER_EVENT, onOpen);
  }, [listenToGlobalEvents]);

  useEffect(() => {
    if (!currentTrack) return;
    dockProps.onUpdateMeta({
      title: currentTrack.name,
      badge: currentTrack.kind === 'video' ? '🎬' : '🎵',
    });
  }, [currentTrack, dockProps]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const currentIndex = currentTrack
    ? playlist.findIndex((item) => item.relPath === currentTrack.relPath)
    : -1;

  const stepTrack = useCallback(
    (delta: number) => {
      if (playlist.length <= 1 || currentIndex < 0) return;
      const nextIdx = (currentIndex + delta + playlist.length) % playlist.length;
      setCurrentTrack(playlist[nextIdx]);
    },
    [playlist, currentIndex],
  );

  const toggleMonitorFullscreen = useCallback(async () => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // Vollbild blockiert
    }
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (mediaRef.current) mediaRef.current.muted = next;
      return next;
    });
  }, []);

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
      const parsed = JSON.parse(raw) as {
        relPath?: string;
        name?: string;
        playlist?: MediaTrackItem[];
      };
      if (!parsed?.relPath || !parsed?.name) return;
      const kind = detectMediaKind(parsed.name);
      if (!kind) return;
      const track: MediaTrackItem = { relPath: parsed.relPath, name: parsed.name, kind };
      setCurrentTrack(track);
      setPlaylist(parsed.playlist?.length ? parsed.playlist : [track]);
    } catch {
      // Ungültige Drop-Daten ignorieren
    }
  };

  const streamUrl = currentTrack ? defaultFileManagerClient.getStreamUrl(currentTrack.relPath) : '';

  return (
    <div
      ref={stageRef}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`h-full w-full flex flex-col bg-black/95 text-white overflow-hidden select-none relative transition-all ${
        isDragOver ? 'ring-2 ring-inset ring-[var(--lumina-accent)]' : ''
      }`}
    >
      {isDragOver && (
        <div className="pointer-events-none absolute inset-2 rounded-xl border-2 border-dashed border-[var(--lumina-accent)] bg-[var(--lumina-accent)]/15 z-20 flex items-center justify-center text-xs font-semibold">
          Hier loslassen, um in diesem Player abzuspielen
        </div>
      )}

      {/* Bühne */}
      <div className="flex-1 min-h-0 flex items-center justify-center relative overflow-hidden">
        {!currentTrack ? (
          <div className="text-center text-xs opacity-65 px-6">
            Wähle links im Dateimanager ein Video oder eine Musikdatei – oder ziehe sie direkt hier hinein.
          </div>
        ) : currentTrack.kind === 'video' ? (
          <video
            key={streamUrl}
            ref={(el) => {
              mediaRef.current = el;
            }}
            src={streamUrl}
            controls
            autoPlay
            muted={muted}
            onEnded={() => stepTrack(1)}
            className="w-full h-full object-contain bg-black"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-4 px-6 bg-gradient-to-br from-slate-900 via-black to-slate-950">
            <div className="w-20 h-20 rounded-3xl border border-white/15 bg-white/5 flex items-center justify-center shadow-2xl">
              <Music2 className="w-10 h-10 text-[var(--lumina-accent)]" />
            </div>
            <div className="text-center max-w-full">
              <div className="text-sm font-semibold truncate">{currentTrack.name}</div>
              <div className="text-[11px] opacity-60 font-mono truncate">{currentTrack.relPath}</div>
            </div>
            <audio
              key={streamUrl}
              ref={(el) => {
                mediaRef.current = el;
              }}
              src={streamUrl}
              controls
              autoPlay
              muted={muted}
              onEnded={() => stepTrack(1)}
              className="w-full max-w-md"
            />
          </div>
        )}
      </div>

      {/* Untere Bedienleiste (Playlist + Monitor-Vollbild) */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-t border-white/10 bg-black/80 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          {currentTrack?.kind === 'video' ? (
            <Film className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
          ) : (
            <Music2 className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
          )}
          <span className="text-[11px] truncate opacity-85">
            {currentTrack ? currentTrack.name : 'Bereit'}
          </span>
          {playlist.length > 1 && currentIndex >= 0 && (
            <span className="text-[10px] font-mono opacity-55 shrink-0">
              ({currentIndex + 1}/{playlist.length})
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {playlist.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => stepTrack(-1)}
                title="Vorheriger Titel"
                className="p-1 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => stepTrack(1)}
                title="Nächster Titel"
                className="p-1 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={toggleMute}
            title={muted ? 'Ton einschalten' : 'Stumm schalten'}
            className="p-1 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => void toggleMonitorFullscreen()}
            title={isFullscreen ? 'Kino-Vollbild verlassen (ESC)' : 'Echtes Monitor-Vollbild (Kino)'}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold border border-white/20 hover:border-[var(--lumina-accent)] transition-colors cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            <span>{isFullscreen ? 'Normal' : 'Vollbild'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export class MediaplayerDockApp extends MatrixelDockApp {
  public override erzeugeNeueInstanz(neueId: string): MatrixelDockApp {
    return new MediaplayerDockApp(neueId, null);
  }
  private readonly initialRequest: MediaplayerRequest | null;
  private readonly isDynamicInstance: boolean;

  public constructor(instanceId: string = 'mediaplayer', initialRequest: MediaplayerRequest | null = null) {
    super({
      id: instanceId,
      title: initialRequest?.track.name || 'Mediaplayer',
      badge: initialRequest ? (initialRequest.track.kind === 'video' ? '🎬' : '🎵') : undefined,
      icon: '🎵',
      iconId: 'sparkles',
      defaultZone: 'center-bottom',
      minWidthPx: 380,
      minHeightPx: 260,
    });
    this.initialRequest = initialRequest;
    this.isDynamicInstance = instanceId !== 'mediaplayer';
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
      <MediaplayerInhalt
        dockProps={wrappedProps}
        initialRequest={this.initialRequest}
        listenToGlobalEvents={!this.isDynamicInstance}
      />
    );
  }
}
