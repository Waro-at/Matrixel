#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Fehler: Node.js wurde nicht gefunden. Bitte Node.js (ab Version 20, empfohlen 22+) installieren: https://nodejs.org"
  exit 1
fi

if [ ! -f ".env" ]; then
  if [ -f ".env.example" ]; then
    cp ".env.example" ".env"
  fi
  if [ -f "setup-anbieter.mjs" ] && [ -t 0 ]; then
    node setup-anbieter.mjs --first-run
  else
    echo "Hinweis: .env wurde angelegt. Fuege bei Bedarf spaeter Anbieter ueber ./anbieter-einrichten.sh hinzu."
  fi
fi

if [ ! -d "node_modules" ]; then
  echo "Installiere Abhaengigkeiten (einmalig)..."
  npm install
fi

if [ ! -d "dist" ]; then
  echo "Erstelle Matrixel-Build..."
  npm run build
fi

PORT="${PORT:-3000}"
URL="http://localhost:${PORT}"

echo "Starte Matrixel auf ${URL} ..."

(
  sleep 2
  if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 || true
  elif command -v open >/dev/null 2>&1; then
    open "$URL" >/dev/null 2>&1 || true
  fi
) &

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
export NODE_ENV=production

if [ "$NODE_MAJOR" -ge 22 ]; then
  exec node server.ts
else
  exec npx tsx server.ts
fi
