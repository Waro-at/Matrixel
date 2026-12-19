import { Capacitor } from '@capacitor/core';
import { defaultMxDateiDialog } from '../fileManager/MxDateiDialog';
import { MxSelect } from '../../core/ui/MxSelect';
import React, { useEffect, useState } from 'react';
import { Plus, Upload, UserCheck } from 'lucide-react';
import type { EaselReferenceCard } from './easelTypes';
import { EaselReferenceFilmstrip } from './EaselReferenceFilmstrip';

interface Props {
  cards: EaselReferenceCard[];
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onAddCard: (opts: { name: string; roleKind: EaselReferenceCard['roleKind']; traitsPrompt: string; file?: File | null; useCurrentCanvas?: boolean }) => Promise<void>;
  onDeleteCard: (id: string) => void;
  hasActiveImage: boolean;
}

export function EaselReferenceDrawer({ cards, selectedIds, onToggleSelect, onAddCard, onDeleteCard, hasActiveImage }: Props) {
  const [drawerOpen, setDrawerOpen] = useState<boolean>(() => cards.length > 0);
  const [openAdd, setOpenAdd] = useState(false);
  const [name, setName] = useState('');
  const [roleKind, setRoleKind] = useState<EaselReferenceCard['roleKind']>('character');
  const [traits, setTraits] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [useCanvas, setUseCanvas] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cards.length > 0) {
      setDrawerOpen(true);
    }
  }, [cards.length]);

  const submit = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onAddCard({ name: name.trim(), roleKind, traitsPrompt: traits.trim(), file, useCurrentCanvas: !file && useCanvas });
      setName(''); setTraits(''); setFile(null); setOpenAdd(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <details
      open={drawerOpen}
      onToggle={(e) => setDrawerOpen((e.currentTarget as HTMLDetailsElement).open)}
      className="mx-card rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/50 p-2.5 text-xs"
    >
      <summary className="cursor-pointer font-semibold flex items-center justify-between text-gray-800 dark:text-gray-200">
        <span className="flex items-center gap-1.5">
          <UserCheck className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" /> Figuren-, Stil- & Skizzen-Tresor ({selectedIds.length}/{cards.length})
        </span>
        <span className="text-[10px] font-semibold text-[var(--lumina-accent-text)]">
          {drawerOpen ? 'Einklappen' : 'Aufklappen'}
        </span>
      </summary>

      <div className="mt-2.5 space-y-2">
        {cards.length > 0 && (
          <EaselReferenceFilmstrip
            cards={cards}
            selectedIds={selectedIds}
            onToggleSelect={onToggleSelect}
            onDeleteCard={onDeleteCard}
          />
        )}

        {!openAdd ? (
          <button
            type="button"
            onClick={() => setOpenAdd(true)}
            className="mx-btn w-full py-1.5 rounded-lg border border-dashed border-[var(--lumina-accent)]/55 text-[var(--lumina-accent-text)] text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Neue Figur, Stil-Vorlage oder Skizze merken
          </button>
        ) : (
          <div className="mx-card rounded-xl border border-[var(--lumina-accent)]/35 p-2.5 space-y-2 text-[11px]">
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Name (z. B. Finja / Aquarell-Look)"
                className="mx-input rounded-lg px-2 py-1"
              />
              <MxSelect
                value={roleKind}
                onChange={(v) => setRoleKind(v as EaselReferenceCard['roleKind'])}
                options={[
                  { value: 'character', label: '👤 Figur / Gesicht behalten' },
                  { value: 'object', label: '📦 Objekt behalten' },
                  { value: 'style', label: '🎨 Stil & Farben übertragen' },
                  { value: 'structure', label: '📐 Aufbau / Skizze folgen' },
                ]}
              />
            </div>
            <input
              type="text"
              value={traits}
              onChange={(e) => setTraits(e.target.value)}
              placeholder="Merkmale (z. B. weiße Schnee-Eule mit rotem Schal)"
              className="mx-input w-full rounded-lg px-2 py-1"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              {hasActiveImage && !file && (
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useCanvas}
                    onChange={(e) => setUseCanvas(e.target.checked)}
                    className="accent-[var(--lumina-accent)]"
                  />
                  <span>Aktuelles Leinwandbild nutzen</span>
                </label>
              )}
              <button
                type="button"
                onClick={() => {
                  if (Capacitor.isNativePlatform()) return;
                  void defaultMxDateiDialog
                    .openFile({
                      title: 'Referenzbild aus Matrixel-Heimat wählen',
                      initialDir: 'Atelier',
                      acceptExtensions: ['.png', '.jpg', '.jpeg', '.webp'],
                    })
                    .then((r) => {
                      if (r?.file) setFile(r.file);
                    });
                }}
                className="mx-btn px-2.5 py-1 rounded-lg cursor-pointer flex items-center gap-1 font-medium"
              >
                <Upload className="w-3 h-3" /> {file ? file.name.slice(0, 16) : 'Eigenes Bild wählen'}
              </button>
            </div>
            <div className="flex justify-end gap-1.5">
              <button type="button" onClick={() => setOpenAdd(false)} className="mx-btn px-2.5 py-1 rounded-lg">Abbrechen</button>
              <button
                type="button"
                disabled={busy || !name.trim()}
                onClick={submit}
                className="mx-btn px-3 py-1 rounded-lg bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] font-semibold disabled:opacity-40"
              >
                Speichern
              </button>
            </div>
          </div>
        )}
      </div>
    </details>
  );
}
