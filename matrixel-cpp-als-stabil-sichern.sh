#!/usr/bin/env bash
set -e

STAMP=$(date +%Y%m%d-%H%M%S)
STABLE_ROOT="$HOME/Matrixel-Tresor/Native-Stabil"
SNAP_DIR="$STABLE_ROOT/stabil-$STAMP"

# Bevorzuge explizites Argument; sonst die gerade LAUFENDE matrixel-native Instanz (/proc/PID/exe); sonst native/bin/matrixel-native
if [ -n "${1:-}" ]; then
  SRC_BIN="$1"
else
  RUN_PID=$(pgrep -x matrixel-native | head -n 1 || true)
  if [ -n "$RUN_PID" ] && [ -r "/proc/$RUN_PID/exe" ]; then
    SRC_BIN="/proc/$RUN_PID/exe"
  else
    SRC_BIN="$HOME/Matrixel/native/bin/matrixel-native"
  fi
fi

if [ ! -r "$SRC_BIN" ]; then
  echo "FEHLER: Binary $SRC_BIN nicht gefunden oder nicht lesbar!"
  exit 1
fi

mkdir -p "$SNAP_DIR/bin" "$SNAP_DIR/source-snapshot"
cp -fL "$SRC_BIN" "$SNAP_DIR/bin/matrixel-native"
chmod 755 "$SNAP_DIR/bin/matrixel-native"
[ -d "$HOME/Matrixel/native/share" ] && rsync -a "$HOME/Matrixel/native/share/" "$SNAP_DIR/share/"
for sub in src qml core; do
  [ -d "$HOME/Matrixel/native/$sub" ] && rsync -a "$HOME/Matrixel/native/$sub/" "$SNAP_DIR/source-snapshot/$sub/"
done
[ -f "$HOME/Matrixel/native/CMakeLists.txt" ] && cp -f "$HOME/Matrixel/native/CMakeLists.txt" "$SNAP_DIR/source-snapshot/CMakeLists.txt"

VER=$("$SNAP_DIR/bin/matrixel-native" --version 2>/dev/null | tr -d '\n' || true)
[ -z "$VER" ] && VER=$(grep -E '^project\(matrixel-native VERSION' "$HOME/Matrixel/native/CMakeLists.txt" 2>/dev/null | awk '{print $3}' || echo "unbekannt")
SHA=$(sha256sum "$SNAP_DIR/bin/matrixel-native" | awk '{print $1}')
SIZE=$(stat -c%s "$SNAP_DIR/bin/matrixel-native")

cat > "$SNAP_DIR/INFO.txt" <<EOF
Zeitpunkt: $STAMP
Version: $VER
Quelle: $SRC_BIN
Groesse: $SIZE Bytes
SHA256: $SHA
EOF

ln -sfn "$SNAP_DIR" "$STABLE_ROOT/aktuell"

# Behalte die letzten 10 stabilen C++-Snapshots im Tresor
ls -1dt "$STABLE_ROOT"/stabil-* 2>/dev/null | tail -n +11 | xargs -r rm -rf

echo "✅ Stabile Matrixel-C++-Version im Tresor verankert: $SNAP_DIR (v$VER | $SHA)"
