"""Which plants belong where: from a latitude, longitude and height to the real species that grow there, with their Latin names.

The world's 846 ecoregions (`sources/ecoregions.py`) are sorted into some hundred and thirty floras (`flora_where.py`),
each with its grass, its trees (`flora_trees.py`) and its brush and flowers (`flora_plants.py`). Up a mountain one flora
gives way to the next. A place gets a handful of them: what a botanist would name first, that stands on the ground there
is, at that height, in that month. Nobody mapped single plants, so which one stands where is made up; that these kinds
grow here is inferred. Each choice is checked against Kew's list of where every plant is native (`sources/natives.py`), which goes by
states and countries: what Kew does not have here gives way to a native cousin or is left out. Where people have recorded what they saw (`sources/gbif.py`), that weighs more than any table.
"""

from __future__ import annotations

import functools
import math
import re
from dataclasses import dataclass, field, replace
from fnmatch import fnmatchcase

import numpy as np

from .buildings import linear
from .flora_plants import BY_HAND, PLANTS
from .flora_towns import CITIES
from .flora_trees import TOWNS, TREES
from .flora_where import EDGES, FLORAS, SWARDS
from .sources import ecoregions, natives
from .surface import FIELD, FOREST, GRASS, GRAVEL, ROCK, SAND, SCRUB, SOIL

GROUND = {"S": SCRUB, "G": GRASS, "F": FOREST, "T": SOIL, "A": SAND, "R": ROCK, "V": GRAVEL, "C": FIELD, "M": 16}  # 16: plants.MOWN
# the looks the viewer can grow (viewer/src/plant-grow.ts), and how far a bush of each spreads from its foot, in its own heights
BUSH = dict(sage=.95, shrub=.66, cushion=.98, fern=.8, broad=.6, wand=.45, rabbitbrush=.65, heather=1.1, gorse=.7, broom=.6, bracken=.5, hummock=1.2, tussock=.8, creosote=.7, ocotillo=.35,
            rosette=.8, swords=.8, flax=.7, treefern=.9, rush=.4, yucca=.35, pricklypear=.9, cholla=.5, saguaro=.12, barrel=.45, hedgehog=.6, fanpalm=.8, sclero=.7, lavender=.8, dwarf=1.7, krummholz=1.4, saltbush=.9, protea=.55, banksia=.6, broadshrub=.7, bamboo=.4, mangrove=.8)
FLOWER = set("thistle disc spike poppy umbel lupine paintbrush balsamroot foxglove bell cotton iris lily aster tulip everlasting fireweed goldenrod clover mossy scabious".split())
TWIG, OCHRE = (.095, .075, .055), "#94803c"


@dataclass(frozen=True, eq=False)
class Flora:
    """One line of FLORAS."""
    name: str
    kind: str
    high: str
    line: tuple  # latitudes and the height of the last trees at each
    cover: dict  # by class: the share of the ground its brush covers
    sward: str
    tall: float
    low: str
    town: str
    where: tuple

    def treeline(self, lat: float) -> float:
        return -1e4 if self.high == self.name and self.kind == "alpine" else float(np.interp(lat, *self.line))


@dataclass(frozen=True, eq=False)
class Plant:
    """One line of PLANTS."""
    name: str
    latin: str
    form: str
    colour: tuple | None  # a flower's own
    leaf: tuple | None
    h: tuple
    wide: float
    per: dict
    floras: dict  # flora: how much it is at home there
    telling: frozenset  # floras one goes to see it in
    known: dict = field(default_factory=dict)

    @property
    def flowers(self) -> bool:
        return self.form in FLOWER


@dataclass(frozen=True)
class Tree:
    name: str
    latin: str
    look: str
    share: float
    span: tuple | None = None  # metres above the sea, or from the treeline
    hung: bool = False  # the span is from the treeline
    lat: tuple = (-90., 90.)
    lon: tuple = (-180., 180.)

    @property
    def planted(self) -> bool:
        return self.name.startswith("planted ")


@dataclass(frozen=True)
class Place:
    region: ecoregions.Region
    km: float  # how far off the nearest land the map knows is
    homes: tuple  # (flora, weight now) at the heights of this ecoregion
    lat: float
    lon: float
    lands: tuple = ()  # the botanical countries here, by whose lists every plant is checked (`sources/natives.py`)

    def status(self, latin: str) -> str:
        return natives.status(latin, self.lands)

    def ours(self, q):
        """A plant or a tree as it grows here by the world's published flora: itself where it is native or was brought, else the cousin
        that takes its place in this country, else None. What people planted stays as it is."""
        if self.status(q.latin) != "absent" or getattr(q, "planted", False):
            return q
        near = self.named(q.name, q.latin)
        return replace(q, **near) if near else None

    def named(self, name: str, latin: str) -> dict | None:
        """The same for a bare name."""
        if self.status(latin) == "absent":
            near = natives.cousin(latin, self.lands)
            return dict(name=f"kin of {name}", latin=near) if near else None
        return dict(name=name, latin=latin)


def _rgb(s: str) -> tuple:
    return tuple(round(float(v), 4) for v in linear(s))


def _span(s: str) -> tuple:
    a, b = re.fullmatch(r"(-?\d*\.?\d+)(?:\.\.|-)(-?\d*\.?\d+)", s).groups()
    return float(a), float(b)


def _rows(text: str):
    for line in text.strip().splitlines():
        if line.strip() and not line.startswith("#"):
            yield [c.strip() for c in line.split("|")]


@functools.lru_cache(1)
def floras() -> dict[str, Flora]:
    out = {}
    for name, kind, high, line, cover, sward, tall, low, town, where in _rows(FLORAS):
        pts = sorted(tuple(map(float, p.split(":"))) for p in line.split())
        s, g, f = (float(v) / 100 for v in cover.split())
        out[name] = Flora(name, kind, high, tuple(zip(*pts)), {SCRUB: s, GRASS: g, FOREST: f, SOIL: s * .6, SAND: s, ROCK: s * .6, GRAVEL: s * .5}, sward, float(tall), low, town,
                          tuple(p.strip() for p in where.split(";") if p.strip()))
    return out


@functools.lru_cache(1)
def catalogue() -> tuple[Plant, ...]:
    return _plants(PLANTS)


def by_name(name: str) -> Plant | None:
    """A bush or a flower by its Latin or its common name, also one of those that are only ever set by hand."""
    name = name.strip().lower()
    return next((q for q in (*catalogue(), *_plants(BY_HAND)) if name in (q.latin.lower(), q.name.lower())), None)


def _plants(text: str) -> tuple[Plant, ...]:
    out = []
    for name, latin, form, colour, h, wide, per, where, more in _rows(text):
        first, _, second = colour.partition("/")
        homes = {w.rstrip("!").partition(":")[0]: float(w.rstrip("!").partition(":")[2] or 1) for w in where.split()}
        known = {}
        for word in more.split():
            k, _, v = word.partition("=")
            if k in ("m", "e", "t", "lat", "lon", "wet", "salt"):
                known[k] = _span(v)
            elif k == "bloom":
                c, _, m = v.partition("@")
                known[k] = _rgb(c), _span(m)
            elif k in ("aut", "dry", "eye"):
                known[k] = _rgb(v)
            else:
                known[k] = float(v) if v else True
        flowers = form in FLOWER
        out.append(Plant(name, latin, form, _rgb(first) if flowers else None, _rgb(second) if second else None if flowers else _rgb(first), _span(h), float(wide),
                         {GROUND[p[0]]: float(p[1:]) for p in per.split()}, homes, frozenset(w.partition(":")[0].rstrip("!") for w in where.split() if w.endswith("!")), known))
    return tuple(out)


def _trees(text: str) -> list[Tree]:
    out = []
    for t in filter(None, (q.strip() for q in text.split(";"))):
        name, latin, rest = (v.strip() for v in t.split(","))
        look, share, *more = rest.split()
        only = {w[:3]: _span(w[4:]) for w in more if w[3:4] == "="}
        span = next((w for w in more if "=" not in w), "")
        out.append(Tree(name, latin, look, float(share), _span(span.lstrip("^")) if span else None, span[:1] == "^", **only))
    return out


@functools.lru_cache(1)
def woods() -> dict[str, dict[str, list[Tree]]]:
    out = {}
    for line in filter(None, TREES.strip().splitlines()):
        name, _, rest = line.partition(":")
        land, _, river = rest.partition("~")
        out[name] = dict(land=_trees(land), river=_trees(river))
    return out


@functools.lru_cache(1)
def towns() -> dict[str, list[Tree]]:
    return {k: _trees(v.replace("~", "")) for k, _, v in (line.partition(":") for line in TOWNS.strip().splitlines())}


@functools.lru_cache(1)
def _cities() -> list[tuple[float, float, float, list[Tree]]]:
    out = []
    for line in filter(None, CITIES.strip().splitlines()):
        where, _, T = line.partition(":")
        _, spot, km = where.split()
        out.append((*map(float, spot.split(",")), float(km), _trees(T)))
    return out


def city(lat: float, lon: float) -> list[Tree] | None:
    """What a famous city plants, if this is in one (flora_towns.py)."""
    near = [(math.hypot(lat - a, (lon - o) * math.cos(math.radians(lat))) * 111.2 / km, T) for a, o, km, T in _cities()]
    far, T = min(near, key=lambda n: n[0])
    return T if far <= 1 else None


@functools.lru_cache(1)
def swards() -> dict[str, dict]:
    out = {}
    for key, grass, g, s, tone, year in _rows(SWARDS):
        name, latin = (v.strip() for v in grass.rsplit(",", 1))
        row = lambda t: [float(v) for v in t.split()]
        out[key] = dict(name=name, latin=latin, grass=row(g), scrub=row(s), grey=row(tone)[0], fresh=row(tone)[1], year=row(year))
    return out


@functools.lru_cache(1)
def _homes() -> dict[str, list[tuple[str, tuple]]]:
    """For every ecoregion the floras at home in it: (flora, (weight low down, weight high up, from metres, to metres))."""
    exact, loose, wide = {}, {}, {}
    regions = ecoregions.regions()
    names, realms = {r.name for r in regions}, {r.realm for r in regions}
    for f in floras().values():
        for w in f.where:
            pat, _, much = w.partition(" =")
            much, _, at = much.partition("@")
            a, _, b = (much or "1").partition("..")
            how = f.name, (float(a), float(b or a), *(_span(at) if at else (0., 1.)))
            realm, colon, rest = pat.partition(":")
            if pat in names:
                exact.setdefault(pat, []).append(how)
            elif "/" in pat and pat.split("/")[0] in realms:
                wide.setdefault(pat, []).append(how)
            else:
                for r in regions:
                    if (not colon or r.realm == realm) and fnmatchcase(r.name, rest if colon else pat):
                        loose.setdefault(r.name, []).append(how)
    return {r.name: exact.get(r.name) or loose.get(r.name) or wide.get(f"{r.realm}/{r.biome}") or [] for r in regions}


@functools.lru_cache(64)
def at(lat: float, lon: float) -> Place:
    """The ecoregion of a spot and its floras. Ice and mangroves borrow the flora of the land beside them."""
    region, km = ecoregions.at(lat, lon, lambda r: r.name == ecoregions.ICE)
    home = region
    if region.biome == 14:
        near, far = ecoregions.at(lat, lon, lambda r: r.name == ecoregions.ICE or r.biome == 14)
        home = near if far < 60 else region
    homes = _homes()[home.name]
    alpine = lambda r: bool(_homes()[r.name]) and all(floras()[n].kind == "alpine" for n, _ in _homes()[r.name])
    if alpine(home):  # the map's alpine country reaches down into valleys: there the flora of the slopes below it grows
        near, far = ecoregions.at(lat, lon, lambda r: r.name == ecoregions.ICE or alpine(r))
        below = [(n, w) for n, w in _homes()[near.name] if floras()[n].high in {h for h, _ in homes}]
        if below and far < 80:
            line = floras()[below[0][0]].treeline(lat)
            homes = below + [(n, (0.0, 1.0, line - 700, line - 300)) for n, _ in homes]
    if home.name == "Scandinavian coastal conifer forests" and lat > 65:  # (Lofoten: the spruce stays behind south of it, and birch scrub and willow of the fells come down to the sea)
        homes = [(n, (.45, .45, 0, 1)) for n, _ in homes] + [("fell", (.75, .75, 0, 1))]
    if homes and in_lee(lat, lon):
        homes = [("quechua", (1.0, 1.0, 0, 1))]
    return Place(region, km, tuple(homes), lat, lon, natives.lands(round(lat, 2), round(lon, 2)))


def dry_side(p: Place, bare: float) -> Place:
    """A river's green land in a desert ends at a line that a man can stand across, and the map of ecoregions knows it to a few kilometres. Where nearly all the ground that
    is not built on lies bare, it is the desert's: Giza's plateau, above the fields of the Nile."""
    homes = [(n, w) for n, w in p.homes if floras()[n].kind == "desert" and floras()[n].high != n]
    if p.region.biome != 9 or bare < .8 or not homes:
        return p
    return replace(p, homes=tuple((floras()[n].high, (1.0, 1.0, 0, 1)) for n, _ in homes[:1]))


def zones(p: Place, elev: float) -> dict[str, float]:
    """How much each flora has to say at this height, strongest first: up a mountain the one above the trees takes over."""
    out: dict[str, float] = {}
    for name, (a, b, lo, hi) in p.homes:
        f = floras()[name]
        w = a + (b - a) * float(np.clip((elev - lo) / max(hi - lo, 1), 0, 1))
        up = 0.0 if f.high == name else float(np.clip((elev - f.treeline(p.lat) + 200) / 300, 0, 1))
        out[name] = max(out.get(name, 0), w * (1 - up))
        if up:
            out[f.high] = max(out.get(f.high, 0), w * up)
    out = {k: v for k, v in out.items() if v > .02}
    return dict(sorted(out.items(), key=lambda t: -t[1]))


def treeline(p: Place, elev: float = 0) -> float:
    """Metres above the sea where the last trees stand."""
    lines = [(w[0], floras()[n].treeline(p.lat)) for n, w in p.homes if floras()[n].kind != "alpine"]
    return max(lines)[1] if lines else -1e4


def last_trees(p: Place) -> float:
    """The same for a rule: below the sea where none grow at all; and where the map knows only the meadows on top (Cusco, Lhasa), what holds for such mountains."""
    line = treeline(p)
    return line if line > 0 or p.region.biome == 11 else 3900.


# Between the two ranges of the Andes lie valleys in the lee of both: fields, dry grass, pepper trees and planted eucalyptus, where the map of ecoregions has one belt of cloud
# forest from the wet slope outside right over them (Cusco's hills stood in jungle with palms). A valley is a point of it and how many kilometres about it are dry. Those of the wet
# slope nearby stay what they are: Machu Picchu, Mindo, Baños.
LEE = """0.35,-78.12 20; -0.20,-78.48 22; -0.93,-78.62 25; -1.67,-78.66 24; -2.90,-79.00 25; -4.00,-79.20 12; 1.21,-77.28 14; 4.75,-74.12 34; 5.55,-73.40 34; -7.16,-78.50 28; -9.53,-77.55 38; -9.93,-76.24 16;
-11.42,-75.69 14; -12.00,-75.25 32; -12.79,-74.97 25; -13.16,-74.22 36; -13.65,-72.90 24; -13.65,-73.38 22; -13.52,-71.97 24; -13.32,-72.10 14; -13.26,-72.26 9; -13.42,-71.85 16; -13.70,-71.55 22; -14.27,-71.23 26;
-15.64,-71.60 32; -16.62,-68.05 20; -17.39,-66.16 38; -17.98,-65.40 30; -19.05,-65.26 42; -21.53,-64.73 24"""


@functools.lru_cache(1)
def _lee() -> np.ndarray:
    return np.array([[float(v) for v in re.split("[, ]+", q.strip())] for q in LEE.split(";")])


def in_lee(lat: float, lon: float) -> bool:
    """In one of the dry valleys between the ranges of the Andes."""
    if not (-24 < lat < 7 and -80 < lon < -63):
        return False
    V = _lee()
    return bool((np.hypot((V[:, 0] - lat) * 111.2, (V[:, 1] - lon) * 111.2 * np.cos(np.radians(lat))) < V[:, 2]).any())


SHORE = {"aucoast", "tasmania", "nzsouth", "nznorth", "nztussock", "patagonia", "valdivia", "subantarctic"}


def climate(lat: float, lon: float, elev: float, shares: dict) -> str:
    """One word for what could grow here, for the parts that need no more: animals and loose rock. From the ecoregion, the height
    and what the satellite says covers the land."""
    z = zones(at(lat, lon), elev)
    top = next(iter(z), "sahara")
    kind = floras()[top].kind
    if z.get("patagonia", 0) > .5 and shares.get("scrub", 0) + shares.get("grass", 0) > .4:  # the open side of the beechwoods
        return "steppe"
    if kind == "steppe" and shares.get("bare", 0) > .6:
        return "desert"
    if kind == "heath" and shares.get("scrub", 0) + shares.get("grass", 0) < .5:
        return "temperate"
    if top in SHORE and elev < 250 and shares.get("sea", 0) > .15:  # wind and salt keep an open southern shore to the knee
        return "coast"
    return kind


# ---------------------------------------------------------------------------------------------------- the choice

def within(m: float, span: tuple) -> bool:
    a, b = span
    return a <= m <= b if a <= b else m >= a or m <= b


def _fit(x: float, span: tuple, soft: float) -> float:
    """1 inside a range, falling to 0 within `soft` of it."""
    return float(np.clip(1 - max(span[0] - x, x - span[1], 0) / soft, 0, 1))


def _key(latin: str) -> tuple[str, str]:
    """Genus and species, without authors, subspecies and crosses."""
    w = [v for v in latin.lower().replace("×", " ").split() if v != "x"]
    return w[0] if w else "", w[1] if len(w) > 1 else ""


def _seen(seen) -> tuple[dict, dict, int]:
    """Records of (scientific name, common name, family, count): how often each species and each genus was met."""
    kinds, genera = {}, {}
    for latin, _, _, n in seen or []:
        g, s = _key(latin or "")
        kinds[g, s] = kinds.get((g, s), 0) + int(n or 1)
        genera[g] = genera.get(g, 0) + int(n or 1)
    return kinds, genera, sum(kinds.values())


def likely(p: Place, elev: float, season: int, there: dict, water: dict | None = None, seen=None) -> list[tuple[float, bool, Plant]]:
    """Every plant of the catalogue that could stand here, likeliest first: how likely, whether the place is known for it, and
    what it is. season: the month, as the north would call it. there: the share of the ground each class has.
    water: `fresh`, `runs`, `sea` and `tide`, true where there is any. seen: see `choose`."""
    water, z, line = water or {}, zones(p, elev), treeline(p)
    kinds, genera, many = _seen(seen)
    out, named = [], {_key(q.latin)[0] for q in catalogue() if z.keys() & q.floras.keys() and p.status(q.latin) != "absent"}
    for q in catalogue():
        k = q.known
        home = max((z[f] * w for f, w in q.floras.items() if f in z), default=0.0)
        met, kin = kinds.get(_key(q.latin), 0), genera.get(_key(q.latin)[0], 0)
        if met >= 3:  # people met it here, whatever the tables say
            home = max(home, .5)
        if not home or q.flowers and not within(season, k["m"]):
            continue
        mine = q if met >= 3 else p.ours(q)
        if mine is not q:
            if not mine or _key(mine.latin)[0] in named:  # the published flora has it nowhere near, or its genus is here in its own right
                continue
            q, home = mine, home * .6
            named.add(_key(q.latin)[0])
        if any(not k[a][0] <= v <= k[a][1] for a, v in (("lat", p.lat), ("lon", p.lon)) if a in k and not (a == "lon" and k[a][0] > k[a][1])):
            continue
        if "lon" in k and k["lon"][0] > k["lon"][1] and not within(p.lon, k["lon"]):
            continue
        if ("wet" in k and not water.get("fresh")) or (k.get("fed") and not water.get("runs")) or ((k.get("sea") or "salt" in k) and (not water.get("sea") or elev > 200)) or (k.get("tide") and not water.get("tide")):
            continue
        fit = (_fit(elev, k["e"], 150) if "e" in k else 1) * (_fit(elev - line, k["t"], 150) if "t" in k else 1)
        most = max(q.per.values())
        room = max((min(1, there.get(c, 0) / .08) * (n / most) ** .5 for c, n in q.per.items()), default=0)
        w = home * fit * room * (1.25 if "bloom" in k and within(season, k["bloom"][1]) else 1) * (1.3 if k.get("sea") else 1)
        if many:
            sure = min(1.0, many / 400)  # a few records say what is there, many say what is not
            w *= 1 + 1.1 * math.log1p(met) / math.log(20) if met else 1 + .25 * min(1, kin / 5) if kin else 1 - .55 * sure
        known_for = any(z.get(f, 0) >= .5 * next(iter(z.values())) for f in q.telling) and fit > .4 and room > .3 and not (many > 1000 and not met)
        if w > .03:
            out.append((w, known_for, q))
    return sorted(out, key=lambda t: (-t[0], t[2].name))


def _pick(pool: list, n: int, there: dict, first: int) -> list[Plant]:
    """n of them: what the place is known for, then something for every ground that has a share in it, then by weight, each look
    that is there already counting for less."""
    got: list[Plant] = []
    count = lambda q: sum(g.form == q.form for g in got)
    alike = lambda q: any(g.colour and q.colour and g.form == q.form and max(abs(a - b) for a, b in zip(g.colour, q.colour)) < .12 for g in got)
    for _ in range(first):
        best = max(((w * .6 ** count(q), q) for w, known_for, q in pool if known_for and q not in got and w > .25), key=lambda t: t[0], default=None)
        if best:
            got.append(best[1])
    for c in (GRASS, SCRUB, FOREST, SOIL, SAND, ROCK):
        if there.get(c, 0) > .04 and len(got) < n and not any(q.per.get(c, 0) >= .3 * max(q.per.values()) for q in got):
            best = next((q for w, _, q in pool if q not in got and q.per.get(c, 0) >= .3 * max(q.per.values()) and w > .15), None)
            if best:
                got.append(best)
    while len(got) < n:
        best = max(((w * .6 ** count(q) * (.6 if alike(q) else 1), q) for w, _, q in pool if q not in got), key=lambda t: t[0], default=None)
        if not best or best[0] < .10:
            break
        got.append(best[1])
    return got


def choose(p: Place, elev: float, season: int, there: dict, water: dict | None = None, seen=None, bushes: int = 5, flowers: int = 4) -> tuple[list[Plant], list[Plant]]:
    """The brush and the flowers of a place, a handful of each since every one costs the viewer. For the arguments see `likely`.

    seen: what people recorded growing here about this month, as (scientific name, common name, family, count). A species
    somebody met rises, its cousins a little; and where there are many records, a species nobody met falls."""
    pool = likely(p, elev, season, there, water, seen)
    brush = [t for t in pool if not t[2].flowers]
    dry, wet = [t for t in brush if not {"fed", "wet", "salt"} & set(t[2].known)], [t for t in brush if "wet" in t[2].known]
    wet = [q for w, _, q in wet[:1] if w > .35]
    got = _pick(dry, bushes - len(wet), there, 3) + wet
    return got + [q for _, _, q in brush if q.known.get("fed")][:1] + [q for _, _, q in brush if "salt" in q.known][:1], _pick([t for t in pool if t[2].flowers], flowers, there, 2)


def footprint(q: Plant) -> float:
    """Square metres one of them covers, of the usual size."""
    return math.pi * (BUSH[q.form] * q.wide * (q.h[0] + .4 * (q.h[1] - q.h[0]))) ** 2


def densities(got: list[Plant], z: dict) -> dict[Plant, dict[int, float]]:
    """How many of each bush stand on a square metre of each class, so that together they cover as much of it as brush does in
    this flora: thinned where they would crowd, thickened a little where the few that were chosen leave it bare."""
    out = {q: dict(q.per) for q in got}
    total = sum(z.values())
    for c in GROUND.values():
        want = sum(w * floras()[f].cover.get(c, 1) for f, w in z.items()) / total if total else 0
        here = [q for q in got if c in q.per and not {"fed", "wet", "tide", "salt"} & set(q.known)]
        full = sum(out[q][c] * footprint(q) for q in here) * .7  # the viewer sows them in drifts, so that about so many come up
        if not full:
            continue
        k = float(np.clip(-math.log(1 - min(want, .93)) / full, 0, 2.2 if c in (SCRUB, FOREST) else 1.4))
        for q in here:
            few = max(q.per.values()) < .02  # a saguaro is never a thicket
            out[q][c] = min(out[q][c] * (min(k, 1) if few else k), 1.6)
    return out


def _mix(a: tuple, b: tuple, t: float) -> tuple:
    return tuple(round(x + (y - x) * t, 4) for x, y in zip(a, b))


def dressed(q: Plant, season: int, cold: float, turned: float | None = None, day: float = .5) -> tuple[tuple, tuple | None]:
    """A bush's leaf colour this month, and its flowers' if it is in bloom. cold: 0 to 1, how early its autumn comes and how late its spring. `turned`: how far along
    autumn is in a photo of the very day, 0 to 1, which is better than the calendar. `day`: how much of the month is over; a bush is green on the first of the month it turns in."""
    k, leaf = q.known, q.leaf
    aut = k.get("aut", _rgb(OCHRE))
    aut = tuple(.60 * v + .08 * sum(aut) / 3 for v in aut)  # the colour told is a leaf's own; a whole bush of them, some gone and some in shade, is no lamp
    turn, fall, bud = (9, 10, 6) if cold > .6 else (10, 11, 5) if cold > .25 else (11, 12, 4)
    if "dry" in k and 7 <= season <= 10:
        leaf = _mix(leaf, k["dry"], {7: .5, 8: .9, 9: 1, 10: .7}[season])
    if q.form == "bracken" and (season > turn or season < bud):  # it lies there all winter, brown
        leaf = _mix(leaf, k.get("aut", _rgb(OCHRE)), .9)
    elif k.get("bare") and (season >= fall and (turned is None or turned > .85) or season < bud):
        leaf = TWIG
    elif (season in (turn, fall) or turned is not None and season > 7) and ("aut" in k or k.get("bare")):
        leaf = _mix(leaf, aut, .1 + .75 * turned if turned is not None else float(np.interp(day, [0, .3, .6, 1], [0, .1, .5, .8])) if season == turn else .85)
    return leaf, k["bloom"][0] if "bloom" in k and within(season, k["bloom"][1]) else None


def grass(z: dict, season: int, p: Place | None = None) -> dict:
    """The sward of a mix of floras in one month: rows for open ground and for scrub (`plants.SWARD` says what the numbers are),
    how much of it is grey and how much new leaf, and the names of the grasses, the ruling one first, as they are at `p`."""
    tops = [(f, w) for f, w in z.items() if w >= .3 * next(iter(z.values()))] or [("sahara", 1.0)]
    share: dict[str, float] = {}
    for f, w in tops:
        share[floras()[f].sward] = share.get(floras()[f].sward, 0) + w / sum(v for _, v in tops)
    S = [(swards()[k], w) for k, w in sorted(share.items(), key=lambda t: -t[1])]
    out = {k: sum(np.array(s[k]) * w for s, w in S) for k in ("grass", "scrub", "grey", "fresh")}
    q = ((season - 1) / 3) % 4  # January is the middle of winter, and so on
    year = sum(np.array(s["year"]) * w for s, w in S)
    cured = float(np.interp(q, range(5), [*year, year[0]]))
    for k in ("grass", "scrub"):
        out[k] = [float(v) for v in out[k]]
        out[k][6] = min(out[k][6] * cured, .95)
        # bluestem and the other tall grasses of warm summers come up late: to the knee in July, over the waist and in flower by September
        late = float(np.clip((out[k][0] - .45) / .3, 0, 1)) if S[0][0]["name"].endswith("bluestem") else 0.0
        out[k][0] *= 1 + late * (float(np.interp(season, [1, 3, 5, 7, 9, 12], [.6, .3, .35, .55, 1, .75])) - 1)
        out[k][5] *= 1 + late * (float(np.interp(season, [6, 7, 9], [0, .15, 1])) - 1) if season < 9 else 1
    names = [q for q in (p.named(s["name"], s["latin"]) if p else dict(name=s["name"], latin=s["latin"]) for s, _ in S[:2]) if q]
    return dict(out, grey=float(out["grey"]), fresh=float(out["fresh"]), names=names)


def reeds(realm: str) -> list[dict]:
    """What fringes fresh water: the reed, then the sedge."""
    rows = {k.strip(): v for k, _, v in (line.partition(":") for line in EDGES.strip().splitlines())}
    out = []
    for t in rows.get(realm, rows["Palearctic"]).split(";"):
        name, _, latin = t.strip().partition(", ")
        out.append(dict(name=name, latin=latin))
    return out


def reed_top(realm: str) -> str:
    """What stands over the leaves of a reed bed: a cattail's brown `head`, or the feathery `plume` of the common reed, of papyrus and of bulrush."""
    return "head" if reeds(realm)[0]["latin"].startswith("Typha") else "plume"


def _street(town: str, p: Place, elev: float) -> str:
    """What is planted in a town where its flora alone would say the wrong thing: one flora goes from Ankara to Kabul, one from Kyiv to Novosibirsk."""
    if town == "af" and elev > 1350:
        return "afhigh"  # Nairobi, Addis Ababa, Kigali: jacarandas and gum trees, too cool for mangoes
    if town in ("med", "ca") and 44 < p.lon < 72 and 27 < p.lat < 41 or town == "med" and p.lon > 29 and p.lat > 36.5 and elev > 650:
        return "iran"  # snow in winter: no olive lives through it
    if town == "med" and -12 < p.lon < 11 and p.lat < 34:
        return "maghreb"
    if town in ("eu", "ca") and p.lon > 58 and p.lat > 48:
        return "sib"
    if town == "sa" and p.lat < -45:
        return "patag"
    return town


def trees(p: Place, elev: float) -> dict:
    """The trees at one height, on ordinary `land`, beside a `river` and in `town`: lists of (Tree, share), each adding up to one.
    Also how `tall` they get, and the look of the `low` tree of open country."""
    z = zones(p, elev)
    out: dict = {k: {} for k in ("land", "river", "town")}
    total, tall = sum(z.values()) or 1, 0.0
    for f, w in z.items():
        F, line = floras()[f], floras()[f].treeline(p.lat)
        line = treeline(p) if line < 0 else line
        near = 1.0 if F.kind == "alpine" else float(np.interp(elev - line, [-450, 0, 150], [1, .55, .4]))
        tall += w / total * F.tall * near
        for part, T in (*woods()[f].items(), ("town", towns()[_street(F.town, p, elev)])):
            T = [t for t in T if t.lat[0] <= p.lat <= t.lat[1] and t.lon[0] <= p.lon <= t.lon[1]] or T
            if part != "town":  # in a town they are planted
                native = [t for t in T if p.ours(t) is t]
                T = native + [t for t in map(p.ours, T) if t and t not in native and _key(t.latin)[0] not in {_key(n.latin)[0] for n in native}]
            if not T:
                continue
            fits = [_fit(elev - line if t.hung else elev, t.span, 120) if t.span else 1.0 for t in T]
            if max(fits) < .05:  # nothing is said to grow so high or so low: what comes nearest does
                off = [max(t.span[0] - (elev - line * t.hung), elev - line * t.hung - t.span[1], 0) for t in T]
                fits = [float(d <= min(off) + 1) for d in off]
            much = [t.share * k for t, k in zip(T, fits)]
            for t, m in zip(T, much):
                if m > 0:
                    out[part][t] = out[part].get(t, 0) + w / total * m / sum(much)
    own = city(p.lat, p.lon)
    if own:
        out["town"] = {t: t.share for t in own}
    # nothing with a trunk stands on open tundra, on ice, or far above the last trees, not even where people live (Iqaluit, Longyearbyen, Everest's camps)
    above = elev - last_trees(p)
    if above > (0 if p.region.biome == 11 else 350):
        planted = p.region.biome != 11 and elev < 4600  # (La Paz and Lhasa do have streets of trees)
        out = {k: {t: m for t, m in v.items() if t.look == "willow" or k == "town" and planted} for k, v in out.items()}
    for part in out:
        s = sum(out[part].values()) or 1
        out[part] = sorted(((t, m / s) for t, m in out[part].items()), key=lambda t: -t[1])
    return dict(out, tall=round(tall, 3) or .5, low=floras()[next(iter(z), "sahara")].low)


def timber(p: Place, elev: float, river: bool = False, n: int = 6) -> list[dict]:
    """The names of the commonest trees at one height."""
    T, share = trees(p, elev), {}
    for part, k in (("land", 1.0), ("river", .45 if river else 0)):
        for t, m in T[part]:
            if m * k > .035:
                share[t.name, t.latin] = share.get((t.name, t.latin), 0) + m * k
    return [dict(name=a, latin=b) for (a, b), _ in sorted(share.items(), key=lambda t: -t[1])[:n]]
