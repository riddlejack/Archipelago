"""The robes that lie over whoever sits (viewer/tools/robes.py) are in the file that the viewer reads, whole and on its grids."""

import gzip
import json
import re
import struct
from pathlib import Path

import numpy as np

VIEWER = Path(__file__).resolve().parent.parent / "viewer"


def above(Q, cell=0.02):
    """How high a cloth reaches over every spot of the floor."""
    t = (np.arange(8) + 0.5) / 8
    a, b = np.meshgrid(t, t, indexing="ij")
    fine = sum(w[..., None, None, None] * q for w, q in (((1 - a) * (1 - b), Q[:-1, :-1]), ((1 - a) * b, Q[:-1, 1:]), (a * (1 - b), Q[1:, :-1]), (a * b, Q[1:, 1:]))).reshape(-1, 3)
    at = np.floor(fine[:, [0, 2]] / cell).astype(int) + 50
    high = np.full((100, 100), -np.inf)
    np.maximum.at(high, (at[:, 0], at[:, 1]), fine[:, 1])
    x, z = np.meshgrid((np.arange(100) - 49.5) * cell, (np.arange(100) - 49.5) * cell, indexing="ij")
    return x, z, high


def test_robes_fit_the_viewers_grids():
    raw = gzip.decompress((VIEWER / "public/people/robes.bin").read_bytes())
    n = struct.unpack("<I", raw[:4])[0]
    doc, body = json.loads(raw[4 : 4 + n]), raw[4 + n :]
    cloth = (VIEWER / "src/person-cloth.ts").read_text()
    size = lambda part: [int(k) for k in re.search(rf"grid\(Part\.{part}, Set\.\w+, (\d+), (\d+)", cloth).groups()]
    acts = (VIEWER / "src/person-rig.ts").read_text()
    poses = [n for n in re.findall(r"'(\w+)'", re.search(r"LAYINGS = \[(.*?)\]", acts).group(1)) if not n.endswith("W")]
    assert {f"{r}-sit{p}" for r in ("gown", "chasuble", "chasuble2", "surplice") for p in poses} == set(doc["robes"])
    # what robes.py measured before it wrote them: hardly a quad goes through another where somebody before or beside them would see it
    assert all(f[0] < 1.5 and f[-1] <= 0.008 for f in doc["faults"].values()) and len(doc["faults"]) == 3 * len(poses)
    robes = {}
    for name in sorted(doc["robes"], key=lambda n: not n.startswith("gown")):
        start, shape = doc["robes"][name]
        gown = name.startswith("gown")
        cols, rows = size("SKIRT" if gown else "DRAPE")
        assert start % 4 == 0 and shape == [5, rows, cols + 1]
        assert len(doc["poses"][name.split("-")[1]]) == 2 and all(len(m) == 12 for m in doc["poses"][name.split("-")[1]])
        # each number is what a point differs from those before and above it: x, y, z, how much of it goes with the chest, how much sky it sees
        P = np.cumsum(np.cumsum(np.frombuffer(body, "<i2", int(np.prod(shape)), start).reshape(shape).astype(int), 1), 2)
        Q, share = np.moveaxis(P[:3], 0, -1) / 5000, P[3:] / 250
        robes[name] = Q
        # its first and last column are the same seam, and it stays about the body of whoever sits
        assert np.abs(Q[:, 0] - Q[:, -1]).max() < 0.002, name
        assert np.abs(Q[..., [0, 2]]).max() < 0.9 and -0.1 < Q[..., 1].min() and Q[..., 1].max() < 1.3, name
        assert 0 <= share.min() and share.max() <= 1 and share[1].mean() > 0.4, name
        if not gown:
            # no thread drawn out where a hem caught on something, a hem that runs round and not in long straight pieces, and no spike: two quads side by side
            # never lie back on one another, but for a few at a hem
            assert all(np.linalg.norm(np.diff(Q, axis=k), axis=-1).max() < most for k, most in ((0, 0.05), (1, 0.11))), name
            assert np.quantile(np.linalg.norm(np.diff(Q[-1], axis=0), axis=-1), 0.9) < 0.06, name
            N = np.cross(Q[1:, 1:] - Q[:-1, :-1], Q[1:, :-1] - Q[:-1, 1:])
            N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
            down, round_ = (N[1:] * N[:-1]).sum(-1), (N * np.roll(N, -1, 1)).sum(-1)
            assert (down < -0.8).mean() < 0.005 and (round_ < -0.8).mean() < 0.005, name
            # it does lie in folds, which run down it: the cloth turns through more than a right angle here and there going round, and seldom going down
            assert 0.02 < (round_ < 0).mean() < 0.08 and (down < 0).mean() < 0.02, name
            # from above no gown is seen on the lap: the robe that covers it is the higher of the two
            (x, z, high), (_, _, gown_) = above(Q), above(robes[f"gown-{name.split('-')[1]}"])
            lap = (np.abs(x) < 0.17) & (z > 0.15) & (z < 0.45) & np.isfinite(high + gown_)
            over = gown_[lap] - high[lap]
            assert len(over) > 100 and over.max() < 0.010, (name, over.max())
