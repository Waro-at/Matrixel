#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST_DIR="$ROOT_DIR/native/core/third_party/sqlite3"
if [[ -f "$DEST_DIR/sqlite3.c" && -f "$DEST_DIR/sqlite3.h" ]]; then
  exit 0
fi
mkdir -p "$DEST_DIR"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
echo "[libmx_core] Lade offizielle SQLite 3.49.1 Amalgamation..."
curl -fsSL "https://www.sqlite.org/2025/sqlite-amalgamation-3490100.zip" -o "$TMP_DIR/sqlite.zip"
unzip -q -o "$TMP_DIR/sqlite.zip" -d "$TMP_DIR"
cp "$TMP_DIR/sqlite-amalgamation-3490100/sqlite3.c" "$TMP_DIR/sqlite-amalgamation-3490100/sqlite3.h" "$DEST_DIR/"
echo "[libmx_core] sqlite3.c + sqlite3.h bereit in $DEST_DIR"
