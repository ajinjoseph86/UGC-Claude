#!/usr/bin/env python3
"""Open House Mirror - KIOSK launcher with auto-restart (Mac / Linux, also works on Windows with Python).

Serves this folder on http://localhost:8000, opens Chrome (or Edge) fullscreen in kiosk mode with the camera and
sound already allowed, and watches it: the page says "I'm alive" every 2 seconds, and if that stops for 30 seconds
(page frozen) or the browser closes or crashes, the browser is restarted automatically.

Stop it: press Ctrl+Q in the mirror, or close this window.
Options: python3 kiosk.py "model=full&cloud=3"     (extra settings added to the address)
"""
import http.server, os, shutil, signal, socketserver, subprocess, sys, tempfile, threading, time

PORT = 8000
ROOT = os.path.dirname(os.path.abspath(__file__))
OPTIONS = sys.argv[1] if len(sys.argv) > 1 else ''
URL = f'http://localhost:{PORT}/?autostart=1&kiosk=1' + (f'&{OPTIONS}' if OPTIONS else '')
PROFILE = os.path.join(tempfile.gettempdir(), 'OpenHouseMirrorProfile')
STALL_SEC = int(os.environ.get('MIRROR_STALL', 30))      # no "I'm alive" for this long -> restart the browser
GRACE_SEC = int(os.environ.get('MIRROR_GRACE', 60))      # time allowed for the browser + AI model to start before watching

state = {'ping': time.time(), 'quit': False}


def find_browser():
    if os.environ.get('MIRROR_BROWSER'):
        return os.environ['MIRROR_BROWSER']
    candidates = [
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        '/Applications/Chromium.app/Contents/MacOS/Chromium',
        os.path.expandvars(r'%ProgramFiles%\Google\Chrome\Application\chrome.exe'),
        os.path.expandvars(r'%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe'),
        os.path.expandvars(r'%LocalAppData%\Google\Chrome\Application\chrome.exe'),
        os.path.expandvars(r'%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe'),
        os.path.expandvars(r'%ProgramFiles%\Microsoft\Edge\Application\msedge.exe'),
    ]
    for c in candidates:
        if os.path.isfile(c):
            return c
    for name in ('google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'):
        if shutil.which(name):
            return shutil.which(name)
    return None


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.wasm': 'application/wasm'}

    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def do_GET(self):
        if self.path.startswith('/ping'):
            state['ping'] = time.time()
            self.send_response(204); self.end_headers(); return
        if self.path.startswith('/quit'):
            state['quit'] = True
            self.send_response(204); self.end_headers(); return
        super().do_GET()

    def log_message(self, *a):
        pass


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def launch(exe):
    os.makedirs(PROFILE, exist_ok=True)
    args = [exe, '--kiosk', f'--user-data-dir={PROFILE}', '--autoplay-policy=no-user-gesture-required',
            '--use-fake-ui-for-media-stream', '--no-first-run', '--no-default-browser-check', '--disable-session-crashed-bubble',
            '--disable-infobars', '--noerrdialogs', '--disable-features=Translate', '--overscroll-history-navigation=0']
    args += os.environ.get('MIRROR_BROWSER_ARGS', '').split()
    args.append(URL)
    state['ping'] = time.time() + GRACE_SEC
    return subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=(os.name != 'nt'))


def kill(proc):
    if not proc or proc.poll() is not None:
        return
    try:
        if os.name == 'nt':
            subprocess.call(['taskkill', '/F', '/T', '/PID', str(proc.pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        else:
            os.killpg(proc.pid, signal.SIGKILL)
    except Exception:
        proc.kill()
    proc.wait(timeout=10)


def main():
    exe = find_browser()
    if not exe:
        print('Could not find Google Chrome or Microsoft Edge. Please install Chrome.'); input('Press Enter to close.'); return
    try:
        server = Server(('localhost', PORT), Handler)
    except OSError:
        print(f'Port {PORT} is busy - close the other mirror window first.'); time.sleep(8); return
    threading.Thread(target=server.serve_forever, daemon=True).start()
    print(f'Open House Mirror KIOSK is running ({os.path.basename(exe)}).')
    print('It restarts the browser by itself if it freezes or closes.')
    print('To stop: press Ctrl+Q in the mirror, or close this window.')
    proc, restarts = launch(exe), 0
    try:
        while not state['quit']:
            time.sleep(1)
            why = 'closed or crashed' if proc.poll() is not None else 'stopped responding' if time.time() - state['ping'] > STALL_SEC else None
            if why:
                restarts += 1
                print(time.strftime('%H:%M:%S'), f'browser {why} -> restarting (restart #{restarts})', flush=True)
                kill(proc); time.sleep(2); proc = launch(exe)
    except KeyboardInterrupt:
        pass
    print('Stopping.'); kill(proc); server.shutdown()


if __name__ == '__main__':
    main()
