import fs from 'fs';
import path from 'path';
import { defaultMatrixelFileGuard } from '../core/MatrixelFileGuard.ts';

export interface LaufzeitAppManifest {
  id: string;
  titel: string;
  icon: string;
  beschreibung: string;
  version: string;
  erlaubteSpalten: string[];
  rechte: string[];
  herkunft: 'userspace';
  einstiegDatei: string;
  aktualisiertAm: number;
}

interface KompilierCacheEintrag {
  mtimeMs: number;
  code: string;
}

/**
 * Etappe 3: Laufzeit-Übersetzer & Auto-Discovery für User-Space Steckdosen-Apps
 * im Ordner ~/Matrixel/apps/<app-id>/{manifest.json, app.tsx}.
 * Übersetzt TSX/JSX per esbuild in < 20ms ohne AppImage-/APK-Neubau.
 */
export class SteckdosenAppEngine {
  private readonly cache = new Map<string, KompilierCacheEintrag>();

  public gibAppsWurzel(): string {
    const heim = defaultMatrixelFileGuard.getHomeRoot();
    const gross = path.join(heim, 'Apps');
    const klein = path.join(heim, 'apps');
    if (fs.existsSync(gross)) return gross;
    if (fs.existsSync(klein)) return klein;
    fs.mkdirSync(gross, { recursive: true });
    return gross;
  }

  public gibMitgelieferteAppsWurzel(): string {
    const resPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
    const kandidaten = [
      typeof __dirname === 'string' ? path.resolve(__dirname, '..', 'apps') : '',
      typeof __dirname === 'string' ? path.resolve(__dirname, 'apps') : '',
      resPath ? path.resolve(resPath, 'app.asar', 'apps') : '',
      path.resolve(process.cwd(), 'apps'),
    ].filter(Boolean);
    for (const k of kandidaten) {
      if (fs.existsSync(k)) return k;
    }
    return path.resolve(process.cwd(), 'apps');
  }

  private findeAppOrdner(appId: string): string | null {
    const userOrdner = path.join(this.gibAppsWurzel(), appId);
    if (fs.existsSync(userOrdner) && this.findeEinstiegsDatei(userOrdner)) {
      return userOrdner;
    }
    const kernOrdner = path.join(this.gibMitgelieferteAppsWurzel(), appId);
    if (fs.existsSync(kernOrdner) && this.findeEinstiegsDatei(kernOrdner)) {
      return kernOrdner;
    }
    return null;
  }

  private istGueltigeAppId(id: string): boolean {
    return /^[a-z0-9][a-z0-9_-]{0,47}$/i.test(id);
  }

  private findeEinstiegsDatei(appOrdner: string): string | null {
    for (const kandidat of ['app.tsx', 'app.jsx', 'app.ts', 'app.js']) {
      const voll = path.join(appOrdner, kandidat);
      if (fs.existsSync(voll) && fs.statSync(voll).isFile()) {
        return kandidat;
      }
    }
    return null;
  }

  public listeAlleApps(): LaufzeitAppManifest[] {
    const wurzeln = [this.gibAppsWurzel(), this.gibMitgelieferteAppsWurzel()];
    const gesehen = new Set<string>();
    const ergebnis: LaufzeitAppManifest[] = [];

    for (const wurzel of wurzeln) {
      if (!fs.existsSync(wurzel)) continue;
      const eintraege = fs.readdirSync(wurzel, { withFileTypes: true });
      for (const eintrag of eintraege) {
        if (gesehen.has(eintrag.name)) continue;
      if (!eintrag.isDirectory() || eintrag.name.startsWith('.')) continue;
      if (!this.istGueltigeAppId(eintrag.name)) continue;

      const appOrdner = path.join(wurzel, eintrag.name);
      const einstieg = this.findeEinstiegsDatei(appOrdner);
      if (!einstieg) continue;

      const manifestPfad = path.join(appOrdner, 'manifest.json');
      let rohManifest: Record<string, unknown> = {};
      if (fs.existsSync(manifestPfad)) {
        try {
          rohManifest = JSON.parse(fs.readFileSync(manifestPfad, 'utf8'));
        } catch {
          rohManifest = {};
        }
      }

      const stat = fs.statSync(path.join(appOrdner, einstieg));
      ergebnis.push({
        id: eintrag.name,
        titel: typeof rohManifest.titel === 'string' && rohManifest.titel.trim()
          ? rohManifest.titel.trim()
          : eintrag.name,
        icon: typeof rohManifest.icon === 'string' && rohManifest.icon.trim()
          ? rohManifest.icon.trim()
          : '🧩',
        beschreibung: typeof rohManifest.beschreibung === 'string'
          ? rohManifest.beschreibung.trim()
          : 'Eigene Matrixel-Steckdosen-App',
        version: typeof rohManifest.version === 'string' ? rohManifest.version : '1.0.0',
        erlaubteSpalten: Array.isArray(rohManifest.erlaubteSpalten)
          ? (rohManifest.erlaubteSpalten as string[])
          : ['voll', 'spalte'],
        rechte: Array.isArray(rohManifest.rechte) ? (rohManifest.rechte as string[]) : ['data'],
        herkunft: 'userspace',
        einstiegDatei: einstieg,
        aktualisiertAm: Math.floor(stat.mtimeMs),
      });
        gesehen.add(eintrag.name);
      }
    }

    return ergebnis.sort((a, b) => a.titel.localeCompare(b.titel, 'de'));
  }

  public async uebersetzeApp(appId: string): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
    if (!this.istGueltigeAppId(appId)) {
      return { ok: false, error: 'Ungültige App-ID.' };
    }
    const appOrdner = this.findeAppOrdner(appId);
    if (!appOrdner) {
      return { ok: false, error: `App "${appId}" wurde nicht gefunden.` };
    }
    const einstieg = this.findeEinstiegsDatei(appOrdner);
    if (!einstieg) {
      return { ok: false, error: `Keine app.tsx/app.jsx in "${appId}" gefunden.` };
    }

    const dateiPfad = path.join(appOrdner, einstieg);
    const stat = fs.statSync(dateiPfad);
    const gecacht = this.cache.get(appId);
    if (gecacht && gecacht.mtimeMs === stat.mtimeMs) {
      return { ok: true, code: gecacht.code };
    }

    const vorkompiliertPfad = path.join(appOrdner, 'app.compiled.cjs');
    if (fs.existsSync(vorkompiliertPfad)) {
      try {
        const compStat = fs.statSync(vorkompiliertPfad);
        if (compStat.mtimeMs >= stat.mtimeMs - 1000) {
          const code = fs.readFileSync(vorkompiliertPfad, 'utf8');
          this.cache.set(appId, { mtimeMs: stat.mtimeMs, code });
          return { ok: true, code };
        }
      } catch {
        // Fallback auf Live-Transform
      }
    }

    try {
      const esbuildMod = await import('esbuild');
      const transform = esbuildMod.transform;
      const quellcode = fs.readFileSync(dateiPfad, 'utf8');
      const loader = einstieg.endsWith('.tsx')
        ? 'tsx'
        : einstieg.endsWith('.ts')
        ? 'ts'
        : einstieg.endsWith('.jsx')
        ? 'jsx'
        : 'js';

      const result = await transform(quellcode, {
        loader,
        jsx: 'transform',
        jsxFactory: 'React.createElement',
        jsxFragment: 'React.Fragment',
        format: 'cjs',
        target: 'es2020',
        sourcefile: `${appId}/${einstieg}`,
      });

      this.cache.set(appId, { mtimeMs: stat.mtimeMs, code: result.code });
      return { ok: true, code: result.code };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'esbuild-Übersetzungsfehler',
      };
    }
  }

  /**
   * Säule 6 (Zeitreise): Sichert den kompletten App-Ordner nach ~/Matrixel/apps/.snapshots/
   */
  public erstelleSnapshot(appId: string): { ok: true; snapshotPfad: string } | { ok: false; error: string } {
    if (!this.istGueltigeAppId(appId)) {
      return { ok: false, error: 'Ungültige App-ID.' };
    }
    const wurzel = this.gibAppsWurzel();
    const quelle = path.join(wurzel, appId);
    if (!fs.existsSync(quelle)) {
      return { ok: false, error: `App "${appId}" existiert nicht.` };
    }
    const stempel = new Date().toISOString().replace(/[:.]/g, '-');
    const ziel = path.join(wurzel, '.snapshots', `${appId}-${stempel}`);
    fs.mkdirSync(ziel, { recursive: true });
    fs.cpSync(quelle, ziel, { recursive: true });
    return { ok: true, snapshotPfad: ziel };
  }

  public listeSnapshots(appId: string): { name: string; erstelltAm: number }[] {
    if (!this.istGueltigeAppId(appId)) return [];
    const snapRoot = path.join(this.gibAppsWurzel(), ".snapshots");
    if (!fs.existsSync(snapRoot)) return [];
    const prefix = `${appId}-`;
    return fs
      .readdirSync(snapRoot, { withFileTypes: true })
      .filter((e) => e.isDirectory() && e.name.startsWith(prefix))
      .map((e) => {
        const st = fs.statSync(path.join(snapRoot, e.name));
        return { name: e.name, erstelltAm: Math.floor(st.mtimeMs) };
      })
      .sort((a, b) => b.erstelltAm - a.erstelltAm);
  }

  public stelleSnapshotWiederHer(
    appId: string,
    snapshotName?: string
  ): { ok: true; wiederhergestellt: string } | { ok: false; error: string } {
    if (!this.istGueltigeAppId(appId)) {
      return { ok: false, error: "Ungültige App-ID." };
    }
    const liste = this.listeSnapshots(appId);
    if (liste.length === 0) {
      return { ok: false, error: "Kein Snapshot für diese App vorhanden." };
    }
    const gewaehlt = snapshotName
      ? liste.find((x) => x.name === snapshotName)
      : liste[0];
    if (!gewaehlt) {
      return { ok: false, error: "Gewählter Snapshot nicht gefunden." };
    }
    const wurzel = this.gibAppsWurzel();
    const quelle = path.join(wurzel, ".snapshots", gewaehlt.name);
    const ziel = path.join(wurzel, appId);
    fs.rmSync(ziel, { recursive: true, force: true });
    fs.mkdirSync(ziel, { recursive: true });
    fs.cpSync(quelle, ziel, { recursive: true });
    this.cache.delete(appId);
    return { ok: true, wiederhergestellt: gewaehlt.name };
  }
}

export const defaultSteckdosenAppEngine = new SteckdosenAppEngine();
