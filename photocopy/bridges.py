"""Bridges: where they are, how high their decks lie, and their arches, girders, trusses, towers and cables.

The map has a bridge's outline, or at least the lines that cross it, often its kind (arch, beam, suspension) and its name. The deck is a
ribbon along the middle of that: every couple of metres how far it reaches to either side and how high it lies. It lies on the ground at both
ends, or on the next bridge, clears what it crosses, and where a laser flew over it takes the laser's word. The rest is what a bridge of
that kind, length and country is built like; FAMOUS has the numbers of some that everybody knows.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field, replace

import numpy as np
import shapely
from scipy import sparse
from . import nd as ndimage
from scipy.sparse.linalg import splu

from . import lanes, refuges, surface

STEP = 2.0  # metres from one station of a deck to the next
KERB = .15
RAILS = {"rail", "standard_gauge", "narrow_gauge", "light_rail", "tram", "subway", "monorail", "funicular"}
OLD = {"france", "italy", "iberia", "britain", "low", "germany", "alps", "east_europe", "balkans", "greece", "levant", "caucasus", "north"}

# name, country: what it is. spans are the openings between abutments; tower is metres over the deck; paint is the colour of its metal
# bridges that people walk over for their own sake, so that they are full where another of their length is nearly empty (walks.ts)
SIGHTS = re.compile(r"golden gate|brooklyn bridge|^tower bridge|westminster bridge|millennium (foot)?bridge|clifton suspension|pulteney bridge|carrick-a-rede|ha.?penny|sydney harbour|galata"
                    r"|kar(l[ůu]v most|lsbr[üu]cke)|charles bridge|ponte (vecchio|di rialto|dell.accademia|dei sospiri|sant.angelo|(de )?((dom|d\.?) )?lu[íi][sz]\b)|sz[ée]chenyi|szabads[áa]g h[íi]d"
                    r"|pont (des arts|neuf|alexandre|du gard|saint-b[ée]n[ée]zet)|stari most|kapellbr[üu]cke|hohenzollernbr[üu]cke|alte br[üu]cke|basteibr[üu]cke|magere brug|puente (nuevo|romano)|錦帯橋|渡月橋|howrah")


# Where the towers of the great suspension bridges stand, latitude and longitude of the middle of each one's top: read off the laser surveys
# NY_NewYorkCity (2008), NJ_SdL5 (2014) and CA_SanFrancisco_1_B23 (2023) of the USGS. They lie as far apart as the published spans, to 3 m.
STAND = {
    "golden gate": ((37.814024, -122.477878), (37.825482, -122.479220)),
    "brooklyn": ((40.704097, -73.994360), (40.707262, -73.998336)),
    "manhattan": ((40.705099, -73.989421), (40.708804, -73.991489)),
    "williamsburg": ((40.712759, -73.969460), (40.714389, -73.974812)),
    "george washington": ((40.850453, -73.946535), (40.852859, -73.958763)),
    "verrazzano": ((40.604044, -74.052492), (40.608607, -74.038381)),
}

FAMOUS: list[tuple[str, str, dict]] = [
    (r"galata (bridge|k[öo]pr)", "TR", dict(kind="beam", build="galata", half=21.0, layout="galata", road=(-14.3, 14.3), paint="#8fb9c6")),
    (r"golden gate bridge", "US", dict(kind="suspension", stand="golden gate", tower=150, main=1280, side=343, deck=77, towers="deco", planes=(13.72,), truss=(-8.0, -.4), panel=7.62, every=15.24, cable=.92, near=3.0, fender=True, lamps=True, layout="goldengate", half=13.7, road=(-9.4, 9.4), paint="#863227", cables="#a4493a", stone="#a8a296")),
    (r"brooklyn bridge", "US", dict(kind="suspension", stand="brooklyn", tower=48, main=486, deck=43, side=284, towers="stone", stays="#7f7c77", planes=(13.2, 3.1), panel=2.29, every=2.29, cable=.40, near=6.0, land=4.5, prom=4.3, gate=(19.5, 8.1, 1.9, 10.4), lean=(15.8, .95), layout="brooklyn", road=(-12.8, 12.8), paint="#8a7765", cables="#b3a792", ropes="#76736e", stone="#898378", course=.68, flag=True, timber="#78746d")),
    (r"manhattan bridge", "US", dict(kind="suspension", stand="manhattan", tower=53, main=448, side=221, deck=45, towers="lattice", planes=(14.6, 6.1), half=18.1, layout="manhattan", road=(-13.9, 13.9), truss=(-1.2, 6.2), panel=5.5, web="warren", every=5.5, upper=6.1, cable=.54, near=9.0, land=7.5, paint="#61798a", cables="#c3c6c0", ropes="#a3abab")),
    (r"williamsburg bridge", "US", dict(kind="suspension", stand="williamsburg", tower=60, main=488, side=182, paint="#7b5c55")),
    (r"george washington bridge", "US", dict(kind="suspension", stand="george washington", tower=118, main=1067, side=190, deck=69, paint="#8f979b")),
    (r"verrazz?ano", "US", dict(kind="suspension", stand="verrazzano", tower=140, main=1298, side=370, deck=74, paint="#8f979b")),
    (r"bay bridge", "US", dict(kind="suspension", tower=90, main=704, side=354, paint="#8f979b")),
    (r"lions[' ’]?s? gate bridge", "CA", dict(kind="suspension", tower=46, main=473, side=187, deck=65, paint="#5f7d6d", cables="#6d8a79")),
    (r"tower bridge", "GB", dict(kind="towers", build="tower bridge", layout="towerbridge", road=(-5.33, 5.33), tower=54, paint="#4a96b4", stone="#94897a")),
    (r"westminster bridge", "GB", dict(kind="ribs", spans=7, paint="#4c7a5a")),
    (r"lambeth bridge", "GB", dict(kind="ribs", spans=5, paint="#9a3b32")),
    (r"southwark bridge", "GB", dict(kind="ribs", spans=5, paint="#5c8a75")),
    (r"vauxhall bridge", "GB", dict(kind="ribs", spans=5, paint="#a0472f")),
    (r"millennium (foot)?bridge", "GB", dict(kind="ribbon", spans=3, paint="#a9aeb0")),
    (r"hungerford bridge|charing cross (railway )?bridge", "GB", dict(kind="truss", build="hungerford", paint="#46584f")),
    (r"golden jubilee (foot)?bridges?", "GB", dict(kind="stayed", build="jubilee", paint="#e3e6e5")),
    (r"albert bridge", "GB", dict(kind="suspension", tower=20, main=122, side=45, paint="#d9c7c2")),
    (r"clifton suspension", "GB", dict(kind="suspension", tower=26, main=214, side=60, towers="stone", paint="#b9b5a8", stone="#9b8f7c")),
    (r"pont neuf", "FR", dict(kind="arch", span=17.5, rail="parapet")),
    (r"pont (d'arcole|au double)", "FR", dict(kind="ribs", spans=1, paint="#5d6b5e")),
    (r"pont des arts", "FR", dict(kind="ribs", spans=7, paint="#4a4f4c", floor="planks", rail="bars")),
    (r"pont notre-dame", "FR", dict(kind="ribs", spans=3, paint="#69766a")),
    (r"pont alexandre", "FR", dict(kind="ribs", spans=1, paint="#a49e88")),
    (r"pont de sully", "FR", dict(kind="ribs", spans=3, paint="#59685c")),
    (r"petit[- ]pont", "FR", dict(kind="arch", spans=1, rail="parapet")),
    (r"pont (saint-michel|au change)", "FR", dict(kind="arch", spans=3, rail="balusters")),
    (r"passerelle|millau", "FR", {}),
    (r"karlův most|charles bridge", "CZ", dict(kind="arch", spans=15, rail="parapet", stone="#8a7a62")),
    (r"széchenyi|lánchíd|chain bridge", "HU", dict(kind="suspension", tower=26, main=202, side=88, towers="stone", paint="#5a6660", stone="#b5a98f")),
    (r"szabadság híd|liberty bridge", "HU", dict(kind="cantilever", paint="#3f6e55")),
    (r"erzsébet híd|elisabeth bridge", "HU", dict(kind="suspension", tower=38, main=290, side=44, paint="#e8e6df")),
    (r"ponte (de )?(dom |d\.? ?)?lu[ií][sz]\b", "PT", dict(kind="ribs", build="ironarch", arch="luis", spans=1, paint="#75808e", stone="#a59b8a")),
    (r"ponte (de )?(dona |d\.? ?)?maria pia", "PT", dict(kind="ribs", build="ironarch", arch="mariapia", spans=1, paint="#6f7975", stone="#9c9181")),
    (r"garabit", "FR", dict(kind="ribs", build="ironarch", arch="garabit", spans=1, paint="#87303a", stone="#8f8a80")),
    (r"25 de abril", "PT", dict(kind="suspension", tower=120, main=1013, side=483, paint="#b0412c")),
    (r"ponte vecchio", "IT", dict(kind="arch", spans=3)),
    (r"ponte di rialto", "IT", dict(kind="arch", build="rialto", stone="#d2cdc2")),
    (r"basteibr[üu]cke|bastei bridge", "DE", dict(kind="arch", build="bastei", stone="#b0a288")),
    (r"puente nuevo", "ES", dict(kind="arch", build="ronda", stone="#b4a68b")),  # Ronda's: the only one of that name over a gorge (ronda.settle)
    (r"stari most", "BA", dict(kind="arch", spans=1, rail="parapet", stone="#c9bfa9")),
    (r"sydney harbour bridge", "AU", dict(kind="through", spans=1, high=.2, paint="#7f868a")),
    (r"15 temmuz|boğaziçi|bosphorus|fatih sultan", "TR", dict(kind="suspension", tower=105, main=1080, side=231, paint="#a9aeb0")),
    (r"forth road", "GB", dict(kind="suspension", tower=110, main=1006, side=408, paint="#8f979b")),
    (r"erasmusbrug", "NL", dict(kind="stayed", tower=125, towers="one", paint="#dfe5e8")),
    (r"rainbow bridge|レインボーブリッジ", "JP", dict(kind="suspension", tower=75, main=570, side=114, paint="#e5e6e2")),
    (r"მშვიდობის|bridge of peace", "GE", dict(kind="canopy", paint="#e8ecee")),
]


@dataclass
class Bridge:
    """A deck and what is known of what carries it. Everything with a leading n is one to each station along it."""
    s: np.ndarray
    c: np.ndarray  # n x 2, its middle
    n: np.ndarray  # n x 2, to the right of the way it runs
    half: np.ndarray  # n, how far it reaches to each side
    y: np.ndarray  # n, how high the deck lies
    low: np.ndarray  # n, the ground or the water beneath
    road: tuple[float, float] | None  # the carriageway, or None where only people cross
    name: str | None
    tags: dict
    lines: list = field(default_factory=list)  # (offset from the middle, width, class, one way) of what runs over it
    ends: tuple[bool, bool] = (True, True)  # does it come to the ground there, or go on as another bridge
    rail: bool = False  # trains
    kind: str = "beam"
    more: dict = field(default_factory=dict)  # "legs": where a suspension bridge's towers stand and how tall, as the laser saw them
    avoid: object = None  # roads beneath, where no pier may stand
    clear: float = 0.0
    outline: object = None
    strips: list | None = None  # what goes where across it, where that is known (greats.layout)

    @property
    def length(self) -> float:
        return float(self.s[-1])

    def at(self, s, v=0.0):
        """x and z of a place s metres along and v metres to the right of the middle."""
        s = np.asarray(s, float)
        return np.stack([np.interp(s, self.s, self.c[:, i]) + np.interp(s, self.s, self.n[:, i]) * v for i in (0, 1)], -1)

    def deck(self, s):
        return np.interp(s, self.s, self.y)

    def ground(self, s):
        return np.interp(s, self.s, self.low)

    def wide(self, s):
        return np.interp(s, self.s, self.half)


# ------------------------------------------------------------------------------------------------ what the map has

def _flags(seg):
    """(kind, from, to) of each stretch of a segment that is off the ground."""
    out = []
    for r in seg.props.get("road_flags") or []:
        v = set(r.get("values") or [])
        k = "bridge" if "is_bridge" in v else "tunnel" if v & {"is_tunnel", "is_covered"} and "is_tunnel" in v else None
        if k:
            a, b = r.get("between") or (0, 1)
            out.append((k, float(a or 0), float(1 if b is None else b)))
    return out


FIN, FAR, HIGH, BANK = 17, 26, 8.0, 5.0  # metres: how far out from its line a deck may reach, how far beside it the ground is looked for, how high it stands at least (two streets one over another do not count), and what lies on the abutment


def off_ground(w) -> int:
    """Of some bridges the survey kept the deck as ground: over the quays of Porto the upper one of the Ponte Luiz I stood as a wall fifty metres high and ten thick. What falls away
    steeply on both sides under a bridge is no hill: the ground goes on there as it does beside it, and how high it was is how high the deck lies, w.data["decks_told"], a sheet for each
    ring. Says of how many points. (viewer/src/draft/bare.ts, `unspanned`, does the same.) Not in the United States, whose survey must take every bridge out: what stands there under a
    road the map calls a bridge is a bank with walls (the Brooklyn-Queens Expressway between its streets)."""
    from shapely.ops import substring
    if getattr(w, "place", {}).get("cc") == "US":
        return 0
    ways, ends = {}, {}
    key = lambda q: tuple(np.rint(np.asarray(q)[:2]).astype(int))
    for f in [*w.data["mid"].get("segment", []), *w.data["near"].get("segment", [])]:
        if f.geom.geom_type != "LineString" or f.props.get("subtype") not in ("road", "rail"):
            continue
        over = {(a, b) for k, a, b in _flags(f) if k == "bridge"} | {((q.get("between") or (0, 1))[0] or 0, (q.get("between") or (0, 1))[1] or 1) for q in f.props.get("level_rules") or [] if (q.get("value") or 0) > 0}
        for q in f.props.get("rail_flags") or []:
            if "is_bridge" in (q.get("values") or []):
                over.add(tuple((q.get("between") or (0, 1))))
        for a, b in over:
            line = substring(shapely.force_2d(f.geom), a or 0, 1 if b is None else b, normalized=True)
            if line.geom_type == "LineString" and line.length > 1:
                ways[tuple(np.round(line.coords, 1).ravel())] = line  # (told twice, and by the wider map too)
    for line in ways.values():
        for q in (line.coords[0], line.coords[-1]):
            ends[key(q)] = ends.get(key(q), 0) + 1
    much, w.data["decks_told"] = 0, {}
    for r in (0, 1):
        g, h = w.grids[r], w.ground[r]
        now, kept = h.copy(), np.full(h.shape, np.nan, np.float32)
        far = max(FAR, 5 * g.cell)
        for line in ways.values():
            # (the last steps lie on the abutment, unless another piece of the bridge goes on from there)
            s = np.arange(BANK if ends[key(line.coords[0])] == 1 else 0, line.length - (BANK if ends[key(line.coords[-1])] == 1 else 0) + .01, max(1, .7 * g.cell))
            if not len(s):
                continue
            p, t = (shapely.get_coordinates(shapely.line_interpolate_point(line, q)) for q in (s, np.minimum(s + .5, line.length)))
            t = t - shapely.get_coordinates(shapely.line_interpolate_point(line, np.maximum(s - .5, 0)))
            t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
            ok = g.contains(*p.T, far + 2 * g.cell)
            p, n = p[ok], np.column_stack([-t[ok][:, 1], t[ok][:, 0]])
            if not len(p):
                continue
            e = np.arange(-math.ceil(far * 2), math.ceil(far * 2) + 1) / 2
            i, j = (np.clip(np.floor(q + .501).astype(int), 0, g.n - 1) for q in g.rc(p[:, :1] + n[:, :1] * e, p[:, 1:] + n[:, 1:] * e))  # (`rint` takes every other row of those halfway)
            H = h[i, j]
            a, b = (np.quantile(H[:, (e * k >= FIN - 2)], .3, axis=1) for k in (-1, 1))
            foot = lambda a, b, u, v: a[:, None] + (b - a)[:, None] * (np.clip(e, u, v) - u) / (v - u)
            top = (H - foot(a, b, -20., 20.))[:, np.abs(e) <= 4].max(1)
            step = 2 * math.ceil(max(2, 1.5 * g.cell))
            falls = {}
            for k in (-1, 1):  # where it falls away on either hand
                drop = H - np.roll(H, -k * step, 1) > np.maximum(.45 * top[:, None], .45 * step)  # (and steeper than hills are: the wider ring sees every eight metres only)
                drop &= (e * k >= 0) & (e * k < FIN)
                falls[k] = np.where(drop.any(1), np.where(drop, np.abs(e), 99).min(1), np.nan)
            good = (top >= HIGH) & np.isfinite(falls[-1]) & np.isfinite(falls[1])
            out = max(3, 1.5 * g.cell)
            for m in np.flatnonzero(good):
                u, v = falls[-1][m] + out, falls[1][m] + out
                left, right = (np.median(H[m, (e * k >= q) & (e * k <= q + 6)]) for k, q in ((-1, u), (1, v)))
                y = left + (right - left) * (np.clip(e, -u, v) + u) / (u + v)
                on = (np.abs(e) <= FIN) & (H[m] > y + .25 * top[m])
                at = i[m, on], j[m, on]
                kept[at] = H[m, on]
                now[at] = np.minimum(now[at], y[on])
        some = np.isfinite(kept)
        if some.any():
            w.ground[r], w.data["decks_told"][r] = now.astype(h.dtype), kept
            much += int(some.sum())
    if much:
        w.note("ground under bridges", "surveyed", "", "where the survey had kept a deck as ground, the ground goes on as it lies beside the bridge, and the deck is as high as it was seen")
    return much


def split(over: dict) -> None:
    """Cut the streets where they go onto a bridge or into a tunnel, so that each is wholly one or the other."""
    from shapely.ops import substring
    out = []
    decks = [f.geom for f in over.get("infrastructure", []) if f.geom.geom_type in ("Polygon", "MultiPolygon") and f.props.get("class") in ("bridge", "viaduct", "aqueduct", "bridge_support")]
    decks = shapely.union_all(decks).buffer(.5) if decks else None
    for f in over.get("segment", []):
        fl = [q for q in _flags(f) if q[2] - q[1] < .999]
        if not fl or f.geom.geom_type != "LineString" or f.geom.length < 1:
            out.append(f)
            continue
        L, up = f.geom.length, []
        for _, a, b in sorted(q for q in fl if q[0] == "bridge"):  # under a gatehouse or over an anchorage the map often forgets that it is on a bridge
            if up and decks is not None and 0 <= a - up[-1][1] < 160 / L and decks.contains(shapely.MultiPoint([f.geom.interpolate(t, normalized=True) for t in np.linspace(up[-1][1], a, 5)])):
                up[-1][1] = b
            else:
                up.append([a, b])
        fl = [("bridge", a, b) for a, b in up] + [q for q in fl if q[0] != "bridge" and not any(a <= (q[1] + q[2]) / 2 <= b for a, b in up)]
        cuts = sorted({0.0, 1.0, *(q for _, a, b in fl for q in (a, b))})
        for a, b in zip(cuts, cuts[1:]):
            if (b - a) * L < .3:
                continue
            m = (a + b) / 2
            what = next((k for k, u, v in fl if u <= m <= v), None)
            p = dict(f.props)
            p["road_flags"] = [r for r in p.get("road_flags") or [] if not r.get("between")] + ([dict(values=[f"is_{what}"], between=None)] if what else [])
            p["level_rules"] = [r for r in p.get("level_rules") or [] if not r.get("between")] + ([dict(value=1 if what == "bridge" else -1, between=None)] if what else [])
            out.append(replace(f, geom=substring(f.geom, a, b, normalized=True), props=p))
    if "segment" in over:
        over["segment"] = out


def on_bridge(seg) -> bool:
    return any(k == "bridge" and b - a > .999 for k, a, b in _flags(seg))


def _level(seg) -> int:
    v = [r.get("value") or 0 for r in seg.props.get("level_rules") or [] if not r.get("between")]
    return int(max(v)) if v else 1


def _tags(f) -> dict:
    return dict(f.props.get("source_tags") or [])


def _wide(f) -> float:
    if f.props.get("subtype") == "rail" or f.props.get("class") in RAILS:
        return 4.6
    if f.props.get("class") in ("footway", "path", "cycleway", "pedestrian", "steps", "bridleway"):
        t = f.props.get("width_rules") or []
        return float(t[0]["value"]) if t and t[0].get("value") else 3.0
    wide = surface.width_of(f)
    return (min(wide, 11.5) if f.props.get("rest") and surface.one_way(f) else wide) + 1.2  # a viaduct is built no broader than its lanes


def _straight(g) -> list:
    return [q for q in getattr(g, "geoms", [g]) if q.geom_type == "LineString" and q.length > .5]


def _sources(w):
    """The outlines of bridges and the lines that cross them."""
    near, own = w.data["near"], w.data.get("elevated_own") or ()  # (an elevated railway is elevated.py's)
    outlines, extra = [], []
    decks = shapely.union_all([f.geom for f in near.get("infrastructure", []) if f.props.get("class") in ("bridge", "viaduct", "aqueduct") and f.geom.geom_type in ("Polygon", "MultiPolygon")])
    for f in near.get("infrastructure", []):
        if f.props.get("subtype") != "bridge" or f.props.get("id") in own:
            continue
        t = _tags(f)
        if f.props.get("class") == "bridge_support" and f.geom.intersection(decks).area > .25 * f.geom.area:
            continue  # a pier under a deck; one that stands between two carries the road itself
        if f.geom.geom_type in ("Polygon", "MultiPolygon"):
            if t.get("man_made") == "bridge" or f.props.get("class") not in ("bridge",) and f.geom.area > 20:
                outlines += [(shapely.make_valid(q), f.name, {**t, "class": f.props.get("class")}) for q in getattr(f.geom, "geoms", [f.geom]) if q.area > 6]
        elif f.geom.geom_type == "LineString" and f.geom.length > 3:
            extra.append((f.geom, f.name, {**t, "class": f.props.get("class")}))
    lines = [f for f in near.get("segment", []) if f.geom.geom_type == "LineString" and f.geom.length > .5 and on_bridge(f) and f.props.get("id") not in own]
    return outlines, extra, lines + _afar(w)


def _afar(w, least=50.0) -> list:
    """The bridges over broad water past the streets that are built whole: from the air, and up a river, a town without its bridges is another town. The map is
    asked for lines only out there, so a railway's bridge is the part of its line that lies over the water and is not in a tunnel."""
    from shapely.ops import substring

    from . import farspans
    mid, reach = w.data.get("mid") or {}, w.grids[1].half - 100 if len(w.grids) > 1 else 0
    pools = [shapely.make_valid(f.geom) for f in mid.get("water", []) if f.geom.geom_type.endswith("Polygon") and f.geom.area > least ** 2]
    if not pools:
        return []
    wet = shapely.union_all(pools)
    shapely.prepare(wet)
    have, out, ways = {f.props.get("id") for f in w.data["near"].get("segment", [])}, [], {}
    for f in mid.get("segment", []):
        if f.geom.geom_type == "LineString" and f.props.get("id") not in have and (f.props.get("subtype") == "rail" or on_bridge(f)) and wet.intersects(f.geom):
            ways.setdefault((f.name, f.props.get("class")) if f.name and f.props.get("subtype") != "rail" else id(f), []).append(f)
    for f in mid.get("segment", []):  # under its towers the map often forgets that a street is on a bridge
        if (k := (f.name, f.props.get("class"))) in ways and f.name and f.geom.length < 20 and not on_bridge(f):
            ways[k].append(f)
    whole = []
    for l in ways.values():  # the map cuts a street wherever anything about it changes
        joined = shapely.line_merge(shapely.union_all([f.geom for f in l], grid_size=.01)) if len(l) > 1 else l[0].geom
        for g in getattr(joined, "geoms", [joined]):
            whole.append(replace(max(l, key=lambda f: f.geom.intersection(g).length), geom=g))
    known = farspans.lines(w)  # the great ones, whose towers and heights are known, stand on the horizon as they are: from the map alone Williamsburg's lay ten metres over the river
    for f in whole:
        g = f.geom
        if g.length < least or any(q.buffer(60).intersection(g).length > .5 * min(g.length, q.length) for q in known):
            continue
        rail = f.props.get("subtype") == "rail"
        over = [q for q in _straight(g.intersection(wet)) if q.length > .5]
        if sum(q.length for q in over) < .6 * least:
            continue
        t = [g.project(shapely.Point(q.coords[e])) for q in over for e in (0, -1)]
        a, b = max(min(t) - 8, 0), min(max(t) + 8, g.length)
        if sum(q.length for q in over) < .5 * (b - a) or any(wet.contains(g.interpolate(q)) and wet.boundary.distance(g.interpolate(q)) > 6 for q in (a, b)):
            continue  # two brooks far apart, or a landing stage, which has one end only
        if rail:
            high = [r.get("value") or 0 for r in f.props.get("level_rules") or [] if (u := r.get("between") or (0, 1)) and (u[0] or 0) * g.length <= (a + b) / 2 <= (1 if u[1] is None else u[1]) * g.length]
            if not high or max(high) < 1:
                continue
            f = replace(f, geom=substring(g, a, b), props={**f.props, "level_rules": [dict(value=max(high), between=None)], "road_flags": [dict(values=["is_bridge"], between=None)]})
        if max(abs(v) for v in f.geom.bounds) < reach:
            out.append(f)
    # the pavements and cycle tracks of a street that goes over are on its deck
    streets = shapely.union_all([f.geom for f in out if f.props.get("class") in surface.CARRIAGE]).buffer(18, cap_style="flat")
    return [f for f in out if f.props.get("class") in surface.CARRIAGE or f.props.get("subtype") == "rail" or f.geom.intersection(streets).length < .6 * f.geom.length]


def _axis(poly, lines):
    """The line down the middle of an outline: the longest of what crosses it, or its own long way."""
    from shapely.ops import linemerge
    best = None
    if lines:
        m = linemerge(shapely.union_all(lines)) if len(lines) > 1 else lines[0]
        best = max(_straight(m), key=lambda q: q.intersection(poly).length, default=None)
        if best is not None and (d := np.hypot(*(np.asarray(best.coords)[:, :2] - best.coords[0][:2]).T))[-1] < .3 * best.length and len(d) > 2:  # out one track and back the other
            best = shapely.LineString(np.asarray(best.coords)[:int(d.argmax()) + 1])
    box = np.asarray(shapely.oriented_envelope(poly).exterior.coords)[:4] if poly.area > 0 else None
    if box is None or len(box) < 4:
        return best
    e = np.roll(box, -1, 0) - box
    L = np.hypot(*e.T)
    if best is None or best.intersection(poly).length < .45 * math.sqrt(poly.area):
        i = int(L[:2].argmax())
        a, b = (box[i] + box[(i + 3) % 4]) / 2, (box[(i + 1) % 4] + box[(i + 2) % 4]) / 2
        best = shapely.LineString([a, b])
    return best


def _ribbon(poly, axis):
    """Stations along an outline, their middles, the way to the right, and half the width there."""
    c = np.asarray(axis.simplify(.3).coords)[:, :2]
    d0, d1 = c[0] - c[min(1, len(c) - 1)], c[-1] - c[-2]
    c = np.vstack([c[0] + d0 / max(np.hypot(*d0), 1e-6) * 60, c, c[-1] + d1 / max(np.hypot(*d1), 1e-6) * 60])
    ln = shapely.LineString(c)
    inn = _straight(ln.intersection(poly.buffer(.05)))
    if not inn:
        return None
    ends = [sorted(ln.project(shapely.Point(q.coords[i])) for i in (0, -1)) for q in inn]
    s0, s1 = max(ends, key=lambda q: q[1] - q[0])
    for a, b in ends:  # a notch in the outline does not end the bridge
        if a - s1 < 4 and b > s1:
            s1 = b
        if s0 - b < 4 and a < s0:
            s0 = a
    L = s1 - s0
    if L < 2.5:
        return None
    n = max(4, int(math.ceil(L / STEP)) + 1)
    s = np.linspace(s0, s1, n)
    p = shapely.get_coordinates(shapely.line_interpolate_point(ln, s))
    if n > 8:
        q = np.vstack([ndimage.gaussian_filter1d(p[:, i], 1.5, mode="nearest") for i in (0, 1)]).T
        q[:2], q[-2:] = p[:2], p[-2:]
        p = q
    for turn in range(2):  # once to find the middle, once along it
        t = np.gradient(p, axis=0)
        t = np.vstack([ndimage.gaussian_filter1d(t[:, i], 1.2, mode="nearest") for i in (0, 1)]).T
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        out = np.column_stack([-t[:, 1], t[:, 0]])
        l, r = np.zeros(n), np.zeros(n)
        at = p.copy()
        at[0], at[-1] = p[0] + t[0] * min(.6, L / 8), p[-1] - t[-1] * min(.6, L / 8)
        for i in range(n):
            cut = shapely.LineString([at[i] - out[i] * 45, at[i] + out[i] * 45]).intersection(poly)
            for q in _straight(cut):
                a, b = sorted((np.asarray(q.coords)[[0, -1], :2] - at[i]) @ out[i])
                if a <= .4 and b >= -.4:
                    l[i], r[i] = max(-a, 0), max(b, 0)
        ok = l + r > .8
        if ok.sum() < 3:
            return None
        k = np.arange(n)
        l, r = np.interp(k, k[ok], l[ok]), np.interp(k, k[ok], r[ok])
        size = 9 if n > 12 else 5 if n > 6 else 3
        l, r = (ndimage.gaussian_filter1d(ndimage.median_filter(q, size, mode="nearest"), .8, mode="nearest") for q in (l, r))
        if turn == 0:
            p = p + out * ((r - l) / 2)[:, None]
    half = np.minimum((l + r) / 2, 1.35 * np.median(l + r) / 2)
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    return s, p, out, half


FLOAT = .55  # how high a floating dock lies over the water, metres


def find(w) -> None:
    """w.data["bridges"], as yet without heights."""
    outlines, extra, lines = _sources(w)
    out: list[Bridge] = []
    used: set[int] = set()
    tree = shapely.STRtree([f.geom for f in lines]) if lines else None
    more = shapely.STRtree([g for g, _, _ in extra]) if extra else None

    def add(poly, axis, name, tags, members, others=()):
        if (q := _ribbon(poly, axis)) is None:
            return
        s, p, n, half = q
        b = Bridge(s, p, n, half, np.zeros(len(s)), np.zeros(len(s)), None, name, {k: v for k, v in tags.items() if k != "level"}, outline=poly)  # (the map's own `level` is a word; ours, below, is a number)
        laid: dict[str, float] = {}
        for f in members:
            m = np.asarray(f.geom.segmentize(4).coords)[:, :2]
            i = np.argmin(((m[:, None] - p[None]) ** 2).sum(-1), 1)
            v = ((m - p[i]) * n[i]).sum(1)
            t = np.asarray(f.geom.coords)[[0, -1], :2]
            way = 1 if (t[1] - t[0]) @ (p[-1] - p[0]) > 0 else -1
            train = f.props.get("subtype") == "rail"
            b.lines.append((float(np.median(v)), 3.2 if train else surface.width_of(f), "rail" if train else f.props.get("class"), way * surface.one_way(f), f.geom.length))
            b.tags["level"] = max(b.tags.get("level", 0), _level(f))
            for r in f.props.get("road_surface") or []:
                if r.get("value") and not r.get("guessed") and f.props.get("class") in surface.CARRIAGE:
                    a, z = r.get("between") or (0, 1)
                    laid[r["value"]] = laid.get(r["value"], 0) + f.geom.length * ((1 if z is None else z) - (a or 0))
            b.name = b.name or (f.name if f.props.get("class") in surface.CARRIAGE else None)
        if laid:
            b.more["laid"] = max(laid, key=laid.get)  # what cars drive on there, by the map
        if any(f.props.get("rest") for f in members):
            b.more["rest"] = True  # the road goes on from its ends as a bridge
        for _, nm, t in others:
            b.tags = {**{k: v for k, v in t.items() if k in ("structure", "bridge:structure", "bridge", "surface", "material", "start_date", "covered", "railway", "class")}, **b.tags}
            b.name = b.name or nm
        b.rail = any(q[2] == "rail" for q in b.lines) or not any(q[2] in surface.CARRIAGE for q in b.lines) and any(t.get("railway") in ("rail", "light_rail", "narrow_gauge", "tram", "subway") for t in (tags, *(t for _, _, t in others)))  # (a path beside or under the track does not make it a footbridge)
        ways = [q for q in b.lines if (q[2] in surface.CARRIAGE or q[2] == "rail") and q[4] > .3 * b.length]
        if ways:
            edge = float(np.median(half))
            a, z = min(q[0] - q[1] / 2 for q in ways), max(q[0] + q[1] / 2 for q in ways)
            rim = .45 if edge > 2.6 else .2
            if not b.rail and any(q[2] != "rail" for q in ways):  # it reaches to the pavements, where the map has them, or leaves the usual room for them
                feet = [q[0] for q in b.lines if q[2] in ("footway", "path", "pedestrian") and q[4] > .3 * b.length]
                left, right = [v for v in feet if v < a + 1], [v for v in feet if v > z - 1]
                walk = float(np.clip(.15 * edge * 2, 1.3, 4.5)) if 2 * edge > z - a + 2.4 else rim
                a, z = max(left) + (max(left) + edge) * .85 if left else min(a, -edge + walk), min(right) - (edge - min(right)) * .85 if right else max(z, edge - walk)
            a, z = max(a, -edge + rim), min(z, edge - rim)
            if z - a > 2:
                b.road = (float(a), float(z))
        out.append(b)

    for poly, name, tags in sorted(outlines, key=lambda q: -q[0].area):
        poly = max(getattr(poly, "geoms", [poly]), key=lambda q: q.area)
        if poly.geom_type != "Polygon" or any(b.outline is not None and b.outline.intersection(poly).area > .5 * poly.area for b in out):
            continue
        size = max(np.hypot(*np.diff(np.asarray(shapely.oriented_envelope(poly).exterior.coords)[:3], axis=0).T))
        mine, within = [], {}
        for i in map(int, tree.query(poly, predicate="intersects") if tree is not None else []):
            part = max(_straight(lines[i].geom.intersection(poly)), key=lambda q: q.length, default=None)
            if part is not None and part.length > .55 * min(lines[i].geom.length, size):
                mine.append(i)
                within[i] = replace(lines[i], geom=part)
                if part.length > .55 * lines[i].geom.length:
                    used.add(i)
        others = [extra[i] for i in more.query(poly, predicate="intersects") if extra[i][0].intersection(poly).length > .55 * min(extra[i][0].length, size)] if more is not None else []
        inn = [within[i] for i in mine]
        ways = [f.geom for f in inn if f.props.get("class") in surface.CARRIAGE or f.props.get("subtype") == "rail"] or [f.geom for f in inn] or _straight(shapely.union_all([g.intersection(poly) for g, _, _ in others]))
        add(poly, _axis(poly, ways), name, tags, inn, others)
    for b in out:  # where the map draws a deck, its road has the room there is
        if b.road and len(own := [q for q in b.lines if q[2] in surface.CARRIAGE and q[4] > .3 * b.length]) == 1 and own[0][1] > b.road[1] - b.road[0] > 5:
            b.lines = [(q[0], b.road[1] - b.road[0], *q[2:]) if q is own[0] else q for q in b.lines]
            for i in tree.query(b.outline, predicate="intersects"):
                if lines[i].props.get("fits") == round(own[0][1], 2) and lines[i].geom.intersection(b.outline).length > .5 * min(b.length, lines[i].geom.length):
                    lines[i].props["fits"] = round(b.road[1] - b.road[0], 2)
    for b in out:  # one outline round a whole tangle of ramps: a deck is a band along one line, and what branches off it is a deck of its own
        if b.outline.area > 1.5 * (band := _band(b)).area:
            b.outline = band
    # lines the map draws no outline for: as wide as what they carry, side by side ones on one deck
    left = [f for i, f in enumerate(lines) if i not in used and f.geom.length > 3]
    done = [b.outline for b in out]
    if done:
        whole = shapely.union_all(done).buffer(.5)
        left = [f for f in left if f.geom.intersection(whole).length < .5 * f.geom.length]
        used |= {i for i, f in enumerate(lines) if f.geom.length > 3 and f.geom.intersection(whole).length >= .5 * f.geom.length}  # (one that goes over several)
        # an outline often ends at the anchorage: what leads up to it stands on arches of its own
        left += [replace(lines[i], geom=q, props={**lines[i].props, "rest": True}) for i in sorted(used) for q in _straight(lines[i].geom.difference(whole))
                 if q.length > 15 or lines[i].props.get("class") in surface.CARRIAGE and (q.length > 3 and q.length > .9 * lines[i].geom.length or q.length > 1 and all(whole.distance(shapely.Point(q.coords[e])) < .1 for e in (0, -1)))]  # (or a piece of road of its own, or a gap between two outlines, however short)
    for group in _abreast(left):
        poly = shapely.union_all([f.geom.buffer(_wide(f) / 2, cap_style="flat", join_style="mitre") for f in group]).buffer(.4, join_style="mitre").buffer(-.4, join_style="mitre")
        poly = max(getattr(poly, "geoms", [poly]), key=lambda q: q.area)
        ways = [f.geom for f in group if f.props.get("class") in surface.CARRIAGE or f.props.get("subtype") == "rail"] or [f.geom for f in group]
        others = [extra[i] for i in more.query(poly, predicate="intersects") if extra[i][0].intersection(poly).length > .55 * extra[i][0].length] if more is not None else []
        add(poly, _axis(poly, ways), None, {}, group, others)
    for p in supports(w):  # the piers the map does have
        for b in out:
            if p.area > 30 and b.length > 40 and b.outline.intersection(p).area > .25 * p.area:
                b.more.setdefault("piers", []).append(float(b.s[np.argmin(((b.c - np.array(p.centroid.coords[0])) ** 2).sum(1))]))
    w.data["bridges"] = out


def supports(w) -> list:
    """The outlines of piers and towers of bridges, where the map has them."""
    return [f.geom for f in w.data["near"].get("infrastructure", []) if f.props.get("class") == "bridge_support" and f.geom.geom_type in ("Polygon", "MultiPolygon")]


def _abreast(lines) -> list[list]:
    """Pieces that are one deck: end to end, or side by side with no gap and on one level."""
    if not lines:
        return []
    boxes = [f.geom.buffer(_wide(f) / 2 + .6, cap_style="flat") for f in lines]
    tree = shapely.STRtree(boxes)
    root = list(range(len(lines)))

    def top(i):
        while root[i] != i:
            i = root[i]
        return i

    way = [np.subtract(f.geom.coords[-1][:2], f.geom.coords[0][:2]) / max(f.geom.length, 1e-6) for f in lines]
    for i, j in zip(*tree.query(boxes, predicate="intersects")):
        if i >= j or _level(lines[i]) != _level(lines[j]):
            continue
        same = lines[i].props.get("subtype") == lines[j].props.get("subtype")
        along = abs(way[i] @ way[j]) > .94
        a, b = lines[i].geom, lines[j].geom
        touch = a.distance(b) < .05
        beside = a.hausdorff_distance(b) < 14 and min(a.length, b.length) > .7 * max(a.length, b.length) and boxes[i].intersection(boxes[j]).length > .8 * min(a.length, b.length)
        over = boxes[i].intersection(boxes[j]).area > .3 * min(boxes[i].area, boxes[j].area) and same  # no two decks lie in one place
        if along and (beside or over or touch and same and (a.touches(b))):
            root[top(int(i))] = top(int(j))
    out: dict[int, list] = {}
    for i, f in enumerate(lines):
        out.setdefault(top(i), []).append(f)
    return list(out.values())


# ------------------------------------------------------------------------------------------------ how high

def _ashore(b) -> bool:
    """A walk of boards laid along a beach or through dunes, which maps call a bridge of wood too: the paths to the water cross it on the level (Main Beach,
    Noosa Heads, whose half kilometre of boards climbed seven metres over them)."""
    return b.kind == "boardwalk" and b.length > 60 and b.tags.get("wet", 0) < .1


def _beneath(w, b, order):
    """What a deck passes over: (from, to, height to be clear of) along it."""
    near, got = w.data["near"], []
    core = b.outline
    ln = shapely.LineString(b.c)
    for f in w.data["_under"].query(core, predicate="intersects"):
        g, high, wide = w.data["_unders"][f]
        for q in getattr(g.intersection(core), "geoms", [g.intersection(core)]):
            if q.is_empty:
                continue
            t = [ln.project(shapely.Point(p)) for p in shapely.get_coordinates(q)]
            if min(t) < 3 or max(t) > b.length - 3:  # it meets the bridge's end: a junction, not a crossing
                continue
            got.append((min(t) - wide, max(t) + wide, high))
    return got


def lay(w) -> None:
    """Give every bridge its heights, its kind, and keep the ground beneath it out of its deck."""
    B: list[Bridge] = w.data.get("bridges") or []
    if not B:
        return
    from .facades import region
    where = region(w.place, w.frame.lat, w.frame.lon, w.origin_elevation)
    g = w.grids[0]
    near = w.data["near"]
    under = [(f.geom, 6.4 if f.props.get("subtype") == "rail" else 4.9 if f.props.get("class") in surface.CARRIAGE else 2.7, (surface.width_of(f) / 2 if f.props.get("subtype") != "rail" else 2) + .8)
             for f in near.get("segment", []) if f.geom.geom_type == "LineString" and not surface.raised(f) and f.props.get("subtype") in ("road", "rail")]
    w.data["_unders"], w.data["_under"] = under, shapely.STRtree([q[0] for q in under])
    scans = [q for q in zip(w.grids, w.data.get("scans") or [], (1.2, 6.0)) if q[1] is not None]

    # where decks end: on the ground, or on each other
    B.sort(key=lambda b: (b.tags.get("level", 1), -b.length))
    ends = [(i, e, b.c[-e]) for i, b in enumerate(B) for e in (0, 1)]
    free: dict[tuple[int, int], tuple[int, int] | tuple[int, float]] = {}
    maybe: dict[tuple[int, int], list[tuple[int, float]]] = {}
    edges = [shapely.LineString([B[i].c[-e] - B[i].n[-e] * B[i].half[-e] * .7, B[i].c[-e] + B[i].n[-e] * B[i].half[-e] * .7]) for i, e, _ in ends]
    beside = shapely.STRtree(edges)
    for q, (i, e, p) in enumerate(ends):
        mates = [k for k in beside.query(edges[q], predicate="dwithin", distance=2.5) if ends[k][0] != i and abs(B[ends[k][0]].n[-ends[k][1]] @ B[i].n[-e]) > .7]
        if mates:
            k = min(mates, key=lambda k: edges[k].distance(edges[q]) + np.hypot(*(ends[k][2] - p)) * .1)
            free[i, e] = (ends[k][0], -1 - ends[k][1])
            continue
        if B[i].more.get("rest"):
            by = [j for j, o in enumerate(B) if j != i and not o.more.get("rest") and o.road and o.outline.distance(edges[q]) < 2.5]
            if B[i].name:  # its own road before a slip road that comes in there
                by = [j for j in by if B[j].name == B[i].name]
            if by:
                maybe[i, e] = [(j, float(np.clip(shapely.LineString(B[j].c).project(shapely.Point(p)), .1, B[j].length - .1))) for j in by]
                free[i, e] = maybe[i, e][0]
                continue
        for j, o in enumerate(B):  # it leaves another somewhere along its length
            if j != i and o.length > B[i].length * .3 and o.outline.distance(shapely.Point(p)) < .6:
                s = shapely.LineString(o.c).project(shapely.Point(p))
                if 4 < s < o.length - 4:
                    free.setdefault((i, e), (j, s))
                    maybe.setdefault((i, e), []).append((j, s))

    def ground(x, z):
        return w.height(np.atleast_1d(x), np.atleast_1d(z))

    def landing(b, e):
        """The height of the bank or street an end comes to, and how much farther than the outline it lies."""
        p, q, side = (b.c[0], b.c[1], b.n[0]) if e == 0 else (b.c[-1], b.c[-2], b.n[-1])
        t = (p - q) / max(np.hypot(*(p - q)), 1e-6)
        d, v = np.arange(0, 13.0), np.array([-.55, 0, .55]) * float(b.half[0 if e == 0 else -1])
        at = p + t * d[:, None, None] + side * v[None, :, None]
        h = np.median(ground(at[..., 0].ravel(), at[..., 1].ravel()).reshape(len(d), len(v)), 1)
        near = h[1:7]
        if wall := h.max() - near.max() > 2.5 and np.gradient(h).max() > .8:  # a wall a little way on
            near = h
        y = float(np.median(near[near > near.max() - .8]))
        if (b.road is None or wall) and not b.rail and b.length < 60 and (on := _onward(w, b, e)) is not None:  # a footbridge ends as high as the path it leads to, not as the terrace or the abutment past it; nor does a street's climb over the street it comes to, up the rock behind that (Setenil)
            low = float(np.median(ground(*on.T)))
            if low < y - 1.5:
                return low, 0.0
        return y, float(d[np.argmax(h > y - .5)])

    for i, b in enumerate(B):
        for e in (0, 1):
            if (i, e) not in free and scans and b.length > 200:
                _carry_on(w, b, e, scans, ground, [o.outline for o in B if o is not b])
    for i, b in enumerate(B):
        for e in (0, 1):
            if (i, e) not in free and .5 < (far := landing(b, e)[1]) < 13:
                _longer(b, e, far + .6)
        a, z = b.c, b.n
        y = ground(a[:, 0], a[:, 1]).astype(float)
        sides = np.minimum(y, np.minimum(ground(*(a + z * b.half[:, None] * .8).T), ground(*(a - z * b.half[:, None] * .8).T)))
        b.low = sides
        on = np.zeros(len(a), bool)
        for r in (1, 0):
            wet, level = (w.data.get("wet") or {}).get(r), (w.data.get("water_level") or [None] * 2)[r] if len(w.data.get("water_level") or []) > r else None
            if wet is None or level is None:
                continue
            f = w.grids[r]
            here = f.contains(*a.T, f.cell) & (True if r == 0 else ~g.contains(*a.T, g.cell))
            over = here & (f.sample(wet.astype(np.float32), *a.T) > .5)
            if over.any():
                at = f.sample(level, *a.T)
                b.low = np.where(over, np.maximum(b.low, at), b.low)
                b.more["water"] = float(np.median(at[over]))
                on |= over
        b.tags["wet"] = float(on.mean())
        if on.any():
            b.more["on"] = on
        b.ends = ((i, 0) not in free, (i, 1) not in free)
        if b.name and (b.more.get("rest") or not on.any()) and any(o.name and (o.name == b.name or _known(o.name) == _known(b.name) is not None) and (o.length > b.length or o is not b and not on.any() and _crosses(w, o)) and not o.more.get("rest") for o in B):
            b.more["leads"] = True  # a long way up to a great bridge is not another one, whatever the map calls it (Brooklyn Bridge Promenade)
        refuges.tell(w, b)
        b.kind, b.more = _kind(b, where, b.more)
        b.more.pop("leads", None)
        if where == "low" and b.kind == "arch" and not b.more.get("stone") and (b.tags.get("material") in ("stone", "granite", "limestone", "sandstone") or w.place.get("cc") == "BE" and (since(b.tags) or 0) >= 1840):
            b.more["stone"] = "#aaa292"  # Belgium's towns built theirs of the Meuse's and Euville's limestone from the railways on (St Michael's in Ghent); an older one, and any of Holland's, is of brick
        if b.kind == "arch" and "rail" not in b.more and b.road is not None and not b.rail and (w.place.get("cc") == "NL" or w.place.get("cc") == "BE" and (since(b.tags) or 0) >= 1840):
            b.more["rail"] = "iron"
            b.more.setdefault("paint", "#2c3231")
        _stand(w, b)
    for (i, _), (o, _) in list(free.items()) * 3:  # what leads up to a great bridge wears its paint
        if B[o].more.get("paint") and not (B[i].name and "stone" in B[i].more):
            B[i].more.setdefault("paint", B[o].more["paint"])
    for b in B:
        if scans or w.data.get("decks_told"):
            if _scanned(w, scans, b) and b.more.get("rest") and np.median(b.y - b.low) < 2:
                b.more["flat"] = b.more.pop("seen")  # that was the ground
    _stacked(B, free)
    # ends on the ground are known, and those the laser saw; the others settle between their neighbours
    Y = np.zeros((len(B), 2))
    for i, b in enumerate(B):
        for e in (0, 1):
            Y[i, e] = b.y[-e] if b.more.get("seen") else landing(b, e)[0] if (i, e) not in free else float(b.low[0 if e == 0 else -1])
            if "on" in b.more and b.more["on"][-e] and not b.more.get("seen"):  # a gangway comes down to a float, not to the bed of the river
                Y[i, e] = max(Y[i, e], b.more["water"] + FLOAT)
    for i, b in enumerate(B):  # no road runs down to the water: an end that seems to was never measured, and lies about as high as the other
        if b.length > 200 and not b.more.get("seen"):
            Y[i] = np.maximum(Y[i], Y[i].max() - .025 * b.length)
            if "deck" in b.more and "water" in b.more:
                Y[i] = np.maximum(Y[i], b.more["water"] + b.more["deck"] * .8)
    for i, b in enumerate(B):  # a lookout that juts out over a drop is level, and comes to the ground at one end only
        if b.road is None and not b.rail and b.length < 120 and abs(Y[i, 0] - Y[i, 1]) > max(.3 * b.length, 4) and not b.more.get("seen"):
            e = int(np.argmin(Y[i]))
            if (i, e) not in free and not _met(w, b, e):
                Y[i, e] = Y[i, 1 - e]
                b.kind, b.more["juts"] = "lookout", e
    # what an end lies under is not what it runs into: of the decks there it joins the one it can climb to, or none
    for (i, e), l in maybe.items():
        o = B[free[i, 1 - e][0]] if (i, 1 - e) in free else None
        about = lambda j, s: float(B[j].deck(s)) if B[j].more.get("seen") else float(Y[j, 0] + (Y[j, 1] - Y[j, 0]) * s / B[j].length)
        at = float(Y[i, 1 - e]) if o is None else about(free[i, 1 - e][0], -int(-1 - free[i, 1 - e][1]) * -o.length if free[i, 1 - e][1] < 0 else free[i, 1 - e][1])
        j, s = min(l, key=lambda q: abs(about(*q) - at))
        if abs(about(j, s) - at) < .1 * B[i].length + 2:
            free[i, e] = (j, s)
        else:
            del free[i, e]
            Y[i, e] = landing(B[i], e)[0]
    for i, b in enumerate(B):  # a road that goes on in the air from an end does not come down to the ground there: it lies as high as the deck it is on its way to
        for e in (0, 1):
            if b.more.get("rest") and (i, e) not in free and not b.more.get("seen"):
                p = shapely.Point(b.c[-e])
                d, _, j = min(((o.outline.distance(p), j, j) for j, o in enumerate(B) if o.road and not o.more.get("rest") and b.name and o.name == b.name), default=(1e9, 0, 0))
                if d < 600:
                    y = float(B[j].deck(shapely.LineString(B[j].c).project(p))) if B[j].more.get("seen") else float(Y[j].mean())
                    Y[i, e] = max(Y[i, e], y - .008 * d)
    need = [[] if _ashore(b) else _beneath(w, b, i) for i, b in enumerate(B)]
    thick = [depth(b) for b in B]
    over = [max([h + thick[i] + float(b.ground(np.clip((s0 + s1) / 2, 0, b.length))) for s0, s1, h in need[i]], default=-1e9) for i, b in enumerate(B)]
    chained = [k for k in free]
    for turn in range(60):
        if not chained:
            break
        for i, e in chained:
            o, at = free[i, e]
            if B[i].more.get("seen"):
                continue
            if B[o].more.get("seen"):
                Y[i, e] = float(B[o].y[-int(-1 - at)] if at < 0 else B[o].deck(at))
                continue
            if at < 0:
                f = int(-1 - at)
                # between this one's other end and the other one's
                l0, l1 = B[i].length, B[o].length
                v = (Y[i, 1 - e] / l0 + Y[o, 1 - f] / l1) / (1 / l0 + 1 / l1)
                v = max(v, min(over[i], over[o]) if min(over[i], over[o]) > -1e8 else max(over[i], over[o]) - .04 * min(l0, l1), Y[i, 1 - e] - .07 * l0)
                Y[i, e] = Y[o, f] = v
            else:
                Y[i, e] = Y[o, 0] + (Y[o, 1] - Y[o, 0]) * at / B[o].length

    for i, b in enumerate(B):
        if b.more.get("seen"):
            continue
        u = b.s / b.length
        y = Y[i, 0] * (1 - u) + Y[i, 1] * u
        hump = 4 * u * (1 - u)
        y = y + hump * _camber(b)
        lift = 0.0
        for s0, s1, high in need[i]:
            m = np.clip((s0 + s1) / 2, 0, b.length)
            want, rise = float(b.ground(m)) + high + thick[i] - float(np.interp(m, b.s, y)), float(np.interp(m, b.s, hump))
            lift = max(lift, want / rise if rise > .6 else min(want / max(rise, .35), .012 * b.length))  # near its ends a deck cannot rise for what goes under
        if "water" in b.more and b.kind != "boardwalk":
            on = b.more["on"]
            clear = min(1.2 + .02 * b.length, 4)
            on = on & (hump > .6)
            if on.any():
                lift = max(lift, float(np.max((b.more["water"] + clear + thick[i] - y[on]) / hump[on])))
        steep = .10 if b.road is None else .085
        if b.road and all(b.ends) and b.kind != "boardwalk" and g.contains(*b.c[[0, -1]].T, 25).all():  # it is the road that climbs to a bridge, over a hundred metres, and hardly the deck
            soft = min(lift, .005 * b.length)
            more = max([soft and (lift - soft) * float(np.interp(np.clip((s0 + s1) / 2, 0, b.length), b.s, hump)) for s0, s1, _ in need[i]] + ([lift - soft] if "water" in b.more else []), default=0.0)
            if more > .1:
                up = _approach(w, b, more, max(0.0, b.more["water"] + .5 + thick[i] - float(y[b.more["on"]].min())) if "water" in b.more else 0.0, y[[0, -1]])
                y, steep, b.more["up"] = y + up, .045 if up else steep, up
                lift = max(soft, lift - up)
        y = y + hump * min(max(lift, 0), steep * b.length / 4 + .2 if steep > .05 else max(.012 * b.length - _camber(b), 0)) * (b.kind != "lookout")
        if b.kind == "boardwalk":
            y = ndimage.gaussian_filter1d(ndimage.maximum_filter1d(b.low, 3), 2, mode="nearest") + .22 if _ashore(b) else np.maximum(y, b.low + .45)
        b.y = y
    _raised(w, B)
    for i, b in enumerate(B):  # the laser met people, lamps and cars where a deck comes to the street: it ends as high as that
        for e in (0, 1):
            if b.more.get("seen") and (i, e) not in free and g.contains(*b.c[-e], 10).all() and .25 < abs(off := float(b.y[-e]) - landing(b, e)[0]) < 1.6:
                far = np.clip((b.length - b.s if e else b.s) / min(18, b.length / 2), 0, 1)
                b.y = b.y - off * (1 - far * far * (3 - 2 * far))
    for i, b in enumerate(B):
        _over_the_street(b, need[i], thick[i])
    _beside(B)
    _once(B)
    _grounded(w, B)
    from . import bascule, bastei, galata, grades, greats, hungerford, ironarch, joins, meets, rialto, ronda
    grades.settle(w, B)
    hungerford.settle(w, B)
    bascule.settle(w, B)
    rialto.settle(w, B)
    ronda.settle(w, B)
    ironarch.settle(w, B)
    bastei.settle(w, B)
    refuges.settle(w, B)
    for b in B:
        if b.more.get("build") == "galata":
            galata.profile(b)
        greats.layout(b)
    _on_the_piers(B)
    del w.data["_unders"], w.data["_under"]
    _over_each_other(B)
    joins.decks(B)
    meets.find(B)
    dig(w, B)
    surveyed = sum(bool(b.more.get("seen")) for b in B)
    named = [b.name for b in B if b.name]
    w.note("bridges", "mapped", "OpenStreetMap contributors, via Overture Maps", f"{len(B)}" + (f", {', '.join(dict.fromkeys(named))[:160]}" if named else "") + ": where they are, their outline and often their kind"
           + (f"; the height of {surveyed} from the laser" if surveyed else "") + ". How many arches or piers, and their ornaments, follow the kind, the length and the country")


def _stacked(B, free) -> None:
    """Where a town has built its streets one over another, the survey takes the upper one for the ground, and what the laser saw on it is the deck
    all the same: if either end comes to the ground or to a deck that was seen as high as this, no other height fits. (A bridge newer than the
    flight has the ground seen in its place as well, but leads to something higher: where only the ground was seen, a deck must meet it there.)"""
    lain = {i: b.more.pop("lain") for i, b in enumerate(B) if "lain" in b.more and b.more.get("rest")}
    for i in lain:
        B[i].y = lain[i]
    left = [i for i, b in enumerate(B) if (b.more.pop("flat", None) or i in lain) and not any(q[2] in ("motorway", "trunk") or q[2] in RAILS for q in b.lines)]
    for turn in range(4):  # one after another, along a street that the map cuts into pieces
        for i in list(left):
            b, good, bad = B[i], 0, 0
            for e in (0, 1):
                if (i, e) in free:
                    o, at = free[i, e]
                    if B[o].more.get("seen"):
                        near = abs(float(B[o].y[-int(-1 - at)] if at < 0 else B[o].deck(at)) - b.y[-e]) < 2.5
                        good, bad = good + near, bad + (not near)
                elif i not in lain:
                    good += 1
            if good and not bad:
                b.more["seen"] = True
                if i in lain:
                    b.more["flush"] = True
                left.remove(i)
    # A round over a plaza is several pieces, each of which leads only to the next, and none was seen for certain: they were given a hump of their own each, twelve feet over
    # the street. Where every one of them lies straight between its ends and as high there as the next, that is the street.
    rest = set()
    for i in left:
        b = B[i]
        line = np.full(len(b.s), np.median(b.y))
        for _ in range(4):  # (what stands higher is a tree over it, or the eaves of a house)
            on = b.y - line < .3
            line = np.polyval(np.polyfit(b.s[on], b.y[on], 1), b.s) if on.sum() > .4 * len(line) else line
        if np.mean(np.abs(b.y - line) < .6) > .6:
            b.y = np.where(b.y - line > .3, line, np.maximum(b.y, line - .3))
            rest.add(i)
    height = lambda o, at: float(B[o].y[-int(-1 - at)] if at < 0 else B[o].deck(at))
    def odd(i, e):
        o, at = free[i, e]
        if o not in rest and not B[o].more.get("seen"):
            return B[o].road is not None  # (a path that nobody measured hangs on these, and not they on it)
        return abs(height(o, at) - float(B[i].y[-e])) > .6
    while out := {i for i in rest if not any((i, e) in free for e in (0, 1)) or any((i, e) in free and odd(i, e) for e in (0, 1))}:
        rest -= out
    for i in rest:
        B[i].more["seen"] = B[i].more["flush"] = True


def _once(B) -> None:
    """A great bridge that the map draws road by road, one line for each, still stands there once: the line nearest the middle of them stays."""
    by: dict[str, list] = {}
    for b in B:
        if b.kind == "suspension" and b.more.get("half") and b.name and b.length > .8 * b.more.get("main", 1e9):
            by.setdefault(b.name, []).append(b)
    gone = set()
    for all_ in by.values():
        while all_:
            first = max(all_, key=lambda b: b.length)
            line = shapely.LineString(first.c)
            same = [b for b in all_ if np.median(shapely.distance(line, shapely.points(b.c))) < 1.5 * first.more["half"]]
            all_ = [b for b in all_ if not any(b is o for o in same)]
            mid = np.array([np.mean([b.at(b.length * u if (b.c[-1] - b.c[0]) @ (first.c[-1] - first.c[0]) > 0 else b.length * (1 - u)) for b in same], 0) for u in (.35, .5, .65)])
            keep = min(same, key=lambda b: float(shapely.distance(shapely.LineString(b.c), shapely.points(mid)).sum()))
            gone |= {id(b) for b in same if b is not keep}
            if (up := keep.more.get("upper")) and keep.more.get("seen"):
                # the laser met the upper roads; but over the middle, open to the sky between them, the lower deck. A line that runs a storey beneath another one is down there already
                at, amid = shapely.points(keep.c), np.abs(keep.s / keep.length - .5) < .25
                over = [np.median((np.interp(shapely.line_locate_point(shapely.LineString(b.c), at), b.s, b.y) - keep.y)[amid]) for b in same if b.more.get("seen") and b is not keep]
                if max(over, default=0) < .5 * up:  # all of them come to the ground together
                    u = np.clip(np.minimum(keep.s, keep.length - keep.s) / 250, 0, 1)
                    keep.y = keep.y - up * u * u * (3 - 2 * u)
    B[:] = [b for b in B if id(b) not in gone]


def _beside(B) -> None:
    """A pavement that no outline holds and no laser was sure of floats no higher than the road deck it runs along."""
    roads = [o for o in B if o.road or any(q[2] in surface.CARRIAGE for q in o.lines)]
    for b in B:
        if not b.more.get("rest") or b.more.get("seen") or b.wide(b.length / 2) > 8 or any(q[2] in surface.CARRIAGE or q[2] in RAILS for q in b.lines):
            continue
        off = np.full(len(b.s), np.nan)
        for o in roads:
            if o is b or o.outline.distance(b.outline) > 4:
                continue
            line = shapely.LineString(o.c)
            p = shapely.points(b.c)
            s = shapely.line_locate_point(line, p)
            n = np.stack([np.interp(s, o.s, o.n[:, k]) for k in (0, 1)], 1)
            along = (shapely.distance(o.outline, p) < 4 + b.half) & (np.abs((n * b.n).sum(1)) > .94) & (s > 0) & (s < o.length)
            off = np.where(along & (np.isnan(off) | (o.more.get("seen") is not None)), np.interp(s, o.s, o.y) - b.y, off)
        on = ~np.isnan(off)
        if on.mean() > .25 and np.median(off[on]) < -.8:
            b.y = b.y + np.minimum(np.interp(b.s, b.s[on], off[on]), 0)
            b.more["along"] = True


def _carry_on(w, b, e, scans, ground, others) -> None:
    """A great bridge that is still in the air where the map near by ends goes on along the road, as far as the laser sees it over the ground."""
    from . import geo
    end = b.c[-e]
    if (g := w.grids[0]).contains(*np.atleast_2d(end).T, 0).all():
        return
    out = (b.c[-e] - b.c[5 if e == 0 else -6]) / max(np.hypot(*(b.c[-e] - b.c[5 if e == 0 else -6])), 1e-6)
    most, way = 700.0, None
    p = shapely.Point(end)
    for f in (w.data.get("mid") or {}).get("segment", []):
        if f.props.get("class") in surface.CARRIAGE and f.geom.geom_type == "LineString" and f.geom.distance(p) < 15:
            at = f.geom.project(p)
            for sign in (1, -1):
                q = np.array([f.geom.interpolate(at + sign * d).coords[0] for d in np.arange(0, most, STEP) if 0 <= at + sign * d <= f.geom.length])
                if len(q) > 20 and (q[10] - q[0]) @ out > 0 and (way is None or len(q) > len(way)):
                    way = q + (end - q[0])
    if way is None:
        way = end + out * np.arange(0, most, STEP)[:, None]
    g, scan, _ = scans[-1]
    x, z = way.T
    r, c = (np.clip(np.rint(q).astype(int), 0, g.n - 1) for q in g.rc(x, z))
    over = np.where(g.contains(x, z, g.cell), ndimage.median_filter(scan.surface, 3)[r, c] - w.origin_elevation - geo.drop(x**2 + z**2) - ground(x, z), 0)
    air = ndimage.median_filter((over > 3).astype(int), 15, mode="nearest") > 0
    if others:
        air &= ~shapely.contains_xy(shapely.union_all(others), x, z)
    far = int(np.argmin(air)) if not air.all() else len(air)
    if far * STEP > 12:
        _longer(b, e, 0, way[1:far + 1])


def _band(b):
    """The ground a deck covers, by its middle line and how wide it is."""
    return shapely.Polygon(np.vstack([b.c + b.n * b.half[:, None], (b.c - b.n * b.half[:, None])[::-1]])).buffer(0)


def _longer(b, e, by, new=None) -> None:
    """Carry a deck on, straight or along `new`, to where the bank begins."""
    k, j = (0, 1) if e == 0 else (-1, -2)
    t = (b.c[k] - b.c[j]) / max(np.hypot(*(b.c[k] - b.c[j])), 1e-6)
    many = max(1, round(by / STEP)) if new is None else len(new)
    put = (lambda a, new: np.concatenate([new[::-1], a])) if e == 0 else (lambda a, new: np.concatenate([a, new]))
    if new is None:
        new, turned = b.c[k] + (np.arange(1, many + 1) / many * by)[:, None] * t, np.repeat(b.n[k][None], many, 0)
    else:
        d = np.gradient(ndimage.gaussian_filter1d(np.vstack([b.c[k], new]), 4, axis=0, mode="nearest"), axis=0)[1:] * (-1 if e == 0 else 1)
        turned = np.column_stack([-d[:, 1], d[:, 0]]) / np.maximum(np.hypot(*d.T), 1e-6)[:, None]
        turned *= np.sign(turned[0] @ b.n[k])
    b.c = put(b.c, new)
    b.n, b.half = put(b.n, turned), put(b.half, np.repeat(b.half[k], many))
    b.s = np.r_[0, np.cumsum(np.hypot(*np.diff(b.c, axis=0).T))]
    b.y = b.low = np.zeros(len(b.s))
    b.outline = _band(b)


def _scanned(w, scans, b) -> bool:
    """The deck as the laser saw it, if it did."""
    import warnings

    from . import geo
    v = np.linspace(-.6, .6, 5)
    x = b.c[:, None, 0] + b.n[:, None, 0] * b.half[:, None] * v
    z = b.c[:, None, 1] + b.n[:, None, 1] * b.half[:, None] * v
    h = np.full(x.shape, np.nan)
    for g, scan, least in scans:  # the near ring's fine picture of it, and past that the middle one's, of broad decks only
        if np.median(b.half) < least:
            continue
        r, c = (np.clip(np.rint(q).astype(int), 0, g.n - 1) for q in g.rc(x, z))
        h = np.where(np.isnan(h) & g.contains(x, z, 2 * g.cell), scan.surface[r, c] - w.origin_elevation - geo.drop(x**2 + z**2), h)
    for k, a in (w.data.get("decks_told") or {}).items():  # or as the survey did that took it for ground
        r, c = (np.clip(np.rint(q).astype(int), 0, w.grids[k].n - 1) for q in w.grids[k].rc(x, z))
        h = np.where(np.isnan(h) & w.grids[k].contains(x, z, 2 * w.grids[k].cell), a[r, c], h)
    if np.isfinite(h).mean() < .6:
        return False
    if b.length > 300:
        return _long(b, h)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        h = np.nanpercentile(h, 35, axis=1)  # cars and trusses stand over the deck
    k = np.arange(len(h))
    ok = np.isfinite(h)
    h = np.interp(k, k[ok], h[ok])
    if (h - b.low).max() < 1.5 or b.more.get("rest") and np.quantile(h - b.low, .8) < .5:  # it was flown when there was no bridge, or the bridge was cut out of it, or it is what the survey took for the ground (_stacked)
        b.more["lain"] = np.maximum(ndimage.gaussian_filter1d(ndimage.median_filter(h, max(min(len(h) // 2 * 2 - 1, 15), 1), mode="nearest"), 4, mode="nearest"), b.low)
        return False
    # a deck has no steps in it: what rises or falls faster than any road is a tower, a cable, or the water seen beside it
    size = min(len(h) // 2 * 2 - 1, 31 if b.length > 300 else 15)
    calm = ndimage.median_filter(h, max(size, 3), mode="nearest")
    ok = np.abs(h - calm) < 1.2
    h = np.interp(k, k[ok], h[ok]) if ok.sum() > 3 else calm
    h = ndimage.gaussian_filter1d(ndimage.median_filter(h, 5, mode="nearest"), 5 if b.length > 100 else 2.5, mode="nearest")
    h = _under_a_roof(h)
    if b.road is None and not b.rail and np.median(h - b.low) > max(12, b.length):
        return False  # a few steps of path, and a roof over them
    if np.abs(np.diff(h)).max() > .16 * STEP and np.quantile(np.abs(np.diff(h)), .9) > .11 * STEP:
        return False
    b.y = np.maximum(h, b.low - 3)
    b.more["seen"] = True
    return True


def _under_a_roof(h, steep=.16):
    """Where a street in the air goes in under a house, as Park Avenue does, the laser saw the house: before it climbs there the deck runs on level."""
    n, up = len(h), np.abs(np.diff(h)) > steep * STEP
    for turn in (1, -1):
        g, u = h[::turn], up[::turn]
        late = np.flatnonzero(u[int(.7 * n):])
        if len(late) and np.abs(g[-1] - g[int(.7 * n)]) > 4 and not u[:int(.7 * n)].any():
            k = max(int(.7 * n) + int(late[0]) - 6, 1)  # the smoothing began to lift it a little sooner
            g = g.copy()
            g[k:] = g[k - 1]
            h = g[::turn]
    return h


def footings(b) -> list:
    """Where the towers of a great hung bridge stand, legs and all, as outlines: they stand outside its deck, and a map may hold them as a house of forty parts."""
    if b.kind != "suspension" or "tower" not in b.more or "legs" not in b.more:
        return []
    out = []
    for s in b.more["legs"][:2]:
        c, d = b.at(np.array([s - 16, s + 16]), 0), max(b.more.get("planes") or (b.wide(s),)) + 13
        out.append(shapely.LineString(c).buffer(d, cap_style="flat"))
    return out


def _stand(w, b) -> None:
    """The towers of a bridge in STAND, laid on its deck where they really are; elsewhere the middle of the water has to do."""
    if (at := STAND.get(b.more.get("stand"))) is None:
        return
    line = shapely.LineString(b.c)
    p = [shapely.Point(*w.frame.xz(*q)) for q in at]
    s = sorted(float(line.project(q)) for q in p)
    if max(line.distance(q) for q in p) < 20 and 1 < s[0] and s[1] < b.length - 1:  # (not where the map holds only a piece of it)
        b.more["legs"] = (*s, float(b.more["tower"]))


def _long(b, h) -> bool:
    """A long deck and what stands on it, told apart: the deck is what runs on smoothly beneath towers, cables and trucks."""
    import warnings
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        low, top = np.nanpercentile(h, 25, axis=1), np.nanmax(h, axis=1)
    k = np.arange(len(low))
    ok = np.isfinite(low)
    low, top = np.interp(k, k[ok], low[ok]), np.interp(k, k[ok], np.where(np.isfinite(top), top, low)[ok])
    if np.median(low - b.low) < 2:
        return False
    n = len(k)
    y = ndimage.percentile_filter(ndimage.median_filter(low, 9, mode="nearest"), 35, size=min(n // 2, 180), mode="nearest")
    D = sparse.diags([1.0, -2.0, 1.0], [0, 1, 2], shape=(n - 2, n)).tocsc()
    for near in (9, 6, 4, 2.5, 1.5, 1.2):
        use = np.abs(low - y) < near
        if use.mean() < .25:
            return False
        y = splu((sparse.diags(use + 1e-6) + 3e4 * (D.T @ D)).tocsc()).solve(np.where(use, low, 0) + 1e-6 * y)
    if np.abs(np.diff(y)).max() > .1 * STEP:
        return False
    b.y = np.maximum(y, b.low - 3)
    b.more["seen"] = True
    if b.kind == "suspension" and "legs" not in b.more:  # its two towers
        up = ndimage.median_filter(top - y, 7, mode="nearest")
        first = int(np.argmax(up))
        apart = np.abs(k - first) > .3 * n
        second = int(np.argmax(np.where(apart, up, 0)))
        if up[second] > .75 * up[first] and up[first] > 15:
            mid = []
            for q in (first, second):
                near = np.flatnonzero((up > .8 * up[q]) & (np.abs(k - q) < .1 * n))
                mid.append(float(b.s[near].mean()))
            b.more["legs"] = (min(mid), max(mid), float(up[second]))
    return True


CLIMB = 30.0  # metres of road to each metre that it is raised by: nowhere steeper than one in twenty


def _approach(w, b, more: float, least: float, ends) -> float:
    """Raise the roads that lead up to a bridge by `more` metres, or by as much as the houses beside them leave room for, but not by less than `least`; gives by how much.
    `ends`: how high it comes to land as things are. The road is laid to a line of its own, down from the deck at a twentieth, and the lumps the ground has on the way are inside the bank.
    A survey with a point every thirty metres has no embankment in it, and a deck that has to climb by itself from the foot of one is a ramp."""
    segs = [(f, np.asarray(shapely.segmentize(f.geom, 3.0).coords)[:, :2]) for f in w.data["near"].get("segment", []) if f.geom.geom_type == "LineString" and f.props.get("subtype") == "road"
            and f.props.get("class") in surface.CARRIAGE and not surface.raised(f) and f.geom.length > 1 and f.geom.distance(shapely.MultiPoint(b.c[[0, -1]])) < 4.5 * CLIMB]
    if not segs:
        return least
    p = np.concatenate([c for _, c in segs])
    n, own = len(p), np.repeat(np.arange(len(segs)), [len(c) for _, c in segs])
    half = np.array([surface.width_of(f) / 2 for f, _ in segs])[own]
    long = np.hypot(*(p[1:] - p[:-1]).T)
    on = np.flatnonzero(own[1:] == own[:-1])
    from scipy.spatial import cKDTree
    meet = cKDTree(p).query_pairs(.6, output_type="ndarray")
    meet = meet[own[meet[:, 0]] != own[meet[:, 1]]]
    i, j = np.r_[on, meet[:, 0], np.full(n, n)], np.r_[on + 1, meet[:, 1], np.arange(n)]
    fars = []
    for e in (0, -1):
        off = np.hypot(*(p - b.c[e]).T)
        ways = np.r_[long[on], np.full(len(meet), .01), np.where(off < np.maximum(half, 4), off + .01, -1)]
        is_ = ways > 0
        fars.append(sparse.csgraph.dijkstra(sparse.csr_matrix((ways[is_], (i[is_], j[is_])), (n + 1, n + 1)), directed=False, indices=n)[:n])
    side, far = np.argmin(fars, 0), np.min(fars, 0)
    lift = np.asarray(ends, float)[side] - w.height(*p.T)
    drop = np.where(far < 24, far ** 2 / 960, .05 * (far - 12))
    houses = [f.geom for f in w.data["near"].get("building", []) if not f.props.get("is_underground") and f.geom.geom_type in ("Polygon", "MultiPolygon") and f.geom.area > 15]
    room = shapely.distance(shapely.points(p), np.asarray(houses, object)[near]) if houses and len(near := shapely.STRtree(houses).nearest(shapely.points(p))) else np.full(n, 1e3)


    def lies(up):
        t = np.clip(far / max(2 * CLIMB * up, 1), 0, 1)
        q = np.where(np.isfinite(far), lift + up - np.where(np.isfinite(far), drop, 0), -9)
        q = np.where(q > .3, q, np.where(q > -.3, (q + .3) ** 2 / 1.2, 0))  # it runs out softly at the foot
        return np.minimum(q, 1.6 * up * (1 - t * t * (3 - 2 * t)))  # where the land falls away faster than a road does, the bank ends all the same

    up = min(more, 4.0)
    while up > least and ((r := lies(up)) > .35 + np.maximum(room - half - 1.5, 0) / 1.5).any():
        up -= .1
    up = max(up, least)
    r = lies(up)
    keep = r > .02
    if not keep.any():
        return least
    g, y = w.grids[0], w.ground[0]
    x, z = g.centres()
    m = surface.rasterize([(shapely.MultiPoint(p[keep]).buffer(float(half[keep].max()) + 2 + 2 * up), 1)], g) > 0
    under = shapely.Polygon(np.vstack([b.c + b.n * b.half[:, None], (b.c - b.n * b.half[:, None])[::-1]])).buffer(0)
    q, high = np.column_stack([x[m], z[m]]), np.zeros(int(m.sum()))
    d, k = cKDTree(p[keep]).query(q, k=min(12, int(keep.sum())), distance_upper_bound=float(half[keep].max()) + 2 + 2 * up)
    d, k = d.reshape(len(q), -1), k.reshape(len(q), -1)
    ok = np.isfinite(d)
    k = np.where(ok, k, 0)
    high = np.where(ok, r[keep][k] - np.maximum(d - half[keep][k] - 1.6, 0) / 2, 0).max(1)  # a bank of one in two on either side
    below = shapely.contains_xy(under, *q.T)  # the bank goes on for some steps under the deck, down to the foot of the abutment
    if below.any():
        s = b.s[cKDTree(b.c).query(q[below])[1]]
        high[below] = np.minimum(high[below], np.maximum(high[below].max() - np.maximum(np.minimum(s, b.length - s) - min(4, .1 * b.length), 0) / 1.2, 0))
    field, road = w.data.setdefault("_up", (np.zeros_like(y), np.zeros(y.shape, bool)))
    field[m] = np.maximum(field[m], high)
    road[m] |= np.where(ok, d - half[keep][k], 9).min(1) <= 1.6
    return up


def _raised(w, B) -> None:
    """The ground, once every bridge has asked for its banks, and the ends of those that another one's bank reaches."""
    had, g = w.data.pop("_up", None), w.grids[0]
    if had is None:
        return
    field = had[0]
    for b in B:
        out = [b.c[-e] + (b.c[-e] - b.c[1 - 3 * e]) / max(np.hypot(*(b.c[-e] - b.c[1 - 3 * e])), 1e-6) * 3 for e in (0, 1)]
        want = [float(g.sample(field, *q)) if g.contains(*q, 5) and free else 0.0 for q, free in zip(out, b.ends)]
        if b.more.get("up"):  # its own bank is as high as it is already
            want = [max(0.0, float(g.sample(w.ground[0], *q)) + v - float(b.y[-e])) if v else 0.0 for e, q, v in zip((0, 1), out, want)]
        more = want
        if not b.more.get("seen") and max(more) > .05:
            u = b.s / b.length
            b.y = b.y + more[0] * (1 - u) + more[1] * u
        b.more.pop("up", None)
    w.ground[0] = (w.ground[0] + field).astype(w.ground[0].dtype)
    w.data["ramps"] = had  # between houses their sides are walls: rampart.py


def _over_the_street(b, need, thick) -> None:
    """A short footbridge cannot climb over a street from the ground: it is a passage high up from house to house, or one that stairs lead
    up to, and lies level above the traffic."""
    if b.road is not None or b.rail or b.more.get("seen") or "water" in b.more or b.length > 60:
        return
    over = [(float(np.clip((s0 + s1) / 2, 0, b.length)), high) for s0, s1, high in need if high > 4]
    if all(float(b.deck(m) - b.ground(m)) - thick > .55 * high for m, high in over):
        return
    b.y = np.full(len(b.y), max(float(b.ground(m)) + high + thick for m, high in over))
    b.more["aloft"] = True  # nobody comes up to it from the street


def _over_each_other(B) -> None:
    """Where one deck crosses another the upper clears the lower."""
    tree = shapely.STRtree([b.outline for b in B])
    for i, b in enumerate(B):
        if "iron" in b.more:  # a great arch of iron lies as it was built: what passes, passes under it
            continue
        ln = shapely.LineString(b.c)
        for j in tree.query(b.outline, predicate="intersects"):
            o = B[j]
            if o.tags.get("level", 1) >= b.tags.get("level", 1) or j == i or o.more.get("seen") and b.more.get("seen"):
                continue
            q = ln.intersection(o.outline)
            if q.is_empty or q.length < 2:
                continue
            s = ln.project(q.centroid)
            if not 5 < s < b.length - 5:
                continue
            want = float(o.deck(shapely.LineString(o.c).project(q.centroid))) + 5 + depth(b) - float(b.deck(s))
            if want > 0:
                b.y = b.y + want * np.exp(-((b.s - s) / max(want * 9, 12)) ** 2) * np.minimum(1, np.minimum(b.s, b.length - b.s) / 20 + (0 if all(b.ends) else .5))


def _onward(w, b, e) -> np.ndarray | None:
    """Points along the first metres of the path on the ground that goes on from this end, if the map has one."""
    p = shapely.Point(*b.c[-e])
    near = [(q.geom.distance(p), i, q.geom) for i, q in enumerate(w.data["near"].get("segment", [])) if q.geom.geom_type == "LineString" and q.geom.length > 2.5 and not surface.raised(q) and q.props.get("class") != "steps"]
    far, _, g = min(near, default=(1e9, 0, None), key=lambda q: q[:2])
    if far > 2.5:
        return None
    s = g.project(p)
    at = [t for t in np.arange(s - 7, s + 7.5) if 0 <= t <= g.length and abs(t - s) > 1.5]
    return np.array([g.interpolate(t).coords[0][:2] for t in at]) if at else None


def _grounded(w, B) -> None:
    """A piece of path that the map calls a bridge and that lies on the ground all the way, over no water and no road, is a path: such as was a gangway or
    a deck before the bank under it was built out. The rest of the program finds it as a path then."""
    def lies(b):  # (one that runs along the brink of a quay has the quay under it, and not the river beside it)
        up = b.y - np.max([w.height(*(b.c + b.n * (b.half * v)[:, None]).T) for v in (-2, -1.2, 0, 1.2, 2)], 0)
        if np.quantile(np.abs(up), .8) < 1.3 and np.median(np.abs(up)) < 1.15:
            return True
        # nor is it one if the laser met something there, but the ground does not fall away under its middle
        return b.length < 12 and np.max(np.abs(up)) < 2.2 and np.max(up[1:-1]) < max(up[0], up[-1]) + .3 and np.median(up) < 1.4

    streams = shapely.STRtree([f.geom for f in w.data["near"].get("water", []) if f.geom.geom_type in ("LineString", "MultiLineString")])
    lain = [b for b in B if b.road is None and not b.rail and b.length < 40 and b.tags.get("wet", 0) < .2 and b.kind != "boardwalk" and not b.more.get("rest")
            and not any(high > 3 for *_, high in _beneath(w, b, 0)) and not len(streams.query(b.outline, predicate="intersects")) and lies(b)]
    if not lain:
        return
    gone = {id(b) for b in lain}
    B[:] = [b for b in B if id(b) not in gone]
    tree = shapely.STRtree([b.outline for b in lain])
    for i, f in enumerate(w.data["near"].get("segment", [])):
        if f.geom.geom_type == "LineString" and f.props.get("class") not in surface.CARRIAGE and on_bridge(f) and len(at := tree.query(f.geom, predicate="intersects")) and sum(f.geom.intersection(lain[k].outline).length for k in at) > .5 * f.geom.length:
            w.data["near"]["segment"][i] = replace(f, props={**f.props, "road_flags": [q for q in f.props.get("road_flags") or [] if q.get("between") or "is_bridge" not in (q.get("values") or [])],
                                                             "level_rules": [q for q in f.props.get("level_rules") or [] if q.get("between")]})


def _met(w, b, e) -> bool:
    """Whether a path on the ground goes on from this end."""
    p = shapely.Point(*b.c[-e])
    for q in w.data["near"].get("segment", []):
        g = q.geom
        if g.geom_type == "LineString" and g.distance(p) < 2.5 and shapely.LineString(b.c).buffer(3).intersection(g).length < g.length - 2:
            c = np.asarray(g.coords)
            if np.hypot(*(c[:, :2] - b.c[-(1 - e)]).T).min() > 3 or g.length > 1.5 * b.length:  # it is not the piece that carries this deck itself
                return True
    return False


def landings(w, more=14.0):
    """The outlines of all decks, carried on to the streets they come from."""
    out = []
    for b in w.data.get("bridges") or []:
        t0, t1 = b.c[0] - b.c[1], b.c[-1] - b.c[-2]
        c = np.vstack([b.c[0] + t0 / max(np.hypot(*t0), 1e-6) * more, b.c, b.c[-1] + t1 / max(np.hypot(*t1), 1e-6) * more])
        n, h = np.vstack([b.n[0], b.n, b.n[-1]]), np.r_[b.half[0], b.half, b.half[-1]][:, None] - .1
        out.append(shapely.Polygon(np.vstack([c + n * h, (c - n * h)[::-1]])).buffer(0))
    return shapely.union_all(out) if out else None


def dig(w, B) -> None:
    """Take the ground down where it would come through a deck."""
    g = w.grids[0]
    for b in B:
        if not g.contains(*np.median(b.c, axis=0), 20):
            continue
        inner = shapely.Polygon(np.vstack([b.c + b.n * (b.half + .5)[:, None], (b.c - b.n * (b.half + .5)[:, None])[::-1]])).buffer(0)
        m = surface.rasterize([(inner, 1)], g, all_touched=True) > 0
        if not m.any():
            continue
        x, z = g.centres()
        x, z = x[m], z[m]
        from scipy.spatial import cKDTree
        i = cKDTree(b.c).query(np.column_stack([x, z]))[1]
        end = np.minimum(b.s[i], b.length - b.s[i])
        cap = b.y[i] - (np.minimum(.03 + .05 * end, .15) if b.more.get("flush") else np.minimum(.05 + .12 * end, .6))
        G = w.ground[0]
        G[m] = np.minimum(G[m], cap)


def deck_height(w, x, z):
    """How high the deck lies over these places, nan where there is none."""
    y = np.full(np.shape(x), np.nan)
    for b in w.data.get("bridges") or []:
        if b.more.get("aloft"):
            continue
        p = np.column_stack([np.ravel(x), np.ravel(z)])
        near = shapely.contains_xy(b.outline.buffer(.8), *p.T)
        if near.any():
            ln = shapely.LineString(b.c)
            s = shapely.line_locate_point(ln, shapely.points(p[near]))
            q = y.ravel()
            q[near] = np.fmax(q[near], b.deck(s))
            y = q.reshape(np.shape(x))
    return y


def pier_tops(b) -> list[tuple[float, float]]:
    """Where along Tower Bridge its two piers stand, and how high the flagstones on them lie: the road runs downhill from the towers, and a pier's top keeps under it."""
    at = sorted(b.more.get("piers") or [])
    return [(float(t), float(min(b.deck(t) - .35, b.deck(t - 10.65) - .3, b.deck(t + 10.65) - .3)))
            for t in (at if len(at) == 2 and at[1] - at[0] > .15 * b.length else (.385 * b.length, .655 * b.length))]


def _on_the_piers(B) -> None:
    """Whoever crosses Tower Bridge on foot goes round its towers on the flagstones of their piers. The map has these ways as small bridges of their own, and they had a
    beam and a railing two metres lower, inside the stone."""
    for t in [b for b in B if b.more.get("build") == "tower bridge"]:
        for (_, y), pier in zip(pier_tops(t), _piers(t)):
            stone = shapely.Polygon(pier)
            for b in B:
                if b.road is not None or b.rail or b.length > 60 or not stone.contains(shapely.Point(b.at(b.length / 2))):
                    continue
                on = np.flatnonzero(shapely.contains_xy(stone.buffer(-.35), *b.c.T))
                k = slice(on[0], on[-1] + 1)
                b.s, b.c, b.n, b.half, b.y, b.low = b.s[k] - b.s[k][0], b.c[k], b.n[k], b.half[k], np.full(len(b.s[k]), y - .01), b.low[k]  # (a finger's breadth under the flags, which are the floor one sees)
                b.outline = _band(b)
                b.more["build"] = "flagstones"


def _piers(b) -> list:
    """Outlines on the plan of the piers of Tower Bridge that stand in the river (greats.py builds them so)."""
    if b.more.get("build") != "tower bridge" or b.more.get("water", -1e4) < -1e3:
        return []
    out, half = [], float(np.median(b.half)) + 11
    for t, _ in pier_tops(b):
        turn = np.linspace(0, math.pi, 13)
        c, d = b.at(t, 0), (b.at(t + 1, 0) - b.at(t - 1, 0)) / 2
        n = b.at(t, 1) - c
        out.append([tuple(c + d * a + n * v) for a, v in [(10.65 * math.cos(q), half + 7.6 * math.sin(q)) for q in turn] + [(-10.65 * math.cos(q), -half - 7.6 * math.sin(q)) for q in turn]])
    return out


def bare(w, k: np.ndarray) -> np.ndarray:
    """Nothing grows under a deck that lies close over the ground: what a satellite saw green there stands on it, in tubs."""
    g, B = w.grids[0], w.data.get("bridges") or []
    if feet := [(shapely.Polygon(q).buffer(4), 1) for b in B for q in _piers(b)]:
        # a pier the map holds as land has a shore of its own round our stone, with bushes and reeds on it. There is none: the tide stands against the wall
        m = surface.rasterize(feet, g) > 0
        n = k.shape[0] // m.shape[0]
        k = np.where(np.kron(m, np.ones((n, n), bool)), surface.BED, k).astype(k.dtype)
    m = surface.rasterize([(b.outline.buffer(.5), 1) for b in B] or [(shapely.box(9e6, 9e6, 9.1e6, 9.1e6), 1)], g) > 0
    if not m.any():
        return k
    x, z = (q[m] for q in g.centres())
    m[m] = deck_height(w, x, z) - w.ground[0][m] < 2.6
    n = k.shape[0] // m.shape[0]
    soft = np.isin(k, (surface.SOIL, surface.GRASS, surface.FOREST, surface.SCRUB, surface.FIELD))
    return np.where(np.kron(m, np.ones((n, n), bool)) & soft, surface.PAVING, k).astype(k.dtype)


def street_height(w, p):
    """How high a street that is on a bridge lies at the points of its line, nan where nothing carries it. One deck may cross over
    another there, or stand on top of it, so it keeps to those that run its way, and to one as long as that one lasts: from deck to
    deck a road climbs no faster than a road can."""
    p = np.asarray(p, float)
    n, B = len(p), []
    t = np.gradient(p, axis=0)
    t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
    ds = np.r_[0, np.hypot(*np.diff(p, axis=0).T)]
    for b in w.data.get("bridges") or []:
        on = shapely.contains_xy(b.outline.buffer(.8), *p.T)
        if not on.any():
            continue
        s = shapely.line_locate_point(shapely.LineString(b.c), shapely.points(p))
        i = np.clip(np.searchsorted(b.s, s), 1, len(b.s) - 1)
        d = b.c[i] - b.c[i - 1]
        with_it = np.abs((d * t).sum(1)) / np.maximum(np.hypot(*d.T), 1e-6) > .92
        B.append((np.where(on, b.deck(s), np.nan), np.where(with_it, 0.0, 2.0)))
    if not B:
        return np.full(n, np.nan)
    Y = np.array([q[0] for q in B] + [np.full(n, np.nan)])  # and last, nothing
    some = np.isfinite(Y).any(0)
    cost = np.vstack([np.where(np.isfinite(y), c, 1e9) for y, c in zip(Y, [q[1] for q in B])] + [np.where(some, 1.5, .5)])
    if n > 1 and len(B) > 1:  # of two decks with one plan (Porto's Luís I) it lies on the one that comes out at its own ends: cars from the quay drove along the upper one, among the trams
        for k, u in ((0, 1), (-1, -2)):
            far = p[k] + (p[k] - p[u]) * 8 / max(np.hypot(*(p[k] - p[u])), 1e-6)
            off = np.abs(Y[:-1, k] - float(w.height(*far)[0]))
            cost[:-1, k] += .3 * np.clip(np.nan_to_num(off, nan=0), 0, 10) / 10
    best, back = cost[:, 0], np.zeros((n, len(Y)), int)
    for k in range(1, n):
        a, z = Y[:, k - 1][:, None], Y[:, k][None]
        jump = np.where(np.isfinite(a) & np.isfinite(z), np.maximum(0, np.abs(z - a) - .12 * ds[k] - .3), 0) + .6 * (np.arange(len(Y))[:, None] != np.arange(len(Y))[None])
        q = best[:, None] + jump
        back[k] = q.argmin(0)
        best = q.min(0) + cost[:, k]
    at = np.zeros(n, int)
    at[-1] = int(best.argmin())
    for k in range(n - 1, 0, -1):
        at[k - 1] = back[k][at[k]]
    y = Y[at, np.arange(n)]
    # over a gap between two decks it goes straight on
    ok = np.flatnonzero(np.isfinite(y))
    if len(ok) > 1:
        d = np.cumsum(ds)
        m = np.arange(ok[0], ok[-1] + 1)
        y[m] = np.interp(d[m], d[ok], y[ok])
    return y


TIDES = {"GB": 5.0, "IE": 3.6, "FR": 5.0, "BE": 4.2, "NL": 2.6, "DE": 3.0, "PT": 2.8, "KR": 4.5, "IN": 3.5, "AU": 1.6, "NZ": 2.2, "CA": 3.0, "BR": 1.6, "US": 1.7, "JP": 1.3, "CN": 2.5, "NO": 1.6, "IS": 3.0}
STILL = {"IT", "GR", "HR", "ME", "AL", "TR", "BG", "RO", "MT", "CY", "IL", "LB", "TN", "SE", "FI", "EE", "LV", "LT", "PL", "GE", "HU", "CZ", "AT", "CH"}


def buried(w) -> list:
    """Takes away the small footbridges that nobody could walk any more. A mapped one lands on a walk by the water, and the quay or the terrace told or
    laid there after it is higher: the bridge lies in the ground, or climbs through the wall as one slanted edge. (A gangway down to a float is as steep, and has water under it.)
    Those that went."""
    B = w.data.get("bridges") or []

    def lost(b) -> bool:
        if b.road is not None or b.rail or b.name or b.length > 60 or b.more or any(q[2] == "steps" for q in b.lines):
            return False
        return (np.ptp(b.y) > .3 * b.length and b.tags.get("wet", 1) < .1) or np.mean(w.height(b.c[:, 0], b.c[:, 1]) > b.y + .3) > .5

    gone = [b for b in B if lost(b)]
    if gone:
        w.data["bridges"] = [b for b in B if not any(b is q for q in gone)]
    return gone


def tide(w) -> float:
    """How far the water at the foot of a pier goes up and down, metres: spring tides near the sea, else what a river's level leaves on its walls."""
    cc = (w.place.get("cc") or "").upper()
    levels = [b.more["water"] + w.origin_elevation for b in w.data.get("bridges") or [] if "water" in b.more]
    if not levels or min(levels) > 7 or cc in STILL or cc in ("FR", "ES") and w.frame.lon > 3 and w.frame.lat < 45:
        return .4
    return TIDES.get(cc, 1.4)


def carriageway(w, geom, width: float) -> float:
    """How wide a street is where it runs over a bridge: all the room between the pavements, if it has the deck to itself."""
    m = geom.interpolate(.5, normalized=True)
    for b in w.data.get("bridges") or []:
        if b.road and not b.rail and b.outline.contains(m):
            ways = [q for q in b.lines if q[2] in surface.CARRIAGE and q[4] > .3 * b.length]
            if len(ways) == 1 and abs(ways[0][0] - sum(b.road) / 2) < 1.6:
                return 2 * min(ways[0][0] - b.road[0], b.road[1] - ways[0][0])
    return width


def pack(w) -> list[dict]:
    """The decks for the viewer, which stands cars and people on them: x, y, z of the middle, half the width, the carriageway's two edges,
    and what lies across it (lanes.strips_of): from, to, metres over the deck, use, lanes forward and back; and what is for people alone,
    over the cars."""
    out = []
    for b in w.data.get("bridges") or []:
        if b.more.get("aloft"):
            continue
        a = np.column_stack([b.c[:, 0], b.y, b.c[:, 1], b.half])
        k = _thin(a)
        out.append(dict(p=np.round(a[k], 2).ravel().tolist(), road=[round(q, 2) for q in b.road] if b.road and not b.rail else None))
        if SIGHTS.search((b.name or "").lower()):
            out[-1]["sight"] = True
        if across := lanes.strips_of(b, w):
            out[-1]["strips"] = [[round(float(q[0]), 2), round(float(q[1]), 2), round(float(q[2] or 0), 2), q[3], *q[4]] for q in across]
        if (row := lanes.famous(b, w)) and row["barred"]:
            out[-1]["barred"] = row["barred"]
        # where it is known which side is for people on foot; the map may only know a cycleway there
        if foot := [q[:2] for q in b.strips or [] if q[3] == "foot" and q[2] < 1]:
            out[-1]["foot"] = [round(q, 2) for q in foot[0]]
        if lift := b.more.get("prom"):  # Brooklyn's boards, and the way round the middle shaft of each tower (greats.py)
            from .spans import _main
            a[:, 1], a[:, 3] = a[:, 1] + lift, b.more["planes"][1] - .35
            out.append(dict(p=np.round(a[k], 2).ravel().tolist(), road=None, walk=True))
            for t in _main(b, .22, 1300)[:2]:
                s = np.linspace(t - 13, t + 13, 5)
                out.append(dict(p=np.round(np.column_stack([b.at(s, 0), b.deck(s) + lift, np.full(5, 6.2)])[:, [0, 2, 1, 3]], 2).ravel().tolist(), road=None, walk=True))
        if b.more.get("build") == "tower bridge":  # one walks round each tower on its pier
            half = float(np.median(b.half)) + 11
            for t, lid in pier_tops(b):
                s = np.linspace(t - 10.6, t + 10.6, 3)
                out.append(dict(p=np.round(np.column_stack([b.at(s, 0), np.full(3, lid), np.full(3, half)])[:, [0, 2, 1, 3]], 2).ravel().tolist(), road=None, walk=True))
    return out


def _thin(a, tol=.04):
    """The stations a straight line between the others would not give."""
    keep = np.zeros(len(a), bool)
    keep[[0, -1]] = True
    stack = [(0, len(a) - 1)]
    while stack:
        i, j = stack.pop()
        if j - i < 2:
            continue
        t = np.linspace(0, 1, j - i + 1)[:, None]
        d = np.abs(a[i:j + 1] - (a[i] * (1 - t) + a[j] * t)).max(1)
        k = int(d.argmax())
        if d[k] > tol:
            keep[i + k] = True
            stack += [(i, i + k), (i + k, j)]
    return np.flatnonzero(keep)


# ------------------------------------------------------------------------------------------------ what kind it is

def _camber(b) -> float:
    if b.kind in ("arch", "ribs"):
        return min(.018 * b.length, 1.3) if b.road else min(.035 * b.length, 1.8)
    if b.kind == "boardwalk":
        return 0.0
    return min(.008 * b.length, 1.4 if b.kind != "suspension" else 4)


def _crosses(w, b) -> bool:
    """Whether it goes over water. (Of Sydney's Harbour Bridge the map has 540 metres over the harbour and 570 over the streets that lead up to it, and there were two great arches.)"""
    for r in (1, 0):
        wet = (w.data.get("wet") or {}).get(r)
        if wet is not None and (w.grids[r].contains(*b.c.T, w.grids[r].cell) & (w.grids[r].sample(wet.astype(np.float32), *b.c.T) > .5)).mean() > .2:
            return True
    return False


def _known(name: str) -> int | None:
    """Which bridge of FAMOUS goes by this name."""
    return next((i for i, (rx, _, _) in enumerate(FAMOUS) if re.search(rx, name.lower())), None)


def _kind(b, where, had) -> tuple[str, dict]:
    t, name, L = b.tags, (b.name or "").lower(), b.length
    cc = had.pop("cc", None)
    more = dict(had)
    for rx, _, facts in FAMOUS:
        if name and facts and re.search(rx, name) and L > 25:
            if L < .8 * facts.get("main", 0) or "viaduct" in str(t.get("bridge")) and "arch" not in facts or more.pop("leads", False):  # the way up to it
                return ("arch" if facts.get("towers") == "stone" else "beam"), more | {k: v for k, v in facts.items() if k in ("stone", "paint")}
            more |= {k: v for k, v in facts.items() if k != "kind"}
            return facts["kind"], more
    from .bascule import opens
    if opens(t) and L > 6:
        return "bascule", more
    s = " ".join(str(t.get(k, "")) for k in ("bridge:structure", "structure", "bridge", "class")).lower()
    wood = "wood" in f"{t.get('surface', '')} {t.get('material', '')} {t.get('bridge:material', '')}"
    if "boardwalk" in s or wood and b.road is None and t.get("wet", 0) < .3 and L > 25:
        return "boardwalk", more
    if "covered" in s or t.get("covered") == "yes":
        # the wooden kind stands over a river or carries a lane; the roofed deck from a station over the street before it is steel
        return ("covered" if L < 90 and (b.road is not None or wood or t.get("wet", 0) >= .3) else "beam"), more
    if t.get("bridge") == "viaduct" and ("suspension" in s or "stayed" in s):
        return "trestle", more  # it leads up to one
    if re.search(r"\banchor(age)?\b", name) and L < 200:
        return "anchorage", more
    if "suspension" in s:
        return ("suspension" if L > 45 and "simple" not in s else "rope"), more
    if "cable-stayed" in s or "stayed" in s:
        return "stayed", more
    if "truss" in s:
        return "truss", more
    if "cantilever" in s:
        return ("cantilever" if L > 120 else "truss"), more
    if "trestle" in s:
        return "trestle", more
    if "tied" in s or "bow" in s:
        return "through", more | dict(spans=1)
    if "movable" in s or "swing" in s or "lift" in s:
        return "beam", more
    if t.get("material") in refuges.MASONRY and not b.rail and L < 400 and s.strip() in ("yes", "bridge", "yes bridge", "bridge yes", "", "arch", "yes viaduct", "viaduct"):
        return "arch", more  # what is built of stone stands on arches
    old = where in OLD
    if (begun := since(t)) and begun < 1780 and not wood and (not s.replace("yes", "").replace("bridge", "").replace("viaduct", "").strip() or "arch" in s):  # before the first of iron they were of stone or of wood: the Ponte Sant'Angelo had stood on ribs of steel, because feet alone cross it
        return "arch", more | dict(span=17)
    heritage = any(k.startswith(("heritage", "ref:mhs", "listed")) for k in t) or t.get("historic") or begun and begun < 1900
    if "arch" in s or "viaduct" in s and old and b.rail or "aqueduct" in s:
        steel = any(q in str(t) for q in ("steel", "iron")) or t.get("surface") == "metal" or _wide_open(b) > 70  # no arch of stone from before 1900 spans as much
        began = re.match(r"\d{4}", str(t.get("start_date", "")))
        stone = not steel and b.rail and (heritage or old and "viaduct" in s) and not (began and int(began[0]) > 1920)  # the first railways crossed their valleys on masonry: Morlaix, Chaumont, Ribblehead
        return ("ribs" if steel or L > 45 and b.road is None and not stone else "arch"), more | (dict(span=17) if heritage or stone else {})
    if s.strip().replace("yes", "").replace("bridge", "").replace("viaduct", "").strip() == "" and old and heritage:
        return "arch", more
    if old and L < 45 and t.get("wet", 0) > .25 and b.road is not None and not b.rail and b.tags.get("level", 1) <= 1 and all(q[2] not in ("motorway", "trunk", "primary") for q in b.lines):
        return "arch", more  # the village bridge
    if b.rail and L > 30 and t.get("wet", 0) > .3:
        return "truss", more
    if wood and b.road is None:
        return "timber", more
    return "beam", more


def since(t: dict) -> int | None:
    """The year it was begun, as the map writes it: 1882-05, 134, ~1450, C13."""
    s = str(t.get("start_date") or "")
    if m := re.match(r"\D{0,8}?(\d{3,4})(?!\d)", s):
        return int(m[1])
    if m := re.search(r"\bC(\d{1,2})\b", s):
        return 100 * (int(m[1]) - 1)
    return 100 if "roman" in str(t.get("historic:civilization") or "") else None


def _wide_open(b) -> float:
    """The widest gap between the piers the map has, where it has two and more."""
    at = sorted(b.more.get("piers") or [])
    return max((q - p for p, q in zip(at, at[1:])), default=0.0)


def depth(b) -> float:
    """From the deck down to the underside in the middle of a span."""
    L = b.length
    if b.kind == "arch" and "thick" in b.more:
        return b.more["thick"]
    if b.kind == "arch":
        return .75 + .02 * min(L, 40)
    if b.kind == "ribs":
        return 1.5
    if b.kind in ("boardwalk", "timber", "rope", "covered", "ribbon"):
        return .45 if b.kind != "covered" else .8
    if b.kind in ("suspension", "stayed", "through", "truss", "canopy", "towers"):
        return 1.2 if L < 200 else 2.6
    return float(np.clip(_bay(b) / 21, .55, 2.4))


def _bay(b) -> float:
    """How far apart a beam's piers stand."""
    high = float(np.median(b.y - b.low)) if b.y.any() else 6
    most = 14 if b.road is None else float(np.clip(18 + 1.1 * high, 22, 42))
    return b.length / max(1, math.ceil(b.length / most))
