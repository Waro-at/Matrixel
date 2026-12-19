import { defaultModelCapabilityRegistry } from '../models/ModelCapabilityRegistry';
import { modelRegistry, type MxModelEntry } from '../models/ModelRegistry';
import type { AbstraktesKiPult } from './AbstraktesKiPult';
import type {
  KiAnforderungsProfil,
  KiHardwareKontext,
  KiPultDiagnose,
  OllamaLaufzeitMetrik,
} from './KiAnforderungsProfil';

/**
 * Konstantenfreie OOP-Berater-Engine:
 * Bewertet jedes KI-Pult dynamisch anhand echter Laufzeit-Metriken (GPU-VRAM, Ollama-Bytegrößen,
 * laufender VRAM-Modelle und ModelCapabilityRegistry) – ohne einen einzigen festen Modellnamen.
 */
export class KiHardwareBeraterEngine {
  private findeOllamaMetrik(
    entry: MxModelEntry | null,
    hw: KiHardwareKontext
  ): OllamaLaufzeitMetrik | null {
    if (!entry || entry.source !== 'local') return null;
    const ziel = entry.modelId.toLowerCase();
    return (
      hw.ollamaModelle.find((m) => {
        const n = m.name.toLowerCase();
        return n === ziel || n.split(':')[0] === ziel.split(':')[0];
      }) || null
    );
  }

  private schaetzeModellVramGb(
    entry: MxModelEntry | null,
    metrik: OllamaLaufzeitMetrik | null
  ): number | null {
    if (!entry || entry.source !== 'local') return null;
    if (metrik && metrik.sizeBytes > 0) {
      const basisGb = metrik.sizeBytes / (1024 * 1024 * 1024);
      const kvZuschlag = entry.capability === 'embedding' ? 0.15 : 1.1;
      return Math.round((basisGb + kvZuschlag) * 10) / 10;
    }
    const match = /(d+(?:.d+)?)b/i.exec(entry.modelId);
    if (match) {
      const paramsB = Number(match[1]);
      return Math.round((paramsB * 0.65 + 1.0) * 10) / 10;
    }
    return null;
  }

  private pruefeCodeNeigung(entry: MxModelEntry, metrik: OllamaLaufzeitMetrik | null): boolean {
    const signatur = (entry.modelId + ' ' + entry.displayName + ' ' + (metrik?.family || '')).toLowerCase();
    return /coder|code|dev|starcoder/.test(signatur);
  }

  /**
   * Bewertet ein beliebiges Modell dynamisch für ein Anforderungsprofil (höher = passender).
   */
  public bewerteKandidat(
    entry: MxModelEntry,
    anforderung: KiAnforderungsProfil,
    hw: KiHardwareKontext
  ): number {
    if (anforderung.zwingendLokal && entry.source !== 'local') return -9999;

    if (anforderung.fachTyp === 'embedding-index') {
      if (entry.capability !== 'embedding') return -500;
      return entry.source === 'local' ? 200 : 80;
    }

    if (entry.capability === 'embedding') return -9999;

    if (anforderung.selectorCapability === 'image') {
      const istBild =
        entry.capability === 'image' ||
        defaultModelCapabilityRegistry.isImageGenerationModel(entry.modelId);
      return istBild ? 220 : -500;
    }

    if (entry.capability === 'image') return -500;

    let punkte = 50;
    const metrik = this.findeOllamaMetrik(entry, hw);
    const vramGb = this.schaetzeModellVramGb(entry, metrik);

    if (anforderung.bevorzugtNullEuroLokal) {
      punkte += entry.source === 'local' ? 75 : -25;
    } else if (anforderung.fachTyp === 'dirigent-reasoning') {
      punkte += entry.supportsThinking ? 45 : 15;
    }

    if (anforderung.brauchtVision) {
      const hatClip = metrik?.families.some((f) => /clip|vl|vision|mllama/i.test(f)) ?? false;
      punkte += entry.supportsVision || hatClip ? 80 : -90;
    }

    if (anforderung.fachTyp === 'code-architect' && this.pruefeCodeNeigung(entry, metrik)) {
      punkte += 65;
    }

    if (entry.source === 'local' && vramGb !== null && hw.vramGesamtGb > 0) {
      const maxIdealGb = hw.vramGesamtGb * (anforderung.idealMaxVramAnteil ?? 0.85);
      if (vramGb <= maxIdealGb) {
        punkte += 55;
        // Bevorzuge im erlaubten VRAM-Korridor kräftige, aber nicht überladene Modelle
        if (anforderung.fachTyp === 'fast-utility' || anforderung.fachTyp === 'speech-bridge') {
          punkte += vramGb <= Math.min(10, maxIdealGb) ? 25 : 0;
        } else {
          punkte += Math.min(30, Math.round(vramGb * 2.5));
        }
      } else if (vramGb <= hw.vramGesamtGb) {
        punkte += 15;
      } else {
        // Sprengt den GPU-VRAM -> CPU-RAM-Offload-Malus
        punkte -= 120;
      }
    }

    if (metrik && metrik.vramLoadedBytes > 0) {
      punkte += 20;
    }

    return punkte;
  }

  public findeBestesModellFuerAnforderung(
    anforderung: KiAnforderungsProfil,
    hw: KiHardwareKontext,
    nurLokal = false
  ): MxModelEntry | null {
    const alle = modelRegistry.query({
      source: nurLokal || anforderung.zwingendLokal ? 'local' : 'all',
      capability: anforderung.selectorCapability,
      includeEmbeddings: anforderung.includeEmbeddings,
    });
    let bester: MxModelEntry | null = null;
    let bestePunkte = -999;

    for (const k of alle) {
      const p = this.bewerteKandidat(k, anforderung, hw);
      if (p > bestePunkte) {
        bestePunkte = p;
        bester = k;
      }
    }
    return bestePunkte > 0 ? bester : null;
  }

  public diagnostizierePult(
    pult: AbstraktesKiPult,
    hw: KiHardwareKontext,
    t: (key: string, vars?: Record<string, string | number>) => string
  ): KiPultDiagnose {
    const aktivKey = pult.gibEffektivesModell();
    const entry = modelRegistry.resolveEntry(aktivKey);
    const metrik = this.findeOllamaMetrik(entry, hw);
    const vramGb = this.schaetzeModellVramGb(entry, metrik);
    const warmImVram = Boolean(metrik && metrik.vramLoadedBytes > 0);
    const istLokal = entry?.source === 'local';

    const besterLokal = this.findeBestesModellFuerAnforderung(
      pult.anforderung,
      hw,
      pult.anforderung.bevorzugtNullEuroLokal || pult.anforderung.zwingendLokal
    );

    if (pult.anforderung.zwingendLokal && !istLokal) {
      return {
        stufe: 'warnung',
        istLokal: false,
        warmImVram: false,
        geschaetztVramGb: null,
        statusText: t('settings.orchester.diag.mustBeLocal'),
        empfehlungModellKey: besterLokal?.key || null,
        empfehlungLabel: besterLokal?.displayName || null,
        empfehlungGrund: besterLokal ? t('settings.orchester.diag.switchLocalGuard') : null,
      };
    }

    if (istLokal && vramGb !== null && hw.vramGesamtGb > 0 && vramGb > hw.vramGesamtGb) {
      return {
        stufe: 'warnung',
        istLokal: true,
        warmImVram,
        geschaetztVramGb: vramGb,
        statusText: t('settings.orchester.diag.vramOverflow', {
          need: vramGb,
          have: hw.vramGesamtGb,
        }),
        empfehlungModellKey:
          besterLokal && besterLokal.key !== entry?.key ? besterLokal.key : null,
        empfehlungLabel:
          besterLokal && besterLokal.key !== entry?.key ? besterLokal.displayName : null,
        empfehlungGrund: t('settings.orchester.diag.fitsGpuBetter'),
      };
    }

    if (!istLokal && pult.anforderung.bevorzugtNullEuroLokal && besterLokal) {
      return {
        stufe: 'hinweis',
        istLokal: false,
        warmImVram: false,
        geschaetztVramGb: null,
        statusText: t('settings.orchester.diag.cloudCostsHint'),
        empfehlungModellKey: besterLokal.key,
        empfehlungLabel: besterLokal.displayName,
        empfehlungGrund: t('settings.orchester.diag.freeLocalReady'),
      };
    }

    if (istLokal) {
      const vramZusatz =
        vramGb !== null && hw.vramGesamtGb > 0
          ? t('settings.orchester.diag.localFitsVram', {
              need: vramGb,
              have: hw.vramGesamtGb,
            })
          : t('settings.orchester.diag.localZeroEuro');
      return {
        stufe: 'optimal',
        istLokal: true,
        warmImVram,
        geschaetztVramGb: vramGb,
        statusText: warmImVram ? '🔥 ' + vramZusatz : '✅ ' + vramZusatz,
        empfehlungModellKey: null,
        empfehlungLabel: null,
        empfehlungGrund: null,
      };
    }

    return {
      stufe: 'gut',
      istLokal: false,
      warmImVram: false,
      geschaetztVramGb: null,
      statusText: t('settings.orchester.diag.cloudReady'),
      empfehlungModellKey: null,
      empfehlungLabel: null,
      empfehlungGrund: null,
    };
  }

  /**
   * Berechnet eine harmonische Lokal-Besetzung ohne VRAM-Ping-Pong:
   * Bündelt Hintergrund-Berufe auf einen gemeinsamen GPU-passenden Stammsolisten
   * und ergänzt Code-/Embedding-Spezialisten nur, wenn vorhanden & passend.
   */
  public berechneHarmonischeLokalBesetzung(
    hauptberufe: AbstraktesKiPult[],
    hw: KiHardwareKontext
  ): Record<string, string> {
    const plan: Record<string, string> = {};
    const stammProfil = hauptberufe.find((h) => h.id === 'hb.bibliothekar')?.anforderung;
    const stammSolist = stammProfil
      ? this.findeBestesModellFuerAnforderung(stammProfil, hw, true)
      : null;

    for (const hb of hauptberufe) {
      if (!hb.anforderung.bevorzugtNullEuroLokal && !hb.anforderung.zwingendLokal) {
        continue;
      }
      if (
        stammSolist &&
        ['hb.bibliothekar', 'hb.gedaechtnis', 'hb.zoellner', 'hb.hausgeist', 'hb.stimme'].includes(
          hb.id
        )
      ) {
        plan[hb.id] = stammSolist.key;
        continue;
      }
      const spezialist = this.findeBestesModellFuerAnforderung(hb.anforderung, hw, true);
      if (spezialist) {
        plan[hb.id] = spezialist.key;
      }
    }
    return plan;
  }
}

export const defaultKiHardwareBerater = new KiHardwareBeraterEngine();
