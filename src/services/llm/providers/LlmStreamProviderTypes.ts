import type {
  ChatMessage,
  CloudProviderId,
  EngineProfile,
  MemorySummaryBlock,
  ThinkingDepth,
} from '../../../types/chat';
import type { StreamCallbacks, WebSourceRef } from '../LocalWebResearcher';
import type { ParsedCloudModelKey } from '../CloudModelCatalog';

export type ArchiveLoaderFn = (args?: {
  fromMsgIndex?: number;
  toMsgIndex?: number;
  lastCount?: number;
  filename?: string;
  query?: string;
}) => Promise<ChatMessage[]>;

export interface LlmStreamMutableState {
  firstTokenMs: number | undefined;
  accumulated: string;
  inThoughtBlock: boolean;
  generatedImageCount: number;
  geminiGroundingUsed: boolean;
  localWebContext: string;
  localWebSources: WebSourceRef[];
  mutableArchivedMessages: ChatMessage[];
  remoteArchiveFetchedInTurn: boolean;
}

export interface LlmStreamContext {
  conversationId?: string;
  profile: EngineProfile;
  model: string;
  messages: ChatMessage[];
  archivedMessages?: ChatMessage[];
  memoryBlocks: MemorySummaryBlock[];
  allowArchiveAccess: boolean;
  onLoadArchiveMessages?: ArchiveLoaderFn;
  systemPrompt: string;
  thinkingLevel: ThinkingDepth;
  maxOutputTokens?: number;
  forceImage?: boolean;
  webSearchEnabled?: boolean;
  localWebSearch?: boolean;
  allowInspectorForCall: boolean;
  signal: AbortSignal;
  callbacks: StreamCallbacks;
  cloudTarget: ParsedCloudModelKey | null;
  isWebEnabled: boolean;
  startTime: number;
  lastUserMessage?: ChatMessage;
  hasCurrentPdf: boolean;
  hasCurrentImages: boolean;
  currentModelName: string;
  currentProviderLabel: string;
  handoffInfo: { switched: boolean; previousModelName?: string; previousProviderLabel?: string };
  shouldUseNativeDirect: (prov: CloudProviderId) => Promise<boolean>;
  localPrep?: {
    pdfTextMap: Map<string, string>;
    effectiveLocalSystemPrompt: string;
    lastUserMessageId?: string;
    appendLocalWebContext: (text: string, isLastUser: boolean) => string;
  };
  state: LlmStreamMutableState;
}

export interface ILlmStreamProvider {
  readonly id: string;
  stream(ctx: LlmStreamContext): Promise<void>;
}
