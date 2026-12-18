import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { osPfadArchitektur } from '../OsPfadArchitektur.ts';

const execFileAsync = promisify(execFile);

export interface OsPowerUndSperrKonfiguration {
  autoLockMinuten: number; // 0 = deaktiviert
  bildschirmSparMinuten: number;
}

const STANDARD_KONFIG: OsPowerUndSperrKonfiguration = {
  autoLockMinuten: 0,
  bildschirmSparMinuten: 30,
};

/**
 * Steuert Monitor-Energiesparmodus (DPMS auf X11/Wayland/Pi) und verwaltet
 * die Kiosk-Sperrbildschirm-Konfiguration auf der SSD.
 */
export class LinuxPowerController {
  private holeKonfigPfad(): string {
    return path.join(osPfadArchitektur.holeSystemDatenOrdner(), 'hardware-config.json');
  }

  public ladeKonfiguration(): OsPowerUndSperrKonfiguration {
    const roh = osPfadArchitektur.leseJsonSicher<Partial<OsPowerUndSperrKonfiguration>>(
      this.holeKonfigPfad()
    );
    if (!roh || typeof roh !== 'object') {
      return { ...STANDARD_KONFIG };
    }
    return {
      autoLockMinuten: Math.max(0, Math.min(480, Number(roh.autoLockMinuten) || 0)),
      bildschirmSparMinuten: Math.max(
        0,
        Math.min(480, Number(roh.bildschirmSparMinuten) ?? STANDARD_KONFIG.bildschirmSparMinuten)
      ),
    };
  }

  public speichereKonfiguration(
    teil: Partial<OsPowerUndSperrKonfiguration>
  ): OsPowerUndSperrKonfiguration {
    const zusammen = {
      ...this.ladeKonfiguration(),
      ...teil,
    };
    osPfadArchitektur.schreibeJsonAtomar(this.holeKonfigPfad(), zusammen, 0o600);
    return this.ladeKonfiguration();
  }

  public async schalteBildschirm(ein: boolean): Promise<{ ok: boolean; methode: string }> {
    // 1. X11 / XWayland DPMS (PC & Wohnzimmer-Monitor)
    if (process.env.DISPLAY && fs.existsSync('/usr/bin/xset')) {
      try {
        await execFileAsync('xset', ['dpms', 'force', ein ? 'on' : 'off'], {
          timeout: 2000,
          env: process.env,
        });
        return { ok: true, methode: 'xset-dpms' };
      } catch {
        // Weiter zu alternativen Treibern
      }
    }

    // 2. Raspberry Pi HDMI-Power-Steuerung (falls vorhanden)
    if (fs.existsSync('/usr/bin/vcgencmd')) {
      try {
        await execFileAsync('vcgencmd', ['display_power', ein ? '1' : '0'], {
          timeout: 2000,
        });
        return { ok: true, methode: 'vcgencmd' };
      } catch {
        // Ignoriere
      }
    }

    return { ok: false, methode: 'keine-display-schnittstelle' };
  }
}

export const linuxPowerController = new LinuxPowerController();
