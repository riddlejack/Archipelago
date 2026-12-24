#!/usr/bin/env python3
"""Read one album from the Lightroom app's local library, read-only, for the sort page.

The Lightroom (cloud) app keeps its catalog as two SQLite files inside the library; this copies them to
tools/triage/cache/lightroom-album/catalog/ and reads the copies, so the app's own files are never opened for
writing. For every photograph in the named album at or above a star rating it finds something to look at:

  the look     for a RAW, Lightroom's own rendered preview of the photograph as it stands now (edits and crop
               applied), when one is stored on this Mac and can be matched to the frame with confidence; else
  the source   the original if it is on this Mac (the TIF or JPEG itself; a RAW's embedded JPEG), else the 2560 px
               smart preview the app keeps for photographs whose originals live in the cloud. A RAW shown this way
               is unedited and is marked so.

Lightroom names its preview files by a hash this script cannot derive, so previews are matched to frames by
picture: the preview must have the crop's shape and its edges must line up with the frame's (normalised
correlation of gradient images; a crop is searched for inside the frame). Bursts of near-identical frames score
well below the same frame, and anything under the bar falls back to the source.

Usage: lightroom_album.py --album "moosehead 2025" --min-rating 5 --name wyoming [--sheet]
Writes cache/lightroom-album/<name>.json and cache/lightroom-album/<name>/<asset id>.jpg (2000 px at most).
"""
import argparse, glob, json, os, shutil, sqlite3, struct, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'cache', 'lightroom-album')
LIBRARY = os.path.expanduser('~/Pictures/Lightroom Library.lrlibrary')
RAW_EXT = {'.nef', '.dng'}
ACCEPT = 0.78          # a preview's edges must correlate at least this well with the frame's
MARGIN = 0.08          # and within this of the best preview found for the frame
SIZES = ['baa', 'axa', 'ama', 'afa', 'aaa']   # preview file suffixes, largest first (2048, 1280, 640, 320 px)


# --- MessagePack, the little of it the catalog uses ---------------------------------------------------------------
def _unpack(b, i):
    t = b[i]
    if t <= 0x7f: return t, i + 1
    if t >= 0xe0: return t - 256, i + 1
    if 0x80 <= t <= 0x8f: return _map(b, i + 1, t & 0x0f)
    if 0x90 <= t <= 0x9f: return _arr(b, i + 1, t & 0x0f)
    if 0xa0 <= t <= 0xbf:
        n = t & 0x1f; return b[i + 1:i + 1 + n].decode('utf8', 'replace'), i + 1 + n
    if t == 0xc0: return None, i + 1
    if t == 0xc2: return False, i + 1
    if t == 0xc3: return True, i + 1
    if t in (0xc4, 0xc5, 0xc6):
        w = {0xc4: 1, 0xc5: 2, 0xc6: 4}[t]; n = int.from_bytes(b[i + 1:i + 1 + w], 'big'); return bytes(b[i + 1 + w:i + 1 + w + n]), i + 1 + w + n
    if t in (0xc7, 0xc8, 0xc9):
        w = {0xc7: 1, 0xc8: 2, 0xc9: 4}[t]; n = int.from_bytes(b[i + 1:i + 1 + w], 'big'); return None, i + 2 + w + n
    if t == 0xca: return struct.unpack('>f', b[i + 1:i + 5])[0], i + 5
    if t == 0xcb: return struct.unpack('>d', b[i + 1:i + 9])[0], i + 9
    if t in (0xcc, 0xcd, 0xce, 0xcf):
        w = {0xcc: 1, 0xcd: 2, 0xce: 4, 0xcf: 8}[t]; return int.from_bytes(b[i + 1:i + 1 + w], 'big'), i + 1 + w
    if t in (0xd0, 0xd1, 0xd2, 0xd3):
        w = {0xd0: 1, 0xd1: 2, 0xd2: 4, 0xd3: 8}[t]; return int.from_bytes(b[i + 1:i + 1 + w], 'big', signed=True), i + 1 + w
    if t in (0xd4, 0xd5, 0xd6, 0xd7, 0xd8):
        return None, i + 2 + {0xd4: 1, 0xd5: 2, 0xd6: 4, 0xd7: 8, 0xd8: 16}[t]
    if t in (0xd9, 0xda, 0xdb):
        w = {0xd9: 1, 0xda: 2, 0xdb: 4}[t]; n = int.from_bytes(b[i + 1:i + 1 + w], 'big'); return b[i + 1 + w:i + 1 + w + n].decode('utf8', 'replace'), i + 1 + w + n
    if t in (0xdc, 0xdd):
        w = 2 if t == 0xdc else 4; return _arr(b, i + 1 + w, int.from_bytes(b[i + 1:i + 1 + w], 'big'))
    if t in (0xde, 0xdf):
        w = 2 if t == 0xde else 4; return _map(b, i + 1 + w, int.from_bytes(b[i + 1:i + 1 + w], 'big'))
    raise ValueError(hex(t))


def _arr(b, i, n):
    out = []
    for _ in range(n):
        v, i = _unpack(b, i); out.append(v)
    return out, i


def _map(b, i, n):
    out = {}
    for _ in range(n):
        k, i = _unpack(b, i); v, i = _unpack(b, i)
        out[k if isinstance(k, (str, int)) else str(k)] = v
    return out, i


def loads(b):
    return _unpack(b, 0)[0]


# --- the catalog ---------------------------------------------------------------------------------------------------
def snapshot():
    """Copy the catalog and its index (with their write-ahead logs) and return the two copies' paths."""
    libs = [d for d in glob.glob(os.path.join(LIBRARY, '*')) if os.path.exists(os.path.join(d, 'Managed Catalog.mcat'))]
    if not libs:
        sys.exit(f'no Lightroom catalog under {LIBRARY}')
    lib = libs[0]
    dst = os.path.join(OUT, 'catalog'); os.makedirs(dst, exist_ok=True)
    for base in ('Managed Catalog.mcat', 'Managed Catalog.wfindex'):
        for ext in ('', '-wal', '-shm'):
            src = os.path.join(lib, base + ext)
            if os.path.exists(src):
                shutil.copy2(src, os.path.join(dst, base + ext))
    return lib, os.path.join(dst, 'Managed Catalog.mcat'), os.path.join(dst, 'Managed Catalog.wfindex')


def album_assets(mcat, wfindex, album, min_rating):
    db = sqlite3.connect(mcat); db.text_factory = bytes
    wf = sqlite3.connect(wfindex)

    def content(seq):
        r = db.execute('select cast(content as blob) from revs where sequence=?', (seq,)).fetchone()
        return loads(r[0]) if r and r[0] else {}

    albums = {}
    for fid, seq in db.execute("select fullDocId, winningRevSequence from docs where type='album' and deleted=0"):
        albums[(content(seq).get('name') or '').strip().lower()] = fid.decode()
    aid = albums.get(album.strip().lower())
    if not aid:
        sys.exit(f'no album named {album!r}; albums: {sorted(albums)}')
    ids = []
    for (seq,) in db.execute("select winningRevSequence from docs where type='album_asset' and deleted=0"):
        c = content(seq)
        if (c.get('album') or {}).get('id') == aid:
            ids.append(c['asset']['id'])
    out, total = [], 0
    for a in ids:
        r = db.execute("select winningRevSequence, subtype, localDocId from docs where fullDocId=? and deleted=0", (a,)).fetchone()
        if not r or (r[1] or b'').decode() != 'image':
            continue
        total += 1
        c = content(r[0])
        rating = max([(v or {}).get('rating') or 0 for v in (c.get('ratings') or {}).values()] or [0])
        if rating < min_rating:
            continue
        imp, dev = c.get('importSource') or {}, c.get('develop') or {}
        paths = wf.execute("select originalRelativePath, proxyRelativePath from assetPathsAndInfo where localId=?", (r[2],)).fetchall()
        orig = next(('/' + p[0] for p in paths if p[0] and os.path.exists('/' + p[0])), None)
        proxy = next(('/' + p[1] for p in paths if p[1] and os.path.exists('/' + p[1])), None)
        cap = c.get('captureDate') or ''
        out.append({
            'asset': a, 'name': imp.get('fileName') or a, 'bytes': imp.get('fileSize'), 'sha256': imp.get('sha256'),
            'capture': cap, 'dt': cap[:19].replace('-', ':').replace('T', ' '), 'rating': rating,
            'w': imp.get('originalWidth'), 'h': imp.get('originalHeight'),
            'cw': dev.get('croppedWidth') or imp.get('originalWidth'), 'ch': dev.get('croppedHeight') or imp.get('originalHeight'),
            'edited': not dev.get('fromDefaults', False), 'original': orig, 'proxy': proxy,
            'exposure': _exposure((c.get('xmp') or {})),
        })
    return out, total


def _exposure(xmp):
    e = xmp.get('exif') or {}

    def frac(v):
        return v[0] / v[1] if isinstance(v, list) and len(v) == 2 and v[1] else None
    return {'t': frac(e.get('ExposureTime')), 'f': frac(e.get('FNumber')), 'iso': e.get('ISOSpeedRatings'), 'mm': frac(e.get('FocalLength'))}


# --- pictures ------------------------------------------------------------------------------------------------------
def render_source(item, dst):
    """The frame as stored: a RAW's embedded JPEG, or the file itself, at 2000 px at most."""
    src = item['original'] or item['proxy']
    if not src:
        return False
    try:
        if os.path.splitext(item['name'])[1].lower() in RAW_EXT and item['original']:
            for tag in ('-JpgFromRaw', '-PreviewImage'):
                r = subprocess.run(['exiftool', '-b', tag, src], capture_output=True, timeout=120)
                if r.stdout and len(r.stdout) > 2000:
                    tmp = dst + '.full.jpg'; open(tmp, 'wb').write(r.stdout)
                    subprocess.run(['sips', '-Z', '2000', '-s', 'formatOptions', '82', tmp, '--out', dst], capture_output=True, timeout=120)
                    os.remove(tmp)
                    o = subprocess.run(['exiftool', '-s3', '-n', '-Orientation', src], capture_output=True, text=True, timeout=60).stdout.strip()
                    deg = {'3': '180', '6': '90', '8': '270'}.get(o)   # embedded previews carry no orientation
                    if deg and os.path.exists(dst):
                        subprocess.run(['sips', '-r', deg, dst], capture_output=True, timeout=60)
                    break
        if not os.path.exists(dst):
            subprocess.run(['sips', '-Z', '2000', '-s', 'format', 'jpeg', '-s', 'formatOptions', '82', src, '--out', dst], capture_output=True, timeout=600)
    except Exception as e:
        print(f'source failed {item["name"]}: {e}', file=sys.stderr)
    return os.path.exists(dst)


def grad(im, w):
    import numpy as np
    from PIL import Image
    h = max(8, round(w * im.size[1] / im.size[0]))
    a = np.asarray(im.convert('L').resize((w, h), Image.BILINEAR), dtype=np.float32)
    gx, gy = np.zeros_like(a), np.zeros_like(a)
    gx[:, 1:-1] = a[:, 2:] - a[:, :-2]; gy[1:-1, :] = a[2:, :] - a[:-2, :]
    return np.hypot(gx, gy)


def ncc_max(ref, tpl):
    """The best normalised correlation of `tpl` placed anywhere inside `ref`."""
    import numpy as np
    H, W = ref.shape; h, w = tpl.shape
    if h > H or w > W:
        return -1.0
    t = tpl - tpl.mean(); tn = np.sqrt((t * t).sum()) + 1e-6
    cc = np.fft.irfft2(np.fft.rfft2(ref) * np.fft.rfft2(t[::-1, ::-1], s=ref.shape), s=ref.shape)[h - 1:, w - 1:]
    ii = np.pad(ref, ((1, 0), (1, 0))).cumsum(0).cumsum(1); ii2 = np.pad(ref * ref, ((1, 0), (1, 0))).cumsum(0).cumsum(1)

    def box(I):
        return I[h:, w:] - I[:-h, w:] - I[h:, :-w] + I[:-h, :-w]
    var = np.maximum(box(ii2) - box(ii) ** 2 / (h * w), 1e-6)
    return float((cc[:var.shape[0], :var.shape[1]] / (np.sqrt(var) * tn)).max())


def load_previews(lib):
    from PIL import Image
    stems = {}
    for d in os.listdir(os.path.join(lib, 'previews')):
        for f in os.listdir(os.path.join(lib, 'previews', d)):
            stems.setdefault(f[:-3], {})[f[-3:]] = os.path.join(lib, 'previews', d, f)

    def one(kv):
        s, v = kv
        p = next((v[k] for k in ('ama', 'afa', 'axa', 'baa', 'aaa') if k in v), None)
        try:
            with Image.open(p) as im:
                im.load()
                return {'stem': s, 'ar': im.size[0] / im.size[1], 'im': im.convert('L').resize((160, max(8, round(160 * im.size[1] / im.size[0])))),
                        'mtime': max(os.path.getmtime(x) for x in v.values()), 'files': v}
        except Exception:
            return None
    with ThreadPoolExecutor(8) as ex:
        return [p for p in ex.map(one, stems.items()) if p]


def match_preview(item, source_jpg, previews):
    """The newest stored preview that is this frame as it stands (the crop's shape, edges lined up); None if unsure."""
    import numpy as np
    from PIL import Image
    W = 128
    ref = Image.open(source_jpg)
    ow, oh = item['w'] or ref.size[0], item['h'] or ref.size[1]
    rots = [0] if (ow >= oh) == (ref.size[0] >= ref.size[1]) else [90, 270]   # the source should be upright already; if not, try both turns
    fx, fy, car = item['cw'] / ow, item['ch'] / oh, item['cw'] / item['ch']
    cropped = abs(fx - 1) > 0.01 or abs(fy - 1) > 0.01
    found = []
    for rot in rots:
        G = grad(ref.rotate(rot, expand=True) if rot else ref, W)
        tw = max(8, round(W * fx))
        for p in previews:
            if abs(p['ar'] / car - 1) > 0.02:
                continue
            T = grad(p['im'], tw)
            if cropped:
                sc = ncc_max(G, T)
            else:
                h = min(G.shape[0], T.shape[0]); a = G[:h] - G[:h].mean(); b = T[:h, :G.shape[1]] - T[:h, :G.shape[1]].mean()
                sc = float((a * b).sum() / (np.sqrt((a * a).sum() * (b * b).sum()) + 1e-6))
            if sc >= ACCEPT:
                found.append((sc, p, rot))
    if not found:
        return None, 0
    best = max(f[0] for f in found)
    big = [f for f in found if f[0] >= best - MARGIN and any(k in f[1]['files'] for k in ('baa', 'axa', 'ama'))]
    if not big:
        return None, max(found, key=lambda f: f[0])[2]
    sc, p, rot = max(big, key=lambda f: f[1]['mtime'])     # several states of one RAW: the newest is how it stands
    return next(p['files'][k] for k in SIZES if k in p['files']), rot


def build(album, min_rating, name, sheet=False):
    lib, mcat, wfindex = snapshot()
    items, total = album_assets(mcat, wfindex, album, min_rating)
    folder = os.path.join(OUT, name); os.makedirs(folder, exist_ok=True)
    src_dir = os.path.join(folder, 'source'); os.makedirs(src_dir, exist_ok=True)

    def source(it):
        return render_source(it, os.path.join(src_dir, it['asset'] + '.jpg'))
    with ThreadPoolExecutor(6) as ex:
        has_source = list(ex.map(source, items))
    previews = load_previews(lib)
    from PIL import Image
    for it, ok in zip(items, has_source):
        it['look'] = 'none'
        if not ok:
            continue
        src = os.path.join(src_dir, it['asset'] + '.jpg'); dst = os.path.join(folder, it['asset'] + '.jpg')
        raw = os.path.splitext(it['name'])[1].lower() in RAW_EXT
        # A TIF or JPEG is a finished file, often made from a RAW that is also in the album, and the RAW's newest
        # preview can pass for it (the pixel-stretch TIF matched the frame it was made from). Show the file itself.
        prev, rot = match_preview(it, src, previews) if raw else (None, 0)
        if prev:
            with Image.open(prev) as im:
                im.convert('RGB').save(dst, quality=88)
            it['look'] = 'lightroom-preview'; it['preview_px'] = max(Image.open(dst).size)
        else:
            with Image.open(src) as im:
                (im.rotate(rot, expand=True) if rot else im).convert('RGB').save(dst, quality=88)
            # a RAW's own picture is the camera's, without Jack's edit; a TIF or JPEG is the finished file itself
            it['look'] = 'unedited' if raw and it['edited'] else 'as-shot' if raw else 'file'
    json.dump({'album': album, 'min_rating': min_rating, 'in_album': total, 'generated_at': time.strftime('%Y-%m-%dT%H:%M:%S'), 'items': items},
              open(os.path.join(OUT, name + '.json'), 'w'), indent=1)
    looks = {}
    for it in items:
        looks[it['look']] = looks.get(it['look'], 0) + 1
    print(f'{album!r}: {total} photographs, {len(items)} at {min_rating} stars or more; shown as {looks}')
    if sheet:
        contact_sheet(items, folder, src_dir, os.path.join(OUT, name + '-check.jpg'))
    return items


def contact_sheet(items, folder, src_dir, dst):
    """Each frame's source beside the picture chosen for it, to check the matching by eye."""
    from PIL import Image, ImageDraw
    cw, chh, cols = 300, 215, 4
    rows = (len(items) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * cw * 2, rows * chh), (20, 20, 20)); d = ImageDraw.Draw(sheet)
    for i, it in enumerate(items):
        x, y = (i % cols) * cw * 2, (i // cols) * chh
        for j, p in enumerate((os.path.join(src_dir, it['asset'] + '.jpg'), os.path.join(folder, it['asset'] + '.jpg'))):
            if os.path.exists(p):
                im = Image.open(p); im.thumbnail((cw - 6, chh - 22)); sheet.paste(im, (x + j * cw + 3, y + 18))
        d.text((x + 4, y + 3), f"{i} {it['name'][:30]} · {it['look']}", fill=(255, 255, 255))
    sheet.save(dst, quality=80)
    print('check sheet:', dst)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--album', required=True); ap.add_argument('--min-rating', type=int, default=5)
    ap.add_argument('--name', required=True); ap.add_argument('--sheet', action='store_true')
    a = ap.parse_args()
    build(a.album, a.min_rating, a.name, a.sheet)
