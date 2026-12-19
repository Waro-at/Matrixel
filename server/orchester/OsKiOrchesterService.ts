import type { Request } from 'express';

export interface ServerOllamaModelMetric {
  name: string;
  sizeBytes: number;
  vramLoadedBytes: number;
  family: string;
  families: string[];
  parameterSize: string;
  quantization: string;
}

export interface ServerOllamaPullStatus {
  aktiv: boolean;
  modell: string;
  statusText: string;
  geladenBytes: number;
  gesamtBytes: number;
  prozent: number;
  fertig: boolean;
  fehler: string | null;
  aktualisiertAm: number;
}

/**
 * OOP-Orchester-Dienst für echtes lokales Ollama-Inventar (/api/tags + /api/ps),
 * 3-Sekunden-Klangproben (/api/generate) und 1-Klick-Modell-Downloads (/api/pull)
 * komplett ohne hartcodierte Modell-Konstanten.
 */
export class OsKiOrchesterService {
  private pullStatus: ServerOllamaPullStatus = {
    aktiv: false,
    modell: '',
    statusText: '',
    geladenBytes: 0,
    gesamtBytes: 0,
    prozent: 0,
    fertig: false,
    fehler: null,
    aktualisiertAm: Date.now(),
  };

  private bereinigeBasisUrl(rawUrl?: string): string {
    const basis = String(rawUrl || process.env.OLLAMA_HOST || 'http://127.0.0.1:11434')
      .trim()
      .replace(/\/+$/, '');
    try {
      const parsed = new URL(basis.startsWith('http') ? basis : 'http://' + basis);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        return 'http://127.0.0.1:11434';
      }
      return parsed.origin;
    } catch {
      return 'http://127.0.0.1:11434';
    }
  }

  public async leseOllamaInventar(rawBaseUrl?: string): Promise<{
    erreichbar: boolean;
    baseUrl: string;
    modelle: ServerOllamaModelMetric[];
  }> {
    const baseUrl = this.bereinigeBasisUrl(rawBaseUrl);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);

    try {
      const [tagsRes, psRes] = await Promise.all([
        fetch(baseUrl + '/api/tags', { signal: ctrl.signal }),
        fetch(baseUrl + '/api/ps', { signal: ctrl.signal }).catch(() => null),
      ]);
      clearTimeout(timer);

      if (!tagsRes.ok) {
        return { erreichbar: false, baseUrl, modelle: [] };
      }

      const tagsJson = (await tagsRes.json()) as {
        models?: Array<{
          name?: string;
          size?: number;
          details?: {
            family?: string;
            families?: string[];
            parameter_size?: string;
            quantization_level?: string;
          };
        }>;
      };

      const vramMap = new Map<string, number>();
      if (psRes && psRes.ok) {
        const psJson = (await psRes.json()) as {
          models?: Array<{ name?: string; size_vram?: number; size?: number }>;
        };
        for (const m of psJson.models || []) {
          if (m.name) {
            vramMap.set(m.name.toLowerCase(), Number(m.size_vram || m.size || 0));
          }
        }
      }

      const modelle: ServerOllamaModelMetric[] = (tagsJson.models || [])
        .filter((m) => Boolean(m.name))
        .map((m) => {
          const name = String(m.name || '');
          const details = m.details || {};
          return {
            name,
            sizeBytes: Number(m.size || 0),
            vramLoadedBytes: vramMap.get(name.toLowerCase()) || 0,
            family: String(details.family || ''),
            families: Array.isArray(details.families) ? details.families.map(String) : [],
            parameterSize: String(details.parameter_size || ''),
            quantization: String(details.quantization_level || ''),
          };
        });

      return { erreichbar: true, baseUrl, modelle };
    } catch {
      clearTimeout(timer);
      return { erreichbar: false, baseUrl, modelle: [] };
    }
  }

  public async fuehreKlangprobeAus(params: {
    baseUrl?: string;
    model: string;
    prompt: string;
  }): Promise<{
    ok: boolean;
    antwort: string;
    dauerMs: number;
    tokensProSekunde: number | null;
    fehler?: string;
  }> {
    const baseUrl = this.bereinigeBasisUrl(params.baseUrl);
    const model = String(params.model || '').replace(/^ollama::/i, '').trim();
    const prompt = String(params.prompt || '').trim();
    if (!model || !prompt) {
      return { ok: false, antwort: '', dauerMs: 0, tokensProSekunde: null, fehler: 'Modell fehlt' };
    }

    const start = Date.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 18000);

    try {
      const res = await fetch(baseUrl + '/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          model,
          prompt,
          stream: false,
          options: {
            num_predict: 42,
            temperature: 0.25,
          },
        }),
      });
      clearTimeout(timer);
      const dauerMs = Date.now() - start;

      if (!res.ok) {
        return {
          ok: false,
          antwort: '',
          dauerMs,
          tokensProSekunde: null,
          fehler: 'HTTP ' + res.status,
        };
      }

      const data = (await res.json()) as {
        response?: string;
        eval_count?: number;
        eval_duration?: number;
      };

      let tps: number | null = null;
      if (data.eval_count && data.eval_duration && data.eval_duration > 0) {
        tps = Math.round((data.eval_count / (data.eval_duration / 1e9)) * 10) / 10;
      }

      return {
        ok: true,
        antwort: String(data.response || '').trim().slice(0, 220),
        dauerMs,
        tokensProSekunde: tps,
      };
    } catch (err) {
      clearTimeout(timer);
      return {
        ok: false,
        antwort: '',
        dauerMs: Date.now() - start,
        tokensProSekunde: null,
        fehler: err instanceof Error ? err.message : 'Verbindungsfehler',
      };
    }
  }

  public async fuehreMusikerAuftragAus(params: {
    baseUrl?: string;
    role?: string;
    model?: string;
    scoreSheet: string;
    inputText?: string;
    maxTokens?: number;
  }): Promise<{
    ok: boolean;
    modelUsed: string;
    role: string;
    antwort: string;
    dauerMs: number;
    fehler?: string;
  }> {
    const baseUrl = this.bereinigeBasisUrl(params.baseUrl);
    const role = String(params.role || 'hausgeist').trim();
    const notenblatt = String(params.scoreSheet || '').trim().slice(0, 2400);
    const material = String(params.inputText || '').trim().slice(0, 10000);
    if (!notenblatt) {
      return {
        ok: false,
        modelUsed: '',
        role,
        antwort: '',
        dauerMs: 0,
        fehler: 'Kein Mini-Notenblatt (scoreSheet) angegeben.',
      };
    }

    let wunschModell = String(params.model || '')
      .replace(/^ollama::/i, '')
      .replace(/^lmstudio::/i, '')
      .trim();

    const inv = await this.leseOllamaInventar(baseUrl);
    if (!inv.erreichbar || inv.modelle.length === 0) {
      return {
        ok: false,
        modelUsed: wunschModell,
        role,
        antwort: '',
        dauerMs: 0,
        fehler: 'Kein lokaler Ollama-Musiker erreichbar (' + baseUrl + ').',
      };
    }

    const nichtEmbedding = inv.modelle.filter(
      (m) => !/embed|bge|nomic-embed/i.test(m.name)
    );
    const pool = nichtEmbedding.length > 0 ? nichtEmbedding : inv.modelle;
    const exakt = wunschModell
      ? pool.find((m) => m.name.toLowerCase() === wunschModell.toLowerCase())
      : undefined;
    const warm = pool.find((m) => m.vramLoadedBytes > 0);
    const zielModell = exakt?.name || warm?.name || pool[0].name;

    const rollenStil: Record<string, string> = {
      zoellner:
        'Du bist der lokale Datenschutz-Zöllner im Matrixel-Orchester. Antworte extrem knapp, präzise und schütze private Daten.',
      gedaechtnis:
        'Du bist der lokale Gedächtnis-Pfleger im Matrixel-Orchester. Verdichte und strukturiere Fakten verlustfrei und kompakt.',
      baumeister:
        'Du bist der lokale Baumeister & Code-Lotse im Matrixel-Orchester. Liefere sauberen, typensicheren Code oder technische Analysen ohne Floskeln.',
      bibliothekar:
        'Du bist der lokale Haus-Bibliothekar im Matrixel-Orchester. Ordne und extrahiere die gefragten Kernpunkte sachlich.',
      hausgeist:
        'Du bist der flinke lokale Hausgeist im Matrixel-Orchester. Erledige das Mini-Notenblatt des Dirigenten direkt und präzise.',
    };

    const sysText = rollenStil[role] || rollenStil.hausgeist;
    const userPayload = material
      ? 'Mini-Notenblatt vom Dirigenten:\n' + notenblatt + '\n\nArbeitsmaterial:\n' + material
      : notenblatt;
    const maxPredict = Math.max(64, Math.min(1200, Number(params.maxTokens) || 512));

    const start = Date.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 35000);
    try {
      let res = await fetch(baseUrl + '/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          model: zielModell,
          stream: false,
          think: false,
          messages: [
            { role: 'system', content: sysText },
            { role: 'user', content: userPayload },
          ],
          options: { temperature: 0.2, num_predict: maxPredict },
        }),
      });

      let antwort = '';
      if (res.ok) {
        const j = (await res.json()) as { message?: { content?: string } };
        antwort = String(j.message?.content || '').trim();
      }
      if (!res.ok || !antwort) {
        res = await fetch(baseUrl + '/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            model: zielModell,
            stream: false,
            messages: [
              { role: 'system', content: sysText },
              { role: 'user', content: userPayload },
            ],
            options: { temperature: 0.2, num_predict: maxPredict },
          }),
        });
        if (!res.ok) {
          clearTimeout(timer);
          return {
            ok: false,
            modelUsed: zielModell,
            role,
            antwort: '',
            dauerMs: Date.now() - start,
            fehler: 'Ollama HTTP ' + res.status,
          };
        }
        const j2 = (await res.json()) as { message?: { content?: string } };
        antwort = String(j2.message?.content || '').trim();
      }
      clearTimeout(timer);
      antwort = antwort.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      return {
        ok: true,
        modelUsed: zielModell,
        role,
        antwort: antwort.slice(0, 6000),
        dauerMs: Date.now() - start,
      };
    } catch (err) {
      clearTimeout(timer);
      return {
        ok: false,
        modelUsed: zielModell,
        role,
        antwort: '',
        dauerMs: Date.now() - start,
        fehler: err instanceof Error ? err.message : 'Lokaler Musiker nicht erreichbar',
      };
    }
  }

  public gibPullStatus(): ServerOllamaPullStatus {
    return { ...this.pullStatus };
  }

  public starteModellDownload(params: { baseUrl?: string; model: string }): ServerOllamaPullStatus {
    const baseUrl = this.bereinigeBasisUrl(params.baseUrl);
    const model = String(params.model || '').replace(/^ollama::/i, '').trim();
    if (!model || !/^[a-zA-Z0-9._:/-]+$/.test(model)) {
      this.pullStatus = {
        aktiv: false,
        modell: model,
        statusText: '',
        geladenBytes: 0,
        gesamtBytes: 0,
        prozent: 0,
        fertig: false,
        fehler: 'Ungültiger Modell-Tag',
        aktualisiertAm: Date.now(),
      };
      return this.gibPullStatus();
    }

    if (this.pullStatus.aktiv) {
      return this.gibPullStatus();
    }

    this.pullStatus = {
      aktiv: true,
      modell: model,
      statusText: 'Verbinde mit Ollama…',
      geladenBytes: 0,
      gesamtBytes: 0,
      prozent: 1,
      fertig: false,
      fehler: null,
      aktualisiertAm: Date.now(),
    };

    void this.verfolgePullStream(baseUrl, model);
    return this.gibPullStatus();
  }

  private async verfolgePullStream(baseUrl: string, model: string): Promise<void> {
    try {
      const res = await fetch(baseUrl + '/api/pull', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: model, stream: true }),
      });

      if (!res.ok || !res.body) {
        this.pullStatus = {
          ...this.pullStatus,
          aktiv: false,
          fehler: 'Download fehlgeschlagen (HTTP ' + res.status + ')',
          aktualisiertAm: Date.now(),
        };
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const evt = JSON.parse(trimmed) as {
              status?: string;
              completed?: number;
              total?: number;
              error?: string;
            };
            if (evt.error) {
              this.pullStatus = {
                ...this.pullStatus,
                aktiv: false,
                fehler: evt.error,
                aktualisiertAm: Date.now(),
              };
              return;
            }
            const total = Number(evt.total || this.pullStatus.gesamtBytes || 0);
            const completed = Number(evt.completed || this.pullStatus.geladenBytes || 0);
            const prozent =
              total > 0 ? Math.min(99, Math.max(1, Math.round((completed / total) * 100))) : this.pullStatus.prozent;
            this.pullStatus = {
              aktiv: true,
              modell: model,
              statusText: String(evt.status || 'Lade…'),
              geladenBytes: completed,
              gesamtBytes: total,
              prozent,
              fertig: false,
              fehler: null,
              aktualisiertAm: Date.now(),
            };
          } catch {
            // Teilzeile ignorieren
          }
        }
      }

      this.pullStatus = {
        ...this.pullStatus,
        aktiv: false,
        statusText: 'Bereit',
        prozent: 100,
        fertig: true,
        fehler: null,
        aktualisiertAm: Date.now(),
      };
    } catch (err) {
      this.pullStatus = {
        ...this.pullStatus,
        aktiv: false,
        fehler: err instanceof Error ? err.message : 'Download abgebrochen',
        aktualisiertAm: Date.now(),
      };
    }
  }

  public leseBasisUrlAusRequest(req: Request): string | undefined {
    const q = typeof req.query.baseUrl === 'string' ? req.query.baseUrl : undefined;
    const b = req.body && typeof req.body.baseUrl === 'string' ? req.body.baseUrl : undefined;
    return b || q;
  }
}

export const defaultOsKiOrchesterService = new OsKiOrchesterService();
