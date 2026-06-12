@echo off
setlocal
cd /d "%~dp0"
title WorkFlowEnhancer Uninstaller
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0uninstall_windows.ps1"
set "UNINSTALL_CODE=%ERRORLEVEL%"
echo.
if not "%UNINSTALL_CODE%"=="0" (
  echo Uninstall failed. Close this window and run uninstall_windows.bat again.
)
pause
exit /b %UNINSTALL_CODE%
