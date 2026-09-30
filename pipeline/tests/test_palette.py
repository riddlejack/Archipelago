"""Checks for pipeline/palette.py (T2): k-means in OKLab.

Synthetic images are built in memory where the right answer is known exactly
(solid blocks of given colours and areas). Real photographs are read from the
private archive, never modified, and the tests that need them skip visibly when
the archive is not on this machine. The last class runs the real site module
site/src/lib/ambient.ts under Node on palettes this module produced; it skips
visibly when node is not on PATH.
"""

import json
import random
import shutil
import subprocess
import unittest

from PIL import Image

from pipeline import palette, paths, renditions

ARCHIVE = paths.DEFAULT_ARCHIVE
REAL = [
    # Hallstatt lakefront (Nikon JPEG), Abisko aurora (night, saturated green),
    # Moosehead flowers (Adobe RGB 16-bit TIFF, converted to sRGB by load_srgb).
    "By Location/2025 Abroad/Austria - Hallstatt - February/2025-02-24/DSC_8920-Enhanced-NR__87CB7253-E415-4519-A54E-333CCE471CFB.jpg",
    "By Location/2025 Abroad/Sweden - Abisko and Kiruna/2025-03-22/DSC_2817__94C01637-7E51-4F1B-AF61-821C4B75CFC3.jpg",
    "By Location/2025 Wyoming/Wyoming - Moosehead Ranch - August 2025/2025-08-09/DSC_8397__474CF4F3-BD3C-4938-987E-64AD4B1938AC.tif",
]
HAVE_REAL = ARCHIVE.is_dir() and all((ARCHIVE / p).is_file() for p in REAL)
AMBIENT_TS = paths.REPO_ROOT / "site" / "src" / "lib" / "ambient.ts"
NODE = shutil.which("node")


def blocks(spec, size=(200, 100)):
    """Image of vertical colour bands. spec: [(rgb, columns)], columns summing to size[0]."""
    w, h = size
    assert sum(c for _, c in spec) == w
    im = Image.new("RGB", size)
    x = 0
    for rgb, cols in spec:
        im.paste(rgb, (x, 0, x + cols, h))
        x += cols
    return im


def check_shape(tc, pal):
    tc.assertGreaterEqual(len(pal), 3)
    tc.assertLessEqual(len(pal), 6)
    tc.assertAlmostEqual(sum(s["weight"] for s in pal), 1.0, places=9)
    weights = [s["weight"] for s in pal]
    tc.assertEqual(weights, sorted(weights, reverse=True), "heaviest first")
    for s in pal:
        tc.assertRegex(s["hex"], r"^#[0-9a-f]{6}$")
        tc.assertGreater(s["weight"], 0)
        rgb = tuple(int(s["hex"][i : i + 2], 16) for i in (1, 3, 5))
        tc.assertEqual(s["oklch"], palette.srgb_to_oklch(*rgb), "oklch names the same colour as hex")
        L, C, h = s["oklch"]
        tc.assertTrue(0 <= L <= 1 and 0 <= C < 0.5 and 0 <= h < 360, s)


class Conversion(unittest.TestCase):
    def test_reference_values(self):
        # Reference values from Bjorn Ottosson's OKLab definition.
        for rgb, want in (((255, 255, 255), (1.0, 0.0, 0.0)), ((255, 0, 0), (0.62796, 0.22486, 0.12585)),
                          ((0, 0, 255), (0.45201, -0.03246, -0.31153))):
            got = palette.srgb8_to_oklab(*rgb)
            for g, w in zip(got, want):
                self.assertAlmostEqual(g, w, places=4, msg=f"{rgb}: {got}")

    def test_round_trip_8bit(self):
        rng = random.Random(7)
        for _ in range(2000):
            rgb = tuple(rng.randrange(256) for _ in range(3))
            self.assertEqual(palette.oklab_to_srgb8(*palette.srgb8_to_oklab(*rgb)), rgb)

    def test_grey_has_no_hue(self):
        self.assertEqual(palette.srgb_to_oklch(128, 128, 128)[1:], [0.0, 0.0])


class KnownImages(unittest.TestCase):
    def test_three_blocks_are_recovered_exactly(self):
        spec = [((200, 30, 40), 100), ((20, 60, 180), 60), ((240, 230, 200), 40)]
        pal = palette.extract_palette(blocks(spec))
        check_shape(self, pal)
        got = {s["hex"]: s["weight"] for s in pal}
        self.assertEqual(got, {"#c81e28": 0.5, "#143cb4": 0.3, "#f0e6c8": 0.2})

    def test_six_colours_give_five_swatches(self):
        spec = [((255, 0, 0), 60), ((0, 255, 0), 50), ((0, 0, 255), 40), ((255, 255, 0), 25),
                ((0, 0, 0), 15), ((255, 255, 255), 10)]
        pal = palette.extract_palette(blocks(spec))
        check_shape(self, pal)
        self.assertEqual(len(pal), palette.K)

    def test_all_white_image_is_refused_not_padded(self):
        # Planted negative, pipeline side: one colour cannot make the three
        # swatches the schema requires, and the palette is never padded.
        with self.assertRaises(palette.PaletteError) as cm:
            palette.extract_palette(Image.new("RGB", (640, 480), (255, 255, 255)))
        self.assertIn("1 distinct colour", str(cm.exception))
        with self.assertRaises(palette.PaletteError):
            palette.extract_palette(blocks([((255, 255, 255), 150), ((0, 0, 0), 50)]))

    def test_large_image_is_box_sampled_to_200px(self):
        im = blocks([((10, 120, 40), 2000), ((230, 200, 40), 1200), ((40, 40, 60), 800)], size=(4000, 3000))
        small = palette._sample(im)
        self.assertEqual(max(small.size), palette.SAMPLE_LONG_SIDE)
        pal = palette.extract_palette(im)
        check_shape(self, pal)
        by_hex = {s["hex"]: s["weight"] for s in pal}
        # Band edges fall on whole sample pixels (4000 -> 200 is exactly 20:1), so nothing is invented.
        self.assertEqual(by_hex, {"#0a7828": 0.5, "#e6c828": 0.3, "#28283c": 0.2})

    def test_other_modes(self):
        rgb = blocks([((200, 30, 40), 100), ((20, 60, 180), 60), ((240, 230, 200), 40)])
        base = palette.extract_palette(rgb)
        self.assertEqual(palette.extract_palette(rgb.convert("RGBA")), base)
        grey = palette.extract_palette(rgb.convert("L"))
        check_shape(self, grey)
        self.assertTrue(all(s["oklch"][1] == 0 for s in grey))

    def test_deterministic(self):
        rng = random.Random(11)
        im = Image.new("RGB", (300, 200))
        im.putdata([tuple(rng.randrange(256) for _ in range(3)) for _ in range(300 * 200)])
        a = palette.extract_palette(im)
        b = palette.extract_palette(im.copy())
        self.assertEqual(json.dumps(a), json.dumps(b))
        check_shape(self, a)


@unittest.skipUnless(HAVE_REAL, "private archive not available on this machine")
class RealPhotographs(unittest.TestCase):
    def test_real_files(self):
        for rel in REAL:
            with self.subTest(rel=rel.rsplit("/", 1)[-1]):
                img = renditions.load_srgb(ARCHIVE / rel)
                pal = palette.extract_palette(img)
                check_shape(self, pal)
                self.assertEqual(len(pal), palette.K)
                self.assertEqual(palette.extract_palette(img), pal, "same pixels, same palette")

    def test_aurora_has_a_green_swatch(self):
        # The aurora frame is mostly black sky with a bright green band; k-means in
        # OKLab should give the band its own swatch rather than averaging it away.
        pal = palette.extract_palette(renditions.load_srgb(ARCHIVE / REAL[1]))
        greens = [s for s in pal if s["oklch"][1] > 0.1 and 120 <= s["oklch"][2] <= 160]
        self.assertTrue(greens, pal)


def run_ambient(palettes):
    """Run the real ambient() from site/src/lib/ambient.ts on [palette, ...], area 1 each."""
    script = (
        "const m = await import(process.argv[1]);"
        "const pals = JSON.parse(process.argv[2]);"
        "const o = m.ambient(pals.map((p) => ({ palette: p, area: 1 })));"
        "console.log(JSON.stringify({ o, hex: m.oklchToHex(o), css: m.ambientCss(o) }));"
    )
    out = subprocess.run(
        [NODE, "--input-type=module", "-e", script, AMBIENT_TS.as_uri(), json.dumps(palettes)],
        capture_output=True, text=True, check=True,
    )
    return json.loads(out.stdout)


@unittest.skipUnless(NODE and AMBIENT_TS.is_file(), "node or site/src/lib/ambient.ts not available")
class AmbientEndToEnd(unittest.TestCase):
    def test_all_white_image_gives_ambient_at_clamp(self):
        # Planted negative, end to end. An 800x600 image whose pixels are all
        # 250..255 on every channel (white to the eye) gets a real palette here;
        # ambient() must return the lightness ceiling, not white.
        rng = random.Random(3)
        im = Image.new("RGB", (800, 600))
        im.putdata([tuple(250 + rng.randrange(6) for _ in range(3)) for _ in range(800 * 600)])
        pal = palette.extract_palette(im)
        check_shape(self, pal)
        self.assertTrue(all(s["oklch"][0] > 0.97 for s in pal), pal)
        r = run_ambient([pal])
        self.assertEqual(r["o"]["l"], 0.14)
        self.assertLessEqual(r["o"]["c"], 0.05)
        self.assertNotEqual(r["hex"], "#ffffff")
        # And the palette a pure-white file would have if one swatch were allowed.
        r = run_ambient([[{"hex": "#ffffff", "oklch": palette.srgb_to_oklch(255, 255, 255), "weight": 1}]])
        self.assertEqual((r["o"]["l"], r["o"]["c"], r["hex"]), (0.14, 0, "#090909"))

    @unittest.skipUnless(HAVE_REAL, "private archive not available on this machine")
    def test_real_palettes_through_ambient(self):
        pals = [palette.extract_palette(renditions.load_srgb(ARCHIVE / rel)) for rel in REAL]
        for pal in pals:
            o = run_ambient([pal])["o"]
            self.assertLessEqual(o["l"], 0.14)
            self.assertLessEqual(o["c"], 0.05)
        aurora = run_ambient([pals[1]])["o"]
        self.assertTrue(120 <= aurora["h"] <= 160 and aurora["c"] > 0.02, aurora)


if __name__ == "__main__":
    unittest.main()
