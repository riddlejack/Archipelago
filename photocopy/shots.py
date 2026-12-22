"""Photos as they go into a world: a clean copy of the picture, and where its camera stood."""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image

from . import camera as cam_
from .solve import Fit, Seen


def clouds(seen: Seen) -> float | None:
    """How much of the sky in a photo is cloud, in percent; None where too little sky shows to say."""
    H, W = seen.rgb.shape[:2]
    top = np.nan_to_num(seen.sky_y, nan=0.0)
    sky = np.arange(H)[:, None] < (top - 6)[None]
    if sky.mean() < 0.06:
        return None
    r, g, b = (seen.rgb[..., i][sky].astype(np.float32) for i in range(3))
    # blue air has far less red than blue; cloud, lit or grey, has the two nearly even. A red dusk is left alone.
    lean = (b - r) / (b + r + 1)
    if np.median(lean) < -0.05 or np.median(b + r) < 60:
        return None
    return round(100 * float(np.clip((0.21 - lean) / 0.12, 0, 1).mean()), 1)


def embed(out: Path, image: Image.Image, fit: Fit, ident: str, *, title: str | None = None, when: str | None = None, credit: str | None = None, licence: str | None = None,
          url: str | None = None, long_side: int = 2560, old: bool = False) -> dict:
    """Write the photo beside the world (pixels only: no EXIF, no place, no camera serial) and describe its pose."""
    out = Path(out)
    im = image.convert("RGB")
    if abs(fit.camera.k1) > 1e-4:
        im = Image.fromarray(cam_.undistort(np.asarray(im), fit.camera))
    k = long_side / max(im.size)
    if k < 1:
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    clean = Image.fromarray(np.asarray(im))
    clean.save(out / f"photo-{ident}.webp", quality=88, method=5)
    small = clean.copy()
    small.thumbnail((480, 480), Image.LANCZOS)
    small.save(out / f"photo-{ident}-small.webp", quality=80, method=5)
    d = dict(id=ident, file=f"photo-{ident}.webp", thumb=f"photo-{ident}-small.webp", width=clean.width, height=clean.height, pose=fit.camera.pose(), fit=fit.dict())
    for key, v in dict(title=title, when=when, credit=credit, licence=licence, url=url, old=old or None).items():
        if v:
            d[key] = v
    return d
