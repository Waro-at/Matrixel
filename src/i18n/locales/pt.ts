export const pt: Record<string, string> = {
  // Default System Prompt (auto-switched on language change when unmodified)
  'sys.defaultPrompt':
    'És o Matrixel, um assistente de IA preciso e prestativo. Responde de forma clara, estruturada e em português, a menos que o utilizador utilize outro idioma.',

  // Color Palettes
  'pal.ocean.name': 'Oceano',
  'pal.ocean.subtitle': 'Azul e Ciano',
  'pal.aurora.name': 'Aurora',
  'pal.aurora.subtitle': 'Esmeralda e Turquesa',
  'pal.sunset.name': 'Pôr do sol',
  'pal.sunset.subtitle': 'Coral e Âmbar',
  'pal.berry.name': 'Silvestre',
  'pal.berry.subtitle': 'Magenta e Índigo',
  'pal.citrus.name': 'Lima',
  'pal.citrus.subtitle': 'Floresta e Ouro',

  // ConfirmDialog
  'modal.confirm.typePrefix': 'Para confirmar, digite ',
  'modal.confirm.typeSuffix': ':',

  // MemoryInspectorModal
  'modal.mem.defaultForNextChat': 'Modelo padrão para o próximo novo chat',
  'modal.mem.closeAria': 'Fechar inspetor de memória',
  'modal.mem.compressingBg':
    'A comprimir memória em segundo plano ({model}, Raciocínio: Desligado)…',
  'modal.mem.twoLevelActive': 'Memória de dois níveis ativa',
  'modal.mem.savedPerChat': 'Guardado por chat',
  'modal.mem.templateNextChat': 'Modelo para o próximo chat',
  'modal.mem.twoLevelDesc':
    'Todo o teu chat original permanece 100 % visível e inalterado. Estes parâmetros (janela, tamanho do bloco, estilo e registo) aplicam-se especificamente a este chat — permitindo ajustá-los conforme o modelo, o tamanho do contexto e o custo de tokens.',
  'modal.mem.on': 'Lig.',
  'modal.mem.off': 'Desl.',
  'modal.mem.toggleAria': 'Alternar memória de dois níveis',
  'modal.mem.slidingWindowLabel': 'Tamanho da janela deslizante (N mensagens originais)',
  'modal.mem.chunkSizeLabel': 'Tamanho do bloco (compressão por blocos)',
  'modal.mem.retentionDescAll':
    'Todas as mensagens na janela (as imagens permanecem no contexto da API tanto tempo quanto o texto)',
  'modal.mem.retentionDescOne':
    'Apenas 1 mensagem (análise direta – poupa ~90 % de tokens de imagem; a imagem é descartada logo após a resposta)',
  'modal.mem.retentionDescShort':
    '{count} mensagens (ideal para perguntas rápidas de seguimento sobre a mesma imagem)',
  'modal.mem.retentionDescLong':
    '{count} mensagens (memória visual mais longa, maior consumo de tokens)',
  'modal.mem.imageRetentionLabel': 'Incluir imagens na memória de curto prazo:',
  'modal.mem.imageRetentionAlwaysBadge':
    'Sempre ativo (mesmo com a memória de dois níveis desligada)',
  'modal.mem.allWithCount': 'Todas ({count})',
  'modal.mem.metricOrigMsgs': 'Msgs orig.',
  'modal.mem.metricCompressedUpTo': 'Comprimido até',
  'modal.mem.msgNumber': 'Msg #{index}',
  'modal.mem.metricUncompressed': 'Não comprimidas',
  'modal.mem.metricLogbookBlocks': 'Blocos de registo',
  'modal.mem.dueOneHint':
    '1 bloco está pronto para comprimir ({msgs} msgs). Pelo menos as {window} mensagens mais recentes permanecem sempre na janela original.',
  'modal.mem.dueManyHint':
    '{blocks} blocos estão prontos para comprimir ({msgs} msgs). Pelo menos as {window} mensagens mais recentes permanecem sempre na janela original.',
  'modal.mem.normalModeHint':
    'Em funcionamento normal, entre {window} e {max} mensagens ficam diretamente na janela original; a partir de {threshold}, um bloco de {chunk} é comprimido automaticamente.',
  'modal.mem.bgModelBtn': 'Modelo de fundo: {model} (Raciocínio: Desligado)',
  'modal.mem.compressNeedMinTitle': 'São necessárias pelo menos {count} mensagens não comprimidas',
  'modal.mem.compressDueManyTitle':
    'Comprimir sequencialmente todos os {blocks} blocos pendentes de {chunk}',
  'modal.mem.compressOldestTitle':
    'Resumir agora as {count} mensagens não comprimidas mais antigas',
  'modal.mem.compressDueManyBtn': 'Comprimir todos os {blocks} blocos pendentes',
  'modal.mem.compressDueOneBtn': 'Comprimir bloco pendente ({chunk})',
  'modal.mem.compressEarlyBtn': 'Comprimir antecipadamente bloco de {chunk}',
  'modal.mem.styleSectionTitle': '1. Perfil de relação e estilo (styleAndFacts)',
  'modal.mem.wordCountTarget': '{count} palavras · meta máx. 150–200',
  'modal.mem.stylePlaceholderFull':
    'Ainda sem notas registadas. Também podes adicionar manualmente factos, tom preferido, nomes ou contexto aqui (ex.: «Utilizador trabalha em Linux Mint com RX 9070 XT»).',
  'modal.mem.logbookTitle': '2. Diário estenográfico ({count} blocos)',
  'modal.mem.logbookDeleteNote':
    'Eliminar remove apenas o bloco de resumo — as mensagens originais são preservadas.',
  'modal.mem.logbookEmpty':
    'Ainda não existem blocos comprimidos. Ao atingir {threshold} mensagens não comprimidas, o Matrixel resume automaticamente as {chunk} mais antigas em segundo plano.',
  'modal.mem.blockHeaderRange': '[Msg {from}–{to}]',
  'modal.mem.recompressTitle': 'Resumir novamente a partir das mensagens originais {from}–{to}',
  'modal.mem.recompressBtn': 'Resumir novamente',
  'modal.mem.deleteBlockTitle': 'Eliminar bloco (o ponteiro ajusta-se automaticamente)',
  'modal.mem.deleteBlockAria': 'Eliminar bloco Msg {from}–{to}',
  'modal.mem.includedSourceMsgs':
    'Mensagens originais incluídas ({count}: Msg #{from}–#{to})',
  'modal.mem.aiSpeaker': 'IA',
  'modal.mem.uncompressedSummary':
    'Atualmente não comprimidas na janela original: {count} mensagens (Msg #{from}–#{to})',

  // SettingsModal & App Dropdowns
  'modal.set.versionEdition': 'Matrixel v{version} • Edição Mundial',
  'modal.set.activeModelWithId': 'Modelo ativo ({model})',
  'modal.set.restoreSavedTempAria': 'Restaurar valor de temperatura guardado',
  'modal.set.restoreSavedCtxAria': 'Restaurar janela de contexto guardada',
  'modal.set.resetProfileBaseline': 'Repor base do perfil ({value})',
  'modal.set.discardChangesTitle':
    'Descartar todas as alterações e recarregar os valores guardados',
  'modal.set.envPlaceholderValue': 'sua-chave-api',
  'modal.set.savedLower': 'guardado',
  'modal.set.saveLocalModelDefaultTitle':
    'Guardar este modelo como IA padrão para novos chats',
  'modal.set.defaultAiShort': 'IA padrão',
  'modal.common.optional': 'opcional',
  'modal.preset.linuxOllama': 'Ollama no Linux',
  'modal.preset.lmStudio': 'LM Studio',
  'modal.preset.llamaCpp': 'Servidor llama.cpp',
  'modal.ctx.modelDefault': 'Padrão do modelo (Modelfile)',
  'modal.ctx.defaultModelfile': 'Padrão (Modelfile)',
  'modal.ctx.tokensCount': '{count} tokens',
  'modal.ctx.stdShort': 'Pad.',
  'modal.vision.groupLmStudio': 'LM Studio / llama.cpp',
  'modal.vision.lmStudioLocal': 'LM Studio / Local',
  'modal.supa.urlPlaceholder': 'https://seu-projeto.supabase.co',
  'modal.supa.anonKeyPlaceholder': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  'modal.app.logoAlt': 'Logótipo Matrixel',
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
    'Guardião de limite ativo: sincronização em pausa por aprox. {mins} min – o Matrixel continua em modo local.',
  'modal.app.googleSignInFailed':
    'Falha no início de sessão Google. Permita janelas pop-up e tente novamente.',
  'modal.app.noSourceMsgsInRange':
    'Nenhuma mensagem original encontrada no intervalo [{from}–{to}].',
  'modal.app.geminiLiveLoadFailed': 'Não foi possível carregar os modelos Gemini.',
  'modal.app.autoRouterStep': 'Encaminhador auto → {thinking}: {tier}',

  // Utility Model Notes
  'modal.utility.note31Lite': 'Recomendado · Ultraeconómico, Raciocínio desligado (MINIMAL)',
  'modal.utility.note25Lite':
    'Muito económico · thinkingBudget: 0 (com reserva Flash-Lite)',
  'modal.utility.note25Flash': 'Resumo preciso · thinkingBudget: 0',

  // Cloud Provider Summaries
  'prov.gemini.summary':
    'Integrado diretamente com 1M de contexto, pesquisa web, geração de imagens e ferramentas de memória.',
  'prov.openrouter.summary':
    'Uma única conta e chave para quase todos os modelos (Claude, ChatGPT, DeepSeek, Qwen) sem subscrições separadas.',
  'prov.anthropic.summary':
    'Escrita muito natural, programação sólida e análise fiável de PDFs e documentos.',
  'prov.openai.summary':
    'O clássico por trás do ChatGPT (GPT-5, GPT-4o, o4-mini) para o dia a dia, lógica e código.',
  'prov.mistral.summary':
    'Fornecedor europeu sediado em Paris (alinhado ao RGPD) com modelos rápidos de uso geral e código.',

  // Model Catalog Metadata
  'modal.model.paidKey': 'Chave paga',
  'modal.model.customTagline': 'Modelo personalizado via {provider}',

  // Model Roles
  'modelRole.allrounder': 'Polivalente',
  'modelRole.instant': 'Resposta imediata',
  'modelRole.codingAnalysis': 'Código e Análise',
  'modelRole.complexLogic': 'Lógica complexa',
  'modelRole.deepThinking': 'Raciocínio profundo',
  'modelRole.proPreview': 'Pré-visualização Pro',
  'modelRole.pro': 'Pro',
  'modelRole.fastStrong': 'Rápido e Forte',
  'modelRole.imageStudio': 'Estúdio de Imagem',
  'modelRole.image4kPro': 'Imagem 4K Pro',
  'modelRole.textCode': 'Texto e Código',
  'modelRole.flagship': 'Topo de gama',
  'modelRole.reasoning': 'Raciocínio',
  'modelRole.openWeight': 'Pesos abertos',
  'modelRole.proDepth': 'Pro e Profundidade',
  'modelRole.fast': 'Rápido',
  'modelRole.everyday': 'Dia a dia',
  'modelRole.classic': 'Clássico',
  'modelRole.logicCode': 'Lógica e Código',
  'modelRole.euFlagship': 'Topo de gama UE',
  'modelRole.euEveryday': 'Dia a dia (UE)',
  'modelRole.euCoding': 'Código (UE)',
  'modelRole.cloud': 'Nuvem',

  // Model Context Labels
  'modelCtx.1m': 'Contexto 1M',
  'modelCtx.400k': 'Contexto 400K',
  'modelCtx.256k': 'Contexto 256K',
  'modelCtx.200k': 'Contexto 200K',
  'modelCtx.128k': 'Contexto 128K',
  'modelCtx.200k_1m': '200K–1M',
  'modelCtx.1kImg': 'Imagem 1K',
  'modelCtx.1k4kImg': 'Imagem 1K–4K',
  'modelCtx.cloud': 'Nuvem',

  // Model Speed Labels
  'modelSpeed.fast': 'Rápido',
  'modelSpeed.veryFast': 'Muito rápido',
  'modelSpeed.balanced': 'Equilibrado',
  'modelSpeed.thorough': 'Minucioso',
  'modelSpeed.highQuality': 'Alta qualidade',
  'modelSpeed.flexible': 'Flexível',

  // Model Capabilities
  'modelCap.web': 'Web',
  'modelCap.pdfFiles': 'PDF e Ficheiros',
  'modelCap.imageTool': 'Ferramenta de Imagem',
  'modelCap.xhighThinking': 'Raciocínio XHigh',
  'modelCap.architecture': 'Arquitetura',
  'modelCap.reasoning': 'Raciocínio',
  'modelCap.thinking': 'Raciocínio',
  'modelCap.textToImage': 'Texto para Imagem',
  'modelCap.imageEdit': 'Edição de Imagem',
  'modelCap.output4k': 'Saída 4K',
  'modelCap.detailEdit': 'Edição de detalhe',
  'modelCap.naturalStyle': 'Estilo natural',
  'modelCap.coding': 'Programação',
  'modelCap.vision': 'Visão',
  'modelCap.logic': 'Lógica',
  'modelCap.code': 'Código',
  'modelCap.stepByStep': 'Passo a passo',
  'modelCap.math': 'Matemática',
  'modelCap.veryCheap': 'Muito económico',
  'modelCap.multilingual': 'Multilingue',
  'modelCap.cheap': 'Económico',
  'modelCap.textStyle': 'Texto e Estilo',
  'modelCap.pdfVision': 'PDF e Visão',
  'modelCap.deepThinking': 'Raciocínio profundo',
  'modelCap.shortAnswers': 'Respostas curtas',
  'modelCap.everyday': 'Dia a dia',
  'modelCap.economical': 'Poupado',
  'modelCap.temperature': 'Temperatura',
  'modelCap.debugging': 'Depuração',
  'modelCap.gdprFriendly': 'Alinhado ao RGPD',
  'modelCap.programming': 'Programação',
  'modelCap.refactoring': 'Refatoração',

  // Curated Model Taglines
  'modelTag.gemini-4-hydrogen':
    'O melhor equilíbrio diário para conversas, documentos, pesquisa web e imagens automáticas',
  'modelTag.gemini-3.1-flash-lite':
    'Espera mínima para perguntas rápidas, rascunhos e resumos imediatos',
  'modelTag.gemini-4-argon':
    'Preciso em código, matemática, questões técnicas e avaliações estruturadas',
  'modelTag.gemini-4-neon':
    'Criado para pesquisas exigentes, síntese de grandes documentos e código complexo',
  'modelTag.gemini-4-carbon':
    'Máxima profundidade de raciocínio para arquitetura de sistemas, depuração complexa e demonstrações',
  'modelTag.gemini-3.1-pro-preview':
    'Modelo recente Gemini 3.1 Pro Preview para análise complexa, código e documentos',
  'modelTag.gemini-2.5-pro':
    'Modelo Pro comprovado com raciocínio para análises profundas, matemática e programação',
  'modelTag.gemini-2.5-flash':
    'Modelo diário rápido e comprovado com orçamento de raciocínio opcional',
  'modelTag.gemini-3.1-flash-lite-image':
    'Gera e edita imagens diretamente a partir da tua instrução em segundos',
  'modelTag.gemini-nano-banana-2.1':
    'Geração de imagens de topo rica em detalhes e retoque fotográfico até 4K',
  'modelTag.openrouter:anthropic/claude-sonnet-4.5':
    'Usa o Claude diretamente com a tua chave OpenRouter sem conta Anthropic separada',
  'modelTag.openrouter:openai/gpt-5':
    'Utiliza o modelo de topo da OpenAI de forma flexível através de saldo OpenRouter',
  'modelTag.openrouter:deepseek/deepseek-r1':
    'Forte modelo de raciocínio para lógica exigente e código a preços de token muito baixos',
  'modelTag.openrouter:qwen/qwen3-235b-a22b':
    'Grande modelo na nuvem de pesos abertos com excelente relação qualidade-preço',
  'modelTag.anthropic:claude-sonnet-5-5':
    'Ideal para textos claros, código limpo e trabalho rigoroso com documentos',
  'modelTag.anthropic:claude-opus-5-5':
    'O modelo mais forte da Anthropic para grandes bases de código, contratos e tarefas complexas',
  'modelTag.anthropic:claude-haiku-5-5':
    'Modelo Claude ágil para perguntas rápidas do dia a dia, traduções e rascunhos',
  'modelTag.openai:gpt-5':
    'O atual topo de gama da OpenAI para tarefas exigentes, código e planeamento',
  'modelTag.openai:gpt-5-mini':
    'Modelo diário equilibrado do ChatGPT com baixa latência e baixo custo',
  'modelTag.openai:gpt-4o':
    'Modelo polivalente comprovado com controlo fino de temperatura e visão',
  'modelTag.openai:o4-mini':
    'Especialista em matemática, código complexo e raciocínio passo a passo',
  'modelTag.mistral:mistral-large-latest':
    'Potente modelo europeu desenvolvido em França para textos exigentes e análise',
  'modelTag.mistral:mistral-small-latest':
    'Modelo europeu rápido para resumos do dia a dia e e-mails',
  'modelTag.mistral:codestral-latest':
    'Treinado especificamente para programação, scripts e revisões de código',
};
