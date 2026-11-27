export const uk: Record<string, string> = {
  // Default System Prompt (auto-switched on language change when unmodified)
  'sys.defaultPrompt':
    'Ти — Matrixel, точний і корисний ШІ-асистент. Відповідай чітко, структуровано та українською мовою, якщо користувач не використовує іншу мову.',

  // Color Palettes
  'pal.ocean.name': 'Океан',
  'pal.ocean.subtitle': 'Синій і Блакитний',
  'pal.aurora.name': 'Північне сяйво',
  'pal.aurora.subtitle': 'Смарагд і Бірюза',
  'pal.sunset.name': 'Захід сонця',
  'pal.sunset.subtitle': 'Корал і Бурштин',
  'pal.berry.name': 'Ягода',
  'pal.berry.subtitle': 'Пурпуровий та Індиго',
  'pal.citrus.name': 'Лайм',
  'pal.citrus.subtitle': 'Лісовий і Золотий',

  // ConfirmDialog
  'modal.confirm.typePrefix': 'Для підтвердження введіть ',
  'modal.confirm.typeSuffix': ':',

  // MemoryInspectorModal
  'modal.mem.defaultForNextChat': 'Стандартний шаблон для наступного нового чату',
  'modal.mem.closeAria': 'Закрити інспектор пам’яті',
  'modal.mem.compressingBg':
    'Стиснення пам’яті у фоні ({model}, Роздуми: Вимк.)…',
  'modal.mem.twoLevelActive': 'Дворівнева пам’ять активна',
  'modal.mem.savedPerChat': 'Збережено для чату',
  'modal.mem.templateNextChat': 'Шаблон для наступного чату',
  'modal.mem.twoLevelDesc':
    'Увесь оригінальний чат залишається на 100 % видимим і незмінним. Ці параметри (вікно, розмір блоку, стиль і журнал) діють саме для цього чату — тож ти можеш налаштувати їх під модель, розмір контексту та ціну токенів.',
  'modal.mem.on': 'Увімк.',
  'modal.mem.off': 'Вимк.',
  'modal.mem.toggleAria': 'Перемкнути дворівневу пам’ять',
  'modal.mem.slidingWindowLabel': 'Розмір ковзного вікна (N оригінальних повідомлень)',
  'modal.mem.chunkSizeLabel': 'Розмір блоку (блокове стиснення)',
  'modal.mem.retentionDescAll':
    'Усі повідомлення у вікні (зображення залишаються в API-контексті так само довго, як і текст)',
  'modal.mem.retentionDescOne':
    'Лише 1 повідомлення (прямий аналіз – економить ~90 % токенів зображень, зображення відкидається одразу після відповіді)',
  'modal.mem.retentionDescShort':
    '{count} повідомлення (ідеально для коротких уточнень щодо того ж зображення)',
  'modal.mem.retentionDescLong':
    '{count} повідомлень (довша візуальна пам’ять, більша витрата токенів)',
  'modal.mem.imageRetentionLabel': 'Передавати зображення в короткочасній пам’яті:',
  'modal.mem.imageRetentionAlwaysBadge':
    'Діє завжди (навіть коли дворівневу пам’ять вимкнено)',
  'modal.mem.allWithCount': 'Усі ({count})',
  'modal.mem.metricOrigMsgs': 'Ориг. повід.',
  'modal.mem.metricCompressedUpTo': 'Стиснуто до',
  'modal.mem.msgNumber': 'Повід. #{index}',
  'modal.mem.metricUncompressed': 'Нестиснуті',
  'modal.mem.metricLogbookBlocks': 'Блоки журналу',
  'modal.mem.dueOneHint':
    '1 блок готовий до стиснення ({msgs} повід.). Щонайменше {window} найновіших повідомлень завжди залишаються в оригінальному вікні.',
  'modal.mem.dueManyHint':
    '{blocks} блоки готові до стиснення ({msgs} повід.). Щонайменше {window} найновіших повідомлень завжди залишаються в оригінальному вікні.',
  'modal.mem.normalModeHint':
    'У звичайному режимі між {window} і {max} повідомлень залишаються безпосередньо в оригінальному вікні; починаючи з {threshold}, блок із {chunk} повідомлень стискається автоматично.',
  'modal.mem.bgModelBtn': 'Фонова модель: {model} (Роздуми: Вимк.)',
  'modal.mem.compressNeedMinTitle': 'Потрібно щонайменше {count} нестиснутих повідомлень',
  'modal.mem.compressDueManyTitle':
    'Послідовно стиснути всі {blocks} готові блоки по {chunk} повід.',
  'modal.mem.compressOldestTitle':
    'Підсумувати зараз {count} найстаріших нестиснутих повідомлень',
  'modal.mem.compressDueManyBtn': 'Стиснути всі {blocks} готові блоки',
  'modal.mem.compressDueOneBtn': 'Стиснути готовий блок ({chunk})',
  'modal.mem.compressEarlyBtn': 'Достроково стиснути найстаріший блок ({chunk})',
  'modal.mem.styleSectionTitle': '1. Профіль взаємодії та стилю (styleAndFacts)',
  'modal.mem.wordCountTarget': '{count} слів · ціль макс. 150–200',
  'modal.mem.stylePlaceholderFull':
    'Нотаток ще немає. Тут можна вручну додати факти, бажаний тон, імена або контекст (напр., «Користувач працює на Linux Mint з RX 9070 XT»).',
  'modal.mem.logbookTitle': '2. Стенографічний журнал ({count} блоків)',
  'modal.mem.logbookDeleteNote':
    'Видалення прибирає лише блок підсумку — оригінальні повідомлення зберігаються.',
  'modal.mem.logbookEmpty':
    'Стиснутих блоків ще немає. Щойно накопичиться {threshold} нестиснутих повідомлень, Matrixel автоматично підсумує {chunk} найстаріших у фоні.',
  'modal.mem.blockHeaderRange': '[Повід. {from}–{to}]',
  'modal.mem.recompressTitle': 'Переказати заново з оригінальних повідомлень {from}–{to}',
  'modal.mem.recompressBtn': 'Переказати заново',
  'modal.mem.deleteBlockTitle': 'Видалити блок (покажчик оновиться автоматично)',
  'modal.mem.deleteBlockAria': 'Видалити блок Повід. {from}–{to}',
  'modal.mem.includedSourceMsgs':
    'Включені оригінальні повідомлення ({count}: Повід. #{from}–#{to})',
  'modal.mem.aiSpeaker': 'ШІ',
  'modal.mem.uncompressedSummary':
    'Наразі нестиснуті в оригінальному вікні: {count} повідомлень (Повід. #{from}–#{to})',

  // SettingsModal & App Dropdowns
  'modal.set.versionEdition': 'Matrixel v{version} • Світове видання',
  'modal.set.activeModelWithId': 'Активна модель ({model})',
  'modal.set.restoreSavedTempAria': 'Відновити збережене значення температури',
  'modal.set.restoreSavedCtxAria': 'Відновити збережене вікно контексту',
  'modal.set.resetProfileBaseline': 'Скинути до бази профілю ({value})',
  'modal.set.discardChangesTitle':
    'Скасувати всі зміни та завантажити збережені значення',
  'modal.set.envPlaceholderValue': 'ваш-api-ключ',
  'modal.set.savedLower': 'збережено',
  'modal.set.saveLocalModelDefaultTitle':
    'Зберегти цю модель як базовий ШІ для нових чатів',
  'modal.set.defaultAiShort': 'Базовий ШІ',
  'modal.common.optional': 'необов’язково',
  'modal.preset.linuxOllama': 'Linux Ollama',
  'modal.preset.lmStudio': 'LM Studio',
  'modal.preset.llamaCpp': 'Сервер llama.cpp',
  'modal.ctx.modelDefault': 'Стандарт моделі (Modelfile)',
  'modal.ctx.defaultModelfile': 'Стандарт (Modelfile)',
  'modal.ctx.tokensCount': '{count} токенів',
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
    'Вартовий ліміту активний: синхронізацію призупинено приблизно на {mins} хв — Matrixel продовжує роботу локально.',
  'modal.app.googleSignInFailed':
    'Не вдалося увійти через Google. Дозвольте спливаючі вікна та спробуйте ще раз.',
  'modal.app.noSourceMsgsInRange':
    'Оригінальних повідомлень у діапазоні [{from}–{to}] не знайдено.',
  'modal.app.geminiLiveLoadFailed': 'Не вдалося завантажити моделі Gemini.',
  'modal.app.autoRouterStep': 'Авто-маршрутизатор → {thinking}: {tier}',

  // Utility Model Notes
  'modal.utility.note31Lite': 'Рекомендовано · Наддешево, Роздуми вимкнено (MINIMAL)',
  'modal.utility.note25Lite':
    'Дуже економно · thinkingBudget: 0 (із резервом Flash-Lite)',
  'modal.utility.note25Flash': 'Точний підсумок · thinkingBudget: 0',

  // Cloud Provider Summaries
  'prov.gemini.summary':
    'Вбудований контекст 1M, пошук у мережі, генерація зображень та інструменти пам’яті.',
  'prov.openrouter.summary':
    'Один акаунт і один ключ майже для всіх моделей (Claude, ChatGPT, DeepSeek, Qwen) без окремих підписок.',
  'prov.anthropic.summary':
    'Дуже природні тексти, сильне програмування та надійний аналіз PDF і документів.',
  'prov.openai.summary':
    'Відома класика за лаштунками ChatGPT (GPT-5, GPT-4o, o4-mini) для щоденних завдань, логіки й коду.',
  'prov.mistral.summary':
    'Європейський провайдер із Парижа (дружній до GDPR) зі швидкими універсальними та кодовими моделями.',

  // Model Catalog Metadata
  'modal.model.paidKey': 'Платний ключ',
  'modal.model.customTagline': 'Власна модель через {provider}',

  // Model Roles
  'modelRole.allrounder': 'Універсал',
  'modelRole.instant': 'Миттєва відповідь',
  'modelRole.codingAnalysis': 'Код та Аналіз',
  'modelRole.complexLogic': 'Складна логіка',
  'modelRole.deepThinking': 'Глибокі роздуми',
  'modelRole.proPreview': 'Pro Preview',
  'modelRole.pro': 'Pro',
  'modelRole.fastStrong': 'Швидкий і Сильний',
  'modelRole.imageStudio': 'Фотостудія',
  'modelRole.image4kPro': '4K Зображення Pro',
  'modelRole.textCode': 'Текст і Код',
  'modelRole.flagship': 'Флагман',
  'modelRole.reasoning': 'Міркування',
  'modelRole.openWeight': 'Відкриті ваги',
  'modelRole.proDepth': 'Профі та Глибина',
  'modelRole.fast': 'Швидкий',
  'modelRole.everyday': 'На щодень',
  'modelRole.classic': 'Класика',
  'modelRole.logicCode': 'Логіка і Код',
  'modelRole.euFlagship': 'Флагман ЄС',
  'modelRole.euEveryday': 'Щоденний (ЄС)',
  'modelRole.euCoding': 'Код (ЄС)',
  'modelRole.cloud': 'Хмара',

  // Model Context Labels
  'modelCtx.1m': 'Контекст 1M',
  'modelCtx.400k': 'Контекст 400K',
  'modelCtx.256k': 'Контекст 256K',
  'modelCtx.200k': 'Контекст 200K',
  'modelCtx.128k': 'Контекст 128K',
  'modelCtx.200k_1m': '200K–1M',
  'modelCtx.1kImg': 'Зображення 1K',
  'modelCtx.1k4kImg': 'Зображення 1K–4K',
  'modelCtx.cloud': 'Хмара',

  // Model Speed Labels
  'modelSpeed.fast': 'Швидко',
  'modelSpeed.veryFast': 'Дуже швидко',
  'modelSpeed.balanced': 'Збалансовано',
  'modelSpeed.thorough': 'Ґрунтовно',
  'modelSpeed.highQuality': 'Висока якість',
  'modelSpeed.flexible': 'Гнучко',

  // Model Capabilities
  'modelCap.web': 'Веб',
  'modelCap.pdfFiles': 'PDF і Файли',
  'modelCap.imageTool': 'Інструмент зображень',
  'modelCap.xhighThinking': 'Роздуми XHigh',
  'modelCap.architecture': 'Архітектура',
  'modelCap.reasoning': 'Міркування',
  'modelCap.thinking': 'Роздуми',
  'modelCap.textToImage': 'Текст у зображення',
  'modelCap.imageEdit': 'Редагування фото',
  'modelCap.output4k': 'Вивід 4K',
  'modelCap.detailEdit': 'Точне редагування',
  'modelCap.naturalStyle': 'Природний стиль',
  'modelCap.coding': 'Кодування',
  'modelCap.vision': 'Зір',
  'modelCap.logic': 'Логіка',
  'modelCap.code': 'Код',
  'modelCap.stepByStep': 'Крок за кроком',
  'modelCap.math': 'Математика',
  'modelCap.veryCheap': 'Дуже економно',
  'modelCap.multilingual': 'Багатомовний',
  'modelCap.cheap': 'Економно',
  'modelCap.textStyle': 'Текст і Стиль',
  'modelCap.pdfVision': 'PDF і Зір',
  'modelCap.deepThinking': 'Глибокі роздуми',
  'modelCap.shortAnswers': 'Короткі відповіді',
  'modelCap.everyday': 'На щодень',
  'modelCap.economical': 'Ощадливий',
  'modelCap.temperature': 'Температура',
  'modelCap.debugging': 'Налагодження',
  'modelCap.gdprFriendly': 'Дружній до GDPR',
  'modelCap.programming': 'Програмування',
  'modelCap.refactoring': 'Рефакторинг',

  // Curated Model Taglines
  'modelTag.gemini-4-hydrogen':
    'Найкращий щоденний баланс для розмов, документів, вебпошуку та автоматичних зображень',
  'modelTag.gemini-3.1-flash-lite':
    'Мінімальна затримка для коротких уточнень, чернеток і швидких підсумків',
  'modelTag.gemini-4-argon':
    'Точна робота з кодом, математикою, технічними питаннями та структурованим аналізом',
  'modelTag.gemini-4-neon':
    'Створена для складних досліджень, синтезу великих документів і непростого коду',
  'modelTag.gemini-4-carbon':
    'Максимальна глибина мислення для системної архітектури, складного налагодження й доведень',
  'modelTag.gemini-3.1-pro-preview':
    'Актуальна модель Gemini 3.1 Pro Preview для глибокого аналізу, коду та документів',
  'modelTag.gemini-2.5-pro':
    'Перевірена Pro-модель із роздумами для глибокої аналітики, математики та програмування',
  'modelTag.gemini-2.5-flash':
    'Перевірена швидка щоденна модель із додатковим бюджетом роздумів',
  'modelTag.gemini-3.1-flash-lite-image':
    'Створює та редагує зображення безпосередньо за твоїм запитом за лічені секунди',
  'modelTag.gemini-nano-banana-2.1':
    'Детальна висококласна генерація зображень і фоторетуш аж до 4K',
  'modelTag.openrouter:anthropic/claude-sonnet-4.5':
    'Користуйся Claude напряму через ключ OpenRouter без окремого акаунта Anthropic',
  'modelTag.openrouter:openai/gpt-5':
    'Гнучко використовуй флагманську модель OpenAI за рахунок балансу OpenRouter',
  'modelTag.openrouter:deepseek/deepseek-r1':
    'Потужна модель міркувань для складної логіки й коду за дуже низькою ціною токенів',
  'modelTag.openrouter:qwen/qwen3-235b-a22b':
    'Велика відкрита хмарна модель із чудовим співвідношенням ціни та якості',
  'modelTag.anthropic:claude-sonnet-5-5':
    'Ідеально підходить для чітких листів, чистого коду та ретельної роботи з документами',
  'modelTag.anthropic:claude-opus-5-5':
    'Найпотужніша модель Anthropic для великих кодових баз, договорів і складних завдань',
  'modelTag.anthropic:claude-haiku-5-5':
    'Жвава модель Claude для швидких побутових запитань, перекладів і чернеток',
  'modelTag.openai:gpt-5':
    'Актуальний флагман OpenAI для вимогливих завдань, коду та планування',
  'modelTag.openai:gpt-5-mini':
    'Збалансована щоденна модель ChatGPT із низькою затримкою та малим коштом',
  'modelTag.openai:gpt-4o':
    'Перевірена універсальна модель із точним контролем температури та розумінням зображень',
  'modelTag.openai:o4-mini':
    'Фахівець із математики, складного коду та покрокового міркування',
  'modelTag.mistral:mistral-large-latest':
    'Потужна європейська модель із Франції для вимогливих текстів та аналітики',
  'modelTag.mistral:mistral-small-latest':
    'Швидка європейська щоденна модель для резюме та електронних листів',
  'modelTag.mistral:codestral-latest':
    'Спеціально навчена для програмування, скриптів і рев’ю коду',
};
