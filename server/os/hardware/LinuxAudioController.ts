import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type AudioBackendTyp = 'wpctl' | 'pactl' | 'amixer' | 'none';

export interface AudioAusgabeZiel {
  id: string;
  name: string;
  aktiv: boolean;
}

export interface LinuxAudioStatus {
  verfuegbar: boolean;
  backend: AudioBackendTyp;
  lautstaerkeProzent: number;
  stumm: boolean;
  mikroStumm: boolean;
  ausgabeGeraet: string;
  ausgabeZiele: AudioAusgabeZiel[];
}

export class LinuxAudioController {
  private erkanntesBackend: AudioBackendTyp | null = null;

  private existiertBefehl(pfad: string): boolean {
    try {
      return fs.existsSync(pfad);
    } catch {
      return false;
    }
  }

  private ermittleBackend(): AudioBackendTyp {
    if (this.erkanntesBackend) return this.erkanntesBackend;
    if (this.existiertBefehl('/usr/bin/wpctl')) {
      this.erkanntesBackend = 'wpctl';
    } else if (this.existiertBefehl('/usr/bin/pactl')) {
      this.erkanntesBackend = 'pactl';
    } else if (this.existiertBefehl('/usr/bin/amixer')) {
      this.erkanntesBackend = 'amixer';
    } else {
      this.erkanntesBackend = 'none';
    }
    return this.erkanntesBackend;
  }

  private baueAudioUmgebung(): NodeJS.ProcessEnv {
    const uid = typeof process.getuid === 'function' ? process.getuid() : 1000;
    return {
      ...process.env,
      XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR || `/run/user/${uid}`,
    };
  }

  private parseWpctlSinks(statusText: string): AudioAusgabeZiel[] {
    const zeilen = statusText.split('\n');
    const ziele: AudioAusgabeZiel[] = [];
    let inAudio = false;
    let inSinks = false;

    for (const roh of zeilen) {
      if (/^Audio\b/i.test(roh.trim())) {
        inAudio = true;
        continue;
      }
      if (inAudio && /^[A-Z]/.test(roh.trim()) && !/^Audio\b/i.test(roh.trim())) {
        break;
      }
      if (!inAudio) continue;

      if (/Sinks:/i.test(roh)) {
        inSinks = true;
        continue;
      }
      if (inSinks && /(Sources:|Filters:|Streams:|Settings:)/i.test(roh)) {
        break;
      }
      if (!inSinks) continue;

      const m = roh.match(/^[^0-9*]*(\*?)\s*(\d+)\.\s+(.+?)(\s*\[vol:.*)?$/);
      if (m) {
        ziele.push({
          aktiv: m[1] === '*',
          id: m[2],
          name: m[3].trim(),
        });
      }
    }
    return ziele;
  }

  public async leseStatus(): Promise<LinuxAudioStatus> {
    const backend = this.ermittleBackend();
    if (backend === 'none') {
      return {
        verfuegbar: false,
        backend: 'none',
        lautstaerkeProzent: 0,
        stumm: false,
        mikroStumm: false,
        ausgabeGeraet: 'Kein Audio-Mixer',
        ausgabeZiele: [],
      };
    }

    try {
      const env = this.baueAudioUmgebung();
      if (backend === 'wpctl') {
        const [volOut, micOut, inspectOut, statusOut] = await Promise.all([
          execFileAsync('wpctl', ['get-volume', '@DEFAULT_AUDIO_SINK@'], { timeout: 2000, env }),
          execFileAsync('wpctl', ['get-volume', '@DEFAULT_AUDIO_SOURCE@'], { timeout: 2000, env }).catch(() => ({ stdout: '' })),
          execFileAsync('wpctl', ['inspect', '@DEFAULT_AUDIO_SINK@'], { timeout: 2000, env }).catch(() => ({ stdout: '' })),
          execFileAsync('wpctl', ['status'], { timeout: 2000, env }).catch(() => ({ stdout: '' })),
        ]);

        const match = volOut.stdout.match(/Volume:\s*([0-9.]+)/i);
        const faktor = match ? parseFloat(match[1]) : 0;
        const stumm = volOut.stdout.includes('[MUTED]');
        const mikroStumm = micOut.stdout.includes('[MUTED]');
        const descMatch = inspectOut.stdout.match(/node\.description\s*=\s*"([^"]+)"/);
        const ziele = this.parseWpctlSinks(statusOut.stdout);
        const aktivesZiel = ziele.find((z) => z.aktiv);

        return {
          verfuegbar: true,
          backend: 'wpctl',
          lautstaerkeProzent: Math.max(0, Math.min(100, Math.round(faktor * 100))),
          stumm,
          mikroStumm,
          ausgabeGeraet: descMatch?.[1] || aktivesZiel?.name || 'PipeWire Standard-Ausgang',
          ausgabeZiele: ziele,
        };
      }

      if (backend === 'pactl') {
        const [volOut, muteOut, defOut, listOut] = await Promise.all([
          execFileAsync('pactl', ['get-sink-volume', '@DEFAULT_SINK@'], { timeout: 2000, env }),
          execFileAsync('pactl', ['get-sink-mute', '@DEFAULT_SINK@'], { timeout: 2000, env }),
          execFileAsync('pactl', ['get-default-sink'], { timeout: 2000, env }).catch(() => ({ stdout: '' })),
          execFileAsync('pactl', ['list', 'short', 'sinks'], { timeout: 2000, env }).catch(() => ({ stdout: '' })),
        ]);
        const defName = defOut.stdout.trim();
        const ziele: AudioAusgabeZiel[] = listOut.stdout
          .split('\n')
          .map((l) => l.trim().split(/\s+/))
          .filter((parts) => parts.length >= 2)
          .map((parts) => ({
            id: parts[1],
            name: parts[1],
            aktiv: parts[1] === defName,
          }));
        const pctMatch = volOut.stdout.match(/(\d+)%/);
        const stumm = /yes|ja/i.test(muteOut.stdout);
        return {
          verfuegbar: true,
          backend: 'pactl',
          lautstaerkeProzent: pctMatch ? Math.min(100, Number(pctMatch[1])) : 50,
          stumm,
          mikroStumm: false,
          ausgabeGeraet: defName || 'PulseAudio Ausgang',
          ausgabeZiele: ziele,
        };
      }

      const amix = await execFileAsync('amixer', ['get', 'Master'], { timeout: 2000 });
      const pctMatch = amix.stdout.match(/\[(\d+)%\]/);
      const stumm = amix.stdout.includes('[off]');
      return {
        verfuegbar: true,
        backend: 'amixer',
        lautstaerkeProzent: pctMatch ? Math.min(100, Number(pctMatch[1])) : 50,
        stumm,
        mikroStumm: false,
        ausgabeGeraet: 'ALSA Master',
        ausgabeZiele: [],
      };
    } catch {
      return {
        verfuegbar: false,
        backend,
        lautstaerkeProzent: 0,
        stumm: false,
        mikroStumm: false,
        ausgabeGeraet: 'Audio-Dienst inaktiv',
        ausgabeZiele: [],
      };
    }
  }

  public async setzeAusgabeZiel(zielId: string): Promise<LinuxAudioStatus> {
    const clean = String(zielId || '').trim();
    if (!clean || !/^[a-zA-Z0-9_.:-]+$/.test(clean)) return this.leseStatus();
    const backend = this.ermittleBackend();
    const env = this.baueAudioUmgebung();
    try {
      if (backend === 'wpctl' && /^\d+$/.test(clean)) {
        await execFileAsync('wpctl', ['set-default', clean], { timeout: 2000, env });
      } else if (backend === 'pactl') {
        await execFileAsync('pactl', ['set-default-sink', clean], { timeout: 2000, env });
      }
    } catch {
      // Ignoriere
    }
    return this.leseStatus();
  }

  public async setzeLautstaerke(prozent: number): Promise<LinuxAudioStatus> {
    const sicher = Math.max(0, Math.min(100, Math.round(Number(prozent) || 0)));
    const backend = this.ermittleBackend();
    const env = this.baueAudioUmgebung();
    try {
      if (backend === 'wpctl') {
        await execFileAsync('wpctl', ['set-volume', '@DEFAULT_AUDIO_SINK@', `${sicher}%`], { timeout: 2000, env });
      } else if (backend === 'pactl') {
        await execFileAsync('pactl', ['set-sink-volume', '@DEFAULT_SINK@', `${sicher}%`], { timeout: 2000, env });
      } else if (backend === 'amixer') {
        await execFileAsync('amixer', ['set', 'Master', `${sicher}%`], { timeout: 2000 });
      }
    } catch {
      // Ignoriere
    }
    return this.leseStatus();
  }

  public async setzeStumm(modus: boolean | 'toggle'): Promise<LinuxAudioStatus> {
    const backend = this.ermittleBackend();
    const env = this.baueAudioUmgebung();
    const arg = modus === 'toggle' ? 'toggle' : modus ? '1' : '0';
    try {
      if (backend === 'wpctl') {
        await execFileAsync('wpctl', ['set-mute', '@DEFAULT_AUDIO_SINK@', arg], { timeout: 2000, env });
      } else if (backend === 'pactl') {
        await execFileAsync('pactl', ['set-sink-mute', '@DEFAULT_SINK@', arg], { timeout: 2000, env });
      } else if (backend === 'amixer') {
        const amixArg = modus === 'toggle' ? 'toggle' : modus ? 'mute' : 'unmute';
        await execFileAsync('amixer', ['set', 'Master', amixArg], { timeout: 2000 });
      }
    } catch {
      // Ignoriere
    }
    return this.leseStatus();
  }

  public async setzeMikroStumm(modus: boolean | 'toggle'): Promise<LinuxAudioStatus> {
    const backend = this.ermittleBackend();
    const env = this.baueAudioUmgebung();
    const arg = modus === 'toggle' ? 'toggle' : modus ? '1' : '0';
    try {
      if (backend === 'wpctl') {
        await execFileAsync('wpctl', ['set-mute', '@DEFAULT_AUDIO_SOURCE@', arg], { timeout: 2000, env });
      } else if (backend === 'pactl') {
        await execFileAsync('pactl', ['set-source-mute', '@DEFAULT_SOURCE@', arg], { timeout: 2000, env });
      }
    } catch {
      // Ignoriere
    }
    return this.leseStatus();
  }

  public sprichLinuxTest(text: string): void {
    if (!this.existiertBefehl('/usr/bin/spd-say')) return;
    const sauber = String(text || 'Matrixel Linux Ton ist bereit').slice(0, 180);
    execFile('/usr/bin/spd-say', ['-l', 'de', sauber], {
      timeout: 5000,
      env: this.baueAudioUmgebung(),
    }, () => {});
  }
}

export const linuxAudioController = new LinuxAudioController();
