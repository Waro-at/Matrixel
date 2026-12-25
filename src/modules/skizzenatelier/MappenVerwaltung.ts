import { defaultOsZustandsClient } from '../../core/os/storage/OsZustandsClient';
import {
  MAPPEN_SPEICHER_SCHLUESSEL,
  type PapierLineaturId,
  type PapierStimmungId,
  type SkizzenBlatt,
  type SkizzenMappe,
  type SkizzenMappenSpeicher,
  type SkizzenModusId,
  type ZeichenElement,
} from './SkizzenModelle';

const OS_MAPPEN_STORE_KEY = 'skizzen-mappen-v2';
const LEGACY_MIGRIERT_FLAG = 'matrixel.whiteboard.notebooks.migrated.v2';

export class MappenVerwaltung {
  private readonly speicherSchluessel = MAPPEN_SPEICHER_SCHLUESSEL;
  private initialisiert = false;

  public constructor() {
    this.stelleHydrierungSicher();
  }

  private stelleHydrierungSicher(): void {
    if (this.initialisiert || typeof window === 'undefined') return;
    this.initialisiert = true;

    try {
      if (window.localStorage.getItem(LEGACY_MIGRIERT_FLAG) !== '1') {
        const legacyRaw = window.localStorage.getItem(this.speicherSchluessel);
        if (legacyRaw) {
          const parsed = JSON.parse(legacyRaw) as SkizzenMappenSpeicher;
          if (Array.isArray(parsed?.pages) && parsed.pages.length > 0) {
            const norm = this.normalisiereSpeicher(parsed);
            defaultOsZustandsClient.schreibe('user', OS_MAPPEN_STORE_KEY, norm, Date.now());
          }
        }
        window.localStorage.setItem(LEGACY_MIGRIERT_FLAG, '1');
        // Grossen 5-MB-Klotz aus localStorage entfernen, sobald sicher im OS-Store hinterlegt
        window.localStorage.removeItem(this.speicherSchluessel);
      }
    } catch {
      // Ignoriere WebStorage-Restriktionen
    }

    defaultOsZustandsClient.abonniereSchluessel('user', OS_MAPPEN_STORE_KEY, () => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('matrixel:sketch-store-restored'));
      }
    });

    void defaultOsZustandsClient.hydriereSchluessel('user', OS_MAPPEN_STORE_KEY).then(() => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('matrixel:sketch-store-restored'));
      }
    });
  }

  public erstelleStartSpeicher(): SkizzenMappenSpeicher {
    const f1: SkizzenMappe = { id: 'fld-philo', name: '🌿 Philosophie & Gedanken' };
    const f2: SkizzenMappe = { id: 'fld-ideas', name: '💡 Ideen & Unterwegs' };
    const f3: SkizzenMappe = { id: 'fld-arch', name: '🛠️ Architektur & Technik' };
    const f4: SkizzenMappe = { id: 'fld-kids', name: '🖍️ Kinder-Kunstwerke' };
    const p1: SkizzenBlatt = {
      id: `pg-${Date.now()}`,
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
    return { folders: [f1, f2, f3, f4], pages: [p1], activeFolderId: f1.id, activePageId: p1.id };
  }

  private wandleLegacyHintergrundInBildObjekt(p: SkizzenBlatt): SkizzenBlatt {
    if (!p.bgDataUrl) return p;
    const hatSchonBild = Array.isArray(p.elements) && p.elements.some((e) => e.tool === 'image' && e.imageDataUrl === p.bgDataUrl);
    if (hatSchonBild) {
      return { ...p, bgDataUrl: null, bgLayout: null };
    }
    const lay = p.bgLayout || { x: 40, y: 64, width: 720, height: 480 };
    const bildEl: ZeichenElement = {
      id: `img-legacy-${p.id}`,
      tool: 'image',
      color: '#38BDF8',
      width: 3,
      imageDataUrl: p.bgDataUrl,
      points: [
        { x: lay.x, y: lay.y },
        { x: lay.x + lay.width, y: lay.y + lay.height },
      ],
    };
    return {
      ...p,
      elements: [bildEl, ...(Array.isArray(p.elements) ? p.elements : [])],
      bgDataUrl: null,
      bgLayout: null,
    };
  }

  private normalisiereSpeicher(parsed: SkizzenMappenSpeicher): SkizzenMappenSpeicher {
    const folders = [...(Array.isArray(parsed.folders) ? parsed.folders : [])];
    if (!folders.some((f) => f.id === 'fld-philo' || f.name.includes('Philosophie'))) {
      folders.unshift({ id: 'fld-philo', name: '🌿 Philosophie & Gedanken' });
    }
    if (!folders.some((f) => f.id === 'fld-kids' || f.name.includes('Kinder'))) {
      folders.push({ id: 'fld-kids', name: '🖍️ Kinder-Kunstwerke' });
    }
    const pages = (Array.isArray(parsed.pages) ? parsed.pages : []).map((rawPage) => {
      const upgraded = this.wandleLegacyHintergrundInBildObjekt(rawPage);
      return {
        ...upgraded,
        elements: Array.isArray(upgraded.elements) ? upgraded.elements : [],
        paperMood: upgraded.paperMood || ('ivory' as PapierStimmungId),
        paperPattern: upgraded.paperPattern || ('dots' as PapierLineaturId),
        modus: upgraded.modus || ('philosoph' as SkizzenModusId),
        linkedConversationId: upgraded.linkedConversationId ?? null,
        myThoughts: upgraded.myThoughts ?? '',
        aiReflection: upgraded.aiReflection ?? '',
      };
    });
    if (pages.length === 0) return this.erstelleStartSpeicher();
    const aktivesBlatt = pages.find((p) => p.id === parsed.activePageId) || pages[0];
    return {
      folders,
      pages,
      activeFolderId: aktivesBlatt.folderId,
      activePageId: aktivesBlatt.id,
    };
  }

  public laden(): SkizzenMappenSpeicher {
    this.stelleHydrierungSicher();
    try {
      const osPaket = defaultOsZustandsClient.leseSynchron<SkizzenMappenSpeicher>('user', OS_MAPPEN_STORE_KEY);
      const osDok = osPaket?.data;
      if (osDok && Array.isArray(osDok.pages) && osDok.pages.length > 0) {
        const geladenerSpeicher = this.normalisiereSpeicher(osDok);
        this.spiegeleGedankenIndexAufOs(geladenerSpeicher);
        return geladenerSpeicher;
      }

      if (typeof window !== 'undefined') {
        const raw = window.localStorage.getItem(this.speicherSchluessel);
        if (raw) {
          const parsed = JSON.parse(raw) as SkizzenMappenSpeicher;
          if (Array.isArray(parsed?.pages) && parsed.pages.length > 0) {
            const norm = this.normalisiereSpeicher(parsed);
            defaultOsZustandsClient.schreibe('user', OS_MAPPEN_STORE_KEY, norm, Date.now());
            return norm;
          }
        }
      }
      return this.erstelleStartSpeicher();
    } catch {
      return this.erstelleStartSpeicher();
    }
  }

  public speichern(store: SkizzenMappenSpeicher): SkizzenMappenSpeicher {
    const norm = this.normalisiereSpeicher(store);
    const now = Date.now();
    defaultOsZustandsClient.schreibe('user', OS_MAPPEN_STORE_KEY, norm, now);
    this.spiegeleGedankenIndexAufOs(norm);
    return norm;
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
    const next: SkizzenMappenSpeicher = {
      ...store,
      pages: store.pages.map((p) => (p.id === pageId ? { ...p, ...patch, updatedAt: Date.now() } : p)),
    };
    return this.speichern(next);
  }

  public hintergrundBlattPatch(
    pageId: string,
    updater: (blatt: SkizzenBlatt) => Partial<SkizzenBlatt>
  ): boolean {
    const store = this.laden();
    const ziel = store.pages.find((p) => p.id === pageId);
    if (!ziel) return false;
    const patch = updater(ziel);
    this.blattAktualisieren(store, pageId, patch);
    return true;
  }

  public neuesBlattAnlegen(
    store: SkizzenMappenSpeicher,
    folderId: string,
    paperMood: PapierStimmungId = 'ivory',
    paperPattern: PapierLineaturId = 'dots',
    modus: SkizzenModusId = 'philosoph'
  ): { store: SkizzenMappenSpeicher; page: SkizzenBlatt } {
    const countInFolder = store.pages.filter((p) => p.folderId === folderId).length;
    const page: SkizzenBlatt = {
      id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: `Blatt ${countInFolder + 1}`,
      folderId,
      updatedAt: Date.now(),
      elements: [],
      bgDataUrl: null,
      paperMood,
      paperPattern,
      modus,
      linkedConversationId: null,
      myThoughts: '',
      aiReflection: '',
      previewDataUrl: null,
    };
    const next: SkizzenMappenSpeicher = {
      ...store,
      pages: [...store.pages, page],
      activeFolderId: folderId,
      activePageId: page.id,
    };
    return { store: this.speichern(next), page };
  }

  public blattDuplizieren(
    store: SkizzenMappenSpeicher,
    pageId: string
  ): { store: SkizzenMappenSpeicher; page: SkizzenBlatt | null } {
    const orig = store.pages.find((p) => p.id === pageId);
    if (!orig) return { store, page: null };
    const copy: SkizzenBlatt = {
      ...orig,
      id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: `${orig.title} (Kopie)`,
      updatedAt: Date.now(),
      elements: orig.elements.map((el) => ({
        ...el,
        id: `${el.id}-cp`,
        points: el.points.map((pt) => ({ ...pt })),
      })),
    };
    const next: SkizzenMappenSpeicher = {
      ...store,
      pages: [...store.pages, copy],
      activeFolderId: copy.folderId,
      activePageId: copy.id,
    };
    return { store: this.speichern(next), page: copy };
  }

  public blattInMappeVerschieben(
    store: SkizzenMappenSpeicher,
    pageId: string,
    zielFolderId: string
  ): SkizzenMappenSpeicher {
    if (!store.folders.some((f) => f.id === zielFolderId)) return store;
    const next: SkizzenMappenSpeicher = {
      ...store,
      pages: store.pages.map((p) =>
        p.id === pageId ? { ...p, folderId: zielFolderId, updatedAt: Date.now() } : p
      ),
      activeFolderId: store.activePageId === pageId ? zielFolderId : store.activeFolderId,
    };
    return this.speichern(next);
  }

  public blattLoeschen(store: SkizzenMappenSpeicher, pageId: string): SkizzenMappenSpeicher {
    const uebrig = store.pages.filter((p) => p.id !== pageId);
    if (uebrig.length === 0) {
      const neu = this.neuesBlattAnlegen(
        { ...store, pages: [] },
        store.activeFolderId,
        'ivory',
        'dots',
        'philosoph'
      );
      return neu.store;
    }
    const gleichesFach = uebrig.filter((p) => p.folderId === store.activeFolderId);
    const ersatz =
      store.activePageId === pageId
        ? gleichesFach[gleichesFach.length - 1] || uebrig[uebrig.length - 1]
        : uebrig.find((p) => p.id === store.activePageId) || uebrig[0];
    return this.speichern({
      ...store,
      pages: uebrig,
      activePageId: ersatz.id,
      activeFolderId: ersatz.folderId,
    });
  }

  public mappeAnlegen(store: SkizzenMappenSpeicher, rohName: string): SkizzenMappenSpeicher {
    const clean = rohName.trim();
    if (!clean) return store;
    const folderId = `fld-${Date.now()}`;
    const hatSymbol = /^[\p{Emoji}]/u.test(clean);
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
    return store.pages.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        (p.myThoughts || '').toLowerCase().includes(q) ||
        (p.aiReflection || '').toLowerCase().includes(q) ||
        p.elements.some((el) => (el.text || '').toLowerCase().includes(q))
    );
  }
}

export const mappenVerwaltung = new MappenVerwaltung();
