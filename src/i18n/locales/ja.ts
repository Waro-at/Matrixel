export const ja: Record<string, string> = {
  // Default System Prompt (auto-switched on language change when unmodified)
  'sys.defaultPrompt':
    'あなたはMatrixel、正確で親切なAIアシスタントです。ユーザーが他の言語を使用しない限り、明確かつ構造化された日本語で回答してください。',

  // Color Palettes
  'pal.ocean.name': 'オーシャン',
  'pal.ocean.subtitle': 'ブルー＆シアン',
  'pal.aurora.name': 'オーロラ',
  'pal.aurora.subtitle': 'エメラルド＆ティール',
  'pal.sunset.name': 'サンセット',
  'pal.sunset.subtitle': 'コーラル＆アンバー',
  'pal.berry.name': 'ベリー',
  'pal.berry.subtitle': 'マゼンタ＆インディゴ',
  'pal.citrus.name': 'ライム',
  'pal.citrus.subtitle': 'フォレスト＆ゴールド',

  // ConfirmDialog
  'modal.confirm.typePrefix': '確認のため ',
  'modal.confirm.typeSuffix': ' と入力してください:',

  // MemoryInspectorModal
  'modal.mem.defaultForNextChat': '次の新規チャット用の標準テンプレート',
  'modal.mem.closeAria': 'メモリインスペクターを閉じる',
  'modal.mem.compressingBg':
    'バックグラウンドでメモリを圧縮中 ({model}、思考: オフ)…',
  'modal.mem.twoLevelActive': '2階層メモリ有効',
  'modal.mem.savedPerChat': 'チャットごとに保存',
  'modal.mem.templateNextChat': '次回チャットのテンプレート',
  'modal.mem.twoLevelDesc':
    '元のチャット履歴はすべて100％そのまま表示されます。これらの設定（ウィンドウ数、チャンクサイズ、スタイル＆要約ログ）はこのチャット専用に適用されるため、モデルやコンテキスト長、トークン単価に合わせて調整できます。',
  'modal.mem.on': 'オン',
  'modal.mem.off': 'オフ',
  'modal.mem.toggleAria': '2階層メモリを切り替え',
  'modal.mem.slidingWindowLabel': 'スライディングウィンドウ数（元のメッセージN件）',
  'modal.mem.chunkSizeLabel': 'チャンクサイズ（ブロック単位の圧縮）',
  'modal.mem.retentionDescAll':
    'ウィンドウ内の全メッセージ（画像もテキストと同じ期間APIコンテキストに保持）',
  'modal.mem.retentionDescOne':
    '1件のみ（直接解析 – 画像トークンを約90％節約し、応答直後に画像を除外）',
  'modal.mem.retentionDescShort':
    '{count}件のメッセージ（同じ画像への短い追加質問に最適）',
  'modal.mem.retentionDescLong':
    '{count}件のメッセージ（より長い視覚メモリ、トークン消費量は増加）',
  'modal.mem.imageRetentionLabel': '短期記憶に画像を含める:',
  'modal.mem.imageRetentionAlwaysBadge':
    '常に有効（2階層メモリがオフの場合も適用）',
  'modal.mem.allWithCount': 'すべて ({count})',
  'modal.mem.metricOrigMsgs': '元メッセージ',
  'modal.mem.metricCompressedUpTo': '圧縮済み上限',
  'modal.mem.msgNumber': 'Msg #{index}',
  'modal.mem.metricUncompressed': '未圧縮',
  'modal.mem.metricLogbookBlocks': '要約ブロック',
  'modal.mem.dueOneHint':
    '1ブロックが圧縮可能です（{msgs}件）。最新の少なくとも{window}件のメッセージは常に元のウィンドウに残ります。',
  'modal.mem.dueManyHint':
    '{blocks}ブロックが圧縮可能です（{msgs}件）。最新の少なくとも{window}件のメッセージは常に元のウィンドウに残ります。',
  'modal.mem.normalModeHint':
    '通常動作では{window}〜{max}件のメッセージが元のウィンドウに直接残り、{threshold}件に達すると{chunk}件のブロックが自動圧縮されます。',
  'modal.mem.bgModelBtn': 'バックグラウンドモデル: {model} (思考: オフ)',
  'modal.mem.compressNeedMinTitle': '未圧縮のメッセージが少なくとも{count}件必要です',
  'modal.mem.compressDueManyTitle':
    '対象となっている{blocks}個の{chunk}件ブロックを順番に圧縮します',
  'modal.mem.compressOldestTitle':
    '最も古い未圧縮メッセージ{count}件を今すぐ要約します',
  'modal.mem.compressDueManyBtn': '対象の全{blocks}ブロックを圧縮',
  'modal.mem.compressDueOneBtn': '対象の{chunk}件ブロックを圧縮',
  'modal.mem.compressEarlyBtn': '最古の{chunk}件チャンクを前倒しで圧縮',
  'modal.mem.styleSectionTitle': '1. 関係性＆スタイルプロファイル (styleAndFacts)',
  'modal.mem.wordCountTarget': '{count} 語 · 目標上限 150–200',
  'modal.mem.stylePlaceholderFull':
    'まだメモは記録されていません。事実、好みの口調、名前、前提情報などを手動で追記することもできます（例：「ユーザーはRX 9070 XT搭載のLinux Mintを使用」）。',
  'modal.mem.logbookTitle': '2. 速記要約ログブック（{count} ブロック）',
  'modal.mem.logbookDeleteNote':
    '削除しても要約ブロックのみが消去され、元のメッセージはそのまま保持されます。',
  'modal.mem.logbookEmpty':
    '圧縮ブロックはまだありません。未圧縮メッセージが{threshold}件に達すると、Matrixelが最も古い{chunk}件をバックグラウンドで自動的に要約します。',
  'modal.mem.blockHeaderRange': '[Msg {from}–{to}]',
  'modal.mem.recompressTitle': '元のメッセージ {from}–{to} から再要約する',
  'modal.mem.recompressBtn': '再要約する',
  'modal.mem.deleteBlockTitle': 'ブロックを削除（ポインターは自動調整されます）',
  'modal.mem.deleteBlockAria': 'ブロック Msg {from}–{to} を削除',
  'modal.mem.includedSourceMsgs':
    '含まれる元のメッセージ（{count}件: Msg #{from}–#{to}）',
  'modal.mem.aiSpeaker': 'AI',
  'modal.mem.uncompressedSummary':
    '現在元のウィンドウ内で未圧縮: {count}件のメッセージ (Msg #{from}–#{to})',

  // SettingsModal & App Dropdowns
  'modal.set.versionEdition': 'Matrixel v{version} • ワールドエディション',
  'modal.set.activeModelWithId': '使用中のモデル ({model})',
  'modal.set.restoreSavedTempAria': '保存済みの温度設定を復元',
  'modal.set.restoreSavedCtxAria': '保存済みのコンテキストウィンドウを復元',
  'modal.set.resetProfileBaseline': 'プロファイル標準に戻す ({value})',
  'modal.set.discardChangesTitle':
    'すべての変更を破棄して保存済みの値を読み込む',
  'modal.set.envPlaceholderValue': 'your-api-key',
  'modal.set.savedLower': '保存済み',
  'modal.set.saveLocalModelDefaultTitle':
    'このモデルを新規チャットの標準AIとして保存',
  'modal.set.defaultAiShort': '標準AI',
  'modal.common.optional': '任意',
  'modal.preset.linuxOllama': 'Linux Ollama',
  'modal.preset.lmStudio': 'LM Studio',
  'modal.preset.llamaCpp': 'llama.cpp サーバー',
  'modal.ctx.modelDefault': 'モデル標準 (Modelfile)',
  'modal.ctx.defaultModelfile': '標準 (Modelfile)',
  'modal.ctx.tokensCount': '{count} トークン',
  'modal.ctx.stdShort': '標準',
  'modal.vision.groupLmStudio': 'LM Studio / llama.cpp',
  'modal.vision.lmStudioLocal': 'LM Studio / ローカル',
  'modal.supa.urlPlaceholder': 'https://your-project.supabase.co',
  'modal.supa.anonKeyPlaceholder': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  'modal.app.logoAlt': 'Matrixel ロゴ',
  'modal.app.brandName': 'Matrixel',
  'modal.app.e2eeBadgeShort': 'E2EE',
  'modal.app.manualGeminiPlaceholder': 'gemini-2.5-pro',
  'modal.app.chatThinkingOverride': 'チャット: {mode}',
  'modal.app.chatTempOverride': 'チャット T {temp}',
  'modal.app.chatPrefix': 'チャット',
  'modal.engine.ollamaShort': 'Ollama',
  'modal.engine.lmStudioShort': 'LM Studio',
  'modal.provider.geminiShort': 'Gemini',
  'modal.app.quotaGuardPaused':
    'クォータ保護が有効：同期を約{mins}分間一時停止中 — Matrixelはローカル優先モードで動作を継続します。',
  'modal.app.googleSignInFailed':
    'Googleログインに失敗しました。ポップアップを許可してもう一度お試しください。',
  'modal.app.noSourceMsgsInRange':
    '範囲 [{from}–{to}] に元のメッセージが見つかりません。',
  'modal.app.geminiLiveLoadFailed': 'Geminiモデルを読み込めませんでした。',
  'modal.app.autoRouterStep': '自動ルーター → {thinking}: {tier}',

  // Utility Model Notes
  'modal.utility.note31Lite': '推奨 · 超低コスト、思考オフ (MINIMAL)',
  'modal.utility.note25Lite':
    '非常に低コスト · thinkingBudget: 0（Flash-Liteフォールバック付き）',
  'modal.utility.note25Flash': '高精度な要約 · thinkingBudget: 0',

  // Cloud Provider Summaries
  'prov.gemini.summary':
    '1Mコンテキスト、ライブWeb検索、画像生成、メモリツールを標準統合。',
  'prov.openrouter.summary':
    '個別契約なしでほぼすべてのモデル（Claude、ChatGPT、DeepSeek、Qwen）を1つのアカウントとキーで利用可能。',
  'prov.anthropic.summary':
    '非常に自然な文章表現、強力なコーディング、信頼性の高いPDF・文書解析。',
  'prov.openai.summary':
    '日常作業・論理・コードに強いChatGPTの定番シリーズ（GPT-5、GPT-4o、o4-mini）。',
  'prov.mistral.summary':
    'パリ発の欧州プロバイダー（GDPR配慮）。高速な汎用モデルとコード特化モデルを提供。',

  // Model Catalog Metadata
  'modal.model.paidKey': '有料キー',
  'modal.model.customTagline': '{provider} 経由のカスタムモデル',

  // Model Roles
  'modelRole.allrounder': 'オールラウンダー',
  'modelRole.instant': '即時応答',
  'modelRole.codingAnalysis': 'コード＆解析',
  'modelRole.complexLogic': '高度な論理',
  'modelRole.deepThinking': '深い思考',
  'modelRole.proPreview': 'Pro プレビュー',
  'modelRole.pro': 'Pro',
  'modelRole.fastStrong': '高速＆高性能',
  'modelRole.imageStudio': '画像スタジオ',
  'modelRole.image4kPro': '4K画像Pro',
  'modelRole.textCode': '文章＆コード',
  'modelRole.flagship': 'フラッグシップ',
  'modelRole.reasoning': '推論',
  'modelRole.openWeight': 'オープンウェイト',
  'modelRole.proDepth': 'プロ＆深掘り',
  'modelRole.fast': '高速',
  'modelRole.everyday': '日常使い',
  'modelRole.classic': '定番',
  'modelRole.logicCode': '論理＆コード',
  'modelRole.euFlagship': 'EUフラッグシップ',
  'modelRole.euEveryday': '日常 (EU)',
  'modelRole.euCoding': 'コード (EU)',
  'modelRole.cloud': 'クラウド',

  // Model Context Labels
  'modelCtx.1m': '1M コンテキスト',
  'modelCtx.400k': '400K コンテキスト',
  'modelCtx.256k': '256K コンテキスト',
  'modelCtx.200k': '200K コンテキスト',
  'modelCtx.128k': '128K コンテキスト',
  'modelCtx.200k_1m': '200K–1M',
  'modelCtx.1kImg': '1K 画像',
  'modelCtx.1k4kImg': '1K–4K 画像',
  'modelCtx.cloud': 'クラウド',

  // Model Speed Labels
  'modelSpeed.fast': '高速',
  'modelSpeed.veryFast': '超高速',
  'modelSpeed.balanced': 'バランス',
  'modelSpeed.thorough': '丁寧・高精度',
  'modelSpeed.highQuality': '高画質',
  'modelSpeed.flexible': '柔軟',

  // Model Capabilities
  'modelCap.web': 'Web検索',
  'modelCap.pdfFiles': 'PDF＆ファイル',
  'modelCap.imageTool': '画像ツール',
  'modelCap.xhighThinking': 'XHigh思考',
  'modelCap.architecture': '設計・構成',
  'modelCap.reasoning': '推論',
  'modelCap.thinking': '思考',
  'modelCap.textToImage': 'テキストから画像',
  'modelCap.imageEdit': '画像編集',
  'modelCap.output4k': '4K出力',
  'modelCap.detailEdit': '細部レタッチ',
  'modelCap.naturalStyle': '自然な文体',
  'modelCap.coding': 'コーディング',
  'modelCap.vision': '画像認識',
  'modelCap.logic': '論理',
  'modelCap.code': 'コード',
  'modelCap.stepByStep': '段階的思考',
  'modelCap.math': '数学',
  'modelCap.veryCheap': '超低コスト',
  'modelCap.multilingual': '多言語',
  'modelCap.cheap': '低コスト',
  'modelCap.textStyle': '文章＆文体',
  'modelCap.pdfVision': 'PDF＆画像認識',
  'modelCap.deepThinking': '深い思考',
  'modelCap.shortAnswers': '簡潔な回答',
  'modelCap.everyday': '日常用途',
  'modelCap.economical': '省コスト',
  'modelCap.temperature': '温度調整',
  'modelCap.debugging': 'デバッグ',
  'modelCap.gdprFriendly': 'GDPR配慮',
  'modelCap.programming': 'プログラミング',
  'modelCap.refactoring': 'リファクタリング',

  // Curated Model Taglines
  'modelTag.gemini-4-hydrogen':
    '会話、文書、Web検索、自動画像生成に最適な日常バランスモデル',
  'modelTag.gemini-3.1-flash-lite':
    '短い質問、下書き、素早い要約を最小の待ち時間で処理',
  'modelTag.gemini-4-argon':
    'コード、数学、技術的な質問、構造化された分析に高い精度を発揮',
  'modelTag.gemini-4-neon':
    '高度な調査、大規模な文書の統合、複雑なコード向けに設計',
  'modelTag.gemini-4-carbon':
    'システム設計、難解なデバッグ、証明のための最高レベルの思考深度',
  'modelTag.gemini-3.1-pro-preview':
    '複雑な分析、コード、文書処理に対応する最新のGemini 3.1 Pro Previewモデル',
  'modelTag.gemini-2.5-pro':
    '深い分析、数学、プログラミングに定評のある思考対応Proモデル',
  'modelTag.gemini-2.5-flash':
    'オプションの思考バジェットを備えた定評ある高速な日常モデル',
  'modelTag.gemini-3.1-flash-lite-image':
    'プロンプトから直接、数秒で画像を生成・編集',
  'modelTag.gemini-nano-banana-2.1':
    '最大4K対応の高精細なハイエンド画像生成とフォトレタッチ',
  'modelTag.openrouter:anthropic/claude-sonnet-4.5':
    '個別のAnthropicアカウントなしでOpenRouterキーから直接Claudeを利用',
  'modelTag.openrouter:openai/gpt-5':
    'OpenAIの最上位モデルをOpenRouterのクレジットで柔軟に利用',
  'modelTag.openrouter:deepseek/deepseek-r1':
    '非常に低いトークン単価で高度な論理とコードをこなす強力な推論モデル',
  'modelTag.openrouter:qwen/qwen3-235b-a22b':
    '優れたコストパフォーマンスを誇る大規模オープンウェイト・クラウドモデル',
  'modelTag.anthropic:claude-sonnet-5-5':
    '明快な文章作成、美しいコード、丁寧な文書作業に最適',
  'modelTag.anthropic:claude-opus-5-5':
    '大規模コードベース、契約書、複雑な課題に対応するAnthropic最強モデル',
  'modelTag.anthropic:claude-haiku-5-5':
    '素早い日常の質問、翻訳、下書きに最適な軽快なClaudeモデル',
  'modelTag.openai:gpt-5':
    '高度なタスク、コード、計画に対応するOpenAIの最新フラッグシップ',
  'modelTag.openai:gpt-5-mini':
    '低遅延・低コストでバランスの取れた日常向けChatGPTモデル',
  'modelTag.openai:gpt-4o':
    '細かな温度調整と画像理解を備えた定評ある万能モデル',
  'modelTag.openai:o4-mini':
    '数学、難解なコード、段階的な推論に特化したスペシャリスト',
  'modelTag.mistral:mistral-large-latest':
    '高度な文章作成と分析に対応するフランス発の高性能な欧州モデル',
  'modelTag.mistral:mistral-small-latest':
    '要約やメール作成に適した高速な欧州の日常モデル',
  'modelTag.mistral:codestral-latest':
    'プログラミング、スクリプト作成、コードレビューに特化して学習されたモデル',
};
