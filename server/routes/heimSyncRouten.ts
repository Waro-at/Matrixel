import type { Express, Request, Response } from 'express';
import { heimSyncEchtzeitHub } from '../sync/HeimSyncEchtzeitHub.ts';
import {
  heimSyncTresorEngine,
  type HeimSyncAbfrageOptionen,
  type HeimSyncTabelle,
} from '../sync/HeimSyncTresorEngine.ts';
import { getGeminiClient } from '../llmServerHelpers.ts';
import { defaultOsKiStimmbuchDateiDienst } from '../orchester/OsKiStimmbuchDateiDienst.ts';

function lesePostgrestParameter(req: Request): HeimSyncAbfrageOptionen {
  const filters: HeimSyncAbfrageOptionen['filters'] = [];
  const orders: HeimSyncAbfrageOptionen['orders'] = [];
  let limit: number | undefined;
  let offset: number | undefined;

  for (const [key, rawVal] of Object.entries(req.query)) {
    const val = Array.isArray(rawVal) ? String(rawVal[0] ?? '') : String(rawVal ?? '');
    if (key === 'select' || key === 'on_conflict' || key === 'columns') continue;
    if (key === 'limit') {
      const n = Number(val);
      if (Number.isFinite(n) && n > 0) limit = n;
      continue;
    }
    if (key === 'offset') {
      const n = Number(val);
      if (Number.isFinite(n) && n >= 0) offset = n;
      continue;
    }
    if (key === 'order') {
      for (const seg of val.split(',')) {
        const [field, dir] = seg.trim().split('.');
        if (field) {
          orders.push({ field, ascending: (dir || 'asc').toLowerCase() !== 'desc' });
        }
      }
      continue;
    }

    const m = val.match(/^(eq|neq|gt|gte|lt|lte|in)\.(.*)$/);
    if (m) {
      filters.push({
        field: key,
        op: m[1] as HeimSyncAbfrageOptionen['filters'][number]['op'],
        value: m[2],
      });
    }
  }

  const rangeHdr = req.headers.range;
  if (typeof rangeHdr === 'string') {
    const rm = rangeHdr.match(/(\d+)-(\d+)/);
    if (rm) {
      const from = Number(rm[1]);
      const to = Number(rm[2]);
      if (Number.isFinite(from) && Number.isFinite(to) && to >= from) {
        offset = from;
        limit = to - from + 1;
      }
    }
  }

  return { filters, orders, limit, offset };
}

export function registriereHeimSyncUndSkizzenRouten(app: Express): void {
  app.use('/rest/v1', (req: Request, res: Response, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, apikey, Prefer, Range, Range-Unit, X-Client-Info, Accept-Profile, Content-Profile'
    );
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Range-Unit');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    const expectedToken = (process.env.MATRIXEL_HOME_SYNC_KEY || '').trim();
    if (expectedToken) {
      const queryKey = typeof req.query.apikey === 'string' ? req.query.apikey : '';
      const provided = String(req.headers.apikey || req.headers.authorization || queryKey || '')
        .replace(/^Bearer\s+/i, '')
        .trim();
      if (provided !== expectedToken) {
        res.status(401).json({ message: 'Ungültiger Heim-Sync-Schlüssel.' });
        return;
      }
    }
    next();
  });

  const pruefeHeimSyncSchluessel = (req: Request, res: Response): boolean => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, apikey, Prefer, X-Client-Info'
    );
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

  app.get('/api/home-sync/status', (_req: Request, res: Response) => {
    res.json(heimSyncTresorEngine.holeStatus());
  });

  app.post('/api/home-sync/reload', (_req: Request, res: Response) => {
    heimSyncTresorEngine.ladeSpeicherNeu();
    res.json(heimSyncTresorEngine.holeStatus());
  });

  app.get('/api/home-sync/delta', (req: Request, res: Response) => {
    if (!pruefeHeimSyncSchluessel(req, res)) return;
    const ownerId = typeof req.query.owner_id === 'string' ? req.query.owner_id.trim() : '';
    if (!ownerId) {
      res.status(400).json({ ok: false, message: 'owner_id fehlt.' });
      return;
    }
    const sinceSeq = Number(req.query.since_seq ?? 0);
    const limit = Number(req.query.limit ?? 2000);
    const tablesRaw = typeof req.query.tables === 'string' ? req.query.tables : 'all';
    const tables = tablesRaw === 'conversations' || tablesRaw === 'messages' ? tablesRaw : 'all';
    const conversationId =
      typeof req.query.conversation_id === 'string' ? req.query.conversation_id.trim() : undefined;
    res.json(
      heimSyncTresorEngine.holeDeltaSeit(ownerId, sinceSeq, limit, { tables, conversationId })
    );
  });

  app.post('/api/home-sync/push', (req: Request, res: Response) => {
    if (!pruefeHeimSyncSchluessel(req, res)) return;
    const body = (req.body || {}) as {
      ownerId?: string;
      upsertedConversations?: Record<string, unknown>[];
      upsertedMessages?: Record<string, unknown>[];
      deletions?: Array<{
        table: HeimSyncTabelle;
        id: string;
        conversation_id?: string;
        deleted_at?: number;
      }>;
    };
    const ownerId = typeof body.ownerId === 'string' ? body.ownerId.trim() : '';
    if (!ownerId) {
      res.status(400).json({ ok: false, message: 'ownerId fehlt.' });
      return;
    }
    const result = heimSyncTresorEngine.verarbeitePushPaket({
      ownerId,
      upsertedConversations: body.upsertedConversations,
      upsertedMessages: body.upsertedMessages,
      deletions: body.deletions,
    });
    if (result.writtenConversations.length > 0) {
      heimSyncEchtzeitHub.sendeZeilenImpulse('conversations', 'UPSERT', result.writtenConversations);
    }
    if (result.writtenMessages.length > 0) {
      heimSyncEchtzeitHub.sendeZeilenImpulse('messages', 'UPSERT', result.writtenMessages);
    }
    for (const del of result.deletedRows) {
      heimSyncEchtzeitHub.sendeZeilenImpulse(del.table, 'DELETE', [del.row]);
    }
    res.json({
      ok: true,
      ownerId,
      currentSeq: result.currentSeq,
      writtenConversations: result.writtenConversations.length,
      writtenMessages: result.writtenMessages.length,
      deletedCount: result.deletedRows.length,
    });
  });

  app.get('/rest/v1/events', (req: Request, res: Response) => {
    heimSyncEchtzeitHub.verbindeClient(req, res);
  });

  const registriereTabelle = (table: HeimSyncTabelle) => {
    app.get(`/rest/v1/${table}`, (req: Request, res: Response) => {
      const opts = lesePostgrestParameter(req);
      const rows = heimSyncTresorEngine.abfragen(table, opts);
      const accept = String(req.headers.accept || '');
      if (accept.includes('application/vnd.pgrst.object+json')) {
        if (rows.length !== 1) {
          res.status(406).json({
            code: 'PGRST116',
            details: `Results contain ${rows.length} rows`,
            hint: null,
            message: 'JSON object requested, multiple (or no) rows returned',
          });
          return;
        }
        res.json(rows[0]);
        return;
      }
      res.setHeader('Content-Range', `0-${Math.max(0, rows.length - 1)}/${rows.length}`);
      res.json(rows);
    });

    app.post(`/rest/v1/${table}`, (req: Request, res: Response) => {
      const written = heimSyncTresorEngine.speichernOderAktualisieren(table, req.body);
      heimSyncEchtzeitHub.sendeZeilenImpulse(table, 'UPSERT', written);
      res.status(201).json(written);
    });

    app.patch(`/rest/v1/${table}`, (req: Request, res: Response) => {
      const opts = lesePostgrestParameter(req);
      const updated = heimSyncTresorEngine.aendern(table, req.body || {}, opts.filters);
      heimSyncEchtzeitHub.sendeZeilenImpulse(table, 'UPSERT', updated);
      res.json(updated);
    });

    app.delete(`/rest/v1/${table}`, (req: Request, res: Response) => {
      const opts = lesePostgrestParameter(req);
      const deleted = heimSyncTresorEngine.loeschen(table, opts.filters);
      heimSyncEchtzeitHub.sendeZeilenImpulse(table, 'DELETE', deleted);
      res.json([]);
    });
  };

  registriereTabelle('conversations');
  registriereTabelle('messages');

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
    const candidates = liveModelle.filter((m) => !m.isImage && !m.isTts && !m.isSpecialNonChat).map((m) => m.id).slice(0, 3);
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
