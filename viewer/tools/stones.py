"""A place file's things made ready for tools/stones.html, which draws them in seconds with the page's own stone, sky and shade: for whoever works on how stone looks.

    python viewer/tools/stones.py WORLD OUT PLACE.json|parts.json [WORD ...]

WORLD is any world that has been made: its sky and its hour are borrowed, and its quarry's stones where it has some. A parts.json holds a list of parts as a place file tells them.
Metres east, up and south of the first thing drawn. WORD: only the things whose name has it.
"""
import json
import math
import shutil
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from photocopy import bundle, kit as K, things as T  # noqa: E402


def main(world: str, out: str, file: str, *only: str) -> None:
    out, d = Path(out), json.loads(Path(file).read_text())
    out.mkdir(parents=True, exist_ok=True)
    whole, first = K.Kit(), None
    for t in d["touches"] if isinstance(d, dict) else [{"thing": "", "at": "0,0", "parts": d}]:
        if "thing" not in t:
            continue
        a, b = map(float, t["at"].split(","))
        if only and not any(k.lower() in t["thing"].lower() for k in only):
            continue
        first = first or (a, b)
        parts = [q for q in t["parts"] if q["is"] not in T.BARE]
        whole.join(T.moved(T.make(parts), float(t.get("turn", 0)), ((b - first[1]) * 111320 * math.cos(math.radians(a)), 0, (first[0] - a) * 111132)))
    doc = json.loads((Path(world) / "world.json").read_text())
    W, m = bundle.Writer(out), K.pack(whole)
    stone = (doc.get("bridges") or {}).get("stone")
    for q in (stone or {}).get("list", []):
        for z in q["sizes"]:
            for f in z["files"].values():
                shutil.copy(Path(world) / f, out / f)
    mesh = dict(vertices=len(m["position"]), **{k: W.bin(f"br_{k}", bundle._near(m[k]) if k == "position" else m[k]) for k in ("position", "normal", "stuff", "colour", "size", "water", "arc", "index", "spans")})
    members = dict(members=dict(count=len(m["members"]), file=W.bin("br_members", m["members"].T.astype(np.float32).T), groups=W.bin("br_groups", m["groups"]))) if "members" in m else {}
    doc["bridges"] = dict(mesh=mesh, tide=.4, **members, **({"stone": stone} if stone else {}))
    (out / "world.json").write_text(json.dumps(doc))
    for f in ("sky0.webp", "sky1.webp"):
        if (Path(world) / f).exists():
            shutil.copy(Path(world) / f, out / f)
    print(len(m["position"]), "corners", len(m["index"]), "triangles")


if __name__ == "__main__":
    main(*sys.argv[1:])
