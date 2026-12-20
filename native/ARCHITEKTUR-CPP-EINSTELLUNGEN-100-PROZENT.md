# 🎛️🏛️ MATRIXEL-OS: 100-%-PFLICHTENHEFT FÜR DIE C++20 / QT6 EINSTELLUNGEN
**(1:1-Portierung aller 39 Original-Dateien / 11.375 Zeilen aus `src/components/settings/` & `src/core/orchester/`)**

## 0. Befund & Eiserne Modul-Regel (< 600 Zeilen!)
Im Original-Matrixel umfassen die Einstellungen **39 spezialisierte Dateien (11.375 Zeilen)**. In `native/qml/NativeSettingsWorkspace.qml` existierten bisher nur 464 Zeilen (< 4 %).
Damit jede `.hpp`, `.cpp` und `.qml` Datei **strikt unter 600 Zeilen** bleibt, MUSS die Einstellungs-Zentrale in saubere Einzel-Module unter `native/qml/settings/` und `native/src/os/settings/` aufgeteilt werden (und alle neuen `.qml`-Dateien in `native/qml.qrc` sowie `.cpp`-Dateien in `native/CMakeLists.txt` registriert werden!).
Lösche außerdem die alten Patch-Artefakte in `native/` (`CMakeLists.txt.orig`, `CMakeLists.txt.patch`, `CMakeLists.txt.rej`, `qml.qrc.orig`, `qml.qrc.patch`).

### Pflicht-Dateistruktur (`< 600` Zeilen pro Datei!):
- `native/src/os/MxSettingsEngine.{hpp,cpp}` (Kern-State, JSON-Persistenz `0600`, Change-Journal mit Undo)
- `native/src/os/MxOrchesterKatalog.{hpp,cpp}` (8 Hauptberufe + 28 Einzel-Stationen, Hardware-Begleiter, `ollama pull`, Soundcheck, `ki-stimmbuch.json` Editor)
- `native/src/os/MxSystemVaultAndMigration.{hpp,cpp}` (Verschlüsseltes Settings-Backup OpenSSL AES-256-GCM, Chat-JSON-Export/Import, Linux-Umzugspaket `.tar.gz` + SHA256, Power/Reboot/Recovery-Airbag)
- `native/qml/NativeSettingsWorkspace.qml` (Rahmen, Stammbaum-Layout, Panorama-Rollo vs. Vollbühne)
- `native/qml/settings/SettingsControlDeckBar.qml` (Wohnzimmer/Cockpit-Schalter, Lotsen-Suche, Rollo/Fenster-Wahl, Angst-Bremse „Zuletzt geändert + Zurückstellen“)
- `native/qml/settings/SettingsTreeTrunkNav.qml` (4-Bereiche-Stammbaum mit 11 Ästen, Hex-Codes im Cockpit-Modus, Barrierefreiheit #1 wenn aktiv)
- `native/qml/settings/StageMeinKiTeam.qml` (Reiter 1: Hardware-Begleiter + 8 Hauptberufe + 28 Cockpit-Stationen + Stimmbuch)
- `native/qml/settings/StageKiMotorenUndKeys.qml` (Reiter 2: 5 Cloud-Provider inkl. Test/Favoriten/Custom-Models + Lokale Engine-Profile Dual-URL/WoL + Lokaler Bild-Atelier-Server ComfyUI/Forge)
- `native/qml/settings/StageMeinKontoUndPin.qml` (`0x01`: Profil/Avatar, 2-Schlüssel-E2EE Persönlich vs. Gemeinsam, App-PIN-Sperre)
- `native/qml/settings/StageAussehenUndVerhalten.qml` (`0x02`: System/Hell/Dunkel, 12 Design-Welten, Farbpaletten, 4 Lebenswelten inkl. Kinder, Full/Simple-UI, UI-Zoom 80–140 %, 3 Composer-Warner)
- `native/qml/settings/StageStimmeUndCharakter.qml` (`0x03`: 13 App-Sprachen, Auto-Vorlesen, Begrüßungsklang, Piper/Whisper, Standard-Denktiefe, System-Prompt + Reset)
- `native/qml/settings/StageBenutzerUndRaeume.qml` (`0x04`: Echte Benutzerverwaltung `os-users.json`, Rollen `admin/mitglied/kind/gast`, Raumwahl `👤 Mein Raum` vs. `🏠 Gemeinsam`, `chmod 0700`-Status)
- `native/qml/settings/StageNetzwerkUndSync.qml` (`0x05`: 1-TB-Pi LAN + Tailscale-Fallback, Live-Ping, Auto/Manuell-Sync, `MX-HAUS-1:` Kopplungscode, SSH-Brücke, Supabase/REST-Sync, dynamische Wake-on-LAN-Geräteliste)
- `native/qml/settings/StageSpeicherUndSchloss.qml` (`0x07`: `~/Matrixel-Heimat`, Gemüsegarten vs. Zero-Trust, Zimmer-Schlösser mit eisernem `🔒 Privat`, Zusatz-Mounts, Über-Gedächtnis-DB)
- `native/qml/settings/StageSystemUndSicherung.qml` (`0x08`: 4 Hardware-Kacheln, Dienst-Restart/Reboot/Poweroff, Notfall-Airbag, 1-Klick Linux-Umzugspaket `.tar.gz`, Passwort-verschlüsseltes Settings-Backup, Chat-JSON-Export/Import)
- `native/qml/settings/StageModuleUndKonferenz.qml` (`MOD // APPS` & `NET // P2P`: Alle Bühnen-Schalter, `.mxapp`-Kapsel-Scanner, editierbare Konferenz-KI-Personas & Live-Raum)
- `native/qml/settings/StageBarrierefreiheit.qml` (`A11Y // TIGERENTE`: Experimentell-Banner + `info@matrixel.org`, 3 Mitwachs-Stufen, Start-Rezepte, Magnet/Dwell/Tremor/1-Taster-Scanning, Lupe/Tastatur, 6 Muttersprachen)

---

## 1. Obere Steuerleiste & Cockpit-Telemetrie (`SettingsControlDeckBar.qml`)
Vorlage: `src/components/settings/SettingsControlDeckBar.tsx`, `SettingsBranchStage.tsx`, `SettingsChangeJournal.ts`
1. **Zwei-Welten-Schalter (Muss ECHT wirken, keine Attrappe!):**
   - `🏠 Wohnzimmer` (ruhige Karten, 8 KI-Hauptberufe, klare Alltagssprache)
   - `🎛️ Cockpit / Maschinenraum` (blendet oben in der Bühne sofort das **4-Kachel-Live-Telemetrie-Deck** ein: `USER // ACTIVE CORE`, `ROOT // LINUX CHMOD 700`, `SHIELD // AI-LOCK`, `ROOM // MODULES & PEERS`, zeigt am Stamm die Hex-Codes `0x01–0x08` und schaltet alle 28 Orchester-Einzelstationen + Experten-Parameter frei!).
2. **Lotsen-Volltextsuche (`🔍 Schalter suchen…`):** Durchsucht alle Einstellungs-Karten & Keywords (z. B. „PIN“, „Ollama“, „Tailscale“, „Tremor“, „Backup“, „Lego“) und springt per Klick direkt in den passenden Ast!
3. **Darstellungs-Modus:** Umschalter `Panorama-Rollo` (von oben einziehbar + Knopf `▲ Raufziehen`) vs. `Zentrierte Bühne`.
4. **Angst-Bremse (`ChangeJournal`):** Grüne Statuspille bei jeder Änderung: `Zuletzt geändert: <Name> · (Historie N)` + Knopf **`↺ Zurückstellen`** (echtes 1-Klick-Undo der letzten Einstellungs-Änderung!).

---

## 2. Alle 11 Äste im Detail (0 Auslassungen!)

### Ast #1 (`intelligence` / `0x06 // AI-CORES` — Immer auf Platz #1, außer im Modus Barrierefrei!)
Vorlagen: `MeinKiTeamStage.tsx`, `KiOrchesterKatalog.ts`, `KiHardwareBegleiterBanner.tsx`, `KiStimmbuchEinstellungsKarte.tsx`, `SettingsCloudEnginesSection.tsx`, `SettingsLocalEnginesSection.tsx`, `EaselLocalServerCard.tsx`, `SettingsModelDefaultsCard.tsx`
Besitzt oben **2 Reiter**: **`[🎻 Rollen & KI-Orchester]`** und **`[🔌 Motoren, Schlüssel & GPU-Server]`**.

- **Reiter 1: Rollen & KI-Orchester:**
  - **KI-Hardware-Begleiter-Banner:** Zeigt erkannte GPU/VRAM & lokale Ollama-Modelle, Knopf **`✨ Optimal besetzen`** (automatische Modell-Zuweisung ohne hartcodierte Konstanten anhand der Anforderungsprofile) + aufklappbarer **Ollama-Modell-Installer** (`ollama pull <modellname>` direkt starten mit Live-Status).
  - **Die 8 Hauptberufe (`KiHauptberufPult`, im Wohnzimmer & Cockpit sichtbar):**
    1. `🎩 Dirigent` (`hb.dirigent` – Hauptgespräch & Führung)
    2. `📚 Haus-Bibliothekar` (`hb.bibliothekar` – Kapitel-Index & Wissenssuche)
    3. `🧠 Gedächtnis-Pfleger` (`hb.gedaechtnis` – Verdichten & Faktenkern)
    4. `🛡️ Datenschutz-Zöllner` (`hb.zoellner` – **zwingend 100 % lokal!**)
    5. `🎨 Atelier-Maler & Blick` (`hb.maler` – Bildgenerierung & Vision)
    6. `🛠️ Baumeister & Code` (`hb.baumeister` – Werkbank, Code & Terminal)
    7. `⚡ Flinker Hausgeist` (`hb.hausgeist` – Titel, To-Dos, Übersetzen)
    8. `🗣️ Stimme & Vorleser` (`hb.stimme` – Sprachbefehle & Geschichten)
    *(Jedes Pult mit `MxModelSelector`, ⭐-Sortierung und **`🔊 3s-Soundcheck`** mit rollenspezifischem Prüfsatz!)*
  - **Die 28 Einzel-Stationen (`KiStationsPult`, im Cockpit-Modus mit Suchfeld & Gruppenfilter sichtbar):**
    - Dirigent (4): `st.chat.haupt`, `st.chat.konferenz`, `st.chat.webrecherche`, `st.chat.philosoph`
    - Bibliothekar (4): `st.bib.kapitel`, `st.bib.dokumente`, `st.bib.skizzen`, `st.bib.embedding`
    - Gedächtnis (3): `st.mem.ebene2`, `st.mem.ebene3`, `st.mem.thinking`
    - Zöllner (3, nur lokal!): `st.zoellner.cloudcheck`, `st.zoellner.suche`, `st.zoellner.privat`
    - Maler & Blick (4): `st.atelier.maler`, `st.atelier.vision`, `st.atelier.prompt`, `st.skizze.kinder`
    - Baumeister (5): `st.code.appschrank`, `st.code.werkbank`, `st.code.terminal`, `st.code.bauteil`, `st.skizze.technik`
    - Hausgeist (5): `st.geist.titel`, `st.geist.todo`, `st.geist.dateien`, `st.geist.browser`, `st.geist.dolmetscher`
    - Stimme (3): `st.stimme.befehle`, `st.stimme.meinestimme`, `st.stimme.geschichten`
    *(Jede Station zeigt „Erbt vom Hauptberuf“ oder eigenes Override-Modell + Reset-Knopf auf Vererbung!)*
  - **KI-Stimmbuch-Karte (`~/.local/share/matrixel/system/ki-stimmbuch.json`):** Live-Editor für Rollen-Prompts, Temperaturen & Schwellenwerte + Pfad kopieren + Reset auf Default.

- **Reiter 2: Motoren, API-Schlüssel & Lokale GPU-Server:**
  - **Alle 5 Cloud-Provider (`gemini`, `openai`, `anthropic`, `openrouter`, `mistral`):** API-Key eingeben / aus Zwischenablage einfügen, Auge (Zeigen/Verbergen), **Live-Verbindungstest**, Speichern (`0600`), Löschen. Live-Modellkatalog neu laden, Modelle aktivieren/ausblenden, **`⭐` Favoriten markieren**, **eigene Modell-ID hinzufügen (`CustomCloudModelEntry`)**, Modell-Standardparameter (`temperature`, `topP`, `maxTokens`, `thinking`) pro Modell pflegen.
  - **Lokale Engine-Profile (`EngineProfile[]`):** Profile anlegen/wechseln/löschen (`Ollama`, `LM Studio`, `llama.cpp`, `vLLM`, `OpenAI-kompatibel`), **Dual-URL** (`Heimnetz-URL` z. B. `http://127.0.0.1:11434` + `Tailscale-Fallback-URL`), `temperature`, `numCtx` (Kontextgröße z. B. `8192`–`131072`), `keep_alive`, Modelle ein-/ausblenden, Wake-on-LAN-Karte.
  - **Lokaler Bild-Atelier-Server (`EaselLocalServerCard`):** Typ (`ComfyUI :8188`, `Forge/A1111 :7860`, Custom), Server-URL + Live-Test, Schalter **`Vor dem Malen Ollama-VRAM automatisch freigeben`**, lokales Upscaling.

### Ast #2 (`account` / `0x01 // IDENTITY` — Mein Konto, 2-Schlüssel-E2EE & PIN)
Vorlagen: `MeinKontoUndSchluesselStage.tsx`, `SettingsE2EECard.tsx`, `SettingsAppLockCard.tsx`
- Rufname, Avatar-Emoji/Bild, aktuelle Rolle & Direkt-Button zur Benutzerverwaltung.
- **2-Schlüssel-E2EE-Karte:** Getrenntes Tresor-Passwort für **1. Persönlicher Schlüssel (`👤 Mein Raum`)** und **2. Gemeinsamer Familienschlüssel (`🏠 Gemeinsam`)**.
- **Geräte-App-Sperre (`App-PIN`):** PIN setzen/ändern/ausschalten, Auto-Sperr-Timer (z. B. Nie / 5 Min / 15 Min / Sofort sperren), echt verdrahtet mit `OsAppLockOverlay`.

### Ast #3 (`appearance` / `0x02 // VISUALS` — Aussehen, 12 Welten & Verhalten)
Vorlagen: `SettingsAppearanceAndVoiceStage.tsx`, `SettingsBehaviorTab.tsx`, `SettingsZoomCard.tsx`
- **Lichtstimmung:** `System` | `☀️ Hell` | `🌙 Dunkel` (live!).
- **Alle 12 Design-Welten:** Visuelle Auswahlkarten (`Studio`, `Minimal`, `Kristall-Glas`, `Skulptur`, `Büttenpapier`, `Klemmbaustein`, `Schattenbühne`, `Steampunk`, `Klassik XP`, `Retro 95`, `Kosmos`, `Matrix`) + Nachladen eigener Designs aus `designs.json`.
- **Akzent-Farbpaletten:** Auswahl der Farbpalette (z. B. Smaragd, Ozean, Bernstein, Rose, Violett, Schiefer).
- **4 OS-Lebenswelten:** `🖍️ Kinder` | `🏠 Wohnzimmer` | `🎛️ Cockpit / Hacker` | `🐯 Barrierefrei`.
- **Oberflächen-Umfang (`uiMode`):** `Volle Ausstattung` vs. `Ruhiger Einfach-Modus`.
- **Stufenloser UI-Zoom (`uiZoom`):** Regler `80 %` bis `140 %` + Knopf `100 % Standard`.
- **3 Composer-Hinweis-Schalter (`Warner`):** `Archiv-Hinweis`, `Web-Suche-Hinweis`, `Denktiefe-Hinweis`.

### Ast #4 (`voice` / `0x03 // VOICE & PERSONA` — Sprache, Stimme & KI-Charakter)
Vorlage: `SettingsAppearanceAndVoiceStage.tsx` (`branch === 'voice'`)
- **Oberflächen-Sprache:** Auswahl aus den unterstützten App-Sprachen (`Deutsch`, `English`, `Türkçe`, `Українська`, `Hrvatski`, `العربية`, `Français`, `Español`, `Italiano`, `Polski`, `Nederlands`, `Português`, `日本語`) inkl. Live-Umschaltung via `MxSprachDienst`.
- **Sprachausgabe & Mikrofon:** Schalter `🔊 KI-Antworten automatisch vorlesen`, Schalter `🎵 Begrüßungsklang beim Start`, Wahl der lokalen Stimme (`Piper` / System) & Spracherkennung (`Whisper` lokal) + Probe-Sprechen.
- **Standard-Denktiefe (`thinkingMode`):** `✨ Automatik` | `⚡ Aus / Minimal` | `🧠 Mittel` | `🔬 Hoch (Tiefes Nachdenken)`.
- **Persönlicher KI-Charakter (`systemPrompt`):** Mehrzeiliger Editor + Knopf `Standard wiederherstellen`.

### Ast #5 (`users` / `0x04 // USERS` — Benutzer & Linux-Räume `chmod 0700`)
Vorlage: `BenutzerUndRaeumeStage.tsx`
- **0 hartcodierte Namen im QML!** Liest/schreibt dynamisch `~/.local/share/matrixel/system/os-users.json`.
- Benutzer anlegen, umbenennen, Emoji & Rolle (`👑 Admin`, `👤 Mitglied`, `🐣 Kind`, `🧳 Gast` mit Auto-Wipe beim Abmelden) ändern, Benutzer wechseln, Benutzer löschen.
- Umschalter **Aktiver Arbeits- & Sync-Raum:** `👤 Mein persönlicher Raum` vs. `🏠 Gemeinsames Wohnzimmer`.
- Anzeige & 1-Klick-Reparatur der physischen Linux-Verzeichnisrechte (`chmod 0700` für `users/<id>` & `Privat`, `chmod 0770` für `Gemeinsam`).

### Ast #6 (`network` / `0x05 // NETWORK` — 1-TB-Pi, Tailscale, Kopplung, SSH & Cloud)
Vorlagen: `VerbindungenNetzwerkStage.tsx`, `SettingsCloudSyncSection.tsx`, `SettingsLocalWakeOnLanCard.tsx`
- **1-TB-Raspberry-Pi Heim-Sync:**
  1. `Heim-LAN Adresse` (`http://192.168.0.145:3000`)
  2. `Unterwegs / Tailscale-Fallback` (`http://100.122.208.56:3000`)
  - Sync-Raum (`waro-heimat`), Sync-Modus (`Automatisch per Echtzeit-SSE` vs. `Manuell`), Live-Ping-Latenzanzeige & Knopf `🔄 Jetzt synchronisieren`.
- **1-Klick Haus-Kopplungscode (`MX-HAUS-1:…`):** Code generieren & kopieren + Eingabefeld, um auf einem neuen PC/Tablet einen Haus-Code direkt einzulesen!
- **SSH- & Pi-Terminal-Brücke:** SSH-Ziel (`matrixel@192.168.0.145`), Port & Verbindungstest.
- **Dynamische Multi-PC Wake-on-LAN-Liste:** Beliebige Rechner hinzufügen/bearbeiten/löschen (`Name`, `MAC-Adresse`, `Broadcast-IP`, Knopf `⚡ Aufwecken` lokal + via `/api/wake-pc` am Pi; keine fest im QML einprogrammierten MACs!).
- **Optionaler externer Cloud-Sync (`Supabase` / Custom PostgREST):** URL, Anon-Key, E-Mail/Passwort-Anmeldung & Status.

### Ast #7 (`storage` / `0x07 // STORAGE` — Heimat-Ordner, Mounts & `🔒 KI-Schloss`)
Vorlage: `SettingsWorkspaceFolderCard.tsx`
- Heimat-Basispfad (`~/Matrixel-Heimat`) & freie GB-Anzeige.
- **KI-Grundregel (`defaultPolicy`):** `🌿 Gemüsegarten (Offen außer 🔒 Privat)` vs. `🛡️ Zero-Trust (Standardmäßig alles für KI gesperrt)`.
- **Zimmer-Liste mit Live-KI-Schloss-Umschaltern:** `🔒 Privat` (eisern & unumgehbar verriegelt!), `Dokumente`, `Bilder`, `Skizzenatelier`, `Screenshots`, `Gemeinsam`.
- **Zusätzliche Ordner / Netzwerk-Mounts einhängen:** Pfad hinzufügen (z. B. `~/Projekte`, `/mnt/nas`, USB-Medien) & aushängen.
- **Über-Gedächtnis-Datenbank (Ebene 3):** Kartenzähler, `🔒`-Karten-Übersicht, Sicherung & Pflege.

### Ast #8 (`system` / `0x08 // SYSTEM` — Sicherung, Linux-Umzug, Hardware & ⏻ Power)
Vorlagen: `SystemUndSicherungStage.tsx`, `OsLinuxMigrationCard.tsx`, `SettingsDataVaultSection.tsx`
- **4 Live-Hardware-Kacheln:** CPU + °C, RAM (belegt/gesamt), SSD (frei/gesamt GB), `🛡️ /recovery Airbag`-Status.
- **Power- & Rettungs-Deck (mit Sicherheits-Bestätigung):**
  - `🛟 Auf letzte stabile Version zurücksetzen (Notfall-Airbag, 0 Datenverlust)`
  - `🔄 Matrixel-Dienst neu starten`
  - `⚡ Maschine neu starten (Reboot)`
  - `⏻ Maschine sauber herunterfahren (Poweroff)`
- **1-Klick Linux-Umzugspaket (`OsLinuxMigrationCard`):** Erstellt ein komplettes `.tar.gz`-Umzugspaket (`~/.local/share/matrixel` + Schalter `inkl. ~/Matrixel-Heimat`) mit Größe (MB), Zeitstempel und **SHA-256-Prüfsumme** in `~/Matrixel-Tresor/` sowie Import eines Umzugspakets!
- **Komplett-Tresor & Verschlüsseltes Einstellungs-Backup (`SettingsDataVaultSection`):**
  - Alle Gespräche als `.json` exportieren & `.json` wieder importieren (über `MxDateiDialog`, keine weißen GTK-Dialoge!).
  - **Passwort-verschlüsseltes Einstellungs-Backup (`matrixel-settings-backup.enc.json` via OpenSSL AES-256-GCM / PBKDF2):** Sichert und restauriert mit Passwort + Auge-Button alle Einstellungen, Engine-Profile, API-Schlüssel und das Ebene-3-Über-Gedächtnis!
  - Auto-Snapshot-Intervall (7 / 14 Tage) + manueller SQLite-`VACUUM INTO`-Snapshot.

### Ast #9 (`modules` / `MOD // APPS`) & Ast #10 (`conference` / `NET // P2P`)
Vorlagen: `SettingsModulesAndLanguageCard.tsx`, `SettingsConferenceTab.tsx`, `ConferenceAiPersonaCard.tsx`
- **Werkzeuge & Kapseln (`modules`):** Ein-/Ausschalter für `Bild-Atelier`, `Skizzenatelier`, `Schreibtisch`, `Werkbank`, `Terminal-Brücke`, `Haus-Bibliothekar`, `To-Do-Board`, `Kalender`, `Mediaplayer`; Scanner & Verwaltung eigener Kapseln in `~/Matrixel/apps/`.
- **Konferenz & Direkt-Funk (`conference`):** Editierbare **KI-Persona-Karten** (Anlegen/Löschen, Name, Emoji, Akzentfarbe, Modell via `MxModelSelector`, individueller Rollen-Prompt), Rundenanzahl, Moderations-Stil & gemeinsamer Live-Raum-Code.

### Ast #11 (`accessibility` / `A11Y // TIGERENTE` — Barrierefreiheit)
Vorlage: `BarrierefreiheitStage.tsx`
- **Sortier-Gesetz:** Standardmäßig ganz unten an Position #11; sobald Lebenswelt = `barrierefrei`, **automatisch ganz oben auf Position #1**!
- **Pflicht-Hinweisbanner (bernsteinfarben):** `⚠️ Experimentell — Vorschläge und Tester dringend erwünscht, bitte melden!` + 1-Klick-Kopierknopf für `info@matrixel.org`.
- **Live-Hauptschalter** (`Tigerenten-Assistenz jetzt aktivieren`), `Beim Systemstart automatisch starten` & Knopf `🐯 Tigerenten-Schnellmenü öffnen`.
- **Die 3 mitwachsenden Bühnen-Stufen:**
  1. `🐣 1. Kinder-Nest (4 Riesen-Kacheln: Meine Stimme, Geschichten, Malen, Spiel)`
  2. `🌱 2. Mitwachs-Modus (Volles Matrixel-OS mit aktivem Einrast-Magnet & Verweil-Klick)`
  3. `🎙️ 3. Reine Sprach-Ruhe (Gar keine Knöpfe – ruhige Gedächtnistafel)`
- **1-Klick Start-Rezepte:** `Sanfter Einstieg`, `Starkes Zitter-Polster (Tremor)`, `1-Taster-Scanning`, `Reine Augen-/Kopfmaus`.
- **Alle Motorik- & Seh-Regler:** Magnet-Einrast-Radius (`px`), Verweil-Klick-Zeit (`400–2500 ms`), **Zitter-/Tremor-Dämpfung (`Sanft` | `Mittel` | `Starkes Ruhe-Polster`)**, **1-Taster-Wanderlicht (Scanning)** Ein/Aus + Geschwindigkeit (`ms`), Klick-Ton, Bildschirmlupe (`100–160 %`), Bildschirmtastatur sowie alle **6 Muttersprachen (`DE, TR, UK, HR, AR, EN`)**.
