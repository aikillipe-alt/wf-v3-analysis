@echo off
setlocal
cd /d "%~dp0"
title WorkFlowEnhancer Installer
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install_windows.ps1"
set "INSTALL_CODE=%ERRORLEVEL%"
echo.
if not "%INSTALL_CODE%"=="0" (
  echo Install failed. Close this window and run install_windows.bat again.
)
pause
exit /b %INSTALL_CODE%
