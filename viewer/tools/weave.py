"""Work out how falling water comes apart, and save it for the viewer: public/falls.webp (read by src/falls-weave.ts).

A handful of water let go together keeps together, so the pattern is kept by when it was let go (up) and where along the lip
(across), one picture for each age. What falls are plumes, like comets: a crowd of drops with a full front, and behind it a veil
of finer drops that the air has held back. Each is a few hundred threads that begin at its front and thin out upward, and what
they hide adds up softly; nothing in it has an outline. Beside the lip all of it is drawn out into strands, and a second or
two on it is plumes a metre wide and several tall.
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


def plumes(n=230):
    """Every thread of every plume: where along the lip and when it was let go, the plume's size and when it breaks, then the thread's own place in it,
    how far its front hangs back, how long it is and how much is in it."""
    out, rows = [], np.cumsum(R.uniform(.5, 1.5, COLUMNS))
    rows *= ACROSS / rows[-1]
    rich = R.uniform(.3, 1, COLUMNS)
    rich /= rich.sum()
    for _ in range(n):
        u = rows[R.choice(COLUMNS, p=rich)] + R.normal() * .25 if R.random() < .7 else R.random() * ACROSS
        t, size, b, m = R.random() * SPAN, .28 + .75 * R.random() ** 2.2, .1 + .7 * R.random(), int(90 + 160 * R.random())
        x, lobe = R.normal(size=m) * .42, R.integers(0, 4, m)
        # its front is made of a few lobes, and falls back toward its sides
        x += (R.normal(size=4) * .35)[lobe]
        back = np.abs(x) ** 1.6 * 1.1 + (R.random(4) * .9)[lobe] + R.exponential(.55, m)
        out.append(np.column_stack([np.full(m, u), np.full(m, t), np.full(m, size), np.full(m, b), x, back, R.exponential(1.0, m) + .25, R.exponential(1.0, m) * size]))
    return np.vstack(out)


def one(age, C):
    """How much hangs there, everywhere, at that age; with the pixels a metre has each way."""
    PX, PY = W / ACROSS, H / SPAN / speed(age)
    u, t, size, b, x, back, long, much = C.T
    o = np.clip((age - b) / 1.3, 0, 1)
    draw = 2.2 + .9 * age  # the veil is held back more the longer it has fallen
    cx = (u + x * size * (.35 + .5 * o + .10 * np.maximum(0, age - 1))) * PX
    cy = t / SPAN * H + back * size * draw * o * PY
    h = np.zeros((H, W))
    freq = np.fft.rfftfreq(H) * 2 * np.pi
    metres = long * size * draw + 14 * (1 - o)  # what has not broken yet runs on up to the lip
    for lo, hi in ((0, 1), (1, 2), (2, 4), (4, 8), (8, 1e9)):
        m = (metres >= lo) & (metres < hi)
        if not m.any():
            continue
        far, bed = max(np.median(metres[m]) * PY, .6), np.zeros((H, W))
        fx, fy = np.floor(cx[m]).astype(int), np.floor(cy[m]).astype(int)
        for dx in (0, 1):
            for dy in (0, 1):
                np.add.at(bed, ((fy + dy) % H, (fx + dx) % W), much[m] * np.abs(1 - dx - (cx[m] - fx)) * np.abs(1 - dy - (cy[m] - fy)))
        # a quick front and a long tail; the finest threads are no wider than a hand
        k = 1 / (1 + 1j * freq * far) / (1 + 1j * freq * -min(far * .10, .35 * PY))
        h += ndimage.gaussian_filter1d(np.fft.irfft(np.fft.rfft(bed, axis=0) * k[:, None], H, 0), .55 + .10 * min(age, 3), 1, mode="wrap")
    return np.maximum(h, 0), PX, PY


def main():
    C = plumes()
    wu, wt = (.7 * noise(1.6, 16) + .6 * noise(4, 40) for _ in range(2))
    (yy, xx), sheets = np.mgrid[:H, :W], []
    for s in range(AGES):
        age = OLDEST * (s / (AGES - 1)) ** (1 / EASE)
        h, PX, PY = one(age, C)
        k = min(1, age / 1.5)
        h = ndimage.map_coordinates(h, [yy + wt * .5 * k * PY, xx + wu * (.2 + .7 * k)], order=1, mode="grid-wrap")
        h /= h.mean()
        soft = lambda a, m, tall=3: ndimage.gaussian_filter(a, (min(m * PY * tall, H / 3), m * PX), mode="wrap")  # over m metres
        cover = 1 - np.exp(-1.1 * h)
        out = .5 + .62 * (cover - .55 * soft(cover, .9) - .45 * cover.mean())
        spray = soft(cover, .7) * (.25 + .75 * min(1, age / 2.2))
        q = soft(cover, .08)
        sheets.append([np.clip(a, 0, 1) for a in (cover, spray, out, .5 + .055 * PX * (np.roll(q, -1, 1) - np.roll(q, 1, 1)))])
    S = (np.array(sheets) * 255 + .5).astype(np.uint8)  # age, kind, up, across
    # one grey picture, the kinds beside one another and the ages below one another
    Image.fromarray(np.concatenate([S[:, c].reshape(-1, W) for c in range(4)], 1)).save(Path(__file__).parents[1] / "public" / "falls.webp", quality=80, method=6)
    if "--look" in sys.argv:
        Image.fromarray(np.concatenate([np.concatenate([S[s, 0, ::-1], S[s, 2, ::-1]], 0) for s in (0, 2, 4, 6, 8, 11)], 1)).save(sys.argv[sys.argv.index("--look") + 1])


if __name__ == "__main__":
    main()
