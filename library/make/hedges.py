"""Clipped hedges: `python library/make/hedges.py [id ...]` (all of them without names).

A hedge under the shears shows nothing of a twig from the side: one looks at the ends of hundreds of short shoots, each leaf lit or
in the next one's shade, with the dark of the inside between them. So its pictures are of that: a handful of its face, seen from
in front. Out come, in photocopy/library/hedge/:

    <id>.webp      two such handfuls side by side, laid out as the pictures of brush.py are
    hedge.json     what there is: names, how many metres a picture is across, what else it stands for
"""

from __future__ import annotations

import json
import math
import multiprocessing
import os
import sys
import tempfile
from fnmatch import fnmatch
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE)]
if os.environ.get("BPY"):
    sys.path.append(os.environ["BPY"])

import numpy as np
from PIL import Image

import leaves
from brush import LEAFY, PX, picture
from leaves import linear, unit

OUT = HERE.parents[1] / "photocopy" / "library" / "hedge"
HEDGES: dict[str, dict] = {}


def hedge(name: str, latin: str, across: float, long: float, shape: str, wide: float = 1, stands_for: tuple = (), **k) -> None:
    """across: metres from side to side of the picture; long: a leaf's length, metres; shoots: how many ends of twigs in it; pairs: leaves (or pairs) along each; whorl: how many leave
    the shoot at one height; lie: how far the shoots lean over, for those one sees from the side; open: how far they stand off it, radians; young: how much lighter this year's leaves are."""
    HEDGES[latin.lower().replace(" ", "-")] = dict(shoots=26, pairs=6, whorl=2, open=.95, young=1.45, gloss=.6, fold=.25, curl=.18, teeth=0, bite=.012, veins=.25, reach=.30, twig=linear("#6b5743")) | k | dict(
        name=name, latin=latin, across=across, long=long, shape=shape, wide=wide, stands_for=list(stands_for))


hedge("box", "Buxus sempervirens", .15, .018, "~obovate", 1.12, ("Buxus *", "Lonicera *", "Ilex crenata"), shoots=44, pairs=7, fold=.18, curl=.30, veins=.35, open=.85, gloss=.75)
hedge("privet", "Ligustrum ovalifolium", .23, .036, "~oval", 1.0, ("Ligustrum *", "Ribes *"), shoots=30, pairs=6, gloss=.6)
hedge("hawthorn", "Crataegus monogyna", .24, .040, "~lobed", 1.2, ("Crataegus *", "Acer *", "Carpinus *", "Fagus *"), shoots=30, pairs=7, whorl=1, gloss=.4, open=1.05)
hedge("yew", "Taxus baccata", .15, .022, "~needle", 3.4, ("Taxus *", "Tsuga *", "Abies *", "Podocarpus *"), shoots=60, pairs=15, whorl=2, flat=True, lie=1.1, open=1.0, veins=.1, gloss=.55, young=1.6)
hedge("Italian cypress", "Cupressus sempervirens", .15, .012, "~needle", 8.0, ("Cupressus *", "Thuja *", "Juniperus *", "Chamaecyparis *", "* leylandii"), shoots=150, pairs=24, whorl=3, open=.42, lie=.75, veins=0, gloss=.3, young=1.25, reach=.36)
hedge("cherry laurel", "Prunus laurocerasus", .46, .105, "~oval", .85, ("Prunus *", "Laurus *", "Ixora *", "Photinia *", "Ficus *"), shoots=17, pairs=7, whorl=1, gloss=.85, open=1.0)
hedge("oleander", "Nerium oleander", .42, .11, "~lance", 1.0, ("Nerium *", "Salix *", "Podocarpus *", "Olea *"), shoots=24, pairs=6, whorl=3, gloss=.5, open=.75)
hedge("Chinese hibiscus", "Hibiscus x rosa-sinensis", .36, .078, "~birch", 1.0, ("Hibiscus *", "Ribes alpinum"), shoots=20, pairs=6, whorl=1, teeth=9, bite=.03, gloss=.65, open=1.0)


def handful(sp: dict, rng) -> leaves.Mesh:
    """A piece of the face, in the picture's own square and seen down z: ends of shoots side by side, a golden turn apart, that lean out where they stand near the edge."""
    size, parts = sp["long"] / sp["across"], []
    base = [leaves.blade(sp["shape"], np.full(3, .10), sp["wide"], teeth=sp["teeth"], bite=sp["bite"], fold=sp["fold"] * rng.uniform(.6, 1.5), curl=sp["curl"] * rng.uniform(.3, 1.8), fine=3, rng=rng) for _ in range(6)]
    n, L = sp["shoots"], sp["reach"]
    todo = []
    for i in range(n):
        q, a = math.sqrt((i + .5) / n), i * 2.39996
        R = (.47 - size * .55) * q
        at = np.array([math.cos(a) * R, .5 + math.sin(a) * R, -L - .10 * q]) + rng.normal(0, .02, 3)
        way = unit(np.array([math.cos(a) * q * .45, math.sin(a) * q * .45 + .12, 1]) + rng.normal(0, .22 + sp.get("lie", 0) * .8, 3) * [1, 1, .3])
        todo.append((at, way, L * rng.uniform(.62, 1.12) * (1 - .25 * q), 1.0))
    for at, way, long, fat in todo:
        bend = rng.normal(0, .10, 3) * long
        path = [at + way * long * t + bend * t * t for t in np.linspace(0, 1, 6)]
        parts.append(leaves.rod(path, np.linspace(.0075, .0030, 6) * (size / .13) ** .5 * fat, sp["twig"], 5))
        spin, light = rng.uniform(0, 6.3), rng.uniform(.82, 1.14)
        for j in range(sp["pairs"]):
            t = (j + .9 + rng.uniform(-.2, .2)) / sp["pairs"]
            foot = at + way * long * t + bend * t * t
            end = t ** 3
            for w in range(sp["whorl"]):
                b = spin + (j * (0 if sp.get("flat") else math.pi / sp["whorl"] if sp["whorl"] > 1 else 2.39996)) + w * 2 * math.pi / sp["whorl"]
                F = leaves.frame(way, [0, 1, 0])
                out = F[:, 1] * math.cos(b) + F[:, 2] * math.sin(b)
                if sp.get("flat"):  # its two rows lie open to the light
                    out = unit(np.cross([0, 0, 1], way) * (1 if w else -1) + rng.normal(0, .18, 3))
                lean = sp["open"] * (1.12 - .55 * end) + rng.normal(0, .16)  # the youngest still stand up round the bud
                d = unit(way * math.cos(lean) + out * math.sin(lean) + rng.normal(0, .10, 3))
                up = unit(way - out * .25 + rng.normal(0, .16, 3))
                m = base[rng.integers(len(base))]
                k = size * rng.uniform(.80, 1.12) * (1 - .38 * end ** 2)
                young = 1 + (sp["young"] - 1) * end * rng.uniform(.4, 1.1)
                tint = np.array([young ** 1.25, young, young ** .8]) * light * rng.uniform(.88, 1.12)
                g = m.moved(leaves.frame(d, up) * k, foot)
                g.tint = g.tint * tint.astype(np.float32)
                parts.append(g)
    m = leaves.join(parts)
    x, y = m.v[:, 0], m.v[:, 1] - .5
    m.v[:, :2] *= min(1, .497 / max(np.abs(x).max(), np.abs(y).max()))
    m.v[:, 1] += .5 - .5 * min(1, .497 / max(np.abs(x).max(), np.abs(y).max()))
    return m


def make(ident: str, sp: dict, tmp: Path) -> dict:
    import bake
    from pack import seeded
    rng = np.random.default_rng(seeded("hedge " + ident))
    bake.begin(24)
    mats, out, cover = bake.looks(sp["veins"], shade=.92, reach=.16), [], []
    for _ in range(2):
        o = bake.put(handful(sp, rng))
        p = picture(bake.shoot(o, mats, (-.5, 0, .5, 1), (PX, PX), tmp), .10, LEAFY, sp["gloss"], 1.9)
        lit = p[:PX, :, :3].max(-1) / 255  # what lies deep between the others sees no sky to mirror
        p[PX:, :, 2] = np.maximum(p[PX:, :, 2] * np.clip(lit / .55, 0, 1) ** 2, 3)
        bake.drop(o)
        out.append(p)
        cover.append(round(float((p[:PX, :, 3] > 127).mean()), 3))
    OUT.mkdir(parents=True, exist_ok=True)
    f = OUT / f"{ident}.webp"
    Image.fromarray(np.hstack(out)).save(f, quality=84, method=6, exact=True, alpha_quality=80)
    return dict(name=sp["name"], latin=sp["latin"], across=sp["across"], size=f.stat().st_size, cover=cover) | {"for": sp["stands_for"]}


def _one(ident: str) -> tuple[str, dict]:
    with tempfile.TemporaryDirectory() as tmp:
        return ident, make(ident, HEDGES[ident], Path(tmp))


def main(names: list[str]) -> None:
    f = OUT / "hedge.json"
    index = json.loads(f.read_text()) if f.is_file() else dict(photocopy_hedge=1, licence="CC0-1.0", assets={})
    ids = [k for k in HEDGES if not names or any(fnmatch(k, n + "*") for n in names)]
    with multiprocessing.get_context("spawn").Pool(min(len(ids), 2, os.cpu_count() or 1), maxtasksperchild=1) as pool:
        for ident, row in pool.imap_unordered(_one, ids):
            index["assets"][ident] = row
            print(f"{ident}: {row['size'] // 1024} KB, cover {row['cover']}", flush=True)
    index["assets"] = {k: index["assets"][k] for k in sorted(index["assets"]) if k in HEDGES}
    f.write_text(json.dumps(index, separators=(",", ":"), ensure_ascii=False).replace('},"', '},\n"'), encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1:])
