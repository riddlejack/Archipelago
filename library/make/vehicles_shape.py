"""Bodywork worked out from a few curves, and cut like metal.

A body is where a handful of simple faces hold: a flank that is so far out at each height, a bonnet and deck line, a nose, a
tail, and on top of them a glasshouse. Each is a curve or two, as on a side elevation, a plan and a section. They meet in
round fillets, so the light runs over the joins as it does over pressed steel. That is a field, minus inside and plus outside,
and marching through it gives a mesh whose normals come from the field and not from the triangles.

Windows, lamps, gaps, grilles and arches are then cut out of that mesh for good, with exact booleans (manifold3d), so each has
its own depth and its own material, and nothing has to be painted on.

Metres. x to the car's left as it drives, y up from the road, z forward from the middle between the axles.
"""
from __future__ import annotations

import sys
from dataclasses import dataclass, field

import numpy as np

import fast_simplification
import manifold3d as mf
from scipy.interpolate import CubicSpline, PchipInterpolator, RegularGridInterpolator
from scipy.ndimage import gaussian_filter1d
from skimage.measure import marching_cubes

from vehicles_thin import thin

M, CS = mf.Manifold, mf.CrossSection
F = np.float32


class C:
    """A curve through points, its corners rubbed down over `blur` metres."""

    def __init__(self, pts, blur=0.02, step=0.004):
        p = np.array(sorted(pts), float)
        self.lo, self.hi = p[0, 0], p[-1, 0]
        if len(p) == 1 or self.hi - self.lo < 1e-6:
            self.k = None; self.v = p[0, 1]; return
        pad = blur * 4 + 0.05
        s = np.arange(self.lo - pad, self.hi + pad, step)
        q = PchipInterpolator(p[:, 0], p[:, 1], extrapolate=False)
        v = np.where(s < self.lo, p[0, 1], np.where(s > self.hi, p[-1, 1], np.nan_to_num(q(np.clip(s, self.lo, self.hi)))))
        # carried on straight past its ends, or rubbing it down would bend them
        g0, g1 = (p[1, 1] - p[0, 1]) / (p[1, 0] - p[0, 0]), (p[-1, 1] - p[-2, 1]) / (p[-1, 0] - p[-2, 0])
        v = np.where(s < self.lo, p[0, 1] + g0 * (s - self.lo), np.where(s > self.hi, p[-1, 1] + g1 * (s - self.hi), v))
        if blur:
            v = gaussian_filter1d(v, blur / step, mode="nearest")
        self.s, self.v, self.k = s, v, CubicSpline(s[::3], v[::3])

    def __call__(self, x):
        x = np.asarray(x)
        if self.k is None:
            return np.full(x.shape, self.v, F)
        return self.k(np.clip(x, self.s[0], self.s[-3])).astype(F)


def curve(v, blur=0.02):
    return v if isinstance(v, C) else C([(0, v)]) if np.isscalar(v) else C(v, blur)


def rmax(a, b, k, p=2.9):
    """The harder of two limits, their corner rounded off at radius k. The curve sets in and lets go by degrees, or what is mirrored
    would break where a flat side runs into a round one."""
    k = k * 1.22
    u, v = np.maximum(a + k, 0), np.maximum(b + k, 0)
    return np.minimum(np.maximum(a, b), -k) + (u ** p + v ** p) ** (1 / p)


def rmin(a, b, k, p=2.8):
    return -rmax(-a, -b, k, p)


def ridge(t, d, below, above, r=0.010):
    """A crease that stands d proud, falling away over `below` and `above` metres."""
    w = below + (above - below) * 0.5 * (1 + np.tanh(t / 0.03))
    return d * np.exp(-(np.sqrt(t * t + r * r) - r) / w)


@dataclass
class Body:
    """The curves of one car. What takes z is an elevation or a plan, what takes y a section."""
    zf: float; zr: float
    axles: tuple; wheel: tuple  # radius, width, how far out its outer face stands
    top: object  # bonnet, belt and deck along the middle, by z
    half: object  # half width by z
    section: object  # how far in from that, by y
    nose: object; tail: object  # z of the ends along the middle, by y
    drop: object = 0.06  # how much lower the top is at its edge, by z
    nose_plan: tuple = (0.16, 0.22, 6); tail_plan: tuple = (0.10, 0.14, 6)
    sill: object = 0.2
    k_side: object = 0.06; k_end: float = 0.05; k_corner: float = 0.12; k_sill: float = 0.05
    # glasshouse: its outline from the side, half width at the belt by z, how it leans in over the height above the belt
    roof: object = None; cab: object = None; belt: object = None; lean: tuple = (0.30, 0.40)
    crown: float = 0.045; screen_bow: float = 0.16; back_bow: float = 0.10; k_rail: object = 0.07; k_cab: float = 0.03; mid: float = -0.4
    creases: list = field(default_factory=list)  # (y by z, depth, below, above, strength by z)
    flare: tuple = (0.018, 0.16)  # how far the wings swell over the wheels, and how far past the arches that runs out
    arch: float = 0.0  # radius of the arches
    arch_drop: float = 0.0  # how far their middle is under the hub
    ribs: list = field(default_factory=list)  # pressed into the bonnet: (x by z, how high, how wide, strength by z)
    press: list = field(default_factory=list)  # let in to an end: (1 nose or -1 tail, x0, x1, (its foot at x0, at x1), (its head there), how deep, how soft)
    more: object = None  # anything else: f(x, y, z, d) to d
    power: float = 2.6
    soft: float = 1.0  # how far the long curves are rubbed down: less for one drawn with a ruler
    behind: tuple | None = None  # the glasshouse ends in a flat wall, as a cab does: (z, y) of its head and of its foot
    trail: float = .10  # how far inside the ends the glasshouse stops; at 0 it runs right to the tail

    def __post_init__(self):
        for k in ("top", "half", "nose", "tail", "drop", "sill", "roof", "cab", "belt", "k_rail", "k_side"):
            v = getattr(self, k)
            if v is not None:
                setattr(self, k, curve(v, {"roof": 0.05 + 0.03 * self.soft, "half": 0.20 * self.soft, "top": 0.12 * self.soft, "nose": 0.02, "tail": 0.02, "cab": 0.20, "drop": 0.15, "k_rail": 0.15, "k_side": 0.15}.get(k, 0.03)))
        self.section = curve(self.section, 0.032)
        self.creases = [(curve(y, 0.25), d, a, b, curve(s, 0.12)) for y, d, a, b, s in self.creases]
        self.ribs = [(curve(x, 0.15), d, w, curve(s, 0.10)) for x, d, w, s in self.ribs]
        self.arch = self.arch or self.wheel[0] + 0.045
        self.w0 = float(np.max(self.half(np.linspace(self.zr, self.zf, 99))))

    def _pressed(self, ax, y, end):
        t = 0
        step = lambda v: (v := np.clip(v + .5, 0, 1)) * v * (3 - 2 * v)
        for e, x0, x1, foot, head, deep, soft in self.press:
            if e == end:
                q = np.clip((ax - x0) / max(x1 - x0, 1e-3), 0, 1)
                t = t + deep * step((ax - x0) / soft if x0 > 0 else 1.0) * step((x1 - ax) / soft) * step((y - foot[0] - (foot[1] - foot[0]) * q) / soft) * step((head[0] + (head[1] - head[0]) * q - y) / soft)
        return t

    def flank(self, y, z):
        x = self.half(z) - self.section(y)
        for y0, d, a, b, s in self.creases:
            x = x + ridge(y - y0(z), d, a, b) * s(z)
        if self.flare[0]:
            for i, a in enumerate(self.axles):
                t2 = ((z - a) ** 2 + (0.8 * np.maximum(y - self.wheel[0], 0)) ** 2) / (self.arch + 0.15 + self.flare[1]) ** 2
                x = x + 2 * self.flare[0] * np.maximum(1 - t2, 0) ** 3
        return x

    def __call__(self, x, y, z):
        x, y, z = (np.asarray(v, F) for v in (x, y, z))
        ax, w = np.abs(x), self.w0
        side = ax - self.flank(y, z)
        r = ax / w
        top = self.top(z) - self.drop(z) * r ** self.power
        for x0, h, wide, s in self.ribs:
            top = top + ridge(ax - x0(z), h, wide, wide * .5) * s(z)
        up = y - top
        d = rmax(side, up, self.k_side(z))
        fz = self.nose(y) - self.nose_plan[0] * r * r - self.nose_plan[1] * r ** self.nose_plan[2]
        rz = self.tail(y) + self.tail_plan[0] * r * r + self.tail_plan[1] * r ** self.tail_plan[2]
        if self.press:
            fz, rz = fz - self._pressed(ax, y, 1), rz + self._pressed(ax, y, -1)
        ends = np.maximum(z - fz, rz - z)
        # an end meets the flank in a wide corner and the bonnet in a tighter one
        t = np.clip((up - side) / 0.30 + 0.5, 0, 1)
        d = rmax(d, ends, self.k_corner + (self.k_end - self.k_corner) * t * t * (3 - 2 * t))
        d = rmax(d, self.sill(z) - y, self.k_sill)
        if self.roof is not None:
            t = np.maximum(y - self.belt(z), 0)
            s2 = ax - (self.cab(z) - self.lean[0] * t - self.lean[1] * t * t)
            bow = np.where(z > self.mid, self.screen_bow, -self.back_bow) * x * x
            rf = y - (self.roof(z + bow) - self.crown * (ax / 0.6) ** 2)
            g = rmax(s2, rf, self.k_rail(z))
            if self.behind:  # a plane, as a line that falls so steeply cannot be read off the roof's curve
                (z1, y1), (z0, y0) = self.behind
                n = np.hypot(z1 - z0, y1 - y0)
                g = rmax(g, ((z0 - z) * (y1 - y0) + (z1 - z0) * (y - y0)) / n, .045)
            g = np.maximum(g, self.sill(z) + 0.3 - y)
            g = np.maximum(g, ends + self.trail) if self.trail else rmax(g, ends, min(0.12, self.k_corner))
            d = rmin(d, g, self.k_cab)
        if self.more:
            d = self.more(ax, y, z, d)
        return d

    def grad(self, p, h=0.0015):
        p = np.asarray(p, np.float64)
        g = np.empty_like(p)
        for i in range(3):
            e = np.zeros(3); e[i] = h
            a, b = p + e, p - e
            g[:, i] = (self(a[:, 0], a[:, 1], a[:, 2]).astype(float) - self(b[:, 0], b[:, 1], b[:, 2])) / (2 * h)
        n = np.linalg.norm(g, axis=1, keepdims=True)
        return g / np.maximum(n, 1e-9), n[:, 0]

    def onto(self, p, level=0.0, times=4):
        p = np.array(p, float)
        for _ in range(times):
            n, m = self.grad(p)
            f = self(p[:, 0], p[:, 1], p[:, 2]).astype(float) / np.maximum(m, 0.3)
            p -= n * np.clip(f - level, -0.03, 0.03)[:, None]
        return p


BACK = -0.12  # half a car is made, and a hand's breadth of the other half


class Skin:
    """The meshed surface of a body: at any level of detail, and at any depth under the paint."""

    def __init__(self, body: Body, h=0.011):
        self.b = b = body
        ymax = float(max(np.max(b.roof(np.linspace(b.zr, b.zf, 200))) if b.roof else 0, np.max(b.top(np.linspace(b.zr, b.zf, 200))))) + 0.06
        zs = [np.arange(BACK - 0.05, b.w0 + 0.12, h), np.arange(0.02, ymax, h), np.arange(b.zr - 0.25, b.zf + 0.25, h)]
        self.axes, self.h = zs, h
        X, Y = np.meshgrid(zs[0].astype(F), zs[1].astype(F), indexing="ij")
        d = np.empty((len(zs[0]), len(zs[1]), len(zs[2])), F)
        for k0 in range(0, len(zs[2]), 24):
            z = zs[2][k0:k0 + 24].astype(F)
            d[:, :, k0:k0 + 24] = b(X[..., None], Y[..., None], z[None, None, :])
        self.d = d
        self.true = None
        self.cache = {}

    def _march(self, level):
        d = self.d
        if level:
            if self.true is None:
                g = np.gradient(d, self.h)
                self.true = d / np.maximum(np.sqrt(g[0] ** 2 + g[1] ** 2 + g[2] ** 2), 0.35)
            d = self.true - level
        d = np.maximum(d, (BACK - self.axes[0].astype(F))[:, None, None])
        v, t, _, _ = marching_cubes(d, 0.0)
        return v * self.h + np.array([a[0] for a in self.axes]), t

    def mesh(self, tris, level=0.0):
        """Vertices, normals and triangles, some `tris` of them."""
        key = (tris, round(level, 5))
        if key in self.cache:
            return self.cache[key]
        if ("fine", level) not in self.cache:
            v, t = self._march(level)
            v, t = fast_simplification.simplify(v.astype(F), t.astype(np.uint32), target_count=16000 if level else 30000, agg=7 if level else 4)
            m = M(mf.Mesh(v.astype(F), np.asarray(t, np.uint32)))
            assert not m.is_empty(), m.status()
            q = m.to_mesh()
            v, t = np.asarray(q.vert_properties, float)[:, :3], np.asarray(q.tri_verts, np.int64)
            self.cache["fine", level] = m, *self._dressed(v, level), t
        m, v, n, t = self.cache["fine", level]
        if len(t) <= tris:
            pass
        elif level:
            # nobody sees how light falls on what is this deep: let go of points for as long as it moves less than some width
            lo, hi = 1e-4, .06
            for _ in range(9):
                e = (lo * hi) ** .5
                lo, hi = (lo, e) if m.simplify(e).num_tri() <= tris else (e, hi)
            q = m.simplify(hi).to_mesh()
            v, t = np.asarray(q.vert_properties, float)[:, :3], np.asarray(q.tri_verts)
            v, n = self._dressed(v, level)
        else:
            u, t = thin(v, n, t, tris, .2 if tris > 800 else .05)
            v, n = v[u], n[u]
        self.cache[key] = v, n, np.asarray(t, np.uint32)
        return self.cache[key]

    def _dressed(self, v, level):
        """Drawn right onto the skin, and with its normals; the cut face down the middle keeps its place."""
        on = v[:, 0] > BACK + 0.004
        if not level:
            v[on] = self.b.onto(v[on])
        n = np.zeros_like(v); n[~on, 0] = -1
        n[on] = self.b.grad(v[on])[0]
        return v, n

    def solid(self, tris, sunk=0.0, level=0.0) -> mf.Manifold:
        """As a solid; `sunk` moves the same triangles straight in, so that a shallow recess follows the skin exactly."""
        v, n, t = self.mesh(tris, level)
        n = np.where(v[:, :1] > BACK + 0.004, n, 0)
        s = M(mf.Mesh((v - n * sunk).astype(F), t))
        if s.is_empty():
            m = mf.Mesh((v - n * sunk).astype(F), t); m.merge(); s = M(m)
        assert not s.is_empty(), s.status()
        return s.as_original()


# ------------------------------------------------------------------------------------------------ cutters

def poly(pts, r=0.0):
    """An outline, or the biggest one of a shape, its corners rounded to r."""
    p = np.array(max(pts.to_polygons(), key=len) if isinstance(pts, CS) else pts, float)
    c = CS([p]) if _area(p) > 0 else CS([p[::-1]])
    if r:
        c = c.offset(-r, mf.JoinType.Round, quality=20).offset(r, mf.JoinType.Round, quality=20)
        c = c.offset(r * 0.9, mf.JoinType.Round, quality=20).offset(-r * 0.9, mf.JoinType.Round, quality=20)
    return c.simplify(0.0006)


def _area(p):
    x, y = p[:, 0], p[:, 1]
    return 0.5 * np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y)


def band(pts, w, closed=False, soft=0.0):
    """A line of width w; `soft` rounds its corners first."""
    p = np.array(pts, float)
    if soft:
        p = rounded(p, soft, closed)
    d = np.roll(p, -1, 0) - p
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    a = np.roll(d, 1, 0)
    if not closed:
        a[0], d[-1] = d[0], a[-1]
    m = a + d
    m /= np.maximum((m * d).sum(1, keepdims=True), .3)  # out to where the two edges meet
    m = np.stack([-m[:, 1], m[:, 0]], 1) * w / 2
    if closed:
        c = CS([p]) if _area(p) > 0 else CS([p[::-1]])
        return c.offset(w / 2, mf.JoinType.Miter) - c.offset(-w / 2, mf.JoinType.Miter)
    q = np.concatenate([p + m, (p - m)[::-1]])
    return CS([q if _area(q) > 0 else q[::-1]])


def rounded(p, r, closed=False, n=6):
    """A polyline with its corners cut round."""
    p = np.array(p, float); out = []; m = len(p)
    for i in range(m):
        if not closed and i in (0, m - 1):
            out.append(p[i]); continue
        a, b, c = p[i - 1], p[i], p[(i + 1) % m]
        u, v = a - b, c - b
        lu, lv = np.linalg.norm(u), np.linalg.norm(v)
        k = min(r, lu * 0.45, lv * 0.45)
        s, e = b + u / lu * k, b + v / lv * k
        for t in np.linspace(0, 1, n):
            out.append(s * (1 - t) ** 2 + b * 2 * t * (1 - t) + e * t * t)
    return np.array(out)


def side(c: mf.CrossSection, x0=0.3, x1=1.5):
    """(z, y) cut in from the flank."""
    return c.extrude(x1 - x0).transform(np.array([[0, 0, 1, x0], [0, 1, 0, 0], [1, 0, 0, 0]], float))


def above(c, y0=0.5, y1=3.2):
    """(z, x) cut down from the top."""
    return c.extrude(y1 - y0).transform(np.array([[0, 1, 0, 0], [0, 0, 1, y0], [1, 0, 0, 0]], float))


def ahead(c, z0, z1):
    """(x, y) cut in along the car."""
    return c.extrude(z1 - z0).transform(np.array([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, z0]], float))


class Wrap:
    """Round the nose or the tail at some height: u runs along the bumper from the middle, on round the corner and down the flank."""

    def __init__(self, b: Body, y: float, front=True):
        s = 1 if front else -1
        # follow the outline: from the middle out, at one height
        zc = (min(b.axles[0] + 0.2, b.zf - 0.6) if front else max(b.axles[1] - 0.2, b.zr + 0.6))
        a = np.linspace(0, np.pi / 2 * 1.35, 400)
        dx, dz, lo, hi = np.sin(a), s * np.cos(a), np.zeros(400), np.full(400, 3.5)
        for _ in range(26):
            m = (lo + hi) / 2
            inn = b(dx * m, np.full(400, y), zc + dz * m) < 0
            lo, hi = np.where(inn, m, lo), np.where(inn, hi, m)
        p = np.stack([dx * lo, zc + dz * lo], 1)
        u = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        g = np.linspace(0, u[-1], 300)
        self.px = CubicSpline(g, gaussian_filter1d(np.interp(g, u, p[:, 0]), 5, mode="nearest"))
        self.pz = CubicSpline(g, gaussian_filter1d(np.interp(g, u, p[:, 1]), 5, mode="nearest"))
        self.end, self.s = u[-1], s

    def at(self, u, d=0.0):
        u = np.asarray(u, float)
        a = np.clip(np.abs(u), 0, self.end)
        x, z = self.px(a), self.pz(a)
        tx, tz = self.px(a, 1), self.pz(a, 1)
        l = np.hypot(tx, tz)
        nx, nz = -tz / l * self.s, tx / l * self.s
        x, z = x + nx * d, z + nz * d
        return np.where(u < 0, u, x), z

    def u_of(self, x):
        g = np.linspace(0, self.end * 0.7, 400)
        return float(np.interp(x, self.px(g), g))

    def __call__(self, c: mf.CrossSection, deep=0.35, out=0.25):
        m = c.extrude(deep + out).refine_to_length(0.045)

        def f(p):
            x, z = self.at(p[:, 0], p[:, 2] - deep)
            # u, y, depth is left-handed at the nose
            return np.stack([x, p[:, 1], z], 1)
        m = m.warp_batch(f)
        return m if m.volume() > 0 else M(_flip(m))


def _flip(m):
    q = m.to_mesh()
    return mf.Mesh(q.vert_properties[:, :3], q.tri_verts[:, ::-1])


# ------------------------------------------------------------------------------------------------ plain parts

def box(w, h, d, r=0.0, at=(0, 0, 0), seg=8):
    """A box by its size, its edges rounded."""
    if not r:
        return M.cube((w, h, d), True).translate(at)
    r = min(r, w / 2.01, h / 2.01, d / 2.01)
    s = M.sphere(r, seg)
    return M.batch_hull([s.translate((x * (w / 2 - r), y * (h / 2 - r), z * (d / 2 - r))) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]).translate(at)


def lathe(prof, seg=32, close=True):
    """(radius, along) turned about the x axis."""
    return CS([np.array(prof, float) if _area(np.array(prof, float)) > 0 else np.array(prof, float)[::-1]]).revolve(seg).rotate((0, 90, 0))


def tube(pts, r, seg=6):
    """A round bar through points."""
    p = np.array(pts, float)
    out = []
    for i in range(len(p) - 1):
        a, b = (M.sphere(r, seg).translate(p[j]) for j in (i, i + 1))
        out.append(M.batch_hull([a, b]))
    return M.batch_boolean(out, mf.OpType.Add)


def loft(sections):
    """Hulls between neighbouring sections, each a list of 3D points; good for anything convex across."""
    return M.batch_boolean([M.hull_points(np.concatenate([np.asarray(a, float), np.asarray(b, float)])) for a, b in zip(sections, sections[1:])], mf.OpType.Add)
