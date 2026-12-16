import fs from 'fs';
import path from 'path';

export interface ArchitectureCandidateFile {
  filePath: string;
  content: string;
}

export interface ArchitectureViolation {
  filePath: string;
  line: number;
  column: number;
  code: 'ARCH001' | 'ARCH002' | 'ARCH003' | 'ARCH004';
  message: string;
}

export interface ArchitectureCheckResult {
  ok: boolean;
  violations: ArchitectureViolation[];
  formattedReport: string;
  warnings?: string[];
  formattedWarnings?: string;
}

/**
 * Objektorientierter Architektur-Türsteher im Trockendock (Einweg-Ratsche gegen Monolithen).
 * Erzwingt mechanisch das Uhrmacher-Gesetz:
 *  - ARCH001: Neue Code-Dateien dürfen max. 450 Zeilen haben.
 *  - ARCH002: Bestehende Dateien > 600 Zeilen unterliegen der Einweg-Ratsche (dürfen schrumpfen,
 *             aber max. +5 Zeilen für 1 Import + 1 Aufruf wachsen).
 *  - ARCH003: Neue Props-Interfaces dürfen max. 16 Einzel-Props haben (OOP-Objekt statt Prop-Drilling!).
 */
export class ArchitectureGuard {
  private readonly maxNewFileLines: number;
  private readonly monolithThresholdLines: number;
  private readonly maxMonolithWiringDelta: number;
  private readonly maxPropsPerInterface: number;

  constructor(opts?: {
    maxNewFileLines?: number;
    monolithThresholdLines?: number;
    maxMonolithWiringDelta?: number;
    maxPropsPerInterface?: number;
  }) {
    this.maxNewFileLines = opts?.maxNewFileLines ?? 450;
    this.monolithThresholdLines = opts?.monolithThresholdLines ?? 600;
    this.maxMonolithWiringDelta = opts?.maxMonolithWiringDelta ?? 5;
    this.maxPropsPerInterface = opts?.maxPropsPerInterface ?? 16;
  }

  private isCodeFile(relPath: string): boolean {
    if (relPath.endsWith('.generated.ts') || relPath.endsWith('.d.ts')) return false;
    return /\.(ts|tsx|js|jsx|css)$/i.test(relPath);
  }

  private countLines(text: string): number {
    if (!text) return 0;
    return text.split(/\r?\n/).length;
  }

  private checkExcessivePropsInterfaces(
    relPath: string,
    originalContent: string | null,
    nextContent: string
  ): ArchitectureViolation[] {
    if (!/\.(ts|tsx)$/i.test(relPath)) return [];
    const violations: ArchitectureViolation[] = [];
    const interfaceRe = /export\s+interface\s+(\w*Props)\s*\{([\s\S]*?)\n\}/g;
    let match: RegExpExecArray | null;
    while ((match = interfaceRe.exec(nextContent)) !== null) {
      const ifaceName = match[1];
      const body = match[2];
      // Altbestand tolerieren, sofern er nicht weiter aufgebläht wird
      if (originalContent && originalContent.includes(`interface ${ifaceName}`)) {
        const oldRe = new RegExp(`interface\\s+${ifaceName}\\s*\\{([\\s\\S]*?)\\n\\}`);
        const oldMatch = oldRe.exec(originalContent);
        if (oldMatch) {
          const oldPropCount = this.countInterfaceFields(oldMatch[1]);
          const newPropCount = this.countInterfaceFields(body);
          if (newPropCount <= oldPropCount) continue;
        }
      }
      const propCount = this.countInterfaceFields(body);
      if (propCount > this.maxPropsPerInterface) {
        const prefix = nextContent.slice(0, match.index);
        const line = this.countLines(prefix);
        violations.push({
          filePath: relPath,
          line,
          column: 1,
          code: 'ARCH003',
          message: `Prop-Drilling-Sperre: "${ifaceName}" hat ${propCount} Einzel-Props (Maximum: ${this.maxPropsPerInterface}). Übergebe ein gekapseltes OOP-Controller-/Config-Objekt oder nutze einen Store statt Einzel-Props durchzureichen!`,
        });
      }
    }
    return violations;
  }

  private countInterfaceFields(body: string): number {
    return body
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('//') && !l.startsWith('/*') && !l.startsWith('*') && /^[a-zA-Z0-9_$]+\??\s*:/.test(l))
      .length;
  }

  private checkRawHtmlControls(
    relPath: string,
    originalContent: string | null,
    nextContent: string
  ): ArchitectureViolation[] {
    if (!relPath.startsWith('src/') || !/\.(tsx|jsx)$/i.test(relPath)) {
      return [];
    }

    const violations: ArchitectureViolation[] = [];
    const nextLines = nextContent.split(/\r?\n/);

    if (!relPath.startsWith('src/core/ui/')) {
      for (let idx = 0; idx < nextLines.length; idx++) {
        const trimmed = nextLines[idx].trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
          continue;
        }
        if (/<select[\s>]/.test(nextLines[idx])) {
          violations.push({
            filePath: relPath,
            line: idx + 1,
            column: 1,
            code: 'ARCH004',
            message: 'Rohes HTML-<select> ist gesperrt! Nutze das zentrale OOP-Widget <MxSelect /> aus src/core/ui/.',
          });
        }
      }
    }

    if (!/markdown|message|hebamme|legal|print/i.test(relPath)) {
      let nextPCount = 0;
      let firstPLine = 1;

      for (let idx = 0; idx < nextLines.length; idx++) {
        const trimmed = nextLines[idx].trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
          continue;
        }
        if (/<p[\s>]/.test(nextLines[idx])) {
          if (nextPCount === 0) {
            firstPLine = idx + 1;
          }
          nextPCount++;
        }
      }

      let origPCount = 0;
      if (originalContent !== null) {
        const origLines = originalContent.split(/\r?\n/);
        for (let idx = 0; idx < origLines.length; idx++) {
          const trimmed = origLines[idx].trim();
          if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
            continue;
          }
          if (/<p[\s>]/.test(origLines[idx])) {
            origPCount++;
          }
        }
      }

      if (
        (originalContent === null && nextPCount > 0) ||
        (originalContent !== null && nextPCount > origPCount)
      ) {
        violations.push({
          filePath: relPath,
          line: firstPLine,
          column: 1,
          code: 'ARCH004',
          message:
            'Rohes Fließtext-Tag <p> im GUI-Quellcode ist gesperrt! Nutze klare Layout-Container/Widgets und Sprachschlüssel statt HTML-Textabsätzen.',
        });
      }
    }

    return violations;
  }

  private collectLowercaseHtmlWarnings(relPath: string, nextContent: string): string | null {
    if (
      !relPath.startsWith('src/') ||
      relPath.startsWith('src/core/ui/') ||
      !/\.(tsx|jsx)$/i.test(relPath)
    ) {
      return null;
    }

    const counts = new Map<string, number>();
    const tagRe = /<(button|input|textarea|label|p|details|summary|form|table)\b/g;
    const lines = nextContent.split(/\r?\n/);

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
        continue;
      }
      tagRe.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = tagRe.exec(line)) !== null) {
        const tag = match[1];
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }

    if (counts.size === 0) {
      return null;
    }

    const summary = Array.from(counts.entries())
      .map(([tag, count]) => `${count}x <${tag}>`)
      .join(', ');

    return `💡 [OOP-Hinweis] ${relPath}: Rohe <kleingeschrieben>-Tags gefunden (${summary}) – bei Gelegenheit durch src/core/ui/ Mx*-Widgets ersetzen.`;
  }

  public inspectCandidates(
    projectRoot: string,
    candidates: ArchitectureCandidateFile[]
  ): ArchitectureCheckResult {
    const violations: ArchitectureViolation[] = [];
    const warnings: string[] = [];

    for (const item of candidates) {
      const rel = item.filePath.replace(/\\/g, '/').replace(/^\.\/+/, '').trim();
      if (!this.isCodeFile(rel)) continue;

      const absOrig = path.resolve(projectRoot, rel);
      const existsOnDisk = fs.existsSync(absOrig) && fs.statSync(absOrig).isFile();
      const origContent = existsOnDisk ? fs.readFileSync(absOrig, 'utf8') : null;
      const beforeLines = origContent !== null ? this.countLines(origContent) : 0;
      const afterLines = this.countLines(item.content);

      if (!existsOnDisk) {
        if (afterLines > this.maxNewFileLines) {
          violations.push({
            filePath: rel,
            line: 1,
            column: 1,
            code: 'ARCH001',
            message: `Neue Datei überschreitet Modul-Obergrenze (${afterLines} Zeilen > Maximum ${this.maxNewFileLines}). Zerlege die Logik objektorientiert in eine Klasse (src/core/...) und schlanke UI-Teilkomponenten!`,
          });
        }
      } else if (beforeLines > this.monolithThresholdLines) {
        const delta = afterLines - beforeLines;
        if (delta > this.maxMonolithWiringDelta) {
          violations.push({
            filePath: rel,
            line: 1,
            column: 1,
            code: 'ARCH002',
            message: `EINWEG-RATSCHE (Gesperrter Monolith: ${beforeLines} Zeilen -> ${afterLines} Zeilen, +${delta} Z. versucht, erlaubt max. +${this.maxMonolithWiringDelta} Z. für Import/Aufruf!). VERBOTEN: Neuen Code in Großdateien (> ${this.monolithThresholdLines} Z.) einbauen! PFLICHT: Lagere neue Logik/UI in eine EIGENE neue Klasse/Datei (z. B. src/core/... oder src/components/...) als neue Datei (file:...) aus und binde sie hier nur mit 1 Import + 1 Aufruf ein!`,
          });
        }
      } else if (afterLines > this.monolithThresholdLines) {
        violations.push({
          filePath: rel,
          line: 1,
          column: 1,
          code: 'ARCH002',
          message: `Datei würde die 600-Zeilen-Schallmauer durchbrechen (${beforeLines} -> ${afterLines} Zeilen). Lagere den neuen Baustein in eine eigene Klasse oder Teilkomponente aus!`,
        });
      }

      violations.push(...this.checkExcessivePropsInterfaces(rel, origContent, item.content));
      violations.push(...this.checkRawHtmlControls(rel, origContent, item.content));

      const htmlWarning = this.collectLowercaseHtmlWarnings(rel, item.content);
      if (htmlWarning) {
        warnings.push(htmlWarning);
      }
    }

    const formattedWarnings = warnings.join('\n');

    if (violations.length === 0) {
      return {
        ok: true,
        violations: [],
        formattedReport: '',
        warnings,
        formattedWarnings,
      };
    }

    const reportLines = [
      '🛑 ARCHITEKTUR-TÜRSTEHER (ArchitectureGuard) HAT DEN PATCH BLOCKIERT:',
      ...violations.map(
        (v) => `${v.filePath}(${v.line},${v.column}): error ${v.code}: ${v.message}`
      ),
    ];

    return {
      ok: false,
      violations,
      formattedReport: reportLines.join('\n'),
      warnings,
      formattedWarnings,
    };
  }
}

export const defaultArchitectureGuard = new ArchitectureGuard();
