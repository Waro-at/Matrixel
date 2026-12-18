import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { osBenutzerEngine } from './OsBenutzerEngine.ts';
import { osPfadArchitektur } from './OsPfadArchitektur.ts';

export type OsTrashObjektTyp = 'file' | 'folder' | 'chat' | 'note' | 'sketch' | 'app';

export interface OsTrashEintrag {
  trashName: string;
  originalRelPath: string;
  deletedAt: number;
  kind: OsTrashObjektTyp;
  title?: string;
  sizeBytes?: number;
}

type OsTrashManifestMap = Record<string, OsTrashEintrag>;

function formatFreeDesktopDate(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/**
 * Universelle Linux-OS Papierkorb-Engine (Saeule 5).
 * - Isoliert pro OS-Benutzer unter ~/Matrixel-Heimat/users/<id>/Papierkorb (chmod 700)
 * - Schreibt atomares Manifest + Linux-FreeDesktop-kompatible .trashinfo-Dateien
 * - Nimmt sowohl echte Dateien/Ordner als auch OS-Objekte (Chats, Notizen, Skizzen) auf
 */
export class OsTrashEngine {
  private migriertFuerUser = new Set<string>();

  private loeseHeimatAuf(userId?: string): { uid: string; homeRoot: string; stateDir: string; trashDir: string; infoDir: string } {
    const uid = userId
      ? osPfadArchitektur.bereinigeKennung(userId, 'walter')
      : osBenutzerEngine.holeStandardBenutzer().id;
    const homeRoot = osBenutzerEngine.sichereLinuxOrdnerFuerBenutzer(uid);
    const stateDir = osBenutzerEngine.holeBenutzerStateOrdner(uid);
    const trashDir = path.join(homeRoot, 'Papierkorb');
    const infoDir = path.join(stateDir, 'trashinfo');
    osPfadArchitektur.sichereOrdner(trashDir, 0o700);
    osPfadArchitektur.sichereOrdner(infoDir, 0o700);
    this.migriereLegacyManifestEinmalig(uid, stateDir);
    return { uid, homeRoot, stateDir, trashDir, infoDir };
  }

  private migriereLegacyManifestEinmalig(uid: string, stateDir: string): void {
    if (this.migriertFuerUser.has(uid)) return;
    this.migriertFuerUser.add(uid);
    const ziel = path.join(stateDir, 'trash-manifest.json');
    if (fs.existsSync(ziel)) return;
    const standardId = osBenutzerEngine.holeStandardBenutzer().id;
    if (uid !== standardId) return;
    const legacy = path.join(os.homedir(), '.config', 'matrixel', 'trash-manifest.json');
    if (!fs.existsSync(legacy)) return;
    try {
      const roh = JSON.parse(fs.readFileSync(legacy, 'utf-8')) as Record<string, Partial<OsTrashEintrag>>;
      if (roh && typeof roh === 'object') {
        const sauber: OsTrashManifestMap = {};
        for (const [k, v] of Object.entries(roh)) {
          if (v && typeof v.originalRelPath === 'string') {
            sauber[k] = {
              trashName: k,
              originalRelPath: v.originalRelPath,
              deletedAt: Number(v.deletedAt) || Date.now(),
              kind: v.kind || 'file',
            };
          }
        }
        osPfadArchitektur.schreibeJsonAtomar(ziel, sauber, 0o600);
      }
    } catch {
      // Ignoriere defektes Alt-Manifest
    }
  }

  public ladeManifest(userId?: string): OsTrashManifestMap {
    const { stateDir } = this.loeseHeimatAuf(userId);
    const ziel = path.join(stateDir, 'trash-manifest.json');
    return osPfadArchitektur.leseJsonSicher<OsTrashManifestMap>(ziel) || {};
  }

  private speichereManifest(manifest: OsTrashManifestMap, userId?: string): void {
    const { stateDir } = this.loeseHeimatAuf(userId);
    const ziel = path.join(stateDir, 'trash-manifest.json');
    osPfadArchitektur.schreibeJsonAtomar(ziel, manifest, 0o600);
  }

  private schreibeFreeDesktopTrashInfo(infoDir: string, eintrag: OsTrashEintrag): void {
    const infoPfad = path.join(infoDir, `${eintrag.trashName}.trashinfo`);
    const encodedPath = eintrag.originalRelPath
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    const text = `[Trash Info]\nPath=${encodedPath}\nDeletionDate=${formatFreeDesktopDate(eintrag.deletedAt)}\n`;
    try {
      fs.writeFileSync(infoPfad, text, { encoding: 'utf-8', mode: 0o600 });
    } catch {
      // Nicht-kritischer Metadaten-Spiegel
    }
  }

  private loescheFreeDesktopTrashInfo(infoDir: string, trashName: string): void {
    try {
      fs.rmSync(path.join(infoDir, `${trashName}.trashinfo`), { force: true });
    } catch {
      // Ignoriere
    }
  }

  public verschiebePfadInPapierkorb(
    absPath: string,
    cleanRel: string,
    userId?: string
  ): { trashRelPath: string; originalRelPath: string; trashName: string } {
    const { trashDir, infoDir } = this.loeseHeimatAuf(userId);
    const stat = fs.statSync(absPath);
    const base = path.basename(cleanRel);
    let trashName = base;
    if (fs.existsSync(path.join(trashDir, trashName))) {
      const ext = path.extname(base);
      const stem = base.slice(0, base.length - ext.length);
      trashName = `${stem}-${Date.now().toString().slice(-6)}${ext}`;
    }

    fs.renameSync(absPath, path.join(trashDir, trashName));
    const eintrag: OsTrashEintrag = {
      trashName,
      originalRelPath: cleanRel,
      deletedAt: Date.now(),
      kind: stat.isDirectory() ? 'folder' : 'file',
      title: base,
      sizeBytes: stat.isDirectory() ? 0 : stat.size,
    };

    const manifest = this.ladeManifest(userId);
    manifest[trashName] = eintrag;
    this.speichereManifest(manifest, userId);
    this.schreibeFreeDesktopTrashInfo(infoDir, eintrag);

    return {
      trashRelPath: `Papierkorb/${trashName}`,
      originalRelPath: cleanRel,
      trashName,
    };
  }

  public legeObjektInPapierkorb(
    eingabe: {
      kind: Exclude<OsTrashObjektTyp, 'file' | 'folder'>;
      objectId: string;
      title: string;
      payload: unknown;
    },
    userId?: string
  ): OsTrashEintrag {
    const { trashDir, infoDir } = this.loeseHeimatAuf(userId);
    const sicherTitel = String(eingabe.title || eingabe.objectId || 'Element')
      .replace(/[^a-zA-Z0-9äöüÄÖÜß._ -]/g, '_')
      .trim()
      .slice(0, 60) || 'Objekt';
    const zeit = Date.now();
    const trashName = `${eingabe.kind}-${sicherTitel.replace(/\s+/g, '_')}-${zeit.toString().slice(-6)}.mxtrash.json`;
    const zielPfad = path.join(trashDir, trashName);

    const koffer = {
      mxTrashVersion: 1,
      kind: eingabe.kind,
      objectId: eingabe.objectId,
      title: eingabe.title,
      deletedAt: zeit,
      payload: eingabe.payload,
    };
    const bytes = osPfadArchitektur.schreibeJsonAtomar(zielPfad, koffer, 0o600);

    const eintrag: OsTrashEintrag = {
      trashName,
      originalRelPath: `.os-objects/${eingabe.kind}/${eingabe.objectId}`,
      deletedAt: zeit,
      kind: eingabe.kind,
      title: eingabe.title,
      sizeBytes: bytes,
    };
    const manifest = this.ladeManifest(userId);
    manifest[trashName] = eintrag;
    this.speichereManifest(manifest, userId);
    this.schreibeFreeDesktopTrashInfo(infoDir, eintrag);
    return eintrag;
  }

  public stellePfadWiederHer(
    trashName: string,
    aufloeser: (rel: string) => { absPath: string; root: string },
    userId?: string
  ): { restoredRelPath: string; restoredObjectPayload?: unknown; kind: OsTrashObjektTyp } {
    const { trashDir, infoDir } = this.loeseHeimatAuf(userId);
    const sauberName = path.basename(trashName);
    const quelle = path.join(trashDir, sauberName);
    if (!fs.existsSync(quelle)) {
      throw new Error('Element im Papierkorb nicht gefunden.');
    }

    const manifest = this.ladeManifest(userId);
    const meta = manifest[sauberName];

    // Fall A: OS-Objekt (.mxtrash.json) -> Payload zurueckgeben & aus Papierkorb entfernen
    if (sauberName.endsWith('.mxtrash.json') || (meta && !['file', 'folder'].includes(meta.kind))) {
      const koffer = osPfadArchitektur.leseJsonSicher<{
        kind?: OsTrashObjektTyp;
        payload?: unknown;
        objectId?: string;
      }>(quelle);
      fs.rmSync(quelle, { force: true });
      delete manifest[sauberName];
      this.speichereManifest(manifest, userId);
      this.loescheFreeDesktopTrashInfo(infoDir, sauberName);
      return {
        restoredRelPath: meta?.originalRelPath || `.os-objects/${koffer?.kind || 'chat'}`,
        restoredObjectPayload: koffer?.payload ?? null,
        kind: meta?.kind || koffer?.kind || 'chat',
      };
    }

    // Fall B: Reguläre Datei oder Ordner an Ursprungsort wiederherstellen
    const zielRel =
      meta?.originalRelPath && !meta.originalRelPath.startsWith('.os-objects/')
        ? meta.originalRelPath
        : `Dokumente/${sauberName}`;
    const { absPath: targetAbs, root } = aufloeser(zielRel);
    fs.mkdirSync(path.dirname(targetAbs), { recursive: true });
    const finalAbs = fs.existsSync(targetAbs)
      ? path.join(path.dirname(targetAbs), `Wiederhergestellt-${path.basename(targetAbs)}`)
      : targetAbs;

    fs.renameSync(quelle, finalAbs);
    delete manifest[sauberName];
    this.speichereManifest(manifest, userId);
    this.loescheFreeDesktopTrashInfo(infoDir, sauberName);

    return {
      restoredRelPath: path.relative(root, finalAbs).replace(/\\/g, '/'),
      kind: meta?.kind || 'file',
    };
  }

  public listePapierkorb(userId?: string): { count: number; totalBytes: number; items: OsTrashEintrag[] } {
    const { trashDir } = this.loeseHeimatAuf(userId);
    const manifest = this.ladeManifest(userId);
    const items: OsTrashEintrag[] = [];
    let totalBytes = 0;

    if (fs.existsSync(trashDir)) {
      for (const ent of fs.readdirSync(trashDir, { withFileTypes: true })) {
        if (ent.name.startsWith('.')) continue;
        const voll = path.join(trashDir, ent.name);
        try {
          const st = fs.statSync(voll);
          const m = manifest[ent.name];
          const sizeBytes = ent.isDirectory() ? 0 : st.size;
          totalBytes += sizeBytes;
          items.push({
            trashName: ent.name,
            originalRelPath: m?.originalRelPath || `Dokumente/${ent.name}`,
            deletedAt: m?.deletedAt || st.mtimeMs,
            kind: m?.kind || (ent.name.endsWith('.mxtrash.json') ? 'chat' : ent.isDirectory() ? 'folder' : 'file'),
            title: m?.title || ent.name,
            sizeBytes,
          });
        } catch {
          // Ignoriere
        }
      }
    }

    items.sort((a, b) => b.deletedAt - a.deletedAt);
    return { count: items.length, totalBytes, items };
  }

  public leerePapierkorb(userId?: string): number {
    const { trashDir, infoDir } = this.loeseHeimatAuf(userId);
    let entfernt = 0;
    if (fs.existsSync(trashDir)) {
      for (const name of fs.readdirSync(trashDir)) {
        if (name.startsWith('.')) continue;
        fs.rmSync(path.join(trashDir, name), { recursive: true, force: true });
        this.loescheFreeDesktopTrashInfo(infoDir, name);
        entfernt += 1;
      }
    }
    this.speichereManifest({}, userId);
    return entfernt;
  }

  public bereinigeAbgelaufeneAlleBenutzer(maxAlterMs = 30 * 24 * 60 * 60 * 1000): number {
    const jetzt = Date.now();
    let entferntGesamt = 0;
    const uebersicht = osBenutzerEngine.holeUebersicht();

    for (const b of uebersicht.benutzer) {
      const { trashDir, infoDir } = this.loeseHeimatAuf(b.id);
      const manifest = this.ladeManifest(b.id);
      let geaendert = false;

      if (!fs.existsSync(trashDir)) continue;
      for (const name of fs.readdirSync(trashDir)) {
        if (name.startsWith('.')) continue;
        const voll = path.join(trashDir, name);
        try {
          const st = fs.statSync(voll);
          const geloeschtAm = manifest[name]?.deletedAt ?? st.mtimeMs;
          if (jetzt - geloeschtAm >= maxAlterMs) {
            fs.rmSync(voll, { recursive: true, force: true });
            this.loescheFreeDesktopTrashInfo(infoDir, name);
            if (manifest[name]) {
              delete manifest[name];
              geaendert = true;
            }
            entferntGesamt += 1;
          }
        } catch {
          // Ignoriere
        }
      }
      if (geaendert) {
        this.speichereManifest(manifest, b.id);
      }
    }
    return entferntGesamt;
  }
}

export const osTrashEngine = new OsTrashEngine();
