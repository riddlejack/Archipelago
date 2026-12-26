"""The weather of any day: the record's packed blocks read the same by the builder and by the page, the year a world brings along, and what a snowfall leaves lying."""
import base64
import json
import shutil
import subprocess
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pytest

from photocopy import net
from photocopy.sources import archive

HERE = Path(__file__).parent
VIEWER = HERE.parent / "viewer"
BLOCKS = json.loads((HERE / "archive_blocks.json").read_text())  # out of the real files, checked against Open-Meteo's own reader
node = pytest.mark.skipif(not shutil.which("node") or not (VIEWER / "node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
RUN = """
import { createRequire } from 'node:module'; import fs from 'node:fs';
const [,, viewer, dir, told] = process.argv, { buildSync } = createRequire(viewer + '/x.js')('esbuild');
buildSync({ stdin: { contents: "export * from './weather'; export { numbers } from './weather-archive';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/w.mjs' });
const { Weather, clockOf, moment, words, numbers } = await import(dir + '/w.mjs'), say = (v) => fs.writeFileSync(dir + '/said.json', JSON.stringify(v)), given = JSON.parse(fs.readFileSync(told, 'utf8'));
"""


def _node(tmp_path, code: str, given) -> object:
    (tmp_path / "given.json").write_text(json.dumps(given))
    (tmp_path / "run.mjs").write_text(RUN + code)
    r = subprocess.run(["node", tmp_path / "run.mjs", VIEWER, tmp_path, tmp_path / "given.json"], capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stdout + r.stderr
    return json.loads((tmp_path / "said.json").read_text())


def _check(b: dict, v: np.ndarray):
    assert (int(v.sum()), int(v.min()), int(v.max()), [int(q) for q in v[::len(v) // 12]]) == (b["sum"], b["least"], b["most"], b["some"])


@pytest.mark.parametrize("b", BLOCKS, ids=[b["name"] for b in BLOCKS])
def test_blocks_are_read(b):
    _check(b, archive._undo(base64.b64decode(b["block"]), b["n"], True))
    at = archive._undo(base64.b64decode(b["index"]), 64, False)
    assert (at[0], at[-1]) == (b["first"], b["last"]) and (np.diff(at) > 0).all()


@node
def test_the_page_reads_the_same(tmp_path):
    for b, v in zip(BLOCKS, _node(tmp_path, "say(given.map((b) => [...numbers(new Uint8Array(Buffer.from(b.block, 'base64')), b.n)]));", BLOCKS)):
        _check(b, np.array(v))


@node
def test_the_page_reads_exceptions_that_stand_unpacked(tmp_path):
    # begins at 5; then four numbers of one bit (1 0 1 0), of which the second and the fourth are 300 and 40,000 times two larger
    block = [5, 1 << 6 | 1, 2, 0b0101, 255, *(300).to_bytes(2, "little"), *(40000).to_bytes(2, "little"), 1, 3]
    said = _node(tmp_path, "say([...numbers(new Uint8Array(given), 5)]);", block)
    steps = [-1, 300, -1, 40000]  # up is even, down is odd
    want = (5 + np.cumsum([0, *steps])).astype(np.int16)
    assert said == want.tolist()


def test_a_year_that_cannot_be_read_costs_no_more_than_itself(monkeypatch):
    def odd(*_):
        raise OverflowError("too large a number")
    monkeypatch.setattr(archive, "series", odd)
    with pytest.raises(net.Unavailable):
        archive.year(40.7, -74., datetime(2025, 7, 1, tzinfo=timezone.utc))


# a week with a snowstorm in it, then a thaw with rain: hours from 1 December 2020
FROM = int(datetime(2020, 12, 1, tzinfo=timezone.utc).timestamp() // 3600)


def _winter(model, name, lat, lon, start, hours):
    h = np.arange(hours) + int(start.timestamp() // 3600) - FROM
    storm, thaw = (h >= 240) & (h < 252), h >= 360
    if name == "snow_depth":
        return np.where(h > 5, np.nan, 0.)
    v = dict(temperature_2m=np.where(thaw, 8., -4.), dew_point_2m=np.where(thaw, 6., -6.), precipitation=storm * 2. + ((h >= 380) & (h < 384)) * 5., snowfall_water_equivalent=storm * 2.,
             cloud_cover_low=np.zeros(hours), wind_u_component_10m=np.full(hours, 3.), wind_v_component_10m=np.full(hours, -4.), boundary_layer_height=np.full(hours, 500.)).get(name, np.full(hours, 20.))
    return np.where((h >= 0) & (h < 8000), v, 7.)


@pytest.fixture
def world(monkeypatch):
    monkeypatch.setattr(archive, "series", _winter)
    said, b = archive.year(40.758, -73.9855, datetime(2020, 12, 17, tzinfo=timezone.utc))
    assert len(b) == said["hours"] * len(said["rows"]) and b.dtype == np.uint8
    doc = dict(anchor=dict(lat=40.758, lon=-73.9855, elevation=10), time=dict(utc="2020-07-01T16:00:00+00:00", offset_h=-4, zone="America/New_York"), weather=None, buildings=dict(count=3000), year=dict(file="year.gzb", **said))
    return dict(doc=doc, bytes=base64.b64encode(b.tobytes()).decode(), at=[(FROM + h) * 3600000 for h in (200, 246, 262, 300, 400)])


@node
def test_a_snowfall_and_a_thaw(tmp_path, world):
    before, falls, morning, later, thawed = _node(tmp_path, """
const src = { bin: async () => new Uint8Array(Buffer.from(given.bytes, 'base64')).buffer };
const w = await Weather.load(given.doc, src, given.at[1]);
say(await Promise.all(given.at.map(async (t) => { const h = (w.has(t) ? w : await Weather.load(given.doc, src, t)).at(t); return { ...h, said: words(h, true) }; })));""", world)
    assert before["deep"] == before["things"] == before["snowfall"] == 0 and not before["folk"]["snow"]
    assert falls["snowfall"] > 1.8 and falls["rain"] == 0 and falls["record"]["cloud_cover_low"] > 90, "nothing falls out of a clear sky"
    assert falls["said"]["sky"] == "Heavy snow" and falls["said"]["degrees"] == "25 °F" and "northwest" in falls["said"]["wind"]
    assert falls["haze"] > 20 * before["haze"], "falling snow hides what is far"
    assert .15 < morning["deep"] < .35 and morning["things"] > .95 and morning["folk"]["snow"] and morning["folk"]["wet"] == 0
    assert later["road"] < .1 < .6 < later["things"] and later["deep"] > .12, "a town clears its roads first"
    assert thawed["things"] < .05 and thawed["wet"] > .5 and thawed["high"] > later["high"] + 8


@node
def test_the_clocks_of_the_place(tmp_path, world):
    summer, winter, said, day = _node(tmp_path, "const d = given.doc; say([clockOf(d, Date.parse('2024-07-01T12:00Z')), clockOf(d, Date.parse('2024-12-01T12:00Z')), new Date(moment(d, '2020-12-17T09:30')).toISOString(), new Date(moment(d, '2020-07-04')).toISOString()]);", world)
    assert (summer, winter, said, day) == (-4, -5, "2020-12-17T14:30:00.000Z", "2020-07-04T16:00:00.000Z")


def test_a_year_that_nobody_has_is_said(monkeypatch):
    monkeypatch.setattr(archive, "series", lambda m, n, a, b, s, hours: np.full(hours, np.nan))
    with pytest.raises(net.Unavailable):
        archive.year(0, 0, datetime(2020, 1, 1, tzinfo=timezone.utc))


RAW = bytes([0, 1 << 6 | 0, 2, 255]) + (300).to_bytes(2, "little") + (301).to_bytes(2, "little") + bytes([5, 127])  # nought, then a block of 128 with two exceptions


def test_numbers_that_packing_would_not_shrink_stand_as_they_are():
    """Where the exceptions of a block begin with 255 they follow two bytes each. Snow in New York is written so."""
    v = archive._undo(RAW, 129, True)
    assert v[5] == 0 and (v[6:128] == 150).all() and v[128] == -1  # up by 150 at the sixth, down by 151 at the last
    index = bytes([0, 1 << 6 | 1, 1, 1, 255]) + (70000).to_bytes(8, "little") + bytes([1])  # where blocks begin: 1 further on, then 140,000
    assert archive._undo(index, 3, False).tolist() == [0, 1, 140001]


@node
def test_the_page_reads_those_the_same(tmp_path):
    assert _node(tmp_path, "say([...numbers(new Uint8Array(given), 129)]);", list(RAW)) == archive._undo(RAW, 129, True).tolist()


@node
def test_a_great_storm_shuts_a_town_for_days(tmp_path, monkeypatch):
    great = lambda model, name, *a: _winter(model, name, *a) * (2.5 if name in ("precipitation", "snowfall_water_equivalent") else 1)
    monkeypatch.setattr(archive, "series", great)
    said, b = archive.year(42.36, -71.07, datetime(2020, 12, 17, tzinfo=timezone.utc))
    doc = dict(anchor=dict(lat=42.36, lon=-71.07, elevation=10), time=dict(utc="2020-07-01T16:00:00+00:00", offset_h=-4, zone="America/New_York"), weather=None, buildings=dict(count=3000), year=dict(file="year.gzb", **said))
    after, days = _node(tmp_path, """
const src = { bin: async () => new Uint8Array(Buffer.from(given.bytes, 'base64')).buffer };
say(await Promise.all(given.at.map(async (t) => (await Weather.load(given.doc, src, t)).at(t))));""", dict(doc=doc, bytes=base64.b64encode(b.tobytes()).decode(), at=[(FROM + h) * 3600000 for h in (258, 350)]))
    assert after["deep"] > .5 and after["lost"] > .9 and after["road"] == after["paved"] == 1, "no plough keeps up with two feet in half a day"
    assert days["lost"] < .1 and days["road"] < .1 and days["deep"] > .4, "four days on it is dug out"
