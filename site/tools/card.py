"""The picture a chat or a feed shows of a link to the site: a place as the copier takes it in, toner on one side of the lamp and the place itself on the other.

    python site/tools/card.py PICTURE site/src/card.jpg [--lamp .47] [--top .5]      a picture of a world, at least 2400 wide"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

W, H, PAPER, TONER, CELL = 1200, 630, (244, 244, 242), (19, 19, 19), 4.6


def toner(im: Image.Image) -> np.ndarray:
    """Black dots on white paper, turned by 45 degrees as a copier's are, and grown where it is dark; what is an edge stays sharp."""
    g = im.convert("L")
    v = np.asarray(g, np.float32) / 255
    v = v + 1.3 * (v - np.asarray(g.filter(ImageFilter.GaussianBlur(3)), np.float32) / 255)
    lo, hi = np.percentile(v, (3, 88))
    v = np.clip((v - lo) / (hi - lo), 0, 1) ** .8
    y, x = np.mgrid[:im.height, :im.width].astype(np.float32)
    k = np.pi / CELL
    screen = .5 + .25 * (np.cos(k * (x + y)) + np.cos(k * (x - y)))
    grain = np.random.default_rng(3).normal(0, .05, v.shape).astype(np.float32)
    ink = np.clip((screen * .9 + .05 - v + grain) * 5 + .5, 0, 1)[..., None]
    return np.array(PAPER, np.float32) * (1 - ink) + np.array(TONER, np.float32) * ink


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("picture"), ap.add_argument("out"), ap.add_argument("--lamp", type=float, default=.47), ap.add_argument("--top", type=float, default=.5)
    a = ap.parse_args()
    im = Image.open(a.picture).convert("RGB")
    high = im.width * H / W
    y = (im.height - high) * a.top
    big = im.crop((0, round(y), im.width, round(y + high))).resize((W * 2, H * 2), Image.LANCZOS)
    ink = Image.fromarray(np.uint8(toner(big)))
    at, wide = round(W * 2 * a.lamp), 10
    big.paste(ink.crop((0, 0, at, H * 2)), (0, 0))
    big.paste((255, 255, 255), (at - wide, 0, at + wide, H * 2))
    big.resize((W, H), Image.LANCZOS).save(a.out, quality=88, optimize=True, progressive=True)
    print(a.out, Path(a.out).stat().st_size)


if __name__ == "__main__":
    main()
