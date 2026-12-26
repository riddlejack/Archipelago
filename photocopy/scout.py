"""What a place is known by, gathered before anybody looks: its landmarks in order, where and how large each is and which way it faces, open photos of
each on one sheet, and a first draft of it in parts from the map.

Every agent that improved a place began by writing the same four scripts for this. It takes about a minute, and what it prints is short on purpose:
the rest lies in files, to be opened when it is needed.
"""

from __future__ import annotations

import functools
import json
import math
import re
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

import numpy as np
import shapely

from . import net

WORTH = {"cathedral": 5, "castle": 5, "palace": 5, "church": 3, "mosque": 4, "temple": 4, "synagogue": 3, "chapel": 2, "monastery": 3, "shrine": 2, "museum": 3, "theatre": 2.5, "theater": 2.5, "library": 2, "townhall": 3, "courthouse": 2.5, "parliament": 4, "government": 1.5,
         "train_station": 3, "stadium": 3, "monument": 3, "tower": 3, "bell_tower": 3, "defensive": 2, "lighthouse": 5, "bridge": 1.2, "viaduct": 1.5, "aqueduct": 4, "fountain": 1, "artwork": .5, "hotel": .7, "university": 1, "ruins": 2.5, "city_gate": 3, "obelisk": 3, "windmill": 3}
PLACES = {"museum": 2, "historic_site": 2, "landmark": 2.5, "monument": 2, "castle": 3, "theatre_venue": 1.5, "place_of_worship": 1, "hotel": .5}
COMMON = set("the of and in at on de la le les el los las du des der die das den dem di da do dos na v ve a an saint st san santa sankt svateho svaty svata old new house building hotel church chapel museum palace castle city town hall square plaza street north south east west center centre "
             "kostel kaple hotel penzion pension dum muzeum zamek most kirche haus schloss eglise chateau iglesia palacio casa chiesa palazzo".split())


def words(s: str) -> list[str]:
    flat = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.findall(r"[a-z0-9]{2,}|[\u3040-\uffff]+", flat) or re.findall(r"\w+", s.lower())


def names(p: dict) -> list[str]:
    """What a thing is called, in its own language, in English and as people shorten it."""
    n = p.get("names") or {}
    some = [n.get("primary") or p.get("name"), *(v for k, v in dict(n.get("common") or {}).items() if k in ("en", "de", "fr", "es", "it")), *(r.get("value") for r in n.get("rules") or [] if isinstance(r, dict))]
    return list(dict.fromkeys(s for s in some if s))


def speaks_of(text: list[str], name: str, town: set[str]) -> bool:
    """Whether some words name a thing: every word of its name that is its own is among them, or the whole of it if it has none."""
    w = words(name)
    own = [v for v in w if v not in COMMON and v not in town and len(v) > 2]
    if not own:
        whole = "".join(w)
        return len(w) > 1 and whole in "".join(text)
    said = set(text)
    joined = "".join(text)
    hit = [v in said or len(v) > 5 and v in joined for v in own]
    return all(hit) if len(own) < 3 else sum(hit) >= max(2, .6 * len(own))


def facing(poly, roads: list) -> tuple[float, float, float, tuple[float, float]]:
    """How far a building must be turned from facing south, how wide and how deep it is so, and its middle. It looks at the street that is nearest."""
    q = np.asarray(shapely.minimum_rotated_rectangle(poly).exterior.coords)[:4]
    c = q.mean(0)
    best = None
    street = shapely.union_all(roads) if roads else None
    for i in range(4):
        a, b = q[i], q[(i + 1) % 4]
        m = (a + b) / 2
        n = (m - c) / max(np.hypot(*(m - c)), 1e-6)
        away = shapely.Point(m + n * 2).distance(street) if street is not None else 0
        wide, deep = float(np.hypot(*(b - a))), 2 * float(np.hypot(*(m - c)))
        score = away + (.15 * wide if wide > deep else 0)
        if best is None or score < best[0]:
            bearing = math.degrees(math.atan2(n[0], -n[1]))
            best = score, (bearing - 180 + 180) % 360 - 180, wide, deep
    return round(best[1], 1), round(best[2], 1), round(best[3], 1), (float(c[0]), float(c[1]))


def own_axes(poly, at, turn: float) -> list[list[float]]:
    """An outline as a thing with this `turn` at this spot has to say it."""
    a = math.radians(turn)
    x, z = (np.asarray(poly.simplify(.25).exterior.coords)[:-1] - np.asarray(at)).T
    return [[round(float(u), 2), round(float(v), 2)] for u, v in zip(x * math.cos(a) + z * math.sin(a), -x * math.sin(a) + z * math.cos(a))]


def draft(name: str, p: dict, poly, spot: str, turn: float, at) -> dict:
    """The thing as the map has it: its parts, or its outline, raised to what the map or a guess says. A start to measure from, not a likeness."""
    from .buildings import MATERIAL
    ROOFS = {"pyramidal": 1, "hipped": .6, "gabled": 0}
    parts = []
    some = p.get("parts") or []
    if sum(g.area for _, g in some) < .6 * poly.area:  # the parts are only what stands on it or in it
        some = [(p, poly), *some]
    for q, g in some:
        low, high = float(q.get("min_height") or 0), float(q.get("height") or (q.get("num_floors") or 0) * 3.4 or p.get("height") or 9)
        look = lambda k: q.get(k) if re.fullmatch(r"#[0-9a-fA-F]{6}", str(q.get(k) or "")) else None
        stuff = {"stone": "stone", "sandstone": "stone", "limestone": "stone", "marble": "stone", "brick": "brick", "wood": "wood", "glass": "glass", "metal": "metal"}.get(q.get("facade_material") or p.get("facade_material"), "plaster")
        rise = min(float(q.get("roof_height") or 0), high - low - .3)
        for one in getattr(g, "geoms", [g]):
            if one.geom_type != "Polygon" or one.area < .5:
                continue
            line = own_axes(one, at, turn)
            (x0, z0), (x1, z1) = np.min(line, 0), np.max(line, 0)
            if low == 0 and high >= 5 and one.area > .93 * (x1 - x0) * (z1 - z0) and min(x1 - x0, z1 - z0) > 5 and not re.search(r"church|chapel|cathedral|tower|temple|mosque", f"{p.get('class')} {q.get('class')}"):
                floors, kind = int(q.get("num_floors") or max(1, round((high - max(rise, 0)) / 3.4))), q.get("roof_shape")
                parts.append({"is": "wing", "of": stuff, "colour": look("facade_color") or MATERIAL.get(q.get("facade_material"), ("#cfc4ae",))[0], "size": [round(float(x1 - x0), 2), round(float(z1 - z0), 2)], "at": [round(float(x0 + x1) / 2, 2), 0, round(float(z0 + z1) / 2, 2)],
                              "floors": floors, "floor": round((high - max(rise, 0)) / floors, 2), "windows": {"wide": 1.1, "tall": 1.7, "every": 3, "foot": .9},
                              **({"roof": {"tall": round(rise, 1), "hip": ROOFS[kind], "colour": look("roof_color") or "#8a4a35"}} if rise > .5 and kind in ROOFS else {"parapet": .6})})
                continue
            if len(line) > 80:
                line = own_axes(one.simplify(.8), at, turn)[:80]
            one_ = {"is": "prism", "of": stuff, "colour": look("facade_color") or MATERIAL.get(q.get("facade_material"), ("#cfc4ae",))[0], "line": line, "foot": round(low, 1), "tall": round(high - low - max(rise, 0), 1)}
            parts.append(one_)
            if rise > .5 and (kind := q.get("roof_shape")) in ("pyramidal", "dome", "onion", "cone", "round"):
                parts.append({"is": "prism", "of": "slate", "colour": look("roof_color") or "#5a5a5a", "line": line, "foot": round(high - rise, 1), "tall": round(rise, 1), "top": 0 if kind in ("pyramidal", "cone") else .35})
            elif rise > .5 and kind in ROOFS:
                b = np.asarray(line)
                (x0, z0), (x1, z1) = b.min(0), b.max(0)
                turned = z1 - z0 > x1 - x0
                parts.append({"is": "roof", "of": "tile", "colour": look("roof_color") or "#8a4a35", "size": [round(float(v), 2) for v in ((z1 - z0, x1 - x0) if turned else (x1 - x0, z1 - z0))], "at": [round(float(x0 + x1) / 2, 2), round(high - rise, 1), round(float(z0 + z1) / 2, 2)], "tall": round(rise, 1), "hip": ROOFS[kind], **({"turn": 90} if turned else {})})
    return {"thing": name[:60], "at": spot, "turn": turn, "instead": True, "why": "", "parts": parts[:160]}


GENERAL = re.compile(r"^(views?|maps?|interiors?|events?|history|culture|nature|transport|people|buildings|streets|houses|monuments|sculptures|churches|panoramas|aerial|demolished|night|details?|exterior|[a-z]+s) (of|in|from|at|by) |district|municipality|\bcounty\b|\bin (19|20)\d\d|^\d{4}|geograph|people|festival", re.I)


def rank(w, sorted_by: list[dict], most: int) -> list[dict]:
    """The landmarks round a spot, the best known first. `sorted_by`: the names under which people file their pictures of them (commons.known)."""
    from . import landmarks
    town = {v for k in ("locality", "localadmin", "region", "country", "county", "village", "neighborhood") for v in words(str(w.place.get(k) or ""))}
    near, out = w.data["near"], []
    pieces: dict = {}
    for f in near.get("building_part", []):
        pieces.setdefault(f.props.get("building_id"), []).extend((f.props, g) for g in getattr(f.geom, "geoms", [f.geom]) if g.geom_type == "Polygon")
    raw = [(dict(f.props, name=f.name, parts=pieces.get(f.props["id"]) or []), g, True, np.asarray(g.exterior.coords)[:-1]) for f in near.get("building", []) if not f.props.get("is_underground") for g in getattr(f.geom, "geoms", [f.geom]) if g.geom_type == "Polygon" and g.area > 6]
    try:
        what = {i: q["what"] for i, q in landmarks.know(w, raw).items()}
    except (KeyError, AttributeError, TypeError):  # it is made for a whole world
        what = {}
    houses = shapely.STRtree([g for _, g, *_ in raw]) if raw else None
    round_ = [(c, *(float(v) for v in w.frame.xz(c["lat"], c["lon"]))) for c in sorted_by]
    filed: dict[int, list] = {}
    loose = []
    ways = {"".join(words(f.name)) for f in near.get("segment", []) if f.name}
    for c in sorted_by:
        x, z = (float(v) for v in w.frame.xz(c["lat"], c["lon"]))
        if GENERAL.search(c["name"]) or c["files"] < 2:
            continue
        # by its spot, and by its name where a house near by has that: a spot in a list is often some metres off
        some = [int(i) for i in houses.query(shapely.Point(x, z), predicate="dwithin", distance=30)] if houses is not None else []
        named = [i for i in some if any(speaks_of(words(c["name"]), n, town) or speaks_of(words(n), c["name"], town) for n in names(raw[i][0]))]
        on = [i for i in some if raw[i][1].distance(shapely.Point(x, z)) < 1.5]
        hit = named or sorted(on, key=lambda i: raw[i][1].area)
        open_ground = re.search(r"square|plaza|platz|piazza|place |plac |nam[eě]st|street|str\.|stra[sß]e|avenue|ulice|calle|via |rue |column|fountain|statue|bridge|memorial|monument|park|garden|gate|well", c["name"], re.I)
        open_ground = open_ground or "".join(words(re.sub(r"\s*\(.*?\)", "", c["name"]))) in ways
        if hit and not (open_ground and not named):
            filed.setdefault(hit[0], []).append(c)
        else:
            loose.append((c, x, z))
    places = [f for f in near.get("place", []) if f.name and (f.props.get("confidence") or 0) > .6 and f.props.get("basic_category") in PLACES]
    tree = shapely.STRtree([f.geom for f in places]) if places else None
    for i, (p, g, *_) in enumerate(raw):
        mine = filed.get(i, [])
        inside = [places[j] for j in tree.query(g, predicate="dwithin", distance=1)] if tree is not None else []
        ns = [re.sub(r"\s*\(.*?\)", "", mine[0]["name"])] if mine else []
        ns += names(p) or [f.name for f in inside[:2]]
        base = max(5 if any(TOWER.search(n) for n in names(p)) else 0, WORTH.get(p.get("class"), 0), WORTH.get(what.get(i), 0) * .7) + max((PLACES[f.props["basic_category"]] for f in inside), default=0) * .7
        if not ns or not base and not mine:
            continue
        # what is loved most is filed most finely: a cathedral keeps three pictures under its own name, and the rest under its nave, its doors and its architect
        x, z = g.centroid.x, g.centroid.y
        kin = [c for c, cx, cz in round_ if math.hypot(cx - x, cz - z) < 120 and c not in mine and speaks_of(words(c["name"]), ns[0], town)] if mine and not re.search(r"\d", ns[0]) else []  # (a house called by its number shares its name with a whole street)
        n = sum(c["files"] + (8 * c.get("sub", 0) if base else 0) for c in mine) + sum(c["files"] for c in kin)
        score = base + 1.6 * math.log2(1 + n) + min(g.area / 1500, 1.5) + min((p.get("height") or 0) / 40, 2) - math.hypot(g.centroid.x, g.centroid.y) / 300
        out.append(dict(name=ns[0], also=list(dict.fromkeys([*ns, *(f.name for f in inside[:2])])), what=what.get(i) or p.get("class") or p.get("subtype") or "building", score=score, files=[c["name"] for c in mine], poly=g, props=p))
    for f in near.get("infrastructure", []):
        if f.name and (base := WORTH.get(f.props.get("class"))):
            crosses = f.props.get("class") in ("bridge", "viaduct")  # a bridge is often called no more than its street
            loose_ = [c for c, x, z in loose if speaks_of(words(c["name"]), f.name, town) and (not crosses or re.search(r"bridge|most|pont|br[uü]ck|brug|puente|bro\b|viaduct", c["name"] + f.name, re.I))]
            loose = [q for q in loose if q[0] not in loose_]
            out.append(dict(name=f.name, also=names(f.props | {"name": f.name}), what=f.props["class"], score=base + 1.6 * math.log2(1 + sum(c["files"] for c in loose_)) - math.hypot(f.geom.centroid.x, f.geom.centroid.y) / 300, files=[c["name"] for c in loose_], poly=f.geom if f.geom.geom_type == "Polygon" else None, geom=f.geom, props=f.props))
    for c, x, z in loose:
        name = re.sub(r"\s*\(.*?\)", "", c["name"])
        out.append(dict(name=name, also=[name], what="no building: a square, a street or a monument", score=1.6 * math.log2(1 + c["files"]) - 1.5 - math.hypot(x, z) / 300, files=[c["name"]], poly=None, geom=shapely.Point(x, z), props={}))
    out.sort(key=lambda q: -q["score"])
    kept: list[dict] = []
    for q in out:  # one line for each thing, however many pieces the map has of it
        if any(set(words(q["name"])) == set(words(k["name"])) for k in kept):
            continue
        kept.append(q)
        if len(kept) == most:
            break
    for q in kept:
        q["town"] = town
    return kept


TOWER = re.compile(r"\b(tower|turm|tour|torre|toren|torn|t[åa]rn|torni|v[eě]ž|veža|wie[zż]a|torony|turn|kula|башня|вежа)\b|turm\b|torget\b", re.I)


CLOSE = re.compile(r"interior|inside|innen|intérieur|altar|organ|nave|choir|crypt|ceiling|detail|door|portal|sign\b|plaque|window|vitrail|statue|bust|tomb|relief|night|nacht|noche|plan\b|map|drawing|engraving|18\d\d|19[0-7]\d", re.I)  # a picture of less than the whole, or not as it is by day


OTHER = re.compile(r"\b(hyundai|suv|cars?|trains?|locomotives?|railroad|railway|bnsf|food|lunch|dinner|breakfast|portrait|selfie|wedding|concert|cats?|dogs?|birds?|macro|toys?|miniatures?|scale model|legos?|doll|airport|aircraft)\b", re.I)  # tagged with a town's name, and no picture of the town: Santa Fe is a car too


YEARS = range(2005, date.today().year + 1)
WORDS = ("castle", "tower", "square", "view", "river", "plaza", "street", "downtown", "oldtown", "architecture", "church", "cathedral", "bridge", "museum", "panorama", "aerial", "houses", "market", "summer", "spring", "unesco", "travel")


@functools.lru_cache(maxsize=256)
def _of_year(place: str, year: int | str) -> tuple:
    """The open photos of a town that carry a year's number: asked for once, for all its landmarks."""
    from .sources import flickr
    try:
        return tuple(flickr.tagged(place, str(year)))
    except (net.Unavailable, OSError, ValueError, SyntaxError):
        return ()


def _all_of(w) -> list:
    """Every open photo that the feeds give for the town: a feed has only the newest twenty of some tags, so it is asked for the town with each year and with each of a
    few common words, once and all together."""
    place = _tag(w)
    last = words(str(w.place.get("locality") or w.place.get("village") or w.place.get("localadmin") or ""))[-1:]
    tags_ = list(dict.fromkeys([place, *(t for t in last if len(t) > 5)])) if place else []  # the last word of a long name is a tag of its own ("krumlov")
    with ThreadPoolExecutor(6) as ex:
        got = [p for some in ex.map(lambda q: _of_year(*q), [(t, y) for t in tags_ for y in (*YEARS, *WORDS)]) for p in some]
    there = ["".join(words(str(w.place.get(k) or ""))) for k in ("region", "country", "county")]
    here = lambda p: any(t and t in "".join(words(p.title + " " + p.tags)) for t in there)  # (Santa Fe is a railway too, and a town in Argentina)
    once = [p for p in {p.page: p for p in got}.values() if not OTHER.search(p.title + " " + p.tags)]
    return sorted(once, key=lambda p: not here(p))


def round_town(w, known: set, most: int = 20) -> list:
    """What came in while the landmarks were looked for and is of none of them: the streets, for the colours and what stands in them."""
    from .sources import flickr
    pool = [p for p in _all_of(w) if p.page not in known and not CLOSE.search(p.title)]
    out, by = [], {}
    for p in pool:
        if len(out) < most and by.get(p.by, 0) < 5:
            try:
                out.append((p, flickr.glance(p)))
            except (net.Unavailable, OSError, ValueError):
                break
            by[p.by] = by.get(p.by, 0) + 1
    return out


def _tag(w) -> str:
    """The town as people write it in one word under their photos."""
    return "".join(words(str(w.place.get("locality") or w.place.get("village") or w.place.get("localadmin") or "")))


def listed(w, q: dict, shut: set, most: int) -> list:
    """Open photos of one landmark, by its names and not yet fetched: from Wikimedia Commons, and what is missing from Flickr's feeds."""
    from .sources import commons, flickr
    out: list = []
    town = q["town"]

    def add(some, glance, host):
        by: dict = {}
        for p in some:
            if by.get(p.by, 0) < 2 and not any(p.page == o.page for o, *_ in out):
                out.append((p, glance, host))
                by[p.by] = by.get(p.by, 0) + 1
    for name in q["files"][:3]:
        if "commons" in shut or len(out) >= most:
            break
        try:
            some = [p for p in commons.of(name) if .4 < p.width / p.height < 2.6]
        except (net.Unavailable, OSError, ValueError):
            shut.add("commons")
            break
        # a spread of them, the large ones first: the first of a list are often ten of one afternoon
        some.sort(key=lambda p: (bool(CLOSE.search(p.title)), -min(max(p.width, p.height), 3000)))
        add(some[::max(1, len(some) // 12)] + some, commons.glance, "commons")
    if len(out) < most and "flickr" not in shut:
        place = _tag(w)
        asked = set()
        for n in q["also"][:3]:
            own = [v for v in words(n) if v not in town and v not in ("the", "of", "and", "de", "la")]
            for tags in ((place, "".join(own)), (place, *[v for v in own if v not in COMMON][:2])):
                if len(out) >= most or tags in asked or not all(tags) or tags == (place,):
                    continue
                asked.add(tags)
                try:
                    some = flickr.tagged(*tags)
                except (net.Unavailable, OSError, ValueError, SyntaxError):
                    shut.add("flickr")
                    return out[:most + 3]
                add([p for p in some if speaks_of(words(p.title + " " + p.tags), n, town) and not OTHER.search(p.title + " " + p.tags)], flickr.glance, "flickr")
        if len(out) < most and place:
            some = [p for p in _all_of(w) if any(speaks_of(words(p.title + " " + p.tags), n, town) for n in q["also"][:3])]
            add(sorted(some, key=lambda p: bool(CLOSE.search(p.title))), flickr.glance, "flickr")
    return out[:most + 3]


def pictures(w, top: list[dict], shut: set, most: int = 6, wait: float = 150.0) -> list[list[tuple[object, bytes]]]:
    """Photos of each landmark, one of each in turn, as many as come in `wait` seconds: the best known get theirs first, and what came is kept for the next time.
    A host that turns three in a row away is left in peace, and the other is asked for what is missing."""
    until = time.monotonic() + wait
    out: list = [[] for _ in top]
    for _ in ("commons", "flickr"):
        before = set(shut)
        todo, no = [listed(w, q, shut, most) if time.monotonic() < until and len(out[i]) < most else [] for i, q in enumerate(top)], {}
        for turn in range(most + 3):
            for i, some in enumerate(todo):
                if turn >= len(some) or len(out[i]) >= most or some[turn][2] in shut or time.monotonic() > until or any(some[turn][0].page == o.page for o, _ in out[i]):
                    continue
                p, glance, host = some[turn]
                try:
                    out[i].append((p, glance(p)))
                    no[host] = 0
                except (net.Unavailable, OSError):
                    no[host] = no.get(host, 0) + 1
                    if no[host] == 3:
                        shut.add(host)
        if shut == before:
            break
    return out


def sheet(some: list[tuple[object, bytes]], into: Path, wide: int = 1500) -> None:
    """Photos in rows of equal height, each with its number, as one picture to look at."""
    import io

    from PIL import Image, ImageDraw, ImageFont
    ims = [Image.open(io.BytesIO(raw)).convert("RGB") for _, raw in some]
    rows, row = [], []
    for i, im in enumerate(ims):
        row.append((i + 1, im))
        if sum(m.width / m.height for _, m in row) > 3.6 or i == len(ims) - 1:
            rows.append(row)
            row = []
    lines = []
    for r in rows:
        tall = min(440, round((wide - 6 * (len(r) - 1)) / sum(m.width / m.height for _, m in r)))
        line = Image.new("RGB", (wide, tall), "white")
        x = 0
        for n, m in r:
            m = m.resize((max(1, round(m.width * tall / m.height)), tall), Image.LANCZOS)
            d = ImageDraw.Draw(m)
            d.rectangle((0, 0, 26, 26), fill="black")
            d.text((8, 4), str(n), fill="white", font=ImageFont.load_default(18))
            line.paste(m, (x, 0))
            x += m.width + 6
        lines.append(line)
    whole = Image.new("RGB", (wide, sum(q.height + 6 for q in lines) - 6), "white")
    y = 0
    for q in lines:
        whole.paste(q, (0, y))
        y += q.height + 6
    whole.save(into, quality=85)


def gather(lat: float, lon: float, when):
    """The light world of dossier.scout, with what the map says of single buildings and things."""
    from . import dossier, geo
    from .sources import overture
    w = dossier.scout(lat, lon, when)
    idx, fr = overture.index(), geo.Frame(lat, lon)
    for k, got in zip(("building_part", "place", "infrastructure"), net.many(lambda t: overture.query(t, fr, 512, idx), ("building_part", "place", "infrastructure"), 3)):
        w.data["near"][k] = got
    return w


def look(at: tuple[float, float], when, into: Path, most: int = 10, photos: bool = True, wait: float = 150.0, reach: float = 450.0, only: str | None = None) -> str:
    """Write what is known by a place's landmarks into a folder, and give back what is worth reading of it."""
    from . import dossier
    from .sources import commons
    w = gather(*at, when)
    near = w.data["near"]
    for k in ("building", "building_part", "infrastructure", "place"):
        near[k] = [f for f in near.get(k, []) if f.geom.distance(shapely.Point(0, 0)) < reach]
    known, shut = [], set()
    if photos:
        try:
            known = commons.known(*at, reach)
        except (net.Unavailable, OSError, ValueError):
            shut.add("commons")
    top = rank(w, known, 60 if only else most)
    if only:
        said = "".join(words(only))
        top = ([q for q in top if speaks_of(words(only), q["name"], set()) or speaks_of(words(q["name"]), only, set())] or [q for q in top if any(said in "".join(words(n)) for n in (*q["also"], q["what"]))])[:3]
    into.mkdir(parents=True, exist_ok=True)
    roads = [f.geom for f in near.get("segment", []) if f.geom.geom_type == "LineString"]
    was = into / "sources.json"
    kept = []
    L, sources = [], json.loads(was.read_text(encoding="utf-8")) if only and was.is_file() else {}
    shots = pictures(w, top, shut, wait=wait) if photos else [[] for _ in top]
    for i, q in enumerate(top, 1):
        slug = "-".join(words(q["name"])[:4])[:40] or f"at-{i}"
        g = q["poly"]
        c = (g or q["geom"]).centroid
        turn, wide, deep, mid = facing(g, roads) if g is not None else (0.0, 0, 0, (c.x, c.y))
        la, lo = w.frame.latlon(*mid)
        spot = f"{la:.6f},{lo:.6f}"
        p = q["props"]
        high = f"{p['height']:.0f} m" if p.get("height") else f"{p['num_floors']} floors" if p.get("num_floors") else "height unknown"
        size = f", {wide:.0f} x {deep:.0f} m, turn {turn:g}, {high}" + (f", {len(p['parts'])} parts" if p.get("parts") else "") if g is not None else ""
        L.append(f"{i}. {q['name']} ({q['what']}) at {spot}{size}")
        kept.append(dict(name=q["name"], slug=slug, what=q["what"], photos=len(shots[i - 1]), at=[float(la), float(lo)], tall=float(p.get("height") or (p.get("num_floors") or 0) * 3.3 or 0), front=round((turn + 180) % 360) if g is not None else None, poly=[[round(float(v), 7) for v in w.frame.latlon(*c)] for c in shapely.get_coordinates(g.exterior)[:, :2]] if g is not None else None))
        if g is not None:
            (into / f"{slug}.json").write_text(_one_line_a_part(draft(q["name"], p, g, spot, turn, mid)), encoding="utf-8")
        if some := shots[i - 1]:
            sheet(some, into / f"{slug}.jpg")
            sources[slug] = [{"url": o.page, "for": q["name"][:120], "title": o.title, "credit": o.credit if "wikimedia" in o.page else f"{o.by}, Flickr, {o.licence}"} for o, _ in some]
            L.append(f"   {len(some)} open photos: {into / f'{slug}.jpg'}")
    if streets := round_town(w, {s["url"] for some in sources.values() for s in some}) if photos and not only and "flickr" not in shut else []:
        sheet(streets, into / "town.jpg")
        sources["town"] = [{"url": o.page, "for": "the streets", "title": o.title, "credit": f"{o.by}, Flickr, {o.licence}"} for o, _ in streets]
        L.append(f"{len(streets)} open photos of the town itself, some of them from farther off: {into / 'town.jpg'}")
    if not only:  # what `place see` goes by when it chooses where to stand (visit.py)
        stood = []
        if photos and "commons" not in shut:
            try:
                stood = commons.cameras(*at, reach)
            except (net.Unavailable, OSError, ValueError):
                pass
        (into / "known.json").write_text(json.dumps(dict(known=kept, cameras=stood)), encoding="utf-8")
    (into / "sources.json").write_text(json.dumps(sources, ensure_ascii=False, indent=1), encoding="utf-8")
    quiet = [n for n in ("commons", "flickr") if n in shut]
    text = ["Best known here, by the map and by what people photograph:", *L]
    if quiet:
        text.append(f"({' and '.join({'commons': 'Wikimedia Commons', 'flickr': 'Flickr'}[n] for n in quiet)} had no time for us just now. After `start` it is asked again for a quarter of an hour, and what comes is put on these sheets: look at them again later.)")
    text.append(f"Each one's outline in its own axes, as a first draft in parts: {into}/NAME.json. Whose photos they are: {into}/sources.json")
    if not only:
        text += ["", dossier.brief(w)]
    (into / "scout.md").write_text("\n".join(text) + "\n", encoding="utf-8")
    return "\n".join(text)


def more(at: tuple[float, float], when, into: Path, wait: float = 900) -> None:
    """Go on asking for the photos that a busy host had no time for, and put them on the sheets, while whoever began the place is at something else."""
    from .sources import commons
    commons.patient, until, last = True, time.monotonic() + wait, None
    while True:
        look(at, when, into, wait=min(300.0, max(until - time.monotonic(), 30.0)))
        q = json.loads((into / "known.json").read_text(encoding="utf-8"))
        n = [k["photos"] for k in q["known"]]
        if min(n, default=9) >= 4 or (n, len(q["cameras"])) == last and q["cameras"] or time.monotonic() + 45 > until:
            return
        last = n, len(q["cameras"])
        time.sleep(45)  # as a guest who was told that the kitchen is busy


def _one_line_a_part(t: dict) -> str:
    say = lambda v: json.dumps(v, ensure_ascii=False)
    return say({k: v for k, v in t.items() if k != "parts"})[:-1] + ', "parts": [\n' + ",\n".join(f"  {say(p)}" for p in t["parts"]) + "\n]}\n"
