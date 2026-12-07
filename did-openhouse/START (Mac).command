#!/bin/bash
cd "$(dirname "$0")"
echo "Open House Mirror is running at http://localhost:8000 - keep this window open, close it to stop."
(sleep 1.5; open "http://localhost:8000") &
if command -v python3 >/dev/null; then python3 -m http.server 8000; else ruby -run -e httpd . -p 8000; fi
