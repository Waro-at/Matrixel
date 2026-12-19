import { defaultOsZustandsClient } from '../../core/os/storage/OsZustandsClient';
import {
  MAPPEN_SPEICHER_SCHLUESSEL,
  type PapierLineaturId,
  type PapierStimmungId,
  type SkizzenBlatt,
  type SkizzenMappe,
  type SkizzenMappenSpeicher,
  type SkizzenModusId,
} from './SkizzenModelle';

export class MappenVerwaltung {
  private readonly speicherSchluessel: string;

  constructor(speicherSchluessel = MAPPEN_SPEICHER_SCHLUESSEL) {
    this.speicherSchluessel = speicherSchluessel;
  }

  public erstelleStartSpeicher(): SkizzenMappenSpeicher {
    const f1: SkizzenMappe = { id: 'fld-philo', name: '🌿 Philosophie & Gedanken' };
    const f2: SkizzenMappe = { id: 'fld-ideas', name: '💡 Ideen & Unterwegs' };
    const f3: SkizzenMappe = { id: 'fld-arch', name: '🛠️ Architektur & Technik' };
    const f4: SkizzenMappe = { id: 'fld-kids', name: '🖍️ Kinder-Kunstwerke' };
    const p1: SkizzenBlatt = {
      id: 'pg-' + Date.now(),
      title: 'Blatt 1',
      folderId: f1.id,
      updatedAt: Date.now(),
      elements: [],
      bgDataUrl: null,
      paperMood: 'ivory',
      paperPattern: 'dots',
      modus: 'philosoph',
      linkedConversationId: null,
      myThoughts: '',
      aiReflection: '',
      previewDataUrl: null,
    };
    return {
      folders: [f1, f2, f3, f4],
      pages: [p1],
      activeFolderId: f1.id,
      activePageId: p1.id,
    };
  }

  public laden(): SkizzenMappenSpeicher {
    try {
      const raw = window.localStorage.getItem(this.speicherSchluessel);
      if (!raw) return this.erstelleStartSpeicher();
      const parsed = JSON.parse(raw) as SkizzenMappenSpeicher;
      if (
        !Array.isArray(parsed.folders) ||
        parsed.folders.length === 0 ||
        !Array.isArray(parsed.pages) ||
        parsed.pages.length === 0
      ) {
        return this.erstelleStartSpeicher();
      }
      const folders = [...parsed.folders];
      if (!folders.some((f) => f.id === 'fld-philo' || f.name.includes('Philosophie'))) {
        folders.unshift({ id: 'fld-philo', name: '🌿 Philosophie & Gedanken' });
      }
      if (!folders.some((f) => f.id === 'fld-kids' || f.name.includes('Kinder'))) {
        folders.push({ id: 'fld-kids', name: '🖍️ Kinder-Kunstwerke' });
      }
      const pages = parsed.pages.map((p) => ({
        ...p,
        paperMood: p.paperMood || ('ivory' as PapierStimmungId),
        paperPattern: p.paperPattern || ('dots' as PapierLineaturId),
        modus: p.modus || ('philosoph' as SkizzenModusId),
        linkedConversationId: p.linkedConversationId ?? null,
        myThoughts: p.myThoughts ?? '',
        aiReflection: p.aiReflection ?? '',
      }));
      const aktivesBlatt = pages.find((p) => p.id === parsed.activePageId) || pages[0];
      const geladenerSpeicher: SkizzenMappenSpeicher = {
        folders,
        pages,
        activeFolderId: aktivesBlatt.folderId,
        activePageId: aktivesBlatt.id,
      };
      this.spiegeleGedankenIndexAufOs(geladenerSpeicher);
      return geladenerSpeicher;
    } catch {
      return this.erstelleStartSpeicher();
    }
  }

  public speichern(store: SkizzenMappenSpeicher): SkizzenMappenSpeicher {
    try {
      window.localStorage.setItem(this.speicherSchluessel, JSON.stringify(store));
    } catch {
      try {
        const kompakt: SkizzenMappenSpeicher = {
          ...store,
          pages: store.pages.map((p, idx) =>
            idx < store.pages.length - 24 ? { ...p, previewDataUrl: null } : p
          ),
        };
        window.localStorage.setItem(this.speicherSchluessel, JSON.stringify(kompakt));
      } catch {}
    }
    this.spiegeleGedankenIndexAufOs(store);
    return store;
  }

  private spiegeleGedankenIndexAufOs(store: SkizzenMappenSpeicher): void {
    if (typeof window === 'undefined') return;
    try {
      const schlank = {
        folders: store.folders.map((f) => ({ id: f.id, name: f.name })),
        pages: store.pages.map((p) => ({
          id: p.id,
          title: p.title,
          folderId: p.folderId,
          updatedAt: p.updatedAt,
          modus: p.modus,
          linkedConversationId: p.linkedConversationId,
          myThoughts: p.myThoughts || '',
          aiReflection: p.aiReflection || '',
        })),
      };
      defaultOsZustandsClient.schreibe('user', 'skizzen-gedanken-index', schlank, Date.now());
    } catch {}
  }

  public blattAktualisieren(
    store: SkizzenMappenSpeicher,
    pageId: string,
    patch: Partial<SkizzenBlatt>
  ): SkizzenMappenSpeicher {
    return this.speichern({
      ...store,
      pages: store.pages.map((p) =>
        p.id === pageId ? { ...p, ...patch, updatedAt: Date.now() } : p
      ),
    });
  }

  /**
   * Aktualisiert ein Blatt direkt im Hintergrund-Speicher (z. B. wenn der Roller-Chat fertig gestreamt hat)
   */
  public hintergrundBlattPatch(
    pageId: string,
    patchFn: (blatt: SkizzenBlatt) => Partial<SkizzenBlatt> | null
  ): SkizzenBlatt | null {
    const store = this.laden();
    const ziel = store.pages.find((p) => p.id === pageId);
    if (!ziel) return null;
    const patch = patchFn(ziel);
    if (!patch) return ziel;
    const next = this.blattAktualisieren(store, pageId, patch);
    return next.pages.find((p) => p.id === pageId) || null;
  }

  public neuesBlattAnlegen(
    store: SkizzenMappenSpeicher,
    folderId = store.activeFolderId,
    stimmung: PapierStimmungId = 'ivory',
    lineatur: PapierLineaturId = 'dots',
    modus: SkizzenModusId = 'philosoph'
  ): { store: SkizzenMappenSpeicher; page: SkizzenBlatt } {
    const anzahl = store.pages.filter((p) => p.folderId === folderId).length + 1;
    const neu: SkizzenBlatt = {
      id: 'pg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      title: `Blatt ${anzahl}`,
      folderId,
      updatedAt: Date.now(),
      elements: [],
      bgDataUrl: null,
      bgLayout: null,
      paperMood: stimmung,
      paperPattern: lineatur,
      modus,
      linkedConversationId: null,
      myThoughts: '',
      aiReflection: '',
      previewDataUrl: null,
    };
    const next: SkizzenMappenSpeicher = {
      ...store,
      pages: [...store.pages, neu],
      activeFolderId: folderId,
      activePageId: neu.id,
    };
    return { store: this.speichern(next), page: neu };
  }

  public blattDuplizieren(
    store: SkizzenMappenSpeicher,
    pageId: string
  ): { store: SkizzenMappenSpeicher; page: SkizzenBlatt | null } {
    const quelle = store.pages.find((p) => p.id === pageId);
    if (!quelle) return { store, page: null };
    const kopie: SkizzenBlatt = {
      ...quelle,
      id: 'pg-' + Date.now() + '-dup',
      title: `${quelle.title} (Variante)`,
      linkedConversationId: null,
      updatedAt: Date.now(),
      elements: quelle.elements.map((el) => ({
        ...el,
        id: el.id + '-c',
        points: el.points.map((pt) => ({ ...pt })),
      })),
    };
    const next: SkizzenMappenSpeicher = {
      ...store,
      pages: [...store.pages, kopie],
      activeFolderId: kopie.folderId,
      activePageId: kopie.id,
    };
    return { store: this.speichern(next), page: kopie };
  }

  public blattInMappeVerschieben(
    store: SkizzenMappenSpeicher,
    pageId: string,
    zielFolderId: string
  ): SkizzenMappenSpeicher {
    if (!store.folders.some((f) => f.id === zielFolderId)) return store;
    const nextPages = store.pages.map((p) =>
      p.id === pageId ? { ...p, folderId: zielFolderId, updatedAt: Date.now() } : p
    );
    const activePage = nextPages.find((p) => p.id === store.activePageId) || nextPages[0];
    return this.speichern({
      ...store,
      pages: nextPages,
      activeFolderId: pageId === store.activePageId ? zielFolderId : activePage.folderId,
    });
  }

  public blattLoeschen(store: SkizzenMappenSpeicher, pageId: string): SkizzenMappenSpeicher {
    if (store.pages.length <= 1) {
      const einziges = store.pages[0];
      const geleert: SkizzenBlatt = {
        ...einziges,
        elements: [],
        bgDataUrl: null,
        bgLayout: null,
        linkedConversationId: null,
        myThoughts: '',
        aiReflection: '',
        previewDataUrl: null,
        updatedAt: Date.now(),
      };
      return this.speichern({ ...store, pages: [geleert], activePageId: geleert.id });
    }
    const ziel = store.pages.find((p) => p.id === pageId);
    const verbleibend = store.pages.filter((p) => p.id !== pageId);
    const ordnerRef = ziel?.folderId || store.activeFolderId;
    const gleicherOrdner = verbleibend.filter((p) => p.folderId === ordnerRef);
    const naechstesAktiv =
      store.activePageId === pageId
        ? gleicherOrdner[gleicherOrdner.length - 1] || verbleibend[verbleibend.length - 1]
        : verbleibend.find((p) => p.id === store.activePageId) || verbleibend[0];
    return this.speichern({
      ...store,
      pages: verbleibend,
      activeFolderId: naechstesAktiv.folderId,
      activePageId: naechstesAktiv.id,
    });
  }

  public mappeAnlegen(store: SkizzenMappenSpeicher, rohName: string): SkizzenMappenSpeicher {
    const clean = rohName.trim();
    if (!clean) return store;
    const folderId = 'fld-' + Date.now();
    const hatSymbol = (clean.codePointAt(0) ?? 0) > 0x2000;
    const folder: SkizzenMappe = { id: folderId, name: `${hatSymbol ? '' : '📁 '}${clean}` };
    const angelegt = this.neuesBlattAnlegen(
      { ...store, folders: [...store.folders, folder] },
      folderId
    );
    return angelegt.store;
  }

  public blaetterDurchsuchen(store: SkizzenMappenSpeicher, suchbegriff: string): SkizzenBlatt[] {
    const q = suchbegriff.trim().toLowerCase();
    if (!q) return store.pages;
    return store.pages.filter((p) => {
      if (p.title.toLowerCase().includes(q)) return true;
      if ((p.myThoughts || '').toLowerCase().includes(q)) return true;
      if ((p.aiReflection || '').toLowerCase().includes(q)) return true;
      return p.elements.some((el) => (el.text || '').toLowerCase().includes(q));
    });
  }
}

export const mappenVerwaltung = new MappenVerwaltung();
