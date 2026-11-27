#!/bin/bash
cd "$HOME/Matrixel"

# Prüfen, ob Matrixel-Server auf Port 3000 schon läuft, sonst im Hintergrund starten
if ! nc -z localhost 3000 2>/dev/null; then
    nohup npm run dev > /tmp/matrixel-server.log 2>&1 &
    # Kurz warten, bis der lokale Server bereit ist
    for i in {1..15}; do
        if nc -z localhost 3000 2>/dev/null; then break; fi
        sleep 1
    done
fi

# Matrixel als eigenständiges Linux-App-Fenster öffnen
if command -v google-chrome >/dev/null 2>&1; then
    google-chrome --app=http://localhost:3000 &
elif command -v chromium >/dev/null 2>&1; then
    chromium --app=http://localhost:3000 &
elif command -v brave-browser >/dev/null 2>&1; then
    brave-browser --app=http://localhost:3000 &
else
    xdg-open http://localhost:3000 &
fi
