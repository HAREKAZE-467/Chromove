@echo off
setlocal
chcp 65001 >nul
if not exist "%~dp0Chromove.exe" (
  echo Please place both repair files next to Chromove.exe.
  pause
  exit /b 1
)
tasklist /FI "IMAGENAME eq Chromove.exe" /NH | findstr /I /C:"Chromove.exe" >nul
if not errorlevel 1 (
  echo Save your work and close Chromove before continuing.
  pause
  exit /b 1
)
set "ELECTRON_RUN_AS_NODE=1"
set "NODE_OPTIONS="
"%~dp0Chromove.exe" "%~dp0chromove-offline.mjs" "%~1"
set "result=%ERRORLEVEL%"
pause
exit /b %result%
