"""What a photo shows of a place takes the place of a draft's guesses, and only that (docs/photocopy/FACTS.md). The street here is made up."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync, readFileSync } from 'fs';
const viewer = process.argv.slice(-1)[0], dir = mkdtempSync('/tmp/facts-');
buildSync({ stdin: { contents: "export { check } from './draft/facts'; export { saw } from './draft/facts-lay'; export * from './draft/facts-put'; export { hushed } from './hushed'; export { laidIn, row } from './told-walls'; export { Frame } from './draft/frame';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', outfile: dir + '/b.mjs' });
const M = await import(dir + '/b.mjs'), frame = new M.Frame(10, 20), given = JSON.parse(readFileSync(0));
// a street that runs north 2 m east of the camera, a house on its left and one on its right, both the map's, and one behind the camera
const box = (id, x, z, w, d, more = {}) => ({ layer: 'building', kind: 3, id, p: [Float64Array.from([x, z, x + w, z, x + w, z + d, x, z + d])], props: { id, height: 5, ...more } });
const town = () => ({ building: [box('left', -16, -30, 8, 10), box('right', 10, -30, 8, 10, { num_floors: 1 }), box('behind', -16, 30, 8, 10)], building_part: [], place: [],
  segment: [{ layer: 'segment', kind: 2, id: 's', p: [Float64Array.from([2, 100, 2, -100])], props: { subtype: 'road', class: 'residential', '@name': 'Long Lane' } }] });
const skin = (id) => ({ id, name: id, sizes: [{}] }), facts = (wall, w, h) => { const f = new Array(71).fill(0); f[0] = f[1] = f[2] = wall; f[20] = w; f[21] = h; f[24] = f[25] = 1; f[56] = 1; f[62] = 2; return f; };
const kit = (id, cc, houses, skins, trees) => ({ id, cc, at: [10, 20], doc: { facing: { steep: 2, list: skins.map(skin) } }, trees: { library: trees.map((t) => ({ id: t })), kinds: [] }, houses: houses.map(([floors, roof, w, h]) => ({ facts: facts(0.4, w, h), family: 'plain', use: 'house', floors, roof, storey: 3, bay: 3, row: false })) });
const near = kit('b', 'GB', [[2, 'gabled', 1, 1.4]], ['brick-red-common', 'roof-slate'], ['fagus-sylvatica']), rows = [{ id: 'a', at: [10, 20], cc: 'GB' }, { id: 'b', at: [11, 20], cc: 'GB' }, { id: 'far', at: [50, 90], cc: 'CN' }];
const out = [];
for (const raw of given) {
  const map = town(), own = kit('a', 'GB', [[1, 'flat', 2, 1], [3, 'flat', 2, 1]], ['plaster-render', 'roof-felt'], ['quercus-robur']), asked = [];
  let made;
  try { made = await M.tell(raw, map, frame, own, rows, async (id) => { asked.push(id); if (id !== 'b') throw new Error('no kit ' + id); return near; }); } catch (e) { made = { error: e.message }; }
  const L = made.laid, told = (id) => map.building.find((s) => s.id === id || s.id === 'told/' + id)?.props['@told'];
  out.push({ asked, unused: made.heard?.unused, heard: made.heard, error: made.error, houses: map.building.map((s) => ({ id: s.id, p: [...s.p[0]].map((v) => Math.round(v * 10) / 10), height: s.props.height, floors: s.props.num_floors ?? null, roof: s.props.roof_shape ?? null, told: s.props['@told'] ?? null })), street: [...map.segment[0].p[0]], lent: (own.lent ?? []).map((k) => ({ floors: k.floors, laid: [k.facts[56], k.facts[62]] })), skins: own.doc.facing.list.map((s) => s.id), library: own.trees.library.map((t) => t.id), leaves: own.trees.library.map((t) => t.leaves ?? null),
    laid: L && { trees: L.trees, leaves: L.leaves, month: L.month, camera: L.camera, roads: L.roads, put: L.put, told: L.told, shops: L.shops, sight: L.sight, floor: L.floor }, walls: L && L.put.solids.map((q) => [M.laidIn(q), (M.row(q, (x) => x * 0.1) ?? []).slice(0, 7).map((v) => Math.round(v * 100) / 100)]), sees: L && [[0, -20], [-12, -40], [-12, 35], [40, -10], [0, -200], [1, 1]].map(([x, z]) => M.saw(L.sight, x, z)), hush: L && ['lamp cobra', 'pole 0', 'bin', 'signal post', 'cover', 'sign post'].map((k) => M.hushed(L, k, 0, -20)) });
}
console.log(JSON.stringify(out));
"""
AT = {"at": {"lat": 10, "lon": 20}, "photo": {"yaw": 0, "vfov": 50, "shape": 1.5, "up": 1.6}}


def lay(*files):
    if not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir():
        pytest.skip("needs node and the viewer's packages")
    got = subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", input=json.dumps(files), capture_output=True, text=True)
    assert got.returncode == 0, got.stderr
    return json.loads(got.stdout)


def test_what_nobody_could_tell_stays_a_guess():
    empty, mute = lay(AT, {**AT, "streets": None, "trees": "cannot tell", "lamps": None, "houses": [{"id": "left", "eaves": "Cannot tell", "roof": "unknown", "wall": None}]})
    for got in (empty, mute):
        assert got["unused"] == [] and got["asked"] == [] and got["lent"] == []
        assert [h["height"] for h in got["houses"]] == [5, 5, 5] and all(not h["roof"] for h in got["houses"])
        assert got["street"] == [2, 100, 2, -100]
        assert got["laid"].get("trees") is None and got["laid"].get("roads") is None and got["laid"].get("shops") is None and not got["laid"]["floor"]
        assert got["hush"] == [False] * 6
    told = mute["houses"][0]["told"]
    assert told["colors"] == [] and told["facts"] == [] and "eaves" not in told and "like" not in told


def test_an_empty_list_says_that_there_is_none():
    got, = lay({**AT, "lamps": [], "things": [], "trees": [], "shops": []})
    assert got["laid"]["told"] == ["lamps", "things"] and got["laid"]["trees"] == [] and got["laid"]["shops"] == []
    assert got["hush"] == [True, False, True, False, False, False]  # what nobody has spoken of stays, and so does what lies in the street itself


def test_nonsense_is_left_out_and_told_of_and_the_rest_is_used():
    got, = lay({**AT, "houses": [{"id": "left", "eaves": 9000, "floors": 2, "roof": "onion", "wall": "gold", "wall_color": "red"}, {"eaves": 3}, {"id": "nowhere", "eaves": 4}, 7], "trees": [{"a": 5, "l": 3}, {"a": 5, "l": 3, "h": 8, "kind": "no-such-tree"}, {"a": 6, "l": 4, "h": 9}], "lamps": [{"a": 4, "l": 4, "kind": "../x"}], "poem": "x", "things": [{"kind": "dragon", "a": 1, "l": 1}]})
    said = "\n".join(got["unused"])
    for w in ("eaves", "onion", "gold", '"red"', "houses 2: which one?", "nowhere", "houses 4", "trees 1: no h", "no-such-tree", "../x", "poem", "dragon"):
        assert w in said, w
    assert got["houses"][0]["floors"] == 2 and got["houses"][0]["height"] == 5
    assert [t["h"] for t in got["laid"]["trees"]] == [8, 9] and "kind" not in got["laid"]["trees"][0]
    assert got["laid"]["put"]["lamps"][0]["kind"] == "cobra"
    assert got["laid"]["told"] == ["lamps"]  # a list of which nothing is left says nothing, and not that there is none


def test_a_file_that_is_none_or_of_another_place_leaves_the_draft_alone():
    for got in lay("text", {"at": {"lat": 10}}, {**AT, "format": 9}, {**AT, "at": {"lat": 10.1, "lon": 20}, "houses": [{"id": "left", "gone": True}]}, {"at": AT["at"], "photo": {}}):
        assert "error" not in got and got["laid"] is None and len(got["unused"]) >= 1
        assert len(got["houses"]) == 3 and not any(h["told"] for h in got["houses"])


def test_houses_are_drawn_as_they_were_seen():
    got, = lay({**AT, "axis": 0, "houses": [
        {"id": "left", "eaves": 6, "floors": 2, "roof": "gable", "rise": 3, "wall": "brick_red", "wall_color": "#a05040", "roof_cover": "slate", "window": [1, 1.4], "use": "house", "row": False},
        {"id": "right", "gone": True}, {"box": [40, 50, 8, 20], "eaves": 4}, {"id": "renumbered", "spot": [-35, -12], "eaves": 3}]})
    left, behind, new = got["houses"]
    assert got["unused"] == [] and got["heard"]["gone"] == 1 and got["heard"]["added"] == 1 and got["heard"]["houses"] == 2
    assert (left["height"], left["floors"], left["roof"], left["told"]["eaves"], left["told"]["rise"]) == (9, 2, "gabled", 6, 3)
    assert got["asked"] == ["b"]  # the near kit of the same country, and not China's
    assert got["lent"] == [{"floors": 2, "laid": [3, 4]}] and got["skins"] == ["plaster-render", "roof-felt", "brick-red-common", "roof-slate"]  # and what it is laid in comes along under numbers of its own
    assert left["told"]["like"] == 0 and [20, 1] in left["told"]["facts"] and [21, 1.4] in left["told"]["facts"] and [0, "#b05846"] in left["told"]["colors"]
    assert sorted(zip(new["p"][::2], new["p"][1::2])) == [(8, -50), (8, -40), (20, -50), (20, -40)] and new["told"]["eaves"] == 4  # 40 to 50 m north, 8 to 20 m east
    assert behind["height"] == 3 and "like" not in behind["told"]


def test_the_street_goes_where_it_was_seen_and_the_camera_is_put_right():
    got, = lay({**AT, "camera": {"turn": 10, "right": 1, "up": 2, "lens": 60}, "houses": [{"id": "left", "wall": "siding"}], "streets": [{"line": [[0, -1], [80, -1]], "width": 6, "walk": [1, 2]}, {"line": [[30, 20], [30, 60]], "width": 4}], "trees": [{"a": 10, "l": 5, "h": 8, "kind": "fagus-sylvatica"}]})
    cam = got["laid"]["camera"]
    assert (round(cam["x"], 2), round(cam["z"], 2), cam["yaw"], cam["up"], cam["vfov"]) == (1, 0, 10, 2, 60)
    assert got["street"] == [0, 100, 0, -100]  # it was 2 m east of where the camera was said to be, and is seen 1 m left of where it really was
    road, = got["laid"]["roads"]
    assert road["w"] == 6 and road["walk"] == [1, 2] and road["facing"] == 0 and road["name"] == "Long Lane" and "lines" not in road and "lanes" not in road
    assert got["unused"] == ["streets 2: not on the map"]
    assert got["laid"]["trees"] == [{"x": 6, "z": -10, "h": 8, "kind": "65"}] and got["library"] == ["quercus-robur", "fagus-sylvatica"]


def test_it_counts_only_where_the_photo_looks():
    got, = lay({**AT, "houses": []})
    # down the street; behind the left house; behind the camera; beside the picture; too far; and at one's feet
    assert got["sees"] == [True, False, False, False, False, True]


def test_a_tree_that_stands_otherwise_than_the_rest_is_a_kind_of_its_own():
    oak = {"a": 10, "l": 4, "h": 9, "kind": "quercus-robur"}
    got, = lay({"at": AT["at"], "photo": {**AT["photo"], "date": "2020-05-02"}, "leaves": "young", "trees": [oak, {**oak, "leaves": "bare"}, {**oak, "a": 20, "leaves": "bare"}, {**oak, "a": 30, "leaves": "young"}, {**oak, "a": 40, "leaves": "blue"}]})
    assert got["laid"]["leaves"] == "young" and got["laid"]["month"] == pytest.approx(5.03, abs=0.01)
    assert got["library"] == ["quercus-robur", "quercus-robur~bare"] and got["leaves"] == [None, "bare"]
    assert [t["kind"] for t in got["laid"]["trees"]] == ["64", "65", "65", "64", "64"]
    assert any("blue" in w for w in got["unused"])


def test_signs_say_what_was_read_on_them():
    at = {"a": 10, "l": 4}
    got, = lay({**AT, "signs": [{**at, "face": "speed:50"}, {**at, "face": "keep:up"}, {**at, "shape": "octagon"}, {**at, "text": "MAIN ST", "ink": "#ffffff"}, {**at, "face": "warning:deer", "text": "x"}]})
    signs = got["laid"]["put"]["signs"]
    assert [q.get("face") for q in signs] == ["speed:50", None, "stop", None, "warning:deer"]
    assert [q.get("text") for q in signs] == [None, None, None, "MAIN ST", None]
    assert [w for w in got["unused"]] == ['signs 2 face: "keep:up" makes no sense']


def test_a_box_with_a_name_turns_its_face_to_the_street():
    balcony = {"a": 20, "w": 1.2, "d": 4, "h": 1.3, "up": 3, "kind": "balcony"}
    got, = lay({**AT, "streets": [{"line": [[0, 2], [60, 2]]}], "boxes": [{**balcony, "l": 10}, {**balcony, "l": -8}, {**balcony, "l": 10, "faces": "me"}, {**balcony, "l": 10, "kind": "gargoyle"}]})
    right, left, me, plain = got["laid"]["put"]["solids"]
    # (a compass bearing: the street runs north)
    assert (right["yaw"], right["w"], right["d"]) == (270, 4, 1.2) and (left["yaw"], left["w"], left["d"]) == (90, 4, 1.2)
    assert (me["yaw"], me["w"], me["d"]) == (180, 1.2, 4)
    assert "kind" not in plain and (plain["w"], plain["d"]) == (1.2, 4) and any("gargoyle" in w for w in got["unused"])


FIELD = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const viewer = process.argv.slice(-1)[0], dir = mkdtempSync('/tmp/field-');
buildSync({ stdin: { contents: "export { treeField, blank } from './tree-field-sums'; export { season, STATES, SPECIES } from './tree-grow';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', outfile: dir + '/b.mjs' });
const M = await import(dir + '/b.mjs'), kinds = [...M.SPECIES], id = kinds.find((k) => k?.turns).id, when = Array.from({ length: 200 }, () => M.STATES.full);
const from = () => { const t = M.blank(3); for (let i = 0; i < 3; i++) { t.xyz[i * 3] = i * 30; t.h[i] = 9; t.r[i] = 3; t.kind[i] = id; t.rgb.fill(0.05); } return t; };
const look = (more) => { const { data } = M.treeField({ from: from(), most: 1000, kinds, sorts: kinds, when, ...more }); return [0, 1, 2].map((i) => data[i * 12] / 30).map((n, i) => [n, ...data.slice(i * 12 + 8, i * 12 + 11)]).sort((a, b) => a[0] - b[0]).map((q) => q.slice(1)); };
console.log(JSON.stringify({ plain: look({}), own: look({ own: [[30, 0, 0.4, 0.2, 0.1]] }), turning: look({ apart: { [id]: M.STATES.turning } }) }));
"""


def test_a_tree_has_the_color_that_was_seen():
    if not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir():
        pytest.skip("needs node and the viewer's packages")
    run = subprocess.run(["node", "--input-type=module", "-e", FIELD, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True)
    assert run.returncode == 0, run.stderr
    got = json.loads(run.stdout)
    assert got["own"][0] == got["plain"][0] and got["own"][2] == got["plain"][2]
    r, g, b = got["own"][1]
    assert r / g == pytest.approx(2) and g / b == pytest.approx(2) and 0.2 < r < 0.35
    assert all(t[0] / t[1] > p[0] / p[1] * 1.2 for t, p in zip(got["turning"], got["plain"]))  # yellower, all of them


def test_the_windows_have_the_head_and_the_frame_that_were_seen():
    got, = lay({**AT, "houses": [{"id": "left", "arch": "round", "surround": "none"}, {"id": "right", "arch": "gothic"}]})
    left, right = (h["told"] for h in got["houses"][:2])
    assert [23, 2] in left["facts"] and [27, 0] in left["facts"]
    assert right["facts"] == [] and any("gothic" in w for w in got["unused"])


def test_a_box_that_is_a_piece_of_wall_is_laid_in_what_walls_are():
    wall = {"a": 20, "l": 10, "w": 4, "d": 2, "h": 3, "color": "#c0b8a8"}
    got, = lay({**AT, "boxes": [wall, {**wall, "color": "#d02020"}, {**wall, "made": "metal"}, {**wall, "made": "brick", "up": 2}, {"a": 20, "l": 10, "w": 1, "d": 1, "h": 2, "kind": "chimney", "up": 6}, {**wall, "h": 0.1, "w": 0.1}]})
    kinds = [w[0] for w in got["walls"]]
    stucco, brick = kinds[0], kinds[3]
    assert stucco is not None and brick not in (None, stucco) and kinds == [stucco, None, None, brick, brick, None]
    # down to the lowest ground under its corners, a little into it, and up to where its top was seen
    x, y, z, yaw, w, h, d = got["walls"][0][1]
    assert (w, d) == (4, 2) and y == pytest.approx(0.8 - 0.15, abs=0.01) and y + h == pytest.approx(1 + 3, abs=0.01)
    assert got["walls"][3][1][1] == pytest.approx(3, abs=0.01)
