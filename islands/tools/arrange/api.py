"""The arranging page's server half (README.md). A review copy's server hands it /arrange/ requests:

    import api; arrange = api.Arrange(worktree, state_dir, fill, dist)
    arrange.get(handler) / arrange.post(handler)  -> True when it answered

State (state_dir): <room>.json, one per room Jack has arranged ({"sections": {...}}, what site/src/components/room/
arrange.ts reads through ARRANGE_DIR); crops.json, his crops for the rows; edits.json, the photographs he marked "edit
still needed"; log.jsonl, every save, crop and mark ever made; pieces/, the drawn pieces' sizes and pictures (measure.mjs). Only the crops' files go into the worktree (site/public/photos, not in git).
"""
import datetime, hashlib, json, os, re, shutil, subprocess, tempfile, threading, urllib.parse

ROOMS = {  # room id: (folder under pages/photography, path)
    'sand-to-sea': ('sand-to-sea', 'arrakis'), 'abisko': ('abisko', 'abisko'), 'high-places': ('high-places', 'elevation'),
    'australia': ('australia', 'australia'), 'holy-cities': ('holy-cities', 'holy-cities'), 'wyoming': ('wyoming', 'wyoming'),
}
ID = re.compile(r'[A-Za-z0-9][A-Za-z0-9._:-]{0,80}')
now = lambda: datetime.datetime.now().astimezone().isoformat(timespec='seconds')


def clean_crop(c):
    """A crop as saved (arrange.ts Crop), with the key its files are kept under, or ValueError."""
    n = lambda k, lo, hi, d=None: round(v, 5) if lo <= (v := float(c.get(k, d))) <= hi else (_ for _ in ()).throw(ValueError(k))
    r = {'cx': n('cx', 0, 1), 'cy': n('cy', 0, 1), 'w': n('w', .01, 2), 'ar': n('ar', .05, 20)}
    if a := n('a', -45, 45, 0): r['a'] = a
    if t := int(n('t', 0, 3, 0)): r['t'] = t
    if c.get('flip'): r['flip'] = True
    return {**r, 'key': hashlib.sha1(json.dumps(r, sort_keys=True).encode()).hexdigest()[:10]}


def clean_aside(items):
    if not isinstance(items, list) or len(items) > 60: raise ValueError('aside')
    return [{'kind': 'slot', 'name': str(i['name'])[:80]} if i['kind'] == 'slot' else {'kind': 'label', 'text': str(i['text'])[:200]} for i in items]


def clean_order(ids, sections):
    if not isinstance(ids, list) or any(not isinstance(i, str) for i in ids) or sorted(ids) != sorted(sections): raise ValueError('order')
    return ids


def clean(sections):
    """The sections as saved: only what the page makes, or ValueError."""
    if not isinstance(sections, dict) or len(sections) > 60: raise ValueError('sections')
    out, seen = {}, set()
    def one(i):
        if not isinstance(i, str) or not ID.fullmatch(i): raise ValueError('id')
        if i in seen: raise ValueError(f'{i} twice')
        seen.add(i); return i
    num = lambda v, lo, hi: round(min(hi, max(lo, float(v))), 4)
    def under(u):
        return {'id': one(u['id'])} if 'id' in u else {'slot': str(u['slot'])[:80], 'ar': num(u['ar'], .05, 40)}
    def cell(c):
        r = {'id': one(c['id'])} if 'id' in c else {'slot': str(c['slot'])[:80], 'ar': num(c['ar'], .05, 40)}
        if c.get('small'): r['small'] = True
        if c.get('scale') and c['scale'] < .999: r['scale'] = num(c['scale'], .2, 1)
        if c.get('under'): r['under'] = under(c['under'])
        return r
    for sid, items in sections.items():
        if not ID.fullmatch(sid) or not isinstance(items, list): raise ValueError('section')
        rows = []
        for it in items:
            k = it['kind']
            if k == 'photo': r = {'kind': k, 'id': one(it['id'])}
            elif k == 'row':
                r = {'kind': k, 'cells': [cell(c) for c in it['cells']]}
                if not (2 <= len(r['cells']) <= 6 or (len(r['cells']) == 1 and 'slot' in r['cells'][0])): raise ValueError('a row holds two to six')
            elif k == 'slot': r = {'kind': k, 'name': str(it['name'])[:80]}
            elif k == 'label': r = {'kind': k, 'text': str(it['text'])[:200]}
            else: r = dict(it)  # duo, toggle: as coded
            if k == 'photo' and it.get('size') in ('full', 'small', 'sky'): r['size'] = it['size']
            if k == 'row' and it.get('maxVh'): r['maxVh'] = num(it['maxVh'], 10, 2000)
            if k in ('photo', 'row'):
                if it.get('w'): r['w'] = num(it['w'], .15, 1)
                if it.get('align') in ('left', 'right'): r['align'] = it['align']
            rows.append(r)
        out[sid] = rows
    return out


class Arrange:
    def __init__(self, worktree, state, fill, dist):
        self.wt, self.state, self.fill, self.dist = worktree, state, fill, dist
        self.here = os.path.dirname(os.path.abspath(__file__))
        os.makedirs(os.path.join(state, 'pieces'), exist_ok=True)
        self.lock, self.building = threading.Lock(), {'state': 'idle'}

    file = lambda self, room: os.path.join(self.state, room + '.json')

    def log(self, row):
        with open(os.path.join(self.state, 'log.jsonl'), 'a') as f: f.write(json.dumps({**row, 'at': now()}, ensure_ascii=False) + '\n')

    def stamp(self):
        try: return json.load(open(os.path.join(self.state, 'built.json')))
        except FileNotFoundError: return None

    def saved(self):
        out = {}
        for r in ROOMS:
            try: out[r] = json.load(open(self.file(r)))
            except FileNotFoundError: pass
        return out

    def edits(self):
        try: return json.load(open(os.path.join(self.state, 'edits.json')))
        except FileNotFoundError: return {}

    def crops(self):
        try: return json.load(open(os.path.join(self.state, 'crops.json')))
        except FileNotFoundError: return {}

    def crop(self, m):
        if not isinstance(m.get('id'), str) or not ID.fullmatch(m['id']): raise ValueError('crop')
        c = clean_crop(m['crop']) if m.get('crop') else None
        with self.lock:
            d = self.crops()
            if c: d[m['id']] = c
            else: d.pop(m['id'], None)
            self.log({'crop': m['id'], 'to': c})
            self.write(os.path.join(self.state, 'crops.json'), d)
        return c

    def write(self, path, d):
        fd, tmp = tempfile.mkstemp(dir=self.state, prefix='.save-')
        with os.fdopen(fd, 'w') as f: json.dump(d, f, indent=1, ensure_ascii=False)
        os.replace(tmp, path)

    def edit(self, m):
        if not isinstance(m.get('id'), str) or not ID.fullmatch(m['id']) or not isinstance(m.get('on'), bool): raise ValueError('mark')
        row = {k: str(m.get(k) or '')[:300] for k in ('file', 'title', 'room')}
        with self.lock:
            d = self.edits()
            if m['on']: d.setdefault(m['id'], {**row, 'at': now()})
            else: d.pop(m['id'], None)
            self.log({'edit': m['id'], 'on': m['on'], **row})
            self.write(os.path.join(self.state, 'edits.json'), d)
        return d

    def tied(self):
        """Photographs a room's drawings are placed by: the ids (or the _room.ts names for them) the room's other files use."""
        src = os.path.join(self.wt, 'site/src/pages'); out = {}
        for room, (folder, _) in ROOMS.items():
            d = os.path.join(src, 'photography', folder)
            names = dict(re.findall(r"^\s*'?([A-Za-z0-9_]+)'?: '([a-z0-9-]+-\d{8}-\d{3})'", open(os.path.join(d, '_room.ts')).read(), re.M))
            files = [os.path.join(dp, f) for dp, _, fs in os.walk(d) if '_first' not in dp for f in fs if f != '_room.ts' and f.endswith(('.ts', '.astro'))]
            files += [os.path.join(src, 'lab', f) for f in os.listdir(os.path.join(src, 'lab')) if f.startswith('_' + room + '-') and f.endswith('.ts')]
            for p in files:
                t = re.sub(r'//[^\n]*|/\*.*?\*/', '', open(p, encoding='utf-8').read(), flags=re.S)
                hit = {names[n] for n in re.findall(r'PHOTO\.([A-Za-z0-9_]+)', t) if n in names} | {i for i in names.values() if i in t}
                for i in hit: out.setdefault(i, set()).add(os.path.basename(p))
        return {i: sorted(v) for i, v in out.items()}

    def build(self):
        tmp = tempfile.mkdtemp(prefix='arrange-')
        try:
            c = subprocess.run([os.path.join(self.wt, 'pipeline/.venv/bin/python'), os.path.join(self.here, 'crops.py'), os.path.join(self.state, 'crops.json'), '--prune'], capture_output=True, text=True, timeout=1800)
            if c.returncode: raise RuntimeError('the crops: ' + c.stderr[-400:])
            env = {**os.environ, 'ARRANGE_DIR': self.state, 'ASTRO_TELEMETRY_DISABLED': '1'}
            r = subprocess.run(['npx', 'astro', 'build', '--outDir', os.path.join(tmp, 'dist')], cwd=os.path.join(self.wt, 'site'), env=env, capture_output=True, text=True, timeout=300)
            if r.returncode: raise RuntimeError((re.findall(r'room [a-z-]+: [^\n]+', r.stdout + r.stderr) or [(r.stdout + r.stderr)[-600:]])[0])
            f = subprocess.run(['zsh', self.fill, os.path.join(tmp, 'dist')], capture_output=True, text=True, timeout=600)
            if f.returncode: raise RuntimeError('fill: ' + f.stderr[-400:])
            with open(os.path.join(self.state, 'built.json'), 'w') as g: json.dump({'at': now(), 'saved': {k: v['sections'] for k, v in self.saved().items()}}, g)
            self.building = {'state': 'done', 'at': now()}
        except Exception as e:
            self.building = {'state': 'failed', 'at': now(), 'error': str(e)[:800]}
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def send(self, h, body, status=200, kind='application/json'):
        if not isinstance(body, bytes): body = json.dumps(body, ensure_ascii=False).encode()
        h.send_response(status); h.send_header('Content-Type', kind); h.send_header('Content-Length', str(len(body))); h.send_header('Cache-Control', 'no-store'); h.end_headers(); h.wfile.write(body)
        return True

    def get(self, h):
        p = urllib.parse.unquote(h.path.split('?', 1)[0])
        if p in ('/arrange', '/arrange/'): return self.send(h, open(os.path.join(self.here, 'board.html'), 'rb').read(), kind='text/html; charset=utf-8')
        if p in ('/arrange/board.js', '/arrange/board.css', '/arrange/crop.js'):
            return self.send(h, open(os.path.join(self.here, p.rsplit('/', 1)[1]), 'rb').read(), kind='text/javascript; charset=utf-8' if p.endswith('js') else 'text/css; charset=utf-8')
        if p == '/arrange/api/state':
            try: pieces = json.load(open(os.path.join(self.state, 'pieces/pieces.json')))
            except FileNotFoundError: pieces = {}
            return self.send(h, {'rooms': {k: v[1] for k, v in ROOMS.items()}, 'saved': self.saved(), 'crops': self.crops(), 'edits': self.edits(), 'tied': self.tied(), 'pieces': pieces, 'building': self.building})
        if p == '/arrange/api/build': return self.send(h, self.building)
        m = re.fullmatch(r'/arrange/pieces/([a-z0-9-]+\.jpg)', p)
        if m:
            f = os.path.join(self.state, 'pieces', m[1])
            return self.send(h, open(f, 'rb').read(), kind='image/jpeg') if os.path.isfile(f) else self.send(h, {}, 404)
        return False

    def post(self, h):
        p = h.path
        if not p.startswith('/arrange/api/'): return False
        try:
            n = int(h.headers.get('Content-Length', '0'))
            if not 0 < n < 400000 or (h.headers.get('Origin') or '').split('//')[-1] != h.headers.get('Host'): raise ValueError('request')
            m = json.loads(h.rfile.read(n))
            if p == '/arrange/api/build':
                with self.lock:
                    if self.building['state'] != 'building':
                        self.building = {'state': 'building', 'at': now()}
                        threading.Thread(target=self.build, daemon=True).start()
                return self.send(h, self.building)
            if p == '/arrange/api/edit': return self.send(h, {'edits': self.edit(m)})
            if p == '/arrange/api/crop': return self.send(h, {'crop': self.crop(m)})
            room = m['room']
            if p != '/arrange/api/save' or room not in ROOMS: raise ValueError('room')
            sections = None if m.get('sections') is None else clean(m['sections'])
            more = {} if sections is None else {**({'order': clean_order(m['order'], sections)} if m.get('order') else {}), **({'aside': clean_aside(m['aside'])} if m.get('aside') else {})}
        except (ValueError, KeyError, TypeError) as e:
            return self.send(h, {'error': str(e)}, 400)
        with self.lock:
            self.log({'room': room, 'sections': sections, **more})
            if sections is None:
                if os.path.exists(self.file(room)): os.remove(self.file(room))  # (every save is in log.jsonl)
            else: self.write(self.file(room), {'room': room, 'at': now(), 'sections': sections, **more})
        return self.send(h, {'ok': True})
