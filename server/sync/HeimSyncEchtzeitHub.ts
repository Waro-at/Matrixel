import type { Request, Response } from 'express';
export type HeimSyncTabelle = 'conversations' | 'messages' | 'komp_blocks';

export interface HeimSyncEchtzeitImpuls {
  table: HeimSyncTabelle;
  eventType: 'UPSERT' | 'DELETE';
  ownerId: string;
  id: string;
  conversationId?: string;
  serverSeq?: number;
  updatedAt: number;
}

interface VerbundenesGeraet {
  id: string;
  ownerIdFilter: string | null;
  res: Response;
}

export class HeimSyncEchtzeitHub {
  private readonly clients = new Map<string, VerbundenesGeraet>();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  private stelleHeartbeatSicher(): void {
    if (this.heartbeatTimer) return;
    this.heartbeatTimer = setInterval(() => {
      if (this.clients.size === 0) return;
      for (const [id, client] of this.clients.entries()) {
        try {
          client.res.write(`: keepalive ${Date.now()}\n\n`);
        } catch {
          this.clients.delete(id);
        }
      }
    }, 25_000);
    if (typeof this.heartbeatTimer.unref === 'function') {
      this.heartbeatTimer.unref();
    }
  }

  public verbindeClient(req: Request, res: Response): void {
    this.stelleHeartbeatSicher();
    const rawOwner = req.query.owner_id;
    const ownerIdFilter =
      typeof rawOwner === 'string' && rawOwner.trim() ? rawOwner.trim() : null;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const clientId = `sse-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    this.clients.set(clientId, { id: clientId, ownerIdFilter, res });

    res.write(`event: ready\ndata: ${JSON.stringify({ ok: true, clientId, ts: Date.now() })}\n\n`);

    req.on('close', () => {
      this.clients.delete(clientId);
    });
  }

  public sendeZeilenImpulse(
    table: HeimSyncTabelle,
    eventType: 'UPSERT' | 'DELETE',
    rows: Record<string, unknown>[]
  ): void {
    if (this.clients.size === 0 || rows.length === 0) return;
    const now = Date.now();

    for (const row of rows) {
      const id = typeof row.id === 'string' ? row.id : '';
      const ownerId = typeof row.owner_id === 'string' ? row.owner_id : '';
      if (!id || !ownerId) continue;

      const impuls: HeimSyncEchtzeitImpuls = {
        table,
        eventType,
        ownerId,
        id,
        ...(typeof row.conversation_id === 'string' ? { conversationId: row.conversation_id } : {}),
        ...(typeof row.server_seq === 'number' ? { serverSeq: row.server_seq } : {}),
        updatedAt: now,
      };
      const payload = `data: ${JSON.stringify(impuls)}\n\n`;

      for (const [cid, client] of this.clients.entries()) {
        if (client.ownerIdFilter && client.ownerIdFilter !== ownerId) continue;
        try {
          client.res.write(payload);
        } catch {
          this.clients.delete(cid);
        }
      }
    }
  }
}

export const heimSyncEchtzeitHub = new HeimSyncEchtzeitHub();
