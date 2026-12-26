"""What stands on roofs: stair heads, plant rooms, water tanks, machines, vents, aerials, panels, gardens and washing.

The big things (stair heads, plant rooms, chimneys) are part of a building's mesh. The rest is a list, one line of twelve
numbers each, that the viewer draws from a few shared shapes and only as far off as it can be seen (viewer/src/rooftops.ts).
Which of them a roof has follows from where the building stands, how tall it is and what it is for; the building's own
seed does the rest, so no two roofs of a street are alike. Everything keeps clear of the roof's edge and of everything else.
"""

from __future__ import annotations

import math
from dataclasses import replace

import numpy as np
import shapely

from . import facades as fa
from . import halls, roofs
from .roofs import FLAT, rings

# the list's numbers: what, x, y, z, turn, tilt, size along, up and across, colour in one number, a number of its own, spare
EACH = 12
KINDS = ("tank", "fan", "split", "duct", "pipe", "cowl", "skylight", "aerial", "dish", "panel", "heater", "barrel", "box", "leaves", "parasol", "cloth", "tower", "flue", "rods")
K = {k: i for i, k in enumerate(KINDS)}

# --- the skin of a flat roof. 0 is plain
FELT, SILVER, GRAVEL, SHEET, TILES, SCREED, PAINT, LIME, SEDUM = range(1, 10)
SKINS = {FELT: "#4a4845 #5c5853 #3e3d3c #55504a", SILVER: "#a0a1a0 #adada9 #94958f", GRAVEL: "#807d77 #8e8a83 #6f6c68 #878078", SHEET: "#b5b4ae #a5a49d #c0bfb8", TILES: "#a06d53 #a99078 #958c80 #b07f62",
         SCREED: "#968f83 #a59d8e #878177", PAINT: "#647f6d #5b7867 #787e82 #865a4a", LIME: "#ddd8cb #d3ccbd", SEDUM: "#6c7046"}
GREEN = {"germany": .3, "low": .28, "alps": .25, "britain": .16, "north": .22, "france": .12, "us_west": .06, "us_east": .05, "nyc": .05, "sf": .06, "japan": .1}  # stonecrop grown on the roofs of what was built lately
_NORTH = ((GRAVEL, 2), (FELT, 3), (SHEET, 1), (TILES, .3))
_SOUTH = ((TILES, 4), (SCREED, 2), (SHEET, .5), (SILVER, .4))
_HOT = ((SCREED, 4), (PAINT, 1), (TILES, 1), (FELT, .7))
COVER = {"nyc": ((FELT, 3), (SILVER, 3), (GRAVEL, 1), (SHEET, .6), (TILES, .15)), "us_east": ((FELT, 3), (SILVER, 1.5), (GRAVEL, 2), (SHEET, 1)), "sf": ((GRAVEL, 3), (FELT, 1.5), (SHEET, 1.5), (SILVER, 1)), "us_west": ((GRAVEL, 3), (SHEET, 2), (FELT, 1)),
         "mountain": ((GRAVEL, 2), (FELT, 1)), "italy": _SOUTH, "iberia": _SOUTH, "balkans": _SOUTH, "greece": _SOUTH, "cyclades": ((LIME, 1),), "caucasus": ((FELT, 3), (SCREED, 2), (SILVER, 1)), "arid": ((SCREED, 4), (LIME, 1.5), (TILES, 1)),
         "levant": ((SCREED, 3), (LIME, 2), (SHEET, .7)), "japan": ((PAINT, 3), (SCREED, 2), (SHEET, 1)), "china": ((PAINT, 2.5), (SCREED, 3), (TILES, 1)), "se_asia": _HOT, "tropics": _HOT, "latin": _HOT, "australia": ((SHEET, 1), (GRAVEL, 1), (SILVER, 1))}
TOLD = {"gravel": GRAVEL, "tar_paper": FELT, "concrete": SCREED}

SUNNY = {"italy", "iberia", "balkans", "greece", "cyclades", "arid", "levant", "latin", "tropics", "se_asia", "china", "caucasus", "australia"}
WATER = {"greece": .6, "cyclades": .25, "arid": .75, "levant": .8, "latin": .6, "tropics": .7, "se_asia": .6, "china": .35, "balkans": .15, "caucasus": .3, "iberia": .08, "italy": .06}  # its own tank
HEATERS = {"greece": .8, "cyclades": .5, "levant": .9, "arid": .3, "china": .45, "balkans": .15, "iberia": .15, "italy": .12, "australia": .2, "tropics": .1, "latin": .1}
WASHING = {"italy": .3, "iberia": .3, "greece": .3, "cyclades": .15, "arid": .35, "levant": .25, "latin": .4, "tropics": .4, "se_asia": .4, "china": .35, "balkans": .15, "caucasus": .2}
PANELS = {"us_west": .22, "sf": .2, "nyc": .06, "germany": .22, "alps": .1, "low": .25, "britain": .12, "australia": .3, "italy": .12, "iberia": .15, "japan": .12, "china": .1, "greece": .08, "arid": .1, "levant": .1, "us_east": .1, "france": .08}
DISHES = {"arid": .8, "levant": .5, "caucasus": .5, "balkans": .5, "greece": .4, "italy": .5, "iberia": .3, "latin": .3, "britain": .12, "nyc": .25, "us_east": .25, "tropics": .3, "se_asia": .3, "east_europe": .3, "germany": .15, "cyclades": .15}
AERIALS = {"italy": .7, "iberia": .6, "france": .6, "greece": .7, "balkans": .5, "britain": .5, "japan": .6, "germany": .25, "nyc": .22, "us_east": .2, "east_europe": .4, "caucasus": .5, "latin": .3, "cyclades": .3, "arid": .2, "alps": .2, "low": .2, "china": .2}
RODS = {"arid": .35, "latin": .4, "levant": .3, "greece": .15, "tropics": .35, "balkans": .2, "se_asia": .15}  # reinforcing bars left standing for the floor to come


def skin(j, p: dict, rng) -> tuple[int, np.ndarray]:
    """What a flat roof is covered with, and its colour."""
    if j.family.wall == fa.CURTAIN and not p.get("roof_material") and j.poly.area > 300 and np.random.default_rng(j.seed + 41).random() < GREEN.get(j.where, 0):
        return SEDUM, np.array(fa.linear(SKINS[SEDUM]))
    k = TOLD.get(p.get("roof_material")) or fa.pick(((GRAVEL, 3), (SHEET, 2), (FELT, 1)) if j.height > 27 and rng.random() < .5 else COVER.get(j.where, _NORTH), float(rng.random()))
    return k, fa.paint(SKINS[k].split(), rng, .08)


def pack(hexcol: str, rng, spread=.12) -> float:
    c = np.clip(np.array(fa.linear(hexcol)) * rng.uniform(1 - spread, 1 + spread), 0, 1)
    r, g, b = (int(round(math.sqrt(v) * 255)) for v in c)
    return float(r * 65536 + g * 256 + b)


class Roof:
    """One flat roof and what is on it already."""

    def __init__(self, M, block, taken, d, rng, edge=1.0):
        self.M, self.b, self.d, self.rng = M, block, d, rng
        self.poly = block.poly
        for t in taken:
            self.poly = self.poly.difference(t.buffer(.5, join_style="mitre"))
        self.edge = edge
        self.ang = math.atan2(d[1], d[0])
        self._shrunk: dict = {}

    def y(self, x, z):
        return float(self.b.top(x, z))

    def spot(self, sx, sz, tries=14, near=None, gap=.35, room=0.0):
        """Somewhere free for a thing this size: (x, z), and it is taken."""
        r = math.hypot(sx, sz) / 2
        key = round(min(sx, sz) / 2 + room, 1)
        q = self._shrunk.get(key)
        if q is None:
            q = self._shrunk[key] = self.b.poly.buffer(-(self.edge + key), join_style="mitre")
        if q.is_empty:
            return None
        x0, z0, x1, z1 = q.bounds
        for i in range(tries):
            if near is not None and i < tries * .7:
                x, z = near[0] + self.rng.normal(0, 1.5 + r + i * .4), near[1] + self.rng.normal(0, 1.5 + r + i * .4)
            else:
                x, z = self.rng.uniform(x0, x1), self.rng.uniform(z0, z1)
            if shapely.contains_xy(q, x, z) and self.claim(x, z, sx, sz, gap):
                return x, z
        return None

    def claim(self, x, z, sx, sz, gap=.35) -> bool:
        box = roofs._box(-sx / 2 - gap, -sz / 2 - gap, sx / 2 + gap, sz / 2 + gap, self.ang)
        box = shapely.transform(box, lambda p: p + (x, z))
        if not self.poly.contains(box):
            return False
        self.poly = self.poly.difference(box)
        return True

    def put(self, kind, x, z, size=(1, 1, 1), colour=0.0, turn=0.0, tilt=0.0, up=0.0, extra=0.0):
        """turn is on top of the building's own direction."""
        self.M.items.append((K[kind], x, self.y(x, z) + up, z, -self.ang + turn, tilt, *size, colour, float(self.rng.random()), extra))

    def local(self, x, z, u, v):
        return x + self.d[0] * u - self.d[1] * v, z + self.d[1] * u + self.d[0] * v


def furnish(j, M, blocks, main, rng) -> None:
    """Everything on top of a near building."""
    if j.tags.get("eastern"):  # a palace's gallery has no stair head
        return
    from . import buildings as B
    f, where = j.family, j.where
    ang, _, _ = roofs.principal(j.poly)
    d = (math.cos(ang), math.sin(ang))
    extras = [b for b in blocks if b.extra]
    flats = [b for b in main if b.kind == FLAT and b.poly.area > 9]
    tall, work = j.height, f.wall == fa.CURTAIN or f.name.startswith("office") or f.name in ("stone pier tower",) or j.tags.get("subtype") in ("commercial", "medical", "education")
    for b in extras:  # what the laser saw up there
        c, high = b.poly.centroid, b.planes[0][2]
        stands = [(o.poly.intersection(b.poly), float(o.top(c.x, c.y))) for o in main if o.poly.intersects(b.poly)]
        stands = [(g, y) for g, y in stands if g.area > .4 and high - 14 < y < high - .4]
        if not stands:
            continue
        room = shapely.unary_union([g for g, _ in stands]).buffer(.05, join_style=2)
        if room.area < .97 * b.poly.area:  # it is a box laid round the points, and may hang over the street or a wing far below
            room = max(getattr(room, "geoms", [room]), key=lambda g: g.area).simplify(.3)
            if room.geom_type != "Polygon" or room.area < 1.5 or room.interiors:
                continue
            b = replace(b, poly=room)
        _head(j, M, b.poly, min(y for _, y in stands), high, rng, work, d)
        if b.poly.area > 60:  # large enough to carry machines of its own
            _dress(j, M, Roof(M, b, [], d, rng, .5), False, [], rng, work)
    lit = {id(b): halls.roof(j, M, b, np.random.default_rng(j.seed + 32)) for b in flats}
    if f.wall == fa.SHEDS and tall < 14 and rng.random() < .6:
        return
    crown = max(flats, key=lambda q: (round(float(q.top(q.poly.centroid.x, q.poly.centroid.y)) / 3) * (tall > 27), q.poly.area), default=None)
    if where == "cyclades" and rng.random() < .55:
        return
    for b in sorted(flats, key=lambda q: -q.poly.area)[:5]:
        up = [e.poly for e in extras if e.poly.intersects(b.poly)]
        low = [o.poly for o in main if o is not b and o.poly.intersects(b.poly) and float(o.top(o.poly.centroid.x, o.poly.centroid.y)) > float(b.top(b.poly.centroid.x, b.poly.centroid.y)) + .5]
        edge = .55 if f.cornice[1] <= .45 else .7
        r = Roof(M, b, up + low + lit[id(b)], d, rng, edge)
        _dress(j, M, r, b is crown, up, rng, work)
    if not flats and main:
        _slopes(j, M, main, rng, d)


def _head(j, M, poly, under, top, rng, work, d):
    """A box the laser found: a tank on its legs, a stair head with its door, or the room of a machine."""
    from . import buildings as B
    f, side, high = j.family, math.sqrt(poly.area), top - under
    c = poly.centroid
    old = j.where in ("nyc", "us_east", "sf")  # nowhere else do wooden tanks stand on roofs
    if old and (f.tank or j.height > 20) and 1.9 < side < 6.0 and high > 3.2 and rng.random() < (.85 if side < 4.4 else .5):
        _tank(M, (c.x, c.y), under, max(top, under + 5.4), float(np.clip(side / 2, 1.5, 2.1)), rng)
        return
    if side < 2.2 and high > 3.5:  # a flue
        w = max(.45, side / 2 * .8)
        M.box((c.x, c.y), d, (w, w), under - .1, top, B.BRICKS)
        M.box((c.x, c.y), d, (w + .1, w + .1), top - .25, top, B.TRIM)
        return
    if high > 7 and side < 7:  # no plant room is a tower: the laser met a mast on it
        top = under + 4.2
    r = rings(poly)[0]
    stair = side < 7.5 and high > 1.9
    n = len(r)
    longest = int(np.argmax([math.hypot(*(r[(i + 1) % n] - r[i])) for i in range(n)]))
    door = longest if stair else (longest + int(rng.integers(n))) % n
    y1 = top - .16
    for i in range(n):
        p, q = r[i], r[(i + 1) % n]
        L = math.hypot(*(q - p))
        if L < .05:
            continue
        if i == door and L > 1.5 and top - under > 2.3:  # a door is a wall of one bay with nothing over it
            row = B.wall_row(M, tuple(p), tuple((q - p) / L), L, B.Grid(under, min(under + 2.75, y1), 3.0, 0, y1), 1, B.SIDE, door=0)
            M.upright(p, q, under - .1, y1, y1, B.WALL, row)
        else:
            M.upright(p, q, under - .1, y1, y1, B.BLANK)
    u, v = (r - (c.x, c.y)) @ np.array(d), (r - (c.x, c.y)) @ np.array((-d[1], d[0]))
    M.box((c.x, c.y), d, (np.ptp(u) / 2 + .07, np.ptp(v) / 2 + .07), y1 - .02, top, B.TRIM, top=B.LEVEL)  # a thin metal edge
    if not stair and high > 2.4:  # louvres where the machine breathes
        for i in range(n):
            p, q = r[i], r[(i + 1) % n]
            L = math.hypot(*(q - p))
            if i != door and L > 3.2 and rng.random() < .6:
                e = (q - p) / L
                m, w = (p + q) / 2, min(L * .36, 3.2)
                M.ledge(tuple(m - e * w), tuple(m + e * w), under + max(.5, high * .3), y1 - .45, .05, kind=B.LOUVRE)


def _tank(M, c, y, top, r, rng):
    M.items.append((K["tank"], c[0], y, c[1], rng.uniform(0, 6), 0.0, r, float(np.clip(top - y, 4.6, 9.0)), r, pack(("#6b5a49", "#5a4c40", "#7d6a55", "#8a7a66")[int(rng.integers(4))], rng), float(rng.random()), 0.0))


def _box_head(j, M, r, rng, d, half, high):
    """A stair head where nobody measured one."""
    s = r.spot(half[0] * 2, half[1] * 2, 24, gap=.5) if j.family.stairhead else None
    if s is None:
        return None
    x, z = s
    q = [r.local(x, z, a * half[0], b * half[1]) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    y = r.y(x, z)
    _head(j, M, shapely.Polygon(q), y, y + high, rng, False, d)
    return s


def _dress(j, M, r, crown, heads, rng, work):
    """One flat roof."""
    from . import buildings as B
    f, where, tall, area, d = j.family, j.where, j.height, r.b.poly.area, r.d
    chance = lambda t, k=1.0: rng.random() < (t.get(where, 0) if isinstance(t, dict) else t) * k
    grey = lambda: pack(("#a9a9a4", "#8f918f", "#b8b5ab", "#7d807f")[int(rng.integers(4))], rng)
    lead = pack("#6f716f", rng)
    head = None
    if crown and not heads and area > 45 and tall > 5.5:
        if tall > 27 and area > 260:  # lifts and their machines
            s = math.sqrt(area)
            half = (min(9.0, s * rng.uniform(.16, .25)), min(5.0, s * rng.uniform(.11, .17)))
            head = _box_head(j, M, r, rng, d, half, float(rng.uniform(3.4, 5.6)))
            if head and rng.random() < .5:
                _box_head(j, M, r, rng, d, (half[0] * .5, half[1] * .8), float(rng.uniform(2.6, 3.4)))
        elif rng.random() < (.85 if tall > 9 or where in SUNNY else .5):
            head = _box_head(j, M, r, rng, d, (float(rng.uniform(1.5, 2.1)), float(rng.uniform(1.15, 1.4))), float(rng.uniform(2.5, 2.9)))
    elif heads:
        c = max(heads, key=lambda q: q.area).centroid
        head = (c.x, c.y)
    if crown and f.tank and j.where in ("nyc", "us_east", "sf") and tall > 16 and not any(i[0] == K["tank"] and r.b.poly.contains(shapely.Point(i[1], i[3])) for i in M.items) and rng.random() < min(.95, f.tank + .1):
        for _ in range(2 if area > 900 and rng.random() < .35 else 1):
            w = float(rng.uniform(1.55, 2.0))
            if s := r.spot(w * 2.2, w * 2.2, 20):
                _tank(M, s, r.y(*s), r.y(*s) + rng.uniform(5.2, 7.6), w, rng)
    fenced = area > 700 and tall > 7 and (work or tall > 14) and _compound(j, M, r, rng, d)
    # somebody lives up here: boards, plants, somewhere to sit
    flat_homes = not work and f.wall == fa.PUNCHED
    riviera = f.balcony == fa.LONG  # where every flat roof is somebody's terrace
    if j.family.stairhead and (flat_homes and crown and riviera and area > 34 and chance({"italy": .7}) or flat_homes and crown and area > 70 and chance({"nyc": .17, "sf": .16, "us_east": .1, "us_west": .1, "italy": .22, "iberia": .2, "greece": .16, "levant": .12, "cyclades": .3, "latin": .12, "france": .06, "australia": .1, "se_asia": .1, "tropics": .1, "arid": .1, "britain": .06, "low": .08, "germany": .08})):
        _terrace(j, r, rng, near=head)
    # machines
    shop = bool(j.shops)
    if work and area > 220 or area > 2500 or tall > 27 and area > 400 and rng.random() < .7:
        for _ in range(int((0 if fenced else min(4, 1 + area / 700)) + min(26, max(0, area - 2500) / 350))):
            _plant(r, rng, grey, big=True)
        if area > 500 and rng.random() < .7:
            for _ in range(1 + (rng.random() < .5)):
                w = float(rng.uniform(2.2, 3.4))
                if s := r.spot(w, w, 16):
                    r.put("tower", *s, (w, rng.uniform(2.4, 3.6), w), grey())
    n = int(rng.poisson({"us_west": 1.0, "nyc": 1.3, "us_east": 1.0, "japan": 2.2, "china": 2.2, "se_asia": 1.6, "arid": 1.4, "levant": 1.4, "greece": 1.6, "italy": .8, "iberia": 1.0, "tropics": 1.3, "latin": .7, "caucasus": .5}.get(where, .5) * (1.6 if shop else 1) * min(2.5, .5 + area / 260)))
    if n:
        first = r.spot(1.0 * min(n, 4), 1.0, 14, near=head)
        if first:  # in a row, on rails
            for i in range(min(n, 4)):
                x, z = r.local(*first, (i - (min(n, 4) - 1) / 2) * 1.05, 0)
                if rng.random() < .45 or shop:
                    r.put("fan", x, z, (.86, rng.uniform(.75, 1.15), .86), grey(), up=.12)
                else:
                    r.put("split", x, z, (.9, .75, .36), pack("#c2bfb4", rng), up=.12, turn=0 if rng.random() < .5 else math.pi)
            if rng.random() < .7:
                r.put("pipe", *r.local(*first, 0, .62), (1.05 * min(n, 4) + .6, .07, .12), lead, up=.06)
    if (shop or where in ("japan", "china")) and rng.random() < .55 and area > 60:  # the kitchen's breath
        L = float(min(rng.uniform(2.5, 7), math.sqrt(area) * .5))
        if s := r.spot(L, .7, 14):
            r.put("duct", *s, (L, .5, .55), grey(), up=.25)
            r.put("cowl", *r.local(*s, L / 2 - .1, 0), (.55, 1.0, .55), grey(), up=.35)
    # pipes and vents of the floors under
    for _ in range(int(min(9 + min(70, area / 300), rng.poisson(1.2 + area / 75)))):
        if s := r.spot(.4, .4, 6, gap=.15, room=-.2):
            if rng.random() < .55:
                r.put("flue", *s, (.09, rng.uniform(.45, 1.1), .09), lead)
            else:
                r.put("cowl", *s, (rng.uniform(.28, .5), rng.uniform(.45, .8), 1), grey())
    # light for the stairs, and for a workshop
    if where not in ("arid", "cyclades") and area > 60 and rng.random() < (.55 if where in ("nyc", "sf", "britain", "us_east") else .22):
        long = f.name in ("brick loft", "cast iron loft") or rng.random() < .25
        for _ in range(1 + int(rng.random() < .3) + int(long and area > 260)):
            w = (float(rng.uniform(2.4, 5)), float(rng.uniform(1.3, 2))) if long else (float(rng.uniform(1.0, 1.7)), float(rng.uniform(.9, 1.3)))
            if s := r.spot(*w, 12):
                r.put("skylight", *s, (w[0], w[1] * .42, w[1]), pack("#8f918f" if rng.random() < .6 else "#55504a", rng))
    # water
    if crown and chance(WATER) and tall < 80:
        blue = where in ("latin", "tropics", "se_asia") or where in ("greece", "levant") and rng.random() < .2
        steel = where in ("china", "se_asia") and rng.random() < .6
        first, n = r.spot(1.25 * 2, 1.25, 12, near=head), 1 + int(rng.integers(3))
        for i in range(n if first else 0):
            x, z = r.local(*first, (i - (n - 1) / 2) * 1.3, 0)
            if shapely.contains_xy(r.b.poly, x, z):
                r.put("barrel", x, z, (.55, rng.uniform(1.05, 1.5), .55), pack("#b9bcbd" if steel else "#2f5f94" if blue and rng.random() < .6 else "#232425" if rng.random() < .75 else "#d8d6cd", rng, .06), up=.35, extra=1.0 if steel else 0.0)
    sunward = math.pi if j.south else 0.0
    if crown and chance(HEATERS) and tall < 45:
        n = int(np.clip(rng.poisson(area / 110), 1, 7))
        row = r.spot(1.5 * min(n, 3), 2.0, 14)
        if row:
            for i in range(min(n, 3)):
                x, z = r.local(*row, (i - (min(n, 3) - 1) / 2) * 1.55, 0)
                r.put("heater", x, z, (1.0, 1.0, 1.0), pack("#c9c9c5", rng, .06), turn=r.ang + sunward + rng.normal(0, .06))
    if chance(PANELS) and area > 60:  # in rows that face the sun, one behind the other
        cols, rows = int(np.clip(math.sqrt(area) * .45, 3, 9)), int(np.clip(math.sqrt(area) * .22, 1, 5))
        for i in range(rows):
            if s := r.spot(cols * 1.06, 1.5, 10):
                r.put("panel", *s, (cols * 1.05, 1.0, 1.65), pack("#15181f", rng), tilt=.38, turn=0 if (math.cos(r.ang) > 0) != j.south else math.pi, up=.36, extra=cols)
    if chance(DISHES) and tall < 60:
        for _ in range(1 + int(rng.random() < .5) + int(where in ("arid", "caucasus") and tall > 11) * 2):
            if s := r.spot(.9, .9, 8, room=-.35):
                r.put("dish", *s, (1, 1, 1), pack("#c2c1ba" if rng.random() < .8 else "#6b6f70", rng), up=.6, turn=r.ang + sunward + rng.uniform(-.7, .7))
    if chance(AERIALS) and tall < 45 and crown:
        for _ in range(1 + int(rng.random() < .4)):
            if s := r.spot(.4, .4, 8, near=head, room=-.2):
                r.put("aerial", *s, (1, rng.uniform(1.6, 3.4), 1), lead, turn=rng.uniform(0, 6.3))
    if chance(WASHING) and flat_homes and tall < 30 and area > 45:
        L = float(rng.uniform(3, 5.5))
        for i in range(1 + int(rng.random() < .4)):
            if s := r.spot(L, 1.0, 10):
                r.put("cloth", *s, (L, 1.75, 1), 0.0)
    if crown and chance(RODS) and tall < 16 and area < 400:
        for p in rings(r.b.poly)[0][:10]:
            c = np.array([r.b.poly.centroid.x, r.b.poly.centroid.y])
            q = p + (c - p) / max(np.hypot(*(c - p)), .1) * .45
            r.put("box", *q, (.34, .5, .34), pack("#8a8378", rng), up=-.05)
            r.put("rods", *q, (.2, rng.uniform(.8, 1.3), .2), pack("#6b3f2a", rng), up=.4)


def afar(j, M, main) -> None:
    """What can be seen of a roof from half a mile off: the machines of a big building behind their screen, and a head over the lifts of a high one."""
    f, area = j.family, j.poly.area
    c = j.poly.centroid
    if area < 500 or j.height < 9 or math.hypot(c.x, c.y) > 1500 or f.wall == fa.SHEDS or j.tags.get("part") and j.min_height:
        return
    flats = [b for b in main if b.kind == FLAT and b.poly.area > 500]
    if flats and (f.wall == fa.CURTAIN or f.name.startswith("office") or j.height > 18 or area > 2500):
        rng = np.random.default_rng(j.seed + 2)
        ang, _, _ = roofs.principal(j.poly)
        d = (math.cos(ang), math.sin(ang))
        b = max(flats, key=lambda q: q.poly.area)
        for _ in range(2 if b.poly.area > 5000 else 1):
            _compound(j, M, Roof(M, b, [], d, rng), rng, d)


SUMMIT = 85.0  # metres from which a tower's top shows against the sky


def summit(j, M, main) -> None:
    """How a tall tower ends, for whoever sees it from across the water: set back round its machines, behind a screen, or with a mast. Cut off flat, all of
    them, Hong Kong's were a row of punched cards. Nothing where the map or a laser says how the roof goes on."""
    if j.height < SUMMIT or j.laser is not None or j.shape or j.tags.get("thing") or j.tags.get("part") and j.height < .92 * float(j.tags.get("whole") or j.tags.get("height") or 1e9):
        return
    flats = [b for b in main if b.kind == FLAT and b.poly.area > 160]
    if not flats:
        return
    from .buildings import BLANK, IRON, LEVEL
    from .ornament import lathe
    b = max(flats, key=lambda q: (round(float(q.top(q.poly.centroid.x, q.poly.centroid.y))), q.poly.area))
    rng, side = np.random.default_rng(j.seed + 41), math.sqrt(b.poly.area)
    u, y, p = rng.random(), float(b.top(b.poly.centroid.x, b.poly.centroid.y)), b.poly.simplify(.6)
    if u > .9 or side > 75:
        return

    def tier(p, back, h):
        q = p.buffer(-back, join_style="mitre")
        q = max(getattr(q, "geoms", [q]), key=lambda g: g.area)
        if q.is_empty or q.area < 60:
            return None
        for ring in rings(q):
            for a, e in zip(ring, np.roll(ring, -1, 0)):
                M.upright(tuple(a), tuple(e), y - .3, y + h, y + h, BLANK)
        M.level([tuple(v) for v in np.asarray(q.exterior.coords)[:-1, :2]], y + h, LEVEL)
        return q
    screen = u > .62
    h = rng.uniform(5, 9) if screen else rng.uniform(4, 8)
    q = tier(p, .5 if screen else rng.uniform(.10, .2) * side, h)
    if q is None:
        return
    y += h
    if not screen and rng.random() < .45 and (r := tier(q, rng.uniform(.10, .18) * side, k := rng.uniform(3, 6))) is not None:
        q, y = r, y + k
    if u < .16:
        c, tall = q.representative_point(), rng.uniform(.10, .2) * j.height
        lathe(M, (c.x, c.y), [(.8, y - .2), (.6, y + .5 * tall), (.3, y + .52 * tall), (.12, y + tall)], 6, IRON)


def _compound(j, M, r, rng, d) -> bool:
    """Where a big building keeps its machines: a yard on the roof behind a screen of louvres, with coolers, fans and air handlers inside."""
    from . import buildings as B
    area = r.b.poly.area
    half = min(math.sqrt(area * rng.uniform(.07, .13) * rng.uniform(1.8, 3)) / 2, 19.0)
    wide = min(half * rng.uniform(.34, .52), 7.0)
    mid = shapely.maximum_inscribed_circle(r.b.poly, 1.0)
    for k in (1, .8, .62):
        a, b = half * k, max(wide * k, 2.6)
        s = r.spot(2 * a, 2 * b, 18, near=mid.coords[0], gap=.8)
        if s:
            break
    else:
        return False
    y, high = r.y(*s), float(rng.uniform(2.5, 3.6))
    e = (-d[1], d[0])
    if rng.random() < .3:  # a machine room behind louvres all round, with a lid
        M.box(s, d, (a * .8, b), y, y + high, B.LOUVRE, top=B.LEVEL)
        M.box(s, d, (a * .8 + .12, b + .12), y + high, y + high + .22, B.TRIM, top=B.TRIM)
        if j.near:
            for i in range(n := max(1, int(a * 1.6 // 3.2))):
                r.put("fan", *r.local(*s, (i - (n - 1) / 2) * 2.8, 0), (1.5, .4, 1.5), pack("#a9a9a4", rng), up=high + .2)
        return True
    for u, v, w, t in ((0, -b, a, 0), (0, b, a, 0), (-a, 0, b, 1), (a, 0, b, 1)):  # the screen stands on posts, a hand off the roof
        c = r.local(*s, u, v)
        M.box(c, e if t else d, (w, .06), y + .3, y + high, B.LOUVRE, top=B.TRIM)
        for q in np.linspace(-w, w, max(2, int(w / 1.6))) if j.near else ():
            M.box(tuple(np.array(c) + np.array(e if t else d) * q), d, (.05, .05), y - .05, y + .35, B.IRON)
    grey = lambda: pack(("#a9a9a4", "#8f918f", "#b8b5ab", "#c3c3bd")[int(rng.integers(4))], rng)
    u = -a + 1.0
    while u < a - 2.4:  # one behind the other along the yard
        L = float(rng.uniform(2.4, 5.2))
        if u + L > a - .8:
            break
        x, w, c = r.local(*s, u + L / 2, float(rng.uniform(-.25, .25))), min(2 * b - 2.0, float(rng.uniform(2.0, 3.4))), grey()
        if j.near:
            tall = float(rng.uniform(1.5, high - .5))
            r.put("box", *x, (L, tall, w), c, up=.3)
            for i in range(n := int(L // 1.4)):
                for q in (-.25, .25) if w > 2.7 else (0,):
                    r.put("fan", *r.local(*x, (i - (n - 1) / 2) * 1.35, q * w), (1.05, .3, 1.05), c, up=.3 + tall)
        else:
            M.box(x, d, (L / 2, w / 2), y, y + high - .7, B.SHEET, top=B.LEVEL)
        u += L + float(rng.uniform(.7, 1.6))
    if j.near:
        r.put("duct", *r.local(*s, a + 1.6, 0), (3.0, .7, .9), grey(), up=.45)
    return True


def _plant(r, rng, grey, big):
    """An air handler with its ducts."""
    L = float(rng.uniform(3.2, 6.5))
    s = r.spot(L + 2.4, 2.6, 16)
    if s is None:
        return
    c = grey()
    r.put("box", *r.local(*s, -1.1, 0), (L, rng.uniform(1.7, 2.3), 2.1), c, up=.3)
    n = int(L // 1.6)
    for i in range(n):
        r.put("fan", *r.local(*s, -1.1 + (i - (n - 1) / 2) * 1.5, 0), (1.1, .32, 1.1), c, up=2.2)
    r.put("duct", *r.local(*s, L / 2, 0), (2.2, .8, 1.0), grey(), up=.6)


def _terrace(j, r, rng, near):
    """Boards or slabs with chairs and a parasol, and boxes of plants along the edge."""
    s = math.sqrt(r.b.poly.area)
    w, h = float(np.clip(s * .45, 4, 8.5)), float(np.clip(s * .32, 3, 6))
    at = None
    for k in (1.0, .8, .6):
        if at := r.spot(w * k, h * k, 14, near=near, gap=.1):
            w, h = w * k, h * k
            break
    if at is None:
        return
    x, z = at
    wood = r.b is not None and j.where not in ("arid", "levant", "greece", "cyclades") or rng.random() < .3
    if wood:
        r.put("box", x, z, (w, .16, h), pack(("#8d6f52", "#9a8a76", "#7a5c43")[int(rng.integers(3))], rng), extra=1.0)
    lift = .16 if wood else 0.0
    pot = pack(("#6b4f3a", "#5b5d5c", "#a86a4c", "#8f887c")[int(rng.integers(4))], rng)
    for side in (-1, 1):
        n = int(h // 1.7)
        for i in range(n):
            q = r.local(x, z, side * (w / 2 - .25), (i - (n - 1) / 2) * 1.6)
            if rng.random() < .8:
                r.put("box", *q, (.42, .5, 1.3), pot, up=lift)
                r.put("leaves", *q, (.8, rng.uniform(.6, 1.5), 1.5), pack(("#4c6334", "#5b7040", "#3f5530")[int(rng.integers(3))], rng), up=lift + .4)
    n = int(w // 1.7)
    for i in range(n):
        q = r.local(x, z, (i - (n - 1) / 2) * 1.6, -(h / 2 - .25))
        if rng.random() < .7:
            r.put("box", *q, (1.3, .5, .42), pot, up=lift)
            r.put("leaves", *q, (1.5, rng.uniform(.5, 1.2), .8), pack(("#4c6334", "#5b7040", "#6a6a3a")[int(rng.integers(3))], rng), up=lift + .4)
    for i in range(1 + int(w > 6)):
        q = r.local(x, z, (i - .5 * int(w > 6)) * 3.0, .35)
        r.put("parasol", *q, (1.0 if rng.random() < .7 else 0.0, 1, 1), pack(("#c9c0ac", "#7a2c22", "#2f4a3a", "#d8b878", "#3b5570")[int(rng.integers(5))], rng), up=lift, turn=rng.uniform(0, 1.5))


def _slopes(j, M, main, rng, d):
    """A pitched roof: a dish or an aerial by the ridge, now and then panels on the sunny side and windows in the slope."""
    where = j.where
    b = max(main, key=lambda q: q.poly.area)
    if j.tags.get("castle"):
        return
    c = b.poly.centroid
    ang = math.atan2(d[1], d[0])
    add = lambda kind, x, z, size, col, turn, tilt=0.0, up=0.0, extra=0.0: M.items.append((K[kind], x, float(b.top(x, z)) + up, z, turn, tilt, *size, col, float(rng.random()), extra))
    if rng.random() < AERIALS.get(where, 0) * .7:
        add("aerial", c.x + d[0] * rng.uniform(-2, 2), c.y + d[1] * rng.uniform(-2, 2), (1, rng.uniform(1.6, 2.6), 1), pack("#6f716f", rng), rng.uniform(0, 6.3), up=-.2)
    best = [(q, g) for g, q in roofs.facets(b.poly, b.planes) if .15 < math.hypot(q[0], q[1]) < 1.3 and g.area > 14]
    if not best:
        return
    sun = -1.0 if j.south else 1.0
    q, g = max(best, key=lambda t: -t[0][1] * sun * 40 + t[1].area)  # the side that falls toward the noon sun
    s = math.hypot(q[0], q[1])
    fall = (-q[0] / s, -q[1] / s)
    turn, tilt = math.atan2(fall[0], fall[1]), math.atan(s)
    m = g.representative_point()
    m = g.centroid if g.contains(g.centroid) else m
    if rng.random() < PANELS.get(where, 0) * 1.1 and fall[1] * sun > .2 and not j.tags.get("old_town"):
        n, rows = int(np.clip(math.sqrt(g.area) * .7, 3, 8)), 2 if g.area > 45 else 1
        for i in range(rows):
            o = (i - (rows - 1) / 2) * 1.72 * math.cos(tilt)
            x, z = m.x + fall[0] * o, m.y + fall[1] * o
            across = lambda k: shapely.LineString([(x - fall[1] * k * .525, z + fall[0] * k * .525), (x + fall[1] * k * .525, z - fall[0] * k * .525)]).buffer(.8 * math.cos(tilt), cap_style="flat")
            n = next((k for k in range(n, 1, -1) if g.buffer(-.1).contains(across(k))), 0)  # as many side by side as the slope is broad
            if n:
                add("panel", x, z, (n * 1.05, 1.0, 1.65), pack("#15181f", rng), turn, tilt, .12, n)
    elif rng.random() < {"france": .5, "germany": .45, "britain": .3, "low": .4, "alps": .2, "north": .4, "east_europe": .3, "sf": .3, "italy": .2, "nyc": .15}.get(where, .08):
        for i in range(1 + int(rng.random() < .5)):
            o = rng.uniform(-.3, .3) * math.sqrt(g.area)
            x, z = m.x - fall[1] * o, m.y + fall[0] * o
            if g.buffer(-.7).contains(shapely.Point(x, z)):
                add("panel", x, z, (.82, 1.0, 1.2), pack("#1f262b", rng), turn, tilt, .05, 0.0)
