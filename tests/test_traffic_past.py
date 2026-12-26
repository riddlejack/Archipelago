"""A world set to a day of long ago by its address has the traffic that a world built for that day has (viewer/src/traffic-past.ts, photocopy/traffic_tables.py)."""
import json
import pathlib
import shutil
import subprocess
from dataclasses import asdict

import pytest

from photocopy import traffic_tables

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync, readFileSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/past-');
buildSync({ entryPoints: [viewer + '/src/traffic-past.ts'], bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs', logLevel: 'error' });
const { dated, setBack } = await import(dir + '/b.mjs'), ask = JSON.parse(readFileSync(0, 'utf8'));
const doc = { place: { cc: 'us' }, time: { utc: '2026-06-01T12:00:00Z' }, traffic: ask[0].look, folk: {} };
setBack(doc, Date.UTC(1978, 1, 7)); const first = JSON.stringify(doc.traffic); setBack(doc, Date.UTC(1978, 1, 7));
console.log(JSON.stringify({ all: ask.map((q) => dated(q.look, q.year, q.cc)), doc: [doc.traffic.year, doc.folk.year, doc.era, first === JSON.stringify(doc.traffic)] }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_the_page_and_the_builder_go_back_alike():
    ask = [(cc, y) for cc in ("US", "CN", "FR", "CU") for y in (1962, 1978, 1990, 2008, 2019)]
    looks = {cc: traffic_tables.traffic(cc) for cc in {a for a, _ in ask}}
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True,
                                    input=json.dumps([dict(cc=cc, year=y, look=asdict(looks[cc])) for cc, y in ask])).stdout)
    assert out["doc"] == [1978, 1978, 1978, True]
    for (cc, y), got in zip(ask, out["all"]):
        want = asdict(traffic_tables.dated(looks[cc], y, cc))
        for k in ("bodies", "bodies_open", "colours"):
            for q, v in want[k].items():
                assert abs(got[k].get(q, 0) - v) < 2e-3, (cc, y, k, q)
        assert abs(got["age"] - want["age"]) < .06 and abs(got["old_share"] - want["old_share"]) < 4e-3


def test_an_american_street_of_1978_is_full_of_its_own_cars():
    """What the page chooses from: nothing that was not made yet, and something for every kind that was about."""
    made = json.loads((ROOT / "viewer/public/vehicles/index.json").read_text())
    for cc in ("US", "FR"):
        here = [d for d in made.values() if not d.get("wheel") and (not d.get("where") or cc in d["where"].split()) and d["year"] <= 1978]
        assert {"sedan", "wagon", "hatch", "van"} <= {d["kind"] for d in here} | ({"wagon"} if cc == "FR" else set())
    assert made["woody"]["second"]
