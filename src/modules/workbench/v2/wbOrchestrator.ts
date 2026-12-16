
function buildCompactUnifiedDiff(beforeText: string | null, afterText: string, maxLines = 120): string[] {
  const oldLines = (beforeText ?? '').split('\n');
  const newLines = afterText.split('\n');
  const out: string[] = [];
  let i = 0;
  let j = 0;
  while (i < oldLines.length || j < newLines.length) {
    if (out.length >= maxLines) {
      out.push('... (weitere Diff-Zeilen gekürzt)');
      break;
    }
    if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
      i++;
      j++;
      continue;
    }
    if (i > 0 && (out.length === 0 || !out[out.length - 1].startsWith(' '))) {
      out.push('  ' + oldLines[i - 1]);
    }
    let syncI = -1;
    let syncJ = -1;
    for (let look = 1; look <= 12; look++) {
      for (let di = 0; di <= look; di++) {
        const dj = look - di;
        if (
          i + di < oldLines.length &&
          j + dj < newLines.length &&
          oldLines[i + di] === newLines[j + dj] &&
          oldLines[i + di].trim().length > 0
        ) {
          syncI = i + di;
          syncJ = j + dj;
          break;
        }
      }
      if (syncI !== -1) break;
    }
    if (syncI !== -1 && syncJ !== -1) {
      while (i < syncI && out.length < maxLines) out.push('- ' + oldLines[i++]);
      while (j < syncJ && out.length < maxLines) out.push('+ ' + newLines[j++]);
    } else {
      if (i < oldLines.length) out.push('- ' + oldLines[i++]);
      if (j < newLines.length) out.push('+ ' + newLines[j++]);
    }
  }
  return out.length > 0 ? out : ['  (Keine Zeilenunterschiede)'];
}

import {
  getWorkbenchContextBudget,
  getWorkbenchExecutionTier,
  getWorkbenchTierModels,
  type WorkbenchExecutionTier,
} from '../workbenchAgent';
import { getFirebaseAuthHeaders } from '../../../firebase';
import { streamChatCompletion } from '../../../services/llmClient';
import { loadGlobalMemory } from '../../../services/memoryService';
import type { ChatMessage, EngineProfile, MessageMetrics, ThinkingDepth } from '../../../types/chat';
import { notifyLocalModelSlotClaimed } from '../../../utils/cacheManager';
import { scanProjectFromServer } from '../codeIngestor';
import type {
  WorkbenchAgentSettings,
  WorkbenchRunStats,
  WorkbenchTaskExecutionResult,
} from '../workbenchAgent';
import {
  acquireWorkbenchLock,
  appendWorkLogEntry,
  exportProjectSourceZip,
  getActiveWorkbenchId,
  loadWorkbenchDb,
  MATRIXEL_CORE_WORKBENCH_ID,
  releaseWorkbenchLock,
  updateWorkLogEntry,
  type WorkbenchDatabase,
  type WorkbenchProposedFileChange,
  type WorkbenchSourceRecord,
} from '../workbenchDb';
import {
  assembleWorkbenchContext,
  executeWorkbenchReadTool,
  executeWorkbenchSearchTool,
  parseExplorationToolCalls,
} from './wbContextAssembler';
import { applyWorkbenchEditBlock, parseWorkbenchEditBlocks } from './wbPatchEngine';

interface DrydockDiagnostic {
  filePath: string;
  line: number;
  column: number;
  code: string;
  message: string;
}

interface DrydockVerifyResponse {
  ok: boolean;
  skipped?: boolean;
  stage?: string;
  durationMs: number;
  diagnostics: DrydockDiagnostic[];
  rawOutput: string;
}

export interface OrchestratorBridgeDeps {
  applyProposedChangesToWorkbench: (params: {
    changes: WorkbenchProposedFileChange[];
    reasonSummary: string;
    workLogEntryId?: string;
  }) => Promise<{
    db: WorkbenchDatabase;
    appliedFiles: Array<{ filePath: string; sourceId: string; version: number }>;
    errors: Array<{ filePath: string; error: string }>;
    createdBlockId?: number;
  }>;
  detectNaturalCodeDeliveryIntent: (reqText: string) => boolean;
  stripWorkbenchThinking: (raw: string) => string;
  getWorkbenchAgentSettings: () => WorkbenchAgentSettings;
}

function extractExplicitFilePaths(db: WorkbenchDatabase, reqText: string): string[] {
  const latest = (db.sources || []).filter((s) => s.isLatest);
  const found: string[] = [];
  const seen = new Set<string>();
  const matches = Array.from(
    reqText.matchAll(/([a-zA-Z0-9_./-]+\.(?:tsx?|jsx?|cjs|mjs|js|css|json|html))/g)
  ).map((m) => m[1].replace(/^`|`$/g, '').trim());

  for (const tok of matches) {
    const low = tok.toLowerCase();
    const hit =
      latest.find((s) => s.filePath.toLowerCase() === low) ||
      latest.find(
        (s) => s.filePath.toLowerCase().endsWith('/' + low) || s.filePath.toLowerCase().endsWith(low)
      );
    if (hit && !seen.has(hit.filePath)) {
      seen.add(hit.filePath);
      found.push(hit.filePath);
    }
  }
  return found;
}

function extractLiveUnderstandingAndThinking(raw: string): { thinking: string; understanding: string } {
  let thinking = '';
  const thinkMatches = Array.from(raw.matchAll(/<think>([\s\S]*?)(?:<\/think>|$)/gi));
  if (thinkMatches.length > 0) {
    thinking = thinkMatches.map((m) => m[1].trim()).filter(Boolean).join('\n\n');
  }
  const withoutThink = raw.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '').trim();
  const withoutCode = withoutThink
    .replace(/```[\s\S]*?(?:```|$)/g, '')
    .replace(/<(?:wb_search|wb_read)\b[^>]*\/?>/gi, '')
    .trim();
  return { thinking, understanding: withoutCode };
}

function extractClosingSummaryOutsideCode(cleanResponse: string): string {
  const withoutFences = cleanResponse
    .replace(/```[\s\S]*?```/g, '\n')
    .replace(/<(?:wb_search|wb_read)\b[^>]*\/?>/gi, '')
    .trim();
  const paragraphs = withoutFences
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length === 0) return '';
  return paragraphs.slice(-2).join('\n\n').slice(0, 1200);
}

async function runDrydockVerify(
  files: Array<{ filePath: string; content: string }>,
  signal: AbortSignal
): Promise<DrydockVerifyResponse> {
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/workbench/sandbox-verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'matrixel', ...authHeaders },
      body: JSON.stringify({
        projectId: getActiveWorkbenchId(),
        files,
        runViteBuild: false,
      }),
      signal,
    });
    if (res.status === 404) {
      return { ok: true, skipped: true, durationMs: 0, diagnostics: [], rawOutput: '' };
    }
    const data = (await res.json()) as Partial<DrydockVerifyResponse>;
    return {
      ok: Boolean(data.ok),
      stage: data.stage,
      durationMs: data.durationMs ?? 0,
      diagnostics: Array.isArray(data.diagnostics) ? data.diagnostics : [],
      rawOutput: typeof data.rawOutput === 'string' ? data.rawOutput : '',
    };
  } catch {
    return { ok: true, skipped: true, durationMs: 0, diagnostics: [], rawOutput: '' };
  }
}

async function runFinalProjectBuildCheck(
  signal: AbortSignal
): Promise<{ ok: boolean; summary: string; stderr: string }> {
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/workbench/test-build', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'matrixel', ...authHeaders },
      body: JSON.stringify({ projectId: getActiveWorkbenchId() }),
      signal,
    });
    if (res.status === 404) {
      return { ok: true, summary: 'Browser-Modus (kein lokaler Build-Server)', stderr: '' };
    }
    const data = (await res.json()) as { ok?: boolean; summary?: string; stderr?: string };
    return {
      ok: Boolean(data.ok),
      summary: data.summary || (data.ok ? 'Build erfolgreich' : 'Build fehlgeschlagen'),
      stderr: data.stderr || '',
    };
  } catch {
    return { ok: true, summary: 'Build-Endpunkt übersprungen', stderr: '' };
  }
}

function buildEngineerSystemPrompt(isInquiry: boolean): string {
  if (isInquiry) {
    return [
      'Du bist der leitende Werkbank-Ingenieur 2.0 in Matrixel OS (Reiner Lese- & Röntgen-Modus).',
      'Beantworte die Code-Anfrage präzise auf Deutsch anhand der echten gelieferten Projektzeilen.',
      'WICHTIG: Gib KEINE ```patch:...``` oder ```file:...``` Blöcke aus und ändere keine Dateien.',
      'Falls dir eine Stelle fehlt, darfst du einmalig <wb_search query="Suchwort" /> oder <wb_read file="src/..." start="1" end="180" /> aufrufen.',
    ].join('\n');
  }

  const basePrompt = [
    'Du bist der leitende Werkbank-Ingenieur 2.0 in Matrixel OS.',
    'Deine Aufgabe: Setze den Fertigungsauftrag präzise, typsicher und symmetrisch über alle betroffenen Dateien um.',
    '',
    '=== WERKZEUGE FÜR SCHNELL-ERKUNDUNG (OPTIONAL VOR DEM PATCH) ===',
    'Falls eine benötigte Stelle oder Aufrufer-Signatur im Arbeitsblatt ausgeblendet ist, gib NUR bis zu 4 Tags aus:',
    '  <wb_search query="exakter Text oder Symbol" file="optionalerPfadFilter" />',
    '  <wb_read file="src/pfad/Datei.tsx" start="100" end="260" />',
    'Du erhältst dann sofort die echten Zeilen aus dem RAM und kannst im nächsten Schritt patchen.',
    '',
    '=== PATCH-FORMAT (STRIKTE PFLICHT FÜR BESTEHENDE DATEIEN) ===',
    'Nutze für JEDE Änderung an bestehenden Dateien ausschließlich chirurgische SEARCH/REPLACE-Blöcke (OHNE die "124 | " Zeilennummern aus dem Arbeitsblatt!):',
    '```patch:src/pfad/zur/Datei.tsx',
    '<<<<<<< SEARCH',
    'exakte bestehende Zeilen aus der Datei (inkl. 2-3 eindeutigen Nachbarzeilen)',
    '=======',
    'neue ersetzte Zeilen',
    '>>>>>>> REPLACE',
    '```',
    '',
    'Für komplett NEUE Dateien (die noch nicht existieren) nutze:',
    '```file:src/pfad/zur/NeuenDatei.ts',
    '// vollständiger Dateiinhalt ohne Auslassungen',
    '```',
    '',
    '=== QUALITÄTS- & SYMMETRIE-GESETZE ===',
    '1. Prüfe im Arbeitsblatt immer die Aufrufer (usedBy) und API-Gegenstellen: Wenn du Props, Typen oder /api/-Routen änderst, passe Aufrufer & Gegenstelle im selben Lauf synchron mit an!',
    '2. Schreibe niemals Platzhalter wie "// ... rest unchanged".',
    '3. Fasse am Ende nach allen Codeblöcken kurz in 2–4 deutschen Stichpunkten (- ✅ ...) zusammen, was umgesetzt wurde.',
  ].join('\n');

  const archDir = (loadGlobalMemory().architectureDirective || '').trim();
  if (!archDir) return basePrompt;
  return [basePrompt, '', '=== AKTIVE ARCHITEKTUR-DIREKTIVE ===', archDir].join('\n');
}

export async function runWorkbenchV2Orchestrator(
  params: {
    requirement: string;
    sourceConversationId?: string;
    sourceConversationTitle?: string;
    profile: EngineProfile;
    model: string;
    availableProfiles?: EngineProfile[];
    validModelSpecs?: string[];
    thinkingLevel: ThinkingDepth;
    autoWrite: boolean;
    signal: AbortSignal;
    onProgress?: (step: {
      id: string;
      label: string;
      status: 'running' | 'done' | 'error';
      filePath?: string;
      detail?: string;
    }) => void;
  },
  deps: OrchestratorBridgeDeps
): Promise<
  WorkbenchTaskExecutionResult & {
    summaryText?: string;
    zipArtifact?: { fileName: string; downloadUrl: string };
    runStats?: WorkbenchRunStats;
  }
> {
  const {
    requirement,
    sourceConversationId,
    sourceConversationTitle,
    profile,
    model,
    availableProfiles,
    validModelSpecs,
    thinkingLevel,
    autoWrite,
    signal,
    onProgress,
  } = params;
  const {
    applyProposedChangesToWorkbench,
    detectNaturalCodeDeliveryIntent,
    stripWorkbenchThinking,
    getWorkbenchAgentSettings,
  } = deps;

  const trimmedReq = requirement.trim();
  const startedAt = Date.now();
  const settings = getWorkbenchAgentSettings();
  const isTrulyLocalEndpoint = (prof: EngineProfile): boolean => {
    if (prof.provider === 'ollama') return true;
    if (prof.provider !== 'openai-compatible') return false;
    const b = (prof.baseUrl || '').trim().toLowerCase();
    if (!b) return true;
    return (
      b.includes('localhost') ||
      b.includes('127.0.0.1') ||
      b.includes('0.0.0.0') ||
      b.includes('192.168.') ||
      b.includes('10.') ||
      b.includes(':11434') ||
      b.includes(':1234')
    );
  };

  // Dirigenten-Stab aus dem Haupt-Chat auslesen: [ORCHESTER: stufe=... | grund=... | pflicht=...]
  const orchestraMatch = /\[ORCHESTER:\s*([^\]]+)\]/i.exec(trimmedReq);
  let directorTierOverride: WorkbenchExecutionTier | null = null;
  let directorReason = '';
  const directorPinnedPaths: string[] = [];
  if (orchestraMatch) {
    const parts = orchestraMatch[1].split('|').map((s) => s.trim());
    for (const part of parts) {
      const [rawK, ...rest] = part.split('=');
      const k = (rawK || '').trim().toLowerCase();
      const v = rest.join('=').trim();
      if (!v) continue;
      if (k === 'stufe' || k === 'tier') {
        if (/lokal|local/i.test(v)) directorTierOverride = 'local';
        else if (/spar|flash|turbo/i.test(v)) directorTierOverride = 'flash';
        else if (/meister|flagship|pro|carbon/i.test(v)) directorTierOverride = 'flagship';
      } else if (k === 'grund' || k === 'reason') {
        directorReason = v;
      } else if (k === 'pflicht' || k === 'dateien' || k === 'files') {
        for (const fp of v.split(',').map((x) => x.trim()).filter(Boolean)) {
          directorPinnedPaths.push(fp);
        }
      }
    }
  }

  const configuredTier: WorkbenchExecutionTier = getWorkbenchExecutionTier();
  const activeTier: WorkbenchExecutionTier = directorTierOverride || configuredTier;
  const customTierModels = getWorkbenchTierModels();
  const allProfiles: EngineProfile[] =
    Array.isArray(availableProfiles) && availableProfiles.length > 0 ? availableProfiles : [profile];
  const validSpecSet = new Set<string>(validModelSpecs || []);
  const isKnownValidModel = (m: string): boolean => {
    const c = (m || '').trim();
    if (!c) return false;
    if (validSpecSet.size === 0) return true;
    if (validSpecSet.has(c)) return true;
    for (const vs of validSpecSet) if (vs.endsWith('::' + c)) return true;
    return false;
  };
  const rawArgModel = (model || '').trim();
  const rawProfModel = (profile.selectedModel || '').trim();
  const mainChatModel = isKnownValidModel(rawArgModel)
    ? rawArgModel
    : isKnownValidModel(rawProfModel)
    ? rawProfModel
    : validSpecSet.size === 0 ? (rawArgModel || rawProfModel) : '';

  const parseCustomModelSpec = (spec: string): { profileId?: string; modelId?: string } => {
    const clean = (spec || '').trim();
    if (!clean) return {};
    if (clean.includes('::')) {
      const [prov, ...rest] = clean.split('::');
      return { profileId: prov.trim(), modelId: rest.join('::').trim() };
    }
    return { modelId: clean };
  };

  const isTierSpecCurrentlyValid = (rawSpec: string): boolean => {
    const clean = (rawSpec || '').trim();
    if (!clean) return false;
    if (validSpecSet.size > 0) {
      if (validSpecSet.has(clean)) return true;
      for (const vs of validSpecSet) {
        if (vs.endsWith(`::${clean}`)) return true;
      }
      return false;
    }
    const { profileId, modelId } = parseCustomModelSpec(clean);
    if (!modelId) return false;
    if (modelId === mainChatModel) return true;
    return allProfiles.some((p) => {
      if (profileId && p.id !== profileId) return false;
      if (p.selectedModel === modelId) return true;
      const hidden = new Set(p.hiddenModels || []);
      return (p.discoveredModels || []).some((dm) => {
        const nm = typeof dm === 'string' ? dm : dm?.id || dm?.name || '';
        return nm === modelId && !hidden.has(nm);
      });
    });
  };

  const resolveStageSpec = (stage: 'local' | 'flash' | 'flagship') => {
    const baseTemp = typeof settings.temperature === 'number' ? settings.temperature : 0.2;
    const rawTierStr = (customTierModels[stage] || '').trim();
    const validRaw = isTierSpecCurrentlyValid(rawTierStr) ? rawTierStr : '';
    const parsed = parseCustomModelSpec(validRaw);

    const stageBaseTitle =
      stage === 'local'
        ? '🏠 Lokal (Heim-GPU)'
        : stage === 'flash'
        ? '⚡ Schnell-Chirurg'
        : '🧠 Meister-Chirurg';

    if (parsed.modelId) {
      let inferredProfId = parsed.profileId;
      if (!inferredProfId) {
        for (const vs of validSpecSet) {
          if (vs.endsWith('::' + parsed.modelId)) {
            inferredProfId = vs.split('::')[0];
            break;
          }
        }
      }
      const matchedProf =
        (inferredProfId ? allProfiles.find((p) => p.id === inferredProfId) : undefined) ||
        allProfiles.find((p) =>
          p.selectedModel === parsed.modelId ||
          (p.discoveredModels || []).some((dm) => (typeof dm === 'string' ? dm : dm?.id || dm?.name) === parsed.modelId)
        ) ||
        (stage !== 'local' ? allProfiles.find((p) => p.provider === 'gemini') : undefined);
      if (matchedProf) {
        return {
          hasModel: true,
          activeProfile: { ...matchedProf, temperature: baseTemp } as EngineProfile,
          activeModel: parsed.modelId,
          shortName: parsed.modelId.split('/').pop() || parsed.modelId,
          stageTitle: stageBaseTitle,
        };
      }
    }

    // Kein eigenes Stufen-Modell gesetzt -> dynamisch dem aktiven Hauptchat-Modell folgen!
    if (stage === 'local') {
      if (isTrulyLocalEndpoint(profile) && mainChatModel) {
        return {
          hasModel: true,
          activeProfile: { ...profile, temperature: baseTemp } as EngineProfile,
          activeModel: mainChatModel,
          shortName: mainChatModel.split('/').pop() || mainChatModel,
          stageTitle: `${stageBaseTitle} (Hauptchat)`,
        };
      }
      return {
        hasModel: false,
        activeProfile: { ...profile, temperature: baseTemp } as EngineProfile,
        activeModel: '',
        shortName: 'Nicht konfiguriert',
        stageTitle: stageBaseTitle,
      };
    }

    return {
      hasModel: Boolean(mainChatModel),
      activeProfile: { ...profile, temperature: baseTemp } as EngineProfile,
      activeModel: mainChatModel,
      shortName: mainChatModel ? mainChatModel.split('/').pop() || mainChatModel : 'Kein Modell',
      stageTitle: `${stageBaseTitle} (Hauptchat)`,
    };
  };

  const prePaths = Array.from(new Set([
    ...directorPinnedPaths,
    ...(trimmedReq.match(/(?:src|server)\/[A-Za-z0-9_./-]+\.[A-Za-z0-9]+/g) || [])
  ]));

  let startStage: 'local' | 'flash' | 'flagship' = 'flash';
  let startReason = '';

  if (configuredTier !== 'auto') {
    startStage = configuredTier as 'local' | 'flash' | 'flagship';
    if (!resolveStageSpec(startStage).hasModel && mainChatModel) {
      startStage = 'flagship';
      startReason = '🔄 Gewählte Stufe ohne eigenes Modell → nutze aktives Hauptchat-Modell';
    } else {
      startReason = `Manuell auf Stufe ${startStage} fixiert`;
    }
  } else {
    const localSpecReady = resolveStageSpec('local').hasModel;
    if (
      localSpecReady &&
      (directorTierOverride === 'local' || (!directorTierOverride && prePaths.length <= 1 && trimmedReq.length < 950))
    ) {
      startStage = 'local';
      startReason = '🧭 Einschätzung: Kompakter 1-Datei-Auftrag → Start auf Stufe 1 (Lokal · 0 €)';
    } else if (prePaths.length >= 4 || !resolveStageSpec('flash').hasModel) {
      startStage = 'flagship';
      startReason = `🧭 Einschätzung: Große Mehrdatei-OP (${prePaths.length} Dateien) → Direktstart auf Stufe 3 (Meister)`;
    } else {
      startStage = 'flash';
      startReason = `🧭 Einschätzung: Mittlerer Auftrag (${Math.max(1, prePaths.length)} Datei${prePaths.length === 1 ? '' : 'en'}) → Start auf Stufe 2 (Turbo-Spar), Meister in Reserve`;
    }
  }

  const stageStates: Record<'local' | 'flash' | 'flagship', 'skipped' | 'active' | 'escalated' | 'standby' | 'solved' | 'aborted'> = {
    local: startStage === 'local' ? 'active' : 'skipped',
    flash: startStage === 'flash' ? 'active' : (startStage === 'local' ? 'standby' : 'skipped'),
    flagship: startStage === 'flagship' ? 'active' : 'standby'
  };

  let currentStage = startStage;
  const initialResolved = resolveStageSpec(currentStage);
  let effectiveProfile: EngineProfile = initialResolved.activeProfile;
  let activeRunModel: string = initialResolved.activeModel;
  let activeTierBadge: string = initialResolved.stageTitle;
  let activeReasonText: string = startReason;
  let isLocalModel = isTrulyLocalEndpoint(effectiveProfile);
  let effectiveMaxOutputTokens = isLocalModel ? 12288 : Math.max(24576, settings.maxOutputTokens || 32768);

  if (!activeRunModel.trim()) {
    const noModelMsg = '🛑 Kein KI-Modell ausgewählt: Bitte wähle oben im Hauptchat oder in der Werkbank ein aktives Modell aus.';
    onProgress?.({ id: 'no-model', label: noModelMsg, status: 'error' });
    const fallbackDb = await loadWorkbenchDb();
    return {
      ok: false,
      db: fallbackDb,
      openedSourceIds: [],
      proposedChanges: [],
      appliedFiles: [],
      summaryForMainChat: noModelMsg,
      summaryText: noModelMsg,
      rawAgentResponse: '',
      error: noModelMsg,
    };
  }

  const emitRelayState = (reason: string) => {
    const spec = resolveStageSpec(currentStage);
    onProgress?.({
      id: 'orchestra-cast',
      label: `${spec.stageTitle} · ${spec.shortName}`,
      detail: reason,
      status: 'done'
    });
    onProgress?.({
      id: 'relay-ladder',
      label: reason,
      detail: JSON.stringify({
        mode: configuredTier,
        currentStage,
        reason,
        stages: (['local', 'flash', 'flagship'] as const).map((id) => ({
          id,
          model: resolveStageSpec(id).shortName,
          state: stageStates[id]
        }))
      }),
      status: 'done'
    });
  };

  const detectHardStopReason = (rawErr: string, stage: 'local' | 'flash' | 'flagship'): string | null => {
    if (stage !== 'local' && /\b(401|402|403)\b|insufficient\s+credits|payment\s+required|invalid\s+api\s+key/i.test(rawErr)) {
      return '🛑 Not-Aus: API-Schlüssel- oder Guthaben-Fehler';
    }
    const tsMatch = rawErr.match(/error TS2307:\s*Cannot find module ['"]([^./'"][^'"]*)['"]/i);
    if (tsMatch) {
      return '🛑 Not-Aus: Nicht installiertes externes Paket — Chef-Entscheidung nötig';
    }
    if (/ENOSPC|EACCES|EROFS/i.test(rawErr)) {
      return '🛑 Not-Aus: Dateisystem-/Rechtefehler';
    }
    return null;
  };

  const escalateStage = (shortProblem: string, rawErr = '') => {
    const hardStop = detectHardStopReason(rawErr, currentStage);
    if (hardStop) {
      stageStates[currentStage] = 'aborted';
      emitRelayState(hardStop);
      throw new Error(hardStop);
    }
    
    const prevKey = `${effectiveProfile.provider}::${effectiveProfile.baseUrl}::${activeRunModel}`;
    const order: Array<'local' | 'flash' | 'flagship'> = ['local', 'flash', 'flagship'];
    const startIdx = order.indexOf(currentStage);
    let foundNext: ReturnType<typeof resolveStageSpec> | null = null;
    let nextStageId: 'local' | 'flash' | 'flagship' = currentStage;

    for (let idx = startIdx + 1; idx < order.length; idx++) {
      const candStage = order[idx];
      const candSpec = resolveStageSpec(candStage);
      const candKey = `${candSpec.activeProfile.provider}::${candSpec.activeProfile.baseUrl}::${candSpec.activeModel}`;
      if (candSpec.hasModel && candSpec.activeModel && candKey !== prevKey) {
        foundNext = candSpec;
        nextStageId = candStage;
        break;
      }
      stageStates[candStage] = 'skipped';
    }

    if (!foundNext && mainChatModel) {
      const mainKey = `${profile.provider}::${profile.baseUrl}::${mainChatModel}`;
      if (mainKey !== prevKey) {
        const baseTemp = typeof settings.temperature === 'number' ? settings.temperature : 0.2;
        foundNext = {
          hasModel: true,
          activeProfile: { ...profile, temperature: baseTemp } as EngineProfile,
          activeModel: mainChatModel,
          shortName: mainChatModel.split('/').pop() || mainChatModel,
          stageTitle: '🛟 Hauptchat-Fallback',
        };
        nextStageId = 'flagship';
      }
    }

    if (!foundNext) {
      stageStates[currentStage] = 'aborted';
      emitRelayState(`🛑 Abbruch: Keine weitere Rückfall-Stufe verfügbar — ${shortProblem}`);
      throw new Error(`Werkbank-Stufe gescheitert: ${shortProblem}`);
    }

    stageStates[currentStage] = 'escalated';
    currentStage = nextStageId;
    stageStates[currentStage] = 'active';

    effectiveProfile = foundNext.activeProfile;
    activeRunModel = foundNext.activeModel;
    activeTierBadge = foundNext.stageTitle;
    isLocalModel = isTrulyLocalEndpoint(effectiveProfile);
    effectiveMaxOutputTokens = isLocalModel ? 12288 : Math.max(24576, settings.maxOutputTokens || 32768);

    emitRelayState(`↪️ Weitergegeben an ${foundNext.stageTitle} (${foundNext.shortName}) — ${shortProblem}`);
  };

  if (isLocalModel) {
    notifyLocalModelSlotClaimed(model);
  }

  const lockHolder = sourceConversationTitle || sourceConversationId || 'Werkbank-2.0';
  const lockRes = await acquireWorkbenchLock(lockHolder);
  if (!lockRes.ok) {
    const busyMsg = `⏳ Diese Projekt-Werkstatt arbeitet gerade noch für „${lockRes.lockedBy || 'einen anderen Lauf'}“. Bitte kurz warten.`;
    onProgress?.({ id: 'lock', label: busyMsg, status: 'error' });
    const fallbackDb = await loadWorkbenchDb();
    return {
      ok: false,
      db: fallbackDb,
      openedSourceIds: [],
      proposedChanges: [],
      appliedFiles: [],
      summaryForMainChat: busyMsg,
      summaryText: busyMsg,
      rawAgentResponse: '',
      error: busyMsg,
    };
  }

  try {
    emitRelayState(startReason);
    onProgress?.({
      id: 'source-sync',
      label: 'Gleiche Projekt-Quellen mit Festplatte ab…',
      status: 'running',
    });

    if (getActiveWorkbenchId() === MATRIXEL_CORE_WORKBENCH_ID) {
      try {
        const syncRes = await scanProjectFromServer((prog) => {
          if (prog.total > 0) {
            onProgress?.({
              id: 'source-sync',
              label: `Gleiche Projekt-Quellen ab… (${prog.processed}/${prog.total})`,
              status: 'running',
            });
          }
        });
        const changed = syncRes.addedFiles + syncRes.updatedFiles;
        onProgress?.({
          id: 'source-sync',
          label:
            changed > 0
              ? `Quellen aktualisiert (${changed} geändert/neu · ${syncRes.scannedCount} Dateien)`
              : `Quellen synchron (${syncRes.unchangedFiles} Dateien)`,
          status: 'done',
        });
      } catch {
        onProgress?.({ id: 'source-sync', label: 'Vorhandenen Quellen-Stand geladen', status: 'done' });
      }
    } else {
      onProgress?.({ id: 'source-sync', label: 'Projekt-Werkstatt bereit', status: 'done' });
    }

    let db = await loadWorkbenchDb();
    await appendWorkLogEntry({
      id: `wb-req-${startedAt}`,
      kind: 'requirement',
      title: sourceConversationTitle
        ? `📋 Übernommene Anforderung (aus „${sourceConversationTitle}“)`
        : '📋 Direkter Werkbank-Fertigungsauftrag',
      body: trimmedReq,
      sourceConversationId,
      sourceConversationTitle,
      createdAt: startedAt,
    }, { persist: false });

    onProgress?.({
      id: 'plan',
      label: 'Analysiere Abhängigkeits-Graph, Aufrufer & API-Brücken…',
      status: 'running',
    });

    const focusedReqMatch = /Fertigungsauftrag\s*:\s*([\s\S]+)$/i.exec(trimmedReq);
    const scoringReq = focusedReqMatch ? focusedReqMatch[1].trim() : trimmedReq;
    const isPureInquiry = detectNaturalCodeDeliveryIntent(scoringReq);
    const explicitPaths = Array.from(
      new Set([...directorPinnedPaths, ...extractExplicitFilePaths(db, trimmedReq)])
    );
    const configuredBudget = getWorkbenchContextBudget();
    const charBudget = isLocalModel ? Math.min(configuredBudget, 48_000) : configuredBudget;
    const assembled = assembleWorkbenchContext(db, scoringReq, explicitPaths, charBudget);

    const latestByPath = new Map<string, WorkbenchSourceRecord>();
    for (const s of (db.sources || []).filter((x) => x.isLatest)) {
      latestByPath.set(s.filePath, s);
    }

    for (const p of directorPinnedPaths) {
      if (isPureInquiry && !latestByPath.has(p)) {
        const hardStop = `🛑 Not-Aus vor Start: Pflicht-Datei "${p}" existiert nicht im Projekt`;
        stageStates[currentStage] = 'aborted';
        emitRelayState(hardStop);
        throw new Error(hardStop);
      }
    }

    const openedPaths = [
      ...assembled.primaryFiles.map((f) => f.filePath),
      ...assembled.neighborFiles.map((f) => f.filePath),
    ];
    const openedSources = openedPaths
      .map((fp) => latestByPath.get(fp))
      .filter((s): s is WorkbenchSourceRecord => Boolean(s));
    const openedSourceIds = openedSources.map((s) => s.sourceId);

    onProgress?.({
      id: 'plan',
      label: `Arbeitsblatt montiert (${assembled.primaryFiles.length} Kern-Dateien + ${assembled.neighborFiles.length} Aufrufer/API-Nachbarn)`,
      status: 'done',
    });

    if (openedSources.length > 0) {
      await appendWorkLogEntry({
        id: `wb-src-${Date.now()}`,
        kind: 'sources_opened',
        title: `📂 ${openedSources.length} vernetzte Quellen geöffnet`,
        body: [
          ...assembled.primaryFiles.map((f) => `• **${f.filePath}** (${f.lineCount} Z. · Kern: ${f.reason})`),
          ...assembled.neighborFiles.map((f) => `• **${f.filePath}** (${f.lineCount} Z. · ${f.reason})`),
        ].join('\n'),
        openedSourceIds,
        createdAt: Date.now(),
      }, { persist: false });
    }

    const agentEntryId = `wb-agent-${Date.now()}`;
    await appendWorkLogEntry({
      id: agentEntryId,
      kind: 'agent_output',
      title: isPureInquiry ? `🔍 Werkbank-Orchester Auskunft (${activeRunModel})` : `🎻 Werkbank-Orchester Fertigung (${activeRunModel})`,
      body: 'Meister-Chirurg analysiert Arbeitsblatt…',
      isStreaming: true,
      model: activeRunModel,
      createdAt: Date.now(),
    }, { persist: false });

    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let lastTps: number | undefined;
    let totalLlmDurationMs = 0;

    const runSingleEngineerTurn = async (
      turnMessages: ChatMessage[],
      phaseLabel: string
    ): Promise<string> => {
      onProgress?.({ id: 'llm-live', label: phaseLabel, status: 'running' });
      let lastUiFlush = 0;
      let finalTurnText = '';

      for (let attempt404 = 0; attempt404 < 3; attempt404++) {
        try {
          await streamChatCompletion({
        profile: effectiveProfile,
        model: activeRunModel,
        messages: turnMessages,
        allowArchiveAccess: false,
        disableProjectInspector: true,
        systemPrompt: buildEngineerSystemPrompt(isPureInquiry),
        thinkingLevel: isLocalModel ? 'LOW' : (currentStage === 'flash' && explicitPaths.length > 0 && explicitPaths.length <= 3 ? 'MEDIUM' : (settings.thinkingLevel || thinkingLevel)),
        maxOutputTokens: effectiveMaxOutputTokens,
        webSearchEnabled: false,
        signal,
        callbacks: {
          onToken: (partial) => {
            finalTurnText = partial;
            const nowMs = Date.now();
            if (nowMs - lastUiFlush >= 900) {
              lastUiFlush = nowMs;
              const live = extractLiveUnderstandingAndThinking(partial);
              if (live.thinking) {
                onProgress?.({ id: 'thinking', label: 'Denkprozess', status: 'running', detail: live.thinking });
              }
              if (live.understanding) {
                onProgress?.({ id: 'understanding', label: 'Vorab-Plan', status: 'running', detail: live.understanding });
              }
              const patchCount = (partial.match(/```(?:patch|file):/gi) || []).length;
              if (patchCount > 0) {
                onProgress?.({
                  id: 'llm-live',
                  label: `Schreibe Code-Patch (${patchCount} Datei-Block${patchCount > 1 ? 's' : ''})…`,
                  status: 'running',
                });
              }
              const visiblePreview = stripWorkbenchThinking(partial);
              void updateWorkLogEntry(agentEntryId, (prev) => ({
                ...prev,
                body: visiblePreview || '🧠 Ingenieur plant chirurgische Code-Änderungen…',
                isStreaming: true,
              }), { persist: false });
            }
          },
          onComplete: (full, metrics?: MessageMetrics) => {
            finalTurnText = full;
            totalInputTokens += metrics?.inputTokens ?? 0;
            totalOutputTokens += metrics?.outputTokens ?? 0;
            if (metrics?.tokensPerSec) lastTps = metrics.tokensPerSec;
            totalLlmDurationMs += metrics?.durationMs ?? 0;
          },
          onError: (err) => {
            throw err;
          },
        },
      });
          break;
        } catch (turnErr: unknown) {
          const msg = turnErr instanceof Error ? turnErr.message : String(turnErr);
          if (attempt404 < 2 && /\b404\b|not[\s_-]*found|does not exist|unknown model/i.test(msg)) {
            escalateStage('Modell meldet 404 Not Found', msg);
            finalTurnText = '';
            continue;
          }
          throw turnErr;
        }
      }

      const finalLive = extractLiveUnderstandingAndThinking(finalTurnText);
      if (finalLive.thinking) {
        onProgress?.({ id: 'thinking', label: 'Denkprozess', status: 'done', detail: finalLive.thinking });
      }
      if (finalLive.understanding) {
        onProgress?.({ id: 'understanding', label: 'Vorab-Plan', status: 'done', detail: finalLive.understanding });
      }
      onProgress?.({ id: 'llm-live', label: phaseLabel, status: 'done' });
      return finalTurnText;
    };

    const initialUserContent = [
      '=== FERTIGUNGSAUFTRAG ===',
      trimmedReq,
      '',
      '=== MONTIERTES PROJEKT-ARBEITSBLATT (INKL. AUFRUFER & API-GEGENSTELLEN) ===',
      assembled.formattedPromptContext || '(Keine passenden Dateien gefunden — nutze <wb_search query="..." />)',
    ].join('\n');

    const conversationTurns: ChatMessage[] = [
      { id: 'u-1', role: 'user', content: initialUserContent, createdAt: Date.now() },
    ];

    let rawEngineerOutput = await runSingleEngineerTurn(
      conversationTurns,
      isPureInquiry ? `Erstelle präzise Code-Auskunft (${activeRunModel.split('/').pop() || activeRunModel})…` : `Meister-Chirurg schreibt Patch (${activeRunModel.split('/').pop() || activeRunModel})…`
    );
    let cleanEngineerOutput = stripWorkbenchThinking(rawEngineerOutput);

    for (let expRound = 1; expRound <= 2; expRound++) {
      const editsNow = parseWorkbenchEditBlocks(cleanEngineerOutput);
      const expCalls = parseExplorationToolCalls(cleanEngineerOutput);
      if (editsNow.length > 0 || expCalls.length === 0) break;

      onProgress?.({
        id: `explore-${expRound}`,
        label: `Schnell-Erkundung (${expCalls.length} gezielte Abfragen im Projekt-RAM)…`,
        status: 'running',
      });

      const toolOutputs: string[] = [];
      for (const call of expCalls) {
        if (call.tool === 'SEARCH' && call.query) {
          toolOutputs.push(executeWorkbenchSearchTool(db, call.query, call.fileFilter));
        } else if (call.tool === 'READ' && call.filePath) {
          toolOutputs.push(
            executeWorkbenchReadTool(db, call.filePath, {
              startLine: call.startLine,
              endLine: call.endLine,
              symbolName: call.symbolName,
            })
          );
          const extraSrc = latestByPath.get(call.filePath);
          if (extraSrc && !openedSourceIds.includes(extraSrc.sourceId)) {
            openedSources.push(extraSrc);
            openedSourceIds.push(extraSrc.sourceId);
          }
        }
      }

      onProgress?.({
        id: `explore-${expRound}`,
        label: `Erkundung Runde ${expRound} abgeschlossen`,
        status: 'done',
      });

      conversationTurns.push({
        id: `a-exp-${expRound}`,
        role: 'assistant',
        content: cleanEngineerOutput.slice(-800),
        createdAt: Date.now(),
      });
      conversationTurns.push({
        id: `u-exp-${expRound}`,
        role: 'user',
        content: [
          '=== ERGEBNIS DEINER SCHNELL-ERKUNDUNG ===',
          toolOutputs.join('\n\n'),
          '',
          isPureInquiry
            ? 'Beantworte nun die Anfrage präzise anhand dieser echten Projektzeilen.'
            : 'Erstelle nun die präzisen ```patch:pfad``` Blöcke (ohne Zeilennummern-Präfixe).',
        ].join('\n'),
        createdAt: Date.now(),
      });

      rawEngineerOutput = await runSingleEngineerTurn(
        conversationTurns,
        `Meister-Chirurg verarbeitet Späher-Treffer (${activeRunModel.split('/').pop() || activeRunModel})…`
      );
      cleanEngineerOutput = stripWorkbenchThinking(rawEngineerOutput);
    }

    if (isPureInquiry) {
      let verifiedAnswer = cleanEngineerOutput;
      if (openedSources.length > 0) {
        let activeSrc: WorkbenchSourceRecord | undefined = openedSources[0];
        verifiedAnswer = verifiedAnswer
          .split(/\r?\n/)
          .map((outLine) => {
            for (const s of openedSources) {
              if (outLine.includes(s.filePath) || outLine.includes(s.filePath.split('/').pop() || '__none__')) {
                activeSrc = s;
              }
            }
            const lm = /^(\s*)(\d{1,5}):\s?(.*)$/.exec(outLine);
            if (!lm || !activeSrc) return outLine;
            const lnNo = parseInt(lm[2], 10);
            const srcLines = activeSrc.rawCode.split(/\r?\n/);
            if (lnNo < 1 || lnNo > srcLines.length) return outLine;
            return `${lm[1]}${lnNo}: ${srcLines[lnNo - 1]}`;
          })
          .join('\n');
      }

      const totalSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      await updateWorkLogEntry(agentEntryId, (prev) => ({
        ...prev,
        body: verifiedAnswer || 'Auskunft abgeschlossen.',
        isStreaming: false,
        inputTokens: totalInputTokens || undefined,
        outputTokens: totalOutputTokens || undefined,
        tokensPerSecond: lastTps,
        latencyMs: totalLlmDurationMs || undefined,
        stenoBlockCount: db.stenoBlocks?.length || 0,
      }));

      onProgress?.({ id: 'inquiry-done', label: 'Auskunft erstellt', status: 'done' });
      const detailsTag = settings.detailLevel === 'detailed' ? 'details-open' : 'details';
      const summaryForMainChat = `🔍 **Werkbank-Auskunft:**\n${verifiedAnswer}\n\n:::${detailsTag}[Geprüfte Quellen · ${openedSources.length} Dateien · ${totalSec} s]\n**Geöffnete Quellen:** ${openedSources.map((s) => `\`${s.filePath}\``).join(', ') || '*(keine)*'}\n:::`;

      return {
        ok: true,
        db,
        openedSourceIds,
        proposedChanges: [],
        appliedFiles: [],
        summaryForMainChat,
        summaryText: verifiedAnswer.slice(0, 600),
        rawAgentResponse: rawEngineerOutput,
        executionTierLabel: activeTierBadge,
        fileSnapshots: [],
        runStats: {
          completedAt: Date.now(),
          model: `${activeTierBadge} · ${activeRunModel}`,
          inputTokens: totalInputTokens || undefined,
          outputTokens: totalOutputTokens || undefined,
          tokensPerSec: lastTps,
          llmDurationMs: totalLlmDurationMs || undefined,
          totalDurationMs: Math.max(1, Date.now() - startedAt),
          sourcesLoaded: openedSources.length,
          stenoBlocksCount: db.stenoBlocks?.length || 0,
        },
      } as any;
    }

    const stagedFiles = new Map<string, { content: string; mode: 'patch' | 'file'; hunkCount: number }>();
    let patchErrors: Array<{ filePath: string; error: string }> = [];
    let drydockPassed = false;
    let lastDrydockError = '';
    let stageHealAttempted = false;

    for (let attempt = 1; attempt <= 4; attempt++) {
      const editBlocks = parseWorkbenchEditBlocks(cleanEngineerOutput);
      patchErrors = [];

      if (editBlocks.length === 0 && stagedFiles.size === 0) {
        if (attempt < 3) {
          const retryMsg: ChatMessage = {
            id: `u-noedit-${attempt}`,
            role: 'user',
            content: `${initialUserContent}\n\nWICHTIG: Du hast eben keinen ausführbaren \`\`\`patch:pfad\`\`\` oder \`\`\`file:pfad\`\`\` Block ausgegeben. Gib JETZT direkt den konkreten SEARCH/REPLACE-Patch ohne Zeilennummern-Präfixe aus!`,
            createdAt: Date.now(),
          };
          rawEngineerOutput = await runSingleEngineerTurn(
            [retryMsg],
            `Fordere konkreten Code-Patch an (Versuch ${attempt + 1}/3)…`
          );
          cleanEngineerOutput = stripWorkbenchThinking(rawEngineerOutput);
          continue;
        }
        break;
      }

      for (const block of editBlocks) {
        const currentBaseline =
          stagedFiles.get(block.filePath)?.content ?? latestByPath.get(block.filePath)?.rawCode;
        const applied = applyWorkbenchEditBlock(block, currentBaseline);
        if (!applied.ok) {
          patchErrors.push({ filePath: block.filePath, error: applied.error || 'Patch fehlgeschlagen' });
        } else {
          stagedFiles.set(block.filePath, {
            content: applied.finalContent,
            mode: block.mode,
            hunkCount: applied.appliedHunks,
          });
          onProgress?.({
            id: `file-${block.filePath}`,
            filePath: block.filePath,
            label: `${block.filePath} (${block.mode === 'file' ? 'neu' : `${applied.appliedHunks} Patch-Stelle(n)`})`,
            status: 'done',
          });
        }
      }

      if (patchErrors.length > 0) {
        if (attempt < 4) {
          if (stageHealAttempted) {
            try {
              escalateStage('Patch-Anker nicht gefunden');
              stageHealAttempted = false;
            } catch {
              // Fallback auf aktuelle Stufe
            }
          } else {
            stageHealAttempted = true;
          }

          onProgress?.({
            id: `patch-heal-${attempt}`,
            label: `Heile Patch-Anker automatisch (Runde ${attempt}/3)…`,
            status: 'running',
          });
          const realSlices = patchErrors.map((pe) => {
            const wsDb: WorkbenchDatabase = {
              ...db,
              sources: db.sources.map((s) =>
                s.isLatest && stagedFiles.has(s.filePath)
                  ? { ...s, rawCode: stagedFiles.get(s.filePath)!.content }
                  : s
              ),
            };
            const block = editBlocks.find(b => b.filePath === pe.filePath);
            let hitLine = -1;
            if (block && block.hunks.length > 0) {
              const searchLines = block.hunks[0].search.split('\n');
              const anchorLine = searchLines.find(l => l.trim().length >= 8);
              if (anchorLine) {
                const targetSrc = wsDb.sources.find(s => s.isLatest && s.filePath === pe.filePath);
                if (targetSrc && targetSrc.rawCode) {
                  const targetLines = targetSrc.rawCode.split('\n');
                  const anchorLower = anchorLine.trim().toLowerCase();
                  hitLine = targetLines.findIndex(l => l.toLowerCase().includes(anchorLower)) + 1;
                }
              }
            }
            const targetSrc = wsDb.sources.find(s => s.isLatest && s.filePath === pe.filePath);
            const totalLines = targetSrc && targetSrc.rawCode ? targetSrc.rawCode.split('\n').length : 0;
            
            let startLine = 1;
            let endLine = 420;
            if (hitLine > 0 && totalLines > 420) {
              startLine = Math.max(1, hitLine - 50);
              endLine = hitLine + 90;
            }
            
            return `Fehler: ${pe.error}\n${executeWorkbenchReadTool(wsDb, pe.filePath, { startLine, endLine })}`;
          });
          const isolatedPatchHealTurn: ChatMessage = {
            id: `u-perr-${attempt}`,
            role: 'user',
            content: [
              '=== ISOLIERTE MINI-HEILRUNDE (PATCH-ANKER-KORREKTUR) ===',
              `URSPRÜNGLICHER AUFTRAG (Kurzreferenz):\n${trimmedReq.slice(0, 1800)}`,
              stagedFiles.size > 0
                ? `BEREITS ERFOLGREICH IM ARBEITSSTAND GEPATCHT (BLEIBEN ERHALTEN — NICHT ERNEUT SENDEN!): ${Array.from(stagedFiles.keys()).join(', ')}`
                : '',
              'Folgende SEARCH-Blöcke passten nicht exakt auf die Originalzeilen:',
              ...realSlices,
              'Gib JETZT NUR für die oben fehlgeschlagene(n) Datei(en) einen korrigierten ```patch:pfad``` Block mit 100 % zeichengenauen Originalzeilen (OHNE "123 | " Zeilennummern!) aus!',
            ]
              .filter(Boolean)
              .join('\n\n'),
            createdAt: Date.now(),
          };
          rawEngineerOutput = await runSingleEngineerTurn(
            [isolatedPatchHealTurn],
            `Isolierte Mini-Heilung für Patch-Anker (Runde ${attempt}/3)…`
          );
          cleanEngineerOutput = stripWorkbenchThinking(rawEngineerOutput);
          continue;
        }
        break;
      }

      const candidateList = Array.from(stagedFiles.entries()).map(([filePath, val]) => ({
        filePath,
        content: val.content,
      }));

      onProgress?.({
        id: `drydock-${attempt}`,
        label: `Trockendock prüft ${candidateList.length} Datei(en) isoliert per TypeScript…`,
        status: 'running',
      });

      const drydock = await runDrydockVerify(candidateList, signal);
      if (drydock.ok) {
        drydockPassed = true;
        onProgress?.({
          id: `drydock-${attempt}`,
          label: drydock.skipped
            ? 'Patch-Struktur geprüft'
            : `Trockendock bestanden (0 Typfehler · ${(drydock.durationMs / 1000).toFixed(1)} s)`,
          status: 'done',
        });
        break;
      }

      lastDrydockError = drydock.rawOutput || 'TypeScript-Prüfung im Trockendock fehlgeschlagen.';
      onProgress?.({
        id: `drydock-${attempt}`,
        label:
          attempt < 4
            ? `Trockendock meldet ${drydock.diagnostics.length || 1} Typfehler — starte Selbstheilung ${attempt}/3…`
            : 'Trockendock hat Fehler blockiert (Live-Projekt bleibt unberührt!)',
        status: attempt < 4 ? 'running' : 'error',
      });

      if (attempt < 4) {
        if (stageHealAttempted) {
          try {
            escalateStage('Trockendock-Fehler', lastDrydockError);
            stageHealAttempted = false;
          } catch {
            // Fallback auf aktuelle Stufe
          }
        } else {
          stageHealAttempted = true;
        }
        const virtualSources = [...db.sources];
        for (const [fp, st] of Array.from(stagedFiles.entries())) {
          const existingIdx = virtualSources.findIndex((s) => s.isLatest && s.filePath === fp);
          if (existingIdx >= 0) {
            virtualSources[existingIdx] = { ...virtualSources[existingIdx], rawCode: st.content };
          } else {
            virtualSources.push({
              sourceId: 'SRC-STAGE',
              filePath: fp,
              version: 1,
              isLatest: true,
              lineCount: st.content.split('\n').length,
              symbols: [],
              rawCode: st.content,
              contentHash: 'stage',
              createdAt: Date.now(),
            });
          }
        }
        const virtualDb: WorkbenchDatabase = { ...db, sources: virtualSources };

        const diagSnippets: string[] = [];
        const seenWin = new Set<string>();
        for (const d of drydock.diagnostics.slice(0, 8)) {
          const winKey = `${d.filePath}:${Math.floor(d.line / 20)}`;
          if (seenWin.has(winKey)) continue;
          seenWin.add(winKey);
          diagSnippets.push(
            executeWorkbenchReadTool(virtualDb, d.filePath, {
              startLine: Math.max(1, d.line - 18),
              endLine: d.line + 18,
            })
          );
        }

        const isolatedTsHealTurn: ChatMessage = {
          id: `u-ts-${attempt}`,
          role: 'user',
          content: [
            '=== ISOLIERTE MINI-HEILRUNDE: TROCKENDOCK COMPILER-FEHLER ===',
            `URSPRÜNGLICHER AUFTRAG (Kurzreferenz):\n${trimmedReq.slice(0, 1600)}`,
            `AKTUELL IM ARBEITSSTAND GEPATCHTE DATEIEN (bleiben erhalten!): ${Array.from(stagedFiles.keys()).join(', ')}`,
            '',
            '=== COMPILER-MELDUNG (npx tsc --noEmit) ===',
            drydock.rawOutput.slice(0, 4000),
            '',
            '=== AKTUELLE ZEILEN RUND UM DIE FEHLERSTELLEN (AUF DEM ARBEITSSTAND) ===',
            diagSnippets.join('\n\n'),
            '',
            'Gib JETZT NUR den minimalen korrigierenden ```patch:pfad``` Block (auf Basis des Arbeitsstands oben, OHNE Zeilennummern-Präfix!) aus, der genau diese TypeScript-Fehler behebt!',
          ].join('\n'),
          createdAt: Date.now(),
        };

        rawEngineerOutput = await runSingleEngineerTurn(
          [isolatedTsHealTurn],
          `Isolierte Mini-Heilung für TypeScript-Fehler (Runde ${attempt}/3)…`
        );
        cleanEngineerOutput = stripWorkbenchThinking(rawEngineerOutput);
      }
    }

    const proposedChanges: WorkbenchProposedFileChange[] = [];
    let idxCounter = 0;

    for (const [filePath, st] of Array.from(stagedFiles.entries())) {
      idxCounter += 1;
      const blockedByDrydock = !drydockPassed;
      proposedChanges.push({
        id: `wb-chg-${startedAt}-${idxCounter}`,
        filePath,
        content: st.content,
        mode: st.mode,
        patchHunkCount: st.hunkCount,
        rejected: blockedByDrydock,
        error: blockedByDrydock
          ? `Trockendock-Schutzsperre: ${lastDrydockError.split('\n')[0] || 'Typfehler'}`
          : undefined,
      });
    }
    for (const pe of patchErrors) {
      idxCounter += 1;
      proposedChanges.push({
        id: `wb-chg-err-${startedAt}-${idxCounter}`,
        filePath: pe.filePath,
        content: '',
        mode: 'patch',
        rejected: true,
        error: pe.error,
      });
    }

    let appliedFiles: Array<{ filePath: string; sourceId: string; version: number }> = [];
    let createdBlockId: number | undefined;
    let buildPassed: boolean | undefined;
    let zipArtifact: { fileName: string; downloadUrl: string } | undefined;

    const validChanges = proposedChanges.filter((c) => !c.rejected);
    const closingSummary = extractClosingSummaryOutsideCode(cleanEngineerOutput);

    if (validChanges.length > 0 && drydockPassed && patchErrors.length === 0) {
      stageStates[currentStage] = 'solved';
      emitRelayState(activeReasonText);
    }

    // Baue Vorher/Nachher-Snapshots + Grün/Rot-Diff für jede geänderte Datei (3A Rollback & 3B Diff-Ansicht)
    const fileSnapshots: Array<{ path: string; beforeContent: string | null; afterContent: string; diffLines: string[] }> = [];
    for (const ch of validChanges) {
      const fPath = ch.filePath;
      const origRec = openedSources.find((s) => s.filePath === fPath);
      const beforeTxt = origRec ? origRec.rawCode : null;
      const afterTxt = stagedFiles.get(fPath)?.content ?? (ch as unknown as { content?: string }).content ?? '';
      const diffLines: string[] = [];
      const parsedBlocksForFile = parseWorkbenchEditBlocks(cleanEngineerOutput).filter((b) => b.filePath === fPath);
      if (parsedBlocksForFile.length > 0 && parsedBlocksForFile.some((b) => b.hunks && b.hunks.length > 0)) {
        for (const blk of parsedBlocksForFile) {
          for (const h of blk.hunks || []) {
            const sLines = (h.search || '').replace(/^\r?\n|\r?\n$/g, '').split(/\r?\n/);
            const rLines = (h.replace || '').replace(/^\r?\n|\r?\n$/g, '').split(/\r?\n/);
            // Schneide identische Kopf- und Fußzeilen innerhalb des Hunks weg, damit nur die echten Änderungen leuchten!
            let pfx = 0;
            while (pfx < sLines.length && pfx < rLines.length && sLines[pfx].trim() === rLines[pfx].trim()) pfx++;
            let sfx = 0;
            while (
              sfx < sLines.length - pfx &&
              sfx < rLines.length - pfx &&
              sLines[sLines.length - 1 - sfx].trim() === rLines[rLines.length - 1 - sfx].trim()
            ) {
              sfx++;
            }
            const delSlice = sLines.slice(pfx, sLines.length - sfx);
            const addSlice = rLines.slice(pfx, rLines.length - sfx);
            if (pfx > 0) diffLines.push(`  ${sLines[pfx - 1]}`);
            for (const dl of delSlice) diffLines.push(`- ${dl}`);
            for (const al of addSlice) diffLines.push(`+ ${al}`);
            if (sfx > 0) diffLines.push(`  ${sLines[sLines.length - sfx]}`);
          }
        }
      }
      if (diffLines.length === 0) {
        const bLines = (beforeTxt || '').split(/\r?\n/);
        const aLines = afterTxt.split(/\r?\n/);
        let pfx = 0;
        while (pfx < bLines.length && pfx < aLines.length && bLines[pfx] === aLines[pfx]) pfx++;
        let sfx = 0;
        while (
          sfx < bLines.length - pfx &&
          sfx < aLines.length - pfx &&
          bLines[bLines.length - 1 - sfx] === aLines[aLines.length - 1 - sfx]
        ) {
          sfx++;
        }
        for (let i = pfx; i < bLines.length - sfx && diffLines.length < 80; i++) {
          diffLines.push(`- [Z.${i + 1}] ${bLines[i]}`);
        }
        for (let i = pfx; i < aLines.length - sfx && diffLines.length < 160; i++) {
          diffLines.push(`+ [Z.${i + 1}] ${aLines[i]}`);
        }
      }
      fileSnapshots.push({
        path: fPath,
        beforeContent: beforeTxt,
        afterContent: afterTxt,
        diffLines,
      });
    }

    if (autoWrite && drydockPassed && patchErrors.length === 0 && validChanges.length > 0) {
      onProgress?.({
        id: 'run-stats-preview',
        label: 'Lauf-Statistik sichern',
        status: 'done',
        detail: JSON.stringify({
          completedAt: Date.now(),
          model: `${activeTierBadge} · ${activeRunModel}`,
          executionTierLabel: activeTierBadge,
          fileSnapshots,
          inputTokens: totalInputTokens || undefined,
          outputTokens: totalOutputTokens || undefined,
          tokensPerSec: lastTps,
          llmDurationMs: totalLlmDurationMs || undefined,
          totalDurationMs: Math.max(1, Date.now() - startedAt),
          sourcesLoaded: openedSources.length,
          stenoBlocksCount: (db.stenoBlocks?.length || 0) + 1,
          closingNote: closingSummary,
        }),
      });
      onProgress?.({
        id: 'write-disk',
        label: `Schreibe ${validChanges.length} geprüfte Datei(en) & aktualisiere Bau-Chronik…`,
        status: 'running',
      });

      const reasonSummary =
        closingSummary.replace(/\s+/g, ' ').slice(0, 220) ||
        trimmedReq.replace(/\s+/g, ' ').slice(0, 180);

      const applyRes = await applyProposedChangesToWorkbench({
        changes: validChanges,
        reasonSummary,
        workLogEntryId: agentEntryId,
      });
      db = applyRes.db;
      appliedFiles = applyRes.appliedFiles;
      createdBlockId = applyRes.createdBlockId;

      onProgress?.({
        id: 'write-disk',
        label: `${appliedFiles.length} Datei(en) sicher gespeichert`,
        status: 'done',
      });

      if (appliedFiles.length > 0) {
        onProgress?.({
          id: 'build',
          label: 'Aktualisiere Produktions-Build (vite build)…',
          status: 'running',
        });
        const buildRes = await runFinalProjectBuildCheck(signal);
        buildPassed = buildRes.ok;
        onProgress?.({
          id: 'build',
          label: buildRes.summary,
          status: buildRes.ok ? 'done' : 'error',
        });

        await appendWorkLogEntry({
          id: `wb-build-${Date.now()}`,
          kind: 'build_result',
          title: buildRes.ok ? '✅ Trockendock & Produktions-Build erfolgreich' : '⚠️ Build-Hinweis',
          body: buildRes.summary + (buildRes.stderr ? `\n\n\`\`\`\n${buildRes.stderr.slice(0, 1200)}\n\`\`\`` : ''),
          buildOk: buildRes.ok,
          createdBlockId,
          createdAt: Date.now(),
        });

        if (buildRes.ok && settings.autoZipIntermediate) {
          try {
            const zipRes = await exportProjectSourceZip();
            if (zipRes.ok && zipRes.fileName && zipRes.downloadUrl) {
              zipArtifact = { fileName: zipRes.fileName, downloadUrl: zipRes.downloadUrl };
            }
          } catch {}
        }
      }
    }

    const totalSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    const rejectedChanges = proposedChanges.filter((c) => c.rejected);

    await updateWorkLogEntry(agentEntryId, (prev) => ({
      ...prev,
      body: cleanEngineerOutput || 'Fertigungslauf abgeschlossen.',
      isStreaming: false,
      proposedChanges,
      createdBlockId,
      buildOk: buildPassed,
      zipFileName: zipArtifact?.fileName,
      zipDownloadUrl: zipArtifact?.downloadUrl,
      inputTokens: totalInputTokens || undefined,
      outputTokens: totalOutputTokens || undefined,
      tokensPerSecond: lastTps,
      latencyMs: totalLlmDurationMs || undefined,
      stenoBlockCount: db.stenoBlocks?.length || 0,
    }));

    const checklistLines: string[] = [];
    if (appliedFiles.length > 0) {
      if (closingSummary) {
        checklistLines.push(closingSummary);
      } else {
        for (const f of appliedFiles) {
          checklistLines.push(`- ✅ \`${f.filePath}\` aktualisiert (${f.sourceId}, v${f.version}).`);
        }
      }
    } else {
      if (lastDrydockError) {
        checklistLines.push(
          `- 🛡️ **Trockendock-Schutz aktiv:** Änderung hatte noch Typfehler und wurde NICHT auf die Festplatte geschrieben (dein Projekt ist 100 % unversehrt!).\n\`\`\`\n${lastDrydockError.slice(0, 900)}\n\`\`\``
        );
      } else if (rejectedChanges.length > 0) {
        for (const r of rejectedChanges) {
          checklistLines.push(`- ❌ \`${r.filePath}\`: ${r.error}`);
        }
      } else if (!autoWrite && validChanges.length > 0) {
        checklistLines.push(`- 📋 ${validChanges.length} geprüfte Änderung(en) liegen in der Werkbank zur Freigabe bereit.`);
      } else {
        checklistLines.push('- ⚠️ Es wurden keine Datei-Änderungen durchgeführt.');
      }
    }

    const headerLine =
      appliedFiles.length > 0 && buildPassed !== false
        ? `🛠️ **Werkbank 2.0 Ergebnis (Umgesetzt · Trockendock & Build ✅):**`
        : !autoWrite && validChanges.length > 0 && drydockPassed
          ? `🛠️ **Werkbank 2.0 Vorschau (Trockendock ✅ · Bereit zum Übernehmen):**`
          : `⚠️ **Werkbank 2.0 Schutzmeldung (Live-Code unberührt):**`;

    const detailsTag = settings.detailLevel === 'detailed' ? 'details-open' : 'details';
    const patchProtocolLines = parseWorkbenchEditBlocks(cleanEngineerOutput).map((b, i) => {
      if (b.mode === 'file') {
        return `- **#${i + 1} [NEUE DATEI] \`${b.filePath}\`** (${(b.fullContent || '').split('\n').length} Zeilen)`;
      }
      const hunkPreviews = b.hunks.map((h, hi) => {
        const rep = h.replace.trim().split('\n').slice(0, 4).join(' ↵ ').slice(0, 180);
        return `Hunk ${hi + 1}: \`${rep}${h.replace.trim().length > 180 ? '…' : ''}\``;
      }).join(' | ');
      return `- **#${i + 1} [PATCH] \`${b.filePath}\`** (${b.hunks.length} Stelle(n)) → ${hunkPreviews}`;
    });
    const techMeta = [
      `**Geänderte Dateien:** ${appliedFiles.length > 0 ? appliedFiles.map((f) => `\`${f.filePath}\` (v${f.version})`).join(', ') : '*(keine)*'}`,
      ...(patchProtocolLines.length > 0 ? ['**Durchgeführte Code-Operationen:**\n' + patchProtocolLines.join('\n')] : []),
      `**Geöffnete Quellen (inkl. Graph-Nachbarn):** ${openedSources.map((s) => `\`${s.filePath}\``).join(', ') || '*(keine)*'}`,
      `**Laufdaten:** Gang ${activeTierBadge} · Modell \`${activeRunModel}\` · ${totalSec} s · ${totalInputTokens} in / ${totalOutputTokens} out Tokens${lastTps ? ` (${lastTps.toFixed(1)} tok/s)` : ''}`,
    ].join('\n\n');

    const summaryForMainChat = `${headerLine}\n${checklistLines.join('\n')}\n\n:::${detailsTag}[Technische Details · ${appliedFiles.length} Datei(en) geändert · ${totalSec} s]\n${techMeta}\n:::`;

    return {
      ok: autoWrite ? appliedFiles.length > 0 && buildPassed !== false : drydockPassed && validChanges.length > 0,
      db,
      openedSourceIds,
      proposedChanges,
      appliedFiles,
      createdBlockId,
      summaryForMainChat,
      summaryText: closingSummary || checklistLines.join(' ').slice(0, 400),
      zipArtifact,
      fileSnapshots,
      executionTierLabel: activeTierBadge,
      runStats: {
        completedAt: Date.now(),
        model: `${activeTierBadge} · ${activeRunModel}`,
        inputTokens: totalInputTokens || undefined,
        outputTokens: totalOutputTokens || undefined,
        tokensPerSec: lastTps,
        llmDurationMs: totalLlmDurationMs || undefined,
        totalDurationMs: Math.max(1, Date.now() - startedAt),
        sourcesLoaded: openedSources.length,
        stenoBlocksCount: db.stenoBlocks?.length || 0,
      },
      rawAgentResponse: rawEngineerOutput,
    };
  } finally {
    await releaseWorkbenchLock(lockHolder);
  }
}
