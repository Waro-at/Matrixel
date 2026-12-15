import { hydrateEaselDbBlobUrls } from './easelRuntimeClient';
import {
  type EaselArtworkThread,
  type EaselAspectRatio,
  type EaselDatabase,
  type EaselDbStats,
  type EaselEngineConfig,
  type EaselCloudProvider,
  type EaselPortfolio,
  type EaselPromptModifier,
  type EaselReferenceCard,
  type EaselStyleCategory,
  type EaselStyleRecipe,
} from './easelTypes';

const EASEL_CONFIG_STORAGE_KEY = 'matrixel_easel_engine_config_v1';
const EASEL_DB_FALLBACK_KEY = 'matrixel_easel_db_cache_v1';
const EASEL_CONFIG_EVENT = 'matrixel:easel-config-changed';
const EASEL_DB_EVENT = 'matrixel:easel-db-changed';

export const EASEL_STYLE_CATEGORIES: ReadonlyArray<EaselStyleCategory> = [
  { id: 'photo', label: 'Foto & Echt', icon: '📷' },
  { id: 'cinema', label: 'Kino & Welt', icon: '🎬' },
  { id: 'painting', label: 'Malerei & Buch', icon: '🎨' },
  { id: 'drawing', label: 'Skizze & Anime', icon: '✏️' },
  { id: 'design3d', label: '3D, Logo & Kosmos', icon: '✨' },
  { id: 'custom', label: 'Eigene Stile', icon: '⭐' },
];

export const BUILTIN_EASEL_STYLES: ReadonlyArray<EaselStyleRecipe> = [
  // 1. Foto & Realismus (6)
  {
    id: 'none',
    category: 'photo',
    name: 'Frei / Unverfälscht',
    icon: '🪄',
    shortHint: 'Reine Beschreibung ohne Zusatz-Filter',
    promptSuffix: '',
    isBuiltIn: true,
  },
  {
    id: 'photo-dslr',
    category: 'photo',
    name: 'Echtfoto (50mm)',
    icon: '📷',
    shortHint: 'Natürliches Kamera-Bild wie aus dem Leben',
    promptSuffix:
      'authentic natural DSLR photography, 50mm f/1.8 lens, lifelike skin and surface textures, natural daylight, true-to-life colors, crisp focus',
    isBuiltIn: true,
  },
  {
    id: 'photo-golden',
    category: 'photo',
    name: 'Abendsonne-Porträt',
    icon: '🌅',
    shortHint: 'Warmes Gegenlicht & weicher Hintergrund',
    promptSuffix:
      'golden hour portrait photography, 85mm prime lens, warm backlit sunbeams, creamy bokeh background, natural expression, editorial quality',
    isBuiltIn: true,
  },
  {
    id: 'photo-nature',
    category: 'photo',
    name: 'Natur & Weite',
    icon: '🏔️',
    shortHint: 'Brillante Landschafts- & Tierfotografie',
    promptSuffix:
      'award-winning National Geographic nature photography, breathtaking atmospheric depth, crystal-clear detail, dramatic natural weather and light',
    isBuiltIn: true,
  },
  {
    id: 'photo-studio',
    category: 'photo',
    name: 'Studio & Produkt',
    icon: '💡',
    shortHint: 'Sauberer Hintergrund & edles Studiolicht',
    promptSuffix:
      'high-end commercial studio photography, clean neutral backdrop, precision three-point softbox lighting, ultra-sharp material details',
    isBuiltIn: true,
  },
  {
    id: 'photo-analog',
    category: 'photo',
    name: 'Analogfilm 35mm',
    icon: '🎞️',
    shortHint: 'Zeitloser Kodak-Filmcharme mit feiner Körnung',
    promptSuffix:
      '35mm analog film photography, Kodak Portra 400 aesthetic, subtle organic film grain, warm nostalgic color grading, candid moment',
    isBuiltIn: true,
  },

  // 2. Kino & Atmosphäre (5)
  {
    id: 'cinema-epic',
    category: 'cinema',
    name: 'Kinofilm-Szene',
    icon: '🎥',
    shortHint: 'Breitwand-Kinooptik & starke Stimmung',
    promptSuffix:
      'cinematic still frame from an acclaimed feature film, anamorphic lens, volumetric atmospheric lighting, rich teal and warm amber color grading, deep storytelling',
    isBuiltIn: true,
  },
  {
    id: 'cinema-cyberpunk',
    category: 'cinema',
    name: 'Neon & Zukunftsnacht',
    icon: '🌃',
    shortHint: 'Regennasse Lichter, Cyan & Magenta',
    promptSuffix:
      'futuristic cyberpunk night atmosphere, glowing neon signage reflecting on wet streets, misty air, vibrant cyan and magenta rim light, high contrast',
    isBuiltIn: true,
  },
  {
    id: 'cinema-fantasy',
    category: 'cinema',
    name: 'Mystik & Legende',
    icon: '🕯️',
    shortHint: 'Epische Fantasy-Welt mit Zauberlicht',
    promptSuffix:
      'epic atmospheric fantasy art, ancient mystical architecture, warm candlelight meeting cool moonlight, intricate craftsmanship, painterly realism',
    isBuiltIn: true,
  },
  {
    id: 'cinema-scifi',
    category: 'cinema',
    name: 'Sci-Fi Weltraum',
    icon: '🚀',
    shortHint: 'Klare Zukunftstechnik & weite Galaxien',
    promptSuffix:
      'sleek science-fiction concept art, grand scale orbital vista, refined futuristic engineering, realistic starlight and planetary horizon',
    isBuiltIn: true,
  },
  {
    id: 'cinema-noir',
    category: 'cinema',
    name: 'Edel Schwarz-Weiß',
    icon: '🎩',
    shortHint: 'Kontrastreicher Film-Noir-Klassiker',
    promptSuffix:
      'classic silver-gelatin monochrome fine art photography, dramatic chiaroscuro shadows, rich tonal range, timeless Leica black-and-white aesthetic',
    isBuiltIn: true,
  },

  // 3. Malerei & Buchkunst (6)
  {
    id: 'paint-watercolor',
    category: 'painting',
    name: 'Feines Aquarell',
    icon: '💧',
    shortHint: 'Zarte Wasserfarben auf Büttenpapier',
    promptSuffix:
      'delicate hand-painted watercolor on cold-press cotton paper, translucent pigment washes, soft organic edges, subtle fine ink accents',
    isBuiltIn: true,
  },
  {
    id: 'paint-oil',
    category: 'painting',
    name: 'Ölgemälde',
    icon: '🖼️',
    shortHint: 'Sichtbarer Pinselstrich wie im Museum',
    promptSuffix:
      'masterpiece classical oil painting on linen canvas, expressive impasto brushwork, rich warm glaze layers, Rembrandt-inspired luminous lighting',
    isBuiltIn: true,
  },
  {
    id: 'paint-storybook',
    category: 'painting',
    name: 'Märchen- & Kinderbuch',
    icon: '📖',
    shortHint: 'Warmherzige, detailverliebte Buchillustration',
    promptSuffix:
      'enchanting European storybook illustration, gouache and colored pencil textures, cozy warm atmosphere, lovable expressive characters',
    isBuiltIn: true,
  },
  {
    id: 'paint-ukiyoe',
    category: 'painting',
    name: 'Japanischer Holzschnitt',
    icon: '🌸',
    shortHint: 'Edle Linien & harmonische Naturfarben',
    promptSuffix:
      'traditional Japanese Ukiyo-e woodblock print inspired by Hokusai and Hasui Kawase, crisp sumi ink outlines, harmonious mineral pigments, mulberry paper texture',
    isBuiltIn: true,
  },
  {
    id: 'paint-impressionism',
    category: 'painting',
    name: 'Impressionismus',
    icon: '🌻',
    shortHint: 'Lebendige Licht- & Farbtupfer',
    promptSuffix:
      'luminous French Impressionist painting, dancing dabs of sunlit color, vibrant plein-air atmosphere, shimmering reflections',
    isBuiltIn: true,
  },
  {
    id: 'paint-botanical',
    category: 'painting',
    name: 'Natur- & Kräutertafel',
    icon: '🌿',
    shortHint: 'Feine historische Naturkundetafel',
    promptSuffix:
      'vintage 19th-century botanical naturalist plate on warm parchment, exquisite scientific detail, hand-tinted watercolor and copperplate linework',
    isBuiltIn: true,
  },

  // 4. Zeichnung, Comic & Anime (5)
  {
    id: 'draw-sketch',
    category: 'drawing',
    name: 'Bleistift & Kohle',
    icon: '✏️',
    shortHint: 'Künstler-Skizzenbuch mit feiner Schraffur',
    promptSuffix:
      'expressive graphite pencil and charcoal drawing on textured cream sketchbook paper, confident cross-hatching, subtle white chalk highlights',
    isBuiltIn: true,
  },
  {
    id: 'draw-engraving',
    category: 'drawing',
    name: 'Tusche & Kupferstich',
    icon: '🖋️',
    shortHint: 'Edle Buchdruck- & Federzeichnung',
    promptSuffix:
      'intricate pen-and-ink copperplate engraving, fine linework shading, noble vintage bookplate aesthetic, crisp contrast',
    isBuiltIn: true,
  },
  {
    id: 'draw-anime',
    category: 'drawing',
    name: 'Warmer Studio-Anime',
    icon: '⛩️',
    shortHint: 'Malerische Hintergründe & sanfte Farben',
    promptSuffix:
      'hand-crafted Japanese feature animation aesthetic, lush painted clouds and nature, warm nostalgic sunlight, expressive gentle linework',
    isBuiltIn: true,
  },
  {
    id: 'draw-comic',
    category: 'drawing',
    name: 'Graphic Novel / Comic',
    icon: '💥',
    shortHint: 'Klare Konturen & leuchtende Farben',
    promptSuffix:
      'modern European graphic novel art, bold clean ink lines, atmospheric cel and halftone shading, dynamic composition',
    isBuiltIn: true,
  },
  {
    id: 'draw-blueprint',
    category: 'drawing',
    name: 'Architektur-Entwurf',
    icon: '📐',
    shortHint: 'Präzise Architekten- & Designer-Zeichnung',
    promptSuffix:
      'architectural presentation drawing, fine technical ink lines with subtle warm marker washes, clean perspective construction',
    isBuiltIn: true,
  },

  // 5. 3D, Design, Logos & Kosmos (6)
  {
    id: 'cosmos-gold',
    category: 'design3d',
    name: 'Kosmos-Sternbild (Matrixel)',
    icon: '✨',
    shortHint: 'Goldene Sternlinien auf tiefem Nachthimmel',
    promptSuffix:
      'luminous golden constellation lines and star nodes, deep midnight velvet cosmos nebula, warm glowing stardust particles, noble emblem aesthetic',
    isBuiltIn: true,
  },
  {
    id: 'design-cinema3d',
    category: 'design3d',
    name: '3D-Animationsfilm',
    icon: '🧸',
    shortHint: 'Sympathischer Pixar-/Animations-Look',
    promptSuffix:
      'charming stylized 3D cinema animation, soft subsurface scattering, warm rim lighting, tactile materials, expressive heartwarming design',
    isBuiltIn: true,
  },
  {
    id: 'design-logo',
    category: 'design3d',
    name: 'Klares Vektor-Logo',
    icon: '💎',
    shortHint: 'Sauberes, modernes Marken- oder App-Symbol',
    promptSuffix:
      'clean minimalist vector logo mark, balanced geometric precision, flat high-contrast shapes, timeless emblem on clean background, scalable icon design',
    isBuiltIn: true,
  },
  {
    id: 'design-crest',
    category: 'design3d',
    name: 'Edles Wappen & Relief',
    icon: '🛡️',
    shortHint: 'Gold-/Bronze-Prägung & feine Ornamentik',
    promptSuffix:
      'ornate royal crest emblem, brushed gold and dark obsidian relief, symmetrical filigree craftsmanship, dramatic studio rim lighting',
    isBuiltIn: true,
  },
  {
    id: 'design-isometric',
    category: 'design3d',
    name: '3D-Miniaturwelt',
    icon: '🏠',
    shortHint: 'Beleuchtetes isometrisches Diorama',
    promptSuffix:
      'tilt-shift isometric 3D miniature diorama, cozy glowing windows, finely crafted miniature materials, clean soft studio background',
    isBuiltIn: true,
  },
  {
    id: 'design-felt',
    category: 'design3d',
    name: 'Wolle & Handarbeit',
    icon: '🧶',
    shortHint: 'Echte Filz-, Holz- & Stop-Motion-Haptik',
    promptSuffix:
      'handcrafted needle-felted wool and carved wood stop-motion miniature, visible cozy fibers, macro shallow depth of field, warm tabletop light',
    isBuiltIn: true,
  },
];

export const EASEL_LIGHTING_MODIFIERS: ReadonlyArray<EaselPromptModifier> = [
  { id: 'auto', label: 'Automatisch', icon: '✨', promptFragment: '' },
  { id: 'daylight', label: 'Klares Tageslicht', icon: '☀️', promptFragment: 'bright natural daylight, soft clean shadows' },
  { id: 'golden', label: 'Warmes Goldlicht', icon: '🌅', promptFragment: 'warm golden hour sunlight, glowing amber rim light' },
  { id: 'moody', label: 'Dramatisch & Kontrast', icon: '🌙', promptFragment: 'dramatic low-key chiaroscuro lighting, deep atmospheric shadows' },
  { id: 'studio', label: 'Sanftes Studiolicht', icon: '💡', promptFragment: 'balanced softbox studio lighting, crisp highlights' },
  { id: 'magical', label: 'Magisches Leuchten', icon: '🪄', promptFragment: 'ethereal bioluminescent and starlight glow, floating light particles' },
];

export const EASEL_CAMERA_MODIFIERS: ReadonlyArray<EaselPromptModifier> = [
  { id: 'auto', label: 'Automatisch', icon: '🎯', promptFragment: '' },
  { id: 'closeup', label: 'Nahaufnahme / Detail', icon: '🔍', promptFragment: 'intimate close-up framing, shallow depth of field' },
  { id: 'portrait', label: 'Brustbild / Porträt', icon: '👤', promptFragment: 'balanced medium portrait framing, eye-level perspective' },
  { id: 'wide', label: 'Weitwinkel / Ganze Szene', icon: '🏞️', promptFragment: 'expansive wide-angle establishing shot, rich environment' },
  { id: 'birdseye', label: 'Vogelperspektive', icon: '🦅', promptFragment: 'elevated bird-eye overview perspective looking down' },
  { id: 'lowangle', label: 'Held-Perspektive (von unten)', icon: '🏛️', promptFragment: 'impressive low-angle heroic perspective' },
];

export const ASPECT_RATIO_DIMENSIONS: Record<EaselAspectRatio, { width: number; height: number; label: string }> = {
  '1:1': { width: 1024, height: 1024, label: '1:1 Quadrat' },
  '16:9': { width: 1344, height: 768, label: '16:9 Breitbild' },
  '9:16': { width: 768, height: 1344, label: '9:16 Hochformat' },
  '4:3': { width: 1152, height: 896, label: '4:3 Klassisch' },
  '3:4': { width: 896, height: 1152, label: '3:4 Porträt' },
  '21:9': { width: 1536, height: 640, label: '21:9 Kino' },
  '2:3': { width: 832, height: 1216, label: '2:3 Foto' },
};

export const EASEL_CLOUD_MODEL_PRESETS: Record<EaselCloudProvider, ReadonlyArray<{ id: string; label: string }>> = {
  gemini: [
    { id: 'gemini-3.1-flash-image-preview', label: 'Gemini 3.1 Flash Image (Schnell & Allround)' },
    { id: 'gemini-2.5-flash-image', label: 'Gemini 2.5 Flash Image (Stark bei Referenzen)' },
    { id: 'imagen-4.0-generate-001', label: 'Google Imagen 4.0 (Fotorealismus & Studio)' },
    { id: 'imagen-3.0-generate-002', label: 'Google Imagen 3.0' },
  ],
  openrouter: [
    { id: 'google/gemini-3.1-flash-image-preview', label: 'Gemini 3.1 Flash Image (via OpenRouter)' },
    { id: 'black-forest-labs/flux.2-pro', label: 'FLUX.2 Pro (Fotorealismus & Typografie)' },
    { id: 'black-forest-labs/flux.2-flex', label: 'FLUX.2 Flex (Schnell & Detailstark)' },
    { id: 'black-forest-labs/flux.2-klein-4b', label: 'FLUX.2 Klein 4B (Ultraschnell & Günstig)' },
    { id: 'openai/gpt-5-image-mini', label: 'GPT-5 Image Mini (via OpenRouter)' },
    { id: 'bytedance-seed/seedream-4.5', label: 'Seedream 4.5 (Kreativ & Stilvoll)' },
  ],
  openai: [
    { id: 'gpt-image-1', label: 'OpenAI GPT-Image-1 (Präzise Regie & Text)' },
    { id: 'dall-e-3', label: 'OpenAI DALL·E 3' },
  ],
};

export function getDefaultEaselEngineConfig(): EaselEngineConfig {
  return {
    engineMode: 'auto',
    localEnabled: false,
    localProtocol: 'openai-images',
    localUrl: 'http://localhost:7860',
    useHomePcFallbackIp: true,
    freeOllamaVramBeforePaint: true,
    ollamaUrlForVramRelease: 'http://localhost:11434',
    routeChatImagesToLocal: false,
    cloudProvider: 'gemini',
    cloudModel: 'gemini-2.5-flash-image',
    autoEnhancePrompt: true,
    panelWidthPx: 500, uiMode: 'simple', workspaceLayout: 'backdrop', resolutionTier: '1K', stripExifBeforeUpload: true, embedRecipeInPng: true, storyboardSecondsPerSlide: 3.5, storyboardResolution: '1080p', storyboardSubtitles: true,
  };
}

export function loadEaselEngineConfig(): EaselEngineConfig {
  const defaults = getDefaultEaselEngineConfig();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(EASEL_CONFIG_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<EaselEngineConfig> | null;
    if (!parsed || typeof parsed !== 'object') return defaults;
    return {
      engineMode:
        parsed.engineMode === 'local' || parsed.engineMode === 'cloud' || parsed.engineMode === 'auto'
          ? parsed.engineMode
          : defaults.engineMode,
      localEnabled: typeof parsed.localEnabled === 'boolean' ? parsed.localEnabled : defaults.localEnabled,
      localProtocol:
        parsed.localProtocol === 'openai-images' ||
        parsed.localProtocol === 'a1111' ||
        parsed.localProtocol === 'comfyui'
          ? parsed.localProtocol
          : defaults.localProtocol,
      localUrl: typeof parsed.localUrl === 'string' && parsed.localUrl.trim() ? parsed.localUrl.trim() : defaults.localUrl,
      useHomePcFallbackIp:
        typeof parsed.useHomePcFallbackIp === 'boolean'
          ? parsed.useHomePcFallbackIp
          : defaults.useHomePcFallbackIp,
      freeOllamaVramBeforePaint:
        typeof parsed.freeOllamaVramBeforePaint === 'boolean'
          ? parsed.freeOllamaVramBeforePaint
          : defaults.freeOllamaVramBeforePaint,
      ollamaUrlForVramRelease:
        typeof parsed.ollamaUrlForVramRelease === 'string' && parsed.ollamaUrlForVramRelease.trim()
          ? parsed.ollamaUrlForVramRelease.trim()
          : defaults.ollamaUrlForVramRelease,
      routeChatImagesToLocal:
        typeof parsed.routeChatImagesToLocal === 'boolean'
          ? parsed.routeChatImagesToLocal
          : defaults.routeChatImagesToLocal,
      cloudProvider:
        parsed.cloudProvider === 'gemini' ||
        parsed.cloudProvider === 'openrouter' ||
        parsed.cloudProvider === 'openai'
          ? parsed.cloudProvider
          : defaults.cloudProvider,
      cloudModel:
        typeof parsed.cloudModel === 'string' && parsed.cloudModel.trim()
          ? parsed.cloudModel.trim()
          : defaults.cloudModel,
      autoEnhancePrompt:
        typeof parsed.autoEnhancePrompt === 'boolean'
          ? parsed.autoEnhancePrompt
          : defaults.autoEnhancePrompt,
      panelWidthPx:
        typeof parsed.panelWidthPx === 'number' && parsed.panelWidthPx >= 380 && parsed.panelWidthPx <= 960
          ? Math.round(parsed.panelWidthPx)
          : defaults.panelWidthPx,
      uiMode: parsed.uiMode === 'pro' || parsed.uiMode === 'simple' ? parsed.uiMode : defaults.uiMode,
      workspaceLayout:
        parsed.workspaceLayout === 'split' || parsed.workspaceLayout === 'backdrop'
          ? parsed.workspaceLayout
          : defaults.workspaceLayout,
      resolutionTier:
        parsed.resolutionTier === '1K' || parsed.resolutionTier === '2K' || parsed.resolutionTier === '4K'
          ? parsed.resolutionTier
          : defaults.resolutionTier,
      stripExifBeforeUpload:
        typeof parsed.stripExifBeforeUpload === 'boolean' ? parsed.stripExifBeforeUpload : defaults.stripExifBeforeUpload,
      embedRecipeInPng:
        typeof parsed.embedRecipeInPng === 'boolean' ? parsed.embedRecipeInPng : defaults.embedRecipeInPng,
      storyboardSecondsPerSlide:
        typeof parsed.storyboardSecondsPerSlide === 'number' ? parsed.storyboardSecondsPerSlide : defaults.storyboardSecondsPerSlide,
      storyboardResolution:
        parsed.storyboardResolution === '720p' || parsed.storyboardResolution === '1080p'
          ? parsed.storyboardResolution
          : defaults.storyboardResolution,
      storyboardSubtitles:
        typeof parsed.storyboardSubtitles === 'boolean' ? parsed.storyboardSubtitles : defaults.storyboardSubtitles,
    };
  } catch {
    return defaults;
  }
}

export function saveEaselEngineConfig(patch: Partial<EaselEngineConfig>): EaselEngineConfig {
  const next: EaselEngineConfig = {
    ...loadEaselEngineConfig(),
    ...patch,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(EASEL_CONFIG_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
    try {
      window.dispatchEvent(new CustomEvent<EaselEngineConfig>(EASEL_CONFIG_EVENT, { detail: next }));
    } catch {
      // ignore
    }
  }
  return next;
}

export function subscribeEaselConfigChange(cb: (cfg: EaselEngineConfig) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    cb((ev as CustomEvent<EaselEngineConfig>).detail ?? loadEaselEngineConfig());
  };
  window.addEventListener(EASEL_CONFIG_EVENT, handler);
  return () => window.removeEventListener(EASEL_CONFIG_EVENT, handler);
}

/**
 * Ersetzt localhost automatisch durch die aktive Heim-PC-IP (aus der 2-IP-Automatik),
 * wenn man z. B. vom Tablet/Handy aus im WLAN oder VPN auf die Staffelei zugreift.
 */
export function resolveEffectiveEaselLocalUrl(
  cfg: EaselEngineConfig,
  activeHomeRouteUrl?: string | null
): string {
  const raw = cfg.localUrl.trim() || (cfg.localProtocol === 'comfyui' ? 'http://localhost:8188' : 'http://localhost:7860');
  if (!cfg.useHomePcFallbackIp || !activeHomeRouteUrl) return raw;
  try {
    const target = new URL(raw);
    if (target.hostname !== 'localhost' && target.hostname !== '127.0.0.1') {
      return raw;
    }
    const home = new URL(activeHomeRouteUrl);
    if (home.hostname && home.hostname !== 'localhost' && home.hostname !== '127.0.0.1') {
      target.hostname = home.hostname;
      return target.toString().replace(/\/+$/, '');
    }
  } catch {
    // keep raw
  }
  return raw;
}

export function createEmptyEaselDb(): EaselDatabase {
  const now = Date.now();
  const defaultPortfolio: EaselPortfolio = {
    id: 'portfolio-default',
    name: 'Allgemeines Atelier',
    icon: '🎨',
    createdAt: now,
    updatedAt: now,
  };
  return {
    schemaVersion: 1,
    portfolios: [defaultPortfolio],
    threads: [],
    customStyles: [],
    referenceCards: [],
    activePortfolioId: defaultPortfolio.id,
    activeThreadId: null,
  };
}

export function normalizeEaselDb(raw: unknown): EaselDatabase {
  const fallback = createEmptyEaselDb();
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Partial<EaselDatabase>;
  const portfolios: EaselPortfolio[] = Array.isArray(obj.portfolios) && obj.portfolios.length > 0
    ? obj.portfolios.filter((p): p is EaselPortfolio => Boolean(p && typeof p.id === 'string' && typeof p.name === 'string'))
    : fallback.portfolios;
  const threads: EaselArtworkThread[] = Array.isArray(obj.threads)
    ? obj.threads.filter((t): t is EaselArtworkThread => Boolean(t && typeof t.id === 'string' && Array.isArray(t.versions)))
    : [];
  const customStyles: EaselStyleRecipe[] = Array.isArray(obj.customStyles)
    ? obj.customStyles.filter((s): s is EaselStyleRecipe => Boolean(s && typeof s.id === 'string' && typeof s.name === 'string'))
    : [];
  const referenceCards: EaselReferenceCard[] = Array.isArray(obj.referenceCards)
    ? obj.referenceCards.filter((r): r is EaselReferenceCard => Boolean(r && typeof r.id === 'string' && typeof r.name === 'string'))
    : [];
  const activePortfolioId =
    typeof obj.activePortfolioId === 'string' && portfolios.some((p) => p.id === obj.activePortfolioId)
      ? obj.activePortfolioId
      : portfolios[0].id;
  const activeThreadId =
    typeof obj.activeThreadId === 'string' && threads.some((t) => t.id === obj.activeThreadId)
      ? obj.activeThreadId
      : threads[0]?.id ?? null;

  return {
    schemaVersion: 1,
    portfolios,
    threads,
    customStyles,
    referenceCards,
    activePortfolioId,
    activeThreadId,
  };
}


function getMatrixelHomeServerBase(): string {
  if (typeof window === 'undefined') return '';
  try {
    const parsed = loadEaselEngineConfig() as { localUrl?: string; localBaseUrl?: string };
    const candidate = parsed?.localUrl || parsed?.localBaseUrl || '';
    if (candidate && candidate.startsWith('http')) {
      const u = new URL(candidate);
      if (u.port === '3001' || u.pathname.includes('/api')) {
        return `${u.protocol}//${u.host}`;
      }
    }
    for (const k of ['matrixel_home_server_url', 'matrixel_local_route_url', 'matrixel_p2p_server_url']) {
      const v = window.localStorage.getItem(k);
      if (v && v.startsWith('http')) {
        const u = new URL(v);
        return `${u.protocol}//${u.host}`;
      }
    }
  } catch {
    // ignore
  }
  return '';
}

function rewriteRelativeMediaUrlsForHomeServer(db: EaselDatabase, baseUrl: string): EaselDatabase {
  if (!baseUrl) return db;
  const fixUrl = (u?: string) => (u && u.startsWith('/api/easel/media/') ? `${baseUrl}${u}` : u);
  return {
    ...db,
    threads: db.threads.map((t) => ({
      ...t,
      versions: t.versions.map((v) => ({
        ...v,
        previewUrl: fixUrl(v.previewUrl) || v.previewUrl,
      })),
    })),
    referenceCards: db.referenceCards.map((c) => ({
      ...c,
      previewUrl: fixUrl(c.previewUrl),
    })),
  };
}

let cachedEaselDb: EaselDatabase | null = null;

export function getEaselDbStats(db?: EaselDatabase | null): EaselDbStats {
  const source = db ?? cachedEaselDb;
  if (!source) {
    return { isPopulated: false, portfolioCount: 1, threadCount: 0, versionCount: 0 };
  }
  const versionCount = source.threads.reduce((sum, th) => sum + th.versions.length, 0);
  return {
    isPopulated: versionCount > 0,
    portfolioCount: source.portfolios.length,
    threadCount: source.threads.length,
    versionCount,
  };
}

export async function loadEaselDb(): Promise<EaselDatabase> {
  if (typeof window !== 'undefined') {
    try {
      const homeBase = getMatrixelHomeServerBase();
      const res = await fetch(`${homeBase}/api/easel/db`, {
        headers: { 'X-Requested-With': 'Matrixel' },
      });
      if (res.ok) {
        const data = (await res.json()) as { db?: unknown };
        if (data && data.db) {
          const norm = rewriteRelativeMediaUrlsForHomeServer(normalizeEaselDb(data.db), homeBase);
          cachedEaselDb = norm;
          try {
            window.localStorage.setItem(EASEL_DB_FALLBACK_KEY, JSON.stringify(norm));
          } catch {
            // ignore
          }
          return norm;
        }
      }
    } catch {
      // fallback to local cache below
    }
    try {
      const localRaw = window.localStorage.getItem(EASEL_DB_FALLBACK_KEY);
      if (localRaw) {
        const norm = await hydrateEaselDbBlobUrls(normalizeEaselDb(JSON.parse(localRaw)));
        cachedEaselDb = norm;
        return norm;
      }
    } catch {
      // ignore
    }
  }
  const empty = createEmptyEaselDb();
  cachedEaselDb = empty;
  return empty;
}

export async function saveEaselDb(next: EaselDatabase): Promise<EaselDatabase> {
  const norm = normalizeEaselDb(next);
  cachedEaselDb = norm;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(EASEL_DB_FALLBACK_KEY, JSON.stringify(norm));
    } catch {
      // ignore
    }
    try {
      window.dispatchEvent(new CustomEvent<EaselDatabase>(EASEL_DB_EVENT, { detail: norm }));
    } catch {
      // ignore
    }
    try {
      const homeBase = getMatrixelHomeServerBase();
      await fetch(`${homeBase}/api/easel/db`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Matrixel',
        },
        body: JSON.stringify({ db: norm }),
      });
    } catch {
      // offline/mobile standalone keeps localStorage copy
    }
  }
  return norm;
}

export function subscribeEaselDbChange(cb: (db: EaselDatabase) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const detail = (ev as CustomEvent<EaselDatabase>).detail;
    if (detail) cb(detail);
  };
  window.addEventListener(EASEL_DB_EVENT, handler);
  return () => window.removeEventListener(EASEL_DB_EVENT, handler);
}
