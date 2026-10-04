#!/usr/bin/env python3
"""Build the index for the sort page.

Three kinds of photograph, shown together by location so Jack can see overlaps and choose what to use:
  selected   already marked keep / edits needed / maybe / stack in triage (tools/triage/cache/index.json)
  album      loose albums whose photographs belong to several trips (so far the SD-card RAWs in
             ~/Desktop/Additional abroad flicks); Jack places each by trip on the page
  lightroom  RAW originals the Lightroom app keeps locally (read-only), for the trips' dates, that are not
             already selected, on the SD card, or rejected in triage

Each gets a 2000 px preview (RAW: the embedded JPEG, so unedited) and a difference hash; frames that are the same
shot (same camera file number on the same day) or look alike (hash, or seconds apart) are linked.

Usage: sort_build.py [--album DIR ...]
Reads only. Writes previews to tools/triage/cache/sort-thumbs/ and tools/triage/cache/sort-index.json.
"""
import argparse, csv, glob, hashlib, json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
CACHE = os.path.join(HERE, 'cache')
THUMBS = os.path.join(CACHE, 'sort-thumbs')
EXT = {'.nef', '.dng', '.jpg', '.jpeg', '.png', '.tif', '.tiff', '.heic'}
RAW_EXT = {'.nef', '.dng'}
DEFAULT_ALBUMS = [os.path.expanduser('~/Desktop/Additional abroad flicks')]
LIGHTROOM_ORIGINALS = os.path.expanduser('~/Pictures/Lightroom Library.lrlibrary/*/originals/2025/*')

# The buttons on the page, in key order (1 to 9, then 0). 'other' takes a note.
PLACES = [('vienna', 'Vienna'), ('morocco', 'Morocco'), ('mallorca', 'Mallorca'), ('malta', 'Malta'),
          ('cinque-terre', 'Cinque Terre'), ('rome-vatican', 'Rome / Vatican'), ('hallstatt', 'Hallstatt'),
          ('meteora', 'Meteora'), ('athens', 'Athens'), ('other', 'Other')]
# A place button -> the triage trip its photographs sit with.
TRIP_OF_PLACE = {'vienna': 'austria-vienna', 'morocco': 'morocco', 'mallorca': 'mallorca', 'malta': 'malta',
                 'cinque-terre': 'italy-cinque-terre', 'rome-vatican': 'italy-rome-april-12-to-14', 'hallstatt': 'hallstatt-apr',
                 'meteora': 'athens-meteora', 'athens': 'athens-meteora', 'other': 'other'}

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

# Lightroom keeps originals in folders named for the capture day. (first day, last day, trip). Abisko and
# Australia are finished rooms and are left out.
LIGHTROOM_TRIPS = [
    ('2025-02-07', '2025-02-09', 'israel-jerusalem-and-tel-aviv'), ('2025-02-15', '2025-02-17', 'italy-florence'),
    ('2025-02-24', '2025-02-25', 'hallstatt-feb'), ('2025-03-06', '2025-03-10', 'spain-barcelona'),
    ('2025-03-29', '2025-03-31', 'austria-vienna'), ('2025-04-02', '2025-04-04', 'morocco'),
    ('2025-04-05', '2025-04-07', 'mallorca'), ('2025-04-11', '2025-04-11', 'italy-cinque-terre'),
    ('2025-04-12', '2025-04-14', 'italy-rome-april-12-to-14'), ('2025-04-18', '2025-04-22', 'italy-rome-april-18-to-22'),
    ('2025-04-27', '2025-04-28', 'hallstatt-apr'), ('2025-05-03', '2025-05-04', 'athens-meteora'),
    ('2025-08-08', '2025-08-14', 'wyoming'),
]

# Rooms and the triage trips that feed them. A trip may feed two rooms (Barcelona: the rain and the Sagrada
# Família). Every other trip that has photographs falls under "Places without a room".
ROOMS = [
    ('sand-to-sea', 'Sand to sea', ['morocco', 'spain-barcelona', 'mallorca', 'italy-cinque-terre']),
    ('religion', 'The religion room', ['israel-jerusalem-and-tel-aviv', 'italy-rome-april-12-to-14', 'italy-rome-april-18-to-22',
                                       'italy-florence', 'spain-barcelona', 'malta']),
    ('mountains', 'The mountain room', ['hallstatt-feb', 'hallstatt-apr', 'athens-meteora']),
    ('wyoming', 'Wyoming', ['wyoming']),
]
FINISHED = {'abisko', 'australia'}

# A trip that feeds two rooms shows each photograph in one room only. Frames named here go to that room ('none':
# no room, shown under "Places without a room"); every other frame of the trip goes to the trip's default room.
# Sorted by the Sand to sea thread on October 3, 2026 from Jack's notes on the page (which sent these to the room on religion, some as small pieces) and his review; the 'none' set is a proposal he has not ruled on.
SPLIT_DEFAULT = {'spain-barcelona': 'religion'}
ROOM_OF_FRAME = {
    # Barcelona, March 7 to 9, 2025: weather and sea for Sand to sea's rain passage
    ('DSC_0953', '2025-03-08'): 'sand-to-sea',   # fogged hillside
    ('DSC_1287', '2025-03-09'): 'sand-to-sea', ('DSC_1359', '2025-03-09'): 'sand-to-sea',   # surfers
    ('DSC_1614', '2025-03-09'): 'sand-to-sea', ('DSC_1615', '2025-03-09'): 'sand-to-sea',   # ships under grey cloud, the port
    ('DSC_1634', '2025-03-09'): 'sand-to-sea', ('DSC_1636', '2025-03-09'): 'sand-to-sea',   # sun through cloud
    # Barcelona street and animals: neither room (in his view they suit neither)
    ('DSC_0574', '2025-03-07'): 'none', ('DSC_0652', '2025-03-08'): 'none', ('DSC_0770', '2025-03-08'): 'none',
    ('DSC_0843', '2025-03-08'): 'none', ('DSC_1602', '2025-03-09'): 'none', ('IMG_1172', '2025-03-09'): 'none',
    # Palma cathedral, from the Mallorca days: the religion room's assorted set
    ('DSC_6721', '2025-04-07'): 'religion',
}
TRIP_NAMES = {
    'morocco': 'Morocco', 'spain-barcelona': 'Barcelona', 'mallorca': 'Mallorca', 'italy-cinque-terre': 'Cinque Terre',
    'israel-jerusalem-and-tel-aviv': 'Jerusalem and Tel Aviv', 'italy-rome-april-12-to-14': 'Rome and the Vatican, April 12 to 14',
    'italy-rome-april-18-to-22': 'Rome, April 18 to 22', 'italy-florence': 'Florence', 'malta': 'Malta',
    'hallstatt-feb': 'Hallstatt, February', 'hallstatt-apr': 'Hallstatt, April', 'athens-meteora': 'Athens and Meteora',
    'wyoming': 'Wyoming', 'austria-vienna': 'Vienna', 'other': 'Other',
    'belgium-brussels': 'Brussels', 'czechia-prague': 'Prague', 'hungary-budapest': 'Budapest', 'france-paris': 'Paris',
    'georgia-tbilisi-and-kutaisi': 'Georgia', 'austria-salzburg': 'Salzburg',
}
PICKABLE = {'keep', 'edit', 'maybe', 'stack'}


def fid(path):
    st = os.stat(path)
    return hashlib.sha1(f'{os.path.basename(path)}:{st.st_size}'.encode()).hexdigest()[:12]


def stem(name):
    """Camera file number without the archive's suffix or the extension: 'DSC_4968__5C32...jpg' -> 'DSC_4968'."""
    return os.path.splitext(name.split('__')[0])[0].upper()


def day(dt):
    return dt[:10].replace(':', '-') if dt else ''


def exif_batch(paths):
    out = {}
    for i in range(0, len(paths), 200):
        r = subprocess.run(['exiftool', '-j', '-n', '-DateTimeOriginal', '-Orientation', '-ExposureTime', '-FNumber', '-ISO',
                            '-FocalLength', '-ImageWidth', '-ImageHeight', '-Model', *paths[i:i + 200]],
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
            subprocess.run(['sips', '-Z', '2000', '-s', 'format', 'jpeg', '-s', 'formatOptions', '82', item['path'], '--out', dst], capture_output=True, timeout=600)
    except Exception as e:
        print(f'preview failed {item["name"]}: {e}', file=sys.stderr)
    return os.path.exists(dst)


def dhash(path):
    try:
        from PIL import Image
        with Image.open(path) as im:
            px = list(im.convert('L').resize((9, 8)).tobytes())
        bits = 0
        for y in range(8):
            for x in range(8):
                bits = (bits << 1) | (1 if px[y * 9 + x] > px[y * 9 + x + 1] else 0)
        return bits
    except Exception:
        return None


def read_files(paths, source, extra):
    ex = exif_batch(paths)
    items = []
    for p in paths:
        e = ex.get(p, {})
        dt = str(e.get('DateTimeOriginal') or '')
        items.append({
            'id': fid(p), 'source': source, 'path': p, 'name': os.path.basename(p), 'ext': os.path.splitext(p)[1].lower(),
            'bytes': os.path.getsize(p), 'dt': dt, 'date': day(dt), 'orientation': e.get('Orientation'),
            'w': e.get('ImageWidth'), 'h': e.get('ImageHeight'),
            'exposure': {'t': e.get('ExposureTime'), 'f': e.get('FNumber'), 'iso': e.get('ISO'), 'mm': e.get('FocalLength')},
            **extra(p, day(dt)),
        })
    return items


def scan_album(album):
    paths = sorted(os.path.join(dp, f) for dp, _, fs in os.walk(album) for f in fs
                   if os.path.splitext(f)[1].lower() in EXT and not f.startswith('.'))
    return read_files(paths, 'album', lambda p, d: {'album': os.path.basename(album.rstrip('/')), 'guess': DATE_GUESS.get(d, '')})


def scan_lightroom():
    paths, trip_of = [], {}
    for folder in sorted(glob.glob(LIGHTROOM_ORIGINALS)):
        d = os.path.basename(folder)
        trip = next((t for a, b, t in LIGHTROOM_TRIPS if a <= d <= b), None)
        if not trip:
            continue
        for f in sorted(os.listdir(folder)):
            if os.path.splitext(f)[1].lower() in EXT and not f.startswith('.'):
                p = os.path.join(folder, f); paths.append(p); trip_of[p] = trip
    return read_files(paths, 'lightroom', lambda p, d: {'trip': trip_of[p]})


def triage():
    """Every triage card with its mark; the selected ones (one per duplicate group) are shown on the page."""
    idx_path, csv_path = os.path.join(CACHE, 'index.json'), os.path.join(ROOT, 'content', 'photography', 'triage.csv')
    if not (os.path.exists(idx_path) and os.path.exists(csv_path)):
        return [], []
    marks = {r['id']: r['mark'] for r in csv.DictReader(open(csv_path, newline=''))}
    files = json.load(open(idx_path))['files']
    selected, seen = [], set()
    for f in sorted(files, key=lambda f: (f['trip'], f.get('dt') or '', f['name'])):
        f['mark'] = marks.get(f['id'], '')
        if f['mark'] not in PICKABLE:
            continue
        key = f.get('sequence') or (('dup:' + str(f['dup_group'])) if f.get('dup_group') else None)
        if key:
            if (f['trip'], key) in seen:
                continue
            seen.add((f['trip'], key))
        selected.append({'id': f['id'], 'source': 'triage', 'trip': f['trip'], 'mark': f['mark'], 'name': f['name'], 'path': f.get('rel') or f['path'],
                         'dt': f.get('dt') or '', 'date': day(f.get('dt') or ''), 'w': f.get('w'), 'h': f.get('h'), 'class': f.get('class', ''),
                         'exposure': f.get('exposure') or {}, 'hash': f.get('hash')})
    return selected, files


def secs(dt):
    try:
        return datetime.strptime(dt[:19], '%Y:%m:%d %H:%M:%S').timestamp()
    except Exception:
        return None


def link(selected, album, lightroom, all_triage):
    """Same shot: same camera file number on the same day. Look alike: hashes within 6 bits, or taken within 20 s
    with hashes within 18 bits. Returns {id: {'same': [...], 'near': [...]}} and the Lightroom originals to show."""
    by_frame = {}
    for f in all_triage:
        by_frame.setdefault((stem(f['name']), day(f.get('dt') or '')), []).append(f)
    sel_frame = {(stem(s['name']), s['date']): s['id'] for s in selected if s['date']}
    alb_frame = {(stem(a['name']), a['date']): a['id'] for a in album}
    links = {}

    def entry(i):
        return links.setdefault(i, {'same': [], 'near': []})

    def add(a, kind, b):
        if a != b:
            entry(a)[kind].append(b); entry(b)[kind].append(a)

    for a in album:
        s = sel_frame.get((stem(a['name']), a['date']))
        if s:
            add(a['id'], 'same', s)
    shown, hidden = [], {'selected': 0, 'album': 0, 'rejected': 0}
    for l in lightroom:
        k = (stem(l['name']), l['date'])
        if k in sel_frame:                      # the RAW behind a photograph already selected
            entry(sel_frame[k])['lightroom'] = True; hidden['selected'] += 1; continue
        if k in alb_frame:                      # the same RAW is on the SD card: one card, the album's
            entry(alb_frame[k])['lightroom'] = True; hidden['album'] += 1; continue
        arch = by_frame.get(k, [])
        if arch and all(f['mark'] == 'reject' for f in arch):   # already ruled out in triage
            hidden['rejected'] += 1; continue
        l['in_archive'] = bool(arch)
        shown.append(l)

    everything = [x for x in selected + album + shown if x.get('hash') is not None]
    everything.sort(key=lambda x: x['dt'] or '9')
    for i, a in enumerate(everything):
        ta = secs(a['dt'])
        for b in everything[i + 1:]:
            if a['date'] and b['date'] and a['date'] != b['date']:
                break
            if b['id'] in links.get(a['id'], {}).get('same', []):
                continue
            d = bin(a['hash'] ^ b['hash']).count('1'); tb = secs(b['dt'])
            close = ta is not None and tb is not None and abs(ta - tb) <= 20
            if d <= 6 or (close and d <= 18):
                add(a['id'], 'near', b['id'])
    return links, shown, hidden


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
    lightroom = scan_lightroom()
    with ThreadPoolExecutor(6) as ex:
        ok = list(ex.map(thumb, album + lightroom))
    good = {it['id'] for it, g in zip(album + lightroom, ok) if g}
    album = sorted((x for x in album if x['id'] in good), key=lambda it: (it['dt'] or '9', it['name']))
    lightroom = sorted((x for x in lightroom if x['id'] in good), key=lambda it: (it['dt'] or '9', it['name']))
    for x in album + lightroom:
        x['hash'] = dhash(os.path.join(THUMBS, x['id'] + '.jpg'))
    selected, all_triage = triage()
    for s in selected:   # triage hashes come from its own 1200 px previews, the same measure
        if s.get('hash') is None:
            s['hash'] = dhash(os.path.join(CACHE, 'thumbs', s['id'] + '.jpg'))
    links, lightroom, hidden = link(selected, album, lightroom, all_triage)
    for x in selected + album + lightroom:
        x.pop('hash', None); x.pop('orientation', None)
    room_of = {}
    for x in selected + album + lightroom:
        r = ROOM_OF_FRAME.get((stem(x['name']), x['date'])) or SPLIT_DEFAULT.get(x.get('trip'))
        if r:
            room_of[x['id']] = r
    idx = {'generated_at': datetime.now().isoformat(timespec='seconds'), 'places': PLACES, 'trip_of_place': TRIP_OF_PLACE,
           'rooms': ROOMS, 'finished': sorted(FINISHED), 'trip_names': TRIP_NAMES,
           'album': album, 'selected': selected, 'lightroom': lightroom, 'links': links, 'lightroom_hidden': hidden, 'room_of': room_of}
    json.dump(idx, open(os.path.join(CACHE, 'sort-index.json'), 'w'))
    same = sum(1 for x in album if links.get(x['id'], {}).get('same'))
    near = sum(1 for x in album if links.get(x['id'], {}).get('near'))
    print(f'{len(album)} album photographs: {same} are the same shot as a selected photograph, {near} look like another photograph')
    print(f'{len(selected)} selected in triage; {len(lightroom)} Lightroom originals not yet selected '
          f'(left out: {hidden["selected"]} already selected, {hidden["album"]} also on the SD card, {hidden["rejected"]} rejected in triage)')


if __name__ == '__main__':
    main()
