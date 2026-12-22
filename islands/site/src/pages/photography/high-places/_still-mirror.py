"""The Hold still scene as the water ground gives it back (High places room, October 4, 2026).

    pipeline/.venv/bin/python site/src/pages/photography/high-places/_still-mirror.py      (from the repository's root;
    the pipeline's own environment, which pipeline/run.sh makes)

The water ground (site/src/pages/lab/_high-places-water.ts) mirrors every photograph that stands over it from a
record of that photograph's own colours (pipeline/high_places_water.py: `mirror`, `foot`, and the light, middle and
dark of its water). In the room the picture standing at the head of the water is not the finished stack photograph
but the scene made of its 68 frames, which a visitor on the way down sees rippling in the frames' own, unedited
colour: sage and slate, where the finished photograph is gold-green and teal. This writes the same record for the
scene as it is then: frame 1 above the waterline (the village is the same in every frame) and the mean of all 68
frames below it, read at 480 px wide, as the photographs' records are. Same functions, same grids, same units.

Reads site/public/_lab/high-places-still/ (written by pipeline/high_places_still.py; photographs, not in git).
Writes _still-mirror.json beside this file: colours only, no pixels of a photograph. Run it again if the scene's
images are made again.
"""

import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[5]
sys.path.insert(0, str(ROOT))
from pipeline.high_places_water import FOOT_BAND, MIRROR_COLS, MIRROR_FOOT, MIRROR_ROWS, PHOTOS, mirror, water_colours  # noqa: E402

STILL = ROOT / "site" / "public" / "_lab" / "high-places-still"
OUT = Path(__file__).with_name("_still-mirror.json")
STACK = "hallstatt-apr-20250428-001"


def main() -> int:
    manifest = json.loads((STILL / "manifest.json").read_text(encoding="utf-8"))
    frame = Image.open(STILL / "scene-01.avif").convert("RGB")
    mean = Image.open(STILL / "mean" / f"{manifest['frames']}.avif").convert("RGB")
    assert frame.size == (manifest["width"], manifest["height"]) and mean.size == (manifest["width"], manifest["band_height"])
    scene = frame.copy()
    scene.paste(mean, (0, manifest["band_top"]))
    small = scene.resize((480, round(480 * scene.height / scene.width)), Image.LANCZOS)
    box = PHOTOS[STACK][1]
    rec = {
        "$comment": "Written by site/src/pages/photography/high-places/_still-mirror.py; do not edit by hand.",
        "from": "frame 1 above the waterline and the mean of all 68 frames below it (site/public/_lab/high-places-still), at 480 px",
        "grid": {"cols": MIRROR_COLS, "rows": MIRROR_ROWS, "foot": MIRROR_FOOT, "foot_band": FOOT_BAND},
        "name": "hold-still",
        "hour": "april",
        "water": box,
        **water_colours(small, box),
        "mirror": mirror(small),
        "foot": mirror(small, MIRROR_FOOT, 1, 1 - FOOT_BAND),
    }
    OUT.write_text(json.dumps(rec, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"still mirror: {len(rec['mirror']) // 3} cells, {len(rec['foot']) // 3} along the foot -> {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
