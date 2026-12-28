"""Where a rough draft's trees stand, by the map of canopies."""
import json
import math
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
import { deflateSync } from 'zlib';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/canopy-');
buildSync({ stdin: { contents: "export * from './draft/canopy'; export { Frame, merc } from './draft/frame';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', outfile: dir + '/b.mjs' });
const { leaves, tops, Frame, merc } = await import(dir + '/b.mjs');
// a file whose every square has one tree of 12 m, four points in radius, at its point 100, 200
const SQUARE = new Uint8Array(512 * 512);
for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) if (Math.hypot(a, b) <= 4) SQUARE[(200 + b) * 512 + 100 + a] = Math.round(12 - 1.5 * Math.hypot(a, b));
const square = deflateSync(SQUARE), file = new Uint8Array(36000 + square.length), d = new DataView(file.buffer), asked = [];
file.set(square, 36000); d.setUint16(0, 0x4949); d.setUint16(2, 42, true); d.setUint32(4, 8, true);
const tags = [[256, 3, 1, 32768], [259, 3, 1, 8], [317, 3, 1, 1], [322, 3, 1, 512], [324, 4, 4096, 436], [325, 4, 4096, 16820]];
d.setUint16(8, tags.length, true);
tags.forEach(([t, k, n, v], i) => { const o = 10 + i * 12; d.setUint16(o, t, true); d.setUint16(o + 2, k, true); d.setUint32(o + 4, n, true); if (k === 3) d.setUint16(o + 8, v, true); else d.setUint32(o + 8, v, true); });
for (let i = 0; i < 4096; i++) { d.setUint32(436 + i * 4, 36000, true); d.setUint32(16820 + i * 4, square.length, true); }
globalThis.fetch = async (url, { headers }) => { const [, a, b] = /(\\d+)-(\\d+)/.exec(headers.Range); asked.push(/chm\\/(\\d+)\\.tif/.exec(url)[1]); return new Response(file.slice(+a, +b + 1), { status: 206 }); };
const at = [47.61, -122.33], f = new Frame(...at), got = await leaves(f, 520), all = 2 ** 10 * 32768, [u, v] = merc(...at);
const all_ = tops(got, () => false), first = all_[0], none = tops(got, (x, z) => Math.hypot(x - first[0], z - first[1]) < 8);
// where the map has that point
const [la, lo] = f.spot(first[0], first[1]), [a, b] = merc(la, lo), miss = [((a * all) % 512) - 100.5, ((b * all) % 512) - 200.5];
globalThis.fetch = async () => new Response('', { status: 404 });
console.log(JSON.stringify({ all: all_, none: none.length, miss, files: [...new Set(asked)], sea: await leaves(new Frame(0, -150), 520), pole: await leaves(new Frame(89.9, 0), 520) }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_every_tree_of_the_map_stands_where_it_stands_and_no_roof_is_one():
    got = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    cell = 1.19432857 * math.cos(math.radians(47.61))
    assert got["files"] == ["0212300302"]  # (Seattle's)
    assert 2 <= len(got["all"]) <= 9
    x = sorted({round(t[0]) for t in got["all"]})
    assert all(abs(b - a - 512 * cell) < 3 for a, b in zip(x, x[1:]))
    for _, _, h, r in got["all"]:
        assert h == 12 and abs(r - 4 * cell) < .4
    assert max(map(abs, got["miss"])) < .5  # points of the map, each most of a metre
    assert got["none"] == len(got["all"]) - 1  # leaves over a house are its roof
    assert got["sea"] is None and got["pole"] is None
