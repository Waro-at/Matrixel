import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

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
  ergebnis?: TerminalAusfuehrungsErgebnis;
}

const MAX_BYTES = 180 * 1024;
const JOB_CACHE_PFAD = '/tmp/mx-term-jobs.json';

export class TerminalBrueckeDienst {
  private jobs = new Map<string, TerminalJobEintrag>();

  constructor() {
    this.ladeJobsVonPlatte();
  }

  private ladeJobsVonPlatte(): void {
    try {
      if (!fs.existsSync(JOB_CACHE_PFAD)) return;
      const liste = JSON.parse(fs.readFileSync(JOB_CACHE_PFAD, 'utf8')) as TerminalJobEintrag[];
      for (const j of liste) {
        if (j?.jobKey) this.jobs.set(j.jobKey, j);
      }
    } catch {}
  }

  private speichereJobsAufPlatte(): void {
    try {
      const letzte = Array.from(this.jobs.values())
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 40);
      fs.writeFileSync(JOB_CACHE_PFAD, JSON.stringify(letzte));
    } catch {}
  }

  public leseJob(jobKey: string): TerminalJobEintrag | null {
    if (!jobKey) return null;
    return this.jobs.get(jobKey) || null;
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

    if (jobKey) {
      this.jobs.set(jobKey, { jobKey, status: 'running', updatedAt: Date.now() });
      this.speichereJobsAufPlatte();
    }

    const merkeFertig = (erg: TerminalAusfuehrungsErgebnis): TerminalAusfuehrungsErgebnis => {
      if (jobKey) {
        this.jobs.set(jobKey, {
          jobKey,
          status: 'done',
          updatedAt: Date.now(),
          ergebnis: erg,
        });
        this.speichereJobsAufPlatte();
      }
      return erg;
    };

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

    const timeoutMs = Math.max(3000, Math.min(240_000, Number(anfrage.timeoutMs) || 90_000));
    const t0 = Date.now();

    return new Promise((resolve) => {
      let proc;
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
              stderr: 'Ungültiges SSH-Ziel. Erwartet z.B. pi@192.168.0.145',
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
          env: { ...process.env, TERM: 'dumb', FORCE_COLOR: '0' },
        });
        proc.stdin.write(command + '\n');
        proc.stdin.end();
      } else {
        const shellBin = fs.existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh';
        proc = spawn(shellBin, ['-c', command], {
          cwd: arbeitsOrdner,
          env: { ...process.env, TERM: 'dumb', FORCE_COLOR: '0' },
        });
      }

      let stdout = '';
      let stderr = '';
      let timedOut = false;

      const timer = setTimeout(() => {
        timedOut = true;
        try {
          proc.kill('SIGTERM');
        } catch {}
      }, timeoutMs);

      proc.stdout.on('data', (chunk: Buffer) => {
        if (Buffer.byteLength(stdout, 'utf8') < MAX_BYTES) {
          stdout += chunk.toString('utf8');
        }
      });

      proc.stderr.on('data', (chunk: Buffer) => {
        if (Buffer.byteLength(stderr, 'utf8') < MAX_BYTES) {
          stderr += chunk.toString('utf8');
        }
      });

      proc.on('error', (err) => {
        clearTimeout(timer);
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
        clearTimeout(timer);
        const extra = timedOut ? `\n[Zeitüberschreitung nach ${Math.round(timeoutMs / 1000)}s]` : '';
        resolve(
          merkeFertig({
            ok: code === 0 && !timedOut,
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
