"""The streets of a town past its near ring: written as lines, laid out by the viewer as how far each spot lies from their edge."""
import json
import shutil
import subprocess
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import outskirts, squeeze
from photocopy.bundle import Writer
from photocopy.raster import Grid

VIEWER = Path(__file__).parents[1] / "viewer"


def seg(line, cls="residential", wide=8, **more):
    return SimpleNamespace(geom=shapely.LineString(line), props={"subtype": "road", "class": cls, "width_rules": [{"value": wide}], **more})


def town(share=.3, *segs):
    g = [Grid(512, 8), Grid(1024, 256)]
    wc = np.where(np.arange(256 * 256).reshape(256, 256) < share * 256 * 256, 50, 30)
    return SimpleNamespace(grids=g, data=dict(covers=[None, wc], mid=dict(segment=list(segs)), classes=[None, None]))


def test_only_a_town_has_them_and_only_its_streets(tmp_path):
    road = seg([(0, 0), (600, 400)])
    over = seg([(0, 0), (500, 0)], road_flags=[{"values": ["is_bridge"]}])
    others = [seg([(0, 0), (0, 500)], "footway"), seg([(0, 0), (300, 500)], country=True), over]
    assert outskirts.told(town(.01, road), Writer(tmp_path)) is None
    assert outskirts.told(town(.3, *others), Writer(tmp_path)) is None
    assert [w for _, w, _ in outskirts.lines(town(.3, road, *others))] == [8]


def test_paths_between_the_houses_go_along_and_sidewalks_do_not(tmp_path):
    road = seg([(0, 0), (600, 400)])
    w = town(.3, road, seg([(0, 0), (0, 500)], "footway"), seg([(9, 0), (9, 500)], "footway", subclass="sidewalk"), seg([(0, 0), (90, 0)], "steps"))
    assert [(wide, how) for _, wide, how in outskirts.paths(w)] == [(2.2, outskirts.WALK)]
    doc = outskirts.told(w, Writer(tmp_path))
    assert list(squeeze.unpack((tmp_path / doc["uses"]).read_bytes())) == [0, outskirts.WALK]
    assert len(outskirts.lines(w)) == 1  # (no tree steps back from a path, and no swell is flattened for one)


def test_a_street_keeps_its_width_where_the_near_ring_ends():
    here, there, on = seg([(0, 0), (500, 0)], id="a", fits=6.5), seg([(0, 0), (900, 0)], id="a"), seg([(900, 0), (1000, 0)], id="b", wide=14)
    w = town(.3, there, on)
    w.data["near"] = dict(segment=[here])
    w.data["mid"]["building"] = [SimpleNamespace(geom=shapely.box(800, z, 1000, z + 10), props={}) for z in (5, -15)]
    outskirts.fit(w, None)
    assert there.props["fits"] == 6.5
    assert on.props["fits"] == pytest.approx(2 * 5 - 2.2)  # ten metres from wall to wall


def test_trees_step_out_of_the_street_to_its_kerb():
    w = town(.3, seg([(-1000, 700), (1000, 700)], wide=10))
    P = np.array([[600, 702, 8, 1], [601, 702.5, 7, 1], [640, 696, 8, 1], [0, 0, 8, 1], [700, 720, 9, 1], [800, 700, 9, 1]], np.float32)
    Q, i = outskirts.lined(w, P, np.arange(6))
    assert list(i) == [0, 2, 3, 4]  # one of two that would stand side by side, and none for the one right on the line
    assert Q[:, 1] == pytest.approx([705.9, 694.1, 0, 720])
    assert P[0, 1] == 702


@pytest.mark.skipif(not (VIEWER / "node_modules/esbuild").exists() or not shutil.which("node"), reason="needs the viewer's packages")
def test_the_sheet_says_how_far_the_edge_is(tmp_path):
    lines = [[(-900, -700), (300, 100), (900, 90)], [(-200, 800), (-180, -900)]]
    w = town(.3, seg(lines[0], wide=9), seg(lines[1], wide=5), seg([(500, 700), (900, 700)], "footway"))
    doc = outskirts.told(w, Writer(tmp_path))
    for k in ("runs", "corners", "uses"):
        (tmp_path / f"{k}.raw").write_bytes(squeeze.unpack((tmp_path / doc[k]).read_bytes()))
    n, half = 1024, 1024
    (tmp_path / "go.mjs").write_text("""
import fs from 'fs'; import { createRequire } from 'module';
const [, , viewer, dir, step, n, half] = process.argv, { transformSync } = createRequire(viewer + '/')('esbuild');
fs.writeFileSync(dir + '/sums.mjs', transformSync(fs.readFileSync(viewer + '/src/outskirt-sums.ts', 'utf8'), { loader: 'ts' }).code);
const { streetSheet } = await import(dir + '/sums.mjs'), read = (f) => new Uint8Array(fs.readFileSync(dir + '/' + f)).buffer;
fs.writeFileSync(dir + '/sheet', streetSheet({ runs: new Uint16Array(read('runs.raw')), corners: new Int16Array(read('corners.raw')), uses: new Uint8Array(read('uses.raw')), step: +step, n: +n, half: +half }));
""")
    subprocess.run(["node", tmp_path / "go.mjs", VIEWER, tmp_path, json.dumps(doc["step"]), str(n), str(half)], check=True)
    got = np.frombuffer((tmp_path / "sheet").read_bytes(), np.uint8).reshape(n, n)
    x = (np.arange(n) + .5) * 2 * half / n - half
    X, Z = np.meshgrid(x, x)
    at = shapely.points(X.ravel(), Z.ravel())
    true = np.minimum(*(shapely.distance(at, shapely.LineString(q)) - wide / 2 for q, wide in zip(lines, (9, 5)))).reshape(n, n)
    walked = (np.abs(X - 700) < 150) & (np.abs(Z - 700) < 20)
    off = np.abs(Z - 700)[walked]
    laid = (got[walked] - 104.) / 8  # a path is slabs from edge to edge: never tar, and as wide as it is
    assert laid.min() > 0 and np.array_equal(laid[off < 5] < 2.8, off[off < 5] < 1.1)
    got = np.where((X > 480) & (Z > 660), 255, got)
    known = got < 255
    assert known[true < 6].all() and not known[true > 15].any()
    near = true < 6
    assert np.abs((got[near] - 104.) / 8 - true[near]).max() < .35  # a corner is rounded to a quarter of a metre


def test_a_street_has_no_hump_but_keeps_its_hill_and_its_bluff():
    w = town(.3, seg([(-1000, 700), (1000, 700)]), seg([(-1000, -700), (1000, -700)]))
    x, z = w.grids[1].centres()
    hill = .06 * x
    hump = 1.6 * np.exp(-((x - 100)**2 + (z - 700)**2) / 2 / 11**2)
    bluff = np.where((x > 300) & (z < 0), 14., 0.)
    w.ground = [None, (hill + hump + bluff).astype(np.float32)]
    assert outskirts.even(w) > 0
    left = w.ground[1] - hill
    assert left[z > 0].max() < .5 and np.abs(left[(z > 0) & (abs(x - 100) > 100)]).max() < .05
    np.testing.assert_allclose(left[z < 0], bluff[z < 0], atol=.1)


@pytest.mark.skipif(not (VIEWER / "node_modules/esbuild").exists() or not shutil.which("node"), reason="needs the viewer's packages")
def test_cars_and_paint_keep_clear_of_the_junctions(tmp_path):
    """A main street of twelve metres crossed by a one-way back street of eight, whose lines both run on across it as on the map."""
    (tmp_path / "go.mjs").write_text("""
import { createRequire } from 'node:module';
const [viewer, dir] = process.argv.slice(2);
await createRequire(viewer + '/package.json')('esbuild').build({ stdin: { contents: "export { outerLines, kerbside, rows, strokes, stretches, onFoot } from './outskirt-street'", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/o.mjs', define: { 'location.search': '""' } });
const { outerLines, kerbside, rows, strokes, stretches, onFoot } = await import(dir + '/o.mjs');
const step = .25, lines = [[[-200, 0], [200, 0], 12, 8], [[0, -200], [0, 200], 8, 1]];
const all = outerLines({ step }, new Uint16Array(lines.flatMap((l) => [2, l[2] / step])), new Int16Array(lines.flatMap((l) => [...l[0], ...l[1]].map((v) => v / step))), new Uint8Array(lines.map((l) => l[3])), 0, 0);
const edge = (x, z) => Math.min(Math.abs(z) - 6, Math.abs(x) - 4);
const doc = { place: { cc: 'US' }, traffic: { park: { none: 0 }, park_gap: .5, full: 1, against: 0, rules: { junction: 6 } } }, pick = (seed) => ({ kind: 'sedan', colour: seed % 7 });
const roads = { middle_colour: 'yellow', middle_town: ['double', 0, 0, .1], middle_from: 5.5, lane: [3, 9, .1], crossing: ['zebra', .6, .6, 3], crossing_share: 1, stop_line_width: .6 };
console.log(JSON.stringify(all.map((o) => ({ rows: rows(o), open: stretches(o, edge), folk: onFoot(o, 20, edge), cars: kerbside(o, doc, pick, 1, edge), paint: strokes(o, roads, false, edge) })).concat([{ twin: kerbside(all[0], doc, pick, 1, (x, z) => Math.min(edge(x, z), Math.abs(z - 9) - 6)) }])));
""")
    main, back, twin = json.loads(subprocess.run(["node", tmp_path / "go.mjs", VIEWER, tmp_path], check=True, capture_output=True, text=True).stdout)
    assert (main["rows"], back["rows"]) == (2, 2) and len(main["open"]) == len(back["open"]) == 2
    for street, across, half, other in ((main, "z", 6, 4), (back, "x", 4, 6)):
        cars, along = street["cars"], "x" if across == "z" else "z"
        assert len(cars) > 40
        assert all(half - 2.3 < abs(c[across]) < half - .9 for c in cars)  # at the kerb
        assert min(abs(c[along]) for c in cars) > other + 6  # and round the corner one sees who comes
        for side in (-1, 1):
            at = sorted(c[along] for c in cars if c[across] * side > 0)
            assert min(np.diff(at)) > 4.7
    assert all((np.sin(c["yaw"]) > .9) == (c["z"] > 0) for c in main["cars"])  # on the right, the way it drives
    assert all(np.cos(c["yaw"]) > .9 for c in back["cars"])  # one way
    for street, across, half in ((main, "z", 6), (back, "x", 4)):  # and people on both pavements, never on the tar nor in each other
        folk = street["folk"]
        assert len(folk) > 25 and {np.sign(p[across]) for p in folk} == {-1, 1}
        assert all(half + 1 < abs(p[across]) < half + 3.2 for p in folk)
        at = np.array([(p["x"], p["z"]) for p in folk])
        assert (np.hypot(*(at[:, None] - at[None]).T) + 9 * np.eye(len(at))).min() > .4
    paint = np.array(main["paint"]).reshape(-1, 12)
    yellow, broad = paint[paint[:, 6] == 1], paint[(paint[:, 4] == .6) & (paint[:, 11] == 0)]
    assert len(yellow) and np.abs(yellow[:, [1, 3]]).max() < .3 and np.abs(yellow[:, [0, 2]]).min() > 4 + 3 + 2
    assert len(broad) == 2 * len(np.unique(broad[:, 1].round(2))) and np.abs(broad[:, [0, 2]]).min() > 4 and np.abs(broad[:, [0, 2]]).max() < 11
    # beside another carriageway there is no kerb to stand at, and still one at the other side
    assert len(twin["twin"]) > 20 and all(c["z"] < 0 for c in twin["twin"])
