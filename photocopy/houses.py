"""What somebody who has looked says of a house, in plain words.

A photo is measured by fronts.py, which counts windows and mixes paint. It cannot see that a cornice is an iron one with a round
gable, that every other window is bricked up, or that the yellow wall is face brick. An agent, or a person, can: `sheet` lays the
fronts in a photo flat, square on, with metres down the side, and `tell` takes what they saw there.

    [{"house": "1d38e925", "height": 17.4, "floor": 3.55, "bay": 2.05, "window": [0.95, 2.1, 0.9], "wall": "#c99c58",
      "laid": "brick-buff-face", "trim": "#e6e0d2", "hoods": "hood", "cornice": [0.75, 2.05], "top": "#1c1815", "blind": 2}]

A house is named by the start of its key (`sheet` writes it over each front) or by "LAT,LON". Everything else may be left out, and
what is left out stays as the photo, the map or the region has it.
"""

from __future__ import annotations

import json
import math
import re
from dataclasses import replace
from pathlib import Path

import numpy as np
import shapely
from shapely.affinity import scale, translate

from . import facades as fa

ROUND = {"plain": fa.NONE, "frame": fa.FRAME, "lintel": fa.LINTEL, "hood": fa.HOOD, "peak": fa.HOOD, "bow": fa.HOOD}
PAINT = {"black": 1, "rust": 2, "trim": 3}
BOWED = .25  # in place of how its windows are arched: they are flat, and the hoods over them curved
HEADS = {"flat": 0, "curved": 1, "round": 2}
WORDS = {
    "house": "which: the start of its key, or LAT,LON", "family": "its kind, one of facades.FAMILIES", "height": "metres from the pavement to the top of the wall, cornice and all",
    "floor": "metres from one floor to the next", "ground": "metres from the pavement to the first floor above it", "bay": "metres from the middle of one window to the next; for a house whose fronts differ {\"south\": 3.2, \"east\": 2.7}, by where each looks",
    "window": "[width, height, foot above the floor], metres, or that by where each front looks", "reveal": "how far the glass lies behind the wall, metres: .1 to .25, more hides the windows from along the street", "heads": "flat, curved or round", "panes": "[across, up]", "hoods": "what is round a window: plain, frame, lintel, hood, peak or bow (a hood curved like a brow)",
    "wall": "colour, #rrggbb, as it is in plain daylight", "trim": "of the stone or iron round windows and doors", "sash": "of the window frames", "door": "of doors and shutters", "laid": "a wall material of the library, e.g. brick-buff-face",
    "roof": "colour of what covers it, as it is in plain daylight", "covered": "what covers its slopes: a roof material of the library, e.g. roof-slate",
    "cornice": "[how far it stands out, how tall], metres; 0 out: a bare strip of wall over the windows", "top": "colour of the cornice or that strip; a strip is brick where the colour is a brick's, render where it is a gray", "brackets": "true or false", "pediment": "arch: a round gable on the cornice",
    "piers": "[width, how far out, every how many windows one], metres: upright strips up the whole front; its color is the trim's", "whole": "true: this goes for every part the map draws of the building, not only the one at this spot", "slabs": "height of the strip of trim at the edge of every floor, metres",
    "gable": "how a gable toward the street ends: plain (the roof itself), step, neck (between two carved wings), bell or spout, as in Holland and Flanders",
    "blind": "every how many windows one is bricked up", "blinds": "how many of its windows have a blind or a curtain drawn, 0 to 1", "stripes": "string courses of darker brick: true", "belts": "darker courses at the feet and heads of the windows: true", "courses": "[floors], counted from 1 at the pavement, at whose feet a band of brick stands out, stepped, over a row of teeth: [2, 6]", "frieze": "metres of smooth band right over the top windows, in the trim's colour", "arched": "which floor has round heads, counted from the top", "band": "0 to 1, how strong the line between floors is",
    "stairhead": "false: no box or tank stands on the roof", "escape": "a fire escape on the front: true or false, or true with its paint: black, rust or trim; for a corner house {\"east\": \"rust\"}, by where the front with it looks", "landing": "which window, counted from 0 at the left, the fire escape's landings begin at, or [first, last] of those they run past, or either by where the front looks", "shop": "true or false", "shops": "what the shops are, from left to right, each by its trade (DELI GROCERY, PHARMACY, BAR, SHOES ...) or as [trade, name on the sign]; for a corner house {\"north\": [...], \"west\": [...]}, by where each front looks", "entrance": "where people go in, by where that front looks: \"east\", or {\"east\": 3} with the window it takes the place of, counted from 0 at the left; other fronts have no door", "stoop": "steps up to the door: true or false", "units": "0 to 1, windows with an air conditioner", "with": "the start of the key of the house next to it, when both are one building behind one front", "cross": "false: no cross on a church's spire", "moved": "[metres east, metres north] from where the map has it, half a metre or so",
    "shape": "of the roof: flat, gabled, hipped, mansard, pyramidal, skillion or dome",
    "slim": "for a church: how broad its tower is against the map's, e.g. 0.8", "pointed": "true: its dome is drawn up into a point",
    "gone": "true: it does not stand there", "battlements": "true or false, for a length of town wall (its `height` counts too, and `whole` says it of all the wall)", "belfry": "false: no tower or bell gable is made up for a church", "as": "what it is built as, whatever the map or its name says: house, church, palace, castle, mosque, temple or synagogue; a `family` alone makes a house of it",
}
SHAPES = ("flat", "gabled", "hipped", "mansard", "pyramidal", "skillion", "dome")
AS = ("house", "church", "palace", "castle", "mosque", "temple", "synagogue")
THING = re.compile(r"[a-z ]+/-?[\d.]+/-?[\d.]+$")  # the keys of what landmarks.things stands up


def find(w, name: str) -> str | None:
    """The key of the house somebody means."""
    keys = w.data["footprint_keys"] + list(w.data.get("lots") or {})
    if some := [k for k in keys if k.startswith(name)]:
        return some[0] if "/" in name else some[0].split("/")[0]  # not one of the row that once.py stood on its lot, but the lot
    try:
        lat, lon = (float(v) for v in str(name).split(","))
    except ValueError:
        return None
    at = shapely.Point(*w.frame.xz(lat, lon))
    keys = w.data["footprint_keys"]
    far = [math.inf if keys[j].startswith("embankment/") else p.distance(at) for j, (p, *_) in enumerate(w.data["footprints"])]  # (nobody means a piece of the quay)
    # of outlines one inside another, the smallest: a tower on its own podium
    i = min((j for j, d in enumerate(far) if d == 0), key=lambda j: w.data["footprints"][j][0].area, default=None)
    if i is None and far:  # beside them all: the nearest house, and a fountain or a town wall (their keys tell what they are) only if there is none
        i = min(range(len(far)), key=lambda j: (far[j] >= 6, bool(THING.match(w.data["footprint_keys"][j])), far[j]))
    return w.data["footprint_keys"][i] if far and far[i] < 6 else None


def trade(word: str) -> int | None:
    """Which kind of shop follows this trade."""
    return next((k for k, v in fa.TRADES.items() if word.upper() in v), None)


def tell(w, said: list[dict], who: str = "told") -> list[str]:
    """Keep what is said of some houses, to go before what photo, map and region have. What could not be understood comes back, in words."""
    out, wrong = {}, []
    for q in said:
        key = find(w, str(q.get("house", "")))
        if key is None:
            wrong.append(f"no house {q.get('house')!r} here")
            continue
        wrong += [f"{q['house']}: nothing is known by the name of {k!r}" for k in q if k not in WORDS and not k.startswith("_")]
        if (f := q.get("family")) and f not in fa.FAMILIES:
            wrong.append(f"{q['house']}: no family {f!r}; there are {', '.join(fa.FAMILIES)}")
            q = {k: v for k, v in q.items() if k != "family"}
        if (f := q.get("shape")) and f not in SHAPES:
            wrong.append(f"{q['house']}: no roof is {f!r}; it is one of {', '.join(SHAPES)}")
            q = {k: v for k, v in q.items() if k != "shape"}
        rows = q["shops"] if isinstance(q.get("shops"), dict) else {"": q.get("shops") or []}
        if odd := [s for row in rows.values() for s in row if trade(s if isinstance(s, str) else s[0]) is None]:
            wrong.append(f"{q['house']}: no trade {odd[0]!r}; there are {', '.join(t for v in fa.TRADES.values() for t in v)}")
            rows = {k: [s for s in row if s not in odd] for k, row in rows.items()}
        if any(rows.values()):
            q = {**q, "shops": rows}
        t = dict(told={k: v for k, v in q.items() if k in WORDS and k != "house"}, area=1e9)
        if q.get("gone"):
            t["gone"] = True
            if q.get("_thing"):  # what stands there in its place takes the same ground: no tree, path or person belongs on it
                t["thing"] = True
        if q.get("height"):
            t["height"] = float(q["height"])
        if q.get("laid"):
            t["laid"] = q["laid"]
        if q.get("covered"):
            t["covered"] = q["covered"]
        out[key] = t
        if q.get("whole") and (all_ := (w.data.get("footprint_kin") or {}).get(key)):
            out[all_] = {**kin(t), **({"gone": True} if t.get("gone") else {})}
    w.data.setdefault("fronts", {})[who] = out
    return wrong


def placed(found: list, said: dict) -> list:
    """The outlines of a map, (tags, outline, ...), as somebody who has looked at the houses would draw them."""
    out, told = [], lambda q: said.get(q[0]["id"], {}).get("told") or {}
    taken = {}
    for q in found:
        if pre := told(q).get("with"):
            taken |= {o[0]["id"]: q[0]["id"] for o in found if o[0]["id"].startswith(pre)}
    for q in found:
        t, (p, poly, *rest) = told(q), q
        if p["id"] in taken and taken[p["id"]] != p["id"]:
            continue
        if taken and (more := [o[1] for o in found if taken.get(o[0]["id"]) == p["id"]]):
            one = shapely.union_all([poly, *more]).buffer(.3, join_style="mitre").buffer(-.3, join_style="mitre")  # over the crack that maps leave between two houses
            poly = one if one.geom_type == "Polygon" else poly
        if m := t.get("moved"):
            poly = translate(poly, m[0], -m[1])
        if t.get("height") and p.get("parts") and (top := max((float(a.get("height") or 0) for a, _ in p["parts"]), default=0)) > 0:  # a mapped spire is a guess more often than its outline is
            k = t["height"] / top
            p = {**p, "height": t["height"], "parts": [({**a, **{h: float(a[h]) * k for h in ("height", "min_height", "roof_height") if a.get(h)}}, g) for a, g in p["parts"]]}
        if (t.get("slim") or t.get("pointed")) and p.get("parts"):
            k = t.get("slim") or 1
            tall = .75 * max(float(a.get("height") or 0) for a, _ in p["parts"])
            c = max(p["parts"], key=lambda q: (float(q[0].get("height") or 0), q[1].area))[1].centroid
            slim = lambda a, g: scale(g, k, k, origin=c) if float(a.get("height") or 0) > tall else g
            p = {**p, "parts": [({**a, **({"pointed": True} if t.get("pointed") else {})}, slim(a, g)) for a, g in p["parts"]]}
        if t.get("cross") is False:
            p = {**p, "crossless": True}
        out.append((p, poly, *rest))
    return out


def held(found: list, marks: dict[int, dict], said: dict) -> dict[int, dict]:
    """The landmarks among the outlines of a map, as somebody who has looked at them knows it: a museum in an adobe house is an adobe house."""
    out = dict(marks)
    for i, (p, *_) in enumerate(found):
        t = said.get(p["id"], {}).get("told") or {}
        if t.get("as") == "house" or t.get("family") and not t.get("as"):
            out.pop(i, None)
        elif t.get("as") and out.get(i, {}).get("what") != t["as"]:
            out[i] = dict(what=t["as"])
    return out


SIDED = ("window", "bay")  # what may differ from one front of a house to the next; the first named goes for the others
COLOURS = ("wall", "trim", "sash", "door", "roof", "covered", "laid")


def painted(t: dict | None, f: fa.Family) -> fa.Family:
    """A landmark keeps its make, and takes the colours and the stuff that somebody told of it."""
    q = {k: v for k, v in ((t or {}).get("told") or {}).items() if k in COLOURS}
    return replace(dressed({"told": q}, f), told=f.told, pitched=f.pitched, projecting=f.projecting, iron=f.iron) if q else f


def kin(t: dict | None) -> dict:
    """What of a tower's telling goes for each of its parts: its looks, not its height or its place."""
    if not t or not t.get("told"):
        return {}
    return {**{k: v for k, v in t.items() if k in ("laid", "covered")}, "area": 1e9, "told": {k: v for k, v in t["told"].items() if k not in ("height", "moved", "with", "slim", "pointed", "gone", "cross")}}


def dressed(t: dict | None, f: fa.Family) -> fa.Family:
    """A building's family, once it has been told of."""
    q = (t or {}).get("told")
    if not q:
        return f
    if q.get("family"):
        f = replace(fa.FAMILIES[q["family"]], walls=f.walls) if "wall" in t else fa.FAMILIES[q["family"]]
    n: dict = {}
    q = {k: next(iter(v.values())) if k in SIDED and isinstance(v, dict) else v for k, v in q.items()}
    for word, field in (("wall", "walls"), ("trim", "trim"), ("sash", "sash"), ("door", "accent")):
        if q.get(word):
            n[field] = (q[word],)
    for word, field in (("floor", "fh"), ("reveal", "reveal"), ("ground", "gh"), ("bay", "bay"), ("band", "band"), ("units", "ac"), ("blind", "blind"), ("blinds", "blinds"), ("stripes", "stripes"), ("belts", "belts"), ("frieze", "frieze"), ("arched", "arched"), ("brackets", "brackets"), ("pediment", "pediment"), ("stairhead", "stairhead"), ("top", "crown")):
        if word in q:
            n[field] = q[word]
    for word, field in (("escape", "escape"), ("shop", "shops"), ("stoop", "stoop")):
        if word in q:
            n[field] = float(bool(q[word]))
    if q.get("shops"):
        n["shops"] = 1.0
    iron = q.get("escape")
    n["iron"] = PAINT.get(next(iter(iron.values()), None) if isinstance(iron, dict) else iron, 0)
    if "window" in q:
        n.update(zip(("ww", "wh", "sill"), q["window"]))
    if "panes" in q:
        n["panes"] = tuple(q["panes"])
    if "cornice" in q:
        n["cornice"] = tuple(q["cornice"])
    if "piers" in q:
        n["pier"], n["proud"], n["every"] = q["piers"][0], q["piers"][1], (int(q["piers"][2]),)
    if "slabs" in q:
        n["slab"] = q["slabs"]
    if "heads" in q:
        n["arch"] = HEADS[q["heads"]]
    if "hoods" in q:
        n["surround"], n["peaked"] = ROUND[q["hoods"]], q["hoods"] == "peak"
        if q["hoods"] == "bow" and not n.get("arch", f.arch):
            n["arch"] = BOWED
    from . import facing
    for word, field in (("laid", "skin"), ("covered", "roof_skin")):
        if q.get(word) in facing.kinds():
            skin = facing.kinds()[q[word]]["for"]["skin"]
            n[field] = next((k for k, v in facing.SKINS.items() if v == skin), getattr(f, field))
            if word == "covered":
                n["roof"], n["roofed"] = ("#" + "".join(f"{round(255 * (1.055 * v ** (1 / 2.4) - .055)):02x}" for v in facing.kinds()[q[word]]["colour"]),), True
    if q.get("roof"):
        n["roof"], n["roofed"] = (q["roof"],), True
    return replace(f, **n, told=True, pitched=0.0 if "cornice" in q else f.pitched, projecting=0.0 if "bay" in q else f.projecting)


def sheet(w, cam, image: np.ndarray, out: Path, metre: int = 48, most: int = 24) -> list[str]:
    """Every front a photo shows, laid flat with a metre rule at its side and its key over it: one picture to look at and read off. The keys, left to right."""
    import cv2

    from . import fronts
    W = fronts.walls(w, cam)
    ids, small = fronts.shown(W, cam)
    seen = np.bincount(ids[ids >= 0], minlength=len(W))
    pick = [i for i in np.argsort(-seen)[:most] if seen[i] > 500 and W[i].long > 3]
    was, fronts.FINE = fronts.FINE, metre
    try:
        rows = []
        for i in sorted(pick, key=lambda i: float(np.nonzero(ids == i)[1].mean())):
            a = W[i]
            f, _, ok = fronts.flat(image, cam, a, over=3.0)
            if ok.mean() < .05:
                continue
            f = f.copy()
            f[~ok] = 0
            f = np.pad(f, ((22, 0), (34, 6), (0, 0)), constant_values=24)
            for y in range(int(a.h) + 3):
                at = f.shape[0] - 1 - y * metre
                cv2.line(f, (26, at), (34 if y % 5 else 44, at), (255, 220, 60), 1)
                cv2.putText(f, str(y), (2, at + 4), 0, .42, (255, 220, 60), 1, cv2.LINE_AA)
            for x in range(int(a.long) + 1):
                cv2.line(f, (34 + x * metre, f.shape[0] - 1), (34 + x * metre, f.shape[0] - (14 if x % 5 == 0 else 8)), (255, 220, 60), 1)
            cv2.putText(f, a.key[:8], (34, 15), 0, .45, (255, 255, 255), 1, cv2.LINE_AA)
            rows.append((a.key, f))
    finally:
        fronts.FINE = was
    if not rows:
        return []
    from PIL import Image
    lines, wide = [[]], 0
    for _, f in rows:
        if wide and wide + f.shape[1] > 2400:
            lines.append([])
            wide = 0
        lines[-1].append(f)
        wide += f.shape[1]
    full = max(sum(f.shape[1] for f in line) for line in lines)
    page = np.concatenate([np.pad(b := np.concatenate([np.pad(f, ((max(g.shape[0] for g in line) - f.shape[0], 0), (0, 0), (0, 0)), constant_values=24) for f in line], 1), ((0, 8), (0, full - b.shape[1]), (0, 0)), constant_values=24) for line in lines])
    Image.fromarray(page).save(out, quality=92)
    return [k for k, _ in rows]


def read(path: Path) -> list[dict]:
    return json.loads(path.read_text())
