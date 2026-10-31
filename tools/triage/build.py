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
WORK_EXT = {'.psd', '.jxl'}   # Photoshop working files and JPEG XL exports: read only for trip sources below
RAW_EXT = {'.nef', '.dng'}
# folder name -> pipeline trip id (others get a slug)
TRIP_IDS = {
    'Austria - Hallstatt - February': 'hallstatt-feb', 'Austria - Hallstatt - April': 'hallstatt-apr',
    'Sweden - Abisko and Kiruna': 'abisko', 'Morocco': 'morocco', 'Spain - Mallorca': 'mallorca',
    'Greece - Athens and Meteora': 'athens-meteora', 'Wyoming - Moosehead Ranch - August 2025': 'wyoming',
}

# Trips whose photographs live outside the archive, scattered over several folders. Each source is read in
# place (never moved). Order matters: when the same bytes sit in two places, the first source keeps the card
# and the others are listed under also_at. 'sequence': the whole folder is one stack (bracket sets shot
# seconds apart, which the five-second burst rule would split). 'manifest': metadata for staged copies.
H = os.path.expanduser('~')
TRIP_SOURCES = {
    'australia': {
        'sources': [
            {'label': 'finals', 'path': f'{H}/Desktop/australia photos'},
            {'label': 'old-project', 'path': f'{H}/Desktop/Projects/jack-daniels-australia/media-src/photos',
             'groups': f'{H}/Desktop/Projects/jack-daniels-australia/media-src/photos.json'},
            {'label': 'lightroom-imports', 'path': f'{H}/Pictures/Lightroom Imports/Australia'},
            {'label': 'downloads', 'path': f'{H}/Downloads/australia', 'sequence_dirs': ['photostack 1']},
            {'label': 'downloads', 'files': [f'{H}/Downloads/{n}' for n in (
                'Untitled-3.png', 'Untitled-4.png', 'Untitled-5.png', 'Untitled-6.png', 'Untitled-7.png', 'Untitled-8.png',
                'Untitled-5.jpg', 'biglibraryshot_plus_glow.jpg', 'biglibraryshot_plus_glow-Edit.tif',
                'biglibraryshot_plus_glow-Edit-2-Edit.jpg', 'lonelylibraryexpanded copy.tif',
                'lonelylibraryexpanded-copy-2-edit-8box-xmirror-corrected.jxl',
                'lonelylibraryexpanded-copy-2-edit-8box-xmirror-corrected copy.jxl',
                'birbDSC_9034-topaz-sharpen.tif', 'DSC_9034.NEF', 'luminarmuddystack.tiff')]},
            {'label': 'codex', 'files': [f'{H}/Documents/Codex/2026-06-24/pleas/outputs/lonelylibraryexpanded_srgb_8bit.png',
                                         f'{H}/Documents/Codex/2026-06-24/pleas/outputs/lonelylibraryexpanded_srgb_q97.jpg',
                                         f'{H}/Documents/Codex/2026-06-24/how-d/outputs/lonelylibraryexpanded-copy-2-edit-8box-xmirror.tif',
                                         f'{H}/Documents/Codex/2026-06-24/how-d/outputs/lonelylibraryexpanded-copy-2-edit-8box-xmirror-corrected.tif']},
            {'label': 'lightroom-originals', 'globs': [f'{H}/Pictures/Lightroom Library.lrlibrary/*/originals/2026/2026-03-1[4-9]',
                                                       f'{H}/Pictures/Lightroom Library.lrlibrary/*/originals/2026/2026-03-2[01]']},
            {'label': 'photos', 'path': os.path.join(HERE, 'cache', 'sources', 'australia-photos'), 'manifest': True},
        ],
        # Pictures downloaded from other photographers sit beside the trip files (a reverse-image-search set in
        # ~/Desktop/aussie). Any file whose Lightroom source name is one of these is flagged, never a final.
        'third_party_dirs': [f'{H}/Desktop/aussie'],
        # camera clock -> local time on the trip (the D7500 was on CET; AEDT is UTC+11)
        'camera_clock_offset_h': 10, 'local_tz': 'AEDT',
        'places': [  # (local date, local hh:mm from, to, place) for camera frames without GPS
            ('2026-03-16', '00:00', '23:59', 'Melbourne: State Library Victoria'),
            ('2026-03-17', '00:00', '23:59', 'Great Ocean Road: Twelve Apostles and Port Campbell coast'),
            ('2026-03-19', '00:00', '23:59', 'Blue Mountains: Wentworth Falls'),
        ],
    },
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
                    # embedded previews carry no orientation: turn portrait frames upright
                    o = subprocess.run(['exiftool', '-n', '-s3', '-Orientation', item['path']], capture_output=True, text=True, timeout=30).stdout.strip()
                    deg = {'3': '180', '6': '90', '8': '270'}.get(o)
                    if deg and os.path.exists(dst):
                        subprocess.run(['sips', '-r', deg, dst], capture_output=True, timeout=60)
                    break
        else:
            big = item.get('bytes', 0) > 200e6   # layered PSDs and 16-bit TIFFs take longer to flatten
            subprocess.run(['sips', '-Z', '1200', '-s', 'format', 'jpeg', item['path'], '--out', dst], capture_output=True, timeout=600 if big else 60)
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

def scan_trip_sources(trip, spec):
    """Files of one TRIP_SOURCES trip, read in place, in source-priority order."""
    import glob
    files = []
    def add(label, p, root, src):
        ext = os.path.splitext(p)[1].lower()
        if ext not in IMG_EXT and ext not in RAW_EXT and ext not in WORK_EXT:
            return
        seq = None
        for d in src.get('sequence_dirs', []):
            if os.sep + d + os.sep in p:
                seq = f'{trip}-folder-{slug(d)}'
        files.append({'source': label, 'root': root, 'path': p, 'rel': os.path.relpath(p, root), 'name': os.path.basename(p),
                      'ext': ext, 'trip_folder': trip, 'trip': trip, 'bytes': os.path.getsize(p), 'folder_sequence': seq,
                      'from_manifest': bool(src.get('manifest'))})
    for src in spec['sources']:
        roots = [src['path']] if src.get('path') else []
        for g in src.get('globs', []):
            roots += sorted(glob.glob(g))
        for root in roots:
            if not os.path.isdir(root):
                print(f'skip (missing): {root}', file=sys.stderr); continue
            for dp, dns, fns in os.walk(root):
                dns.sort()
                for fn in sorted(fns):
                    if not fn.startswith('.'):
                        add(src['label'], os.path.join(dp, fn), root, src)
        for p in src.get('files', []):
            if os.path.isfile(p):
                add(src['label'], p, os.path.dirname(p), src)
            else:
                print(f'skip (missing): {p}', file=sys.stderr)
    return files

def region_from_gps(lat, lon):
    if lat is None or lon is None: return None
    if -38.0 < lat < -37.6 and 144.8 < lon < 145.1: return 'Melbourne'
    if -38.8 < lat < -38.5 and 142.9 < lon < 143.3: return 'Great Ocean Road (Port Campbell coast)'
    if -33.80 < lat < -33.60 and 150.2 < lon < 150.5: return 'Blue Mountains (Wentworth Falls)'
    if -33.93 < lat < -33.80 and 151.1 < lon < 151.3: return 'Sydney'
    if -33.97 < lat <= -33.93 and 151.1 < lon < 151.25: return 'Sydney Airport (Mascot)'
    return None

def build_trip(trip, spec, out, workers):
    """Index one TRIP_SOURCES trip: exact duplicates by content hash become one card (also_at lists the other
    copies); near-duplicates (same class, same capture time and camera, dhash within 6) collapse to the largest
    as '+N similar'; whole-folder bracket stacks and five-second bursts become one card each."""
    from datetime import timedelta
    raw_files = scan_trip_sources(trip, spec)
    for f in raw_files:
        f['id'] = sha12(f['path'])
    # exact duplicates: first source wins
    by_id, collapses = {}, []
    for f in raw_files:
        if f['id'] in by_id:
            keep = by_id[f['id']]; keep.setdefault('also_at', []).append(f['path'])
            collapses.append(('exact', keep['path'], f['path']))
        else:
            by_id[f['id']] = f
    files = list(by_id.values())
    # metadata
    tags = ['-Make', '-Model', '-LensModel', '-Software', '-DateTimeOriginal', '-SubSecTimeOriginal', '-OffsetTimeOriginal',
            '-ImageWidth', '-ImageHeight', '-GPSLatitude', '-GPSLongitude', '-ExposureTime', '-FNumber', '-ISO', '-FocalLength',
            '-RawFileName', '-Copyright', '-ImageDescription']
    ex = {}
    paths = [f['path'] for f in files]
    for i in range(0, len(paths), 300):
        r = subprocess.run(['exiftool', '-json', '-n', '-q', *tags, *paths[i:i + 300]], capture_output=True, text=True, timeout=900)
        for row in json.loads(r.stdout or '[]'):
            ex[row.get('SourceFile')] = row
    manifests = {}
    for src in spec['sources']:
        if src.get('manifest') and os.path.exists(os.path.join(src['path'], 'manifest.json')):
            manifests[src['path']] = json.load(open(os.path.join(src['path'], 'manifest.json')))
    third = set()
    for d in spec.get('third_party_dirs', []):
        for dp, _, fns in os.walk(d):
            third.update(os.path.splitext(fn)[0].lower() for fn in fns if fn.lower().endswith(('.jpg', '.jpeg', '.png')))
    old_names = {}   # bytes-identical old-project file -> (group id, group title, photo id)
    for src in spec['sources']:
        if src.get('groups') and os.path.exists(src['groups']):
            for g in json.load(open(src['groups']))['groups']:
                for pid in g['photos']:
                    old_names[os.path.join(src['path'], pid + '.jpg')] = (g['id'], g['title'], pid)
    off = timedelta(hours=spec.get('camera_clock_offset_h', 0))
    for f in files:
        r = ex.get(f['path'], {})
        m = manifests.get(f['root'], {}).get(f['name']) if f['from_manifest'] else None
        lat, lon = (r.get('GPSLatitude'), r.get('GPSLongitude'))
        f.update({'make': r.get('Make'), 'model': r.get('Model'), 'lens': r.get('LensModel'), 'software': r.get('Software'),
                  'dt': r.get('DateTimeOriginal'), 'w': r.get('ImageWidth'), 'h': r.get('ImageHeight'),
                  'gps': [lat, lon] if lat is not None else None,
                  'exposure': {'t': r.get('ExposureTime'), 'f': r.get('FNumber'), 'iso': r.get('ISO'), 'mm': r.get('FocalLength')},
                  'raw_name': r.get('RawFileName')})
        if isinstance(f['dt'], str) and r.get('SubSecTimeOriginal') is not None:
            f['subsec'] = str(r.get('SubSecTimeOriginal'))
        hints = []
        if m:
            f.update({'make': m['make'], 'model': m['model'], 'dt': m['dt'], 'w': m['w'], 'h': m['h'], 'gps': m['gps'],
                      'exposure': m['exposure'], 'photos_uuid': m['photos_uuid'], 'derivative': m.get('derivative', False), 'name': m['original_filename'] + ' (' + f['name'].split('__')[1].split('.')[0] + ')'})
            hints.append(m['hint'])
        # class
        rn = (f.get('raw_name') or '')
        if not f.get('make') and (os.path.splitext(rn)[0].lower() in third or r.get('Copyright')):
            f['class'] = 'other'
            hints.append(f"NOT JACK'S PHOTOGRAPH: no camera data; Lightroom source '{rn}'" + (f", copyright '{r.get('Copyright')}'" if r.get('Copyright') else '')
                         + '; the same picture is in the reverse-image-search set in ~/Desktop/aussie (found online)')
        elif m and m.get('class'):
            f['class'] = m['class']
        elif f['ext'] in RAW_EXT:
            f['class'] = 'process'
        elif f['ext'] in WORK_EXT or f['ext'] in ('.tif', '.tiff', '.png') or f['source'] == 'codex':
            f['class'] = 'process'   # Photoshop/Topaz/Luminar intermediates and renders, not exports
        else:
            f['class'] = classify(f)
        if rn and rn != f['name'] and f['class'] != 'other':
            hints.append(f'from RAW {rn}' if re.match(r'(?i)dsc_\d+(-\d+)?\.nef$', rn) else f'exported from {rn}')
        desc = str(r.get('ImageDescription') or '')
        if 'shape' in desc and not f.get('make'):
            hints.append(f'computed stack ({rn or "median"}, {desc}): an average/median of RAW frames, no camera data')
        # place and local time
        place = None
        old = [old_names[p] for p in [f['path']] + f.get('also_at', []) if p in old_names]
        if f.get('gps'):
            place = region_from_gps(*f['gps'])
            if place: place += ' (GPS)'
        dt = parse_dt(str(f.get('dt') or '')[:19] or None)
        on_camera_clock = str(f.get('make') or '').upper().startswith('NIKON') or str(r.get('OffsetTimeOriginal') or '') == '+01:00' \
            or str(f.get('dt') or '').endswith('+01:00')
        if on_camera_clock and dt and not m:
            loc = dt + off
            f['local_dt'] = loc.strftime('%Y-%m-%d %H:%M')
            hints.append(f"local {loc.strftime('%a %d %b %H:%M')} {spec.get('local_tz', '')} (camera clock +{spec.get('camera_clock_offset_h')} h)")
            if not place:
                for day, a, b, name in spec.get('places', []):
                    if loc.strftime('%Y-%m-%d') == day and a <= loc.strftime('%H:%M') <= b:
                        place = name + ' (by capture date)'
        if not place and 'library' in f['name'].lower():
            place = 'Melbourne: State Library Victoria (by file name)'
        if old:
            g, title, pid = old[0]
            hints.append(f"old Lost & Found demo: '{pid}' in group '{title}'" + (' (its place was a guess)' if f['class'] == 'other' or g == 'unplaced' else ''))
        if place: f['place'] = place
        if f.get('also_at'):
            hints.append('identical copy also at: ' + '; '.join(p.replace(H, '~') for p in f['also_at']))
        f['hint'] = ' · '.join(([f'place: {place}'] if place else []) + hints)
    with ThreadPoolExecutor(workers) as pool:
        thumbs = list(pool.map(lambda it: thumb(it, os.path.join(out, 'thumbs')), files))
    for f, t in zip(files, thumbs):
        f['thumb'] = os.path.relpath(t, out) if t else None
        f['hash'] = dhash(t) if t else None
    # sequences: whole-folder stacks, then five-second Nikon bursts of five or more (the archive rule)
    for f in files:
        if f.get('folder_sequence'):
            f['sequence'] = f['folder_sequence']
    for sid in {f['sequence'] for f in files if f.get('sequence')}:
        run = sorted([f for f in files if f.get('sequence') == sid], key=lambda i: (i.get('dt') or '', i['name']))
        for i in run: i['sequence'] = f"{trip}-seq-{run[0]['id']}"; i['sequence_len'] = len(run)
    nik = [i for i in files if not i.get('sequence') and str(i.get('make') or '').upper().startswith('NIKON') and parse_dt(i.get('dt'))
           and i['ext'] in RAW_EXT]
    nik.sort(key=lambda i: (parse_dt(i['dt']), i['name']))
    run = []
    def flush(run):
        if len(run) >= 5:
            sid = f"{trip}-seq-{run[0]['id']}"
            for i in run:
                i['sequence'] = sid; i['sequence_len'] = len(run)
    for i in nik:
        if run and (parse_dt(i['dt']) - parse_dt(run[-1]['dt'])).total_seconds() <= 5: run.append(i)
        else: flush(run); run = [i]
    flush(run)
    seqs = {}
    for f in files:
        if f.get('sequence'): seqs.setdefault(f['sequence'], []).append(f)
    for sid, run in seqs.items():
        run.sort(key=lambda i: (i.get('dt') or '', i['name']))
        def fx(t): return '' if not t else (f'{t:g}s' if t >= 1 else f'1/{round(1 / t)}')
        exps = sorted({fx((i.get('exposure') or {}).get('t')) for i in run} - {''})
        a_, b_ = run[0].get('local_dt', run[0].get('dt') or ''), run[-1].get('local_dt', run[-1].get('dt') or '')
        span = (parse_dt(str(run[-1].get('dt'))[:19]) - parse_dt(str(run[0].get('dt'))[:19])).total_seconds() if run[0].get('dt') and run[-1].get('dt') else 0
        summary = f"{len(run)} frames {run[0]['name']} to {run[-1]['name']}, {a_[-5:]} to {b_[-5:]} local ({span:.0f} s), exposure {', '.join(exps)}"
        for i in run:
            i['hint'] = summary + ' · ' + i['hint']
    # near-duplicates: same class, same capture time (to the second) and camera, dhash <= 6 -> largest represents
    # (process files stay separate: each intermediate is a distinct stage of an edit)
    cand = [i for i in files if i.get('hash') is not None and not i.get('sequence') and i.get('dt') and i.get('model') and i['class'] != 'process']
    groups = []
    for i in cand:
        for g in groups:
            r0 = g[0]
            if r0['class'] == i['class'] and r0['dt'] == i['dt'] and r0['model'] == i['model'] and ham(r0['hash'], i['hash']) <= 6:
                g.append(i); break
        else:
            groups.append([i])
    for g in groups:
        if len(g) > 1:
            g.sort(key=lambda i: (bool(i.get('derivative')), -((i.get('w') or 0) * (i.get('h') or 0)), -(i.get('bytes') or 0)))   # real files over Photos previews, then most pixels, then bytes
            for k, i in enumerate(g):
                i['dup_group'] = g[0]['id']; i['dup_rank'] = k; i['dup_count'] = len(g)
            for i in g[1:]:
                collapses.append(('similar', g[0]['path'], i['path']))
    return files, collapses

def write_collapses(trip, collapses, out):
    with open(os.path.join(out, f'{trip}-collapses.tsv'), 'w') as fh:
        fh.write('kind\tkept\tcollapsed\n')
        for k, a_, b in collapses: fh.write(f'{k}\t{a_}\t{b}\n')

def splice_trip(trip, out, workers, t0):
    """Replace one trip's files in the existing index, leaving every other entry exactly as it was."""
    ip = os.path.join(out, 'index.json')
    index = json.load(open(ip))
    keep = [f for f in index['files'] if f.get('trip') != trip]
    tfiles, collapses = build_trip(trip, TRIP_SOURCES[trip], out, workers)
    clash = {f['id'] for f in keep} & {f['id'] for f in tfiles}
    if clash:
        print(f'note: {len(clash)} {trip} files are byte-identical to files already indexed under another trip: {sorted(clash)}', file=sys.stderr)
    index['files'] = keep + tfiles
    index['trips'] = sorted(set(index['trips']) | {trip})
    index['roots'] = [r for r in index['roots'] if not str(r[0]).startswith(trip + ':')] + \
        [(f'{trip}:{s["label"]}', s.get('path') or ', '.join(s.get('files', []) or s.get('globs', []))) for s in TRIP_SOURCES[trip]['sources']]
    index['generated_at'] = datetime.now().isoformat(timespec='seconds')
    tmp = ip + '.tmp'
    json.dump(index, open(tmp, 'w'), indent=0, default=str)
    os.replace(tmp, ip)
    write_collapses(trip, collapses, out)
    from collections import Counter
    c = Counter(f['class'] for f in tfiles)
    print(f"{trip}: {len(tfiles)} files ({', '.join(f'{k}:{v}' for k, v in c.most_common())}); {len(collapses)} collapses -> {out}/{trip}-collapses.tsv")
    print(f'done in {time.time()-t0:.0f}s -> {ip}')

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--archive', default=os.path.expanduser('~/Pictures/Photography Travel Archive/By Location'))
    ap.add_argument('--exports', nargs='*', default=[os.path.expanduser('~/Pictures/Lightroom Exports')])
    ap.add_argument('--out', default=os.path.join(HERE, 'cache'))
    ap.add_argument('--workers', type=int, default=6)
    ap.add_argument('--only', choices=sorted(TRIP_SOURCES), help='rebuild just this trip and splice it into the existing index (other trips untouched)')
    a = ap.parse_args()
    t0 = time.time()
    os.makedirs(os.path.join(a.out, 'thumbs'), exist_ok=True)
    if a.only:
        return splice_trip(a.only, a.out, a.workers, t0)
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
    for trip, spec in TRIP_SOURCES.items():
        tfiles, collapses = build_trip(trip, spec, a.out, a.workers)
        files += tfiles; by_trip[trip] = tfiles
        roots += [(f'{trip}:{s["label"]}', s.get('path') or ', '.join(s.get('files', []) or s.get('globs', []))) for s in spec['sources']]
        write_collapses(trip, collapses, a.out)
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
