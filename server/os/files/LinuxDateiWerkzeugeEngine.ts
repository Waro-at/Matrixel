import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { defaultMatrixelFileGuard } from '../../core/MatrixelFileGuard.ts';

const execFileAsync = promisify(execFile);
const BILD_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);

export interface LinuxDruckerInfo {
  name: string;
  standard: boolean;
}

export interface GalerieBildEintrag {
  name: string;
  relPath: string;
  ordner: string;
  sizeBytes: number;
  mtimeMs: number;
}

export class LinuxDateiWerkzeugeEngine {
  public async packeAlsZip(
    relPath: string,
    userId: string
  ): Promise<{ ok: boolean; nachricht: string; archivRelPath?: string }> {
    const { root, absPath, cleanRel } = defaultMatrixelFileGuard.resolveInsideHome(relPath, userId);
    if (!cleanRel || !fs.existsSync(absPath)) {
      return { ok: false, nachricht: 'Quelle zum Packen nicht gefunden.' };
    }
    const elternAbs = path.dirname(absPath);
    const basisName = path.basename(absPath);
    const stamm = basisName.replace(/\.[^.]+$/, '') || basisName;
    let zielName = `${stamm}.zip`;
    let nr = 2;
    while (fs.existsSync(path.join(elternAbs, zielName))) {
      zielName = `${stamm}-${nr++}.zip`;
    }
    try {
      await execFileAsync('zip', ['-r', '-q', zielName, basisName], {
        cwd: elternAbs,
        timeout: 60_000,
      });
      const archivAbs = path.join(elternAbs, zielName);
      const archivRelPath = path.relative(root, archivAbs).replace(/\\/g, '/');
      return { ok: true, nachricht: `📦 ${zielName}`, archivRelPath };
    } catch (err) {
      return { ok: false, nachricht: err instanceof Error ? err.message : String(err) };
    }
  }

  public async entpackeArchiv(
    relPath: string,
    userId: string
  ): Promise<{ ok: boolean; nachricht: string; zielRelPath?: string }> {
    const { root, absPath, cleanRel } = defaultMatrixelFileGuard.resolveInsideHome(relPath, userId);
    if (!cleanRel || !fs.existsSync(absPath) || fs.statSync(absPath).isDirectory()) {
      return { ok: false, nachricht: 'Archiv nicht gefunden.' };
    }
    const dateiName = path.basename(absPath);
    const lower = dateiName.toLowerCase();
    const stamm = dateiName.replace(/\.(tar\.gz|tgz|tar\.xz|tar|zip)$/i, '').trim() || 'Entpackt';
    const elternAbs = path.dirname(absPath);
    let zielOrdnerName = stamm;
    let nr = 2;
    while (fs.existsSync(path.join(elternAbs, zielOrdnerName))) {
      zielOrdnerName = `${stamm}-${nr++}`;
    }
    const zielAbs = path.join(elternAbs, zielOrdnerName);
    fs.mkdirSync(zielAbs, { recursive: true });

    try {
      if (lower.endsWith('.zip')) {
        const listOut = await execFileAsync('unzip', ['-Z1', absPath], { timeout: 15_000 });
        for (const zeile of listOut.stdout.split('\n')) {
          const eintrag = zeile.trim();
          if (!eintrag) continue;
          const probe = path.resolve(zielAbs, eintrag);
          if (probe !== zielAbs && !probe.startsWith(zielAbs + path.sep)) {
            fs.rmSync(zielAbs, { recursive: true, force: true });
            return { ok: false, nachricht: 'Unsicherer Archivpfad blockiert.' };
          }
        }
        await execFileAsync('unzip', ['-q', absPath, '-d', zielAbs], { timeout: 60_000 });
      } else if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz') || lower.endsWith('.tar')) {
        await execFileAsync('tar', ['-xf', absPath, '-C', zielAbs, '--no-same-owner'], { timeout: 60_000 });
      } else {
        fs.rmSync(zielAbs, { recursive: true, force: true });
        return { ok: false, nachricht: 'Formate: .zip, .tar.gz, .tgz, .tar' };
      }
      const zielRelPath = path.relative(root, zielAbs).replace(/\\/g, '/');
      return { ok: true, nachricht: `📂 ${zielOrdnerName}/`, zielRelPath };
    } catch (err) {
      return { ok: false, nachricht: err instanceof Error ? err.message : String(err) };
    }
  }

  public async listeDrucker(): Promise<LinuxDruckerInfo[]> {
    try {
      const [pOut, dOut] = await Promise.all([
        execFileAsync('lpstat', ['-e'], { timeout: 3000 }).catch(() => ({ stdout: '' })),
        execFileAsync('lpstat', ['-d'], { timeout: 3000 }).catch(() => ({ stdout: '' })),
      ]);
      const stdMatch = dOut.stdout.match(/destination:\s*(\S+)/i) || dOut.stdout.match(/Ziel:\s*(\S+)/i);
      const stdName = stdMatch?.[1]?.trim() || '';
      return pOut.stdout
        .split('\n')
        .map((z) => z.trim())
        .filter(Boolean)
        .map((n, idx) => ({ name: n, standard: stdName ? n === stdName : idx === 0 }));
    } catch {
      return [];
    }
  }

  public async druckeDatei(
    relPath: string,
    userId: string,
    druckerName?: string
  ): Promise<{ ok: boolean; nachricht: string }> {
    const { absPath, cleanRel } = defaultMatrixelFileGuard.resolveInsideHome(relPath, userId);
    if (!cleanRel || !fs.existsSync(absPath) || fs.statSync(absPath).isDirectory()) {
      return { ok: false, nachricht: 'Datei nicht gefunden.' };
    }
    const druckerListe = await this.listeDrucker();
    if (druckerListe.length === 0) {
      return { ok: false, nachricht: 'Kein Linux-Drucker (CUPS) aktiv.' };
    }
    const ziel =
      druckerName && druckerListe.some((d) => d.name === druckerName)
        ? druckerName
        : (druckerListe.find((d) => d.standard) || druckerListe[0]).name;
    try {
      const out = await execFileAsync('lp', ['-d', ziel, absPath], { timeout: 10_000 });
      return { ok: true, nachricht: `🖨️ ${ziel}: ${out.stdout.trim() || 'OK'}` };
    } catch (err) {
      return { ok: false, nachricht: err instanceof Error ? err.message : String(err) };
    }
  }

  public async scanneInOrdner(
    zielRelDir: string,
    userId: string,
    dpi = 200
  ): Promise<{ ok: boolean; nachricht: string; dateiRelPath?: string }> {
    const { root, absPath } = defaultMatrixelFileGuard.resolveInsideHome(zielRelDir || '', userId);
    if (!fs.existsSync(absPath) || !fs.statSync(absPath).isDirectory()) {
      return { ok: false, nachricht: 'Zielordner existiert nicht.' };
    }
    const jetzt = new Date();
    const zeit = `${jetzt.getFullYear()}${String(jetzt.getMonth() + 1).padStart(2, '0')}${String(jetzt.getDate()).padStart(2, '0')}-${String(jetzt.getHours()).padStart(2, '0')}${String(jetzt.getMinutes()).padStart(2, '0')}${String(jetzt.getSeconds()).padStart(2, '0')}`;
    const dateiName = `Scan-${zeit}.png`;
    const zielDateiAbs = path.join(absPath, dateiName);
    const sichereDpi = Math.max(75, Math.min(600, Number(dpi) || 200));

    try {
      await execFileAsync('scanimage', ['--format=png', `--resolution=${sichereDpi}`, '-o', zielDateiAbs], {
        timeout: 45_000,
      });
      const dateiRelPath = path.relative(root, zielDateiAbs).replace(/\\/g, '/');
      return { ok: true, nachricht: `📄 ${dateiName}`, dateiRelPath };
    } catch {
      if (fs.existsSync(zielDateiAbs)) {
        try { fs.unlinkSync(zielDateiAbs); } catch { /* ignore */ }
      }
      return { ok: false, nachricht: 'Kein aktiver Scanner (SANE) erkannt.' };
    }
  }

  public sammleGalerieBilder(userId: string): GalerieBildEintrag[] {
    const { root } = defaultMatrixelFileGuard.resolveInsideHome('', userId);
    const bilder: GalerieBildEintrag[] = [];
    const wandere = (aktAbs: string, tiefe: number) => {
      if (tiefe > 4 || bilder.length >= 260) return;
      let eintraege: fs.Dirent[] = [];
      try { eintraege = fs.readdirSync(aktAbs, { withFileTypes: true }); } catch { return; }
      for (const e of eintraege) {
        if (e.name.startsWith('.') || e.name === 'Papierkorb' || e.name === 'node_modules') continue;
        const voll = path.join(aktAbs, e.name);
        if (e.isDirectory()) {
          wandere(voll, tiefe + 1);
        } else if (e.isFile() && BILD_EXT.has(path.extname(e.name).toLowerCase())) {
          try {
            const st = fs.statSync(voll);
            const rel = path.relative(root, voll).replace(/\\/g, '/');
            bilder.push({
              name: e.name,
              relPath: rel,
              ordner: path.dirname(rel) === '.' ? 'Heimat' : path.dirname(rel),
              sizeBytes: st.size,
              mtimeMs: st.mtimeMs,
            });
          } catch { /* ignore */ }
        }
      }
    };
    wandere(root, 0);
    bilder.sort((a, b) => b.mtimeMs - a.mtimeMs);
    return bilder;
  }
}

export const linuxDateiWerkzeugeEngine = new LinuxDateiWerkzeugeEngine();
