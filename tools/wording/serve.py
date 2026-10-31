#!/usr/bin/env python3
"""Serve the wording page on 127.0.0.1: Jack rules on the site's words page by page, each line shown where it sits.

    python3 tools/wording/serve.py <port>

The lines are tools/wording/lines.json (read again on every request). Each line's source is looked up in the repo on
every request, so its file:line follows edits to the file and a line whose source has changed says so. The crops are
tools/wording/crops/ (capture.mjs). Each ruling is merged into tools/wording/rulings.json under a lock and written
atomically. Nothing here writes to the site: tools/wording/apply.mjs does, only when run.
"""
import json, mimetypes, os, re, sys, threading
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlparse

HERE = os.path.dirname(os.path.realpath(__file__))
ROOT = os.path.realpath(os.path.join(HERE, '..', '..'))
CROPS = os.path.join(HERE, 'crops')
LINES = os.path.join(HERE, 'lines.json')
RULINGS = os.path.join(HERE, 'rulings.json')
CHECK = os.path.join(HERE, 'publish-check.json')
RULES = ('approve', 'edit', 'remove')
lock = threading.Lock()


def inside(path, base):
    return os.path.commonpath([path, base]) == base


def read_json(p, dflt):
    if not os.path.exists(p): return dflt
    with open(p, encoding='utf-8') as f: return json.load(f)


def where(line):
    """The line's source as it is now: its line number, or why it cannot be found."""
    p = os.path.realpath(os.path.join(ROOT, line['file']))
    if not inside(p, ROOT) or not os.path.isfile(p): return {'state': 'missing', 'why': 'the file is gone'}
    with open(p, encoding='utf-8') as f: text = f.read()
    src = line.get('source')
    if src is None: return {'state': 'ok', 'line': line.get('line')}
    n = text.count(src)
    if n == 0: return {'state': 'changed', 'why': 'the source no longer holds this text: the file was edited since the sweep'}
    at = text.index(src)
    out = {'state': 'ok' if n == 1 else 'ambiguous', 'line': text.count('\n', 0, at) + 1}
    if n > 1: out['why'] = f'the same text is in the file {n} times'
    return out


def payload():
    data = read_json(LINES, {'pages': [], 'lines': []})
    crops = read_json(os.path.join(CROPS, 'index.json'), {'crops': {}})
    check = read_json(CHECK, {'lines': {}})
    for l in data['lines']:
        l['now'] = where(l)
        c = crops['crops'].get(l['id'])
        if c:
            c = dict(c)
            c['img'] = f"/crops/{l['id']}.jpg" if os.path.exists(os.path.join(CROPS, l['id'] + '.jpg')) else None
            c['full'] = f"/crops/{l['id']}.full.jpg" if os.path.exists(os.path.join(CROPS, l['id'] + '.full.jpg')) else None
        l['crop'] = c
        l['check'] = check['lines'].get(l['id'])
    data['captured'] = {'base': crops.get('base'), 'updated': crops.get('updated'), 'build': crops.get('build')}
    data['checked'] = {k: check.get(k) for k in ('commit', 'updated')}
    return data


def load_rulings():
    return read_json(RULINGS, {'rulings': {}})


def clean(b, lines):
    """One posted ruling, checked; anything else is dropped. ruling null clears it (the note stays)."""
    if not isinstance(b, dict) or b.get('id') not in lines: raise ValueError('unknown line')
    out = {}
    if 'ruling' in b:
        r = b['ruling']
        if r is not None and r not in RULES: raise ValueError('ruling')
        out['ruling'] = r
    for k in ('text', 'note'):
        if k in b:
            if not isinstance(b[k], str) or len(b[k]) > 20000: raise ValueError(k)
            out[k] = b[k]
    return out


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def do_GET(self):
        u = urlparse(self.path).path
        try:
            if u in ('/', '/index.html'):
                with open(os.path.join(HERE, 'index.html'), 'rb') as f: return self._send(f.read(), 'text/html; charset=utf-8')
            if u == '/api/lines': return self._json(payload())
            if u == '/api/rulings': return self._json(load_rulings())
            if u.startswith('/crops/'):
                p = os.path.realpath(os.path.join(CROPS, unquote(u[7:])))
                if not inside(p, os.path.realpath(CROPS)): return self._json({'error': 'outside the crops'}, 403)
                if not os.path.isfile(p): return self._json({'error': 'no such crop'}, 404)
                with open(p, 'rb') as f:
                    return self._send(f.read(), mimetypes.guess_type(p)[0] or 'application/octet-stream', 'no-cache')
        except (OSError, ValueError) as e:
            return self._json({'error': str(e)}, 500)
        self._json({'error': 'not found'}, 404)

    def do_POST(self):
        if urlparse(self.path).path != '/api/rulings': return self._json({'error': 'not found'}, 404)
        try:
            n = int(self.headers.get('Content-Length') or 0)
            b = json.loads(self.rfile.read(n) or b'{}')
            data = read_json(LINES, {'lines': []})
            lines = {l['id']: l for l in data['lines']}
            fields = clean(b, lines)
        except (ValueError, OSError) as e:
            return self._json({'error': str(e)}, 400)
        with lock:
            r = load_rulings()
            old = r.get('rulings') or {}
            line = lines[b['id']]
            a = {**old.get(b['id'], {}), **fields}
            if a.get('ruling') is None: a.pop('ruling', None)
            if a.get('ruling') != 'edit': a.pop('text', None)
            # what the line said and where when he ruled: apply.mjs refuses a ruling whose line has changed since
            a['was'] = line['text']
            a['file'] = line['file']
            a['updated'] = datetime.now().isoformat(timespec='seconds')
            old[b['id']] = a
            order = [l['id'] for l in data['lines']]
            keys = ('ruling', 'text', 'note', 'was', 'file', 'updated')
            ordered = {i: {k: old[i][k] for k in keys if k in old[i]} for i in order if i in old}
            ordered.update({i: v for i, v in old.items() if i not in ordered})
            tmp = f'{RULINGS}.{os.getpid()}.tmp'
            with open(tmp, 'w', encoding='utf-8') as f:
                json.dump({'note': 'Jack\'s rulings from the wording page (tools/wording/serve.py). tools/wording/apply.mjs writes them into the site, only on his word.', 'updated': a['updated'], 'rulings': ordered}, f, indent=2, ensure_ascii=False); f.write('\n')
            os.replace(tmp, RULINGS)
        self._json({'ok': True, 'id': b['id'], 'ruling': ordered[b['id']]})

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
    if len(sys.argv) != 2 or not sys.argv[1].isdigit():
        sys.exit('usage: serve.py <port>')
    port = int(sys.argv[1])
    print(f'wording page: http://127.0.0.1:{port}/   rulings -> {RULINGS}', flush=True)
    Server(('127.0.0.1', port), H).serve_forever()
