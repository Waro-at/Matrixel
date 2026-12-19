import React, { useEffect, useState } from 'react';
import {
  Camera,
  Download,
  FileText,
  FolderHeart,
  HardDrive,
  Home,
  Lock,
  Palette,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { MATRIXEL_FILE_DND_MIME } from '../../apps/universalVorschau/UniversalVorschauDockApp';
import {
  defaultDateiZwischenablage,
  type AngepinnterSchnellOrt,
} from './DateiZwischenablage';

export const LINUX_DOWNLOADS_VIRTUAL_DIR = '__LINUX_DOWNLOADS__';

export interface DateiSchnellOrteLeisteProps {
  currentDir: string;
  showingLinuxDownloads: boolean;
  compact?: boolean;
  hidePrivateForAi?: boolean;
  onSelectDir: (relDir: string) => void;
  onSelectLinuxDownloads: () => void;
  onDropFileIntoDir?: (srcRelPath: string, targetDir: string, copy: boolean) => void;
}

interface SchnellOrtDef {
  id: string;
  relDir: string;
  label: string;
  icon: React.ReactNode;
  privateLock?: boolean;
}

const KERN_ORTE: SchnellOrtDef[] = [
  { id: 'home', relDir: '', label: 'Heimat', icon: <Home className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'docs', relDir: 'Dokumente', label: 'Dokumente', icon: <FileText className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'atelier', relDir: 'Atelier', label: 'Atelier', icon: <Palette className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'shots', relDir: 'Screenshots', label: 'Screenshots', icon: <Camera className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'shared', relDir: 'Gemeinsam', label: 'Gemeinsam', icon: <Users className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'usb', relDir: 'Wechselmedien', label: 'USB & Sticks', icon: <HardDrive className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'priv', relDir: 'Privat', label: 'Privat', icon: <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />, privateLock: true },
  { id: 'trash', relDir: 'Papierkorb', label: 'Papierkorb', icon: <Trash2 className="w-3.5 h-3.5 shrink-0" /> },
];

export const DateiSchnellOrteLeiste: React.FC<DateiSchnellOrteLeisteProps> = ({
  currentDir,
  showingLinuxDownloads,
  compact = false,
  hidePrivateForAi = false,
  onSelectDir,
  onSelectLinuxDownloads,
  onDropFileIntoDir,
}) => {
  const [favoriten, setFavoriten] = useState<AngepinnterSchnellOrt[]>(() =>
    defaultDateiZwischenablage.gibFavoriten()
  );
  const [dragTarget, setDragTarget] = useState<string | null>(null);

  useEffect(() => {
    return defaultDateiZwischenablage.subscribe(() => {
      setFavoriten(defaultDateiZwischenablage.gibFavoriten());
    });
  }, []);

  const sichtbareOrte = hidePrivateForAi
    ? KERN_ORTE.filter((o) => !o.privateLock)
    : KERN_ORTE;

  const baueDropProps = (zielDir: string) => ({
    onDragOver: (e: React.DragEvent<HTMLButtonElement>) => {
      if (!onDropFileIntoDir || zielDir === 'Papierkorb') return;
      if (e.dataTransfer.types.includes(MATRIXEL_FILE_DND_MIME)) {
        e.preventDefault();
        setDragTarget(zielDir);
      }
    },
    onDragLeave: () => {
      if (dragTarget === zielDir) setDragTarget(null);
    },
    onDrop: (e: React.DragEvent<HTMLButtonElement>) => {
      setDragTarget(null);
      if (!onDropFileIntoDir || zielDir === 'Papierkorb') return;
      const raw = e.dataTransfer.getData(MATRIXEL_FILE_DND_MIME);
      if (!raw) return;
      e.preventDefault();
      try {
        const parsed = JSON.parse(raw) as { relPath?: string };
        if (parsed?.relPath) {
          onDropFileIntoDir(parsed.relPath, zielDir, e.ctrlKey || e.altKey);
        }
      } catch {}
    },
  });

  if (compact) {
    return (
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-1 shrink-0">
        {sichtbareOrte.map((ort) => {
          const aktiv = !showingLinuxDownloads && currentDir === ort.relDir;
          const isDrop = dragTarget === ort.relDir;
          return (
            <button
              key={ort.id}
              type="button"
              onClick={() => onSelectDir(ort.relDir)}
              {...baueDropProps(ort.relDir)}
              title={ort.relDir ? `~/Matrixel-Heimat/${ort.relDir}` : '~/Matrixel-Heimat'}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold shrink-0 transition-all cursor-pointer ${
                isDrop
                  ? 'ring-2 ring-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]'
                  : aktiv
                  ? 'mx-ui-btn-primary'
                  : 'mx-ui-btn opacity-85 hover:opacity-100'
              }`}
            >
              {ort.icon}
              <span>{ort.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={onSelectLinuxDownloads}
          title="Sichere Brücke zu ~/Downloads auf diesem Linux-Gerät"
          className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold shrink-0 transition-all cursor-pointer ${
            showingLinuxDownloads ? 'mx-ui-btn-primary' : 'mx-ui-btn opacity-85 hover:opacity-100'
          }`}
        >
          <Download className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
          <span>Downloads</span>
        </button>
      </div>
    );
  }

  return (
    <aside className="w-[146px] shrink-0 border-r border-[var(--mx-divider-color,rgba(128,128,128,0.18))] pr-2 mr-2 flex flex-col gap-0.5 overflow-y-auto select-none">
      <div className="px-2 pt-1 pb-0.5 text-[10px] font-extrabold uppercase tracking-wider mx-ui-muted">
        Schnell-Orte
      </div>
      {sichtbareOrte.map((ort) => {
        const aktiv = !showingLinuxDownloads && currentDir === ort.relDir;
        const isDrop = dragTarget === ort.relDir;
        return (
          <button
            key={ort.id}
            type="button"
            onClick={() => onSelectDir(ort.relDir)}
            {...baueDropProps(ort.relDir)}
            className={`w-full flex items-center gap-2 rounded-xl px-2 py-1.5 text-xs font-semibold text-left transition-all cursor-pointer ${
              isDrop
                ? 'ring-2 ring-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]'
                : aktiv
                ? 'bg-[var(--lumina-accent-soft)]/70 text-[var(--lumina-accent-text,var(--lumina-accent))] font-bold'
                : 'hover:bg-[var(--lumina-surface)]'
            }`}
          >
            {ort.icon}
            <span className="truncate">{ort.label}</span>
          </button>
        );
      })}

      <div className="my-1 border-t border-[var(--mx-divider-color,rgba(128,128,128,0.16))]" />

      <button
        type="button"
        onClick={onSelectLinuxDownloads}
        title="Dateien aus ~/Downloads mit 1 Klick nach Matrixel-Heimat holen"
        className={`w-full flex items-center gap-2 rounded-xl px-2 py-1.5 text-xs font-semibold text-left transition-all cursor-pointer ${
          showingLinuxDownloads
            ? 'bg-[var(--lumina-accent-soft)]/70 text-[var(--lumina-accent-text,var(--lumina-accent))] font-bold'
            : 'hover:bg-[var(--lumina-surface)]'
        }`}
      >
        <Download className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
        <span className="truncate">Linux-Downloads</span>
      </button>

      {favoriten.length > 0 && (
        <>
          <div className="px-2 pt-2 pb-0.5 text-[10px] font-extrabold uppercase tracking-wider mx-ui-muted flex items-center gap-1">
            <Star className="w-2.5 h-2.5 text-amber-500" />
            <span>Angepinnt</span>
          </div>
          {favoriten
            .filter((f) => !(hidePrivateForAi && f.relPath.toLowerCase().startsWith('privat')))
            .map((fav) => {
              const aktiv = !showingLinuxDownloads && currentDir === fav.relPath;
              return (
                <div
                  key={fav.relPath}
                  className={`group flex items-center rounded-xl px-2 py-1 text-xs transition-all ${
                    aktiv
                      ? 'bg-[var(--lumina-accent-soft)]/70 text-[var(--lumina-accent-text,var(--lumina-accent))] font-bold'
                      : 'hover:bg-[var(--lumina-surface)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectDir(fav.relPath)}
                    {...baueDropProps(fav.relPath)}
                    className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer"
                    title={`~/Matrixel-Heimat/${fav.relPath}`}
                  >
                    <FolderHeart className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span className="truncate">{fav.label}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => defaultDateiZwischenablage.toggleFavorit(fav.relPath)}
                    title="Aus Schnell-Orten lösen"
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:text-rose-500 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
        </>
      )}
    </aside>
  );
};
