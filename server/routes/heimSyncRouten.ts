import type { Express, Request, Response } from 'express';
import { localBlockSyncDaemon } from '../chatDb/MxLocalBlockSyncDaemon';
import { getGeminiClient } from '../llmServerHelpers.ts';
import { defaultOsKiStimmbuchDateiDienst } from '../orchester/OsKiStimmbuchDateiDienst.ts';
import { heimSyncBlockHubEngine, type BlockHubPushPacket } from '../sync/HeimSyncBlockHubEngine.ts';
import { heimSyncEchtzeitHub } from '../sync/HeimSyncEchtzeitHub.ts';

export function registriereHeimSyncUndSkizzenRouten(app: Express): void {
  app.use('/api/home-sync/v2', (req: Request, res: Response, next) => {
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

  const pruefeHeimSyncSchluessel = (req: Request, res: Response): boolean => {
    const expectedToken = (process.env.MATRIXEL_HOME_SYNC_KEY || '').trim();
    if (!expectedToken) return true;
    const queryKey = typeof req.query.apikey === 'string' ? req.query.apikey : '';
    const provided = String(req.headers.apikey || req.headers.authorization || queryKey || '')
      .replace(/^Bearer\s+/i, '')
      .trim();
    if (provided !== expectedToken) {
      res.status(401).json({ ok: false, message: 'Ungültiger Heim-Sync-Schlüssel.' });
      return false;
    }
    return true;
  };

  const isLoopbackReq = (req: Request): boolean => {
    const ip = String(req.ip || req.socket?.remoteAddress || '');
    return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
  };

  localBlockSyncDaemon.startBackgroundLoop();

  app.get('/api/home-sync/v2/status', (_req: Request, res: Response) => {
    res.json(heimSyncBlockHubEngine.getHubStatus());
  });

  app.get('/api/home-sync/v2/events', (req: Request, res: Response) => {
    if (!pruefeHeimSyncSchluessel(req, res)) return;
    heimSyncEchtzeitHub.verbindeClient(req, res);
  });

  app.get('/api/home-sync/v2/delta', (req: Request, res: Response) => {
    if (!pruefeHeimSyncSchluessel(req, res)) return;
    const ownerId = typeof req.query.owner_id === 'string' ? req.query.owner_id.trim() : '';
    if (!ownerId) {
      res.status(400).json({ ok: false, message: 'owner_id fehlt.' });
      return;
    }
    const sinceSeq = Number(req.query.since_seq ?? 0);
    const limit = Number(req.query.limit ?? 800);
    const chatId = typeof req.query.chat_id === 'string' ? req.query.chat_id.trim() : undefined;
    const rawTypes = typeof req.query.types === 'string' ? req.query.types.trim() : '';
    const parsedTypes = rawTypes
      ? new Set(
          rawTypes
            .split(',')
            .map((t) => t.trim())
            .filter((t): t is 'chats' | 'komp' | 'blocks' => t === 'chats' || t === 'komp' || t === 'blocks')
        )
      : undefined;
    const types = parsedTypes && parsedTypes.size > 0 ? parsedTypes : undefined;
    res.json(heimSyncBlockHubEngine.pullDelta(ownerId, sinceSeq, limit, { chatId, types }));
  });

  app.post('/api/home-sync/v2/push', (req: Request, res: Response) => {
    if (!pruefeHeimSyncSchluessel(req, res)) return;
    const body = (req.body || {}) as BlockHubPushPacket;
    const ownerId = typeof body.ownerId === 'string' ? body.ownerId.trim() : '';
    if (!ownerId) {
      res.status(400).json({ ok: false, message: 'ownerId fehlt.' });
      return;
    }
    const result = heimSyncBlockHubEngine.pushPacket(body);
    for (const ev of result.sseEvents) {
      heimSyncEchtzeitHub.sendeZeilenImpulse(ev.table, ev.eventType, [ev.row]);
    }
    res.json({
      ok: true,
      ownerId: result.ownerId,
      currentSeq: result.currentSeq,
      writtenChats: result.writtenChats,
      writtenBlocks: result.writtenBlocks,
      writtenKompBlocks: result.writtenKompBlocks,
    });
  });

  app.get('/api/home-sync/v2/seals', (req: Request, res: Response) => {
    if (!pruefeHeimSyncSchluessel(req, res)) return;
    const rawIds = typeof req.query.owner_ids === 'string' ? req.query.owner_ids : '';
    const ownerIds = rawIds
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);
    const seals: Record<string, ReturnType<typeof heimSyncBlockHubEngine.getRoomSeal>> = {};
    for (const oid of ownerIds) {
      seals[oid] = heimSyncBlockHubEngine.getRoomSeal(oid);
    }
    res.json({ ok: true, seals });
  });

  app.post('/api/home-sync/v2/seals', (req: Request, res: Response) => {
    if (!pruefeHeimSyncSchluessel(req, res)) return;
    const { ownerId, keyId, canaryCipher, forceOverwrite } = (req.body || {}) as {
      ownerId?: string;
      keyId?: string;
      canaryCipher?: string;
      forceOverwrite?: boolean;
    };
    const out = heimSyncBlockHubEngine.upsertRoomSeal({
      ownerId: String(ownerId || ''),
      keyId: String(keyId || ''),
      canaryCipher: String(canaryCipher || ''),
      forceOverwrite: Boolean(forceOverwrite),
    });
    if (out.conflict) {
      res.status(409).json(out);
      return;
    }
    res.json(out);
  });

  app.get('/api/home-sync/v2/client-status', (_req: Request, res: Response) => {
    res.json(localBlockSyncDaemon.getStatus());
  });

  app.get('/api/home-sync/v2/client-seals', async (_req: Request, res: Response) => {
    const snap = await localBlockSyncDaemon.fetchPiSealsSnapshot();
    res.json(snap);
  });

  app.post('/api/home-sync/v2/client-sync-now', async (req: Request, res: Response) => {
    if (!isLoopbackReq(req) && !pruefeHeimSyncSchluessel(req, res)) return;
    const rounds = Math.min(200, Math.max(1, Number(req.body?.maxRounds ?? 60)));
    const st = await localBlockSyncDaemon.triggerSyncNow(rounds);
    res.json(st);
  });

  app.post('/api/home-sync/v2/local-keyring', async (req: Request, res: Response) => {
    if (!isLoopbackReq(req)) {
      res
        .status(403)
        .json({ ok: false, message: 'Schlüssel-Ablage ist strikt auf 127.0.0.1 beschränkt.' });
      return;
    }
    const { personalKey, houseKey, userId, forceOverwriteSeals } = (req.body || {}) as {
      personalKey?: string;
      houseKey?: string;
      userId?: string;
      forceOverwriteSeals?: boolean;
    };
    const saved = localBlockSyncDaemon.saveLocalE2eeKeys({ personalKey, houseKey, userId });
    if (saved.ok) {
      const st = localBlockSyncDaemon.getStatus();
      if (forceOverwriteSeals) {
        if (personalKey?.trim()) {
          await localBlockSyncDaemon.sealRoomOnPi({
            ownerId: st.personalOwnerId,
            passphrase: personalKey.trim(),
            forceOverwrite: true,
          });
        }
        if (houseKey?.trim()) {
          await localBlockSyncDaemon.sealRoomOnPi({
            ownerId: st.familyOwnerId,
            passphrase: houseKey.trim(),
            forceOverwrite: true,
          });
        }
      }
      void localBlockSyncDaemon.triggerSyncNow(60);
    }
    res.json({ ...saved, status: localBlockSyncDaemon.getStatus() });
  });

  app.post('/api/whiteboard/reflect', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ ok: false, error: 'Kein Server-Gemini-Key konfiguriert.' });
      return;
    }
    const { prompt, mimeType, base64Data } = (req.body || {}) as {
      prompt?: string;
      mimeType?: string;
      base64Data?: string;
    };
    if (!prompt || !base64Data) {
      res.status(400).json({ ok: false, error: 'Bild oder Prompt fehlt.' });
      return;
    }
    const liveModelle = await defaultOsKiStimmbuchDateiDienst.ladeLiveGeminiInventar();
    const candidates = liveModelle
      .filter((m) => !m.isImage && !m.isTts && !m.isSpecialNonChat)
      .map((m) => m.id)
      .slice(0, 3);
    if (candidates.length === 0) {
      res.status(503).json({ ok: false, error: 'Keine aktiven Gemini-Modelle verfügbar.' });
      return;
    }
    let lastErr = '';
    for (const model of candidates) {
      try {
        const resp = await ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType: mimeType || 'image/png', data: base64Data } },
                { text: prompt },
              ],
            },
          ],
        });
        const reflection = (resp.text || '').trim();
        if (reflection) {
          res.json({ ok: true, reflection, model });
          return;
        }
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err);
      }
    }
    res.status(500).json({ ok: false, error: lastErr || 'Spiegelung fehlgeschlagen.' });
  });
}
