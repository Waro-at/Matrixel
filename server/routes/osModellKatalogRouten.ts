import type { Express, Request, Response } from 'express';
import type { CapabilityProviderId } from '../../src/core/models/ModelCapabilityParser.ts';
import type { ServerCatalogProviderId } from '../models/IModelCatalogAdapter.ts';
import { serverModelCatalogEngine } from '../models/ServerModelCatalogEngine.ts';
import { osSessionEngine } from '../os/OsSessionEngine.ts';

const ERLAUBTE_PROVIDER = new Set<ServerCatalogProviderId>([
  'openrouter',
  'gemini',
  'openai',
  'anthropic',
  'mistral',
  'ollama',
]);

function istLokaleLanOderTailscaleIp(ipRoh: string): boolean {
  const ip = ipRoh.replace(/^::ffff:/, '').trim();
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('100.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  return false;
}

export function registriereOsModellKatalogRouten(app: Express): void {
  serverModelCatalogEngine.starteHintergrundDienst();

  app.get('/api/os/models/capabilities', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!istLokaleLanOderTailscaleIp(String(req.socket.remoteAddress || ''))) {
      res.status(403).json({ ok: false, fehler: 'Zugriff verweigert.' });
      return;
    }
    const sinceRevision = Number(req.query.sinceRevision || 0) || 0;
    res.json(serverModelCatalogEngine.gibCapabilitiesDelta(sinceRevision));
  });

  app.get('/api/os/models/catalog', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!istLokaleLanOderTailscaleIp(String(req.socket.remoteAddress || ''))) {
      res.status(403).json({ ok: false, fehler: 'Zugriff verweigert.' });
      return;
    }
    const rohProvider = String(req.query.provider || '').trim().toLowerCase() as ServerCatalogProviderId;
    const filter = ERLAUBTE_PROVIDER.has(rohProvider) ? rohProvider : undefined;
    res.json(serverModelCatalogEngine.gibKatalogUebersicht(filter));
  });

  app.post('/api/os/models/watch', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!istLokaleLanOderTailscaleIp(String(req.socket.remoteAddress || ''))) {
      res.status(403).json({ ok: false, fehler: 'Zugriff verweigert.' });
      return;
    }
    const body = (req.body || {}) as {
      models?: Array<{ provider?: CapabilityProviderId; modelId?: string; endpointUrl?: string }>;
    };
    const sauber = (Array.isArray(body.models) ? body.models : [])
      .filter((m): m is { provider: CapabilityProviderId; modelId: string; endpointUrl?: string } =>
        Boolean(m && typeof m.provider === 'string' && typeof m.modelId === 'string')
      );

    serverModelCatalogEngine.registriereBeobachteteModelle(sauber);
    res.json({ ok: true, registered: sauber.length });
  });

  app.post('/api/os/models/refresh', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!istLokaleLanOderTailscaleIp(String(req.socket.remoteAddress || ''))) {
      res.status(403).json({ ok: false, fehler: 'Zugriff verweigert.' });
      return;
    }
    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    if (!osSessionEngine.hatRolle(kontext, ['admin', 'mitglied'])) {
      res.status(403).json({
        ok: false,
        fehler: 'Modellkatalog-Aktualisierung erfordert Mitglieds- oder Admin-Rechte.',
      });
      return;
    }

    const body = (req.body || {}) as {
      provider?: string;
      ollamaBaseUrl?: string;
    };
    const prov = String(body.provider || '').trim().toLowerCase() as ServerCatalogProviderId;

    if (ERLAUBTE_PROVIDER.has(prov)) {
      await serverModelCatalogEngine.aktualisiereProvider(prov, {
        force: true,
        endpointUrl: prov === 'ollama' ? body.ollamaBaseUrl : undefined,
      });
      res.json(serverModelCatalogEngine.gibKatalogUebersicht(prov));
      return;
    }

    await serverModelCatalogEngine.aktualisiereVeralteteProvider(true);
    res.json(serverModelCatalogEngine.gibKatalogUebersicht());
  });
}
