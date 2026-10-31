"""Checks for the T7 sky stage (pipeline/sky.py).

Independent references, not this code's own output:
- Meeus, Astronomical Algorithms (2nd ed.), worked examples 12.a, 12.b (sidereal
  time), 13.b (altitude and azimuth) and 21.b (rigorous precession);
- the Hipparcos catalogue's galactic frame (vol. 1 section 1.5.3);
- astrometry.net's own wcs-xy2rd and wcs-rd2xy (C) on the committed solve, run
  once on September 30, 2026, values copied below;
- the committed solve's matched stars (measured centroids in the photograph).

Real-data tests read the committed cache (pipeline/sky_cache) and build into
temporary folders. The frame check needs the private archive and image2xy; it
skips visibly without them. The clock tests use a synthetic ridge and a planted
time: they test the fitting machinery, not the Hallstatt clock.
"""

import gzip
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from array import array
from datetime import datetime, timedelta, timezone
from pathlib import Path

from PIL import Image

from pipeline import paths, sky, terrain

CACHE = sky.DEFAULT_CACHE
COMMITTED_OUT = sky.DEFAULT_OUT
PHOTO = "hallstatt-apr-20250427-001"
ARCHIVE = paths.DEFAULT_ARCHIVE
HAVE_FRAME = ARCHIVE.is_dir() and bool(shutil.which("image2xy"))


def env_with(**extra):
    e = dict(os.environ)
    e["PYTHONPATH"] = str(paths.REPO_ROOT)
    for k in (sky.CACHE_ENV, sky.OUT_ENV, sky.INDEX_ENV):
        e.pop(k, None)
    e.update(extra)
    return e


def run_sky(*args, env=None):
    return subprocess.run([sys.executable, "-m", "pipeline.sky", *args], cwd=paths.REPO_ROOT,
                          capture_output=True, text=True, env=env or env_with())


def content():
    return json.loads(paths.DEFAULT_CONTENT_OUT.read_text(encoding="utf-8"))


def photo(pid=PHOTO):
    return next(p for p in content()["photos"] if p["id"] == pid)


def hms(h, m, s):
    return 15.0 * (h + m / 60 + s / 3600)


def dms(d, m, s, sign=1):
    return sign * (d + m / 60 + s / 3600)


class Astronomy(unittest.TestCase):
    def test_gmst_meeus_12a_12b(self):
        jd = sky.julian_date(datetime(1987, 4, 10, tzinfo=timezone.utc))
        self.assertAlmostEqual(jd, 2446895.5, places=6)
        self.assertAlmostEqual(sky.gmst_deg(jd), hms(13, 10, 46.3668), delta=2e-6)
        jd = sky.julian_date(datetime(1987, 4, 10, 19, 21, 0, tzinfo=timezone.utc))
        self.assertAlmostEqual(sky.gmst_deg(jd), hms(8, 34, 57.0896), delta=2e-6)

    def test_precession_meeus_21b(self):
        # theta Persei, J2000 with its proper motion carried to the target epoch, then precessed.
        jd = 2462088.69
        years = (jd - sky.J2000_JD) / 365.25
        ra0 = hms(2, 44, 11.986) + 0.03425 * years * 15 / 3600
        dec0 = dms(49, 13, 42.48) - 0.0895 * years / 3600
        ra, dec = sky.vec_to_radec(sky.mat_vec(sky.precession_matrix(jd), sky.radec_to_vec(ra0, dec0)))
        self.assertAlmostEqual(ra, hms(2, 46, 11.331), delta=2e-5)
        self.assertAlmostEqual(dec, dms(49, 20, 54.54), delta=2e-5)

    def test_altaz_meeus_13b(self):
        # Venus from the US Naval Observatory, 1987 April 10, 19:21 UT; apparent sidereal time given.
        lat = dms(38, 55, 17)
        lst = hms(8, 34, 56.853) - dms(77, 3, 56)
        alt, az = sky.altaz_from_lst(hms(23, 9, 16.641), dms(6, 43, 11.61, -1), lat, lst)
        # Published to four decimals from inputs printed to 0.001 s and 1"; allow one arcsecond.
        self.assertAlmostEqual(alt, 15.1249, delta=3e-4)
        self.assertAlmostEqual(az, 68.0337 + 180.0, delta=3e-4)  # Meeus counts azimuth from the south

    def test_horizon_matrix_agrees_with_the_spherical_formulae(self):
        jd = sky.julian_date(datetime(2025, 4, 27, 22, 42, 48, tzinfo=timezone.utc))
        lat, lon = 47.5603, 13.6430
        M = sky.horizon_matrix(jd, lat, lon)
        P = sky.precession_matrix(jd)
        for ra, dec in [(310.36, 45.28), (0.0, 0.0), (120.0, -30.0), (266.4, -28.9), (37.95, 89.26)]:
            a1, z1 = sky.enu_to_altaz(sky.mat_vec(M, sky.radec_to_vec(ra, dec)))
            rd, dd = sky.vec_to_radec(sky.mat_vec(P, sky.radec_to_vec(ra, dec)))
            a2, z2 = sky.altaz_from_lst(rd, dd, lat, sky.gmst_deg(jd) + lon)
            self.assertAlmostEqual(a1, a2, delta=1e-9)
            self.assertAlmostEqual(((z1 - z2 + 180) % 360) - 180, 0.0, delta=1e-7)

    def test_galactic_frame(self):
        l, b = sky.icrs_to_galactic(192.85948, 27.12825)  # north galactic pole
        self.assertAlmostEqual(b, 90.0, delta=1e-4)
        l, b = sky.icrs_to_galactic(266.40499, -28.93617)  # galactic centre
        self.assertLess(abs(((l + 180) % 360) - 180), 1e-4)
        self.assertLess(abs(b), 1e-4)
        v = sky.galactic_to_icrs_vec(123.0, -21.0)
        l, b = sky.icrs_to_galactic(*sky.vec_to_radec(v))
        self.assertAlmostEqual(l, 123.0, delta=1e-9)
        self.assertAlmostEqual(b, -21.0, delta=1e-9)

    def test_refraction_at_ten_degrees(self):
        r = sky.refraction_deg(10.0, 101.0, 10.0) * 60
        self.assertTrue(5.2 < r < 5.5, r)
        self.assertLess(sky.refraction_deg(10.0, 91.7, 5.0), sky.refraction_deg(10.0, 101.0, 5.0))


class Solve(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.manifest, cls.solves = sky.load_cache(CACHE)
        cls.rec = cls.solves[PHOTO]
        cls.wcs = sky.Wcs.from_dict(cls.rec["wcs"])

    def test_wcs_matches_astrometry_nets_own_tools(self):
        # wcs-rd2xy / wcs-xy2rd (astrometry.net 0.97) on the solve's .wcs file.
        for (ra, dec), (x, y) in [
            ((310.357979, 45.280339), (2395.7963610525, 990.1229402045)),
            ((305.557091, 40.256679), (3178.1845041647, 1072.3671056649)),
            ((292.680351, 27.959681), (5315.9768157218, 882.6445828029)),
            ((340.0, 44.0), (315.1363027007, 2782.8096091289)),
            ((320.0, 20.0), (3913.6531225811, 4051.3668121117)),
            ((330.0, 55.0), (324.3596947639, 1091.0888128374)),
        ]:
            px, py = self.wcs.sky2pix(ra, dec)
            self.assertAlmostEqual(px, x, delta=1e-3)
            self.assertAlmostEqual(py, y, delta=1e-3)
        for (x, y), (ra, dec) in [
            ((1, 1), (324.9800986831, 62.9464247599)),
            ((5568, 3712), (309.0212094423, 13.2550533365)),
            ((100, 3600), (345.3230805381, 39.2497799914)),
            ((5000, 200), (289.1056633011, 32.6479959499)),
            ((2784.5, 3500), (324.3583710896, 28.8592490208)),
        ]:
            r, d = self.wcs.pix2sky(x, y)
            self.assertLess(sky.separation_deg((r, d), (ra, dec)) * 3600, 0.01)

    def test_record_is_for_the_file_in_content_json(self):
        p = photo()
        self.assertTrue(self.rec["solved"])
        self.assertEqual(self.rec["image_sha256"], p["sha256"])
        self.assertEqual((self.rec["width"], self.rec["height"]), (p["width"], p["height"]))
        self.assertIn("does not date the frame", self.rec["claim"])
        solver = self.rec["solver"]
        self.assertEqual(solver["position_hint"], "none (blind)")
        self.assertEqual(solver["index_files"], sky.INDEX_SERIES["files"])
        self.assertIn("GPL-2.0", solver["index_licence"])
        self.assertNotIn(str(Path.home()), json.dumps(self.rec), "no private paths in the record")

    def test_matched_stars_lie_on_the_wcs(self):
        rows = self.rec["matched_stars"]["rows"]
        self.assertGreaterEqual(len(rows), 20)
        offs = sorted(math.hypot(self.wcs.sky2pix(ra, dec)[0] - x, self.wcs.sky2pix(ra, dec)[1] - y) for x, y, ra, dec in rows)
        self.assertLess(offs[len(offs) // 2], 2.0)
        self.assertLess(offs[-1], 4.0)

    def test_summary_is_the_wcs(self):
        s = self.rec["summary"]
        self.assertAlmostEqual(s["orientation_deg"], self.wcs.orientation_deg(), places=3)
        self.assertEqual(s["parity"], self.wcs.parity())
        cra, cdec = self.wcs.pix2sky(2784.5, 1856.5)
        self.assertLess(sky.separation_deg((cra, cdec), (s["ra_deg"], s["dec_deg"])), 1e-5)
        self.assertGreater(s["log_odds"], math.log(1e9))


class CatalogueAndMilkyWay(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.manifest, _ = sky.load_cache(CACHE)
        cls.stars = sky.read_stars(CACHE / cls.manifest["derived"]["stars"]["file"])
        with Image.open(CACHE / cls.manifest["derived"]["milkyway"]["file"]) as im:
            cls.grid = im.convert("L")
            cls.grid.load()
        cls.sample = staticmethod(sky.mw_sampler(cls.grid))

    def test_provenance(self):
        src = self.manifest["sources"]
        self.assertEqual(src["hyg"]["licence"], "CC BY-SA 4.0")
        self.assertIn("CC BY-SA 3.0 IGO", src["gaia"]["licence"])
        self.assertEqual(src["hyg"]["sha256"], sky.HYG["sha256"])
        self.assertEqual(src["gaia"]["sha256"], sky.GAIA["sha256"])

    def test_star_subset(self):
        mags = [m for _r, _d, m, _b, _h in self.stars]
        self.assertEqual(len(self.stars), self.manifest["derived"]["stars"]["count"])
        self.assertTrue(10000 < len(self.stars) < 20000)
        self.assertEqual(mags, sorted(mags))
        self.assertLessEqual(max(mags), 7.0)
        by_pos = {(round(r, 2), round(d, 2)): m for r, d, m, _b, _h in self.stars}
        self.assertAlmostEqual(by_pos[(101.29, -16.72)], -1.44, delta=0.02)  # Sirius
        self.assertAlmostEqual(by_pos[(279.23, 38.78)], 0.03, delta=0.02)  # Vega
        self.assertAlmostEqual(by_pos[(310.36, 45.28)], 1.25, delta=0.02)  # Deneb

    def test_milkyway_is_bright_where_the_galaxy_is(self):
        def at(l, b):
            return self.sample(*sky.vec_to_radec(sky.galactic_to_icrs_vec(l, b)))
        bulge = [at(l, b) for l in range(-10, 11, 2) for b in range(-10, 11, 2)]
        high = [at(l, b) for l in range(0, 360, 20) for b in (-75, -65, 65, 75)]
        self.assertGreater(sum(bulge) / len(bulge), 150, "the bulge around the galactic centre")
        self.assertLess(sum(high) / len(high), 10, "high galactic latitudes")
        self.assertLess(at(0, 0), at(0, -4) - 50, "the dust lane on the plane is darker than Baade's window below it")
        for ra, dec, what in [(192.859, 27.128, "north galactic pole"), (12.86, -27.13, "south galactic pole")]:
            self.assertLess(self.sample(ra, dec), 40, what)
        lmc = self.sample(80.894, -69.756)
        ring = [self.sample(80.894 + 12 * math.cos(t) / math.cos(math.radians(69.756)), -69.756 + 6 * math.sin(t))
                for t in [k * math.pi / 4 for k in range(8)]]
        self.assertGreater(lmc, max(ring) + 30, "Large Magellanic Cloud stands out")

    @unittest.skipUnless((CACHE / "source" / sky.GAIA["file"]).is_file(),
                         "Gaia source map not cached (python -m pipeline.sky fetch): projection check skipped")
    def test_hammer_aitoff_places_the_magellanic_clouds(self):
        with Image.open(CACHE / "source" / sky.GAIA["file"]) as im:
            lum = im.convert("L")
        ell = sky.gaia_ellipse(lum)
        self.assertAlmostEqual(ell[2] / ell[3], 2.0, delta=0.02)
        px = lum.resize((lum.size[0] // 4, lum.size[1] // 4), Image.BOX).load()
        for l, b in [(280.47, -32.89), (302.80, -44.30)]:  # LMC, SMC
            x, y = sky.gaia_pixel(l, b, ell)
            x, y = int(x / 4), int(y / 4)
            here = max(px[x + i, y + j] for i in (-1, 0, 1) for j in (-1, 0, 1))
            around = [px[x + int(12 * math.cos(t)), y + int(12 * math.sin(t))] for t in [k * math.pi / 6 for k in range(12)]]
            self.assertGreater(here, max(around) + 15, (l, b))


class Build(unittest.TestCase):
    def test_build_is_idempotent_and_committed_outputs_are_current(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "gen"
            sky.build(CACHE, out, log=lambda *_: None)
            first = {p.relative_to(out): p.read_bytes() for p in out.rglob("*") if p.is_file()}
            lines = []
            sky.build(CACHE, out, log=lines.append)
            self.assertIn("nothing written", lines[-1])
            for rel, data in first.items():
                self.assertEqual((COMMITTED_OUT / rel).read_bytes(), data, f"committed {rel} is stale: run python -m pipeline.sky build")
            committed = {p.relative_to(COMMITTED_OUT) for p in COMMITTED_OUT.rglob("*") if p.is_file()}
            self.assertEqual(committed, set(first))

    def enrich_output(self, doc):
        before = json.dumps(doc, sort_keys=True)
        with tempfile.TemporaryDirectory() as tmp:
            os.environ[sky.OUT_ENV] = tmp
            try:
                from io import StringIO
                from contextlib import redirect_stdout
                buf = StringIO()
                with redirect_stdout(buf):
                    errors = sky.enrich(doc, {})
            finally:
                os.environ.pop(sky.OUT_ENV)
        self.assertEqual(errors, [])
        self.assertEqual(json.dumps(doc, sort_keys=True), before)
        return buf.getvalue()

    def test_enrich_adds_nothing_and_says_whether_the_site_renders_the_sky(self):
        # Jack confirmed the night frame's clock on September 30 (clock-offsets.json, 0f19eb31), so the real
        # frame is `manual` and its sky is rendered.
        out = self.enrich_output(content())
        self.assertIn(f"sky: {PHOTO}: solved", out)
        self.assertIn("(manual): the site renders its sky", out)
        # Planted: the same frame with its clock uncorrected says why there is no sky.
        doc = content()
        p = next(q for q in doc["photos"] if q["id"] == PHOTO)
        p["time"]["correction_source"] = "none"
        out = self.enrich_output(doc)
        self.assertIn(f"sky: {PHOTO}: solved", out)
        self.assertIn("correction_source none: the site renders no sky", out)


class PlantedNegatives(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.cache = Path(self.tmp.name) / "cache"
        shutil.copytree(CACHE, self.cache, ignore=shutil.ignore_patterns("source", "index"))
        self.out = Path(self.tmp.name) / "out"

    def tearDown(self):
        self.tmp.cleanup()

    def test_tampered_star_file_is_refused_by_the_cli_and_the_stage(self):
        p = self.cache / "stars-v7.csv.gz"
        raw = bytearray(p.read_bytes())
        raw[len(raw) // 2] ^= 0xFF
        p.write_bytes(bytes(raw))
        r = run_sky("build", "--cache-dir", str(self.cache), "--out", str(self.out))
        self.assertEqual(r.returncode, 1)
        self.assertIn("does not match its manifest hash", r.stderr)
        self.assertFalse(self.out.exists())
        os.environ[sky.CACHE_ENV] = str(self.cache)
        os.environ[sky.OUT_ENV] = str(self.out)
        try:
            errors = sky.enrich({"photos": []}, {})
        finally:
            os.environ.pop(sky.CACHE_ENV)
            os.environ.pop(sky.OUT_ENV)
        self.assertEqual(len(errors), 1)
        self.assertIn("stars-v7.csv.gz", errors[0])

    def test_missing_cache_fails_loudly(self):
        r = run_sky("build", "--cache-dir", str(Path(self.tmp.name) / "nothing"), "--out", str(self.out))
        self.assertEqual(r.returncode, 1)
        self.assertIn("no sky cache", r.stderr)

    def test_solve_record_not_in_the_manifest_is_refused(self):
        shutil.copy(self.cache / "solves" / f"{PHOTO}.json", self.cache / "solves" / "someone-else.json")
        with self.assertRaisesRegex(sky.SkyError, "not in the manifest"):
            sky.load_cache(self.cache)

    def test_edited_solve_record_is_refused(self):
        p = self.cache / "solves" / f"{PHOTO}.json"
        rec = json.loads(p.read_text())
        rec["wcs"]["crval"][0] += 1.0
        p.write_text(json.dumps(rec, indent=2) + "\n")
        with self.assertRaisesRegex(sky.SkyError, "does not match its manifest hash"):
            sky.load_cache(self.cache)

    def test_status_withholds_the_sky_for_an_uncorrected_clock(self):
        _, solves = sky.load_cache(CACHE)
        real = photo()
        self.assertEqual(real["time"]["correction_source"], "manual")  # Jack's confirmation (0f19eb31)
        self.assertIn("the site renders its sky", sky.sky_status(real, solves[PHOTO]))
        p = dict(real, time=dict(real["time"], correction_source="none"))  # planted: clock not corrected
        self.assertIn("the site renders no sky until the clock is corrected", sky.sky_status(p, solves[PHOTO]))
        other = dict(real, sha256="0" * 64)
        self.assertIn("the site will not use it", sky.sky_status(other, solves[PHOTO]))

    def test_source_file_with_other_bytes_is_refused(self):
        arch = Path(self.tmp.name) / "archive"
        p = photo()
        f = arch / p["file"]
        f.parent.mkdir(parents=True)
        f.write_bytes(b"not the photograph")
        with self.assertRaisesRegex(sky.SkyError, "content.json says"):
            sky.source_file(p, arch)
        with self.assertRaisesRegex(sky.SkyError, "research/"):
            sky.source_file(dict(p, file="research/x.jpg"), arch)

    def test_clock_estimate_is_never_written_to_config(self):
        r = run_sky("clock", PHOTO, "--viewpoint", "47.56,13.64", "--out", str(paths.PIPELINE_DIR / "config" / "clock.json"))
        self.assertEqual(r.returncode, 1)
        self.assertIn("never written to pipeline/config/", r.stderr)
        self.assertFalse((paths.PIPELINE_DIR / "config" / "clock.json").exists())


def synthetic_ridge(lat0, lon0):
    """A constructed 1 arcsec grid: flat at 500 m with a ridge 4 to 7 km north-east whose crest height
    varies with azimuth. Labelled synthetic; it stands for no real place."""
    dlon = dlat = 1 / 3600
    w, h = 540, 360
    lonw, latn = lon0 - 0.02, lat0 + 0.08
    mx, my = terrain.metres_per_degree(lat0)
    vals = array("f")
    for r in range(h):
        lat = latn - r * dlat
        for c in range(w):
            lon = lonw + c * dlon
            e, n = (lon - lon0) * mx, (lat - lat0) * my
            d = math.hypot(e, n)
            az = math.degrees(math.atan2(e, n))
            crest = 1400 + 250 * math.sin(math.radians(3 * az)) + 120 * math.cos(math.radians(11 * az))
            vals.append(500 + crest * math.exp(-((d - 5500) / 900) ** 2))
    return terrain.Grid(values=vals, width=w, height=h, lon0=lonw, lat0=latn, dlon=dlon, dlat=dlat)


class ClockMachinery(unittest.TestCase):
    """Synthetic terrain, planted instant: does the fit find the instant it was given?"""

    @classmethod
    def setUpClass(cls):
        cls.lat, cls.lon = 47.56, 13.64
        cls.grid = synthetic_ridge(cls.lat, cls.lon)
        cls.eye = 500 + 1.5
        cls.truth = sky.julian_date(datetime(2025, 4, 27, 22, 57, 13, tzinfo=timezone.utc))
        azs = [30 + 0.1 * i for i in range(301)]
        hz = sky.terrain_horizon(cls.grid, cls.lat, cls.lon, cls.eye, azs)
        Mt = sky.mat_t(sky.horizon_matrix(cls.truth, cls.lat, cls.lon))
        radec = []
        for az, (app, _d) in zip(azs, hz):
            true = app
            for _ in range(6):
                true = app - sky.refraction_deg(true, 91.7, 5.0)
            a, z = math.radians(true), math.radians(az)
            enu = (math.cos(a) * math.sin(z), math.cos(a) * math.cos(z), math.sin(a))
            radec.append(sky.vec_to_radec(sky.mat_vec(Mt, enu)))
        cls.radec = radec
        cls.table = sky.HorizonTable(0.0, 0.25, sky.terrain_horizon(cls.grid, cls.lat, cls.lon, cls.eye,
                                                                    [0.25 * i for i in range(1440)]))

    def test_fit_recovers_the_planted_instant(self):
        start = self.truth - 37.3 / 1440  # search centred 37.3 minutes away from the truth
        (s, jd, c), _ = sky.search_time(self.radec[::3], self.table, start - 0.25, start + 0.25, 60.0,
                                        self.lat, self.lon, 91.7, 5.0, free_bias=False)
        self.assertLess(abs(jd - self.truth) * 86400, 60.0)
        fine = sky.HorizonTable(20.0, 0.02, sky.terrain_horizon(self.grid, self.lat, self.lon, self.eye,
                                                                 [20 + 0.02 * i for i in range(3001)]))
        for free in (True, False):
            (s, jd2, c), _ = sky.search_time(self.radec, fine, jd - 1 / 48, jd + 1 / 48, 5.0,
                                             self.lat, self.lon, 91.7, 5.0, free_bias=free)
            self.assertLess(abs(jd2 - self.truth) * 86400, 10.0, f"free_bias={free}")
            self.assertLess(c["rms"], 0.02)

    def test_the_wrong_place_does_not_fit(self):
        lat, lon = self.lat - 0.01, self.lon + 0.03  # about 2.5 km east-south-east, inside the grid
        self.assertGreater(self.grid.sample_bilinear(lon, lat), 0)
        table = sky.HorizonTable(0.0, 0.25, sky.terrain_horizon(self.grid, lat, lon, self.eye, [0.25 * i for i in range(1440)]))
        (s, jd, c), _ = sky.search_time(self.radec[::3], table, self.truth - 0.25, self.truth + 0.25, 60.0,
                                        lat, lon, 91.7, 5.0, free_bias=False)
        self.assertTrue(jd is None or abs(jd - self.truth) * 86400 > 120 or s > 0.2, (jd, s))


@unittest.skipUnless(HAVE_FRAME, "private archive or image2xy not available: frame check skipped")
class RealFrame(unittest.TestCase):
    """The catalogue drawn through the solve's own WCS, against the photograph itself."""

    @classmethod
    def setUpClass(cls):
        cls.res = sky.run_check(PHOTO, ARCHIVE, CACHE, log=lambda *_: None)

    def test_catalogue_lands_on_the_photographed_stars(self):
        cat = self.res["catalogue"]
        solve = cat["solve"]
        self.assertGreater(solve["stars"], 150)
        self.assertGreater(solve["share"], 0.5)
        self.assertLess(solve["median_px"], 2.5)
        self.assertLess(self.res["chance_share"], 0.05)
        for bad in ("rotated +2 deg", "rotated -2 deg", "shifted +0.5 deg RA", "mirrored (parity flipped)"):
            self.assertLess(cat[bad]["share"], 0.05, bad)

    def test_milky_way_grid_follows_the_photographed_band(self):
        mw = self.res["milkyway"]
        self.assertGreater(mw["solve"]["r"], 0.3)
        for bad in ("grid turned 180 deg in RA", "grid mirrored in galactic l", "WCS rotated 90 deg"):
            self.assertLess(mw[bad]["r"], mw["solve"]["r"] - 0.2, bad)


if __name__ == "__main__":
    unittest.main()
