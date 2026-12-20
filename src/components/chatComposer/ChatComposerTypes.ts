import type { AppTranslationKey } from '../../i18n/LanguageContext';
import type { getCloudModelCatalogItem } from '../../services/llmClient';

export type ComposerTranslateFn = (
  key: AppTranslationKey,
  vars?: Record<string, string | number>,
) => string;

export type ComposerCloudMeta = ReturnType<typeof getCloudModelCatalogItem> | null;

import type { Attachment, Conversation, CustomCloudModelEntry, EngineProfile, ThinkingMode } from '../../types/chat';

export type WebSearchDepth = 'fast' | 'thorough' | 'deep';
export type ComposerThinkingSelection = 'off' | 'auto' | 'low' | 'medium' | 'high';

export const DEEP_WEB_LABELS: Record<string, string> = {
  de: 'Tief',
  en: 'Deep',
  fr: 'Approfondi',
  es: 'Profundo',
  it: 'Profondo',
  nl: 'Diep',
  pl: 'Głęboko',
  pt: 'Profundo',
  uk: 'Глибоко',
  ru: 'Глубоко',
  tr: 'Derin',
  ja: '深掘り',
  zh: '深度',
};

export const LOW_THINKING_LABELS: Record<string, string> = {
  de: 'Niedrig',
  en: 'Low',
  fr: 'Faible',
  es: 'Bajo',
  it: 'Basso',
  nl: 'Laag',
  pl: 'Niski',
  pt: 'Baixo',
  uk: 'Низько',
  ru: 'Низко',
  tr: 'Düşük',
  ja: '低',
  zh: '低',
};

export interface ChatComposerProps {
  conversationId: string | null;
  activeConversation?: Conversation | null;
  onSend: (text: string, attachments: Attachment[], options?: { forceImage?: boolean }) => void;
  onStop: () => void;
  isGenerating: boolean;
  activeProfile: EngineProfile;
  activeModel: string;
  customCloudModels?: CustomCloudModelEntry[];
  thinkingMode: ThinkingMode;
  onChangeThinkingMode: (mode: ThinkingMode) => void;
  thinkingSelection?: ComposerThinkingSelection;
  onChangeThinkingSelection?: (selection: ComposerThinkingSelection) => void;
  webEnabled?: boolean;
  webSearchDepth?: WebSearchDepth;
  onToggleWeb?: () => void;
  onChangeWebSearch?: (enabled: boolean, depth: WebSearchDepth) => void;
  allowArchiveAccess?: boolean;
  onToggleArchive?: () => void;
  autoSpeak?: boolean;
  onToggleAutoSpeak?: () => void;
  isSpeakingAny?: boolean;
  isCompressingMemory?: boolean;
  simpleMode?: boolean;
  onOpenSettings: () => void;
  quoteInsert?: { id: number; text: string } | null;
  onSendWithVisionModel?: (text: string, attachments: Attachment[]) => void;
  visionWarning?: string | null;
  visionTarget?: {
    provider: string;
    model: string;
    showButton: boolean;
  };
  showWorkbenchToggle?: boolean;
  onSendToWorkbench?: (text: string) => void;
  isWorkbenchRunning?: boolean;
  onOpenMemoryInspector?: () => void;
}

// Thinking mode options are built dynamically inside ChatComposer via t()

