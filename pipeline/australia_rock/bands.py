"""bands.py: the beds of A, B, C and the mainland cliff as heights AHD, read off the cover at the solved camera.

Band boundaries are read by eye on zoomed crops of the 3200 px cover (rows below), cross-checked against frame 06
(DXR, 2023, CC BY-SA 4.0, looked at only) at matched scale: every boundary listed was found in both. Heights: the row's
ray meets a vertical plane at the stack's surveyed camera-facing face (B 595 m, C 796 m: the first survey cell above 1 m
along the ray at mid-height; A at its centre, 815 m) perpendicular to the line of sight. Cliff boundaries: rays cast to
the VCDEM 2021 'filled' surface. Ledges and notches: steps in the traced silhouette (silhouettes_stacks.json).
Dip: a bed line tracked across C and B (darkest row under the marker ledge per 10 px column), fitted, converted.
Colours: sRGB of the published cover (as shown), median of each band's box on its lit and its shaded side."""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rockcam import *

P = load_photo()
S = json.load(open(os.path.join(HERE, "silhouettes_stacks.json")))
FACE = {"A": 815.0, "B": 595.0, "C": 796.0}


def face_centre(sid):
    c = np.array(S[sid]["survey"]["centre_en_m"]); O = eye()[:2]
    los = (c - O) / np.linalg.norm(c - O)
    return O + los * FACE[sid]


def h_at(sid, u, v):
    lat, h, D, b = to_plane(np.asarray(u, float), np.asarray(v, float), face_centre(sid))
    return h


def m_per_px(sid, u, v):
    c = face_centre(sid)
    l, h, _, _ = to_plane(np.array([u, u + 1.0, u]), np.array([v, v, v + 1.0]), c)
    return abs(l[1] - l[0]), abs(h[2] - h[0])


def colour(box):
    u0, v0, u1, v1 = box
    px = P[v0:v1, u0:u1].reshape(-1, 3)
    return [int(x) for x in np.median(px, 0)]


# (name, top row, bottom row, character, form, lit box cols, shaded box cols, 06 rows) ; rows at the stack's reference column
BANDS = {
    "B": dict(col=1265, lit=(1235, 1280), lit_low=(1250, 1300), shade=(1168, 1192), shade_low=(1150, 1185), ref06="frame 06 rows: crown 248, marker ledge 557, waterline 745 (scale 0.76 of 06 to the cover)", rows=[
        ("cap", 565, 600, "red-brown crumbly karstified top (Hesse Clay remnant on the karst surface; pitted, dark-stained on the shaded side)", "rounded crown, pitted", "06: 248-300"),
        ("upper yellow tower", 600, 648, "yellow grainstone (yellow Port Campbell Limestone), well bedded", "tower set back on the right; small overhang at its foot", "06: 300-358"),
        ("thin-bedded plates", 648, 677, "thin hard beds between soft beds: a stack of plates (soft notching beds)", "plates stand proud about 1 m on the left; notches between them", "06: 358-395"),
        ("middle yellow", 677, 793, "yellow grainstone, homogeneous, faint bedding every 1-2 m, one vertical joint", "steps out twice on the right (rows 735-750 and 765-780)", "06: 395-555"),
        ("marker ledge", 793, 797, "the hard top of the marker horizon (Gallagher's correlative marker, top of the grey unit)", "a shelf: the lower block is wider by 3.6 m on the right and 0.7 m on the left", "06: 555-560"),
        ("pitted burrowed band", 797, 830, "bioturbated grey-to-yellow wackestone (the marker horizon), yellow-brown with dark pits", "flush with the lower block; pitted", "06: 560-600 (vivid yellow-orange in 06's morning light)"),
        ("grey lower", 830, 885, "grey clay-rich packstone/grainstone (grey Port Campbell Limestone), thinly bedded", "flares outward toward the foot", "06: 600-690"),
        ("wet foot and notch", 885, 943, "dark wet grey limestone; a cave-notch at the right of the foot", "undercut: cave mouth about 11 m wide, 5-7 m high at the right foot; wave-cut skirt", "06: 690-745 (the arch-like cave at the right foot)"),
    ]),
    "C": dict(col=1500, lit=(1575, 1640), lit_low=(1590, 1650), shade=(1395, 1440), shade_low=(1395, 1440), ref06="frame 06 rows: crown 228, marker ledge 485 (green tufts on its right end), waterline 625", rows=[
        ("cap", 546, 588, "red-brown dome of clay and ferricrete rubble (Hesse Clay cap) on the karstified top", "dome, 4-6 m thick at the crown", "06: 228-290"),
        ("upper yellow", 588, 627, "yellow grainstone; a pale smooth wall under the dome on the right", "ledge at its base stands proud about 2 m on the left (rows 615-627)", "06: 290-340"),
        ("dark-streaked yellow beds", 627, 691, "yellow grainstone with dark lichen-streaked bed partings every 1-1.5 m", "thinly bedded; ends in a proud bed at rows 677-691", "06: 340-420"),
        ("notched band", 691, 733, "softer beds between two hard beds", "cut back about 1.6 m on the left (a waist notch)", "06: 420-485"),
        ("marker ledge", 733, 737, "hard top of the marker horizon", "shelf: proud 1.2 m on both sides; green tufts on it in 06", "06: 485"),
        ("pitted burrowed band", 737, 760, "bioturbated wackestone, pitted, yellow-brown with dark streaks", "flush", "06: 485-520"),
        ("cream-grey", 760, 800, "grey-to-cream grainstone, faint beds", "flush", "06: 520-560"),
        ("grey lower and foot", 800, 848, "grey clay-rich limestone, dark and wet at the foot", "undercut at the left foot by 2.5-4 m (rows 829-848)", "06: 560-625 (the big undercut at the left foot)"),
    ]),
    "A": dict(col=975, lit=(985, 1000), lit_low=(1000, 1030), shade=(950, 965), shade_low=(962, 980), ref06="frame 06: A at 500-650 x 355-620", rows=[
        ("cap plate", 655, 662, "a thin hard plate at the top, overhanging left", "overhangs the block below by 1-2 m on the left", "06: 360-370"),
        ("upper block", 662, 704, "yellow grainstone, bedded", "leans left (seaward)", "06: 370-425"),
        ("overhang bed", 704, 707, "a hard bed under the upper block", "the block above overhangs 1.6 m on the left; a ledge 1.4 m proud on the right", "06: 425-430"),
        ("middle block", 707, 749, "yellow grainstone, thin bed partings", "narrow waist", "06: 430-490"),
        ("marker ledge", 749, 752, "the marker horizon's hard top", "shelf 4.4 m proud on the right, 1 m on the left", "06: 490-495"),
        ("dark burrowed band", 752, 790, "pitted, dark-stained wackestone", "flush", "06: 495-540"),
        ("grey lower", 790, 830, "grey clay-rich limestone", "flush, slight taper inward downward on the left", "06: 540-590"),
        ("wet foot", 830, 845, "dark wet limestone on a rock apron", "notched at the foot, apron spreads 2-3 m left", "06: 590-615"),
    ]),
}

# cliff: rows at three columns (u), read on the shaded face; heights by ray cast to the survey
CLIFF = [
    ("brink: top of the limestone face (base of the brown cap)", {2300: 648, 2620: 655, 2900: 662}),
    ("dark bed line (upper)", {2300: 775, 2620: 780, 2900: 790}),
    ("dark bed pair (mid-upper)", {2300: 838, 2620: 845, 2900: 855}),
    ("dark bed line", {2300: 885, 2620: 890, 2900: 902}),
    ("base of the gold upper face / top of the pale bed", {2300: 1035, 2620: 1040, 2900: 1055}),
    ("base of the pale bed: overhang, the gold-to-grey change", {2300: 1095, 2620: 1100, 2900: 1110}),
]


def track_line(v0, v1, u0, u1, step=10, half=4):
    us, vs = [], []
    for u in range(u0, u1, step):
        L = P[v0:v1, u - half:u + half].astype(float).mean(axis=(1, 2))
        L = np.convolve(L, np.ones(3) / 3, mode="same")
        i = int(np.argmin(L[1:-1])) + 1
        us.append(u); vs.append(v0 + i)
    return np.array(us, float), np.array(vs, float)


def dip(sid, v0, v1, u0, u1):
    us, vs = track_line(v0, v1, u0, u1)
    k = np.polyfit(us, vs, 1); res = vs - np.polyval(k, us); keep = np.abs(res) < 3
    k = np.polyfit(us[keep], vs[keep], 1)
    ua, ub = us[keep][0], us[keep][-1]
    c = face_centre(sid)
    lat, h, D, brg = to_plane(np.array([ua, ub]), np.polyval(k, [ua, ub]), c)
    ang = np.degrees(np.arctan2(h[0] - h[1], lat[1] - lat[0]))  # + = lower on the left (left points to bearing brg-90)
    return dict(columns=[int(ua), int(ub)], rows_fit=[round(float(np.polyval(k, ua)), 1), round(float(np.polyval(k, ub)), 1)],
                points_used=int(keep.sum()), across_m=round(float(lat[1] - lat[0]), 1), drop_left_m=round(float(h[1] - h[0]), 2),
                apparent_dip_deg_down_to_left=round(float(-ang), 2), left_points_to_bearing=round((brg - 90) % 360, 1))


def main():
    out = {"$comment": __doc__, "stacks": {}, "cliff": {}, "dip": {}}
    for sid, spec in BANDS.items():
        rows = []
        for name, r0, r1, char, form, ref in spec["rows"]:
            h0 = float(h_at(sid, spec["col"], r1)); h1 = float(h_at(sid, spec["col"], r0))
            low = r0 >= {"B": 793, "C": 733, "A": 749}[sid]
            lit = spec["lit_low"] if low else spec["lit"]; sh = spec["shade_low"] if low else spec["shade"]
            ra, rb = r0 + 1, max(r0 + 2, r1 - 1)
            rows.append(dict(band=name, bottom_m_ahd=round(h0, 1), top_m_ahd=round(h1, 1), thickness_m=round(h1 - h0, 1),
                             rows_3200=[r0, r1], character=char, form=form, frame06=ref,
                             srgb_lit=colour((lit[0], ra, lit[1], rb)), srgb_shaded=colour((sh[0], ra, sh[1], rb))))
        mpx = m_per_px(sid, spec["col"], 0.5 * (spec["rows"][0][1] + spec["rows"][-1][2]))
        out["stacks"][sid] = dict(name=S[sid]["name"], reference_column=spec["col"], face_plane_range_m=FACE[sid],
                                  metres_per_px=[round(mpx[0], 3), round(mpx[1], 3)], cross_check=spec["ref06"], bands=rows,
                                  uncertainty_m="boundary read +-2 px (B +-0.3 m, A/C +-0.4 m) on top of the camera's +-0.7 m common to all heights")
        print(sid, [(b["band"], b["bottom_m_ahd"], b["top_m_ahd"]) for b in rows])
    G = Grid("filled")
    for name, cols in CLIFF:
        us = np.array(list(cols.keys()), float); vs = np.array(list(cols.values()), float)
        hit = raycast_pixels(G, us, vs, tmax=800)
        pts = []
        for u, v, x in zip(us, vs, hit):
            lat, lon = en_to_ll(x[0], x[1])
            pts.append(dict(px=[int(u), int(v)], m_ahd=round(float(x[2]), 1), lat=round(float(lat), 6), lon=round(float(lon), 6),
                            range_m=round(float(np.hypot(x[0] - CAM[0], x[1] - CAM[1])), 1)))
        out["cliff"][name] = pts
        print("cliff", name, [p["m_ahd"] for p in pts])
    out["dip"]["C marker ledge shadow line"] = dip("C", 736, 752, 1400, 1650)
    out["dip"]["B marker ledge shadow line"] = dip("B", 795, 806, 1165, 1300)
    out["dip"]["C dark bed under the notched band"] = dip("C", 720, 734, 1400, 1640)
    for k, v in out["dip"].items(): print(k, v)
    json.dump(out, open(os.path.join(HERE, "bands_raw.json"), "w"), indent=1)


if __name__ == "__main__":
    main()
