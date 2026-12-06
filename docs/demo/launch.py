"""Launch a fresh local Flowy demo without using cloud Firebase credentials."""

import argparse
import base64
import os
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import time
from pathlib import Path
from urllib.error import URLError
from urllib.request import ProxyHandler, build_opener

ROOT = Path(__file__).resolve().parents[2]
PROJECT = 'demo-insight'
BUCKET = f'{PROJECT}.appspot.com'
PORTS = (4400, 4500, 5173, 8000, 8080, 8081, 9099, 9150, 9199)
HTTP = build_opener(ProxyHandler({}))


def listening(host, port):
    try:
        with socket.create_connection((host, port), timeout=.4):
            return True
    except OSError:
        return False


def reachable(url):
    try:
        with HTTP.open(url, timeout=3) as response:
            return response.status == 200
    except (URLError, OSError):
        return False


def settings(with_llm, languages):
    env = os.environ | {
        'FIREBASE_PROJECT_ID': PROJECT, 'FIREBASE_STORAGE_BUCKET': BUCKET, 'OCR_LANGUAGES': languages,
        'FIREBASE_AUTH_EMULATOR_HOST': '127.0.0.1:9099', 'FIRESTORE_EMULATOR_HOST': '127.0.0.1:8080',
        'FIREBASE_STORAGE_EMULATOR_HOST': '127.0.0.1:9199', 'EXPO_PUSH_ENABLED': 'false',
        'WEB_ORIGIN': 'http://localhost:5173', 'MOBILE_WEB_ORIGIN': 'http://localhost:8081',
        'LINK_KEY_WRAPPING_KEY': base64.b64encode(secrets.token_bytes(32)).decode('ascii'),
        'LLM_PROVIDER': 'openai_compatible' if with_llm else 'disabled',
    }
    browser = {'FIREBASE_PROJECT_ID': PROJECT, 'FIREBASE_API_KEY': 'demo-key',
               'FIREBASE_AUTH_DOMAIN': f'{PROJECT}.firebaseapp.com', 'FIREBASE_STORAGE_BUCKET': BUCKET,
               'FIREBASE_AUTH_EMULATOR_URL': 'http://127.0.0.1:9099', 'FIRESTORE_EMULATOR_HOST': '127.0.0.1:8080',
               'FIREBASE_STORAGE_EMULATOR_HOST': '127.0.0.1:9199', 'API_URL': 'http://127.0.0.1:8000'}
    web = os.environ | {f'VITE_{key}': val for key, val in browser.items()}
    mobile = os.environ | {f'EXPO_PUBLIC_{key}': val for key, val in browser.items()} | {
        'CI': '1', 'EXPO_OFFLINE': '1', 'EXPO_NO_TELEMETRY': '1', 'EXPO_PUBLIC_SMS_SIMULATION': '1',
    }
    return env, web, mobile


class Processes:
    def __init__(self):
        self.children = []

    def start(self, name, command, *, cwd=ROOT, env=None):
        print(f'Starting {name}…', flush=True)
        child = subprocess.Popen(command, cwd=cwd, env=env, start_new_session=True, stdin=subprocess.DEVNULL)
        self.children.append((name, child))
        return child

    def check(self):
        for name, child in self.children:
            if (status := child.poll()) is not None:
                raise RuntimeError(f'{name} exited with status {status}. See its output above.')

    def wait_for(self, ready, name, timeout):
        until = time.monotonic() + timeout
        while time.monotonic() < until:
            self.check()
            if ready():
                return
            time.sleep(.4)
        raise RuntimeError(f'Timed out waiting for {name}. See the startup output above.')

    def stop(self):
        # Each child owns a process group, including npm wrappers and Java workers.
        for sig in (signal.SIGTERM, signal.SIGKILL):
            for _, child in reversed(self.children):
                try:
                    os.killpg(child.pid, sig)
                except ProcessLookupError:
                    pass
            deadline = time.monotonic() + 4
            for _, child in self.children:
                try:
                    child.wait(timeout=max(0, deadline - time.monotonic()))
                except subprocess.TimeoutExpired:
                    pass


def prerequisites(install):
    required = ('node', 'npm', 'uv', 'java', 'firebase', 'tesseract', 'pdfinfo', 'pdftoppm')
    if missing := [command for command in required if not shutil.which(command)]:
        raise RuntimeError(f'Missing tools: {", ".join(missing)}. See README.md for prerequisites.')
    if busy := [port for port in PORTS if any(listening(host, port) for host in ('127.0.0.1', '::1'))]:
        raise RuntimeError(f'Demo ports in use: {", ".join(map(str, busy))}. Stop those services before starting a fresh demo.')
    languages = os.getenv('OCR_LANGUAGES', 'fra+eng')
    installed = subprocess.check_output(['tesseract', '--list-langs'], text=True).splitlines()[1:]
    if missing := set(languages.split('+')) - set(installed):
        raise RuntimeError(f'Missing Tesseract languages: {", ".join(sorted(missing))}. See README.md.')
    if install:
        for cwd in (ROOT, ROOT / 'mobile', ROOT / 'web'):
            subprocess.run(['npm', 'ci', '--no-audit', '--no-fund'], cwd=cwd, check=True)
        subprocess.run(['uv', 'sync', '--locked', '--python', '3.12'], cwd=ROOT / 'backend', check=True)
    elif any(not (ROOT / app / 'node_modules' / '.bin' / tool).exists() for app, tool in [('mobile', 'expo'), ('web', 'vite')]):
        raise RuntimeError('Install app dependencies first with npm run demo -- --install.')
    return languages


def interrupt(_sig, _frame):
    raise KeyboardInterrupt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--install', action='store_true', help='Install locked dependencies before starting')
    parser.add_argument('--with-llm', action='store_true', help='Use the OpenAI-compatible configuration in backend/.env')
    args = parser.parse_args()
    signal.signal(signal.SIGTERM, interrupt)
    processes = Processes()
    try:
        languages = prerequisites(args.install)
        backend, web, mobile = settings(args.with_llm, languages)
        processes.start('Firebase emulators', ['firebase', 'emulators:start', '--project', PROJECT, '--only', 'auth,firestore,storage'])
        processes.wait_for(lambda: all(listening('127.0.0.1', port) for port in (9099, 8080, 9199)), 'Firebase', 600)
        subprocess.run(['uv', 'run', '--locked', 'python', '-m', 'app.seed'], cwd=ROOT / 'backend', env=backend, check=True)
        processes.start('FastAPI', ['uv', 'run', '--locked', 'uvicorn', 'app.main:create_app', '--factory',
                                    '--host', '127.0.0.1', '--port', '8000'], cwd=ROOT / 'backend', env=backend)
        processes.start('accountant web', ['npm', 'run', 'dev'], cwd=ROOT / 'web', env=web)
        processes.start('Expo client preview', ['npm', 'run', 'web', '--', '--localhost'], cwd=ROOT / 'mobile', env=mobile)
        urls = ('http://localhost:8081/', 'http://localhost:5173/', 'http://127.0.0.1:8000/health')
        processes.wait_for(lambda: all(reachable(url) for url in urls), 'the API and both web previews', 150)
        print('\nFlowy demo ready\n  Client:     http://localhost:8081\n  Accountant: http://localhost:5173\n'
              '  API docs:   http://127.0.0.1:8000/docs\n  Script:     docs/demo/README.md\n  Ctrl+C stops all services.', flush=True)
        while True:
            processes.check()
            time.sleep(1)
    except KeyboardInterrupt:
        print('\nStopping the demo…', flush=True)
        return 0
    except (RuntimeError, OSError, subprocess.CalledProcessError) as error:
        print(f'Demo could not run: {error}', file=sys.stderr, flush=True)
        return 1
    finally:
        processes.stop()


if __name__ == '__main__':
    raise SystemExit(main())
