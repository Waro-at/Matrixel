import type { HeimSyncConversationRow, HeimSyncMessageRow } from './HeimSyncCodec';
import type { SyncTombstoneRecord } from './SyncTypes';

export interface HeimSyncTransportConfig {
  primaryUrl: string;
  fallbackUrl?: string;
  apiKey?: string;
  timeoutMs?: number;
}

export interface RawDeltaResponse {
  ownerId: string;
  sinceSeq: number;
  currentSeq: number;
  nextSeq: number;
  hasMore: boolean;
  fullResyncRequired: boolean;
  conversations: HeimSyncConversationRow[];
  messages: HeimSyncMessageRow[];
  tombstones: SyncTombstoneRecord[];
}

export interface RawPushRequest {
  ownerId: string;
  upsertedConversations: HeimSyncConversationRow[];
  upsertedMessages: HeimSyncMessageRow[];
  deletions: Array<{
    table: 'conversations' | 'messages';
    id: string;
    conversation_id?: string;
    deleted_at: number;
  }>;
}

function cleanBaseUrl(url?: string): string {
  return (url || '').trim().replace(/\/+$/, '');
}

/**
 * Robuster Netzwerk-Transport zum 1-TB-Raspberry-Pi:
 * - Probiert primär Heim-WLAN (z. B. 192.168.0.145:3000)
 * - Schaltet unterwegs nahtlos auf Tailscale (z. B. 100.122.208.56:3000) um
 * - Besitzt automatischen /rest/v1/-Fallback, falls ein älterer Server noch kein /api/home-sync/delta kennt
 */
export class HeimSyncDeltaTransport {
  private config: HeimSyncTransportConfig;
  private preferredBaseUrl = '';
  private preferredUntilMs = 0;

  constructor(config: HeimSyncTransportConfig) {
    this.config = { ...config };
  }

  public updateConfig(next: HeimSyncTransportConfig): void {
    this.config = { ...next };
    this.preferredBaseUrl = '';
    this.preferredUntilMs = 0;
  }

  public getActiveEndpoint(): string {
    return (
      this.preferredBaseUrl ||
      cleanBaseUrl(this.config.primaryUrl) ||
      cleanBaseUrl(this.config.fallbackUrl)
    );
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const key = (this.config.apiKey || '').trim();
    if (key) {
      headers.apikey = key;
      headers.Authorization = `Bearer ${key}`;
    }
    return headers;
  }

  private getOrderedEndpoints(): string[] {
    const primary = cleanBaseUrl(this.config.primaryUrl);
    const fallback = cleanBaseUrl(this.config.fallbackUrl);
    const now = Date.now();

    if (this.preferredBaseUrl && now < this.preferredUntilMs) {
      const other = this.preferredBaseUrl === primary ? fallback : primary;
      return [this.preferredBaseUrl, other].filter(Boolean);
    }
    return [primary, fallback].filter(Boolean);
  }

  private async fetchWithFailover(pathAndQuery: string, init: RequestInit): Promise<Response> {
    const endpoints = this.getOrderedEndpoints();
    if (endpoints.length === 0) {
      throw new Error('Keine Heim-Sync-Server-URL konfiguriert.');
    }
    const timeoutMs = Math.max(1200, this.config.timeoutMs ?? 6000);
    let lastError: unknown = null;

    for (const base of endpoints) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetch(`${base}${pathAndQuery}`, {
          ...init,
          headers: { ...this.buildHeaders(), ...(init.headers as Record<string, string> | undefined) },
          signal: ctrl.signal,
        });
        this.preferredBaseUrl = base;
        this.preferredUntilMs = Date.now() + 30_000;
        return res;
      } catch (err) {
        lastError = err;
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error('Heim-Sync weder über WLAN noch über Tailscale erreichbar.');
  }

  public async pullDelta(ownerId: string, sinceSeq: number, limit = 1500): Promise<RawDeltaResponse> {
    const q = `?owner_id=${encodeURIComponent(ownerId)}&since_seq=${Math.max(0, sinceSeq)}&limit=${limit}`;
    const res = await this.fetchWithFailover(`/api/home-sync/delta${q}`, { method: 'GET' });

    if (res.status === 404) {
      return this.pullLegacyRestV1Fallback(ownerId, sinceSeq);
    }
    if (!res.ok) {
      throw new Error(`Delta-Pull fehlgeschlagen (HTTP ${res.status})`);
    }

    const raw = (await res.json()) as {
      ownerId?: string;
      sinceSeq?: number;
      currentSeq?: number;
      nextSeq?: number;
      hasMore?: boolean;
      fullResyncRequired?: boolean;
      conversations?: HeimSyncConversationRow[];
      messages?: HeimSyncMessageRow[];
      tombstones?: Array<{
        id: string;
        owner_id: string;
        table: 'conversations' | 'messages';
        conversation_id?: string;
        deleted_at: number;
        server_seq?: number;
      }>;
    };

    return {
      ownerId: raw.ownerId || ownerId,
      sinceSeq: Number(raw.sinceSeq ?? sinceSeq),
      currentSeq: Number(raw.currentSeq ?? sinceSeq),
      nextSeq: Number(raw.nextSeq ?? sinceSeq),
      hasMore: Boolean(raw.hasMore),
      fullResyncRequired: Boolean(raw.fullResyncRequired),
      conversations: Array.isArray(raw.conversations) ? raw.conversations : [],
      messages: Array.isArray(raw.messages) ? raw.messages : [],
      tombstones: Array.isArray(raw.tombstones)
        ? raw.tombstones.map((t) => ({
            id: t.id,
            ownerId: t.owner_id || ownerId,
            table: t.table,
            conversationId: t.conversation_id,
            deletedAt: Number(t.deleted_at || Date.now()),
            serverSeq: t.server_seq,
          }))
        : [],
    };
  }

  private async pullLegacyRestV1Fallback(
    ownerId: string,
    sinceSeq: number
  ): Promise<RawDeltaResponse> {
    const encOwner = encodeURIComponent(`eq.${ownerId}`);
    const [cRes, mRes] = await Promise.all([
      this.fetchWithFailover(`/rest/v1/conversations?owner_id=${encOwner}`, { method: 'GET' }),
      this.fetchWithFailover(`/rest/v1/messages?owner_id=${encOwner}`, { method: 'GET' }),
    ]);
    if (!cRes.ok || !mRes.ok) {
      throw new Error('Legacy /rest/v1/-Fallback fehlgeschlagen.');
    }
    const conversations = (await cRes.json()) as HeimSyncConversationRow[];
    const messages = (await mRes.json()) as HeimSyncMessageRow[];
    const pseudoSeq = sinceSeq + 1;
    return {
      ownerId,
      sinceSeq,
      currentSeq: pseudoSeq,
      nextSeq: pseudoSeq,
      hasMore: false,
      fullResyncRequired: false,
      conversations: Array.isArray(conversations) ? conversations : [],
      messages: Array.isArray(messages) ? messages : [],
      tombstones: [],
    };
  }

  public async pushBatch(batch: RawPushRequest): Promise<{ currentSeq: number }> {
    const res = await this.fetchWithFailover('/api/home-sync/push', {
      method: 'POST',
      body: JSON.stringify(batch),
    });

    if (res.status === 404) {
      await this.pushLegacyRestV1Fallback(batch);
      return { currentSeq: 0 };
    }
    if (!res.ok) {
      throw new Error(`Delta-Push fehlgeschlagen (HTTP ${res.status})`);
    }
    const json = (await res.json()) as { currentSeq?: number };
    return { currentSeq: Number(json.currentSeq ?? 0) };
  }

  private async pushLegacyRestV1Fallback(batch: RawPushRequest): Promise<void> {
    if (batch.upsertedConversations.length > 0) {
      await this.fetchWithFailover('/rest/v1/conversations', {
        method: 'POST',
        body: JSON.stringify(batch.upsertedConversations),
      });
    }
    if (batch.upsertedMessages.length > 0) {
      await this.fetchWithFailover('/rest/v1/messages', {
        method: 'POST',
        body: JSON.stringify(batch.upsertedMessages),
      });
    }
    for (const del of batch.deletions) {
      const q = `?owner_id=${encodeURIComponent(`eq.${batch.ownerId}`)}&id=${encodeURIComponent(`eq.${del.id}`)}`;
      await this.fetchWithFailover(`/rest/v1/${del.table}${q}`, { method: 'DELETE' });
    }
  }
}
