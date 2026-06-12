WF V3 Windows Install V3.1.3

Use this package on Windows only.

1. Close After Effects.
2. Run install_windows.bat.
   It copies this folder to:
   %APPDATA%\Adobe\CEP\extensions\WorkflowEnhancerCEP
3. For unsigned local CEP panels, the installer enables CEP debug mode:
   reg add HKCU\Software\Adobe\CSXS.9 /v PlayerDebugMode /t REG_SZ /d 1 /f
   reg add HKCU\Software\Adobe\CSXS.10 /v PlayerDebugMode /t REG_SZ /d 1 /f
   reg add HKCU\Software\Adobe\CSXS.11 /v PlayerDebugMode /t REG_SZ /d 1 /f
   reg add HKCU\Software\Adobe\CSXS.12 /v PlayerDebugMode /t REG_SZ /d 1 /f
4. Reopen After Effects.
5. Open Window > Extensions > WF V3.

Auto Subtitles notes:
- Windows build includes a bundled portable Python runtime in the extension folder.
- The installers prepare Auto Subtitles, Download Media, and Auto BG Remover caches automatically into:
  Windows: %LOCALAPPDATA%\AutoAISubtitles
  Windows: %LOCALAPPDATA%\WFV3
- Dependency folders are Python-version-specific, so old caches from another Python build will not break this one.
- If dependency setup cannot finish during install, the tool retries on first use.
- The installer scans fixed drives for After Effects installs and saves paths for FX Control preset search.
- FX Control reads effects and FFX presets only on the first Shift+E, then saves the cache.
- Interpolate downloads FFmpeg only if no local/system FFmpeg is found, then reuses it from the WFV3 tools folder.
- If Auto Subtitles cannot start, check:
  %LOCALAPPDATA%\AutoAISubtitles\server.log

Uninstall:
- Close After Effects, then run uninstall_windows.bat.

Files:
- CSXS/manifest.xml is the CEP extension manifest.
- index.html is the panel loader.
- js/app.js is the panel logic.
- jsx/host.jsx contains the After Effects command bridge.

