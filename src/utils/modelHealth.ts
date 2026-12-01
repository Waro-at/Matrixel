import type { EngineProfile, AppSettings } from '../types/chat';

export function isEmbeddingOnlyModel(modelId: string): boolean {
  const m = (modelId || '').toLowerCase();
  return (
    m.includes('nomic-embed') ||
    m.includes('mxbai-embed') ||
    m.includes('arctic-embed') ||
    m.includes('all-minilm') ||
    m.includes('bge-m3') ||
    m.includes('bge-large') ||
    m.includes('text-embedding')
  );
}

export function humanizeModelError(raw: unknown, roleLabel = 'Das ausgewählte Modell'): string {
  const text = typeof raw === 'string' ? raw : raw instanceof Error ? raw.message : String(raw ?? '');
  const low = text.toLowerCase();
  if (!text.trim()) return `${roleLabel} ist aktuell noch nicht ausgewählt oder nicht erreichbar.`;
  if (low.includes('spending cap') || low.includes('resource_exhausted') || low.includes('"code":429') || low.includes('429') || low.includes('insufficient_quota') || low.includes('quota') || low.includes('credits')) {
    return `${roleLabel} hat aktuell sein Anbieter-Limit oder Monatsbudget erreicht. Bitte wähle in den Einstellungen ein anderes Modell oder setze den Haken bei „Aktive KI verwenden“.`;
  }
  if ((low.includes('kein ') && low.includes('api-schlüssel')) || low.includes('api key') || low.includes('401') || low.includes('unauthorized')) {
    return `${roleLabel} hat noch keinen gültigen Zugangs-Schlüssel. Bitte wähle ein freigeschaltetes Modell oder setze den Haken bei „Aktive KI verwenden“.`;
  }
  if (low.includes('econnrefused') || low.includes('failed to fetch') || low.includes('fetch failed') || low.includes('networkerror')) {
    return `${roleLabel} antwortet lokal gerade nicht. Bitte prüfe, ob Ollama bzw. LM Studio gestartet ist, oder wähle ein anderes Modell.`;
  }
  if (low.includes('not found') || low.includes('404') || low.includes('does not exist')) {
    return `${roleLabel} wurde nicht gefunden (Modellname existiert lokal oder beim Anbieter nicht).`;
  }
  if (low.includes('does not support') || isEmbeddingOnlyModel(low)) {
    return `${roleLabel} ist ein reines Such-/Index-Modell und kann diese Aufgabe nicht ausführen.`;
  }
  if (text.trim().startsWith('{')) {
    return `${roleLabel} meldet gerade eine Störung beim Anbieter. Bitte prüfe die Modell-Auswahl in den Einstellungen.`;
  }
  return text;
}

export interface AssistantModelGroup {
  groupLabel: string;
  items: Array<{ value: string; label: string }>;
}

function formatProviderPrefix(rawKey: string): string {
  const clean = rawKey.startsWith('gemini-cloud::') ? rawKey.slice('gemini-cloud::'.length) : rawKey;
  if (!clean.includes(':')) return `Gemini · ${clean}`;
  const idx = clean.indexOf(':');
  const prov = clean.slice(0, idx).toLowerCase();
  const rest = clean.slice(idx + 1);
  const provMap: Record<string, string> = { openrouter: 'OpenRouter', openai: 'OpenAI', anthropic: 'Claude', mistral: 'Mistral', gemini: 'Gemini' };
  return `${provMap[prov] || prov} · ${rest}`;
}

export function buildAllAssistantModelGroups(params: {
  profiles: EngineProfile[];
  settings?: AppSettings;
  cloudHealth?: Record<string, any> | null;
  includeEmbeddingsOnly?: boolean;
  currentValue?: string;
}): AssistantModelGroup[] {
  const { profiles, settings, includeEmbeddingsOnly = false, currentValue } = params;
  const groups: AssistantModelGroup[] = [];
  const allIncludedValues = new Set<string>(['auto', '']);

  if (!includeEmbeddingsOnly) {
    const enabledCloud = Array.isArray(settings?.enabledCloudModels) ? settings!.enabledCloudModels : [];
    const customNames = new Map<string, string>();
    for (const c of settings?.customCloudModels ?? []) {
      const k = c.provider === 'gemini' ? c.modelId : `${c.provider}:${c.modelId}`;
      if (c.displayName) customNames.set(k, c.displayName);
    }
    const menuItems: Array<{ value: string; label: string }> = [];
    for (const rawItem of enabledCloud) {
      const key = (typeof rawItem === 'string' ? rawItem : String((rawItem as any)?.id || '')).trim();
      if (!key || isEmbeddingOnlyModel(key) || allIncludedValues.has(key)) continue;
      allIncludedValues.add(key);
      const nice = customNames.get(key);
      menuItems.push({ value: key, label: nice ? `${formatProviderPrefix(key).split(' · ')[0]} · ${nice}` : formatProviderPrefix(key) });
    }
    if (menuItems.length > 0) groups.push({ groupLabel: 'Meine Cloud-Auswahl (Im Menü ✓)', items: menuItems });
  }

  for (const p of profiles) {
    if (p.provider === 'gemini') continue;
    const prefix = p.provider === 'ollama' ? 'ollama' : 'lmstudio';
    const hiddenSet = new Set(p.hiddenModels ?? []);
    const items: Array<{ value: string; label: string }> = [];
    for (const dm of p.discoveredModels || []) {
      if (hiddenSet.has(dm.id)) continue;
      const isEmb = isEmbeddingOnlyModel(dm.id);
      if (!includeEmbeddingsOnly && isEmb) continue;
      const val = `${prefix}::${dm.id}`;
      if (!allIncludedValues.has(val)) {
        allIncludedValues.add(val);
        items.push({ value: val, label: `${p.name}: ${dm.name || dm.id}${isEmb ? ' (Such-Index)' : ''}` });
      }
    }
    if (p.selectedModel && !hiddenSet.has(p.selectedModel)) {
      const isEmb = isEmbeddingOnlyModel(p.selectedModel);
      if (!(!includeEmbeddingsOnly && isEmb)) {
        const val = `${prefix}::${p.selectedModel}`;
        if (!allIncludedValues.has(val)) {
          allIncludedValues.add(val);
          items.push({ value: val, label: `${p.name}: ${p.selectedModel}${isEmb ? ' (Such-Index)' : ''}` });
        }
      }
    }
    if (items.length > 0) groups.push({ groupLabel: p.name, items });
  }

  const candidatesToPreserve = [currentValue, settings?.utilityModel, settings?.workbenchMaintenanceModel, (settings as any)?.searchGuardModel];
  const preserved: Array<{ value: string; label: string }> = [];
  for (const cand of candidatesToPreserve) {
    const v = String(cand || '').trim();
    if (!v || v === 'auto' || allIncludedValues.has(v)) continue;
    if (!includeEmbeddingsOnly && isEmbeddingOnlyModel(v)) continue;
    allIncludedValues.add(v);
    preserved.push({ value: v, label: `${v.includes('::') && !v.startsWith('gemini-cloud::') ? v : formatProviderPrefix(v)} (aktuell aktiv – nicht mehr im Menü)` });
  }
  if (preserved.length > 0) groups.push({ groupLabel: 'Aktuell aktiv (Bestandsschutz)', items: preserved });
  return groups;
}

export function pickFirstAvailableAssistantModel(groups: AssistantModelGroup[], preferred?: string): string {
  if (preferred && preferred !== 'auto') {
    for (const g of groups) if (g.items.some((i) => i.value === preferred)) return preferred;
  }
  for (const g of groups) if (g.items.length > 0) return g.items[0].value;
  return 'auto';
}

export function checkVisionTargetWarning(visionTarget: { provider: string; model: string } | null | undefined, profiles: EngineProfile[], cloudHealth?: Record<string, any> | null): string | null {
  if (!visionTarget || !visionTarget.provider || !visionTarget.model) return null;
  const { provider, model } = visionTarget;
  if (isEmbeddingOnlyModel(model)) return `⚠️ Bild-KI nicht geeignet: „${model}“ ist ein reines Such-/Index-Modell und kann keine Bilder ansehen. Bitte in den Einstellungen eine Bild-KI wählen.`;
  if (provider === 'ollama' || provider === 'lmstudio' || provider.toLowerCase().includes('ollama') || provider.toLowerCase().includes('lm')) {
    const isOll = provider.toLowerCase().includes('ollama');
    const prof = profiles.find((p) => (isOll ? p.provider === 'ollama' : p.provider !== 'gemini' && p.provider !== 'ollama'));
    if (!prof) return `⚠️ Bild-KI prüfen: Lokales Profil für „${model}“ nicht gefunden.`;
    if (!prof.discoveredModels || prof.discoveredModels.length === 0) return `⚠️ Bild-KI nicht erreichbar: „${prof.name} · ${model}“ antwortet aktuell nicht (ist ${prof.name} gestartet?).`;
    const baseName = model.split(':')[0].toLowerCase();
    const exists = prof.discoveredModels.some((dm) => dm.id.toLowerCase() === model.toLowerCase() || dm.id.split(':')[0].toLowerCase() === baseName);
    if (!exists) return `⚠️ Bild-KI fehlt: Das eingestellte Modell „${model}“ wurde in ${prof.name} nicht gefunden. Bitte in den Einstellungen eine vorhandene Bild-KI auswählen.`;
  }
  if (provider === 'gemini' && !model.includes(':')) {
    if (cloudHealth && cloudHealth.gemini && !cloudHealth.gemini.configured) return `⚠️ Bild-KI ohne Schlüssel: Für „${model}“ fehlt ein direkter Gemini-Schlüssel (Tipp: OpenRouter-Bildmodell wählen).`;
  }
  return null;
}

export function checkMemoryHealthWarning(params: { utilityModel?: string; memoryError?: string | null; dueChunkCount: number; cloudHealth?: Record<string, any> | null }): string | null {
  const { utilityModel, memoryError, dueChunkCount, cloudHealth } = params;
  if (memoryError) return `⚠️ Gedächtnis pausiert${dueChunkCount > 0 ? ` (${dueChunkCount} Blöcke warten)` : ''}: ${humanizeModelError(memoryError, 'Das gewählte Gedächtnis-Modell')}`;
  const u = (utilityModel || '').trim();
  if (!u) return '⚠️ Gedächtnis-Hinweis: Es ist noch keine KI für das Gedächtnis ausgewählt. Klicken zum Einstellen.';
  if (u !== 'auto' && !u.includes(':') && u.startsWith('gemini-')) {
    if (cloudHealth && cloudHealth.gemini && !cloudHealth.gemini.configured) return `⚠️ Gedächtnis-KI nicht bereit: Für „${u}“ ist kein direkter Google-Schlüssel aktiv. Bitte auf OpenRouter oder „Aktive KI verwenden“ stellen.`;
  }
  return null;
}
