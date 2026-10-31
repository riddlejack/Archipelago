"""Dominant colours per photograph: weighted k-means in OKLab.

extract_palette(sRGB PIL image) -> list of {hex, oklch, weight}, heaviest first,
3 to 6 entries (5 for any ordinary photograph), weights summing to 1.

Method (handoff section 2, step 5):

1. Box-filter a copy down to at most SAMPLE_LONG_SIDE pixels on the long side.
   Area averaging mixes colours only at edges and, unlike Lanczos, never
   overshoots past the colours present. Never upscaled.
2. Convert each pixel from sRGB to OKLab. Identical pixels are merged into one
   point carrying their count, which leaves the k-means result unchanged.
3. Weighted k-means (Lloyd) with K clusters, seeded by k-means++ from a fixed
   seed, best of N_INIT seedings by within-cluster squared error. The same
   pixels always give the same palette, so a pipeline re-run is byte-identical.
4. A swatch's weight is its cluster's share of the sampled pixels. Its hex is the
   cluster's OKLab mean converted to sRGB and clipped to the gamut; its oklch
   [L, C, h] is computed from that hex, so hex and oklch name the same colour.
   Clusters that round to the same hex, or whose share rounds to 0 at four
   decimals, are folded into their nearest neighbour.

An image with fewer than three distinct colours raises PaletteError: the schema
requires three swatches and this module never pads a palette with colours that
are not in the file.

The swatches describe the pixels of the file after sRGB conversion (the edit,
the exposure, the export), not the colours of the scene.
"""

import math
import random
from collections import Counter

from PIL import Image

K = 5
SAMPLE_LONG_SIDE = 200
N_INIT = 3
MAX_ITER = 100
SEED = 20250224
MIN_SWATCHES = 3
MAX_SWATCHES = 6
assert MIN_SWATCHES <= K <= MAX_SWATCHES, "the schema allows 3 to 6 swatches"


class PaletteError(Exception):
    pass


# --- colour conversion (Bjorn Ottosson's OKLab, sRGB D65) ---------------------

def _lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


_LIN = [_lin(i) for i in range(256)]


def _gamma(x):
    return 12.92 * x if x <= 0.0031308 else 1.055 * x ** (1 / 2.4) - 0.055


def _cbrt(v):
    return math.copysign(abs(v) ** (1 / 3), v)


def linear_to_oklab(rl, gl, bl):
    l = 0.4122214708 * rl + 0.5363325363 * gl + 0.0514459929 * bl
    m = 0.2119034982 * rl + 0.6806995451 * gl + 0.1073969566 * bl
    s = 0.0883024619 * rl + 0.2817188376 * gl + 0.6299787005 * bl
    l_, m_, s_ = _cbrt(l), _cbrt(m), _cbrt(s)
    return (
        0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
        1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
        0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
    )


def srgb8_to_oklab(r, g, b):
    return linear_to_oklab(_LIN[r], _LIN[g], _LIN[b])


def oklab_to_linear(L, a, b):
    l_ = L + 0.3963377774 * a + 0.2158037573 * b
    m_ = L - 0.1055613458 * a - 0.0638541728 * b
    s_ = L - 0.0894841775 * a - 1.2914855480 * b
    l, m, s = l_ ** 3, m_ ** 3, s_ ** 3
    return (
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
    )


def oklab_to_srgb8(L, a, b):
    """OKLab -> 8-bit sRGB, each channel clipped to [0, 255]."""
    return tuple(int(round(_gamma(min(1.0, max(0.0, c))) * 255)) for c in oklab_to_linear(L, a, b))


def srgb_to_oklch(r, g, b):
    """8-bit sRGB -> [L, C, h] rounded for content.json (h is 0 when C rounds to 0)."""
    L, a, bb = srgb8_to_oklab(r, g, b)
    C = math.hypot(a, bb)
    if round(C, 4) == 0:
        return [round(L, 4), 0.0, 0.0]
    h = math.degrees(math.atan2(bb, a)) % 360
    return [round(L, 4), round(C, 4), round(h, 2) % 360]


# --- weighted k-means ---------------------------------------------------------

def _nearest(p, centres):
    pl, pa, pb = p
    best, best_d = 0, float("inf")
    for j, (cl, ca, cb) in enumerate(centres):
        d = (pl - cl) ** 2 + (pa - ca) ** 2 + (pb - cb) ** 2
        if d < best_d:
            best, best_d = j, d
    return best, best_d


def _seed_plus_plus(points, weights, k, rng):
    """k-means++: first centre by weight, then by weight x squared distance."""
    total = sum(weights)
    r, acc, first = rng.random() * total, 0.0, len(points) - 1
    for i, w in enumerate(weights):
        acc += w
        if acc >= r:
            first = i
            break
    centres = [points[first]]
    d2 = [_nearest(p, centres)[1] for p in points]
    while len(centres) < k:
        mass = [w * d for w, d in zip(weights, d2)]
        total = sum(mass)
        if total <= 0:  # every point sits on a centre already
            break
        r, acc, pick = rng.random() * total, 0.0, None
        for i, m in enumerate(mass):
            acc += m
            if m > 0 and acc >= r:
                pick = i
                break
        if pick is None:
            pick = max(range(len(mass)), key=mass.__getitem__)
        c = points[pick]
        centres.append(c)
        cl, ca, cb = c
        for i, (pl, pa, pb) in enumerate(points):
            d = (pl - cl) ** 2 + (pa - ca) ** 2 + (pb - cb) ** 2
            if d < d2[i]:
                d2[i] = d
    return centres


def _lloyd(points, weights, centres):
    k = len(centres)
    assign = [-1] * len(points)
    for _ in range(MAX_ITER):
        changed = False
        sums = [[0.0, 0.0, 0.0, 0.0] for _ in range(k)]
        for i, p in enumerate(points):
            j, _d = _nearest(p, centres)
            if j != assign[i]:
                assign[i] = j
                changed = True
            w = weights[i]
            s = sums[j]
            s[0] += w * p[0]
            s[1] += w * p[1]
            s[2] += w * p[2]
            s[3] += w
        new = []
        for j, s in enumerate(sums):
            if s[3] > 0:
                new.append((s[0] / s[3], s[1] / s[3], s[2] / s[3]))
            else:
                # Empty cluster: restart it on the point worst served by its centre.
                far = max(
                    range(len(points)),
                    key=lambda i: weights[i] * _nearest(points[i], centres)[1],
                )
                new.append(points[far])
                changed = True
        centres = new
        if not changed:
            break
    counts = [0.0] * k
    sse = 0.0
    for i, p in enumerate(points):
        j, d = _nearest(p, centres)
        assign[i] = j
        counts[j] += weights[i]
        sse += weights[i] * d
    return centres, counts, sse


def kmeans(points, weights, k, seed=SEED, n_init=N_INIT):
    """Deterministic weighted k-means. Returns (centres, cluster weights, sse)."""
    best = None
    for run in range(n_init):
        rng = random.Random(seed + run)
        centres = _seed_plus_plus(points, weights, k, rng)
        result = _lloyd(points, weights, centres)
        if best is None or result[2] < best[2] - 1e-12:
            best = result
    return best


# --- palette ------------------------------------------------------------------

def _sample(img: Image.Image) -> Image.Image:
    im = img.convert("RGB")
    w, h = im.size
    scale = SAMPLE_LONG_SIDE / max(w, h)
    if scale < 1:
        im = im.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.Resampling.BOX)
    return im


def _fold(clusters):
    """Merge clusters that share a hex or whose share rounds to 0 into their nearest neighbour.

    clusters: list of [oklab (L, a, b), pixel count]. Returns the merged list.
    """
    clusters = [list(c) for c in clusters]
    total = sum(c[1] for c in clusters)
    while True:
        hexes = [oklab_to_srgb8(*c[0]) for c in clusters]
        victim = None
        seen = {}
        for i, hx in enumerate(hexes):
            if hx in seen:
                victim = (i, seen[hx])
                break
            seen[hx] = i
        if victim is None:
            tiny = [i for i, c in enumerate(clusters) if round(c[1] / total, 4) == 0]
            if tiny and len(clusters) > 1:
                i = min(tiny, key=lambda t: clusters[t][1])
                others = [j for j in range(len(clusters)) if j != i]
                j = min(
                    others,
                    key=lambda o: sum((x - y) ** 2 for x, y in zip(clusters[i][0], clusters[o][0])),
                )
                victim = (i, j)
        if victim is None:
            return clusters
        i, j = victim
        (li, ni), (lj, nj) = clusters[i], clusters[j]
        n = ni + nj
        clusters[j] = [tuple((x * ni + y * nj) / n for x, y in zip(li, lj)), n]
        del clusters[i]


def extract_palette(img: Image.Image) -> list:
    small = _sample(img)
    data = small.tobytes()
    counts = Counter(zip(data[0::3], data[1::3], data[2::3]))
    if len(counts) < MIN_SWATCHES:
        raise PaletteError(
            f"only {len(counts)} distinct colour(s) in the sampled image; "
            f"the schema needs at least {MIN_SWATCHES} swatches and a palette is never padded"
        )
    colours = sorted(counts)  # fixed order, so seeding does not depend on hash order
    points = [srgb8_to_oklab(*c) for c in colours]
    weights = [counts[c] for c in colours]
    centres, sizes, _sse = kmeans(points, weights, min(K, len(colours)))
    clusters = _fold([[c, n] for c, n in zip(centres, sizes) if n > 0])
    if len(clusters) < MIN_SWATCHES:
        raise PaletteError(
            f"only {len(clusters)} distinguishable cluster(s) after merging; "
            f"the schema needs at least {MIN_SWATCHES}"
        )
    total = sum(n for _, n in clusters)
    swatches = []
    for lab, n in clusters:
        rgb = oklab_to_srgb8(*lab)
        swatches.append(
            {
                "hex": "#{:02x}{:02x}{:02x}".format(*rgb),
                "oklch": srgb_to_oklch(*rgb),
                "weight": round(n / total, 4),
            }
        )
    swatches.sort(key=lambda s: (-s["weight"], s["hex"]))
    # Rounding can leave the sum a hair off 1; put the remainder on the heaviest swatch.
    drift = round(1 - sum(s["weight"] for s in swatches), 4)
    swatches[0]["weight"] = round(swatches[0]["weight"] + drift, 4)
    return swatches
