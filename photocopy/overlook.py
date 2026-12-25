"""Where one sees a mountain from, for whoever gave the mountain itself.

The position that every map gives for the Matterhorn or Uluru is its top, and a world built there shows all but the mountain. So where the spot asked for lies on the
summit of something with a name that stands up over the land about it, the world is built a few kilometres off instead, at a spot from which the mountain
fills a good part of the picture, with nothing before it: one that the map calls a viewpoint, if there is one."""

from __future__ import annotations

import math
import re

import numpy as np
from . import nd as ndimage

from . import fallpeak, oldman, spine, summits
from .geo import Frame
from .raster import Grid
from .sources import dem, imagery, overture

STANDS = 130.0  # metres it has to rise over the land about it
CLOSE = 130.0  # metres from the top at which the spot is still the top's; whoever asks for the ruins below it has asked for those
WIDE = 350.0  # and as far as this, where nothing about stands higher: maps don't agree on where a broad top is
BEST = 12.0  # degrees up to the top that make a picture
EYE = 2.0
ROCKS = ("rock", "bare_rock", "stone")


def find(lat: float, lon: float) -> dict | None:
    """The spot, as dict(name, top: its x, z and metres over the sea, seen from there, at=(lat, lon), bearing, off: metres away, viewpoint), or None where the place asked for is no mountain's top."""
    import shapely
    fr = Frame(lat, lon)
    small = Grid(3500, 200)
    h = dem.terrarium(fr, small)
    high = float(h[small.contains(*small.centres(), 3300)].max()) if h.size else 0.0
    if high - float(np.median(h)) < .5 * STANDS:  # most places on Earth, and nothing more is fetched for them
        return None
    about = [f for f in overture.query("land", fr, 1500, overture.index(), ("peak", "volcano", *ROCKS)) if f.name]
    if any(summits.known(f.name) and math.hypot(f.geom.centroid.x, f.geom.centroid.y) < oldman.NEAR for f in about):  # a pillar on its side is what one came for (oldman.py)
        return None
    tops = [(math.hypot(f.geom.centroid.x, f.geom.centroid.y), f) for f in about if f.props.get("class") in ("peak", "volcano")]
    edge = _edge(small, h)
    on = [t for t in tops if t[0] < CLOSE or t[0] < WIDE and not edge and _tops(small, h, t[1].geom.centroid)]
    if not on:  # a rock a mile across has no peak on the map, only an outline
        on = [(0.0, f) for f in about if f.geom.area > 5e4 and f.geom.contains(shapely.Point(0, 0))]
        spot = (0.0, 0.0)
    else:
        spot = None
    if not on and tops:  # nor is the middle of a crater its rim's highest knob
        d, f = min(tops, key=lambda t: -float(t[1].props.get("elevation") or 0))
        H, low, here = _relief(small, h, (f.geom.centroid.x, f.geom.centroid.y))
        on = [(d, f)] if H - low > 700 and here > low + .75 * (H - low) and not edge and _tops(small, h, f.geom.centroid) else []
    if not on:
        return None
    f = min(on, key=lambda t: -float(t[1].props.get("elevation") or 0) or t[0])[1]  # of several knobs the highest
    top = spot or (float(f.geom.centroid.x), float(f.geom.centroid.y))
    H, low, _ = _relief(small, h, top)
    if H - low < STANDS:
        return None
    known = lambda q: len((q.props.get("names") or {}).get("common") or [])  # a mountain goes by its own name and not by that of its highest knob: the one that more languages have a word for
    name = max([f, *(q for _, q in tops if math.hypot(q.geom.centroid.x - top[0], q.geom.centroid.y - top[1]) < 2000 and float(q.props.get("elevation") or 0) > H - 100)], key=known).name
    name = re.split(r" [(/-]", name)[0].strip()  # one of its languages is enough
    index = overture.index()
    falls = [(float(q.geom.centroid.x), float(q.geom.centroid.y), q.name) for q in overture.query("water", fr, 3500, index, ("waterfall",)) if q.name]
    if falls and (got := fallpeak.spot(small, h, top, H, low, falls)):  # the picture of it has the fall at its foot in it
        x, z, (fx, fz, fall) = got
        la, lo = fr.latlon(x, z)
        return dict(name=name, top=(top[0] - x, top[1] - z, H), at=(round(float(la), 6), round(float(lo), 6)), bearing=round(math.degrees(math.atan2(top[0] - x, z - top[1])) % 360, 1), off=round(math.hypot(top[0] - x, top[1] - z)), viewpoint=False, fall=(fx - x, fz - z, fall))
    if spine.asked(fr, top):  # its picture is taken from up there, along its edge
        return None
    for far, foot in ((float(np.clip(6.5 * (H - low), 3000, 17000)), low), (30000.0, None)):  # a volcano's dome hides its own top until one is out on the plain
        g = Grid(far + 1500, int(np.clip((2 * far + 3000) / 24, 256, 1024)))
        h = dem.terrarium(fr, g)
        if foot is None:
            x, z = g.centres()
            r = np.hypot(x - top[0], z - top[1])
            foot = float(np.median(h[(r > 9000) & (r < 11000)]))
            if H - foot < 2000:
                return None
        signs = [q.geom.centroid.coords[0][:2] for q in overture.query("infrastructure", fr, far, index, ("viewpoint",))]
        if got := choose(g, h, imagery.worldcover(fr, g), top, foot, np.array(signs, float).reshape(-1, 2), far, 1 if lat >= 0 else -1):
            break
    else:
        return None
    x, z, viewpoint = got
    la, lo = fr.latlon(x, z)
    return dict(name=name, top=(top[0] - x, top[1] - z, H), at=(round(float(la), 6), round(float(lo), 6)), bearing=round(math.degrees(math.atan2(top[0] - x, z - top[1])) % 360, 1), off=round(math.hypot(top[0] - x, top[1] - z)), viewpoint=viewpoint)


LOT = re.compile(r"\b(car ?park|parking( lot| area)?|lot|trail ?head|trail|park ?& ?ride|parkplatz|wanderparkplatz|parcheggio|aparcamiento|estacionamiento|estacionamento|parkeringsplass|parkering|bus stop|shuttle stop|stop)\b", re.I)
WALK = 1300.0  # metres that people go from their car to the view it is named for


def lot(lat: float, lon: float) -> tuple[str, float, float] | None:
    """The lookout that a car park or the start of a trail is named for, with its position: whoever types in Zion's Canyon Overlook gets the parking lot, under a wall, and the view is half a kilometre on."""
    fr, words = Frame(lat, lon), lambda t: set(re.findall(r"\w{3,}", t.lower())) - {"the", "and", "view", "point", "viewpoint", "upper", "lower"}
    index = overture.index()
    lots = [f for f in overture.query("infrastructure", fr, 60, index) if f.name and LOT.search(f.name) and f.props.get("class") != "viewpoint" and math.hypot(f.geom.centroid.x, f.geom.centroid.y) < 60]
    if not lots:  # most places on Earth, and nothing more is fetched for them
        return None
    near = lambda f: math.hypot(f.geom.centroid.x, f.geom.centroid.y)
    its = set().union(*(words(LOT.sub(" ", f.name)) for f in lots))
    signs = [f for f in overture.query("infrastructure", fr, WALK, index, ("viewpoint",)) if f.name and words(f.name) and words(f.name) <= its and near(f) < WALK]
    if not signs:
        return None
    f = min(signs, key=near)
    la, lo = fr.latlon(f.geom.centroid.x, f.geom.centroid.y)
    return f.name, round(float(la), 6), round(float(lo), 6)


LONG = 350.0  # metres: a shorter bridge is seen from its own quays (views.py)


def bridge(lat: float, lon: float) -> dict | None:
    """The same for whoever gives the middle of a great bridge: from the deck one sees a road. None where the place asked for is on no such bridge."""
    import shapely
    fr, here, index = Frame(lat, lon), shapely.Point(0, 0), overture.index()
    some = [f for f in overture.query("infrastructure", fr, 100, index, ("bridge", "viaduct", "aqueduct")) if f.name and f.geom.distance(here) < 75]
    lines = []
    for f in some:
        c = shapely.get_coordinates(f.geom if f.geom.geom_type == "LineString" else shapely.minimum_rotated_rectangle(f.geom))
        if f.geom.geom_type != "LineString":
            c = np.array([(c[0] + c[1]) / 2, (c[2] + c[3]) / 2]) if np.hypot(*(c[1] - c[0])) < np.hypot(*(c[2] - c[1])) else np.array([(c[1] + c[2]) / 2, (c[3] + c[0]) / 2])
        lines.append((shapely.LineString(c), f.name))
    lines = [q for q in lines if q[0].length > LONG]
    if not lines:
        return None
    line = max(lines, key=lambda q: q[0].length)[0]
    known = [f.name for f in some if f.geom.geom_type == "Polygon"] + [n for _, n in lines] + [f.name for f in overture.query("place", fr, 400, index) if f.name and f.props.get("basic_category") == "bridge" and (f.props.get("confidence") or 0) > .8]
    # by the name of the bridge, and not by that of the railway on it or of its eastern pavement
    called = lambda n: (not re.search(r"(?i)bridge|pont\b|brücke|puente|ponte|köprü|\bmost\b|\bbro\b|橋|桥|viadu", n) or bool(re.search(r"(?i)walk|cycle|path|promenade", n)), len(n))
    name = re.split(r" [(/-]", min(known, key=called))[0].strip()
    far = min(.5 * line.length + BESIDE[1], 2600.0)
    g = Grid(far + 300, int(np.clip((2 * far + 600) / 16, 256, 512)))
    signs = [q.geom.centroid.coords[0][:2] for q in overture.query("infrastructure", fr, far, index, ("viewpoint",))]
    if (got := beside(g, dem.terrarium(fr, g), imagery.worldcover(fr, g), line, np.array(signs, float).reshape(-1, 2), 1 if lat >= 0 else -1)) is None:
        return None
    x, z, viewpoint, y = got
    la, lo = fr.latlon(x, z)
    return dict(name=name, top=(-x, -z, y), at=(round(float(la), 6), round(float(lo), 6)), bearing=round(math.degrees(math.atan2(-x, z)) % 360, 1), off=round(math.hypot(x, z)), viewpoint=viewpoint, bridge=True)


OUT = 700.0  # metres of nothing but water about whoever has given the middle of a bay


def bay(lat: float, lon: float) -> dict | None:
    """The same for whoever gives the middle of a bay of islands, which is where every map puts its name: a boat nearer to them. None where any land is near, or none steep within a few kilometres."""
    fr = Frame(lat, lon)
    g = Grid(4500, 384)
    cover = imagery.worldcover(fr, g)
    if cover is None:
        return None
    x, z = g.centres()
    r = np.hypot(x, z)
    if (np.isin(cover, (0, 80)))[r < OUT].mean() < .995:
        return None
    if (got := among(g, dem.terrarium(fr, g), np.isin(cover, (0, 80)))) is None:
        return None
    x, z, yaw = got
    la, lo = fr.latlon(x, z)
    return dict(name="the islands", at=(round(float(la), 6), round(float(lo), 6)), bearing=round(yaw, 1), off=round(math.hypot(x, z)), viewpoint=False, bay=True)


WALLED = re.compile(r"\b(alhambra|krem\w+|кремль|citad\w+|cittadella|cit[ée]|castle|palace|ch[âa]teau|zamek|hrad|alc[áa]zar|castillo|castelo|castello|fort\w*|\w*mauer|muralh?as?|walls|remparts|mura)\b", re.I)
BEFORE = 140.0, 640.0  # metres from the walls of a stronghold: further off the program knows only half of it


CITY = 2.2e5  # square metres: more than a citadel holds
MINSTER = 2500.0  # square metres: whoever gives a spot beside one of the great cathedrals means the cathedral, though the town's walls stand round both (York)


def stronghold(lat: float, lon: float) -> dict | None:
    """The same for whoever gives the middle of a walled hill with a town's worth of courts in it (the Alhambra, Carcassonne, the Kremlin): from inside one sees a garden or a wall, and people know it from across the valley."""
    import shapely
    from .castles import KINDS, TOWER
    fr, here, index = Frame(lat, lon), shapely.Point(0, 0), overture.index()
    if not any(f.props.get("basic_category") in KINDS for f in overture.query("place", fr, 160, index)):  # most places on Earth, and nothing more is fetched for them
        return None
    own = [f for f in overture.query("building", fr, 450, index) if f.name and TOWER.search(f.name) or f.props.get("class") in ("castle", "fort", "city_gate")]
    whole = shapely.convex_hull(shapely.MultiPoint([f.geom.centroid for f in own]))
    if len(own) < 6 or whole.geom_type != "Polygon" or whole.distance(here) > 40:
        return None
    if any(f.geom.area > MINSTER and "religious" in (f.props.get("subtype"), f.props.get("class")) for f in overture.query("building", fr, 150, index)):
        return None
    c = shapely.get_coordinates(shapely.minimum_rotated_rectangle(whole))
    if max(np.hypot(*(c[1] - c[0])), np.hypot(*(c[2] - c[1]))) < 250:  # one sees a small one from its own foot (views.py)
        return None
    g = Grid(1500, 256)
    signs = [q.geom.centroid.coords[0][:2] for q in overture.query("infrastructure", fr, 1200, index, ("viewpoint",))]
    towers = np.array([f.geom.centroid.coords[0] for f in own])
    h = dem.terrarium(fr, g)
    if whole.area > CITY and _rise(g, h, whole) < 12 and sum(whole.contains(f.geom.centroid) for f in overture.query("building", fr, 450, index)) > 350:  # the towers of a whole town's wall on level ground: whoever gives its market means the market (Nuremberg)
        return None
    if (got := across(g, h, imagery.worldcover(fr, g), whole, towers, np.array(signs, float).reshape(-1, 2), 1 if lat >= 0 else -1)) is None:
        return None
    x, z, viewpoint, (tx, tz, y), wide = got
    # (what it is called stands within its walls: a stray "Versailles Palace" lies in Lucerne, two hundred metres from its towers)
    some = [re.split(r" [(/-]|, ", f.name)[0].strip() for f in (*own, *(p for p in overture.query("place", fr, 450, index) if whole.distance(p.geom) < 100)) if f.name and (f.props.get("class") == "castle" or f.props.get("basic_category") in KINDS and (f.props.get("confidence") or 0) > .6)]
    some = [n for n in some if WALLED.search(n) and len(n) < 40]
    name = min(some, key=lambda n: (not n.isascii(), len(n)), default="the stronghold")
    la, lo = fr.latlon(x, z)
    return dict(name=name, top=(tx - x, tz - z, y), at=(round(float(la), 6), round(float(lo), 6)), bearing=round(math.degrees(math.atan2(tx - x, z - tz)) % 360, 1), off=round(math.hypot(x, z)), viewpoint=viewpoint, walls=True, wide=round(wide, 1))


def _rise(g: Grid, h: np.ndarray, whole) -> float:
    """How many metres the ground within the walls lies over that for three hundred metres round them."""
    import shapely
    X, Z = g.centres()
    inside = shapely.contains_xy(whole, X, Z)
    ring = shapely.contains_xy(whole.buffer(300), X, Z) & ~inside
    return float(np.median(h[inside]) - np.median(h[ring])) if inside.any() and ring.any() else 0.0


def across(g: Grid, h: np.ndarray, cover: np.ndarray | None, whole, towers: np.ndarray, signs: np.ndarray, north: int = 1) -> tuple | None:
    """x, z of the spot from which the most of its towers stand clear side by side, whether it is one of `signs`, and x, z and metres over the sea of what to look at."""
    import shapely
    at = lambda a, x, z: g.sample(a, np.asarray(x, float), np.asarray(z, float))
    s = np.arange(-g.half + 200, g.half - 200, 35.0)
    q = np.stack(np.meshgrid(s, s), -1).reshape(-1, 2)
    q = np.concatenate([signs, q]) if len(signs) else q
    named = np.arange(len(q)) < len(signs)
    off = shapely.distance(whole, shapely.points(q))
    ok = (off > BEFORE[0]) & (off < BEFORE[1]) & (np.abs(q) < g.half - 100).all(1)
    if cover is not None:
        ok &= at((cover == 80).astype(np.float32), *q.T) < .1
    q, named, off = q[ok], named[ok], off[ok]
    if not len(q):
        return None
    y, top = at(h, *q.T) + EYE, at(h, *towers.T) + 18
    over = np.zeros_like(h)  # what stands on the ground outside the walls
    if cover is not None:
        over = np.where(cover == 50, 8, np.where(cover == 10, 11, 0)) * ~shapely.contains_xy(whole.buffer(15), *g.centres())
    d = np.hypot(q[:, :1] - towers[:, 0], q[:, 1:] - towers[:, 1])
    up = (top - y[:, None]) / d
    clear = np.ones(d.shape, bool)
    for k in np.linspace(.03, .93, 40):
        x, z = q[:, :1] + k * (towers[:, 0] - q[:, :1]), q[:, 1:] + k * (towers[:, 1] - q[:, 1:])
        stands = at(h + over * 1.0, x.ravel(), z.ravel()).reshape(d.shape) if k * d.min() > 40 else at(h, x.ravel(), z.ravel()).reshape(d.shape)
        clear &= (stands - y[:, None]) / (k * d) < up
    m = np.array(whole.centroid.coords[0])
    to = np.degrees(np.arctan2(m[0] - q[:, 0], q[:, 1] - m[1]))
    az = (np.degrees(np.arctan2(towers[:, 0] - q[:, :1], q[:, 1:] - towers[:, 1])) - to[:, None] + 180) % 360 - 180
    wide = np.quantile(az, .95, 1) - np.quantile(az, .05, 1)
    v = 2.0 * clear.mean(1) + .9 * np.exp(-(np.maximum(np.maximum(44 - wide, wide - 72), 0) / 20) ** 2) + .7 * named + .3 * np.clip(np.degrees(np.median(up, 1)) / 4, -1, 1)
    v += .15 * north * (q[:, 1] - m[1]) / np.hypot(*(q - m).T)  # with the sun behind one
    i = int(v.argmax())
    if clear[i].mean() < .4:
        return None
    seen = towers[clear[i]].mean(0)
    return float(q[i, 0]), float(q[i, 1]), bool(named[i]), (float(seen[0]), float(seen[1]), float(np.median(top[clear[i]]))), float(np.ptp(az[i][clear[i]]))


def among(g: Grid, h: np.ndarray, wet: np.ndarray) -> tuple[float, float, float] | None:
    """x, z of a spot on the water from which the steepest islands stand about one, and the bearing to look along."""
    off = ndimage.distance_transform_edt(wet) * g.cell
    s = np.arange(-g.half + 1200, g.half - 1199, 150.0)
    q = np.stack(np.meshgrid(s, s), -1).reshape(-1, 2)
    q = q[(g.sample(off.astype(np.float32), *q.T) > 260)]
    if not len(q):
        return None
    land = np.where(wet, 0, np.maximum(h, 0)).astype(np.float32)
    az, d = np.radians(np.arange(0, 360, 4.0)), np.geomspace(200, 3200, 40)
    X, Z = q[:, :1, None] + np.sin(az)[:, None] * d, q[:, 1:, None] - np.cos(az)[:, None] * d
    up = np.degrees(np.arctan(g.sample(land, X.ravel(), Z.ravel()).reshape(X.shape) * g.contains(X.ravel(), Z.ravel(), 50).reshape(X.shape) / d)).max(-1)
    k = 8  # rays to either side: what one look takes in
    look = np.mean([np.roll(np.minimum(up, 16), i, 1) for i in range(-k, k + 1)], 0)
    gap = np.mean([np.roll(up < 1.5, i, 1) for i in range(-k, k + 1)], 0)  # with the sea between them, or it is a shore
    v = look + 3 * np.minimum(gap, .4) - .5 * np.hypot(*q.T)[:, None] / 1000
    i, j = np.unravel_index(int(v.argmax()), v.shape)
    return (float(q[i, 0]), float(q[i, 1]), float(np.degrees(az[j]))) if look[i, j] > 1.2 else None


BESIDE = 110.0, 430.0  # metres from its nearest part: nearer it is a wall, further off the program knows only half of it


def beside(g: Grid, h: np.ndarray, cover: np.ndarray | None, line, signs: np.ndarray, north: int = 1) -> tuple[float, float, bool, float] | None:
    """x, z of the best spot on land beside a long bridge, whether it is one of `signs`, and how high over the sea the bridge's towers may stand."""
    import shapely
    at = lambda a, x, z: g.sample(a, np.asarray(x, float), np.asarray(z, float))
    s = np.arange(-g.half + 200, g.half - 200, 40.0)
    q = np.stack(np.meshgrid(s, s), -1).reshape(-1, 2)
    q = np.concatenate([signs, q]) if len(signs) else q
    named = np.arange(len(q)) < len(signs)
    off = shapely.distance(line, shapely.points(q))
    ok = (off > BESIDE[0]) & (off < BESIDE[1]) & (np.abs(q) < g.half - 100).all(1)
    if cover is not None:
        ok &= at((cover == 80).astype(np.float32), *q.T) < .1
    q, named = q[ok], named[ok]
    if not len(q):
        return None
    deck = np.array([line.interpolate(k, normalized=True).coords[0] for k in np.linspace(.04, .96, 24)])
    low = float(np.percentile(h[cover != 80], 3) if cover is not None and (cover != 80).any() else np.percentile(h, 5))
    h = np.maximum(h, low)  # (the sea's floor hides nothing)
    y = at(h, *q.T)
    high = max(low + 60, float(at(h, *np.array(line.coords)[[0, -1]].T).max()) + 15)  # a viaduct runs from hill to hill
    way = np.degrees(np.arctan2(deck[:, 0] - q[:, :1], q[:, 1:] - deck[:, 1]))
    turn = (np.diff(way, axis=1) + 180) % 360 - 180
    wide = np.abs(turn.sum(1))
    k = np.linspace(.05, .93, 40)
    shows = np.zeros(len(q))
    wood = (cover == 10).astype(np.float32) if cover is not None else np.zeros_like(h)
    for x, z in deck:
        X, Z, d = q[:, :1] + k * (x - q[:, :1]), q[:, 1:] + k * (z - q[:, 1:]), np.hypot(x - q[:, 0], z - q[:, 1])
        between = (at(h, X, Z) + 12 * at(wood, X, Z) * (k * d[:, None] > 60) - y[:, None] - EYE) / (k * d[:, None])
        shows += (between.max(1) < (high - y - EYE) / d) / len(deck)
    slope = at(np.hypot(*np.gradient(ndimage.gaussian_filter(h, 1), g.cell)), *q.T)
    v = 1.6 * shows + np.exp(-((wide - 60) / 26) ** 2) + .7 * named + .5 * np.clip((y - low) / 60, 0, 1) - .5 * np.clip((slope - .25) / .3, 0, 1) * ~named
    v += .08 * north * q[:, 1] / np.maximum(np.hypot(*q.T), 1)  # with the sun behind one
    if cover is not None:
        v += .5 * np.mean([at((cover == 80).astype(np.float32), *(q * (1 - t)).T) for t in (.2, .35, .5, .65)], 0) - .25 * (at((cover == 50).astype(np.float32), *q.T) > .3) * ~named
    i = int(v.argmax())
    return (float(q[i, 0]), float(q[i, 1]), bool(named[i]), high) if shows[i] > .5 else None


def _tops(g: Grid, h: np.ndarray, p) -> bool:
    """Whether this knob is the highest for 800 metres about."""
    x, z = g.centres()
    r = np.hypot(x - p.x, z - p.y)
    return float(h[r < 250].max(initial=-1e9)) >= float(h[r < 800].max(initial=-1e9)) - 5


def _edge(g: Grid, h: np.ndarray) -> bool:
    """Whether the spot asked for is the edge of a great wall, with the land climbing on behind it: Preikestolen, and not the mountain it belongs to. (Where it is low all round
    a kilometre off, what climbs is no more than the top itself, which a map has a little to one side: Kirkjufell.)"""
    a, r = np.radians(np.arange(0, 360, 10))[:, None], np.arange(50, 1500, 50.0)
    line = g.sample(h, (r * np.sin(a)).ravel(), (r * np.cos(a)).ravel()).reshape(len(a), -1)
    here = float(g.sample(h, np.zeros(1), np.zeros(1))[0])
    return bool((here - line[:, r <= 300].min(1) > 200).any() and .25 < (line.max(1) > here + 10).mean() < .75 and line[:, r > 900].max() - line.min() > .4 * (here - line.min()))


def _relief(g: Grid, h: np.ndarray, top: tuple[float, float]) -> tuple[float, float, float]:
    """Metres over the sea of the top, of the land it stands on, and of the spot asked for."""
    a = np.radians(np.arange(0, 360, 10))
    t = np.linspace(-250, 250, 21)
    x, z = (v.ravel() + c for v, c in zip(np.meshgrid(t, t), top))
    ring = [float(np.median(g.sample(h, top[0] + r * np.sin(a), top[1] + r * np.cos(a)))) for r in (900, 1800, 2800)]
    return float(g.sample(h, x, z).max()), min(ring), float(g.sample(h, np.zeros(1), np.zeros(1))[0])


def choose(g: Grid, h: np.ndarray, cover: np.ndarray | None, top: tuple[float, float], foot: float, signs: np.ndarray, far: float, north: int = 1) -> tuple[float, float, bool] | None:
    """x, z of the best spot and whether it is one of `signs`. `h`: metres over the sea, `foot`: of the land about the mountain, `north`: 1 or -1, the half of the Earth."""
    at = lambda a, x, z: g.sample(a, np.asarray(x, float), np.asarray(z, float))
    t = np.linspace(-250, 250, 21)
    px, pz = (v.ravel() + c for v, c in zip(np.meshgrid(t, t), top))
    high = at(h, px, pz)
    H, (tx, tz) = float(high.max()), top
    # spots: a loose grid all round, and the viewpoints
    s = np.linspace(-far, far, 61)
    q = np.stack(np.meshgrid(s, s), -1).reshape(-1, 2) + (tx, tz)
    q = np.concatenate([signs, q]) if len(signs) else q
    named = np.arange(len(q)) < len(signs)
    d = np.hypot(q[:, 0] - tx, q[:, 1] - tz)
    ok = (d > max(700.0, 2 * (H - foot))) & (d < far) & (np.abs(q) < g.half - 400).all(1)
    q, named, d = q[ok], named[ok], d[ok]
    y = at(h, *q.T)
    slope = np.hypot(*np.gradient(ndimage.gaussian_filter(h, 1), g.cell))
    up = np.degrees(np.arctan2(H - y, d))
    v = np.exp(-((up - BEST) / 5) ** 2) - .5 * np.clip((at(slope, *q.T) - .2) / .3, 0, 1) * ~named + .7 * named
    v += .08 * north * (q[:, 1] - tz) / d  # with the sun behind one
    if cover is not None:
        wood = (cover == 10).astype(np.float32)
        ahead = np.mean([at(wood, q[:, 0] + k * (tx - q[:, 0]) / d, q[:, 1] + k * (tz - q[:, 1]) / d) for k in (0, 40, 90, 160)], 0)
        v -= .9 * ahead * np.where(named, .5, 1)
        v -= 9 * (at((cover == 80).astype(np.float32), *q.T) > .3) + .35 * (at((cover == 50).astype(np.float32), *q.T) > .3) * ~named
        # water before one, for the mountain to stand in it upside down
        v += .5 * np.clip(np.mean([at((cover == 80).astype(np.float32), q[:, 0] + k * (tx - q[:, 0]) / d, q[:, 1] + k * (tz - q[:, 1]) / d) for k in (60, 120, 220, 350, 500)], 0) * 1.6, 0, 1)
    if len(signs) > 2:  # where many have put up a sign to look, there is something to see
        crowd = (np.hypot(q[:, :1] - signs[:, 0], q[:, 1:] - signs[:, 1]) < 900).sum(1)
        v += .22 * np.log1p(crowd)
    order = np.argsort(-v)[:900]
    q, named, d, y, v = q[order], named[order], d[order], y[order], v[order]
    # how much of it shows over what lies between
    k = np.linspace(.02, .97, 90)
    line = at(h, q[:, :1] + k * (tx - q[:, :1]), q[:, 1:] + k * (tz - q[:, 1:]))
    if cover is not None:
        line = line + 14 * at(wood, q[:, :1] + k * (tx - q[:, :1]), q[:, 1:] + k * (tz - q[:, 1:])) * (k * d[:, None] > 160)
    angle = (line - y[:, None] - EYE) / (k * d[:, None])
    crest = (H - y - EYE) / d
    before = np.where(k * d[:, None] < .6 * d[:, None], angle, -9).max(1)  # the highest thing that is not its own flank
    base = np.minimum((foot - y) / d, crest)
    shows = np.clip((crest - np.maximum(before, base)) / np.maximum(crest - base, 1e-6), 0, 1) * (angle.max(1) < crest + .004)
    v = v + 1.4 * shows - 9 * (shows < .4)
    i = int(v.argmax())
    return (float(q[i, 0]), float(q[i, 1]), bool(named[i])) if v[i] > -1 else None
