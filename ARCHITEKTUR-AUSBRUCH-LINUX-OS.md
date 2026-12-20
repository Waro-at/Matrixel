# 🏔️🐧 MATRIXEL NATIVE OS: DER ECHTE AUSBRUCH (0 % BROWSER)
**Status:** Verbindliches Übergeordnetes Schneepflug-Konzept (ab v2.23.1)
**Technik-Kern:** Reines C++20 + Qt 6 / QtQuick (Vulkan SceneGraph) + QtWaylandCompositor + Linux D-Bus / forkpty / PipeWire / OpenSSL.
**Zielzustand:** 100 % kompilierte Linux-Oberfläche (~20 MB Binary, ~120 MB RAM, 0 % Browser/Node-Zwang) + nativer Android-ARM64-Build aus demselben C++-Kern.

## Das „Rechte-Spalte-Prinzip“ (Visuelle Strangler-Fig-Ablösung ohne 1 Tag Stillstand)
Ab Etappe 1/2 bildet das kompilierte C++20-Programm (`matrixel-native`) als echter Wayland-Compositor das äußere Betriebssystem:
- **Linke Spalte (Temporäre Arbeitsbrücke):** Das bestehende Matrixel v2.23.1 läuft rahmenlos als eingebetteter Wayland-Client weiter, damit Chat, KI-Werkbank und 1-TB-Pi-Sync während des Umbaus lückenlos nutzbar bleiben.
- **Rechte Spalte (Wachsendes 100-%-C++-Land):** Hier docken sofort echte native Linux-Apps (LibreOffice, GIMP, VLC) rahmenlos an UND hier entsteht Modul für Modul das native C++20-Matrixel.
- **Schneepflug-Effekt:** Jedes in der rechten C++-Spalte fertiggestellte Modul schaltet sein altes Gegenstück links ab – bis die rechte C++-Spalte 100 % des Bildschirms einnimmt und der alte Web-Unterbau komplett entfällt.

## Die 7 Schneepflug-Etappen (von jetzt bis 100 % Nativ)
1. **Etappe 1 – C++20/Qt6-Vulkan-Rahmen & 12-Design-Engine (`native/`):** CMake/Ninja-Build (< 2s inkrementell), gemeinsame `designs.json`-Farbengine, Spalten-Teiler & obere Systemleiste.
2. **Etappe 2 – Wayland-Compositor (`MxWaylandCompositor`):** Linke Spalte bettet Bestands-Matrixel rahmenlos via Wayland ein; rechte Spalte bettet beliebige native Linux-Apps (GIMP, LibreOffice) inkl. Hardware-🔒-KI-Schloss ein.
3. **Etappe 3 – Rechte Spalte Teil 1 (Linux-Nervensystem):** Echtes C++ `forkpty`-Terminal, 0-ms `QtDBus`-Cockpit (`NetworkManager` WLAN, `BlueZ`, `PipeWire`, `UDisks2`, `UPower`, `Polkit`) & nativer C++ Multi-Instanz-Dateimanager + `xdg-desktop-portal`.
4. **Etappe 4 – Rechte Spalte Teil 2 (Alltags-Apps & Tigerenten-OS):** Natives C++ Notiz-/To-Do-Board, Kalender, Haus-Bibliothekar, Vulkan/ROCm-Atelier (RX 9070 XT + `whisper.cpp` + `piper`) & systemweiter Wayland/`AT-SPI2` Tigerenten-Modus für ALLE Linux-Programme.
5. **Etappe 5 – Rechte Spalte wird 100 % (C++ KI-Chat, Orchester & 1-TB-Pi-Sync):** Native C++ Streaming-Provider, `ki-stimmbuch.json`, 0-ms C++ Datenschutz-Zöllner & OpenSSL-E2EE-Heim-Sync -> **Abschaltung der linken Web-Spalte (100 % Browserfrei!)**.
6. **Etappe 6 – Offizielle Linux-Login-Session (`matrixel-os.desktop`):** Wählbare Wayland-Session in GDM/SDDM (parallel zum bestehenden Desktop, 0 % Aussperr-Gefahr), `DRM/KMS` Multimonitor & Wayland-Lockscreen (`ext-session-lock-v1`).
7. **Etappe 7 – Native C++ Android-APK, `matrixel-os.deb` & Lebenshilfe-Boot-ISO:** Ein-Befehl-Debian-Paket, Raspberry-Pi-Build & Boot-Stick-Image.

## Eiserne Uhrmacher-Gesetze für `native/`
- Jede `.hpp` / `.cpp` Datei strikt < 600 Zeilen, klares C++20-OOP mit Interfaces.
- Gemeinsame Datenhaltung in `~/Matrixel-Heimat` & `~/Matrixel-Tresor` via Kernel-`inotify` (`QFileSystemWatcher`) und atomarem `.tmp + fsync + rename`.
- Kompilier-Trockendock in `/tmp/mx-cpp-build` vor jedem Live-Start.
