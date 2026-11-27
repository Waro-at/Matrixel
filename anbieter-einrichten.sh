#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Fehler: Node.js wurde nicht gefunden. Bitte Node.js (ab Version 20, empfohlen 22+) installieren: https://nodejs.org"
  exit 1
fi

node setup-anbieter.mjs
