import type { EngineProfile, ThinkingMode } from '../../types/chat';

export interface ModelDefaultsDraft {
  temperature: number;
  numCtx: number;
  thinkingMode?: ThinkingMode;
}

export interface ModelCloudCapabilities {
  supportsTemperature?: boolean;
  supportsThinking?: boolean;
  category?: string;
}

export class ModelDefaultsDomain {
  private readonly profile: EngineProfile;
  private readonly savedDefaults: ModelDefaultsDraft;
  private readonly baselineThinking: ThinkingMode;
  private readonly effectiveThinking: ThinkingMode;
  private readonly cloudCaps: ModelCloudCapabilities | null;

  public static resolveTourProfile(
    profiles: EngineProfile[],
    activeProfileId: string,
    hebammeSpot: string | null
  ): EngineProfile {
    const realActiveProfile =
      profiles.find((p) => p.id === activeProfileId) ?? profiles[0];
    if (!hebammeSpot) return realActiveProfile;
    if (hebammeSpot === 'set-engine-cloud' || hebammeSpot.startsWith('set-cloud-')) {
      return profiles.find((p) => p.provider === 'gemini') ?? realActiveProfile;
    }
    if (hebammeSpot === 'set-engine-lmstudio' || hebammeSpot === 'set-local-token') {
      return (
        profiles.find((p) => p.provider !== 'gemini' && p.provider !== 'ollama') ??
        profiles.find((p) => p.provider !== 'gemini') ??
        realActiveProfile
      );
    }
    if (hebammeSpot === 'set-engine-ollama' || hebammeSpot.startsWith('set-local-')) {
      return profiles.find((p) => p.provider === 'ollama') ?? realActiveProfile;
    }
    return realActiveProfile;
  }

  public static resolveEditModelIds(params: {
    activeProfile: EngineProfile;
    enabledCloudModels?: string[];
    editingModelId: string | null;
    normalizeCloudKey: (raw: string) => string;
  }): { currentModelId: string; targetEditModelId: string } {
    const { activeProfile, enabledCloudModels, editingModelId, normalizeCloudKey } = params;
    const list = Array.isArray(enabledCloudModels) ? enabledCloudModels : [];
    const enabledCloudNormSet = new Set(
      list.map((k) => normalizeCloudKey(k)).filter(Boolean)
    );
    const rawCurrentModelId = activeProfile.selectedModel.trim();
    const currentModelId =
      activeProfile.provider === 'gemini'
        ? rawCurrentModelId && enabledCloudNormSet.has(normalizeCloudKey(rawCurrentModelId))
          ? rawCurrentModelId
          : ''
        : rawCurrentModelId;
    const rawCandidateEditId = (editingModelId ?? currentModelId).trim();
    const targetEditModelId =
      activeProfile.provider === 'gemini'
        ? rawCandidateEditId && enabledCloudNormSet.has(normalizeCloudKey(rawCandidateEditId))
          ? rawCandidateEditId
          : ''
        : rawCandidateEditId;
    return { currentModelId, targetEditModelId };
  }

  constructor(params: {
    profile: EngineProfile;
    savedDefaults: ModelDefaultsDraft;
    baselineThinking: ThinkingMode;
    effectiveThinking: ThinkingMode;
    cloudCaps?: ModelCloudCapabilities | null;
  }) {
    this.profile = params.profile;
    this.savedDefaults = params.savedDefaults;
    this.baselineThinking = params.baselineThinking;
    this.effectiveThinking = params.effectiveThinking;
    this.cloudCaps = params.cloudCaps ?? null;
  }

  public isTempDirty(draft: ModelDefaultsDraft): boolean {
    const supportsTemp =
      this.profile.provider !== 'gemini' || Boolean(this.cloudCaps?.supportsTemperature);
    return supportsTemp && Math.abs(draft.temperature - this.savedDefaults.temperature) > 0.01;
  }

  public isNumCtxDirty(draft: ModelDefaultsDraft): boolean {
    return this.profile.provider === 'ollama' && draft.numCtx !== this.savedDefaults.numCtx;
  }

  public isThinkingDirty(draft: ModelDefaultsDraft): boolean {
    if (this.profile.provider !== 'gemini') return false;
    if (!this.cloudCaps?.supportsThinking || this.cloudCaps.category === 'image') return false;
    return (draft.thinkingMode ?? this.baselineThinking) !== this.effectiveThinking;
  }

  public isDirty(draft: ModelDefaultsDraft): boolean {
    return this.isTempDirty(draft) || this.isNumCtxDirty(draft) || this.isThinkingDirty(draft);
  }

  public createSavedDraft(): ModelDefaultsDraft {
    return {
      temperature: this.savedDefaults.temperature,
      numCtx: this.savedDefaults.numCtx,
      thinkingMode: this.savedDefaults.thinkingMode ?? this.baselineThinking,
    };
  }

  public createBaselineDraft(): ModelDefaultsDraft {
    return {
      temperature: this.profile.temperature,
      numCtx: this.profile.numCtx,
      thinkingMode: this.baselineThinking,
    };
  }

  public buildUpdatedProfile(targetModelId: string, draft: ModelDefaultsDraft): EngineProfile {
    const includeThinking =
      this.profile.provider === 'gemini' &&
      Boolean(this.cloudCaps?.supportsThinking) &&
      this.cloudCaps?.category !== 'image';

    return {
      ...this.profile,
      modelDefaults: {
        ...(this.profile.modelDefaults ?? {}),
        [targetModelId]: {
          temperature: draft.temperature,
          numCtx: draft.numCtx,
          ...(includeThinking
            ? { thinkingMode: draft.thinkingMode ?? this.baselineThinking }
            : {}),
        },
      },
    };
  }

  public buildBaselineResetProfile(targetModelId: string): EngineProfile {
    const nextMap = { ...(this.profile.modelDefaults ?? {}) };
    delete nextMap[targetModelId];
    return {
      ...this.profile,
      modelDefaults: nextMap,
    };
  }
}