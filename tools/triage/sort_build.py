#!/usr/bin/env python3
"""Build the index for the sort page: loose albums of photographs that belong to several trips (so far the
SD-card RAWs in ~/Desktop/Additional abroad flicks), each with a 2000 px preview and a guessed place from the
camera date, plus the photographs already marked in triage, grouped by room, for picking the prominent ones.

Usage: sort_build.py [--album DIR ...]
Reads only. Writes previews to tools/triage/cache/sort-thumbs/ and tools/triage/cache/sort-index.json.
"""
import argparse, csv, hashlib, json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
CACHE = os.path.join(HERE, 'cache')
THUMBS = os.path.join(CACHE, 'sort-thumbs')
EXT = {'.nef', '.dng', '.jpg', '.jpeg', '.png', '.tif', '.tiff', '.heic'}
RAW_EXT = {'.nef', '.dng'}
DEFAULT_ALBUMS = [os.path.expanduser('~/Desktop/Additional abroad flicks')]

# The buttons on the page, in key order (1 to 9, then 0). 'other' takes a note.
PLACES = [('vienna', 'Vienna'), ('morocco', 'Morocco'), ('mallorca', 'Mallorca'), ('malta', 'Malta'),
          ('cinque-terre', 'Cinque Terre'), ('rome-vatican', 'Rome / Vatican'), ('hallstatt', 'Hallstatt'),
          ('meteora', 'Meteora'), ('athens', 'Athens'), ('other', 'Other')]

# Camera date -> the place the 2025 itinerary puts Jack in (docs/photography-run/DIRECTION.md and the archive's
# dated folders). A guess only: the page shows it as unconfirmed until Jack clicks. Dates not listed get none.
DATE_GUESS = {
    '2025-03-31': 'vienna',
    '2025-04-03': 'morocco', '2025-04-04': 'morocco',
    '2025-04-05': 'mallorca', '2025-04-06': 'mallorca', '2025-04-07': 'mallorca',
    '2025-04-11': 'cinque-terre',
    '2025-04-13': 'rome-vatican', '2025-04-14': 'rome-vatican',
    '2025-04-21': 'malta',
    '2025-04-27': 'hallstatt', '2025-04-28': 'hallstatt',
    '2025-05-03': 'athens', '2025-05-04': 'meteora',
}

# Rooms and the triage trips that feed them, for the "pick the prominent ones" tab.
ROOMS = [
    ('sand-to-sea', 'Sand to sea', ['morocco', 'mallorca', 'italy-cinque-terre']),   # Barcelona's rain frames are not on disk yet; its marked frames are the Sagrada Família (religion room)
    ('religion', 'The religion room', ['israel-jerusalem-and-tel-aviv', 'italy-rome-april-12-to-14', 'italy-rome-april-18-to-22', 'italy-florence', 'spain-barcelona']),
    ('mountains', 'The mountain room', ['hallstatt-feb', 'hallstatt-apr', 'athens-meteora']),
    ('wyoming', 'Wyoming', ['wyoming']),
]
PICKABLE = {'keep', 'edit', 'maybe', 'stack'}


def fid(path):
    st = os.stat(path)
    return hashlib.sha1(f'{os.path.basename(path)}:{st.st_size}'.encode()).hexdigest()[:12]


def exif_batch(paths):
    out = {}
    for i in range(0, len(paths), 200):
        r = subprocess.run(['exiftool', '-j', '-n', '-DateTimeOriginal', '-Orientation', '-ExposureTime', '-FNumber', '-ISO',
                            '-FocalLength', '-ImageWidth', '-ImageHeight', '-Model', '-LensID', *paths[i:i + 200]],
                           capture_output=True, text=True, timeout=600)
        for row in json.loads(r.stdout or '[]'):
            out[row['SourceFile']] = row
    return out


def thumb(item):
    dst = os.path.join(THUMBS, item['id'] + '.jpg')
    if os.path.exists(dst):
        return True
    try:
        if item['ext'] in RAW_EXT:
            for tag in ('-JpgFromRaw', '-PreviewImage'):
                r = subprocess.run(['exiftool', '-b', tag, item['path']], capture_output=True, timeout=120)
                if r.stdout and len(r.stdout) > 2000:
                    tmp = dst + '.full.jpg'
                    open(tmp, 'wb').write(r.stdout)
                    subprocess.run(['sips', '-Z', '2000', '-s', 'formatOptions', '82', tmp, '--out', dst], capture_output=True, timeout=120)
                    os.remove(tmp)
                    deg = {3: '180', 6: '90', 8: '270'}.get(item.get('orientation'))  # embedded previews carry no orientation
                    if deg and os.path.exists(dst):
                        subprocess.run(['sips', '-r', deg, dst], capture_output=True, timeout=60)
                    break
        else:
            subprocess.run(['sips', '-Z', '2000', '-s', 'format', 'jpeg', '-s', 'formatOptions', '82', item['path'], '--out', dst], capture_output=True, timeout=300)
    except Exception as e:
        print(f'preview failed {item["name"]}: {e}', file=sys.stderr)
    return os.path.exists(dst)


def scan_album(album):
    paths = sorted(os.path.join(dp, f) for dp, _, fs in os.walk(album) for f in fs
                   if os.path.splitext(f)[1].lower() in EXT and not f.startswith('.'))
    ex = exif_batch(paths)
    items = []
    for p in paths:
        e = ex.get(p, {})
        dt = str(e.get('DateTimeOriginal') or '')
        date = dt[:10].replace(':', '-') if dt else ''
        items.append({
            'id': fid(p), 'source': 'album', 'album': os.path.basename(album.rstrip('/')), 'path': p, 'name': os.path.basename(p),
            'ext': os.path.splitext(p)[1].lower(), 'bytes': os.path.getsize(p), 'dt': dt, 'date': date,
            'guess': DATE_GUESS.get(date, ''), 'orientation': e.get('Orientation'),
            'w': e.get('ImageWidth'), 'h': e.get('ImageHeight'), 'model': e.get('Model', ''),
            'exposure': {'t': e.get('ExposureTime'), 'f': e.get('FNumber'), 'iso': e.get('ISO'), 'mm': e.get('FocalLength')},
        })
    return items


def triage_picks():
    """Photographs already marked keep / edits needed / maybe / stack in triage, one card per duplicate group."""
    idx_path, csv_path = os.path.join(CACHE, 'index.json'), os.path.join(ROOT, 'content', 'photography', 'triage.csv')
    if not (os.path.exists(idx_path) and os.path.exists(csv_path)):
        return []
    marks = {r['id']: r['mark'] for r in csv.DictReader(open(csv_path, newline=''))}
    files = json.load(open(idx_path))['files']
    out, seen = [], set()
    for f in sorted(files, key=lambda f: (f['trip'], f.get('dt') or '', f['name'])):
        m = marks.get(f['id'], '')
        if m not in PICKABLE:
            continue
        key = f.get('sequence') or (('dup:' + str(f['dup_group'])) if f.get('dup_group') else None)
        if key:
            if (f['trip'], key) in seen:
                continue
            seen.add((f['trip'], key))
        out.append({'id': f['id'], 'source': 'triage', 'trip': f['trip'], 'mark': m, 'name': f['name'], 'path': f.get('rel') or f['path'],
                    'dt': f.get('dt') or '', 'w': f.get('w'), 'h': f.get('h'), 'class': f.get('class', ''), 'exposure': f.get('exposure') or {}})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--album', action='append')
    a = ap.parse_args()
    os.makedirs(THUMBS, exist_ok=True)
    album = []
    for d in (a.album or DEFAULT_ALBUMS):
        if os.path.isdir(d):
            album += scan_album(d)
        else:
            print(f'album not found: {d}', file=sys.stderr)
    with ThreadPoolExecutor(6) as ex:
        ok = list(ex.map(thumb, album))
    album = [it for it, good in zip(album, ok) if good]
    album.sort(key=lambda it: (it['dt'] or '9', it['name']))
    idx = {'generated_at': datetime.now().isoformat(timespec='seconds'), 'places': PLACES, 'rooms': ROOMS,
           'album': album, 'picks': triage_picks()}
    json.dump(idx, open(os.path.join(CACHE, 'sort-index.json'), 'w'))
    print(f'{len(album)} album photographs ({sum(1 for x in album if x["guess"])} with a guessed place), {len(idx["picks"])} marked photographs for picking')


if __name__ == '__main__':
    main()
