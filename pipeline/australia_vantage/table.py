"""table.py CAM.json: every DEM stack in the frame (VCDEM and GA), its projection, distance, and the height the photograph
gives it (the photo's top pixel carried out to the stack's crown)."""
import sys, os, json, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rays import *
cam = json.load(open(sys.argv[1]))
E, N, U = cam[:3]
gv = load_dem("vcdem"); gg = load_dem("ga")
sv = json.load(open("stacks_vcdem.json")); sg = json.load(open("stacks_ga.json"))
PHOTO_TOP = {47: (955, 655), 48: (1210, 566), 45: (1480, 547), 51: (1470, 945), 26: (1545, 542), 54: (720, 1272)}
PHOTO_BASE_V = {47: 843, 48: 939, 45: 845, 51: 1090}
def height_at(u, v, e, n):
    """height of the ray through pixel (u, v) where it passes the vertical through (e, n)"""
    d = ray_dirs(cam, [u], [v])[0]
    dh = math.hypot(e - E, n - N)
    t = dh / math.hypot(d[0], d[1])
    return U + d[2] * t - dh * dh / (2 * R_EFF)
rows = []
for s in sv:
    e, n = s["crown_e"], s["crown_n"]
    uu, vv, z = project(cam, np.array([[e, n, s["top_m"]], [e, n, 0.0]]))
    if z[0] <= 0 or not (-200 < uu[0] < 3400 and -200 < vv[1] < 2300): continue
    # the GA stack nearest
    ga = min(sg, key=lambda t: math.hypot(t["e"] - s["e"] + 0, t["n"] - s["n"]))
    gdist = math.hypot(ga["e"] - s["e"], ga["n"] - s["n"])
    lat, lon = en_to_ll(e, n)
    dist = math.hypot(e - E, n - N); brg = math.degrees(math.atan2(e - E, n - N)) % 360
    ph = ""
    if s["id"] in PHOTO_TOP:
        pu, pv = PHOTO_TOP[s["id"]]
        ph = "photo top %.1f m" % height_at(pu, pv, e, n)
        if s["id"] in PHOTO_BASE_V:
            # the base's height where the photo's waterline ray passes the stack's near face
            ph += ", waterline ray at %.1f m" % height_at(pu, PHOTO_BASE_V[s["id"]], e, n)
    print(f"vc{s['id']:>3} {float(lat):.6f} {float(lon):.6f} top {s['top_m']:5.1f} | GA {('id%d top %.1f' % (ga['id'], ga['top_m'])) if gdist < 25 else '-':>14} | "
          f"brg {brg:6.2f} dist {dist:6.0f} | img top ({uu[0]:6.0f},{vv[0]:5.0f}) base v {vv[1]:5.0f} | {ph}")
