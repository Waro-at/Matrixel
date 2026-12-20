# 🏔️🐧 MATRIXEL-OS: KOMPLETTE C++20 / QT 6 MASTER-BLAUPAUSE (VOLLAUSBAU 1:1)

**Stand:** 19.12.2026 · **Referenz-Basis:** Matrixel v2.23.1 (484 TS-Module) → Native C++20/Qt6 (`native/`, aktuell v2.26.0 Grundgerüst mit 48 Dateien)  
**Zielplattformen:** Linux x86_64 (Walters Workstation mit AMD Radeon RX 9070 XT 16 GB VRAM, Romanas PC) & Linux ARM64 (`aarch64`, 1-TB Samsung 970 EVO am Raspberry Pi 4, 8 GB RAM, Debian 13 Trixie).

---

## 1. Eiserne Uhrmacher-Gesetze & Architektur-Vertrag (0 % Raten!)

1. **0-%-Browser-Freiheit:** Kein Electron, kein Chromium, kein Node.js-Zwang im Endausbau. Reine **C++20-Engine** + **Qt 6 Quick / QML auf Vulkan SceneGraph** + eingebauter **`QtWaylandCompositor` (`wayland-matrixel-0`)**.
2. **Strikte Dateigrößen-Disziplin (< 600 Zeilen):** Jede `.hpp`-, `.cpp`- und `.qml`-Datei bleibt **unter 600 Zeilen** (Ziel: 200–450 Zeilen). Niemals Monolithen bauen – immer kleine, klar abgegrenzte OOP-Klassen und wiederverwendbare QML-Bauteile anlegen.
3. **Eisernes 0-Konstanten-Gesetz (Code = reine Mechanik!):**
   - **0 hartcodierte Modell-IDs:** Weder im Chat, noch im Orchester, noch im Bild-Atelier dürfen feste Modell-Strings einbetoniert sein. Alle Modelle stammen aus Nutzer-Einstellungen / Live-Katalog (`MxNativeModelCatalog`). Wird ein Modell gelöscht, verschwindet es **kaskadierend überall** (Menü, Standard-KI, aktiver Chat, Modell-Defaults, Atelier, Orchester) – niemals heimlich per Fallback wiederbeleben! Cloud-Anbieter ohne hinterlegten API-Key sowie `:batch`-Endpunkte sind unsichtbar (**0 Geister-Modelle**).
   - **0 hartcodierte System-Prompts / Schwellenwerte:** Alle Rollen-Prompts, Temperaturen und Budgets liegen in `~/.local/share/matrixel/system/ki-stimmbuch.json` (Fallback-Seed: `config/ki-stimmbuch.default.json`) mit automatischem `mtime`-Hot-Reload.
   - **0 hartcodierte Farben / Radien in QML:** Kein rohes `color: "#1e293b"` oder `radius: 8` in Fach-Views! Jedes QML-Bauteil bezieht seine Optik ausschließlich aus `MxDesignEngine` + den zentralen QML-Basis-Komponenten (`MxCard`, `MxButton`, `MxInput`, `MxMenu`, `MxTooltip`, `MxSelect`).
   - **0 hartcodierte UI-Texte:** Zweisprachige Schlüssel (`DE` / `EN`, erweiterbar über JSON-Locales).
4. **Trockendock- & Prozess-Pflicht:**
   - Jeder C++-Build läuft zuerst im Trockendock `/tmp/mx-cpp-build` via `cmake -G Ninja` (`-Wall -Wextra -Werror=return-type`).
   - Laufende Binaries niemals mit `cp` überschreiben (`ETXTBSY`-Gefahr), sondern atomar via `install -m 755` installieren.
   - Prozess-Beendigung ausschließlich gezielt über `killall -q <exakter-binary-name>` (niemals unscharfe Prozessmuster-Kills verwenden!).
   - Jede Konfigurations- und Statusdatei wird **atomar** geschrieben: `.tmp` schreiben → `::fsync(fd)` → `.bak` rotieren → `std::filesystem::rename()`.

---

## 2. Bestands-Inventar von `/home/matrixel/Matrixel/native/` (Startpunkt)

Bevor neue Klassen angelegt werden, immer diese bereits existierenden Dateien in `native/` prüfen und sauber modular erweitern bzw. aufteilen:

### Vorhandene C++20-Module (`native/src/`)
- `main.cpp` – Vulkan-Initialisierung, Singleton-/Context-Registrierung, Wayland-Keymap-Setup.
- `core/MxUmschichtungsController.{hpp,cpp}` – Spalten-Steuerung & Rechte-Spalte-Umschichtung.
- `ui/MxDesignEngine.{hpp,cpp}` – Aktuell nur 10 flache Farben → **muss auf den vollen 12-Welten-Light/Dark-Vertrag (Abschnitt 3) ausgebaut werden!**
- `vault/MxSqliteVault.{hpp,cpp}` – Lokaler SQLite3-WAL-Tresor (`0600`) für Konversationen, Nachrichten & Ordner.
- `ai/MxChatModels.{hpp,cpp}` – Qt-ListModels für Konversationen & Nachrichten.
- `ai/MxNativeModelCatalog.{hpp,cpp}` – Modell-Erkennung (Ollama `/api/tags` + `/api/show`, OpenRouter, Gemini, OpenAI, Anthropic, Mistral) ohne Geister-Modelle.
- `ai/MxStreamProviders.{hpp,cpp}` – Nativer SSE-Streaming-Parser (`QNetworkAccessManager`).
- `ai/MxNativeAiEngine.{hpp,cpp}` – Chat-Steuerung, Multimodal-Anhänge (`📎` + `📸` WebP-Vision), Tool-Dispatch.
- `orchester/MxOrchesterAndZoellner.{hpp,cpp}` – 0-ms lokaler Datenschutz-Zöllner (Luhn/IBAN/API-Keys) + lokale Ollama-Musiker-Delegation.
- `files/MxFileManager.{hpp,cpp}` – Dual-Pane (`F3`) Dateimanager, FreeDesktop-Trash, KI-Schloss-Prüfung.
- `terminal/MxPtyTerminal.{hpp,cpp}` – Echtes Linux-Kernel-PTY (`::forkpty`, `QSocketNotifier`, `TIOCSWINSZ`).
- `cockpit/MxSystemCockpit.{hpp,cpp}` – `/proc`-Telemetrie, AMD RX 9070 XT (`sysfs` VRAM/Temp/Watt), `QtDBus` (NetworkManager/UPower), `wpctl` Audio, Wake-on-LAN.
- `compositor/MxWaylandAppLauncher.{hpp,cpp}` – Startet und bettet native Linux-Wayland-Clients auf `wayland-matrixel-0` in die rechte Spalte ein.
- `sketch/MxSketchStudio.{hpp,cpp}` – Basis-Skizzen-Speicher & WebP-Export.
- `sync/MxNotesAndSyncEngine.{hpp,cpp}` – Basis Notiz-/To-Do-Speicher & 1-TB-Pi-Sync.
- `os/MxDisplayAndPolkit.{hpp,cpp}` – Multimonitor-Erkennung & Polkit-Helfer.
- `os/MxVoiceAndTigerente.{hpp,cpp}` – Lokales STT/TTS (`whisper` / `piper` / `spd-say`) & Basis-Tigerenten-Konfiguration.

### Vorhandene QML-Views (`native/qml/`)
`MainStage.qml`, `NativeVaultSidebar.qml`, `NativeChatWorkspace.qml`, `MxModelSelectorOverlay.qml`, `OsCommandPalette.qml`, `OrchesterOverlay.qml`, `FileManagerView.qml`, `FileManagerPane.qml`, `MxNativeFileDialogOverlay.qml`, `PtyTerminalView.qml`, `SystemCockpitView.qml`, `RightWaylandColumn.qml`, `SketchStudioView.qml`, `NotesAndSyncView.qml`, `TigerentenOverlay.qml`.

---

## 3. Das 12-Welten-Design-System & QML-Shader-Spezifikation (100 % GUI-Treue!)

Matrixel hat **12 eigenständige Design-Welten**, jede mit **Hell- (`light`) UND Dunkel-Modus (`dark`)**, sowie Import eigener User-Designs aus `designs.json`. Flache Rechtecke reichen nicht: Jedes Design hat eigene **Radien, Rahmenstärken, Typografie und 3D-Kanten/Bevels/Blur**!

### 3.1 Exakte Referenz-Tabelle aller 12 Design-Pakete (aus `src/designs/packs/*.design.css`)

| Design-ID | Charakter & Spezialeffekt in QML | Font (`fontSans`) | Card / Btn Radius | Border | Light (`bg` / `cardBg` / `accent`) | Dark (`bg` / `cardBg` / `accent`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`studio`** | Klares Atelier, sanfte Schatten, feine Kontur | `Inter, system-ui` | `14px` / `12px` | `1px` | `#f8fafc` / `rgba(255,255,255,0.88)` / `#2563eb` | `#0f172a` / `rgba(30,41,59,0.78)` / `#38bdf8` |
| **`minimal`** | Rahmenlose Architektur (`borderWidth: 0`), Ton-in-Ton | `Inter, system-ui` | `16px` / `999px` | `0px` | `#ffffff` / `4.5% accent mix` / `#0f172a` | `#090d16` / `rgba(255,255,255,0.035)` / `#e2e8f0` |
| **`glass`** | **Echtes Milchglas (`MultiEffect` Blur 16–24px)** + Lichtkante | `Inter, system-ui` | `20px` / `999px` | `1px` | `#eef2ff` / `rgba(255,255,255,0.62)` / `#4f46e5` | `#070b14` / `rgba(255,255,255,0.065)` / `#60a5fa` |
| **`sculpted`** | **Soft-3D-Neumorphismus** (Top-Highlight + weicher Tiefenschatten) | `Inter, system-ui` | `16px` / `14px` | `1px` | `#eef2f6` / `#ffffff` / `#3b82f6` | `#111827` / `#1e293b` / `#60a5fa` |
| **`paper`** | **Warmes Büttenpapier & Buchdruck-Serifen**, Tinten-Kontur | `Georgia, Cambria` | `4px` / `4px` | `1px` | `#fbf8f1` / `#fdfbf7` / `#1b365d` | `#191714` / `#28241f` / `#e6d3b3` |
| **`lego`** | **Klemmbaustein-3D-Stufe unten (`3px` harter Unterkantenschatten)** + Top-Glanz | `Nunito, Rubik` | `6px` / `5px` | `2px` | `#eef1f5` / `#ffffff` / `#0055bf` | `#181c24` / `#28303e` / `#2573d9` |
| **`shadow`** | Dramatische Bühnentiefe, tiefer Drop-Shadow + feiner Rim-Glow | `Inter, system-ui` | `16px` / `14px` | `1px` | `#f1f5f9` / `#ffffff` / `#7c3aed` | `#09090b` / `#18181b` / `#a78bfa` |
| **`steampunk`** | **Vertikaler Pergament-/Leder-Gradient + 2px Messingkante (`#a87431`)** | `Palatino, Georgia` | `6px` / `6px` | `2px` | `#f2e5cb` / `#faf1de→#e7d4b0` / `#9a5b13` | `#1b130d` / `#352417→#24180f` / `#d49b42` |
| **`winxp`** | **Luna-Verlauf** (Karten `#fff→#f0ede0`, blaue XP-Kopfzeile, Stahlrahmen `#7f9db9`) | `Tahoma, Segoe UI` | `6px` / `4px` | `1px` | `#f3f1e6` / `#ffffff→#f0ede0` / `#0054e3` | `#161b24` / `#2b374b→#1e2736` / `#2b7de9` |
| **`retro95`** | **0px Radius + echte 2px-Meißelkante** (`top/left #ffffff`, `bottom/right #404040`, Input invertiert!), Marine-Auswahl `#000080`, gelber Tooltip `#ffffe1` | `Tahoma, MS Sans` | `0px` / `0px` | `2px` | `#d4d0c8` / `#c0c0c0` / `#000080` | `#262626` / `#383838` / `#1084d0` |
| **`cosmos`** | **Romanas Sternennebel:** Runde Pillen (`22px`/`999px`), Cyan-Gold-Schimmerkante | `Plus Jakarta Sans` | `22px` / `999px` | `1px` | `#f3f6fc` / `rgba(255,255,255,0.78)` / `#0284c7` | `#070b19` / `rgba(15,24,50,0.66)` / `#2dd4bf` |
| **`matrix`** | **Walters Terminal-Obsidian:** Monospace-UI, scharfe Smaragd-Phosphor-Linien | `JetBrains Mono` | `6px` / `4px` | `1px` | `#edf5f0` / `rgba(248,253,250,0.90)` / `#047857` | `#030805` / `rgba(5,16,10,0.82)` / `#00e65c` |

### 3.2 Pflicht-QML-Einmal-Komponenten (`native/qml/components/`)
Erstelle einen Ordner `native/qml/components/` mit den **8 semantischen Wortarten** (analog `uiGrammar.css` + `menuGrammar.css`), die jedes Spezial-Rendering (Retro95-Bevel, Lego-3px-Sockel, Glass-Blur, Steampunk-/XP-Gradient) intern kapseln:
1. **`MxCard.qml`** – Rendert `cardBg` (inkl. optionalem `cardBgBottom` für Gradienten), `radiusCard`, `borderWidth`, `cardBorder`, optionalem `MultiEffect`-Blur (`glass`/`cosmos`), `bevelTopLeftColor` + `bevelBottomRightColor` (`retro95`), und hartem `bottomLedgeHeight: 3` (`lego`). Unterstützt außerdem **`tintRole`** (`"none"`, `"rose"`, `"amber"`, `"emerald"`, `"sky"`, `"violet"`, `"studio"`):
   - Bei `"studio"` (**Studio-Insel-Schutzgesetz!**) werden Hintergrund & Textfarben fest auf helle Studio-Lesbarkeit gepinnt (für Zeichenblätter im Skizzenatelier, damit Dark-Mode niemals Weiß-auf-Weiß erzeugt).
   - Bei Notiz-Tints werden `24 %` der Akzentfarbe adaptiv in `cardBg` eingemischt.
2. **`MxButton.qml`** – Varianten `"soft"`, `"primary"`, `"danger"`, `"ghost"`, `"icon"`. Garantiert lesbaren `btnPrimaryFg` auf `btnPrimaryBg` (besonders wichtig in `lego`, `retro95`, `matrix`), Hover-/Press-Versatz (z. B. `y + 1` bei `lego`/`retro95`).
3. **`MxInput.qml` & `MxTextArea.qml`** – Nutzt `inputBg`, `inputFg`, `inputBorder`, `selectionBg`, `selectionFg` (inkl. invertierter 3D-Vertiefung in `retro95`).
4. **`MxSelect.qml`** – Aufklappbares Auswahlfeld im aktiven Design (bleibt bei Screenshots offen, **0 native OS-ComboBoxen!**).
5. **`MxKontextMenu.qml`** – Universelles Rechtsklick-Popup (`menuBg`, `menuBorder`, `menuRadius`, `menuShadow`) für Dateien, Ordner, Schreibtisch, Chat-Nachrichten (**0 weiße GTK-Menüs!**).
6. **`MxGlobalTooltip.qml`** – Zentrales Einzel-Tooltip-Overlay (`tooltipBg`, `tooltipFg`, `tooltipBorder`, `tooltipRadius` – z. B. `#ffffe1` mit `0px` Radius in `retro95`).
7. **`MxCodeBlock.qml`** – Rendert `codeBg`, `codeFg`, `codeHeaderBg`, `codeBorder`, `fontMono`, Copy-Knopf + **1-Klick-Ausführen in der PTY-/Pi-SSH-Terminalbrücke** (wenn `🔓` offen) + Ausgabe-Rückgabe in den Chat.
8. **`SprachEingabeKnopf.qml`** – Einheitlicher Mikrofon-Button mit Puls-Ring für lokales STT überall im OS.

---

## 4. Spalten-Bühne, 2D-Schreibtisch-Raster & Multi-Instanz-Docks

1. **Strikte Entkopplung der linken Chat-Sidebar (`NativeVaultSidebar.qml`):**
   - Zeigt **nur** Chat-Ordner (inkl. `🌿 Skizzen-Gespräche`), Konversationen, Archiv und aufklappbare Volltext-Suchtreffer (`SeitenleisteSuchtreffer` mit Direkt-Sprung zur Nachricht).
   - Der Dateimanager ist eine eigenständige **Multi-Instanz-Dock-App** (keine `[Chats | Dateien]`-Umschaltpille in der linken Sidebar!).
2. **`OsDesktopGridEngine.{hpp,cpp}` + `OsDesktopGridHost.qml` (Überlappungsfreies 2D-Raster):**
   - Schreibtisch-Hintergrund zeigt **100 % echte Linux-Dateien & Ordner** aus `~/Matrixel-Heimat/users/<id>/` (`QFileSystemWatcher` / `inotify` – Rechtsklick → *Neuer Ordner*, *Neue Notiz.md*, *Umbenennen*, *KI-Schloss*, *In Papierkorb*).
   - Geöffnete Schreibtisch-Kapseln (`OsDockSnapFrame.qml`) liegen auf einem **2D-Kachel-Gitter (`cols × rows`)**:
     - Ziehen an der Kopfleiste zeigt eine **gestrichelter Design-Zielvorschau**.
     - **4 Kanten-Pillen** (oben/unten/links/rechts): Ziehen skaliert live; Linksklick = `+1 Zelle`, Rechtsklick = `-1 Zelle`.
     - **`resolveCollisions()`:** Verdrängt oder faltet Nachbarkacheln mathematisch sauber ohne 1px Überlappung.
   - **`OsDockSnapFrame.qml`-Kopfleiste:** Icon + Name, **`➕ Neue Instanz`** (`erzeugeNeueInstanz()`, z. B. 2× Dateimanager, 3× Notepad, 2× Terminal parallel), Andock-Anker (`Links andocken`, `Rechts andocken`, `Oben/Unten halbieren`, `Auf Schreibtisch legen`, `In Statusleiste falten`), `?` Kontext-Hilfe, `✕` Schließen.
3. **`ChatRoller` auf Vollbühnen:** Wenn Bild-Atelier oder Skizzenatelier aktiv ist, lässt sich der KI-Chat als andockbare Milchglas-/Design-Schublade einblenden, ohne die Bühne zu verlassen.

---

## 5. KI-Chat-Tiefenmechanik, 3-Ebenen-Gedächtnis, Bibliothekar & Konferenz

### 5.1 Chat-Bühne & Navigation (`NativeChatWorkspace.qml` + C++-Lotsen)
- **Windowing & `MxChatScrollLotse`:** Rendert bei 2.500+ Nachrichten nur das aktive Sichtfenster (Auto-Shrink auf 80 Nachrichten am unteren Ende). Beim Senden reserviert eine Turn-Stage den Platz, scrollt exakt an die Oberkante der neuen Antwort (`16px` Offset) und verhindert jedes Rückspringen beim Tippen.
- **`ChatPerlenZeitleiste.qml` + `MxPerlenIndexCache`:** Vertikale Perlen-Leiste am rechten Rand des Chats. O(1)-Cache pro `(messageId, textLength)` extrahiert Überschriften & Rollen, zeigt beim Überfahren eine Design-Vorschaukarte und springt per Klick exakt zur Nachricht.
- **`MxChatAbspaltungsEngine` (`split_chat`):** Spaltet ab jeder Nachricht (oder von Nachricht X bis Y) einen sauberen neuen Chat **ohne Alt-Gedächtnis-Rucksack** ab – sowohl per Rechtsklick/Perlenleiste als auch per KI-Tag `<os_action>{"type":"split_chat",...}</os_action>`.
- **`ComposerKiRucksackPill.qml`:** Zeigt über dem Eingabefeld alle angehängten Dateien, Screenshots (`.webp`) und Skizzen als entfernbare Pillen; blockiert jede Datei mit `.matrixel-ai-lock` oder aus `Privat/` hart auf C++-Ebene!
- **`MxModelCapabilityHydrator`:** Fragt echte Modell-Fähigkeiten live ab (Ollama `/api/show`, OpenRouter/Gemini/OpenAI/Anthropic Metadaten, 24h-Cache) und blendet Thinking-Stufenregler, Temperatur-Regler und Vision-Buttons passgenau ein/aus.
- **KI-Konferenz-Modus (`MxConferenceEngine` + `ConferenceView.qml`):** 2 bis N ausgewählte KIs (Lokal + Cloud gemischt) diskutieren in einstellbaren Runden mit editierbaren Rollen-Karten; jede Antwort trägt ihr echtes Präfix `[KI Anbieter • Modell]:`, und der System-Prompt schützt strikt vor Identitäts-Verwechslung.

### 5.2 Die 3 Gedächtnis-Ebenen, Haus-Bibliothekar & Werkzeug-Aufrufe (Tool-Calling)
Die C++-KI-Engine unterstützt natives **Tool-Calling** über alle Provider (Gemini `functionDeclarations`, OpenRouter/OpenAI/Ollama `tools`-JSON) für diese 5 Kern-Werkzeuge:
1. **`lookup_knowledge(query, scope, limit)` (`MxHausBibliothekarEngine`):**
   - Durchsucht *On-Demand* Volltexte in `memory_db` (`ueber-gedaechtnis-db.json`), `todos`, `notes`, `readmes`, `files` (Heimat), `sketches` (Gedankenbücher) und `chats` (SQLite-FTS5/LIKE).
   - Im regulären System-Prompt stehen nur **1-Zeilen-Token-Spar-Indizes** (spart >96 % Prompt-Tokens!).
   - **Eiserner `🔒`-Filter:** Alles mit KI-Schloss (Listen, Dateien, `Privat/`) wird vor der Rückgabe physisch ausgefiltert.
   - Eigene **`HausBibliothekarDockApp.qml`** zur visuellen Suche über das gesamte persönliche Wissen.
2. **`recall_chat_history(fromMsgIndex, toMsgIndex, lastCount, query, filename)`:**
   - Lädt bei langen Gesprächen unkomprimierte Original-Nachrichtenblöcke aus `MxSqliteVault` nach, während ältere Abschnitte über den lokalen Gedächtnis-Musiker in kompakte **Zwei-Ebenen-Gedächtnisblöcke** + Beziehungs-Profil verdichtet werden.
3. **`delegate_to_musician(role, scoreSheet, inputText)` (`MxOrchesterEngine`):**
   - Delegiert Teilaufgaben per Mini-Notenblatt an die 5 lokalen 0-€-Ollama-Musiker (`hausgeist`, `gedaechtnis`, `baumeister`, `zoellner`, `bibliothekar`) gemäß `~/.local/share/matrixel/system/ki-stimmbuch.json` und zeigt im Chat eine Live-Musiker-Timeline.
4. **`create_document(title, filename, content, format)` (`MxDocumentCreator`):**
   - Erzeugt nur auf ausdrücklichen Nutzerwunsch herunterladbare Datei-Karten direkt im Chat: **PDF** (via `QPdfWriter` / `QTextDocument` farbig aufbereitet für Romanas **Canon PIXMA G4511** DIN-A4-Druck!), **CSV** (mit neutralem `<Table>`-Icon im aktiven Design), **MD**, **TXT**, **JSON**, **HTML**.
5. **`run_terminal(command, cwd, reason)`:**
   - Nur aktiv bei geöffnetem `🔓` Terminal-Schloss; führt Shell-Befehle lokal oder per SSH auf dem 1-TB-Pi aus (inkl. Selbstschutz gegen Prozess-Abbrüche und destruktive Befehle).

### 5.3 Reaktive Aktions-Tags am Antwortende
- `<board_action>{...}</board_action>` → `add_todo`, `update_todo`, `delete_todo`, `move_todo`, `add_note`, `delete_note` auf freigegebenen Listen: Setzt neue Einträge auf **Platz 1** mit KI-Badge und blendet unten im Chat eine **grüne Quittungs-Pille mit 1-Klick-„Rückgängig“ (Undo)** ein!
- `<memory_db_action>{"type":"upsert_card",...}</memory_db_action>` → Aktualisiert ungesperrte Karten in `~/Matrixel-Tresor/ueber-gedaechtnis-db.json`.
- `<os_action>{"type":"split_chat",...}</os_action>` → Spaltet den gewünschten Chat-Bereich ab.

---

## 6. Die beiden großen Kreativ-Bühnen im Detail

### 6.1 🎨 Bild-Atelier & 99-Versionen-Leuchttisch (`MxEaselEngine` + `EaselStudioView.qml`)
Ein vollwertiges KI-Kunststudio (bekannt von Romanas *Kosmos-Harmonie*-Meisterwerken):
- **Zwei Motoren-Welten (`EaselCloudModelPicker.qml` – klappt bei Screenshots nicht zu!):**
  1. **☁️ Cloud-Bild-KIs (Live-Abruf mit Suche & Refresh, 0 feste Presets unter „⭐ Meine Vorauswahl“):**
     - **OpenRouter:** Intelligente Modalities-Steuerung! Reine Bildgeneratoren (`flux`, `seedream`, `ideogram`, `recraft`, `riverflow`, `stable-diffusion`, `imagen`) senden `modalities: ["image"]`, multimodale Modelle (`gemini`, `gpt-`, `omni`) senden `["image", "text"]` + `image_config.aspect_ratio`. Bei HTTP `400`/`404` automatischer **Fallback-Retry** mit der jeweils anderen Variante!
     - **Google Gemini Direkt:** `gemini-*-image` nutzt `:generateContent` mit Pflichtfeld `responseModalities: ["TEXT", "IMAGE"]`; `imagen-*` nutzt den `:predict`-Endpunkt (`instances` + `parameters.aspectRatio`).
     - **OpenAI:** `gpt-image-*` / `dall-e-*`.
  2. **🏠 Lokale Heim-GPU:** Bindet lokale Bild-Server (ComfyUI / Forge / `sd.cpp` auf Walters **AMD Radeon RX 9070 XT** oder Romanas PC per LAN-IP) für 0-€-Generierung ein.
- **Atelier-Werkzeuge:**
  - *„Am sichtbaren Bild weiterarbeiten“* (Img2Img / Dialog-Bearbeitung) + integriertes Inpainting-Skizzenpad (`EaselSketchPad`).
  - **Figuren-Tresor & Referenz-Filmstreifen** (konsistente Charaktere über Bildserien hinweg).
  - **99-Versionen-Leuchttisch (`EaselLightboxGrid.qml`):** Zoombarer Vergleichs-Leuchttisch aller Varianten eines Werks.
  - **Rezept-Tresor im Bild (`MxPngRecipeMetadata`):** Schreibt Prompt, Modell, Seed und Parameter verlustfrei in PNG-`tEXt`/`iTXt`- bzw. WebP-EXIF-Chunks, sodass jedes gespeicherte Bild in `~/Matrixel-Heimat/Atelier/` sein Entstehungsrezept in sich trägt!
  - Serien-Lauf, Storyboard-Video-Export (`ffmpeg`) & `RomanasAtelierPlakette`.

### 6.2 ✏️ Skizzenatelier (`MxSketchStudio` Vollausbau + `SketchStudioView.qml`)
- **4 Erlebnis-Modi (`SkizzenModusProfile`):** `kritzeln` (Alltag), `philosoph` (mit *Philosophie-Spiegel-Dienst* für ruhige Gedankenfragen), `technik` (Raster, Formen, Bemaßung), `kind` (große bunte Werkzeuge).
- **Studio-Insel-Schutz:** Das Zeichenblatt wahrt immer klaren Papier-/Stift-Kontrast, während Rahmen und Leisten dem aktiven OS-Design folgen.
- **Mappen-Album (`MappenAlbumFenster.qml`) & `📖 Gedanken`-Buch (`GedankenBuchLeiste.qml`):** Jede Skizzenmappe hat mehrere Blätter + begleitendes Gedankenbuch (für `lookup_knowledge` durchsuchbar, sofern nicht `🔒` gesperrt).
- **`SkizzenUebergabePuffer` & `SkizzenRollerBruecke`:** Garantierter Auto-Save beim Schließen/Blattwechsel (0 Datenverlust!), Export inkl. aktuellem Zoom-/Pan-Ausschnitt als `.webp`, und 1-Klick-Verknüpfung mit einem eigenen Gespräch im Ordner `🌿 Skizzen-Gespräche`.

---

## 7. Alle Alltags-, Büro- & Linux-System-Apps (Vollständige Dock-Suite)

1. **📁 `MxFileManager` (Vollausbau):**
   - Multi-Instanz (`➕`), `F3` Split-View, **`Leertaste` QuickLook-Overlay** (`◀/▶` für Bilder, PDF via `QtPdf`, Markdown, Code, Audio/Video via `QtMultimedia`), `Strg+C/X/V`, 3 Ansichten (Liste, Kacheln, Kompakt).
   - Orte: `👤 Heimat`, `🏠 Gemeinsam`, `🔒 Privat`, `📥 ~/Downloads`-Brücke, `🔌 USB-Medien` (`UDisks2` Mount/Eject), `🌐 Netzwerk` (`SFTP`/`SSHFS`/1-TB-Pi).
   - Rechtsklick (`MxKontextMenu`): Zahlenfreie Rechte (`✏️ Bearbeitbar` / `🛡️ Geschützt` / `⚡ Programm`), KI-Schutz (`🔓 Offen` / `👁️ Lesen` / `🔒 KI-Schloss`), Zip/Tar.gz packen & entpacken, **CUPS-Druckdialog** (Canon G4511) & **SANE-Scanner**.
2. **📋 `NotesTodoBoard` (Paket D+E komplett):**
   - Listen mit Emoji + `🔒 KI-Schloss` pro Liste, `💡 Ideen` & Tags, 1-Klick `Notiz ↔ Aufgabe`, im schmalen Seiten-Dock automatischer Umschalter **`[Aufgaben | Notizen]`**, Platz-1-Sortierung + grüne Undo-Pille im Chat.
3. **🗑️ `MxUniversalTrashEngine` + `PapierkorbDockApp.qml`:**
   - Vereint den echten Linux-Datei-Papierkorb (`~/.local/share/Trash`) **und** den **Objekt-Papierkorb** für gelöschte To-Dos, ganze Listen, Notizen, Kalendertermine, Skizzen und Chats (30 Tage Aufbewahrung, 1-Klick-Wiederherstellung ohne Popup-Schikane).
4. **📅 `KalenderDockApp.qml`:**
   - Monats-/Wochen-/Tagesansicht mit `🏠 Gemeinsam`-Terminen, `👤 Eigenen` Terminen, österreichischen (`AT`) Feiertagen und fälligen To-Dos.
5. **📝 `NotepadDockApp.qml`:**
   - Multi-Instanz-Editor für Text/Code/Markdown (Editor | Split | Live-Vorschau, Suchen & Ersetzen, Zeilennummern, `Strg+S`, „An KI senden“).
6. **🌐 `BrowserAndWaylandHost`:**
   - Bettet native Linux-Wayland-Apps (Firefox/Brave, LibreOffice, GIMP, Inkscape) rahmenlos auf `wayland-matrixel-0` mit `at`/`de`-Tastaturbelegung ein + **GPU-Textur-`🔒`-KI-Schloss** (macht gesperrte App-Spalten auf KI-Screenshots schwarz/unsichtbar!) + integrierter werbefreier Klar-Leser.
7. **🔊🎬 `MediaPlayerDockApp.qml` & `FotoGalerieDockApp.qml`:**
   - Nativer `QtMultimedia`-Player (Audio/Video + 4-GB-LRU-Cache in `~/.cache/matrixel/`) sowie Foto-Galerie (Raster, Polaroid, Diashow).
8. **⏰🧮 `WeckerKlangDockApp.qml` & `TaschenrechnerDockApp.qml`:**
   - Hintergrund-Wecker/Timer mit Natur- & Instrumentenklängen (*Tiroler Harfe*, *Klangschale*) + Rechner mit persistentem Rechenstreifen & MwSt-Tasten.
9. **⚙️🛡️ Linux-System-Werkzeuge & `OsCommandBus` (`Strg+K` + 0-€-Sprachbefehle):**
   - `OsCommandBus` mit **3-Stufen-Sicherheitsampel** (🟢 Harmlos sofort, 🟡 Rückfrage, 🔴 Systemkritisch gesperrt).
   - `SystemCockpitPopup` (oben rechts `🔊 %` als freies Overlay): PipeWire-Ausgabe + Stereo-Test + Live-Mikro-Pegel, `nmcli` WLAN, `BlueZ` Bluetooth, Xbox-/Adaptive-Gamepad, Bildschirmlupe (`Alt+L`), Bildschirmtastatur, Multimonitor.
   - `TaskManagerDockApp` (Prozesse, CPU, RAM, RX 9070 XT Telemetrie), `LaufwerkeTreiberDockApp` (Partitionen, sicherer USB-Formatierer, Kernel-Module), `RechteVerwaltungDockApp` (Benutzerrollen + **RAM-Sudo-Broker mit 0 Bytes Passwort auf Festplatte**), `LinuxUmzugsAssistent` (1-Klick Backup-/Umzugspaket) & `GlasSnakeOverlay` (2-Spieler).

---

## 8. 🐯🦆 Barrierefreie Tigerenten-Edition, Multi-User & 1-TB-Pi-Sync

1. **Tigerenten-Edition (100 % lokal offline = DSGVO-Art.-9-sicher):**
   - **Mitwachsendes Profil:** Kinder starten im geschützten Kinder-Design + Tigerenten-Hilfe und wechseln später ohne Datenverlust in den Normal-Modus. In den Einstellungen steht *Barrierefreiheit* ganz unten (`⚠️ Experimentell`), rückt aber im aktiven Modus *Barrierefrei* automatisch auf **Platz #1**!
   - **`TigerentenOverlay.qml` + `AT-SPI2`:** Magnetisches Einrasten auf Buttons/Kacheln, einstellbarer Dwell-Click-Ring (Verweilklick ohne Taste) & 1-Taster-Scanning (Leertaste / Xbox Adaptive Controller).
   - **3 Spezial-Apps:** `🐯 Meine Stimme` (**6 Sprachen:** `DE`, `TR`, `UK`, `HR`, `AR`, `EN` + paralleles Betreuer-Deutsch via `piper`), `🧚 Geschichten-Apo` (vorlesbare Offline-Märchentruhe inkl. Aro-Geschichten), `👁️🎵 Mein Augen-Lied` (lokale `V4L2`-Kamera erkennt Blick/Blinzeln als Musik- & Ruf-Auslöser, 0 Bytes ins Netz).
2. **Multi-User-System (`MxOsUserSessionEngine`) & 2-Schalter-Einstellungen:**
   - Echte Sitzungen (`admin`, `mitglied`, `kind`, `gast` mit automatischem Gast-Wipe beim Abmelden) und physisch getrennte Linux-Ordner (`Privat` `0700`, `users/<id>` `0700`, `Gemeinsam` `0770`).
   - Einstellungen mit **2 getrennten Schaltern** (*Einstellungs-Tiefe: Wohnzimmer vs. Cockpit* getrennt von *OS-Lebenswelt: Kinder / Wohnzimmer / Cockpit / Barrierefrei*) und **„Mein KI-Team & Orchester“ immer auf Platz #1**.
3. **1-TB-Raspberry-Pi E2EE-Heim-Sync (`MxHomeSyncEngine`):**
   - Feld 1 (Heim-LAN): `http://192.168.0.145:3000` · Feld 2 (Tailscale-Fallback): `http://100.122.208.56:3000` (WICHTIG: Am weißen A1-Router ZTE MC888B darf immer nur **1 LAN-Kabel** zum Switch stecken!).
   - Kompatibel zu `/rest/v1/conversations`, `/rest/v1/messages`, `/api/memory-db/sync` und Echtzeit-SSE `/api/home-sync/events` (AES-256-GCM E2EE, zusammengesetzter Schlüssel `owner_id::id`, Raum-Trennung `🏠 Gemeinsam` vs. `👤 Privat`) + Multi-PC Wake-on-LAN (`/api/wake-pc`: Walters PC `30:C5:99:CF:5F:DB`, Romanas PC `9C:6B:00:C1:4C:76`).

---

## 9. Empfohlener 9-Etappen-Bauplan für den C++-Chat (Schritt für Schritt bis 100 %)

Arbeite den Vollausbau in `native/` exakt in diesen **9 sauberen, kompilierbaren Etappen** ab (jede Etappe erst in `/tmp/mx-cpp-build` grün bauen!):

- **Etappe A – 12-Welten-`MxDesignEngine` (Light+Dark) & die 8 QML-Einmal-Bauteile:** `MxDesignEngine` auf alle 28+ Tokens + 12 Designs (`light`/`dark`) + `designs.json` heben; `MxCard` (inkl. Retro95-Bevel, Lego-Sockel, Glass-Blur, `studioTint`), `MxButton`, `MxInput`, `MxSelect`, `MxKontextMenu`, `MxGlobalTooltip`, `MxCodeBlock`, `SprachEingabeKnopf` bauen und bestehende QML-Views darauf umstellen.
- **Etappe B – 2D-Schreibtisch-Raster (`OsDesktopGridEngine`) & Multi-Instanz-`OsDockSnapFrame`:** Echte Heimat-Dateien als Schreibtisch-Kacheln, Kanten-Pillen-Resize, Kollisions-Ausweichen, `➕ Neue Instanz` und Entkopplung des Dateimanagers aus der linken Chat-Sidebar.
- **Etappe C – Chat-Meisterklasse, Gedächtnis, Bibliothekar & Konferenz:** `ChatPerlenZeitleiste` (O(1)), `ChatAbspaltungsEngine`, Zwei-Ebenen-Gedächtnis, `MxHausBibliothekarEngine` (`lookup_knowledge` + Dock-App), `ki-stimmbuch.json` Hot-Reload, `create_document` (PDF/CSV/MD) & `MxConferenceEngine`.
- **Etappe D – Kreativ-Bühne 1: Bild-Atelier & 99-Versionen-Leuchttisch (`Easel`):** Live-Bildmodell-Wähler (0 feste Presets!), OpenRouter/Gemini/Imagen-Bildmotor mit Auto-Retry, lokale RX-9070-XT-Anbindung, PNG-Rezept-Metadaten, Figuren-Tresor & Leuchttisch.
- **Etappe E – Kreativ-Bühne 2: Skizzenatelier Vollausbau:** 4 Modi (`kritzeln`, `philosoph`, `technik`, `kind`), Studio-Insel-Schutz, Mappen-Album, `📖 Gedanken`-Buch, `SkizzenUebergabePuffer` & `ChatRoller`-Verknüpfung.
- **Etappe F – To-Do-Board Paket D+E & Alles-Retter-Papierkorb:** Adaptive `[Aufgaben | Notizen]`-Reiter, `💡 Ideen`/Tags, Notiz↔Aufgabe, Platz-1 + grüne Chat-Undo-Pille sowie universeller Datei- & Objekt-Papierkorb (`MxUniversalTrashEngine`).
- **Etappe G – Dateimanager-Vollausbau & Büro-/Medien-Suite:** QuickLook (`Leertaste`), USB-Mount (`UDisks2`), SFTP/Pi-Mount, CUPS-Druck & SANE-Scan, `KalenderDockApp` (inkl. AT-Feiertage), `NotepadDockApp`, `MediaPlayer`, `FotoGalerie`, `WeckerKlang`, `Taschenrechner`.
- **Etappe H – Tigerenten-Vollausbau & System-Werkzeuge:** 6-Sprachen-`Meine Stimme`, `Geschichten-Apo`, `V4L2`-`Augen-Lied`, Xbox-Gamepad-Engine, `TaskManager`, `LaufwerkeTreiber`, `RechteVerwaltung` (RAM-Sudo-Broker) & `OsCommandBus`-Ampel.
- **Etappe I – 3-Räume-Multi-User, 2-Schalter-Settings, E2EE-Pi-SSE-Sync & Gold-Release:** Login/Rollen (`admin`/`mitglied`/`kind`/`gast`), 0-Konstanten-Kaskadenlöschung, E2EE-SSE-Sync zum 1-TB-Pi, 7-Tage-Snapshot-Airbag und Bau der finalen `.deb`-Pakete (`amd64` + `arm64` für den 1-TB-Pi).
