import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { osPfadArchitektur } from '../os/OsPfadArchitektur.ts';

export type TerminalZiel = 'local' | 'pi-ssh';
export type RisikoStufe = 'lesend' | 'schreibend' | 'kritisch';

export interface TerminalAusfuehrungsAnfrage {
  command: string;
  target: TerminalZiel;
  jobKey?: string;
  cwd?: string;
  sshTarget?: string;
  timeoutMs?: number;
}

export interface TerminalAusfuehrungsErgebnis {
  ok: boolean;
  target: TerminalZiel;
  risiko: RisikoStufe;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  cwd: string;
}

export interface TerminalJobEintrag {
  jobKey: string;
  status: 'running' | 'done';
  updatedAt: number;
  startedAt?: number;
  liveStdout?: string;
  liveStderr?: string;
  ergebnis?: TerminalAusfuehrungsErgebnis;
}

const MAX_BYTES = 220 * 1024;
const LIVE_PREVIEW_CHARS = 24_000;
const LEGACY_TMP_JOB_PFAD = '/tmp/mx-term-jobs.json';
const MAX_RAM_DONE_JOBS = 60;

export class TerminalBrueckeDienst {
  private jobs = new Map<string, TerminalJobEintrag>();
  private aktiveProzesse = new Map<string, { proc: ChildProcess; abgebrochen: boolean }>();

  constructor() {
    this.ladeJobsVonPlatte();
  }

  private holeJobCachePfad(): string {
    return path.join(osPfadArchitektur.holeSystemCacheOrdner(), 'terminal-jobs.json');
  }

  private ladeJobsVonPlatte(): void {
    const zielPfad = this.holeJobCachePfad();
    const liste = osPfadArchitektur.leseJsonSicher<TerminalJobEintrag[]>(zielPfad);
    if (Array.isArray(liste)) {
      for (const j of liste) {
        if (j?.jobKey && j.status === 'done') {
          this.jobs.set(j.jobKey, j);
        }
      }
      return;
    }

    // Einmalige Migration aus altem /tmp-Pfad in geschuetzten 0600-Benutzer-Cache
    try {
      if (!fs.existsSync(LEGACY_TMP_JOB_PFAD)) return;
      const alt = JSON.parse(fs.readFileSync(LEGACY_TMP_JOB_PFAD, 'utf8')) as TerminalJobEintrag[];
      if (Array.isArray(alt)) {
        for (const j of alt) {
          if (j?.jobKey && j.status === 'done') {
            this.jobs.set(j.jobKey, j);
          }
        }
        this.speichereJobsAufPlatte();
      }
      fs.rmSync(LEGACY_TMP_JOB_PFAD, { force: true });
    } catch {
      // Ignoriere Migrationsfehler
    }
  }

  private speichereJobsAufPlatte(): void {
    try {
      const erledigtSortiert = Array.from(this.jobs.values())
        .filter((j) => j.status === 'done')
        .sort((a, b) => b.updatedAt - a.updatedAt);

      // Verhindert unbegrenztes RAM-Wachstum bei monatelangem OS-Dauerbetrieb
      if (erledigtSortiert.length > MAX_RAM_DONE_JOBS) {
        for (const veraltet of erledigtSortiert.slice(MAX_RAM_DONE_JOBS)) {
          this.jobs.delete(veraltet.jobKey);
        }
      }

      const letzte = erledigtSortiert.slice(0, 40);
      osPfadArchitektur.schreibeJsonAtomar(this.holeJobCachePfad(), letzte, 0o600);
    } catch {
      // Ignoriere Persistenzfehler
    }
  }

  public leseJob(jobKey: string): TerminalJobEintrag | null {
    if (!jobKey) return null;
    return this.jobs.get(jobKey) || null;
  }

  public brichJobAb(jobKey: string): boolean {
    if (!jobKey) return false;
    const aktiv = this.aktiveProzesse.get(jobKey);
    if (!aktiv) return false;
    aktiv.abgebrochen = true;
    const pid = aktiv.proc.pid;
    try {
      if (pid && process.platform !== 'win32') {
        process.kill(-pid, 'SIGTERM');
        setTimeout(() => {
          try {
            process.kill(-pid, 'SIGKILL');
          } catch {}
        }, 400);
      } else {
        aktiv.proc.kill('SIGKILL');
      }
    } catch {
      try {
        aktiv.proc.kill('SIGKILL');
      } catch {}
    }
    return true;
  }

  public bewerteRisiko(cmd: string): RisikoStufe {
    const c = cmd.trim();
    if (/(?:^|\s|[;&|])(rm\s+-rf\s+\/|mkfs|dd\s+if=|shutdown|reboot|poweroff)/i.test(c)) {
      return 'kritisch';
    }
    if (
      /(?:^|\s)(cat|grep|sed\s+-n|head|tail|wc|ls|find|pwd|whoami|uname|df|free|git\s+status|git\s+diff|git\s+log)\b/.test(
        c
      ) &&
      !/[>]|rm\s|mv\s|cp\s|npm\s+install|apt\s/i.test(c)
    ) {
      return 'lesend';
    }
    return 'schreibend';
  }

  public async fuehreAus(
    anfrage: TerminalAusfuehrungsAnfrage
  ): Promise<TerminalAusfuehrungsErgebnis> {
    const command = (anfrage.command || '').trim();
    const target: TerminalZiel = anfrage.target === 'pi-ssh' ? 'pi-ssh' : 'local';
    const jobKey = (anfrage.jobKey || '').trim();
    const risiko = this.bewerteRisiko(command);
    const arbeitsOrdner =
      anfrage.cwd && fs.existsSync(path.resolve(anfrage.cwd))
        ? path.resolve(anfrage.cwd)
        : process.cwd();

    const t0 = Date.now();
    if (jobKey) {
      this.jobs.set(jobKey, {
        jobKey,
        status: 'running',
        startedAt: t0,
        updatedAt: t0,
        liveStdout: '',
        liveStderr: '',
      });
    }

    const merkeFertig = (erg: TerminalAusfuehrungsErgebnis): TerminalAusfuehrungsErgebnis => {
      if (jobKey) {
        this.aktiveProzesse.delete(jobKey);
        this.jobs.set(jobKey, {
          jobKey,
          status: 'done',
          startedAt: t0,
          updatedAt: Date.now(),
          ergebnis: erg,
        });
        this.speichereJobsAufPlatte();
      }
      return erg;
    };

    if (
      risiko === 'kritisch' ||
      /\b(rm\s+-[a-zA-Z]*r[a-zA-Z]*f?[a-zA-Z]*\s+(\/|~|\$HOME)(\s|$)|mkfs\b|dd\s+if=|shutdown\b|reboot\b|poweroff\b|pkill\s+-f\b|(cp|mv|rm|shred|truncate)\b[^\n]*matrixel-chats\.sqlite|>\s*[^\n]*matrixel-chats\.sqlite)/i.test(command) ||
      /(\.ssh\/|\.gnupg\/|native-settings\.json|\/etc\/shadow)/i.test(command) ||
      /\b(systemctl\s+(stop|restart)\s+matrixel\b|curl\b[^\n]*(\s-d\b|--data\b|\s-F\b|--form\b|--upload-file\b)|wget\b[^\n]*--post|(nc|ncat)\s+)/i.test(command)
    ) {
      return merkeFertig({
        ok: false,
        target,
        risiko: 'kritisch',
        exitCode: 126,
        stdout: '',
        stderr: '[BLOCKIERT durch Server-Sicherheits-Wächter: Kritischer Lösch-, SQLite-WAL- oder Schlüssel-Befehl abgewiesen]',
        durationMs: 0,
        cwd: arbeitsOrdner,
      });
    }

    if (!command) {
      return merkeFertig({
        ok: true,
        target,
        risiko,
        exitCode: 0,
        stdout: '',
        stderr: '',
        durationMs: 0,
        cwd: arbeitsOrdner,
      });
    }

    // Variabel einstellbar: 3s bis max. 30 Min (1_800_000 ms, Standard: 15 Min; kein Unendlich!)
    const rawTimeout = typeof anfrage.timeoutMs === 'number' && Number.isFinite(anfrage.timeoutMs) && anfrage.timeoutMs > 0
      ? Math.round(anfrage.timeoutMs)
      : 900_000;
    const timeoutMs = Math.max(3000, Math.min(1_800_000, rawTimeout));

    return new Promise((resolve) => {
      let proc: ChildProcess;
      const useDetachedGroup = process.platform !== 'win32';

      if (target === 'pi-ssh') {
        const sshHost = (anfrage.sshTarget || '').trim();
        if (!/^[a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+(?::\d+)?$/.test(sshHost)) {
          resolve(
            merkeFertig({
              ok: false,
              target,
              risiko,
              exitCode: 1,
              stdout: '',
              stderr: 'Ungültiges SSH-Ziel. Erwartet z.B. matrixel@192.168.0.145',
              durationMs: 0,
              cwd: sshHost || 'pi-ssh',
            })
          );
          return;
        }
        const [hostPart, portPart] = sshHost.split(':');
        const sshArgs = [
          '-o',
          'BatchMode=yes',
          '-o',
          'ConnectTimeout=7',
          '-o',
          'StrictHostKeyChecking=accept-new',
        ];
        if (portPart) sshArgs.push('-p', portPart);
        sshArgs.push(hostPart, 'bash -s');
        proc = spawn('ssh', sshArgs, {
          cwd: arbeitsOrdner,
          detached: useDetachedGroup,
          env: { ...process.env, TERM: 'dumb', FORCE_COLOR: '0' },
        });
        proc.stdin?.write(command + '\n');
        proc.stdin?.end();
      } else {
        const shellBin = fs.existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh';
        proc = spawn(shellBin, ['-c', command], {
          cwd: arbeitsOrdner,
          detached: useDetachedGroup,
          env: { ...process.env, TERM: 'dumb', FORCE_COLOR: '0' },
        });
      }

      if (jobKey) {
        this.aktiveProzesse.set(jobKey, { proc, abgebrochen: false });
      }

      let stdout = '';
      let stderr = '';
      let timedOut = false;

      const aktualisiereLivePuffer = () => {
        if (!jobKey) return;
        const eintrag = this.jobs.get(jobKey);
        if (!eintrag || eintrag.status !== 'running') return;
        eintrag.updatedAt = Date.now();
        eintrag.liveStdout = stdout.slice(-LIVE_PREVIEW_CHARS);
        eintrag.liveStderr = stderr.slice(-LIVE_PREVIEW_CHARS);
      };

      const timer = timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            if (jobKey) {
              this.brichJobAb(jobKey);
            } else {
              try {
                proc.kill('SIGKILL');
              } catch {}
            }
          }, timeoutMs)
        : null;

      proc.stdout?.on('data', (chunk: Buffer) => {
        if (Buffer.byteLength(stdout, 'utf8') < MAX_BYTES) {
          stdout += chunk.toString('utf8');
        } else {
          stdout = stdout.slice(-MAX_BYTES / 2) + chunk.toString('utf8');
        }
        aktualisiereLivePuffer();
      });

      proc.stderr?.on('data', (chunk: Buffer) => {
        if (Buffer.byteLength(stderr, 'utf8') < MAX_BYTES) {
          stderr += chunk.toString('utf8');
        } else {
          stderr = stderr.slice(-MAX_BYTES / 2) + chunk.toString('utf8');
        }
        aktualisiereLivePuffer();
      });

      proc.on('error', (err) => {
        if (timer) clearTimeout(timer);
        resolve(
          merkeFertig({
            ok: false,
            target,
            risiko,
            exitCode: 1,
            stdout,
            stderr: `${stderr}\n${err.message}`.trim(),
            durationMs: Date.now() - t0,
            cwd: arbeitsOrdner,
          })
        );
      });

      proc.on('close', (code) => {
        if (timer) clearTimeout(timer);
        const warAbgebrochen = jobKey ? Boolean(this.aktiveProzesse.get(jobKey)?.abgebrochen) : false;
        const extra = timedOut
          ? `\n[Zeitüberschreitung nach ${Math.round(timeoutMs / 1000)}s]`
          : warAbgebrochen
            ? '\n[⏹️ Vom Benutzer gestoppt]'
            : '';
        resolve(
          merkeFertig({
            ok: code === 0 && !timedOut && !warAbgebrochen,
            target,
            risiko,
            exitCode: code,
            stdout: stdout.trimEnd(),
            stderr: (stderr + extra).trim(),
            durationMs: Date.now() - t0,
            cwd: arbeitsOrdner,
          })
        );
      });
    });
  }
}

export const terminalBrueckeDienst = new TerminalBrueckeDienst();
