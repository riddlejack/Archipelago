"""The robes that lie over whoever sits (viewer/tools/robes.py) are in the file the viewer reads, whole and on its grids."""

import gzip
import json
import re
import struct
from pathlib import Path

import numpy as np

VIEWER = Path(__file__).resolve().parent.parent / "viewer"


def test_robes_fit_the_viewers_grids():
    raw = gzip.decompress((VIEWER / "public/people/bodies.bin").read_bytes())
    n = struct.unpack("<I", raw[:4])[0]
    doc, body = json.loads(raw[4 : 4 + n]), raw[4 + n :]
    cloth = (VIEWER / "src/person-cloth.ts").read_text()
    num = lambda k: int(re.search(rf"\b{k} = (\d+)", cloth).group(1))
    assert {f"{r}-{p}" for r in ("gown", "chasuble", "chasuble2", "chasuble3", "surplice", "surplice2") for p in ("sitFold", "sitKnees")} <= set(doc["robes"])
    for name in doc["robes"]:
        start, kind, shape = doc["parts"][f"robe-{name}"]
        gown = name.startswith("gown")
        assert start % 4 == 0 and kind == "i2" and shape == [num("KR" if gown else "DR"), num("KC" if gown else "DC") + 1, 8]
        P = np.frombuffer(body, "<i2", int(np.prod(shape)), start).reshape(shape) / 5000
        # its first and last column are the same seam, its normals are whole, and it stays about the body
        assert np.abs(P[:, 0, :3] - P[:, -1, :3]).max() < 0.002, name
        assert np.abs(np.linalg.norm(P[..., 3:6], axis=-1) - 1).max() < 0.01, name
        assert np.abs(P[..., [0, 2]]).max() < 1 and -0.1 < P[..., 1].min() and P[..., 1].max() < 1.75, name
        assert 0 <= P[..., 6:].min() and P[..., 6:].max() <= 1 and P[..., 7].mean() > 0.4, name
        if not gown:
            # no thread drawn out where a hem caught on something, and no spike: two quads side by side never lie back on one another, but for a few at a hem
            assert all(np.linalg.norm(np.diff(P[..., :3], axis=k), axis=-1).max() < most for k, most in ((0, 0.06), (1, 0.21))), name
            Q = P[..., :3]
            N = np.cross(Q[1:, 1:] - Q[:-1, :-1], Q[1:, :-1] - Q[:-1, 1:])
            N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
            assert ((N[1:] * N[:-1]).sum(-1) < 0).mean() < 0.02 and ((N * np.roll(N, -1, 1)).sum(-1) < 0).mean() < 0.02, name
