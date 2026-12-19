import { dispatchOpenOsDateimanager } from '../../apps/dateimanager/DateimanagerDockApp';
import { registriereLaufzeitAppImOs } from './LaufzeitDockBridge';
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { X, RefreshCw } from 'lucide-react';
import { AppFrame } from './AppFrame';
import { MatrixelKontextMenue, type MatrixelKontextMenueEintrag } from '../../modules/fileManager/DateiKontextMenue';
import { MxSchreibtischKachel } from '../../modules/fileManager/MxSchreibtischKachel';
import { erstelleMatrixelMiniSdk } from './MatrixelMiniSdk';
import {
  ladeLaufzeitAppListe,
  ladeLaufzeitAppKomponente,
  type ServerLaufzeitAppInfo,
} from './LaufzeitAppLoader';
import type { MatrixelAppKomponentenProps } from './AppRegistry';
import { LaufzeitDockAppInhalt } from './LaufzeitDockAppInhalt';
import { DynamischeDockApp, defaultOsDockAppRegistry } from '../../modules/osDock/OsDockAppRegistry';

interface AppSchrankOverlayProps {
  onClose: () => void;
  embeddedInDock?: boolean;
}

/**
 * 100 % Design-treuer App-Schrank für den Schreibtisch-Ordner "Apps" (~/Matrixel/apps/).
 * Lädt User-Space-Apps live ohne Neubau und schützt jede App mit <AppFrame>.
 */
export const AppSchrankOverlay: React.FC<AppSchrankOverlayProps> = ({ onClose, embeddedInDock = false }) => {
  const [apps, setApps] = useState<ServerLaufzeitAppInfo[]>([]);
  const [appsRoot, setAppsRoot] = useState<string>('~/Matrixel/apps');
  const [laedt, setLaedt] = useState(true);
  const [fehler, setFehler] = useState<string | null>(null);

  const [aktiveApp, setAktiveApp] = useState<ServerLaufzeitAppInfo | null>(null);
  const [AktiveKomponente, setAktiveKomponente] =
    useState<React.ComponentType<MatrixelAppKomponentenProps> | null>(null);
  const [laedtApp, setLaedtApp] = useState(false);
  const [appFehler, setAppFehler] = useState<string | null>(null);
  const [snapshotAnzahl, setSnapshotAnzahl] = useState<number>(0);
  const [zeitreiseStatus, setZeitreiseStatus] = useState<string | null>(null);
  const [kontextMenu, setKontextMenu] = useState<{ x: number; y: number; kachelApp: ServerLaufzeitAppInfo | null } | null>(null);

  const aktualisiereListe = useCallback(async () => {
    setLaedt(true);
    setFehler(null);
    const res = await ladeLaufzeitAppListe();
    if (!res.ok) {
      setFehler(res.error || 'App-Ordner konnte nicht gelesen werden.');
      setApps([]);
    } else {
      if (res.appsRoot) setAppsRoot(res.appsRoot);
      setApps(res.apps);
    }
    setLaedt(false);
  }, []);

  useEffect(() => {
    void aktualisiereListe();
  }, [aktualisiereListe]);

  const starteApp = async (app: ServerLaufzeitAppInfo) => {
    const dockId = registriereLaufzeitAppImOs(app, true);
    defaultOsDockAppRegistry.openApp(dockId);
  };

  const fuehreZeitreiseAus = async () => {
    if (!aktiveApp) return;
    setZeitreiseStatus("Stelle vorherigen Stand wieder her…");
    try {
      const res = await fetch(`/api/apps/${encodeURIComponent(aktiveApp.id)}/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setZeitreiseStatus(data?.error || "Zeitreise fehlgeschlagen.");
        return;
      }
      setZeitreiseStatus("⏪ Vorheriger Stand wiederhergestellt!");
      await starteApp(aktiveApp);
      setTimeout(() => setZeitreiseStatus(null), 2600);
    } catch {
      setZeitreiseStatus("Server für Zeitreise nicht erreichbar.");
    }
  };

  const erstelleSnapshotFuer = async (zielApp: ServerLaufzeitAppInfo | null) => {
    if (!zielApp) return;
    try {
      const res = await fetch(`/api/apps/${encodeURIComponent(zielApp.id)}/snapshot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setZeitreiseStatus(data?.error || "Snapshot fehlgeschlagen.");
        return;
      }
      if (aktiveApp?.id === zielApp.id) {
        const snapRes = await fetch(`/api/apps/${encodeURIComponent(zielApp.id)}/snapshots`, { cache: "no-store" });
        const snapData = await snapRes.json();
        setSnapshotAnzahl(Array.isArray(snapData?.snapshots) ? snapData.snapshots.length : 0);
      }
      setZeitreiseStatus(`📸 Snapshot für „${zielApp.titel}“ gesichert!`);
      setTimeout(() => setZeitreiseStatus(null), 2600);
    } catch {
      setZeitreiseStatus("Server für Snapshot nicht erreichbar.");
    }
  };

  const oeffneImDateimanager = () => {
    dispatchOpenOsDateimanager('Apps', true);
    onClose();
  };

  const starteLaienBaumeister = (zielApp?: ServerLaufzeitAppInfo | null) => {
    const prompt = [
      "🏗️ LAIEN-BAUMEISTER-MODUS (Matrixel Steckdosen-App):",
      `Zielordner: ${appsRoot}/<app-id>/ (manifest.json + app.tsx)`,
      "Regeln: 100% Matrixel-Design (mx-card, mx-btn, mx-input), keine Änderungen an src/, vor dem Überschreiben Auto-Snapshot via POST /api/apps/<id>/snapshot ziehen.",
      "Mini-SDK v2 Kontakte im Prop { sdk }: sdk.data (lade/speichere auf Linux-SSD + ladeGemeinsam/speichereGemeinsam + abonniere), sdk.trash (legeInPapierkorb), sdk.ui (benachrichtige/gibCssToken), sdk.ai (sendeAnChat/liesVor), sdk.files, sdk.dock.",
      "",
      "Mein Wunsch für eine neue App (oder Verbesserung): ",
    ].join("\n");
    window.dispatchEvent(new CustomEvent("matrixel:composer-insert-text", { detail: { text: prompt } }));
    try {
      void navigator.clipboard?.writeText(prompt);
    } catch {
      // optional
    }
    onClose();
  };

  const sdk = useMemo(() => {
    if (!aktiveApp) return null;
    return erstelleMatrixelMiniSdk({
      appId: aktiveApp.id,
      onClose: () => {
        setAktiveApp(null);
        setAktiveKomponente(null);
        setAppFehler(null);
      },
    });
  }, [aktiveApp]);

  return (
    <div
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setKontextMenu({ x: e.clientX, y: e.clientY, kachelApp: null }); }}
      className={embeddedInDock ? 'h-full w-full flex flex-col min-h-0' : 'absolute inset-4 z-30 flex items-center justify-center pointer-events-none'}>
      <div className={embeddedInDock ? 'w-full h-full flex flex-col overflow-hidden' : 'mx-card pointer-events-auto w-full max-w-4xl h-[min(78vh,640px)] flex flex-col overflow-hidden shadow-2xl'}>
        {/* Kompakte Aktionsleiste ohne Windows-Titelbalken im Dock */}
        <div
          className={embeddedInDock ? 'flex items-center justify-between gap-2 px-2.5 py-1.5 shrink-0' : 'flex items-center justify-between gap-2 px-4 py-2.5 border-b shrink-0'}
          style={embeddedInDock ? undefined : { borderColor: 'var(--lumina-border, rgba(148,163,184,0.22))' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-base">{aktiveApp ? aktiveApp.icon : '📁'}</span>
            <span className="text-sm font-semibold truncate">
              {aktiveApp ? aktiveApp.titel : 'Apps'}
            </span>
            {aktiveApp ? (
              <span className="text-[11px] opacity-60">v{aktiveApp.version}</span>
            ) : (
              <span className="text-[11px] opacity-55 truncate hidden sm:inline">
                {appsRoot}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {aktiveApp ? (
              <>
                <button
                  type="button"
                  onClick={() => void erstelleSnapshotFuer(aktiveApp)}
                  title="Aktuellen Stand dieser App als Snapshot sichern"
                  className="mx-btn px-2.5 py-1 text-xs cursor-pointer"
                >
                  📸 Sichern
                </button>
                <button
                  type="button"
                  onClick={() => void fuehreZeitreiseAus()}
                  disabled={snapshotAnzahl === 0}
                  title="Letzten Snapshot dieser App wiederherstellen"
                  className="mx-btn px-2.5 py-1 text-xs cursor-pointer disabled:opacity-40"
                >
                  ⏪ Zurück ({snapshotAnzahl})
                </button>
                <button
                  type="button"
                  onClick={() => starteLaienBaumeister(aktiveApp)}
                  title="Diese App mit KI umbauen"
                  className="mx-btn px-2.5 py-1 text-xs cursor-pointer"
                >
                  ✨ Umbauen
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAktiveApp(null);
                    setAktiveKomponente(null);
                    setAppFehler(null);
                    setZeitreiseStatus(null);
                  }}
                  className="mx-btn px-2.5 py-1 text-xs cursor-pointer"
                >
                  ← Alle Apps
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  data-variant="primary"
                  onClick={() => starteLaienBaumeister(null)}
                  title="Laien-Baumeister-Vorlage in den Chat übernehmen"
                  className="mx-btn px-2.5 py-1 text-xs font-semibold cursor-pointer"
                >
                  ✨ Mit KI bauen
                </button>
                <button
                  type="button"
                  onClick={() => void aktualisiereListe()}
                  title="App-Ordner neu einlesen"
                  className="mx-btn p-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${laedt ? 'animate-spin' : ''}`} />
                </button>
              </>
            )}
            {!embeddedInDock && (
              <button
                type="button"
                onClick={onClose}
                title="Schließen"
                className="mx-btn p-1.5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Inhalt: Entweder App-Übersicht oder laufende App in <AppFrame> */}
        <div className="flex-1 min-h-0 overflow-auto p-4">
          {!aktiveApp && (
            <>
              {fehler && (
                <div className="mx-card p-3 text-xs text-rose-500 mb-3">{fehler}</div>
              )}
              {!laedt && !fehler && apps.length === 0 && (
                <div className="h-full flex flex-col items-center justify-center text-center gap-2 opacity-75">
                  <div className="text-3xl">🧩</div>
                  <div className="text-sm font-semibold">Dein App-Schrank ist noch leer</div>
                  <p className="text-xs max-w-md leading-relaxed opacity-80">
                    Jeder Ordner in <code className="font-mono">~/Matrixel/apps/</code> mit{' '}
                    <code className="font-mono">manifest.json</code> und{' '}
                    <code className="font-mono">app.tsx</code> erscheint hier automatisch – ganz ohne Neubau!
                  </p>
                </div>
              )}
              {apps.length > 0 && (
                <div className="grid grid-cols-[repeat(auto-fill,112px)] gap-3 content-start">
                  {apps.map((app) => (
                    <MxSchreibtischKachel
                  key={app.id}
                  titel={app.titel}
                  icon={app.icon}
                  kleinesBadge={`v${app.version}`}
                  tooltip={app.beschreibung || app.titel}
                  onClick={() => void starteApp(app)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setKontextMenu({ x: e.clientX, y: e.clientY, kachelApp: app });
                  }}
                />
                  ))}
                </div>
              )}
            </>
          )}

          {aktiveApp && laedtApp && (
            <div className="h-full flex items-center justify-center text-xs opacity-75">
              Übersetze & starte {aktiveApp.titel}…
            </div>
          )}

          {zeitreiseStatus && (
            <div className="mx-card px-3 py-2 text-xs mb-3">{zeitreiseStatus}</div>
          )}
          {aktiveApp && appFehler && (
            <div className="mx-card p-4 text-xs text-rose-500 whitespace-pre-wrap">
              {appFehler}
            </div>
          )}

          {aktiveApp && AktiveKomponente && sdk && (
            <div className="w-full h-full">
              <AppFrame
                appId={aktiveApp.id}
                titel={aktiveApp.titel}
                icon={aktiveApp.icon}
                onClose={() => {
                  setAktiveApp(null);
                  setAktiveKomponente(null);
                }}
              >
                <AktiveKomponente sdk={sdk} />
              </AppFrame>
            </div>
          )}
        </div>
      </div>
    
      {kontextMenu && (
        <MatrixelKontextMenue
          x={kontextMenu.x}
          y={kontextMenu.y}
          titel={
            aktiveApp
              ? `${aktiveApp.icon} ${aktiveApp.titel}`
              : kontextMenu.kachelApp
                ? `${kontextMenu.kachelApp.icon} ${kontextMenu.kachelApp.titel}`
                : "📁 Apps-Ordner"
          }
          onClose={() => setKontextMenu(null)}
          eintraege={
            aktiveApp
              ? ([
                  { id: "reload", label: "🔄 App neu laden", onClick: () => void starteApp(aktiveApp) },
                  { id: "snap", label: "📸 Snapshot jetzt sichern", onClick: () => void erstelleSnapshotFuer(aktiveApp) },
                  { id: "restore", label: `⏪ Zurück (${snapshotAnzahl})`, deaktiviert: snapshotAnzahl === 0, onClick: () => void fuehreZeitreiseAus() },
                  { id: "ai", label: "✨ Diese App mit KI umbauen", onClick: () => starteLaienBaumeister(aktiveApp) },
                  { id: "sep", trennlinie: true },
                  { id: "close", label: "✕ Schließen", onClick: onClose },
                ] as MatrixelKontextMenueEintrag[])
              : kontextMenu.kachelApp
                ? ([
                    { id: "open", label: "▶️ App öffnen", onClick: () => void starteApp(kontextMenu.kachelApp!) },
                    { id: "ai", label: "✨ Mit KI umbauen", onClick: () => starteLaienBaumeister(kontextMenu.kachelApp) },
                    { id: "snap", label: "📸 Snapshot sichern", onClick: () => void erstelleSnapshotFuer(kontextMenu.kachelApp) },
                    { id: "sep", trennlinie: true },
                    { id: "close", label: "✕ Schließen", onClick: onClose },
                  ] as MatrixelKontextMenueEintrag[])
                : ([
                    { id: "new", label: "✨ Neue App mit KI bauen", onClick: () => starteLaienBaumeister(null) },
                    { id: "refresh", label: "🔄 Ordner neu einlesen", onClick: () => void aktualisiereListe() },
                    { id: "fm", label: "📂 Im Dateimanager öffnen", onClick: oeffneImDateimanager },
                    { id: "sep", trennlinie: true },
                    { id: "close", label: "✕ Schließen", onClick: onClose },
                  ] as MatrixelKontextMenueEintrag[])
          }
        />
      )}
    </div>
  );
};