import { spawn } from 'node:child_process';

interface SudoLease {
  buf: Buffer;
  untilMs: number;
}

export class LinuxSudoBroker {
  private readonly leases = new Map<string, SudoLease>();

  private cleanup(): void {
    const now = Date.now();
    for (const [k, v] of this.leases.entries()) {
      if (v.untilMs <= now) {
        v.buf.fill(0);
        this.leases.delete(k);
      }
    }
  }

  public gibStatus(token: string): { entsperrt: boolean; restSekunden: number } {
    this.cleanup();
    const e = token ? this.leases.get(token) : undefined;
    if (!e) return { entsperrt: false, restSekunden: 0 };
    return { entsperrt: true, restSekunden: Math.max(0, Math.round((e.untilMs - Date.now()) / 1000)) };
  }

  public sperreSofort(token: string): void {
    const e = this.leases.get(token);
    if (e) {
      e.buf.fill(0);
      this.leases.delete(token);
    }
  }

  private runSudo(args: string[], pw: Buffer | null, timeoutMs = 30_000): Promise<{ code: number; stdout: string; stderr: string }> {
    return new Promise((resolve) => {
      const flags = pw ? ['-S', '-k', '-p', '', '--', ...args] : ['-n', '--', ...args];
      const child = spawn('/usr/bin/sudo', flags, { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, LC_ALL: 'C' } });
      let stdout = '';
      let stderr = '';
      const t = setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, timeoutMs);
      child.stdout.on('data', (d: Buffer) => { stdout += d.toString('utf8'); });
      child.stderr.on('data', (d: Buffer) => { stderr += d.toString('utf8'); });
      child.on('close', (code) => { clearTimeout(t); resolve({ code: code ?? 1, stdout: stdout.trim(), stderr: stderr.trim() }); });
      child.on('error', (err) => { clearTimeout(t); resolve({ code: 1, stdout: '', stderr: err.message }); });
      if (pw) { child.stdin.write(pw); child.stdin.write('\n'); }
      child.stdin.end();
    });
  }

  public async entsperreMitPasswort(token: string, pwRaw: string, rememberMin = 5) {
    if (!token || !pwRaw) return { ok: false, nachricht: 'Passwort fehlt.', restSekunden: 0 };
    const buf = Buffer.from(pwRaw, 'utf8');
    const probe = await this.runSudo(['/usr/bin/true'], buf, 6000);
    if (probe.code !== 0) {
      buf.fill(0);
      return { ok: false, nachricht: 'Linux-Passwort abgelehnt.', restSekunden: 0 };
    }
    this.sperreSofort(token);
    const min = Math.max(0, Math.min(15, Number(rememberMin) || 0));
    if (min > 0) {
      this.leases.set(token, { buf, untilMs: Date.now() + min * 60_000 });
      return { ok: true, nachricht: `🔓 Root-Freigabe (${min} Min.) aktiv.`, restSekunden: min * 60 };
    }
    buf.fill(0);
    return { ok: true, nachricht: '✓ Bestätigt.', restSekunden: 0 };
  }

  public async fuehreRootBefehlAus(token: string, cmd: string, args: string[], oncePw?: string, timeoutMs = 30_000) {
    this.cleanup();
    const fast = await this.runSudo([cmd, ...args], null, timeoutMs);
    if (fast.code === 0) return { ok: true, needSudo: false, nachricht: fast.stdout || 'OK' };

    const temp = oncePw ? Buffer.from(oncePw, 'utf8') : null;
    const pw = temp || (token && this.leases.has(token) ? this.leases.get(token)!.buf : null);
    if (!pw) return { ok: false, needSudo: true, nachricht: 'Linux-Sudo-Passwort erforderlich.' };

    const res = await this.runSudo([cmd, ...args], pw, timeoutMs);
    if (temp) temp.fill(0);
    if (res.code !== 0) {
      const badPw = /sorry, try again|incorrect password/i.test(res.stderr);
      if (badPw) this.sperreSofort(token);
      return { ok: false, needSudo: badPw, nachricht: badPw ? 'Passwort falsch.' : (res.stderr || 'Befehl fehlgeschlagen.') };
    }
    return { ok: true, needSudo: false, nachricht: res.stdout || 'OK' };
  }
}

export const linuxSudoBroker = new LinuxSudoBroker();
