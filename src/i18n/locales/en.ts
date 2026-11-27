export const en: Record<string, string> = {
  // Default System Prompt (auto-switched on language change when unmodified)
  'sys.defaultPrompt':
    'You are Matrixel, a precise, helpful AI assistant. Respond clearly, in a structured manner, and in English unless the user uses another language.',

  // Color Palettes
  'pal.ocean.name': 'Ocean',
  'pal.ocean.subtitle': 'Blue & Cyan',
  'pal.aurora.name': 'Aurora',
  'pal.aurora.subtitle': 'Emerald & Teal',
  'pal.sunset.name': 'Sunset',
  'pal.sunset.subtitle': 'Coral & Amber',
  'pal.berry.name': 'Berry',
  'pal.berry.subtitle': 'Magenta & Indigo',
  'pal.citrus.name': 'Citrus',
  'pal.citrus.subtitle': 'Forest & Gold',

  // ConfirmDialog
  'modal.confirm.typePrefix': 'To confirm, please type ',
  'modal.confirm.typeSuffix': ':',

  // MemoryInspectorModal
  'modal.mem.defaultForNextChat': 'Default template for the next new chat',
  'modal.mem.closeAria': 'Close Memory Inspector',
  'modal.mem.compressingBg': 'Compressing memory in background ({model}, Thinking: Off)…',
  'modal.mem.twoLevelActive': 'Two-level memory active',
  'modal.mem.savedPerChat': 'Saved per chat',
  'modal.mem.templateNextChat': 'Template for next chat',
  'modal.mem.twoLevelDesc':
    'Your full original chat remains 100% visible and unchanged. These parameters (window, chunk size, style & logbook) apply specifically to this chat — so you can tune them per model, context size, and token cost.',
  'modal.mem.on': 'On',
  'modal.mem.off': 'Off',
  'modal.mem.toggleAria': 'Toggle two-level memory',
  'modal.mem.slidingWindowLabel': 'Sliding window size (N original messages)',
  'modal.mem.chunkSizeLabel': 'Chunk size (block compression)',
  'modal.mem.retentionDescAll':
    'All messages in window (images stay in API context as long as text)',
  'modal.mem.retentionDescOne':
    '1 message only (direct analysis – saves ~90% image tokens, image is dropped right after reply)',
  'modal.mem.retentionDescShort':
    '{count} messages (ideal for quick follow-up questions on the same image)',
  'modal.mem.retentionDescLong':
    '{count} messages (longer visual memory, higher token usage)',
  'modal.mem.imageRetentionLabel': 'Include images in short-term memory:',
  'modal.mem.imageRetentionAlwaysBadge':
    'Always active (even when two-level memory is disabled)',
  'modal.mem.allWithCount': 'All ({count})',
  'modal.mem.metricOrigMsgs': 'Original msgs',
  'modal.mem.metricCompressedUpTo': 'Compressed up to',
  'modal.mem.msgNumber': 'Msg #{index}',
  'modal.mem.metricUncompressed': 'Uncompressed',
  'modal.mem.metricLogbookBlocks': 'Logbook blocks',
  'modal.mem.dueOneHint':
    '1 block is ready to compress ({msgs} msgs). At least {window} newest messages always remain in the original window.',
  'modal.mem.dueManyHint':
    '{blocks} blocks are ready to compress ({msgs} msgs). At least {window} newest messages always remain in the original window.',
  'modal.mem.normalModeHint':
    'In normal operation, between {window} and {max} messages stay directly in the original window; starting at {threshold}, a {chunk}-message block is compressed automatically.',
  'modal.mem.bgModelBtn': 'Background model: {model} (Thinking: Off)',
  'modal.mem.compressNeedMinTitle': 'At least {count} uncompressed messages required',
  'modal.mem.compressDueManyTitle':
    'Compress all {blocks} due {chunk}-message blocks sequentially',
  'modal.mem.compressOldestTitle':
    'Summarize the oldest {count} uncompressed messages now',
  'modal.mem.compressDueManyBtn': 'Compress all {blocks} due blocks',
  'modal.mem.compressDueOneBtn': 'Compress due {chunk}-msg block',
  'modal.mem.compressEarlyBtn': 'Compress oldest {chunk}-msg chunk early',
  'modal.mem.styleSectionTitle': '1. Relationship & Style Profile (styleAndFacts)',
  'modal.mem.wordCountTarget': '{count} words · target max. 150–200',
  'modal.mem.stylePlaceholderFull':
    'No bullet points recorded yet. You can also manually add facts, preferred tone, names, or context here (e.g. “User works on Linux Mint with RX 9070 XT”).',
  'modal.mem.logbookTitle': '2. Stenography Logbook ({count} blocks)',
  'modal.mem.logbookDeleteNote':
    'Deleting only removes the summary block — original messages are preserved.',
  'modal.mem.logbookEmpty':
    'No compressed blocks yet. Once {threshold} uncompressed messages are reached, Matrixel automatically summarizes the oldest {chunk} messages in the background.',
  'modal.mem.blockHeaderRange': '[Msg {from}–{to}]',
  'modal.mem.recompressTitle': 'Re-summarize from original messages {from}–{to}',
  'modal.mem.recompressBtn': 'Re-summarize',
  'modal.mem.deleteBlockTitle': 'Delete block (pointer adjusts automatically)',
  'modal.mem.deleteBlockAria': 'Delete block Msg {from}–{to}',
  'modal.mem.includedSourceMsgs':
    'Included original messages ({count}: Msg #{from}–#{to})',
  'modal.mem.aiSpeaker': 'AI',
  'modal.mem.uncompressedSummary':
    'Currently uncompressed in original window: {count} messages (Msg #{from}–#{to})',

  // SettingsModal & App Dropdowns
  'modal.set.versionEdition': 'Matrixel v{version} • World Edition',
  'modal.set.activeModelWithId': 'Active model ({model})',
  'modal.set.restoreSavedTempAria': 'Restore saved temperature value',
  'modal.set.restoreSavedCtxAria': 'Restore saved context window',
  'modal.set.resetProfileBaseline': 'Reset to profile baseline ({value})',
  'modal.set.discardChangesTitle': 'Discard all changes and reload saved values',
  'modal.set.envPlaceholderValue': 'your-api-key',
  'modal.set.savedLower': 'saved',
  'modal.set.saveLocalModelDefaultTitle': 'Save this model as default AI for new chats',
  'modal.set.defaultAiShort': 'Default AI',
  'modal.common.optional': 'optional',
  'modal.preset.linuxOllama': 'Linux Ollama',
  'modal.preset.lmStudio': 'LM Studio',
  'modal.preset.llamaCpp': 'llama.cpp Server',
  'modal.ctx.modelDefault': 'Model default (Modelfile)',
  'modal.ctx.defaultModelfile': 'Default (Modelfile)',
  'modal.ctx.tokensCount': '{count} tokens',
  'modal.ctx.stdShort': 'Def',
  'modal.vision.groupLmStudio': 'LM Studio / llama.cpp',
  'modal.vision.lmStudioLocal': 'LM Studio / Local',
  'modal.supa.urlPlaceholder': 'https://your-project.supabase.co',
  'modal.supa.anonKeyPlaceholder': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  'modal.app.logoAlt': 'Matrixel Logo',
  'modal.app.brandName': 'Matrixel',
  'modal.app.e2eeBadgeShort': 'E2EE',
  'modal.app.manualGeminiPlaceholder': 'gemini-2.5-pro',
  'modal.app.chatThinkingOverride': 'Chat: {mode}',
  'modal.app.chatTempOverride': 'Chat T {temp}',
  'modal.app.chatPrefix': 'Chat',
  'modal.engine.ollamaShort': 'Ollama',
  'modal.engine.lmStudioShort': 'LM Studio',
  'modal.provider.geminiShort': 'Gemini',
  'modal.app.quotaGuardPaused':
    'Quota Guard active: Sync paused for approx. {mins} min – Matrixel continues in local-first mode.',
  'modal.app.googleSignInFailed':
    'Google sign-in failed. Please allow popups and try again.',
  'modal.app.noSourceMsgsInRange': 'No original messages found in range [{from}–{to}].',
  'modal.app.geminiLiveLoadFailed': 'Could not load Gemini models.',
  'modal.app.autoRouterStep': 'Auto-Router → {thinking}: {tier}',

  // Utility Model Notes
  'modal.utility.note31Lite': 'Recommended · Ultra-low cost, Thinking disabled (MINIMAL)',
  'modal.utility.note25Lite': 'Very low cost · thinkingBudget: 0 (with Flash-Lite fallback)',
  'modal.utility.note25Flash': 'Precise summarization · thinkingBudget: 0',

  // Cloud Provider Summaries
  'prov.gemini.summary':
    'Built-in 1M context, live web search, image generation, and memory tools.',
  'prov.openrouter.summary':
    'One account & one key for almost all models (Claude, ChatGPT, DeepSeek, Qwen) without separate subscriptions.',
  'prov.anthropic.summary':
    'Very natural writing, strong coding, and reliable PDF/document analysis.',
  'prov.openai.summary':
    'The classic behind ChatGPT (GPT-5, GPT-4o, o4-mini) for everyday tasks, logic, and code.',
  'prov.mistral.summary':
    'European provider from Paris (GDPR-friendly) with fast all-round and coding models.',

  // Model Catalog Metadata
  'modal.model.paidKey': 'Paid Key',
  'modal.model.customTagline': 'Custom model via {provider}',

  // Model Roles
  'modelRole.allrounder': 'All-rounder',
  'modelRole.instant': 'Instant reply',
  'modelRole.codingAnalysis': 'Coding & Analysis',
  'modelRole.complexLogic': 'Complex logic',
  'modelRole.deepThinking': 'Deep thinking',
  'modelRole.proPreview': 'Pro Preview',
  'modelRole.pro': 'Pro',
  'modelRole.fastStrong': 'Fast & Strong',
  'modelRole.imageStudio': 'Image Studio',
  'modelRole.image4kPro': '4K Image Pro',
  'modelRole.textCode': 'Text & Code',
  'modelRole.flagship': 'Flagship',
  'modelRole.reasoning': 'Reasoning',
  'modelRole.openWeight': 'Open-Weight',
  'modelRole.proDepth': 'Pro & Depth',
  'modelRole.fast': 'Fast',
  'modelRole.everyday': 'Everyday',
  'modelRole.classic': 'Classic',
  'modelRole.logicCode': 'Logic & Code',
  'modelRole.euFlagship': 'EU Flagship',
  'modelRole.euEveryday': 'Everyday (EU)',
  'modelRole.euCoding': 'Coding (EU)',
  'modelRole.cloud': 'Cloud',

  // Model Context Labels
  'modelCtx.1m': '1M context',
  'modelCtx.400k': '400K context',
  'modelCtx.256k': '256K context',
  'modelCtx.200k': '200K context',
  'modelCtx.128k': '128K context',
  'modelCtx.200k_1m': '200K–1M',
  'modelCtx.1kImg': '1K image',
  'modelCtx.1k4kImg': '1K–4K image',
  'modelCtx.cloud': 'Cloud',

  // Model Speed Labels
  'modelSpeed.fast': 'Fast',
  'modelSpeed.veryFast': 'Very fast',
  'modelSpeed.balanced': 'Balanced',
  'modelSpeed.thorough': 'Thorough',
  'modelSpeed.highQuality': 'High quality',
  'modelSpeed.flexible': 'Flexible',

  // Model Capabilities
  'modelCap.web': 'Web',
  'modelCap.pdfFiles': 'PDF & Files',
  'modelCap.imageTool': 'Image Tool',
  'modelCap.xhighThinking': 'XHigh Thinking',
  'modelCap.architecture': 'Architecture',
  'modelCap.reasoning': 'Reasoning',
  'modelCap.thinking': 'Thinking',
  'modelCap.textToImage': 'Text-to-Image',
  'modelCap.imageEdit': 'Image Edit',
  'modelCap.output4k': '4K Output',
  'modelCap.detailEdit': 'Detail Edit',
  'modelCap.naturalStyle': 'Natural style',
  'modelCap.coding': 'Coding',
  'modelCap.vision': 'Vision',
  'modelCap.logic': 'Logic',
  'modelCap.code': 'Code',
  'modelCap.stepByStep': 'Step-by-step',
  'modelCap.math': 'Math',
  'modelCap.veryCheap': 'Very affordable',
  'modelCap.multilingual': 'Multilingual',
  'modelCap.cheap': 'Affordable',
  'modelCap.textStyle': 'Text & Style',
  'modelCap.pdfVision': 'PDF & Vision',
  'modelCap.deepThinking': 'Deep thinking',
  'modelCap.shortAnswers': 'Short replies',
  'modelCap.everyday': 'Everyday',
  'modelCap.economical': 'Economical',
  'modelCap.temperature': 'Temperature',
  'modelCap.debugging': 'Debugging',
  'modelCap.gdprFriendly': 'GDPR-friendly',
  'modelCap.programming': 'Programming',
  'modelCap.refactoring': 'Refactoring',

  // Curated Model Taglines
  'modelTag.gemini-4-hydrogen':
    'Best everyday balance for conversations, documents, web search, and automatic images',
  'modelTag.gemini-3.1-flash-lite':
    'Minimal latency for quick follow-ups, drafts, and fast summaries',
  'modelTag.gemini-4-argon':
    'Precise for code, mathematics, technical questions, and structured evaluations',
  'modelTag.gemini-4-neon':
    'Built for demanding research, large document synthesis, and complex code',
  'modelTag.gemini-4-carbon':
    'Maximum reasoning depth for system architecture, tricky debugging, and proofs',
  'modelTag.gemini-3.1-pro-preview':
    'Latest Gemini 3.1 Pro Preview model for complex analysis, code, and documents',
  'modelTag.gemini-2.5-pro':
    'Proven Pro model with Thinking for deep analysis, math, and programming',
  'modelTag.gemini-2.5-flash':
    'Proven, fast everyday model with optional Thinking budget',
  'modelTag.gemini-3.1-flash-lite-image':
    'Generates and edits images directly from your prompt in seconds',
  'modelTag.gemini-nano-banana-2.1':
    'Detailed high-end image generation and photo retouching up to 4K',
  'modelTag.openrouter:anthropic/claude-sonnet-4.5':
    'Use Claude directly via your OpenRouter key without a separate Anthropic account',
  'modelTag.openrouter:openai/gpt-5':
    'Use OpenAI’s flagship model flexibly via OpenRouter credit',
  'modelTag.openrouter:deepseek/deepseek-r1':
    'Strong reasoning model for tricky logic & code at very low token prices',
  'modelTag.openrouter:qwen/qwen3-235b-a22b':
    'Large open-weight cloud model with strong price-performance ratio',
  'modelTag.anthropic:claude-sonnet-5-5':
    'Ideal for clear writing, clean code, and thorough document work',
  'modelTag.anthropic:claude-opus-5-5':
    'Anthropic’s strongest model for large codebases, contracts, and complex tasks',
  'modelTag.anthropic:claude-haiku-5-5':
    'Snappy Claude model for quick everyday questions, translations, and drafts',
  'modelTag.openai:gpt-5':
    'OpenAI’s current flagship for demanding tasks, code, and planning',
  'modelTag.openai:gpt-5-mini':
    'Balanced ChatGPT everyday model with low latency and low cost',
  'modelTag.openai:gpt-4o':
    'Proven all-round model with fine temperature control and vision support',
  'modelTag.openai:o4-mini':
    'Specialist for mathematics, tricky code, and step-by-step reasoning',
  'modelTag.mistral:mistral-large-latest':
    'Powerful European flagship model from France for demanding texts & analysis',
  'modelTag.mistral:mistral-small-latest':
    'Fast European everyday model for summaries and emails',
  'modelTag.mistral:codestral-latest':
    'Specially trained for programming, scripts, and code reviews',
};
