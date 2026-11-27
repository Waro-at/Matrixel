export const it: Record<string, string> = {
  // Default System Prompt (auto-switched on language change when unmodified)
  'sys.defaultPrompt':
    'Sei Matrixel, un assistente IA preciso e disponibile. Rispondi in modo chiaro, strutturato e in italiano, a meno che l’utente non utilizzi un’altra lingua.',

  // Color Palettes
  'pal.ocean.name': 'Oceano',
  'pal.ocean.subtitle': 'Blu e Ciano',
  'pal.aurora.name': 'Aurora',
  'pal.aurora.subtitle': 'Smeraldo e Turchese',
  'pal.sunset.name': 'Tramonto',
  'pal.sunset.subtitle': 'Corallo e Ambra',
  'pal.berry.name': 'Bacca',
  'pal.berry.subtitle': 'Magenta e Indaco',
  'pal.citrus.name': 'Lime',
  'pal.citrus.subtitle': 'Foresta e Oro',

  // ConfirmDialog
  'modal.confirm.typePrefix': 'Per confermare, digita ',
  'modal.confirm.typeSuffix': ':',

  // MemoryInspectorModal
  'modal.mem.defaultForNextChat': 'Impostazione predefinita per la prossima nuova chat',
  'modal.mem.closeAria': 'Chiudi ispettore memoria',
  'modal.mem.compressingBg':
    'Compressione della memoria in background ({model}, Pensiero: Disattivato)…',
  'modal.mem.twoLevelActive': 'Memoria a due livelli attiva',
  'modal.mem.savedPerChat': 'Salvata per chat',
  'modal.mem.templateNextChat': 'Modello per prossima chat',
  'modal.mem.twoLevelDesc':
    'L’intera chat originale resta visibile al 100 % e invariata. Questi parametri (finestra, dimensione blocco, stile e registro) si applicano specificamente a questa chat, così puoi regolarli in base al modello, alla finestra di contesto e al costo dei token.',
  'modal.mem.on': 'Att.',
  'modal.mem.off': 'Dis.',
  'modal.mem.toggleAria': 'Attiva/disattiva memoria a due livelli',
  'modal.mem.slidingWindowLabel': 'Dimensione finestra mobile (N messaggi originali)',
  'modal.mem.chunkSizeLabel': 'Dimensione blocco (compressione a blocchi)',
  'modal.mem.retentionDescAll':
    'Tutti i messaggi nella finestra (le immagini restano nel contesto API quanto il testo)',
  'modal.mem.retentionDescOne':
    'Solo 1 messaggio (analisi diretta – risparmia ~90 % di token immagine, l’immagine viene scartata subito dopo la risposta)',
  'modal.mem.retentionDescShort':
    '{count} messaggi (ideale per brevi domande successive sulla stessa immagine)',
  'modal.mem.retentionDescLong':
    '{count} messaggi (memoria visiva più lunga, maggiore consumo di token)',
  'modal.mem.imageRetentionLabel': 'Includi immagini nella memoria a breve termine:',
  'modal.mem.imageRetentionAlwaysBadge':
    'Sempre attivo (anche con memoria a due livelli disattivata)',
  'modal.mem.allWithCount': 'Tutti ({count})',
  'modal.mem.metricOrigMsgs': 'Msg orig.',
  'modal.mem.metricCompressedUpTo': 'Compresso fino a',
  'modal.mem.msgNumber': 'Msg #{index}',
  'modal.mem.metricUncompressed': 'Non compressi',
  'modal.mem.metricLogbookBlocks': 'Blocchi registro',
  'modal.mem.dueOneHint':
    '1 blocco è pronto per la compressione ({msgs} msg). Almeno {window} messaggi più recenti restano sempre nella finestra originale.',
  'modal.mem.dueManyHint':
    '{blocks} blocchi sono pronti per la compressione ({msgs} msg). Almeno {window} messaggi più recenti restano sempre nella finestra originale.',
  'modal.mem.normalModeHint':
    'Nel funzionamento normale, tra {window} e {max} messaggi restano direttamente nella finestra originale; a partire da {threshold}, un blocco da {chunk} viene compresso automaticamente.',
  'modal.mem.bgModelBtn': 'Modello in background: {model} (Pensiero: Disattivato)',
  'modal.mem.compressNeedMinTitle': 'Sono necessari almeno {count} messaggi non compressi',
  'modal.mem.compressDueManyTitle':
    'Comprimi in sequenza tutti i {blocks} blocchi da {chunk} in attesa',
  'modal.mem.compressOldestTitle':
    'Riassumi ora i {count} messaggi non compressi più vecchi',
  'modal.mem.compressDueManyBtn': 'Comprimi tutti i {blocks} blocchi pronti',
  'modal.mem.compressDueOneBtn': 'Comprimi blocco pronto da {chunk}',
  'modal.mem.compressEarlyBtn': 'Comprimi in anticipo il blocco da {chunk}',
  'modal.mem.styleSectionTitle': '1. Profilo relazione e stile (styleAndFacts)',
  'modal.mem.wordCountTarget': '{count} parole · obiettivo max. 150–200',
  'modal.mem.stylePlaceholderFull':
    'Nessun appunto registrato finora. Puoi aggiungere manualmente fatti, tono preferito, nomi o contesto qui (es. «L’utente lavora su Linux Mint con RX 9070 XT»).',
  'modal.mem.logbookTitle': '2. Registro stenografico ({count} blocchi)',
  'modal.mem.logbookDeleteNote':
    'L’eliminazione rimuove solo il blocco riassuntivo — i messaggi originali vengono conservati.',
  'modal.mem.logbookEmpty':
    'Nessun blocco compresso presente. Al raggiungimento di {threshold} messaggi non compressi, Matrixel riassume automaticamente i {chunk} più vecchi in background.',
  'modal.mem.blockHeaderRange': '[Msg {from}–{to}]',
  'modal.mem.recompressTitle': 'Riassumi di nuovo dai messaggi originali {from}–{to}',
  'modal.mem.recompressBtn': 'Riassumi di nuovo',
  'modal.mem.deleteBlockTitle': 'Elimina blocco (il puntatore si aggiorna automaticamente)',
  'modal.mem.deleteBlockAria': 'Elimina blocco Msg {from}–{to}',
  'modal.mem.includedSourceMsgs':
    'Messaggi originali inclusi ({count}: Msg #{from}–#{to})',
  'modal.mem.aiSpeaker': 'IA',
  'modal.mem.uncompressedSummary':
    'Attualmente non compressi nella finestra originale: {count} messaggi (Msg #{from}–#{to})',

  // SettingsModal & App Dropdowns
  'modal.set.versionEdition': 'Matrixel v{version} • Edizione Mondiale',
  'modal.set.activeModelWithId': 'Modello attivo ({model})',
  'modal.set.restoreSavedTempAria': 'Ripristina valore di temperatura salvato',
  'modal.set.restoreSavedCtxAria': 'Ripristina finestra di contesto salvata',
  'modal.set.resetProfileBaseline': 'Ripristina base profilo ({value})',
  'modal.set.discardChangesTitle':
    'Annulla tutte le modifiche e ricarica i valori salvati',
  'modal.set.envPlaceholderValue': 'tua-chiave-api',
  'modal.set.savedLower': 'salvato',
  'modal.set.saveLocalModelDefaultTitle':
    'Salva questo modello come IA predefinita per le nuove chat',
  'modal.set.defaultAiShort': 'IA predef.',
  'modal.common.optional': 'opzionale',
  'modal.preset.linuxOllama': 'Ollama su Linux',
  'modal.preset.lmStudio': 'LM Studio',
  'modal.preset.llamaCpp': 'Server llama.cpp',
  'modal.ctx.modelDefault': 'Predefinito del modello (Modelfile)',
  'modal.ctx.defaultModelfile': 'Predefinito (Modelfile)',
  'modal.ctx.tokensCount': '{count} token',
  'modal.ctx.stdShort': 'Pred.',
  'modal.vision.groupLmStudio': 'LM Studio / llama.cpp',
  'modal.vision.lmStudioLocal': 'LM Studio / Locale',
  'modal.supa.urlPlaceholder': 'https://tuo-progetto.supabase.co',
  'modal.supa.anonKeyPlaceholder': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  'modal.app.logoAlt': 'Logo Matrixel',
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
    'Guardia quota attiva: sincronizzazione in pausa per ca. {mins} min – Matrixel continua in modalità locale.',
  'modal.app.googleSignInFailed':
    'Accesso con Google non riuscito. Consenti i popup e riprova.',
  'modal.app.noSourceMsgsInRange':
    'Nessun messaggio originale trovato nell’intervallo [{from}–{to}].',
  'modal.app.geminiLiveLoadFailed': 'Impossibile caricare i modelli Gemini.',
  'modal.app.autoRouterStep': 'Router auto → {thinking}: {tier}',

  // Utility Model Notes
  'modal.utility.note31Lite': 'Consigliato · Ultra-economico, Pensiero disattivato (MINIMAL)',
  'modal.utility.note25Lite':
    'Molto economico · thinkingBudget: 0 (con fallback Flash-Lite)',
  'modal.utility.note25Flash': 'Riassunto preciso · thinkingBudget: 0',

  // Cloud Provider Summaries
  'prov.gemini.summary':
    'Integrato direttamente con contesto 1M, ricerca web, generazione immagini e strumenti memoria.',
  'prov.openrouter.summary':
    'Un solo account e una sola chiave per quasi tutti i modelli (Claude, ChatGPT, DeepSeek, Qwen) senza abbonamenti separati.',
  'prov.anthropic.summary':
    'Scrittura molto naturale, programmazione solida e analisi affidabile di PDF e documenti.',
  'prov.openai.summary':
    'Il grande classico dietro ChatGPT (GPT-5, GPT-4o, o4-mini) per uso quotidiano, logica e codice.',
  'prov.mistral.summary':
    'Fornitore europeo da Parigi (attento al GDPR) con modelli rapidi per uso generale e codice.',

  // Model Catalog Metadata
  'modal.model.paidKey': 'Chiave a pagamento',
  'modal.model.customTagline': 'Modello personalizzato tramite {provider}',

  // Model Roles
  'modelRole.allrounder': 'Tuttofare',
  'modelRole.instant': 'Risposta istantanea',
  'modelRole.codingAnalysis': 'Codice e Analisi',
  'modelRole.complexLogic': 'Logica complessa',
  'modelRole.deepThinking': 'Pensiero profondo',
  'modelRole.proPreview': 'Anteprima Pro',
  'modelRole.pro': 'Pro',
  'modelRole.fastStrong': 'Veloce e Potente',
  'modelRole.imageStudio': 'Studio Immagini',
  'modelRole.image4kPro': 'Immagine 4K Pro',
  'modelRole.textCode': 'Testo e Codice',
  'modelRole.flagship': 'Ammiraglia',
  'modelRole.reasoning': 'Ragionamento',
  'modelRole.openWeight': 'Pesi aperti',
  'modelRole.proDepth': 'Pro e Profondità',
  'modelRole.fast': 'Veloce',
  'modelRole.everyday': 'Quotidiano',
  'modelRole.classic': 'Classico',
  'modelRole.logicCode': 'Logica e Codice',
  'modelRole.euFlagship': 'Ammiraglia UE',
  'modelRole.euEveryday': 'Quotidiano (UE)',
  'modelRole.euCoding': 'Codice (UE)',
  'modelRole.cloud': 'Cloud',

  // Model Context Labels
  'modelCtx.1m': 'Contesto 1M',
  'modelCtx.400k': 'Contesto 400K',
  'modelCtx.256k': 'Contesto 256K',
  'modelCtx.200k': 'Contesto 200K',
  'modelCtx.128k': 'Contesto 128K',
  'modelCtx.200k_1m': '200K–1M',
  'modelCtx.1kImg': 'Immagine 1K',
  'modelCtx.1k4kImg': 'Immagine 1K–4K',
  'modelCtx.cloud': 'Cloud',

  // Model Speed Labels
  'modelSpeed.fast': 'Veloce',
  'modelSpeed.veryFast': 'Molto veloce',
  'modelSpeed.balanced': 'Bilanciato',
  'modelSpeed.thorough': 'Approfondito',
  'modelSpeed.highQuality': 'Alta qualità',
  'modelSpeed.flexible': 'Flessibile',

  // Model Capabilities
  'modelCap.web': 'Web',
  'modelCap.pdfFiles': 'PDF e File',
  'modelCap.imageTool': 'Strumento Immagini',
  'modelCap.xhighThinking': 'Pensiero XHigh',
  'modelCap.architecture': 'Architettura',
  'modelCap.reasoning': 'Ragionamento',
  'modelCap.thinking': 'Pensiero',
  'modelCap.textToImage': 'Testo-a-Immagine',
  'modelCap.imageEdit': 'Modifica Immagine',
  'modelCap.output4k': 'Uscita 4K',
  'modelCap.detailEdit': 'Ritocco dettagli',
  'modelCap.naturalStyle': 'Stile naturale',
  'modelCap.coding': 'Programmazione',
  'modelCap.vision': 'Visione',
  'modelCap.logic': 'Logica',
  'modelCap.code': 'Codice',
  'modelCap.stepByStep': 'Passo dopo passo',
  'modelCap.math': 'Matematica',
  'modelCap.veryCheap': 'Molto economico',
  'modelCap.multilingual': 'Multilingue',
  'modelCap.cheap': 'Economico',
  'modelCap.textStyle': 'Testo e Stile',
  'modelCap.pdfVision': 'PDF e Visione',
  'modelCap.deepThinking': 'Pensiero profondo',
  'modelCap.shortAnswers': 'Risposte brevi',
  'modelCap.everyday': 'Uso quotidiano',
  'modelCap.economical': 'Parsimonioso',
  'modelCap.temperature': 'Temperatura',
  'modelCap.debugging': 'Debug',
  'modelCap.gdprFriendly': 'Attento al GDPR',
  'modelCap.programming': 'Programmazione',
  'modelCap.refactoring': 'Refactoring',

  // Curated Model Taglines
  'modelTag.gemini-4-hydrogen':
    'Il miglior equilibrio quotidiano per conversazioni, documenti, ricerca web e immagini automatiche',
  'modelTag.gemini-3.1-flash-lite':
    'Attesa minima per domande rapide, bozze e riassunti veloci',
  'modelTag.gemini-4-argon':
    'Preciso per codice, matematica, domande tecniche e valutazioni strutturate',
  'modelTag.gemini-4-neon':
    'Progettato per ricerche impegnative, sintesi di grandi documenti e codice complesso',
  'modelTag.gemini-4-carbon':
    'Massima profondità di ragionamento per architettura di sistema, debug complesso e dimostrazioni',
  'modelTag.gemini-3.1-pro-preview':
    'Modello recente Gemini 3.1 Pro Preview per analisi complesse, codice e documenti',
  'modelTag.gemini-2.5-pro':
    'Collaudato modello Pro con pensiero per analisi approfondite, matematica e programmazione',
  'modelTag.gemini-2.5-flash':
    'Modello quotidiano veloce e collaudato con budget di pensiero opzionale',
  'modelTag.gemini-3.1-flash-lite-image':
    'Genera e modifica immagini direttamente dal tuo prompt in pochi secondi',
  'modelTag.gemini-nano-banana-2.1':
    'Generazione di immagini di fascia alta ricca di dettagli e fotoritocco fino a 4K',
  'modelTag.openrouter:anthropic/claude-sonnet-4.5':
    'Usa Claude direttamente tramite la tua chiave OpenRouter senza un account Anthropic separato',
  'modelTag.openrouter:openai/gpt-5':
    'Utilizza il modello di punta di OpenAI in modo flessibile con il credito OpenRouter',
  'modelTag.openrouter:deepseek/deepseek-r1':
    'Potente modello di ragionamento per logica complessa e codice a prezzi per token molto bassi',
  'modelTag.openrouter:qwen/qwen3-235b-a22b':
    'Grande modello cloud a pesi aperti con un ottimo rapporto qualità-prezzo',
  'modelTag.anthropic:claude-sonnet-5-5':
    'Ideale per testi chiari, codice pulito e lavoro accurato sui documenti',
  'modelTag.anthropic:claude-opus-5-5':
    'Il modello più potente di Anthropic per grandi basi di codice, contratti e compiti complessi',
  'modelTag.anthropic:claude-haiku-5-5':
    'Modello Claude scattante per domande quotidiane rapide, traduzioni e bozze',
  'modelTag.openai:gpt-5':
    'L’attuale modello di punta di OpenAI per compiti impegnativi, codice e pianificazione',
  'modelTag.openai:gpt-5-mini':
    'Modello quotidiano ChatGPT bilanciato a bassa latenza e costi ridotti',
  'modelTag.openai:gpt-4o':
    'Collaudato modello tuttofare con controllo fine della temperatura e comprensione visiva',
  'modelTag.openai:o4-mini':
    'Specialista in matematica, codice complesso e ragionamento passo dopo passo',
  'modelTag.mistral:mistral-large-latest':
    'Potente modello europeo sviluppato in Francia per testi impegnativi e analisi',
  'modelTag.mistral:mistral-small-latest':
    'Modello quotidiano europeo veloce per riassunti ed e-mail',
  'modelTag.mistral:codestral-latest':
    'Addestrato specificamente per programmazione, script e revisione del codice',
};
