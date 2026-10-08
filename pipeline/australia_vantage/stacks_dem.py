"""stacks_dem.py GRID: every piece of land standing apart from the mainland (components above 1 m): centroid, top, footprint."""
import sys, os, json, math
import numpy as np
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from demlib import *
name = sys.argv[1] if len(sys.argv) > 1 else "ga"
g = load_dem(name); a = np.nan_to_num(g.a, nan=-1.0)
lats, lons = g.centres()
lab, n = ndimage.label(a > 1.0)
sizes = ndimage.sum(np.ones_like(a), lab, range(1, n + 1))
main = int(np.argmax(sizes)) + 1
cell = g.dlon * M_LON * g.dlat * M_LAT
out = []
for k in range(1, n + 1):
    if k == main: continue
    rr, cc = np.nonzero(lab == k)
    h = a[rr, cc]
    if h.max() < 2.0: continue
    i = int(np.argmax(h))
    e, nn = ll_to_en(lats[rr], lons[cc])
    # footprint at a third of the height (the wall line), and the cells within 1.5 m of the top (the crown)
    third = h >= max(1.5, h.max() / 3)
    crown = h >= h.max() - 1.5
    out.append(dict(id=k, cells=int(rr.size), area_m2=round(rr.size * cell, 0), lat=float(lats[rr].mean()), lon=float(lons[cc].mean()),
                    top_m=round(float(h[i]), 2), top_lat=float(lats[rr[i]]), top_lon=float(lons[cc[i]]),
                    crown_e=float(e[crown].mean()), crown_n=float(nn[crown].mean()), crown_m2=round(float(crown.sum() * cell), 1),
                    third_m2=round(float(third.sum() * cell), 1),
                    e=round(float(e.mean()), 1), n=round(float(nn.mean()), 1),
                    foot=[[float(x), float(y), float(z)] for x, y, z in zip(e, nn, h)]))
out.sort(key=lambda s: -s["top_m"])
for s in out:
    print(s["id"], s["cells"], s["area_m2"], f"{s['lat']:.6f} {s['lon']:.6f}", "top", s["top_m"], f"{s['top_lat']:.6f} {s['top_lon']:.6f}", "en", s["e"], s["n"], "crown m2", s["crown_m2"], "third m2", s["third_m2"])
json.dump(out, open(os.path.join(HERE, f"stacks_{name}.json"), "w"))
