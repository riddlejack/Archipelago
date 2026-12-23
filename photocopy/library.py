"""The library of finished plants (photocopy/library/, made by library/make): what is in it, which of it belongs in a place,
and which tree of a world wears which.

A world picks trees by what really grows there (flora.py), first by outline (trees.species) and here by name. A species with
an entry of its own gets it. One without is planted as its nearest kin, by the patterns each entry lists; and where there is
no kin either, the viewer grows it from its outline, as it did for all of them once.
"""

from __future__ import annotations

import functools
import json
import re
from fnmatch import fnmatchcase
from pathlib import Path

import numpy as np

from . import flora, trees

HOME = Path(__file__).with_name("library")
PARTS = dict(shape=".bin.gz", image=".webp", facts=".n.webp")
MOST, LEAST = 12, .012  # species a world may hold, and the least share of what is in sight that earns one its place
SAPLING = 4.0  # what is lower keeps the outline it has: a grown tree made that small would have leaves like a moss


# What people plant where nothing by that outline grows of itself: along streets above all (kerbside.py says which outline, by
# country), in parks and gardens too. An outline's species with their shares, and the latitudes and longitudes each is planted at.
WORLD, AMERICAS, EAST, INDIA = (-180, 180), (-170, -30), (95, 150), (60, 95)
PLANTED = dict(
    plane=[("Platanus x hispanica", 1, 0, 60, WORLD)],
    lime=[("Tilia x europaea", 1, 0, 70, WORLD)],
    locust=[("Gleditsia triacanthos", .9, 28, 60, WORLD), ("Robinia pseudoacacia", .4, 28, 60, WORLD), ("Fraxinus pennsylvanica", .3, 30, 60, AMERICAS), ("Fraxinus excelsior", .3, 36, 65, (-12, 60)), ("Azadirachta indica", 1, 0, 28, WORLD), ("Vachellia tortilis", .3, 0, 32, (-20, 60))],
    cherry=[("Prunus x yedoensis", 1, 24, 70, WORLD), ("Handroanthus heptaphyllus", 1, 0, 24, WORLD)],
    jacaranda=[("Jacaranda mimosifolia", 1, 14, 45, WORLD), ("Jacaranda mimosifolia", .2, 0, 14, WORLD), ("Samanea saman", .6, 0, 21, WORLD), ("Delonix regia", .5, 0, 27, WORLD)],
    fig=[("Ficus microcarpa", 1, 0, 38, WORLD), ("Camphora officinarum", 2.5, 22, 38, EAST), ("Magnolia grandiflora", 1.2, 27, 40, AMERICAS), ("Quercus ilex", 1, 36, 60, (-12, 45)), ("Ficus religiosa", 1.2, 0, 30, INDIA), ("Mangifera indica", .5, 0, 24, WORLD)],
    orange=[("Citrus x aurantium", 1, 0, 45, WORLD)],
    ginkgo=[("Ginkgo biloba", 1, 0, 60, WORLD)],
    elm=[("Zelkova serrata", 1, 24, 60, EAST), ("Zelkova serrata", .4, 24, 60, WORLD), ("Ulmus americana", .8, 28, 60, AMERICAS), ("Ulmus minor", .8, 28, 65, (-12, 60)), ("Ulmus parvifolia", .4, 0, 60, WORLD)],
    oak=[("Acer platanoides", 1, 38, 70, WORLD), ("Quercus robur", .5, 42, 70, (-12, 60)), ("Quercus rubra", .8, 34, 55, AMERICAS), ("Quercus virginiana", 2, 0, 34, AMERICAS)],
    cottonwood=[("Populus nigra", 1, 0, 70, WORLD)], aspen=[("Betula pendula", 1, 30, 75, WORLD)], cypress=[("Cupressus sempervirens", 1, 0, 60, WORLD)],
    spruce=[("Picea abies", 1, 38, 75, WORLD), ("Cedrus deodara", 1, 0, 44, WORLD)], pine=[("Pinus sylvestris", 1, 40, 75, WORLD), ("Pinus halepensis", 1, 0, 40, WORLD)], umbrella=[("Pinus pinea", 1, 0, 60, WORLD)],
    olive=[("Olea europaea", 1, 0, 60, WORLD)], eucalyptus=[("Eucalyptus globulus", 1, 0, 60, WORLD), ("Eucalyptus camaldulensis", 1, 0, 40, WORLD)], tropical=[("Terminalia catappa", 1, 0, 35, WORLD), ("Mangifera indica", .7, 0, 30, WORLD)],
    palm=[("Phoenix canariensis", .6, 25, 50, WORLD), ("Washingtonia robusta", .8, 22, 42, WORLD), ("Phoenix dactylifera", 1, 15, 36, (-20, 75)), ("Sabal palmetto", 1.5, 24, 34, (-98, -60)), ("Cocos nucifera", 1.2, 0, 22, WORLD), ("Roystonea regia", .8, 0, 27, WORLD)],
)


def planted(look: str, lat: float, lon: float) -> dict[str, float]:
    """The species people plant of an outline at a place, in shares."""
    rows = PLANTED.get(look, [])
    here = [(n, s) for n, s, lo, hi, (west, east) in rows if lo <= abs(lat) < hi and west <= lon <= east] or [r[:2] for r in rows]
    out: dict[str, float] = {}
    for n, s in here:
        out[n] = out.get(n, 0) + s / sum(s for _, s in here)
    return out


@functools.lru_cache(1)
def assets() -> dict[str, dict]:
    f = HOME / "index.json"
    return json.loads(f.read_text(encoding="utf-8"))["assets"] if f.is_file() else {}


@functools.lru_cache(None)
def stand_in(latin: str) -> tuple[str, bool] | None:
    """The entry for a species by its Latin name, and whether it is the very species; None if nothing here is like it."""
    for k, a in assets().items():
        if a["latin"] == latin:
            return k, True
    kin = [(len(p.replace("*", "")), k) for k, a in assets().items() for p in a["for"] if fnmatchcase(latin, p)]
    return (max(kin)[1], False) if kin else None


def files(ident: str) -> dict[str, Path]:
    return {k: HOME / f"{ident}{end}" for k, end in PARTS.items()}


def belongs(lat: float, lon: float, elev: float = 0.0) -> list[dict]:
    """The trees of a place by share, with the entry each is planted as: for `photocopy library LAT,LON` and for anyone else's program."""
    out: dict[str, dict] = {}
    for where, T in ((k, v) for k, v in flora.trees(flora.at(lat, lon), elev).items() if k in ("land", "river", "town")):
        for t, share in T:
            row = out.setdefault(t.latin, dict(name=re.sub("^planted ", "", t.name), latin=t.latin, look=t.look, land=0.0, river=0.0, town=0.0))
            row[where] = round(row[where] + share, 4)
    for row in out.values():
        got = stand_in(row["latin"])
        row["asset"], row["exact"] = got or (None, False)
    return sorted(out.values(), key=lambda r: -max(r["land"], r["river"], r["town"]))


def cast(T: np.ndarray, kind: np.ndarray, place: flora.Place, elev: np.ndarray, river: np.ndarray, town: np.ndarray, rng) -> tuple[np.ndarray, list[str], dict[str, float]]:
    """An entry for each tree (rows of x, z, height, and crown radius if known) whose outline is chosen: a number into the list that comes with it, -1 for
    none; and the share of trees by Latin name. Like stands with like, as in a wood."""
    out, tally = np.full(len(T), -1), {}
    if not len(T) or not assets():
        return out, [], tally
    every, names = np.full(len(T), -1), []
    number: dict[str, int] = {}
    band = np.rint(np.asarray(elev) / 100).astype(int)
    for b in np.unique(band):
        F = flora.trees(place, b * 100.0)
        for look in np.unique(kind[band == b]):
            i = np.nonzero((band == b) & (kind == look) & (T[:, 2] >= SAPLING))[0]
            here = {}
            for q, p in enumerate(("land", "river", "town")):
                for t, share in F[p]:
                    if trees.NAMES.index(t.look) == look:
                        here.setdefault(t.latin, [0, 0, 0])[q] += share
            if not here:
                here = {n: [share] * 3 for n, share in planted(trees.NAMES[look], place.lat, place.lon).items()}
            if not len(i) or not here:
                continue
            S = np.array(list(here.values()))
            r, c = river[i, None], town[i, None]
            w = S[:, 0] * (1 - r) * (1 - c) + S[:, 1] * r * (1 - .5 * c) + S[:, 2] * c * (1 - .5 * r) + 1e-6 * S.max(1)
            slim = np.log(np.maximum(T[i, 3], .1) / T[i, 2]) if T.shape[1] > 3 else None
            for q, t in enumerate(here):
                w[:, q] *= np.exp(1.6 * _patch(T[i, 0], T[i, 1], t))
                got = stand_in(t)
                if got and slim is not None:  # the slender ones where slender crowns were measured, and no species more of all than its share
                    fit = np.exp(-.5 * ((slim - np.log(_slim(got[0]))) / .5) ** 2) + .05
                    w[:, q] *= fit / fit.mean()
            c = np.cumsum(w, 1)
            pick = np.argmax(c > rng.random((len(i), 1)) * c[:, -1:], 1)
            for q, t in enumerate(here):
                every[i[pick == q]] = number.setdefault(t, len(number))
    names = list(number)
    # what is near counts for more: it is what will be looked at
    sight = 1 / (1 + (np.hypot(T[:, 0], T[:, 1]) / 150) ** 1.5)
    seen = np.bincount(every + 1, sight, len(names) + 1)[1:]
    tally = {names[q]: float(seen[q] / max(sight.sum(), 1e-9)) for q in np.argsort(-seen)}
    much: dict[str, float] = {}
    for latin, s in tally.items():
        got = stand_in(latin)
        if got:
            much[got[0]] = much.get(got[0], 0) + s
    held = [k for k in sorted(much, key=lambda k: -much[k]) if much[k] >= LEAST][:MOST]
    for q, latin in enumerate(names):
        got = stand_in(latin)
        if got and got[0] in held:
            out[every == q] = held.index(got[0])
        elif got:  # too few to fetch a file for: they go as the most like them of what is held already
            like = [k for k in held if assets()[k]["look"] == assets()[got[0]]["look"]]
            if like:
                out[every == q] = held.index(like[0])
    return out, held, tally


def _slim(ident: str) -> float:
    """The crown's radius as a share of the height."""
    a = assets()[ident]
    return a["r"] / a["h"]


def grown(T: np.ndarray, cast: np.ndarray, held: list[str], near: np.ndarray, rng) -> tuple[np.ndarray, np.ndarray]:
    """The near trees (rows of x, z, height, crown radius) as wide as their species grow, for a slender one pulled wide is another
    tree. Where one leaves much of the measured crown open, a few of its kind share it. The rows, and which old row each comes from."""
    T, own = np.array(T, np.float32), np.array([_slim(k) for k in held] + [1.0])[cast]
    i = np.nonzero(near & (cast >= 0))[0]
    if not len(i):
        return T, np.arange(len(T))
    wide = T[i, 3] / (T[i, 2] * own[i])
    n = np.where(T[i, 2] > 5, np.clip(np.rint((wide / 1.15) ** 2), 1, 4), 1).astype(int)
    j = np.repeat(i, n - 1)
    a, q = rng.random(len(j)) * 2 * np.pi, T[j, 3] * np.sqrt(rng.uniform(.25, 1, len(j)))
    h = T[j, 2] * rng.uniform(.68, 1, len(j))
    more = np.column_stack([T[j, 0] + np.cos(a) * q, T[j, 1] + np.sin(a) * q, h, h * own[j] * rng.uniform(.9, 1.2, len(j))])
    T[i, 3] = T[i, 2] * own[i] * np.clip(wide, .74, 1.25)
    return np.vstack([T, more]).astype(np.float32), np.concatenate([np.arange(len(T)), j])


def _patch(x: np.ndarray, z: np.ndarray, name: str) -> np.ndarray:
    """A smooth field, a different one for each name: about -1 to 1, changing over some tens of metres."""
    r = np.random.default_rng(sum(ord(c) * 31**(i % 5) for i, c in enumerate(name)))
    out = np.zeros(len(x))
    for size, amp in ((32, .6), (110, .5), (450, .4)):
        for _ in range(4):
            a, p, q = r.uniform(0, 6.283), r.uniform(0, 6.283), r.uniform(.6, 1.6)
            out += amp * np.sin((x * np.cos(a) + z * np.sin(a)) / size * q * 2.5 + p) / 1.5
    return out


LEAFY = ("shrub", "broadshrub", "sclero", "broad")  # the outlines of low plants (flora_plants.py) that twigs can be put on; the rest are drawn as what they are


@functools.lru_cache(1)
def brush() -> dict[str, dict]:
    """The shrubs: made by library/make/brush.py."""
    f = HOME / "brush" / "brush.json"
    return json.loads(f.read_text(encoding="utf-8"))["assets"] if f.is_file() else {}


@functools.lru_cache(None)
def twigs(latin: str, form: str) -> str | None:
    """Whose twigs a low plant wears: its own, its nearest kin's, or None if its outline isn't a leafy bush's or nothing here is like it."""
    if form not in LEAFY:
        return None
    kin = [(99 if a["latin"] == latin else len(p.replace("*", "")), k) for k, a in brush().items() for p in (a["latin"], *a["for"]) if fnmatchcase(latin, p)]
    return max(kin)[1] if kin else None


def lend_twigs(held: list[str], out: Path) -> tuple[dict[str, dict], int]:
    """The same for shrubs as `lend` does for trees: what the viewer is to know of each entry by its name, and how many bytes were copied."""
    rows, size = {}, 0
    for ident in dict.fromkeys(held):
        a, raw = brush()[ident], (HOME / "brush" / f"{ident}.webp").read_bytes()
        (Path(out) / f"brush_{ident}.webp").write_bytes(raw)
        size += len(raw)
        rows[ident] = dict(file=f"brush_{ident}.webp", look=a["look"], **(dict(bloom=a["bloom"]) if "bloom" in a else {}))
    return rows, size


def lend(held: list[str], out: Path) -> tuple[list[dict], int]:
    """Copy entries into a world's own folder, so that it stands by itself. What the viewer is to know of each, and how many bytes they are."""
    rows, size = [], 0
    for ident in held:
        named = {}
        for part, f in files(ident).items():
            to = f"tree_{ident}" + (".gzb" if part == "shape" else PARTS[part])
            raw = f.read_bytes()
            (Path(out) / to).write_bytes(raw)
            named[part] = to
            size += len(raw)
        a = assets()[ident]
        rows.append(dict(id=ident, **{k: a[k] for k in a if k not in ("for", "size", "cover", "kind")}, files=named))
    return rows, size


def surfaces(kind: str) -> dict:
    """A pack of surfaces (docs/photocopy/MATERIALS.md): its `kinds`, and `steep`, the slope that the full swing of a tilt stands for."""
    return json.loads((HOME / kind / f"{kind}.json").read_text())


def lend_surfaces(kind: str, held: list[str], out: Path, finest: bool = False, only: int | None = None) -> tuple[dict, int]:
    """Copy surfaces of a pack into a world's own folder: the world's `materials`, and how many bytes they are. `finest`: only each one's smallest size;
    `only`: that one, counted from the coarsest."""
    pack, rows, size = surfaces(kind), [], 0
    for q in pack["kinds"]:
        if q["id"] not in held:
            continue
        sizes = []
        for z in q["sizes"][-1:] if finest else q["sizes"] if only is None else [q["sizes"][only]]:
            named = {}
            for part, f in z["files"].items():
                raw = (HOME / kind / f).read_bytes()
                (Path(out) / f"{kind}_{f}").write_bytes(raw)
                named[part] = f"{kind}_{f}"
                size += len(raw)
            sizes.append({k: z[k] for k in ("metres", "depth", "level", "beds") if k in z} | dict(files=named))
        rows.append({k: q[k] for k in ("id", "name", "colour", "rough", "turns", "follows") if k in q} | dict(sizes=sizes))
    return dict(steep=pack["steep"], list=rows), size


# ---------------------------------------------------------------------------------------------------- for use elsewhere

def read(ident: str, which: int = 0) -> dict:
    """One specimen in metres: `cards` (middle, half breadth, half length, which way it faces, tone, picture, slice), and `tubes`,
    its trunk and limbs, each as (points, radii). `which`: 0 grew in the open, 1 between, 2 in a closed wood."""
    import gzip
    import struct
    a, raw = assets()[ident], gzip.decompress(files(ident)["shape"].read_bytes())
    head = struct.unpack_from("<I", raw)[0]
    at, R, H, RINGS, LRINGS = 4 + head, a["r"], a["h"], 14, 5
    for _ in range(which):
        n, m = struct.unpack_from("<2H", raw, at)
        at += 8 + n * 26 + (RINGS + m * LRINGS) * 18
    n, m = struct.unpack_from("<2H", raw, at)
    at += 8
    scale, share = np.cbrt(H * R * R), np.array([R, H, R])

    def take(count: int, wide: int, kind: str) -> np.ndarray:
        nonlocal at
        v = np.frombuffer(raw, kind, count * wide, at).reshape(wide, count).T
        at += v.nbytes
        return v.astype(float)
    c, u, v = (take(n, 3, "<i2") for _ in range(3))
    tubes = [(take(k, 3, "<i2") / 8000 * share, take(k, 2, "<i2")[:, 0] / 200000 * scale) for k in (RINGS, m * LRINGS)]
    look, face = take(n, 4, "u1"), take(n, 4, "u1")
    limbs = [(tubes[1][0][i:i + LRINGS], tubes[1][1][i:i + LRINGS]) for i in range(0, m * LRINGS, LRINGS)]
    code = look[:, 3].astype(int)
    return dict(cards=dict(middle=c / 8000 * share, breadth=u / 30000 * scale, length=v / 30000 * scale, facing=face[:, :3] / 127.5 - 1, open=look[:, 0] / 255, tone=look[:, 1] / 255, picture=code & 15, slice=code >> 4), tubes=[tubes[0], *limbs])


def pictures(ident: str):
    """The two twigs side by side with their real colours, as an image with a clear ground."""
    from PIL import Image
    a, f = assets()[ident], files(ident)
    im = np.asarray(Image.open(f["image"]).convert("RGB"), float) / 255
    n = im.shape[0] // 2
    what = np.asarray(Image.open(f["facts"]).convert("RGB").resize((n * 3, n), Image.Resampling.NEAREST), float)[..., 2:] / 255
    usual = np.where(what > .85, a.get("flower", a["twig"]), np.where(what > .5, a["leaf"], a["twig"]))
    lin = np.clip(im[:n] ** 2.2 * 2 * usual, 0, 1)
    rgb = np.where(lin <= .0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - .055)
    return Image.fromarray((np.dstack([rgb, im[n:, :, :1]])[:, :2 * n] * 255 + .5).astype(np.uint8), "RGBA")


def glb(ident: str, out: Path, which: int = 0, sprays: int | None = None) -> int:
    """One tree as a .glb that Blender, Unity, Unreal, Godot or three.js opens: leaves as cards that are cut out, wood as tubes.
    `sprays` thins the leaves for a lighter tree, and makes those that stay larger. How many triangles it has."""
    from .gltf import Glb
    a, s = assets()[ident], read(ident, which)
    k, g = s["cards"], Glb()
    n = min(sprays or 10**9, len(k["middle"]))
    grow = (len(k["middle"]) / n) ** .44
    mid, u, v = k["middle"][:n], k["breadth"][:n] * grow, k["length"][:n] * grow
    corner = np.array([(-1, -1), (1, -1), (1, 1), (-1, 1)], float)
    P = mid[:, None] + u[:, None] * corner[None, :, :1] + v[:, None] * corner[None, :, 1:]
    along = (corner[None, :, 1] + 1) / 2
    part = k["slice"][:n, None]
    y = np.where(part > 0, (part - 1 + along) / 5, along)
    U = np.dstack([(k["picture"][:n, None] + .5 + corner[None, :, 0] * .494) / 2, 1 - (y * .988 + .006)])
    tint = np.repeat(np.clip(.72 + .28 * k["tone"][:n] + .0, 0, 1)[:, None] * np.sqrt(np.clip(.35 + k["open"][:n], 0, 1))[:, None], 4, 0)
    colour = (np.column_stack([tint, tint, tint, np.ones(len(tint))]) * 255).astype(np.uint8)
    N = k["facing"][:n]
    N = np.repeat(N / np.maximum(np.linalg.norm(N, axis=1), 1e-6)[:, None], 4, 0)
    quad = np.arange(n)[:, None] * 4 + np.array([0, 1, 2, 0, 2, 3])
    leaf = g.material("Leaves", g.texture(pictures(ident), "Twigs"), rough=.75, cut=True, both=True)
    prims = [g.primitive(quad, leaf, POSITION=P.reshape(-1, 3).astype(np.float32), NORMAL=N.astype(np.float32), TEXCOORD_0=U.reshape(-1, 2).astype(np.float32), COLOR_0=colour)]
    pos, nor, tri, at = [], [], [], 0
    for j, (line, rad) in enumerate(s["tubes"]):
        sides = 12 if j == 0 else 6
        d = np.gradient(line, axis=0)
        d /= np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
        side = np.cross(d, [.31, .2, .93])
        side /= np.maximum(np.linalg.norm(side, axis=1), 1e-9)[:, None]
        w = np.cross(d, side)
        q = np.arange(sides) / sides * 2 * np.pi
        ring = side[:, None] * np.cos(q)[None, :, None] + w[:, None] * np.sin(q)[None, :, None]
        pos.append((line[:, None] + ring * rad[:, None, None]).reshape(-1, 3))
        nor.append(ring.reshape(-1, 3))
        i, o = (x.ravel() for x in np.meshgrid(np.arange(sides), np.arange(len(line) - 1)))
        a0, b0 = at + o * sides + i, at + o * sides + (i + 1) % sides
        tri.append(np.column_stack([a0, b0, a0 + sides, b0, b0 + sides, a0 + sides]).reshape(-1, 3))
        at += len(line) * sides
    bark = g.material("Bark", colour=tuple((np.array(a["bark"][0]) * .55 + np.array(a["bark"][1]) * .45).round(4).tolist()), rough=.95)
    prims.append(g.primitive(np.vstack(tri), bark, POSITION=np.vstack(pos).astype(np.float32), NORMAL=np.vstack(nor).astype(np.float32)))
    g.node(f"{a['name']} ({a['latin']})", None, prims)
    g.doc["asset"]["copyright"] = "CC0 1.0"
    g.write(Path(out))
    return n * 2 + sum(len(t) for t in tri)
