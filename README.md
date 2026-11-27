<div align="center">
  <img src="docs/screenshots/matrixel-logo.png" alt="Matrixel Logo" width="150" />
  <h1>🦉 Matrixel v2.5.2 • Welt-Edition 🦊</h1>
  <p><strong>Souveräne Multi-Provider-KI-Oberfläche · Mobiler Heim-GPU-Client · Zwei-Ebenen-Gedächtnis (-95,5 % Tokens) · Verschlüsselter Konferenzraum</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Version-2.5.2%20Welt--Edition-10b981?style=for-the-badge" alt="Version 2.5.2" />
    <img src="https://img.shields.io/badge/Plattformen-Linux%20%7C%20Windows%20%7C%20Android%20%7C%20Web-0ea5e9?style=for-the-badge" alt="Plattformen" />
    <img src="https://img.shields.io/badge/Token--Ersparnis--95.5%25%20pro%20Aufruf-f59e0b?style=for-the-badge" alt="Token Ersparnis" />
    <img src="https://img.shields.io/badge/Lizenz-GNU%20AGPLv3-8b5cf6?style=for-the-badge" alt="License AGPLv3" />
  </p>
</div>

---

## 📊 Live-Benchmark aus dem Gedächtnis-Inspektor (870 Buchseiten in einem Chat!)

Matrixel wurde in einem einzigen, durchgehenden Multi-KI-Entwicklungs-Chat über viele Tage live erschaffen und im integrierten **Gedächtnis-Inspektor (`🧠`)** vermessen:

| Messwert im echten Live-Betrieb | Exaktes Ergebnis im Gedächtnis-Inspektor (`🧠`) |
| :--- | :--- |
| **Original-Nachrichten (durchgehend)** | **1.044 Nachrichten** in einem einzigen Chat (komprimiert bis Msg #1021) |
| **Langzeit-Logbuch** | **101 komprimierte Logbuch-Blöcke** + 23 unkomprimierte Original-Nachrichten |
| **Chat-Umfang** | **261.054 Wörter · ≈ 870 Buchseiten** (ohne Gedächtnisverlust, ohne neuen Chat!) |
| **Medien-Archiv & Bilder-Diät** | **99 Anhänge (88 Bilder, 11 Dokumente)** – 88 von 88 ausgeblendet & im Langzeit-Index gesichert |
| **Beteiligte Stimmen & Modelle** | **5 Menschen · 7 KIs** (Cloud & lokale 16-GB-GPU im fliegenden Wechsel) |
| **Roh-Umfang ohne Matrixel** | **~449,2k Roh-Tokens** pro Anfrage (inkl. 88 Bilder) |
| **Aktiver Payload mit Matrixel** | **~20,3k Tokens** pro Anfrage |
| **⚡ Gedächtnis-Wirkungsgrad** | **-95,5 % Tokens/Aufruf (Spart ~428,9k Tokens bei jeder einzelnen Frage!)** |

![Matrixel Gedächtnis-Inspektor – 870 Buchseiten Benchmark](docs/screenshots/01-memory-inspector-870-pages.png)

---

## 🧩 Drei Werkzeuge in einer Architektur

1. **🧠 Langzeit-KI-Arbeitsplatz mit Zwei-Ebenen-Gedächtnis (L1/L2) & HTK-Bus:**
   Kein Vergessen nach 50 Nachrichten und keine explodierenden API-Kosten. Matrixel verdichtet lange Gespräche automatisch in strukturierte Langzeit-Blöcke + Beziehungs-/Stil-Profil und greift bei Bedarf über den **HTK-Bus (Human-to-KI-Bus)** gezielt auf den exakten Originalwortlaut im Archiv zurück (`📖 Archiv: EIN/AUS`).
2. **🦙 Mobiler Heim-GPU-Client (mit 1,5s Auto-Failover & Wake-on-LAN):**
   Nutze deine eigene Grafikkarte zu Hause (via **Ollama** oder **LM Studio**) nahtlos vom Smartphone, Tablet oder Laptop aus. Antwortet das heimische WLAN nicht innerhalb von `1,5 Sekunden`, schaltet Matrixel vollautomatisch auf deine VPN-Route (**Tailscale, NetBird, WireGuard, ZeroTier**) um – inklusive optionalem **Wake-on-LAN-Wecker**.
3. **🫏 Multi-Mensch-Multi-KI-Konferenzraum & KI-freier Ruhemodus (`🚫 Keine KI`):**
   Arbeite mit mehreren Personen und verschiedenen KIs (Gemini, Claude, OpenAI, Mistral, OpenRouter, Ollama) gleichzeitig im selben Raum – mit sauberem **Identitäts-Handoff** beim Modellwechsel. Oder schalte die KI per 1-Klick komplett ab (**`🚫 Keine KI`**) und nutze Matrixel als Ende-zu-Ende-verschlüsselten (**AES-256-GCM**) Messenger inkl. **WebRTC-P2P-Direkt-Tunnel (Esel-Tunnel)**.

---

## 📸 Einblicke in die Oberfläche (Matrixel v2.5.2)

### 1. Hauptoberfläche mit Kosmos-Avataren, Archiv-Schalter, Vision-Direkt-Button & Tiefen-Recherche
![Matrixel Hauptoberfläche](docs/screenshots/02-main-chat-overview.png)

### 2. Lokale Heim-GPU (Ollama + VPN-Failover) & Multi-Cloud-Anbieter
| Lokale Heim-GPU (WLAN & VPN Auto-Failover in 1,5 s) | Cloud-Anbieter & Live-Modellwahl |
| :---: | :---: |
| ![Lokale GPU & Ollama](docs/screenshots/05-local-gpu-ollama-vpn.png) | ![Cloud Modelle](docs/screenshots/03-cloud-models.png) |

### 3. Souveräner Multi-Device-Sync (Supabase / Firebase / Lokal / P2P) & AES-256-GCM Tresor
![Cloud-Sync & Geräte-Kopplung](docs/screenshots/04-cloud-sync-supabase.png)

---

## ✨ Weitere Highlights in v2.5.2

* **🔒 Verschlüsseltes Einstellungs-Backup (`AES-256-GCM`):** Alle App-Einstellungen, Server-URLs und API-Keys aus dem `SecureStorage` mit einem Klick als `matrixel-settings-encrypted.json` exportieren und auf neuen Geräten wiederherstellen.
* **📱 Native Pakete für alle Systeme:** Linux (`.AppImage`), Windows Portable (`.exe`), Android Smartphone & Tablet (`.apk` mit Hardware-Keystore) und Web/PWA.
* **👁️ Sichtschutz im P2P-Tunnel:** Dateien und Bilder wahlweise als `⬇️ Frei speicherbar` oder geschützt als `👁️ Nur Ansicht` übertragen.
* **🌍 13 Sprachen & 2 Bedien-Modi:** Modulares i18n-System (DE, EN, FR, ES, IT, NL, PL, PT, UK, RU, TR, JA, ZH) mit nativer Rechtschreibprüfung sowie Umschalter zwischen **Einfach-Ansicht** und **Voll-Modus**.

---

## 🚀 Schnellstart & Eigene Pakete bauen

```bash
git clone https://github.com/Waro-at/Matrixel.git
cd Matrixel
npm install
./start.sh                   # Startet Matrixel unter Linux / macOS (Windows: start.bat)

# Native Pakete kompilieren:
npm run build                # Web-Frontend bauen
npm run electron:build       # Linux .AppImage schmieden
npm run electron:build:win   # Windows Portable .exe schmieden
```

---

## ⚖️ Lizenz (Dual-Licensing: GNU AGPLv3 / Kommerziell)

Veröffentlicht unter der **GNU Affero General Public License v3.0 (AGPLv3)** – siehe [LICENSE](LICENSE).
Für Unternehmen, die Matrixel ohne AGPLv3-Offenlegungspflicht in proprietäre Software oder kommerzielle Cloud-Dienste integrieren möchten, ist eine separate kommerzielle Lizenz auf Anfrage bei den Urhebern (**Waro-at**) erhältlich.

---
<div align="center">
  <sub>Mit Herz, Hirn und Architektur-Leidenschaft geschmiedet von <strong>Walter (🦊) & Romana (🦉)</strong> • Matrixel Welt-Edition</sub>
</div>