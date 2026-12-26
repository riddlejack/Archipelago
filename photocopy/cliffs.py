"""Rock faces. Ground stored as heights cannot be steep, let alone overhang: a cliff comes out as a curtain. Here every face
gets a skin of its own, grown a metre or two out of the surveyed slope and meshed in all three directions, so that beds
stand out as ledges, joints open into cracks, and the brink is an edge.

The survey says where a face stands and how high it is. What is on it, closer than the survey's own points, is made up, and
the receipt says so.
"""

from __future__ import annotations

import math
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

import numpy as np
import shapely
from scipy.spatial import cKDTree
from . import nd as ndimage

from . import bands, bigwall, blocks, column, crags, eastern, embank, facades, facets, falls, folk, livingrock, net, panels, pillars, relief, stairs, steepwood, stones, strata, summits, surface, upright, weathered, windowrock
from .raster import Grid, closed, fill
from .sources import imagery

STEEP = (.85, 1.35)  # a slope is a face from here (40 degrees) and wholly one from here (53)
STOOD = 9.0  # metres round the photographer that stay plain ground
MOST, STAIRS = 520_000, 1_000_000  # quads in a world, and in a layered land, which is walls for miles
PILE = 163.84  # metres of beds before they come round again


# faces are looked for in the near ring, and further out in a sheet finer than the middle ring's own
LOW, GENTLE = 9.0, .22  # a drop this small, in land this flat on the whole, is a bank of earth
WIDE = "wide"
SHEETS = (0, WIDE)


def grid(w, r) -> Grid:
    return w.data["sheet"]["grid"] if r == WIDE else w.grids[r]


def ground(w, r) -> np.ndarray:
    return w.data["sheet"]["ground"] if r == WIDE else w.ground[r]


def native(w, r) -> np.ndarray:
    """Metres between the survey's own points."""
    return w.data["sheet"]["native"] if r == WIDE else w.data["native"][r]


def put(w, r, h: np.ndarray) -> None:
    if r == WIDE:
        w.data["sheet"]["ground"] = h.astype(np.float32)
    else:
        w.ground[r] = h.astype(np.float32)


def under_sheet(w, a: np.ndarray, how: str = "max") -> np.ndarray:
    """Something known for the finer sheet, for the middle ring."""
    g, q = w.grids[1], w.data["sheet"]["grid"]
    k = int(round(g.cell / q.cell))
    b = a.reshape(q.n // k, k, q.n // k, k)
    b = b.max((1, 3)) if how == "max" else b.min((1, 3)) if how == "min" else b.mean((1, 3))
    out = np.zeros((g.n, g.n), b.dtype)
    out[g.window(q)] = b
    return out


def over_sheet(w, a: np.ndarray | None) -> np.ndarray | None:
    """Something known for the middle ring, for the finer sheet."""
    q = w.data["sheet"]["grid"]
    k = int(round(w.grids[1].cell / q.cell))
    return None if a is None else a[w.grids[1].window(q)].repeat(k, 0).repeat(k, 1)


# ------------------------------------------------------------------------------------ faces out of a survey too coarse for them

def sharpen(w) -> None:
    """Undo what a coarse survey does to a cliff. Its points straddle the drop, so the face comes out as a ramp as wide as they
    are far apart. Where the ramp is that steep, most of the drop is given back to its middle; long even slopes stay as they are."""
    done, was, mapped, cleft, slot = False, ground(w, WIDE), 0.0, 0.0, 0.0
    outer = None
    lying = pillars.lie(w.ground[1], w.grids[1]) if pillars.here(w) else None
    for r in (*SHEETS, 1):
        g, h, nat = grid(w, r), ground(w, r), w.data["sheet"]["native"] if r == WIDE else w.data["native"][r]
        if (nat >= 3).mean() < .02 or g.cell > 1.2 * np.max(nat):
            continue
        if r == 1:  # walls beyond the sheet have no mesh of their own, but stand as upright as their ground does
            q = grid(w, WIDE)
            x, z = g.centres()
            outer = np.clip((np.maximum(np.abs(x - q.cx), np.abs(z - q.cz)) - q.half) / 60, 0, 1)
        upright = np.zeros(h.shape, np.float32)  # what the map drew needs no guess
        if r != 1 and (blur := float(np.median(nat))) >= crags.BLUR and (seen := crags.drawn(w, g)) is not None:
            h, new = crags.stand(h, blur, *seen, g.cell, crags.told(w, g))
            if new.any():
                mapped += int(new.sum()) * g.cell**2 if r == WIDE else 0
                upright = np.clip(ndimage.gaussian_filter(new.astype(np.float32), blur / 2 / g.cell) * 2, 0, 1)
        for n in np.unique(nat[nat >= 3]):
            if r == 1 and n >= summits.COARSE:  # (summits.brinks has seen to those)
                continue
            R = max(1.6 * float(n), 2.5 * g.cell)
            k = int(round(R / g.cell)) * 2 + 1
            f = ndimage.gaussian_filter(h, .25 * n / g.cell)
            lo, hi = -_most(-f, k), _most(f, k)
            H = hi - lo
            t = np.clip((h - lo) / np.maximum(H, .5), 0, 1)
            c = np.clip((H / (2 * R) - .42) / .35, 0, 1) * np.clip((H - 5) / 6, 0, 1)
            # a lower drop shows too, when all of it is crowded into a step or so of the survey with level ground above and below
            gy, gx = np.gradient(f, g.cell)
            crowded = _most(np.hypot(gx, gy), k) * 1.3 * n / np.maximum(H, 1)
            c = np.maximum(c, np.clip((crowded - .6) / .2, 0, 1) * np.clip((H / (1.3 * n) - .75) / .4, 0, 1))
            x, z = g.centres()
            c = ndimage.gaussian_filter(c, .4 * n / g.cell) * (nat == n) * np.clip(np.hypot(x, z) / (1.5 * n + 4) - .5, 0, 1)  # not under the photographer's feet
            for hx, hz, wide in (w.data.get("horns") or []) if _desert(w) < .5 else []:  # nor on a summit put back (summits.py): it has its walls already, and would lose its point (a butte has none to lose)
                c = c * np.clip(np.hypot(x - hx, z - hz) / wide * 2 - 1.6, 0, 1)
            c = c * (1 - upright) * (1 if outer is None else outer)
            # a fan of fallen rock at the foot, a face, and a rounded lip
            u = np.clip((t - .5) / .30 + .5, 0, 1)
            u = u * u * (3 - 2 * u)
            u = .12 * np.clip(t / .5, 0, 1) + .88 * u
            # a stack is not a table: the survey's few points on a small top leave it to be guessed at
            small = np.clip((.45 - ndimage.uniform_filter((t > .7).astype(np.float32), k)) / .3, 0, 1)
            rough = Noise(5)(x / 7, h * 0 + .5, z / 7) + .6 * Noise(6)(x / 3, h * 0 + .5, z / 3)
            u = u - .13 * small * np.clip(u * 2 - 1, 0, 1) * (.6 + rough)
            new = h + (lo + H * u - h) * c
            if c.max() > .3 and r != 1:
                done = True
            h = np.where(nat == n, new, h)
            if n >= 12 and r != 1:
                h = _out_to_sea(w, r, h, ndimage.binary_dilation(c > .3, iterations=2), float(n))
        if lying and r != 1 and float(np.median(nat)) >= pillars.COARSE:
            h = pillars.stand(h, *g.centres(), lying, g.cell, crags.built(w, g))
        if r != 1 and _washed(w) and float(np.median(nat)) >= crags.BLUR - 1:
            h = crags.domed(h, g.cell, *g.centres(), w.data.get("horns") or [])
            open_ = crags.fingers(h, g.cell, *g.centres(), crags.built(w, g))
            cleft += float((h - open_ > 3).sum()) * g.cell**2 / 1e4 if r == WIDE else 0
            h = open_
        elif r != 1 and not lying and float(np.median(nat)) >= crags.BLUR - 1 and (relief.layered(ground(w, r), g.cell) or 0) > .5:  # (a survey this coarse has the great wall of a butte, and not one of the joints that part it)
            open_ = crags.fingers(h, g.cell, *g.centres(), crags.built(w, g), level=True)
            slot += float((h - open_ > 3).sum()) * g.cell**2 / 1e4 if r == WIDE else 0
            h = open_
        if level := [(q, 1) for q in w.data.get("told_level") or [] if not q.is_empty]:
            h = np.where(surface.rasterize(level, g) > 0, ground(w, r), h)  # someone looked, and laid it level: a higher rock across a cleft would have lifted it
        put(w, r, _spared(w, g, ground(w, r), h))
    if not (_washed(w) or w.data.get("domes")):  # (and a rock that wears down smooth has no ledges)
        done |= _crags(w)
    if done or mapped or cleft or slot:
        _seated(w)
    if mapped > 2000:
        w.note("cliffs on the map", "inferred", "OpenStreetMap", "brinks and bare rocks drawn there stand up as walls, as high as the survey says the ground lies on either side")
    if cleft > .1:
        w.note("clefts between the fingers of rock", "inferred", "", f"over {cleft:.0f} ha of wall: cemented rubble opens along upright joints, one every 15 to 40 m, and a survey this coarse bridges them; where each lies is a guess")
    if slot > .1:
        w.note("open joints in the great walls", "inferred", "", f"over {slot:.0f} ha: level beds part along upright joints, one every 20 to 60 m, and a survey this coarse bridges them; where each lies is a guess")
    if lying and (tall := float((lying[3] - lying[2] > pillars.TALL[1]).sum()) * w.grids[1].cell**2) > 1e5:
        w.note("a forest of stone pillars", "inferred", "", f"over {tall / 1e6:.1f} km2: level sandstone comes apart along upright joints here, and the survey knows only the mean height of pillars and gaps. How many stand and how high follows from it, which ones is a guess")
        done = w.data["pillars"] = True
    if done or mapped or cleft or slot:
        # the middle ring moves with the sheet that lies on it
        w.ground[1] = (w.ground[1] + under_sheet(w, ground(w, WIDE) - was, "mean")).astype(np.float32)
        if lying:
            g, q = w.grids[1], grid(w, WIDE)
            x, z = g.centres()
            beyond = np.maximum(np.abs(x - q.cx), np.abs(z - q.cz)) > q.half
            w.ground[1] = np.where(beyond, pillars.stand(w.ground[1], x, z, lying, g.cell, crags.built(w, g)), w.ground[1])
        w.note("cliffs", "inferred", "", "the survey's points are too far apart to show a face; steep drops were given back their edge, within its own error")


def _spared(w, g: Grid, was: np.ndarray, h: np.ndarray) -> np.ndarray:
    """`h`, with the land about a pillar that stands free (summits.STANDS) as it was. Its height and breadth are known and nothing about it is blurred: taken for one more edge that a survey had
    lost, it lifted all the ground round it to a table, and the Old Man of Storr was a hump."""
    x, z = g.centres()
    for q in w.data.get("old_men") or []:
        k = np.clip((np.hypot(x - q["x"], z - q["z"]) / q["wide"] - 6) / 4, 0, 1)
        h = np.where(k < 1, was + (h - was) * k, h)
    return h


def _seated(w) -> None:
    """The finest square's rim lies on the wide sheet again. What was guessed of a wall there looked for its brink and foot past the square's edge and found neither: down a tower of the Torres del Paine
    the two stood tens of metres apart, and the ground looked out through the rock in a dark band."""
    g, q = w.grids[0], grid(w, WIDE)
    if abs(g.cx - q.cx) + g.half > q.half or abs(g.cz - q.cz) + g.half > q.half:
        return
    x, z = g.centres()
    t = np.clip((np.maximum(np.abs(x - g.cx), np.abs(z - g.cz)) / g.half - .84) / .15, 0, 1)
    on = t > 0
    t = t[on] ** 2 * (3 - 2 * t[on])
    w.ground[0][on] += (t * (q.sample(ground(w, WIDE), x[on], z[on]) - w.ground[0][on])).astype(w.ground[0].dtype)


def blunt(h: np.ndarray, cell: float, but: np.ndarray | None = None) -> np.ndarray:
    """A survey with a point a metre catches a block or a ledge with one point on its top, or two, and drawn from point to point it is a tent. On craggy ground whatever is narrower than
    three cells is as high as what stands broad beside it, and so has a top. `but` is left alone: a needle that is known to be one."""
    f = ndimage.gaussian_filter(h, .8)
    k = max(3, int(12 / cell) | 1)
    craggy = np.clip((ndimage.maximum_filter(f, k) - ndimage.minimum_filter(f, k) - 4) / 3, 0, 1)
    if but is not None:
        craggy = craggy * ~ndimage.binary_dilation(but, iterations=3)
    if not craggy.any():
        return h
    return (h + (ndimage.grey_opening(h, (3, 3)) - h) * craggy).astype(h.dtype)


def plumb(h: np.ndarray, cell: float, turns: int = 8, astray: float = 0) -> np.ndarray:
    """A wall a kilometre high is two or three cells wide on a coarse ring, and where the cells step along it, it is fluted from top to
    bottom, which low sun draws in black and white. Its contour lines are drawn tight, by half a cell at most (or `astray` metres), and nothing off the wall changes."""
    gy, gx = np.gradient(ndimage.gaussian_filter(h, .7), cell)
    steep = np.hypot(gx, gy)
    m = np.clip((ndimage.maximum_filter(steep, 3) - (.6 if astray else 1.1)) / .7, 0, 1)
    if not m.any():
        return h
    m = ndimage.gaussian_filter(m, 1).astype(np.float32)
    out = h.astype(np.float32)
    for box in ndimage.find_objects(ndimage.label(ndimage.binary_dilation(m > .02, iterations=4))[0]):
        q, k = out[box].copy(), m[box]
        if min(q.shape) < 3:
            continue
        for _ in range(turns):
            y, x = np.gradient(q)
            yy, yx = np.gradient(y)
            xx = np.gradient(x, axis=1)
            q += .3 * k * (xx * y * y - 2 * yx * x * y + yy * x * x) / (x * x + y * y + 1e-3)
        out[box] = q
    most = max(.5 * cell, astray) * steep
    return np.clip(out, h - most, h + most).astype(np.float32)


def _crags(w) -> bool:
    """Steep bare ground is ledges and short walls, never a smooth ramp; a survey with a point every few metres only cuts their corners
    off. Heights are drawn together into steps, broken along joints, each no taller than what the survey could have missed."""
    any_ = False
    cover1, sat1 = w.data["covers"][1], w.data["sats"][1]
    for r in SHEETS:
        g, h = grid(w, r), ground(w, r)
        native = float(np.median(w.data["sheet"]["native"] if r == WIDE else w.data["native"][0]))
        cov, sat = (w.data["covers"][0], w.data["sats"][0]) if r == 0 else (over_sheet(w, cover1), over_sheet(w, sat1))
        if native < 3 or sat is None or (w.data["scans"][0 if r == 0 else 1] is not None):  # laser points show their own ledges
            continue
        if sat.shape[0] != g.n:
            sat = sat[::sat.shape[0] // g.n, ::sat.shape[0] // g.n]
        f = ndimage.gaussian_filter(h, max(1, .4 * native / g.cell))
        gy, gx = np.gradient(f, g.cell)
        s = np.hypot(gx, gy)
        soft = ndimage.gaussian_filter(sat, (6 / g.cell, 6 / g.cell, 0))
        bare = np.clip((1.10 - soft[..., 1] / np.maximum(soft[..., 0], .004)) / .12, 0, 1)
        if cov is not None:
            bare = np.where(cov == 60, np.maximum(bare, .8), bare) * ~np.isin(cov, (10, 40, 50, 70, 80, 90, 95))
        much = np.clip((s - .38) / .3, 0, 1) * bare
        scope = w.data["near" if r == 0 else "mid"]
        keep = [(q.geom.buffer(surface.width_of(q) / 2 + 5), 1) for q in scope.get("segment", []) if q.props.get("subtype") == "road" and not surface.raised(q)]
        keep += [(q.geom.buffer(6), 1) for q in scope.get("building", [])]
        keep += [(q, 1) for q in w.data.get("told_level") or [] if not q.is_empty]
        much *= surface.rasterize(keep, g) == 0
        for k in ("sand", "sea"):
            m = w.data.get(k, {}).get(r)
            if m is not None:
                much *= ~m
        x, z = g.centres()
        much = ndimage.gaussian_filter(much, 2.5 / g.cell) * np.clip(np.hypot(x, z) / 12 - .7, 0, 1)
        if (much > .3).sum() * g.cell**2 < 2000:
            continue
        tall = float(np.clip(1.9 + .28 * native, 2, 9))
        zero = np.zeros_like(x)
        n = [Noise(40 + i) for i in range(3)]
        jog = n[0](x / 9, zero, z / 9)
        own, _ = _blocks((x + 2 * jog) / (3 * tall), zero + .5, (z - 2 * jog) / (2.4 * tall), 11)
        t = (h + tall * (1.2 * n[1](x / 40, zero, z / 40) + .75 * own + .25 * n[2](x / 4, zero, z / 4))) / tall
        u = t - np.floor(t)
        v = np.clip((u - .5) / .42 + .5, 0, 1)
        new = h + (v * v * (3 - 2 * v) - u) * tall * .85 * much
        put(w, r, new.astype(np.float32))
        any_ = True
    if any_:
        w.note("crags", "invented", "", "steep bare slopes broken into ledges a few metres high; the survey rounds them off")
    return any_


def _out_to_sea(w, r, h: np.ndarray, face: np.ndarray, n: float) -> np.ndarray:
    """A survey this coarse can be a point or two out, and then a cliff that drops into the sea gets a strip of low meadow at its
    foot. Where the map's coast is that near, and what grows there is what grows on top, the face goes out to the coast."""
    g, sea, sand = grid(w, r), w.data.get("sea", {}).get(r), w.data.get("sand", {}).get(r)
    if sea is None or not sea.any() or not face.any():
        return h
    level = -w.origin_elevation
    # a slot in the coast narrower than the survey can see is a crack in the face, not a cove
    low = sea | sand
    wide = ndimage.distance_transform_edt(ndimage.distance_transform_edt(low) * g.cell < .3 * n) * g.cell < .3 * n + g.cell
    slot = low & ~wide & (ndimage.distance_transform_edt(~face) * g.cell < 3 * n)
    if slot.any():
        sea, sand = sea & ~slot, sand & ~slot
        w.data["sea"][r], w.data["sand"][r] = sea, sand
    out = ndimage.distance_transform_edt(~sea) * g.cell
    off = ndimage.distance_transform_edt(~face) * g.cell
    cover = over_sheet(w, w.data["covers"][1]) if r == WIDE else w.data["covers"][r]
    grown = np.ones_like(sea) if cover is None else ndimage.gaussian_filter((~np.isin(cover, (60, 80)) | sea).astype(np.float32), 12 / g.cell) > .45
    high = _most(h, int(5 * n / g.cell)) - level
    low = ~sea & ~sand & (off < 5 * n) & (out < 5 * n) & (h - level < .5 * high) & (high > 15)
    lab, k = ndimage.label(low)
    if not k:
        return h
    size = np.bincount(lab.ravel()) * g.cell**2
    size[0] = 0
    land, _ = ndimage.label(~sea)
    isle = (np.bincount(land.ravel()) * g.cell**2)[land] < 1.5e4
    share = ndimage.mean(grown, lab, np.arange(k + 1))
    drowned = ndimage.mean(h - level < 4, lab, np.arange(k + 1)) > .06  # the survey took it for sea; a harbour or a foot of scree is higher
    zone = ((size > 0) & (size < 60 * n * n) & (share > .4) & drowned)[lab] & ~isle
    lost = ~sea & isle & (off < 12 * n) & (ndimage.maximum_filter(h, max(3, int(20 / g.cell))) - level < 4)
    if zone.any():
        gone = sea | sand | lost | zone | ndimage.binary_dilation(zone, iterations=max(1, int(1.2 * n / g.cell))) & (h - level < .9 * high)
        tall = np.maximum(fill(np.where(gone, np.nan, h)) - level, 0) if not gone.all() else high * 0
        reach = gone & ~sea & ~sand & ~lost
        t = np.clip(out / (.16 * tall + 2), 0, 1)
        new = level + tall * (.1 * t + .9 * t * t * (3 - 2 * t))
        h = np.where(reach & (new > h + .5), new, h)
        w.note("cliffs by the sea", "inferred", "Overture Maps, WorldCover", f"the {n:.0f} m survey lost a strip of clifftop; it was carried out to the mapped coast")
    if lost.any():  # a stack on the map and only sea in the survey
        lab, k = ndimage.label(lost)
        wide = np.sqrt(np.bincount(lab.ravel()))[lab] * g.cell
        x, z = g.centres()
        rough = Noise(7)(x / 9, x * 0 + .5, z / 9)
        rise = (.55 * wide + 4) * np.clip(out / (.13 * wide + 1.5), 0, 1) ** 1.5 * (1 + .25 * rough)
        h = np.where(lost, np.maximum(h, level + rise), h)
        w.note("sea stacks", "invented", "", f"{k} on the map that the survey saw as sea; their height is a guess from their width")
    return h.astype(np.float32)


def _most(a: np.ndarray, k: int) -> np.ndarray:
    """The highest within about k cells, round rather than square, and quick."""
    s = max(1, k // 9)
    if s > 1:
        n = a.shape[0] // s * s
        q = a[:n, :n].reshape(n // s, s, n // s, s).max((1, 3))
        q = np.pad(_most(q, max(3, k // s | 1)), 1, mode="edge")
        at = (np.arange(a.shape[0]) + .5) / s + .5
        return ndimage.map_coordinates(q, np.meshgrid(at, at, indexing="ij"), order=1, mode="nearest").astype(np.float32)
    y, x = np.ogrid[-(k // 2):k // 2 + 1, -(k // 2):k // 2 + 1]
    return ndimage.maximum_filter(a, footprint=x * x + y * y <= (k / 2) ** 2)


# ---------------------------------------------------------------------------------------------------------- where faces are

def _cuts(m: np.ndarray, h: np.ndarray, s: np.ndarray, scope: dict, g) -> np.ndarray:
    """Which of these faces are a river's cut in its own old bed. A plain laid by a river is gravel under soil, metres deep: where the
    river turns into it, it stands as steep as earth stands, up to twenty metres high, with flat ground on both sides. Rock stands steeper, or in a hillside."""
    out = np.zeros_like(m)
    runs = [(q.geom, 1) for q in scope.get("water", []) if q.props.get("subtype") in ("river", "stream", "canal")]
    if not m.any() or not runs:
        return out
    by = ndimage.distance_transform_edt(surface.rasterize(runs, g) == 0) * g.cell
    k = int(75 / g.cell) * 2 + 1
    flat = ndimage.uniform_filter((s < .15).astype(np.float32), k)
    lab, n = ndimage.label(ndimage.binary_dilation(m, iterations=max(1, int(3 / g.cell))))
    for i, box in enumerate(ndimage.find_objects(lab)):
        q = (lab[box] == i + 1) & m[box]
        if q.any() and np.ptp(h[box][q]) < (22 if by[box][q].min() < 60 else 14) and np.percentile(s[box][q], 95) < 1.75 and np.median(flat[box][q]) > .55 and by[box][q].min() < 120:
            out[box] |= lab[box] == i + 1
    return out


def banks(w, g: Grid, h: np.ndarray, scope: dict, coarse: np.ndarray | None = None) -> np.ndarray:
    """Where a steep drop is a bank of earth and not a face of rock: low, in land that is flat or rolling, away from the sea and
    from any rock on the map. Rivers cut such banks in their own mud and gravel. `coarse`: where the survey is from orbit. It sees nothing sheer, so what
    is sheer there is the edge at which we let the water in, and no sign of rock."""
    f = ndimage.gaussian_filter(h, .8)
    s = max(1, int(8 / g.cell))  # a few metres is fine enough for the lie of the land
    n = g.n // s
    up = lambda a: np.pad(np.kron(a, np.ones((s, s), a.dtype)), ((0, g.n - n * s),) * 2, mode="edge")
    q = f[:n * s, :n * s].reshape(n, s, n, s)
    k = max(3, int(30 / (s * g.cell)) | 1)
    drop = ndimage.maximum_filter(q.max((1, 3)), k) - ndimage.minimum_filter(q.min((1, 3)), k)
    drop = ndimage.maximum_filter(drop, max(3, int(160 / (s * g.cell)) | 1))
    gy, gx = np.gradient(q.mean((1, 3)), s * g.cell)
    lie = ndimage.uniform_filter(np.hypot(gx, gy), max(3, int(200 / (s * g.cell)) | 1))
    # a plain a river laid stands higher than that where the river has cut it, but no steeper than earth can
    sy, sx = np.gradient(f, g.cell)
    # (or for a few metres where the river has just undercut it: rock is sheer along a good part of what is steep)
    steep, wide = np.hypot(sx, sy)[:n * s, :n * s].reshape(n, s, n, s), max(3, int(160 / (s * g.cell)) | 1)
    share = lambda q: ndimage.uniform_filter(q.astype(np.float32), wide)
    rocky = (share(steep.max((1, 3)) > 1.75) > .004) & (share((steep > 1.75).mean((1, 3))) > .12 * share((steep > 1).mean((1, 3))))
    if coarse is not None:
        rocky &= ~coarse[:n * s:s, :n * s:s]
    out = up(((drop < LOW) | (drop < 2.4 * LOW) & ~rocky) & (lie < GENTLE))
    rock = [(q.geom.buffer(120), 1) for q in scope.get("land", []) if q.props.get("class") in ("cliff", "bare_rock", "rock", "stone")]
    if rock:
        out &= surface.rasterize(rock, g) == 0
    if w.data.get("ocean") is not None:
        out &= h + w.origin_elevation > 12
    return out


def raw(w) -> np.ndarray | None:
    """Where a river is still eating into its bank, on the cells of the near ring: the earth lies there as steep as it can and nothing
    has rooted in it. A picture from the air shows it paler than the plain above it; without one only what is steeper than earth can rest is taken."""
    bank, wet, g, h = w.data.get("bank", {}).get(0), (w.data.get("wet") or {}).get(0), w.grids[0], w.ground[0]
    if bank is None or wet is None or not (bank & ~wet).any():
        return None
    s = np.hypot(*np.gradient(ndimage.gaussian_filter(h, .8), g.cell))
    off, (i, j) = ndimage.distance_transform_edt(~wet, return_indices=True)
    by, over = off * g.cell < 45, h - h[i, j]  # (and how far above that water)
    if w.data.get("sand", {}).get(0) is not None:
        by &= ~w.data["sand"][0]
    air = w.data.get("aerial")
    if air is None:
        m = by & (s > .8)
    else:
        n = air.shape[0] // g.n
        a = np.clip(air[: g.n * n, : g.n * n, :3], 0, 1).astype(np.float32).reshape(g.n, n, g.n, n, 3).mean((1, 3)) ** 2.2
        lum, dry = a @ np.array([.3, .6, .1], np.float32), (~wet).astype(np.float32)
        k = int(90 / g.cell) | 1
        usual = ndimage.uniform_filter(lum * dry, k) / np.maximum(ndimage.uniform_filter(dry, k), .05)
        green = 2 * a[..., 1] - a[..., 0] - a[..., 2] > .1 * a.sum(-1)
        lum = ndimage.gaussian_filter(lum, 1 / g.cell)
        m = by & ((s > .4) & (lum > 1.08 * usual) & ~green | (s > .5) & (lum < .6 * usual) & ~green | (s > .9))  # pale, or in its own shade
    m = closed(m, max(1, round(2 / g.cell))) & ~wet & (s > .3)
    lab, n = ndimage.label(m, np.ones((3, 3)))
    if not n:
        return None
    at = np.arange(1, n + 1)
    tall = ndimage.maximum(h, lab, at) - ndimage.minimum(h, lab, at) > 1.5
    sheer = (ndimage.mean(s > 1.5, lab, at) > .3) & (ndimage.maximum(h, lab, at) - ndimage.minimum(h, lab, at) > 5)  # no earth stands like that: it is the wall of a gorge
    torn = tall & ~sheer & (ndimage.sum(m, lab, at) * g.cell**2 > 40) & (ndimage.minimum(over, lab, at) < 6)  # what begins high above the water no water is eating: it is a hillside
    sea, face = (w.data.get("sea") or {}).get(0), (w.data.get("cliff") or {}).get(0)
    if sea is not None and face is not None:  # nor does the sea what lies on top of a wall of rock: Kilkee's turf over the cliff was a slope of bare mud
        torn &= ~((ndimage.mean(sea[i, j], lab, at) > .5) & (ndimage.mean(ndimage.binary_dilation(face, iterations=max(1, round(4 / g.cell))), lab, at) > .2))
    sat = (w.data.get("sats") or [None])[0]
    if air is None and sat is not None:  # where the satellite could see it, it saw it grown over
        green = ndimage.mean(surface.greenness(sat, g.cell), lab, at)
        torn &= ~((ndimage.maximum(ndimage.distance_transform_edt(m), lab, at) * g.cell > 4) & (green > .7))
        if sea is not None:  # and no river runs along a harbour: a steep bank over still salt water that is green from above is turf (Reine had grey scars all along its meadows)
            torn &= ~((ndimage.mean(sea[i, j], lab, at) > .5) & (green > .5))
    m = np.r_[False, torn][lab]
    return m if m.any() else None


def _sunward(w, torn: np.ndarray, air: np.ndarray) -> np.ndarray:
    """How much brighter than level ground each side of that bank lay in the picture from the air, by the way it faces. A morning's flight has the
    east side of a river blazing and the west side dull, and the sun of this world comes from elsewhere. 1 wherever nothing can be told."""
    f, one = ndimage.gaussian_filter(w.ground[0], .7 / w.grids[0].cell), np.ones(torn.shape, np.float32)
    gz, gx = np.gradient(f, w.grids[0].cell)
    u = 1 / np.sqrt(1 + gx ** 2 + gz ** 2)
    if torn.sum() < 400:
        return one
    A = np.stack([np.ones(torn.sum()), -(gx * u)[torn], -(gz * u)[torn]], 1)
    whole, y = A, (air @ np.array([.3, .6, .1]))[torn]
    if min(A[:, 1].std(), A[:, 2].std()) < .15:  # it all faces one way
        return one
    for _ in range(3):  # brush and the odd shadow do not get a say
        q, *_ = np.linalg.lstsq(A, y, rcond=None)
        off = y - A @ q
        keep = np.abs(off) < 2 * max(off.std(), 1e-4)
        A, y = A[keep], y[keep]
    if q[0] < .01 or (y - A @ q).var() > .6 * y.var():
        return one
    one[torn] = np.clip(whole @ q / q[0], .5, 1.8)
    return one


def pale(w, c: np.ndarray) -> np.ndarray:
    """The colours of the near ring with that bank as pale as the picture from the air has it. The satellite saw it in one square with the river
    and the plain; the plain says what light the finer picture was taken in."""
    torn, air, wet, g = w.data.get("raw"), w.data.get("aerial"), (w.data.get("wet") or {}).get(0), w.grids[0]
    if torn is None or air is None:
        return c
    n = c.shape[0]
    up = lambda m: np.kron(m, np.ones((n // g.n,) * 2, bool))
    a = np.clip(air[np.ix_(np.arange(n) * air.shape[0] // n, np.arange(n) * air.shape[1] // n)][..., :3], 0, 1).astype(np.float32) ** 2.2
    plain = up((True if wet is None else ~wet) & ~ndimage.binary_dilation(torn, iterations=int(6 / g.cell)) & ~w.data["bank"][0]).astype(np.float32)
    if not plain.any():
        return c
    s, soft = 25 * n / (2 * g.half), ndimage.gaussian_filter(up(torn).astype(np.float32), 1.5)[..., None]
    far = lambda v: np.stack([ndimage.gaussian_filter(v[..., b] * plain, s, truncate=3) for b in range(3)], -1)
    a = a / up(_sunward(w, torn, a[::n // g.n, ::n // g.n]))[..., None]
    want = np.clip(a * np.clip((far(c) + 1e-6) / (far(a) + 1e-6), .2, 3), .012, .6)
    lum = np.array([.3, .6, .1], np.float32)
    # bare earth has one hue along a bank: what its lit part shows. Shade, and brush leaning over it, would run down the face in green stripes
    of, has = want / np.maximum(want @ lum, 1e-4)[..., None], up(torn)
    lit = has & (a @ lum >= np.median((a @ lum)[has])) & (2 * a[..., 1] - a[..., 0] - a[..., 2] < .04 * a.sum(-1))
    if lit.sum() > 50:
        want = (want @ lum)[..., None] * (.85 * np.median(of[lit], 0) + .15 * of).astype(np.float32)
    want *= np.clip(np.maximum(want @ lum, .8 * (c @ lum)) / np.maximum(want @ lum, 1e-4), 1, 2.5)[..., None]  # (its own shade is not its colour)
    # such a picture burns out where it is brightest, and no loam or silt, however dry, gives back more than a third of the light
    full = want @ lum
    want *= (np.where(full > .2, .2 + (full - .2) * .36, full) / np.maximum(full, 1e-4))[..., None]
    return (c + (want - c) * soft).astype(np.float32)


def _sheer(s: np.ndarray, cell: float) -> np.ndarray:
    """Near something steeper than earth or scree can stand. They lie at forty-five degrees too, and are no cliff for it."""
    return ndimage.uniform_filter((s > 1.4).astype(np.float32), max(3, int(18 / cell) | 1)) > .1


def _islets(w, g: Grid, h: np.ndarray, scope: dict, most: float = 4000.) -> np.ndarray:
    """Rocks that stand in the sea by themselves with nothing built on them, and their feet under water. They are rock however near a town they lie, and however
    green the shallows around them look from above."""
    out = np.zeros(h.shape, bool)
    if not w.data.get("ocean"):
        return out
    who, n = ndimage.label(h > .4 - w.origin_elevation, np.ones((3, 3)))
    if n < 2:
        return out
    every = np.arange(1, n + 1)
    size = ndimage.sum_labels(np.ones_like(h), who, every) * g.cell**2
    fit = (size < most) & (size > 12) & (ndimage.maximum(h, who, every) > 2.5 - w.origin_elevation)
    if not fit.any():
        return out
    all_ = [q.geom for k in ("building", "segment") for q in scope.get(k, [])]
    built = surface.rasterize([(q.buffer(4), 1) for q, k in zip(all_, surface.beside(all_, np.r_[False, fit][who], g, 5)) if k], g) > 0
    fit &= ndimage.maximum(built, who, every) == 0
    return ndimage.binary_dilation(np.r_[False, fit][who], iterations=max(1, int(round(4 / g.cell))))


UNTERRACED = {"US", "CA", "AU", "NZ", "IS", "GL", "AQ", "FK"}  # where hardly anybody ever cut a hillside into steps to farm it


def _brinks(h: np.ndarray, cell: float) -> np.ndarray:
    """A cliff of fourteen metres and more, and eight metres round it. Nobody lays a terrace wall where one step more is the last: Étretat had a slab of one over the chalk."""
    span = max(3, int(9 / cell) | 1)
    sheer = ndimage.maximum_filter(h, span) - ndimage.minimum_filter(h, span) > 14
    return ndimage.distance_transform_edt(~sheer) * cell < 8 if sheer.any() else sheer


def _tilled(w, g, reach: float = 250.0) -> np.ndarray | None:
    """Where steps in a hillside can be terraces, or None if anywhere. In a country without the custom they are only where the map has crops: the ledges round Vernal Fall's pool, in the middle of Yosemite,
    stood as four kilometres of dry stone with a coping and a strip of lawn behind it."""
    if ((getattr(w, "place", None) or {}).get("cc") or "").upper() not in UNTERRACED:
        return None
    crops = [(f.geom.buffer(reach), 1) for k in ("land_use", "land") for f in w.data["near"].get(k, []) if f.props.get("class") in ("farmland", "vineyard", "orchard") and f.geom.area > 0]
    return surface.rasterize(crops, g) > 0 if crops else np.zeros((g.n, g.n), bool)


def _waterside(w, r: int, g, m: np.ndarray) -> np.ndarray:
    """Where a town comes down to the sea, a broad steep face (of `m`) within sixty metres of it is the shore's own rock, with houses on top. A narrow one is a wall there too."""
    sea = w.data.get("sea", {}).get(0)
    if r != 0 or sea is None or not sea.any():
        return np.zeros_like(m)
    return (ndimage.distance_transform_edt(~sea) * g.cell < 60) & ndimage.binary_opening(m, iterations=max(1, round(2.5 / g.cell)))


def find(w) -> None:
    """`w.data["cliff"][r]`: True on a rock face, for the near and middle rings (and the finer sheet), and `w.data["bank"][r]`
    where steep ground is only earth."""
    w.data["cliff"], w.data["cliff_steep"], w.data["bank"], earth = {}, {}, {}, False
    cov1, sand1, beds = w.data["covers"][1], w.data.get("sand", {}).get(1), w.fact("beds") is not None and not w.data.get("column")
    for r in SHEETS:
        g, h = grid(w, r), ground(w, r)
        f = ndimage.gaussian_filter(h, .8)
        gy, gx = np.gradient(f, g.cell)
        s = np.hypot(gx, gy)
        k = max(3, int(12 / g.cell) | 1)
        tall = ndimage.maximum_filter(f, k) - ndimage.minimum_filter(f, k)
        m = (s > 1.0) & (tall > (5 if r == 0 else 7))
        if beds:  # each block has a top as well as a face
            tops = (ndimage.gaussian_filter(s, 4 / g.cell) > 1.02) & (tall > 7) & ~m
            m |= tops
        if np.median(native(w, r)) <= 2.5:
            m &= _sheer(s, g.cell)
        cov, sand = (w.data["covers"][0], w.data.get("sand", {}).get(0)) if r == 0 else (cov1, sand1)
        if r == WIDE:
            cov, sand = over_sheet(w, cov), over_sheet(w, sand)
        no = np.zeros_like(m)
        scope = w.data["near" if r == 0 else "mid"]
        rocks = _islets(w, g, h, scope)
        if cov is not None:  # a step in a town is a wall
            no |= (ndimage.uniform_filter((cov == 50).astype(np.float32), max(3, int(40 / g.cell) | 1)) > (.5 if beds else .35)) & ~rocks & ~_waterside(w, r, g, m) & ~_abyss(w, r, g, f, m)
        at = ndimage.maximum_filter(m, int(40 / g.cell) | 1)  # (of a flat town's hundred thousand houses hardly one stands by a rock)
        near = [q for q in scope.get("segment", []) if q.props.get("class") in surface.CARRIAGE and q.props.get("subtype") == "road" and not surface.raised(q)]
        near = [(q.geom.buffer(surface.width_of(q) / 2 + 1.5), 1) for q, k in zip(near, surface.beside([q.geom for q in near], at, g, 30)) if k]
        no |= surface.rasterize(near, g) > 0
        no |= _stood(w, *g.centres(), STOOD)
        if r == 0:
            no |= embank.no_crag(w, g, s)
        if beds and r == 0:  # a path along the slope lies on ground and walls of its own
            held = [(q.geom.buffer(surface.width_of(q) / 2 + 1), 1) for q in scope.get("segment", []) if q.geom.geom_type == "LineString" and not surface.raised(q)]
            no |= (surface.rasterize(held, g) > 0) & (s < 1.8)  # (what is steeper than that beside it is the rock it was cut into)
        wets = w.data.get("wet") or {}
        if w.data.get("held") and (1 if r == WIDE else r) in wets and folk.where(w).town > .55:  # a river held level through a town runs between walls, not rocks
            wet, level = (over_sheet(w, np.asarray(q[1], np.float32)) if r == WIDE else q[0] for q in (w.data["wet"], w.data["water_level"]))
            far, (i, j) = ndimage.distance_transform_edt(np.asarray(wet) < .5, return_indices=True)
            no |= (far * g.cell < 500) & (h - np.asarray(level)[i, j] < 20)  # and its streets step down to it by walls and ramps
        if r == 0 and w.data.get("port") is not None:  # a harbour's quay stands steep over its dredged basin, and is masonry
            no |= ndimage.binary_dilation(w.data["port"], iterations=max(1, int(4 / g.cell)))
        if (ward := eastern.wards(w)) is not None:  # every step of the hill a castle of Japan stands on was faced with stone, down to its moat
            no |= surface.rasterize([(ward, 1)], g) > 0
        scanned = bigwall.zone(w, *g.centres(), h)
        no |= scanned
        w.data["bank"][r] = bank = banks(w, g, h, scope, np.broadcast_to(native(w, r) >= summits.COARSE, h.shape))
        no |= bank
        if r == 0 and (planted := stairs.banks(w, g)) is not None:
            no |= planted
        houses = [q.geom for q in scope.get("building", [])]
        no |= (surface.rasterize([(q.buffer(2), 1) for q, k in zip(houses, surface.beside(houses, at, g, 3)) if k], g) > 0) & (s < 2)
        if sand is not None:
            no |= sand & (s < .8)
        sat = w.data["sats"][0] if r == 0 else over_sheet(w, w.data["sats"][1])
        if sat is not None:  # a hillside seen green from above has its soil yet, and the steps in it are terrace walls and not crags
            wide = ndimage.gaussian_filter(h, 5 / g.cell)
            wide = np.hypot(*np.gradient(wide, g.cell))
            # (a survey from orbit irons a wall flat: what still leans over 45 degrees in it is rock with bushes on its ledges)
            flat = native(w, r) >= summits.COARSE
            no |= (not w.data.get("pillars")) & (surface.greenness(sat, g.cell) > .5) & (wide < np.where(flat, 1.05, 1.35)) & (s < np.where(flat, 1.6, 2.4)) & ~rocks
        if r == 0 and np.median(w.data["native"][0]) <= 1.2:
            walls, land = surface.terraces(h, g.cell, sat)
            if (sea := w.data.get("sea", {}).get(0)) is not None and sea.any():  # rocks by the water are no terraces, green as the shallows look
                dry = ndimage.distance_transform_edt(~sea) * g.cell > 30
                walls, land = walls & dry, land & dry
            back = ~_brinks(h, g.cell)
            walls, land = walls & back, land & back
            if (tilled := _tilled(w, g)) is not None:
                walls, land = walls & tilled, land & tilled
            tillable = h + w.origin_elevation < surface.tillage(w.frame.lat)
            walls, land = walls & tillable, land & tillable
            if walls.sum() * g.cell**2 > 300:
                w.data["terraces"] = walls, land
                no |= land
                w.note("terraces", "surveyed", "", f"{land.sum() * g.cell**2 / 1e4:.1f} ha of hillside cut into steps, as the survey has them; that dry stone holds them up is inferred")
        leaf = w.data.get("canopy") or [None] * 2  # woods hold on to very steep ground, and hide what is under them
        leaf = [None if q is None else (q.top > 3.5) & (q.cover > .3) for q in leaf[:2]]
        leaf = leaf[0] if r == 0 else over_sheet(w, leaf[1])
        rooted = steepwood.met(w, 0 if r == 0 else 1)
        if rooted is not None:  # (and what a laser met there counts for more than a map read from pictures)
            rooted = rooted if r == 0 else over_sheet(w, rooted) > .5
            leaf = rooted if leaf is None else (leaf > .5) | rooted
        if leaf is not None:
            if sat is not None and _desert(w):  # in dry country the map of leaves takes a crag for a tree, but no crag is green
                leaf = leaf & (surface.greenness(sat, g.cell) > .35)
            no |= (ndimage.gaussian_filter(leaf.astype(np.float32), 5 / g.cell) > .45) & (s < np.where(native(w, r) >= summits.COARSE, 1.9, steepwood.CLING if steepwood.much(w) > .5 else 2.4) if not w.data.get("pillars") else s < 1.0)  # (from pillars.py come walls: what was seen green from above stands on their heads and between them)
        m = closed(m & ~no, 1) & ~no
        gap, n = ndimage.label(~m)  # a shelf in the middle of a face is part of it
        shelf = (np.bincount(gap.ravel()) * g.cell**2 < 500)[gap] & ~m & ~no
        if beds:
            shelf |= tops & m
        m |= shelf
        lab, n = ndimage.label(m, np.ones((3, 3)))
        if n:
            size = np.bincount(lab.ravel())
            size[0] = 0
            fit = size * g.cell**2 > (60 if r == 0 else 160)
            if r == 0 and np.median(w.data["native"][0]) <= 1.2:  # a slab that leans well back is all there in a survey as fine as this, and lies better as ground
                # (unless it is known how its beds lie: then it breaks into blocks along them, however it leans, and a map of heights has them all smoothed)
                fit &= np.bincount(lab.ravel(), s.ravel()) > (.95 if beds else 1.45) * np.maximum(size, 1)
            if scanned.any():  # what goes on below a scanned wall is no small rock of its own
                fit[np.unique(lab[ndimage.binary_dilation(scanned, iterations=2)])] = True
                fit[0] = False
            m = fit[lab]
        cut = _cuts(m, h, s, scope, g)
        if cut.any():
            m, shelf, earth = m & ~cut, shelf & ~cut, True
            w.data["bank"][r] = bank | (ndimage.distance_transform_edt(~cut) * g.cell < 15) & ~m  # its ends are lower, and earth too
        reef = w.data.get("reef", {}).get(r)
        if reef is not None:  # rocks in the surf are rock all over, however low
            reef = reef & (h > .7 - w.origin_elevation) & ~no
            m, shelf = m | reef, shelf | reef
        tower = w.data.get("fins" if r == 0 else "fins_wide")
        if tower is not None:  # what a laser found to be rock (fins.py) is rock from top to foot, however slender
            tower = tower & (tall > 4) & ~w.data["bank"][r]
            tower = tower | (s > 1.15) & ndimage.binary_dilation(tower, iterations=int(10 / g.cell)) & ~no & ~w.data["bank"][r]  # and so is what stands steep between two of them
            m, shelf = m | tower, shelf | tower
            no &= ~tower
        t = np.clip((s - STEEP[0]) / (STEEP[1] - STEEP[0]), 0, 1)
        t = np.where(ndimage.binary_dilation(m, iterations=1) & ~no, np.maximum(t * t * (3 - 2 * t), shelf * .7), 0)
        w.data["cliff"][r] = m & (t > .3)
        w.data["cliff_steep"][r] = np.maximum(ndimage.gaussian_filter(t.astype(np.float32), .7), t.astype(np.float32))  # a sheer wall may be one cell wide
    _shoulders(w)
    w.data["cliff"][1] = under_sheet(w, w.data["cliff"][WIDE], "mean") > .4
    w.data["bank"][1] = under_sheet(w, w.data["bank"][WIDE], "mean") > .4
    if earth:
        w.note("river banks", "inferred", "", "low cuts in flat ground beside a river are drawn as earth, not rock; their shape is the survey's")


def _abyss(w, r, g, f, m) -> np.ndarray:
    """Steep ground too high for anybody to have built it: Ronda stands to the very edge of its gorge on both sides, and those ninety metres are no retaining wall."""
    if np.median(native(w, r)) > 5:  # (a survey from orbit has the houses themselves in it)
        return np.zeros_like(m)
    k = max(3, int(40 / g.cell) | 1)
    drop = ndimage.maximum_filter(f, k) - ndimage.minimum_filter(f, k)
    lab, n = ndimage.label(m & (drop > 28))
    return (np.bincount(lab.ravel()) * g.cell**2 > 400)[lab] & (lab > 0) if n else np.zeros_like(m)


def _shoulders(w) -> None:
    """Over a wall of soft level beds the ground leans back, and is earth and heath down to the very brink: it is no face, however steep."""
    if _bedded(w) < .5 or w.data.get("column"):  # (asked in this order: the first may be what finds the second)
        return
    for r in (0, WIDE):
        g, h, face = grid(w, r), ground(w, r), w.data["cliff"][r]
        if not face.any():
            continue
        f = ndimage.gaussian_filter(h, 2.2 / g.cell)
        s = np.hypot(*np.gradient(f, g.cell))
        k = int(44 / g.cell) | 1
        lo, hi = ndimage.minimum_filter(f, k), ndimage.maximum_filter(f, k)
        lean = face & (s < 1.35) & (hi - lo > 14) & (f - lo > .62 * (hi - lo))
        lean = ndimage.binary_opening(lean, iterations=max(1, int(1.5 / g.cell)))
        lab, n = ndimage.label(lean)
        if n:
            lean = (np.bincount(lab.ravel()) * g.cell**2 > 40)[lab] & lean
        face &= ~lean
        w.data["cliff_steep"][r] = np.where(lean, 0, w.data["cliff_steep"][r]).astype(np.float32)


# ----------------------------------------------------------------------------------------------------------- what is on them

class Noise:
    """Smooth random numbers in space, about -1 to 1."""
    # The lattice they hang on stands askew. Upright, its layers were level lines over a whole wall: rows of dashes as in woven cloth
    ASKEW = np.array([[2, -1, 2], [2, 2, -1], [-1, 2, 2]], np.float64) / 3

    def __init__(self, seed: int, n: int = 48):
        self.n, self.t = n, (np.random.default_rng(seed).random((n, n, n)) * 2 - 1).astype(np.float32)

    def __call__(self, x, y, z):
        n, q = self.n, []
        for a in (x * u + y * v + z * w for u, v, w in self.ASKEW):
            i = np.floor(a)
            f = (a - i).astype(np.float32)
            q.append((i.astype(np.int64) % n, f * f * (3 - 2 * f)))
        (i, a), (j, b), (k, c) = q
        i1, j1, k1 = (i + 1) % n, (j + 1) % n, (k + 1) % n
        t = self.t
        mix = lambda p, q, f: p + (q - p) * f
        return mix(mix(mix(t[i, j, k], t[i1, j, k], a), mix(t[i, j1, k], t[i1, j1, k], a), b),
                   mix(mix(t[i, j, k1], t[i1, j, k1], a), mix(t[i, j1, k1], t[i1, j1, k1], a), b), c)


def _blocks(x, y, z, seed: int):
    """Rock parted along its joints: for each point a number for the block it is in, 0 to 1, and how far in from the crack it is."""
    i, j, k = (np.floor(a).astype(np.int64) for a in (x, y, z))
    best = np.full(x.shape, 9., np.float32)
    second, own = best.copy(), np.zeros(x.shape, np.float32)
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            for c in (-1, 0, 1):
                I, J, K = i + a, j + b, k + c
                h = (I * 73856093 ^ J * 19349663 ^ K * 83492791 ^ seed) & 0x7fffffff
                h = (h * 48271) % 2147483647
                u = (h % 1021) / 1021
                v = (h // 1021 % 1019) / 1019
                t = (h // 1040399 % 1013) / 1013
                # blocks have flat sides: nearest by the longest side, not by the straight line
                d = np.maximum(np.maximum(np.abs(I + .15 + .7 * u - x), np.abs(J + .15 + .7 * v - y)), np.abs(K + .15 + .7 * t - z)).astype(np.float32)
                m = d < best
                second = np.where(m, best, np.minimum(second, d))
                own = np.where(m, (u * 7.13 + v * 3.7 + t) % 1, own).astype(np.float32)
                best = np.where(m, d, best)
    return own, second - best


def _unit(a: np.ndarray) -> np.ndarray:
    return a / max(float(a.std()), 1e-6)


# how much of a wall of each kind stands in courses, whatever the land behind it says: lava lies in flows, and lime and sand were laid down in beds. (Ash that came down hot welded into one mass, tens of metres of it, and parts along upright joints: in courses it was masonry)
COURSES = dict(turbidite=.5, basalt=.55, sandstone=.55, limestone=.5, karst=.3, tuff=.05, conglomerate=.35, chalk=.3)

# rubble that set hard as it lay, tens of metres of it at a time without a bed: it parts nowhere, so its walls are smooth and round from the crest to the foot (Meteora, Montserrat, Kata Tjuta)
WASHED = ("conglomerate",)


def _washed(w) -> bool:
    return bool(known := w.fact("rock")) and known.value in WASHED


def slick(w) -> bool:
    """Whether it is sandstone nearly all through, which wears to bare smooth slabs."""
    told = w.fact("rock")
    return bool(told and (told.shares or {}).get("sandstone", 0) > .7)


def bald(w, r: int, k: np.ndarray, slope: np.ndarray, cell: float) -> np.ndarray:
    """The classes of a ring where a tower of cemented rubble has a bare round shoulder: neither turf nor soil keeps a hold there once it is steeper than some 27 degrees, though a satellite's square on it is half the
    lawn of the top. (Meteora's towers wore grass down to the edge of their walls, like loaves with moss on them.) Among needles it is the other way about: what leans back there under 40 degrees is what
    has crumbled off them, and no wall with beds in it. But fins of sandstone (Arches) stand on bare rock: it wears away grain by grain, and leaves no rubble."""
    if (fins := w.data.get("fins" if r == 0 else "fins_wide")) is not None and not w.data.get("column") and not slick(w):
        g, q = w.grids[r], w.grids[0] if r == 0 else grid(w, WIDE)
        x, z = Grid(g.half, len(k), g.cx, g.cz).centres()
        near = q.sample(ndimage.binary_dilation(fins, iterations=2).astype(np.float32), x, z) * q.contains(x, z) > .3
        return np.where((k == surface.ROCK) & (slope < .84) & ~near, surface.GRAVEL, k).astype(k.dtype)
    if not _washed(w):
        return k
    wall = ndimage.maximum_filter(slope[::4, ::4] > 1.3, 2 * max(1, round(60 / (4 * cell))) + 1).repeat(4, 0).repeat(4, 1)[:k.shape[0], :k.shape[1]]
    rng = np.random.default_rng(11)
    drift = sum(a * ndimage.zoom(rng.standard_normal((int(len(k) * cell / q) + 4,) * 2), q / cell, order=1)[:len(k), :len(k)] for a, q in ((.05, 40.0), (.05, 14.0)))
    return np.where(wall & (slope > .5 + drift) & np.isin(k, (surface.GRASS, surface.SCRUB, surface.SOIL, surface.GRAVEL)), surface.ROCK, k).astype(k.dtype)


class Rock:
    """How a place's rock breaks. `bedded` is 0 for one mass cut by joints and 1 for flat beds laid one on another."""

    def __init__(self, seed: int, bedded: float):
        rng = np.random.default_rng(seed)
        self.seed, self.bedded, self.courses = seed, bedded, bedded
        self.n = [Noise(seed + i) for i in range(3)]
        self.stone, self._relief = None, {}  # what photographs show of it (strata.py)
        a = rng.uniform(0, 2 * np.pi)
        dip = rng.uniform(.005, .03) if bedded > .5 else rng.uniform(.1, .5)
        self.dip = (dip * math.cos(a), dip * math.sin(a))
        a = rng.uniform(0, np.pi)
        self.turn = math.cos(a), math.sin(a)
        self.fluted = False  # cut into fins and needles, by water that runs down it and not along its beds
        self.whole = False  # one smooth skin from the crest to the foot, as a desert's bare dome has: what is loose has long gone, and no frost breaks more off
        self.washed = False  # and one that rain runs down, in the same few places each time
        self.red = 0.0  # how red with iron it is (`_iron`)
        self.lie = None  # which way the top of a bed looks, where somebody has seen them stand on end
        thick = np.exp(rng.normal(.15, .75, 400)).clip(.25, 6)
        n = np.searchsorted(np.cumsum(thick), PILE)
        thick = thick[:n] * PILE / thick[:n].sum()
        self.top, self.thick = np.cumsum(thick), thick
        soft = lambda k: ndimage.gaussian_filter1d(rng.standard_normal(n), k, mode="wrap")
        # hard beds come in runs, with soft ones between
        self.hard = np.clip(.5 + .5 * soft(1.2) * 1.6 + .25 * rng.standard_normal(n), 0, 1)
        self.pale = np.clip(soft(2.5) * 2 + .45 * rng.standard_normal(n), -1.6, 1.6)
        self.rust = np.clip(soft(1.5) * 1.8, -1, 1.6)
        # whole packs of beds are weaker than others: where each begins and ends, and how weak it is
        q, at = [], 0.
        while at < PILE:
            a, b = float(np.exp(rng.normal(1.9, .5)).clip(3, 18)), float(np.exp(rng.normal(1.0, .5)).clip(1.4, 7))
            q.append((at + a, at + a + b, rng.uniform(.45, 1)))
            at += a + b
        self.weak = np.array(q)

    def sway(self, x, y, z):
        """How far beds stray from the plane they were laid in, up to about a metre."""
        return .9 * self.n[0](x / 37, y / 60, z / 37) + .12 * self.n[1](x / 4, y / 9, z / 4)

    def stand(self, dip: float, toward: float) -> None:
        """Beds that dip so many degrees toward a compass bearing."""
        d, t = math.radians(dip), math.radians(toward)
        self.lie, self.dip = (math.sin(d) * math.sin(t), math.cos(d), -math.sin(d) * math.cos(t)), (0., 0.)

    def laid(self, x, y, z):
        """A place as it was when the beds still lay flat."""
        if self.lie is None:
            return x, y, z
        b = np.array(self.lie)
        u = np.cross(b, (0., 0., 1.)) if abs(b[2]) < .9 else np.cross(b, (1., 0., 0.))
        u /= np.linalg.norm(u)
        return tuple(x * q[0] + y * q[1] + z * q[2] for q in (u, b, np.cross(u, b)))

    def bed(self, x, y, z):
        """The bed at a place that `laid` gave."""
        s = (y + self.dip[0] * x + self.dip[1] * z + self.sway(x, y, z)) % PILE
        i = np.minimum(np.searchsorted(self.top, s), len(self.top) - 1)
        return i, self.top[i] - s

    def relief(self, v: float, q: dict) -> np.ndarray:
        """The own relief of the photographed stone, or of one wall `q` of it, as finely as voxels of v metres can hold it."""
        k = round(math.log2(max(v, .1)) * 2), id(q)
        if k not in self._relief:
            self._relief[k] = ndimage.gaussian_filter(q["out"], .5 * 2 ** (k[0] / 2) / q["px"], mode=("nearest", "wrap" if q is self.stone else "nearest"))
        return self._relief[k]

    def eaten(self, x, y, z, under, sheer, tall, slim=0., v=0.) -> np.ndarray:
        """Metres that weather has eaten into a wall under the beds that hold: into its weak packs, and right below its brink. Whoever measures from the
        air sees the brinks and never the hollows, so a survey of any fineness leaves room for them; but not on a slope, which it does see. `under`
        is the depth below the brink, `sheer` how upright the wall is (0 to 1), `tall` its height, `slim` how much of it is needles
        (0 to 1): a hollow that goes metres into those from every side left their heads lying on them like pebbles laid by hand."""
        B, n = self.courses, self.n
        if self.stone is not None or self.lie is not None:
            return np.zeros(len(x), np.float32)
        bay = _blocks(x / 7.5, y / 400, z / 7.5, self.seed + 31)[0]  # it goes in by whole blocks, joint to joint, and each breaks off at a height of its own
        s = (y + self.dip[0] * x + self.dip[1] * z + self.sway(x, y, z) + 2.4 * (bay - .5)) % PILE
        i = np.minimum(np.searchsorted(self.weak[:, 1], s), len(self.weak) - 1)
        a, b, much = self.weak[i].T
        t = np.clip((s - a) / (b - a), 0, 1) * (s > a)
        # deepest right under the roof, and running out to nothing over what has fallen from it
        shape = lambda t: np.clip(t / .8, 0, 1) ** 1.3 * np.clip((1 - t) / .07, 0, 1)
        here = np.clip(n[0](x / 41, y / 23, z / 41) * 2.6 + .8 * B - .25, 0, 1)  # it comes and goes along the wall, more so where the beds are not laid like planks
        pack = shape(t) * much * np.minimum(1.1 + .42 * (b - a), 3.4) * here * (.55 + .75 * bay)
        # the last hard bed is a cap, one to four metres of it, with the deepest hollow below
        cap = 1.2 + 2.6 * np.clip(n[1](x / 53, y * 0, z / 53) + .4, 0, 1) + .8 * bay
        low = 2.2 + 3 * np.clip(n[2](x / 29, y * 0 + .4, z / 29) + .5, 0, 1)
        lid = shape(1 - np.clip((under - cap) / low, 0, 1)) * (under > cap) * 2.4 * np.clip(n[1](x / 33, y * 0 + .8, z / 33) * 1.8 + .7, 0, 1) * (.5 + .8 * bay)
        # a mass of rock without beds only parts along its joints, and its walls are whole
        k = np.clip((B - .1) / .4, 0, 1)
        into = np.maximum(pack, lid) * k * sheer * np.clip((tall - 6) / 14, 0, 1) * (1 - .85 * slim)
        if self.fluted:  # a gully every three to eight metres, all the way down, as deep as a man is tall or two; and the beds between are worn round
            wind = .5 * n[1](x / 11, y / 13, z / 11)
            rill = lambda a, c: np.clip(1 - np.abs(n[2](x / a + wind, y / 170 + c, z / a + wind)) / .34, 0, 1) ** 1.3
            into = .4 * into + np.maximum(3.2 * rill(max(5.5, 3 * v), 0), 1.6 * rill(max(2.6, 1.5 * v), .5) * (v < 1.6)) * (.55 + .6 * np.clip(n[0](x / 27, y / 90, z / 27) + .5, 0, 1)) * np.clip((tall - 3) / 6, 0, 1) * (.35 + .65 * sheer) * (1 - .55 * slim)
            i, down = self.bed(x, y, z)  # and soft beds are worn in all round, by a hand or an arm: that makes the knobs
            into += 1.3 * np.clip(.75 - self.hard[i], 0, 1) * np.clip(np.minimum(down, self.thick[i] - down) / .35, 0, 1) * np.clip(self.thick[i] / max(v, .1) - 1, 0, 1) * np.clip((tall - 3) / 6, 0, 1) * (1 - .5 * slim)
        return into.astype(np.float32)

    def strip(self) -> np.ndarray:
        """The pile of beds from bottom to top as the viewer reads it, finer than any mesh: colour (128 leaves the rock as it
        is), and which way the rock leans there (above 128, up). One line of 4096."""
        n, rng = 4096, np.random.default_rng(self.seed + 77)
        s = (np.arange(n) + .5) * PILE / n
        i = np.minimum(np.searchsorted(self.top, s), len(self.top) - 1)
        down = self.top[i] - s
        edge = np.minimum(down, self.thick[i] - down)
        fine = sum(a * _unit(ndimage.gaussian_filter1d(rng.standard_normal(n), k, mode="wrap")) for a, k in ((.5, 1.2), (.5, 4), (.4, 11)))
        shut = np.exp(-(edge / .09) ** 2) * np.clip(.3 + self.hard[i], 0, 1)
        k = np.interp(self.bedded, [0, .4, 1], [.08, .64, 1]) if not self.washed else .12  # (granite has no beds to be told apart)
        c = np.exp(k * (self.pale[i] * .24 + fine * .11 - shut * .55))[:, None]
        rust = np.clip(self.rust[i] + .25 * fine, 0, 1) * .65 * k
        c = c * _stain(rust, self.red)
        out = self.hard[i] * 1.1 + fine * .05 - shut * .25  # metres it stands out
        lean = -np.gradient(ndimage.gaussian_filter1d(out, 1.0, mode="wrap"), PILE / n)
        return np.clip(np.column_stack([c * 128, 128 + 60 * k * np.tanh(lean / 2.5)]) + .5, 0, 255).astype(np.uint8)

    def out(self, x, y, z, v: float, size: float, facing=None, sure=0):
        """Metres the rock stands out of the survey's slope, how deep in a crack a point is (0 to 1), and which bed it is of.
        Nothing finer than two voxels (v) is put in. Rock that was photographed breaks as it does there, on walls that face `facing`, and nothing is made up as far as their shape is `sure`."""
        B, (c, s) = self.bedded, self.turn
        X, Z = x * c - z * s, x * s + z * c
        real = 0
        if self.stone is not None and facing is not None:
            real = strata.sample(self.stone, lambda q: self.relief(v, q), x, y, z, *facing)
            big = self.n[0](X / 23, y / 70, Z / 23) * .6 + self.n[1](X / 11, y / 34, Z / 11) * .4
            if self.stone["px"] < strata.FAR:
                return np.broadcast_to(size, x.shape) * .5 * (1 - sure) * big + real, np.clip(-1.6 * real, 0, 1), np.zeros(len(x), int)
            # seen from miles off: its great corners are known, and not what is on them
        if self.lie is not None:
            x, y, z = self.laid(x, y, z)
            X, Z = x * c - z * s, x * s + z * c
        fine = lambda metres: float(np.clip((metres / v - 1) / 1.5, 0, 1))
        i, down = self.bed(x, y, z)
        th = self.thick[i]
        part = np.clip((th / v - .8) / 1.2, 0, 1)
        up = th - down
        edge = np.minimum(down, up)
        groove = np.exp(-(edge / np.maximum(.10, v * .45)) ** 2) * part
        ledge = (self.hard[i] * (1 - .35 * (1 - down / th))) * part + .5 * (1 - part)
        beds = ledge * 2.1 - groove * .5 - 1.0
        if self.lie is not None:  # a wall cut across tilted beds shows their edges: none stands out by more than half its breadth, or it would have snapped
            beds = np.clip(.45 * th, .1, 2.1) * (ledge - .5) - groove * .3
        # great buttresses, then blocks, then rubble
        big = self.n[0](X / 23, y / 70, Z / 23) * .6 + self.n[1](X / 11, y / 34, Z / 11) * .4
        if self.whole:
            return (big * 1.6 + 1.15) * size + real, np.zeros(len(x)), i
        # joints wander, and most of them are shut
        jog = .5 * self.n[1](x / 6, y / 6, z / 6)
        o1, e1 = _blocks((X + jog * 2) / (6.5 + 3 * B), y / (10 + 9 * B), (Z - jog * 2) / (5 + 3 * B), self.seed)
        ajar = np.clip(self.n[2](x / 13, y / 21, z / 13) * 1.6 + .45, 0, 1)
        crack = np.exp(-(e1 / max(.03, .4 * v / 6)) ** 2) * ajar
        out = big * (1.5 + .7 * B) + (o1 - .5) * (1.7 - .9 * B) - crack * (.6 - .1 * B)
        deep = crack * .6 * min(1, .5 / v)
        if fine(1.7) > 0:
            o2, e2 = _blocks((X - jog) / 1.9, (y + jog) / (2.6 - 1.7 * B), (Z + jog) / 1.6, self.seed + 9)
            k2 = np.exp(-(e2 / max(.06, .4 * v / 1.8)) ** 2) * ajar
            out = out + fine(1.7) * ((o2 - .5) * (.75 - .4 * B) - k2 * .14)
            deep = np.maximum(deep, k2 * .35 * fine(1.7))
        if fine(.8) > 0:
            out = out + fine(.8) * .16 * self.n[2](x / .75, y / .5, z / .75)
        out = out + beds * B + self.n[2](x / 3.1, y / (3.1 - 1.5 * B), z / 3.1) * .35
        deep = np.maximum(deep, groove * B * .6 * np.clip(self.n[1](x / 8, y / 3, z / 8) + .6, 0, 1))
        return (out * .8 + 1.15) * size + real, np.clip(deep, 0, 1), i


def _bedded(w) -> float:
    """Whether the rock lies in flat beds: told by the mountainsides where there are any, or else by flat ground behind the brink."""
    if (told := w.fact("rock.beds")) and told.how == "told":
        return float(told.value)
    if w.data.get("pillars"):  # level beds a man's height to a house's, one mass from joint to joint
        return .55
    if "layered" not in w.data:
        column.find(w)
    if w.data["layered"] is not None:
        return max(w.data["layered"], _bands(w))
    for r in SHEETS:
        m, g = w.data["cliff"].get(r), grid(w, r)
        if m is None or m.sum() < 200 / g.cell:
            continue
        f = ndimage.gaussian_filter(ground(w, r), 6 / g.cell if g.cell < 6 else 1)
        gy, gx = np.gradient(f, g.cell)
        k = max(3, int(60 / g.cell) | 1)
        top = ndimage.maximum_filter(f, k)
        brink = ndimage.binary_dilation(m, iterations=max(1, int(30 / g.cell))) & ~m & (f > top - .25 * np.maximum(top - ndimage.minimum_filter(f, k), 1))
        if brink.sum() < 50:
            continue
        return float(np.clip((np.mean(np.hypot(gx, gy)[brink] < .22) - .3) / .35, 0, 1))
    return .3


def _bands(w) -> float:
    """Mudstone, sandstone and limestone in one formation lie on one another in thin beds, though they make no benches: Bryce Canyon weathers to pillars too narrow for that, and
    was taken for one great wall with curtains of varnish. In a desert, where nothing hides it. (What one stone makes up is a mass of it.)"""
    told = w.fact("rock")
    share = (told.shares or {}) if told else {}
    laid = [share.get(n, 0) for n in ("slate", "sandstone", "limestone", "karst", "chalk", "conglomerate")]  # (the map's mudstone is our slate)
    return .8 if _desert(w) > 0 and sum(laid) > .9 and laid[0] > .15 and max(laid) < .6 and not w.data.get("domes") else 0.


def _spray(w) -> float:
    """Metres over the sea to which rock is kept dark by the waves: a step in a quiet bay or the Mediterranean, twice a man where the ocean comes in."""
    sea = (w.data.get("sea") or {}).get(1)
    if sea is None or 30 < w.frame.lat < 46 and -6 < w.frame.lon < 36.5:
        return 1.8
    return 1.8 + 2.4 * min(1.0, 2.5 * float(sea.mean()))


def _desert(w) -> float:
    """How much this is a desert, 0 to 1, by the days it rains. (A dry summer is none.)"""
    wet = w.fact("climate.wet")
    return float(np.clip((.2 - wet.value) / .08, 0, 1)) if wet else 0.


def _iron(c: np.ndarray) -> float:
    """0 to 1, how much the rock is red with iron, by its colour."""
    return float(np.clip((c[0] / max(c[1], 1e-3) - 1.35) / .15, 0, 1))


def _stain(rust: np.ndarray, red: float) -> np.ndarray:
    """What to multiply the colour of a rock by where so much rust is in it. In red rock it is red; in a pale one it is ochre. (Red on white chalk is pink,
    and in the blue light of the shade pink is violet: the streaks across Durdle Door.)"""
    much = .02 + .08 * red
    return np.stack([1 + much * rust, 1 - much * rust, 1 - .34 * rust], 1)


def _rusted(c: np.ndarray) -> np.ndarray:
    """Red rock as red as the ground under it, which is nothing but its crumbs. From above a pixel of ten metres on a wall holds blue shade and brush too, and salmon comes out as tan."""
    w = np.array([.3, .6, .1])
    red = c[..., 0] / np.maximum(c[..., 1], 1e-3)
    much = np.interp(red, [1.35, 1.5, 1.65], [0, 1, 2.2])  # (measured on the spot, the sandstone of Uluru sends back five times as much red as blue: from orbit it is under three)
    much = np.minimum(much, np.maximum(np.log(2.4 / np.maximum(red, 1e-3)) / np.log(1.12 / .96), 0))[..., None]  # nothing is redder than that
    out = c * np.array([1.12, .96, .78]) ** much
    return out * ((c @ w) / np.maximum(out @ w, 1e-6))[..., None]


def _lit(c: np.ndarray, on: np.ndarray, cell: float) -> None:
    """Rock that lay in shade when the satellite came by is blue with sky, and stood among its red neighbours as a gray one. It gets the hue of the brighter rock within a hundred metres, and half the light it lacked."""
    if on.sum() < 50:
        return
    weigh = np.array([.3, .6, .1], np.float32)
    lum = c[..., :3] @ weigh
    wide = lambda v: ndimage.gaussian_filter(v.astype(np.float32), 60 / cell, truncate=2)
    mean = wide(lum * on) / np.maximum(wide(on), 1e-4)
    sun = on & (lum > mean)
    much = wide(sun)
    hue = np.stack([wide(c[..., b] * sun) for b in range(3)], -1) / np.maximum(much, 1e-4)[..., None]
    own = hue @ weigh
    dim = on & (much > .01) & (lum < .9 * own)
    share = np.clip((1 - lum[dim] / own[dim]) / .4, 0, 1)[:, None]  # (a dark bed among pale ones is as dark as a third less: it keeps some of its own)
    out = hue[dim] / own[dim][:, None] * (.5 * (lum[dim] + own[dim]))[:, None]
    c[dim, :3] += (.85 * share * (out - c[dim, :3])).astype(c.dtype)


def _out_of_shade(w) -> None:
    """A valley so deep that the satellite never saw its floor in the sun has slides of rubble in it as black as coal, and a little blue, for the sky was all that lit them. They are what fell from the
    walls above, and have their colour."""
    tint, lum = np.asarray(w.data["tint"], np.float32), np.array([.3, .6, .1], np.float32)
    own = float(tint @ lum)
    for c, k in zip(w.data["colours"], w.data["classes"]):
        at = np.arange(c.shape[0]) * k.shape[0] // c.shape[0]
        k = k[np.ix_(at, at)]
        l = c[..., :3] @ lum
        # (rock of a strong colour tells by its hue alone where it lay in shade: slate gray patches in orange granite are the sky's light on it)
        if (red := float(tint[0] / max(tint[2], 1e-3))) > 1.5:
            rock = np.isin(k, (surface.ROCK, surface.GRAVEL))
            hue = c[rock, 0] / np.maximum(c[rock, 2], 1e-3)
            much = (np.interp((hue - 1) / (red - 1), [.12, .4], [1, 0]) * np.interp(l[rock] / own, [.55, .9], [1, 0]))[:, None]
            c[rock, :3] = (c[rock, :3] * (1 - much) + tint * (.5 + .5 * l[rock] / own)[:, None] * much).astype(c.dtype)
            l = c[..., :3] @ lum
        on = np.isin(k, (surface.SOIL, surface.ROCK, surface.GRAVEL)) & (l < .4 * own) & (c[..., 2] > .92 * c[..., 0])
        if not on.any():
            continue
        was, much = l[on], np.interp(l[on] / own, [.25, .4], [1, 0])[:, None]
        new = tint * (.68 * np.clip(was / max(float(np.median(was)), 1e-4), .65, 1.5))[:, None]
        c[on, :3] = (c[on, :3] * (1 - much) + new * much).astype(c.dtype)


def _bleached(w) -> None:
    """Bare limestone in the ground's own mesh is as pale as the walls that stand beside it (`_unsoiled`)."""
    more, tint = w.data.get("rock_paler", 1.), w.data["tint"]
    if more < 1.1:
        return
    lum = np.array([.3, .6, .1], np.float32)
    for c, k in zip(w.data["colours"], w.data["classes"]):
        at = np.arange(c.shape[0]) * k.shape[0] // c.shape[0]
        on = k[np.ix_(at, at)] == surface.ROCK
        v = c[on, :3]
        l = np.maximum(v @ lum, 1e-3)
        up = np.clip(float(tint @ lum) * 1.05 / l, 1, more)[:, None]
        grey = l[:, None] * (np.asarray(tint, np.float32) / float(tint @ lum))  # (and as grey: what made it dark was brown)
        c[on, :3] = ((v + (grey - v) * min(1, more - 1) * .8) * up).astype(c.dtype)


GRANITE = np.array([.315, .272, .222], np.float32)  # fresh faces of it in the sun, as linear light


def _towers(w) -> None:
    """A tower of rock that the survey lost whole (summits.py) is lost to the satellite too, which has its shade and the ice behind it. What stands sheer for hundreds of metres stands in one mass:
    granite, or a limestone as pale."""
    for x, z, reach, top in w.data.get("towers_of_rock") or []:
        for r, g in enumerate(w.grids[:3]):
            c, k = w.data["colours"][r], w.data["classes"][r]
            if c is None or not g.contains(x, z, -reach):
                continue
            n = c.shape[0]
            cell = 2 * g.half / n
            j, i = int((z - g.cz + g.half) / cell), int((x - g.cx + g.half) / cell)
            m = int(1.2 * reach / cell) + 1
            sl = slice(max(j - m, 0), min(j + m + 1, n)), slice(max(i - m, 0), min(i + m + 1, n))
            if sl[0].start >= sl[0].stop or sl[1].start >= sl[1].stop:
                continue
            Z, X = np.mgrid[sl]
            X, Z = g.cx - g.half + (X + .5) * cell, g.cz - g.half + (Z + .5) * cell
            y = g.sample(w.ground[r], X.ravel(), Z.ravel()).reshape(X.shape) + w.origin_elevation
            much = np.clip((1.15 * reach - np.hypot(X - x, Z - z)) / (.35 * reach), 0, 1) * np.clip((y - top + 1.15 * reach) / (.3 * reach), 0, 1)
            was = c[sl]
            lum = np.maximum(was @ np.array([.3, .6, .1], np.float32), 1e-3)
            grain = np.clip(lum / np.median(lum), .8, 1.25)[..., None]  # what light and dark there was stays, faintly
            c[sl] = (was + (GRANITE * grain ** .5 - was) * much[..., None]).astype(c.dtype)
            s = max(k.shape[0] // n, 1)
            on = np.kron(much > .4, np.ones((s, s), bool)) if k.shape[0] == s * n else None
            if on is not None:
                box = k[sl[0].start * s:sl[0].stop * s, sl[1].start * s:sl[1].stop * s]
                box[on & (box != surface.SNOW)] = surface.ROCK


def rusty(w) -> tuple[float, float]:
    """How far the loose ground of a red desert goes by the rock it came from (`_rusted`), and how far the rock itself does."""
    tint = w.data.get("tint")
    if tint is None:
        return 0., 0.
    return (_desert(w) * float(np.interp(tint[0] / max(tint[1], 1e-3), [1.9, 2.2], [0, 1])),
            _iron(tint) * ((_desert(w) > 0) if not w.data.get("column") else _desert(w)))  # its far walls too, which the ground's own mesh draws (a pile of beds has a colour for each)


def crumbs(w) -> None:
    """The sand round a red rock in the desert is that rock, ground small. A pixel of ten metres holds a third brush and its shade besides, which are drawn here as plants of their own, and salmon comes out as khaki. (So does one of thin tussocks.)"""
    tint = w.data.get("tint")
    if tint is None:
        return
    _towers(w)
    _out_of_shade(w)
    _bleached(w)
    much, rock = rusty(w)
    if not much + rock:
        return
    for r, (c, k) in enumerate(zip(w.data["colours"], w.data["classes"])):
        n, m = c.shape[0], k.shape[0]
        at = np.arange(n) * m // n
        own = k[np.ix_(at, at)]
        if rock and r:
            _lit(c, own == surface.ROCK, w.grids[r].half * 2 / n)
        fell = (w.data.get("talus") or {}).get(r)  # (what fell from the walls is the same stone: left out, orange sand ended at gray scree along a line)
        fell = fell[np.ix_(at, at)] & (own == surface.GRAVEL) if fell is not None else False
        for share, on in ((much, np.isin(own, (surface.SOIL, surface.SAND, surface.SCRUB, surface.GRASS)) | fell), (rock, own == surface.ROCK)):
            c[on, :3] += (share * (_rusted(c[on, :3]) - c[on, :3])).astype(c.dtype)


def _chalk(w) -> float:
    """How surely the cliffs are of chalk. No other rock is so white, and from above one sees of its walls only their own shade and the turf on their brink."""
    told = w.fact("rock")
    return float((told.shares or {}).get("chalk", 0)) if told else 0.0


def _tint(w, r: int, bedded: float) -> np.ndarray:
    """The rock's own colour. From above a face is a sliver in its own shadow, so most is learnt from what fell off it. Mountainsides
    are broad enough to be asked themselves."""
    w.data.pop("rock_grown", None)
    w.data.pop("rock_greens", None)
    if told := w.fact("rock.colour"):  # somebody has stood before it
        w.data["rock_seen"] = np.clip(facades.linear(told.value), .04, .62)
        return w.data["rock_seen"]
    broad = {q: _mountain(w, q) for q in ((r, 1 - r) if r in (0, 1) else (0, 1))}
    if (near := _near_green(w)) is not None:  # (what is broad may lie miles off: the walls one stands before have the greater say)
        w.data["rock_grown"] = .3 * w.data.get("rock_grown", near) + .7 * near
    for q in (r, 1 - r):
        if broad[q] is not None:
            w.data["rock_seen"] = broad[q]
            lum, kind = np.array([.3, .6, .1]), stones.usual(w, broad[q], bedded)
            own = broad[q] / (broad[q] @ lum)
            # how pale it is was seen, and its kind helps with the hue; but where moss hides it, what was seen is mostly the moss
            hid = .9 * stones.grown(w)
            seen = float(np.exp(np.log(broad[q] @ lum) * (1 - hid) + np.log(kind @ lum) * hid))
            pale = _unsoiled(w, seen, hid) * (1 - .4 * hid)
            w.data["rock_paler"] = _unsoiled(w, seen, hid) / max(seen, 1e-3)
            # (in a desert nothing grows on it, and every kind wears the same rust: there the eye knows best)
            says = max(.3 - .25 * _desert(w), _shaded(w, seen, hid)[1])
            if (white := _chalk(w)) > .5:
                pale = float(np.exp(np.log(pale) * (1 - .8 * white) + np.log(kind @ lum) * .8 * white))
            return np.clip(_rusted((own * (1 - says) * (1 - hid) + kind / (kind @ lum) * (says + (1 - says) * hid)) * pale), .04, .62)
    g, face = w.grids[r], w.data["cliff"][r]
    c, k = w.data["colours"][r], w.data["classes"][r]
    if c.shape[0] != g.n:
        c, k = c[::2, ::2], k[::2, ::2]
    lum = c @ np.array([.3, .6, .1], np.float32)
    green = c[..., 1] / np.maximum(c[..., 0], 1e-3)
    fair = (green < 1.04) & ~np.isin(k, (surface.ASPHALT, surface.PAVING, surface.BED, surface.SNOW))
    broad = ndimage.binary_erosion(face, iterations=max(1, int(6 / g.cell)))
    bare = (broad if (broad & fair).sum() * g.cell**2 > 2e4 else ndimage.binary_dilation(face, iterations=max(2, int(25 / g.cell)))) & fair
    out = np.array([.27, .26, .235])
    if bare.sum() > 40:
        L = lum[bare]
        q = c[bare][(L >= np.percentile(L, 55)) & (L <= np.percentile(L, 95))].mean(0)
        l = q @ [.3, .6, .1]
        # dry grass and soil on the ledges are browner than the stone: only a strong colour is the rock's, or any in a desert
        cov, dry = w.data["covers"][r], _desert(w)
        desert = 0 if cov is None else min(1, 1.6 * float(np.isin(cov[ndimage.binary_dilation(face, iterations=2)], (20, 60)).mean()))
        if dry > 0:
            # where it hardly rains nothing hides the ground, and what lies beside a wall came off it. A wall seen from above is blue with
            # sky and shadow: its hue is that of the open ground around it
            beside = ndimage.binary_dilation(face, iterations=max(3, int(60 / g.cell))) & ~ndimage.binary_dilation(face, iterations=2) & fair
            if beside.sum() > 200:
                hue = np.median(c[beside], 0)
                q = q * (1 - dry) + dry * hue * l / max(hue @ [.3, .6, .1], 1e-3)
                l = q @ [.3, .6, .1]
        # the beach at the foot of soft cliffs is what the sea made of them, and lies open to the sky where the wall is a sliver in its own shade.
        # (black lava has white beaches, of shells: only of a rock that itself was laid down as grains)
        told = w.fact("rock")
        grains = sum((told.shares or {}).get(n, 0) for n in ("limestone", "karst", "sandstone", "chalk", "conglomerate")) if told else 0
        beach = ndimage.binary_dilation(face, iterations=max(3, int(90 / g.cell))) & (k == surface.SAND) & (ground(w, r) + w.origin_elevation > 1.5) if grains > .6 and w.data.get("ocean") else np.zeros(1, bool)
        if beach.sum() * g.cell**2 > 2500:
            sand = np.median(c[beach], 0)
            q = q * .2 + .8 * sand * l / max(sand @ [.3, .6, .1], 1e-3)
            l = q @ [.3, .6, .1]
        q = l + (q - l) * max(np.interp(q[0] / max(q[2], 1e-3), [1.35, 1.9], [.35, 1]), desert, dry)
        seen = q / max(l, 1e-3) * np.clip(1.05 * l, .05, .5) * (.84 + .16 * bedded)
        # a wide face was seen itself; of any other the kind of rock knows more than the grass and gravel round it
        w.data["rock_seen"] = seen
        much = .3 if (broad & fair).sum() * g.cell**2 > 2e4 else .65
        much *= 1 - .8 * dry
        much = max(much, _chalk(w), .9 * stones.grown(w))  # where moss hides the wall, what was seen is the moss and the gravel at its foot
        out = np.exp(np.log(np.maximum(seen, 1e-3)) * (1 - much) + np.log(stones.usual(w, seen, bedded)) * much)
    out = out * (1 - .4 * stones.grown(w))  # a wall that is seldom dry is dark, and darker for what grows in its pores
    return np.clip(out, .04, .62)


def _midsummer(w, r: int, faces: np.ndarray, green: np.ndarray) -> np.ndarray:
    """How green over red those faces are when everything that grows on them is green, whatever the date of the visit: grass on a wall turns in autumn while the moss beside it stays, and a
    satellite sees the two as one. (Of Skógafoss's cliff in September it said that nothing grew there.) Where it is midsummer anyway, or no such picture is to be had, as they are now."""
    top = 7 if w.frame.lat >= 0 else 1
    if abs((w.when.month - top + 6) % 12 - 6) <= 1 or not (wet := w.fact("climate.wet")) or wet.value < .34:  # (in a dry land nothing on a wall is moss: stones.grown)
        return green
    try:
        got = imagery.reflectance(w.frame, w.grids[r], top, min(w.when.year, datetime.now().year))
    except net.Unavailable:
        got = None
    k, g = w.data["classes"][r], w.grids[r]
    if got is None or w.data["sats"][r] is None or got[0].shape[:2] != k.shape:
        return green
    # (cleared of shade and made into the ground's colours as those of the day were, or it is greener than they can be)
    sat, tall = got[0], (w.data.get("canopy") or [None] * 3)
    if (sun := surface.passing(got[1], w.frame.lat, w.frame.lon)) is not None and sun[0] >= 8:
        crown = tall[r].top if r < len(tall) and tall[r] is not None else None
        sat = surface.unshade(sat, w.data["covers"][r], w.ground[r], g.cell, *sun, crown)[0]
    # (and measured against those of the day made the same way: rubble and spray have been painted over them since)
    pair = [surface.colour(g, k, q, None, None) for q in (sat, w.data["sats"][r])]
    if k.shape != faces.shape:
        pair = [c[::2, ::2] for c in pair]
    seen = faces & (pair[0][..., 0] > .02) & (pair[1][..., 0] > .02)
    then, now = (float(np.median(c[seen][:, 1] / c[seen][:, 0])) if seen.sum() > 100 else 1. for c in pair)
    return green * max(1., then / now)


def _unsoiled(w, pale: float, hid: float) -> float:
    """How pale a wall is that the map knows for limestone or granite. From orbit a face is one pixel with its clefts, its own shade and the brush on its ledges, and all of them darken it, but nothing makes it
    paler than it is: Dubrovnik's white cliffs came out as brown as mud."""
    told = w.fact("rock")
    share = (told.shares or {}) if told else {}
    # (granite likewise: El Capitan was as dark as slate. But where it rains on most days its lichens are as dark as that)
    wet = w.fact("climate.wet")
    for kinds, most in ((("limestone", "karst", "chalk"), .65), (("granite",), .65 * float(np.interp(wet.value, [.28, .45], [1, .2])) if wet else 0.)):
        sure = sum(share.get(n, 0) for n in kinds)
        if sure >= .6:
            break
    else:
        if not pillars.here(w):
            return pale * _shaded(w, pale, hid)[0]
        kinds, most, sure = ("sandstone",), .65, 1  # (all that the satellite sees of a pillar is the wood on its head and the shade at its foot)
    own = [(share.get(k["id"], 0), float(np.asarray(k["colour"]) @ [.3, .6, .1])) for k in stones.library.surfaces(stones.PACK)["kinds"] if k["id"] in kinds]
    own = sum(a * b for a, b in own) / sum(a for a, _ in own)
    much = most * float(np.interp(sure, [.6, .9], [0, 1])) * (1 - hid) * float(np.interp(own / max(pale, 1e-3), [1.2, 1.9], [0, 1]))
    return float(np.exp(np.log(max(pale, 1e-3)) * (1 - much) + np.log(own) * much))


def _shaded(w, pale: float, hid: float) -> tuple[float, float]:
    """How much paler than it was seen a wall must be, whatever it is made of, and how little its hue says then, 0 to 1. Stone has crusts and stains, which make a wall half as light as what is freshly broken off
    it, or a little less; a wall that is a third as light was seen in its own shade, and that is gray and blue. (The Three Sisters, ocher sandstone, came out as black as coal.) Where it rains on most days its lichens may be that dark."""
    told, wet = w.fact("rock"), w.fact("climate.wet")
    share = (told.shares or {}) if told else {}
    own = [(share.get(k["id"], 0), float(np.asarray(k["colour"]) @ [.3, .6, .1])) for k in stones.library.surfaces(stones.PACK)["kinds"]]
    if (sure := sum(a for a, _ in own)) < .5:
        return 1., 0.
    times = float(np.exp(sum(a * np.log(b) for a, b in own) / sure)) / max(pale, 1e-3)
    much = .8 * float(np.interp(times, [1.8, 3.5], [0, 1])) * (1 - hid) * (float(np.interp(wet.value, [.28, .5], [1, .5])) if wet else 1)
    return max(times, 1.) ** much, much


def _near_green(w) -> float | None:
    """How much of the walls within some hundred metres is green, 0 to 1, as the satellite itself saw them, for its colour on our map has had the green taken out of the rock; None where there are too few.
    Skogafoss' own wall was too narrow to be asked, and its moss went by gray slopes 2 km away."""
    green, area = [], []
    for r in (0, 1):
        g, face, sat = w.grids[r], w.data["cliff"][r], w.data["sats"][r]
        if face is None or sat is None:
            continue
        x, z = g.centres()
        k = max(1, sat.shape[0] // g.n)
        v = sat[::k, ::k]
        cls = w.data["classes"][r]
        cls = cls[:: max(1, cls.shape[0] // g.n), :: max(1, cls.shape[0] // g.n)]
        if v.shape[:2] != face.shape or cls.shape != face.shape:
            continue
        on = face & (np.hypot(x, z) < 600) & (v[..., 0] > .01) & ~np.isin(cls, (surface.SNOW, surface.BED, surface.SAND))
        if (cov := w.data["covers"][r]) is not None:  # (trees that stand on its ledges are no moss)
            m = max(1, cov.shape[0] // g.n)
            on &= cov[::m, ::m] != 10 if cov[::m, ::m].shape == face.shape else True
        if r == 1:
            on &= ~w.grids[0].contains(*np.broadcast_arrays(x, z), 2)
        q = v[..., 1][on] / v[..., 0][on]
        green.append(_midsummer(w, r, on, q))
        area.append(np.full(len(q), g.cell**2))
    if not green or (area := np.concatenate(area)).sum() < 2500:
        return None
    o = np.argsort(green := np.concatenate(green))
    return float(np.interp(green[o][np.searchsorted(np.cumsum(area[o]), area.sum() / 2)], [1.05, 1.15, 1.3, 1.45, 1.8], [0, .1, .4, .7, 1]))


def _mountain(w, r: int) -> np.ndarray | None:
    """The colour of the bare rock on faces broader than what the satellite blurs together, or None where there are none. What grows
    in the cracks tints them all, so the least green of them speak."""
    g, face, c, k = w.grids[r], w.data["cliff"][r], w.data["colours"][r], w.data["classes"][r]
    if face is None or not face.any():
        return None
    if c.shape[0] != g.n:
        c, k = c[::2, ::2], k[::2, ::2]
    core = ndimage.binary_erosion(face, iterations=max(1, int(12 / g.cell))) & ~np.isin(k, (surface.SNOW, surface.BED, surface.SAND))
    v = c[core & (c[..., 0] > .02)]
    if len(v) * g.cell**2 < 4e4:
        return None
    green = v[:, 1] / v[:, 0]
    kept, green = green, _midsummer(w, r, core, green)
    # how green such faces are, all of them that one sees: the wall behind the houses alone would have the whole range under moss
    seen = w.data.setdefault("rock_greens", [])
    seen += [(float(q), len(v) * g.cell**2 / 21) for q in np.quantile(green, np.linspace(0, 1, 21))]
    q, much = np.array(sorted(seen)).T
    w.data["rock_grown"] = float(np.interp(q[np.searchsorted(np.cumsum(much), much.sum() / 2)], [1.03, 1.08, 1.17, 1.3], [0, .15, .7, 1]))  # stones.grown (three quarters moss and grass over grey rock, seen as one, are no greener than 1.17)
    green = kept
    v = v[green <= max(np.percentile(green, 25), 1.02 * np.median(green[green <= np.percentile(green, 25)]))]
    lum = v @ np.array([.3, .6, .1])
    q = np.median(v[(lum >= np.percentile(lum, 30)) & (lum <= np.percentile(lum, 90))], 0)
    l = float(q @ [.3, .6, .1])
    strong = np.interp(q[0] / max(q[2], 1e-3), [1.4, 2.2], [.45, 1])
    return np.clip((l + (q - l) * strong) * 1.08, .06, .62)  # its cracks are dark, and are drawn by themselves


# ----------------------------------------------------------------------------------------------------------------- the mesh

def _nets(f: np.ndarray):
    """Surface nets: a point in every voxel the surface passes through, and a quad across every edge it cuts. Points in voxels."""
    neg = f < 0
    a = neg[:-1, :-1, :-1]
    some = np.zeros_like(a)
    every = np.ones_like(a)
    for i in (0, 1):
        for j in (0, 1):
            for k in (0, 1):
                q = neg[i:f.shape[0] - 1 + i, j:f.shape[1] - 1 + j, k:f.shape[2] - 1 + k]
                some |= q
                every &= q
    cut = some & ~every
    I = np.argwhere(cut)
    if not len(I):
        return None
    ids = np.full(cut.shape, -1, np.int64)
    ids[cut] = np.arange(len(I))
    P, W = np.zeros((len(I), 3)), np.zeros(len(I))
    for ax in range(3):
        b, c = [q for q in range(3) if q != ax]
        for j in (0, 1):
            for k in (0, 1):
                p = I.copy()
                p[:, b] += j
                p[:, c] += k
                q = p.copy()
                q[:, ax] += 1
                u, v = f[tuple(p.T)], f[tuple(q.T)]
                m = (u < 0) != (v < 0)
                t = np.where(m, u / np.where(m, u - v, 1), 0)
                at = p.astype(float)
                at[:, ax] += t
                P[m] += at[m]
                W[m] += 1
    P /= W[:, None]
    quads = []
    for ax in range(3):
        b, c = (ax + 1) % 3, (ax + 2) % 3
        lo = [slice(None)] * 3
        hi = [slice(None)] * 3
        lo[ax], hi[ax] = slice(0, -1), slice(1, None)
        s = [slice(1, -1)] * 3
        s[ax] = slice(None)
        A, B = neg[tuple(lo)][tuple(s)], neg[tuple(hi)][tuple(s)]
        for flip in (False, True):
            e = np.argwhere((A & ~B) if not flip else (~A & B))
            if not len(e):
                continue
            e[:, b] += 1
            e[:, c] += 1
            ring = []
            for j, k in ((0, 0), (1, 0), (1, 1), (0, 1)):
                q = e.copy()
                q[:, b] -= j
                q[:, c] -= k
                ring.append(ids[tuple(q.T)])
            q = np.stack(ring, 1)
            quads.append(q[:, ::-1] if flip else q)
    return P, np.vstack(quads) if quads else np.zeros((0, 4), np.int64)


def _tile(w, r, rock: Rock, tint, x0: float, z0: float, side: float, v: float, look):
    """The skin over one square of faces, in voxels of v metres."""
    g, steep = grid(w, r), w.data["cliff_steep"][r]
    n = int(round(side / v))
    t = (np.arange(-1, n + 2)) * v
    X, Z = np.meshgrid(x0 + t, z0 + t, indexing="ij")
    S = g.sample(steep, X, Z)
    S_ = np.zeros_like(S)
    for q in w.data.get("rounds") or []:
        d, far = upright._at(q, X, Z)
        near = d < far.max(0) + 2.5
        S, S_ = np.where(near, 1, np.where(d < q["reach"] + 6, 0, S)), np.maximum(S_, near)
    past = None if look.get("reach") is None else g.sample(look["reach"], X, Z)  # a wall that stands over its foot may come in from the next square
    if max(S.max(), 0 if past is None else past.max()) < .25 and (look["bare"] is None or g.sample(look["bare"], X, Z).max() < .5):
        return None
    s = max(_own(w, r), .35 * v / g.cell)
    H = _smooth(w, r, s)
    h = g.sample(H, X, Z, 3 if g.cell > v else 1)
    gx, gz = np.gradient(h, v)
    lean = None
    if w.data.get("upright"):
        lean = g.sample(_about(w, r, s, "low"), X, Z), g.sample(_about(w, r, s, "high"), X, Z), facing(w, X, Z)
    else:
        lean = _undercut(look, rock, X, Z, v, w, r, s)
        if lean is None and S.max() < .25 and (look["bare"] is None or g.sample(look["bare"], X, Z).max() < .5):
            return None
    near = (ndimage.maximum_filter(S, max(3, int((3 if lean is None else 15) / v) | 1)) if lean is None or past is None else np.maximum(S, past)) > .05  # past all that is shown, or its edge would show too
    T = None if look["bare"] is None else g.sample(look["bare"], X, Z)
    if T is not None:
        near |= T > .05
    lo, hi = h[near].min() - 1.5 * v - .8, h[near].max() + 1.5 + 1.5 * v + (4 if w.data.get("rounds") else 0)
    if past is not None and lean is not None:  # (and higher than anything that lies in this square)
        hi = max(hi, float(g.sample(_about(w, r, s, "high"), X, Z)[near].max()) + 1.5 * v)
    y0 = math.floor(lo / v) * v
    m = int(math.ceil((hi - y0) / v)) + 1
    y = y0 + np.arange(m) * v
    sure = None
    # how far off the slope a point is, across it
    inv = 1 / np.sqrt(1 + ndimage.gaussian_filter(np.hypot(gx, gz), .7) ** 2)
    b = (y[None, :, None] - h[:, None, :]) * inv[:, None, :]
    if lean is not None:  # every height is moved out by its own share, so the wall stands over its foot
        if len(lean) == 3:
            low, high, look_ = lean
            dx, dz, sure = upright.shift(w, X, y, Z, low if look["sea"] is None else np.maximum(low, look["sea"]), high, look_)
        else:
            far, dx, dz, base, foot = lean
            up = np.clip((y[None, :, None] - base[:, None, :] - 1) / foot[:, None, :], 0, 1)
            up = far[:, None, :] * up * up * (3 - 2 * up)
            dx, dz = up * dx[:, None, :], up * dz[:, None, :]
        out_ = lambda q: g.sample(q, X[:, None, :] - dx, Z[:, None, :] - dz)  # what is moved in may come from past the edge of this square
        h3, i3 = out_(H), out_(_about(w, r, s, "across"))
        b = np.where(np.abs(dx) + np.abs(dz) > .02, (y[None, :, None] - h3) * i3, b)
    stack = upright.about(w, X, y, Z)
    if stack is not None:
        b = np.where(stack[0][:, None, :], stack[1], b)
        sure = np.where(stack[0], 1, 0 if sure is None else sure)
    bite = 0 if sure is not None or rock.courses < .1 or rock.stone is not None or v > (4 if rock.fluted else 2) else _about(w, r, s, "sheer")
    bite = bite if isinstance(bite, int) else g.sample(bite, X, Z)
    band = (b > -2.6 * v - .1 - 4.6 * (np.asarray(bite) > .05).reshape(bite.shape[0], 1, -1) if not isinstance(bite, int) else b > -2.6 * v - .1) & (b < 5.2 + v) & near[:, None, :]
    f = (b - 1).astype(np.float32)
    I = np.nonzero(band)
    px, py, pz = X[I[0], I[2]], y[I[1]], Z[I[0], I[2]]
    # a low bank breaks into small steps, a wall into great ones
    tall = g.sample(_about(w, r, s, "high"), X, Z) - g.sample(_about(w, r, s, "low"), X, Z)
    size = np.clip(tall, 4, 40)[I[0], I[2]]
    size = (.55 + .45 * np.clip((size - 6) / 22, 0, 1)) * look["loose"]
    # and what leans back is worn: standing on it one looks along it, and every step in it is a spike
    size = size * (.35 + .65 * np.clip((.74 - inv[I[0], I[2]]) / .2, 0, 1))
    out, deep, bed = rock.out(px, py, pz, v, size, None if rock.stone is None else facing(w, px, pz), 0 if sure is None else sure[I[0], I[2]])
    M = S[I[0], I[2]] if lean is None else np.maximum(out_(steep), S_[:, None, :])[I]
    keep = np.clip((M - .12) / .5, 0, 1)
    cap = _about(w, r, s, "cap")
    cap = g.sample(cap, X, Z)[I[0], I[2]] if lean is None else out_(cap)[I]
    if stack is not None:
        cap = np.where(stack[0][I[0], I[2]], stack[3][I[0], I[2]] + .5, cap)
    worn = np.clip((cap - py) / 2.2, 0, 1)  # weather rounds the brink
    out = out * (.3 + .7 * worn) + .3 * (1 - worn)
    if r == 0:
        room = g.sample(_about(w, r, s, "room"), X, Z)[I[0], I[2]]
        out = np.where(out > .2, .2 + (out - .2) * room, out)
    eaten = 0
    if not isinstance(bite, int):
        top, foot = (g.sample(_about(w, r, s, q), X, Z)[I[0], I[2]] for q in ("high", "low"))
        slim = g.sample(_about(w, r, s, "slim"), X, Z)[I[0], I[2]]
        eaten = rock.eaten(px, py, pz, np.maximum(top - py, 0), bite[I[0], I[2]], top - foot, slim, v) * np.clip((py - foot - .5) / 2, 0, 1)
    f[I] = b[I] - (np.maximum(out, .12 if rock.stone is None else -.3) - eaten) * keep + (1 - keep) * (.45 + .3 * v if T is None else np.where(T[I[0], I[2]] > .5, .03, .45 + .3 * v))
    # it grows outward, never up: nothing stands above the ground behind the brink
    f[I] = np.maximum(f[I], py - cap - .10 + .35 * np.clip(deep, 0, 1))
    if r == 0:  # where the wall was moved or goes in, the ground behind has to follow it, or it looks out
        air = f > 0
        low = np.where(near & air.any(1), y[air.argmax(1)], np.inf)
        low = ndimage.minimum_filter(low, int(round(1.2 * g.cell / v)) * 2 + 1)
        i, j = (np.floor((q + side / 2 - (c - g.half)) / g.cell).astype(int) for q, c in ((x0, g.cx), (z0, g.cz)))
        k = np.arange(-int(side / 2 / g.cell), int(side / 2 / g.cell) + 1)
        i, j = np.meshgrid((i + k)[(i + k >= 0) & (i + k < g.n)], (j + k)[(j + k >= 0) & (j + k < g.n)], indexing="ij")
        a, c = (np.clip(np.rint(((q + .5) * g.cell + o - g.half - p) / v).astype(int) + 1, 0, n + 2) for q, o, p in ((i, g.cx, x0), (j, g.cz, z0)))
        u, back = low[a, c], w.data["under"][0]
        m = (u < back[j, i] - .3) & (S[a, c] > .2)
        back[j[m], i[m]] = u[m] - .3
    got = _nets(f)
    if got is None or not len(got[1]):
        return None
    P, Q = got
    # only what shows: nothing sunk in the ground
    cell = np.clip(np.rint(P).astype(int), 0, np.array(f.shape) - 1)
    wide = S if T is None else np.maximum(S, T)
    wide = wide if lean is None else ndimage.maximum_filter(wide, int(5 / v) * 2 + 1) if past is None else np.maximum(wide, past)
    there = ndimage.map_coordinates(wide, [P[:, 0], P[:, 2]], order=1)
    if lean is not None:  # and all that was moved out from a steep place, however far it now stands over its foot
        out3 = np.zeros(f.shape, np.float32)
        out3[I] = M
        there = np.maximum(there, ndimage.map_coordinates(ndimage.maximum_filter(out3, 3), P.T, order=1))
    shown = keep_at = np.clip((there - .10) / .15, 0, 1)
    Q = Q[(keep_at[Q] > 0).any(1)]
    if not len(Q):
        return None
    use, inv_ = np.unique(Q, return_inverse=True)
    Q, P, cell, shown = inv_.reshape(-1, 4), P[use], cell[use], shown[use]
    G = np.stack(np.gradient(np.clip(f, -3 * v, 3 * v)), -1)
    N = np.stack([ndimage.map_coordinates(G[..., a], P.T, order=1, mode="nearest") for a in range(3)], -1)
    # where the band stops the field is flat: use the faces themselves
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)
    at = np.column_stack([x0 + (P[:, 0] - 1) * v, y0 + P[:, 1] * v, z0 + (P[:, 2] - 1) * v])
    eat = None
    if not isinstance(eaten, int):
        E = np.zeros(f.shape, np.float32)
        E[I] = eaten * keep
        eat = ndimage.map_coordinates(ndimage.maximum_filter(E, 3), P.T, order=1, mode="nearest")
    C, A = _paint(w, r, rock, tint, at, N, v, look, eat)
    return at, N, C, A, Q


def facing(w, x, z) -> tuple[np.ndarray, np.ndarray]:
    """Which way the wall about each point looks, on the whole: its own ledges do not turn it, nor the corners of a mountainside that was seen from miles off."""
    out, stone = [], w.data.get("stone")
    broad = 7 if stone is None or stone["px"] < strata.FAR else max(7, 25 * stone["px"])
    for r in (0, WIDE):
        g = grid(w, r)
        k = ("way", r, broad)
        q = _cache.get(k)
        if q is None:
            q = _cache[k] = np.gradient(ndimage.gaussian_filter(ground(w, r), broad / g.cell), g.cell)
        out.append([-g.sample(e, x, z) for e in q[::-1]])
    near = w.grids[0].contains(x, z, 2)
    nx, nz = (np.where(near, a, b) for a, b in zip(*out))
    m = np.maximum(np.hypot(nx, nz), 1e-6)
    return nx / m, nz / m


def _undercut(look, rock: Rock, X, Z, v: float, w, r, s: float):
    """The sea eats a cliff at its foot. No survey from above sees that, so only a coarse one leaves room for it: how far out the wall
    stands over its foot at each column, which way is out, how high its foot is, and how high the hollow goes. None where there is nothing of the kind.
    All of it is told by the whole ring, never by one square of the skin: two that meet have to agree."""
    sea = look["sea"]
    if sea is None or v > 2 or look["native"] < 2.5:  # no survey from the air ever sees one, but a fine one leaves less room
        return None
    k, g = ("eaten", r, s), look["grid"]
    a = _cache.get(k)
    if a is None:
        h, n, c = _smooth(w, r, s), rock.n, g.cell
        x, z = (q.astype(np.float32) for q in np.broadcast_arrays(*g.centres()))
        wide = int(7 / c) * 2 + 1
        lo, hi = ndimage.minimum_filter(h, wide), ndimage.maximum_filter(h, wide)
        tall = hi - np.maximum(lo, sea)
        far = np.clip((sea + 13 - lo) / 5, 0, 1) * np.clip((tall - 10) / 14, 0, 1) * min(1, look["native"] / 3)
        far = far * np.clip(np.hypot(x, z) / 30 - 1, 0, 1)  # nothing pushed out under the photographer's feet
        on = np.nonzero(ndimage.maximum_filter(far, int(9 / c) * 2 + 1) > 0)
        noise = lambda f, m, y: (q := np.zeros(h.shape, np.float32)).__setitem__(on, f(x[on] / m, x[on] * 0 + y, z[on] / m)) or q
        far = 5 * ndimage.gaussian_filter(far, 2 / c) * np.clip(noise(n[2], 34, .3) * 1.5 + .75, 0, 1)
        gz, gx = np.gradient(_smooth(w, r, 5 / c), c)
        m = np.maximum(np.hypot(gx, gz), .05)
        a = _cache[k] = [q.astype(np.float32) for q in (far, -gx / m, -gz / m, ndimage.gaussian_filter(np.maximum(lo, sea), 3 / c), np.clip(.38 * tall, 4, 14) * (1 + .35 * noise(n[0], 19, .7)))]
    far = g.sample(a[0], X, Z)
    return None if far.max() < .02 else (far, *(g.sample(q, X, Z) for q in a[1:]))


_cache: dict = {}


def _about(w, r, s: float, what: str) -> np.ndarray:
    """Of the smoothed ground: the foot and the brink of what is about each cell, the brink right by it, and how much of what lies upright off the slope lies across it."""
    k = (what, r, s)
    a = _cache.get(k)
    if a is None:
        h, c = _smooth(w, r, s), grid(w, r).cell
        if what == "across":
            a = 1 / np.sqrt(1 + ndimage.gaussian_filter(np.hypot(*np.gradient(h, c)), .5) ** 2)
        elif what == "sheer":  # how upright the wall by each cell is, whichever side of its brink the cell lies
            a = np.clip((ndimage.maximum_filter(np.hypot(*np.gradient(h, c)), int(1.5 / c) * 2 + 1) - 1.6) / 1.2, 0, 1)
            a = ndimage.gaussian_filter(a, 1.5 / c)
        elif what == "slim":  # what stands by itself and is narrower than some eleven metres
            k = int(round(5.5 / c))
            j, i = np.mgrid[-k:k + 1, -k:k + 1]
            open_ = ndimage.grey_opening(h, footprint=np.hypot(i, j) <= k + .2) if k else h
            a = ndimage.gaussian_filter(ndimage.maximum_filter(np.clip((h - open_ - 1.5) / 3, 0, 1), int(3 / c) * 2 + 1), 1.5 / c)
        elif what == "room":  # how much of its relief a wall has room for: the walls of a cleft a few metres wide would swell until they met
            k = int(round(24 / c)) * 2 + 1
            floor = ndimage.minimum_filter(h, k)
            low = h < floor + .35 * (ndimage.maximum_filter(h, k) - floor)
            wide = ndimage.distance_transform_edt(ndimage.distance_transform_edt(low) * c <= 7) * c <= 9.5  # what a disc of 14 m across can lie in, and the corners it does not reach
            a = np.where(ndimage.distance_transform_edt(~(low & ~wide)) * c < 5, .25, 1)
            if r == 0 and w.data.get("cut"):  # nor does rock swell over the edge of what people cut into it
                a = np.where(ndimage.distance_transform_edt(surface.rasterize([(q, 1) for q in w.data["cut"]], grid(w, r)) == 0) * c < 2.5, .1, a)
            if r == 0 and (beside := _past_rock(w, h)) is not None:  # nor across a bridge that goes by it: people walk there
                a = np.where(beside, .05, a)
            a = ndimage.gaussian_filter(a, 1.5 / c)
        elif what == "cap":
            k = int(round(2.4 / c))  # (what a slope climbs behind a point is no brink over it)
            j, i = np.mgrid[-k:k + 1, -k:k + 1]
            a = ndimage.grey_dilation(h, structure=-.45 * c * np.hypot(i, j)).astype(np.float32) if 0 < k < 12 else h
        else:
            a = ndimage.gaussian_filter((ndimage.minimum_filter if what == "low" else ndimage.maximum_filter)(h, int(14 / c) * 2 + 1), 3 / c)
        _cache[k] = a
    return a


def _past_rock(w, h: np.ndarray) -> np.ndarray | None:
    """Where, within six metres of a deck, rock stands higher than one walks on it (the Bastei's bridge runs from tower to tower)."""
    g, near = grid(w, 0), []
    for b in w.data.get("bridges") or []:
        if b.outline is None or b.kind == "culvert":
            continue
        m = surface.rasterize([(b.outline.buffer(6), 1)], g) > 0
        if m.any() and h[m].max() > float(b.y.min()) + 2:
            near.append(m & (ndimage.maximum_filter(h, int(3 / g.cell) * 2 + 1) > float(b.y.min()) + 2))
    return np.any(near, 0) if near else None


def _room(w):
    """How much of its relief a wall of the near ring has room for, asked at any place."""
    g, a = grid(w, 0), _about(w, 0, _own(w, 0), "room")
    return lambda x, z: np.where(g.contains(x, z, 2), g.sample(a, x, z), 1)


def _stands(w, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    """How high the wall is that stands at each place, foot to brink, as far as 20 m to each side tell."""
    got = np.zeros(len(x))
    for r in (WIDE, 0):
        g, h = grid(w, r), ground(w, r)
        k, s = int(40 / g.cell) | 1, 1 if r else 2
        h, k = h[::s, ::s], k // s | 1
        a = ndimage.gaussian_filter(ndimage.maximum_filter(h, k) - ndimage.minimum_filter(h, k), 4 / g.cell / s)
        on = g.contains(x, z, 2)
        got = np.where(on, Grid(g.half, len(a), g.cx, g.cz).sample(a, x, z), got)
    return got


def _own(w, r) -> float:
    """Cells over which a survey's own steps show, which are not the rock's (and sharpen() left none)."""
    n = float(np.median(native(w, r)))
    return max(.8, .55 * n / grid(w, r).cell if n < 3 else 0)


def _smooth(w, r, s: float) -> np.ndarray:
    k = (r, round(s, 2))
    a = _cache.get(k)
    if a is None:
        a = ndimage.gaussian_filter(ground(w, r), s)
        if len(_cache) > 24:
            _cache.clear()
        _cache[k] = a
    return a


def _paint(w, r, rock: Rock, tint, at, N, v: float, look, eat=None):
    """Colour of each point of the skin; how much sky its cracks let in, and how much of it is bare stone."""
    x, y, z = at.T
    g, B = look["grid"], rock.bedded
    n, real = rock.n, rock.stone is not None
    _, deep, _ = rock.out(x, y, z, v, 1.0, facing(w, x, z) if real else None)
    if eat is not None:  # a hollow sees less of the sky the further it goes in
        deep = np.maximum(deep, np.clip(eat / 4.5, 0, .75))
    c = np.tile(rock.stone["mean"] if real and rock.stone["true"] else tint, (len(x), 1))
    if real:  # its beds, cracks and stains are laid on by the viewer, finer than this mesh
        tint = c[0].copy()
    soil = tint * (np.array([.84, .74, .62]) if real else np.array([.66, .50, .40]))  # (what a photographed rock crumbles to is known by the rock)
    if (pile := w.data.get("column")) and not (real and rock.stone["true"]):
        c, soil = column.rock(pile, x, y + rock.sway(x, y, z), z)
        c = _dusted(look, pile, x, y, z, c)
    elif (seen := w.data.get("bands")) and not real:
        much = bands.times(seen, x, y + rock.sway(x, y, z), z)
        c, soil = c * much, soil * much ** .7
    rust = (0 if real else .35) * np.clip(n[1](x / 9, y / 14, z / 9) - .25, 0, 1)
    c *= _stain(rust, _iron(tint))
    if not real:
        c *= (1 + .10 * n[0](x / max(5, 2.6 * v), y / max(5, 2.6 * v), z / max(5, 2.6 * v)) + .07 * min(1, .45 / v) * n[2](x / max(1.1, 2.6 * v), y / max(1.1, 2.6 * v), z / max(1.1, 2.6 * v)))[:, None]
    c *= (1 + (.35 if real else 1) * (1 - .6 * B) * (.30 * n[1](x / 31, y / 19, z / 31) + .16 * n[2](x / 12, y / 9, z / 12)))[:, None]
    # rain runs down from the brink and leaves dark streaks; lichen greys what faces up
    top = g.sample(look["top"], x, z)
    under = np.maximum(top - y, 0)
    dry = _desert(w)
    if not real:
        c = c * weathered.ran(w, "sheet" if r == WIDE else r, x, y, z, N, under, n, v, tint)
    if pile and not (real and rock.stone["true"]):
        told = (w.fact("rock").shares or {}) if w.fact("rock") else {}
        c = _aged(n, c, x, y, z, under, column.stands(pile, x, y, z), float(np.interp(told.get("sandstone", 0), [.35, .6], [0, 1])))
    c *= (1 - (0 if real else .42) * deep)[:, None]
    grey = np.clip(N[:, 1] * 1.4 - .2, 0, 1) * (1 - B * .5) * (0 if real else .35 * (1 - dry) * (1 - .8 * _iron(tint)))  # (no lichen in a desert, and hardly any on red rock: it crumbles too fast)
    c = c * (1 - grey[:, None]) + (c.mean(1, keepdims=True) * np.array([.98, 1, .97]) * .95) * grey[:, None]
    # soil at the brink, as red as the subsoil is, and whatever grows on the ledges
    cap = np.clip(1.25 - under / (1.2 + 2.6 * B * (1 + n[0](x / 14, y * 0, z / 14)) + .3), 0, 1) * (.35 + .65 * B)
    # a shoulder that leans back is earth still, all the way over to where the wall starts
    cap = np.maximum(cap, np.clip((N[:, 1] - .38) / .2, 0, 1) * np.clip(1.6 - under / 9, 0, 1) * B)
    c = c * (1 - cap[:, None] * .75) + soil * cap[:, None] * .75
    bare = 1 - cap * .9
    plant = look["green"]
    if plant is not None:
        sea = look["sea"]
        high = 1 if sea is None else np.clip((y - sea - 5) / 8, 0, 1)
        thin = .55 * (1 - _seen_green(w, x, z)) * B * np.clip(1.6 - under / 9, 0, 1)  # bare earth from above is bare earth
        grows = np.clip((N[:, 1] - .52) / .25, 0, 1) * np.clip(n[0](x / 7, y / 7, z / 7) * 1.1 + .55 - thin - .2 * (under > 14), 0, 1) * high
        if real and sea is not None:  # salt wind keeps a brink over the sea to low cushions, with the crumbling rock between them
            tuft = n[1](x / 3.4, y / 9, z / 3.4) + .5 * n[2](x / 1.2, y / 4, z / 1.2) + .35 * n[0](x / 17, y * 0, z / 17)
            grows = grows * np.clip(tuft * 3 - .1, 0, 1)
            bare = np.maximum(bare, .55)
        if look["lush"] is not None:  # and where the slopes about it are bare, a ledge is
            grows = grows * np.interp(look["land_grid"].sample(look["lush"], x, z), [.03, .25], [0, 1])
        if look.get("dome") is not None:
            grows = grows * (1 - look["land_grid"].sample(look["dome"].astype(np.float32), x, z))
        bare = bare * (1 - grows)
        # the turf that rolls over a brink is the turf behind it, not the darkest green for miles
        about = np.clip(look["land_grid"].sample(look["turf"][..., 3], x, z) * 8, 0, 1)[:, None] * np.clip(1.5 - under / 6, 0, 1)[:, None]
        plant = plant * (1 - about) + np.stack([look["land_grid"].sample(look["turf"][..., k], x, z) for k in range(3)], 1) * about
        # (dry grass and brush are straw and olive: their blue is never under two fifths of the rest, and what was mixed out of a few satellite points of both was mustard)
        plant = np.column_stack([plant[:, :2], np.maximum(plant[:, 2], .4 * plant[:, :2].max(1))]) if np.ndim(plant) == 2 else plant
        c = c * (1 - grows[:, None]) + plant * (.8 + .3 * n[2](x / 1.3, y, z / 1.3))[:, None] * grows[:, None]
    if look["sea"] is not None:
        d = y - look["sea"]
        # black with lichen and wet as high as the waves throw it, and no even line
        wet = np.clip(1.25 * (1 - (d + (.3 + .22 * look["spray"]) * n[1](x / 3, y, z / 3)) / look["spray"]), 0, 1)
        weed = np.clip(1 - np.abs(d - .5) / .9, 0, 1) * .5
        c *= (1 - .52 * wet)[:, None]
        bare = bare * (1 - weed)
        c = c * (1 - weed[:, None]) + np.array([.035, .040, .022]) * weed[:, None]
    if pile and not real:  # the flat of a ledge is the slope's own ground, or every wall has a pale hem (the viewer reads it as such: `meshed` in afar.ts)
        flat = np.clip((N[:, 1] - .60) / .14, 0, 1)
        c = c * (1 - flat[:, None]) + _land(look, x, z) * flat[:, None]
        deep, bare = deep * (1 - flat), bare * (1 - flat)
    if look["bare"] is not None:  # past the face it is only the ground again
        rock_ = np.clip(g.sample(look["steep"], x, z) * 2.5 - .25, 0, 1)[:, None]
        c = c * rock_ + _land(look, x, z) * (1 - rock_)
        deep, bare = deep * rock_[:, 0], bare * rock_[:, 0]
    return np.clip(c, .008, .85), np.column_stack([np.clip(1 - .6 * deep, .3, 1), bare])


def _land(look: dict, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    """The ground's own colour, as fine as it is known: where the skin runs out over a slope no edge shows."""
    c, g = look["fine"] if look.get("fine") is not None else (look["land"], look["land_grid"])
    return np.stack([g.sample(c[..., k], x, z) for k in range(3)], 1)


def _turf(c: np.ndarray, green: np.ndarray, cell: float) -> np.ndarray:
    """The colour of what grows within some metres of each cell, and how much of the ground there it covers."""
    much = ndimage.gaussian_filter(green.astype(np.float32), 6 / cell)
    return np.dstack([ndimage.gaussian_filter(c[..., k] * green, 6 / cell).astype(np.float32) / np.maximum(much, 1e-3) for k in range(3)] + [much])


def _lush(w, r: int) -> np.ndarray | None:
    """How green the satellite saw the open land about each cell of a ring, 0 to 1: its walls and the water left out, for those say nothing of what grows here."""
    sat, g = w.data["sats"][r], w.grids[r]
    if sat is None:
        return None
    seen, k = surface.greenness(sat, g.cell), w.data["classes"][r]
    if seen.shape != w.ground[r].shape:
        return None
    k = k[:: k.shape[0] // seen.shape[0], :: k.shape[0] // seen.shape[0]]
    gy, gx = np.gradient(w.ground[r], g.cell)
    land = (np.interp(np.hypot(gx, gy), [.6, .9], [1, .01]) * np.where(k == surface.BED, .001, 1)).astype(np.float32)
    s = 60 / g.cell
    return (ndimage.gaussian_filter(seen * land, s) / np.maximum(ndimage.gaussian_filter(land, s), 1e-6)).astype(np.float32)


def _gale(w) -> float:
    """What is left of the bushes on walls that stand in the sea's spray, 1 for all: round a warm sea they hold on everywhere (Liguria), on the Channel and the cold oceans
    salt and gales leave turf on the brink and the wall bare (Etretat, Durdle Door, Moher)."""
    from . import stones
    warm = w.fact("climate.warm")
    return 1 - stones._salt(w) * (1 - float(np.interp(warm.value, [12.5, 15], [.04, 1]))) if warm else 1.0


def hung(w) -> np.ndarray | None:
    """Where bushes hold on in the walls of the near ground: in green country that is not cold, on ledges and in hollows, above the spray, in clumps, the fewer the steeper it is."""
    face, sea = (w.data.get("cliff") or {}).get(0), (w.data.get("sea") or {}).get(0)
    if face is None or not face.any() or abs(w.frame.lat) > 56 or w.data["sats"][0] is None or (lush := _lush(w, 0)) is None:
        return None
    g, rng = w.grids[0], np.random.default_rng(int(abs(w.frame.lat * 1e4)) + 5)
    h = ndimage.gaussian_filter(w.ground[0], .8 / g.cell)
    slope, hollow = np.hypot(*np.gradient(h, g.cell)), ndimage.gaussian_filter(w.ground[0], 5 / g.cell) - h
    clump = ndimage.gaussian_filter(rng.standard_normal(h.shape), 2.5 / g.cell)
    open_ = (slope < .9) & (w.ground[0] + w.origin_elevation > 3)
    lush = np.maximum(lush, max(np.median(lush[face]), np.percentile(lush[open_], 75) if open_.any() else 0))  # (round the walls under a town it saw roofs: then what the hills about it wear)
    likely = np.interp(lush, [.35, .75], [0, 1]) * np.interp(slope, [.7, 1.5, 2.6], [.34, .2, .03]) * np.interp(hollow, [-.6, .6], [.4, 1.7]) * np.interp(clump / max(float(clump.std()), 1e-6), [-.2, .7], [.05, 1.6])
    # (its upper third is grown over from the land behind the brink, down every ledge; lower the rock is bare)
    wide = int(30 / g.cell) | 1
    top, low = ndimage.gaussian_filter(ndimage.maximum_filter(h[::4, ::4], wide // 4 | 1), 2), ndimage.gaussian_filter(ndimage.minimum_filter(h[::4, ::4], wide // 4 | 1), 2)
    share = np.kron((h[::4, ::4] - low) / np.maximum(top - low, 4), np.ones((4, 4), np.float32))[:h.shape[0], :h.shape[1]]
    share = ndimage.gaussian_filter(share, 4)
    likely = likely * np.interp(share, [.35, .6, .8], [.7, 1.2, 3.2])
    likely = np.maximum(likely, .5 * np.interp(share, [.55, .82], [0, 1]) * np.interp(lush, [.35, .75], [0, 1]) * np.interp(slope, [1.6, 3.4], [1, .3]) * np.interp(clump / max(float(clump.std()), 1e-6), [-.7, .3], [.1, 1]))
    # (a sheer wall of soft stone that the sea eats into is bare to its brink: roots hold on where a face leans back)
    sheer = np.hypot(*np.gradient(ndimage.gaussian_filter(w.ground[0], 5 / g.cell), g.cell))[::4, ::4]
    w.data["hangs"] = np.stack([top, low, np.interp(lush[::4, ::4], [.35, .75], [0, 1]) * np.interp(sheer, [1.5, 2.6], [1, .06])]).astype(np.float32)
    if sea is not None and sea.any():  # (nothing with leaves stands in the spray)
        left = _gale(w)
        w.data["hangs"][2] *= left
        likely = left * likely * np.interp(h + w.origin_elevation, [6, 16], [0, 1])
    if over := [(falls.gap(f).buffer(1), 1) for f in w.data.get("falls") or [] if f["high"] > 3]:  # (nor where a river goes over)
        likely = np.where(surface.rasterize(over, g) > 0, 0, likely)
    return face & (rng.random(h.shape) < likely)


SCRUB = np.array([.150, .118, .042])  # the colour a wall is told to wear where a mat of dry grass and low scrub lies on it: bluer than no rock but red ones, so that the viewer knows it (coat.ts)


def _high(w, p: np.ndarray) -> tuple:
    """How high up its wall each point lies, from 0 at the foot to 1 at the brink, and how much would grow there: none of it in the spray."""
    hangs, g = w.data["hangs"], w.grids[0]
    i, j = (np.clip(((p[:, k] - c + g.half) / g.cell / 4).astype(int), 0, hangs.shape[1] - 1) for k, c in ((2, g.cz), (0, g.cx)))
    top, low, green = hangs[:, i, j].astype(float)
    if w.data.get("ocean"):
        green = green * np.interp(p[:, 1] + w.origin_elevation, [6, 16], [0, 1])
    return (p[:, 1] - low) / np.maximum(top - low, 4), green * g.contains(p[:, 0], p[:, 2], 2)


def matted(w, p: np.ndarray, N: np.ndarray) -> np.ndarray:
    """How much of the rock at each point lies under a mat of dry grass and low scrub, 0 to 1: under the brink the land behind goes on down a wall that leans back, three quarters of it
    covered, and ends along a ragged line about a third of the way down; under that only its ledges wear it. How far down it comes is inferred."""
    p = p.astype(float)
    n = N[:, 1] / np.maximum(np.linalg.norm(N[:, :3].astype(float), axis=1), 1e-6)
    share, green = _high(w, p)
    turn = np.random.default_rng(43).normal(size=(6, 3)) * np.array([[.07], [.1], [.2], [.33], [.6], [1.0]])
    ragged = np.sin(p @ turn.T + np.arange(6)) @ np.array([1, 1, .8, .7, .5, .4]) / 2.6  # (from tens of metres down to a few)
    return np.clip(np.interp(share, [.5, .74, .95], [-.9, .0, .5]) + np.interp(n, [-.15, .1, .4, .7], [-1.4, -.1, .25, .5]) + .9 * ragged, 0, 1) * np.interp(green, [.1, .6], [0, 1])


def _wears(w) -> bool:
    """Whether such a mat can be told from the rock by its colour, and is not moss (stones.grown), which is laid on by how the stone lies."""
    from . import stones
    if w.data.get("hangs") is None or w.data.get("rock") is None or w.data["rock"].stone is not None or stones.grown(w) > .05:
        return False
    c = np.median(np.concatenate([C[::max(1, len(C) // 500)] for _, _, C, _, _ in w.data["cliffs"]]), 0)
    return bool(c[2] > .55 * c[0])


def perched(w, most: int = 9000) -> np.ndarray | None:
    """The same bushes on the face of the rock itself, which stands out before the ground: rows like those of `w.data["trees"]`, held to the height they are given. The land behind a brink
    grows on down its wall: over most of the upper third, on the ledges and in the clefts under it, hardly at the foot. How tall each is, is inferred; the nearest come first."""
    from scipy.spatial import cKDTree
    from . import trees
    T, hangs, g = w.data.get("trees"), w.data.get("hangs"), w.grids[0]
    if T is None or not len(T) or hangs is None or not w.data.get("cliffs"):
        return None
    rng, at, up, mat = np.random.default_rng(41), [], [], _wears(w)
    turn = rng.normal(size=(5, 3)) * np.array([[.22], [.3], [.45], [.7], [1.1]])
    for p, N, _, _, Q in w.data["cliffs"]:
        on = g.contains(p[:, 0], p[:, 2], 2)
        if not on.any():
            continue
        p = p.astype(float)
        share, green = _high(w, p)
        d = p[Q]
        each = np.linalg.norm(np.cross(d[:, 2] - d[:, 0], d[:, 3] - d[:, 1]), axis=1).sum() / 2 / len(p)  # square metres of wall to a point
        n = N[:, :3] / np.maximum(np.linalg.norm(N[:, :3].astype(float), axis=1, keepdims=True), 1e-6)
        clump = np.sin(p @ turn.T + np.arange(5)).sum(1) / 1.6 + np.interp(share, [.3, .9], [-.9, .9]) + np.interp(n[:, 1], [-.1, .15, .6], [-1.5, 0, 1.4])
        likely = np.interp(share, [.2, .55, .85], [.02, .08, .6 if not mat else 1.]) * np.interp(clump, [-.1, .9], [0, 1]) * green
        m = on & (rng.random(len(p)) < likely * each)
        m[m] = ~falls.struck(w, p[m, 0], p[m, 2], np.ones(int(m.sum())))
        at.append(p[m]), up.append(n[m])
    if not at or not sum(map(len, at)):
        return None
    at, up = np.concatenate(at), np.concatenate(up)
    k = rng.permutation(len(at))
    k = k[np.argsort(np.hypot(at[k, 0], at[k, 2]) // 60, kind="stable")][:4 * most]
    at, up = at[k], up[k]
    h = .7 + 2.1 * rng.random(len(at)) ** 1.5 if not mat else .45 + 1.9 * rng.random(len(at)) ** 2.2  # (in dry grass they are lower, a few great ones among many small)
    near, dead, keep = cKDTree(at), np.zeros(len(at), bool), []
    for a in range(len(at)):  # crown to crown
        if not dead[a]:
            keep.append(a)
            dead[near.query_ball_point(at[a], (.45 if mat else .6) * h[a])] = True
    at, up, h = (q[keep[:most]] for q in (at, up, h))
    row = np.zeros((len(at), T.shape[1]), np.float32)
    lies = np.clip(up[:, 1], 0, 1)
    row[:, 0], row[:, 2] = at[:, 0] + up[:, 0] * .2 * h, at[:, 2] + up[:, 2] * .2 * h
    row[:, 1], row[:, 3], row[:, 4], row[:, 5] = at[:, 1] - (.5 - .4 * lies) * h, h, h * rng.uniform(.45, .8, len(h)), trees.SHRUB
    row[:, 9:10] = trees.HELD
    upright._like(T, row, rng)
    if mat:  # half of what stands in a dry wall is brown: last year's stalks, broom and heather out of flower; and salt and drought have grayed the rest
        dry = rng.random(len(row)) < .45
        row[:, 6:9] = np.where(dry[:, None], np.array([.120, .092, .048]) * rng.uniform(.7, 1.25, (len(row), 1)), row[:, 6:9] * [1.12, .84, 1.15])
    return row


def _seen_green(w, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    """How green the satellite saw the ground at each point, 0 to 1, and 1 where it is too coarse to say."""
    sat, g = w.data["sats"][0], w.grids[0]
    if sat is None:
        return np.ones(len(x))
    if getattr(w, "_green", None) is None:
        w._green = surface.greenness(sat, g.cell).astype(np.float32)
    return np.where(g.contains(x, z, 2), np.clip(2 * g.sample(w._green, x, z), 0, 1), 1)


def _stood(w, x: np.ndarray, z: np.ndarray, reach: float) -> np.ndarray:
    """Where somebody stood and saw past the ground: a face would grow out into the lens there."""
    return np.any([np.hypot(x - a, z - b) < reach for a, b in [(0, 0), *w.data.get("stood", [])]], 0)


def _eyes(w) -> list[tuple[float, float]]:
    """Where people will stand: at the spot that was asked for, and wherever somebody chose a view of this place. (The Grand Canyon's is a quarter of a mile along the rim from the spot, and beside it the rock was cut in steps of two metres.)"""
    out = [(0., 0.)]
    for q in w.data.get("places") or []:
        if at := (q.get("view") or {}).get("at"):
            x, z = (float(v) for v in w.frame.xz(*at))
            if w.grids[0].contains(x, z, 10):
                out.append((x, z))
    return out


def _in_sight(w, x: np.ndarray, z: np.ndarray, side: float = 128.) -> np.ndarray:
    """Which squares of land can be seen by someone who stands here, or who has walked or flown a few hundred metres."""
    g = w.grids[1]
    h, seen, t = w.ground[1], np.zeros(len(x), bool), np.linspace(.02, .96, 90)[:, None]
    for u, v, up in [(a, b, up) for a, b in _eyes(w) for up in (3., 45.)] + [(350 * math.cos(a), 350 * math.sin(a), 8.) for a in np.arange(8) * math.pi / 4]:
        eye = float(g.sample(h, np.array([0., u]), np.array([0., v])).max()) + up  # (out there no lower than here: whoever has walked off is on the rim, or flies)
        for dx in (-side / 3, 0, side / 3):
            for dz in (-side / 3, 0, side / 3):
                X, Z = x + dx, z + dz
                y = g.sample(h, X, Z) + 2
                seen |= (g.sample(h, u + (X - u) * t, v + (Z - v) * t) < eye + (y - eye) * t + 1).all(0)
    return seen


def _steps(w, first: np.ndarray, x: np.ndarray, z: np.ndarray, far: np.ndarray, area: np.ndarray, lean: np.ndarray) -> np.ndarray:
    """How fine each square of skin is meshed, metres: by how far off it is, finest where the photo looks, and all of them within what a page can hold."""
    away = np.abs((np.degrees(np.arctan2(x, -z)) - w.look + 180) % 360 - 180) if w.look is not None else None
    care, k = 1 if away is None else np.where(far < 40, .62, np.interp(away, [30, 60], [.62, 1.35])), .0021  # (whoever stands there turns round)
    least, widest, most = np.where(first, .375, .6), np.where(first, 3., 6.), MOST
    if w.data.get("column"):  # its walls are cut in blocks (blocks.py) that want small steps from a mile off, more than its slopes do and than what no one sees. (hew.ts cuts what is near)
        slope = np.interp(lean, [1.25, 1.9], [1, 0])
        seen = _in_sight(w, x, z)
        care = care * np.where(first, 1.5, (1 + .5 * slope) * np.where(seen, .62, 2.6))  # (a square of slope still has walls in it, and a survey as fine as this one knows their shape)
        far = np.where(first, far, np.sqrt(1000 * far))  # (the great walls across the valley are what people look at)
        least, widest, most = np.where(first, .375, 2.0), np.where(first, 3., 14.), STAIRS
    if w.data.get("pillars"):  # walls in every direction, for miles: far off a pillar is told by its outline
        widest = np.where(first, 3., 11.)
    for _ in range(40):
        v = np.clip(far * k * care, least, widest)
        if (area / v**2).sum() * 1.9 < most:
            break
        k *= 1.1
    for q in w.data.get("rounds") or []:  # a stack stands against the sky, and each ledge of it is a step in its outline
        near = np.hypot(x - q["x"], z - q["z"]) < q["reach"] + np.where(first, 24, 64) * 1.42
        v = np.where(near, np.minimum(v, np.maximum(far * .0012, .5)), v)
    return v


def _leave(w, face: dict, land: Grid) -> None:
    """Where the skin would be coarser than the survey is, the survey knows the mountain better, its ridges and its gullies: there it goes without, and
    the ground of its own that is drawn there (relief.settle) wears the rock. But of a wall that stands upright a map of heights knows nothing."""
    if w.data.get("column"):  # a layered land is a stair, sheer and flat by turns, and any map of heights makes a slope of it: the beds know better
        return
    side, steep = 128.0, w.data["cliff_steep"]
    sums, at = [], []
    for r, wide in ((0, 48.0), (WIDE, side)):
        g, m = grid(w, r), face[r]
        k = int(round(wide / g.cell))
        n = g.n // k
        gy, gx = np.gradient(_smooth(w, r, 1), g.cell)
        add = lambda a: a[:n * k, :n * k].reshape(n, k, n, k).sum((1, 3)) * g.cell**2
        area = add(np.where(m, np.sqrt(1 + gx * gx + gy * gy), 0))
        lean = area / np.maximum(add(m.astype(np.float32)), 1e-6)
        j, i = np.nonzero(area > 0)
        x, z = g.cx - g.half + (i + .5) * wide, g.cz - g.half + (j + .5) * wide
        sums.append(np.column_stack([np.full(len(i), r == 0), x, z, np.maximum(np.min([np.hypot(x - a, z - b) for a, b in _eyes(w)], 0) - wide * .7, 6), area[j, i], lean[j, i]]))
        at.append((j, i, k))
    q, (j, i, k) = np.concatenate(sums), at[1]
    gone = np.zeros(len(q), bool)
    reach = land.half * .93 - side / 2  # (at its own rim it settles into the ring under it)
    pillars_ = bool(w.data.get("pillars"))  # (their own heights are known to two metres, for a rule set them there: a skin that goes in greater steps than half a pillar's side makes a cone of each, and the ground looks out at its head)
    far = (q[:, 0] == 0) & ((q[:, 5] < 2.8) | pillars_) & (np.abs(q[:, 1] - land.cx) < reach) & (np.abs(q[:, 2] - land.cz) < reach)
    for _ in range(4):  # what is left out leaves more for the others
        on = ~gone
        v = np.zeros(len(q))
        v[on] = _steps(w, *(q[on, a] if a else q[on, 0] > 0 for a in range(6)))
        if not (more := on & far & (v > (2.2 if pillars_ else 1.6) * land.cell)).any():
            break
        worst = np.sort(v[more])[len(v[more]) // 2]
        gone |= more & (v >= worst)
    out = np.zeros(face[WIDE].shape, bool)
    for a, b in zip(j[gone[len(sums[0]):]], i[gone[len(sums[0]):]]):
        out[a * k:(a + 1) * k, b * k:(b + 1) * k] = True
    face[WIDE] = face[WIDE] & ~out
    steep[WIDE] = np.where(out, 0, steep[WIDE]).astype(np.float32)


def _no_hem(w, tiles: list) -> list:
    """The skin of a wall runs out over the level ground at its head and foot, painted as that ground is. But the ground wears brush, rubble and runnels of its own, which the skin has not, and round every
    red wall at Horseshoe Bend lay a pale hem. What is only ground is left to the ground, which comes up there again to where it lies."""
    g0, q = w.grids[0], grid(w, WIDE)
    under, true = w.data["under"], {0: w.ground[0], "near": ((w.data.get("lands") or {}).get("near") or {}).get("ground")}
    t = (np.arange(5) + .5) / 5
    a, b = (v.ravel() for v in np.meshgrid(t, t))
    share = np.stack([(1 - a) * (1 - b), a * (1 - b), a * b, (1 - a) * b])
    up = {k: np.zeros(under[k].shape, bool) for k in (0, "near") if under.get(k) is not None and true[k] is not None and under[k].shape == true[k].shape}
    if "near" not in up or 0 not in up:
        return tiles
    # (right at the brink the ground would look out through the wall, and stays down: there the skin stays too, or one saw through a torn edge into the hollow behind the rail of Mather Point)
    free = {k: ndimage.maximum_filter(np.hypot(*np.gradient(true[k], (g0 if k == 0 else q).cell)), 3) < 1.6 for k in up}
    free = {k: ndimage.minimum_filter(m, 2, origin=-1) for k, m in free.items()}  # and so do the next cells, from which the ground hangs
    out = []
    for at, N, C, A, Q in tiles:
        level = (A[:, 1] < .06) & (N[:, 1] > .72)
        off = level[Q].all(1)
        if off.any():
            x, z = ((at[Q[off], k] @ share).ravel() for k in (0, 2))
            near, clear = g0.contains(x, z, 2), np.zeros(len(x), bool)
            for k, g, m in ((0, g0, near), ("near", q, ~near)):
                i, j = (np.clip(np.floor(v).astype(int), 0, g.n - 1) for v in g.rc(x[m], z[m]))
                clear[m] = free[k][i, j]
            off[off] = clear.reshape(-1, len(t) ** 2).all(1)
        if not off.any():
            out.append((at, N, C, A, Q))
            continue
        x, z = ((at[Q[off], k] @ share).ravel() for k in (0, 2))
        near = g0.contains(x, z, 2)
        for k, g, m in ((0, g0, near), ("near", q, ~near)):
            i, j = (np.floor(v).astype(int) for v in g.rc(x[m], z[m]))
            for e, f in ((0, 0), (0, 1), (1, 0), (1, 1)):  # (all four that the ground there hangs from)
                up[k][np.clip(i + e, 0, g.n - 1), np.clip(j + f, 0, g.n - 1)] = True
        if off.all():
            continue
        use, inv = np.unique(Q[~off], return_inverse=True)
        out.append((at[use], N[use], C[use], A[use], inv.reshape(-1, 4)))
    for k, m in up.items():
        under[k] = np.where(m, np.maximum(under[k], true[k] - .05), under[k]).astype(np.float32)
    return out


def _drawn_back(w) -> None:
    """The ground kept behind the walls as they came out. It was drawn back by a measure of its own, and a high wall whose ledges and hollows had moved further than that had spears of pale ground standing
    before it, up to thirty metres tall (Zion). Wherever a cell and all about it are covered, the ground there goes under the lowest that the wall reaches in it; along the brink and the foot it stays,
    and so it does over a slope of earth that the skin only runs on over: there it lies a little under the ground, which came out from behind it as the bare side of a trench (Kilkee)."""
    tiles = [q for q in w.data["cliffs"] if len(q[4])]
    if not tiles:
        return
    lands = w.data.get("lands") or {}
    for key, g in ((0, w.grids[0]), ("near", lands["near"]["grid"] if "near" in lands else None), (1, w.grids[1])):
        if g is None or key not in w.data["under"]:
            continue
        low = np.full(g.n * g.n, np.inf, np.float32)
        for at, _, _, _, quads, *_ in tiles:
            at, quads = np.asarray(at), np.asarray(quads)
            if not g.contains(at[:, 0], at[:, 2], -2 * g.cell).any():
                continue
            # its corners, and points on each of its pieces as close as the cells are
            m = min(5, 1 + int(np.ceil(np.percentile(np.hypot(*(at[quads[:, 0]] - at[quads[:, 2]])[:, [0, 2]].T), 95) / g.cell)))
            t = (np.arange(m) + .5) / m
            for u in t:
                for v in t:
                    p = (at[quads[:, 0]] * (1 - u) + at[quads[:, 1]] * u) * (1 - v) + (at[quads[:, 3]] * (1 - u) + at[quads[:, 2]] * u) * v
                    c, r = (np.floor((p[:, k] - o + g.half) / g.cell).astype(int) for k, o in ((0, g.cx), (2, g.cz)))
                    on = (r >= 0) & (c >= 0) & (r < g.n) & (c < g.n)
                    np.minimum.at(low, r[on] * g.n + c[on], p[on, 1].astype(np.float32))
        low = low.reshape(g.n, g.n)
        over = ndimage.binary_closing(np.isfinite(low), iterations=1)
        steep = w.data.get("cliff_steep")
        sheer = None if steep is None else steep[0] if key == 0 else steep[WIDE] if key == "near" else under_sheet(w, steep[WIDE])
        by = True if sheer is None else ndimage.maximum_filter(sheer, 2 * max(1, round(2 / g.cell)) + 1) > .3
        # a gap in the skin over level ground was left for the ground to show in, and it lies there where it always did
        if sheer is not None and (lies := _lies(w, key)) is not None:
            lean = np.hypot(*np.gradient(lies, g.cell))
            level = (lean < 1) & (sheer < .15)
            shown = w.data["under"][key]
            gap = level & (~np.isfinite(low) | _open(g, tiles, lies, level & np.isfinite(low) & (by | (shown < lies - .3))))
            over &= ~gap
            away = ndimage.binary_dilation(~np.isfinite(low) & (sheer > .3), np.ones((3, 3)), iterations=2)  # (not where the wall itself went further in)
            gap = ndimage.binary_dilation(gap & ~away, np.ones((3, 3))) & (lean < 1.6) & (sheer < .15)
            w.data["under"][key] = np.where(gap, np.maximum(shown, lies), shown).astype(shown.dtype)
        inner = ndimage.binary_erosion(over, np.ones((3, 3)), iterations=2) & by
        if inner.any():
            a = w.data["under"][key]
            low = ndimage.minimum_filter(low, 3)
            w.data["under"][key] = np.where(inner & np.isfinite(low), np.minimum(a, low - .3), a).astype(a.dtype)


def _open(g: Grid, tiles: list, lies: np.ndarray, ask: np.ndarray, m: int = 4) -> np.ndarray:
    """Which of the cells that are asked about the skin leaves partly open to the sky, or goes through more than a metre under the ground."""
    r, c = np.nonzero(ask)
    if not len(r):
        return ask
    nr = np.full(ask.shape, -1, np.int32)
    nr[r, c] = np.arange(len(r))
    full = np.zeros((len(r), m, m), bool)
    about = ndimage.binary_dilation(ask, np.ones((3, 3)))
    cell = lambda p: tuple(np.clip(((p[..., k] - o + g.half) / g.cell).astype(int), 0, g.n - 1) for k, o in ((2, g.cz), (0, g.cx)))
    for at, _, _, _, quads, *_ in tiles:
        at, quads = np.asarray(at), np.asarray(quads)
        q = at[quads[about[cell(at)][quads].any(1)]]
        if not len(q):
            continue
        k = min(16, 2 + int(1.5 * m * np.percentile(np.hypot(*(q[:, 0] - q[:, 2])[:, [0, 2]].T), 95) / g.cell))
        for u in np.linspace(0, 1, k):
            for v in np.linspace(0, 1, k):
                p = (q[:, 0] * (1 - u) + q[:, 1] * u) * (1 - v) + (q[:, 3] * (1 - u) + q[:, 2] * u) * v
                p = p[p[:, 1] > lies[cell(p)] - 1]
                i, (a, b) = nr[cell(p)], (((p[:, e] - o + g.half) / g.cell % 1 * m).astype(int) % m for e, o in ((2, g.cz), (0, g.cx)))
                full[i[i >= 0], a[i >= 0], b[i >= 0]] = True
    out = np.zeros(ask.shape, bool)
    out[r, c] = ~full.all((1, 2))
    return out


def _lies(w, key) -> np.ndarray | None:
    """Where the ground of a ring lay before it was drawn back behind the walls."""
    a = w.ground[key] if key in (0, 1) else ((w.data.get("lands") or {}).get(key) or {}).get("ground")
    return a if a is not None and a.shape == w.data["under"][key].shape else None


def _shelved(w) -> None:
    """The skin goes half a metre under wherever it runs out on level ground, for the ground to show there. But behind a brink the ground was drawn back too, and neither lay where the land does:
    the turf broke off in a curtain along every clifftop and the skin beneath it stood out as thin slabs (Kilkee). Where the ground is gone, the skin lies as high as the ground did."""
    ramp = lambda v, a, b: np.clip((v - a) / (b - a), 0, 1)
    g0, q = w.grids[0], grid(w, WIDE)
    rings = [(0, g0, lambda x, z: g0.contains(x, z, 2))]
    if "near" in w.data["under"] and _lies(w, "near") is not None and w.data["under"]["near"].shape == (q.n, q.n):
        rings.append(("near", q, lambda x, z: ~g0.contains(x, z, 2) & q.contains(x, z, 2)))
    out = []
    for at, N, *rest in w.data["cliffs"]:
        x, y, z = np.asarray(at).T
        up = np.zeros(len(x))
        for key, g, within in rings:
            m = within(x, z) & (N[:, 1] > .6)
            if not m.any() or (lies := _lies(w, key)) is None:
                continue
            true, shown = g.sample(lies, x[m], z[m]), g.sample(w.data["under"][key], x[m], z[m])
            steep = g.sample(w.data["cliff_steep"][0 if key == 0 else WIDE], x[m], z[m])
            lean = g.sample(np.hypot(*np.gradient(lies, g.cell)), x[m], z[m])
            short = true - .03 - y[m]
            up[m] = np.maximum(short, 0) * ramp(short, 3.5, 2.5) * ramp(lean, 1.3, .9) * ramp(N[m, 1], .6, .8) * ramp(steep, .6, .3) * ramp(true - shown, .05, .25)
        if up.any():
            at = np.asarray(at).copy()
            at[:, 1] += up
        out.append((at, N, *rest))
    w.data["cliffs"] = out


def _hemmed(w) -> None:
    """Where the finest square ends the ground was drawn back behind the skin by one measure on this side and by another on that. The sky stood in the slit: a blue hole in the hillside. Both go as low as the lower."""
    g, low = w.grids[0], w.data["under"].get("near")
    if low is None or 0 not in w.data["under"]:
        return
    q, near = w.data["lands"]["near"]["grid"], w.data["under"][0]
    if abs(g.cx - q.cx) + g.half + 2 * q.cell > q.half or abs(g.cz - q.cz) + g.half + 2 * q.cell > q.half:
        return
    out = lambda a, x, z: np.maximum(np.abs(x - a.cx), np.abs(z - a.cz)) - a.half
    x, z = np.broadcast_arrays(*q.centres())
    rim = np.abs(out(g, x, z)) < 1.6 * q.cell
    a, b = (np.clip(v[rim], c - g.half + g.cell, c + g.half - g.cell) for v, c in ((x, g.cx), (z, g.cz)))
    deep = np.minimum(low[rim], g.sample(ndimage.minimum_filter(near, int(q.cell / g.cell) * 2 + 1), a, b))
    low = low.copy()
    low[rim] = deep
    x, z = np.broadcast_arrays(*g.centres())
    rim = out(g, x, z) > -1.6 * g.cell
    near = near.copy()
    near[rim] = np.minimum(near[rim], q.sample(low, x[rim], z[rim]))
    w.data["under"]["near"], w.data["under"][0] = low, near


COARSE = 4.0  # metres of a skin's step from which its corners lie further in than the ground was drawn back


def _behind(g: Grid, shown: np.ndarray, steep: np.ndarray, jobs: list, v) -> np.ndarray:
    """The ground drawn back further behind a skin that goes in great steps: that cuts the corners off a pillar, and the ground stood out at its head as smooth green slips."""
    out = shown.copy()
    for (r, x0, z0, side, *_), step in zip(jobs, v):
        if r != WIDE or step <= COARSE:
            continue
        i, j, k = (int(round(a / g.cell)) for a in (x0 - g.cx + g.half, z0 - g.cz + g.half, side))
        m = int(np.ceil(.6 * step / g.cell))
        a, b = max(i - m, 0), max(j - m, 0)
        low = ndimage.minimum_filter(shown[b:j + k + m, a:i + k + m], 2 * m + 1)[j - b:j - b + k, i - a:i - a + k]
        here = np.s_[j:j + k, i:i + k]
        out[here] = np.where(ndimage.binary_dilation(steep[b:j + k + m, a:i + k + m], iterations=m)[j - b:j - b + k, i - a:i - a + k], np.minimum(out[here], low - .5), out[here])
    return out


def skin(w, log=None) -> None:
    """Mesh every face near enough to matter: `w.data["cliffs"]`, and the ground drawn back behind them, `w.data["under"]`."""
    w.data["cliffs"], w.data["under"], w._brink, w._green = [], {}, None, None
    w.data.pop("blocks", None)
    face = w.data["cliff"]
    if not any(face[r].any() for r in SHEETS):
        return
    b = _bedded(w)
    seed = int(abs(w.frame.lat * 1e4) * 7 + abs(w.frame.lon * 1e4) * 13) % 100003
    rock = w.data["rock"] = Rock(seed, b)
    known = w.fact("rock")
    rock.stone, rock.washed = w.data.get("stone"), _washed(w) and b < .5
    if (own := rock.stone["mean"] if rock.stone is not None else w.data.get("tint")) is not None:
        rock.red = _iron(own)
    rock.fluted = w.data.get("fins") is not None and not w.data.get("column")
    rock.whole = b < .5 and (bool(w.data.get("domes")) or rock.washed)
    if w.data.get("column"):
        rock.dip = w.data["column"]["dip"]
    if known and not rock.washed:
        rock.courses = max(b, COURSES.get(known.value, 0))
    if stands := w.fact("beds"):
        rock.stand(*stands.value)
        rock.bedded = b = max(b, .75)
    near, wide = w.grids[0], grid(w, WIDE)
    flat = lambda r: _smooth(w, r, _own(w, r))  # the slope that the skin is grown on
    upright.measure(w, lambda x, z: np.where(near.contains(x, z, 2), near.sample(flat(0), x, z), wide.sample(flat(WIDE), x, z)), log)
    a = w.ground[0]
    below = a < ndimage.maximum_filter(a, 3) - 1.2  # the brink itself stays, or there would be a slot behind the skin
    w.data["under"][0] = np.where((w.data["cliff_steep"][0] > .55) & below, ndimage.grey_erosion(a, (3, 3)) - .3, a - .12 * w.data["cliff_steep"][0]).astype(np.float32)
    here = _stood(w, *w.grids[0].centres(), STOOD + 1)
    w.data["under"][0][here] = a[here]
    # further off, where the skin goes in steps of metres, a low ledge would be a scrap of rock with square corners: the ground wears rock there anyway
    g, h = grid(w, WIDE), ground(w, WIDE)
    k = int(24 / g.cell) | 1
    rise = ndimage.maximum_filter(h, k) - ndimage.minimum_filter(h, k)
    high = ndimage.gaussian_filter(ndimage.maximum_filter(np.clip((rise - 8) / 4, 0, 1).astype(np.float32), int(8 / g.cell) | 1), 2 / g.cell)
    # where the sheet ends its ground meets the next ring's, and must not have been drawn back behind a skin that ends there too: the sky stood in a slit down El Capitan
    t = np.minimum(np.arange(g.n), np.arange(g.n)[::-1])
    high = high * np.clip((np.minimum.outer(t, t) * g.cell - 20) / 16, 0, 1)
    w.data["cliff_steep"][WIDE] = (w.data["cliff_steep"][WIDE] * high).astype(np.float32)
    face[WIDE] = face[WIDE] & (high > .3)
    _no_scraps(w, face, g, h)
    if (land := (w.data.get("lands") or {}).get("near")) and rock.stone is None:  # (what was photographed is known better than any survey from the air)
        _leave(w, face, land["grid"])
    # the middle ring's own cells are far wider than a face: keep it clear behind
    a, q = w.ground[1], w.data["sheet"]
    near = ndimage.binary_dilation(under_sheet(w, w.data["cliff_steep"][WIDE]) > .4, iterations=1)
    low = under_sheet(w, ndimage.minimum_filter(q["ground"], 5), "min")
    inside = ndimage.binary_erosion(under_sheet(w, np.ones_like(face[WIDE])))
    w.data["under"][1] = np.where(near & inside, np.minimum(a, low) - .5, a).astype(np.float32)
    # where that leaves the ground short of what it was, the skin runs on over it
    q, g1 = w.data["sheet"], w.grids[1]
    x, z = q["grid"].centres()
    shown = g1.sample(w.data["under"][1], x, z)
    if land := (w.data.get("lands") or {}).get("near"):
        behind = ndimage.binary_dilation(w.data["cliff_steep"][WIDE] > .4, iterations=2)
        shown = w.data["under"]["near"] = np.where(behind, np.minimum(land["ground"], ndimage.minimum_filter(land["ground"], 5) - .5), land["ground"]).astype(np.float32)
    uncovered = lambda: ndimage.binary_dilation(q["ground"] - shown > .12, iterations=2) & ndimage.binary_dilation(face[WIDE], iterations=12)
    bare = uncovered()
    looks = {}
    fine = relief._near(w, w.data["sheet"]) if w.data.get("column") else None
    for r in SHEETS:
        g, q = grid(w, r), 0 if r == 0 else 1
        c, cls = w.data["colours"][q], w.data["classes"][q]
        if c.shape[0] != w.grids[q].n:
            c, cls = c[::2, ::2], cls[::2, ::2]
        gr = np.isin(cls, (surface.GRASS, surface.SCRUB, surface.FOREST)) & (c[..., 1] > c[..., 0] * .98)
        native = float(np.median(w.data["sheet"]["native"] if r == WIDE else w.data["native"][0]))
        eaten = w.data.get("upright") or w.data.get("ocean") and native >= 2.5
        looks[r] = dict(bare=None, dome=(w.data.get("domes") or [None] * 2)[q], reach=ndimage.maximum_filter(w.data["cliff_steep"][r], int(6 / g.cell) * 2 + 1) if eaten else None, steep=w.data["cliff_steep"][r], land=c, land_grid=w.grids[q], lies=w.ground[q], grid=g, native=native, top=_most(ground(w, r), max(3, int(26 / g.cell) | 1)), sea=-w.origin_elevation if w.data.get("ocean") else None, green=np.median(c[gr], 0) if gr.mean() > .01 else None, turf=_turf(c, gr, w.grids[q].cell), lush=_lush(w, q),
                        spray=_spray(w), loose=float(np.interp(native, [.5, 1, 2.5, 6], [.35, .45, 1, 1.6])))  # what a fine survey does not show is not there
    jobs, eyes = [], _eyes(w)
    g0 = w.grids[0]
    for r, side in ((0, 48.0), (WIDE, 128.0)):
        g, m = grid(w, r), face[r]
        k = int(round(side / g.cell))
        n = g.n // k
        gy, gx = np.gradient(_smooth(w, r, 1), g.cell)
        on = m | bare if r == WIDE else m
        area, flat = (q[:n * k, :n * k].reshape(n, k, n, k).sum((1, 3)) * g.cell**2 for q in (np.where(on, np.sqrt(1 + gx * gx + gy * gy), 0), on.astype(np.float32)))
        near = looks[r]["reach"]
        into = area > 0 if near is None else (near[:n * k, :n * k] > .3).reshape(n, k, n, k).any((1, 3)) | (area > 0)  # what stands over its foot comes in from next door
        for j, i in np.argwhere(into):
            x0, z0 = g.cx - g.half + i * side, g.cz - g.half + j * side
            cx, cz = x0 + side / 2, z0 + side / 2
            if r == WIDE and abs(cx - g0.cx) + side / 2 < g0.half and abs(cz - g0.cz) + side / 2 < g0.half:
                continue
            jobs.append((r, x0, z0, side, max(min(math.hypot(cx - a, cz - b_) for a, b_ in eyes) - side * .7, 6), max(area[j, i], 1.0), area[j, i] / max(flat[j, i], 1.0)))
    if not jobs:
        return
    v = _steps(w, np.array([q[0] == 0 for q in jobs]), *np.array([(q[1] + q[3] / 2, q[2] + q[3] / 2, q[4], q[5], q[6]) for q in jobs]).T)
    if land and any(job[0] == WIDE and step > COARSE for job, step in zip(jobs, v)):
        q = w.data["sheet"]
        shown = w.data["under"]["near"] = _behind(q["grid"], shown, ndimage.binary_dilation(w.data["cliff_steep"][WIDE] > .4, iterations=2), jobs, v)
        bare = uncovered()
    tint = _tint(w, 0 if face[0].any() else 1, b)
    if w.data.get("pillars"):  # quartz sand held by a little iron: rose and buff in every photograph of it, where a picture from above has the green and blue of the gorges on it
        tint = tint * np.array([1.10, .99, .80]) ** np.interp(tint[0] / max(tint[2], 1e-3), [1.1, 1.5], [1, 0])
    w.data["tint"] = tint
    looks[WIDE]["bare"] = bare.astype(np.float32)
    q = grid(w, WIDE)
    looks[WIDE]["fine"] = None if fine is None else (fine, Grid(q.half, len(fine), q.cx, q.cz))  # (a picture from the air has more points than the ground)
    if face[0].any():  # what looks out between the skin and the ground is the same rock
        c = w.data["colours"][0]
        k = c.shape[0] // face[0].shape[0]
        m = np.kron(ndimage.binary_dilation(face[0], iterations=2), np.ones((k, k), bool)) & (w.data["classes"][0] == surface.ROCK)
        if m.any():
            own = np.clip(c[m].mean(1, keepdims=True) / max(float(np.median(c[m])), 1e-3), .75, 1.25)
            c = c.copy()
            c[m] = tint * own * .85
            w.data["colours"][0] = c
        _turfed(w)

    def one(q):
        (r, x0, z0, side, *_), v = q
        got = _tile(w, r, rock, tint, x0, z0, side, side / round(side / v), looks[r])
        if got is not None and r == WIDE:  # the near ring has its own
            at, N, C, A, Q = got
            Q = Q[~g0.contains(at[Q, 0], at[Q, 2], 2).all(1)]
            if not len(Q):
                return None
            use, inv = np.unique(Q, return_inverse=True)
            got = at[use], N[use], C[use], A[use], inv.reshape(-1, 4)
        elif got is not None and (lens := _stood(w, got[0][:, 0], got[0][:, 2], STOOD)).any():
            at, N, C, A, Q = got
            Q = Q[~lens[Q].any(1)]
            if not len(Q):
                return None
            use, inv = np.unique(Q, return_inverse=True)
            got = at[use], N[use], C[use], A[use], inv.reshape(-1, 4)
        return got
    with ThreadPoolExecutor(4) as ex:
        tiles = [q for q in ex.map(one, zip(jobs, v)) if q is not None]
    tiles += livingrock.tiles(w, rock, tint, _room(w))
    if rock.stone is None and not rock.whole and not rock.fluted:  # (what was photographed breaks as it does there)
        was, tiles = tiles, blocks.set_out(tiles, rock.lie, None if rock.lie or rock.courses < .1 else rock.dip, livingrock.narrowed(w, _room(w)))
        if pile := w.data.get("column"):
            tiles = facets.cut(tiles, *(lambda x, y, z, of=of: of(pile, x, y, z) for of in (column.stands, column.over_foot)))
        else:  # (that wall's joints are its corners)
            tiles = facets.gutted(tiles, lambda x, z: _stands(w, x, z), livingrock.narrowed(w, _room(w)))
        _give_way(w, was, tiles)
        w.data["blocks"] = True
    elif rock.whole or rock.fluted:  # (nor is it to be cut in blocks near by)
        w.data["blocks"] = True
    tiles += livingrock.tiles(w, rock, tint, _room(w), worn=True)
    tiles += windowrock.tiles(w, rock, tint, looks[0])
    if w.data.get("bigwalls"):
        tiles = [(bigwall.tuck(w, at).astype(at.dtype), *rest) for at, *rest in tiles]
    if w.data.get("upright") and not w.data.get("column") and b >= .5:
        _follow(w, tiles)
    w.data["cliffs"] = [q for q in (_tucked(w, q) for q in tiles) if q is not None]
    w.data["cliffs"] = [(falls.lipped(w, q[0]).astype(q[0].dtype), *q[1:]) for q in w.data["cliffs"]]
    if w.data.get("column"):
        w.data["cliffs"] = _no_hem(w, w.data["cliffs"])
    _drawn_back(w)
    _hemmed(w)
    _shelved(w)
    _cache.clear()
    n = sum(len(q[4]) for q in w.data["cliffs"])
    w.note("rock faces", "invented", "", f"{n:,} pieces of ledge and crack grown out of the surveyed slope, a few metres at most; which way the rock is bedded is a guess from the ground above it")
    if log:
        log(f"cliffs: {n:,} quads in {len(w.data['cliffs'])} tiles, {'bedded' if b > .5 else 'massive'} ({b:.2f}), rock {np.round(tint, 3)}")


def _aged(n: list, c: np.ndarray, x, y, z, under: np.ndarray, tall: np.ndarray, sand: float = 0) -> np.ndarray:
    """What time does to a great wall of one stone, `tall` metres high and with its brink `under` metres above each point. The colour that rain brought down over it has not
    reached everywhere: under the brink, and where slabs came down lately, the stone shows its own grey, and the whole of it is deeper here and
    paler there. (What water leaves on it is told in weathered.py. `sand`: how far it is sandstone, which is red all through, and where it breaks only paler.)"""
    k = np.clip((tall - 24) / 30, 0, 1)
    if not k.any():
        return c
    w = np.array([.3, .6, .1])
    lum = c @ w
    # one patch ends at a joint or a bed: its edges are steps, not a fog
    brink = np.clip((19 + 16 * n[0](x / 52, x * 0, z / 52) + 4 * n[2](x / 7, y / 30, z / 7) - under) / 3.5, 0, 1) * np.clip(tall / 70, .3, 1)
    fresh = np.clip((n[0](x / 29, y / 44, z / 29) + .35 * n[1](x / 7, y / 11, z / 7) - .50) / .13, 0, 1)
    own = lum[:, None] * np.array([1.36, 1.0, .70]) / np.dot([1.36, 1.0, .70], w) * 1.1
    own = own * (1 - sand) + c * (1.10, 1.16, 1.16) * sand
    grey = (np.maximum(.88 * brink, .48 * fresh) * k)[:, None]
    c = c * (1 - grey) + own * grey
    return c * np.exp(k * (.46 * n[1](x / 41, y / 60, z / 41) + .26 * n[2](x / 14, y / 20, z / 14) - .05))[:, None]


def _dusted(look: dict, pile: dict, x, y, z, c: np.ndarray) -> np.ndarray:
    """A low ledge in a hillside wears the hillside's dust. The pile knows each bed's usual colour for miles round: how the slopes right here differ from theirs in hue, a ledge
    differs too, and a great wall, that nothing lies on, hardly."""
    w = np.array([.3, .6, .1])
    if look.get("dust") is None:  # (told by open ground alone: the ledges are known only as the pile has them)
        g = look["land_grid"]
        gy, gx = np.gradient(look["lies"], g.cell)
        open_ = np.interp(np.hypot(gx, gy), [.6, .8], [1, .01]).astype(np.float32)
        d = ndimage.gaussian_filter(open_, 24 / g.cell)
        look["dust"] = np.stack([ndimage.gaussian_filter(look["land"][..., b] * open_, 24 / g.cell) / d for b in range(3)], -1)
    here = np.stack([look["land_grid"].sample(look["dust"][..., b], x, z) for b in range(3)], 1)
    hue = lambda q: q / np.maximum(q @ w, 1e-3)[:, None]
    much = pile.get("gay", 1) * np.interp(column.stands(pile, x, y, z), [10, 60], [.9, .2])[:, None]
    # (red washes over grey, and never the other way about)
    redder = np.log(np.maximum(here[:, 0], 1e-3) / np.maximum(here[:, 1], 1e-3)) - np.log(np.maximum(c[:, 0], 1e-3) / np.maximum(c[:, 1], 1e-3))
    much *= np.interp(redder, [0, .08], [.15, 1])[:, None]
    out = hue(np.exp(np.log(np.maximum(hue(c), 1e-3)) * (1 - much) + np.log(np.maximum(hue(here), 1e-3)) * much))
    return out * (c @ w)[:, None]


def _no_scraps(w, face: dict, g, h: np.ndarray, least: float = 1500.) -> None:
    """A hillside's one steep patch, no bigger than a house, is a scar in its soil. Skinned as a wall it would lie there as a scrap of striped rock with an edge all round:
    the ground is left to wear what rock shows. What stands out of its slope, or belongs to a wall nearby, stays."""
    who, n = ndimage.label(ndimage.binary_dilation(face[WIDE], iterations=max(1, int(6 / g.cell))))
    if not n:
        return
    every = np.arange(1, n + 1)
    big = ndimage.sum_labels(face[WIDE], who, every) * g.cell**2 > least
    proud = ndimage.maximum(np.abs(h - ndimage.gaussian_filter(h, 25 / g.cell)), who, every) > 6
    keep = np.r_[False, big | proud][who]
    face[WIDE] = face[WIDE] & keep
    soft = ndimage.gaussian_filter(ndimage.maximum_filter(keep.astype(np.float32), int(8 / g.cell) | 1), 2 / g.cell)
    w.data["cliff_steep"][WIDE] = (w.data["cliff_steep"][WIDE] * soft).astype(np.float32)


def _give_way(w, was: list, tiles: list) -> None:
    """Where a block of the wall was set further in, the ground behind it goes in too, or it would look out between the blocks as a flat patch."""
    if not tiles:
        return
    old, new = (np.vstack([np.vstack([q[0], q[0][q[4]].mean(1)]) for q in t]).astype(float) for t in (was, tiles))
    moved = np.linalg.norm(new - old, axis=1) > .05
    old, new = old[moved], new[moved]
    near = w.data["under"].get("near")
    for key, g in ((0, w.grids[0]), (1, w.grids[1]), *((("near", w.data["lands"]["near"]["grid"]),) if near is not None else ())):
        low = w.data["under"][key]
        brink = ndimage.maximum_filter(low, 3)
        on = g.contains(new[:, 0], new[:, 2], 2 * g.cell)
        p, q = old[on], new[on]
        # (what lay in the ground before may lie there still; and the brink stays, or there would be a slot behind it)
        m = (g.sample(low, p[:, 0], p[:, 2]) < p[:, 1] + .1) & (g.sample(low, q[:, 0], q[:, 2]) > q[:, 1] - .25) & (g.sample(brink, q[:, 0], q[:, 2]) > q[:, 1] + 1.2)
        q = q[m]
        if not len(q):
            continue
        out = low.copy()
        i, j = (np.floor((a - c + g.half) / g.cell - .5).astype(int) for a, c in ((q[:, 0], g.cx), (q[:, 2], g.cz)))
        for a in (0, 1):
            for b in (0, 1):
                np.minimum.at(out, (j + b, i + a), q[:, 1] - .4)
        w.data["under"][key] = out.astype(low.dtype)


def _follow(w, tiles) -> None:
    """A wall that truly stands further out than the survey has it has clifftop behind its brink, not the survey's slope: there the ground comes up to
    the top of the skin, with the earth and the colour of what lies beside it, all but the last step to the brink. Plants and paths come after."""
    g, a = w.grids[0], w.ground[0]
    P, N = (np.vstack([q[k] for q in tiles]) for k in (0, 1))
    m = g.contains(P[:, 0], P[:, 2], 1)
    P, N = P[m], N[m]
    j, i = (np.clip(np.floor((P[:, k] - c + g.half) / g.cell).astype(int), 0, g.n - 1) for k, c in ((2, g.cz), (0, g.cx)))
    at, o = j * g.n + i, np.argsort(P[:, 1], kind="stable")
    top, flat = np.full(g.n * g.n, -np.inf), np.zeros(g.n * g.n)
    top[at[o]], flat[at[o]] = P[o, 1], N[o, 1]  # the highest there has the last word
    top, flat = top.reshape(a.shape), flat.reshape(a.shape)
    k = int(44 / g.cell) | 1
    lo, hi = ndimage.minimum_filter(a, k), ndimage.maximum_filter(a, k)
    on = (flat > .7) & (top - a > .15) & (top - a < 6) & (hi - lo > 14) & (top - lo > .62 * (hi - lo)) & (top < hi + .5)
    on = ndimage.binary_opening(closed(on, 2) & np.isfinite(top), iterations=1)
    level = (w.data["cliff_steep"][0] < .05) & (a - lo > .62 * (hi - lo))
    lab, n = ndimage.label(on | level)  # only what the clifftop goes on into, not a ledge in the wall
    on &= np.isin(lab, np.unique(lab[level & ndimage.binary_dilation(on, iterations=2)]))
    inner = ndimage.binary_erosion(on | level, iterations=1) & on
    if inner.sum() * g.cell**2 < 20:
        return
    # it goes over into the old ground without a step
    lift = np.where(inner, top + .08 - a, 0)
    soft = ndimage.gaussian_filter(lift, 1.2 / g.cell) / np.maximum(ndimage.gaussian_filter((inner | level).astype(np.float32), 1.2 / g.cell), .2)
    lift = np.where(inner, np.maximum(soft, lift), np.where(level, np.minimum(soft, 1.5), 0)).astype(np.float32)
    w.ground[0] = w.ground[0] + lift
    w.data["under"][0] = np.where(inner, w.ground[0], w.data["under"][0] + lift).astype(np.float32)
    w.data["cliff"][0] = w.data["cliff"][0] & ~inner
    w.data["cliff_steep"][0] = np.where(inner, 0, w.data["cliff_steep"][0]).astype(np.float32)
    cls, c = w.data["classes"][0].copy(), w.data["colours"][0].copy()
    m = np.kron(inner, np.ones((len(cls) // g.n,) * 2, bool))
    from_ = np.kron(level & ~ndimage.binary_dilation(on, iterations=2), np.ones((len(cls) // g.n,) * 2, bool)) & (cls != surface.ROCK)
    if from_.any():
        r, q = ndimage.distance_transform_edt(~from_, return_distances=False, return_indices=True)
        cls[m], c[m] = cls[r[m], q[m]], c[r[m], q[m]]
        w.data["classes"][0], w.data["colours"][0] = cls, c
    w.note("clifftops", "inferred", "", f"{inner.sum() * g.cell**2:.0f} m2 behind the brink of a wall that photographs place further out than the air survey does; the ground there is taken to go on level")


def _tucked(w, tile):
    """A tile of the skin without what of it only lies on level ground. A wall that was moved to its true place takes the skin behind its brink
    along, many metres back over the clifftop: a sheet of rock a hand above the turf. There it goes under, and the ground is seen."""
    at, N, C, A, Q = tile
    g, x, y, z = w.grids[0], *at.T
    f = ndimage.gaussian_filter(w.ground[0], .8)
    lies = w.data["under"][0]
    over = y - g.sample(lies, x, z)
    ramp = lambda v, a, b: np.clip((v - a) / (b - a), 0, 1)
    t = ramp(N[:, 1], .55, .75) * ramp(over, 1.3, .8) * ramp(g.sample(w.data["cliff_steep"][0], x, z), .2, .05) * ramp(g.sample(np.hypot(*np.gradient(f, g.cell)), x, z), 1.0, .8) * g.contains(x, z, 2)
    if t.max() <= 0:
        return tile
    at = at.copy()
    at[:, 1] -= t * np.maximum(over + .35, 0)
    Q = Q[~(t[Q] > .9).all(1)]
    if not len(Q):
        return None
    use, inv = np.unique(Q, return_inverse=True)
    return at[use], N[use], C[use], A[use], inv.reshape(-1, 4)


def _order(n: int, Q: np.ndarray) -> np.ndarray:
    """Points in the order quads ask for them, so that neighbours are near each other in the file."""
    first = np.full(n, n * 4 + 1)
    np.minimum.at(first, Q.ravel(), np.arange(Q.size))
    return np.argsort(first)


def under_brink(w, x, y, z) -> np.ndarray:
    """How far below the edge of the land above it each point of a face lies."""
    if getattr(w, "_brink", None) is None:
        w._brink = {r: _most(ground(w, r), max(3, int(26 / grid(w, r).cell) | 1)) for r in SHEETS}
    near = w.grids[0].contains(x, z, 2)
    top = np.where(near, w.grids[0].sample(w._brink[0], x, z), grid(w, WIDE).sample(w._brink[WIDE], x, z))
    return np.maximum(top - y, 0)


def _turfed(w) -> None:
    """In wet country turf grows up to the very edge of a wall. The survey's steps left a gray hem there some metres wide, all round a wall as a line drawn about it."""
    if stones.grown(w) < .08:
        return
    g, c, cls = w.grids[0], w.data["colours"][0], w.data["classes"][0]
    k = c.shape[0] // g.n
    fine = lambda a: np.kron(a, np.ones((k, k), bool))
    lies = fine((w.data["cliff_steep"][0] < .3) & (np.hypot(*np.gradient(w.ground[0], g.cell)) < 1.4) & ~w.data["cliff"][0])
    turf = (cls == surface.GRASS) & (c[..., 1] > c[..., 0] * 1.05)
    hem = (cls == surface.ROCK) & lies & fine(ndimage.maximum_filter(w.data["cliff_steep"][0], int(5 / g.cell) * 2 + 1) > .3) & (ndimage.distance_transform_edt(~turf) * g.cell / k < 5)
    if not hem.any():
        return
    r, q = ndimage.distance_transform_edt(~turf, return_distances=False, return_indices=True)
    c, cls = c.copy(), cls.copy()
    c[hem], cls[hem] = c[r[hem], q[hem]], surface.GRASS
    for i in range(3):
        c[..., i][hem] = ndimage.gaussian_filter(c[..., i], 1.5 * k / g.cell)[hem]
    w.data["colours"][0], w.data["classes"][0] = c, cls


def _from_the_hill(w):
    """Where a green wall ends, the hill's own turf comes down over it from the brink, up from the foot and in from the sides, in tongues 5 to 30 m long. Moss of one colour up to its outline, beside turf of
    another, looked cut out and laid on the valley (Skogafoss, Kirkjufell). Gives, for points of the skin, how far they wear the hill's colour, and that colour; None where walls are bare or no turf is by."""
    if (much := stones.grown(w)) < .08:
        return None
    pts, cols = [], []
    for r in (1, 0):
        g, c, cls, h = w.grids[r], w.data["colours"][r], w.data["classes"][r], w.ground[r]
        k = c.shape[0] // g.n
        c, cls = c[::k, ::k], cls[::k, ::k]
        steep = w.data["cliff_steep"][0] if r == 0 else under_sheet(w, w.data["cliff_steep"][WIDE])
        turf = np.isin(cls, (surface.GRASS, surface.SCRUB)) & (c[..., 1] > c[..., 0] * 1.05) & (steep < .2) & (np.hypot(*np.gradient(h, g.cell)) < 1.6)
        full = ndimage.gaussian_filter(turf.astype(np.float32), 3 / g.cell)
        by = turf & (ndimage.maximum_filter(steep, 2 * int(np.ceil(6 / g.cell)) + 1) > .3)
        x, z = (np.broadcast_to(v, h.shape) for v in g.centres())
        if r == 1:
            by &= ~w.grids[0].contains(x, z, 2)
        pts.append(np.column_stack([x[by], h[by], z[by]]))
        cols.append(np.column_stack([(ndimage.gaussian_filter(c[..., k] * turf, 3 / g.cell) / np.maximum(full, 1e-3))[by] for k in range(3)]))
    pts, cols = np.vstack(pts), np.vstack(cols)
    if len(pts) < 50:
        return None
    tree, n = cKDTree(pts), w.data["rock"].n

    def seen(at):
        d, i = tree.query(at, k=4, distance_upper_bound=34, workers=-1)
        x, y, z = at.T
        near = 1 / np.where(np.isfinite(d), d + .5, np.inf)
        colour = (cols[np.minimum(i, len(cols) - 1)] * near[..., None]).sum(1) / np.maximum(near.sum(1), 1e-6)[:, None]
        reach = np.interp(much, [.08, .5], [.3, 1]) * (5 + 28 * np.clip(.4 + .95 * n[0](x / 13, y / 41, z / 13) + .5 * n[1](x / 3.7, y / 13, z / 3.7), 0, 1))
        return np.clip((reach + 2 - np.where(np.isfinite(d[:, 0]), d[:, 0], 99)) / (.4 * reach), 0, 1), colour
    return seen


def paint(w, out) -> str | None:
    """The colours of every point, with what the photos know of this rock in them."""
    from . import dress
    from .bundle import srgb8
    if not w.data.get("cliffs"):
        return None
    told, rock, col = dress.rocks(w.data.get("seen_rock", {}), w.data.get("seen", {}), w.data.get("witness")), w.data["rock"], []
    mat = _wears(w)
    hill = None if mat else _from_the_hill(w)
    for at, N, C, A, Q in w.data["cliffs"]:
        o = _order(len(at), Q)
        if told is not None:
            stone = 0 if rock.stone is not None and rock.stone["true"] else (np.clip((.9 - N[:, 1]) / .3, 0, 1) * np.clip((1.12 - C[:, 1] / np.maximum(C[:, 0], 1e-3)) / .1, 0, 1))[:, None]  # not what grows on it
            down = under_brink(w, *at.T)
            much = told(at[:, 1] + rock.sway(*at.T), down) if rock.stone is None else told.base
            C = np.clip(C * (1 + stone * (much - 1)), .008, .85)
            if told.earth is not None:  # and the shoulder over it is the earth they saw there, uneven as it was
                on = (np.clip((N[:, 1] - .42) / .16, 0, 1) * np.clip(1.6 - down / 9, 0, 1) * np.clip((1.16 - C[:, 1] / np.maximum(C[:, 0], 1e-3)) / .1, 0, 1))[:, None]
                own = C @ dress.LUMA
                C = C * (1 - on) + told.earth * (own / max(float(np.median(own)), 1e-3)).clip(.6, 1.5)[:, None] * on
        if mat:
            m = matted(w, at, N)[:, None]
            C = C * (1 - m) + SCRUB * m
        if hill:
            m, own = hill(np.asarray(at))
            C = C * (1 - m[:, None]) + own * m[:, None]
        col.append(np.column_stack([srgb8(C[o]), np.rint(A[o, 0] * 255).astype(np.uint8)]))
    w.data["matted"] = mat
    return out.bin("c_col", np.vstack(col).T)


def shown(tiles) -> list | None:
    """The usual colour of the bare faces as they are drawn, linear: stone that has weathered in one country looks alike, whether it still hangs or has long lain below."""
    N, C = np.vstack([q[1] for q in tiles]), np.vstack([q[2] for q in tiles])
    bare = (N[:, 1] < .6) & (C[:, 1] < C[:, 0] * 1.03 + .004)  # not what grows on it
    return [round(float(v), 3) for v in np.median(C[bare], axis=0)] if bare.sum() > 400 else None


def pack(w, out) -> dict | None:
    """The bundle's `cliffs`: tiles of points packed to sixteen bits, each with its normal and colour, and quads."""
    tiles = w.data.get("cliffs")
    if not tiles:
        return None
    rock = w.data["rock"]
    meta, pos, nor, quad, way, who, wears = [], [], [], [], [], [], []
    for at, N, C, A, Q in tiles:
        lo, hi = at.min(0), at.max(0)
        step = float(max((hi - lo).max(), .01)) / 65535
        o = _order(len(at), Q)
        rank = np.empty(len(o), np.int64)
        rank[o] = np.arange(len(o))
        p = np.rint((at[o] - lo) / step).astype(np.uint16)
        meta.append(dict(at=[round(float(q), 3) for q in lo], step=round(step, 7), points=len(at), quads=len(Q)))
        pos.append(np.diff(p.astype(np.int32), axis=0, prepend=0).astype(np.uint16))
        nor.append(np.rint(np.column_stack([N[o], np.clip(rock.sway(*at[o].T) / 1.1, -1, 1)]) * 127).astype(np.int8))
        if rock.stone is not None:
            nx, nz = facing(w, at[o, 0], at[o, 2])
            one, two, much = panels.who(rock.stone.get("panels"), at[o, 0], at[o, 2], nx, nz)
            way.append(np.rint(np.column_stack([nx, nz, A[o, 1], much]) * 127).astype(np.int8))
            who.append(np.column_stack([one, two]))
            wears.append(np.where(much < .5, one, two))
        quad.append(np.diff(rank[Q].ravel(), prepend=0).astype(np.int32))
    P, I = np.vstack(pos), np.concatenate(quad)
    split = lambda a: np.concatenate([(a >> 8).astype(np.uint8).T.ravel(), (a & 255).astype(np.uint8).T.ravel()])
    _cache.clear()
    stone = strata.pack(w, out, (np.vstack([at[_order(len(at), Q)] for at, _, _, _, Q in tiles]), np.concatenate(wears))) if rock.stone is not None else None
    if stone:
        stone["way"] = out.bin("c_way", np.vstack(way).T)
        if "walls" in stone:
            stone["walls"]["who"] = out.bin("c_who", np.vstack(who).T)
    tight = [round(float(v), 1) for line in w.data.get("clefts") or [] for v in np.vstack([line[::2], line[-1:]]).ravel()]
    if arched := not tight:  # wind and rain have rubbed an arch as smooth as water does a gorge: the same net of joints as in the walls about it made a thing of bricks of Delicate Arch
        tight = [round(float(v), 1) for v in np.ravel(windowrock.line(w))]
    return dict(bedded=round(rock.bedded, 2), **(dict(tight=tight, **(dict(wind=True) if arched else {})) if tight else {}), **(dict(blocks=True) if w.data.get("blocks") else {}), **(dict(whole=True) if rock.whole else {}), beds=out.bin("c_bed", rock.strip()), pile=PILE, dip=[round(q, 4) for q in rock.dip],
                weak=[[round(float(v), 2) for v in q] for q in rock.weak], layers=[[round(float(a), 2), round(float(b), 2)] for a, b in zip(rock.top, rock.hard)], **(dict(lie=[round(q, 4) for q in rock.lie]) if rock.lie else {}), **(dict(shown=c) if (c := shown(tiles)) else {}), tiles=meta, position=out.bin("c_pos", split(P)), normal=out.bin("c_nor", np.vstack(nor).T), colour=paint(w, out), quads=out.bin("c_quad", I), **(dict(stone=stone) if stone else {}))
