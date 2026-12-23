"""Warships, from the keel's edge to the truck of the mast.

A museum warship is drawn by its measures: the outline says where it lies, how long and how broad it is, and mostly which end is the bow;
the rest is how such ships were built. The hull is one bent skin of plates with its sheer, flare, raked stem and round stern. On it
stand the pieces that every navy had, turrets, bridge, funnels, masts, directors, boats and rails, laid out by a plan for the sort of ship:
cruiser, destroyer, battleship, carrier or submarine. HMS Belfast has a plan of her own, measured from the open map and from photographs.

Places on a ship are three numbers: metres forward from the stern, metres over the water, metres to starboard. Everything goes into a
kit (kit.py), where each face has its own colour, so that camouflage is where two colours meet on one plate and no picture of it."""

from __future__ import annotations

import math
import re

import numpy as np
import shapely
import shapely.prepared
from scipy.interpolate import PchipInterpolator

from . import kit as K
from .buildings import ACCENT, BLANK, triangles

TAU = 2 * math.pi
SAIL = re.compile(r"\b(?:victory|warrior|gannet|trincomalee|unicorn|constitution|constellation|surprise|bounty|endeavour|niagara|jylland|discovery|rose|pickle|president|implacable|cairo|monitor|providence|olympia)\b", re.I)
SUBMARINE = re.compile(r"\b(?:submarine|u-?\d{2,4}|nautilus|pampanito|bowfin|alliance|otus|ocelot|onyx|courageous|holland|torsk|becuna|cobia|cod|drum|silversides|croaker|ling|lionfish|razorback|requin|batfish|cavalla|blueback|growler|dolphin|albacore|clamagore|ovens|onslow|otway|"
                       r"rasher|marlin|turbot|vesikko|lembit|kalev|espadon|flore|argonaute|redoutable)\b", re.I)
CARRIER = re.compile(r"\b(?:intrepid|hornet|midway|yorktown|lexington|enterprise|forrestal|saratoga|vikrant|viraat|hermes|ark royal|illustrious|invincible|kitty hawk|minsk|kiev)\b", re.I)
BATTLESHIP = re.compile(r"\b(?:iowa|new jersey|missouri|wisconsin|alabama|massachusetts|north carolina|texas|mikasa|battleship)\b", re.I)
BELFAST = re.compile(r"\bbelfast\b", re.I)

DARK, SOOT, GLASS, RUST, SALT = "#1b1e21", "#191a1c", "#1c2226", "#6b4630", "#b9b8ae"
TEAK, STEEL_DECK, CANVAS, WHITE = "#9f917b", "#5d6468", "#b3ab98", "#e4e4de"
RED, NAVY = "#a8202b", "#1f2c5c"


def _rgb(c: str) -> np.ndarray:
    return np.array([int(c[k:k + 2], 16) for k in (1, 3, 5)], float)


def _hex(v) -> str:
    return "#%02x%02x%02x" % tuple(int(min(max(round(float(x)), 0), 255)) for x in v)


def blend(a: str, b: str, t: float) -> str:
    return _hex(_rgb(a) * (1 - t) + _rgb(b) * t)


def _unit(v) -> np.ndarray:
    v = np.asarray(v, float)
    return v / max(float(np.linalg.norm(v)), 1e-9)


class Paint:
    """What colour a ship is at a place on her side: one all over, or fields with straight edges laid over one another."""

    def __init__(self, plain: str, port=(), starboard=()):
        self.plain = plain
        self.sides = {s: [(c, g, shapely.prepared.prep(g)) for c, p in fields for g in [shapely.Polygon(p)]] for s, fields in ((-1, port), (1, starboard))}

    def at(self, x: float, y: float, z: float) -> str:
        q, out = shapely.Point(x, y), self.plain
        for c, _, g in self.sides[1 if z >= 0 else -1]:
            if g.covers(q):
                out = c
        return out

    def cut(self, p: np.ndarray, side: int) -> list[tuple[str, np.ndarray]]:
        """An outline seen from the side, x and y, as pieces of one colour each."""
        whole = shapely.Polygon(p)
        if whole.area < 1e-4 or not whole.is_valid:
            return [(self.at(*p.mean(0), side), p)]
        left, out = whole, []
        for c, g, prep in reversed(self.sides[side]):  # the last laid on lies uppermost
            if not prep.intersects(left):
                continue
            if prep.covers(left):
                out.append((c, left))
                left = shapely.Polygon()
                break
            out.append((c, left.intersection(g)))
            left = left.difference(g)
        out.append((self.plain, left))
        done = []
        for c, g in out:
            for q in getattr(g, "geoms", [g]):
                if q.geom_type != "Polygon" or q.area < 1e-3:
                    continue
                r = np.asarray(shapely.geometry.polygon.orient(q, 1).exterior.coords)[:-1]
                e, f = np.roll(r, -1, 0) - r, np.roll(r, -2, 0) - np.roll(r, -1, 0)
                if len(r) < 4 or (e[:, 0] * f[:, 1] - e[:, 1] * f[:, 0] > -1e-9).all():
                    done.append((c, r))
                else:
                    done += [(c, np.asarray(t)[:, :2]) for t in triangles(q)]
        return done


class Ship:
    def __init__(self, H: K.Kit, stern, way, water: float, paint: Paint, near: bool, seed: int = 5):
        self.H, self.c, self.a, self.d, self.y0 = H, np.asarray(stern, float), np.asarray(way, float), np.array([-way[1], way[0]]), float(water)
        self.paint, self.near, self.rng = paint, near, np.random.default_rng(seed)
        self.deck = STEEL_DECK

    # ---------------------------------------------------------------------------------------------- the few things all is made of

    def at(self, p):
        q = self.c + self.a * p[0] + self.d * p[2]
        return float(q[0]), self.y0 + float(p[1]), float(q[1])

    def way(self, n):
        q = self.a * n[0] + self.d * n[2]
        return float(q[0]), float(n[1]), float(q[1])

    def put(self, pts, out, colour=None, stuff=K.METAL, size=0.0, N=None, uv=None, tint=None):
        """A flat convex face. `out` is roughly the way it looks; without a colour of its own it is in the ship's paint, cut where that
        changes. N: a normal to every corner, where it is part of something round. `tint`: what its colour is multiplied by at each corner."""
        p = np.asarray(pts, float)
        n = np.zeros(3)
        for i in range(1, len(p) - 1):
            n += np.cross(p[i] - p[0], p[i + 1] - p[0])
        l = float(np.linalg.norm(n))
        if l < 1e-7:
            return
        n /= l
        if len(p) == 4 and abs(float((p[3] - p[0]) @ n)) + abs(float((p[2] - p[0]) @ n)) + abs(float((p[1] - p[0]) @ n)) > .012:
            for t in ([0, 1, 2], [0, 2, 3]):
                self.put(p[t], out, colour, stuff, size, None if N is None else np.asarray(N)[t], None if uv is None else np.asarray(uv)[t], None if tint is None else np.asarray(tint)[t])
            return
        flip = float(n @ np.asarray(out, float)) < 0
        if flip:
            n = -n
        N = None if N is None else np.asarray(N, float)
        if uv is None:  # along the face and up it
            t = np.array([1.0, 0, 0]) if abs(n[1]) > .8 else _unit((n[2], 0, -n[0]))
            uv = np.stack([p @ t, p[:, 2] if abs(n[1]) > .8 else p[:, 1]], 1)
        uv = np.asarray(uv, float)
        if colour is None:
            m = p.mean(0)
            side = 1 if (n[2] if abs(n[2]) > .3 else m[2]) >= 0 else -1
            if abs(n[2]) < .3 or l < .12 or not self.paint.sides[side]:
                colour = self.paint.at(*m[:2], side)
            else:
                parts = self.paint.cut(p[:, :2], side)
                if len(parts) == 1:
                    colour = parts[0][0]
                else:  # every piece takes its light and its place from the whole
                    A = np.linalg.pinv(np.column_stack([p[:, :2], np.ones(len(p))]))
                    fit = lambda v: A @ v
                    fz, fn, fu, ft = fit(p[:, 2]), None if N is None else fit(N), fit(uv), None if tint is None else fit(np.asarray(tint, float))
                    for c, q in parts:
                        e = np.column_stack([q, np.ones(len(q))])
                        self.put(np.column_stack([q, e @ fz]), n, c, stuff, size, None if fn is None else e @ fn, e @ fu, None if ft is None else e @ ft)
                    return
        order = slice(None, None, -1) if flip else slice(None)
        H = self.H
        H.wear[BLANK] = (stuff, colour, size)
        first = len(H.P)
        H.face([self.at(q) for q in p[order]], self.way(n), BLANK, [tuple(map(float, q)) for q in uv[order]])
        if N is not None:
            for i, q in enumerate(N[order]):
                H.N[first + i] = self.way(_unit(q))
        if tint is not None:
            c = _rgb(colour)
            for i, q in enumerate(np.asarray(tint, float)[order]):
                H.C[first + i] = _hex(c * q)

    def grid(self, G, N=None, colour=None, tint=None, closed=False, out=None, **k):
        """A bent skin through rows of points. Its normals are reckoned if not given; `out` is a point inside it, which it looks away from."""
        G = np.asarray(G, float)
        if closed:
            G = np.concatenate([G, G[:, :1]], 1)
        if N is None:
            if closed:
                along = np.concatenate([G[:, -2:-1], G, G[:, 1:2]], 1)
                gu = np.gradient(along, axis=1)[:, 1:-1]
            else:
                gu = np.gradient(G, axis=1)
            N = np.cross(gu, np.gradient(G, axis=0))
            N /= np.maximum(np.linalg.norm(N, axis=2), 1e-9)[..., None]
            if out is not None and float((N * (G - np.asarray(out, float))).sum(2).mean()) < 0:
                N = -N
        u = np.concatenate([np.zeros((len(G), 1)), np.cumsum(np.linalg.norm(np.diff(G, axis=1), axis=2), 1)], 1)
        uv = np.stack([np.repeat(u[len(u) // 2][None], len(G), 0), G[..., 1]], 2)
        for i in range(len(G) - 1):
            for j in range(G.shape[1] - 1):
                q = ([i, i, i + 1, i + 1], [j, j + 1, j + 1, j])
                self.put(G[q], N[q].sum(0), colour, N=N[q], uv=uv[q], tint=None if tint is None else tint[q], **k)

    def box(self, c, half, colour=None, top=None, turn=0.0, under=False, **k):
        """Upright, `half` its half length, height from the foot up, and half width; `turn` radians to starboard."""
        ca, sa = math.cos(turn), math.sin(turn)
        q = [(c[0] + ca * a * half[0] - sa * b * half[2], c[2] + sa * a * half[0] + ca * b * half[2]) for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
        self.block(q, c[1], c[1] + half[1], colour, top if top is not None else colour, under, **k)

    def block(self, plan, y0, y1, colour=None, top=None, under=False, lean=None, **k):
        """An outline raised; it need not be convex. y1 may be a height for each corner. `lean`: how its top is moved against its foot."""
        q = np.asarray(plan, float)
        if shapely.Polygon(q).exterior.is_ccw:
            q = q[::-1]
        n, Y = len(q), np.broadcast_to(np.asarray(y1, float), len(q))
        t = q if lean is None else q + np.asarray(lean, float)
        for i in range(n):
            j = (i + 1) % n
            e = q[j] - q[i]
            if np.hypot(*e) < .01:
                continue
            self.put([(q[i][0], y0, q[i][1]), (q[j][0], y0, q[j][1]), (t[j][0], Y[j], t[j][1]), (t[i][0], Y[i], t[i][1])], (-e[1], 0, e[0]), colour, **k)
        self.level(t, Y, top or self.deck, **k)
        if under:
            self.level(q, np.full(n, y0), colour or blend(self.paint.plain, DARK, .3), up=False, **k)

    def leaf(self, pts, n, colour=None, thick=.03, **k):
        """A thin plate seen from both sides."""
        n = _unit(n)
        p = np.asarray(pts, float)
        self.put(p + n * thick / 2, n, colour, **k)
        self.put(p - n * thick / 2, -n, colour, **k)

    def level(self, plan, Y, colour, up=True, **k):
        q = np.asarray(plan, float)
        Y = np.broadcast_to(np.asarray(Y, float), len(q))
        g = shapely.Polygon(q)
        if len(q) < 5 or g.convex_hull.area - g.area < 1e-6:
            self.put([(a, y, b) for (a, b), y in zip(q, Y)], (0, 1 if up else -1, 0), colour, **k)
            return
        for t in triangles(g):
            self.put([(a, float(Y[int(np.argmin(np.hypot(*(q - (a, b)).T)))]), b) for a, b in np.asarray(t)[:, :2]], (0, 1 if up else -1, 0), colour, **k)

    def tube(self, path, r, sides=10, colour=None, caps=(False, False), stuff=K.METAL, squash=1.0):
        """Round, along a line of points, with a radius at each."""
        p = np.asarray(path, float)
        r = np.broadcast_to(np.asarray(r, float), len(p))
        T = np.gradient(p, axis=0)
        T /= np.maximum(np.linalg.norm(T, axis=1), 1e-9)[:, None]
        up = np.array([0, 1.0, 0]) if abs(_unit(p[-1] - p[0])[1]) < .9 else np.array([1.0, 0, 0])
        A = np.cross(T, up)
        A /= np.maximum(np.linalg.norm(A, axis=1), 1e-9)[:, None]
        B = np.cross(A, T)
        a = np.arange(sides) * TAU / sides
        ring = A[:, None] * np.cos(a)[None, :, None] + B[:, None] * np.sin(a)[None, :, None] * squash
        G = p[:, None] + ring * r[:, None, None]
        slope = np.gradient(r) / np.maximum(np.linalg.norm(np.gradient(p, axis=0), axis=1), 1e-9)
        N = ring - T[:, None] * slope[:, None, None]
        N /= np.linalg.norm(N, axis=2)[..., None]
        N = np.concatenate([N, N[:, :1]], 1)
        self.grid(G, N, colour, closed=True, stuff=stuff)
        for on, i, s in ((caps[0], 0, -1), (caps[1], -1, 1)):
            if on:
                self.put(G[i], T[i] * s, colour or self.paint.at(p[i][0], p[i][1], p[i][2]), stuff)

    def lathe(self, c, profile, sides=14, colour=None, oval=1.0, stuff=K.METAL):
        """Round about an upright line: (radius, height) from the foot up; `oval` its length against its breadth."""
        a = np.arange(sides + 1) * TAU / sides
        for (r0, y0), (r1, y1) in zip(profile, profile[1:]):
            l = math.hypot(r1 - r0, y1 - y0)
            if l < 1e-5:
                continue
            nr, ny = (y1 - y0) / l, (r0 - r1) / l
            G = np.array([[(c[0] + math.cos(t) * r * oval, y, c[1] + math.sin(t) * r) for t in a] for r, y in ((r0, y0), (r1, y1))])
            N = np.array([[(math.cos(t) * nr / oval, ny, math.sin(t) * nr) for t in a]] * 2)
            for j in range(sides):
                q = ([0, 0, 1, 1], [j, j + 1, j + 1, j])
                P, M = G[q], N[q]
                keep = [0, 1, 2] if r1 < 1e-4 else [0, 2, 3] if r0 < 1e-4 else [0, 1, 2, 3]
                self.put(P[keep], M.sum(0), colour, stuff, N=M[keep], uv=[((t if t else 0) * max(r0, r1), y) for t, y in ((a[j], y0), (a[j + 1], y0), (a[j + 1], y1), (a[j], y1))] if len(keep) == 4 else None)

    def bar(self, p, q, w, h=None, sort=K.ROD, colour=None, size=0.0):
        """One straight member: a pipe, a rope, a rail."""
        m = (np.asarray(p, float) + np.asarray(q, float)) / 2
        self.H.wear[ACCENT] = (K.METAL, colour or self.paint.at(*m), 0)
        self.H.bar(self.at(p), self.at(q), w, h, sort, ACCENT, size=size)

    def rope(self, p, q, w=.025, sag=0.0, colour="#33383b"):
        if not self.near:
            return
        p, q = np.asarray(p, float), np.asarray(q, float)
        k = max(1, int(sag > 0) * 6)
        P = [p + (q - p) * t - np.array([0, 4 * sag * t * (1 - t), 0]) for t in np.linspace(0, 1, k + 1)]
        for a, b in zip(P, P[1:]):
            self.bar(a, b, w, None, K.ROPE, colour)

    def rail(self, path, h=1.05, colour=None, fine=False, closed=False):
        """Stanchions and their wires along the points of a line. `fine`: each of them by itself, for where one stands beside it."""
        if not self.near:
            return
        p = [np.asarray(v, float) for v in path]
        p = p + p[:1] if closed else p
        for a, b in zip(p, p[1:]):
            l = float(np.linalg.norm(b - a))
            if l < .3:
                continue
            if fine:
                k = max(1, round(l / 1.9))
                for i in range(k):
                    q = a + (b - a) * i / k
                    self.bar(q, q + (0, h, 0), .045, None, K.ROD, colour)
                for t in (.36, .68, 1.0):
                    self.bar(a + (0, h * t, 0), b + (0, h * t, 0), .022 if t < 1 else .028, None, K.ROD, colour)
            else:
                self.bar(a, b, .02, h, K.FENCE, colour)

    # ---------------------------------------------------------------------------------------------- fittings

    def disc(self, c, n, r, colour, sides=8, off=.02, stuff=K.METAL):
        """A round spot lying on a wall."""
        n = _unit(n)
        a = _unit(np.cross(n, (0, 1.0, 0)) if abs(n[1]) < .9 else (1.0, 0, 0))
        b = np.cross(a, n)
        t = np.arange(sides) * TAU / sides
        self.put([np.asarray(c, float) + n * off + a * math.cos(v) * r + b * math.sin(v) * r for v in t], n, colour, stuff)

    def port(self, c, n, r=.17):
        """A porthole: its rim, its glass, and the brow that keeps the rain off."""
        n = _unit(n)
        a = _unit(np.cross(n, (0, 1.0, 0)))
        b = np.cross(a, n)
        c = np.asarray(c, float)
        hue = blend(self.paint.at(*c), DARK, .12)
        t = np.arange(9) * TAU / 8 + TAU / 16
        inner, outer = ([c + a * math.cos(v) * q + b * math.sin(v) * q for v in t] for q in (r, r * 1.35))
        self.put([p + n * .012 for p in inner[:-1]], n, GLASS, K.PANE, 5.0)
        for i in range(8):
            self.put([inner[i] + n * .035, inner[i + 1] + n * .035, outer[i + 1] + n * .012, outer[i] + n * .012], n, hue)
        brow = [c + a * math.cos(v) * r * 1.6 + b * math.sin(v) * r * 1.6 for v in np.linspace(.18 * math.pi, .82 * math.pi, 4)]
        for p, q in zip(brow, brow[1:]):
            self.put([p, q, q + n * .07, p + n * .07], b, hue)

    def door(self, c, n, w=.72, h=1.65):
        """A steel door with rounded corners, its hinges and its clips."""
        n = _unit((n[0], 0, n[2]))
        a = np.array([-n[2], 0, n[0]])
        c = np.asarray(c, float)
        hue = self.paint.at(*(c + (0, h / 2, 0)))
        shape = lambda k, o: [c + a * u + np.array([0, v, 0]) + n * o for u, v in ((-w / 2 - k, .3 - k), (-w / 2 + .12, .22 - k), (w / 2 - .12, .22 - k), (w / 2 + k, .3 - k), (w / 2 + k, h + .1), (w / 2 - .12, h + .2 + k), (-w / 2 + .12, h + .2 + k), (-w / 2 - k, h + .1))]
        self.put(shape(.07, .02), n, blend(hue, DARK, .35))
        self.put(shape(0, .05), n, blend(hue, WHITE, .06))
        for v in (.55, 1.0, 1.45):
            for s in (-1, 1):
                q = c + a * s * w * .42 + np.array([0, v, 0]) + n * .07
                self.bar(q - a * .07, q + a * .07, .035, None, K.ROD, blend(hue, DARK, .4))

    def ladder(self, foot, high, n, w=.42):
        """Rungs up a wall that looks along n."""
        if not self.near:
            return
        n = _unit((n[0], 0, n[2]))
        a = np.array([-n[2], 0, n[0]])
        f = np.asarray(foot, float) + n * .16
        for s in (-1, 1):
            self.bar(f + a * s * w / 2, f + a * s * w / 2 + (0, high, 0), .04)
        for k in range(1, int(high / .3)):
            self.bar(f - a * w / 2 + (0, .3 * k, 0), f + a * w / 2 + (0, .3 * k, 0), .026)

    def stair(self, foot, head, w=.7):
        """A ship's ladder: two strings, treads and a handrail."""
        if not self.near:
            return
        f, t = np.asarray(foot, float), np.asarray(head, float)
        a = _unit(np.cross(t - f, (0, 1.0, 0)))
        for s in (-1, 1):
            o = a * s * w / 2
            self.bar(f + o, t + o, .035, .16, K.BAR)
            self.bar(f + o + (0, .85, 0), t + o + (0, .85, 0), .035)
        k = int((t[1] - f[1]) / .24)
        for i in range(1, k):
            q = f + (t - f) * i / k
            self.bar(q - a * w / 2, q + a * w / 2, .16, .025, K.BAR, blend(self.deck, WHITE, .1))

    def mushroom(self, x, y, z, r=.28, h=.9):
        self.lathe((x, z), [(r * .6, y), (r * .6, y + h * .72), (r * 1.15, y + h * .74), (r * 1.1, y + h * .88), (0, y + h)], 8 if self.near else 5)

    def cowl(self, x, y, z, r=.32, h=1.9, turn=0.0):
        """A ventilator with a bent neck and an open mouth."""
        f = np.array([math.cos(turn), 0, math.sin(turn)])
        c = np.array([x, y, z], float)
        P = [c, c + (0, h * .72, 0), c + (0, h * .88, 0) + f * r * .3, c + (0, h, 0) + f * r * 1.1]
        self.tube(P, [r * .62, r * .62, r * .85, r * 1.1], 10, caps=(False, False))
        d = _unit(P[-1] - P[-2])
        self.disc(P[-1] - d * .02, d, r * 1.06, DARK, 10, 0)

    def bollard(self, x, y, z):
        self.box((x, y, z), (.75, .08, .28), DARK)
        for s in (-1, 1):
            self.lathe((x + s * .42, z), [(.17, y + .08), (.17, y + .52), (.22, y + .55), (.22, y + .63), (0, y + .64)], 9, DARK)

    def raft(self, c, n, w=2.6, h=1.45, r=.19):
        """A Carley float on edge against a wall: a fat oval ring with a floor of slats, lashed on."""
        n = _unit(n)
        a = _unit(np.cross((0, 1.0, 0), n)) if abs(n[1]) < .9 else np.array([1.0, 0, 0])
        b = np.cross(n, a)
        c = np.asarray(c, float) + n * (r + .02)
        if not self.near:
            self.put([c + a * u * w / 2 + b * v * h / 2 for u, v in ((-1, -.6), (-.7, -1), (.7, -1), (1, -.6), (1, .6), (.7, 1), (-.7, 1), (-1, .6))], n, CANVAS)
            return
        k = 20
        e, o = (w - h) / 2, h / 2 - r
        P = []
        for t in np.arange(k) * TAU / k:
            u, v = math.cos(t) * o, math.sin(t) * o
            P.append(c + a * (u + math.copysign(e, u)) + b * v)
        P = np.array(P)
        s = 8
        T = np.roll(P, -1, 0) - np.roll(P, 1, 0)
        T /= np.linalg.norm(T, axis=1)[:, None]
        O = np.cross(T, n)
        q = np.arange(s) * TAU / s
        N = O[:, None] * np.cos(q)[None, :, None] + n * np.sin(q)[None, :, None]
        G = P[:, None] + N * r
        G, N = np.concatenate([G, G[:1]]), np.concatenate([N, N[:1]])
        self.grid(np.concatenate([G, G[:, :1]], 1), np.concatenate([N, N[:, :1]], 1), CANVAS)
        for u in np.linspace(-e - o * .6, e + o * .6, 7):
            self.bar(c + a * u - b * o, c + a * u + b * o, .07, .03, K.BAR, "#7d6a50")

    def locker(self, x, y, z, l=1.6, h=1.0, w=.7, turn=0.0):
        self.box((x, y, z), (l / 2, h, w / 2), None, None, turn)
        self.box((x, y + h, z), (l / 2 + .04, .05, w / 2 + .04), None, None, turn)

    def reel(self, x, y, z, r=.45, w=1.1):
        """A drum of wire between two cheeks."""
        for s in (-1, 1):
            self.tube([(x, y + r + .12, z + s * w / 2), (x, y + r + .12, z + s * (w / 2 + .05))], r, 12, caps=(True, True))
        self.tube([(x, y + r + .12, z - w / 2), (x, y + r + .12, z + w / 2)], r * .7, 10, "#8a7c62")

    def flag(self, foot, high, l, kind="ensign", rake=.18):
        """A staff and what flies from it, blown aft and hanging in folds."""
        f = np.asarray(foot, float)
        t = f + np.array([-high * rake, high, 0])
        self.bar(f, t, .09, None, K.ROD, "#d9d4c6")
        k, m = (14, 7) if self.near else (3, 1)
        h = l * .52
        cloth = []
        for v in np.linspace(0, 1, m + 1):
            row = []
            for u in np.linspace(0, 1, k + 1):
                top = t - _unit(t - f) * (.15 + v * h)
                fold = math.sin(u * 9.0 + v * 1.4) * .085 * l * u ** .7 + math.sin(u * 17 + v * 3) * .02 * l * u
                row.append(top + np.array([-u * l * .88, -u * u * l * .20, fold]))
            cloth.append(row)
        G = np.array(cloth)
        N = np.cross(np.gradient(G, axis=1), np.gradient(G, axis=0))
        N /= np.maximum(np.linalg.norm(N, axis=2), 1e-9)[..., None]
        for i in range(m):
            for j in range(k):
                q = ([i, i, i + 1, i + 1], [j, j + 1, j + 1, j])
                P, n = G[q], N[q]
                cell = np.array([(j / k, i / m), ((j + 1) / k, i / m), ((j + 1) / k, (i + 1) / m), (j / k, (i + 1) / m)])
                for c, r in _BUNTING[kind].cut(cell, 1):
                    a, b = r[:, :1] * k - j, r[:, 1:] * m - i
                    lay = lambda V: V[0] * (1 - a) * (1 - b) + V[1] * a * (1 - b) + V[2] * a * b + V[3] * (1 - a) * b
                    e, o = lay(P), lay(n)
                    self.put(e + o * .006, o.sum(0), c, K.PLASTER, N=o)
                    self.put(e - o * .006, -o.sum(0), c, K.PLASTER, N=-o)

    def boat(self, x, y, z, l=9.0, w=2.6, h=1.5, cabin=True, side=1, davits=True):
        """A ship's boat with a cabin or a cover, on its chocks, or hung from two davits over the side."""
        k = 14 if self.near else 4
        T = np.linspace(0, 1, k + 1)
        half = w / 2 * np.clip(1 - np.abs(2 * T - .84) ** 2.6 * np.where(T < .42, .42, .92), .02, 1)
        rows = []
        for v in (0, .35, .7, 1.0) if self.near else (0, 1.0):
            keel = v ** .55
            rows.append(np.stack([x - l / 2 + l * T, y + h * v + .28 * h * (2 * T - .7) ** 2 * v * np.where(T > .35, 1, .2) + (1 - v) * h * .35 * np.clip(T - .8, 0, 1) * 5, half * keel], 1))
        R = np.array(rows)
        for s in (-1, 1):
            self.grid(R * (1, 1, s) + (0, 0, z), None, "#8f999e" if v else None, out=(x, y + h, z))
        rim = R[-1]
        for i in range(k):
            self.put([rim[i] + (0, 0, z), rim[i + 1] + (0, 0, z), rim[i + 1] * (1, 1, -1) + (0, 0, z), rim[i] * (1, 1, -1) + (0, 0, z)], (0, 1, 0), "#7b6b52")
        self.put([(x - l / 2, r[1], z + r[2] * s) for s, rr in ((1, R[:, 0]), (-1, R[::-1, 0])) for r in rr], (-1, 0, 0), "#8f999e")
        if self.near:
            for s in (-1, 1):
                for i in range(k):
                    self.bar(rim[i] * (1, 1, s) + (0, 0, z), rim[i + 1] * (1, 1, s) + (0, 0, z), .09, None, K.ROD, "#4a3d2d")
        if cabin:
            q = [(x - l * .02, z - w * .32), (x + l * .24, z - w * .26), (x + l * .24, z + w * .26), (x - l * .02, z + w * .32)]
            self.block(q, y + h * .9, y + h * 1.62, "#a9b0b0", "#8d9494")
            for s in (-1, 1):
                self.put([(x + l * .01, y + h * 1.2, z + s * (w * .318 + .02)), (x + l * .21, y + h * 1.2, z + s * (w * .27 + .02)), (x + l * .21, y + h * 1.5, z + s * (w * .27 + .02)), (x + l * .01, y + h * 1.5, z + s * (w * .318 + .02))], (0, 0, s), GLASS, K.PANE, 5.0)
            self.block([(x - l * .42, z - w * .3), (x - l * .1, z - w * .4), (x - l * .1, z + w * .4), (x - l * .42, z + w * .3)], y + h * .85, y + h * 1.18, CANVAS, CANVAS)
        if davits and self.near:
            for t in (-.33, .33):
                b = np.array([x + l * t, y - 1.2, z - side * (w / 2 + .75)])
                P = [b, b + (0, 3.0, 0), b + (0, 4.0, side * .25), b + (0, 4.5, side * .95), b + (0, 4.45, side * (w / 2 + .7))]
                self.tube(P, [.13, .13, .12, .10, .08], 8 if self.near else 4)
                self.rope(P[-1], (P[-1][0], y + h, P[-1][2]), .05)

    def crane(self, x, y, z, l=13.0, turn=0.0, up=.32, high=5.5):
        """A boat crane: a king post, a laced jib and its topping lift."""
        f = np.array([math.cos(turn), 0, math.sin(turn)])
        c = np.array([x, y, z], float)
        self.lathe((x, z), [(.62, y), (.62, y + 1.6), (.42, y + 1.8), (.34, y + high), (0, y + high + .15)], 12)
        self.box((x, y + .3, z), (.95, 1.5, .8), None, None, turn)
        heel, tip = c + f * .55 + (0, 1.3, 0), c + f * l * math.cos(up) + (0, 1.3 + l * math.sin(up), 0)
        self.bar(heel, tip, .5, .62, K.OPEN)
        for s in (-.2, .2):
            o = np.array([-f[2], 0, f[0]]) * s
            self.rope(c + (0, high, 0) + o, tip + o, .05)
        self.rope(tip, tip - (0, l * math.sin(up) * .8, 0), .05)

    # ---------------------------------------------------------------------------------------------- guns

    def barrel(self, p, d, l, r, rings=(1.0, .84, .70, .66), sides=None, colour=None):
        d = _unit(d)
        p = np.asarray(p, float)
        s = sides or (12 if self.near else 6)
        if not self.near:
            self.tube([p, p + d * l], [r, r * .66], s, colour, caps=(False, True))
            return
        P = [0, .32, .325, .66, .665, .985, 1.0]
        R = [rings[0], rings[1], rings[1] * .93, rings[2], rings[2] * .95, rings[3], rings[3] * 1.04]
        self.tube([p + d * l * t for t in P], [r * k for k in R], s, colour, caps=(False, True))
        self.disc(p + d * l, d, r * .36, "#0e0f10", 8, .006)

    def turret(self, x, y, z=0.0, aft=False, guns=3, long=7.9, wide=7.4, high=2.9, bore=.152, run=6.2, up=.06, train=0.0, barbette=None, ears=False, steel=None):
        """A turret: a faceted house on a barbette, its guns in slots that run up to the roof, with hoods, ladder and rails. `run`: metres of
        barrel before the front plate; `up`: radians they are raised; `steel`: the colour of the guns."""
        t = train + (math.pi if aft else 0)
        ca, sa = math.cos(t), math.sin(t)
        P = lambda f, h, s: (x + ca * f - sa * s, y + h, z + sa * f + ca * s)
        D = lambda f, h, s: np.array([ca * f - sa * s, h, sa * f + ca * s])
        if barbette:
            hue = self.paint.at(x, y + high * .5, z or 1)
            self.lathe((x, z), [(wide * .47, y - barbette), (wide * .47, y + .06)], 28 if self.near else 10, hue)
            if self.near:
                self.lathe((x, z), [(wide * .47 + .05, y - barbette), (wide * .47 + .05, y - barbette + .14)], 28, hue)
        a, b, w, h = long * .42, long * .58, wide / 2, high
        # foot and roof lines, from the front plate round to the back
        foot = [(a, w * .78), (a * .55, w * .99), (-b * .45, w), (-b, w * .60)]
        head = [(a * .86, w * .74), (a * .44, w * .92), (-b * .42, w * .93), (-b * .96, w * .56)]
        hf = [h * .86, h * .97, h, h * .90]
        F = [(f, .05, s) for f, s in foot] + [(f, .05, -s) for f, s in reversed(foot)]
        T = [(f, k, s) for (f, s), k in zip(head, hf)] + [(f, k, -s) for (f, s), k in reversed(list(zip(head, hf)))]
        n = len(F)
        for i in range(n):
            j = (i + 1) % n
            m = (np.array(F[i]) + np.array(F[j])) / 2
            self.put([P(*F[i]), P(*F[j]), P(*T[j]), P(*T[i])], D(m[0] + .8, .3 * h, m[2]))
        roof = [P(*q) for q in T]
        crown = blend(self.paint.at(*P(-b * .3, h, 1)), STEEL_DECK, .45)
        for i in range(3):  # strips from front to back, each flat
            self.put([roof[i], roof[i + 1], roof[n - 2 - i], roof[n - 1 - i]], (0, 1, 0), crown)
        gap = wide * .84 / guns if guns > 1 else 0
        r = bore * 1.45
        steel = steel or blend(self.paint.at(*P(a, h, 1)), DARK, .30)
        front = lambda v, o: a * (1 - .14 * (v - .05) / (h * .86 - .05)) + o  # the front plate, at a height
        ridge = lambda f: h * (.86 + .11 * (a * .86 - f) / (a * .42))  # the slope of the roof behind it
        d = np.array([math.cos(up), math.sin(up), 0])
        for k in range(guns):
            s = (k - (guns - 1) / 2) * gap
            back = .55 if guns == 3 and k == 1 else 0.0
            v0, v1, u, dark = h * (.30 if self.near else .4), h * .855, r * 1.75, "#101213"
            self.put([P(front(v, .03), v, s + e * u) for e, v in ((-1, v0), (1, v0), (1, v1), (-1, v1))], D(1, .1, 0), dark)
            if up > .2:  # raised so far, they need a slot in the roof
                f1 = a * .86 - .95 * min(up, .8) * h * .5
                self.put([P(f, ridge(f) + .03, s + e * u) for e, f in ((-1, a * .86), (1, a * .86), (1, f1), (-1, f1))], (0, 1, 0), dark)
            for e in (-1, 1) if self.near else ():  # the slot's raised rim
                self.bar(P(front(v0, .04), v0, s + e * u), P(front(v1, .04), v1, s + e * u), .09, .09, K.BAR)
            pivot = np.array([a - .95 - back, h * .52, s])
            q = np.array(P(*pivot))
            w_ = np.array(P(*(pivot + d))) - q
            if self.near:
                self.tube([q - w_ * .3, q + w_ * .9, q + w_ * 1.35], [r * 1.65, r * 1.5, r * 1.12], 12, "#4b5053")
            self.barrel(q, w_, run + .9, r, colour=steel)
        if not self.near:
            return
        for s in (-1, 1):  # sighting hoods, the rangefinder's arms, steps
            c = P(-b * .10, h * .99, s * w * .55)
            self.box(c, (.42, .40, .34), None, None, t)
            self.put([P(-b * .10 + .44, h * .99 + v, s * w * .55 + e) for e, v in ((-.2, .16), (.2, .16), (.2, .3), (-.2, .3))], D(1, 0, 0), DARK)
            if ears:
                self.tube([P(-b * .62, h * .62, s * w * .7), P(-b * .62, h * .62, s * w * 1.18)], h * .17, 10, caps=(False, True))
            for i in range(int(h / .36)):
                self.bar(P(-b * .2 - .2, .3 + .36 * i, s * w * (1.0 - .03 * i / h)), P(-b * .2 + .2, .3 + .36 * i, s * w * (1.0 - .03 * i / h)), .035)
            self.box(P(a * .1, h * .28, s * w * 1.005), (.5, h * .34, .10), None, None, t)  # a locker and a plate on its side
        self.box(P(-b * .55, h * .97, 0), (.5, .34, .5), None, None, t)
        for f in (.05, -.45):
            self.bar(P(b * f, h * 1.0 + .02, -w * .8), P(b * f, h * 1.0 + .02, w * .8), .05, .05, K.BAR)
        self.door(P(-b * .985, .1, 0), D(-1, 0, 0), .7, min(1.5, h * .62))
        edge = [P(f * .97, k + .02, s * .96) for f, k, s in T[1:-1]]
        self.rail(edge, .75)

    def mount(self, x, y, z, turn=0.0, up=.12, guns=2, shield=True, size=1.0):
        """A small mounting, 4-inch and the like: a shield open behind, two barrels and what trains them."""
        ca, sa, k = math.cos(turn), math.sin(turn), size
        P = lambda f, h, s: (x + (ca * f - sa * s) * k, y + h * k, z + (sa * f + ca * s) * k)
        D = lambda f, h, s: np.array([ca * f - sa * s, h, sa * f + ca * s])
        self.lathe((x, z), [(1.45 * k, y), (1.45 * k, y + .16 * k), (1.15 * k, y + .2 * k), (.8 * k, y + .75 * k)], 18 if self.near else 6)
        if shield:
            foot = [(1.25, .45, 1.1), (.55, .35, 1.62), (-1.15, .35, 1.7)]
            head = [(.62, 2.3, 1.0), (.10, 2.42, 1.42), (-1.15, 2.5, 1.45)]
            for i, j in ((0, 1), (1, 2)):
                for s in (-1, 1):
                    q = [foot[i], foot[j], head[j], head[i]]
                    q = [P(a, b, c * s) for a, b, c in q]
                    o = D(1.6 if i == 0 else 0, .2, s)
                    self.put(q, o)
                    self.put(np.array(q) - _unit(o) * .04, -o)
            for h0, h1 in ((0, .62), (.90, 1.0)):
                mix = lambda t, s: P(*(np.array(foot[0]) * (1 - t) + np.array(head[0]) * t) * (1, 1, s))
                self.put([mix(h0, 1), mix(h0, -1), mix(h1, -1), mix(h1, 1)], D(1, .3, 0))
            self.put([P(.86, 1.55, 1.04), P(.86, 1.55, -1.04), P(.70, 2.15, -1.02), P(.70, 2.15, 1.02)], D(1, .3, 0), DARK)
            self.put([P(a, b, c) for a, b, c in head] + [P(a, b, -c) for a, b, c in reversed(head)], (0, 1, 0))
        else:
            self.box(P(-.3, .7, 0), (.45 * k, .75 * k, .42 * k), None, None, turn)
        d = np.array([math.cos(up), math.sin(up), 0])
        for i in range(guns):
            s = (i - (guns - 1) / 2) * .62
            b = np.array([-.4, 1.62, s])
            q = np.array(P(*b))
            w = np.array(P(*(b + d))) - q
            if self.near:
                self.box(P(-1.1, 1.28, s), (.75 * k, .55 * k, .2 * k), None, None, turn)
                self.tube([q + _unit(w) * .3 * k, q + _unit(w) * 1.6 * k], .19 * k, 10)
            self.barrel(q + _unit(w) * .9 * k, w, 3.75 * k, .125 * k, sides=10 if self.near else 4)
        if self.near:
            for s in (-1, 1):
                self.bar(P(-.8, 1.0, s * 1.2), P(-.8, 1.0, s * .8), .5 * k, .05, K.BAR, DARK)

    def bofors(self, x, y, z, turn=0.0, up=.35):
        """A twin forty-millimetre gun in its tub."""
        ca, sa = math.cos(turn), math.sin(turn)
        P = lambda f, h, s: np.array((x + ca * f - sa * s, y + h, z + sa * f + ca * s))
        if not self.near:
            self.box(P(0, .3, 0), (.9, 1.3, .6), None, None, turn)
            self.tube([P(.5, 1.4, 0), P(.5 + 2.4 * math.cos(up), 1.4 + 2.4 * math.sin(up), 0)], [.12, .07], 4)
            return
        self.lathe((x, z), [(1.0, y), (1.0, y + .12), (.5, y + .3), (.45, y + .8)], 12)
        self.box(P(-.35, .8, 0), (.95, .75, .62), None, None, turn)
        d = np.array([math.cos(up), math.sin(up), 0])
        for s in (-.22, .22):
            b = np.array([.4, 1.35, s])
            p, w = P(*b), P(*(b + d)) - P(*b)
            self.tube([p, p + w * .8, p + w * 2.35, p + w * 2.4, p + w * 2.6], [.085, .06, .04, .07, .085], 8)
        if self.near:
            for s in (-1, 1):
                self.leaf([P(.45, .75, s * .15), P(.35, .75, s * .95), P(.15, 1.75, s * .95), P(.25, 1.75, s * .15)], P(1, .2, 0) - P(0, 0, 0))

    def tub(self, x, y, z, r=1.9, h=1.05):
        """The bulwark round a gun's platform, plated on both sides."""
        n = 22 if self.near else 7
        for q, s in ((r, 1), (r - .05, -1)):
            a = np.arange(n + 1) * TAU / n
            for t0, t1 in zip(a, a[1:]):
                e = [(x + math.cos(t) * q, y + v * h, z + math.sin(t) * q) for t, v in ((t0, 0), (t1, 0), (t1, 1), (t0, 1))]
                m = [np.array([math.cos(t) * s, 0, math.sin(t) * s]) for t in (t0, t1, t1, t0)]
                self.put(e, m[0] + m[1], N=m)
        self.level([(x + math.cos(t) * r, z + math.sin(t) * r) for t in np.arange(n) * TAU / n], y + .01, self.deck)

    def director(self, x, y, z, r=1.7, h=1.9, arms=2.6, dish=False, turn=0.0):
        """What points the guns: a turning house on a pedestal with the arms of its rangefinder, or with a radar's dish."""
        ca, sa = math.cos(turn), math.sin(turn)
        self.lathe((x, z), [(r * .72, y - .9), (r * .72, y), (r, y + .08)], 16 if self.near else 7)
        q = [(x + ca * f - sa * s, z + sa * f + ca * s) for f, s in ((r * 1.05, r * .45), (r * .5, r * .95), (-r * .8, r * .95), (-r * 1.1, r * .5), (-r * 1.1, -r * .5), (-r * .8, -r * .95), (r * .5, -r * .95), (r * 1.05, -r * .45))]
        self.block(q, y + .08, y + h, None, None)
        f = np.array([ca, 0, sa])
        a = np.array([-sa, 0, ca])
        c = np.array([x, y, z], float)
        if self.near:
            self.put([c + f * (r * 1.05 + .03) + a * s * r * .4 + (0, h * v, 0) for s, v in ((-1, .55), (1, .55), (1, .8), (-1, .8))], f, DARK)
        if arms:
            self.tube([c + a * -arms + (0, h * .62, 0) - f * r * .2, c + a * arms + (0, h * .62, 0) - f * r * .2], .30, 10 if self.near else 5, caps=(True, True))
        if dish:
            self.bowl(c + (0, h + .75, 0) + f * .3, f + (0, .1, 0), .75)
            self.tube([c + (0, h, 0), c + (0, h + .75, 0)], .16, 8)

    def hood(self, x, y, z, r=1.35, h=1.5, colour="#2b2d2f"):
        """A radar director laid up under a round canvas hood."""
        n = 18 if self.near else 7
        self.lathe((x, z), [(r * .8, y), (r * .8, y + h * .5), (r * .96, y + h * .55), (r * .96, y + h)], n)
        self.lathe((x, z), [(r * math.cos(t), y + h + r * .92 * math.sin(t)) for t in np.linspace(0, math.pi / 2, 7 if self.near else 4)[:-1]] + [(0, y + h + r * .92)], n, colour, stuff=K.PLASTER)

    def array(self, x, y, z, w=5.2, h=1.5, deep=1.3):
        """The long trough of a gunnery radar in its cradle."""
        q = lambda f, v, s: (x + f * deep, y + v * h, z + s * w / 2)
        for v0, v1, f0, f1 in ((0, .12, -.1, .5), (.88, 1.0, -.1, .5)):
            self.block([(x + f * deep, z + s * w / 2) for f, s in ((f0, -1), (f1, -1), (f1, 1), (f0, 1))], y + v0 * h, y + v1 * h, None, None, True)
        self.leaf([q(-.1, .1, -1), q(-.1, .1, 1), q(-.1, .9, 1), q(-.1, .9, -1)], (1, 0, 0))
        if self.near:
            for s in np.linspace(-1, 1, 9):
                self.bar(q(.44, .08, s), q(.44, .92, s), .07, .07, K.BAR)
        for s in (-1, 1):
            self.leaf([q(-.1, 0, s), q(.5, 0, s), q(.5, 1, s), q(-.1, 1, s)], (0, 0, 1))
            self.box((x + .1, y - .7, z + s * w * .36), (.22, .75, .16))

    def bowl(self, c, n, r, colour=None):
        """A dish aerial."""
        n = _unit(n)
        a = _unit(np.cross(n, (0, 1.0, 0)))
        b = np.cross(a, n)
        k = 16 if self.near else 6
        t = np.arange(k + 1) * TAU / k
        R = [(0.02, 0), (.5, .1), (.85, .27), (1.0, .4)]
        G = np.array([[np.asarray(c, float) + (a * math.cos(v) + b * math.sin(v)) * r * q + n * r * d for v in t] for q, d in R])
        for s in (1, -1):
            N = np.cross(np.gradient(G, axis=1), np.gradient(G, axis=0))
            N /= np.maximum(np.linalg.norm(N, axis=2), 1e-9)[..., None]
            if float((N @ n).mean()) * s < 0:
                N = -N
            self.grid(G - n * (.03 if s < 0 else 0), N, colour)
        self.bar(np.asarray(c, float), np.asarray(c, float) + n * r * .9, .07)

    # ---------------------------------------------------------------------------------------------- funnels, masts, houses

    def funnel(self, x, y, top, long=5.6, wide=3.9, rake=.10, cap=1.3, colour=None, pipes=2, black=SOOT):
        """A funnel: oval, raked, stayed by hoops, black at the top, with a grating over its mouth and the steam pipes that run up it."""
        h, k = top - y, 32 if self.near else 10
        lean = lambda v: x - rake * (v - y)
        a = np.arange(k + 1) * TAU / k
        ring = lambda v, s=1.0: np.array([(lean(v) + math.copysign(abs(math.cos(t)) ** .82, math.cos(t)) * long / 2 * s, v, math.sin(t) * wide / 2 * s) for t in a])
        nor = np.array([_unit((math.cos(t) / long, rake * math.cos(t) / long, math.sin(t) / wide)) for t in a])
        def skin(levels, scale=1.0, c=colour, out=1):
            G = np.array([ring(v, scale) for v in levels])
            t = np.array([[1 - .16 * max(0, (v - (top - cap - 2.4)) / 2.4) if v < top - cap + .01 and c is not black else 1.0] * (k + 1) for v in levels])  # soot below the cap
            self.grid(G, np.repeat(nor[None] * out, len(G), 0), c, t)
        steps = np.linspace(y, top - cap, 6 if self.near else 2)
        skin(steps)
        skin([top - cap, top], 1.0, black)
        skin([top, top - 1.6], .93, "#0c0c0d", -1)
        for i in range(k):  # the lip, and a dark floor down inside
            o, q = ring(top), ring(top, .93)
            self.put([o[i], o[i + 1], q[i + 1], q[i]], (0, 1, 0), black)
        self.put(ring(top - 1.5, .93)[:-1], (0, 1, 0), "#08080a")
        foot = ring(y, 1.12)
        for i in range(k):  # the casing it comes out of
            q = ring(y + .55, 1.12), ring(y + .8, 1.0)
            self.put([foot[i], foot[i + 1], q[0][i + 1], q[0][i]], nor[i] + nor[i + 1], colour)
            self.put([q[0][i], q[0][i + 1], q[1][i + 1], q[1][i]], (nor[i] + nor[i + 1]) / 2 + (0, .8, 0), colour)
        if not self.near:
            return
        for v in (y + h * .30, y + h * .55, top - cap - .05, top - .12):  # hoops
            c = black if v > top - cap else colour
            o, i_ = [ring(v + d, 1.022) for d in (-.06, .06)], [ring(v + d) for d in (-.06, .06)]
            for i in range(k):
                self.put([o[0][i], o[0][i + 1], o[1][i + 1], o[1][i]], nor[i] + nor[i + 1], c, N=[nor[i], nor[i + 1], nor[i + 1], nor[i]])
                self.put([o[1][i], o[1][i + 1], i_[1][i + 1], i_[1][i]], (0, 1, 0), c)
        for s in np.linspace(-.42, .42, 5):  # the grating
            w = math.sqrt(1 - (2 * s) ** 2) * wide / 2
            self.bar((lean(top) + s * long, top + .05, -w), (lean(top) + s * long, top + .05, w), .05, None, K.ROD, SOOT)
        self.bar((lean(top) - long * .48, top + .06, 0), (lean(top) + long * .48, top + .06, 0), .06, None, K.ROD, SOOT)
        for i in range(pipes):  # steam pipes before and behind it
            for e in ((1, -1) if i else (1,)):
                z = 0 if not i else .42 * e
                f = 1 if not i else -1
                off = lambda v: (lean(v) + f * (long / 2 + .24), v, z * wide * .4)
                self.tube([off(y), off(top - .9), off(top + .15), off(top + .55)], [.17, .17, .17, .2], 9, None, (False, False))
                self.tube([off(top + .55), off(top + .54)], [.2, .02], 9, SOOT)
                for v in np.linspace(y + 1.5, top - 1.5, 4):
                    self.bar((lean(v) + f * (long / 2 - .02), v, z * wide * .4), off(v), .06)
        for s in (-1, 1):  # sirens on their brackets, and a ladder
            v = y + h * .62
            self.lathe((lean(v) + long * .43, s * wide * .33), [(.05, v), (.09, v + .15), (.09, v + .5), (.17, v + .95), (.15, v + 1.0)], 8, "#8a7440")
        self.ladder((lean(y) - .3, y, wide / 2 + .02), h - .6, (0, 0, 1))
        for s in (-1, 1):  # guys
            for f in (-1, 1):
                self.rope((lean(top - cap) + f * long * .3, top - cap, s * wide * .42), (x + f * long * 1.05, y, s * wide * 1.35), .03)

    def mast(self, x, y, trestle, top, foot=3.2, yards=((.80, 9.0),), aerials=(), hue=None, black=None):
        """Three legs braced to one another up to a platform, and a pole above it. `yards`: how far up the pole, under nought for on the
        legs, and how long. `aerials`: how far up the pole, and the sort. `black`: between which heights it is painted black."""
        tone = lambda v: SOOT if black and black[0] < v < black[1] else hue
        taper = .70
        if not self.near:
            self.tube([(x, y, 0), (x, top, 0)], [.45, .14], 5, hue)
            for e in (0, 2.1, 4.2):
                self.tube([(x + math.cos(e) * foot, y, math.sin(e) * foot * .8), (x + math.cos(e) * foot * (1 - taper), trestle, 0)], [.28, .2], 4, tone((y + 2 * trestle) / 3))
            for t, w in yards:
                v = trestle + (top - trestle) * t
                self.bar((x, v, -w / 2), (x, v, w / 2), .2, None, K.ROD, hue)
            return
        ends = [np.array([foot, 0]), np.array([-foot * .62, foot * .74]), np.array([-foot * .62, -foot * .74])]
        high = trestle - y
        leg = lambda i, t: np.array([x + ends[i][0] * (1 - t * taper), y + high * t, ends[i][1] * (1 - t * taper)])
        n = max(3, round(high / 2.0))
        T = np.linspace(0, 1, n + 1)
        for i in range(3):
            j = (i + 1) % 3
            for k in range(1, n + 1):
                c = tone(y + high * (T[k] + T[k - 1]) / 2)
                self.tube([leg(i, T[k - 1]), leg(i, T[k])], .17 - .05 * T[k], 8, c)
                self.bar(leg(i, T[k]), leg(j, T[k]), .10, None, K.ROD, c)
                p, q = (i, j) if k % 2 else (j, i)
                self.bar(leg(p, T[k - 1]), leg(q, T[k]), .075, None, K.ROD, c)
        self.ladder((x - foot * .62 * .55, y, 0), high * .97, (-1, 0, 0))
        r = max(1.5, foot * .55)
        a8 = np.arange(8) * TAU / 8 + TAU / 16
        for v, r in ((trestle, r), (y + high * .62, foot * .75)):
            q = [(x + math.cos(t) * r, math.sin(t) * r) for t in a8]
            self.block(q, v - .1, v, hue, None, True)
            self.rail([(a, v, b) for a, b in q], .95, hue, closed=True)
        pole = lambda v: np.array([x, v, 0])
        self.tube([pole(trestle), pole((trestle + top) / 2), pole(top - 1), pole(top)], [.24, .17, .09, .05], 10, hue)
        for t, w in yards:
            v = trestle + (top - trestle) * t
            self.tube([(x, v, -w / 2), (x, v, 0), (x, v, w / 2)], [.06, .13, .06], 8, hue)
            for s in (-1, 1):
                if w > 6:  # a light truss: a second spar that runs up to the first, and struts between
                    low = min(2.2, w * .15)
                    self.bar((x, v - low, 0), (x, v, s * w * .42), .09, None, K.ROD, hue)
                    for u in (.33, .66):
                        self.bar((x, v, s * w * .42 * u), (x, v - low * (1 - u), s * w * .42 * u), .06, None, K.ROD, hue)
                self.rope(pole(v + 1.6), (x, v, s * w / 2 * .9), .025)
                for u in (.35, .6, .85):  # halyards, down to the flag deck
                    self.rope((x, v, s * w / 2 * u), (x - foot * .6, y + .6, s * (1.4 + 1.6 * u)), .014)
                for u in (-.4, .35):  # and an aerial of two cones on each end
                    self.bar((x, v, s * w * .5), (x, v + u, s * w * .5), .05, None, K.ROD, hue)
                    self.lathe((x, s * w * .5), [(.04, v + u - .1), (.15, v + u), (.04, v + u + .12)], 7, hue)
        self.lathe((x, 0), [(.09, top - .06), (.16, top), (.09, top + .06), (0, top + .1)], 8, hue)
        for t, what in aerials:
            v = trestle + (top - trestle) * t
            if what == "lantern":  # a radar's drum of glass bars and its lid
                self.lathe((x, 0), [(.3, v - .2), (.95, v), (.95, v + .12), (.72, v + .14), (.72, v + 1.55), (.95, v + 1.57), (.95, v + 1.7), (.45, v + 2.05), (0, v + 2.1)], 16, hue)
                for a in np.arange(10) * TAU / 10:
                    self.bar((x + math.cos(a) * .82, v + .1, math.sin(a) * .82), (x + math.cos(a) * .82, v + 1.6, math.sin(a) * .82), .05, None, K.ROD, hue)
            elif what == "cheese":  # a slice of a drum on edge
                f, w, h = 1.3, 2.1, .42
                q = [(x + .3 + f * .6 * (1 - (s / w) ** 2), s) for s in np.linspace(-w, w, 9)] + [(x - .1, w), (x - .1, -w)]
                self.block(q, v, v + h, hue, None, True)
                self.box((x + .1, v - .5, 0), (.3, .5, .35), hue, None)
            elif what == "dish":
                self.bowl((x + .75, v + .4, 0), (1, .08, 0), 1.25, hue)
                self.box((x + .35, v - .25, 0), (.4, .7, .35), hue, None)
            elif what == "bracket":  # a small aerial out on a bracket before the legs
                self.bar((x, v, 0), (x + 2.6, v + .3, 0), .12, None, K.ROD, SOOT)
                self.box((x + 2.6, v + .3, 0), (.18, .9, .18), SOOT)
                self.block([(x + 2.4, -1.1), (x + 2.8, -1.1), (x + 2.8, 1.1), (x + 2.4, 1.1)], v + 1.2, v + 1.5, SOOT, None, True)
            elif what == "bedstead":  # rows of dipoles before a frame of bars
                w, h = 2.6, 2.0
                X = x + .55
                for s in np.linspace(-w, w, 7):
                    self.bar((X, v, s), (X, v + h, s), .05, None, K.ROD, hue)
                for u in np.linspace(0, h, 5):
                    self.bar((X, v + u, -w), (X, v + u, w), .05, None, K.ROD, hue)
                for s in np.linspace(-w * .85, w * .85, 6):
                    for u in (.5, 1.5):
                        self.bar((X, v + u, s), (X + .4, v + u, s), .03, None, K.ROD, hue)
                        self.bar((X + .4, v + u - .3, s), (X + .4, v + u + .3, s), .035, None, K.ROD, hue)
                self.box((x + .1, v - .1, 0), (.4, .9, .35), hue, None)

    def chain(self, p, q, w=.3, sag=0.0, colour="#747673"):
        """A mooring cable, link by link: one flat, the next upright."""
        p, q = np.asarray(p, float), np.asarray(q, float)
        l = float(np.linalg.norm(q - p))
        n = max(2, int(l / (w * 1.9))) if self.near else 2
        at = lambda t: p + (q - p) * t - np.array([0, 4 * sag * t * (1 - t), 0])
        for k in range(n):
            a, b = at(k / n), at(min((k + 1.12) / n, 1))
            self.bar(a, b, *((w, w * .34) if k % 2 else (w * .34, w)), K.BAR, colour)

    def house(self, plan, y0, y1, top=None, rows=None, windows=None, doors=0, rails=True, eave=.12, ports=2.3, colour=None):
        """A deckhouse: walls in the ship's paint, a deck over them that stands out a little, portholes to every deck, doors and a rail round
        its top. `windows`: heights from and to of a band of glass round its front, and how far aft it runs."""
        q = np.asarray(plan, float)
        if shapely.Polygon(q).exterior.is_ccw:
            q = q[::-1]
        g = shapely.Polygon(q)
        self.block(q, y0, y1 - .10, colour, None)
        edge = np.asarray(shapely.geometry.polygon.orient(g.buffer(eave, join_style="mitre"), -1).exterior.coords)[:-1] if eave else q
        self.block(edge, y1 - .10, y1, colour, top or self.deck, True)
        if not self.near:
            if windows:
                self._band(q, windows)
            return
        if rows is None:
            rows = [y0 + 1.55 + 2.45 * k for k in range(int((y1 - y0 + .3) / 2.45))]
        for i in range(len(q)):
            a, b = q[i], q[(i + 1) % len(q)]
            e = b - a
            l = float(np.hypot(*e))
            if l < 1.3:
                continue
            e = e / l
            n = np.array([-e[1], 0, e[0]])
            for y in rows:
                if windows and windows[0] - .4 < y < windows[1] + .3:
                    continue
                k = int((l - .7) / ports)
                gone = self.rng.random(max(k, 0)) < .3
                for t in range(k):
                    c = a + e * (l / 2 + (t - (k - 1) / 2) * ports)
                    if not gone[t]:
                        self.port((c[0], y, c[1]), n)
            if doors and l > 3 and abs(n[2]) > .8:
                for t in self.rng.uniform(.12, .88, doors):
                    c = a + e * l * t
                    self.door((c[0], y0, c[1]), n)
            for t in np.arange(1, int(l / 2.6) + 1) * 2.6 - float(self.rng.uniform(.2, 1.6)):  # where the plates meet
                c = a + e * t
                p, up = np.array([c[0], y0, c[1]]) + n * .015, np.array([0, y1 - y0 - .1, 0])
                self.put([p, p + np.array([e[0], 0, e[1]]) * .02, p + np.array([e[0], 0, e[1]]) * .02 + up, p + up], n, blend(self.paint.at(*(p + up / 2)), DARK, .18))
            # what runs up and along the walls: pipes, cable trays, boxes, a hose
            for t in self.rng.uniform(.04, .96, max(1, int(l / 3))):
                c = a + e * l * t
                p = np.array([c[0], y0, c[1]]) + n * .09
                self.bar(p, p + (0, y1 - y0 - .12, 0), float(self.rng.choice([.05, .07, .11])))
            for t in self.rng.uniform(.08, .92, int(l / 4)):
                c = a + e * l * t
                h = float(self.rng.uniform(.3, .8))
                self.box((c[0] + n[0] * .11, y0 + float(self.rng.uniform(.5, 1.2)), c[1] + n[2] * .11), (.28, h, .12), None, None, math.atan2(e[1], e[0]))
            if l > 5:
                y = y0 + 2.12
                p, r = np.array([a[0], y, a[1]]) + n * .06, np.array([b[0], y, b[1]]) + n * .06
                if y < y1 - .25:
                    self.bar(p, r, .05)
        if windows:
            self._band(q, windows)
        if rails:
            self.rail([(a, y1, b) for a, b in np.asarray(shapely.geometry.polygon.orient(g.buffer(eave - .08, join_style="mitre"), -1).exterior.coords)[:-1]], closed=True)

    def _band(self, q, windows):
        lo, hi, back = windows
        for i in range(len(q)):
            a, b = q[i], q[(i + 1) % len(q)]
            e = b - a
            l = float(np.hypot(*e))
            if l < .8:
                continue
            e = e / l
            n = np.array([-e[1], 0, e[0]])
            if min(a[0], b[0]) < back - .01 and n[0] < .3 and max(a[0], b[0]) < back + .5:
                continue
            u0, u1 = .12, l - .12
            if abs(e[0]) > .5:  # along a side: from the front as far aft as it goes
                t = (back - a[0]) / e[0]
                if e[0] > 0:
                    u0 = max(u0, t)
                else:
                    u1 = min(u1, t)
            if u1 - u0 < .6:
                continue
            P = lambda u, v, o=0.0: np.array([a[0] + e[0] * u, v, a[1] + e[1] * u]) + n * o
            hue = blend(self.paint.at(*P(l / 2, (lo + hi) / 2)), DARK, .25)
            self.put([P(u0 - .08, lo - .08, .012), P(u1 + .08, lo - .08, .012), P(u1 + .08, hi + .08, .012), P(u0 - .08, hi + .08, .012)], n, hue)
            k = max(1, round((u1 - u0) / .95))
            for j in range(k):
                v0, v1 = u0 + (u1 - u0) * j / k + .05, u0 + (u1 - u0) * (j + 1) / k - .05
                self.put([P(v0, lo, .025), P(v1, lo, .025), P(v1, hi, .025), P(v0, hi, .025)], n, GLASS, K.PANE, 5.0)
            if self.near:
                self.put([P(u0 - .1, hi + .1, 0), P(u1 + .1, hi + .1, 0), P(u1 + .1, hi + .06, .22), P(u0 - .1, hi + .06, .22)], (0, 1, 0), hue)


def _union(u: float, v: float) -> list:
    """The union flag as fields one over another, in a corner `u` by `v` of a flag."""
    def band(p, q, w):
        d = np.array(q, float) - p
        n = np.array([-d[1] / 4, d[0]]) / math.hypot(d[1] / 2, d[0]) * w / 2  # a flag is twice as long as high
        return [tuple(np.clip(np.array(a), 0, 1) * (u, v)) for a in (np.array(p) - n, np.array(q) - n, np.array(q) + n, np.array(p) + n)]
    return [("#26356b", [(0, 0), (u, 0), (u, v), (0, v)]), *[(WHITE, band(*d, .22)) for d in (((0, 0), (1, 1)), ((0, 1), (1, 0)))], *[(RED, band(*d, .07)) for d in (((0, 0), (1, 1)), ((0, 1), (1, 0)))],
            *[(c, [(u * a, v * b) for a, b in q]) for c, w in ((WHITE, 1), (RED, .6)) for q in ([(.5 - .085 * w, 0), (.5 + .085 * w, 0), (.5 + .085 * w, 1), (.5 - .085 * w, 1)], [(0, .5 - .17 * w), (1, .5 - .17 * w), (1, .5 + .17 * w), (0, .5 + .17 * w)])]]


_BUNTING = dict(
    jack=Paint(WHITE, (), _union(1, 1)),
    ensign=Paint(WHITE, (), [*_union(.5, .5), (RED, [(.5, 0), (.56, 0), (.56, 1), (.5, 1)]), (RED, [(0, .5), (1, .5), (1, .6), (0, .6)])]),
    stars=Paint(WHITE, (), [*[(RED, [(0, k / 13), (1, k / 13), (1, (k + 1) / 13), (0, (k + 1) / 13)]) for k in range(0, 13, 2)], (NAVY, [(0, 0), (.4, 0), (.4, 7 / 13), (0, 7 / 13)]),
                            *[(WHITE, [(.4 * (i + .5) / 9 + math.cos(t) * .008, 7 / 13 * (j + .5) / 7 + math.sin(t) * .015) for t in np.arange(5) * TAU / 5]) for i in range(9) for j in range(7) if (i + j) % 2 == 0]]),
)


# -------------------------------------------------------------------------------------------------- the hull

class Hull:
    """The skin of a ship: how far out it stands at any place along her and any height. All in metres; x from the stern."""

    def __init__(self, long, broad, sheer, step=None, low=None, deck=None, line=None, rake=6.0, tuck=2.2, flare=1.9, bulge=0.0, foot=-1.2, boot=.9, knuckle=False):
        self.knuckle = knuckle
        self.L, self.B, self.step, self.rake, self.tuck, self.flare, self.bulge, self.foot, self.boot = long, broad, step, rake, tuck, flare, bulge, foot, boot
        self.sheer = PchipInterpolator(*zip(*sheer))
        self.low = PchipInterpolator(*zip(*low)) if low else self.sheer
        self._deck = PchipInterpolator(*zip(*(deck or [(0, .0), (.006, .17), (.02, .34), (.05, .52), (.1, .68), (.2, .86), (.3, .96), (.38, 1), (.64, 1), (.72, .965), (.78, .895), (.84, .78), (.9, .585), (.95, .345), (.98, .165), (1, .012)])))
        self._line = PchipInterpolator(*zip(*(line or [(0, .0), (.006, .10), (.02, .22), (.05, .37), (.1, .56), (.2, .80), (.3, .94), (.4, 1), (.6, .99), (.7, .89), (.8, .67), (.88, .42), (.95, .175), (1, .012)])))

    def deck_at(self, x: float) -> float:
        t = x / self.L
        return float(self.sheer(t) if self.step is None or x >= self.step else self.low(t))

    def point(self, t: float, y: float):
        """Where the skin is at t, 0 to 1 from stern to stem, and at a height."""
        full = float(self.sheer(t))
        v = y / full
        k = min(max(v, 0.0), 1.0)
        stem = self.L - self.rake * (1 - k ** .85) + (.55 * self.rake * v if v < 0 else 0)
        aft = self.tuck * (abs(k - .35) / .65) ** 1.6 * .55 if v >= .35 else self.tuck * ((.35 - max(v, -.2)) / .35) ** 1.7
        p = self.flare if t > .5 else 1.15
        a, b = float(self._line(t)), float(self._deck(t))
        z = a + (b - a) * k ** p
        if self.knuckle and t > .74 and k > 0:  # forward the flare ends at a knuckle, and above that she is nearly upright
            on, c = min((t - .74) / .1, 1), .74
            z += on * (a + (b - a) * (.90 * (min(k, c) / c) ** 1.55 + .10 * max(k - c, 0) / (1 - c)) - z)
        if v < 0:
            z = a * (1 + .22 * v)
        z *= self.B / 2
        if self.bulge:
            along = min(max((t - .22) / .08, 0), max((.74 - t) / .08, 0), 1)
            s = min(max((3.1 - y) / 1.5, 0), 1)
            z += self.bulge * along * s * s * (3 - 2 * s)
        return np.array([aft + (stem - aft) * t, y, z])

    def half(self, x: float, y: float) -> float:
        t = min(max(x / self.L, 0), 1)
        for _ in range(4):
            t = min(max(t + (x - float(self.point(t, y)[0])) / self.L, 0), 1)
        return float(self.point(t, y)[2])

    def where(self, x: float, y: float, side: int):
        """A place on one of her sides, and the way the plate looks there."""
        z = self.half(x, y)
        n = _unit(np.cross(np.array([2.0, 0, self.half(x + 1, y) - self.half(x - 1, y)]), np.array([0, 1.0, self.half(x, y + .5) - self.half(x, y - .5)])))
        n = n if n[2] > 0 else -n
        return np.array([x, y, z * side]), n * (1, 1, side)

    def edge(self, x: float) -> float:
        return self.half(x, self.deck_at(x))


def skin(S: Ship, h: Hull, deck=TEAK, belts=8, ports=True, planks=True, black="#1a1c1e") -> None:
    """Plates, boot top and decks."""
    near = S.near
    n = int(h.L / .62) if near else 26
    T = np.concatenate([np.linspace(0, .03, 14 if near else 5)[:-1], np.linspace(.03, .94, n), np.linspace(.94, 1, 26 if near else 5)[1:]])
    at_step = None
    if h.step is not None:
        at_step = h.step / h.L
        for _ in range(5):
            at_step += (h.step - float(h.point(at_step, h.deck_at(h.step))[0])) / h.L
        T = np.sort(np.append(T[np.abs(T - at_step) > (.0012 if near else .02)], at_step))
    m = belts if near else 2
    rng = S.rng
    # rust and salt run down from scuppers, ports and laps: fixed places, each with where it starts, how far it runs and how strong it is
    runs = {q: [(rng.uniform(.02, .985) * h.L, rng.uniform(.35, 1.0), rng.uniform(1.0, 5.0), rng.uniform(.30, .75), rng.uniform(.10, .55) ** 1.4, rng.random() < .55) for _ in range(int(h.L * .55))] for q in (-1, 1)}

    def stained(G, side):
        t = np.ones((*G.shape[:2], 3))
        X, Y = G[..., 0], G[..., 1]
        full = np.array([[float(h.sheer(min(max(x / h.L, 0), 1))) for x in X[len(X) // 2]]])
        for x, high, run, wide, much, rusty in runs[side]:
            on = np.abs(X - x) < wide * 3
            if not on.any():
                continue
            top = np.broadcast_to(full * high, X.shape)[on]
            fall = np.exp(-((X[on] - x) / wide) ** 2) * np.where(Y[on] < top, np.exp((Y[on] - top) / run), 0) * much
            t[on] *= 1 - fall[:, None] * (np.array([.22, .40, .55]) if rusty else np.array([.30, .28, .26]))
        return t * (1 - np.clip((2.4 - Y) / 2.4, 0, 1)[..., None] ** 1.5 * np.array([.16, .13, .20]))  # weed and slime above the boot top
    def rows():  # heights as functions of t
        out = [lambda t: h.foot, lambda t: h.boot]
        base = h.low
        for k in range(1, m + 1):
            out.append(lambda t, k=k: h.boot + (float(base(t)) - h.boot) * k / m)
        return out
    lower = rows()
    upper = [lambda t, k=k, j=max(1, m // 3): float(h.low(t)) + (float(h.sheer(t)) - float(h.low(t))) * k / j for k in range(max(1, m // 3) + 1)] if h.step is not None else []
    boot = blend(black, "#3c4038", .25)
    for s in (-1, 1):
        for band, Y in (("low", lower), ("high", upper)):
            keep = T if band == "low" else T[T >= at_step - 1e-9] if at_step is not None else []
            if not Y or not len(keep):
                continue
            G = np.array([[h.point(t, f(t)) * (1, 1, s) for t in keep] for f in Y])
            Nn = np.cross(np.gradient(G, axis=1), np.gradient(G, axis=0))
            Nn /= np.maximum(np.linalg.norm(Nn, axis=2), 1e-9)[..., None]
            Nn *= np.sign(Nn[len(Nn) // 2, Nn.shape[1] // 2, 2]) * s
            if near:  # plate hammered over frames is never quite flat
                X = G[..., 0]
                Nn[..., 0] += .016 * np.sin(X * TAU / 2.45 + np.arange(len(G))[:, None] * 1.7) * (np.abs(Nn[..., 2]) > .5)
                Nn[..., 1] += .012 * np.sin(X * TAU / 6.1 + np.arange(len(G))[:, None] * 2.3)
                Nn /= np.linalg.norm(Nn, axis=2)[..., None]
            u = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(G[len(G) // 2], axis=0), axis=1))])
            tint = stained(G, s) if near else np.ones((*G.shape[:2], 3))
            for i in range(len(G) - 1):
                own = boot if band == "low" and i == 0 else None
                for j in range(len(keep) - 1):
                    q = ([i, i, i + 1, i + 1], [j, j + 1, j + 1, j])
                    S.put(G[q], Nn[q].sum(0), own, N=Nn[q], uv=np.column_stack([u[[j, j + 1, j + 1, j]], G[q][:, 1]]), tint=None if own else tint[q])
            if near:
                _laps(S, h, G, Nn, band, s)
    # decks
    hi = [t for t in T if at_step is None or t >= at_step - 1e-9][:: 1 if near else 2]
    lo = [t for t in T if at_step is not None and t <= at_step + 1e-9]
    for ts, f in ((hi, h.sheer), (lo, h.low)):
        if len(ts) < 2:
            continue
        E = np.array([h.point(t, float(f(t))) for t in ts])
        _planks(S, E, deck, near and planks)
    if at_step is not None:  # the step from the forecastle down to the quarterdeck
        a, b = h.point(at_step, float(h.low(at_step))), h.point(at_step, float(h.sheer(at_step)))
        S.put([a, b, b * (1, 1, -1), a * (1, 1, -1)], (-1, 0, 0))
    if near and ports:
        _side(S, h)


def _laps(S: Ship, h: Hull, G, N, band, s) -> None:
    """The edges of the strakes, and the butts where one plate ends and the next begins."""
    for i in range(1 if band == "low" else 0, len(G) - (1 if band == "low" else 0)):
        if band == "low" and i < 2:
            continue
        for j in range(4, G.shape[1] - 7, 2):
            j2 = min(j + 2, G.shape[1] - 1)
            p, q, a, b = G[i, j], G[i, j2], N[i, j], N[i, j2]
            c = blend(S.paint.at(*((p + q) / 2)), DARK, .22)
            S.put([p + a * .02, q + b * .02, q + b * .02 + (0, .022, 0), p + a * .02 + (0, .022, 0)], a + b, c)
    for i in range(1 if band == "low" else 0, len(G) - 1):
        first = 6 + (i * 5) % 11
        for j in range(first, G.shape[1] - 10, 11):
            p, q, a, b = G[i, j], G[i + 1, j], N[i, j], N[i + 1, j]
            c = blend(S.paint.at(*((p + q) / 2)), DARK, .20)
            S.put([p + a * .012, p + a * .012 + (.02, 0, 0), q + b * .012 + (.02, 0, 0), q + b * .012], a + b, c)


def _planks(S: Ship, E, colour, fine) -> None:
    """A deck between the ship's two sides: planks laid fore and aft, inside a waterway of painted steel."""
    edge = blend(S.paint.plain, STEEL_DECK, .7)
    plan = shapely.Polygon([(x, z) for x, _, z in E] + [(x, -z) for x, _, z in E[::-1]])
    height = lambda x: float(np.interp(x, E[:, 0], E[:, 1]))
    if not fine:
        for a, b in zip(E, E[1:]):
            S.put([a, b, b * (1, 1, -1), a * (1, 1, -1)], (0, 1, 0), colour, K.WOOD)
        return
    for a, b in zip(E, E[1:]):
        S.put([a, b, b * (1, 1, -1), a * (1, 1, -1)], (0, 1, 0), edge)
    inner = plan.buffer(-.55)
    if inner.is_empty:
        return
    ready, wide, long = shapely.prepared.prep(inner), .24, 7.3
    x0, z0, x1, z1 = inner.bounds
    for k in range(int((z1 - z0) / wide) + 1):
        z = z0 + k * wide
        x = x0 - (k * 2.9) % long
        while x < x1:
            g = shapely.box(x, z + .004, x + long - .006, z + wide - .004)
            if ready.intersects(g):
                hue = blend(colour, ("#6f624f", "#c2b9a6")[int(S.rng.random() < .55)], float(S.rng.uniform(0, .34)))
                q = g if ready.covers(g) else g.intersection(inner)
                for r in getattr(q, "geoms", [q]):
                    if r.geom_type == "Polygon" and r.area > .02:
                        c = np.asarray(r.convex_hull.exterior.coords)[:-1]
                        cut = np.linspace(c[:, 0].min(), c[:, 0].max(), 1 + max(1, math.ceil(np.ptp(c[:, 0]) / 7.4)))
                        S.put([(a, height(a) + .012, b) for a, b in c], (0, 1, 0), hue, K.WOOD) if len(cut) == 2 and _flat(c, height) else [S.put([(c[0][0], height(c[0][0]) + .012, c[0][1]), *[(a, height(a) + .012, b) for a, b in c[i:i + 2]]], (0, 1, 0), hue, K.WOOD) for i in range(1, len(c) - 1)]
            x += long


def _flat(c, height) -> bool:
    x = c[:, 0]
    a, b = x.min(), x.max()
    return max(abs(height(v) - (height(a) + (height(b) - height(a)) * (v - a) / max(b - a, 1e-6))) for v in x) < .004


def _side(S: Ship, h: Hull) -> None:
    """What is on a ship's side: ports, scuppers and what has run from them, draught marks, anchors and the pipes they hang from, the edge of the deck."""
    where = h.where
    L = h.L
    for s in (-1, 1):
        for a, b, down, step in ((.045, .27, 1.55, 2.6), (.66, .93, 1.75, 2.6), (.70, .915, 4.1, 2.9), (.06, .25, 3.35, 3.4), (.335, .66, 1.75, 4.9)):  # rows of them where men lived, fewer along the engine rooms
            x = a * L
            while x < b * L:
                y = h.deck_at(x) - down
                if y > h.boot + .7 and S.rng.random() < .86:
                    c, n = where(x, y, s)
                    S.port(c, n, .165)
                x += step * (1 if S.rng.random() < .8 else 2)
        for x in np.arange(.04, .96, .034) * L + S.rng.uniform(-1, 1):  # scuppers and discharges, with a lip under each
            y = h.deck_at(x) - S.rng.choice([.45, 2.7, 3.6])
            if y < h.boot + .4:
                continue
            c, n = where(x, y, s)
            hue = S.paint.at(*c)
            S.disc(c, n, .10, DARK, 8, .02)
            l = float(S.rng.uniform(1.0, 2.6))
            l = min(l, y - h.boot - .1)
            foot, m = where(x, y - l, s)
            f = np.array([1.0, 0, 0])
            stain = blend(hue, RUST if S.rng.random() < .55 else SALT, float(S.rng.uniform(.25, .5)))
            for e in (-1, 1):  # paling to its two sides and downwards
                o = len(S.H.P)
                S.put([c + n * .016 - (0, .08, 0), c + n * .016 + f * e * .11 - (0, .10, 0), foot + m * .016 + f * e * .05, foot + m * .016], n, stain)
                P0 = np.array([S.at(c + n * .016 - (0, .08, 0))])
                for i in range(o, len(S.H.P)):
                    if np.linalg.norm(np.array(S.H.P[i]) - P0[0]) > .05:
                        S.H.C[i] = hue
        top = [t for t in np.linspace(.004, .996, 74)]
        for a, b in zip(top, top[1:]):  # a rounded edge to the deck, and stanchions with their wires
            xa, xb = a * L, b * L
            if h.step is not None and xa < h.step <= xb:
                xb = h.step - .05
            ya, yb = h.deck_at(xa), h.deck_at(xb)
            p, q = np.array([xa, ya, h.edge(xa) * s]), np.array([xb, yb, h.edge(xb) * s])
            S.bar(p, q, .12, .10, K.BAR)
            i = np.array([0, 0, -.12 * s])
            S.rail([p + i, q + i], 1.08, S.paint.at((xa + xb) / 2, min(ya, yb) - .4, s), fine=True)
        for x in (.035 * L, .955 * L):  # draught marks: figures as tall as the space between them
            for k in range(5):
                y = h.boot + .25 + k * .55
                c, n = where(x if x < L / 2 else x - h.rake * (1 - (y / h.deck_at(x)) ** .85) * .9, y, s)
                _figure(S, c + n * .016, n, 14 + k, .2, WHITE)
        # the anchor in its hawse, with the plate that takes the chafe
        x = .945 * L
        y = h.deck_at(x) - 2.0
        c, n = where(x, y, s)
        S.disc(c, n, .62, blend(S.paint.at(*c), DARK, .35), 14, .03)
        S.disc(c, n, .36, "#0d0e0f", 12, .05)
        a = np.array([1.0, 0, 0]) - n * n[0]
        a = _unit(a)
        v = _unit(np.cross(n, a))
        v = v if v[1] > 0 else -v
        o = c + n * .22 - v * .55
        iron = "#2a2c2e"
        S.bar(c + n * .12, o - v * .95, .24, .22, K.BAR, iron)
        S.bar(o - v * .95 - a * .55, o - v * .95 + a * .55, .36, .42, K.BAR, iron)
        for e in (-1, 1):
            S.tube([o - v * .95 + a * e * .62, o - v * .45 + a * e * .74, o + v * .28 + a * e * .60], [.19, .16, .03], 7, iron)
        foot, m = where(x - .15, y - 3.6, s)
        hue = S.paint.at(*c)
        for e in (-1, 1):
            k = len(S.H.P)
            S.put([c - v * 1.4 + n * .018, c - v * 1.4 + a * e * .5 + n * .018, foot + a * e * .16 + m * .018, foot + m * .018], n, blend(hue, RUST, .42))
            for i in range(k, len(S.H.P)):
                if np.linalg.norm(np.array(S.H.P[i]) - S.at(c - v * 1.4 + n * .018)) > .05:
                    S.H.C[i] = hue


STROKES = {"0": "0010 1012 1202 0200", "1": "1012", "2": "0212 1211 1101 0100 0010", "3": "0212 1211 1101 1110 0010", "4": "0201 0111 1012", "5": "1202 0201 0111 1110 1000", "6": "1202 0200 0010 1011 1101", "7": "0212 1210",
           "8": "0010 1012 1202 0200 0111", "9": "0010 1012 1202 0201 0111", "B": "0002 0212 1211 0111 1110 1000", "E": "0002 0212 0111 0010", "L": "0200 0010", "F": "0002 0212 0111", "A": "0002 0212 1210 0111", "S": "1202 0201 0111 1110 1000", "T": "0212 h"}


def _figure(S: Ship, c, n, words, h: float, colour: str) -> None:
    """Figures or letters painted on, in straight strokes, `c` the foot of the first as one reads."""
    a = _unit(np.cross((0, 1.0, 0), n))
    b = _unit(np.cross(n, a))
    w, t = h * .5, h * .085
    for i, d in enumerate(str(words)):
        o = np.asarray(c, float) + a * (i * h * .82)
        for q in STROKES.get(d, "").split():
            x0, y0, x1, y1 = (.5, 0, .5, 2) if q == "h" else map(float, q)
            p = [(min(x0, x1) * w - t, min(y0, y1) * h / 2 - t), (max(x0, x1) * w + t, min(y0, y1) * h / 2 - t), (max(x0, x1) * w + t, max(y0, y1) * h / 2 + t), (min(x0, x1) * w - t, max(y0, y1) * h / 2 + t)]
            S.put([o + a * u + b * v for u, v in p], n, colour)


# -------------------------------------------------------------------------------------------------- what stands on it

def _bowed(x0, x1, w, front=.45, back=0.0, sides=3):
    """A deckhouse's outline: straight sides, a front that is rounded off and perhaps a back that is too."""
    out = []
    n = sides
    for s in (1, -1):
        arc = [(x1 - front * w * (1 - math.sin(t)), w * (1 - .5 * math.sin(t) ** 2)) for t in np.linspace(0, math.pi / 2, n + 1)]
        side = [(x0, w - back * w)] + ([(x0 + back * w, w)] if back else []) + arc
        out += [(x, z * s) for x, z in (side if s > 0 else side[::-1])]
    return out


def _forecastle(S: Ship, h: Hull, bow: float, first: float) -> None:
    """Capstans, cables, breakwater, bollards and hatches before the first turret."""
    y = lambda x: h.deck_at(x)
    L = h.L
    S.flag((L - .9, y(L - 1) + .1, 0), 6.0, 2.6, "jack" if bow > 0 else "stars", .02)
    if not S.near:
        return
    for s in (-1, 1):
        x0, x1 = first + (L - first) * .30, .945 * L
        S.lathe((x0, s * 1.5), [(.62, y(x0)), (.62, y(x0) + .1), (.36, y(x0) + .2), (.33, y(x0) + .8), (.50, y(x0) + .95), (.46, y(x0) + 1.12), (0, y(x0) + 1.2)], 14, "#3a3f43")
        end = np.array([x1, y(x1) + .08, s * max(h.edge(x1) - .5, .4)])
        a = np.array([x0, y(x0) + .22, s * 1.5])
        for k in range(26):  # the cable, link by link: flat ones and upright ones
            p, q = a + (end - a) * k / 26, a + (end - a) * (k + 1.15) / 26
            p[1], q[1] = y(p[0]) + .10, y(q[0]) + .10
            S.bar(p, q, *((.24, .07) if k % 2 else (.07, .20)), K.BAR, "#33302c")
        S.lathe((x1, end[2]), [(.42, y(x1)), (.42, y(x1) + .16), (.3, y(x1) + .2), (.28, y(x1) + .02), (0, y(x1) + .02)], 12, DARK)
        for f in (.18, .52, .80):
            x = first + (L - first) * f
            if h.edge(x) > 1.6:
                S.bollard(x, y(x), s * (h.edge(x) - .85))
        w = h.edge(first + 7.5) * .86  # the breakwater, a low V that throws green water off
        p, q = np.array([first + 9.5, y(first + 9.5), 0]), np.array([first + 6.4, y(first + 6.4), s * w])
        S.leaf([p, q, q + (.3, .95, 0), p + (.3, .95, 0)], np.cross(q - p, (.3, .95, 0)), thick=.05)
        for t in np.linspace(.1, .95, 6):
            m = p + (q - p) * t
            S.leaf([m - (.05, 0, 0), m - (.75, 0, 0), m + (.2, .85, 0)], (0, 0, 1))
    for f, z in ((.42, -.1), (.60, .3), (.72, -.3)):
        x = first + (L - first) * f
        S.box((x, y(x), z), (.65, .42, .55), None, None)
        S.mushroom(x - 1.6, y(x), z + 1.1, .26, .75)
        S.mushroom(x + 1.3, y(x), z - 1.0, .22, .6)
    S.reel(first + (L - first) * .24, y(first + (L - first) * .24), -.2 + h.edge(first + (L - first) * .24) * .55)


def _quarterdeck(S: Ship, h: Hull, x1: float, flag: str) -> None:
    S.flag((.7, h.deck_at(.7) + .05, 0), 6.0, 4.6, flag, .22)
    if not S.near:
        return
    y = lambda x: h.deck_at(x)
    for s in (-1, 1):
        for x in (5.0, 13.0, x1 * .82):
            S.bollard(x, y(x), s * (h.edge(x) - .9))
        S.reel(x1 * .5, y(x1 * .5), s * h.edge(x1 * .5) * .5, .4, .9)
        for x in np.linspace(8, x1 * .9, 4):
            S.mushroom(x, y(x), s * h.edge(x) * float(S.rng.uniform(.25, .6)), float(S.rng.uniform(.2, .32)), float(S.rng.uniform(.5, .95)))
    for x in (6.5, x1 * .42, x1 * .68):
        S.box((x, y(x), 0), (.9, .5, .7), None, None)
        S.box((x, y(x) + .5, 0), (.98, .07, .78), None, None)
    S.lathe((3.8, 0), [(.5, y(3.8)), (.32, y(3.8) + .15), (.3, y(3.8) + .7), (.45, y(3.8) + .85), (0, y(3.8) + 1.0)], 12, "#3a3f43")


def _clutter(S: Ship, x0, x1, z0, z1, y, n) -> None:
    """What lies about on a deck: lockers, ventilators, reels."""
    if not S.near:
        return
    for _ in range(n):
        x, z, k = float(S.rng.uniform(x0, x1)), float(S.rng.uniform(z0, z1)), S.rng.random()
        if k < .4:
            S.locker(x, y, z, float(S.rng.uniform(.9, 2.2)), float(S.rng.uniform(.6, 1.15)), float(S.rng.uniform(.5, .8)))
        elif k < .75:
            S.mushroom(x, y, z, float(S.rng.uniform(.18, .34)), float(S.rng.uniform(.5, 1.2)))
        elif k < .88:
            S.cowl(x, y, z, .28, float(S.rng.uniform(1.3, 1.9)), float(S.rng.choice([0, .4, -.4, math.pi])))
        else:
            S.reel(x, y, z, .35, .8)


def _brow(S: Ship, h: Hull, x: float, side: int, out: float, y1: float) -> None:
    """The gangway: a trussed footbridge from the deck to whatever she lies against."""
    y0 = h.deck_at(x) + .15
    a, b = np.array([x, y0, side * (h.edge(x) - .4)]), np.array([x, y1, side * out])
    k = max(3, round(abs(b[2] - a[2]) / 1.8))
    w, f = 1.15, "#d3d6d4"
    P = lambda t, u, v=0.0: a + (b - a) * t + np.array([u, v, 0])
    S.put([P(0, -w), P(1, -w), P(1, w), P(0, w)], (0, 1, 0), "#6e6f6c")
    S.put([P(0, -w, -.12), P(1, -w, -.12), P(1, w, -.12), P(0, w, -.12)], (0, -1, 0), f)
    for s in (-1, 1):
        for v, t in ((0.0, .16), (1.15, .09)):
            S.bar(P(0, s * w, v), P(1, s * w, v), .10, t, K.BAR, f)
        if S.near:
            for i in range(k + 1):
                S.bar(P(i / k, s * w), P(i / k, s * w, 1.15), .06, .06, K.BAR, f)
                if i < k:
                    S.bar(P(i / k, s * w, 1.15 * (i % 2)), P((i + 1) / k, s * w, 1.15 * (1 - i % 2)), .045, None, K.ROD, f)
            S.bar(P(0, s * w, .6), P(1, s * w, .6), .03, None, K.ROD, f)


def _dolphin(S: Ship, x: float, z: float, l=6.4, w=5.6, top=6.6) -> None:
    """A stage of black piles in the river, braced, for a ship to lie against."""
    tar = "#2a2724"
    legs = [(x + l / 2 * a, z + w / 2 * b) for a in (-1, -.33, .33, 1) for b in (-1, 1)]
    for a, b in legs:
        S.bar((a, -4.0, b), (a, top, b), .42, .42, K.BAR, tar)
    for v in (1.4, 3.9, top) if S.near else ():
        for b in (-1, 1):
            S.bar((x - l / 2 - .3, v, z + b * (w / 2 + .3)), (x + l / 2 + .3, v, z + b * (w / 2 + .3)), .2, .36, K.BAR, tar)
        for a in (-1, -.33, .33, 1):
            S.bar((x + a * l / 2, v, z - w / 2 - .3), (x + a * l / 2, v, z + w / 2 + .3), .2, .36, K.BAR, tar)
    for b in (-1, 1):
        for a, c in ((-1, 1), (1, -1)) if S.near else ():
            S.bar((x + a * l / 2, 1.4, z + b * (w / 2 + .42)), (x + c * l / 2, top - .3, z + b * (w / 2 + .42)), .14, .3, K.BAR, tar)
    for k in range(int(w / .3) if S.near else 0):
        S.bar((x - l / 2 - .3, top + .22, z - w / 2 + .15 + k * .3), (x + l / 2 + .3, top + .22, z - w / 2 + .15 + k * .3), .27, .07, K.PLANK, "#5b5348")


def belfast(S: Ship, h: Hull) -> None:
    """HMS Belfast as she lies above Tower Bridge. Distances from her stern after the open map's outline of each part; decks, guns and masts after photographs."""
    f = h.L / 187.0
    X = lambda v: v * f
    y = h.deck_at
    near, W = S.near, STEEL_DECK
    # guns: those forward stand raised, as they have for years, laid on the first motorway services out of London
    steel = "#59636a"
    S.turret(X(157.3), y(X(157)) + .85, 0, False, up=.74, barbette=1.4, steel=steel)
    S.turret(X(147.3), 12.0, 0, False, up=.80, barbette=1.3, steel=steel)
    S.turret(X(42.6), 8.85, 0, True, up=.38, barbette=1.3, steel=steel)
    S.turret(X(32.6), y(X(32)) + .85, 0, True, up=.30, barbette=1.4, steel=steel)
    # the deckhouse under B turret and the bridge that rises behind it, a floor at a time, with two rows of windows round its front
    S.house(_bowed(X(116), X(152.6), 7.4, 1.0, 0, 6), y(X(134)) - .15, 11.0, None, [9.7], None, 2)
    S.house(_bowed(X(117.4), X(141.6), 7.1, .62, 0, 6), 11.0, 13.7, None, None, None, 1)
    S.house(_bowed(X(118.2), X(141.2), 6.7, .66, 0, 6), 13.7, 16.4, None, None, (14.75, 15.55, X(131)), 1)
    S.house(_bowed(X(119.4), X(140.4), 6.0, .66, 0, 6), 16.4, 19.3, None, None, (17.55, 18.35, X(128)), 1)
    S.house(_bowed(X(120.2), X(138.6), 5.0, .6, 0, 5), 19.3, 20.6, None, [], None, 0)
    S.house(_bowed(X(125.4), X(134.6), 2.7, .5, 0, 3), 20.6, 22.4, None, [], None, 0)
    S.lathe((X(130.0), 0), [(1.7, 22.4), (1.55, 23.0)], 18 if near else 7)
    S.director(X(130.0), 23.6, 0, 2.1, 2.5, 3.3)
    S.array(X(130.2), 27.0, 0)
    for s in (-1, 1):
        S.lathe((X(117.6), s * 6.4), [(1.0, 11.0), (.95, 17.0)], 14 if near else 5)
        S.hood(X(117.6), 17.0, s * 6.4)
        S.lathe((X(56.0), s * 4.4), [(.9, 10.4), (.85, 13.6)], 12 if near else 5)
        S.hood(X(56.0), 13.6, s * 4.4, 1.25, 1.4)
        for x, v, z in ((136.6, 11.0, 7.6), (124.6, 13.7, 7.5), (107.5, 10.6, 5.6)):  # Bofors in their tubs
            S.lathe((X(x), s * z), [(.5, v - 1.0), (1.8, v - .12), (1.95, v), (0, v + .001)], 18 if near else 6)
            S.tub(X(x), v, s * z)
            S.bofors(X(x), v, s * z, s * .9, .45)
    pale = "#b9bfc0"
    S.mast(X(118.6), 16.4 if near else 19.3, 40.0, 47.5, 3.1, ((-1.05, 17.5), (-.12, 15.0), (.55, 3.4)), ((.14, "cheese"), (-.55, "bracket"), (-.95, "lantern")), pale, (22.5, 33.5))
    # the waist: hangars, boats and their crane, the two funnels out of their casings, the 4-inch gun deck
    S.house([(X(100.5), 5.9), (X(116.2), 5.9), (X(116.2), -5.9), (X(100.5), -5.9)], y(X(108)) - .1, 10.6, W, None, None, 2)
    S.house([(X(61.5), 5.6), (X(100.6), 6.1), (X(100.6), -6.1), (X(61.5), -5.6)], y(X(80)) - .1, 10.4, W, None, None, 4)
    S.house([(X(91.2), 3.4), (X(101.8), 3.4), (X(101.8), -3.4), (X(91.2), -3.4)], 10.4, 12.3, W, [], None, 1)
    S.house([(X(64.6), 3.2), (X(75.0), 3.2), (X(75.0), -3.2), (X(64.6), -3.2)], 10.4, 12.3, W, [], None, 1)
    ash = "#6f7679"
    S.funnel(X(96.8), 12.3, 24.7, 6.1, 4.4, .10, .7, black=ash)
    S.funnel(X(70.2), 12.3, 24.3, 6.1, 4.4, .10, .7, black=ash)
    S.mast(X(80.4), 10.4, 33.5, 43.0, 3.2, ((-.02, 15.5), (.62, 6.4)), ((.62, "lantern"),), pale, (21.5, 31.0))
    for s in (-1, 1):
        for x in (89.0, 78.2):
            S.lathe((X(x), s * 6.5), [(1.2, 9.3), (2.35, 10.28), (2.45, 10.4), (0, 10.41)], 20 if near else 6)
            S.mount(X(x), 10.42, s * 6.5, s * (.22 if x > 80 else math.pi - .3))
            if near:
                S.rail([(X(x) + math.cos(t) * 2.35, 10.4, s * (6.5 + math.sin(t) * 2.35)) for t in np.linspace(.15, math.pi - .15, 8)], .95)
        S.boat(X(111.3), 9.3, s * 9.0, 9.6, 2.8, 1.5, True, s)
        S.boat(X(65.6), 9.0, s * 9.4, 8.2, 2.3, 1.2, False, s)
        S.boat(X(107.0), 11.0, s * 2.4, 10.4, 2.9, 1.6, s > 0, s, False)
        for x, v, z in ((104.0, 9.2, 5.9), (72.5, 9.0, 5.75), (84.0, 9.1, 5.95), (124.0, 9.6, 7.3), (128.0, 14.9, 5.6), (52.0, 8.2, 5.4)):
            S.raft((X(x), v, s * z), (0, 0, s))
    S.crane(X(114.6), 10.6, -3.6, 13.5, math.pi, .30, 6.0)
    # aft: control position, director, the deckhouse under X turret
    S.house(_bowed(X(47.5), X(62.5), 5.6, .1, .25), y(X(55)) - .1, 10.4, W, [6.9, 9.3], None, 2)
    S.house(_bowed(X(48.5), X(60.0), 3.7, .2, .3), 10.4, 12.9, W, None, None, 1)
    S.lathe((X(52.4), 0), [(1.7, 12.9), (1.55, 13.6)], 16 if near else 6)
    S.director(X(52.4), 14.3, 0, 2.1, 2.4, 3.3, False, math.pi)
    S.array(X(52.2), 17.6, 0)
    S.house(_bowed(X(37.8), X(48.2), 5.0, .1, .9), y(X(42)) - .1, 7.6, W, [6.7], None, 1)
    _forecastle(S, h, 1, X(161))
    _quarterdeck(S, h, X(26), "ensign")
    if near:
        for s in (-1, 1):
            S.stair((X(58.6), y(X(58)), s * 7.4), (X(61.3), y(X(63)), s * 7.4))
            S.stair((X(101.5), y(X(101)), s * 6.9), (X(104.4), 10.6, s * 6.3))
            S.stair((X(116.6), 11.0, s * 6.3), (X(118.4), 13.6, s * 6.3))
            S.stair((X(117.0), 13.6, s * 4.4), (X(119.0), 16.2, s * 4.4))
            S.ladder((X(137.6), 11.0, s * 5.6), 5.0, (.3, 0, s))
            S.cowl(X(103.2), y(X(103)), s * 7.4, .42, 2.3, 0)
            S.cowl(X(87.0), y(X(87)), s * 8.3, .36, 1.9, 0)
            S.cowl(X(66.6), 10.4, s * 4.6, .4, 2.2, math.pi)
            S.locker(X(94.0), 10.4, s * 4.9, 2.4, .95, .8)
            S.locker(X(84.0), 10.4, s * 5.0, 2.8, 1.0, .8)
            for k in range(5):  # signal lamps and lookouts' sights
                S.lathe((X(121 + k * 3.4), s * 4.75), [(.05, 18.9), (.05, 20.0), (.16, 20.05), (.16, 20.35), (0, 20.4)], 7)
        _clutter(S, X(61), X(116), 7.0, 8.2, y(X(80)), 9)
        _clutter(S, X(61), X(116), -8.2, -7.0, y(X(80)), 9)
        _clutter(S, X(50), X(60), 6.4, 7.6, y(X(55)), 3)
        _clutter(S, X(118), X(148), 7.7, 8.2, y(X(130)), 4)
        _clutter(S, X(62), X(100), -1.4, 1.4, 10.4, 3)
        F, M = (X(118.6) - .15, 41.5, 0), (X(80.4) - .15, 38.0, 0)  # stays and aerials from mast to mast and down to the two ends
        S.rope(F, M, .03, .8)
        for s in (-1, 1):
            S.rope((X(118.6), 32.1, s * 7.4), (X(80.4), 33.3, s * 6.6), .022, .9)
            S.rope((X(118.6), 32.1, s * 4.4), (X(80.4), 33.3, s * 4.0), .022, .9)
            S.rope((X(80.4), 33.0, s * .5), (X(50.0), 13.4, s * 2.6), .025, .4)
            S.rope((X(118.6), 38.5, s * .5), (X(105.5), 10.8, s * 5.4), .035)
            S.rope((X(80.4), 32.5, s * .5), (X(72.5), 10.6, s * 5.2), .035)
        S.rope(F, (X(184), y(X(184)) + 1.2, 0), .03, 1.0)
        S.rope(M, (X(4), y(X(4)) + 3.6, 0), .03, 1.6)
    # her name on either quarter, and the cables she lies to
    for s in (-1, 1):
        for k, c in enumerate("BELFAST"):
            q, n = h.where(X(11.0) + s * .56 * (k - 3), 4.5, s)
            _figure(S, q + n * .04, n, c, .60, "#a5303a")
        S.chain((X(184.2), y(X(184)) - .5, s * 1.5), (X(193 if s > 0 else 190), -.4, s * 13), .25, .5)
        S.chain((X(178.0), y(X(178)) - .6, s * (h.edge(X(178)) + .1)), (X(186), -.4, s * 17), .23, .5)
        S.chain((X(3.0), y(3) + .2, s * (h.edge(3.0) + .05)), (X(-9), -.4, s * 9), .25, .4)
        S.chain((X(24.0), y(24) + .2, s * (h.edge(X(24.0)) + .05)), (X(16 if s > 0 else 30), -.4, s * 17.0), .23, .4)
    _brow(S, h, X(15.0), -1, 24.0, .75)  # down to the footbridge from the south bank, which the map has
    for x in (66.6, 134.8):  # and the two timber dolphins that hold her off it
        _dolphin(S, X(x), -14.3)


def gunship(S: Ship, h: Hull, sort: str, stars: bool) -> None:
    """A cruiser, a destroyer or a battleship that nobody has told more of: two turrets before the bridge and one or two behind, funnels between."""
    L, y, near = h.L, h.deck_at, S.near
    big = {"destroyer": 0, "cruiser": 1, "battleship": 2}[sort]
    k = {0: L / 115, 1: L / 187, 2: L / 230}[big]
    b = h.B / 2
    guns, (long, wide, high, bore, run) = [(1 if stars else 2, (4.6, 3.4, 2.5, .075, 4.0)), (3, (8.0, 7.2, 2.5, .10, 6.6)), (3 if L > 185 else 2, (15.0, 11.5, 3.4, .24, 13.5))][big]
    s_ = max(min(k, 1.25), .75)
    long, wide, high, run = (v * s_ for v in (long, wide, high, run))
    A, B = .83 * L, .83 * L - long * 1.30 - (1.5 if big else 1.0)
    up = high + .35
    floor = lambda x: y(x)
    under = lambda a, b: min(y(a), y(b)) - .15
    S.turret(A, floor(A) + .3 + .4 * big, 0, False, guns, long, wide, high, bore, run, barbette=.6 + .5 * big, ears=big == 2)
    S.turret(B, floor(B) + up + .3 + .3 * big, 0, False, guns, long, wide, high, bore, run, barbette=up + .5 * big, ears=big == 2)
    front = B - long * .62
    tall = [2.5, 2.6, 3.3][big]
    at, w = front, b * (.66 if big < 2 else .60)
    deep = [.12, .11, .15][big] * L
    base = floor(at - deep / 2)
    S.house(_bowed(at - deep * 1.05, B + long * .3, min(w, h.edge(B) - 1.2), .8, 0, 4), under(at - deep * 1.05, B), base + tall, None, None, None, 1)
    v = base + tall
    for i in range([2, 3, 5][big]):
        q = _bowed(at - deep * (1 - .12 * i), at - .8 * i * (big > 0), w * (.86 - (.10 if big < 2 else .13) * i), .6, 0, 4)
        top = i == [1, 2, 4][big]
        S.house(q, v, v + tall, None, None, (v + tall - 1.35, v + tall - .45, at - deep * .5) if top else None, 1)
        v += tall
    S.lathe((at - deep * .38, 0), [(1.2 * s_, v), (1.0 * s_, v + 1.4 + big)], 16 if near else 6)
    S.director(at - deep * .38, v + 2.2 + big, 0, 1.3 + .35 * big, 1.6 + .2 * big, 2.0 + 1.0 * big)
    mast = at - deep * .92
    top = v + [11, 15, 16][big] * min(k, 1.1)
    S.mast(mast, base + tall, v + (top - v) * .45, top, 1.7 + .5 * big, ((.15, b * 1.1), (.6, b * .6)), ((.30, "bedstead" if stars else "cheese"), (.62, "lantern")))
    # funnels, with the deckhouse they stand in
    many = 2 if L > 105 else 1
    f0, f1 = mast - 1.5, .36 * L
    S.house([(f1 - 4, b * .55), (f0, b * .55), (f0, -b * .55), (f1 - 4, -b * .55)], under(f1 - 4, f0), base + tall, None, None, None, 3)
    spots = [f0 - (f0 - f1) * t for t in ((.22, .72) if many == 2 else (.45,))]
    fl, fw = (4.2, 3.0) if big == 0 else (6.0, 4.4) if big == 1 else (8.0, 6.0)
    ft = base + tall + [8.0, 11.5, 17.0][big] * min(k, 1.1)
    for x in spots:
        S.funnel(x, base + tall, ft, fl * s_, fw * s_, .10 if big < 2 else .05)
    # behind them: the second mast, a director, and the after turrets
    aft = f1 - 5
    Y = .15 * L if big else .13 * L
    X_ = Y + long * 1.30 + (1.5 if big else 1.0)
    two = big < 2
    low = floor(X_)
    if two:
        S.turret(X_, low + up + .3 + .3 * big, 0, True, guns, long, wide, high, bore, run, barbette=up + .4 * big, ears=False)
        S.turret(Y, floor(Y) + .3 + .4 * big, 0, True, guns, long, wide, high, bore, run, barbette=.6 + .5 * big)
        S.house(_bowed(X_ - long * .4, aft + 2.5, b * .5, .1, .3), low - .15, low + up - .1, None, None, None, 2)
    else:
        X_ = .2 * L
        S.turret(X_, floor(X_) + 1.0, 0, True, guns, long, wide, high, bore, run, barbette=1.2, ears=True)
    e0 = X_ + long * .75
    if aft - e0 > 6:
        S.house(_bowed(e0, aft, b * .5, .15, .2), floor(aft) - .15, floor(aft) + tall * 1.9, None, None, None, 2)
        m = (e0 + aft) / 2
        S.lathe((m, 0), [(1.1, floor(aft) + tall * 1.9), (1.0, floor(aft) + tall * 1.9 + 1.1)], 14 if near else 6)
        S.director(m, floor(aft) + tall * 1.9 + 1.9, 0, 1.2 + .3 * big, 1.5, 1.8 + .8 * big, False, math.pi)
    if big:
        S.mast(f1 - 1.5, base + tall, base + tall + (ft - base) * .95, ft + 7, 2.2, ((.2, b * .8),), ())
    # along the sides: guns, boats, rafts
    n = [2, 3, 5][big]
    for s in (-1, 1):
        for i in range(n):
            x = f1 + (f0 - f1) * (i + .6) / n
            if big == 2:
                S.turret(x, base + tall * (.1 + .9 * (i % 2)), s * (b * .72), False, 2, 4.6, 3.6, 2.3, .06, 3.6, .1, s * 1.2, barbette=.3 + tall * (i % 2))
            else:
                S.lathe((x, s * b * .62), [(1.1, base + .4), (1.75, base + tall - .12), (1.9, base + tall), (0, base + tall + .01)], 16 if near else 5)
                S.tub(x, base + tall, s * b * .62, 1.8)
                S.bofors(x, base + tall, s * b * .62, s * 1.1, .3)
            S.raft((x + 3.4, base + 1.5, s * b * .55), (0, 0, s), 2.4, 1.3)
        S.boat(f0 - (f0 - f1) * .47, floor(f0 - (f0 - f1) * .47) + 1.5, s * (b * .93), 7.5 * min(s_, 1), 2.2, 1.2, True, s)
    if near:
        d = floor((f0 + f1) / 2)
        _clutter(S, f1, f0, b * .66, b * .82, d, 5 + 3 * big)
        _clutter(S, f1, f0, -b * .82, -b * .66, d, 5 + 3 * big)
        _clutter(S, at - deep, at, b * .75, b * .85, floor(at - deep / 2), 3)
        S.rope((mast, top - .4, 0), (L * .985, y(L * .985) + 1.0, 0), .03, .8)
        S.rope((mast, top - .4, 0), (f1 - 1.5 if big else 3.0, (ft + 6.5) if big else y(3) + 3, 0), .03, .8)
    _forecastle(S, h, -1 if stars else 1, A + long * .5)
    _quarterdeck(S, h, Y - long * .6 - run * .55, "stars" if stars else "ensign")


def carrier(S: Ship, h: Hull, plan, stars: bool) -> None:
    """A flat deck over everything, as the map draws it, and an island on its starboard side. `plan`: the outline in the ship's own places."""
    L, near = h.L, S.near
    top = 16.5 if L > 220 else 12.5
    deck = "#54595c"
    q = np.asarray(plan.exterior.coords)[:-1]
    S.block(q, top - 1.5, top, None, deck, True)
    under = [(x, z * .82) for x, z in _around(h, .04, .93, lambda x: h.deck_at(x))]
    S.block(under, h.deck_at(L * .5) - .1, top - 1.4, None, None)  # the hangar between the hull and the flight deck
    zmax = lambda x: max([p[1] for p in shapely.get_coordinates(shapely.LineString([(x, -99), (x, 99)]).intersection(plan))] or [h.B / 2])
    zmin = lambda x: min([p[1] for p in shapely.get_coordinates(shapely.LineString([(x, -99), (x, 99)]).intersection(plan))] or [-h.B / 2])
    x0, x1 = L * .44, L * .60
    c = min(zmax(x) for x in np.linspace(x0, x1, 6)) - h.B * .16
    w = h.B * .13
    v = top
    for i, (a, b) in enumerate(((0, 1), (.04, .96), (.14, .90), (.30, .86))):
        r = [(x0 + (x1 - x0) * (b if p else a), c + w * (1 - .1 * i) * s) for p, s in ((0, 1), (1, 1), (1, -1), (0, -1))]
        S.house(r, v, v + 2.8, None, None, (v + 1.45, v + 2.35, x0 + (x1 - x0) * .55) if i == 2 else None, 1)
        v += 2.8
    S.funnel(x0 + (x1 - x0) * .30, v - 2.8, v + 4.5, L * .032, w * 1.5, .06)
    S.mast(x0 + (x1 - x0) * .66, v, v + 7, v + 17, 2.0, ((.2, 7.0), (.6, 4.0)), ((.05, "bedstead"), (.45, "lantern")))
    S.director(x0 + (x1 - x0) * .84, v + .9, c, 1.4, 1.7, 2.2)
    paint = "#d9d9d2"
    y = top + .02
    for t in np.arange(.07, .92, .028):  # the centre line, dashed, and lines along the deck's two edges
        S.put([(L * t, y, -.35), (L * (t + .016), y, -.35), (L * (t + .016), y, .35), (L * t, y, .35)], (0, 1, 0), paint)
        for f, s in ((zmax, -1), (zmin, 1)):
            a, b = f(L * t) + s * 2.2, f(L * (t + .02)) + s * 2.2
            S.put([(L * t, y, a), (L * (t + .02), y, b), (L * (t + .02), y, b + .25), (L * t, y, a + .25)], (0, 1, 0), paint)
    for t, z in ((.20, .0), (.80, .0)):  # lifts
        e, r = L * .028, h.B * .19
        for a, b in (((-e, -r), (e, -r)), ((e, -r), (e, r)), ((e, r), (-e, r)), ((-e, r), (-e, -r))):
            S.bar((L * t + a[0], y, a[1]), (L * t + b[0], y, b[1]), .16, .02, K.BAR, "#2e3133")
    ring = np.asarray(shapely.geometry.polygon.orient(plan.simplify(.3), -1).exterior.coords)
    for a, b in zip(ring, ring[1:]):  # nets, catwalks and gun tubs hang along the edge
        l = float(np.hypot(*(b - a)))
        if l < 3 or not near:
            continue
        n = np.array([-(b - a)[1], (b - a)[0]]) / l
        o = n * 1.5
        S.put([(a[0], top - 1.1, a[1]), (b[0], top - 1.1, b[1]), (b[0] + o[0], top - 1.1, b[1] + o[1]), (a[0] + o[0], top - 1.1, a[1] + o[1])], (0, 1, 0))
        S.put([(a[0], top - 1.25, a[1]), (b[0], top - 1.25, b[1]), (b[0] + o[0], top - 1.1, b[1] + o[1]), (a[0] + o[0], top - 1.1, a[1] + o[1])], (0, -1, 0))
        S.rail([(a[0] + o[0], top - 1.1, a[1] + o[1]), (b[0] + o[0], top - 1.1, b[1] + o[1])], 1.05)
        for t in np.arange(12, l - 8, 34.0):
            m = a + (b - a) * t / l + n * 1.6
            S.tub(m[0], top - 1.1, m[1], 1.9)
            S.bofors(m[0], top - 1.1, m[1], math.atan2(n[1], n[0]), .3)
    S.flag((3, top, 0), 6.0, 5.0, "stars" if stars else "ensign", .22)
    for s in (-1, 1):
        for t in (.3, .5, .7):
            S.boat(L * t, h.deck_at(L * t) + 1.2, s * (h.edge(L * t) + .9), 8.0, 2.4, 1.3, True, s) if near else None


def _around(h: Hull, a: float, b: float, y) -> list:
    X = np.linspace(a * h.L, b * h.L, 24)
    e = [(x, h.half(x, y(x))) for x in X]
    return e + [(x, -z) for x, z in e[::-1]]


def submarine(S: Ship, L: float, B: float, stars: bool) -> None:
    """A round pressure hull mostly under the water, a narrow deck on it, and the fin with its periscopes."""
    near = S.near
    black = S.paint.plain
    r = B / 2
    mid = -r * .42
    n, m = (90, 20) if near else (16, 8)
    T = np.linspace(0, 1, n + 1)
    fat = np.clip(1 - np.abs(np.where(T > .45, (T - .45) / .55, (.45 - T) / .45)) ** 3.2, .0004, 1) ** .62
    a = np.linspace(-.25 * math.pi, 1.25 * math.pi, m + 1)
    G = np.array([[(L * t, mid + math.sin(v) * r * k, math.cos(v) * r * k) for v in a] for t, k in zip(T, fat)])
    N = np.cross(np.gradient(G, axis=1), np.gradient(G, axis=0))
    N /= np.maximum(np.linalg.norm(N, axis=2), 1e-9)[..., None]
    if N[n // 2, m // 2, 1] < 0:
        N = -N
    wet = np.clip((G[..., 1] + .1) / .5, 0, 1)
    S.grid(G, N, black, np.repeat((.45 + .55 * wet)[..., None], 3, 2))
    top = mid + r + .85
    X = np.linspace(.05, .965, 40 if near else 8) * L
    w = lambda x: r * .52 * min(1, (x / L - .02) / .12, (1.005 - x / L) / .16) ** .6
    E = np.array([(x, top + max(0, (x / L - .75)) * 2.4, max(w(x), .15)) for x in X])
    for s in (-1, 1):
        for p, q in zip(E, E[1:]):
            lo = lambda e: np.array([e[0] - max(e[0] / L - .80, 0) ** 2 * 1.6 * L + max(.18 - e[0] / L, 0) ** 2 * 1.2 * L, mid + math.sqrt(max(1 - (e[2] / r) ** 2, .02)) * r * float(np.interp(e[0] / L, T, fat)) - .1, e[2] * 1.12])
            S.put([lo(p) * (1, 1, s), lo(q) * (1, 1, s), q * (1, 1, s), p * (1, 1, s)], (0, .1, s))
            for e, o in ((p, -1), (q, 1)):  # and the two ends
                if e is E[0] or e is E[-1] or np.array_equal(e, E[0]) or np.array_equal(e, E[-1]):
                    S.put([lo(e), e, e * (1, 1, -1), lo(e) * (1, 1, -1)], (o, 0, 0))
    _planks(S, E, "#4a4a47", near)
    if near:
        for s in (-1, 1):
            for x in np.arange(.08, .94, .012) * L:  # limber holes
                e = np.array([x, top - .42, w(x) * 1.05])
                S.put([e * (1, 1, s) + (d, v, s * .05) for d, v in ((-.24, -.12), (.24, -.12), (.24, .12), (-.24, .12))], (0, 0, s), "#070808")
            S.rail([(x, float(np.interp(x, E[:, 0], E[:, 1])), s * (w(x) - .1)) for x in X[1:-1]], 1.0)
    c, l, b = L * .54, L * .105, r * .34  # the fin
    f = [(c - l / 2, b * .3), (c - l * .3, b * .85), (c + l * .2, b), (c + l * .42, b * .7), (c + l / 2, 0)]
    f = f + [(x, -z) for x, z in f[-2::-1]]
    S.block(f, top - .2, top + 4.6, None, None, False)
    S.house(_bowed(c + l * .02, c + l * .40, b * .8, .9, 0, 4), top + 4.6, top + 5.5, None, [], (top + 4.85, top + 5.25, c + l * .2), 0)
    for i, (d, u) in enumerate(((-.05, 4.6), (-.14, 5.6), (-.25, 3.2), (-.36, 2.4))):
        S.tube([(c + l * d, top + 4.5, 0), (c + l * d, top + 4.5 + u, 0)], .11 if i else .16, 9, "#6d7274", (False, True))
    if stars and L > 85:  # a fleet boat of the war has her gun on deck
        S.mount(c + l * .95, top + .1, 0, 0, .08, 1, False, 1.0)
        S.tub(c - l * .75, top + .6, 0, 1.5, .9)
        S.bofors(c - l * .75, top + .6, 0, math.pi, .3)
    S.flag((L * .04, top + .1, 0), 3.0, 2.2, "stars" if stars else "ensign", .15)
    if near:
        for x in (.2, .8):
            for s in (-1, 1):
                S.bollard(L * x, float(np.interp(L * x, E[:, 0], E[:, 1])), s * w(L * x) * .6)
        S.rope((c + l * .3, top + 5.4, 0), (L * .96, top + 1.6, 0), .03, .3)
        S.rope((c - l * .3, top + 5.0, 0), (L * .05, top + 1.4, 0), .03, .3)


def mapped(S: Ship, h: Hull, parts) -> None:
    """What the map has drawn on her part by part. Its outlines are kept for the houses; what stands for a turret, a funnel or a mast becomes one.
    `parts`: from what height, to what, how much of that is its roof, whether it is black, which way it slopes down if it is a gun, and its outline."""
    deck = h.deck_at(h.L / 2)
    guns = [p for p in parts if p[4] is not None]
    rest = [p for p in parts if p[4] is None and p[1] - max(p[0], deck) > .4]
    slim = lambda p: p[5].area < 8 and p[1] - p[0] > 5 or p[5].area < 40 and p[2] > .3 * (p[1] - p[0]) and p[2] > 2
    masts, rest = [p for p in rest if slim(p)], [p for p in rest if not slim(p)]
    middle = lambda p: np.array(p[5].centroid.coords[0])

    def under(at, top, but=None):  # what it stands on
        q = shapely.Point(at)
        return max([p[1] for p in rest if p is not but and p[1] < top - 1.5 and p[5].buffer(.3).covers(q)], default=h.deck_at(float(at[0])))
    while guns:  # barrels that lie side by side are of one mounting, and what they grow out of is its house
        near = [g for g in guns if abs(math.remainder(g[4] - guns[0][4], TAU)) < .4 and np.hypot(*(middle(g) - middle(guns[0]))) < 7.5]
        guns = [g for g in guns if not any(g is q for q in near)]
        c, way = np.mean([middle(g) for g in near], 0), near[0][4]
        f = np.array([math.cos(way), math.sin(way)])
        house = min((p for p in rest if 6 < p[5].area < 420 and -2 < float((c - middle(p)) @ f) < 14), key=lambda p: float(np.hypot(*(middle(p) - c))), default=None)
        if house is None or np.hypot(*(middle(house) - c)) > 14:
            S.mount(float(c[0]), max(near[0][1] - 2.5, h.deck_at(float(c[0]))), float(c[1]), way, .12, min(len(near), 2))
            continue
        rest = [p for p in rest if p is not house]
        q = shapely.get_coordinates(house[5]) - middle(house)
        long, wide = float(np.ptp(q @ f)), float(np.ptp(q @ (-f[1], f[0])))
        high = min(max(wide * .38, 2.2), 4.2)
        foot = under(middle(house), house[1] + .5)
        y = max(house[1] + .6 - high, foot + .3)
        S.turret(*(float(v) for v in (middle(house)[0], y, middle(house)[1])), False, len(near), long, wide, high, wide * .0205, wide * .85, .08, way, max(y - foot, .2) + .2, wide > 9)
    done = []
    for lo, hi, up, dark, _, g in sorted(masts, key=lambda p: -p[5].area):
        c = middle((lo, hi, up, dark, _, g))
        if any(np.hypot(*(c - q)) < 4 for q in done):
            continue
        done.append(c)
        top = max(p[1] for p in masts if np.hypot(*(middle(p) - c)) < 4)
        foot = under(c, top)
        if top - foot < 7:
            S.tube([(c[0], foot, c[1]), (c[0], top, c[1])], .14, 8)
            continue
        n = len(S.H.members)
        first = len(S.H.P)
        S.mast(float(c[0]), foot, foot + (top - foot) * .6, top + 3, min(max(math.sqrt(g.area) * .6, 1.4), 3.2), ((.0, min(h.B * .7, 12)), (.55, 4.5)), ((.35, "lantern"),))
        if abs(c[1]) > .2:  # a mast is made over the middle line and moved to where it stands
            o = S.d * c[1]
            for k in range(first, len(S.H.P)):
                x, v, z = S.H.P[k]
                S.H.P[k] = (x + float(o[0]), v, z + float(o[1]))
            for k in range(n, len(S.H.members)):
                m = list(S.H.members[k])
                m[0], m[2], m[4], m[6] = (float(v) for v in (m[0] + o[0], m[2] + o[1], m[4] + o[0], m[6] + o[1]))
                S.H.members[k] = tuple(m)
    summit = max([p[1] for p in rest if p[5].area > 50], default=0)
    for p in rest:
        lo, hi, up, dark, _, g = p
        x0, z0, x1, z1 = g.bounds
        round_ = len(g.exterior.coords) > 7 and 4 * math.pi * g.area / g.length ** 2 > .74
        foot = under(middle(p), hi, p)
        if g.area < 130 and hi - foot > 1.5 * min(x1 - x0, z1 - z0) and hi - foot > 4.5 and (round_ or dark) and abs((z0 + z1) / 2) < h.B * .2:
            S.funnel((x0 + x1) / 2, foot, hi, max(x1 - x0, 1.5), max(z1 - z0, 1.2), .06, min(1.3, (hi - foot) * .15))
            continue
        q = np.asarray(g.simplify(.12).exterior.coords)[:-1]
        top = hi > summit - .6 and hi - lo > 4
        S.house(q, max(lo, deck - .3) if lo > deck else h.deck_at((x0 + x1) / 2) - .3, hi, None, None, (hi - 1.45, hi - .5, (x0 + x1) / 2) if top else None, 1 if g.area > 30 else 0, rails=g.area > 9)


# -------------------------------------------------------------------------------------------------- which ship, and where

# HMS Belfast's paint, by eye from photographs: Admiralty disruptive camouflage, as she wore it in 1944 and wears it again
LIGHT, SEA, STEEL, DEEP, WARM, MID = "#a0a3a7", "#a1aca7", "#5b6872", "#4c535e", "#68686c", "#828b95"
# its fields, on either side: metres forward from the stern and over the water, one laid over another
STARBOARD = [
    (MID, [(50, 5.7), (57, 5.6), (62, 2.0), (54, 3.4)]), (SEA, [(41, .9), (52, 3.4), (58, .9)]),
    (DEEP, [(60, 8.2), (64.5, 5.2), (69, 1.9), (101, 2.3), (108.5, 4.7), (104, 8.2)]),
    (MID, [(104, 5.0), (111, 3.6), (118, 2.4), (100, 2.2)]),
    (WARM, [(126, 12), (134, 6.6), (138.5, 4.7), (134, 3.2), (106, 2.4), (101, -2), (160, -2), (163, 3), (164, 7), (167, 12)]),
    (LIGHT, [(110, 1.15), (147, 1.15), (146, 1.65), (112, 1.8)]), (LIGHT, [(122, 2.15), (151, 2.2), (150, 2.7), (124, 2.65)]),
    (STEEL, [(155, -2), (158.5, 2), (161, 5), (161, 6.6), (165, 13), (192, 13), (192, -2)]), (LIGHT, [(152.8, 9.4), (164.5, 9.4), (164.5, 14), (142, 14), (142, 11.1), (152.8, 11.1)]),
    (SEA, [(112.5, 8.2), (112.5, 34), (142, 34), (142, 12), (136, 8.2)]), (LIGHT, [(112.5, 8.2), (120, 8.2), (125, 13.6), (119.4, 19.4), (112.5, 19.4)]),
    (DEEP, [(100, 8.0), (112.5, 8.0), (108, 12.4), (101.6, 12.4)]), (DEEP, [(90, 12.2), (103, 12.2), (103, 27), (90, 27)]), (MID, [(76, 7.8), (90, 7.8), (87, 12.4), (74, 12.4)]),
    (DEEP, [(36, 5.45), (61, 5.45), (61, 10.4), (50, 10.4), (46.8, 8), (36, 8)]), (SEA, [(47, 10.4), (63, 10.4), (63, 20), (47, 20)]),
    (SEA, [(36, 8), (41.6, 8), (40.4, 12.6), (36, 12.6)]), (DEEP, [(41.6, 8), (47.5, 8), (47.5, 12.6), (40.4, 12.6)]),
]
PORT = [
    (MID, [(-2, -2), (-2, 6), (57, 6), (66, -2)]), (LIGHT, [(56, 8.4), (64, -2), (100, -2), (104, 8.4)]),
    (WARM, [(100, 3.0), (118, 5.2), (128, 6.2), (136, 4.8), (146, 2.9), (150, 3.5), (143, 6.6), (134, 9.6), (118, 9.6), (104, 8.4)]), (LIGHT, [(100, 9.4), (124, 9.4), (130, 6.4), (112, 5.2)]),
    ("#a5aea8", [(141, -2), (143, 5.0), (150, 7.4), (166, 7.2), (171, 6), (174, 3), (172, -2)]),
    (WARM, [(112, 1.15), (163, 1.15), (160, 1.65), (112, 1.7)]), (MID, [(120, 2.2), (157, 2.25), (154, 2.85), (120, 2.8)]),
    (STEEL, [(171, -2), (173.5, 3), (171, 6), (166, 7.2), (150, 7.5), (139, 8.6), (137, 13), (192, 13), (192, -2)]), (LIGHT, [(152.8, 9.4), (164.5, 9.4), (164.5, 14), (142, 14), (142, 11.1), (152.8, 11.1)]),
    (DEEP, [(112, 8.0), (152.6, 8.0), (152.6, 11), (146, 13.8), (112, 13.8)]), (SEA, [(112, 13.8), (112, 34), (143.6, 34), (143.6, 13.8)]), (LIGHT, [(112, 13.8), (123, 13.8), (119, 19.4), (112, 19.4)]),
    (DEEP, [(143.4, 11), (149, 11), (147, 15.6), (143.4, 15.6)]), (DEEP, [(76, 7.6), (93, 7.6), (90, 10.4), (79, 10.4)]), ("#637c89", [(63, 12.2), (77, 12.2), (77, 26), (63, 26)]),
    (SEA, [(47, 10.4), (63, 10.4), (63, 20), (47, 20)]), (DEEP, [(36, 5.45), (46.8, 5.45), (46.8, 8), (36, 8)]),
]


BEAM = dict(destroyer=8.8, cruiser=8.6, battleship=6.4, carrier=7.4)  # how many times as long as broad on the water


def kind(name: str, long: float, wide: float) -> str | None:
    """The sort of warship by its name and measures; none for one with sails."""
    if BELFAST.search(name):
        return "belfast"
    if SUBMARINE.search(name) and long < 150 and long / wide > 6:
        return "submarine"
    if CARRIER.search(name) and long > 150:
        return "carrier"
    if BATTLESHIP.search(name) and long > 100:
        return "battleship"
    if SAIL.search(name):
        return None
    if long / wide > 9.8 and long < 105 and wide < 9.5:
        return "submarine"
    if long < 45:
        return None
    if long < 162:
        return "destroyer"
    if long > 200 and long / wide < 5.6:
        return "carrier"
    return "battleship" if wide > 27 else "cruiser"


def lie(poly, parts=()) -> tuple[np.ndarray, np.ndarray, float, float]:
    """Where the middle of her stern is, which way she points, her length and her breadth."""
    q = np.asarray(shapely.minimum_rotated_rectangle(poly).exterior.coords)[:3]
    a, b = q[1] - q[0], q[2] - q[1]
    a = a if np.hypot(*a) > np.hypot(*b) else b
    a = a / np.hypot(*a)
    ring = np.asarray(poly.exterior.coords)[:, :2]

    def across(o, a, t):
        d = np.array([-a[1], a[0]])
        c = shapely.get_coordinates(shapely.LineString([o + a * t - d * 99, o + a * t + d * 99]).intersection(poly))
        s = (c - o) @ d if len(c) else np.zeros(1)
        return float(s.min()), float(s.max())
    o = np.array(poly.centroid.coords[0])
    for _ in range(3):  # turned until it runs up the middle
        s = (ring - o) @ a
        T = np.linspace(s.min(), s.max(), 42)[1:-1]
        M = np.array([across(o, a, t) for t in T])
        k, c = np.polyfit(T, M.mean(1), 1)
        d = np.array([-a[1], a[0]])
        o = o + d * c
        a = a + d * k
        a /= np.hypot(*a)
    s = (ring - o) @ a
    T = np.linspace(s.min(), s.max(), 102)[1:-1]
    W = np.array([across(o, a, t) for t in T])
    W = W[:, 1] - W[:, 0]
    if W[:9].sum() < W[-9:].sum():  # the sharper end is the bow
        a, s = -a, -s
    return o + a * s.min(), a, float(np.ptp(s)), float(np.quantile(W, .95))


def core(name: str, poly):
    """What of an outline the hull is sure to cover from the water to a man's height over it, or none if this is no ship for this file."""
    stern, a, L, B = lie(poly)
    if (what := kind(name, L, B)) is None:
        return None
    if what == "submarine":
        half = lambda t: min(B, L / 9) * .28 * max(1 - (2 * t - 1) ** 2, 0)
    else:
        h = Hull(L, 19.3 if what == "belfast" else min(B, L / BEAM[what]), [(0, .04 * L), (1, .05 * L)])
        half = lambda t: float(h._line(t)) * h.B / 2 - .7
    T = np.linspace(.04, .94, 30)
    d = np.array([-a[1], a[0]])
    e = [(stern + a * (.012 + .943 * t) * L, max(half(t), .15)) for t in T]  # the water line is shorter than the deck by what hangs over at either end
    return shapely.Polygon([c + d * w for c, w in e] + [c - d * w for c, w in e[::-1]])


def raise_warship(s: dict, name: str, near: bool | None = None) -> K.Kit | None:
    """One warship in a kit of its own, or none if this is no ship for this file. `s`: as ships.raise_ship has it."""
    poly = s["g"]
    stern, a, L, B = lie(poly)
    what = kind(name, L, B)
    if what is None:
        return None
    near = math.hypot(*poly.centroid.coords[0]) < 1100 if near is None else near
    stars = bool(re.match(r"US", name))
    H = K.Kit({BLANK: (K.METAL, "#8b969c", 0), ACCENT: (K.METAL, "#8b969c", 0)})
    if what == "belfast":
        if .96 < L / 187 < 1.04:
            stern, L = stern + a * (L - 186.2) / 2, 186.2
        f = L / 187
        fit = lambda F: [(c, [(x * f, y) for x, y in p]) for c, p in F]
        S = Ship(H, stern, a, s["at"], Paint(LIGHT, fit(PORT), fit(STARBOARD)), near)
        h = Hull(L, 19.3, [(0, 7.5), (.33, 7.7), (.6, 7.9), (.8, 8.6), (.92, 9.6), (1, 10.5)], 61.0 * f, [(0, 5.7), (.15, 5.35), (.33, 5.25), (.6, 5.35), (.8, 6.1), (1, 7.8)], rake=4.6, bulge=.85, knuckle=True)
        S.deck = "#59625f"
        skin(S, h, "#847863")
        belfast(S, h)
        return H
    from .ships import _plain
    paint = _plain(s["colour"]) if s.get("colour") else "#8f999f" if stars else "#939ca1"
    seed = sum(map(ord, name))
    if what == "submarine":
        S = Ship(H, stern, a, s["at"], Paint("#2b2e31"), near, seed)
        S.deck = "#2f3234"
        submarine(S, L, min(B, L / 9), stars)
        return H
    S = Ship(H, stern, a, s["at"], Paint(paint), near, seed)
    d = np.array([-a[1], a[0]])
    own = lambda g: shapely.Polygon([((np.asarray(p[:2]) - stern) @ a, (np.asarray(p[:2]) - stern) @ d) for p in g.exterior.coords])
    beam = min(B, L / BEAM[what])
    free = {"destroyer": .042, "cruiser": .038, "battleship": .031, "carrier": .036}[what] * L
    sheer = [(0, free * .85), (.3, free * .84), (.55, free * .95), (.8, free * 1.18), (1, free * 1.55)]
    step = None
    if what == "destroyer" and not stars:
        step = .62 * L
        sheer = [(0, free * 1.3), (.6, free * 1.36), (.8, free * 1.5), (1, free * 1.8)]
    h = Hull(L, beam, sheer, step, [(0, free * .8), (.3, free * .78), (.62, free * .84), (1, free * 1.2)] if step else None, rake=max(3.0, L * .035), tuck=min(2.0, L * .012))
    skin(S, h, TEAK if what in ("cruiser", "battleship") else STEEL_DECK, 6 if what == "destroyer" else 8, planks=what in ("cruiser", "battleship"))
    if what == "carrier":
        carrier(S, h, own(poly), stars)
        return H
    parts = [(float(q.get("min_height") or 0), float(q["height"]), q, own(g)) for q, g in s.get("parts") or []]
    up = [p for p in parts if p[1] > h.deck_at(L / 2) + 1.5 and p[3].area < .35 * poly.area]
    if sum(p[3].area > 14 for p in up) >= 6:
        rows = []
        for lo, hi, q, g in up:
            black = any(str(q.get(k) or "").lower() in ("#000000", "black") for k in ("roof_color", "facade_color"))
            gun = q.get("roof_shape") == "skillion" and g.area < 6
            t = math.radians(float(q.get("roof_direction") or 0))
            v = -np.array([math.sin(t), -math.cos(t)])  # a barrel is drawn as a slope, high at the muzzle
            rows.append((lo, hi, float(q.get("roof_height") or 0) if q.get("roof_shape") == "pyramidal" else 0.0, black, math.atan2(float(v @ d), float(v @ a)) if gun else None, g))
        mapped(S, h, rows)
        _quarterdeck(S, h, .12 * L, "stars" if stars else "ensign")
        _forecastle(S, h, -1 if stars else 1, .84 * L)
    else:
        gunship(S, h, what, stars)
    return H
