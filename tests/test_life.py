"""Which animals live where: nothing in the wrong half of the world, the wrong month or the wrong hour."""

import json
import subprocess
from pathlib import Path

import pytest

from photocopy import life
from photocopy.sources import gbif

# lat, lon, climate, month, the sun's height, what lies about; what may well be there; what must never be
PLACES = {
    "Snake River": (43.8, -110.6, "steppe", 8, 40, dict(river=.1, open=.8, wood=.3), {"elk", "bison", "pronghorn", "mule deer"}, {"NOT", "red deer", "herring gull", "reindeer"}),
    "Great Ocean Road": (-38.7, 143.1, "temperate", 3, 40, dict(sea=.4, open=.5, wood=.2), {"grey kangaroo", "wallaby"}, {"elk", "herring gull", "bald eagle"}),
    "Hallstatt": (47.6, 13.7, "temperate", 6, 40, dict(lake=.4, wood=.4, crag=.4, open=.2, town=.1), {"chamois", "ibex"}, {"bighorn sheep", "moose"}),
    "Serengeti": (-2.5, 34.9, "tropic", 7, 45, dict(open=1.0), {"plains zebra", "wildebeest", "Thomson's gazelle", "giraffe", "impala"}, {"elk", "cow", "reindeer"}),
    "Abisko, summer": (68.4, 18.8, "alpine", 7, 30, dict(lake=.2, open=.5), {"reindeer", "moose"}, {"red deer", "cow", "pigeon"}),
    "Rome": (41.9, 12.5, "mediterranean", 6, 50, dict(town=.9, river=.03), {"pigeon"}, {"wild goat", "roe deer", "cow", "horse"}),
    "Polder": (52.3, 4.9, "temperate", 5, 45, dict(farm=.6, lake=.05, open=.9), {"cow", "sheep", "horse"}, {"bison", "zebu cattle"}),
    "Mongolia": (47.0, 105.0, "steppe", 7, 50, dict(open=1.0), {"steppe horse", "Mongolian gazelle"}, {"pronghorn", "guanaco"}),
    "Patagonia": (-50.9, -73.0, "steppe", 1, 50, dict(open=.9, lake=.2), {"guanaco"}, {"llama", "elk", "bison"}),
    "Delhi": (28.6, 77.2, "tropic", 12, 35, dict(town=.8), {"pigeon"}, {"chital", "zebu cattle"}),
    "Antarctic Peninsula": (-64.8, -62.9, "alpine", 1, 30, dict(sea=.6), {"penguin"}, {"reindeer", "sheep", "pigeon"}),
    "Sahara": (25.0, 5.0, "desert", 3, 45, dict(bare=1.0, open=.12), {"camel", "oryx"}, {"cow", "mallard"}),
    "South Island": (-44.6, 170.0, "temperate", 1, 50, dict(open=.9, lake=.1, farm=.2), {"sheep", "red deer", "cow"}, {"grey kangaroo", "elk"}),
    "Montserrat": (41.6, 1.8, "mediterranean", 5, 45, dict(crag=.5, wood=.5, open=.4, town=.1), {"ibex"}, {"wild goat", "chamois", "red kangaroo"}),
    "Tibet": (31.0, 91.0, "alpine", 7, 50, dict(open=1.0), {"yak"}, {"camel", "bison"}),
}


@pytest.mark.parametrize("where", PLACES)
def test_the_kinds_belong(where):
    *at, some, none = PLACES[where]
    seen = [s["name"] for seed in range(12) for s in life.choose(*at, seed=seed)]
    assert set(seen) & some
    assert not set(seen) & none
    assert any(s["plan"] == "bird" for s in life.choose(*at, seed=1))


def test_the_year_turns_the_other_way_down_there():
    """Antlers fall in the north's early spring, which is the south's early autumn."""
    stag = lambda lat, lon, m: [s["male"].get("horns") for seed in range(30) for s in life.choose(lat, lon, "temperate", m, 40, dict(open=1.0), seed=seed) if s["name"] == "red deer"]
    assert set(stag(57, -4, 10)) == {"elk"} and set(stag(57, -4, 3)) == {None}
    assert set(stag(-44.6, 169, 4)) == {"elk"} and set(stag(-44.6, 169, 10)) == {None}


def test_nobody_is_out_of_season_or_up_too_late():
    fly = lambda lat, m, sun, rain=0.0: {(s["name"], s.get("air")) for seed in range(20) for s in life.choose(lat, 10, "temperate" if abs(lat) < 60 else "boreal", m, sun, dict(farm=.4, open=.9, lake=.1), rain, seed)}
    summer, winter = {n for n, _ in fly(50, 6, 50)}, {n for n, _ in fly(50, 1, 15)}
    assert {"barn swallow", "swift"} & summer and not {"barn swallow", "swift", "white stork"} & winter
    assert any(a == "soar" for _, a in fly(50, 6, 50))
    assert all(a is None for _, a in fly(50, 6, -20)), "nothing flies in the dark"
    assert not any(a == "soar" for _, a in fly(50, 6, 50, 2.0)), "no thermals in the rain"


@pytest.mark.parametrize("lat,lon,want", [(43.8, -110.6, "NA"), (64.1, -21.9, "EU"), (-50.9, -73, "LA"), (-38.7, 143.1, "AU"), (-44.6, 170, "NZ"), (28.6, 77.2, "IN"), (-2.5, 34.9, "AF"), (35.7, 139.7, "EA"), (-65, -63, "AN"), (30, 31, "ME"), (1.3, 103.8, "SE"), (21.3, -157.8, "OC")])
def test_regions(lat, lon, want):
    assert life.region(lat, lon) == want


def test_every_kind_is_fit_to_draw():
    names = [(s["name"], s["months"]) for s in life.SPECIES]  # a gull or a ptarmigan has a summer and a winter dress
    assert len(names) == len(set(names))
    for s in life.SPECIES:
        assert .05 < s["size"] < (6.5 if s["slot"] == "swim" else 3.3) and 1 <= s["group"][0] <= s["group"][1] <= 24
        for part in life._dress({k: v for k, v in s["dress"].items() if isinstance(v, str)}).values():
            assert all(0 <= v <= .9 for v in part), s["name"]


def test_the_whole_earth_has_something():
    assert not life.choose(-75, 0, "alpine", 6, 40, dict(bare=1.0), seed=5), "but not the ice in midwinter"
    for lat in range(-55, 80, 10):
        for lon in range(-180, 180, 20):
            for kind in ("temperate", "tropic", "desert", "alpine"):
                got = life.choose(lat, lon, kind, 6, 40, dict(open=.8, sea=.2), seed=5)
                assert got, (lat, lon, kind)
                assert sum(s["count"] for s in got) <= 100


def test_a_world_says_it_made_them_up(world, bundle):
    doc = json.loads((bundle / "world.json").read_text())
    assert doc["life"]["species"] and doc["life"] == json.loads(json.dumps(world.data["life"]))
    assert [r["how"] for r in world.receipt if r["part"] == "animals"] == ["invented"]
    assert life.choose(43.8, -110.6, "steppe", 8, 40, dict(open=1.0), seed=4) == life.choose(43.8, -110.6, "steppe", 8, 40, dict(open=1.0), seed=4)


def test_what_people_wrote_down_outranks_the_table():
    met = lambda **k: [gbif.Kind(n.replace("_", " "), "", "", c) for n, c in k.items()]
    birds = met(Haliaeetus_leucocephalus=900, Pandion_haliaetus=300, Corvus_corax=700, Cygnus_buccinator=500, Turdus_migratorius=2000)
    mammals = met(Bison_bison=400, Antilocapra_americana=90)
    near = dict(open=1.0, river=.1)
    names = {s["name"] for seed in range(30) for s in life.choose(43.8, -110.6, "steppe", 8, 40, near, seed=seed, records=dict(birds=birds, mammals=mammals))}
    assert {"bison", "raven", "trumpeter swan"} <= names and names & {"bald eagle", "osprey"}
    assert not names & {"elk", "mule deer", "turkey vulture", "red-tailed hawk", "great blue heron"}, "plenty was written down here, and never these"
    few = {s["name"] for seed in range(30) for s in life.choose(43.8, -110.6, "steppe", 8, 40, near, seed=seed, records=dict(birds=birds[:0], mammals=mammals[1:][:0]))}
    assert "elk" in few, "with nothing written down the table decides"


def test_every_wild_kind_has_its_latin_name():
    tame = {"sheep", "cow", "brown cow", "spotted cow", "range cattle", "zebu cattle", "water buffalo", "horse", "steppe horse", "yak", "camel"}
    assert {s["name"] for s in life.SPECIES} == set(life.LATIN) | tame


def test_records_are_read(monkeypatch):
    asked = []

    def answer(url, params=None, **kw):
        asked.append((url, params))
        if url.endswith("search"):
            return dict(count=12, facets=[dict(field="SPECIES_KEY", counts=[dict(name="7", count=9), dict(name="8", count=3)])])
        return dict(canonicalName="Bison bison", vernacularName="American Bison", family="Bovidae") if url.endswith("/7") else None
    monkeypatch.setattr(gbif.net, "get_json", answer)
    assert gbif.seen(43.8, -110.56, "mammals", 12) == [gbif.Kind("Bison bison", "American Bison", "Bovidae", 9)]
    assert asked[0][1]["month"] == [11, 12, 1] and asked[0][1]["geoDistance"] == "43.80,-110.56,25km"


@pytest.mark.parametrize("lat,lon,kind,month,near,never", [
    (64.0, -21.0, "arctic", 7, dict(open=.9, sea=.2, river=.1), {"rough-legged buzzard", "barn swallow", "golden eagle", "common tern", "reindeer"}),  # Iceland's west
    (37.72, -119.66, "alpine", 7, dict(open=.4, wood=.6, river=.1, crag=.5), {"common tern", "elk", "herring gull"}),  # Yosemite Valley
    (43.8, -110.56, "steppe", 8, dict(open=.9, river=.1), {"common tern", "herring gull"}),  # Jackson Hole
    (44.1, 9.7, "mediterranean", 6, dict(open=.5, sea=.3, town=.1, crag=.3), {"herring gull", "carrion crow", "wild goat", "griffon vulture", "chamois"}),  # Cinque Terre
    (39.96, 3.21, "mediterranean", 4, dict(open=.5, sea=.4, crag=.4), {"oystercatcher", "roe deer", "herring gull"}),  # Formentor
])
def test_nobody_is_where_they_never_were(lat, lon, kind, month, near, never):
    seen = {s["name"] for seed in range(25) for s in life.choose(lat, lon, kind, month, 40, near, seed=seed)}
    assert seen and not seen & never, seen
    assert set(life.RANGE) <= {s["name"] for s in life.SPECIES}


def test_in_the_heat_of_a_summer_day_few_of_a_herd_are_out():
    herd = lambda sun, month=8: [s["count"] for k in range(12) for s in life.choose(43.8, -110.5, "steppe", month, sun, dict(open=.8, river=.1), seed=k) if s["name"] == "elk"]
    assert max(herd(45)) <= 4 < 6 <= min(herd(12))
    assert min(herd(28, 10)) >= 6
    out = lambda sun: [s for k in range(12) for s in life.choose(43.8, -110.5, "steppe", 8, sun, dict(open=.8, river=.1), seed=k) if s["name"] == "elk"]
    assert all(s.get("shade") for s in out(45)) and not any(s.get("shade") for s in out(12)), "and those keep to the edge of the trees"


def test_wild_turkeys_keep_out_of_the_middle_of_town():
    from photocopy.sources.gbif import Kind
    got = lambda town: {s["name"] for k in range(6) for s in life.choose(39.17, -86.53, "temperate", 10, 25, dict(open=.6, wood=.4, town=town), seed=k, records=dict(birds=[Kind("Meleagris gallopavo", "", "", 570), Kind("Turdus migratorius", "", "", 1200)]))}
    assert "wild turkey" in got(.1) and "wild turkey" not in got(1) and "American robin" in got(1)


def test_a_seal_met_once_in_a_while_lies_alone():
    from photocopy.sources.gbif import Kind
    near = dict(sea=.4, crag=.2, open=.6)
    seals = lambda met: [s["count"] for k in range(12) for s in life.choose(-38.7, 143.1, "heath", 12, 40, near, seed=k, records=dict(mammals=[Kind("Neophoca cinerea", "", "", met), Kind("Macropus giganteus", "", "", 90)])) if s["name"] == "sea lion"]
    assert set(seals(6)) == {1}
    assert min(seals(80)) >= 5


def test_dolphins_come_where_people_met_them():
    """They are drawn with the birds, and written down with the beasts."""
    from photocopy.sources.gbif import Kind
    names = lambda met, **near: {s["name"] for k in range(6) for s in life.choose(-42.4, 173.7, "heath", 1, 45, near, seed=k, records=dict(mammals=[Kind("Aethalodelphis obscurus", "", "", met), Kind("Arctocephalus forsteri", "", "", 600)]))}
    assert "dusky dolphin" in names(190, sea=.5, open=.4)
    assert "dusky dolphin" not in names(190, open=.9), "nor on land"
    assert "dusky dolphin" not in names(5, sea=.5, open=.4), "nor where one was seen once from a boat"
    assert not {s["name"] for s in life.choose(-42.4, 173.7, "heath", 1, 45, dict(sea=.5), seed=1)} & {"dusky dolphin", "orca"}, "nor where nobody wrote any down"


def test_a_raccoon_waits_for_dusk_and_a_bear_keeps_out_of_town():
    from photocopy.sources.gbif import Kind
    got = lambda sun, near, *met: {s["name"] for k in range(6) for s in life.choose(41, -74, "temperate", 6, sun, near, seed=k, records=dict(mammals=[Kind(n, "", "", c) for n, c in met]))}
    park = dict(open=.6, wood=.4)
    assert "raccoon" in got(4, park, ("Procyon lotor", 300), ("Sciurus carolinensis", 500))
    assert "raccoon" not in got(50, park, ("Procyon lotor", 300), ("Sciurus carolinensis", 500))
    assert "black bear" in got(40, park, ("Ursus americanus", 90), ("Tamias striatus", 200))
    assert "black bear" not in got(40, park, ("Ursus americanus", 9), ("Sciurus carolinensis", 5000)), "one that strayed near once is no neighbour"
    assert "black bear" not in got(40, dict(park, town=.1), ("Ursus americanus", 90), ("Tamias striatus", 200))


def test_birds_sit_in_trees_and_owls_come_out_at_night():
    from photocopy.sources.gbif import Kind
    near = dict(wood=.6, open=.4)
    book = dict(birds=[Kind(n, "", "", c) for n, c in (("Ramphastos ambiguus", 200), ("Bubo virginianus", 60), ("Pitangus sulphuratus", 180), ("Coragyps atratus", 200))])
    drawn = lambda sun: [s for k in range(12) for s in life.choose(9.4, -84.1, "tropic", 2, sun, near, seed=k, records=book)]
    got = lambda sun: {s["name"]: s for s in drawn(sun)}
    day, night = got(45), got(-20)
    assert day["yellow-throated toucan"]["on"] == "tree" and "great horned owl" not in day
    assert "great horned owl" in night and "yellow-throated toucan" not in night, "by night the toucan sleeps"
    up = [(s["perch"], s["rest"]) for s in drawn(45) if s["name"] == "great kiskadee"]
    assert 0 < sum(a for a, _ in up) < sum(b for _, b in up) and all(a <= b for a, b in up), "some of those that feed on the ground rest in a tree, and not all"


def test_records_say_which_stock_is_kept():
    """Few write down a cow, so none on record means nothing; but where sheep are written down, sheep stand."""
    from photocopy.sources.gbif import Kind
    near = dict(open=.7, crag=.2)
    herd = lambda *met: {s["name"] for k in range(12) for s in life.choose(63.5, -19.5, "heath", 7, 40, near, seed=k, records=dict(mammals=[Kind(n, "", "", c) for n, c in met])) if s["on"] == "pasture"}
    assert herd(("Ovis aries", 16)) == {"sheep"}
    assert herd(("Bos taurus", 16)) == {"cow"}


VIEWER = Path(__file__).resolve().parent.parent / "viewer"
CLOSE = """
import { createRequire } from 'node:module'; import fs from 'node:fs'; import zlib from 'node:zlib';
const [viewer, dir] = process.argv.slice(2);
const none = { name: 'none', setup(b) { b.onResolve({ filter: /^\\.\\/(load|ask)$/ }, (a) => ({ path: a.path, namespace: 'none' })); b.onLoad({ filter: /.*/, namespace: 'none' }, () => ({ contents: 'export const packed = {}; export const blob = (r) => r.blob(); export const ask = async (n, f) => f(new Response(globalThis.READ(n)));' })); } };
await createRequire(viewer + '/package.json')('esbuild').build({ stdin: { contents: "export { NEARBY, POINT, dressClose, loadSkin } from './life-near'; export { PLAIN, growBeast } from './life-shape';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/n.mjs', plugins: [none] });
globalThis.self = globalThis; globalThis.READ = (n) => fs.readFileSync(viewer + '/public/' + n);
const { NEARBY, POINT, PLAIN, dressClose, loadSkin, growBeast } = await import(dir + '/n.mjs'), out = {};
for (const form of NEARBY) {
  const facts = growBeast(form, {}, undefined, PLAIN).facts, { points: p, idx } = dressClose(await loadSkin(form), form, facts, {}), n = p.length / POINT, at = (k) => Array.from({ length: n }, (_, i) => p[i * POINT + k]);
  const y = at(1), part = at(8), share = at(10), least = (a) => a.reduce((u, v) => Math.min(u, v)), most = (a) => a.reduce((u, v) => Math.max(u, v));
  out[form] = { finite: p.every(Number.isFinite), inside: most([...idx]) < n, triangles: idx.length / 3, low: least(y), high: most(y), share: [least(share), most(share)], parts: [...new Set(part)].sort(), feet: y.every((v, i) => v > 0.12 || (part[i] === 5 || (part[i] === 6 && share[i] > 0.99))), turned: most(at(4).map((v, i) => Math.abs(Math.hypot(v, p[i * POINT + 5], p[i * POINT + 6]) - 1))) };
}
console.log(JSON.stringify(out));
"""


@pytest.mark.skipif(not (VIEWER / "node_modules").exists(), reason="needs npm ci in viewer/")
def test_the_modelled_ones_fit_the_way_their_kind_moves(tmp_path):
    (tmp_path / "run.mjs").write_text(CLOSE)
    r = subprocess.run(["node", tmp_path / "run.mjs", VIEWER, tmp_path], capture_output=True, text=True, timeout=60)
    assert not r.returncode, r.stderr
    for form, b in json.loads(r.stdout.splitlines()[-1]).items():
        assert b["finite"] and b["inside"] and b["turned"] < .02, form
        assert abs(b["low"]) < .02 and 1.0 < b["high"] < 1.5, "it stands on the ground, as tall as its kind"
        assert b["share"] == [0, 1] and {0, 2, 3, 6} <= set(b["parts"]), "a trunk, a head with ears and legs"
        assert b["feet"], "what is near the ground goes all the way with its foot"
        assert b["triangles"] < 60000, form
