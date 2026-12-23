"""Which grown tufts of grass (`library/tuft/`, baked by library/make/tufts.py) stand for the grasses of a place."""
from __future__ import annotations

from pathlib import Path

from . import library
from .surface import FIELD, FOREST, GRASS, GRAVEL, PITCH, ROCK, SAND, SCRUB, SOIL

PACK, MOWN = "tuft", 16
MOST = 4  # kinds a world carries


def like(latin: str, row: list) -> str:
    """The way a grass grows: by its genus, and by its size where a genus grows both ways."""
    height, _, broad, tussock = row[:4]
    genus = latin.split(" ")[0]
    said = next((k["id"] for k in library.surfaces(PACK)["kinds"] if genus in k["for"]), None)
    if height < .20 and said not in ("bunch", "hummock"):
        return "turf"
    if said == "turf" and height > .26:
        return "bunch" if tussock > .5 else "meadow"
    if said == "lawn":
        return "broad" if broad > 6 else "meadow"
    return said or ("broad" if broad > 6 else "bunch" if tussock > .7 else "meadow")


def lay(table: list, names: list[dict], tropic: bool) -> dict[int, str]:
    """For each row of the swards its tuft."""
    latin = names[0]["latin"] if names else ""
    here = like(latin, table[GRASS])
    rough = like(latin, table[SCRUB])
    sparse = rough if rough != "turf" else "bunch"
    out = {GRASS: here, SCRUB: rough, SOIL: sparse, ROCK: sparse, GRAVEL: sparse, SAND: "bunch", PITCH: "lawn", MOWN: "lawn",
           FOREST: "broad" if tropic else here, FIELD: "cereal" if table[FIELD][0] > .3 else "lawn"}
    if table[GRASS][0] < .12 and table[GRASS][2] > 6:
        out[GRASS] = "lawn"
    return {q: k for q, k in out.items() if q < len(table) and table[q][1] > 0}


def lend(plants: dict, much: dict[int, float], out: Path) -> int:
    """`much`: the share of the ground that is of each kind. Put into a world's plants the tufts its ground wears: `tufts` lists them, `tuft` says for each row of the swards which. Gives their bytes."""
    want = {q: k for q, k in lay(plants["sward"], plants["flora"]["grasses"], plants["kind"] == "tropic").items() if q in much or q == MOWN and GRASS in much}
    # (a kind for less than a hundredth of the ground is not worth its download)
    some = {k for q, k in want.items() if much.get(q, 1) >= .01} or set(want.values())
    order = sorted(some, key=lambda k: -sum(v == k for v in want.values()) - 9 * (k == want.get(GRASS)))[:MOST]
    stands = {"savanna": "moor", "moor": "bunch", "sedge": "moor", "cereal": "meadow", "broad": "meadow"}
    held = {e["id"]: e for e in library.surfaces(PACK)["kinds"]}
    of = [-1] * len(plants["sward"])
    for q, k in want.items():
        of[q] = order.index(k) if k in order else order.index(stands[k]) if stands.get(k) in order else 0
    rows, size = [], 0
    for k in order:
        e, named = held[k], {}
        for part, f in e["files"].items():
            raw = (library.HOME / PACK / f).read_bytes()
            named[part] = f"{PACK}_{f}"
            (Path(out) / named[part]).write_bytes(raw)
            size += len(raw)
        rows.append({q: e[q] for q in ("id", "name", "tall", "wide", "pictures", "seeded", "cover")} | dict(files=named))
    plants["tufts"], plants["tuft"] = rows, of
    return size
