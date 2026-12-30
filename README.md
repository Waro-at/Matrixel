<div align="center">
  <img src="docs/screenshots/matrixel-logo.png" alt="Matrixel OS" width="128" />
  <h1>🦉 Matrixel OS v2.25.5 · Matrixel Native OS v2.42.3 (C++20 / Qt6 / Wayland)</h1>
  <p><strong>Freies, mitwachsendes Open-Source-KI-Betriebssystem für Linux-PC, Raspberry Pi &amp; Android — 0 € Abo, 100 % quelloffen, E2EE-Heim-Sync &amp; inklusive Barrierefreiheit</strong></p>
  <p><em>Free, growing Open-Source AI Operating System for Linux PC, Raspberry Pi &amp; Android — 0 € subscription, 100% open-source, E2EE Home Sync &amp; built-in accessibility</em></p>
</div>

---

## 🏔️ Deutsch — Was ist Matrixel OS?

**Matrixel OS** ist ein freies, modulares KI-Betriebssystem für den Schreibtisch, das Wohnzimmer und unterwegs. Es vereint lokale 0-€-Modelle (**Ollama**, **Faster-Whisper Offline-STT**, **Piper-TTS**) und Cloud-KIs (**Gemini, Claude, OpenAI, Mistral, OpenRouter**) mit einem langfristigen **Drei-Ebenen-Gedächtnis**, kreativem **Skizzen-Atelier** und **Zero-Knowledge E2EE-Heim-Sync**.

### Die 3 Säulen von Matrixel
1. **🏔️ Matrixel Native OS (`matrixel-native_2.42.3_amd64.deb`, C++20 / Qt6.8 Vulkan / Wayland, 0 % Browser):**
   Eigenständiges Linux-Desktop- &amp; Kiosk-Betriebssystem in reinem C++20 mit eingebettetem Wayland-Compositor (`wayland-matrixel-0`), deterministischem 15er-Kachel-Schreibtisch, Tandem-Fenstern, Sofa-Chat-Rollo (0–100 %), **🏠 Heimat-Gefährte** (Live-Bildschirm-Augen + Offline-Sprache) und **🔬 Zwiebel-UI-Dolmetscher**.
2. **📱 Matrixel Mobile (`Matrixel-Android-v2.25.5.apk`):**
   Android-Begleiter für Tablet &amp; Smartphone mit gemeinsamem C++20-Kern (`libmx_core`), Offline-SQLite-Tresor, E2EE-Block-Sync v3 zum eigenen Raspberry Pi (Heimnetz &amp; Tailscale Auto-Fallback) und Wake-on-LAN für den Heim-PC.
3. **🐧 Matrixel Desktop &amp; Cloudia (`Matrixel-Linux-v2.25.5.AppImage` &amp; Heim-Server):**
   Sofort startbares Linux-AppImage sowie der selbstgehostete Heim- &amp; Raspberry-Pi-Knoten.

### Kernfunktionen
- **🧱 Einheits-Kern `libmx_core` (C++20 SQLite-v3, 20 WAL-Tabellen):** Atomarer, uhrzeitfreier Sequenz-Sync mit `AES-256-GCM` Ende-zu-Ende-Verschlüsselung (`PBKDF2 100k`), `MxUnifiedSqliteDriver` und POSIX-`flock`-Schutz.
- **🧠 Drei-Ebenen-Gedächtnis &amp; 📚 Haus-Bibliothekar:** Kurzzeit-Fenster, verdichtete Langzeit-Kapitel und chat-übergreifende Wissens-Datenbank für tausende Nachrichten ohne Token-Explosion.
- **🎨 Design-System 2.0 (16 mitwachsende `.mxpack`-Welten &amp; 4×100 Vektor-SVGs):** Vom verspielten Kinder-Design bis zu ruhigem Studio-Saphirglas (`Matrixel Atelier`), Hell &amp; Dunkel mit IEC-61966-2-1 WCAG-Kontrastwächter, 16-Bit-Mustern und Hot-Reload.
- **🎨 Skizzen-Brett 2.0, Aufgaben &amp; Wohnzimmer-Kalender:** 3-Ebenen-Zeichenstudio mit 360°-Farbrad, Sammelmappe, Pinwand/To-Do-Listen mit WebP-Bildern und gemeinsamem Familien-Kalender.
- **🌍 Inklusive Barrierefreiheit (Tigerenten-Edition):** Unsichtbar integrierte Einrast-Magnetmaus, Tremor-Dämpfung, Verweil-Klick (Dwell), 1-Taster-Navigation und 100 % lokale Sprachverarbeitung ohne Stigma auf der Oberfläche.
- **📜 Matrixel Open-Source-Charta:** Jedes Release wird immer inklusive vollständigem Quellcode (`src/`, `server/`, `native/`) ausgeliefert.

### 📦 Installation &amp; Pakete
- **Matrixel Native OS (Ubuntu / Debian x86_64):**
  ```bash
  sudo apt install ./matrixel-native_2.42.3_amd64.deb
  ```
- **Matrixel Linux AppImage (x86_64):**
  ```bash
  chmod +x Matrixel-Linux-v2.25.5.AppImage
  ./Matrixel-Linux-v2.25.5.AppImage
  ```
- **Android Tablet / Smartphone:** `Matrixel-Android-v2.25.5.apk` direkt installieren.
- **Aus dem Quellcode starten:**
  ```bash
  npm install
  npm run build
  npm start
  ```

---

## 🌍 English — Overview

**Matrixel OS** is a sovereign, modular Open-Source AI Operating System for Linux desktops, living-room Raspberry Pi setups, and Android tablets/phones:

- **🏔️ Matrixel Native OS (`v2.42.3`, pure C++20 / Qt6 Vulkan / Wayland):** Zero-browser native Linux GUI &amp; desktop session (`matrixel-native_2.42.3_amd64.deb`) featuring an embedded Wayland compositor, dynamic tile &amp; tandem window physics, 16 hot-reloadable `.mxpack` themes (400 custom vector SVGs), **Heimat Companion** (screen vision + local Faster-Whisper STT + Piper TTS), and **Haus-Bibliothekar** knowledge search.
- **🧱 Shared C++20 Core (`libmx_core` SQLite-v3):** 20 WAL-SQLite tables with clock-independent sequence sync and bit-identical `AES-256-GCM` Zero-Knowledge E2EE across C++20, Node.js, and Android.
- **📱 Portable Everywhere:** Available as native `.deb` (`C++20/Qt6`), standalone Linux `.AppImage`, and Android `.apk` with automatic LAN / Tailscale failover and Wake-on-LAN.
- **❤️ Inclusive Accessibility:** Built-in tremor damping, magnetic target snapping, dwell-click, and 1-switch scanning — dignified, stigma-free, and 100% free &amp; open-source (`MIT`).
