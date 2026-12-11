> 🚧 **Projekt-Status: Active Development / Public Beta (`v2.11.23-beta`)**
> **Hinweis:** Matrixel OS befindet sich aktuell im intensiven Architektur- und Feature-Ausbau (*Work in Progress*). Die öffentliche Live-Demo unter `matrixel.org` ist während dieser Umbauphase bewusst deaktiviert. Quellcode, lokale Installation und Werkbank-Module werden laufend aktualisiert.

## 🚀 Neu in `v2.11.23-beta` (Aktueller Ausbau-Stand)

* **🎨 Staffelei-Werkbank (`EaselPanel`):** Integriertes KI-Atelier hinter dem versenkbaren Chat-Rollo für Text-zu-Bild, Img2Img, Seed-Fixierung, 30 Stil-Rezepte, 3-Rollen-Referenz-Tresor (`Figur` / `Stil` / `Skizze` mit Vault-v2 SHA-256-Deduplizierung) und Magenta-Kontur-Inpainting.
* **✒️ Skizzenbrett (`WorkbenchWhiteboardStage`):** Vollflächiges Freihand-Zeichenbrett unter dem Chat-Rollo mit hintergrundschonendem Radierer (`destination-out`), 1:1 Pixel-Synchronisation (`ResizeObserver`), `Freies Blatt`-Tablet-Modus und 1-Klick-Übergabe als Bild-Anhang in den Chat.
* **📋 Organisches Notizen- & To-Do-Board (`NotesTodoBoardModal`):** Pastell-Journal hinter dem Chat-Rollo mit 2-Etagen-To-Dos, Pinwand-Kärtchen, beidseitiger KI-Schreib-Brücke (`✨ KI hat Zugriff` / `<board_action>`) sowie **🔔 Termin-Glocke** mit Datum/Uhrzeit, sanftem Harfen-Weckton, Android-Benachrichtigung, Schlummer-Funktion (`+15 Min.` / `+1 Std.`) und 1-Klick Android-Kalender-Export.
* **🛠️ Werkbank 2.0 (`wbOrchestrator` & `wbRepoGraph`):**
  * **4-Gang-Schaltzentrale (Etappe 3E):** `🤖 Auto` (Kaskade mit Auto-Fallback), `🏠 Lokal` (z. B. `qwen2.5-coder:14b` auf RX 9070 XT), `⚡ Turbo-Spar` und `🧠 Meister`.
  * **Chirurgen-Diät & Modularitäts-Wächter:** On-Demand-Abhängigkeitsgraph (`maxFiles=4`, 22-KB-Nachbar-Schranke, ~85 % Token-Reduktion) und automatische Trockendock-Prüfung (`npx tsc --noEmit`).
  * **Transparenz & Sicherheit (Etappen 3A & 3B):** Aufklappbare **Grün/Rot-Diff-Ansicht** pro Datei und **1-Klick-Rollback** (mit Sicherheitsabfrage) direkt auf der Werkbank-Karte.
* **⚡ Token-Spar-Werkzeuge im `ChatComposer`:**
  * **Etappe 1C:** Intelligenter **3-Stufen-Bild-Komprimierer** (`⚡ KI-Optimal 1600px`, `🪶 Spar 1024px`, `💎 Original` – bis zu 89 % weniger Base64-Ballast).
  * **Favorit A:** **Gedächtnis-Block-Regler (`Alle..0`)** direkt in der 10er-Perlenkette (`•••••○○○○○ 5▾`).
  * **0-Token-Handbuch-Schalter (`?`):** Das 11-Kapitel-Handbuch (63 Karten) verbraucht im Alltag 0 Tokens und wird nur bei Bedarf per `?`-Schalter (`[? ×]`-Pille) oder `@handbuch` zugeschaltet.

---

<div align="center">
  <img src="docs/screenshots/matrixel-logo.png" alt="Matrixel Logo" width="150" />
  <h1>🦉 Matrixel OS v2.10.1 • Workbench & World Edition 🦊</h1>
  <p><strong>Sovereign Multi-Provider AI Workspace · Two-Chamber Code Workbench (-98.3% Tokens) · Twin Long-Term Memory (-97.0% Tokens) · Mobile Home-GPU Client (1.5s VPN Failover & Wake-on-LAN) · E2EE Multi-Human Multi-AI Conference Room & P2P Donkey Tunnel</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Version-2.10.1%20Workbench--Edition-10b981?style=for-the-badge" alt="Version 2.10.1" />
    <img src="https://img.shields.io/badge/Platforms-Linux%20%7C%20Windows%20%7C%20Android%20%7C%20Web-0ea5e9?style=for-the-badge" alt="Platforms" />
    <img src="https://img.shields.io/badge/Token--Savings--97.0%25%20Chat%20%7C%20--98.3%25%20Code-f59e0b?style=for-the-badge" alt="Token Savings" />
    <img src="https://img.shields.io/badge/License-GNU%20AGPLv3-8b5cf6?style=for-the-badge" alt="License AGPLv3" />
  </p>
  <p>
    <a href="https://github.com/Waro-at/Matrixel/releases/latest/download/Matrixel-Linux-x86_64.AppImage"><img src="https://img.shields.io/badge/%F0%9F%90%A7%20Download%20Linux-.AppImage-FCC624?style=for-the-badge" alt="Download Linux AppImage" /></a>
    <a href="https://github.com/Waro-at/Matrixel/releases/latest/download/Matrixel-Windows-x64.exe"><img src="https://img.shields.io/badge/%F0%9F%AA%9F%20Download%20Windows-.exe%20Portable-0078D6?style=for-the-badge" alt="Download Windows EXE" /></a>
    <a href="https://github.com/Waro-at/Matrixel/releases/latest/download/Matrixel-Android.apk"><img src="https://img.shields.io/badge/%F0%9F%93%B1%20Download%20Android-.apk%20Mobile-3DDC84?style=for-the-badge" alt="Download Android APK" /></a>
  </p>
  <h3><a href="#english-version">🇬🇧 Full English Documentation</a> &nbsp;|&nbsp; <a href="#deutsche-version">🇩🇪 Vollständige Deutsche Dokumentation</a></h3>
</div>

---
<a id="english-version"></a>

# 🇬🇧 Full English Documentation

### 🆕 What's New in v2.10.1
- **🗄️ LocalVault v2 Streaming Engine (-99.5% Cold-Start RAM):** Complete architectural leap from monolithic state blobs to an indexed 3-pillar vault (`/v2/index`, per-chat records & SHA-256 deduplicated on-demand media streaming). Startup index footprint drops from **139.3 MB to 0.6 MB**, eliminating browser out-of-memory crashes even past **1,500+ messages and hundreds of high-res photos**.
- **🦉 Interactive `?` Spotlight Guide & Bilingual Offline Voice (`DE` + `EN`):** Every window, tab, and toolbar now features a contextual **`?` guide** with two modes — **Guided Spotlight Tour** (breathing emerald focus frames with live UI previews) and **1-Tap Field Info** — backed by **258 pre-built offline MP3 voice explanations** in German and English at **0.00 ¢ runtime API cost**, localized across all **13 UI languages**.
- **👑 Conference Room Governance, `🔒` Private Whisper Shield & `@Mention` Etiquette:** Crowned hosts can moderate guest AIs or remove participants directly from the breathing conference status bar. Switch your own AI live between **Public in Room**, **`@Name` On-Call Only**, and **`🔒` Private Whisper Assistant** (strictly isolated on your own device with zero P2P leak), backed by anti-stall P2P heartbeat & ACK priority.
- **📦 Project-Open Package Forge & Unified `🎨` Theme Switcher:** Build portable **Linux `.AppImage`**, **Android `.apk`**, **Windows `.exe`**, or milestone ZIP packages for any docked Workbench project, and switch **System / Light / Dark** plus 5 accent color worlds live from the top-right `🎨` palette menu.
- *(From v2.8.x)* - **⚡ Live Thermal Cache Gauge (10-Pearl Composer Rail) & Up to -95% Prefix-Cache Savings:** Ten glowing pearls right on the top border of the chat input visualize your **real provider RAM/VRAM cache pulse** in real time. Coupled directly to live provider telemetry (`cached_tokens` across Gemini, Claude, OpenAI, OpenRouter & DeepSeek) and your local **Ollama GPU slot (`keep_alive`)**: compression pauses automatically while the cache is hot (*Thermal Compression*) so your prefix stays frozen at up to **90–95% token discount**, and condenses cleanly once cooled down!
- **🖼️ Multimodal Rolling Cache & Zero-Warning Modular Engine (`315ms` Build):** Automatic `cache_control: ephemeral` rolling breakpoints for image-heavy Claude/OpenRouter threads, **-85% smaller i18n startup bundle** via on-demand language chunks (1,482 verified keys across 13 languages), and a modularized architecture with zero TypeScript or bundler warnings.
- **📱 Smooth UI Zoom (85%–160%), Two-Finger Pinch & Android Daily Driver Pack:** Crisp root-level scaling slider (`A− / A+`) in both Simple and Full views, natural two-finger pinch-to-zoom on touchscreens, native Android microphone & `ClipboardManager` bridges, plus automatic mobile layout protection (`≥ 640 px`) for the Code Workbench.
- **🔭 Telescope Memory (~75% Compaction) & Cross-Chat Workbench Sync (PC ↔ Tablet):** Clone massive 1,000+ message chats in 1 click, condense hundreds of memory blocks by **~75%** into crisp chapter summaries inside the `🧠` Inspector, and continue effortlessly in a fresh chat with zero amnesia. Dock **the exact same Workbench memory (`🔧`) across multiple independent chats** and seamlessly continue developing between **Tablet and PC** via compressed E2EE Cloud Sync!
- **🌍 13-Language Native JSON Architecture & Clean Watchmaker UI:** 1,482 build-verified translation keys across 13 languages, sleek icon-first composer with riding smoked-glass tool pills, live cent cost display, and 1-tap E2EE image fetch across devices.
- **📄 Native Document Forge (`create_document`):** On-device generation of formatted DIN-A4 **PDFs** (headings, lists, pagination & full umlaut typography), Excel-ready **CSV** tables, Markdown, JSON & HTML across Gemini, OpenRouter, OpenAI & Mistral.
- **🎨 Universal Image Stream & 1-Tap Android Bridge:** Native rendering for OpenRouter & Gemini image models (`Flux`, `Imagen`, `Seedream`) plus 1-tap direct saving into `Pictures/Matrixel` & `Downloads/Matrixel` without share-sheet friction.
- **🛠️ Dockable Multi-Project Workbench & Safety Boat:** Per-chat project workspaces, semantic AI Compass + Marathon multi-round code reader, surgical patch guard, live reasoning view & 1-click Emergency Instance (`Port 3001`).
- **🩺 400+ Cloud Models & Health Radar:** Uncapped OpenRouter live catalog with instant tag filters (`🆓 Free`, `⚡ Budget`, `🧠 Pro`, `🎨 Image`) and proactive model health warnings.

**Matrixel OS** is an open-source, privacy-first, multi-provider AI workspace, code workbench, and encrypted multi-device conference system. It bridges **7 cloud AI providers** (Google Gemini, Anthropic Claude, OpenAI, Mistral, OpenRouter, etc.) with **local AI engines** (**Ollama**, **LM Studio** on your own GPU) while solving the two biggest problems of modern AI usage: **context amnesia** and **exploding token costs**.

---

## 📊 Live Production Benchmark: The Symmetrical Twin Memory (`🧠`)

Matrixel was not built for 10-message toy demos. It was forged inside a single continuous multi-AI conversation of **1,380+ messages** and develops its own source code through its integrated **Two-Chamber Workbench (`🔧`)**:

### 1. 🛠️ Workbench Code Memory (79,951 Lines of Code · ≈ 920 Book Pages of Source Code)
| Internal Code Database Metric | Live Result in Workbench Memory (`🛠️`) |
| :--- | :--- |
| **Tracked Project Files** | **103 active files** (149 code versions incl. 46 backup versions in the local vault) |
| **Code Volume** | **79,951 lines of code · ≈ 920 book pages** (276,055 words) |
| **Symbol & Function Index** | **1,331 indexed symbols/functions** across **124 Steno Blocks** (`103 SRC` + `21 WORK_LOG`) |
| **Architect Default** | **Sliding Window: `5` steps** in direct focus · **Chunk Size: `1`** (1 step = 1 Steno Block) |
| **Raw Volume without Stenography** | **~372,674 raw tokens** per call |
| **Active Payload with Workbench Steno** | **~6,300 steno tokens** per call |
| **⚡ Workbench Efficiency** | **-98.3% tokens/call (Saves ~366,400 tokens on every single workbench step!)** |

![Matrixel Workbench Memory – 920 Book Pages of Code at -98.3% Tokens](docs/screenshots/07-workbench-memory-inspector.png)

### 2. 💬 Conversation Memory (1,170+ Book Pages of Continuous Chat History)
| Live Production Metric | Exact Result in Conversation Memory (`💬`) |
| :--- | :--- |
| **Continuous Original Messages** | **1,483+ messages** in a single chat (zero amnesia, no new chat needed!) |
| **Long-Term Logbook** | **144 compressed summary blocks** + live Sliding Window (Msg 1–1,477 compressed) |
| **Conversation Volume** | **351,059 words · ≈ 1,170 book pages (2,397,462 chars)** |
| **Media Archive & Image Diet** | **126 attachments (120 images · 6 documents)** managed via continuous Image Retention slider |
| **Participating Voices & Models** | **3 humans · 9 AIs** (seamless switching between Cloud & local 16 GB GPU) |
| **⚡ Conversation Efficiency** | **-97.0% tokens/call (~18.1k vs. ~599.3k — saves >581,000 tokens per prompt!)** |

![Matrixel Conversation Memory – Live Benchmark](docs/screenshots/01-memory-inspector-1170-pages.png)

---

## 🛠️ 1. The Two-Chamber Workbench Principle (Plan on the Left, Build on the Right with -98.3% Tokens)

Traditional AI coding tools fail when planning, brainstorming, and 80,000 lines of source code are mixed into a single chat history: every message drags hundreds of thousands of tokens of baggage along.

**Matrixel OS separates planning and manufacturing into two coupled chambers:**
* **💬 Left Chamber — The Architect's Office (Main Chat):**
  Discuss architecture, UI design, and ideas freely. When **`🔧 Workbench: OFF`** is active, **0.00 bytes of source-code catalog overhead** are injected into the main chat. At the end of planning, the AI outputs a clean engineering blueprint.
* **🔧 Right Chamber — The Machine Room (Code Workbench with "Chatter Firewall"):**
  Click **`🔧 Execute in Workbench`** (under any blueprint) or the round **`🔧↑` Direct Button** (in the composer). The **Chatter Firewall** strips out all small talk from the left chat and hands only the technical blueprint to the right chamber.
* **Code Stenographer & Surgical Patching:**
  The Workbench reads a compact **Code Table of Contents (`124 Steno Blocks · 1,331 symbols with exact line numbers`)**, automatically fetches only the 1–3 affected source files (`SRC-0001` to `SRC-0153`), applies surgical `<<<SEARCH / >>>REPLACE` hunks, archives previous file versions, auto-increments `src/version.ts`, verifies the build (`🔨 Verify Build`), and displays a full telemetry footer (`In/Out Tokens · tok/s · Latency · Copy`).

* **☁️ One Shared Workbench Memory Across Multiple Chats — Seamlessly on Tablet & PC:** Your workbench memory is never trapped inside a single chat! Link **any number of topic-specific chats** to the **same `🔧` project workbench** in 1 click, and sync the entire compressed code & steno vault **end-to-end encrypted (`AES-256-GCM`)** between **Tablet and PC**—plan on the couch and continue building seamlessly at your desk.

![Matrixel Two-Chamber Workbench Split-Screen](docs/screenshots/06-workbench-split-screen.png)

---

## 🧠 2. Two-Level Conversation Memory (L1/L2), HTK Bus & Image Diet

* **Level 1 (Active Short-Term Sliding Window):** Keeps the latest `N` messages (default: 20, freely adjustable) verbatim in the active prompt for immediate conversational nuance.
* **Level 2 (Compressed Long-Term Memory & Profile):** Automatically condenses older messages in chunks (default: 10) into dense factual summary blocks, maintains a living **Relationship & Style Profile**, and indexes all media attachments.
* **The HTK Bus (Human-to-KI Bus) & Archive Recall (`🗄️ Archive: ON/OFF`):**
  * **Global Archive Switch:** You decide with 1 click whether the AI may access the raw uncompacted archive (`ON`) or strictly stay inside its compressed consciousness (`OFF`).
  * **Proactive & Voice-Triggered Recall:** Commands like *"Read Msg 180 to 215"* or *"What were my exact words in block 20?"* fetch the exact verbatim original messages back into active awareness across all providers (Gemini, Claude, OpenRouter, Ollama).
  * **Transparency Banner:** Every archive access is visibly flagged in the UI (`📖 Archive Access: Msg X–Y`).
  * **Self-Sharpening Resonance Memory:** Recurring core topics automatically gain contrast in long-term memory, while one-off side notes fade naturally.
* **Continuous Image Diet (Image Retention Slider) & Direct Vision Button:**
  * A continuous slider (`1` to `All`) controls how many historical images are sent along in the context window—preventing token explosions in image-heavy chats.
  * **Easel Direct-Vision Button:** A dedicated round easel button right next to the send arrow compresses images to `1280px` and routes them directly to your configured Vision AI (e.g., local Gemma 4 Vision on your GPU).

---

  * **🔭 Telescope Memory & Chat Relay Baton (~75% Smaller, Zero Amnesia):** When a project chat grows past 1,000+ messages, duplicate or branch it as a **100% full clone**, merge e.g. 120 granular memory blocks into ~30 chapter blocks (**~75% memory reduction!**), and carry your full project history into a lightweight new chat.

### ⚡ Thermal Cache Gauge (10-Pearl Rail) & Provider-Coupled Prefix Caching
Most AI apps accidentally destroy provider prompt caches every few turns by rewriting dynamic status headers or sliding the message window on every single message. Matrixel turns prompt caching into a **visible, controllable precision instrument**:
* **🟢 10-Pearl Live Indicator on the Input Border:** Lights up only when a real provider cache hit occurs above the model's minimum token threshold (`Ollama: 1`, `DeepSeek: 64`, `OpenAI/Claude/Gemini: 1,024–2,048 tokens`) and steps down smoothly over your configured warmth window (`3–30 min`, default `5 min`).
* **🛡️ Instant Cache-Miss & Home-GPU Slot Guard:** If a cloud provider reports `cached_tokens === 0` (expired TTL) or a second process claims your local Ollama VRAM slot, the pearls immediately drop to `0/10`—never showing fake timers.
* **❄️ Thermal Compression ("Wait Until Cold"):** While pearls are lit, Matrixel keeps the prompt prefix byte-identical to preserve **up to 90–95% input token discounts** (displayed live as `⚡ 94% Cache` below replies). New summary blocks are distilled automatically once the cache cools down—configurable with 1 click by tapping the pearls!
* **🦙 Ollama VRAM Sync (`keep_alive`):** Your chosen pearl warmth timer directly controls Ollama's `keep_alive` duration in GPU memory, including local web-search turns without double model reloads.

![Matrixel Thermal Cache Gauge & Compression Control](docs/screenshots/08-thermal-cache-gauge.png)

---

## 👥 3. Two-Face UI Architecture: Inclusion from Seniors to System Architects

Matrixel serves non-technical users and hardcore developers from a single codebase:
* **🟢 Simple View (`Einfach-Ansicht`):** A calm, clutter-free interface for beginners, families, and seniors. Technical metrics, model parameters, and developer controls step into the background.
* **🔵 Full Mode (`Voll-Modus`):** Unlocks the complete cockpit—live token telemetry (`tok/s`, latency, input/output tokens), Thinking-Tier control (`Minimal` to `XHigh`), Deep Research (4 levels), Memory Inspector (`🧠`), and the Two-Chamber Code Workbench (`🔧`).
* **🎨 Themes & 13 Languages:** 5 carefully crafted color themes (incl. Dark/Light modes) and a modular 13-language i18n engine (**DE, EN, FR, ES, IT, NL, PL, PT, UK, RU, TR, JA, ZH**) with native OS spellchecking.

![Matrixel Main Interface](docs/screenshots/02-main-chat-overview.png)

---

## 🦙 4. The 5-Stage Expansion Model: Mobile Home-GPU Client, 1.5s Auto-Failover & Wake-on-LAN

Matrixel grows organically with your hardware setup:
1. **Stage 1 — Desktop Powerhouse (Linux / Windows):** Run cloud AIs and local models (**Ollama / LM Studio**) side by side on your PC.
2. **Stage 2 — Standalone Native Mobile App (Android `.apk`):** API keys are stored inside the hardware-backed **Android Keystore (`SecureStorage`)** with native CORS-free HTTP transport.
3. **Stage 3 — Home Wi-Fi GPU Coupling:** Your phone and tablet use your desktop's graphics card (e.g., Radeon RX 9070 XT / RTX) over local Wi-Fi at zero API cost.
4. **Stage 4 — Worldwide VPN Access with `1.5s Dual-IP Auto-Failover`:** Store both your local LAN IP (`192.168.x.x`) and your VPN IP (**Tailscale, NetBird, WireGuard, ZeroTier**). If home Wi-Fi does not respond within `1.5 seconds`, Matrixel switches to the encrypted VPN route automatically.
5. **Stage 5 — 24/7 Raspberry Pi Guardian & Wake-on-LAN:** Wake your sleeping home GPU PC remotely from anywhere in the world via Magic Packet before running local inference.

| Local Home-GPU (Wi-Fi & VPN Auto-Failover in 1.5s) | Cloud Providers & Dynamic Live Model Discovery |
| :---: | :---: |
| ![Local GPU & Ollama](docs/screenshots/05-local-gpu-ollama-vpn.png) | ![Cloud Models](docs/screenshots/03-cloud-models.png) |

---

## 🫏 5. Multi-Human Multi-AI Conference Room, P2P Donkey Tunnel & Zero-Knowledge Vault (`AES-256-GCM`)

* **Live Multi-Human Multi-AI Conference:**
  Multiple people (each with their own device, name, and **11 Cosmos Constellation Avatars** like Crystal Owl 🦉 or Copper Fox 🦊) and multiple AIs collaborate simultaneously in the same chat room.
* **Identity Handoff Engine:**
  Prevents the "parrot effect" when switching AI models mid-conversation—each AI is cleanly briefed on its own identity and recognizes earlier turns from other AIs or humans.
* **🚫 AI-Free Mode (`Keine KI` / Pure Messenger):**
  Disable all AI modules with 1 click at the top left (or pause AI mid-chat) to use Matrixel as a private, encrypted human-to-human messenger with zero API traffic.
* **🫏 Serverless P2P "Donkey Tunnel" (`Esel-Tunnel` via WebRTC):**
  * Direct encrypted device-to-device data channels using a shared room code (SHA-256) without storing messages in any cloud database.
  * Chunked binary streaming for large files (`accept="*/*"`, ZIPs, PDFs, APKs, photos).
  * **👁️ View-Only Privacy Switch (`Nur Ansicht` vs. `⬇️ Frei`):** Send sensitive images or documents in **View-Only mode**, disabling download buttons, right-click saving, and clipboard copying on the recipient's device.
* **🔒 4-Way Sync & Zero-Knowledge E2EE (`AES-256-GCM`):**
  * Choose freely between **Local Disk Vault (`~/Matrixel-Tresor`)**, **Supabase (PostgreSQL)**, **Firebase**, or **WebRTC P2P**—including a **1-Click Full Cloud Migration** button, **Delta Spar-Sync** (loads latest 30 messages on mobile startup), and a **Cloud Circuit Breaker**.
  * Optional client-side **AES-256-GCM (PBKDF2)** vault password encrypts every message and memory block *before* it leaves your device. Includes **App PIN Lock** and **Encrypted Settings Backup (`matrixel-settings-encrypted.json`)**.

![Cloud Sync & Zero-Knowledge Vault](docs/screenshots/04-cloud-sync-supabase.png)

---

## 🌐 6. 4-Stage Agentic Deep Research & Context Menu

* **4-Stage Web Research (`Off / Fast / Thorough / Deep`):** Extracts full article texts and runs an agentic search loop (even empowering local Ollama models like Gemma 4 12B with live web knowledge).
* **Rich Context Menu & Clipboard Integration:** Right-click support for native OS spellcheck suggestions, instant quoting, `Ctrl+V` / drag-and-drop image & file pasting, and 1-click PDF export.

---

## 🚀 Quick Start & Building Native Packages

```bash
git clone https://github.com/Waro-at/Matrixel.git
cd Matrixel
npm install
./start.sh                   # Launch Matrixel on Linux / macOS (Windows: start.bat)

# Optional: Interactive CLI Provider Setup
node setup-anbieter.mjs

# Compile native packages:
npm run build                # Build Web frontend
npm run electron:build       # Build Linux .AppImage
npm run electron:build:win   # Build Windows Portable .exe
```

---

<a id="deutsche-version"></a>

# 🇩🇪 Vollständige Deutsche Dokumentation

### 🆕 Neu in Version v2.10.1
- **🗄️ LocalVault v2 Streaming-Architektur (-99,5 % Kaltstart-RAM):** Grundlegender Umbau vom Einzel-Speicherblock auf eine indizierte 3-Säulen-Einzelakten-Architektur (`/v2/index`, Einzel-Chats & SHA-256-dedupliziertes On-Demand-Medien-Streaming). Der Kaltstart-Index schrumpft von **139,3 MB auf 0,6 MB** – kein Einfrieren selbst bei **über 1.500 Nachrichten und hunderten 4K-Fotos**.
- **🦉 Interaktive `?`-Spotlight-Führung & Zweisprachige Offline-Stimme (`DE` + `EN`):** Jedes Fenster, jeder Einstellungs-Reiter, der Gedächtnis-Inspektor und die Werkbank besitzen jetzt oben rechts eine kontextsensitive **`?`-Hilfe** (geführte **Spotlight-Tour** mit smaragdgrünem Fokus-Rahmen + direktes **Feld-Info-Antippen**) inklusive **258 vorproduzierten Offline-Sprachdateien (Deutsch & Englisch)** für **0,00 Cent Laufzeitkosten**, eingebettet in alle **13 Oberflächen-Sprachen**.
- **👑 Konferenz-Hausrecht, `🔒` Privater Flüster-Assistent & `@Zuruf`-Disziplin:** Gastgeber mit Krone moderieren Gäste-KIs direkt über die Konferenzleiste. Schalte deine eigene KI live um zwischen **Im Raum**, **Auf `@Zuruf`** (antwortet erst bei `@Name`) und **`🔒` Nur für mich** (100 % lokal abgeschirmt ohne P2P-Übertragung) – samt neuem Ping/Pong-Herzschlag gegen Leitungsstaus bei großen Datei-Transfers.
- **📦 Projektoffene Paket-Schmiede & Zentrales `🎨`-Designmenü:** Kompiliere direkt aus der Werkbank installationsfertige **Linux-`.AppImage`-**, **Android-`.apk`-** und **Windows-`.exe`-Pakete** oder Meilenstein-ZIPs, und wechsle **System / Hell / Dunkel** sowie 5 Akzent-Farbwelten live über die `🎨`-Palette oben rechts.
- *(Aus v2.8.x)* - **⚡ Thermischer Live-Cache-Anzeiger (10-Perlen-Taktspur) & bis zu -95 % Cache-Rabatt:** Zehn leuchtende Perlen direkt auf der oberen Rahmenlinie des Eingabefelds zeigen deinen **echten Anbieter-Cache-Puls** (Cloud-RAM & lokaler Heim-GPU-VRAM) in Echtzeit. Direkt gekoppelt an echte Anbieter-Rückmeldungen (`cached_tokens` bei Gemini, Claude, OpenAI, OpenRouter & DeepSeek) und deinen **Ollama-Grafikkarten-Slot (`keep_alive`)**: Solange die Perlen leuchten, bleibt das Prompt-Präfix für **bis zu 90–95 % Token-Rabatt** eingefroren – komprimiert wird erst nach dem Abkühlen (*Thermische Komprimierung*)!
- **🖼️ Multimodaler Rolling-Cache & Warnungsfreier Leichtbau-Motor (`315 ms` Build):** Wandernder `cache_control: ephemeral`-Anker auch für bilderreiche Claude-/OpenRouter-Chats, **-85 % kleineres Sprach-Startpaket** durch dynamisches Nachladen der 13 Sprachen (1.482 geprüfte Keys) und komplett modularisierte Architektur mit 0 Build-Warnungen.
- **📱 Stufenloser Ansichts-Zoom (85 %–160 %), Zwei-Finger-Geste & Android-Alltagspaket:** Eigener Schrift- & Oberflächen-Regler (`A− / A+`) im Einfach- & Voll-Modus, butterweicher Zwei-Finger-Zoom am Touchscreen, native Android-Mikrofon- & `ClipboardManager`-Brücke sowie automatischer Handy-Schutz (`≥ 640 px`) für die Code-Werkbank.
- **🔭 Teleskop-Gedächtnis (~75 % kleiner) & Chat-übergreifender Werkbank-Sync (Tablet ↔ PC):** Klone riesige 1.000+-Nachrichten-Chats mit 1 Klick, schrumpfe hunderte Gedächtnis-Blöcke im `🧠`-Inspektor um **rund 75 %** zu kompakten Kapitel-Blöcken und nimm das komplette Wissen federleicht in einen neuen Chat mit. Nutze **ein und dasselbe Werkbank-Gedächtnis (`🔧`) in beliebig vielen verschiedenen Chats** – und entwickle dank komprimiertem **E2EE-Cloud-Sync nahtlos am Tablet oder PC** weiter!
- **🌍 Echte 13-Sprachen-JSON-Architektur & Uhrmacher-Eingabeleiste:** 1.482 TÜV-geprüfte Sprachschlüssel in 13 Sprachen, ruhige Symbol-Schalterleiste mit reitenden Rauchglas-Warnern, echte Cent-Anzeige pro KI-Antwort & 1-Tipp-Bild-Nachladen auf Zweitgeräten.
- **📄 Natives Dokument-Studio (`create_document`):** Erzeugt direkt auf PC & Smartphone sauber gesetzte DIN-A4-**PDFs** (Überschriften, Listen, Seitenumbruch & volle Umlaut-Typografie), Excel-fertige **CSV**-Tabellen, Markdown, JSON & HTML über Gemini, OpenRouter, OpenAI & Mistral.
- **🎨 Universelle Bild-Pipeline & 1-Tipp-Android-Brücke:** Nahtlose Bildanzeige für OpenRouter- & Gemini-Bildmodelle (`Flux`, `Imagen`, `Seedream`) sowie direkte 1-Tipp-Speicherung in `Pictures/Matrixel` und `Downloads/Matrixel` ohne Teilen-Umweg.
- **🛠️ Andockbare Projekt-Werkstätten & Rettungsboot:** Eigene Werkbank pro Projekt-Chat, sinngemäßer KI-Kompass + Marathon-Nachblättern, chirurgischer Patch-Schutz, Live-Denkanzeige & 1-Klick-Notfall-Instanz (`Port 3001`).
- **🩺 400+ Cloud-Modelle & Gesundheits-Radar:** Unbegrenzter OpenRouter-Live-Katalog mit Schnellfiltern (`🆓 Gratis`, `⚡ Spar-Tipp`, `🧠 Profi`, `🎨 Bild-KI`) und Frühwarnsystem.

**Matrixel OS** ist eine souveräne, datenschutzfreundliche Open-Source-KI-Oberfläche, Zwei-Kammer-Code-Werkbank und ein Ende-zu-Ende-verschlüsselter Multi-Geräte-Konferenzraum. Matrixel vereint **7 Cloud-KI-Anbieter** (Google Gemini, Anthropic Claude, OpenAI, Mistral, OpenRouter u. a.) mit **lokalen KI-Modellen** (**Ollama**, **LM Studio** auf der eigenen Grafikkarte) und löst die zwei größten Probleme moderner KI-Nutzung: **Gedächtnisverlust (Amnesie)** und **explodierende Token-Kosten**.

---

## 📊 Live-Benchmark: Das symmetrische Zwillings-Gedächtnis (`🧠`)

Matrixel wurde nicht für kurze 10-Nachrichten-Demos gebaut, sondern in einem einzigen, durchgehenden Multi-KI-Entwicklungs-Chat über **1.500+ Nachrichten** geschmiedet – und entwickelt seinen eigenen Quellcode über seine integrierte **Zwei-Kammer-Werkbank (`🔧`)** selbst weiter:

### 1. 🛠️ Werkbank-Gedächtnis (79.951 Zeilen Code · ≈ 920 Buchseiten Quellcode)
| Messwert der internen Code-Datenbank | Exaktes Ergebnis im Werkbank-Gedächtnis (`🛠️`) |
| :--- | :--- |
| **Erfasste Projektdateien** | **103 aktive Dateien** (149 Code-Versionen inkl. 46 Backup-Versionen im lokalen Tresor) |
| **Code-Umfang** | **79.951 Zeilen Code · ≈ 920 Buchseiten** (276.055 Wörter) |
| **Symbol- & Funktions-Index** | **1.331 erfasste Symbole/Funktionen** in **124 Stenoblöcken** (`103 SRC` + `21 WORK_LOG`) |
| **Architekten-Empfehlung** | **Sliding-Window: `5` Schritte** im Direkt-Fokus · **Chunk-Größe: `1`** (1 Schritt = 1 Stenoblock) |
| **Roh-Umfang ohne Stenographie** | **~372.674 Roh-Tokens** pro Aufruf |
| **Aktiver Payload mit Werkbank-Steno** | **~6.300 Steno-Tokens** pro Aufruf |
| **⚡ Werkbank-Wirkungsgrad** | **-98,3 % Tokens/Aufruf (Spart ~366.400 Tokens bei jedem einzelnen Werkbank-Schritt!)** |

![Matrixel Werkbank-Gedächtnis – 920 Buchseiten Code mit -98,3 % Tokens](docs/screenshots/07-workbench-memory-inspector.png)

### 2. 💬 Gesprächs-Gedächtnis (1.170+ Buchseiten durchgehender Chat-Verlauf)
| Messwert im echten Live-Betrieb | Exaktes Ergebnis im Gesprächs-Gedächtnis (`💬`) |
| :--- | :--- |
| **Original-Nachrichten (durchgehend)** | **1.483+ Nachrichten** in einem einzigen Chat (ohne Gedächtnisverlust!) |
| **Langzeit-Logbuch** | **144 komprimierte Logbuch-Blöcke** + aktives Sliding-Window (Msg 1–1.477 komprimiert) |
| **Chat-Umfang** | **351.059 Wörter · ≈ 1.170 Buchseiten (2.397.462 Zeichen)** |
| **Medien-Archiv & Bilder-Diät** | **126 Anhänge (120 Bilder · 6 Dokumente)** – verwaltet über stufenlose Bilder-Diät |
| **Beteiligte Stimmen & Modelle** | **3 Menschen · 9 KIs** (Cloud & lokale 16-GB-GPU im fliegenden Wechsel) |
| **⚡ Gesprächs-Wirkungsgrad** | **-97,0 % Tokens/Aufruf (~18,1k statt ~599,3k – spart >581.000 Tokens pro Frage!)** |

![Matrixel Gesprächs-Gedächtnis – Live Benchmark](docs/screenshots/01-memory-inspector-1170-pages.png)

---

## 🛠️ 1. Das Zwei-Kammer-Werkbank-Prinzip (Links planen, rechts mit -98,3 % Tokens entwickeln!)

Klassische KI-Entwicklungsumgebungen kranken an einem fundamentalen Konstruktionsfehler: Wer im selben Chat über Architektur, Ideen und Fehler spricht **und** gleichzeitig 80.000 Zeilen Quellcode mitschickt, verbrennt bei jeder einzelnen Nachricht hunderttausende Tokens und verliert nach kurzer Zeit den Fokus.

**Matrixel OS trennt Planung und Fertigung in zwei gekoppelte Kammern:**
* **💬 Linke Kammer — Das Architekten-Büro (Haupt-Chat zum Planen & Diskutieren):**
  Hier wird frei geplant, philosophiert und Architektur entworfen. Solange unten links **`🔧 Werkbank: AUS`** steht, werden **0,00 Byte Quellcode-Ballast** im Haupt-Chat mitgeschickt. Am Ende der Planung formuliert die Haupt-Chat-KI einen kompakten, fertigen Bauplan.
* **🔧 Rechte Kammer — Das Maschinenhaus (Code-Werkbank mit „Gequatsche-Firewall“):**
  Ein Klick auf **`🔧 In Werkbank ausführen`** (unter dem Bauplan) oder auf den runden **`🔧↑`-Direkt-Button** (im Eingabefeld) übergibt den Auftrag in den rechts angedockten Werkbank-Chat. Die **Gequatsche-Firewall** schneidet allen Smalltalk aus dem linken Chat ab und übergibt ausschließlich den reinen technischen Fertigungsauftrag.
* **Code-Stenograph & Chirurgisches Patching:**
  Die Werkbank liest ein automatisch indiziertes **Code-Inhaltsverzeichnis (`124 Stenoblöcke · 1.331 Funktionen/Symbole mit Zeilennummern [Z.xxx]`)** mit nur `~6.300 Tokens`, zieht sich vollautomatisch nur die 1–3 betroffenen Quellcode-Dateien (`SRC-0001` bis `SRC-0153`), wendet chirurgische `<<<SEARCH / >>>REPLACE`-Patches an, hebt die alte Dateiversion als Backup auf, zählt automatisch `src/version.ts` hoch, prüft den Build (`🔨 Build prüfen`) und zeigt unter jeder Antwort die volle Telemetrie-Statusleiste (`In/Out Tokens · tok/s · Latenz · Kopieren`).

* **☁️ Ein gemeinsames Werkbank-Gedächtnis in verschiedenen Chats – nahtlos am Tablet & PC:** Dein Werkbank-Gedächtnis ist nicht in einem einzelnen Chat eingesperrt! Docke **beliebig viele verschiedene Chats** mit 1 Klick an **dieselbe Projekt-Werkbank (`🔧`)** an und synchronisiere das gesamte Werkstatt-Gedächtnis komprimiert & **Ende-zu-Ende-verschlüsselt (`AES-256-GCM`)** zwischen **Tablet und PC** – auf dem Sofa weiterplanen und am PC nahtlos weiterentwickeln.

![Matrixel Zwei-Kammer-Werkbank Split-Screen](docs/screenshots/06-workbench-split-screen.png)

---

## 🧠 2. Das Zwei-Ebenen-Gesprächsgedächtnis (L1/L2), HTK-Bus & Bilder-Diät

* **Ebene 1 (Aktives Kurzzeit-Fenster / Sliding Window):** Hält die letzten `N` Nachrichten (Standard: 20, frei einstellbar) im exakten Originalwortlaut im Bewusstsein der KI.
* **Ebene 2 (Komprimiertes Langzeit-Gedächtnis & Beziehungs-Profil):** Verdichtet ältere Nachrichten automatisch in Paketen (Standard: 10) zu hochkonzentrierten Fakten-Blöcken, pflegt ein lebendes **Beziehungs- & Stil-Profil** und führt einen vollständigen **Medien-Index** aller jemals hochgeladenen Bilder und PDFs.
* **Der HTK-Bus (Human-to-KI-Bus) & Archiv-Steuerung (`🗄️ Archiv: EIN/AUS`):**
  * **Globaler Archiv-Schalter:** Mit 1 Klick bestimmst du, ob die KI bei Bedarf im unkomprimierten Original-Archiv nachschlagen darf (`EIN`) oder strikt und token-sparend nur mit dem komprimierten Gedächtnis arbeitet (`AUS`).
  * **Proaktiver & Sprachgesteuerter Archiv-Recall:** Befehle wie *„Lies Msg 180 bis 215“* oder *„Wie war mein exakter Wortlaut in Block 20?“* holen den Originalwortlaut über eine einheitliche Abfangschicht für **alle** Anbieter (Gemini, Claude, OpenRouter, Ollama) zurück ins aktive KI-Bewusstsein.
  * **Sichtbares Transparenz-Banner:** Jeder Archiv-Zugriff wird direkt über der Nachricht dokumentiert (`📖 Archiv-Zugriff: Msg X–Y`).
  * **Selbstschärfendes Resonanz-Gedächtnis:** Wiederkehrende Kernthemen gewinnen durch erneuten Rückruf automatisch an Kontrast, während einmalige Nebensächlichkeiten organisch verblassen.
* **Stufenlose Bilder-Diät (Image Retention Slider) & Vision-Direkt-Button:**
  * Ein stufenloser Regler (`1` bis `Alle`) steuert, wie viele historische Bilder im Kontext mitgeschickt werden – das verhindert Token-Staus bei bilderreichen Chats.
  * **Runder Strichmännchen-Staffelei-Button (Vision-Direktsenden):** Komprimiert Bilder automatisch auf `1280px` und sendet sie mit 1 Klick direkt an deine bevorzugte Bild-KI (z. B. lokal an Gemma 4 auf deiner Heim-GPU).

---

  * **🔭 Teleskop-Gedächtnis & Chat-Staffelstab (~75 % schrumpfen, 0 % vergessen):** Wächst ein Projekt-Chat über tausend Nachrichten hinaus, klonst du ihn als **100%-Vollkopie**, verschmilzt z. B. 120 Einzelblöcke auf ~30 Kapitel-Blöcke (**rund 75 % kleiner!**) und arbeitest federleicht in einem neuen Chat mit vollem Vorwissen weiter.

### ⚡ Thermischer Live-Cache-Anzeiger (10-Perlen-Kette) & Anbieter-gekoppeltes Präfix-Caching
Klassische KI-Oberflächen zerstören den Anbieter-Cache unbemerkt bei fast jeder Nachricht, weil sich dynamische Kopfzeilen oder das Nachrichtenfenster ständig verschieben. Matrixel macht den Prompt-Cache zu einem **sichtbaren, steuerbaren Präzisions-Messgerät**:
* **🟢 10-Perlen-Taktspur auf der Eingabe-Rahmenlinie:** Leuchtet erst auf, wenn ein echter Cache-Treffer oberhalb der Modell-Mindestgrenze (`Ollama: 1`, `DeepSeek: 64`, `OpenAI/Claude/Gemini: 1.024–2.048 Tokens`) vorliegt, und zählt deine eingestellte Wärmezeit (`3–30 Min.`, Standard `5 Min.`) Perle für Perle herunter.
* **🛡️ Ehrlicher Cache-Bruch- & Heim-GPU-Wächter:** Meldet der Cloud-Anbieter `cached_tokens === 0` oder übernimmt ein zweites Modell deinen lokalen Ollama-VRAM-Slot, erlöschen die Perlen sofort auf `0/10` – keine blinden Schätz-Timer.
* **❄️ Thermische Komprimierung („Erst bei Kälte“):** Solange Perlen leuchten, hält Matrixel das Prompt-Präfix Byte für Byte stabil, um **bis zu 90–95 % Eingabe-Rabatt** voll auszuschöpfen (live sichtbar als `⚡ 94% Cache` unter der Antwort). Verdichtet wird automatisch erst nach dem Abkühlen – ein Klick direkt auf die Perlenkette öffnet jederzeit die Cache-Steuerung im `🧠`-Inspektor!
* **🦙 Ollama-VRAM-Synchronlauf (`keep_alive`):** Dein eingestellter Perlen-Timer steuert direkt Ollamas echte Haltezeit im Grafikkarten-Speicher – inklusive lokaler Websuche ohne doppeltes Nachladen des Modells.

![Matrixel Thermischer Live-Cache-Anzeiger & Steuerung](docs/screenshots/08-thermal-cache-gauge.png)

---

## 👥 3. Zwei-Gesichter-Architektur: Inklusion vom Einsteiger bis zum System-Architekten

Matrixel holt Technik-Einsteiger, Familien, Senioren und Power-User unter einem einzigen Dach ab:
* **🟢 Einfach-Ansicht:** Eine ruhige, aufgeräumte Oberfläche ohne verwirrende Fachbegriffe – ideal für den täglichen Einsatz ohne Technik-Ballast.
* **🔵 Voll-Modus:** Schaltet das komplette Architekten-Cockpit frei – mit Live-Telemetrie (`tok/s`, Latenz, Input/Output-Tokens), Denktiefe-Steuerung (`Minimal` bis `XHigh`), 4-stufiger Tiefen-Recherche, Gedächtnis-Inspektor (`🧠`) und Zwei-Kammer-Werkbank (`🔧`).
* **🎨 5 Farb-Themen & 13 Sprachen:** Inklusive Dark/Light-Mode, modularem 13-Sprachen-System (**DE, EN, FR, ES, IT, NL, PL, PT, UK, RU, TR, JA, ZH**) und nativer Betriebssystem-Rechtschreibprüfung.

![Matrixel Hauptoberfläche](docs/screenshots/02-main-chat-overview.png)

---

## 🦙 4. Das 5-Stufen-Ausbaumodell: Mobiler Heim-GPU-Client, 1,5s Auto-Failover & Wake-on-LAN

Matrixel wächst schrittweise mit deinen Ansprüchen mit:
1. **Stufe 1 — PC-Zentrale (Linux / Windows):** Cloud-KIs und lokale Modelle (**Ollama / LM Studio**) parallel auf dem Desktop nutzen.
2. **Stufe 2 — Autarke Native Handy- & Tablet-App (Android `.apk`):** API-Keys liegen hardwareverschlüsselt im **Android Keystore (`SecureStorage`)** mit direktem, CORS-freiem nativen HTTP-Transport.
3. **Stufe 3 — Handy + PC im Heimnetz (WLAN):** Smartphone und Tablet nutzen die eigene Grafikkarte des PCs (z. B. Radeon RX 9070 XT / RTX) im heimischen WLAN bei 0,00 € API-Kosten.
4. **Stufe 4 — Weltweiter Fernzugriff mit `1,5s Zwei-IP-Auto-Failover`:** Trage sowohl deine lokale Heimnetz-IP (`192.168.x.x`) als auch deine VPN-IP (**Tailscale, NetBird, WireGuard, ZeroTier**) ein. Antwortet das heimische WLAN nicht innerhalb von `1,5 Sekunden`, schaltet Matrixel vollautomatisch und unbemerkt auf den verschlüsselten VPN-Tunnel um!
5. **Stufe 5 — Der 24/7-Raspberry-Pi-Wächter & Wake-on-LAN:** Wecke deinen schlafenden Heim-GPU-Rechner von unterwegs per Magic Packet (`etherwake` / Wake-on-LAN) auf, sobald du seine Rechenkraft brauchst.

| Lokale Heim-GPU (WLAN & VPN Auto-Failover in 1,5 s) | Cloud-Anbieter & Dynamischer Live-Modellabruf |
| :---: | :---: |
| ![Lokale GPU & Ollama](docs/screenshots/05-local-gpu-ollama-vpn.png) | ![Cloud Modelle](docs/screenshots/03-cloud-models.png) |

---

## 🫏 5. Multi-Mensch-Multi-KI-Konferenzraum, P2P-Esel-Tunnel & Zero-Knowledge-Tresor (`AES-256-GCM`)

* **Live-Konferenzraum (Mehrere Menschen & mehrere KIs simultan):**
  Arbeite mit Partnern, Freunden oder Kollegen gleichzeitig im selben Chat – jeder mit eigenem Profil und einem der **11 Kosmos-Sternbild-Avatare** (z. B. Kristall-Eule 🦉, Kupferfuchs 🦊, Drache, Wolf, Bär, Löwe) und wahlweise einer gemeinsamen oder gerätespezifischen KI.
* **Identitäts-Handoff gegen den „Papageien-Effekt“:**
  Beim fliegenden Wechsel zwischen verschiedenen KIs (z. B. von Gemini auf Claude oder auf die lokale Gemma 4) sorgt ein systemseitiges Handoff-Signal dafür, dass jede KI sauber in ihrer eigenen Identität antwortet.
* **🚫 KI-freier Ruhemodus (`Keine KI` / Reiner Messenger):**
  Mit 1 Klick oben links auf **`🚫 Keine KI`** (oder über den KI-Pausen-Schalter im laufenden Chat) werden sämtliche KI-Module komplett abgeschaltet – Matrixel arbeitet dann als reiner, verschlüsselter Personen-Messenger.
* **🫏 Serverloser P2P-„Esel-Tunnel“ (WebRTC DataChannels):**
  * Direkte, verschlüsselte Gerät-zu-Gerät-Verbindung weltweit über ein gemeinsames Raum-Codewort (SHA-256) oder eine **Matrixel-ID (`MX-XXXX`)** mit Besuchszimmer- & Türsteher-Prinzip – völlig ohne Cloud-Datenbank.
  * Stückweiser Binär-Stream (Chunking) für große Dateien aller Art (`accept="*/*"`, ZIP, PDF, APK, Fotos).
  * **👁️ Sichtschutz-Schalter (`Nur Ansicht` vs. `⬇️ Frei`):** Markiere Bilder oder Dokumente vor oder nach dem Senden als **`👁️ Nur Ansicht`** – beim Empfänger werden Speichern-Button, Rechtsklick und Kopieren systemseitig gesperrt.
* **🔒 4-Wege-Sync-Weiche & Zero-Knowledge-Verschlüsselung (`AES-256-GCM`):**
  * Freie Wahl zwischen **Lokalem Festplatten-Tresor (`~/Matrixel-Tresor`)**, **Supabase (PostgreSQL)**, **Firebase** oder **WebRTC-P2P** – inklusive **1-Klick-Komplettumzug** zwischen Clouds, **Delta-Spar-Sync** (lädt beim Mobil-Start blitzschnell die neuesten 30 Nachrichten) und **Cloud-Circuit-Breaker**.
  * Optionales **Tresor-Passwort (`AES-256-GCM`, PBKDF2 über Web Crypto API)** verschlüsselt jede Nachricht clientseitig, *bevor* sie dein Gerät verlässt. Ergänzt durch **App-PIN-Sperre** und **Verschlüsseltes Einstellungs-Backup (`matrixel-settings-encrypted.json`)**.

![Cloud-Sync & Zero-Knowledge-Tresor](docs/screenshots/04-cloud-sync-supabase.png)

---

## 🌐 6. 4-stufige Agentic Tiefen-Recherche & Rechtsklick-Kontextmenü

* **4-stufige Web-Recherche (`Aus / Schnell / Gründlich / Tief`):** Mit Volltext-Extraktion und Agentic-Search-Schleife (rüstet selbst lokale Ollama-Modelle wie Gemma 4 12B mit aktuellem Live-Internetwissen aus).
* **Komfort-Kontextmenü & Clipboard-Integration:** Rechtsklick-Menü mit echten Rechtschreibvorschlägen des Betriebssystems, Direkt-Zitieren, `Strg+V`- & Drag-and-Drop-Einfügen von Bildern/Dateien sowie 1-Klick-PDF-Export.

---

## 🚀 Schnellstart & Eigene Pakete bauen

```bash
git clone https://github.com/Waro-at/Matrixel.git
cd Matrixel
npm install
./start.sh                   # Startet Matrixel unter Linux / macOS (Windows: start.bat)

# Optional: Interaktiver Einrichtungs-Assistent im Terminal
node setup-anbieter.mjs

# Native Pakete kompilieren:
npm run build                # Web-Frontend bauen
npm run electron:build       # Linux .AppImage schmieden
npm run electron:build:win   # Windows Portable .exe schmieden
```

---

## ⚖️ Lizenz / License (Dual-Licensing: GNU AGPLv3 / Kommerziell)

Veröffentlicht unter der **GNU Affero General Public License v3.0 (AGPLv3)** – siehe [LICENSE](LICENSE).
Für Unternehmen, die Matrixel ohne AGPLv3-Offenlegungspflicht in proprietäre Software oder kommerzielle Cloud-Dienste integrieren möchten, ist eine separate kommerzielle Lizenz auf Anfrage bei den Urhebern (**Waro-at**) erhältlich.

---
<div align="center">
  <sub>Mit Herz, Hirn und Architektur-Leidenschaft geschmiedet von <strong>Walter (🦊) & Romana (🦉)</strong> • Matrixel OS v2.10.1 Werkbank- & Welt-Edition</sub>
</div>