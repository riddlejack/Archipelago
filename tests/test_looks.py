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
    for q, n in (("wall", len(looks.WALLS)), ("hue", len(almanac.PAINTS)), ("roof", len(looks.ROOFS))):
        assert W[f"{q}_to"].shape == (n, W[f"{q}_of"].max() + 1) and W[f"{q}_fix"].shape == (1 + 2 * n,) and W[q].shape == (len(W[f"{q}_of"]), 768)


RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/looks-');
buildSync({ stdin: { contents: "export * from './draft/looks';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs', logLevel: 'error' });
const { resembling, lent } = await import(dir + '/b.mjs');
const house = (family, wall, roof, share, hue = [0.7, 0.66, 0.55]) => ({ family, use: 'house', where: 'centre', share, roof, facts: Array.from({ length: 72 }, (_, i) => (i < 3 ? hue[i] : i === 3 ? wall : 0)) });
const plain = [house('render', 18, 'gabled', 0.9), house('brick', 16, 'gabled', 0.1, [0.3, 0.1, 0.06])];
// (what the photos say: render, brick, wood, stone, metal, glass; thirteen colors; flat, pitched)
const says = (wall, roof) => [...[0, 1, 2, 3, 4, 5].map((i) => (i === wall ? 200 : -200)), ...Array(13).fill(0), roof ? -100 : 55, roof ? 100 : -55];
const brick = Array(12).fill(says(1, 1)), L = resembling(plain, brick), few = resembling(plain, brick.slice(0, 2));
const kits = { far: { id: 'far', houses: [house('brick', 16, 'gabled', 1, [0.3, 0.1, 0.06])] }, near: { id: 'near', houses: [house('render', 18, 'gabled', 1)] } };
const none = { id: 'own', houses: [house('render', 18, 'gabled', 1)] }, rows = [{ id: 'near' }, { id: 'far' }], get = async (r) => kits[r.id];
const from = await lent(none, brick, rows, get), kept = await lent({ id: 'own', houses: plain }, Array(12).fill(says(0, 1)), rows, get);
console.log(JSON.stringify({ mix: L.mix, own: [L.against(says(1, 1), 0), L.against(says(1, 1), 1)], turned: Array.from({ length: 100 }, (_, i) => L.instead(0, [(i + 0.5) / 100, 0.5, 0.5])).filter((f) => f && f(1) < f(0)).length, stays: L.instead(1, [0, 0.5, 0.5]), few: few.instead(0, [0, 0, 0]), flat: [L.flat(says(1, 1)), L.flat(says(1, 0))], none: resembling(plain, []),
  lent: from.from, houses: from.kit.houses.length, share: from.kit.houses[1].share, kept: kept.from }));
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
    assert out["lent"] == "far" and out["houses"] == 2 and out["share"] == pytest.approx(.2)
    assert out["kept"] is None  # its own kit does
