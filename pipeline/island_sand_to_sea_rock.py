"""Sand to sea island: the limestone tile the cape's stone reads.

    pipeline/.venv/bin/python -m pipeline.island_sand_to_sea_rock [--size 1024] [--out <dir>]

A tileable height field of fractured, weathered limestone, grown rather than drawn, for Cap de Formentor: sharp,
karstic, pale (the bar is the stone in Jack's own frames: the blocks under the tripod and the cliff in the long
exposure from the hill). No photograph is read.

How it is grown. The stone breaks three times, each break inside the pieces of the one before: blocks, then the
slabs a block parts into (each block with its own grain, so its slabs lie one way and its neighbour's another), then
the cross-joints that cut a slab into shards. A later joint stops at an earlier one, as joints do, so the network is
T-junctions and ladders rather than the honeycomb of drying mud. Every piece keeps its own height and tilt, so faces
step; some blocks are massive (their joints tight hairlines), some are shattered. Joints are V-grooves, a few open
and funnelled by solution, most tight, each pinching and swelling along its length. On the faces: solution pits at
four sizes (crowded on a weathered face, where they leave sharp crests between cups), a little ridged noise, runnels
down a few faces, and grain. All of it is grown on a grid twice as fine as the tile and averaged down.

Periodic by construction: the first break is cells on a wrapped grid, the later ones are measured from their parent's
own seed, every noise is band-limited in Fourier space, and slopes are taken round the edge.

Writes
  rock.png       RGB a tangent-space normal (x along the image's columns, y down its rows as ripples.png, z up,
                 0.5 + 0.5 n), A the height (0.5 the mean)
  rock-tone.png  sRGB, a tone to multiply a base colour by: 128 leaves it alone; darker in joints and pits, each
                 block a little its own, a few lichen-like blotches darker or warmer
  rock.json      what, how, and the height's span the normals assume
One tile is a square of stone, about nine blocks across and six down; the material decides how many metres it covers
(it is read at three sizes). 1024 is the default because the stone does not compress: at 2048 rock.png is 11.4 MB.
"""
import argparse
import json
from pathlib import Path
from types import SimpleNamespace

import numpy as np
from PIL import Image

from . import paths

OUT = paths.REPO_ROOT / "site" / "public" / "_islands" / "sand-to-sea"
SEED = 20250405  # the evening of the lighthouse photographs
RELIEF = 0.75  # the whole relief as a multiple of the grown one (at 1 the material's three sizes together are harsh)
U = np.uint32
F = np.float32


# ---------------------------------------------------------------- hashes: a number for every block and joint
def _mix(h):
    h = h ^ (h >> U(16))
    h = h * U(0x7FEB352D)
    h = h ^ (h >> U(15))
    h = h * U(0x846CA68B)
    return h ^ (h >> U(16))


def _hash(a, b, c):
    return _mix(_mix(_mix(a * U(0x9E3779B1) + c) ^ (b * U(0x85EBCA77))) + U(0x27D4EB2F))


def att(i, k):
    """The k-th property of the thing whose id is i: uniform in [0, 1)."""
    return (_mix(i + U((k * 0x9E3779B9) & 0xFFFFFFFF)) >> U(8)).astype(F) * F(1.0 / 16777216.0)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return (t * t * (3.0 - 2.0 * t)).astype(F)


# ---------------------------------------------------------------- noise on the torus
def band_noise(n, lo, hi, rng):
    """Periodic noise between two spatial frequencies (cycles per tile), unit variance."""
    k = np.fft.fftfreq(n, 1.0 / n)
    kx, ky = np.meshgrid(k, k)
    r = np.hypot(kx, ky)
    out = np.real(np.fft.ifft2(np.fft.fft2(rng.standard_normal((n, n))) * ((r >= lo) & (r < hi))))
    return (out / (out.std() + 1e-9)).astype(F)


def slope_of(a):
    """Gradient of a height in tile units, as rise over run."""
    n = a.shape[0]
    dx = (np.roll(a, -1, 1) - np.roll(a, 1, 1)) * (0.5 * n)
    dy = (np.roll(a, -1, 0) - np.roll(a, 1, 0)) * (0.5 * n)
    return dx, dy


def to_slope(a, rms):
    """Scale a field so that, as a height in tile units, its RMS slope is `rms`."""
    dx, dy = slope_of(a)
    return (a * (rms / np.sqrt(np.mean(dx * dx + dy * dy) + 1e-20))).astype(F)


# ---------------------------------------------------------------- cells: the nearest two seeds
def _nearest_two(x, y, salt, sx, sy, wrap, first, second, reach):
    ix = np.floor(x)
    iy = np.floor(y)
    fx = (x - ix).astype(F)
    fy = (y - iy).astype(F)
    ix = ix.astype(np.int32)
    iy = iy.astype(np.int32)
    d1 = np.full(x.shape, np.inf, F)
    d2 = d1.copy()
    i1 = np.zeros(x.shape, U)
    i2 = i1.copy()
    x1, y1, x2, y2 = (np.zeros(x.shape, F) for _ in range(4))
    two = np.ndim(second) > 0 or second > 0
    for oy in range(-reach, reach + 1):
        for ox in range(-reach, reach + 1):
            cx = ix + ox
            cy = iy + oy
            if wrap:
                cx %= wrap[0]
                cy %= wrap[1]
            h = _hash(cx.astype(U), cy.astype(U), salt)
            for s in range(2 if two else 1):
                hs = h if s == 0 else _mix(h + U(0x68E31DA4))
                ax = (ox + att(hs, 1) - fx) * sx  # seed minus point
                ay = (oy + att(hs, 2) - fy) * sy
                d = ax * ax + ay * ay
                if s:
                    d[att(hs, 3) >= second] = np.inf
                elif first < 1:
                    d[att(hs, 3) >= first] = np.inf
                c1 = d < d1
                c2 = (d < d2) & ~c1
                for dst, src in ((d2, d1), (i2, i1), (x2, x1), (y2, y1)):
                    np.copyto(dst, src, where=c1)
                for dst, src in ((d1, d), (i1, hs), (x1, ax), (y1, ay)):
                    np.copyto(dst, src, where=c1)
                for dst, src in ((d2, d), (i2, hs), (x2, ax), (y2, ay)):
                    np.copyto(dst, src, where=c2)
    edge = (d2 - d1) / (2.0 * np.hypot(x2 - x1, y2 - y1) + 1e-12)  # distance to the wall between the two
    return i1, i2, -x1, -y1, -x2, -y2, edge.astype(F)


def nearest_two(x, y, salt, sx, sy, wrap=None, first=1.0, second=0.0, reach=2, rows=64):
    """Cells round hashed seeds: in each grid square one with chance `first`, and another with chance `second`.
    x, y are in grid squares; sx, sy the size of a square in tile units (they may differ, and may vary from pixel to
    pixel: long cells). Returns, per pixel: the cell's id, its neighbour's across the nearest wall, the point
    measured from each seed (tile units), and the distance to that wall. With `wrap` the grid closes on itself.
    (Worked a strip of rows at a time, which keeps the arrays in cache.)"""
    cut = lambda a, r: a[r] if np.ndim(a) == 2 else a
    strips = [slice(r, min(r + rows, x.shape[0])) for r in range(0, x.shape[0], rows)]
    parts = [_nearest_two(*(cut(a, r) for a in (x, y, salt, sx, sy)), wrap, first, cut(second, r), reach) for r in strips]
    i1, i2, x1, y1, x2, y2, edge = (np.concatenate(p) for p in zip(*parts))
    return SimpleNamespace(id=i1, id2=i2, x=x1, y=y1, x2=x2, y2=y2, edge=edge)


def spots(x, y, salt, wrap, chance, rmin, rmax):
    """Round spots on a wrapped grid (pits, lichen), sparse or crowded: per pixel, the least distance to a spot's
    centre over that spot's radius (infinite where none reaches), the radius in grid squares, and the spot's id."""
    ix = np.floor(x)
    iy = np.floor(y)
    fx = (x - ix).astype(F)
    fy = (y - iy).astype(F)
    ix = ix.astype(np.int32)
    iy = iy.astype(np.int32)
    best = np.full(x.shape, np.inf, F)
    rad = np.zeros(x.shape, F)
    ident = np.zeros(x.shape, U)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            h = _hash(((ix + ox) % wrap).astype(U), ((iy + oy) % wrap).astype(U), U(salt))
            r = rmin + (rmax - rmin) * att(h, 4) ** 2
            d = np.hypot(ox + att(h, 1) - fx, oy + att(h, 2) - fy) / r
            d[att(h, 3) >= chance] = np.inf
            c = d < best
            np.copyto(best, d, where=c)
            np.copyto(rad, r, where=c)
            np.copyto(ident, h, where=c)
    return best, rad, ident


# ---------------------------------------------------------------- faces and joints
def faces(c, offset, tilt, soft):
    """Each cell a plane with its own height and tilt; across a wall the two planes meet in a short ramp."""
    def plane(i, x, y):
        a = att(i, 11) * F(2 * np.pi)
        return offset * (2 * att(i, 13) - 1) + tilt * np.sqrt(att(i, 12)) * (np.cos(a) * x + np.sin(a) * y)
    f1 = plane(c.id, c.x, c.y)
    f2 = plane(c.id2, c.x2, c.y2)
    return (f1 + (f2 - f1) * 0.5 * (1 - smooth(0, soft, c.edge))).astype(F)


def joints(c, tight, wide, chance, swell, deep=(2.2, 1.5), present=1.0):
    """V-grooves along the walls. Each joint is its own (the same from either side): tight, or with `chance` open,
    when it is wider, less steep, and funnelled at the lip. Returns the depth cut and how far into a joint (0..1)."""
    lo = np.minimum(c.id, c.id2)
    hi = np.maximum(c.id, c.id2)
    e = _mix((lo * U(0x9E3779B1)) ^ hi)
    opened = (att(e, 1) < chance) * (0.35 + 0.65 * att(e, 2))
    there = att(e, 3) < present
    w = (tight + (wide - tight) * opened) * swell
    t = np.clip(1 - c.edge / w, 0, 1) * there
    depth = w * (deep[0] + (deep[1] - deep[0]) * opened)
    cut = depth * t ** 1.3 + 0.15 * depth * opened * there * np.clip(1 - c.edge / (3 * w), 0, 1) ** 2
    return cut.astype(F), t.astype(F)


def turn(x, y, a):
    c, s = np.cos(a), np.sin(a)
    return c * x + s * y, c * y - s * x


# ---------------------------------------------------------------- the stone
def build(size=1024, seed=SEED, over=2):
    """Returns the height (tile units: a fraction of the tile's width) and the tone (RGB round 128), both grown
    on a grid `over` times finer than the tile and averaged down, so a hairline joint is faint rather than dotted."""
    n = size * over
    rng = np.random.default_rng(seed)
    band = lambda lo, hi: band_noise(n, lo, hi, rng)
    u = ((np.arange(n) + 0.5) / n).astype(F)
    px, py = np.meshgrid(u, u)

    # joints wander: the ground they are drawn on is pushed about, a little at every size
    push = lambda: 0.018 * band(1, 3) + 0.0025 * band(3, 10) + 0.0005 * band(10, 40) + 0.00015 * band(40, 160)
    qx = px + push()
    qy = py + push()

    # --- three generations of breaking
    ga = (9, 6)  # blocks longer down the tile than across it: on a cliff, joints that stand
    A = nearest_two(qx * ga[0], qy * ga[1], U(seed & 0xFFFFFFFF), 1.0 / ga[0], 1.0 / ga[1], wrap=ga, first=0.78, second=0.45)
    broken_a = 0.2 + 0.8 * att(A.id, 21)  # towards 0 a massive block, 1 a shattered one
    size_b = 0.046 * np.exp2(1.5 * att(A.id, 22) - 0.75)  # the block's slabs: 0.027 .. 0.077 of a tile
    long_b = 1.0 + 1.6 * att(A.id, 23) ** 1.5  # and how long they are for their width
    wb, hb = size_b / np.sqrt(long_b), size_b * np.sqrt(long_b)
    bx, by = turn(A.x, A.y, att(A.id, 24) * F(np.pi))  # each block has its own grain
    B = nearest_two(bx / wb + 64 * att(A.id, 25), by / hb + 64 * att(A.id, 26), A.id, wb, hb, second=0.3)
    broken_b = att(B.id, 21)
    wc = hb * (0.3 + 1.2 * att(B.id, 22))  # cross-joints: across the slab, at their own spacing along it
    hc = wb * (1.2 + 2.5 * att(B.id, 23))
    cx, cy = turn(B.x, B.y, F(np.pi / 2) + (att(B.id, 24) - 0.5) * 0.9)
    C = nearest_two(cx / wc + 64 * att(B.id, 25), cy / hc + 64 * att(B.id, 26), B.id ^ U(0x5BD1E995), wc, hc, second=0.25)

    # --- faces: every piece its own height and tilt; a child's part dies at its parent's joint, so nothing tears
    k_b = 0.35 + 0.65 * broken_a
    k_c = (0.2 + 0.8 * broken_b) * k_b
    near_a = smooth(0, 0.004, A.edge)
    near_b = smooth(0, 0.003, B.edge)
    h = faces(A, 0.004, 0.18, 0.0015)
    h += faces(B, 0.10 * size_b * k_b, 0.44 * k_b, 0.0012) * near_a
    h += faces(C, 0.06 * np.minimum(wc, hb) * k_c, 0.32 * k_c, 0.0010) * near_a * near_b

    # --- joints
    swell = lambda lo, hi: 0.35 + 1.3 * smooth(-1.2, 1.2, band(lo, hi))
    ja, _ = joints(A, 0.0012, 0.0050, 0.5, swell(6, 24), deep=(2.0, 1.8), present=0.82)
    jb, _ = joints(B, 0.0008, 0.0028, 0.10 + 0.5 * broken_a, swell(10, 40), deep=(1.8, 1.6), present=0.55 + 0.45 * broken_a)
    jc, _ = joints(C, 0.0006, 0.0016, 0.05 + 0.4 * broken_a * broken_b, swell(16, 64), deep=(1.6, 1.4),
                    present=0.2 + 0.7 * broken_b * (0.4 + 0.6 * broken_a))
    cut = np.maximum(np.maximum(ja, jb), jc)
    h -= cut

    # --- weathering on the faces: solution pits at four sizes, crowded where a face is weathered (cups with sharp
    # crests between them) and scattered where it is fresh; a little ridged noise; runnels down some faces
    weather = np.clip(0.15 + 0.5 * att(B.id, 27) + 0.35 * smooth(-1, 1, band(2, 6)), 0, 1)
    wx = px + 0.004 * band(20, 60)  # outlines pushed out of round
    wy = py + 0.004 * band(20, 60)
    pit = np.zeros((n, n), F)
    pit01 = np.zeros((n, n), F)
    for g, chance, rmin, rmax, depth, wall in ((26, 0.15, 0.25, 0.70, 0.30, 1.0), (64, 0.35, 0.25, 0.70, 0.6, 0.7),
                                               (150, 0.5, 0.30, 0.75, 0.8, 0.7), (340, 0.5, 0.30, 0.80, 0.9, 0.7)):
        d, r, i = spots(wx * g, wy * g, seed + g, g, chance, rmin, rmax)
        bowl = np.clip(1 - d * d, 0, 1) ** wall * (0.4 + 0.6 * att(i, 5))
        pit = np.maximum(pit, bowl * r * (depth / g))
        pit01 = np.maximum(pit01, bowl * min(1.0, 60.0 / g))
    pit *= 0.25 + 0.75 * weather
    pit01 *= 0.25 + 0.75 * weather
    h -= pit
    ridged = lambda lo, hi: 0.798 - np.abs(band(lo, hi))  # sharp crests where the noise crosses zero
    karren = (to_slope(ridged(8, 24), 0.05) + to_slope(ridged(24, 72), 0.10) + to_slope(ridged(72, 216), 0.20)
              + to_slope(ridged(216, size / 2.2), 0.22))
    karren *= 0.35 + 0.65 * weather
    h += karren
    lam = 0.0035 + 0.0025 * att(B.id, 28)
    fx, _ = turn(B.x, B.y, att(B.id, 29) * F(np.pi))
    flute = 1 - np.abs(np.sin(np.pi * (fx / lam + 0.15 * band(6, 20))))
    fluted = (att(B.id, 30) > 0.86) * smooth(0, 2.5 * lam, B.edge) * smooth(0, 0.008, A.edge) * smooth(-0.8, 0.8, band(10, 30))
    h += 0.2 * lam * (flute - 0.36) * fluted

    h += 0.006 * band(1, 4)
    h += to_slope(band(size / 6, size / 2.2), 0.22)  # grain, at the tile's own pixel
    h *= RELIEF
    h -= h.mean()

    # --- tone: round 128 on the faces
    centred = lambda a: a - a.mean()
    grey = (
        3.0 * (2 * att(A.id, 31) - 1) + 4.0 * (2 * att(B.id, 31) - 1) * k_b + 2.5 * (2 * att(C.id, 31) - 1) * k_c
        - 26.0 * np.clip(cut / 0.003, 0, 1) - 14.0 * pit01 + 3.0 * centred(np.clip(karren / (karren.std() + 1e-9), -1.5, 1.5))
        - 5.0 * centred(weather) + 2.5 * band(20, 80) + 2.0 * band(3, 12)
    )
    grey -= np.median(grey)  # a face is 128; joints and pits fall below it
    warm = -2.5 * centred(weather)  # fresh faces a little warmer, weathered ones greyer
    open_face = (1 - np.clip(cut / 0.002, 0, 1))
    ragged = 0.22 * band(40, 160)
    # lichen-like blotches with ragged edges, never in an open joint: dark grey, warm (orange), and a few pale
    for g, chance, rmin, rmax, salt, d_grey, d_warm in ((22, 0.22, 0.25, 0.75, 71, -9.0, 0.0), (17, 0.14, 0.2, 0.6, 72, -2.0, 7.0),
                                                        (30, 0.12, 0.2, 0.6, 73, 6.0, 0.0)):
        d, _, _ = spots(wx * g, wy * g, seed + salt, g, chance, rmin, rmax)
        blotch = smooth(1.0, 0.7, d + ragged) * open_face * (0.6 + 0.4 * smooth(-1, 1, band(60, 200)))
        grey += d_grey * blotch
        warm += d_warm * blotch
    tone = 128.0 + np.stack([grey + warm, grey + 0.15 * warm, grey - 1.2 * warm], -1)
    down = lambda a: a.reshape(size, over, size, over, -1).mean((1, 3))
    return down(h)[..., 0].astype(F), np.clip(down(tone), 96, 158)


def normals(h):
    """Tangent-space normals of a height in tile units (x along columns, y down rows, z up)."""
    dx, dy = slope_of(h)
    nz = 1.0 / np.sqrt(dx * dx + dy * dy + 1.0)
    return np.stack([-dx * nz, -dy * nz, nz], -1)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--size", type=int, default=1024)
    ap.add_argument("--out", type=Path, default=OUT)
    a = ap.parse_args(argv)
    h, tone = build(a.size)
    nrm = normals(h)
    half = float(np.abs(h).max())
    alpha = h / half * 0.5 + 0.5
    rgba = np.concatenate([nrm * 0.5 + 0.5, alpha[..., None]], -1)
    a.out.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(rgba, 0, 1) * 255 + 0.5).astype(np.uint8)).save(a.out / "rock.png", optimize=True)
    Image.fromarray((tone + 0.5).astype(np.uint8)).save(a.out / "rock-tone.png", optimize=True)
    dx, dy = slope_of(h)
    s = np.hypot(dx, dy)
    (a.out / "rock.json").write_text(json.dumps({
        "what": "Tileable limestone tile for the cape. rock.png: RGB tangent-space normal (x along the columns, y down "
                "the rows as ripples.png, z up), A height (0.5 the mean). rock-tone.png: sRGB tone to multiply a base "
                "colour by (128 unchanged)",
        "method": "three generations of hashed cells, each inside the pieces of the one before (blocks on a wrapped "
                  "grid, slabs with each block's own grain, cross-joints), every piece its own height and tilt; "
                  "V-groove joints, some open; round solution pits at four sizes, ridged band-limited noise, runnels "
                  "on a few faces, grain; grown at twice the size and averaged down; no photograph read",
        "noPhotographRead": True,
        "size": a.size, "seed": SEED, "relief": RELIEF,
        "heightSpan": round(2 * half, 5),
        "heightSpanNote": "tile widths between A = 0 and A = 1 (0.5 the mean, 0 and 1 the lowest and highest points): "
                          f"{2 * half * 4.2:.2f} m when a tile covers 4.2 m. The normals are the slopes of this height "
                          "over a tile one unit wide, so they hold at whatever size the tile is laid",
        "rmsSlope": round(float(np.sqrt(np.mean(s * s))), 3),
        "meanNormalXY": round(float(np.mean(np.hypot(nrm[..., 0], nrm[..., 1]))), 3),
        "blocksPerTile": "about 9 across, 6 down",
    }, indent=1) + "\n", encoding="utf-8")
    mb = (a.out / "rock.png").stat().st_size / 1e6
    print(f"rock: {a.size} px, span {2 * half:.4f} of a tile, rms slope {np.sqrt(np.mean(s * s)):.2f}, "
          f"steeper than 2 on {100 * np.mean(s > 2):.1f}% -> {a.out / 'rock.png'} ({mb:.1f} MB)")


if __name__ == "__main__":
    main()
