import type {
  IOsSpeicherTreiber,
  OsSpeicherBereich,
  OsSpeicherPaket,
  OsTreiberKontext,
} from './IOsSpeicherTreiber';

const DB_NAME = 'matrixel_os_store_v1';
const DB_VERSION = 1;
const STORE_NAME = 'documents';

interface IndexedDbDatensatz<T = unknown> extends OsSpeicherPaket<T> {
  id: string;
}

/**
 * Asynchroner IndexedDB-Speichertreiber ohne 5-MB-Limit.
 * Dient auf Android-APK als primärer Offline-Speicher und auf Linux als schneller Spiegel.
 */
export class OsIndexedDbTreiber implements IOsSpeicherTreiber {
  public readonly treiberName = 'indexeddb';
  private dbVersprechen: Promise<IDBDatabase | null> | null = null;

  private baueId(
    bereich: OsSpeicherBereich,
    schluessel: string,
    kontext: OsTreiberKontext
  ): string {
    const owner = bereich === 'user' ? kontext.userId || 'walter' : bereich;
    return `${bereich}:${owner}:${schluessel}`;
  }

  private oeffneDb(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    if (this.dbVersprechen) return this.dbVersprechen;

    this.dbVersprechen = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          this.dbVersprechen = null;
          resolve(null);
        };
      } catch {
        this.dbVersprechen = null;
        resolve(null);
      }
    });

    return this.dbVersprechen;
  }

  public async lese<T>(
    bereich: OsSpeicherBereich,
    schluessel: string,
    kontext: OsTreiberKontext
  ): Promise<OsSpeicherPaket<T> | null> {
    const db = await this.oeffneDb();
    if (!db) return null;
    const id = this.baueId(bereich, schluessel, kontext);

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(id);
        req.onsuccess = () => {
          const res = req.result as IndexedDbDatensatz<T> | undefined;
          resolve(res && 'data' in res ? res : null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  public async schreibe<T>(
    bereich: OsSpeicherBereich,
    schluessel: string,
    daten: T,
    updatedAt: number,
    kontext: OsTreiberKontext
  ): Promise<boolean> {
    const db = await this.oeffneDb();
    if (!db) return false;
    const ownerId = bereich === 'user' ? kontext.userId || 'walter' : bereich;
    const satz: IndexedDbDatensatz<T> = {
      id: this.baueId(bereich, schluessel, kontext),
      key: schluessel,
      scope: bereich,
      ownerId,
      updatedAt,
      data: daten,
    };

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(satz);
        req.onsuccess = () => resolve(true);
        req.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  }

  public async loesche(
    bereich: OsSpeicherBereich,
    schluessel: string,
    kontext: OsTreiberKontext
  ): Promise<boolean> {
    const db = await this.oeffneDb();
    if (!db) return false;
    const id = this.baueId(bereich, schluessel, kontext);

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(id);
        req.onsuccess = () => resolve(true);
        req.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  }
}
