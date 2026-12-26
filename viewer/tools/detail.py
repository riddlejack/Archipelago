#!/usr/bin/env python3
"""Bake the viewer's detail layers: 26 tileable squares of surface close up.

Five Poly Haven scans (CC0; CREDITS.md says whose) go into nine of them, the rest are drawn here. Each is stored with its
own colour divided out, because in a world the colour is measured from above and only the grain comes from these.

  albedo.webp   rgb = colour relative to the layer's mean (0.5 grey = no change)
  relief.webp   r,g = normal x,y   b = roughness
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

N = 512
SCANS = Path(sys.argv[1] if len(sys.argv) > 1 else "scans")
OUT = Path(__file__).resolve().parents[2] / "viewer/public/detail"
rng = np.random.default_rng(5)
Y, X = np.mgrid[0:N, 0:N] / N


def noise(period, octaves=4, gain=0.5, seed=0):
    """Tileable value noise, roughly unit variance."""
    r = np.random.default_rng(seed)
    out, a = np.zeros((N, N)), 1.0
    p = period
    for _ in range(octaves):
        if p > N // 2:
            break
        g = r.standard_normal((p, p))
        out += a * ndimage.zoom(np.pad(g, 2, mode="wrap"), N / p, order=3, grid_mode=True, mode="nearest")[2 * N // p: 2 * N // p + N, 2 * N // p: 2 * N // p + N]
        a *= gain
        p *= 2
    return out / out.std()


def cells(n, seed=0, jitter=0.9):
    """Tileable Voronoi: distance to nearest, second minus first, and an id noise per cell."""
    from scipy.spatial import cKDTree
    r = np.random.default_rng(seed)
    gy, gx = np.mgrid[0:n, 0:n]
    p = np.column_stack([(gx.ravel() + 0.5 + jitter * (r.random(n * n) - .5)) / n, (gy.ravel() + 0.5 + jitter * (r.random(n * n) - .5)) / n])
    v = r.random(n * n)
    P = np.vstack([p + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)])
    d, i = cKDTree(P).query(np.column_stack([X.ravel(), Y.ravel()]), k=2)
    return (d[:, 0] * n).reshape(N, N), ((d[:, 1] - d[:, 0]) * n).reshape(N, N), v[i[:, 0] % (n * n)].reshape(N, N)


def normal(h, strength):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2 * strength
    k = 1 / np.sqrt(1 + gx**2 + gy**2)
    return -gx * k, gy * k


def layer(tint, h, strength, rough):
    """tint: relative luminance (mean 1) or an rgb of it."""
    t = np.asarray(tint)
    t = np.repeat(t[..., None], 3, -1) if t.ndim == 2 else t
    nx, ny = normal(h, strength)
    return t, nx, ny, np.broadcast_to(rough, (N, N))


def scan(name, contrast=1.0, chroma=0.3):
    if not all((SCANS / name / f"{m}.webp").exists() for m in ("diff", "nor", "arm")):
        return None  # this layer stays as it was baked last
    d = np.asarray(Image.open(SCANS / name / "diff.webp").convert("RGB").resize((N, N), Image.LANCZOS)) / 255
    lin = d**2.2
    low = np.stack([ndimage.gaussian_filter(lin[..., b], N / 8, mode="wrap") for b in range(3)], -1)
    t = lin / np.maximum(low, 0.01)
    lum = t @ [.3, .6, .1]
    t = (t * chroma + lum[..., None] * (1 - chroma)) ** contrast
    n = np.asarray(Image.open(SCANS / name / "nor.webp").convert("RGB").resize((N, N), Image.LANCZOS)) / 127.5 - 1
    a = np.asarray(Image.open(SCANS / name / "arm.webp").convert("RGB").resize((N, N), Image.LANCZOS)) / 255
    ao = a[..., 0:1]
    return t * (0.35 + 0.65 * ao), n[..., 0], n[..., 1], a[..., 1]


def drifts(seed, side=6.0):
    """Wind-blown snow, `side` metres across: long drifts with a steep lee side, ripples on their backs and a little grain."""
    r, f = np.random.default_rng(seed), np.fft.fftfreq(N, side / N)
    fx, fy = np.meshgrid(f, f)

    def field(across, along):
        k = np.hypot(fx * across, fy * along)
        a = np.fft.ifft2(np.fft.fft2(r.normal(size=(N, N))) * k ** 1.5 * np.exp(-(k * 1.1) ** 2)).real
        return a / a.std()

    def lean(h, by):  # push the tops downwind
        j = np.arange(N)[None] - by * N / side * h
        j0, i = np.floor(j).astype(int), np.arange(N)[:, None]
        return h[i, j0 % N] * (1 - j + j0) + h[i, (j0 + 1) % N] * (j - j0)

    drift, ripple, grain = lean(field(1.7, 3.4), .09), lean(field(.26, .7), .018), field(.035, .035)
    h = .045 * drift + .0042 * ripple * np.clip(.9 + .7 * drift, .1, 2) + .0009 * grain  # metres
    gx, gy = ((np.roll(h, -1, a) - np.roll(h, 1, a)) * N / side / 2 for a in (1, 0))
    tone = np.clip(1 + .07 * drift + .024 * ripple + .024 * grain, .6, 1.3)  # hollows are a touch bluer and darker
    return np.stack([tone ** 1.15, tone, tone ** .8], -1), -gx, -gy, np.clip(.80 - .03 * grain, 0, 1)


def stones(sizes, seed, flat=0.0, sink=0.6, sharp=2.3):
    """Loose stones dropped on a tile and seen from above: (height, which stone, how deep between them).

    sizes: (how many, smallest, largest radius in texels), small ones first; the larger lie on top.
    """
    r = np.random.default_rng(seed)
    h, who, top = np.full((N, N), -50.0), np.zeros((N, N)), 0.0
    for many, lo, hi in sizes:
        for _ in range(many):
            a = lo * (hi / lo) ** (r.random() ** 1.7)
            b, c, turn = a * r.uniform(.62, 1), a * r.uniform(.40, .62), r.uniform(0, np.pi)
            n = int(a * 1.25) + 2
            x0, y0 = r.random(2) * N
            ix, iy = np.arange(int(x0) - n, int(x0) + n + 1), np.arange(int(y0) - n, int(y0) + n + 1)
            dx, dy = np.meshgrid(ix - x0, iy - y0)
            u, v = (dx * np.cos(turn) + dy * np.sin(turn)) / a, (dy * np.cos(turn) - dx * np.sin(turn)) / b
            th = np.arctan2(v, u)
            k = 1 + .09 * np.sin(2 * th + r.uniform(0, 6)) + .07 * np.sin(3 * th + r.uniform(0, 6)) + .04 * np.sin(5 * th + r.uniform(0, 6))
            q = (np.abs(u / k) ** sharp + np.abs(v / k) ** sharp)
            z = np.where(q < 1, c * (np.sqrt(np.clip(1 - q, 0, 1)) + (r.uniform(-.25, .25) * u + r.uniform(-.25, .25) * v) - sink) + c * r.uniform(0, .5), -50)
            if flat:
                z = np.where(z > flat, flat + (z - flat) * .15, z)
            at = np.ix_(iy % N, ix % N)
            on = z > h[at]
            h[at] = np.where(on, z, h[at])
            who[at] = np.where(on, r.random(), who[at])
    h = np.maximum(h, h[h > -40].min())
    return h, who, np.clip((h - ndimage.gaussian_filter(h, 4, mode="wrap")) / 4 + 1, .25, 1.25)


def rubble(cols, rows, gap, seed):
    """Fieldstones laid as they came, flat side out, in wide lime mortar: (height, which stone, how much of it is stone)."""
    from scipy.spatial import cKDTree
    r = np.random.default_rng(seed)
    gy, gx = np.mgrid[0:rows, 0:cols]
    n = rows * cols
    p = np.column_stack([(gx.ravel() + (gy.ravel() % 2) * .5 + .5 + .75 * (r.random(n) - .5)) / cols, (gy.ravel() + .5 + .62 * (r.random(n) - .5)) / rows])
    grown = np.tile(r.random(n) ** 2 * .028, 9)  # some stones are far larger than others
    P = np.vstack([p + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)])
    wob = np.column_stack([(X + .006 * noise(10, 3, .6, seed + 1)).ravel(), (Y + .005 * noise(10, 3, .6, seed + 2)).ravel()])
    squash = np.array([1, 1.7])  # they lie down
    d, i = cKDTree(P * squash).query(wob * squash, k=6)
    d = d - grown[i]
    order = np.argsort(d, 1)[:, :2]
    k = np.arange(len(d))
    e = ((d[k, order[:, 1]] - d[k, order[:, 0]]) / 2).reshape(N, N)
    on = np.clip((e - gap) / .006, 0, 1)
    return np.clip((e - gap) / .02, 0, 1) ** .5, r.random(n)[i[k, order[:, 0]] % n].reshape(N, N), on * on * (3 - 2 * on)


def courses(rows, long, gap, seed):
    """Slabs laid flat in rough rows without mortar, no two of a length: (height, which stone, how much of it is stone)."""
    r = np.random.default_rng(seed)
    x, y = (X + .010 * noise(12, 3, .6, seed + 1)) % 1, (Y + .010 * noise(6, 4, .6, seed + 2)) % 1
    at = np.r_[0, np.cumsum(r.uniform(.45, 1.55, rows))]
    at /= at[-1]
    row = np.clip(np.searchsorted(at, y, side="right") - 1, 0, rows - 1)
    e, who = np.minimum(y - at[row], at[row + 1] - y), np.zeros((N, N))
    for k in range(rows):
        cut = np.r_[0, np.cumsum(r.uniform(.4, 1.9, max(3, round(1 / (long * r.uniform(.7, 1.4))))))]
        cut = cut / cut[-1]
        m = row == k
        u = (x[m] + r.random() + r.uniform(-.25, .25) * (y[m] - at[k])) % 1  # and their ends are not cut square
        c = np.clip(np.searchsorted(cut, u, side="right") - 1, 0, len(cut) - 2)
        e[m] = np.minimum(e[m], np.minimum(u - cut[c], cut[c + 1] - u))
        who[m] = r.random(len(cut))[c]
    e = e + .0012 * noise(40, 3, .7, seed + 3)
    on = np.clip((e - gap) / .004, 0, 1)
    return np.clip((e - gap) / .012, 0, 1) ** .5, who, on * on * (3 - 2 * on)


def setts(rows, gap, seed):
    """Squared stones in straight rows, cut by hand, so no two are of a length: (height, which stone, how much of it is stone)."""
    r = np.random.default_rng(seed)
    x, y = (X + .0010 * noise(24, 3, .6, seed + 1)) % 1, (Y + .0010 * noise(24, 3, .6, seed + 2)) % 1  # the chisel's edge, never the row's line
    at = np.r_[0, np.cumsum(r.uniform(.93, 1.07, rows))]
    at /= at[-1]
    row = np.clip(np.searchsorted(at, y, side="right") - 1, 0, rows - 1)
    e, who = np.minimum(y - at[row], at[row + 1] - y), np.zeros((N, N))
    for k in range(rows):
        cut = np.r_[0, np.cumsum(r.uniform(.8, 1.5, round(rows / 1.15)))]
        cut /= cut[-1]
        m = row == k
        u = (x[m] + (k % 2) * .5 / rows + r.uniform(0, .02)) % 1
        c = np.clip(np.searchsorted(cut, u, side="right") - 1, 0, len(cut) - 2)
        e[m] = np.minimum(e[m], np.minimum(u - cut[c], cut[c + 1] - u))
        who[m] = r.random(len(cut))[c]
    on = np.clip((e - gap) / .0035, 0, 1)
    return np.clip((e - gap) / .014, 0, 1) ** .5, who, on * on * (3 - 2 * on)


def dye(who, spread, seed):
    """A river's worth of stone colours: most are grey, some warm, a few pale or rusty."""
    r = np.random.default_rng(seed)
    kinds = np.array([[1, 1, 1.02], [.8, .82, .86], [1.1, 1.0, .86], [1.55, 1.5, 1.42], [1.05, .78, .62], [.62, .63, .66], [.95, 1.0, .92]])
    pick = np.searchsorted(np.cumsum([.34, .2, .2, .07, .07, .07]), r.random(4096))
    table = 1 + (kinds[pick] * r.uniform(.82, 1.18, (4096, 1)) - 1) * spread
    return table[(who * 4095).astype(int)]


def blocks(rows, cols, gap, bond=0.5, seed=1, jitter=0.0):
    """Coursed units: mask of the unit's face, id noise, and distance to its joint."""
    r = np.random.default_rng(seed)
    row = np.floor(Y * rows).astype(int)
    off = (row % 2) * bond
    u = (X * cols + off) % cols
    col = np.floor(u).astype(int)
    fu, fv = u - col, Y * rows - row
    du = np.minimum(fu, 1 - fu) / cols
    dv = np.minimum(fv, 1 - fv) / rows
    e = np.minimum(du, dv)
    ident = r.random((rows, cols))[row % rows, col % cols]
    return np.clip(e / gap - 0.5, 0, 1), ident, e


L = []
leaves, grass = scan("brown_mud_leaves_01", 1.25, .1), scan("leafy_grass", 1.1, .1)
h, who, deep = stones([(260, 2, 6), (36, 5, 13)], 40, sink=.45)  # 0 soil: crumbs and grit, a stone here and there
crumb = noise(48, 4, .72, 41); clod = noise(14, 4, .6, 42)
on = np.clip((h + 1.2) * 1.4 - .15 * crumb, 0, 1)
dirt = (1 + .11 * crumb + .10 * clod - .20 * np.clip(-crumb - .9, 0, 1))[..., None] * np.array([1.02, 1, .97])
L.append(layer(dirt * (1 - on[..., None]) + dye(who, .7, 43) * 1.08 * on[..., None], np.where(on > .5, h, 0) * .9 + 1.0 * crumb + 1.8 * clod, .55, .94))
L.append(grass)  # 1 grass
L.append(leaves)  # 2 forest floor

h, who, deep = stones([(5200, 1.6, 3.0), (2600, 2.6, 5.2)], 2, flat=.9, sink=.35)  # 3 asphalt: stones in tar, worn flat on top
f, bare = noise(128, 2, .7, 1), np.clip(noise(12, 4, .6, 3) * .16 + .72, 0, 1)[..., None]
tar = 1 - np.clip(h / 1.1 + .35, 0, 1)[..., None]
t = (.62 * tar + dye(who, .8, 2) * 1.18 * (1 - tar)) * bare + (.90 + .08 * f[..., None]) * (1 - bare)
L.append(layer(t, h * (.35 + .65 * bare[..., 0]), .6, .84 + .04 * f.clip(-1, 1)))
m, i, e = blocks(4, 4, .004, 0, 4)  # 4 paving: slabs
f = noise(64, 3, .6, 5)
L.append(layer((1 + .10 * (i - .5) + .05 * f + .05 * noise(4, 4, .5, 6)) * (.55 + .45 * m), 1.2 * m + .08 * f, 1.4, .8))
L.append(scan("sand_03"))  # 5 sand
L.append(scan("cliff_side", 1.1))  # 6 rock
h, who, deep = stones([(3600, 2, 4.5), (2600, 4, 8.5), (900, 7, 15), (170, 13, 25)], 8, sink=.35)  # 7 gravel: a river bar, packed tight, grit to the size of a head
crust = np.clip(noise(20, 4, .7, 12) * 1.3 - 1.2, 0, 1)[..., None]  # pale lichen and dried silt
L.append(layer(dye(who, .9, 9) * (.40 + .60 * deep[..., None]) * (1 + .07 * noise(128, 2, .7, 10) + .05 * noise(48, 3, .7, 13))[..., None] * (1 + .25 * crust), h, .85, .82))
rows = np.sin(X * 2 * np.pi * 10)  # 8 field: drilled rows
f = noise(64, 3, .6, 9)
L.append(layer(1 + .22 * rows + .16 * f, 1.5 * rows + .6 * f, 1.2, .95))
L.append(drifts(11))  # 9 snow
g = scan("leafy_grass", 1.4, .1); d = scan("brown_mud_leaves_01", chroma=.1)  # 10 scrub: dry grass over soil
k = np.clip(noise(6, 4, .6, 10) * .5 + .5, 0, 1)[..., None]
L.append(None if g is None or d is None else (g[0] * k + d[0] * (1 - k), g[1] * k[..., 0] + d[1] * (1 - k[..., 0]), g[2] * k[..., 0] + d[2] * (1 - k[..., 0]), g[3]))
L.append(scan("sand_03"))  # 11 bed
h, who, on = setts(16, .0022, 13)  # 12 cobble: setts of five inches, in rows. (Cells thrown at random looked like a net, and flat streets like cloth)
f = noise(64, 3, .6, 14)
face = dye(who, .30, 15) * (.86 + .28 * ((who * 7.3) % 1))[..., None] * (1 + .05 * f[..., None])
L.append(layer(face * on[..., None] + np.array([.50, .48, .44]) * (1 - on[..., None]), 2.2 * h + .10 * f, 1.0, .74))
f = noise(128, 2, .7, 14)  # 13 mown grass
L.append(layer(1 + .16 * f + .06 * noise(16, 3, .5, 15), f, 1.0, .9))
L.append(layer(1 + .06 * noise(3, 6, .6, 16) + .05 * noise(128, 2, .7, 17), .25 * noise(128, 2, .7, 17), 1.0, .9))  # 14 roof felt
p = np.floor(X * 8); fx = X * 8 - p  # 15 deck boards
gap = np.clip(np.minimum(fx, 1 - fx) * 24 - .4, 0, 1)
grain = ndimage.gaussian_filter1d(np.random.default_rng(18).standard_normal((N, N)), 24, axis=0, mode="wrap"); grain /= grain.std()
L.append(layer((1 + .12 * grain + .16 * (np.random.default_rng(19).random(8)[p.astype(int)] - .5)) * (.3 + .7 * gap), 2 * gap + .1 * grain, 1.4, .75))
# --- buildings. 1 tile = 2 m unless the viewer says otherwise
m, i, e = blocks(26, 8, .0028, .5, 20)  # 16 brick
f = noise(128, 2, .7, 21)
t = np.stack([1 + .30 * (i - .5), 1 + .34 * (i - .5), 1 + .34 * (i - .5)], -1) * (1 + .05 * f[..., None])
mort = np.array([1.35, 1.6, 1.75])
L.append(layer(t * m[..., None] + mort * (1 - m[..., None]) * .9, 1.6 * m + .12 * f, 1.3, .88))
fy = Y * 12 - np.floor(Y * 12)  # 17 clapboard
L.append(layer(1 - .28 * np.clip(1 - (1 - fy) * 9, 0, 1) - .03 * noise(4, 5, .6, 22), 2.6 * fy, 1.0, .7))
f = noise(96, 3, .7, 23)  # 18 stucco
L.append(layer(1 + .05 * f + .05 * noise(3, 5, .6, 24), .45 * f, 1.3, .93))
m, i, e = blocks(6, 4, .005, .5, 25)  # 19 ashlar stone
f = noise(48, 4, .6, 26)
L.append(layer((1 + .16 * (i - .5) + .06 * f) * (.6 + .4 * m), 2.2 * m + .3 * f, 1.3, .86))
u = X * 8 - np.floor(X * 8); vrow = Y * 6; vr = vrow - np.floor(vrow)  # 20 barrel tile
wave = np.sqrt(np.clip(1 - ((u - .5) * 2.05) ** 2, 0, 1))
ident = np.random.default_rng(27).random((6, 8))[np.floor(vrow).astype(int) % 6, np.floor(X * 8).astype(int) % 8]
L.append(layer((.55 + .5 * wave) * (1 + .35 * (ident - .5)) * (1 - .35 * np.clip(1 - vr * 7, 0, 1)), 7 * wave + 2 * vr, 1.0, .82))
rr = np.floor(Y * 14).astype(int); off = np.random.default_rng(28).random(14)[rr % 14]  # 21 shingle, slate
uu = (X * 12 + off) % 12; cc = np.floor(uu).astype(int); vr = Y * 14 - rr
ident = np.random.default_rng(29).random((14, 12))[rr % 14, cc]
gapx = np.clip(np.minimum(uu - cc, 1 - (uu - cc)) * 14, 0, 1)
L.append(layer((1 + .4 * (ident - .5)) * (.55 + .45 * gapx) * (1 - .4 * np.clip(1 - vr * 6, 0, 1)) * (1 + .05 * noise(128, 2, .7, 30)), 1.6 * gapx + 2.2 * vr, 1.0, .85))
u = X * 5 - np.floor(X * 5)  # 22 standing seam metal
seam = np.exp(-((u - .5) / .03) ** 2)
L.append(layer(1 - .12 * seam + .03 * noise(3, 5, .6, 31), 5 * seam, 1.0, .42))
L.append(layer(1 + .05 * noise(4, 5, .6, 32) + .04 * noise(64, 3, .7, 33) - .10 * (np.abs(Y * 4 - np.round(Y * 4)) < .006), .25 * noise(96, 3, .7, 33), 1.0, .85))  # 23 concrete
h, who, on = rubble(8, 13, .0045, 34)  # 24 rubble: grey fieldstone in pale mortar
f = noise(64, 3, .7, 35)[..., None]
L.append(layer(dye(who, .5, 36) * (.92 + .07 * f + .05 * noise(9, 4, .6, 37)[..., None]) * on[..., None] + np.array([1.20, 1.17, 1.10]) * (1 + .05 * f) * (1 - on[..., None]), 5 * h + .35 * f[..., 0], 1.1, .9))
h, who, on = courses(24, .085, .0014, 44)  # 25 dry stone, 3.2 m of it: slabs laid flat, black between them, and lichen
f, lichen = noise(64, 4, .7, 45)[..., None], np.clip(noise(20, 4, .7, 46) * 1.2 - 1.1, 0, 1)[..., None]
face = dye(who, .62, 47) * np.array([1.04, 1.0, .93]) * (1 + .10 * f + .07 * noise(5, 4, .6, 48)[..., None])
face = face * (1 - .45 * lichen) + np.array([1.5, 1.5, 1.3]) * .45 * lichen
L.append(layer(face * (.14 + .86 * on[..., None]) * (.70 + .30 * h[..., None]) * (.8 + .4 * ((who * 7.3) % 1))[..., None], 5 * h + 3 * who * on + .5 * f[..., 0], 1.3, .95))

old = [OUT / "albedo.webp", OUT / "relief.webp"]
A, R = (np.zeros((-(-len(L) // 6) * N, 6 * N, 3), np.uint8) for _ in old)
for f, new in zip(old, (A, R)):
    if f.exists():
        was = np.array(Image.open(f).convert("RGB"))
        new[:len(was)] = was[:len(new)]
for q, made in enumerate(L):
    if made is None:
        continue
    t, nx, ny, ro = made
    r, c = q // 6, q % 6
    t = t / t.mean((0, 1), keepdims=True)
    s = np.s_[r * N:(r + 1) * N, c * N:(c + 1) * N]
    A[s] = np.clip(np.sqrt(np.clip(t, 0, 4) / 4) * 255, 0, 255)
    R[s] = np.clip(np.stack([nx * .5 + .5, ny * .5 + .5, ro], -1) * 255, 0, 255)
OUT.mkdir(parents=True, exist_ok=True)
Image.fromarray(A).save(OUT / "albedo.webp", quality=84, method=6)
Image.fromarray(R).save(OUT / "relief.webp", quality=86, method=6)
print(len(L), [f.stat().st_size for f in OUT.iterdir()])
