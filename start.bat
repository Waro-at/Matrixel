@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Fehler: Node.js wurde nicht gefunden.
  echo Bitte Node.js ^(ab Version 20, empfohlen 22+^) installieren: https://nodejs.org
  pause
  exit /b 1
)

if not exist ".env" (
  if exist ".env.example" (
    copy ".env.example" ".env" >nul
  )
  if exist "setup-anbieter.mjs" (
    node setup-anbieter.mjs --first-run
  ) else (
    echo Hinweis: .env wurde aus .env.example angelegt.
  )
)

if not exist "node_modules" (
  echo Installiere Abhaengigkeiten ^(einmalig^)...
  call npm install
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

if not exist "dist" (
  echo Erstelle Matrixel-Build...
  call npm run build
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

set "PORT=3000"
set "NODE_ENV=production"

echo Starte Matrixel auf http://localhost:%PORT% ...
start "" "http://localhost:%PORT%"

for /f "tokens=1 delims=." %%a in ('node -p "process.versions.node"') do set "NODE_MAJOR=%%a"
if !NODE_MAJOR! GEQ 22 (
  node server.ts
) else (
  call npx tsx server.ts
)
