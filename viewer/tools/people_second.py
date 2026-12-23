"""The heads, hands and feet of the second row: those who stand 6 to 22 m off, where a head is fifty pixels or fewer.

    python tools/people_second.py public/people/people.bin

Adds to the pack that people.py makes (which calls this at its end) a list of triangles between the near ones and the middle ones, on the
near ones' own points: `second`, `handSecond` and `footSecond`. Run again it replaces them. Needs nothing but numpy.
"""
import gzip
import json
import struct
import sys
from pathlib import Path

import numpy as np

from thin import rimmed, thin

HEAD, HAND, FOOT = 800, 170, 130  # triangles of half a head (2230 near, 108 at the middle distance), of a hand and of a foot
TYPES = {"f4": "<f4", "i2": "<i2", "u2": "<u2", "i1": "i1", "u1": "u1"}
bell = lambda x, m, s: np.exp(-(((x - m) / s) ** 2))
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
EYE_Y = 1.6325  # as in people.py


def add(path):
    raw = gzip.decompress(Path(path).read_bytes())
    size = struct.unpack_from("<I", raw)[0]
    doc, body = json.loads(raw[4 : 4 + size]), raw[4 + size :]

    def part(name):
        at, kind, shape = doc["parts"][name]
        return np.frombuffer(body, TYPES[kind], int(np.prod(shape)), at).reshape(shape)

    run = lambda name: np.cumsum(part(name).astype(np.int64), -1).astype(TYPES[doc["parts"][name][1]])  # kept as steps from point to point
    P = run("at").T / doc["metre"] + [0, 1.5, 0]
    T = part("near")[: doc["near"][0]].reshape(-1, 3).astype(int)
    one = np.arange(len(P))
    one[: doc["head"]] = part("one")
    ways = run("ways").transpose(0, 2, 1) / 127 * part("size")[:, None, None]
    n = doc["head"]
    X = np.array([P] + [P + s * 0.8 * ways[k] for k in range(4) for s in (-1, 1)])[:, :n]
    M = P[:n]
    # a seam of the picture stays as it is, or the skin on both sides of it would slide
    seam = np.bincount(one[:n], minlength=n)[one[:n]] > 1
    line = rimmed(one[T], n)[one[:n]]
    line[np.abs(M[:, 0]) < 1e-5] = 1
    ax, fore = np.abs(M[:, 0]), M[:, 2] > 0.03
    weight = 0.5 + 1.0 * fore + 5 * bell(ax, 0.031, 0.018) * bell(M[:, 1], EYE_Y, 0.012) * fore + 7 * bell(ax, 0, 0.030) * bell(M[:, 1], 1.565, 0.013) * fore
    out = {"second": thin(T, X, weight, HEAD, seam, line)}
    ht, ft = part("handNear").reshape(-1, 3).astype(int), part("footNear").reshape(-1, 3).astype(int)
    hands = run("handAt").transpose(0, 2, 1) / doc["metre"]
    out["handSecond"] = thin(ht, hands, np.ones(hands.shape[1]), HAND, np.zeros(hands.shape[1], bool), rimmed(ht, hands.shape[1]))
    foot = run("footAt").T / doc["metre"]
    out["footSecond"] = thin(ft, foot[None], np.ones(len(foot)), FOOT, np.zeros(len(foot), bool), rimmed(ft, len(foot)))

    # they go last, so that whatever was there keeps its place
    body = body[: min([doc["parts"][k][0] for k in out if k in doc["parts"]] or [len(body)])]
    for k, t in out.items():
        doc["parts"][k] = [len(body), "u2", [int(t.size)]]
        b = t.astype("<u2").tobytes()
        body += b + b"\0" * (-len(b) % 4)
    head = json.dumps(doc, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    Path(path).write_bytes(gzip.compress(struct.pack("<I", len(head)) + head + body, 9, mtime=0))
    print({k: len(t) for k, t in out.items()}, "seam points", int(seam.sum()), Path(path).stat().st_size)


if __name__ == "__main__":
    add(sys.argv[1])
