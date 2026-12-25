"""What a world's builders and its agent go by: one sheet of facts about a place, each with how it is known and how sure it is.

A builder that has to choose something the map does not say (what the houses are built of, whether the lanes are sealed, which rock
the cliff is) asks here first, `w.fact("house.wall")`, and falls back on its own table when the answer is None. An agent reads the
same sheet (`python -m photocopy dossier`), sees where it is thin, looks at the place and corrects it (touches.py). So a correction
reaches everything that is built from it.

Facts are gathered from the nearest evidence there is: what the map says on the spot, what was measured from above, then what the
almanac counted round about. Names of facts, `*` being house, flats, work or shed and `+` a kind of road (almanac.ROADS):

  place.kind .people .ground     what sort of place it is, people to the square kilometre, what covers the ground
  climate.warm .wet .now .winter
  rock  rock.beds                which stone of the library, and how plainly it is bedded (0 to 1)
  roofs.seen                     linear r, g, b of the roofs from above; each building has its own in props["roof_seen"]
  *.wall *.roof *.roof_shape *.floors *.wall_colour *.roof_colour
  road.+.surface road.+.width
  plants trees trees.planted birds mammals     species, the likeliest first
"""

from __future__ import annotations

import functools
import math
import zlib
from collections import Counter
from typing import NamedTuple

import numpy as np
import shapely
from scipy import spatial

from . import almanac, net, surface
from .almanac import nature

HOW = ("told", "surveyed", "mapped", "counted", "inferred", "invented")  # told: by whoever looked at the place; counted: what is usual round about
WORDS = ((.85, "sure"), (.7, "likely"), (.5, "a fair guess"), (0, "hardly known"))


class Fact(NamedTuple):
    value: object  # the likeliest, a number, or a list of names
    how: str  # one of HOW
    source: str
    sure: float  # 0 to 1: how much of it is likely right
    shares: dict = {}  # of every choice, the likeliest first
    told: int = 0  # how many things on the spot itself say so
    near: float = 0  # and how many within some 40 km
    detail: str = ""

    @property
    def best(self):
        return self.value

    def says(self) -> str:
        return next(w for s, w in WORDS if self.sure >= s)


def fact(w, name: str) -> Fact | None:
    """What is known of one thing here, or None. What an agent told comes before all else."""
    said = (w.data.get("told") or {}).get(name)
    if said is not None:
        return _told(said, name)
    f = (w.data.get("dossier") or {}).get(name)
    return Fact(**f) if f else None


def _told(said, name: str = "") -> Fact:
    v = said.get("value", said) if isinstance(said, dict) else said
    why = said.get("why", "") if isinstance(said, dict) and "value" in said else ""
    if isinstance(v, dict):
        total = sum(v.values()) or 1
        s = dict(sorted(((k, round(n / total, 3)) for k, n in v.items()), key=lambda t: -t[1]))
    else:
        s = {v: 1.0} if isinstance(v, str) else {}
    if s:  # whoever reads it may ask after every choice there is
        s.update({k: 0.0 for k in almanac.TABLES.get(name.rpartition(".")[2], ((), ()))[1] if k not in s})
    return Fact(next(iter(s)) if isinstance(v, dict) else v, "told", "the agent", .95, s, detail=why)


# ------------------------------------------------------------------------------------------------ gathering

def learn(w) -> dict:
    """Fill w.data["dossier"]. What cannot be had is left out; nothing here stops a world from being built."""
    out: dict[str, dict] = {}

    def put(name, value, how, source, sure, **more):
        out[name] = dict(value=value, how=how, source=source, sure=round(float(sure), 2), **more)
    for part in (_place, _climate, _rock, _homes, _roads, _living):
        try:
            part(w, put)
        except (net.Unavailable, LookupError, ValueError) as e:
            out.setdefault("missing", dict(value=[], how="mapped", source="", sure=1.0))["value"].append(f"{part.__name__[1:]}: {type(e).__name__}: {e}")
    w.data["dossier"] = out
    w.credits["almanac"] = almanac.CREDIT
    return out


KINDS = ((40, "open country"), (250, "scattered houses"), (1500, "a village"), (4500, "a town"), (12000, "a city"), (1e9, "a crowded city"))
COVER = {10: "trees", 20: "shrubs", 30: "grass", 40: "fields", 50: "built", 60: "bare", 70: "snow", 80: "water", 90: "wetland", 95: "mangroves", 100: "moss"}


def _place(w, put):
    from .sources import crowd
    c = (w.data.get("covers") or [None])[0]
    if c is not None:
        v, n = np.unique(c, return_counts=True)
        s = dict(sorted(((COVER.get(int(k), "other"), round(float(m) / c.size, 3)) for k, m in zip(v, n) if m > .004 * c.size), key=lambda t: -t[1]))
        put("place.ground", next(iter(s)), "surveyed", "WorldCover", .85, shares=s, detail="of the square kilometre round here")
    d = crowd.per_km2(w.frame, 4096)
    if d is not None and d.any():  # a land without a census in it is all noughts
        n = d.shape[0]
        core = float(d[n // 2 - 17:n // 2 + 17, n // 2 - 17:n // 2 + 17].mean())
        wide = float(d.mean())
        w.credits["crowd"] = crowd.CREDIT
        put("place.people", round(core), "surveyed", "High Resolution Settlement Layer", .8, detail=f"to the square kilometre within 500 m; {wide:,.0f} within 4 km")
    else:  # no census here: from the houses
        area = sum(f.geom.area for f in (w.data.get("near") or {}).get("building", []))
        core = area / 38 / (2 * w.grids[0].half / 1000) ** 2 if w.grids else 0
        put("place.people", round(core), "inferred", "Overture Maps", .4, detail="to the square kilometre within 500 m, one to every 38 m² of ground built on")
    put("place.kind", next(k for most, k in KINDS if core < most), "inferred", "people to the square kilometre", .75)


MONTHS = "January February March April May June July August September October November December".split()


def _climate(w, put):
    from .sources import climate
    m = climate.months(w.frame.lat, w.frame.lon, w.origin_elevation)
    warm, wet, now = m["warm"], m["wet"], w.when.month - 1
    w.credits["climate"], w.credits["rain"] = climate.CREDIT, climate.RAIN
    hot, cold = int(np.argmax(warm)), int(np.argmin(warm))
    source = "NOAA weather stations"
    put("climate.warm", round(float(warm.mean()), 1), "surveyed", source, .9, detail=f"degrees over the year: {warm[hot]:.0f} in {MONTHS[hot]}, {warm[cold]:.0f} in {MONTHS[cold]}")
    put("climate.wet", round(float(wet.mean()), 2), "surveyed", source, .85, detail=f"the share of days with rain or snow: {wet.max():.0%} in {MONTHS[int(np.argmax(wet))]}, {wet.min():.0%} in {MONTHS[int(np.argmin(wet))]}")
    # what has grown is green for a month after the rain
    dry = float(warm[now]) / 25 - 3.2 * float((wet[now] + wet[now - 1]) / 2)
    put("climate.now", MONTHS[now], "surveyed", source, .8, detail=f"usually {warm[now]:.0f} degrees with rain or snow on {wet[now]:.0%} of days; " + (
        "frozen" if warm[now] < -2 else "dry, the grass likely yellow" if dry > .35 else "green" if warm[now] > 7 else "bare, before the leaves or after them"))
    put("climate.winter", int((warm < 0).sum()), "surveyed", source, .85, detail="months that freeze")


def _rock(w, put):
    from .almanac import rock
    from .sources import climate
    r = rock.at(w.frame.lat, w.frame.lon, float(climate.months(w.frame.lat, w.frame.lon, w.origin_elevation)["wet"].mean()))
    if not r["kinds"]:
        return
    kinds = r["kinds"]
    names = "; ".join(f"{q['name']} ({q['age']}): {q['lith']}" for q in r["formations"][:2])
    put("rock", next(iter(kinds)), "mapped" if names else "counted", "Macrostrat" if names else "GLiM", r["sure"], shares=kinds,
        detail=names or "from the world's map of rock kinds, which knows sediments from granite but not one cliff from the next")
    put("rock.beds", round(sum(v * rock.BEDS.get(k, .3) for k, v in kinds.items()) / max(sum(kinds.values()), 1e-6), 2), "inferred", "the kind of rock", .5 * r["sure"] + .2, detail="0 massive, 1 in plain layers")


TAG = {"wall": ("facade_material", almanac.OF_WALL, almanac.WALLS), "roof": ("roof_material", almanac.OF_ROOF, almanac.ROOFS), "roof_shape": ("roof_shape", almanac.OF_SHAPE, almanac.SHAPES)}


def tallies(buildings: list) -> tuple[dict[tuple[str, str], Counter], Counter]:
    """What the map says of the buildings here: counts by (table, kind), and how many of each kind stand."""
    out: dict[tuple[str, str], Counter] = {}
    n = Counter()
    for f in buildings:
        p = f.props
        fl = p.get("num_floors")
        kind = almanac.HOMES[almanac.kind_of(p.get("class"), p.get("subtype"), f.geom.area, fl or (p.get("height") or p.get("seen_height") or 0) / 3.2)]
        n[kind] += 1
        say = {t: words[i] for t, (tag, of, words) in TAG.items() if (i := of.get(p.get(tag), -1)) >= 0}
        if fl and fl >= 1:
            say["floors"] = almanac.FLOORS[int(np.searchsorted(almanac.FLOOR_FROM, fl, "right")) - 1]
        for t, tag in (("wall_colour", "facade_color"), ("roof_colour", "roof_color")):
            if (i := almanac.paint_of(p.get(tag))) >= 0:
                say[t] = almanac.PAINTS[i]
        for t, v in say.items():
            out.setdefault((t, kind), Counter())[v] += 1
    return out, n


def _homes(w, put):
    from .sources import natives
    land = natives.lands(round(w.frame.lat, 2), round(w.frame.lon, 2))[0]
    told, stand = tallies((w.data.get("mid") or {}).get("building") or (w.data.get("near") or {}).get("building") or [])
    for kind in almanac.HOMES:
        for table in ("wall", "roof", "roof_shape", "floors", "wall_colour", "roof_colour"):
            here = told.get((table, kind), {})
            a = almanac.likely(table, kind, w.frame.lat, w.frame.lon, land, here)
            most = a.told >= max(8, .3 * stand[kind])
            put(f"{kind}.{table}", a.best, "mapped" if most else "counted", "Overture Maps", a.sure, shares=a.shares, told=a.told, near=a.near)


def _roads(w, put):
    from .sources import natives
    lat, lon = w.frame.lat, w.frame.lon
    land = natives.lands(round(lat, 2), round(lon, 2))[0]
    roads = [f for f in (w.data.get("mid") or {}).get("segment", []) if f.props.get("subtype") == "road"]
    told: dict[tuple[str, str], Counter] = {}
    for f in roads:
        k = almanac.OF_ROAD.get(f.props.get("class"))
        if k is None:
            continue
        for r in (f.props.get("road_surface") or [])[:1]:
            if (i := almanac.OF_SURFACE.get(r.get("value"), -1)) >= 0 and not r.get("guessed"):
                told.setdefault(("surface", almanac.ROADS[k]), Counter())[almanac.SURFACES[i]] += 1
        for r in (f.props.get("width_rules") or [])[:1]:
            if r.get("value") and .5 < r["value"] < 60:
                told.setdefault(("width", almanac.ROADS[k]), Counter())[almanac.WIDTHS[int(np.searchsorted(almanac.WIDTH_FROM, r["value"], "right")) - 1]] += 1
    # streets to the hundredth of a degree, the almanac's measure of how thick a town is
    size = (2 * w.grids[1].half / 1112) ** 2 / max(math.cos(math.radians(lat)), .1) if len(w.grids) > 1 else 0
    thick = sum(f.props.get("class") in ("residential", "unclassified") for f in roads) / size if size and roads else None
    for kind in almanac.ROADS:
        here = told.get(("surface", kind), {})
        a = almanac.likely("surface", kind, lat, lon, land, here)
        a = almanac.unsaid(a, lat, lon, thick if kind in ("tertiary", "residential", "service") else None)
        put(f"road.{kind}.surface", a.best, "counted", "Overture Maps", a.sure, shares=a.shares, told=a.told, near=a.near)
        a = almanac.likely("width", kind, lat, lon, land, told.get(("width", kind), {}))
        put(f"road.{kind}.width", a.best, "counted", "Overture Maps", a.sure, shares=a.shares, told=a.told, near=a.near, detail="metres")


def _living(w, put):
    from . import flora
    here, (species, genera) = flora.at(w.frame.lat, w.frame.lon), _woods()
    tree = lambda k: k in species or k.split()[0] in genera
    rec = w.data.get("records") or {}
    source = w.data.get("records_from") or "GBIF"
    put("place.nature", here.region.name, "mapped", "Ecoregions 2017", .9)
    garden = [k.name for k in nature.met(w.frame.lat, w.frame.lon, "plants", wild=False, km=30) if k.count >= 2 and tree(k.name)]
    if garden:
        put("trees.planted", garden[:12], "surveyed", "iNaturalist", .6, detail="met in streets and gardens")
    for group in ("plants", "birds", "mammals"):
        got = rec.get(group) or []
        if not got:
            continue
        n = sum(k.count for k in got)
        sure = float(np.interp(math.log10(n + 1), [0, 1.5, 3, 4], [.3, .55, .8, .9]))
        many = [k.name for k in got if k.count >= 2]
        if group == "plants":
            put("trees", [k for k in many if tree(k)][:12], "surveyed", source, sure, detail=f"{n:,} people's sightings; what is showy or by the path is met more often")
            many = [k for k in many if not tree(k)]
        put(group, many[:14], "surveyed", source, sure, detail=f"{n:,} people's sightings")


@functools.lru_cache(1)
def _woods() -> tuple[set[str], set[str]]:
    """The trees of our tables by their scientific names, and the genera that hold nothing but trees there."""
    from . import flora, flora_trees
    from .sources import natives
    text = "\n".join(v for v in vars(flora_trees).values() if isinstance(v, str))
    species = {k for k in natives.species() if k in text}
    return species, {k.split()[0] for k in species} - {q.latin.split()[0] for q in flora.catalogue()}


# ------------------------------------------------------------------------------------------------ what no map says

TAGS = {"paved": "paved", "stones": "paving_stones", "gravel": "gravel", "earth": "dirt"}
BARE = ("unpaved", "gravel", "dirt")
DRIVEN = ("motorway", "primary", "tertiary", "residential", "service")


def unsaid(w) -> None:
    """Give the roads that nobody described the surface such roads have here. A street keeps one from end to end, that of its described part
    if it has one, and a quarter keeps to its own; a lane in open country is oftener bare than a street in town, and a one-way street hardly ever."""
    # a slow swell over the ground from 0 to 1, so that sealed streets lie together
    rng = np.random.default_rng(int(abs(w.frame.lat) * 1000 + abs(w.frame.lon) * 1000))
    waves = [(rng.uniform(0, 6.28), rng.uniform(0, 6.28), 2 * math.pi / rng.uniform(500, 1800)) for _ in range(6)]
    swell = lambda x, z: float(np.clip(.5 + sum(math.sin((x * math.cos(a) + z * math.sin(a)) * k + b) for a, b, k in waves) / 6, 0, 1))
    done, asked = 0, 0
    middle, known, spots, kinds, bared = {}, {}, [], [], []
    for f in [f for scope in ("near", "mid") for f in (w.data.get(scope) or {}).get("segment", [])]:
        k = almanac.OF_ROAD.get(f.props.get("class"))
        if f.props.get("subtype") != "road" or k is None or almanac.ROADS[k] not in DRIVEN or surface.raised(f):
            continue
        q = f.geom.interpolate(.5, normalized=True) if f.geom.geom_type == "LineString" else f.geom.centroid
        said = next((r["value"] for r in f.props.get("road_surface") or [] if r.get("value") not in (None, "unknown") and not r.get("guessed")), None)
        if f.name:
            middle.setdefault(f.name, []).append((q.x, q.y))
            if said in surface.SURFACE:
                known.setdefault(f.name, []).append((q.x, q.y, said))
        if said:
            spots.append((q.x, q.y)), kinds.append(almanac.ROADS[k]), bared.append(said in BARE)
    middle, tree = {n: np.mean(q, 0) for n, q in middle.items()}, spatial.cKDTree(spots) if spots else None
    kinds, bared = np.array(kinds), np.array(bared, float)
    for scope in ("near", "mid"):
        for f in (w.data.get(scope) or {}).get("segment", []):
            p, k = f.props, almanac.OF_ROAD.get(f.props.get("class"))
            if p.get("subtype") != "road" or k is None or almanac.ROADS[k] not in DRIVEN or surface.raised(f):
                continue
            had = p.get("road_surface") or []
            if any(r.get("value") not in (None, "unknown") and not r.get("guessed") for r in had):  # bricks and slabs too, which only a touch tells of
                continue
            kind = almanac.ROADS[k]
            said = fact(w, f"road.{kind}.surface")
            if said is None or not said.shares:
                continue
            asked += 1
            s = dict(said.shares)
            loose = s.pop("unpaved", 0)  # of what, nobody said: as the others here, or half and half
            of = s.get("gravel", 0) + .3, s.get("earth", 0) + .3
            s["gravel"], s["earth"] = s.get("gravel", 0) + loose * of[0] / sum(of), s.get("earth", 0) + loose * of[1] / sum(of)
            bare = s["gravel"] + s["earth"]
            q = f.geom.interpolate(.5, normalized=True) if f.geom.geom_type == "LineString" else f.geom.centroid
            same = [v for x, z, v in known.get(f.name, ()) if math.hypot(x - q.x, z - q.y) < 600] if f.name else []
            if same and said.how != "told":  # (its next piece, which somebody has walked)
                if (pick := max(sorted(set(same)), key=same.count)) != "paved" or had or kind == "service":
                    p["road_surface"] = [dict(value=pick, between=None, guessed=True)]
                done += pick != "paved"
                continue
            if said.how != "told" and kind in ("residential", "service"):
                odds = math.log(max(bare, 1e-4) / max(1 - bare, 1e-4)) + (.7 if p.get("country") else -.3 - max(0, 1.2 - 3 * bare)) - (2 if surface.one_way(f) else 0)  # (in a town where nearly all are sealed, a bare one is what a mapper makes a note of)
                if tree is not None and len(i := np.array([i for i in tree.query_ball_point((q.x, q.y), 400) if kinds[i] == kind], int)):
                    usual = min(max(bare, .01), .99)  # what stands to be said of the streets round the corner
                    here = (bared[i].sum() + 2 * usual) / (len(i) + 2)
                    odds += math.log(here / (1 - here)) - math.log(usual / (1 - usual))
                new = 1 / (1 + math.exp(-odds))
                s = {c: v * (new / max(bare, 1e-9) if c in ("gravel", "earth") else (1 - new) / max(1 - bare, 1e-9)) for c, v in s.items()}
            name, at = f.name or p.get("id") or f"{q.x:.0f}", middle[f.name] if f.name else (q.x, q.y)
            u = (.55 * swell(*at) + .45 * (zlib.crc32(name.encode()) % 1000) / 1000)
            u = .5 + .5 * math.erf((u - .5) / .205 / math.sqrt(2))  # two draws added crowd the middle (spread wide and cut off at the ends, one street in twelve was bare wherever any was)
            pick = "paved"
            for c in ("earth", "gravel", "stones", "paved"):
                u -= s.get(c, 0)
                if u < 0:
                    pick = c
                    break
            if pick == "paved":  # which is what a street is taken for anyway; and a drive in open country is not
                if had or kind == "service":
                    p["road_surface"] = [dict(value="paved", between=None, guessed=True)]
                continue
            p["road_surface"] = [dict(value=TAGS[pick], between=None, guessed=True)]
            done += 1
    if asked:
        w.note("surface of roads nobody described", "inferred", "Overture Maps", f"{done} of {asked} left bare or laid with stones, by what such roads are round here; which ones is made up")


# ------------------------------------------------------------------------------------------------ to be read

def _mix(f: Fact, most: int = 4) -> str:
    return ", ".join(f"{k} {v:.0%}" for k, v in list(f.shares.items())[:most] if v >= .04)


def _hex(rgb) -> str:
    return "#" + "".join(f"{round(255 * (12.92 * v if v < .0031308 else 1.055 * v ** (1 / 2.4) - .055)):02x}" for v in rgb[:3])


def brief(w) -> str:
    """The sheet as an agent reads it, a page long."""
    d = {k: fact(w, k) for k in {**(w.data.get("dossier") or {}), **(w.data.get("told") or {})} if k != "missing"}
    p, L = w.place, []
    where = ", ".join(dict.fromkeys(str(p[k]) for k in ("neighborhood", "village", "locality" if p.get("locality") or p.get("village") else "localadmin", "region", "country") if p.get(k)))
    L += [f"# {where or 'A place'}  ({w.frame.lat:.4f}, {w.frame.lon:.4f}, {w.origin_elevation:.0f} m up)", ""]
    line = lambda name, text: L.append(f"{name}: {text} [{d[key].says()}{', told by you' if d[key].how == 'told' else f', {d[key].told} here say so' if d[key].told else ''}]")
    for key, name in (("place.kind", "Kind of place"), ("place.people", "People"), ("place.ground", "Ground"), ("place.nature", "Nature"), ("climate.warm", "Warmth"), ("climate.wet", "Rain"), ("climate.now", "Now"),
                      ("rock", "Rock"), ("rock.beds", "Its beds")):
        if f := d.get(key):
            line(name, (_mix(f) if f.shares else str(f.value)) + (f" ({f.detail})" if f.detail else ""))
    _, stand = tallies((w.data.get("near") or {}).get("building") or [])
    names = dict(house="Houses", flats="Flats", work="Shops, offices, halls", shed="Sheds and halls")
    for kind in almanac.HOMES:
        if not stand[kind]:
            continue
        L.append(f"\n{names[kind]} ({stand[kind]} within {w.grids[0].half:.0f} m)")
        for t, name in (("wall", "  walls"), ("wall_colour", "  colours"), ("roof_shape", "  roofs"), ("roof", "  covered with"), ("roof_colour", "  roof colours"), ("floors", "  floors")):
            key = f"{kind}.{t}"
            if key in d:
                line(name, _mix(d[key]))
    if f := d.get("roofs.seen"):
        L.append(f"\nRoofs from above: {_hex(f.value)} on the whole ({f.detail}) [{f.says()}]; go by this and not by the colours counted")
    have = Counter(almanac.ROADS[k] for f in (w.data.get("near") or {}).get("segment", []) if (k := almanac.OF_ROAD.get(f.props.get("class"))) is not None)
    if have:
        L.append("\nRoads")
        for kind, n in have.most_common():
            key = f"road.{kind}.surface"
            if key in d:
                line(f"  {kind} ({n} pieces)", _mix(d[key]) + (f"; {_mix(d[k], 2)} m wide" if (k := f"road.{kind}.width") in d else ""))
    L.append("")
    for key in ("trees", "trees.planted", "plants", "birds", "mammals"):
        if key in d:
            line({"trees.planted": "Planted trees"}.get(key, key.capitalize()), ", ".join(d[key].value[:10] if isinstance(d[key].value, list) else [str(d[key].value)]))
    return "\n".join(L)


def scout(lat: float, lon: float, when):
    """A world with nothing in it but what a sheet of facts needs: some twenty seconds, against minutes for the whole."""
    from . import geo
    from .build import World, locate_names
    from .raster import Grid
    from .sources import dem, imagery, overture
    fr = geo.Frame(lat, lon)
    w = World(fr, when, None)
    w.grids = [Grid(512, 1024), Grid(4096, 1024)]
    idx = overture.index()
    asked = [lambda: locate_names(fr), lambda: overture.query("building", fr, 4096, idx), lambda: overture.query("segment", fr, 4096, idx),
             lambda: imagery.worldcover(fr, Grid(512, 256)), lambda: float(np.median(dem.terrarium(fr, Grid(60, 16))))]

    def one(q):
        try:
            return q()
        except (net.Unavailable, OSError):
            return None
    place, houses, roads, cover, up = net.many(one, asked, 5)
    near = lambda fs: [f for f in fs or [] if f.geom.distance(shapely.Point(0, 0)) < 512]
    w.place, w.origin_elevation = place or {}, up or 0.0
    w.data = dict(mid=dict(building=houses or [], segment=roads or []), near=dict(building=near(houses), segment=near(roads)), covers=[cover, None],
                  records={g: nature.met(lat, lon, g, None if g == "plants" else when.month) for g in nature.GROUPS}, records_from="iNaturalist")
    learn(w)
    return w
