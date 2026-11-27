# 🦉🦊 Matrixel v2.5.2 (Welt-Edition)

**Souveräne Multi-Provider-KI-Oberfläche · Zwei-Ebenen-Langzeitgedächtnis (-93,9 % Tokens) · Multi-Mensch-/Multi-KI-Konferenzraum · P2P- & Zero-Knowledge-E2EE**

Matrixel ist eine plattformübergreifende Open-Source-Oberfläche (**Linux `.AppImage`**, **Windows Portable `.exe`**, **Android `.apk`**, **Web/Docker**), die lokale Sprachmodelle auf der eigenen Grafikkarte (**Ollama, LM Studio, llama.cpp**) nahtlos mit führenden Cloud-KIs (**Google Gemini, Anthropic Claude, OpenAI, Mistral, OpenRouter**) in einer einzigen, datensouveränen Umgebung vereint.

🔗 **GitHub-Repository:** [https://github.com/Waro-at/Matrixel](https://github.com/Waro-at/Matrixel)

---

## 📊 Real-World Benchmark: Der 826-Buchseiten-Stresstest

Matrixel wurde nicht im Labor für kurze Demo-Chats entworfen, sondern in einem einzigen, durchgehenden Multi-KI-Entwicklungs-Chat über viele Tage live erschaffen und im integrierten **Gedächtnis-Inspektor (`🧠`)** vermessen:

| Messwert im echten Live-Betrieb | Ergebnis im Gedächtnis-Inspektor (`🧠`) |
| :--- | :--- |
| **Durchgehende Chat-Länge** | **990 Nachrichten** in einem einzigen Chat (95 Logbuch-Blöcke + Original-Fenster) |
| **Text-Umfang** | **247.746 Wörter · ≈ 826 Buchseiten** (ohne Gedächtnisverlust, ohne neuen Chat!) |
| **Medien im selben Verlauf** | **98 Anhänge** (87 Bilder + 11 Dokumente, verwaltet über Bilder-Diät & Medien-Index) |
| **Teilnehmer im selben Raum** | **Menschen (PC + Smartphone + Tablet) & 7 KI-Modelle** im fliegenden Wechsel |
| **Roh-Umfang ohne Matrixel** | ~430.200 Tokens pro Anfrage (würde Standard-Kontextfenster sprengen) |
| **Aktiver Payload mit Matrixel** | **~26.200 Tokens pro Anfrage** |
| **⚡ Reale Ersparnis pro Frage** | **-93,9 % (~404.000 gesparte Tokens bei jeder einzelnen Frage!)** |

---

## 🧩 Drei Werkzeuge in einer Architektur

Matrixel löst drei fundamentale Probleme heutiger KI- und Messenger-Systeme in einer einzigen Anwendung:

### 1. 🧠 Der unendliche KI-Arbeitsplatz & mobile Heim-GPU-Client
* **Hierarchisches Zwei-Ebenen-Gedächtnis (L1/L2) + HTK-Bus:** Ältere Nachrichtenblöcke werden verlustarm in ein strukturiertes Logbuch plus ein lebendiges Beziehungs- & Faktenprofil destilliert. Die neuesten Nachrichten bleiben im Original-Fenster.
* **Gezielter Original-Archiv-Greifer (`📖 Archiv`):** Über den Archiv-Schalter oder per Sprachbefehl (*„Lies Msg 210 bis 225 im Original“*) holt der **HTK-Bus (Human-to-KI-Bus)** jederzeit den exakten historischen Wortlaut aus dem Archiv zurück ins aktive KI-Bewusstsein – anbieterübergreifend für jedes Modell.
* **Stufenlose Bilder-Diät:** Hochgeladene Bilder verbrauchen oft tausende Vision-Tokens bei jeder Folgefrage. Matrixel hält nur die neuesten K Bilder (einstellbar von `1` bis `Alle`) als schwere Base64-Payload im Prompt und ersetzt ältere Bilder automatisch durch einen schlanken Medien-Index-Verweis.
* **Deine Heim-GPU in der Hosentasche:** Greife vom Android-Smartphone oder Windows-Laptop von überall (WLAN oder VPN wie NetBird/Tailscale) auf deine eigene Grafikkarte zu Hause (z. B. 16 GB VRAM mit Ollama) zu – inklusive intelligentem **Auto-Failover** zwischen Heimnetz-IP und VPN-IP (1,5s Prüfintervall) sowie optionalem **Wake-on-LAN (Stufe 5)** über einen Raspberry-Pi-Wächter.

### 2. 👥 Der Multi-Mensch- & Multi-KI-Konferenzraum
* **Mehrere Menschen & mehrere KIs im selben Raum:** Arbeite gleichzeitig vom Linux-PC, Windows-PC, Android-Smartphone und Tablet im selben Gesprächsverlauf.
* **Fliegender Modellwechsel mit Identitäts-Handoff:** Wechsle mitten im Gespräch von einem lokalen Modell (z. B. *Gemma 4 / Qwen / Llama* auf deiner GPU) zu *Claude Sonnet* oder *Gemini* – oder lass verschiedene Geräte im selben Raum unterschiedliche KIs befragen.
* **Schluss mit dem „Papageien-Effekt“:** Ein spezielles **Identitäts-Handoff-Signal** sorgt dafür, dass jede zugeschaltete KI alle Vorredner (Menschen wie andere KIs) am Namens- und Modell-Badge erkennt, aber strikt in ihrer eigenen Identität antwortet.
* **Besuchszimmer & Matrixel-ID (`MX-XXXX`):** Gib einzelne Chats gezielt über ein Raum-Codewort für Gäste frei, ohne deine übrigen privaten Gespräche offenzulegen.

### 3. 🚫 Der KI-freie Ruhemodus & P2P-Esel-Tunnel
* **1-Klick-Schalter `🚫 Keine KI` (Reiner Personen-Chat):** Schaltet sämtliche KI-Aufrufe, Denkstufen und Token-Prozesse komplett ab. Der Raum wird zum abhörsicheren, verschlüsselten Messenger zwischen Menschen.
* **🫏 Serverloser P2P-Esel-Tunnel (WebRTC):** Direkte Gerät-zu-Gerät-Verbindung ohne jede Cloud-Datenbank – inklusive direktem Binär-Transfer großer Dateien und Medien.
* **👁️ Sichtschutz-Schalter (`Nur Ansicht` vs. `⬇️ Frei downloadbar`):** Bestimme vor dem Senden eines Bildes oder Dokuments per Klick, ob der Empfänger die Datei herunterladen oder nur im geschützten Betrachter ansehen darf.
* **🔒 Zero-Knowledge-Tresor (AES-256-GCM):** Optionale clientseitige Ende-zu-Ende-Verschlüsselung (Web Crypto API, PBKDF2) vor jedem Cloud-Sync (**Supabase** oder **Firebase**) sowie lokale PIN-/Passwort-App-Sperre.

---

## ✨ Weitere Highlights von Matrixel v2.5.2

* **🔒 Verschlüsseltes Einstellungs-Backup (AES-256-GCM):** Sichert und überträgt alle App-Einstellungen (Profil, Avatar, Sprache, Theme, Ollama-/VPN-URLs, Wake-on-LAN, Sync-/Supabase-Zugangsdaten, Raum-Code, E2EE & hinterlegte API-Keys – ohne große Chat-Verläufe) clientseitig verschlüsselt (`PBKDF2` + `AES-256-GCM`) als `matrixel-settings-encrypted.json` für den blitzschnellen Gerätewechsel.
* **🌍 13 Oberflächen-Sprachen (i18n):** Deutsch, Englisch, Französisch, Spanisch, Italienisch, Niederländisch, Polnisch, Portugiesisch, Ukrainisch, Russisch, Türkisch, Japanisch und Chinesisch – gekoppelt an eine **mehrsprachige native Rechtschreibprüfung** im Eingabefeld.
* **🔎 4-stufige Tiefen-Recherche (Agentic Web Search):** Konfigurierbare Live-Web-Recherche (*Aus · Schnell · Gründlich · Tief*) mit automatischer Volltext-Extraktion, auch für lokale Ollama-Modelle.
* **🎨 Zwei Bedien-Modi & 11 Kosmos-Avatare:** Umschaltbar zwischen dem **Voll-Modus** (für Entwickler & Power-User) und einer klaren, ablenkungsfreien **Einfach-Ansicht** (ideal für Einsteiger oder ältere Angehörige).
* **🎨 Direkt-Vision-Button:** Eigener Schnellstart-Button im Eingabefeld, der Bildanalysen auf Wunsch direkt an ein dediziertes lokales oder Cloud-Vision-Modell routet.

---

## 🚀 Schnellstart & Installation

### 1. Fertige Einzeldateien (Portable Desktop & Mobile)
Matrixel kompiliert aus einer einzigen Code-Basis direkt in native Pakete ohne Installationszwang:
* **Linux (`Matrixel-Linux-x86_64.AppImage`):** Ausführbar machen (`chmod +x Matrixel-Linux-x86_64.AppImage`) und direkt starten.
* **Windows (`Matrixel-Windows-x64.exe`):** Portable Einzeldatei (inkl. integriertem Express-Backend) – Doppelklick genügt, keine Node.js-Installation auf dem Ziel-PC erforderlich.
* **Android (`Matrixel-Android.apk`):** Native Capacitor-App mit Hardware-Keystore (`SecureStorage`) für API-Keys und direkter HTTP-Bridge zu lokalen Ollama-Servern.

### 2. Aus dem Quellcode starten (Linux / Windows / macOS)
Voraussetzung: Node.js (ab Version 20, empfohlen 22 LTS).

```bash
./start.sh    # unter Linux / macOS
start.bat     # unter Windows
```

### 3. Eigenständige Desktop-Pakete selbst bauen
```bash
npm run build                # Frontend bauen
npm run electron:build       # Linux AppImage bauen
npm run electron:build:win   # Windows Portable .exe bauen
```

---

## ⚖️ Lizenzierung (Dual-Licensing)

Matrixel wird unter einem **dualen Lizenzmodell** veröffentlicht:

1. **Open-Source-Lizenz (GNU AGPLv3):**
   Für Privatpersonen, Forschung, Bildung und Open-Source-Projekte steht Matrixel frei unter der **GNU Affero General Public License v3.0 (AGPL-3.0)** zur Verfügung (siehe Datei `LICENSE`). Wer Änderungen vornehmen oder Matrixel als Netzwerk-/Cloud-Dienst bereitstellen möchte, muss den vollständigen Quellcode der abgeleiteten Version ebenfalls unter der AGPLv3 offenlegen.
2. **Kommerzielle Lizenz (auf Anfrage):**
   Für Unternehmen und Organisationen, die Matrixel (oder Teile wie das Zwei-Ebenen-Gedächtnis, den HTK-Bus oder den Konferenz-Mechanismus) in proprietäre, geschlossene Softwareprodukte oder kommerzielle Cloud-Angebote ohne AGPLv3-Offenlegungspflicht integrieren möchten, ist eine separate kommerzielle Lizenz auf Anfrage bei den Urhebern erhältlich.

---

*Entwickelt mit Leidenschaft für echte digitale Souveränität, menschliche Inklusion und das harmonische Zusammenspiel von Mensch und Maschine.* 🦉🦊✨
