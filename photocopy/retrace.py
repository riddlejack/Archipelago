"""The paint on the road as the photo has it: its lines, its zebra crossing, its arrows' bars, each where it lies and as broad as it is.

The map says how many lanes a road has, and a country's book how they are marked; the photo shows what somebody really painted there. Within some
twenty-five metres it is laid out flat, what is much lighter than the tar beside it is taken for paint if it has a paint's straight sides, and the
strips drawn by the book are taken away wherever the photo sees the bare road."""

from __future__ import annotations

import math

import cv2
import numpy as np

from . import nd as ndimage, parts

CELL = .05
FAR = 26.0
DIRECT = .30  # metres of road that one pixel may cover, seen as flat as it lies
STEP = .8  # a long line is cut into pieces of this length, so that it can bend


def undo(w, ident: str) -> None:
    """The strips as they were before this photo."""
    was = w.data.setdefault("retraced", {}).pop(ident, None)
    if was is not None and "paint" in w.data:
        gone, new = was
        rows = w.data["paint"]
        mine = np.array([tuple(r) in {tuple(q) for q in new} for r in rows], bool) if len(new) else np.zeros(len(rows), bool)
        w.data["paint"] = np.concatenate([rows[~mine], gone]).astype(np.float32)


def flat(w, cam, image: np.ndarray, named, people=None) -> tuple | None:
    """The road round the camera's feet from above: its colours, where it is road that the photo sees, the corner of the picture (x, z), how much of the road a pixel covers, and what the photo takes in."""
    n = int(2 * FAR / CELL)
    x0, z0 = cam.x - FAR, cam.z - FAR
    X, Z = np.meshgrid(x0 + (np.arange(n) + .5) * CELL, z0 + (np.arange(n) + .5) * CELL)
    dx, dz, a = X - cam.x, Z - cam.z, math.radians(cam.yaw)
    ahead, d = dx * math.sin(a) - dz * math.cos(a), np.hypot(dx, dz)
    on = (d < FAR) & (ahead > .5)
    coarse = np.arange(n + 1)[::10]  # the ground between two of its samples is a slope
    gx, gz = np.meshgrid(x0 + coarse * CELL, z0 + coarse * CELL)
    y = cv2.resize(w.height(gx.ravel(), gz.ravel()).reshape(gx.shape).astype(np.float32), (n, n), interpolation=cv2.INTER_LINEAR)
    uv, deep = cam.project(np.column_stack([X[on], y[on], Z[on]]))
    k = image.shape[1] / cam.width
    u, v = np.full(X.shape, -9, np.float32), np.full(X.shape, -9, np.float32)
    u[on], v[on] = uv[:, 0] * k - .5, uv[:, 1] * k - .5
    down = np.maximum(cam.y - y, .3)
    each = d * d / (down * cam.f * k)  # how much of the road a pixel's height covers
    frame = on & (u > 1) & (v > 1) & (u < image.shape[1] - 2) & (v < image.shape[0] - 2)
    ok = frame & (each < DIRECT)
    kind, sure = named
    road = (kind == parts.ROAD).astype(np.float32)
    if people is not None:
        road *= cv2.resize(np.asarray(people, np.float32), road.shape[::-1]) < .2
    ok &= cv2.remap(road, u, v, cv2.INTER_LINEAR) > .6
    if ok.sum() * CELL**2 < 12:
        return None
    return cv2.remap(image, u, v, cv2.INTER_LINEAR), ok, (x0, z0), each, frame


def marks(top: np.ndarray, ok: np.ndarray, each: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """What is painted, and what of that is yellow. Paint is told by the tar right beside it, for one half of a road lies in the shade of its trees."""
    lab = cv2.cvtColor(top, cv2.COLOR_RGB2LAB).astype(np.float32)
    L, a, b = lab[..., 0] / 2.55, lab[..., 1] - 128, lab[..., 2] - 128
    s = 4  # the tar's own light is broad
    few = ok[::s, ::s]
    low = np.where(few, L[::s, ::s], np.nan)
    size, bed = int(2.4 / CELL / s) | 1, np.full(low.shape, np.nan, np.float32)
    pad = size // 2
    P = np.pad(low, pad, constant_values=np.nan)
    windows = np.lib.stride_tricks.sliding_window_view(P, (size, size))
    r, c = np.nonzero(few)
    for i in range(0, len(r), 4000):
        bed[r[i:i + 4000], c[i:i + 4000]] = np.nanpercentile(windows[r[i:i + 4000], c[i:i + 4000]].reshape(-1, size * size), 30, axis=1)
    bed = np.where(np.isnan(bed), np.nanmedian(bed), bed)
    bed = cv2.resize(ndimage.gaussian_filter(bed, 1.5), L.shape[::-1], interpolation=cv2.INTER_LINEAR)
    white = max(float(np.percentile(L[ok], 99.5)), 40.0)
    over = np.maximum(9.0, .38 * (white - bed))
    tar = np.median(b[ok])
    paint = ok & (L - bed > over) & (np.abs(a) < 16)
    yellow = ok & (b - tar > 22) & (L - bed > 3)
    both = ndimage.binary_opening(paint | yellow, iterations=1) | (paint | yellow) & (each > .1)
    return both, yellow


def strips(mask: np.ndarray, yellow: np.ndarray, frame: np.ndarray) -> list[tuple]:
    """Straight-sided pieces of paint: row and column of either end, how broad, whether yellow, which mark it belongs to and how long that is. A patch of sun between leaves has no straight
    sides. `frame`: what the photo takes in; a crossing's bars that run out of it below go on toward one's feet."""
    out, whole = [], ndimage.binary_closing(mask, iterations=1)
    lab, _ = ndimage.label(whole, structure=np.ones((3, 3)))
    todo = [(lab[box] == i + 1, box[0].start, box[1].start, 0) for i, box in enumerate(ndimage.find_objects(lab))]
    mark = 0
    while todo:
        m, top, left, round_ = todo.pop()
        if m.sum() * CELL**2 < .025:
            continue
        raw = m & mask[top:top + m.shape[0], left:left + m.shape[1]]
        if got := _straight(m, float(raw.sum() / m.sum()), top, left):
            ends, broad, long = got
            tint = bool(yellow[top:top + m.shape[0], left:left + m.shape[1]][m].mean() > .5)
            if .3 <= broad <= .9 and 1 < long < 4:
                ends = _to_the_feet(ends, frame)
            out += [(*a, *b, broad, tint, mark, long) for a, b in ends]
            mark += 1
        elif round_ < 3 and m.sum() * CELL**2 > .2:  # an edge line that runs along a crossing holds its bars together: what is narrow is taken off
            thick = ndimage.binary_opening(np.pad(m, 3), iterations=2 + round_)[3:-3, 3:-3]
            for part in (thick, m & ~ndimage.binary_dilation(thick, iterations=1)):
                sub, _ = ndimage.label(part)
                todo += [(sub[q] == j + 1, top + q[0].start, left + q[1].start, round_ + 1) for j, q in enumerate(ndimage.find_objects(sub))]
    return out


def _straight(m: np.ndarray, full: float, top: int, left: int) -> tuple[list, float, float] | None:
    """The middle line of one mark in pieces, how broad it is and how long, if its sides are straight."""
    r, c = np.nonzero(m)
    P = np.column_stack([r + top, c + left]).astype(np.float64)
    mid = P.mean(0)
    _, (wa, wb), turn = cv2.minAreaRect(P[:, ::-1].astype(np.float32))
    t = math.radians(turn)
    way = np.array([math.sin(t), math.cos(t)]) if wa >= wb else np.array([math.cos(t), -math.sin(t)])
    over = np.array([-way[1], way[0]])
    s, q = (P - mid) @ way, (P - mid) @ over
    long = (np.ptp(s) + 1) * CELL
    if long < .35:
        return None
    count = max(1, round(long / STEP))
    edges = np.linspace(s.min() - .5, s.max() + .5, count + 1)
    which = np.clip(np.searchsorted(edges, s, "right") - 1, 0, count - 1)
    many = np.bincount(which, minlength=count)
    if many.min() < 3:
        return None
    broad = many / np.diff(edges) * CELL * full
    at = np.array([np.median(q[which == j]) for j in range(count)])
    spread = np.array([np.ptp(np.percentile(q[which == j], (4, 96))) * CELL / .92 for j in range(count)])
    inner = slice(1, -1) if count > 3 else slice(None)
    usual = float(np.median(broad[inner]))
    solid = float(np.median(broad[inner] / np.maximum(spread[inner], CELL)))
    even = float(np.mean(np.abs(broad[inner] - usual) < .4 * usual + CELL))
    if not .05 <= usual <= 1.0 or solid < .72 or even < .7 or long < 1.4 * usual:
        return None
    knots = np.concatenate([[at[0]], (at[1:] + at[:-1]) / 2, [at[-1]]])  # where it runs at the ends of the pieces
    ends = mid + edges[:, None] * way + knots[:, None] * over
    return [(ends[j], ends[j + 1]) for j in range(count) if broad[j] > .3 * usual], usual, long


def _to_the_feet(ends: list, frame: np.ndarray, least: float = 3.0) -> list:
    a, b = ends[0][0], ends[-1][1]
    way, long = (b - a) / max(np.hypot(*(b - a)), 1e-6), np.hypot(*(b - a)) * CELL

    def out_of_it(p) -> bool:
        r, c = np.round(p).astype(int)
        return not (0 <= r < frame.shape[0] and 0 <= c < frame.shape[1]) or not frame[r, c]
    more = max(least - long, 0) / CELL
    if out_of_it(b + way * 5) and not out_of_it(a - way * 5):
        return [*ends, (b, b + way * more)] if more > 2 else ends
    if out_of_it(a - way * 5) and not out_of_it(b + way * 5):
        return [(a - way * more, a), *ends] if more > 2 else ends
    return ends


def lay(w, ident: str, cam, image: np.ndarray, named, people=None, log=print) -> bool:
    """Puts the photo's paint in the place of the book's; returns whether that changed anything."""
    from .markings import GROUND, STRIP
    undo(w, ident)
    rows = w.data.get("paint")
    if rows is None or named is None or not (got := flat(w, cam, image, named, people)):
        return False
    rows = np.asarray(rows, np.float32).reshape(-1, STRIP)
    top, ok, (x0, z0), each, frame = got
    some = strips(*marks(top, ok, each), frame)
    new = np.array([(x0 + c0 * CELL, z0 + r0 * CELL, x0 + c1 * CELL, z0 + r1 * CELL, broad, broad, 1 if tint else 0, .12, .12, GROUND, GROUND, 0.0) for r0, c0, r1, c1, broad, tint, *_ in some], np.float32).reshape(-1, STRIP)
    # what the book has painted where the photo sees the road
    clear = ndimage.binary_closing(ok, iterations=6)
    c, r = (((rows[:, i] + rows[:, i + 2]) / 2 - o) / CELL for i, o in ((0, x0), (1, z0)))
    inside = (r >= 0) & (c >= 0) & (r < ok.shape[0]) & (c < ok.shape[1]) & (np.abs(rows[:, 9] - GROUND) < .5)
    gone = np.zeros(len(rows), bool)
    gone[inside] = clear[r[inside].astype(int), c[inside].astype(int)]
    if not len(new) and not gone.any():
        return False
    w.data["retraced"][ident] = rows[gone].copy(), new
    w.data["paint"] = np.concatenate([rows[~gone], new]).astype(np.float32)
    whole = len({s[6] for s in some})
    bars = len({s[6] for s in some if .3 <= s[4] <= .9 and s[7] > 1.2})
    log(f"  the road is painted as the photo has it: {whole} marks" + (f", {bars} of them the bars of a crossing" if bars >= 3 else "") + f"; {int(gone.sum())} strips by the book taken away")
    return True
