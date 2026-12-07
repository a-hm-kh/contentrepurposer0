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
node -e "if(Number(process.versions.node.split('.')[0])^<22)process.exit(1)"
if errorlevel 1 (
  echo Your Node.js version is too old. Install Node.js 22 LTS or newer.
  pause
  exit /b 1
)

where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo WARNING: FFmpeg was not found on PATH. Video rendering will not work until FFmpeg is installed.
  echo Install a Windows FFmpeg build and add its bin folder to PATH.
)
where ollama >nul 2>nul
if errorlevel 1 (
  echo WARNING: Ollama was not found. Local story generation and image analysis will be unavailable.
  echo Install Ollama from https://ollama.com/download
) else (
  ollama list >nul 2>nul
  if errorlevel 1 echo WARNING: Ollama is installed but its local service may not be running.
)

echo.
echo Starting Auto Survival Local Studio...
echo Keep this window open while using the application.
start "" powershell.exe -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process 'http://127.0.0.1:4177'"
node server.mjs
pause
