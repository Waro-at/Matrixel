# Matrixel Native OS (C++20 / Qt6 Quick Vulkan) — Fenster-, Puzzle- & Anker-Architektur

Stand: Dezember 2026 · Alle Module strikt `< 600` Zeilen · 0 Konstanten im UI-Code

---

## 1. Polymorphe Fenster-Hierarchie (`src/window/` & `qml/components/`)

Kein Modul baut eigene Fensterrahmen oder eigene Titelleisten. Alle Fenster im Betriebssystem erben von **`MxWindowBase`**:

- **`mx::MxWindowBase`** (`src/window/MxWindowBase.hpp/.cpp`) + **`MxWindowBaseDrag.cpp`**:
  Abstrakte C++20-Basisklasse (`QQuickItem`) für jedes Fenster. Verwaltet Titel, Icon, `kiLocked`, Fähigkeiten (`visible`/`enabled` pro Aktion), `effectiveBeadHeight`, `effectiveEdgePillScale` sowie das gemeinsame Szenen-Dragging (`beginSceneDrag`, `updateSceneDrag`, `dragOffsetX/Y`), sodass **Titelpille + Fensterkörper + Inhalt** immer als verschweißte Einheit gleiten. Alle strukturändernden Aktionen (`close`, `fold`, `realm`) laufen über `QTimer::singleShot(0)` + `QPointer` entkoppelt vom laufenden Maus-Event.
- **`mx::MxAppCapsuleWindow` / `MxSidebarWindow` / `MxWaylandCapsuleWindow` / `MxRolloWindow`** (`src/window/MxWindowTypes.hpp/.cpp`):
  Spezialisierte C++20-Unterklassen mit eigenen Rollen-Defaults (Kapsel-Fenster, abziehbare Seitenleiste wie `🦉 Matrixel`, eingebettete native Wayland-Programme, Sofa-Chat-Rollo).
- **`mx::MxWindowConfig`** (`src/window/MxWindowConfig.hpp/.cpp`):
  Lädt `share/system/window-physics.default.json` + Benutzer-Overrides (`WinCfg` ContextProperty, Hot-Reload).
- **`MxWindowChrome.qml` & `MxWindow.qml`**:
  Einzige QML-Fensterschale: schwebende 1-Reihen-Pille oben, geclippter Rahmenkörper darunter, 4 skalierbare Kanten-Pfeilpillen (`MxEdgeArrowPill.qml`).
- **`mx::MxIconRowBase`** (`src/ui/MxIconRowBase.hpp/.cpp`) + **`MxIconRow.qml`**:
  Erzwingt „alle Symbole strikt in einer Reihe“. Rechnet gegen `availableWidth` der Fensterbreite (kein Henne-Ei-Schrumpfen), verschiebt Überlauf nach Priorität in ein `MxPopover` und enthält Tremor-Entprellung sowie Verweil-Klick (`dwellProgress`).

---

## 2. Variables Bildschirm-Raster & 15er-Schiebepuzzle (`src/desktop/`)

- **`OsDesktopGridEngine.cpp`**:
  Berechnet `gridCols × gridRows` dynamisch aus der aktuell freien Hauptbühnen-Fläche (`updateViewportMetrics`, entkoppelt per 16-ms-Debounce gegen QML-Binding-Loops). Öffnet sich z. B. rechts das Atelier, schaltet die Hauptbühne automatisch von `4×4` auf `3×4` um.
- **`OsDesktopGridPuzzle.cpp` (`applyPuzzleSlide`)**:
  Reine **15er-Schiebepuzzle-Physik** (niemals Überlappung, niemals Fenster-Drehung!):
  1. Gezogenes Fenster beansprucht seine Zielzellen (`pointerCol`, `pointerRow`).
  2. Belegte Nachbarfenster rutschen im Domino-Takt in Schiebrichtung weiter oder tauschen auf den frei gewordenen alten Platz (**Swap**).
  3. Ist das variable Raster eng belegt, passen größere Nachbarfenster ihre Spannweite elastisch an (`2×2 -> 1×2 -> 1×1`), bevor jemals ein Fenster an die Wand gefaltet wird.
- **`OsFensterZonenPhysik.cpp`**:
  3-Stufen-Zonenphysik für Rand-Anschlag (Linke/Rechte Seitenleiste, Vollbühne oben, 4 Faltwände innen, KI-Chat-Übergabe unter striktem Schutz von `🔒 kiLocked`).

---

## 3. Duales Natives Anker-System: Wanderlicht-Rotation & Magnet-Maus (`src/os/`)

**Wichtiges Begriffs-Gesetz:**
**„Rotation“** bezeichnet im Matrixel-OS ausschließlich die **Durchlauf-Runde des Wanderlichts** (welche Ankerpunkte in welcher Reihenfolge abgewandert werden) — niemals eine geometrische Drehung von Fenstern!

### Drei zusammenarbeitende Schichten im selben C++20-Anker-Register:
1. **Nativ im Objekt (`MxAnchorSocket` / `MxLauflichtMagnet`)**:
   Jedes Matrixel-Fenster und jedes Bauteil, das die KI für einen Patienten baut, besitzt geborene C++20-Anker im Qt-SceneGraph (`entry` an der Pille bzw. bei gefaltetem Fenster automatisch am Wandstreifen = *Anchor Handoff*, `primary` für die Hauptaktion, `items[0..N]` für Inhalte, `chrome` für Fenstersteuerung mit Gefahren-Flag, `escape` für Rücksprung). Weicht ein Fenster im variablen 15er-Puzzle aus, wandern seine Anker in **0 ms** live mit.
2. **Logisch in der Rotation (`MxRotationTour` / `MxStageZoneNavigator`)**:
   Speichert **niemals starre Pixel**, sondern geordnete Listen stabiler Anker-IDs:
   - *Hierarchische Standard-Rotation (Blau -> Grün)*: Erst Bühnen-Grobbereich wählen, dann 1D-Lauflicht durch die Objekt-Anker dieser Zone.
   - *Persönliche Express-Rotationen* (z. B. *„Hansi morgen“*, per KI oder Malstift-Pfad aufgenommen): Durchlaufen exakt die ausgewählten Objekt-Anker über Fenstergrenzen hinweg — unabhängig davon, wo die Fenster gerade im variablen Grid liegen.
3. **Magnet-Maus & Glasspanel-Brücke (`MxPersonalOsAdapter`)**:
   Dasselbe Anker-Netz speist gleichzeitig die **Magnet-Maus** bei Tremor/Spastik (Anziehungs-Mulde mit Ausbruchs-Hysterese auf normalen Ankern, aktiver Fehlklick-Schutz auf `danger`-Ankern wie `✕ Schließen`) und ergänzt über das Glasspanel virtuelle Anker für externe Wayland-Fremdprogramme (LibreOffice, Browser).
