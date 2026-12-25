"""The masses a landmark is made of: each an outline, a foot, an eave and a roof, and what part it plays.

They come from the map's building parts where somebody drew them, from the laser where it flew, and otherwise from the
outline alone (churches.py). They may stand in one another: only what shows above a neighbour gets windows.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
import shapely

from . import buildings as B
from . import ornament as o
from . import roofs
from .roofs import FLAT, GABLE, HIP, SHED, Block, rings


@dataclass
class Mass:
    poly: object
    foot: float  # where its walls start
    eave: float
    planes: list  # as in roofs.Block
    kind: int = FLAT
    role: str = "body"  # body, aisle, apse, transept, tower, drum, lantern, porch, column, deck, pole
    cap: str | None = None  # a roof that is not flat planes: dome, onion, cone, needle ...
    rise: float = 0.0  # of the cap
    tags: dict = field(default_factory=dict)
    block: Block = None

    def __post_init__(self):
        self.block = Block(self.poly, self.planes, self.kind)

    def top(self, x, z):
        return np.full(np.shape(x), self.eave) if self.cap else self.block.top(x, z)

    @property
    def peak(self) -> float:
        xy = np.asarray(self.poly.exterior.coords)[:, :2]
        c = self.poly.centroid
        return self.eave + self.rise if self.cap else max(self.eave, float(np.max(self.block.top(*np.vstack([xy, (xy[:-1] + xy[1:]) / 2, [[c.x, c.y]]]).T))))


def flat(poly, foot, eave, **k) -> Mass:
    return Mass(poly, foot, eave, [(0.0, 0.0, eave)], FLAT, **k)


def corners(poly) -> np.ndarray:
    return rings(poly)[0]


def gable(poly, foot, eave, rise, ang, hipped=False, **k) -> Mass:
    """A ridge running along bearing ang, over the whole width of the outline."""
    xy = np.asarray(poly.exterior.coords)[:, :2]
    c, s = math.cos(ang), math.sin(ang)
    u, v = xy @ (c, s), xy @ (-s, c)
    w = max((v.max() - v.min()) / 2, 0.5)
    m = rise / w
    P = [(-s * m, c * m, eave - m * v.min()), (s * m, -c * m, eave + m * v.max())]
    if hipped:
        P += [(c * m, s * m, eave - m * u.min()), (-c * m, -s * m, eave + m * u.max())]
    return Mass(poly, foot, eave, P, HIP if hipped else GABLE, **k)


def hip(poly, foot, eave, slope, most=99.0, free=None, apex=False, **k) -> Mass:
    """A roof rising inward from every edge of an outline that bulges everywhere (its hull stands in for it). `free` says which
    edges, by their middle and outward normal, have an eave; `apex` brings all to one point `most` up."""
    hull = shapely.convex_hull(poly) if poly.area < 0.995 * shapely.convex_hull(poly).area else poly
    r = corners(hull.simplify(0.05))
    ctr = np.array([hull.centroid.x, hull.centroid.y])
    P = []
    for i in range(len(r)):
        a, b = r[i], r[(i + 1) % len(r)]
        L = math.hypot(*(b - a))
        if L < 0.15:
            continue
        n = np.array([-(b - a)[1], (b - a)[0]]) / L
        if free is not None and not free((a + b) / 2, n):
            continue
        m = most / max(float((a - ctr) @ n), 0.3) if apex else slope
        P.append((-n[0] * m, -n[1] * m, eave + m * float(a @ n)))
    if not P:
        return flat(poly, foot, eave, **k)
    if not apex and most < 90:
        P.append((0.0, 0.0, eave + most))
    return Mass(poly, foot, eave, P, HIP, **k)


def shed(poly, foot, eave, rise, n, **k) -> Mass:
    """One slope, falling toward n."""
    xy = np.asarray(poly.exterior.coords)[:, :2]
    t = xy @ np.asarray(n)
    m = rise / max(t.max() - t.min(), 0.5)
    return Mass(poly, foot, eave, [(-n[0] * m, -n[1] * m, eave + m * float(t.max()))], SHED, **k)


def compact(poly) -> float:
    """1 for a circle, 0.785 for a square, little for a sliver."""
    return 4 * math.pi * poly.area / poly.length ** 2


def rounded(poly) -> bool:
    return len(poly.exterior.coords) > 8 and compact(poly) > 0.86


# ------------------------------------------------------------------------------------------------ from building parts

def _sliced(parts: list) -> list:
    """Domes that somebody has drawn as a pile of thin round slices, each smaller than the one below (Ivan the Great's), made into domes again."""
    thin = lambda q, g: q.get("height") is not None and q.get("min_height") and .2 < q["height"] - q["min_height"] < 1.3 and q.get("roof_shape") in (None, "flat") and g.area > .02 and compact(g) > .6
    slices = sorted(((q, g) for q, g in parts if thin(q, g)), key=lambda t: (t[0]["min_height"], -t[1].area))
    used, domes, less = set(), [], {}
    for i, (q, g) in enumerate(slices):
        if i in used:
            continue
        pile, c = [i], g.centroid
        for k in range(i + 1, len(slices)):
            t, b = slices[k]
            last, below = slices[pile[-1]]
            if k not in used and abs(t["min_height"] - last["height"]) < .15 and .1 < b.area / below.area < 1.6 and b.centroid.distance(c) < .5:
                pile.append(k)
        if len(pile) > 3 and slices[pile[-1]][1].area < .45 * g.area:
            used |= set(pile)
            top, wide = slices[pile[-1]][0]["height"], max(slices[k][1].area for k in pile)
            # its widest slices are rings laid round the head of the drum: the bulb begins with the lowest of them
            rings_ = [k for k, (t, b) in enumerate(slices) if k not in used and g.area < b.area and b.centroid.distance(c) < .5 and b.area < 2.5 * g.area and -4 < t["min_height"] - q["min_height"] < 0]
            drum = next(((t, b) for t, b in parts if b.area > .5 and abs((t.get("height") or 0) - (t.get("roof_height") or 0 if t.get("roof_shape") not in (None, "flat") else 0) - q["min_height"]) < 3.1 and (t.get("height") or 0) > q["min_height"] - .15 and
                         (t.get("min_height") or 0) < q["min_height"] - .8 and b.centroid.distance(c) < .5 and b.area < 2.5 * g.area and not thin(t, b)), None) if rings_ else None
            if drum:
                low = min(slices[k][0]["min_height"] for k in rings_)
                low = low if low - (drum[0].get("min_height") or 0) > .7 else drum[0]["min_height"]
                used |= set(rings_)
                less[id(drum[1])] = low
                domes.append(({**q, "min_height": low, "height": top, "roof_shape": "onion", "roof_height": top - low}, drum[1]))
                continue
            domes.append(({**q, "height": top, "roof_shape": "onion" if wide > 1.12 * g.area else "dome", "roof_height": top - q["min_height"]}, g))
    gone = {id(slices[k][1]) for k in used}
    cut = lambda q, g: {**q, "height": less[id(g)], "roof_shape": None, "roof_height": None} if id(g) in less else q
    return [(cut(q, g), g) for q, g in parts if id(g) not in gone and not (id(g) in less and less[id(g)] - (q.get("min_height") or 0) < .4)] + domes if domes else parts


def ringed(parts: list) -> list:
    """A dome that somebody has drawn as round blocks, one inside another and each higher than the one round it, made into a drum, a dome and its lantern (the Capitolio in Havana stood
    there as a flight of round steps)."""
    round_ = [(q, g) for q, g in parts if q.get("height") and g.area > 12 and compact(g) > .8 and q.get("roof_shape") in (None, "flat", "dome", "round")]
    out, taken = parts, set()
    for q, g in sorted(round_, key=lambda t: -t[1].area):
        if id(g) in taken or g.area < 60:
            continue
        r, c, y = math.sqrt(g.area / math.pi), g.centroid, q["height"]
        inside = sorted(((t, b, math.sqrt(b.area / math.pi)) for t, b in round_ if b.area < g.area and b.centroid.distance(c) < .08 * r + .3), key=lambda t: -t[2])
        steps = [t for t in inside if t[2] > .42 * r]
        if len(steps) < 3 or any(b["height"] <= a["height"] for (a, _, _), (b, _, _) in zip([(q, g, r), *steps], steps)) or any((t.get("roof_height") or 0) > .3 * r for t, _, _ in steps):
            continue
        rise = (steps[-1][0]["height"] - y) / math.sqrt(1 - min(.95, steps[-1][2] / r) ** 2)
        # each of its edges lies on one round line, or near it: a tower that only steps back does not
        if not .55 * r < rise < 1.6 * r or any(abs(y + rise * math.sqrt(1 - (k / r) ** 2) - t["height"]) > .4 * r for t, _, k in steps):
            continue
        top, drum = y + rise, max(y - .95 * r, 0)
        foot = max([t["height"] for t, b in parts if t.get("height") and t["height"] < y - .5 * r and b.contains(g)], default=0)
        taken |= {id(b) for _, b, _ in steps}
        less = {id(b): (t, y + rise * math.sqrt(max(0, 1 - (k / r) ** 2)) - .4) for t, b, k in inside if id(b) not in taken}
        lamp = [k for k in inside if id(k[1]) in less and k[0]["height"] > less[id(k[1])][1] + 1]
        taken |= {id(b) for _, b, _ in inside}
        out = [(t, b) for t, b in out if id(b) not in taken or b is g]
        # the wall under it is a drum, about as high as the dome is wide by half; what is broader yet goes no higher than its foot
        out = [({**t, "height": max(foot, drum)}, b) if t.get("height") and t["height"] > drum and b is not g and b.area < 1.7 * g.area and compact(b) > .8 and b.centroid.distance(c) < .08 * r + .3 and t["height"] < y else (t, b) for t, b in out]
        out = [({**t, "height": top, "min_height": max(foot, drum), "roof_shape": "dome", "roof_height": rise}, b) if b is g else (t, b) for t, b in out]
        if drum > foot + .5 and not any(t.get("height") and abs(t["height"] - drum) < .1 and b.contains(c) for t, b in out if b is not g):
            out = [*out, ({"height": drum, "min_height": foot}, g.buffer(.04 * r))]  # its plain foot, from the roof up
        # of the lantern's blocks the broadest carries the cap of the highest
        if lamp:
            tip = max(t["height"] for t, _, _ in lamp)
            t, b, k = lamp[0]
            out = [*out, ({**t, "height": tip, "min_height": less[id(b)][1], "roof_shape": "dome", "roof_height": min(k, .4 * (tip - less[id(b)][1]))}, b)]
    return out


def _standing(q: dict, poly, parts: list) -> dict:
    """A spire drawn from the ground up inside its own tower stands on that tower: two walls a hand apart cut each other's clocks and windows in half
    (St. Louis Cathedral in New Orleans)."""
    h, tip = q.get("height") or 0, q.get("roof_height") or 0
    eave = h if tip > h else h - tip
    if q.get("min_height") or not h or max(h, tip) - eave < 4 or q.get("roof_shape") not in ("pyramidal", "cone", "dome", "onion"):
        return q
    for t, b in parts:
        top = t.get("height") or 0
        if t is not q and not (t.get("min_height") or 0) > .5 * top and abs(top - eave) < 1.5 and top < max(h, tip) - 3 and .8 * poly.area < b.area < 2.2 * poly.area and poly.intersection(b).area > .9 * poly.area:
            return {**q, "min_height": top - min(t.get("roof_height") or 0, 3)}
    return q


def from_parts(j, parts: list, guess: float) -> list[Mass]:
    """What the map's own three-dimensional parts say. `parts` is [(tags, outline)]."""
    out, lit, ground = [], [], j.ground
    parts = ringed(_sliced(parts))
    parts = [(_standing(q, poly, parts), poly) for q, poly in parts]
    total = j.tags.get("height") or guess
    tallest = max([q.get("height") or 0 for q, _ in parts] + [total])
    for q, poly in parts:
        h, lo = q.get("height"), q.get("min_height") or 0.0
        side = math.sqrt(poly.area)
        if h and h < (q.get("roof_height") or 0) < 3 * h and q.get("roof_shape") in ("pyramidal", "cone", "dome", "onion"):  # somebody wrote down how high its tip is: a spire of 48 m on 31 m of tower
            q = {**q, "height": q["roof_height"], "roof_height": q["roof_height"] - h}
            h = q["height"]
        if h is None:
            h = (q["num_floors"] * 3.4 if q.get("num_floors") else None)
        if h is None:
            h = total if poly.area > 0.3 * j.poly.area else min(total * 1.35, total + side * 2)
            told = [(t["height"], b.area, b.intersection(poly).area) for t, b in parts if t is not q and t.get("height") and b.distance(poly) < 1] if side > 12 else []
            _, long, wide = roofs.principal(poly)
            low = [t["height"] for t, b in parts if t is not q and t.get("height") and not t.get("min_height") and b.distance(poly) < .5] if side <= 12 and long > 2.5 * wide else []
            if low and sorted(low)[len(low) // 2] < 6:  # one landing of a flight of steps, all of which have told their height but it (a wall of 48 m stood before the Madeleine)
                h = sorted(low)[len(low) // 2]
            elif len(told) > 2 or told and any((t.get("height") or 0) >= .7 * total and b.area < poly.area for t, b in parts if t is not q):  # nobody has said how high it is, but all round it they have: it is no tower, it is one more roof among them (the kings' chapel in Seville stood 66 m high, a block without a window). Nor when the height of the whole is some tower's (Bayeux's transept stood 76 m high)
                on = [g for g, _, both in told if both > .3 * poly.area]
                rows = sorted((g, a) for g, a, _ in told)
                half = sum(a for _, a in rows) / 2
                h = .8 * min(on) if on else next(g for i, (g, _) in enumerate(rows) if sum(a for _, a in rows[:i + 1]) >= half)
            elif q.get("roof_shape") in ("dome", "onion") and 60 < poly.area < .8 * j.poly.area and compact(poly) > .7 and not told and not j.tags.get("height") and getattr(j, "laser", None) is None:
                h = max(h, total + 1.8 * math.sqrt(poly.area / math.pi))  # on a drum over the roof: Sant'Agnese's, as high as the walls, had lain in its roof like an egg in a cup
        if h - lo < 0.6 and poly.area < 12:
            continue  # a column's plinth; the column brings its own
        if poly.area < 0.5 and h > 8:
            out.append(flat(poly, ground + lo, ground + h, role="pole", tags=q))
            continue
        c = poly.centroid
        under = max((t["height"] - max(min(t.get("roof_height") or 0, 12) - 5, 0) for t, b in parts if t is not q and h - max(14, .6 * h) < (t.get("height") or 0) < h - .7 and t.get("height") and (t.get("min_height") or 0) < 6 and b.area > 8 * poly.area and b.distance(c) < 1 and b.intersection(poly).area > .55 * poly.area), default=None) if poly.area < 16 and lo < 1 else None
        if under is not None and q.get("roof_shape") in (None, "flat"):  # what comes out of a roof is a chimney, though the map draws it from the ground up (the Conciergerie wore a row of columns on its roof)
            out.append(flat(poly, ground + max(under - 6, 0), ground + h, tags=q))
            continue
        if under is not None:  # a dormer or a turret likewise begins at the roof: as a column in the wall only its capital looked out, like a row of bowls
            lo = max(under - 6, 0)
        elif poly.area < 14 and (h - lo) > 4.5 * side and compact(poly) > 0.7 and not (q.get("roof_height") or 0) > 1:
            out.append(flat(poly, q["ground"] if q.get("ground") is not None and lo < 1 else ground + lo, ground + h, role="column", tags=q))
            continue
        shape, rise = q.get("roof_shape"), q.get("roof_height")
        if shape == "onion" and j.tags.get("cc") in ("FR", "ES"):  # a word for the pointed hat of a castle's tower there: nobody builds onions (nor in Burgos)
            shape = "cone"
        if shape == "hipped" and (rise or 0) > 1.3 * side and compact(poly) > .5:
            shape = "pyramidal"  # (a spire, whatever they called it: Bayeux's ended in ridges)
        r = math.sqrt(poly.area / math.pi)
        ang, L, W = roofs.principal(poly)
        if rise is None:
            rise = {"dome": min(r, h - lo), "onion": min(2.2 * r, 0.6 * (h - lo)), "pyramidal": min(0.9 * side, 0.45 * (h - lo)), "cone": min(1.2 * r, 0.5 * (h - lo)), "gabled": min(0.35 * W, 0.45 * (h - lo)),
                    "hipped": min(0.3 * W, 0.5 * (h - lo)), "skillion": min(0.25 * W, 0.4 * (h - lo)), "gambrel": 0.35 * W, "half_hipped": 0.35 * W, "round": W / 2, "mansard": 3.0}.get(shape, 0.0)
        rise = min(rise, h - lo)
        foot = ground + lo if lo > 0.3 else j.base - 0.4
        eave, top = ground + h - rise, ground + h
        k = dict(tags=q)
        if q.get("roof_direction") is not None and shape in ("gabled", "hipped", "round", "gambrel", "half_hipped"):
            ang = math.radians(q["roof_direction"])  # it falls that way, so the ridge runs across
        elif q.get("roof_orientation") == "across":
            ang += math.pi / 2
        if shape in ("dome", "onion", "cone") and compact(poly) > 0.7 and under is None:
            m = Mass(poly, foot, eave, [(0, 0, eave)], role="tower" if lo < 1 and side < 15 and h - lo > 2.2 * side else "drum", cap=shape, rise=rise, **k)  # (what stands on the ground and is slim is a tower, and no drum under a dome)
        elif shape in ("pyramidal", "cone", "dome") and compact(poly) > 0.5:
            m = hip(poly, foot, eave, 0, rise, apex=True, **k)
            m.rise = rise
        elif shape in ("gabled", "round", "gambrel", "half_hipped", "saltbox"):
            m = gable(poly, foot, eave, rise, ang, **k)
        elif shape in ("hipped", "pyramidal", "mansard"):
            m = hip(poly, foot, eave, 2.2 if shape == "mansard" else 2 * rise / max(W, 1), rise, **k)
        elif shape == "skillion" or shape == "lean_to":
            deg = q.get("roof_direction")
            if deg is not None:
                n = (math.sin(math.radians(deg)), -math.cos(math.radians(deg)))
            else:  # away from the middle of the building
                c, b = poly.centroid, j.poly.centroid
                v = np.array([c.x - b.x, c.y - b.y])
                a = [np.array([math.cos(ang + t), math.sin(ang + t)]) for t in (0, math.pi / 2, math.pi, -math.pi / 2)]
                n = tuple(max(a, key=lambda e: float(e @ v)))
            m = shed(poly, foot, eave, rise, n, **k)
        else:
            m = flat(poly, foot, top, **k)
        # a little dome over a great one is its lantern's roof, whatever the map leaves open under it
        if m.role == "drum" and poly.area < 60 and (below := [t.get("height") or 0 for t, b in parts if t.get("roof_shape") in ("dome", "onion") and b.area > 3 * poly.area and b.contains(poly.centroid) and (t.get("height") or 0) <= lo + 1]):
            if lo - max(below) < 10:
                m.role, m.foot = "lantern", ground + max(below)
                lit.append(m)
        if q.get("stage"):
            m.role = "tower"
        # what part it plays: slim and higher than what is round it, a tower; round on top of others, a drum
        if m.role == "body":
            slim = (h - lo) / max(side, 0.5)
            if lo > 0.55 * h and lo > 9 and compact(poly) > 0.8 and slim > 0.9 and side < 14 and any((t.get("roof_shape") in ("dome", "onion")) and g.area > 3 * poly.area and g.contains(poly.centroid) for t, g in parts):
                m.role = "lantern"
            elif (side < 15 or side < 24 and slim > 4) and slim > 1.9 and compact(poly) > 0.62 and h > 0.42 * tallest and not any(t is not q and g.area > 1.5 * poly.area and (t.get("height") or 0) > h - 1 and g.distance(poly) < 0.5 and (t.get("min_height") or 0) < h - 5 for t, g in parts):
                m.role = "tower"
            elif rounded(poly) and lo > 2 and m.kind != FLAT:
                m.role = "drum"
            elif lo > 2.5 and h - lo - rise < 5.5 and m.kind == FLAT:
                m.role = "deck"
        out.append(m)
    for m in out:  # a stage of a tower that carries the next one, or the drum of an onion, is no tower that wants a cap
        if m.role == "tower":
            c = m.poly.centroid
            m.tags = {**m.tags, "carries": any(q is not m and q.role != "pole" and abs(q.foot - m.eave) < 1.2 + (m.peak - m.eave) and q.peak > m.peak + 1 and q.poly.area > .2 * m.poly.area and q.poly.distance(c) < .3 * math.sqrt(m.poly.area) for q in out)}
    # ribs and rows of small windows that a mapper laid across a great dome from side to side are no walls (Copenhagen's Marble Church wore a crown of them)
    for d in [m for m in out if m.role == "drum" and m.cap and m.poly.area > 300]:
        ring = d.poly.buffer(1.0)
        out = [m for m in out if m is d or not (m.role == "body" and m.foot < ground + 1 and m.poly.area < .12 * d.poly.area and d.eave < m.peak < d.peak + .3 and ring.contains(m.poly))]
    # posts in a row that carry something are columns, however thin the map draws them (St Paul's front had stood open like a barn)
    thin = [m for m in out if m.role == "pole" and m.poly.area > .12 and m.foot < ground + 1 and 8 < m.eave - ground < 40]
    thin += [m for m in out if m.role == "body" and m.kind == FLAT and .3 < m.poly.area < 4 and m.foot < ground + 1 and 8 < m.eave - ground < 40 and m.poly.area > .7 * shapely.oriented_envelope(m.poly).area and m.poly.length < 5 * math.sqrt(m.poly.area)]
    row = thin + [m for m in out if m.role == "column" and m.foot < ground + 1]
    for m in thin:
        if sum(abs(q.eave - m.eave) < .6 and q.poly.distance(m.poly) < 14 for q in row) > 3 and any(q.role not in ("pole", "column") and -1.6 < q.foot - m.eave < 1.6 and q.poly.distance(m.poly) < 1 for q in out):
            m.role = "column"
    for m in [m for m in row if m.role == "column"]:  # one drawn from the ground up through the floor of an upper porch is two, one over the other
        floor = max((q for q in out if q.role in ("body", "deck") and q.kind == FLAT and q.foot > ground + 6 and q.peak < m.eave - 6 and q.poly.distance(m.poly.centroid) < .3), key=lambda q: q.peak, default=None)
        if floor is not None:
            out.append(flat(m.poly, m.foot, floor.foot, role="column", tags=m.tags))
            m.foot = floor.peak
    for m in [m for m in out if m.role == "column" and m.foot < ground + 1]:  # and it stands on the platform of the porch, not in it
        m.foot = max((q.peak for q in out if q.kind == FLAT and q.role in ("body", "deck") and q.foot < ground + 1 and ground + .8 < q.peak < min(ground + 5, m.eave - 5) and q.poly.distance(m.poly.centroid) < .3), default=m.foot)
    for m in lit:  # and the thin posts round it are its columns, not crosses
        round_ = [q for q in out if q.role == "pole" and q.poly.distance(m.poly) < 1]
        out = [q for q in out if len(round_) < 4 or not any(q is t for t in round_)]
    # what of the outline no part stands on is a plain body
    grounded = [m.poly.buffer(0.3) for m in out if m.foot < ground + 1 and m.role != "column"]
    decks = [m.poly.buffer(0.3) for m in out if m.role == "deck" or m.foot >= ground + 1]
    rest = j.poly.difference(shapely.unary_union(grounded + (decks if any(m.role == "column" for m in out) else [])))
    if rest.area > 0.2 * j.poly.area:
        lows = [m.foot - ground for m in out if m.foot > ground + 2]
        h = min(min(lows, default=99), guess if not j.tags.get("height") else min(j.tags["height"], guess))
        slim = [q["height"] for q, b in parts if q.get("height") and b.area < .06 * j.poly.area]
        if slim and max(slim) > .7 * h and (body := max(((b.area, q["height"]) for q, b in parts if q.get("height")), default=(0, 0)))[0] > .2 * j.poly.area and body[1] < .5 * h:
            h = .8 * body[1]  # the height of the whole is that of its towers, and what nobody drew lies lower than the nave (Bayeux was a block of 65 m)
        for p in roofs._parts(shapely.make_valid(rest.buffer(-0.2, join_style="mitre").buffer(0.2, join_style="mitre")) if not grounded else rest.buffer(-0.4, join_style="mitre").buffer(0.4, join_style="mitre"), 10):
            p = j.poly if not grounded else max(roofs._parts(shapely.make_valid(p.buffer(.7, join_style="mitre").intersection(j.poly)), 10), key=lambda q: q.area, default=p)  # (into the wall beside it: one saw daylight between a church's aisles and its towers in New Orleans)
            if grounded and p.area < 60 and p.length > 24 and p.area < 1.25 * p.length and len(p.exterior.coords) > 9 and getattr(j.tags.get("look"), "buttress", False):
                continue  # a strip of porches and piers along a wall that has been drawn: the wall gets its own (westfront.py)
            if slim and p.area > 250 and len(p.exterior.coords) > 24 and getattr(j.tags.get("look"), "buttress", False):  # an outline that goes round every buttress, as in churches.plan (but where its towers are not drawn, the piers of the front are all that tells its bays: Orleans)
                q = p.buffer(-1.9, join_style="mitre").buffer(3.9, join_style="mitre").buffer(-2.0, join_style="mitre").simplify(.35)
                p = q if q.geom_type == "Polygon" and q.is_valid and .8 * p.area < q.area < 1.25 * p.area else p
            ang, L, W = roofs.principal(p)
            if p.area > .8 * p.minimum_rotated_rectangle.area:
                out.append(gable(p, j.base - 0.4, ground + max(h * 0.72, 3), min(0.4 * W, 5.0), ang))
            else:  # one ridge over an outline that turns would leave every wall another height, with eaves that slope
                out.append(flat(p, j.base - 0.4, ground + max(h * 0.86, 3)))
            if not grounded:
                break
    return out


# ------------------------------------------------------------------------------------------------ walls

@dataclass
class Side:
    """One stretch of wall and how much of it shows."""
    a: tuple
    d: tuple
    L: float
    low: float  # above this all of it shows
    eave: float
    peak: float
    party: bool
    face: int
    i: int


def outline_edges(j):
    E = []
    for r in rings(j.poly):
        d = np.roll(r, -1, 0) - r
        L = np.hypot(d[:, 0], d[:, 1])
        E.append((r, d / np.maximum(L, 1e-9)[:, None], L))
    return tuple(np.concatenate([e[i] for e in E]) for i in range(3))


def sides(j, all_: list[Mass], m: Mass, E=None, draw=None, kind=o.BLANK) -> list[Side]:
    """Walk a mass's walls. `draw` puts the plain wall in the mesh; the dressing is up to who asked."""
    out = []
    E = outline_edges(j) if E is None else E
    info = j.edges if j.edges is not None and len(j.edges) == len(E[2]) else None
    solid = [q for q in all_ if q is not m and q.role not in ("column", "pole")]
    for ring in rings(m.poly):
        n = len(ring)
        for i in range(n):
            p, q = ring[i], ring[(i + 1) % n]
            L = math.hypot(*(q - p))
            if L < 0.05:
                continue
            d = (q - p) / L
            ts = B._breaks(tuple(p), tuple(q), m.block.planes) if not m.cap else [0.0, 1.0]
            pts = [p + (q - p) * t for t in ts]
            ys = [float(m.top(*s)) for s in pts]
            lows = []
            for t in (0.06, 0.3, 0.5, 0.7, 0.94):
                s = p + (q - p) * t + np.array([-d[1], d[0]]) * 0.35
                k = [float(g.top(*s)) for g in solid if g.foot < max(m.foot, j.ground) + 1.5 and shapely.contains_xy(g.poly, *s)]
                lows.append(max(k, default=-1e9))
            least, most = max(min(lows), m.foot), max(max(lows), m.foot)
            if least >= max(ys) - 0.02:
                continue
            k = B._match(tuple(p), tuple(q), E)
            face, beside = (int(info[k][0]), float(info[k][1])) if k >= 0 and info is not None else (B.SIDE, -1e9)
            if k < 0 and info is not None and (k := B._match(tuple(p), tuple(q), E, 2.5)) >= 0:  # a mapped part drawn a little off its building
                face = int(info[k][0])
            party = beside > min(ys) - 2.0
            if draw:
                for a in range(len(ts) - 1):
                    draw.upright(pts[a], pts[a + 1], least - (0.2 if least > m.foot else 0), ys[a], ys[a + 1], kind, u0=ts[a] * L)
            out.append(Side(tuple(p), tuple(d), L, max(most, j.ground if m.foot < j.ground + 1 else m.foot, beside if beside > -1e8 and not party else -1e9), min(ys[0], ys[-1]), max(ys), party, face, i))
    return out


def windows(M, s: Side, y0: float, y1: float, n: int, w: float, h: float, foot: float, arch: int, kind=o.WALL, over=None, lift=0.02):
    """Lay a strip of wall with a row of n windows on a side, between y0 and y1; each w by h, its foot `foot` above y0. The strip
    stands a hair in front of the plain wall."""
    if n < 1 or y1 - y0 < 1:
        return
    a, b = o.at(s.a, s.d, 0, lift), o.at(s.a, s.d, s.L, lift)
    r = M.row(0, s.L, y0, y0, y1 - y0, 1, n, B.FRONT, -1, 0, 0, own(w, h, foot, arch), a[0], a[1], s.d[0], s.d[1])
    M.upright(a, b, y0, y1, y1, kind, r)


def own(w: float, h: float, foot: float, arch: int) -> float:
    """A wall's own windows, packed in the number that ordinary walls keep their shops in, below zero. facade.ts unpacks it."""
    q = [min(511, max(1, round(w * 20))), min(511, max(1, round(h * 20))), min(15, max(0, round(foot * 4)))]
    return -float(q[0] + 512 * q[1] + 262144 * q[2] + 4194304 * arch)


def roof(j, M, m: Mass, eaves: float, near=True, party=()):
    """Its planes, with eaves and the boards under them."""
    if m.cap:
        return
    if m.kind == roofs.SHED and math.hypot(*m.planes[0][:2]) > 1.2 and m.poly.area < 150:  # steeper than any tile would lie: the back of a buttress, of the wall's own stuff
        for t in roofs.triangles(m.poly):
            a, b, c = m.planes[0]
            q = [(x, a * x + b * z + c, z) for x, z in t]
            n = np.array([-a, 1.0, -b]) / math.sqrt(a * a + b * b + 1)
            M.face(q if np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[0])) @ n > 0 else q[::-1], tuple(n), o.BLANK)
        return
    if m.kind == roofs.HIP and m.tags.get("roof_shape") == "pyramidal" and m.eave < j.ground + 1 and m.peak > j.ground + 8:  # nor is one that rises from the ground to the eaves: the Archangel's cathedral leans on it
        ring, c = rings(m.poly)[0], m.poly.representative_point()
        for a, b in zip(ring, np.roll(ring, -1, 0)):
            q = [(a[0], j.base - .4, a[1]), (b[0], j.base - .4, b[1]), (c.x, m.peak, c.y)]
            n = np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[0]))
            n = n / max(np.linalg.norm(n), 1e-6)
            M.face(q if n[1] > 0 else [q[1], q[0], q[2]], tuple(n if n[1] > 0 else -n), o.BLANK)
        return
    loops = rings(m.poly)
    e = [[0.0 if (r, i) in party or not near else eaves for i in range(len(ring))] for r, ring in enumerate(loops)]
    B._roof(j, M, m.block, loops, e, 0.0, near)


def soffit(M, m: Mass, kind=o.TRIM):
    """The underside of what does not reach the ground."""
    for t in roofs.triangles(m.poly):
        a = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[2][0] - t[0][0]) * (t[1][1] - t[0][1])
        t = t if a > 0 else t[::-1]
        M.face([(x, m.foot, z) for x, z in t], (0.0, -1.0, 0.0), kind)
