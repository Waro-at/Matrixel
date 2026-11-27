export const zh: Record<string, string> = {
  // Default System Prompt (auto-switched on language change when unmodified)
  'sys.defaultPrompt':
    '你是 Matrixel，一位精准、乐于助人的 AI 助手。除非用户使用其他语言，否则请用清晰、有条理的中文回答。',

  // Color Palettes
  'pal.ocean.name': '海洋',
  'pal.ocean.subtitle': '蔚蓝与青色',
  'pal.aurora.name': '极光',
  'pal.aurora.subtitle': '翡翠与青绿',
  'pal.sunset.name': '日落',
  'pal.sunset.subtitle': '珊瑚与琥珀',
  'pal.berry.name': '浆果',
  'pal.berry.subtitle': '品红与靛蓝',
  'pal.citrus.name': '青柠',
  'pal.citrus.subtitle': '森绿与鎏金',

  // ConfirmDialog
  'modal.confirm.typePrefix': '请输入 ',
  'modal.confirm.typeSuffix': ' 以确认：',

  // MemoryInspectorModal
  'modal.mem.defaultForNextChat': '下一个新对话的默认模板',
  'modal.mem.closeAria': '关闭记忆检查器',
  'modal.mem.compressingBg':
    '正在后台压缩记忆（{model}，思考：关闭）…',
  'modal.mem.twoLevelActive': '双层记忆已启用',
  'modal.mem.savedPerChat': '按对话保存',
  'modal.mem.templateNextChat': '新对话模板',
  'modal.mem.twoLevelDesc':
    '完整的原始对话始终保持 100% 原样可见。这些参数（窗口大小、分块大小、偏好档案与摘要日志）仅针对当前对话生效——方便你按模型、上下文窗口与 Token 价格灵活调整。',
  'modal.mem.on': '开',
  'modal.mem.off': '关',
  'modal.mem.toggleAria': '切换双层记忆',
  'modal.mem.slidingWindowLabel': '滑动窗口大小（保留 N 条原始消息）',
  'modal.mem.chunkSizeLabel': '分块大小（按块批量压缩）',
  'modal.mem.retentionDescAll':
    '窗口内全部消息（图片在 API 上下文中保留的时间与文本相同）',
  'modal.mem.retentionDescOne':
    '仅 1 条消息（直接分析 – 节省约 90% 图片 Token，回复后立即移除图片）',
  'modal.mem.retentionDescShort':
    '{count} 条消息（适合针对同一张图片进行简短追问）',
  'modal.mem.retentionDescLong':
    '{count} 条消息（更长的视觉记忆，Token 消耗较高）',
  'modal.mem.imageRetentionLabel': '短期记忆中保留图片：',
  'modal.mem.imageRetentionAlwaysBadge':
    '始终生效（即使双层记忆处于关闭状态）',
  'modal.mem.allWithCount': '全部 ({count})',
  'modal.mem.metricOrigMsgs': '原始消息',
  'modal.mem.metricCompressedUpTo': '已压缩至',
  'modal.mem.msgNumber': '消息 #{index}',
  'modal.mem.metricUncompressed': '未压缩',
  'modal.mem.metricLogbookBlocks': '摘要分块',
  'modal.mem.dueOneHint':
    '已有 1 个分块可压缩（{msgs} 条消息）。最新的至少 {window} 条消息始终保留在原始窗口中。',
  'modal.mem.dueManyHint':
    '已有 {blocks} 个分块可压缩（{msgs} 条消息）。最新的至少 {window} 条消息始终保留在原始窗口中。',
  'modal.mem.normalModeHint':
    '正常运行下，原始窗口中会直接保留 {window} 至 {max} 条消息；达到 {threshold} 条时将自动压缩 {chunk} 条为一个分块。',
  'modal.mem.bgModelBtn': '后台模型：{model}（思考：关闭）',
  'modal.mem.compressNeedMinTitle': '至少需要 {count} 条未压缩消息',
  'modal.mem.compressDueManyTitle':
    '依次压缩全部 {blocks} 个待处理的 {chunk} 条消息分块',
  'modal.mem.compressOldestTitle':
    '立即摘要最早的 {count} 条未压缩消息',
  'modal.mem.compressDueManyBtn': '压缩全部 {blocks} 个待处理分块',
  'modal.mem.compressDueOneBtn': '压缩待处理的 {chunk} 条分块',
  'modal.mem.compressEarlyBtn': '提前压缩最早的 {chunk} 条分块',
  'modal.mem.styleSectionTitle': '1. 沟通偏好与事实档案 (styleAndFacts)',
  'modal.mem.wordCountTarget': '{count} 词 · 目标上限 150–200',
  'modal.mem.stylePlaceholderFull':
    '尚未记录要点。你也可以在此手动添加事实、偏好语气、称呼或背景信息（例如：“用户使用配备 RX 9070 XT 的 Linux Mint”）。',
  'modal.mem.logbookTitle': '2. 速记摘要日志（{count} 个分块）',
  'modal.mem.logbookDeleteNote':
    '删除仅移除摘要分块——原始聊天消息仍会完整保留。',
  'modal.mem.logbookEmpty':
    '暂无已压缩分块。当未压缩消息达到 {threshold} 条时，Matrixel 会在后台自动摘要最早的 {chunk} 条消息。',
  'modal.mem.blockHeaderRange': '[消息 {from}–{to}]',
  'modal.mem.recompressTitle': '根据原始消息 {from}–{to} 重新生成摘要',
  'modal.mem.recompressBtn': '重新摘要',
  'modal.mem.deleteBlockTitle': '删除分块（指针将自动校准）',
  'modal.mem.deleteBlockAria': '删除分块 消息 {from}–{to}',
  'modal.mem.includedSourceMsgs':
    '包含的原始消息（{count} 条：消息 #{from}–#{to}）',
  'modal.mem.aiSpeaker': 'AI',
  'modal.mem.uncompressedSummary':
    '当前原始窗口中未压缩：{count} 条消息（消息 #{from}–#{to}）',

  // SettingsModal & App Dropdowns
  'modal.set.versionEdition': 'Matrixel v{version} • 全球版',
  'modal.set.activeModelWithId': '当前模型 ({model})',
  'modal.set.restoreSavedTempAria': '恢复已保存的温度数值',
  'modal.set.restoreSavedCtxAria': '恢复已保存的上下文窗口',
  'modal.set.resetProfileBaseline': '重置为配置基准 ({value})',
  'modal.set.discardChangesTitle':
    '放弃全部更改并重新加载已保存的设置',
  'modal.set.envPlaceholderValue': 'your-api-key',
  'modal.set.savedLower': '已保存',
  'modal.set.saveLocalModelDefaultTitle':
    '将此模型保存为新建对话的默认 AI',
  'modal.set.defaultAiShort': '默认 AI',
  'modal.common.optional': '可选',
  'modal.preset.linuxOllama': 'Linux Ollama',
  'modal.preset.lmStudio': 'LM Studio',
  'modal.preset.llamaCpp': 'llama.cpp 服务器',
  'modal.ctx.modelDefault': '模型默认 (Modelfile)',
  'modal.ctx.defaultModelfile': '默认 (Modelfile)',
  'modal.ctx.tokensCount': '{count} Tokens',
  'modal.ctx.stdShort': '默认',
  'modal.vision.groupLmStudio': 'LM Studio / llama.cpp',
  'modal.vision.lmStudioLocal': 'LM Studio / 本地',
  'modal.supa.urlPlaceholder': 'https://your-project.supabase.co',
  'modal.supa.anonKeyPlaceholder': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  'modal.app.logoAlt': 'Matrixel 标志',
  'modal.app.brandName': 'Matrixel',
  'modal.app.e2eeBadgeShort': 'E2EE',
  'modal.app.manualGeminiPlaceholder': 'gemini-2.5-pro',
  'modal.app.chatThinkingOverride': '对话：{mode}',
  'modal.app.chatTempOverride': '对话 T {temp}',
  'modal.app.chatPrefix': '对话',
  'modal.engine.ollamaShort': 'Ollama',
  'modal.engine.lmStudioShort': 'LM Studio',
  'modal.provider.geminiShort': 'Gemini',
  'modal.app.quotaGuardPaused':
    '配额保护已启用：同步暂停约 {mins} 分钟 — Matrixel 继续以本地优先模式运行。',
  'modal.app.googleSignInFailed':
    'Google 登录失败，请允许浏览器弹出窗口后重试。',
  'modal.app.noSourceMsgsInRange':
    '在 [{from}–{to}] 范围内未找到原始消息。',
  'modal.app.geminiLiveLoadFailed': '无法加载 Gemini 模型列表。',
  'modal.app.autoRouterStep': '自动路由 → {thinking}：{tier}',

  // Utility Model Notes
  'modal.utility.note31Lite': '推荐 · 超低成本，思考已关闭 (MINIMAL)',
  'modal.utility.note25Lite':
    '极低成本 · thinkingBudget: 0（含 Flash-Lite 回退）',
  'modal.utility.note25Flash': '精准摘要 · thinkingBudget: 0',

  // Cloud Provider Summaries
  'prov.gemini.summary':
    '原生集成 1M 上下文、实时联网搜索、图像生成与记忆工具。',
  'prov.openrouter.summary':
    '无需分别订阅，一个账号与一把密钥即可调用几乎所有主流模型（Claude、ChatGPT、DeepSeek、Qwen）。',
  'prov.anthropic.summary':
    '文风自然流畅，编程能力强，PDF 与长文档分析稳定可靠。',
  'prov.openai.summary':
    'ChatGPT 背后的经典模型系列（GPT-5、GPT-4o、o4-mini），适合日常交流、逻辑与代码。',
  'prov.mistral.summary':
    '来自巴黎的欧洲服务商（注重 GDPR 合规），提供高速通用与代码模型。',

  // Model Catalog Metadata
  'modal.model.paidKey': '付费密钥',
  'modal.model.customTagline': '通过 {provider} 接入的自定义模型',

  // Model Roles
  'modelRole.allrounder': '全能助手',
  'modelRole.instant': '即时响应',
  'modelRole.codingAnalysis': '代码与分析',
  'modelRole.complexLogic': '复杂逻辑',
  'modelRole.deepThinking': '深度思考',
  'modelRole.proPreview': 'Pro 预览版',
  'modelRole.pro': 'Pro',
  'modelRole.fastStrong': '高速强力',
  'modelRole.imageStudio': '图像工坊',
  'modelRole.image4kPro': '4K 图像专家',
  'modelRole.textCode': '文本与代码',
  'modelRole.flagship': '旗舰模型',
  'modelRole.reasoning': '逻辑推理',
  'modelRole.openWeight': '开放权重',
  'modelRole.proDepth': '专业与深度',
  'modelRole.fast': '高速',
  'modelRole.everyday': '日常通用',
  'modelRole.classic': '经典模型',
  'modelRole.logicCode': '逻辑与代码',
  'modelRole.euFlagship': '欧洲旗舰',
  'modelRole.euEveryday': '日常通用（欧盟）',
  'modelRole.euCoding': '代码专用（欧盟）',
  'modelRole.cloud': '云端',

  // Model Context Labels
  'modelCtx.1m': '1M 上下文',
  'modelCtx.400k': '400K 上下文',
  'modelCtx.256k': '256K 上下文',
  'modelCtx.200k': '200K 上下文',
  'modelCtx.128k': '128K 上下文',
  'modelCtx.200k_1m': '200K–1M',
  'modelCtx.1kImg': '1K 图像',
  'modelCtx.1k4kImg': '1K–4K 图像',
  'modelCtx.cloud': '云端',

  // Model Speed Labels
  'modelSpeed.fast': '快速',
  'modelSpeed.veryFast': '极速',
  'modelSpeed.balanced': '均衡',
  'modelSpeed.thorough': '深入细致',
  'modelSpeed.highQuality': '高品质',
  'modelSpeed.flexible': '灵活',

  // Model Capabilities
  'modelCap.web': '联网',
  'modelCap.pdfFiles': 'PDF 与文件',
  'modelCap.imageTool': '绘图工具',
  'modelCap.xhighThinking': '超深思考',
  'modelCap.architecture': '架构设计',
  'modelCap.reasoning': '推理',
  'modelCap.thinking': '思考',
  'modelCap.textToImage': '文生图',
  'modelCap.imageEdit': '图像编辑',
  'modelCap.output4k': '4K 输出',
  'modelCap.detailEdit': '细节精修',
  'modelCap.naturalStyle': '自然文风',
  'modelCap.coding': '编程',
  'modelCap.vision': '视觉理解',
  'modelCap.logic': '逻辑',
  'modelCap.code': '代码',
  'modelCap.stepByStep': '逐步推理',
  'modelCap.math': '数学',
  'modelCap.veryCheap': '超低成本',
  'modelCap.multilingual': '多语言',
  'modelCap.cheap': '经济实惠',
  'modelCap.textStyle': '写作与文风',
  'modelCap.pdfVision': 'PDF 与视觉',
  'modelCap.deepThinking': '深度思考',
  'modelCap.shortAnswers': '简短回复',
  'modelCap.everyday': '日常使用',
  'modelCap.economical': '节省开销',
  'modelCap.temperature': '温度调节',
  'modelCap.debugging': '代码调试',
  'modelCap.gdprFriendly': 'GDPR 友好',
  'modelCap.programming': '程序设计',
  'modelCap.refactoring': '代码重构',

  // Curated Model Taglines
  'modelTag.gemini-4-hydrogen':
    '兼顾日常对话、文档处理、联网搜索与自动绘图的最佳均衡模型',
  'modelTag.gemini-3.1-flash-lite':
    '极低延迟，适合简短追问、草稿撰写与快速摘要',
  'modelTag.gemini-4-argon':
    '擅长代码编写、数学计算、技术问答与结构化分析',
  'modelTag.gemini-4-neon':
    '专为深度调研、长文档综合分析与高难度代码而打造',
  'modelTag.gemini-4-carbon':
    '最高思考深度，胜任系统架构设计、疑难调试与严密推导',
  'modelTag.gemini-3.1-pro-preview':
    '适用于复杂分析、代码与长文档的最新 Gemini 3.1 Pro Preview 模型',
  'modelTag.gemini-2.5-pro':
    '成熟可靠的思考型 Pro 模型，擅长深度分析、数学与编程',
  'modelTag.gemini-2.5-flash':
    '成熟高速的日常通用模型，支持可选思考预算',
  'modelTag.gemini-3.1-flash-lite-image':
    '根据提示词在数秒内直接生成或编辑图片',
  'modelTag.gemini-nano-banana-2.1':
    '最高支持 4K 的高精度细节图像生成与照片精修',
  'modelTag.openrouter:anthropic/claude-sonnet-4.5':
    '无需单独注册 Anthropic 账号，直接通过 OpenRouter 密钥使用 Claude',
  'modelTag.openrouter:openai/gpt-5':
    '通过 OpenRouter 余额灵活按量调用 OpenAI 旗舰模型',
  'modelTag.openrouter:deepseek/deepseek-r1':
    '以极低 Token 价格处理复杂逻辑与代码的强大推理模型',
  'modelTag.openrouter:qwen/qwen3-235b-a22b':
    '性价比突出的大型开放权重云端模型',
  'modelTag.anthropic:claude-sonnet-5-5':
    '非常适合清晰写作、整洁代码与深入细致的文档工作',
  'modelTag.anthropic:claude-opus-5-5':
    'Anthropic 最强旗舰，轻松应对大型代码库、合同审阅与复杂任务',
  'modelTag.anthropic:claude-haiku-5-5':
    '轻快敏捷的 Claude 模型，适合日常快问快答、翻译与草稿',
  'modelTag.openai:gpt-5':
    'OpenAI 当前旗舰模型，胜任高要求任务、编程与规划',
  'modelTag.openai:gpt-5-mini':
    '低延迟、低成本且表现均衡的 ChatGPT 日常模型',
  'modelTag.openai:gpt-4o':
    '支持精细温度调节与图像理解的成熟全能模型',
  'modelTag.openai:o4-mini':
    '专注于数学推导、复杂代码与逐步推理的专业模型',
  'modelTag.mistral:mistral-large-latest':
    '来自法国的高性能欧洲旗舰模型，擅长高质量写作与分析',
  'modelTag.mistral:mistral-small-latest':
    '适合日常摘要与邮件撰写的轻快欧洲模型',
  'modelTag.mistral:codestral-latest':
    '专为程序设计、脚本编写与代码审查训练的模型',
};
