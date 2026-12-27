"""What a draft supposes of a house that nobody photographed: viewer/src/draft/guess.ts, and what looks.ts makes of it."""
import importlib.util
import json
import pathlib
import shutil
import subprocess

import numpy as np
import pytest
import shapely

ROOT = pathlib.Path(__file__).parent.parent
spec = importlib.util.spec_from_file_location("guess_count", ROOT / "viewer/tools/guess/count.py")
counting = importlib.util.module_from_spec(spec)
spec.loader.exec_module(counting)

RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync, readFileSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/guess-');
buildSync({ stdin: { contents: "export * from './draft/looks'; export * from './draft/guess'; export * from './draft/guess-table';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs', logLevel: 'error' });
const { count, guesses, supposing, standing, suiting, asSeen, TREES, TALL, KITS, COUNTED, SUPPOSED } = await import(dir + '/b.mjs'), { houses, places } = JSON.parse(readFileSync(0, 'utf8'));
const shapes = houses.map(({ id, p, ...props }) => ({ layer: 'building', kind: 3, id, p: [Float64Array.from(p)], props: { id, ...props } }));
const odds = (sort, wall, roof, high = 60) => [...sort, ...[0, 1, 2].flatMap(() => wall), ...[0, 1, 2].flatMap(() => roof), high];
const street = (n, o, more = () => ({})) => Array.from({ length: n }, (_, i) => ({ x: 70 * i, z: 0, area: 100, seed: 7919 * i + 13, year: 0, odds: o, ...more(i) }));
const share = (l, j, is) => { const v = supposing(l).filter(Boolean); return v.filter((s) => s[j] === is).length / v.length; };
const even = odds([50, 25, 25], [70, 30, 0, 0, 0], [50, 50]), brick = [-200, 200, -200, -200, -200, -200, ...Array(13).fill(0), -100, 100, -150, -150, 150];
const kit = [['town house', 18, 'gabled', 'house'], ['panel slab', 18, 'flat', 'flats'], ['german house', 16, 'gabled', 'house'], ['church', 19, 'gabled', 'church']].map(([family, wall, roof, use]) => ({ family, use, roof, share: 0.25, facts: Array.from({ length: 72 }, (_, i) => (i === 3 ? wall : 0.5)) })), fits = suiting(kit);
console.log(JSON.stringify({
  counted: Object.fromEntries([...count(shapes, places, 230)].map(([i, f]) => [houses[i].id, [...f]])), columns: COUNTED, edge: [...count(shapes, places, 230, 60)].map(([, f]) => f[18]),
  all: guesses(shapes, places, 230, 600, [48, 2], ['fr-paris', 'nowhere']).map(([, o]) => [o.length === SUPPOSED, o.slice(0, 3).reduce((a, b) => a + b, 0)]),
  trees: [...Object.values(TREES).flat(2), ...TALL].filter(([at, limit, low, high, leaf]) => at.length !== limit.length || low.length !== high.length || [...low, ...high].some((n) => (n < 0 ? -n > leaf.length : n >= at.length))).length, kits: Object.values(KITS).filter((k) => k.length !== 11).length,
  old: share(street(400, even), 2, 0), dated: share(street(400, even, () => ({ year: 1969 })), 2, 0), dug: share(street(400, even, () => ({ year: 1880 })), 2, 0), vast: share(street(400, odds([20, 20, 60], [100, 0, 0, 0, 0], [50, 50]), () => ({ area: 900 })), 2, 2),
  plain: share(street(400, even), 0, 1), seen: share(street(400, even, (i) => (i % 5 ? {} : { looks: brick })), 0, 1), told: share(street(400, even, () => ({ stuff: 'stone' })), 0, 1),
  photographed: supposing(street(5, even, (i) => ({ looks: i < 2 ? brick : undefined }))).map((s) => s === null), few: supposing(street(2, even)), untold: supposing([...street(5, even), { x: 0, z: 0, area: 90, seed: 4, year: 0 }])[5] !== null,
  high: [standing(street(9, even).map((l) => ({ ...l, told: 0, floors: 0 }))), standing(street(9, even).map((l, i) => ({ ...l, told: i % 2 ? 9 : 0, floors: 0 }))), standing([{ x: 0, z: 0, area: 90, seed: 4, year: 0, told: 0, floors: 0 }])],
  fits: [[0, 1, 0], [0, 0, 1], [1, 1, 2]].map((s) => kit.map((_, i) => fits(s, i))), as: asSeen([1, 0, 2]),
}));
"""


@pytest.fixture(scope="module")
def town():
    rng, houses = np.random.default_rng(3), []
    for i in range(-9, 10):  # a street of rows, a few slabs, sheds behind, one with a bent outline
        for j, (w, d, off) in enumerate(((7, 11, 0), (22, 12, 60), (4, 5, 25))):
            x, z = i * (w + (0 if j == 0 and i % 4 else 9)), off * (1 if i % 2 else -1) + rng.uniform(-1, 1) * (j > 0)
            g = shapely.affinity.rotate(shapely.box(x, z, x + w, z + d), 0 if j == 0 else float(rng.uniform(0, 90)))
            houses.append((dict(id=f"{i}/{j}", **({"height": 9. + j} if i % 3 == 0 else {"num_floors": 2} if i % 3 == 1 else {})), g))
    houses.append((dict(id="bent"), shapely.Polygon([(120, 120), (150, 120), (150, 132), (132, 132), (132, 150), (120, 150)])))
    return houses, rng.normal(0, 60, (40, 2))


@pytest.fixture(scope="module")
def said(town):
    if not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir():
        pytest.skip("needs node and the viewer's packages")
    ask = json.dumps(dict(houses=[{**p, "p": np.asarray(g.exterior.coords).ravel().tolist()} for p, g in town[0]], places=town[1].tolist()))
    return json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", input=ask, capture_output=True, text=True, check=True).stdout)


def test_the_browser_counts_what_the_forests_were_taught(town, said):
    ids, X = counting.count(*town)
    assert tuple(said["columns"]) == counting.COUNTED
    near = [i for i, (_, g) in enumerate(town[0]) if max(abs(g.centroid.x), abs(g.centroid.y)) < 195]
    assert len(near) > 40
    for i in near:
        assert said["counted"][ids[i]] == pytest.approx(X[i].tolist(), abs=.03), ids[i]


def test_shops_that_nobody_fetched_are_not_counted_as_missing(said):
    full = {k: v[18] for k, v in said["counted"].items()}
    assert max(said["edge"]) > max(full.values())


def test_its_table_is_whole(said):
    assert said["trees"] == 0 and said["kits"] == 0
    assert said["all"] and all(whole and 98 <= odds <= 102 for whole, odds in said["all"])


def test_houses_are_drawn_by_lot_and_what_is_known_wins(said):
    assert .55 < said["old"] < .8  # two chances in four, against one and one, drawn as if they were surer
    assert said["dated"] == 0 and said["dug"] == 1  # a register knows the year
    assert said["vast"] == 0  # no mere house covers 900 m²
    assert said["plain"] < .3 < said["seen"] and said["told"] == 0  # photos show a street of brick; and the register's stone is no brick
    assert said["photographed"] == [True, True, False, False, False]  # who was photographed is not guessed at
    assert said["few"] == [None, None] and said["untold"]


def test_a_house_nobody_measured_stands_as_high_as_such_houses_do(said):
    alone, among, unknown = said["high"]
    assert all(3.8 < h < 9.5 for h in alone) and 5 < np.mean(alone) < 7 and np.ptp(alone) > 1  # some higher, some lower
    assert among[1::2] == [0] * 4 and all(b > 1.05 * a for a, b in zip(alone[::2], among[::2]))  # and higher where its neighbors do
    assert unknown == [0]


def test_a_kits_house_is_held_against_it(said):
    old, slab, brick = said["fits"]
    assert old == [0, 12, 14, 20] and slab == [12, 0, 18, 20] and brick == [14, 18, 0, 20]
    v = said["as"]
    assert len(v) == 24 and v[1] == 0 > v[0] and v[19] == 0 > v[20] and v[23] == 0 > v[21] and not any(v[6:19])
