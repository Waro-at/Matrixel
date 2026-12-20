/**
 * Deterministische Start-Schranke: Blockiert jeden Netzwerk-Sync, bis der lokale Tresor
 * (PC-SSD bzw. APK-IndexedDB) inkl. aktivem Chat vollständig geladen ist.
 */
export class LocalVaultBootGate {
  private ready = false;
  private readonly listeners = new Set<() => void>();

  public isReady(): boolean {
    return this.ready;
  }

  public markReady(): void {
    if (this.ready) return;
    this.ready = true;
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {}
    }
  }

  public resetForTests(): void {
    this.ready = false;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const defaultLocalVaultBootGate = new LocalVaultBootGate();
