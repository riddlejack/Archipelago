"""Write a world as the folder of small files the viewer reads. No server code, no keys: any static host will do."""

from __future__ import annotations

import gzip
import json
import math
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import shapely
import shapely.ops
from PIL import Image

from . import __version__, cliffs, close, dress, geo, life, plants, relief, surface, water
from .build import BUNDLE, World
from .photo import zone
from .raster import Grid


class Writer:
    def __init__(self, out: Path):
        self.out = Path(out)
        self.out.mkdir(parents=True, exist_ok=True)
        self.bytes = 0

    def bin(self, name: str, a: np.ndarray) -> str:
        raw = gzip.compress(np.ascontiguousarray(a).tobytes(), 6, mtime=0)
        (self.out / f"{name}.gzb").write_bytes(raw)
        self.bytes += len(raw)
        return f"{name}.gzb"

    def u16(self, name: str, a: np.ndarray) -> dict:
        """Heights as 16-bit steps, each row stored as differences, which gzip then halves."""
        lo, hi = float(a.min()), float(a.max())
        q = np.round((a - lo) / max(hi - lo, 1e-6) * 65535).astype(np.uint16)
        d = q.copy()
        d[:, 1:] = q[:, 1:] - q[:, :-1]
        # high and low bytes apart compress better than interleaved
        b = np.concatenate([(d >> 8).astype(np.uint8).ravel(), (d & 255).astype(np.uint8).ravel()])
        return dict(file=self.bin(name, b), min=lo, max=hi, n=a.shape[0])

    def image(self, name: str, a: np.ndarray, quality=88) -> str:
        f = self.out / f"{name}.webp"
        Image.fromarray(a).save(f, quality=quality, method=4)
        self.bytes += f.stat().st_size
        return f.name


def _colour(w: World, W: Writer, r: int) -> str:
    c = relief.bands(w, w.data["colours"][r], w.ground[r], w.grids[r].cell) if r == 1 else w.data["colours"][r]
    return W.image(f"colour{r}", srgb8(dress.dress(c, w.data["classes"][r], dress.tints(w.data.get("seen", {})))), 90)


def growing(w: World, W: Writer, doc: dict) -> None:
    """Trees and low plants, without those a photo has shown are not there (unfold.py)."""
    T, tint = w.data["trees"], dress.tints(w.data.get("seen", {}))
    if len(T):
        rng = np.random.default_rng(3)
        rec = np.zeros(len(T), dtype=[("p", "<f4", 3), ("a", "u1", 4), ("c", "u1", 4)])
        rec["p"] = T[:, :3]
        rec["a"] = np.column_stack([np.clip(T[:, 3] * 3, 1, 255), np.clip(T[:, 4] * 20, 1, 255), T[:, 5], rng.integers(0, 256, len(T))]).astype(np.uint8)
        rec["c"][:, :3] = srgb8(T[:, 6:9] * tint.get("trees", 1))
        if T.shape[1] > 9:  # how far a far one stands from the next, metres, and 128 if snow lies under it
            rec["c"][:, 3] = np.clip(np.rint(T[:, 9]), 0, 127) + 128 * (T[:, 10] > 0)
        for m in w.data.get("gone", {}).values():
            rec["a"][m["trees"], 0] = 0
        # nearest first, so a device with less to spend can stop early
        o = np.argsort(T[:, 0] ** 2 + T[:, 2] ** 2)
        o = o[rec["a"][o, 0] > 0]
        doc["trees"] = dict(file=W.bin("trees", rec[o]), count=len(o))
    doc["plants"] = plants.pack(w, W)
    doc["flora"] = doc["plants"].pop("flora", None)  # the names, for people; the viewer grows from the rest


def repaint(w: World, W: Writer) -> None:
    """The ground again, once a photo has had its say."""
    for r in range(len(w.grids)):
        _colour(w, W, r)
    relief.paint(w, W)
    cliffs.paint(w, W)


def srgb8(lin: np.ndarray) -> np.ndarray:
    s = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(np.maximum(lin, 1e-9), 1 / 2.4) - 0.055)
    return (np.clip(s, 0, 1) * 255 + 0.5).astype(np.uint8)


def _marks(w: World, n: int = 4096) -> np.ndarray:
    """Painted lines on the near ring: red channel white paint, green channel yellow."""
    import cv2
    g = Grid(w.grids[0].half, n, w.grids[0].cx, w.grids[0].cz)
    white, yellow = np.zeros((n, n), np.uint8), np.zeros((n, n), np.uint8)
    F = 16  # sub-pixel bits for cv2
    us = w.place.get("cc") in ("US", "CA")

    def draw(img, line, width, dash=None):
        if line.is_empty:
            return
        pieces = []
        for ln in getattr(line, "geoms", [line]):
            if ln.geom_type != "LineString":
                continue
            if dash:
                on, off = dash
                pieces += [shapely.ops.substring(ln, s, min(s + on, ln.length)) for s in np.arange(1, ln.length - 1, on + off)]
            else:
                pieces.append(ln)
        for ln in pieces:
            if ln.geom_type == "LineString":
                r, c = g.rc(*np.asarray(ln.coords).T[:2])
                cv2.polylines(img, [np.round(np.column_stack([c, r]) * F).astype(np.int32)], False, 255, max(1, round(width / g.cell)), cv2.LINE_AA, 4)

    roads = [s for s in w.data["near"].get("segment", []) if s.props.get("subtype") == "road" and s.props.get("class") in surface.CARRIAGE and not surface.raised(s)]
    main = [s for s in roads if s.props["class"] not in ("service", "living_street", "unknown")]
    ends = {}
    for s in main:
        for q in (s.geom.coords[0], s.geom.coords[-1]) if s.geom.geom_type == "LineString" else []:
            k = (round(q[0]), round(q[1]))
            ends[k] = ends.get(k, 0) + 1
    knots = [shapely.Point(k) for k, v in ends.items() if v >= 3]
    boxes = shapely.unary_union([p.buffer(9) for p in knots]) if knots else None
    for s in main:
        wd, line = surface.width_of(s), s.geom
        if boxes is not None:
            line = line.difference(boxes)
        big = s.props["class"] in ("primary", "secondary", "trunk", "motorway", "tertiary")
        if big or wd > 8.5:
            if us and big:
                draw(yellow, shapely.offset_curve(line, 0.12), 0.12)
                draw(yellow, shapely.offset_curve(line, -0.12), 0.12)
            else:
                draw(yellow if us else white, line, 0.13, (3, 6))
        if wd >= 11:
            for o in (-wd / 4, wd / 4):
                draw(white, shapely.offset_curve(line, o), 0.12, (3, 9))
    # crossings: bars along the road's direction, laid across its width
    if main:
        tree = shapely.STRtree([s.geom for s in main])
        for f in w.data["near"].get("infrastructure", []):
            if f.props.get("class") != "crossing" or f.geom.geom_type != "Point":
                continue
            i = tree.query_nearest(f.geom, max_distance=6)
            if not len(i):
                continue
            s = main[int(i[0])]
            t = s.geom.project(f.geom)
            a, b = s.geom.interpolate(max(t - 1, 0)), s.geom.interpolate(t + 1)
            L = math.hypot(b.x - a.x, b.y - a.y) or 1
            dx, dz = (b.x - a.x) / L, (b.y - a.y) / L
            half = surface.width_of(s) / 2 - 0.3
            for o in np.arange(-half + 0.3, half, 1.05):
                cx, cz = f.geom.x - dz * o, f.geom.y + dx * o
                draw(white, shapely.LineString([(cx - dx * 1.4, cz - dz * 1.4), (cx + dx * 1.4, cz + dz * 1.4)]), 0.5)
    return np.stack([white, yellow, np.zeros_like(white)], -1)


def _streets(w: World) -> list[dict]:
    out = []
    g = w.grids[0]
    box = shapely.box(g.cx - g.half, g.cz - g.half, g.cx + g.half, g.cz + g.half)
    for s in w.data["near"].get("segment", []):
        c = s.props.get("class")
        if s.props.get("subtype") != "road" or c is None or surface.raised(s):
            continue
        ln = s.geom.intersection(box)
        for l in getattr(ln, "geoms", [ln]):
            if l.geom_type != "LineString" or l.length < 8:
                continue
            xy = np.asarray(l.simplify(0.4).segmentize(12).coords)[:, :2]
            y = w.height(xy[:, 0], xy[:, 1])
            out.append(dict(c=c, w=round(surface.width_of(s), 1), n=s.name, p=np.round(np.column_stack([xy[:, 0], y, xy[:, 1]]), 2).ravel().tolist()))
            if way := surface.one_way(s):
                out[-1]["o"] = way
    return out


POINTS = {"street_lamp": "lamp", "bench": "bench", "traffic_signals": "signal", "fire_hydrant": "hydrant", "waste_basket": "bin", "bollard": "bollard", "bus_stop": "stop",
          "post_box": "post", "power_pole": "pole", "utility_pole": "pole", "power_tower": "pylon", "communication_tower": "mast", "lighthouse": "lighthouse", "flagpole": "flag",
          "picnic_table": "bench", "bicycle_parking": "racks"}


def _things(w: World) -> list:
    out = []
    g = w.grids[0]
    for f in w.data["near"].get("infrastructure", []):
        k = POINTS.get(f.props.get("class"))
        if k and f.geom.geom_type == "Point" and g.contains(f.geom.x, f.geom.y, 3):
            out.append([k, round(f.geom.x, 2), round(float(w.height(f.geom.x, f.geom.y)[0]), 2), round(f.geom.y, 2)])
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
    return dict(vertices=len(P), triangles=len(m["index"]), count=count, walls=len(m["rows"]), lo=P.min(0).tolist(), hi=P.max(0).tolist(),
                position=W.bin("b_pos", q.T), origin=W.bin("b_org", np.column_stack([lo, step]).astype(np.float32)), normal=W.bin("b_nor", np.round(m["normal"] * 127).astype(np.int8)),
                uv=W.bin("b_uv", np.round(m["uv"] * 100).clip(0, 65535).astype(np.uint16).T), kind=W.bin("b_kind", m["kind"]), index=W.bin("b_idx", m["index"].astype(np.uint32)),
                building=W.bin("b_id", b.astype(np.uint16)), row=W.bin("b_row", m["row"].astype(np.uint32)), rows=W.bin("b_rows", m["rows"].astype(np.float32)),
                facts=W.bin("b_facts", m["facts"]), stride=m["facts"].shape[1], spans=W.bin("b_spans", np.array([[s[1], s[2], *s[3:]] for s in m["spans"]], np.float32)),
                shops=m.get("shops") or [], shop_row=m.get("shop_row", 0), **(dict(items=W.bin("b_items", m["items"])) if len(m.get("items", ())) else {}))


def write(w: World, out: Path, title: str | None = None, ident: str | None = None, photos: list | None = None, precise: bool = True) -> dict:
    W = Writer(out)
    fine: Grid = w.data["fine"]
    rings = []
    for r, g in enumerate(w.grids):
        c, k = w.data["colours"][r], w.data["classes"][r]
        sky = surface.sky_view(w.top[r], g.cell, 80 if r == 0 else 40 * g.cell) if r < 2 else np.ones((g.n, g.n))
        rings.append(dict(half=g.half, cx=round(g.cx, 3), cz=round(g.cz, 3), cell=g.cell, height=W.u16(f"height{r}", w.data.get("under", {}).get(r, w.ground[r])),
                          colour=_colour(w, W, r), classes=dict(file=W.bin(f"class{r}", k), n=k.shape[0]),
                          sky=W.image(f"sky{r}", (np.clip(sky, 0, 1) * 255).astype(np.uint8), 80) if r < 2 else None))
    w.data.setdefault("peaks", [])
    doc = dict(photocopy=BUNDLE, builder=__version__, id=ident or Path(out).name, title=title, place=w.place)
    t = w.when.astimezone(timezone.utc)
    alt, az = geo.sun(w.frame.lat, w.frame.lon, t)
    ma, mz, lit = geo.moon(w.frame.lat, w.frame.lon, t)
    nd = 6 if precise else 2
    doc["anchor"] = dict(lat=round(w.frame.lat, nd), lon=round(w.frame.lon, nd), elevation=round(w.origin_elevation, 1), precise=precise)
    doc["time"] = dict(utc=t.isoformat(), offset_h=t.astimezone(zone(w.frame.lat, w.frame.lon)).utcoffset().total_seconds() / 3600)
    doc["sun"], doc["moon"] = dict(alt=round(alt, 3), az=round(az, 3)), dict(alt=round(ma, 2), az=round(mz, 2), lit=round(lit, 3))
    doc["look"] = w.look
    doc["views"] = w.data.get("views") or []
    doc["stands"] = w.data.get("stands") or []
    doc["weather"] = w.data.get("weather")
    doc["kp"] = w.data.get("kp")
    doc["rings"], doc["reliefs"] = rings, relief.pack(w, W)
    doc["close"] = close.pack(w, W)
    if w.data["near"].get("segment"):
        doc["marks"] = W.image("marks", _marks(w), 85)
    m = w.data.get("buildings")
    if m:
        doc["buildings"] = _houses(W, m)
    growing(w, W, doc)
    doc["life"] = life.pack(w)
    rock = cliffs.pack(w, W)
    if rock:
        doc["cliffs"] = rock
    wm = water.pack(w, W)
    if wm:
        doc["water"] = wm
    doc["ocean"] = dict(level=round(-w.origin_elevation, 2)) if w.data.get("ocean") else None
    doc["streets"], doc["things"], doc["labels"] = _streets(w), _things(w), _labels(w)
    doc["peaks"] = [dict(name=p["name"], x=round(p["x"], 1), y=round(p["y"], 1), z=round(p["z"], 1), elevation=p.get("elevation")) for p in w.data["peaks"]]
    doc["photos"] = photos or []
    doc["receipt"] = w.receipt
    doc["credits"] = [dict(name=n, url=u) for n, u in w.credits.values()]
    (W.out / "world.json").write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False))
    W.bytes += (W.out / "world.json").stat().st_size
    doc["bytes"] = W.bytes
    return doc
