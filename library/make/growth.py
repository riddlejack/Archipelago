"""What grows on bare stone, seen from above and close: moss, grown here shoot by shoot, so nobody's picture is in it.

    python library/make/growth.py            writes photocopy/library/growth/
    python library/make/growth.py --look DIR draws each size under a low sun, to judge it by

Two sizes, as for the rocks (docs/photocopy/MATERIALS.md): `cushions`, a couple of metres of carpet, and `shoots`, a hand's breadth or two."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).parent))
from stone import STEEP, pack  # noqa: E402
from stone_kit import F, Slab, lit, mix, step  # noqa: E402

OUT = Path(__file__).parents[2] / "photocopy" / "library" / "growth"
MOSS = (.088, .096, .026)


def domes(s: Slab, wide: float, uneven=.45):
    """A carpet of cushions about `wide` metres across: height as a share of 1, and a number of its own for each."""
    many = int((s.size / wide) ** 2 * 1.5)
    at, r = s.rng.random((many, 2)) * s.size, wide * np.exp(uneven * s.rng.standard_normal(many)).clip(.4, 2)
    best, who = np.full((s.n, s.n), -9, F), np.zeros((s.n, s.n), np.int32)
    wx, wy = s.warp(wide * 1.5, wide * .10, wide * .1)
    for k in range(many):
        dx, dy = ((wx - at[k, 0] + s.size / 2) % s.size) - s.size / 2, ((wy - at[k, 1] + s.size / 2) % s.size) - s.size / 2
        q = (1.15 - (dx * dx + dy * dy) / (r[k] * .8) ** 2) * (r[k] / wide) ** .5
        m = q > best
        best[m], who[m] = q[m], k
    return np.sqrt(np.maximum(best, 0) + .02), s.rng.random(many).astype(F)[who]


def shoots(size=.42):
    """Every shoot a star of narrow leaves, seen from its tip."""
    n = 2048
    s = Slab(n, size, 41)
    q = Slab(512, size, 41)
    h, own = domes(q, .055)
    up = lambda a, o=1: ndimage.zoom(a, n // 512, order=o, mode="grid-wrap", grid_mode=True).astype(F)
    base, own, dry = up(q.blur(h, .0015)) * .012, up(own, 0), up(q.noise(.16, .01, .9))
    many = 52000
    at = s.rng.random((many, 2)) * n
    i, j = at[:, 1].astype(int) % n, at[:, 0].astype(int) % n
    r = (s.rng.gamma(9, .000205, many) / s.px).clip(3.5, 17)  # its reach
    lift = base[i, j] + s.rng.random(many) ** 1.6 * .0042
    turn, arms, tone = s.rng.random(many) * 6.283, s.rng.integers(5, 8, many), s.rng.standard_normal(many) * .13 + (own[i, j] - .5) * .25
    lean = s.rng.normal(0, .5, (many, 2))
    H, T, tip = base - .004, np.zeros((n, n), F) - .6, np.zeros((n, n), F)
    w = 17
    v, u = np.mgrid[-w:w + 1, -w:w + 1].astype(F)
    rad, ang = np.hypot(u, v), np.arctan2(v, u)
    for k in np.argsort(lift):
        t = rad / r[k]
        blade = np.cos((ang - turn[k]) * arms[k] / 2) ** 2
        on = (blade > (t * 1.05) ** 1.3 * .9) & (t < 1) | (t < .22)
        y, x = np.nonzero(on)
        tt = t[y, x]
        z = lift[k] + r[k] * s.px * (.42 * np.sqrt(1.02 - tt) + (blade[y, x] - .5) * .10) + (lean[k, 0] * u[y, x] + lean[k, 1] * v[y, x]) * s.px * .35
        Y, X = (i[k] + y - w) % n, (j[k] + x - w) % n
        m = z > H[Y, X]
        Y, X = Y[m], X[m]
        H[Y, X], T[Y, X], tip[Y, X] = z[m], tone[k] + (.30 - .45 * tt[m]), 1 - tt[m]
    deep = H - ndimage.gaussian_filter(H, 14, mode="wrap")
    shade = np.exp(T) * (.55 + .45 * step(-.0032, .0012, deep))
    green, pale, rust = np.array([.070, .098, .018], F), np.array([.150, .150, .042], F), np.array([.115, .068, .026], F)
    col = mix(green, pale, step(-.2, 1.0, tip * 1.2 + dry * .45 - .35))
    col = mix(col, rust, step(.9, 1.9, dry - tip * .6) * .7) * shade[..., None]
    fold = lambda a: a.reshape(1024, 2, 1024, 2, *a.shape[2:]).mean((1, 3))
    return fold(H), fold(col)


def cushions(size=2.4):
    n = 1024
    s = Slab(n, size, 43)
    big, own = domes(s, .19)
    little, one = domes(Slab(n, size, 44), .055)
    h = s.blur(big, .012) * .038 + s.blur(little, .004) * .011 + s.noise(.02, .004, 1.2) * .0012
    dry = .6 * s.noise(.16, .01, .9)  # (nothing wider than a cushion: laid in patches, that shows where one ends)
    deep = h - s.blur(h, .035)
    tone = np.exp((own - .5) * .16 + (one - .5) * .30 + s.noise(.012, .004, 1.3) * .16) * (.45 + .55 * step(-.012, .004, deep))
    col = mix(np.array([.072, .092, .019], F), np.array([.130, .120, .038], F), step(-.8, 1.2, dry + (own - .5) * .5 + (one - .5) * .5))
    col = mix(col, np.array([.110, .070, .028], F), step(1.0, 2.0, -dry + (one - .5)) * .6) * tone[..., None]
    return h, col


KINDS = {"moss": dict(name="moss on wet rock", of=["moss"], colour=MOSS, rough=.97, sizes=((2.4, cushions), (.42, shoots)))}


def main(look: Path | None):
    from PIL import Image
    kinds = []
    for name, k in KINDS.items():
        sizes = []
        for i, (metres, make) in enumerate(k["sizes"]):
            h, col = make(metres)
            col = (col * np.array(k["colour"], F) / col.mean((0, 1))).clip(.004, .95)  # it averages what it is said to
            s = Slab(1024, metres, 1)
            colour, relief, depth, level = pack(s, h, col, k["colour"])
            if look:
                Image.fromarray(lit(s, h, col, exposure=2.2)).save(look / f"{name}-{i}.jpg", quality=92)
                print(name, metres, depth, flush=True)
                continue
            files = dict(colour=f"{name}-{i}.webp", relief=f"{name}-{i}-relief.webp")
            Image.fromarray(colour).save(OUT / files["colour"], quality=80, method=6)
            Image.fromarray(relief).save(OUT / files["relief"], quality=78, method=6)
            sizes.append(dict(metres=metres, of="grown", depth=depth, level=level, files=files, bytes=sum((OUT / f).stat().st_size for f in files.values())))
            print(name, metres, f"{sizes[-1]['bytes'] // 1024} KB, {depth} m deep", flush=True)
        kinds.append(dict(id=name, name=k["name"], **{"for": k["of"]}, colour=list(k["colour"]), rough=k["rough"], turns=True, sizes=sizes))
    if not look:
        (OUT / "growth.json").write_text(json.dumps(dict(steep=STEEP, licence="CC0 1.0", kinds=kinds), indent=1) + "\n")


if __name__ == "__main__":
    look = Path(sys.argv[2]) if "--look" in sys.argv else None
    (look or OUT).mkdir(parents=True, exist_ok=True)
    main(look)
