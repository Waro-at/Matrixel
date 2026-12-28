import express, { type Express, type Request, type Response } from 'express';
import { localBlockSyncDaemon } from '../chatDb/MxLocalBlockSyncDaemon.ts';
import { getGeminiClient } from '../llmServerHelpers.ts';
import { defaultOsKiStimmbuchDateiDienst } from '../orchester/OsKiStimmbuchDateiDienst.ts';
import { registriereHeimSyncV3Routen } from '../sync/HeimSyncV3Routen.ts';

export function registriereHeimSyncUndSkizzenRouten(app: Express): void {
  // 1. E2EE Hub-Endpunkte (ausschließlich C++20 libmx_core v3)
  registriereHeimSyncV3Routen(app);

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

  // 2. Lokale Daemon-Steuerung (v3 + Kompatibilitäts-Aliase für MeinKontoUndSchluesselStage)
  const registerClientEndpoints = (prefix: string) => {
    app.get(`${prefix}/client-status`, (_req: Request, res: Response) => {
      res.json(localBlockSyncDaemon.getStatus());
    });

    app.get(`${prefix}/client-seals`, async (_req: Request, res: Response) => {
      const snap = await localBlockSyncDaemon.fetchPiSealsSnapshot();
      res.json(snap);
    });

    app.post(`${prefix}/client-sync-now`, express.json({ limit: '64kb' }), async (req: Request, res: Response) => {
      if (!isLoopbackReq(req) && !pruefeHeimSyncSchluessel(req, res)) return;
      const rounds = Math.min(400, Math.max(1, Number(req.body?.maxRounds ?? 120)));
      const st = await localBlockSyncDaemon.triggerSyncNow(rounds);
      res.json(st);
    });

    app.post(`${prefix}/client-config`, express.json({ limit: '64kb' }), async (req: Request, res: Response) => {
      if (!isLoopbackReq(req)) {
        res.status(403).json({ ok: false, message: 'Nur lokal (127.0.0.1) erlaubt.' });
        return;
      }
      const { piLanUrl, piTailscaleUrl, syncUserId } = (req.body || {}) as {
        piLanUrl?: string;
        piTailscaleUrl?: string;
        syncUserId?: string;
      };
      localBlockSyncDaemon.saveLocalSyncConfig({ piLanUrl, piTailscaleUrl, syncUserId });
      void localBlockSyncDaemon.triggerSyncNow(120);
      res.json({ ok: true, status: localBlockSyncDaemon.getStatus() });
    });

    app.post(`${prefix}/local-keyring`, express.json({ limit: '64kb' }), async (req: Request, res: Response) => {
      if (!isLoopbackReq(req)) {
        res.status(403).json({ ok: false, message: 'Schlüssel-Ablage ist strikt auf 127.0.0.1 beschränkt.' });
        return;
      }
      const { personalKey, houseKey, userId, forceOverwriteSeals } = (req.body || {}) as {
        personalKey?: string;
        houseKey?: string;
        userId?: string;
        forceOverwriteSeals?: boolean;
      };
      if (typeof userId === 'string' && userId.trim()) {
        localBlockSyncDaemon.saveLocalSyncConfig({ syncUserId: userId.trim() });
      }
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
        void localBlockSyncDaemon.triggerSyncNow(120);
      }
      res.json({ ...saved, status: localBlockSyncDaemon.getStatus() });
    });
  };

  registerClientEndpoints('/api/home-sync/v3');
  registerClientEndpoints('/api/home-sync/v2');

  localBlockSyncDaemon.startBackgroundLoop();

  // 3. Skizzenatelier KI-Spiegelung (/api/whiteboard/reflect)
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
