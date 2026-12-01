export interface ModelPriceRate { inUsdPer1M: number; outUsdPer1M: number; isFree?: boolean; }
export interface CostEstimateResult {
  kind: 'local' | 'free' | 'paid' | 'unknown';
  eurCents: number;
  inUsdPer1M?: number;
  outUsdPer1M?: number;
}

const STORAGE_KEY = 'matrixel_model_prices_v1';
const USD_TO_EUR = 0.92;
let liveRatesCache: Record<string, ModelPriceRate> | null = null;

function loadLiveRates(): Record<string, ModelPriceRate> {
  if (liveRatesCache) return liveRatesCache;
  liveRatesCache = {};
  if (typeof window === 'undefined') return liveRatesCache;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') liveRatesCache = parsed;
    }
  } catch { /* ignore */ }
  return liveRatesCache!;
}

export function ingestCloudModelPriceHints(
  models: Array<{ id: string; priceHint?: string; tags?: string[] }>
): void {
  if (!Array.isArray(models) || models.length === 0) return;
  const map = loadLiveRates();
  let changed = false;
  for (const m of models) {
    if (!m || !m.id) continue;
    const key = m.id.trim().toLowerCase();
    if (key.endsWith(':free') || (Array.isArray(m.tags) && m.tags.includes('free'))) {
      if (!map[key] || !map[key].isFree) { map[key] = { inUsdPer1M: 0, outUsdPer1M: 0, isFree: true }; changed = true; }
      continue;
    }
    if (typeof m.priceHint === 'string') {
      const match = m.priceHint.match(/([0-9]+(?:\.[0-9]+)?)\s*\/\s*([0-9]+(?:\.[0-9]+)?)/);
      if (match) {
        const inP = parseFloat(match[1]);
        const outP = parseFloat(match[2]);
        if (Number.isFinite(inP) && Number.isFinite(outP)) {
          map[key] = { inUsdPer1M: inP, outUsdPer1M: outP, isFree: inP === 0 && outP === 0 };
          changed = true;
        }
      }
    }
  }
  if (changed && typeof window !== 'undefined') {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map)); } catch { /* ignore */ }
  }
}

function lookupBuiltinRate(modelLower: string): ModelPriceRate | null {
  if (!modelLower) return null;
  if (modelLower.endsWith(':free')) return { inUsdPer1M: 0, outUsdPer1M: 0, isFree: true };
  if (/hydrogen|flash-lite|4\.1-nano|gpt-5-nano/.test(modelLower)) return { inUsdPer1M: 0.10, outUsdPer1M: 0.40 };
  if (/gemini-4-neon|gemini-3-flash|gemini-2\.5-flash|gemini-2\.0-flash/.test(modelLower)) return { inUsdPer1M: 0.30, outUsdPer1M: 2.50 };
  if (/gemini-4-carbon|gemini-4-argon|gemini-3\.1-pro|gemini-2\.5-pro|gemini-1\.5-pro/.test(modelLower)) return { inUsdPer1M: 1.25, outUsdPer1M: 10.00 };
  if (/4o-mini|4\.1-mini|gpt-5-mini/.test(modelLower)) return { inUsdPer1M: 0.40, outUsdPer1M: 1.60 };
  if (/o3-mini|o4-mini/.test(modelLower)) return { inUsdPer1M: 1.10, outUsdPer1M: 4.40 };
  if (/gpt-4o|gpt-4\.1|gpt-5|\bo1\b|\bo3\b/.test(modelLower)) return { inUsdPer1M: 2.00, outUsdPer1M: 8.00 };
  if (/haiku/.test(modelLower)) return { inUsdPer1M: 0.80, outUsdPer1M: 4.00 };
  if (/opus/.test(modelLower)) return { inUsdPer1M: 15.00, outUsdPer1M: 75.00 };
  if (/sonnet|claude/.test(modelLower)) return { inUsdPer1M: 3.00, outUsdPer1M: 15.00 };
  if (/deepseek-r1|reasoner/.test(modelLower)) return { inUsdPer1M: 0.55, outUsdPer1M: 2.19 };
  if (/deepseek/.test(modelLower)) return { inUsdPer1M: 0.27, outUsdPer1M: 1.10 };
  if (/mistral-small|ministral/.test(modelLower)) return { inUsdPer1M: 0.15, outUsdPer1M: 0.60 };
  if (/mistral-large|codestral/.test(modelLower)) return { inUsdPer1M: 2.00, outUsdPer1M: 6.00 };
  if (/qwen|qwq/.test(modelLower)) return { inUsdPer1M: 0.30, outUsdPer1M: 1.20 };
  if (/grok/.test(modelLower)) return { inUsdPer1M: 2.00, outUsdPer1M: 10.00 };
  if (/llama|gemma/.test(modelLower)) return { inUsdPer1M: 0.20, outUsdPer1M: 0.60 };
  return null;
}

export function estimateMessageCost(params: {
  modelId?: string;
  provider?: string;
  inputTokens?: number;
  outputTokens?: number;
  thinkingTokens?: number;
}): CostEstimateResult {
  const prov = (params.provider || '').trim().toLowerCase();
  const rawModel = (params.modelId || '').trim().toLowerCase();
  if (prov === 'ollama' || prov === 'lmstudio' || prov === 'local' || /\bollama\b|\blm\s*studio\b|\blmstudio\b/.test(rawModel) || (!prov && rawModel.includes(':') && !rawModel.includes('/') && !rawModel.endsWith(':free'))) {
    return { kind: 'local', eurCents: 0 };
  }
  const map = loadLiveRates();
  const stripped = rawModel.replace(/^\[.*?\]\s*/, '');
  const rate = map[stripped] || map[rawModel] || lookupBuiltinRate(stripped);
  if (!rate) return { kind: 'unknown', eurCents: 0 };
  if (rate.isFree || (rate.inUsdPer1M === 0 && rate.outUsdPer1M === 0)) {
    return { kind: 'free', eurCents: 0, inUsdPer1M: 0, outUsdPer1M: 0 };
  }
  const inTok = Math.max(0, params.inputTokens ?? 0);
  const outTok = Math.max(0, (params.outputTokens ?? 0) + (params.thinkingTokens ?? 0));
  if (inTok === 0 && outTok === 0) return { kind: 'unknown', eurCents: 0 };
  const usd = (inTok / 1_000_000) * rate.inUsdPer1M + (outTok / 1_000_000) * rate.outUsdPer1M;
  const eurCents = usd * USD_TO_EUR * 100;
  return { kind: 'paid', eurCents, inUsdPer1M: rate.inUsdPer1M, outUsdPer1M: rate.outUsdPer1M };
}

export function formatCostBadgeText(
  est: CostEstimateResult,
  locale: string,
  labels: { localZero: string; freeZero: string }
): { badge: string; exactStr: string } | null {
  if (est.kind === 'local') return { badge: labels.localZero, exactStr: labels.localZero };
  if (est.kind === 'free') return { badge: labels.freeZero, exactStr: labels.freeZero };
  if (est.kind !== 'paid') return null;
  const c = est.eurCents;
  const exactStr = c < 1 ? c.toLocaleString(locale, { minimumFractionDigits: 4, maximumFractionDigits: 4 }) + ' ct' : c.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 3 }) + ' ct';
  if (c > 0 && c < 0.01) return { badge: '< 0,01 ct'.replace(',', (0.1).toLocaleString(locale).includes(',') ? ',' : '.'), exactStr };
  if (c >= 100) {
    const eur = (c / 100).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return { badge: '≈ ' + eur + ' €', exactStr };
  }
  const digits = c < 10 ? 2 : 1;
  return { badge: '≈ ' + c.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }) + ' ct', exactStr };
}
