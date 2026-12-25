"""How the world builds, by where one stands: small tables boiled down once from open data of the whole planet.

A place's own map says a little about it: one house in ten has a wall somebody described, one road in three a surface. The
almanac says what the rest are likely to be, from every building and road that was described anywhere. Nothing here is written
from what somebody believes a country looks like; every number is a count.

Each table counts choices (brick, plaster ...) of some kinds of thing (a house, an office ...) in quarter degrees. `likely` asks the
nearest evidence first and falls back on wider country only as far as the near is thin: what is told on the spot, the quarter
degree, some 40 km round, some 120 km round, the land (a state or a small country) and the world. So the answer comes with how sure it is.
Tables are baked by viewer/tools/almanac/, whose `check.py` hides places and measures how well they are guessed.
"""

from __future__ import annotations

import colorsys
import functools
import json
import lzma
import math
from pathlib import Path
from typing import NamedTuple

import numpy as np

HERE = Path(__file__).parent
CREDIT = ("The world's described buildings and roads: Overture Maps Foundation, © OpenStreetMap contributors (ODbL)", "https://docs.overturemaps.org/attribution/")
CELL, NX, NY = .25, 1440, 720

HOMES, ROADS = ("house", "flats", "work", "shed"), ("motorway", "primary", "tertiary", "residential", "service", "track", "path", "square")
WALLS = ("brick", "plaster", "concrete", "wood", "metal", "stone", "glass")
SHAPES = ("flat", "gabled", "hipped", "pyramidal", "mansard", "skillion", "round")
ROOFS = ("tiles", "metal", "concrete", "fibre cement", "felt", "slate", "thatch", "turf")
FLOORS = ("1", "2", "3", "4", "5-6", "7-9", "10-19", "20+")
PAINTS = ("white", "cream", "yellow", "orange", "pink", "red", "brown", "tan", "pale grey", "grey", "black", "green", "blue")
SURFACES = ("paved", "stones", "gravel", "earth", "unpaved")  # the last where nobody said of what
WIDTHS = ("under 3", "3-4.5", "4.5-6", "6-7.5", "7.5-10", "10-14", "over 14")
TABLES = {"wall": (HOMES, WALLS), "roof_shape": (HOMES, SHAPES), "roof": (HOMES, ROOFS), "floors": (HOMES, FLOORS), "wall_colour": (HOMES, PAINTS), "roof_colour": (HOMES, PAINTS),
          "surface": (ROADS, SURFACES), "width": (ROADS, WIDTHS)}
# How evidence is weighed, settled by check.py: a town's thousand houses described by one keen mapper are not a thousand witnesses,
# so n of them count as n ** DAMP; and at each step nearer, the wider answer counts as so many.
DAMP = .3
HOLD = dict(land=6, wide=6, round=3, cell=2, here=1.5)

# What is odd is written down more often than its share: how many times more, found by setting the hundredths of a degree where five houses
# or fewer were described against those where a hundred were, land by land (viewer/tools/almanac/check.py loud).
LOUD = {"wall": (.8, .7, .9, 1.1, 2.3, 2.7, 13.7), "roof": (.8, 1.9, .8, .5, .8, 1.3, 5.8, 11.3), "roof_shape": (1.1, .9, .8, 1.3, 1.2, .9, 8.0)}

# how alike a guess and the truth were in check.py, by the weight of the evidence near by: 1 would be the very same mix
TRUST = (0, 1.2, 3.5, 7.5, 15, 30, 80), (.50, .62, .68, .77, .82, .87, .92)

# --- what a map's tags mean in these words
OF_WALL = {"brick": 0, "plaster": 1, "clay": 1, "concrete": 2, "cement_block": 2, "wood": 3, "timber_framing": 3, "metal": 4, "stone": 5, "glass": 6}
OF_SHAPE = {"flat": 0, "gabled": 1, "saltbox": 1, "gambrel": 4, "hipped": 2, "half_hipped": 2, "pyramidal": 3, "mansard": 4, "skillion": 5, "sawtooth": 5, "round": 6, "dome": 6, "onion": 6}
OF_ROOF = {"roof_tiles": 0, "metal": 1, "copper": 1, "concrete": 2, "gravel": 4, "eternit": 3, "tar_paper": 4, "slate": 5, "thatch": 6, "grass": 7}
OF_SURFACE = {"paved": 0, "metal": 0, **dict.fromkeys(("paving_stones", "sett", "cobblestone", "unhewn_cobblestone"), 1), "gravel": 2, "unpaved": 4, "dirt": 3}
OF_ROAD = {"motorway": 0, "trunk": 0, "primary": 1, "secondary": 1, "tertiary": 2, "residential": 3, "unclassified": 3, "service": 4, "track": 5, "path": 6, "footway": 6, "cycleway": 6, "bridleway": 6,
           "living_street": 7, "pedestrian": 7}
FLOOR_FROM, WIDTH_FROM = (1, 2, 3, 4, 5, 7, 10, 20), (0, 3, 4.5, 6, 7.5, 10, 14)
_HOUSE = {"house", "detached", "bungalow", "semidetached_house", "terrace", "cabin", "farm", "static_caravan", "hut", "allotment_house", "houseboat", "ger", "stilt_house", "trullo", "beach_hut"}
_FLATS = {"apartments", "dormitory", "residential"}
_SHED = {"garage", "garages", "shed", "barn", "greenhouse", "roof", "carport", "industrial", "manufacture", "warehouse", "farm_auxiliary", "cowshed", "sty", "stable", "service", "hangar", "storage_tank", "silo", "outbuilding"}
_SHEDS, _WORK = {"industrial", "agricultural", "outbuilding", "service", "transportation"}, {"commercial", "education", "medical", "civic", "entertainment", "religious", "military"}


def kind_of(cls: str | None, subtype: str | None, area: float, floors: float | None) -> int:
    """Which of HOMES a building is, by its tags and size."""
    if cls in _HOUSE:
        return 0
    if cls in _SHED or subtype in _SHEDS:
        return 3
    if subtype in _WORK or cls in ("office", "hotel", "retail", "commercial"):
        return 2
    big = (floors or 0) >= 4 or area > 420
    return 1 if big or cls in ("apartments", "dormitory") else 0


# what a mapper's colour is called here: linear light of a plain wall of that name, since tags name a crayon and not a wall
SWATCH = {"white": "#eceae4", "cream": "#e8dcc0", "yellow": "#dcc27a", "orange": "#cf9468", "pink": "#d9b0a6", "red": "#9c4637", "brown": "#7a5540", "tan": "#c4a47c", "pale grey": "#bdbbb5", "grey": "#85868a", "black": "#35353a",
          "green": "#8fa084", "blue": "#8aa3b5"}
_NAMED = {"white": 0, "beige": 1, "ivory": 1, "cream": 1, "yellow": 2, "orange": 3, "pink": 4, "salmon": 4, "red": 5, "maroon": 5, "brown": 6, "tan": 7, "silver": 8, "lightgrey": 8, "lightgray": 8, "grey": 9, "gray": 9, "black": 10, "green": 11, "blue": 12}


def paint_of(tag: str | None) -> int:
    """Which of PAINTS a colour tag means, -1 for none."""
    if not tag:
        return -1
    v = tag.strip().lower().replace(" ", "").replace("_", "")
    if v in _NAMED:
        return _NAMED[v]
    try:
        v = v.lstrip("#")
        v = "".join(2 * c for c in v) if len(v) == 3 else v
        r, g, b = (int(v[i:i + 2], 16) / 255 for i in (0, 2, 4))
    except ValueError:
        return -1
    hi, lo = max(r, g, b), min(r, g, b)
    pure, light = (hi - lo) / max(hi, 1e-6), hi
    if pure < .09:
        return 0 if light > .88 else 8 if light > .68 else 9 if light > .28 else 10
    turn = colorsys.rgb_to_hsv(r, g, b)[0] * 360
    if light < .2:
        return 10
    if turn >= 165 and turn < 290:
        return 12 if pure > .24 else 9 if light < .75 else 8
    if 70 <= turn < 165:
        return 11
    if light < .64:
        return 6 if 14 <= turn < 70 or light < .45 and pure < .6 else 5
    if turn >= 330 or turn < 14:
        return 5 if pure > .5 else 4
    if turn >= 290:
        return 4
    if pure < .27:
        return 1
    if turn < 42 and light > .75 and pure > .42:
        return 3
    if turn < 36:
        return 7
    return 2 if light > .8 and pure > .3 else 7


class Answer(NamedTuple):
    shares: dict[str, float]  # of every choice, the likeliest first
    sure: float  # how much of the mix is likely to be right, 0 to 1, as check.py found it by hiding places
    near: float  # how many things were counted within some 40 km
    told: int  # and how many on the spot

    @property
    def best(self) -> str:
        return next(iter(self.shares))


@functools.lru_cache(None)
def _table(name: str):
    """(first index of each entry, counts, the lands' sums, the world's): one entry for every choice met in a cell."""
    raw = lzma.decompress((HERE / f"{name}.xz").read_bytes())
    end = raw.index(b"\n")
    head = json.loads(raw[:end])
    n, lands = head["n"], head["lands"]
    b = np.frombuffer(raw, np.uint8, offset=end + 1)
    step = b[:4 * n].reshape(4, n)
    at = np.cumsum(step[0].astype(np.int64) | step[1].astype(np.int64) << 8 | step[2].astype(np.int64) << 16 | step[3].astype(np.int64) << 24)
    much = np.exp2(b[4 * n:5 * n] / 10.0) - 1
    kinds, choices = TABLES[name]
    L = np.frombuffer(raw, "<f4", offset=end + 1 + 5 * n).reshape(len(lands), len(kinds), len(choices))
    return at, much, dict(zip(lands, L)), L.sum(0)


def pack(name: str, N: np.ndarray, lands: list[str], land: np.ndarray) -> bytes:
    """What `_table` reads, from counts by (row from the north, column, kind, choice). land: which of `lands` each cell is in."""
    flat = N.ravel()
    at = np.flatnonzero(flat)
    much = np.clip(np.round(np.log2(1 + flat[at]) * 10), 1, 255).astype(np.uint8)
    step = np.diff(at, prepend=0).astype("<u4").view(np.uint8).reshape(-1, 4).T
    D = damp(N, name)
    L = np.stack([np.bincount(land.ravel(), weights=D[:, :, i, j].ravel(), minlength=len(lands)) for i in range(N.shape[2]) for j in range(N.shape[3])], -1).astype("<f4")
    return lzma.compress(json.dumps(dict(n=len(at), lands=lands)).encode() + b"\n" + step.tobytes() + much.tobytes() + L.tobytes(), preset=9 | lzma.PRESET_EXTREME)


def damp(N: np.ndarray, name: str = "") -> np.ndarray:
    """Counts as so many witnesses. With a table's name, the odd are brought back to their share: wholly where a handful of things were
    described, not at all where thousands were."""
    n = N.sum(-1, keepdims=True)
    w = np.where(n > 0, N / np.maximum(n, 1e-9) * n ** DAMP, 0)
    return w / np.asarray(LOUD[name], w.dtype) ** np.clip((3.5 - np.log10(np.maximum(n, 1))) / 2, 0, 1).astype(w.dtype) if name in LOUD else w


def lean(prior: np.ndarray, seen: np.ndarray, hold: float) -> np.ndarray:
    """The wider answer, moved toward what was counted nearer by as much as there is of it."""
    return (seen + hold * prior) / (seen.sum(-1, keepdims=True) + hold)


def likely(name: str, kind: str, lat: float, lon: float, land: str | None = None, told: dict[str, int] | None = None) -> Answer:
    """What things of a kind are made of here. land: the botanical country (sources/natives.py) if known; told: counts of what the map says
    on the spot itself."""
    kinds, choices = TABLES[name]
    k, K, C = kinds.index(kind), len(kinds), len(choices)
    at, much, lands, world = _table(name)
    if land is None:
        from ..sources import natives
        land = natives.lands(round(lat, 2), round(lon, 2))[0]
    r0, c0 = min(NY - 1, int((90 - lat) / CELL)), int((lon + 180) / CELL) % NX
    cells = {}
    for r in range(max(0, r0 - 4), min(NY, r0 + 5)):
        for c in range(c0 - 4, c0 + 5):
            a = ((r * NX + c % NX) * K + k) * C
            i, j = np.searchsorted(at, (a, a + C))
            if j > i:
                v = np.zeros(C)
                v[at[i:j] - a] = much[i:j]
                cells[r - r0, c - c0] = v
    near = lambda d: sum((damp(v, name) for (r, c), v in cells.items() if max(abs(r), abs(c)) <= d), np.zeros(C))
    p = world[k] / max(world[k].sum(), 1e-9)
    p = lean(p, lands[land][k] if land in lands else np.zeros(C), HOLD["land"])
    for d, hold in ((4, HOLD["wide"]), (1, HOLD["round"]), (0, HOLD["cell"])):
        p = lean(p, near(d), hold)
    here = np.array([float((told or {}).get(c, 0)) for c in choices])
    p = lean(p, damp(here, name), HOLD["here"])
    weigh = near(1).sum() + 4 * damp(here).sum()
    order = np.argsort(-p)
    return Answer({choices[i]: round(float(p[i]), 3) for i in order}, round(float(np.interp(weigh, *TRUST)), 2), round(float(sum(v.sum() for (r, c), v in cells.items() if max(abs(r), abs(c)) <= 1)), 0), int(here.sum()))


@functools.lru_cache(1)
def _streets() -> np.ndarray:
    return np.frombuffer(lzma.decompress((HERE / "streets.xz").read_bytes()), np.uint8).reshape(3, NY, NX)


# Checked by viewer/tools/almanac/check.py on 96 million described roads: within one quarter degree, twice as many streets round about
# go with odds of bare ground lower by e ** -.55; and where few roads were described, the described are the odd ones.
THICK, ODD, LOOSE = .55, 1.0, ("gravel", "earth", "unpaved")


def unsaid(a: Answer, lat: float, lon: float, streets: float | None = None) -> Answer:
    """What `likely("surface", ...)` says of roads, made to speak for those that nobody described. streets: how many streets there are in a
    hundredth of a degree each way here."""
    _, told, thick = (float(v) for v in _streets()[:, min(NY - 1, int((90 - lat) / CELL)), int((lon + 180) / CELL) % NX])
    told, thick = told / 250, thick / 20
    bare = float(np.clip(sum(a.shares[c] for c in LOOSE), 1e-3, .999))
    odds = math.log(bare / (1 - bare)) - ODD * (1 - told) ** 2
    if streets is not None and thick:
        odds -= THICK * float(np.clip(math.log2(max(streets, .5)) - thick, -4, 4))
    new = 1 / (1 + math.exp(-odds))
    s = {c: v * (new / bare if c in LOOSE else (1 - new) / (1 - bare)) for c, v in a.shares.items()}
    return a._replace(shares={c: round(v, 3) for c, v in sorted(s.items(), key=lambda t: -t[1])})
