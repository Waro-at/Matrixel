import type { Express, Request, Response } from 'express';
import { heimSyncEchtzeitHub } from './HeimSyncEchtzeitHub';
import { loadMxCoreAddon, resolveHubV3DbPath } from './MxCoreAddonLoader';

function isAuthorized(req: Request): boolean {
  const secret = (process.env.MATRIXEL_HOME_SYNC_KEY || process.env.HEIM_SYNC_SECRET || '').trim();
  if (!secret) return true;
  const apiKey = String(req.headers.apikey || '').trim();
  const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  const qKey =
    typeof req.query.key === 'string'
      ? req.query.key.trim()
      : typeof req.query.apikey === 'string'
        ? req.query.apikey.trim()
        : '';
  return apiKey === secret || auth === secret || qKey === secret;
}

function sendRawJson(res: Response, rawJson: string, fallbackStatus = 200): void {
  res.status(fallbackStatus).type('application/json; charset=utf-8').send(rawJson);
}

function enrichSealsResponse(rawJson: string, singleId?: string): string {
  try {
    const parsed = JSON.parse(rawJson) as {
      ok?: boolean;
      seals?: Record<
        string,
        {
          sealed?: boolean;
          state?: string;
          keyId?: string;
          keyCheckId?: string;
          canaryCipher?: string;
          sampleCipher?: string;
          updatedAtMs?: number;
        }
      >;
    };
    if (!parsed.seals || typeof parsed.seals !== 'object') return rawJson;
    for (const entry of Object.values(parsed.seals)) {
      const sealed = Boolean(entry.sealed || entry.keyId);
      const kid = entry.keyId || entry.keyCheckId || '';
      const canary = entry.canaryCipher || entry.sampleCipher || '';
      entry.sealed = sealed;
      entry.state = sealed ? 'sealed' : 'empty';
      entry.keyId = kid;
      entry.keyCheckId = kid;
      entry.canaryCipher = canary;
      entry.sampleCipher = canary;
    }
    if (singleId && parsed.seals[singleId]) {
      const s = parsed.seals[singleId];
      return JSON.stringify({ ...parsed, ...s });
    }
    return JSON.stringify(parsed);
  } catch {
    return rawJson;
  }
}

export function registriereHeimSyncV3Routen(app: Express): void {
  // Versionsfreier Standard-Pfad (/api/home-sync/*) -> leitet intern auf die aktive libmx_core-Route (Schema v4)
  app.use('/api/home-sync', (req, _res, next) => {
    if (!req.url.startsWith('/v3/') && req.url !== '/v3') {
      req.url = '/v3' + (req.url.startsWith('/') ? req.url : '/' + req.url);
    }
    next();
  });
  app.use('/api/home-sync/v3', (req: Request, res: Response, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, apikey, Prefer, X-Client-Info, Access-Control-Request-Private-Network'
    );
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/home-sync/v3/status', (req: Request, res: Response) => {
    if (!isAuthorized(req)) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    const addon = loadMxCoreAddon();
    if (!addon) {
      res.status(503).json({ ok: false, error: 'mx_core.node nicht verfügbar' });
      return;
    }
    sendRawJson(res, addon.hubStatus(resolveHubV3DbPath()));
  });

  app.post('/api/home-sync/v3/push', (req: Request, res: Response) => {
    if (!isAuthorized(req)) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    const addon = loadMxCoreAddon();
    if (!addon) {
      res.status(503).json({ ok: false, error: 'mx_core.node nicht verfügbar' });
      return;
    }
    const bodyObj = (typeof req.body === 'object' && req.body ? req.body : {}) as {
      userId?: string;
      roomId?: string;
    };
    const bodyStr = typeof req.body === 'string' ? req.body : JSON.stringify(bodyObj);
    const outJson = addon.hubPush(resolveHubV3DbPath(), bodyStr);
    try {
      const parsed = JSON.parse(outJson) as { ok?: boolean; headSeq?: number };
      const owner = String(bodyObj.userId || bodyObj.roomId || '').trim();
      if (parsed.ok && owner) {
        heimSyncEchtzeitHub.sendeZeilenImpulse('conversations', 'UPSERT', [
          { id: 'sync_v3', owner_id: owner, server_seq: Number(parsed.headSeq ?? Date.now()) },
        ]);
      }
    } catch {
      // Ignorieren
    }
    sendRawJson(res, outJson);
  });

  app.get('/api/home-sync/v3/pull', (req: Request, res: Response) => {
    if (!isAuthorized(req)) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    const addon = loadMxCoreAddon();
    if (!addon) {
      res.status(503).json({ ok: false, error: 'mx_core.node nicht verfügbar' });
      return;
    }
    const rawUser =
      (typeof req.query.user_id === 'string' && req.query.user_id) ||
      (typeof req.query.userId === 'string' && req.query.userId) ||
      (typeof req.query.room_id === 'string' && req.query.room_id) ||
      '';
    const userId = rawUser.trim();
    if (!userId) {
      res.status(400).json({ ok: false, error: 'user_id fehlt' });
      return;
    }
    const sinceSeq = Math.max(0, Number(req.query.since_seq ?? 0) || 0);
    const targetSeq = Math.max(0, Number(req.query.target_seq ?? req.query.max_seq ?? 0) || 0);
    const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
    const limit = Math.min(Math.max(Number(req.query.limit ?? 500) || 500, 1), 1000);
    sendRawJson(res, addon.hubPull(resolveHubV3DbPath(), userId, sinceSeq, targetSeq, offset, limit));
  });

  app.get('/api/home-sync/v3/seals', (req: Request, res: Response) => {
    if (!isAuthorized(req)) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    const addon = loadMxCoreAddon();
    if (!addon) {
      res.status(503).json({ ok: false, error: 'mx_core.node nicht verfügbar' });
      return;
    }
    const csv = String(
      req.query.user_ids || req.query.users || req.query.owner_ids || req.query.room_ids || req.query.user_id || ''
    ).trim();
    const rawJson = addon.hubGetSeals(resolveHubV3DbPath(), csv);
    sendRawJson(res, enrichSealsResponse(rawJson));
  });

  app.get('/api/home-sync/v3/seals/:userId', (req: Request, res: Response) => {
    if (!isAuthorized(req)) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    const addon = loadMxCoreAddon();
    if (!addon) {
      res.status(503).json({ ok: false, error: 'mx_core.node nicht verfügbar' });
      return;
    }
    const userId = decodeURIComponent(String(req.params.userId || '')).trim();
    const rawJson = addon.hubGetSeals(resolveHubV3DbPath(), userId);
    sendRawJson(res, enrichSealsResponse(rawJson, userId));
  });

  const handleUpsertSeal = (req: Request, res: Response) => {
    if (!isAuthorized(req)) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    const addon = loadMxCoreAddon();
    if (!addon) {
      res.status(503).json({ ok: false, error: 'mx_core.node nicht verfügbar' });
      return;
    }
    const rawObj =
      typeof req.body === 'string'
        ? (JSON.parse(req.body || '{}') as Record<string, unknown>)
        : ((req.body ?? {}) as Record<string, unknown>);
    const normalized = {
      userId: String(rawObj.userId || rawObj.ownerId || rawObj.roomId || '').trim(),
      keyId: String(rawObj.keyId || rawObj.keyCheckId || '').trim(),
      canaryCipher: String(rawObj.canaryCipher || rawObj.sampleCipher || '').trim(),
      forceOverwrite: Boolean(rawObj.forceOverwrite),
    };
    const outJson = addon.hubUpsertSeal(resolveHubV3DbPath(), JSON.stringify(normalized));
    const isConflict = outJson.includes('"conflict":true') || outJson.includes('"SEAL_MISMATCH"');
    sendRawJson(res, outJson, isConflict ? 409 : 200);
  };
  app.post('/api/home-sync/v3/seals', handleUpsertSeal);
  app.post('/api/home-sync/v3/seal', handleUpsertSeal);

  app.get('/api/home-sync/v3/users', (req: Request, res: Response) => {
    if (!isAuthorized(req)) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    const addon = loadMxCoreAddon();
    if (!addon) {
      res.status(503).json({ ok: false, error: 'mx_core.node nicht verfügbar' });
      return;
    }
    sendRawJson(res, addon.hubListUsers(resolveHubV3DbPath()));
  });

  const handleUpsertUser = (req: Request, res: Response) => {
    if (!isAuthorized(req)) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    const addon = loadMxCoreAddon();
    if (!addon) {
      res.status(503).json({ ok: false, error: 'mx_core.node nicht verfügbar' });
      return;
    }
    const bodyStr = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
    sendRawJson(res, addon.hubUpsertUser(resolveHubV3DbPath(), bodyStr));
  };
  app.post('/api/home-sync/v3/users', handleUpsertUser);
  app.post('/api/home-sync/v3/users/upsert', handleUpsertUser);

  app.get('/api/home-sync/v3/invites', (req: Request, res: Response) => {
    if (!isAuthorized(req)) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    const addon = loadMxCoreAddon();
    if (!addon) {
      res.status(503).json({ ok: false, error: 'mx_core.node nicht verfügbar' });
      return;
    }
    const userId = String(req.query.user_id || req.query.target_user_id || req.query.userId || '').trim();
    sendRawJson(res, addon.hubListInvites(resolveHubV3DbPath(), userId));
  });

  app.get('/api/home-sync/v3/invites/:userId', (req: Request, res: Response) => {
    if (!isAuthorized(req)) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    const addon = loadMxCoreAddon();
    if (!addon) {
      res.status(503).json({ ok: false, error: 'mx_core.node nicht verfügbar' });
      return;
    }
    const userId = decodeURIComponent(String(req.params.userId || '')).trim();
    sendRawJson(res, addon.hubListInvites(resolveHubV3DbPath(), userId));
  });

  app.post('/api/home-sync/v3/invites', (req: Request, res: Response) => {
    if (!isAuthorized(req)) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    const addon = loadMxCoreAddon();
    if (!addon) {
      res.status(503).json({ ok: false, error: 'mx_core.node nicht verfügbar' });
      return;
    }
    const bodyStr = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
    sendRawJson(res, addon.hubCreateInvite(resolveHubV3DbPath(), bodyStr));
  });

  app.post('/api/home-sync/v3/invites/respond', (req: Request, res: Response) => {
    if (!isAuthorized(req)) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    const addon = loadMxCoreAddon();
    if (!addon) {
      res.status(503).json({ ok: false, error: 'mx_core.node nicht verfügbar' });
      return;
    }
    const bodyStr = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
    sendRawJson(res, addon.hubRespondInvite(resolveHubV3DbPath(), bodyStr));
  });

  app.post('/api/home-sync/v3/invites/:inviteId/ack', (req: Request, res: Response) => {
    if (!isAuthorized(req)) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    const addon = loadMxCoreAddon();
    if (!addon) {
      res.status(503).json({ ok: false, error: 'mx_core.node nicht verfügbar' });
      return;
    }
    const inviteId = decodeURIComponent(String(req.params.inviteId || '')).trim();
    const state = String((req.body as { state?: string; inviteState?: string } | undefined)?.inviteState || (req.body as { state?: string } | undefined)?.state || 'accepted').trim();
    sendRawJson(res, addon.hubRespondInvite(resolveHubV3DbPath(), inviteId, state));
  });
}
