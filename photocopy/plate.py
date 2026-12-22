"""A plate for matching by eye: the photo with a pixel grid, over a drawing of what stands round the spot, named and with bearings.

Whoever reads it (a person or an agent) finds the same two or three things in both, and pins them: --pin "Name=x,y".
"""

from __future__ import annotations

import math

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from . import sight

W = 1600


def _font(size):
    from matplotlib import font_manager
    return ImageFont.truetype(font_manager.findfont("DejaVu Sans"), size)


def draw(world, image: Image.Image, at=(0.0, 0.0), bearing: float | None = None, hfov: float = 65, names: list[dict] = (), eye: float = 1.6) -> Image.Image:
    im = image.convert("RGB")
    k = W / im.width
    top = im.resize((W, round(im.height * k)), Image.LANCZOS)
    g = ImageDraw.Draw(top, "RGBA")
    f, small = _font(15), _font(14)
    every = next(s for s in (50, 100, 200, 250, 500, 1000) if im.width / s <= 18)
    for x in range(0, im.width, every):
        g.line([(x * k, 0), (x * k, top.height)], fill=(255, 255, 255, 70))
        g.text((x * k + 3, 2), str(x), font=f, fill="white", stroke_width=2, stroke_fill="black")
    for y in range(every, im.height, every):
        g.line([(0, y * k), (W, y * k)], fill=(255, 255, 255, 70))
        g.text((3, y * k + 2), str(y), font=f, fill="white", stroke_width=2, stroke_fill="black")

    # the drawing: as wide as the photo and a third more each side, or right round where nobody knows which way it faced
    span = 360.0 if bearing is None else min(360.0, hfov * 1.7)
    lo = 0.0 if bearing is None else bearing - span / 2
    px = W / span
    pos = np.array([at[0], float(world.height(*at)[0]) + eye, at[1]])
    near, far = (sight.fan(world, pos, lo, lo + span, span / W, start=s) for s in (1.5, sight.FAR))
    scale = max(px, min(4 * px, 420 / max(float(np.ptp(far.skyline)) + 6, 8)))
    height = 620
    mid = float(np.median(far.skyline))
    row = lambda e: height * 0.58 - (np.asarray(e) - mid) * scale
    low = Image.new("RGB", (W, height), (247, 245, 238))
    d = ImageDraw.Draw(low, "RGBA")
    far_line = [(i, float(v)) for i, v in enumerate(row(far.skyline)[:W])]
    d.polygon([(0, height), *far_line, (W, height)], fill=(222, 224, 216))
    for F, colour, size in ((far, (60, 70, 80), 1), (near, (190, 120, 60), 1)):
        L = sight.silhouettes(F)
        a = (np.degrees(np.arctan2(L.P[:, 0] - pos[0], -(L.P[:, 2] - pos[2]))) - lo) % 360 * px
        e = row(np.degrees(np.arctan2(L.P[:, 1] - pos[1], np.hypot(L.P[:, 0] - pos[0], L.P[:, 2] - pos[2]))))
        for x, y in zip(a, e):
            if 0 <= y < height:
                d.point((x, y), fill=(*colour, 200))
    d.line(far_line, fill=(20, 25, 30), width=2)
    step = next(s for s in (5, 10, 15, 30) if span / s <= 14)
    for b in range(math.ceil(lo / step) * step, int(lo + span) + 1, step):
        x = (b - lo) * px
        d.line([(x, height - 26), (x, height - 18)], fill=(0, 0, 0))
        d.text((x, height - 9), f"{b % 360}°", font=small, fill="black", anchor="mm")
    seen, used = [], []
    for n in names:
        v = np.array([n["x"], n["y"], n["z"]]) - pos
        dist = math.hypot(v[0], v[2])
        x = (math.degrees(math.atan2(v[0], -v[2])) - lo) % 360 * px
        if x > W or dist < 15:
            continue
        e = math.degrees(math.atan2(v[1], dist))
        i = min(W - 1, int(x))
        if e < float(far.skyline[min(i, len(far.skyline) - 1)]) - 1.5 and dist > sight.FAR:
            continue
        seen.append((dist, x, float(row(e)), n["name"]))
    for dist, x, y, name in sorted(seen, key=lambda s: s[0] if s[0] < 3000 else 3000 + s[2])[:26]:
        w = d.textlength(name, font=small)
        for lift in range(6):
            box = (x - w / 2 - 4, 14 + lift * 19, x + w / 2 + 4, 31 + lift * 19)
            if all(box[2] < u[0] or box[0] > u[2] or box[3] < u[1] or box[1] > u[3] for u in used):
                used.append(box)
                d.line([(x, box[3]), (x, max(box[3], y))], fill=(200, 40, 30, 130))
                d.text((min(max(x, w / 2), W - w / 2), box[1] + 8), name, font=small, fill=(170, 20, 10), anchor="mm")
                break
    out = Image.new("RGB", (W, top.height + height))
    out.paste(top, (0, 0))
    out.paste(low, (0, top.height))
    return out
