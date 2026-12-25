"""Observation and television towers: a slender shaft, a pod near its top and a mast over it.

The map knows such a tower by its outline and its height alone, and drew the Space Needle as a thick cylinder. teletowers.json (written by
tools/horizon/teletowers.py) tells the great ones of the world in the words of a place file (things.py); each stands in every world that
can see it, up to thirty kilometres off. One that is not in that list and says by its name what it is gets a shaft, a pod and a mast after its
height and its outline (`plain`). Whatever a place file tells goes before both."""

from __future__ import annotations

import json
import math
import re
from functools import lru_cache
from pathlib import Path

import shapely

LOW = 12.0  # metres: what of a tower counts as standing on the ground: a pod high up takes nothing away from the houses under it
SLIM = 3.2  # times as high as it is broad, at the least
LEAST = 75.0  # metres
SCOPES = ("near", "mid", "giants")
SURE = re.compile(r"fernmelde|fernsehturm|telecommunications? tower|\b(tv|television|telecom|telstra|communications?) tower\b|\bt[ée]l[ée]tor|televizijos bok|t[ée]l[ée]torony|tv-?t(orn|år|ower)|torre de (tv|televis|telecom|comunica|las comunica)|tour (de )?t[eé]l[eé]|(vysílač|vysielač)$"
                  r"|telewizyjn\w* wież|wieża telewizyjna|tv kulesi|teleminor|телебашн|телев[еи]жа|телекула|电视塔|電視塔|テレビ塔|방송탑|برج (التلفزيون|مخابرات)", re.I)
LIKELY = re.compile(r"observation tower|\b(sky|space|olympic|panorama|vista|view)[- ]?(tower|needle)\b|aussichtsturm|展望塔|观光塔|觀光塔|タワー$|전망대$", re.I)
LIVED = {"apartments", "residential", "office", "hotel", "retail", "commercial", "church", "cathedral", "dormitory", "hospital", "industrial", "warehouse", "house"}


@lru_cache(1)
def table() -> list[dict]:
    return json.loads((Path(__file__).parent / "teletowers.json").read_text(encoding="utf-8"))


def seen(lat: float, lon: float) -> list[tuple[float, dict]]:
    """The great towers that stand on the horizon of a spot or nearer, and how far off."""
    from . import earth
    out = []
    for t in table():
        a, b = (float(v) for v in t["at"].split(","))
        if abs(a - lat) < .4 and (d := earth.apart((a, b), (lat, lon))) < min(90 * t["high"], earth.HORIZON):
            out.append((d, t))
    return out


def _names(p: dict) -> list[str]:
    n = p.get("names") or {}
    return [v for v in (n.get("primary"), *dict(n.get("common") or {}).values()) if v]


def is_one(p: dict, shape) -> bool:
    """Whether what the map draws is such a tower: high, slender, named for it, and nobody lives or works in it floor by floor."""
    high, names = p.get("height") or 0, " ".join(_names(p))
    if high < LEAST or not names or not (sure := SURE.search(names)) and not LIKELY.search(names):
        return False
    if p.get("class") in LIVED or (p.get("num_floors") or 0) > 16:
        return False
    if (built := dict(p.get("source_tags") or ()).get("tower:construction", "")) and "lattice" in built or "guyed" in built:
        return False
    if shape.geom_type == "Point":
        return bool(sure) and high >= 90
    a, b = _sides(shape)
    return a < high / SLIM and (bool(sure) or b > .6 * a)


def _sides(shape) -> tuple[float, float]:
    c = shapely.get_coordinates(shape.minimum_rotated_rectangle)[:3]
    if len(c) < 3:
        return 0.0, 0.0
    a, b = (float(math.dist(c[i], c[i + 1])) for i in (0, 1))
    return max(a, b), min(a, b)


def plain(high: float, wide: float) -> list[dict]:
    """The parts of a tower of which only its height is known and the breadth of its outline, which is its shaft's or its pod's."""
    r = lambda v: round(float(v), 2)
    foot = min(max(.029 * high, 2.6), 7.4)
    pod = wide / 2 if 1.5 * foot < wide / 2 < .13 * high else min(max(.056 * high, 5.5), 15)
    if wide and wide / 2 <= 1.5 * foot:
        foot = max(min(foot, wide / 2), .016 * high)
    neck, at, tall = .6 * foot, .7 * high, max(.05 * high, 7)
    grey, pale, pane = "#b1ab9e", "#c0bdb3", "#39444b"
    n = 3 if tall > 9 else 2
    each = tall / n
    part = lambda colour, *line, of="concrete": {"is": "round", "of": of, "colour": colour, "line": [[r(a), r(b)] for a, b in line]}
    out = [part(grey, *[(neck + (foot - neck) * (1 - k / 7) ** 1.7, at * k / 7) for k in range(8)]),
           part(grey, (neck, at - .035 * high), (.62 * pod, at - .008 * high), (.93 * pod, at)),
           part(pane, (.9 * pod, at), (.95 * pod, at + tall), of="glass")]
    for i in range(n + 1):
        a, y = pod * (.94 + .06 * i / n), at + i * each
        out.append(part(pale, (.8 * pod, y), (a, y + .02), (a, y + (.5 * each if i < n else .7)), (.8 * pod, y + (.5 * each if i < n else .7) + .02)))
    m = max(16, int(pod * 2.4))
    out.append({"is": "bar", "of": "metal", "colour": "#8d9294", "sort": "rail", "wide": 1.2, "times": {"n": m, "round": [0, 0]},
                "from": [r(-.98 * pod * math.sin(math.pi / m)), r(at + tall + 1.3), r(.98 * pod * math.cos(math.pi / m))], "to": [r(.98 * pod * math.sin(math.pi / m)), r(at + tall + 1.3), r(.98 * pod * math.cos(math.pi / m))]})
    top = at + tall
    out += [part(pale, (.6 * pod, top), (.58 * pod, top + .02 * high), (.8 * neck, top + .03 * high)),
            part(grey, (.8 * neck, top + .02 * high), (.6 * neck, .82 * high))]
    for i in range(3 if high > 110 else 1):
        y = top + (.05 + .016 * i) * high
        out.append(part(grey, (.5 * neck, y - .5), (pod * (.5 - .07 * i), y), (pod * (.5 - .07 * i), y + .4), (.5 * neck, y + .5)))
    k = 5
    for i in range(k):
        a, b = (.82 + .18 * i / k) * high, (.82 + .18 * (i + 1) / k) * high
        out.append(part("#b2382a" if i % 2 == 0 else "#dddcd6", (.3 * neck * (1 - .7 * i / k), a), (.3 * neck * (1 - .7 * (i + 1) / k), b), of="metal"))
    return out


def _told(w) -> list[tuple[object, str]]:
    out = []
    for t in w.data.get("touches") or []:
        if "thing" in t:
            try:
                out.append((shapely.Point(*(float(v) for v in w.frame.xz(*(float(v) for v in t["at"].split(","))))), str(t["thing"]).lower()))
            except (KeyError, TypeError, ValueError):
                continue
    return out


def _clear(w, c, pod: float, high: float) -> None:
    """Takes the map's own tower at a spot away, whole or in parts. What it stands in, a hall or a shop, stays, at a height of its own."""
    ring = c.buffer(max(pod, 6) + 3)
    ours = lambda f: f.geom.geom_type == "Point" and f.geom.distance(c) < 30 or f.geom.geom_type != "Point" and f.geom.intersection(ring).area > .6 * f.geom.area
    for scope in SCOPES:
        d = w.data.get(scope) or {}
        gone, cut = set(), set()
        for f in d.get("building") or []:
            if f.geom.distance(c) > 2:
                continue
            if ours(f) or f.geom.area < 5 * ring.area and (f.props.get("height") or 0) > .45 * high:
                gone.add(f.props.get("id"))
            elif (f.props.get("height") or 0) > .45 * high:  # the roof of a shopping street with a tower on it is not as high as the tower
                f.props.update(height=min(16.0, .1 * high), num_floors=None)
            else:
                cut.add(f.props.get("id"))
        if d.get("building"):
            d["building"] = [f for f in d["building"] if f.props.get("id") not in gone]
        if d.get("building_part"):
            d["building_part"] = [f for f in d["building_part"] if f.props.get("building_id") not in gone and not (f.props.get("building_id") in cut and f.geom.distance(c) < pod + 30 and (f.props.get("height") or 0) > max(30, .15 * high) and f.geom.intersection(c.buffer(pod + 30)).area > .8 * f.geom.area)
                                  and not (f.geom.distance(c) < pod and (f.props.get("height") or 0) > .45 * high)]
        if d.get("infrastructure"):
            d["infrastructure"] = [f for f in d["infrastructure"] if not ((f.props.get("class") or "") in ("communication_tower", "observation", "tower", "mast", "communication_pole", "radar", "viewpoint") and ours(f))]


def find(w) -> list[str]:
    """Every such tower that this world has or sees, taken out of the map's houses and stood up as a thing (things.py)."""
    from .things import measured
    said, names, guessed = _told(w), [], []
    free = lambda c, called: not any(q.distance(c) < 45 or q.distance(c) < 400 and any(n.lower() in name for n in called) for q, name in said)
    lat, lon = (float(v) for v in w.frame.latlon(0.0, 0.0))
    for away, t in seen(lat, lon):
        c = shapely.Point(*(float(v) for v in w.frame.xz(*(float(v) for v in t["at"].split(",")))))
        if not free(c, [t["thing"], *t.get("also", ())]):
            continue
        b = measured(t["parts"])[1]
        _clear(w, c, min(max(b[3], b[5]), 32), t["high"])
        said.append((c, t["thing"].lower()))
        names.append(t["thing"])
        w.data.setdefault("touches", []).append({"thing": t["thing"], "at": t["at"], "turn": t.get("turn", 0), "instead": "part", "parts": t["parts"], "why": "a tower that its city is known by", "_low": LOW, "_afar": True})
    for scope in SCOPES:
        for f in [q for k in ("building", "infrastructure") for q in (w.data.get(scope) or {}).get(k) or []]:
            if not is_one(f.props, f.geom) or not free(c := f.geom.centroid, []):
                continue
            high = min(float(f.props["height"]), 460.0)
            wide = 0.0 if f.geom.geom_type == "Point" else sum(_sides(f.geom)) / 2
            parts = plain(high, wide)
            _clear(w, c, measured(parts)[1][3], high)
            said.append((c, ""))
            la, lo = w.frame.latlon(c.x, c.y)
            guessed.append(_names(f.props)[0])
            w.data.setdefault("touches", []).append({"thing": guessed[-1][:60], "at": f"{float(la):.6f},{float(lo):.6f}", "instead": "part", "parts": parts, "why": "the map says that a television or observation tower stands here", "_low": LOW, "_afar": True})
    if names:
        w.note("observation and television towers", "surveyed", "OpenStreetMap", f"{', '.join(names)}: heights and breadths as mapped and published, shapes after open photos")
    if guessed:
        w.note("other towers of that kind", "inferred", "Overture Maps", f"{', '.join(guessed)}: the height is the map's; shaft, pod and mast are those of such towers in general")
    return names + guessed
