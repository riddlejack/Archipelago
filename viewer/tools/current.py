"""Work out how a stream's surface stands over its stones, and save it for the viewer: public/current.webp (read by src/current.ts).

A stone on the bed lifts and dips the water running over it, and the waves that makes stand still while the water goes through
them: long ones behind a quick stream's stones, none in a slow one. For small waves the answer is exact (Lamb, Hydrodynamics,
art. 246): each wave the bed's shape holds is answered by one of its own, by how fast the water runs across it. One bed, eight
speeds. Where a wave grows too steep it breaks, and its foam is carried on downstream.
    python tools/current.py [--look OUT.png]"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

N, TILE = 256, 14.0  # the viewer has the same numbers
SPEEDS = (.45, .75, 1.05, 1.4, 1.8, 2.3, 3.0, 4.0)  # metres a second, along +x
STEEP, G, SKIN = .9, 9.81, 7.3e-5  # the steepest a slope is kept as; gravity; surface tension over density
R = np.random.default_rng(8)


def bed(scale, many):
    """Stones on a bed of cobbles, metres high: many small, a few great. A quicker stream has carried its small ones off."""
    x = (np.arange(N) + .5) * TILE / N
    b = np.zeros((N, N))
    r = np.random.default_rng(21)
    for _ in range(many):
        a, cx, cz = .10 * scale * r.pareto(2.3) + .10 * scale, r.random() * TILE, r.random() * TILE
        a = min(a, .9)
        long = r.uniform(.8, 1.5)
        dx, dz = (np.abs(x - c) for c in (cx, cz))
        dx, dz = np.minimum(dx, TILE - dx), np.minimum(dz, TILE - dz)
        b = np.maximum(b, .62 * a * np.exp(-((dx[None] / (a * long)) ** 2 + (dz[:, None] / a) ** 2) ** 1.4))
    return b + .012 * scale * ndimage.gaussian_filter(R.standard_normal((N, N)), 2, mode="wrap") / .14


def main():
    k = 2 * np.pi * np.fft.fftfreq(N, TILE / N)
    kx, kz = np.meshgrid(k, k)
    K = np.hypot(kx, kz)
    K[0, 0] = 1
    out, shown = [], []
    for U in SPEEDS:
        deep = .16 + .10 * U  # what runs quicker is mostly deeper
        b = bed(.6 + .5 * U, int(170 + 40 * U)) * 1.35
        w = U * kx - .55j * (.5 + .5 * U)  # a little is lost to eddies, or the waves would never end
        kh = np.minimum(K * deep, 30)
        z = np.fft.fft2(b) * w**2 / (w**2 * np.cosh(kh) - (G * K + SKIN * K**3) * np.sinh(kh))
        z[0, 0] = 0
        z *= np.exp(-(K * TILE / N * .55) ** 2)
        h = np.real(np.fft.ifft2(z))
        # no wave stands higher than its trough lets it: gentle ones as they are, great ones held
        top = .45 * deep
        h = top * np.tanh(h / top)
        h = ndimage.gaussian_filter(h, .7, mode="wrap")
        sx, sz = ((np.roll(h, -1, a) - np.roll(h, 1, a)) / (2 * TILE / N) for a in (1, 0))
        # the face that looks upstream is where it topples; what it tears off goes downstream, and to the sides
        steep = np.clip((sx - .30) / .28, 0, 1) * np.clip((U - 1.15) / 1.2, 0, 1) + np.clip((-sx - .42) / .4, 0, 1) * .6 * np.clip((U - 1.2) / 1, 0, 1)
        steep = ndimage.gaussian_filter(steep, (.9, .6), mode="wrap")
        foam, keep = np.zeros((N, N)), np.zeros(N)
        fade = np.exp(-TILE / N / (.38 * U + .15))
        for turn in range(3):
            for i in range(N):
                keep = np.maximum(ndimage.gaussian_filter1d(keep, .28, mode="wrap") * fade, steep[:, i])
                foam[:, i] = keep
        s = 1 / np.maximum(1, np.hypot(sx, sz) / STEEP)
        sx, sz = sx * s, sz * s
        print(f"{U} m/s: slope {np.sqrt((sx**2 + sz**2).mean()):.3f}, foam {foam.mean():.3f}")
        q = np.stack([.5 + .5 * sx / STEEP, .5 + .5 * sz / STEEP, foam.clip(0, 1), np.sqrt((sx**2 + sz**2) / STEEP**2)])
        out.append((q * 255 + .5).clip(0, 255).astype(np.uint8))
        shown.append(np.concatenate([out[-1][0], out[-1][2]], 0))
    S = np.array(out)  # speed, kind, down, along
    Image.fromarray(np.concatenate([S[:, c].reshape(-1, N) for c in range(4)], 1)).save(Path(__file__).parents[1] / "public" / "current.webp", quality=84, method=6)
    if "--look" in sys.argv:
        Image.fromarray(np.concatenate(shown[1:7], 1)).save(sys.argv[sys.argv.index("--look") + 1])


if __name__ == "__main__":
    main()
