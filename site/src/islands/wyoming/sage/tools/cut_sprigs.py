"""Cut sprig-sized pieces from the crowns in the sage atlas, for the "cards" construction.

  python3 cut_sprigs.py <sage-atlas.webp> <sage-atlas.json> <out.webp> <out.json>

Each piece is a 192 px window hung from a crown's top edge (so its upper outline is the photograph's own sprig tips
against the sky cut-out), or taken from the crown's body. Its alpha is the crown's alpha, faded at the sides and the
foot along the sprigs themselves (bright sprigs reach further than the dark between them), with the dark interior
keyed out so the wood and the cards behind show through. Colour is bled into the transparent margin so no dark or
pale fringe appears when the texture is filtered. Output: an 8 x 8 sheet of 192 px cells (1536 px), and a JSON list
of cells with the metres each covers (from the atlas's own size estimates).
"""
import json, sys
import numpy as np
from PIL import Image, ImageFilter

CELL, GRID = 192, 8
src, meta, out_img, out_json = sys.argv[1:5]
atlas = np.asarray(Image.open(src).convert('RGBA')).astype(np.float32) / 255
sprites = json.load(open(meta))['sprites']
rng = np.random.default_rng(8)

def blur(a, r):
    return np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255

def piece(sp, fx, body):
    x, y, w, h = sp['rect']
    crown = atlas[y:y + h, x:x + w]
    x0 = int(np.clip(fx * w - CELL / 2, 0, w - CELL))
    col = crown[:, x0:x0 + CELL, 3]
    cover = (col > 0.5).mean(1)
    rows = np.nonzero(cover > 0.08)[0]
    if len(rows) == 0:
        return None
    top = max(0, rows[0] - 6) if not body else min(h - CELL, rows[0] + int(CELL * 0.5))
    if top + CELL > h:
        top = max(0, h - CELL)
    win = crown[top:top + CELL, x0:x0 + CELL]
    if win.shape[0] < CELL or win.shape[1] < CELL:
        return None
    rgb, a = win[..., :3].copy(), win[..., 3].copy()
    lum = rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    local = blur(lum, 10)
    detail = np.clip((lum - local) * 4 + 0.5, 0, 1)  # bright sprigs against their surroundings
    yy, xx = np.mgrid[0:CELL, 0:CELL].astype(np.float32) / (CELL - 1)
    side = np.clip(1 - np.abs(xx - 0.5) * 2, 0, 1)
    foot = np.clip((1 - yy) / 0.45, 0, 1)
    head = np.clip(yy / 0.3, 0, 1) if body else 1.0
    fade = np.clip(np.minimum(np.minimum(side / 0.38, foot), head), 0, 1)
    keep = np.clip((fade + (detail - 0.5) * 0.9 - 0.3) / 0.25, 0, 1)
    dark = np.clip((lum - 0.2) / 0.1, 0, 1)  # the dark interior becomes a hole
    alpha = blur(a * keep * dark, 0.9)  # the blur drops single-pixel specks
    if (alpha > 0.5).mean() < 0.12:
        return None
    # bleed colour outwards from the kept pixels
    acc, wsum = rgb * alpha[..., None], alpha.copy()
    for r in (2, 5, 12, 30):
        acc = np.dstack([blur(acc[..., c], r) for c in range(3)]) + rgb * alpha[..., None] * 4
        wsum = blur(wsum, r) + alpha * 4
    bled = acc / np.maximum(wsum[..., None], 1e-4)
    mixk = np.clip(alpha * 3, 0, 1)[..., None]
    rgb = rgb * mixk + bled * (1 - mixk)
    ppm = w / (sp['widthFt'] * 0.3048)
    return np.dstack([rgb, alpha]), ppm

cells, sheet = [], np.zeros((CELL * GRID, CELL * GRID, 4), dtype=np.float32)
want = {'sage': 52, 'rabbitbrush': 12}
for kind in ('sage', 'rabbitbrush'):
    pool = [s for s in sprites if s['kind'] == kind and s['rect'][2] >= 290 and s['rect'][3] >= 200]
    got, guard = 0, 0
    while got < want[kind] and guard < 4000:
        guard += 1
        sp = pool[guard % len(pool)]
        res = piece(sp, rng.uniform(0.12, 0.88), body=rng.random() < 0.3)
        if res is None:
            continue
        img, ppm = res
        i = len(cells)
        cx, cy = (i % GRID) * CELL, (i // GRID) * CELL
        sheet[cy:cy + CELL, cx:cx + CELL] = img
        cells.append({'rect': [cx, cy, CELL, CELL], 'kind': kind, 'metres': round(CELL / ppm, 4), 'src': sp['id']})
        got += 1
Image.fromarray((np.clip(sheet, 0, 1) * 255).astype(np.uint8), 'RGBA').save(out_img, lossless=True)
json.dump({'size': [CELL * GRID, CELL * GRID], 'cells': cells}, open(out_json, 'w'), indent=1)
print(len(cells), 'cells;', 'metres per cell', min(c['metres'] for c in cells), 'to', max(c['metres'] for c in cells))
