@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Fehler: Node.js wurde nicht gefunden.
  echo Bitte Node.js ^(ab Version 20, empfohlen 22+^) installieren: https://nodejs.org
  pause
  exit /b 1
)

node setup-anbieter.mjs
echo.
pause
