export const ru: Record<string, string> = {
  // Default System Prompt (auto-switched on language change when unmodified)
  'sys.defaultPrompt':
    'Ты — Matrixel, точный и полезный ИИ-ассистент. Отвечай чётко, структурированно и на русском языке, если пользователь не использует другой язык.',

  // Color Palettes
  'pal.ocean.name': 'Океан',
  'pal.ocean.subtitle': 'Синий и Голубой',
  'pal.aurora.name': 'Северное сияние',
  'pal.aurora.subtitle': 'Изумруд и Бирюза',
  'pal.sunset.name': 'Закат',
  'pal.sunset.subtitle': 'Коралл и Янтарь',
  'pal.berry.name': 'Ягода',
  'pal.berry.subtitle': 'Пурпур и Индиго',
  'pal.citrus.name': 'Лайм',
  'pal.citrus.subtitle': 'Лесной зелёный и Золото',

  // ConfirmDialog
  'modal.confirm.typePrefix': 'Для подтверждения введите ',
  'modal.confirm.typeSuffix': ':',

  // MemoryInspectorModal
  'modal.mem.defaultForNextChat': 'Шаблон по умолчанию для следующего нового чата',
  'modal.mem.closeAria': 'Закрыть инспектор памяти',
  'modal.mem.compressingBg':
    'Память сжимается в фоне ({model}, Размышление: Выкл.)…',
  'modal.mem.twoLevelActive': 'Двухуровневая память активна',
  'modal.mem.savedPerChat': 'Сохраняется для чата',
  'modal.mem.templateNextChat': 'Шаблон для следующего чата',
  'modal.mem.twoLevelDesc':
    'Весь исходный чат остаётся для вас на 100 % видимым и неизменным. Эти параметры (окно, размер блока, стиль и журнал) действуют специально для этого чата — вы можете настроить их под модель, размер контекста и стоимость токенов.',
  'modal.mem.on': 'Вкл.',
  'modal.mem.off': 'Выкл.',
  'modal.mem.toggleAria': 'Переключить двухуровневую память',
  'modal.mem.slidingWindowLabel': 'Размер скользящего окна (N исходных сообщений)',
  'modal.mem.chunkSizeLabel': 'Размер блока (поблочное сжатие)',
  'modal.mem.retentionDescAll':
    'Все сообщения в окне (изображения остаются в контексте API столько же, сколько и текст)',
  'modal.mem.retentionDescOne':
    'Только 1 сообщение (прямой анализ — экономит ~90 % токенов изображений, снимок сбрасывается сразу после ответа)',
  'modal.mem.retentionDescShort':
    '{count} сообщения (идеально для коротких уточнений по тому же изображению)',
  'modal.mem.retentionDescLong':
    '{count} сообщений (более долгая визуальная память, повышенный расход токенов)',
  'modal.mem.imageRetentionLabel': 'Передавать изображения в краткосрочной памяти:',
  'modal.mem.imageRetentionAlwaysBadge':
    'Действует всегда (даже при выключенной двухуровневой памяти)',
  'modal.mem.allWithCount': 'Все ({count})',
  'modal.mem.metricOrigMsgs': 'Исх. сообщ.',
  'modal.mem.metricCompressedUpTo': 'Сжато до',
  'modal.mem.msgNumber': 'Сообщ. #{index}',
  'modal.mem.metricUncompressed': 'Не сжато',
  'modal.mem.metricLogbookBlocks': 'Блоки журнала',
  'modal.mem.dueOneHint':
    '1 блок готов к сжатию ({msgs} сообщ.). Минимум {window} новейших сообщений всегда остаются в исходном окне.',
  'modal.mem.dueManyHint':
    '{blocks} блока готовы к сжатию ({msgs} сообщ.). Минимум {window} новейших сообщений всегда остаются в исходном окне.',
  'modal.mem.normalModeHint':
    'В обычном режиме в исходном окне остаются от {window} до {max} сообщений; начиная с {threshold} автоматически сжимается блок из {chunk}.',
  'modal.mem.bgModelBtn': 'Фоновая модель: {model} (Размышление: Выкл.)',
  'modal.mem.compressNeedMinTitle': 'Требуется минимум {count} несжатых сообщений',
  'modal.mem.compressDueManyTitle':
    'Последовательно сжать все {blocks} готовых блока по {chunk}',
  'modal.mem.compressOldestTitle':
    'Сжать сейчас {count} самых старых несжатых сообщений',
  'modal.mem.compressDueManyBtn': 'Сжать все {blocks} готовых блока',
  'modal.mem.compressDueOneBtn': 'Сжать готовый блок ({chunk})',
  'modal.mem.compressEarlyBtn': 'Досрочно сжать старейший блок ({chunk})',
  'modal.mem.styleSectionTitle': '1. Профиль общения и стиля (styleAndFacts)',
  'modal.mem.wordCountTarget': '{count} слов · цель макс. 150–200',
  'modal.mem.stylePlaceholderFull':
    'Заметки пока не записаны. Вы также можете вручную добавить факты, желаемый тон, имена или контекст (напр., «Пользователь работает на Linux Mint с RX 9070 XT»).',
  'modal.mem.logbookTitle': '2. Стенографический журнал ({count} блоков)',
  'modal.mem.logbookDeleteNote':
    'Удаление убирает только блок сводки — исходные сообщения сохраняются.',
  'modal.mem.logbookEmpty':
    'Сжатых блоков пока нет. Как только накопится {threshold} несжатых сообщений, Matrixel автоматически сожмёт старейшие {chunk} в фоновом режиме.',
  'modal.mem.blockHeaderRange': '[Сообщ. {from}–{to}]',
  'modal.mem.recompressTitle': 'Пересжать заново из исходных сообщений {from}–{to}',
  'modal.mem.recompressBtn': 'Пересжать заново',
  'modal.mem.deleteBlockTitle': 'Удалить блок (указатель скорректируется автоматически)',
  'modal.mem.deleteBlockAria': 'Удалить блок Сообщ. {from}–{to}',
  'modal.mem.includedSourceMsgs':
    'Включённые исходные сообщения ({count}: Сообщ. #{from}–#{to})',
  'modal.mem.aiSpeaker': 'ИИ',
  'modal.mem.uncompressedSummary':
    'Сейчас не сжато в исходном окне: {count} сообщений (Сообщ. #{from}–#{to})',

  // SettingsModal & App Dropdowns
  'modal.set.versionEdition': 'Matrixel v{version} • Мировое издание',
  'modal.set.activeModelWithId': 'Активная модель ({model})',
  'modal.set.restoreSavedTempAria': 'Восстановить сохранённую температуру',
  'modal.set.restoreSavedCtxAria': 'Восстановить сохранённое окно контекста',
  'modal.set.resetProfileBaseline': 'К базовым настройкам профиля ({value})',
  'modal.set.discardChangesTitle':
    'Отменить все изменения и загрузить сохранённые значения',
  'modal.set.envPlaceholderValue': 'ваш-api-ключ',
  'modal.set.savedLower': 'сохранено',
  'modal.set.saveLocalModelDefaultTitle':
    'Сохранить эту модель как ИИ по умолчанию для новых чатов',
  'modal.set.defaultAiShort': 'ИИ по умолч.',
  'modal.common.optional': 'необязательно',
  'modal.preset.linuxOllama': 'Linux Ollama',
  'modal.preset.lmStudio': 'LM Studio',
  'modal.preset.llamaCpp': 'Сервер llama.cpp',
  'modal.ctx.modelDefault': 'Стандарт модели (Modelfile)',
  'modal.ctx.defaultModelfile': 'По умолчанию (Modelfile)',
  'modal.ctx.tokensCount': '{count} токенов',
  'modal.ctx.stdShort': 'Стд',
  'modal.vision.groupLmStudio': 'LM Studio / llama.cpp',
  'modal.vision.lmStudioLocal': 'LM Studio / Локально',
  'modal.supa.urlPlaceholder': 'https://vash-proekt.supabase.co',
  'modal.supa.anonKeyPlaceholder': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  'modal.app.logoAlt': 'Логотип Matrixel',
  'modal.app.brandName': 'Matrixel',
  'modal.app.e2eeBadgeShort': 'E2EE',
  'modal.app.manualGeminiPlaceholder': 'gemini-2.5-pro',
  'modal.app.chatThinkingOverride': 'Чат: {mode}',
  'modal.app.chatTempOverride': 'Чат T {temp}',
  'modal.app.chatPrefix': 'Чат',
  'modal.engine.ollamaShort': 'Ollama',
  'modal.engine.lmStudioShort': 'LM Studio',
  'modal.provider.geminiShort': 'Gemini',
  'modal.app.quotaGuardPaused':
    'Защита лимита активна: синхронизация приостановлена примерно на {mins} мин — Matrixel продолжает работу в локальном режиме.',
  'modal.app.googleSignInFailed':
    'Не удалось войти через Google. Разрешите всплывающие окна и повторите попытку.',
  'modal.app.noSourceMsgsInRange':
    'Исходные сообщения в диапазоне [{from}–{to}] не найдены.',
  'modal.app.geminiLiveLoadFailed': 'Не удалось загрузить модели Gemini.',
  'modal.app.autoRouterStep': 'Авто-роутер → {thinking}: {tier}',

  // Utility Model Notes
  'modal.utility.note31Lite': 'Рекомендуется · Сверхэкономно, Размышление выключено (MINIMAL)',
  'modal.utility.note25Lite':
    'Очень экономно · thinkingBudget: 0 (с резервом Flash-Lite)',
  'modal.utility.note25Flash': 'Точная сводка · thinkingBudget: 0',

  // Cloud Provider Summaries
  'prov.gemini.summary':
    'Встроенный контекст 1M, веб-поиск, генерация изображений и инструменты памяти.',
  'prov.openrouter.summary':
    'Один аккаунт и один ключ почти для всех моделей (Claude, ChatGPT, DeepSeek, Qwen) без отдельных подписок.',
  'prov.anthropic.summary':
    'Естественный стиль письма, сильный код и надёжный анализ PDF и документов.',
  'prov.openai.summary':
    'Проверенная классика ChatGPT (GPT-5, GPT-4o, o4-mini) для повседневных задач, логики и кода.',
  'prov.mistral.summary':
    'Европейский провайдер из Парижа (с учётом GDPR) с быстрыми универсальными и кодовыми моделями.',

  // Model Catalog Metadata
  'modal.model.paidKey': 'Платный ключ',
  'modal.model.customTagline': 'Пользовательская модель через {provider}',

  // Model Roles
  'modelRole.allrounder': 'Универсал',
  'modelRole.instant': 'Мгновенный ответ',
  'modelRole.codingAnalysis': 'Код и Анализ',
  'modelRole.complexLogic': 'Сложная логика',
  'modelRole.deepThinking': 'Глубокое мышление',
  'modelRole.proPreview': 'Pro Preview',
  'modelRole.pro': 'Pro',
  'modelRole.fastStrong': 'Быстрый и Мощный',
  'modelRole.imageStudio': 'Фотостудия',
  'modelRole.image4kPro': '4K Изображения Pro',
  'modelRole.textCode': 'Текст и Код',
  'modelRole.flagship': 'Флагман',
  'modelRole.reasoning': 'Рассуждение',
  'modelRole.openWeight': 'Открытые веса',
  'modelRole.proDepth': 'Профи и Глубина',
  'modelRole.fast': 'Быстрый',
  'modelRole.everyday': 'Повседневный',
  'modelRole.classic': 'Классика',
  'modelRole.logicCode': 'Логика и Код',
  'modelRole.euFlagship': 'Флагман ЕС',
  'modelRole.euEveryday': 'Повседневный (ЕС)',
  'modelRole.euCoding': 'Код (ЕС)',
  'modelRole.cloud': 'Облако',

  // Model Context Labels
  'modelCtx.1m': 'Контекст 1M',
  'modelCtx.400k': 'Контекст 400K',
  'modelCtx.256k': 'Контекст 256K',
  'modelCtx.200k': 'Контекст 200K',
  'modelCtx.128k': 'Контекст 128K',
  'modelCtx.200k_1m': '200K–1M',
  'modelCtx.1kImg': 'Изобр. 1K',
  'modelCtx.1k4kImg': 'Изобр. 1K–4K',
  'modelCtx.cloud': 'Облако',

  // Model Speed Labels
  'modelSpeed.fast': 'Быстро',
  'modelSpeed.veryFast': 'Очень быстро',
  'modelSpeed.balanced': 'Сбалансировано',
  'modelSpeed.thorough': 'Основательно',
  'modelSpeed.highQuality': 'Высокое качество',
  'modelSpeed.flexible': 'Гибко',

  // Model Capabilities
  'modelCap.web': 'Веб',
  'modelCap.pdfFiles': 'PDF и Файлы',
  'modelCap.imageTool': 'Инструмент фото',
  'modelCap.xhighThinking': 'Мышление XHigh',
  'modelCap.architecture': 'Архитектура',
  'modelCap.reasoning': 'Рассуждение',
  'modelCap.thinking': 'Размышление',
  'modelCap.textToImage': 'Текст в фото',
  'modelCap.imageEdit': 'Редактор фото',
  'modelCap.output4k': 'Вывод 4K',
  'modelCap.detailEdit': 'Точная правка',
  'modelCap.naturalStyle': 'Живой стиль',
  'modelCap.coding': 'Кодинг',
  'modelCap.vision': 'Зрение',
  'modelCap.logic': 'Логика',
  'modelCap.code': 'Код',
  'modelCap.stepByStep': 'Шаг за шагом',
  'modelCap.math': 'Математика',
  'modelCap.veryCheap': 'Очень выгодно',
  'modelCap.multilingual': 'Многоязычный',
  'modelCap.cheap': 'Выгодно',
  'modelCap.textStyle': 'Текст и Стиль',
  'modelCap.pdfVision': 'PDF и Зрение',
  'modelCap.deepThinking': 'Глубокое мышление',
  'modelCap.shortAnswers': 'Краткие ответы',
  'modelCap.everyday': 'На каждый день',
  'modelCap.economical': 'Экономный',
  'modelCap.temperature': 'Температура',
  'modelCap.debugging': 'Отладка',
  'modelCap.gdprFriendly': 'С учётом GDPR',
  'modelCap.programming': 'Программирование',
  'modelCap.refactoring': 'Рефакторинг',

  // Curated Model Taglines
  'modelTag.gemini-4-hydrogen':
    'Лучший баланс на каждый день для бесед, документов, веб-поиска и автоматических изображений',
  'modelTag.gemini-3.1-flash-lite':
    'Минимальная задержка для быстрых вопросов, черновиков и кратких сводок',
  'modelTag.gemini-4-argon':
    'Точна в коде, математике, технических вопросах и структурированном анализе',
  'modelTag.gemini-4-neon':
    'Для сложных исследований, синтеза больших документов и непростого кода',
  'modelTag.gemini-4-carbon':
    'Максимальная глубина мышления для системной архитектуры, тонкой отладки и доказательств',
  'modelTag.gemini-3.1-pro-preview':
    'Актуальная модель Gemini 3.1 Pro Preview для сложного анализа, кода и документов',
  'modelTag.gemini-2.5-pro':
    'Проверенная Pro-модель с размышлением для глубокой аналитики, математики и программирования',
  'modelTag.gemini-2.5-flash':
    'Проверенная быстрая повседневная модель с опциональным бюджетом размышления',
  'modelTag.gemini-3.1-flash-lite-image':
    'Создаёт и редактирует изображения прямо по вашему запросу за считанные секунды',
  'modelTag.gemini-nano-banana-2.1':
    'Детализированная генерация изображений высокого класса и ретушь фото вплоть до 4K',
  'modelTag.openrouter:anthropic/claude-sonnet-4.5':
    'Используйте Claude напрямую через ваш ключ OpenRouter без отдельного аккаунта Anthropic',
  'modelTag.openrouter:openai/gpt-5':
    'Гибко оплачивайте флагманскую модель OpenAI с баланса OpenRouter',
  'modelTag.openrouter:deepseek/deepseek-r1':
    'Мощная рассуждающая модель для сложной логики и кода по очень низким ценам за токен',
  'modelTag.openrouter:qwen/qwen3-235b-a22b':
    'Крупная открытая облачная модель с отличным соотношением цены и качества',
  'modelTag.anthropic:claude-sonnet-5-5':
    'Идеальна для чётких писем, чистого кода и вдумчивой работы с документами',
  'modelTag.anthropic:claude-opus-5-5':
    'Самая мощная модель Anthropic для больших кодовых баз, договоров и сложных задач',
  'modelTag.anthropic:claude-haiku-5-5':
    'Шустрая модель Claude для быстрых повседневных вопросов, переводов и черновиков',
  'modelTag.openai:gpt-5':
    'Актуальный флагман OpenAI для требовательных задач, кода и планирования',
  'modelTag.openai:gpt-5-mini':
    'Сбалансированная повседневная модель ChatGPT с низкой задержкой и малой стоимостью',
  'modelTag.openai:gpt-4o':
    'Проверенная универсальная модель с тонкой настройкой температуры и пониманием изображений',
  'modelTag.openai:o4-mini':
    'Специалист по математике, сложному коду и пошаговому рассуждению',
  'modelTag.mistral:mistral-large-latest':
    'Мощная европейская модель из Франции для сложных текстов и аналитики',
  'modelTag.mistral:mistral-small-latest':
    'Быстрая европейская повседневная модель для сводок и писем',
  'modelTag.mistral:codestral-latest':
    'Специально обучена для программирования, скриптов и ревью кода',
};
