import { defaultOsBenutzerDomain } from '../os/OsBenutzerDomain';
import { defaultOsLinuxWerkzeugeClient } from '../os/OsLinuxWerkzeugeClient';
import { modelRegistry } from '../models/ModelRegistry';
import type {
  KiHardwareKontext,
  KiKlangprobeErgebnis,
  KiPullStatusSnapshot,
  OllamaLaufzeitMetrik,
} from './KiAnforderungsProfil';

const LEERE_HARDWARE: KiHardwareKontext = {
  gpuErkannt: false,
  gpuModell: '',
  vramGesamtGb: 0,
  vramBelegtGb: 0,
  ramGesamtGb: 0,
  ollamaErreichbar: false,
  ollamaModelle: [],
};

/**
 * OOP-Client für Live-Hardware-/VRAM-Messung, 3-Sekunden-Klangprobe und 1-Klick-Ollama-Download.
 */
export class OsKiOrchesterClient {
  private letzterKontext: KiHardwareKontext = LEERE_HARDWARE;
  private readonly listeners = new Set<() => void>();

  private headers(json = true): Record<string, string> {
    return {
      ...defaultOsBenutzerDomain.gibAuthHeaders(json),
      'X-Requested-With': 'Matrixel',
    };
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const l of this.listeners) l();
  }

  public gibHardwareKontext(): KiHardwareKontext {
    return this.letzterKontext;
  }

  public async aktualisiereHardwareUndInventar(ollamaBaseUrl?: string): Promise<KiHardwareKontext> {
    try {
      const qs = ollamaBaseUrl ? '?baseUrl=' + encodeURIComponent(ollamaBaseUrl) : '';
      const [taskSnap, invRes] = await Promise.all([
        defaultOsLinuxWerkzeugeClient.leseTasks().catch(() => null),
        fetch('/api/os/orchester/ollama-inventory' + qs, {
          headers: this.headers(false),
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);

      const vramGesamtGb = taskSnap?.gpu?.vramGesamtMb
        ? Math.round((taskSnap.gpu.vramGesamtMb / 1024) * 10) / 10
        : 0;
      const vramBelegtGb = taskSnap?.gpu?.vramBelegtMb
        ? Math.round((taskSnap.gpu.vramBelegtMb / 1024) * 10) / 10
        : 0;
      const ramGesamtGb = taskSnap?.ramGesamtMb
        ? Math.round((taskSnap.ramGesamtMb / 1024) * 10) / 10
        : 0;

      const ollamaModelle: OllamaLaufzeitMetrik[] = Array.isArray(invRes?.modelle)
        ? invRes.modelle
        : [];

      this.letzterKontext = {
        gpuErkannt: Boolean(taskSnap?.gpu?.erkannt),
        gpuModell: String(taskSnap?.gpu?.modell || ''),
        vramGesamtGb,
        vramBelegtGb,
        ramGesamtGb,
        ollamaErreichbar: Boolean(invRes?.erreichbar),
        ollamaModelle,
      };
      this.notify();
    } catch {
      // Behalte letzten Snapshot
    }
    return this.letzterKontext;
  }

  public async starteKlangprobe(params: {
    modellKey: string;
    prompt: string;
    ollamaBaseUrl?: string;
  }): Promise<KiKlangprobeErgebnis> {
    const entry = modelRegistry.resolveEntry(params.modellKey);
    const modelId = entry ? entry.modelId : params.modellKey.replace(/^[a-z-]+::/i, '');

    if (!entry || entry.source === 'local' || params.modellKey.startsWith('ollama::')) {
      try {
        const res = await fetch('/api/os/orchester/soundcheck', {
          method: 'POST',
          headers: this.headers(true),
          body: JSON.stringify({
            baseUrl: params.ollamaBaseUrl,
            model: modelId,
            prompt: params.prompt,
          }),
        });
        const j = (await res.json()) as KiKlangprobeErgebnis;
        return j;
      } catch (err) {
        return {
          ok: false,
          antwort: '',
          dauerMs: 0,
          tokensProSekunde: null,
          fehler: err instanceof Error ? err.message : 'Verbindungsfehler',
        };
      }
    }

    // Cloud-Bereitschafts-Ping (ohne unnötige Token-Kosten)
    const start = Date.now();
    try {
      await fetch('/api/os/models/capabilities', { headers: this.headers(false) });
      return {
        ok: true,
        antwort: '☁️ ' + entry.providerLabel + ' · ' + entry.displayName + ' ✓',
        dauerMs: Date.now() - start,
        tokensProSekunde: null,
      };
    } catch {
      return {
        ok: false,
        antwort: '',
        dauerMs: Date.now() - start,
        tokensProSekunde: null,
        fehler: 'Offline',
      };
    }
  }

  public async starteOllamaDownload(
    modellTag: string,
    ollamaBaseUrl?: string
  ): Promise<KiPullStatusSnapshot> {
    const res = await fetch('/api/os/orchester/pull', {
      method: 'POST',
      headers: this.headers(true),
      body: JSON.stringify({ model: modellTag, baseUrl: ollamaBaseUrl }),
    });
    const j = (await res.json()) as { status: KiPullStatusSnapshot };
    return j.status;
  }

  public async leseDownloadStatus(): Promise<KiPullStatusSnapshot | null> {
    try {
      const res = await fetch('/api/os/orchester/pull-status', { headers: this.headers(false) });
      if (!res.ok) return null;
      const j = (await res.json()) as { status?: KiPullStatusSnapshot };
      return j.status || null;
    } catch {
      return null;
    }
  }
}

export const defaultOsKiOrchesterClient = new OsKiOrchesterClient();
