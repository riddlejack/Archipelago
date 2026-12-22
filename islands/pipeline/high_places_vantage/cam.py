# The engine's camera for the tripod fit (site/src/islands/camera.ts: aim, rotateZ, the off-axis window of THE CUT).
# World metres of the bowl-village cut: x north of the cut's centre, y over the lake, z east of it. Map metres
# (east, north of the island's origin) go to world by the cut's fromMap (cut.ts; up bearing 270: x = n - cn, z = e - ce).
import numpy as np

D2R = np.pi / 180
CENTRE_MAP = (-200.0, -1200.0)  # bowl-village heights.json centre_map_m (east, north)
SIZE = (2200, 1384)  # the photograph's 2200 rendition


def from_map(e, n, y=0.0):
    return np.array([n - CENTRE_MAP[1], y, e - CENTRE_MAP[0]])


def to_map(p):
    return p[2] + CENTRE_MAP[0], p[0] + CENTRE_MAP[1]


def axes(heading, pitch, roll):
    """forward, right, up of the engine's camera: heading a compass bearing (map), pitch up, roll as cam.rotateZ"""
    h, p = heading * D2R, pitch * D2R
    F = np.array([np.cos(h) * np.cos(p), np.sin(p), np.sin(h) * np.cos(p)])
    R = np.cross(F, [0, 1, 0]); R /= np.linalg.norm(R)
    U = np.cross(-F, R)
    c, s = np.cos(roll * D2R), np.sin(roll * D2R)
    return F, c * R + s * U, -s * R + c * U


def project(P, C, heading, pitch, roll, k, cx, cy):
    F, R, U = axes(heading, pitch, roll)
    d = np.atleast_2d(P) - C
    z = d @ F
    return np.c_[cx + k * (d @ R) / z, cy - k * (d @ U) / z]


def engine(C, heading, pitch, roll):
    """the descent's position, target (along the principal ray) and roll"""
    F, _, _ = axes(heading, pitch, 0)
    return dict(position=[round(float(v), 3) for v in C], target=[round(float(v), 3) for v in C + 200 * F], roll=round(float(roll), 3))
