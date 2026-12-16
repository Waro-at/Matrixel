import { MxModelSelector } from '../../core/models/MxModelSelector';
import { MxSelect } from '../../core/ui/MxSelect';
import {
  getWorkbenchContextBudget,
  setWorkbenchContextBudget,
  getWorkbenchExecutionTier,
  setWorkbenchExecutionTier,
  subscribeWorkbenchExecutionTier,
  getWorkbenchTierModels,
  setWorkbenchTierModels,
  type WorkbenchExecutionTier,
  type WorkbenchTierModels,
} from './workbenchAgent';
import {
  clearWorkLogMessages,
  deleteWorkbenchProject,
  writeWorkbenchFileToProject,
} from './workbenchDb';
import type { ConversationWorkbenchSettings } from '../../types/chat';
import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cloud,
  Database,
  Download,
  FolderGit2,
  Loader2,
  Package,
  Plus,
  Send,
  Settings2,
  Square,
  Cpu,
  Star,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  loadWorkbenchDb,
  subscribeWorkbenchDbChange,
  listKnownWorkbenchProjects,
  listWorkbenchProjects,
  syncWorkbenchWithCloudNow,
  MATRIXEL_CORE_WORKBENCH_ID,
  WorkbenchProjectMeta,
  removeQueuedWorkbenchOrder,
  type WorkbenchQueuedOrder,
} from './workbenchDb';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  formatWorkbenchDuration,
  getWorkbenchAgentSettings,
  saveWorkbenchAgentSettings,
  WorkbenchAgentSettings,
  WorkbenchRunStats,
} from './workbenchAgent';
import { scanProjectFromServer } from './codeIngestor';
import { HebammeWindowHelpButton } from '../hebamme/HebammeWindowHelpButton';

export interface WorkbenchProgressStep {
  id: string;
  label: string;
  status: 'running' | 'done' | 'error';
  filePath?: string;
  detail?: string;
}

export interface WorkbenchRunResult {
  ok: boolean;
  summaryText?: string;
  summaryForMainChat?: string;
  appliedFiles?: Array<{ filePath: string; sourceId: string; version: number }>;
  zipArtifact?: { fileName: string; downloadUrl: string };
  runStats?: WorkbenchRunStats;
}

interface StoredRunCard {
  id: string;
  createdAt: number;
  shortTitle: string;
  understanding: string;
  thinking?: string;
  steps: WorkbenchProgressStep[];
  closingNote: string;
  zipArtifact?: { fileName: string; downloadUrl: string };
  runStats?: WorkbenchRunStats;
  isFinished: boolean;
  ok: boolean;
}

export interface WorkbenchPanelProps {
  isOpen: boolean;
  onClose: () => void;
  activeProjectId: string | null;
  isProjectLinked: boolean;
  onLinkProject: (projectId: string) => void;
  onCreateProject: (name: string) => void;
  onUnlinkProject: () => void;
  projectChatCounts?: Record<string, number>;
  autoWrite?: boolean;
  onToggleAutoWrite?: () => void;
  isRunning?: boolean;
  activeModelLabel?: string;
  availableModelOptions?: Array<{ value: string; label: string; group: 'cloud' | 'local' }>;
  externalOrder?: { id: number; requirement: string } | null;
  onExternalOrderComplete?: (summaryForMainChat: string, targetConversationId?: string) => void;
  onRunOrder?: (
    instruction: string,
    onProgress?: (step: WorkbenchProgressStep) => void
  ) => Promise<WorkbenchRunResult | void>;
  onStopRun?: () => void;
  onOpenDatabaseModal?: () => void;
  onOpenWorkbenchInspector?: () => void;
  onManageModels?: () => void;
  chatWbSettings?: ConversationWorkbenchSettings;
  defaultMaintenanceModel?: string;
  onUpdateChatWbSettings?: (patch: Partial<ConversationWorkbenchSettings>) => void;
  assistantModelGroups?: Array<{ groupLabel: string; items: Array<{ value: string; label: string }> }>;
}

function makeShortOrderTitle(raw: string): string {
  const firstLine =
    raw
      .split('\n')
      .map((l) => l.replace(/^[#*\->\s]+/, '').trim())
      .find((l) => l.length > 3) || 'Auftrag';
  return firstLine.length > 62 ? firstLine.slice(0, 60) + '…' : firstLine;
}

function cardsStorageKey(projectId: string | null): string {
  return `matrixel_wb_human_cards_v2_${projectId || '__unlinked__'}`;
}

function readStoredCardsForProject(projectId: string | null): StoredRunCard[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(cardsStorageKey(projectId)) || '[]');
    return Array.isArray(parsed) ? parsed.slice(-15) : [];
  } catch {
    return [];
  }
}

export const WorkbenchPanel: React.FC<WorkbenchPanelProps> = ({
  isOpen,
  onClose,
  activeProjectId,
  isProjectLinked,
  onLinkProject,
  onCreateProject,
  onUnlinkProject,
  autoWrite = true,
  onToggleAutoWrite,
  isRunning = false,
  activeModelLabel = '',
  availableModelOptions = [],
  externalOrder,
  onExternalOrderComplete,
  onRunOrder,
  onStopRun,
  onOpenDatabaseModal,
  onOpenWorkbenchInspector,
  onManageModels,
  chatWbSettings,
  defaultMaintenanceModel = 'auto',
  onUpdateChatWbSettings,
  assistantModelGroups = [],
  projectChatCounts = {},
}) => {
  const [projects, setProjects] = useState<WorkbenchProjectMeta[]>([]);
  const [blockCount, setBlockCount] = useState<number>(0);
  const [fileCount, setFileCount] = useState<number>(0);
  const [queuedOrders, setQueuedOrders] = useState<WorkbenchQueuedOrder[]>([]);
  const [wbTier, setWbTier] = useState<WorkbenchExecutionTier>(() => getWorkbenchExecutionTier());
  const [wbTierModels, setWbTierModelsState] = useState<WorkbenchTierModels>(() => getWorkbenchTierModels());
  const [wbCharBudget, setWbCharBudgetState] = useState<number>(() => getWorkbenchContextBudget());
  useEffect(() => {
    return subscribeWorkbenchExecutionTier(() => {
      setWbTier(getWorkbenchExecutionTier());
      setWbTierModelsState(getWorkbenchTierModels());
      setWbCharBudgetState(getWorkbenchContextBudget());
    });
  }, []);

  useEffect(() => {
    if (availableModelOptions.length === 0) return;
    const validSet = new Set(availableModelOptions.map((o) => o.value));
    const current = getWorkbenchTierModels();
    const resolveValidOrEmpty = (rawVal: string, onlyLocal: boolean): string => {
      const clean = (rawVal || '').trim();
      if (!clean) return '';
      if (validSet.has(clean)) {
        if (onlyLocal) {
          const hit = availableModelOptions.find((o) => o.value === clean);
          return hit?.group === 'local' ? clean : '';
        }
        return clean;
      }
      const suffixHit = availableModelOptions.find(
        (o) => (!onlyLocal || o.group === 'local') && o.value.endsWith(`::${clean}`)
      );
      return suffixHit ? suffixHit.value : '';
    };
    const nextLocal = resolveValidOrEmpty(current.local, true);
    const nextFlash = resolveValidOrEmpty(current.flash, false);
    const nextFlagship = resolveValidOrEmpty(current.flagship, false);
    if (
      nextLocal !== current.local ||
      nextFlash !== current.flash ||
      nextFlagship !== current.flagship
    ) {
      const cleaned = setWorkbenchTierModels({
        local: nextLocal,
        flash: nextFlash,
        flagship: nextFlagship,
      });
      setWbTierModelsState(cleaned);
    }
  }, [availableModelOptions]);

  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [expandedDiffKeys, setExpandedDiffKeys] = useState<Record<string, boolean>>({});
  const [rollingBackCardId, setRollingBackCardId] = useState<string | null>(null);

  const toggleDiffKey = (key: string) => {
    setExpandedDiffKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleResetWorkbenchHistory = () => {
    setCards([]);
    persistCards([]);
    void clearWorkLogMessages().catch(() => {});
  };

  const handleRollbackCard = async (card: any) => {
    if (!card.fileSnapshots || card.fileSnapshots.length === 0) return;
    setRollingBackCardId(card.id);
    try {
      let allOk = true;
      for (const snap of card.fileSnapshots) {
        if (snap.beforeContent !== null && snap.beforeContent !== undefined) {
          const writeRes = await writeWorkbenchFileToProject(snap.path, snap.beforeContent);
          if (!writeRes.ok) {
            allOk = false;
            console.error('Rollback Schreibfehler:', snap.path, writeRes.error);
          }
        }
      }
      if (allOk) {
        await scanProjectFromServer().catch(() => {});
        await refreshMeta().catch(() => {});
        setCards((prev) => {
          const updated = prev.map((c) => (c.id === card.id ? ({ ...c, rolledBack: true } as StoredRunCard) : c));
          persistCards(updated);
          return updated;
        });
      }
    } catch (err) {
      console.error('Rollback fehlgeschlagen:', err);
    } finally {
      setRollingBackCardId(null);
    }
  };
  const [hebammeActiveSpot, setHebammeActiveSpot] = useState<string | null>(null);
  useEffect(() => {
    const onSpot = (e: Event) => setHebammeActiveSpot((e as CustomEvent<string | null>).detail ?? null);
    window.addEventListener('matrixel:hebamme-active-spot', onSpot);
    return () => window.removeEventListener('matrixel:hebamme-active-spot', onSpot);
  }, []);
  const [pickerTab, setPickerTab] = useState<'cloud' | 'ollama' | 'lmstudio'>('cloud');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [forgeOpen, setForgeOpen] = useState(false);
  const [cabinetOpen, setCabinetOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [newProjOpen, setNewProjOpen] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [orderText, setOrderText] = useState('');
  const [agentCfg, setAgentCfg] = useState<WorkbenchAgentSettings>(() => getWorkbenchAgentSettings());

  const [cards, setCards] = useState<StoredRunCard[]>([]);
  // Manuelles Auf-/Zuklappen mit der Maus pro Karte (undefined = folgt Modus Einfach vs. Ausführlich)
  const [manualExpand, setManualExpand] = useState<Record<string, boolean>>({});
  const [forgingNow, setForgingNow] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudSyncMsg, setCloudSyncMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const FORGE_RESULTS_STORAGE_KEY = 'matrixel_wb_forge_results_v1';
  const [forgeResults, setForgeResultsState] = useState<
    Array<{ label: string; ok: boolean; fileName?: string; downloadUrl?: string; message?: string }>
  >(() => {
    try {
      const raw = localStorage.getItem('matrixel_wb_forge_results_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const setForgeResults = (next: 
    Array<{ label: string; ok: boolean; fileName?: string; downloadUrl?: string; message?: string }>
  ) => {
    setForgeResultsState(next);
    try {
      if (next.length > 0) localStorage.setItem(FORGE_RESULTS_STORAGE_KEY, JSON.stringify(next));
      else localStorage.removeItem(FORGE_RESULTS_STORAGE_KEY);
    } catch {}
  };

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastExternalOrderIdRef = useRef<number>(0);

  const refreshMeta = async () => {
    const fallback = listKnownWorkbenchProjects();
    setProjects((prev) => (prev.length > 0 ? prev : fallback));
    try {
      const full = await listWorkbenchProjects();
      if (full.length > 0) {
        setProjects(
          full.map((p) => ({
            id: p.projectId,
            title: p.projectName || p.projectId,
            updatedAt: p.updatedAt,
            fileCount: p.fileCount,
            blockCount: p.blockCount,
          }))
        );
      }
    } catch {}
    if (isProjectLinked && activeProjectId) {
      const db = await loadWorkbenchDb(activeProjectId);
      setBlockCount(db.stenoBlocks?.length || 0);
      setFileCount((db.sources || []).filter((s) => s.isLatest && s.filePath !== '__REPO_MAP__.md').length);
      setQueuedOrders(db.queuedOrders || []);
    } else {
      setBlockCount(0);
      setFileCount(0);
      setQueuedOrders([]);
    }
  };

  const refreshingMetaRef = React.useRef(false);
  useEffect(() => {
    if (!isOpen) return;
    return subscribeWorkbenchDbChange(() => {
      if (refreshingMetaRef.current) return;
      refreshingMetaRef.current = true;
      Promise.resolve(refreshMeta()).finally(() => {
        window.setTimeout(() => { refreshingMetaRef.current = false; }, 800);
      });
    });
  }, [isOpen, isProjectLinked, activeProjectId]);

  const [dupProjWarn, setDupProjWarn] = useState<string | null>(null);
  const tryCreateOrWarnDuplicate = (rawName: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    const norm = clean.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const existing = projects.find(
      (p) => p.title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '') === norm || p.id.toLowerCase() === norm
    );
    if (existing) {
      setDupProjWarn(
        t('wbPanel.projectAlreadyExistsWarn', {
          name: existing.title,
          defaultValue: `Projekt „${existing.title}“ existiert bereits – bitte direkt oben in der Liste anklicken.`,
        })
      );
      return;
    }
    setDupProjWarn(null);
    onCreateProject(clean);
    setNewProjName('');
    setNewProjOpen(false);
    setCabinetOpen(false);
  };

  const handleCloudSyncNow = async () => {
    if (cloudSyncing) return;
    setCloudSyncing(true);
    setCloudSyncMsg(null);
    try {
      const res = await syncWorkbenchWithCloudNow(activeProjectId || MATRIXEL_CORE_WORKBENCH_ID);
      if (res.ok) {
        await refreshMeta();
        const dirLabel = res.direction === 'pulled' ? t('wbPanel.cloudPulled') : t('wbPanel.cloudPushed');
        setCloudSyncMsg({
          ok: true,
          text: t('wbPanel.cloudSyncOk', { dir: dirLabel, files: res.fileCount ?? 0, blocks: res.blockCount ?? 0 }),
        });
      } else {
        setCloudSyncMsg({ ok: false, text: res.error || t('wbPanel.cloudSyncUnavailable') });
      }
    } catch (e: any) {
      setCloudSyncMsg({ ok: false, text: e?.message || t('wbPanel.cloudSyncFailed') });
    } finally {
      setCloudSyncing(false);
      setTimeout(() => setCloudSyncMsg(null), 9000);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setAgentCfg(getWorkbenchAgentSettings());
    void refreshMeta();
    try {
      const saved = JSON.parse(window.localStorage.getItem(cardsStorageKey(activeProjectId)) || '[]');
      if (Array.isArray(saved)) setCards(saved.slice(-15));
    } catch {
      setCards([]);
    }
  }, [isOpen, activeProjectId, isProjectLinked]);

  const { t, language, locale } = useTranslation();
  const [wbStageBackdrop, setWbStageBackdrop] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem('matrixel.workbench.backdrop.v1');
      if (v === '0') return false;
      if (v === '1') return true;
      return typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;
    } catch {
      return true;
    }
  });
  const toggleWbStageBackdrop = () => {
    const next = !wbStageBackdrop;
    setWbStageBackdrop(next);
    window.dispatchEvent(new CustomEvent('matrixel:workbench-layout', { detail: next ? 'backdrop' : 'split' }));
  };
  const [planExpand, setPlanExpand] = useState<Record<string, boolean>>({});
  const [localRunning, setLocalRunning] = useState(false);
  const [syncingSources, setSyncingSources] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const effectiveBusy = Boolean(isRunning || localRunning);
  useEffect(function __wbAutoScrollEffect() {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 180 || effectiveBusy) {
      el.scrollTop = el.scrollHeight;
    }
  }, [cards]);

  const handleManualSyncSources = async () => {
    if (syncingSources) return;
    setSyncingSources(true);
    setSyncNotice(null);
    try {
      const r = await scanProjectFromServer();
      await refreshMeta();
      setSyncNotice(t('wbPanel.sourcesSynced', { added: r.addedFiles, updated: r.updatedFiles, unchanged: r.unchangedFiles }));
    } catch (e) {
      setSyncNotice(`⚠ ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSyncingSources(false);
    }
  };

  const handleImmediateStop = () => {
    onStopRun?.();
    setLocalRunning(false);
    setCards((prev) => {
      const next = prev.map((c) =>
        c.isFinished
          ? c
          : {
              ...c,
              steps: c.steps.map((st) => (st.status === 'running' ? { ...st, status: 'error' as const } : st)),
              closingNote: c.closingNote || t('wbPanel.abortedByUser'),
              isFinished: true,
              ok: false,
            }
      );
      persistCards(next);
      return next;
    });
  };

  useEffect(() => {
    if (effectiveBusy) return;
    const timer = setTimeout(() => {
      setCards((prev) => {
        if (!prev.some((c) => !c.isFinished)) return prev;
        const cleaned = prev.map((c) =>
          c.isFinished
            ? c
            : {
                ...c,
                steps: c.steps.map((st) => (st.status === 'running' ? { ...st, status: 'done' as const } : st)),
                closingNote: c.closingNote || t('wbPanel.finishedAfterRefresh'),
                isFinished: true,
              }
        );
        persistCards(cleaned);
        return cleaned;
      });
    }, 1200);
    return () => clearTimeout(timer);
  }, [effectiveBusy, activeProjectId]);

  const activeProjectIdRef = useRef<string | null>(activeProjectId);
  activeProjectIdRef.current = activeProjectId;

  const persistCards = (next: StoredRunCard[], targetPid: string | null = activeProjectIdRef.current) => {
    const trimmed = next.slice(-15);
    try {
      window.localStorage.setItem(cardsStorageKey(targetPid), JSON.stringify(trimmed));
    } catch {}
  };

  const updateCardsForProject = (targetPid: string | null, updater: (prev: StoredRunCard[]) => StoredRunCard[]) => {
    const base = activeProjectIdRef.current === targetPid ? readStoredCardsForProject(targetPid) : readStoredCardsForProject(targetPid);
    const next = updater(base).slice(-15);
    persistCards(next, targetPid);
    if (activeProjectIdRef.current === targetPid) {
      setCards(next);
    }
  };

  const effectiveDetailLevel = chatWbSettings?.detailLevel ?? agentCfg.detailLevel;
  const effectiveThinking = chatWbSettings?.thinkingBudget ?? (agentCfg as any).thinkingBudget;
  const effectiveTemp = typeof chatWbSettings?.temperature === 'number' ? chatWbSettings.temperature : agentCfg.temperature;
  const effectiveMaxMinutes = typeof chatWbSettings?.maxRunMinutes === 'number' ? chatWbSettings.maxRunMinutes : (agentCfg.maxRunMinutes ?? 60);
  const effectiveMaxOutputTokens = typeof chatWbSettings?.maxOutputTokens === 'number' ? chatWbSettings.maxOutputTokens : (agentCfg.maxOutputTokens ?? 32768);
  const effectiveSafetyZip = typeof chatWbSettings?.autoCreateSafetyZip === 'boolean' ? chatWbSettings.autoCreateSafetyZip : (agentCfg as any).autoCreateSafetyZip;
  const isChatModelAuto = chatWbSettings?.useActiveChatModel !== undefined ? chatWbSettings.useActiveChatModel : !chatWbSettings?.modelOverride;
  const effectiveModelOverride = isChatModelAuto ? '' : (chatWbSettings?.modelOverride || '');
  const rawMaintFromChat = chatWbSettings?.maintenanceModel ?? defaultMaintenanceModel ?? 'auto';
  const isMaintAuto = chatWbSettings?.useActiveForMaintenance !== undefined ? chatWbSettings.useActiveForMaintenance : (!rawMaintFromChat || rawMaintFromChat === 'auto');
  const effectiveMaintModel = isMaintAuto ? 'auto' : rawMaintFromChat;
  const firstGroupModel = (): string => { for (const g of assistantModelGroups) if (g.items.length > 0) return g.items[0].value; return availableModelOptions[0]?.value || ''; };
  const updateCfg = (patch: Partial<WorkbenchAgentSettings>) => {
    if (onUpdateChatWbSettings) {
      const convPatch: Partial<ConversationWorkbenchSettings> = {};
      if (patch.modelOverride !== undefined) { convPatch.useActiveChatModel = !patch.modelOverride; convPatch.modelOverride = patch.modelOverride; if (patch.modelOverride) convPatch.lastCustomModel = patch.modelOverride; }
      if (patch.maintenanceModel !== undefined) { convPatch.useActiveForMaintenance = !patch.maintenanceModel || patch.maintenanceModel === 'auto'; convPatch.maintenanceModel = patch.maintenanceModel; if (patch.maintenanceModel && patch.maintenanceModel !== 'auto') convPatch.lastCustomMaintenanceModel = patch.maintenanceModel; }
      if (patch.detailLevel !== undefined) convPatch.detailLevel = patch.detailLevel as any;
      if ((patch as any).thinkingBudget !== undefined) convPatch.thinkingBudget = (patch as any).thinkingBudget;
      if (patch.temperature !== undefined) convPatch.temperature = patch.temperature;
      if (patch.maxRunMinutes !== undefined) convPatch.maxRunMinutes = patch.maxRunMinutes;
      if (patch.maxOutputTokens !== undefined) convPatch.maxOutputTokens = patch.maxOutputTokens;
      if ((patch as any).autoCreateSafetyZip !== undefined) convPatch.autoCreateSafetyZip = (patch as any).autoCreateSafetyZip;
      onUpdateChatWbSettings(convPatch);
    }
    const next = saveWorkbenchAgentSettings(patch);
    setAgentCfg(next);
  };

  useEffect(() => {
    if (!effectiveModelOverride || availableModelOptions.length === 0) return;
    const ov = effectiveModelOverride.trim();
    const ok = availableModelOptions.some((o) => o.value === ov || o.value.endsWith('::' + ov));
    if (!ok) updateCfg({ modelOverride: '' });
  }, [availableModelOptions, effectiveModelOverride]);

  const executeStudioRun = async (overrideRequirement?: string, targetConversationId?: string) => {
    const isExternal = typeof overrideRequirement === 'string';
    const text = (isExternal ? overrideRequirement : orderText).trim();
    if (!text || effectiveBusy || !onRunOrder) return;
    if (!isExternal) setOrderText('');
    const runProjectId = activeProjectId || (isExternal ? 'matrixel-core' : null);
    setLocalRunning(true);

    const cardId = `run-${Date.now()}`;
    const initialCard: StoredRunCard = {
      id: cardId,
      createdAt: Date.now(),
      shortTitle: makeShortOrderTitle(text),
      understanding: '',
      steps: [{ id: 'source-sync', label: 'Gleiche Projekt-Quellen mit Festplatte ab…', status: 'running' }],
      closingNote: '',
      isFinished: false,
      ok: true,
    };

    updateCardsForProject(runProjectId, (prev) => [...prev, initialCard]);
    setTimeout(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    }, 50);

    const handleStep = (step: WorkbenchProgressStep) => {
      updateCardsForProject(runProjectId, (prev) =>
        prev.map((c) => {
          if (c.id !== cardId) return c;
          if (step.id === 'understanding') {
            return { ...c, understanding: step.detail || c.understanding };
          }
          if (step.id === 'run-stats-preview' && step.detail) {
            try {
              const parsed = JSON.parse(step.detail);
              return {
                ...c,
                runStats: parsed,
                closingNote: parsed.closingNote || c.closingNote,
                fileSnapshots: parsed.fileSnapshots || (c as any).fileSnapshots,
                executionTierLabel: parsed.executionTierLabel || (c as any).executionTierLabel,
              } as StoredRunCard;
            } catch {}
          }
          if (step.id === 'thinking') return { ...c, thinking: step.detail || c.thinking };
          const idx = c.steps.findIndex((s) => s.id === step.id);
          const nextSteps =
            idx >= 0
              ? c.steps.map((s, i) => (i === idx ? { ...s, ...step } : s))
              : [...c.steps, step];
          return { ...c, steps: nextSteps };
        })
      );
    };

    try {
      const res = await onRunOrder(text, handleStep);
      updateCardsForProject(runProjectId, (prev) =>
        prev.map((c) => {
          if (c.id !== cardId) return c;
          return {
            ...c,
            steps: c.steps.map((st) => (st.status === 'running' ? { ...st, status: (res && res.ok === false ? ('error' as const) : ('done' as const)) } : st)),
            closingNote: (res?.summaryText || '').trim(),
            zipArtifact: res?.zipArtifact || c.zipArtifact,
            runStats: (res as any)?.runStats || c.runStats,
            fileSnapshots: (res as any)?.fileSnapshots || (c as any).fileSnapshots,
            executionTierLabel: (res as any)?.executionTierLabel || (c as any).executionTierLabel,
            isFinished: true,
            ok: res ? res.ok !== false : true,
          };
        })
      );
      await refreshMeta();
      setTimeout(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
      }, 80);
      if (res?.summaryForMainChat && onExternalOrderComplete) {
        onExternalOrderComplete(res.summaryForMainChat, targetConversationId);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      updateCardsForProject(runProjectId, (prev) =>
        prev.map((c) =>
          c.id === cardId
            ? {
                ...c,
                steps: [...c.steps.map((s) => (s.status === 'running' ? { ...s, status: 'error' as const } : s)), { id: 'fatal', label: `Fehler: ${msg}`, status: 'error' as const }],
                closingNote: t('wbPanel.stoppedWithMsg', { msg }),
                isFinished: true,
                ok: false,
              }
            : c
        )
      );
    } finally {
      setLocalRunning(false);
    }
  };

  // wbScrollToLatestOnOpenEffect: Scrollt AUSSCHLIESSLICH den rechten Werkstatt-Chat (scrollRef) beim Öffnen & Kartenwechsel zum neuesten Eintrag unten
  useEffect(() => {
    if (!isOpen || cabinetOpen) return;
    const scrollToBottom = () => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    };
    const r1 = requestAnimationFrame(scrollToBottom);
    const t1 = window.setTimeout(scrollToBottom, 80);
    const t2 = window.setTimeout(scrollToBottom, 250);
    return () => {
      cancelAnimationFrame(r1);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [isOpen, cabinetOpen, activeProjectId, cards.length]);

  useEffect(() => {
    if (!externalOrder || !externalOrder.id || externalOrder.id === lastExternalOrderIdRef.current) return;
    const prevHandledId = window.sessionStorage.getItem('matrixel_last_ext_wb_order_id');
    if (prevHandledId === String(externalOrder.id)) {
      lastExternalOrderIdRef.current = externalOrder.id;
      return;
    }
    if (!isProjectLinked || isRunning) return;
    lastExternalOrderIdRef.current = externalOrder.id;
    window.sessionStorage.setItem('matrixel_last_ext_wb_order_id', String(externalOrder.id));
    void executeStudioRun(externalOrder.requirement);
  }, [externalOrder, isProjectLinked, isRunning]);

  const handleForgeNow = async () => {
    setForgingNow(true);
    setForgeResults([]);
    try {
      const res = await fetch('/api/workbench/forge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Matrixel' },
        body: JSON.stringify({ targets: agentCfg.forgeTargets }),
      });
      const data = await res.json();
      if (Array.isArray(data.results)) {
        setForgeResults(data.results);
      } else {
        setForgeResults([{ label: 'Schmiede', ok: false, message: data.error || 'Unbekannte Antwort' }]);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!/failed to fetch|networkerror|load failed/i.test(msg)) {
        setForgeResults([{ label: 'Server', ok: false, message: msg }]);
      }
    } finally {
      setForgingNow(false);
    }
  };

  if (!isOpen) return null;

  const activeProjTitle =
    projects.find((p) => p.id === activeProjectId)?.title ||
    (activeProjectId === MATRIXEL_CORE_WORKBENCH_ID ? 'Matrixel' : activeProjectId || 'Projekt');

  // Im Modus "Einfach" ('compact') bleiben technische Dateipfade standardmäßig eingeklappt (mit Maus jederzeit aufklappbar!)
  const defaultShowTechDetails = effectiveDetailLevel === 'detailed' || effectiveDetailLevel === 'medium';

  return (
    <aside
      data-mx-panel="right"
      data-hebamme-spot="wbp-overview"
      style={
        typeof window !== 'undefined' && window.innerWidth >= 768
          ? { width: `${Number(window.localStorage.getItem('matrixel.wb.panelWidth')) || (window.innerWidth >= 1280 ? 470 : 420)}px` }
          : undefined
      }
      className="relative w-full md:w-[400px] lg:w-[440px] xl:w-[470px] shrink-0 h-full border-l border-black/10 dark:border-white/10 bg-[var(--mx-surface-bg,var(--mx-card-bg))] flex flex-col overflow-hidden select-text max-h-full min-h-0"
    >
      {/* Stufenloser Breiten-Ziehgriff (↔) an der linken Kante der Werkbank */}
      <div
        title="Werkbank-Breite ziehen (Doppelklick = Standardbreite)"
        onDoubleClick={(e) => {
          const asideEl = (e.currentTarget as HTMLElement).parentElement;
          if (asideEl) {
            asideEl.style.width = window.innerWidth >= 1280 ? '470px' : '420px';
            try { window.localStorage.removeItem('matrixel.wb.panelWidth'); } catch {}
          }
        }}
        onPointerDown={(e) => {
          if (window.innerWidth < 768) return;
          e.preventDefault();
          const asideEl = (e.currentTarget as HTMLElement).parentElement;
          if (!asideEl) return;
          const startX = e.clientX;
          const startW = asideEl.getBoundingClientRect().width;
          const onMove = (me: PointerEvent) => {
            const delta = startX - me.clientX;
            const nextW = Math.max(320, Math.min(Math.round(window.innerWidth * 0.65), Math.round(startW + delta)));
            asideEl.style.width = `${nextW}px`;
            try { window.localStorage.setItem('matrixel.wb.panelWidth', String(nextW)); } catch {}
          };
          const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        }}
        className="hidden md:flex absolute left-0 top-0 bottom-0 w-2 -ml-1 z-40 cursor-ew-resize items-center justify-center group hover:bg-blue-500/20 transition"
      >
        <div className="w-0.5 h-10 rounded-full bg-gray-400/40 group-hover:bg-blue-500 transition" />
      </div>
      {/* Luftige 2-zeilige Kopfzeile */}
      <div className="px-3.5 py-2 border-b border-black/8 dark:border-white/8 shrink-0 bg-[var(--mx-card-bg)] space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div data-hebamme-spot="wbp-project" className="flex items-center gap-2 min-w-0 rounded-lg px-1 -ml-1">
            <div className="w-7 h-7 rounded-lg bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)] flex items-center justify-center shrink-0">
              <Wrench className="w-3.5 h-3.5" />
            </div>
            {isProjectLinked ? (
              <button
                type="button"
                onClick={() => setCabinetOpen((v) => !v)}
                title={t('wbPanel.cabinetBtnTitle')}
                className="inline-flex items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-[13px] font-semibold text-[var(--mx-card-fg)] hover:bg-black/5 dark:hover:bg-white/5 min-w-0 transition-colors"
              >
                <span className="truncate">{activeProjTitle}</span>
                <ChevronDown className={`w-3.5 h-3.5 shrink-0 opacity-70 transition-transform ${cabinetOpen ? 'rotate-180' : ''}`} />
              </button>
            ) : (
              <span className="text-[13px] font-semibold text-[var(--mx-card-fg)] truncate">
                {t('wbPanel.typeCodeWorkbench')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button data-hebamme-spot="wbp-options"
              type="button"
              onClick={() => { setSettingsOpen((v) => !v); setModelPickerOpen(false); setForgeOpen(false); }}
              className={`p-1.5 rounded-lg transition-colors ${settingsOpen ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)]' : 'opacity-75 hover:bg-black/5 dark:hover:bg-white/5'}`}
              title={t('wbPanel.viewOptionsTitle')}
            >
              <Settings2 className="w-4 h-4" />
            </button>
            <button data-hebamme-spot="wbp-forge"
              type="button"
              onClick={() => { setForgeOpen((v) => !v); setSettingsOpen(false); }}
              className={`p-1.5 rounded-lg transition-colors ${forgeOpen ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)]' : 'opacity-75 hover:bg-black/5 dark:hover:bg-white/5'}`}
              title={t('wbPanel.forgePackagesTitle')}
            >
              <Package className="w-4 h-4" />
            </button>
            <button data-hebamme-spot="wbp-cloud"
              type="button"
              onClick={() => void handleCloudSyncNow()}
              disabled={cloudSyncing}
              className="p-1.5 rounded-lg opacity-75 hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
              title={t('wbPanel.cloudSyncTitle')}
            >
              {cloudSyncing ? <Loader2 className="w-4 h-4 animate-spin text-[var(--lumina-accent-text)]" /> : <Cloud className="w-4 h-4" />}
            </button>
            {(onOpenDatabaseModal || onOpenWorkbenchInspector) && (
              <button data-hebamme-spot="wbp-db"
                type="button"
                onClick={onOpenDatabaseModal || onOpenWorkbenchInspector}
                className="p-1.5 rounded-lg opacity-75 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                title={t('wbPanel.memoryBtnTitle', { files: fileCount, blocks: blockCount })}
              >
                <Database className="w-4 h-4" />
              </button>
            )}
            <HebammeWindowHelpButton windowId="workbench" />
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg opacity-75 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
              title={t('wbPanel.closeTitle')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] opacity-75 truncate pl-0.5">
            {isProjectLinked
              ? t('wbPanel.filesAndBlocksCount', { files: fileCount, blocks: blockCount })
              : t('wbPanel.noProjectDocked')}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button data-hebamme-spot="wbp-detail"
              type="button"
              onClick={() => updateCfg({ detailLevel: effectiveDetailLevel === 'compact' ? 'detailed' : 'compact' })}
              className="px-2 py-0.5 rounded-md text-[10px] font-medium border border-black/10 dark:border-white/10 opacity-85 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
              title={t('wbPanel.toggleDetailTitle')}
            >
              {effectiveDetailLevel === 'compact' ? t('wbPanel.modeSimple') : t('wbPanel.modeDetailed')}
            </button>
            <MxModelSelector
              hebammeSpot="wbp-model"
              compact
              value={effectiveModelOverride || ''}
              onChange={(nextVal) => updateCfg({ modelOverride: nextVal })}
              autoOptionLabel={t('wbPanel.sameAsChat', { model: activeModelLabel || t('wbPanel.defaultModel') })}
              autoOptionValue=""
              buttonLabelOverride={
                effectiveModelOverride
                  ? undefined
                  : wbTier === 'auto'
                  ? '🤖 Auto-Staffel'
                  : wbTier === 'local'
                  ? '🏠 Lokal'
                  : wbTier === 'flash'
                  ? '⚡ Turbo-Spar'
                  : '🧠 Meister'
              }
              onManageModels={onManageModels}
              footerSlot={
                <div data-hebamme-spot="wbp-opt-limits" className="space-y-2 text-xs">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="opacity-75">{t('wbPanel.temperatureLabel')}</span>
                    <span className="font-mono font-medium">{(typeof effectiveTemp === 'number' ? effectiveTemp : 0.2).toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.1}
                    value={typeof effectiveTemp === 'number' ? effectiveTemp : 0.2}
                    onChange={(e) => updateCfg({ temperature: parseFloat(e.target.value) })}
                    className="w-full accent-[var(--lumina-accent)]"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] opacity-75">{t('wbPanel.thinkingDepthLabel')}</span>
                    <MxSelect
                      value={agentCfg.thinkingLevel}
                      onChange={(v) => updateCfg({ thinkingLevel: v as WorkbenchAgentSettings['thinkingLevel'] })}
                      options={[
                        { value: 'MINIMAL', label: t('wbPanel.thinkMinimal') },
                        { value: 'LOW', label: t('wbPanel.thinkFast') },
                        { value: 'MEDIUM', label: t('wbPanel.thinkThorough') },
                        { value: 'HIGH', label: t('wbPanel.thinkMax') },
                      ]}
                      width={210}
                      align="right"
                    />
                  </div>
                </div>
              }
            />
          </div>
        </div>
      </div>

      {/* Einstellungen */}
      {(settingsOpen || (hebammeActiveSpot !== null && hebammeActiveSpot.startsWith('wbp-opt-'))) && (
        <div
          className="p-3.5 border-b space-y-3 text-xs shrink-0"
          style={{
            backgroundColor: 'var(--mx-card-bg)',
            borderColor: 'var(--mx-card-border)',
            color: 'var(--mx-card-fg)',
          }}
        >
          <div
            className="rounded-2xl border p-3 space-y-2.5 mb-2"
            style={{
              backgroundColor: 'var(--mx-surface-bg, var(--mx-card-bg))',
              borderColor: 'var(--mx-card-border)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold">
                ⚙️ Werkbank-Gang & Token-Bremse
              </span>
              <span
                className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                style={{
                  backgroundColor: 'var(--lumina-accent-soft)',
                  color: 'var(--lumina-accent-text)',
                }}
              >
                {wbTier === 'auto'
                  ? '🤖 Auto-Staffel'
                  : wbTier === 'local'
                  ? '🏠 Lokal'
                  : wbTier === 'flash'
                  ? '⚡ Turbo-Spar'
                  : '🧠 Meister'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'auto', label: '🤖 Auto (Staffel)', sub: 'Stufe 1/2 ➔ Meister-Fallback' },
                  { id: 'local', label: '🏠 Lokal (0,00 €)', sub: 'Stufe 1 · Lokale GPU' },
                  { id: 'flash', label: '⚡ Turbo-Spar', sub: 'Stufe 2 · Schnell & schlank' },
                  { id: 'flagship', label: '🧠 Meister', sub: 'Stufe 3 · Haupt-/Meister-KI' },
                ] as Array<{ id: WorkbenchExecutionTier; label: string; sub: string }>
              ).map((item) => {
                const active = wbTier === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setWorkbenchExecutionTier(item.id);
                      setWbTier(item.id);
                      if (effectiveModelOverride) updateCfg({ modelOverride: '' });
                    }}
                    className="p-0 rounded-xl text-left transition-all cursor-pointer overflow-hidden border"
                    style={{
                      borderColor: active ? 'var(--lumina-accent)' : 'var(--mx-card-border)',
                      backgroundColor: active ? 'var(--lumina-accent-soft)' : 'transparent',
                    }}
                  >
                    <div className="flex flex-col items-start px-2.5 py-1.5 w-full h-full">
                      <div className="flex items-center justify-between w-full gap-1">
                        <span className="text-[11px] font-bold leading-tight">
                          {item.label}
                        </span>
                        {active && (
                          <span
                            className="text-[9px] font-extrabold px-1.5 py-0.2 rounded-full shrink-0"
                            style={{ backgroundColor: 'var(--lumina-accent)', color: '#ffffff' }}
                          >
                            ✓
                          </span>
                        )}
                      </div>
                      <span className="text-[9.5px] leading-tight mt-0.5 opacity-75">
                        {item.sub}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div
              className="space-y-1.5 pt-2 border-t"
              style={{ borderColor: 'var(--mx-card-border)' }}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold opacity-75">
                  Modelle frei wählen (nur aktivierte KIs):
                </span>
                <button
                  type="button"
                  onClick={handleResetWorkbenchHistory}
                  className="text-[10px] opacity-75 hover:opacity-100 underline"
                  title="Sichtbaren Werkbank-Verlauf & internes Arbeits-Logbuch komplett zurücksetzen"
                >
                  🧹 Verlauf zurücksetzen
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-medium shrink-0 w-28">🏠 Lokal (0 €):</label>
                <MxModelSelector
                  compact
                  fullWidth
                  sourceFilter="local"
                  value={wbTierModels.local}
                  autoOptionLabel="Aktives Hauptchat-Modell (falls lokal)"
                  autoOptionValue=""
                  onManageModels={onManageModels}
                  onChange={(val) => {
                    const next = setWorkbenchTierModels({ local: val });
                    setWbTierModelsState(next);
                    if (effectiveModelOverride) updateCfg({ modelOverride: '' });
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-medium shrink-0 w-28">⚡ Turbo-Spar:</label>
                <MxModelSelector
                  compact
                  fullWidth
                  value={wbTierModels.flash}
                  autoOptionLabel={`Wie Hauptchat${activeModelLabel ? ` (${activeModelLabel})` : ''}`}
                  autoOptionValue=""
                  onManageModels={onManageModels}
                  onChange={(val) => {
                    const next = setWorkbenchTierModels({ flash: val });
                    setWbTierModelsState(next);
                    if (effectiveModelOverride) updateCfg({ modelOverride: '' });
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-medium shrink-0 w-28">🧠 Meister:</label>
                <MxModelSelector
                  compact
                  fullWidth
                  value={wbTierModels.flagship}
                  autoOptionLabel={`Wie Hauptchat${activeModelLabel ? ` (${activeModelLabel})` : ''}`}
                  autoOptionValue=""
                  onManageModels={onManageModels}
                  onChange={(val) => {
                    const next = setWorkbenchTierModels({ flagship: val });
                    setWbTierModelsState(next);
                    if (effectiveModelOverride) updateCfg({ modelOverride: '' });
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <label className="text-[11px] font-medium shrink-0 w-28">
                  🛑 Token-Bremse:
                </label>
                <MxSelect
                  value={String(wbCharBudget)}
                  onChange={(v) => {
                    const saved = setWorkbenchContextBudget(Number(v));
                    setWbCharBudgetState(saved);
                  }}
                  options={[
                    { value: '32000', label: 'Ultra-Spar (~8k Tokens · 32.000 Z.)' },
                    { value: '56000', label: 'Chirurgen-Standard (~14k Tokens · 56.000 Z.)' },
                    { value: '92000', label: 'Erweitert (~23k Tokens · 92.000 Z.)' },
                    { value: '140000', label: 'Groß-Umbau (~35k Tokens · 140.000 Z.)' },
                  ]}
                  width={290}
                  className="flex-1"
                />
              </div>
            </div>
          </div>

          <div data-hebamme-spot="wbp-opt-depth" className="grid grid-cols-2 gap-2 rounded-lg p-1 -mx-1">
            <div>
              <label className="block text-[11px] font-medium opacity-85 mb-1">{t('wbPanel.viewAndLangLabel')}</label>
              <MxSelect
                value={effectiveDetailLevel}
                onChange={(v) => updateCfg({ detailLevel: v as WorkbenchAgentSettings['detailLevel'] })}
                options={[
                  { value: 'compact', label: t('wbPanel.detailCompactOpt') },
                  { value: 'medium', label: t('wbPanel.modeMedium') },
                  { value: 'detailed', label: t('wbPanel.detailDetailedOpt') },
                ]}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium opacity-85 mb-1">{t('wbPanel.thinkingDepthLabel')}</label>
              <MxSelect
                value={agentCfg.thinkingLevel}
                onChange={(v) => updateCfg({ thinkingLevel: v as WorkbenchAgentSettings['thinkingLevel'] })}
                options={[
                  { value: 'MINIMAL', label: t('wbPanel.thinkMinimal') },
                  { value: 'LOW', label: t('wbPanel.thinkFast') },
                  { value: 'MEDIUM', label: t('wbPanel.thinkThorough') },
                  { value: 'HIGH', label: t('wbPanel.thinkMaxDepth') },
                ]}
              />
            </div>
          </div>
          <div className="pt-2 border-t border-black/8 dark:border-white/8 space-y-2">
            <div>
              <label className="block text-[11px] font-medium opacity-85 mb-1">{t('wbPanel.maxOutputTokensLabel')}</label>
              <MxSelect
                value={String(effectiveMaxOutputTokens)}
                onChange={(v) => updateCfg({ maxOutputTokens: parseInt(v, 10) })}
                options={[
                  { value: '8192', label: '8.192' },
                  { value: '16384', label: '16.384' },
                  { value: '32768', label: t('wbPanel.tokensDefaultSuffix') },
                  { value: '65536', label: '65.536' },
                ]}
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium opacity-85">{t('wbPanel.stageTimeLimit')}</span>
                <span className="font-mono font-semibold text-[var(--mx-card-fg)]">{effectiveMaxMinutes}:00 min</span>
              </div>
              <input type="range" min={5} max={120} step={5} value={effectiveMaxMinutes} onChange={(e) => updateCfg({ maxRunMinutes: parseInt(e.target.value, 10) })} className="w-full accent-[var(--lumina-accent)]" />
              <div className="text-[10px] opacity-75">{t('wbPanel.stageTimeHintLong')}</div>
            </div>
          </div>

          <div data-hebamme-spot="wbp-opt-safety" className="flex flex-col gap-1.5 pt-1 rounded-lg p-1 -mx-1">
            {onToggleAutoWrite && (
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-[11px] opacity-85">{t('wbPanel.autoWriteLabel')}</span>
                <input type="checkbox" checked={autoWrite} onChange={onToggleAutoWrite} className="rounded" />
              </label>
            )}
            <div className="pt-1 pb-0.5">
              <button
                type="button"
                disabled={syncingSources}
                onClick={() => void handleManualSyncSources()}
                className="w-full py-1.5 px-2.5 rounded-lg border border-black/12 dark:border-white/12 hover:border-[var(--lumina-accent)] text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                {syncingSources ? <Loader2 className="w-3 h-3 animate-spin" /> : <span>🔄</span>}
                <span>{syncingSources ? t('wbPanel.syncingSourcesBtn') : t('wbPanel.syncSourcesNowBtn')}</span>
              </button>
              {syncNotice && <div className="text-[10px] text-emerald-700 dark:text-emerald-300 mt-1">{syncNotice}</div>}
            </div>
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-[11px] opacity-85">{t('wbPanel.autoZipLabel')}</span>
              <input
                type="checkbox"
                checked={agentCfg.autoZipIntermediate}
                onChange={(e) => updateCfg({ autoZipIntermediate: e.target.checked })}
                className="rounded"
              />
            </label>
          </div>
        </div>
      )}

      {!autoWrite && (
        <div className="px-3.5 py-2 bg-amber-500/15 border-b border-amber-500/30 text-amber-950 dark:text-amber-200 text-[11px] flex items-center justify-between gap-2 shrink-0">
          <span>⚠️ <b>{t('wbPanel.writeProtectBold')}</b> {t('wbPanel.writeProtectHint')}</span>
          {onToggleAutoWrite && (
            <button type="button" onClick={onToggleAutoWrite} className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-semibold text-[11px] hover:bg-amber-700 shrink-0">
              {t('wbPanel.enableBtn')}
            </button>
          )}
        </div>
      )}

      {/* App-Schmiede */}
      {forgeOpen && (
        <div className="p-3.5 border-b border-black/8 dark:border-white/8 bg-[var(--mx-card-bg)] space-y-2.5 text-xs shrink-0">
          <div className="font-semibold text-[var(--mx-card-fg)]">
            {t('wbPanel.forgeHeader')}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {([
              ['zip', t('wbPanel.forgeZip')],
              ['linux', t('wbPanel.forgeLinux')],
              ['android', t('wbPanel.forgeAndroid')],
              ['windows', t('wbPanel.forgeWindows')],
            ] as const).map(([key, label]) => (
              <label key={key} className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg border border-black/10 dark:border-white/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={agentCfg.forgeTargets[key]}
                  onChange={(e) => updateCfg({ forgeTargets: { ...agentCfg.forgeTargets, [key]: e.target.checked } })}
                />
                <span className="text-[11px]">{label}</span>
              </label>
            ))}
          </div>
          <button
            type="button"
            disabled={forgingNow}
            onClick={() => void handleForgeNow()}
            className="w-full py-2 rounded-xl bg-[var(--lumina-accent)] text-white font-medium text-xs hover:opacity-95 disabled:opacity-50 flex items-center justify-center gap-1.5"
          >
            {forgingNow ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Package className="w-3.5 h-3.5" />}
            <span>{forgingNow ? t('wbPanel.forgingNowBtn') : t('wbPanel.forgeSelectedBtn')}</span>
          </button>
        </div>
      )}

      {(forgingNow || forgeResults.length > 0) && (
        <div className="mx-3.5 mt-2 px-3 py-2 rounded-xl text-[11px] border bg-emerald-500/10 border-emerald-500/30 dark:bg-emerald-500/12">
          {forgingNow ? (
            <div className="flex items-center gap-2 font-medium text-[#202124] dark:text-[#E8EAED]">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-[var(--lumina-accent)]" />
              <span>{t('wbPanel.forgingNowBtn')}</span>
            </div>
          ) : (
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1 min-w-0 flex-1">
                {forgeResults.map((r, i) => (
                  <div key={i} className="flex items-center justify-between gap-2">
                    <span className={`font-medium break-all ${r.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
                      {r.ok ? '✓' : '⚠'} {r.label}: {r.fileName || r.message}
                    </span>
                    {r.downloadUrl && (
                      <a href={r.downloadUrl} download className="underline font-medium shrink-0">
                        {t('wbPanel.downloadShort')}
                      </a>
                    )}
                  </div>
                ))}
                <div className="text-[10px] opacity-75 opacity-75">
                  📁 ~/Matrixel-Tresor/
                </div>
              </div>
              <button
                type="button"
                onClick={() => setForgeResults([])}
                className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 opacity-75 shrink-0"
                aria-label="Close"
              >
                ✕
              </button>
            </div>
          )}
        </div>
      )}

      {cloudSyncMsg && (
        <div
          className={`mx-3.5 mt-2 px-3 py-1.5 rounded-xl text-[11px] font-medium border ${
            cloudSyncMsg.ok
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-amber-500/12 border-amber-500/30 text-amber-700 dark:text-amber-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2"><span>{cloudSyncMsg.text}</span><button type="button" onClick={() => setCloudSyncMsg(null)} className="opacity-70 hover:opacity-100">✕</button></div>
        </div>
      )}

      {isProjectLinked && queuedOrders.length > 0 && (
        <div className="mx-3.5 mt-2 rounded-xl border border-blue-500/20 bg-blue-500/5 dark:bg-blue-500/10 p-2.5 space-y-1.5">
          <div className="text-xs font-semibold text-blue-700 dark:text-blue-300 flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" />
            📥 Vorgemerkte Aufträge ({queuedOrders.length})
          </div>
          <div className="space-y-1.5">
            {queuedOrders.map((ord) => (
              <div key={ord.id} className="flex items-center justify-between gap-2 bg-white/50 dark:bg-black/20 p-2 rounded-lg border border-black/5 dark:border-white/5">
                <div className="flex-1 min-w-0 flex items-center gap-2">
                  <span className="text-xs font-medium text-[var(--mx-card-fg)] truncate">{ord.title}</span>
                  {ord.createdFrom === 'mobile' && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 opacity-75 whitespace-nowrap">📱 Tablet</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={isRunning || localRunning}
                    onClick={async () => {
                      const updated = await removeQueuedWorkbenchOrder(ord.id);
                      setQueuedOrders(updated.queuedOrders || []);
                      void executeStudioRun(ord.requirement, ord.sourceConversationId);
                    }}
                    className="flex items-center gap-1 px-2 py-1 rounded-md bg-blue-500 text-white text-[10px] font-medium hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    ▶ Ausführen
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const updated = await removeQueuedWorkbenchOrder(ord.id);
                      setQueuedOrders(updated.queuedOrders || []);
                    }}
                    className="p-1 rounded-md opacity-75 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Verlauf */}
      <div ref={scrollRef} data-hebamme-spot="wbp-workspace" className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4 scroll-smooth rounded-xl">
        {!isProjectLinked || cabinetOpen ? (
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--mx-card-bg)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--mx-card-fg)]">
                <FolderGit2 className="w-4 h-4 text-[var(--lumina-accent-text)]" />
                <span>{t('wbPanel.selectProjectHeader')}</span>
              </div>
              {isProjectLinked && (
                <button
                  type="button"
                  onClick={() => setCabinetOpen(false)}
                  className="text-[11px] opacity-75 hover:text-[#1F1F1F] dark:hover:text-white"
                >
                  {t('wbPanel.closeCabinetBtn')}
                </button>
              )}
            </div>
            <div className="space-y-1.5">
              {projects.map((p) => {
                const chatCount = projectChatCounts[p.id] || 0;
                const isCurrent = isProjectLinked && activeProjectId === p.id;
                const canDelete = chatCount === 0 && !isCurrent && p.id !== 'matrixel-core';
                return (
                  <div
                    key={p.id}
                    className={`w-full px-3 py-2.5 rounded-xl border ${isCurrent ? 'border-emerald-500/50 bg-emerald-500/5' : 'border-black/10 dark:border-white/10 hover:border-[var(--lumina-accent)] bg-[var(--mx-surface-bg,var(--mx-card-bg))]'} flex items-center justify-between gap-2 transition-colors`}
                  >
                    <button
                      type="button"
                      onClick={() => { onLinkProject(p.id); setCabinetOpen(false); }}
                      className="min-w-0 flex-1 text-left space-y-0.5"
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-semibold text-[var(--mx-card-fg)] truncate">{p.title}</span>
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-medium ${chatCount > 0 ? 'bg-sky-500/12 text-sky-700 dark:text-sky-300' : 'bg-amber-500/12 text-amber-700 dark:text-amber-300'}`}>
                          {chatCount > 0 ? t('wbPanel.cabinetLinkedCount', { count: chatCount }) : t('wbPanel.cabinetFreeBadge')}
                        </span>
                      </div>
                      {(typeof p.fileCount === 'number' || typeof p.blockCount === 'number') && (
                        <div className="text-[10px] opacity-75">
                          {t('wbPanel.filesAndBlocksCount', { files: p.fileCount ?? 0, blocks: p.blockCount ?? 0 })}
                        </div>
                      )}
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {canDelete && (
                        confirmDeleteId === p.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={async () => { await deleteWorkbenchProject(p.id); setConfirmDeleteId(null); await refreshMeta(); }}
                              className="px-2 py-0.5 rounded bg-red-500 text-white text-[10px] font-medium hover:bg-red-600"
                            >
                              {t('wbPanel.confirmDeleteBtn')}
                            </button>
                            <button type="button" onClick={() => setConfirmDeleteId(null)} className="p-0.5 rounded text-[#5F6368] hover:text-[#1F1F1F] dark:hover:text-white">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button type="button" onClick={() => setConfirmDeleteId(p.id)} title={t('wbPanel.deleteProjectTitle')} className="p-1 rounded-md opacity-75 hover:text-red-500 hover:bg-red-500/10 transition-colors">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                      {isCurrent ? (
                        <Check className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <button type="button" onClick={() => { onLinkProject(p.id); setCabinetOpen(false); }} className="text-xs font-medium text-[var(--lumina-accent-text)]">
                          {t('wbPanel.dockBtn')}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {dupProjWarn && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] font-medium text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
                <span>{dupProjWarn}</span>
                <button type="button" onClick={() => setDupProjWarn(null)} className="shrink-0 opacity-70 hover:opacity-100"><X className="w-3.5 h-3.5" /></button>
              </div>
            )}
            {!newProjOpen ? (
              <button
                type="button"
                onClick={() => setNewProjOpen(true)}
                className="w-full py-2 rounded-xl border border-dashed border-black/20 dark:border-white/20 text-xs opacity-85 flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('wbPanel.startNewProjectBtn')}</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 pt-1">
                <input
                  type="text"
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newProjName.trim()) {
                      tryCreateOrWarnDuplicate(newProjName);
                    }
                  }}
                  placeholder={t('wbPanel.newProjectPlaceholder')}
                  className="flex-1 rounded-lg border border-black/15 dark:border-white/15 bg-transparent px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => tryCreateOrWarnDuplicate(newProjName)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--lumina-accent)] text-white text-xs font-medium"
                >
                  {t('wbPanel.createBtn')}
                </button>
              </div>
            )}
            {isProjectLinked && (
              <button
                type="button"
                onClick={() => {
                  onUnlinkProject();
                  setCabinetOpen(false);
                }}
                className="w-full py-2 px-3 rounded-xl border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-[11px] opacity-75 transition-colors text-center"
              >
                🔌 {t('wbPanel.detachKeepInCabinet')}
              </button>
            )}
          </div>
        ) : cards.length === 0 ? (
          <div className="rounded-2xl border border-black/8 dark:border-white/8 bg-[var(--mx-card-bg)] p-4 text-xs opacity-75 space-y-2">
            <div className="font-semibold text-[var(--mx-card-fg)]">
              {t('wbPanel.readyTitle')}
            </div>
            <p className="leading-relaxed">
              {t('wbPanel.readyBody1')}
            </p>
            <p className="text-[11px] opacity-80">
              {t('wbPanel.readyBody2a')}<strong>{t('wbPanel.readyBody2b')}</strong>{t('wbPanel.readyBody2c')}
            </p>
          </div>
        ) : (
          <>
          <div className="flex justify-end -mb-2">
            <button
              type="button"
              onClick={handleResetWorkbenchHistory}
              className="inline-flex items-center gap-1 text-[10px] opacity-75 hover:text-rose-500 transition-colors"
              title={t('wbPanel.clearHistoryTitle')}
            >
              <Trash2 className="w-3 h-3" />
              <span>{t('wbPanel.clearHistoryBtn')}</span>
            </button>
          </div>
          {cards.map((card) => {
            const sourceSyncStep = card.steps.find((s) => s.id === 'source-sync');
            const llmLiveStep = card.steps.find((s) => s.id === 'llm-live');
            const fileSteps = card.steps.filter((s) => Boolean(s.filePath));
            const contextStep = card.steps.find((s) => s.id === 'plan');
            const buildStep = card.steps.find((s) => s.id === 'build');
            const errorSteps = card.steps.filter((s) => s.status === 'error' && s.id !== 'build');
            const hasAnyError = !card.ok || errorSteps.length > 0 || buildStep?.status === 'error';

            // Offen wenn: manuell per Maus aufgeklappt ODER Modus "Ausführlich/Mittel" ODER Fehler aufgetreten
            const isTechOpen =
              manualExpand[card.id] !== undefined
                ? manualExpand[card.id]
                : defaultShowTechDetails || hasAnyError;

            const compactSummaryLabel = !card.isFinished
              ? buildStep?.status === 'running'
                ? buildStep.label
                : fileSteps.length > 0
                  ? (fileSteps.length === 1 ? t('wbPanel.editingOneFile') : t('wbPanel.editingManyFiles', { count: fileSteps.length }))
                  : llmLiveStep?.label || sourceSyncStep?.label || t('wbPanel.preparingRun')
              : hasAnyError
                ? t('wbPanel.checkNoticeDetails')
                : fileSteps.length > 0
                  ? ((fileSteps.length === 1 ? t('wbPanel.adjustedOnePlace') : t('wbPanel.adjustedManyPlaces', { count: fileSteps.length })) + (buildStep?.status === 'done' ? t('wbPanel.verifiedCleanSuffix') : ''))
                  : t('wbPanel.verifiedShort');

            return (
              <div key={card.id} className="space-y-2.5 pb-3.5 border-b border-black/6 dark:border-white/6 last:border-b-0">
                <div className="flex items-center justify-between gap-2 text-[11px] opacity-75">
                  <span className="truncate">{card.shortTitle}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    {!card.isFinished && (
                      <button
                        type="button"
                        onClick={handleImmediateStop}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-semibold hover:bg-rose-700 transition-colors"
                        title={t('wbPanel.abortRunTitle')}
                      >
                        <Square className="w-2.5 h-2.5 fill-current" />
                        <span>{t('wbPanel.cancelBtn')}</span>
                      </button>
                    )}
                    <span>
                      {new Date(card.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </div>

                {/* 0. Ruhige 4-Stationen-Orchester-Bühne (Dirigent · Späher · Chirurg · Prüfer) */}
                {(() => {
                  const castStep = card.steps.find((s) => s.id === 'orchestra-cast');
                  const drydockSteps = card.steps.filter((s) => s.id.startsWith('drydock-'));
                  const lastDrydock = drydockSteps[drydockSteps.length - 1];
                  const writeStep = card.steps.find((s) => s.id === 'write-disk');
                  const exploreSteps = card.steps.filter((s) => s.id.startsWith('explore-'));
                  const castHeadline =
                    castStep?.label ||
                    (card.runStats?.model ? card.runStats.model : (card as any).executionTierLabel || '🧠 Meister-Chirurg');
                  const castReason =
                    castStep?.detail ||
                    (card.isFinished ? 'Abgeschlossener Werkbank-Durchlauf' : 'Bereite Orchester-Besetzung vor…');

                  const scoutState: 'idle' | 'active' | 'done' | 'error' =
                    sourceSyncStep?.status === 'running' || contextStep?.status === 'running' || exploreSteps.some((e) => e.status === 'running')
                      ? 'active'
                      : contextStep?.status === 'done' || card.isFinished
                        ? 'done'
                        : 'idle';

                  const surgeonState: 'idle' | 'active' | 'done' | 'error' =
                    llmLiveStep?.status === 'running'
                      ? 'active'
                      : fileSteps.some((f) => f.status === 'error')
                        ? 'error'
                        : fileSteps.length > 0 || (card.isFinished && !hasAnyError)
                          ? 'done'
                          : 'idle';

                  const verifierState: 'idle' | 'active' | 'done' | 'error' =
                    lastDrydock?.status === 'running' || writeStep?.status === 'running' || buildStep?.status === 'running'
                      ? 'active'
                      : lastDrydock?.status === 'error' || buildStep?.status === 'error' || (card.isFinished && hasAnyError)
                        ? 'error'
                        : lastDrydock?.status === 'done' || buildStep?.status === 'done' || (card.isFinished && !hasAnyError)
                          ? 'done'
                          : 'idle';

                  const stations: Array<{ icon: string; title: string; sub: string; state: 'idle' | 'active' | 'done' | 'error' }> = [
                    {
                      icon: '🎼',
                      title: 'Dirigent',
                      sub: 'Auftrag & Stab',
                      state: 'done',
                    },
                    {
                      icon: '🔎',
                      title: 'Späher',
                      sub: contextStep
                        ? (/\((\d+\s+Kern[^)]*)\)/.exec(contextStep.label)?.[1]?.replace('Aufrufer/API-Nachbarn', 'Nachbarn') || 'Quellen bereit')
                        : (sourceSyncStep?.status === 'running' ? 'Scannt…' : 'Quellen'),
                      state: scoutState,
                    },
                    {
                      icon: '✍️',
                      title: 'Chirurg',
                      sub:
                        fileSteps.length > 0
                          ? `${fileSteps.length} Datei${fileSteps.length > 1 ? 'en' : ''}`
                          : surgeonState === 'active'
                            ? 'Arbeitet…'
                            : card.isFinished
                              ? 'Auskunft'
                              : 'Wartet',
                      state: surgeonState,
                    },
                    {
                      icon: '🛡️',
                      title: 'Prüfer',
                      sub:
                        verifierState === 'active'
                          ? 'Trockendock…'
                          : verifierState === 'error'
                            ? 'Geschützt!'
                            : verifierState === 'done'
                              ? 'Geprüft ✓'
                              : 'Airbag bereit',
                      state: verifierState,
                    },
                  ];

                  const relayStep = card.steps.find((s) => s.id === 'relay-ladder');
                  let relayData: any = null;
                  try { if (relayStep?.detail) relayData = JSON.parse(relayStep.detail); } catch {}

                  return (
                    <div className="mx-card rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--lumina-surface)] px-3 py-2.5 space-y-2">
                      {relayData && relayData.stages ? (
                        <div className="mb-3 space-y-2">
                          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
                            {relayData.stages.map((stg: any, idx: number) => {
                              const isLast = idx === relayData.stages.length - 1;
                              const stgTitle = stg.id === 'local' ? '🏠 1. Lokal' : stg.id === 'flash' ? '⚡ 2. Turbo-Spar' : '🧠 3. Meister';
                              const stgModel = (stg.model || '').split('/').pop() || stg.model;
                              
                              let stgColor = 'border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 opacity-75';
                              let stgStatus = 'Reserve';
                              if (stg.state === 'active') {
                                stgColor = 'border-[var(--lumina-accent)]/50 bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)]';
                                stgStatus = '● Aktiv';
                              } else if (stg.state === 'solved') {
                                stgColor = 'border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200';
                                stgStatus = '✓ Gelöst';
                              } else if (stg.state === 'escalated') {
                                stgColor = 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200';
                                stgStatus = '↪️ Weiter';
                              } else if (stg.state === 'aborted') {
                                stgColor = 'border-rose-500/40 bg-rose-500/10 text-rose-900 dark:text-rose-200';
                                stgStatus = '🛑 Not-Aus';
                              } else if (stg.state === 'skipped') {
                                stgColor = 'border-transparent bg-transparent text-[#5F6368]/50 dark:text-[#9AA0A6]/50';
                                stgStatus = 'Übersprungen';
                              }

                              return (
                                <React.Fragment key={stg.id}>
                                  <div className={`mx-card flex-1 min-w-[100px] rounded-xl border px-2 py-1.5 flex flex-col gap-0.5 ${stgColor}`}>
                                    <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">{stgTitle}</div>
                                    <div className="text-[11px] font-medium truncate" title={stgModel}>{stgModel}</div>
                                    <div className="text-[9.5px] font-semibold mt-0.5">{stgStatus}</div>
                                  </div>
                                  {!isLast && <div className="text-[#5F6368]/40 dark:text-[#9AA0A6]/40 text-xs font-bold">➔</div>}
                                </React.Fragment>
                              );
                            })}
                          </div>
                          <div className="mx-card text-[10.5px] opacity-75 leading-snug bg-black/5 dark:bg-white/5 rounded-lg px-2.5 py-1.5">
                            {relayData.reason}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#1F1F1F] dark:text-[#F1F3F4]">
                              <span>🎻</span>
                              <span className="truncate">{castHeadline}</span>
                            </div>
                            <div className="text-[10.5px] opacity-75 leading-snug mt-0.5">
                              {castReason}
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-4 gap-1.5">
                        {stations.map((st) => {
                          const tone =
                            st.state === 'active'
                              ? 'border-[var(--lumina-accent)]/60 bg-[var(--lumina-accent)]/10 text-[#1F1F1F] dark:text-white'
                              : st.state === 'done'
                                ? 'border-emerald-500/30 bg-emerald-500/[0.08] text-emerald-950 dark:text-emerald-200'
                                : st.state === 'error'
                                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-900 dark:text-rose-200'
                                  : 'border-black/8 dark:border-white/8 bg-white/60 dark:bg-black/20 opacity-75 opacity-75';
                          return (
                            <div
                              key={st.title}
                              className={`mx-card rounded-xl border px-2 py-1.5 min-w-0 transition-all ${tone}`}
                            >
                              <div className="flex items-center justify-between gap-1 text-[10.5px] font-semibold">
                                <span className="truncate">
                                  {st.icon} {st.title}
                                </span>
                                {st.state === 'active' && !card.isFinished ? (
                                  <Loader2 className="w-3 h-3 animate-spin shrink-0 text-[var(--lumina-accent-text)]" />
                                ) : st.state === 'done' ? (
                                  <span className="text-emerald-600 dark:text-emerald-400 text-[10px] font-bold shrink-0">✓</span>
                                ) : st.state === 'error' ? (
                                  <span className="text-rose-500 text-[10px] font-bold shrink-0">!</span>
                                ) : null}
                              </div>
                              <div className="text-[9.5px] truncate opacity-85 mt-0.5">{st.sub}</div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {(() => {
    const tTitle = t('wbPanel.planTitle'), tThink = t('wbPanel.planThinking'), tEmpty = t('wbPanel.planEmpty'), tWork = t('wbPanel.planAnalyzing');
    const isOpen = planExpand[card.id] ?? (effectiveDetailLevel === 'detailed');
    const prev = (card.understanding || '').split('\n').map((s) => s.trim()).find((s) => s && !/^#+\s/.test(s))?.replace(/^[-*•\d.)\s]+/, '') || (!card.isFinished ? (llmLiveStep?.label || sourceSyncStep?.label || tWork) : tEmpty);
    return (
      <div className="mx-card rounded-2xl bg-[var(--mx-card-bg)] border border-black/10 dark:border-white/10 shadow-2xs overflow-hidden">
        <button type="button" onClick={() => setPlanExpand((pr) => ({ ...pr, [card.id]: !isOpen }))} className="w-full px-3.5 py-2.5 flex items-start justify-between gap-2 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--lumina-accent-text)]">
              {isOpen ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
              <span>{tTitle}</span>
              {!card.isFinished && <Loader2 className="w-3 h-3 animate-spin shrink-0 ml-1" />}
            </div>
            {!isOpen && <div className="text-xs opacity-85 truncate pl-5">{prev}</div>}
          </div>
        </button>
        {isOpen && (
          <div className="px-3.5 pb-3 pt-1 space-y-2 border-t border-black/6 dark:border-white/6">
            {!card.isFinished && llmLiveStep?.label && <div className="text-[11px] text-[var(--lumina-accent-text)] flex items-center gap-1.5"><Loader2 className="w-3 h-3 animate-spin shrink-0" /><span>{llmLiveStep.label}</span></div>}
            {card.understanding ? <div className="text-xs text-[var(--mx-card-fg)] whitespace-pre-line leading-relaxed">{card.understanding.replace(/^#+\s*Vorab-Plan\s*\n?/im, '').trim()}</div> : card.isFinished ? <div className="text-xs opacity-75">{tEmpty}</div> : null}
            {card.thinking && (
              <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/6 dark:border-white/8 p-2.5 space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wide opacity-75">💭 {tThink}</div>
                <div className="text-[11px] opacity-85 whitespace-pre-line leading-relaxed max-h-56 overflow-y-auto break-words">{card.thinking}</div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  })()}

                {/* 2. Aufklappbare Technik-Checkliste (in "Einfach" dezent 1-zeilig, per Mausklick sofort offen!) */}
                <div className="mx-card rounded-xl border border-black/8 dark:border-white/10 bg-white/80 dark:bg-[#17181B] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setManualExpand((prev) => ({ ...prev, [card.id]: !isTechOpen }))}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors"
                    title={t('wbPanel.toggleTechDetailsTitle')}
                  >
                    <div className="flex items-center gap-2 min-w-0 text-[11px] opacity-85">
                      {!card.isFinished ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--lumina-accent-text)] shrink-0" />
                      ) : hasAnyError ? (
                        <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      )}
                      <span className="truncate font-medium">{compactSummaryLabel}</span>
                    </div>
                    <div className="flex items-center gap-1 text-[10px] opacity-75 shrink-0">
                      <span>{isTechOpen ? t('wbPanel.hideDetails') : t('wbPanel.showDetails')}</span>
                      {isTechOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    </div>
                  </button>

                  {isTechOpen && (
                    <div className="px-3 pb-3 pt-2 border-t border-black/6 dark:border-white/6 space-y-2 text-xs">
                      {contextStep && (
                        <div className="flex items-center justify-between gap-2 text-[11px] opacity-75">
                          <span className="truncate">{contextStep.label}</span>
                          {(contextStep.status === 'running' && !card.isFinished) ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          )}
                        </div>
                      )}

                      {fileSteps.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[10px] uppercase tracking-wide font-semibold opacity-75">
                            {t('wbPanel.editedFilesHeader', { count: fileSteps.length })}
                          </div>
                          {fileSteps.map((fsItem) => (
                            <div
                              key={fsItem.id}
                              style={{ borderRadius: 'var(--mx-radius-btn, 0.5rem)' }}
                              className="flex items-center justify-between gap-2 py-1 px-2 bg-[#F8F9FA] dark:bg-[#121316] border border-black/5 dark:border-white/8"
                            >
                              <span className="font-mono text-[11px] text-[var(--mx-card-fg)] truncate">
                                {fsItem.label}
                              </span>
                              {(fsItem.status === 'running' && !card.isFinished) ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--lumina-accent-text)] shrink-0" />
                              ) : fsItem.status === 'done' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              ) : (
                                <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {buildStep && (
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-black/6 dark:border-white/6 text-[11px]">
                          <span>{buildStep.label}</span>
                          {(buildStep.status === 'running' && !card.isFinished) ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : buildStep.status === 'done' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          )}
                        </div>
                      )}

                      {card.zipArtifact && (
                        <div
                          style={{ borderRadius: 'var(--mx-radius-btn, 0.5rem)' }}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-emerald-500/10 border border-emerald-500/25 text-emerald-800 dark:text-emerald-300 text-[11px]"
                        >
                          <span className="truncate">📦 {card.zipArtifact.fileName}</span>
                          <a
                            href={card.zipArtifact.downloadUrl}
                            download={card.zipArtifact.fileName}
                            className="mx-btn inline-flex items-center gap-1 px-2 py-0.5 font-semibold shrink-0"
                          >
                            <Download className="w-3 h-3 text-[var(--lumina-accent-text)]" />
                            <span>ZIP</span>
                          </a>
                        </div>
                      )}

                      {errorSteps.map((er) => (
                        <div key={er.id} className="text-[11px] text-rose-600 dark:text-rose-400 bg-rose-500/10 rounded-lg px-2 py-1.5">
                          {er.label}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 2b. wb-open-diff-rollback-bar: Offen sichtbare 3E Gang-Plakette + 3B Grün/Rot-Diff + 3A 1-Klick-Rollback */}
                {card.isFinished && (((card as any).executionTierLabel) || ((card as any).fileSnapshots && (card as any).fileSnapshots.length > 0)) && (
                  <div className="mx-card rounded-xl border border-black/10 dark:border-white/12 bg-[var(--lumina-surface)] px-3 py-2 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(card as any).executionTierLabel && (
                          <span
                            style={{ borderRadius: 'var(--mx-radius-btn, 0.5rem)' }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)] border border-[var(--lumina-accent)]/35"
                          >
                            ⚙️ {(card as any).executionTierLabel}
                          </span>
                        )}
                        {(((card as any).fileSnapshots || []) as Array<{ path: string; diffLines?: string[] }>).map((snap) => {
                          const dKey = `${card.id}::${snap.path}`;
                          const isOpen = !!expandedDiffKeys[dKey];
                          const hasDiff = Array.isArray(snap.diffLines) && snap.diffLines.length > 0;
                          return (
                            <button
                              key={`diff-btn-${snap.path}`}
                              type="button"
                              onClick={() => {
                                if (hasDiff) toggleDiffKey(dKey);
                              }}
                              className="mx-btn inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-[10.5px] font-mono transition-colors cursor-pointer border border-emerald-500/30"
                              title={hasDiff ? 'Klicken für Vorher/Nachher Grün/Rot-Diff' : snap.path}
                            >
                              <span>✓ {snap.path.split('/').pop()}</span>
                              {hasDiff && (
                                <span className="text-[10px] font-sans font-bold text-[var(--lumina-accent-text)] ml-0.5">
                                  {isOpen ? '▴ Diff schließen' : '▾ Grün/Rot-Diff'}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {(card as any).fileSnapshots && (card as any).fileSnapshots.length > 0 && (
                        <button
                          type="button"
                          disabled={(card as any).rolledBack || rollingBackCardId === card.id}
                          onClick={() => {
                            if (
                              !window.confirm(
                                '⏪ Sicherheits-Abfrage (Rollback):\n\nMöchtest du die Datei-Änderungen dieses Werkbank-Laufs wirklich auf den Vorher-Zustand zurücksetzen?'
                              )
                            ) {
                              return;
                            }
                            void handleRollbackCard(card);
                          }}
                          className="mx-btn inline-flex items-center gap-1 px-2.5 py-0.5 text-[10.5px] font-bold transition-all cursor-pointer border"
                          style={{
                            backgroundColor: (card as any).rolledBack ? 'rgba(16, 185, 129, 0.16)' : 'rgba(239, 68, 68, 0.14)',
                            color: (card as any).rolledBack ? '#059669' : '#dc2626',
                            borderColor: (card as any).rolledBack ? 'rgba(16, 185, 129, 0.38)' : 'rgba(239, 68, 68, 0.35)',
                          }}
                          title="Stellt den exakten Vorher-Zustand aller geänderten Dateien dieses Laufs per 1-Klick wieder her"
                        >
                          {rollingBackCardId === card.id
                            ? '⏳ Setze zurück...'
                            : (card as any).rolledBack
                              ? '✓ Zurückgesetzt'
                              : '⏪ Rückgängig (Rollback)'}
                        </button>
                      )}
                    </div>

                    {(((card as any).fileSnapshots || []) as Array<{ path: string; diffLines?: string[] }>).map((snap) => {
                      const dKey = `${card.id}::${snap.path}`;
                      if (!expandedDiffKeys[dKey]) return null;
                      return (
                        <div
                          key={`diff-box-${snap.path}`}
                          className="mx-card rounded-xl border border-black/20 dark:border-white/20 bg-white dark:bg-[#141518] p-2.5 text-[11px] font-mono overflow-x-auto max-h-64 overflow-y-auto space-y-1 shadow-xs"
                        >
                          <div className="flex items-center justify-between text-[10.5px] text-[#374151] dark:text-gray-300 pb-1.5 mb-1 border-b border-black/10 dark:border-white/10 font-sans">
                            <span>🔍 Vorher / Nachher Code-Diff: <b className="text-[#111827] dark:text-white font-semibold">{snap.path}</b></span>
                            <button type="button" onClick={() => toggleDiffKey(dKey)} className="text-[#4B5563] hover:text-black dark:text-gray-400 dark:hover:text-white px-1 font-bold">✕</button>
                          </div>
                          {(snap.diffLines || []).map((line, lIdx) => {
                            const isAdd = line.startsWith('+');
                            const isDel = line.startsWith('-');
                            return (
                              <div
                                key={lIdx}
                                className="px-2 py-1 rounded-md whitespace-pre font-semibold min-w-full w-max"
                                style={{
                                  backgroundColor: isAdd ? 'rgba(16, 185, 129, 0.22)' : isDel ? 'rgba(239, 68, 68, 0.22)' : 'transparent',
                                  color: isAdd ? '#065f46' : isDel ? '#991b1b' : '#374151',
                                  borderLeft: isAdd ? '3px solid #10b981' : isDel ? '3px solid #ef4444' : 'none',
                                }}
                              >
                                {line}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 3. Freundliches Abschlussfazit */}
                {card.isFinished && card.closingNote && (
                  <div className="px-1 text-xs opacity-85 leading-relaxed whitespace-pre-line">
                    {card.closingNote.replace(/^###\s*/gm, '')}
                  </div>
                )}

                {card.isFinished && card.runStats && (
                  <div className="pt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] opacity-75 leading-snug">
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/[0.04] dark:bg-white/[0.06] opacity-85 font-medium">
                      🛠️ {t('wbPanel.workbenchBadge')}</span>
                    <span>
                      {new Date(card.runStats.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <span>·</span>
                    <span className="font-mono text-[10px]">{card.runStats.model}</span>
                    {(typeof card.runStats.inputTokens === 'number' || typeof card.runStats.outputTokens === 'number') && (
                      <>
                        <span>·</span>
                        <span>
                          {t('wbPanel.statsTokens', { inTok: (card.runStats.inputTokens ?? 0).toLocaleString(locale), outTok: (card.runStats.outputTokens ?? 0).toLocaleString(locale) })}
                        </span>
                      </>
                    )}
                    <span>·</span>
                    <span>
                      {t('wbPanel.statsSourcesMem', { sources: card.runStats.sourcesLoaded, blocks: card.runStats.stenoBlocksCount })}
                    </span>
                    {typeof card.runStats.tokensPerSec === 'number' && card.runStats.tokensPerSec > 0 && (
                      <>
                        <span>·</span>
                        <span>{card.runStats.tokensPerSec.toFixed(1)} tok/s</span>
                      </>
                    )}
                    <span>·</span>
                    <span>{t('wbPanel.statsDuration', { dur: formatWorkbenchDuration(card.runStats.totalDurationMs) })}</span>
                  </div>
                )}
              </div>
            );
          })}
          </>
        )}
      </div>

      {/* Eingabefeld */}
      {(isProjectLinked || hebammeActiveSpot === 'wbp-composer') && (
        <div data-hebamme-spot="wbp-composer" className="p-3 border-t border-black/8 dark:border-white/8 bg-[var(--mx-card-bg)] shrink-0">
          <div className="flex items-end gap-2">
            <textarea
              value={orderText}
              onChange={(e) => setOrderText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void executeStudioRun();
                }
              }}
              rows={2}
              placeholder={t('wbPanel.orderPlaceholder')}
              disabled={effectiveBusy}
              className="flex-1 resize-none rounded-xl border border-black/12 dark:border-white/12 bg-[var(--mx-surface-bg,var(--mx-card-bg))] px-3 py-2 text-xs text-[var(--mx-card-fg)] focus:outline-none focus:border-[var(--lumina-accent)]"
            />
            {effectiveBusy ? (
              <button
                type="button"
                onClick={handleImmediateStop}
                className="h-9 w-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 hover:bg-rose-700"
                title={t('app.wbStopBtn')}
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                disabled={!orderText.trim()}
                onClick={() => void executeStudioRun()}
                className="h-9 w-9 rounded-xl bg-[var(--lumina-accent)] text-white flex items-center justify-center shrink-0 disabled:opacity-40 hover:opacity-95"
                title={t('wbPanel.executeTitle')}
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
export default WorkbenchPanel;
