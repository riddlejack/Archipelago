"""Writes photo.json beside this file: what the stacks and the rubble are fitted to, from the rock survey of his cover.

Run from the repository root with the pipeline's environment:
    pipeline/.venv/bin/python site/src/islands/australia/stacks/make_photo.py

Reads (all measured on Jack's cover, australia-20260317-003, at the solved camera; nothing is copied from anyone's
photograph):
  pipeline/australia_vantage/solve.json        the camera: eye, yaw, pitch, roll, f, principal point, k1
  pipeline/australia_rock/masks/{A,B,C,D}.png  each stack's silhouette, traced at pixel precision (3200 px rendition)
  pipeline/australia_rock/silhouettes.json     each stack's top, its survey key; the blocks of E, F and the small rocks
  pipeline/australia_rock/bands.json           the beds of A, B and C as heights AHD
Writes the silhouette as each row's leftmost and rightmost pixel edge (u of the edge, pixel centres at integers), the
bands, and the blocks' pixel boxes; stacks.ts and rubble.ts place everything from these at mount.
"""
import json
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "../../../../.."))
ROCK = os.path.join(ROOT, "pipeline/australia_rock")
SOLVE = json.load(open(os.path.join(ROOT, "pipeline/australia_vantage/solve.json")))
SIL = json.load(open(os.path.join(ROCK, "silhouettes.json")))
BANDS = json.load(open(os.path.join(ROCK, "bands.json")))

# the survey keys of the bake's stacks.json (lookout and near cuts) for the four stacks of the cover
KEYS = {"A": "-38.66184,143.09514", "B": "-38.66215,143.09766", "C": "-38.66104,143.09569", "D": "-38.66253,143.09969"}


def rows(name):
    m = np.asarray(Image.open(os.path.join(ROCK, "masks", f"{name}.png"))) > 127
    vs = np.where(m.any(1))[0]
    v0, v1 = int(vs[0]), int(vs[-1])
    left, right = [], []
    for v in range(v0, v1 + 1):
        cols = np.where(m[v])[0]
        if cols.size == 0:
            left.append(None); right.append(None)
        else:
            left.append(round(float(cols[0]) - 0.5, 1)); right.append(round(float(cols[-1]) + 0.5, 1))
    return v0, left, right


def main():
    v = SOLVE["vantage"]
    E, N, U, yaw, pitch, roll, f, cx, cy, k1 = SOLVE["params_array"]
    out = {
        "$comment": "Written by make_photo.py beside this file; do not edit by hand. Pixels are the 3200 x 2133 rendition of "
                    "australia-20260317-003; u right, v down, pixel centres at integers.",
        "camera": {"lat94": v["lat_gda94"], "lon94": v["lon_gda94"], "eye_m": U, "yaw": yaw, "pitch": pitch, "roll": roll,
                   "f": f, "cx": cx, "cy": cy, "k1": k1, "size": [3200, 2133]},
        "stacks": {},
        "blocks": {},
    }
    for name in "ABCD":
        st = SIL["stacks"][name]
        v0, left, right = rows(name)
        bands = []
        if name in BANDS["stacks"]:
            for b in BANDS["stacks"][name]["bands"]:
                bands.append({"band": b["band"], "bottom": b["bottom_m_ahd"], "top": b["top_m_ahd"], "form": b.get("form", "")})
        out["stacks"][name] = {"name": st["name"], "key": KEYS[name], "top_m": st["photo_top_m_ahd"], "v0": v0,
                               "left": left, "right": right, "bands": bands}
    for k, b in SIL["blocks"].items():
        out["blocks"][k] = {"group": b["group"], "box": b["px_box"], "w": b["width_across_view_m"], "h": b["height_above_water_m"],
                            "range": b["range_m"], "shape": b["shape"], "note": b["note"]}
    json.dump(out, open(os.path.join(HERE, "photo.json"), "w"), separators=(",", ":"))
    print("wrote", os.path.join(HERE, "photo.json"), os.path.getsize(os.path.join(HERE, "photo.json")), "bytes")


if __name__ == "__main__":
    main()
