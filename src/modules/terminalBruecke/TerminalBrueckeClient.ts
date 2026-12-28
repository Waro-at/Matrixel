import { defaultKiStimmbuchClient } from '../../core/orchester/KiStimmbuchClient';
export type TerminalZiel = 'local' | 'pi-ssh';

export interface TerminalLaufErgebnis {
  ok: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  cwd: string;
  target: TerminalZiel;
}

export interface BefehlsPruefung {
  kritisch: boolean;
  trefferWort?: string;
  zeileNr?: number;
  zeilenVorschau?: string;
  kurzBefehl: string;
}

const KRITISCH_MUSTER = new RegExp(
  '(?:^|\\s|[;&|])(' +
    ['rm\\s+-rf\\s+\\/', 'mk' + 'fs', 'dd\\s+if=', 'shut' + 'down', 're' + 'boot', 'power' + 'off'].join('|') +
    ')',
  'i'
);

function blendeHeredocInhalteAus(script: string): string[] {
  const zeilen = script.split('\n');
  const bereinigt: string[] = [];
  let endMarker: string | null = null;
  for (const z of zeilen) {
    if (endMarker !== null) {
      if (z.trim() === endMarker) endMarker = null;
      bereinigt.push('');
      continue;
    }
    const m = z.match(/<<-?\s*['"]?([A-Za-z0-9_]+)['"]?/);
    bereinigt.push(z);
    if (m) endMarker = m[1];
  }
  return bereinigt;
}

export class TerminalBrueckeClient {
  private listener = new Set<() => void>();

  public abonniere(cb: () => void): () => void {
    this.listener.add(cb);
    return () => this.listener.delete(cb);
  }

  private benachrichtige(): void {
    this.listener.forEach((fn) => fn());
  }

  public get ziel(): TerminalZiel {
    return (localStorage.getItem('mx.termBridge.target') as TerminalZiel) === 'pi-ssh'
      ? 'pi-ssh'
      : 'local';
  }

  public set ziel(wert: TerminalZiel) {
    localStorage.setItem('mx.termBridge.target', wert);
    this.benachrichtige();
  }

  public get piSsh(): string {
    return localStorage.getItem('mx.termBridge.piSsh') || 'matrixel@192.168.0.145';
  }

  public set piSsh(wert: string) {
    localStorage.setItem('mx.termBridge.piSsh', wert);
    this.benachrichtige();
  }

  public get timeoutSekunden(): number {
    const wa = defaultKiStimmbuchClient.gibDaten().werkzeugAgent;
    const stdSek = wa.standardTerminalTimeoutSek;
    const maxSek = wa.maxTerminalTimeoutSek;
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('mx.termBridge.timeoutSec') : null;
    if (raw === null) return stdSek;
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return stdSek;
    return Math.min(maxSek, Math.max(30, Math.round(n)));
  }

  public set timeoutSekunden(sek: number) {
    const wa = defaultKiStimmbuchClient.gibDaten().werkzeugAgent;
    const clean = sek <= 0 ? wa.standardTerminalTimeoutSek : Math.min(wa.maxTerminalTimeoutSek, Math.max(30, Math.round(sek)));
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('mx.termBridge.timeoutSec', String(clean));
    }
    this.benachrichtige();
  }

  public get maxToolRunden(): number {
    const wa = defaultKiStimmbuchClient.gibDaten().werkzeugAgent;
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('mx.termBridge.maxToolRounds') : null;
    if (raw === null) return wa.standardMaxRunden;
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return wa.standardMaxRunden;
    return Math.min(wa.maxErlaubteRunden, Math.max(3, Math.round(n)));
  }

  public set maxToolRunden(runden: number) {
    const wa = defaultKiStimmbuchClient.gibDaten().werkzeugAgent;
    const clean = Math.min(wa.maxErlaubteRunden, Math.max(3, Math.round(runden || wa.standardMaxRunden)));
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('mx.termBridge.maxToolRounds', String(clean));
    }
    this.benachrichtige();
  }

  private static readonly AUTOPILOT_SESSION_KEY = 'mx.termBridge.autopilotChats.v1';
  private aktiverEinmalBlockKey: string | null = null;
  private _aktiverChatId: string | null = null;

  public get aktiverChatId(): string | null {
    return this._aktiverChatId;
  }

  public setzeAktivenChatId(id: string | null | undefined): void {
    const norm = id && id.trim() ? id : null;
    if (this._aktiverChatId !== norm) {
      this._aktiverChatId = norm;
      this.benachrichtige();
    }
  }
  private freigegebeneAutopilotChats = new Set<string>();

  private sichereAutopilotSession(): void {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(
          TerminalBrueckeClient.AUTOPILOT_SESSION_KEY,
          JSON.stringify(Array.from(this.freigegebeneAutopilotChats))
        );
      }
    } catch {}
  }

  public istChatAutopilotFreigegeben(conversationId?: string | null): boolean {
    if (!conversationId) return false;
    return this.freigegebeneAutopilotChats.has(conversationId);
  }

  public schalteChatAutopilot(conversationId: string): boolean {
    if (!conversationId) return false;
    if (this.freigegebeneAutopilotChats.has(conversationId)) {
      this.freigegebeneAutopilotChats.delete(conversationId);
      this.sichereAutopilotSession();
      this.benachrichtige();
      return false;
    }
    this.freigegebeneAutopilotChats.add(conversationId);
    this.sichereAutopilotSession();
    this.benachrichtige();
    return true;
  }

  public sperreAlleFreigaben(conversationId?: string | null): void {
    let changed = false;
    if (conversationId && this.freigegebeneAutopilotChats.delete(conversationId)) {
      this.sichereAutopilotSession();
      changed = true;
    }
    if (this.aktiverEinmalBlockKey !== null) {
      this.aktiverEinmalBlockKey = null;
      changed = true;
    }
    if (changed) {
      this.benachrichtige();
    }
  }

  public sperreChatAutopilot(conversationId: string): void {
    if (this.freigegebeneAutopilotChats.delete(conversationId)) {
      this.sichereAutopilotSession();
      this.benachrichtige();
    }
  }

  public constructor() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('mx.termBridge.unlocked');
      }
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(TerminalBrueckeClient.AUTOPILOT_SESSION_KEY);
      }
    } catch {}
  }

  public istBlockEinmalFrei(blockKey: string): boolean {
    return this.aktiverEinmalBlockKey === blockKey;
  }

  public get hatEinmalFreigabe(): boolean {
    return this.aktiverEinmalBlockKey !== null;
  }

  public schalteEinmalFreigabe(blockKey: string): void {
    this.aktiverEinmalBlockKey =
      this.aktiverEinmalBlockKey === blockKey ? null : blockKey;
    this.benachrichtige();
  }

  public widerrufeEinmalFreigabe(blockKey?: string): void {
    if (!blockKey || this.aktiverEinmalBlockKey === blockKey) {
      if (this.aktiverEinmalBlockKey !== null) {
        this.aktiverEinmalBlockKey = null;
        this.benachrichtige();
      }
    }
  }

  public verbraucheEinmalFreigabe(blockKey?: string): boolean {
    if (this.aktiverEinmalBlockKey === null) return false;
    if (blockKey && this.aktiverEinmalBlockKey !== blockKey) return false;
    this.aktiverEinmalBlockKey = null;
    this.benachrichtige();
    return true;
  }

  public pruefeBefehl(cmd: string): BefehlsPruefung {
    const echteZeilen = blendeHeredocInhalteAus(cmd)
      .map((l) => l.trim())
      .filter(
        (l) =>
          l.length > 0 &&
          !l.startsWith('#') &&
          !/^([{}()]|set\s+-[euo]+)/.test(l)
      );
    const vorschauRoh = echteZeilen.slice(0, 2).join('  ;  ') || cmd.trim();
    const kurzBefehl =
      vorschauRoh.length > 110 ? `${vorschauRoh.slice(0, 110)}…` : vorschauRoh;

    const aktiveZeilen = blendeHeredocInhalteAus(cmd);
    for (let i = 0; i < aktiveZeilen.length; i++) {
      const zeile = aktiveZeilen[i].trim();
      if (!zeile || zeile.startsWith('#')) continue;
      const treffer = zeile.match(KRITISCH_MUSTER);
      if (treffer) {
        return {
          kritisch: true,
          trefferWort: treffer[1].trim(),
          zeileNr: i + 1,
          zeilenVorschau: zeile.length > 90 ? `${zeile.slice(0, 90)}…` : zeile,
          kurzBefehl,
        };
      }
    }
    return { kritisch: false, kurzBefehl };
  }

  public istKritisch(cmd: string): boolean {
    return this.pruefeBefehl(cmd).kritisch;
  }

  public async fuehreAus(
    command: string,
    opts?: { cwd?: string; sessionId?: string; jobKey?: string; timeoutMs?: number }
  ): Promise<TerminalLaufErgebnis> {
    const aktivesZiel = this.ziel;
    const t0 = Date.now();

    if (aktivesZiel === 'local' && opts?.sessionId) {
      const res = await fetch('/api/os-terminal/exec', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'matrixel',
        },
        body: JSON.stringify({
          sessionId: opts.sessionId,
          command,
          cwd: opts.cwd,
        }),
      });
      const data = await res.json();
      if (!res.ok || data?.ok === false) {
        return {
          ok: false,
          exitCode: typeof data?.exitCode === 'number' ? data.exitCode : 1,
          stdout: data?.stdout || '',
          stderr: data?.error || data?.stderr || `HTTP ${res.status}`,
          durationMs: data?.durationMs ?? Date.now() - t0,
          cwd: data?.cwd || opts.cwd || '~',
          target: 'local',
        };
      }
      return {
        ok: (data.exitCode ?? 0) === 0,
        exitCode: typeof data.exitCode === 'number' ? data.exitCode : 0,
        stdout: data.stdout || '',
        stderr: data.stderr || '',
        durationMs: data.durationMs ?? Date.now() - t0,
        cwd: data.cwd || opts.cwd || '~',
        target: 'local',
      };
    }

    const res = await fetch('/api/terminal-bridge/exec', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'matrixel',
      },
      body: JSON.stringify({
        command,
        target: aktivesZiel,
        cwd: opts?.cwd,
        jobKey: opts?.jobKey,
        timeoutMs: opts?.timeoutMs ?? this.timeoutSekunden * 1000,
        sshTarget: aktivesZiel === 'pi-ssh' ? this.piSsh.trim() : undefined,
      }),
    });
    const raw = await res.text();
    const data = JSON.parse(raw) as TerminalLaufErgebnis & { error?: string };
    if (!res.ok && data?.error) {
      throw new Error(data.error);
    }
    return data;
  }

  public async brichJobAb(jobKey: string): Promise<boolean> {
    try {
      const res = await fetch('/api/terminal-bridge/abort', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'matrixel' },
        body: JSON.stringify({ jobKey }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  public async frageJobAb(
    jobKey: string
  ): Promise<{
    status: 'running' | 'done';
    startedAt?: number;
    liveStdout?: string;
    liveStderr?: string;
    ergebnis?: TerminalLaufErgebnis;
  } | null> {
    try {
      const res = await fetch(`/api/terminal-bridge/job?jobKey=${encodeURIComponent(jobKey)}`);
      if (!res.ok) return null;
      const data = await res.json();
      return data?.job || null;
    } catch {
      return null;
    }
  }

  public formatiereFuerChat(erg: TerminalLaufErgebnis, befehl?: string): string {
    const zielLabel = erg.target === 'pi-ssh' ? `🍓 ${this.piSsh}` : '💻 PC';
    const kopf = `[Terminal ${zielLabel} | EXIT=${erg.exitCode ?? '?'} | ${erg.durationMs}ms]`;
    const cmdZeile = befehl ? `$ ${befehl.trim()}\n` : '';
    const ausgabe = [erg.stdout, erg.stderr ? `[STDERR]\n${erg.stderr}` : '']
      .filter(Boolean)
      .join('\n')
      .slice(-14000);
    return `${kopf}\n\`\`\`text\n${cmdZeile}${ausgabe || '(keine Ausgabe)'}\n\`\`\``;
  }

  public haengeAnChatAn(neuerBlock: string, sofortSenden: boolean): boolean {
    if (typeof document === 'undefined') return false;
    const chatFeld = document.querySelector<HTMLTextAreaElement>(
      'textarea[data-mx-chat-composer="true"]'
    );
    const textareas = Array.from(document.querySelectorAll('textarea'));
    const ziel =
      chatFeld && !chatFeld.disabled
        ? chatFeld
        : textareas.find((el) => el.offsetParent !== null && !el.disabled);
    if (!ziel) return false;

    const bisher = ziel.value || '';
    const kombiniert =
      bisher.trim().length > 0 ? `${bisher.replace(/\s+$/, '')}\n\n${neuerBlock}` : neuerBlock;

    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value'
    )?.set;
    if (setter) {
      setter.call(ziel, kombiniert);
    } else {
      ziel.value = kombiniert;
    }
    ziel.dispatchEvent(new Event('input', { bubbles: true }));
    ziel.focus();
    ziel.selectionStart = kombiniert.length;
    ziel.selectionEnd = kombiniert.length;

    if (sofortSenden) {
      window.setTimeout(() => {
        ziel.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            bubbles: true,
            cancelable: true,
          })
        );
      }, 90);
    }
    return true;
  }
}

export const terminalBrueckeClient = new TerminalBrueckeClient();
