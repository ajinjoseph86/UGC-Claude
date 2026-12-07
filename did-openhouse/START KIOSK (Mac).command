#!/bin/bash
# Fullscreen KIOSK mode: camera + sound start by themselves and the browser restarts itself if it freezes.
# Optional settings, e.g. OPTIONS="model=full&cloud=3"
OPTIONS=""
cd "$(dirname "$0")"
python3 kiosk.py "$OPTIONS"
