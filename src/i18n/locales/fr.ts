export const fr: Record<string, string> = {
  // Default System Prompt (auto-switched on language change when unmodified)
  'sys.defaultPrompt':
    'Tu es Matrixel, un assistant IA précis et serviable. Réponds de manière claire, structurée et en français, sauf si l’utilisateur utilise une autre langue.',

  // Color Palettes
  'pal.ocean.name': 'Océan',
  'pal.ocean.subtitle': 'Bleu & Cyan',
  'pal.aurora.name': 'Aurore',
  'pal.aurora.subtitle': 'Émeraude & Turquoise',
  'pal.sunset.name': 'Crépuscule',
  'pal.sunset.subtitle': 'Corail & Ambre',
  'pal.berry.name': 'Baie',
  'pal.berry.subtitle': 'Magenta & Indigo',
  'pal.citrus.name': 'Citron vert',
  'pal.citrus.subtitle': 'Forêt & Or',

  // ConfirmDialog
  'modal.confirm.typePrefix': 'Pour confirmer, veuillez saisir ',
  'modal.confirm.typeSuffix': ' :',

  // MemoryInspectorModal
  'modal.mem.defaultForNextChat': 'Modèle par défaut pour la prochaine nouvelle discussion',
  'modal.mem.closeAria': 'Fermer l’inspecteur de mémoire',
  'modal.mem.compressingBg':
    'Compression de la mémoire en arrière-plan ({model}, Réflexion : Désactivée)…',
  'modal.mem.twoLevelActive': 'Mémoire à deux niveaux active',
  'modal.mem.savedPerChat': 'Enregistrée par discussion',
  'modal.mem.templateNextChat': 'Modèle pour la prochaine discussion',
  'modal.mem.twoLevelDesc':
    'Toute votre discussion d’origine reste 100 % visible et inchangée. Ces paramètres (fenêtre, taille de bloc, style et journal) s’appliquent spécifiquement à cette discussion — vous pouvez les adapter selon le modèle, la taille de contexte et le coût en jetons.',
  'modal.mem.on': 'Act.',
  'modal.mem.off': 'Dés.',
  'modal.mem.toggleAria': 'Basculer la mémoire à deux niveaux',
  'modal.mem.slidingWindowLabel': 'Taille de la fenêtre glissante (N messages originaux)',
  'modal.mem.chunkSizeLabel': 'Taille de bloc (compression par lots)',
  'modal.mem.retentionDescAll':
    'Tous les messages dans la fenêtre (les images restent dans le contexte API aussi longtemps que le texte)',
  'modal.mem.retentionDescOne':
    '1 seul message (analyse directe – économise ~90 % de jetons d’image, l’image est retirée juste après la réponse)',
  'modal.mem.retentionDescShort':
    '{count} messages (idéal pour de courtes questions de suivi sur la même image)',
  'modal.mem.retentionDescLong':
    '{count} messages (mémoire visuelle plus longue, consommation de jetons plus élevée)',
  'modal.mem.imageRetentionLabel': 'Inclure les images dans la mémoire à court terme :',
  'modal.mem.imageRetentionAlwaysBadge':
    'Toujours actif (même lorsque la mémoire à deux niveaux est désactivée)',
  'modal.mem.allWithCount': 'Tous ({count})',
  'modal.mem.metricOrigMsgs': 'Msgs orig.',
  'modal.mem.metricCompressedUpTo': 'Compressé jusqu’à',
  'modal.mem.msgNumber': 'Msg #{index}',
  'modal.mem.metricUncompressed': 'Non compressés',
  'modal.mem.metricLogbookBlocks': 'Blocs du journal',
  'modal.mem.dueOneHint':
    '1 bloc est prêt à être compressé ({msgs} msgs). Au moins {window} messages les plus récents restent toujours dans la fenêtre d’origine.',
  'modal.mem.dueManyHint':
    '{blocks} blocs sont prêts à être compressés ({msgs} msgs). Au moins {window} messages les plus récents restent toujours dans la fenêtre d’origine.',
  'modal.mem.normalModeHint':
    'En fonctionnement normal, entre {window} et {max} messages restent directement dans la fenêtre d’origine ; à partir de {threshold}, un bloc de {chunk} est compressé automatiquement.',
  'modal.mem.bgModelBtn': 'Modèle d’arrière-plan : {model} (Réflexion : Désactivée)',
  'modal.mem.compressNeedMinTitle': 'Au moins {count} messages non compressés sont nécessaires',
  'modal.mem.compressDueManyTitle':
    'Compresser séquentiellement les {blocks} blocs de {chunk} en attente',
  'modal.mem.compressOldestTitle':
    'Résumer maintenant les {count} plus anciens messages non compressés',
  'modal.mem.compressDueManyBtn': 'Compresser les {blocks} blocs en attente',
  'modal.mem.compressDueOneBtn': 'Compresser le bloc de {chunk} en attente',
  'modal.mem.compressEarlyBtn': 'Compresser par anticipation le bloc de {chunk}',
  'modal.mem.styleSectionTitle': '1. Profil relationnel & de style (styleAndFacts)',
  'modal.mem.wordCountTarget': '{count} mots · objectif max. 150–200',
  'modal.mem.stylePlaceholderFull':
    'Aucune note enregistrée pour l’instant. Vous pouvez aussi ajouter manuellement des faits, un ton préféré, des noms ou du contexte (ex. « L’utilisateur travaille sous Linux Mint avec une RX 9070 XT »).',
  'modal.mem.logbookTitle': '2. Journal sténographique ({count} blocs)',
  'modal.mem.logbookDeleteNote':
    'La suppression ne retire que le bloc résumé — les messages originaux sont conservés.',
  'modal.mem.logbookEmpty':
    'Aucun bloc compressé pour l’instant. Dès que {threshold} messages non compressés sont atteints, Matrixel résume automatiquement les {chunk} plus anciens en arrière-plan.',
  'modal.mem.blockHeaderRange': '[Msg {from}–{to}]',
  'modal.mem.recompressTitle': 'Résumer à nouveau à partir des messages originaux {from}–{to}',
  'modal.mem.recompressBtn': 'Résumer à nouveau',
  'modal.mem.deleteBlockTitle': 'Supprimer le bloc (le pointeur s’ajuste automatiquement)',
  'modal.mem.deleteBlockAria': 'Supprimer le bloc Msg {from}–{to}',
  'modal.mem.includedSourceMsgs':
    'Messages originaux inclus ({count} : Msg #{from}–#{to})',
  'modal.mem.aiSpeaker': 'IA',
  'modal.mem.uncompressedSummary':
    'Actuellement non compressés dans la fenêtre d’origine : {count} messages (Msg #{from}–#{to})',

  // SettingsModal & App Dropdowns
  'modal.set.versionEdition': 'Matrixel v{version} • Édition Mondiale',
  'modal.set.activeModelWithId': 'Modèle actif ({model})',
  'modal.set.restoreSavedTempAria': 'Restaurer la température enregistrée',
  'modal.set.restoreSavedCtxAria': 'Restaurer la fenêtre de contexte enregistrée',
  'modal.set.resetProfileBaseline': 'Base du profil ({value})',
  'modal.set.discardChangesTitle':
    'Annuler toutes les modifications et recharger les valeurs enregistrées',
  'modal.set.envPlaceholderValue': 'votre-cle-api',
  'modal.set.savedLower': 'enregistré',
  'modal.set.saveLocalModelDefaultTitle':
    'Enregistrer ce modèle comme IA par défaut pour les nouvelles discussions',
  'modal.set.defaultAiShort': 'IA par défaut',
  'modal.common.optional': 'facultatif',
  'modal.preset.linuxOllama': 'Ollama Linux',
  'modal.preset.lmStudio': 'LM Studio',
  'modal.preset.llamaCpp': 'Serveur llama.cpp',
  'modal.ctx.modelDefault': 'Par défaut du modèle (Modelfile)',
  'modal.ctx.defaultModelfile': 'Par défaut (Modelfile)',
  'modal.ctx.tokensCount': '{count} jetons',
  'modal.ctx.stdShort': 'Déf.',
  'modal.vision.groupLmStudio': 'LM Studio / llama.cpp',
  'modal.vision.lmStudioLocal': 'LM Studio / Local',
  'modal.supa.urlPlaceholder': 'https://votre-projet.supabase.co',
  'modal.supa.anonKeyPlaceholder': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  'modal.app.logoAlt': 'Logo Matrixel',
  'modal.app.brandName': 'Matrixel',
  'modal.app.e2eeBadgeShort': 'E2EE',
  'modal.app.manualGeminiPlaceholder': 'gemini-2.5-pro',
  'modal.app.chatThinkingOverride': 'Chat : {mode}',
  'modal.app.chatTempOverride': 'Chat T {temp}',
  'modal.app.chatPrefix': 'Chat',
  'modal.engine.ollamaShort': 'Ollama',
  'modal.engine.lmStudioShort': 'LM Studio',
  'modal.provider.geminiShort': 'Gemini',
  'modal.app.quotaGuardPaused':
    'Garde-quota actif : synchronisation suspendue pendant env. {mins} min – Matrixel continue en mode local.',
  'modal.app.googleSignInFailed':
    'Échec de la connexion Google. Veuillez autoriser les fenêtres pop-up et réessayer.',
  'modal.app.noSourceMsgsInRange':
    'Aucun message original trouvé dans la plage [{from}–{to}].',
  'modal.app.geminiLiveLoadFailed': 'Impossible de charger les modèles Gemini.',
  'modal.app.autoRouterStep': 'Routeur auto → {thinking} : {tier}',

  // Utility Model Notes
  'modal.utility.note31Lite': 'Recommandé · Ultra-économique, Réflexion désactivée (MINIMAL)',
  'modal.utility.note25Lite':
    'Très économique · thinkingBudget: 0 (avec repli Flash-Lite)',
  'modal.utility.note25Flash': 'Résumé précis · thinkingBudget: 0',

  // Cloud Provider Summaries
  'prov.gemini.summary':
    'Intégré directement avec contexte 1M, recherche web, génération d’images et outils mémoire.',
  'prov.openrouter.summary':
    'Un seul compte et une seule clé pour presque tous les modèles (Claude, ChatGPT, DeepSeek, Qwen) sans abonnements séparés.',
  'prov.anthropic.summary':
    'Rédaction très naturelle, programmation solide et analyse fiable de PDF et documents.',
  'prov.openai.summary':
    'Le grand classique derrière ChatGPT (GPT-5, GPT-4o, o4-mini) pour le quotidien, la logique et le code.',
  'prov.mistral.summary':
    'Fournisseur européen basé à Paris (proche RGPD) avec des modèles rapides pour l’usage général et le code.',

  // Model Catalog Metadata
  'modal.model.paidKey': 'Clé payante',
  'modal.model.customTagline': 'Modèle personnalisé via {provider}',

  // Model Roles
  'modelRole.allrounder': 'Polyvalent',
  'modelRole.instant': 'Réponse instantanée',
  'modelRole.codingAnalysis': 'Code & Analyse',
  'modelRole.complexLogic': 'Logique complexe',
  'modelRole.deepThinking': 'Réflexion profonde',
  'modelRole.proPreview': 'Aperçu Pro',
  'modelRole.pro': 'Pro',
  'modelRole.fastStrong': 'Rapide & Puissant',
  'modelRole.imageStudio': 'Studio Image',
  'modelRole.image4kPro': 'Image 4K Pro',
  'modelRole.textCode': 'Texte & Code',
  'modelRole.flagship': 'Modèle phare',
  'modelRole.reasoning': 'Raisonnement',
  'modelRole.openWeight': 'Poids ouverts',
  'modelRole.proDepth': 'Pro & Profondeur',
  'modelRole.fast': 'Rapide',
  'modelRole.everyday': 'Quotidien',
  'modelRole.classic': 'Classique',
  'modelRole.logicCode': 'Logique & Code',
  'modelRole.euFlagship': 'Phare UE',
  'modelRole.euEveryday': 'Quotidien (UE)',
  'modelRole.euCoding': 'Code (UE)',
  'modelRole.cloud': 'Cloud',

  // Model Context Labels
  'modelCtx.1m': 'Contexte 1M',
  'modelCtx.400k': 'Contexte 400K',
  'modelCtx.256k': 'Contexte 256K',
  'modelCtx.200k': 'Contexte 200K',
  'modelCtx.128k': 'Contexte 128K',
  'modelCtx.200k_1m': '200K–1M',
  'modelCtx.1kImg': 'Image 1K',
  'modelCtx.1k4kImg': 'Image 1K–4K',
  'modelCtx.cloud': 'Cloud',

  // Model Speed Labels
  'modelSpeed.fast': 'Rapide',
  'modelSpeed.veryFast': 'Très rapide',
  'modelSpeed.balanced': 'Équilibré',
  'modelSpeed.thorough': 'Approfondi',
  'modelSpeed.highQuality': 'Haute qualité',
  'modelSpeed.flexible': 'Flexible',

  // Model Capabilities
  'modelCap.web': 'Web',
  'modelCap.pdfFiles': 'PDF & Fichiers',
  'modelCap.imageTool': 'Outil Image',
  'modelCap.xhighThinking': 'Réflexion XHigh',
  'modelCap.architecture': 'Architecture',
  'modelCap.reasoning': 'Raisonnement',
  'modelCap.thinking': 'Réflexion',
  'modelCap.textToImage': 'Texte-vers-Image',
  'modelCap.imageEdit': 'Édition d’image',
  'modelCap.output4k': 'Sortie 4K',
  'modelCap.detailEdit': 'Retouche détaillée',
  'modelCap.naturalStyle': 'Style naturel',
  'modelCap.coding': 'Codage',
  'modelCap.vision': 'Vision',
  'modelCap.logic': 'Logique',
  'modelCap.code': 'Code',
  'modelCap.stepByStep': 'Étape par étape',
  'modelCap.math': 'Maths',
  'modelCap.veryCheap': 'Très économique',
  'modelCap.multilingual': 'Multilingue',
  'modelCap.cheap': 'Économique',
  'modelCap.textStyle': 'Texte & Style',
  'modelCap.pdfVision': 'PDF & Vision',
  'modelCap.deepThinking': 'Réflexion profonde',
  'modelCap.shortAnswers': 'Réponses courtes',
  'modelCap.everyday': 'Quotidien',
  'modelCap.economical': 'Sobre',
  'modelCap.temperature': 'Température',
  'modelCap.debugging': 'Débogage',
  'modelCap.gdprFriendly': 'Proche RGPD',
  'modelCap.programming': 'Programmation',
  'modelCap.refactoring': 'Refactorisation',

  // Curated Model Taglines
  'modelTag.gemini-4-hydrogen':
    'Meilleur équilibre au quotidien pour les échanges, documents, recherches web et images automatiques',
  'modelTag.gemini-3.1-flash-lite':
    'Latence minimale pour les questions rapides, brouillons et résumés instantanés',
  'modelTag.gemini-4-argon':
    'Précis pour le code, les mathématiques, les questions techniques et les analyses structurées',
  'modelTag.gemini-4-neon':
    'Conçu pour les recherches exigeantes, la synthèse de longs documents et le code complexe',
  'modelTag.gemini-4-carbon':
    'Profondeur de réflexion maximale pour l’architecture système, le débogage pointu et les démonstrations',
  'modelTag.gemini-3.1-pro-preview':
    'Modèle Gemini 3.1 Pro Preview récent pour l’analyse complexe, le code et les documents',
  'modelTag.gemini-2.5-pro':
    'Modèle Pro éprouvé avec réflexion pour les analyses approfondies, les maths et la programmation',
  'modelTag.gemini-2.5-flash':
    'Modèle quotidien rapide et éprouvé avec budget de réflexion optionnel',
  'modelTag.gemini-3.1-flash-lite-image':
    'Génère et modifie des images directement à partir de votre consigne en quelques secondes',
  'modelTag.gemini-nano-banana-2.1':
    'Génération d’images haut de gamme détaillée et retouche photo jusqu’en 4K',
  'modelTag.openrouter:anthropic/claude-sonnet-4.5':
    'Utilisez Claude directement via votre clé OpenRouter sans compte Anthropic séparé',
  'modelTag.openrouter:openai/gpt-5':
    'Facturez le modèle phare d’OpenAI de façon flexible via votre crédit OpenRouter',
  'modelTag.openrouter:deepseek/deepseek-r1':
    'Puissant modèle de raisonnement pour la logique et le code à très bas prix par jeton',
  'modelTag.openrouter:qwen/qwen3-235b-a22b':
    'Grand modèle cloud à poids ouverts offrant un excellent rapport qualité-prix',
  'modelTag.anthropic:claude-sonnet-5-5':
    'Idéal pour une rédaction claire, du code propre et un travail documentaire approfondi',
  'modelTag.anthropic:claude-opus-5-5':
    'Le modèle le plus puissant d’Anthropic pour les grandes bases de code, contrats et tâches complexes',
  'modelTag.anthropic:claude-haiku-5-5':
    'Modèle Claude véloce pour les questions courantes, traductions et brouillons rapides',
  'modelTag.openai:gpt-5':
    'Le modèle phare actuel d’OpenAI pour les tâches exigeantes, le code et la planification',
  'modelTag.openai:gpt-5-mini':
    'Modèle quotidien ChatGPT équilibré à faible latence et coût réduit',
  'modelTag.openai:gpt-4o':
    'Modèle polyvalent éprouvé avec réglage fin de la température et compréhension visuelle',
  'modelTag.openai:o4-mini':
    'Spécialiste des mathématiques, du code complexe et du raisonnement étape par étape',
  'modelTag.mistral:mistral-large-latest':
    'Puissant modèle européen conçu en France pour les textes exigeants et l’analyse',
  'modelTag.mistral:mistral-small-latest':
    'Modèle quotidien européen rapide pour les résumés et les e-mails',
  'modelTag.mistral:codestral-latest':
    'Spécialement entraîné pour la programmation, les scripts et les revues de code',
};
