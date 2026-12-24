# The tripod for High places' arrival (hp4-D, 9 October 2026): his camera for the stack photograph
# (hallstatt-apr-20250428-001), solved from features found both in the photograph and in the model.
#
#   /opt/homebrew/bin/python3 pipeline/high_places_vantage/fit.py
#
# features.json: each feature's pixel in the photograph's 2200 rendition and its world point on the bowl-village
# cut, from the model's own numbers (heroes.ts, maria.ts) or read off a frame of the lab page under a known camera
# (capture.mjs: the engine's depth under the pixel, else the ground). A feature is a point (both axes) or a line
# (one axis: the residual across the photograph's edge, along `normal`). Solved: the camera's place, heading, pitch,
# roll, and k and the principal point (cx, cy) in 2200 pixels, with a weak pull of k to the lens's nominal 2901
# (30 mm on the D7500's 23.5 mm, 5568 px sensor; the stack is 5390 px wide at the sensor's own scale).
import json
import os
import sys

import numpy as np
from scipy.optimize import least_squares

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cam import D2R, from_map, project, engine, to_map  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
F = json.load(open(os.path.join(HERE, 'features.json')))
LEAVE = set(filter(None, os.environ.get('LEAVE', '').split(',')))
feats = [f for f in F['features'] if f.get('use', True) and f['name'] not in LEAVE]
# WITHIN=<m>: the camera held within that many metres of round one's place (map), for comparing
WITHIN = float(os.environ.get('WITHIN', 0))
K0, K_SIGMA = 2901.0, float(os.environ.get('KSIG', 0.5))
# the stack (5390 x 3390) is a crop of the 5568 x 3712 frame: at the 2200 rendition the principal point can be at most
# 36 px across and 66 px up or down from the middle; held there by a pull of one px per half of that
CX_SIGMA, CY_SIGMA = float(os.environ.get('CXSIG', 0.5)), float(os.environ.get('CYSIG', 0.5))
SOLVE = from_map(55.0, 250.0, 1.0)  # round one's tripod (VANTAGE_XY), world


def world(f):
    if 'map' in f:
        e, n, y = f['map']
        return from_map(e, n, y)
    return np.array(f['world'], float)


P = np.array([world(f) for f in feats])
UV = np.array([f['photo'] for f in feats], float)


def residuals(q, fixed=None):
    C = q[0:3]
    h, p, r, k, cx, cy = q[3:9]
    uv = project(P, C, h, p, r, k, cx, cy)
    out = []
    for i, f in enumerate(feats):
        d = uv[i] - UV[i]
        if 'normal' in f:
            n = np.array(f['normal'], float)
            out.append(d @ (n / np.linalg.norm(n)))
        else:
            out += [d[0], d[1]]
    if WITHIN:
        dist = np.hypot(C[0] - SOLVE[0], C[2] - SOLVE[2])
        out.append(max(0.0, dist - WITHIN) * 20)
    else:
        out.append(0.0)
    out.append((k - K0) / K_SIGMA)  # weak priors, as residuals of one px per sigma: k, and the principal point
    out.append((cx - 1100) / CX_SIGMA)
    out.append((cy - 692) / CY_SIGMA)
    return np.array(out)


def solve(q0, free=None):
    s = least_squares(residuals, q0, x_scale=[5, 0.5, 5, 0.3, 0.3, 0.3, 50, 30, 30])
    return s


q0 = np.r_[SOLVE, 192.8, 2.3, 0.0, K0, 1100.0, 692.0]
s = solve(q0)
q = s.x
res = s.fun[:-4]
names = []
for f in feats:
    names += [f['name']] if 'normal' in f else [f['name'] + '.x', f['name'] + '.y']
rms = float(np.sqrt(np.mean(res ** 2)))
C = q[0:3]
e, n = to_map(C)
print(f"rms {rms:.2f} px over {len(res)} residuals (2200 px rendition)")
for nm, v in zip(names, res):
    print(f"  {nm:24s} {v:7.2f}")
print(f"camera world ({C[0]:.2f}, {C[1]:.2f}, {C[2]:.2f}); map east {e:.2f} north {n:.2f}; {np.hypot(e - 55, n - 250):.2f} m from round one's (55, 250)")
print(f"heading {q[3]:.3f} pitch {q[4]:.3f} roll {q[5]:.3f} k {q[6]:.1f} centre ({q[7]:.1f}, {q[8]:.1f})")
J = s.jac
try:
    cov = np.linalg.inv(J.T @ J) * max(rms, 1.0) ** 2
    sd = np.sqrt(np.diag(cov))
    print('sd (1 sigma): east/north/up m', sd[[2, 0, 1]].round(2), 'heading/pitch/roll deg', sd[3:6].round(3), 'k', sd[6].round(1), 'centre', sd[7:9].round(1))
except np.linalg.LinAlgError:
    print('singular')
print('engine', json.dumps({**engine(C, q[3], q[4], q[5]), 'k': round(float(q[6]), 1), 'centre': [round(float(q[7]), 1), round(float(q[8]), 1)]}))
json.dump({'rms': rms, 'q': q.tolist(), 'residuals': dict(zip(names, [float(v) for v in res]))}, open(os.path.join(HERE, 'fit.out.json'), 'w'), indent=1)
