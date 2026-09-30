#!/usr/bin/env python3
"""Build the triage index: every photograph in the recovered archive (and any Lightroom export folder),
classified, de-duplicated, with stack/burst sequences collapsed, plus thumbnails for review.

Usage: build.py [--archive DIR] [--exports DIR ...] [--out tools/triage/cache]
Reads only. Writes thumbnails and index.json under --out. Nothing from research/ is read.
"""
import argparse, hashlib, json, os, re, subprocess, sys, time, unicodedata
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
IMG_EXT = {'.jpg', '.jpeg', '.png', '.tif', '.tiff', '.heic'}
RAW_EXT = {'.nef', '.dng'}
# folder name -> pipeline trip id (others get a slug)
TRIP_IDS = {
    'Austria - Hallstatt - February': 'hallstatt-feb', 'Austria - Hallstatt - April': 'hallstatt-apr',
    'Sweden - Abisko and Kiruna': 'abisko', 'Morocco': 'morocco', 'Spain - Mallorca': 'mallorca',
    'Greece - Athens and Meteora': 'athens-meteora', 'Wyoming - Moosehead Ranch - August 2025': 'wyoming',
}

def slug(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')

def sha12(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()[:12]

def scan(roots):
    files = []
    for label, root in roots:
        root = os.path.abspath(os.path.expanduser(root))
        if not os.path.isdir(root):
            print(f'skip (missing): {root}', file=sys.stderr); continue
        for dp, dns, fns in os.walk(root):
            dns[:] = [d for d in dns if d.lower() != 'research']
            for fn in fns:
                ext = os.path.splitext(fn)[1].lower()
                if ext in IMG_EXT or ext in RAW_EXT:
                    p = os.path.join(dp, fn)
                    rel = os.path.relpath(p, root)
                    parts = rel.split(os.sep)
                    # trip folder: "2025 Abroad/<trip>/<date>/file" or "<trip>/<date>/file" or "<trip>/file"
                    trip_folder = parts[1] if len(parts) > 2 and parts[0].startswith('20') and ' ' in parts[0] else parts[0]
                    files.append({'source': label, 'root': root, 'path': p, 'rel': rel, 'name': fn, 'ext': ext,
                                  'trip_folder': trip_folder, 'trip': TRIP_IDS.get(trip_folder, slug(trip_folder)),
                                  'bytes': os.path.getsize(p)})
    return files

def exif_batch(paths):
    """One exiftool call per 400 files; returns dict path -> fields."""
    out = {}
    tags = ['-Make', '-Model', '-Software', '-DateTimeOriginal', '-SubSecTimeOriginal', '-OffsetTimeOriginal',
            '-ImageWidth', '-ImageHeight', '-GPSLatitude', '-GPSLongitude', '-ExposureTime', '-FNumber', '-ISO', '-FocalLength']
    for i in range(0, len(paths), 400):
        chunk = paths[i:i + 400]
        try:
            r = subprocess.run(['exiftool', '-json', '-fast2', '-n', '-q', *tags, *chunk], capture_output=True, text=True, timeout=600)
            for row in json.loads(r.stdout or '[]'):
                out[row.get('SourceFile')] = row
        except Exception as e:
            print(f'exiftool chunk failed: {e}', file=sys.stderr)
    return out

def thumb(item, outdir):
    """1200px preview JPEG. sips for images (incl. HEIC); exiftool embedded preview for RAW."""
    dst = os.path.join(outdir, item['id'] + '.jpg')
    if os.path.exists(dst):
        return dst
    try:
        if item['ext'] in RAW_EXT:
            for tag in ('-JpgFromRaw', '-PreviewImage', '-ThumbnailImage'):
                r = subprocess.run(['exiftool', '-b', tag, item['path']], capture_output=True, timeout=60)
                if r.stdout and len(r.stdout) > 2000:
                    tmp = dst + '.full.jpg'
                    open(tmp, 'wb').write(r.stdout)
                    subprocess.run(['sips', '-Z', '1200', tmp, '--out', dst], capture_output=True, timeout=60)
                    os.remove(tmp)
                    break
        else:
            subprocess.run(['sips', '-Z', '1200', '-s', 'format', 'jpeg', item['path'], '--out', dst], capture_output=True, timeout=60)
    except Exception as e:
        print(f'thumb failed {item["name"]}: {e}', file=sys.stderr)
    return dst if os.path.exists(dst) else None

def dhash(path):
    """64-bit difference hash from a 9x8 grayscale, via sips + PIL-free reading of a tiny bitmap is awkward;
    use PIL if present, else skip."""
    try:
        from PIL import Image
        with Image.open(path) as im:
            im = im.convert('L').resize((9, 8))
            px = list(im.getdata())
        bits = 0
        for y in range(8):
            for x in range(8):
                bits = (bits << 1) | (1 if px[y * 9 + x] > px[y * 9 + x + 1] else 0)
        return bits
    except Exception:
        return None

def ham(a, b):
    return bin(a ^ b).count('1')

def parse_dt(s):
    if not s: return None
    for fmt in ('%Y:%m:%d %H:%M:%S', '%Y:%m:%d %H:%M:%S.%f'):
        try: return datetime.strptime(s[:26], fmt)
        except Exception: pass
    return None

def classify(it):
    make = (it.get('make') or '').upper(); model = (it.get('model') or '')
    long = max(it.get('w') or 0, it.get('h') or 0)
    if 'APPLE' in make or it['ext'] == '.heic' or model.startswith('iPhone'):
        return 'phone'   # includes iPhone ProRAW DNGs
    if it['ext'] in RAW_EXT:
        return 'process'
    if 'NIKON' in make and 'COOLPIX' not in model.upper():
        return 'final' if long >= 3000 else 'small'
    if long >= 3000:
        return 'final'
    return 'other'

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--archive', default=os.path.expanduser('~/Pictures/Photography Travel Archive/By Location'))
    ap.add_argument('--exports', nargs='*', default=[os.path.expanduser('~/Pictures/Lightroom Exports')])
    ap.add_argument('--out', default=os.path.join(HERE, 'cache'))
    ap.add_argument('--workers', type=int, default=6)
    a = ap.parse_args()
    t0 = time.time()
    os.makedirs(os.path.join(a.out, 'thumbs'), exist_ok=True)
    roots = [('archive', a.archive)] + [('lightroom', e) for e in a.exports]
    files = scan(roots)
    print(f'scanned {len(files)} files in {time.time()-t0:.0f}s')
    for f in files:
        f['id'] = sha12(f['path'])
    ex = exif_batch([f['path'] for f in files])
    print(f'exif read for {len(ex)} files in {time.time()-t0:.0f}s')
    for f in files:
        r = ex.get(f['path'], {})
        f.update({'make': r.get('Make'), 'model': r.get('Model'), 'software': r.get('Software'),
                  'dt': r.get('DateTimeOriginal'), 'w': r.get('ImageWidth'), 'h': r.get('ImageHeight'),
                  'gps': [r.get('GPSLatitude'), r.get('GPSLongitude')] if r.get('GPSLatitude') is not None else None,
                  'exposure': {'t': r.get('ExposureTime'), 'f': r.get('FNumber'), 'iso': r.get('ISO'), 'mm': r.get('FocalLength')}})
        f['class'] = classify(f)
    with ThreadPoolExecutor(a.workers) as pool:
        thumbs = list(pool.map(lambda it: thumb(it, os.path.join(a.out, 'thumbs')), files))
    for f, t in zip(files, thumbs):
        f['thumb'] = os.path.relpath(t, a.out) if t else None
        f['hash'] = dhash(t) if t else None
    print(f'thumbs done in {time.time()-t0:.0f}s')
    # sequences: Nikon frames within a trip, sorted by time, gap <= 5s, run length >= 5 -> process (burst/stack)
    by_trip = {}
    for f in files:
        by_trip.setdefault(f['trip'], []).append(f)
    for trip, items in by_trip.items():
        nik = [i for i in items if (i.get('make') or '').upper().startswith('NIKON') and parse_dt(i.get('dt')) and i['ext'] not in ('.tif', '.tiff') and '-' not in os.path.splitext(i['name'].split('__')[0])[0]]
        nik.sort(key=lambda i: parse_dt(i['dt']))
        run = []
        def flush(run):
            if len(run) >= 5:
                sid = f"{trip}-seq-{run[0]['id']}"
                for i in run:
                    i['sequence'] = sid; i['sequence_len'] = len(run)
                    if i['class'] == 'final': i['class'] = 'process'
        for i in nik:
            if run and (parse_dt(i['dt']) - parse_dt(run[-1]['dt'])).total_seconds() <= 5:
                run.append(i)
            else:
                flush(run); run = [i]
        flush(run)
        # near-duplicates: dhash distance <= 6 within the trip -> group, keep largest as representative
        hashed = [i for i in items if i.get('hash') is not None]
        groups = []
        for i in hashed:
            placed = False
            for g in groups:
                if ham(g[0]['hash'], i['hash']) <= 6:
                    g.append(i); placed = True; break
            if not placed: groups.append([i])
        for g in groups:
            if len(g) > 1:
                g.sort(key=lambda i: -(i.get('bytes') or 0))
                for k, i in enumerate(g):
                    i['dup_group'] = g[0]['id']; i['dup_rank'] = k; i['dup_count'] = len(g)
    index = {'generated_at': datetime.now().isoformat(timespec='seconds'), 'roots': roots,
             'trips': sorted(by_trip.keys()), 'files': files}
    json.dump(index, open(os.path.join(a.out, 'index.json'), 'w'), indent=0, default=str)
    from collections import Counter
    c = Counter((f['trip'], f['class']) for f in files)
    for trip in sorted(by_trip):
        print(f"{trip:32} " + '  '.join(f"{cls}:{c[(trip,cls)]}" for cls in ('final','process','phone','small','other') if c[(trip,cls)]))
    print(f'done in {time.time()-t0:.0f}s -> {os.path.join(a.out, "index.json")}')

if __name__ == '__main__':
    main()
