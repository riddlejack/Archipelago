"""What lies on the ground here, seen from a hand's breadth: which soil, and what the trees and grasses of the place let fall on it.

The satellite gives the colour of open ground, and the crowns over a wood. The rest comes from scanned squares of real ground
(`library/ground/`, baked by library/make/ground.py): for every kind of ground two of them, laid in patches, by the trees and
grasses that grow here, the month and the colour of the soil.
"""
from __future__ import annotations

import re
from pathlib import Path

import numpy as np
from scipy import ndimage

from . import flora, library
from .surface import BED, FIELD, FOREST, GRASS, GRAVEL, SAND, SCRUB, SOIL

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
    # (under a closed steppe the roots of its grasses have made a dark soil)
    return "dry-earth" if kind in ("desert", "mediterranean") or kind == "tropic" and dry or kind == "steppe" and r + g + b > .5 else "loam"


def wood(T: list, kind: str, season: int, damp: bool) -> tuple[str, str, float]:
    """What a wood of these trees lets fall: the commoner, the rarer, and the share of ground that is the rarer's."""
    total = sum(m for _, m in T) or 1
    of = lambda p: sum(m for t, m in T if p.match(t.latin)) / total
    needle, pale, green = of(NEEDLE), of(PALE), of(EVERGREEN)
    leafy = 1 - needle
    autumn = 9 <= season <= 12
    if kind == "tropic":
        return ("dark-mould", "laurel-litter", .45) if damp else ("laurel-litter", "straw", .40)
    leaves = "laurel-litter" if green > .5 * leafy else ("pale-leaves" if pale > .5 * leafy else "leaf-litter") if autumn else "winter-leaves" if season <= 4 else "leaf-mould"
    if needle > .6:
        return "needles", "moss-and-leaves" if damp else "dry-earth" if kind in ("desert", "steppe") else "leaf-mould", .35
    if needle > .25:
        return leaves, "needles", needle
    return leaves, "moss-and-leaves" if damp else "leaf-mould" if leaves != "leaf-mould" else "winter-leaves", .30


def stones(k: np.ndarray, cell: float, black: bool) -> tuple[str, str, float]:
    """Loose stones: a river's own on its bars, elsewhere the broken gravel of tracks and slopes."""
    if black:
        return "lava-gravel", "gravel", .12
    g, wet = k == GRAVEL, k == BED
    if g.any() and wet.any():
        near = ndimage.distance_transform_edt(~wet[::2, ::2]) * cell * 2 < 60
        if near[g[::2, ::2]].mean() > .5:
            return "river-stones", "gravel", .30
    return "gravel", "desert-ground", .25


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
    damp = kind in ("heath", "boreal", "coast") or kind == "temperate" and straw < .35 or kind == "tropic" and straw < .45
    earth = soil(kind, here.region.name, seen, elev, straw > .5)
    under = wood(flora.trees(here, elev)["land"], kind, season, damp)
    dry = straw > .5 or kind in ("desert", "steppe")
    out = {
        FOREST: [*under, .85],
        GRASS: ["straw", earth, .25, .50] if dry else ["turf", "thin-turf", .40, .15],
        SCRUB: [earth, "straw", .65 if kind == "tropic" else .45, .20] if dry else ["thin-turf" if kind != "heath" else "moss-and-leaves", earth, .35, .25],
        SOIL: [earth, "cracked-clay" if kind == "desert" else "straw" if dry else "thin-turf", .25, .10],
        FIELD: ["tilth", "straw", .5 if season in (8, 9, 10) else .15, .10],
    }
    black = earth == "dark-grit"
    out[GRAVEL] = [*stones(k, w.grids[0].cell * w.grids[0].n / k.shape[0], black), .15]
    out[SAND] = ["lava-gravel", "wet-sand", .10, .35] if black else ["sand", "desert-ground" if kind in ("desert", "steppe") else "pebble-beach", .12, .20]
    there = {q for q in out if (k == q).any()}
    return {int(q): [a, b, round(float(s), 2), own] for q, (a, b, s, own) in out.items() if q in there}


def lend(floor: dict, doc: dict, out: Path) -> int:
    """Copy the squares a world lies on into its own folder, among its `materials`. Gives their bytes."""
    held, size = [q for r in floor.values() for q in r[:2]], 0
    for pack, only in ((PACK, None), (LOOSE, 1)):
        lent, n = library.lend_surfaces(pack, held, out, only=only)
        doc.setdefault("materials", dict(steep=lent["steep"], list=[]))["list"] += lent["list"]
        size += n
    return size
