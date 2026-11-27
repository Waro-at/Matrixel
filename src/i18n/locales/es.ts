export const es: Record<string, string> = {
  // Default System Prompt (auto-switched on language change when unmodified)
  'sys.defaultPrompt':
    'Eres Matrixel, un asistente de IA preciso y servicial. Responde de forma clara, estructurada y en español, a menos que el usuario utilice otro idioma.',

  // Color Palettes
  'pal.ocean.name': 'Océano',
  'pal.ocean.subtitle': 'Azul y Cian',
  'pal.aurora.name': 'Aurora',
  'pal.aurora.subtitle': 'Esmeralda y Turquesa',
  'pal.sunset.name': 'Atardecer',
  'pal.sunset.subtitle': 'Coral y Ámbar',
  'pal.berry.name': 'Baya',
  'pal.berry.subtitle': 'Magenta e Índigo',
  'pal.citrus.name': 'Lima',
  'pal.citrus.subtitle': 'Bosque y Oro',

  // ConfirmDialog
  'modal.confirm.typePrefix': 'Para confirmar, escribe ',
  'modal.confirm.typeSuffix': ':',

  // MemoryInspectorModal
  'modal.mem.defaultForNextChat': 'Plantilla predeterminada para el próximo chat nuevo',
  'modal.mem.closeAria': 'Cerrar inspector de memoria',
  'modal.mem.compressingBg':
    'Comprimiendo memoria en segundo plano ({model}, Pensamiento: Desactivado)…',
  'modal.mem.twoLevelActive': 'Memoria de dos niveles activa',
  'modal.mem.savedPerChat': 'Guardado por chat',
  'modal.mem.templateNextChat': 'Plantilla para el próximo chat',
  'modal.mem.twoLevelDesc':
    'Tu chat original completo permanece 100 % visible y sin cambios. Estos parámetros (ventana, tamaño de bloque, estilo y registro) se aplican específicamente a este chat, para que puedas ajustarlos según el modelo, el tamaño de contexto y el coste de tokens.',
  'modal.mem.on': 'Act.',
  'modal.mem.off': 'Des.',
  'modal.mem.toggleAria': 'Alternar memoria de dos niveles',
  'modal.mem.slidingWindowLabel': 'Tamaño de ventana deslizante (N mensajes originales)',
  'modal.mem.chunkSizeLabel': 'Tamaño de bloque (compresión por lotes)',
  'modal.mem.retentionDescAll':
    'Todos los mensajes en la ventana (las imágenes permanecen en el contexto API tanto tiempo como el texto)',
  'modal.mem.retentionDescOne':
    'Solo 1 mensaje (análisis directo – ahorra ~90 % de tokens de imagen; la imagen se descarta tras la respuesta)',
  'modal.mem.retentionDescShort':
    '{count} mensajes (ideal para preguntas breves de seguimiento sobre la misma imagen)',
  'modal.mem.retentionDescLong':
    '{count} mensajes (memoria visual más prolongada, mayor consumo de tokens)',
  'modal.mem.imageRetentionLabel': 'Incluir imágenes en la memoria a corto plazo:',
  'modal.mem.imageRetentionAlwaysBadge':
    'Siempre activo (incluso cuando la memoria de dos niveles está desactivada)',
  'modal.mem.allWithCount': 'Todos ({count})',
  'modal.mem.metricOrigMsgs': 'Msgs orig.',
  'modal.mem.metricCompressedUpTo': 'Comprimido hasta',
  'modal.mem.msgNumber': 'Msg #{index}',
  'modal.mem.metricUncompressed': 'Sin comprimir',
  'modal.mem.metricLogbookBlocks': 'Bloques de registro',
  'modal.mem.dueOneHint':
    '1 bloque está listo para comprimir ({msgs} msgs). Al menos {window} mensajes más recientes permanecen siempre en la ventana original.',
  'modal.mem.dueManyHint':
    '{blocks} bloques están listos para comprimir ({msgs} msgs). Al menos {window} mensajes más recientes permanecen siempre en la ventana original.',
  'modal.mem.normalModeHint':
    'En modo normal, entre {window} y {max} mensajes permanecen directamente en la ventana original; a partir de {threshold}, se comprime automáticamente un bloque de {chunk}.',
  'modal.mem.bgModelBtn': 'Modelo en segundo plano: {model} (Pensamiento: Desactivado)',
  'modal.mem.compressNeedMinTitle': 'Se requieren al menos {count} mensajes sin comprimir',
  'modal.mem.compressDueManyTitle':
    'Comprimir secuencialmente los {blocks} bloques pendientes de {chunk}',
  'modal.mem.compressOldestTitle':
    'Resumir ahora los {count} mensajes sin comprimir más antiguos',
  'modal.mem.compressDueManyBtn': 'Comprimir los {blocks} bloques pendientes',
  'modal.mem.compressDueOneBtn': 'Comprimir bloque pendiente de {chunk}',
  'modal.mem.compressEarlyBtn': 'Comprimir anticipadamente el bloque de {chunk}',
  'modal.mem.styleSectionTitle': '1. Perfil de relación y estilo (styleAndFacts)',
  'modal.mem.wordCountTarget': '{count} palabras · objetivo máx. 150–200',
  'modal.mem.stylePlaceholderFull':
    'Aún no hay notas registradas. También puedes añadir manualmente datos, tono preferido, nombres o contexto aquí (p. ej., «El usuario trabaja en Linux Mint con RX 9070 XT»).',
  'modal.mem.logbookTitle': '2. Registro taquigráfico ({count} bloques)',
  'modal.mem.logbookDeleteNote':
    'Al eliminar solo se borra el bloque resumido — los mensajes originales se conservan.',
  'modal.mem.logbookEmpty':
    'Aún no hay bloques comprimidos. Al alcanzar {threshold} mensajes sin comprimir, Matrixel resume automáticamente los {chunk} más antiguos en segundo plano.',
  'modal.mem.blockHeaderRange': '[Msg {from}–{to}]',
  'modal.mem.recompressTitle': 'Volver a resumir desde los mensajes originales {from}–{to}',
  'modal.mem.recompressBtn': 'Volver a resumir',
  'modal.mem.deleteBlockTitle': 'Eliminar bloque (el puntero se ajusta automáticamente)',
  'modal.mem.deleteBlockAria': 'Eliminar bloque Msg {from}–{to}',
  'modal.mem.includedSourceMsgs':
    'Mensajes originales incluidos ({count}: Msg #{from}–#{to})',
  'modal.mem.aiSpeaker': 'IA',
  'modal.mem.uncompressedSummary':
    'Actualmente sin comprimir en la ventana original: {count} mensajes (Msg #{from}–#{to})',

  // SettingsModal & App Dropdowns
  'modal.set.versionEdition': 'Matrixel v{version} • Edición Mundial',
  'modal.set.activeModelWithId': 'Modelo activo ({model})',
  'modal.set.restoreSavedTempAria': 'Restaurar valor de temperatura guardado',
  'modal.set.restoreSavedCtxAria': 'Restaurar ventana de contexto guardada',
  'modal.set.resetProfileBaseline': 'Restablecer a base del perfil ({value})',
  'modal.set.discardChangesTitle':
    'Descartar todos los cambios y recargar los valores guardados',
  'modal.set.envPlaceholderValue': 'tu-clave-api',
  'modal.set.savedLower': 'guardado',
  'modal.set.saveLocalModelDefaultTitle':
    'Guardar este modelo como IA predeterminada para nuevos chats',
  'modal.set.defaultAiShort': 'IA predet.',
  'modal.common.optional': 'opcional',
  'modal.preset.linuxOllama': 'Ollama en Linux',
  'modal.preset.lmStudio': 'LM Studio',
  'modal.preset.llamaCpp': 'Servidor llama.cpp',
  'modal.ctx.modelDefault': 'Estándar del modelo (Modelfile)',
  'modal.ctx.defaultModelfile': 'Estándar (Modelfile)',
  'modal.ctx.tokensCount': '{count} tokens',
  'modal.ctx.stdShort': 'Est.',
  'modal.vision.groupLmStudio': 'LM Studio / llama.cpp',
  'modal.vision.lmStudioLocal': 'LM Studio / Local',
  'modal.supa.urlPlaceholder': 'https://tu-proyecto.supabase.co',
  'modal.supa.anonKeyPlaceholder': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  'modal.app.logoAlt': 'Logotipo de Matrixel',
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
    'Guardián de límite activo: sincronización en pausa durante aprox. {mins} min – Matrixel continúa en modo local.',
  'modal.app.googleSignInFailed':
    'Error al iniciar sesión con Google. Permite las ventanas emergentes e inténtalo de nuevo.',
  'modal.app.noSourceMsgsInRange':
    'No se encontraron mensajes originales en el rango [{from}–{to}].',
  'modal.app.geminiLiveLoadFailed': 'No se pudieron cargar los modelos de Gemini.',
  'modal.app.autoRouterStep': 'Enrutador auto → {thinking}: {tier}',

  // Utility Model Notes
  'modal.utility.note31Lite': 'Recomendado · Ultraeconómico, Pensamiento desactivado (MINIMAL)',
  'modal.utility.note25Lite':
    'Muy económico · thinkingBudget: 0 (con respaldo Flash-Lite)',
  'modal.utility.note25Flash': 'Resumen preciso · thinkingBudget: 0',

  // Cloud Provider Summaries
  'prov.gemini.summary':
    'Integrado directamente con 1M de contexto, búsqueda web, generación de imágenes y herramientas de memoria.',
  'prov.openrouter.summary':
    'Una sola cuenta y una sola clave para casi todos los modelos (Claude, ChatGPT, DeepSeek, Qwen) sin suscripciones separadas.',
  'prov.anthropic.summary':
    'Redacción muy natural, excelente programación y análisis fiable de PDF y documentos.',
  'prov.openai.summary':
    'El clásico detrás de ChatGPT (GPT-5, GPT-4o, o4-mini) para el día a día, lógica y código.',
  'prov.mistral.summary':
    'Proveedor europeo desde París (afín al RGPD) con modelos rápidos para uso general y código.',

  // Model Catalog Metadata
  'modal.model.paidKey': 'Clave de pago',
  'modal.model.customTagline': 'Modelo personalizado mediante {provider}',

  // Model Roles
  'modelRole.allrounder': 'Todoterreno',
  'modelRole.instant': 'Respuesta rápida',
  'modelRole.codingAnalysis': 'Código y Análisis',
  'modelRole.complexLogic': 'Lógica compleja',
  'modelRole.deepThinking': 'Pensamiento profundo',
  'modelRole.proPreview': 'Vista previa Pro',
  'modelRole.pro': 'Pro',
  'modelRole.fastStrong': 'Rápido y Potente',
  'modelRole.imageStudio': 'Estudio de Imagen',
  'modelRole.image4kPro': 'Imagen 4K Pro',
  'modelRole.textCode': 'Texto y Código',
  'modelRole.flagship': 'Buque insignia',
  'modelRole.reasoning': 'Razonamiento',
  'modelRole.openWeight': 'Pesos abiertos',
  'modelRole.proDepth': 'Pro y Profundidad',
  'modelRole.fast': 'Rápido',
  'modelRole.everyday': 'Uso diario',
  'modelRole.classic': 'Clásico',
  'modelRole.logicCode': 'Lógica y Código',
  'modelRole.euFlagship': 'Insignia UE',
  'modelRole.euEveryday': 'Diario (UE)',
  'modelRole.euCoding': 'Código (UE)',
  'modelRole.cloud': 'Nube',

  // Model Context Labels
  'modelCtx.1m': '1M contexto',
  'modelCtx.400k': '400K contexto',
  'modelCtx.256k': '256K contexto',
  'modelCtx.200k': '200K contexto',
  'modelCtx.128k': '128K contexto',
  'modelCtx.200k_1m': '200K–1M',
  'modelCtx.1kImg': 'Imagen 1K',
  'modelCtx.1k4kImg': 'Imagen 1K–4K',
  'modelCtx.cloud': 'Nube',

  // Model Speed Labels
  'modelSpeed.fast': 'Rápido',
  'modelSpeed.veryFast': 'Muy rápido',
  'modelSpeed.balanced': 'Equilibrado',
  'modelSpeed.thorough': 'Exhaustivo',
  'modelSpeed.highQuality': 'Alta calidad',
  'modelSpeed.flexible': 'Flexible',

  // Model Capabilities
  'modelCap.web': 'Web',
  'modelCap.pdfFiles': 'PDF y Archivos',
  'modelCap.imageTool': 'Herramienta Imagen',
  'modelCap.xhighThinking': 'Pensamiento XHigh',
  'modelCap.architecture': 'Arquitectura',
  'modelCap.reasoning': 'Razonamiento',
  'modelCap.thinking': 'Pensamiento',
  'modelCap.textToImage': 'Texto a Imagen',
  'modelCap.imageEdit': 'Edición de Imagen',
  'modelCap.output4k': 'Salida 4K',
  'modelCap.detailEdit': 'Edición detallada',
  'modelCap.naturalStyle': 'Estilo natural',
  'modelCap.coding': 'Programación',
  'modelCap.vision': 'Visión',
  'modelCap.logic': 'Lógica',
  'modelCap.code': 'Código',
  'modelCap.stepByStep': 'Paso a paso',
  'modelCap.math': 'Matemáticas',
  'modelCap.veryCheap': 'Muy económico',
  'modelCap.multilingual': 'Multilingüe',
  'modelCap.cheap': 'Económico',
  'modelCap.textStyle': 'Texto y Estilo',
  'modelCap.pdfVision': 'PDF y Visión',
  'modelCap.deepThinking': 'Pensamiento profundo',
  'modelCap.shortAnswers': 'Respuestas breves',
  'modelCap.everyday': 'Uso diario',
  'modelCap.economical': 'Ahorrador',
  'modelCap.temperature': 'Temperatura',
  'modelCap.debugging': 'Depuración',
  'modelCap.gdprFriendly': 'Afín al RGPD',
  'modelCap.programming': 'Programación',
  'modelCap.refactoring': 'Refactorización',

  // Curated Model Taglines
  'modelTag.gemini-4-hydrogen':
    'El mejor equilibrio diario para conversaciones, documentos, búsqueda web e imágenes automáticas',
  'modelTag.gemini-3.1-flash-lite':
    'Mínima espera para preguntas rápidas, borradores y resúmenes al instante',
  'modelTag.gemini-4-argon':
    'Preciso en código, matemáticas, consultas técnicas y análisis estructurados',
  'modelTag.gemini-4-neon':
    'Diseñado para investigaciones exigentes, síntesis de documentos extensos y código complejo',
  'modelTag.gemini-4-carbon':
    'Máxima profundidad de razonamiento para arquitectura de sistemas, depuración difícil y demostraciones',
  'modelTag.gemini-3.1-pro-preview':
    'Modelo reciente Gemini 3.1 Pro Preview para análisis complejos, código y documentos',
  'modelTag.gemini-2.5-pro':
    'Modelo Pro consolidado con pensamiento para análisis profundos, matemáticas y programación',
  'modelTag.gemini-2.5-flash':
    'Modelo diario rápido y consolidado con presupuesto de pensamiento opcional',
  'modelTag.gemini-3.1-flash-lite-image':
    'Genera y edita imágenes directamente desde tu instrucción en segundos',
  'modelTag.gemini-nano-banana-2.1':
    'Generación de imágenes de alta gama con gran detalle y retoque fotográfico hasta 4K',
  'modelTag.openrouter:anthropic/claude-sonnet-4.5':
    'Usa Claude directamente con tu clave de OpenRouter sin una cuenta separada de Anthropic',
  'modelTag.openrouter:openai/gpt-5':
    'Utiliza el modelo insignia de OpenAI de forma flexible con saldo de OpenRouter',
  'modelTag.openrouter:deepseek/deepseek-r1':
    'Potente modelo de razonamiento para lógica compleja y código a precios de token muy bajos',
  'modelTag.openrouter:qwen/qwen3-235b-a22b':
    'Gran modelo en la nube de pesos abiertos con excelente relación calidad-precio',
  'modelTag.anthropic:claude-sonnet-5-5':
    'Ideal para textos claros, código limpio y trabajo minucioso con documentos',
  'modelTag.anthropic:claude-opus-5-5':
    'El modelo más potente de Anthropic para grandes bases de código, contratos y tareas complejas',
  'modelTag.anthropic:claude-haiku-5-5':
    'Modelo ágil de Claude para consultas cotidianas rápidas, traducciones y borradores',
  'modelTag.openai:gpt-5':
    'El buque insignia actual de OpenAI para tareas exigentes, código y planificación',
  'modelTag.openai:gpt-5-mini':
    'Modelo diario equilibrado de ChatGPT con baja latencia y bajo coste',
  'modelTag.openai:gpt-4o':
    'Modelo todoterreno consolidado con control fino de temperatura y comprensión visual',
  'modelTag.openai:o4-mini':
    'Especialista en matemáticas, código complejo y razonamiento paso a paso',
  'modelTag.mistral:mistral-large-latest':
    'Potente modelo europeo creado en Francia para textos exigentes y análisis',
  'modelTag.mistral:mistral-small-latest':
    'Modelo europeo rápido para resúmenes cotidianos y correos electrónicos',
  'modelTag.mistral:codestral-latest':
    'Entrenado específicamente para programación, scripts y revisiones de código',
};
