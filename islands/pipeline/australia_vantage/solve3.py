"""Full solve on VCDEM 2021: stacks, horizon, the skylines of the far headlands and of the near cliff, the near cliff's
far edge. python solve3.py OUT.json [k1] [veg=M] [eyew=W]"""
import sys, os, json, math, time
import numpy as np
from scipy.optimize import least_squares
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rays import *
import solve2 as S2
g = S2.g
args = dict(a.split("=") for a in sys.argv[2:] if "=" in a)
VEG = float(args.get("veg", 1.0))
EYEW = float(args.get("eyew", 0.3))
veg = lambda h: np.where(h > 5.0, VEG, 0.0)

HEAD = [(1620, 567), (1660, 567), (1700, 561), (1800, 560), (1840, 556), (1900, 529), (1940, 526), (1980, 523),
        (2060, 498), (2100, 495), (2140, 492)]
NEAR = [(2300, 424), (2400, 385), (2500, 372), (2600, 365), (2700, 346), (2800, 331), (2900, 321), (3000, 317), (3100, 306), (3150, 303)]
EDGE = [(780, 2009), (860, 2015), (940, 2010), (1020, 2000), (1100, 2019), (1180, 2027)]
WG = dict(head=0.5, near=0.5, edge=0.5)

def resid(p, fixed, verbose=False):
    cam = S2.cam_of(p, fixed)
    r = list(S2.resid(p, fixed, verbose=verbose)[:-1])
    lat, lon = en_to_ll(cam[0], cam[1])
    r.append(EYEW * (cam[2] - sample(g, lat, lon) - 1.6))
    hu = np.array([u for u, v in HEAD]); hv = np.array([v for u, v in HEAD])
    sv = skyline_v(cam, g, hu, hv - 120, hv + 120, land_min=8.0, veg=veg, tmin=600.0)
    nu = np.array([u for u, v in NEAR]); nv = np.array([v for u, v in NEAR])
    nsv = skyline_v(cam, g, nu, nv - 200, nv + 200, land_min=8.0, veg=veg, tmin=25.0)
    ev = np.array([v for v, u in EDGE]); eu = np.array([u for v, u in EDGE])
    seu = left_edge_u(cam, g, ev, eu - 150, eu + 150, land_min=4.0, tmax=900.0)
    r += list(WG["head"] * (sv - hv)) + list(WG["near"] * (nsv - nv)) + list(WG["edge"] * (seu - eu))
    if verbose:
        print("head dv", np.round(sv - hv, 1)); print("near dv", np.round(nsv - nv, 1)); print("edge du", np.round(seu - eu, 1))
        print("eye above ground", round(cam[2] - sample(g, lat, lon), 2))
    return np.array(r)

if __name__ == "__main__":
    out = sys.argv[1]
    S2.FREE[:] = ["E", "N", "U", "yaw", "pitch", "roll", "f"] + (["k1"] if "k1" in sys.argv else []) + (["cx", "cy"] if "pp" in sys.argv else [])
    fixed = dict(cx=float(args.get("cx", PP[0])), cy=float(args.get("cy", PP[1])), k1=float(args.get("k1v", 0.0)))
    S2.TIE_K1[0] = "tie" in sys.argv
    start = json.load(open(os.path.join(HERE, args.get("start", "solve2k.json"))))
    q = dict(zip(["E", "N", "U", "yaw", "pitch", "roll", "f", "cx", "cy", "k1"], start))
    if "k1" not in sys.argv: q["k1"] = fixed["k1"]
    q["cx"], q["cy"] = fixed["cx"], fixed["cy"]
    for k in ("E", "N", "U", "yaw"):
        if k + "0" in args: q[k] = float(args[k + "0"])
    p0 = [q[k] for k in S2.FREE]
    t0 = time.time()
    sol = least_squares(resid, p0, args=(fixed,), x_scale=[5, 5, 2, 0.5, 0.5, 0.5, 50] + ([0.1] if "k1" in sys.argv else []) + ([20, 20] if "pp" in sys.argv else []),
                        diff_step=[1e-3] * len(p0), max_nfev=60)
    cam = S2.cam_of(sol.x, fixed)
    print("cam", [round(float(x), 4) for x in cam], "rms", round(float(np.sqrt(np.mean(sol.fun ** 2))), 2), "t", round(time.time() - t0))
    resid(sol.x, fixed, verbose=True)
    lat, lon = en_to_ll(cam[0], cam[1]); print("lat lon %.6f %.6f ground %.2f" % (lat, lon, sample(g, lat, lon)))
    json.dump([float(x) for x in cam], open(os.path.join(HERE, out), "w"))
