"""Work out how falling water comes apart, and save it for the viewer: public/falls.webp (read by src/falls-weave.ts).

A handful of water let go together keeps together, so the pattern is kept by when it was let go (up) and where along the lip
(across), one picture for each age. What falls are lumps, each some dozen balls with a full head and a tail, and most of them
come down the same few columns. The nearest ball hides the rest, eddies tear the edges, and each place is as bright as it
stands out from what is about it. Beside the lip all of it is drawn out into strands, and a second or two on it is lumps of
half a metre and more, as tall in seconds as their size over the speed they have by then.
    python tools/weave.py [--look OUT.jpg]"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

W, H, AGES, OLDEST, EASE = 256, 448, 12, 4.4, .62  # the viewer has the same numbers
ACROSS, SPAN = 16.0, 1.12  # metres, seconds
COLUMNS = 15
R = np.random.default_rng(12)


def speed(age):
    """Metres a second, that long after the lip: big drops in clumps come near thirty."""
    return 30 * np.tanh(9.81 * age / 30) + 1.2


def noise(sx, sy):
    """Tiling noise, smooth over sx by sy pixels, mean 0 and rms 1."""
    n = ndimage.gaussian_filter(R.standard_normal((H, W)), (sy, sx), mode="wrap")
    return n / n.std()


def clumps(n=460):
    """Every ball of every lump: the lump's place, its size, how near it hangs and when it breaks, then the ball's own place and radius in it."""
    out, rows = [], np.cumsum(R.uniform(.5, 1.5, COLUMNS))
    rows *= ACROSS / rows[-1]
    rich = R.uniform(.3, 1, COLUMNS)
    rich /= rich.sum()
    for _ in range(n):
        u = rows[R.choice(COLUMNS, p=rich)] + R.normal() * .22 if R.random() < .75 else R.random() * ACROSS
        t, size, z, b = R.random() * SPAN, .30 + .85 * R.random() ** 2.6, R.random(), .2 + .6 * R.random()
        for _ in range(5 + int(12 * size)):
            x, tail = np.clip(R.normal() * .42, -1, 1), R.exponential(.75)
            out.append((u, t, size, z, b, x, abs(x) ** 1.3 + tail + .15 * R.normal(), (.17 + .26 * R.random()) * np.exp(-.30 * tail) * size ** .7))
    return np.array(out)


def one(age, C):
    """How far out it stands, everywhere, at that age; with the pixels a metre has each way, and how drawn out it all is."""
    PX, PY = W / ACROSS, H / SPAN / speed(age)
    h, long = np.zeros((H, W)), 3 + 5 * np.exp(-age / .6)
    for u, t, size, z, b, x, y, r in C:
        o = np.clip((age - b) / .9, 0, 1)
        rr = r * (1.25 - .35 * o) * (1 - .05 * max(0, age - 1.5))
        cx = (u + x * size * (.45 + .55 * o + .16 * max(0, age - 1))) * PX
        cy = t / SPAN * H + (y * size * (.5 + .75 * o) * long * .8 - .175 * size * max(0, age - .5)) * PY
        ax, ay = rr * PX, rr * long * PY
        i, j = np.arange(int(np.floor(cx - ax)), int(np.ceil(cx + ax)) + 1), np.arange(int(np.floor(cy - ay)), int(np.ceil(cy + ay)) + 1)[:H]
        q = 1 - ((i + .5 - cx) / ax)[None] ** 2 - ((j + .5 - cy) / ay)[:, None] ** 2
        p = np.where(q > 0, (.12 + .30 * z + np.sqrt(np.maximum(q, 0)) * rr * 1.5) * np.minimum(1, q * 3 + .35), 0)
        at = np.ix_(j % H, i % W)
        h[at] = np.maximum(h[at], p)
    return h, PX, PY, long


def main():
    C = clumps()
    wu, wt = (.7 * noise(1.1, H / W) + .6 * noise(2.6, 3) for _ in range(2))
    grain, (yy, xx), sheets = noise(.7, .8), np.mgrid[:H, :W], []
    for s in range(AGES):
        age = OLDEST * (s / (AGES - 1)) ** (1 / EASE)
        h, PX, PY, long = one(age, C)
        k = min(1, age / 1.2)
        h = ndimage.map_coordinates(h, [yy + wt * (.3 + 1.6 * k) * min(PY * long / 16, 3), xx + wu * (.3 + .75 * k)], order=1, mode="grid-wrap")
        h = np.maximum(0, h + .012 * grain * (h > 0))
        soft = lambda a, m: ndimage.gaussian_filter(a, (min(m * PY * long, H / 3), m * PX), mode="wrap")  # over m metres
        cover, hs = np.clip(soft(np.clip((h - .05) / .16, 0, 1), .05), 0, 1), soft(h, .055)
        up = (np.roll(hs, -1, 0) - np.roll(hs, 1, 0)) / 2 * PY * long
        out = .5 + .95 * (hs - .5 * soft(h, .18) - .5 * soft(h, .6)) - .05 * up
        spray = soft(cover, .7) * (.25 + .75 * min(1, age / 2.2))
        q = soft(h, .06)
        sheets.append([np.clip(a, 0, 1) for a in (cover, spray, out, .5 + .11 * PX * (np.roll(q, -1, 1) - np.roll(q, 1, 1)))])
    S = (np.array(sheets) * 255 + .5).astype(np.uint8)  # age, kind, up, across
    # one grey picture, the kinds beside one another and the ages below one another
    Image.fromarray(np.concatenate([S[:, c].reshape(-1, W) for c in range(4)], 1)).save(Path(__file__).parents[1] / "public" / "falls.webp", quality=80, method=6)
    if "--look" in sys.argv:
        Image.fromarray(np.concatenate([np.concatenate([S[s, 0, ::-1], S[s, 2, ::-1]], 0) for s in (0, 2, 4, 6, 8, 11)], 1)).save(sys.argv[sys.argv.index("--look") + 1])


if __name__ == "__main__":
    main()
