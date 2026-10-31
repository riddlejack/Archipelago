#!/usr/bin/env python3
"""Serve the sort page on 127.0.0.1 and write Jack's answers to content/photography/sort.csv.

Two kinds of answer per photograph: `place` (which trip a loose album photograph belongs to) and `pick`
(star, use, use-edit, skip). Rows are keyed by id; album rows carry the file's path, triage rows the triage id.
"""
import csv, json, os, sys, threading
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
CACHE = os.path.join(HERE, 'cache')
CSV = os.path.join(ROOT, 'content', 'photography', 'sort.csv')
FIELDS = ['id', 'source', 'file', 'camera_date', 'place', 'pick', 'note', 'path', 'updated']
lock = threading.Lock()


def load():
    if not os.path.exists(CSV): return {}
    with open(CSV, newline='') as f:
        return {r['id']: r for r in csv.DictReader(f)}


def save(rows):
    tmp = CSV + '.tmp'
    with open(tmp, 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=FIELDS); w.writeheader()
        for r in sorted(rows.values(), key=lambda r: (r['source'], r['camera_date'], r['file'])): w.writerow(r)
    os.replace(tmp, CSV)


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=HERE, **k)
    def log_message(self, *a): pass
    def do_GET(self):
        u = urlparse(self.path)
        if u.path == '/':
            self.path = '/sort.html'
        if u.path == '/api/sort-index':
            return self._json(json.load(open(os.path.join(CACHE, 'sort-index.json'))))
        if u.path == '/api/sort':
            return self._json(load())
        if u.path.startswith('/thumbs/') or u.path.startswith('/sort-thumbs/'):
            self.directory = CACHE
        return super().do_GET()
    def do_POST(self):
        if urlparse(self.path).path != '/api/sort':
            self.send_error(404); return
        n = int(self.headers.get('Content-Length', 0)); body = json.loads(self.rfile.read(n) or b'[]')
        bodies = body if isinstance(body, list) else [body]
        with lock:
            rows = load()
            for b in bodies:
                r = rows.get(b['id']) or {k: '' for k in FIELDS}
                r['id'] = b['id']
                for k in ('source', 'file', 'camera_date', 'path'):
                    if b.get(k): r[k] = b[k]
                for k in ('place', 'pick', 'note'):
                    if k in b: r[k] = b[k]
                r['updated'] = datetime.now().isoformat(timespec='seconds')
                rows[b['id']] = r
            save(rows)
        self._json({'ok': True, 'n': len(bodies)})
    def _json(self, obj):
        data = json.dumps(obj).encode()
        self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data)


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8772
    print(f'sort page: http://127.0.0.1:{port}/   answers -> {CSV}')
    ThreadingHTTPServer(('127.0.0.1', port), H).serve_forever()
