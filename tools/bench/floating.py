"""Raises great churches one after the other from what the map says of them, and tells which have pieces hanging in the air, how large, and where.

    python3 tools/bench/floating.py                          the list below, four at a time
    python3 tools/bench/floating.py 51.0539,3.7235,BE,low …  these

What photocopy/floating.py does with each piece is told, and whether any still hangs after it."""

import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

LIST = """49.2762,-0.7038,FR,france 51.0530,3.7270,BE,low 51.0539,3.7228,BE,low 50.8478,4.3603,BE,low 51.2203,4.4015,BE,low 47.0823,2.3980,FR,france 45.7607,4.8273,FR,france 49.1201,6.1756,FR,france
47.2181,-1.5508,FR,france 47.9018,1.9100,FR,france 44.8378,-0.5776,FR,france 45.8288,1.2663,FR,france 46.5809,0.3489,FR,france 47.3214,5.0345,FR,france 48.6750,5.8960,FR,france
49.4402,1.0950,FR,france 47.3955,0.6945,FR,france 48.1979,3.2838,FR,france 43.6111,3.8735,FR,france 43.5998,1.4504,FR,france 49.2756,-0.7033,FR,france 48.1115,-1.6832,FR,france
42.3407,-3.7044,ES,iberia 39.8571,-4.0240,ES,iberia 40.9501,-4.1254,ES,iberia 40.9606,-5.6664,ES,iberia 41.3839,2.1762,ES,iberia 42.5994,-5.5667,ES,iberia 37.3859,-5.9930,ES,iberia
39.5675,2.6483,ES,iberia 41.1429,-8.6112,PT,iberia 38.7098,-9.1326,PT,iberia 52.6320,1.3010,GB,britain 53.9621,-1.0820,GB,britain 54.7734,-1.5757,GB,britain 53.2343,-0.5361,GB,britain
51.0649,-1.7975,GB,britain 52.3988,0.2636,GB,britain 51.2798,1.0828,GB,britain 51.2104,-2.6437,GB,britain 55.8629,-4.2346,GB,britain 53.3395,-6.2715,IE,britain 49.0195,12.0985,DE,germany
48.3985,9.9925,DE,germany 47.9955,7.8530,DE,germany 52.1246,11.6349,DE,germany 49.3172,8.4422,DE,germany 53.8677,10.6852,DE,germany 50.7747,6.0839,DE,germany 50.0909,14.4005,CZ,east_europe
50.0617,19.9393,PL,east_europe 45.8145,15.9798,HR,east_europe 47.5019,19.0344,HU,east_europe 59.8581,17.6332,SE,nordic 63.4269,10.3969,NO,nordic 60.1704,24.9522,FI,nordic
40.8129,-73.9620,US,nyc 38.9306,-77.0708,US,us_east 40.7585,-73.9760,US,nyc 45.5045,-73.5561,CA,us_east 19.4344,-99.1331,MX,mexico -23.5503,-46.6342,BR,brazil -13.5165,-71.9785,PE,mexico
-37.8101,144.9762,AU,australia -33.8712,151.2133,AU,australia 43.7731,11.2560,IT,italy 43.3177,11.3289,IT,italy 45.4342,12.3398,IT,italy 38.1143,13.3563,IT,italy 41.8986,12.4768,IT,italy
52.15795,4.48810,NL,low 52.0907,5.1214,NL,low 51.6880,5.3080,NL,low 48.2085,16.3731,AT,germany 56.9491,24.1046,LV,nordic 54.6857,25.2877,LT,nordic 59.4370,24.7392,EE,nordic"""


def one(row: str):
    import church
    from photocopy import floating
    lat, lon, cc, where = row.split(",")
    t = time.time()
    try:
        M = church.church(float(lat), float(lon), cc, where)[0]
        P, T, t1 = np.array(M.P), np.array(M.T), time.time()
        loose = floating.pieces(P, T, 0.0)[0]
        t2 = time.time()
        said = []
        for piece, (how, n) in zip(loose, floating.mend(M, 0.0)):
            a, b = P[T[piece]].reshape(-1, 3).min(0), P[T[piece]].reshape(-1, 3).max(0)
            said.append(f"\n    {how}: {n} triangles, {a[1]:.0f} to {b[1]:.0f} m high at x {a[0]:.0f} to {b[0]:.0f}, z {a[2]:.0f} to {b[2]:.0f}")
        left = len(floating.pieces(np.array(M.P), np.array(M.T), 0.0)[0]) if said else 0
        return f"{row}: {'stands' if not said else f'{len(said)} hung, {left} still do'} ({t1 - t:.0f} s, {t2 - t1:.1f} s to look){''.join(said[:8])}"
    except Exception as e:  # noqa: BLE001 (one that fails must not stop the row)
        return f"{row}: FAILED {type(e).__name__}: {e}"


if __name__ == "__main__":
    with ProcessPoolExecutor(3) as pool:
        for said in pool.map(one, sys.argv[1:] or LIST.split()):
            print(said, flush=True)
