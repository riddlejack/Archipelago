"""Where Jack stood: the camera of fourteen Wyoming photographs, from the skyline in each against the 10 m elevation model.

The Wyoming island's camera ends by descending to where a photograph was taken, and the rendered range is judged
beside his range photographs. The D7500 recorded no positions, so each frame's camera is solved here from its own
skyline: position (where the skyline can fix it), heading, pitch, roll and field of view. Every position but the
gate's is an inference with a stated region; where Jack stood is his to confirm (the sheet `where.jpg` asks him).

CLI (offline but for --fetch-summits; reads the cached USGS 3DEP tile, the room's renditions, content.json and the
range record's peaks; a first full run takes about half an hour on ten cores, a second a few minutes from its cache):

    PYTHONPATH=. pipeline/.venv/bin/python pipeline/wyoming_island_poses.py [--scratch DIR] [--only gate,rays,...]
                                              [--fresh] [--jobs N] [--fetch-summits | --summits FILE]

Writes site/src/islands/wyoming/data/poses.json, and into the scratch folder (default: a `wyoming-island-poses`
folder in the system's temporary directory) the overlays (`overlays/`: each photograph with the model's skyline in
red and its nearer crests in magenta, one pixel wide, whole and as 1:1 crops over the photograph alone), the sheet
`where.jpg`, the clock figures and the cached searches. Needs numpy, Pillow, OpenCV and astronomy-engine (all in
pipeline/.venv). Touches no content file.

Method, as run (poses.json `method` carries the same four paragraphs):

1. The photograph's far skyline. Each pixel of the rendition is labelled sky, far ground or other by the best-fitting
   of a few hand-placed seed boxes (a Gaussian in RGB per box: FRAMES[..]['seeds']); a column carries a skyline
   point where sky stands for H rows above a row and far ground for H rows below it, and no sky returns within 6H
   rows under it (a cloud's underside). Columns under people, hair, posts and trees carry none (they label `other`,
   or are masked by hand: `mask_cols`, each with its reason). No model enters this step.
2. The model's skyline. From a candidate eye (the DEM's ground plus the eye height: 2.4 m on a horse, 1.6 m
   standing), a ray per bearing is marched from 40 m to `d_max` through the 3DEP grid (bilinear), the ground's
   elevation angle taken as wyoming_range's `angle_deg` takes it (curvature with standard refraction, k = 0.13);
   the largest angle per bearing is the skyline. Near ground is in from 40 m, so a local hill hides what it hides.
   The DEM is bare earth: forest stands up to about 25 m above it, which matters on near ridgelines (`canopy_m`,
   used for the cover only, below the treeline, and said there).
3. The camera. A pinhole: heading and pitch of the optical axis, roll about it, a focal length in pixels and a
   principal point. Where the camera's own full frame is cached (pipeline/terrain_cache/wyoming-sage/, the JPEG
   inside the NEF) the rendition is registered against it (SIFT, a similarity by RANSAC), which gives the crop,
   so the principal point is known and the focal length is the lens's own times the rendition's scale. Each
   skyline pixel is turned into a direction and compared with the model's skyline at its bearing; the residual
   is the distance normal to the model's skyline, in pixels. Levenberg-Marquardt with Cauchy weights. No lens
   distortion is modelled.
4. Position. A grid of candidate eyes, coarse (250 m; 100 m for the cover) then fine (50 m; 25 m), the camera
   re-fitted at each; the score is the RMS of the residual truncated at 1/365 of the picture's width. The far
   skyline fixes the eye across the line of sight (near peaks slide against far ones) but hardly along it: a few
   per cent of focal length stand for a few hundred metres, and a marked focal length is only nominal. So the
   search is run with the focal length held at its mark and again with it free inside a tolerance (F_TOL); the eye
   reported is the best of the second, and the uncertainty is every eye of the second whose score is within
   MARGIN of the best. Both are checked on the gate frame, whose position is known, searched blind (`validation`).
   The rays frame has two more witnesses, used in turn on the skyline's near-ties: the reach of the Snake in the
   picture against the DEM's level water (the eye's height over the valley), and the next exposure on the card,
   solved the same way. The cover has no range in it: its skyline is near ridges, every eye is tried against the
   whole compass, and the place is fixed by parallax.

Conventions: heading in degrees clockwise from true north; pitch positive above the horizon; roll positive when
the camera is turned anticlockwise about its axis as seen from behind it (the horizon in the picture then falls to
the right). Pixel (u, v) from the top left of the image at the stated size. East and north are metres from the
gate on the local tangent plane.

The clock. A brief gave the rays frame as 2:44 pm; the camera's corrected clock says 3:44 pm. `clock` measures where
the shafts in that frame converge and where the sun stood at each hour; the shafts turn out not to point at the sun
at either hour (see the record), so a second check is made on a frame taken at sundown by the same clock.

Added 8 October (NEW: nine more range frames, to choose the island's new place from evidence). They are solved as the
riders and two frames are, with three things recorded beside each and one applied where asked. Recorded: where the
eye goes with the focal length held at the one the rays frame solved to (the same 30 mm lens; `rays_lens`), the island's
own frame (`enu`), and what WorldCover calls the ground there (`land_cover_check`). Applied where a frame declares
`ground=True` (its skyline-only region long along the line of sight): the eye kept to ground a horse stands on, the
cover's slope thresholds (`far_ground`), and for the small-riders frame the cover's brow term as well. The sheet's
thumbnails go to two columns past five frames, and its enlarged inset holds only the 11 August hill.
"""

import argparse
import hashlib
import json
import math
import os
import sys
import tempfile
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from pipeline import terrain  # noqa: E402
from pipeline import wyoming_range as wr  # noqa: E402

DEM = wr.CACHE / "source" / "USGS_13_n44w111.tif"
RANGE_JSON = ROOT / "site" / "src" / "pages" / "lab" / "_wyoming-range.json"
CONTENT = ROOT / "content" / "photography" / "content.json"
PHOTOS = ROOT / "site" / "public" / "photos"
CAMERA_FRAMES = wr.CACHE / "wyoming-sage"
OUT = ROOT / "site" / "src" / "islands" / "wyoming" / "data" / "poses.json"
RAD = math.pi / 180.0
D7500_PITCH_MM = 23.5 / 5568.0  # the sensor's width over its pixels
FONT = "/System/Library/Fonts/Helvetica.ttc"

# The frames. Seeds are boxes (x0, y0, x1, y1) in the rendition's pixels, placed by eye on what is plainly sky,
# plainly the far ground, and plainly something else. `band` is the rows searched; `H` the rows of sky and of
# ground asked for either side of a skyline point; `mask_cols` columns left out by hand, with the reason.
FRAMES = {
    "gate": dict(
        id="wyoming-20250808-002", width=2200, eye_m=1.6, lens=dict(kind="phone", focal_35mm=24.0),
        position="exif", sector=(228.0, 318.0), d_max=40000.0, band=(690, 1000), H=8,
        seeds=dict(sky=[(1150, 705, 1250, 750), (480, 720, 540, 770), (1650, 800, 1750, 850), (850, 730, 950, 790)],
                   far=[(500, 830, 560, 870), (850, 860, 950, 890), (1290, 840, 1350, 880), (1560, 885, 1640, 900)],
                   other=[(600, 900, 680, 940), (730, 750, 750, 900), (2080, 850, 2150, 950), (320, 760, 400, 900)]),
        mask_cols=[(0, 470, "the air freshener and its blurred edge"), (2030, 2200, "the brace and the near cottonwoods")],
        note="Through a windscreen, from the driver's side of a car stopped at the gate."),
    "rays": dict(
        id="wyoming-20250811-003", width=2160, eye_m=2.4, lens=dict(kind="d7500", focal_mm=30.0, full="DSC_8591"),
        sector=(222.0, 290.0), d_max=40000.0, band=(110, 480), H=10,
        seeds=dict(sky=[(300, 150, 500, 220), (800, 60, 1000, 100), (100, 230, 200, 260), (1300, 200, 1500, 240)],
                   far=[(400, 300, 600, 360), (1050, 200, 1150, 300), (1550, 250, 1700, 330), (40, 280, 120, 330)],
                   other=[(1900, 100, 2100, 400)]),
        mask_cols=[(1690, 2160, "the hair and the veil of its blur")],
        search=dict(east=(-1000.0, 9000.0), north=(-6000.0, 6000.0))),
    "cover": dict(
        id="wyoming-20250811-026", width=3200, eye_m=2.4, lens=dict(kind="d7500", focal_mm=30.0, full="DSC_8633"),
        sector=None, d_max=45000.0, band=(0, 700), H=16,
        seeds=dict(sky=[(600, 300, 1000, 450), (1400, 100, 1800, 300), (0, 100, 200, 300), (2000, 180, 2100, 230)],
                   far=[(180, 520, 280, 560), (450, 570, 600, 590), (1400, 480, 1700, 560), (2300, 250, 2600, 350),
                        (2900, 200, 3100, 300)],
                   other=[(950, 600, 1100, 680)]),
        mask_cols=[]),
    "riders": dict(
        id="wyoming-20250809-003", width=3600, eye_m=2.4, lens=dict(kind="d7500", focal_mm=30.0, full=None, crop_of=4773),
        sector=(238.0, 318.0), d_max=40000.0, band=(190, 800), H=14,
        seeds=dict(sky=[(600, 200, 900, 300), (1300, 250, 1500, 400), (2500, 200, 2800, 350)],
                   far=[(300, 450, 500, 600), (900, 450, 1100, 600), (1900, 300, 2200, 400), (2800, 470, 2900, 520),
                        (1960, 340, 2010, 380)],
                   other=[(1700, 650, 2000, 750), (3100, 300, 3400, 600), (2380, 520, 2450, 560)]),
        mask_cols=[(2400, 2600, "the second rider's head and sweater"), (2900, 3600, "the near rider and the blur of his shoulder")],
        search=dict(east=(-5000.0, 4000.0), north=(-5000.0, 5000.0))),
    "two": dict(
        id="wyoming-20250808-004", width=2200, eye_m=1.6, lens=dict(kind="d7500", focal_mm=38.0, full="DSC_8047"),
        sector=(232.0, 312.0), d_max=40000.0, band=(150, 620), H=8,
        seeds=dict(sky=[(700, 250, 900, 330), (1350, 250, 1450, 330), (430, 330, 520, 380), (300, 330, 380, 380)],
                   far=[(150, 330, 200, 400), (1000, 370, 1060, 410), (1360, 360, 1460, 420), (1950, 280, 2100, 380)],
                   other=[(1050, 480, 1250, 560), (830, 360, 950, 420)]),
        mask_cols=[],
        search=dict(east=(-5000.0, 4000.0), north=(-5000.0, 5000.0))),
    # 11 August, the sage flat after the hill ride (16:34 to 16:47): the range seen from the valley floor
    "flat": dict(
        id="wyoming-20250811-010", width=2200, eye_m=2.4, lens=dict(kind="d7500", focal_mm=30.0, full="DSC_8691"),
        sector=(240.0, 340.0), d_max=40000.0, band=(500, 800), H=10,
        seeds=dict(sky=[(20, 470, 200, 560), (600, 470, 750, 520), (1000, 560, 1110, 620), (1550, 520, 1700, 580),
                        (1900, 530, 2150, 580)],
                   far=[(50, 660, 250, 740), (650, 620, 900, 720), (1550, 650, 1800, 720), (1950, 640, 2150, 720),
                        (350, 680, 550, 740)],
                   other=[(50, 770, 300, 800), (1150, 640, 1230, 740), (1280, 640, 1420, 720), (1700, 790, 1900, 820)]),
        mask_cols=[(1110, 1500, "the cottonwoods and the near rider's hat")],
        search=dict(east=(-7000.0, 4000.0), north=(-6000.0, 6000.0))),
    "moran": dict(
        id="wyoming-20250811-011", width=2200, eye_m=2.4, ground=True,
        lens=dict(kind="d7500", focal_mm=30.0, full="DSC_8692-2"),
        sector=(235.0, 325.0), d_max=40000.0, band=(30, 330), H=8,
        seeds=dict(sky=[(300, 20, 500, 90), (850, 60, 1000, 110), (1150, 100, 1250, 140), (1900, 80, 2050, 140),
                        (20, 120, 120, 190)],
                   far=[(250, 200, 450, 280), (1450, 120, 1650, 220), (800, 200, 1000, 260), (1850, 210, 2050, 250)],
                   other=[(300, 400, 500, 450), (1100, 330, 1300, 400), (1800, 260, 1950, 360)]),
        mask_cols=[(2120, 2200, "the willow leaves at the right edge")],
        search=dict(east=(-7000.0, 4000.0), north=(-6000.0, 6000.0))),
    "treeline": dict(
        id="wyoming-20250811-007", width=2200, eye_m=2.4, ground=True,
        lens=dict(kind="d7500", focal_mm=30.0, full="DSC_8667"),
        sector=(215.0, 305.0), d_max=40000.0, band=(480, 720), H=8,
        seeds=dict(sky=[(1150, 470, 1300, 560), (750, 470, 900, 540), (1400, 470, 1550, 530), (1800, 470, 1950, 520),
                        (300, 470, 500, 540)],
                   far=[(950, 580, 1100, 650), (1500, 600, 1700, 650), (1850, 580, 2000, 620), (1180, 600, 1250, 635)],
                   other=[(200, 620, 450, 700), (1980, 620, 2060, 680), (1500, 700, 1700, 740), (1050, 680, 1250, 740)]),
        mask_cols=[(0, 700, "the conifer stand in front of the range's south end"),
                   (2140, 2200, "a cottonwood's crown at the edge")],
        search=dict(east=(-7000.0, 4000.0), north=(-6000.0, 6000.0))),
    "trail": dict(
        id="wyoming-20250811-008", width=2200, eye_m=2.4, lens=dict(kind="d7500", focal_mm=30.0, full="DSC_8669"),
        sector=(240.0, 330.0), d_max=40000.0, band=(360, 620), H=8,
        seeds=dict(sky=[(650, 360, 800, 420), (1450, 400, 1600, 450), (1700, 380, 1900, 450), (850, 380, 1000, 430)],
                   far=[(1150, 420, 1300, 480), (1250, 440, 1350, 490), (1450, 480, 1550, 500), (1880, 480, 2000, 500)],
                   other=[(100, 400, 400, 600), (900, 520, 1100, 600), (1450, 520, 1650, 600), (2080, 430, 2180, 550)]),
        mask_cols=[(0, 610, "the cottonwood at the left"), (2040, 2200, "the cottonwood at the right")],
        search=dict(east=(-7000.0, 4000.0), north=(-6000.0, 6000.0))),
    # 9 August, the afternoon ride (15:48 to 16:16): the range from a high meadow and a saddle
    "small": dict(
        id="wyoming-20250809-017", width=2048, eye_m=2.4, ground=True,
        lens=dict(kind="d7500", focal_mm=30.0, full="DSC_8454"),
        sector=(220.0, 320.0), d_max=40000.0, band=(700, 960), H=8,
        seeds=dict(sky=[(100, 700, 300, 760), (800, 700, 1000, 780), (1300, 700, 1500, 790), (1950, 700, 2040, 810),
                        (650, 760, 720, 820)],
                   far=[(400, 820, 600, 900), (900, 850, 1100, 920), (1300, 860, 1450, 920), (1600, 820, 1700, 880),
                        (100, 860, 300, 920)],
                   other=[(1820, 820, 1880, 900), (50, 960, 200, 1000), (1500, 960, 1700, 1040)]),
        mask_cols=[(1755, 1945, "the conifer at the right standing over Mount Moran")],
        search=dict(east=(-8000.0, 8000.0), north=(-8000.0, 8000.0)),
        # the meadow's brow against the valley floor beyond it, between the aspens at the left and the fence: seeds
        # as for the cover's (sky: the meadow below the brow; far: what lies beyond; other: aspens, fence, riders)
        brow=dict(cols=(600, 1300), rows=(990, 1160), H=10, r_max=800.0,
                  seeds=dict(sky=[(650, 1110, 1250, 1200), (800, 1075, 1200, 1100)],
                             far=[(700, 1000, 1200, 1040), (600, 1045, 900, 1055), (1000, 1030, 1250, 1050)],
                             other=[(100, 1000, 450, 1080), (1550, 1000, 1750, 1100), (1330, 1030, 1390, 1070)]))),
    "four": dict(
        id="wyoming-20250809-016", width=2200, eye_m=1.6, ground=True,
        lens=dict(kind="d7500", focal_mm=30.0, full="DSC_8440"),
        sector=(220.0, 315.0), d_max=40000.0, band=(540, 800), H=8,
        seeds=dict(sky=[(100, 560, 300, 620), (950, 560, 1100, 640), (1700, 560, 1850, 640), (2100, 540, 2190, 590),
                        (400, 560, 520, 595)],
                   far=[(500, 650, 700, 720), (1300, 680, 1450, 740), (1900, 640, 2100, 720), (100, 690, 250, 760),
                        (1700, 690, 1850, 760)],
                   other=[(800, 760, 900, 850), (1500, 700, 1600, 760), (1120, 700, 1200, 760), (400, 720, 470, 780),
                          (0, 760, 100, 840)]),
        mask_cols=[(790, 915, "the second rider's head"), (1100, 1230, "the third rider's head"),
                   (1495, 1655, "the fourth rider's hat")],
        search=dict(east=(-8000.0, 8000.0), north=(-8000.0, 8000.0))),
    "back": dict(
        id="wyoming-20250809-019", width=2200, eye_m=2.4, ground=True,
        lens=dict(kind="d7500", focal_mm=30.0, full="DSC_8470"),
        sector=(215.0, 305.0), d_max=40000.0, band=(270, 560), H=8,
        seeds=dict(sky=[(500, 280, 650, 340), (1100, 300, 1250, 370), (1500, 290, 1650, 330), (1950, 290, 2100, 350),
                        (250, 260, 400, 300)],
                   far=[(850, 380, 1000, 450), (1300, 400, 1450, 470), (1700, 400, 1850, 470), (1950, 430, 2100, 480),
                        (600, 400, 700, 440)],
                   other=[(100, 380, 300, 470), (200, 520, 500, 580), (790, 440, 840, 500), (2050, 530, 2190, 590)]),
        mask_cols=[(0, 445, "the conifer stand at the left")],
        search=dict(east=(-8000.0, 8000.0), north=(-8000.0, 8000.0))),
    "dust": dict(
        id="wyoming-20250809-015", width=2048, eye_m=2.4, ground=True,
        lens=dict(kind="d7500", focal_mm=30.0, full="DSC_8408"),
        sector=(215.0, 310.0), d_max=40000.0, band=(470, 760), H=8,
        seeds=dict(sky=[(100, 470, 300, 560), (900, 470, 1100, 540), (1400, 470, 1600, 540), (300, 520, 400, 570)],
                   far=[(500, 620, 700, 680), (1100, 600, 1300, 660), (1850, 580, 2000, 650), (100, 660, 300, 700)],
                   other=[(1600, 620, 1720, 700), (100, 740, 300, 790), (700, 730, 780, 790)]),
        mask_cols=[(1530, 1795, "the near rider's hat and its blur")],
        search=dict(east=(-8000.0, 8000.0), north=(-8000.0, 8000.0))),
    # 9 August, the morning: the Snake
    "river": dict(
        id="wyoming-20250809-012", width=2048, eye_m=2.4, ground=True,
        lens=dict(kind="d7500", focal_mm=30.0, full="DSC_8305"),
        sector=(210.0, 310.0), d_max=40000.0, band=(460, 740), H=8,
        seeds=dict(sky=[(300, 460, 500, 560), (1100, 460, 1250, 540), (600, 480, 700, 560), (1400, 470, 1550, 560)],
                   far=[(950, 560, 1100, 640), (800, 580, 900, 640), (1150, 600, 1250, 640), (250, 670, 350, 690)],
                   other=[(100, 700, 300, 760), (1300, 600, 1340, 700), (1700, 580, 1900, 700), (620, 640, 680, 720)]),
        mask_cols=[(0, 175, "the spruce at the left"), (1610, 2048, "the spruce stand at the right")],
        search=dict(east=(-7000.0, 3000.0), north=(-7000.0, 7000.0))),
}
# The first five, then (8 October) more of the range frames, solved to choose the island's new place from evidence
NEW = ["flat", "moran", "treeline", "trail", "small", "four", "back", "dust", "river"]
ORDER = ["gate", "rays", "cover", "riders", "two"] + NEW


def log(*a):
    print(*a, flush=True)


# --- the land ------------------------------------------------------------------------------------

_LAND = None


def land():
    global _LAND
    if _LAND is None:
        _LAND = wr.read_usgs(DEM)
    return _LAND


def ground_m(lat, lon):
    g = land()
    return float(g.sample(g.z, np.array([lat], dtype=np.float64), np.array([lon], dtype=np.float64))[0])


def offset(lat0, lon0, east, north):
    mx, my = terrain.metres_per_degree(lat0)
    return lat0 + north / my, lon0 + east / mx


def enu(lat0, lon0, lat, lon):
    mx, my = terrain.metres_per_degree(lat0)
    return (lon - lon0) * mx, (lat - lat0) * my


def steps(kind, d_max):
    """The distances a ray is sampled at: finer near (a near crest is narrow) and at the DEM's own post at range."""
    if kind == "fine":
        parts = [np.arange(40.0, 1500.0, 5.0), np.arange(1500.0, 6000.0, 10.0), np.arange(6000.0, d_max, 12.5)]
    elif kind == "mid":
        parts = [np.arange(40.0, 1500.0, 7.5), np.arange(1500.0, 6000.0, 15.0), np.arange(6000.0, d_max, 18.0)]
    else:
        parts = [np.arange(40.0, 1500.0, 10.0), np.arange(1500.0, 6000.0, 20.0), np.arange(6000.0, d_max, 25.0)]
    return np.concatenate(parts)


TREELINE_M = 2950.0  # above about 9,700 ft these hills are bare (Mount Leidy's cone is talus): no canopy there


def profile(lat, lon, eye_m, bearings, d, canopy_m=0.0, canopy_from=250.0):
    """The ground's elevation angle (degrees) at each distance (rows) on each bearing (columns), and the eye's height.
    `canopy_m` stands a forest of that height on the ground beyond 250 m and below the treeline."""
    g = land()
    la, lo = wr.dest(lat, lon, bearings[None, :], d[:, None])
    z = g.sample(g.z, la, lo).astype(np.float64)
    if canopy_m:
        z = z + canopy_m * ((d >= canopy_from)[:, None] & (z < TREELINE_M))
    eye = ground_m(lat, lon) + eye_m
    return wr.angle_deg(z, eye, d[:, None]), eye


class Model:
    """A model skyline: elevation angle against bearing, with its slope (for the normal distance) and distance."""

    def __init__(self, bearings, sky, dist, eye):
        self.b, self.sky, self.dist, self.eye = bearings, sky, dist, eye
        self.mid = float(bearings[len(bearings) // 2])
        self.rel = bearings - self.mid
        k = np.ones(5) / 5.0
        sm = np.convolve(np.pad(sky, 2, mode="edge"), k, mode="valid")
        self.slope = np.gradient(sm, self.rel)

    def at(self, az):
        rel = (az - self.mid + 180.0) % 360.0 - 180.0
        s = np.interp(rel, self.rel, self.sky, left=np.nan, right=np.nan)
        m = np.interp(rel, self.rel, self.slope, left=0.0, right=0.0)
        return s, m


def model_skyline(lat, lon, eye_m, sector, step_deg, kind, d_max, canopy_m=0.0):
    b = np.arange(sector[0], sector[1] + 1e-9, step_deg)
    d = steps(kind, d_max)
    sky, dist, eye = np.empty(len(b)), np.empty(len(b)), 0.0
    for s in range(0, len(b), 700):  # in blocks of bearings: a whole compass at once is gigabytes
        A, eye = profile(lat, lon, eye_m, b[s:s + 700], d, canopy_m)
        k = A.argmax(axis=0)
        sky[s:s + 700], dist[s:s + 700] = A[k, np.arange(A.shape[1])], d[k]
    return Model(b, sky, dist, eye)


def ridgelines(lat, lon, eye_m, bearings, d_max, canopy_m=0.0, gap_frac=0.05, gap_min=150.0):
    """The skyline and the nearer crests the model predicts: per bearing, each ground point that stands against
    ground at least `gap` further off (or against sky). Returns bearing, angle, distance and whether it is the skyline."""
    d = steps("fine", d_max)
    A, eye = profile(lat, lon, eye_m, bearings, d, canopy_m)
    M = np.maximum.accumulate(A, axis=0)
    rec = A >= M - 1e-12
    out_b, out_a, out_d, out_s = [], [], [], []
    for j in range(len(bearings)):
        idx = np.nonzero(rec[:, j])[0]
        if len(idx) == 0:
            continue
        dd = d[idx]
        nxt = np.append(dd[1:], np.inf)
        keep = (nxt - dd) > np.maximum(gap_min, gap_frac * dd)
        for i in np.nonzero(keep)[0]:
            out_b.append(bearings[j])
            out_a.append(A[idx[i], j])
            out_d.append(dd[i])
            out_s.append(not np.isfinite(nxt[i]))
    return np.array(out_b), np.array(out_a), np.array(out_d), np.array(out_s, dtype=bool), eye


# --- the camera ----------------------------------------------------------------------------------
# x = [heading, pitch, roll, focal_px, cx, cy]


def axes(h, p, r):
    h, p, r = h * RAD, p * RAD, r * RAD
    fwd = np.array([math.cos(p) * math.sin(h), math.cos(p) * math.cos(h), math.sin(p)])
    right0 = np.array([math.cos(h), -math.sin(h), 0.0])
    up0 = np.array([-math.sin(p) * math.sin(h), -math.sin(p) * math.cos(h), math.cos(p)])
    right = math.cos(r) * right0 + math.sin(r) * up0
    up = -math.sin(r) * right0 + math.cos(r) * up0
    return fwd, right, up


def pix_to_dir(x, u, v):
    """Pixels to bearing and elevation angle (degrees). A seventh element of x, where given, is a radial term k1: the
    pinhole point that the lens lands at (a, b) is (a, b) (1 + k1 r^2), in focal lengths (k1 > 0 is barrel)."""
    fwd, right, up = axes(x[0], x[1], x[2])
    a = (np.asarray(u, dtype=np.float64) - x[4]) / x[3]
    b = -(np.asarray(v, dtype=np.float64) - x[5]) / x[3]
    if len(x) > 6 and x[6]:
        s = 1.0 + x[6] * (a * a + b * b)
        a, b = a * s, b * s
    dvec = fwd[None, :] + a[:, None] * right[None, :] + b[:, None] * up[None, :]
    dvec /= np.linalg.norm(dvec, axis=1)[:, None]
    return np.degrees(np.arctan2(dvec[:, 0], dvec[:, 1])) % 360.0, np.degrees(np.arcsin(dvec[:, 2]))


def dir_to_pix(x, az, el):
    """Bearing and elevation angle (degrees) to pixels; `front` is false behind the camera."""
    fwd, right, up = axes(x[0], x[1], x[2])
    az, el = np.asarray(az, dtype=np.float64) * RAD, np.asarray(el, dtype=np.float64) * RAD
    dvec = np.stack([np.cos(el) * np.sin(az), np.cos(el) * np.cos(az), np.sin(el)], axis=-1)
    zc = dvec @ fwd
    front = zc > 0.05
    zc = np.where(front, zc, 1.0)
    return x[4] + x[3] * (dvec @ right) / zc, x[5] - x[3] * (dvec @ up) / zc, front


def fov(x, w, h):
    """The picture's angular width and height (through the principal point's row and column)."""
    hf = math.degrees(math.atan(x[4] / x[3]) + math.atan((w - x[4]) / x[3]))
    vf = math.degrees(math.atan(x[5] / x[3]) + math.atan((h - x[5]) / x[3]))
    return hf, vf


OUTSIDE_PX = 60.0  # a skyline pixel whose bearing leaves the model's sector, or looks behind: this residual


def residuals(x, pts, model):
    az, el = pix_to_dir(x, pts[:, 0], pts[:, 1])
    s, m = model.at(az)
    e = (el - s) * RAD * x[3] / np.sqrt(1.0 + m * m)
    return np.where(np.isfinite(e), e, OUTSIDE_PX)


def trunc_rms(e, t):
    return float(np.sqrt(np.mean(np.minimum(e * e, t * t))))


def fit_camera(pts, model, x0, free, lo, hi, c=4.0, iters=40):
    """Levenberg-Marquardt on the free parameters, Cauchy weights of scale c pixels, within [lo, hi]."""
    x = np.array(x0, dtype=np.float64)
    free = np.array(free, dtype=bool)
    idx = np.nonzero(free)[0]
    h = np.array([0.01, 0.01, 0.01, max(x[3] * 2e-4, 0.2), 0.5, 0.5, 0.002])[:len(x)]

    def cost(xx):
        e = residuals(xx, pts, model)
        return e, float(np.sum(np.log1p((e / c) ** 2)))

    e, f0 = cost(x)
    lam = 1e-2
    for _ in range(iters):
        w = 1.0 / (1.0 + (e / c) ** 2)
        J = np.empty((len(e), len(idx)))
        for k, i in enumerate(idx):
            xp = x.copy()
            xp[i] += h[i]
            J[:, k] = (residuals(xp, pts, model) - e) / h[i]
        JW = J * w[:, None]
        A = JW.T @ J
        g = JW.T @ e
        moved = False
        for _try in range(8):
            try:
                dx = np.linalg.solve(A + lam * np.diag(np.diag(A) + 1e-12), -g)
            except np.linalg.LinAlgError:
                lam *= 10
                continue
            xn = x.copy()
            xn[idx] += dx
            xn = np.clip(xn, lo, hi)
            en, fn = cost(xn)
            if fn < f0:
                step = float(np.abs(xn - x).max())
                x, e, f0, lam, moved = xn, en, fn, lam * 0.3, True
                break
            lam *= 10
        if not moved or step < 1e-6:
            break
    return x, e


def scan_heading(pts, model, x0, h_from, h_to, step=0.25, keep=3):
    """Starting headings: at each, the pitch that levels the skyline (a median) and the spread left over."""
    out = []
    for hd in np.arange(h_from, h_to + 1e-9, step):
        x = np.array(x0, dtype=np.float64)
        x[0], x[1] = hd, 0.0
        az, el = pix_to_dir(x, pts[:, 0], pts[:, 1])
        s, _ = model.at(az)
        ok = np.isfinite(s)
        if ok.sum() < 0.8 * len(s):
            continue
        dlt = s[ok] - el[ok]
        p = float(np.median(dlt))
        out.append((float(np.median(np.abs(dlt - p))) * RAD * x[3], hd, p))
    out.sort()
    picked = []
    for sc, hd, p in out:
        if all(abs((hd - q[1] + 180) % 360 - 180) > 2.0 for q in picked):
            picked.append((sc, hd, p))
        if len(picked) == keep:
            break
    return picked


# --- the photograph ------------------------------------------------------------------------------


def rendition(name):
    c = FRAMES[name]
    return np.asarray(Image.open(PHOTOS / c["id"] / f"{c['width']}.webp").convert("RGB"))


def classify(im, seeds):
    """Label each pixel sky 0, far ground 1, other 2: the class whose best seed box (a Gaussian in RGB) fits it best."""
    px = im.reshape(-1, 3).astype(np.float64)
    best = np.full((3, px.shape[0]), -1e30)
    for ci, key in enumerate(("sky", "far", "other")):
        for (x0, y0, x1, y1) in seeds[key]:
            s = im[y0:y1, x0:x1].reshape(-1, 3).astype(np.float64)
            mu = s.mean(0)
            cov = np.cov(s.T) + np.eye(3) * 36.0
            inv = np.linalg.inv(cov)
            dlt = px - mu
            ll = -0.5 * np.einsum("ij,jk,ik->i", dlt, inv, dlt) - 0.5 * math.log(np.linalg.det(cov))
            best[ci] = np.maximum(best[ci], ll)
    return best.argmax(0).reshape(im.shape[:2]).astype(np.uint8)


def photo_skyline(name):
    """(u, v) of the far skyline in the rendition, one point per clear column, and the label image."""
    c = FRAMES[name]
    im = rendition(name)
    lab = classify(im, c["seeds"])
    y0, y1 = c["band"]
    H = c["H"]
    h, w = lab.shape
    sky = np.cumsum(np.vstack([np.zeros((1, w)), lab == 0]), axis=0)
    far = np.cumsum(np.vstack([np.zeros((1, w)), lab == 1]), axis=0)
    L = 4 * H
    ys = np.arange(max(y0, L), min(y1, h - L))
    fs = (sky[ys] - sky[ys - H]) / H        # rows y-H .. y-1
    ff = (far[ys + H] - far[ys]) / H        # rows y .. y+H-1
    long_ = (sky[ys] - sky[ys - L]) / L + (far[ys + L] - far[ys]) / L
    ok = (fs >= 0.8) & (ff >= 0.8)
    v = np.full(w, np.nan)
    for x in range(w):
        k = np.nonzero(ok[:, x])[0]
        if len(k) == 0:
            continue
        # runs of qualifying rows; the run with most sky above and most far ground below over 4H rows (a cloud's
        # underside has sky under it again; the mountain does not), and in it the sharpest step
        cut = np.nonzero(np.diff(k) > 1)[0] + 1
        runs = np.split(k, cut)
        run = max(runs, key=lambda r: long_[r, x].max())
        sc = fs[run, x] + ff[run, x]
        top = run[sc >= sc.max() - 1e-9]
        y = int(ys[int(round(top.mean()))])
        # sky again within 6H rows under the point: a cloud's shadowed underside, not ground
        below = lab[y:min(h, y + 6 * H), x] == 0
        if np.convolve(below, np.ones(3), mode="valid").max(initial=0) >= 3:
            continue
        v[x] = y
    for a, b, _why in c["mask_cols"]:
        v[a:b] = np.nan
    # a lone point far from its neighbours is not a skyline (a speck of cloud, a branch)
    good = np.isfinite(v)
    xs = np.nonzero(good)[0]
    keep = np.ones(len(xs), dtype=bool)
    for i, x in enumerate(xs):
        nb = xs[(np.abs(xs - x) <= 12) & (xs != x)]
        if len(nb) < 6 or abs(v[x] - np.median(v[nb])) > 30:
            keep[i] = False
    xs = xs[keep]
    return np.stack([xs.astype(np.float64), v[xs]], axis=1), lab, im


def crop_from_full(name):
    """The rendition's place in the camera's full frame, where that frame is cached: scale, turn, principal point."""
    c = FRAMES[name]
    full = c["lens"].get("full")
    if not full:
        return None
    path = CAMERA_FRAMES / f"{full}_camera.jpg"
    if not path.is_file():
        return None
    a = cv2.cvtColor(rendition(name), cv2.COLOR_RGB2GRAY)
    b = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
    sc = 0.5
    bs = cv2.resize(b, None, fx=sc, fy=sc, interpolation=cv2.INTER_AREA)
    sift = cv2.SIFT_create(nfeatures=20000)
    ka, da = sift.detectAndCompute(a, None)
    kb, db = sift.detectAndCompute(bs, None)
    good = [m for m, n in cv2.BFMatcher().knnMatch(da, db, k=2) if m.distance < 0.75 * n.distance]
    pa = np.float32([ka[m.queryIdx].pt for m in good])
    pb = np.float32([kb[m.trainIdx].pt for m in good]) / sc
    M, inl = cv2.estimateAffinePartial2D(pb, pa, method=cv2.RANSAC, ransacReprojThreshold=2.0, maxIters=5000)
    inl = inl.ravel() == 1
    r = (M[:, :2] @ pb[inl].T).T + M[:, 2] - pa[inl]
    cxy = M @ np.array([b.shape[1] / 2.0, b.shape[0] / 2.0, 1.0])
    scale = math.hypot(M[0, 0], M[1, 0])
    return {"full_frame": f"{full} (the camera's JPEG inside the NEF, {b.shape[1]} x {b.shape[0]})",
            "scale": scale, "turn_deg": math.degrees(math.atan2(M[1, 0], M[0, 0])),
            "principal_px": [float(cxy[0]), float(cxy[1])], "matches": int(inl.sum()),
            "match_rms_px": float(np.sqrt((r ** 2).sum(1).mean())),
            "crop_full_px": [a.shape[1] / scale, a.shape[0] / scale]}


# --- the search for the position -------------------------------------------------------------------


def bearing_to(lat1, lon1, lat2, lon2):
    return wr.sk._bearing(lat1, lon1, lat2, lon2)


def solve_at(lat, lon, eye_m, pts, x_start, free, lo, hi, sector, bstep, kind, d_max, trunc, canopy_m=0.0,
             far_point=None, scan=2.0, scan_step=0.1):
    """The camera fitted at one eye: the model skyline there, a short scan of heading round the start, then the fit."""
    m = model_skyline(lat, lon, eye_m, sector, bstep, kind, d_max, canopy_m)
    x = np.array(x_start, dtype=np.float64)
    x[3] = min(max(x[3], lo[3]), hi[3])
    if far_point is not None:  # the start's heading, carried to this eye by a far point on its axis
        x[0] = bearing_to(lat, lon, far_point[0], far_point[1])
    best = None
    for hd in np.arange(x[0] - scan, x[0] + scan + 1e-9, scan_step):
        xs = x.copy()
        xs[0] = hd
        az, el = pix_to_dir(xs, pts[:, 0], pts[:, 1])
        s, _ = m.at(az)
        ok = np.isfinite(s)
        if ok.sum() < 0.7 * len(s):
            continue
        dlt = s[ok] - el[ok]
        p = float(np.median(dlt))
        sc = float(np.median(np.abs(dlt - p)))
        if best is None or sc < best[0]:
            best = (sc, hd, xs[1] + p)
    if best is None:
        return None, None, m
    if scan_step > 0.1:  # a coarse scan: once more, finely, round its best
        for hd in np.arange(best[1] - scan_step, best[1] + scan_step + 1e-9, 0.05):
            xs = x.copy()
            xs[0] = hd
            az, el = pix_to_dir(xs, pts[:, 0], pts[:, 1])
            s, _ = m.at(az)
            ok = np.isfinite(s)
            if ok.sum() < 0.7 * len(s):
                continue
            dlt = s[ok] - el[ok]
            p = float(np.median(dlt))
            sc = float(np.median(np.abs(dlt - p)))
            if sc < best[0]:
                best = (sc, hd, xs[1] + p)
    x[0], x[1] = best[1], best[2]
    stage = np.array(free, dtype=bool).copy()
    first = stage.copy()
    first[3:] = False
    x, e = fit_camera(pts, m, x, first, lo, hi)
    x, e = fit_camera(pts, m, x, stage, lo, hi)
    return x, e, m


_JOB = {}


def _job(i):
    j = _JOB
    lat, lon = offset(j["lat0"], j["lon0"], j["E"][i], j["N"][i])
    x, e, _m = solve_at(lat, lon, j["eye_m"], j["pts"], j["x_start"], j["free"], j["lo"], j["hi"], j["sector"],
                        j["bstep"], j["kind"], j["d_max"], j["trunc"], j["canopy_m"], j["far_point"], j["scan"],
                        j.get("scan_step", 0.1))
    if x is None:
        return i, np.inf, np.full(6, np.nan), np.nan
    return i, trunc_rms(e, j["trunc"]), x, ground_m(lat, lon)


def grid_search(lat0, lon0, east, north, step, jobs=8, **job):
    """Every eye on a grid (metres east and north of lat0, lon0): the truncated RMS and the camera fitted there."""
    import multiprocessing as mp

    es = np.arange(east[0], east[1] + 1e-6, step)
    ns = np.arange(north[0], north[1] + 1e-6, step)
    E, N = np.meshgrid(es, ns)
    land()
    _JOB.clear()
    _JOB.update(job, lat0=lat0, lon0=lon0, E=E.ravel(), N=N.ravel())
    score = np.full(E.size, np.inf)
    cams = np.full((E.size, 6), np.nan)
    gz = np.full(E.size, np.nan)
    if jobs > 1:
        with mp.get_context("fork").Pool(jobs) as pool:
            for i, s, x, z in pool.imap_unordered(_job, range(E.size), chunksize=8):
                score[i], cams[i], gz[i] = s, x, z
    else:
        for i in range(E.size):
            _, score[i], cams[i], gz[i] = _job(i)
    return {"east": es, "north": ns, "score": score.reshape(E.shape), "cams": cams.reshape(E.shape + (6,)),
            "ground": gz.reshape(E.shape)}


# --- one frame -------------------------------------------------------------------------------------

INF = 1e12
MARGIN = 0.10          # the uncertainty region: every eye whose score is within this fraction of the best
TRUNC_FRAC = 1 / 365.0  # the residual is truncated at this fraction of the picture's width (6 px at 2200)
# How far the true focal length may stand from the marked one, as fractions (shorter, longer). The 30 mm prime is
# not let shorter than its mark: the D7500 at 30 mm cannot see wider than 42.8 degrees across, and a crop only narrows
# it. A phone's "24 mm" and a zoom's "38 mm" are rounded both ways.
F_TOL = {"phone": (-0.03, 0.03), "prime": (0.0, 0.03), "zoom": (-0.05, 0.05)}


def content_photo(pid):
    for p in json.loads(CONTENT.read_text(encoding="utf-8"))["photos"]:
        if p["id"] == pid:
            return p
    raise SystemExit(f"{pid} is not in {CONTENT}")


def phone_fixes():
    """Every other Wyoming photograph that carries its own GPS (the phone's): where Jack certainly was, and when."""
    out = []
    for p in json.loads(CONTENT.read_text(encoding="utf-8"))["photos"]:
        loc = p.get("location", {})
        if p.get("trip") == "wyoming" and loc.get("source") == "exif" and p["id"] != FRAMES["gate"]["id"]:
            out.append({"id": p["id"], "title": p["title"], "lat": float(loc["lat"]), "lon": float(loc["lon"]),
                        "local": p["time"]["corrected_local"]})
    return out


def gate_position():
    p = content_photo(FRAMES["gate"]["id"])
    return float(p["location"]["lat"]), float(p["location"]["lon"])


def intrinsics(name, w, h):
    """The marked focal length in the rendition's pixels, the principal point, and how each is known."""
    lens = FRAMES[name]["lens"]
    crop = crop_from_full(name)
    if lens["kind"] == "phone":
        half = math.atan(43.2666 * 0.8 / 2.0 / lens["focal_35mm"])  # 4:3 frame, the 35 mm equivalent on the diagonal
        return {"f_nom": (w / 2.0) / math.tan(half), "cx": w / 2.0, "cy": h / 2.0, "tol": F_TOL["phone"], "crop": None,
                "f_basis": f"the phone's {lens['focal_35mm']:g} mm equivalent (on the diagonal of a 4:3 frame)",
                "pp_basis": "the picture's centre (a phone's full frame)"}
    f_full = lens["focal_mm"] / D7500_PITCH_MM
    tol = F_TOL["prime"] if lens["focal_mm"] == 30.0 else F_TOL["zoom"]
    if crop:
        return {"f_nom": f_full * crop["scale"], "cx": crop["principal_px"][0], "cy": crop["principal_px"][1],
                "tol": tol, "crop": crop,
                "f_basis": (f"{lens['focal_mm']:g} mm on the D7500 ({f_full:.0f} px across 5568) times the rendition's "
                            f"scale in the camera's full frame ({crop['scale']:.5f})"),
                "pp_basis": "the centre of the camera's full frame, carried into the rendition by the registration"}
    if "crop_of" not in lens:
        raise SystemExit(f"{name}: the camera's full frame {lens.get('full')}_camera.jpg is not in {CAMERA_FRAMES} "
                         "(pipeline/wyoming_sage.py's `camera_jpeg` writes them from the NEFs); without it the crop is unknown")
    # no full frame cached: the archive file's own width is taken as the crop's width on the sensor (an export at the
    # sensor's scale), which the skyline can check only loosely (see `focal_free_fit` in the record)
    scale = w / float(lens["crop_of"])
    return {"f_nom": f_full * scale, "cx": w / 2.0, "cy": h / 2.0, "tol": tol, "crop": None,
            "f_basis": (f"{lens['focal_mm']:g} mm on the D7500 ({f_full:.0f} px across 5568), the picture taken as a crop "
                        f"{lens['crop_of']} sensor pixels wide (the archive file's width; no camera frame is cached to "
                        "check the crop against)"),
            "pp_basis": "the picture's centre (the crop's place in the frame is unknown)"}


def _cached(scratch, key, fresh, make):
    path = Path(scratch) / "cache" / f"{key}.npz"
    if path.is_file() and not fresh:
        with np.load(path) as z:
            return {k: z[k] for k in z.files}
    r = make()
    path.parent.mkdir(parents=True, exist_ok=True)
    np.savez(path, **r)
    return r


def _key(name, tag, *parts):
    hh = hashlib.sha256(repr(parts).encode()).hexdigest()[:12]
    return f"{name}-{tag}-{hh}"


def region(grid, lat0, lon0, margin=MARGIN, also=None):
    """The eyes whose score is within `margin` of the best (and, where given, in the mask `also`): extent along its
    long and short axes, and where."""
    sc = grid["score"]
    best = float(np.nanmin(sc))
    m = sc <= best * (1.0 + margin)
    if also is not None:
        m &= also
    E, N = np.meshgrid(grid["east"], grid["north"])
    e, n = E[m], N[m]
    step = float(grid["east"][1] - grid["east"][0])
    if len(e) < 3:
        long_m, short_m, brg = step, step, 0.0
    else:
        xy = np.stack([e - e.mean(), n - n.mean()], axis=1)
        _w, v = np.linalg.eigh(np.cov(xy.T))
        major, minor = v[:, 1], v[:, 0]
        a, b = xy @ major, xy @ minor
        long_m, short_m = float(a.max() - a.min()) + step, float(b.max() - b.min()) + step
        brg = math.degrees(math.atan2(major[0], major[1])) % 180.0
    edge = bool(m[0, :].any() or m[-1, :].any() or m[:, 0].any() or m[:, -1].any())
    cells = [[float(a), float(b)] for a, b in zip(e, n)]
    return {"best": best, "threshold": best * (1.0 + margin), "cells": cells, "step_m": step, "count": int(m.sum()),
            "area_m2": float(m.sum()) * step * step, "long_m": long_m, "short_m": short_m, "long_axis_bearing_deg": brg,
            "touches_search_edge": edge,
            "ground_min_m": float(np.nanmin(grid["ground"][m])), "ground_max_m": float(np.nanmax(grid["ground"][m]))}


def argbest(grid):
    k = np.unravel_index(int(np.nanargmin(grid["score"])), grid["score"].shape)
    return float(grid["east"][k[1]]), float(grid["north"][k[0]]), float(grid["score"][k]), grid["cams"][k]


def initial_camera(pts, lat, lon, eye_m, sector, d_max, intr, w, h, canopy_m=0.0, free_f=False):
    """A first camera at a given eye: scan the sector for the heading, then fit heading, pitch, roll."""
    m = model_skyline(lat, lon, eye_m, sector, 0.04, "coarse", d_max, canopy_m)
    x0 = [0.0, 0.0, 0.0, intr["f_nom"], intr["cx"], intr["cy"]]
    half = math.degrees(math.atan(w / 2.0 / intr["f_nom"]))
    best = None
    for sc, hd, p in scan_heading(pts, m, x0, sector[0] + half * 0.6, sector[1] - half * 0.6, 0.25, keep=4):
        x = np.array([hd, p, 0.0, intr["f_nom"], intr["cx"], intr["cy"]])
        lo = [-INF, -60, -15, intr["f_nom"] * 0.6, 0, 0]
        hi = [INF, 60, 15, intr["f_nom"] * 2.5, w, h]
        x, e = fit_camera(pts, m, x, [1, 1, 0, 0, 0, 0], lo, hi)
        x, e = fit_camera(pts, m, x, [1, 1, 1, int(free_f), 0, 0], lo, hi)
        s = trunc_rms(e, w * TRUNC_FRAC)
        if best is None or s < best[0]:
            best = (s, x)
    if best is None:
        raise SystemExit("no heading in the sector puts the photograph's skyline inside the model's")
    return best[1], best[0]


# --- named summits ---------------------------------------------------------------------------------

SUMMITS_QUERY = """SELECT ?item ?itemLabel ?coord ?elev ?gnis WHERE {
  SERVICE wikibase:around { ?item wdt:P625 ?coord . bd:serviceParam wikibase:center "Point(%LON% %LAT%)"^^geo:wktLiteral .
    bd:serviceParam wikibase:radius "50" . }
  ?item wdt:P31/wdt:P279* wd:Q8502 .
  OPTIONAL { ?item wdt:P2044 ?elev . }
  OPTIONAL { ?item wdt:P590 ?gnis . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}"""


def fetch_summits(lat, lon):
    """Named mountains within 50 km of the gate, from Wikidata (network; CC0). Only run with --fetch-summits."""
    import re
    import urllib.parse
    import urllib.request

    q = SUMMITS_QUERY.replace("%LON%", f"{lon:.4f}").replace("%LAT%", f"{lat:.4f}")
    url = "https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"query": q})
    req = urllib.request.Request(url, headers={"User-Agent": terrain.USER_AGENT, "Accept": "application/sparql-results+json"})
    with urllib.request.urlopen(req, timeout=90) as r:
        rows = json.loads(r.read())["results"]["bindings"]
    out = {}
    for r in rows:
        qid = r["item"]["value"].rsplit("/", 1)[1]
        m = re.match(r"Point\(([-\d.]+) ([-\d.]+)\)", r["coord"]["value"])
        name = r["itemLabel"]["value"]
        if not m or name == qid:
            continue
        out[qid] = {"qid": qid, "name": name.replace(" (Wyoming)", ""), "lat": float(m.group(2)), "lon": float(m.group(1)),
                    "gnis_id": r.get("gnis", {}).get("value")}
    return {"source": "Wikidata (CC0): mountains within 50 km of the gate, coordinates P625, GNIS id P590",
            "query": q, "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "items": sorted(out.values(), key=lambda s: s["qid"])}


def summit_table(extra):
    """The range record's peaks (their DEM summits already found) and, further off, Wikidata's named mountains."""
    rec = json.loads(RANGE_JSON.read_text(encoding="utf-8"))
    table = {q["qid"]: {"qid": q["qid"], "name": q["name"], "lat": q["lat"], "lon": q["lon"], "dem_m": q["dem_m"],
                        "source": "the range record (_wyoming-range.json): Wikidata's summit, moved to the DEM's highest cell"}
             for q in rec["peaks"]}
    g = land()
    mx, my = terrain.metres_per_degree(43.8)
    for s in (extra or {}).get("items", []):
        if s["qid"] in table:
            continue
        r, c = g.rc(s["lat"], s["lon"])
        rr, cc, k = int(round(r)), int(round(c)), 32
        if rr - k < 0 or cc - k < 0 or rr + k >= g.h or cc + k >= g.w:
            continue
        win = g.z[rr - k:rr + k + 1, cc - k:cc + k + 1]
        yy, xx = np.mgrid[-k:k + 1, -k:k + 1]
        dm = np.hypot(xx * g.dlon * mx, yy * g.dlat * my)
        cand = np.where(dm <= 300.0, win, -1e9)  # GNIS coordinates are coarser than Wikidata's own for the Tetons
        iy, ix = np.unravel_index(int(np.argmax(cand)), cand.shape)
        table[s["qid"]] = {"qid": s["qid"], "name": s["name"], "lat": float(g.lat0 - (rr - k + iy) * g.dlat),
                           "lon": float(g.lon0 + (cc - k + ix) * g.dlon), "dem_m": float(win[iy, ix]),
                           "source": "Wikidata's coordinate, moved to the DEM's highest cell within 300 m"}
    return table


def seen_summits(table, lat, lon, eye, x, w, h, model, pts, canopy_m=0.0):
    """Each named summit the picture holds and the eye can see: where the camera puts it, and the photograph's own
    skyline in that column where it is clear."""
    out = []
    for s in table.values():
        dist = wr.sk._distance(lat, lon, s["lat"], s["lon"])
        if dist < 300 or dist > 90000:
            continue
        brg = bearing_to(lat, lon, s["lat"], s["lon"])
        ang = float(wr.angle_deg(s["dem_m"], eye, dist))
        u, v, front = dir_to_pix(x, np.array([brg]), np.array([ang]))
        if not front[0] or not (0 <= u[0] < w and 0 <= v[0] < h):
            continue
        d = steps("fine", max(dist - 60.0, 100.0))
        A, _ = profile(lat, lon, eye - ground_m(lat, lon), np.array([brg]), d, canopy_m)
        before = float(A.max()) if len(d) else -90.0
        if ang < before - 0.03:
            continue  # hidden by nearer ground
        sky, _ = model.at(np.array([brg]))
        on = bool(np.isfinite(sky[0]) and ang >= sky[0] - 0.05)
        near = pts[np.abs(pts[:, 0] - u[0]) <= 2.0]
        out.append({"name": s["name"], "qid": s["qid"], "lat": round(s["lat"], 6), "lon": round(s["lon"], 6),
                    "dem_m": round(s["dem_m"], 1), "bearing_deg": round(brg, 3), "distance_km": round(dist / 1000, 2),
                    "angle_deg": round(ang, 3), "pixel": [round(float(u[0]), 1), round(float(v[0]), 1)],
                    "on_skyline": on,
                    "photo_skyline_v": round(float(np.median(near[:, 1])), 1) if len(near) else None})
    out.sort(key=lambda q: q["pixel"][0])
    return out


# --- overlays --------------------------------------------------------------------------------------

SKY_RGB = (255, 0, 0)       # the model's skyline
RIDGE_RGB = (255, 0, 255)   # the nearer crests the model predicts


def draw_model(im, lat, lon, eye_m, x, d_max, canopy_m=0.0, river=None):
    """The photograph with the model's skyline and nearer crests, one pixel wide. Returns the image and the crest points."""
    h, w = im.shape[:2]
    vis = im.copy()
    # the bearings the picture holds, at a third of a pixel
    az, _ = pix_to_dir(x, np.array([0.0, w / 2.0, w - 1.0, 0.0, w - 1.0]), np.array([h / 2.0, h / 2.0, h / 2.0, 0.0, 0.0]))
    rel = (az - x[0] + 180.0) % 360.0 - 180.0
    step = math.degrees(1.0 / x[3]) / 3.0
    b = np.arange(x[0] + rel.min() - 1.0, x[0] + rel.max() + 1.0, step)
    rb, ra, rd, rs, _eye = ridgelines(lat, lon, eye_m, b, d_max, canopy_m)
    u, v, front = dir_to_pix(x, rb, ra)
    ok = front & (u >= 0) & (u <= w - 1) & (v >= 0) & (v <= h - 1)
    ui, vi = np.round(u).astype(int), np.round(v).astype(int)
    near = ok & ~rs
    vis[vi[near], ui[near]] = RIDGE_RGB
    # the skyline as a joined line (it is a function of bearing)
    order = np.argsort(rb[rs], kind="stable")
    su, sv, sok = u[rs][order], v[rs][order], ok[rs][order]
    canvas = np.ascontiguousarray(vis)
    for i in range(len(su) - 1):
        if sok[i] and sok[i + 1]:
            cv2.line(canvas, (int(round(su[i])), int(round(sv[i]))), (int(round(su[i + 1])), int(round(sv[i + 1]))),
                     SKY_RGB, 1, cv2.LINE_8)
    return canvas


def label_summits(canvas, seen, size=None):
    im = Image.fromarray(canvas)
    d = ImageDraw.Draw(im)
    w, h = im.size
    font = ImageFont.truetype(FONT, size or max(13, w // 150))
    last_x = -1e9
    row = 0
    for s in seen:
        u, v = s["pixel"]
        row = (row + 1) % 3 if u - last_x < w / 9 else 0
        last_x = u
        top = max(4, v - h * 0.06 - row * (font.size + 4))
        d.line([(u, v - 3), (u, top + font.size + 2)], fill=(255, 255, 255), width=1)
        tw = d.textlength(s["name"], font=font)
        tx = min(max(2, u - tw / 2), w - tw - 2)
        d.rectangle([tx - 2, top - 1, tx + tw + 2, top + font.size + 2], fill=(0, 0, 0))
        d.text((tx, top), s["name"], fill=(255, 255, 255), font=font)
    return np.asarray(im)


def write_overlays(name, scratch, im, canvas, seen, pts):
    out = Path(scratch) / "overlays"
    out.mkdir(parents=True, exist_ok=True)
    h, w = im.shape[:2]
    Image.fromarray(canvas).save(out / f"{name}-model.png")
    Image.fromarray(label_summits(canvas, seen)).save(out / f"{name}-model-named.jpg", quality=93)
    # 1:1 crops along the skyline (lossless), each beside the same crop of the photograph alone
    if len(pts):
        y_mid = int(np.median(pts[:, 1]))
        y_lo, y_hi = int(np.percentile(pts[:, 1], 1)), int(np.percentile(pts[:, 1], 99))
    else:
        y_mid, y_lo, y_hi = h // 3, h // 6, h // 2
    ch = int(min(h, max(420, (y_hi - y_lo) + 260)))
    y0 = int(min(max(0, (y_lo + y_hi) // 2 - ch // 2), h - ch))
    cw = 1400
    n = max(1, int(math.ceil(w / cw)))
    paths = []
    for i in range(n):
        x0 = int(round(i * (w - cw) / max(1, n - 1))) if n > 1 else 0
        x1 = min(w, x0 + cw)
        pair = np.vstack([canvas[y0:y0 + ch, x0:x1], np.full((6, x1 - x0, 3), 255, np.uint8), im[y0:y0 + ch, x0:x1]])
        p = out / f"{name}-crop-{i + 1}of{n}.png"
        Image.fromarray(pair).save(p)
        paths.append(str(p))
    # the photograph's own skyline points, for checking the extraction (not the model)
    dbg = im.copy()
    for (px, py) in pts:
        dbg[int(py), int(px)] = (255, 255, 0)
    Image.fromarray(dbg[y0:y0 + ch]).save(out / f"{name}-photo-skyline.png")
    return paths


# --- the sheet for Jack: where.jpg -----------------------------------------------------------------

COLOURS = {"gate": (20, 20, 20), "rays": (230, 159, 0), "cover": (213, 94, 0), "riders": (0, 114, 178), "two": (0, 158, 115),
           # 11 August on the flat in purples, 9 August's afternoon ride in blues and teals, the river in brown
           "flat": (120, 40, 160), "moran": (170, 80, 200), "treeline": (90, 60, 130), "trail": (200, 120, 220),
           "small": (20, 60, 160), "four": (60, 130, 220), "back": (0, 120, 120), "dust": (40, 180, 200),
           "river": (140, 90, 40)}


def hillshade(z, dx, dy, az=315.0, alt=45.0):
    p = np.pad(z, 1, mode="edge")
    dzdx = ((p[:-2, 2:] + 2 * p[1:-1, 2:] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[1:-1, :-2] + p[2:, :-2])) / (8 * dx)
    dzdy = ((p[:-2, :-2] + 2 * p[:-2, 1:-1] + p[:-2, 2:]) - (p[2:, :-2] + 2 * p[2:, 1:-1] + p[2:, 2:])) / (8 * dy)
    a, e = math.radians(az), math.radians(alt)
    lx, ly, lz = math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)
    n = np.sqrt(1 + dzdx ** 2 + dzdy ** 2)
    return np.clip((-dzdx * lx - dzdy * ly + lz) / n, 0, 1)


def _place(d, anchor, text, font, taken, avoid, bounds):
    """A label near its anchor, clear of the labels already placed and of every dot; returns its box."""
    tw, th = d.textlength(text, font=font), font.size + 6
    ax, ay = anchor
    tries = [(16, -th / 2), (-tw - 16, -th / 2), (-tw / 2, -th - 16), (-tw / 2, 16), (30, -th - 26), (30, 26),
             (-tw - 30, -th - 26), (-tw - 30, 26), (60, -th - 60), (-tw - 60, 60), (60, 60), (-tw - 60, -th - 60),
             (-tw / 2, -th - 90), (-tw / 2, 90)]
    for dx, dy in tries:
        x0 = min(max(bounds[0] + 4, ax + dx), bounds[2] - tw - 6)
        y0 = min(max(bounds[1] + 4, ay + dy), bounds[3] - th - 4)
        if abs(x0 - (ax + dx)) > 2 or abs(y0 - (ay + dy)) > 2:
            continue  # it would have to be pushed back over its own anchor
        box = (x0 - 4, y0 - 2, x0 + tw + 4, y0 + th)
        if any(box[0] < t[2] and t[0] < box[2] and box[1] < t[3] and t[1] < box[3] for t in taken):
            continue
        if any(box[0] - 12 < px < box[2] + 12 and box[1] - 12 < py < box[3] + 12 for px, py in avoid if (px, py) != anchor):
            continue
        return box
    return (ax + 16, ay + 16, ax + 16 + tw + 8, ay + 16 + th)


def _map_panel(extent, size, poses, gate, titles, fixes, wedge_m, fonts, labels=True):
    """One map: hillshade, the DEM's level water, each frame's region, wedge and dot, and (optionally) labels."""
    lat0, lon0 = gate
    e0, e1, n0, n1 = extent
    MW, MH = size
    mpp = (e1 - e0) / MW
    g = land()
    south, west = offset(lat0, lon0, e0, n0)
    north, east = offset(lat0, lon0, e1, n1)
    yy = np.linspace(north, south, MH)[:, None] * np.ones((1, MW))
    xx = np.ones((MH, 1)) * np.linspace(west, east, MW)[None, :]
    z = g.sample(g.z, yy, xx).astype(np.float64)
    tone = 0.30 + 0.70 * hillshade(z, mpp, mpp)
    zn = np.clip((z - np.percentile(z, 2)) / max(1.0, np.percentile(z, 98) - np.percentile(z, 2)), 0, 1)
    low, high = np.array([226, 224, 208.0]), np.array([196, 204, 190.0])
    base = (low[None, None, :] * (1 - zn[..., None]) + high[None, None, :] * zn[..., None]) * tone[..., None]
    im = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8)).convert("RGBA")
    over = Image.new("RGBA", im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(over)
    f_s, f_m = fonts

    def xy(e, n):
        return (e - e0) / mpp, (n1 - n) / mpp

    # water: the DEM's level ground, in patches of 6000 m2 or more
    gy, gx = np.gradient(z, mpp)
    flat = (np.hypot(gx, gy) < 0.002).astype(np.uint8)
    _n, cc, st, cen = cv2.connectedComponentsWithStats(flat, connectivity=8)
    bigs = 1 + np.nonzero(st[1:, cv2.CC_STAT_AREA] * mpp * mpp >= 6000.0)[0]
    big = np.isin(cc, bigs)
    over.paste((40, 110, 200, 255), (0, 0), Image.fromarray((cv2.dilate(big.astype(np.uint8), np.ones((3, 3), np.uint8)) * 255)))
    for name in ORDER:
        p = poses[name]
        col = COLOURS[name]
        e, n = enu(lat0, lon0, p["lat"], p["lon"])
        step = p.get("_cell_step", 0.0)
        for ce, cn in p.get("_cells", []):
            a, b = xy(ce - step / 2, cn + step / 2), xy(ce + step / 2, cn - step / 2)
            d.rectangle([a[0], a[1], b[0], b[1]], fill=col + (105,))
        for ce, cn in p.get("_alt", []):
            a, b = xy(ce - step / 2, cn + step / 2), xy(ce + step / 2, cn - step / 2)
            d.rectangle([a[0], a[1], b[0], b[1]], outline=col + (255,), width=1)
        hd, hf = p["heading_deg"], p["hfov_deg"]
        cx, cy = xy(e, n)
        L = wedge_m / mpp
        arc = [(cx, cy)] + [(cx + L * math.sin(math.radians(a)), cy - L * math.cos(math.radians(a)))
                            for a in np.linspace(hd - hf / 2, hd + hf / 2, 24)]
        d.polygon(arc, fill=col + (45,), outline=col + (255,))
    dots = []
    for name in ORDER:
        p = poses[name]
        col = COLOURS[name]
        cx, cy = xy(*enu(lat0, lon0, p["lat"], p["lon"]))
        dots.append((cx, cy))
        if name == "gate":
            d.rectangle([cx - 8, cy - 8, cx + 8, cy + 8], fill=(255, 255, 255, 255), outline=(0, 0, 0, 255), width=3)
        else:
            d.ellipse([cx - 8, cy - 8, cx + 8, cy + 8], fill=col + (255,), outline=(255, 255, 255, 255), width=2)
    fix_pts = []
    for f in fixes:
        fx, fy = xy(*enu(lat0, lon0, f["lat"], f["lon"]))
        fix_pts.append((fx, fy))
        d.polygon([(fx, fy - 10), (fx - 9, fy + 7), (fx + 9, fy + 7)], fill=(255, 255, 255, 255), outline=(0, 0, 0, 255))
    im = Image.alpha_composite(im, over).convert("RGB")
    if not labels:
        return im, xy, mpp
    d = ImageDraw.Draw(im)
    taken, bounds = [], (0, 0, MW, MH)
    inside = lambda q: 0 <= q[0] < MW and 0 <= q[1] < MH
    for name, anchor in zip(ORDER, dots):
        if not inside(anchor):
            continue
        text = ("The ranch gate: " if name == "gate" else "") + titles[name]
        box = _place(d, anchor, text, f_m, taken, dots + fix_pts, bounds)
        taken.append(box)
        mid = (min(max(anchor[0], box[0]), box[2]), min(max(anchor[1], box[1]), box[3]))
        d.line([anchor, mid], fill=COLOURS[name], width=2)
        d.rectangle(box, fill=(255, 255, 255))
        d.text((box[0] + 4, box[1] + 2), text, fill=COLOURS[name], font=f_m)
    for f, anchor in zip(fixes, fix_pts):
        if not inside(anchor):
            continue
        when = datetime.fromisoformat(f["local"])
        text = f"Phone GPS, {when.strftime('%-d %b, %-I:%M %p')}: {f['title']}"
        box = _place(d, anchor, text, f_s, taken, dots + fix_pts, bounds)
        taken.append(box)
        d.rectangle(box, fill=(255, 255, 255))
        d.text((box[0] + 4, box[1] + 2), text, fill=(0, 0, 0), font=f_s)
    if len(bigs):  # name the river at its largest patch
        k = bigs[int(np.argmax(st[bigs, cv2.CC_STAT_AREA]))]
        box = _place(d, (float(cen[k][0]), float(cen[k][1]) + 30.0), "Snake River", f_m, taken, dots + fix_pts, bounds)
        taken.append(box)
        d.rectangle(box, fill=(255, 255, 255))
        d.text((box[0] + 4, box[1] + 2), "Snake River", fill=(30, 80, 170), font=f_m)
    km = 1000.0 / mpp
    unit, word = (km, "1 km") if km < MW / 3 else (km / 5, "200 m")
    d.rectangle([30, MH - 46, 30 + unit, MH - 38], fill=(0, 0, 0))
    d.text((30, MH - 34), word, fill=(0, 0, 0), font=f_m)
    return im, xy, mpp


def where_sheet(scratch, poses, gate, titles, fixes=()):
    """The sheet for Jack: the country round the ranch with every solved spot, and the hill enlarged."""
    lat0, lon0 = gate
    pts = [(0.0, 0.0)] + [enu(lat0, lon0, f["lat"], f["lon"]) for f in fixes]
    for name in ORDER:
        p = poses[name]
        pts.append(enu(lat0, lon0, p["lat"], p["lon"]))
        pts += [tuple(c) for c in list(p.get("_cells", [])) + list(p.get("_alt", []))]
    pts = np.array(pts)
    pad = 1500.0
    e0, e1 = min(pts[:, 0].min() - pad, -5200.0), pts[:, 0].max() + pad  # westward far enough to hold the river
    n0, n1 = pts[:, 1].min() - pad, pts[:, 1].max() + pad
    MW, MH = 1750, 1500
    if (e1 - e0) / (n1 - n0) < MW / MH:
        grow = (n1 - n0) * MW / MH - (e1 - e0)
        e0, e1 = e0 - grow / 2, e1 + grow / 2
    else:
        grow = (e1 - e0) * MH / MW - (n1 - n0)
        n0, n1 = n0 - grow / 2, n1 + grow / 2
    f_s, f_m, f_b = ImageFont.truetype(FONT, 20), ImageFont.truetype(FONT, 24), ImageFont.truetype(FONT, 30)
    panel, xy, mpp = _map_panel((e0, e1, n0, n1), (MW, MH), poses, gate, titles, fixes, 1500.0, (f_s, f_m))
    # the hill enlarged: the frames taken off the valley floor, whose spots stand too close to tell apart above
    hill = [n for n in ORDER if poses[n].get("_hill")]
    inset_box = None
    if hill:
        hp = []
        for n in hill:
            hp.append(enu(lat0, lon0, poses[n]["lat"], poses[n]["lon"]))
            hp += [tuple(c) for c in list(poses[n].get("_cells", [])) + list(poses[n].get("_alt", []))]
        hp = np.array(hp)
        IW, IH = 760, 560
        ce, cn = (hp[:, 0].min() + hp[:, 0].max()) / 2, (hp[:, 1].min() + hp[:, 1].max()) / 2
        half_e = max(450.0, (hp[:, 0].max() - hp[:, 0].min()) / 2 + 250.0)
        half_n = half_e * IH / IW
        if half_n < (hp[:, 1].max() - hp[:, 1].min()) / 2 + 200.0:
            half_n = (hp[:, 1].max() - hp[:, 1].min()) / 2 + 200.0
            half_e = half_n * IW / IH
        ext = (ce - half_e, ce + half_e, cn - half_n, cn + half_n)
        inset, _xy, _m = _map_panel(ext, (IW, IH), poses, gate, titles, fixes, 300.0, (f_s, f_m))
        ix, iy = 14, MH - IH - 70
        d = ImageDraw.Draw(panel)
        a, b = xy(ext[0], ext[3]), xy(ext[1], ext[2])
        d.rectangle([a[0], a[1], b[0], b[1]], outline=(0, 0, 0), width=2)
        panel.paste(inset, (ix, iy))
        d.rectangle([ix, iy, ix + IW, iy + IH], outline=(0, 0, 0), width=3)
        d.rectangle([ix, iy - 30, ix + 330, iy], fill=(0, 0, 0))
        d.text((ix + 8, iy - 28), "The hill, enlarged (wedges 300 m)", fill=(255, 255, 255), font=f_s)
        d.line([(a[0], b[1]), (ix + IW, iy)], fill=(0, 0, 0), width=1)
    sheet = Image.new("RGB", (MW + 650, MH + 130), (255, 255, 255))
    sheet.paste(panel, (0, 0))
    d = ImageDraw.Draw(sheet)
    d.line([(MW - 50, 110), (MW - 50, 40)], fill=(0, 0, 0), width=4)
    d.polygon([(MW - 50, 26), (MW - 62, 54), (MW - 38, 54)], fill=(0, 0, 0))
    d.text((MW - 58, 114), "N", fill=(0, 0, 0), font=f_m)
    ty, th_w = 10, 600
    ncol = 1 if len(ORDER) <= 5 else 2  # more than five frames: two columns of smaller thumbnails
    nrow = -(-len(ORDER) // ncol)
    cw = (th_w - 10 * (ncol - 1)) // ncol
    t_h = int((MH - 20 - nrow * 46) / nrow)
    for k, name in enumerate(ORDER):
        im = Image.fromarray(rendition(name))
        im.thumbnail((cw, t_h))
        tx = MW + 25 + (k % ncol) * (cw + 10)
        ty = 10 + (k // ncol) * (t_h + 46)
        sheet.paste(im, (tx, ty))
        d.rectangle([tx, ty + im.height + 4, tx + 26, ty + im.height + 30], fill=COLOURS[name])
        f_t = f_m if ncol == 1 else f_s
        title = titles[name] if d.textlength(titles[name], font=f_t) <= cw - 34 else titles[name][:28] + "..."
        d.text((tx + 34, ty + im.height + 4), title, fill=(0, 0, 0), font=f_t)
    y = MH + 12
    d.text((20, y), "Where each photograph was taken, as solved from its skyline against the USGS 10 m elevation model.",
           fill=(0, 0, 0), font=f_b)
    d.text((20, y + 40), "Dot: the best fit.  Wedge: the picture's field of view (drawn 1.5 km long).  Tinted squares: "
           "every spot that fits nearly as well (the uncertainty).  Square and triangle: where the phone's GPS put him.",
           fill=(0, 0, 0), font=f_s)
    alt = any(poses[n].get("_alt") for n in ORDER)
    d.text((20, y + 68), ("Outlined squares: fit as well, but ruled out by the next frame on the card.  " if alt else "")
           + "Blue: water (the elevation model's own level ground).  Is each dot where you stood? If not, where?",
           fill=(0, 0, 0), font=f_s)
    out = Path(scratch) / "where.jpg"
    sheet.save(out, quality=92)
    return out, {"east_m": [e0, e1], "north_m": [n0, n1], "metres_per_pixel": mpp}


# --- solving ---------------------------------------------------------------------------------------


def residual_stats(e, x, trunc):
    deg = math.degrees(1.0 / x[3])
    inl = np.abs(e) <= trunc
    rms = float(np.sqrt(np.mean(e * e)))
    return {"columns": int(len(e)), "rms_px": round(rms, 2), "rms_deg": round(rms * deg, 4),
            "median_abs_px": round(float(np.median(np.abs(e))), 2),
            "median_abs_deg": round(float(np.median(np.abs(e))) * deg, 4),
            "truncated_rms_px": round(trunc_rms(e, trunc), 2), "truncated_at_px": round(trunc, 1),
            "within_truncation": round(float(inl.mean()), 3),
            "what": ("distance normal to the model's skyline at each clear column of the photograph's far skyline, in "
                     "pixels of the solved image; degrees are pixels times the angle of one pixel at the principal point")}


def f_bounds(intr, tag):
    fn = intr["f_nom"]
    if tag == "nominal":
        return fn, fn, [1, 1, 1, 0, 0, 0]
    if tag == "lens":  # held at the focal length the rays frame solved to (the same 30 mm lens): see `rays_lens`
        return fn * intr["lens_ratio"], fn * intr["lens_ratio"], [1, 1, 1, 0, 0, 0]
    if tag == "band":
        return fn * (1 + intr["tol"][0]), fn * (1 + intr["tol"][1]), [1, 1, 1, 1, 0, 0]
    return fn, fn * 1.6, [1, 1, 1, 1, 0, 0]  # "free": no shorter than the lens allows


def search_maps(name, scratch, fresh, jobs, pts, intr, w, h, lat0, lon0, x0, box, tags, canopy_m=0.0, sector=None,
                coarse_step=250.0, fine_step=50.0, widen=0.35, near=False):
    """Coarse then fine grids (metres east and north of lat0, lon0) for each way the focal length is held."""
    c = FRAMES[name]
    sector = sector or c["sector"]
    T = w * TRUNC_FRAC
    out = {}
    for tag in tags:
        flo, fhi, free = f_bounds(intr, tag)
        lo, hi = [-INF, -60, -15, flo, 0, 0], [INF, 60, 15, fhi, w, h]
        xs = np.array(x0, dtype=np.float64)
        xs[3] = min(max(xs[3], flo), fhi)
        far = wr.dest(lat0, lon0, xs[0], 22000.0)
        far = (float(far[0]), float(far[1]))
        args = dict(eye_m=c["eye_m"], pts=pts, free=free, lo=lo, hi=hi, sector=sector, d_max=c["d_max"], trunc=T,
                    canopy_m=canopy_m)
        t = time.time()
        # a skyline of near ridges turns with the eye: no far point to carry the heading, a wide scan instead
        # (the whole compass is scanned at every coarse eye)
        if near:
            args["sector"] = (0.0, 360.0)
            xs[0] = 180.0
        wide = dict(far_point=None, scan=180.0, scan_step=0.5, bstep=0.06, kind="mid") if near else dict(
            far_point=far, scan=4.0, bstep=0.04, kind="coarse")
        coarse = _cached(scratch, _key(name, f"coarse-{tag}", box, coarse_step, canopy_m, args["sector"], len(pts), flo, fhi),
                         fresh, lambda: grid_search(lat0, lon0, box["east"], box["north"], coarse_step, jobs=jobs,
                                                    x_start=xs, **wide, **args))
        ce, cn, cs, cx = argbest(coarse)
        log(f"  {name} {tag}: coarse best {cs:.2f} px at {ce:+.0f} E {cn:+.0f} N ({time.time() - t:.0f} s)")
        # the fine window: round every coarse cell near the best
        close = coarse["score"] <= cs * (1 + widen)
        E, N = np.meshgrid(coarse["east"], coarse["north"])
        padm = 1.2 * coarse_step
        fe = (max(box["east"][0], E[close].min() - padm), min(box["east"][1], E[close].max() + padm))
        fn_ = (max(box["north"][0], N[close].min() - padm), min(box["north"][1], N[close].max() + padm))
        step = fine_step
        while ((fe[1] - fe[0]) / step + 1) * ((fn_[1] - fn_[0]) / step + 1) > 3200:
            step *= 2
        blat, blon = offset(lat0, lon0, ce, cn)
        far2 = wr.dest(blat, blon, cx[0], 22000.0)
        far2 = (float(far2[0]), float(far2[1]))
        t = time.time()
        if near:
            args["sector"] = (float(cx[0]) - 45.0, float(cx[0]) + 45.0)
        tight = dict(far_point=None, scan=6.0, scan_step=0.2) if near else dict(far_point=far2, scan=1.5)
        fine = _cached(scratch, _key(name, f"fine-{tag}", fe, fn_, step, canopy_m, args["sector"], len(pts), flo, fhi), fresh,
                       lambda: grid_search(lat0, lon0, fe, fn_, step, jobs=jobs, x_start=cx, bstep=0.03, kind="mid",
                                           **tight, **args))
        be, bn, bs, bx = argbest(fine)
        log(f"  {name} {tag}: fine best {bs:.2f} px at {be:+.0f} E {bn:+.0f} N, step {step:.0f} m, "
            f"{fine['score'].size} eyes ({time.time() - t:.0f} s)")
        out[tag] = {"coarse": coarse, "fine": fine}
    return out


def final_fit(name, pts, lat, lon, x_start, intr, w, h, free, flo, fhi, canopy_m=0.0, sector=None):
    """The camera at the chosen eye, against the model at its finest."""
    c = FRAMES[name]
    m = model_skyline(lat, lon, c["eye_m"], sector or c["sector"], 0.01, "fine", c["d_max"], canopy_m)
    lo, hi = [-INF, -60, -15, flo, 0, 0], [INF, 60, 15, fhi, w, h]
    x = np.array(x_start, dtype=np.float64)
    x[3] = min(max(x[3], flo), fhi)
    x, e = fit_camera(pts, m, x, [1, 1, 0, 0, 0, 0], lo, hi)
    x, e = fit_camera(pts, m, x, free, lo, hi)
    return x, e, m


def distortion_check(pts, m, x, w):
    """Would a radial term help? The camera fitted again at the same eye with k1 free (heading, pitch and roll with
    it, the focal length held). A check, not part of the pose: the pose stays a pinhole."""
    T = w * TRUNC_FRAC
    x7 = np.append(np.array(x, dtype=np.float64), 0.0)
    lo = [-INF, -60, -15, x7[3], 0, 0, -0.25]
    hi = [INF, 60, 15, x7[3], 1e9, 1e9, 0.25]
    xk, ek = fit_camera(pts, m, x7, [1, 1, 1, 0, 0, 0, 1], lo, hi)
    e0 = residuals(x, pts, m)
    edge = float(xk[6]) * (w / 2.0 / x7[3]) ** 2
    return {"what": ("the same eye and focal length with one radial term let go: the pinhole point the lens lands at "
                     "(a, b) is (a, b)(1 + k1 r^2), a and b in focal lengths from the principal point, k1 > 0 barrel. Not "
                     "applied to the pose above. Where it is large and lowers the residual, the photograph sits inside "
                     "the pinhole's prediction toward the frame's edges by about `edge_px`"),
            "k1": round(float(xk[6]), 3), "edge_px": round(edge * w / 2.0, 1), "edge_percent": round(edge * 100.0, 2),
            "truncated_rms_px_without": round(trunc_rms(e0, T), 2), "truncated_rms_px_with": round(trunc_rms(ek, T), 2),
            "median_abs_px_without": round(float(np.median(np.abs(e0))), 2),
            "median_abs_px_with": round(float(np.median(np.abs(ek))), 2),
            "heading_with_deg": round(float(xk[0]) % 360.0, 3), "pitch_with_deg": round(float(xk[1]), 3),
            "roll_with_deg": round(float(xk[2]), 3)}


def pose_record(name, lat, lon, x, e, m, intr, w, h, pts, gate):
    c = FRAMES[name]
    T = w * TRUNC_FRAC
    hf, vf = fov(x, w, h)
    caz, cel = pix_to_dir(x, np.array([w / 2.0]), np.array([h / 2.0]))
    e_m, n_m = enu(gate[0], gate[1], lat, lon)
    g = ground_m(lat, lon)
    return {
        "id": c["id"], "image": {"file": f"/photos/{c['id']}/{c['width']}.webp", "width": w, "height": h},
        "lat": round(lat, 6), "lon": round(lon, 6), "ground_m": round(g, 1), "eye_height_m": c["eye_m"],
        "eye_m": round(g + c["eye_m"], 1),
        "from_gate": {"east_m": round(e_m), "north_m": round(n_m), "distance_m": round(math.hypot(e_m, n_m)),
                      "bearing_deg": round(math.degrees(math.atan2(e_m, n_m)) % 360.0, 1),
                      "above_gate_m": round(g - ground_m(*gate), 1)},
        "heading_deg": round(float(x[0]) % 360.0, 3), "pitch_deg": round(float(x[1]), 3), "roll_deg": round(float(x[2]), 3),
        "hfov_deg": round(hf, 3), "vfov_deg": round(vf, 3), "focal_px": round(float(x[3]), 1),
        "principal_point_px": [round(float(x[4]), 1), round(float(x[5]), 1)],
        "picture_centre": {"heading_deg": round(float(caz[0]), 3), "pitch_deg": round(float(cel[0]), 3)},
        "focal_basis": intr["f_basis"], "principal_point_basis": intr["pp_basis"],
        "focal_over_marked": round(float(x[3]) / intr["f_nom"], 4),
        "residual": residual_stats(e, x, T),
        "skyline_columns": {"clear": int(len(pts)), "of": w,
                            "masked_by_hand": [{"from": a, "to": b, "why": why} for a, b, why in c["mask_cols"]]},
    }


def solve_gate(scratch, fresh, jobs):
    """The frame whose position is known: the camera there, and the method's check (its position searched blind)."""
    name = "gate"
    c = FRAMES[name]
    pts, _lab, im = photo_skyline(name)
    h, w = im.shape[:2]
    gate = gate_position()
    intr = intrinsics(name, w, h)
    x0, _s = initial_camera(pts, gate[0], gate[1], c["eye_m"], c["sector"], c["d_max"], intr, w, h, free_f=True)
    x, e, m = final_fit(name, pts, gate[0], gate[1], x0, intr, w, h, [1, 1, 1, 1, 0, 0], intr["f_nom"] * 0.9, intr["f_nom"] * 1.1)
    rec = pose_record(name, gate[0], gate[1], x, e, m, intr, w, h, pts, gate)
    rec["position"] = {"basis": "the phone's GPS in the photograph (content.json, source exif)", "uncertainty": None}
    # blind: as if the position were not known, started 2 km off, the focal length held as the other frames' is
    box = {"east": (-3000.0, 3000.0), "north": (-3000.0, 3000.0)}
    sl, so = offset(gate[0], gate[1], 1500.0, 1500.0)
    xb, _ = initial_camera(pts, sl, so, c["eye_m"], c["sector"], c["d_max"], intr, w, h)
    maps = search_maps(name, scratch, fresh, jobs, pts, intr, w, h, gate[0], gate[1], xb, box, ("nominal", "band"))
    val = {"what": ("the gate frame's position searched as the others' are, from a start 2.1 km off, and compared with "
                    "its GPS; `nominal` holds the focal length at the phone's marked 24 mm, `band` lets it move from "
                    f"{intr['tol'][0]:+.0%} to {intr['tol'][1]:+.0%} of it")}
    T = w * TRUNC_FRAC
    for tag in ("nominal", "band"):
        be, bn, bs, bx = argbest(maps[tag]["fine"])
        flo, fhi, free = f_bounds(intr, tag)
        xt, et, _m = solve_at(gate[0], gate[1], c["eye_m"], pts, x, free, [-INF, -60, -15, flo, 0, 0], [INF, 60, 15, fhi, w, h],
                              c["sector"], 0.03, "mid", c["d_max"], T)
        st = trunc_rms(et, T)
        R = region(maps[tag]["fine"], gate[0], gate[1])
        inside = any(abs(ce) <= R["step_m"] / 2 + 1e-6 and abs(cn) <= R["step_m"] / 2 + 1e-6 for ce, cn in R["cells"])
        val[tag] = {"best_east_m": be, "best_north_m": bn, "miss_m": round(math.hypot(be, bn)),
                    "miss_bearing_deg": round(math.degrees(math.atan2(be, bn)) % 360.0, 1), "best_score_px": round(bs, 3),
                    "score_at_gps_px": round(st, 3), "score_at_gps_over_best": round(st / bs, 3),
                    "focal_over_marked_at_best": round(float(bx[3]) / intr["f_nom"], 4),
                    "region_long_m": round(R["long_m"]), "region_short_m": round(R["short_m"]),
                    "region_long_axis_bearing_deg": round(R["long_axis_bearing_deg"], 1),
                    "region_holds_gps": bool(inside), "region_margin": MARGIN}
        log(f"  gate blind {tag}: best {be:+.0f} E {bn:+.0f} N ({val[tag]['miss_m']} m off), score {bs:.2f}; at the GPS "
            f"{st:.2f} ({st / bs:.3f} x best); region {R['long_m']:.0f} x {R['short_m']:.0f} m, holds GPS: {inside}")
    val["focal_fitted_at_gps_over_marked"] = rec["focal_over_marked"]
    return rec, val, dict(pts=pts, im=im, x=x, m=m, lat=gate[0], lon=gate[1], canopy=0.0, maps=maps)


def rays_lens():
    """The 30 mm lens's focal length as the rays frame solved it (over the marked one), from the record already written:
    of the five first frames the one whose eye is held along its line of sight by two more witnesses (the river and the
    next frame on the card), so its focal length is the best evidence of the lens's own."""
    if not OUT.is_file():
        return None
    for f in json.loads(OUT.read_text(encoding="utf-8")).get("frames", []):
        if f["slug"] == "rays":
            return float(f["focal_over_marked"])
    return None


def solve_far(name, scratch, fresh, jobs):
    """A frame whose far skyline is the range: position by search, the camera at the best eye."""
    c = FRAMES[name]
    pts, _lab, im = photo_skyline(name)
    h, w = im.shape[:2]
    gate = gate_position()
    intr = intrinsics(name, w, h)
    x0, s0 = initial_camera(pts, gate[0], gate[1], c["eye_m"], c["sector"], c["d_max"], intr, w, h, free_f=intr["tol"] is None)
    tags = ("nominal", "band") if intr["tol"] else ("free",)
    maps = search_maps(name, scratch, fresh, jobs, pts, intr, w, h, gate[0], gate[1], x0, c["search"], tags)
    lens_map = None
    if name in NEW and c["lens"].get("focal_mm") == 30.0 and rays_lens():
        # a witness along the line of sight, recorded and not used to choose: the same search with the focal length
        # held at the rays frame's (the method's eye stays the best with the focal length inside its tolerance)
        intr["lens_ratio"] = rays_lens()
        lens_map = search_maps(name, scratch, fresh, jobs, pts, intr, w, h, gate[0], gate[1], x0, c["search"], ("lens",))
    # the eye is the best with the focal length free inside its tolerance (a marked focal length is nominal: the gate
    # frame's phone is 1.6 % longer than its mark); the same search with the focal length held is recorded beside it
    pick = wide = tags[-1]
    be, bn, bs, bx = argbest(maps[pick]["fine"])
    flo = fhi = float(bx[3])
    free = [1, 1, 1, 0, 0, 0]
    also, river, water = None, None, None
    if name in WATER:
        # the skyline's near-ties, sorted by where each puts the river; the eye is the one that puts it best
        fine = maps[wide]["fine"]
        rows, pw = refine_by_water(name, fine, gate, _lab, im, w, h)
        ok = [r for r in rows if r[5] <= WATER[name]["max_px"]]
        ne, nn, _s, _x = argbest(maps["nominal"]["fine"])
        at_nominal = [r for r in rows if r[2] == ne and r[3] == nn]
        river = {"what": ("the reach of the Snake in the picture against the DEM's level water as each candidate eye would "
                          "see it: mean distance in pixels from the photograph's water to the nearest water the model "
                          "shows (60 when the model shows none there)"),
                 "box_px": list(WATER[name]["box"]), "box_why": WATER[name]["why"], "kept_under_px": WATER[name]["max_px"],
                 "skyline_near_ties": len(rows), "kept": len(ok),
                 "at_skyline_best_with_marked_focal": {"east_m": ne, "north_m": nn,
                                                       "river_px": round(at_nominal[0][5], 1) if at_nominal else None}}
        ride = solve_after(scratch, fresh, jobs, gate) if ok else None
        alt = []
        if ride:
            d_ride = [math.hypot(r[2] - ride["east_m"], r[3] - ride["north_m"]) for r in ok]
            near_ride = [r for r, d in zip(ok, d_ride) if d <= AFTER["within_m"]]
            ride["kept_within_m"] = AFTER["within_m"]
            ride["river_kept_within"] = len(near_ride)
            if near_ride:
                alt = [[round(r[2]), round(r[3])] for r, d in zip(ok, d_ride) if d > AFTER["within_m"]]
                ok = near_ride
            ride["set_aside"] = {
                "cells_east_north_m_from_gate": alt,
                "why": ("these eyes fit the skyline and the river as well, but stand further from the next frame's eye "
                        "than a horse walks in the minute or two between the two exposures")}
            river["ride"] = ride
            log(f"  {name}: the next frame on the card solves to {ride['east_m']:+.0f} E {ride['north_m']:+.0f} N "
                f"({ride['score_px']} px; elsewhere {ride['best_score_elsewhere_px']}); {len(near_ride)} river-kept eyes "
                f"within {AFTER['within_m']:.0f} m of it, {len(alt)} set aside")
        if ok:
            i, j, be, bn, _s, wd = ok[0]
            bx = fine["cams"][i, j]
            flo = fhi = float(bx[3])
            free = [1, 1, 1, 0, 0, 0]
            also = np.zeros(fine["score"].shape, bool)
            for r in ok:
                also[r[0], r[1]] = True
            river["at_chosen_eye_px"] = round(wd, 1)
            log(f"  {name}: {len(ok)} of {len(rows)} skyline near-ties put the river within {WATER[name]['max_px']:.0f} px; "
                f"best {wd:.1f} px at {be:+.0f} E {bn:+.0f} N (the skyline's own best with the marked focal length: "
                f"{river['at_skyline_best_with_marked_focal']['river_px']} px)")
    gc = None
    if c.get("ground"):
        # an eye on ground a horse stands on: of the skyline's fine grid, only eyes whose 10 m ground within
        # GROUND['within_m'] slopes no more than GROUND['slope_max_deg'] (the cover's thresholds); see `far_ground`
        be, bn, bx, also, g_margin, gc = far_ground(name, maps[wide]["fine"], gate, also)
        flo = fhi = float(bx[3])
        free = [1, 1, 1, 0, 0, 0]
    lat, lon = offset(gate[0], gate[1], be, bn)
    x, e, m = final_fit(name, pts, lat, lon, bx, intr, w, h, free, flo, fhi)
    rec = pose_record(name, lat, lon, x, e, m, intr, w, h, pts, gate)
    ratio = float(x[3]) / intr["f_nom"] - 1.0
    rec["focal_at_tolerance_edge"] = bool(min(abs(ratio - intr["tol"][0]), abs(ratio - intr["tol"][1])) < 0.002
                                          and abs(ratio) > 0.002)
    R = region(maps[wide]["fine"], gate[0], gate[1], margin=g_margin if gc else MARGIN, also=also)
    rec["position"] = {"basis": "solved from the skyline" + (", then the river's place in the picture" if river else ""),
                       "uncertainty": uncertainty_record(R, intr, wide, be, bn, {"river": river} if river else None)}
    if river:
        water, _d = model_water(gate, lat, lon, c["eye_m"], x, w, h, every=1)
        rec["position"]["uncertainty"]["camp"] = camp_check(gate, lat, lon, c["eye_m"], x)
    if "nominal" in maps:
        fe, fn2, fs, fx = argbest(maps["nominal"]["fine"])
        rec["position"]["uncertainty"]["with_focal_held_at_marked"] = {
            "best_east_m": fe, "best_north_m": fn2, "score_px": round(fs, 2),
            "from_chosen_eye_m": round(math.hypot(fe - be, fn2 - bn))}
    if lens_map:
        le, ln, ls, lx = argbest(lens_map["lens"]["fine"])
        rec["position"]["uncertainty"]["with_focal_of_the_rays_frame"] = {
            "what": ("the same search with the focal length held at the one the rays frame solved to (the same 30 mm lens; "
                     "that frame's eye is held along its line of sight by the river and the next frame on the card); "
                     "recorded, not used to choose"),
            "focal_over_marked": round(intr["lens_ratio"], 4), "best_east_m": le, "best_north_m": ln,
            "score_px": round(ls, 2), "from_chosen_eye_m": round(math.hypot(le - be, ln - bn)),
            "slope_deg": round(float(slope_at(gate, le, ln)), 1)}
    if gc:
        rec["position"]["basis"] += ", on ground a horse stands on"
        gc["slope_here_deg"] = round(float(slope_at(gate, be, bn)), 1)
        rec["ground_constraint"] = gc
    return rec, dict(pts=pts, im=im, x=x, m=m, lat=lat, lon=lon, canopy=0.0, maps=maps, region=R, water=water)


def far_ground(name, fine, gate, also=None):
    """The ground constraint for a frame whose skyline is the range: every eye of the skyline's fine grid is kept only
    where the 10 m ground within GROUND['within_m'] of it slopes no more than GROUND['slope_max_deg'] (a horse stands
    there); the eye is the best kept one. Nothing about the skyline fit changes. Returns the eye, its camera, the mask
    of kept cells for the region, and the record of what the constraint did."""
    G = GROUND
    E, N = np.meshgrid(fine["east"], fine["north"])
    sl = slope_within(gate, E.ravel(), N.ravel(), G["within_m"]).reshape(E.shape)
    gentle = sl <= G["slope_max_deg"]
    keep = gentle if also is None else (gentle & also)
    sc = fine["score"]
    best0 = float(np.nanmin(sc if also is None else np.where(also, sc, np.inf)))
    i0 = np.unravel_index(int(np.nanargmin(sc if also is None else np.where(also, sc, np.inf))), sc.shape)
    near = sc <= best0 * (1.0 + MARGIN)
    if not keep.any():
        raise SystemExit(f"{name}: no eye on the fine grid stands on ground of {G['slope_max_deg']:g} degrees or less")
    brow = None
    spec = FRAMES[name].get("brow")
    if spec:
        # the cover's second term: the near ground's brow the model shows from each gentle eye near the skyline's best,
        # through the camera fitted there, against the photograph's own (see `photo_brow`, `brow_fit`)
        im = rendition(name)
        h, w = im.shape[:2]
        bpx = photo_brow(im, spec)
        rows = []
        for i, j in zip(*np.nonzero(keep & (sc <= best0 * (1.0 + 3.0 * MARGIN)))):
            e, n = float(fine["east"][j]), float(fine["north"][i])
            la, lo_ = offset(gate[0], gate[1], e, n)
            x = fine["cams"][i, j]
            bf = brow_fit(la, lo_, FRAMES[name]["eye_m"], x, w, h, bpx, r_max=spec["r_max"])
            deg = bf["abs_px"] * math.degrees(1.0 / x[3])
            holds = bool(bf["in_view"] >= 0.8 and bf["dist_m"] >= G["brow_min_m"] and bf["fall_m"] > 0.0)
            total = ((float(sc[i, j]) - best0) / (MARGIN * best0)) ** 2 + (deg / G["brow_tol_deg"]) ** 2
            rows.append((total, not holds, i, j, e, n, deg, bf))
        rows.sort(key=lambda r: (r[1], r[0]))
        if not rows:
            raise SystemExit(f"{name}: no gentle eye within reach of the skyline's best to test the brow from")
        top = rows[0]
        k = (top[2], top[3])
        tie = [r for r in rows if not r[1] and r[0] <= top[0] + 1.0] or [top]
        brow = {"what": ("the photograph's near brow (where the near ground ends against what lies beyond, in columns "
                         f"{spec['cols'][0]} to {spec['cols'][1]}) against the model's from each gentle eye within "
                         f"{3 * MARGIN:.0%} of the skyline's best, through the camera fitted there; the eye is the one with "
                         "the least sum of two squares, as for the cover: its skyline score over the best in units of the "
                         f"margin, and its brow's median miss in units of {G['brow_tol_deg']:g} degree"),
                "photograph_brow": {"columns": int(len(bpx)), "of_width": w,
                                    "row_px_10_50_90": [round(float(v)) for v in np.percentile(bpx[:, 1], [10, 50, 90])]
                                    if len(bpx) else None},
                "eyes_tested": len(rows), "holding": sum(1 for r in rows if not r[1]),
                "chosen": {"brow_miss_deg": round(top[6], 2), "brow_row_less_photograph_px": round(top[7]["dv_px"]),
                           "brow_distance_m": round(top[7]["dist_m"]), "ground_falls_m": round(top[7]["fall_m"], 1),
                           "holds": not top[1]},
                "near_ties": [{"east_m": r[4], "north_m": r[5], "skyline_score_px": round(float(sc[r[2], r[3]]), 2),
                               "brow_miss_deg": round(r[6], 2), "brow_distance_m": round(r[7]["dist_m"])} for r in tie[:8]],
                "near_tie_spread_m": round(max(math.hypot(r[4] - top[4], r[5] - top[5]) for r in tie))}
        keep = np.zeros_like(keep)
        for r in tie:
            keep[r[2], r[3]] = True
    else:
        k = np.unravel_index(int(np.nanargmin(np.where(keep, sc, np.inf))), sc.shape)
    be, bn = float(fine["east"][k[1]]), float(fine["north"][k[0]])
    e0, n0 = float(fine["east"][i0[1]]), float(fine["north"][i0[0]])
    R0 = region(fine, gate[0], gate[1], also=also)
    gc = {"what": (f"the skyline's fine grid kept only where the 10 m ground within {G['within_m']:g} m of the eye slopes no "
                   f"more than {G['slope_max_deg']:g} degrees (the cover's thresholds: ground a horse stands on); the eye is "
                   "the best kept one and the region is the kept eyes within the margin of the skyline's own best. The "
                   "ground's posts are 10 m apart: this tells a flat or a crest from a face, nothing finer"),
          "slope_max_deg": G["slope_max_deg"], "within_m": G["within_m"],
          "skyline_best": {"east_m": e0, "north_m": n0, "score_px": round(best0, 3),
                           "slope_deg": round(float(slope_at(gate, e0, n0)), 1),
                           "steepest_within_deg": round(float(sl[i0]), 1)},
          "chosen_score_px": round(float(sc[k]), 3), "chosen_over_skyline_best": round(float(sc[k]) / best0, 3),
          "steepest_within_deg": round(float(sl[k]), 1), "moved_m": round(math.hypot(be - e0, bn - n0)),
          "region_eyes_before": int(near.sum() if also is None else (near & also).sum()),
          "region_eyes_kept": int((near & keep).sum()),
          "region_before": {"long_m": round(R0["long_m"]), "short_m": round(R0["short_m"]),
                            "long_axis_bearing_deg": round(R0["long_axis_bearing_deg"], 1)}}
    if brow:
        gc["brow"] = brow
        gc["what"] += "; then the near brow, as for the cover (see `brow`), and the region is the brow's near-ties"
    log(f"  {name}: ground: {gc['region_eyes_kept']} of {gc['region_eyes_before']} near-best eyes on gentle ground; "
        f"skyline best {e0:+.0f} E {n0:+.0f} N on {gc['skyline_best']['steepest_within_deg']} deg, chosen {be:+.0f} E "
        f"{bn:+.0f} N on {gc['steepest_within_deg']} deg ({gc['moved_m']} m, score x{gc['chosen_over_skyline_best']})")
    margin = MARGIN
    if brow:
        margin = float(np.nanmax(np.where(keep, sc, -np.inf))) / float(np.nanmin(sc)) - 1.0 + 1e-9
    elif not (near & keep).any():  # no gentle eye within the margin of the skyline's best: the region is the chosen eye's own
        margin = float(sc[k]) / float(np.nanmin(sc)) * (1.0 + MARGIN) - 1.0
        gc["forced"] = ("no eye on gentle ground is within the margin of the skyline's best; the region is every gentle eye "
                        "within the margin of the chosen one")
    return be, bn, fine["cams"][k], keep, margin, gc


def uncertainty_record(R, intr, tag, be, bn, extra=None):
    ce = np.array(R["cells"])
    far = float(np.hypot(ce[:, 0] - be, ce[:, 1] - bn).max()) if len(ce) else 0.0
    held = {"nominal": "the focal length held at the marked one",
            "band": (f"the focal length allowed from {intr['tol'][0]:+.0%} to {intr['tol'][1]:+.0%} of the marked one"
                     if intr["tol"] else ""),
            "free": "the focal length free (no shorter than the lens allows)"}[tag]
    out = {"what": (f"every eye on the fine grid whose truncated RMS is within {MARGIN:.0%} of the best, with {held}; the "
                    "margin is the one that holds the gate frame's GPS when that frame is searched blind (see validation)"),
           "margin": MARGIN, "best_score_px": round(R["best"], 3), "threshold_px": round(R["threshold"], 3),
           "long_m": round(R["long_m"]), "short_m": round(R["short_m"]),
           "long_axis_bearing_deg": round(R["long_axis_bearing_deg"], 1), "area_ha": round(R["area_m2"] / 1e4, 1),
           "furthest_from_best_m": round(far), "ground_min_m": round(R["ground_min_m"]), "ground_max_m": round(R["ground_max_m"]),
           "touches_search_edge": R["touches_search_edge"], "grid_step_m": R["step_m"],
           "cells_east_north_m_from_gate": [[round(a), round(b)] for a, b in R["cells"]]}
    if extra:
        out.update(extra)
    return out


def window_search(name, scratch, fresh, jobs, pts, intr, w, h, lat0, lon0, x_start, east, north, step, tag, canopy_m, sector):
    """One fine grid in a given window (for a second look at a solved frame with something changed)."""
    c = FRAMES[name]
    flo, fhi, free = f_bounds(intr, tag)
    xs = np.array(x_start, dtype=np.float64)
    xs[3] = min(max(xs[3], flo), fhi)
    return _cached(scratch, _key(name, f"window-{tag}", east, north, step, canopy_m, sector, len(pts), flo, fhi), fresh,
                   lambda: grid_search(lat0, lon0, east, north, step, jobs=jobs, x_start=xs, bstep=0.03, kind="mid",
                                       far_point=None, scan=6.0, scan_step=0.2, eye_m=c["eye_m"], pts=pts, free=free,
                                       lo=[-INF, -60, -15, flo, 0, 0], hi=[INF, 60, 15, fhi, w, h], sector=sector,
                                       d_max=c["d_max"], trunc=w * TRUNC_FRAC, canopy_m=canopy_m))


def solve_cover(scratch, fresh, jobs, start, canopy_m=15.0):
    """The cover: no range in it, a skyline of forested ridges a few kilometres off and one far cone. Every eye on a
    100 m grid 1.5 km round the start (the rays frame's eye, eight minutes earlier on the same ride) is tried against
    the whole compass, then a 25 m grid round the best. The ridges carry forest the bare-earth model lacks:
    `canopy_m` is added to the ground beyond 250 m and below the treeline, and the fine grid is run again without
    it and with 25 m, and with the focal length let go by its tolerance, to show what each moves."""
    name = "cover"
    c = FRAMES[name]
    pts, _lab, im = photo_skyline(name)
    h, w = im.shape[:2]
    gate = gate_position()
    intr = intrinsics(name, w, h)
    se, sn = enu(gate[0], gate[1], start[0], start[1])
    # a round box: the same whichever of the rays frame's near-ties was chosen
    se, sn = round(se / 500.0) * 500.0, round(sn / 500.0) * 500.0
    box = {"east": (se - 1500.0, se + 1500.0), "north": (sn - 1500.0, sn + 1500.0)}
    x0 = [180.0, 0.0, 0.0, intr["f_nom"], intr["cx"], intr["cy"]]
    maps = search_maps(name, scratch, fresh, jobs, pts, intr, w, h, gate[0], gate[1], x0, box, ("nominal",),
                       canopy_m=canopy_m, coarse_step=100.0, fine_step=25.0, widen=0.25, near=True)
    ne, nn, ns, bx = argbest(maps["nominal"]["fine"])
    sec = (float(bx[0]) - 45.0, float(bx[0]) + 45.0)
    win = ((ne - 350.0, ne + 350.0), (nn - 350.0, nn + 350.0))
    band = window_search(name, scratch, fresh, jobs, pts, intr, w, h, gate[0], gate[1], bx, win[0], win[1], 25.0, "band",
                         canopy_m, sec)
    R = region(band, gate[0], gate[1])
    be, bn, bs, fx = argbest(band)  # the eye: the best with the focal length free inside its tolerance
    lat, lon = offset(gate[0], gate[1], be, bn)
    x, e, m = final_fit(name, pts, lat, lon, fx, intr, w, h, [1, 1, 1, 0, 0, 0], float(fx[3]), float(fx[3]), canopy_m, sec)
    rec = pose_record(name, lat, lon, x, e, m, intr, w, h, pts, gate)
    other = {"focal_held_at_marked": {"best_east_m": ne, "best_north_m": nn, "score_px": round(ns, 2),
                                      "moved_m": round(math.hypot(ne - be, nn - bn))}}
    for cm in (0.0, 25.0):
        g2 = window_search(name, scratch, fresh, jobs, pts, intr, w, h, gate[0], gate[1], bx, win[0], win[1], 25.0,
                           "nominal", cm, sec)
        oe, on, os_, ox = argbest(g2)
        other[f"canopy_{cm:g}_m"] = {"best_east_m": oe, "best_north_m": on, "score_px": round(os_, 2),
                                     "moved_m": round(math.hypot(oe - be, on - bn)), "heading_deg": round(float(ox[0]) % 360, 2)}
        log(f"  cover: canopy {cm:g} m: best {os_:.2f} px at {oe:+.0f} E {on:+.0f} N ({other[f'canopy_{cm:g}_m']['moved_m']} m off)")
    # how alone the best stands: the best eye further than 150 m from it on the coarse grid
    cg = maps["nominal"]["coarse"]
    E, N = np.meshgrid(cg["east"], cg["north"])
    away = np.hypot(E - be, N - bn) > 150.0
    rival = float(np.nanmin(np.where(away, cg["score"], np.inf)))
    rec["position"] = {"basis": "solved from the skyline of near ridges",
                       "uncertainty": uncertainty_record(R, intr, "band", be, bn, {
                           "canopy_m": canopy_m, "treeline_m": TREELINE_M, "what_moves_it": other,
                           "searched": {"east_m": list(box["east"]), "north_m": list(box["north"]), "coarse_step_m": 100.0},
                           "best_score_elsewhere_px": round(rival, 2),
                           "best_score_elsewhere_what": ("the best truncated RMS of any eye on the 100 m grid more than "
                                                          "150 m from the solved one (the truncation itself is "
                                                          f"{w * TRUNC_FRAC:.1f} px)")})}
    rec["from_start"] = {"what": "from the rays frame's solved eye, taken 7 min 54 s earlier on the same ride",
                         "distance_m": round(math.hypot(be - enu(gate[0], gate[1], start[0], start[1])[0],
                                                        bn - enu(gate[0], gate[1], start[0], start[1])[1]))}
    return rec, dict(pts=pts, im=im, x=x, m=m, lat=lat, lon=lon, canopy=canopy_m, maps=maps, region=R)


# --- the clock: do the shafts in the rays frame point at the sun? -----------------------------------

CLOCK = {"date": "2025-08-11", "utc_offset_hours": -6, "hours": {"brief": "14:44:47", "camera": "15:44:47"},
         # the face of the range under the shafts: columns clear of the hair, rows from under the skyline to the foot
         "cols": (760, 1690), "below_skyline_px": 14, "foot_row": 420}


def shaft_field(im):
    """How much whiter than the range's blue haze each pixel is: a shaft (light or rain in the air) scatters white."""
    f = im.astype(np.float32)
    sat = (f[..., 2] - f[..., 0]) / (f[..., 2] + 1.0)
    return cv2.GaussianBlur(-sat, (0, 0), 3.0)


def convergence(field, mask, centre, leans, kappas):
    """For each candidate convergence point (given by the lean of its ray through `centre`, degrees from vertical,
    positive when the ray's top leans right, and by 1 / its distance in pixels), the share of the field's variance
    that lines through that point explain: the field is averaged along each line and the means' spread is taken."""
    ys, xs = np.nonzero(mask)
    vals = field[ys, xs].astype(np.float64)
    vals = vals - vals.mean()
    total = float((vals ** 2).sum())
    out = np.zeros((len(leans), len(kappas)))
    cx, cy = centre
    for i, ln in enumerate(leans):
        dx, dy = math.sin(math.radians(ln)), -math.cos(math.radians(ln))  # unit vector up the ray (image y is down)
        for j, k in enumerate(kappas):
            if k <= 0:  # parallel lines of that lean
                t = (xs - cx) * (-dy) + (ys - cy) * dx
                bins = np.floor(t / 3.0).astype(np.int64)
            else:
                pu, pv = cx + dx / k, cy + dy / k
                th = np.arctan2(xs - pu, ys - pv)
                bins = np.floor(th / (3.0 * k)).astype(np.int64)
            bins -= bins.min()
            n = np.bincount(bins)
            s = np.bincount(bins, weights=vals)
            ok = n >= 8
            out[i, j] = float((s[ok] ** 2 / n[ok]).sum()) / total
    return out


def clock(scratch, pose, x, model, im):
    c = CLOCK
    lat, lon, eye = pose["lat"], pose["lon"], pose["eye_m"]
    h, w = im.shape[:2]
    field = shaft_field(im)
    # the face of the range under the shafts
    cols = np.arange(c["cols"][0], c["cols"][1])
    az, el = pix_to_dir(x, cols.astype(np.float64), np.full(len(cols), x[5]))
    sky, _ = model.at(az)
    _u, v_sky, _f = dir_to_pix(x, az, sky)
    mask = np.zeros((h, w), dtype=bool)
    for cc, vs in zip(cols, v_sky):
        a = int(vs) + c["below_skyline_px"]
        if a < c["foot_row"]:
            mask[a:c["foot_row"], cc] = True
    field = field - cv2.GaussianBlur(field, (0, 0), 60.0)  # the slow gradient of the haze is not a shaft
    ys, xs = np.nonzero(mask)
    centre = (float(xs.mean()), float(ys.mean()))
    leans = np.arange(-60.0, 60.01, 1.0)
    kappas = np.concatenate([[0.0], 1.0 / np.geomspace(20000.0, 250.0, 28)])
    r2 = convergence(field, mask, centre, leans, kappas)
    bi, bj = np.unravel_index(int(r2.argmax()), r2.shape)
    best_lean, best_k = float(leans[bi]), float(kappas[bj])
    near_best = r2.max(axis=1) >= 0.9 * r2.max()
    lean_lo, lean_hi = float(leans[near_best].min()), float(leans[near_best].max())
    tz = timezone(timedelta(hours=c["utc_offset_hours"]))
    out = {"what": ("whether the shafts in the rays frame point at the sun at the hour a brief gives (14:44:47) or the "
                    "hour the camera's corrected clock gives (15:44:47): sunbeams are parallel, so in the picture they "
                    "lie on lines through the sun's own place"),
           "region": {"columns": list(c["cols"]), "rows": f"{c['below_skyline_px']} px under the model's skyline to row {c['foot_row']}",
                      "centre_px": [round(centre[0], 1), round(centre[1], 1)], "pixels": int(mask.sum())},
           "measure": ("the field is how much whiter than the blue haze a pixel is; for a candidate convergence point the "
                       "field is averaged along each line through it, and the share of the field's variance those means "
                       "explain is the score; candidates are every lean from -60 to +60 degrees (of the line through the "
                       "region's centre, positive when its top leans right) at 29 distances from 250 px to parallel"),
           "hours": {}}
    for key, hhmmss in c["hours"].items():
        when = datetime.fromisoformat(f"{c['date']}T{hhmmss}").replace(tzinfo=tz)
        saz, salt, salt_true, _rad = wr.sun_at(lat, lon, eye, when.astimezone(timezone.utc))
        u, v, front = dir_to_pix(x, np.array([saz]), np.array([salt]))
        lean = math.degrees(math.atan2(u[0] - centre[0], centre[1] - v[0]))
        dist = math.hypot(u[0] - centre[0], v[0] - centre[1])
        i = int(np.argmin(np.abs(leans - lean)))
        j = int(np.argmin(np.abs(kappas - 1.0 / dist)))
        out["hours"][key] = {"local": when.strftime("%Y-%m-%dT%H:%M:%S%z"), "sun_azimuth_deg": round(saz, 2),
                             "sun_altitude_deg": round(salt, 2), "sun_in_picture_px": [round(float(u[0])), round(float(v[0]))],
                             "in_front_of_camera": bool(front[0]),
                             "sunbeam_lean_at_centre_deg": round(lean, 1), "score": round(float(r2[i, j]), 4)}
    pu = centre[0] + math.sin(math.radians(best_lean)) / best_k if best_k > 0 else None
    pv = centre[1] - math.cos(math.radians(best_lean)) / best_k if best_k > 0 else None
    best = {"lean_at_centre_deg": best_lean, "lean_within_10pc_of_best_deg": [lean_lo, lean_hi], "score": round(float(r2.max()), 4),
            "score_floor": round(float(np.median(r2)), 4)}
    if pu is not None:
        baz, bel = pix_to_dir(x, np.array([pu]), np.array([pv]))
        best.update({"convergence_px": [round(pu), round(pv)], "convergence_azimuth_deg": round(float(baz[0]), 1),
                     "convergence_altitude_deg": round(float(bel[0]), 1)})
    else:
        best.update({"convergence_px": None, "note": "best fitted by parallel lines (no convergence inside 20,000 px)"})
    out["shafts"] = best
    # a figure: the field, the measured lines, each hour's sunbeams
    fig = np.ascontiguousarray(im.copy())
    cxi, cyi = centre
    for off in (-300, -150, 0, 150, 300):
        p0 = (cxi + off, cyi)

        def ray(lean_deg, colour, k=None, src=None):
            if src is not None:
                ang = math.atan2(p0[0] - src[0], p0[1] - src[1])
                dx, dy = math.sin(ang), math.cos(ang)
            else:
                dx, dy = -math.sin(math.radians(lean_deg)), math.cos(math.radians(lean_deg))
            a = (int(p0[0] - 170 * dx), int(p0[1] - 170 * dy))
            b = (int(p0[0] + 110 * dx), int(p0[1] + 110 * dy))
            cv2.line(fig, a, b, colour, 2, cv2.LINE_AA)

        if pu is not None:
            ray(0, (255, 255, 0), src=(pu, pv))
        else:
            ray(best_lean, (255, 255, 0))
        ray(0, (255, 0, 0), src=tuple(out["hours"]["camera"]["sun_in_picture_px"]))
        ray(0, (0, 255, 255), src=tuple(out["hours"]["brief"]["sun_in_picture_px"]))
    pil = Image.fromarray(fig)
    d = ImageDraw.Draw(pil)
    font = ImageFont.truetype(FONT, 26)
    for i, (txt, col) in enumerate((("yellow: the lines the shafts lie on, as measured", (255, 255, 0)),
                                    ("red: sunbeams at 15:44:47 (the camera's clock)", (255, 0, 0)),
                                    ("cyan: sunbeams at 14:44:47 (the brief)", (0, 255, 255)))):
        d.rectangle([20, 20 + i * 34, 780, 52 + i * 34], fill=(0, 0, 0))
        d.text((26, 22 + i * 34), txt, fill=col, font=font)
    path = Path(scratch) / "clock.jpg"
    pil.save(path, quality=92)
    # and the field itself, so the shafts can be seen
    fv = np.clip(128 + field * 900, 0, 255).astype(np.uint8)
    fv[~mask] = (fv[~mask] * 0.35).astype(np.uint8)
    Image.fromarray(fv).save(Path(scratch) / "clock-field.png")
    return out, path


# A second clock check, since the shafts cannot give one: a frame from the same camera clock taken at sundown.
# "In the meadow below the Grand Teton" (8 August) shows the meadow in open shade under a bright sky behind the
# range: no cast shadow, no rim of light. That is a judgment made by looking at the photograph (EVENING["seen"]); what
# is computed is where the sun stood against the range's skyline at the camera's hour and one hour earlier.
EVENING = {"id": "wyoming-20250809-010",
           "seen": ("looked at, not measured: the meadow and the figure are in open shade, the tree and bushes cast no shadow, "
                    "nothing is rim-lit, and the sky behind the range is bright: the sun was already behind the range")}


def evening_check(gate):
    ph = content_photo(EVENING["id"])
    cam = datetime.fromisoformat(ph["time"]["corrected_local"])
    m = model_skyline(gate[0], gate[1], 1.6, (262.0, 302.0), 0.02, "fine", 40000.0)
    rec = json.loads(RANGE_JSON.read_text(encoding="utf-8"))
    gt = next(q for q in rec["peaks"] if q["name"] == "Grand Teton")
    out = {"photo": {"id": ph["id"], "title": ph["title"], "camera_local": ph["time"]["corrected_local"],
                     "camera_offset": ph["time"].get("camera_offset")},
           "seen": EVENING["seen"], "eye": "the gate (the meadow's own place is not known; it is within a few kilometres)",
           "hours": {}}
    for key, when in (("camera", cam), ("one_hour_earlier", cam - timedelta(hours=1))):
        saz, salt, _t, rad = wr.sun_at(gate[0], gate[1], m.eye, when.astimezone(timezone.utc))
        sky, _ = m.at(np.array([saz]))
        out["hours"][key] = {"local": when.strftime("%Y-%m-%dT%H:%M:%S%z"), "sun_azimuth_deg": round(saz, 2),
                             "sun_altitude_deg": round(salt, 2), "skyline_deg": round(float(sky[0]), 2),
                             "sun_centre_above_skyline_deg": round(salt - float(sky[0]), 2),
                             "right_of_the_grand_deg": round(saz - gt["bearing_deg"], 1)}
    # the minute the sun's upper limb leaves the skyline that evening
    t = cam.replace(hour=19, minute=0, second=0)
    gone = None
    while t < cam.replace(hour=21, minute=0, second=0):
        saz, salt, _t, rad = wr.sun_at(gate[0], gate[1], m.eye, t.astimezone(timezone.utc))
        sky, _ = m.at(np.array([saz]))
        if np.isfinite(sky[0]) and salt + rad < float(sky[0]):
            gone = t
            break
        t += timedelta(seconds=20)
    out["sun_leaves_the_skyline_local"] = gone.strftime("%Y-%m-%dT%H:%M:%S%z") if gone else None
    ex = ph.get("exposure", {})
    ev = None
    if ex.get("shutter_s") and ex.get("aperture") and ex.get("iso"):
        ev = math.log2(ex["aperture"] ** 2 / ex["shutter_s"]) - math.log2(ex["iso"] / 100.0)
        out["exposure_ev100"] = round(ev, 1)
        out["exposure_what"] = ("the exposure Jack chose for the shaded meadow (shutter, aperture and ISO as one number); "
                                "open shade by day is about 12, a cloud over a sun 12 degrees up about 11, the minutes after "
                                "the sun has gone about 9")
    c, e = out["hours"]["camera"], out["hours"]["one_hour_earlier"]
    out["verdict"] = (
        f"Seen from the gate on {cam.strftime('%-d %B')}, the sun's upper limb left the range's skyline at "
        f"{gone.strftime('%H:%M') if gone else 'an unknown minute'}. At the camera's {cam.strftime('%H:%M:%S')} the sun's centre "
        f"stood {abs(c['sun_centre_above_skyline_deg']):.1f} degrees {'below' if c['sun_centre_above_skyline_deg'] < 0 else 'above'} "
        f"the skyline; one hour earlier it stood {e['sun_centre_above_skyline_deg']:.1f} degrees above it, "
        f"{e['right_of_the_grand_deg']:.0f} degrees right of the Grand, and would have raked the meadow with direct light. The "
        "photograph shows open shade" + (f", exposed at EV {ev:.1f}, the light of sundown and not of a cloud over a high sun" if ev else "")
        + ", so the camera's clock is right to well within the hour on that evening; every D7500 file carries the same "
        "offset, so the same clock made the rays frame three days later: 15:44:47, not 14:44:47. What this cannot rule out "
        "is the clock having been reset between the two days.")
    return out


# --- the river as a second witness (the rays frame) -------------------------------------------------
# The far skyline fixes the eye across the line of sight but hardly along it (a few per cent of focal length stand
# for a few hundred metres). The rays frame also holds a reach of the Snake, far below: where the water falls in
# the picture against the range gives the eye's height over the valley and its distance from the river. The
# model's water is the DEM's own (3DEP is hydro-flattened: water surfaces are level to the centimetre).

WATER = {"rays": dict(box=(840, 478, 1010, 512), max_px=20.0,
                      why="the bright reach of the Snake under the Grand, picked by eye; nothing else in the box is sky-bright")}
_WATER_CELLS = None


def water_cells(gate):
    """The DEM's level water west of the hills (cells of slope under 0.2 %, in patches of 60 cells or more)."""
    global _WATER_CELLS
    if _WATER_CELLS is None:
        g = land()
        south, west = offset(gate[0], gate[1], -10000.0, -8000.0)
        north, east = offset(gate[0], gate[1], 500.0, 5000.0)
        r0, r1 = int(g.rc(north, 0)[0]), int(g.rc(south, 0)[0])
        c0, c1 = int(g.rc(0, west)[1]), int(g.rc(0, east)[1])
        z = g.z[r0:r1, c0:c1].astype(np.float64)
        gy, gx = np.gradient(z, 10.0)
        flat = (np.hypot(gx, gy) < 0.002).astype(np.uint8)
        n, cc, st, _ = cv2.connectedComponentsWithStats(flat, connectivity=8)
        big = np.isin(cc, 1 + np.nonzero(st[1:, cv2.CC_STAT_AREA] >= 60)[0])
        rr, cq = np.nonzero(big)
        _WATER_CELLS = (g.lat0 - (r0 + rr) * g.dlat, g.lon0 + (c0 + cq) * g.dlon, z[rr, cq])
    return _WATER_CELLS


def photo_water(name, lab, im):
    x0, y0, x1, y1 = WATER[name]["box"]
    blue = im[..., 2].astype(int) - im[..., 0].astype(int)
    m = np.zeros(lab.shape, np.uint8)
    m[y0:y1, x0:x1] = (lab[y0:y1, x0:x1] == 0) & (blue[y0:y1, x0:x1] > -5)
    n, cc, st, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
    if n < 2:
        return np.zeros(lab.shape, bool)
    return cc == 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))


def model_water(gate, lat, lon, eye_m, x, w, h, every=3):
    """Where the camera at this eye puts the water the eye can see (a mask of the picture), and its distances."""
    g = land()
    wlat, wlon, wz = (a[::every] for a in water_cells(gate))
    eye = ground_m(lat, lon) + eye_m
    mx, my = terrain.metres_per_degree(lat)
    de, dn = (wlon - lon) * mx, (wlat - lat) * my
    d = np.hypot(de, dn)
    ang = wr.angle_deg(wz, eye, d)
    u, v, front = dir_to_pix(x, np.degrees(np.arctan2(de, dn)) % 360.0, ang)
    idx = np.nonzero(front & (u >= 0) & (u < w - 1) & (v >= 0) & (v < h - 1))[0]
    t = np.linspace(0.02, 0.985, 120)
    seen = np.zeros(len(idx), bool)
    for s in range(0, len(idx), 2000):
        ii = idx[s:s + 2000]
        zt = g.sample(g.z, lat + (wlat[ii][None, :] - lat) * t[:, None], lon + (wlon[ii][None, :] - lon) * t[:, None])
        seen[s:s + 2000] = ang[ii] >= wr.angle_deg(zt.astype(np.float64), eye, d[ii][None, :] * t[:, None]).max(0) - 0.02
    ii = idx[seen]
    m = np.zeros((h, w), np.uint8)
    m[np.round(v[ii]).astype(int), np.round(u[ii]).astype(int)] = 1
    return m, d[ii]


def water_distance(mask_photo, mask_model, cap=60.0):
    """Mean distance (pixels, capped) from the photograph's water to the nearest water the model shows."""
    if mask_model.sum() == 0 or mask_photo.sum() == 0:
        return cap
    dt = cv2.distanceTransform((1 - cv2.dilate(mask_model, np.ones((3, 3), np.uint8))).astype(np.uint8), cv2.DIST_L2, 3)
    return float(np.minimum(dt[mask_photo], cap).mean())


# The ride as a third witness. The next exposure on the card with a skyline (DSC_8599, the wrangler riding ahead along
# a crest; the camera's own JPEG is cached, without its clock) is solved as the cover is. The card's counter puts it
# 8 exposures after the rays frame of the 42 made in the 7 min 54 s before the cover: a minute or two later.
AFTER = dict(key="bDSC_8599", full="DSC_8599", scale=0.5, canopy_m=15.0, within_m=400.0,
             box={"east": (300.0, 2300.0), "north": (-2500.0, -900.0)})
FRAMES[AFTER["key"]] = dict(id=AFTER["full"], width=2784, eye_m=2.4, lens=dict(kind="d7500", focal_mm=30.0), sector=None,
                            d_max=45000.0, mask_cols=[])


def after_skyline():
    """The camera frame at half size and its skyline: bright sky over a dark ridge, split at Otsu's threshold."""
    path = CAMERA_FRAMES / f"{AFTER['full']}_camera.jpg"
    if not path.is_file():
        return None, None
    full = Image.open(path).convert("RGB")
    im = np.asarray(full.resize((int(full.width * AFTER["scale"]), int(full.height * AFTER["scale"])), Image.LANCZOS))
    h, w = im.shape[:2]
    L = cv2.GaussianBlur(im.astype(np.float32).mean(2), (0, 0), 2.0)
    thr, _ = cv2.threshold(np.clip(L[:int(h * 0.6)], 0, 255).astype(np.uint8), 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    H = 12
    cs = np.cumsum(np.vstack([np.zeros((1, w)), L]), axis=0)
    ys = np.arange(H, int(h * 0.7))
    ok = ((cs[ys] - cs[ys - H]) / H > thr + 12) & ((cs[ys + H] - cs[ys]) / H < thr - 12)
    pts = []
    for x in range(w):
        k = np.nonzero(ok[:, x])[0]
        if len(k) == 0:
            continue
        run = k[:1 + int(np.argmax(np.append(np.diff(k) > 1, True)))]
        y = ys[run]
        yy = y[int(np.argmin(np.abs(L[y, x] - thr)))]
        if yy >= H + 6:
            pts.append((x, yy))
    pts = np.array(pts, dtype=np.float64)
    keep = np.ones(len(pts), bool)
    for i, (x, y) in enumerate(pts):
        nb = pts[(np.abs(pts[:, 0] - x) <= 12) & (pts[:, 0] != x)]
        if len(nb) < 6 or abs(y - np.median(nb[:, 1])) > 30:
            keep[i] = False
    return pts[keep], im


def solve_after(scratch, fresh, jobs, gate):
    pts, im = after_skyline()
    if pts is None:
        return None
    h, w = im.shape[:2]
    fn = 30.0 / D7500_PITCH_MM * AFTER["scale"]
    intr = {"f_nom": fn, "cx": w / 2.0, "cy": h / 2.0, "tol": F_TOL["prime"]}
    maps = search_maps(AFTER["key"], scratch, fresh, jobs, pts, intr, w, h, gate[0], gate[1],
                       [180.0, 0.0, 0.0, fn, w / 2.0, h / 2.0], AFTER["box"], ("nominal",), canopy_m=AFTER["canopy_m"],
                       coarse_step=100.0, fine_step=25.0, widen=0.25, near=True)
    e, n, sc, x = argbest(maps["nominal"]["fine"])
    cg = maps["nominal"]["coarse"]
    E, N = np.meshgrid(cg["east"], cg["north"])
    rival = float(np.nanmin(np.where(np.hypot(E - e, N - n) > 200.0, cg["score"], np.inf)))
    lat, lon = offset(gate[0], gate[1], e, n)
    canvas = draw_model(im, lat, lon, 2.4, x, 45000.0, AFTER["canopy_m"])
    out = Path(scratch) / "overlays"
    out.mkdir(parents=True, exist_ok=True)
    Image.fromarray(canvas).save(out / "after-rays-model.jpg", quality=93)
    return {"frame": f"{AFTER['full']} (the camera's JPEG, at half size; not a photograph on the site)",
            "east_m": e, "north_m": n, "lat": round(lat, 6), "lon": round(lon, 6), "ground_m": round(ground_m(lat, lon), 1),
            "heading_deg": round(float(x[0]) % 360.0, 2), "score_px": round(sc, 2), "truncated_at_px": round(w * TRUNC_FRAC, 1),
            "best_score_elsewhere_px": round(rival, 2), "grid_step_m": float(maps["nominal"]["fine"]["east"][1] - maps["nominal"]["fine"]["east"][0]),
            "when": ("its clock is not in the cached file; by the card's counter it is 8 of the 42 exposures between the rays "
                     "frame and the cover, 7 min 54 s apart: a minute or two after the rays frame")}


# A fourth, weaker check, recorded and not used to choose: the camp at the picture's left. A pickup and a fifth-wheel
# trailer stand on a sage bench; their heights in the camera's full frame (24 and 50 px for about 1.95 and 4.0 m)
# put them about 570 m off (530 to 640) whatever way they face. The ray through the ground under them should meet
# the bare ground about that far from the eye.
CAMP = dict(pixel=(45.0, 609.1), by_size_m=(530.0, 640.0),
            how="heights of the pickup (24 px, about 1.95 m) and the trailer (50 px, about 4.0 m) in the camera's full frame")


def camp_check(gate, lat, lon, eye_m, x):
    g = land()
    eye = ground_m(lat, lon) + eye_m
    az, el = pix_to_dir(x, np.array([CAMP["pixel"][0]]), np.array([CAMP["pixel"][1]]))
    d = np.arange(30.0, 4000.0, 4.0)
    la, lo = wr.dest(lat, lon, float(az[0]), d)
    z = g.sample(g.z, np.asarray(la), np.asarray(lo)).astype(np.float64)
    hit = np.nonzero(z >= eye + d * math.tan(math.radians(float(el[0]))))[0]
    return {"what": ("where the ray through the ground under the camp's vehicles meets the model's ground, against their "
                     "distance by their size; recorded, not used to choose the eye (a few metres of the eye's own place "
                     "move this ray's first meeting with near ground a long way)"),
            "pixel": list(CAMP["pixel"]), "ray_meets_ground_m": float(d[hit[0]]) if len(hit) else None,
            "by_size_m": list(CAMP["by_size_m"]), "by_size_how": CAMP["how"]}


def refine_by_water(name, grid, gate, lab, im, w, h):
    """Among the eyes the skyline cannot tell apart (within MARGIN of the best), those that also put the river where
    the photograph has it. Returns the grid's cells with their river distance, and the chosen cell."""
    c = FRAMES[name]
    pw = photo_water(name, lab, im)
    sc = grid["score"]
    best = float(np.nanmin(sc))
    rows = []
    for i, j in zip(*np.nonzero(sc <= best * (1.0 + MARGIN))):
        e, n = float(grid["east"][j]), float(grid["north"][i])
        lat, lon = offset(gate[0], gate[1], e, n)
        mw, _d = model_water(gate, lat, lon, c["eye_m"], grid["cams"][i, j], w, h)
        rows.append((i, j, e, n, float(sc[i, j]), water_distance(pw, mw)))
    rows.sort(key=lambda r: r[5])
    return rows, pw


# --- the run ---------------------------------------------------------------------------------------

NOTES = {
    "gate": ("Position from the phone's GPS; heading, pitch, roll and field of view from the skyline between the gate "
             "posts, the Grand Teton to past Mount Moran. Taken through a windscreen."),
    "rays": ("The range's skyline fixes the line of sight and the eye across it (Teewinot and Nez Perce stand in front "
             "of the crest and slide against it). Along the line of sight it cannot tell a kilometre from none, so two "
             "more witnesses are used: the reach of the Snake under the Grand (only eyes that put the model's water on it "
             "are kept: that is the eye's height over the valley), and the next frame on the card with a skyline, which "
             "solves to the same hilltop a minute or two later. Found on the way, and not in this record: with the lens "
             "let 3 % shorter than its mark, a lower hill 800 m west-south-west on the same line of sight fits the "
             "skyline and the river as well, at a focal length 1 to 2 % under the mark; the lens's limit and the next "
             "frame both speak against it, but it is the place to look if Jack says the dot is wrong."),
    "cover": ("No range in the picture: the skyline is one forested ridge 3.5 to 4 km off and Mount Leidy's cone at "
              "10.6 km, so the eye's place moves the whole skyline, and one spot fits far better than any other within "
              "1.5 km. The ridge carries forest the bare-earth model lacks (15 m is added below the treeline) and is "
              "well out of focus in the photograph, so the skyline fits to a few pixels, not one."),
    "riders": ("No camera frame is cached for this one, so the crop is taken on trust (the archive file's 4773 px as "
               "sensor pixels) and its place in the frame is unknown: the optical axis is taken at the picture's centre. "
               "The skyline asks for a focal length 3 % longer than the marked 30 mm, the edge of what is allowed (let "
               "wholly free in an earlier run it chose 2.75 %); held at the mark it puts the eye 510 m nearer the range. "
               "The range is slightly out of focus (the lens was at f/1.4 on the riders)."),
    "two": ("Full frame of the 18-300 at a marked 38 mm (a zoom's marked focal length is loose, 5 % allowed, and at 4 m "
            "focus it breathes); the range shows in gaps between near spruce, the Grand to Mount Moran, out of focus."),
    # 8 October. For each, `with_focal_of_the_rays_frame` is where the eye goes with the focal length held at the one the
    # rays frame solved to (the same 30 mm lens); `land_cover_check` is what WorldCover calls the ground there.
    "flat": ("On the sage flat between the Snake and the hill the cover was taken from: Mount Moran over the two riders, "
             "a cottonwood stand right of centre. The skyline asks for a focal length at the +3 % edge of its tolerance, "
             "and along the line of sight a per cent of focal length is worth about 200 m: held at the rays frame's the "
             "eye is about 300 m west-north-west, held at the mark about 630 m west. The time order favours the western "
             "ones (the moran frame, five minutes later, solves about 750 m from this eye: faster than a walk). WorldCover "
             "calls the ground here tree cover; the photograph shows open sage round the camera."),
    "moran": ("Five minutes after the flat frame, at the flat's west end: rabbitbrush in flower, willows and a conifer "
              "belt, Mount Moran over them. The picture is a crop (4323 of the camera's 5568 px), registered on the "
              "camera's own frame; the skyline fits a focal length inside its tolerance, and the lens-held eye is beside "
              "this one. Kept to ground a horse stands on (the floodplain is gentle: it moves nothing much)."),
    "treeline": ("The first of the four on the flat: the Grand Teton over a cottonwood line, a conifer stand at the left "
                 "hiding the range's south end. The band's best and the lens-held eye score alike and stand close; held "
                 "at the mark the eye is about 600 m west. Kept to ground a horse stands on."),
    "trail": ("The weakest of the four on the flat: the range shows only in gaps between cottonwoods (Mount Moran's top and "
              "the range to its right), and some tree tops pass for skyline (RMS far over the median), so the region is "
              "about a kilometre across. Its place in time, two minutes after the treeline frame and five before the flat "
              "frame, says more than its skyline does."),
    "small": ("9 August, the afternoon ride: from a sage meadow on the hills north-east of the gate, above the Snake, the "
              "whole range from the Grand to Mount Moran, three riders at the meadow's edge, aspens and a buck-and-rail "
              "fence on the brow. The skyline alone leaves a region long along the line of sight on a hillside, its best "
              "eye on 14 degrees; kept to ground a horse stands on and to the meadow's brow (as the cover was), the eye "
              "moves west along the line of sight. The brow's near-ties reach back east to where the four frame, four "
              "minutes earlier, solves: the time order prefers that end."),
    "four": ("The group on the same meadow north-east of the gate, taken on foot (the riders' faces stand above the far "
             "horizon: the camera was below a rider's eye), so the eye is 1.6 m. Heads and hats hide three stretches of "
             "the skyline, masked by hand. Region long along the line of sight; kept to ground a horse stands on."),
    "back": ("Three minutes after the small-riders frame, at the west end of the same ridge where it falls toward the "
             "highway: a conifer stand at the left hides the range's south end, the Grand to the range north of Mount "
             "Moran over the valley; the rider's hat stands below the skyline. The skyline alone put the eye on an 18 "
             "degree face; kept to ground a horse stands on it moves a step and the region narrows across the view."),
    "dust": ("Twenty minutes before the four frame, on the same ridge: three riders ahead in the dust, the range hazed "
             "and backlit (the lowest contrast of the set); the near rider's hat masked by hand. Unlike the others the "
             "skyline fits best at the marked focal length; held at the rays frame's the eye is about 400 m east and fits "
             "worse. Kept to ground a horse stands on."),
    "river": ("9 August, mid-morning on the ride: across the Snake to a spruce bank with the Grand Teton over it; the "
              "spruce hide the range's foot and its north half, so the skyline is the Grand and its neighbours. It fits to "
              "half a pixel. The phone's GPS put him at this bend of the river the day before (`phone_fixes`: 8 August, "
              "16:08), a few hundred metres away."),
}


def confidence(name, rec):
    r, u = rec["residual"], rec["position"].get("uncertainty")
    head = (f"Heading and field of view are good to about a tenth of a degree (the skyline fits to {r['median_abs_px']} px "
            f"median, {r['rms_px']} px RMS, over {r['columns']} columns)")
    if name == "gate":
        return head + "; the position is the phone's GPS."
    if name == "cover":
        head = (f"The heading is good to a few tenths of a degree (the skyline fits to {r['median_abs_px']} px median, "
                f"{r['rms_px']} px RMS, over {r['columns']} columns, with a forest's height unknown)")
    where = (f"; the position is known to a region about {u['long_m']} m long by {u['short_m']} m wide, its long axis "
             f"toward {u['long_axis_bearing_deg']:.0f} degrees")
    tail = {"rays": ", on the hilltop the next frame on the card was taken from.",
            "cover": "; no other spot within 1.5 km fits nearly as well, so treat the spot as good to about a hundred metres.",
            "riders": ", long along the line of sight because the focal length (the crop) is only known to 3 %.",
            "two": ", long along the line of sight because a zoom's marked focal length is loose."}.get(name)
    if tail is None:  # the frames added on 8 October: said from the region itself
        off = abs((u["long_axis_bearing_deg"] - rec["heading_deg"] + 90.0) % 180.0 - 90.0)
        along = u["long_m"] >= 2.0 * u["short_m"] and off <= 30.0
        tail = (", long along the line of sight: the range's skyline fixes the eye across it and hardly along it"
                if along else "")
        g = rec.get("ground_constraint")
        if g:
            tail += (f"; kept to ground a horse stands on ({g['region_eyes_kept']} of {g['region_eyes_before']} near-best "
                     f"eyes; the skyline's own best stood on {g['skyline_best']['steepest_within_deg']} degrees)")
        tail += "."
    return head + where + tail


# --- the cover again, on ground a horse can stand on (--ground) ---------------------------------------
# The skyline does not see the ground under the horse: the unconstrained solve put the cover on a 36 degree face.
# Run only by --ground, on the record already written: every eye within `beyond_m` of the skyline's region whose
# ground within `within_m` slopes no more than `slope_max_deg` is fitted to the skyline as before, and the near
# ground it would show is set against the photograph's: the pale crest's far edge (its brow), column by column.
# The DEM's posts are 10 m apart: it tells a broad crest from a steep face, not where on the crest a horse stood.

GROUND = dict(
    within_m=15.0, slope_max_deg=12.0, beyond_m=150.0, step_m=12.5, brow_min_m=40.0, fall_max_deg=12.0,
    brow_tol_deg=1.0, rays_slope_max_deg=20.0, rays_reach_m=250.0, H=24, cols=(1420, 2500),
    # seed boxes in the 3200 px rendition, by eye: the pale crest (dry grass, sage), what lies beyond it (forest,
    # the green meadow), and anything else (the conifers standing on the crest, the horse, the shirt)
    seeds=dict(sky=[(1760, 1680, 2400, 2000), (1520, 1360, 1840, 1520), (2080, 1440, 2400, 1568), (2800, 1632, 3120, 1744)],
               far=[(1600, 1040, 2400, 1200), (1440, 720, 2400, 880), (1600, 1200, 2240, 1250)],
               other=[(2544, 1152, 2688, 1504), (2960, 1248, 3120, 1520), (800, 1600, 1280, 2080), (896, 896, 1216, 1280)]))
POSE_KEYS = ("lat", "lon", "ground_m", "eye_m", "from_gate", "heading_deg", "pitch_deg", "roll_deg", "hfov_deg",
             "vfov_deg", "focal_px", "principal_point_px", "picture_centre", "focal_over_marked", "residual", "enu",
             "from_start", "radial_distortion_check", "peaks", "confidence")


def ground_en(gate, e, n):
    """The DEM's ground (bilinear) at metres east and north of the gate."""
    mx, my = terrain.metres_per_degree(gate[0])
    g = land()
    return g.sample(g.z, gate[0] + np.asarray(n, dtype=np.float64) / my,
                    gate[1] + np.asarray(e, dtype=np.float64) / mx).astype(np.float64)


def slope_at(gate, e, n, span=10.0):
    """The ground's slope in degrees, by central differences one DEM post across."""
    e, n = np.asarray(e, dtype=np.float64), np.asarray(n, dtype=np.float64)
    gx = (ground_en(gate, e + span / 2, n) - ground_en(gate, e - span / 2, n)) / span
    gy = (ground_en(gate, e, n + span / 2) - ground_en(gate, e, n - span / 2)) / span
    return np.degrees(np.arctan(np.hypot(gx, gy)))


def slope_within(gate, e, n, within):
    """The steepest slope at a point and on two rings round it (half way out, and at `within` metres)."""
    out = slope_at(gate, e, n)
    for rr in (within / 2.0, within):
        for a in np.arange(0.0, 360.0, 45.0):
            out = np.maximum(out, slope_at(gate, np.asarray(e) + rr * math.sin(a * RAD), np.asarray(n) + rr * math.cos(a * RAD)))
    return out


def near_ground(lat, lon, eye_m, bearings, r_max=300.0, dr=1.0, gap=30.0):
    """The near ground from an eye, bearing by bearing: its brow, the first ground that nothing nearer stands above and
    that hides all the ground for `gap` metres beyond it. Distance, angle, how far the ground has fallen there from
    the eye's own, and the steepest 10 m of the way to it."""
    g = land()
    r = np.arange(3.0, r_max + gap + dr, dr)
    la, lo = wr.dest(lat, lon, bearings[None, :], r[:, None])
    z = g.sample(g.z, la, lo).astype(np.float64)
    z0 = ground_m(lat, lon)
    A = np.degrees(np.arctan2(z - (z0 + eye_m), r[:, None]))
    fut = np.full_like(A, -np.inf)
    for s in range(1, int(round(gap / dr)) + 1):
        fut[:-s] = np.maximum(fut[:-s], A[s:])
    isb = (A >= np.maximum.accumulate(A, axis=0) - 1e-12) & (A > fut) & (r[:, None] <= r_max)
    has = isb.any(axis=0)
    i = np.where(has, isb.argmax(axis=0), 0)
    j = np.arange(len(bearings))
    k = int(round(10.0 / dr))
    sl = np.degrees(np.arctan(np.abs(z[k:] - z[:-k]) / 10.0))
    steep = np.array([sl[:max(int(ii) - k, 1), jj].max() for ii, jj in zip(i, j)])
    nan = np.nan
    return {"has": has, "dist": np.where(has, r[i], nan), "angle": np.where(has, A[i, j], nan),
            "fall": np.where(has, z0 - z[i, j], nan), "steepest": np.where(has, steep, nan)}


def photo_brow(im, spec=None):
    """Where the pale crest ends in the photograph: in each column of GROUND['cols'] (between the rider and the first
    conifer standing on the crest), the topmost row of the lower half with H rows of crest under it and none over it.
    `spec` (a frame's `brow`, same keys, and optionally `rows`) stands in for GROUND for the frames added later."""
    c = spec or GROUND
    lab = classify(im, c["seeds"])  # 0 the crest, 1 what lies beyond, 2 anything else
    h, w = lab.shape
    cs = np.vstack([np.zeros((1, w)), np.cumsum((lab == 0).astype(np.float64), axis=0)])
    H = c["H"]
    r0, r1 = c.get("rows", (h // 2, h))
    v = np.arange(max(H, r0), min(r1, h) - H)
    edge = ((cs[v + H] - cs[v]) / H >= 0.7) & ((cs[v] - cs[v - H]) / H <= 0.3)
    xs = np.arange(c["cols"][0], c["cols"][1])
    has = edge[:, xs].any(axis=0)
    top = v[edge[:, xs].argmax(axis=0)]
    return np.stack([xs[has], top[has]], axis=1).astype(np.float64)


def brow_fit(lat, lon, eye_m, x, w, h, brow_px, r_max=300.0):
    """The model's brow from an eye, through the camera fitted there, against the photograph's: the model's row less
    the photograph's at each clear column (pixels; positive: the model's brow stands lower in the frame)."""
    az, _ = pix_to_dir(x, np.array([0.0, w - 1.0]), np.array([h * 0.6, h * 0.6]))
    rel = (az - x[0] + 180.0) % 360.0 - 180.0
    b = np.arange(x[0] + rel.min() - 2.0, x[0] + rel.max() + 2.0, 0.1)
    ng = near_ground(lat, lon, eye_m, b, r_max=r_max)
    u, v, _f = dir_to_pix(x, b, np.where(ng["has"], ng["angle"], -6.0))
    o = np.argsort(u)
    at = lambda q: np.interp(brow_px[:, 0], u[o], np.where(ng["has"], q, np.nan)[o], left=np.nan, right=np.nan)
    dv = at(v) - brow_px[:, 1]
    ok = np.isfinite(dv)
    med = lambda q: float(np.nanmedian(at(q))) if ok.any() else float("nan")
    return {"in_view": float(ok.mean()), "dv_px": float(np.median(dv[ok])) if ok.any() else float("nan"),
            "abs_px": float(np.median(np.abs(dv[ok]))) if ok.any() else float("nan"),
            "dist_m": med(ng["dist"]), "fall_m": med(ng["fall"]), "steepest_deg": med(ng["steepest"]),
            "line": (u, v, ng["has"], ng["dist"])}


def points_search(gate, E, N, jobs, **job):
    """As grid_search, for a list of eyes."""
    import multiprocessing as mp

    land()
    _JOB.clear()
    _JOB.update(job, lat0=gate[0], lon0=gate[1], E=np.asarray(E, dtype=np.float64), N=np.asarray(N, dtype=np.float64))
    n = len(E)
    score, cams = np.full(n, np.inf), np.full((n, 6), np.nan)
    with mp.get_context("fork").Pool(max(1, jobs)) as pool:
        for i, s, x, _z in pool.imap_unordered(_job, range(n), chunksize=4):
            score[i], cams[i] = s, x
    return score, cams


def record_enu(lat, lon, eye_height):
    """A spot in record.json's frame (east, north, up at the gate through WGS84), its ground read from the sheets."""
    from pipeline import wyoming_island as wi

    rec = json.loads(wi.RECORD.read_text(encoding="utf-8"))
    o = rec["frame"]["origin"]
    e, n, _u = wi.Frame(o["lat"], o["lon"], o["height_m"]).enu(lat, lon, ground_m(lat, lon))
    up = float(wi._ground_up(wi.load_sheets(rec), np.array([e]), np.array([n]))[0])
    return {"east_m": round(float(e), 1), "north_m": round(float(n), 1), "ground_up_m": round(up, 2),
            "eye_up_m": round(up + eye_height, 2)}


def ground_solve(scratch, jobs):
    """The cover solved again with the ground as a constraint, and the rays frame's ground checked; poses.json is
    rewritten in place (the cover's pose replaced, the skyline-only one kept under `unconstrained`)."""
    G = GROUND
    doc = json.loads(OUT.read_text(encoding="utf-8"))
    frames = {f["slug"]: f for f in doc["frames"]}
    cov, rays = frames["cover"], frames["rays"]
    base = cov.get("unconstrained") or {k: cov[k] for k in POSE_KEYS if k in cov}
    name, c = "cover", FRAMES["cover"]
    gate = gate_position()
    pts, _lab, im = photo_skyline(name)
    h, w = im.shape[:2]
    intr = intrinsics(name, w, h)
    T = w * TRUNC_FRAC
    canopy = cov["position"]["uncertainty"]["canopy_m"]
    cells = np.array(cov["position"]["uncertainty"]["cells_east_north_m_from_gate"], dtype=np.float64)
    be, bn = enu(gate[0], gate[1], base["lat"], base["lon"])
    xb = [base["heading_deg"], base["pitch_deg"], base["roll_deg"], base["focal_px"], *base["principal_point_px"]]
    sec = (xb[0] - 45.0, xb[0] + 45.0)
    flo, fhi, free = f_bounds(intr, "band")
    # every eye within reach of the skyline's region, and its ground
    st = G["step_m"]
    E, N = np.meshgrid(np.arange(cells[:, 0].min() - G["beyond_m"], cells[:, 0].max() + G["beyond_m"] + 1e-6, st),
                       np.arange(cells[:, 1].min() - G["beyond_m"], cells[:, 1].max() + G["beyond_m"] + 1e-6, st))
    E, N = E.ravel(), N.ravel()
    reach = np.hypot(E[:, None] - cells[None, :, 0], N[:, None] - cells[None, :, 1]).min(axis=1)
    E, N, reach = E[reach <= G["beyond_m"]], N[reach <= G["beyond_m"]], reach[reach <= G["beyond_m"]]
    slope = slope_within(gate, E, N, G["within_m"])
    flat = slope <= G["slope_max_deg"]
    log(f"ground: {len(E)} eyes within {G['beyond_m']:g} m of the skyline's region; {int(flat.sum())} on ground of "
        f"{G['slope_max_deg']:g} degrees or less within {G['within_m']:g} m")
    key = _key(name, "ground", st, G["beyond_m"], G["slope_max_deg"], G["within_m"], canopy, len(pts), xb)
    job = dict(x_start=np.array(xb), bstep=0.03, kind="mid", far_point=None, scan=6.0, scan_step=0.2, eye_m=c["eye_m"],
               pts=pts, free=free, lo=[-INF, -60, -15, flo, 0, 0], hi=[INF, 60, 15, fhi, w, h], sector=sec,
               d_max=c["d_max"], trunc=T, canopy_m=canopy)
    Es, Ns = np.append(E[flat], be), np.append(N[flat], bn)  # the last is the unconstrained eye, the same way
    r = _cached(scratch, key, False, lambda: dict(zip(("score", "cams"), points_search(gate, Es, Ns, jobs, **job))))
    score, cams = r["score"], r["cams"]
    best0 = float(score[-1])
    bpx = photo_brow(im)
    rows = []
    for i in range(len(Es)):
        if not np.isfinite(score[i]):
            continue
        la, lo_ = offset(gate[0], gate[1], Es[i], Ns[i])
        bf = brow_fit(la, lo_, c["eye_m"], cams[i], w, h, bpx)
        deg = bf["abs_px"] * math.degrees(1.0 / cams[i][3])
        holds = bool(bf["in_view"] >= 0.8 and bf["dist_m"] >= G["brow_min_m"] and bf["fall_m"] > 0.0
                     and bf["steepest_deg"] <= G["fall_max_deg"])
        total = ((score[i] - best0) / (MARGIN * best0)) ** 2 + (deg / G["brow_tol_deg"]) ** 2
        rows.append(dict(i=i, e=float(Es[i]), n=float(Ns[i]), score=float(score[i]), brow_deg=deg, holds=holds,
                         total=float(total), **{k: v for k, v in bf.items() if k != "line"}))
    old_row, rows = rows[-1], rows[:-1]
    good = sorted([q for q in rows if q["holds"]], key=lambda q: q["total"])
    forced = not good
    ranked = good or sorted(rows, key=lambda q: q["total"])
    fmt = lambda q: (f"{q['e']:+7.1f} E {q['n']:+8.1f} N  sky {q['score']:.2f} px  brow {q['dv_px']:+6.0f} px "
                     f"({q['brow_deg']:.2f} deg) at {q['dist_m']:.0f} m, fall {q['fall_m']:.1f} m, steepest "
                     f"{q['steepest_deg']:.0f} deg, in view {q['in_view']:.2f}  total {q['total']:.2f}")
    log(f"ground: photograph's brow: {len(bpx)} columns, rows {np.percentile(bpx[:, 1], [10, 50, 90]).round()} of {h}")
    log("ground: unconstrained eye  " + fmt(old_row))
    for q in ranked[:8]:
        log("ground:   " + fmt(q))
    by_sky = sorted(good, key=lambda q: q["score"])[:1] + sorted(good, key=lambda q: q["brow_deg"])[:1]
    for q in by_sky:
        log("ground:   (by one term alone) " + fmt(q))
    q = ranked[0]
    lat, lon = offset(gate[0], gate[1], q["e"], q["n"])
    fx = cams[q["i"]]
    x, e, m = final_fit(name, pts, lat, lon, fx, intr, w, h, [1, 1, 1, 0, 0, 0], float(fx[3]), float(fx[3]), canopy, sec)
    rec = pose_record(name, lat, lon, x, e, m, intr, w, h, pts, gate)
    bf = brow_fit(lat, lon, c["eye_m"], x, w, h, bpx)
    re_, rn = enu(gate[0], gate[1], rays["lat"], rays["lon"])
    moved = math.hypot(q["e"] - be, q["n"] - bn)
    sl_here, sl_15 = float(slope_at(gate, q["e"], q["n"])), float(slope_within(gate, q["e"], q["n"], G["within_m"]))
    # the rays frame's ground, the same way (reported; the pose is changed only over `rays_slope_max_deg`)
    xr = [rays["heading_deg"], rays["pitch_deg"], rays["roll_deg"], rays["focal_px"], *rays["principal_point_px"]]
    rw, rh = rays["image"]["width"], rays["image"]["height"]
    raz, _ = pix_to_dir(xr, np.array([0.0, rw - 1.0]), np.array([rh / 2.0, rh / 2.0]))
    rrel = (raz - xr[0] + 180.0) % 360.0 - 180.0
    rb = np.arange(xr[0] + rrel.min(), xr[0] + rrel.max(), 0.25)
    rg = near_ground(rays["lat"], rays["lon"], rays["eye_height_m"], rb)
    _ru, rv, _rf = dir_to_pix(xr, rb[rg["has"]], rg["angle"][rg["has"]])
    rays_check = {
        "slope_deg": round(float(slope_at(gate, re_, rn)), 1),
        "steepest_within_15_m_deg": round(float(slope_within(gate, re_, rn, G["within_m"])), 1),
        "bearings_with_a_brow": round(float(rg["has"].mean()), 2),
        "brow_distance_m": round(float(np.nanmedian(rg["dist"])), 0) if rg["has"].any() else None,
        "ground_falls_to_brow_m": round(float(np.nanmedian(rg["fall"])), 1) if rg["has"].any() else None,
        "brow_row_px_of_height": [round(float(np.median(rv)), 0), rh] if rg["has"].any() else None,
        "changed": False,
        "what": ("the 10 m ground at the rays frame's solved eye: its slope, and the model's near-ground brow across the "
                 "frame (median distance, the fall to it, the row the camera puts it at); the photograph's own knoll "
                 "was not measured")}
    log("ground: rays " + json.dumps({k: v for k, v in rays_check.items() if k != "what"}))
    new = dict(cov)
    new["unconstrained"] = {"what": "the skyline alone (no ground constraint): the pose as first solved", **base}
    new.update(rec)
    new["slug"], new["title"] = cov["slug"], cov["title"]
    new["enu"] = {**record_enu(lat, lon, c["eye_m"]), "_readme": cov.get("enu", {}).get("_readme", "In record.json frame (ENU at the gate).")}
    new["from_start"] = {"what": base.get("from_start", {}).get("what", "from the rays frame's solved eye"),
                         "distance_m": round(math.hypot(q["e"] - re_, q["n"] - rn))}
    new["radial_distortion_check"] = distortion_check(pts, m, x, w)
    peaks = []
    for s in base.get("peaks", []):
        dist = wr.sk._distance(lat, lon, s["lat"], s["lon"])
        brg = bearing_to(lat, lon, s["lat"], s["lon"])
        ang = float(wr.angle_deg(s["dem_m"], rec["eye_m"], dist))
        pu, pv, _f = dir_to_pix(x, np.array([brg]), np.array([ang]))
        nearp = pts[np.abs(pts[:, 0] - pu[0]) <= 2.0]
        peaks.append({**s, "bearing_deg": round(brg, 3), "distance_km": round(dist / 1000, 2), "angle_deg": round(ang, 3),
                      "pixel": [round(float(pu[0]), 1), round(float(pv[0]), 1)],
                      "photo_skyline_v": round(float(np.median(nearp[:, 1])), 1) if len(nearp) else None})
    new["peaks"] = peaks
    med0, med1 = base["residual"]["median_abs_px"], rec["residual"]["median_abs_px"]
    new["position"] = {**cov["position"], "basis": "solved from the skyline of near ridges, then the ground the photograph shows under the horse"}
    new["ground_constraint"] = {
        "what": ("the skyline alone put this eye on a face the 10 m ground slopes "
                 f"{float(slope_at(gate, be, bn)):.0f} degrees at. Every eye on a {st:g} m grid within {G['beyond_m']:g} m of "
                 f"the skyline's region whose ground within {G['within_m']:g} m slopes no more than {G['slope_max_deg']:g} "
                 "degrees was fitted to the skyline as before, and its near ground set against the photograph's: the "
                 "brow of the pale crest, column by column. The eye is the one with the least sum of two squares: its "
                 f"skyline score over the unconstrained best in units of the margin ({MARGIN:.0%}), and its brow's "
                 f"median miss in units of {G['brow_tol_deg']:g} degree. The ground's posts are 10 m apart: this picks a "
                 "crest, not a spot on it"),
        "forced": forced,
        "forced_what": ("no eye within reach held both: this is the least bad, and `holds` says what it breaks" if forced else None),
        "eyes_tried": int(len(E)), "eyes_on_gentle_ground": int(flat.sum()), "eyes_holding_all": len(good),
        "slope_here_deg": round(sl_here, 1), "steepest_within_15_m_deg": round(sl_15, 1),
        "unconstrained_slope_deg": round(float(slope_at(gate, be, bn)), 1),
        "moved_m": round(moved), "from_skyline_region_m": round(float(np.hypot(cells[:, 0] - q["e"], cells[:, 1] - q["n"]).min())),
        "from_rays_m": round(math.hypot(q["e"] - re_, q["n"] - rn)),
        "skyline": {"median_abs_px": med1, "unconstrained_median_abs_px": med0, "ratio": round(med1 / med0, 2),
                    "truncated_rms_px": rec["residual"]["truncated_rms_px"],
                    "unconstrained_truncated_rms_px": base["residual"]["truncated_rms_px"],
                    "grid_score_px": round(q["score"], 2), "unconstrained_grid_score_px": round(best0, 2)},
        "photograph_brow": {
            "how": (f"pixels labelled pale crest, beyond or other by seed boxes (as the skyline's); in each of columns "
                    f"{G['cols'][0]} to {G['cols'][1]} (between the rider and the first conifer on the crest) the topmost "
                    f"row of the lower half with {G['H']} rows of crest under it and none over it"),
            "columns": int(len(bpx)), "row_px_10_50_90": [round(float(v)) for v in np.percentile(bpx[:, 1], [10, 50, 90])],
            "of_height": h,
            "up_the_lower_half": round(float((h - np.median(bpx[:, 1])) / (h / 2.0)), 2)},
        "model_brow": {"row_less_photograph_px": round(bf["dv_px"]), "median_abs_px": round(bf["abs_px"]),
                       "median_abs_deg": round(bf["abs_px"] * math.degrees(1.0 / x[3]), 2),
                       "distance_m": round(bf["dist_m"]), "ground_falls_m": round(bf["fall_m"], 1),
                       "steepest_10_m_deg": round(bf["steepest_deg"], 1), "columns_with_a_brow": round(bf["in_view"], 2),
                       "at_unconstrained_eye": {"row_less_photograph_px": None if not np.isfinite(old_row["dv_px"]) else round(old_row["dv_px"]),
                                                "distance_m": None if not np.isfinite(old_row["dist_m"]) else round(old_row["dist_m"]),
                                                "columns_with_a_brow": round(old_row["in_view"], 2)}},
        "holds": {"slope": bool(sl_15 <= G["slope_max_deg"]), "brow_in_view": bool(bf["in_view"] >= 0.8),
                  "brow_at_least_40_m": bool(bf["dist_m"] >= G["brow_min_m"]),
                  "falls_gently": bool(bf["fall_m"] > 0 and bf["steepest_deg"] <= G["fall_max_deg"]),
                  "skyline_within_twice": bool(med1 <= 2.0 * med0),
                  "within_250_m_of_rays": bool(math.hypot(q["e"] - re_, q["n"] - rn) <= G["rays_reach_m"])},
        "near_ties": [{"east_m": t["e"], "north_m": t["n"], "skyline_score_px": round(t["score"], 2),
                       "brow_miss_deg": round(t["brow_deg"], 2), "brow_distance_m": round(t["dist_m"])} for t in ranked[:8]],
        "rays": rays_check}
    cells_good = np.array([[t["e"], t["n"]] for t in good if t["total"] <= ranked[0]["total"] + 1.0]) if good else np.zeros((0, 2))
    spread = float(np.hypot(cells_good[:, 0] - q["e"], cells_good[:, 1] - q["n"]).max()) if len(cells_good) else 0.0
    new["ground_constraint"]["near_tie_spread_m"] = round(spread)
    new["confidence"] = (
        f"Heading good to a few tenths of a degree (the skyline fits to {med1} px median here, {med0} px at the "
        f"unconstrained best). The spot is an inference from two weak witnesses: the skyline holds it to a region about "
        f"{cov['position']['uncertainty']['long_m']} m by {cov['position']['uncertainty']['short_m']} m, and the 10 m ground "
        f"picks the crest inside or beside it where a horse can stand and the near ground falls away as the photograph "
        f"shows; eyes that do nearly as well lie up to {round(spread)} m from this one. Treat it as the right crest, good "
        "to about fifty to a hundred metres, not as the spot. Where he stood is Jack's to confirm.")
    doc["frames"] = [new if f["slug"] == "cover" else f for f in doc["frames"]]
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    log(f"ground: cover {rec['lat']}, {rec['lon']}  moved {moved:.0f} m  slope {sl_here:.1f} ({sl_15:.1f} within 15 m)  "
        f"skyline median {med1} px (was {med0})  heading {rec['heading_deg']} pitch {rec['pitch_deg']} roll {rec['roll_deg']} "
        f"hfov {rec['hfov_deg']}  brow {bf['dv_px']:+.0f} px at {bf['dist_m']:.0f} m  forced {forced}; wrote {OUT.relative_to(ROOT)}")
    ground_pictures(Path(scratch), gate, im, base, new, rays, x, bf, bpx, cells, (E, N, slope), canopy)
    return new


def ground_pictures(scratch, gate, im, base, new, rays, x, bf, bpx, cells, tried, canopy):
    """ground-map.jpg: the hilltop's hillshade, 600 m square, slope tinted over 12 and over 25 degrees, the old and new
    eyes with their view wedges and the rays eye. cover-ground.jpg: the photograph with the model's skyline (red),
    nearer crests (magenta) and near-ground brow (cyan) from the new eye, and the photograph's own brow (yellow)."""
    f1, f2 = ImageFont.truetype(FONT, 22), ImageFont.truetype(FONT, 17)
    oe, on = enu(gate[0], gate[1], base["lat"], base["lon"])
    ne, nn = enu(gate[0], gate[1], new["lat"], new["lon"])
    re_, rn = enu(gate[0], gate[1], rays["lat"], rays["lon"])
    ce, cn = (oe + ne + re_) / 3.0, (on + nn + rn) / 3.0
    half, mpp, S = 300.0, 2.0, 3
    es, ns = np.arange(ce - half, ce + half, mpp), np.arange(cn + half, cn - half, -mpp)
    EE, NN = np.meshgrid(es, ns)
    z = ground_en(gate, EE, NN)
    sh = hillshade(cv2.GaussianBlur(z, (0, 0), 1.5), mpp, mpp)
    sl = slope_at(gate, EE, NN)
    rgb = np.repeat((60 + 180 * sh)[:, :, None], 3, axis=2)
    for lim, col, a in ((12.0, (235, 190, 60), 0.35), (25.0, (200, 60, 40), 0.45)):
        k = sl > lim
        rgb[k] = rgb[k] * (1 - a) + np.array(col) * a
    pic = Image.fromarray(rgb.clip(0, 255).astype(np.uint8)).resize((len(es) * S, len(ns) * S), Image.BICUBIC)
    d = ImageDraw.Draw(pic, "RGBA")
    xy = lambda e, n: ((e - es[0]) / mpp * S, (ns[0] - n) / mpp * S)
    for lv in range(int(z.min() // 10 * 10), int(z.max()) + 10, 10):  # contours every 10 m
        cs_ = cv2.findContours(((z >= lv) * 255).astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)[0]
        for cc in cs_:
            if len(cc) > 8:
                d.line([(float(p[0][0]) * S, float(p[0][1]) * S) for p in cc], fill=(40, 40, 40, 90), width=1)
    for a, b in cells:
        px, py = xy(a, b)
        d.rectangle([px - 3, py - 3, px + 3, py + 3], outline=(255, 255, 255, 200))
    for a, b, s_ in zip(*tried):
        if s_ <= GROUND["slope_max_deg"]:
            px, py = xy(a, b)
            d.ellipse([px - 2, py - 2, px + 2, py + 2], fill=(0, 90, 200, 150))
    for (e0, n0, p, col, label) in ((oe, on, base, (213, 94, 0), "skyline alone"), (ne, nn, new, (0, 114, 178), "with the ground"),
                                    (re_, rn, rays, (120, 60, 160), "rays")):
        hd, hf = p["heading_deg"], p["hfov_deg"]
        px, py = xy(e0, n0)
        wedge = [(px, py)] + [xy(e0 + 150.0 * math.sin(t * RAD), n0 + 150.0 * math.cos(t * RAD))
                              for t in np.linspace(hd - hf / 2, hd + hf / 2, 12)]
        d.polygon(wedge, fill=col + (55,), outline=col + (255,))
        d.ellipse([px - 7, py - 7, px + 7, py + 7], fill=col + (255,), outline=(255, 255, 255, 255), width=2)
        d.text((px + 11, py - 26), label, font=f1, fill=col + (255,), stroke_width=3, stroke_fill=(255, 255, 255, 255))
    d.line([(20, pic.height - 24), (20 + 100 / mpp * S, pic.height - 24)], fill=(0, 0, 0, 255), width=4)
    d.text((20, pic.height - 52), "100 m   north up   yellow: over 12°, red: over 25°   white squares: the skyline's region   "
           "blue dots: gentle ground tried   contours 10 m", font=f2, fill=(0, 0, 0, 255), stroke_width=3, stroke_fill=(255, 255, 255, 255))
    pic.convert("RGB").save(scratch / "ground-map.jpg", quality=90)
    vis = draw_model(im, new["lat"], new["lon"], new["eye_height_m"], x, FRAMES["cover"]["d_max"], canopy)
    diff = (vis != im).any(axis=2)
    thick = cv2.dilate(np.where(diff[:, :, None], vis, 0).astype(np.uint8), np.ones((5, 5), np.uint8))
    out = np.where(thick.any(axis=2)[:, :, None], thick, im).astype(np.uint8)
    out = np.ascontiguousarray(out)
    u, v, has, dist = bf["line"]
    o = np.argsort(u)
    for a, b in zip(o[:-1], o[1:]):
        if has[a] and has[b]:
            cv2.line(out, (int(u[a]), int(v[a])), (int(u[b]), int(v[b])), (0, 255, 255), 6, cv2.LINE_AA)
    for cx_, cy_ in bpx[::12]:
        cv2.circle(out, (int(cx_), int(cy_)), 5, (255, 235, 0), -1)
    Image.fromarray(out).resize((1600, round(1600 * im.shape[0] / im.shape[1])), Image.LANCZOS).save(scratch / "cover-ground.jpg", quality=88)
    log(f"ground: wrote {scratch / 'ground-map.jpg'} and {scratch / 'cover-ground.jpg'}")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="wyoming_island_poses", description=__doc__.split("\n\n")[0])
    ap.add_argument("--ground", action="store_true", help="the cover solved again on ground a horse can stand on, from "
                    "the record already written (nothing else is solved; see `ground_solve`)")
    ap.add_argument("--scratch", default=str(Path(tempfile.gettempdir()) / "wyoming-island-poses"))
    ap.add_argument("--only", default="", help="comma-separated frames to solve again (any of ORDER: gate,rays,...,river); "
                    "the others are kept from the record already written")
    ap.add_argument("--fresh", action="store_true", help="ignore the cached searches in the scratch folder")
    ap.add_argument("--jobs", type=int, default=max(1, min(10, (os.cpu_count() or 2) - 2)))
    ap.add_argument("--fetch-summits", action="store_true", help="network: the named mountains again from Wikidata")
    ap.add_argument("--summits", default="", help="a JSON file of named mountains as --fetch-summits would fetch them")
    args = ap.parse_args(argv)
    scratch = Path(args.scratch)
    scratch.mkdir(parents=True, exist_ok=True)
    if args.ground:
        ground_solve(scratch, args.jobs)
        return 0
    only = [s for s in args.only.split(",") if s] or ORDER
    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.is_file() else {}
    gate = gate_position()
    summits = old.get("summits")
    if args.summits:
        summits = json.loads(Path(args.summits).read_text(encoding="utf-8"))
    elif args.fetch_summits or not summits:
        try:
            summits = fetch_summits(gate[0], gate[1])
        except Exception as err:  # the range record's peaks still name the Tetons
            log(f"poses: Wikidata's mountains not fetched ({err}); only the range record's peaks are named")
    table = summit_table(summits)
    titles = {n: content_photo(FRAMES[n]["id"])["title"] for n in ORDER}
    frames = {f["slug"]: f for f in old.get("frames", [])}
    validation = old.get("validation")
    ctx = {}
    t0 = time.time()
    for name in ORDER:
        if name not in only and name in frames:
            continue
        log(f"poses: {name} ({titles[name]})")
        if name == "gate":
            rec, validation, c = solve_gate(scratch, args.fresh, args.jobs)
        elif name == "cover":
            r = frames.get("rays")
            if not r:
                raise SystemExit("the cover is searched round the rays frame's eye: solve rays first")
            rec, c = solve_cover(scratch, args.fresh, args.jobs, (r["lat"], r["lon"]))
        else:
            rec, c = solve_far(name, scratch, args.fresh, args.jobs)
        h, w = c["im"].shape[:2]
        seen = seen_summits(table, c["lat"], c["lon"], c["m"].eye, c["x"], w, h, c["m"], c["pts"], c["canopy"])
        keep = [s for s in seen if s["on_skyline"] and (s["photo_skyline_v"] is not None or name == "cover")]
        rec["radial_distortion_check"] = distortion_check(c["pts"], c["m"], c["x"], w)
        rec["peaks"] = keep
        rec["peaks_what"] = ("named summits the camera puts on the picture's skyline: `pixel` is where the model puts the "
                             "summit, `photo_skyline_v` the row of the photograph's own skyline in that column")
        rec = {"slug": name, "title": titles[name], **rec, "note": NOTES[name]}
        rec["confidence"] = confidence(name, rec)
        if name in NEW:  # the island's own frame, as the first five carry it (written for them on 7 October)
            conv = abs(rec["lon"] - gate[1]) * math.sin(math.radians(rec["lat"]))
            rec["enu"] = {**record_enu(rec["lat"], rec["lon"], FRAMES[name]["eye_m"]),
                          "_readme": ("In record.json frame (ENU at the gate). Heading is degrees from true north at the "
                                      f"spot; here it differs from the frame azimuth by {conv:.2f} degrees.")}
            lc = land_cover_check(rec)
            if lc:
                rec["land_cover_check"] = lc
        canvas = draw_model(c["im"], c["lat"], c["lon"], FRAMES[name]["eye_m"], c["x"], FRAMES[name]["d_max"], c["canopy"])
        if c.get("water") is not None:
            canvas = canvas.copy()
            canvas[c["water"] > 0] = (0, 255, 255)
        write_overlays(name, scratch, c["im"], canvas, thin_labels(keep, w), c["pts"])
        frames[name] = rec
        ctx[name] = c
        log(f"poses: {name}: {rec['from_gate']['distance_m']} m from the gate toward {rec['from_gate']['bearing_deg']}, heading "
            f"{rec['heading_deg']}, hfov {rec['hfov_deg']}, residual {rec['residual']['rms_px']} px RMS "
            f"({rec['residual']['median_abs_px']} median); {len(keep)} summits named ({time.time() - t0:.0f} s)")
    clock_rec = old.get("clock")
    if "rays" in ctx:
        c = ctx["rays"]
        clock_rec, _p = clock(scratch, frames["rays"], c["x"], c["m"], c["im"])
        clock_rec["verdict"] = clock_verdict(clock_rec)
        log("poses: clock: " + clock_rec["verdict"])
        try:
            clock_rec["evening_check"] = evening_check(gate)
            log("poses: clock, second check: " + clock_rec["evening_check"]["verdict"])
        except (SystemExit, KeyError, StopIteration) as err:
            log(f"poses: the evening check was not made ({err})")
    # the sheet
    sheet_poses = {}
    hill_e, hill_n = frames["cover"]["from_gate"]["east_m"], frames["cover"]["from_gate"]["north_m"]
    for name in ORDER:
        f = frames[name]
        u = (f["position"].get("uncertainty") or {})
        # the inset enlarges the 11 August hill: frames well above the valley and within 1.5 km of the cover
        on_hill = (f["from_gate"]["above_gate_m"] > 60.0
                   and math.hypot(f["from_gate"]["east_m"] - hill_e, f["from_gate"]["north_m"] - hill_n) < 1500.0)
        sheet_poses[name] = {"lat": f["lat"], "lon": f["lon"], "heading_deg": f["picture_centre"]["heading_deg"],
                             "hfov_deg": f["hfov_deg"], "_cells": u.get("cells_east_north_m_from_gate", []),
                             "_cell_step": u.get("grid_step_m", 0.0), "_hill": on_hill,
                             "_alt": (((u.get("river") or {}).get("ride") or {}).get("set_aside") or {}).get(
                                 "cells_east_north_m_from_gate", [])}
    fixes = phone_fixes()
    sheet, extent = where_sheet(scratch, sheet_poses, gate, titles, fixes)
    doc = {
        "$comment": "Written by pipeline/wyoming_island_poses.py; do not edit by hand.",
        "what": (f"Where each of {len(ORDER)} Wyoming photographs was taken and where its camera pointed, solved from the "
                 "photograph's far skyline against the USGS 3DEP 1/3 arc-second elevation model. The D7500 recorded no "
                 "positions: every position here but the gate's is an inference with a stated region, not a record."),
        "conventions": {"heading_deg": "of the optical axis, degrees clockwise from true north",
                        "pitch_deg": "of the optical axis, positive above the horizon",
                        "roll_deg": ("positive when the camera is turned anticlockwise about its axis as seen from behind "
                                     "it (the horizon in the picture then falls to the right)"),
                        "hfov_deg, vfov_deg": "the picture's angular width and height through the principal point",
                        "pixel": "(u, v) from the top left of the image at the stated size",
                        "picture_centre": "the direction of the picture's middle pixel (the optical axis where the crop is centred)",
                        "east_north_m_from_gate": "metres east and north of the gate on the local tangent plane"},
        "method": {"skyline_of_the_photograph": _para("\n1. ", "\n2. "), "skyline_of_the_model": _para("\n2. ", "\n3. "),
                   "camera": _para("\n3. ", "\n4. "), "position": _para("\n4. ", "\nConventions"),
                   "refraction_k": wr.K_REFRACTION, "earth_radius_m": wr.R_EARTH, "margin": MARGIN,
                   "truncation": "the residual is truncated at 1/365 of the picture's width (6 px at 2200)",
                   "focal_tolerance": F_TOL},
        "gate": {"lat": gate[0], "lon": gate[1], "ground_m": round(ground_m(*gate), 1),
                 "from": "the phone's GPS in the gate photograph (content.json)"},
        "validation": validation,
        "phone_fixes": [{**f, "east_m": round(enu(gate[0], gate[1], f["lat"], f["lon"])[0]),
                         "north_m": round(enu(gate[0], gate[1], f["lat"], f["lon"])[1]),
                         "what": "another Wyoming photograph with the phone's own GPS: where Jack was at that minute"}
                        for f in fixes],
        "frames": [frames[n] for n in ORDER],
        "clock": clock_rec,
        "sheet": {"file": "where.jpg (in the scratch folder; for Jack to confirm or correct each spot)", **extent},
        "summits": summits,
        "dataset": {"dem": json.loads(RANGE_JSON.read_text(encoding="utf-8"))["dataset"]["dem"]},
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    log(f"poses: wrote {OUT.relative_to(ROOT)}; overlays, clock.jpg and {sheet.name} in {scratch}")
    return 0


def land_cover_check(rec):
    """What ESA WorldCover 2021 (the island's own sheet, slab-cover.png, at 10 m) calls the ground at the eye and round
    it, and the first tree cover and water ahead in the picture's middle third: a witness to set against what the
    photograph shows near the camera, recorded and not used to choose. None where the sheet is not baked."""
    from pipeline import wyoming_island as wi

    rec_doc = json.loads(wi.RECORD.read_text(encoding="utf-8"))
    sh = rec_doc["sheets"].get("slab_cover")
    path = ROOT / "site" / "public" / "_islands" / "wyoming" / sh["file"] if sh else None
    if not path or not path.is_file():
        return None
    Image.MAX_IMAGE_PIXELS = None
    cov = np.asarray(Image.open(path))
    W, N0, st = sh["edges"]["west"], sh["edges"]["north"], sh["metres_per_texel"]

    def at(e, n):
        r, c = int((N0 - n) // st), int((e - W) // st)
        return int(cov[r, c]) if 0 <= r < cov.shape[0] and 0 <= c < cov.shape[1] else None

    names = {int(k): v for k, v in sh["classes"].items()}
    e0, n0 = rec["enu"]["east_m"], rec["enu"]["north_m"]
    ring = [at(e0 + r * math.sin(a * RAD), n0 + r * math.cos(a * RAD)) for r in (10.0, 20.0, 30.0) for a in range(0, 360, 30)]
    hd, hf = rec["picture_centre"]["heading_deg"], rec["hfov_deg"]
    ahead = {}
    for code in (10, 80):
        hits = []
        for b in np.linspace(hd - hf / 6.0, hd + hf / 6.0, 9):
            for d in np.arange(10.0, 6000.0, 10.0):
                if at(e0 + d * math.sin(b * RAD), n0 + d * math.cos(b * RAD)) == code:
                    hits.append(float(d))
                    break
        ahead[names[code]] = {"median_m": round(float(np.median(hits))) if hits else None, "of_9_bearings": len(hits)}
    return {"what": ("ESA WorldCover 2021 at 10 m (the island's slab-cover sheet): the class at the eye, the shares on "
                     "rings 10, 20 and 30 m round it, and how far ahead the first tree cover and the first water lie on "
                     "nine bearings across the picture's middle third. It calls the sage flat grassland and much of the "
                     "Snake's gravel bare; a witness, not used to choose"),
            "at_eye": names.get(at(e0, n0)), "within_30_m": {names.get(k, str(k)): round(ring.count(k) / len(ring), 2)
                                                             for k in sorted(set(ring), key=lambda q: -ring.count(q))},
            "first_ahead": ahead}


def _para(a, b):
    """One numbered paragraph of the module's docstring, as a single line."""
    return " ".join(__doc__.split(a)[1].split(b)[0].split())


def thin_labels(seen, w):
    """For drawing: the range record's summits first, then others, none within a twentieth of the width of one kept."""
    kept = []
    for s in sorted(seen, key=lambda q: (not q["qid"] in _RANGE_QIDS(), -q["angle_deg"])):
        if all(abs(s["pixel"][0] - k["pixel"][0]) > w / 22 for k in kept):
            kept.append(s)
    return sorted(kept, key=lambda q: q["pixel"][0])


def _RANGE_QIDS():
    if not hasattr(_RANGE_QIDS, "v"):
        _RANGE_QIDS.v = {q["qid"] for q in json.loads(RANGE_JSON.read_text(encoding="utf-8"))["peaks"]}
    return _RANGE_QIDS.v


def clock_verdict(c):
    cam, brief, sh = c["hours"]["camera"], c["hours"]["brief"], c["shafts"]
    lo, hi = sh["lean_within_10pc_of_best_deg"]
    return (f"The shafts point at neither hour's sun. They lean {sh['lean_at_centre_deg']:+.0f} degrees from vertical at the "
            f"middle of the range's face (anywhere from {lo:+.0f} to {hi:+.0f} scores within a tenth of the best), their top "
            f"to the right; sunbeams must lie on lines through the sun, which at 15:44:47 stood at azimuth "
            f"{cam['sun_azimuth_deg']}, altitude {cam['sun_altitude_deg']} (lean {cam['sunbeam_lean_at_centre_deg']:+.1f}) and "
            f"at 14:44:47 at azimuth {brief['sun_azimuth_deg']}, altitude {brief['sun_altitude_deg']} (lean "
            f"{brief['sunbeam_lean_at_centre_deg']:+.1f}): both to the left, and only "
            f"{abs(cam['sunbeam_lean_at_centre_deg'] - brief['sunbeam_lean_at_centre_deg']):.1f} degrees apart, less than the "
            f"measure can resolve. Lines through either sun explain {cam['score']:.2f} and {brief['score']:.2f} of the "
            f"shafts' pattern against {sh['score']:.2f} for the measured lines (and {sh['score_floor']:.2f} for a typical "
            "wrong direction). So this photograph does not support one hour over the other; the shafts are not beams "
            "from the sun (they hang like rain under the cloud), and the clock has to be settled another way.")


if __name__ == "__main__":
    sys.exit(main())
