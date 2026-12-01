#!/usr/bin/env bash
cd "$HOME/Matrixel" || exit 1

# Prüfen, ob der Matrixel-Server auf Port 3000 schon antwortet – sonst automatisch starten
if ! curl -sf http://127.0.0.1:3000 >/dev/null 2>&1; then
  nohup "$HOME/Matrixel/node_modules/.bin/tsx" "$HOME/Matrixel/server.ts" > /tmp/matrixel-server.log 2>&1 & disown
  for i in $(seq 1 20); do
    if curl -sf http://127.0.0.1:3000 >/dev/null 2>&1; then break; fi
    sleep 0.5
  done
fi

# Eigenständiges Matrixel-App-Fenster öffnen
if command -v chromium >/dev/null 2>&1; then
  chromium --app=http://localhost:3000 >/dev/null 2>&1 & disown
elif command -v google-chrome >/dev/null 2>&1; then
  google-chrome --app=http://localhost:3000 >/dev/null 2>&1 & disown
elif command -v brave-browser >/dev/null 2>&1; then
  brave-browser --app=http://localhost:3000 >/dev/null 2>&1 & disown
else
  xdg-open http://localhost:3000 >/dev/null 2>&1 & disown
fi
