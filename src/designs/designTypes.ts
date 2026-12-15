export type BuiltInDesignId = 'studio' | 'minimal' | 'sculpted' | 'shadow' | 'glass' | 'paper' | 'steampunk' | 'winxp' | 'retro95' | 'lego' | 'cosmos' | 'matrix';
export type DesignId = BuiltInDesignId | string;

export type DesignLayerCapability =
  | 'shell'        // Seitenleiste links, Kopfleiste oben, Werkzeug-Pult rechts
  | 'chatRoller'   // Aufziehbarer Milchglas-Chat-Roller
  | 'easel'        // Medien-Atelier & Leinwand-Bühne
  | 'codeStage'    // Live-Code-Editor auf der Hauptbühne (Werkbank)
  | 'filesystem';  // Visuelles Dateisystem (Ordner, Kacheln, Akten-Stapel, Fenster)

export interface DesignManifest {
  id: DesignId;
  schemaVersion: 1;
  icon: string;
  nameKey?: string;
  subtitleKey?: string;
  fallbackName: string;
  fallbackSubtitle: string;
  author?: string;
  extends?: BuiltInDesignId;
  capabilities: DesignLayerCapability[];
  /** Optionale Variablen-Überschreibungen für importierte eigene Designs (Hell) */
  tokens?: Record<string, string>;
  /** Optionale Variablen-Überschreibungen für importierte eigene Designs (Dunkel) */
  darkTokens?: Record<string, string>;
  /** Optionales Zusatz-CSS für komplett eigene Design-Kreationen */
  customCss?: string;
}
