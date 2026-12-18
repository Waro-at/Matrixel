# 🐧🏛️ MATRIXEL-OS: DAS GROSSE LINUX-BETRIEBSSYSTEM-KONZEPT
**Stand:** Dezember 2026 · **Architektur-Leitbild:** Eigenständiges, quelloffenes Linux-Betriebssystem ohne Fremd-Desktop (PC, Wohnzimmer-Monitor, 1-TB-Raspberry-Pi & Lebenshilfe-Edition).

---

## 🎯 1. Grundsatz: Warum Matrixel-OS ernst genommen wird
Ein echtes Betriebssystem beweist sich nicht über bunte Spielereien, sondern über **verlässliche Hardware-, Dateisystem- und Netzwerk-Herrschaft**:
1. **Null Fremd-Desktop-Abhängigkeit:** Matrixel steuert Ton (`PipeWire/wpctl`), Netzwerk (`NetworkManager/nmcli` + `Tailscale`), Bluetooth Classic & BLE (`bluetoothctl`), USB-Laufwerke (`udisksctl`), Bildschirm (`xrandr/wlr-randr`) und Controller (`evdev/Gamepad`) direkt selbst.
2. **Echte Mehrbenutzer- & Prozess-Isolation:** Jeder Mensch im Haus (`walter`, `romana`, `junior`, `gast`) besitzt seinen eigenen geschützten Heimat-Raum (`0700`), ein gemeinsames Wohnzimmer und ein serverseitig erzwungenes **🔒 KI-Schloss**.
3. **Uhrmacher-Modularität:** Jede Schicht besteht aus schlanken OOP-Klassen (< 600 Zeilen), geschützten Steckdosen-Apps (`<AppFrame>`) und einem kugelsicheren Notfall-Airbag (`~/Matrixel-Stabil`).

---

## 🗺️ 2. Die 6 Ausbau-Säulen (Vorlage für unsere nächsten Bau-Etappen)

### ✅ SÄULE A: Linux System-Cockpit, Audio, Bluetooth LE & Xbox-Controller (LIVE!)
- **Frei schwebendes System-Cockpit (Portal):** Niemals in Leisten abgeschnitten, 100 % kontrastfest (`data-mx-tint="studio"`).
- **Profi-Audio-Diagnose:** Ausgangs-Umschaltung (HDMI / Boxen / Kopfhörer), Stereo-Prüfung (`◀ Links`, `🔊 Beide`, `Rechts ▶`), Linux-Sprachtest (`spd-say`) & 16-stufiger Live-Mikrofon-Pegelmesser.
- **Konnektivität & HID:** WLAN-Umgebungsscan, Tailscale-Status, Bluetooth/BLE-Scanner & Kopplung sowie native **Xbox-/Gamecontroller-Steuerung** (`OsGamepadEngine`: Stick = Wohnzimmer-Zeiger, A = Klick, B = Zurück, Y = Schnellstarter – 100 % kompatibel mit *Microsoft Adaptive Controller*).

---

### 🌐 SÄULE B: Netzwerk-Dateimanager (`OsNetworkMountEngine` – NÄCHSTER KERN-BAUSTEIN!)
Direkt im Matrixel-Dateimanager entsteht neben *Heimat*, *Wohnzimmer* und *Wechselmedien* die Sektion **„🌐 Netzwerk & Server“**:
1. **Automatische Geräte-Entdeckung (Zero-Config):**
   - Findet automatisch alle **Tailscale-Maschinen** (z. B. `matrixel-pi` 1-TB-Server, Romanas PC) sowie lokale **mDNS / Avahi**-Freigaben (`avahi-browse -rt _smb._tcp` / `_sftp-ssh._tcp`).
2. **Protokoll-Brücke ohne Root-Gefahr:**
   - **SFTP / SSHFS:** 1-Klick-Einbindung von Linux-Rechnern und dem Raspberry Pi über vorhandene SSH-Schlüssel.
   - **SMB / CIFS:** Einbindung von NAS-Systemen (Synology/QNAP), Fritz!Box-NAS und Windows-Freigaben via `gio mount` bzw. Benutzer-Mountpunkt unter `~/Matrixel-Heimat/users/<id>/Netzwerk/`.
   - **WebDAV / Nextcloud:** Direkte Cloud-Ordner-Einbindung als echtes Laufwerk.
3. **Sicherheits-Garantie:**
   - Zugangsdaten verschlüsselt im Benutzer-Tresor; jedes Netzlaufwerk trägt standardmäßig das **🔒 KI-Schloss** (KI liest nur mit ausdrücklicher Freigabe!).

---

### 🗣️👁️ SÄULE C: Lokale Neuronale Linux-Stimme & Wahrnehmungs-Sensorik
Damit Sprachausgabe und Barrierefreiheit unter Linux **ohne Internet, ohne Cloud-Kosten und ohne DSGVO-Hürden** klinisch zuverlässig arbeiten:
1. **Lokale Piper-TTS Engine (`LinuxPiperTtsService`):**
   - Natürliche neuronale Offline-Stimmen (Deutsch, Englisch + Muttersprachen) lokal in < 50 ms auf PC & Raspberry Pi – kein stummer Browser mehr!
2. **Lokales Whisper-Diktat (`whisper.cpp` / GPU):**
   - Blitzschnelle Offline-Spracherkennung auf der RX 9070 XT bzw. Pi.
3. **Präzisions-Sensorik (Lebenshilfe / Tigerenten-Modul):**
   - Echter **Ein-Augen-Pupillen-Schwerpunkt-Tracker** mit 1-Klick-Kalibrierung, Tremor-feste Magnet-Rastung, 1-Taster-Wanderlicht und Xbox-Adaptive-Taster.

---

### 🖥️ SÄULE D: Display-, Multimonitor- & Wohnzimmer-Skalierung (`LinuxDisplayController`)
- Auslesen und Schalten aller Ausgänge (`HDMI-1`, `DP-1`) über `xrandr` / `wlr-randr`.
- **Wohnzimmer-DPI-Stufen:** 100 % (Schreibtisch), 125 % (Laptop), 150 % / 175 % (Fernseher / Sofa-Abstand).
- **Absteck-Schutz:** Keine verlorenen Fenster auf ausgeschalteten Zweitmonitoren; Nachtlicht-Filter für abends.

---

### ⚙️🖨️ SÄULE E: Prozess-Wächter, GPU-Telemetrie & Drucken (`CUPS`)
1. **Matrixel Task- & Hardware-Wächter:**
   - Live-Anzeige für CPU-Last, Temperatur, RAM, SSD-Gesundheit (SMART) und **AMD/NVIDIA GPU-VRAM** (für lokale Ollama-Modelle).
   - Sauberes Beenden hängender Hintergrund-Jobs per 1-Klick.
2. **Treiberloses Linux-Drucken (`IPP Everywhere / CUPS`):**
   - Automatische Erkennung von WLAN-/LAN-Druckern und direktes PDF-Drucken aus Chat, Dateimanager und Skizzenatelier.

---

### 🚀 SÄULE F: Reine Kiosk-/Session-Maschine & Paket-Brücke
- **Eigene Login-Session (`/usr/share/xsessions/matrixel.desktop` & Wayland-Cage):** Beim Einschalten startet direkt Matrixel-OS ohne Umweg über KDE/GNOME.
- **Kontrollierte System-Updates:** Vor jedem Update automatischer Schnappschuss in `~/Matrixel-Stabil`; bei Fehlern bringt der Hardware-/Boot-Airbag das System in 3 Sekunden zurück.

---

## 📋 Wie wir dieses Dokument nutzen
Sage im Chat einfach jederzeit:
- *„Setz jetzt **Säule B (Netzwerk im Dateimanager)** aus `KONZEPT-LINUX-OS.md` um!“*
- *„Als Nächstes bauen wir **Säule C (Lokale Piper-Stimme)**!“*
- *„Weiter mit **Säule D (Multimonitor & Wohnzimmer-Zoom)**!“*
