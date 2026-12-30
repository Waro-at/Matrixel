import type { ChatMessage } from '../../types/chat';

export type MxMessageEntryKind = 'user' | 'ai' | 'status';
export type MxUserInputMode = 'text' | 'voice' | 'terminal';

export interface MxBaseMessageProps {
  id: string;
  blockId: string;
  content: string;
  createdAtMs: number;
  updatedAtMs?: number;
  deletedAtMs?: number | null;
  attachmentsJson?: string | null;
  metaJson?: string | null;
}

export abstract class MxMessage {
  public readonly id: string;
  public blockId: string;
  public content: string;
  public readonly createdAtMs: number;
  public updatedAtMs: number;
  public deletedAtMs: number | null;
  public attachmentsJson: string | null;
  public metaJson: string | null;

  protected constructor(props: MxBaseMessageProps) {
    this.id = props.id;
    this.blockId = props.blockId;
    this.content = props.content;
    this.createdAtMs = props.createdAtMs;
    this.updatedAtMs = props.updatedAtMs ?? props.createdAtMs;
    this.deletedAtMs = props.deletedAtMs ?? null;
    this.attachmentsJson = props.attachmentsJson ?? null;
    this.metaJson = props.metaJson ?? null;
  }

  public abstract get entryKind(): MxMessageEntryKind;

  public isDeleted(): boolean {
    return this.deletedAtMs !== null;
  }

  public softDelete(nowMs = Date.now()): void {
    this.deletedAtMs = nowMs;
    this.updatedAtMs = nowMs;
  }

  public restore(nowMs = Date.now()): void {
    this.deletedAtMs = null;
    this.updatedAtMs = nowMs;
  }

  public static safeParseJsonRecord(raw: string | null | undefined): Record<string, unknown> {
    if (!raw || typeof raw !== 'string') return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  public abstract toChatMessage(displayMsgIndex?: number): ChatMessage;
}

export interface MxUserMessageProps extends MxBaseMessageProps {
  authorId?: string;
  authorLabel?: string;
  inputMode?: MxUserInputMode;
}

export class MxUserMessage extends MxMessage {
  public authorId: string;
  public authorLabel: string;
  public inputMode: MxUserInputMode;

  public constructor(props: MxUserMessageProps) {
    super(props);
    this.authorId = props.authorId ?? '';
    this.authorLabel = props.authorLabel ?? '';
    this.inputMode = props.inputMode ?? 'text';
  }

  public get entryKind(): MxMessageEntryKind {
    return 'user';
  }

  public static fromChatMessage(msg: ChatMessage, blockId: string): MxUserMessage {
    const { id, role: _r, content, createdAt, msgIndex: _idx, images, attachments, ...rest } =
      msg as ChatMessage & Record<string, unknown>;
    const attachmentPayload =
      images !== undefined || attachments !== undefined ? { images, attachments } : null;
    const metaKeys = Object.keys(rest);
    return new MxUserMessage({
      id,
      blockId,
      content: content ?? '',
      createdAtMs: Number.isFinite(createdAt) && createdAt > 0 ? createdAt : Date.now(),
      attachmentsJson: attachmentPayload ? JSON.stringify(attachmentPayload) : null,
      metaJson: metaKeys.length > 0 ? JSON.stringify(rest) : null,
      authorLabel: typeof rest.authorLabel === 'string' ? rest.authorLabel : '',
    });
  }

  public toChatMessage(displayMsgIndex?: number): ChatMessage {
    const extra = MxMessage.safeParseJsonRecord(this.metaJson);
    const att = MxMessage.safeParseJsonRecord(this.attachmentsJson);
    return {
      ...extra,
      ...att,
      id: this.id,
      role: 'user',
      content: this.content,
      createdAt: this.createdAtMs,
      ...(displayMsgIndex !== undefined ? { msgIndex: displayMsgIndex } : {}),
    } as ChatMessage;
  }
}

export interface MxAiMessageProps extends MxBaseMessageProps {
  seqInBlock?: number;
  modelId?: string;
  provider?: string;
  reasoning?: string | null;
  durationMs?: number;
  promptTokens?: number;
  completionTokens?: number;
  toolCallsJson?: string | null;
}

export class MxAiMessage extends MxMessage {
  public seqInBlock: number;
  public modelId: string;
  public provider: string;
  public reasoning: string | null;
  public durationMs: number;
  public promptTokens: number;
  public completionTokens: number;
  public toolCallsJson: string | null;

  public constructor(props: MxAiMessageProps) {
    super(props);
    this.seqInBlock = props.seqInBlock ?? 0;
    this.modelId = props.modelId ?? '';
    this.provider = props.provider ?? '';
    this.reasoning = props.reasoning ?? null;
    this.durationMs = props.durationMs ?? 0;
    this.promptTokens = props.promptTokens ?? 0;
    this.completionTokens = props.completionTokens ?? 0;
    this.toolCallsJson = props.toolCallsJson ?? null;
  }

  public get entryKind(): MxMessageEntryKind {
    return 'ai';
  }

  public static fromChatMessage(msg: ChatMessage, blockId: string, seqInBlock = 0): MxAiMessage {
    const raw = msg as ChatMessage & Record<string, unknown>;
    const {
      id,
      role: _r,
      content,
      createdAt,
      msgIndex: _idx,
      thinking,
      modelLabel,
      provider,
      durationMs,
      images,
      attachments,
      ...rest
    } = raw;
    const attachmentPayload =
      images !== undefined || attachments !== undefined ? { images, attachments } : null;
    const metaKeys = Object.keys(rest);
    return new MxAiMessage({
      id,
      blockId,
      seqInBlock,
      content: content ?? '',
      createdAtMs: Number.isFinite(createdAt) && createdAt > 0 ? createdAt : Date.now(),
      modelId: typeof modelLabel === 'string' ? modelLabel : '',
      provider: typeof provider === 'string' ? provider : '',
      reasoning: typeof thinking === 'string' ? thinking : null,
      durationMs: typeof durationMs === 'number' && Number.isFinite(durationMs) ? durationMs : 0,
      attachmentsJson: attachmentPayload ? JSON.stringify(attachmentPayload) : null,
      metaJson: metaKeys.length > 0 ? JSON.stringify(rest) : null,
    });
  }

  public toChatMessage(displayMsgIndex?: number): ChatMessage {
    const extra = MxMessage.safeParseJsonRecord(this.metaJson);
    const att = MxMessage.safeParseJsonRecord(this.attachmentsJson);
    return {
      ...extra,
      ...att,
      id: this.id,
      role: 'assistant',
      content: this.content,
      createdAt: this.createdAtMs,
      ...(this.reasoning ? { thinking: this.reasoning } : {}),
      ...(this.modelId ? { modelLabel: this.modelId } : {}),
      ...(this.provider ? { provider: this.provider } : {}),
      ...(this.durationMs > 0 ? { durationMs: this.durationMs } : {}),
      ...(displayMsgIndex !== undefined ? { msgIndex: displayMsgIndex } : {}),
    } as ChatMessage;
  }
}

export interface MxKompBlockProps {
  kompBlockId: string;
  chatId: string;
  level?: number;
  summaryText: string;
  spanStartMs: number;
  spanEndMs: number;
  needsRefresh?: boolean;
  createdAtMs: number;
  updatedAtMs?: number;
  deletedAtMs?: number | null;
}

export class MxKompBlock {
  public readonly kompBlockId: string;
  public chatId: string;
  public level: number;
  public summaryText: string;
  public spanStartMs: number;
  public spanEndMs: number;
  public needsRefresh: boolean;
  public readonly createdAtMs: number;
  public updatedAtMs: number;
  public deletedAtMs: number | null;

  public constructor(props: MxKompBlockProps) {
    this.kompBlockId = props.kompBlockId;
    this.chatId = props.chatId;
    this.level = props.level ?? 1;
    this.summaryText = props.summaryText;
    this.spanStartMs = props.spanStartMs;
    this.spanEndMs = props.spanEndMs;
    this.needsRefresh = props.needsRefresh ?? false;
    this.createdAtMs = props.createdAtMs;
    this.updatedAtMs = props.updatedAtMs ?? props.createdAtMs;
    this.deletedAtMs = props.deletedAtMs ?? null;
  }
}
