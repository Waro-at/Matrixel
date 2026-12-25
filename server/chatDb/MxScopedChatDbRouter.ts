import type {
  ChatBlockWindowQuery,
  ChatBlockWindowResult,
  ChatCatalogEntryDto,
  ChatSearchHitDto,
  IMxChatDbAdapter,
} from '../../src/core/chatDb/IMxChatDbAdapter';
import type { MxKompBlock } from '../../src/core/chatDb/MxMessage';
import type { MxMessageBlock } from '../../src/core/chatDb/MxMessageBlock';
import { MxLinuxUserContext, type MxVaultScope } from '../../src/core/chatDb/MxLinuxUserContext';
import { MxChatSqliteStore } from './MxChatSqliteStore';
import { MxChatTimeHealer } from './MxChatTimeHealer';
import { MxLegacyVaultMigrator } from './MxLegacyVaultMigrator';

export class MxScopedChatDbRouter implements IMxChatDbAdapter {
  public readonly personalStore: MxChatSqliteStore;
  public readonly personalHealer: MxChatTimeHealer;
  public readonly isGuest: boolean;

  public constructor() {
    const ctx = MxLinuxUserContext.resolve();
    this.isGuest = MxLinuxUserContext.isGuestLinuxUser(ctx.username);

    if (this.isGuest) {
      this.personalStore = new MxChatSqliteStore(ctx.guestDbPath);
      this.personalHealer = new MxChatTimeHealer(this.personalStore);
    } else {
      this.personalStore = new MxChatSqliteStore(ctx.personalDbPath);
      this.personalHealer = new MxChatTimeHealer(this.personalStore);
      MxLegacyVaultMigrator.migrateIfNeeded(this.personalStore);
    }
  }

  public storeForScope(_scope: MxVaultScope = 'personal'): MxChatSqliteStore {
    return this.personalStore;
  }

  private activeScope(): MxVaultScope {
    return this.isGuest ? 'guest' : 'personal';
  }

  public listCatalog(): ChatCatalogEntryDto[] {
    return this.personalStore.listCatalog();
  }

  public loadConversation(chatId: string, window?: ChatBlockWindowQuery): Record<string, unknown> | null {
    const conv = this.personalStore.loadConversation(chatId, window);
    return conv ? { ...conv, vaultScope: this.activeScope() } : null;
  }

  public loadBlocks(chatId: string): MxMessageBlock[] {
    return this.personalStore.loadBlocks(chatId);
  }

  public loadBlockWindow(chatId: string, query: ChatBlockWindowQuery): ChatBlockWindowResult {
    return this.personalStore.loadBlockWindow(chatId, query);
  }

  public upsertConversation(rawConv: Record<string, unknown>): Record<string, unknown> {
    const saved = this.personalStore.upsertConversation(rawConv);
    return { ...saved, vaultScope: this.activeScope() };
  }

  public deleteChat(chatId: string): void {
    this.personalStore.deleteChat(chatId);
  }

  public patchCatalogMeta(patches: Array<Record<string, unknown>>, catalogOrder?: string[]): void {
    this.personalStore.patchCatalogMeta(patches, catalogOrder);
  }

  public searchAllChats(query: string): { matchingIds: string[]; hitsByChat: Record<string, ChatSearchHitDto[]> } {
    return this.personalStore.searchAllChats(query);
  }

  public createOrSuperCompressKompBlock(params: {
    kompBlockId: string;
    chatId: string;
    summaryText: string;
    blockIds?: string[];
    childKompBlockIds?: string[];
  }): MxKompBlock {
    return this.personalStore.createOrSuperCompressKompBlock(params);
  }

  public getKv<T = unknown>(key: string): T | null {
    return this.personalStore.getKv<T>(key);
  }

  public setKv(key: string, value: unknown): void {
    this.personalStore.setKv(key, value);
  }

  public getRevision(): { rev: number; lastChatId: string; ts: number } {
    return this.personalStore.getRevision();
  }
}
