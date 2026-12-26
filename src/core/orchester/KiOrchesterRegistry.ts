import { loadDefaultAi, saveDefaultAi } from '../../constants/defaultAi';
import type { VisionTargetConfig } from '../../constants/visionRouter';
import type { AppSettings, EngineProfile } from '../../types/chat';
import { defaultAppRegistry } from '../apps/AppRegistry';
import { defaultLaufzeitAppLoader, type ServerLaufzeitAppInfo } from '../apps/LaufzeitAppLoader';
import { defaultModelCapabilityRegistry } from '../models/ModelCapabilityRegistry';
import { modelRegistry } from '../models/ModelRegistry';
import { defaultOsZustandsClient } from '../os/storage/OsZustandsClient';
import {
  AbstraktesKiPult,
  KI_PULT_INHERIT,
  KiHauptberufPult,
  KiStationsPult,
  KiSteckdosenAppPult,
  type KiPultSpeicherAdapter,
} from './AbstraktesKiPult';
import type { KiAnforderungsProfil, KiBaugruppenId } from './KiAnforderungsProfil';
import { defaultKiHardwareBerater } from './KiHardwareBeraterEngine';
import { baueKiOrchesterKatalog } from './KiOrchesterKatalog';
import { defaultOsKiOrchesterClient } from './OsKiOrchesterClient';

const SSD_ORCHESTER_KEY = 'ki-orchester-pulte-v1';

export interface KiLiveSyncBridge {
  settings: AppSettings;
  profiles: EngineProfile[];
  visionTarget: VisionTargetConfig;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onUpdateVisionTarget: (provider: string, model: string) => void;
  onSetDefaultAi?: (providerId: string, model: string) => void;
}

/**
 * Zentrale OOP-Registry des Matrixel-KI-Orchesters (Single Source of Truth):
 * - Hält alle 8 Hauptberufe, 31 Einzel-Stationen & alle dynamisch entdeckten Steckdosen-Apps.
 * - Persistiert benutzerbezogen auf der Linux-SSD (.os-state).
 * - Synchronisiert jede Änderung live mit den echten System-Kanälen (0 tote Attrappen!).
 */
export class KiOrchesterRegistry {
  private zuweisungen: Record<string, string> = {};
  private readonly hauptberufe: KiHauptberufPult[];
  private readonly kernStationen: KiStationsPult[];
  private laufzeitApps: ServerLaufzeitAppInfo[] = [];
  private steckdosenPulte: KiSteckdosenAppPult[] = [];
  private readonly listeners = new Set<() => void>();
  private liveBridge: KiLiveSyncBridge | null = null;
  private hydriert = false;

  private readonly adapter: KiPultSpeicherAdapter = {
    leseRoheWahl: (pultId: string) => this.leseRoheWahlIntern(pultId),
    schreibeRoheWahl: (pultId: string, wert: string) => this.schreibeRoheWahlIntern(pultId, wert),
    gibSystemFallbackModell: (anforderung: KiAnforderungsProfil) =>
      this.ermittleSystemFallback(anforderung),
    formatiereModellAnzeige: (modellKey: string) => modelRegistry.formatLabel(modellKey, 'Auto'),
  };

  public constructor() {
    const katalog = baueKiOrchesterKatalog(this.adapter);
    this.hauptberufe = katalog.hauptberufe;
    this.kernStationen = katalog.stationen;

    if (typeof window !== 'undefined') {
      defaultOsZustandsClient.abonniereSchluessel('user', SSD_ORCHESTER_KEY, () => {
        this.ladeAusSsd();
      });
      defaultAppRegistry.subscribe(() => {
        this.baueSteckdosenPulteNeu();
        this.notify();
      });
      modelRegistry.subscribe(() => {
        const hauptRoh = this.zuweisungen['st.chat.haupt'] || this.zuweisungen['hb.dirigent'];
        if (hauptRoh && hauptRoh !== KI_PULT_INHERIT && hauptRoh !== 'auto') {
          const entry = modelRegistry.resolveEntry(hauptRoh);
          if (entry) {
            let healedAlias = false;
            for (const k of ['hb.dirigent', 'st.chat.haupt'] as const) {
              if (this.zuweisungen[k] && this.zuweisungen[k] !== entry.key && /^gemini-4-/i.test(this.zuweisungen[k])) {
                this.zuweisungen[k] = entry.key;
                healedAlias = true;
              }
            }
            if (healedAlias) this.speichereInSsd();
            const curDef = loadDefaultAi();
            if (!curDef || curDef.providerId !== entry.profileId || curDef.model !== entry.selectModelId) {
              saveDefaultAi(entry.profileId, entry.selectModelId);
              this.liveBridge?.onSetDefaultAi?.(entry.profileId, entry.selectModelId);
            }
          }
        }
        this.notify();
      });
    }
    this.baueSteckdosenPulteNeu();
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const l of this.listeners) l();
  }

  private stelleHydrierungSicher(): void {
    if (this.hydriert || typeof window === 'undefined') return;
    this.hydriert = true;
    void defaultOsZustandsClient.hydriereSchluessel('user', SSD_ORCHESTER_KEY);
    this.ladeAusSsd();
  }

  private ladeAusSsd(): void {
    const dok = defaultOsZustandsClient.leseSynchron<Record<string, string>>(
      'user',
      SSD_ORCHESTER_KEY
    );
    if (dok && dok.data && typeof dok.data === 'object') {
      this.zuweisungen = { ...dok.data };
      this.notify();
    }
  }

  private speichereInSsd(): void {
    if (typeof window === 'undefined') return;
    defaultOsZustandsClient.schreibe('user', SSD_ORCHESTER_KEY, { ...this.zuweisungen });
  }

  public verbindeLiveSettings(bridge: KiLiveSyncBridge): void {
    this.stelleHydrierungSicher();
    this.liveBridge = bridge;
  }

  public async aktualisiereLaufzeitApps(): Promise<void> {
    try {
      const res = await defaultLaufzeitAppLoader.ladeListe();
      if (Array.isArray(res.apps)) {
        this.laufzeitApps = res.apps;
        this.baueSteckdosenPulteNeu();
        this.notify();
      }
    } catch {
      // Offline/Test-Schutz
    }
  }

  private baueSteckdosenPulteNeu(): void {
    const hbHausgeist = this.hauptberufe.find((h) => h.id === 'hb.hausgeist') || this.hauptberufe[0];
    const hbStimme = this.hauptberufe.find((h) => h.id === 'hb.stimme') || hbHausgeist;
    const gesehen = new Set<string>();
    const liste: KiSteckdosenAppPult[] = [];

    for (const reg of defaultAppRegistry.gibAlle()) {
      const id = reg.manifest.id;
      if (!id || gesehen.has(id)) continue;
      gesehen.add(id);
      const eltern = /stimme|apo|audio|wecker/i.test(id) ? hbStimme : hbHausgeist;
      liste.push(
        new KiSteckdosenAppPult(
          {
            appId: id,
            icon: reg.manifest.icon || '🔌',
            titel: reg.manifest.titel || id,
            beschreibung: reg.manifest.beschreibung || 'Steckdosen-App',
          },
          eltern,
          this.adapter
        )
      );
    }

    for (const srv of this.laufzeitApps) {
      if (!srv.id || gesehen.has(srv.id)) continue;
      gesehen.add(srv.id);
      const eltern = /stimme|apo|audio|wecker/i.test(srv.id) ? hbStimme : hbHausgeist;
      liste.push(
        new KiSteckdosenAppPult(
          {
            appId: srv.id,
            icon: srv.icon || '🔌',
            titel: srv.titel || srv.id,
            beschreibung: srv.beschreibung || '~/Matrixel/apps/' + srv.id,
          },
          eltern,
          this.adapter
        )
      );
    }

    this.steckdosenPulte = liste;
  }

  private leseRoheWahlIntern(pultId: string): string {
    this.stelleHydrierungSicher();
    const direkt = this.zuweisungen[pultId];
    if (direkt && direkt !== KI_PULT_INHERIT) return direkt;

    // Nahtlose Übernahme bestehender System-Einstellungen (0 Datenverlust!)
    const b = this.liveBridge;
    if (!b) return KI_PULT_INHERIT;

    if (pultId === 'hb.gedaechtnis' && b.settings.utilityModel && b.settings.utilityModel !== 'auto') {
      return b.settings.utilityModel;
    }
    if (pultId === 'hb.zoellner' && b.settings.searchGuardModel && b.settings.searchGuardModel !== 'auto') {
      return b.settings.searchGuardModel;
    }
    if (
      pultId === 'hb.baumeister' &&
      b.settings.workbenchMaintenanceModel &&
      b.settings.workbenchMaintenanceModel !== 'auto'
    ) {
      return b.settings.workbenchMaintenanceModel;
    }
    if (pultId === 'st.atelier.vision' && b.visionTarget.provider && b.visionTarget.model) {
      return b.visionTarget.provider === 'gemini'
        ? b.visionTarget.model
        : b.visionTarget.provider + '::' + b.visionTarget.model;
    }
    return KI_PULT_INHERIT;
  }

  private schreibeRoheWahlIntern(pultId: string, wert: string): void {
    this.stelleHydrierungSicher();
    if (!wert || wert === KI_PULT_INHERIT) {
      delete this.zuweisungen[pultId];
    } else {
      this.zuweisungen[pultId] = wert;
    }
    this.speichereInSsd();
    this.synchronisiereAnEchteSystemKanaele(pultId, wert);
    this.notify();
  }

  private synchronisiereAnEchteSystemKanaele(pultId: string, wert: string): void {
    const b = this.liveBridge;
    const aktivWert = !wert || wert === KI_PULT_INHERIT ? 'auto' : wert;

    if (pultId === 'hb.dirigent' || pultId === 'st.chat.haupt') {
      if (aktivWert !== 'auto') {
        const entry = modelRegistry.resolveEntry(aktivWert);
        if (entry) {
          saveDefaultAi(entry.profileId, entry.selectModelId);
          b?.onSetDefaultAi?.(entry.profileId, entry.selectModelId);
        }
      }
    }

    if (!b) return;

    if (pultId === 'hb.gedaechtnis' || pultId === 'st.mem.ebene2') {
      b.onUpdateSettings({
        utilityModel: aktivWert,
        lastCustomUtilityModel: aktivWert !== 'auto' ? aktivWert : b.settings.lastCustomUtilityModel,
      });
    }

    if (pultId === 'hb.zoellner' || pultId === 'st.zoellner.suche') {
      b.onUpdateSettings({
        searchGuardModel: aktivWert,
        lastCustomSearchGuardModel:
          aktivWert !== 'auto' ? aktivWert : b.settings.lastCustomSearchGuardModel,
      });
    }

    if (pultId === 'hb.baumeister' || pultId === 'st.code.werkbank') {
      b.onUpdateSettings({
        workbenchMaintenanceModel: aktivWert,
        lastCustomWbMaintModel:
          aktivWert !== 'auto' ? aktivWert : b.settings.lastCustomWbMaintModel,
      });
    }

    if (pultId === 'st.atelier.vision') {
      if (aktivWert === 'auto') {
        b.onUpdateVisionTarget('', '');
      } else if (aktivWert.startsWith('ollama::')) {
        b.onUpdateVisionTarget('ollama', aktivWert.slice('ollama::'.length));
      } else if (aktivWert.startsWith('lmstudio::')) {
        b.onUpdateVisionTarget('lmstudio', aktivWert.slice('lmstudio::'.length));
      } else {
        b.onUpdateVisionTarget('gemini', aktivWert);
      }
    }
  }

  private ermittleSystemFallback(anforderung: KiAnforderungsProfil): string {
    const hw = defaultOsKiOrchesterClient.gibHardwareKontext();

    if (anforderung.selectorCapability === 'image') {
      const bestImg = defaultKiHardwareBerater.findeBestesModellFuerAnforderung(anforderung, hw);
      if (bestImg) return bestImg.key;
      return defaultModelCapabilityRegistry.resolvePreferredImageGenModel(null);
    }

    if (
      anforderung.zwingendLokal ||
      anforderung.bevorzugtNullEuroLokal ||
      anforderung.includeEmbeddings
    ) {
      const bestLocal = defaultKiHardwareBerater.findeBestesModellFuerAnforderung(
        anforderung,
        hw,
        anforderung.zwingendLokal || anforderung.bevorzugtNullEuroLokal
      );
      if (bestLocal) return bestLocal.key;
    }

    const defAi = loadDefaultAi();
    if (defAi && !anforderung.zwingendLokal) {
      const prefix =
        defAi.providerId === 'ollama-local'
          ? 'ollama::'
          : defAi.providerId === 'openai-local'
          ? 'lmstudio::'
          : '';
      const resolved = modelRegistry.resolveEntry(prefix + defAi.model);
      if (resolved) return resolved.key;
    }

    const b = this.liveBridge;
    if (b && !anforderung.zwingendLokal) {
      const activeProf =
        b.profiles.find((p) => p.id === b.settings.activeProfileId) || b.profiles[0];
      if (activeProf) {
        const key =
          activeProf.provider === 'ollama'
            ? 'ollama::' + activeProf.selectedModel
            : activeProf.provider === 'gemini'
            ? activeProf.selectedModel
            : 'lmstudio::' + activeProf.selectedModel;
        const resolved = modelRegistry.resolveEntry(key);
        if (resolved) return resolved.key;
      }
    }

    const irgendeinPassendes = defaultKiHardwareBerater.findeBestesModellFuerAnforderung(
      anforderung,
      hw
    );
    return irgendeinPassendes?.key || '';
  }

  public gibHauptberufe(): KiHauptberufPult[] {
    return this.hauptberufe;
  }

  public gibStationenFuerHauptberuf(hauptberufId: string): KiStationsPult[] {
    return this.kernStationen.filter((s) => s.hauptberuf.id === hauptberufId);
  }

  public gibSteckdosenAppPulte(): KiSteckdosenAppPult[] {
    return this.steckdosenPulte;
  }

  public gibAllePulte(): AbstraktesKiPult[] {
    return [...this.hauptberufe, ...this.kernStationen, ...this.steckdosenPulte];
  }

  public gibPult(pultId: string): AbstraktesKiPult | undefined {
    return this.gibAllePulte().find((p) => p.id === pultId);
  }

  public gibEffektivesModell(pultId: string): string {
    const pult = this.gibPult(pultId);
    if (pult) return pult.gibEffektivesModell();
    const fallbackHb = this.hauptberufe[0];
    return fallbackHb ? fallbackHb.gibEffektivesModell() : '';
  }

  public gibGruppierteCockpitBaugruppen(): Array<{
    id: KiBaugruppenId;
    hauptberuf: KiHauptberufPult;
    stationen: KiStationsPult[];
  }> {
    const gruppen = this.hauptberufe.map((hb) => ({
      id: hb.baugruppe,
      hauptberuf: hb,
      stationen: this.gibStationenFuerHauptberuf(hb.id),
    }));

    if (this.steckdosenPulte.length > 0) {
      const hausgeist =
        this.hauptberufe.find((h) => h.id === 'hb.hausgeist') || this.hauptberufe[0];
      gruppen.push({
        id: 'steckdosen',
        hauptberuf: hausgeist,
        stationen: this.steckdosenPulte,
      });
    }
    return gruppen;
  }

  public wendeBesetzungsPlanAn(plan: Record<string, string>): void {
    for (const [pultId, modellKey] of Object.entries(plan)) {
      const pult = this.gibPult(pultId);
      if (pult && modellKey) {
        pult.setzeWahl(modellKey);
      }
    }
  }
}

export const defaultKiOrchesterRegistry = new KiOrchesterRegistry();
