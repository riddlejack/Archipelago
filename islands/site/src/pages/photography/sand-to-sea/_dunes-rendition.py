"""The dune passage's ground: private renditions of DSC_5107 for the Sand to sea room (_Dunes.astro, _dunes.ts).

Run from the repo root:  PYTHONPATH=. pipeline/.venv/bin/python site/src/pages/photography/sand-to-sea/_dunes-rendition.py

DSC_5107 is the near-twin of DSC_5106. The passage draws on it (the brief: "Ground is DSC_5107"), so this script makes
its renditions the way the pipeline makes a photograph's: straight from the original, resized (Lanczos), sRGB, into
site/public/photos/sand-to-sea/ (ignored by git like every rendition: photographs never enter git). Since November 29,
2026 the original is Jack's edit from his final album (his archive export until then): the same frame to the pixel,
brighter (the sand's lit face 212 161 92 to 233 176 102, the top edge's sky 223 229 225 to 236 241 236). The whole
frame, uncropped: the scene's ground map (lab/_sand-to-sea-ground.ts PHOTO, 5568 x 3132) is laid over it.
Widths: 1100 (phones' still), 2200, 4400 (a 2000 px window at 2x).
"""

from PIL import Image, ImageOps

from pipeline import paths

SOURCE = "@exports/site-final-2026-11-29/DSC_5107.jpg"
WIDTHS = (1100, 2200, 4400)
EXPECT = (5568, 3132)

src = paths.source_path(paths.DEFAULT_ARCHIVE, SOURCE)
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
