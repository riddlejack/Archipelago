"""What lies on the ground here, seen from a hand's breadth: which soil, and what the trees and grasses of the place let fall on it.

The satellite gives the colour of open ground, and the crowns over a wood. The rest comes from scanned squares of real ground
(`library/ground/`, baked by library/make/ground.py): for every kind of ground two of them, laid in patches, by the trees and
grasses that grow here, the month and the colour of the soil.
"""
from __future__ import annotations

import functools
import json
import re
from pathlib import Path

import numpy as np

from . import flora
from .surface import FIELD, FOREST, GRASS, SCRUB, SOIL

HOME = Path(__file__).with_name("library") / "ground"
NEEDLE = re.compile(r"^(Pinus|Picea|Abies|Tsuga|Pseudotsuga|Larix|Cedrus|Juniperus|Cupressus|Sequoia|Sequoiadendron|Thuja|Taxus|Cryptomeria|Chamaecyparis|Callitris|Araucaria|Podocarpus|Metasequoia|Taxodium|Calocedrus|Casuarina|Allocasuarina)\b")
PALE = re.compile(r"^(Populus|Betula|Acer|Tilia|Platanus|Liriodendron|Ulmus|Ginkgo|Salix|Alnus|Fraxinus)\b")
EVERGREEN = re.compile(r"^(Eucalyptus|Corymbia|Angophora|Laurus|Olea|Ceratonia|Arbutus|Ficus|Magnolia|Nothofagus|Metrosideros|Syzygium|Quercus (ilex|suber|agrifolia|wislizeni|virginiana|coccifera)|Acacia|Banksia|Citrus|Ilex|Cinnamomum|Castanopsis|Camellia|Cocos|Phoenix|Mangifera)\b")


@functools.lru_cache(1)
def entries() -> dict[str, dict]:
    return {e["id"]: e for e in json.loads((HOME / "ground.json").read_text())["entries"]}


def soil(kind: str, region: str, seen: np.ndarray, elev: float) -> str:
    """The bare earth of a place: by its climate, and by the colour open ground was seen to have."""
    r, g, b = (float(v) for v in seen)
    if re.search(r"Iceland|Hawai|Azores|Canary|volcan|Galápagos|Kamchatka", region, re.I) or kind == "alpine":
        return "dark-grit"
    if r > 2.0 * b and r > 1.42 * g and kind in ("tropic", "desert", "mediterranean", "steppe", "temperate"):
        return "red-earth"
    return "dry-earth" if kind in ("desert", "steppe", "mediterranean") else "loam"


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
    earth = soil(kind, here.region.name, seen, elev)
    under = wood(flora.trees(here, elev)["land"], kind, season, damp)
    dry = straw > .5 or kind in ("desert", "steppe")
    out = {
        FOREST: [*under, .85],
        GRASS: ["straw", earth, .35, .25] if dry else ["turf", "thin-turf", .40, .15],
        SCRUB: [earth, "straw", .45, .20] if dry else ["thin-turf" if kind != "heath" else "moss-and-leaves", earth, .35, .25],
        SOIL: [earth, "cracked-clay" if kind == "desert" else "straw" if dry else "thin-turf", .25, .10],
        FIELD: ["tilth", "straw", .5 if season in (8, 9, 10) else .15, .10],
    }
    there = {q for q in out if (k == q).any()}
    return {int(q): [a, b, round(float(s), 2), own] for q, (a, b, s, own) in out.items() if q in there}


def lend(floor: dict, out: Path) -> tuple[list[dict], int]:
    """Copy the squares a world lies on into its own folder. What the viewer is to know of each (docs/photocopy/MATERIALS.md), and their bytes."""
    rows, size = [], 0
    for ident in dict.fromkeys(q for r in floor.values() for q in r[:2]):
        e, named = entries()[ident], {}
        for part, f in e["files"].items():
            raw = (HOME / f).read_bytes()
            named[part] = "ground_" + f
            (Path(out) / named[part]).write_bytes(raw)
            size += len(raw)
        rows.append({"kind": "ground"} | {q: e[q] for q in ("id", "name", "metres", "colour", "depth", "rough", "source", "licence")} | {"files": named})
    return rows, size
