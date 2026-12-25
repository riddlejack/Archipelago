"""What a place is made of: the rock at the surface anywhere on Earth, in the names the stone library goes by (library/stone).

The world map is coarse in place (a couple of kilometres) and in kind (carbonate, basic volcanic, metamorphic). What a rock is
called here is read out of that class, the climate and the relief, so each answer keeps its runners-up. Where Macrostrat can be
asked it names the formation and its age, from the finest geological map somebody has given it.
"""

from __future__ import annotations

import functools
import json
import lzma
import math
import re
from pathlib import Path

import numpy as np

from .. import net

CREDIT = ("World Ecological Land Units 2015, USGS and Esri (public domain), whose rock is GLiM, Hartmann and Moosdorf 2012", "https://www.sciencebase.gov/catalog/item/63c9d475d34e06fef14f3b22")
FINE = ("Geology from Macrostrat, Peters et al. 2018 (CC BY 4.0), and the maps it draws on", "https://macrostrat.org/")
SHIPPED = Path(__file__).with_name("rock.xz")
CLASS = {1: "loose", 14: "loose", 2: "siliciclastic", 3: "pyroclastic", 4: "mixed sediment", 5: "carbonate", 6: "evaporite", 7: "acid volcanic", 8: "intermediate volcanic", 9: "basic volcanic", 10: "acid plutonic",
         11: "intermediate plutonic", 12: "basic plutonic", 13: "metamorphic", 15: "ice", 16: "loose"}
# what each class is likely to look like as bare rock; beds: how plainly it lies in layers
READS = {
    "siliciclastic": dict(sandstone=.62, slate=.28, conglomerate=.10), "mixed sediment": dict(slate=.36, sandstone=.32, limestone=.22, conglomerate=.10), "carbonate": dict(karst=.62, limestone=.38),
    "evaporite": dict(limestone=.8, sandstone=.2), "pyroclastic": dict(tuff=.85, basalt=.15), "acid volcanic": dict(tuff=.55, basalt=.45), "intermediate volcanic": dict(basalt=.75, tuff=.25), "basic volcanic": dict(basalt=.9, tuff=.1),
    "acid plutonic": dict(granite=.95, gneiss=.05), "intermediate plutonic": dict(granite=.9, gneiss=.1), "basic plutonic": dict(basalt=.6, gneiss=.4), "metamorphic": dict(gneiss=.62, slate=.30, karst=.08), "loose": {}, "ice": {}}
BEDS = dict(sandstone=.8, slate=.95, turbidite=.95, conglomerate=.5, limestone=.8, karst=.55, chalk=.7, tuff=.45, basalt=.35, granite=.05, gneiss=.4)
# words of a geological map, first match first
WORDS = (("chalk", r"\bchalk"), ("turbidite", r"flysch|turbidite|macigno"), ("slate", r"slate|shale|schist|phyllite|mudstone|argillite|siltstone|greywacke|graywacke"), ("karst", r"dolomit|dolostone|marble|reef|massive limestone"), ("limestone", r"limestone|marl|calcaren|carbonate|coquina"),
         ("conglomerate", r"conglomerat|breccia|molasse|fanglomerat"), ("sandstone", r"sandstone|arenite|quartzite|arkose"), ("tuff", r"tuff|ignimbrit|pumice|pyroclast|rhyolit|dacit|volcaniclastic"), ("basalt", r"basalt|gabbro|dolerite|diabase|andesit|lava|mafic|scoria|volcanic(?!last)"),
         ("granite", r"granit|granodior|tonalit|monzon|diorit|syenit|plutonic|felsic|pegmatit"), ("gneiss", r"gneiss|migmatit|granulit|amphibolit|metamorphic|charnockit"))
# words for a whole family of rocks: a map that says no more than these has drawn the country, not the hill that stands in it (Spitzkoppe is granite in the world's map, and "sedimentary and volcaniclastic" in a finer one)
BROAD = re.compile(r"volcaniclastic|volcanic|metamorphic|plutonic|felsic|mafic|carbonate|pyroclast\w*")


@functools.lru_cache(1)
def _map():
    raw = lzma.decompress(SHIPPED.read_bytes())
    end = raw.index(b"\n")
    head = json.loads(raw[:end])
    ny, nx = head["shape"]
    n = -(-ny * nx // 8)
    return head, np.flatnonzero(np.unpackbits(np.frombuffer(raw, np.uint8, n, end + 1), count=ny * nx)), np.frombuffer(raw, np.uint8, offset=end + 1 + n)


def classes(lat: float, lon: float, km: float = 6) -> dict[str, float]:
    """The share of each class of bedrock round a spot, the near counting most. Loose ground and water only count where there is no rock."""
    head, starts, to = _map()
    ny, nx = head["shape"]
    r, c = (head["north"] - lat) * 60 - .5, (lon + 180) * 60 - .5
    for reach in (km / 1.85, 20, 60):
        wide = reach / max(math.cos(math.radians(lat)), .05)
        rows, cols = np.arange(max(0, math.floor(r - reach)), min(ny, math.ceil(r + reach) + 1)), np.arange(math.floor(c - wide), math.ceil(c + wide) + 1)
        if not len(rows):
            return {}
        v = to[np.searchsorted(starts, rows[:, None] * nx + cols % nx, "right") - 1]
        d = np.hypot(rows[:, None] - r, (cols - c) * math.cos(math.radians(lat))) / reach
        w = np.exp(-4 * d * d) * (d <= 1)
        out: dict[str, float] = {}
        for k in np.unique(v[(v > 0) & (d <= 1)]):
            out[CLASS[int(k)]] = out.get(CLASS[int(k)], 0) + float(w[v == k].sum())
        hard = {k: a for k, a in out.items() if READS[k]}
        if hard or reach == 60:
            hard = hard or out
            total = sum(hard.values())
            return dict(sorted(((k, round(a / total, 3)) for k, a in hard.items() if a / total > .02), key=lambda t: -t[1])) if total else {}
    return {}


def named(lat: float, lon: float) -> list[dict]:
    """The mapped formations at a spot, the finest map first: name, age, what it is made of. Raises net.Unavailable."""
    d = net.get_json("https://macrostrat.org/api/v2/geologic_units/map", params=dict(lat=f"{lat:.4f}", lng=f"{lon:.4f}", response="long")) or {}
    rows = ((d.get("success") or {}).get("data")) or []
    return [dict(name=q.get("strat_name") or q.get("name") or "", age=q.get("best_int_name") or q.get("age") or "", lith=q.get("lith") or "", about=(q.get("descrip") or "")[:300]) for q in rows]


def read_words(text: str) -> dict[str, float]:
    """The kinds of rock a geologist's description names, each less than the one before it."""
    low = text.lower()
    at = sorted((m.start(), kind) for kind, pat in WORDS if (m := re.search(pat, low)))
    raw = {kind: .5 ** i for i, (_, kind) in enumerate(at)}
    total = sum(raw.values())
    return {k: round(v / total, 3) for k, v in raw.items()}


def read_class(name: str, wet: float) -> dict[str, float]:
    """What a class of the world's map is made of. The soft, pitted limestone of seashores and marl country doesn't stand up in a desert's walls:
    there it is mostly the hard jointed kind, which the library calls karst whatever the climate. `wet` is the share of days with rain."""
    if name == "carbonate" and wet < .2:
        return dict(karst=.8, limestone=.2)
    return READS[name]


def _channel(lat: float, lon: float) -> bool:
    """The one great country of chalk cliffs, both sides of the Channel, and its last ones on the Baltic."""
    return 49 < lat < 51.6 and -2 < lon < 2.6 or 54.3 < lat < 55.1 and 12.2 < lon < 13.8


def at(lat: float, lon: float, wet: float = 1) -> dict:
    """`kinds`: shares of the library's rocks, the likeliest first; `sure`; `classes` they were read from; and `formations` where a finer map could be asked."""
    c = classes(lat, lon)
    kinds: dict[str, float] = {}
    for k, a in c.items():
        for stone, b in read_class(k, wet).items():
            kinds[stone] = kinds.get(stone, 0) + a * b
    if _channel(lat, lon) and "karst" in kinds:
        kinds["chalk"] = kinds.pop("karst") + kinds.pop("limestone", 0)
    sure, fine = .55 * max(kinds.values(), default=0), []
    try:
        fine = named(lat, lon)
    except net.Unavailable:
        pass
    for q in fine:
        if words := read_words(f"{q['lith']} {q['name']} {q['about']}"):
            much = .85 if read_words(BROAD.sub("", f"{q['lith']} {q['name']} {q['about']}".lower())) else .4
            kinds = {k: much * words.get(k, 0) + (1 - much) * kinds.get(k, 0) for k in {*words, *kinds}}
            sure = much * max(words.values()) + .1
            if _channel(lat, lon) and re.search(r"cretaceous", f"{q['age']} {q['name']}", re.I) and kinds.get("limestone", 0) + kinds.get("karst", 0) > .3:  # and what that sea of the late Cretaceous laid down there is chalk, whatever a map of Europe calls it
                kinds = dict(chalk=.9, limestone=.1)
                sure = .9
            break
    return dict(kinds=dict(sorted(((k, round(v, 3)) for k, v in kinds.items() if v > .01), key=lambda t: -t[1])), sure=round(sure, 2), classes=c, formations=fine)
