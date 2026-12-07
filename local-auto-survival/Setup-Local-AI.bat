@echo off
setlocal
where ollama >nul 2>nul
if errorlevel 1 (
  echo Ollama is not installed.
  echo Install it from https://ollama.com/download
  echo Then run this setup file again.
  pause
  exit /b 1
)
echo.
echo This will download two local AI models:
echo   qwen2.5:7b     - story and storyboard generation
echo   qwen2.5vl:3b   - uploaded-image understanding
echo.
echo The downloads require several gigabytes of disk space.
echo No paid API is used; models run locally through Ollama.
echo.
choice /M "Continue downloading both models"
if errorlevel 2 exit /b 0
ollama pull qwen2.5:7b
if errorlevel 1 (
  echo Text model download failed.
  pause
  exit /b 1
)
ollama pull qwen2.5vl:3b
if errorlevel 1 (
  echo Vision model download failed. You can rerun this setup file later.
  pause
  exit /b 1
)
echo.
echo Both models are ready. Keep Ollama running before starting Auto Survival.
pause
