"""The town's own ground inside High places' village inlay: where the steep ground between the houses is a garden bank
or a retaining wall, not the mountain's bare rock (Jack, November 6, N55: "the mountain is eating the town").

Why. The survey's rock rule (island_high_places.py: steep ground with no canopy is bare rock) is right on the wall
above the town and wrong inside it: round the houses the canopy is cleared (near_built, so a roof never reads as a
tree), so every steep yard, garden bank and retaining wall between the houses came out as the cliffs' pale limestone,
and from the water the town looked swallowed by its mountain. Hallstatt's steep ground among its houses is gardens and
wooded banks (his setup photograph 0428-002: the bank by his tripod is bushes and ivy to the water) and masonry: the
1 m terrain model smears every retaining wall and every house's lake wall into a ramp of 55 to 85 degrees.

What. One 8-bit raster on the inlay's grid, `fabric.png` (grey; the island reads it into the inlay's light texture's
blue channel, cut.ts), coded as one value so a single bilinear read carries both:
    0           the mountain's own ground (the rock rule stands)
    1..128      the town's fabric, rising to 128 within FABRIC_M of a building or a street: steep ground is a bank of
                grass and scrub, never bare rock
    129..255    masonry: the fabric's ground steeper than WALL_DEG, a retaining wall's face (the town's stone)
Water is 0. The file is written beside the inlay's own (bowl-village/inlay/fabric.png); nothing else changes.

    pipeline/.venv/bin/python -m pipeline.island_high_places_fabric [--public <site/public>]
"""
import argparse
import json
import math
from pathlib import Path

import cv2
import numpy as np

from . import island_high_places as hp
from . import island_high_places_ortho as ortho
from . import island_high_places_stair as stair

#: metres from a building's footprint or a street's centreline that are wholly the town's fabric
FABRIC_M = 12.0
#: and the fade beyond it to the mountain's own ground
FADE_M = 8.0
#: a street counts as the town's fabric within this many metres of a building
STREET_NEAR_M = 30.0
#: ground in the fabric steeper than this is a wall's face (a soil bank stands up to about 45-50 degrees; the survey
#: smears a vertical wall into 60-85)
WALL_DEG = 58.0
#: steep ground whose steep zone is wider than twice this is a rock face, not a wall
WALL_HALF_M = 2.0
#: the bed under his tripod: metres under the lake, flat out to the first radius, back to the survey by the second
TRIPOD_BED = -0.40
TRIPOD_R = (1.9, 3.0)
#: a broad steep zone with less height than this inside the town is the town's masonry or a bank (Maria am Berg's
#: terrace, the yards stepped up the slope), not the mountain's face; the face behind the upper town stands 66 m
FACE_SPAN_M = 30.0
#: a narrow steep bank more than this far under the wall's top is the bank's own planting, not masonry: a retaining
#: wall holds a terrace a few metres; the 8-9 m bank below Gosaumühlstraße is bushes and ivy (0428-002)
WALL_TALL_M = 3.0
#: street widths (metres) by OSM class, for the raster
WIDTH = {"primary": 7, "secondary": 6, "tertiary": 6, "residential": 5, "unclassified": 5, "service": 4,
         "living_street": 4, "pedestrian": 4, "footway": 2.5, "path": 2, "steps": 2, "track": 3, "cycleway": 2.5}


def bake(public: Path, log=print):
    d = public / "_islands" / "high-places" / "bowl-village" / "inlay"
    meta = json.loads((d / "heights.json").read_text())
    w, h = meta["width"], meta["height"]
    # the survey's own heights (kept the first time: the stair's carve below is made from them every time)
    orig = d / "heights.orig.bin"
    if not orig.exists():
        orig.write_bytes((d / "heights.bin").read_bytes())
    raw = np.fromfile(orig, dtype="<u2").reshape(h, w)
    ground = meta["min_m"] + raw.astype(np.float64) * (meta["max_m"] - meta["min_m"]) / 65535
    outer = json.loads((d.parent / "heights.json").read_text())["inlay"]
    e0, n0 = outer["extent_map_m"]["east"][0], outer["extent_map_m"]["north"][0]
    cell = meta["cell_m"][0]
    # the inlay's grid: row r is map east e0 + r, column c is map north n0 + c (row 0 its far edge, -z; world
    # x = north + 1200, z = east + 200 on bowl-village; samples on the border)
    def px(e, n):
        return np.stack([(np.asarray(n) - n0) / cell, (np.asarray(e) - e0) / cell], -1)

    sub = 4
    built = np.zeros((h, w), np.uint8)
    street = np.zeros((h, w), np.uint8)
    for el in hp.load_osm():
        if el.get("type") != "way" or not el.get("geometry"):
            continue
        t = el.get("tags", {})
        xy = np.array([hp.ll_to_xy(g["lat"], g["lon"]) for g in el["geometry"]])
        p = px(xy[:, 0], xy[:, 1])
        if not ((p[:, 0] > -50) & (p[:, 0] < w + 50) & (p[:, 1] > -50) & (p[:, 1] < h + 50)).any():
            continue
        q = np.round(p * (1 << sub)).astype(np.int32)[None]
        if "building" in t and len(p) >= 4:
            cv2.fillPoly(built, q, 255, shift=sub)
        elif t.get("highway") in WIDTH and t.get("tunnel") not in ("yes", "building_passage"):
            cv2.polylines(street, q, False, 255, max(1, int(round(WIDTH[t["highway"]] / cell))), shift=sub)
    # the steps he went down to the water (island_high_places_stair.py): designed on the survey's ground, then carved
    def ground_at(e, n):
        r, c = (e - e0) / cell, (n - n0) / cell
        r0, c0 = int(np.clip(math.floor(r), 0, h - 2)), int(np.clip(math.floor(c), 0, w - 2))
        fr, fc = r - r0, c - c0
        v = ground[r0:r0 + 2, c0:c0 + 2]
        return float(v[0, 0] * (1 - fr) * (1 - fc) + v[0, 1] * (1 - fr) * fc + v[1, 0] * fr * (1 - fc) + v[1, 1] * fr * fc)
    def built_at(e, n):
        r, c = int(round((e - e0) / cell)), int(round((n - n0) / cell))
        return bool(0 <= r < h and 0 <= c < w and built[r, c])
    sdoc = stair.design(ground_at, built_at, log)
    carved = ground.copy()
    for e, n, y, half in stair.footprint(sdoc):
        rr = int(math.ceil(half / cell)) + 1
        r0, c0 = int(round((e - e0) / cell)), int(round((n - n0) / cell))
        for r in range(r0 - rr, r0 + rr + 1):
            for c in range(c0 - rr, c0 + rr + 1):
                if 0 <= r < h and 0 <= c < w and math.hypot((r - r0) * cell, (c - c0) * cell) <= half + 0.5 * cell:
                    carved[r, c] = min(carved[r, c], y - 0.06)
    # the water his tripod stands in (where-i-stood, November 6: the Befree's legs at their 54 degree stop need the bed
    # about 0.35 m under the lake within 0.5 m of the column, and the survey's bed there rises from 0.33 m under the lens
    # to 0.15 m on the bank's side; his IMG_1917 has the legs at a moderate angle in clear water): a shallow hollow,
    # TRIPOD_BED deep out to TRIPOD_R[0] from the lens, easing back to the survey by TRIPOD_R[1] (wide enough that the
    # ground's 2 m drawn vertices round the column are as deep), never raising the bed
    le, ln = stair.LENS
    for r in range(h):
        for c in range(w):
            dd = math.hypot(e0 + r * cell - le, n0 + c * cell - ln)
            if dd < TRIPOD_R[1]:
                t = min(max((dd - TRIPOD_R[0]) / (TRIPOD_R[1] - TRIPOD_R[0]), 0.0), 1.0)
                s = t * t * (3 - 2 * t)
                carved[r, c] = min(carved[r, c], TRIPOD_BED * (1 - s) + carved[r, c] * s)
    log(f"stair: carved {(carved < ground - 0.01).sum()} m2, deepest {np.max(ground - carved):.2f} m")
    (d / "stair.json").write_text(json.dumps(sdoc, indent=1) + "\n")
    ground = carved
    enc = np.clip(np.round((ground - meta["min_m"]) / (meta["max_m"] - meta["min_m"]) * 65535), 0, 65535).astype("<u2")
    enc.tofile(d / "heights.bin")
    water = ground < 0.05
    # a street is the town's only among its houses (the forest's tracks and the zigzag paths up the wall are not)
    near = cv2.distanceTransform((built == 0).astype(np.uint8), cv2.DIST_L2, 5) * cell < STREET_NEAR_M
    town = ((built > 0) | ((street > 0) & near)).astype(np.uint8)
    dist = cv2.distanceTransform(1 - town, cv2.DIST_L2, 5) * cell
    fabric = np.clip(1 - (dist - FABRIC_M) / FADE_M, 0, 1)
    fabric = cv2.GaussianBlur(fabric.astype(np.float32), (0, 0), 1.5)
    gy, gx = np.gradient(ground, cell)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    # what the ground is covered with from above (basemap.at's orthophoto: island_high_places_ortho.py): green where
    # there are leaves or grass, bare where there is stone. It overrules the survey's rock rule in the inlay (November
    # 6, the proxy's walk: pale limestone left beside Maria am Berg and up the slope behind Gosaumühlstraße, where the
    # photograph is gardens and wooded bank).
    _, green, bare = ortho.cover(meta, log)
    green = green.astype(np.float64)
    # a wall is narrow: the survey smears it over a metre or three between two flatter terraces. Steep ground wider
    # than that is a rock face if it is tall (the mountain's face behind the upper town), the town's masonry or a bank
    # if it is not (Maria am Berg's terrace, the yards stepped up the slope)
    sharp = (slope > WALL_DEG - 4).astype(np.uint8)
    inner = cv2.distanceTransform(sharp, cv2.DIST_L2, 5) * cell           # metres to the steep zone's edge
    half = cv2.dilate(inner, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))  # the zone's half width near here
    face = np.clip((half - WALL_HALF_M) / 1.5, 0, 1) * sharp                # a broad face
    nz, lab, _, _ = cv2.connectedComponentsWithStats(sharp, connectivity=8)
    span = np.zeros(nz)
    for i in range(1, nz):
        k = lab == i
        if k.sum() >= 4:
            span[i] = ground[k].max() - ground[k].min()
    tall = (span[lab] >= FACE_SPAN_M) & (sharp > 0)
    face_mtn = face * tall                                                  # the mountain's own face: rock
    face_town = face * ~tall                                                # the town's: masonry, or a bank where green
    face_mtn = cv2.GaussianBlur(cv2.dilate(face_mtn.astype(np.float32), np.ones((3, 3), np.uint8)), (0, 0), 1.5)
    face_town = cv2.GaussianBlur(cv2.dilate(face_town.astype(np.float32), np.ones((3, 3), np.uint8)), (0, 0), 1.0)
    fabric = fabric * (1 - np.clip(face_mtn * 1.5, 0, 1) * (1 - green))
    # outside the fabric too: where the rock rule would stand (cover R, or steep with no surveyed canopy) and the
    # photograph is green, the ground is a bank (grass, scrub), not the cliff's bare skin
    cov = cv2.imread(str(d / "cover.png"), cv2.IMREAD_COLOR)[..., 2].astype(np.float64) / 255
    can = cv2.imread(str(d / "canopy.png"), cv2.IMREAD_GRAYSCALE).astype(np.float64) * 0.25
    ruled = np.maximum(np.clip((cov - 0.25) / 0.45, 0, 1), (slope > 38) * (can < 2.0))
    planted = cv2.GaussianBlur((ruled * np.clip((green - 0.35) / 0.3, 0, 1)).astype(np.float32), (0, 0), 1.5)
    town_fab = fabric                                                       # masonry only in the town's own fabric
    fabric = np.maximum(fabric, planted * (1 - face_mtn * (1 - green)))
    # a wall's face: steep and narrow, in the fabric, not under a roof (the house's own walls stand there), and no
    # more than WALL_TALL_M under its top: a retaining wall holds a terrace a few metres; a steep bank taller than that
    # is the bank's own planting below the wall (the 8-9 m bank below Gosaumühlstraße: bushes and ivy, 0428-002; the
    # orthophoto cannot see it, its 3-4 m lie under the road's edge from above)
    top = cv2.dilate(ground.astype(np.float32), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    deep = np.clip((top - ground - WALL_TALL_M) / 1.5, 0, 1)
    wall = np.clip((slope - WALL_DEG) / 8.0, 0, 1) * np.clip(town_fab * 2 - 1, 0, 1) * (built == 0) * (1 - deep)
    # and the town's broad steep zones where the photograph is not green, whole: masonry (Maria am Berg's terrace)
    wall = np.maximum(wall, face_town * np.clip(town_fab * 2 - 1, 0, 1) * (built == 0) * (1 - green))
    wall = cv2.GaussianBlur(wall.astype(np.float32), (0, 0), 0.7)
    code = np.where(wall > 0.02, 128 + wall * 127, fabric * 128)
    code[water] = 0
    out = np.clip(np.round(code), 0, 255).astype(np.uint8)
    cv2.imwrite(str(d / "fabric.png"), out)
    meta.setdefault("layers", {})["fabric.png"] = (
        "8-bit grey, same grid (pipeline/island_high_places_fabric.py): 0 the mountain's ground; 1-128 the town's "
        f"fabric (within {FABRIC_M:.0f} m of a building or street, fading over {FADE_M:.0f} m): steep ground is a garden bank, "
        f"not rock; 129-255 a wall's face (the fabric's ground steeper than {WALL_DEG:.0f} degrees, off the roofs)")
    (d / "heights.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n")
    steep = slope > 37
    log(f"fabric: ortho green {np.mean(green > 0.5) * 100:.0f}% of the inlay; planted (rock rule overruled) "
        f"{(planted > 0.5).sum()} m2; town faces {(face_town > 0.5).sum()} m2, mountain faces {(face_mtn > 0.5).sum()} m2")
    log(f"fabric: {(fabric > 0.5).mean() * 100:.0f}% of the inlay is the town's fabric; of its steep ground "
        f"(>37 deg, {(steep & (fabric > 0.5)).sum()} m2) {((wall > 0.5) & steep).sum()} m2 is wall")
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--public", default=str(Path(__file__).resolve().parent.parent / "site" / "public"))
    bake(Path(ap.parse_args().public))
