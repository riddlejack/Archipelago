"""The Holy Cities island's men of 09:12 on the sagrato (Jack's façade photograph, DSC_6834): the ten priests before the
altar and the men standing round it, each in his own pose and clothes, in one binary the island loads
(site/src/islands/holy-cities/mass.ts).

    blender -b --python-exit-code 1 -P pipeline/holy_cities_mass.py -- site/src/islands/holy-cities/data/mass-0912.bin

(MASS_ONLY=name,... builds only those. No sheet: the line-up beside his frame was checked in a scratch render.)

Why apart from the crowd (holy_cities_people.py): the crowd's eight bodies in six poses stand in trousers with the right
arm held out to carry a branch, and these men, the nearest to the photograph's camera, were given its `rest` pose (Jack,
November 29: "They're all standing with one arm off to the side ... None of them have natural posture"; "these guys have
normal pants on, but in the photos you can tell they're wearing these like robes"). Here each is built once: the same
MakeHuman bodies (CC0, through MPFB 2) posed with the crowd's own two-bone IK (this file runs holy_cities_people.py's
functions), then dressed in cloth made here: a cassock's skirt to the ground in pleats, sashes and their tails, overcoats
and jackets that hang from the chest to their hems, a tailcoat's tails, sleeves and trousers as tubes round the limbs,
collars, shirt fronts, ties, a parka's hood. The body, the sleeves, the skirts and the trousers are fused in one skin
(a voxel remesh; fingers become mitts, so no hand or face has a detail to identify) and decimated, the head apart from
the body so a hairline stays fine; sashes, collars, shirts, ties and cuffs are pieces of their own, so their edges are
clean. Normals are the fine skin's. No photograph is read; poses, cloth and heights were read off the frame by eye.

THE FRAME. As the crowd's: metres, y up, facing +z, right hand toward -x, feet on y = 0, at the size each stands in his
frame (SPEC `top`: the crown's height over the floor, the head bowed where it is).

THE FILE. 'HCM1', a uint32 byte length of a JSON header, the header (padded to 4 bytes), then per figure and level
positions (int16 xyz, metres times QPOS), normals (int8 xyz, padded to 4), garment and occlusion (uint8 each), and
uint16 triangles, at the byte offsets the header gives. Colours are the island's (mass.ts).
"""
import json
import math
import os
import random
import struct
import sys
import time

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import convex_hull_2d
from mathutils.kdtree import KDTree

_here = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(_here, "holy_cities_people.py")).read()
assert _src.rstrip().endswith("main()")
exec(compile(_src.rstrip()[: -len("main()")], "holy_cities_people.py", "exec"))

OUT = ARGS[0] if ARGS else "mass-0912.bin"
QPOS = 8192.0
# cloth: the priest's cassock, a coat or jacket, trousers, shoes, white shirt, tie, sash, cuff, trim (a hem's piping)
MPARTS = dict(skin=0, hair=1, coat=2, legs=3, shoes=4, shirt=5, tie=6, sash=7, trim=8)
FAR_TRIS = 420

# --- poses -------------------------------------------------------------------------------------------------------------


def legs(w=0.1, dx=0.0, lead=0.0, drop=0.008, knee=0.0):
    """standing: the ankles w either side, the weight dx to his left, the left foot `lead` ahead of the right"""
    return dict(
        pelvis=lambda R: (dx, R["hipY"] - drop - knee, 0.0),
        ankle=dict(L=lambda R: (w, R["ankleY"], lead / 2), R=lambda R: (-w, R["ankleY"], -lead / 2)),
        knee_pole=dict(L=(0.15, 0, 1), R=(-0.15, 0, 1)), holds=None,
    )


def arms(L, R):
    return dict(wrist=dict(L=L[0], R=R[0]), elbow_pole=dict(L=L[1], R=R[1]), curl=dict(L=L[2], R=R[2]))


def side(sg, z=0.05, y=-0.485, x=0.045, curl=28):
    """an arm hanging, the elbow a little bent"""
    return ("hang", (sg * x, y, z)), (sg * 0.25, 0, -1), curl


def at(x, y, z, pole, curl=45):
    return ("abs", (x, y, z)), pole, curl


def joined(y=-0.36, z=0.3, dx=0.075, out=0.5, dy=0.0):
    """the hands joined before the belly, the elbows at the sides"""
    return at(dx, y, z, (out, -0.5, -0.7), 30), at(-dx, y + dy, z - 0.01, (-out, -0.5, -0.7), 30)


def P(legs_, arms_, lean=(0.0, 0.0), pitch=-0.1, yaw=0.0, neck=None, roll=0.0):
    d = dict(legs_)
    d.update(arms_)
    d.update(lean=lean, pitch=pitch)
    if yaw:
        d["yaw"] = yaw
    if neck:
        d["neck"] = neck
    return d


# the priests' hands: joined or on a book before them
def bowed(p, fwd, lean=0.04, lx=0.0, yaw=0.0):
    return dict(pitch=-p, neck=(0.0, 1.0, fwd), lean=(lx, lean), yaw=yaw)


def man(age, weight, height, muscle=0.5, skin=0.1):
    return dict(gender=1.0, age=age, muscle=muscle, weight=weight, height=height, proportions=0.5)


# --- the men (the photograph, left to right) ------------------------------------------------------------------------------
# top: the crown's height over the floor as it stands. cloth: 'cassock' or a coat with its hem's height; `waist` the
# skirt's top under the arms.
def priest(name, top, body, pose_, sash=True, tail=None, hem=(0.315, 0.29), seed=1, collar=False):
    return dict(name=name, top=top, body=body, pose=pose_, cloth="cassock", sash=sash, tail=tail, hem=hem, seed=seed, collar=collar, tris=1750)


SPEC = [
    # 0: no sash, taller, a long coat to the ground, his arms hanging, his face turned to his right hand side
    dict(name="p0", top=1.88, body=man(0.5, 0.5, 0.62), pose=P(legs(0.09), arms(side(1, 0.02, -0.49, 0.1), side(-1, 0.05, -0.49, 0.06)), pitch=-0.02, yaw=-0.45),
         cloth="cassock", sash=False, hem=(0.36, 0.32), seed=10, collar=True, tris=1750, straight=True),
    priest("p1", 1.665, man(0.55, 0.66, 0.53), P(legs(0.1, 0.01), arms(*joined(-0.36, 0.29, 0.075, 0.7)), **bowed(1.15, 1.1, 0.07)), seed=11, tail=("R", 0.33), hem=(0.36, 0.32)),
    priest("p2", 1.6, man(0.6, 0.56, 0.47), P(legs(0.1, -0.01), arms(*joined(-0.37, 0.29, 0.06)), **bowed(1.0, 1.0, 0.06, 0.01)), seed=12, tail=("L", 0.36), hem=(0.335, 0.31)),
    priest("p3", 1.57, man(0.62, 0.66, 0.43), P(legs(0.1), arms(at(0.1, -0.4, 0.27, (0.8, -0.4, -0.8)), at(-0.06, -0.36, 0.29, (-0.6, -0.5, -0.7))), **bowed(0.8, 0.8, 0.06, -0.015, 0.1)), seed=13, hem=(0.39, 0.33)),
    priest("p4", 1.695, man(0.7, 0.72, 0.56), P(legs(0.11, 0.015), arms(*joined(-0.35, 0.3, 0.08, 0.75)), **bowed(1.0, 1.0, 0.09, 0.02, 0.15)), seed=14, hem=(0.4, 0.34)),
    # 5: no red (a black band), bent forward to his left, the white collar at the nape
    priest("p5", 1.645, man(0.48, 0.54, 0.58), P(legs(0.1, 0.02), arms(*joined(-0.37, 0.31, 0.08)), **bowed(1.1, 1.3, 0.27, 0.05, 0.2)), seed=15, sash="black", collar=True, hem=(0.39, 0.33)),
    # 6: bent far over
    priest("p6", 1.5, man(0.66, 0.66, 0.5), P(legs(0.11), arms(*joined(-0.4, 0.3, 0.08, 0.7)), **bowed(1.7, 2.4, 0.3, 0.04)), seed=16, hem=(0.37, 0.33)),
    priest("p7", 1.735, man(0.45, 0.54, 0.55), P(legs(0.09, 0.01), arms(*joined(-0.36, 0.28, 0.06)), **bowed(0.75, 0.7, 0.05, 0.0, 0.15)), seed=17, hem=(0.34, 0.31)),
    priest("p8", 1.74, man(0.5, 0.6, 0.58), P(legs(0.1, -0.015), arms(*joined(-0.35, 0.29, 0.07, 0.6)), **bowed(0.95, 0.9, 0.12, 0.03, 0.4)), seed=18, hem=(0.37, 0.32), tail=("R", 0.3)),
    priest("p9", 1.85, man(0.44, 0.56, 0.67), P(legs(0.1, -0.02), arms(*joined(-0.37, 0.29, 0.07)), **bowed(0.85, 0.7, 0.07, 0.03, 0.4)), seed=19, hem=(0.36, 0.32)),
    # the men
    dict(name="usher", top=1.81, body=man(0.8, 0.6, 0.57), pose=P(legs(0.12, 0.0, 0.03), arms(at(0.085, -0.52, 0.2, (1, -0.1, -0.8), 40), at(-0.08, -0.55, 0.23, (-1, -0.1, -0.8), 40)), pitch=0.02, yaw=-0.85),
         cloth="tails", hem=0.5, seed=30, shirt="white-tie", cuffs=True, tris=2500),
    dict(name="greyhair", top=1.71, body=man(0.76, 0.68, 0.5), pose=P(legs(0.09, 0.0, 0.04), arms(at(0.09, -0.47, 0.24, (1, -0.2, -0.9), 40), at(-0.08, -0.45, 0.24, (-1, -0.2, -0.9), 40)), pitch=-0.06, yaw=0.5, lean=(0, 0.015)),
         cloth="coat", hem=0.4, seed=31, tris=2100),
    priest("priestB", 1.71, man(0.74, 0.62, 0.5), P(legs(0.1), arms(at(0.06, -0.36, 0.29, (0.75, -0.3, -0.7)), at(-0.08, -0.35, 0.28, (-0.45, -0.5, -0.7))), pitch=-0.12, lean=(0, 0.02)), sash=False, seed=32, hem=(0.3, 0.28), collar=True) | dict(trim=True),
    dict(name="short", top=1.6, body=man(0.45, 0.5, 0.38), pose=P(legs(0.12), arms(at(0.06, -0.44, -0.17, (1, 0, -0.6), 40), at(-0.03, -0.46, -0.17, (-1, 0, -0.6), 40)), pitch=-0.05, yaw=-0.1),
         cloth="jacket", hem=0.71, seed=33, shirt="tie", tris=2100),
    dict(name="white", top=1.76, body=man(0.84, 0.62, 0.53), pose=P(legs(0.11, 0.02), arms(side(1, 0.08, -0.47, 0.06), side(-1, 0.06, -0.48, 0.05)), pitch=-0.16, lean=(0, 0.02), yaw=0.15),
         cloth="jacket", hem=0.76, seed=34, shirt="tie", tris=2100),
    dict(name="turned", top=1.755, body=man(0.8, 0.6, 0.52), pose=P(legs(0.1, 0.0, -0.24, 0.015), arms(side(1, 0.16, -0.46, 0.03), side(-1, 0.12, -0.46, 0.05)), pitch=-0.15, lean=(0, 0.13), yaw=0.1, neck=(0, 1, 0.25)),
         cloth="tails", hem=0.46, seed=35, shirt="tie", cuffs=True, tris=2150),
    dict(name="navyR", top=1.79, body=man(0.5, 0.64, 0.57), pose=P(legs(0.12, 0.0, 0.1), arms(at(0.07, -0.45, -0.18, (1, 0, -0.6), 40), at(-0.03, -0.47, -0.18, (-1, 0, -0.6), 40)), pitch=-0.05, yaw=0.1, lean=(0, 0.11), neck=(0, 1, 0.2)),
         cloth="coat", hem=0.3, flare=0.04, seed=36, shirt="plain", tris=2150),
    dict(name="baldR", top=1.79, body=man(0.72, 0.74, 0.55), pose=P(legs(0.12), arms(at(-0.1, -0.27, 0.235, (1, -0.8, 0.1), 30), at(0.1, -0.31, 0.2, (-1, -0.8, 0.1), 30)), pitch=-0.02),
         cloth="coat", hem=0.41, seed=37, tris=2100),
    dict(name="ambo", top=1.86, body=man(0.56, 0.6, 0.62), pose=P(legs(0.11), arms(side(1, 0.06, -0.48, 0.05), side(-1, 0.07, -0.47, 0.04)), pitch=-0.04, yaw=-0.6),
         cloth="jacket", hem=0.79, seed=38, shirt="tie", tris=2100),
    dict(name="parka", top=1.84, body=man(0.7, 0.66, 0.6), pose=P(legs(0.12), arms(side(1, 0.1, -0.47, 0.06), side(-1, 0.13, -0.46, 0.04)), pitch=-0.06, yaw=-0.3),
         cloth="parka", hem=0.71, seed=39, tris=2150),
    dict(name="young", top=1.765, body=man(0.5, 0.66, 0.55), pose=P(legs(0.12, 0.01), arms(at(0.06, -0.21, 0.25, (0.45, -1, -0.35), 50), at(-0.1, -0.24, 0.26, (-0.45, -1, -0.35), 40)), pitch=-0.32, yaw=-0.12, neck=(0, 1, 0.2)),
         cloth="coat", hem=0.58, seed=40, shirt="tie", tris=2200),
    dict(name="baldL", top=1.85, body=man(0.74, 0.74, 0.61), pose=P(legs(0.1, 0.0, 0.16), arms(at(0.2, -0.5, 0.05, (0.35, 0, -1), 35), at(-0.2, -0.49, 0.06, (-0.35, 0, -1), 35)), pitch=0.0, lean=(0, -0.02)),
         cloth="coat", hem=0.77, pocket=True, seed=41, shirt="tie", tris=2200),
    dict(name="navyL", top=1.86, body=man(0.7, 0.72, 0.61), pose=P(legs(0.15), arms(at(0.1, -0.37, 0.3, (1.0, -0.5, -0.6), 45), at(-0.1, -0.37, 0.3, (-1.0, -0.6, -0.6), 45)), pitch=-0.35, neck=(0, 1, 0.22)),
         cloth="jacket", hem=0.85, seed=42, ease=0.055, fall=0.1, highcollar=True, tris=2150),
]


# --- cloth ---------------------------------------------------------------------------------------------------------------


def ring_mesh(name, rings, cap=True):
    """a closed loft through rings of points (Blender world)"""
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    n = len(rings[0])
    for A, C in zip(vs, vs[1:]):
        for k in range(n):
            bm.faces.new((A[k], A[(k + 1) % n], C[(k + 1) % n], C[k]))
    if cap:
        bm.faces.new(list(reversed(vs[0])))
        bm.faces.new(vs[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(name, me)


def tube_mesh(name, pts, radii, n=20):
    """a round tube along a polyline (Blender world), its ends closed"""
    rings = []
    for k, p in enumerate(pts):
        d = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
        u = d.cross(Vector((0, 1, 0)))
        if u.length < 0.1:
            u = d.cross(Vector((1, 0, 0)))
        u.normalize()
        w = d.cross(u)
        r = radii[k] if isinstance(radii[k], tuple) else (radii[k], radii[k])
        rings.append([p + u * math.cos(a) * r[0] + w * math.sin(a) * r[1] for a in (j * math.tau / n for j in range(n))])
    return ring_mesh(name, rings)


def sample(pts, k):
    """k points along a polyline, evenly"""
    L = [0.0]
    for a, b in zip(pts, pts[1:]):
        L.append(L[-1] + (b - a).length)
    out = []
    for j in range(k):
        t = L[-1] * j / (k - 1)
        i = max(i for i in range(len(L) - 1) if L[i] <= t + 1e-9)
        f = (t - L[i]) / max(1e-9, L[i + 1] - L[i])
        out.append(pts[i].lerp(pts[i + 1], f))
    return out


def lerp(a, b, t):
    return a + (b - a) * t


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


class Torso:
    """the posed body's slices without its arms (Blender z up): centre and half-extents of x and of the facing axis"""

    def __init__(self, me, wts):
        arm = ("upperarm", "lowerarm", "wrist", "finger", "metacarpal", "shoulder", "clavicle", "neck", "head", "jaw", "eye", "tongue", "oris", "levator", "special", "temporalis", "risorius", "orbicularis", "foot", "toe")
        self.p = []
        for v in me.vertices:
            w = sum(x for n, x in wts[v.index] if n.startswith(arm))
            if w < 0.35:
                self.p.append(v.co.copy())

    def at(self, z, h=0.025):
        pts = [c for c in self.p if abs(c.z - z) < h]
        if len(pts) < 8:
            pts = sorted(self.p, key=lambda c: abs(c.z - z))[:24]
        xs, ys = [c.x for c in pts], [c.y for c in pts]
        return (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, (max(xs) - min(xs)) / 2, (max(ys) - min(ys)) / 2


def outline(torso, z, n, hipz):
    """the torso's hull at z as n radii round its middle (the hips' middle below them: cloth hangs plumb from there)"""
    cx, cy, _, _ = torso.at(max(z, hipz - 0.02), 0.04)
    pts = [(c.x, c.y) for c in torso.p if abs(c.z - z) < 0.03]
    if len(pts) < 8:
        pts = [(c.x, c.y) for c in sorted(torso.p, key=lambda c: abs(c.z - z))[:24]]
    hull = [pts[i] for i in convex_hull_2d(pts)]
    out = []
    for k in range(n):
        a = k * math.tau / n
        dx, dy = math.cos(a), math.sin(a)
        best = 0.02
        for (x0, y0), (x1, y1) in zip(hull, hull[1:] + hull[:1]):
            ex, ey = x1 - x0, y1 - y0
            den = dx * ey - dy * ex
            if abs(den) < 1e-9:
                continue
            t = ((x0 - cx) * ey - (y0 - cy) * ex) / den
            u = ((x0 - cx) * dy - (y0 - cy) * dx) / den
            if t > 0 and -1e-6 <= u <= 1 + 1e-6:
                best = max(best, t)
        out.append(best)
    # the hull's corners rounded
    for _ in range(2):
        out = [0.25 * out[k - 1] + 0.5 * out[k] + 0.25 * out[(k + 1) % n] for k in range(n)]
    return cx, cy, out


def skirt(torso, z0, z1, ease, hem, seed, folds, hipz, rings=18, n=72, tuck=0.0, fall=0.35, flare=0.0):
    """cloth from z0 down to z1 (Blender z): the torso's outline with `ease` at the top (less `tuck` there, under what it
    joins), hanging from its widest (it draws in under a bulge by no more than `fall` a metre), out to the half-extents
    `hem` (x, facing axis) at the foot if given, else out by `flare`; `folds` its pleats' depth at the hem (m)"""
    rnd = random.Random(seed)
    # the pleats: more behind than before, each its own place, width and depth, starting at the waist or a little under
    pl = []
    m = 9
    for k in range(m):
        a = (k + 0.5 + rnd.uniform(-0.3, 0.3)) / m * math.tau
        back = 0.5 + 0.5 * math.sin(a)  # 1 at +y (behind)
        pl.append((a, rnd.uniform(0.13, 0.22), rnd.uniform(0.45, 1.0) * (0.55 + 0.45 * back), rnd.uniform(0.0, 0.25), rnd.uniform(-0.1, 0.1)))
    waves = [(3, rnd.uniform(0, 6.28), 0.35), (5, rnd.uniform(0, 6.28), 0.25)]
    out, prev, R0 = [], None, None
    dz = (z0 - z1) / (rings - 1)
    for j in range(rings):
        t = j / (rings - 1)
        z = z0 - dz * j
        CX, CY, R = outline(torso, z, n, hipz)
        e = ease - tuck * (1 - smooth(0, 0.13, z0 - z))
        R = [r + e for r in R]
        if prev:
            R = [max(r, q - fall * dz) for r, q in zip(R, prev)]
        prev = R
        R0 = R0 or R
        ring = []
        for k in range(n):
            a = k * math.tau / n
            c, s_ = math.cos(a), math.sin(a)
            r = R[k] + flare * t * t
            if hem:
                rh = 1 / math.sqrt((c / hem[0]) ** 2 + (s_ / hem[1]) ** 2)
                r = max(R[k], lerp(R0[k], rh, t))
            d = 0.0
            for pa, pw, pd, p0, sl in pl:
                da = math.atan2(math.sin(a - pa - sl * t), math.cos(a - pa - sl * t))
                d -= pd * math.exp(-(da / pw) ** 2) * smooth(p0, 1.0, t)
            for nw, ph, am in waves:
                d += am * math.sin(nw * a + ph) * t
            r += folds * d
            ring.append(Vector((CX + r * c, CY + r * s_, z)))
        out.append(ring)
    return list(reversed(out))


def panel(torso, z0, z1, a0, a1, ease, hipz, flare=0.03, thick=0.017, n=24, rings=14):
    """a tailcoat's tails: a sheet behind from z0 to z1 over the angles a0 to a1 (behind is pi/2), `thick` through"""
    rows_o, rows_i, prev = [], [], None
    N = 72
    for j in range(rings):
        t = j / (rings - 1)
        z = lerp(z0, z1, t)
        CX, CY, R = outline(torso, z, N, hipz)
        R = [r + ease for r in R]
        if prev:
            R = [max(r, q - 0.12 * (z0 - z1) / (rings - 1)) for r, q in zip(R, prev)]
        prev = R
        # the tails narrow a little to the hem
        s = 1 - 0.28 * t
        ro, ri = [], []
        for k in range(n):
            a = math.pi / 2 + (lerp(a0, a1, k / (n - 1)) - math.pi / 2) * s
            x = a / math.tau * N
            i = int(x)
            r = lerp(R[i % N], R[(i + 1) % N], x - i) + flare * t
            # the vent between the two
            r -= 0.02 * t * math.exp(-((a - math.pi / 2) / 0.12) ** 2)
            ro.append(Vector((CX + r * math.cos(a), CY + r * math.sin(a), z)))
            ri.append(Vector((CX + (r - thick) * math.cos(a), CY + (r - thick) * math.sin(a), z)))
        rows_o.append(ro)
        rows_i.append(ri)
    bm = bmesh.new()
    O = [[bm.verts.new(p) for p in r] for r in rows_o]
    I = [[bm.verts.new(p) for p in r] for r in rows_i]
    J = rings
    for j in range(J - 1):
        for k in range(n - 1):
            bm.faces.new((O[j][k], O[j][k + 1], O[j + 1][k + 1], O[j + 1][k]))
            bm.faces.new((I[j][k + 1], I[j][k], I[j + 1][k], I[j + 1][k + 1]))
        bm.faces.new((O[j][0], O[j + 1][0], I[j + 1][0], I[j][0]))
        bm.faces.new((O[j + 1][-1], O[j][-1], I[j][-1], I[j + 1][-1]))
    for k in range(n - 1):
        bm.faces.new((O[0][k + 1], O[0][k], I[0][k], I[0][k + 1]))
        bm.faces.new((O[-1][k], O[-1][k + 1], I[-1][k + 1], I[-1][k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new("tails")
    bm.to_mesh(me)
    bm.free()
    return link("tails", me)


def band(centre, axis, fwd, prof, n=32, name="band", thick=0.008):
    """a thin band round an axis: prof is [(along, half-width across, half-depth, shift forward)], outside and back in"""
    axis = axis.normalized()
    fwd = (fwd - axis * fwd.dot(axis)).normalized()
    sd = axis.cross(fwd)
    ring = lambda q, d: [centre + axis * q[0] + fwd * q[3] + sd * math.cos(a) * (q[1] - d) + fwd * math.sin(a) * (q[2] - d) for a in (k * math.tau / n for k in range(n))]
    rings = [ring(q, 0.0) for q in prof] + [ring(q, thick) for q in reversed(prof)]
    return ring_mesh(name, rings + [rings[0]], cap=False)


def build_man(S):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    macro = TargetService.get_default_macro_info_dict()
    macro.update(S["body"])
    macro["race"] = {"asian": 0.2, "caucasian": 0.7, "african": 0.1}
    body = HumanService.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
    rig = HumanService.add_builtin_rig(body, "default")
    reset(rig, rig.location.copy())
    bpy.context.view_layer.update()
    ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    stand = max((body.matrix_world @ v.co).z for v in ev.vertices)
    L_arm = (wh(rig, "upperarm01.L") - wh(rig, "lowerarm01.L")).length + (wh(rig, "lowerarm01.L") - wh(rig, "wrist.L")).length
    pz = dict(S["pose"])
    # a hanging arm: the direction from the shoulder, all but straight
    pz["wrist"] = {k: ("sh", tuple(Vector(w[1]).normalized() * L_arm * 0.975)) if w[0] == "hang" else w for k, w in pz["wrist"].items()}
    pose(rig, pz, 0.0)
    hb, ht = wh(rig, "head"), wt(rig, "head")
    up = (ht - hb).normalized()
    eyes = (wh(rig, "eye.L") + wh(rig, "eye.R")) / 2
    fwd = eyes - hb
    fwd = (fwd - up * fwd.dot(up)).normalized()
    sidev = up.cross(fwd)
    neck, neck3 = wh(rig, "neck01"), wh(rig, "head")
    hips = (wh(rig, "upperleg01.L") + wh(rig, "upperleg01.R")) / 2
    tup = (neck - hips).normalized()
    tf = B(0, 0, 1)
    tf = (tf - tup * tf.dot(tup)).normalized()
    ts = tup.cross(tf)
    J = {f"{b}.{s}": wh(rig, f"{b}.{s}") for b in ("upperarm01", "lowerarm01", "wrist", "upperleg01", "lowerleg01", "foot") for s in "LR"}
    J["wrist2.L"], J["wrist2.R"] = wt(rig, "wrist.L"), wt(rig, "wrist.R")
    me, reg, wts = posed_mesh(body, rig)
    torso = Torso(me, wts)
    cloth, hem = S["cloth"], S["hem"]
    ease = S.get("ease", dict(cassock=0.03, coat=0.045, parka=0.05, jacket=0.034, tails=0.026)[cloth])

    for v in me.vertices:
        if reg[v.index] in ("head", "neck"):
            t = smooth(-0.07, 0.01, (v.co - hb).dot(up))
            v.co = hb + (v.co - hb) * (1 + 0.12 * t) - up * 0.022 * t
    eyes = hb + (eyes - hb) * 1.12 - up * 0.022
    # the body: hair over the scalp, the torso and the arms pushed out a little under the sleeves
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.normal_update()
    region = []
    for v in bm.verts:
        r = reg[v.index]
        if r in ("head", "neck"):
            d = v.co - eyes
            u, f, s = d.dot(up), d.dot(fwd), d.dot(sidev)
            if r == "head" and (u > 0.056 or (f < -0.072 and u > -0.07) or (abs(s) > 0.062 and u > 0.012 and f < -0.025)):
                r = "hair"
            else:
                r = "skin"
        elif r in ("hem", "legs"):
            r = "legs"
        elif r == "top":
            r = "coat"
        region.append(r)
    arm_w = ("upperarm", "lowerarm", "wrist", "finger", "metacarpal")
    armv = {v.index for v in bm.verts if sum(x for n, x in wts[v.index] if n.startswith(arm_w)) > 0.25}
    thick = dict(skin=0.0, hair=0.007, coat=ease * 0.75, legs=0.012, shoes=0.014)
    soft = [v for v in bm.verts if region[v.index] in ("coat", "legs")]
    for _ in range(8):
        bmesh.ops.smooth_vert(bm, verts=soft, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * thick[region[v.index]]
    face_reg = []
    for fc in bm.faces:
        rs = [region[v.index] for v in fc.verts]
        face_reg.append(max(set(rs), key=rs.count))
    bm.to_mesh(me)
    bm.free()
    chest_v = [v.co.copy() for v in me.vertices]
    chest_f = [tuple(q.vertices) for q in me.polygons if not any(i in armv for i in q.vertices)]
    body_o = link("dressed", me)
    for o in list(bpy.data.objects):
        if o is not body_o and o.type == "MESH":
            bpy.data.objects.remove(o)
    fuse, pieces = [(body_o, face_reg)], []
    add = lambda o, r: fuse.append((o, [r] * len(o.data.polygons)))
    piece = lambda o, r: pieces.append((o, r))

    # sleeves: tubes from inside the shoulder to the wrist, looser than the arm
    slack = dict(cassock=0.021, coat=0.024, parka=0.028, jacket=0.016, tails=0.014)[cloth]
    for s in "LR":
        sh, el, wr = J[f"upperarm01.{s}"], J[f"lowerarm01.{s}"], J[f"wrist.{s}"]
        inner = sh + (sh - el).normalized() * 0.012 - tup * 0.026
        pts = sample([inner, el], 6) + sample([el, wr - (wr - el).normalized() * 0.005], 6)[1:]
        # round the elbow
        for k in range(1, len(pts) - 1):
            if k in (4, 5, 6):
                pts[k] = pts[k] * 0.6 + (pts[k - 1] + pts[k + 1]) * 0.2
        rr = [0.05 + slack * 0.5, 0.058 + slack * 0.8, 0.061 + slack, 0.06 + slack, 0.058 + slack, 0.056 + slack] + [lerp(0.056, 0.043, k / 5) + slack for k in range(1, 6)]
        add(tube_mesh("sleeve", pts, rr), "coat")

    # trousers: straight tubes from the hip to the shoe
    if cloth != "cassock":
        for s in "LR":
            hp, kn, an = J[f"upperleg01.{s}"], J[f"lowerleg01.{s}"], J[f"foot.{s}"]
            pts = sample([hp, kn], 6) + sample([kn, an - Vector((0, 0, 0.035))], 6)[1:]
            rr = [0.07, 0.085] + [lerp(0.1, 0.083, k / 5) for k in range(2, 6)] + [lerp(0.082, 0.077, k / 5) for k in range(1, 6)]
            rr = [(r, r * 1.04) for r in rr]
            add(tube_mesh("trouser", pts, rr, 24), "legs")

    # the coat's body and skirt
    armpit = min(J["upperarm01.L"].z, J["upperarm01.R"].z) - 0.13
    hipz = hips.z
    waist = hipz + 0.1
    skirt_o = None
    if cloth == "cassock":
        # the bodice, then the skirt from the waist; or a long coat in one
        st = S.get("straight", False)
        if st:
            skirt_o = ring_mesh("skirt", skirt(torso, armpit + 0.05, 0.004, ease + 0.012, hem, S["seed"], 0.03, hipz, rings=26, tuck=0.05, fall=0.05))
        else:
            add(ring_mesh("bodice", skirt(torso, armpit + 0.05, waist, ease, None, S["seed"], 0.0, hipz, rings=12, tuck=0.045, fall=0.5)), "coat")
            skirt_o = ring_mesh("skirt", skirt(torso, waist + 0.03, 0.004, ease + 0.004, hem, S["seed"], 0.05, hipz, fall=0.0))
        add(skirt_o, "coat")
    elif cloth == "tails":
        add(ring_mesh("body", skirt(torso, armpit + 0.05, hipz + 0.07, ease, None, S["seed"], 0.0, hipz, rings=14, tuck=0.045, fall=0.6)), "coat")
        add(panel(torso, waist + 0.05, hem, math.radians(28), math.radians(152), ease + 0.002, hipz), "coat")
    else:
        # over the hips, the legs and the hands in its pockets
        fl = S.get("flare", dict(coat=0.045, parka=0.03, jacket=0.006)[cloth])
        add(ring_mesh("coat", skirt(torso, armpit + 0.05, hem, ease, None, S["seed"], dict(coat=0.016, parka=0.01, jacket=0.004)[cloth], hipz, rings=22, tuck=0.045, fall=S.get("fall", dict(coat=0.02, parka=0.0, jacket=0.28)[cloth]), flare=fl)), "coat")
    skirt_tree = BVHTree.FromObject(skirt_o, bpy.context.evaluated_depsgraph_get()) if skirt_o else None
    if cloth == "parka":
        # the hood lying on the shoulders behind the neck
        c = neck - tf * 0.075 - tup * 0.035
        o, r = ellipsoid("hood", c, (ts, (tup * 0.92 - tf * 0.38).normalized(), (tf * 0.92 + tup * 0.38).normalized()), (0.135, 0.115, 0.062), "coat")
        add(o, r)

    # ---- the pieces ----
    ndir = (neck3 - neck).normalized()
    if S.get("sash"):
        # 12.5 cm of it, over the skirt's top
        zs = waist - 0.005
        prof, inner = [], []
        N, slope = 28, -tup.y / max(0.3, tup.z)
        for k in range(4):
            z = zs + 0.115 * k / 3
            cx, cy, R = outline(torso, z, N, hipz)
            e = ease + 0.016 + (0.004 if k in (1, 2) else 0.0)
            o_, i_ = [], []
            for j in range(N):
                a = j * math.tau / N
                zz, X, Y, r = z, cx, cy, R[j]
                if abs(slope) > 0.05:
                    zz = z + slope * r * math.sin(a)
                    X, Y, R2 = outline(torso, zz, N, hipz)
                    r = R2[j]
                o_.append(Vector((X + (r + e) * math.cos(a), Y + (r + e) * math.sin(a), zz)))
                i_.append(Vector((X + (r + e - 0.03) * math.cos(a), Y + (r + e - 0.03) * math.sin(a), zz)))
            prof.append(o_)
            inner.append(i_)
        piece(ring_mesh("sash", prof + [inner[3], inner[0], prof[0]], cap=False), "sash" if S["sash"] is True else "coat")
    if S.get("cuffs"):
        for s in "LR":
            wr, el = J[f"wrist.{s}"], J[f"lowerarm01.{s}"]
            d = (wr - el).normalized()
            piece(band(wr + d * 0.0, d, B(0, 0.3, 1), [(-0.012, 0.043, 0.043, 0.0), (0.022, 0.042, 0.042, 0.0)], n=20, name="cuff", thick=0.012), "shirt")
    if S.get("trim"):
        ring = skirt(torso, waist + 0.03, 0.004, ease + 0.004, (hem[0] + 0.004, hem[1] + 0.004), S["seed"], 0.05, hipz, fall=0.0)[0:2]
        lo = [Vector((p.x, p.y, 0.004)) for p in ring[0]]
        hi = [Vector((p.x, p.y, 0.022)) for p in ring[0]]
        ins = [Vector((p.x * 0.96, p.y * 0.96, 0.022)) for p in ring[0]]
        piece(ring_mesh("trim", [lo, hi, ins], cap=False), "trim")

    # the chest without the arms, for what's laid on it
    for o, _ in fuse[1:]:
        if o.name.startswith(("coat", "body", "bodice")):
            k0 = len(chest_v)
            chest_v += [v.co.copy() for v in o.data.vertices]
            chest_f += [tuple(i + k0 for i in q.vertices) for q in o.data.polygons]
    chest = BVHTree.FromPolygons(chest_v, chest_f)
    srcs = []
    for o, freg in fuse:
        o.data.calc_loop_triangles()
        srcs.append((BVHTree.FromPolygons([v.co.copy() for v in o.data.vertices], [tuple(p.vertices) for p in o.data.polygons]), freg))

    # ---- fuse ----
    bpy.ops.object.select_all(action="DESELECT")
    for o, _ in fuse:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body_o
    bpy.ops.object.join()
    fig = bpy.context.view_layer.objects.active
    for mod, kw in (("REMESH", dict(mode="VOXEL", voxel_size=0.007)), ("SMOOTH", dict(factor=0.5, iterations=7))):
        m = fig.modifiers.new("m", mod)
        for k, v in kw.items():
            setattr(m, k, v)
        bpy.ops.object.modifier_apply(modifier="m")
    fine = BVHTree.FromObject(fig, bpy.context.evaluated_depsgraph_get())

    def collar(prof, r):
        ax = (ndir + tup * 0.6).normalized()
        o = band(neck + ax * 0.012 - tf * 0.004, ax, tf, prof, n=20)
        piece(o, r)

    if cloth == "cassock":
        collar([(-0.035, 0.082, 0.085, 0.0), (0.0, 0.073, 0.076, 0.0), (0.036, 0.067, 0.07, 0.0)], "coat")
        if S.get("collar"):
            collar([(0.02, 0.064, 0.067, 0.0), (0.048, 0.064, 0.067, 0.0)], "shirt")
    elif cloth != "parka":
        h = 0.02 if S.get("highcollar") else 0.0
        collar([(-0.035, 0.092, 0.088, 0.0), (0.0, 0.08, 0.081, 0.0), (0.024 + h, 0.075, 0.076, 0.001)], "coat")
        if S.get("shirt"):
            t = 0.058 if S["shirt"] == "white-tie" else 0.05
            collar([(0.0, 0.066, 0.07, 0.002), (t, 0.063, 0.067, 0.002)], "shirt")
    # the sash's tail, against the skirt
    if S.get("tail"):
        sg = 1 if S["tail"][0] == "L" else -1
        zs = waist - 0.005
        for d, L in ((0.0, S["tail"][1]), (0.055, S["tail"][1] * 0.88)):
            rows = []
            for k in range(7):
                z = zs + 0.05 - (L + 0.05) * k / 6
                hw = 0.03 + 0.005 * k / 6
                row = []
                for y in (-hw, hw):
                    yy = torso.at(zs - 0.03)[1] + 0.012 + d + y
                    hit = skirt_tree.ray_cast(Vector((sg * 1.0, yy, min(z, zs - 0.03))), Vector((-sg, 0, 0)), 1.2)
                    x = hit[0].x if hit[0] is not None else sg * 0.2
                    row.append((x + sg * (0.012 if z > zs - 0.03 else 0.004), yy))
                rows.append([Vector((row[0][0] + sg * 0.004, row[0][1], z)), Vector((row[0][0] + sg * 0.018, row[0][1], z)),
                             Vector((row[1][0] + sg * 0.018, row[1][1], z)), Vector((row[1][0] + sg * 0.004, row[1][1], z))])
            piece(ring_mesh("tail", rows), "sash")

    # the shirt's V and the tie, laid on the coat's front
    def laid(rows, lift, r):
        pts = [[None] * len(rows[0]) for _ in rows]
        for j, row in enumerate(rows):
            for k, (s, u) in enumerate(row):
                o = neck + ts * s + tup * u + tf * 0.5
                hit = chest.ray_cast(o, -tf, 0.8)
                pts[j][k] = (hit[0] if hit[0] is not None else neck + ts * s + tup * u + tf * 0.1) + tf * lift
        bm = bmesh.new()
        vs = [[bm.verts.new(p) for p in row] for row in pts]
        for A, C in zip(vs, vs[1:]):
            for k in range(len(A) - 1):
                bm.faces.new((A[k], A[k + 1], C[k + 1], C[k]))
        bm.normal_update()
        if bm.faces and sum((f.normal.dot(tf) for f in bm.faces)) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        m = bpy.data.meshes.new("laid")
        bm.to_mesh(m)
        bm.free()
        piece(link("laid", m), r)

    if S.get("shirt"):
        deep = {"white-tie": 0.36, "tie": 0.22, "plain": 0.1}[S["shirt"]]
        wid = {"white-tie": 0.075, "tie": 0.055, "plain": 0.05}[S["shirt"]]
        # (from under the collar to the V's point)
        rows = []
        for j in range(9):
            t = j / 8
            w = wid * (1 - t) ** (0.8 if S["shirt"] == "white-tie" else 1.0) * (0.75 + 0.25 * min(1, t * 6)) + 0.002
            u = -0.015 - deep * t
            rows.append([(-w + 2 * w * k / 6, u) for k in range(7)])
        laid(rows, 0.006, "shirt")
        if S["shirt"] == "tie":
            rows = [[(-w, u), (0, u), (w, u)] for w, u in [(0.02, -0.02), (0.015, -0.055), (0.02, -0.1), (0.026, -0.16), (0.018, -0.215)]]
            laid(rows, 0.011, "tie")
        if S["shirt"] == "white-tie":
            c = neck + ndir * 0.02 + tf * 0.078 - tup * 0.012
            hit = chest.ray_cast(c + tf * 0.3, -tf, 0.5)
            c = (hit[0] + tf * 0.012) if hit[0] is not None else c
            for sg in (-1, 1):
                rows = [[c + ts * sg * x + tup * h * y + tf * z for y, z in ((-1, 0.0), (1, 0.0), (1, 0.014), (-1, 0.014))] for x, h in ((0.004, 0.01), (0.05, 0.024), (0.058, 0.02))]
                piece(ring_mesh("bow", rows), "shirt")

    # ---- the levels ----
    k_top = S["top"] / max(v.co.z for v in fig.data.vertices)
    print(f"MAN {S['name']}: stands {stand:.2f} unposed, scaled {k_top:.3f} -> {stand * k_top:.2f}", flush=True)
    kdn = KDTree(len(fig.data.vertices))
    for v in fig.data.vertices:
        kdn.insert(v.co, v.index)
    kdn.balance()
    nors = [v.normal.copy() for v in fig.data.vertices]

    def fine_normal(c, own):
        n = Vector((0, 0, 0))
        for co, i, d in kdn.find_n(c, 7):
            if nors[i].dot(own) > 0.1:
                n += nors[i]
        return n.normalized() if n.length > 1e-6 else own

    pbvh = []
    for o, r in pieces:
        pbvh.append(BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get()))
    occl = [fine] + pbvh

    def ao_at(c, n):
        basis = n.to_track_quat("Z", "Y").to_matrix()
        o = c + n * 0.02
        return sum(1 for d in RAYS if all(t.ray_cast(o, basis @ d, 0.7)[0] is None for t in occl)) / len(RAYS)

    def collect(obj, acc, label=None, fine_n=True):
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bm.normal_update()
        pos, nor, part, ao, idx, key = acc
        for fc in bm.faces:
            c = fc.calc_center_median()
            r = label
            if r is None:
                best = 1e9
                for tree, freg in srcs:
                    hit = tree.find_nearest(c, 0.12)
                    if hit[0] is not None and hit[3] < best:
                        best, r = hit[3], freg[hit[2]]
                r = r or "coat"
                if r == "skin" and (c - neck).length < 0.24 and (c - neck).dot(ndir) < 0.03 and c.z > armpit + 0.05:
                    r = "coat"
            if r == "skin" and S.get("pocket") and c.z < armpit:
                r = "coat"
            p = MPARTS[r]
            for v in fc.verts:
                k = (obj.name, v.index, p) if label is None else (obj.name, v.index, p, 0)
                if k not in key:
                    key[k] = len(part)
                    n = fine_normal(v.co, v.normal) if fine_n else v.normal.copy()
                    pos.extend(c_ * k_top for c_ in T(v.co))
                    nor.extend(T(n))
                    part.append(p)
                    ao.append(ao_at(v.co, n))
                idx.append(key[k])
        bm.free()

    def decimated(obj, tris, cut=None):
        cp = obj.copy()
        cp.data = obj.data.copy()
        bpy.context.collection.objects.link(cp)
        if cut:
            co, no, keep_outer = cut
            bm = bmesh.new()
            bm.from_mesh(cp.data)
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_outer=not keep_outer, clear_inner=keep_outer)
            bm.to_mesh(cp.data)
            bm.free()
        bpy.context.view_layer.objects.active = cp
        dm = cp.modifiers.new("dec", "DECIMATE")
        dm.ratio = min(1.0, tris / max(1, sum(len(p.vertices) - 2 for p in cp.data.polygons)))
        bpy.ops.object.modifier_apply(modifier="dec")
        return cp

    levels = {}
    # the head cut off above the collar, finer than the body; its cut's under the collar's band
    cutc, cutn = neck + ndir * 0.03, ndir
    acc = ([], [], [], [], [], {})
    for cp in (decimated(fig, S["tris"], (cutc, cutn, False)), decimated(fig, 620, (cutc, cutn, True))):
        collect(cp, acc)
        bpy.data.objects.remove(cp)
    for o, r in pieces:
        collect(o, acc, r, fine_n=False)
    levels["near"] = acc
    acc = ([], [], [], [], [], {})
    cp = decimated(fig, FAR_TRIS)
    collect(cp, acc)
    bpy.data.objects.remove(cp)
    for o, r in pieces:
        if o.name.startswith(("sash", "laid")) and r in ("sash", "shirt"):
            cp = decimated(o, 60 if r == "sash" else 16)
            collect(cp, acc, r, fine_n=False)
            bpy.data.objects.remove(cp)
    levels["far"] = acc
    print(f"  {', '.join(f'{k} {len(v[4]) // 3} tris {len(v[2])} verts' for k, v in levels.items())}", flush=True)
    return levels


def main():
    t0 = time.time()
    only = [x for x in os.environ.get("MASS_ONLY", "").split(",") if x]
    blobs, offset, figures = [], 0, []

    def put(arr, fmt):
        nonlocal offset
        b = struct.pack(f"<{len(arr)}{fmt}", *arr)
        if len(b) % 4:
            b += b"\0" * (4 - len(b) % 4)
        a = offset
        blobs.append(b)
        offset += len(b)
        return a

    for S in SPEC:
        if only and S["name"] not in only:
            continue
        lv = build_man(S)
        e = dict(name=S["name"], top=S["top"], levels={})
        for k, (pos, nor, part, ao, idx, _) in lv.items():
            n8 = []
            for i in range(0, len(nor), 3):
                n8 += [max(-127, min(127, round(x * 127))) for x in nor[i:i + 3]] + [0]
            assert len(part) < 65536
            e["levels"][k] = dict(vertices=len(part), triangles=len(idx) // 3,
                                  position=put([max(-32767, min(32767, round(x * QPOS))) for x in pos], "h"), normal=put(n8, "b"),
                                  part=put(part, "B"), ao=put([round(a * 255) for a in ao], "B"), index=put(idx, "H"))
        figures.append(e)
    header = dict(version=1, source="pipeline/holy_cities_mass.py: MakeHuman (CC0) through MPFB 2; clothes made in the script", parts=MPARTS, qpos=QPOS, figures=figures)
    hb = json.dumps(header, separators=(",", ":")).encode()
    hb += b" " * ((4 - len(hb) % 4) % 4)
    with open(OUT, "wb") as fh:
        fh.write(b"HCM1")
        fh.write(struct.pack("<I", len(hb)))
        fh.write(hb)
        for b in blobs:
            fh.write(b)
    tn = sum(f["levels"]["near"]["triangles"] for f in figures)
    tf_ = sum(f["levels"]["far"]["triangles"] for f in figures)
    print(f"WROTE {OUT}: {len(figures)} men, near {tn} tris, far {tf_}, {8 + len(hb) + offset} bytes, {time.time() - t0:.0f} s")


main()
