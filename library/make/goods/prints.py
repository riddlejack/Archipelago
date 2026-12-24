"""Labels, spines, price cards and cloth patterns for the goods in shop windows, drawn here from nothing.

Every maker's name is made up. Please keep it so: no real brand, badge or product, and nothing that looks like one.
The letters are set in open faces (SIL Open Font License) fetched from Google Fonts; only the finished pictures are kept.
"""

from __future__ import annotations

import colorsys
import math
import os
import re
import urllib.request
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

CACHE = Path(os.environ.get("GOODS_CACHE", Path.home() / ".cache/photocopy/goods"))

FACES = {
    "fat": "Anton|Alfa Slab One|Archivo Black|Passion One|Ultra|Bungee|Chango", "script": "Lobster|Pacifico|Kaushan Script|Cookie|Shrikhand|Sansita:wght@800",
    "old": "Playfair Display:wght@700|Abril Fatface|Bodoni Moda:wght@700|Limelight|Rye|Unna:wght@700", "plain": "Oswald:wght@500|Barlow Condensed:wght@600|Jost:wght@600|Rubik:wght@700|Fredoka:wght@600",
    "fine": "Cormorant Garamond:wght@600|Cinzel:wght@600|Libre Baskerville|Jost:wght@400", "small": "Barlow Condensed:wght@400", "hand": "Kaushan Script|Pacifico",
}
MAKERS = """Orvella|Golden Wren|Old Quay|Nonna Ardita|Casa Verrano|Lindqvale|Fennimore|Sunny Acre|Blue Heron|Harrow & Pike|Kolva|Zephrine|Duskmill|Ambry|Thornby|Moonpenny|Vastra|Corvane|Quillon|Marrowby
|Tansy Hill|Red Kettle|Pippin's|Two Magpies|Belcastle|Oakenshaw|Vireo|Sorrel & Son|Little Tern|Hartsease|Copperline|Winterbourne|Saltmarsh|Brindlewick|Early Bell|Farrowdale""".replace("\n", "").split("|")
SAYS = {
    "food": "Tomatoes|Sweet Corn|Peaches|Red Beans|Soup|Rice|Pasta|Flour|Cocoa|Tea|Coffee|Oats|Crackers|Honey|Chick Peas|Pears|Sardines|Lentils|Biscuits|Cereal|Mustard|Pickles|Jam|Sugar",
    "sea": "Sardines|Anchovies|Tuna|Mackerel|Fish Soup|Capers|Herring|Crab Meat|Mustard|Sea Salt|Olive Oil|Pickles|Smoked Trout|Clams",
    "drink": "Red Wine|Dry Gin|Rum|Cider|Vermouth|Old Whisky|Porter|Brandy|Pale Ale|Bitters|White Wine|Cordial", "care": "Cold Cream|Shampoo|Cough Syrup|Vitamin C|Talc|Toothpaste|Hand Lotion|Plasters|Sun Milk|Soap|Mouthwash|Bath Salts|Lozenges|Balm|Hair Tonic",
    "work": "Wood Glue|White Gloss|Primer|Nails|Screws|Varnish|Putty|Sandpaper|Machine Oil|Red Oxide|Grout|Fuse Wire|Light Bulbs|Hinges|Sealant", "gift": "Puzzle|Tea Set|Night Light|Toy Train|Building Set|Paint Box|Kaleidoscope|Card Games|Music Box|Marbles",
    "tech": "Headphones|Pocket Radio|Camera|Speaker|Charger|Video Tape|Batteries|Calculator|Game Set|Clock Radio|Microphone|Record Player",
    "shoe": "Size 38|Size 41|Size 9|Size 7|Size 42|Size 6",
}
TITLES = """The Salt Road|Winter Orchard|A House by the River|Small Hours|The Glass Harbour|Letters to Ada|North of Nowhere|The Last Ferry|Cartography|Under the Lindens|Bread and Weather|The Quiet Engine|Tidewrack|Moths|Seven Bridges
|The Clockmaker|Field Notes|Low Country|A Short History of Rain|Lanterns|The Orange Tree|Stone Fruit|Night Swimming|The Long Way Home|Paper Boats|Wild Honey|Marrow|The Cook's Year|On Walking|Birds of the Coast|Atlas of Wind|Garden Work""".replace("\n", "").split("|")
WRITERS = "M. Averill|Ines Dorrego|T. K. Hollis|Oona Farrell|Pavel Strand|J. Okonedo-Bray|Lucia Venn|R. Tallis|Emi Sakamura|Noor Haddix|D. Whitlock|Ada Merrin".split("|")


@lru_cache(None)
def font(kind: str, nth: int, size: int) -> ImageFont.FreeTypeFont:
    names = FACES[kind].split("|")
    name = names[nth % len(names)]
    at = CACHE / "fonts" / (re.sub(r"\W+", "-", name) + ".ttf")
    if not at.exists():
        at.parent.mkdir(parents=True, exist_ok=True)
        css = urllib.request.urlopen(urllib.request.Request("https://fonts.googleapis.com/css2?family=" + name.replace(" ", "+"), headers={"User-Agent": "Mozilla/4.0"}), timeout=60).read().decode()
        at.write_bytes(urllib.request.urlopen(re.findall(r"url\((.*?)\)", css)[0], timeout=60).read())
    return ImageFont.truetype(str(at), max(6, int(size)))


def rgb(h, s, v) -> tuple[int, int, int]:
    return tuple(int(round(c * 255)) for c in colorsys.hsv_to_rgb(h % 1, s, v))


# printed colours as shops have them: reds, yellows, deep greens and blues, creams, few pinks, hardly any violet
INKS = [(.99, .86, .70), (.02, .84, .76), (.13, .86, .90), (.11, .70, .88), (.36, .72, .38), (.30, .55, .45), (.60, .78, .50), (.57, .60, .62), (.55, .45, .72), (.07, .76, .80), (.96, .45, .80), (.08, .50, .42), (.62, .70, .30), (.45, .55, .45)]
PAPERS = [(.12, .10, .95), (.13, .22, .93), (.10, .05, .97), (.55, .06, .95), (.09, .28, .86)]


def text(d: ImageDraw.ImageDraw, at, s: str, kind: str, nth: int, wide: float, high: float, fill, anchor="mm", outline=None, thick: float = 0):
    """`s` as large as fits a box, about `at`."""
    size = max(8, int(high * 1.25))
    f = font(kind, nth, size)
    x0, y0, x1, y1 = f.getbbox(s)
    size = int(size * min(wide / max(x1 - x0, 1), high / max(y1 - y0, 1), 1.6))
    f = font(kind, nth, max(6, size))
    d.text(at, s, font=f, fill=fill, anchor=anchor, stroke_width=int(thick * size), stroke_fill=outline)


def icon(d, x, y, r, what: int, ink, paper):
    """A maker's little picture."""
    what %= 9
    if what == 0:  # a sun
        for k in range(12):
            a = k * math.pi / 6
            d.polygon([(x + math.cos(a - .1) * r * .62, y + math.sin(a - .1) * r * .62), (x + math.cos(a + .1) * r * .62, y + math.sin(a + .1) * r * .62), (x + math.cos(a) * r, y + math.sin(a) * r)], fill=ink)
        d.ellipse([x - r * .5, y - r * .5, x + r * .5, y + r * .5], fill=ink)
    elif what == 1:  # hills under a moon
        d.ellipse([x - r, y - r, x + r, y + r], fill=ink)
        d.ellipse([x + r * .1, y - r * .65, x + r * .5, y - r * .25], fill=paper)
        d.polygon([(x - r * .85, y + r * .5), (x - r * .25, y - r * .3), (x + r * .15, y + r * .5)], fill=paper)
        d.polygon([(x - r * .1, y + r * .5), (x + r * .4, y), (x + r * .85, y + r * .5)], fill=paper)
    elif what == 2:  # a fruit with its leaf
        d.ellipse([x - r * .8, y - r * .6, x + r * .8, y + r], fill=ink)
        d.pieslice([x, y - r * 1.1, x + r * .9, y - r * .3], 150, 330, fill=paper if sum(paper) < 380 else (40, 110, 50))
        d.line([(x, y - r * .5), (x + r * .15, y - r)], fill=(70, 50, 30), width=max(1, int(r * .1)))
    elif what == 3:  # a star
        d.polygon([(x + math.sin(k * math.pi / 5) * r * (1 if k % 2 == 0 else .42), y - math.cos(k * math.pi / 5) * r * (1 if k % 2 == 0 else .42)) for k in range(10)], fill=ink)
    elif what == 4:  # waves
        for k in range(3):
            pts = [(x - r + t * r / 10, y + (k - 1) * r * .55 + math.sin(t * .9) * r * .18) for t in range(21)]
            d.line(pts, fill=ink, width=max(1, int(r * .2)), joint="curve")
    elif what == 5:  # an ear of wheat
        d.line([(x, y + r), (x, y - r * .8)], fill=ink, width=max(1, int(r * .09)))
        for k in range(5):
            for s in (-1, 1):
                cx, cy = x + s * r * .26, y - r * .75 + k * r * .3
                d.ellipse([cx - r * .2, cy - r * .17, cx + r * .2, cy + r * .17], fill=ink)
    elif what == 6:  # a bird
        d.chord([x - r * .9, y - r * .6, x + r * .5, y + r * .7], 0, 180, fill=ink)
        d.ellipse([x + r * .15, y - r * .5, x + r * .75, y + r * .1], fill=ink)
        d.polygon([(x + r * .7, y - r * .3), (x + r * 1.05, y - r * .15), (x + r * .7, y - r * .05)], fill=ink)
    elif what == 7:  # a cup
        d.pieslice([x - r * .8, y - r, x + r * .6, y + r * .9], 0, 180, fill=ink)
        d.arc([x + r * .3, y - r * .1, x + r * .95, y + r * .5], 0, 360, fill=ink, width=max(1, int(r * .14)))
        d.rectangle([x - r * .9, y + r * .82, x + r * .7, y + r * .95], fill=ink)
    else:  # a lozenge
        d.polygon([(x, y - r), (x + r * .8, y), (x, y + r), (x - r * .8, y)], fill=ink)
        d.polygon([(x, y - r * .55), (x + r * .45, y), (x, y + r * .55), (x - r * .45, y)], fill=paper)


def small_print(d, box, rng, ink, lines: int = 4):
    x0, y0, x1, y1 = box
    h = (y1 - y0) / lines
    f = font("small", 0, max(6, h * .95))
    words = "net wt 12 oz 340 g keep in a cool dry place packed by hand since best before see lid serves four shake well store upright ingredients made for".split()
    for k in range(lines):
        s = ""
        while f.getlength(s) < (x1 - x0) * (.95 if k < lines - 1 else .6):
            s += str(rng.choice(words)) + " "
        while s and f.getlength(s) > x1 - x0:
            s = s[:-1]
        d.text((x0, y0 + k * h), s, font=f, fill=ink)


def bars(d, x, y, w, h, rng):
    d.rectangle([x - w * .06, y - h * .06, x + w * 1.06, y + h * 1.06], fill=(245, 245, 240))
    at = x
    while at < x + w:
        k = w * float(rng.choice([.012, .02, .032]))
        d.rectangle([at, y, at + k, y + h], fill=(20, 20, 22))
        at += k + w * float(rng.choice([.014, .024]))


def worn(im: Image.Image, rng, much: float = 1) -> np.ndarray:
    """Printed paper is never quite even. Comes back as rows from the top, 0 to 1, sRGB."""
    a = np.asarray(im, np.float32) / 255
    h, w = a.shape[:2]
    big = np.asarray(Image.fromarray((rng.random((5, 7)) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), np.float32) / 255
    a = a * (1 + (big[..., None] - .5) * .07 * much) + rng.normal(0, .008 * much, (h, w, 1))
    return np.clip(a, 0, 1)


def label(w: int, h: int, rng, about: str = "food", style: int | None = None, maker: str | None = None, say: str | None = None, ink=None, paper=None) -> np.ndarray:
    """The face of a packet, tin or bottle, w by h pixels."""
    maker = maker or str(rng.choice(MAKERS))
    say = say or str(rng.choice(SAYS[about].split("|")))
    ink = ink or INKS[int(rng.integers(len(INKS)))]
    paper = paper or PAPERS[int(rng.integers(len(PAPERS)))]
    other = INKS[int(rng.integers(len(INKS)))]
    style = int(rng.integers(7)) if style is None else style
    I, P, O = rgb(*ink), rgb(*paper), rgb(*other)
    dark = rgb(ink[0], min(1, ink[1] * 1.05), ink[2] * .42)
    im = Image.new("RGB", (w, h), I)
    d = ImageDraw.Draw(im)
    f1, f2, n1, n2 = str(rng.choice(["fat", "script", "old", "plain"])), str(rng.choice(["plain", "fine", "old"])), int(rng.integers(9)), int(rng.integers(9))
    m = min(w, h)
    pic = int(rng.integers(9))
    if style == 0:  # a colour, an oval of paper with the name across it
        d.ellipse([w * .06, h * .16, w * .94, h * .62], fill=P, outline=O, width=max(2, m // 50))
        text(d, (w / 2, h * .39), maker, f1, n1, w * .72, h * .17, dark)
        text(d, (w / 2, h * .74), say.upper(), "plain", n2, w * .8, h * .10, P)
        small_print(d, (w * .2, h * .86, w * .8, h * .95), rng, P, 2)
    elif style == 1:  # two colours and a picture where they meet
        d.rectangle([0, h * .45, w, h], fill=P)
        d.rectangle([0, h * .44, w, h * .465], fill=O)
        text(d, (w / 2, h * .22), maker, f1, n1, w * .86, h * .22, P)
        icon(d, w / 2, h * .64, m * .17, pic, O, P)
        text(d, (w / 2, h * .88), say, f2, n2, w * .8, h * .09, dark)
    elif style == 2:  # stripes with a plate on them
        n = int(rng.integers(5, 11))
        for k in range(0, n, 2):
            d.rectangle([w * k / n, 0, w * (k + 1) / n, h], fill=P)
        d.rectangle([w * .1, h * .28, w * .9, h * .72], fill=P, outline=dark, width=max(2, m // 45))
        text(d, (w / 2, h * .43), maker, f1, n1, w * .7, h * .16, dark)
        text(d, (w / 2, h * .61), say.upper(), f2, n2, w * .68, h * .07, O)
    elif style == 3:  # paper, a thin frame, small letters: the dear sort
        d.rectangle([0, 0, w, h], fill=P)
        d.rectangle([w * .06, h * .05, w * .94, h * .95], outline=I, width=max(1, m // 70))
        icon(d, w / 2, h * .22, m * .12, pic, I, P)
        text(d, (w / 2, h * .47), maker.upper(), "fine", n1, w * .74, h * .10, dark)
        text(d, (w / 2, h * .62), say, "script", n2, w * .6, h * .10, I)
        small_print(d, (w * .18, h * .75, w * .82, h * .9), rng, dark, 4)
    elif style == 4:  # a slant
        d.polygon([(0, h * .62), (w, h * .36), (w, h), (0, h)], fill=O)
        d.line([(0, h * .62), (w, h * .36)], fill=P, width=max(3, m // 24))
        text(d, (w / 2, h * .24), maker, f1, n1, w * .84, h * .22, P, outline=dark, thick=.05)
        icon(d, w * .3, h * .76, m * .15, pic, P, O)
        text(d, (w * .66, h * .78), say, "plain", n2, w * .5, h * .11, P)
    elif style == 5:  # a big picture and a band
        d.rectangle([0, 0, w, h], fill=rgb(paper[0], paper[1] * 1.6, paper[2]))
        icon(d, w / 2, h * .38, m * .36, pic, I, rgb(*paper))
        d.rectangle([0, h * .62, w, h * .84], fill=dark)
        text(d, (w / 2, h * .73), maker, f1, n1, w * .84, h * .15, P)
        text(d, (w / 2, h * .915), say.upper(), "plain", n2, w * .7, h * .07, dark)
    else:  # bold and plain
        text(d, (w / 2, h * .30), say.upper(), "fat", n1, w * .86, h * .26, P)
        d.rectangle([w * .08, h * .52, w * .92, h * .535], fill=P)
        text(d, (w / 2, h * .64), maker, "plain", n2, w * .7, h * .11, P)
        small_print(d, (w * .1, h * .78, w * .55, h * .92), rng, P, 3)
        bars(d, w * .66, h * .80, w * .22, h * .11, rng)
    return worn(im, rng)


def wrap(w: int, h: int, rng, about: str, **how) -> np.ndarray:
    """A label that goes right round something turned: its face twice, and small print between."""
    face = label(int(w * .36), h, rng, about, **how)
    ground = np.median(face[:, :3].reshape(-1, 3), 0)
    side = Image.new("RGB", (w // 2 - face.shape[1], h), tuple(int(c * 255) for c in ground))
    d = ImageDraw.Draw(side)
    ink = (30, 28, 26) if ground.mean() > .5 else (235, 230, 220)
    small_print(d, (side.width * .15, h * .15, side.width * .85, h * .62), rng, ink, 8)
    bars(d, side.width * .25, h * .70, side.width * .5, h * .16, rng)
    half = np.concatenate([np.asarray(side, np.float32)[:, : side.width // 2] / 255, face, np.asarray(side, np.float32)[:, side.width // 2:] / 255], 1)
    return np.concatenate([half, half], 1)


def spine(w: int, h: int, rng) -> np.ndarray:
    """A book's back, its title running down it."""
    ink = INKS[int(rng.integers(len(INKS)))] if rng.random() < .72 else PAPERS[int(rng.integers(len(PAPERS)))]
    ink = (ink[0], ink[1] * rng.uniform(.55, 1), ink[2] * rng.uniform(.6, 1.05) if ink[2] < .95 else ink[2])
    pale = ink[2] > .75 and ink[1] < .5
    on = (32, 28, 26) if pale else [(240, 232, 214), (222, 186, 96), (250, 250, 246)][int(rng.integers(3))]
    im = Image.new("RGB", (h, w), rgb(*ink))
    d = ImageDraw.Draw(im)
    if rng.random() < .4:
        x = h * rng.uniform(.62, .8)
        d.rectangle([x, 0, h, w], fill=rgb(*INKS[int(rng.integers(len(INKS)))]))
    if rng.random() < .35:
        for x in (.04, .055, .93, .945):
            d.rectangle([h * x, 0, h * x + max(1, h // 200), w], fill=on)
    text(d, (h * .36, w / 2), (lambda t: t.upper() if rng.random() < .4 else t)(str(rng.choice(TITLES))), str(rng.choice(["old", "plain", "fine", "fat"])), int(rng.integers(9)), h * .52, w * .52, on)
    text(d, (h * .78, w / 2), str(rng.choice(WRITERS)), "small", 0, h * .24, w * .34, on)
    return worn(im.rotate(-90, expand=True), rng)


def cover(w: int, h: int, rng) -> np.ndarray:
    """A book's front."""
    ink, other, paper = INKS[int(rng.integers(len(INKS)))], INKS[int(rng.integers(len(INKS)))], PAPERS[int(rng.integers(len(PAPERS)))]
    im = Image.new("RGB", (w, h), rgb(*(ink if rng.random() < .65 else paper)))
    d = ImageDraw.Draw(im)
    dark = sum(im.getpixel((2, 2))) < 420
    on = (245, 238, 222) if dark else (34, 30, 28)
    kind, title = int(rng.integers(5)), str(rng.choice(TITLES))
    if kind == 0:  # bands of land and sky
        y = h * .30
        for k in range(6):
            c = (ink[0] + k * .03, ink[1] * (1 - k * .1), min(1, ink[2] * (.7 + k * .13)))
            pts = [(x, y + math.sin(x / w * 5 + k * 1.7) * h * .025) for x in np.linspace(0, w, 24)]
            d.polygon([*pts, (w, h), (0, h)], fill=rgb(*c))
            y += h * .12
    elif kind == 1:
        icon(d, w / 2, h * .62, w * .30, int(rng.integers(9)), rgb(*other), im.getpixel((2, 2)))
    elif kind == 2:  # shapes laid over one another
        for _ in range(7):
            x, y, r = rng.uniform(0, w), rng.uniform(h * .35, h), rng.uniform(.1, .32) * w
            d.ellipse([x - r, y - r, x + r, y + r], fill=rgb(*INKS[int(rng.integers(len(INKS)))]))
    elif kind == 3:
        d.rectangle([w * .08, h * .06, w * .92, h * .94], outline=on, width=max(1, w // 90))
        icon(d, w / 2, h * .72, w * .12, int(rng.integers(9)), on, im.getpixel((2, 2)))
    words = title.split()
    rows = [title] if len(words) < 3 else [" ".join(words[: len(words) // 2]), " ".join(words[len(words) // 2:])]
    face, nth = str(rng.choice(["old", "fat", "plain", "fine"])), int(rng.integers(9))
    for k, s in enumerate(rows):
        text(d, (w / 2, h * (.14 + k * .115)), s, face, nth, w * .8, h * .09, on, outline=im.getpixel((2, 2)), thick=.04)
    text(d, (w / 2, h * .92), str(rng.choice(WRITERS)), "small", 0, w * .6, h * .045, on, outline=im.getpixel((2, 2)), thick=.05)
    return worn(im, rng)


def price(w: int, h: int, rng, what: str = "", card: bool = True) -> np.ndarray:
    """A card with a price on it, written by hand or printed. No currency: it hangs in every country."""
    yellow = rng.random() < .45
    im = Image.new("RGB", (w, h), (252, 222, 70) if yellow else (247, 245, 238))
    d = ImageDraw.Draw(im)
    red = (190, 24, 22)
    n = f"{int(rng.integers(1, 9))}.{int(rng.choice([25, 49, 50, 75, 79, 90, 95, 99]))}"
    if what:
        text(d, (w / 2, h * .24), what, "hand", int(rng.integers(2)), w * .84, h * .2, (28, 30, 60))
        text(d, (w / 2, h * .64), n, str(rng.choice(["hand", "fat"])), int(rng.integers(2)), w * .8, h * .42, red)
    else:
        text(d, (w / 2, h * .5), n, "fat", 0, w * .8, h * .6, red if rng.random() < .5 else (24, 24, 28))
    return worn(im, rng, .5)


def cloth(n: int, rng, kind: str | None = None, ink=None) -> np.ndarray:
    """A square of cloth that repeats, about 24 cm of it."""
    kind = kind or str(rng.choice("plain plain plain stripe check tartan flower dot herring gingham".split()))
    base = ink or INKS[int(rng.integers(len(INKS)))]
    base = (base[0], base[1] * rng.uniform(.4, .95), min(1, base[2] * rng.uniform(.6, 1.15)))
    other = PAPERS[int(rng.integers(len(PAPERS)))] if rng.random() < .6 else INKS[int(rng.integers(len(INKS)))]
    A, B = np.array(rgb(*base), float), np.array(rgb(*other), float)
    y, x = np.mgrid[0:n, 0:n] / n
    im = np.broadcast_to(A, (n, n, 3)).copy()
    twill = ((np.arange(n)[:, None] + np.arange(n)[None]) // max(1, n // 128)) % 2
    if kind == "stripe":
        k = int(rng.integers(4, 14))
        im[((x * k) % 1) < rng.uniform(.12, .5)] = B
    elif kind == "check" or kind == "gingham":
        k = 12 if kind == "gingham" else int(rng.integers(3, 6))
        a, b = ((x * k) % 1) < .5, ((y * k) % 1) < .5
        B = np.array([246, 243, 236.]) if kind == "gingham" else B
        im = A * ((a * .5 + b * .5)[..., None]) + B * (1 - (a * .5 + b * .5)[..., None])
    elif kind == "tartan":
        t = np.zeros((n, 3)) + A
        for _ in range(4):
            c, w0, at = np.array(rgb(*INKS[int(rng.integers(len(INKS)))]), float), rng.uniform(.02, .16), rng.random()
            s = np.abs((np.arange(n) / n - at + .5) % 1 - .5) < w0 / 2
            t[s] = c
        im = np.where(twill[..., None] > 0, t[None], t[:, None])
    elif kind in ("flower", "dot"):
        pic = Image.new("RGB", (n * 3, n * 3), tuple(int(v) for v in A))
        d = ImageDraw.Draw(pic)
        k = int(rng.integers(3, 6)) if kind == "flower" else int(rng.integers(6, 14))
        third = rgb(*INKS[int(rng.integers(len(INKS)))])
        for i in range(k * k * (2 if kind == "flower" else 1)):
            gx, gy = i % k, i // k % k
            jx, jy = (rng.uniform(-.3, .3, 2) if kind == "flower" else (0, .0 if gx % 2 else .5))
            cx, cy, r = ((gx + .5 + jx) / k % 1) * n, ((gy + .5 + jy) / k % 1) * n, n / k * (rng.uniform(.18, .34) if kind == "flower" else .2)
            for ox in range(3):
                for oy in range(3):
                    X, Y = cx + ox * n, cy + oy * n
                    if kind == "dot":
                        d.ellipse([X - r, Y - r, X + r, Y + r], fill=tuple(int(v) for v in B))
                        continue
                    t0 = i * 1.3
                    d.ellipse([X + r * 1.1, Y - r * .2, X + r * 1.9, Y + r * .25], fill=(74, 104, 60))
                    for p in range(5):
                        a = t0 + p * 1.2566
                        d.ellipse([X + math.cos(a) * r * .55 - r * .42, Y + math.sin(a) * r * .55 - r * .42, X + math.cos(a) * r * .55 + r * .42, Y + math.sin(a) * r * .55 + r * .42], fill=tuple(int(v) for v in B) if i % 3 else third)
                    d.ellipse([X - r * .24, Y - r * .24, X + r * .24, Y + r * .24], fill=(226, 178, 60))
        im = np.asarray(pic, float)[n:2 * n, n:2 * n]
    elif kind == "herring":
        k = 16
        z = ((y * k * 2 + np.abs(((x * k / 2) % 1) - .5) * 4) % 1) < .5
        im[z] = A * .72 + B * .28
    im = im * (1 + (twill[..., None] - .5) * .05) * (1 + rng.normal(0, .02, (n, n, 1)))
    return np.clip(im / 255, 0, 1)


if __name__ == "__main__":  # a look at them all
    r = np.random.default_rng(3)
    out = Image.new("RGB", (1800, 1250), (120, 120, 120))
    for i in range(24):
        for a, x, y in ((label(140, 190, r, "food care drink work".split()[i % 4]), i % 12 * 150, i // 12 * 200), (cover(140, 200, r), i % 12 * 150, 400 + i // 12 * 210), (spine(30, 200, r), i * 36, 830), (cloth(140, r), i % 12 * 150, 1040), (price(100, 70, r, "Pears"), 870 + i % 8 * 110, 830 + i // 8 * 68)):
            out.paste(Image.fromarray((a * 255).astype(np.uint8)), (int(x), int(y)))
    out.save("/tmp/prints.png")
