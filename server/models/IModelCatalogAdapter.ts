import type {
  CapabilityProviderId,
  ModelCapabilityProfile,
} from '../../src/core/models/ModelCapabilityParser.ts';

export type ServerCatalogProviderId =
  | 'openrouter'
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'mistral'
  | 'ollama';

export interface ServerCatalogModelEntry {
  id: string;
  provider: ServerCatalogProviderId;
  name: string;
  contextLength?: number;
  description?: string;
  tags?: string[];
  priceHint?: string;
  digest?: string;
  capabilities: ModelCapabilityProfile;
}

export interface ProviderCatalogStatus {
  provider: ServerCatalogProviderId;
  configured: boolean;
  modelCount: number;
  lastFetchedAt: number;
  lastAttemptAt: number;
  lastError?: string;
}

export interface ProviderCatalogFetchResult {
  provider: ServerCatalogProviderId;
  configured: boolean;
  ok: boolean;
  models: ServerCatalogModelEntry[];
  fetchedAt: number;
  error?: string;
}

export interface WatchedActiveModel {
  provider: CapabilityProviderId;
  modelId: string;
  endpointUrl?: string;
  lastCheckedAt: number;
}

export interface IModelCatalogAdapter {
  readonly provider: ServerCatalogProviderId;
  istKonfiguriert(): boolean;
  ladeVollkatalog(optionen?: { endpointUrl?: string }): Promise<ProviderCatalogFetchResult>;
  pruefeEinzelModell?(
    modelId: string,
    endpointUrl?: string
  ): Promise<ModelCapabilityProfile | null>;
}
