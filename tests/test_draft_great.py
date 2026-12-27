"""Great buildings by rule in a rough draft: the church and the castle of a town are found, the map's own boxes go, and each stands on ground that does not come up through its floor."""
import json
import pathlib
import shutil
import subprocess
import sys

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/great-');
globalThis.location = { search: '', href: 'http://x/', origin: 'http://x' };
buildSync({ stdin: { contents: "export * from './draft/great/find'; export { raise } from './draft/great/index'; export { stood } from './draft/made'; export { overland } from './draft/plot'; export { Frame } from './draft/frame';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, external: ['*?url', 'onnxruntime-web'], format: 'esm', outfile: dir + '/m.mjs', logLevel: 'error' });
const { greats, raised, seated, follow, raise, stood, overland, Frame } = await import(dir + '/m.mjs');
const frame = new Frame(47.9, 2.1), n = 1024, h = new Float32Array(n * n).fill(12), lands = [{ half: 512, cell: 1, n, h }], ground = overland(lands);
for (let j = 505; j < 520; j++) for (let i = 540; i < 560; i++) h[j * n + i] = 21; // a heap where the survey saw a roof
const box = (id, x0, z0, x1, z1, props) => ({ layer: 'building', kind: 3, id, p: [Float64Array.from([x0, z0, x1, z0, x1, z1, x0, z1])], props: { id, ...props } });
const church = box('a', 20, -9, 64, 9, { class: 'church', '@name': 'Saint-Martin' }), house = box('b', 0, 40, 10, 50, { class: 'house' }), hand = box('c', 200, 0, 240, 20, { class: 'church' });
const map = { building: [church, house, hand], building_part: [{ ...box('d', 20, -4, 28, 4, { height: 40 }), layer: 'building_part' }] };
const found = greats(map, [{ id: 'Q1', x: 40, z: 0, known: { kind: 'church', name: 'Saint-Martin', styles: ['Gothic'], year: 1240 } }, { id: 'Q9', x: 220, z: 10, known: { kind: 'church', name: null, styles: [] } }], frame, 'FR', 1800, (s) => s.id !== 'c');
const got = raised(found.map(({ site, fine }) => ({ site, fine })), raise), made = seated(found, { map, ground, lands }), files = {}, doc = {}; follow(made, found, got);
stood(made, files, doc, ground);
const P = files['br_position.gzb'], I = files['br_index.gzb'], S = files['br_spans.gzb'];
let low = 1e9, high = -1e9; for (let i = 1; i < P.length; i += 3) { low = Math.min(low, P[i]); high = Math.max(high, P[i]); }
console.log(JSON.stringify({ found: found.length, year: found[0].site.known.year, fine: found[0].fine, low, high, most: I.reduce((a, b) => Math.max(a, b), 0), corners: P.length / 3, spans: [...S].slice(0, 2), index: I.length,
  made: map.building.map((s) => !!s.props.made), pieces: map.building_part.length, heap: ground(40, 0), beside: ground(100, 0), nan: P.some((v) => !(Math.abs(v) < 1e4)) }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_a_town_s_church_is_raised_by_rule():
    got = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout.splitlines()[-1])
    assert got["found"] == 1 and got["year"] == 1240 and got["fine"] == 2
    assert got["made"] == [True, False, False] and got["pieces"] == 0
    assert got["high"] > 12 + 9 and 8 < got["low"] < 12 and not got["nan"]
    assert got["most"] == got["corners"] - 1 and got["spans"] == [0, got["index"]]
    assert got["heap"] < 12 and got["beside"] == 12


READ = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/great-');
buildSync({ stdin: { contents: "export * from './draft/great/reading'; export { raise } from './draft/great/index'; export { colours } from './draft/great/facts';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, external: ['*?url', 'onnxruntime-web'], format: 'esm', outfile: dir + '/m.mjs', logLevel: 'error' });
const { readings, sighted, raise, LENGTH } = await import(dir + '/m.mjs');
const site = (kind, known) => ({ id: 'x', name: 'X', lat: 50, lon: 5, cc: 'BE', kind, rings: [Float64Array.from([0, -9, 44, -9, 44, 9, 0, 9])], pieces: [], height: 0, floors: 0, roof: '', rise: 0, known, round: [], ways: [] });
// a table that knows one thing only: the first number of a picture's 512 means two towers, the second a ruin, the third something seen from inside
const table = new Float32Array(LENGTH), W = 512, eye = (...on) => { const e = new Float32Array(W); for (const i of on) e[i] = 1; return { e, table }; };
table[2] = 1; for (let c = 1; c < 5; c++) table[c * W + 3] = 1; // outside, inside
const ruin = 5 * W + 5, towers = ruin + 2 * W + 2; table[ruin + 1] = 1; table[towers] = 9;
const church = site('church', { kind: 'church', styles: ['Gothic'] }), told = site('church', { kind: 'church', styles: ['Gothic'], towers: 1 });
const top = (m) => { let y = 0; for (let i = 1; i < m.position.length; i += 3) y = Math.max(y, m.position[i]); return y; }, up = (m) => { let n = 0; for (let i = 0; i < m.stuff.length; i++) if (m.stuff[i] === 4 || m.stuff[i] === 12) n++; return n; };
const whole = raise(church), open = raise({ ...church, known: sighted(church, eye(1, 2)) });
console.log(JSON.stringify({ two: readings(church, eye(0, 2)), one: sighted(told, eye(0, 2)).towers, inside: readings(church, eye(0, 3)), ruin: readings(church, eye(1, 2)).says, whole: [top(whole), up(whole)], open: [top(open), up(open)], nan: open.position.some((v) => !(Math.abs(v) < 1e4)), light: readings(site('lighthouse', undefined), eye(0, 2)) }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_what_a_photograph_tells():
    got = json.loads(subprocess.run(["node", "--input-type=module", "-e", READ, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout.splitlines()[-1])
    assert got["two"]["towers"] == 2 and "twin towers" in got["two"]["says"]
    assert got["one"] == 1  # (what its article tells goes over what is seen)
    assert got["inside"] == {} and got["light"] == {}
    assert "roofless" in got["ruin"] and got["whole"][1] > 0 and got["open"][1] == 0 and got["open"][0] > 5 and not got["nan"]


SKY = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/great-');
buildSync({ stdin: { contents: "export * from './draft/great/reading'; export { shrunk } from './draft/great/eye'; export { skyline, another } from './draft/great/facts'; export { belts } from './draft/great/skyline';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, external: ['*?url', 'onnxruntime-web'], format: 'esm', outfile: dir + '/m.mjs', logLevel: 'error' });
const { readings, where, LENGTH, skyline, another, belts, shrunk } = await import(dir + '/m.mjs');
// a painted photograph: blue sky, ground, and what stands on it, each a color by place or nothing
const W = 240, H = 320, paint = (thing) => { const p = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = thing(x, y) ?? (y > 280 ? [90, 110, 60] : [110, 160, 215]); p.set([...c, 255], (y * W + x) * 4); } return p; };
const stone = [190, 175, 150], slate = [70, 74, 82], tower = (mid, half, tip, foot) => (x, y) => { const d = Math.abs(x - mid); return y > foot && y < 285 && d <= half ? stone : y > tip && y <= foot && d <= (half * (y - tip)) / (foot - tip) ? slate : null; };
const nave = (x, y) => (x > 60 && x < 210 && y > 200 && y < 285 ? stone : null), all = (...f) => (x, y) => { for (const g of f) { const c = g(x, y); if (c) return c; } return null; };
const one = skyline(paint(all(tower(90, 15, 20, 90), nave)), W, H), two = skyline(paint(all(tower(80, 14, 40, 90), tower(190, 14, 40, 90), nave)), W, H), none = skyline(paint(nave), W, H);
const band = (y) => (Math.floor((y - 60) / 45) % 2 ? [185, 40, 35] : [235, 235, 232]), light = skyline(paint((x, y) => (Math.abs(x - 120) <= 14 && y > 40 && y < 285 ? (y < 60 ? [150, 30, 30] : band(y)) : null)), W, H);
const site = (known) => ({ id: 'x', name: 'X', lat: 50, lon: 5, cc: 'BE', kind: 'church', rings: [Float64Array.from([0, -9, 44, -9, 44, 9, 0, 9])], pieces: [], height: 0, floors: 0, roof: '', rise: 0, known: { kind: 'church', styles: ['Gothic'], ...known }, round: [], ways: [] });
// tables that know one thing only: the seventh number means white walls, the eighth red ones, the ninth one tower, the tenth a dome
const table = new Float32Array(LENGTH), P = LENGTH - 7 * 513, T = P - 7 * 513, over = P - 2 * 513, eye = (...on) => { const e = new Float32Array(512); for (const i of on) e[i] = 1; return { e, table }; };
table[2] = 1; table[T + 7] = 9; table[T + 3 * 512 + 8] = 9; const towers = 5 * 513 + 2 * 513; table[towers + 512 + 9] = 9; table[over + 10] = 9;
// an article's other pictures: only open ones, named after the building, from outside
const file = (t, mime = 'image/jpeg', imagerepository = 'shared') => ({ title: `File:${t}`, imagerepository, imageinfo: [{ thumburl: `https://x/330px-${t.replace(/ /g, '_')}`, mime }] });
const other = another([file('Sandys Row interior.jpg'), file('Sandys Row Synagogue.jpg'), file('Sandys Row door.jpg'), file('Sandys Row.svg', 'image/svg+xml'), file('Bevis Marks.jpg'), file('Sandys Row street.jpg', 'image/jpeg', 'local'), file('Sandys from the west.jpg')], ['sandys', 'synagogue'], 'https://x/330px-Sandys_Row_door.jpg').map((p) => p.title);
// two squares of a picture: one like the word for a wall (4th), one like a roof (7th)
table[P + 3 * 512 + 1] = 9; table[P + 6 * 512 + 2] = 9; const both = new Float32Array(1024); both[1] = 1; both[512 + 2] = 1; const lies = where({ e: both.subarray(0, 512), table, p: both });
// nine by nine, red on the right, green across: four by four as Pillow's bicubic makes it
const nine = new Uint8Array(9 * 9 * 4); for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) nine.set([x > 3 ? 200 : 0, y > 1 && y < 5 ? 90 : 0, 0, 255], (y * 9 + x) * 4);
const four = [...shrunk(nine, 9, 4)];
console.log(JSON.stringify({ lies: [...lies.wall, ...lies.roof], four, other, one, two, none, belts: light && belts(light), white: readings(site({ wall: '#a8a7a2' }), eye(2, 7)), red: readings(site({ wall: '#8d8478' }), eye(2, 8)), kept: readings(site({ wall: '#a86a40' }), eye(2, 8)), told: readings(site({ wall: '#8d8478', stuff: 'sandstone' }), eye(2, 8)), seen: readings(site(), eye(2, 9)).towers, dome: readings(site(), eye(2, 10)).domes, known: readings(site({ domes: 0 }), eye(2, 10)).domes ?? null }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_a_tower_measured_against_the_sky():
    got = json.loads(subprocess.run(["node", "--input-type=module", "-e", SKY, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout.splitlines()[-1])
    one, two = got["one"], got["two"]
    # painted 180 rows free over a shaft 31 wide, 70 of them spire
    assert one["many"] == 1 and one["sure"] > 0.7 and abs(one["free"] - 180 / 31) < 0.6 and 1.4 < one["cap"] < 2.6
    assert two["many"] == 2 and two["free"] < one["free"]
    assert got["none"] is None or got["none"]["sure"] < 0.7
    assert got["belts"] and [b["tone"] for b in got["belts"]][:3] in (["white", "red", "white"], ["red", "white", "red"])
    want = [v for r, g in zip([[0, 45, 204, 200], [0, 45, 204, 200], [0, 45, 204, 200], [0, 45, 204, 200]], [[14, 14, 14, 14], [90, 90, 90, 90], [21, 21, 21, 21], [0, 0, 0, 0]]) for a, b in zip(r, g) for v in (a, b, 0)]
    assert all(abs(a - b) <= 1 for a, b in zip(got["four"], want))  # (the table was learned from pictures made small by Pillow)
    assert [round(q) for q in got["lies"]] == [1, 0, 0, 1]
    assert got["dome"] == 1 and got["known"] is None  # (a dome that shows is built, unless its article says there is none)
    assert got["white"]["wall"] != "#a8a7a2" and got["red"]["stuff"] == "red brick" and "stuff" not in got["told"] and "stuff" not in got["kept"]  # (what is told, or plainly measured, stays)
    assert abs(two["apart"] - 110 / 29) < 0.4 and "apart" not in one
    assert got["other"] == ["File:Sandys Row Synagogue.jpg", "File:Sandys from the west.jpg"]
    assert got["seen"] == 1  # (a tower the eye is sure of is told to the builder)


def test_the_catalogue_s_squares(tmp_path):
    rows = {"Q1": dict(id="Q1", kind="church", name="A", lat=47.995, lon=2.5, cc="FR", styles=["Gothic architecture"], year="1240", height=None), "Q2": dict(id="Q2", kind="lighthouse", name="B", lat=-0.5, lon=-0.5, cc="", styles=[], year=None, height="31.04")}
    (tmp_path / "wd.json").write_text(json.dumps(rows), encoding="utf-8")
    subprocess.run([sys.executable, str(ROOT / "viewer/tools/great/known.py"), str(tmp_path / "wd.json"), str(tmp_path)], check=True, capture_output=True)
    read = lambda n: json.loads((tmp_path / "tall/known" / n).read_text(encoding="utf-8"))
    assert read("index.json") == ["N47E002", "N48E002", "S01W001"]  # (one near the edge of its square is in both)
    assert read("N47E002.json") == read("N48E002.json") == [["Q1", 47.995, 2.5, "church", "A", ["Gothic"], 1240]]
    assert read("S01W001.json") == [["Q2", -0.5, -0.5, "lighthouse", "B", [], 0, 31.0]]


RIDGE = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/great-');
buildSync({ entryPoints: [viewer + '/src/draft/houses-skeleton.ts'], bundle: true, platform: 'node', format: 'esm', outfile: dir + '/m.mjs', logLevel: 'error' });
const { skeleton } = await import(dir + '/m.mjs');
// two walls on one side of a wing, a degree and a half out of line, over against a third
const ring = [-7.6, -15.5, -8.3, 20.8, 2.2, 21.2, 2.6, 4.9, 6.6, 4.9, 6.6, -0.2, 2.6, -0.2, 2.6, -4.3, 13.1, -3.9, 13.4, -15.1], sk = skeleton([ring]), four = skeleton([[-8.04, -15.9, -8.73, 21.22, 2.64, 21.59, 2.99, 4.88, 2.99, -0.21, 2.99, -3.85, 13.51, -3.51, 13.88, -15.55]]); // and three in line over against one
console.log(JSON.stringify({ faces: sk.faces.length, top: Math.max(...[sk, four].flatMap((s) => s.nodes.filter((_, i) => i % 3 === 2))) }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_a_ridge_between_walls_nearly_in_line_stays_on_the_roof():
    got = json.loads(subprocess.run(["node", "--input-type=module", "-e", RIDGE, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout.splitlines()[-1])
    assert got["faces"] == 10 and 5 < got["top"] < 6.5


EYES = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/great-');
buildSync({ stdin: { contents: "export { eyes, room } from './draft/great/eyes'; export { lanes } from './draft/great/facts';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, external: ['*?url', 'onnxruntime-web'], format: 'esm', outfile: dir + '/m.mjs' });
const { eyes, room, lanes } = await import(dir + '/m.mjs'), rest = (ms) => new Promise((f) => setTimeout(f, ms));
// so many at a time, all of them, and one that fails holds up nobody
let now = 0, most = 0; const lane = lanes(4), did = await Promise.allSettled(Array.from({ length: 11 }, (_, i) => lane(async () => { most = Math.max(most, ++now); await rest(5); now--; if (i === 2) throw new Error('no'); return i; })));
// workers that say which of them looked
const made = []; let dead = false;
globalThis.fetch = async () => { throw new Error('no net here'); };
globalThis.Worker = class { constructor() { this.n = made.push(this); this.over = false; if (dead) setTimeout(() => this.onerror?.({}), 1); } terminate() { this.over = true; } postMessage(q) { if (!dead) setTimeout(() => { if (!this.over) this.onmessage({ data: q.picture ? { id: q.id, seen: { by: this.n, of: q.picture.k } } : { id: q.id } }); }, 5); } };
const E = eyes('x/', 4); await rest(40);
const saw = await Promise.all(Array.from({ length: 8 }, (_, k) => E.see({ k }))); E.close();
const over = made.every((w) => w.over), many = made.length;
dead = true; const D = eyes('x/', 4); await rest(20); const alone = await D.see({ k: 0, width: 4, height: 4 }).then(() => 'saw', () => 'said no'); D.close();
console.log(JSON.stringify({ most, did: did.map((d) => d.value ?? null), by: new Set(saw.map((s) => s.by)).size, of: saw.map((s) => s.of), over, many, alone, rooms: [room({ hardwareConcurrency: 4 }), room({ hardwareConcurrency: 8, deviceMemory: 4 }), room({ hardwareConcurrency: 18 })] }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_photographs_are_looked_at_side_by_side():
    got = json.loads(subprocess.run(["node", "--input-type=module", "-e", EYES, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True, timeout=60).stdout.splitlines()[-1])
    assert got["most"] == 4 and got["did"] == [0, 1, None, *range(3, 11)]
    # each picture gets its own answer, from four of them, and none is left behind
    assert got["of"] == list(range(8)) and got["by"] == got["many"] == 4 and got["over"]
    # a worker that can't begin is no loss but of time, and a small computer has none
    assert got["alone"] == "said no" and got["rooms"] == [0, 0, 4]
