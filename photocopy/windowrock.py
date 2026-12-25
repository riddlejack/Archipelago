"""Natural arches.

A map of heights has one height for each place, so an arch comes out of it as a wall, or, where the keepers of a laser survey filed the stone with the
trees, as nothing. But the beams went in at a slant, under the span and out again, and what they met is all in the survey: the top of the stone, the
ground beneath it, and between them the air. So where the map has the name of an arch, the narrow piece of rock that stands nearest to it is measured
along its length: at each metre the largest stretch of height that sent nothing back, between returns above it and returns below. Landscape Arch shows
its 88 metres that way. The rock is then taken out of the map of heights, which keeps the floor under it, and stands there as a body of its own.

Where there are only heights and no returns, the stone's outline from above is measured and its opening is a guess (`guessed`)."""

from __future__ import annotations

import re

import numpy as np
import shapely
from scipy import ndimage

from . import cliffs, geo, net, seaarches
from .raster import Grid
from .sources import lidar

NAMED = re.compile(r"\b(arch|natural bridge|rainbow bridge|durdle door|arche|arco|arc naturel|manneporte|porte|pont naturel|puente natural|foradada|roc(?:her)? perc[ée]e?|perc[ée]e?|hole in the wall|hole[- ]in[- ]the[- ]rock|felsentor|torbogen|gatklettur|dyrhólaey|boog|łuk|арка)\b", re.I)
NOT = re.compile(r"\b(trail|trailhead|viewpoint|view|parking|car park|campground|campsite|park|national|tours?|dock|beach|hotel|resort|inn|road|street|station|boat|museum|visitor|restaurant|café|cafe|shop|store|apartments?|baie|bay|villa|triumph\w*|gateway|marble arch|memorial|city gate|de triomphe)\b", re.I)
REACH = 70.0  # metres from the name to the stone
BROAD = 11.0  # half as wide as such a rock may be
TALL = 3.0  # over the ground on both sides
GAP, SHARE = 3.0, .22  # metres of air, and of the whole height
SEEN = 6  # returns from under it, on each metre
LEG = 3.5  # metres over the ground, from which on a return under the span is one from a leg
PAST = 5.0  # how far past its opening a leg goes on, before the map of heights has it again


def named(w) -> list[tuple[str, float, float]]:
    """Where the map says that one stands."""
    out = []
    houses = [q.geom for q in w.data["near"].get("building", [])]
    built = [(q.name, q.geom) for q in w.data["near"].get("infrastructure", []) if q.props.get("class") == "bridge"]
    for kind in ("land", "place", "water"):
        for f in w.data["near"].get(kind, []):
            n = f.name or ""
            if not NAMED.search(n) or NOT.search(n) or f.geom.is_empty or f.geom.geom_type == "LineString":
                continue
            if kind == "place" and f.props.get("basic_category") not in ("historic_site", "landmark", "monument", "natural_feature", "tourist_attraction", "national_park", "park", "scenic_viewpoint", None):
                continue
            p = f.geom.centroid
            by = [q for q in houses if q.distance(p) < 100]
            if any(q.distance(p) < 3 for q in by) or kind == "place" and len(by) > 5:  # a firm, or a shop: Arch Global Advisors turned an office block on Fifth Avenue into rock
                continue
            if f.geom.geom_type != "Point" and f.geom.area > 9000:
                continue
            if any(q.distance(p) < (60 if name == n else 3) for name, q in built):  # Trefoil Arch in Central Park is a bridge of brick, and got a rock 17 m high over it
                continue
            if not any(np.hypot(p.x - x, p.y - z) < 12 for _, x, z in out):
                out.append((n, float(p.x), float(p.y)))
    return out


def _top(x, y, z, g: Grid) -> np.ndarray:
    """The highest return in each cell, and beside where there is none."""
    r, c = (np.clip(np.rint(q), 0, g.n - 1).astype(int) for q in g.rc(x, z))
    T = np.full(g.n * g.n, -1e9)
    np.maximum.at(T, r * g.n + c, y)
    T = T.reshape(g.n, g.n)
    for _ in range(8):
        T = np.where(T < -1e8, ndimage.maximum_filter(T, 3), T)
    return np.where(T < -1e8, np.median(T[T > -1e8]) if (T > -1e8).any() else 0, T)


def slabs(T: np.ndarray, cell: float) -> np.ndarray:
    """What stands up between lower ground on both its sides, numbered."""
    k = int(BROAD / cell)
    disc = np.hypot(*np.ogrid[-k:k + 1, -k:k + 1]) <= k
    return ndimage.label(ndimage.binary_opening(T - ndimage.grey_opening(T, footprint=disc) > TALL))[0]


def _runs(on: np.ndarray, bridge: int) -> list[tuple[int, int]]:
    lab, n = ndimage.label(ndimage.binary_closing(np.pad(on, bridge), iterations=bridge)[bridge:-bridge] if bridge else on)
    return [(int(i[0]), int(i[-1]) + 1) for i in (np.flatnonzero(lab == k) for k in range(1, n + 1))]


def through(P: tuple, m: np.ndarray, g: Grid) -> dict | None:
    """How the air goes through one such piece of rock `m`, by the returns P: its line on the ground, and at each metre of it how high the air reaches,
    how wide the stone is and where its middle lies. None where there is none."""
    x, y, z = P
    j, i = np.nonzero(m)
    gx, gz = g.centres()
    X = np.column_stack([np.broadcast_to(gx, m.shape)[j, i], np.broadcast_to(gz, m.shape)[j, i]])
    c = X.mean(0)
    u = np.linalg.svd(X - c, full_matrices=False)[2][0]
    s, d = (x - c[0]) * u[0] + (z - c[1]) * u[1], (z - c[1]) * u[0] - (x - c[0]) * u[1]
    on = g.sample(ndimage.binary_dilation(m, iterations=max(1, round(.6 / g.cell))).astype(np.float32), x, z) > .5
    if on.sum() < 60:
        return None
    s, d, y = s[on], d[on], y[on]
    a0, n = np.floor(s.min()), int(np.ceil(np.ptp(s))) + 1
    top, hi, lo, low, under = (np.full(n, np.nan) for _ in range(5))
    side = np.full((n, 2), np.nan)
    for k in range(n):
        q = (s >= a0 + k - .5) & (s < a0 + k + 1.5)
        if q.sum() < 6:
            continue
        v = np.sort(y[q])
        e = np.diff(v)
        b = int(e.argmax())
        top[k], hi[k], lo[k], low[k] = v[-1], v[b + 1], v[b], v[min(2, len(v) - 1)]
        side[k] = np.percentile(d[q & (y > (v[b] if e[b] > 2 else v[0]))], [3, 97])
        in_ = .15 * (side[k, 1] - side[k, 0])  # what lies beside it is the foot of a wall, and no sign of a way through
        under[k] = (q & (y <= v[b]) & (d > side[k, 0] + in_) & (d < side[k, 1] - in_)).sum()
    open_ = (hi - lo > np.maximum(GAP, SHARE * (top - lo))) & (under >= SEEN) & (top - hi > .3)
    best = None
    for a, b in _runs(open_, 2):
        air = np.nansum((hi - lo)[a:b])
        if b - a >= 3 and air > 12 and (best is None or air > best[0]):
            best = air, a, b
    if best is None:
        return None
    _, a, b = best
    fill = lambda v: np.interp(np.arange(n), np.flatnonzero(np.isfinite(v)), v[np.isfinite(v)])
    top, hi, lo, low, l, r = (ndimage.median_filter(fill(v), 3, mode="nearest") for v in (top, hi, lo, low, side[:, 0], side[:, 1]))
    return dict(at=c, along=u, s0=float(a0) + .5, top=top, hi=hi, lo=lo, low=low, side=np.column_stack([l, r]), open=(a, b))


def guessed(T: np.ndarray, m: np.ndarray, g: Grid) -> dict | None:
    """Where only the stone's own shape is known: the sea works from the end of a rib of rock inwards, so the opening is put next to the free end where
    the rib is lowest and thinnest, behind a leg, two thirds as high as the rock is there and somewhat narrower than that."""
    j, i = np.nonzero(m)
    gx, gz = (np.broadcast_to(v, m.shape) for v in g.centres())
    X = np.column_stack([gx[j, i], gz[j, i]])
    c = X.mean(0)
    u = np.linalg.svd(X - c, full_matrices=False)[2][0]
    s, d, y = (X - c) @ u, (X - c) @ np.array([-u[1], u[0]]), T[m]
    a0, n = np.floor(s.min()), int(np.ceil(np.ptp(s))) + 1
    if n < 16 or n < 2.2 * len(s) * g.cell**2 / n:  # (no rib)
        return None
    top, side = np.full(n, np.nan), np.full((n, 2), np.nan)
    for k in range(n):
        q = (s >= a0 + k - .5) & (s < a0 + k + 1.5)
        if q.any():
            top[k], side[k] = np.percentile(y[q], 95), np.percentile(d[q], [4, 96])
    fill = lambda v: np.interp(np.arange(n), np.flatnonzero(np.isfinite(v)), v[np.isfinite(v)])
    top, l, r = (ndimage.median_filter(fill(v), 5, mode="nearest") for v in (top, side[:, 0], side[:, 1]))
    q = dict(at=c, along=u, s0=float(a0) + .5, side=np.column_stack([l, r]))
    low = np.minimum(*(g.sample(T, *_world(q, np.arange(n), e)) for e in (l - 5, r + 5)))
    low = ndimage.minimum_filter1d(low, 5)
    best = None
    for end in (0, 1):
        k = np.arange(n) if not end else np.arange(n)[::-1]
        past = float(np.min(g.sample(T, *_world(q, np.full(3, -6. if not end else n + 5.), np.linspace(l.min(), r.max(), 3)))))
        near = k[2:min(n, 30)]
        high = float(np.median((top - low)[near]))
        if high < 6 or past > low[near].min() + .4 * high:  # it goes on there
            continue
        broad = float(np.clip(.62 * high, 5, 24))
        leg = float(np.clip(.45 * broad, 3, 9))
        if n < 2 * leg + broad:
            continue
        mass = high * float(np.median((r - l)[near]))
        a = int(round(leg)) if not end else n - int(round(leg + broad))
        if best is None or mass < best[0]:
            best = mass, a, a + int(round(broad))
    if best is None:
        return None
    _, a, b = best
    foot = float(np.median(low[a:b]))
    t = (np.arange(n) - (a + b - 1) / 2) / ((b - a) / 2)
    hi = foot + .68 * (np.min(top[a:b]) - foot) * np.sqrt(np.clip(1 - .75 * t * t, .1, 1))
    return dict(q, top=top, hi=hi, lo=np.full(n, foot), low=np.full(n, foot), open=(a, b))


def _profile(q: dict) -> tuple:
    """Where the stone is taken out of the map of heights: from which metre of its line to which, and whether it ends there."""
    a, b = q["open"]
    n, past = len(q["top"]), PAST + .06 * (b - a)
    lo, hi = a - past, b + past
    if q.get("until"):  # (known to its last metre, which its own top closes)
        return q.get("since", lo), q["until"], (False, False)
    ends = lo < 6, hi > n - 7  # (a leg that is nearly all of what is left goes with it)
    return (-2 if ends[0] else lo), (n + 1 if ends[1] else hi), ends


def find(w, log=lambda _: None) -> None:
    """Find them, and take them out of the ground."""
    w.data["arches"] = []
    ring = w.grids[0]
    had = np.zeros((ring.n, ring.n), bool)
    known = []
    for e, x0, z0 in seaarches.about(w, 60):
        T = w.ground[0]
        if w.data.get("scans", [None])[0] is not None:  # (what the ground's sheet has lost, the sheet of tops may still have)
            x, z = ring.centres()
            T = np.maximum(T, np.nan_to_num(w.data["scans"][0].surface, nan=-1e3) - w.origin_elevation - geo.drop(x * x + z * z))
        if (q := seaarches.rock(T, ring, e, x0, z0)) is None:
            continue
        q.update(middle=_mid(q), measured=False)
        had |= _take_out(w, q)
        known.append((e.name, x0, z0))
        w.data["arches"].append(q)
        w.note("natural arch", "surveyed", "", f"{e.name}: its outline is the survey's; its opening, {e.wide:.0f} m wide and {e.high:.0f} m high, was measured in photographs")
        log(f"natural arch: {e.name}, {e.wide:.0f} m wide and {e.high:.0f} m high, measured before")
    for name, x0, z0 in named(w):
        if not ring.contains(x0, z0, REACH + 40) or any(np.hypot(*(q["middle"] - (x0, z0))) < 25 for q in w.data["arches"]):
            continue
        g = Grid(REACH + 30, int(2 * (REACH + 30) / .5), x0, z0)
        try:
            P = _returns(w, g)
        except net.Unavailable:
            P = None
        if P is None and (np.median(w.data["native"][0]) > 2.1 or seaarches.same(name, x0, z0, known)):
            continue
        T = _top(*P, g) if P else ring.sample(w.ground[0], *np.broadcast_arrays(*g.centres()))
        lab = slabs(T, g.cell)
        gx, gz = g.centres()
        off = np.hypot(gx - x0, gz - z0)
        got = []
        for k in np.unique(lab[(off < REACH) & (lab > 0)]):
            m = lab == k
            if m.sum() * g.cell**2 < 25 or (q := through(P, m, g) if P else guessed(T, m, g)) is None:
                continue
            a, b = q["open"]
            far = float(np.hypot(*(_mid(q) - (x0, z0))))
            got.append((far - .4 * (b - a), len(got), q))
        if not got:
            continue
        q = min(got)[2]
        q.update(name=name, middle=_mid(q), measured=P is not None)
        if had[tuple(np.clip(np.rint(v), 0, ring.n - 1).astype(int) for v in ring.rc(*q["middle"]))]:
            continue
        had |= _take_out(w, q)
        w.data["arches"].append(q)
        a, b = q["open"]
        high = float(np.max((q["hi"] - q["lo"])[a:b]))
        if P is None:
            w.note("natural arch", "inferred", "", f"{name}: its rock is the survey's; that the sea or the wind has gone through it is known by its name, and where and how wide is a guess")
        else:
            w.note("natural arch", "surveyed", w.data["lidar"], f"{name}: an opening {b - a} m wide and {high:.0f} m high, found by the laser's returns from the ground under the stone")
        log(f"natural arch: {name}, {b - a} m wide and {high:.0f} m high inside, {q['top'].max() - q['lo'][a:b].min():.0f} m to its top")


def _mid(q: dict) -> np.ndarray:
    a, b = q["open"]
    return q["at"] + q["along"] * (q["s0"] + (a + b) / 2) + np.array([-q["along"][1], q["along"][0]]) * q["side"][a:b].mean()


def _returns(w, g: Grid):
    if w.data.get("scans", [None])[0] is None:
        return None
    survey = next((s for s in lidar.surveys(w.frame) if s.name == w.data.get("lidar")), None)
    if survey is None:
        return None
    P = lidar.fetch(survey, w.frame, g.half, .12, g.cx, g.cz)
    return P.x.astype(float), P.y - w.origin_elevation - geo.drop(P.x.astype(float)**2 + P.z.astype(float)**2), P.z.astype(float)


def _local(q: dict, x, z):
    u, c = q["along"], q["at"]
    return (x - c[0]) * u[0] + (z - c[1]) * u[1] - q["s0"], (z - c[1]) * u[0] - (x - c[0]) * u[1]


SLIVER = 3.0  # metres beside it in which the survey's grid may still hold a cell of it


def _take_out(w, q: dict) -> np.ndarray:
    """The floor under it takes its place, in every map of heights that has it."""
    lo, hi, _ = _profile(q)
    n = len(q["top"])

    def cut(h, g):
        x, z = g.centres()
        s, d = _local(q, x, z)
        k = np.clip(s, 0, n - 1)
        l, r = (np.interp(k, np.arange(n), ndimage.gaussian_filter1d(q["side"][:, e], 2, mode="nearest")) for e in (0, 1))
        m = (s > lo) & (s < hi) & (d > l - 1.2) & (d < r + 1.2)
        if not m.any():
            return h, m
        # each side's own floor runs in under it, and they meet in the middle
        t = np.clip((d - l + 1.2) / np.maximum(r - l + 2.4, .1), 0, 1)
        at = lambda e: g.sample(h, *_world(q, s, e))
        a, b = (np.minimum(at(near), at(far) + 1.5) for near, far in ((l - 2.4 - g.cell, l - 2.4 - SLIVER), (r + 2.4 + g.cell, r + 2.4 + SLIVER)))
        floor = a * (1 - t) + b * t
        # its outermost cells are its own too: left standing they were a splinter beside one leg of Delicate Arch, and a shell before the other
        m |= (s > lo) & (s < hi) & (d > l - 1.2 - SLIVER) & (d < r + 1.2 + SLIVER) & (h > floor + 1.5) & ndimage.binary_dilation(m, iterations=max(1, round(SLIVER / g.cell)))
        # nothing that stands beside it is floor
        floor = np.minimum(floor, np.interp(k, np.arange(n), ndimage.maximum_filter1d(np.where(q["lo"] - q["low"] > LEG, q["low"], q["lo"]), 3)) + 1.5)
        soft = ndimage.gaussian_filter(np.where(m, floor, h), 1 / g.cell)
        return np.where(m, np.minimum(np.where(ndimage.binary_erosion(m), soft, floor), h), h).astype(np.float32), m
    w.ground[0], m = cut(w.ground[0], w.grids[0])
    if (sheet := w.data.get("sheet")) is not None:
        sheet["ground"], wide = cut(sheet["ground"], sheet["grid"])
        if w.data.get("fins_wide") is not None and w.data["fins_wide"].shape == wide.shape:
            w.data["fins_wide"] = w.data["fins_wide"] & ~wide
    if w.data.get("fins") is not None:
        w.data["fins"] = w.data["fins"] & ~m
    scan = w.data["scans"][0]
    if scan is not None:  # nor is it a tree, or a house
        x, z = w.grids[0].centres()
        ground = w.ground[0] + w.origin_elevation + geo.drop(x * x + z * z)
        scan.ground, scan.surface = np.where(m, ground, scan.ground).astype(np.float32), np.where(m, ground, scan.surface).astype(np.float32)
        scan.veg = np.where(m, 0, scan.veg).astype(scan.veg.dtype)
    if (leaves := (w.data.get("canopy") or [None])[0]) is not None:
        leaves.top[m], leaves.cover[m] = 0, 0
    return m


def _world(q: dict, s, d):
    u, c = q["along"], q["at"]
    s = s + q["s0"]
    return c[0] + s * u[0] - d * u[1], c[1] + s * u[1] + d * u[0]


def _smax(a, b, k):
    h = np.clip(.5 + .5 * (a - b) / k, 0, 1)
    return b * (1 - h) + a * h + k * h * (1 - h)


def body(q: dict, floor, v: float) -> tuple:
    """The stone as a field, below nought inside it, on a grid of v metres along its line, up, and across."""
    lo, hi, ends = _profile(q)
    n = len(q["top"])
    lo, hi = lo - (1 if ends[0] else 3), hi + (1 if ends[1] else 3)
    k = np.arange(n)
    even = lambda a, f=1.2: ndimage.gaussian_filter1d(a, f, mode="nearest")
    l, r = even(q["side"][:, 0]), even(q["side"][:, 1])
    s = np.arange(lo, hi + v, v)
    d = np.arange(l.min() - 5, r.max() + 5 + v, v)
    foot = floor(*_world(q, s[:, None], d[None]))
    y = np.arange(foot.min() - 2, q["top"].max() + 3, v)
    S = np.clip(s, 0, n - 1)
    top, L, R = (np.interp(S, k, a) for a in (even(q["top"], .8), l, r))
    mid, half = (L + R) / 2, np.maximum((R - L) / 2, .5)
    # a leg stands a little broader on the ground than where it bears the span
    a, b = q["open"]
    base = np.interp(S, k, even(np.minimum(q["lo"], q["low"] + 1), 2))
    up = np.clip((y[None] - base[:, None]) / np.maximum(top - base, 1)[:, None], 0, 1)
    wide = half[:, None] * (1 + .22 * (1 - up) ** 2)
    across = np.abs(d[None] - mid[:, None])[:, None, :] - wide[:, :, None]
    over = y[None, :, None] - top[:, None, None]
    # the crest is no roof: it falls away to both its sides
    if q.get("crest"):  # (its whole top is known, and it is no ridge)
        cs, cd, H = q["crest"]
        fell = np.stack(np.gradient(ndimage.gaussian_filter(H, 1), cs[1] - cs[0]))
        at = [(np.broadcast_to(v, (len(s), len(d))) - v0) / (cs[1] - cs[0]) for v, v0 in ((s[:, None], cs[0]), (d[None], cd[0]))]
        H, steep = (ndimage.map_coordinates(a, at, order=1, mode="nearest") for a in (ndimage.gaussian_filter(H, .8), np.hypot(*fell)))
        f = (y[None, :, None] - H[:, None]) / np.hypot(1, np.minimum(steep, 8))[:, None]
    else:
        f = _smax(over + .32 * (np.abs(d[None] - mid[:, None]) / half[:, None]).clip(0, 1.5)[:, None, :] ** 2 * np.minimum(half, 3)[:, None, None], across, 1.4)
    # the air under it, in the plane of its line
    fine = .25
    ss, yy = np.arange(lo - 1, hi + 1, fine), np.arange(y[0] - 6, y[-1] + 2, fine)
    roof = np.interp(ss, k, np.where((k >= a) & (k < b), q["hi"], -1e3))
    inner = np.arange(a, b)
    roof = np.where((ss > a - .5) & (ss < b - .5), np.interp(ss, inner, ndimage.gaussian_filter1d(q["hi"][a:b], 1, mode="nearest")), -1e3)
    # the foot of a leg goes in under the span: what came back from high over the ground there is stone
    leg = q["lo"] - q["low"] > LEG
    leg = np.array([leg[a:i + 1].all() or leg[i:b].all() if a <= i < b else False for i in k])  # (a bush or a boulder under the middle of it is none)
    sill = np.where(leg, q["lo"], -1e3)
    air = (yy[None] < roof[:, None]) & (yy[None] > np.interp(np.clip(np.rint(ss), a, b - 1), k, sill)[:, None])
    away = (ndimage.distance_transform_edt(~air) - ndimage.distance_transform_edt(air)) * fine
    away = ndimage.gaussian_filter(away, 1.1 / fine * min(1, (b - a) / 12))
    A = ndimage.map_coordinates(away, np.meshgrid((s - ss[0]) / fine, (y - yy[0]) / fine, indexing="ij"), order=1, mode="nearest")
    # its underside is hollowed like a vault: lowest in the middle of the stone, and it runs out to both faces
    f = _smax(f, -(A[:, :, None] + .25 * np.minimum((np.abs(d[None] - mid[:, None]) / half[:, None]).clip(0, 1)[:, None, :] ** 2, 1)), .8)
    if not ends[0]:
        f = np.maximum(f, (lo + .5 - s)[:, None, None])
    if not ends[1]:
        f = np.maximum(f, (s - hi + .5)[:, None, None])
    if ends[0]:
        f = _smax(f, (-.3 - s)[:, None, None], 1.0)
    if ends[1]:
        f = _smax(f, (s - n + .7)[:, None, None], 1.0)
    return f, s, y, d


FINEST, MOST = .2, 260  # metres of a voxel, and how many of them along its line


def _rests(f: np.ndarray, y: np.ndarray, ground: np.ndarray, v: float) -> np.ndarray:
    """The rock without what hangs in the air by itself: a few returns off a bird, or off dust, stood as a boulder in the middle of Delicate Arch. `f` is under nought inside the rock (s, y, d)."""
    lab, n = ndimage.label(f < 0)
    if n < 2:
        return f
    size = np.bincount(lab.ravel(), minlength=n + 1)
    stands = np.zeros(n + 1, bool)
    stands[np.unique(lab[y[None, :, None] < ground[:, None, :] + .5])] = True
    stands[1 + int(size[1:].argmax())] = True
    stands[0] = True
    return np.where(stands[lab], f, np.maximum(f, v))


def tiles(w, rock, tint, look: dict) -> list:
    """These rocks as tiles of the cliffs' skin: points, normals, colours, sky and bareness, quads."""
    out = []
    ring = w.grids[0]
    for q in w.data.get("arches") or []:
        lo, hi, _ = _profile(q)
        v = max(FINEST, (hi - lo) / MOST, ((hi - lo + 6) * (np.ptp(q["side"]) + 10) * (np.ptp([q["top"].max(), q["low"].min()]) + 8) / 1.4e7) ** (1 / 3))
        f, s, y, d = body(q, lambda x, z: ring.sample(w.ground[0], x, z), v)
        I = np.nonzero(np.abs(f) < 1.6 + v)
        x, z = _world(q, s[I[0]], d[I[2]])
        size = float(np.interp(q["top"].max() - q["low"].min(), [6, 30], [.35, .6]))
        stands, _, _ = rock.out(x, y[I[1]], z, v, size)
        f[I] = f[I] - np.clip(stands - 1.15 * size, -.8, .5)
        X, Z = _world(q, *np.meshgrid(s, d, indexing="ij"))
        f = _rests(f, y, ring.sample(w.ground[0], X, Z), v)
        got = cliffs._nets(f.astype(np.float32))
        if got is None or not len(got[1]):
            continue
        P, Q = got
        slope = np.stack(np.gradient(f, v), -1)
        n = np.stack([ndimage.map_coordinates(slope[..., a], P.T, order=1, mode="nearest") for a in range(3)], -1)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
        X, Z = _world(q, s[0] + P[:, 0] * v, d[0] + P[:, 2] * v)
        at = np.column_stack([X, y[0] + P[:, 1] * v, Z])
        u = q["along"]
        N = np.column_stack([n[:, 0] * u[0] - n[:, 2] * u[1], n[:, 1], n[:, 0] * u[1] + n[:, 2] * u[0]])
        over = at[:, 1] - ring.sample(w.ground[0], at[:, 0], at[:, 2])
        Q = Q[(over[Q] > -.5).any(1)]
        if not len(Q):
            continue
        p = at[Q[:, :3]]
        if (np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]) * N[Q[:, 0]]).sum() < 0:
            Q = Q[:, ::-1]
        use, inv = np.unique(Q, return_inverse=True)
        at, N, Q = at[use], N[use], inv.reshape(-1, 4)
        # it is painted as the walls about it are, but its own crest is the brink that the rain runs from
        gx, gz = ring.centres()
        a, b = _local(q, gx, gz)
        n_ = len(q["top"])
        crest = np.interp(np.clip(a, 0, n_ - 1), np.arange(n_), q["top"]) + 2.5
        mine = (a > lo - 8) & (a < hi + 8) & (np.abs(b - q["side"].mean()) < np.ptp(q["side"]) + 8)
        C, A = cliffs._paint(w, 0, rock, tint, at, N, v, {**look, "top": np.where(mine, crest, look["top"]).astype(np.float32), "bare": None, "green": None})
        A = np.asarray(A, float)
        A[:, 0] = np.clip(A[:, 0] * (1 - .38 * np.clip(-N[:, 1], 0, 1)), .3, 1)  # (the sky is on its other side)
        out.append((at.astype(np.float32), N.astype(np.float32), C.astype(np.float32), A.astype(np.float32), Q))
    return out


def line(w) -> np.ndarray:
    """Points along the arch nearest to the middle, from foot to foot."""
    near = min(w.data.get("arches") or [], key=lambda q: float(np.hypot(*q["middle"])), default=None)
    if near is None or np.hypot(*near["middle"]) > 220:
        return np.zeros((0, 2))
    lo, hi, _ = _profile(near)
    s = np.clip(np.linspace(lo, hi, max(3, min(12, int((hi - lo) / 5) + 1))), 0, len(near["top"]) - 1)
    return np.column_stack(_world(near, s, near["side"][np.rint(s).astype(int)].mean(1)))


def _strolls(w) -> np.ndarray:
    """Where people walk by the sea: every 14 m of the mapped beaches and of the footpaths, and the lookouts. Nothing where no arch stands in the sea."""
    if w.data.get("ocean") is None or not w.data.get("arches"):
        return np.zeros((0, 2))
    near, out = w.data["near"], []
    for f in near.get("land", []) + near.get("land_use", []):
        if f.props.get("class") in ("beach", "sand", "shingle") and f.geom.geom_type in ("Polygon", "MultiPolygon"):
            a, b, c, d = f.geom.bounds
            x, z = (v.ravel() for v in np.meshgrid(np.arange(a, c, 14.), np.arange(b, d, 14.)))
            on = shapely.contains_xy(f.geom, x, z)
            out.append(np.column_stack([x[on], z[on]]))
    for f in near.get("segment", []):
        if f.props.get("class") in ("path", "footway", "pedestrian", "steps") and f.geom.length > 14:
            out.append(shapely.get_coordinates(shapely.line_interpolate_point(f.geom, np.arange(0, f.geom.length, 14.))))
    return np.concatenate(out) if out else np.zeros((0, 2))


def _lived(w) -> np.ndarray:
    """the middles of the houses near by"""
    return np.array([f.geom.centroid.coords[0][:2] for f in w.data["near"].get("building", [])]).reshape(-1, 2)


def views(w, reach: float, free) -> list[tuple]:
    """Where one stands before such a rock with the sky in its opening, as views._found takes them, each with its lens. `free(x, z)` says where one can stand."""
    out = []
    posts = np.array([f.geom.coords[0][:2] for f in w.data["near"].get("infrastructure", []) if f.geom.geom_type == "Point" and f.props.get("class") == "viewpoint"]).reshape(-1, 2)
    sun = geo.sun(w.frame.lat, w.frame.lon, w.when)
    strolls, lived = _strolls(w), _lived(w)
    for q in w.data.get("arches") or []:
        lo, hi, _ = _profile(q)
        a, b = q["open"]
        n, c = len(q["top"]), q["middle"]
        whole = np.clip(np.arange(np.ceil(lo), np.floor(hi) + 1).astype(int), 0, n - 1)
        foot, top, roof = float(np.median(q["low"][a:b])), float(q["top"][whole].max()), float(q["hi"][a:b].max())
        long, high = hi - lo, top - foot
        t = np.radians(np.arange(-48, 49, 8))
        away = np.linspace(1.1, 3.4, 12) * max(long, 1.2 * high)
        best = None
        for side in (1, -1):
            u = q["along"]
            normal = np.array([-u[1], u[0]]) * side
            T, D = (v.ravel() for v in np.meshgrid(t, away))
            x, z = (c[k] + D * (np.cos(T) * normal[k] + np.sin(T) * u[k]) for k in (0, 1))
            if len(strolls):  # by the sea also from the town's beach and the lookouts on the cliff, which is where its postcards are from
                off = strolls - c
                T1, D1 = np.arctan2(off @ u, off @ normal), np.hypot(*off.T)
                on = (np.abs(T1) < np.radians(56)) & (D1 > away[0]) & (D1 < 10 * max(long, 1.2 * high))
                T, D, x, z = np.append(T, T1[on]), np.append(D, D1[on]), np.append(x, strolls[on, 0]), np.append(z, strolls[on, 1])
            ok = w.grids[0].contains(x, z, 30) & free(x, z)
            for i in np.flatnonzero(ok):
                g = float(w.height(x[i], z[i])[0])
                eye = g + 1.65
                s = np.linspace(.04, .96, 40)
                # its feet, its span and the air in it are in sight
                seen = 0.
                for k, y in [(a, foot + 1.5), (b - 1, foot + 1.5), ((a + b) // 2, foot + .4 * (roof - foot)), (a, roof), (b - 1, roof)]:
                    X, Z = _world(q, float(k), float(q["side"][min(k, n - 1)].mean()))
                    seen += (w.height(x[i] + (X - x[i]) * s, z[i] + (Z - z[i]) * s, "top") < eye + (y - eye) * s + .4).all() / 5
                if seen < .55:
                    continue
                # and past it, along the same line, the land lies below or far off
                far = np.linspace(1.15, 9, 60)
                X, Z = x[i] + (c[0] - x[i]) * far, z[i] + (c[1] - z[i]) * far
                behind = float(np.degrees(np.arctan2(w.height(X, Z, "top") - eye, D[i] * far)).max())
                mid = float(np.degrees(np.arctan2(foot + .55 * (roof - foot) - eye, D[i])))
                sky = float(np.clip((mid - behind) / 4 + .5, 0, 1))
                yaw = float(np.degrees(np.arctan2(c[0] - x[i], -(c[1] - z[i])))) % 360
                lit = .5 if sun[0] <= 0 else .5 - .5 * np.cos(np.radians(yaw - sun[1]))
                worth = 1.4 * seen + 1.6 * sky + .8 * lit + .5 * np.cos(T[i]) - .25 * min(abs(off_by := D[i] / max(long, 1.2 * high) - 1.7), 1.7) - .07 * max(off_by - 1.7, 0) - .05 * max(eye - foot - 5, 0) - .012 * max(foot - eye - 10, 0)
                if len(posts):
                    worth += .5 * float(np.hypot(*(posts - (x[i], z[i])).T).min() < 15)
                if len(strolls):
                    worth += 1.3 * min(float((np.hypot(*(lived - (x[i], z[i])).T) < 300).sum()) / 40, 1)
                if best is None or worth > best[0]:
                    up, down = (float(np.degrees(np.arctan2(v - eye, D[i]))) for v in (top, foot))
                    wide = float(2 * np.degrees(np.arctan2(long / 2 * abs(np.cos(T[i])), D[i])))
                    lens = float(np.clip(max((up - down) / .55, wide / 1.5 / .62), 26, 58))
                    best = worth, float(x[i]), float(z[i]), yaw, lens, (up + down) / 2 + .04 * lens
        if best is not None:
            worth, x, z, yaw, lens, pitch = best
            out.append((3.6 + 1.2 * worth + max(1 - float(np.hypot(*c)) / 120, 0) - .3 * float(np.hypot(x, z)) / reach, x, z, yaw, pitch, None, q["name"], lens))
    return out
