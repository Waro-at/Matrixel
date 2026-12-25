import type { Express, Request, Response } from 'express';
import { cloudiaPcPowerEngine } from '../os/CloudiaPcPowerEngine.ts';
import { osSessionEngine } from '../os/OsSessionEngine.ts';

function isAuthorizedForPowerAction(req: Request): boolean {
  const expectedSyncKey = (process.env.MATRIXEL_HOME_SYNC_KEY || '').trim();
  const providedKey = String(req.headers.apikey || req.headers.authorization || '')
    .replace(/^Bearer\s+/i, '')
    .trim();

  if (expectedSyncKey && providedKey === expectedSyncKey) {
    return true;
  }

  const ctx = osSessionEngine.loeseAnfrageKontextAuf(req);
  if (ctx.benutzer.rolle === 'gast') {
    return false;
  }
  // Auf Loopback/Heim-Session für Admin & Mitglied erlaubt, wenn kein fremder Sync-Key erzwungen ist
  if (!expectedSyncKey) {
    return ctx.benutzer.rolle === 'admin' || ctx.benutzer.rolle === 'mitglied';
  }
  return Boolean(ctx.authentifiziertUeberToken && (ctx.benutzer.rolle === 'admin' || ctx.benutzer.rolle === 'mitglied'));
}

export function registerCloudiaPowerRoutes(app: Express): void {
  app.get('/api/cloudia/pc-status', async (req: Request, res: Response) => {
    const targetUrl = typeof req.query.target_url === 'string' ? req.query.target_url : '';
    const status = await cloudiaPcPowerEngine.probeRemotePc(targetUrl);
    res.json(status);
  });

  app.post('/api/cloudia/wake-pc', async (req: Request, res: Response) => {
    if (!isAuthorizedForPowerAction(req)) {
      res.status(403).json({ ok: false, error: 'Keine Berechtigung für Wake-on-LAN.' });
      return;
    }
    const body = (req.body || {}) as { mac?: string; relayWakeUrl?: string };
    const result = await cloudiaPcPowerEngine.wakePc({
      mac: body.mac,
      relayWakeUrl: body.relayWakeUrl,
    });
    res.status(result.ok ? 200 : 502).json(result);
  });

  app.post('/api/cloudia/sleep-pc', async (req: Request, res: Response) => {
    if (!isAuthorizedForPowerAction(req)) {
      res.status(403).json({ ok: false, error: 'Keine Berechtigung für Sleep-off-LAN.' });
      return;
    }
    const body = (req.body || {}) as { pcBaseUrl?: string; syncApiKey?: string; dryRun?: boolean };
    if (!body.pcBaseUrl) {
      res.status(400).json({ ok: false, error: 'pcBaseUrl fehlt.' });
      return;
    }
    const result = await cloudiaPcPowerEngine.sendRemoteSleepOffLan({
      pcBaseUrl: body.pcBaseUrl,
      syncApiKey: body.syncApiKey,
      dryRun: body.dryRun,
    });
    res.status(result.ok ? 200 : result.status).json(result);
  });

  app.post('/api/os/power/sleep', (req: Request, res: Response) => {
    if (!isAuthorizedForPowerAction(req)) {
      res.status(403).json({ ok: false, error: 'Keine Berechtigung für lokalen Ruhezustand.' });
      return;
    }
    const body = (req.body || {}) as { dryRun?: boolean };
    const result = cloudiaPcPowerEngine.scheduleLocalSuspend({ dryRun: Boolean(body.dryRun) });
    res.status(result.ok ? 200 : 403).json(result);
  });
}
