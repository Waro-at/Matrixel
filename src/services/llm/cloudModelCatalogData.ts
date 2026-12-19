import type {
  CloudProviderId,
  CloudProvidersHealth,
  EngineProfile,
  LocalModelInfo,
  ThinkingMode,
} from '../../types/chat';

export interface GeminiCloudModelOption extends LocalModelInfo {
  provider?: CloudProviderId;
  providerLabel?: string;
  modelId?: string;
  category: 'text' | 'reasoning' | 'image';
  tagline: string;
  roleLabel: string;
  contextLabel: string;
  speedLabel: string;
  capabilities: string[];
  defaultThinkingMode?: ThinkingMode;
  supportsThinking?: boolean;
  supportsTemperature?: boolean;
  recommended?: boolean;
  requiresPaidKey?: boolean;
}

export interface CloudProviderMeta {
  id: CloudProviderId;
  name: string;
  shortName: string;
  envVar: string;
  healthKey: keyof CloudProvidersHealth;
  beginnerBadge?: boolean;
  summary: string;
  consoleUrl: string;
  consoleLabel: string;
}

export const CLOUD_PROVIDERS: CloudProviderMeta[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    envVar: 'GEMINI_API_KEY',
    healthKey: 'geminiConfigured',
    summary: 'prov.gemini.summary',
    consoleUrl: 'https://aistudio.google.com/apikey',
    consoleLabel: 'Google AI Studio',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    shortName: 'OpenRouter',
    envVar: 'OPENROUTER_API_KEY',
    healthKey: 'openrouterConfigured',
    beginnerBadge: true,
    summary: 'prov.openrouter.summary',
    consoleUrl: 'https://openrouter.ai/keys',
    consoleLabel: 'openrouter.ai',
  },
  {
    id: 'anthropic',
    name: 'Anthropic (Claude)',
    shortName: 'Claude',
    envVar: 'ANTHROPIC_API_KEY',
    healthKey: 'anthropicConfigured',
    summary: 'prov.anthropic.summary',
    consoleUrl: 'https://console.anthropic.com/',
    consoleLabel: 'console.anthropic.com',
  },
  {
    id: 'openai',
    name: 'OpenAI (ChatGPT)',
    shortName: 'OpenAI',
    envVar: 'OPENAI_API_KEY',
    healthKey: 'openaiConfigured',
    summary: 'prov.openai.summary',
    consoleUrl: 'https://platform.openai.com/api-keys',
    consoleLabel: 'platform.openai.com',
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    shortName: 'Mistral',
    envVar: 'MISTRAL_API_KEY',
    healthKey: 'mistralConfigured',
    summary: 'prov.mistral.summary',
    consoleUrl: 'https://console.mistral.ai/',
    consoleLabel: 'console.mistral.ai',
  },
];

export const DEFAULT_ENABLED_CLOUD_MODELS: string[] = [];
export const GEMINI_CLOUD_MODELS: GeminiCloudModelOption[] = [];
export const EXTERNAL_CLOUD_MODELS: GeminiCloudModelOption[] = [];
export const ALL_CURATED_CLOUD_MODELS: GeminiCloudModelOption[] = [];

export const DEFAULT_PROFILES: EngineProfile[] = [
  {
    id: 'ollama-local',
    name: 'Ollama (Lokal)',
    provider: 'ollama',
    baseUrl: 'http://localhost:11434',
    transport: 'browser-direct',
    selectedModel: '',
    discoveredModels: [],
    temperature: 0.7,
    numCtx: 0,
  },
  {
    id: 'llamacpp-local',
    name: 'LM Studio / llama.cpp',
    provider: 'openai-compatible',
    baseUrl: 'http://localhost:1234/v1',
    transport: 'browser-direct',
    selectedModel: '',
    discoveredModels: [],
    temperature: 0.7,
    numCtx: 8192,
  },
  {
    id: 'gemini-cloud',
    name: 'Cloud KI',
    provider: 'gemini',
    baseUrl: '/api/gemini/chat',
    transport: 'server-proxy',
    selectedModel: '',
    discoveredModels: [],
    temperature: 0.7,
    numCtx: 32768,
  },
];

export const CONTEXT_WINDOW_OPTIONS: Array<{ value: number; label: string; shortLabel: string }> = [
  { value: 0, label: 'Modell-Standard (Modelfile)', shortLabel: 'Std' },
  { value: 2048, label: '2.048 Tokens', shortLabel: '2k' },
  { value: 4096, label: '4.096 Tokens', shortLabel: '4k' },
  { value: 8192, label: '8.192 Tokens', shortLabel: '8k' },
  { value: 16384, label: '16.384 Tokens', shortLabel: '16k' },
  { value: 32768, label: '32.768 Tokens', shortLabel: '32k' },
  { value: 65536, label: '65.536 Tokens', shortLabel: '64k' },
  { value: 131072, label: '131.072 Tokens', shortLabel: '128k' },
];
