"""Numbers packed small come back to the bit, here and in the viewer."""

import gzip
import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

from photocopy import squeeze
from photocopy.bundle import Writer
from photocopy.gltf import Bundle

VIEWER = Path(__file__).parent.parent / "viewer"


def lists() -> dict[str, np.ndarray]:
    r = np.random.default_rng(1)
    n = 6000
    quads = (np.arange(n)[:, None] * 4 + [0, 1, 2, 0, 2, 3]).astype(np.uint32)
    walk = np.cumsum(r.normal(0, .3, (n, 9)), 0).astype(np.float32)
    trees = np.zeros(n, dtype=[("p", "<f4", 3), ("a", "u1", 4), ("c", "u1", 4)])
    trees["p"], trees["a"] = walk[:, :3], r.integers(0, 255, (n, 4))
    return dict(triangles=quads.ravel(), corners=walk, whole=(walk * 100).astype(np.int16).T, trees=trees, noise=r.integers(0, 256, 9000).astype(np.uint8), few=np.arange(5, dtype=np.uint32), none=np.zeros((0, 3), np.float32),
                turns=np.round(np.sin(walk) * 127).astype(np.int8), bits=np.array([0, 2 ** 32 - 1, 2 ** 31, 1] * 200, np.uint32))


def test_every_list_comes_back():
    for name, a in lists().items():
        b = squeeze.pack(a)
        assert squeeze.unpack(b) == np.ascontiguousarray(a).tobytes(), name
        assert len(b) <= len(gzip.compress(a.tobytes(), 6)) * 1.02 + 32, name
    assert len(squeeze.pack(lists()["triangles"])) < len(gzip.compress(lists()["triangles"].tobytes())) / 10
    assert squeeze.unpack(gzip.compress(b"as before")) == b"as before"


def land(n=128):
    z, x = np.mgrid[:n, :n]
    return (40 * np.sin(x / 19) * np.cos(z / 23) + np.random.default_rng(2).normal(0, .02, (n, n))).astype(np.float32)


def test_heights_are_what_they_were(tmp_path):
    W, h = Writer(tmp_path), land()
    d = W.u16("h", h)
    got = Bundle({}, {d["file"]: (tmp_path / d["file"]).read_bytes()}).heights(d)
    assert np.abs(got - h).max() < .001


def test_rounding_keeps_what_one_sees():
    a = np.array([[1234.56789, .123456], [-3.00001, -1]])
    b = squeeze.rounded(a, [1 / 1024, 1 / 16384])
    assert np.abs(b - a).max(0).tolist() < [1 / 2000, 1 / 30000] and squeeze.rounded(np.array([-16648244.0, 7]), 1 / 1024).tolist() == [-16648244, 7]


@pytest.mark.skipif(not shutil.which("node") or not (VIEWER / "node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_the_viewer_reads_the_same(tmp_path):
    W = Writer(tmp_path)
    want = {W.bin(k, a): np.ascontiguousarray(a).tobytes() for k, a in lists().items()}
    h = land()
    d = W.u16("land", h)
    want[d["file"]] = squeeze.unpack((tmp_path / d["file"]).read_bytes())
    for k, v in want.items():
        (tmp_path / f"{k}.raw").write_bytes(v)
    (tmp_path / "read.mjs").write_text("""
import { createRequire } from 'node:module'; import fs from 'node:fs'; import zlib from 'node:zlib';
const [,, viewer, dir, names] = process.argv, { transformSync } = createRequire(viewer + '/x.js')('esbuild');
fs.writeFileSync(dir + '/sums.mjs', transformSync(fs.readFileSync(viewer + '/src/squeeze-sums.ts', 'utf8'), { loader: 'ts' }).code);
const { wayOf, unturn } = await import(dir + '/sums.mjs');
for (const n of JSON.parse(names)) {
  const f = fs.readFileSync(dir + '/' + n), way = wayOf(new Uint8Array(f.subarray(0, 22))), b = new Uint8Array(zlib.gunzipSync(f)), raw = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
  if (Buffer.compare(Buffer.from(way ? unturn({ raw, way }) : raw), fs.readFileSync(dir + '/' + n + '.raw'))) { console.log(n, way); process.exit(1); }
}
""")
    r = subprocess.run(["node", tmp_path / "read.mjs", VIEWER, tmp_path, json.dumps(list(want))], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
