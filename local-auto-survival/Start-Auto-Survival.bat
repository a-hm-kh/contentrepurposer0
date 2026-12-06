@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 or newer is required.
  echo Install the LTS version from https://nodejs.org/
  pause
  exit /b 1
)
start "" http://127.0.0.1:4177
node server.mjs
pause
