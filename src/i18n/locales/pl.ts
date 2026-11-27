export const pl: Record<string, string> = {
  // Default System Prompt (auto-switched on language change when unmodified)
  'sys.defaultPrompt':
    'Jesteś Matrixel, precyzyjnym i pomocnym asystentem AI. Odpowiadaj jasno, przejrzyście i po polsku, chyba że użytkownik używa innego języka.',

  // Color Palettes
  'pal.ocean.name': 'Ocean',
  'pal.ocean.subtitle': 'Błękit i Cyjan',
  'pal.aurora.name': 'Zorza',
  'pal.aurora.subtitle': 'Szmaragd i Turkus',
  'pal.sunset.name': 'Zachód słońca',
  'pal.sunset.subtitle': 'Koral i Bursztyn',
  'pal.berry.name': 'Jagoda',
  'pal.berry.subtitle': 'Magenta i Indygo',
  'pal.citrus.name': 'Limonka',
  'pal.citrus.subtitle': 'Leśna zieleń i Złoto',

  // ConfirmDialog
  'modal.confirm.typePrefix': 'Aby potwierdzić, wpisz ',
  'modal.confirm.typeSuffix': ':',

  // MemoryInspectorModal
  'modal.mem.defaultForNextChat': 'Domyślny szablon dla kolejnego nowego czatu',
  'modal.mem.closeAria': 'Zamknij inspektora pamięci',
  'modal.mem.compressingBg':
    'Kompresja pamięci w tle ({model}, Myślenie: Wył.)…',
  'modal.mem.twoLevelActive': 'Pamięć dwupoziomowa aktywna',
  'modal.mem.savedPerChat': 'Zapisano dla czatu',
  'modal.mem.templateNextChat': 'Szablon dla nowego czatu',
  'modal.mem.twoLevelDesc':
    'Cały oryginalny czat pozostaje w 100 % widoczny i niezmieniony. Te parametry (okno, rozmiar bloku, styl i dziennik) obowiązują specjalnie dla tego czatu — możesz je dopasować do modelu, rozmiaru kontekstu i ceny tokenów.',
  'modal.mem.on': 'Wł.',
  'modal.mem.off': 'Wył.',
  'modal.mem.toggleAria': 'Przełącz pamięć dwupoziomową',
  'modal.mem.slidingWindowLabel': 'Rozmiar okna przesuwnego (N oryginalnych wiadomości)',
  'modal.mem.chunkSizeLabel': 'Rozmiar bloku (kompresja blokowa)',
  'modal.mem.retentionDescAll':
    'Wszystkie wiadomości w oknie (obrazy pozostają w kontekście API tak długo jak tekst)',
  'modal.mem.retentionDescOne':
    'Tylko 1 wiadomość (bezpośrednia analiza – oszczędza ~90 % tokenów obrazu, obraz jest odrzucany tuż po odpowiedzi)',
  'modal.mem.retentionDescShort':
    '{count} wiadomości (idealne do krótkich dopytań o ten sam obraz)',
  'modal.mem.retentionDescLong':
    '{count} wiadomości (dłuższa pamięć wizualna, większe zużycie tokenów)',
  'modal.mem.imageRetentionLabel': 'Dołączaj obrazy w pamięci krótkotrwałej:',
  'modal.mem.imageRetentionAlwaysBadge':
    'Działa zawsze (nawet przy wyłączonej pamięci dwupoziomowej)',
  'modal.mem.allWithCount': 'Wszystkie ({count})',
  'modal.mem.metricOrigMsgs': 'Oryg. wiad.',
  'modal.mem.metricCompressedUpTo': 'Skompresowano do',
  'modal.mem.msgNumber': 'Wiad. #{index}',
  'modal.mem.metricUncompressed': 'Nieskompresowane',
  'modal.mem.metricLogbookBlocks': 'Bloki dziennika',
  'modal.mem.dueOneHint':
    '1 blok jest gotowy do kompresji ({msgs} wiad.). Co najmniej {window} najnowszych wiadomości zawsze pozostaje w oknie oryginalnym.',
  'modal.mem.dueManyHint':
    '{blocks} bloków jest gotowych do kompresji ({msgs} wiad.). Co najmniej {window} najnowszych wiadomości zawsze pozostaje w oknie oryginalnym.',
  'modal.mem.normalModeHint':
    'W normalnym trybie między {window} a {max} wiadomości pozostaje bezpośrednio w oknie oryginalnym; od {threshold} automatycznie kompresowany jest blok {chunk} wiadomości.',
  'modal.mem.bgModelBtn': 'Model w tle: {model} (Myślenie: Wył.)',
  'modal.mem.compressNeedMinTitle': 'Wymagane co najmniej {count} nieskompresowanych wiadomości',
  'modal.mem.compressDueManyTitle':
    'Skompresuj kolejno wszystkie {blocks} oczekujące bloki po {chunk} wiad.',
  'modal.mem.compressOldestTitle':
    'Podsumuj teraz {count} najstarszych nieskompresowanych wiadomości',
  'modal.mem.compressDueManyBtn': 'Skompresuj wszystkie {blocks} oczekujące bloki',
  'modal.mem.compressDueOneBtn': 'Skompresuj oczekujący blok ({chunk})',
  'modal.mem.compressEarlyBtn': 'Skompresuj wcześniej najstarszy blok ({chunk})',
  'modal.mem.styleSectionTitle': '1. Profil relacji i stylu (styleAndFacts)',
  'modal.mem.wordCountTarget': '{count} słów · cel maks. 150–200',
  'modal.mem.stylePlaceholderFull':
    'Brak zapisanych notatek. Możesz tutaj ręcznie dodać fakty, preferowany ton, imiona lub kontekst (np. „Użytkownik pracuje na Linux Mint z RX 9070 XT”).',
  'modal.mem.logbookTitle': '2. Dziennik stenograficzny ({count} bloków)',
  'modal.mem.logbookDeleteNote':
    'Usunięcie kasuje tylko blok podsumowania — oryginalne wiadomości zostają zachowane.',
  'modal.mem.logbookEmpty':
    'Brak skompresowanych bloków. Po osiągnięciu {threshold} nieskompresowanych wiadomości Matrixel automatycznie podsumuje w tle {chunk} najstarszych.',
  'modal.mem.blockHeaderRange': '[Wiad. {from}–{to}]',
  'modal.mem.recompressTitle': 'Podsumuj ponownie z oryginalnych wiadomości {from}–{to}',
  'modal.mem.recompressBtn': 'Podsumuj ponownie',
  'modal.mem.deleteBlockTitle': 'Usuń blok (wskaźnik dopasuje się automatycznie)',
  'modal.mem.deleteBlockAria': 'Usuń blok Wiad. {from}–{to}',
  'modal.mem.includedSourceMsgs':
    'Uwzględnione oryginalne wiadomości ({count}: Wiad. #{from}–#{to})',
  'modal.mem.aiSpeaker': 'AI',
  'modal.mem.uncompressedSummary':
    'Obecnie nieskompresowane w oknie oryginalnym: {count} wiadomości (Wiad. #{from}–#{to})',

  // SettingsModal & App Dropdowns
  'modal.set.versionEdition': 'Matrixel v{version} • Edycja Światowa',
  'modal.set.activeModelWithId': 'Aktywny model ({model})',
  'modal.set.restoreSavedTempAria': 'Przywróć zapisaną wartość temperatury',
  'modal.set.restoreSavedCtxAria': 'Przywróć zapisane okno kontekstu',
  'modal.set.resetProfileBaseline': 'Przywróć bazę profilu ({value})',
  'modal.set.discardChangesTitle':
    'Odrzuć wszystkie zmiany i wczytaj zapisane wartości',
  'modal.set.envPlaceholderValue': 'twoj-klucz-api',
  'modal.set.savedLower': 'zapisano',
  'modal.set.saveLocalModelDefaultTitle':
    'Zapisz ten model jako domyślną AI dla nowych czatów',
  'modal.set.defaultAiShort': 'Domyślna AI',
  'modal.common.optional': 'opcjonalnie',
  'modal.preset.linuxOllama': 'Linux Ollama',
  'modal.preset.lmStudio': 'LM Studio',
  'modal.preset.llamaCpp': 'Serwer llama.cpp',
  'modal.ctx.modelDefault': 'Domyślne modelu (Modelfile)',
  'modal.ctx.defaultModelfile': 'Domyślne (Modelfile)',
  'modal.ctx.tokensCount': '{count} tokenów',
  'modal.ctx.stdShort': 'Dom.',
  'modal.vision.groupLmStudio': 'LM Studio / llama.cpp',
  'modal.vision.lmStudioLocal': 'LM Studio / Lokalnie',
  'modal.supa.urlPlaceholder': 'https://twoj-projekt.supabase.co',
  'modal.supa.anonKeyPlaceholder': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  'modal.app.logoAlt': 'Logo Matrixel',
  'modal.app.brandName': 'Matrixel',
  'modal.app.e2eeBadgeShort': 'E2EE',
  'modal.app.manualGeminiPlaceholder': 'gemini-2.5-pro',
  'modal.app.chatThinkingOverride': 'Czat: {mode}',
  'modal.app.chatTempOverride': 'Czat T {temp}',
  'modal.app.chatPrefix': 'Czat',
  'modal.engine.ollamaShort': 'Ollama',
  'modal.engine.lmStudioShort': 'LM Studio',
  'modal.provider.geminiShort': 'Gemini',
  'modal.app.quotaGuardPaused':
    'Strażnik limitu aktywny: synchronizacja wstrzymana na ok. {mins} min – Matrixel działa dalej w trybie lokalnym.',
  'modal.app.googleSignInFailed':
    'Logowanie przez Google nie powiodło się. Zezwól na wyskakujące okna i spróbuj ponownie.',
  'modal.app.noSourceMsgsInRange':
    'Nie znaleziono oryginalnych wiadomości w zakresie [{from}–{to}].',
  'modal.app.geminiLiveLoadFailed': 'Nie udało się załadować modeli Gemini.',
  'modal.app.autoRouterStep': 'Auto-router → {thinking}: {tier}',

  // Utility Model Notes
  'modal.utility.note31Lite': 'Zalecany · Ultratani, Myślenie wyłączone (MINIMAL)',
  'modal.utility.note25Lite':
    'Bardzo tani · thinkingBudget: 0 (z zapasem Flash-Lite)',
  'modal.utility.note25Flash': 'Precyzyjne podsumowanie · thinkingBudget: 0',

  // Cloud Provider Summaries
  'prov.gemini.summary':
    'Wbudowany kontekst 1M, wyszukiwanie w sieci, generowanie obrazów i narzędzia pamięci.',
  'prov.openrouter.summary':
    'Jedno konto i jeden klucz do niemal wszystkich modeli (Claude, ChatGPT, DeepSeek, Qwen) bez osobnych subskrypcji.',
  'prov.anthropic.summary':
    'Bardzo naturalny styl pisania, świetne kodowanie i niezawodna analiza plików PDF oraz dokumentów.',
  'prov.openai.summary':
    'Znany klasyk stojący za ChatGPT (GPT-5, GPT-4o, o4-mini) do codziennych zadań, logiki i kodu.',
  'prov.mistral.summary':
    'Europejski dostawca z Paryża (zgodny z RODO) z szybkimi modelami ogólnymi i programistycznymi.',

  // Model Catalog Metadata
  'modal.model.paidKey': 'Płatny klucz',
  'modal.model.customTagline': 'Własny model przez {provider}',

  // Model Roles
  'modelRole.allrounder': 'Wszechstronny',
  'modelRole.instant': 'Szybka odpowiedź',
  'modelRole.codingAnalysis': 'Kod i Analiza',
  'modelRole.complexLogic': 'Złożona logika',
  'modelRole.deepThinking': 'Głębokie myślenie',
  'modelRole.proPreview': 'Podgląd Pro',
  'modelRole.pro': 'Pro',
  'modelRole.fastStrong': 'Szybki i Mocny',
  'modelRole.imageStudio': 'Studio Obrazu',
  'modelRole.image4kPro': 'Obraz 4K Pro',
  'modelRole.textCode': 'Tekst i Kod',
  'modelRole.flagship': 'Flagowiec',
  'modelRole.reasoning': 'Wnioskowanie',
  'modelRole.openWeight': 'Otwarte wagi',
  'modelRole.proDepth': 'Pro i Głębia',
  'modelRole.fast': 'Szybki',
  'modelRole.everyday': 'Na co dzień',
  'modelRole.classic': 'Klasyk',
  'modelRole.logicCode': 'Logika i Kod',
  'modelRole.euFlagship': 'Flagowiec UE',
  'modelRole.euEveryday': 'Codzienny (UE)',
  'modelRole.euCoding': 'Kodowanie (UE)',
  'modelRole.cloud': 'Chmura',

  // Model Context Labels
  'modelCtx.1m': 'Kontekst 1M',
  'modelCtx.400k': 'Kontekst 400K',
  'modelCtx.256k': 'Kontekst 256K',
  'modelCtx.200k': 'Kontekst 200K',
  'modelCtx.128k': 'Kontekst 128K',
  'modelCtx.200k_1m': '200K–1M',
  'modelCtx.1kImg': 'Obraz 1K',
  'modelCtx.1k4kImg': 'Obraz 1K–4K',
  'modelCtx.cloud': 'Chmura',

  // Model Speed Labels
  'modelSpeed.fast': 'Szybki',
  'modelSpeed.veryFast': 'Bardzo szybki',
  'modelSpeed.balanced': 'Zrównoważony',
  'modelSpeed.thorough': 'Dokładny',
  'modelSpeed.highQuality': 'Wysoka jakość',
  'modelSpeed.flexible': 'Elastyczny',

  // Model Capabilities
  'modelCap.web': 'Sieć',
  'modelCap.pdfFiles': 'PDF i Pliki',
  'modelCap.imageTool': 'Narzędzie obrazu',
  'modelCap.xhighThinking': 'Myślenie XHigh',
  'modelCap.architecture': 'Architektura',
  'modelCap.reasoning': 'Wnioskowanie',
  'modelCap.thinking': 'Myślenie',
  'modelCap.textToImage': 'Tekst na obraz',
  'modelCap.imageEdit': 'Edycja obrazu',
  'modelCap.output4k': 'Jakość 4K',
  'modelCap.detailEdit': 'Edycja detali',
  'modelCap.naturalStyle': 'Naturalny styl',
  'modelCap.coding': 'Kodowanie',
  'modelCap.vision': 'Wizja',
  'modelCap.logic': 'Logika',
  'modelCap.code': 'Kod',
  'modelCap.stepByStep': 'Krok po kroku',
  'modelCap.math': 'Matematyka',
  'modelCap.veryCheap': 'Bardzo tani',
  'modelCap.multilingual': 'Wielojęzyczny',
  'modelCap.cheap': 'Oszczędny',
  'modelCap.textStyle': 'Tekst i Styl',
  'modelCap.pdfVision': 'PDF i Wizja',
  'modelCap.deepThinking': 'Głębokie myślenie',
  'modelCap.shortAnswers': 'Krótkie odpowiedzi',
  'modelCap.everyday': 'Na co dzień',
  'modelCap.economical': 'Ekonomiczny',
  'modelCap.temperature': 'Temperatura',
  'modelCap.debugging': 'Debugowanie',
  'modelCap.gdprFriendly': 'Zgodny z RODO',
  'modelCap.programming': 'Programowanie',
  'modelCap.refactoring': 'Refaktoryzacja',

  // Curated Model Taglines
  'modelTag.gemini-4-hydrogen':
    'Najlepszy codzienny balans do rozmów, dokumentów, wyszukiwania w sieci i automatycznych obrazów',
  'modelTag.gemini-3.1-flash-lite':
    'Minimalny czas oczekiwania na krótkie pytania, szkice i szybkie podsumowania',
  'modelTag.gemini-4-argon':
    'Precyzyjny w kodzie, matematyce, pytaniach technicznych i ustrukturyzowanych analizach',
  'modelTag.gemini-4-neon':
    'Stworzony do wymagających badań, syntezy dużych dokumentów i trudnego kodu',
  'modelTag.gemini-4-carbon':
    'Maksymalna głębia rozumowania dla architektury systemów, trudnego debugowania i dowodów',
  'modelTag.gemini-3.1-pro-preview':
    'Najnowszy model Gemini 3.1 Pro Preview do złożonych analiz, kodu i dokumentów',
  'modelTag.gemini-2.5-pro':
    'Sprawdzony model Pro z trybem myślenia do pogłębionych analiz, matematyki i programowania',
  'modelTag.gemini-2.5-flash':
    'Sprawdzony, szybki model codzienny z opcjonalnym budżetem myślenia',
  'modelTag.gemini-3.1-flash-lite-image':
    'Tworzy i edytuje obrazy bezpośrednio na podstawie Twojego polecenia w kilka sekund',
  'modelTag.gemini-nano-banana-2.1':
    'Bogate w detale generowanie obrazów klasy premium i retusz zdjęć do 4K',
  'modelTag.openrouter:anthropic/claude-sonnet-4.5':
    'Korzystaj z Claude bezpośrednio przez swój klucz OpenRouter bez osobnego konta Anthropic',
  'modelTag.openrouter:openai/gpt-5':
    'Elastycznie rozliczaj flagowy model OpenAI z salda OpenRouter',
  'modelTag.openrouter:deepseek/deepseek-r1':
    'Mocny model wnioskujący do trudnej logiki i kodu przy bardzo niskich cenach tokenów',
  'modelTag.openrouter:qwen/qwen3-235b-a22b':
    'Duży otwarty model chmurowy o świetnym stosunku ceny do możliwości',
  'modelTag.anthropic:claude-sonnet-5-5':
    'Idealny do przejrzystych pism, czystego kodu i rzetelnej pracy z dokumentami',
  'modelTag.anthropic:claude-opus-5-5':
    'Najmocniejszy model Anthropic do dużych baz kodu, umów i złożonych zadań',
  'modelTag.anthropic:claude-haiku-5-5':
    'Zwinny model Claude do szybkich codziennych pytań, tłumaczeń i szkiców',
  'modelTag.openai:gpt-5':
    'Aktualny flagowiec OpenAI do wymagających zadań, kodu i planowania',
  'modelTag.openai:gpt-5-mini':
    'Zrównoważony codzienny model ChatGPT o niskim opóźnieniu i niewielkim koszcie',
  'modelTag.openai:gpt-4o':
    'Sprawdzony wszechstronny model z precyzyjną regulacją temperatury i obsługą obrazu',
  'modelTag.openai:o4-mini':
    'Specjalista od matematyki, zawiłego kodu i rozumowania krok po kroku',
  'modelTag.mistral:mistral-large-latest':
    'Wydajny europejski model z Francji do wymagających tekstów i analiz',
  'modelTag.mistral:mistral-small-latest':
    'Szybki europejski model codzienny do streszczeń i wiadomości e-mail',
  'modelTag.mistral:codestral-latest':
    'Specjalnie wytrenowany do programowania, skryptów i przeglądów kodu',
};
