"""What houses are faced with: for every wall and roof of a world, which of the library's building materials (photocopy/library/build/,
made by library/make/build.py) it is laid in, by what the building is, where it stands and how old its kind is.

The library brings bonds, joints, chips and grain; the colour of each house stays its own. To give a region a material of its own,
write its recipe and say in it whom it is for; nothing here needs to change.
"""

from __future__ import annotations

import functools
import math
import zlib

import numpy as np

from . import facades as fa
from . import coats, flanks, fronts, library, rooftops

PACK = "build"
QUARRY = "masonry"  # cut stone and scanned walls (library/make/masonry.py), a pack of its own: whom each of them is for, as build.json says it of its own
CUT = {
    "travertine": dict(skin="ashlar", families=["church", "civic"], regions=["IT", "VA"], both=True),
    "portland-stone": dict(skin="ashlar", families=["church", "civic", "office grid", "stone pier tower"], regions=["GB", "IE"], both=True),
    "limestone-ashlar": dict(skin="ashlar", first=["quay"]),
    "cornish-granite": dict(skin="ashlar", families=["quay"], regions=["GB", "IE", "NO", "SE", "FI", "US", "CA"], both=True),
    "indiana-rock-face": dict(skin="ashlar", places=["US-IN"]),
    "indiana-limestone": dict(skin="ashlar", places=["US-IN"]),
    "granite-ashlar": dict(skin="ashlar", families=["church", "civic", "stone pier tower"], regions=["US", "CA", "NO", "SE", "FI"], both=True),
    "rubble": dict(skin="rubble"),
    "dry-stone": dict(skin="drystone", regions=["GB", "IE", "NO"]),
}
SKINS = {fa.BRICK: "brick", fa.CLAPBOARD: "clapboard", fa.STUCCO: "stucco", fa.ASHLAR: "ashlar", fa.CONCRETE: "concrete", fa.RUBBLE: "rubble", fa.DRYSTONE: "drystone", fa.DECK: "deck",
         fa.TILE: "tile", fa.SLATE: "shingle", fa.SEAM: "seam", fa.THATCH: "thatch", fa.SLABS: "slabs"}
COVERS = {rooftops.FELT: "felt", rooftops.GRAVEL: "gravel"}
GRIT = {"brick": "grit-clay", "tile": "grit-clay", "deck": "grit-wood", "clapboard": "grit-wood", "thatch": None, "seam": None, "gravel": None, "felt": None}  # what it is like to the touch; else stone
COLOURED = ("brick",)  # what is never painted another colour than it was fired
DRY = ("IT", "GR", "ES", "PT", "FR", "HR", "ME", "AL", "TR", "MT", "CY", "NP", "PE", "CN")  # hill towns whose footings are of field stones, with little mortar to be seen
FLAT_TILES = ("FR", "BE", "LU", "GB", "DE", "CZ", "PL", "CH", "AT", "SK", "SI", "HU", "NL", "DK")  # countries of small flat clay tiles
SPLIT = {"salzkammergut": .7, "salzkammergut barn": 1, "alpine timber": .7, "alpine": .3, "log cabin": 1, "nordic cabin": 1, "shingle cottage": 1}  # the share of such houses whose roofs are of split wood
MOST, LEAST = 9, .004  # materials a world may hold, and the least share of what is in sight that earns one its place
OLD = 1900  # the age of a kind of house that is of no known one
BUILT = 56  # numbers the builder has given it already (buildings.FACTS)
EACH = 16  # numbers a building is given: for its wall, then its roof, then (the first four of these) for its columns and mouldings, the picture (from 1; 0 is none; and .9 x how rough), metres a tile, depth, level, the picture of its grit, its tile (below 0: turned)


@functools.lru_cache(None)
def kinds() -> dict[str, dict]:
    """Every material there is to choose from, by name; `pack` says where it is kept."""
    own = {q["id"]: q | dict(pack=PACK) for q in library.surfaces(PACK)["kinds"]}
    if not (library.HOME / QUARRY / f"{QUARRY}.json").is_file():
        return own
    return own | {q["id"]: q | {"pack": QUARRY, "for": CUT[q["id"]]} for q in library.surfaces(QUARRY)["kinds"] if q["id"] in CUT}


@functools.lru_cache(None)
def suited(skin: str, family: str, cc: str, year: int, colour: tuple | None = None) -> tuple[str, ...]:
    """The materials a wall may be laid in, best first. `colour` is the wall's own (linear): red clay and buff are not one brick in two paints."""
    if colour and skin == "brick" and (colour[0] < 1.02 * colour[1] or colour[0] < (1.0 if cc in ("US", "CA") else 1.4) * colour[2]) and "brick-painted" in kinds():
        return ("brick-painted",)  # no clay is fired blue, green or white: that wall has been painted, all its bricks alike
    out = []
    for q in kinds().values():
        f = q["for"]
        if f["skin"] != skin or q["id"].startswith("pave-") or f.get("painted") or f.get("places") or not f.get("since", 0) <= year <= f.get("to", 9999):
            continue
        if f.get("by") == "colour" and colour is None:
            continue
        kin, home = family in f.get("families", ()) or family in f.get("first", ()), cc in f.get("regions", ())
        if ("families" in f or "regions" in f) and not kin and not home or f.get("both") and not (kin and home):
            continue
        off = 0.0 if colour is None or skin not in COLOURED else 9 * abs(math.log(colour[1] / colour[0]) - math.log(q["colour"][1] / q["colour"][0])) + 1.5 * abs(math.log(sum(colour) / sum(q["colour"])))
        out.append((off - (f.get("by") != "colour") * (4 * kin + 2 * home + ("since" in f) + ("to" in f)), q["id"]))
    return tuple(k for _, k in sorted(out))


WHOLE = ("travertine",)
GREAT_FOOT = 7.0  # metres: a foot higher than this is no footing under a house (facade.ts lays it of larger stones too)
BROAD = {"castle stone": 2.6}  # kinds whose stones are so many times as large as those the picture shows: a Japanese castle's are a metre across


def _flat(fit: tuple, roof, family: str, own: float) -> tuple[str, ...]:
    """What a roof of small flat pieces is laid in, by its colour: burnt clay where it is as brown as that, riven slate where it is gray (British and
    alpine roofs had all been given clay, whose tiles of many reds became mint and violet on gray); under boards split from a log where
    that is the custom (SPLIT)."""
    if roof[0] > 1.7 * roof[2] and roof[0] > 1.35 * roof[1]:
        return ("roof-plain-tile",)
    if own < SPLIT.get(family, 0):
        return ("roof-wood-shingle", "roof-slate")
    return ("roof-slate", *(k for k in fit if k not in ("roof-slate", "roof-plain-tile")))


def _foot(F: np.ndarray, size: np.ndarray, mid: np.ndarray, cc: str) -> str | None:
    """The rough stone under houses that stand on a slope (buildings._footing), where some near by do and the pack has it."""
    if not (library.HOME / QUARRY / f"{QUARRY}.json").is_file():
        return None
    near = (np.hypot(mid[:, 0], mid[:, 2]) < 160) & (size[:, 1] < 40)
    on = near & (F[:, 32] - F[:, 34] > .6)
    keep = (F[:, 32] - F[:, 34] > GREAT_FOOT).any()  # a castle's, of great stones
    return ("dry-stone" if cc in DRY else "rubble") if keep or on.sum() > max(2, .1 * near.sum()) else None


def dress(w, doc: dict, out) -> int:
    """Gives each building of a world its materials (columns added to its facts) and copies them into its folder. The bytes they are."""
    m, faces = w.data.get("buildings"), w.data.get("faces")
    if not m or not faces or not (library.HOME / PACK / f"{PACK}.json").is_file():
        return 0
    flanks.whole(m)
    F, cc = m["facts"][:, :BUILT], w.place.get("cc") or ""
    lo, hi = (np.array([s[i:i + 3] for s in m["spans"]], float) for i in (3, 6))
    mid, size = (lo + hi) / 2, hi - lo
    # what is near and large counts for most
    seen = (size[:, 0] + size[:, 2]) * np.minimum(size[:, 1], 40) / (1 + (np.hypot(mid[:, 0], mid[:, 2]) / 60) ** 2)
    roofs = size[:, 0] * size[:, 2] / (1 + (np.hypot(mid[:, 0], mid[:, 2]) / 60) ** 2)
    want: list[list[tuple]] = [[], []]
    said = fronts.merge(w)
    much: dict[str, float] = {}
    for i, family in enumerate(faces):
        year = fa.SINCE.get(family, OLD)
        roof = None if F[i, 7] % 1 else SKINS.get(int(F[i, 7])) or COVERS.get(int(F[i, 50]))  # (figures in glazed tiles: landmarks.glazed)
        for side, skin, share in ((0, SKINS.get(int(F[i, 3])), seen[i]), (1, roof, roofs[i] * .5)):
            told = said.get(m["spans"][i][0], {}).get("covered" if side else "laid")
            told = told if told in kinds() and kinds()[told]["for"]["skin"] == skin else None
            tone = tuple(np.maximum(np.round(np.array(F[i, :3], float), 2), .01).tolist()) if side == 0 and skin in COLOURED else None
            fit = (told,) if told else suited(skin, family, cc, year, tone) if skin else ()
            if side and skin == "shingle" and not told and (cc in FLAT_TILES or family in SPLIT):
                fit = _flat(fit, F[i, 4:7], family, zlib.crc32(str(m["spans"][i][0]).encode()) / 2 ** 32)
            want[side].append((skin, fit))
            if fit:
                much[fit[0]] = much.get(fit[0], 0) + share
    # the sides and backs of houses in a row are of common brick, whatever the front is of
    bare = {i: (c, suited("brick", "tenement" if cc in ("US", "CA") else faces[i], cc, 1890, tuple(round(v, 2) for v in c))) for i, c in flanks.of(m, faces, cc).items()}
    for i, (_, fit) in bare.items():
        if fit:
            much[fit[0]] = much.get(fit[0], 0) + .4 * seen[i]
    worn = {}  # the storeys of a tower may be of other stone than its church (coats.py)
    for i, _, how in coats.held(m):
        for k, c in ((int(how["skin"]), how["wall"]), (int(how["roof_skin"]), how["roof"])):
            fit = suited(SKINS.get(k), "church", cc, OLD, tuple(np.maximum(np.round(np.array(c, float), 2), .01).tolist()) if SKINS.get(k) in COLOURED else None) if SKINS.get(k) else ()
            worn[k, tuple(c)] = fit
            if fit:
                much[fit[0]] = much.get(fit[0], 0) + .3 * seen[i]
    # and a tower's upper storeys may be of cut stone on a shaft of brick
    upper = {i: suited("ashlar", faces[i], cc, OLD) for i, s in enumerate(m["spans"]) if s[0] in (m.get("stones") or {})}
    for i, fit in upper.items():
        if fit:
            much[fit[0]] = much.get(fit[0], 0) + .4 * seen[i]
    total = sum(much.values()) or 1
    held = [k for k in sorted(much, key=lambda k: -much[k]) if much[k] >= LEAST * total][:MOST]
    all_ = kinds()
    grit = [g for g in dict.fromkeys(GRIT.get(all_[k]["for"]["skin"], "grit-stone") for k in held) if g]
    if not held:
        return 0
    lent, bytes_ = library.lend_surfaces(PACK, held + grit, out)
    if any(all_[k]["pack"] == QUARRY for k in held):
        turned = [k for k in held if k in WHOLE and any(F[i, 15] >= 3 and k in want[0][i][1][:1] for i in range(len(F)))]
        cut, more = library.lend_surfaces(QUARRY, [k for k in held if k not in turned], out, only=0)
        if turned:  # a landmark's shafts are of drums as broad as they are, with no upright joint: they need the stone uncut
            whole, also = library.lend_surfaces(QUARRY, turned, out)
            cut["list"] += whole["list"]
            more += also
        lent["list"] += cut["list"]
        bytes_ += more
    foot = _foot(F, size, mid, cc)
    if foot and foot not in [q["id"] for q in lent["list"]]:
        rough, more = library.lend_surfaces(QUARRY, [foot], out, only=0)
        lent["list"] += rough["list"]
        bytes_ += more
    at, n = {}, 0
    for q in lent["list"]:
        at[q["id"]] = (n + 1 + .9 * q["rough"], q["sizes"][0])
        n += len(q["sizes"])
    like = {}  # what stands in for a kind too rare here to be sent along
    for k in held:
        like.setdefault(all_[k]["for"]["skin"], k)
    T = np.zeros((len(F), EACH), np.float32)
    for side, col in ((0, 0), (1, 6)):
        for i, (skin, fit) in enumerate(want[side]):
            k = next((k for k in fit if k in at), like.get(skin))
            if k is None:
                continue
            layer, z = at[k]
            g = at.get(GRIT.get(skin, "grit-stone") or "")
            broad = BROAD.get(faces[i], 1) if side == 0 else 1
            T[i, col:col + 6] = [layer, z["metres"] * broad, z["depth"] * broad, z["level"], *((g[0], g[1]["metres"] * (-1 if skin == "clapboard" else 1)) if g else (0, 1))]
    # dressed stone is one quarry's: a landmark's columns are of what its walls are; other trim has the grain of stone or paint, near by
    grain = at.get("grit-stone")
    paired = {int(at[q["id"]][0]) for q in lent["list"] if q["id"] in WHOLE and len(q["sizes"]) > 1}  # less than no metres a tile says that the next layer is the same stone uncut
    for i in range(len(F)):
        T[i, 12:16] = T[i, :4] * (1, -1 if int(T[i, 0]) in paired else 1, 1, 1) if F[i, 15] >= 3 and SKINS.get(int(F[i, 3])) == "ashlar" and T[i, 0] else [grain[0], *(grain[1][k] for k in ("metres", "depth", "level"))] if grain and SKINS.get(int(F[i, 3])) not in ("clapboard", "deck") else 0  # painted boards are planed smooth
    grits = at.get(GRIT.get("brick", "grit-stone") or "")
    laid = {i: [at[k][0], *(at[k][1][q] for q in ("metres", "depth", "level")), *((grits[0], grits[1]["metres"]) if grits else (0, 1))]
            for i, (_, fit) in bare.items() if (k := next((k for k in fit if k in at), None))}
    F, T = flanks.split(m, F, T, {i: c for i, (c, _) in bare.items()}, laid)
    grits = at.get(GRIT.get("ashlar", "grit-stone") or "")
    F, T = flanks.storeys(m, F, T, {i: [at[k][0], *(at[k][1][q] for q in ("metres", "depth", "level")), *((grits[0], grits[1]["metres"]) if grits else (0, 1))]
                                    for i, fit in upper.items() if (k := next((k for k in fit if k in at), None))})
    F, T = coats.split(m, F, T, lambda skin, c: next(([at[k][0], *(at[k][1][q] for q in ("metres", "depth", "level")), *((g[0], g[1]["metres"]) if (g := at.get(GRIT.get(SKINS.get(int(skin)), "grit-stone") or "")) else (0, 1))]
                                                      for k in (*worn.get((int(skin), tuple(c)), ()), like.get(SKINS.get(int(skin)))) if k in at), None))
    m["facts"] = np.hstack([F, T])
    doc["facing"] = lent | ({"foot": foot} if foot else {})
    w.note("what walls and roofs are made of", "inferred", "", "by country, kind of building and its age: " + ", ".join(all_[k]["name"].split(",")[0].lower() for k in held))
    return bytes_
