#!/bin/bash
set -e

echo "🦊 Matrixel Universal-Update (Web + Android .apk + Linux .AppImage + Windows .exe) startet..."

# 1. Neueste ZIP in ~/Downloads suchen
LATEST_ZIP=$(ls -t ~/Downloads/*.zip 2>/dev/null | head -n 1)
if [ -z "$LATEST_ZIP" ]; then
  echo "⚠️ Keine ZIP-Datei in ~/Downloads gefunden! Baue aktuellen Stand neu..."
else
  echo "📦 Gefundene ZIP-Datei: $LATEST_ZIP"
fi

cd ~/Matrixel
mkdir -p /tmp/matrixel-backup
mkdir -p ~/Matrixel-Tresor

# 2. Wichtige lokale Dateien sichern (.env, Avatare, Eulen-Icon, Electron-Starter)
[ -f .env ] && cp -f .env /tmp/matrixel-backup/.env
[ -d public/avatars ] && cp -rf public/avatars /tmp/matrixel-backup/avatars
[ -f public/matrixel.png ] && cp -f public/matrixel.png /tmp/matrixel-backup/matrixel.png
[ -f electron-main.cjs ] && cp -f electron-main.cjs /tmp/matrixel-backup/electron-main.cjs

# 3. Falls ZIP vorhanden, entpacken
if [ -n "$LATEST_ZIP" ]; then
  unzip -o "$LATEST_ZIP" -d ~/Matrixel
fi

# 4. Gesicherte Dateien zurückspielen
[ -f /tmp/matrixel-backup/.env ] && cp -f /tmp/matrixel-backup/.env ~/Matrixel/.env
[ -d /tmp/matrixel-backup/avatars ] && mkdir -p ~/Matrixel/public && cp -rf /tmp/matrixel-backup/avatars ~/Matrixel/public/
[ -f /tmp/matrixel-backup/matrixel.png ] && cp -f /tmp/matrixel-backup/matrixel.png ~/Matrixel/public/matrixel.png
[ -f /tmp/matrixel-backup/electron-main.cjs ] && cp -f /tmp/matrixel-backup/electron-main.cjs ~/Matrixel/electron-main.cjs

# 5. Sicherstellen, dass public/matrixel.png ein echtes 512x512 PNG für den Windows-Icon-Builder ist
python3 -c '
from PIL import Image
import os
if os.path.exists("public/matrixel.png"):
    img = Image.open("public/matrixel.png").convert("RGBA").resize((512, 512))
    img.save("public/matrixel.png", format="PNG")
    print("✅ public/matrixel.png als echtes 512x512 PNG verifiziert!")
'

# 6. package.json automatisch für Linux (.AppImage) & Windows (.exe) ausrüsten
node -e '
const fs = require("fs");
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
const bundleServer = "npx esbuild server.ts --bundle --platform=node --format=cjs --outfile=dist-server/electron-server.cjs --external:electron --external:vite --external:esbuild --external:\"@vitejs/*\" --external:lightningcss --external:fsevents";

pkg.main = "electron-main.cjs";
pkg.description = "Matrixel - Multi-Provider AI Workspace & Two-Level Memory";
pkg.author = "Walter (Matrixel Project)";

pkg.scripts = pkg.scripts || {};
pkg.scripts["electron:build"] = "vite build && " + bundleServer + " && electron-builder --linux AppImage";
pkg.scripts["electron:build:win"] = "vite build && " + bundleServer + " && electron-builder --win portable --x64";

pkg.devDependencies = pkg.devDependencies || {};
pkg.devDependencies["electron"] = pkg.devDependencies["electron"] || "^35.0.0";
pkg.devDependencies["electron-builder"] = pkg.devDependencies["electron-builder"] || "^26.0.0";

pkg.build = {
  appId: "com.matrixel.app",
  productName: "Matrixel",
  directories: { output: "release-linux" },
  files: ["dist/**/*", "dist-server/**/*", "electron-main.cjs", "package.json"],
  linux: {
    target: ["AppImage"],
    icon: "public/matrixel.png",
    category: "Utility",
    artifactName: "Matrixel-Linux-x86_64.AppImage"
  },
  win: {
    target: ["portable"],
    icon: "public/matrixel.png"
  },
  portable: {
    artifactName: "Matrixel-Windows-x64.exe"
  }
};
fs.writeFileSync("package.json", JSON.stringify(pkg, null, 2));
console.log("✅ package.json für Web, Android, Linux & Windows vorbereitet!");
'

# 7. Abhängigkeiten prüfen & Caches radikal leeren
npm install
rm -rf ~/Matrixel/dist ~/Matrixel/dist-server ~/Matrixel/release-linux
rm -rf ~/Matrixel/android/app/src/main/assets/public
rm -rf /tmp/appimage_extracted_* 2>/dev/null || true

# 8. Web-Build erstellen
echo "🌐 Baue Web-Anwendung..."
npx vite build

# 9. Android-APK bauen (falls android-Ordner existiert)
if [ -d "android" ]; then
  echo "📱 Baue Android-APK..."
  npx cap sync android
  export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64
  cd android && ./gradlew assembleDebug && cd ..
  cp -f android/app/build/outputs/apk/debug/app-debug.apk ~/Matrixel-Tresor/Matrixel-Android.apk
  cp -f android/app/build/outputs/apk/debug/app-debug.apk ~/Matrixel-Tresor/app-debug.apk
fi

# 10. Server-Bundle für Desktop-Apps bauen
echo "⚙️ Bündle internen Matrixel-Server..."
npx esbuild server.ts --bundle --platform=node --format=cjs --outfile=dist-server/electron-server.cjs --external:electron --external:vite --external:esbuild --external:"@vitejs/*" --external:lightningcss --external:fsevents

# 11. Linux-AppImage & Windows-EXE schmieden
echo "🐧 Schmiede Matrixel-Linux-x86_64.AppImage..."
npx electron-builder --linux AppImage
cp -f release-linux/Matrixel-Linux-x86_64.AppImage ~/Matrixel-Tresor/Matrixel-Linux-x86_64.AppImage
chmod +x ~/Matrixel-Tresor/Matrixel-Linux-x86_64.AppImage

echo "🪟 Schmiede Matrixel-Windows-x64.exe..."
npx electron-builder --win portable --x64
cp -f release-linux/Matrixel-Windows-x64.exe ~/Matrixel-Tresor/Matrixel-Windows-x64.exe

# 12. Lokalen Server auf Port 3000 frisch starten
echo "🔄 Starte lokalen Matrixel-Server neu..."
fuser -k 3000/tcp 2>/dev/null || true
nohup npm run dev > /tmp/matrixel-server.log 2>&1 &

echo ""
echo "🎉 FERTIG! Alle Plattformen liegen frisch geschmiedet in ~/Matrixel-Tresor/:"
ls -lh ~/Matrixel-Tresor/
