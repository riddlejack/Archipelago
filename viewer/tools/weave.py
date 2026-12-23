"""Work out how falling water comes apart, and save it for the viewer: public/falls.webp (read by src/falls-weave.ts).

A handful of water let go together keeps together, so the pattern is kept by when it was let go (up) and where along the lip
(across), one picture for each age. A rope breaks into clumps, a clump into fingers. Each finger has a sharp front, where the
air it meets strips it, and a veil behind that widens and thins; heavy ones run ahead of light ones; the finest of it is spray.
    python tools/weave.py [--look OUT.png]"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

W, H, AGES, OLDEST, EASE = 256, 320, 16, 4.4, .62  # the viewer has the same numbers
ACROSS, SPAN = 14.0, 2.8  # metres, seconds
PX, PY = W / ACROSS, H / SPAN
R = np.random.default_rng(12)


def noise(sx, sy):
    """Tiling noise, smooth over sx by sy pixels, mean 0 and rms 1."""
    n = ndimage.gaussian_filter(R.standard_normal((H, W)), (sy, sx), mode="wrap")
    return n / n.std()


def fingers(n=430):
    """Clumps, each a few fingers beside one another whose fronts lie on a bow; light ones by the hundred, a few that are heavy."""
    out = []
    for _ in range(n):
        u, t, m, b = R.random() * ACROSS, R.random() * SPAN, .3 + 1.9 * R.random() ** 3.2, .1 + .8 * R.random()
        wide = .22 + .42 * m * (.6 + .8 * R.random())
        for _ in range(2 + int(5 * R.random() * (.5 + m))):
            x = R.normal() * .55
            out.append((u, t, m * (.35 + .9 * R.random()), b + .25 * R.random(), x * wide, .07 * x * x + .05 * R.normal(), wide * (.16 + .30 * R.random()), R.random()))
    return np.array(out)


def one(age, F):
    D, M = np.zeros((H, W)), np.zeros((H, W))
    for u, t, m, b, dx, dt, w, k in F:
        broke, old = np.clip((age - b) / .5, 0, 1), max(0, age - b)
        whole = 1 - broke
        x0 = (u + dx * (1 + .35 * old)) * PX
        L = (.03 + .10 * k * k + .035 * min(old, 2.4) + .13 * whole) * PY
        y0 = (t + dt * broke * (.6 + .5 * old) - (m - .6) * .07 * old) * PY - whole * L * .8
        s, wp = (.007 + .1 * whole) * PY, w * (1 + .22 * old) * PX
        bow = (.030 * w / .25 + .008 * old) * broke * PY
        rx, a, z = int(np.ceil(wp * 3.2)), int(np.ceil(s * 2)), int(np.ceil(min(L * 3.5, H * .7)))
        i, j = np.arange(-rx, rx + 1), np.arange(-a, z + 1)
        X = ((np.floor(x0) + i + .5 - x0) / wp)[None]
        Y = (np.floor(y0) + j + .5 - y0)[:, None] - bow * X * X
        back = np.clip(Y / L, 0, None)
        g = 1 + 1.1 * broke * back ** .7
        v = np.where(Y < 0, np.exp(-(np.minimum(Y, 0) / s) ** 2), np.exp(-back)) * np.exp(-(X / g) ** 2) / g * m * (1.15 - .13 * old)
        jj, ii = (int(np.floor(y0)) + j) % H, (int(np.floor(x0)) + i) % W
        np.add.at(D, (jj[:, None], ii[None]), v)
        np.add.at(M, (jj[:, None], ii[None]), v * back)
    return D, M


def main():
    F = fingers()
    # what tears it: eddies of the air, wider and stronger with age; and threads long in time
    wu, wt = noise(5, 9) + .6 * noise(2, 4) + .35 * noise(1, 1.6), noise(6, 6) + .7 * noise(2.2, 2.5) + .5 * noise(1, 1)
    thread = noise(.8, 11) + .7 * noise(1.8, 22) + .5 * noise(.6, 4)
    yy, xx = np.mgrid[:H, :W]
    # a few of its layers hang together over metres: it comes in pulses
    pulse = .75 * noise(16, 26) + .5 * noise(34, 14)
    sheets = []
    for s in range(AGES):
        age = OLDEST * (s / (AGES - 1)) ** (1 / EASE)
        D, M = one(age, F)
        k = min(1, age / 1.6)
        at = [yy + wt * (.5 + 3.2 * k), xx + wu * (.3 + 1.7 * k)]
        D, M = (ndimage.map_coordinates(a, at, order=1, mode="grid-wrap") for a in (D, M))
        D *= np.exp(.30 * pulse) * np.clip(1 + (.42 * np.exp(-age / 3) + .10) * thread, .1, 3)
        dense = 1 - np.exp(-.34 * np.clip(D - .08, 0, None))
        spray = 1 - np.exp(-(.34 * ndimage.gaussian_filter(M, 1, mode="wrap") + .06 * D) * min(1, age / 1.4) - .05 * age)
        h = ndimage.gaussian_filter(1 - np.exp(-.9 * D), .8, mode="wrap")
        du, dt = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
        sheets.append([np.clip(a, 0, 1) for a in (dense, spray, .5 + 2.2 * du, .5 + 2.2 * dt)])
    S = (np.array(sheets) * 255 + .5).astype(np.uint8)  # age, kind, up, across
    # one grey picture, the kinds beside one another and the ages below one another
    Image.fromarray(np.concatenate([S[:, c].reshape(-1, W) for c in range(4)], 1)).save(Path(__file__).parents[1] / "public" / "falls.webp", quality=76, method=6)
    if "--look" in sys.argv:
        Image.fromarray(np.concatenate([np.concatenate([S[s, 0, ::-1], S[s, 1, ::-1]], 0) for s in (0, 2, 5, 8, 11, 15)], 1)).save(sys.argv[sys.argv.index("--look") + 1])


if __name__ == "__main__":
    main()
