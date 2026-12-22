"""Cut the crops Jack made on the arranging page (README.md): the files the rooms' rows show in a photograph's place.

    pipeline/.venv/bin/python tools/arrange/crops.py <crops.json> [--prune]

For each photograph in crops.json: site/public/photos/<id>/crop-<key>/<width>.avif and .webp, made as the pipeline makes
the photograph's own (pipeline/renditions.py: its sRGB load, widths and encoders), from his file where it is on this
disk and otherwise from the photograph's largest rendition; and crop.json (the crop's size and widths, the photograph's
sha256 it was made from, and the files' own). A crop already cut from the same file is left alone. --prune removes the
crops no longer listed. The geometry is arrange.ts's Crop.
"""
import concurrent.futures, json, math, os, shutil, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from PIL import Image  # noqa: E402
from pipeline import paths, renditions as R  # noqa: E402

Image.MAX_IMAGE_PIXELS = None
OUT = ROOT / 'site/public/photos'
WIDTHS = [480, 960, 1440, 2200, 3200]


def cut(im, c):
    """The crop of `im`, at im's own pixels."""
    W, H = im.size
    ow, oh = c['w'] * W, c['w'] * W / c['ar']
    t, a, flip = c.get('t', 0) % 4, c.get('a', 0), c.get('flip', False)
    w, h = max(1, round(ow)), max(1, round(oh))
    if not a:  # no resampling: the frame's own pixels, mirrored and turned
        ew, eh = (ow, oh) if t % 2 == 0 else (oh, ow)
        x, y = c['cx'] * W - ew / 2, c['cy'] * H - eh / 2
        iw, ih = min(W, max(1, round(ew))), min(H, max(1, round(eh)))
        x, y = min(W - iw, max(0, round(x))), min(H - ih, max(0, round(y)))
        out = im.crop((x, y, x + iw, y + ih))
        if flip: out = out.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        return out.transpose({1: Image.Transpose.ROTATE_270, 2: Image.Transpose.ROTATE_180, 3: Image.Transpose.ROTATE_90}[t]) if t else out
    th = math.radians(90 * t + a)
    f = -1 if flip else 1
    # the frame's point (x, y) from its middle, turned back, then mirrored back: the photograph's point
    A, B, D, E = f * math.cos(th), f * math.sin(th), -math.sin(th), math.cos(th)
    return im.transform((w, h), Image.Transform.AFFINE,
                        (A, B, c['cx'] * W - A * w / 2 - B * h / 2, D, E, c['cy'] * H - D * w / 2 - E * h / 2), Image.Resampling.BICUBIC)


def made(d, sha):
    try:
        m = json.loads((d / 'crop.json').read_text())
        return m if m['of'] == sha and all((d / f).is_file() for f in m['sha256']) else None
    except (OSError, ValueError, KeyError):
        return None


def one(pid, c, p):
    d = OUT / pid / f"crop-{c['key']}"
    src = paths.source_path(paths.DEFAULT_ARCHIVE, p['file'])
    src = Path(src) if Path(src).is_file() else None
    if not src:
        best = max(p['renditions']['sizes'], key=lambda s: s['w'])
        src = ROOT / 'site/public' / best['webp'].lstrip('/')
    m = made(d, p['sha256'])
    if m and m['from'] == src.name: return f'{pid} {c["key"]} is cut'
    im = cut(R.load_srgb(src), c)
    d.mkdir(parents=True, exist_ok=True)
    ws = R.plan_widths(im.width, WIDTHS)
    for w in sorted(ws, reverse=True):
        r = im if w == im.width else im.resize((w, max(1, round(im.height * w / im.width))), Image.Resampling.LANCZOS)
        R._atomic_save(r, d / f'{w}.avif', 'AVIF', R.AVIF_OPTS)
        R._atomic_save(r, d / f'{w}.webp', 'WEBP', R.WEBP_OPTS)
    files = [f'{w}.{x}' for w in ws for x in ('avif', 'webp')]
    tmp = d / 'crop.json.tmp'
    tmp.write_text(json.dumps({'width': im.width, 'height': im.height, 'widths': ws, 'from': src.name, 'of': p['sha256'], 'sha256': {f: R.file_sha256(d / f) for f in files}}, indent=1))
    os.replace(tmp, d / 'crop.json')
    return f'{pid} {c["key"]} {im.width}x{im.height} from {src.name}'


def main(file, prune=False):
    crops = json.loads(Path(file).read_text()) if Path(file).is_file() else {}
    photos = {p['id']: p for p in json.loads((ROOT / 'content/photography/content.json').read_text())['photos']}
    with concurrent.futures.ProcessPoolExecutor(min(4, max(1, len(crops)))) as ex:
        for line in ex.map(one, crops, crops.values(), [photos[i] for i in crops]): print(line, flush=True)
    if prune:
        for d in sorted(OUT.glob('*/crop-*')):
            if d.is_dir() and not d.is_symlink() and crops.get(d.parent.name, {}).get('key') != d.name[5:]: shutil.rmtree(d); print(f'{d.parent.name} {d.name[5:]} removed')


if __name__ == '__main__':
    main(next(a for a in sys.argv[1:] if not a.startswith('--')), '--prune' in sys.argv)
