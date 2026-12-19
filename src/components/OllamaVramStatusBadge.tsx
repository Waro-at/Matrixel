import React, { useEffect, useState, useCallback } from 'react';
import { Cpu, Trash2, RefreshCw } from 'lucide-react';

interface OllamaRunningModel {
  name: string;
  model: string;
  size: number;
  size_vram: number;
}

export const OllamaVramStatusBadge: React.FC<{ baseUrl?: string }> = ({ baseUrl = 'http://localhost:11434' }) => {
  const [runningModels, setRunningModels] = useState<OllamaRunningModel[]>([]);
  const [unloading, setUnloading] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const cleanBase = (baseUrl || 'http://localhost:11434').replace(/\/+$/, '').replace(/\/v1$/, '');

  const fetchPs = useCallback(async () => {
    try {
      const resp = await fetch(`${cleanBase}/api/ps`, { signal: AbortSignal.timeout(2200) });
      if (!resp.ok) return;
      const data = (await resp.json()) as { models?: OllamaRunningModel[] };
      setRunningModels(Array.isArray(data.models) ? data.models : []);
    } catch {
      // Ollama lokal evtl. nicht aktiv
    }
  }, [cleanBase]);

  useEffect(() => {
    void fetchPs();
    const timer = window.setInterval(() => void fetchPs(), 10000);
    return () => window.clearInterval(timer);
  }, [fetchPs]);

  const handleUnloadModel = async (modelName: string) => {
    setUnloading(modelName);
    try {
      await fetch(`${cleanBase}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: modelName, keep_alive: 0 }),
      });
      await fetchPs();
    } catch (err) {
      console.warn('VRAM-Entladen fehlgeschlagen:', err);
    } finally {
      setUnloading(null);
    }
  };

  if (runningModels.length === 0) return null;

  const totalVramBytes = runningModels.reduce((acc, m) => acc + (m.size_vram || m.size || 0), 0);
  const totalVramGb = (totalVramBytes / (1024 * 1024 * 1024)).toFixed(1);

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => {
          void fetchPs();
          setOpen((p) => !p);
        }}
        style={{ borderRadius: "var(--mx-radius-btn, 9999px)" }} className="inline-flex items-center gap-1.5 bg-[var(--lumina-accent-soft)] border border-[var(--lumina-accent)]/40 text-[var(--lumina-accent-soft-fg,var(--lumina-accent-text))] px-2.5 py-1 text-xs font-bold transition cursor-pointer"
        title="🎮 RX 9070 XT Live-VRAM-Monitor (Etappe 4A): Zeigt geladene Ollama-Modelle & gibt VRAM per 1-Klick frei"
      >
        <Cpu className="w-3.5 h-3.5 text-emerald-500" />
        <span>VRAM: {totalVramGb} GB</span>
      </button>

      {open && (
        <div style={{ background: "var(--mx-menu-bg, var(--mx-modal-bg, var(--lumina-surface-elevated)))", color: "var(--mx-card-fg, inherit)", border: "var(--mx-menu-border, 1px solid var(--mx-card-border))", borderRadius: "var(--mx-menu-radius, var(--mx-radius-modal, 16px))", boxShadow: "var(--mx-menu-shadow, var(--mx-modal-shadow))" }} className="absolute right-0 top-full mt-2 z-50 w-72 p-3">
          <div className="flex items-center justify-between border-b border-black/10 dark:border-white/10 pb-2 mb-2">
            <span className="text-xs font-bold text-[var(--lumina-accent-text,var(--lumina-accent))]">🎮 RX 9070 XT · Aktiver VRAM ({totalVramGb} GB)</span>
            <button
              type="button"
              onClick={() => void fetchPs()}
              className="rounded-lg bg-black/6 dark:bg-white/10 hover:bg-[var(--lumina-accent-soft)] p-1 cursor-pointer"
              title="Aktualisieren"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-2">
            {runningModels.map((m) => {
              const gb = ((m.size_vram || m.size || 0) / (1024 * 1024 * 1024)).toFixed(1);
              return (
                <div key={m.name} className="flex items-center justify-between gap-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] px-2.5 py-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold">{m.name}</div>
                    <div className="text-[11px] opacity-75">{gb} GB im VRAM</div>
                  </div>
                  <button
                    type="button"
                    disabled={unloading === m.name}
                    onClick={() => void handleUnloadModel(m.name)}
                    className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white px-2 py-1 text-[11px] font-bold transition"
                    title="Modell sofort aus dem Grafikkarten-Speicher entladen (keep_alive: 0)"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{unloading === m.name ? '...' : 'Entladen'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
