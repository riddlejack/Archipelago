"""What a photo shows of a house (photocopy/looks.py), and what a draft makes of it (viewer/src/draft/looks.ts)."""
import json
import pathlib
import shutil
import subprocess

import numpy as np
import pytest
import shapely

from photocopy import almanac, looks, passersby
from photocopy.geo import Frame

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


def test_a_photo_that_was_matched_with_no_other_is_left_out(monkeypatch):
    solved = lambda i, off: dict(id=i, geometry=dict(coordinates=[2., 48.]), computed_geometry=dict(coordinates=[2. + off, 48.]), computed_rotation=[1, 1, 1], camera_type="perspective", camera_parameters=[.8, 0, 0])
    monkeypatch.setattr(passersby.net, "get_json", lambda *a, **k: dict(data=[solved("a", 0), solved("b", 1e-5)]))
    assert [d["id"] for d in passersby.listed(Frame(48., 2.), 100)] == ["b"]


def test_a_camera_that_is_said_to_hang_upside_down_does_not():
    up = passersby._turn([1.3, -1.3, 1.2])
    over = passersby._turn((lambda R: _axis(np.diag([-1., -1., 1.]) @ R))(up))
    assert up[1, 2] < 0 and np.allclose(up, over)


def _axis(R):
    import cv2
    return cv2.Rodrigues(R)[0].ravel().tolist()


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


def test_what_it_learned_fits_together():
    W, k = looks._words(), len(almanac.PAINTS)
    assert W["hue_to"].shape == (k, W["hue_of"].max() + 1) and W["hue_fix"].shape == (1 + 2 * k,) and W["hue"].shape == (len(W["hue_of"]), 768)
    assert W["house_head"].shape == (1, 768) and W["house_bias"].shape == (1,)
    for q, of in (("wall", looks.WALLS), ("roof", looks.ROOFS), ("sort", looks.SORTS)):
        assert W[f"{q}_head"].shape == (len(of), 768) and W[f"{q}_bias"].shape == W[f"{q}_usual"].shape == (len(of),)


RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/looks-');
buildSync({ stdin: { contents: "export * from './draft/looks';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs', logLevel: 'error' });
const { resembling, clad } = await import(dir + '/b.mjs');
const house = (family, wall, roof, share, hue = [0.7, 0.66, 0.55]) => ({ family, use: 'house', where: 'centre', share, roof, facts: Array.from({ length: 72 }, (_, i) => (i < 3 ? hue[i] : i > 43 && i < 47 ? hue[i - 44] : i === 3 ? wall : i === 56 ? 2.5 : i === 57 ? wall / 10 : i === 62 ? 1.5 : 0)) });
const laid = (...ids) => ({ facing: { steep: 2, list: ids.map((id) => ({ id, sizes: [{}] })) } });
const plain = [house('render', 18, 'gabled', 0.9), house('brick', 16, 'gabled', 0.1, [0.3, 0.1, 0.06])];
// (what the photos say: render, brick, wood, stone, metal, glass; thirteen colors; flat, pitched; old, block, house)
const says = (wall, roof, sort = 0) => [...[0, 1, 2, 3, 4, 5].map((i) => (i === wall ? 200 : -200)), ...Array(13).fill(0), roof ? -100 : 55, roof ? 100 : -55, ...[0, 1, 2].map((i) => (i === sort ? 150 : -150))];
const brick = Array(12).fill(says(1, 1)), L = resembling(plain, brick), few = resembling(plain, brick.slice(0, 2));
const kits = { near: { id: 'near', doc: laid('tiles', 'plaster'), houses: [house('render', 18, 'gabled', 1)] }, far: { id: 'far', doc: laid('slate', 'brick'), houses: [1, 2].map((i) => house('stepped gable', 16, 'gabled', i / 3, [0.3, 0.1 * i, 0.06])) } };
const own = { id: 'own', doc: laid('tiles', 'plaster', 'shingles'), houses: [house('town house', 18, 'gabled', 0.8), house('half-timbered', 18, 'gabled', 0.2)] }, rows = [{ id: 'near' }, { id: 'far' }], get = async (r) => kits[r.id];
kits.city = { id: 'city', doc: laid('tiles', 'concrete'), houses: [1, 2, 3].map((i) => house('panel slab', 18, 'flat', i / 6)) };
const slabs = Array(12).fill(says(0, 0, 1)), built = await clad(own, slabs, [...rows, { id: 'city' }], get), S = resembling(built.kit.houses, slabs);
const turned = (area) => Array.from({ length: 100 }, (_, i) => S.instead(0, area, [1, 1, 1, (i + 0.5) / 100, 0.5])).filter(Boolean).length;
const from = await clad(own, brick, rows, get), kept = await clad({ id: 'own', doc: own.doc, houses: plain }, Array(12).fill(says(0, 1)), rows, get);
console.log(JSON.stringify({ mix: L.mix, own: [L.against(says(1, 1), 0), L.against(says(1, 1), 1)], turned: Array.from({ length: 100 }, (_, i) => L.instead(0, 100, [(i + 0.5) / 100, 0.5, 0.5, 0.5, 0.5])).filter((f) => f && f(1) < f(0)).length, stays: L.instead(1, 100, [0, 0.5, 0.5, 0.5, 0.5]), few: few.instead(0, 100, [0, 0, 0, 0, 0]), flat: [L.flat(says(1, 1)), L.flat(says(1, 0))], none: resembling(plain, []),
  from: from.from, added: from.kit.houses.slice(2).map((k) => [k.family, k.facts[3], k.facts[1], k.share]), pictures: [from, built].map(({ kit }) => [kit.doc.facing.list.map((q) => q.id), [44, 56, 57, 62].map((q) => kit.houses[2].facts[q])]), kept: kept.from,
  slabs: built.from, lent: built.kit.houses.slice(2).map((k) => k.family), blocks: S.mix[9], turns: turned(300) }));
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
    # a picture goes by its number in its own kit's list: what is lent brings its wall along, and what this kit has as well keeps the number it has here
    assert out["pictures"] == [[["tiles", "plaster", "shingles", "brick"], [.3, 4.5, 1.6, 1.5]], [["tiles", "plaster", "shingles", "concrete"], [.7, 4.5, 1.8, 1.5]]]
    assert out["slabs"] == ["city"] and out["lent"] == ["panel slab"] * 3 and out["blocks"][1] > .5 > out["blocks"][0] and out["turns"] > 40  # blocks of our time stand everywhere, and are lent whole
    assert out["kept"] == []  # nothing the photos show is missing here
