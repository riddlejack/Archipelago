#!/usr/bin/env python3
"""Serve the choices page on 127.0.0.1: Jack answers one room's questions by clicking under photographs.

    python tools/choices/serve.py <port> <room>

The questions are tools/choices/<room>.json (read again on every request, so an edit shows on reload). Each answer
is merged into that file's `answers_file` (relative to the repo root) under a lock and written atomically.
Photographs are served from tools/triage/cache/ and nowhere else.
"""
import json, mimetypes, os, re, sys, threading
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlparse

HERE = os.path.dirname(os.path.realpath(__file__))
ROOT = os.path.realpath(os.path.join(HERE, '..', '..'))
CACHE = os.path.realpath(os.path.join(ROOT, 'tools', 'triage', 'cache'))
FIELDS = ('choice', 'choices', 'other', 'note')
lock = threading.Lock()
ROOM = None  # path of the room's JSON, set at start


def inside(path, base):
    return os.path.commonpath([path, base]) == base


def room():
    with open(ROOM, encoding='utf-8') as f: return json.load(f)


def answers_path(r):
    p = os.path.realpath(os.path.join(ROOT, r['answers_file']))
    if not inside(p, ROOT): raise ValueError('answers_file is outside the repo')
    return p


def load(r):
    p = answers_path(r)
    if not os.path.exists(p): return {'room': r['room'], 'answers': {}}
    with open(p, encoding='utf-8') as f: return json.load(f)


def clean(b):
    """The fields of one posted answer, checked; anything else is dropped."""
    out = {}
    if 'choice' in b:
        if b['choice'] is not None and not isinstance(b['choice'], str): raise ValueError('choice')
        out['choice'] = b['choice']
    if 'choices' in b:
        if not isinstance(b['choices'], list) or not all(isinstance(c, str) for c in b['choices']): raise ValueError('choices')
        out['choices'] = b['choices']
    for k in ('other', 'note'):
        if k in b:
            if not isinstance(b[k], str): raise ValueError(k)
            out[k] = b[k]
    return out


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def do_GET(self):
        u = urlparse(self.path).path
        try:
            if u in ('/', '/index.html'):
                with open(os.path.join(HERE, 'index.html'), 'rb') as f: return self._send(f.read(), 'text/html; charset=utf-8')
            if u == '/api/questions': return self._json(room())
            if u == '/api/answers': return self._json(load(room()))
            if u.startswith('/img/'):
                p = os.path.realpath(os.path.join(CACHE, unquote(u[5:])))
                if not inside(p, CACHE): return self._json({'error': 'outside the photograph cache'}, 403)
                if not os.path.isfile(p): return self._json({'error': 'no such photograph'}, 404)
                with open(p, 'rb') as f:
                    return self._send(f.read(), mimetypes.guess_type(p)[0] or 'application/octet-stream', 'max-age=3600')
        except (OSError, ValueError) as e:
            return self._json({'error': str(e)}, 500)
        self._json({'error': 'not found'}, 404)

    def do_POST(self):
        if urlparse(self.path).path != '/api/answers': return self._json({'error': 'not found'}, 404)
        try:
            n = int(self.headers.get('Content-Length') or 0)
            b = json.loads(self.rfile.read(n) or b'{}')
            r = room()
            ids = [q['id'] for q in r['questions']]
            if not isinstance(b, dict) or b.get('id') not in ids: raise ValueError('unknown question')
            fields = clean(b)
        except (ValueError, OSError) as e:
            return self._json({'error': str(e)}, 400)
        with lock:
            data = load(r)
            old = data.get('answers') or {}
            a = {**old.get(b['id'], {}), **fields, 'updated': datetime.now().isoformat(timespec='seconds')}
            old[b['id']] = a
            # question order, each answer's keys in a fixed order; answers to questions since removed are kept at the end
            keys = (*FIELDS, 'updated')
            ordered = {i: {k: old[i][k] for k in keys if k in old[i]} for i in ids if i in old}
            ordered.update({i: v for i, v in old.items() if i not in ordered})
            path = answers_path(r)
            tmp = f'{path}.{os.getpid()}.tmp'
            with open(tmp, 'w', encoding='utf-8') as f:
                json.dump({'room': r['room'], 'answers': ordered}, f, indent=2, ensure_ascii=False); f.write('\n')
            os.replace(tmp, path)
        self._json({'ok': True, 'id': b['id'], 'answer': ordered[b['id']]})

    def _json(self, obj, code=200):
        self._send(json.dumps(obj, ensure_ascii=False).encode(), 'application/json; charset=utf-8', code=code)

    def _send(self, data, ctype, cache='no-store', code=200):
        self.send_response(code)
        self.send_header('Content-Type', ctype); self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', cache); self.end_headers()
        self.wfile.write(data)


class Server(ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)): super().handle_error(request, client_address)


if __name__ == '__main__':
    if len(sys.argv) != 3 or not sys.argv[1].isdigit() or not re.fullmatch(r'[\w-]+', sys.argv[2]):
        sys.exit('usage: serve.py <port> <room>   (the room is tools/choices/<room>.json)')
    port, ROOM = int(sys.argv[1]), os.path.join(HERE, sys.argv[2] + '.json')
    if not os.path.isfile(ROOM): sys.exit(f'no such room: {ROOM}')
    print(f'choices page: http://127.0.0.1:{port}/   answers -> {answers_path(room())}', flush=True)
    Server(('127.0.0.1', port), H).serve_forever()
