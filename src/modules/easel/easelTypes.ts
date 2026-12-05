export type EaselLocalProtocol = 'openai-images' | 'a1111' | 'comfyui';
export type EaselEngineMode = 'auto' | 'local' | 'cloud';
export type EaselCloudProvider = 'gemini' | 'openrouter' | 'openai';
export type EaselAspectRatio = '1:1' | '16:9' | '9:16' | '4:3' | '3:4' | '21:9' | '2:3';
export type EaselQualityTier = 'draft' | 'masterpiece';
export type EaselResolutionTier = '1K' | '2K' | '4K';
export type EaselUiExperienceMode = 'simple' | 'pro';
export type EaselWorkspaceLayout = 'split' | 'backdrop';
export type EaselStyleCategoryId = 'photo' | 'cinema' | 'painting' | 'drawing' | 'design3d' | 'custom';

export interface EaselStyleCategory { id: EaselStyleCategoryId; label: string; icon: string; }
export interface EaselStyleRecipe {
  id: string; category: EaselStyleCategoryId; name: string; icon: string;
  shortHint?: string; promptSuffix: string; negativePrompt?: string; isBuiltIn?: boolean;
}
export interface EaselPromptModifier { id: string; label: string; icon: string; promptFragment: string; }
export interface EaselReferenceCard {
  id: string; name: string; roleKind: 'character' | 'object' | 'style' | 'structure';
  traitsPrompt: string; mediaId?: string; previewUrl?: string; createdAt: number;
}
export type EaselFontFamily = 'sans' | 'serif' | 'script' | 'impact' | 'mono';
export interface EaselTextLayer {
  id: string; text: string; xPct: number; yPct: number; fontFamily: EaselFontFamily;
  fontSize: number; bold: boolean; italic: boolean; uppercase: boolean;
  letterSpacing: number; lineHeight: number; align: 'left' | 'center' | 'right';
  rotation: number; color: string; strokeColor: string; strokeWidth: number;
  shadowBlur: number; shadowColor: string; bgBox: boolean; bgColor: string; bgOpacity: number; bgRadius: number;
}
export interface EaselDarkroomState {
  exposure: number; contrast: number; highlights: number; shadows: number;
  saturation: number; warmth: number; sharpen: number; grain: number; vignette: number;
}
export interface EaselEmbeddedRecipe {
  generator: string; userWish: string; compiledPrompt?: string; negativePrompt?: string;
  styleId?: string; aspectRatio?: EaselAspectRatio; resolutionTier?: EaselResolutionTier;
  seed?: number; steps?: number; cfgScale?: number; engineLabel?: string;
}
export interface EaselEngineConfig {
  engineMode: EaselEngineMode; localEnabled: boolean; localProtocol: EaselLocalProtocol;
  localUrl: string; useHomePcFallbackIp: boolean; freeOllamaVramBeforePaint: boolean;
  ollamaUrlForVramRelease: string; routeChatImagesToLocal: boolean;
  cloudProvider: EaselCloudProvider; cloudModel: string; autoEnhancePrompt: boolean;
  panelWidthPx: number;
  uiMode?: EaselUiExperienceMode;
  workspaceLayout?: EaselWorkspaceLayout;
  resolutionTier?: EaselResolutionTier;
  stripExifBeforeUpload?: boolean;
  embedRecipeInPng?: boolean;
  storyboardSecondsPerSlide?: number;
  storyboardResolution?: '720p' | '1080p';
  storyboardSubtitles?: boolean;
}
export interface EaselVersionEntry {
  version: number; id: string; createdAt: number; userWish: string; compiledPrompt: string;
  negativePrompt?: string; exactTextInImage?: string; styleId: string;
  lightingId?: string; cameraId?: string; referenceIds?: string[];
  aspectRatio: EaselAspectRatio; quality: EaselQualityTier; resolutionTier?: EaselResolutionTier;
  seed: number; mediaId: string; previewUrl: string; mimeType: string;
  width: number; height: number; engineLabel: string; durationMs: number; parentVersion?: number;
}
export interface EaselArtworkThread {
  id: string; code: string; portfolioId: string; title: string; lockedSeed: number | null;
  versions: EaselVersionEntry[]; activeVersion: number; createdAt: number; updatedAt: number;
}
export interface EaselPortfolio { id: string; name: string; icon: string; createdAt: number; updatedAt: number; }
export interface EaselDatabase {
  schemaVersion: 1; portfolios: EaselPortfolio[]; threads: EaselArtworkThread[];
  customStyles: EaselStyleRecipe[]; referenceCards: EaselReferenceCard[];
  activePortfolioId: string; activeThreadId: string | null;
}
export interface EaselDbStats { isPopulated: boolean; portfolioCount: number; threadCount: number; versionCount: number; }
export interface ExternalEaselImportPayload { title?: string; mediaId?: string; dataUrl?: string; mimeType?: string; }
