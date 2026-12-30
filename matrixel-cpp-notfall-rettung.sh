#!/usr/bin/env bash
set -e

STAMP=$(date +%Y%m%d-%H%M%S)
STABLE_ROOT="$HOME/Matrixel-Tresor/Native-Stabil"
STABLE_CUR="$STABLE_ROOT/aktuell"
RESCUE_DIR="$HOME/Matrixel-Tresor/Sicherheitskopien/vor-cpp-notfall-reset-$STAMP"

if [ ! -x "$STABLE_CUR/bin/matrixel-native" ]; then
  MSG="FEHLER: Keine gesicherte stabile C++-Version unter $STABLE_CUR/bin/matrixel-native gefunden!"
  echo "$MSG"
  command -v zenity >/dev/null 2>&1 && zenity --error --title="Matrixel C++ Notfall-Rettung" --text="$MSG" 2>/dev/null || true
  exit 1
fi

STABLE_TARGET=$(readlink -f "$STABLE_CUR")
STABLE_INFO=""
[ -f "$STABLE_TARGET/INFO.txt" ] && STABLE_INFO=$(cat "$STABLE_TARGET/INFO.txt")

echo "=================================================================="
echo "🛟 MATRIXEL C++ NOTFALL-RETTUNG ($STAMP)"
echo "Ziel-Stand: $STABLE_TARGET"
echo "=================================================================="

# 1. Aktuelle (evtl. defekte) Binary + C++-Quellen vorab sichern (0 Verlust! Nutzerdaten in ~/.local/share/matrixel werden NIE berührt!)
echo "🛡️ [1/4] Sichere aktuellen C++-Stand nach $RESCUE_DIR ..."
mkdir -p "$RESCUE_DIR/bin"
if [ -f "$HOME/Matrixel/native/bin/matrixel-native" ]; then
  cp -f "$HOME/Matrixel/native/bin/matrixel-native" "$RESCUE_DIR/bin/matrixel-native"
fi
for sub in src qml core share; do
  if [ -d "$HOME/Matrixel/native/$sub" ]; then
    rsync -a "$HOME/Matrixel/native/$sub/" "$RESCUE_DIR/$sub/"
  fi
done
[ -f "$HOME/Matrixel/native/CMakeLists.txt" ] && cp -f "$HOME/Matrixel/native/CMakeLists.txt" "$RESCUE_DIR/CMakeLists.txt"

# 2. Eventuell haengenden matrixel-native Prozess sauber beenden
echo "🛑 [2/4] Beende eventuell hängende matrixel-native Instanz ..."
pkill -TERM -x matrixel-native 2>/dev/null || true
sleep 0.8
pkill -KILL -x matrixel-native 2>/dev/null || true

# 3. Letzte stabile C++-Binary + share/ + source-snapshot atomar wiederherstellen
echo "🔄 [3/4] Stelle letzte stabile C++-Version wieder her ..."
mkdir -p "$HOME/Matrixel/native/bin" "$HOME/.local/bin"
cp -f "$STABLE_CUR/bin/matrixel-native" "$HOME/Matrixel/native/bin/matrixel-native.tmp"
chmod 755 "$HOME/Matrixel/native/bin/matrixel-native.tmp"
mv -f "$HOME/Matrixel/native/bin/matrixel-native.tmp" "$HOME/Matrixel/native/bin/matrixel-native"
ln -sf "$HOME/Matrixel/native/bin/matrixel-native" "$HOME/.local/bin/matrixel-native"

if [ -d "$STABLE_CUR/share" ]; then
  mkdir -p "$HOME/Matrixel/native/share"
  rsync -a --delete "$STABLE_CUR/share/" "$HOME/Matrixel/native/share/"
fi
if [ -d "$STABLE_CUR/source-snapshot" ]; then
  for sub in src qml core; do
    if [ -d "$STABLE_CUR/source-snapshot/$sub" ]; then
      rsync -a --delete "$STABLE_CUR/source-snapshot/$sub/" "$HOME/Matrixel/native/$sub/"
    fi
  done
  [ -f "$STABLE_CUR/source-snapshot/CMakeLists.txt" ] && cp -f "$STABLE_CUR/source-snapshot/CMakeLists.txt" "$HOME/Matrixel/native/CMakeLists.txt"
fi

# 4. Stabile C++-Version direkt starten!
echo "🚀 [4/4] Starte letzte stabile Matrixel C++ Version ..."
mkdir -p "$HOME/.cache/matrixel/logs"
nohup "$HOME/Matrixel/native/bin/matrixel-native" > "$HOME/.cache/matrixel/logs/matrixel-native-rettung.log" 2>&1 & disown
sleep 1.0

if pgrep -x matrixel-native >/dev/null 2>&1; then
  command -v notify-send >/dev/null 2>&1 && notify-send "🛟 Matrixel C++ Notfall-Rettung" "Letzte stabile C++-Version ($(basename "$STABLE_TARGET")) läuft wieder! (0 Datenverlust)" 2>/dev/null || true
  echo "✅ Fertig! Matrixel C++ läuft wieder mit der letzten stabilen Version."
else
  ERR_TAIL=$(tail -n 15 "$HOME/.cache/matrixel/logs/matrixel-native-rettung.log" 2>/dev/null || true)
  command -v zenity >/dev/null 2>&1 && zenity --error --title="Matrixel C++ Startfehler" --text="Start fehlgeschlagen:\n$ERR_TAIL" 2>/dev/null || true
  exit 1
fi
