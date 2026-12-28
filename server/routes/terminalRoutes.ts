import { spawn, type ChildProcess } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { isSameOriginOrLocalKeyRequest } from '../envAndAuth.ts';
import { getConfiguredMatrixelHomeDir } from './workspaceFolderRoutes.ts';

interface TerminalSessionEntry {
  cwd: string;
  updatedAt: number;
  runningProc?: ChildProcess;
}

const terminalSessions = new Map<string, TerminalSessionEntry>();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_SESSIONS = 32;
const MAX_OUTPUT_BYTES = 256 * 1024;
const CWD_MARKER = '__MX_CWD__:';

function cleanupStaleSessions(): void {
  const now = Date.now();
  for (const [key, entry] of terminalSessions.entries()) {
    if (!entry.runningProc && now - entry.updatedAt > SESSION_TTL_MS) {
      terminalSessions.delete(key);
    }
  }
  if (terminalSessions.size > MAX_SESSIONS) {
    const oldest = Array.from(terminalSessions.entries())
      .filter(([, v]) => !v.runningProc)
      .sort((a, b) => a[1].updatedAt - b[1].updatedAt);
    for (const [k] of oldest.slice(0, terminalSessions.size - MAX_SESSIONS)) {
      terminalSessions.delete(k);
    }
  }
}

function getOrCreateSession(rawSessionId?: unknown): TerminalSessionEntry {
  cleanupStaleSessions();
  const sid =
    typeof rawSessionId === 'string' && rawSessionId.trim()
      ? rawSessionId.trim().slice(0, 80)
      : 'default';
  let entry = terminalSessions.get(sid);
  if (!entry) {
    entry = { cwd: getConfiguredMatrixelHomeDir(), updatedAt: Date.now() };
    terminalSessions.set(sid, entry);
  } else {
    entry.updatedAt = Date.now();
  }
  return entry;
}

function isPrivateOrLocalClientIp(req: Request): boolean {
  const roleHdr = String(req.header('x-matrixel-user-role') || '').trim().toLowerCase();
  if (roleHdr === 'kind' || roleHdr === 'child' || roleHdr === 'gast' || roleHdr === 'guest') return false;
  if (process.env.MATRIXEL_ALLOW_REMOTE_TERMINAL === 'true') return true;
  const rawIp = (req.socket.remoteAddress || '').trim();
  if (!rawIp) return false;

  const ip = rawIp.startsWith('::ffff:') ? rawIp.slice(7) : rawIp;
  if (ip === '::1' || ip === 'localhost' || ip.startsWith('127.')) return true;
  if (ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('100.')) return true;
  if (ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) return true;

  const m172 = /^172\.(\d{1,3})\./.exec(ip);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function assertTerminalAuthorized(req: Request, res: Response): boolean {
  if (!isSameOriginOrLocalKeyRequest(req)) {
    res.status(403).json({
      ok: false,
      error: 'Terminal-Zugriff verweigert (ungültige Herkunft oder fehlender Sicherheits-Header).',
    });
    return false;
  }
  if (!isPrivateOrLocalClientIp(req)) {
    res.status(403).json({
      ok: false,
      error:
        'Terminal-Zugriff ist aus Sicherheitsgründen nur lokal, im Heimnetz (LAN) oder über Tailscale erlaubt.',
    });
    return false;
  }
  return true;
}

function readCpuTempC(): number | null {
  try {
    const thermalPath = '/sys/class/thermal/thermal_zone0/temp';
    if (!fs.existsSync(thermalPath)) return null;
    const raw = fs.readFileSync(thermalPath, 'utf8').trim();
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0) return null;
    const celsius = num > 200 ? num / 1000 : num;
    return Math.round(celsius * 10) / 10;
  } catch {
    return null;
  }
}

export function registerTerminalRoutes(app: Express): void {
  app.get('/api/os-terminal/info', (req: Request, res: Response) => {
    if (!assertTerminalAuthorized(req, res)) return;
    const session = getOrCreateSession(req.query.sessionId);
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const memTotalGb = Math.round((totalMem / 1024 ** 3) * 10) / 10;
    const memUsedGb = Math.round(((totalMem - freeMem) / 1024 ** 3) * 10) / 10;
    let username = 'user';
    try {
      username = os.userInfo().username;
    } catch {
      username = process.env.USER || 'user';
    }

    res.json({
      ok: true,
      hostname: os.hostname(),
      user: username,
      platform: os.platform(),
      arch: os.arch(),
      cwd: session.cwd,
      cpuTempC: readCpuTempC(),
      memUsedGb,
      memTotalGb,
      uptimeMin: Math.floor(os.uptime() / 60),
    });
  });

  app.post('/api/os-terminal/exec', (req: Request, res: Response) => {
    if (!assertTerminalAuthorized(req, res)) return;

    const body = (req.body || {}) as {
      sessionId?: string;
      command?: string;
      cwd?: string;
      timeoutMs?: number;
    };
    const session = getOrCreateSession(body.sessionId);

    if (typeof body.cwd === 'string' && body.cwd.trim()) {
      const candidate = path.resolve(body.cwd.trim());
      if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
        session.cwd = candidate;
      }
    }
    if (!fs.existsSync(session.cwd)) {
      session.cwd = os.homedir();
    }

    const command = typeof body.command === 'string' ? body.command.trim() : '';
    if (!command) {
      res.json({ ok: true, stdout: '', stderr: '', exitCode: 0, cwd: session.cwd, durationMs: 0 });
      return;
    }

    if (session.runningProc && !session.runningProc.killed) {
      try {
        session.runningProc.kill('SIGTERM');
      } catch {
        // ignore
      }
    }

    const timeoutMs =
      typeof body.timeoutMs === 'number' && Number.isFinite(body.timeoutMs)
        ? Math.max(2000, Math.min(180_000, Math.round(body.timeoutMs)))
        : 45_000;

    const shellBin = fs.existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh';
    const shellArgs =
      shellBin === '/bin/bash'
        ? ['-lc', `${command}\n__MX_EXIT__=$?\nprintf "\\n${CWD_MARKER}%s\\n" "$PWD"\nexit $__MX_EXIT__`]
        : ['-c', `${command}\n__MX_EXIT__=$?\nprintf "\\n${CWD_MARKER}%s\\n" "$PWD"\nexit $__MX_EXIT__`];

    const startedAt = Date.now();
    const proc = spawn(shellBin, shellArgs, {
      cwd: session.cwd,
      env: { ...process.env, TERM: 'dumb', FORCE_COLOR: '0' },
    });
    session.runningProc = proc;

    let stdoutBuf = '';
    let stderrBuf = '';
    let truncatedOut = false;
    let truncatedErr = false;
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        proc.kill('SIGTERM');
        setTimeout(() => {
          if (!proc.killed) proc.kill('SIGKILL');
        }, 800);
      } catch {
        // ignore
      }
    }, timeoutMs);

    proc.stdout.on('data', (chunk: Buffer) => {
      if (Buffer.byteLength(stdoutBuf, 'utf8') >= MAX_OUTPUT_BYTES) {
        truncatedOut = true;
        return;
      }
      stdoutBuf += chunk.toString('utf8');
    });

    proc.stderr.on('data', (chunk: Buffer) => {
      if (Buffer.byteLength(stderrBuf, 'utf8') >= MAX_OUTPUT_BYTES) {
        truncatedErr = true;
        return;
      }
      stderrBuf += chunk.toString('utf8');
    });

    let finished = false;
    const finalize = (exitCode: number | null, errMessage?: string) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (session.runningProc === proc) {
        session.runningProc = undefined;
      }

      let cleanStdout = stdoutBuf;
      const markerIdx = cleanStdout.lastIndexOf(CWD_MARKER);
      if (markerIdx !== -1) {
        const after = cleanStdout.slice(markerIdx + CWD_MARKER.length);
        const nlIdx = after.indexOf('\n');
        const detectedCwd = (nlIdx !== -1 ? after.slice(0, nlIdx) : after).trim();
        if (detectedCwd && fs.existsSync(detectedCwd)) {
          session.cwd = detectedCwd;
        }
        const before = cleanStdout.slice(0, markerIdx).replace(/\n$/, '');
        const rest = nlIdx !== -1 ? after.slice(nlIdx + 1) : '';
        cleanStdout = before + (rest ? `\n${rest}` : '');
      }

      if (truncatedOut) cleanStdout += '\n… [Ausgabe gekürzt – 256 KB Limit]';
      let cleanStderr = stderrBuf;
      if (truncatedErr) cleanStderr += '\n… [Fehlerausgabe gekürzt – 256 KB Limit]';
      if (timedOut) cleanStderr += `\n[Zeitlimit von ${Math.round(timeoutMs / 1000)}s überschritten]`;
      if (errMessage) cleanStderr += (cleanStderr ? '\n' : '') + errMessage;

      res.json({
        ok: true,
        stdout: cleanStdout,
        stderr: cleanStderr,
        exitCode: typeof exitCode === 'number' ? exitCode : timedOut ? 124 : 1,
        cwd: session.cwd,
        durationMs: Date.now() - startedAt,
      });
    };

    proc.on('error', (err) => finalize(1, err.message));
    proc.on('close', (code) => finalize(code));
  });

  app.post('/api/os-terminal/kill', (req: Request, res: Response) => {
    if (!assertTerminalAuthorized(req, res)) return;
    const body = (req.body || {}) as { sessionId?: string };
    const session = getOrCreateSession(body.sessionId);
    const proc = session.runningProc;
    if (!proc || proc.killed) {
      res.json({ ok: true, killed: false });
      return;
    }
    try {
      proc.kill('SIGTERM');
      setTimeout(() => {
        try {
          if (!proc.killed) proc.kill('SIGKILL');
        } catch {
          // ignore
        }
      }, 800);
      res.json({ ok: true, killed: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });
}