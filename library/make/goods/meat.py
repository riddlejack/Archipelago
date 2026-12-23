"""A butcher's: joints, steaks and sausages on enamel trays, hams and salamis on hooks, cheese under them."""

from __future__ import annotations

import math

import bpy
import numpy as np

import kit
from figures import cord
from garden import GOLDEN, Petals, green, one
from kit import ball, block, lathe, mesh, stuff
from stage import Thing, paint, printed
from things import card, jar, lin, packet, planks, shelving, stock, tin

PI = math.pi


def _noise(rng, low, high, waves=30):
    return kit.noise2(int(rng.integers(1e6)), waves, low, high)


def _srgb(c):
    c = np.asarray(c, np.float32)
    return np.where(c < .0031308, c * 12.92, 1.055 * np.maximum(c, 0) ** (1 / 2.4) - .055)


LEAN, FAT, BONE = np.array([.225, .016, .014]), np.array([.66, .50, .37]), np.array([.62, .50, .38])


def grain_of(rng, n: int = 220, lean=LEAN, marble: float = .5) -> np.ndarray:
    """Cut meat, linear: long fibres, and fat running through in threads."""
    y, x = np.mgrid[0:n, 0:n] / n
    f, g, v = _noise(rng, 5, 22), _noise(rng, .6, 2.5), _noise(rng, 2, 7)
    c = lean * (1 + .16 * f(x, y * .35) + .20 * g(x, y))[..., None]
    thread = np.exp(-(v(x + .05 * f(x, y), y) / .11) ** 2) * np.clip(.6 + g(x * 2, y * 2), 0, 1) * marble
    return np.clip(c * (1 - thread[..., None]) + FAT * thread[..., None], 0, 1)


def slice_(rng, kind: str = "ribeye", size: float = .15, thick: float = .024) -> Thing:
    """A steak or a chop lying flat, cut face up."""
    n, na = 220, 90
    a = np.linspace(0, 2 * PI, na, endpoint=False)
    w = _noise(rng, .15, .5, 12)
    shape = {"ribeye": 1 + .12 * np.cos(2 * a + .4) + .05 * np.cos(3 * a), "sirloin": 1 + .30 * np.cos(2 * a) + .08 * np.cos(3 * a + 1), "chop": 1 + .22 * np.cos(2 * a) + .15 * np.cos(a), "tbone": 1 + .24 * np.cos(2 * a) + .12 * np.cos(3 * a)}[kind]
    r = shape * (1 + .06 * w(np.cos(a), np.sin(a)))
    r *= size / 2 / r.max()
    y, x = np.mgrid[0:n, 0:n] / n * 2 - 1
    y = -y
    q, t = np.hypot(x, y) * size / 2, np.arctan2(y, x) % (2 * PI)
    edge = np.interp(t, np.append(a, 2 * PI), np.append(r, r[0]))
    lean = {"chop": np.array([.52, .16, .13]), "sirloin": LEAN * 1.05}.get(kind, LEAN)
    im = grain_of(rng, n, lean, {"ribeye": .75, "chop": .25}.get(kind, .4))
    # fat round the outside, thickest on one side
    rim = size * (.030 + .060 * np.clip(np.cos(t - 2.0), 0, 1) ** 2) * (1 + .4 * _noise(rng, 1, 3)(x, y))
    k = np.clip((q - (edge - rim)) / (size * .012), 0, 1)[..., None]
    if kind == "ribeye":  # the seam round its eye
        s = np.exp(-((np.hypot(x + .22, y - .1) - .50 + .05 * w(x, y)) / .030) ** 2) * (np.cos(t - .2) > -.35)
        k = np.maximum(k, s[..., None] * .9)
    im = im * (1 - k) + FAT * (1 + .05 * _noise(rng, 3, 9)(x, y))[..., None] * k
    if kind == "tbone":
        b = np.minimum(np.abs(x + .05 * w(y, x)) + 9 * (y < -.10), np.abs(y - .62) + 9 * (np.abs(x) > .5)) < .055
        im[b] = BONE * .95
    m = printed(_srgb(np.clip(im, 0, 1)).astype(np.float32), .28, coat=.45)
    rows = [(.0, 0), (.5, 0), (.92, 0), (1.0, .18), (1.02, .5), (.98, 1)]
    v, uv = [], []
    for s, d in rows:
        for A, R in zip(a, r):
            v.append((math.cos(A) * R * s, math.sin(A) * R * s, thick * (1 - d) + .0016 * w(math.cos(A) * s * 3, math.sin(A) * s * 3)))
            uv.append((.5 + math.cos(A) * R * min(s, .985) / size, .5 + math.sin(A) * R * min(s, .985) / size))
    f = [(j * na + i, (j + 1) * na + i, (j + 1) * na + (i + 1) % na, j * na + (i + 1) % na) for j in range(len(rows) - 1) for i in range(na)]
    parts = [mesh("cut", v, f, m, True, uv)]
    if kind == "chop":  # a rib to hold it by
        L = size * .55
        parts.append(cord([(-size * .35, 0, thick * .5), (-size * .35 - L * .5, L * .12, thick * .55), (-size * .35 - L, L * .35, thick * .5)], .0055, paint("rib", tuple(BONE), .5, coat=.2)))
    return one(*parts, name=kind)


def _skin(name, colour, other, scale, bump=.2, fine=90, rough=.35, coat=.4):
    from things import skin
    return skin(name, colour, other, scale, rough, coat, bump, fine)


def sausage(rng, m, L: float = .11, r: float = .0135, bend: float = .25) -> list:
    t = np.linspace(-1, 1, 26)
    a = np.linspace(0, 2 * PI, 17)
    R = r * np.sqrt(np.clip(1 - np.abs(t) ** 7, 0, 1)) + .0012
    x, z = t * L / 2, -bend * L * .25 * (1 - t * t)
    v = [(X, math.cos(q) * k, Z + math.sin(q) * k) for X, Z, k in zip(x, z, R) for q in a]
    return [mesh("link", v, [(j * 17 + i, j * 17 + i + 1, (j + 1) * 17 + i + 1, (j + 1) * 17 + i) for j in range(25) for i in range(16)], m)]


CASING = [((.36, .13, .085), (.50, .23, .155)), ((.17, .036, .017), (.25, .065, .030)), ((.60, .40, .30), (.68, .50, .40)), ((.16, .022, .016), (.24, .05, .030))]


def links(rng, which: int, n: int = 8, long_: float = .12) -> Thing:
    """Hung over a hook: two strings of them side by side."""
    m = _skin("casing", *CASING[which % 4], 40, .25, 160, .32, .5)
    parts = []
    for side in (-1, 1):
        for k in range(n):
            o = sausage(rng, m, long_, .0145, float(rng.uniform(.1, .5)))[0]
            o.rotation_euler = (float(rng.normal(0, .1)), PI / 2 + side * (.16 if k == 0 else .04 * (-1) ** k), float(rng.uniform(-.6, .6)))
            o.location = (side * (.020 + .006 * min(k, 2)), float(rng.normal(0, .003)), -.055 - k * long_ * .985)
            parts.append(o)
    return one(*parts, name="links")


def coil(rng, which: int, r: float = .095) -> Thing:
    """One long sausage laid round and round."""
    m = _skin("casing", *CASING[which % 4], 40, .25, 160, .32, .5)
    t = np.linspace(0, 1, 160)
    turns = 3.2
    q = .018 + (r - .018) * t
    return one(cord([(math.cos(s * turns * 2 * PI) * k, math.sin(s * turns * 2 * PI) * k, .014) for s, k in zip(t, q)], .0132, m), name="coil")


def hung(rng, kind: str) -> Thing:
    """A ham, a salami, a flitch: its string at the origin, itself below."""
    string = paint("string", (.62, .55, .42), .9)
    n = _noise(rng, .5, 2.5, 16)
    if kind == "ham":
        L, w = .46, .13
        z, a = np.linspace(0, 1, 44), np.linspace(0, 2 * PI, 49)
        prof = np.interp(z, [0, .06, .22, .40, .62, .82, .95, 1], [.22, .27, .30, .55, .95, 1.0, .68, .05]) * w
        prof = np.convolve(np.pad(prof, 2, "edge"), np.ones(5) / 5, "valid")
        m = _skin("ham", (.30, .11, .035), (.46, .22, .085), 9, .35, 70, .5, .3)
        v = [(math.cos(q) * R * (1 + .06 * n(Z * 2, math.cos(q))), math.sin(q) * R * .72 * (1 + .06 * n(Z * 2 + 4, math.sin(q))), -.07 - Z * L) for Z, R in zip(z, prof) for q in a]
        parts = [mesh("ham", v, [(j * 49 + i, (j + 1) * 49 + i, (j + 1) * 49 + i + 1, j * 49 + i + 1) for j in range(43) for i in range(48)], m)]
        for k in range(9):  # its net
            for way in (-1, 1):
                p = []
                for s in np.linspace(.14, .97, 26):
                    q = k * 2 * PI / 9 + way * s * 2.4
                    R = float(np.interp(s, z, prof)) * 1.025 + .001
                    p.append((math.cos(q) * R, math.sin(q) * R * .72, -.07 - s * L))
                parts.append(cord(p, .0012, string, res=2))
        parts.append(cord([(0, 0, 0), (0, 0, -.10)], .0022, string))
    elif kind == "flitch":
        L, w, d = .52, .20, .035
        y, x = np.mgrid[0:300, 0:120] / 300
        im = np.empty((300, 120, 3), np.float32)
        band = np.sin(x * 60 + 1.8 * n(x * 2, y * 1.5)) + .5 * n(x * 9, y * 2)
        k = np.clip(band * 1.6 + .5, 0, 1)[..., None]
        im[:] = np.array([.27, .040, .028]) * k + np.array([.68, .46, .32]) * (1 - k)
        m = printed(_srgb(im).astype(np.float32), .35, coat=.4)
        b = kit.slab("side", w, L, d, .03, m, .008, at=(0, 0, -.10 - L / 2))
        parts = [b, cord([(-.03, 0, -.11), (0, 0, 0), (.03, 0, -.11)], .0022, string)]
    else:
        L, r = {"salami": (.34, .034), "thin": (.42, .019), "fat": (.40, .052)}[kind]
        c = {"salami": ((.44, .34, .28), (.17, .050, .035)), "thin": ((.13, .026, .016), (.21, .060, .035)), "fat": ((.20, .036, .024), (.29, .080, .048))}[kind]
        m = _skin("salami", *c, 16, .5, 120, .6, .1)
        s = np.linspace(-1, 1, 30)
        R = r * np.sqrt(np.clip(1 - np.abs(s) ** 9, 0, 1)) + .002
        parts = [lathe("salami", [(q * (1 + .025 * n(k, 1)), -.05 - (1 - (k + 1) / 2) * L) for k, q in zip(s, R)][::-1], m, 40)]
        for k in range(1, 8):
            z = -.05 - k * L / 8
            parts.append(cord([(math.cos(q) * r * 1.03, math.sin(q) * r * 1.03, z) for q in np.linspace(0, 2 * PI, 25)], .0010, string, res=2))
        for q in (0, PI / 2, PI, 3 * PI / 2):
            parts.append(cord([(math.cos(q) * r * 1.03, math.sin(q) * r * 1.03, -.055), (math.cos(q) * r * 1.03, math.sin(q) * r * 1.03, -.045 - L)], .0010, string, res=2))
        parts.append(cord([(0, 0, 0), (0, 0, -.055)], .0020, string))
    return one(*parts, name=kind)


def ribs(rng, n: int = 8, hang: bool = False) -> Thing:
    """A rack, bones out."""
    w, h, d = .030 * n, .17, .040
    m = printed(_srgb(grain_of(rng, 200, np.array([.26, .030, .024]), .8)).astype(np.float32), .3, coat=.4)
    bone = paint("rib", tuple(BONE), .5, coat=.2)
    b = kit.sheet("rack", lambda u, v: ((u - .5) * w, -.012 * np.abs(np.sin(u * n * PI)) - d / 2 - .010 * np.sin(v * PI), v * h * .72), n * 8, 14, m)
    back = block("back", (w, d, h * .72), stuff("fat", tuple(FAT), .45, coat=.3), .012, (0, 0, h * .36), 4)
    parts = [b, back]
    for k in range(n):
        x = (k + .5) * .030 - w / 2
        parts.append(cord([(x, -d * .2, h * .5), (x, -d * .15, h * .8), (x + .002, d * .1, h * 1.12)], .0058, bone))
    return one(*parts, name="ribs")


def joint(rng, L: float = .24, r: float = .062) -> Thing:
    """Rolled and tied, a jacket of fat round it."""
    n = _noise(rng, .5, 2, 14)
    im = grain_of(rng, 220, LEAN, .5)
    y, x = np.mgrid[0:220, 0:220] / 220
    k = np.clip(1.2 * n(x * 3, y * 2) + 1.1 - np.abs(y - .25) * 7, 0, 1)[..., None]
    im = im * (1 - k) + FAT * k
    a = np.linspace(0, 2 * PI, 41)
    s = np.linspace(-1, 1, 34)
    R = r * np.sqrt(np.clip(1 - np.abs(s) ** 8, 0, 1)) * (1 - .045 * np.exp(-((((s + 1) * 2.5) % 1 - .5) / .12) ** 2) * (np.abs(s) < .95)) + .001
    v = [(S * L / 2, math.cos(q) * k_ * (1 + .03 * n(S, q)), r * .9 + math.sin(q) * k_ * .92) for S, k_ in zip(s, R) for q in a]
    parts = [mesh("joint", v, [(j * 41 + i, j * 41 + i + 1, (j + 1) * 41 + i + 1, (j + 1) * 41 + i) for j in range(33) for i in range(40)], printed(_srgb(np.clip(im, 0, 1)).astype(np.float32), .3, coat=.4), True, [(q / 2 / PI, (S + 1) / 2) for S in s for q in a])]
    string = paint("string", (.62, .55, .42), .9)
    for k in range(5):
        X = ((k + .5) / 2.5 - 1) * L / 2
        parts.append(cord([(X, math.cos(q) * r * .985, r * .9 + math.sin(q) * r * .905) for q in np.linspace(0, 2 * PI, 25)], .0014, string, res=2))
    return one(*parts, name="joint")


def chicken(rng) -> Thing:
    """Plucked and trussed, breast up, legs to the street."""
    m = _skin("bird", (.74, .50, .33), (.78, .58, .42), 12, .55, 260, .4, .3)
    p = [ball("body", .062, m, (0, .02, .055), (1.0, 1.42, .92), 32), ball("breast", .048, m, (0, .05, .080), (1.15, 1.2, .75), 28)]
    for s in (-1, 1):
        p += [ball("thigh", .034, m, (s * .050, -.030, .052), (.85, 1.35, 1.0), 24), ball("leg", .019, m, (s * .040, -.085, .062), (1, 2.0, 1), 20), ball("wing", .018, m, (s * .064, .055, .055), (.8, 2.2, 1.2), 20)]
    b = one(*p, name="bird").put()
    from stage import everything
    o = next(q for q in everything(b) if q.type == "MESH")
    o.data = o.data.copy()
    r = o.modifiers.new("r", "REMESH")
    r.mode, r.voxel_size, r.use_smooth_shade = "VOXEL", .004, True
    k = o.modifiers.new("s", "SMOOTH")
    k.iterations = 7
    ends = [ball("knuckle", .010, paint("rib", tuple(BONE), .5, coat=.2), (s * .034, -.124, .064), (1, 1.2, 1), 14) for s in (-1, 1)]
    tie = cord([(-.045, -.108, .064), (0, -.114, .070), (.045, -.108, .064)], .0014, paint("string", (.62, .55, .42), .9))
    return Thing(b, *ends, tie, name="bird")


def mince(rng, w: float = .22, d: float = .16) -> Thing:
    m = _skin("mince", (.29, .032, .025), (.50, .22, .17), 60, 0, 1, .35, .4)
    parts = [ball("heap", 1, m, (0, 0, .010), (w * .46, d * .44, .045), 28)]
    for i in range(230):
        a, q = i * GOLDEN, math.sqrt((i + .5) / 230)
        x, y = math.cos(a) * q * w * .47, math.sin(a) * q * d * .45
        z = .012 + .046 * math.sqrt(max(0, 1 - q * q * .96))
        t = rng.uniform(0, 6.28)
        L = float(rng.uniform(.010, .020))
        parts.append(cord([(x - math.cos(t) * L, y - math.sin(t) * L, z), (x, y, z + .004), (x + math.cos(t + .7) * L, y + math.sin(t + .7) * L, z - .001)], .0024, m, res=2))
    return one(*parts, name="mince")


def parsley(rng, L: float = .40) -> Thing:
    """The green hedge between two trays."""
    p = Petals()
    for i in range(520):
        x, a, e = rng.uniform(-L / 2, L / 2), rng.uniform(0, 6.28), rng.uniform(.1, 1)
        s = float(rng.uniform(.010, .018))
        p.add([.001, s * .6 * e, s * e], [0, s * .6, s * (1.1 - .5 * e)], [.002, .010, .004], a, 0, .3, .003, i, nu=5, nv=5, at=(x, float(rng.normal(0, .009)), float(rng.uniform(.0, .022))))
    return one(p.mesh("parsley", green(0)), name="parsley")


def enamel(w: float, d: float) -> Thing:
    m, rim = paint("enamel", (.76, .77, .76), .12, coat=.8), paint("rim", (.02, .05, .16), .2, coat=.6)
    v = []
    f = []
    rings = [(.92, .004), (.96, .006), (1.0, .022), (1.03, .024)]
    for s, z in rings:
        for q in range(48):
            a = q * 2 * PI / 48
            c, k = math.cos(a), math.sin(a)
            n = 7
            R = (abs(c) ** n + abs(k) ** n) ** (-1 / n)
            v.append((c * R * w / 2 * s, k * R * d / 2 * s, z))
    f = [(j * 48 + i, j * 48 + (i + 1) % 48, (j + 1) * 48 + (i + 1) % 48, (j + 1) * 48 + i) for j in range(3) for i in range(48)] + [tuple(range(48))]
    edge = cord([v[3 * 48 + i] for i in range(48)], .0022, rim, True, 2)
    return Thing(mesh("tray", v, f, m), edge, name="enamel")


def cheese(rng, k: int, r: float = .13) -> Thing:
    rind = [((.60, .34, .09), (.66, .42, .14)), ((.70, .62, .48), (.62, .52, .38)), ((.45, .030, .020), (.50, .05, .03)), ((.42, .26, .11), (.30, .18, .08))][k % 4]
    h = r * (.62 if k % 2 == 0 else .42)
    m = _skin("rind", *rind, 12, .4, 70, .55, .15 if k % 4 != 2 else .8)
    inside = paint(f"paste{k % 2}", ((.74, .50, .15), (.76, .66, .44))[k % 2], .5, coat=.1)
    if k < 4:  # whole
        return one(lathe("wheel", [(0, 0), (r, 0), (r * 1.03, h / 2), (r, h), (0, h)], m, 64, round_=.012), name="cheese")
    a = np.linspace(.35, 2 * PI - .9, 60) - PI / 2  # a piece cut out of it, toward the street
    v = [(0, 0, 0), (0, 0, h)] + [(math.cos(q) * r, math.sin(q) * r, z) for z in (0, h) for q in a]
    top = mesh("rind", v, [(2 + i, 3 + i, 63 + i, 62 + i) for i in range(59)] + [(1, 62 + i, 63 + i) for i in range(59)], m, False)
    cut = mesh("paste", [v[0], v[1], v[2], v[62], v[61], v[121]], [(0, 2, 3, 1), (0, 1, 5, 4)], inside, False)
    return one(top, cut, name="cheese")


def pie(rng) -> Thing:
    m = _skin("pastry", (.50, .24, .07), (.62, .36, .13), 14, .3, 60, .4, .4)
    r, h = .062, .062
    a = np.linspace(0, 2 * PI, 97)
    v = [(math.cos(q) * R * w, math.sin(q) * R * w, z) for R, z, f in ((r * .90, 0, 0), (r * .97, h * .9, 0), (r * 1.07, h * .92, 1), (r * 1.04, h * 1.08, 1), (r * .86, h * 1.02, 0), (r * .1, h * 1.10, 0), (.004, h * 1.10, 0)) for q, w in ((q, 1 + f * .03 * math.cos(q * 18)) for q in a)]
    return one(mesh("pie", v, [(j * 97 + i, j * 97 + i + 1, (j + 1) * 97 + i + 1, (j + 1) * 97 + i) for j in range(6) for i in range(96)], m), ball("hole", .006, paint("dark", (.05, .02, .01), .8), (0, 0, h * 1.10), (1, 1, .3), 12), name="pie")


def _cuts(rng):
    return dict(ribeye=[slice_(rng, "ribeye", .15) for _ in range(3)], sirloin=[slice_(rng, "sirloin", .18) for _ in range(3)], chop=[slice_(rng, "chop", .10, .022) for _ in range(3)], tbone=[slice_(rng, "tbone", .17) for _ in range(2)])


def _tray_of(S, c, kind, x, y, z, w, d):
    """One tray, laid by a careful hand: slices on one another like roof tiles."""
    rng = S.rng
    if kind in c:
        t = c[kind]
        step, cols = {"ribeye": .060, "sirloin": .058, "chop": .045, "tbone": .060}[kind], max(1, int(w / (t[0].w * .86)))
        n = max(2, int((d - .10) / step))
        for i in range(cols):
            for j in range(n)[::-1]:
                k = n - 1 - j
                t[int(rng.integers(len(t)))].put(x + (i + .5 - cols / 2) * w / cols + rng.normal(0, .003), y + d / 2 - .075 - k * step, z + .012 + .010 * (k > 0), (24 if k else 14, 0, float(rng.normal(0, 7)) + (90 if kind == "chop" else 0) * 0))
    elif kind == "links":
        m = _skin("casing", *CASING[int(rng.integers(3))], 40, .25, 160, .32, .5)
        s = [one(*sausage(rng, m, .115, .0145, b), name="s") for b in (-.15, .1, .25)]
        for l in range(3):
            for i in range(int(w / .030) - l):
                for j in range(max(1, int(d / .125))):
                    s[int(rng.integers(3))].put(x - w / 2 + .022 + (i + l * .5) * .0295, y + (j + .5) * .12 - d / 2 + .01, z + .020 + l * .024, (0, 0, 90 + float(rng.normal(0, 4))))


def _slope(S, before, tilt: float = 17):
    """What was laid since `before` leans toward the street."""
    e = bpy.data.objects.new("slope", None)
    bpy.context.collection.objects.link(e)
    for o in [o for o in S.goods.objects if o.parent is None and o not in before and o is not e]:
        o.parent = e
    e.rotation_euler, e.location = (math.radians(tilt), 0, 0), (0, 0, .03)


def butcher_low(S):
    S.floor()
    rng, W = S.rng, S.wide
    c, hedge = _cuts(rng), parsley(rng, .34)
    block("slab", (W, .42, .03), paint("marble", (.66, .66, .65), .15, coat=.5), .002, (0, .20, .045))
    block("lip", (W, .012, .05), paint("steel", (.55, .55, .56), .3, metal=1), .002, (0, -.004, .035))
    kinds = ["ribeye", "links", "chop", "mince", "sirloin", "tbone"]
    n, w, d = len(kinds), W / len(kinds) - .035, .31
    tray, heap = enamel(w, d), mince(rng, .30, .24)
    for k, kind in enumerate(kinds):
        x = -W / 2 + (k + .5) * W / n
        tray.put(x, .19, .060)
        if kind == "mince":
            heap.put(x, .19, .068)
        else:
            _tray_of(S, c, kind, x, .19, .066, w - .03, d - .02)
        hedge.put(x + W / n / 2, .19, .060, 90)
        card(rng, .085, .055, {"ribeye": "Rib Eye", "links": "Sausages", "chop": "Lamb Chops", "mince": "Mince", "sirloin": "Sirloin", "tbone": "T-Bone"}[kind], .035).put(x + rng.uniform(-.06, .06), .030, .062, float(rng.normal(0, 4)))
    _slope(S, ())


def _rail(S, y, z):
    o = lathe("rail", [(0, 0), (.011, 0), (.011, S.wide), (0, S.wide)], paint("steel", (.55, .55, .56), .3, metal=1), 20)
    o.rotation_euler, o.location = (0, PI / 2, 0), (-S.wide / 2, y, z)


def _hook(x, y, z):
    cord([(x, y - .012, z - .010), (x, y - .014, z + .006), (x, y, z + .016), (x, y + .012, z), (x, y, z - .030), (x, y - .010, z - .045), (x, y - .012, z - .030)], .0022, paint("steel", (.55, .55, .56), .3, metal=1), res=4)


def _hang(S, row, things, y, z, short: float = 1):
    for k, name in enumerate(row):
        x = -S.wide / 2 + (k + .5) * S.wide / len(row)
        _hook(x, y, z)
        things[name].put(x, y - .008, z - .040, float(S.rng.uniform(-25, 25)) if name not in ("flitch", "links0", "links1") else float(S.rng.normal(0, 8)), short if name == "flitch" else 1)


def _larder(rng):
    return dict(ham=hung(rng, "ham"), flitch=hung(rng, "flitch"), salami=hung(rng, "salami"), thin=hung(rng, "thin"), fat=hung(rng, "fat"), links0=links(rng, 0, 5), links1=links(rng, 1, 4, .13))


def butcher_tall(S):
    """A rail with hams and strings of sausage; under it a shelf of birds, joints and pies."""
    S.floor()
    rng, W = S.rng, S.wide
    _rail(S, .36, 1.17)
    _hang(S, ["ham", "links0", "salami", "thin", "flitch", "links1", "ham", "fat", "thin", "links0", "salami", "ham", "links1"], _larder(rng), .36, 1.165)
    block("board", (W, .34, .03), paint("marble", (.66, .66, .65), .15, coat=.5), .003, (0, .28, .345))
    block("under", (W, .02, .33), paint("tile", (.70, .72, .70), .15, coat=.6), 0, (0, .42, .165))
    bird, rolled, rack, p = chicken(rng), [joint(rng), joint(rng, .20, .055)], ribs(rng), pie(rng)
    x = -W / 2 + .02
    for k, name in enumerate(["bird", "bird", "joint", "ribs", "pies", "bird", "joint", "ribs", "pies"]):
        w = {"bird": .24, "joint": .27, "ribs": .28, "pies": .29}[name]
        if x + w > W / 2:
            break
        if name == "pies":
            for i in range(5):
                p.put(x + .07 + (i % 2 if i < 4 else .5) * .14, .22 + (i // 2 if i < 4 else .5) * .12, .36 + (.068 if i == 4 else 0), float(rng.uniform(0, 90)))
        else:
            {"bird": bird, "joint": rolled[k % 2], "ribs": rack}[name].put(x + w / 2, .25, .36, float(rng.normal(0, 6)) + (62 if name == "bird" else 0))
        x += w + .02


def butcher_wall(S):
    """White tiles; two rails with what hangs from them, and shelves of cheese and jars."""
    rng, W = S.rng, S.wide
    tile, grout = paint("tile", (.74, .75, .73), .12, coat=.7), paint("grout", (.42, .42, .40), .9)
    block("grout", (W + .02, .01, S.high + .4), grout, 0, (0, .425, S.high / 2))
    a = block("tile", (.146, .010, .071), tile, .003, (0, 0, 0), 2)
    a.hide_render = True
    for j in range(17):
        for i in range(20):
            o = a.copy()
            o.hide_render = False
            bpy.context.collection.objects.link(o)
            o.location = (-W / 2 + (i + .5 * (j % 2) + .25) * .15, .417, 1.02 + j * .075)
            o.rotation_euler = (float(rng.normal(0, .006)), 0, float(rng.normal(0, .006)))
    things = _larder(rng)
    _rail(S, .24, 2.18)
    _hang(S, ["ham", "salami", "flitch", "links1", "ham", "thin", "fat", "ham", "links0", "flitch", "salami", "thin", "ham", "fat", "links1", "ham"], things, .24, 2.175, .78)
    _rail(S, .30, 1.60)
    _hang(S, ["links0", "thin", "salami", "fat", "links1", "salami", "thin", "links0", "fat", "salami", "thin", "links1", "salami", "fat", "thin", "links0", "salami", "thin"], things, .30, 1.595)
    white = paint("shelf", (.70, .70, .68), .3, coat=.4)
    for z in (.14, .56, .96):
        block("board", (W, .40, .025), white, .002, (0, .20, z - .0125))
    for k in range(3):
        block("post", (.028, .40, .96), white, .0015, (-W / 2 + W * k / 3, .1985, .47))
    block("back", (W, .01, .96), paint("back", (.48, .49, .47), .7), 0, (0, .40, .48))
    wheels = [cheese(rng, k, r) for k, r in ((0, .13), (1, .14), (2, .10), (3, .13), (4, .13), (5, .14), (7, .12))]
    pots = [jar(rng, float(rng.uniform(.035, .05)), float(rng.uniform(.10, .16))) for _ in range(9)] + [tin(rng, .043, .11) for _ in range(4)]
    stock(S, .14, .38, wheels + pots[:5], stack=.75, most=2, depth=.30, gap=.012, back=.04)
    stock(S, .56, .36, pots + wheels[2:3], stack=.5)
    p, rolled = pie(rng), joint(rng)
    for i in range(18):
        x = -W / 2 + (i + .5) * W / 18
        if i % 6 < 4:
            for y in (.10, .25):
                p.put(x, y, .96, float(rng.uniform(0, 90)))
        elif i % 6 == 4:
            rolled.put(x + .08, .16, .96, float(rng.normal(0, 5)), .95)


def butcher_low2(S):
    """Birds in a row, coils of sausage, and a board with cheese."""
    S.floor()
    rng, W = S.rng, S.wide
    c, bird, hedge = _cuts(rng), chicken(rng), parsley(rng, .34)
    block("slab", (W, .42, .03), paint("marble", (.66, .66, .65), .15, coat=.5), .002, (0, .20, .045))
    block("lip", (W, .012, .05), paint("steel", (.55, .55, .56), .3, metal=1), .002, (0, -.004, .035))
    for k in range(4):
        bird.put(-1.07 + k * .195, .15 + .04 * (k % 2), .060, 62 + float(rng.normal(0, 7)))
    round_ = [coil(rng, 0), coil(rng, 1)]
    for k in range(4):
        round_[k // 2].put(-.30 + (k % 2) * .10 + (k // 2) * .24, .11 + (k % 2) * .13, .060 + .010 * (k % 2), (12, 0, 40 * k), 1)
    wood = planks("board", (.36, .20, .10), .5)
    block("board", (.62, .34, .022), wood, .006, (.55, .19, .072))
    for k, (x, y, z) in enumerate(((.38, .24, .083), (.60, .12, .083), (.72, .26, .083), (.40, .24, .165))):
        cheese(rng, (4, 7, 5, 2)[k], (.11, .085, .10, .075)[k]).put(x, y, z, float(rng.uniform(-20, 20)))
    tray = enamel(.27, .31)
    tray.put(1.03, .19, .060)
    _tray_of(S, c, "tbone", 1.03, .19, .066, .24, .29)
    for x in (-.41, .20, .885, 1.18):
        hedge.put(x, .19, .060, 90)
    for x, say in ((-.80, "Chickens"), (-.10, "Farmhouse"), (.52, "Cheese"), (1.02, "T-Bone")):
        card(rng, .085, .055, say, .035).put(x, .018, .062, float(rng.normal(0, 4)))
    _slope(S, ())


def butcher_tall2(S):
    """A block with the great joints on it, salamis thick on the rail over it."""
    S.floor()
    rng, W = S.rng, S.wide
    t = _larder(rng)
    _rail(S, .40, 1.17)
    _hang(S, ["salami", "thin", "fat", "salami", "thin", "salami", "fat", "thin", "salami", "salami", "thin", "fat", "salami", "thin", "salami", "fat", "thin", "salami", "thin"], t, .40, 1.165)
    wood = planks("block", (.42, .26, .14), .55)
    for x, w in ((-.62, 1.10), (.60, 1.10)):
        block("block", (w, .36, .16), wood, .010, (x, .28, .30), 3)
        for s in (-1, 1):
            block("leg", (.07, .07, .23), wood, .004, (x + s * (w / 2 - .06), .20, .115))
    rack, big, small = ribs(rng, 9), joint(rng, .34, .085), joint(rng, .22, .06)
    rack.put(-.95, .26, .38, 4, 1.15)
    big.put(-.48, .25, .38, -6)
    chicken(rng).put(-.20, .24, .38, 66)
    hung(rng, "ham").put(.13, .22, .47, (0, -90, 8), .80)
    small.put(.60, .24, .38, 5)
    rack.put(.88, .27, .38, -5, 1.1)
