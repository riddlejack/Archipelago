"""Write a made-up place as a world for the tests that open one.

    python tests/make_world.py worlds/valley         the valley, with two photos of it and what each should show, for the robot visitor
    python tests/make_world.py --town worlds/town    the town the kits are baked from, as if in New York, with everything a street can hold: for tests/shaders.mjs
"""

import json
import sys
from dataclasses import replace
from pathlib import Path
from unittest import mock

import numpy as np
import shapely
from PIL import Image

import place
from photocopy import build, bundle, kits, net, shots, sight, views
from photocopy.almanac import nature
from photocopy.solve import Fit
from photocopy.sources import dem, imagery, overture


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


def town(out: Path):
    """What is near is drawn with other shaders than what is far, and a valley has no street to stand in: so somebody stands in one here."""
    def offline(*_, **__):
        raise net.Unavailable("the tests stay offline")

    lay = kits.Town.lay

    def fuller(self):
        near = lay(self)
        self.add("segment", shapely.LineString([(-340, 0), (340, 0)]), subtype="rail", **{"class": "tram"})
        for i, what in enumerate(("bench", "traffic_signals", "fire_hydrant", "waste_basket", "bollard", "bus_stop", "post_box", "utility_pole", "flagpole", "bicycle_parking")):
            for x in (-60, 20):
                self.add("infrastructure", shapely.Point(x + 4 * i, 7.5), subtype="pedestrian", **{"class": what})
        self.add("infrastructure", shapely.Point(12, -7.5), names=dict(primary="Test Bikes"), subtype="transit", source_tags=[("bicycle_rental", "docking_station"), ("capacity", "19")], **{"class": "bicycle_rental"})
        self.add("infrastructure", shapely.Point(-20, 25), subtype="recreation", **{"class": "fountain"})
        return near

    with mock.patch.object(build, "locate_names", lambda _: dict(locality="Testtown", region="New York", country="United States", cc="US")), mock.patch.object(nature, "met", lambda *_, **__: []), \
         mock.patch.object(imagery, "worldcover", offline), mock.patch.object(imagery, "reflectance", offline), mock.patch.object(dem, "terrarium", offline), \
         mock.patch.object(overture, "query", offline), mock.patch.object(net, "get", offline), mock.patch.object(net, "piece", offline), \
         mock.patch.object(views, "find", lambda _: []), mock.patch.object(kits.Town, "lay", fuller):
        w = kits.synthetic(40.73, -73.99, "city")
        build.build(w, lambda *_: None)
        doc = bundle.write(w, out, "The town")
    held = [k for k in ("streets", "trams", "docks", "paving", "folk", "trees", "plants", "flags", "fountains") if doc.get(k)] + sorted({t[0] for t in doc["things"]})
    print(f"{out}: {', '.join(held)}")


if sys.argv[1] == "--town":
    town(Path(sys.argv[2]))
else:
    main(Path(sys.argv[1]))
