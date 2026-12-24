"""Photos as they go into a world: a clean copy of the picture, and where its camera stood."""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image

from . import camera as cam_
from .solve import Fit


def embed(out: Path, image: Image.Image, fit: Fit, ident: str, *, title: str | None = None, when: str | None = None, credit: str | None = None, licence: str | None = None,
          url: str | None = None, long_side: int = 2560, old: bool = False, shutter: float | None = None) -> dict:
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
    for key, v in dict(title=title, when=when, credit=credit, licence=licence, url=url, old=old or None, shutter=round(shutter, 2) if shutter and 0.4 <= shutter <= 600 else None).items():
        if v:
            d[key] = v
    return d
