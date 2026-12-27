"""What a photo shows of a house (photocopy/looks.py), and what a draft makes of it (viewer/src/draft/looks.ts)."""
import json
import pathlib
import shutil
import subprocess

import numpy as np
import pytest
import shapely

from photocopy import almanac, looks

ROOT = pathlib.Path(__file__).parent.parent
# a camera that looks level and north: its x is east, its y is down, its z is north
NORTH = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)
LOOKING = dict(round=False, camera_type="perspective", camera_parameters=[.6, 0, 0], computed_compass_angle=0, quality_score=1, R=NORTH)
HOUSE = ("a", shapely.box(-5, -30, 5, -20), 8.0)  # twenty metres north of the middle: z runs south


def test_a_photo_is_aimed_at_the_wall_it_looks_at():
    here, behind, away = dict(LOOKING, x=0., z=0.), dict(LOOKING, x=0., z=-50.), dict(LOOKING, x=0., z=0., computed_compass_angle=180)
    got = looks.aimed([HOUSE], [away, behind, here])
    assert [(i, j) for i, j, _, _ in got] == [(0, 2)]
    assert {round(float(q[1])) for q in got[0][2:]} == {-20}
    # and not through another house
    assert {i for i, *_ in looks.aimed([HOUSE, ("b", shapely.box(-8, -12, 8, -8), 8.0)], [here])} == {1}


def test_a_house_is_cut_out_level_and_the_right_way_round():
    w, h, f = 1000, 750, 600
    im = np.full((h, w, 3), 200, np.uint8)
    for x0, x1, c in ((-5, 0, (255, 0, 0)), (0, 5, (0, 0, 255))):  # its left half red, its right half blue, from 2 m under the eye to 6 m over it
        im[int(h / 2 - 6 / 20 * f):int(h / 2 + 2 / 20 * f), int(w / 2 + x0 / 20 * f):int(w / 2 + x1 / 20 * f)] = c
    p = looks.cut(dict(LOOKING, x=0., z=0.), im, np.array([5., -20.]), np.array([-5., -20.]), 9.)
    k = looks.SIDE
    assert tuple(p[k // 2, k // 3]) == (255, 0, 0) and tuple(p[k // 2, 2 * k // 3]) == (0, 0, 255)
    assert (p[2, k // 2] == 200).all()  # sky over it
    assert looks.cut(dict(LOOKING, x=0., z=-14.), im, np.array([5., -20.]), np.array([-5., -20.]), 24.) is None  # too near to see its top


def test_a_top_that_was_cut_off_is_no_flat_roof():
    k = looks.SIDE
    sky, none = np.full((k, k, 3), 90, np.uint8), np.random.default_rng(0).integers(0, 200, (k, k, 3), np.uint8)
    sky[:k // 3] = 220
    assert looks._topped(sky) and not looks._topped(none)
    assert not looks._topped(np.full((k, k, 3), 127, np.uint8))  # where the photo ends


def test_its_words_fit_together():
    W = looks._words()
    for q, n in (("wall", len(looks.WALLS)), ("hue", len(almanac.PAINTS)), ("roof", len(looks.ROOFS)), ("sort", len(looks.SORTS))):
        assert W[f"{q}_to"].shape == (n, W[f"{q}_of"].max() + 1) and W[f"{q}_fix"].shape == (1 + 2 * n,) and W[q].shape == (len(W[f"{q}_of"]), 768)


RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/looks-');
buildSync({ stdin: { contents: "export * from './draft/looks';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs', logLevel: 'error' });
const { resembling, clad, ages } = await import(dir + '/b.mjs');
const house = (family, wall, roof, share, hue = [0.7, 0.66, 0.55]) => ({ family, use: 'house', where: 'centre', share, roof, facts: Array.from({ length: 72 }, (_, i) => (i < 3 ? hue[i] : i === 3 ? wall : 0)) });
const plain = [house('render', 18, 'gabled', 0.9), house('brick', 16, 'gabled', 0.1, [0.3, 0.1, 0.06])];
// (what the photos say: render, brick, wood, stone, metal, glass; thirteen colors; flat, pitched; old, block, house)
const says = (wall, roof, sort = 0) => [...[0, 1, 2, 3, 4, 5].map((i) => (i === wall ? 200 : -200)), ...Array(13).fill(0), roof ? -100 : 55, roof ? 100 : -55, ...[0, 1, 2].map((i) => (i === sort ? 150 : -150))];
const brick = Array(12).fill(says(1, 1)), L = resembling(plain, brick), few = resembling(plain, brick.slice(0, 2));
const kits = { near: { id: 'near', houses: [house('render', 18, 'gabled', 1)] }, far: { id: 'far', houses: [1, 2].map((i) => house('stepped gable', 16, 'gabled', i / 3, [0.3, 0.1 * i, 0.06])) } };
const own = { id: 'own', houses: [house('town house', 18, 'gabled', 0.8), house('half-timbered', 18, 'gabled', 0.2)] }, rows = [{ id: 'near' }, { id: 'far' }], get = async (r) => kits[r.id];
kits.city = { id: 'city', houses: [1, 2, 3].map((i) => house('panel slab', 18, 'flat', i / 6)) };
const slabs = Array(12).fill(says(0, 0, 1)), built = await clad(own, slabs, [...rows, { id: 'city' }], get), S = resembling(built.kit.houses, slabs);
const turned = (area) => Array.from({ length: 100 }, (_, i) => S.instead(0, area, false, [1, 1, 1, (i + 0.5) / 100, 0.5])).filter(Boolean).length;
const census = [0.3, 0.2, 0.5], told = await clad(own, [], [{ id: 'city' }], get, census), A = resembling(told.kit.houses, [], census);
const share = (row) => { const n = Array.from({ length: 200 }, (_, i) => A.instead(0, 150, row, [1, 1, 1, (i * 0.618) % 1, (i * 0.414) % 1])).filter(Boolean); return [n.length / 200, n.every((f) => f(2) < f(0))]; };
const from = await clad(own, brick, rows, get), kept = await clad({ id: 'own', houses: plain }, Array(12).fill(says(0, 1)), rows, get);
console.log(JSON.stringify({ mix: L.mix, own: [L.against(says(1, 1), 0), L.against(says(1, 1), 1)], turned: Array.from({ length: 100 }, (_, i) => L.instead(0, 100, false, [(i + 0.5) / 100, 0.5, 0.5, 0.5, 0.5])).filter((f) => f && f(1) < f(0)).length, stays: L.instead(1, 100, false, [0, 0.5, 0.5, 0.5, 0.5]), few: few.instead(0, 100, false, [0, 0, 0, 0, 0]), flat: [L.flat(says(1, 1)), L.flat(says(1, 0))], none: resembling(plain, []),
  from: from.from, added: from.kit.houses.slice(2).map((k) => [k.family, k.facts[3], k.facts[1], k.share]), kept: kept.from,
  slabs: built.from, lent: built.kit.houses.slice(2).map((k) => k.family), blocks: S.mix[9], turns: turned(300),
  census: [told.from, A.mix.slice(8).map((m) => m[1]), share(false), share(true)], places: [await ages(48.14, 11.58, 'DE'), await ages(41.24, -81.45, 'US'), await ages(35.6, 139.6, 'JP')] }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_a_street_of_brick_is_drawn_of_brick():
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    render, brick = out["mix"][:2]
    assert brick[0] == pytest.approx(.1) and brick[1] > .5 and render[1] < .5
    assert out["own"][0] > out["own"][1] == 0  # the one that was seen, of what it was seen to be
    assert out["turned"] == pytest.approx(100 * (1 - render[1] / render[0]), abs=1) and out["stays"] is None  # and of those that weren't, as many as it takes for the street's mix
    assert out["few"] is None and out["none"] is None  # two houses are no street
    assert out["flat"] == [False, False]  # nothing in the region is flat, and one photo that shows no roof doesn't settle it
    assert out["from"] == ["far"] and out["added"] == [["town house", 16, pytest.approx(.2), pytest.approx(.2)]]  # its own houses, of brick as the next region has it: no stepped gables, and no timber frame of brick
    assert out["slabs"] == ["city"] and out["lent"] == ["panel slab"] * 3 and out["blocks"][1] > .5 > out["blocks"][0] and out["turns"] > 40  # blocks of our time stand everywhere, and are lent whole
    assert out["kept"] == []  # nothing the photos show is missing here
    lent, mix, free, row = out["census"]
    assert lent == ["city"] and mix[0] > .6 and mix[1] > .15  # half the kit's word, half the census's; what no kit near by has is not made up
    assert .05 < free[0] == row[0] and free[1]
    munich, ohio, tokyo = out["places"]
    assert munich[0] < .4 and ohio[2] > .5 and sum(munich) == pytest.approx(1) and tokyo is None
