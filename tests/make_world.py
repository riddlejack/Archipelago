"""Write the made-up valley as a world for the robot visitor, with two photos of it and what each should show.

    python tests/make_world.py worlds/valley
"""

import json
import sys
from dataclasses import replace
from pathlib import Path

import numpy as np
from PIL import Image

import place
from photocopy import bundle, shots, sight
from photocopy.solve import Fit


def expected(w, cam):
    """World points in plain sight with the pixel each belongs on, and the far skyline's row in some columns."""
    u, v = np.meshgrid(np.linspace(12, cam.width - 12, 60), np.linspace(12, cam.height - 12, 44))
    px = np.column_stack([u.ravel(), v.ravel()])
    P, d = place.trace(w, cam, px)
    ok = np.isfinite(d) & (d > 5) & (d < 2500)
    x, z = np.nan_to_num(P[:, 0]), np.nan_to_num(P[:, 2])
    for dx, dz in ((0, 0), (4, 0), (-4, 0), (0, 4), (0, -4)):  # open ground only
        ok &= w.height(x + dx, z + dz, "top") - w.height(x + dx, z + dz) < 0.1
    f = sight.fan(w, cam.position, cam.yaw - 50, cam.yaw + 50, 0.02, far=60000)
    far = f.skyline_distance() > 2500
    a, e = np.radians(f.az[far]), np.radians(f.skyline[far])
    S = cam.position + np.column_stack([np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)]) * 1000
    uv, dep = cam.project(S)
    sky = []
    for c in np.arange(15, cam.width - 15, 12.0):
        i = np.abs(uv[:, 0] - c).argmin()
        if dep[i] > 0 and abs(uv[i, 0] - c) < 1 and 12 < uv[i, 1] < cam.height - 12:
            sky.append([round(float(c), 2), round(float(uv[i, 1]), 2)])
    return dict(points=[[*map(float, np.round(p, 4)), *map(float, np.round(q, 3))] for p, q in zip(P[ok], px[ok])], skyline=sky)


def main(out: Path):
    w = place.world()
    cam = place.shot(w)
    im = place.photograph(w, cam)
    x0, y0, x1, y1 = 190, 60, 1090, 660
    cut = replace(cam, width=x1 - x0, height=y1 - y0, cx=cam.cx - x0, cy=cam.cy - y0)
    bundle.write(w, out, "The valley")
    photos, want = [], []
    for name, c, a in (("whole", cam, im), ("cropped", cut, im[y0:y1, x0:x1])):
        photos.append(shots.embed(out, Image.fromarray(a), Fit(c, "pins", rms_px=0.0), name, title=name, when=place.WHEN.isoformat()))
        want.append(expected(w, c))
    place.put_photos(out, photos)
    # cars at the kerb, where neither photo looks: up close they are drawn by shaders of their own, which shaders.mjs has to see
    doc = json.loads((out / "world.json").read_text(encoding="utf-8"))
    doc["bays"] = [[-62.0 - 6.5 * i, -71.9, 1.571, 1] for i in range(6)]
    (out / "world.json").write_text(json.dumps(doc), encoding="utf-8")
    (out / "expected.json").write_text(json.dumps(want))
    print(f"{out}: {[(len(q['points']), len(q['skyline'])) for q in want]} points and skyline columns")


main(Path(sys.argv[1]))
