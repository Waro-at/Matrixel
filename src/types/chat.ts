export type ProviderType = 'gemini' | 'ollama' | 'openai-compatible' | 'none';

export type CloudProviderId = 'gemini' | 'openai' | 'anthropic' | 'openrouter' | 'mistral';

export interface CloudProvidersHealth {
  geminiConfigured: boolean;
  openaiConfigured: boolean;
  anthropicConfigured: boolean;
  openrouterConfigured: boolean;
  mistralConfigured: boolean;
  accessControlRequired?: boolean;
}

export interface CustomCloudModelEntry {
  provider: CloudProviderId;
  modelId: string;
  name?: string;
  roleLabel?: string;
}

export type ConnectionTransport = 'browser-direct' | 'server-proxy' | 'native-direct';

export type ThinkingDepth = 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH';

export type ThinkingMode = 'auto' | 'off_min' | 'medium' | 'high';

export type ResolvedThinkingTier = 'off_min' | 'medium' | 'high';

export type ThinkingRoutedBy = 'auto' | 'manual' | 'escalated';

export type ThemePreference = 'system' | 'light' | 'dark';

export type ColorPaletteId = 'ocean' | 'aurora' | 'sunset' | 'berry' | 'citrus' | 'atelier';

export interface LocalModelInfo {
  id: string;
  name: string;
  sizeLabel?: string;
  parameterSize?: string;
  quantization?: string;
}

export interface ModelParameterDefaults {
  temperature: number;
  numCtx: number;
  thinkingMode?: ThinkingMode;
}

export interface EngineProfile {
  id: string;
  name: string;
  provider: ProviderType;
  baseUrl: string;
  fallbackBaseUrl?: string;
  apiKey?: string;
  transport: ConnectionTransport;
  selectedModel: string;
  discoveredModels: LocalModelInfo[];
  temperature: number;
  numCtx: number;
  modelDefaults?: Record<string, ModelParameterDefaults>;
  hiddenModels?: string[];
}

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  dataBase64: string; // raw base64 without data: prefix
  mediaId?: string;
  byteSize?: number;
  previewUrl?: string;
  blobUrl?: string;
  sizeBytes?: number;
  compactSizeBytes?: number;
  sendOriginalQuality?: boolean;
  textContent?: string;
  viewOnly?: boolean;
}

export type ChatAttachment = Attachment;

export interface MessageMetrics {
  inputTokens?: number;
  cachedInputTokens?: number;
  outputTokens?: number;
  thinkingTokens?: number;
  tokensPerSec?: number;
  totalTokens?: number;
  durationMs?: number;
  ttftMs?: number;
  thinkingMode?: ThinkingMode;
  resolvedThinking?: ResolvedThinkingTier;
  thinkingRoutedBy?: ThinkingRoutedBy;
  memoryBlocksUsed?: number;
  webSearchEnabled?: boolean;
  groundingUsed?: boolean;
}

export interface ActivityStep {
  id: string;
  label: string;
  detail?: string;
  status: 'active' | 'done' | 'error';
}

export interface RecalledRangeMetadata {
  count: number;
  fromMsgIndex: number;
  toMsgIndex: number;
  reason?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  type?: 'chat' | 'system_notice';
  msgIndex?: number;
  content: string;
  statusText?: string;
  activitySteps?: ActivityStep[];
  startedAt?: number;
  attachments?: Attachment[];
  modelLabel?: string;
  senderName?: string;
  senderAvatar?: string;
  senderDeviceId?: string;
  modelProvider?: string;
  modelName?: string;
  createdAt: number;
  metrics?: MessageMetrics;
  recalledRange?: RecalledRangeMetadata;
  isError?: boolean;
  isPrivateWhisper?: boolean;
  hiddenWorkbenchHandoff?: boolean;
  aiRoleBadge?: string;
  thinking?: string;
  _rawEncryptedContent?: string;
  _rawEncryptedThinking?: string;
  _rawEncryptedAttachments?: unknown;
}

export interface MemorySummaryBlock {
  id: string;
  fromMsgIndex: number;
  toMsgIndex: number;
  text: string;
  createdAt?: number;
  updatedAt: number;
  modelUsed?: string;
}

export interface ConversationMemory {
  enabled: boolean;
  windowSize: number;
  chunkSize: number;
  styleAndFacts: string;
  styleLocked?: boolean;
  summaryBlocks: MemorySummaryBlock[];
  lastCompressedMsgIndex: number;
  updatedAt?: number;
}

export interface ConversationWorkbenchSettings {
  useActiveChatModel?: boolean;
  modelOverride?: string;
  chatUserName?: string;
  chatUserAvatar?: string;
  lastCustomModel?: string;
  useActiveForMaintenance?: boolean;
  maintenanceModel?: string;
  lastCustomMaintenanceModel?: string;
  detailLevel?: 'simple' | 'detailed';
  thinkingBudget?: 'fast' | 'balanced' | 'deep';
  temperature?: number;
  maxRunMinutes?: number;
  maxOutputTokens?: number;
  autoCreateSafetyZip?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
  profileId?: string;
  modelOverride?: string;
  chatUserName?: string;
  chatUserAvatar?: string;
  temperatureOverride?: number;
  numCtxOverride?: number;
  workbenchLinked?: boolean;
  workbenchId?: string;
  workbenchBlockCount?: number;
  workbenchSettings?: ConversationWorkbenchSettings;
  thinkingMode?: ThinkingMode;
  memory?: ConversationMemory;
  lastMessagePreview?: string;
  _messagesLoaded?: boolean;
  messageCount?: number;
  pinned?: boolean;
  category?: string;
  archived?: boolean;
  archivedAt?: number;
  hasImages?: boolean;
  hasDocuments?: boolean;
  conferenceRoomCode?: string;
  syncOwnerUid?: string;
  _rawEncryptedTitle?: string;
  _rawEncryptedPreview?: string;
  _rawEncryptedMemory?: unknown;
}

export type UiMode = 'full' | 'simple';

export type SyncProvider = 'firebase' | 'supabase' | 'p2p' | 'none';

export interface CloudUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
  provider: 'firebase' | 'supabase' | 'supabase-room';
  hasPasswordProvider?: boolean;
}

export type SettingsViewMode = 'wohnzimmer' | 'cockpit';

export interface AppSettings {
  settingsViewMode?: SettingsViewMode;
  lastCustomUtilityModel?: string;
  lastCustomVisionValue?: string;
  lastCustomSearchGuardModel?: string;
  lastCustomWbMaintModel?: string;
  theme: ThemePreference;
  palette?: ColorPaletteId;
  design?: string;
  uiMode?: UiMode;
  uiZoom?: number;
  thinkingLevel: ThinkingDepth;
  thinkingMode?: ThinkingMode;
  utilityModel?: string;
  searchGuardModel?: string;
  workbenchMaintenanceModel?: string;
  systemPrompt: string;
  activeProfileId: string;
  autoSpeak: boolean;
  audioGreetingEnabled?: boolean;
  syncMode?: 'auto' | 'manual';
  customCategories?: string[];
  enabledCloudModels?: string[];
  customCloudModels?: CustomCloudModelEntry[];
  hiddenCloudModels?: string[];
}
