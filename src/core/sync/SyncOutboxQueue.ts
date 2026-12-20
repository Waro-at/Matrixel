import type { SyncOutboxEntry } from './SyncTypes';

/**
 * Persistente, koaleszierende Outbox-Warteschlange.
 * Verdichtet Mehrfach-Updates desselben Chats vor dem Versand und überlebt F5 & Offline-Phasen.
 */
export class SyncOutboxQueue {
  private entries: SyncOutboxEntry[] = [];

  private erzeugeOpId(): string {
    return `op-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  public lade(initial: SyncOutboxEntry[]): void {
    this.entries = Array.isArray(initial) ? [...initial] : [];
  }

  public gibAlle(): SyncOutboxEntry[] {
    return [...this.entries];
  }

  public gibFuerOwner(ownerId: string): SyncOutboxEntry[] {
    return this.entries.filter((e) => e.ownerId === ownerId);
  }

  public hatOffenesHeaderUpdate(ownerId: string, convId: string): boolean {
    return this.entries.some(
      (e) => e.ownerId === ownerId && e.kind === 'UPSERT_HEADER' && e.convId === convId
    );
  }

  public reiheHeaderEin(ownerId: string, convId: string, nowMs = Date.now()): void {
    if (!ownerId || !convId) return;
    const idx = this.entries.findIndex(
      (e) => e.ownerId === ownerId && e.kind === 'UPSERT_HEADER' && e.convId === convId
    );
    if (idx >= 0) {
      this.entries[idx] = { ...this.entries[idx], queuedAt: nowMs };
      return;
    }
    this.entries.push({
      opId: this.erzeugeOpId(),
      kind: 'UPSERT_HEADER',
      ownerId,
      convId,
      queuedAt: nowMs,
      attempts: 0,
    });
  }

  public reiheNachrichtenEin(
    ownerId: string,
    convId: string,
    messageIds: string[],
    nowMs = Date.now()
  ): void {
    const cleanIds = Array.from(new Set(messageIds.filter(Boolean)));
    if (!ownerId || !convId || cleanIds.length === 0) return;

    const existing = this.entries.find(
      (e): e is Extract<SyncOutboxEntry, { kind: 'UPSERT_MESSAGES' }> =>
        e.ownerId === ownerId && e.kind === 'UPSERT_MESSAGES' && e.convId === convId
    );
    if (existing) {
      existing.messageIds = Array.from(new Set([...existing.messageIds, ...cleanIds]));
      existing.queuedAt = nowMs;
      return;
    }
    this.entries.push({
      opId: this.erzeugeOpId(),
      kind: 'UPSERT_MESSAGES',
      ownerId,
      convId,
      messageIds: cleanIds,
      queuedAt: nowMs,
      attempts: 0,
    });
  }

  public reiheLoeschungEin(
    ownerId: string,
    table: 'conversations' | 'messages',
    targetId: string,
    conversationId?: string,
    deletedAt = Date.now()
  ): void {
    if (!ownerId || !targetId) return;

    if (table === 'conversations') {
      // Hinfällige Upserts für diesen gelöschten Chat sofort aus der Outbox entfernen
      this.entries = this.entries.filter(
        (e) =>
          !(
            e.ownerId === ownerId &&
            ((e.kind === 'UPSERT_HEADER' && e.convId === targetId) ||
              (e.kind === 'UPSERT_MESSAGES' && e.convId === targetId))
          )
      );
    } else if (conversationId) {
      for (const e of this.entries) {
        if (e.ownerId === ownerId && e.kind === 'UPSERT_MESSAGES' && e.convId === conversationId) {
          e.messageIds = e.messageIds.filter((id) => id !== targetId);
        }
      }
      this.entries = this.entries.filter(
        (e) => !(e.kind === 'UPSERT_MESSAGES' && e.messageIds.length === 0)
      );
    }

    const dupIdx = this.entries.findIndex(
      (e) =>
        e.ownerId === ownerId &&
        e.kind === 'DELETE_TOMBSTONE' &&
        e.table === table &&
        e.targetId === targetId
    );
    if (dupIdx >= 0) {
      this.entries[dupIdx] = {
        ...(this.entries[dupIdx] as Extract<SyncOutboxEntry, { kind: 'DELETE_TOMBSTONE' }>),
        deletedAt,
        queuedAt: deletedAt,
      };
      return;
    }

    this.entries.push({
      opId: this.erzeugeOpId(),
      kind: 'DELETE_TOMBSTONE',
      ownerId,
      table,
      targetId,
      ...(conversationId ? { conversationId } : {}),
      deletedAt,
      queuedAt: deletedAt,
      attempts: 0,
    });
  }

  public quittiereErledigte(opIds: string[]): void {
    if (opIds.length === 0) return;
    const done = new Set(opIds);
    this.entries = this.entries.filter((e) => !done.has(e.opId));
  }

  public markiereFehlversuch(opIds: string[]): void {
    const failed = new Set(opIds);
    for (const e of this.entries) {
      if (failed.has(e.opId)) {
        e.attempts += 1;
      }
    }
  }
}
