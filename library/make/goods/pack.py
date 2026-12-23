#!/usr/bin/env python3
"""The photographs of build.py as one picture for each kind of shop: `python library/make/goods/pack.py SHOTS viewer/public/goods [kind ...]`

    rows      what
    0-767     the front row, colour: `tall` over `low` (two thirds and one), or `full`
    768-1535  the wall, colour
    1536-2303 the front row's outline, white where there is something
    2304-2687 left half: how deep the wall's points lie, white at the front of the shelves, black DEEP metres behind it

Colours are square roots of light, so that the shader has them back with one multiplication. Transparency is a picture of its own
because a browser's canvas drops the colour of what is transparent, and a far shelf would get dark edges."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

W, H = 1024, 768


def linear(a):
    a = a.astype(np.float32) / 255
    return np.where(a < .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)


def small(a, w, h):
    return cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)


def spread(rgb, alpha):
    """Colour run out over what is empty, so that no edge takes anything from there."""
    c, a = rgb * alpha[..., None], alpha.copy()
    out, got = c.copy(), a.copy()
    for k in range(1, 7):
        s = 2 ** k + 1
        cc, aa = cv2.blur(c, (s, s), borderType=cv2.BORDER_REFLECT), cv2.blur(a, (s, s), borderType=cv2.BORDER_REFLECT)
        room = 1 - np.clip(got, 0, 1)
        out += room[..., None] * cc
        got += room * aa
    return out / np.maximum(got, 1e-4)[..., None]


def cut(path: Path, w: int, h: int):
    a = np.asarray(Image.open(path).convert("RGBA"))
    alpha, rgb = a[..., 3].astype(np.float32) / 255, linear(a[..., :3])
    lit = small(rgb * alpha[..., None], w, h)
    al = small(alpha, w, h)
    return spread(lit / np.maximum(al, 1e-4)[..., None], al), al


def pack(shots: Path, kind: str, out: Path, quality: int = 80) -> int:
    if (shots / f"{kind}-full.png").exists():
        c, a = cut(shots / f"{kind}-full.png", W, H)
    else:
        parts = [cut(shots / f"{kind}-tall.png", W, H * 2 // 3), cut(shots / f"{kind}-low.png", W, H // 3)]
        c, a = np.concatenate([p[0] for p in parts]), np.concatenate([p[1] for p in parts])
    wall = small(linear(np.asarray(Image.open(shots / f"{kind}-wall.png").convert("RGB"))), W, H)
    deep = small(np.load(shots / f"{kind}-wall.npy") / .5, W // 2, H // 2)
    sheet = np.zeros((H * 3 + H // 2, W, 3), np.uint8)
    root = lambda q: (np.sqrt(np.clip(q, 0, 1)) * 255 + .5).astype(np.uint8)
    # what is made smaller loses its edge; a little of it is given back
    crisp = lambda q: np.clip(q + (q - cv2.GaussianBlur(q, (0, 0), .8)) * .45, 0, 1)
    sheet[:H], sheet[H:2 * H] = root(crisp(c)), root(crisp(wall))
    sheet[2 * H:3 * H] = (np.clip((a - .08) / .84, 0, 1) * 255 + .5).astype(np.uint8)[..., None]
    sheet[3 * H:, :W // 2] = ((1 - np.clip(deep, 0, 1)) * 255 + .5).astype(np.uint8)[..., None]
    out.mkdir(parents=True, exist_ok=True)
    Image.fromarray(sheet).save(out / f"{kind}.webp", quality=quality, method=6)
    return (out / f"{kind}.webp").stat().st_size


if __name__ == "__main__":
    shots, out = Path(sys.argv[1]), Path(sys.argv[2])
    names = sys.argv[3:] or sorted({p.stem.rsplit("-", 1)[0] for p in shots.glob("*-wall.png")})
    total = 0
    for k in names:
        n = pack(shots, k, out)
        total += n
        print(f"{k}: {n / 1024:.0f} KB")
    print(json.dumps({"kinds": names, "KB": round(total / 1024)}))
