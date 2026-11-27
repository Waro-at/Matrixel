export const nl: Record<string, string> = {
  // Default System Prompt (auto-switched on language change when unmodified)
  'sys.defaultPrompt':
    'Je bent Matrixel, een nauwkeurige, behulpzame AI-assistent. Antwoord helder, gestructureerd en in het Nederlands, tenzij de gebruiker een andere taal gebruikt.',

  // Color Palettes
  'pal.ocean.name': 'Oceaan',
  'pal.ocean.subtitle': 'Blauw & Cyaan',
  'pal.aurora.name': 'Noorderlicht',
  'pal.aurora.subtitle': 'Smaragd & Turkoois',
  'pal.sunset.name': 'Zonsondergang',
  'pal.sunset.subtitle': 'Koraal & Amber',
  'pal.berry.name': 'Bes',
  'pal.berry.subtitle': 'Magenta & Indigo',
  'pal.citrus.name': 'Limoen',
  'pal.citrus.subtitle': 'Bosgroen & Goud',

  // ConfirmDialog
  'modal.confirm.typePrefix': 'Typ ter bevestiging ',
  'modal.confirm.typeSuffix': ':',

  // MemoryInspectorModal
  'modal.mem.defaultForNextChat': 'Standaardsjabloon voor de volgende nieuwe chat',
  'modal.mem.closeAria': 'Geheugen-inspector sluiten',
  'modal.mem.compressingBg':
    'Geheugen wordt op de achtergrond gecomprimeerd ({model}, Denken: Uit)…',
  'modal.mem.twoLevelActive': 'Geheugen met twee niveaus actief',
  'modal.mem.savedPerChat': 'Per chat opgeslagen',
  'modal.mem.templateNextChat': 'Sjabloon voor volgende chat',
  'modal.mem.twoLevelDesc':
    'Je volledige originele chat blijft voor 100 % ongewijzigd zichtbaar. Deze instellingen (venster, blokgrootte, stijl en logboek) gelden specifiek voor deze chat — zodat je ze per model, contextgrootte en tokenprijs kunt afstemmen.',
  'modal.mem.on': 'Aan',
  'modal.mem.off': 'Uit',
  'modal.mem.toggleAria': 'Geheugen met twee niveaus schakelen',
  'modal.mem.slidingWindowLabel': 'Sliding-window-grootte (N originele berichten)',
  'modal.mem.chunkSizeLabel': 'Blokgrootte (groepsgewijze compressie)',
  'modal.mem.retentionDescAll':
    'Alle berichten in het venster (afbeeldingen blijven net zo lang in de API-context als tekst)',
  'modal.mem.retentionDescOne':
    'Slechts 1 bericht (directe analyse – bespaart ~90 % beeld-tokens, afbeelding vervalt direct na het antwoord)',
  'modal.mem.retentionDescShort':
    '{count} berichten (ideaal voor korte vervolgvragen over dezelfde afbeelding)',
  'modal.mem.retentionDescLong':
    '{count} berichten (langer visueel geheugen, hoger tokenverbruik)',
  'modal.mem.imageRetentionLabel': 'Afbeeldingen meesturen in kortetermijngeheugen:',
  'modal.mem.imageRetentionAlwaysBadge':
    'Werkt altijd (ook bij uitgeschakeld geheugen met twee niveaus)',
  'modal.mem.allWithCount': 'Alle ({count})',
  'modal.mem.metricOrigMsgs': 'Orig. berichten',
  'modal.mem.metricCompressedUpTo': 'Gecomprimeerd t/m',
  'modal.mem.msgNumber': 'Ber. #{index}',
  'modal.mem.metricUncompressed': 'Ongecomprimeerd',
  'modal.mem.metricLogbookBlocks': 'Logboekblokken',
  'modal.mem.dueOneHint':
    '1 blok is klaar voor compressie ({msgs} ber.). Minstens {window} nieuwste berichten blijven altijd in het originele venster.',
  'modal.mem.dueManyHint':
    '{blocks} blokken zijn klaar voor compressie ({msgs} ber.). Minstens {window} nieuwste berichten blijven altijd in het originele venster.',
  'modal.mem.normalModeHint':
    'Bij normaal gebruik blijven tussen {window} en {max} berichten direct in het originele venster; vanaf {threshold} wordt automatisch een blok van {chunk} gecomprimeerd.',
  'modal.mem.bgModelBtn': 'Achtergrondmodel: {model} (Denken: Uit)',
  'modal.mem.compressNeedMinTitle': 'Minstens {count} ongecomprimeerde berichten vereist',
  'modal.mem.compressDueManyTitle':
    'Alle {blocks} openstaande blokken van {chunk} achter elkaar comprimeren',
  'modal.mem.compressOldestTitle':
    'De oudste {count} ongecomprimeerde berichten nu samenvatten',
  'modal.mem.compressDueManyBtn': 'Alle {blocks} openstaande blokken comprimeren',
  'modal.mem.compressDueOneBtn': 'Openstaand blok van {chunk} comprimeren',
  'modal.mem.compressEarlyBtn': 'Oudste blok van {chunk} vervroegd comprimeren',
  'modal.mem.styleSectionTitle': '1. Relatie- & stijlprofiel (styleAndFacts)',
  'modal.mem.wordCountTarget': '{count} woorden · doel max. 150–200',
  'modal.mem.stylePlaceholderFull':
    'Nog geen steekwoorden vastgelegd. Je kunt hier ook handmatig feiten, gewenste toon, namen of context toevoegen (bijv. “Gebruiker werkt op Linux Mint met RX 9070 XT”).',
  'modal.mem.logbookTitle': '2. Stenografisch logboek ({count} blokken)',
  'modal.mem.logbookDeleteNote':
    'Verwijderen wist alleen het samenvattingsblok — originele berichten blijven behouden.',
  'modal.mem.logbookEmpty':
    'Nog geen gecomprimeerde blokken aanwezig. Zodra {threshold} ongecomprimeerde berichten zijn bereikt, vat Matrixel de oudste {chunk} berichten automatisch op de achtergrond samen.',
  'modal.mem.blockHeaderRange': '[Ber. {from}–{to}]',
  'modal.mem.recompressTitle': 'Opnieuw samenvatten uit originele berichten {from}–{to}',
  'modal.mem.recompressBtn': 'Opnieuw samenvatten',
  'modal.mem.deleteBlockTitle': 'Blok verwijderen (wijzer past zich automatisch aan)',
  'modal.mem.deleteBlockAria': 'Blok Ber. {from}–{to} verwijderen',
  'modal.mem.includedSourceMsgs':
    'Opgenomen originele berichten ({count}: Ber. #{from}–#{to})',
  'modal.mem.aiSpeaker': 'AI',
  'modal.mem.uncompressedSummary':
    'Momenteel ongecomprimeerd in origineel venster: {count} berichten (Ber. #{from}–#{to})',

  // SettingsModal & App Dropdowns
  'modal.set.versionEdition': 'Matrixel v{version} • Wereldeditie',
  'modal.set.activeModelWithId': 'Actief model ({model})',
  'modal.set.restoreSavedTempAria': 'Opgeslagen temperatuurwaarde herstellen',
  'modal.set.restoreSavedCtxAria': 'Opgeslagen contextvenster herstellen',
  'modal.set.resetProfileBaseline': 'Herstel naar profielbasis ({value})',
  'modal.set.discardChangesTitle':
    'Alle wijzigingen verwerpen en opgeslagen waarden herladen',
  'modal.set.envPlaceholderValue': 'jouw-api-sleutel',
  'modal.set.savedLower': 'opgeslagen',
  'modal.set.saveLocalModelDefaultTitle':
    'Dit model opslaan als standaard-AI voor nieuwe chats',
  'modal.set.defaultAiShort': 'Standaard-AI',
  'modal.common.optional': 'optioneel',
  'modal.preset.linuxOllama': 'Linux Ollama',
  'modal.preset.lmStudio': 'LM Studio',
  'modal.preset.llamaCpp': 'llama.cpp-server',
  'modal.ctx.modelDefault': 'Modelstandaard (Modelfile)',
  'modal.ctx.defaultModelfile': 'Standaard (Modelfile)',
  'modal.ctx.tokensCount': '{count} tokens',
  'modal.ctx.stdShort': 'Std',
  'modal.vision.groupLmStudio': 'LM Studio / llama.cpp',
  'modal.vision.lmStudioLocal': 'LM Studio / Lokaal',
  'modal.supa.urlPlaceholder': 'https://jouw-project.supabase.co',
  'modal.supa.anonKeyPlaceholder': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  'modal.app.logoAlt': 'Matrixel-logo',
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
    'Limietbewaker actief: synchronisatie ca. {mins} min gepauzeerd – Matrixel werkt verder in lokale modus.',
  'modal.app.googleSignInFailed':
    'Inloggen met Google mislukt. Sta pop-ups toe en probeer het opnieuw.',
  'modal.app.noSourceMsgsInRange':
    'Geen originele berichten gevonden in bereik [{from}–{to}].',
  'modal.app.geminiLiveLoadFailed': 'Gemini-modellen konden niet worden geladen.',
  'modal.app.autoRouterStep': 'Auto-router → {thinking}: {tier}',

  // Utility Model Notes
  'modal.utility.note31Lite': 'Aanbevolen · Ultragoedkoop, Denken uitgeschakeld (MINIMAL)',
  'modal.utility.note25Lite':
    'Zeer voordelig · thinkingBudget: 0 (met Flash-Lite-terugval)',
  'modal.utility.note25Flash': 'Nauwkeurige samenvatting · thinkingBudget: 0',

  // Cloud Provider Summaries
  'prov.gemini.summary':
    'Direct geïntegreerd met 1M context, live webzoeken, beeldgeneratie en geheugentools.',
  'prov.openrouter.summary':
    'Één account & één sleutel voor bijna alle modellen (Claude, ChatGPT, DeepSeek, Qwen) zonder losse abonnementen.',
  'prov.anthropic.summary':
    'Zeer natuurlijke teksten, sterk programmeerwerk en betrouwbare PDF-/documentanalyse.',
  'prov.openai.summary':
    'De bekende klassieker achter ChatGPT (GPT-5, GPT-4o, o4-mini) voor dagelijks gebruik, logica en code.',
  'prov.mistral.summary':
    'Europese aanbieder uit Parijs (AVG-vriendelijk) met snelle allround- en codemodellen.',

  // Model Catalog Metadata
  'modal.model.paidKey': 'Betaalde sleutel',
  'modal.model.customTagline': 'Aangepast model via {provider}',

  // Model Roles
  'modelRole.allrounder': 'Allrounder',
  'modelRole.instant': 'Direct antwoord',
  'modelRole.codingAnalysis': 'Code & Analyse',
  'modelRole.complexLogic': 'Complexe logica',
  'modelRole.deepThinking': 'Diep nadenken',
  'modelRole.proPreview': 'Pro Preview',
  'modelRole.pro': 'Pro',
  'modelRole.fastStrong': 'Snel & Krachtig',
  'modelRole.imageStudio': 'Beeldstudio',
  'modelRole.image4kPro': '4K Beeld-Pro',
  'modelRole.textCode': 'Tekst & Code',
  'modelRole.flagship': 'Vlaggenschip',
  'modelRole.reasoning': 'Redeneren',
  'modelRole.openWeight': 'Open gewichten',
  'modelRole.proDepth': 'Pro & Diepgang',
  'modelRole.fast': 'Snel',
  'modelRole.everyday': 'Dagelijks',
  'modelRole.classic': 'Klassieker',
  'modelRole.logicCode': 'Logica & Code',
  'modelRole.euFlagship': 'EU-vlaggenschip',
  'modelRole.euEveryday': 'Dagelijks (EU)',
  'modelRole.euCoding': 'Code (EU)',
  'modelRole.cloud': 'Cloud',

  // Model Context Labels
  'modelCtx.1m': '1M context',
  'modelCtx.400k': '400K context',
  'modelCtx.256k': '256K context',
  'modelCtx.200k': '200K context',
  'modelCtx.128k': '128K context',
  'modelCtx.200k_1m': '200K–1M',
  'modelCtx.1kImg': '1K beeld',
  'modelCtx.1k4kImg': '1K–4K beeld',
  'modelCtx.cloud': 'Cloud',

  // Model Speed Labels
  'modelSpeed.fast': 'Snel',
  'modelSpeed.veryFast': 'Zeer snel',
  'modelSpeed.balanced': 'Gebalanceerd',
  'modelSpeed.thorough': 'Grondig',
  'modelSpeed.highQuality': 'Hoge kwaliteit',
  'modelSpeed.flexible': 'Flexibel',

  // Model Capabilities
  'modelCap.web': 'Web',
  'modelCap.pdfFiles': 'PDF & Bestanden',
  'modelCap.imageTool': 'Beeld-tool',
  'modelCap.xhighThinking': 'XHigh-denken',
  'modelCap.architecture': 'Architectuur',
  'modelCap.reasoning': 'Redeneren',
  'modelCap.thinking': 'Denken',
  'modelCap.textToImage': 'Tekst-naar-Beeld',
  'modelCap.imageEdit': 'Beeldbewerking',
  'modelCap.output4k': '4K-uitvoer',
  'modelCap.detailEdit': 'Detailbewerking',
  'modelCap.naturalStyle': 'Natuurlijke stijl',
  'modelCap.coding': 'Programmeren',
  'modelCap.vision': 'Beeldherkenning',
  'modelCap.logic': 'Logica',
  'modelCap.code': 'Code',
  'modelCap.stepByStep': 'Stap voor stap',
  'modelCap.math': 'Wiskunde',
  'modelCap.veryCheap': 'Zeer voordelig',
  'modelCap.multilingual': 'Meertalig',
  'modelCap.cheap': 'Voordelig',
  'modelCap.textStyle': 'Tekst & Stijl',
  'modelCap.pdfVision': 'PDF & Beeld',
  'modelCap.deepThinking': 'Diep nadenken',
  'modelCap.shortAnswers': 'Korte antwoorden',
  'modelCap.everyday': 'Dagelijks',
  'modelCap.economical': 'Zuinig',
  'modelCap.temperature': 'Temperatuur',
  'modelCap.debugging': 'Foutopsporing',
  'modelCap.gdprFriendly': 'AVG-vriendelijk',
  'modelCap.programming': 'Programmeren',
  'modelCap.refactoring': 'Refactoring',

  // Curated Model Taglines
  'modelTag.gemini-4-hydrogen':
    'Beste dagelijkse balans voor gesprekken, documenten, webzoeken en automatische afbeeldingen',
  'modelTag.gemini-3.1-flash-lite':
    'Minimale wachttijd voor korte vervolgvragen, concepten en snelle samenvattingen',
  'modelTag.gemini-4-argon':
    'Nauwkeurig bij code, wiskunde, technische vragen en gestructureerde analyses',
  'modelTag.gemini-4-neon':
    'Gebouwd voor veeleisend onderzoek, grote documentsyntheses en complexe code',
  'modelTag.gemini-4-carbon':
    'Maximale denkdiepte voor systeemarchitectuur, lastige foutopsporing en bewijzen',
  'modelTag.gemini-3.1-pro-preview':
    'Nieuwste Gemini 3.1 Pro Preview-model voor complexe analyse, code en documenten',
  'modelTag.gemini-2.5-pro':
    'Beproefd Pro-model met denkfunctie voor diepgaande analyses, wiskunde en programmeren',
  'modelTag.gemini-2.5-flash':
    'Beproefd, snel dagelijks model met optioneel denkbudget',
  'modelTag.gemini-3.1-flash-lite-image':
    'Genereert en bewerkt afbeeldingen rechtstreeks vanuit je opdracht in enkele seconden',
  'modelTag.gemini-nano-banana-2.1':
    'Gedetailleerde hoogwaardige beeldgeneratie en fotoretouche tot 4K',
  'modelTag.openrouter:anthropic/claude-sonnet-4.5':
    'Gebruik Claude rechtstreeks via je OpenRouter-sleutel zonder apart Anthropic-account',
  'modelTag.openrouter:openai/gpt-5':
    'Reken OpenAI’s topmodel flexibel af via je OpenRouter-tegoed',
  'modelTag.openrouter:deepseek/deepseek-r1':
    'Krachtig redeneermodel voor lastige logica & code tegen zeer lage tokenprijzen',
  'modelTag.openrouter:qwen/qwen3-235b-a22b':
    'Groot open-weight cloudmodel met sterke prijs-kwaliteitverhouding',
  'modelTag.anthropic:claude-sonnet-5-5':
    'Ideaal voor heldere teksten, schone code en grondig documentwerk',
  'modelTag.anthropic:claude-opus-5-5':
    'Anthropic’s krachtigste model voor grote codebases, contracten en complexe taken',
  'modelTag.anthropic:claude-haiku-5-5':
    'Vlot Claude-model voor snelle alledaagse vragen, vertalingen en concepten',
  'modelTag.openai:gpt-5':
    'OpenAI’s huidige vlaggenschip voor veeleisende taken, code en planning',
  'modelTag.openai:gpt-5-mini':
    'Gebalanceerd dagelijks ChatGPT-model met lage latentie en lage kosten',
  'modelTag.openai:gpt-4o':
    'Beproefd allround-model met fijne temperatuurregeling en beeldherkenning',
  'modelTag.openai:o4-mini':
    'Specialist voor wiskunde, lastige code en stapsgewijs redeneren',
  'modelTag.mistral:mistral-large-latest':
    'Krachtig Europees model uit Frankrijk voor veeleisende teksten en analyses',
  'modelTag.mistral:mistral-small-latest':
    'Snel Europees dagelijks model voor samenvattingen en e-mails',
  'modelTag.mistral:codestral-latest':
    'Speciaal getraind voor programmeren, scripts en code-reviews',
};
