export const tr: Record<string, string> = {
  // Default System Prompt (auto-switched on language change when unmodified)
  'sys.defaultPrompt':
    'Sen Matrixel’sin; özenli ve yardımsever bir yapay zekâ asistanısın. Kullanıcı başka bir dil kullanmadığı sürece net, düzenli ve Türkçe yanıt ver.',

  // Color Palettes
  'pal.ocean.name': 'Okyanus',
  'pal.ocean.subtitle': 'Mavi ve Camgöbeği',
  'pal.aurora.name': 'Kuzey Işığı',
  'pal.aurora.subtitle': 'Zümrüt ve Turkuaz',
  'pal.sunset.name': 'Gün Batımı',
  'pal.sunset.subtitle': 'Mercan ve Kehribar',
  'pal.berry.name': 'Böğürtlen',
  'pal.berry.subtitle': 'Macenta ve İndigo',
  'pal.citrus.name': 'Misket Limonu',
  'pal.citrus.subtitle': 'Orman Yeşili ve Altın',

  // ConfirmDialog
  'modal.confirm.typePrefix': 'Onaylamak için lütfen ',
  'modal.confirm.typeSuffix': ' yazın:',

  // MemoryInspectorModal
  'modal.mem.defaultForNextChat': 'Sonraki yeni sohbet için varsayılan şablon',
  'modal.mem.closeAria': 'Bellek Denetçisini kapat',
  'modal.mem.compressingBg':
    'Bellek arka planda sıkıştırılıyor ({model}, Düşünme: Kapalı)…',
  'modal.mem.twoLevelActive': 'İki katmanlı bellek aktif',
  'modal.mem.savedPerChat': 'Sohbete özel kayıtlı',
  'modal.mem.templateNextChat': 'Sonraki sohbet şablonu',
  'modal.mem.twoLevelDesc':
    'Orijinal sohbetinizin tamamı %100 görünür ve değişmeden kalır. Bu ayarlar (pencere, blok boyutu, üslup ve günlük) yalnızca bu sohbete uygulanır; böylece modele, bağlam boyutuna ve token maliyetine göre uyarlayabilirsiniz.',
  'modal.mem.on': 'Açık',
  'modal.mem.off': 'Kapalı',
  'modal.mem.toggleAria': 'İki katmanlı belleği aç/kapat',
  'modal.mem.slidingWindowLabel': 'Kayan pencere boyutu (N orijinal mesaj)',
  'modal.mem.chunkSizeLabel': 'Blok boyutu (gruplu sıkıştırma)',
  'modal.mem.retentionDescAll':
    'Penceredeki tüm mesajlar (görseller API bağlamında metin kadar uzun kalır)',
  'modal.mem.retentionDescOne':
    'Yalnızca 1 mesaj (doğrudan analiz – ~%90 görsel token tasarrufu, görsel yanıttan hemen sonra bırakılır)',
  'modal.mem.retentionDescShort':
    '{count} mesaj (aynı görselle ilgili kısa takip soruları için ideal)',
  'modal.mem.retentionDescLong':
    '{count} mesaj (daha uzun görsel bellek, daha yüksek token kullanımı)',
  'modal.mem.imageRetentionLabel': 'Kısa süreli belleğe görselleri dahil et:',
  'modal.mem.imageRetentionAlwaysBadge':
    'Her zaman geçerli (iki katmanlı bellek kapalıyken bile)',
  'modal.mem.allWithCount': 'Tümü ({count})',
  'modal.mem.metricOrigMsgs': 'Orijinal msj',
  'modal.mem.metricCompressedUpTo': 'Sıkıştırma sınırı',
  'modal.mem.msgNumber': 'Msj #{index}',
  'modal.mem.metricUncompressed': 'Sıkıştırılmamış',
  'modal.mem.metricLogbookBlocks': 'Günlük blokları',
  'modal.mem.dueOneHint':
    '1 blok sıkıştırmaya hazır ({msgs} msj). En yeni en az {window} mesaj her zaman orijinal pencerede kalır.',
  'modal.mem.dueManyHint':
    '{blocks} blok sıkıştırmaya hazır ({msgs} msj). En yeni en az {window} mesaj her zaman orijinal pencerede kalır.',
  'modal.mem.normalModeHint':
    'Normal çalışmada orijinal pencerede {window} ile {max} mesaj doğrudan kalır; {threshold} mesaja ulaşıldığında {chunk} mesajlık bir blok otomatik sıkıştırılır.',
  'modal.mem.bgModelBtn': 'Arka plan modeli: {model} (Düşünme: Kapalı)',
  'modal.mem.compressNeedMinTitle': 'En az {count} sıkıştırılmamış mesaj gerekiyor',
  'modal.mem.compressDueManyTitle':
    'Bekleyen tüm {blocks} adet {chunk} mesajlık bloğu sırayla sıkıştır',
  'modal.mem.compressOldestTitle':
    'En eski {count} sıkıştırılmamış mesajı şimdi özetle',
  'modal.mem.compressDueManyBtn': 'Bekleyen {blocks} bloğun tümünü sıkıştır',
  'modal.mem.compressDueOneBtn': 'Bekleyen {chunk} mesajlık bloğu sıkıştır',
  'modal.mem.compressEarlyBtn': 'En eski {chunk} mesajlık bloğu erken sıkıştır',
  'modal.mem.styleSectionTitle': '1. İlişki ve Üslup Profili (styleAndFacts)',
  'modal.mem.wordCountTarget': '{count} kelime · hedef maks. 150–200',
  'modal.mem.stylePlaceholderFull':
    'Henüz madde kaydedilmedi. Buraya elle bilgiler, tercih edilen üslup, isimler veya bağlam da ekleyebilirsiniz (ör. “Kullanıcı RX 9070 XT ile Linux Mint üzerinde çalışıyor”).',
  'modal.mem.logbookTitle': '2. Stenografi Günlüğü ({count} blok)',
  'modal.mem.logbookDeleteNote':
    'Silme işlemi yalnızca özet bloğunu kaldırır — orijinal mesajlar korunur.',
  'modal.mem.logbookEmpty':
    'Henüz sıkıştırılmış blok yok. {threshold} sıkıştırılmamış mesaja ulaşıldığında Matrixel en eski {chunk} mesajı arka planda otomatik olarak özetler.',
  'modal.mem.blockHeaderRange': '[Msj {from}–{to}]',
  'modal.mem.recompressTitle': '{from}–{to} orijinal mesajlarından yeniden özetle',
  'modal.mem.recompressBtn': 'Yeniden özetle',
  'modal.mem.deleteBlockTitle': 'Bloğu sil (işaretçi otomatik olarak ayarlanır)',
  'modal.mem.deleteBlockAria': 'Msj {from}–{to} bloğunu sil',
  'modal.mem.includedSourceMsgs':
    'Dahil edilen orijinal mesajlar ({count}: Msj #{from}–#{to})',
  'modal.mem.aiSpeaker': 'YZ',
  'modal.mem.uncompressedSummary':
    'Şu anda orijinal pencerede sıkıştırılmamış: {count} mesaj (Msj #{from}–#{to})',

  // SettingsModal & App Dropdowns
  'modal.set.versionEdition': 'Matrixel v{version} • Dünya Sürümü',
  'modal.set.activeModelWithId': 'Aktif model ({model})',
  'modal.set.restoreSavedTempAria': 'Kaydedilen sıcaklık değerini geri yükle',
  'modal.set.restoreSavedCtxAria': 'Kaydedilen bağlam penceresini geri yükle',
  'modal.set.resetProfileBaseline': 'Profil temeline sıfırla ({value})',
  'modal.set.discardChangesTitle':
    'Tüm değişiklikleri iptal et ve kaydedilen değerleri yükle',
  'modal.set.envPlaceholderValue': 'api-anahtariniz',
  'modal.set.savedLower': 'kaydedildi',
  'modal.set.saveLocalModelDefaultTitle':
    'Bu modeli yeni sohbetler için varsayılan YZ olarak kaydet',
  'modal.set.defaultAiShort': 'Varsayılan YZ',
  'modal.common.optional': 'isteğe bağlı',
  'modal.preset.linuxOllama': 'Linux Ollama',
  'modal.preset.lmStudio': 'LM Studio',
  'modal.preset.llamaCpp': 'llama.cpp Sunucusu',
  'modal.ctx.modelDefault': 'Model varsayılanı (Modelfile)',
  'modal.ctx.defaultModelfile': 'Varsayılan (Modelfile)',
  'modal.ctx.tokensCount': '{count} token',
  'modal.ctx.stdShort': 'Vrs.',
  'modal.vision.groupLmStudio': 'LM Studio / llama.cpp',
  'modal.vision.lmStudioLocal': 'LM Studio / Yerel',
  'modal.supa.urlPlaceholder': 'https://projeniz.supabase.co',
  'modal.supa.anonKeyPlaceholder': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  'modal.app.logoAlt': 'Matrixel Logosu',
  'modal.app.brandName': 'Matrixel',
  'modal.app.e2eeBadgeShort': 'E2EE',
  'modal.app.manualGeminiPlaceholder': 'gemini-2.5-pro',
  'modal.app.chatThinkingOverride': 'Sohbet: {mode}',
  'modal.app.chatTempOverride': 'Sohbet T {temp}',
  'modal.app.chatPrefix': 'Sohbet',
  'modal.engine.ollamaShort': 'Ollama',
  'modal.engine.lmStudioShort': 'LM Studio',
  'modal.provider.geminiShort': 'Gemini',
  'modal.app.quotaGuardPaused':
    'Kota Koruması aktif: Senkronizasyon yakl. {mins} dk duraklatıldı – Matrixel yerel modda çalışmaya devam ediyor.',
  'modal.app.googleSignInFailed':
    'Google girişi başarısız oldu. Lütfen açılır pencerelere izin verip tekrar deneyin.',
  'modal.app.noSourceMsgsInRange':
    '[{from}–{to}] aralığında orijinal mesaj bulunamadı.',
  'modal.app.geminiLiveLoadFailed': 'Gemini modelleri yüklenemedi.',
  'modal.app.autoRouterStep': 'Otomatik Yönlendirici → {thinking}: {tier}',

  // Utility Model Notes
  'modal.utility.note31Lite': 'Önerilen · Ultra ekonomik, Düşünme kapalı (MINIMAL)',
  'modal.utility.note25Lite':
    'Çok ekonomik · thinkingBudget: 0 (Flash-Lite yedekli)',
  'modal.utility.note25Flash': 'Hassas özetleme · thinkingBudget: 0',

  // Cloud Provider Summaries
  'prov.gemini.summary':
    '1M bağlam, canlı web araması, görsel üretimi ve bellek araçlarıyla doğrudan entegre.',
  'prov.openrouter.summary':
    'Ayrı abonelikler olmadan neredeyse tüm modeller (Claude, ChatGPT, DeepSeek, Qwen) için tek hesap ve tek anahtar.',
  'prov.anthropic.summary':
    'Çok doğal metinler, güçlü kodlama ve güvenilir PDF/belge analizi.',
  'prov.openai.summary':
    'Günlük işler, mantık ve kod için ChatGPT’nin arkasındaki klasik seri (GPT-5, GPT-4o, o4-mini).',
  'prov.mistral.summary':
    'Paris merkezli Avrupalı sağlayıcı (GDPR uyumlu); hızlı genel ve kodlama modelleri sunar.',

  // Model Catalog Metadata
  'modal.model.paidKey': 'Ücretli Anahtar',
  'modal.model.customTagline': '{provider} üzerinden özel model',

  // Model Roles
  'modelRole.allrounder': 'Çok yönlü',
  'modelRole.instant': 'Anında yanıt',
  'modelRole.codingAnalysis': 'Kodlama ve Analiz',
  'modelRole.complexLogic': 'Karmaşık mantık',
  'modelRole.deepThinking': 'Derin düşünme',
  'modelRole.proPreview': 'Pro Önizleme',
  'modelRole.pro': 'Pro',
  'modelRole.fastStrong': 'Hızlı ve Güçlü',
  'modelRole.imageStudio': 'Görsel Stüdyosu',
  'modelRole.image4kPro': '4K Görsel Pro',
  'modelRole.textCode': 'Metin ve Kod',
  'modelRole.flagship': 'Amiral gemisi',
  'modelRole.reasoning': 'Muhakeme',
  'modelRole.openWeight': 'Açık ağırlıklı',
  'modelRole.proDepth': 'Pro ve Derinlik',
  'modelRole.fast': 'Hızlı',
  'modelRole.everyday': 'Günlük',
  'modelRole.classic': 'Klasik',
  'modelRole.logicCode': 'Mantık ve Kod',
  'modelRole.euFlagship': 'AB Amiral Gemisi',
  'modelRole.euEveryday': 'Günlük (AB)',
  'modelRole.euCoding': 'Kodlama (AB)',
  'modelRole.cloud': 'Bulut',

  // Model Context Labels
  'modelCtx.1m': '1M bağlam',
  'modelCtx.400k': '400K bağlam',
  'modelCtx.256k': '256K bağlam',
  'modelCtx.200k': '200K bağlam',
  'modelCtx.128k': '128K bağlam',
  'modelCtx.200k_1m': '200K–1M',
  'modelCtx.1kImg': '1K görsel',
  'modelCtx.1k4kImg': '1K–4K görsel',
  'modelCtx.cloud': 'Bulut',

  // Model Speed Labels
  'modelSpeed.fast': 'Hızlı',
  'modelSpeed.veryFast': 'Çok hızlı',
  'modelSpeed.balanced': 'Dengeli',
  'modelSpeed.thorough': 'Kapsamlı',
  'modelSpeed.highQuality': 'Yüksek kalite',
  'modelSpeed.flexible': 'Esnek',

  // Model Capabilities
  'modelCap.web': 'Web',
  'modelCap.pdfFiles': 'PDF ve Dosyalar',
  'modelCap.imageTool': 'Görsel Aracı',
  'modelCap.xhighThinking': 'XHigh Düşünme',
  'modelCap.architecture': 'Mimari',
  'modelCap.reasoning': 'Muhakeme',
  'modelCap.thinking': 'Düşünme',
  'modelCap.textToImage': 'Metinden Görsele',
  'modelCap.imageEdit': 'Görsel Düzenleme',
  'modelCap.output4k': '4K Çıktı',
  'modelCap.detailEdit': 'Detay Düzenleme',
  'modelCap.naturalStyle': 'Doğal üslup',
  'modelCap.coding': 'Kodlama',
  'modelCap.vision': 'Görüş',
  'modelCap.logic': 'Mantık',
  'modelCap.code': 'Kod',
  'modelCap.stepByStep': 'Adım adım',
  'modelCap.math': 'Matematik',
  'modelCap.veryCheap': 'Çok hesaplı',
  'modelCap.multilingual': 'Çok dilli',
  'modelCap.cheap': 'Hesaplı',
  'modelCap.textStyle': 'Metin ve Üslup',
  'modelCap.pdfVision': 'PDF ve Görüş',
  'modelCap.deepThinking': 'Derin düşünme',
  'modelCap.shortAnswers': 'Kısa yanıtlar',
  'modelCap.everyday': 'Günlük',
  'modelCap.economical': 'Tasarruflu',
  'modelCap.temperature': 'Sıcaklık',
  'modelCap.debugging': 'Hata ayıklama',
  'modelCap.gdprFriendly': 'GDPR uyumlu',
  'modelCap.programming': 'Programlama',
  'modelCap.refactoring': 'Yeniden düzenleme',

  // Curated Model Taglines
  'modelTag.gemini-4-hydrogen':
    'Sohbetler, belgeler, web araması ve otomatik görseller için en iyi günlük denge',
  'modelTag.gemini-3.1-flash-lite':
    'Kısa sorular, taslaklar ve hızlı özetler için minimum bekleme süresi',
  'modelTag.gemini-4-argon':
    'Kod, matematik, teknik sorular ve yapılandırılmış değerlendirmelerde yüksek doğruluk',
  'modelTag.gemini-4-neon':
    'Kapsamlı araştırmalar, büyük belge sentezleri ve zorlu kodlar için tasarlandı',
  'modelTag.gemini-4-carbon':
    'Sistem mimarisi, zorlu hata ayıklama ve kanıtlar için maksimum düşünme derinliği',
  'modelTag.gemini-3.1-pro-preview':
    'Karmaşık analiz, kod ve belgeler için güncel Gemini 3.1 Pro Preview modeli',
  'modelTag.gemini-2.5-pro':
    'Derin analiz, matematik ve programlama için düşünme destekli kanıtlanmış Pro model',
  'modelTag.gemini-2.5-flash':
    'İsteğe bağlı düşünme bütçeli, hızlı ve kanıtlanmış günlük model',
  'modelTag.gemini-3.1-flash-lite-image':
    'Komutunuzdan doğrudan saniyeler içinde görseller oluşturur ve düzenler',
  'modelTag.gemini-nano-banana-2.1':
    '4K’ya kadar zengin detaylı üst düzey görsel üretimi ve fotoğraf rötuşu',
  'modelTag.openrouter:anthropic/claude-sonnet-4.5':
    'Ayrı bir Anthropic hesabı olmadan OpenRouter anahtarınızla doğrudan Claude kullanın',
  'modelTag.openrouter:openai/gpt-5':
    'OpenAI’ın amiral gemisi modelini OpenRouter bakiyesiyle esnek biçimde kullanın',
  'modelTag.openrouter:deepseek/deepseek-r1':
    'Çok düşük token fiyatlarıyla zorlu mantık ve kod için güçlü muhakeme modeli',
  'modelTag.openrouter:qwen/qwen3-235b-a22b':
    'Güçlü fiyat-performans oranına sahip büyük açık ağırlıklı bulut modeli',
  'modelTag.anthropic:claude-sonnet-5-5':
    'Net yazılar, temiz kod ve titiz belge çalışmaları için ideal',
  'modelTag.anthropic:claude-opus-5-5':
    'Büyük kod tabanları, sözleşmeler ve karmaşık görevler için Anthropic’in en güçlü modeli',
  'modelTag.anthropic:claude-haiku-5-5':
    'Hızlı günlük sorular, çeviriler ve taslaklar için çevik Claude modeli',
  'modelTag.openai:gpt-5':
    'Zorlu görevler, kod ve planlama için OpenAI’ın güncel amiral gemisi',
  'modelTag.openai:gpt-5-mini':
    'Düşük gecikme ve düşük maliyetli dengeli günlük ChatGPT modeli',
  'modelTag.openai:gpt-4o':
    'Hassas sıcaklık kontrolü ve görsel anlayışa sahip kanıtlanmış çok yönlü model',
  'modelTag.openai:o4-mini':
    'Matematik, karmaşık kod ve adım adım muhakeme uzmanı',
  'modelTag.mistral:mistral-large-latest':
    'Zorlu metinler ve analizler için Fransa’dan güçlü Avrupa modeli',
  'modelTag.mistral:mistral-small-latest':
    'Özetler ve e-postalar için hızlı Avrupa günlük modeli',
  'modelTag.mistral:codestral-latest':
    'Programlama, betikler ve kod incelemeleri için özel olarak eğitildi',
};
