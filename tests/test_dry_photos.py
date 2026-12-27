"""A photo's place is dry whatever the record of its hour says of rain, and keeps its snow, its clouds and its wind."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/dry-');
buildSync({ stdin: { contents: "export { Weather } from './weather';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', outfile: dir + '/b.mjs' });
const { Weather } = await import(dir + '/b.mjs');
const n = 60, row = (v) => new Float32Array(n).fill(v), H = 3600000, start = 480000;
const at = (snow, dry) => {
  const w = new Weather({ anchor: { lat: 50, lon: 5 }, place: {}, time: { offset_h: 1, utc: '2024-05-01T10:00:00Z' } }, start, n, { temperature_2m: row(snow ? -4 : 12), dew_point_2m: row(snow ? -5 : 11), precipitation: row(1.2), snowfall_water_equivalent: row(snow ? 1.2 : 0), cloud_cover_low: row(90), wind_u_component_10m: row(3), wind_v_component_10m: row(0) });
  w.dry = dry;
  const h = w.at((start + 40) * H);
  return { rain: h.rain > 0, wet: h.wet > 0.3, snow: h.snowfall > 0, lies: h.things > 0.5, said: h.record.precipitation > 0, low: Math.round(h.record.cloud_cover_low), wind: Math.round(h.record.wind_speed_10m) };
};
console.log(JSON.stringify([at(false, false), at(false, true), at(true, false), at(true, true)]));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_the_day_of_a_photo_has_no_rain():
    asked, photo, snow, snowy = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    assert asked["rain"] and asked["wet"] and asked["said"]
    assert not photo["rain"] and not photo["wet"] and not photo["said"]
    assert photo["low"] >= 90 and photo["wind"] == asked["wind"]
    assert snow["snow"] and snowy["snow"] and snowy["lies"] == snow["lies"]
