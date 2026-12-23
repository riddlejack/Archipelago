#!/usr/bin/env python3
"""Which is nearer the truth where nobody described a house for a hundred kilometres round: what is usual in the country, or the houses
this program knows for the region (vernacular.py, facades.py)? Every quarter degree with enough described houses is hidden in turn
together with all that lies within four cells of it. Countries count alike, however many of their cells were described.

  python viewer/tools/almanac/customs.py SCRATCH COUNTRIES.geojson     Natural Earth's admin_0_countries

On 2026-12-23 the counts won or drew everywhere: roofs of houses 58% right against 37% where a country has no entry of its own in
vernacular.LOCALS, 60% against 58% where it has. Below the table stand the countries where the two are furthest apart.
"""
import json
import sys
from collections import Counter
from pathlib import Path

import numpy as np
import shapely
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
from photocopy import almanac as al, facades as fa, vernacular
from photocopy.almanac import grid


OF_COVER = {"TILE": "tiles", "SLATE": "slate", "SLABS": "slate", "SEAM": "metal", "THATCH": "thatch", "FELT": "concrete"}


def customs(place: dict, lat: float, lon: float, up: float) -> dict[tuple[str, str], dict[str, float]]:
    """How the region builds, from the houses this program knows for it (vernacular.py, facades.py): shares by (table, kind)."""
    home, where = vernacular.local(place, lat, lon), fa.region(place, lat, lon, up)
    cover = {getattr(fa, k): v for k, v in OF_COVER.items() if hasattr(fa, k)}
    out: dict[tuple[str, str], Counter] = {}
    for kind, mix in (("house", home.low if home else fa.MIX[where]), ("flats", home.high if home else fa.MIX[where + "+"])):
        for name, much in mix:
            f = fa.FAMILIES[name]
            wall = "concrete" if f.skin == fa.CONCRETE else vernacular.OF_SKIN.get(f.skin, "plaster")
            add = lambda table, what, n: out.setdefault((table, kind), Counter()).update({what: n})
            add("wall", "plaster" if wall == "render" else wall, much)
            add("roof", "thatch" if f.thatch else cover.get(f.roof_skin, "concrete"), much * f.pitched if f.roof_skin != fa.FELT else much)
            if f.roof_skin != fa.FELT and f.pitched < 1:
                add("roof", "concrete", much * (1 - f.pitched))
            add("roof_shape", f.kind if f.kind in al.SHAPES else "gabled", much * f.pitched)
            add("roof_shape", "flat", much * (1 - f.pitched))
            for table, paints in (("wall_colour", f.walls), ("roof_colour", f.roof)):
                for c in paints:
                    if (i := al.paint_of(c)) >= 0:
                        add(table, al.PAINTS[i], much / len(paints))
    return {k: {a: b / sum(v.values()) for a, b in v.most_common()} for k, v in out.items() if sum(v.values()) > 0}


def main():
    land, _ = grid.lands()
    scratch = Path(sys.argv[1])
    F = json.load(open(sys.argv[2], encoding="utf-8"))["features"]
    G = [shapely.from_geojson(json.dumps(f["geometry"])) for f in F]
    code = [q if len(q := f["properties"]["ISO_A2_EH"]) == 2 else None for f in F]
    tree, known = shapely.STRtree(G), {}
    print(f"{'':40}{'cells':>6} {'countries':>9}   right / alike, by the region's weight\n{'':58}" + "".join(f"{t:^12}" for t in (0, .25, .5, .75, 1)))
    apart = []
    for name in ("wall", "roof", "roof_shape", "wall_colour", "roof_colour"):
        N, (kinds, choices) = np.load(scratch / f"{name}.npy", mmap_mode="r"), al.TABLES[name]
        for kind in ("house", "flats"):
            A = np.asarray(N[:, :, kinds.index(kind)])
            r, c = np.nonzero(A.sum(-1) >= 15)
            rng = np.random.default_rng(1)
            if len(r) > 4000:
                i = rng.permutation(len(r))[:4000]
                r, c = r[i], c[i]
            lat, lon = 90 - (r + .5) * al.CELL, (c + .5) * al.CELL - 180
            at = tree.query(shapely.points(lon, lat), predicate="within")
            cc = {i: code[j] for i, j in at.T if code[j]}
            D = al.damp(A, name)
            L = np.stack([np.bincount(land.ravel(), weights=D[..., k].ravel(), minlength=land.max() + 1) for k in range(len(choices))], -1)
            world = L.sum(0) / L.sum()
            wide = ndimage.uniform_filter(D, (9, 9, 1), mode=("nearest", "wrap", "nearest"))[r, c] * 81
            P = al.lean(np.repeat(world[None], len(r), 0), np.maximum(L[land[r, c]] - wide, 0), al.HOLD["land"])
            T = al.damp(A[r, c].astype(float), name)
            T /= T.sum(-1, keepdims=True)
            W, use, mine = np.zeros_like(P), np.zeros(len(r), bool), np.zeros(len(r), bool)
            for i in cc:
                k = (cc[i], round(lat[i], 1), round(lon[i], 1))
                if k not in known:
                    known[k] = customs(dict(cc=cc[i]), lat[i], lon[i], 0)
                s = known[k].get((name, kind))
                mine[i] = vernacular.local(dict(cc=cc[i]), lat[i], lon[i]) is not None
                if s:
                    W[i], use[i] = [s.get(q, 0) for q in choices], True
            if use.sum() < 30:
                continue
            P, W, T, who = P[use], W[use], T[use], np.array([cc.get(i, "") for i in np.flatnonzero(use)])
            if name == "wall":  # painted concrete and plaster look the same, and mappers use both words for either
                j, k = choices.index("plaster"), choices.index("concrete")
                for M in (P, W, T):
                    M[:, j] += M[:, k]
                    M[:, k] = 0
            for own, m in (("its own region", mine[use]), ("the country's", ~mine[use])):
                if m.sum() >= 30:
                    show(f"{name}, {kind}, {own}", P[m], W[m], T[m], who[m])
            if kind == "house" and "colour" not in name:
                for q in np.unique(who):
                    m = who == q
                    if m.sum() >= 4:
                        t, y = T[m].mean(0), W[m].mean(0)
                        apart.append((1 - np.minimum(t, y).sum(), q, name, int(m.sum()), t, y, choices))
    say = lambda v, words: ", ".join(f"{words[i]} {v[i]:.0%}" for i in np.argsort(-v)[:3] if v[i] > .04)
    print("\nfurthest apart: country, cells, counted | the program's")
    for d, q, name, n, t, y, words in sorted(apart, key=lambda v: -v[0])[:40]:
        print(f"{q} {name:11}{n:5}  {say(t, words)} | {say(y, words)}")


def show(what, P, W, T, who):
    _, inv, n = np.unique(who, return_inverse=True, return_counts=True)
    v = 1 / n[inv] * np.minimum(n[inv], 5)
    v /= v.sum()
    print(f"{what:40}{len(P):6,} {len(n):9}   " + "".join(f"{v @ T[np.arange(len(T)), M.argmax(-1)]:5.0%} {v @ np.minimum(M, T).sum(-1):4.0%}  " for M in (P * (1 - t) + W * t for t in (0, .25, .5, .75, 1))), flush=True)


if __name__ == "__main__":
    main()
