"""cliff.py: the mainland cliff in the cover, from where it enters at the right edge (about 135 m from the vantage) to the
promontory where it leaves the frame (about 250 m), as lines and features in world terms.

Photo lines are hand-traced on zoomed crops of the 3200 px cover (points below), densified every 4 px and cast from the
solved camera to the VCDEM 2021 'filled' surface. The survey's own brink and foot come from the 'filled' grid: at each 5 m
station along the photographed foot, a profile along the face's outward normal; brink = the landward end of the steep
(>45 deg) part, foot = its seaward end. Where the photographed brink disagrees with the survey's, both are given.
Writes cliff.json."""
import json, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rockcam import *

G = Grid("filled")
GN = Grid("noblend")

# top of the limestone face (base of the brown cap); the gully at u 2935-2990 breaks it
BRINK = [(2028, 640), (2100, 645), (2200, 647), (2300, 648), (2400, 650), (2500, 652), (2600, 655), (2700, 658), (2800, 660),
         (2900, 662), (2932, 665), (2990, 690), (3050, 688), (3100, 690), (3150, 692), (3199, 695)]
# upper edge of the brown cap (where the heath slope begins; ragged soil-slip edge), approximate
CAPTOP = [(2035, 625), (2100, 596), (2200, 598), (2300, 600), (2400, 605), (2500, 610), (2600, 625), (2700, 640), (2800, 643),
          (2900, 645), (3000, 670), (3100, 672), (3199, 675)]
# the face's foot on the beach, or the slump's foot where the green slump covers it (marked)
FOOT = [(2025, 1318, "face"), (2060, 1335, "face"), (2100, 1380, "face"), (2150, 1425, "face"), (2200, 1475, "face"),
        (2250, 1530, "slump"), (2300, 1560, "slump"), (2400, 1620, "slump"), (2500, 1680, "slump"), (2600, 1720, "slump"),
        (2700, 1745, "slump"), (2770, 1755, "face"), (2810, 1830, "face"), (2840, 1900, "face")]


def dense(pts, step=4):
    out = []
    for (a, b), (c, d) in zip(pts[:-1], pts[1:]):
        n = max(1, int(abs(c - a) // step))
        for i in range(n):
            t = i / n; out.append((a + (c - a) * t, b + (d - b) * t))
    out.append(pts[-1])
    return np.array(out, float)


def cast(pts):
    hit = raycast_pixels(G, pts[:, 0], pts[:, 1], tmax=700)
    return hit


def slope_profile(e, n, nx, ny, half=40.0, step=0.5):
    s = np.arange(-half, half + step, step)
    h = G.sample_en(e + nx * s, n + ny * s)
    return s, h


def ll(e, n):
    a, b = en_to_ll(e, n); return [round(float(a), 7), round(float(b), 7)]


def main():
    fh = cast(dense([(u, v) for u, v, _ in FOOT]))
    bh = cast(dense(BRINK))
    ch = cast(dense(CAPTOP))
    kind = []
    fd = dense([(u, v) for u, v, _ in FOOT])
    for u, v in fd:
        k = [x for x in FOOT if x[0] <= u][-1][2]
        kind.append(k)
    ok = np.isfinite(fh[:, 0]) & (np.hypot(fh[:, 0] - CAM[0], fh[:, 1] - CAM[1]) < 400)
    fe, fn, fz = fh[ok, 0], fh[ok, 1], fh[ok, 2]; kind = np.array(kind)[ok]; fu = fd[ok]
    # along-line distance, from the promontory (first point) eastward
    seg = np.hypot(np.diff(fe), np.diff(fn)); s = np.r_[0, np.cumsum(seg)]
    S = np.arange(0, s[-1], 5.0)
    st = []
    bok = np.isfinite(bh[:, 0]) & (np.hypot(bh[:, 0] - CAM[0], bh[:, 1] - CAM[1]) < 400)
    BE, BN, BZ = bh[bok, 0], bh[bok, 1], bh[bok, 2]; Bu = dense(BRINK)[bok]
    for x in S:
        e = np.interp(x, s, fe); n = np.interp(x, s, fn); z = np.interp(x, s, fz)
        i = np.searchsorted(s, x)
        j0, j1 = max(0, i - 6), min(len(s) - 1, i + 6)
        tx, ty = fe[j1] - fe[j0], fn[j1] - fn[j0]; L = math.hypot(tx, ty); tx, ty = tx / L, ty / L
        nx, ny = ty, -tx  # one normal; pick the one pointing to lower ground (seaward)
        sp, hp = slope_profile(e, n, nx, ny)
        if np.nanmean(hp[sp > 10]) > np.nanmean(hp[sp < -10]): nx, ny = -nx, -ny; sp, hp = slope_profile(e, n, nx, ny)
        face_brg = float(bearing(nx, ny))
        # survey brink/foot along the profile (s<0 = landward)
        g = np.gradient(hp, sp); steep = np.degrees(np.arctan(np.abs(g))) > 45
        idx = np.nonzero(steep)[0]
        if idx.size:
            sb, sf = sp[idx[0]], sp[idx[-1]]
            sbh, sfh = float(hp[idx[0]]), float(hp[idx[-1]])
        else:
            sb = sf = np.nan; sbh = sfh = np.nan
        # nearest photographed brink hit (in plan) to this station's profile line
        d = np.abs((BE - e) * tx + (BN - n) * ty)
        k = int(np.argmin(d))
        pb_e, pb_n, pb_z = BE[k], BN[k], BZ[k]
        st.append(dict(station_m=float(x), foot_lat_lon=ll(e, n), foot_m_ahd=round(float(z), 1), foot_kind=str(kind[min(i, len(kind) - 1)]),
                       face_bearing_deg=round(face_brg, 1),
                       photo_brink_lat_lon=ll(pb_e, pb_n), photo_brink_m_ahd=round(float(pb_z), 1),
                       photo_brink_px=[int(Bu[k][0]), int(Bu[k][1])],
                       survey_brink_lat_lon=ll(e + nx * sb, n + ny * sb) if np.isfinite(sb) else None,
                       survey_brink_m_ahd=round(sbh, 1) if np.isfinite(sbh) else None,
                       survey_foot_lat_lon=ll(e + nx * sf, n + ny * sf) if np.isfinite(sf) else None,
                       survey_foot_m_ahd=round(sfh, 1) if np.isfinite(sfh) else None,
                       photo_brink_offset_from_survey_brink_m=round(float((pb_e - (e + nx * sb)) * nx + (pb_n - (n + ny * sb)) * ny), 1) if np.isfinite(sb) else None,
                       range_from_vantage_m=round(float(np.hypot(e - CAM[0], n - CAM[1])), 1)))
    # features: pixel boxes read on the cover, cast to the survey (centre and corners)
    FEAT = [
        ("dark seep stain and recess, upper-left of the face", (2230, 700, 2400, 1000), "dark grey-black seep stain spreading from a recess; the recess at (2240-2330, 820-920) is a shallow cave-like hollow"),
        ("gully notching the brink", (2935, 650, 2990, 800), "a dark vertical cleft through the cap and top of the face; the brink steps down 1.5 m across it"),
        ("pale bed and overhang (gold-to-grey change)", (2280, 1035, 2900, 1110), "pale cream bed 2-3 m thick with an overhang under it along most of the face"),
        ("alcove: overhang and cave above the green slump", (2250, 1150, 2760, 1340), "concave alcove in the lower third; its roof overhangs the slump; the back is in deep shade"),
        ("green slump at the foot", (2200, 1290, 2770, 1755), "dark green shrub mound on a talus slump, filling the alcove's mouth and spilling onto the beach"),
        ("flowstone shawls and seep streaks", (2780, 1150, 2920, 1650), "pale grey-white vertical streaks (tufa/flowstone) with dark seep lines in the lower third"),
        ("green on face ledges, right", (2855, 1165, 2950, 1280), "green clumps on ledges just under the overhang line"),
        ("green on face ledges, far right", (3080, 1195, 3165, 1270), "green clumps on a ledge"),
        ("green ledges near the vantage", (2880, 1480, 3200, 1950), "green shrubs on ledges and a lower slump on the near face"),
        ("promontory foot overhang", (2010, 1240, 2110, 1335), "the promontory's foot is undercut: shaded recesses and a notch at beach level"),
        ("brown cap", (2030, 596, 2900, 660), "the red-brown Hesse Clay / soil cap above the limestone face"),
    ]
    feats = []
    for name, (u0, v0, u1, v1), note in FEAT:
        us = np.array([u0, u1, u0, u1, (u0 + u1) / 2, (u0 + u1) / 2, (u0 + u1) / 2], float)
        vs = np.array([v0, v0, v1, v1, (v0 + v1) / 2, v0, v1], float)
        h = raycast_pixels(G, us, vs, tmax=700)
        good = np.isfinite(h[:, 0]) & (np.hypot(h[:, 0] - CAM[0], h[:, 1] - CAM[1]) < 400)
        hh = h[good]
        if not good.any():
            continue
        ext = float(np.hypot(*(hh[:, :2].max(0) - hh[:, :2].min(0))))
        c = h[4] if good[4] else hh.mean(0)
        feats.append(dict(feature=name, px_box=[u0, v0, u1, v1], centre_lat_lon=ll(c[0], c[1]), centre_m_ahd=round(float(c[2]), 1),
                          top_m_ahd=round(float(h[5][2]), 1) if good[5] else None, bottom_m_ahd=round(float(h[6][2]), 1) if good[6] else None,
                          along_face_extent_m=round(ext, 1), range_m=round(float(np.hypot(c[0] - CAM[0], c[1] - CAM[1])), 1), note=note))
    # cap thickness: brink (cap base) and cap top cast heights at shared columns
    caps = []
    for u in (2100, 2300, 2500, 2700, 2900, 3100):
        vb = np.interp(u, *zip(*BRINK)); vt = np.interp(u, *zip(*CAPTOP))
        h = raycast_pixels(G, np.array([u, u], float), np.array([vt, vb]), tmax=700)
        caps.append(dict(u=u, cap_top_m_ahd=round(float(h[0][2]), 1), cap_base_m_ahd=round(float(h[1][2]), 1), thickness_m=round(float(h[0][2] - h[1][2]), 1)))
    out = dict(comment=__doc__, stations_every_5m_from_promontory=st, features=feats, cap=caps,
               traced_px=dict(brink_top_of_limestone_face=BRINK, cap_top_soil_slip_edge=CAPTOP, foot=[[u, v, k] for u, v, k in FOOT]),
               brink_line=[dict(px=[round(float(p[0]), 1), round(float(p[1]), 1)], lat_lon=ll(x[0], x[1]), m_ahd=round(float(x[2]), 2))
                           for p, x in zip(dense(BRINK)[bok][::5], bh[bok][::5])],
               foot_line=[dict(px=[round(float(p[0]), 1), round(float(p[1]), 1)], lat_lon=ll(e_, n_), m_ahd=round(float(z_), 2))
                          for p, e_, n_, z_ in zip(fu[::5], fe[::5], fn[::5], fz[::5])])
    json.dump(out, open(os.path.join(HERE, "cliff_raw.json"), "w"), indent=1)
    for x in st: print(x["station_m"], x["foot_m_ahd"], x["foot_kind"], x["face_bearing_deg"], "photo brink", x["photo_brink_m_ahd"], "survey brink", x["survey_brink_m_ahd"], "off", x["photo_brink_offset_from_survey_brink_m"], "survey foot", x["survey_foot_m_ahd"], "rng", x["range_from_vantage_m"])
    for f in feats: print(f)
    for c in caps: print(c)


if __name__ == "__main__":
    main()
