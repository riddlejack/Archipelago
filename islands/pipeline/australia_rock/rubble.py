"""rubble.py: the 2005 rubble (E), the low flat rock mid-frame (F) and the small rocks, block by block, and the merge of
silhouettes_stacks.json into silhouettes.json.

Blocks are boxed by eye on 2x-3x crops of the 3200 px cover (u0, v0, u1, v1: left, top, right, bottom of what shows above
the water/foam; 'base' is the visible waterline row). Position: the ray through the base's middle meets the water surface
at 0.0 m AHD (the stacks' feet read -0.6 to +1.4 m, mean 0.1 m, on the solved camera). Sizes: pixel extents times the
metres per pixel at that range (distortion's local magnification included). Height above water: top row to base row.
Count and arrangement cross-checked on frame 09 (portengaround, CC BY-SA 2.0, looked at only) and 06."""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rockcam import *

WATER = 0.0

BLOCKS = [
    # id, group, u0, v0, u1, v1(base), shape, note
    ("E1", "E", 635, 1269, 800, 1362, "pyramid", "the big one: a tilted slab block, beds dipping steeply left; dark wet lower third; in 06 and 09 the largest block"),
    ("E2", "E", 790, 1318, 836, 1362, "wedge", "the big one's right shoulder, a separate block leaning on it"),
    ("E3", "E", 817, 1337, 880, 1380, "wedge", "angled block, sunlit top face"),
    ("E4", "E", 612, 1305, 640, 1360, "slabs", "skirt of thin slabs on the big one's left"),
    ("E5", "E", 562, 1330, 635, 1365, "rubble", "three or four low slabs, wet"),
    ("E6", "E", 547, 1365, 595, 1383, "low slab", "low wet slab, foam over it"),
    ("E7", "E", 765, 1365, 815, 1385, "low block", "low rounded block"),
    ("E8", "E", 835, 1383, 880, 1402, "low block", "low block, wet"),
    ("E9", "E", 750, 1392, 805, 1401, "awash slab", "awash, kelp-dark"),
    ("E10", "E", 887, 1295, 1020, 1352, "square block", "the square block: a cuboid of yellow limestone with a flat pitted top, its left face shaded"),
    ("E11", "E", 970, 1290, 1027, 1318, "block", "block behind the square one, dark"),
    ("E12", "E", 910, 1345, 955, 1375, "low block", "under the square block, wet"),
    ("E13", "E", 950, 1340, 1020, 1370, "rubble", "low blocks right of the square one"),
    ("E14", "E", 1020, 1315, 1050, 1347, "block", "small block, dark"),
    ("E15", "E", 1035, 1330, 1120, 1365, "rubble", "several flat blocks, wet, kelp"),
    ("E16", "E", 1065, 1296, 1115, 1310, "flat slab", "flat slab behind, awash"),
    ("E17", "E", 1112, 1310, 1180, 1338, "rubble", "the right end: low blocks at the sand's edge"),
    ("E18", "E", 900, 1370, 915, 1385, "pinnacle", "a small upright piece"),
    ("F", "flat rock", 745, 1112, 953, 1162, "long low reef with a knob", "long low rock awash, a knob about 4.5 m above the water at its right (east) end, the reef 1-2 m; in 06 and 09 the lone rock between E and D"),
    ("S2", "by D", 1522, 1095, 1577, 1103, "low reef", "flat wet reef at D's right foot"),
    ("S3", "by D", 1590, 1080, 1617, 1093, "boulders", "two small rocks right of D, in the swash"),
    ("S4", "by B", 1065, 935, 1125, 955, "ledge", "dark wet ledge at B's left foot (part of B's wave-cut platform)"),
    ("S5", "by A", 1075, 847, 1115, 856, "low rock", "small low rock between A and B (also in 05)"),
]


def main():
    out = {}
    for bid, grp, u0, v0, u1, v1, shape, note in BLOCKS:
        uc = 0.5 * (u0 + u1)
        d = ray_dirs(np.array([uc]), np.array([v1]))[0]
        O = eye()
        # ray meets z = WATER (curvature negligible at < 500 m: 0.02 m)
        t = (WATER - O[2]) / d[2]
        e, n = O[0] + d[0] * t, O[1] + d[1] * t
        D = float(np.hypot(e - O[0], n - O[1]))
        centre = (e, n)
        lat, h, _, brg = to_plane(np.array([u0 - 0.5, u1 + 0.5, uc, uc]), np.array([v1, v1, v0 - 0.5, v1 + 0.5]), centre)
        width = float(lat[1] - lat[0]); height = float(h[2] - h[3])
        # range uncertainty from the water level +-0.7 m
        t2 = (WATER + 0.7 - O[2]) / d[2]; D2 = float(t2 * np.hypot(d[0], d[1]))
        la, lo = en_to_ll(e, n)
        out[bid] = dict(group=grp, px_box=[u0, v0, u1, v1], base_lat_lon=[round(float(la), 6), round(float(lo), 6)],
                        range_m=round(D, 1), range_uncert_m=round(abs(D - D2), 1), bearing_deg=round(brg, 1),
                        width_across_view_m=round(width, 1), height_above_water_m=round(height, 1), shape=shape, note=note)
        print(bid, out[bid]["range_m"], out[bid]["width_across_view_m"], out[bid]["height_above_water_m"], shape)
    S = json.load(open(os.path.join(HERE, "silhouettes_stacks.json")))
    for sid, st in S.items():
        w = st["world"]; H = np.array(w["height_m_ahd"]); mid = 0.5 * (np.array(w["left_m"]) + np.array(w["right_m"]))
        m5 = float(np.interp(5.0, H, mid))
        st["crown"]["middle_at_5m_m"] = round(m5, 2)
        st["crown"]["crown_offset_from_middle_at_5m_m"] = round(st["crown"]["lateral_m"] - m5, 2)
        st["crown"]["note"] = ("lateral offsets across the line of sight; negative = left in the photo = toward bearing "
                               f"{st['line_of_sight']['left_in_photo_points_to_bearing']} (seaward side). The middle at 5 m avoids the foot's skirts and aprons.")
    G = Grid("noblend")
    e33 = None
    # the survey's piece of E: the component above 1 m nearest the projected big block
    from scipy import ndimage
    a = np.nan_to_num(G.a, nan=-1.0); ee, nn = G.en_grid(); lab, k = ndimage.label(a > 1.0)
    E1 = out["E1"]; e1, n1 = ll_to_en(*E1["base_lat_lon"])
    best = None
    for i in range(1, k + 1):
        m = lab == i
        if m.sum() > 5000: continue
        de = np.hypot(ee[m].mean() - e1, nn[m].mean() - n1)
        if best is None or de < best[0]: best = (de, i)
    m = lab == best[1]
    la, lo = en_to_ll(ee[m].mean(), nn[m].mean())
    survey_E = dict(centre_lat_lon=[round(float(la), 6), round(float(lo), 6)], top_m_ahd=round(float(a[m].max()), 2),
                    area_above_1m_m2=round(float(m.sum() * G.dlon * M_LON * G.dlat * M_LAT), 0),
                    distance_from_photo_E1_m=round(float(best[0]), 1))
    doc = {
        "$comment": ("Silhouettes of the rocks in Jack's cover (australia-20260317-003, 3200 px rendition), measured from his photograph "
                     "with the solved camera (pipeline/australia_vantage/solve.json), positions from the VCDEM 2021 survey. "
                     "Stacks A-D: traced at pixel precision (GrabCut masks in masks/, left/right edge every 2 px row, top and bottom "
                     "per column); world terms on the vertical plane through the surveyed centre perpendicular to the line of sight; "
                     "distortion undone with k1 0.99 before any angle. Lateral: + = right in the photo; left points to the bearing given "
                     "(roughly seaward). Heights AHD. Uncertainty: camera +-0.7 m common to all heights (the four stacks' feet read "
                     "-0.6..+1.4 m against sea level); edges +-0.5 px (A, C +-0.1 m; B +-0.08 m; D +-0.05 m across); "
                     "depth of the silhouette off the plane +-(half the stack's depth) x tan(elevation): up to +-0.8 m on B and C at "
                     "mid-height, +-0.1 m at their tops, +-1 m on D. The plane table below the waterline row is the near foot, not the centre "
                     "plane: read heights under +2 m as the foot, which sits at 0 +-0.7 m AHD. E/F/S blocks: see 'blocks' comment."),
        "camera": {"params_array": json.load(open(SOLVE))["params_array"], "source": "pipeline/australia_vantage/solve.json"},
        "water_level_check": {"A": 1.4, "B": -0.6, "C": -0.4, "D": -0.1,
                              "note": "visible foot of each stack cast to the survey's near foot (first cell above 1 m along the ray): the water surface reads 0.1 +-0.8 m AHD; A's foot is hidden in foam"},
        "stacks": S,
        "blocks_comment": __doc__,
        "blocks": out,
        "survey_E": survey_E,
        "frame09_count": ("09 (from the clifftop, looking down the beach) shows the same arrangement: the big tilted block, the square block "
                          "right of it, and 12-16 smaller pieces round and between them, a low wet platform joining them at low water; "
                          "the flat rock F alone between E and D, with its knob at the east end"),
    }
    json.dump(doc, open(os.path.join(HERE, "silhouettes.json"), "w"), indent=1)


if __name__ == "__main__":
    main()
