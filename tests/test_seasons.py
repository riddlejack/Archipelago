"""The same place in another month: when its grass withers, what flowers then, and what that does to the picture from above."""
import json
import shutil
import subprocess
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest

from photocopy import plants, surface, trees
from photocopy.raster import Grid

VIEWER = Path(__file__).parent.parent / "viewer"


@pytest.mark.parametrize("name, lat, lon, height, brown, green", [
    ("New York", 40.77, -73.97, 20, (1, 2), (5, 6, 7, 8, 9)), ("Jackson Hole", 43.8, -110.56, 2050, (12, 1, 2, 3), (6, 9)), ("Serengeti", -2.43, 34.8, 1550, (6, 7, 8, 9), (1, 2, 3)),
    ("San Francisco", 37.8, -122.42, 50, (6, 7, 8, 9), (2, 3)), ("Rome", 41.9, 12.45, 40, (7, 8), (3, 4)), ("London", 51.5, 0, 20, (), range(1, 13)), ("Delhi", 28.6, 77.2, 215, (4, 5), (8, 9))])
def test_when_grass_withers(name, lat, lon, height, brown, green):
    q = plants.withering(lat, lon, height)
    wild, lawn = q["wild"], q["lawn"]
    assert len(wild) == len(lawn) == 12 and all(0 <= v <= 1 for v in wild + lawn)
    assert all(wild[m - 1] > .5 for m in brown) and all(wild[m - 1] < .35 for m in green), (name, wild)
    assert all(b <= a + .02 for a, b in zip(wild, lawn))  # (somebody waters it)


def test_a_frost_browns_a_lawn_and_a_drought_hardly_does():
    assert plants.withering(41.88, -87.6, 180)["lawn"][0] > .7 and max(plants.withering(37.8, -122.42, 50)["lawn"]) < .35


def _world(month, lat=41.0, lon=-74.0):
    g, T = Grid(64, 128), np.zeros((4, 12), np.float32)
    T[:, 5] = [trees.NAMES.index(q) for q in ("oak", "oak", "elm", "spruce")]
    colour = np.zeros((256, 256, 3), np.float32) + (.06, .09, .04)
    return SimpleNamespace(grids=[g, Grid(400, 64)], frame=SimpleNamespace(lat=lat, lon=lon), origin_elevation=100., when=datetime(2025, month, 12), place={"cc": "US"},
                           data=dict(trees=T, classes=[np.full((256, 256), surface.GRASS, np.uint8)], colours=[colour], covers=[]))


def test_a_year_tells_only_what_differs_and_every_bush_by_its_place():
    w = _world(7)
    p = plants.describe(w)
    y = plants.year(w, p)
    assert y["now"] == 6 and y["leafy"] == .75 and len(y["months"]) == 12 == len(y["fallen"])
    assert "flowers" not in y["months"][6] and "sward" not in y["months"][6]
    assert y["months"][0]["flowers"] == [] and p["flowers"]
    assert all(len(m["bushes"]) == len(p["bushes"]) for m in y["months"])
    assert y["months"][0]["straw"] > y["months"][6]["straw"]
    assert y["fallen"][10] == 1 and y["fallen"][4] < .05
    assert len(json.dumps(y)) < 60_000


def test_leaves_fall_in_may_in_the_south():
    assert plants.year(w := _world(1, -37.8, 145.), plants.describe(w))["fallen"][4] == 1


@pytest.mark.skipif(not shutil.which("node") or not (VIEWER / "node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_the_picture_from_above_turns(tmp_path):
    out = tmp_path / "season.mjs"
    subprocess.run([str(VIEWER / "node_modules/.bin/esbuild"), "src/season-sums.ts", "--bundle", "--format=esm", "--platform=node", f"--outfile={out}", "--log-level=error"], cwd=VIEWER, check=True)
    (tmp_path / "ask.mjs").write_text(f"""import {{ turnedColour as t }} from {json.dumps(str(out))};
const by = (o) => ({{ wild: 0, lawn: 0, autumn: 0, bare: 0, ...o }}), green = [.05, .08, .03], straw = [.20, .16, .10];
console.log(JSON.stringify([t(green, {surface.GRASS}, false, by({{ wild: .8 }})), t(straw, {surface.GRASS}, false, by({{ wild: -.9 }})), t(green, {surface.GRASS}, true, by({{ wild: .8 }})), t(green, {surface.ASPHALT}, false, by({{ wild: 1, lawn: 1, bare: 1 }})),
  t(green, {surface.FOREST}, false, by({{ bare: 1 }})), t(green, {surface.FOREST}, false, by({{ autumn: 1 }}))]));""")
    withered, fresh, mown, street, bare, rust = json.loads(subprocess.run(["node", str(tmp_path / "ask.mjs")], capture_output=True, text=True, check=True).stdout)
    assert withered[0] > withered[1] > withered[2] and withered[1] > .08  # straw, and paler than it was
    assert fresh[1] > fresh[0] * 1.3
    assert mown == street == [.05, .08, .03]  # a lawn goes by its own number, and a street by none
    assert bare[0] > bare[1] and rust[0] > 1.35 * rust[1]


@pytest.mark.skipif(not shutil.which("node") or not (VIEWER / "node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_autumn_comes_late_to_europe(tmp_path):
    out = tmp_path / "grow.mjs"
    subprocess.run([str(VIEWER / "node_modules/.bin/esbuild"), "src/tree-grow.ts", "--bundle", "--format=esm", "--platform=node", f"--outfile={out}", "--log-level=error"], cwd=VIEWER, check=True)
    (tmp_path / "ask.mjs").write_text(f"""import {{ season as s }} from {json.dumps(str(out))};
console.log(JSON.stringify([s(47.67, 1090, 301, 11.9), s(47.67, 1090, 330, 11.9), s(44.0, 500, 301, -71.5), s(51.5, 20, 310, 0), s(68.3, 400, 262, 18.8), s(55.75, 150, 300, 37.6)]));""")
    alps, november, hampshire, london, lapland, moscow = json.loads(subprocess.run(["node", str(tmp_path / "ask.mjs")], capture_output=True, text=True, check=True).stdout)
    assert alps["autumn"] > .9 and alps["bare"] < .1  # the Spitzingsee stood in gold on 28 October 2023, and had been drawn in bare twigs
    assert november["bare"] == 1 and london["bare"] < .2 < london["autumn"]
    assert hampshire["bare"] > alps["bare"] and lapland["autumn"] > .5 and moscow["bare"] > .5
