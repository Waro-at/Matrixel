#!/usr/bin/env bash
set -e
ROOT_DIR="/home/matrixel/Matrixel"
NATIVE_DIR="$ROOT_DIR/native"
VERSION="$(grep -oP 'project\(matrixel-native VERSION \K[0-9.]+' "$NATIVE_DIR/CMakeLists.txt")"
ARCH="$(dpkg --print-architecture)"
TRESOR_DL="$HOME/Matrixel-Tresor/Downloads"
STAGE="/tmp/mx-deb-stage/matrixel-native_${VERSION}_${ARCH}"

rm -rf /tmp/mx-deb-stage
mkdir -p "$STAGE/DEBIAN" \
         "$STAGE/usr/bin" \
         "$STAGE/usr/share/applications" \
         "$STAGE/usr/share/xsessions" \
         "$STAGE/usr/share/wayland-sessions" \
         "$STAGE/usr/share/matrixel/designs" \
         "$STAGE/usr/share/matrixel-native/src-opensource" \
         "$TRESOR_DL"

install -m 755 "$NATIVE_DIR/bin/matrixel-native" "$STAGE/usr/bin/matrixel-native"
install -m 755 "$NATIVE_DIR/packaging/matrixel-native-session" "$STAGE/usr/bin/matrixel-native-session"
cp -a "$NATIVE_DIR/share/"* "$STAGE/usr/share/matrixel/"

# Gemäß Matrixel Open-Source-Charta: IMMER mit vollem Quellcode ausgeliefert!
cp -a "$NATIVE_DIR/CMakeLists.txt" "$NATIVE_DIR/core" "$NATIVE_DIR/src" "$NATIVE_DIR/qml" "$NATIVE_DIR/share" "$NATIVE_DIR/packaging" \
  "$STAGE/usr/share/matrixel-native/src-opensource/"

cat <<DESKTOP > "$STAGE/usr/share/applications/matrixel-native.desktop"
[Desktop Entry]
Type=Application
Name=Matrixel Native OS (C++20)
Comment=0%-Browser C++20 / Qt6 Vulkan / Wayland KI-Betriebssystem (Mitwachsend & Barrierefrei)
Exec=/usr/bin/matrixel-native-session
Icon=utilities-terminal
Terminal=false
Categories=System;Utility;Accessibility;Education;
DESKTOP

cat <<XSESS > "$STAGE/usr/share/xsessions/matrixel-native.desktop"
[Desktop Entry]
Name=Matrixel Native OS (C++20 Desktop-Session)
Comment=Startet Matrixel Native OS direkt ab Linux-Login ohne Fremd-Desktop
Exec=/usr/bin/matrixel-native-session
TryExec=/usr/bin/matrixel-native
Type=Application
DesktopNames=MatrixelNative
XSESS

cp "$STAGE/usr/share/xsessions/matrixel-native.desktop" "$STAGE/usr/share/wayland-sessions/matrixel-native-wayland.desktop"

INSTALLED_KB=$(du -sk "$STAGE/usr" | awk '{print $1}')
cat <<CTRL > "$STAGE/DEBIAN/control"
Package: matrixel-native
Version: ${VERSION}
Section: utils
Priority: optional
Architecture: ${ARCH}
Installed-Size: ${INSTALLED_KB}
Depends: libc6, libstdc++6, libsqlite3-0, libqt6core6t64 | libqt6core6, libqt6gui6t64 | libqt6gui6, libqt6qml6, libqt6quick6, libqt6network6t64 | libqt6network6, libqt6dbus6t64 | libqt6dbus6, libqt6waylandcompositor6, qml6-module-qtquick, qml6-module-qtquick-controls, qml6-module-qtquick-layouts, qml6-module-qtwayland-compositor
Recommends: speech-dispatcher, alsa-utils
Maintainer: Walter & Matrixel Open-Source Team <opensource@matrixel.local>
Description: Matrixel Native OS v${VERSION} (0%-Browser C++20 / Qt6 Vulkan / Wayland)
 Freies, modulares Open-Source-KI-Betriebssystem in reinem C++20/Qt6 mit
 eigenem eingebettetem Wayland-Compositor (wayland-matrixel-0), SQLite3-WAL-Tresor,
 0-Euro-Ollama-Orchester, 12 mitwachsenden Designs und freier Barrierefreiheit.
 Wird gemaess Matrixel-Charta komplett inklusive C++20/QML-Quellcode ausgeliefert.
CTRL

DEB_OUT="$TRESOR_DL/matrixel-native_${VERSION}_${ARCH}.deb"
SRC_TAR="$TRESOR_DL/Matrixel-Native-OS-v${VERSION}-OpenSource-Cpp20.tar.gz"

dpkg-deb --build --root-owner-group "$STAGE" "$DEB_OUT"
tar -czf "$SRC_TAR" -C "$ROOT_DIR" native/CMakeLists.txt native/core native/src native/qml native/share native/packaging ARCHITEKTUR-AUSBRUCH-LINUX-OS.md

sha256sum "$DEB_OUT" "$SRC_TAR" > "$TRESOR_DL/SHA256SUMS-matrixel-native-v${VERSION}.txt"
ls -lh "$DEB_OUT" "$SRC_TAR" "$TRESOR_DL/SHA256SUMS-matrixel-native-v${VERSION}.txt"
