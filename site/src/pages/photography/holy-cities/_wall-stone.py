# The Western Wall's stone, taken from Jack's photographs of it: the generator for _wall-stone-a.webp and
# _wall-stone-b.webp (the fine relief _wall-glsl.ts lights) and for the numbers in _wall-stone.ts (colour ramps, the
# sizes of the dark slits, how rough each kind of face is). Run from the repository's root, numpy and Pillow only:
#
#   python3 site/src/pages/photography/holy-cities/_wall-stone.py            # writes the two textures, prints the numbers
#   python3 site/src/pages/photography/holy-cities/_wall-stone.py --check <dir>   # also writes the patches and results as PNGs
#
# What it does. From the site's own 2200 px renditions it cuts patches of bare stone (no person, no paper):
#   A  jerusalem-20250207-004 (the soldier): the tan dressed face above his head, pebbled like orange peel
#   G  the same stone's top third: grey, stained, cut by dark vertical slits
#   C  the same frame low down, by his hip: the browner stone where the Wall is touched
#   B  jerusalem-20250207-002 (the hand on the Wall): the rough face over the man's head, weathered back
#   P  jerusalem-20250207-003 (three men): the pale stone higher up, and the plants hanging from its joints
#   S  jerusalem-20250209-004 (the prayer shawl): the stone in shade
# Each patch is brought to the scale the page draws at 2x (PX_PER_M below; the frames are about twice as fine) and
# its light and dark are split from its slow changes of tone (a 7 cm blur). A texture 1024 px square that repeats
# without a seam is then synthesised with the same statistics, after Heeger and Bergen (1995): start from noise, and
# in turn give it the patch's histogram and give each of its bands (six octaves by four directions, cut in the
# Fourier plane) the histogram of the patch's same band. No pixel of a photograph is copied; a texture made this way
# has the photograph's grain, its sizes and its lean, and none of its particulars. It is modelled, not measured.
# The page reads a texture's value as both tone and relief (dark is deep, which is how soft light draws stone).
#
# Heeger, D. J. and Bergen, J. R., "Pyramid-based texture analysis/synthesis", SIGGRAPH 1995,
# https://www.cns.nyu.edu/heegerlab/content/publications/Heeger-siggraph95.pdf
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).parent
PHOTOS = HERE.parents[3] / 'public' / 'photos'
PX_PER_M = 667.0  # device px per metre of Wall at 2000x1200 CSS px, 2x (the window is 3.6 m of Wall tall)
N = 1024  # the texture's side: 1.54 m of stone

# patch: (photograph, box in the 2200 px rendition, the rendition's px per metre of Wall at that place)
# The scales are read off the frames: the soldier, about 1.75 m, stands 2,200 px tall; a palm 9 cm across is 135 px.
PATCHES = {
    'A': ('jerusalem-20250207-004', (1120, 650, 2040, 950), 1250.0),
    'G': ('jerusalem-20250207-004', (1150, 290, 2000, 520), 1250.0),
    'C': ('jerusalem-20250207-004', (0, 1850, 620, 2650), 1250.0),
    'B': ('jerusalem-20250207-002', (720, 30, 2100, 400), 1500.0),
    'B2': ('jerusalem-20250207-002', (330, 600, 1200, 1070), 1500.0),
    'P': ('jerusalem-20250207-003', (1000, 620, 1900, 1150), 700.0),
    'S': ('jerusalem-20250209-004', (0, 300, 620, 1400), 1100.0),
    'plant': ('jerusalem-20250207-003', (1340, 180, 1700, 640), 700.0),
}


def load(name):
    pid, box, ppm = PATCHES[name]
    im = Image.open(PHOTOS / pid / '2200.webp').convert('RGB').crop(box)
    return im, ppm


def luma(rgb):
    return rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722


def blur(a, sigma):
    """Gaussian blur of a mirrored copy, so a patch's edges do not wrap."""
    h, w = a.shape
    m = np.block([[a, a[:, ::-1]], [a[::-1], a[::-1, ::-1]]])
    fy = np.fft.fftfreq(2 * h)[:, None]
    fx = np.fft.fftfreq(2 * w)[None, :]
    g = np.exp(-2 * (np.pi * sigma) ** 2 * (fx * fx + fy * fy))
    return np.real(np.fft.ifft2(np.fft.fft2(m) * g))[:h, :w]


def detail(name):
    """A patch at the page's scale: its tone divided by its slow changes, minus one."""
    im, ppm = load(name)
    k = PX_PER_M / ppm
    im = im.resize((max(8, round(im.width * k)), max(8, round(im.height * k))), Image.LANCZOS)
    y = luma(np.asarray(im, dtype=np.float64) / 255.0)
    return y / blur(y, 0.07 * PX_PER_M) - 1.0


def bands(shape):
    """Filters in the Fourier plane that sum to one: a low residue, six octaves by four directions, a high residue."""
    h, w = shape
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.fftfreq(w)[None, :]
    r = np.sqrt(fx * fx + fy * fy)
    th = np.arctan2(fy, fx)
    lr = np.log2(np.maximum(r, 1e-9) / 0.5)  # 0 at Nyquist, -1 an octave down
    out = []
    radial = []
    for k in range(6):
        radial.append(np.where(np.abs(lr + k + 0.5) < 1.0, np.cos(np.pi / 2 * (lr + k + 0.5)) ** 2, 0.0))
    low = np.where(lr < -6.5, 1.0, np.where(lr < -5.5, np.sin(np.pi / 2 * (lr + 5.5)) ** 2, 0.0))
    high = np.where(lr > 0.5, 1.0, np.where(lr > -0.5, np.sin(np.pi / 2 * (lr + 0.5)) ** 2, 0.0))
    for rad in radial:
        for o in range(4):
            out.append(rad * np.cos(th - o * np.pi / 4) ** 2 / 2.0)
    out.append(low)
    out.append(high)
    return out


def split(a, filt):
    f = np.fft.fft2(a)
    return [np.real(np.fft.ifft2(f * g)) for g in filt]


def match(a, ref_sorted):
    """Give a the histogram of ref."""
    flat = a.ravel()
    order = np.argsort(flat, kind='stable')
    q = (np.arange(flat.size) + 0.5) / flat.size
    vals = np.interp(q, (np.arange(ref_sorted.size) + 0.5) / ref_sorted.size, ref_sorted)
    out = np.empty_like(flat)
    out[order] = vals
    return out.reshape(a.shape)


def synth(src, seed, iters=7):
    h, w = src.shape
    mir = np.block([[src, src[:, ::-1]], [src[::-1], src[::-1, ::-1]]])
    ref_bands = [np.sort(b.ravel()) for b in split(mir, bands(mir.shape))]
    ref = np.sort(src.ravel())
    rng = np.random.default_rng(seed)
    out = rng.standard_normal((N, N))
    filt = bands((N, N))
    for _ in range(iters):
        out = match(out, ref)
        out = sum(match(b, rb) for b, rb in zip(split(out, filt), ref_bands))
    return match(out, ref)


def ramp(name, qs=(0.03, 0.2, 0.5, 0.8, 0.97)):
    """The patch's colours from its darkest to its lightest: mean sRGB of the pixels round each quantile of tone."""
    im, _ = load(name)
    a = np.asarray(im, dtype=np.float64).reshape(-1, 3)
    y = luma(a)
    order = np.argsort(y)
    out = []
    for q in qs:
        i = int(q * (y.size - 1))
        lo, hi = max(0, i - y.size // 40), min(y.size, i + y.size // 40 + 1)
        out.append([round(v) for v in a[order[lo:hi]].mean(axis=0)])
    return out


def runs(mask, axis):
    """Lengths of the runs of True along an axis."""
    m = np.moveaxis(mask, axis, 0)
    pad = np.zeros((1,) + m.shape[1:], dtype=bool)
    d = np.diff(np.concatenate([pad, m, pad]).astype(np.int8), axis=0)
    out = []
    for j in range(m.shape[1]):
        s = np.flatnonzero(d[:, j] == 1)
        e = np.flatnonzero(d[:, j] == -1)
        out.extend(e - s)
    return np.asarray(out)


def main():
    check = Path(sys.argv[sys.argv.index('--check') + 1]) if '--check' in sys.argv else None
    print('colour ramps (sRGB at the 3rd, 20th, 50th, 80th and 97th percentile of tone):')
    for n in ('A', 'G', 'C', 'B', 'B2', 'P', 'S', 'plant'):
        print(f'  {n:5s}', ramp(n))
    for n in ('A', 'G', 'C', 'B', 'P'):
        d = detail(n)
        fine = d - (blur(d + 1, 0.01 * PX_PER_M) - 1)
        print(f'  {n}: rms of tone about its 7 cm mean {d.std():.3f}; of that, finer than 1 cm {fine.std():.3f}; 1st and 99th percentile {np.percentile(d, 1):+.2f} {np.percentile(d, 99):+.2f}')
    # the slits: the darkest pixels of the stained top of the soldier's stone, as runs down and across
    g = detail('G')
    dark = g < -0.22
    down, across = runs(dark, 0), runs(dark, 1)
    mm = 1000.0 / PX_PER_M
    print(f'slits in G (tone under 78% of its surroundings): {dark.mean() * 100:.1f}% of the face; widths median {np.median(across) * mm:.1f} mm, 90th percentile {np.percentile(across, 90) * mm:.1f} mm; lengths median {np.median(down) * mm:.1f} mm, 90th {np.percentile(down, 90) * mm:.1f} mm, longest {down.max() * mm:.0f} mm')
    a = detail('A')
    dark = a < -0.22
    print(f'slits in A: {dark.mean() * 100:.1f}% of the face; lengths 90th percentile {np.percentile(runs(dark, 0), 90) * mm:.1f} mm')
    # the stain: how much darker and greyer the top third is than the face below it
    ya = np.asarray(load('A')[0], dtype=np.float64).reshape(-1, 3).mean(axis=0)
    yg = np.asarray(load('G')[0], dtype=np.float64).reshape(-1, 3).mean(axis=0)
    print('stained top over clean face, mean sRGB:', [round(v) for v in yg], 'over', [round(v) for v in ya])

    for key, name, seed in (('a', 'A', 20250207), ('b', 'B', 20250208)):
        src = detail(name)
        t = synth(src, seed)
        img = np.clip(0.5 + t / 1.2, 0, 1)  # tone -0.6..+0.6 about the local mean fills the byte
        # lossless, and to 7 bits: the page differences neighbouring texels, and a lossy codec's blocks would show as a weave
        Image.fromarray(((img * 127 + 0.5).astype(np.uint8) * 2 + 1), 'L').save(HERE / f'_wall-stone-{key}.webp', lossless=True, quality=100, method=6)
        print(f'_wall-stone-{key}.webp: from {name}, rms {t.std():.3f} (patch {src.std():.3f}), {(HERE / f"_wall-stone-{key}.webp").stat().st_size // 1024} KB')
        if check:
            Image.fromarray((np.clip(0.5 + src / 1.2, 0, 1) * 255).astype(np.uint8), 'L').save(check / f'patch-{name}.png')
            Image.fromarray((img * 255).astype(np.uint8), 'L').save(check / f'synth-{name}.png')


if __name__ == '__main__':
    main()
