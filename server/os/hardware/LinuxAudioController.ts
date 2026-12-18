import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type AudioBackendTyp = 'wpctl' | 'pactl' | 'amixer' | 'none';

export interface LinuxAudioStatus {
  verfuegbar: boolean;
  backend: AudioBackendTyp;
  lautstaerkeProzent: number;
  stumm: boolean;
  mikroStumm: boolean;
  ausgabeGeraet: string;
}

/**
 * Steuert System-Lautstaerke und Mikrofon direkt unter Linux (PipeWire wpctl, PulseAudio pactl, ALSA amixer)
 * ohne klassischen Linux-Desktop.
 */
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
      };
    }

    try {
      if (backend === 'wpctl') {
        const [volOut, micOut, inspectOut] = await Promise.all([
          execFileAsync('wpctl', ['get-volume', '@DEFAULT_AUDIO_SINK@'], {
            timeout: 2000,
            env: this.baueAudioUmgebung(),
          }),
          execFileAsync('wpctl', ['get-volume', '@DEFAULT_AUDIO_SOURCE@'], {
            timeout: 2000,
            env: this.baueAudioUmgebung(),
          }).catch(() => ({ stdout: '' })),
          execFileAsync('wpctl', ['inspect', '@DEFAULT_AUDIO_SINK@'], {
            timeout: 2000,
            env: this.baueAudioUmgebung(),
          }).catch(() => ({ stdout: '' })),
        ]);

        const match = volOut.stdout.match(/Volume:\s*([0-9.]+)/i);
        const faktor = match ? parseFloat(match[1]) : 0;
        const stumm = volOut.stdout.includes('[MUTED]');
        const mikroStumm = micOut.stdout.includes('[MUTED]');
        const descMatch = inspectOut.stdout.match(/node\.description\s*=\s*"([^"]+)"/);

        return {
          verfuegbar: true,
          backend: 'wpctl',
          lautstaerkeProzent: Math.max(0, Math.min(100, Math.round(faktor * 100))),
          stumm,
          mikroStumm,
          ausgabeGeraet: descMatch?.[1] || 'PipeWire Standard-Ausgang',
        };
      }

      if (backend === 'pactl') {
        const [volOut, muteOut] = await Promise.all([
          execFileAsync('pactl', ['get-sink-volume', '@DEFAULT_SINK@'], {
            timeout: 2000,
            env: this.baueAudioUmgebung(),
          }),
          execFileAsync('pactl', ['get-sink-mute', '@DEFAULT_SINK@'], {
            timeout: 2000,
            env: this.baueAudioUmgebung(),
          }),
        ]);
        const pctMatch = volOut.stdout.match(/(\d+)%/);
        const stumm = /yes|ja/i.test(muteOut.stdout);
        return {
          verfuegbar: true,
          backend: 'pactl',
          lautstaerkeProzent: pctMatch ? Math.min(100, Number(pctMatch[1])) : 50,
          stumm,
          mikroStumm: false,
          ausgabeGeraet: 'PulseAudio Ausgang',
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
      };
    } catch {
      return {
        verfuegbar: false,
        backend,
        lautstaerkeProzent: 0,
        stumm: false,
        mikroStumm: false,
        ausgabeGeraet: 'Audio-Dienst inaktiv',
      };
    }
  }

  public async setzeLautstaerke(prozent: number): Promise<LinuxAudioStatus> {
    const sicher = Math.max(0, Math.min(100, Math.round(Number(prozent) || 0)));
    const backend = this.ermittleBackend();
    const env = this.baueAudioUmgebung();

    try {
      if (backend === 'wpctl') {
        await execFileAsync('wpctl', ['set-volume', '@DEFAULT_AUDIO_SINK@', `${sicher}%`], {
          timeout: 2000,
          env,
        });
      } else if (backend === 'pactl') {
        await execFileAsync('pactl', ['set-sink-volume', '@DEFAULT_SINK@', `${sicher}%`], {
          timeout: 2000,
          env,
        });
      } else if (backend === 'amixer') {
        await execFileAsync('amixer', ['set', 'Master', `${sicher}%`], { timeout: 2000 });
      }
    } catch {
      // Ignoriere Hardware-Fehler auf geraetelosen Servern
    }
    return this.leseStatus();
  }

  public async setzeStumm(modus: boolean | 'toggle'): Promise<LinuxAudioStatus> {
    const backend = this.ermittleBackend();
    const env = this.baueAudioUmgebung();
    const arg = modus === 'toggle' ? 'toggle' : modus ? '1' : '0';

    try {
      if (backend === 'wpctl') {
        await execFileAsync('wpctl', ['set-mute', '@DEFAULT_AUDIO_SINK@', arg], {
          timeout: 2000,
          env,
        });
      } else if (backend === 'pactl') {
        await execFileAsync('pactl', ['set-sink-mute', '@DEFAULT_SINK@', arg], {
          timeout: 2000,
          env,
        });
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
        await execFileAsync('wpctl', ['set-mute', '@DEFAULT_AUDIO_SOURCE@', arg], {
          timeout: 2000,
          env,
        });
      } else if (backend === 'pactl') {
        await execFileAsync('pactl', ['set-source-mute', '@DEFAULT_SOURCE@', arg], {
          timeout: 2000,
          env,
        });
      }
    } catch {
      // Ignoriere falls kein Mikrofon angeschlossen
    }
    return this.leseStatus();
  }
}

export const linuxAudioController = new LinuxAudioController();
