"""Kits: what a place has in common with its neighbours, small enough for a web page to fetch.

The website drafts any spot on Earth in the visitor's browser out of heights, map and satellite colour. How houses are built there,
what grows, which stone, how the roads are painted and who walks about it cannot work out, so that is made here ahead of time. `harvest`
boils a finished world down to a kit. `bake` makes a kit for any spot in seconds: a small made-up town on flat made-up ground (town.py's
job is done by `_town`), at the real latitude and longitude, put through the same functions as every real world, and then harvested. So
whatever gets better in the builder gets better in the kits by baking them again; nothing about a region is written in this file.

    python -m photocopy.kits bake --out DIR --at 41.9,12.48 [--at ...]     kits/<id>.json and lib/ with the files they name
    python -m photocopy.kits harvest WORLD --out DIR                       the same out of a world that is there already
    python -m photocopy.kits all --out DIR --jobs 2                        every place in PLACES, and kits/index.json
    python -m photocopy.kits streets --out DIR                             how each country lays its streets, told again to the kits there
    python -m photocopy.kits air --out DIR                                 the haze, dust and cloud of a fair day there (kitsky.py)
    python -m photocopy.kits index --out DIR                               only the index, from the kits that lie there
"""

from __future__ import annotations

import argparse
import hashlib
import itertools
import json
import math
import os
import re
import shutil
import tempfile
from collections import Counter, defaultdict
from pathlib import Path
from types import SimpleNamespace

import numpy as np

from . import buildings as B
from . import facades as fa
from . import crush, geo, hues, net, squeeze, store, surface
from .raster import Grid

KIT = 1
HOUSES = 90  # houses in a kit
ITEMS = 18  # and things on the roof of one of them
KEEP = ("facing", "materials", "plants", "floor", "life", "flora", "roads", "traffic", "folk")  # said in a kit as in world.json
# parts of a world's receipt that are as true of the next town as of this one
SAID = ("facades", "rooftops", "what walls and roofs are made of", "species", "plants", "animals", "people", "wild", "grass", "roads", "traffic", "undergrowth", "ground materials", "street trees")


# ------------------------------------------------------------------------------------------------------------ reading a world

class Built:
    """A finished world as it lies on disk: world.json, its arrays, and what only build.pkl knows if that is there too."""

    def __init__(self, folder: Path, data: dict | None = None):
        self.folder = Path(folder)
        self.doc = json.loads((self.folder / "world.json").read_text())
        if data is None:
            data = store.read(self.folder / "build.pkl")["data"] if (self.folder / "build.pkl").is_file() else {}
        self.data = data

    def bin(self, name: str, kind, wide: int = 1, split: bool = False) -> np.ndarray:
        """An array of the world; `split` if it was laid down column after column."""
        a = np.frombuffer(squeeze.unpack((self.folder / name).read_bytes()), kind)
        return a.reshape(wide, -1).T if split else a.reshape(-1, wide) if wide > 1 else a

    def classes(self) -> tuple[np.ndarray, float, float, float]:
        """What the ground nearest the middle is made of, with the width of a cell and where the square's corner lies."""
        q = self.doc["rings"][0]
        n = q["classes"]["n"]
        return self.bin(q["classes"]["file"], np.uint8).reshape(n, n), 2 * q["half"] / n, q["cx"] - q["half"], q["cz"] - q["half"]


def short(v, places: int = 4):
    """Numbers to so many decimals, all the way down, whole ones without a point."""
    if isinstance(v, dict):
        return {k: short(a, places) for k, a in v.items()}
    if isinstance(v, (list, tuple, np.ndarray)):
        return [short(a, places) for a in v]
    if isinstance(v, (float, np.floating)):
        v = round(float(v), places)
        return int(v) if v == int(v) else v
    return v.item() if isinstance(v, np.generic) else v


# ------------------------------------------------------------------------------------------------------------ houses

def _mesh(w: Built) -> dict:
    """The buildings' mesh back in metres."""
    b = w.doc["buildings"]
    o = w.bin(b["origin"], np.float32, 4)
    who = w.bin(b["building"], np.uint16).astype(int)
    P = w.bin(b["position"], np.uint16, 3, True) * o[who, 3:4] + o[who, :3]
    back = np.concatenate([np.arange(b["count"]), w.bin(b["flanks"], np.uint16).astype(int)]) if b.get("flanks") else np.arange(b["count"])  # (flanks.py)
    who, rows = back[who], w.bin(b["rows"], np.float32, B.ROW)[:b["shop_row"] or None].copy()
    rows[:, 0] = back[rows[:, 0].astype(int)]
    return dict(P=P, N=w.bin(b["normal"], np.int8, 3) / 127.0, kind=w.bin(b["kind"], np.uint8), who=who, tri=w.bin(b["index"], np.uint32, 3).astype(int),
                rows=rows, facts=w.bin(b["facts"], np.float32, b["stride"])[:b["count"]],
                items=w.bin(b["items"], np.float32, 12) if b.get("items") else np.zeros((0, 12), np.float32))


def _roof(P, N, kind, tri, flat: bool) -> tuple[str, float]:
    """The shape of a roof and how steep it is, from its triangles."""
    t = tri[kind[tri[:, 0]] == B.PITCHED]
    if flat or not len(t):
        return "flat", 0.0
    n = N[t[:, 0]]
    area = np.linalg.norm(np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]]), axis=1)
    fall = np.hypot(n[:, 0], n[:, 2]) / np.maximum(n[:, 1], 1e-3)
    ok = (n[:, 1] > .15) & (fall > .04)
    if not area[ok].sum() > 1:
        return "flat", 0.0
    n, area, fall = n[ok], area[ok], fall[ok]
    o = np.argsort(fall)
    pitch = float(fall[o][np.searchsorted(np.cumsum(area[o]), area.sum() / 2)])
    if area[fall > 1.6].sum() > .2 * area.sum() and area[fall < .9].sum() > .1 * area.sum():
        return "mansard", float(np.average(fall[fall > 1.6], weights=area[fall > 1.6]))
    # the ways its slopes look, a twelfth of a turn each: two make a gable, four a hip
    ways = np.bincount((np.round(np.degrees(np.arctan2(n[:, 2], n[:, 0])) / 30).astype(int)) % 12, area, 12)
    top = int(ways.argmax())
    pair = ways[top] + ways[(top + 6) % 12] + ways[(top + 5) % 12] + ways[(top + 7) % 12]
    return ("gabled" if pair > .86 * ways.sum() else "hipped"), pitch


def _edge(P, kind, front, h: float) -> tuple[float, float]:
    """How far the roof stands out over the front, and how thick its edge is."""
    a, d, L = front[12:14], front[14:16], front[1]
    m = np.isin(kind, (B.PITCHED, B.TRIM, B.TIMBER)) & (P[:, 1] > h - 1.2)
    q = P[m]
    out, u = (q[:, 0] - a[0]) * -d[1] + (q[:, 2] - a[1]) * d[0], (q[:, 0] - a[0]) * d[0] + (q[:, 2] - a[1]) * d[1]
    near = (out > .02) & (out < 2.2) & (u > -2.5) & (u < L + 2.5)
    pitched = near & (kind[m] == B.PITCHED)
    if not pitched.any():
        return 0.0, 0.0
    far = float(out[pitched].max())
    rim = near & (out > far - .03)
    at = np.round(np.column_stack([u[rim], out[rim]]), 1)
    _, i = np.unique(at, axis=0, return_inverse=True)
    y, i = q[rim, 1], i.ravel()
    hi, lo = np.full(i.max() + 1, -1e9), np.full(i.max() + 1, 1e9)
    np.maximum.at(hi, i, y)
    np.minimum.at(lo, i, y)
    deep = (hi - lo)[(hi - lo > .03) & (hi - lo < .9)]
    return far, float(np.median(deep)) - .02 if len(deep) else .1


def _use(f: np.ndarray, family: str, area: float, floors: int, shop: bool) -> str:
    """What a house is for, as far as a draft has to know."""
    if f[15] == fa.CHURCH or family == "church":
        return "church"
    if f[15] == fa.CLASSICAL or family == "civic":
        return "civic"
    if f[15] == fa.SHEDS or family == "shed":
        return "shed"
    if f[15] == fa.CURTAIN or f[33] - f[32] > B.TALL and any(k in family for k in ("office", "tower", "glass")):
        return "tower"
    return "flats" if area > 420 or floors > 4 else "shop" if shop else "house"


def _side(rows: np.ndarray, face: int) -> list | None:
    """The numbers 7 to 11 of the longest wall that faces so; the shop is only whether there is one."""
    r = rows[rows[:, 7].astype(int) % 4 == face]
    if not len(r):
        return None
    r = r[r[:, 1].argmax()]
    return [*(float(v) for v in r[7:11]), 1 if r[11] > 0 else 0]


def _stood(poly, f: np.ndarray) -> np.ndarray:
    """The row its longest wall would have, for a building that has none."""
    q = np.asarray(poly.exterior.coords)[:, :2]
    d = np.diff(q, axis=0)
    long = np.hypot(*d.T)
    i, high = int(long.argmax()), float(f[33] - f[32])
    row = np.zeros((1, B.ROW), np.float32)
    row[0, 1:6] = long[i], f[32], f[32], min(9.0, .6 * high), 1
    row[0, 6:9] = max(1, round(long[i] / 5.4)), B.FRONT, -1
    row[0, 14:16] = d[i] / long[i]
    return row


def _things(items: np.ndarray, front: np.ndarray, middle: np.ndarray, top: float, rng) -> list:
    """What stands on a roof, told from the roof's middle: first number what it is, then metres along the front (left to right as seen from
    the street), metres over the top of the wall, metres toward the street; its turn is counted from the front's own direction."""
    if len(items) > ITEMS:  # the large things first, then whatever the seed says
        items = items[np.argsort(-(items[:, 6] * items[:, 8] + rng.random(len(items)) * .3))[:ITEMS]]
    d = front[14:16]
    q = np.array(items, float)
    x, z = items[:, 1] - middle[0], items[:, 3] - middle[1]
    q[:, 1], q[:, 2], q[:, 3] = x * d[0] + z * d[1], items[:, 2] - top, -x * d[1] + z * d[0]
    q[:, 4] = (items[:, 4] + math.atan2(d[1], d[0])) % (2 * math.pi)
    return short(q, 2)


def houses(w: Built, most: int = HOUSES) -> list[dict]:
    """The world's near houses, boiled down to so many that between them show how it builds."""
    m = _mesh(w)
    F, names, keys = m["facts"], w.data.get("faces") or [], [s[0] for s in (w.data.get("buildings") or {}).get("spans", [])]
    feet = dict(zip(w.data.get("footprint_keys", []), (p for p, _, _ in w.data.get("footprints", []))))
    n = len(F)
    v_at, t_at, r_at = (np.searchsorted(a, np.arange(n + 1)) for a in (m["who"], m["who"][m["tri"][:, 0]], m["rows"][1:, 0]))
    # row 0 of every building's own table is empty and carries its number like the others
    P, lo, hi = m["P"], np.full((n, 3), 1e9), np.full((n, 3), -1e9)
    np.minimum.at(lo, m["who"], P)
    np.maximum.at(hi, m["who"], P)
    mid = (lo + hi)[:, ::2] / 2
    about = (np.hypot(*(mid[:, None] - mid[None]).transpose(2, 0, 1)) < 150).sum(1) if n < 4000 else None
    if about is None:
        from scipy.spatial import cKDTree
        about = cKDTree(mid).query_ball_point(mid, 150, return_length=True)
    held: dict[int, list] = defaultdict(list)
    near = np.flatnonzero(F[:, 35] > 0)
    it = m["items"]
    for i in near:  # every thing belongs to the roof it stands on; they come in the buildings' own order, but nothing says where one ends
        q = np.flatnonzero((it[:, 1] > lo[i, 0]) & (it[:, 1] < hi[i, 0]) & (it[:, 3] > lo[i, 2]) & (it[:, 3] < hi[i, 2])) if len(it) else []
        poly = feet.get(keys[i]) if keys else None
        if len(q) and poly is not None:
            import shapely
            q = q[shapely.contains_xy(poly, it[q, 1], it[q, 3])]
        held[int(i)] = list(q)
    out = []
    rng = np.random.default_rng(4)
    for i in near:
        f = F[i]
        R = m["rows"][1:][r_at[i]:r_at[i + 1]]
        fronts = R[(R[:, 7].astype(int) % 4 == B.FRONT) & (R[:, 1] > 1.5)]
        if not len(fronts):
            # (a great building's walls are cut stone by stone and have no row in the table; without this no kit held a church, and churches took a dwelling's walls:
            # Kraków's St. Mary's stood there as a red grid of house windows)
            if f[15] not in (fa.CHURCH, fa.CLASSICAL) or not keys or not keys[i].startswith("kit/") or keys[i] not in feet:
                continue
            R = fronts = _stood(feet[keys[i]], f)
        front = fronts[fronts[:, 1].argmax()]
        V, K, T = slice(v_at[i], v_at[i + 1]), m["kind"], m["tri"][t_at[i]:t_at[i + 1]] - v_at[i]
        p, k, nor = P[V], K[V], m["N"][V]
        h = float(f[33] - f[32])
        if h < 1.8 or len(T) == 0:
            continue
        flat = bool(f[37] > .5)
        shape, pitch = _roof(p, nor, k, T, flat)
        area3 = np.cross(p[T[:, 1]] - p[T[:, 0]], p[T[:, 2]] - p[T[:, 0]])
        size, up = np.linalg.norm(area3, axis=1) / 2, nor[T[:, 0], 1]
        ground = feet[keys[i]].area if keys and keys[i] in feet else float((size * up)[(up > .1) & np.isin(k[T[:, 0]], (B.PITCHED, B.LEVEL))].sum())
        wall, bare = (float(size[(k[T[:, 0]] == q) & (np.abs(up) < .1)].sum()) for q in (B.WALL, B.BLANK))
        eaves, thick = _edge(p, k, front, f[33]) if shape != "flat" else (0.0, 0.0)
        tall = int(f[28]) % 100000 // 100 / 100  # the cornice's own height, which says how high the wall goes on over a flat roof
        upstand = 0.0 if not flat else .9 if tall > .45 else .45 if ground >= 14 else .2
        first, storey, floors, bays = float(front[3] - front[2]), float(front[4]), int(front[5]), front[6]
        d, n_ = front[14:16], np.array([-front[15], front[14]])
        corners = np.array([[x, z] for x in (lo[i, 0], hi[i, 0]) for z in (lo[i, 2], hi[i, 2])])
        if keys and keys[i] in feet:
            corners = np.asarray(feet[keys[i]].exterior.coords)[:, :2]
        name = names[i] if i < len(names) else ""
        out.append(dict(tall=bool(keys) and keys[i].endswith("/tall"), facts=f, family=name, use=_use(f, name, ground, floors + (first > .5), f[11] > 0), h=h, area=ground, wide=float(np.ptp(corners @ d)), deep=float(np.ptp(corners @ n_)),
                        floors=floors + (1 if first > .5 else 0), roof=shape, pitch=pitch, eaves=eaves, thick=thick, upstand=upstand, bay=float(front[1] / bays) if bays else 0.0, first=first,
                        storey=storey, crown=max(0.0, h + upstand - first - floors * storey), row=bool(bare > .3 * (wall + bare)), where=_where(keys[i] if keys else "", int(about[i])),
                        front=_side(R, B.FRONT), side=_side(R, B.SIDE), back=_side(R, B.BACK), items=_things(it[held[int(i)]], front, mid[i], f[33], rng) if held[int(i)] else []))
    return _few(out, most, rng)


def _where(key: str, about: int) -> str:
    """The part of a town a house stands in: as the made-up town says it, else by how many others stand within 150 m."""
    if key.startswith("kit/"):
        return key.split("/")[1]
    return "country" if about < 30 else "edge" if about < 70 else "street" if about < 130 else "centre"


def _few(all_: list[dict], most: int, rng) -> list[dict]:
    """So many of them that every kind of house in every part of town is there, the common kinds several times over. `share` is how much
    of its part of town each stands for."""
    lots: dict[tuple, list] = defaultdict(list)
    for q in all_:
        lots[q["where"], q["use"], q["family"], q["roof"], q["tall"]].append(q)
    if not lots:
        return []
    total: Counter = Counter()
    for q in all_:
        total[q["where"]] += .2 if q["tall"] else 1
    want = {k: math.sqrt(len(v)) for k, v in lots.items()}
    order = sorted(lots, key=lambda k: -want[k])[:most]
    scale = most / sum(want[k] for k in order)
    out = []
    for k in order:
        v = lots[k]
        n = int(np.clip(round(want[k] * scale), 1, len(v)))
        v = sorted(v, key=lambda q: q["area"])
        for part in np.array_split(np.arange(len(v)), n):  # small and large ones alike
            q = v[int(rng.choice(part))]
            out.append({a: b for a, b in q.items() if a != "tall"} | dict(share=len(part) * (.2 if q["tall"] else 1) / total[k[0]]))
    return sorted(out, key=lambda q: (q["where"], -q["share"]))


ROWS = {"rowhouse brick", "tenement", "painted tenement", "brussels house", "brussels brick", "west storefront", "downtown brick", "terracotta block", "pera house", "brownstone", "creole house", "sf edwardian", "sf stucco", "sf victorian", "terrace lace", "london stock", "haussmann", "gruenderzeit", "slab edge tower", "prewar apartments", "modern infill"}


def _detached(held: list[dict]) -> list[dict]:
    """A suburb's houses, without those that nobody builds with a garden all round, unless there is hardly anything else."""
    out = [q for q in held if not (q["where"] in ("street", "country") and (q["family"] in ROWS or q["use"] == "flats" or q["floors"] > 3))]
    return held if sum(q["where"] == "street" for q in out) < 6 else _shared(out)


def _low(held: list[dict]) -> list[dict]:
    """An island's cubes: one floor or two, and the third is the neighbour's further up the hill. Their roofs are flat, to catch the rain."""
    out = [q for q in held if (q["floors"] < 3 and q.get("roof", "flat") == "flat") or q["use"] not in ("house", "shop", "flats")]
    return held if sum(q["use"] == "house" for q in out) < 6 else _shared(out)


def _shared(out: list[dict]) -> list[dict]:
    """With the shares of each part of a town making one again."""
    for part in {q["where"] for q in out}:
        total = sum(q["share"] for q in out if q["where"] == part)
        for q in out:
            if q["where"] == part:
                q["share"] /= total
    return out


# ------------------------------------------------------------------------------------------------------------ trees, streets, ground

def trees(w: Built) -> dict:
    """The world's finished trees, and which of them stand in a wood, along a street, in a garden, as scrub and by the water."""
    q = w.doc.get("trees")
    if not q:
        return dict(library=[], kinds=[])
    rec = np.frombuffer(squeeze.unpack((w.folder / q["file"]).read_bytes()), np.dtype([("p", "<f4", 3), ("a", "u1", 4), ("c", "u1", 4)]))
    k, cell, x0, z0 = w.classes()
    n = len(k)
    from . import nd as ndimage
    away = lambda *kinds: ndimage.distance_transform_edt(~np.isin(k, kinds)) * cell if np.isin(k, kinds).any() else np.full(k.shape, 1e9)
    road, wet = away(surface.ASPHALT), away(surface.BED)
    wood = ndimage.uniform_filter((k == surface.FOREST).astype(np.float32), int(24 / cell)) > .5
    homes = np.zeros((n, n), np.float32)
    if w.doc.get("buildings"):
        o = w.bin(w.doc["buildings"]["origin"], np.float32, 4)
        c, r = ((o[:, i] - a) / cell for i, a in ((0, x0), (2, z0)))
        ok = (c >= 0) & (r >= 0) & (c < n) & (r < n)
        np.add.at(homes, (r[ok].astype(int), c[ok].astype(int)), 1)
        homes = ndimage.distance_transform_edt(homes == 0) * cell
    c, r = ((rec["p"][:, i] - a) / cell for i, a in ((0, x0), (2, z0)))
    ok = (c >= 0) & (r >= 0) & (c < n) & (r < n)
    rec, c, r = rec[ok], c[ok].astype(int), r[ok].astype(int)
    h, crown = rec["a"][:, 0] / 3, rec["a"][:, 1] / 20
    low = (h < 3.2) | (k[r, c] == surface.SCRUB)
    where = np.select([low, wood[r, c], wet[r, c] < 25, road[r, c] < 5, homes[r, c] < 45], ["scrub", "wood", "shore", "street", "garden"], "wood")
    out = []
    for place in ("wood", "street", "garden", "scrub", "shore"):
        m = where == place
        for kind, many in Counter(rec["a"][m, 2].tolist()).most_common(12):
            j = m & (rec["a"][:, 2] == kind)
            if many < .015 * m.sum():
                continue
            out.append(dict(kind=int(kind), where=place, share=many / int(m.sum()), h=np.percentile(h[j], (12, 88)).round(1).tolist(), r=round(float(np.median(crown[j] / np.maximum(h[j], .3))), 3),
                            colour=np.rint(rec["c"][j, :3].mean(0)).astype(int).tolist()))
    return dict(library=q.get("library", []), kinds=out)


def paving(w: Built) -> dict | None:
    """How streets are laid: the materials, and of the rows for kerbs and tar the few that say it all."""
    q = w.doc.get("paving")
    if not q:
        return None
    by = defaultdict(Counter)
    for r in q["runs"]:
        by[r[2]][tuple(r[2:-1])] += r[1]
    runs = [[*r, n] for kind in by for r, n in by[kind].most_common(3)]
    total = sum(r[-1] for r in runs) or 1
    runs = [dict(row=r[:-1], share=r[-1] / total) for r in sorted(runs, key=lambda r: -r[-1])]
    rows = (q.get("carriage") or {}).get("streets", [])
    seen = {tuple(r[1:2] + r[3:]): r for r in reversed(rows)}
    return dict(laid=q["laid"], skins=q["skins"], runs=runs, carriage=list(seen.values())[:12])


def streets(kit: dict, lib: Path) -> None:
    """How this country lays its streets (paving.HABITS), whole: a draft may need a stone that the town the kit was made of has none of."""
    from . import library
    from . import paving as pv
    q, place = kit.get("paving"), type("Place", (), {})()
    if not q:
        q = kit["paving"] = dict(laid=[], skins=dict(steep=2.0, list=[]), runs=[], carriage=[])
    place.place = dict(kit["place"], cc=kit["cc"], rc=kit["rc"])
    if kit.get("at"):
        place.frame = SimpleNamespace(lat=kit["at"][0], lon=kit["at"][1])
    h = pv.habit(place)
    q["habit"] = short({k: v for k, v in vars(h).items() if k not in ("middle", "double", "zebra", "corners", "edge")})
    kinds = {k for k, _ in (*h.walk, *h.foot)} | {h.setts, h.hewn, pv.COBBLES, pv.CONCRETE, pv.SETTS, pv.STONE, pv.BLOCKS, pv.TAR}
    place.data = dict(kerb_runs=[[0, 0, k] for k in kinds])
    q["laid"] = [b or a for a, b in itertools.zip_longest(q["laid"], pv.laid_in(place))]
    q["skins"], _ = library.lend_surfaces("build", sorted({"pave-asphalt", *filter(None, q["laid"])}), lib)


def sections(w: Built) -> dict:
    """For each kind of road how wide it usually is and what lies across it."""
    by: dict[str, list] = defaultdict(list)
    for s in w.doc.get("streets", []):
        if not s.get("b"):
            by[s["c"]].append(s)
    out = {}
    for c, all_ in by.items():
        long = lambda s: sum(math.hypot(s["p"][i] - s["p"][i - 3], s["p"][i + 2] - s["p"][i - 1]) for i in range(3, len(s["p"]), 3))
        laid = Counter()
        for s in all_:
            laid[json.dumps([s["w"], s.get("x")])] += long(s)
        wide, x = json.loads(laid.most_common(1)[0][0])
        out[c] = dict(w=wide, **(dict(x=x) if x else {}))
    return out


def ground(w: Built) -> dict:
    """The colour each kind of ground has there, linear."""
    from PIL import Image
    k, cell, _, _ = w.classes()
    with Image.open(w.folder / w.doc["rings"][0]["colour"]) as im:
        c = np.asarray(im.convert("RGB").resize(k.shape[::-1], Image.BILINEAR), np.float32) / 255
    c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    return dict(colour={str(v): np.median(c[k == v], 0).tolist() for v in np.unique(k) if (k == v).sum() * cell**2 > 60})


# ------------------------------------------------------------------------------------------------------------ the kit

def _bare(v):
    """A document without the maps of its own place: what is said of every metre there means nothing elsewhere."""
    if isinstance(v, dict):
        return {k: _bare(a) for k, a in v.items() if not (isinstance(a, dict) and "file" in a and "n" in a)}
    return [_bare(a) for a in v] if isinstance(v, list) else v


def named(v) -> set[str]:
    """Every file a document names."""
    if isinstance(v, dict):
        return set().union(*(named(a) for a in v.values())) if v else set()
    if isinstance(v, list):
        return set().union(*(named(a) for a in v)) if v else set()
    return {v} if isinstance(v, str) and re.fullmatch(r"[\w.\-]+\.(webp|gzb|png|jpg|json|npz)", v) else set()


def ident(place: dict, lat: float, lon: float) -> str:
    """A short name for a kit: its country, and its region or town."""
    import unicodedata
    word = place.get("locality") or place.get("county") or place.get("region") or f"{lat:.1f}_{lon:.1f}"
    word = unicodedata.normalize("NFKD", word).encode("ascii", "ignore").decode().lower()
    return "-".join(filter(None, ((place.get("cc") or "xx").lower(), re.sub(r"[^a-z0-9]+", "-", word).strip("-")[:24]))) or "somewhere"


def harvest(world, name: str | None = None, kind: str | None = None) -> dict:
    """A kit out of a finished world: a folder, or a `Built` one that is read already."""
    from .sources import ecoregions
    w = world if isinstance(world, Built) else Built(world)
    doc, at = w.doc, (w.doc["anchor"]["lat"], w.doc["anchor"]["lon"])
    held = houses(w) if doc.get("buildings") else []
    if kind is None:
        close = Counter(q["where"] for q in held)
        kind = "wild" if len(held) < 4 else "city" if any(q["use"] == "tower" or q["floors"] > 4 for q in held if q["where"] == "centre") else "town" if close["centre"] + close["street"] > close["country"] else "country"
    said = _bare({k: doc.get(k) for k in KEEP}) | dict(column=None)
    if said.get("folk"):
        said["folk"].pop("crush", None)
        said["folk"].pop("throngs", None)
        said["folk"]["spots"] = []  # where they stand is the place's own
    eco = ecoregions.at(*at)[0]
    if kind == "suburb":
        held = _detached(held)
    if held and _habit(doc["place"].get("cc"), doc["place"].get("rc"), *at)[0] == "cyclades":
        held = _low(held)
    kit = dict(kit=KIT, id=name or ident(doc["place"], *at), at=list(at), cc=doc["place"].get("cc"), rc=doc["place"].get("rc"), eco=ecoregions.regions().index(eco), biome=eco.biome, line=_line(*at), kind=kind,
               place={k: doc["place"][k] for k in ("locality", "region", "country") if k in doc["place"]}, month=int(doc["time"]["utc"][5:7]), doc=said, paving=paving(w), sections=sections(w), trees=trees(w),
               rock={k: doc["cliffs"][k] for k in ("kind", "coat", "bedded", "weak") if k in doc["cliffs"]} if doc.get("cliffs") else None, houses=held, shops=[dict(k=s["k"], c=s["c"]) for s in doc.get("buildings", {}).get("shops", [])[:40]], ground=ground(w),
               receipt=[r for r in doc["receipt"] if r["part"] in SAID], credits=doc["credits"])
    return short(kit)


def _line(lat: float, lon: float) -> int:
    """Metres above the sea where the last trees stand; -1 where none grow at all."""
    from . import flora
    return max(-1, round(flora.last_trees(flora.at(lat, lon))))


def _drive(kit: dict) -> None:
    """The traffic of the city a kit stands for. The map calls the middle of Bangalore by its ward, Tokyo's by Shinjuku, and the table of traffic knows neither."""
    from dataclasses import asdict

    from . import traffic_tables
    if not kit.get("cc") or not kit["doc"].get("traffic"):
        return
    here = (kit.get("place") or {}).get("locality")
    if kit.get("kind") == "suburb" and here and (kit["cc"], traffic_tables._name(here)) not in traffic_tables._TOWNS:  # (Levittown had New York's yellow cabs and shared bicycles)
        kit["doc"]["traffic"].update(json.loads(json.dumps(asdict(traffic_tables.traffic(kit["cc"], kit["rc"])))))
    if kit.get("kind") != "city":
        return
    word = traffic_tables._name(kit["id"].split("-", 1)[1].replace("-", " "))
    flat = word.replace(" ", "")
    name = next((n for cc, n in traffic_tables._TOWNS if cc == kit["cc"] and (n.replace(" ", "") == flat or n.split()[0] == flat)), None)
    if not name:
        return
    said = [json.loads(json.dumps(asdict(traffic_tables.traffic(kit["cc"], kit["rc"], town)))) for town in (None, name)]
    kit["doc"]["traffic"].update({k: v for k, v in said[1].items() if v != said[0].get(k)})
    # (a kit stands for a whole countryside too: a town out there has neither the city's black cabs nor its few motorbikes)
    kit["beyond"] = {k: said[0][k] for k, v in said[1].items() if v != said[0].get(k)}


# the only conifers that cities plant in holes in their pavements
PAVED = {"Casuarina equisetifolia", "Pinus thunbergii", "Pinus canariensis", "Pinus pinea", "Pinus halepensis", "Pinus brutia", "Cupressus sempervirens", "Araucaria heterophylla", "Araucaria columnaris", "Taxodium distichum", "Metasequoia glyptostroboides", "Podocarpus macrophyllus", "Juniperus chinensis"}


def _pits(kit: dict) -> None:
    """Pines, spruces and yews stand in a town's parks and gardens, not in the holes in its pavements."""
    kinds, lib = kit["trees"]["kinds"], kit["trees"]["library"]
    tree = lambda k: lib[k["kind"] - 64] if 64 <= k["kind"] < 64 + len(lib) else {}
    needles = [k for k in kinds if k["where"] == "street" and tree(k).get("look") in ("pine", "spruce") and tree(k).get("latin") not in PAVED]
    if sum(k["share"] for k in kinds if k["where"] == "street" and k not in needles) > .2:
        kit["trees"]["kinds"] = [k for k in kinds if k not in needles]


def _counted(kit: dict, lib: Path) -> bool:
    """Along the streets of a city whose trees somebody has counted (flora_towns.py) stand those. A kit's own few hundred trees are often a park's, or the wood's
    at the edge of the town: Meknes had its pavements full of holm oaks."""
    from . import flora, library
    said = flora.city(*kit["at"]) if "at" in kit and kit.get("kind") in ("city", "town") else None
    kinds, own = kit["trees"]["kinds"], kit["trees"]["library"]
    if not said or not own:
        return False
    want: dict[str, float] = {}
    for t in said:
        got = library.stand_in(t.latin)
        if got and not (t.look in ("pine", "spruce", "cypress") and t.latin not in PAVED):
            want[got[0]] = want.get(got[0], 0) + t.share
    want = dict(sorted(want.items(), key=lambda q: -q[1])[:8])
    whole = sum(want.values())
    if len(want) < 3:
        return False
    now = {own[k["kind"] - 64]["id"]: k["share"] for k in kinds if k["where"] == "street" and 64 <= k["kind"] < 64 + len(own)}
    if sum(min(now.get(i, 0), v / whole) for i, v in want.items()) > .5:
        return False
    rest = [k for k in kinds if k["where"] != "street"]
    keep = [i for i in dict.fromkeys([own[k["kind"] - 64]["id"] if 64 <= k["kind"] < 64 + len(own) else None for k in rest]) if i]
    ids = list(dict.fromkeys(keep + list(want)))
    for k in rest:
        if 64 <= k["kind"] < 64 + len(own):
            k["kind"] = 64 + ids.index(own[k["kind"] - 64]["id"])
    hue = next((k["colour"] for k in kinds if k["where"] == "street"), [72, 86, 50])
    for i, v in want.items():
        a = library.assets()[i]
        rest.append(dict(kind=64 + ids.index(i), where="street", share=round(v / whole, 4), h=[round(a["h"] * .45, 1), round(a["h"] * .7, 1)], r=round(a["r"] / a["h"], 3), colour=hue))
    kit["trees"] = dict(kit["trees"], kinds=rest, library=library.lend(ids, lib)[0])
    return True


def renew(kit: dict, lib: Path) -> None:
    """Give a finished kit the library of today: its trees, twigs and surfaces as they are now, what the kit says of them and the files in `lib` alike."""
    from . import library
    have = library.assets()
    own = [t["id"] for t in kit["trees"]["library"]]
    if all(i in have for i in own):  # (the kinds count from the list's beginning, so none may be left out)
        kit["trees"]["library"] = library.lend(own, lib)[0]
    packs = {d.name: d for d in library.HOME.iterdir() if d.is_dir()}
    fresh = {}
    for kind, d in packs.items():
        for q in (library.surfaces(kind).get("kinds") or [] if (d / f"{kind}.json").is_file() else []):
            for z in q.get("sizes") or []:
                fresh |= {f"{kind}_{f}": z for f in z.get("files", {}).values()}

    def go(v):
        if isinstance(v, dict):
            for f in (v.get("files") or {}).values() if isinstance(v.get("files"), dict) else ():
                if f in fresh:
                    v.update({k: fresh[f][k] for k in ("metres", "depth", "level", "beds") if k in fresh[f]})
            for q in v.values():
                go(q)
        elif isinstance(v, list):
            for q in v:
                go(q)
    go(kit)
    _drive(kit)
    _pits(kit)
    _counted(kit, lib)
    if "at" in kit:
        kit["line"] = _line(*kit["at"])
    for f in named({k: kit[k] for k in ("doc", "paving", "trees")}):
        kind, _, rest = f.partition("_")
        if kind in packs and (packs[kind] / rest).is_file():
            (lib / f).write_bytes((packs[kind] / rest).read_bytes())


def save(kit: dict, folder: Path, out: Path) -> Path:
    """Write a kit to `out`/kits and copy the files it names to `out`/lib, each of them once for all kits."""
    (out / "kits").mkdir(parents=True, exist_ok=True)
    (out / "lib").mkdir(parents=True, exist_ok=True)
    streets(kit, out / "lib")
    for f in sorted(named({k: kit[k] for k in ("doc", "paving", "trees")})):
        src, to = Path(folder) / f, out / "lib" / f
        if not src.is_file() and to.is_file():
            continue
        if not src.is_file():
            print(f"{kit['id']}: {f} is named and not there")
        elif not to.is_file() or to.stat().st_size != src.stat().st_size:
            new = to.with_name(f"{to.name}.{kit['id']}.{os.getpid()}.new")  # two bakers may bring the same file at once, for the same region too
            shutil.copyfile(src, new)
            new.replace(to)
    p = out / "kits" / f"{kit['id']}.json"
    p.write_text(json.dumps(kit, separators=(",", ":"), ensure_ascii=False))
    return p


# ------------------------------------------------------------------------------------------------------------ a made-up place

HALF, MID, FAR = 352, 4096, 16384  # metres each way of its near, middle and far ring
WOOD, SCRUB, GRASS, FIELD, TOWN, BARE = 10, 20, 30, 40, 50, 60  # WorldCover's numbers

STUCCO = ("#e6d9c0", "#efe9dc", "#d8c09a", "#d9a987", "#cfc3ac", "#e9dfc9", "#c98f6b", "#dcd3c2")  # shops of the hot Southwest, southern California and southern Florida


def _stucco(lat: float, lon: float) -> bool:
    return lat < 27.8 and lon > -83.2 or lat < 37.6 and lon < -114 or lat < 37.2 and -114 <= lon < -103


class Town:
    """Streets, houses and what else a map has, drawn by rule. `kind` is city, town, suburb, country or wild. Every house carries in its name the part
    of the town it stands in (kit/centre/12), which is how `houses` knows it again."""

    def __init__(self, kind: str, rng, main: bool = False, stucco: bool = False):
        self.kind, self.rng, self.n, self.main = kind, rng, Counter(), main  # `main`: its shops stand along a Main Street
        self.stucco = stucco  # and most of those are plastered, not of bare brick
        self.features: dict[str, list] = {k: [] for k in ("building", "building_part", "infrastructure", "land", "land_use", "water", "place", "segment")}
        self.taken: list = []
        self.doors: list[tuple[float, float]] = []  # where a shop surely is

    def add(self, type_: str, geom, **props):
        from .sources.overture import Feature
        self.n[type_] += 1
        self.features[type_].append(Feature(geom, {"id": f"kit/{type_}/{self.n[type_]}", "names": None} | props))

    def road(self, cls: str, *at, **props):
        import shapely
        self.add("segment", shapely.LineString(at), subtype="road", **{"class": cls}, **props)

    def house(self, part: str, x: float, z: float, wide: float, deep: float, turn: float = 0.0, bent: float = 0.0, **props):
        """One outline about a middle, `wide` along the street; a `bent` one has a wing out at the back."""
        import shapely
        a, b = wide / 2, deep / 2
        q = [(-a, -b), (a, -b), (a, b), (-a, b)] if not bent else [(-a, -b), (a, -b), (a, b), (a - bent, b), (a - bent, 0), (-a, 0)]
        c, s = math.cos(turn), math.sin(turn)
        self.n[part] += 1
        self.add("building", shapely.Polygon([(x + u * c - v * s, z + u * s + v * c) for u, v in q]), **({"height": None, "num_floors": None, "class": None, "subtype": None} | props))
        # (a city's blocks of many floors are here to be chosen where a map tells such heights; they say nothing of how common they are)
        self.features["building"][-1].props["id"] = f"kit/{part}/{self.n[part]}" + ("/tall" if self.kind == "city" and part == "centre" and props.get("num_floors") and not props.get("class") else "")

    def block(self, part: str, x0, z0, x1, z1, wide: tuple, deep: tuple, gap: float = 0.0, **props):
        """Houses round a block, wall to wall (`gap` 0) or so far apart, their fronts on its four sides."""
        r = self.rng
        for side in range(4):
            along = (x0, x1) if side % 2 == 0 else (z0, z1)
            d = r.uniform(*deep)
            u, end = along[0] + (0 if side % 2 == 0 else deep[1] + 1), along[1] - (0 if side % 2 == 0 else deep[1] + 1)
            while end - u > .7 * wide[0]:
                w = min(r.uniform(*wide), end - u)
                w = end - u if end - u - w < .7 * wide[0] else w
                e = d if gap == 0 and r.random() < .6 else r.uniform(*deep)
                m = u + (w - gap) / 2
                at = ((m, z0 + e / 2), (x1 - e / 2, m), (m, z1 - e / 2), (x0 + e / 2, m))[side]
                self.house(part, *at, w - gap, e, (0, math.pi / 2, math.pi, -math.pi / 2)[side], w * .45 if gap == 0 and w > 9 and r.random() < .25 else 0, **{k: v(r) if callable(v) else v for k, v in props.items()})
                u += w

    def lay(self) -> dict[str, list]:
        """All of it. The names of the parts are those of the kit: centre, street, edge, country."""
        import shapely
        r, H = self.rng, HALF + 20
        if self.kind == "suburb":
            self._suburb()
            return self.features
        big, village = self.kind == "city", self.kind in ("country", "wild")
        up = lambda lo, hi, sure=1.0: (lambda q: int(q.integers(lo, hi + 1)) if q.random() < sure else None)
        # the roads: one of each class that a country builds its own way
        self.road("primary", (-H, 0), (H, 0))
        self.road("tertiary", (0, -H), (0, H))
        if not village:
            self.road("secondary", (-H, -190), (H, -190))
            for x in (-75, 75, 150):
                self.road("residential", (x, -190), (x, 190))
            for x in (-150, -215, -280):
                self.road("residential", (x, -190), (x, 190))
            self.road("residential", (-H, -95), (150, -95))
            self.road("residential", (-H, 95), (H, 95))
            self.road("living_street", (150, -95), (300, -95), (300, -190))
            self.road("pedestrian", (37, 0), (37, 95))
            self.road("service", (-37, -95), (-37, -8))
            self.road("service", (190, 6), (190, 88))
            self.road("unclassified", (-H, 190), (H, 190))
            self.road("motorway", (-H, -330), (H, -318))
            self.road("trunk", (330, -H), (330, H))
            self.road("cycleway", (-140, 101), (140, 101))
        else:
            self.road("residential", (-140, -60), (140, -60))
            self.road("residential", (-90, -60), (-90, 80), (60, 80), (60, -60))
            self.road("unclassified", (-H, 190), (H, 175))
        self.road("service", (120, 190 if not village else 180), (135, 262))
        self.road("track", (-120, 190 if not village else 183), (-100, 260), (-40, H), road_surface=[dict(value="unpaved", between=None)])
        self.road("footway", (-300, -300), (-240, -250), (-170, -240))
        self.road("path", (-H, -230), (-290, -262), (-200, -300), (-150, -H))
        if village:
            self._village(up)
            return self.features
        # the middle: blocks built up all round, small houses in some and large ones in others
        floors = (3, 8) if big else (2, 5)
        for i, (x0, x1) in enumerate(((-141, -84), (-66, -9), (9, 66), (84, 141))):
            for k, (z0, z1) in enumerate(((-181, -104), (-86, -9), (9, 86), (104, 181))):
                size = ((5.5, 7.5), (8.5, 12)), ((8, 13), (10, 14)), ((14, 24), (12, 17))
                pick = size[(i + 2 * k) % 3]
                if (i, k) == (0, 3):  # a square with a church on it
                    self.add("land_use", shapely.box(x0, z0, x1, z1), subtype="pedestrian", **{"class": "plaza"})
                    self.house("centre", (x0 + x1) / 2, z0 + 24, 20, 38, **{"class": "church", "subtype": "religious", "height": 17.0})
                    continue
                if (i, k) == (3, 1):  # offices and flats that stand free
                    for j, (w, d) in enumerate(((24, 22), (30, 18), (22, 26), (28, 20))):
                        h = r.uniform(32, 110) if big else r.uniform(17, 34)
                        self.house("centre", x0 + (13 if j % 2 else 44), z0 + (15 if j < 2 else 55), w, d, height=float(h), num_floors=round(h / 3.4), **({"class": "office", "subtype": "commercial"} if j % 2 else {"class": "apartments", "subtype": "residential"}))
                    # (and a row of towers, as different as they come: a real skyline picks from these alone)
                    for j, w in enumerate((18, 24, 30, 36, 20, 26, 22, 32) if big else ()):
                        h = (34, 48, 62, 78, 95, 115, 140, 180)[j]
                        self.house("centre", -110 + 32 * j, -255, min(w, 26), 22, height=float(h), num_floors=round(h / 3.4), **({"class": "office", "subtype": "commercial"} if j in (1, 4, 6) else {"class": "apartments", "subtype": "residential"}))
                    continue
                if self.main and (i, k) in ((1, 1), (2, 2)):  # the old blocks of brick, shops below, that every American downtown grew out of
                    for z, side in ((z1, -1), (z0, 1)):
                        self._main_street(x0, x1, z, side, (2, 2, 3, 3, 4, 5) if big else (1, 2, 2, 3))
                    continue
                if (i, k) == (2, 1):
                    self.block("centre", x0, z0, x1, z1, (16, 26), (13, 17), num_floors=up(*floors, .8))
                    continue
                self.block("centre", x0, z0, x1, z1, *pick, num_floors=up(4, 8, .8) if big and i % 2 else up(*((3, 6) if big else (2, 4)), .25))
        self.house("centre", 47, 130, 40, 22, **{"class": "townhall", "subtype": "civic", "height": 14.0})
        # west: streets of houses, close together near the middle and with gardens farther out
        for x0, x1, gap in ((-206, -159, 1.6), (-271, -224, 4.0), (-340, -289, 7.0)):
            for z0, z1 in ((-181, -104), (-86, -9), (9, 86), (104, 181)):
                wide = (8 + gap, 13 + gap)
                self.block("street", x0 + gap, z0 + gap, x1 - gap, z1 - gap, wide, (8, 12), gap, **({"class": "house"} if gap > 3 and z0 > 0 else {}))
                if gap == 1.6 and z0 == 104:
                    self.house("street", (x0 + x1) / 2, (z0 + z1) / 2, 12, 9, **{"class": "garage"})
        # east: slabs of flats, halls, a school, shops with room before them
        for j, z in enumerate((-160, -128)):
            self.house("edge", 225, z, 62, 13, num_floors=int(r.integers(4, 11 if big else 6)), **{"class": "apartments", "subtype": "residential"})
        for j, x in enumerate((175, 215, 262, 300)):
            self.house("edge", x, -52, 17 + 3 * j, 15, num_floors=up(3, 6, .6)(r), **{"class": "apartments", "subtype": "residential"})
            self.house("edge", x, -24, 14, 11, **{"class": "house"} if j % 2 else {})
        for j, (x, z, w, d, c, s) in enumerate(((225, 50, 46, 30, "warehouse", "industrial"), (285, 40, 30, 50, "industrial", "industrial"), (172, 60, 18, 40, "retail", "commercial"), (225, 140, 60, 18, "school", "education"),
                                                (290, 150, 40, 26, "supermarket", "commercial"), (175, 140, 26, 20, "office", "commercial"))):
            self.house("edge", x, z, w, d, **{"class": c, "subtype": s}, num_floors=3 if c in ("school", "office") else None)
        self.add("land_use", shapely.box(-340, -300, -160, -205), subtype="park", **{"class": "park"})
        self._country()
        self._furnish(60 if big else 30)
        return self.features

    def _suburb(self):
        """Houses with a garden each, along streets that wind; one street of small shops and flats, and a mall with its halls by the big road."""
        import shapely
        r, H = self.rng, HALF + 20
        self.road("primary", (-H, 0), (H, 0))
        self.road("secondary", (0, -H), (0, H))
        self.road("tertiary", (-H, -190), (H, -190))
        self.road("unclassified", (-H, 190), (H, 190))
        self.road("service", (120, 6), (120, 84), (260, 84))
        self.road("motorway", (-H, -332), (H, -324))
        for k, z in enumerate((-150, -100, -50, 50, 100, 150)):
            east = z < 0
            for side in (-1, 1) if east else (-1,):
                xs = np.arange(12, H, 9.0)
                bend = lambda x: z + 9 * math.sin(x / 47 + k)
                self.road("residential", (0, z), *[(side * float(x), float(bend(x))) for x in xs])
                for off in (-1, 1):
                    x = 24.0
                    while x < H - 24:
                        wide, deep = r.uniform(11, 18), r.uniform(8, 12)
                        turn = math.atan(9 / 47 * math.cos(x / 47 + k)) * side
                        back = 7 + deep / 2 + 4
                        cx, cz = side * (x + wide / 2), float(bend(x + wide / 2)) + off * back
                        self.house("street", cx, cz, wide, deep, turn + (math.pi if off < 0 else 0), wide * r.uniform(.35, .5) if r.random() < .55 else 0, **{"class": "house", "subtype": "residential"} if r.random() < .5 else {})
                        x += wide + r.uniform(5, 9)
        for x0, x1, z in ((-150, -14, -1), (14, 110, -1), (-150, -14, 1)):  # the old middle of it, by the crossing
            u = x0
            if self.main and x0 < 0 and z < 0:
                self._main_street(x0, x1, -13, -1)
                continue
            while u < x1 - 8:
                w, d = r.uniform(7, 14), r.uniform(11, 16)
                self.house("centre", u + w / 2, z * (13 + d / 2), w, d, 0 if z > 0 else math.pi)
                u += w + (0 if r.random() < .6 else r.uniform(2, 8))
        self.house("centre", 150, -24, 16, 32, **{"class": "church", "subtype": "religious"})
        for x, z, w, d, c, s in ((190, 110, 120, 26, "retail", "commercial"), (290, 110, 60, 45, "supermarket", "commercial"), (60, 40, 16, 24, "retail", "commercial"), (60, 78, 22, 14, "office", "commercial"),
                                 (90, 140, 48, 24, "warehouse", "industrial"), (200, 160, 60, 20, "school", "education")):
            self.house("edge", x, z, w, d, **{"class": c, "subtype": s}, num_floors=2 if c in ("school", "office") else None)
        for j, x in enumerate((180, 215, 250, 285)):
            self.house("edge", x, 40, 26, 13, num_floors=int(r.integers(2, 4)), **{"class": "apartments", "subtype": "residential"})
        for x in range(-330, -20, 26):  # and older, smaller houses, close together
            for z in (205, 230):
                self.house("edge", x, z, r.uniform(7.5, 11), r.uniform(8, 11), math.pi if z == 230 else 0)
        self.add("land_use", shapely.box(-340, -300, -160, -205), subtype="park", **{"class": "park"})
        self._country()
        self._furnish(30)

    def _main_street(self, x0: float, x1: float, z: float, side: int, floors: tuple = (1, 2, 2, 2, 3)):
        """The shops of an American town, however small it is: wall to wall, deep and narrow, two floors of brick or one, behind a cornice."""
        r, u = self.rng, x0
        while u < x1 - 5:
            w, d = min(float(r.uniform(6.2, 9.5)), x1 - u), float(r.uniform(17, 26))
            coat = {"facade_material": "plaster", "facade_color": str(r.choice(STUCCO))} if self.stucco and r.random() < .72 else {}
            self.house("centre", u + w / 2, z + side * d / 2, w, d, 0 if side > 0 else math.pi, num_floors=int(r.choice(floors)), **{"class": "retail", "subtype": "commercial"}, **coat)
            self.doors.append((u + w / 2, z + side * 1.0))
            u += w

    def _village(self, up):
        r = self.rng
        for x0, x1, z, side in ((-140, -6, -9, -1), (8, 140, -9, -1), (-140, -6, 9, 1), (8, 140, 9, 1)):  # along the road, some wall to wall
            u = x0
            if self.main and side < 0:
                self._main_street(-78 if x0 < 0 else x0, x1 if x0 < 0 else 48, z, side)
                continue
            while u < x1 - 8:
                if min(abs(u + 5 - q) for q in (-90, 60)) < 13:  # where a side street comes in
                    u += 4
                    continue
                w, d, gap = r.uniform(7, 13), r.uniform(7, 11), 0 if r.random() < .4 else r.uniform(2, 9)
                self.house("centre", u + w / 2, z + side * (d / 2 + r.choice([0, 0, 2.5])), w, d, 0 if side > 0 else math.pi)
                u += w + gap
        for x, z in [(x, z) for z in (-74, -46, 66, 94) for x in range(-134, 140, 19)]:
            if min(abs(x - q) for q in (0, -90, 60)) > 12.5:
                self.house("street", x + r.uniform(-3, 3), z + r.uniform(-2, 2), r.uniform(8, 14), r.uniform(7, 10), r.uniform(-.1, .1), 5 if r.random() < .3 else 0)
        self.house("centre", -28, 38, 11, 22, **{"class": "church", "subtype": "religious"})
        self.house("edge", 100, 40, 22, 13, num_floors=2, **{"class": "school", "subtype": "education"})
        self.house("edge", 170, 40, 30, 18, **{"class": "warehouse", "subtype": "industrial"})
        self.house("edge", 172, -40, 24, 12, num_floors=3, **{"class": "apartments", "subtype": "residential"})
        self._country()
        self._furnish(6)

    def _country(self):
        """Farms and cabins standing by themselves, well away from the rest."""
        r = self.rng
        for x, z in ((-300, 235), (-250, 330), (-60, 250), (-20, 325), (135, 275), (215, 320), (300, 250), (310, 335), (250, -270) if self.kind in ("country", "wild") else (250, -262)):
            self.house("country", x, z, r.uniform(8, 14), r.uniform(7, 10), r.uniform(-.6, .6), 5 if r.random() < .4 else 0, **{"class": "farm"} if r.random() < .3 else {})
            if r.random() < .75:
                self.house("country", x + 24, z + r.uniform(-8, 8), r.uniform(9, 22), r.uniform(7, 11), r.uniform(-.6, .6), **{"class": "barn", "subtype": "agricultural"} if r.random() < .7 else {"class": "shed", "subtype": "outbuilding"})
            if r.random() < .5:
                self.house("country", x - 17, z + 9, r.uniform(4, 6), r.uniform(3.5, 5), r.uniform(-.6, .6), **{"class": "hut"})

    def _trade(self, x: float, z: float, i: int):
        import shapely
        self.add("place", shapely.Point(x, z), names=dict(primary=f"kit {i}", common=None), basic_category=("restaurant", "cafe", "grocery_store", "clothing_store", "bank", "pharmacy", "hotel", "bar", "hardware_store")[i % 9], confidence=.9, operating_status="open")

    def _furnish(self, places: int):
        """Shops and services by their trade, whose names no kit keeps, and a few things by the kerb."""
        import shapely
        for i, (x, z) in enumerate(self.doors):
            self._trade(x, z, i)
        for i in range(places):
            x, z = (float(self.rng.uniform(-140, 140)), 8.0 * (1 if i % 2 else -1))
            self._trade(x, z, i)
        for x in range(-140, 141, 28):
            self.add("infrastructure", shapely.Point(x, 7), subtype="transit" if x % 5 else "pedestrian", **{"class": "street_lamp"})
        # a tree every dozen metres along some of the streets: the builder gives them the kinds that the country plants
        for z, a, b, off in ((0, -330, 320, 8.5), (-95, -330, 140, 6.5), (95, -330, 330, 6.5)) if self.kind in ("city", "town", "suburb") else ((0, -140, 140, 9),):
            for x in np.arange(a, b, 12.0):
                for side in (-1, 1):
                    if min(abs(x - q) for q in (0, 37, -37, 75, -75, 150, -150, -215, -280, 190)) > 9 and self.rng.random() < .8:
                        self.add("land", shapely.Point(float(x), z + side * off), subtype="tree", **{"class": "tree"})
        for x in (0, -75, 75):
            self.add("infrastructure", shapely.Point(x + 8, 0), subtype="pedestrian", **{"class": "crossing"})


def _cover(town: Town, g: Grid, real: np.ndarray | None, rng) -> np.ndarray:
    """What lies on the made-up ground, in WorldCover's numbers: town, gardens, a wood, a park, fields and the wild, as green and as bare as the real
    place is round there."""
    import shapely
    from . import nd as ndimage
    n = g.n
    x, z = g.centres()
    land = [WOOD, SCRUB, GRASS, FIELD, BARE, 70, 90, 95, 100]
    tally = {v: float((real == v).mean()) if real is not None else {WOOD: .4, GRASS: .4, FIELD: .2}.get(v, 0) for v in land}
    total = sum(tally.values()) or 1
    tally = {v: s / total for v, s in tally.items()}
    # the open land in patches, each kind its real share, but something of each that is there at all
    want = {v: max(s, .1) for v, s in tally.items() if s > .012 and v != 70} or {GRASS: 1}
    if WOOD in want:
        want[WOOD] = min(want[WOOD], .5)
    noise = ndimage.gaussian_filter(rng.random((n, n)), 34 / g.cell)
    order = np.argsort(np.argsort(noise.ravel())) / (n * n)
    edge, kinds = np.cumsum([want[v] for v in want]) / sum(want.values()), list(want)
    out = np.array(kinds, np.uint8)[np.searchsorted(edge, order, "left").clip(0, len(kinds) - 1)].reshape(n, n)
    houses = [f.geom for f in town.features["building"]]
    built = shapely.union_all([h.buffer(26) for h in houses]).buffer(-20)
    inside = surface.rasterize([(built, 1)], g) > 0
    core = surface.rasterize([(shapely.union_all([h.buffer(5) for h in houses] + [f.geom.buffer(4) for f in town.features["segment"] if f.props["class"] not in ("path", "track", "footway")]), 1)], g) > 0
    lawn = GRASS if tally[GRASS] + tally[FIELD] + tally[WOOD] > .25 or tally[BARE] < .4 else BARE
    out[inside] = lawn
    out[core] = TOWN if lawn == GRASS or town.kind in ("city", "town") else BARE  # a desert's hamlet stands on its own sand
    # trees in gardens and along the streets, as many as the land there can be trusted with
    much = float(np.clip(.25 + 1.2 * tally[WOOD] + .5 * tally[GRASS] + .4 * tally[FIELD], .2, 1))
    spots = rng.random((n, n)) < .012 * much * g.cell**2
    crowns = ndimage.binary_dilation(spots, iterations=int(3 / g.cell)) & (inside | (core & (np.abs(z) < 200)))
    crowns &= ~(surface.rasterize([(h.buffer(1), 1) for h in houses], g) > 0)
    out[crowns] = WOOD
    if tally[WOOD] > .004:  # a wood of its own in the corner beyond the park, and in any land a stand of trees that somebody waters
        out[(x < -120) & (z < -308) | (x > 200) & (z < -215) & (x < 318) & (z > -300)] = WOOD
    out[(np.hypot(x + 250, z + 250) < 34)] = WOOD
    if town.kind != "wild" and tally[FIELD] > .02:
        out[(z > 200) & (x > -90) & (x < 110) & ~crowns & ~inside] = FIELD
    return out


def _painted(cover: np.ndarray, real: np.ndarray | None, sat: np.ndarray | None, rng) -> np.ndarray | None:
    """The satellite's colours for made-up ground: what each kind of land really has round there, on the average, a little uneven."""
    from . import nd as ndimage
    if sat is None or real is None:
        return None
    out = np.zeros((*cover.shape, 3), np.float32)
    clear = np.isfinite(sat).all(-1) & (sat.min(-1) < .155)  # what is as blue and as bright as that is cloud, or snow, whatever it lies on
    whole = np.median(sat[clear], 0) if clear.sum() > 500 else np.array([.092, .085, .056])
    for v in np.unique(cover):
        m = (real == v) & (clear if v not in (BARE, 70) else np.isfinite(sat).all(-1))
        core = m & ndimage.binary_erosion(real == v, np.ones((3, 3)))  # a pixel at the edge of a meadow is half roof
        m = core if core.sum() > 60 else m
        own = surface.ALBEDO[surface.WC.get(int(v), surface.GRASS)]
        c = np.median(sat[m], 0) if m.sum() > 60 else own * min(.5 + .5 * float(whole.mean() / own.mean()), 1.3)
        out[cover == v] = c
    uneven = ndimage.gaussian_filter(rng.standard_normal(cover.shape), 6)
    out *= (1 + .10 * uneven / max(uneven.std(), 1e-6))[..., None]
    return ndimage.gaussian_filter(out, (2, 2, 0)).clip(.004, .9).astype(np.float32)


def _crag(g: Grid) -> np.ndarray:
    """A step in the ground at the edge of the made-up place, so that its rock is chosen, coloured and overgrown as any other's: twenty metres sheer."""
    x, z = g.centres()
    from . import nd as ndimage
    t = np.random.default_rng(8).standard_normal((g.n, g.n))
    ragged = ndimage.gaussian_filter(t, 18 / g.cell)
    d = 304 + 9 * ragged / max(ragged.std(), 1e-6) + 6 * np.sin(z / 23)
    rise = np.clip((x - d) / 7, 0, 1) * np.clip((z + 178) / 26, 0, 1) * np.clip((-108 - z) / 26, 0, 1) * np.clip((HALF - 4 - x) / 14, 0, 1)
    return (21 * rise).astype(np.float32)


def synthetic(lat: float, lon: float, kind: str = "town", month: int | None = None, log=lambda _: None):
    """A World at a real spot with a made-up town in it, as `build.gather` would hand it over: the name of the place, what covers the land, its colour
    from the satellite, its height and what lives there are real, everything else is drawn by `Town`."""
    from datetime import datetime, timedelta, timezone
    from .almanac import nature
    from .build import World, locate_names
    from .sources import dem, imagery, overture
    fr = geo.Frame(lat, lon)
    month = month or (7 if lat >= 0 else 1)
    day = datetime(2025, month, 16, 14, tzinfo=timezone.utc)
    day += timedelta(days=(2 - day.weekday()) % 7) - timedelta(hours=round(lon / 15))  # a Wednesday, two in the afternoon
    w = World(fr, day, None)
    w.grids = [Grid(HALF, 512), Grid(MID, 512), Grid(FAR, 256), Grid(4 * FAR, 128)]
    view = Grid(MID, 512)

    def one(q):
        try:
            return q()
        except (net.Unavailable, OSError) as e:
            log(f"without: {e}")
            return None
    place, cover, sat, up = net.many(one, [lambda: locate_names(fr), lambda: imagery.worldcover(fr, view), lambda: imagery.reflectance(fr, view, month, 2025), lambda: float(np.median(dem.terrarium(fr, Grid(200, 16))))], 4)
    w.place, sat = place or {}, None if sat is None else np.asarray(sat[0], np.float32)
    w.origin_elevation = max(float(up or 0), 2.0)
    rng = np.random.default_rng(int(abs(lat * 1000) + abs(lon * 1000)))
    town = Town(kind, rng, w.place.get("cc") in ("US", "CA"), _stucco(lat, lon))
    near = town.lay()
    fine = _cover(town, w.grids[0], cover, rng)
    wide = np.full((view.n, view.n), GRASS, np.uint8) if cover is None else np.where(cover == 80, GRASS, cover)
    zeros = lambda g: np.zeros((g.n, g.n), np.float32)
    w.ground = [_crag(w.grids[0]), *(zeros(g) for g in w.grids[1:])]
    sheet = Grid(MID / 2, 1024)
    w.data.update(
        towns=[], native=[np.full((g.n, g.n), 1.0 if r == 0 else 30.0, np.float32) for r, g in enumerate(w.grids)], canopy=[None, None, None], tops={}, own=[], survey=w.ground[0].copy(), lidar=None, scans=[None, None],
        sheet=dict(grid=sheet, ground=zeros(sheet), native=np.full((sheet.n, sheet.n), 30.0, np.float32)), ahead=None, near=near, mid={k: list(near[k]) if k == "segment" else [] for k in ("building", "water", "land_use", "segment")},
        peaks=[], passes=None, infrared=[None, None], covers=[fine, wide, None, None], sats=[_painted(fine, cover, sat, rng), None if sat is None else np.nan_to_num(sat, nan=.1), None, None], aerial=None, aerial_round=None, lidar_year=None,
        weather=None, air=None, toward_sun=None, records={g: nature.met(lat, lon, g, None if g == "plants" else month) for g in nature.GROUPS}, records_from="iNaturalist")
    w.credits.update(overture=overture.CREDIT, worldcover=imagery.CREDIT["worldcover"], sentinel2=imagery.CREDIT["sentinel2"], nature=nature.CREDIT)
    return w


def bake(lat: float, lon: float, kind: str = "town", month: int | None = None, out: Path | None = None, name: str | None = None, log=lambda _: None) -> dict:
    """A kit for any spot: the made-up place there, built by the real builder, written out and boiled down. With `out` the kit is saved there."""
    from . import build, bundle, views
    w = synthetic(lat, lon, kind, month, log)
    find, views.find = views.find, lambda w: []  # nobody will stand in it, and to look for where takes longer than all the houses
    try:
        build.build(w, log)
    finally:
        views.find = find
    with tempfile.TemporaryDirectory(prefix="kit-") as tmp:
        bundle.write(w, tmp, ident="kit")
        kit = harvest(Built(tmp, w.data), name, kind)
        kit["receipt"].insert(0, dict(part="kit", how="inferred", source="", detail=f"from a made-up town built at {lat:.2f}, {lon:.2f} by the same rules as every real one; what is said of here is said of there"))
        if out:
            _counted(kit, Path(tmp))
            save(kit, Path(tmp), Path(out))
    return kit


# ------------------------------------------------------------------------------------------------------------ the places, and which is nearest to where

# id, latitude, longitude, what to make there. Chosen so that every way of building that vernacular.py and facades.py know, and every kind of wild
# land, has one near by; where one is missing, add a line. A kit's first two letters are its country.
PLACES = """
is-reykjavik 64.145 -21.93 town; is-highlands 64.6 -19.0 wild; no-lofoten 68.15 13.61 country; no-oslo 59.915 10.75 city; no-sogn 61.0 6.6 country; se-stockholm 59.342 18.04 city; se-dalarna 60.75 14.9 country; fi-helsinki 60.17 24.94 city
fi-lapland 68.42 27.4 wild; dk-copenhagen 55.68 12.57 city; gl-nuuk 64.18 -51.72 country; ee-tallinn 59.437 24.745 town; lv-riga 56.965 24.135 city; gb-london 51.545 -0.115 city; gb-cotswolds 51.93 -1.72 country; gb-manchester 53.48 -2.24 city
gb-cornwall 50.21 -5.48 country; gb-edinburgh 55.95 -3.19 city; gb-highlands 57.27 -5.51 country; gb-norfolk 52.63 1.29 town; ie-dublin 53.345 -6.26 city; ie-galway 53.27 -9.05 country; fr-paris 48.857 2.352 city; fr-loire 47.41 0.69 town
fr-brittany 48.10 -4.10 country; fr-alsace 48.08 7.36 town; fr-rouen 49.441 1.093 town; fr-provence 43.53 5.45 town; fr-lyon 45.76 4.835 city; nl-amsterdam 52.37 4.89 city; be-ghent 51.05 3.72 town; de-berlin 52.52 13.405 city; de-frankfurt 50.11 8.68 city
de-bavaria 48.14 11.58 city; de-odenwald 49.65 8.85 country; at-vienna 48.21 16.37 city; at-tyrol 47.33 11.19 country; ch-valais 46.09 7.78 country; ch-oberland 46.605 7.921 country; gr-saronic 37.349 23.466 town; ch-zurich 47.37 8.54 city; pl-warsaw 52.23 21.01 city; pl-mazury 53.8 21.57 country
cz-prague 50.087 14.42 city; hu-budapest 47.50 19.05 city; it-lazio 41.90 12.48 city; it-milano 45.4642 9.19 city; it-toscana 43.468 11.043 country; it-puglia 40.79 17.24 town; it-sicilia 38.12 13.36 city; it-dolomiti 46.54 11.96 country
es-madrid 40.416 -3.703 city; es-barcelona 41.39 2.17 city; es-andalucia 36.74 -5.16 town; es-galicia 42.88 -8.54 town; es-mallorca 39.57 2.65 town; pt-lisboa 38.713 -9.14 city; pt-alentejo 38.57 -7.91 country; hr-dalmatia 43.51 16.44 town
rs-belgrade 44.81 20.46 city; al-berat 40.70 19.95 town; bg-rhodope 41.70 24.70 country; ro-bucharest 44.43 26.10 city; ro-transylvania 46.22 24.79 country; ua-kyiv 50.45 30.52 city; ua-steppe 47.9 34.0 country; gr-athens 37.98 23.73 city
gr-santorini 36.42 25.43 country; gr-crete 35.24 24.81 country; tr-istanbul 41.01 28.97 city; tr-anatolia 38.64 34.83 town; ge-tbilisi 41.692 44.80 city; am-yerevan 40.183 44.514 city; az-baku 40.377 49.853 city; uz-tashkent 41.311 69.28 city; ru-petersburg 59.932 30.345 city; ua-lviv 49.841 24.031 city; ru-moscow 55.755 37.617 city; ru-vologda 59.22 39.9 country; ru-novosibirsk 55.03 82.92 city
ru-taiga 60.5 98.0 wild; ru-yakutsk 62.03 129.73 town; ru-tundra 68.9 86.0 wild; ru-vladivostok 43.115 131.89 city; kz-almaty 43.24 76.90 city; kz-steppe 50.2 68.5 wild; uz-samarkand 39.65 66.97 town; mn-steppe 47.0 104.0 wild
mn-ulaanbaatar 47.92 106.92 city; ir-tehran 35.70 51.40 city; ir-yazd 31.90 54.37 town; iq-baghdad 33.31 44.37 city; sa-riyadh 24.69 46.70 city; sa-empty-quarter 21.0 50.0 wild; ae-dubai 25.20 55.27 city; ye-sanaa 15.355 44.21 town
il-tel-aviv 32.07 34.78 city; jo-amman 31.95 35.92 city; eg-cairo 30.095 31.245 city; eg-luxor 25.70 32.64 country; ma-marrakesh 31.63 -7.99 town; ma-casablanca 33.59 -7.61 city; dz-sahara 23.3 5.6 wild; tn-tunis 36.80 10.18 city
ml-djenne 13.905 -4.555 town; ng-lagos 6.52 3.38 city; ng-kano 12.0 8.52 city; sn-dakar 14.69 -17.45 city; gh-kumasi 6.69 -1.62 town; cd-kinshasa -4.32 15.31 city; cd-congo-forest 0.4 23.5 wild; cm-highlands 5.96 10.15 country
et-addis 9.02 38.75 city; et-highlands 11.6 38.4 country; ke-nairobi -1.2921 36.8219 city; ke-mara -1.45 35.1 wild; tz-dar -6.80 39.27 city; ug-kampala 0.315 32.58 city; so-horn 5.0 46.0 wild; ao-luanda -8.84 13.23 city
zm-miombo -13.0 28.6 country; zw-harare -17.83 31.05 town; na-namib -23.6 15.6 wild; za-johannesburg -26.20 28.04 city; za-capetown -33.93 18.42 city; za-karoo -32.25 22.6 wild; mg-antananarivo -18.91 47.53 city; mz-coast -19.83 34.84 town
kp-pyongyang 39.02 125.75 city; ec-guayaquil -2.19 -79.89 city; ec-ambato -1.245 -78.62 city; co-barranquilla 10.98 -74.80 city; us-san-jose 37.32 -121.91 city; cl-vina-del-mar -33.02 -71.55 city
cl-antofagasta -23.65 -70.395 city; pe-huancayo -12.07 -75.21 city; de-essen 51.455 7.012 city; gb-reading 51.455 -0.97 city; gb-bristol 51.455 -2.59 city; gb-newcastle 54.974 -1.613 city; gb-bradford 53.795 -1.755 city
se-goteborg 57.705 11.967 city; ke-mombasa -4.055 39.665 city; mr-nouakchott 18.085 -15.978 city; sk-bratislava 48.145 17.11 city; hr-zagreb 45.812 15.977 city; be-liege 50.64 5.572 city; md-chisinau 47.022 28.835 city
by-minsk 53.902 27.56 city; ru-rostov 47.222 39.715 city; cn-hangzhou 30.255 120.165 city; it-genova 44.408 8.934 city; np-pokhara 28.215 83.985 city; er-asmara 15.338 38.932 city; ge-batumi 41.645 41.64 city
my-johor-bahru 1.462 103.762 city; ro-cluj 46.77 23.59 city; ru-tver 56.858 35.91 city
in-delhi 28.63 77.22 city; in-mumbai 18.96 72.83 city; in-bengaluru 12.97 77.59 city; in-kolkata 22.57 88.36 city; in-kerala 9.60 76.52 country; in-jaisalmer 26.92 71.92 town; in-up 26.8 82.2 country; in-himachal 32.24 77.19 country
pk-lahore 31.56 74.33 city; pk-karachi 24.875 67.04 city; af-kabul 34.53 69.17 city; bd-dhaka 23.72 90.40 city; np-kathmandu 27.704 85.31 city; np-khumbu 27.80 86.71 wild; lk-kandy 7.29 80.63 town; mv-atoll 4.2 73.5 country; mm-bagan 21.17 94.87 country; th-bangkok 13.75 100.50 city
th-chiang-mai 18.79 98.98 town; la-mekong 18.923 102.448 country; kh-siem-reap 13.36 103.86 town; vn-hanoi 21.03 105.85 city; vn-mekong 10.05 105.77 country; my-penang 5.415 100.335 city; my-borneo 5.0 117.0 wild; sg-singapore 1.29 103.85 city
id-jakarta -6.18 106.83 city; id-bali -8.51 115.26 country; id-denpasar -8.655 115.216 city; id-sulawesi -5.14 119.43 town; ph-manila 14.59 120.98 city; pg-highlands -6.08 145.39 country; cn-beijing 39.915 116.40 city; cn-shanghai 31.23 121.47 city; cn-huizhou 29.71 118.32 town
cn-guangzhou 23.13 113.26 city; cn-chengdu 30.66 104.07 city; cn-xian 34.265 108.95 city; cn-harbin 45.77 126.63 city; cn-yunnan 26.56 100.17 country; cn-gobi 41.0 100.5 wild; cn-tibet 30.5 91.1 wild; cn-hongkong 22.28 114.16 city
tw-taipei 25.04 121.51 city; kr-seoul 37.57 126.98 city; kr-jeolla 35.05 126.99 country; jp-tokyo 35.69 139.70 city; jp-kyoto 35.0116 135.7681 city; jp-nagano 36.65 138.18 country; jp-kanazawa 36.5545 136.6440 city; jp-hokkaido 43.06 141.35 town; jp-okinawa 26.21 127.68 town
us-new-york 40.73 -73.99 city; us-boston 42.35 -71.07 city; us-vermont 44.26 -72.58 country; us-washington 38.905 -77.03 city; us-atlanta 33.76 -84.39 city; us-charleston 32.78 -79.93 town; us-miami 25.78 -80.21 city; us-new-orleans 29.95 -90.07 city
us-chicago 41.88 -87.64 city; us-iowa 41.98 -93.0 country; us-nashville 36.16 -86.78 town; us-dallas 32.79 -96.80 city; us-kansas 38.7 -98.6 country; us-flint-hills 38.64 -96.56 wild; us-nebraska 42.1 -100.6 wild; us-denver 39.74 -104.99 city; us-rockies 40.38 -105.52 country; us-montana 47.05 -109.4 wild
us-santa-fe 35.685 -105.94 town; us-phoenix 33.45 -112.07 city; us-death-valley 36.45 -116.86 wild; us-utah 38.57 -109.55 country; us-los-angeles 34.05 -118.25 city; us-san-francisco 37.78 -122.42 city; us-central-valley 36.6 -119.6 country
us-seattle 47.61 -122.33 city; us-oregon-coast 44.63 -124.05 country; us-alaska 61.22 -149.89 town; us-north-slope 69.4 -152.0 wild; us-hawaii 21.31 -157.86 city; ca-toronto 43.65 -79.38 city; ca-montreal 45.51 -73.57 city; ca-vancouver 49.28 -123.12 city
ca-prairie 51.2 -106.5 country; ca-calgary 51.05 -114.07 city; ca-shield 51.5 -88.5 wild; ca-nova-scotia 44.65 -63.58 town; ca-arctic 63.75 -68.52 country; mx-mexico-city 19.43 -99.14 city; mx-oaxaca 17.06 -96.72 town; mx-yucatan 20.97 -89.62 town
mx-sonora 29.09 -110.96 town; gt-antigua 14.56 -90.73 town; cr-san-jose 9.93 -84.08 town; cu-havana 23.135 -82.36 city; jm-kingston 17.98 -76.79 town; do-santo-domingo 18.47 -69.90 city; co-bogota 4.61 -74.07 city; co-cartagena 10.395 -75.49 town
ve-caracas 10.50 -66.91 city; ec-quito -0.175 -78.485 city; pe-lima -12.05 -77.04 city; pe-cusco -13.305 -72.115 town; pe-amazon -4.5 -74.0 wild; bo-altiplano -17.9 -67.8 wild; br-sao-paulo -23.55 -46.64 city; br-rio -22.91 -43.18 city
br-salvador -12.990 -38.475 city; br-minas -20.660 -43.786 town; br-manaus -3.12 -60.02 town; br-cerrado -13.5 -47.5 wild; br-porto-alegre -30.03 -51.22 city; ar-buenos-aires -34.61 -58.39 city; ar-pampa -36.0 -62.0 country; ar-mendoza -32.89 -68.84 town
ar-patagonia -46.5 -69.5 wild; cl-santiago -33.44 -70.65 city; cl-chiloe -42.48 -73.77 country; cl-atacama -23.2 -68.6 wild; au-sydney -33.87 151.20 city; au-melbourne -37.81 144.96 city; au-brisbane -27.47 153.02 city; au-perth -31.95 115.86 city
au-outback -24.5 133.0 wild; au-darwin -12.46 130.84 town; au-nsw-country -33.3 149.1 country; nz-auckland -36.85 174.76 city; nz-otago -45.03 168.66 country; fj-suva -18.14 178.44 town
us-ohio 39.96 -83.10 suburb; us-illinois-suburbs 41.77 -88.15 suburb; us-minnesota 44.93 -93.42 suburb; us-new-jersey 40.75 -74.30 suburb; us-massachusetts 42.38 -71.30 suburb; us-maryland 39.05 -77.10 suburb; us-carolina 35.78 -78.80 suburb
us-georgia 34.02 -84.30 suburb; us-florida 28.40 -81.40 suburb; us-texas 33.03 -96.75 suburb; us-houston 29.75 -95.65 suburb; us-missouri 38.92 -94.68 suburb; us-colorado 39.60 -104.90 suburb; us-arizona 33.34 -111.86 suburb; us-orange-county 33.70 -117.82 suburb
us-silicon-valley 37.36 -122.04 suburb; us-washington-suburbs 47.62 -122.06 suburb; us-salt-lake 40.56 -111.90 suburb; us-nevada 36.10 -115.27 suburb; ca-ontario 43.60 -79.75 suburb; ca-alberta 51.12 -114.20 suburb; ca-surrey 49.15 -122.80 suburb
gb-surrey 51.34 -0.22 suburb; gb-outer-london 51.40 -0.264 suburb; gb-midlands 52.42 -1.80 suburb; ie-dublin-suburbs 53.29 -6.33 suburb; au-sydney-suburbs -33.78 151.00 suburb; au-melbourne-suburbs -37.85 145.18 suburb; au-brisbane-suburbs -27.55 153.08 suburb; nz-suburbs -36.79 174.73 suburb
de-taunus 50.20 8.58 suburb; fr-yvelines 48.80 2.05 suburb; fr-paris-suburbs 48.793 2.499 suburb; nl-haarlemmermeer 52.31 4.69 suburb; se-suburbs 59.40 17.90 suburb; za-suburbs -26.05 28.02 suburb; it-venezia 45.4375 12.335 city; it-liguria 44.107 9.728 country; it-amalfi 40.628 14.485 country; ma-chefchaouen 35.169 -5.264 town; at-salzkammergut 47.562 13.649 country
us-tetons 43.75 -110.70 wild; us-yellowstone 44.60 -110.50 wild; us-glacier 48.70 -113.72 wild; us-yosemite 37.74 -119.58 wild; us-zion 37.25 -112.95 wild; us-grand-canyon 36.06 -112.13 wild; us-sonoran 32.25 -111.15 wild; us-mojave 33.90 -116.10 wild
us-big-sur 36.27 -121.80 wild; us-redwoods 41.30 -124.02 wild; us-olympic 47.85 -123.90 wild; us-cascades 46.80 -121.75 wild; us-smokies 35.60 -83.50 wild; us-badlands 43.85 -102.30 wild; us-everglades 25.40 -80.85 wild; us-ozarks 36.00 -93.30 wild
sj-longyearbyen 78.223 15.627 country; ru-norilsk 69.350 88.201 city; aq-mcmurdo -77.846 166.676 country; np-everest 28.004 86.857 wild; ma-merzouga 31.10 -3.98 wild; cl-rapa-nui -27.15 -109.43 country; ar-ushuaia -54.807 -68.307 town
mx-tijuana 32.532 -117.037 city; ca-whitehorse 60.721 -135.057 town; ru-khabarovsk 48.48 135.07 city; it-napoli 40.852 14.268 city; za-durban -29.86 31.02 city; na-windhoek -22.561 17.066 town; us-marfa 30.309 -104.021 town; us-juneau 58.30 -134.42 town
us-levittown 40.726 -73.514 suburb; us-asheville 35.595 -82.551 town; us-spokane 47.66 -117.42 town; us-san-diego-suburbs 32.83 -117.13 suburb
us-great-basin 39.30 -117.00 wild; us-idaho 44.00 -114.80 wild; us-guadalupe 29.25 -103.30 wild; us-denali 63.50 -150.20 wild; us-kauai 22.15 -159.62 wild; us-hawaii-island 19.42 -155.25 wild; ca-banff 51.42 -116.20 wild; ca-newfoundland 49.60 -57.75 wild
mx-baja 28.50 -113.60 wild; ar-chalten -49.30 -72.95 wild; ar-iguazu -25.68 -54.45 wild; pe-machu-picchu -13.16 -72.54 wild; pe-cordillera -9.05 -77.60 wild; br-chapada -12.60 -41.45 wild; br-pantanal -17.50 -57.00 wild; co-cocora 4.64 -75.48 wild
cl-lakes -41.10 -72.40 wild; is-south 63.55 -19.40 wild; no-geiranger 62.10 7.10 wild; gb-lakes 54.45 -3.10 wild; gb-skye 57.40 -6.25 wild; ie-kerry 51.98 -9.75 wild; es-pirineos 42.65 0.05 wild; es-canarias 28.25 -16.60 wild; pt-madeira 32.75 -17.00 wild
pt-acores 37.80 -25.50 wild; fr-corse 42.10 9.05 wild; fr-camargue 43.50 4.50 wild; ch-berner-oberland 46.58 7.95 wild; hr-plitvice 44.88 15.61 wild; gr-meteora 39.72 21.63 wild; no-finnmark 70.60 25.60 wild; ma-atlas 31.10 -7.90 wild; jo-wadi-rum 29.58 35.42 wild
tz-serengeti -2.40 34.85 wild; tz-kilimanjaro -3.10 37.36 wild; za-kruger -24.40 31.50 wild; za-drakensberg -28.75 28.90 wild; bw-okavango -19.30 22.80 wild; zm-victoria-falls -17.92 25.86 wild; mg-baobabs -20.25 44.42 wild; rw-volcanoes -1.48 29.50 wild
in-ladakh 34.15 77.55 wild; in-ghats 10.10 77.10 wild; cn-zhangjiajie 29.33 110.45 wild; cn-guilin 24.90 110.50 wild; cn-jiuzhaigou 33.20 103.90 wild; vn-halong 20.90 107.05 wild; jp-fuji 35.40 138.75 wild; jp-yakushima 30.33 130.52 wild; kg-tian-shan 42.20 78.20 wild
au-ocean-road -38.66 143.10 wild; au-blue-mountains -33.72 150.31 wild; au-daintree -16.17 145.42 wild; au-tasmania -41.65 145.95 wild; au-kimberley -16.00 126.00 wild; nz-fiordland -44.67 167.93 wild; nz-tongariro -39.20 175.60 wild; nz-tekapo -43.95 170.45 wild
jp-hiroshima 34.400 132.450 city; us-indianapolis 39.768 -86.158 city; vn-ho-chi-minh-city 10.823 106.630 city; dz-algiers 36.732 3.087 city; us-san-diego 32.716 -117.165 city; de-koeln 50.933 6.950 suburb; de-hamburg 53.551 9.993 city
ru-saratov 51.540 45.990 city; ci-abidjan 5.354 -4.002 city; mm-yangon 16.805 96.156 city; br-fortaleza -3.717 -38.543 city; ph-davao 7.073 125.613 city; in-nagpur 21.146 79.085 city; br-brasilia -15.780 -47.930 city
gb-birmingham 52.481 -1.900 city; us-fresno 36.748 -119.772 suburb; cn-jinan 36.668 116.997 city; so-mogadishu 2.037 45.344 city; bf-ouagadougou 12.366 -1.534 city; gn-conakry 9.538 -13.677 city; bo-santa-cruz-de-la-sierra -17.786 -63.181 city
us-sacramento 38.565 -121.47 city; us-buffalo 42.886 -78.878 city; jp-osaka 34.694 135.501 city; id-medan 3.583 98.667 city; sd-khartoum 15.552 32.532 city; mx-leon 21.122 -101.683 city; br-belem -1.456 -48.504 city
us-omaha 41.256 -95.940 city; cd-mbuji-mayi -6.136 23.590 city; ly-tripoli 32.887 13.187 city; ru-krasnodar 45.045 38.982 city; us-virginia-beach 36.853 -75.978 city; ca-montreal-suburb 45.509 -73.588 suburb; tr-gaziantep 37.059 37.383 city
br-recife -8.054 -34.881 city; ir-isfahan-city 32.652 51.675 city; cm-douala 4.048 9.704 city; ht-port-au-prince 18.543 -72.339 city; mx-monterrey 25.684 -100.317 city; in-sholapur 17.672 75.910 city; us-oklahoma-city 35.468 -97.516 city
de-bremen 53.076 8.807 suburb; ru-chelny 55.737 52.420 city; by-homyel 52.434 30.975 city; hn-tegucigalpa 14.082 -87.207 city; us-memphis 35.087 -90.057 city; us-tri-cities 46.245 -119.196 city; zm-lusaka -15.407 28.287 city
py-asuncion -25.286 -57.647 city; td-ndjamena 12.107 15.044 city; us-stamford 41.053 -73.539 suburb; us-the-woodlands 30.158 -95.489 city; sy-damascus 33.510 36.291 city; my-kuala-lumpur 3.141 101.687 city; om-muscat 23.584 58.408 city
cn-urumqi 43.801 87.600 city; us-detroit 42.331 -83.046 city; de-duesseldorf 51.223 6.779 city; ng-okene 7.551 6.236 city; es-las-palmas 28.102 -15.416 city; us-norfolk 36.847 -76.285 suburb; us-providence 41.824 -71.413 city
us-brooklyn-south 40.591 -73.945 suburb; us-high-point 35.956 -80.005 city; in-ahmedabad 23.026 72.587 city; sa-jeddah 21.490 39.186 city; id-surabaya -7.249 112.751 city; br-curitiba -25.428 -49.273 city; kr-changwon 35.228 128.681 city
ua-donetsk 48.023 37.802 city; nl-rotterdam 51.922 4.479 city; ca-winnipeg 49.884 -97.147 city; cn-wuhan 30.583 114.267 city; ru-yekaterinburg 56.857 60.615 city; ru-tomsk 56.500 84.982 city; gb-manchester-suburb 53.481 -2.237 suburb
jp-kumamoto 32.806 130.692 city; in-bokaro 23.669 86.152 city; us-minneapolis 44.980 -93.264 city; fi-tampere 61.499 23.787 city; pk-rawalpindi 33.597 73.048 city; us-philadelphia 39.952 -75.164 city; tr-izmir 38.413 27.138 city
"""


def places() -> list[tuple[str, float, float, str]]:
    return [(n, float(a), float(b), k) for n, a, b, k in (q.split() for line in PLACES.strip().splitlines() for q in line.split(";") if q.strip())]


def old_towns() -> list[tuple[str, float, float, str]]:
    """The kits of single old towns (oldtowns.py), which count only inside their circles."""
    from . import oldtowns
    have = {q[0] for q in places()}
    return [(q.kit, *q.spots[0][:2], q.kind) for q in oldtowns.TOWNS if q.kit not in have]


STATES = dict(zip("ALA ASK ARI ARK CAL COL CNT DEL WDC FLA GEO HAW IDA ILL INI IOW KAN KTY LOU MAI MRY MAS MIC MIN MSI MSO MNT NEB NEV NWH NWJ NWM NWY NCA NDA OHI OKL ORE PEN RHO SCA SDA TEN TEX UTA VER VRG WAS WVA WIS WYO".split(),
                  "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split()))  # the botanists' names for them


def _habit(cc: str | None, rc: str | None, lat: float, lon: float, high: float = 0) -> tuple[str, str]:
    """How houses are built there, by the builder's own tables: the country's kind of street, and the region with houses of its own."""
    from . import vernacular
    if cc == "GR" and rc is None and 36.2 < lat < 37.8 and 24.2 < lon < 26.1:
        rc = "L"  # the Cyclades: nobody tells a cell of the index its region
    place = dict(cc=cc, rc=rc)
    home = vernacular.local(place, lat, lon)
    return fa.region(place, lat, lon, high), home.name if home else ""


STEP = .25  # degrees a cell of the index


# what a table of the index is for, and how many kilometres farther off a kit of each kind is counted for it
FOR = {
    "cells": dict(city=0, town=0, suburb=0, country=0, wild=0),  # what grows there and what the ground is
    "city": dict(city=0, town=120, suburb=1500, country=1500, wild=9e3),  # how they build and live: where houses stand thick,
    "suburb": dict(city=900, town=300, suburb=0, country=700, wild=9e3),  # where each has its garden,
    "country": dict(city=1500, town=500, suburb=700, country=0, wild=2e3),  # and out among the fields
}


def stamp(out: Path) -> str:
    """Changes whenever a file of the kits' library does: browsers keep those for long, and must not mix two states of it."""
    h = hashlib.sha256()
    for f in sorted((Path(out) / "lib").iterdir()):
        h.update(f.name.encode() + hashlib.sha256(f.read_bytes()).digest())
    return h.hexdigest()[:8]


def halves(out: Path) -> dict:
    """Every large picture of the kits' library once more at half its size, in `out`/half, for phones and slow lines: a quarter of the bytes. The page draws them as
    large as the whole ones (viewer/src/load.ts), so nothing else has to know. For the index: `whole`, the pictures that have no half."""
    from . import library
    lib, half, whole = Path(out) / "lib", Path(out) / "half", []
    half.mkdir(exist_ok=True)
    for f in sorted(lib.glob("*.webp")):
        to = half / f.name
        if f.stat().st_size < library.LARGE:
            whole.append(f.name)
        elif (not to.is_file() or to.stat().st_mtime < f.stat().st_mtime) and not library.halve(f, to):
            whole.append(f.name)
    for f in half.iterdir():  # what the library has no more
        if not (lib / f.name).is_file():
            f.unlink()
    return dict(whole=whole)


def reindex(out: Path) -> None:
    """After pictures were added to a finished library: their halves, and what the index says of them. (A picture with neither a half nor a word in `whole` is a 404
    on every phone, and Lisbon's cobbles ended the whole draft that way.)"""
    f = Path(out) / "kits" / "index.json"
    if f.is_file():
        f.write_text(json.dumps(json.loads(f.read_text()) | dict(lib=stamp(out), crowds=crush.said(), hues=json.loads(hues.FILE.read_text())) | halves(out), separators=(",", ":"), ensure_ascii=False))


def index(out: Path) -> dict:
    """kits/index.json: every kit, and for each quarter degree of the Earth the number of the one that is most like it, in four tables (`FOR`), asked where its largest town
    lies: a town in a basin has nothing of the mountains round it. A row of
    cells runs from 180 W to 180 E, rows from the north pole down, each written as kit, how many cells, kit, how many cells and so on. `old`: circles round single old
    towns, which come before all of them: kit, latitude, longitude, kilometres, and a 1 for the middle of a big city that is not old. `most`: the files that at least half of the kits
    name, which a page may fetch before anybody has chosen a place."""
    from . import folk, oldtowns
    from .bundle import zone
    from .sources import ecoregions, natives, towns
    held, used = [], Counter()
    for p in sorted((Path(out) / "kits").glob("*.json")):
        if p.name != "index.json":
            text = p.read_text()
            k = json.loads(text)
            used.update(set(re.findall(r'"([\w-]+(?:\.[\w-]+)*\.(?:gzb|webp))"', text)))
            held.append({q: k.get(q) for q in ("id", "at", "cc", "rc", "eco", "biome", "kind", "month")} | dict(tz=str(zone(*k["at"]))))
    if not held:
        return {}
    names, realm = ecoregions.regions(), []
    high = {k["id"]: 1000 if k["cc"] == "US" and (k["rc"] or "")[-2:] in fa.MOUNTAIN or "Alps" in names[k["eco"]].name else 0 for k in held}
    habits = [_habit(k["cc"], k["rc"], *k["at"], high[k["id"]]) for k in held]
    la, lo = (np.radians([k["at"][i] for k in held]) for i in (0, 1))
    eco, biome = np.array([k["eco"] for k in held]), np.array([k["biome"] for k in held])
    realm, wild, cc = np.array([names[e].realm for e in eco]), np.array([k["kind"] == "wild" for k in held]), np.array([k["cc"] or "" for k in held])
    street, own = np.array([h[0] for h in habits]), np.array([h[1] for h in habits])
    apart = {q[0] for q in old_towns()}
    far = {t: np.array([q[k["kind"]] + 1e6 * (k["id"] in apart) for k in held], float) for t, q in FOR.items()}
    number = {r: i for i, r in enumerate(names)}
    tables: dict[str, list] = {t: [] for t in FOR}
    settled = {}
    for q in reversed(towns.towns()):  # the largest last, to stay
        settled[int((90 - q.lat) / STEP), int((q.lon + 180) / STEP)] = q
    for i in range(int(180 / STEP)):
        rows: dict[str, list] = {t: [] for t in FOR}
        for j in range(int(360 / STEP)):
            town = settled.get((i, j))
            lat, lon = town[:2] if town else (90 - (i + .5) * STEP, -180 + (j + .5) * STEP)
            r, off = _land(lat, lon)
            if r is None:  # open sea: whatever its neighbour is
                for t in FOR:
                    rows[t].append(-1)
                continue
            c = town.cc if town else folk.country(lat, lon) or ""
            state = (town.state if town else next((STATES[q] for q in natives.lands(lat, lon) if q in STATES), None)) if c == "US" else None
            h = _habit(c, f"US-{state}" if state else None, lat, lon, 1000 if state in fa.MOUNTAIN or "Alps" in r.name else 0)
            a, b = math.radians(lat), math.radians(lon)
            km = 6371 * np.arccos(np.clip(np.sin(la) * math.sin(a) + np.cos(la) * math.cos(a) * np.cos(lo - b), -1, 1))
            # how unlike each kit is, in kilometres: another country is worth so many, another kind of land so many more; next door, neither says as much
            near = np.clip(km / 160, .15, 1)
            people = km + near * (1500 * (cc != c) + 900 * (street != h[0]) + 700 * (own != h[1]))
            rows["cells"].append(int((km + near * (150 * (cc != c) + 150 * (eco != number[r]) + 900 * (biome != r.biome) + 700 * (realm != r.realm)) + 150 * wild + far["cells"]).argmin()))
            for t in list(FOR)[1:]:
                rows[t].append(int((people + far[t]).argmin()))
        for t in FOR:
            tables[t].append(rows[t])
    # a suburb drawn after a place is that place's own, though the largest town in its quarter of a degree may be built otherwise: Levittown beside Hempstead
    for i, k in sorted(enumerate(held), key=lambda q: -q[1]["at"][0]):
        a, b = int((90 - k["at"][0]) / STEP), int((k["at"][1] + 180) / STEP)
        if k["kind"] == "suburb" and k["id"] not in apart and habits[i][1] and (now := tables["suburb"][a][b]) >= 0 and held[now]["cc"] == k["cc"] and habits[now][1] != habits[i][1]:
            tables["suburb"][a][b] = i
    from . import nd as ndimage
    row = {k["id"]: i for i, k in enumerate(held)}
    old = [[row[q.kit], *spot, *([1] if q.core else [])] for q in oldtowns.TOWNS if q.kit in row for spot in q.spots]
    doc = dict(kits=held, old=old, crowds=crush.said(), lib=stamp(out), hues=json.loads(hues.FILE.read_text()), most=[n for n, k in used.most_common() if 2 * k >= len(held)]) | halves(out)
    for t, q in tables.items():
        a = np.array(q)
        a = a[tuple(ndimage.distance_transform_edt(a < 0, return_distances=False, return_indices=True))]
        runs = []
        for row in a:
            cut = np.concatenate([[0], np.flatnonzero(np.diff(row)) + 1, [len(row)]])
            runs.append([int(v) for s, e in zip(cut, cut[1:]) for v in (row[s], e - s)])
        doc[t] = dict(step=STEP, north=90, west=-180, rows=runs)
    (Path(out) / "kits" / "index.json").write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False))
    return doc


def _land(lat: float, lon: float):
    """The ecoregion of a cell, or None where there is only water: its middle and four spots round it are asked."""
    from .sources import ecoregions
    cell, ny, nx, starts, to, names = ecoregions._map()
    for a, b in ((0, 0), (.15, .15), (-.15, .15), (.15, -.15), (-.15, -.15)):
        r, c = int(np.clip((90 - lat - a) / cell, 0, ny - 1)), int((lon + b + 180) / cell) % nx
        i = int(np.searchsorted(starts, r * nx + c, "right")) - 1
        if i >= 0 and to[i] > 0:
            return names[to[i] - 1], 0.0
    return None, 0.0


def find(doc: dict, lat: float, lon: float, table: str = "cells") -> dict:
    """What a browser does with one table of the index, for whoever wants to see it here."""
    if table != "cells":
        for k, la, lo, km, *_ in doc.get("old", ()):
            if math.hypot(la - lat, (lo - lon) * math.cos(math.radians(lat))) * 111.2 < km:
                return doc["kits"][k]
    c = doc[table]
    row = c["rows"][min(int((c["north"] - lat) / c["step"]), len(c["rows"]) - 1)]
    j = int((lon - c["west"]) % 360 / c["step"])
    for k, n in zip(row[::2], row[1::2]):
        j -= n
        if j < 0:
            return doc["kits"][k]
    return doc["kits"][row[-2]]


# ------------------------------------------------------------------------------------------------------------ the commands

def _one(job) -> tuple[str, float, str]:
    import time
    name, lat, lon, kind, month, out = job
    t = time.time()
    try:
        kit = bake(lat, lon, kind, month, out, name)
        return name or kit["id"], time.time() - t, ""
    except Exception as e:  # one place that cannot be made must not stop the others
        import traceback
        return name, time.time() - t, "".join(traceback.format_exception(e)[-3:])


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="photocopy.kits", description="Kits for the website's drafts.")
    ap.add_argument("do", choices=("bake", "harvest", "all", "index", "streets", "renew", "air"))
    ap.add_argument("world", nargs="?", type=Path)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--at", action="append", default=[], help="LAT,LON")
    ap.add_argument("--kind", default="town", choices=("city", "town", "suburb", "country", "wild"))
    ap.add_argument("--id")
    ap.add_argument("--month", type=int, help="1 to 12; else July in the north and January in the south")
    ap.add_argument("--jobs", type=int, default=1)
    ap.add_argument("--missing", action="store_true", help="with all: only those that are not there yet")
    ap.add_argument("--only", help="with all: only ids with this in them, or just the ids of a list with commas")
    a = ap.parse_args(argv)
    if a.do == "streets":  # tell finished kits again how their country lays its streets
        for f in sorted((a.out / "kits").glob("*.json")):
            if f.name != "index.json":
                kit = json.loads(f.read_text())
                streets(kit, a.out / "lib")
                f.write_text(json.dumps(kit, separators=(",", ":"), ensure_ascii=False))
        reindex(a.out)
        return 0
    if a.do == "air":  # the haze and the cloud of a fair day there
        from . import kitsky
        return 0 if kitsky.tell(a.out) else 1
    if a.do == "renew":  # after the library or the colours of walls were made again; an afternoon's baking is not needed for that
        for f in sorted((a.out / "kits").glob("*.json")):
            if f.name != "index.json":
                kit = json.loads(f.read_text())
                renew(kit, a.out / "lib")
                f.write_text(json.dumps(kit, separators=(",", ":"), ensure_ascii=False))
        reindex(a.out)
        return 0
    if a.do == "harvest":
        kit = harvest(a.world, a.id)
        print(save(kit, a.world, a.out))
        return 0
    jobs = [(a.id, *map(float, q.split(",")), a.kind, a.month, a.out) for q in a.at] if a.do == "bake" else []
    if a.do == "all":
        jobs = [(*q, a.month, a.out) for q in places() + old_towns() if (not a.only or (q[0] in a.only.split(",") if "," in a.only else a.only in q[0])) and not (a.missing and (a.out / "kits" / f"{q[0]}.json").is_file())]
    bad = 0
    if jobs:
        from concurrent.futures import ProcessPoolExecutor
        import multiprocessing as mp
        go = map(_one, jobs) if a.jobs < 2 else (ex := ProcessPoolExecutor(a.jobs, mp.get_context("spawn"), max_tasks_per_child=12)).map(_one, jobs)
        for n, (name, took, wrong) in enumerate(go, 1):
            bad += bool(wrong)
            print(f"{n}/{len(jobs)} {name} {took:.0f} s {wrong}", flush=True)
    if a.do in ("all", "index"):
        doc = index(a.out)
        print(f"{len(doc.get('kits', []))} kits in the index")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
