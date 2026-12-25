"""Waterfalls. The map says where the streams run, and often where one falls; the survey says how far down.

Each fall is let go over the lip a strip at a time: thrown out by the speed the stream had, drawn down, slid along whatever
rock it meets and thrown out again where that drops away. The sheet of those paths, with the seconds since the lip at each
point, is what the viewer moves its water along."""
from __future__ import annotations

import math

import numpy as np
import shapely
from rasterio import Affine
from rasterio import features
from . import nd as ndimage

from . import surface

RUNS = ("river", "stream")
MOST = 60  # falls in one world
BROAD = 70  # metres of brink, from which on a fall is followed along it
STEP = .5  # metres between looks along a fall


def _streams(w):
    """The mapped courses of running water, downstream as they are drawn, and the points somebody has named as falls."""
    lines, points, seen = [], [], set()
    for scope in ("near", "mid"):
        for f in w.data[scope].get("water", []):
            i, c = f.props.get("id"), f.props.get("class")
            if i in seen:
                continue
            seen.add(i)
            if c == "waterfall" and f.geom.geom_type == "Point":
                points.append((f.geom.x, f.geom.y, f.name))
            elif c in RUNS and f.geom.geom_type in ("LineString", "MultiLineString"):
                lines += [(l, "sometimes" if f.props.get("is_intermittent") else c) for l in getattr(f.geom, "geoms", [f.geom])]
    return lines, points


def _running(w, over: float = 0.0) -> float:
    """How much of its water a stream that dries up for part of the year has now, 0 to 1: the rain and snow of this month and the
    last, against what the warmth takes; `over`: metres over the middle of the place, for down in a canyon it is hotter than on its rim."""
    if not getattr(w, "when", None) or not getattr(w, "frame", None):
        return .5
    from .sources import climate
    m, now = climate.months(w.frame.lat, w.frame.lon, w.origin_elevation + over), w.when.month - 1
    w.credits["climate"] = climate.CREDIT
    dry = float(m["warm"][now]) / 25 - 3.2 * float((m["wet"][now] + m["wet"][now - 1]) / 2)
    return float(np.clip((.7 - dry) / .5, 0, 1))


def _little(w, lines: list, lip, high: float) -> bool:
    """Whether no more than a kilometre of mapped stream lies above this lip: such a one drains a hillside, and runs while it is wet, whatever the map says of it."""
    at = shapely.Point(lip)
    on, rest, long = [], [], 0.0
    for l, _ in lines:
        (on if l.distance(at) < 3 else rest).append(l)
    while on:
        l = on.pop()
        p = shapely.get_coordinates(shapely.line_interpolate_point(l, np.arange(0, l.length + 25, 25)))
        long += 25 * float((w.height(p[:, 0], p[:, 1]) > high - 2).sum())
        if long > 1000 or np.abs(p).max() > w.grids[1].half * .95:  # (it goes on beyond what was asked of the map)
            return False
        joins = [q for q in rest if q.distance(l) < 2]
        rest = [q for q in rest if not any(q is j for j in joins)]
        on += joins
    return True


def _season(w, high: float) -> float:
    """How full a river comes to its brink this month, as its breadth goes, about 1. What falls as snow on the land it drains runs off when that
    melts, and breadth goes about as the square root of the water. `high`: the brink, in the world's metres."""
    if not getattr(w, "when", None) or not getattr(w, "frame", None):
        return 1.0
    from .sources import climate
    far = next((h for h in reversed(w.ground[:3]) if h is not None))
    over = far[far > high]
    w.credits["climate"] = climate.CREDIT
    lat, lon = w.frame.lat, w.frame.lon
    base, runs = w.origin_elevation + float(over.mean() if over.size else high), np.zeros(12)
    for more in (0, 400, 900) if base > 500 else (0,):  # among mountains it comes from higher than this world reaches
        m, snow, last = climate.months(lat, lon, base + more), 0.0, 0.0
        for i in range(36):
            warm, falls_ = float(m["warm"][i % 12]), 9 * 30.4 * float(m["wet"][i % 12])  # millimetres: a wet day brings about nine
            white = np.clip((2 - warm) / 5, 0, 1)
            snow += falls_ * white
            melt = min(snow, 60 * max(warm, 0))
            snow -= melt
            out = max(falls_ * (1 - white) + melt - 6 * max(warm, 0), .06 * falls_)
            last = .6 * out + .4 * last  # and some of it is a month on its way
            if i > 23:
                runs[i % 12] += last
    x = w.when.month - 1 + (w.when.day - 15.5) / 30.5
    now = np.interp(x, np.arange(-1, 13), runs[np.r_[11, np.arange(12), 0]])
    return float(np.clip((now / max(runs.mean(), 1e-6)) ** .45, .7, 1.8))


def _drops(w, lines, points):
    """Where a stream comes down as good as sheer: lip, foot, the fall between, and what stream it is."""
    out = []
    named = np.array([p[:2] for p in points]) if points else np.zeros((0, 2))
    for ring in (0, 1):
        g = w.grids[ring]
        box = shapely.box(g.cx - g.half, g.cz - g.half, g.cx + g.half, g.cz + g.half).buffer(-3 * g.cell)
        inner = shapely.box(*(np.array([-1, -1, 1, 1]) * w.grids[0].half + np.array([w.grids[0].cx, w.grids[0].cz] * 2))) if ring else None
        ds, look = (1.0, 7) if ring == 0 else (4.0, 5)
        low = ndimage.gaussian_filter(w.ground[ring], 1.0 if ring == 0 else .5)
        for line, kind in lines:
            part = line.intersection(box)
            if inner is not None:
                part = part.difference(inner)
            for l in getattr(part, "geoms", [part]):
                if l.geom_type != "LineString" or l.length < 6 * ds:
                    continue
                s = np.arange(0, l.length, ds)
                p = shapely.get_coordinates(shapely.line_interpolate_point(l, s))
                h = g.sample(low, p[:, 0], p[:, 1])
                if len(h) <= look + 2:
                    continue
                if h[-1] > h[0] + 5:  # drawn the wrong way
                    p, h = p[::-1], h[::-1]
                fall = (h[:-look] - h[look:]) / (look * ds)
                known = np.zeros(len(fall), bool)
                if len(named):
                    known = np.min(np.hypot(p[:len(fall), None, 0] - named[None, :, 0], p[:len(fall), None, 1] - named[None, :, 1]), 1) < 70
                sheer = fall > np.where(known, .55, 1.0) * (1 if ring == 0 else .75)
                # from where it is sheer, as far up and down as it stays steep
                lab, k = ndimage.label(sheer | (fall > np.where(known, .30, .7)))
                steep = np.isin(lab, np.unique(lab[sheer])) & (lab > 0)
                steep = ndimage.binary_closing(np.pad(steep, 12), iterations=int(5 / ds))[12:-12]
                lab, k = ndimage.label(steep)
                for i in range(1, k + 1):
                    a = np.flatnonzero(lab == i)
                    a, b = a[0], min(a[-1] + look, len(h) - 1)
                    top, foot = h[a:a + 3].max(), h[max(a, b - 3):b + 1].min()
                    # Water does not climb to its own fall: a line that lay as low a little way up has only strayed onto the river's bank.
                    if not known[a:min(b, len(known))].any() and a and h[max(0, a - int(400 / ds)):a].min() < foot + .4 * (top - foot):
                        continue
                    if top - foot >= (3 if known[a:min(b, len(known))].any() else 5) * (1 if ring == 0 else 2.5):
                        # a coarse survey never saw the foot: it is veiled in spray, and the slope is drawn on through it until the valley runs level
                        c, k10 = b, max(1, int(10 / ds))
                        while c + k10 < len(h) and h[c] - h[c + k10] > .07 * k10 * ds and (c - a) * ds < 2.6 * (top - foot):
                            c += 1
                        out.append((p[a], p[b], float(top - foot), kind, ring, p[c]))
    out.sort(key=lambda t: -t[2])
    kept = []
    for t in out:
        if all(np.hypot(*((t[0] + t[1]) / 2 - (q[0] + q[1]) / 2)) > 12 + .2 * q[2] for q in kept):
            kept.append(t)
    return kept[:MOST]


def _great(w) -> list[dict]:
    """The great falls, broader than one straight sheet can be: where a mapped river drops off along a line, a horseshoe or a mile of steps, that line itself.
    Each is a brink (n x 2, the water going over to its right as one walks along it), with the height it falls, the level of the pool, and its ring."""
    out = []
    rivers = [f.geom for scope in ("near", "mid") for f in w.data[scope].get("water", []) if f.geom.geom_type in ("Polygon", "MultiPolygon") and "river" in (f.props.get("class"), f.props.get("subtype"))]
    if not rivers:
        return out
    for ring in (0, 1):
        g, H = w.grids[ring], w.ground[ring]
        inner = shapely.box(*(np.array([-1, -1, 1, 1]) * (w.grids[0].half - 4 * w.grids[0].cell) + np.array([w.grids[0].cx, w.grids[0].cz] * 2))) if ring else None
        wet = surface.rasterize([(q, 1) for q in rivers], g) > 0
        k = 2 * int(round((8 if ring == 0 else 16) / g.cell)) + 1
        low = ndimage.gaussian_filter(H, .8)
        top, foot = ndimage.maximum_filter(low, k), ndimage.minimum_filter(low, k)
        sheer = (top - foot > max(7, .6 * k * g.cell)) & wet
        if sheer.sum() * g.cell ** 2 < BROAD * 8:
            continue
        lab, n = ndimage.label(ndimage.binary_closing(np.pad(sheer, 8), iterations=2 if ring else 5)[8:-8, 8:-8] & wet)
        # Half way down, as the brink and the foot lie round about: a slope that the survey made up under the spray has its own middle elsewhere
        s = 40 / g.cell
        share = ndimage.gaussian_filter(sheer.astype(float), s) + 1e-9
        hi, lo = (ndimage.gaussian_filter(np.where(sheer, f(low, 2 * k + 1), 0), s) / share for f in (ndimage.maximum_filter, ndimage.minimum_filter))
        for i, at in enumerate(ndimage.find_objects(lab), 1):
            at = tuple(slice(max(0, a.start - 2 * k), a.stop + 2 * k) for a in at)
            m = ndimage.binary_dilation(lab[at] == i, iterations=k) & wet[at]
            if (lab[at] == i).sum() * g.cell ** 2 < BROAD * 8:
                continue
            above = m & (low[at] > (hi + lo)[at] / 2)
            for q, big in ((above, 1), (m & ~above, 0)):  # (a boulder is no brink)
                l2, n2 = ndimage.label(q)
                small = np.flatnonzero(np.r_[False, ndimage.sum_labels(q, l2, np.arange(1, n2 + 1)) * g.cell ** 2 < 900])
                above = np.where(np.isin(l2, small) & (l2 > 0), not big, above)
            if not above.any() or not (m & ~above).any():  # rapids among boulders, with no brink between two waters
                continue
            t = Affine(g.cell, 0, g.cx - g.half + at[1].start * g.cell, 0, g.cell, g.cz - g.half + at[0].start * g.cell)
            area = lambda v: shapely.union_all([shapely.geometry.shape(q) for q, _ in features.shapes(v.astype(np.uint8), mask=v, transform=t)])
            line = shapely.line_merge(area(above).boundary.intersection(area(m & ~above).buffer(.1 * g.cell)))
            for l in getattr(line, "geoms", [line]):
                if l.geom_type != "LineString" or l.length < BROAD:
                    continue
                l = l.simplify(1.5 * g.cell)  # (along the cells' own edges it is four parts in three too long)
                p = shapely.get_coordinates(shapely.line_interpolate_point(l, np.arange(0, l.length, 2.0)))
                p = ndimage.gaussian_filter1d(p, 4 if ring == 0 else 10, axis=0, mode="nearest")
                if inner is not None:
                    a = np.flatnonzero(~shapely.contains_xy(inner, p))
                    p = p[a[0]:a[-1] + 1] if len(a) else p[:0]
                long = float(np.hypot(*np.diff(p, axis=0).T).sum()) if len(p) > 1 else 0
                if long < BROAD:
                    continue
                right = _right(p)
                up, down = (g.sample(low, *(p + f * .5 * k * g.cell * right).T) for f in (-1, 1))
                if np.median(up - down) < 0:
                    p, right, up = p[::-1], -right[::-1], down[::-1]
                # A great river comes to its brink over level ground. Where the land goes on climbing there, or the map has none of the river, it is the river's own bank,
                # that a coarse survey let hang out over the water (Machu Picchu's gorge had six such falls).
                back = [p - f * right for f in (25, 40, 60)]
                if np.mean([g.sample(wet.astype(np.float32), *q.T) > .5 for q in back]) < .6 or np.median(g.sample(low, *back[2].T) - g.sample(low, *back[0].T)) > 12:
                    continue
                # the pool: the lowest it gets within reach, for under the spray no survey sees the foot
                pool = np.min([g.sample(low, *(p + f * right).T) for f in np.arange(8, 70, 4.0)], 0)
                pool = float(np.median(pool))
                if np.median(up) - pool > 7:
                    out.append(dict(line=p, high=float(np.median(up)) - pool, pool=pool, long=long, ring=ring))
    return out


def _mapped(w) -> list[dict]:
    """The great falls that the map draws as lines of their own, between the river above and the river below. A coarse survey lays such a gorge down as a slope
    from end to end (Iguazu had no fall in it at all), so these are read off the map, and only their height off the survey: from the brink down to where the river
    below lies some hundred metres on. That reach of it is laid as low, for a river runs out of its pool nearly level. `gorge` is that water."""
    seen, lines, waters = set(), [], []
    for scope in ("near", "mid"):
        for f in w.data[scope].get("water", []):
            if f.props.get("id") in seen:
                continue
            seen.add(f.props.get("id"))
            if f.geom.geom_type in ("LineString", "MultiLineString") and f.props.get("class") == "waterfall":
                lines.append(f.geom)
            elif f.geom.geom_type in ("Polygon", "MultiPolygon") and f.geom.area > 2000 and f.props.get("subtype") in ("river", "water"):
                waters.append(f.geom.buffer(0))
    if not lines or len(waters) < 2:
        return []
    out = []
    g, H = w.grids[0], w.ground[0]
    inner = shapely.box(g.cx - g.half + 8, g.cz - g.half + 8, g.cx + g.half - 8, g.cz + g.half - 8)
    all_ = shapely.line_merge(shapely.unary_union(lines).simplify(.5))
    for l in getattr(all_, "geoms", [all_]):
        if l.length < 25:
            continue
        p = shapely.get_coordinates(shapely.line_interpolate_point(l, np.arange(0, l.length, 2.0)))
        p = ndimage.gaussian_filter1d(p, 2, axis=0, mode="nearest")
        if len(p) < 12:
            continue
        side = lambda q, f: next((i for i, v in enumerate(waters) if shapely.contains_xy(v, *(q + f))), -1)
        right = _right(p)
        # the low side is to the right as the map draws it, unless the ground says clearly that it is not
        far = [np.median(w.height(*(p + f * right).T)) for f in (-60, 60)]
        if far[1] - far[0] > 5:
            p, right = p[::-1], -right[::-1]
        over = np.array([side(q, -10 * r) for q, r in zip(p, right)]), np.array([side(q, 10 * r) for q, r in zip(p, right)])
        ok = (over[0] >= 0) & (over[1] >= 0) & (over[0] != over[1]) & shapely.contains_xy(inner, p)
        ok = ndimage.binary_closing(np.pad(ok, 8), iterations=7)[8:-8]
        lab, n = ndimage.label(ok)
        for i in range(1, n + 1):
            k = np.flatnonzero(lab == i)
            if len(k) * 2 < 25:
                continue
            q, r = p[k], right[k]
            below = np.bincount(over[1][k][over[1][k] >= 0]).argmax()
            brink = shapely.LineString(q)
            # the river below, as far as another fall crosses it
            reach = shapely.difference(waters[below].intersection(brink.buffer(900)), shapely.unary_union([o.buffer(1) for o in lines if o.distance(brink) > 30]) if any(o.distance(brink) > 30 for o in lines) else shapely.Point())
            reach = min(getattr(reach, "geoms", [reach]), key=lambda v: v.distance(shapely.Point(*(q + 10 * r)[len(q) // 2])))
            g1 = w.grids[1]
            x, z = np.broadcast_arrays(*g1.centres())
            lies = w.ground[1][shapely.contains_xy(reach.buffer(-6), x, z)]
            if len(lies) < 12:
                continue
            top, pool = float(np.median(g.sample(H, *(q - 15 * r).T))), float(np.percentile(lies, 8))
            if top - pool > 7:
                out.append(dict(line=q, high=top - pool, pool=pool, long=float(brink.length), ring=0, gorge=reach))
    for a in out:  # what goes over side by side lands in one pool
        low = min(b["pool"] for b in out if b["gorge"].distance(a["gorge"]) < 1)
        a["high"], a["pool"] = a["high"] + a["pool"] - low, low
    return out


def _dig(w, great: list[dict]) -> None:
    """The river below a mapped fall lies as low as its pool all the way up to the brink, in every ring that shows it."""
    for r in (0, 1):
        g, H = w.grids[r], w.ground[r]
        for b in great:
            if b.get("gorge") is None:
                continue
            m = surface.rasterize([(b["gorge"], 1)], g) > 0
            H = np.where(m, np.minimum(H, b["pool"]), H)
        w.ground[r] = H.astype(np.float32)


def _right(p: np.ndarray) -> np.ndarray:
    e = np.gradient(p, axis=0)
    return np.stack([-e[:, 1], e[:, 0]], -1) / np.hypot(*e.T).clip(1e-6)[:, None]


def _stand(w, b: dict) -> bool:
    """Under a great fall no laser reaches the ground, and its survey draws flat slopes from the brink to the first water it saw. The rock is stood up again under the
    brink, and the pool goes in to its foot. Not where it saw boulders lie below."""
    g, H = w.grids[b["ring"]], w.ground[b["ring"]]
    x, z = g.centres()
    p, right = b["line"], _right(b["line"])
    from scipy.spatial import cKDTree
    far = 1.6 * b["high"] + 10
    d, i = cKDTree(p).query(np.stack([x.ravel(), z.ravel()], -1), distance_upper_bound=far)
    d, i = d.reshape(H.shape), np.minimum(i, len(p) - 1).reshape(H.shape)
    side = (x - p[i, 0]) * right[i, 0] + (z - p[i, 1]) * right[i, 1]
    below = np.isfinite(d) & (side > 0) & (np.abs(side) > .8 * d) & (H > b["pool"] + 1.5)
    if b["ring"] == 0:
        # Between the points it has a survey runs straight, over boulders it does not
        share = ndimage.gaussian_filter(below * (np.abs(ndimage.laplace(H)) < .02).astype(float), 6) / (ndimage.gaussian_filter(below.astype(float), 6) + 1e-6)
        if (below := below & (share > .4)).sum() < 50:
            return False
    rubble = b["pool"] + np.clip(.10 * b["high"] - .5 * side, -1.5, None)
    soft = np.clip(ndimage.gaussian_filter(below.astype(float), 1.5 if b["ring"] == 0 else .5) * 2, 0, 1) * (side > 0) if b["ring"] == 0 else below
    w.ground[b["ring"]] = (H + soft * (np.minimum(H, rubble) - H)).astype(np.float32)
    return True


def _pieces(brink: dict) -> list[dict]:
    """A brink cut where it bends into sheets nearly straight, each with its lip, the way its water goes, and whether its first and its last strip go on in the next."""
    p = ndimage.gaussian_filter1d(brink["line"], 8, axis=0, mode="nearest")  # (each strip finds its own lip, a few metres before or behind this)
    p += brink["line"].mean(0) - p.mean(0)
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    e = np.gradient(p, axis=0)
    bend = np.r_[0, np.cumsum(np.abs(np.diff(np.unwrap(np.arctan2(e[:, 1], e[:, 0])))))]
    n = max(1, math.ceil(max(d[-1] / 60, bend[-1] / math.radians(28))))
    toll = d / d[-1] + (bend / bend[-1] if bend[-1] > .5 else 0)  # short where it bends, long where it runs straight
    cut = np.interp(np.linspace(0, toll[-1], n + 1), toll, d)
    out = []
    for i in range(n):
        a, b = (np.array([np.interp(t, d, p[:, j]) for j in (0, 1)]) for t in cut[i:i + 2])
        c = b - a
        wide = float(np.hypot(*c))
        if wide > 3:
            out.append(dict(lip=(a + b) / 2, way=np.array([-c[1], c[0]]) / wide, wide=wide, start=float(cut[i]), long=float(d[-1]), joined=(i < n - 1, i > 0)))
    return out


def _across(w, lip, foot, way, kind, high):
    """How broad the stream is as it reaches the lip."""
    n = np.array([-way[1], way[0]])
    found, below = [], []
    for back in (4, 10, 18, 28, 40):
        c = lip - way * back
        for q in w.data["_running"]:
            if not q.dwithin(shapely.Point(c), 6):
                continue
            cut = q.intersection(shapely.LineString([c - n * 90, c + n * 90]))
            for s in getattr(cut, "geoms", [cut]):
                if s.geom_type == "LineString" and s.distance(shapely.Point(c)) < 6:
                    found.append(s.length)
    # the same water runs on below, and often the map draws it better there
    for on in (12, 25, 40):
        c = foot + way * on
        for q in w.data["_running"]:
            if q.dwithin(shapely.Point(c), 6):
                cut = q.intersection(shapely.LineString([c - n * 90, c + n * 90]))
                below += [s.length for s in getattr(cut, "geoms", [cut]) if s.geom_type == "LineString" and s.distance(shapely.Point(c)) < 6]
    if found or below:
        return float(np.clip(max(np.median(found[:3]) if found else 0, .45 * np.median(below) if below else 0), 2, 160))
    return (6.5 if kind == "river" else 2.4) * (1 + min(high, 60) / 120)


def _sheet(w, lip, foot, high, kind, ring, moved=False, part=None):
    """`part`: this is one piece of a great fall (_pieces), and goes over where that says."""
    g = w.grids[ring]
    mid = (lip + foot) / 2
    # straight down the hill, as the slope about it lies; the mapped line only says where
    reach = max(4 * g.cell, 6)
    o = np.arange(-reach, reach + .1, g.cell / 2 if ring == 0 else 2)
    X, Z = np.meshgrid(mid[0] + o, mid[1] + o)
    y = w.height(X.ravel(), Z.ravel()).reshape(X.shape)
    gz, gx = np.gradient(ndimage.gaussian_filter(y, 1), o[1] - o[0])
    way = -np.array([gx.mean(), gz.mean()])
    down = foot - lip
    way = way / max(np.hypot(*way), 1e-6) + .35 * down / max(np.hypot(*down), 1e-6)
    way /= np.hypot(*way)
    if part:
        way, moved = part["way"], True
    n = np.array([-way[1], way[0]])
    wide = part["wide"] if part else _across(w, lip, foot, way, kind, high)
    if kind != "sometimes":
        if "_season" not in w.data:
            w.data["_season"] = _season(w, float(w.height(lip[:1], lip[1:])[0]))
        season = w.data["_season"]
        wide *= 1 if part else min(season, 1)  # the map has its brink as broad as it gets
    else:
        season = 1.0
    cols = int(np.clip(round(wide / ((.6 if wide < 24 and wide > 1.1 * high and high < 16 and not part else 1.2) if ring == 0 else 3)), 3, 40)) + 1
    c = np.linspace(-wide / 2, wide / 2, cols)
    run = float(np.dot(down, way))
    s = np.arange(-18 - 2 * g.cell, max(run, 0) + 30 + 2 * g.cell, STEP)
    P = lip[None, None] + n[None, None] * c[:, None, None] + way[None, None] * s[None, :, None]
    H = w.height(P[..., 0].ravel(), P[..., 1].ravel()).reshape(cols, len(s))
    k = int(3 / STEP) if ring == 0 else int(8 / STEP)
    slope = (H[:, :-k] - H[:, k:]) / (k * STEP)
    # each strip's own lip: where it first turns steep, near where the middle one does
    at0 = int(np.argmin(np.abs(s)))
    edge = np.full(cols, -1)
    for i in range(cols):
        j = np.flatnonzero(slope[i] > (.75 if ring == 0 else .5))
        j = j[H[i, j] > H[:, at0].min() - .35 * high] if len(j) else j
        if len(j):
            edge[i] = j[np.argmin(np.abs(j - at0))] if ring else j[0]
    ok = edge >= 0
    if ok.sum() < max(2, .4 * cols):
        return None
    edge = np.interp(np.arange(cols), np.flatnonzero(ok), edge[ok])
    edge = np.clip(ndimage.median_filter(edge, 3, mode="nearest"), 2, len(s) - 4).astype(int)
    brim = H[np.arange(cols), np.maximum(edge - 1, 0)]
    level = np.percentile(brim, 30) + .25
    wet = brim < level + (.9 if ring == 0 else 3) + 2 * max(season - 1, 0)  # and the more there is, the higher it stands there
    if part:
        wet[:] = True
    if wet.sum() < 2:
        return None
    if not moved and wet[0] != wet[-1]:  # the map's line keeps to one side of the brink: the water goes on past this end, and the other lies dry
        dry = int(np.argmax(wet)) if wet[-1] else -int(np.argmax(wet[::-1]))
        if abs(dry) > .15 * cols:
            by = n * dry * (c[1] - c[0])
            better = _sheet(w, lip + by, foot + by, high, kind, ring, True)
            if better is not None and better["wide"] > 1.1 * wet.mean() * wide and better["high"] > .85 * high:
                return better
    floor = np.array([H[i, edge[i]:].min() for i in range(cols)])
    bottom = max(float(np.median(floor[wet])), float(np.median(brim[wet])) - high * 1.35)
    drop = float(np.median(brim[wet])) - bottom
    if drop < 2.5:
        return None

    # let it go
    off = .9 if ring == 0 else 2.0
    r = np.random.default_rng(int(abs(lip[0]) * 7 + abs(lip[1])) % 2**31)
    # Water comes to a brink in one smooth line, however the survey's cells step along it: out to where the land about ends.
    reach = lambda m: m / max(wide / (cols - 1), .1)
    S = ndimage.maximum_filter1d(s[np.maximum(edge - 1, 0)].astype(float), 2 * int(np.ceil(reach(1.2))) + 1, mode="nearest")
    S = ndimage.gaussian_filter1d(S, reach(2.5), mode="nearest")
    Y = np.maximum(np.minimum(brim, level), brim - .1) + .12
    vs = np.full(cols, 1.6 + .25 * math.sqrt(min(wide, 40))) * ndimage.gaussian_filter1d(r.uniform(.6, 1.4, cols), max(1, reach(2)))
    if part:  # so broad a river comes deep and fast, and what goes over beside the seam goes over it alike
        along = part["start"] + wide / 2 - c  # (the strips are counted against the way the brink runs)
        vs = (1.6 + .25 * math.sqrt(min(part["long"], 300))) * (1 + .12 * np.sin(along / 9) + .1 * np.sin(along / 3.7 + 1))
    vy, dt, t = np.zeros(cols), .04, 0.0
    path, air, live = [np.stack([S, Y, np.zeros(cols), np.zeros(cols)], -1)], np.zeros(cols), np.ones(cols, bool)
    for _ in range(700):
        v = np.hypot(vs, vy)
        vy = vy - (9.81 * dt) * (1 - np.minimum(v / 30, 1) ** 2)
        vs = vs * (1 - .25 * dt)
        S2, Y2 = S + vs * dt, Y + vy * dt
        clear = np.clip((S2 - path[0][:, 0]) / 4, .1, 1) * off  # it lies on the brink, and stands clear of the crags below
        rock = np.array([np.interp(S2[i], s, H[i]) for i in range(cols)]) + clear
        ahead = np.array([np.interp(S2[i] + .5, s, H[i]) for i in range(cols)]) + clear
        hit = Y2 < rock
        a = np.clip(ahead - rock, -4, .3) / .5
        speed = np.hypot(vs, vy) * (1 - .7 * dt)
        L = np.hypot(1, a)
        vs = np.where(hit, np.maximum(speed / L, 1.2), vs)
        vy = np.where(hit, speed * a / L, vy)
        Y2 = np.where(hit, rock, Y2)
        air = np.where(hit, 0, air + dt)
        S, Y = np.where(live, S2, S), np.where(live, Y2, Y)
        t += dt
        path.append(np.stack([S, Y, np.full(cols, t), np.clip(air / .4, 0, 1)], -1))
        live &= (Y > bottom + .25) & (S < s[-1] - 1)
        # it has come down once the ground runs level again
        flat = np.array([np.interp(S[i], s, H[i]) - np.interp(S[i] + 5, s, H[i]) for i in range(cols)]) < 1.1
        live &= ~(flat & hit & (Y < bottom + .3 * drop))
        if not live.any():
            break
    path = np.stack(path, 1)  # strip, step, (along, height, seconds, in the air)
    # Where the wall turns out beside a fall, a strip let go there would only run down its corner: the water keeps to the hollow
    # it has worn, and the outline on the map was drawn too broad.
    j = np.argmin(np.abs(path[..., 1] - (bottom + .3 * drop)), 1)
    past = path[np.arange(cols), j, 0]
    past -= np.median(past[wet])
    corner, keep = (past > max(3, .07 * drop)) & (not part), wet.copy()
    for order in (range(cols), range(cols - 1, -1, -1)):
        for i in order:
            if wet[i] and not corner[i]:
                break
            keep[i] = False
    if keep.sum() >= max(2, .4 * wet.sum()):
        wet = keep
    # one strip that lands on a ledge must not run out over the pool by itself: it comes down no farther out than those beside it
    most = ndimage.median_filter(path[:, -1, 0], 9, mode="nearest") + 1
    rows = int(np.clip(drop / (1.2 if ring == 0 else 4), 8, 44)) + 1
    V = np.zeros((cols, rows, 8), np.float32)
    for i in range(cols):
        q = path[i]
        over = np.flatnonzero((q[:, 0] > most[i]) & (q[:, 1] < bottom + .12 * drop))
        q = q[:max(3, over[0])] if len(over) else q
        d = np.concatenate([[0], np.cumsum(np.hypot(np.diff(q[:, 0]), np.diff(q[:, 1])))])
        stop = max(2, int(np.argmax(q[:, 1] <= q[-1, 1] + .015 * (q[0, 1] - q[-1, 1]))) + 1)
        at = d[stop - 1] * np.linspace(0, 1, rows) ** 1.35  # closer where it bends over the brink
        a = np.stack([np.interp(at, d[:stop], q[:stop, k]) for k in range(4)], -1)
        base = lip + n * c[i]
        V[i, :, 0], V[i, :, 2] = base[0] + way[0] * a[:, 0], base[1] + way[1] * a[:, 0]
        V[i, :, 1], V[i, :, 4], V[i, :, 5] = a[:, 1], a[:, 2], a[:, 3]
        V[i, :, 7] = at / d[stop - 1]
    # Strips that struck a ledge have been longer on their way than those beside them. Drawn so, whatever is laid across both is torn to
    # chevrons; real water drags what falls beside it along. So the seconds go by height, and by strip only gently.
    if wet.sum() > 2:
        y = np.linspace(V[wet, :, 1].max(), V[wet, :, 1].min(), 200)
        T = np.median([np.interp(-y, -np.minimum.accumulate(v[:, 1]), v[:, 4]) for v in V[wet]], 0)
        T = np.maximum.accumulate(ndimage.gaussian_filter1d(T, 3, mode="nearest"))
        by = np.interp(-V[..., 1], -y, T)
        by = by + .5 * ndimage.gaussian_filter(V[..., 4] - by, (max(1, 5 / max(wide / (cols - 1), .1)), rows / 8), mode="nearest")
        # over the brink itself it runs level, and height says nothing of when: there each keeps its own
        f = np.clip((V[:, :1, 1] - V[..., 1]) / 3, 0, 1)
        V[..., 4] = np.maximum.accumulate(V[..., 4] + f * (by - V[..., 4]), 1).clip(0)
    if wet.any():
        if not part:  # (a great river is as deep all along, and its pieces must agree where they meet)
            V[..., 4] = _from_the_brink(V, wet, reach(2))
        # The survey's rim goes up and down from cell to cell. Water a foot or two deep closes over that, or it stands against the sky in steps.
        near = np.flatnonzero(wet)[np.abs(np.arange(cols)[:, None] - np.flatnonzero(wet)[None]).argmin(1)]  # (a dry strip counts as the last wet one beside it)
        y = V[near, :, 1]
        level = ndimage.gaussian_filter1d(ndimage.maximum_filter1d(y, 2 * int(np.ceil(reach(1.5))) + 1, axis=0, mode="nearest"), max(reach(2), .5), axis=0, mode="nearest")
        V[..., 1] += np.clip(level - y, 0, .4) * np.clip(1 - (y[:, :1] - y) / 5, 0, 1)
    if ring == 0 and not part and wet.sum() > 3 and kind != "sometimes":
        _one_brink(V, wet, way, c, drop)
    if wet.any():  # air gets into it and it spreads as it falls, most at its sides
        spread = .14 * (c - c[wet].mean())
        if part:  # but not where it goes on in the next piece
            spread = np.where(spread < 0, 0 if part["joined"][0] else spread, 0 if part["joined"][1] else spread)
        out = spread[:, None] * np.clip((V[:, :1, 1] - V[..., 1]) / max(drop, 1), 0, 1)
        if not part:
            out += _edges(c, wet, out.shape[1], wide, drop, np.random.default_rng(int(wide * 10 + drop)))
        V[..., 0] += n[0] * out
        V[..., 2] += n[1] * out
    V[:, -1, 1] = np.minimum(V[:, -1, 1], ndimage.median_filter(V[:, -1, 1], 9, mode="nearest")) - min(1.5, .05 * drop)  # and into the pool, wherever its surface lies
    # it frays toward its sides, and where a strip has no water
    side = ndimage.distance_transform_edt(np.pad(wet, 1))[1:-1] - 1
    if part:
        far = np.arange(cols, dtype=float)
        side = np.minimum(cols if part["joined"][0] else far, cols if part["joined"][1] else far[::-1])
    V[..., 3] = ((part["start"] + wide / 2 - c) * (.62 if part["long"] > 300 else 1) if part else c + r.uniform(0, 50))[:, None]  # (the deeper the river, the broader its folds)
    V[..., 6] = np.minimum(np.where(wet, side, 0) / max(1.0, wet.sum() / 2), 1)[:, None]
    if ring == 0 and not part and drop < 16 and wide > 1.1 * drop and wet.sum() > 6:
        V[..., 6] = np.minimum(V[..., 6], _strands(c, wet, drop, V.shape[1]))
    if part and part["long"] > 300:  # (up to 2 where a great river goes over metres deep, which it does not at its shores: it takes a seventh of its brink to get there)
        far = part["start"] + wide / 2 - c
        far = np.minimum(far, part["long"] - far).clip(0)
        V[..., 6] = (np.minimum(far / 12, 1) + np.minimum(far / (.15 * part["long"]), 1))[:, None]
    a = (np.arange(cols - 1)[:, None] * rows + np.arange(rows - 1)[None])[(wet[:-1] | wet[1:])].ravel()
    T = np.stack([a, a + 1, a + rows, a + rows, a + 1, a + rows + 1], -1).reshape(-1, 3)
    ends = V[wet, -1]
    return dict(verts=V.reshape(-1, 8), tris=T, top=float(np.median(V[wet, 0, 1])), foot=[round(float(v), 2) for v in np.median(ends[:, :3], 0)], way=[round(float(v), 3) for v in way],
                high=float(np.median(V[wet, 0, 1]) - np.median(ends[:, 1])), wide=float(wet.sum() / cols * wide), ring=ring, name=None, air=float(V[wet, :, 5].mean()), rows=rows)


def _strands(c: np.ndarray, wet: np.ndarray, drop: float, rows: int) -> np.ndarray:
    """A low fall broader than it is high goes over in strands, with rock standing dry between them: Kirkjufellsfoss in three. 0 in the midst of such a gap, by strip and
    by height, and 1 where nothing of it is felt; a gap closes a little toward the pool, as the strands spread. Where the gaps lie is made up."""
    a, b, r = c[wet].min(), c[wet].max(), np.random.default_rng(int(np.ptp(c[wet]) * 10 + drop) + 5)
    n = int(np.clip(round((b - a) / (.42 * drop + 1)), 2, 5))
    at = a + (b - a) * (np.arange(1, n) + r.uniform(-.16, .16, n - 1)) / n
    broad = r.uniform(.25, .6, n - 1)  # half of each, metres
    t = np.linspace(0, 1, rows)
    off = np.min([(np.abs(c - q)[:, None] - g * (1 - .7 * t)[None]) for q, g in zip(at, broad)], 0)
    return np.clip(off / (.2 * (b - a) / n), 0, 1)


def _edges(c: np.ndarray, wet: np.ndarray, rows: int, wide: float, drop: float, r: np.random.Generator) -> np.ndarray:
    """How far each strip stands out or in at each height, in metres: the columns at a fall's two sides come loose of it, lean out, thin and close up again, each side in its own way.
    Without that a fall is a ruled band from its brink to its pool."""
    side = np.clip((c - c[wet].mean()) / max(np.ptp(c[wet]) / 2, .1), -1.2, 1.2)
    t = np.linspace(0, 1, rows)
    out = np.zeros((len(c), rows))
    for way in (1, -1):
        long = np.clip(18 / max(drop, 1), .16, .6)  # a bend for every twenty metres or so
        k = np.arange(-1, int(1 / long) + 4)
        bend = np.interp(t, k * long + r.uniform(-.5, 0) * long, r.uniform(-1, 1, len(k)))
        bend = ndimage.gaussian_filter1d(bend, max(long * rows / 3, .5), mode="nearest")
        out += np.clip((side * way - .35) / .65, 0, 1.3)[:, None] ** 1.5 * (bend * min(.05 * wide, .025 * drop) * np.clip(2.5 * t, 0, 1))[None]
    return out


def _one_brink(V: np.ndarray, wet: np.ndarray, way: np.ndarray, c: np.ndarray, drop: float) -> None:
    """The survey's cells let some strips bend over metres farther out than others. A river goes over in one line from bank to bank, and whoever looks
    up at it sees each metre a strip reaches out as half a metre of height, a step against the sky. Here all bend over along one gentle curve,
    and find their own way from there down."""
    lip = V[np.arange(len(V)), np.argmax(V[:, :, 1] < np.median(V[wet, 0, 1]) - .5, 1)][:, [0, 2]]  # where each has just gone over
    line = np.polynomial.Polynomial.fit(c[wet], (lip @ way)[wet], 2)(np.clip(c, c[wet].min(), c[wet].max()))
    out = V[:, :, [0, 2]] @ way - line[:, None]
    height = np.median(V[wet, :, 1], 0)
    down = np.clip((height[0] - height) / max(.35 * drop, 1), 0, 1)
    here = 1 - down * down * (3 - 2 * down)
    by = np.clip(np.median(out[wet], 0) - out, -4, 4) * here
    V[..., 0] += way[0] * by
    V[..., 2] += way[1] * by
    for k in (1, 4):
        V[..., k] += np.clip(np.median(V[wet, :, k], 0) - V[..., k], -2, 2) * here
    V[..., 4] = np.maximum.accumulate(V[..., 4], 1)
    # toward either bank it is shallower, and slips in under the edge of the rock instead of ending in a corner above it
    shore = np.minimum(np.abs(c - c[wet].min()), np.abs(c - c[wet].max())) / max(np.ptp(c[wet]), 1)
    V[..., 1] -= np.where(wet, .8 * np.clip(1 - shore / .16, 0, 1) ** 1.5, .8)[:, None] * here


def _even(one: dict) -> None:
    """Each strip of a sheet keeps clear of the rock behind it for itself, so one over a hollow hangs metres behind its neighbours, and the sheet has a
    fold there that is seen from its edge, as a black slit. What goes over a great fall is metres deep and falls as one: here each strip goes by those
    a few metres to either side of it, and most by the ones that reach farthest out."""
    V, way = one["verts"].reshape(-1, one["rows"], 8), np.asarray(one["way"], float)
    from_brink, brink = (V[:, :, :3] - V[:, :1, :3]).astype(float), V[:, 0][:, [0, 2]]
    out = from_brink[:, :, [0, 2]] @ way
    # (a block at the foot throws out a strip or two that land on it by ten metres and more: that would be a fold too)
    most = ndimage.median_filter(out, (min(9, len(V)), 1), mode="mirror") + 2
    from_brink[:, :, [0, 2]] -= np.maximum(out - most, 0)[:, :, None] * way
    out = np.minimum(out, most)[:, one["rows"] // 2:].mean(1)
    far = np.hypot(*(brink[:, None] - brink[None]).transpose(2, 0, 1))
    # The seconds it has fallen go evenly along it too: where they jump from one strip to the next its pattern is sheared to a gray smear.
    when, near = ndimage.median_filter(V[:, :, 4].astype(float), (min(7, len(V)), 1), mode="mirror"), np.exp(-(far / 5) ** 2)
    V[:, :, 4] = near @ when / near.sum(1, keepdims=True)
    much = np.exp(-(far / 6) ** 2 + (out - out.max())[None] / 2)
    V[:, :, :3] = V[:, :1, :3] + np.einsum("ij,jrk->irk", much / much.sum(1, keepdims=True), from_brink).astype(np.float32)


def _close(one: dict, other: dict) -> None:
    """Two pieces of one great fall that lie side by side: each was let go by itself, over rock of its own, so they part or cross lower down. Here the
    strips at the seam meet halfway, and those within ten metres of it go along."""
    A, B = (q["verts"].reshape(-1, q["rows"], 8) for q in (one, other))  # (the last strip of the next piece lies at the first of this one)
    down = lambda e, n: np.stack([np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(e)), e[:, k]) for k in range(8)], -1)
    a, b = A[0].copy(), B[-1].copy()
    if np.hypot(*(a[0] - b[0])[[0, 2]]) > 25:
        return
    for V, end, off, n in ((A, 0, down(b, len(a)) - a, len(a)), (B, -1, down(a, len(b)) - b, len(b))):
        off[:, [3, 7]] = 0
        brink = V[:, 0][:, [0, 2]]
        t = np.clip(1 - np.hypot(*(brink - brink[end]).T) / 10, 0, 1)
        t = t * t * (3 - 2 * t)
        V += (.5 * t[:, None, None] * off[None]).astype(np.float32)


OVER = .45  # seconds on the clock of all water when it goes over the brink


def _join(pieces: list) -> None:
    for one in pieces:
        if one is not None:
            _even(one)
    for one, other in zip(pieces, pieces[1:]):
        if one is not None and other is not None:
            _close(one, other)


def whole(over: list[dict], verts: list[np.ndarray]) -> list[np.ndarray]:
    """The sheets once each has been moved clear of the rock by itself (stand_clear): the pieces of a great fall are joined again."""
    out = [dict(f, verts=np.array(v)) for f, v in zip(over, verts)]
    for long in {f["great"] for f in over if f.get("great")}:
        _join([q for q in out if q.get("great") == long])
    return [q["verts"] for q in out]


def _from_the_brink(V: np.ndarray, wet: np.ndarray, wide: float) -> np.ndarray:
    """The seconds of each strip, set so that all of them pass OVER where the water leaves the level and goes down. A river runs over its brink for a
    metre in one place and five in another, and how white it is hangs on how long it has fallen, not on how long it has been on its way."""
    t = V[..., 4]
    run, fall = np.hypot(np.diff(V[..., 0]), np.diff(V[..., 2])), -np.diff(V[..., 1])
    row = np.argmax((fall > .55 * run) & (V[:, :1, 1] - V[:, 1:, 1] > .15), 1)
    lip = np.maximum(t[np.arange(len(t)), row], .02)
    lip = ndimage.gaussian_filter1d(lip[np.flatnonzero(wet)[np.abs(np.arange(len(t))[:, None] - np.flatnonzero(wet)[None]).argmin(1)]], max(wide, .5), mode="nearest")[:, None]
    return np.where(t < lip, t * OVER / lip, t - lip + OVER)


def find(w, bodies) -> list[dict]:
    """The falls of the near and middle ring. `bodies` are the mapped waters (water.py)."""
    lines, points = _streams(w)
    if not lines or float(np.ptp(w.ground[1])) < 5:
        return []
    w.data["_running"] = [q["poly"] for q in bodies]
    out, sometimes, still, great = [], None, 0, []
    for b in w.data.get("great") or []:
        parts = _pieces(b)
        got = [_sheet(w, p["lip"], p["lip"] + p["way"] * .5 * b["high"], b["high"], "river", b["ring"], part=p) for p in parts]
        _join(got)
        got = [dict(f, flow=1.0, known=True, great=round(b["long"]), heart=round(math.sin(math.pi * (p["start"] + .5 * p["wide"]) / b["long"]) * min(1, b["long"] / 600), 2)) for f, p in zip(got, parts) if f is not None and f["high"] > 6]
        if got:
            great.append(shapely.LineString(b["line"]))
            out += got
    for lip, foot, high, kind, ring, _ in _drops(w, lines, points):
        if any(q.distance(shapely.LineString([lip, foot])) < 1.5 * high for q in great):
            continue
        if kind == "sometimes" and sometimes is None:
            sometimes = _running(w)
        if kind == "sometimes" and sometimes < .1:
            still += 1
            continue
        if kind == "stream" and not any(math.hypot(x - lip[0], z - lip[1]) < 100 for x, z, _ in points) and _little(w, lines, lip, float(w.height(np.array([lip[0]]), np.array([lip[1]]))[0])):
            sometimes = _running(w) if sometimes is None else sometimes
            if sometimes < .1:
                still += 1
                continue
        f = _sheet(w, np.asarray(lip), np.asarray(foot), high, kind, ring)
        if f is not None:
            f["flow"] = .5 * sometimes if kind == "sometimes" else 1.0
            f["known"] = any(shapely.LineString([lip, foot]).distance(shapely.Point(x, z)) < 40 for x, z, _ in points)
        if f is None or f["high"] < (2.5 if ring == 0 else 8):
            continue
        if f["air"] < .04 and not f["known"]:
            continue  # a stream running quickly over boulders
        if ring and f["wide"] < 8 and not _gully(f):
            continue
        near = sorted((math.hypot(x - f["foot"][0], z - f["foot"][2]), i) for i, (x, z, _) in enumerate(points))
        if near and near[0][0] < 60 + f["high"]:
            f["name"] = points[near[0][1]][2]
        out.append(f)
    for f in out:
        near = min(((math.hypot(x - f["foot"][0], z - f["foot"][2]), name) for x, z, name in points if name), default=None)
        if f.get("great") and near and near[0] < f["great"]:
            f["name"] = near[1]
    del w.data["_running"]
    season = w.data["fullness"] = w.data.pop("_season", 1.0)
    if out and abs(season - 1) > .1:
        w.note("falls this month", "inferred", "NOAA weather stations", ("fuller" if season > 1 else "thinner") + " than in most of the year, from the snow and rain of the months before")
    if still:
        w.note("dry falls", "inferred", "Overture Maps, NOAA weather stations", f"{still} on streams the map says dry up for part of the year; in this month, after so little rain, they are bare rock")
    return out


def _gully(f) -> bool:
    """A stream a few metres wide on a survey of ten metres or more. Its line on the map often runs beside its gully: then it would climb over ribs of the
    hill on its way, and such a one is let be (False). And laid over a hillside that falls away to one side, it would stand on edge like a sheet of paper:
    water is level across, so all of it takes the height its middle has. How far it goes for each metre it falls is kept as `run`."""
    V = f["verts"].reshape(-1, f["rows"], 8)
    m = V[len(V) // 2]
    if np.maximum(np.diff(m[:, 1]), 0).sum() > .12 * f["high"]:
        return False
    V[..., 1] = np.minimum.accumulate(m[:, 1])
    f["run"] = float(np.hypot(*(m[-1, [0, 2]] - m[0, [0, 2]])) / f["high"])
    return True


def plunge(w) -> None:
    """A coarse survey lays a sheer fall down as a slope. Where the map names a waterfall on one, the slope is stood up again
    about the named point, between the same brink and the same foot."""
    lines, points = _streams(w)
    g, done = w.grids[0], []
    w.data["great"] = _great(w)
    drawn = [b for b in _mapped(w) if not any(shapely.LineString(b["line"]).distance(shapely.LineString(o["line"])) < 60 for o in w.data["great"])]
    if drawn:
        _dig(w, drawn)
        w.data["great"] = w.data["great"] + drawn
        w.note("great falls", "mapped", "Overture Maps", f"{sum(b['long'] for b in drawn):,.0f} m of brink as the map draws it; how far the water falls is the survey's, from the brink to the river below, which lies level up to the foot")
    stood = [b["long"] for b in w.data["great"] if b.get("gorge") is None and _stand(w, b)]
    if stood:
        w.note("falls", "inferred", "", f"{sum(stood):,.0f} m of brink where spray hid the foot from the survey: the rock is made sheer down to the pool that it saw farther out")
    if not lines or not points:
        return
    x, z = g.centres()
    for lip, foot, high, _, ring, level in _drops(w, lines, points):
        mid, long = (lip + foot) / 2, float(np.hypot(*(foot - lip)))
        near = min(((math.hypot(px - mid[0], pz - mid[1]), px, pz, name) for px, pz, name in points), default=None)
        # (one with a name is a fall however far a survey of two metres has laid it down: Kirkjufellsfoss, ten metres over twenty two)
        coarse = near[3] and w.data.get("native") is not None and np.median(w.data["native"][0]) > 1.4
        if ring or high < (5 if coarse else 8) or not (.28 if coarse else .45) < high / max(long, 1) < 1.8 or near[0] > .6 * long + 15:
            continue
        h = w.ground[0]
        px, pz = near[1:3]
        rise = lambda p: float(g.sample(h, np.array([p[0]]), np.array([p[1]]))[0])
        if rise(level) < rise(foot):
            foot = level
            high, mid, long = rise(lip) - rise(foot), (lip + foot) / 2, float(np.hypot(*(foot - lip)))
        top, low = rise(lip), rise(foot)
        d = np.hypot(x - mid[0], z - mid[1])
        far = .5 * long + 1.3 * high
        near_by = d < far
        # native detail finer than this has drawn the face already
        gz, gx = np.gradient(h)
        if np.percentile(np.hypot(gx, gz)[near_by], 98) > 2.6:
            continue
        t = (h - low) / max(top - low, 1)
        at = np.clip((float(g.sample(h, np.array([px]), np.array([pz]))[0]) - low) / max(top - low, 1), .3, .75)
        k = 7.0
        up = np.clip((t - at) * k + .5, 0, 1)
        # what lies past the step keeps a little of its slope: a brow above, a fan of rubble below
        up = np.where((t > 0) & (t < 1), .93 * up + np.where(t > at, .07, .03) * t, t)
        f = np.clip((far - d) / (.6 * far), 0, 1)
        f = f * f * (3 - 2 * f)
        w.ground[0] = (h + f * (up - t) * (top - low)).astype(np.float32)
        done.append(near[3] or "a waterfall")
    if done:
        w.note("falls", "inferred", "Overture Maps", ", ".join(dict.fromkeys(done)) + ": the survey is too coarse to stand a rock face up, so it is made sheer between the surveyed brink and foot")


def stand_clear(verts: np.ndarray, way, rock: np.ndarray, most: float = 9.0) -> np.ndarray:
    """The sheet moved out past whatever `rock` has grown through it since it was let down over the smoother survey. Water thrown out by a
    ledge stays out below it."""
    V = verts.copy()
    rows = int(np.argmax(V[1:, 7] == 0)) + 1
    q = V.reshape(-1, rows, 8)
    way = np.asarray(way) / np.hypot(*way)
    n, o = np.array([-way[1], way[0]]), q[len(q) // 2, 0, [0, 2]]
    side, out = (q[..., [0, 2]] - o) @ n, (q[..., [0, 2]] - o) @ way
    a, s, y = (rock[:, [0, 2]] - o) @ n, (rock[:, [0, 2]] - o) @ way, rock[:, 1]
    near = (a > side.min() - 2) & (a < side.max() + 2) & (y > q[..., 1].min() + 1) & (y < q[..., 1].max() + 1) & (s > out.min() - 2) & (s < out.max() + most)
    if not near.any():
        return V
    a, s, y = a[near], s[near], y[near]
    need = np.zeros(side.shape)
    broad, tall = max(1.3, abs(side[1, 0] - side[0, 0]) * .8), max(1.0, np.ptp(q[..., 1]) / rows)
    for i in range(len(q)):
        by = np.abs(a - side[i, 0]) < broad
        sa, ya = s[by], y[by]
        for j in range(1, rows - 1):
            t = sa[np.abs(ya - q[i, j, 1]) < tall]
            t = t[t < out[i, j] + most]
            if len(t):
                need[i, j] = max(t.max() + 1.0 - out[i, j], 0)
    need = np.maximum.accumulate(need, 1) * np.clip((q[:, :1, 1] - q[..., 1]) / (.12 * max(np.ptp(q[..., 1]), 1)), 0, 1)  # but it lies on the brink
    need = np.maximum(ndimage.gaussian_filter(need, (1.2, 1.2), mode="nearest"), .7 * need)
    q[..., 0] += way[0] * need
    q[..., 2] += way[1] * need
    return V


def brinks(w):
    """For each fall whose brink the near ground holds, how the line lies that its water goes over by: a function that says of points (x, z) how far short
    of the line they are, metres, how high the rock should be there, and how far past either end of it."""
    for f in w.data.get("falls") or []:
        if f["ring"] or f.get("great") or f["high"] < 5:
            continue
        V, way = f["verts"].reshape(-1, f["rows"], 8), np.array(f["way"])
        V = V[V[:, 0, 6] > 0]
        if len(V) < 3:
            continue
        n = np.array([-way[1], way[0]])
        lip = V[np.arange(len(V)), np.argmax(V[..., 1] < V[:, :1, 1] - .35, 1)]
        side, out, top = lip[:, [0, 2]] @ n, lip[:, [0, 2]] @ way, V[:, 0, 1]
        k = np.argsort(side)

        def lies(x, z, side=side[k], out=out[k], top=top[k], n=n, way=way):
            a = x * n[0] + z * n[1]
            past = np.maximum(np.maximum(side[0] - a, a - side[-1]), 0)
            line = np.interp(a, side, out) + np.where(past > 0, .4, 0) - np.clip(past - 2, 0, None) * .7
            return line - (x * way[0] + z * way[1]), np.interp(a, side, top) - .12 + np.minimum(past, 3) * .3, past
        yield f, lies


def sill(w) -> None:
    """The rock a fall goes over. Its water bends down along one line, but the survey's cells end here and there a metre or two behind that, and whoever
    looks up from below then sees the water stand in the air, higher than the rock beside it and in its gaps. A river wears its brink to one line:
    the ground is brought out to it, a hand under the water, and its banks a little higher and as far."""
    g, done = w.grids[0], 0
    x, z = (np.broadcast_to(q, (g.n, g.n)) for q in g.centres())
    for f, lies in brinks(w):
        far = f["wide"] / 2 + 20
        i, j = np.flatnonzero(np.abs(z[:, 0] - f["verts"][:, 2].mean()) < far + 20), np.flatnonzero(np.abs(x[0] - f["verts"][:, 0].mean()) < far + 20)
        if not len(i) or not len(j):
            continue
        sl = (slice(i[0], i[-1] + 1), slice(j[0], j[-1] + 1))
        short, high, past = lies(x[sl], z[sl])
        h0 = w.ground[0][sl]
        new = np.where((short > -.3 * g.cell) & (short < 7) & (past < 9) & (h0 < high) & (h0 > high - 25 - .5 * f["high"]), high, h0)
        done += int((new > h0 + .3).sum())
        w.ground[0][sl] = new
    if done:
        w.note("brinks", "inferred", "", f"{done * g.cell**2:,.0f} square metres of rock brought out to the line the falling water goes over by, where the survey's cells ended short of it")


def lipped(w, p: np.ndarray) -> np.ndarray:
    """The same for the points of the cliffs, which round their brows off: under a fall the rock is worn to an edge."""
    for f, lies in brinks(w):
        short, high, past = lies(p[:, 0], p[:, 2])
        up = np.clip((short + .25) / .25, 0, 1) * (short < 9) * np.clip((6 - past) / 3, 0, 1) * np.clip((p[:, 1] - high + 9) / 3, 0, 1)
        q = p.copy()
        q[:, 1] += np.clip(high - p[:, 1], 0, 6) * up
        p = q
    return p


def above(w, r: int) -> np.ndarray:
    """How hard a great river tumbles on its last few hundred metres, 0 to 1 on ring `r`. The survey saw spray there, or a surface laid flat by whoever
    cleaned it, and says it lies still; but it gathers speed toward its brink over ledge after ledge, and only the last of it is deep and smooth."""
    x, z = w.grids[r].centres()
    out = np.zeros(np.broadcast(x, z).shape)
    for f in w.data.get("falls") or []:
        if not f.get("great"):
            continue
        brink, way = f["verts"].reshape(-1, f["rows"], 8)[:, 0], np.asarray(f["way"], float)
        a, b = x - brink[:, 0].mean(), z - brink[:, 2].mean()
        back, aside = -(a * way[0] + b * way[1]), np.abs(b * way[0] - a * way[1])
        far = np.hypot(np.maximum(aside - f["wide"] / 2, 0), back)
        out = np.maximum(out, .75 * np.clip((back - 12) / 40, 0, 1) * np.clip((420 - far) / 120, 0, 1))
    return out


def gap(f: dict):
    """The ground a fall passes over, seen from above: no river lies there."""
    return shapely.MultiPoint(f["verts"][:, [0, 2]]).convex_hull.buffer(1.0 if f["ring"] == 0 else 3)


def scoured(w, r: int, k: np.ndarray, done: bool = False) -> np.ndarray:
    """The ground's kinds, with nothing growing under a fall or where its blast strikes: washed stones, as in the bed of a river.
    Until the cliffs are `done` the one behind the fall keeps its rock and moss, for they are cut from it."""
    from . import surface
    g, falls = w.grids[r], [f for f in w.data.get("falls") or [] if f["high"] > 3]
    if not falls:
        return k
    c = 2 * g.half / k.shape[0]
    x, z = g.cx - g.half + (np.arange(k.shape[1]) + .5) * c, g.cz - g.half + (np.arange(k.shape[0]) + .5) * c
    k = k.copy()
    many = k.shape[0] // g.n
    up = lambda a: a.repeat(many, 0).repeat(many, 1)
    high, steep = up(w.ground[r]), up(np.hypot(*np.gradient(w.ground[r], g.cell)) > .9)
    soft = (surface.SOIL, surface.GRASS, surface.FOREST, surface.SCRUB, surface.FIELD, surface.ROCK)
    for f in falls:  # (even bare rock has its mats of green, and the bed of a river has none)
        far = .5 * f["wide"] + min(.28 * f["high"], 20) * f.get("flow", 1)
        if f.get("great"):  # (under Niagara it rains all year, and an island of blocks in the middle of that was a lawn)
            wide = .5 * f["wide"] + 1.6 * f["high"]
            i, j = (np.flatnonzero(abs(q - f["foot"][a]) < wide) for q, a in ((z, 2), (x, 0)))
            if len(i) and len(j):
                box = np.s_[i[0]:i[-1] + 1, j[0]:j[-1] + 1]
                q = k[box]
                q[(np.hypot(x[j] - f["foot"][0], z[i, None] - f["foot"][2]) < wide) & np.isin(q, soft) & (high[box] < f["foot"][1] + .2 * f["high"])] = surface.BED
        i, j = np.flatnonzero(abs(z - f["foot"][2]) < far), np.flatnonzero(abs(x - f["foot"][0]) < far)
        if len(i) and len(j):
            q = k[i[0]:i[-1] + 1, j[0]:j[-1] + 1]
            q[(np.hypot(x[j] - f["foot"][0], z[i, None] - f["foot"][2]) < far) & np.isin(q, soft) & ~(steep & (not done) & (high > f["foot"][1] + 4))[i[0]:i[-1] + 1, j[0]:j[-1] + 1]] = surface.BED
    return k


def struck(w, x: np.ndarray, z: np.ndarray, wide: np.ndarray) -> np.ndarray:
    """What would stand in a fall, or so near where it lands that the blast of it leaves only bare rock. `wide` is how far each reaches."""
    hit = np.zeros(len(x), bool)
    for f in w.data.get("falls") or []:
        at, foot = shapely.points(x, z), shapely.Point(f["foot"][0], f["foot"][2])
        hit |= (shapely.distance(gap(f), at) < .8 * wide + min(.05 * f["high"], 3)) | (shapely.distance(foot, at) < .5 * f["wide"] + min(.1 * f["high"], 12) * f.get("flow", 1) + .5 * wide)
    return hit
