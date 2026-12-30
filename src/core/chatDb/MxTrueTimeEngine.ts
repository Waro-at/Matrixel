import crypto from 'node:crypto';
import fs from 'node:fs';

export type MxTimeState = 0 | 1 | 2; // 0 = vorläufig/offline, 1 = chronologisch eingeordnet, 2 = echtzeit-geeicht

export interface MxTimestampSample {
  timestampMs: number;
  monotonicMs: number;
  bootId: string;
  timeState: MxTimeState;
}

export interface UncalibratedBlockRow {
  blockId: string;
  rawTimestampMs: number;
  monotonicMs: number | null;
  bootId: string | null;
  blockSeq: number;
}

/**
 * Unbestechliche Matrixel-Zeitquelle:
 * 1. Geeichte Echtzeit (Internet/HTTPS-Date, 1-TB-Pi oder verifizierter Kernel-NTP-Lock) + CLOCK_MONOTONIC.
 * 2. Offline-Notnagel: Systemuhr nur falls > T_floor, sonst T_floor + Monotonic.
 * 3. Bei Echtzeit-Kontakt: Exakte Monotonic-Rückrechnung oder proportionale Einordnung (z. B. 2097..2099 -> T_floor..T_now).
 */
export class MxTrueTimeEngine {
  public static readonly MIN_VALID_EPOCH_MS = 1_700_000_000_000; // Nov 2023
  public static readonly MAX_VALID_EPOCH_MS = 4_102_444_800_000; // Jan 2100 (Guard gegen Zukunfts-Epochen)

  public readonly bootId: string;
  private calibratedBaseRealMs: number | null = null;
  private calibratedBaseMonoMs: number | null = null;
  private lastIssuedMs = 0;

  public constructor() {
    this.bootId = MxTrueTimeEngine.readLinuxBootId();
    this.tryCalibrateFromLinuxKernelNtp();
  }

  public static monotonicNowMs(): number {
    return Number(process.hrtime.bigint() / 1_000_000n);
  }

  private static readLinuxBootId(): string {
    try {
      return fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
    } catch {
      return `proc-${crypto.randomBytes(6).toString('hex')}`;
    }
  }

  /** Prüft lokal auf Linux via /run/systemd/timesync/synchronized, ob echter NTP-Lock anliegt. */
  public tryCalibrateFromLinuxKernelNtp(): boolean {
    try {
      if (fs.existsSync('/run/systemd/timesync/synchronized')) {
        this.calibrateWithTrueTime(Date.now());
        return true;
      }
    } catch {}
    return false;
  }

  /** Eicht die Uhr mit bestätigter Server-/Internet-Echtzeit (z. B. HTTPS Date-Header + RTT/2 oder Pi-Sync). */
  public calibrateWithTrueTime(trueRealTimeMs: number, rttMs = 0): void {
    if (
      !Number.isFinite(trueRealTimeMs) ||
      trueRealTimeMs < MxTrueTimeEngine.MIN_VALID_EPOCH_MS ||
      trueRealTimeMs > MxTrueTimeEngine.MAX_VALID_EPOCH_MS
    ) {
      return;
    }
    const mono = MxTrueTimeEngine.monotonicNowMs();
    this.calibratedBaseRealMs = Math.round(trueRealTimeMs + Math.max(0, rttMs) / 2);
    this.calibratedBaseMonoMs = mono;
  }

  /** Extrahiert aus jedem beliebigen HTTPS-Response-Header kostenlose Echtzeit. */
  public observeHttpDateHeader(dateHeader: string | null | undefined, rttMs = 0): boolean {
    if (!dateHeader) return false;
    const parsed = Date.parse(dateHeader);
    if (
      !Number.isFinite(parsed) ||
      parsed < MxTrueTimeEngine.MIN_VALID_EPOCH_MS ||
      parsed > MxTrueTimeEngine.MAX_VALID_EPOCH_MS
    ) {
      return false;
    }
    this.calibrateWithTrueTime(parsed, rttMs);
    return true;
  }

  public isCalibrated(): boolean {
    return this.calibratedBaseRealMs !== null && this.calibratedBaseMonoMs !== null;
  }

  /** Liefert aktuellen Zeitstempel nach Walters Notfall-Hierarchie. */
  public now(lastCalibratedFloorMs: number): MxTimestampSample {
    const mono = MxTrueTimeEngine.monotonicNowMs();
    const safeFloor =
      Number.isFinite(lastCalibratedFloorMs) && lastCalibratedFloorMs <= MxTrueTimeEngine.MAX_VALID_EPOCH_MS
        ? lastCalibratedFloorMs
        : 0;

    if (this.calibratedBaseRealMs !== null && this.calibratedBaseMonoMs !== null) {
      const realNow = Math.max(
        safeFloor + 1,
        this.lastIssuedMs + 1,
        this.calibratedBaseRealMs + (mono - this.calibratedBaseMonoMs)
      );
      this.lastIssuedMs = realNow;
      return { timestampMs: realNow, monotonicMs: mono, bootId: this.bootId, timeState: 2 };
    }

    // Offline ohne Echtzeit: Systemuhr NUR wenn > safeFloor und <= Jahr 2100, sonst Floor + Fortschritt
    const rawSys = Date.now();
    const sysNow = rawSys <= MxTrueTimeEngine.MAX_VALID_EPOCH_MS ? rawSys : MxTrueTimeEngine.MIN_VALID_EPOCH_MS;
    const fallback = sysNow > safeFloor ? sysNow : safeFloor + 1;
    const provisional = Math.max(fallback, this.lastIssuedMs + 1);
    this.lastIssuedMs = provisional;
    return { timestampMs: provisional, monotonicMs: mono, bootId: this.bootId, timeState: 0 };
  }

  /**
   * Ordnet ungeeichte Offline-Blöcke (z. B. 1970 oder 2097..2099) bei Echtzeit-Kontakt
   * exakt (gleiche Boot-ID via Monotonic) oder proportional (fremde Boot-ID) in (floorMs .. trueNowMs) ein.
   */
  public computeRebasedTimestamps(
    rows: UncalibratedBlockRow[],
    floorMs: number,
    trueNowMs: number
  ): Array<{ blockId: string; healedTimestampMs: number; newState: MxTimeState }> {
    if (rows.length === 0) return [];
    const monoNow = MxTrueTimeEngine.monotonicNowMs();
    const safeStart = Math.min(floorMs + 1, trueNowMs - 1);
    const safeEnd = Math.max(safeStart, trueNowMs - 1);
    const windowSpan = Math.max(1, safeEnd - safeStart);

    const rawMin = Math.min(...rows.map((r) => r.rawTimestampMs));
    const rawMax = Math.max(...rows.map((r) => r.rawTimestampMs));
    const rawSpan = rawMax - rawMin;

    let prevTs = floorMs;
    return rows.map((row, idx) => {
      // Fall A: Gleiche Boot-Session -> exakte Millisekunden-Rückrechnung über CLOCK_MONOTONIC!
      if (row.bootId === this.bootId && row.monotonicMs !== null && row.monotonicMs <= monoNow) {
        const exact = trueNowMs - (monoNow - row.monotonicMs);
        const clamped = Math.min(safeEnd, Math.max(prevTs + 1, exact));
        prevTs = clamped;
        return { blockId: row.blockId, healedTimestampMs: clamped, newState: 2 as MxTimeState };
      }

      // Fall B: Neustart dazwischen & Uhr stand falsch (z. B. 2097 -> 2099):
      // Proportionale Abbildung in [safeStart .. safeEnd] unter 100 % Erhalt der relativen Abstände & Reihenfolge!
      const ratio = rawSpan > 0
        ? (row.rawTimestampMs - rawMin) / rawSpan
        : (idx + 1) / (rows.length + 1);
      const mapped = Math.round(safeStart + ratio * windowSpan);
      const monotonicSafe = Math.min(safeEnd, Math.max(prevTs + 1, mapped));
      prevTs = monotonicSafe;
      return { blockId: row.blockId, healedTimestampMs: monotonicSafe, newState: 1 as MxTimeState };
    });
  }
}
