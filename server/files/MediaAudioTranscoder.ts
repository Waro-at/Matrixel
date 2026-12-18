import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { osPfadArchitektur } from '../os/OsPfadArchitektur.ts';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface StreamableFileResult {
  filePath: string;
  mimeOverride?: string;
}

/**
 * Erkennt Video-Container/Audio-Codecs, die Chromium nicht nativ decodiert
 * (z. B. Dolby AC-3, E-AC-3, DTS, MKV) und remuxt sie verlustfrei (-c:v copy)
 * mit AAC-Tonspur in einen flotten Cache für vollwertiges HTTP-Range-Seeking.
 */
export class MediaAudioTranscoder {
  private static readonly VIDEO_EXTS = new Set(['.mp4', '.mkv', '.mov', '.m4v', '.avi']);
  private static readonly CONTAINER_NEEDS_REMUX = new Set(['.mkv', '.avi']);
  private static readonly UNSUPPORTED_AUDIO = new Set([
    'ac3',
    'eac3',
    'dts',
    'dca',
    'truehd',
    'mlp',
    'pcm_s16le',
    'pcm_s24le',
  ]);

  private readonly cacheDir: string;
  private readonly probeCache = new Map<string, boolean>();
  private readonly inFlight = new Map<string, Promise<string | null>>();

  public constructor(cacheDir: string = osPfadArchitektur.holeMedienTranscodeCacheOrdner()) {
    this.cacheDir = cacheDir;
  }

  public holeCacheOrdner(): string {
    return this.cacheDir;
  }

  public async resolveStreamableFile(
    absPath: string,
    stat: fs.Stats,
  ): Promise<StreamableFileResult> {
    const ext = path.extname(absPath).toLowerCase();
    if (!MediaAudioTranscoder.VIDEO_EXTS.has(ext)) {
      return { filePath: absPath };
    }

    const cacheKey = `${absPath}:${stat.mtimeMs}:${stat.size}`;
    const needsTranscode = await this.checkNeedsTranscode(absPath, ext, cacheKey);
    if (!needsTranscode) {
      return { filePath: absPath };
    }

    const hash = crypto.createHash('sha1').update(cacheKey).digest('hex');
    const targetFile = path.join(this.cacheDir, `${hash}.mp4`);

    if (fs.existsSync(targetFile) && fs.statSync(targetFile).size > 0) {
      try {
        const jetzt = new Date();
        fs.utimesSync(targetFile, jetzt, jetzt);
      } catch {
        // Ignoriere Dateisystem-Zeitstempelfehler auf ReadOnly-Mounts
      }
      return { filePath: targetFile, mimeOverride: 'video/mp4' };
    }

    const produced = await this.runTranscodeDeduped(absPath, targetFile);
    if (produced && fs.existsSync(produced)) {
      return { filePath: produced, mimeOverride: 'video/mp4' };
    }
    return { filePath: absPath };
  }

  private async checkNeedsTranscode(
    absPath: string,
    ext: string,
    cacheKey: string,
  ): Promise<boolean> {
    if (MediaAudioTranscoder.CONTAINER_NEEDS_REMUX.has(ext)) {
      return true;
    }
    const cached = this.probeCache.get(cacheKey);
    if (cached !== undefined) return cached;
    if (this.probeCache.size >= 2000) {
      const aeltesterKey = this.probeCache.keys().next().value;
      if (aeltesterKey) this.probeCache.delete(aeltesterKey);
    }

    try {
      const { stdout } = await execFileAsync(
        'ffprobe',
        [
          '-v',
          'error',
          '-select_streams',
          'a',
          '-show_entries',
          'stream=codec_name',
          '-of',
          'default=noprint_wrappers=1:nokey=1',
          absPath,
        ],
        { timeout: 5000 },
      );
      const codecs = stdout
        .split(/\r?\n/)
        .map((line: string) => line.trim().toLowerCase())
        .filter(Boolean);
      const unsupported = codecs.some((c: string) => MediaAudioTranscoder.UNSUPPORTED_AUDIO.has(c));
      this.probeCache.set(cacheKey, unsupported);
      return unsupported;
    } catch {
      // ffprobe nicht verfügbar oder Fehler -> unverändert durchreichen
      return false;
    }
  }

  private runTranscodeDeduped(absPath: string, targetFile: string): Promise<string | null> {
    const existing = this.inFlight.get(targetFile);
    if (existing) return existing;

    const job = this.transcodeAudioToAac(absPath, targetFile).finally(() => {
      this.inFlight.delete(targetFile);
    });
    this.inFlight.set(targetFile, job);
    return job;
  }

  private async transcodeAudioToAac(absPath: string, targetFile: string): Promise<string | null> {
    const tmpFile = `${targetFile}.tmp.${process.pid}.mp4`;
    try {
      fs.mkdirSync(this.cacheDir, { recursive: true, mode: 0o700 });
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          absPath,
          '-map',
          '0:v:0?',
          '-map',
          '0:a:0?',
          '-c:v',
          'copy',
          '-c:a',
          'aac',
          '-b:a',
          '192k',
          '-ac',
          '2',
          '-movflags',
          '+faststart',
          tmpFile,
        ],
        { timeout: 120000 },
      );
      fs.renameSync(tmpFile, targetFile);
      return targetFile;
    } catch {
      try {
        fs.rmSync(tmpFile, { force: true });
      } catch {
        // Ignoriere fehlende Temp-Datei
      }
      return null;
    }
  }
}

export const defaultMediaAudioTranscoder = new MediaAudioTranscoder();
