"""Write a world as the folder of small files the viewer reads. No server code, no keys: any static host will do."""

from __future__ import annotations

import json
import math
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import asdict
from datetime import datetime, timezone
from pathlib import Path

import cv2
import numpy as np
import shapely
from PIL import Image

from . import __version__, armour, bigwall, boats, bridges, buildings, calm, cliffs, close, column, docks, dress, eastern, elevated, facing, farhouses, flags, floodlight, floor, folk, geo, geysers, lanes, library, life, marvels, oldtowns, outskirts, paving, plants, relief, scar, screens, squeeze, steepwood, stones, suburb, surface, things, thrown, touches, trams, trees, treetops, tufts, unfold, upright, water, weathered
from .build import BUNDLE, World
from .photo import zone
from .raster import Grid


HANDS = 4  # how many work side by side: numpy, OpenCV and the packers let go of Python while they do


class Writer:
    def __init__(self, out: Path):
        self.out = Path(out)
        self.out.mkdir(parents=True, exist_ok=True)
        self.bytes = 0
        self.ahead: dict[str, Future] = {}  # what is being worked out before it is asked for
        self.hands: ThreadPoolExecutor | None = None  # those who do that, and put files away, between __enter__ and __exit__
        self.late: list[Future] = []

    def __enter__(self) -> "Writer":
        self.hands = ThreadPoolExecutor(HANDS)
        return self

    def __exit__(self, wrong, *_) -> None:
        self.hands.shutdown(cancel_futures=wrong is not None)
        self.hands = None
        if wrong is None:
            self.bytes += sum(f.result() for f in self.late)
        self.late, self.ahead = [], {}

    def start(self, name: str, make, *a) -> None:
        if self.hands:
            self.ahead[name] = self.hands.submit(make, *a)

    def get(self, name: str, make, *a):
        """What `start` was told to make, or made now. Two may ask for it; `drop` it after the last."""
        if name not in self.ahead:
            self.ahead[name] = Future()
            self.ahead[name].set_result(make(*a))
        return self.ahead[name].result()

    def drop(self, name: str) -> None:
        self.ahead.pop(name, None)

    def put(self, save, *a) -> None:
        """Pack something and write it down, which takes longer than most of what is packed took to work out. `save` says how many bytes it came to."""
        if self.hands:
            self.late.append(self.hands.submit(save, *a))
        else:
            self.bytes += save(*a)

    def bin(self, name: str, a: np.ndarray, land: int = 0) -> str:
        f = self.out / f"{name}.gzb"
        self.put(lambda a: f.write_bytes(squeeze.pack(a, land)), np.array(a) if self.hands else a)
        return f.name

    def u16(self, name: str, a: np.ndarray, step: float = 0) -> dict:
        """Heights as 16-bit steps, of `step` metres or as fine as sixteen bits go, each row stored as differences, which squeeze.py then packs."""
        lo, hi = float(a.min()), float(a.max())
        hi = max(hi, lo + 65535 * step)
        q = np.round((a - lo) / max(hi - lo, 1e-6) * 65535).astype(np.uint16)
        d = q.copy()
        d[:, 1:] = q[:, 1:] - q[:, :-1]
        b = np.concatenate([(d >> 8).astype(np.uint8).ravel(), (d & 255).astype(np.uint8).ravel()])
        return dict(file=self.bin(name, b, a.shape[1]), min=lo, max=hi, n=a.shape[0])

    def image(self, name: str, a: np.ndarray, quality=88) -> str:
        f = self.out / f"{name}.webp"

        def save(im: Image.Image) -> int:
            im.save(f, quality=quality, method=4)
            return f.stat().st_size
        self.put(save, Image.fromarray(a))
        return f.name


WALLS = .9  # of the light of the sky that a wall of rock takes from the ground at its foot, how much it throws back there


def _walled(w: World, r: int) -> np.ndarray | None:
    """How much light the walls of a gorge throw on its floor, as a share of the open sky's: the sun reaches them higher up. None where no ground lies so deep."""
    g = w.grids[r]
    deep = 1 - surface.sky_view(w.ground[r], g.cell, 80 if r == 0 else 40 * g.cell) if r < 2 else np.zeros(1)
    return WALLS * np.maximum(deep - .25, 0) if deep.max() > .45 else None


def _dyed(w: World, r: int) -> np.ndarray:
    c = dress.dress(w.data["colours"][r], w.data["classes"][r], dress.tints(w.data.get("seen", {}), w.data.get("witness")))
    if r == 1:
        c = column.paint(w, w.grids[1], w.ground[1], c, w.data["classes"][1])
    if r == 1 and w.data.get("aerial_round") is not None:
        c = surface.sharper(c, w.data["aerial_round"], w.grids[r].cell, w.ground[r])
    if r < 2:
        c = surface.earthly(c, w.data["classes"][r])
    if r < 2 and (seen := w.data.get("rock_seen")) is not None and (walls := _walled(w, r)) is not None:  # what falls there has the colour of the rock
        dye = np.asarray(seen, np.float32) / max(float(np.dot(seen, (.2126, .7152, .0722))), 1e-3)
        floor_ = np.hypot(*np.gradient(w.ground[r], w.grids[r].cell)) < .6  # not the walls themselves, which have that colour already
        walls, n = cv2.GaussianBlur((walls * floor_).astype(np.float32), (0, 0), 1), c.shape[0] // walls.shape[0]
        c = c * (1 + np.kron(walls, np.ones((n, n), np.float32))[..., None] * (np.clip(dye, .4, 1.8) - 1) * .7).astype(np.float32)
    if r < 3:
        c = weathered.paint(w, r, c, w.data["classes"][r], 1.0 if w.data.get({0: "aerial", 1: "aerial_round"}.get(r)) is not None else weathered.DAY)
    return c


def _colour(w: World, W: Writer, r: int) -> str:
    c = W.get(f"colour{r}", _dyed, w, r)
    if r == 0 and len(w.grids) > 1:
        sheet = W.get("near", relief.sheet, w)
        over = [(sheet, w.data["sheet"]["grid"])] if sheet is not None else []
        c = relief.hued(c, w.data["classes"][0], w.grids[0], [*over, (W.get("colour1", _dyed, w, 1), w.grids[1])])
    W.drop(f"colour{r}")
    return W.image(f"colour{r}", srgb8(c), 90 if r != 1 else 84)


def _begun(w: World, W: Writer) -> None:
    """The ground's colours take longest, and none waits for another: all are begun at once."""
    weathered.sheets(w)  # (which they share)
    for r in (1, 0, *range(2, len(w.grids))):
        W.start(f"colour{r}", _dyed, w, r)
    W.start("near", relief.sheet, w)
    W.start("far", relief.distance, w)


def growing(w: World, W: Writer, doc: dict) -> None:
    """Trees and low plants, without those a photo has shown are not there (unfold.py)."""
    T, tint = w.data["trees"], dress.tints(w.data.get("seen", {}), w.data.get("witness"))
    grown = len(T)
    if any(m.get("kinds") for m in w.data.get("gone", {}).values()):
        T = T.copy()
        for m in w.data["gone"].values():
            if q := m.get("kinds"):  # of the kind and in the light a photo has them (needles.py)
                T[q["at"][:, None], [4, 5, 6, 7, 8, 11]] = q["look"]
    if grown:
        T = treetops.lay(w, T)
    if grown and (more := [m["stood"] for m in w.data.get("gone", {}).values() if m.get("stood") is not None and m["stood"].shape[1] == T.shape[1]]):
        T = np.concatenate([T, *more])  # what an old photo saw standing
    if grown and (more := upright.hung(w)) is not None:
        T = np.concatenate([T, more])
    if grown and (more := bigwall.hang(w)) is not None:
        T = np.concatenate([T, more])
    if len(T):
        rng = np.random.default_rng(3)
        rec = np.zeros(len(T), dtype=[("p", "<f4", 3), ("a", "u1", 4), ("c", "u1", 4)])
        # no finer than a quarter of a pixel from where one starts, and never coarser than one would see on coming near
        far = np.hypot(T[:, 0], T[:, 2])
        rec["p"] = squeeze.rounded(T[:, :3], np.clip(far[:, None] / np.array([4096, 65536, 4096]), 1 / 256, 1 / 4))
        size = np.ones(len(T))  # an old photo may have seen them smaller
        for m in w.data.get("gone", {}).values():
            if "share" in m:
                size[:grown] = np.minimum(size[:grown], m["share"])
        rec["a"] = np.column_stack([np.clip(T[:, 3] * size * 3, 1, 255), np.clip(T[:, 4] * unfold.slim(size, T[:, 3], T[:, 4]) * 20, 1, 255), T[:, 5], rng.integers(0, 256, len(T))]).astype(np.uint8)
        rec["c"][:, :3] = srgb8(T[:, 6:9] * tint.get("trees", 1))
        if T.shape[1] > 9:  # how far a far one stands from the next, metres, and 128 if snow lies under it
            rec["c"][:, 3] = np.where(T[:, 9] == trees.HELD, 127, np.clip(np.rint(T[:, 9]), 0, 126)) + 128 * (T[:, 10] > 0)
        held = w.data.get("library", [])
        if held and T.shape[1] > 11:  # finished trees out of the library; the viewer counts them from 64
            rec["a"][:, 2] = np.where(T[:, 11] >= 0, 64 + T[:, 11], T[:, 5])
        for m in w.data.get("gone", {}).values():
            rec["a"][:grown][m["trees"], 0] = 0
        # nearest first, so a device with less to spend can stop early
        o = np.argsort(T[:, 0] ** 2 + T[:, 2] ** 2)
        o = o[rec["a"][o, 0] > 0]
        doc["trees"] = dict(file=W.bin("trees", rec[o]), count=len(o))
        if far := next((m["turned"] for m in w.data.get("gone", {}).values() if m.get("turned")), None):  # how far along autumn is, and at what height, as a photo has it
            doc["trees"]["turned"] = [round(far[0], 2), round(far[1])]
        if held:
            doc["trees"]["library"], size = library.lend(held, W.out)
            W.bytes += size
    doc["overlooked"] = [m["over"] for m in w.data.get("gone", {}).values() if m.get("over")]
    doc["plants"] = plants.pack(w, W)
    doc["plants"]["clings"] = round(steepwood.much(w), 2)
    W.bytes += tufts.lend(doc["plants"], floor.shares(w.data["classes"][0]), W.out)
    doc["flora"] = doc["plants"].pop("flora", None)  # the names, for people; the viewer grows from the rest


def repaint(w: World, W: Writer) -> None:
    """The ground again, once a photo has had its say."""
    with W:
        _begun(w, W)
        for r in range(len(w.grids)):
            _colour(w, W, r)
        relief.paint(w, W, "near")
        relief.paint(w, W, "far")
        cliffs.paint(w, W)


def srgb8(lin: np.ndarray) -> np.ndarray:
    s = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(np.maximum(lin, 1e-9), 1 / 2.4) - 0.055)
    return (np.clip(s, 0, 1) * 255 + 0.5).astype(np.uint8)


def _marks(w: World, n: int = 4096) -> np.ndarray:
    """Painted lines on the near ring as seen from afar: red channel white paint, green channel yellow."""
    g = Grid(w.grids[0].half, n, w.grids[0].cx, w.grids[0].cz)
    white, yellow = np.zeros((n, n), np.uint8), np.zeros((n, n), np.uint8)
    F = 16  # sub-pixel bits for cv2
    for x0, z0, x1, z1, a, b, colour, *_ in w.data.get("paint", ()):
        if colour > paving.YELLOW:
            continue
        width = (a + b) / 2
        r, c = g.rc(np.array([x0, x1]), np.array([z0, z1]))
        # a line finer than a pixel is drawn fainter instead
        cv2.polylines(yellow if colour == paving.YELLOW else white, [np.round(np.column_stack([c, r]) * F).astype(np.int32)], False, int(255 * min(1, width / g.cell)), max(1, round(width / g.cell)), cv2.LINE_AA, 4)
    return np.stack([white, yellow, np.zeros_like(white)], -1)


def _near(a, fine: tuple = ()) -> np.ndarray:
    """Metres to the millimetre. `fine`: the columns that are multiplied up later, as a direction is or the height of a storey, and are kept sixteen times finer."""
    a = np.asarray(a)
    if not a.size:
        return a.astype(np.float32)
    step = np.full(a.shape[-1], 1 / 1024)
    step[list(fine)] = 1 / 16384
    return squeeze.rounded(a, step)


def _paving(w: World, W: Writer) -> dict | None:
    """Kerbs and pavements, and the paint: see paving.py for what the numbers are."""
    k, p = w.data.get("kerbs"), w.data.get("paint")
    if k is None or not len(k) and not len(p) and not w.data.get("carriage") and not w.data.get("squares"):
        return None
    runs = list(w.data["kerb_runs"])
    on_bridges, more = paving.decked(w, len(k))
    if more:
        k, runs = np.concatenate([k, on_bridges[:, :k.shape[1]]]) if len(k) else on_bridges, [*runs, *more]
    out = dict(laid=paving.laid_in(w), points=len(k), kerbs=W.bin("p_kerbs", _near(k, (2, 3))), runs=[[int(v) if i < 3 else round(float(v), 3) for i, v in enumerate(r)] for r in runs],
                strips=len(p), paint=W.bin("p_paint", _near(p)))
    if w.data.get("squares"):
        points, tri = w.data["squares"]
        out["squares"] = dict(points=len(points), at=W.bin("p_squares", _near(points)), index=W.bin("p_squares_i", tri))
    if (over := things.treads(w)) is not None:
        out["floors"] = W.bin("p_floors", over)
    if drains := w.data.get("drains"):
        out["drains"] = drains
    if mats := w.data.get("mats"):
        out["mats"] = [[round(float(v), 3) for v in q] for q in mats]
    if (studs := w.data.get("studs")) and studs[1]:
        out["studs"] = dict(kind=studs[0], at=studs[1])
    if road := w.data.get("carriage"):
        points, tri, rows = road
        out["carriage"] = dict(points=len(points), at=W.bin("p_road", _near(points)), index=W.bin("p_road_i", tri), streets=rows)
    out["skins"], more = library.lend_surfaces("build", sorted({"pave-asphalt", *(["pave-concrete"] if len(k) else []), *filter(None, out["laid"])}), W.out)
    W.bytes += more
    return out


def _streets(w: World) -> list[dict]:
    out = []
    g = w.grids[0]
    box = shapely.box(g.cx - g.half, g.cz - g.half, g.cx + g.half, g.cz + g.half)
    tips = _tips(w)
    for s in w.data["near"].get("segment", []):
        c = s.props.get("class")
        over = bridges.on_bridge(s) and w.data.get("bridges")
        if s.props.get("subtype") != "road" or c is None or surface.raised(s) and not over or s.props.get("below"):
            continue
        ln = s.geom.intersection(box)
        for l in getattr(ln, "geoms", [ln]):
            if l.geom_type != "LineString" or l.length < 8:
                continue
            xy = np.asarray(l.simplify(0.15).segmentize(12).coords)[:, :2]
            y = w.height(xy[:, 0], xy[:, 1])
            if over:
                deck = bridges.street_height(w, xy)
                if np.isfinite(deck).mean() < .5:
                    continue
                y = np.where(np.isfinite(deck), deck, y)
            else:
                y = _off_the_deck(w, xy, y, tips, c == "steps")
            run = np.hypot(*np.diff(xy, axis=0).T)
            step = np.abs(np.diff(y))
            cliff = np.flatnonzero((step > 2.5) & (step > .3 * run)) + 1 if over else []  # no road goes up a wall: where its deck was not found, it ends
            for q in np.split(np.column_stack([xy[:, 0], y, xy[:, 1]]), cliff):
                if len(q) > 1 and np.hypot(*np.diff(q[:, ::2], axis=0).T).sum() >= 8:
                    out.append(_street(w, s, c, over, q))
    return out


def _tips(w: World) -> tuple[shapely.STRtree, np.ndarray] | None:
    """Where the streets that lie on bridges end, and how high."""
    at, y = [], []
    for s in w.data["near"].get("segment", []) if w.data.get("bridges") else []:
        for l in getattr(s.geom, "geoms", [s.geom]) if bridges.on_bridge(s) else []:
            if l.geom_type == "LineString" and l.length > 1:
                p = np.asarray(l.coords)[:, :2]
                at += [p[0], p[-1]]
                y += list(bridges.street_height(w, p)[[0, -1]])
    ok = np.isfinite(y)
    return (shapely.STRtree(shapely.points(np.array(at)[ok])), np.array(y)[ok]) if ok.any() else None


def _off_the_deck(w: World, xy: np.ndarray, y: np.ndarray, tips, steps: bool = False) -> np.ndarray:
    """A street that goes on from a bridge begins as high as the deck, for as long as the deck lasts. The map may end a bridge a few metres before its outline does, and
    the road there started on the ground beneath: at Tower Bridge five metres under the one it goes on from, so that nobody could drive across."""
    for way in (1, -1) if tips else ():
        p, h = xy[::way], y[::way].copy()
        near = tips[0].query(shapely.Point(p[0]), predicate="dwithin", distance=.3)
        if not len(near) or (top := tips[1][near].min()) < h[0] + .3:
            continue
        h[0] = top
        deck = bridges.deck_height(w, *p.T)
        for k in range(1, 1 if steps else len(p)):  # (stairs go down from there at once; and another deck may lie over this one, as at Porto)
            if not (h[k] + .3 < deck[k] and abs(deck[k] - top) < 1.5):
                break
            h[k] = deck[k]
        y = h[::way]
    return y


BURIED = set("PL CZ SK HU SI HR AT CH DE FR BE LU NL DK SE NO FI IS EE LV LT GB IE LI MC".split())


def _built(w: World, x: float, z: float, r: float = 70.0) -> float:
    """The share of the ground round a spot that houses stand on."""
    if "built_tree" not in w.data:
        w.data["built_tree"] = shapely.STRtree([f.geom for scope in ("near", "mid") for f in w.data.get(scope, {}).get("building", [])])
    about, tree = shapely.Point(x, z).buffer(r, 6), w.data["built_tree"]
    return float(shapely.area(shapely.intersection(tree.geometries[tree.query(about, predicate="intersects")], about)).sum() / about.area)


def _street(w: World, s, c: str, over, q) -> dict:
    """One line of a street for the viewer: x, y, z along it, how wide, which way, what lies across it, and whether it is on a bridge."""
    out = dict(c=c, w=round(surface.width_of(s), 1), n=s.name, p=np.round(q, 2).ravel().tolist())
    if way := surface.one_way(s):
        out["o"] = way
    if limit := surface.limit(s):
        out["l"] = limit
    if s.props.get("apart"):
        out["f"] = 1  # through open country, no town near
    if any("as_private" in (((q.get("when") or {}).get("recognized")) or []) for q in s.props.get("access_restrictions") or []):
        out["v"] = 1  # a private one: whoever lives there, now and then
    if s.props.get("wires") is False or any(f.props.get("class") in ("university", "college", "hospital") and f.geom.distance(shapely.Point(q[len(q) // 2, 0], q[len(q) // 2, 2])) < 12 for f in w.data["near"].get("land_use", [])):
        out["u"] = 1  # somebody saw none; and on a campus they went under the ground long ago
    elif (getattr(w, "place", None) or {}).get("cc") in BURIED and _built(w, q[len(q) // 2, 0], q[len(q) // 2, 2]) > .2:
        out["u"] = 1  # nor do they hang in the middle of a town there (a row of them stood before Krakow's castle)
    if s.props.get("lawn") is not None:
        out["g"] = 1  # houses with a drive each: few cars stand in the street
    if section := (lanes.on_bridge(w, s) if over else None) or s.props.get("section"):
        out["x"] = section
    if over:
        out["b"] = 1
        if c in surface.CARRIAGE and section:
            out["w"] = round(section[-1][1] - section[0][0], 1)
        elif c in surface.CARRIAGE:
            out["w"] = round(max(out["w"], bridges.carriageway(w, s.geom, 0)), 1)
    return out


POINTS = {"street_lamp": "lamp", "bench": "bench", "traffic_signals": "signal", "fire_hydrant": "hydrant", "waste_basket": "bin", "bollard": "bollard", "bus_stop": "stop",
          "post_box": "post", "power_pole": "pole", "utility_pole": "pole", "power_tower": "pylon", "communication_tower": "mast", "lighthouse": "lighthouse", "flagpole": "flag",
          "picnic_table": "bench", "bicycle_parking": "racks"}


def _things(w: World) -> list:
    from . import stairs
    out = []
    g = w.grids[0]
    broad = shapely.union_all([q.buffer(.3) for q, t in stairs.things(w) if t["wide"] > 8])  # wide steps before a church: a post mapped to a few metres does not stand on them
    broad = shapely.union_all([broad, *things.bare(w)])
    told = [q for q in w.data.get("lamps") or [] if g.contains(q[0], q[1], 3)]
    out += [["lamp", round(x, 2), round(float(w.height(x, z)[0]), 2), round(z, 2), how] for x, z, how in told]
    for f in w.data["near"].get("infrastructure", []):
        if broad.contains(f.geom):
            continue
        k = POINTS.get(f.props.get("class"))
        if k == "lamp" and any(math.hypot(f.geom.centroid.x - x, f.geom.centroid.y - z) < 7 for x, z, _ in told):
            continue  # the same one, put down by somebody who looked closer
        if k and f.geom.geom_type == "Point" and g.contains(f.geom.x, f.geom.y, 3):
            out.append([k, round(f.geom.x, 2), round(float(w.height(f.geom.x, f.geom.y)[0]), 2), round(f.geom.y, 2)])
    out += [["column", round(x, 2), round(float(w.height(x, z)[0]), 2), round(z, 2)] for x, z in elevated.columns(w) if g.contains(x, z, 3)]
    out += [["docks", round(x, 2), round(float(w.height(x, z)[0]), 2), round(z, 2), how] for x, z, how in docks.stations(w) if not broad.contains(shapely.Point(x, z))]
    return out


def _labels(w: World) -> list:
    """Names worth reading in the world: peaks, water, landmarks."""
    out = []
    for f in w.data["near"].get("land", []) + []:
        if f.name and f.props.get("class") in ("peak", "volcano", "cliff", "cape", "island", "saddle"):
            c = f.geom.centroid
            out.append(dict(name=f.name, kind=f.props["class"], x=round(c.x, 1), y=round(float(w.height(c.x, c.y, "top")[0]), 1), z=round(c.y, 1)))
    for f in w.data["mid"].get("building", []):
        if f.name and ((f.props.get("height") or 0) > 45 or f.props.get("subtype") in ("religious", "civic") or f.props.get("class") in ("museum", "castle", "monument", "tower")):
            c = f.geom.centroid
            out.append(dict(name=f.name, kind="building", x=round(c.x, 1), y=round(float(w.height(c.x, c.y)[0]) + (f.props.get("height") or 12), 1), z=round(c.y, 1)))
    return out[:400]


def _houses(W: Writer, m: dict) -> dict:
    """The buildings' mesh. Corners are whole steps from each building's own low corner, which keeps millimetres in half the bytes."""
    P, b = m["position"], m["building"].astype(int)
    count = len(m["facts"])
    lo, hi = np.full((count, 3), 1e9), np.full((count, 3), -1e9)
    np.minimum.at(lo, b, P)
    np.maximum.at(hi, b, P)
    step = np.maximum((hi - lo).max(1) / 65535, 0.002)
    q = np.round((P - lo[b]) / step[b, None]).astype(np.uint16)
    return dict(vertices=len(P), triangles=len(m["index"]), count=len(m["spans"]), walls=len(m["rows"]), lo=P.min(0).tolist(), hi=P.max(0).tolist(),
                position=W.bin("b_pos", q.T), origin=W.bin("b_org", np.column_stack([lo, step]).astype(np.float32)), normal=W.bin("b_nor", np.round(m["normal"] * 127).astype(np.int8)),
                uv=W.bin("b_uv", np.round(m["uv"] * 100).clip(0, 65535).astype(np.uint16).T), kind=W.bin("b_kind", m["kind"]), index=W.bin("b_idx", m["index"].astype(np.uint32)),
                building=W.bin("b_id", b.astype(np.uint16)), row=W.bin("b_row", m["row"].astype(np.uint32)), rows=W.bin("b_rows", _near(m["rows"], (2, 3, 4, 14, 15))),
                facts=W.bin("b_facts", m["facts"]), stride=m["facts"].shape[1], spans=W.bin("b_spans", _near(np.array([[s[1], s[2], *s[3:]] for s in m["spans"]]))),
                shops=m.get("shops") or [], shop_row=m.get("shop_row", 0), **(dict(flanks=W.bin("b_flanks", m["flanks"].astype(np.uint16))) if len(m["facts"]) > len(m["spans"]) else {}), **(dict(items=W.bin("b_items", m["items"])) if len(m.get("items", ())) else {}))


def lends(w: World, photos: list) -> None:
    """Houses somebody has told of are built as told, and need not borrow the photo's picture of them when it is put away."""
    fronts = w.data.get("fronts") or {}
    for p in photos:
        p.pop("fronts", None)
        if any(t.get("kept") and k in fronts.get("told", {}) for k, t in fronts.get(p["id"], {}).items()):
            p["fronts"] = False


def _spans(w: World, W: Writer) -> dict | None:
    """What carries the bridges (kit.py): solid parts, and members one by one."""
    m, out = w.data.get("spans") or {}, {}
    if fence := w.data.get("fences"):  # (fences.py) apart, because a photo may bring its own
        out["fences"] = dict(count=len(fence["members"]), file=W.bin("br_fences", fence["members"].T.astype(np.float32).T), groups=W.bin("br_fence_groups", fence["groups"]))
    if not m and not out:
        return None
    if "index" in m:
        out["mesh"] = dict(vertices=len(m["position"]), **{k: W.bin(f"br_{k}", _near(m[k]) if k == "position" else m[k]) for k in ("position", "normal", "stuff", "colour", "size", "water", "arc", "index", "spans")}, **({"fronts": m["fronts"]} if m.get("fronts") else {}))
    if "members" in m:
        out["members"] = dict(count=len(m["members"]), file=W.bin("br_members", m["members"].T.astype(np.float32).T), groups=W.bin("br_groups", m["groups"]))
    if lit := floodlight.rows(w):
        out["lit"] = lit
    if held := w.data.get("quarry"):  # the faces of its stones, rough and dressed
        lent, size = library.lend_surfaces("masonry", held, W.out, finest=True)
        lent["list"].sort(key=lambda q: held.index(q["id"]))
        out["stone"], W.bytes = lent, W.bytes + size
    return out | dict(tide=bridges.tide(w))


def _housed(w: World, k: np.ndarray) -> np.ndarray:
    """What lies under a house is no meadow and no wood, from a step inside its walls: the viewer parts a wood into its trees by these classes, and set some in the rooms."""
    under = surface.rasterize([(p.buffer(-.7), 1) for p, *_ in w.data.get("footprints", [])], w.data["fine"]) > 0
    return np.where(under & np.isin(k, (surface.SOIL, surface.GRASS, surface.FOREST, surface.SCRUB, surface.FIELD, surface.SAND, surface.GRAVEL)), np.uint8(surface.ROOFTOP), k) if under.shape == k.shape else k


def write(w: World, out: Path, title: str | None = None, ident: str | None = None, photos: list | None = None, precise: bool = True) -> dict:
    with Writer(out) as W:
        doc = _told(w, W, title, ident, photos, precise)
    doc["bytes"] = W.bytes
    return doc


def _told(w: World, W: Writer, title: str | None, ident: str | None, photos: list | None, precise: bool) -> dict:
    _begun(w, W)
    rings = []
    for r, g in enumerate(w.grids):
        c, k = w.data["colours"][r], w.data["classes"][r]
        sky = surface.sky_view(w.top[r], g.cell, 80 if r == 0 else 40 * g.cell) if r < 2 else np.ones((g.n, g.n))
        if (walls := _walled(w, r)) is not None:
            sky = np.minimum(sky + walls, 1)
        rings.append(dict(half=g.half, cx=round(g.cx, 3), cz=round(g.cz, 3), cell=g.cell, height=W.u16(f"height{r}", w.data.get("under", {}).get(r, w.ground[r]), g.cell / 100 if r else 0),
                          colour=_colour(w, W, r), classes=dict(file=W.bin(f"class{r}", _housed(w, k) if r == 0 else k), n=k.shape[0]),
                          sky=W.image(f"sky{r}", (np.clip(sky, 0, 1) * 255).astype(np.uint8), 80) if r < 2 else None))
    if streets := outskirts.told(w, W):
        rings[1]["streets"] = streets
    w.data.setdefault("peaks", [])
    doc = dict(photocopy=BUNDLE, builder=__version__, id=ident or W.out.name, title=title, place=w.place)
    t = w.when.astimezone(timezone.utc)
    alt, az = geo.sun(w.frame.lat, w.frame.lon, t)
    ma, mz, lit = geo.moon(w.frame.lat, w.frame.lon, t)
    nd = 6 if precise else 2
    doc["anchor"] = dict(lat=round(w.frame.lat, nd), lon=round(w.frame.lon, nd), elevation=round(w.origin_elevation, 1), precise=precise)
    there = zone(w.frame.lat, w.frame.lon)
    doc["time"] = dict(utc=t.isoformat(), offset_h=t.astimezone(there).utcoffset().total_seconds() / 3600) | ({"zone": there.key} if hasattr(there, "key") else {})
    doc["sun"], doc["moon"] = dict(alt=round(alt, 3), az=round(az, 3)), dict(alt=round(ma, 2), az=round(mz, 2), lit=round(lit, 3))
    doc["look"] = w.look
    if (year := buildings.era(w)) < 2000:
        doc["era"] = year
    if oldtowns.old(w.frame.lat, w.frame.lon):
        doc["old"] = True
    doc["views"] = w.data.get("views") or []
    doc["stands"] = w.data.get("stands") or []
    if w.data.get("in_the_way"):  # where a thing told in parts leaves nobody room (things.py)
        doc["inTheWay"] = w.data["in_the_way"]
    if home := suburb.told(w):
        doc["drives"] = home
    if (bays := w.data.get("bays")) is not None and len(bays := bays[bays[:, 3] != 0]):  # those that stood empty need nobody
        doc["bays"] = [[round(float(x), 2), round(float(z), 2), round(float(a), 3), int(f)] for x, z, a, f in bays]
    if told := things.cars(w):  # on the open floors of a garage, at a height of their own
        doc["bays"] = doc.get("bays", []) + [[round(float(x), 2), round(float(z), 2), round(float(a), 3), f, round(float(y), 2)] for x, z, a, f, y in told]
    doc["weather"] = w.data.get("weather")
    if w.data.get("year"):  # the year round it, for whoever asks for another day (sources/archive.py)
        said, hours = w.data["year"]
        doc["year"] = dict(file=W.bin("year", hours), **said)
    doc["air"] = w.data.get("air")
    doc["toward_sun"] = w.data.get("toward_sun")
    doc["kp"] = w.data.get("kp")
    doc["rings"], doc["reliefs"] = rings, relief.pack(w, W)
    doc["column"] = column.pack(w, W)
    doc["thrown"] = thrown.pack(w, W)
    doc["snow"] = surface.patchy(w)
    doc["close"] = close.pack(w, W)
    if w.data["near"].get("segment"):
        doc["marks"] = W.image("marks", _marks(w), 85)
        if laid := _paving(w, W):
            doc["paving"] = laid
    m = w.data.get("buildings")
    if m:
        W.bytes += facing.dress(w, doc, W.out)
        doc["buildings"] = _houses(W, m)
        if rest := farhouses.told(w, W):
            doc["far_houses"] = rest
    growing(w, W, doc)
    doc["floor"] = floor.lay(w)
    W.bytes += floor.lend(doc["floor"], doc, W.out)
    doc["scars"] = scar.doc(w)
    doc["life"] = life.pack(w)
    rock = cliffs.pack(w, W)
    if rock:
        doc["cliffs"] = rock
        W.bytes += stones.lend(w, doc, W.out)
    if great := bigwall.pack(w, W):
        doc["bigwalls"] = great
    wm = water.pack(w, W)
    if wm:
        doc["water"] = wm
        calm.lay(w, doc)
    if held := armour.pack(w):
        doc["armour"] = held
    doc["ocean"] = dict(level=round(-w.origin_elevation, 2)) if w.data.get("ocean") else None
    if w.data.get("bridges"):
        doc["decks"] = bridges.pack(w)
    if held := _spans(w, W):  # bridges, and things told in parts
        doc["bridges"] = held
    if held := w.data.get("great"):  # churches and the like that the page raises by rule (byrule.py)
        doc["great"] = held
    if held := w.data.get("rims"):
        doc["rims"] = held
    doc["roads"], doc["traffic"] = asdict(lanes.look(w)), lanes.facts(w)
    if up := [q for m in (w.data.get("posted") or {}).values() for q in m]:  # road signs that a photo shows
        doc["posted"] = up
    doc["streets"], doc["things"], doc["labels"] = _streets(w), _things(w), _labels(w)
    if rails := trams.find(w):
        doc["trams"] = rails
    if told := w.fact("walk.lamps") if hasattr(w, "fact") else None:  # which lamps stand along the footpaths, where somebody has looked
        doc["lamps"] = told.value
    if dark := [*(w.data.get("unlit") or []), *(w.data.get("dark") or []), *eastern.unlit(w)]:  # and where there is none
        doc["unlit"] = [[round(float(v), 2) for v in q] for q in dark]
    if told := touches.stories(w):
        doc["stories"] = told
        w.note("stories", "mapped", "whoever looked after this place", f"{len(told)} of them; each says in its touch where it was read")
    doc["peaks"] = [dict(name=p["name"], x=round(p["x"], 1), y=round(p["y"], 1), z=round(p["z"], 1), elevation=p.get("elevation")) for p in w.data["peaks"]]
    if bare := [q for q in things.bare(w) if w.grids[0].contains(q.centroid.x, q.centroid.y, 0)]:
        doc["bare"] = [[round(float(v), 1) for v in np.asarray(q.simplify(.2).exterior.coords)[:-1].ravel()] for q in bare]
    if lit := [*(w.data.get("screens") or []), *things.screens(w)]:
        doc["screens"] = [[round(float(v), 2) for v in q] for q in lit]
        if first := screens.seen(w, lit):
            doc["screens_first"] = first
    if (strung := things.bulbs(w)) is not None:
        doc["bulbs"] = dict(count=len(strung), file=W.bin("bulbs", strung))
    if up := [*flags.flown(w), *things.flags(w)]:
        doc["flags"] = [[*(round(float(v), 3) for v in q[:8]), q[8]] for q in up]
    if up := [*(w.data.get("fountains") or []), *things.jets(w), *marvels.water(w)]:
        doc["fountains"] = up
    if up := geysers.pack(w):
        doc["springs"] = up
    doc["photos"] = photos or []
    lends(w, doc["photos"])
    doc["folk"] = folk.describe(w)
    if on := boats.pack(w, doc["folk"]):
        doc["boats"] = on
    if on := elevated.pack(w):
        doc["elevated"] = on
    doc["receipt"] = w.receipt
    doc["credits"] = [dict(name=n, url=u) for n, u in w.credits.values()]
    (W.out / "world.json").write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False))
    W.bytes += (W.out / "world.json").stat().st_size
    return doc
