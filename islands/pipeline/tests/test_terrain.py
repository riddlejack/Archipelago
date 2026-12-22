"""Checks for the T8 terrain stage (pipeline/terrain.py).

Real-data tests read the committed cache (pipeline/terrain_cache/hallstatt:
the Copernicus GLO-30 crop, the dated Overpass response and the Wikidata
entity) and build into a temporary directory. Where GDAL is installed they
compare against it as an independent implementation (gdallocationinfo for
point samples, gdaldem for the hillshade); without GDAL those tests skip,
visibly.

The planted negatives build from temporary copies of the cache that are
missing, too small, flat, tampered with or carry a wrong reference, and run
the real CLIs (python -m pipeline.terrain, python -m pipeline). Two unit tests
use a synthetic grid (a plane) to pin the resampling arithmetic; they are
labelled as such and prove nothing about Hallstatt.
"""

import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from array import array
from pathlib import Path
from unittest import mock

from PIL import Image, ImageStat

from pipeline import paths, terrain

CACHE = terrain.DEFAULT_CACHE
COMMITTED_OUT = terrain.DEFAULT_OUT
REGION = terrain.REGIONS["hallstatt"]
HAVE_GDAL = bool(shutil.which("gdallocationinfo") and shutil.which("gdaldem"))
ARCHIVE = paths.DEFAULT_ARCHIVE
HAVE_ARCHIVE = ARCHIVE.is_dir() and bool(shutil.which("exiftool"))

# A real place with no cached DEM: the Teton front above the Moosehead area.
UNCACHED = {"id": "tetons", "name": "Teton front", "bbox": [43.70, -110.85, 43.80, -110.70]}


def env_with(**extra):
    e = dict(os.environ)
    e["PYTHONPATH"] = str(paths.REPO_ROOT)
    for k in (terrain.CACHE_ENV, terrain.OUT_ENV, terrain.REGIONS_ENV):
        e.pop(k, None)
    e.update(extra)
    return e


def run_terrain(*args, env=None):
    return subprocess.run([sys.executable, "-m", "pipeline.terrain", *args], cwd=paths.REPO_ROOT,
                          capture_output=True, text=True, env=env or env_with())


def raw_osm():
    return json.loads((CACHE / "hallstatt" / "osm.json").read_text(encoding="utf-8"))


def raw_wikidata():
    return json.loads((CACHE / "hallstatt" / "wikidata.json").read_text(encoding="utf-8"))


def gdal_sample(path, lon, lat, method):
    out = subprocess.run(["gdallocationinfo", "-r", method, "-valonly", "-wgs84", str(path), str(lon), str(lat)],
                         capture_output=True, text=True, check=True)
    return float(out.stdout.strip())


def copy_cache(tmp: Path) -> Path:
    dest = tmp / "cache"
    shutil.copytree(CACHE / "hallstatt", dest / "hallstatt")
    return dest


def rehash(cache: Path, key: str):
    m = json.loads((cache / "hallstatt" / "manifest.json").read_text(encoding="utf-8"))
    m[key]["sha256"] = terrain.sha256_file(cache / "hallstatt" / m[key]["file"])
    (cache / "hallstatt" / "manifest.json").write_text(json.dumps(m, indent=2), encoding="utf-8")


class CachedHallstatt(unittest.TestCase):
    """The committed Hallstatt cache, built into a temp dir."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="t8-terrain-"))
        cls.out = cls.tmp / "out"
        cls.doc = terrain.build_region(REGION, CACHE, cls.out, log=lambda *_: None)
        cls.grid = terrain.read_dem(CACHE / "hallstatt" / "dem.tif")

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_cache_is_intact_and_carries_provenance(self):
        m = json.loads((CACHE / "hallstatt" / "manifest.json").read_text(encoding="utf-8"))
        for key in ("dem", "osm", "wikidata"):
            self.assertEqual(terrain.sha256_file(CACHE / "hallstatt" / m[key]["file"]), m[key]["sha256"], key)
        src = m["dem"]["source"]
        self.assertTrue(src["url"].startswith("https://copernicus-dem-30m.s3.amazonaws.com/"))
        self.assertEqual(src["md5"], src["etag"], "download verified against the S3 ETag")
        self.assertIn("provided under COPERNICUS", src["derived_notice"])
        self.assertIn("ODbL", m["osm"]["licence"])
        self.assertIn('[date:"2025-04-27T00:00:00Z"]', m["osm"]["query"])
        self.assertIn("CC0", m["wikidata"]["licence"])
        g = self.grid
        self.assertEqual((g.width, g.height), (m["dem"]["grid"]["width"], m["dem"]["grid"]["height"]))
        s, w, n, e = REGION.bbox
        cs, cw, cn, ce = g.covers()
        self.assertTrue(cs <= s and cw <= w and cn >= n and ce >= e, "crop covers the bbox")

    def test_hillshade_is_monochrome_real_relief(self):
        imgs = self.doc["hillshade"]["images"]
        self.assertEqual([i["width"] for i in imgs], [1600, 800])
        proj = self.doc["projection"]
        for rec in imgs:
            p = self.out / rec["file"]
            self.assertEqual(terrain.sha256_file(p), rec["sha256"])
            with Image.open(p) as im:
                self.assertEqual(im.size, (rec["width"], rec["height"]))
                rgb = im.convert("RGB")
            r, g, b = rgb.split()
            # WebP stores YUV; a grey source decodes with equal channels (tolerance for rounding).
            span = max(max(abs(x - y) for x, y in zip(r.tobytes(), g.tobytes())),
                       max(abs(x - y) for x, y in zip(g.tobytes(), b.tobytes())))
            self.assertLessEqual(span, 2, "channels equal: monochrome")
            st = ImageStat.Stat(rgb.convert("L"))
            self.assertGreater(st.stddev[0], 30, "not a flat image")
            self.assertAlmostEqual(rec["width"] / rec["height"], proj["width_m"] / proj["height_m"], delta=0.01)

    def test_line_is_the_dated_osm_way(self):
        osm = raw_osm()
        way = next(e for e in osm["elements"] if e["type"] == "way" and e["id"] == 3012119)
        self.assertEqual(way["tags"]["railway"], "funicular")
        self.assertEqual(way["tags"]["name"], "Salzbergbahn")
        geom = [[g["lon"], g["lat"]] for g in way["geometry"]]
        line = self.doc["line"]
        got = line["lonlat"]
        self.assertIn(got, (geom, geom[::-1]))
        # Oriented uphill: the first vertex is the lower station.
        self.assertLess(self.grid.sample_bilinear(*got[0]), self.grid.sample_bilinear(*got[-1]))
        # On 2025-04-27 the two end nodes were tagged aerialway=station and public_transport=station.
        stations = {e["id"]: e for e in osm["elements"] if e["type"] == "node"
                    and "station" in (e.get("tags", {}).get("public_transport"), e.get("tags", {}).get("aerialway"),
                                      e.get("tags", {}).get("railway"))}
        self.assertEqual([s["osm_node"] for s in line["stations"]], [14313436, 14313440])
        for s in line["stations"]:
            self.assertIn(s["osm_node"], stations)
            self.assertEqual((s["lon"], s["lat"]), (stations[s["osm_node"]]["lon"], stations[s["osm_node"]]["lat"]))
        self.assertEqual(line["stations"][0]["name"], "Salzbergbahn Hallstatt")
        self.assertEqual([x["osm_way"] for x in line["extra"]], [81178718])
        # Pixel coordinates follow from lon/lat through the recorded projection.
        p = self.doc["projection"]
        for (lon, lat), (x, y) in zip(line["lonlat"], line["xy"]):
            self.assertAlmostEqual(x, (lon - p["west"]) * p["m_per_deg_lon"] / p["cell_m"], delta=0.05)
            self.assertAlmostEqual(y, (p["north"] - lat) * p["m_per_deg_lat"] / p["cell_m"], delta=0.05)
        self.assertIn("not a GPS track", line["claim"])

    def test_profile_endpoints_within_20_m_of_the_dem(self):
        prof = self.doc["profile"]
        line = self.doc["line"]
        ends = [(line["lonlat"][0], prof["points"][0][1]), (line["lonlat"][-1], prof["points"][-1][1])]
        for (lon, lat), z in ends:
            self.assertLessEqual(abs(z - self.grid.sample_nearest(lon, lat)), 20)
        self.assertEqual(prof["points"][0][0], 0.0)
        self.assertAlmostEqual(prof["points"][-1][0], prof["horizontal_m"], places=1)
        steps = [b[0] - a[0] for a, b in zip(prof["points"], prof["points"][1:])]
        self.assertTrue(all(0 < s <= 5.0 + 1e-6 for s in steps))
        self.assertAlmostEqual(prof["rise_m"], prof["points"][-1][1] - prof["points"][0][1], delta=0.11)
        for c in self.doc["checks"]["endpoints"]:
            self.assertTrue(c["pass"])

    @unittest.skipUnless(HAVE_GDAL, "GDAL (gdallocationinfo) not installed: independent sample check skipped")
    def test_profile_endpoints_match_gdal_samples(self):
        prof, line = self.doc["profile"], self.doc["line"]
        dem = CACHE / "hallstatt" / "dem.tif"
        for (lon, lat), z in ((line["lonlat"][0], prof["points"][0][1]), (line["lonlat"][-1], prof["points"][-1][1])):
            self.assertLessEqual(abs(z - gdal_sample(dem, lon, lat, "nearest")), 20)
            self.assertAlmostEqual(z, gdal_sample(dem, lon, lat, "bilinear"), delta=0.06)

    def test_dem_agrees_with_published_station_elevations(self):
        ent = raw_wikidata()["entities"]["Q110063401"]
        published = sorted(float(c["mainsnak"]["datavalue"]["value"]["amount"]) for c in ent["claims"]["P2044"])
        self.assertEqual(published, [513.0, 838.0])
        dem = [s["ele_dem_m"] for s in self.doc["line"]["stations"]]
        for got, want in zip(dem, published):
            self.assertLessEqual(abs(got - want), 20, f"DEM {got} vs published {want}")

    def test_ledger_entry_for_the_story(self):
        from jsonschema import Draft202012Validator

        schema = json.loads(paths.DEFAULT_SCHEMA.read_text(encoding="utf-8"))
        v = Draft202012Validator({"$defs": schema["$defs"], "$ref": "#/$defs/ledger_entry"})
        # The track's length and mean grade joined the climb in 1df4fb9a (Hallstatt room content, September 30).
        entry, track, grade = self.doc["ledger"]
        for e in (entry, track, grade):
            self.assertEqual(list(v.iter_errors(e)), [], e["id"])
        self.assertEqual((entry["id"], entry["label"], entry["unit"], entry["source"]),
                         ("climb-metres", "Metres climbed", "m", "dem"))
        valley, top = (s["ele_dem_m"] for s in self.doc["line"]["stations"])
        self.assertEqual(entry["value"], 5 * round((top - valley) / 5))
        self.assertAlmostEqual(entry["exact_m"], top - valley, delta=0.11)
        self.assertEqual((track["id"], track["unit"], track["source"]), ("track-metres", "m", "dem"))
        self.assertEqual(track["value"], 5 * round(track["exact_m"] / 5))
        self.assertGreater(track["exact_m"], top - valley)  # along the slope, so longer than the rise
        self.assertEqual((grade["id"], grade["unit"], grade["source"]), ("mean-grade", "%", "dem"))
        self.assertEqual(grade["value"], round(grade["exact_pct"]))

    def test_rebuild_is_byte_identical_and_committed_outputs_are_current(self):
        again = self.tmp / "again"
        terrain.build_region(REGION, CACHE, again, log=lambda *_: None)
        names = sorted(p.name for p in self.out.iterdir())
        self.assertEqual(names, sorted(p.name for p in again.iterdir()))
        for n in names:
            self.assertEqual((self.out / n).read_bytes(), (again / n).read_bytes(), n)
            self.assertTrue((COMMITTED_OUT / n).is_file(), f"committed {n} missing")
            self.assertEqual((COMMITTED_OUT / n).read_bytes(), (self.out / n).read_bytes(),
                             f"committed {n} differs from a fresh build: run python -m pipeline.terrain build")
        lines = []
        terrain.build_region(REGION, CACHE, again, log=lines.append)
        self.assertIn("nothing written", lines[-1])

    @unittest.skipUnless(HAVE_GDAL, "GDAL (gdaldem) not installed: independent hillshade check skipped")
    def test_hillshade_matches_gdaldem(self):
        g = self.grid
        mx, my = terrain.metres_per_degree(g.lat0 - (g.height - 1) * g.dlat / 2)
        mine = terrain.hillshade(g.values, g.width, g.height, mx * g.dlon, my * g.dlat)
        out = self.tmp / "gdal-hs.tif"
        subprocess.run(["gdaldem", "hillshade", "-q", "-alg", "Horn", "-az", "315", "-alt", "45", "-z", "1",
                        "-xscale", repr(mx), "-yscale", repr(my), str(CACHE / "hallstatt" / "dem.tif"), str(out)],
                       check=True, capture_output=True, text=True)
        with Image.open(out) as im:
            ref = im.load()
            worst = 0.0
            for y in range(1, g.height - 1):
                for x in range(1, g.width - 1):
                    s = mine[y * g.width + x]
                    worst = max(worst, abs(ref[x, y] - (1 + 254 * s if s > 0 else 1)))
        self.assertLessEqual(worst, 1.0, "gdaldem output is 1 + 254 * shade, rounded")


class SyntheticArithmetic(unittest.TestCase):
    """Synthetic grids (planes); they pin the geometry, not any real value."""

    def plane_grid(self, a=40.0, b=-25.0, c=500.0):
        w, h = 60, 50
        lon0, lat0, d = 13.60, 47.59, 1 / 3600
        vals = array("f", [a * (lon0 + col * d - 13.6) * 3600 + b * (lat0 - row * d - 47.5) * 3600 + c
                           for row in range(h) for col in range(w)])
        f = lambda lon, lat: a * (lon - 13.6) * 3600 + b * (lat - 47.5) * 3600 + c
        return terrain.Grid(values=vals, width=w, height=h, lon0=lon0, lat0=lat0, dlon=d, dlat=d), f

    def test_bicubic_resample_lands_on_pixel_centres(self):
        grid, f = self.plane_grid()
        bbox = (47.5820, 13.6030, 47.5870, 13.6130)
        proj = terrain.Projection.for_bbox(bbox, 120)
        vals = terrain.resample_to_projection(grid, proj, pad=1)
        W = proj.width + 2
        for (i, j) in ((0, 0), (60, 20), (proj.width - 1, proj.height - 1)):
            lon = proj.west + (i + 0.5) * proj.cell_m / proj.mx
            lat = proj.north - (j + 0.5) * proj.cell_m / proj.my
            self.assertAlmostEqual(vals[(j + 1) * W + (i + 1)], f(lon, lat), delta=0.05)

    def test_profile_samples_follow_the_plane(self):
        grid, f = self.plane_grid()
        proj = terrain.Projection.for_bbox((47.5800, 13.6020, 47.5880, 13.6150), 200)
        line = [(13.6040, 47.5810), (13.6060, 47.5840), (13.6100, 47.5850)]
        prof = terrain.build_profile(grid, line, proj)
        samples, _ = terrain.resample_line(line, proj)
        for (d, z), (_, lon, lat) in zip(prof["points"], samples):
            self.assertAlmostEqual(z, f(lon, lat), delta=0.11)
        seg = sum(math.hypot(*(p - q for p, q in zip(proj.to_m(*b), proj.to_m(*a)))) for a, b in zip(line, line[1:]))
        self.assertAlmostEqual(prof["horizontal_m"], seg, delta=0.1)


class PlantedNegatives(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="t8-negative-"))
        self.out = self.tmp / "out"

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def regions_file(self, *regions):
        p = self.tmp / "regions.json"
        p.write_text(json.dumps({"regions": list(regions)}), encoding="utf-8")
        return p

    def assert_nothing_written(self):
        self.assertFalse(self.out.exists() and any(self.out.iterdir()), "no output may be written")

    def test_uncached_bbox_fails_the_cli_loudly(self):
        r = run_terrain("build", "--regions", str(self.regions_file(UNCACHED)), "--out", str(self.out))
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("error: terrain: no cached DEM tiles for region 'tetons'", r.stderr)
        self.assertIn("refusing to render a flat placeholder", r.stderr)
        self.assertIn("python -m pipeline.terrain fetch --region tetons", r.stderr)
        self.assert_nothing_written()

    def test_uncached_bbox_fails_the_enrich_stage(self):
        with mock.patch.dict(os.environ, {terrain.REGIONS_ENV: str(self.regions_file(UNCACHED)),
                                          terrain.OUT_ENV: str(self.out)}):
            errors = terrain.enrich({}, {})
        self.assertEqual(len(errors), 1)
        self.assertIn("no cached DEM tiles", errors[0])
        self.assert_nothing_written()

    def test_bbox_beyond_the_cached_crop_fails(self):
        s, w, n, e = REGION.bbox
        wider = {"id": "hallstatt", "name": "Hallstatt, too far north", "bbox": [s, w, n + 0.02, e]}
        r = run_terrain("build", "--regions", str(self.regions_file(wider)), "--out", str(self.out))
        self.assertEqual(r.returncode, 1)
        self.assertIn("which does not contain the bbox", r.stderr)
        self.assert_nothing_written()

    def test_flat_dem_is_refused(self):
        cache = copy_cache(self.tmp)
        g = terrain.read_dem(cache / "hallstatt" / "dem.tif")
        flat = terrain.Grid(values=array("f", [504.0] * (g.width * g.height)), width=g.width, height=g.height,
                            lon0=g.lon0, lat0=g.lat0, dlon=g.dlon, dlat=g.dlat)
        terrain.write_dem(flat, cache / "hallstatt" / "dem.tif")
        rehash(cache, "dem")
        with self.assertRaisesRegex(terrain.TerrainError, "flat over the bbox"):
            terrain.build_region(REGION, cache, self.out, log=lambda *_: None)
        self.assert_nothing_written()

    def test_tampered_cache_is_refused(self):
        cache = copy_cache(self.tmp)
        p = cache / "hallstatt" / "osm.json"
        p.write_text(p.read_text(encoding="utf-8").replace("47.5603337", "47.5703337"), encoding="utf-8")
        with self.assertRaisesRegex(terrain.TerrainError, "does not match its manifest hash"):
            terrain.build_region(REGION, cache, self.out, log=lambda *_: None)
        self.assert_nothing_written()

    def test_reference_check_bites(self):
        cache = copy_cache(self.tmp)
        p = cache / "hallstatt" / "wikidata.json"
        text = p.read_text(encoding="utf-8")
        self.assertIn('"amount":"+838"', text)
        p.write_text(text.replace('"amount":"+838"', '"amount":"+868"'), encoding="utf-8")
        rehash(cache, "wikidata")
        with self.assertRaisesRegex(terrain.TerrainError, r"elevation checks failed: top differs by -24\.8 m"):
            terrain.build_region(REGION, cache, self.out, log=lambda *_: None)
        self.assert_nothing_written()

    def test_endpoint_check_bites(self):
        # Mutation: a profile sampler that drifts 25 m must be caught by the endpoint check.
        real = terrain.build_profile

        def drifted(grid, lonlat, proj):
            p = real(grid, lonlat, proj)
            p["points"][-1][1] += 25
            return p

        with mock.patch.object(terrain, "build_profile", drifted):
            with self.assertRaisesRegex(terrain.TerrainError, "top differs by 24.5 m"):
                terrain.compute_region(REGION, CACHE)

    # F2: the build's fast path used to trust generated outputs whose inputs_key matched (the T8 verifier
    # changed the ledger value 330 -> 400 by hand and the build said "outputs current"). Each build below
    # starts from a fresh build of the real cache into a temp dir, then edits it the way a person would.

    def fresh_out(self):
        # The CLI builds and verifies every built-in region (Hallstatt, and since October 1 Abisko), so the
        # folder it checks holds all of them.
        for region in terrain.REGIONS.values():
            terrain.build_region(region, CACHE, self.out, log=lambda *_: None)
        return {p.name: p.read_bytes() for p in self.out.iterdir()}

    def test_hand_edited_ledger_value_fails_the_build(self):
        clean = self.fresh_out()
        p = self.out / "hallstatt.json"
        text = p.read_text(encoding="utf-8")
        self.assertEqual(text.count('"value": 330,'), 1)
        p.write_text(text.replace('"value": 330,', '"value": 400,'), encoding="utf-8")
        edited = p.read_bytes()
        r = run_terrain("build", "--out", str(self.out))
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("error: terrain: hallstatt: generated output(s) in", r.stderr)
        self.assertIn("hallstatt.json ($.ledger[0].value: 400 here, generator makes 330)", r.stderr)
        self.assertIn("never hand-edited", r.stderr)
        self.assertNotIn("outputs current", r.stdout)
        self.assertEqual(p.read_bytes(), edited, "the build neither trusts nor silently overwrites the edit")
        with mock.patch.dict(os.environ, {terrain.OUT_ENV: str(self.out)}):
            errors = terrain.enrich({}, {})
        self.assertEqual(len(errors), 1, errors)
        self.assertIn("$.ledger[0].value: 400 here, generator makes 330", errors[0])
        p.write_bytes(clean["hallstatt.json"])
        r = run_terrain("build", "--out", str(self.out))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("outputs current", r.stdout)

    def test_hand_edited_hillshade_fails_even_with_its_hash_updated(self):
        self.fresh_out()
        img = self.out / "hallstatt.hillshade-800.webp"
        with Image.open(img) as im:
            im = im.convert("RGB")
        im.paste((255, 255, 255), (100, 100, 140, 140))
        im.save(img, format="WEBP", quality=terrain.WEBP_QUALITY, method=6)
        r = run_terrain("build", "--out", str(self.out))
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("hallstatt.hillshade-800.webp (sha256", r.stderr)
        # The same edit with the JSON's recorded hash changed to match it: still caught.
        doc = json.loads((self.out / "hallstatt.json").read_text(encoding="utf-8"))
        rec = next(i for i in doc["hillshade"]["images"] if i["file"] == img.name)
        rec["sha256"] = terrain.sha256_file(img)
        (self.out / "hallstatt.json").write_bytes(terrain._json_bytes(doc))
        r = run_terrain("build", "--out", str(self.out))
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("hallstatt.hillshade-800.webp (sha256", r.stderr)
        self.assertRegex(r.stderr, r"hallstatt\.json \(\$\.hillshade\.images\[1\]\.sha256: ")

    def test_unreadable_output_fails_rather_than_being_replaced(self):
        self.fresh_out()
        p = self.out / "hallstatt.json"
        p.write_text(p.read_text(encoding="utf-8")[:-40], encoding="utf-8")
        r = run_terrain("build", "--out", str(self.out))
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("exists but cannot be read", r.stderr)

    def test_missing_output_is_written_and_changed_inputs_rewrite(self):
        clean = self.fresh_out()
        (self.out / "hallstatt.hillshade-800.webp").unlink()
        r = run_terrain("build", "--out", str(self.out))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("wrote", r.stdout)
        self.assertEqual({p.name: p.read_bytes() for p in self.out.iterdir()}, clean)
        # Different inputs (here: an older inputs_key on record) mean new outputs, rewritten from the cache.
        p = self.out / "hallstatt.json"
        p.write_text(p.read_text(encoding="utf-8").replace(json.loads(clean["hallstatt.json"])["inputs_key"], "0" * 64),
                     encoding="utf-8")
        r = run_terrain("build", "--out", str(self.out))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual({p.name: p.read_bytes() for p in self.out.iterdir()}, clean)

    # F2 attempt 2: `verify` is the step the site's `npm run build` runs before astro builds a page. It
    # recomputes like `build`, but it never writes, and missing or stale outputs fail it too.

    def snapshot(self):
        return {p.name: (p.read_bytes(), p.stat().st_mtime_ns) for p in self.out.iterdir()}

    def test_verify_passes_on_the_generator_outputs_and_writes_nothing(self):
        self.fresh_out()
        before = self.snapshot()
        r = run_terrain("verify", "--out", str(self.out))
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("terrain: hallstatt: outputs verified (inputs ", r.stdout)
        self.assertIn("3 files); nothing written", r.stdout)
        self.assertEqual(self.snapshot(), before)

    def test_verify_fails_on_every_kind_of_hand_edit_and_writes_nothing(self):
        clean = self.fresh_out()
        p = self.out / "hallstatt.json"
        text = clean["hallstatt.json"].decode("utf-8")
        self.assertEqual(text.count('"value": 330,'), 1)
        img = self.out / "hallstatt.hillshade-1600.webp"
        cases = (
            (p, text.replace('"value": 330,', '"value": 400,').encode(),
             r"hallstatt\.json \(\$\.ledger\[0\]\.value: 400 here, generator makes 330\)"),
            (p, text.replace("\n", "\n ", 1).encode(),  # whitespace only: parses equal, bytes differ
             r"hallstatt\.json \(sha256 [0-9a-f]{12}, generator makes [0-9a-f]{12}\)"),
            (img, clean[img.name] + b"\0", r"hallstatt\.hillshade-1600\.webp \(sha256 "),
        )
        for path, edited, pattern in cases:
            with self.subTest(file=path.name, pattern=pattern):
                path.write_bytes(edited)
                before = self.snapshot()
                r = run_terrain("verify", "--out", str(self.out))
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                self.assertRegex(r.stderr, pattern)
                self.assertIn("never hand-edited", r.stderr)
                self.assertNotIn("outputs verified", r.stdout)
                self.assertEqual(self.snapshot(), before, "verify writes nothing")
                path.write_bytes(clean[path.name])

    def test_verify_fails_on_missing_or_stale_outputs_and_writes_nothing(self):
        clean = self.fresh_out()
        (self.out / "hallstatt.hillshade-800.webp").unlink()
        r = run_terrain("verify", "--out", str(self.out))
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("missing from", r.stderr)
        self.assertFalse((self.out / "hallstatt.hillshade-800.webp").exists(), "verify never writes a missing file")
        (self.out / "hallstatt.hillshade-800.webp").write_bytes(clean["hallstatt.hillshade-800.webp"])
        # Outputs made from other inputs: the build would rewrite them, verify refuses them.
        p = self.out / "hallstatt.json"
        stale = clean["hallstatt.json"].replace(json.loads(clean["hallstatt.json"])["inputs_key"].encode(), b"0" * 64)
        p.write_bytes(stale)
        r = run_terrain("verify", "--out", str(self.out))
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("were made from other inputs (recorded 000000000000", r.stderr)
        self.assertEqual(p.read_bytes(), stale)
        p.unlink()
        r = run_terrain("verify", "--out", str(self.out))
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("no generated hallstatt.json in", r.stderr)
        self.assertFalse(p.exists())

    def test_committed_outputs_verify(self):
        r = run_terrain("verify", "--out", str(COMMITTED_OUT))
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("outputs verified", r.stdout)

    @unittest.skipUnless(HAVE_ARCHIVE, "private archive or exiftool not available: pipeline run skipped")
    def test_pipeline_run_fails_on_an_uncached_region_and_passes_on_the_real_one(self):
        def pipeline(regions=None):
            extra = {terrain.OUT_ENV: str(self.out)}
            if regions:
                extra[terrain.REGIONS_ENV] = str(regions)
            return subprocess.run(
                [sys.executable, "-m", "pipeline",
                 "--content-out", str(self.tmp / "content.json"), "--review-out", str(self.tmp / "review.csv"),
                 "--renditions-dir", str(self.tmp / "photos"), "--cache-dir", str(self.tmp / "cache"),
                 "--widths", "480"],
                cwd=paths.REPO_ROOT, capture_output=True, text=True, env=env_with(**extra))

        # The committed content.json is the id registry, as in every real run: without it a run over today's
        # selection numbers the photos afresh, and the stories' conditions then name other photos.
        registry = self.tmp / "content.json"
        shutil.copy2(paths.DEFAULT_CONTENT_OUT, registry)
        before = registry.read_bytes()
        bad = pipeline(self.regions_file(UNCACHED))
        self.assertEqual(bad.returncode, 1, bad.stdout[-2000:] + bad.stderr[-2000:])
        self.assertIn("terrain: tetons: no cached DEM tiles", bad.stderr)
        self.assertEqual(registry.read_bytes(), before, "a failed run writes no content.json")
        self.assert_nothing_written()

        good = pipeline()
        self.assertEqual(good.returncode, 0, good.stdout[-2000:] + good.stderr[-2000:])
        self.assertIn("enrich stages:", good.stdout)
        self.assertIn("terrain: hallstatt: hillshade 1600x1055", good.stdout)
        for n in ("hallstatt.json", "hallstatt.hillshade-1600.webp", "hallstatt.hillshade-800.webp"):
            self.assertEqual((self.out / n).read_bytes(), (COMMITTED_OUT / n).read_bytes(), n)


if __name__ == "__main__":
    unittest.main()
