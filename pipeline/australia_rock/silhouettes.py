"""silhouettes.py: trace the stacks A-D in the cover at pixel precision and turn the outlines into world terms.

Segmentation: OpenCV GrabCut per stack, seeded by a hand rectangle (A, B, D) or a hand mask (C: the 1.4 km pinnacle and the
far stacks behind C's right shoulder marked as background; that pinnacle is the solve's 'far' stack, survey top 60.5 m).
Masks are saved as masks/<id>.png so the trace can be re-run without GrabCut. World conversion: every edge pixel's ray
(distortion undone with the solved k1) meets the vertical plane through the stack's surveyed centre perpendicular to the
horizontal line of sight. Writes silhouettes_stacks.json (merged into silhouettes.json by rubble.py)."""
import json, os, sys
import numpy as np
import cv2
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rockcam import *

OUT = os.path.join(HERE, "masks"); os.makedirs(OUT, exist_ok=True)
P = load_photo()
BGR = cv2.cvtColor(P, cv2.COLOR_RGB2BGR)

STACKS = {
    "A": dict(name="thin", rect=(940, 640, 1055, 848)),
    "B": dict(name="tall", rect=(1120, 560, 1355, 950)),
    "C": dict(name="wide", win=(1335, 505, 1715, 880),
              prfg=[(1365, 540), (1600, 540), (1660, 650), (1685, 690), (1685, 850), (1365, 850)],
              bg=[[(1533, 535), (1580, 535), (1580, 580), (1562, 584), (1536, 584)],
                  [(1606, 535), (1715, 535), (1715, 692), (1668, 692), (1662, 672), (1640, 655), (1626, 645), (1606, 626)]]),
    "D": dict(name="near rock", rect=(1380, 940, 1595, 1100)),
}


def grabcut(spec):
    if "rect" in spec:
        x0, y0, x1, y1 = spec["rect"]; pad = 30
        X0, Y0, X1, Y1 = x0 - pad, y0 - pad, x1 + pad, y1 + pad
        sub = BGR[Y0:Y1, X0:X1].copy(); mask = np.zeros(sub.shape[:2], np.uint8)
        cv2.grabCut(sub, mask, (pad, pad, x1 - x0, y1 - y0), np.zeros((1, 65)), np.zeros((1, 65)), 8, cv2.GC_INIT_WITH_RECT)
    else:
        X0, Y0, X1, Y1 = spec["win"]
        sub = BGR[Y0:Y1, X0:X1].copy(); mask = np.full(sub.shape[:2], cv2.GC_BGD, np.uint8)
        P_ = lambda pts: np.array([(x - X0, y - Y0) for x, y in pts], np.int32)
        cv2.fillPoly(mask, [P_(spec["prfg"])], cv2.GC_PR_FGD)
        for b in spec["bg"]: cv2.fillPoly(mask, [P_(b)], cv2.GC_BGD)
        cv2.grabCut(sub, mask, None, np.zeros((1, 65)), np.zeros((1, 65)), 8, cv2.GC_INIT_WITH_MASK)
    m = ((mask == 1) | (mask == 3))
    full = np.zeros(P.shape[:2], bool); full[Y0:Y1, X0:X1] = m
    lab, n = ndimage.label(full)
    k = np.argmax(ndimage.sum(full, lab, range(1, n + 1))) + 1
    full = ndimage.binary_fill_holes(lab == k)
    return full


def survey_centres():
    G = Grid("noblend"); a = np.nan_to_num(G.a, nan=-1.0); e, n = G.en_grid()
    lab, k = ndimage.label(a > 1.0)
    sizes = ndimage.sum(np.ones_like(a), lab, range(1, k + 1)); main = np.argmax(sizes) + 1
    found = {}
    for i in range(1, k + 1):
        if i == main: continue
        m = lab == i; h = a[m]
        if h.max() < 4: continue
        ce, cn = e[m].mean(), n[m].mean()
        j = np.argmax(h)
        found[i] = dict(e=ce, n=cn, top=float(h.max()), top_e=float(e[m][j]), top_n=float(n[m][j]), cells=int(m.sum()),
                        area_m2=float(m.sum() * G.dlon * M_LON * G.dlat * M_LAT))
    return found


def pick(found, approx):
    return min(found.values(), key=lambda s: np.hypot(s["e"] - approx[0], s["n"] - approx[1]))


APPROX = {"A": (-771.5, 246.8), "B": (-565.4, 208.2), "C": (-721.5, 341.9), "D": (-370.6, 168.6), "E": (-265.3, 75.3)}


def trace(mask):
    vs = np.nonzero(mask.any(1))[0]
    rows = []
    for v in range(vs[0], vs[-1] + 1, 2):
        cols = np.nonzero(mask[v])[0]
        if cols.size: rows.append([int(v), int(cols[0]), int(cols[-1])])
    us = np.nonzero(mask.any(0))[0]
    top, bottom = [], []
    for u in range(us[0], us[-1] + 1):
        r = np.nonzero(mask[:, u])[0]
        top.append([int(u), int(r[0])]); bottom.append([int(u), int(r[-1])])
    return rows, top, bottom


def world(rows, top, bottom, centre):
    rows = np.array(rows, float); top = np.array(top, float); bottom = np.array(bottom, float)
    latL, hL, D, brg = to_plane(rows[:, 1] - 0.5, rows[:, 0], centre)  # outer pixel boundary
    latR, hR, _, _ = to_plane(rows[:, 2] + 0.5, rows[:, 0], centre)
    latT, hT, _, _ = to_plane(top[:, 0], top[:, 1] - 0.5, centre)
    latB, hB, _, _ = to_plane(bottom[:, 0], bottom[:, 1] + 0.5, centre)
    return latL, hL, latR, hR, latT, hT, latB, hB, D, brg


def main():
    found = survey_centres()
    out = {}
    for sid, spec in STACKS.items():
        m = grabcut(spec)
        cv2.imwrite(os.path.join(OUT, f"{sid}.png"), (m * 255).astype(np.uint8))
        s = pick(found, APPROX[sid])
        centre = (s["e"], s["n"])
        rows, top, bottom = trace(m)
        latL, hL, latR, hR, latT, hT, latB, hB, D, brg = world(rows, top, bottom, centre)
        # waterline: the median of the bottom profile over the middle 80% of the base (ignores sloping skirts)
        nb = len(bottom); mid = slice(int(nb * 0.1), int(nb * 0.9))
        wl_h = float(np.median(hB[mid]))
        top_h = float(hT.max()); it = int(np.argmax(hT))
        # crown: the top 1 m of the silhouette (its lateral middle), against the base's middle (over the bottom 2 m)
        crown_band = hT >= top_h - 1.0
        crown_lat = float(np.mean(latT[crown_band]))
        bot = np.array(rows)[:, 0]
        hrow = 0.5 * (hL + hR)
        base_sel = hrow <= wl_h + 2.0
        base_mid = float(np.mean(0.5 * (latL[base_sel] + latR[base_sel])))
        base_L = float(np.mean(latL[base_sel])); base_R = float(np.mean(latR[base_sel]))
        # resample on heights every 0.5 m
        H = np.arange(np.ceil(wl_h * 2) / 2, np.floor(top_h * 2) / 2 + 0.01, 0.5)
        order = np.argsort(hL)
        Lw = np.interp(H, hL[order], latL[order]); Rw = np.interp(H, hR[np.argsort(hR)], latR[np.argsort(hR)])
        mpp = D / CAM[6]
        # pixel scale at this stack (local magnification of the distortion included)
        uc = 0.5 * (rows[len(rows) // 2][1] + rows[len(rows) // 2][2]); vc = rows[len(rows) // 2][0]
        l1, h1, _, _ = to_plane(np.array([uc, uc + 1, uc]), np.array([vc, vc, vc + 1]), centre)
        lat_c, lon_c = en_to_ll(*centre)
        ux, vx, _ = project(np.array([centre[0], centre[1], 0.0]))
        out[sid] = {
            "name": spec["name"],
            "survey": {"centre_lat_gda2020": round(float(lat_c), 6), "centre_lon_gda2020": round(float(lon_c), 6),
                       "centre_en_m": [round(centre[0], 1), round(centre[1], 1)], "top_m_ahd_noblend": round(s["top"], 2),
                       "footprint_m2_above_1m": round(s["area_m2"], 0),
                       "top_lat_lon": [round(float(v), 6) for v in en_to_ll(s["top_e"], s["top_n"])],
                       "centre_at_sea_level_projects_to_px": [round(float(ux), 1), round(float(vx), 1)]},
            "line_of_sight": {"bearing_deg": round(brg, 2), "range_m": round(D, 1),
                              "left_in_photo_points_to_bearing": round((brg - 90) % 360, 1),
                              "right_in_photo_points_to_bearing": round((brg + 90) % 360, 1)},
            "metres_per_px_at_plane": {"across": round(float(abs(l1[1] - l1[0])), 3), "vertical": round(float(abs(h1[2] - h1[0])), 3)},
            "photo_top_m_ahd": round(top_h, 2),
            "photo_top_px": [int(top[it][0]), int(top[it][1])],
            "waterline_m_ahd_as_projected": round(wl_h, 2),
            "photo_height_above_waterline_m": round(top_h - wl_h, 2),
            "crown": {"lateral_m": round(crown_lat, 2), "base_middle_lateral_m": round(base_mid, 2),
                      "crown_offset_from_base_middle_m": round(crown_lat - base_mid, 2),
                      "base_left_m": round(base_L, 2), "base_right_m": round(base_R, 2)},
            "max_left_m": round(float(latL.min()), 2), "max_left_at_m_ahd": round(float(hL[np.argmin(latL)]), 2),
            "max_right_m": round(float(latR.max()), 2), "max_right_at_m_ahd": round(float(hR[np.argmax(latR)]), 2),
            "world": {"height_m_ahd": [round(float(h), 1) for h in H], "left_m": [round(float(x), 2) for x in Lw],
                      "right_m": [round(float(x), 2) for x in Rw], "width_m": [round(float(r - l), 2) for l, r in zip(Lw, Rw)]},
            "pixels": {"rows_v_uleft_uright": rows, "top_u_v": top, "bottom_u_v": bottom},
        }
        print(sid, spec["name"], "D", round(D, 1), "brg", round(brg, 2), "top", round(top_h, 2), "survey", round(s["top"], 2),
              "waterline", round(wl_h, 2), "crown-base", round(crown_lat - base_mid, 2), "m/px", round(mpp, 3),
              "maxL", round(float(latL.min()), 1), "@", round(float(hL[np.argmin(latL)]), 1), "maxR", round(float(latR.max()), 1), "@", round(float(hR[np.argmax(latR)]), 1))
    json.dump(out, open(os.path.join(HERE, "silhouettes_stacks.json"), "w"))


if __name__ == "__main__":
    main()
