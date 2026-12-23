"""Make the building materials of the library: photocopy/library/build/<id>.webp, <id>.r.webp and build.json.

    python library/make/build.py                    all of them, a few seconds each
    python library/make/build.py brick-london-stock  one
    python library/make/build.py --sheet out.jpg --metres .5 [ids]   lit close-ups, to look at

Every material is laid as a mason would lay it, in metres: units with their joints first, then what happened to each unit when
it was made, then what the weather did. Height is what it all hangs on; tilt comes from it, and dirt lies where the height says
it would. Nothing here is a photograph, so all of it is ours and in the public domain (CC0).

What the files hold is in docs/photocopy/MATERIALS.md: colour as a share of the usual (half grey is as usual, squared, as in the
viewer's other layers); slope along, slope up and height, one under the other.
"""

from __future__ import annotations

import argparse
import functools
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
for recipes in ("bricks", "walls", "roofs", "paving", "grit"):
    if Path(__file__).with_name(recipes + ".py").is_file():
        __import__(recipes)
from surface import MADE, finish, lin, lit

STEEP = 2.0  # the slope that the full swing of a tilt stands for
HOME = Path(__file__).resolve().parents[2] / "photocopy/library/build"


def save(ident):
    share, (gx, gy, z), facts = finish(ident)
    HOME.mkdir(parents=True, exist_ok=True)
    if MADE[ident]["fits"]["skin"] in ("stucco", "clapboard"):  # what is painted takes its colour from the house, and a grey patch on ochre would be a blue one on a pink wall
        grey = share @ np.float32([.21, .72, .07])
        share = grey[..., None] + .3 * (share - grey[..., None])
    byte = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
    A, R = HOME / f"{ident}.webp", HOME / f"{ident}-relief.webp"
    Image.fromarray(byte(np.sqrt(share) / 2)).save(A, quality=78, method=6)
    # three grey pictures under one another: a lossy picture is sharp only in its grey
    Image.fromarray(np.concatenate([byte(.5 + gx / (2 * STEEP)), byte(.5 + gy / (2 * STEEP)), byte(z)])).save(R, quality=74, method=6)
    return ident, facts, A.stat().st_size + R.stat().st_size


def main():
    p = argparse.ArgumentParser()
    p.add_argument("ids", nargs="*")
    p.add_argument("--sheet")
    p.add_argument("--metres", type=float)
    p.add_argument("--px", type=int, default=640)
    p.add_argument("--across", type=int, default=3)
    a = p.parse_args()
    ids = [k for k in MADE if not a.ids or any(k.startswith(i) for i in a.ids)]
    with ProcessPoolExecutor(3) as pool:
        if a.sheet:
            P = list(pool.map(functools.partial(lit, metres=a.metres, px=a.px), ids))
            P += [np.zeros_like(P[0])] * (-len(P) % a.across)
            Image.fromarray(np.vstack([np.hstack(P[i:i + a.across]) for i in range(0, len(P), a.across)])).save(a.sheet, quality=90)
            print(a.sheet, ids)
            return
        got = list(pool.map(save, ids))
    f = HOME / "build.json"
    was = {q["id"]: q for q in json.loads(f.read_text(encoding="utf-8"))["kinds"]} if f.is_file() else {}
    for ident, facts, size in got:
        m = MADE[ident]
        was[ident] = dict(id=ident, name=m["name"], **{"for": m["fits"]}, colour=facts["usual"], rough=m["rough"], turns=False, **({"grain": m["grain"]} if m.get("grain") else {}),
                          sizes=[dict(metres=m["metres"], depth=facts["depth"], level=facts["level"], files=dict(colour=f"{ident}.webp", relief=f"{ident}-relief.webp"), bytes=size)])
    f.write_text(json.dumps(dict(steep=STEEP, licence="CC0 1.0", kinds=[was[k] for k in MADE if k in was]), indent=1) + "\n", encoding="utf-8")
    print(len(got), sum(g[2] for g in got) / 1e6, "MB")


if __name__ == "__main__":
    sys.exit(main())
