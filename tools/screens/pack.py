"""Give what was drawn or cut its last grading and put it where the viewer finds it.

    python pack.py PICTURES ../../viewer/public/screens [name ...]
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

SIZES = {4.0: (1280, 320), 2.0: (1152, 576), 1.0: (768, 768), .5: (576, 1152)}
# saturation, contrast, brightness: what an art director would have asked for
GRADE = {"train": (1.22, 1.16, 1.22), "windowseat": (1.15, 1.10, 1.08), "dunes": (1.28, 1.12, 1.18)}


def grade(im: Image.Image, sat: float = 1.12, contrast: float = 1.10, light: float = 1) -> Image.Image:
    a = (np.asarray(im.convert("RGB")) / 255.) ** 2.2 * light
    y = (a @ np.array([.2126, .7152, .0722]))[:, :, None]
    a = np.maximum(y + (a - y) * sat, 0)
    s = np.clip(a, 0, 1) ** (1 / 2.2)
    curve = s + (contrast - 1) * np.sin((s * 2 - 1) * np.pi) * .16  # darker below the middle, lighter above it
    return Image.fromarray((np.clip(curve, 0, 1) * 255 + .5).astype(np.uint8))


def main(src: Path, out: Path, names: list[str]) -> None:
    out.mkdir(parents=True, exist_ok=True)
    total = 0
    for f in sorted(src.glob("*.png")):
        if names and f.stem not in names:
            continue
        im = Image.open(f)
        size = SIZES[min(SIZES, key=lambda k: abs(np.log(im.width / im.height / k)))]
        im = grade(im.resize(size, Image.LANCZOS), *GRADE.get(f.stem, ())).filter(ImageFilter.UnsharpMask(1, 40, 2))
        im.save(out / f"{f.stem}.webp", quality=84, method=6)
        total += (out / f"{f.stem}.webp").stat().st_size
    print(f"{total / 1e6:.2f} MB")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3:])
