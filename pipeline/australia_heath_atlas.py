"""The Australia heath's leaves: the sprig and cluster cards' atlas (site/src/islands/australia/heath/atlas.ts).

    pipeline/.venv/bin/python -m pipeline.australia_heath_atlas [--out DIR] [--preview FILE]

Writes into site/public/_islands/australia/heath/ (gitignored there, reproducible by this script):
  leaves.webp  4 x 4 tiles of 512 px, two a kind (a sprig for the cards near the camera, a cluster for the middle
               distance), RGB each leaf's own lightness and tint as factors about grey (128 is the plant's colour as
               it is), un-premultiplied and bled outward from every leaf so filtering never pulls in black; A the
               coverage (for the cards seen small: its mipmaps keep the leaves' share at every distance).
  edges.png    the same tiles' signed distance to the nearest outline (0.5 on it, 4 texels a side over 0..1): the
               cards seen large cut their leaves on it, so an outline stays sharp at any magnification.

Drawn at twice the size and reduced. Nothing photographed: forms and sizes from the plants' descriptions (VicFlora;
the Royal Botanic Gardens Victoria): Olearia axillaris linear leaves 1 to 2.5 cm, grey-green with white-felted
undersides, crowded; Rhagodia candolleana ovate to hastate mealy leaves 1 to 3 cm; Alyxia buxifolia thick oval
leaves 1 to 2 cm in whorls of three; Leucopogon parviflorus crowded narrow leaves 1 to 2 cm; Leucophyta brownii
a tangle of silver-woolly stems with tiny pressed leaves; Carpobrotus rossii fleshy three-sided leaves 3 to 6 cm;
the slump's broad dark leaves; dead grey-brown twigs. A sprig tile is 0.2 m of world, a cluster tile 0.4 m, so a
leaf is its own size on either card.
"""
from __future__ import annotations

import argparse
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'site/public/_islands/australia/heath'
TILE = 512
COLS = 4
SS = 2  # drawn at twice the size
HT = TILE * SS
SPREAD = 4.0  # texels of the output either side of an outline over the edge map's 0..1
SPRIG_M = 0.2
CLUSTER_M = 0.4

# kind ids (field.ts KIND) in the atlas's order (atlas.ts ORDER)
OLEARIA, RHAGODIA, ALYXIA, LEUCOPOGON, CUSHION, MAT, SLUMP, DEAD = range(8)

# leaf length and width in metres, angle from the stem, spacing along it (m), leaves a node, shape, share of pale
# undersides, share of dead leaves, branches on a sprig
SPECS = {
    OLEARIA: dict(len=0.019, wid=0.0034, angle=0.7, spacing=0.0045, whorl=1, shape='linear', pale=0.32, dead=0.04, branches=4),
    RHAGODIA: dict(len=0.02, wid=0.011, angle=0.95, spacing=0.008, whorl=1, shape='hastate', pale=0.15, dead=0.03, branches=4),
    ALYXIA: dict(len=0.014, wid=0.0075, angle=1.0, spacing=0.0075, whorl=3, shape='oval', pale=0.04, dead=0.03, branches=5),
    LEUCOPOGON: dict(len=0.014, wid=0.0032, angle=0.55, spacing=0.0032, whorl=1, shape='linear', pale=0.1, dead=0.05, branches=5),
    CUSHION: dict(len=0.0, wid=0.0, angle=0, spacing=0, whorl=0, shape='wire', pale=0, dead=0.0, branches=0),
    MAT: dict(len=0.04, wid=0.0075, angle=0.5, spacing=0.012, whorl=2, shape='finger', pale=0.0, dead=0.06, branches=2),
    SLUMP: dict(len=0.03, wid=0.012, angle=0.85, spacing=0.01, whorl=1, shape='oval', pale=0.08, dead=0.03, branches=4),
    DEAD: dict(len=0.0, wid=0.0, angle=0, spacing=0, whorl=0, shape='twig', pale=0, dead=0, branches=5),
}


def leaf_outline(shape: str, L: float, W: float, n: int = 14) -> list[tuple[float, float]]:
    """A leaf from its base at (0, 0) along +x, as a closed outline."""
    pts_top = []
    for k in range(n + 1):
        t = k / n
        if shape == 'linear':
            w = math.sin(math.pi * min(1.0, t * 1.05)) ** 0.55 * (1 - 0.35 * t)
        elif shape == 'oval':
            w = math.sin(math.pi * t) ** 0.8
        elif shape == 'hastate':
            w = math.sin(math.pi * t) ** 0.7 * (1 + 0.45 * math.exp(-((t - 0.18) / 0.12) ** 2))
        else:  # finger: nearly parallel-sided, round-ended
            w = min(1.0, t * 6) * (math.sqrt(max(0.0, 1 - ((t - 0.82) / 0.18) ** 2)) if t > 0.82 else 1.0)
        pts_top.append((t * L, w * W / 2))
    return pts_top + [(x, -y) for x, y in reversed(pts_top[1:-1])]


def place(pts, x, y, a):
    c, s = math.cos(a), math.sin(a)
    return [(x + px * c - py * s, y + px * s + py * c) for px, py in pts]


class Tile:
    def __init__(self, rnd: np.random.Generator):
        self.col = Image.new('RGB', (HT, HT), (128, 128, 128))
        self.mask = Image.new('L', (HT, HT), 0)
        self.dc = ImageDraw.Draw(self.col)
        self.dm = ImageDraw.Draw(self.mask)
        self.r = rnd

    @staticmethod
    def rgb(f, t=(1, 1, 1)):
        return tuple(int(max(0, min(255, round(128 * f * c)))) for c in t)

    def poly(self, pts, colour):
        self.dc.polygon(pts, fill=colour)
        self.dm.polygon(pts, fill=255)

    def line(self, pts, width, colour):
        w = max(1, int(round(width)))
        self.dc.line(pts, fill=colour, width=w, joint='curve')
        self.dm.line(pts, fill=255, width=w, joint='curve')
        if w >= 3:  # round ends
            for x, y in (pts[0], pts[-1]):
                self.dc.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=colour)
                self.dm.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=255)

    def leaf(self, x, y, a, L, W, shape, f, tint, rib):
        pts = place(leaf_outline(shape, L, W), x, y, a)
        self.poly(pts, self.rgb(f, tint))
        # the leaf's far half a little darker: a fold along the midrib, so a leaf has a light side and a shade side
        if W > 5:
            half = [p for p in leaf_outline(shape, L, W) if p[1] >= 0]
            self.poly(place(half, x, y, a), self.rgb(f * 0.84, tint))
            if rib:
                self.line(place([(L * 0.04, 0), (L * 0.8, 0)], x, y, a), max(1, W * 0.07), self.rgb(f * 1.08, tint))


def stem_path(r, x, y, a, length, bend):
    pts = []
    for k in range(13):
        t = k / 12
        aa = a + bend * t
        pts.append((x + math.cos(a) * length * t + math.cos(aa + 1.5708) * bend * length * 0.15 * t * t,
                    y + math.sin(a) * length * t + math.sin(aa + 1.5708) * bend * length * 0.15 * t * t, aa))
    return pts


def sprig(T: Tile, kind: int, x, y, a, length, ppm, depth=0):
    """A twig from (x, y) along a (image radians) for `length` px, its leaves, its side twigs."""
    s = SPECS[kind]
    r = T.r
    pts = stem_path(r, x, y, a, length, (r.random() - 0.5) * 0.6)
    stem_w = (0.0022 if depth == 0 else 0.0014) * ppm
    stem_col = T.rgb(0.62 + 0.15 * r.random(), (1.12, 0.96, 0.84)) if kind != OLEARIA else T.rgb(0.95, (1.04, 1.02, 0.98))
    T.line([(p[0], p[1]) for p in pts], stem_w, stem_col)
    if depth == 0:
        for b in range(s['branches']):
            t = 0.15 + 0.6 * r.random()
            p = pts[int(round(t * 12))]
            side = 1 if b % 2 == 0 else -1
            sprig(T, kind, p[0], p[1], p[2] + side * (0.45 + 0.45 * r.random()), length * (0.35 + 0.3 * r.random()) * (1 - 0.4 * t), ppm, 1)
    L = s['len'] * ppm
    W = s['wid'] * ppm
    sp = s['spacing'] * ppm
    for layer in (0, 1):
        side = 1 if r.random() < 0.5 else -1
        d = sp * (0.4 + 0.6 * layer)
        while d < length:
            t = d / length
            p = pts[min(12, int(round(t * 12)))]
            shrink = 1 - 0.4 * t * t
            for w in range(s['whorl']):
                if r.random() < 0.1:
                    continue
                sd = side if s['whorl'] == 1 else (1 if w == 0 else -1) if s['whorl'] == 2 else (1, -1, 0)[w]
                ang = p[2] + sd * s['angle'] * (0.75 + 0.5 * r.random()) + (r.random() - 0.5) * (0.9 if layer == 0 else 0.35)
                # back layer in the spray's own shade, front lighter toward the tip
                f = (0.45 + 0.22 * r.random()) if layer == 0 else (0.72 + 0.5 * r.random()) * (0.85 + 0.25 * t)
                tint = (1 + (r.random() - 0.5) * 0.1, 1, 1 + (r.random() - 0.5) * 0.14)
                u = r.random()
                if u < s['pale'] and layer == 1:
                    f, tint = 1.18 + 0.15 * r.random(), (0.97, 1.0, 1.05)  # felted underside: silver
                elif u > 1 - s['dead']:
                    f, tint = 0.75 + 0.3 * r.random(), (1.3, 1.0, 0.72)  # a dead leaf, brown
                T.leaf(p[0], p[1], ang, L * shrink * (0.75 + 0.45 * r.random()), W * shrink * (0.8 + 0.4 * r.random()), s['shape'], f, tint, s['shape'] in ('oval', 'hastate'))
            side = -side
            d += sp * (0.75 + 0.5 * r.random()) * (1.35 if layer == 0 else 1)
    if depth == 0 or r.random() < 0.6:
        T.leaf(pts[-1][0], pts[-1][1], pts[-1][2], L * 0.6, W * 0.6, s['shape'], 1.05, (1, 1, 1), False)


def wires(T: Tile, x0, y0, size, n, ppm):
    """The cushion bush: a tangle of silver-woolly stems with their tiny leaves pressed to them."""
    r = T.r
    for _ in range(n):
        x = x0 + size * (0.08 + 0.84 * r.random())
        y = y0 + size * (0.15 + 0.8 * r.random())
        a = -math.pi / 2 + (r.random() - 0.5) * 2.6
        seg = []
        L = size * (0.2 + 0.35 * r.random())
        for k in range(14):
            a += (r.random() - 0.5) * 0.55
            x += math.cos(a) * L / 14
            y += math.sin(a) * L / 14
            seg.append((x, y))
        deep = r.random() < 0.35
        f = (0.55 + 0.25 * r.random()) if deep else (0.95 + 0.4 * r.random())
        T.line(seg, (0.0016 + 0.0012 * r.random()) * ppm, T.rgb(f, (0.98, 1.0, 1.03)))
        # the woolly knots of leaves along it
        for (px, py) in seg[2::3]:
            rr = (0.0012 + 0.001 * r.random()) * ppm
            T.poly([(px + rr * math.cos(q), py + rr * math.sin(q) * 0.8) for q in np.linspace(0, 6.283, 8, endpoint=False)], T.rgb(f * 1.05, (0.98, 1.0, 1.03)))


def dead_twigs(T: Tile, x, y, a, length, width, ppm, depth=0):
    r = T.r
    pts = stem_path(r, x, y, a, length, (r.random() - 0.5) * 0.9)
    f = 0.8 + 0.4 * r.random()
    T.line([(p[0], p[1]) for p in pts], width, T.rgb(f, (1.08, 0.98, 0.9)))
    if depth < 3:
        for _ in range(2 + int(r.random() * 2)):
            t = 0.25 + 0.6 * r.random()
            p = pts[int(round(t * 12))]
            side = 1 if r.random() < 0.5 else -1
            dead_twigs(T, p[0], p[1], p[2] + side * (0.35 + 0.5 * r.random()), length * (0.4 + 0.3 * r.random()), max(1.0, width * 0.62), ppm, depth + 1)


def draw_tile(kind: int, cluster: bool, seed: int) -> Tile:
    T = Tile(np.random.default_rng(seed))
    r = T.r
    ppm = HT / (CLUSTER_M if cluster else SPRIG_M)
    s = SPECS[kind]
    if s['shape'] == 'wire':
        wires(T, 0, 0, HT, 260 if cluster else 120, ppm)
    elif s['shape'] == 'twig':
        n = 4 if cluster else 1
        for k in range(n):
            a = -math.pi / 2 + ((k + 0.5) / n - 0.5) * 1.6 + (r.random() - 0.5) * 0.3
            dead_twigs(T, HT * (0.5 + (r.random() - 0.5) * 0.2), HT * 0.98, a, HT * (0.6 if cluster else 0.8), 0.003 * ppm, ppm)
    elif not cluster:
        sprig(T, kind, HT * (0.5 + (r.random() - 0.5) * 0.1), HT * 0.98, -math.pi / 2 + (r.random() - 0.5) * 0.2, HT * 0.88, ppm)
    else:
        n = 8
        for k in range(n):
            a = -math.pi / 2 + ((k + 0.5) / n - 0.5) * 2.3 + (r.random() - 0.5) * 0.25
            sprig(T, kind, HT * (0.5 + (r.random() - 0.5) * 0.3), HT * (0.95 - 0.1 * r.random()), a, HT * (0.42 + 0.22 * r.random()), ppm)
        # a dead twig or two in the clump
        if kind not in (MAT,):
            for _ in range(2):
                dead_twigs(T, HT * (0.3 + 0.4 * r.random()), HT * 0.97, -math.pi / 2 + (r.random() - 0.5) * 1.6, HT * 0.4, 0.0018 * ppm, ppm, 1)
    return T


def finish(T: Tile):
    """Reduce to the tile's size: colour bled outward, coverage, and the signed distance to the outline."""
    m = np.asarray(T.mask) > 127
    col = np.asarray(T.col).astype(np.float32)
    # bleed: every empty pixel takes the colour of the nearest drawn one
    if m.any():
        _, (iy, ix) = distance_transform_edt(~m, return_indices=True)
        col = col[iy, ix]
    inside = distance_transform_edt(m)
    outside = distance_transform_edt(~m)
    sd = (inside - outside) / SS  # in output texels
    edge = np.clip(0.5 + sd / (2 * SPREAD), 0, 1)
    red = lambda a: a.reshape(TILE, SS, TILE, SS, *a.shape[2:]).mean(axis=(1, 3))
    return red(col), red(m.astype(np.float32)), red(edge)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=str(OUT))
    ap.add_argument('--preview', default='')
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    order = [OLEARIA, RHAGODIA, ALYXIA, LEUCOPOGON, CUSHION, MAT, SLUMP, DEAD]
    N = TILE * COLS
    rgba = np.zeros((N, N, 4), np.float32)
    edges = np.zeros((N, N), np.float32)
    for k, kind in enumerate(order):
        for cl in (0, 1):
            idx = k * 2 + cl
            x0, y0 = (idx % COLS) * TILE, (idx // COLS) * TILE
            col, cov, edge = finish(draw_tile(kind, bool(cl), 1000 + idx * 77))
            # a margin of 3 texels clear round each tile, so mipmaps do not bleed between kinds
            cov[:3, :] = cov[-3:, :] = 0
            cov[:, :3] = cov[:, -3:] = 0
            edge[:3, :] = edge[-3:, :] = 0
            edge[:, :3] = edge[:, -3:] = 0
            rgba[y0:y0 + TILE, x0:x0 + TILE, :3] = col
            rgba[y0:y0 + TILE, x0:x0 + TILE, 3] = cov * 255
            edges[y0:y0 + TILE, x0:x0 + TILE] = edge * 255
    img = Image.fromarray(np.round(rgba).clip(0, 255).astype(np.uint8), 'RGBA')
    img.save(out / 'leaves.webp', quality=90, method=6, alpha_quality=100)
    Image.fromarray(np.round(edges).clip(0, 255).astype(np.uint8), 'L').save(out / 'edges.png', optimize=True)
    for f in ('leaves.webp', 'edges.png'):
        print(f, round((out / f).stat().st_size / 1e6, 2), 'MB')
    if a.preview:
        pv = rgba.copy()
        a_ = pv[..., 3:4] / 255
        pv = pv[..., :3] * a_ + np.array([30, 30, 30]) * (1 - a_)
        Image.fromarray(pv.clip(0, 255).astype(np.uint8)).save(a.preview, quality=88)


if __name__ == '__main__':
    main()
