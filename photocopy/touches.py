"""Small corrections by somebody who has looked: plain files in WORLD/touches/ that are laid over every build of the world.

The program guesses a whole place in minutes, and most of it holds. What it gets wrong an agent sees at a glance: the lane is cobbled,
the houses are lime-washed, that tree fell years ago. Each such thing is a line in a JSON file, a list of any of these:

    {"fact": "house.wall", "value": {"plaster": 0.8, "brick": 0.2}, "why": "six of eight fronts in the photo"}
    {"road": "Rua das Flores", "surface": "stones", "width": 5.5}      a street by its name, or "LAT,LON" for the one nearest
    {"road": "Palace Avenue", "surface": "bricks", "colour": "#8a4a3a"}    bricks are red if no colour is told; stones have one too
    {"road": "LAT,LON", "within": 20, "width": 9.3, "parking": "none"}    a stretch of it: 20 m up and down the street from there
    {"road": "LAT,LON", "block": true, "lanes": 2, "parking": {"north": "angled", "south": "parallel"}}    one block of it, between two crossings
    {"road": "Kirkwood Avenue", "wires": false}                        no poles and wires along it
    {"house": "LAT,LON", "wall": "#c99c58", "floor": 3.2}              one house; the words are those of houses.py
    {"patch": "LAT,LON", "line": [[0, 0], [12, 0], [12, 9]], "laid": "bricks", "colour": "#8a4a3a"}    a stretch of it, by its corners in metres east and south;
                                                                       "along": 90 is the way the long side of its bricks or slabs runs, by the compass
    {"plant": "Quercus robur", "at": "LAT,LON", "height": 14}          a tree
    {"plant": "Carduus nutans", "at": "LAT,LON", "height": 1.2}        or a flower or a bush, by its Latin or its common name (flora_plants.py)
    {"plant": "musk thistle", "top": [0.51, 0.69], "away": 1.8, "photo": "gate"}    one that a photo shows close by: where its top is in it, and how far off
    {"grove": {"Ulmus pumila": 0.6, "Picea pungens": 0.4}, "at": "LAT,LON", "within": 30, "count": 24, "height": [9, 15]}    a park or a row of trees at once, in
                                                                       place of those that grew there: within so many metres, or in a "line" round it as for a patch; "keep": true leaves the old ones
    {"plant": "Picea engelmannii", "top": [0.21, 0.61], "away": 100, "crown": 9, "photo": "adams"}    a tree the same way: how tall it is follows from the ground there
    {"clear": "trees", "at": "LAT,LON", "within": 12}                  what grows there is taken away
    {"clear": "lamps", "at": "LAT,LON", "within": 6}                   the street lamps the program guessed there, or the map marks; told ones stay
    {"gathering": "the cup final", "at": "LAT,LON", "from": "19:30", "to": "22:15", "people": 8000}    what filled the square that day (gatherings.py)
    {"footfall": 6000, "at": "LAT,LON", "to": "LAT,LON", "within": 30, "clock": "shops"}    a street or square with a crowd every day: people in its busiest hour (crush.py)
    {"thing": "the clock tower", "at": "LAT,LON", "turn": 12, "instead": true, "parts": [...]}    what the program has no way to make, told in parts (things.py)
    {"story": "Ansel Adams was thrown to the ground here by the earthquake of 1906.", "at": "LAT,LON", "title": "A broken nose"}    something true that whoever comes by is told
    {"logs": [[[0.31, 0.62], [0.42, 0.60]]], "photo": "gate", "foot": [[0.30, 0.67], [0.43, 0.66]], "wide": 0.11}

A place on the map is only as good as the spot the photo was found to be taken from, half a metre or so, and that is half the frame for a flower at
arm's length: so what stands right in front of a photo is told by the photo. "top" is across and down WORLD/photo-gate.webp, from 0 to 1.

The last is for rails and posts in your photo that were not found: for each log its two ends, across and down WORLD/photo-gate.webp from 0 to 1, and
if it is not like the rest how thick it is, in metres. "foot" is where the fence meets the ground, a few points along it; without it a log hangs
between the posts it meets, or its lower end stands on the ground. They become round wood with the photo's own grain (sticks.py).

A correction to a fact (dossier.py lists their names) reaches everything built from it: say it there rather than house by house. The
strongest word on houses is which kinds stand here, by their names in facades.FAMILIES:

    {"fact": "house.family", "value": {"newari house": 0.9, "painted concrete": 0.1}, "why": "brick and carved wood in every photo"}
    {"fact": "beds", "value": [76, 315]}         how the rock's layers stand where they were folded: degrees from level, and the bearing they go down to
    {"fact": "rock.colour", "value": "#9a7060"}  the cliffs' own colour in plain daylight, where the pictures from above show only dust and shade
    {"fact": "rock.beds", "value": 0.3}          from 0, one mass, to 1, plain layers
    {"fact": "house.stoops", "value": 0}         the share of houses with steps up to the door from the street
    {"fact": "house.plot", "value": 4.5}          metres of street to a house, where the map draws a whole row as one outline

"why" is kept for whoever comes after. What could not be understood is said back in words and does no harm.
"""

from __future__ import annotations

import json
import math
import re
from copy import copy
from pathlib import Path

import numpy as np
import shapely
from shapely.ops import substring

from . import almanac, dossier

CLEAR = ("trees", "lamps")  # what can be taken away
KINDS = ("fact", "road", "patch", "house", "lamps", "grove", "plant", "clear", "thing", "gathering", "footfall", "logs", "story")
STORY = 300  # letters
ROAD = {**{k: k for k in ("paved", "gravel")}, "stones": "paving_stones", "setts": "sett", "cobbles": "unhewn_cobblestone", "bricks": "bricks", "concrete": "concrete_plates", "asphalt": "paved", "earth": "dirt", "unpaved": "unpaved"}
PARKING = {"parallel": "park", "angled": "angled", "square": "square", "none": None}  # how cars stand at a kerb, and what lanes.py calls it
SIDES = {"north": (0, -1), "east": (1, 0), "south": (0, 1), "west": (-1, 0)}
LAMPS = ("acorn", "globe", "twin", "saucer", "crook", "column", "candelabrum", "slim")  # what stands along footpaths and in parks (viewer/src/props.ts)
GROUND = ("bricks", "herringbone", "stone", "sett", "concrete", "asphalt", "gravel", "dirt", "sand", "grass", "rock", "water")  # as mappers call them; "rock" is the living rock, bare, "water" is a pool or a canal with built edges, in the place of what the map draws there


def read(folder: Path) -> tuple[list[dict], list[str]]:
    """Every touch in a folder, by the name of its file; and what could not be read."""
    out, wrong = [], []
    for p in sorted(Path(folder).glob("*.json")):
        try:
            q = json.loads(p.read_text())
        except (OSError, ValueError) as e:
            wrong.append(f"{p.name}: {e}")
            continue
        for t in q if isinstance(q, list) else [q]:
            if isinstance(t, dict) and sum(k in t for k in KINDS) == 1:
                out.append(t)
            else:
                wrong.append(f"{p.name}: a touch has one of {', '.join(KINDS)}: {json.dumps(t)[:80]}")
    return out, wrong


def _at(w, said) -> tuple[float, float]:
    lat, lon = (float(v) for v in (said.split(",") if isinstance(said, str) else said))
    x, z = w.frame.xz(lat, lon)
    return float(x), float(z)


def _complain(w, text: str) -> None:
    w.data.setdefault("touches_wrong", []).append(text)


def _known(name: str) -> tuple | None:
    """The choices a fact is told in, or none where any will do."""
    part, _, rest = name.partition(".")
    if part in almanac.HOMES and rest == "family":
        from . import facades
        return tuple(facades.FAMILIES)
    if part in almanac.HOMES:
        return almanac.TABLES.get(rest, ((), None))[1]
    if part == "road":
        return almanac.TABLES.get(rest.partition(".")[2], ((), None))[1]
    return None


def stories(w) -> list[dict]:
    """What there is to be told of spots here, for whoever comes by: true things only, with their source in `why`."""
    out = []
    for t in w.data.get("touches") or []:
        if "story" not in t:
            continue
        try:
            x, z = _at(w, t["at"])
        except (KeyError, TypeError, ValueError):
            _complain(w, f"a story needs \"at\": \"LAT,LON\": {json.dumps(t)[:80]}")
            continue
        said = " ".join(str(t["story"]).split())
        if not said or len(said) > STORY:
            _complain(w, f"a story is at most {STORY} letters long: {said[:60]}")
        elif max(abs(x), abs(z)) < 520:
            out.append(dict(title=str(t.get("title") or "")[:60], text=said, x=round(x, 1), y=round(float(np.ravel(w.height(x, z))[0]), 1), z=round(z, 1)))
    return out


def apart(grounds: list[dict]) -> list[dict]:
    """Patches that lie over one another, each with the ground that is its own. The smaller one is what somebody has seen on the larger, a path on a lawn or a
    bed in a court, and lies on top, whatever the order of the file, which `earth.write` changes."""
    out, taken = [], []
    for q in sorted(grounds, key=lambda q: q["geom"].area):
        over = [g for g in taken if g.intersects(q["geom"])]
        left = q["geom"].difference(shapely.union_all(over)) if over else q["geom"]
        taken.append(q["geom"])
        out += [dict(q, geom=g) for g in getattr(left, "geoms", [left]) if g.geom_type == "Polygon" and g.area > .05]
    return out


def correct(w) -> None:
    """Before anything is built: facts and roads."""
    w.data.pop("grounds", None)
    w.data.pop("pools", None)
    w.data.pop("lamps", None)
    w.data.pop("unlit", None)
    told = dict(w.data.get("told") or {})  # what the command itself said
    for t in sorted(w.data.get("touches") or [], key=lambda t: ("block" in t) + 2 * ("road" in t and "within" in t)):  # what is said of one block goes before what is said of the whole street, and of a stretch of it before both
        if name := t.get("fact"):
            v = t.get("value")
            choices, given = _known(name), list(v) if isinstance(v, dict) else [v]
            if name not in w.data["dossier"] and choices is None and name not in ("house.plot", "house.stoops", "beds", "rock.colour", "walk.blocks", "walk.bond", "walk.lamps"):
                _complain(w, f"no fact is called {name!r}")
            elif choices and (odd := [k for k in given if k not in choices]):
                _complain(w, f"{name}: not {', '.join(map(str, odd))}; it is one of {', '.join(choices)}")
            else:
                told[name] = dict(value=v, why=t.get("why", ""))
        elif name := t.get("road"):
            _road(w, name, t)
        elif "patch" in t:
            x, z = _at(w, t["patch"])
            p = shapely.make_valid(shapely.Polygon([(x + float(a), z + float(b)) for a, b in t["line"]]))
            if t["laid"] == "water":
                w.data.setdefault("pools", []).append(p)
            else:
                w.data.setdefault("grounds", []).append(dict(geom=p, laid=t["laid"], colour=t.get("colour"), along=t.get("along")))
        elif t.get("clear") == "lamps":
            w.data.setdefault("unlit", []).append((*_at(w, t["at"]), float(t.get("within", 5))))
        elif "lamps" in t:
            x, z = _at(w, t["lamps"])
            how = {k: t[k] for k in ("sort", "colour", "letters") if k in t}
            w.data.setdefault("lamps", []).extend((x + float(a), z + float(b), how) for a, b in t["line"])
    if w.data.get("grounds"):
        w.data["grounds"] = apart(w.data["grounds"])
    w.data["told"] = told
    if told:
        w.note("facts corrected", "surveyed", "whoever looked", "; ".join(f"{k}: {dossier.fact(w, k).value}" + (f" ({v['why']})" if isinstance(v, dict) and v.get("why") else "") for k, v in told.items()))


def footed(w) -> None:
    """A lamp told to stand by the brink of a quay stands on it. The ground is known to a metre: half a step from the brink it is falling already, and
    the lamp stood in the paving up to its waist. Such a one is moved to the nearest firm spot, a metre off at most."""
    lamps = w.data.get("lamps")
    if not lamps:
        return
    a = np.arange(-4, 5) * .3
    dx, dz = (q.ravel() for q in np.meshgrid(a, a))
    near = np.argsort(np.hypot(dx, dz), kind="stable")
    dx, dz = dx[near], dz[near]
    left = []
    for x, z, *how in lamps:
        y = w.height(x + dx, z + dz)
        top = float(np.quantile(y, .92))
        if y[0] < top - .25 and len(firm := np.nonzero(np.abs(y - top) < .08)[0]):
            x, z = float(x + dx[firm[0]]), float(z + dz[firm[0]])
        left.append((x, z, *how))
    w.data["lamps"] = left


def _kerbs(line, said) -> tuple:
    """How cars stand at the kerb to the left of a line and at the one to its right, from what was said of each side by the compass, or of both."""
    if isinstance(said, str):
        return (PARKING[said],) * 2
    p, q = np.array(line.coords[0][:2]), np.array(line.coords[-1][:2])
    right = np.array([p[1] - q[1], q[0] - p[0]])
    at = {k: right @ SIDES[k] for k in said}
    return tuple(next((PARKING[said[k]] for k in sorted(at, key=lambda k: -abs(at[k])) if at[k] * way > 0), None) for way in (-1, 1))


def _stretch(roads: list, f, at: float, within: float):
    """Cuts a street out of its own map: what lies within so many metres of one spot on it becomes a street by itself. Returns that piece."""
    long = f.geom.length
    a, b = (v if 3 < v < long - 3 else end for v, end in ((at - within, 0), (at + within, long)))  # no crumbs at the ends
    if f.geom.geom_type != "LineString" or a == 0 and b == long:
        return f
    whole, props = f.geom, f.props

    def piece(g, a, b):
        g.geom, g.props = substring(whole, a, b), dict(props)
        for k, rules in props.items():  # what the map says of a part of it, in shares of its length
            if isinstance(rules, (list, tuple)) and any(isinstance(r, dict) and r.get("between") for r in rules):
                kept = [(r, *((q * long - a) / (b - a) for q in (r["between"][0] or 0, r["between"][1] or 1))) if r.get("between") else (r, 0, 1) for r in rules]
                g.props[k] = [{**r, "between": None if u <= 0 and v >= 1 else [max(u, 0), min(v, 1)]} for r, u, v in kept if u < 1 and v > 0]
        return g

    roads.extend(piece(copy(f), u, v) for u, v in ((0, a), (b, long)) if v > u)
    return piece(f, a, b)


def _road(w, name: str, t: dict) -> None:
    from . import surface
    done = 0
    for scope in ("near", "mid"):
        roads = [f for f in (w.data.get(scope) or {}).get("segment", []) if f.props.get("subtype") == "road"]
        mine = [f for f in roads if f.name and f.name.lower() == name.lower()]
        if not mine and roads:
            try:
                p = shapely.Point(*_at(w, name))
            except ValueError:
                p = None
            if p is not None:
                # who points at a street stands on it, though a path that crosses there may have its line nearer
                best = min(roads, key=lambda f: (max(f.geom.distance(p) - surface.width_of(f) / 2, 0), f.props.get("class") not in surface.CARRIAGE, f.geom.distance(p)))
                mine = [f for f in roads if f is best or best.name and f.name == best.name and not (t.get("block") or t.get("within"))] if best.geom.distance(p) < 15 else []
                if mine and t.get("within"):
                    mine = [_stretch(w.data[scope]["segment"], best, best.geom.project(p), float(t["within"]))]
        for f in mine:
            if s := t.get("surface"):
                if s not in ROAD:
                    return _complain(w, f"{name}: no surface {s!r}; there are {', '.join(ROAD)}")
                foot = f.props.get("class") in ("footway", "path", "steps", "pedestrian")
                f.props["road_surface"] = [dict(value=ROAD[s] if foot or s != "concrete" else "paved", between=None)]
                if s in ("asphalt", "concrete"):
                    f.props["poured"] = s  # which of the two a carriageway is, for what the map calls paved
            if t.get("colour"):
                if not re.fullmatch("#[0-9a-fA-F]{6}", str(t["colour"])):
                    return _complain(w, f"{name}: a colour is written like #8a4a3a")
                f.props["road_colour"] = t["colour"]
            if t.get("width"):
                f.props["width_rules"] = [dict(value=float(t["width"]), between=None)]
            if t.get("colour") and scope == "near" and f.props.get("class") in ("footway", "path", "pedestrian") and t.get("surface") in ("stones", "bricks"):
                # a way on foot has no kerbs whose stones could be dyed (paving.stones): it is a patch of ground as wide as the way
                w.data.setdefault("grounds", []).append(dict(geom=f.geom.buffer(surface.width_of(f) / 2, cap_style="flat"), laid="stone" if t["surface"] == "stones" else "bricks", colour=t["colour"], along=None))
            if "wires" in t:
                f.props["wires"] = bool(t["wires"])
            if t.get("lanes"):
                f.props["lanes_told"] = int(t["lanes"])
            if t.get("parking"):
                f.props["kerbs"] = _kerbs(f.geom, t["parking"])
            done += 1
    if not done:
        _complain(w, f"no road {name!r} here")


def houses(w) -> bool:
    """Once the houses stand: those somebody described. True if any were, and they have to be raised again."""
    from . import bascule, houses as H, things
    said = [t for t in w.data.get("touches") or [] if "house" in t]
    if w.data.get("footprints"):
        said += [{"house": k, "gone": True, "_thing": True} for k in things.instead(w)]
        said += [{"house": k, "gone": True} for k in bascule.gone(w)]
    if not said or not w.data.get("footprints"):
        return False
    for line in H.tell(w, [{k: v for k, v in t.items() if k != "why"} for t in said], "touches"):
        _complain(w, line)
    return bool(w.data["fronts"]["touches"])


def _grove(w, t: dict, held_by: list) -> tuple[object, list[tuple[str, str, float, float, float]]]:
    """The ground a grove takes up, and its trees: each its species, where it stands, and how tall. No two stand in one crown, none in a house, in a thing
    or on a carriageway, nor on a pavement where there is a lawn to stand on. The same words always plant the same trees."""
    from . import surface
    x, z = _at(w, t["at"])
    area = shapely.make_valid(shapely.Polygon([(x + float(a), z + float(b)) for a, b in t["line"]])) if t.get("line") else shapely.Point(x, z).buffer(float(t.get("within", 20)))
    mix = t["grove"] if isinstance(t["grove"], dict) else {t["grove"]: 1}
    low, high = sorted(float(v) for v in t.get("height", (8, 13)))
    rng = np.random.default_rng(abs(hash((round(x, 1), round(z, 1)))) % 2**32)
    apart = .5 * .6 * (low + high) / 2
    count = int(t.get("count") or max(1, .55 * area.area / (math.pi * apart * apart)))
    x0, z0, x1, z1 = area.bounds
    P = np.column_stack([rng.uniform(x0, x1, 4000 + 60 * count), rng.uniform(z0, z1, 4000 + 60 * count)])
    P = P[shapely.contains_xy(area, P[:, 0], P[:, 1])]
    K, g = (w.data.get("classes") or [None])[0], w.data.get("fine")
    if K is not None and g is not None and len(P):
        k = np.full(len(P), surface.GRASS)
        r, c = (np.rint(v).astype(int) for v in g.rc(P[:, 0], P[:, 1]))
        ok = (r >= 0) & (c >= 0) & (r < g.n) & (c < g.n)
        k[ok] = K[r[ok], c[ok]]
        soft = ~np.isin(k, (surface.ASPHALT, surface.PAVING, surface.COBBLE, surface.ROOFTOP, surface.DECK, surface.BED))
        P = P[soft if soft.mean() > .12 else k == surface.PAVING if (k == surface.PAVING).any() else soft | True]
    walls = [*[p for p, _, near in w.data.get("footprints") or [] if near and p.intersects(area)], *(q for q in held_by if q.intersects(area))]
    if walls and len(P):
        P = P[shapely.distance(shapely.union_all(walls), shapely.points(P)) > 1.8]
    names, some = list(mix), []
    share = np.array([float(v) for v in mix.values()])
    for gap in (2.0, 1.4, .9):  # as far apart as the ground allows
        for p in P:
            if len(some) >= count:
                break
            if all(math.hypot(p[0] - q[2], p[1] - q[3]) > gap * apart for q in some):
                some.append(("tree", names[rng.choice(len(names), p=share / share.sum())], float(p[0]), float(p[1]), float(rng.uniform(low, high))))
    return area, some


def green(w) -> None:
    """Once the trees stand: what is planted and what is cleared."""
    from . import flora, library, things as by_hand
    T, held, rows, low = w.data["trees"], w.data.setdefault("library", []), [], []
    keep = np.ones(len(T), bool)
    held_by = by_hand.solid(w)
    if len(T) and held_by:
        reach = np.clip(T[:, 3] * .06, .4, 1.4)  # a crown needs a little room beside a wall
        for i, _ in zip(*shapely.STRtree(held_by).query(shapely.points(T[:, 0], T[:, 2]), predicate="dwithin", distance=reach)):
            keep[i] = False
        keep &= ~by_hand.mistaken(w, T)
    todo, planted = list(w.data.get("touches") or []), []
    for t in [t for t in todo if "grove" in t]:
        try:
            area, some = _grove(w, t, held_by)
        except (KeyError, ValueError, TypeError):
            _complain(w, f"what grove, and where? {json.dumps(t)[:80]}")
            continue
        if not t.get("keep") and len(T):
            keep &= ~shapely.contains_xy(area, T[:, 0], T[:, 2])
        if not some:
            _complain(w, f"no room for a tree there: {json.dumps(t)[:80]}")
        planted += [dict(plant=n, xz=(x, z), height=round(h, 1)) for _, n, x, z, h in some]
    for t in [*todo, *planted]:
        if not ("plant" in t or t.get("clear") == "trees") or "top" in t or "foot" in t:
            continue
        try:
            x, z = t["xz"] if "xz" in t else _at(w, t["at"])
        except (KeyError, ValueError):
            _complain(w, f"where? {json.dumps(t)[:80]}")
            continue
        if "clear" in t:
            keep &= np.hypot(T[:, 0] - x, T[:, 2] - z) > float(t.get("within", 5))
            w.data.setdefault("cleared", []).append((x, z, float(t.get("within", 5))))
            continue
        if small := flora.by_name(str(t["plant"])):
            low.append((small, x, z, float(np.clip(t.get("height", np.mean(small.h)), .05, 4))))
            continue
        found = library.to_hand(t["plant"])
        if found is None:
            _complain(w, f"no tree {t['plant']!r} in the library, nor a flower or a bush in the floras")
            continue
        ident = found[0]
        if ident not in held:
            held.append(ident)
        h = max(float(t.get("height", 9)), .5)
        like = T[T[:, 11] == held.index(ident)] if T.shape[1] > 11 else T[:0]
        leaf = np.median(like[:, 6:9], 0) if len(like) else np.median(T[:, 6:9], 0) if len(T) else np.array([.06, .09, .035])
        w.data.setdefault("cleared", []).append((x, z, float(t.get("crown", h * .6)) / 2))  # the laser met its lowest twigs: they are no bushes under it
        rows.append([x, float(w.height(x, z)[0]), z, h, float(t.get("crown", h * .6)) / 2, 0, *leaf, 0, 0, held.index(ident)])
    n = len(T) - int(keep.sum())
    T = T[keep]
    w.data["trees"] = np.vstack([T, np.array(rows, np.float32)]) if rows else T
    w.data["set"] = low
    if low:
        w.note("plants by hand", "surveyed", "whoever looked", ", ".join(f"{q.name} ({q.latin})" for q in dict.fromkeys(v[0] for v in low)))
    if n or rows:
        w.note("trees by hand", "surveyed", "whoever looked", f"{len(rows)} planted, {n} taken away")


def in_front(touches: list[dict], ident: str, camera, height) -> tuple[list[tuple], list[str]]:
    """The flowers and bushes somebody pointed at in one photo, each with its x, z and height, and what could not be understood. Their roots may
    lie below the frame: the line of sight to the top says where they stand, and the ground under it how tall they are. Of what stands further off
    the photo shows the `foot`, and that line of sight ends on the ground."""
    from . import flora, library
    out, wrong = [], []
    for t in touches:
        if "plant" not in t or not ("top" in t or "foot" in t) or t.get("photo") not in (None, ident):
            continue
        q = flora.by_name(str(t["plant"]))
        if q is None:
            if library.stand_in(t["plant"]) is None:  # (a tree: `trees_in`)
                wrong.append(f"no tree {t['plant']!r} in the library, nor a flower or a bush in the floras")
            continue
        if "foot" in t:
            try:
                u, v = (float(e) for e in t["foot"])
                if not (0 <= u <= 1 and 0 <= v <= 1):
                    raise ValueError
            except (TypeError, ValueError):
                wrong.append(f"the \"foot\" of a plant in a photo is [across, down] from 0 to 1: {json.dumps(t)[:80]}")
                continue
            d = camera.rays(np.array([[u * camera.width, v * camera.height]]))[0]
            along = np.geomspace(.5, 1500, 3000)[:, None] * d / np.hypot(d[0], d[2]) + camera.position
            under = np.flatnonzero(along[:, 1] < np.ravel(height(along[:, 0], along[:, 2])))
            if not len(under):
                wrong.append(f"no ground where that {q.name} is said to stand: its \"foot\" lies above the horizon")
                continue
            x, _, z = along[under[0]]
            out.append((q, float(x), float(z), float(np.clip(t.get("height", np.mean(q.h)), .05, 1.25 * q.h[1]))))
            continue
        try:
            (u, v), away = (float(e) for e in t["top"]), float(t["away"])
            if not (-.02 <= u <= 1.02 and -.02 <= v <= 1.02 and .4 <= away <= 60):
                raise ValueError
        except (KeyError, TypeError, ValueError):
            wrong.append(f"a plant in a photo needs its \"top\", [across, down] from 0 to 1, and how many metres \"away\" it is: {json.dumps(t)[:80]}")
            continue
        d = camera.rays(np.array([[u * camera.width, v * camera.height]]))[0]
        x, y, z = camera.position + d * away / np.hypot(d[0], d[2])
        tall = float(y - np.ravel(height(x, z))[0])
        if tall < .05:
            wrong.append(f"the ground {away:g} m off stands higher than the top of that {q.name}: it is nearer or further away")
            continue
        out.append((q, float(x), float(z), min(tall, 1.25 * q.h[1])))
    return out, wrong


def trees_in(touches: list[dict], ident: str, camera, height, trees: np.ndarray, held: list) -> tuple[np.ndarray, np.ndarray, list[str]]:
    """The trees somebody pointed at in one photo by their `top` and how far `away` they stand: rows like those of `trees`, which of `trees` have
    to make room, and what could not be understood. A tree the library has and this place had not is added to `held`."""
    from . import flora, library
    rows, room, wrong = [], np.zeros(len(trees), bool), []
    for t in touches:
        if "plant" not in t or "top" not in t or t.get("photo") not in (None, ident) or flora.by_name(str(t["plant"])) or (found := library.to_hand(t["plant"])) is None:
            continue
        try:
            (u, v), away = (float(e) for e in t["top"]), float(t["away"])
            if not (-.02 <= u <= 1.02 and -.02 <= v <= 1.02 and 2 <= away <= 3000):
                raise ValueError
        except (KeyError, TypeError, ValueError):
            wrong.append(f"a tree in a photo needs its \"top\", [across, down] from 0 to 1, and how many metres \"away\" it is: {json.dumps(t)[:80]}")
            continue
        d = camera.rays(np.array([[u * camera.width, v * camera.height]]))[0]
        x, y, z = camera.position + d * away / np.hypot(d[0], d[2])
        ground = float(np.ravel(height(x, z))[0])
        if not 1 < y - ground < 100:
            wrong.append(f"with its top there, {away:g} m off, that {t['plant']} would be {y - ground:.0f} m tall: it is nearer or further away")
            continue
        if found[0] not in held:
            held.append(found[0])
        like = trees[trees[:, 11] == held.index(found[0])] if trees.shape[1] > 11 else trees[:0]
        leaf = np.median((like if len(like) else trees)[:, 6:9], 0) if len(trees) else np.array([.06, .09, .035])
        r = float(t.get("crown", (y - ground) * .4)) / 2
        rows.append([x, ground, z, y - ground, r, 0, *leaf, 0, 0, held.index(found[0])])
        room |= np.hypot(trees[:, 0] - x, trees[:, 2] - z) < .6 * r
    return np.array(rows, np.float32).reshape(-1, 12), room, wrong
