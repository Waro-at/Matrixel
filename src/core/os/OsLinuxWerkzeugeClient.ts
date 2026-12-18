import { defaultOsBenutzerDomain } from './OsBenutzerDomain';
import { defaultOsBildschirmTastaturEngine } from './OsBildschirmTastaturEngine';
import { defaultOsSudoClient } from './OsSudoClient';
import { defaultOsWeckerUndKlangEngine } from './OsWeckerUndKlangEngine';
import { defaultOsZustandsClient } from './storage/OsZustandsClient';

export interface OsGalerieBild {
  name: string;
  relPath: string;
  ordner: string;
  sizeBytes: number;
  mtimeMs: number;
}

export interface OsTaskSnapshot {
  hostname: string;
  uptimeSekunden: number;
  cpuModell: string;
  cpuKerne: number;
  cpuLoad1m: number;
  cpuProzent: number;
  cpuTempGrad: number | null;
  ramGesamtMb: number;
  ramBelegtMb: number;
  ramProzent: number;
  gpu: {
    erkannt: boolean;
    modell: string;
    auslastungProzent: number;
    vramBelegtMb: number;
    vramGesamtMb: number;
    temperaturGrad?: number;
  };
  prozesse: Array<{
    pid: number;
    name: string;
    cpuProzent: number;
    ramMb: number;
    schuetzenwert: boolean;
  }>;
}

export interface OsLaufwerkeUndTreiberDaten {
  kernelVersion: string;
  laufwerke: Array<{
    name: string;
    pfad: string;
    modell: string;
    bus: string;
    groesseBytes: number;
    wechselmedium: boolean;
    systemPlatte: boolean;
    partitionen: Array<{
      name: string;
      pfad: string;
      groesseBytes: number;
      dateisystem: string;
      label: string;
      mountpunkt: string;
      wechselmedium: boolean;
    }>;
  }>;
  treiber: Array<{
    slot: string;
    kategorie: string;
    geraet: string;
    kernelTreiber: string;
    kernelModule: string;
  }>;
}

/**
 * Zentraler OOP-Client für alle kopflosen Linux-OS-Werkzeuge (Zip, Drucken, Scannen,
 * Netzwerk-Mount, Taskmanager, Laufwerks-/Partitions-Radar & Kernel-Treiber).
 */
export class OsLinuxWerkzeugeClient {
  private headers(json = true): Record<string, string> {
    return {
      ...defaultOsBenutzerDomain.gibAuthHeaders(json),
      'X-Requested-With': 'Matrixel',
    };
  }

  public baueDateiStreamUrl(relPath: string): string {
    const uid = defaultOsBenutzerDomain.gibAktivenBenutzer().id;
    const tok = defaultOsZustandsClient.gibKontext().sessionToken;
    const p = new URLSearchParams({ relPath, mxUser: uid });
    if (tok) p.set('mxSession', tok);
    return `/api/files/stream?${p.toString()}`;
  }

  public async packeZip(relPath: string): Promise<{ ok: boolean; nachricht: string }> {
    const r = await fetch('/api/os/tools/zip', {
      method: 'POST',
      headers: this.headers(true),
      body: JSON.stringify({ relPath }),
    });
    return (await r.json()) as { ok: boolean; nachricht: string };
  }

  public async entpackeArchiv(relPath: string): Promise<{ ok: boolean; nachricht: string }> {
    const r = await fetch('/api/os/tools/unzip', {
      method: 'POST',
      headers: this.headers(true),
      body: JSON.stringify({ relPath }),
    });
    return (await r.json()) as { ok: boolean; nachricht: string };
  }

  public async druckeDatei(relPath: string): Promise<{ ok: boolean; nachricht: string }> {
    const r = await fetch('/api/os/tools/print', {
      method: 'POST',
      headers: this.headers(true),
      body: JSON.stringify({ relPath }),
    });
    return (await r.json()) as { ok: boolean; nachricht: string };
  }

  public async scanneDokument(dir: string, dpi = 200): Promise<{ ok: boolean; nachricht: string }> {
    const r = await fetch('/api/os/tools/scan', {
      method: 'POST',
      headers: this.headers(true),
      body: JSON.stringify({ dir, dpi }),
    });
    return (await r.json()) as { ok: boolean; nachricht: string };
  }

  public async ladeNetzwerkMounts(): Promise<{
    server: Array<{ id: string; name: string; host: string; vorschlagZiel: string; online: boolean; eingehaengtAls?: string }>;
    eingehaengt: Array<{ name: string; relPath: string }>;
  }> {
    const r = await fetch('/api/os/tools/net-mounts', { headers: this.headers(false) });
    const j = await r.json();
    return { server: j.server || [], eingehaengt: j.eingehaengt || [] };
  }

  public async steuereNetzwerkMount(aktion: {
    action: 'mount' | 'unmount';
    name: string;
    source?: string;
  }): Promise<{ ok: boolean; nachricht: string; relPath?: string }> {
    const r = await fetch('/api/os/tools/net-mounts', {
      method: 'POST',
      headers: this.headers(true),
      body: JSON.stringify(aktion),
    });
    return (await r.json()) as { ok: boolean; nachricht: string; relPath?: string };
  }

  public async listeGalerieBilder(): Promise<OsGalerieBild[]> {
    const r = await fetch('/api/os/tools/gallery-images', { headers: this.headers(false) });
    const j = await r.json();
    return Array.isArray(j.bilder) ? j.bilder : [];
  }

  public async leseTasks(): Promise<OsTaskSnapshot | null> {
    const r = await fetch('/api/os/tools/tasks', { headers: this.headers(false), cache: 'no-store' });
    const j = await r.json();
    return j.ok && j.snapshot ? (j.snapshot as OsTaskSnapshot) : null;
  }

  public async beendeProzess(pid: number): Promise<{ ok: boolean; nachricht: string }> {
    const r = await fetch('/api/os/tools/tasks/kill', {
      method: 'POST',
      headers: this.headers(true),
      body: JSON.stringify({ pid }),
    });
    return (await r.json()) as { ok: boolean; nachricht: string };
  }

  public async leseLaufwerkeUndTreiber(): Promise<OsLaufwerkeUndTreiberDaten | null> {
    const r = await fetch('/api/os/tools/disks-drivers', { headers: this.headers(false), cache: 'no-store' });
    const j = await r.json();
    return j.ok ? (j as OsLaufwerkeUndTreiberDaten) : null;
  }

  public readonly sudo = defaultOsSudoClient;
  public readonly wecker = defaultOsWeckerUndKlangEngine;
  public readonly tastatur = defaultOsBildschirmTastaturEngine;

  public async ladeBenutzerUebersicht(): Promise<any> {
    const r = await fetch('/api/os/users', { headers: this.headers(false), cache: 'no-store' });
    return r.json();
  }

  public async speichereBenutzerRechte(daten: Record<string, unknown>): Promise<{ ok?: boolean; fehler?: string }> {
    const r = await fetch('/api/os/users/upsert', { method: 'POST', headers: this.headers(true), body: JSON.stringify(daten) });
    return r.json();
  }

  public async formatiereWechselmedium(
    partPath: string,
    fstype: 'vfat' | 'exfat' | 'ext4',
    label: string
  ): Promise<{ ok: boolean; nachricht: string }> {
    return defaultOsSudoClient.mitSudoWiederholung(`USB/SD formatieren: ${partPath} (${fstype.toUpperCase()})`, async () => {
      const r = await fetch('/api/os/tools/format-usb', {
        method: 'POST',
        headers: this.headers(true),
        body: JSON.stringify({ partPath, fstype, label }),
      });
      return (await r.json()) as { ok: boolean; needSudo?: boolean; nachricht: string };
    });
  }
}

export const defaultOsLinuxWerkzeugeClient = new OsLinuxWerkzeugeClient();
