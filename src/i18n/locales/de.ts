export const de: Record<string, string> = {
  // Default System Prompt (auto-switched on language change when unmodified)
  'sys.defaultPrompt':
    'Du bist Matrixel, ein präziser, hilfsbereiter KI-Assistent. Antworte klar, strukturiert und auf Deutsch, sofern der Nutzer keine andere Sprache verwendet.',

  // Color Palettes
  'pal.ocean.name': 'Ozean',
  'pal.ocean.subtitle': 'Blau & Cyan',
  'pal.aurora.name': 'Nordlicht',
  'pal.aurora.subtitle': 'Smaragd & Türkis',
  'pal.sunset.name': 'Sonnenuntergang',
  'pal.sunset.subtitle': 'Koralle & Bernstein',
  'pal.berry.name': 'Beere',
  'pal.berry.subtitle': 'Magenta & Indigo',
  'pal.citrus.name': 'Limette',
  'pal.citrus.subtitle': 'Waldgrün & Gold',

  // ConfirmDialog
  'modal.confirm.typePrefix': 'Zur Bestätigung bitte ',
  'modal.confirm.typeSuffix': ' eingeben:',

  // MemoryInspectorModal
  'modal.mem.defaultForNextChat': 'Standard-Vorgabe für den nächsten neuen Chat',
  'modal.mem.closeAria': 'Gedächtnis-Inspektor schließen',
  'modal.mem.compressingBg':
    'Gedächtnis wird im Hintergrund komprimiert ({model}, Thinking: Aus)…',
  'modal.mem.twoLevelActive': 'Zwei-Ebenen-Gedächtnis aktiv',
  'modal.mem.savedPerChat': 'Pro Chat gespeichert',
  'modal.mem.templateNextChat': 'Vorlage für nächsten Chat',
  'modal.mem.twoLevelDesc':
    'Der komplette Original-Chat bleibt für dich zu 100 % unverändert sichtbar. Diese Parameter (Fenster, Blockgröße, Stil & Logbuch) gelten speziell für diesen Chat — so kannst du sie je nach Modell, Kontextgröße und Tokenpreis anpassen.',
  'modal.mem.on': 'Ein',
  'modal.mem.off': 'Aus',
  'modal.mem.toggleAria': 'Zwei-Ebenen-Gedächtnis umschalten',
  'modal.mem.slidingWindowLabel': 'Sliding-Window-Größe (N Original-Nachrichten)',
  'modal.mem.chunkSizeLabel': 'Chunk-Größe (Blockweise Komprimierung)',
  'modal.mem.retentionDescAll':
    'Alle Nachrichten im Fenster (Bilder bleiben so lange im API-Kontext wie der Text)',
  'modal.mem.retentionDescOne':
    'Nur 1 Nachricht (Direkt-Analyse – spart ~90 % Bild-Tokens, Bild wird sofort nach der Antwort abgelegt)',
  'modal.mem.retentionDescShort':
    '{count} Nachrichten (Ideal für kurze Rückfragen zum selben Bild)',
  'modal.mem.retentionDescLong':
    '{count} Nachrichten (Längeres Bild-Gedächtnis, höherer Token-Verbrauch)',
  'modal.mem.imageRetentionLabel': 'Bilder im Kurzzeitgedächtnis mitreichen:',
  'modal.mem.imageRetentionAlwaysBadge':
    'Greift immer (auch bei ausgeschaltetem Zwei-Ebenen-Gedächtnis)',
  'modal.mem.allWithCount': 'Alle ({count})',
  'modal.mem.metricOrigMsgs': 'Original-Msgs',
  'modal.mem.metricCompressedUpTo': 'Komprimiert bis',
  'modal.mem.msgNumber': 'Msg #{index}',
  'modal.mem.metricUncompressed': 'Unkomprimiert',
  'modal.mem.metricLogbookBlocks': 'Logbuch-Blöcke',
  'modal.mem.dueOneHint':
    '1 Block ist komprimierbar ({msgs} Msgs). Mindestens {window} neueste Nachrichten bleiben immer im Original-Fenster.',
  'modal.mem.dueManyHint':
    '{blocks} Blöcke sind komprimierbar ({msgs} Msgs). Mindestens {window} neueste Nachrichten bleiben immer im Original-Fenster.',
  'modal.mem.normalModeHint':
    'Im Normalbetrieb bleiben zwischen {window} und {max} Nachrichten direkt im Original-Fenster; ab {threshold} wird automatisch ein {chunk}er-Block verdichtet.',
  'modal.mem.bgModelBtn': 'Hintergrund-Modell: {model} (Thinking: Aus)',
  'modal.mem.compressNeedMinTitle': 'Mindestens {count} unkomprimierte Nachrichten nötig',
  'modal.mem.compressDueManyTitle':
    'Alle {blocks} fälligen {chunk}er-Blöcke nacheinander verdichten',
  'modal.mem.compressOldestTitle':
    'Älteste {count} unkomprimierte Nachrichten jetzt zusammenfassen',
  'modal.mem.compressDueManyBtn': 'Alle {blocks} fälligen Blöcke komprimieren',
  'modal.mem.compressDueOneBtn': 'Fälligen {chunk}er-Block komprimieren',
  'modal.mem.compressEarlyBtn': 'Ältesten {chunk}er-Chunk vorzeitig komprimieren',
  'modal.mem.styleSectionTitle': '1. Beziehungs- & Stil-Profil (styleAndFacts)',
  'modal.mem.wordCountTarget': '{count} Wörter · Ziel max. 150–200',
  'modal.mem.stylePlaceholderFull':
    'Noch keine Stichpunkte erfasst. Du kannst hier auch manuell Fakten, bevorzugten Tonfall, Namen oder Insider ergänzen (z. B. ‚Nutzer arbeitet auf Linux Mint mit RX 9070 XT‘).',
  'modal.mem.logbookTitle': '2. Stenographie-Logbuch ({count} Blöcke)',
  'modal.mem.logbookDeleteNote':
    'Löschen entfernt nur den Kompressionsblock — Original-Nachrichten bleiben erhalten.',
  'modal.mem.logbookEmpty':
    'Noch keine komprimierten Blöcke vorhanden. Sobald {threshold} unkomprimierte Nachrichten erreicht sind, verdichtet Matrixel automatisch die ältesten {chunk} Nachrichten im Hintergrund.',
  'modal.mem.blockHeaderRange': '[Msg {from}–{to}]',
  'modal.mem.recompressTitle': 'Aus Original-Nachrichten {from}–{to} neu zusammenfassen',
  'modal.mem.recompressBtn': 'Neu zusammenfassen',
  'modal.mem.deleteBlockTitle': 'Block löschen (Zeiger korrigiert sich automatisch)',
  'modal.mem.deleteBlockAria': 'Block Msg {from}–{to} löschen',
  'modal.mem.includedSourceMsgs':
    'Enthaltene Original-Nachrichten ({count}: Msg #{from}–#{to})',
  'modal.mem.aiSpeaker': 'KI',
  'modal.mem.uncompressedSummary':
    'Aktuell unkomprimiert im Original-Fenster: {count} Nachrichten (Msg #{from}–#{to})',

  // SettingsModal & App Dropdowns
  'modal.set.versionEdition': 'Matrixel v{version} • Welt-Edition',
  'modal.set.activeModelWithId': 'Aktives Modell ({model})',
  'modal.set.restoreSavedTempAria': 'Gespeicherten Temperaturwert wiederherstellen',
  'modal.set.restoreSavedCtxAria': 'Gespeichertes Kontextfenster wiederherstellen',
  'modal.set.resetProfileBaseline': 'Auf Profil-Basis ({value})',
  'modal.set.discardChangesTitle':
    'Alle Änderungen verwerfen und gespeicherte Werte laden',
  'modal.set.envPlaceholderValue': 'dein-api-schluessel',
  'modal.set.savedLower': 'gespeichert',
  'modal.set.saveLocalModelDefaultTitle':
    'Dieses Modell als Standard-KI für neue Chats speichern',
  'modal.set.defaultAiShort': 'Standard-KI',
  'modal.common.optional': 'optional',
  'modal.preset.linuxOllama': 'Linux Ollama',
  'modal.preset.lmStudio': 'LM Studio',
  'modal.preset.llamaCpp': 'llama.cpp Server',
  'modal.ctx.modelDefault': 'Modell-Standard (Modelfile)',
  'modal.ctx.defaultModelfile': 'Standard (Modelfile)',
  'modal.ctx.tokensCount': '{count} Tokens',
  'modal.ctx.stdShort': 'Std',
  'modal.vision.groupLmStudio': 'LM Studio / llama.cpp',
  'modal.vision.lmStudioLocal': 'LM Studio / Lokal',
  'modal.supa.urlPlaceholder': 'https://dein-projekt.supabase.co',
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
    'Software-Limit-Wächter aktiv: Sync für ca. {mins} Min. pausiert – Matrixel arbeitet im Local-First-Modus weiter.',
  'modal.app.googleSignInFailed':
    'Google-Anmeldung fehlgeschlagen. Bitte Popups erlauben und erneut versuchen.',
  'modal.app.noSourceMsgsInRange':
    'Keine Original-Nachrichten im Bereich [{from}–{to}] gefunden.',
  'modal.app.geminiLiveLoadFailed': 'Gemini-Modelle konnten nicht geladen werden.',
  'modal.app.autoRouterStep': 'Auto-Router → {thinking}: {tier}',

  // Utility Model Notes
  'modal.utility.note31Lite': 'Empfohlen · Ultra-günstig, Thinking deaktiviert (MINIMAL)',
  'modal.utility.note25Lite':
    'Sehr günstig · thinkingBudget: 0 (mit Flash-Lite-Fallback)',
  'modal.utility.note25Flash': 'Präzise Zusammenfassung · thinkingBudget: 0',

  // Cloud Provider Summaries
  'prov.gemini.summary':
    'Direkt integriert mit 1M Kontext, Websuche, Bild-Erzeugung und Gedächtnis-Tools.',
  'prov.openrouter.summary':
    'Ein Konto & ein Schlüssel für fast alle Modelle (Claude, ChatGPT, DeepSeek, Qwen) ohne Einzelverträge.',
  'prov.anthropic.summary':
    'Sehr natürliche Texte, starkes Coding und zuverlässige PDF-/Dokumentenanalyse.',
  'prov.openai.summary':
    'Der bekannte Klassiker hinter ChatGPT (GPT-5, GPT-4o, o4-mini) für Alltag, Logik und Code.',
  'prov.mistral.summary':
    'Europäischer Anbieter aus Paris (DSGVO-nah) mit schnellen Allround- und Code-Modellen.',

  // Model Catalog Metadata
  'modal.model.paidKey': 'Paid Key',
  'modal.model.customTagline': 'Benutzerdefiniertes Modell über {provider}',

  // Model Roles
  'modelRole.allrounder': 'Allrounder',
  'modelRole.instant': 'Sofort-Antwort',
  'modelRole.codingAnalysis': 'Coding & Analyse',
  'modelRole.complexLogic': 'Komplexe Logik',
  'modelRole.deepThinking': 'Tiefes Denken',
  'modelRole.proPreview': 'Pro Preview',
  'modelRole.pro': 'Pro',
  'modelRole.fastStrong': 'Schnell & Stark',
  'modelRole.imageStudio': 'Bild-Studio',
  'modelRole.image4kPro': '4K Bild-Profi',
  'modelRole.textCode': 'Text & Code',
  'modelRole.flagship': 'Flaggschiff',
  'modelRole.reasoning': 'Reasoning',
  'modelRole.openWeight': 'Open-Weight',
  'modelRole.proDepth': 'Profi & Tiefe',
  'modelRole.fast': 'Schnell',
  'modelRole.everyday': 'Alltag',
  'modelRole.classic': 'Klassiker',
  'modelRole.logicCode': 'Logik & Code',
  'modelRole.euFlagship': 'EU-Flaggschiff',
  'modelRole.euEveryday': 'Alltag (EU)',
  'modelRole.euCoding': 'Coding (EU)',
  'modelRole.cloud': 'Cloud',

  // Model Context Labels
  'modelCtx.1m': '1M Kontext',
  'modelCtx.400k': '400K Kontext',
  'modelCtx.256k': '256K Kontext',
  'modelCtx.200k': '200K Kontext',
  'modelCtx.128k': '128K Kontext',
  'modelCtx.200k_1m': '200K–1M',
  'modelCtx.1kImg': '1K Bild',
  'modelCtx.1k4kImg': '1K–4K Bild',
  'modelCtx.cloud': 'Cloud',

  // Model Speed Labels
  'modelSpeed.fast': 'Schnell',
  'modelSpeed.veryFast': 'Sehr schnell',
  'modelSpeed.balanced': 'Ausgewogen',
  'modelSpeed.thorough': 'Gründlich',
  'modelSpeed.highQuality': 'Hochwertig',
  'modelSpeed.flexible': 'Flexibel',

  // Model Capabilities
  'modelCap.web': 'Web',
  'modelCap.pdfFiles': 'PDF & Dateien',
  'modelCap.imageTool': 'Bild-Tool',
  'modelCap.xhighThinking': 'XHigh-Denken',
  'modelCap.architecture': 'Architektur',
  'modelCap.reasoning': 'Reasoning',
  'modelCap.thinking': 'Thinking',
  'modelCap.textToImage': 'Text-zu-Bild',
  'modelCap.imageEdit': 'Bild-Edit',
  'modelCap.output4k': '4K-Ausgabe',
  'modelCap.detailEdit': 'Detail-Edit',
  'modelCap.naturalStyle': 'Natürlicher Stil',
  'modelCap.coding': 'Coding',
  'modelCap.vision': 'Vision',
  'modelCap.logic': 'Logik',
  'modelCap.code': 'Code',
  'modelCap.stepByStep': 'Schritt-für-Schritt',
  'modelCap.math': 'Mathe',
  'modelCap.veryCheap': 'Sehr günstig',
  'modelCap.multilingual': 'Mehrsprachig',
  'modelCap.cheap': 'Günstig',
  'modelCap.textStyle': 'Text & Stil',
  'modelCap.pdfVision': 'PDF & Vision',
  'modelCap.deepThinking': 'Tiefes Denken',
  'modelCap.shortAnswers': 'Kurze Antworten',
  'modelCap.everyday': 'Alltag',
  'modelCap.economical': 'Sparsam',
  'modelCap.temperature': 'Temperatur',
  'modelCap.debugging': 'Fehlersuche',
  'modelCap.gdprFriendly': 'DSGVO-nah',
  'modelCap.programming': 'Programmierung',
  'modelCap.refactoring': 'Refactoring',

  // Curated Model Taglines
  'modelTag.gemini-4-hydrogen':
    'Beste Alltags-Balance für Gespräche, Dokumente, Websuche und automatische Bilder',
  'modelTag.gemini-3.1-flash-lite':
    'Minimale Wartezeit für kurze Rückfragen, Entwürfe und schnelle Zusammenfassungen',
  'modelTag.gemini-4-argon':
    'Präzise bei Code, Mathematik, technischen Fragen und strukturierten Auswertungen',
  'modelTag.gemini-4-neon':
    'Für anspruchsvolle Recherchen, große Dokument-Synthesen und schwierigen Code',
  'modelTag.gemini-4-carbon':
    'Maximale Denktiefe für Systemarchitektur, knifflige Fehlersuche und Beweise',
  'modelTag.gemini-3.1-pro-preview':
    'Aktuelles Gemini 3.1 Pro Preview-Modell für komplexe Analyse, Code und Dokumente',
  'modelTag.gemini-2.5-pro':
    'Bewährtes Pro-Modell mit Thinking für tiefe Analysen, Mathematik und Programmierung',
  'modelTag.gemini-2.5-flash':
    'Bewährtes, schnelles Alltagsmodell mit optionalem Thinking-Budget',
  'modelTag.gemini-3.1-flash-lite-image':
    'Erstellt und bearbeitet Bilder direkt aus deinem Prompt in Sekunden',
  'modelTag.gemini-nano-banana-2.1':
    'Detailreiche High-End-Bildgenerierung und Fotoretusche bis 4K',
  'modelTag.openrouter:anthropic/claude-sonnet-4.5':
    'Claude ohne separates Anthropic-Konto direkt über deinen OpenRouter-Schlüssel nutzen',
  'modelTag.openrouter:openai/gpt-5':
    'OpenAIs Topmodell flexibel über OpenRouter per Guthaben abrechnen',
  'modelTag.openrouter:deepseek/deepseek-r1':
    'Starkes Denkmodell für knifflige Logik & Code zu sehr niedrigen Token-Preisen',
  'modelTag.openrouter:qwen/qwen3-235b-a22b':
    'Großes offenes Cloud-Modell mit starkem Preis-Leistungs-Verhältnis',
  'modelTag.anthropic:claude-sonnet-5-5':
    'Ideal für klare Briefe, sauberen Code und gründliche Dokumentenarbeit',
  'modelTag.anthropic:claude-opus-5-5':
    'Anthropics stärkstes Modell für große Codebasen, Verträge und komplexe Aufgaben',
  'modelTag.anthropic:claude-haiku-5-5':
    'Flottes Claude-Modell für schnelle Alltagsfragen, Übersetzungen und Entwürfe',
  'modelTag.openai:gpt-5':
    'OpenAIs aktuelles Flaggschiff für anspruchsvolle Aufgaben, Code und Planung',
  'modelTag.openai:gpt-5-mini':
    'Ausgewogenes ChatGPT-Alltagsmodell mit niedriger Latenz und geringen Kosten',
  'modelTag.openai:gpt-4o':
    'Bewährtes Allround-Modell mit feiner Temperatur-Steuerung und Bildverständnis',
  'modelTag.openai:o4-mini':
    'Spezialist für Mathematik, kniffligen Code und schrittweises Nachdenken',
  'modelTag.mistral:mistral-large-latest':
    'Leistungsstarkes europäisches Modell aus Frankreich für anspruchsvolle Texte & Analyse',
  'modelTag.mistral:mistral-small-latest':
    'Schnelles europäisches Alltagsmodell für Zusammenfassungen und E-Mails',
  'modelTag.mistral:codestral-latest':
    'Speziell auf Programmierung, Skripte und Code-Reviews trainiert',
};
