import path from 'path';
import type { Express, Request, Response } from 'express';
import { Type } from '@google/genai';
import { syncLocalEnvFromFile, hasConfiguredEnvKey, parseAllowedCloudEmails, resolveFirebaseProjectIdForServer, getFirebaseAdminAuth } from '../envAndAuth.ts';

export function registerHealthP2PAndAuthGuard(app: Express): void {
  const buildHealthPayload = () => {
    syncLocalEnvFromFile();
    const allowedEmails = parseAllowedCloudEmails();
    return {
      ok: true,
      geminiConfigured: hasConfiguredEnvKey(process.env.GEMINI_API_KEY, 'MY_GEMINI_API_KEY'),
      openaiConfigured: hasConfiguredEnvKey(process.env.OPENAI_API_KEY),
      anthropicConfigured: hasConfiguredEnvKey(process.env.ANTHROPIC_API_KEY),
      openrouterConfigured: hasConfiguredEnvKey(process.env.OPENROUTER_API_KEY),
      mistralConfigured: hasConfiguredEnvKey(process.env.MISTRAL_API_KEY),
      accessControlRequired: allowedEmails.size > 0,
    };
  };

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json(buildHealthPayload());
  });

  app.get('/api/providers/status', (_req: Request, res: Response) => {
    res.json(buildHealthPayload());
  });

  app.get('/api/config', (_req: Request, res: Response) => {
    syncLocalEnvFromFile();
    const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
    const supabaseAnonKey = (
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      ''
    ).trim();
    res.json({
      supabaseUrl,
      supabaseAnonKey,
    });
  });

  // Ephemeral RAM-only WebRTC / Internet / LAN signaling relay (30s TTL, 0 disk/cloud bytes)
  interface P2PSignalClient {
    peerId: string;
    res: Response;
    connectedAt: number;
  }
  interface EphemeralSignalEntry {
    seq: number;
    ts: number;
    fromPeerId: string;
    toPeerId: string;
    serialized: string;
    payload: Record<string, unknown>;
  }
  const P2P_SIGNAL_TTL_MS = 30_000; // Strict 30-second RAM lifetime
  let p2pSignalSeq = 1;
  const p2pRooms = new Map<
    string,
    {
      clients: Map<string, P2PSignalClient>;
      buffer: EphemeralSignalEntry[];
      updatedAt: number;
    }
  >();
  const P2P_ROOM_ID_REGEX = /^[a-f0-9]{16,64}$/i;
  const P2P_PEER_ID_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;

  const purgeExpiredRoomSignals = (now = Date.now()) => {
    const signalCutoff = now - P2P_SIGNAL_TTL_MS;
    const idleRoomCutoff = now - 5 * 60 * 1000;
    for (const [roomHash, room] of p2pRooms.entries()) {
      if (room.buffer.length > 0) {
        room.buffer = room.buffer.filter((entry) => entry.ts >= signalCutoff);
      }
      if (room.clients.size === 0 && room.buffer.length === 0 && room.updatedAt < idleRoomCutoff) {
        p2pRooms.delete(roomHash);
      }
    }
  };

  setInterval(() => {
    purgeExpiredRoomSignals(Date.now());
  }, 10_000).unref?.();

  const ensureP2PRoom = (roomHash: string) => {
    if (!p2pRooms.has(roomHash) && p2pRooms.size >= 200) {
      const oldestKey = p2pRooms.keys().next().value;
      if (oldestKey) p2pRooms.delete(oldestKey);
    }
    let room = p2pRooms.get(roomHash);
    if (!room) {
      room = { clients: new Map(), buffer: [], updatedAt: Date.now() };
      p2pRooms.set(roomHash, room);
    }
    return room;
  };

  const handleP2PSignalOptions = (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.status(204).end();
  };

  const handleP2PSignalGet = (req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const roomHash = typeof req.query.roomHash === 'string' ? req.query.roomHash.trim() : '';
    const peerId = typeof req.query.peerId === 'string' ? req.query.peerId.trim() : '';
    const mode = typeof req.query.mode === 'string' ? req.query.mode.trim().toLowerCase() : '';
    const sinceSeq =
      typeof req.query.since === 'string' ? Number.parseInt(req.query.since, 10) || 0 : 0;

    if (!P2P_ROOM_ID_REGEX.test(roomHash) || !P2P_PEER_ID_REGEX.test(peerId)) {
      res.status(400).json({ error: 'Ungültige P2P-Signaling-Parameter.' });
      return;
    }

    const now = Date.now();
    purgeExpiredRoomSignals(now);
    const room = ensureP2PRoom(roomHash);
    room.updatedAt = now;

    const matchingBuffered = room.buffer.filter(
      (entry) =>
        entry.seq > sinceSeq &&
        entry.fromPeerId !== peerId &&
        (!entry.toPeerId || entry.toPeerId === peerId)
    );

    const acceptHeader = (req.headers.accept || '').toLowerCase();
    const wantsPoll = mode === 'poll' || (!acceptHeader.includes('text/event-stream') && mode !== 'sse');

    if (wantsPoll && req.path === '/api/p2p-signal') {
      const nextCursor =
        room.buffer.length > 0 ? room.buffer[room.buffer.length - 1]!.seq : sinceSeq;
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        cursor: nextCursor,
        signals: matchingBuffered.map((e) => e.payload),
      });
      return;
    }

    if (!room.clients.has(peerId) && room.clients.size >= 16) {
      res.status(429).json({ error: 'Raum hat die maximale Peer-Anzahl erreicht.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    for (const entry of matchingBuffered) {
      res.write(`data: ${entry.serialized}\n\n`);
    }

    room.clients.set(peerId, { peerId, res, connectedAt: now });

    const keepAlive = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': ping\n\n');
      }
    }, 20_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      const currentRoom = p2pRooms.get(roomHash);
      if (currentRoom) {
        const entry = currentRoom.clients.get(peerId);
        if (entry?.res === res) {
          currentRoom.clients.delete(peerId);
        }
        currentRoom.updatedAt = Date.now();
        if (currentRoom.clients.size === 0 && currentRoom.buffer.length === 0) {
          p2pRooms.delete(roomHash);
        }
      }
    });
  };

  const handleP2PSignalPost = (req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const body = req.body as Record<string, unknown> | null;
    const roomHash = typeof body?.roomHash === 'string' ? body.roomHash.trim() : '';
    const fromPeerId = typeof body?.fromPeerId === 'string' ? body.fromPeerId.trim() : '';
    const toPeerId = typeof body?.toPeerId === 'string' ? body.toPeerId.trim() : '';

    if (!P2P_ROOM_ID_REGEX.test(roomHash) || !P2P_PEER_ID_REGEX.test(fromPeerId) || !body) {
      res.status(400).json({ error: 'Ungültiges P2P-Signalpaket.' });
      return;
    }

    const serialized = JSON.stringify(body);
    if (serialized.length > 262_144) {
      res.status(413).json({ error: 'P2P-Signalpaket zu groß.' });
      return;
    }

    const now = Date.now();
    purgeExpiredRoomSignals(now);
    const room = ensureP2PRoom(roomHash);
    room.updatedAt = now;

    const seq = p2pSignalSeq++;
    room.buffer.push({
      seq,
      ts: now,
      fromPeerId,
      toPeerId,
      serialized,
      payload: body,
    });
    if (room.buffer.length > 96) {
      room.buffer.splice(0, room.buffer.length - 96);
    }

    let delivered = 0;
    for (const [clientPeerId, client] of room.clients.entries()) {
      if (clientPeerId === fromPeerId) continue;
      if (toPeerId && clientPeerId !== toPeerId) continue;
      if (!client.res.writableEnded) {
        client.res.write(`data: ${serialized}\n\n`);
        delivered += 1;
      }
    }

    res.json({ ok: true, seq, delivered });
  };

  app.options('/api/p2p-signal', handleP2PSignalOptions);
  app.get('/api/p2p-signal', handleP2PSignalGet);
  app.post('/api/p2p-signal', handleP2PSignalPost);

  app.options('/api/p2p/signal', handleP2PSignalOptions);
  app.get('/api/p2p/signal', handleP2PSignalGet);
  app.post('/api/p2p/signal', handleP2PSignalPost);

  // Optional Cloud access whitelist: when ALLOWED_CLOUD_USER_EMAILS is configured,
  // verify Firebase ID tokens and only allow whitelisted Google accounts to use /api/* endpoints.
  app.use('/api', async (req: Request, res: Response, next) => {
    if (
      req.path === '/health' ||
      req.path === '/home-sync/status' ||
      req.path.startsWith('/home-sync/') ||
      req.path.startsWith('/os/') ||
      req.path === '/providers/status' ||
      req.path === '/config' ||
      req.path === '/p2p-signal' ||
      req.path === '/p2p/signal' ||
      req.path === '/download-bridge' ||
      req.path.startsWith('/download-bridge/')
    ) {
      next();
      return;
    }

    const allowedEmails = parseAllowedCloudEmails();
    if (allowedEmails.size === 0) {
      next();
      return;
    }

    const projectId = resolveFirebaseProjectIdForServer();
    if (!projectId) {
      console.error(
        '[cloud-auth] ALLOWED_CLOUD_USER_EMAILS gesetzt, aber keine Firebase-Projekt-ID gefunden.'
      );
      res.status(503).json({
        error:
          'Zugriffsschutz aktiv (ALLOWED_CLOUD_USER_EMAILS), aber auf dem Server fehlt die Firebase-Projekt-ID (FIREBASE_PROJECT_ID oder firebase-applet-config.json).',
      });
      return;
    }

    const authHeader = req.header('authorization') || '';
    const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    const idToken = bearerMatch?.[1]?.trim();
    if (!idToken) {
      res.status(401).json({
        error:
          'Dieser Cloud-Server ist geschützt. Bitte melde dich zuerst mit deinem freigegebenen Google-Konto an.',
      });
      return;
    }

    try {
      const decoded = await getFirebaseAdminAuth(projectId).verifyIdToken(idToken);
      const email = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
      if (!email || decoded.email_verified !== true) {
        res.status(403).json({
          error: 'Für diesen Cloud-Server ist ein Google-Konto mit bestätigter E-Mail-Adresse nötig.',
        });
        return;
      }
      if (!allowedEmails.has(email)) {
        res.status(403).json({
          error: `Das Konto (${decoded.email}) ist für diesen Cloud-Server nicht freigegeben.`,
        });
        return;
      }
      next();
    } catch {
      res.status(401).json({
        error: 'Anmeldung abgelaufen oder ungültig. Bitte melde dich erneut mit Google an.',
      });
    }
  });
}
