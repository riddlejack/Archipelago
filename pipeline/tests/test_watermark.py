"""Riddlemark (pipeline/watermark.py): the code, the two layers, a round trip, the false alarms that
matter, and the pipeline hook staying inert while its flag is off.

The images are synthetic (a seeded mix of gradients and texture), so these run without the private
archive; tools/watermark/bench.py measures the mark on his photographs. The key is a throwaway.
"""

import io
import json
import os
import re
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

from pipeline import renditions as R
from pipeline import watermark as wm

KEY = bytes(range(32))
ROOT = Path(__file__).resolve().parents[2]


def scene(w=1500, h=1000, seed=1):
    """A stand-in photograph: smooth sky over textured ground, in colour."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    sky = 150 + 60 * (y / h) + 10 * np.sin(x / 90)
    tex = Image.fromarray(rng.normal(0, 1, (h // 4, w // 4)).astype(np.float32), "F").resize((w, h), Image.Resampling.BICUBIC)
    ground = 90 + 28 * np.asarray(tex) + 20 * np.sin(x / 13) * np.cos(y / 17)
    lum = np.where(y < 0.45 * h, sky, ground)
    rgb = np.stack([lum * 1.02, lum, lum * 0.93], axis=-1)
    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")


def webp(im, w):
    im = im.resize((w, round(im.height * w / im.width)), Image.Resampling.LANCZOS)
    b = io.BytesIO()
    im.save(b, "WEBP", **R.WEBP_OPTS)
    b.seek(0)
    return Image.open(b).convert("RGB")


class Code(unittest.TestCase):
    def test_viterbi_corrects_errors(self):
        rng = np.random.default_rng(3)
        info = rng.integers(0, 2, wm.ID_BITS + wm.MAC_BITS).astype(np.uint8)
        coded = 1.0 - 2.0 * wm.conv_encode(info)
        self.assertEqual(len(coded), wm.CODED_BITS)
        soft = coded + rng.normal(0, 0.8, coded.shape)
        bits, _ = wm.viterbi(soft)
        np.testing.assert_array_equal(np.asarray(bits, np.uint8), info)

    def test_mac_depends_on_key(self):
        h = wm.id_hash("wyoming-20250808-001")
        self.assertNotEqual(wm.mac(KEY, h), wm.mac(bytes(32), h))


class Layers(unittest.TestCase):
    def test_layers_cancel_in_each_others_folds(self):
        """The proof layer adds nothing to the folded signature, and the signature nothing to any bit."""
        pub, sec = wm.public_layer(), wm.secret_layer(KEY)
        coded = 1.0 - 2.0 * wm.conv_encode(wm.info_bits(KEY, "any-photo"))
        pay = sec.pn * coded[sec.bit_of]
        onto_sig = pay.reshape(2, wm.TH, 2, wm.TW).sum(axis=(0, 2))
        self.assertEqual(float(np.abs(onto_sig).max()), 0.0)
        onto_bits = np.zeros(wm.CODED_BITS)
        np.add.at(onto_bits, sec.bit_of, np.tile(pub.template, (2, 2)) * sec.pn)
        self.assertEqual(float(np.abs(onto_bits).max()), 0.0)

    def test_reveal_page_carries_the_public_layer(self):
        """tools/watermark/reveal/index.html embeds the public layer; it must match the module's."""
        html = (ROOT / "tools/watermark/reveal/index.html").read_text()
        page = json.loads(re.search(r"const PL = (\{.*?\});\n", html).group(1))
        pub = wm.public_layer()
        sig = json.loads(wm.SIGNATURE_FILE.read_text())
        self.assertEqual((page["TW"], page["TH"], page["NC"]), (wm.TW, wm.TH, wm.NC))
        self.assertEqual(page["sign"], sig["bits"])
        self.assertEqual(page["pn"], np.packbits((pub.pn.ravel() < 0).astype(np.uint8)).tobytes().hex())


class RoundTrip(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.src = scene()
        cls.marked, cls.rep = wm.embed(cls.src, "test-photo-001", KEY)
        cls.ids = ["test-photo-001"] + [f"other-{i:03d}" for i in range(40)]

    def test_invisible_by_the_numbers(self):
        a = np.asarray(self.src, np.float64)
        b = np.asarray(self.marked, np.float64)
        psnr = 10 * np.log10(255 ** 2 / np.mean((a - b) ** 2))
        self.assertGreaterEqual(psnr, wm.PSNR_FLOOR)  # a backstop; the strength is judged by eye
        sky = np.abs(a - b)[20: int(0.4 * a.shape[0]) - 20]  # smooth areas, where a pattern would show first
        self.assertLessEqual(np.percentile(sky, 99.9), 2)  # levels in 255

    def test_reads_back_from_a_site_rendition(self):
        d = wm.detect(webp(self.marked, 960), KEY, self.ids)
        self.assertTrue(d.found)
        self.assertEqual(d.how, "fast")
        self.assertTrue(d.verified)
        self.assertEqual(d.photo_id, "test-photo-001")

    def test_reads_back_from_a_crop(self):
        r = webp(self.marked, 1200)
        w, h = r.size
        d = wm.detect(r.crop((int(0.07 * w), int(0.05 * h), int(0.95 * w), int(0.97 * h))), KEY, self.ids)
        self.assertTrue(d.verified)
        self.assertEqual(d.photo_id, "test-photo-001")

    def test_public_layer_reads_without_the_key(self):
        d = wm.detect(webp(self.marked, 960), None, None, sweep=False)
        self.assertTrue(d.found)
        self.assertFalse(d.verified)

    def test_wrong_key_does_not_verify(self):
        d = wm.detect(webp(self.marked, 960), bytes(32), self.ids, sweep=False)
        self.assertFalse(d.verified)


class FalseAlarms(unittest.TestCase):
    def test_unmarked_photograph(self):
        d = wm.detect(webp(scene(seed=5), 960), KEY, ["test-photo-001"], sweep=False)
        self.assertFalse(d.found)
        self.assertFalse(d.verified)

    def test_texture_repeating_at_the_tile_period(self):
        """A pattern that repeats exactly with the tile piles up in the fold; the statistic must not."""
        g = wm.grid_for(1200, 800)
        rng = np.random.default_rng(9)
        tile = rng.normal(0, 25, (wm.TH, wm.TW)).astype(np.float32)
        chips = np.tile(tile, (g.gy // wm.TH + 1, g.gx // wm.TW + 1))[: g.gy, : g.gx]
        big = Image.fromarray(chips, "F").resize((round(g.gx * g.s), round(g.gy * g.s)), Image.Resampling.NEAREST)
        lum = np.clip(128 + np.asarray(big)[:800, :1200], 0, 255)
        im = Image.fromarray(np.stack([lum] * 3, -1).astype(np.uint8), "RGB")
        st, _, _ = wm.candidates(wm.luma(np.asarray(im)), wm.public_layer(), sweep=False)[0]
        self.assertLess(abs(st), wm.Z_FAST)


class PipelineHook(unittest.TestCase):
    def test_cache_key_unchanged_while_off(self):
        cache = R.RenditionCache(Path(tempfile.mkdtemp()))
        base = cache.key("ab" * 32, (480, 960))
        self.assertEqual(base, cache.key("ab" * 32, (480, 960), ""))
        self.assertNotEqual(base, cache.key("ab" * 32, (480, 960), "wm1-0123456789ab"))

    def test_missing_key_is_a_clear_error(self):
        old = os.environ.get("RIDDLEMARK_KEY_FILE")
        os.environ["RIDDLEMARK_KEY_FILE"] = str(Path(tempfile.mkdtemp()) / "absent.key")
        try:
            with self.assertRaises(wm.KeyMissing):
                R.Watermarker.from_key_file()
        finally:
            if old is None:
                os.environ.pop("RIDDLEMARK_KEY_FILE")
            else:
                os.environ["RIDDLEMARK_KEY_FILE"] = old

    def test_marker_tag_names_the_key_not_the_key_itself(self):
        m = R.Watermarker(KEY)
        self.assertTrue(m.tag.startswith(f"wm{wm.VERSION}.{wm.definition_hash()}-"))
        self.assertNotIn(KEY.hex()[:12], m.tag)

    def test_retuning_the_mark_changes_the_tag(self):
        """Renditions marked at one strength must not be reused after the mark is re-tuned."""
        before = wm.definition_hash()
        old = wm.K_MAX
        wm.K_MAX = old + 0.1
        try:
            self.assertNotEqual(before, wm.definition_hash())
        finally:
            wm.K_MAX = old


if __name__ == "__main__":
    unittest.main()
