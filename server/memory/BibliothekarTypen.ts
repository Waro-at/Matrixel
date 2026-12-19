export type BibliothekarQuellTyp =
  | 'chats'
  | 'files'
  | 'notes'
  | 'todos'
  | 'sketches'
  | 'memory_db'
  | 'readmes';

export interface BibliothekarSprungZiel {
  typ: 'chat' | 'file' | 'notes' | 'sketch' | 'memory';
  zielId?: string;
  relPath?: string;
  messageIndex?: number;
}

export interface BibliothekarKapitelEintrag {
  id: string;
  quelle: BibliothekarQuellTyp;
  titel: string;
  untertitel: string;
  kapitelPfad: string;
  vorschau: string;
  volltext?: string;
  aktualisiertAm: number;
  kiSichtbar: boolean;
  score: number;
  sprungZiel: BibliothekarSprungZiel;
}

export interface BibliothekarQuellenStatistik {
  gesamt: number;
  kiFrei: number;
  gesperrt: number;
}

export interface BibliothekarUebersicht {
  benutzerId: string;
  erstelltAm: number;
  statistik: Record<BibliothekarQuellTyp, BibliothekarQuellenStatistik>;
  kapitel: BibliothekarKapitelEintrag[];
}
