"""stone_tiles.py: the Rome façade's travertine as a tile, true to scale (the Rome façade lane, November 24, 2026).

Jack's ruling (docs/ideation/2026-11-24-rome-facade-no-projection.verbatim.md): his photo is the REFERENCE for the
stone, never projected onto the model. So his stone is cut out of his cover as a material: the visible faces of four of
the giant order's shafts (rome-first-20250413-001, DSC_6834, the 4096 px rendition; rows 300 to 1250, above the canopy,
where no person stands: the people are below row 1600), each unwrapped round its own axis, its light taken out, and set
side by side into one shaft's whole circumference: 360 degrees round by 12.25 m up; under it the same turned half way
round and mirrored, so the tile is 24.5 m up (a whole shaft) and repeats both ways. The
island wraps it round its columns by angle and height (materials.ts, the giant order) and lays it flat on the walls in
metres, so it is the same stone from every side and every distance; no pixel of it is tied to a place on the model.

How each shaft is taken:
  - its silhouette per row (where the shaft's plateau of light falls off at either side), fitted to two straight lines
    (the verticals converge in his frame: he looked up 11 degrees), so each row has its centre and its radius in pixels;
  - unwrapped by angle: the pixel at angle t round the axis is at centre + radius * sin(t), for |t| up to 48 degrees
    (past that the face turns away and the pixels are drawn out);
  - its light taken out: the mean over the rows at each angle, fitted by a quartic in the angle (the overcast's light on
    a cylinder is smooth round it), divided out; the stone's own streaks, narrower than that, stay;
  - its height's weather taken out: each row over its own mean, that mean smoothed over 2 m, so the tile holds no
    grey foot or pale head (the island lays those on by its shelter);
  - scaled to metres: the shaft's width in pixels against the giant order's 2.55 m across at that height.
The four are joined round the circle with a 6 degree crossfade each, top to bottom with a 0.5 m one, and stored as
each channel's ratio to the tile's own mean: R, G, B = 0.5 + (ratio - 1), so 0 to 1 holds 0.5 to 1.5 of the stone's
colour (sRGB file, read as data).

  pipeline/.venv/bin/python -I pipeline/holy_cities_stone/stone_tiles.py <out-dir> [--sheet <scratch.jpg>]
"""
import os
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
COVER = os.path.join(ROOT, "site", "public", "photos", "rome-first-20250413-001", "4096.webp")

# the shafts: a window of x round each (the 4096 px rendition) and the rows taken (from under the capital's astragal
# to above the canopy); c4 is left out (half behind c3 from his eye)
SHAFTS = {"c1": ((440, 720), (330, 1240)), "c2": ((1230, 1470), (350, 1240)), "c3": ((1710, 1960), (410, 1240)),
          "c5": ((2540, 2740), (530, 1240))}
THETA = np.radians(48)          # how far round each shaft is taken, either side of its middle
FADE_T = np.radians(6)          # the crossfade between two shafts round the circle
DIAM = 2.55                     # the shaft across at the rows taken (27.48 m order: 2.77 at the foot, 0.86 at the head)
R_NOM = 1.3                     # the radius the island maps the tile by (materials.ts SHAFT_R)
M_PER_TEXEL = 2 * np.pi * R_NOM / 512
W, H = 512, 768                 # 8.17 m round by 12.3 m up (each half: the tile is 2H, 24.5 m)
FADE_V = 32                     # texels, top to bottom (0.5 m)


def lin(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def srgb(l):
    l = np.clip(l, 0, 1)
    return np.where(l <= 0.0031308, l * 12.92, 1.055 * l ** (1 / 2.4) - 0.055)


def silhouette(L, xs, ys):
    """Each row's left and right edge of the shaft's plateau, fitted to straight lines over the rows."""
    x0, x1 = xs
    rows, left, right = [], [], []
    for y in range(ys[0], ys[1], 4):
        p = ndimage.median_filter(np.median(L[y:y + 8, x0:x1], axis=0), 5)
        mid = len(p) // 2
        top = np.percentile(p[mid - 30: mid + 30], 70)
        on = p > 0.72 * top
        # the run of `on` through the window's middle
        a = mid
        while a > 0 and on[a - 1]:
            a -= 1
        b = mid
        while b < len(p) - 1 and on[b + 1]:
            b += 1
        if b - a > 60:
            rows.append(y + 4)
            left.append(x0 + a)
            right.append(x0 + b)
    rows, left, right = map(np.array, (rows, left, right))
    fl = np.polyfit(rows, left, 1)
    fr = np.polyfit(rows, right, 1)
    # one refit without the rows more than 4 px off (a balcony's rail, a moulding's shadow at the edge)
    kl = np.abs(np.polyval(fl, rows) - left) < 4
    kr = np.abs(np.polyval(fr, rows) - right) < 4
    return np.polyfit(rows[kl], left[kl], 1), np.polyfit(rows[kr], right[kr], 1)


def unwrap(img, L, name):
    xs, ys = SHAFTS[name]
    fl, fr = silhouette(L, xs, ys)
    y = np.arange(ys[0], ys[1], dtype=np.float32)
    xl, xr = np.polyval(fl, y), np.polyval(fr, y)
    c, r = (xl + xr) / 2, (xr - xl) / 2
    ppm = float(np.mean(2 * r) / DIAM)                      # pixels a metre
    # the rows resampled to the tile's texel, the angles to its texel at R_NOM
    n_t = int(round(2 * THETA * R_NOM / M_PER_TEXEL))
    t = np.linspace(-THETA, THETA, n_t)
    n_y = int((ys[1] - ys[0]) / ppm / M_PER_TEXEL)
    yy = ys[0] + np.arange(n_y) * M_PER_TEXEL * ppm
    ci, ri = np.interp(yy, y, c), np.interp(yy, y, r)
    X = ci[:, None] + ri[:, None] * np.sin(t)[None, :]
    Y = np.repeat(yy[:, None], n_t, 1)
    out = np.stack([ndimage.map_coordinates(img[..., k], [Y, X], order=3, mode="nearest") for k in range(3)], -1)
    out = np.clip(out, 1e-4, None)
    # the light round the shaft: a quartic in the angle through the rows' mean, divided out
    prof = out.mean(0)
    for k in range(3):
        f = np.polyfit(t, prof[:, k], 4)
        out[..., k] /= np.polyval(f, t)[None, :]
    # the height's weather: each row over its smoothed mean
    rowm = ndimage.gaussian_filter1d(out.mean(1), 2.0 / M_PER_TEXEL, axis=0, mode="nearest")
    out /= rowm[:, None, :]
    print(f"{name}: {len(y)} rows, {ppm:.1f} px/m ({100 / ppm:.2f} cm/px), radius {r.mean():.0f} px, "
          f"tile {out.shape[1]} x {out.shape[0]} texels", file=sys.stderr)
    return out


FINE_N, FINE_M = 256, 0.64      # the fine tile: texels, metres (2.5 mm a texel)


def periodic_noise(n, sx, sy, rng):
    """White noise filtered in the frequency domain (so it repeats exactly): Gaussian lobes sx, sy texels across."""
    f = np.fft.fft2(rng.standard_normal((n, n)))
    ky, kx = np.meshgrid(np.fft.fftfreq(n), np.fft.fftfreq(n), indexing="ij")
    g = np.exp(-2 * (np.pi ** 2) * ((kx * sx) ** 2 + (ky * sy) ** 2))
    a = np.real(np.fft.ifft2(f * g))
    return a / a.std()


def fine_tile(path):
    """What his cover cannot hold, under its 1.6 cm a pixel, drawn for the close views (a column's base from 2 m): the
    travertine's pores, small voids lying along its bedding (2 to 25 mm long, a third to a fifth as high), many in some
    beds and few in others, and a faint grain between them. 0.64 m square, 2.5 mm a texel, repeating; one channel, the
    stone's colour over its mean as 0.5 + (ratio - 1). ESTIMATED: the sizes and the density are travertine's in general,
    set by eye beside his shafts at 1:1, not measured."""
    rng = np.random.default_rng(1612)
    n = FINE_N
    grain = 0.025 * periodic_noise(n, 3.0, 1.2, rng) + 0.015 * periodic_noise(n, 1.0, 0.6, rng)
    beds = periodic_noise(n, 40, 2.5, rng)            # which beds hold many pores
    ratio = 1 + grain
    yy, xx = np.mgrid[0:n, 0:n]
    count = 0
    for _ in range(2600):
        cx, cy = rng.uniform(0, n), rng.uniform(0, n)
        if rng.uniform() > 1 / (1 + np.exp(-1.8 * beds[int(cy) % n, int(cx) % n] + 0.6)):
            continue
        L = 0.8 + 9 * rng.uniform() ** 2.5               # half-length, texels
        h = max(0.35, L * rng.uniform(0.2, 0.35))
        depth = rng.uniform(0.18, 0.42)
        dx = (xx - cx + n / 2) % n - n / 2
        dy = (yy - cy + n / 2) % n - n / 2
        e = (dx / L) ** 2 + (dy / h) ** 2
        ratio *= 1 - depth * np.clip(1.2 - e, 0, 1) ** 1.5 / 1.2 ** 1.5
        count += 1
    ratio /= ratio.mean()
    enc = np.clip(0.5 + (ratio - 1), 0, 1)
    g = (enc * 255 + 0.5).astype(np.uint8)
    Image.fromarray(np.dstack([g, g, g])).save(path, quality=90, method=6)
    print(f"{path} {os.path.getsize(path)} bytes; {count} pores; ratio p1/p99 {np.percentile(ratio, 1):.3f} "
          f"{np.percentile(ratio, 99):.3f}", file=sys.stderr)


def main():
    outdir = sys.argv[1]
    sheet = sys.argv[sys.argv.index("--sheet") + 1] if "--sheet" in sys.argv else None
    im = np.asarray(Image.open(COVER).convert("RGB")).astype(np.float32) / 255
    if im.shape[:2] != (2301, 4096):
        raise SystemExit(f"stone_tiles: the cover is {im.shape}")
    img = lin(im)
    L = img @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    strips = [unwrap(img, L, n) for n in ("c1", "c2", "c3", "c5")]
    # each strip's own mean colour taken out, so no shaft stands paler than the next
    strips = [s / s.reshape(-1, 3).mean(0) for s in strips]
    # the lower H + FADE_V rows of each (the most rows every strip has)
    need = H + FADE_V
    short = min(s.shape[0] for s in strips)
    if short < need:
        raise SystemExit(f"stone_tiles: a strip has {short} rows, {need} needed")
    strips = [s[-need:] for s in strips]
    # round the circle: each strip's first nf columns crossfaded over the run so far's last nf, then the run's end over
    # its own start, so it closes
    nf = int(round(FADE_T * R_NOM / M_PER_TEXEL))
    ramp = np.linspace(0, 1, nf)[None, :, None]
    row = strips[0]
    for s in strips[1:]:
        row = np.concatenate([row[:, :-nf], row[:, -nf:] * (1 - ramp) + s[:, :nf] * ramp, s[:, nf:]], 1)
    row = np.concatenate([row[:, -nf:] * (1 - ramp) + row[:, :nf] * ramp, row[:, nf:-nf]], 1)
    total = row.shape[1]
    # to W round (a plain resample: the strips' sum is within a few texels of the circumference)
    row = np.stack([ndimage.zoom(row[..., k], (1, W / total), order=3) for k in range(3)], -1)
    # twice as tall: under the strips, the same turned half way round and mirrored (no shaft shows its 12 m twice);
    # each half's last FADE_V rows crossfaded over the next one's first, the second's over the first's, then cut
    second = np.roll(row[:, ::-1], W // 2, axis=1)
    rv = np.linspace(0, 1, FADE_V)[:, None, None]
    a, b = row, second
    top = a[:H].copy()
    top[:FADE_V] = b[H:] * (1 - rv) + a[:FADE_V] * rv
    bot = b[:H].copy()
    bot[:FADE_V] = a[H:] * (1 - rv) + b[:FADE_V] * rv
    tile = np.concatenate([top, bot], 0)
    tile /= tile.reshape(-1, 3).mean(0)
    st = tile.reshape(-1, 3)
    print(f"tile {W} x {2 * H} ({W * M_PER_TEXEL:.2f} m round at r {R_NOM}, {2 * H * M_PER_TEXEL:.2f} m up, "
          f"{100 * M_PER_TEXEL:.2f} cm a texel); ratio p1/p50/p99 {np.percentile(st, 1, 0).round(3)} "
          f"{np.percentile(st, 50, 0).round(3)} {np.percentile(st, 99, 0).round(3)}", file=sys.stderr)
    enc = np.clip(0.5 + (tile - 1), 0, 1)
    os.makedirs(outdir, exist_ok=True)
    path = os.path.join(outdir, "stone-shaft.webp")
    Image.fromarray((enc * 255 + 0.5).astype(np.uint8)).save(path, quality=88, method=6)
    print(path, os.path.getsize(path), "bytes", file=sys.stderr)
    fine_tile(os.path.join(outdir, "stone-fine.webp"))
    if sheet:
        # for looking: the tile twice each way, at a stone colour
        base = np.array([0.53, 0.50, 0.47])
        v = srgb(np.tile(tile, (2, 2, 1)) * base)
        Image.fromarray((v * 255).astype(np.uint8)).save(sheet, quality=92)


if __name__ == "__main__":
    main()
