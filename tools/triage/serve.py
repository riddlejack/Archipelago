#!/usr/bin/env python3
"""Serve the triage page on 127.0.0.1 and write marks to content/photography/triage.csv."""
import csv, json, os, sys, threading
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
CACHE = os.path.join(HERE, 'cache')
CSV = os.path.join(ROOT, 'content', 'photography', 'triage.csv')
FIELDS = ['id', 'trip', 'class', 'mark', 'note', 'path', 'updated']
lock = threading.Lock()

def load_marks():
    if not os.path.exists(CSV): return {}
    with open(CSV, newline='') as f:
        return {r['id']: r for r in csv.DictReader(f)}

def save_marks(marks):
    tmp = CSV + '.tmp'
    with open(tmp, 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=FIELDS); w.writeheader()
        for r in sorted(marks.values(), key=lambda r: (r['trip'], r['path'])): w.writerow(r)
    os.replace(tmp, CSV)

class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=HERE, **k)
    def log_message(self, *a): pass
    def do_GET(self):
        u = urlparse(self.path)
        if u.path == '/api/index':
            return self._json(json.load(open(os.path.join(CACHE, 'index.json'))))
        if u.path == '/api/marks':
            return self._json(load_marks())
        if u.path.startswith('/thumbs/'):
            self.directory = CACHE
        return super().do_GET()
    def do_POST(self):
        path = urlparse(self.path).path
        if path not in ('/api/mark', '/api/marks'):
            self.send_error(404); return
        n = int(self.headers.get('Content-Length', 0)); body = json.loads(self.rfile.read(n) or b'{}')
        bodies = body if isinstance(body, list) else [body]
        with lock:
            marks = load_marks()
            for b in bodies:
                r = marks.get(b['id'], {'id': b['id'], 'trip': b.get('trip', ''), 'class': b.get('class', ''), 'path': b.get('path', ''), 'note': '', 'mark': ''})
                if 'mark' in b: r['mark'] = b['mark']
                if 'note' in b: r['note'] = b['note']
                r['updated'] = datetime.now().isoformat(timespec='seconds')
                marks[b['id']] = r
            save_marks(marks)
        self._json({'ok': True, 'n': len(bodies)})
    def _json(self, obj):
        data = json.dumps(obj).encode()
        self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data)

if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8771
    print(f'triage page: http://127.0.0.1:{port}/   marks -> {CSV}')
    ThreadingHTTPServer(('127.0.0.1', port), H).serve_forever()
