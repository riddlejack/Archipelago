"""What lies on the ground here, seen from a hand's breadth: which soil, and what the trees and grasses of the place let fall on it.

The satellite gives the colour of open ground, and the crowns over a wood. The rest comes from scanned squares of real ground
(`library/ground/`, baked by library/make/ground.py): for every kind of ground two of them, laid in patches, by the trees and
grasses that grow here, the month and the colour of the soil.
"""
from __future__ import annotations

import re
from pathlib import Path

import numpy as np
from . import nd as ndimage

from . import flora, geysers, library, necropolis
from .surface import ASPHALT, BED, COBBLE, FIELD, FOREST, GRASS, GRAVEL, PAVING, SAND, SCRUB, SOIL, rasterize

PACK, LOOSE = "ground", "loose"
NEEDLE = re.compile(r"^(Pinus|Picea|Abies|Tsuga|Pseudotsuga|Larix|Cedrus|Juniperus|Cupressus|Sequoia|Sequoiadendron|Thuja|Taxus|Cryptomeria|Chamaecyparis|Callitris|Araucaria|Podocarpus|Metasequoia|Taxodium|Calocedrus|Casuarina|Allocasuarina)\b")
PALE = re.compile(r"^(Populus|Betula|Acer|Tilia|Platanus|Liriodendron|Ulmus|Ginkgo|Salix|Alnus|Fraxinus)\b")
EVERGREEN = re.compile(r"^(Eucalyptus|Corymbia|Angophora|Laurus|Olea|Ceratonia|Arbutus|Ficus|Magnolia|Nothofagus|Metrosideros|Syzygium|Quercus (ilex|suber|agrifolia|wislizeni|virginiana|coccifera)|Acacia|Banksia|Citrus|Ilex|Cinnamomum|Castanopsis|Camellia|Cocos|Phoenix|Mangifera)\b")


def soil(kind: str, region: str, seen: np.ndarray, elev: float, dry: bool = False) -> str:
    """The bare earth of a place: by its climate, and by the colour open ground was seen to have."""
    r, g, b = (float(v) for v in seen)
    if re.search(r"Iceland|Hawai|Azores|Canary|volcan|Galápagos|Kamchatka", region, re.I) or kind == "alpine":
        return "dark-grit"
    if r > 2.0 * b and r > 1.42 * g and kind in ("tropic", "desert", "mediterranean", "steppe", "temperate"):
        return "red-earth"
    if kind in ("steppe", "heath"):  # wind-laid silt under sagebrush, bleached sand under heather: both fine, with what the shrubs let fall in every hollow
        return "steppe-earth"
    # (a desert's too: the wind has long taken what is fine, and chips of the rock below lie on what is left)
    return "dry-earth" if kind in ("mediterranean", "desert") else "dust" if kind == "tropic" and dry else "loam"


RAINFOREST = re.compile(r"Pacific Northwest|Pacific Alaskan|Fiordland|Westland|temperate rain ?forest|Valdivian|Magellanic|Celtic", re.I)


SHEDS = re.compile(r"deciduous|thorn|savanna|dry|scrub", re.I)  # woods of the tropics that stand bare for months: their floor is dust and whole leaves, no dark mould (it was, in Agra in November)


def drenched(region: str) -> bool:
    """Do the woods of this region stand in rain most of the year? There moss lies over everything that holds still."""
    return bool(RAINFOREST.search(region))


def wood(T: list, kind: str, season: int, damp: bool, drenched: bool = False) -> tuple[str, str, float]:
    """What a wood of these trees lets fall: the commoner, the rarer, and the share of ground that is the rarer's."""
    total = sum(m for _, m in T) or 1
    of = lambda p: sum(m for t, m in T if p.match(t.latin)) / total
    needle, pale, green = of(NEEDLE), of(PALE), of(EVERGREEN)
    leafy = 1 - needle
    autumn = 9 <= season <= 12
    if kind == "tropic":
        return ("dark-mould", "laurel-litter", .45) if damp else ("laurel-litter", "straw", .40)
    leaves = "laurel-litter" if green > .5 * leafy else ("pale-leaves" if pale > .5 * leafy else "leaf-litter") if autumn else "winter-leaves" if season <= 4 else "leaf-mould"
    if drenched:  # moss over all of it, and what fell last where it is thin
        return "moss-and-leaves", "needles" if needle > .4 else leaves, .28
    if needle > .6:
        return "needles", "moss-and-leaves" if damp else "dry-earth" if kind in ("desert", "steppe") else "leaf-mould", .35
    if needle > .25:
        return leaves, "needles", needle
    return leaves, "moss-and-leaves" if damp else "leaf-mould" if leaves != "leaf-mould" else "winter-leaves", .30


# a square that is another one laid smaller and pressed flatter, at no bytes of its own: which, how much smaller, how much flatter
FINER = {"road-grit": ("gravel", .42, .6),  # what a road's shoulder is made of is crushed to a finger's breadth and driven on
         "walk-grit": ("gravel", .20, .35)}  # and what a town spreads on its squares and park walks is sieved finer still, rolled, and trodden all day


def driven(w, k: np.ndarray) -> float:
    """How much of the gravel here is lanes and yards: what wheels and feet go over, whichever shore is near."""
    from .surface import CARRIAGE, width_of
    near, g = w.data["near"], k == GRAVEL
    ways = [(s.geom.buffer(width_of(s) / 2 + 2), 1) for s in near.get("segment", []) if s.props.get("subtype") == "road" and (s.props.get("class") in CARRIAGE or s.props.get("class") == "track")]
    yards = [(b.geom.buffer(5), 1) for b in near.get("building", []) if b.geom.geom_type in ("Polygon", "MultiPolygon")]
    if not g.any() or not ways:
        return 0.
    return float((rasterize(ways + yards, w.data["fine"]) > 0)[g].mean())


def stones(k: np.ndarray, cell: float, black: bool, fell: np.ndarray | None = None) -> tuple[str, str, float]:
    """Loose stones: a river's own on its bars, elsewhere the broken gravel of tracks and slopes. `fell`: where they came down from a cliff and
    no flood has rolled them round, however near the water they lie."""
    if black:
        return "lava-gravel", "gravel", .12
    g, wet, made = k == GRAVEL, k == BED, np.isin(k, (ASPHALT, PAVING, COBBLE))
    town = made.mean() > .2  # there it is a trodden square, or a walk beside a moat (Himeji), and no river's bar
    if fell is not None:
        n = len(k)
        near = np.s_[n * 3 // 8:n * 5 // 8, n * 3 // 8:n * 5 // 8]  # (what lies round the viewer has the say, where enough does)
        near = near if g[near].sum() * cell**2 > 200 else np.s_[:]
        if (fell & g)[near].sum() > .5 * g[near].sum():
            return "gravel", "desert-ground", .25
    if g.any() and wet.any():
        near = ndimage.distance_transform_edt(~wet[::2, ::2]) * cell * 2 < 60
        if not town and near[g[::2, ::2]].mean() > .5:
            return "river-stones", "gravel", .30
    if town and g.any() and (ndimage.distance_transform_edt(~made[::2, ::2]) * cell * 2 < 25)[g[::2, ::2]].mean() > .5:
        return "walk-grit", "road-grit", .30
    return "gravel", "desert-ground", .25


def leafy(k: np.ndarray, c: np.ndarray) -> float:
    """How much of the earth between a field's plants has its own colour. From above one sees the crop, and its dark green on the clods below, in the shade of the leaves besides, was black (Agra)."""
    if c.shape[:2] != k.shape or (f := (k == FIELD)[::2, ::2]).sum() < 200:
        return 0.
    f = c[::2, ::2][f]
    return round(.8 * float((f[:, 1] > 1.04 * f[:, 0]).mean()), 2)


def lay(w) -> dict:
    """For each kind of living ground: the square laid on most of it, the one in patches between, the share of the second, and how much
    of the colour is the square's own rather than what was seen from above."""
    d, lat, lon, elev = w.data["plants"], w.frame.lat, w.frame.lon, w.origin_elevation
    kind, season, straw = d["kind"], d["season"], d["straw"]
    here = flora.at(lat, lon)
    k, c = w.data["classes"][0], w.data["colours"][0]
    c = c.reshape(-1, c.shape[-1])[:, :3] if c.shape[:2] == k.shape else None
    bare = np.isin(k, (SOIL, SCRUB)).ravel()
    seen = np.median(c[bare], 0) if c is not None and bare.sum() > 400 else np.array([.12, .10, .07])
    damp = kind in ("heath", "boreal", "coast") or kind == "temperate" and straw < .35 or kind == "tropic" and straw < .45 and not SHEDS.search(here.region.name)
    parched = straw > (.3 if kind == "tropic" and SHEDS.search(here.region.name) else .5)
    earth = soil(kind, here.region.name, seen, elev, parched)
    woods = flora.trees(here, elev)["land"]
    d["young"] = round(1 - sum(m for t, m in woods if NEEDLE.match(t.latin)) / (sum(m for _, m in woods) or 1), 2)  # how many of its seedlings have broad leaves (plants.ts)
    under = wood(woods, kind, season, damp, drenched(here.region.name))
    dry = straw > .5 or kind in ("desert", "steppe")
    grass = k[::k.shape[0] // len(d["low"]), ::k.shape[0] // len(d["low"])] == GRASS if "low" in d else None
    mown = float((d["low"][grass] == 254).mean()) if grass is not None and grass.any() else 0.  # (nobody rakes a meadow, and twigs lie in it)
    bald = shares(k).get(FOREST, 0.) < .005  # no wood far and wide, as over the last trees or on a moor: then no twigs and no oak leaves lie in the grass
    out = {
        FOREST: [*under, .45],  # (plants.floor has browned it already, where the crowns close)
        GRASS: ["straw", earth, .25, .25] if dry else ["mown-turf", "mown-turf", 0., .10] if mown > .5 else ["thin-turf", earth, .40, .20] if parched else ["mown-turf", "thin-turf" if bald else "turf", .25, .10] if straw < .4 else ["thin-turf", earth, .15, .15] if bald else ["turf", "thin-turf", .40, .15],
        SCRUB: [earth, "straw", .65 if kind == "tropic" else .45, 0.] if dry else ["moss-and-leaves" if kind == "heath" and not bald else "thin-turf", earth, .35, .15],
        SOIL: [earth, "desert-ground" if kind == "desert" else "dry-earth" if kind == "steppe" else "straw" if dry else "thin-turf", .25, 0.],
        # (only a cool, wet country's plough turns up earth that dark)
        FIELD: ["tilth" if earth in ("loam", "dark-grit") else earth, "straw", .5 if season in (8, 9, 10) else .15, leafy(k, w.data["colours"][0])],
    }
    black = earth == "dark-grit"
    out[GRAVEL] = [*stones(k, w.grids[0].cell * w.grids[0].n / k.shape[0], black, (w.data.get("talus") or {}).get(0)), 0.]
    out[SAND] = ["lava-gravel", "wet-sand", .10, .35] if black else ["sand", "desert-ground" if kind in ("desert", "steppe") else "pebble-beach", .12, .20]
    told = [q["geom"].area for q in w.data.get("grounds") or [] if q["laid"] == "sand"]
    if sum(told) > .5 * (k == SAND).sum() * (w.grids[0].cell * w.grids[0].n / k.shape[0])**2 and not black:  # a floor of sand that somebody told is one people walk on: a court, a gorge
        out[SAND] = ["trodden-sand", "desert-ground" if kind in ("desert", "steppe") else "trodden-sand", .10, .35]  # (from above one sees the walls over it more than it, so it wears mostly its own colour)
    if necropolis.dug(w) and not black:  # an old cemetery's sand has been dug over and trodden, and is full of chips of its stone: no wind draws ripples in it
        out[SAND] = ["desert-ground", "sand", .15, 0.]
    if geysers.bare(w, 256) is not None:  # sinter: thin plates that break, and their chips
        out[SAND] = ["dry-earth", "dust", .35, 0.]
    much = {q: v for q, v in shares(k).items() if q in out}
    if (dug := w.data.get("dug")) is not None and dug.sum() > 400:  # garden beds are few, but one stands right before them
        much[FIELD] = max(much.get(FIELD, 0.), .01)
    laid = {int(q): [a, b, round(float(s), 2), own] for q, (a, b, s, own) in thrift(out, much).items()}
    chips = k == GRAVEL
    seen = [(q["geom"], 1) for q in w.data.get("grounds") or [] if q["laid"] == "gravel"]
    if ashore(chips, (w.data.get("sand") or {}).get(0), rasterize(seen, w.data["fine"]) > 0 if seen else None):  # a stony beach goes on right up to the promenade: nobody laid a shoulder there
        chips = np.zeros_like(chips)
    if (k == ASPHALT).any() and (ndimage.binary_dilation(k == ASPHALT, iterations=6) & chips).sum() > 200:  # (the page knows such a place by the road beside it)
        laid["verge"] = ["road-grit", "road-grit", 0., 0.]
    if GRAVEL in laid and laid[GRAVEL][0] == "river-stones" and driven(w, k) > .4:  # a village by the water: what lies away from it is no beach (terrain.ts asks how far)
        laid["lanes"] = laid["verge"] = ["road-grit", "road-grit", 0., 0.]
    if w.data.get("bank_shape") is not None:  # where a river has cut its bank: earth with its stones in it. Its colour is for the most part what bare earth has here (cliffs.pale)
        rounded = out[GRAVEL][0] == "river-stones" and earth not in ("red-earth", "dark-grit")
        laid["bank"] = [earth, "river-stones", .22, .35] if rounded else ["red-earth" if earth == "red-earth" else "dark-grit" if black else "dry-earth", earth, .3, .35]
    return laid


def ashore(chips: np.ndarray, sand: np.ndarray | None, told: np.ndarray | None = None) -> bool:
    """Are the loose stones here a beach's for the most part? Those that somebody told of have the say, else what lies round the viewer, where there is enough of it."""
    if sand is None:
        return False
    n = len(chips)
    shore = np.kron(sand, np.ones((n // len(sand),) * 2, bool))
    near = np.s_[n * 3 // 8:n * 5 // 8, n * 3 // 8:n * 5 // 8]
    near = near if chips[near].sum() > 800 else np.s_[:]
    if told is not None and (chips & told).any():
        chips, near = chips & told, np.s_[:]
    return bool(chips[near].any() and (chips & shore)[near].sum() > .5 * chips[near].sum())


def shares(k: np.ndarray) -> dict[int, float]:
    """How much of the ground is of each kind, in all of the square round the viewer or in the middle of it, whichever is more."""
    n = k.shape[0]
    whole, inner = (np.bincount(a.ravel(), minlength=256) / a.size for a in (k, k[n * 3 // 8:n * 5 // 8, n * 3 // 8:n * 5 // 8]))
    return {int(q): float(max(whole[q], inner[q])) for q in np.flatnonzero(whole)}


def thrift(out: dict, much: dict[int, float]) -> dict:
    """What is hardly there borrows a square that is lent anyway: each is half a megabyte for whoever opens the world. `much`: the share of the ground that is of each kind."""
    kept: dict = {}
    for q in sorted(much, key=lambda q: -much[q]):
        a, b, s, own = out[q]
        held = [i for r in kept.values() for i in r[:2]]
        stone = q in (GRAVEL, SAND)
        if a not in held and much[q] < .01 and not stone:  # (stones are not to be taken for soil, however few)
            a = next((i for i in (out[SOIL][0], out[SCRUB][0]) if i in held), a)
        if b not in held and b != a and much[q] * s < .012:
            b, s = a, 0.
        kept[q] = [a, b, s, own]
    return kept


def lend(floor: dict, doc: dict, out: Path) -> int:
    """Copy the squares a world lies on into its own folder, among its `materials`. Gives their bytes."""
    held, size = [q for r in floor.values() for q in r[:2]], 0
    held += [FINER[q][0] for q in held if q in FINER]
    for pack, only in ((PACK, None), (LOOSE, 1)):
        lent, n = library.lend_surfaces(pack, held, out, only=only)
        doc.setdefault("materials", dict(steep=lent["steep"], list=[]))["list"] += lent["list"]
        size += n
    for name, (of, share, flat) in FINER.items():
        if name in held:
            q = next(q for q in doc["materials"]["list"] if q["id"] == of)
            doc["materials"]["list"].append(q | dict(id=name, sizes=[z | dict(metres=round(z["metres"] * share, 3), depth=round(z["depth"] * share * flat, 4)) for z in q["sizes"]]))
    return size
