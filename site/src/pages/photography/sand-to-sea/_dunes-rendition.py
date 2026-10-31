"""The dune passage's ground: private renditions of DSC_5107 for the Sand to sea room (_Dunes.astro, _dunes.ts).

Run from the repo root:  PYTHONPATH=. pipeline/.venv/bin/python site/src/pages/photography/sand-to-sea/_dunes-rendition.py

DSC_5107 is the near-twin of DSC_5106 that Jack marked Skip for the gallery, so it is not in the content set and the
pipeline writes no renditions of it. The passage draws on it all the same (the brief: "Ground is DSC_5107"), so this
script makes its renditions the way the pipeline makes a photograph's: straight from the archive original, resized
(Lanczos), sRGB, into site/public/photos/sand-to-sea/ (ignored by git like every rendition: photographs never enter
git). The whole frame, uncropped: the scene's ground map (lab/_sand-to-sea-ground.ts PHOTO, 5568 x 3132) is laid over it.
Widths: 1100 (phones' still), 2200, 4400 (a 2000 px window at 2x).
"""
from pathlib import Path

from PIL import Image, ImageOps

from pipeline import paths

SOURCE = "By Location/2025 Abroad/Morocco/2025-04-03/DSC_5107__A94EC861-2C11-4E08-B632-43659C62751C.jpg"
WIDTHS = (1100, 2200, 4400)
EXPECT = (5568, 3132)

src = Path(paths.DEFAULT_ARCHIVE) / SOURCE
out = paths.DEFAULT_RENDITIONS_DIR / "sand-to-sea"
out.mkdir(parents=True, exist_ok=True)
im = ImageOps.exif_transpose(Image.open(src))
if im.size != EXPECT:
    raise SystemExit(f"DSC_5107 is {im.size}, the ground map expects {EXPECT}")
icc = im.info.get("icc_profile")
im = im.convert("RGB")
for w in WIDTHS:
    h = round(w * im.height / im.width)
    f = out / f"dunes-5107-{w}.jpg"
    im.resize((w, h), Image.LANCZOS).save(f, "JPEG", quality=88, optimize=True, progressive=True, **({"icc_profile": icc} if icc else {}))
    print(f"{f.relative_to(paths.REPO_ROOT)}  {w}x{h}  {f.stat().st_size // 1024} kB")
