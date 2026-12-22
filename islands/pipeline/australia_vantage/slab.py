"""slab.py CAM.json: the vantage and the stacks in the island's slab frames (pipeline/island_heights.py bake mapping, GDA94)."""
import sys, os, json, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rays import *
cam = json.load(open(sys.argv[1]))
g = load_dem("vcdem"); ga = load_dem("ga")
lat20, lon20 = en_to_ll(cam[0], cam[1]); lat20, lon20 = float(lat20), float(lon20)
lat94, lon94 = lat20 + GDA94_FROM_2020[0], lon20 + GDA94_FROM_2020[1]
CUTS = {"near": ((-38.661903, 143.097768), (520, 380)), "coast": ((-38.66267, 143.09965), (900, 600))}
CUR = {"near": ((251, -163.5), (-185, 6, 15)), "coast": ((393, -98), (-300, 5, 40))}
fwd, right, up = axes(cam[3], cam[4], cam[5])
yaw_b = math.radians(cam[3])
print(f"vantage GDA2020 {lat20:.6f} {lon20:.6f}  GDA94 {lat94:.6f} {lon94:.6f}  eye {cam[2]:.2f} m AHD; VCDEM ground {float(sample(g, lat20, lon20)):.2f}, GA ground {float(sample(ga, lat94, lon94)):.2f}")
stk = {s["id"]: s for s in json.load(open("stacks_vcdem.json"))}
FRAME = {"thin 47": 47, "tall 48": 48, "wide 45": 45, "rock 51": 51, "rock 52": 52, "beach 54": 54, "far NW 26": 26, "pair 23": 23}
for name, ((latc, lonc), (W, Dd)) in CUTS.items():
    x, z = ll_to_slab(lat94, lon94, latc, lonc)
    # heading in the slab: the camera's yaw is a compass bearing; slab -z faces 40, +x faces 130
    b = math.radians(cam[3] - 40.0)
    look = (x + 500 * math.sin(b), z - 500 * math.cos(b))
    gh94 = float(sample(ga, lat94, lon94))
    (cx_, cz_), tgt = CUR[name]
    clat, clon = slab_to_ll(cx_, cz_, latc, lonc)
    ce, cn = ll_to_en(clat - GDA94_FROM_2020[0], clon - GDA94_FROM_2020[1])
    off = math.hypot(float(ce) - cam[0], float(cn) - cam[1])
    cur_dir = math.degrees(math.atan2(tgt[0] - cx_, -(tgt[2] - cz_))) + 40.0
    print(f"[{name}] {W}x{Dd}: vantage x {x:.1f} z {z:.1f} (inside: {abs(x) <= W/2 and abs(z) <= Dd/2}); eye y = {cam[2]:.1f} (GA ground {gh94:.1f} + {cam[2]-gh94:.1f});"
          f" a target 500 m along his axis: ({look[0]:.0f}, {cam[2] + 500*math.tan(math.radians(cam[4])):.0f}, {look[1]:.0f})")
    print(f"   current vantage ({cx_}, {cz_}) = {clat:.6f} {clon:.6f} GDA94: {off:.0f} m from his; current heading {cur_dir % 360:.1f} vs his {cam[3]:.1f}")
    xs, zs = [x], [z]
    for nm, k in FRAME.items():
        s = stk[k]
        la, lo = en_to_ll(s["crown_e"], s["crown_n"]); la = float(la) + GDA94_FROM_2020[0]; lo = float(lo) + GDA94_FROM_2020[1]
        sx, sz = ll_to_slab(la, lo, latc, lonc)
        r = (s["third_m2"] / math.pi) ** 0.5
        print(f"   {nm:10s} x {sx:8.1f} z {sz:8.1f} inside {abs(sx) + r <= W/2 and abs(sz) + r <= Dd/2}")
        if k not in (26, 23): xs += [sx - r, sx + r]; zs += [sz - r, sz + r]
    print(f"   box holding the vantage and stacks 47/48/45/51/54 (not 26, 23): x {min(xs):.0f}..{max(xs):.0f}, z {min(zs):.0f}..{max(zs):.0f}")
