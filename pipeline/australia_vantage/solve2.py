"""Solve on VCDEM 2021: stacks (bases, tops), the far NW stack's pinnacle, the sea horizon. Options via argv: k1 free."""
import sys, os, json, math
import numpy as np
from scipy.optimize import least_squares
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cam import *
GRID = os.environ.get("GRID", "vcdem")
g = load_dem(GRID)
st = {s["id"]: s for s in json.load(open(os.path.join(HERE, f"stacks_{GRID}.json")))}
IDS = dict(thin=47, tall=48, wide=45, rock=51, far=26, beach=54) if GRID == "vcdem" else dict(thin=4, tall=5, wide=3, rock=6, far=2, beach=7)

def footprint(s, frac=1/3.):
    h = np.array([p[2] for p in s["foot"]])
    keep = h >= max(1.5, s["top_m"] * frac)
    pts = np.array([[p[0], p[1], 0.0] for p, k in zip(s["foot"], keep) if k])
    return pts
def crown(s):
    return np.array([s["crown_e"], s["crown_n"], s["top_m"]])

OBS = {
    "thin": dict(base=(955, 1050, 843), top=(955, 655)),
    "tall": dict(base=(1125, 1345, 939), top=(1210, 566)),
    "wide": dict(base=(1377, 1670, 845), top=(1480, 547)),
    "rock": dict(base=(1385, 1560, 1090), top=(1470, 945)),
    "far": dict(top=(1545, 542)),
}
HORIZON = [(30, 590.5), (210, 594.5), (390, 597.5)]
FP = {k: footprint(st[IDS[k]]) for k in OBS}
TOP = {k: crown(st[IDS[k]]) for k in OBS}
W = dict(base_u=1.0, width=0.3, base_v=1.0, top_u=1.0, top_v=0.3, hz=0.5, eye=3.0)

TIE_K1 = [False]
F_NATIVE = 30.0 / (1 / 236.7810425) * 3200 / 4445   # 30 mm at the 3200 px rendition, unwarped (5113.8 px)
R_CORNER2 = (math.hypot(2784, 1856) * 3200 / 4445 / F_NATIVE) ** 2  # the frame corner, in units of f, squared

def cam_of(p, fixed):
    q = dict(fixed); q.update(zip(FREE, p))
    if TIE_K1[0]:
        # Lightroom's manual distortion (+60) keeps the frame's corners where they were: f (1 + k1 r_c^2) = F_NATIVE
        q["k1"] = (F_NATIVE / q["f"] - 1) / R_CORNER2
    return [q[k] for k in ("E", "N", "U", "yaw", "pitch", "roll", "f", "cx", "cy", "k1")]

def resid(p, fixed, verbose=False):
    cam = cam_of(p, fixed)
    r = []
    rows = []
    for k, o in OBS.items():
        if "base" in o:
            u, v, z = project(cam, FP[k])
            ul, ur, vb = o["base"]
            bu, bw, bv = (u.min() + u.max()) / 2 - (ul + ur) / 2, (u.max() - u.min()) - (ur - ul), v.max() - vb
            r += [W["base_u"] * bu, W["width"] * bw, W["base_v"] * bv]
        else:
            bu = bw = bv = float("nan")
        ut, vt, _ = project(cam, TOP[k][None])
        tu, tv = ut[0] - o["top"][0], vt[0] - o["top"][1]
        r += [W["top_u"] * tu, W["top_v"] * tv]
        rows.append((k, bu, bw, bv, tu, tv))
    for uh, vh in HORIZON:
        r.append(W["hz"] * (horizon_v(cam, uh) - vh))
    lat, lon = en_to_ll(cam[0], cam[1])
    r.append(W["eye"] * (cam[2] - sample(g, lat, lon) - 1.6))
    if verbose:
        for row in rows: print("%-5s base du %6.1f width %6.1f dv %6.1f | top du %6.1f dv %6.1f" % row)
        print("horizon dv", [round(horizon_v(cam, uh) - vh, 1) for uh, vh in HORIZON])
    return np.array(r)

FREE = ["E", "N", "U", "yaw", "pitch", "roll", "f"]
if __name__ == "__main__":
    free_k1 = "k1" in sys.argv
    if free_k1: FREE.append("k1")
    fixed = dict(cx=PP[0], cy=PP[1], k1=0.0)
    e0, n0 = ll_to_en(-38.664, 143.10405)
    best = None
    for de in (-30, 0, 30):
        for dn in (-30, 0, 30):
            p0 = [float(e0) + de, float(n0) + dn, 50, 293, -6.0, 1.0, 4300] + ([0.0] if free_k1 else [])
            sol = least_squares(resid, p0, args=(fixed,), x_scale=[10, 10, 5, 1, 1, 1, 100] + ([0.1] if free_k1 else []))
            if best is None or sol.cost < best.cost: best = sol
    sol = best
    cam = cam_of(sol.x, fixed)
    print("cam", [round(x, 4) for x in cam], "rms", round(float(np.sqrt(np.mean(sol.fun ** 2))), 2))
    resid(sol.x, fixed, verbose=True)
    lat, lon = en_to_ll(cam[0], cam[1]); print("lat lon", lat, lon, "ground", sample(g, lat, lon), "eye above ground", cam[2] - sample(g, lat, lon))
    out = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1].endswith(".json") else "solve2.json"
    json.dump(cam, open(os.path.join(HERE, out), "w"))
