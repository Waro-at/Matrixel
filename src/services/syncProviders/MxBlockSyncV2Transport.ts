import { nativeFetch, type NativeFetchInit } from '../nativeHttp';
import type { SyncConnectionTestResult } from './IChatSyncProvider';
import type {
  BlockSyncChatWire,
  BlockSyncKompWire,
  BlockSyncMessageBlockWire,
} from '../../core/sync/HeimBlockSyncCodec';
import { getSupabaseConfigInfo, sanitizeSupabaseUrl } from '../../supabase';

export interface BlockSyncV2PushRequest {
  ownerId: string;
  deviceId: string;
  chats?: BlockSyncChatWire[];
  kompBlocks?: BlockSyncKompWire[];
  messageBlocks?: BlockSyncMessageBlockWire[];
}

export interface BlockSyncV2PushResponse {
  ok: boolean;
  upsertedChats: number;
  upsertedKompBlocks: number;
  upsertedMessageBlocks: number;
  maxServerSeq: number;
}

export interface BlockSyncV2DeltaResponse {
  ok: boolean;
  ownerId: string;
  sinceSeq: number;
  currentSeq?: number;
  nextSeq: number;
  hasMore: boolean;
  chats: BlockSyncChatWire[];
  kompBlocks: BlockSyncKompWire[];
  messageBlocks: BlockSyncMessageBlockWire[];
}

export interface BlockSyncV2StatusResponse {
  ok: boolean;
  engine?: string;
  stats?: {
    chats: number;
    kompBlocks: number;
    messageBlocks: number;
    maxSeq: number;
  };
}

const HEIM_FALLBACK_URL_KEY = 'matrixel_heim_fallback_url';

export class MxBlockSyncV2Transport {
  private lastWorkingBaseUrl = '';

  public isLocalMatrixelHubConfigured(): boolean {
    const candidates = this.getCandidateBaseUrls();
    if (candidates.length === 0) return false;
    const primary = candidates[0].toLowerCase();
    if (primary.includes('.supabase.co') || primary.includes('.supabase.in')) {
      return false;
    }
    return primary.startsWith('http://') || primary.startsWith('https://');
  }

  public getCandidateBaseUrls(): string[] {
    const cfg = getSupabaseConfigInfo();
    const out: string[] = [];
    const primary = sanitizeSupabaseUrl(cfg.url || '');
    if (primary && !primary.includes('.supabase.co') && !primary.includes('.supabase.in')) {
      out.push(primary.replace(/\/+$/, ''));
    }
    if (typeof window !== 'undefined') {
      try {
        const rawFallback = window.localStorage.getItem(HEIM_FALLBACK_URL_KEY) || '';
        const cleanFallback = sanitizeSupabaseUrl(rawFallback).replace(/\/+$/, '');
        if (cleanFallback && !out.includes(cleanFallback)) {
          out.push(cleanFallback);
        }
      } catch {
        // localStorage optional
      }
      if (out.length === 0 && window.location?.origin?.startsWith('http')) {
        out.push(window.location.origin.replace(/\/+$/, ''));
      }
    }
    if (this.lastWorkingBaseUrl && out.includes(this.lastWorkingBaseUrl)) {
      return [
        this.lastWorkingBaseUrl,
        ...out.filter((u) => u !== this.lastWorkingBaseUrl),
      ];
    }
    return out;
  }

  private buildHeaders(): Record<string, string> {
    const cfg = getSupabaseConfigInfo();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (cfg.anonKey) {
      headers.apikey = cfg.anonKey;
    }
    return headers;
  }

  private async requestJson<T>(
    subPath: string,
    init: NativeFetchInit,
    timeoutMs = 6000
  ): Promise<{ data: T; baseUrl: string }> {
    const bases = this.getCandidateBaseUrls();
    if (bases.length === 0) {
      throw new Error('Kein Matrixel Heim-Sync-Hub (1-TB-Pi / Tailscale) konfiguriert.');
    }

    let lastErr: Error | null = null;
    for (const base of bases) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await nativeFetch(`${base}${subPath}`, {
          ...init,
          headers: {
            ...this.buildHeaders(),
            ...(init.headers || {}),
          },
          signal: controller.signal,
        });
        if (!res.ok) {
          const txt = await res.text().catch(() => '');
          throw new Error(`HTTP ${res.status}: ${txt.slice(0, 180)}`);
        }
        const json = (await res.json()) as T;
        this.lastWorkingBaseUrl = base;
        return { data: json, baseUrl: base };
      } catch (err) {
        lastErr = err instanceof Error ? err : new Error(String(err));
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastErr ?? new Error('Heim-Sync-Hub nicht erreichbar.');
  }

  public async testConnection(): Promise<SyncConnectionTestResult> {
    try {
      const { status, baseUrl } = await this.fetchStatus();
      if (!status || !status.ok) {
        return { ok: false, message: 'Heim-Sync Block-Hub v2 antwortet nicht.', tablesReady: false };
      }
      return {
        ok: true,
        tablesReady: true,
        message: `🍓 Heim-Sync Block-SQLite v2 bereit (${baseUrl} · ${status.engine || 'sqlite-block-v2'})`,
      };
    } catch (err) {
      return {
        ok: false,
        tablesReady: false,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }

  public async fetchStatus(): Promise<{ status: BlockSyncV2StatusResponse; baseUrl: string }> {
    const { data, baseUrl } = await this.requestJson<BlockSyncV2StatusResponse>(
      '/api/home-sync/v2/status',
      { method: 'GET' },
      4500
    );
    return { status: data, baseUrl };
  }

  public async pullDelta(
    ownerId: string,
    sinceSeq: number,
    limit = 600,
    options?: { chatId?: string; types?: string; timeoutMs?: number }
  ): Promise<BlockSyncV2DeltaResponse> {
    const qs = new URLSearchParams({
      owner_id: ownerId,
      since_seq: String(Math.max(0, Math.floor(sinceSeq))),
      limit: String(Math.max(1, Math.min(2000, Math.floor(limit)))),
    });
    if (options?.chatId) qs.set('chat_id', options.chatId);
    if (options?.types) qs.set('types', options.types);
    const { data } = await this.requestJson<BlockSyncV2DeltaResponse>(
      `/api/home-sync/v2/delta?${qs.toString()}`,
      { method: 'GET' },
      options?.timeoutMs ?? 12000
    );
    return data;
  }

  public async fetchRoomSeals(ownerIds: string[]): Promise<Record<string, unknown> | null> {
    if (ownerIds.length === 0 || !this.isLocalMatrixelHubConfigured()) return null;
    try {
      const qs = new URLSearchParams({ owner_ids: ownerIds.join(',') });
      const { data } = await this.requestJson<{ ok?: boolean; seals?: Record<string, unknown> }>(
        `/api/home-sync/v2/seals?${qs.toString()}`,
        { method: 'GET' },
        5000
      );
      return data?.seals ?? null;
    } catch {
      return null;
    }
  }

  public async pushBatch(batch: BlockSyncV2PushRequest): Promise<BlockSyncV2PushResponse> {
    const { data } = await this.requestJson<BlockSyncV2PushResponse>(
      '/api/home-sync/v2/push',
      {
        method: 'POST',
        body: JSON.stringify(batch),
      },
      10000
    );
    return data;
  }
}
