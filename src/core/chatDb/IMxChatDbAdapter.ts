import type { ChatMessage } from '../../types/chat';
import type { MxKompBlock } from './MxMessage';
import type { MxMessageBlock } from './MxMessageBlock';

export interface ChatBlockWindowQuery {
  tailBlocks?: number;
  beforeTimestampMs?: number;
  beforeSeq?: number;
  limitBlocks?: number;
  kompBlockId?: string;
}

export interface ChatBlockWindowResult {
  blocks: MxMessageBlock[];
  messages: ChatMessage[];
  totalBlocks: number;
  totalMessages: number;
  hasOlderBlocks: boolean;
  startMessageNumber: number;
  oldestCursor: { blockTimestampMs: number; blockSeq: number } | null;
}

export interface ChatCatalogEntryDto {
  id: string;
  title: string;
  category?: string;
  folder?: string;
  pinned?: boolean;
  archived?: boolean;
  isTrashChat?: boolean;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
  lastMessagePreview: string;
  [key: string]: unknown;
}

export interface ChatSearchHitDto {
  msgId: string;
  msgIndex: number;
  role: 'user' | 'assistant';
  snippet: string;
}

/**
 * Datenbank-unabhängige Schnittstelle (SQLite, PostgreSQL, MariaDB, Remote-Cluster ...).
 * Alle oberen Matrixel-Schichten arbeiten ausschließlich gegen diesen Vertrag.
 */
export interface IMxChatDbAdapter {
  getRevision(): { rev: number; lastChatId: string; ts: number };
  getKv<T = unknown>(key: string): T | null;
  setKv(key: string, value: unknown): void;

  listCatalog(): ChatCatalogEntryDto[];
  loadBlocks(chatId: string): MxMessageBlock[];
  loadBlockWindow(chatId: string, query: ChatBlockWindowQuery): ChatBlockWindowResult;
  loadConversation(chatId: string, windowQuery?: ChatBlockWindowQuery): Record<string, unknown> | null;

  upsertConversation(rawConv: Record<string, unknown>): Record<string, unknown>;
  patchCatalogMeta(patches: Array<Record<string, unknown>>, catalogOrder?: string[]): void;
  deleteChat(chatId: string): void;

  createOrSuperCompressKompBlock(params: {
    kompBlockId: string;
    chatId: string;
    summaryText: string;
    blockIds?: string[];
    childKompBlockIds?: string[];
  }): MxKompBlock;

  searchAllChats(query: string): {
    matchingIds: string[];
    hitsByChat: Record<string, ChatSearchHitDto[]>;
  };
}
