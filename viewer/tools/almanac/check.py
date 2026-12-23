#!/usr/bin/env python3
"""How well does the almanac guess a place it knows nothing of? Every quarter degree with enough described things is hidden in turn,
guessed from what lies round it, and held against what was counted there.

  python viewer/tools/almanac/check.py SCRATCH [tune]
  python viewer/tools/almanac/check.py SCRATCH loud

`right`: how often a thing drawn there is what was called likeliest. `alike`: how much of the two mixes is the same, 1 for all of it.
What was counted there leans to the odd (almanac.LOUD, which `loud` measures), and the guess here is made without mending that.
Beside it stand what one mix for the whole world and one for each land would have scored.
"""
import sys
from itertools import product
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
from photocopy import almanac as al
from photocopy.almanac import grid


def score(P, T):
    n = T.sum(-1)
    w, q = np.minimum(n, 200) ** .5, T / n[:, None]
    w = w / w.sum()
    return float(w @ q[np.arange(len(q)), P.argmax(-1)]), float(w @ np.minimum(P, q).sum(-1)), float(-w @ (q * np.log(np.maximum(P, 1e-4))).sum(-1))


def loud(scratch: Path):
    """How many times more often than its share each choice is told where hardly anything is, against where nearly all is."""
    import pyarrow.parquet as pq
    from overture import cells, codes
    land = grid.lands()[0].ravel()
    of = {"facade_material": ("wall", al.OF_WALL), "roof_material": ("roof", al.OF_ROOF), "roof_shape": ("roof_shape", al.OF_SHAPE)}
    got = {c: [] for c in of}
    for p in sorted((scratch / "buildings").glob("*.parquet")):
        if not p.stat().st_size:
            continue
        t = pq.read_table(p, columns=["lat", "lon", *of])
        box = np.floor(t["lat"].to_numpy() * 100).astype(np.int64) * 40000 + np.floor(t["lon"].to_numpy() * 100).astype(np.int64)
        for c, (_, words) in of.items():
            v = codes(t, c, lambda s: words.get(s, -1))
            got[c].append(np.stack([box, land[cells(t)], v])[:, v >= 0])
    for c, (name, _) in of.items():
        (box, where, v), choices = np.concatenate(got[c], 1), al.TABLES[name][1]
        _, i, n = np.unique(box, return_inverse=True, return_counts=True)
        # each hundredth of a degree has one vote
        vote = lambda m: np.bincount(where[m] * len(choices) + v[m], 1 / n[i][m], (land.max() + 1) * len(choices)).reshape(-1, len(choices))
        thin, thick = vote(n[i] <= 5), vote(n[i] >= 100)
        weigh = np.sqrt(np.minimum(thin.sum(1), 5 * thick.sum(1))) * (thin.sum(1) >= 30) * (thick.sum(1) >= 5)
        a, b = (weigh @ (x / np.maximum(x.sum(1, keepdims=True), 1e-9)) / weigh.sum() for x in (thin, thick))
        print(name, f"({(weigh > 0).sum()} lands)", ", ".join(f"{q} {x / max(y, 1e-4):.1f}" for q, x, y in zip(choices, a, b)))


def main():
    if sys.argv[2:] == ["loud"]:
        return loud(Path(sys.argv[1]))
    land, _ = grid.lands()
    scratch, tune = Path(sys.argv[1]), len(sys.argv) > 2
    print(f"{'':34}{'cells':>7}   the world      its land       the almanac")
    trust = []
    for name, (kinds, choices) in al.TABLES.items():
        N = np.load(scratch / f"{name}.npy")
        for k, kind in enumerate(kinds):
            A = N[:, :, k]
            r, c = np.nonzero(A.sum(-1) >= 20)
            if len(r) < 30:
                continue
            T = A[r, c]
            P, much = grid.guess(A, land, r, c)
            W, _ = grid.guess(A, land * 0, r, c, hold=dict(al.HOLD, wide=1e9, round=1e9))
            L, _ = grid.guess(A, land, r, c, hold=dict(al.HOLD, wide=1e9, round=1e9))
            print(f"{name + ' of ' + kind:34}{len(r):7,}   " + "   ".join(f"{a:5.0%} {b:5.0%}" for a, b, _ in (score(W, T), score(L, T), score(P, T))), flush=True)
            trust.append(np.column_stack([much, np.minimum(P, T / T.sum(-1, keepdims=True)).sum(-1)]))
            if tune and kind in ("house", "residential"):
                best = sorted((score(grid.guess(A, land, r, c, hold=dict(al.HOLD, land=a, wide=b, round=d))[0], T)[2], a, b, d) for a, b, d in product((3, 6, 12), (3, 6, 12), (1.5, 3, 6)))
                print("   best land, wide, round:", *best[:3])
    t = np.vstack(trust)
    print("evidence near and how alike the guess was:", ", ".join(f"{a:g} to {b:g}: {t[m, 1].mean():.2f}" for a, b in zip((0, .5, 2, 5, 10, 20), (.5, 2, 5, 10, 20, 1e9)) if (m := (t[:, 0] >= a) & (t[:, 0] < b)).sum() > 20))


if __name__ == "__main__":
    main()
