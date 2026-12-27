"""python bake.py KEY.npz HEIGHTS.npz KITS [--without TOWN,TOWN...] [--out FILE]: writes viewer/src/draft/guess-table.ts, the forests that viewer/src/draft/guess.ts asks what a house nobody photographed is like.

KEY.npz has one row for each house that was seen in a passer-by's photo: `counted`, what count.py makes of it on Overture's map; `lat`, `lon` and `town`; `sort`, `wall` and `roof`, the odds of
each answer (all on one where somebody looked, else what a network said of the picture; noughts where it was not to be seen); `sure`, how much the row counts. It is not in this repository: its pictures are other people's, of exact
places. KITS: the folder with the kits and their index.json. Needs lightgbm, which the tool itself does not.

HEIGHTS.npz has one row for each of some thousand houses that Overture tells the height or the floors of: `counted`, `lat`, `lon`, `town`, and `high`, its metres. The forest made of them is asked where a town
tells of none, so it is not given what the neighbors' heights are.

A forest for the sort of house, and then one for its walls and one for its roof that are told the sort: each house is in those three times, once for every sort it may be of."""
import argparse
import json
import re
from functools import lru_cache
from pathlib import Path

import lightgbm as lgb
import numpy as np
from count import COUNTED

DRAFT = Path(__file__).parents[2] / "src" / "draft"
KIND = {14: 2, 15: 2, 16: 1, 17: 2, 18: 0, 19: 3, 22: 4, 23: 0, 24: 3, 25: 3}  # looks.ts: KIND


class Kits:
    """What each kit builds, as looks.ts would tell it, and which one a region has."""

    def __init__(self, folder: Path):
        self.folder, self.index, said = folder, json.loads((folder / "index.json").read_text()), (DRAFT / "registers.ts").read_text()
        self.block, self.house = (re.compile(re.search(rf"^const {n} = /(.*)/;$", said, re.M).group(1)) for n in ("BLOCK", "HOUSE"))

    @lru_cache(None)
    def mix(self, name: str) -> np.ndarray:
        o = np.zeros(11)
        for k in json.loads((self.folder / f"{name}.json").read_text())["houses"]:
            if k["use"] in ("house", "flats", "shop", "office"):
                f = k["family"]
                o[[5 if re.search("glass|curtain|window wall", f) else KIND.get(int(k["facts"][3]), 0), 6 + (k["roof"] != "flat"), 8 + (1 if self.block.search(f) else 2 if self.house.search(f) else 0)]] += k["share"]
        return np.round(100 * o / max(o[:6].sum(), 1e-9)) / 100

    def at(self, table: str, lat: float, lon: float) -> str:
        t = self.index[table]
        row, j = t["rows"][min(int((t["north"] - lat) / t["step"]), len(t["rows"]) - 1)], int(((lon - t["west"]) % 360) / t["step"])
        for kit, n in zip(row[::2], row[1::2]):
            if (j := j - n) < 0:
                break
        return self.index["kits"][kit]["id"]


def forest(X: np.ndarray, P: np.ndarray, w: np.ndarray) -> list[list[dict]]:
    n = P.shape[1]
    m = (P * w[:, None]).ravel()
    k = m > .01
    how = dict(objective="multiclass", num_class=n, learning_rate=.07, num_leaves=5, min_data_in_leaf=12, feature_fraction=.3, bagging_fraction=.7, bagging_freq=1, lambda_l2=5, verbose=-1, seed=5, num_threads=2)
    trees = lgb.train(how, lgb.Dataset(np.repeat(X, n, 0)[k], np.tile(np.arange(n), len(X))[k], weight=m[k]), 110).dump_model()["tree_info"]
    return [trees[i::n] for i in range(n)]


def heights(X: np.ndarray, high: np.ndarray, w: np.ndarray) -> list[dict]:
    """The logarithm of a house's height; by the middle one of such houses and not by their mean, which one tower would lift."""
    X = X.copy()
    X[:, COUNTED.index("high150")] = -1
    how = dict(objective="l1", learning_rate=.08, num_leaves=8, min_data_in_leaf=25, feature_fraction=.4, bagging_fraction=.7, bagging_freq=1, lambda_l2=5, verbose=-1, seed=5, num_threads=2)
    return lgb.train(how, lgb.Dataset(X, np.log(high), weight=w), 130).dump_model()["tree_info"]


def short(v: float, digits: int) -> str:
    return re.sub(r"^(-?)0\.", r"\1.", f"{float(v):.{digits}g}".replace("e-0", "e-").replace("e+0", "e"))


def told(tree: dict) -> str:
    forks, leaves = [], []

    def walk(q: dict) -> int:
        if "leaf_value" in q:
            leaves.append(q["leaf_value"])
            return -len(leaves)
        i = len(forks)
        forks.append(None)
        forks[i] = (q["split_feature"], q["threshold"], walk(q["left_child"]), walk(q["right_child"]))
        return i
    if walk(tree["tree_structure"]) < 0:  # (a tree that found nothing to ask)
        return f"[[0],[1e9],[-1],[-1],[{short(leaves[0], 3)}]]"
    rows = [str(f[0]) for f in forks], [short(f[1], 5) for f in forks], [str(f[2]) for f in forks], [str(f[3]) for f in forks], [short(v, 3) for v in leaves]
    return f"[{','.join('[' + ','.join(r) + ']' for r in rows)}]"


def main() -> None:
    a = argparse.ArgumentParser()
    a.add_argument("key")
    a.add_argument("heights")
    a.add_argument("kits", type=Path)
    a.add_argument("--without", default="")
    a.add_argument("--out", type=Path, default=DRAFT / "guess-table.ts")
    o = a.parse_args()
    kits = Kits(o.kits)

    def rows(name: str) -> tuple[dict, np.ndarray, np.ndarray]:
        """What a key holds, what the forests are given of it, and how much a town's houses count: forty of one town are not forty witnesses."""
        K = dict(np.load(name))
        keep = ~np.isin(K["town"], o.without.split(","))
        K = {n: v[keep] for n, v in K.items()}
        assert K["counted"].shape[1] == len(COUNTED)
        share = np.array([np.r_[kits.mix(kits.at("city", *p)), kits.mix(kits.at("suburb", *p))] for p in zip(K["lat"], K["lon"])])
        _, town, many = np.unique(K["town"], return_inverse=True, return_counts=True)
        return K, np.c_[K["counted"], share, K["lon"], K["lat"]], 1 / np.sqrt(many[town])
    K, X, w = rows(o.key)
    # (few of the key's towns are in North America, which builds like nowhere else: each counts four times, or its boards and bricks are lost among the plaster of the rest)
    w = w * K["sure"] * np.where((K["lat"] > 24) & (K["lon"] < -55), 4, 1)
    H, tall, much = rows(o.heights)
    each = np.concatenate([np.c_[X, np.tile(np.eye(3)[t], (len(X), 1))] for t in range(3)])
    after = np.concatenate([w * K["sort"][:, t] for t in range(3)])
    k = after > .02
    trees = {"sort": forest(X, K["sort"], w), **{n: forest(each[k], np.tile(K[n], (3, 1))[k], after[k]) for n in ("wall", "roof")}}
    high = heights(tall, H["high"], much)
    ids = [r["id"] for r in kits.index["kits"]]
    mixes = {"": np.round(100 * np.mean([kits.mix(i) for i in ids], 0)), **{i: 100 * kits.mix(i) for i in ids}}
    said = ",\n".join(f"{n}: [\n" + ",\n".join("[" + ",".join(told(t) for t in of) + "]" for of in f) + "]" for n, f in trees.items())
    o.out.write_text(f"""// Baked by viewer/tools/guess/bake.py from {int((K['sure'] == 1).sum())} houses that somebody looked at in passers-by's photos (Mapillary), {int((K['sure'] < 1).sum())} more that a network looked at, and what Overture's map says of them; and from {len(H['high'])} whose height it tells.
// Only forks and odds are kept: no photo and no place.
/** One tree: which count each fork asks for, up to where it goes left, where left and where right (a leaf where that is under 0, counted from -1), and what the leaves are worth. */
export type Tree = [number[], number[], number[], number[], number[]];
/** Of what each kit builds: hundredths of plaster, brick, wood, stone, metal, glass; flat, pitched; old, block, house. */
export const KITS: Record<string, number[]> = {{ {', '.join(f"'{n}': [{', '.join(str(int(round(v))) for v in m)}]" for n, m in mixes.items())} }};
export const TREES: {{ sort: Tree[][]; wall: Tree[][]; roof: Tree[][] }} = {{ {said} }};
/** The logarithm of a house's height in metres, to the top of its roof: a sum over these. */
export const TALL: Tree[] = [{",".join(told(t) for t in high)}];
""")


if __name__ == "__main__":
    main()
