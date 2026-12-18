import { osAutoBackupEngine } from './OsAutoBackupEngine.ts';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { APP_VERSION } from '../../src/version.ts';
import { osBenutzerEngine } from './OsBenutzerEngine.ts';
import { osPfadArchitektur } from './OsPfadArchitektur.ts';

const execFileAsync = promisify(execFile);

export interface OsUmzugsPaketInfo {
  fileName: string;
  fullPath: string;
  sizeMb: number;
  sha256: string;
  createdAt: number;
  version: string;
}

/**
 * Portable Linux-OS-Migrations- & Umzugs-Engine.
 * Ermoeglicht den verlustfreien Komplett-Umzug eines lebenden Matrixel-OS
 * (System-State ~/.local/share/matrixel + ~/Matrixel-Heimat + Code + systemd/Cage-Kiosk-Rezept)
 * auf jede frische Debian/Ubuntu/Linux-Maschine.
 */
export class OsMigrationEngine {
  public holeUmzugsOrdner(): string {
    const ziel = path.join(os.homedir(), 'Matrixel-Tresor', 'Umzugs-Pakete');
    osPfadArchitektur.sichereOrdner(ziel, 0o700);
    return ziel;
  }

  private berechneOrdnerGroesseMb(ordner: string, maxTiefe = 4): number {
    if (!fs.existsSync(ordner)) return 0;
    let bytes = 0;
    const laufe = (dir: string, tiefe: number) => {
      if (tiefe > maxTiefe) return;
      let eintraege: fs.Dirent[] = [];
      try { eintraege = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of eintraege) {
        if (e.name === 'node_modules' || e.name === '.git') continue;
        const p = path.join(dir, e.name);
        try {
          const st = fs.lstatSync(p);
          if (st.isSymbolicLink()) continue;
          if (st.isDirectory()) laufe(p, tiefe + 1);
          else bytes += st.size;
        } catch {}
      }
    };
    laufe(ordner, 0);
    return Math.round((bytes / (1024 * 1024)) * 10) / 10;
  }

  public listeVorhandenePakete(): OsUmzugsPaketInfo[] {
    const ordner = this.holeUmzugsOrdner();
    const liste: OsUmzugsPaketInfo[] = [];
    for (const ent of fs.readdirSync(ordner, { withFileTypes: true })) {
      if (!ent.isFile() || !ent.name.endsWith('.tar.gz')) continue;
      const voll = path.join(ordner, ent.name);
      try {
        const st = fs.statSync(voll);
        const shaPfad = `${voll}.sha256`;
        const sha256 = fs.existsSync(shaPfad)
          ? fs.readFileSync(shaPfad, 'utf-8').trim().split(/\s+/)[0] || ''
          : '';
        const verMatch = ent.name.match(/v(\d+\.\d+\.\d+)/);
        liste.push({
          fileName: ent.name,
          fullPath: voll,
          sizeMb: Math.round((st.size / (1024 * 1024)) * 10) / 10,
          sha256,
          createdAt: st.mtimeMs,
          version: verMatch ? verMatch[1] : APP_VERSION,
        });
      } catch {}
    }
    return liste.sort((a, b) => b.createdAt - a.createdAt);
  }

  public gibSystemSpiegelStatus() {
    const systemDaten = osPfadArchitektur.holeSystemDatenOrdner();
    const basisHeimat = osBenutzerEngine.holeBasisHeimatPfad();
    const uebersicht = osBenutzerEngine.holeUebersicht();

    return {
      ok: true,
      version: APP_VERSION,
      hostname: os.hostname(),
      arch: `${os.platform()}-${os.arch()}`,
      kernel: os.release(),
      linuxSchichten: {
        xdgSystemPfad: systemDaten,
        xdgSystemMb: this.berechneOrdnerGroesseMb(systemDaten),
        heimatBasisPfad: basisHeimat,
        heimatBasisMb: this.berechneOrdnerGroesseMb(basisHeimat),
        umzugsDepotPfad: this.holeUmzugsOrdner(),
        systemdUnitVorhanden: fs.existsSync('/etc/systemd/system/matrixel.service'),
        cageKioskUnitVorhanden: fs.existsSync('/etc/systemd/system/matrixel-gui.service'),
      },
      benutzerAnzahl: uebersicht.benutzer.length,
      pakete: this.listeVorhandenePakete(),
      autoBackup: osAutoBackupEngine.gibStatus(),
    };
  }

  public generiereLinuxBootstrapSkript(): string {
    return `#!/usr/bin/env bash
# Matrixel-OS Portable Linux-Restore & Umzugs-Skript (v${APP_VERSION})
# Stellt auf einem frischen Debian/Ubuntu/Linux-System den kompletten Matrixel-Untergrund wieder her.
set -euo pipefail
ARCHIVE="\${1:-}"
if [ -z "$ARCHIVE" ] || [ ! -f "$ARCHIVE" ]; then
  echo "Aufruf: ./install-on-new-linux.sh <matrixel-os-umzug-*.tar.gz>"
  exit 1
fi
if [ -f "\${ARCHIVE}.sha256" ]; then
  echo "Pruefe SHA-256 Signatur..."
  sha256sum -c "\${ARCHIVE}.sha256"
fi
echo "Entpacke Matrixel-OS Lebenszustand nach $HOME ..."
tar -xzpf "$ARCHIVE" -C "$HOME"
chmod 700 "$HOME/.local/share/matrixel" 2>/dev/null || true
echo "Installiere Node-Abhaengigkeiten..."
(cd "$HOME/Matrixel" && npm install --no-audit --no-fund)
echo "Fertig! Startbar per systemd (matrixel.service) oder cd ~/Matrixel && npm start"
`;
  }

  public async erstelleUmzugsPaket(optionen?: { inklusiveHeimatDateien?: boolean }): Promise<OsUmzugsPaketInfo> {
    const mitHeimat = optionen?.inklusiveHeimatDateien !== false;
    const home = os.homedir();
    const depot = this.holeUmzugsOrdner();
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const fileName = `matrixel-os-umzug-v${APP_VERSION}-${os.hostname()}-${ts}.tar.gz`;
    const zielPfad = path.join(depot, fileName);
    const bootstrapPfad = path.join(depot, 'install-on-new-linux.sh');

    fs.writeFileSync(bootstrapPfad, this.generiereLinuxBootstrapSkript(), { encoding: 'utf-8', mode: 0o755 });

    const relZiele: string[] = [];
    for (const kandidat of [
      '.local/share/matrixel',
      '.config/matrixel',
      'Matrixel/src',
      'Matrixel/server',
      'Matrixel/dist',
      'Matrixel/scripts',
      'Matrixel/server.ts',
      'Matrixel/package.json',
      'Matrixel/tsconfig.json',
      'Matrixel/vite.config.ts',
      ...(mitHeimat ? ['Matrixel-Heimat'] : []),
    ]) {
      if (fs.existsSync(path.join(home, kandidat))) {
        relZiele.push(kandidat);
      }
    }

    await execFileAsync(
      'tar',
      [
        '-czpf',
        zielPfad,
        '--exclude=Matrixel-Heimat/users/*/Wechselmedien/*',
        '-C',
        home,
        ...relZiele,
      ],
      { timeout: 120_000 }
    );

    const hash = crypto.createHash('sha256');
    await new Promise<void>((resolve, reject) => {
      const s = fs.createReadStream(zielPfad);
      s.on('data', (chunk) => hash.update(chunk));
      s.on('end', () => resolve());
      s.on('error', reject);
    });
    const sha256 = hash.digest('hex');
    fs.writeFileSync(`${zielPfad}.sha256`, `${sha256}  ${fileName}\n`, 'utf-8');

    const st = fs.statSync(zielPfad);
    return {
      fileName,
      fullPath: zielPfad,
      sizeMb: Math.round((st.size / (1024 * 1024)) * 10) / 10,
      sha256,
      createdAt: st.mtimeMs,
      version: APP_VERSION,
    };
  }
}

export const osMigrationEngine = new OsMigrationEngine();
