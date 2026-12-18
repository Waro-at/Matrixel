export type CapabilityProviderId =
  | 'gemini'
  | 'openrouter'
  | 'openai'
  | 'anthropic'
  | 'mistral'
  | 'ollama'
  | 'openai-compatible';

export interface ModelCapabilityProfile {
  provider: CapabilityProviderId;
  modelId: string;
  supportsThinking: boolean;
  supportsVision: boolean;
  supportsAudioInput: boolean;
  supportsImageGen: boolean;
  supportsTools: boolean;
  supportsStructuredOutput: boolean;
  supportsTemperature: boolean;
  supportsTopP: boolean;
  supportsMaxTokens: boolean;
  supportsWebSearch: boolean;
  contextLength?: number;
  maxCompletionTokens?: number;
  supportedParameters: string[];
  inputModalities: string[];
  outputModalities: string[];
  pricePromptPer1M?: number;
  priceCompletionPer1M?: number;
  pricePerImage?: number;
  source: 'provider_api' | 'catalog' | 'heuristic';
  updatedAt: number;
}

/**
 * Zustandsloser OOP-Parser fuer echte Provider-API-Metadaten (Server & Client identisch).
 * Verhindert doppelte Parser-Logik und berechnet Fingerprints fuer Live-Parameter-Aenderungen.
 */
export class ModelCapabilityParser {
  public parseFromExternalProviderRaw(
    provider: 'openai' | 'anthropic' | 'openrouter' | 'mistral',
    raw: Record<string, unknown>
  ): ModelCapabilityProfile {
    const modelId = String(raw?.id ?? '').trim();
    const lower = modelId.toLowerCase();

    const arch =
      raw?.architecture && typeof raw.architecture === 'object'
        ? (raw.architecture as Record<string, unknown>)
        : {};
    const topProvider =
      raw?.top_provider && typeof raw.top_provider === 'object'
        ? (raw.top_provider as Record<string, unknown>)
        : {};
    const pricing =
      raw?.pricing && typeof raw.pricing === 'object'
        ? (raw.pricing as Record<string, unknown>)
        : {};
    const mistralCaps =
      raw?.capabilities && typeof raw.capabilities === 'object'
        ? (raw.capabilities as Record<string, unknown>)
        : {};

    const supParams: string[] = Array.isArray(raw?.supported_parameters)
      ? raw.supported_parameters.map((x: unknown) => String(x).toLowerCase())
      : [];
    const inMods: string[] = Array.isArray(arch.input_modalities)
      ? arch.input_modalities.map((x: unknown) => String(x).toLowerCase())
      : [];
    const outMods: string[] = Array.isArray(arch.output_modalities)
      ? arch.output_modalities.map((x: unknown) => String(x).toLowerCase())
      : [];
    const modalityStr = String(arch.modality ?? '').toLowerCase();

    const hasApiParams =
      supParams.length > 0 ||
      inMods.length > 0 ||
      outMods.length > 0 ||
      Object.keys(mistralCaps).length > 0 ||
      typeof raw?.context_length === 'number' ||
      typeof raw?.max_context_length === 'number';

    const supportsImageGen =
      outMods.includes('image') ||
      modalityStr.includes('->image') ||
      (modalityStr.includes('+image') && lower.includes('image')) ||
      /flux|imagen|ideogram|recraft|riverflow|stable-diffusion|dall-e|-image|seedream|gpt-image|grok-.*image|photon/.test(
        lower
      );

    const supportsThinking =
      !supportsImageGen &&
      (supParams.includes('reasoning') ||
        supParams.includes('include_reasoning') ||
        supParams.includes('reasoning_effort') ||
        Boolean(mistralCaps.reasoning) ||
        provider === 'anthropic' ||
        (provider === 'openai' && (/^o[134](-|$)/.test(lower) || lower.includes('gpt-5'))) ||
        (provider === 'openrouter' &&
          supParams.length === 0 &&
          /gemini-2\.5|gemini-3|gemini-4|gemini-neon|claude-3\.7|claude-4|sonnet-4|opus-4|deepseek-r1|qwq|qwen3|\/o1|\/o3|\/o4|gpt-5|thinking|reasoning/.test(
            lower
          )));

    const supportsVision =
      inMods.includes('image') ||
      modalityStr.includes('image->') ||
      modalityStr.includes('+image->') ||
      Boolean(mistralCaps.vision) ||
      provider === 'anthropic' ||
      /vision|pixtral|gpt-4o|gpt-5|gemini|claude/.test(lower);

    const supportsAudioInput = inMods.includes('audio') || modalityStr.includes('audio');
    const supportsTools =
      supParams.length > 0
        ? supParams.includes('tools') || supParams.includes('tool_choice')
        : mistralCaps.function_calling !== undefined
          ? Boolean(mistralCaps.function_calling)
          : !supportsImageGen;

    const supportsStructuredOutput =
      supParams.includes('structured_outputs') ||
      supParams.includes('response_format') ||
      provider === 'openai';

    const supportsTemperature =
      supParams.length > 0
        ? supParams.includes('temperature')
        : !(provider === 'openai' && /^o[134](-|$)/.test(lower));

    const supportsTopP = supParams.length > 0 ? supParams.includes('top_p') : supportsTemperature;
    const supportsMaxTokens =
      supParams.length > 0
        ? supParams.includes('max_tokens') || supParams.includes('max_completion_tokens')
        : true;
    const supportsWebSearch =
      supParams.includes('web_search_options') ||
      lower.includes('perplexity/') ||
      lower.includes(':online');

    const contextLength =
      typeof raw?.context_length === 'number'
        ? raw.context_length
        : typeof raw?.max_context_length === 'number'
          ? raw.max_context_length
          : typeof topProvider.context_length === 'number'
            ? topProvider.context_length
            : undefined;

    const maxCompletionTokens =
      typeof topProvider.max_completion_tokens === 'number'
        ? topProvider.max_completion_tokens
        : typeof raw?.max_tokens === 'number'
          ? raw.max_tokens
          : undefined;

    const pPrompt = pricing.prompt !== undefined ? parseFloat(String(pricing.prompt)) : NaN;
    const pComp = pricing.completion !== undefined ? parseFloat(String(pricing.completion)) : NaN;
    const pImg = pricing.image !== undefined ? parseFloat(String(pricing.image)) : NaN;

    return {
      provider,
      modelId,
      supportsThinking,
      supportsVision,
      supportsAudioInput,
      supportsImageGen,
      supportsTools,
      supportsStructuredOutput,
      supportsTemperature,
      supportsTopP,
      supportsMaxTokens,
      supportsWebSearch,
      contextLength,
      maxCompletionTokens,
      supportedParameters: supParams,
      inputModalities: inMods.length ? inMods : supportsVision ? ['text', 'image'] : ['text'],
      outputModalities: outMods.length ? outMods : supportsImageGen ? ['image'] : ['text'],
      pricePromptPer1M:
        !Number.isNaN(pPrompt) && pPrompt >= 0 ? Number((pPrompt * 1_000_000).toFixed(4)) : undefined,
      priceCompletionPer1M:
        !Number.isNaN(pComp) && pComp >= 0 ? Number((pComp * 1_000_000).toFixed(4)) : undefined,
      pricePerImage: !Number.isNaN(pImg) && pImg > 0 ? pImg : undefined,
      source: hasApiParams ? 'provider_api' : 'heuristic',
      updatedAt: Date.now(),
    };
  }

  public parseFromOllamaShow(
    modelId: string,
    showPayload: Record<string, unknown>
  ): ModelCapabilityProfile {
    const caps: string[] = Array.isArray(showPayload?.capabilities)
      ? showPayload.capabilities.map((x: unknown) => String(x).toLowerCase())
      : [];
    const modelInfo =
      showPayload?.model_info && typeof showPayload.model_info === 'object'
        ? (showPayload.model_info as Record<string, unknown>)
        : {};

    let contextLength: number | undefined;
    for (const [k, v] of Object.entries(modelInfo)) {
      if (k.endsWith('.context_length') && typeof v === 'number' && v > 0) {
        contextLength = v;
        break;
      }
    }

    const cleanId = modelId.trim();
    const supportsThinking =
      caps.length > 0
        ? caps.includes('thinking')
        : /thinking|reason|r1|qwq|qwen3|gemma4|deepseek/i.test(cleanId);
    const supportsVision =
      caps.length > 0
        ? caps.includes('vision')
        : /vision|vl|llava|gemma3|gemma4|minicpm|qwen2\.5-vl/i.test(cleanId);
    const supportsTools = caps.length > 0 ? caps.includes('tools') : true;

    return {
      provider: 'ollama',
      modelId: cleanId,
      supportsThinking,
      supportsVision,
      supportsAudioInput: caps.includes('audio'),
      supportsImageGen: false,
      supportsTools,
      supportsStructuredOutput: true,
      supportsTemperature: true,
      supportsTopP: true,
      supportsMaxTokens: true,
      supportsWebSearch: false,
      contextLength,
      supportedParameters: caps,
      inputModalities: supportsVision ? ['text', 'image'] : ['text'],
      outputModalities: ['text'],
      source: caps.length > 0 || contextLength ? 'provider_api' : 'heuristic',
      updatedAt: Date.now(),
    };
  }

  public parseFromGeminiRaw(raw: Record<string, unknown>): ModelCapabilityProfile {
    const modelId = String(raw?.name ?? raw?.id ?? '')
      .replace(/^models\//, '')
      .trim();
    const lower = modelId.toLowerCase();
    const methods: string[] = Array.isArray(raw?.supportedGenerationMethods)
      ? raw.supportedGenerationMethods.map((x: unknown) => String(x))
      : [];
    const supportsImageGen = lower.includes('image') || lower.includes('imagen');
    const supportsThinking =
      !supportsImageGen &&
      (typeof raw?.thinking === 'boolean' ? raw.thinking : !lower.includes('1.5'));

    const hasRealMetadata =
      typeof raw?.inputTokenLimit === 'number' || methods.length > 0 || typeof raw?.thinking === 'boolean';

    return {
      provider: 'gemini',
      modelId,
      supportsThinking,
      supportsVision: true,
      supportsAudioInput: true,
      supportsImageGen,
      supportsTools: !supportsImageGen,
      supportsStructuredOutput: !supportsImageGen,
      supportsTemperature: true,
      supportsTopP: true,
      supportsMaxTokens: true,
      supportsWebSearch: !supportsImageGen,
      contextLength: typeof raw?.inputTokenLimit === 'number' ? raw.inputTokenLimit : undefined,
      maxCompletionTokens:
        typeof raw?.outputTokenLimit === 'number' ? raw.outputTokenLimit : undefined,
      supportedParameters: methods,
      inputModalities: ['text', 'image', 'audio', 'file'],
      outputModalities: supportsImageGen ? ['image', 'text'] : ['text'],
      source: hasRealMetadata ? 'provider_api' : 'heuristic',
      updatedAt: Date.now(),
    };
  }

  public buildHeuristicFallback(
    provider: CapabilityProviderId,
    modelId: string
  ): ModelCapabilityProfile {
    if (
      provider === 'openai' ||
      provider === 'anthropic' ||
      provider === 'openrouter' ||
      provider === 'mistral'
    ) {
      return this.parseFromExternalProviderRaw(provider, { id: modelId });
    }
    if (provider === 'gemini') {
      return this.parseFromGeminiRaw({ id: modelId });
    }
    return {
      provider,
      modelId: modelId.trim(),
      supportsThinking: /thinking|reason|r1|qwq|qwen3|gemma4|deepseek/i.test(modelId),
      supportsVision: /vision|vl|llava|gemma3|gemma4|minicpm|qwen2\.5-vl/i.test(modelId),
      supportsAudioInput: false,
      supportsImageGen: false,
      supportsTools: true,
      supportsStructuredOutput: true,
      supportsTemperature: true,
      supportsTopP: true,
      supportsMaxTokens: true,
      supportsWebSearch: false,
      supportedParameters: [],
      inputModalities: ['text'],
      outputModalities: ['text'],
      source: 'heuristic',
      updatedAt: Date.now(),
    };
  }

  /**
   * Berechnet einen stabilen Parameter-Fingerabdruck (ohne updatedAt),
   * um echte Faehigkeits- oder Kontext-Aenderungen eines Modells sofort zu erkennen.
   */
  public computeCapabilityFingerprint(p: ModelCapabilityProfile): string {
    return JSON.stringify([
      p.provider,
      p.modelId.toLowerCase(),
      p.source,
      p.supportsThinking,
      p.supportsVision,
      p.supportsAudioInput,
      p.supportsImageGen,
      p.supportsTools,
      p.supportsStructuredOutput,
      p.supportsTemperature,
      p.supportsTopP,
      p.supportsMaxTokens,
      p.supportsWebSearch,
      p.contextLength ?? null,
      p.maxCompletionTokens ?? null,
      p.pricePromptPer1M ?? null,
      p.priceCompletionPer1M ?? null,
      p.pricePerImage ?? null,
      [...p.supportedParameters].sort(),
      [...p.inputModalities].sort(),
      [...p.outputModalities].sort(),
    ]);
  }
}

export const defaultModelCapabilityParser = new ModelCapabilityParser();
