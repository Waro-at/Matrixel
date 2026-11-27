# Matrixel — Feature-Handbuch

Matrixel ist ein moderner Multi-Modell-KI-Client für **lokale Sprachmodelle** (Ollama, LM Studio, llama.cpp) und **Cloud-Provider** (Google Gemini, OpenRouter, Anthropic Claude, OpenAI, Mistral AI) – für Desktop-Browser, Self-Hosting und Android (Capacitor).

---

## Kernfunktionen im Überblick

### 1. Multi-Mensch- & Multi-KI-Konferenz
- **Gemischte Gespräche:** Wechsle innerhalb derselben Konversation beliebig zwischen verschiedenen Anbietern und Modellen (z. B. Gemini, OpenRouter/Claude, ChatGPT, Ollama) oder diskutiere mit mehreren Personen über unterschiedliche Geräte.
- **Kosmos-Avatar-Profile:** Jeder Teilnehmer kann lokal auf seinem Gerät einen eigenen Anzeigenamen sowie ein Profilbild (aus der Kosmos-Galerie oder als eigenes Foto) festlegen; die Anzeige von Avatar-Bildern im Chat ist optional umschaltbar.
- **Klare Absender-Zuordnung:** Jede Nachricht trägt Metadaten zu Absender, Provider und Modellnamen (`Matrixel (Provider • Modell)`).

### 2. Nahtloses Modell-Handoff (Anti-Papageien-Schutz)
- **Explizite Identitäts-Übergabe:** Vor jeder Anfrage prüft Matrixel anhand der letzten Assistenten-Nachricht, ob ein Modell- oder Providerwechsel stattgefunden hat. Beim Umschalten injiziert Matrixel automatisch einen klaren Identitäts- und Perspektiven-Hinweis in den System-Prompt, sodass das neue Modell niemals die Rolle, den Namen oder das Selbstverständnis eines vorherigen Modells im Verlauf nachahmt („Identity Bleed“).
- **Saubere Verlaufs-Tags ohne Stapel-Effekt:** Teilnehmer-Präfixe im Prompt (`[KI Gemini]: …`, `[KI OpenRouter]: …`) werden ausschließlich beim Aufbau der Anfrage ergänzt. Gleichzeitig untersagt der System-Prompt eigene `[KI ...]:`-Präfixe, und ein Filter bereinigt empfangene, gespeicherte sowie ältere Nachrichten von führenden oder gestapelten `[KI ...]:`-Ketten.

### 3. HTK-Bus Resonanz-Gedächtnis (Zwei-Ebenen-Langzeitgedächtnis)
- **Sliding Window + Stenographie-Logbuch:** Ältere Nachrichten werden im Hintergrund automatisch in kompakte Blöcke komprimiert, während ein permanentes Stil- und Faktenprofil mitwächst.
- **Kontrast-Verstärkung:** Wiederkehrende oder gezielt aus dem Archiv abgerufene Themen bleiben bei weiteren Komprimierungen geschärft erhalten, während einmalige Nebensächlichkeiten ausdünnen.
- **Archiv-Schalter (Ein/Aus):** Über den Toggle **Archiv: AN / AUS** neben dem Eingabefeld steuerst du pro Gespräch jederzeit, ob die KI auf unkomprimierte Originalnachrichten zugreifen darf.
- **Universeller Original-Recall & Tool-Calling:** Alle Provider (Gemini, OpenRouter, Claude, OpenAI, Mistral, Ollama, LM Studio) unterstützen bei freigegebenem Archiv sowohl proaktiven Zuruf-Abruf (*„Lies die letzten 35 Nachrichten“*, *„erster Block mit …“*) als auch – bei kompatiblen APIs – echtes `recall_chat_history`-Tool-Calling.
- **Sichtbarer Archiv-Indikator:** Geladene Originalbereiche werden direkt an der KI-Antwort als Hinweis (*„Archiv-Zugriff: X Originalnachrichten (Msg A–B) ins Bewusstsein geladen“*) angezeigt und mitsynchronisiert.

### 4. Web-Recherche & Datenschutz (Zero-Prompt-Leak)
- **Lokale Modelle:** Bei aktiviertem Web-Schalter formuliert dein lokales Modell zuerst einen anonymisierten, kurzen Suchbegriff ohne persönliche Chat-Daten; nur dieser Suchbegriff wird abgerufen.
- **Cloud-Modelle:** Gemini nutzt natives Grounding / `urlContext`; externe Cloud-Anbieter erhalten auf Wunsch live abgerufene Web-Quellen.

### 5. Dokumente, Bilder & Sprachfunktionen
- **PDF-, Text- & Bild-Analyse:** Anhänge bis 18 MB (per Datei-Auswahl, Drag & Drop ins Eingabefeld oder direktes Einfügen aus der Zwischenablage via `Strg+V` bzw. Rechtsklick-Kontextmenü → *Einfügen (Text / Bild)*, inkl. automatischer Umwandlung kopierter Linux-Dateipfade wie `/home/.../foto.jpg` oder `file:///...` über `/api/read-local-file` und Zeitstempel-Namen für Screenshots) inklusive automatischer Bild-Komprimierung und Text-Extraktion für lokale und Cloud-Modelle.
- **Native Rechtsklick-Kontextmenüs:** Sowohl im Chat-Eingabefeld (*Einfügen (Text / Bild)*, *Kopieren*, *Ausschneiden*, *Eingabe leeren*) als auch auf jeder Chat-Nachricht (*Markierung kopieren*, *Ganze Nachricht kopieren*, Zitieren, Vorlesen, Export, Löschen).
- **Bildgenerierung:** Direkte Bild-Erzeugung und -Bearbeitung über Gemini-Bildmodelle.
- **Spracheingabe & Vorlesen:** Mikrofon-Diktat (Web Speech API / Recorder-Fallback) und hybride Sprachausgabe.
- **Export:** Gespräche als JSON (Backup/Import) oder formatiertes PDF exportieren.

### 6. Geräteübergreifender Cloud-Sync (Firebase & Supabase), Offline-Persistenz & Sicherheit
- **Modularer Sync-Provider-Umschalter (`matrixel_sync_provider`):** In den Einstellungen unter **Cloud-Sync & Geräte-Kopplung** lässt sich jederzeit zwischen **Firebase Firestore**, **Supabase (PostgreSQL + Realtime)** und **Nur Lokal (Aus)** wechseln – zusätzlich gesteuert über einen globalen Cloud-Sync-Schalter (**Circuit Breaker** `matrixel_cloud_sync_enabled`), der ausgehende und eingehende Sync-Aufrufe sofort stoppt.
- **Supabase-Integration (`@supabase/supabase-js`):** Konfigurierbar über `.env` (`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`, dynamisch bereitgestellt über `/api/config`) oder direkt in den UI-Einstellungen (`matrixel_supabase_url` / `matrixel_supabase_anon_key`). Unterstützt sowohl E-Mail/Passwort-Login (`supabase.auth`) als auch optionalen **Direkt-Raum-Sync** per gemeinsamer Raum-ID, PostgreSQL-Tabellen (`conversations`, `messages`), RLS-Policies, Supabase Realtime (`postgres_changes`) sowie eine aufklappbare **1-Klick „SQL-Setup für Supabase kopieren“**-Vorlage.
- **Optionales Firebase Auth + Firestore (Blaze-kompatibel):** Synchronisiert Chats, Ordner, Nachrichten, Gedächtnisblöcke und Archiv-Indikatoren zwischen PC, Browser und Android (inkl. nativer E-Mail/Passwort-Anmeldung für Android WebViews).
- **Echte Offline-Persistenz & Local-First-Mirror:** Firestore nutzt `persistentLocalCache` (Multi-Tab IndexedDB-Cache) plus einen lokalen Sicherungs-Mirror (`matrixel.offlineBackupMirror.v1`). Lokale Chats werden bei Verbindungsverlust niemals von leeren Cache-Snapshots überschrieben und synchronisieren sich bei Reconnect automatisch.
- **Sparsamer Delta-Sync & optionales 30-Nachrichten-Limit:** Listener verarbeiten geänderte Dokumente via `docChanges()` bzw. Wasserzeichen (`timestamp` / `updatedAt`). Der Sparmodus **„Nur letzte 30 Nachrichten laden“** (`matrixel_sync_limit_enabled`) sowie der Button **„Kompletten Verlauf laden“** erlauben jederzeit den Wechsel zwischen kompaktem Start und vollständigem Verlauf.
- **Abschaltbarer Software-Limit-Wächter:** Der **„Software-Limit-Wächter (Notbremse bei hohem Traffic)“** (`matrixel_quota_guard_enabled`) ist standardmäßig **AUS** (ideal für den Firebase Blaze-Plan) und löscht alte Sperr-Flags automatisch beim Start – künstliche Software-Blockaden treten nicht auf.
- **Sichere Key-Verwaltung:** Im Self-Hosting über `.env` (mit automatischem Live-Reload bei Änderungen) oder Cloud-Secrets; in nativen Android-Builds verschlüsselt im Geräte-Keystore (`SecureStorage`).

### 7. Clean-State beim neuen Chat & wählbare Standard-KI
- **Automatischer Schalter-Reset:** Beim Starten eines neuen Chats werden die Schalter **Archiv** (`Archiv: AUS`) und **Internet / Web-Suche** (`Web: AUS`) automatisch und unabhängig vom vorherigen Chat auf `AUS` (`false`) zurückgesetzt, sodass jedes neue Gespräch ohne unbeabsichtigten Archiv- oder Web-Zugriff beginnt.
- **Wählbare Standard-KI:** Über das Stern-Symbol direkt neben der Modellauswahl im Header, im Modell-Menü oder in den **Modell-Einstellungen** lässt sich jeder Cloud- oder lokale Anbieter samt Modell als **Standard-KI** festlegen (`matrixel_default_provider` / `matrixel_default_model` im `localStorage`). Jeder neue Chat startet automatisch mit dieser bevorzugten Standard-KI (ohne bereits gespeicherte Chats zu verändern).

### 8. Dynamische Gemini Live-Modellliste & Modell-Bereinigung
- **Live-Abruf via Google API:** Genau wie bei OpenRouter lassen sich für Google Gemini aktuelle Modelle direkt über `GET https://generativelanguage.googleapis.com/v1beta/models` (auf `generateContent` gefiltert und ohne `models/`-Präfix) nachladen – sowohl über den Server-Proxy (`/api/gemini/models`) als auch im nativen Android-/Desktop-Modus (`native-direct`) mit dem lokal verschlüsselten Key.
- **UI & manuelle Modell-ID:** In den **Modell-Einstellungen** und direkt im **Modellauswahl-Menü** stehen der Button **Live-Liste laden / Modelle neu laden** sowie eine optionale Eingabe für benutzerdefinierte Gemini-Modell-IDs bereit; die statische Fallback-Liste enthält zudem aktuelle Modelle wie `gemini-3.1-pro-preview`, `gemini-2.5-pro` und `gemini-2.5-flash`.
- **Übersichtliche Modell-Listen:** In den **Modell-Einstellungen** lässt sich jedes geladene oder hinterlegte Modell (Gemini, OpenRouter, Claude, OpenAI, Mistral, Ollama, LM Studio – z. B. `nomic-embed-text`) per Papierkorb-/Entfernen-Button aus der Liste löschen bzw. ausblenden und bei Bedarf wiederherstellen.

### 9. Bild-KI (Vision-Direktsenden) & Automatische Bilder-Diät
- **Automatische Client-Komprimierung:** Beim Anhängen von `JPEG`-, `PNG`- oder `WebP`-Bildern im Chat-Eingabefeld skaliert Matrixel die Aufnahme automatisch per HTML5-Canvas (unter Beibehaltung des Seitenverhältnisses) auf maximal **1280 px Kantenlänge** und komprimiert sie als `image/jpeg` mit Qualität **`0.82`**, um Bandbreite und Vision-Tokens zu sparen.
- **Konfigurierbare Bild-KI im Gedächtnis-Router:** In den **Verhalten / Gedächtnis-Router-Einstellungen** lässt sich eine dedizierte **Bild-KI (für Direkt-Senden bei Bildanhängen)** aus allen aktiven lokalen und Cloud-Modellen wählen (Standard: `ollama` / `gemma4` bzw. erstes verfügbares lokales Modell, gespeichert im `localStorage` unter `visionProvider` und `visionModel`).
- **Einmaliges Direkt-Senden per Strichmännchen-Button:** Sobald mindestens ein Bild angehängt ist und die konfigurierte Bild-KI vom aktuellen Chat-Modell abweicht, erscheint direkt links neben dem Sende-Pfeil ein runder, an das aktive Farbschema angepasster Einmal-Senden-Button (Strichmännchen an Staffelei). Ein Klick sendet **nur diese eine Bildanfrage** an die gewählte Bild-KI (inklusive passendem Modell-Badge an der Antwort) – das aktive Hauptmodell des Chats bleibt unverändert erhalten, sodass die nächste Textnachricht nahtlos wieder über das Hauptmodell läuft.
- **Bilder-Diät im Chat-Verlauf (Image Retention Slider):** Im **Gedächtnis-Inspektor** regelt ein stufenloser Schieberegler (`1` bis `Alle`, Standard `3`, gespeichert unter `imageRetentionCount`), wie viele der neuesten Nachrichten echte Base64-Bilddaten an die KI-API mitführen. Ältere Bilder bleiben im UI und Cloud-Speicher vollständig erhalten, werden im API-Payload jedoch durch einen kurzen Texthinweis ersetzt – unabhängig davon, ob das Zwei-Ebenen-Gedächtnis aktiviert oder deaktiviert ist.

### 10. Lokale KI mit Heimnetz- & Tailscale-Fallback-Routing
- **Zwei getrennte URL-Felder:** Für lokale Provider (Ollama, LM Studio, llama.cpp) stehen in den **Modell-Einstellungen** zwei separate Felder bereit: **1. Heimnetz-URL (Primär / WLAN)** (`ollamaBaseUrl`) und **2. Tailscale / Unterwegs-URL (Automatischer Fallback)** (`ollamaFallbackUrl`).
- **Automatisches 1,5-s-Failover & Sticky-Cache:** `resolveActiveOllamaUrl` (im Client und im `/api/local-proxy`) prüft zuerst die primäre Heimnetz-URL mit einem kurzen Verbindungs-Timeout von **1500 ms** und schaltet bei Nichterreichbarkeit nahtlos auf die Tailscale-Fallback-URL um. Die erfolgreiche Route wird für **5 Minuten** im Speicher gehalten (und bei Verbindungsfehlern sofort neu ermittelt), sodass unterwegs keine unnötige Wartezeit entsteht.
- **Aktive Routen-Anzeige:** In den Modell-Einstellungen, in der Statusleiste des Eingabefelds sowie im Modellauswahl-Menü zeigt Matrixel live an, welcher Weg aktiv genutzt wird (`🏠 Heimnetz aktiv` oder `🌐 Tailscale-Fallback aktiv`).

