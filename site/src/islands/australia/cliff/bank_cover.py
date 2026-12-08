"""The bank over the cap as his cover shows it, station by station (November 6, builder australia-polish-bank).

    pipeline/.venv/bin/python -I site/src/islands/australia/cliff/bank_cover.py [--preview DIR]

Writes bank-cover.json beside this file; cliff/bank.ts reads it (the bank's bare share in his frame, which cliff.ts
plants by and the material paints by). Reads the lookout cut's face (face-lookout.json and .bin, make_face.py's), the
vantage solve (pipeline/australia_vantage/solve.json) and his cover (site/public/photos/australia-20260317-003/3200.webp,
gitignored, as make_face.py's stain map reads it).

What is measured. For every station of his wall in his frame, 24 points of the face's sheet up the bank (from 0.2 m
over the cap's top to the bank's top, make_face.py's y_cap and y_hi) are projected through the solved camera (its pincushion
k1 included) and read from the cover in linear light. A pixel is soil where its red is over 1.25 times its green (his
slip's red-brown, 1.9 to 2.6; the heath's lit and shaded greens and the cushion bush's grey are 0.8 to 1.15); green
where its green is at least its red. The station's soil share is the share of its 24 pixels that are soil, then a
box of five stations along the wall. The registration was checked by eye: the cast brink, cap top and bank top lie on
his limestone's top, the cap's dark band and the slip's upper edge (--preview draws them). No depth test: from his
vantage nothing stands between him and the bank in his frame (his own ledge is below it in the frame).

What it says: the far stretch of his promontory (stations 383 to 455, where the bank is 6 to 11 m tall) is his slip,
soil over half to nine tenths of it with grey-green shrubs scattered on it; the near stretch (336 to 382, the bank 2
to 4 m) is heath to the brink, soil at most a fifth. Also written: the median colour of the slip's soil pixels and of
the heath's (non-soil) pixels on the near stretch, sRGB as displayed.
"""
import argparse
import json
import math
import os

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", "..", "..", ".."))
SOLVE = os.path.join(REPO, "pipeline", "australia_vantage", "solve.json")
COVER = os.path.join(REPO, "site", "public", "photos", "australia-20260317-003", "3200.webp")
EYE = np.array([361.547, 49.87, -116.763])   # his eye on the lookout cut (arrival.ts VANTAGE)
UP_DEG = 40.0                                  # the lookout cut's up bearing (lookout/heights.json)
SAMPLES = 24
SOIL_RG = 1.25
BOX = 5


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--preview", default=None)
    a = ap.parse_args()
    m = json.load(open(os.path.join(HERE, "face-lookout.json")))
    buf = open(os.path.join(HERE, "face-lookout.bin"), "rb").read()
    F = m["station_fields"]
    w = m["walls"][[x["name"] for x in m["walls"]].index(m["his_wall"])]
    n, rows = w["stations"], m["rows"]
    nr = rows["n"]
    st = np.frombuffer(buf, "<f4", n * len(F), w["station_offset"]).reshape(n, len(F))
    d = {f: st[:, i] for i, f in enumerate(F)}
    off = np.frombuffer(buf, "<i2", n * nr, w["offsets_offset"]).reshape(n, nr) / 100.0
    R = rows["y0"] + rows["dy"] * np.arange(nr)

    # the camera (make_face.py camera(), cam_project())
    p = json.load(open(SOLVE))["params_array"]
    yaw, pitch, roll = map(math.radians, p[3:6])
    fwd = np.array([math.sin(yaw) * math.cos(pitch), math.cos(yaw) * math.cos(pitch), math.sin(pitch)])
    right0 = np.array([math.cos(yaw), -math.sin(yaw), 0.0])
    up0 = np.cross(right0, fwd)
    right = math.cos(roll) * right0 - math.sin(roll) * up0
    up = math.sin(roll) * right0 + math.cos(roll) * up0
    B = math.radians(UP_DEG)
    conv = lambda v: np.array([v[0] * math.cos(B) - v[1] * math.sin(B), v[2], -v[0] * math.sin(B) - v[1] * math.cos(B)])
    cam = {"fwd": conv(fwd), "right": conv(right), "up": conv(up), "f": p[6], "cx": p[7], "cy": p[8], "k1": p[9]}

    def project(P):
        q = np.asarray(P, float) - EYE
        x, y, z = q @ cam["right"], q @ cam["up"], q @ cam["fwd"]
        xn, yn = x / z, y / z
        r2 = xn * xn + yn * yn
        return cam["cx"] + cam["f"] * xn * (1 + cam["k1"] * r2), cam["cy"] - cam["f"] * yn * (1 + cam["k1"] * r2), z

    def point(s, y):
        o = np.interp(y, R, off[s])
        return np.array([d["x"][s] + d["nx"][s] * o, y, d["z"][s] + d["nz"][s] * o])

    img = Image.open(COVER).convert("RGB")
    srgb = np.asarray(img).astype(np.float32) / 255
    lin = np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)
    H, W = srgb.shape[:2]
    lo, hi = w["photo_s"]
    s0, s1 = int(math.floor(lo)) - 12, int(math.ceil(hi)) + 8
    soil, green, seen = np.zeros(n), np.zeros(n), np.zeros(n, bool)
    slip_px, heath_px = [], []
    for s in range(max(0, s0), min(n, s1)):
        ys = np.linspace(d["y_cap"][s] + 0.2, d["y_hi"][s], SAMPLES)
        uv = [project(point(s, y)) for y in ys]
        k = [(int(u), int(v)) for u, v, z in uv if z > 0 and 0 <= u < W and 0 <= v < H]
        if len(k) < SAMPLES // 2:
            continue
        px = np.array([lin[v, u] for u, v in k])
        sm = (px[:, 0] > SOIL_RG * px[:, 1]) & (px[:, 0] > 0.02)
        soil[s], green[s], seen[s] = sm.mean(), (px[:, 1] >= px[:, 0]).mean(), True
        cols = np.array([srgb[v, u] for u, v in k])
        (slip_px if s >= 383 else heath_px).extend(cols[sm if s >= 383 else ~sm].tolist())
    # a box of BOX stations along the wall, over the stations seen
    idx = np.nonzero(seen)[0]
    first, last = int(idx.min()), int(idx.max())
    box = np.ones(BOX)
    num = np.convolve(np.where(seen, soil, 0), box, "same")
    den = np.convolve(seen.astype(float), box, "same")
    soil_s = np.where(den > 0, num / np.maximum(den, 1e-6), 0)
    med = lambda c: [int(round(v * 255)) for v in np.median(np.array(c), 0)] if c else None
    out = {
        "$comment": "Written by bank_cover.py; do not edit by hand. His cover's bank over the cap, per station of his wall (cliff/bank.ts).",
        "wall": w["name"],
        "s0": first,
        "soil": [round(float(v), 2) for v in soil_s[first:last + 1]],
        "green": [round(float(v), 2) for v in green[first:last + 1]],
        "photo_s": [lo, hi],
        "method": f"{SAMPLES} points of the sheet from 0.2 m over the cap's top to the bank's top cast through the solved camera; soil where linear red > {SOIL_RG} x green; a box of {BOX} stations",
        "slip_soil_srgb": med(slip_px),
        "near_heath_srgb": med(heath_px),
    }
    path = os.path.join(HERE, "bank-cover.json")
    with open(path, "w") as f:
        json.dump(out, f, separators=(",", ":"))
        f.write("\n")
    print(f"bank_cover: stations {first}..{last}; soil share over the slip (383..455) {soil_s[383:456].mean():.2f}, "
          f"over the near stretch ({first}..382) {soil_s[first:383].mean():.2f}; slip soil {out['slip_soil_srgb']}, near heath {out['near_heath_srgb']}; wrote {path}")
    if a.preview:
        dr = ImageDraw.Draw(img)
        for s in range(first, last + 1):
            for y, col in ((d["y_brink"][s], (255, 0, 0)), (d["y_cap"][s], (255, 255, 0)), (d["y_hi"][s], (0, 255, 255))):
                u, v, z = project(point(s, y))
                if z > 0 and 0 <= u < W and 0 <= v < H:
                    dr.ellipse((u - 2, v - 2, u + 2, v + 2), fill=col)
        os.makedirs(a.preview, exist_ok=True)
        img.crop((1900, 280, 3200, 730)).save(os.path.join(a.preview, "bank-cover-registration.png"))


if __name__ == "__main__":
    main()
