"""Sand to sea island: the wind-ripple tile the dune material reads.

    pipeline/.venv/bin/python -m pipeline.island_sand_to_sea_ripples [--size 1024] [--waves 26] [--out <dir>]

A tileable height field of wind ripples, grown rather than drawn: an anisotropic Swift-Hohenberg equation (stripes at
one wavelength, their wavevector held along the wind) run from noise on a periodic grid and stopped while it still has
defects, so the crests wander and fork the way they do in Jack's dune photographs (DSC_5104, DSC_5106). The stripes are
then given a ripple's section (a long windward back, a short lee face) through their local phase. No photograph is read.

Writes ripples.png (into site/public/_islands/sand-to-sea/): RGB a tangent-space normal (x downwind, y across, z up), A the height (0.5 is the mean).
The wind blows along +u. One tile holds `waves` ripples; the material decides how many metres a tile covers.
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

from . import paths

OUT = paths.PIPELINE_DIR.parent / "site" / "public" / "_islands" / "sand-to-sea"
SEED = 20250403  # the afternoon of the dune photographs


def grow(n, waves, rng, steps=300, eps=0.32, across=0.36, dt=0.45):
    """Swift-Hohenberg stripes, semi-implicit in Fourier space. Periodic, so the tile repeats without a seam."""
    k = np.fft.fftfreq(n, 1.0 / n)  # cycles per tile
    kx, ky = np.meshgrid(k, k)
    k0 = float(waves)
    q2 = (kx * kx + ky * ky) / (k0 * k0)
    # growth is fastest at |k| = k0; `across` damps any wavevector component across the wind, so crests lie across it
    lin = eps - (1.0 - q2) ** 2 - across * (ky / k0) ** 2
    u = rng.standard_normal((n, n)) * 0.08
    for _ in range(steps):
        uh = np.fft.fft2(u)
        nh = np.fft.fft2(-u * u * u)
        u = np.real(np.fft.ifft2((uh + dt * nh) / (1.0 - dt * lin)))
    return u / np.sqrt(4.0 * eps / 3.0)  # stripes of amplitude about 1


def section(u, skew=0.58):
    """A ripple's profile from the stripes' local phase: gentle rise downwind, then a short lee face."""
    n = u.shape[0]
    kx = np.fft.fftfreq(n, 1.0 / n)[None, :]
    hil = np.real(np.fft.ifft2(np.fft.fft2(u) * (-1j * np.sign(kx))))  # Hilbert transform along the wind
    amp = np.hypot(u, hil)
    phase = np.arctan2(hil, u) + np.pi / 2  # u = cos(kx) -> phase rises downwind, crest at pi/2
    prof = np.sin(phase - skew * np.sin(phase))
    env = np.clip(amp, 0.0, 1.25) / 1.25  # crests die into the forks instead of crossing them
    return prof * env


def band_noise(n, lo, hi, rng):
    """Periodic noise between two spatial frequencies (cycles per tile), unit variance."""
    k = np.fft.fftfreq(n, 1.0 / n)
    kx, ky = np.meshgrid(k, k)
    r = np.hypot(kx, ky)
    f = np.fft.fft2(rng.standard_normal((n, n))) * ((r >= lo) & (r < hi))
    out = np.real(np.fft.ifft2(f))
    return out / (out.std() + 1e-9)


def build(n=1024, waves=26):
    rng = np.random.default_rng(SEED)
    u = grow(n, waves, rng)
    h = section(u)
    # ripples are not all one height: long soft swells in their amplitude, and a little grain between them
    h *= 0.82 + 0.18 * band_noise(n, 1, 5, rng)
    h += 0.045 * band_noise(n, waves * 4, waves * 10, rng)
    h -= h.mean()
    h /= np.abs(h).max()
    return h.astype(np.float32)


def normals(h, waves, steepness=0.34):
    """Tangent-space normals. `steepness`: amplitude over wavelength, about 1/15 for wind ripples, doubled for the map
    (the material scales it back; 8 bits keep more of a steeper map)."""
    n = h.shape[0]
    lam = n / waves  # pixels per ripple
    z = h * (steepness * lam * 0.5)
    dx = (np.roll(z, -1, 1) - np.roll(z, 1, 1)) * 0.5
    dy = (np.roll(z, -1, 0) - np.roll(z, 1, 0)) * 0.5
    nz = 1.0 / np.sqrt(dx * dx + dy * dy + 1.0)
    return np.stack([-dx * nz, -dy * nz, nz], -1)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--size", type=int, default=1024)
    ap.add_argument("--waves", type=int, default=26)
    ap.add_argument("--out", type=Path, default=OUT)
    a = ap.parse_args(argv)
    h = build(a.size, a.waves)
    nrm = normals(h, a.waves)
    rgba = np.concatenate([nrm * 0.5 + 0.5, (h * 0.5 + 0.5)[..., None]], -1)
    a.out.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(rgba, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA").save(a.out / "ripples.png", optimize=True)
    (a.out / "ripples.json").write_text(json.dumps({
        "what": "Tileable wind-ripple tile for the dune sand: RGB tangent-space normal (x downwind), A height",
        "method": "anisotropic Swift-Hohenberg stripes grown from noise, skewed through their local phase; no photograph read",
        "size": a.size, "wavesPerTile": a.waves, "seed": SEED, "normalSteepness": 0.34,
    }, indent=1) + "\n", encoding="utf-8")
    print(f"ripples: {a.size} px, {a.waves} ripples a tile -> {a.out / 'ripples.png'}")


if __name__ == "__main__":
    main()
