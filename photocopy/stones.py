"""Which rock a place's cliffs are made of, and lending it to the world out of the library (library/make/stone.py).

What was measured of a cliff ends at some size: a metre, or the pixel of a photo. Finer than that, the viewer draws the kind of rock it
is (viewer/src/grain.ts). Which that is, a geological map says in broad terms, as the fact `rock` (dossier.py), and the colour from above and
whether the slope lies in beds choose among what the map allows."""

from __future__ import annotations

import math
import re

import numpy as np
from . import nd as ndimage

from . import library
from .almanac.rock import BEDS
from .sources import climate

PACK = "stone"
KINDS = ("granite", "limestone", "karst", "sandstone", "basalt", "gneiss", "slate", "turbidite", "conglomerate", "tuff", "chalk")


def named(words: str) -> str | None:
    """The kind that a geological map's words for a rock mean: the longest word of ours that is in them."""
    said = words.lower()
    best = max(((len(q), k["id"]) for k in library.surfaces(PACK)["kinds"] for q in k["for"] if q in said), default=None)
    return best and best[1]


def suits(colour, bedded: float, hue: float = 1.) -> dict[str, float]:
    """How well each kind's own cliffs go with what is seen from above: `colour` in linear light, `bedded` from 0, massive, to 1, in level beds.
    `hue` is how far its hue tells one kind from another."""
    def told(q):
        r, g, b = (max(float(v), 1e-3) for v in q)
        return np.array([math.log(.21 * r + .72 * g + .07 * b) * .5, math.log(r / b) * hue, math.log(g / r) * 1.5 * hue])  # light, which soil and wet change most, then hue
    # what is as dark as this is seen in the shade, or through trees and wet: that makes any stone dark and gray, and none pale (the sandstone of the Blue Mountains was slate)
    told_by = .2 + .8 * float(np.interp(np.dot([.21, .72, .07], colour), [.06, .14], [0, 1]))
    at, out = told(colour), {}
    for k in library.surfaces(PACK)["kinds"]:
        off = at - told(k["colour"])
        if off[0] < 0:
            off *= told_by
        out[k["id"]] = float(np.exp(-(off @ off) / .22) * (1 - .6 * abs(BEDS[k["id"]] - bedded))) + .02
    return out


def _relief(w) -> float:
    """Metres from the low ground to the high ground within six kilometres."""
    if not getattr(w, "ground", None) or not getattr(w, "grids", None):
        return 1e4
    at = min((q for q in range(len(w.grids)) if w.grids[q].half >= 4000), default=len(w.grids) - 1)
    g, h = w.grids[at], w.ground[at]
    k = max(0, int((g.half - 6000) / g.cell))
    h = h[k:h.shape[0] - k, k:h.shape[1] - k]
    h = h[h + w.origin_elevation > .5]
    return float(np.subtract(*np.percentile(h[::7], [97, 3]))) if h.size > 500 else 1e4


def scores(w, colour, bedded: float) -> dict[str, float]:
    """How likely each kind is here, adding up to one: what a map or somebody says of the place (the fact `rock`), weighed by what is seen from above."""
    # (in a desert every rock wears the same rust, grey limestone and all)
    wet = w.fact("climate.wet")
    told, seen = w.fact("rock"), suits(colour, bedded, float(np.clip((wet.value - .1) / .1, .3, 1)) if wet else 1.)
    if told and told.how == "told" and told.value in KINDS:
        return {k: float(k == told.value) for k in KINDS}
    maps = (told and told.shares) or {}
    if maps.get("chalk", 0) > .5:  # where the map has chalk the eye above has no say: it sees the wall's shade and the wet strand at its foot, and calls it slate
        seen = {**seen, "chalk": max(seen.values())}
    if maps.get("karst") and maps.get("limestone"):  # the world's map can't tell them apart, but the land can: hard limestone stands up in mountains, marl is worn down to a plain
        both, low = maps["karst"] + maps["limestone"], float(np.interp(_relief(w), [180, 450], [1, 0]))
        hard = maps["karst"] / both * (1 - .8 * low)
        maps = {**maps, "karst": both * hard, "limestone": both * (1 - hard)}
    score = {k: seen[k] * (maps.get(k, 0) + .03) for k in KINDS}
    if w.data.get("column"):  # a stair of flat beds miles wide (column.py): limestone that stands in one mass, as karst does, doesn't wear into one
        score["karst"] *= .25
    total = sum(score.values())
    return {k: v / total for k, v in score.items()}


def usual(w, colour, bedded: float) -> np.ndarray:
    """The colour of the kinds of rock it can be, each by how likely it is. A wall is a sliver from above, and grass, dust and glare are most of what is seen there."""
    score = scores(w, colour, bedded)
    return np.exp(sum(score[k["id"]] * np.log(np.maximum(k["colour"], 1e-3)) for k in library.surfaces(PACK)["kinds"]))


def choose(w) -> tuple[str, str, str, str]:
    """The kind, and for the receipt how it is known, where from, and more of it."""
    told, seen = w.fact("rock"), w.data.get("rock_seen")
    if seen is None:
        seen = np.median(np.concatenate([t[2][:: max(1, len(t[2]) // 500)] for t in w.data["cliffs"]]), 0)
    score = scores(w, seen, w.data["rock"].bedded)
    first, second = sorted(score, key=score.get, reverse=True)[:2]
    if told and told.how == "told" and told.value == first:
        return first, "surveyed", told.source, told.detail
    by = "colour from above, and how the slope is stepped"
    return first, "inferred", f"{told.source}, {by}" if told else by, f"{score[first]:.0%} sure; else {second}"


# What each kind of rock is like inside, which decides how it looks however a surface cuts it: a wall across the beds is a stack of courses, a hillside along them a stair of ledges
# (viewer/src/body.ts). `bed`: metres its beds are thick on the whole; `turns`: how unlike one bed is to the next, 0 to 1, hard ones standing out and soft ones worn back; `apart`: how many
# times as far apart as its beds are thick the joints stand; `gapes`: how wide water has opened them, 0 to 1; `worn`: how round its edges go, 0 to 1; `dips`: how far its beds lie from level,
# in degrees, where nobody has said; `sheets`: beds are none, but as it is unloaded it splits in shells along its own surface. From geology textbooks' common ranges, not measured at a place.
NATURES = {
    "limestone": dict(bed=.35, turns=.6, apart=1.7, gapes=.5, worn=.5, dips=10),
    "karst": dict(bed=.8, turns=.25, apart=1.6, gapes=1., worn=.35, dips=8),
    "sandstone": dict(bed=.5, turns=.35, apart=3., gapes=.4, worn=.6, dips=5),
    "slate": dict(bed=.12, turns=.4, apart=4., gapes=.3, worn=.1, dips=50),
    "turbidite": dict(bed=.22, turns=.9, apart=1.5, gapes=.5, worn=.2, dips=22),
    "tuff": dict(bed=1.5, turns=.2, apart=3., gapes=.3, worn=.9, dips=5),
    "chalk": dict(bed=.6, turns=.25, apart=1.1, gapes=.35, worn=.6, dips=4),
    "conglomerate": dict(bed=1.6, turns=.3, apart=2.5, gapes=.3, worn=.9, dips=8),
    "basalt": dict(bed=3.2, turns=.3, apart=.35, gapes=.5, worn=.35, dips=3),
    "gneiss": dict(bed=.9, turns=.3, apart=2.2, gapes=.4, worn=.7, dips=24, sheets=.6),
    "granite": dict(bed=1.8, turns=.1, apart=2.4, gapes=.4, worn=.8, dips=0, sheets=1.),
}


FOLDED = re.compile(r"schist|phyllit|slate|gneiss|metamorph|metased|turbidit|flysch|orogen", re.I)


def nature(kind: str, lie=None, dip=None, wet: float = .4, seed: int = 0, folded: bool = True) -> dict:
    """The inside of the rock of a place (`NATURES`), with `pole`, the way the tops of its beds look: as somebody has seen it (`lie`), as the land's own ledges lie, where it is stepped (`dip`, the metres
    they fall by for one to the east and one to the south), or else leaning as such rock mostly does, whichever way: mud that was only
    pressed to shale lies as it was laid, and where it was `folded` on its way to slate its leaves stand on edge. `wet`, the share of days with rain: water opens the joints of what it dissolves."""
    n = dict(NATURES[kind])
    dips = math.radians(n.pop("dips") if folded else min(n.pop("dips"), 6))
    if lie:
        pole = lie
    elif dip and math.hypot(*dip) > .02:
        pole = (dip[0], 1., dip[1])
    else:
        way = seed * 2.39996  # (the golden angle: places near one another in number are not alike)
        pole = (math.sin(dips) * math.cos(way), math.cos(dips), math.sin(dips) * math.sin(way))
    long = math.hypot(*pole)
    if kind in ("limestone", "karst", "chalk"):
        n["gapes"] = round(n["gapes"] * float(np.interp(wet, [.1, .4], [.4, 1])), 3)
    return n | dict(pole=[round(float(q) / long, 4) for q in pole])


MOSS = ((.044, .062, .013), (.098, .082, .021))  # wet, and dried on top, in linear light
SUMMER = ((.040, .066, .012), (.078, .088, .020))  # once it has grown, and grass and herbs with it


SHEER = ("granite", "gneiss")  # without beds: their great walls have no ledge every few metres for green to hold on to


BRUSH = ((.019, .035, .012), (.044, .058, .020))  # bushes, ferns and young trees, which root on the walls of a wooded mountain as moss and turf do on a bare one


def wooded(w) -> float:
    """How far, 0 to 1, the country round the cliffs is forest."""
    data, near, all_ = getattr(w, "data", {}), 0, 0
    for r in (0, 1):
        face, cover = (data.get("cliff") or {}).get(r), (data.get("covers") or [None] * 2)[r]
        if face is None or cover is None or face.shape != cover.shape or not face.any():
            continue
        about = ndimage.binary_dilation(face[::4, ::4], iterations=max(1, round(120 / w.grids[r].cell / 4))) & ~np.isin(cover[::4, ::4], (50, 80))
        near, all_ = near + (cover[::4, ::4][about] == 10).sum() * w.grids[r].cell**2, all_ + about.sum() * w.grids[r].cell**2
    return float(np.interp(near / all_, [.35, .7], [0, 1])) if all_ else 0.


def mossy(w) -> tuple:
    """What grows on a wall is brown when the cold ends, and green from early summer until the cold comes back; in a forest it is brush, and dark."""
    now = climate.months(w.frame.lat, w.frame.lon, w.origin_elevation)["warm"][w.when.month - 1]
    green = float(np.interp(now, [3, 9], [0, 1]))
    dark = wooded(w)
    return tuple(tuple(round((a + (b - a) * green) * (1 - dark) + c * dark, 4) for a, b, c in zip(p, q, t)) for p, q, t in zip(MOSS, SUMMER, BRUSH))


def _salt(w) -> float:
    """How much of the cliffs, from 0 to 1, stands within the sea's spray: next to nothing green lives on such a face, however much it rains."""
    data = getattr(w, "data", {})
    sea, face = (data.get(q) or {} for q in ("sea", "cliff"))
    sea, face = sea.get(0), face[0] if len(face) else None
    if sea is None or face is None or not sea.any() or not face.any():
        return 0.
    near = ndimage.distance_transform_edt(~sea) * w.grids[0].cell < 120
    if near.shape != face.shape:
        near = near[::2, ::2][:face.shape[0], :face.shape[1]]
    return float(np.interp(near[face].mean(), [.3, .8], [0, 1]))


def grown(w) -> float:
    """How much of a wall moss and turf cover, from 0 to 1: they need rain on most days, and summers that are not hot. Where faces are
    broad enough for the satellite to have seen how green they are, there is no more of it than that: a wet mountain may be bare all the same."""
    wet, warm = w.fact("climate.wet"), w.fact("climate.warm")
    if not wet or not warm:
        return 0.
    can = float(np.clip((wet.value - .34) / .26, 0, 1) * np.interp(warm.value, [-6, 0, 14, 20], [0, 1, 1, .5]))
    can *= 1 - .85 * _salt(w)
    if getattr(w, "data", {}).get("pillars"):  # sheer sandstone, dry a day after the rain: pines on its ledges, and hardly any moss
        can = min(can, .1)
    return round(min(can, max(getattr(w, "data", {}).get("rock_grown", 1.), .15)), 2)  # (what sits in the seams is not seen from above)


def lend(w, doc: dict, out) -> int:
    """Write the place's rock into a world that has cliffs. Gives its size in bytes."""
    if not doc.get("cliffs"):
        return 0
    kind, how, source, more = choose(w)
    lent, size = library.lend_surfaces(PACK, [kind], out)
    doc.setdefault("materials", dict(steep=lent["steep"], list=[]))["list"] += lent["list"]
    doc["cliffs"]["kind"] = kind
    wet, told = w.fact("climate.wet"), w.fact("rock")
    doc["cliffs"]["nature"] = nature(kind, doc["cliffs"].get("lie"), doc["cliffs"].get("dip") if doc["cliffs"].get("bedded", 0) > .5 else None, wet.value if wet else .4, int(abs(w.frame.lat * 97 + w.frame.lon * 61)), told is None or not told.detail or bool(FOLDED.search(told.detail)))
    if (much := grown(w)) > .05:
        moss, little = library.lend_surfaces("growth", ["moss"], out)
        doc["materials"]["list"] += moss["list"]
        doc["cliffs"]["coat"] = dict(kind="moss", much=much, colours=mossy(w), sheer=int(kind in SHEER))
        size += little
        w.note("moss on the rock", "inferred", w.fact("climate.wet").source, f"it rains or snows on {w.fact('climate.wet').value:.0%} of days here; which ledges it sits on is drawn")
    elif w.data.get("matted") and any(q["id"] == "turf" for q in doc["materials"]["list"]):  # dry grass and scrub over the brink: cliffs.matted
        doc["cliffs"]["coat"] = dict(kind="turf", much=.7, colours=[[.050, .052, .024], [.172, .140, .080]], painted=True)
        w.note("dry grass on the cliffs", "inferred", w.fact("climate.wet").source if w.fact("climate.wet") else "how green the land about them is", "how far it comes down from the brink, and what is grass and what scrub")
    w.note("kind of rock", how, source, "; ".join(q for q in (f"{lent['list'][0]['name']}: how it breaks, how thick its beds are and what it is like close by come from the library, not from this place", more) if q))
    return size
