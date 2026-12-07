@echo off
rem Fullscreen KIOSK mode: camera + sound start by themselves and the browser restarts itself if it freezes.
rem Optional settings go between the quotes, e.g.  set "MIRROR_OPTIONS=model=full&cloud=3"
set "MIRROR_OPTIONS="
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Kiosk
