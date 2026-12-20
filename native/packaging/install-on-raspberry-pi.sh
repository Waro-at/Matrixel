#!/usr/bin/env bash
# Matrixel Native OS (C++20 / Qt6 / Wayland) – 1-Klick Native ARM64 Builder für Raspberry Pi 4/5 (Debian Trixie/Bookworm)
set -e
echo "🍓 Baue Matrixel Native OS v2.26.0 nativ auf ARM64 (0% Browser / C++20 / Qt6 / Wayland)..."
sudo apt-get update
sudo apt-get install -y build-essential cmake ninja-build pkg-config libsqlite3-dev \
  qt6-base-dev qt6-declarative-dev qt6-wayland-dev qt6-wayland \
  qml6-module-qtquick qml6-module-qtquick-controls qml6-module-qtquick-layouts \
  qml6-module-qtquick-window qml6-module-qtwayland-compositor speech-dispatcher alsa-utils

SRC_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cmake -S "$SRC_DIR" -B /tmp/mx-pi-cpp-build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build /tmp/mx-pi-cpp-build -j"$(nproc)"
mkdir -p "$SRC_DIR/bin"
install -m 755 /tmp/mx-pi-cpp-build/matrixel-native "$SRC_DIR/bin/matrixel-native"
echo "✅ Fertig! Startbar via: $SRC_DIR/bin/matrixel-native"
