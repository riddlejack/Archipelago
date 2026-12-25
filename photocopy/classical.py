"""Fronts with an order: palaces, museums, courts, theatres, great Italian churches, colonnades.

A wall is laid out the way its builders did it: a base, columns or pilasters as high as the room allows, an entablature
on them, an attic above, a rail and figures against the sky; and in each bay between the columns the windows and doors
that its height asks for. Small walls get the same grammar with fewer words.
"""

from __future__ import annotations

import math
from contextlib import contextmanager
from dataclasses import replace

import numpy as np
import shapely
import shapely.affinity

from . import buildings as B
from . import masses as ms
from . import ornament as o
from . import passages
from . import roofs
from .masses import Side
from .ornament import BLANK, GLASS, HOLE, IRON, LEVEL, PITCHED, TIMBER, TRIM


def chains(S: list[Side], same=0.4) -> list[list[Side]]:
    """Sides that follow one another at one height, so that a cornice can run round their corners."""
    out: list[list[Side]] = []
    for s in S:
        if out and math.dist(o.at(out[-1][-1].a, out[-1][-1].d, out[-1][-1].L), s.a) < 0.1 and abs(out[-1][-1].eave - s.eave) < same and abs(max(out[-1][-1].low, 0) - max(s.low, 0)) < 6 and not s.party:
            out[-1].append(s)
        elif not s.party:
            out.append([s])
    if len(out) > 1 and math.dist(o.at(out[-1][-1].a, out[-1][-1].d, out[-1][-1].L), out[0][0].a) < 0.1 and abs(out[-1][-1].eave - out[0][0].eave) < same:
        out[0] = out.pop() + out[0]
    return out


def path_of(c: list[Side]):
    """Its corners, and whether it closes."""
    p = [s.a for s in c] + [o.at(c[-1].a, c[-1].d, c[-1].L)]
    if len(p) > 3 and math.dist(p[0], p[-1]) < 0.1:
        return p[:-1], True
    return p, False


def aedicule(M, a, d, u, w, y0, h, form=1, proud=0.35, rail=False, fine=True, posts=False):
    """A window dressed as a small temple front: side strips or small columns, a lintel, and over it a triangle (1), a bow (2) or neither."""
    t = w * 0.17
    posts = posts and fine and o.afford(M, "posts", 2, 24)
    for s in (-1, 1):
        c = u + s * (w / 2 + t * 0.6)
        M.ledge(o.at(a, d, c - t / 2), o.at(a, d, c + t / 2), y0 - t * 0.6, y0 + h + t * 0.4, proud * (0.3 if posts else 0.7))
        if posts:
            z, q = o.at(a, d, c, proud * 0.62), t * 0.46
            o.lathe(M, z, [(q * 1.35, y0 - t * 0.6), (q * 1.35, y0 - t * 0.3), (q, y0), (q * 0.86, y0 + h - t * 0.5), (q * 1.1, y0 + h - t * 0.4), (q * 0.95, y0 + h - t * 0.3), (q * 1.5, y0 + h + t * 0.1)], 10, crease=0.5)
            M.box(z, d, (q * 1.6, q * 1.6), y0 + h + t * 0.1, y0 + h + t * 0.4, under=True)
        elif fine:
            M.ledge(o.at(a, d, c - t * 0.75), o.at(a, d, c + t * 0.75), y0 + h - t * 0.1, y0 + h + t * 0.4, proud * 0.95)
            M.ledge(o.at(a, d, c + s * t * 0.18), o.at(a, d, c + s * t * 0.5), y0 - t * 0.6, y0 + h - t * 0.1, proud * 0.95) if s > 0 else M.ledge(o.at(a, d, c - t * 0.5), o.at(a, d, c - t * 0.18), y0 - t * 0.6, y0 + h - t * 0.1, proud * 0.95)  # a frame in two steps
            if not rail:  # and its sill on a block at either end
                M.ledge(o.at(a, d, c - t * 0.4), o.at(a, d, c + t * 0.4), y0 - t * 2.4, y0 - t * 1.1, proud * 0.7)
    A, C = o.at(a, d, u - w / 2 - t * 1.6), o.at(a, d, u + w / 2 + t * 1.6)
    k = t * 1.1
    o.moulding(M, [A, C], [(proud * 0.75, y0 + h + t * 0.4), (proud * 0.8, y0 + h + t * 0.4 + k * 0.6), (proud * 1.5, y0 + h + t * 0.4 + k * 0.75), (proud * 1.5, y0 + h + t * 0.4 + k), (0, y0 + h + t * 0.4 + k)])
    y = y0 + h + t * 0.4 + k
    W = w + t * 3.2
    if form == 1:
        o.pediment(M, A, C, y, W * 0.24, proud * 0.75, t * 0.7)
    elif form == 2:
        n = o.out(d)
        P = lambda x, yy, q: (a[0] + d[0] * (u + x) + n[0] * q, yy, a[1] + d[1] * (u + x) + n[1] * q)
        R, H = W / 2, W * 0.22
        pts = [(x, H * (1 - (x / R) ** 2)) for x in np.linspace(R, -R, 15)]
        M.face([P(x, y + v, proud * 0.75) for x, v in [(-R, 0), (R, 0)] + pts[1:-1]], (n[0], 0, n[1]), TRIM)
        for (x0, v0), (x1, v1) in zip(pts, pts[1:]):
            b = t * 0.7
            o.pane(M, [P(x0, y + v0, proud * 1.5), P(x1, y + v1, proud * 1.5), P(x1, y + v1 + b, proud * 1.5), P(x0, y + v0 + b, proud * 1.5)], TRIM, P(0, y, -9))
            o.pane(M, [P(x0, y + v0 + b, proud * 1.5), P(x1, y + v1 + b, proud * 1.5), P(x1, y + v1 + b, 0), P(x0, y + v0 + b, 0)], TRIM, P(0, y - 50, 0))
            o.pane(M, [P(x0, y + v0, proud * 1.5), P(x1, y + v1, proud * 1.5), P(x1, y + v1, proud * 0.7), P(x0, y + v0, proud * 0.7)], TRIM, P(0, y + 50, 0))
    q = proud * 1.1
    if rail:  # a balcony on brackets
        l = W / 2 + t * 0.4
        e = proud * 2.6
        z = y0 - t * 0.6
        with of_wall(M, False):
            o.moulding(M, [o.at(a, d, u - l), o.at(a, d, u + l)], [(0, z - t * 1.0), (e * 0.86, z - t * 0.9), (e * 0.9, z - t * 0.55), (e, z - t * 0.45), (e, z), (0, z)])
        if fine:
            for s in (-0.82, -0.28, 0.28, 0.82):  # brackets like a scroll on edge: deep at the top, drawn in, and rolled up at the foot
                p, r_ = o.at(a, d, u + s * l - t * 0.32), o.at(a, d, u + s * l + t * 0.32)
                o.moulding(M, [p, r_], [(0, z - t * 2.9), (e * 0.22, z - t * 2.8), (e * 0.30, z - t * 2.5), (e * 0.22, z - t * 2.2), (e * 0.36, z - t * 1.7), (e * 0.72, z - t * 1.3), (e * 0.80, z - t * 0.95), (0, z - t * 0.9)])
        r = [o.at(a, d, u - l + 0.1, 0.05), o.at(a, d, u - l + 0.1, e - 0.18), o.at(a, d, u + l - 0.1, e - 0.18), o.at(a, d, u + l - 0.1, 0.05)]
        with of_wall(M, False):  # what the rain washes is as pale as the columns
            o.balustrade(M, r, z, h=min(1.25, h * 0.2 + 0.4), fine=fine, every=2.6, near_=fine)
    else:
        M.ledge(A, C, y0 - t * 1.1, y0 - t * 0.5, q)


def niche(M, a, d, u, w, y0, h, seed=0, fine=True, figure=True):
    """A round recess, with somebody standing in it or left empty."""
    o.opening(M, a, d, u, w, y0, y0 + h, 2, BLANK, frame=w * 0.12, proud=0.16, fine=fine, hollow=not figure)
    if fine and figure:
        n = o.out(d)
        o.statue(M, o.at(a, d, u, 0.1), y0 + 0.05, h * 0.72, math.atan2(n[0], n[1]), seed)


class Order:
    """The heights that all of one building's walls agree on, above the ground."""

    def __init__(self, H: float, top: float | None = None):
        """H is the height of the main walls; `top` where the columns end, if the map says."""
        self.giant = H >= 19 or top is not None and top > 14
        if top:
            self.columns = top
            self.base = 0.0 if top > 0.5 * H else H * 0.3
        elif H >= 24:
            self.columns, self.base = H * 0.62, 0.0
        elif H >= 19:
            self.columns, self.base = H * 0.76, 0.0
        elif H >= 8.5:
            self.columns, self.base = H * 0.83, H * (0.30 if H < 14 else 0.33)
        else:
            self.columns, self.base = H * 0.84, 0.0
        self.high = min((self.columns - self.base) * (0.20 if self.giant else 0.19), max(H - self.columns, 0.5))
        self.bay = float(np.clip((self.columns - self.base) * (0.36 if self.giant else 0.52), 2.9, 9.8))
        self.r = float(np.clip((self.columns - self.base) / 20.5, 0.16, 1.45))


def wall(M, j, s: Side, y1: float, q: Order, look, front: bool, near=True, axes=None, engaged=False, hollow=0.0, rng=None):
    """Dress one straight wall that shows from s.low to y1. `axes` are where along it columns already stand."""
    a, d, L = s.a, s.d, s.L
    g = j.ground
    low = max(s.low, g)
    cy, ey = g + q.columns, g + q.columns + q.high
    if y1 - low < 2.2 or L < 1.2:
        return []
    if low > cy - 1.5 or y1 < cy - 0.5:  # only its upper part shows, or it is a lower building
        H = y1 - low
        n = max(1, round(L / float(np.clip(H * 0.9, 2.6, 6.5))))
        if H > 3 and L / n > 1.6:
            ms.windows(M, s, low, y1 - 0.1, n, min(L / n * 0.34, 1.7), H * 0.46, H * 0.24, 0 if H < 6 else look.arch)
            if near and L > 3:
                for i in range(n + 1):
                    o.strip(M, a, d, min(max(i * L / n, 0.35), L - 0.35), 0.6, low, y1 - 0.5, 0.14)
        return []
    n = max(1, round(L / q.bay))
    grid = [i * L / n for i in range(n + 1)] if not axes else sorted(axes)
    if axes:
        grid = ([0.0] if grid[0] > q.bay * 0.45 else []) + grid + ([L] if L - grid[-1] > q.bay * 0.45 else [])
        if len(axes) < 3 and front and q.giant and L < 3.6 * q.bay and L > 1.5 * q.bay:  # a wing beside the columns ends in a broader bay, and has one more before it: the same on either side, however long the map drew them
            x0, x1 = grid[0], grid[-1]
            grid = [x0, x0 + (x1 - x0) * (0.56 if axes[0] > L / 2 else 0.44), x1]
        elif len(axes) < 3:  # a longer one is cut into even bays
            grid = [x for x0, x1 in zip(grid, grid[1:]) for x in np.linspace(x0, x1, max(1, round((x1 - x0) / (q.bay * 1.15))) + 1)[:-1]] + grid[-1:]
    base = max(g + q.base, low)
    Ho = cy - base
    narrow = L < q.bay * 0.62
    # the strips the shader fills with glass. They must sit on an even grid; a mapped row of columns seldom is
    even = not axes
    W = L / n
    w = min(W * 0.36, Ho * 0.17 if q.giant else Ho * 0.30, 3.6)
    door = n // 2 if front and low < g + 2 else -1
    three = Ho > 17
    if q.base and base > low + 2:  # the ground storey
        h = base - low
        if L > 2.4:
            ms.windows(M, s, low, base, n, min(w * 1.05, W * 0.45), h * 0.56, h * 0.2, look.arch if front else 0)  # right up to the next: between two of them the wall behind showed as a dark crack
        if near:
            for k in range(1, max(2, int(h / 0.62))):  # its courses
                yy = low + k * h / max(2, int(h / 0.62))
                if L > 3 and h < 9:
                    M.ledge(a, o.at(a, d, L), yy - 0.03, yy + 0.03, 0.05, ends=False) if front else None
    hi = Ho * (0.40 if three else 0.44 if Ho > 9 else 0.60)  # the main window
    y = base + Ho * (0.44 if three else 0.16 if Ho <= 9 else 0.12)
    bays = [(x0 + x1) / 2 for x0, x1 in zip(grid, grid[1:]) if x1 - x0 > 2.2]
    wide = [x1 - x0 for x0, x1 in zip(grid, grid[1:]) if x1 - x0 > 2.2]
    if narrow:
        if L > 2.4 and Ho > 4:
            o.opening(M, a, d, L / 2, min(w, L * 0.4), y, y + hi * 0.8, 2 if three else 0, frame=0.14, fine=near)
    elif even:
        if three:
            hi = min(Ho * 0.24, w * 2.2)
            ms.windows(M, s, base + Ho * 0.52, cy - Ho * 0.08, n, w, hi, Ho * 0.06, look.arch)
            y = base + Ho * 0.58
            if not front:
                ms.windows(M, s, base + Ho * 0.08, base + Ho * 0.42, n, w * 0.85, Ho * 0.17, Ho * 0.08, 0)
        elif Ho > 9:
            hi = min(hi, w * 2.1)
            ms.windows(M, s, base, base + Ho * 0.66, n, w, hi, Ho * 0.12, look.arch if front else 0)
            ms.windows(M, s, base + Ho * 0.66, cy - Ho * 0.06, n, w * 0.8, min(Ho * 0.14, w), Ho * 0.07, 0)
        else:
            hi = min(hi, w * 2.3)
            y = base + (Ho - hi) * 0.42
            ms.windows(M, s, base, cy - 0.1, n, w, hi, y - base, look.arch if front and Ho > 5 else 0)
    kinds = None
    if three and not even and front and not narrow and max(wide, default=0) > 5:
        most = max(wide)
        inner = len(axes) >= 3
        kinds = [""] * len(bays)
        for i, (u, b) in enumerate(zip(bays, wide)):
            if inner:
                c = abs(u - L / 2) < 0.12 * L and b > 0.8 * most
                kind = "middle" if c and all(abs(u - L / 2) <= abs(v - L / 2) for v in bays) else "narrow" if b < 0.78 * most else "window"
                if b < 0.5 * most:
                    continue  # two columns that stand close: plain wall between them
            else:  # the free end of a wing is the one away from the columns
                far = i == (0 if axes[0] > L / 2 else len(bays) - 1)
                kind = "arch" if far else "niche" if b < 1.6 * q.bay else "window"
            kinds[i] = kind
            if kind == "arch":
                M.__dict__.setdefault("bells", []).append((o.at(a, d, u), y1))
            if kind == "niche":  # the giant flat column between it and the end of the wing
                M.__dict__.setdefault("wings", []).append(o.at(a, d, u - b / 2 if axes[0] > L / 2 else u + b / 2))
            if kind == "arch" and look.grand:  # and the one at its corner
                M.__dict__.setdefault("ends", []).append((*o.at(a, d, 0 if axes[0] > L / 2 else L), o.out(d), 2.5 * q.r, STEP * q.r))
            grand_bay(M, a, d, u, b, kind, low, base, Ho, q.r, near, i + j.seed % 2)
        bays_, bays = bays, []
    else:
        bays_ = bays
    for i, (u, b) in enumerate(zip(bays, wide)):
        if narrow or not near and not three:
            break
        ww = min(b * 0.36, 3.6) if not even else w
        mid = i == len(bays) // 2
        if three:
            hw = min(Ho * 0.24, ww * 2.2)
            yy = base + Ho * 0.58
            if not even:
                o.opening(M, a, d, u, ww, yy, yy + hw, 2, GLASS, frame=0.12, proud=0.08, fine=near)
                for m in range(1, 5 if near else 1):  # its bars
                    o.moulding(M, [o.at(a, d, u - ww / 2), o.at(a, d, u + ww / 2)], [(0.07, yy + hw * m / 6), (0.07, yy + hw * m / 6 + 0.07)], ends=False)
                if near:
                    for m in (-1, 0, 1):
                        M.ledge(o.at(a, d, u + m * ww / 4 - 0.04), o.at(a, d, u + m * ww / 4 + 0.04), yy, yy + hw - (0.067 * ww if m else 0) - 0.02, 0.08, ends=False)
            if near:
                if front or o.afford(M, "frames", 1, 34):
                    aedicule(M, a, d, u, ww * 1.05, yy, hw, 1 + i % 2, 0.42, rail=front and (mid or i % 2 == 0) and o.afford(M, "balconies", 1, 7), fine=front)
            if front:
                ph = min(Ho * 0.30, b * 0.95)
                pw = min(b * 0.46, ph * 0.62)
                if hollow and L < 4 * q.bay and mid:  # a passage under the wing
                    ph, pw = min(hollow * 0.92, Ho * 0.5), min(b * 0.7, hollow * 0.5)
                o.opening(M, a, d, u, pw, low - 0.2, low + ph, 2 if i % 2 == 0 or mid else 0, HOLE, frame=pw * 0.10, proud=0.3, sill=False, fine=near)
                if near:  # small columns by the door, carrying a ledge
                    for e in (-1, 1):
                        o.column(M, o.at(a, d, u + e * pw * 0.68, 0.32), low, low + ph * 0.86, pw * 0.075, "doric", d, fine=False, sides=8)
                    o.moulding(M, [o.at(a, d, u - pw * 0.86), o.at(a, d, u + pw * 0.86)], [(0.5, low + ph * 1.02), (0.55, low + ph * 1.08), (0.85, low + ph * 1.10), (0.85, low + ph * 1.14), (0, low + ph * 1.14)])
                    r = min(ww * 0.95, b * 0.4)
                    if not mid:
                        o.opening(M, a, d, u, r, low + ph * 1.28, low + ph * 1.28 + Ho * 0.065, 0, HOLE, frame=0.32, proud=0.18, fine=near)
        elif near and Ho > 5 and (front or Ho > 9) and o.afford(M, "frames", 1, 60 if front else 34):
            bow = ww * 0.5 if even and front and look.arch == 2 else 0  # a round head rises over the window's own height, and the frame's lintel lies over that
            aedicule(M, a, d, u, ww * 1.02, y, hi + bow, (1 + i % 2) if Ho > 6 else 0, 0.22, rail=front and mid and base > low + 2 and o.afford(M, "balconies", 1, 3), fine=front)
    if not three and door >= 0 and near and n >= 1 and L > 5:
        h = (base - low if base > low + 2 else Ho * 0.55) * 0.86
        o.door(M, a, d, (door + 0.5) * W, min(W * 0.5, h * 0.55), low + 0.15, h, 2 if look.arch else 0, steps=2, y_ground=j.base)
    # the order itself; along the top a figure stands over each of its columns
    done = []
    if three and front and not even and not narrow:
        M.__dict__.setdefault("stands", []).extend(o.at(a, d, min(max(u, q.r * 1.1), L - q.r * 1.1)) for u in grid + ([u for u, k in zip(bays_, kinds) if k == "middle"] if kinds else []))
    if not narrow and near:
        for i, u in enumerate(grid):
            edge = i in (0, len(grid) - 1)
            uu = min(max(u, q.r * 1.1), L - q.r * 1.1)
            if axes and any(abs(u - x) < 0.01 for x in axes):
                done.append(uu)
                if look.grand and front and q.r > 0.8:  # a flat strip shows on either side behind a free column
                    with of_wall(M):
                        o.pilaster(M, a, d, uu, q.r * 2.7, base, cy, 0.3, rich=False)  # its capital would grow through the column's
                continue
            if front and q.r > 0.33 and not edge and not axes and look.order and not j.tags.get("arm"):  # the arm of a square leads up to a greater front, and has flat ones
                n_ = o.out(d)
                o.column(M, o.at(a, d, uu, q.r * 0.55), base, cy, q.r, look.columns, d, start=math.atan2(n_[1], n_[0]) - 2.1, sweep=4.2)
            elif front or o.afford(M, "pilasters", 1, 40):
                with of_wall(M, "half" if look.grand and three and front else M.plain):
                    w_, k = q.r * (2.0 if q.r > 0.3 else 1.7), max(0.10, q.r * 0.32)
                    if front and base < g + 0.1 and (known := M.__dict__.get("inside")) and (y := passages.ground_before(j, known[2], o.at(a, d, uu))[0]) < g - 0.8:
                        pedestal(M, a, d, uu, w_, y - 0.4, base, k)
                    o.pilaster(M, a, d, uu, w_, base, cy, k, rich=q.r > 0.3 and look.columns != "doric")
            else:
                o.strip(M, a, d, uu, q.r * 1.9, base, cy, max(0.10, q.r * 0.32))
            done.append(uu)
    elif near and s.L > 1.6 and narrow and Ho > 10:
        o.strip(M, a, d, min(q.r, L * 0.3), min(q.r * 1.6, L * 0.4), base, cy, max(0.10, q.r * 0.3))
    if not near and y1 - ey > 3.2 and L > 3 and not narrow:  # from afar an attic has windows too (a third of the Conciergerie's wall was bare)
        A = y1 - ey - .8
        k = max(1, round(A / 4.6))
        for i in range(k):
            ms.windows(M, s, ey + A * i / k, ey + A * (i + 1) / k, n, w, A / k * .5, A / k * .22, look.arch if front else 0)
    if near and y1 - ey > 3.2 and L > 3:  # the attic
        A = y1 - ey
        N = max(1, len(grid) - 1) if even else 0
        if kinds and look.grand:
            pale(M, a, d, L, ey, y1)
        if N and not narrow:
            ms.windows(M, s, ey + 0.1, y1 - A * 0.14, N, w * 0.8, min(A * 0.36, w * 0.9), A * 0.24, 0)
        for i, u in enumerate(bays_ if not even and not narrow else []):
            if wide[i] - q.r * 1.7 > 2.2 and free(M, o.at(a, d, u), d, ey, min(wide[i] * 0.3, A * 0.42) + 0.6):  # not where the strips on either side leave no wall for it
                eye = front and A > 6 and (kinds[i] == "window" if kinds else i % 2 == 0)
                k = {"niche": 0.72}.get(kinds[i], 1.0) if kinds else 1.0
                w1, h1 = min(wide[i] * 0.3, A * 0.42) * k, A * 0.19 * k
                if eye:  # a low wide one leaves room for what is over it
                    w1, h1 = min(w1 * 1.12, wide[i] * 0.36), A * 0.135
                if kinds and kinds[i] == "arch":  # bells need a tall one
                    h1 = A * 0.235
                    w1 = min(wide[i] * 0.36, h1 * 1.56)
                attic_window(M, a, d, u, w1, ey + A * 0.45 - h1 - (A * 0.05 if eye else 0), ey + A * 0.45 + h1 - (A * 0.05 if eye else 0), A, PALE if kinds and look.grand else 0.0, bool(kinds) and look.grand, bool(kinds) and kinds[i] == "arch")
                if eye:
                    gable(M, a, d, u, w1 + 1.7, ey + A * 0.60)
        for u in done:
            if not free(M, o.at(a, d, u), d, ey, q.r * 1.7):
                continue
            if front and A > 6:
                attic_pier(M, a, d, u, q, ey, y1, A, look.grand)
            else:
                o.strip(M, a, d, u, q.r * 1.7, ey + 0.05, y1 - A * 0.12, max(0.1, q.r * 0.2))
    return done


def pedestal(M, a, d, u, w, y0, y1, out_):
    """What a giant flat column stands on where the ground lies lower than its foot: a block with a moulded foot and a ledge."""
    h, k = y1 - y0, min(w * 0.12, out_ * 0.6 + 0.05) + 0.06
    c = [o.at(a, d, u - w / 2 - k), o.at(a, d, u - w / 2 - k, out_ + k), o.at(a, d, u + w / 2 + k, out_ + k), o.at(a, d, u + w / 2 + k)]
    t = min(0.12 * h, 0.45)
    o.moulding(M, c, [(t * 0.7, y0), (t * 0.7, y0 + 0.24 * h)], ends=False)
    o.rolled(M, c, [(t * 0.7, y0 + 0.24 * h), (t * 0.8, y0 + 0.26 * h), (t * 0.75, y0 + 0.285 * h), (t * 0.4, y0 + 0.30 * h), (t * 0.15, y0 + 0.32 * h), (0, y0 + 0.36 * h), (0, y1 - 1.1 * t), (t * 0.2, y1 - t), (t * 0.5, y1 - 0.85 * t), (t * 0.6, y1 - 0.6 * t)])
    o.moulding(M, c, [(t * 0.6, y1 - 0.6 * t), (t * 0.95, y1 - 0.55 * t), (t * 0.95, y1), (-0.3, y1)], ends=False)


def joined(C: list[Side]) -> list[Side]:
    """One wall that the map cut in pieces, all but straight, is dressed as one: along a line that clears the piece that stands
    furthest out, or what is laid on it would be buried there."""
    out: list[Side] = []
    turns: list[list] = []
    for s in C:
        p = out[-1] if out else None
        if p is not None and not s.party and not p.party and np.dot(p.d, s.d) > 0.999 and math.dist(o.at(p.a, p.d, p.L), s.a) < 0.5 and abs(p.eave - s.eave) < 0.4 and abs(p.low - s.low) < 1.5:
            e = o.at(s.a, s.d, s.L)
            L = math.dist(p.a, e)
            out[-1] = Side(p.a, ((e[0] - p.a[0]) / L, (e[1] - p.a[1]) / L), L, max(p.low, s.low), min(p.eave, s.eave), max(p.peak, s.peak), False, max(p.face, s.face), p.i)
            turns[-1].append(s.a)
        else:
            out.append(s)
            turns.append([])
    for i, (s, t) in enumerate(zip(out, turns)):
        n = np.array(o.out(s.d))
        proud = max((float((np.array(p) - s.a) @ n) for p in t), default=0.0)
        if proud > 0.005:
            out[i] = replace(s, a=tuple(np.array(s.a) + n * proud))
    return out


@contextmanager
def of_wall(M, on=True):
    """What is laid meanwhile is of the wall's own stone, as frames and gables are, not of the columns' paler kind; "half": between them."""
    was, M.plain = M.plain, on
    yield
    M.plain = was


def gates(M, a, d, u, w, y0, h):
    """Iron gates in a great doorway on a stone sill: round bars with collars between a rail at the foot and one at two men's height, spikes on it, and over them a
    band of open work with a wreathed boss in the middle."""
    if not o.afford(M, "gates", 1, 7):
        return
    P = lambda x: o.at(a, d, u + x, 0.09)
    lo, hi, foot = y0 + h * 0.60, y0 + h * 0.74, y0 + 0.34
    with of_wall(M, False):
        M.ledge(o.at(a, d, u - w / 2), o.at(a, d, u + w / 2), y0 - 0.3, y0 + 0.10, 0.34)
    rail = lambda y, k, t: M.box(P(0), d, (w / 2, t), y, y + k, IRON, under=True)
    for y, k, t in ((foot, 0.10, 0.035), (foot + 0.24, 0.04, 0.028), (y0 + h * 0.33, 0.07, 0.03), (lo, 0.10, 0.04), (hi, 0.12, 0.05)):
        rail(y, k, t)
    n = max(6, round(w / 0.26))
    r = 0.019
    for i in range(1, n):
        x = w * (i / n - 0.5)
        o.lathe(M, P(x), [(r, y0 + 0.10), (r, lo)], 6, IRON)
        for y in (y0 + h * 0.18, y0 + h * 0.47):  # its collars
            o.lathe(M, P(x), [(r, y - 0.09), (r * 2.1, y - 0.03), (r * 2.1, y + 0.03), (r, y + 0.09)], 6, IRON, crease=1.2)
    for x in (-w * 0.014 - 0.03, w * 0.014 + 0.03, -w / 2 + 0.04, w / 2 - 0.04):  # where the two leaves meet, and where they hang
        M.box(P(x), d, (0.035, 0.035), y0 + 0.10, hi, IRON)
    b = hi - lo
    R = b * 0.40
    ring = lambda k, m=18: [(k * math.cos(t), lo + b * 0.5 + 0.05 + k * math.sin(t)) for t in np.arange(m) * o.TAU / m]
    o.wire(M, a, d, u, 0.09, ring(R), 0.035, closed=True)
    o.wire(M, a, d, u, 0.09, ring(R * 0.72, 14), 0.02, closed=True)
    o.carved(M, "fs", o.at(a, d, u, 0.11), lo + b * 0.5 + 0.05 - R * 0.62, o.out(d), (R * 1.2,) * 3, IRON)
    room = w / 2 - R * 1.25
    m = max(1, round(room / (b * 0.62)))
    for s in (-1, 1):  # to both sides of it, scrolls back to back
        for i in range(m):
            c, k = s * (R * 1.25 + room * (i + 0.5) / m), min(room / m, b) * 0.44
            t = np.linspace(0, 1, 15)
            for e in (-1, 1):
                q = 0.5 * math.pi + e * t * 2.7 * math.pi
                f = k * (1 - 0.72 * t)
                o.wire(M, a, d, u, 0.09, np.column_stack([c + e * s * f * np.cos(q) * 0.9, lo + 0.05 + b * 0.5 + e * (b * 0.46 - k + f * np.sin(q))]), 0.018, sides=4)


def relief(M, a, d, u, w, y0, y1):
    """A panel with a scene carved on it, crowded to its edges: whoever it is about, those who turn to them, and the heads of more behind."""
    o.opening(M, a, d, u, w, y0, y1, 0, TRIM, frame=0.24, proud=0.24)
    h = (y1 - y0) * 0.96
    n = max(4, round(w / (h * 0.33)))
    if not o.afford(M, "relief", 700 * (2 * n + 1), 30000):
        return
    k = M.__dict__["scenes"] = M.__dict__.get("scenes", -1) + 1  # no two panels tell the same story
    rng = np.random.default_rng(k + 11)
    q, chief = np.array(o.out(d)), int(rng.integers(n // 3, n - n // 3))
    for back in (True, False):
        m = n + back
        x = np.cumsum(rng.uniform(0.75, 1.25, m))
        x = (x - x[0]) / (x[-1] - x[0]) * (1 - 0.40 / n) - 0.5 + 0.20 / n
        who = np.concatenate([rng.permutation(6) for _ in range(m // 6 + 1)])
        for i in range(m):
            t = np.clip((chief + 0.5 * back - i) * 0.4, -0.9, 0.9) + rng.uniform(-0.25, 0.25)  # they turn to the one it is about
            if back:
                tall, deep, foot = rng.uniform(0.76, 0.84), 0.45, 0.16
            else:
                near = abs(i - chief)
                tall, deep, foot = 0.95 if not near else 0.60 if near == 1 and rng.random() < 0.7 else rng.uniform(0.74, 0.88), 0.8, 0.02  # some kneel
            o.carved(M, f"f{who[i]}", o.at(a, d, u + w * x[i], 0.03 if back else 0.07), y0 + foot * h, tuple(q + np.array(d) * t), (h * (1.0 if tall > 0.7 else 0.95), h * tall, h * deep))


def scrolls(M, a, d, u, w, y0, y1):
    """A panel of running scrolls, one piece from edge to edge of its frame and of the wall's own stone: as many lengths of it, end to end, as fill it best."""
    o.opening(M, a, d, u, w, y0, y1, 0, None, frame=0.20, proud=0.2)
    n = max(1, round(w / (2.2 * (y1 - y0))))
    for i in range(n):
        size = "nv" if o.afford(M, "relief", 5200, 30000) else "fv"
        with of_wall(M):
            o.carved(M, size, o.at(a, d, u + w * ((i + 0.5) / n - 0.5), 0.01), y0, o.out(d), (w / n / 2 * (-1 if i % 2 else 1), y1 - y0, y1 - y0))


def grand_bay(M, a, d, u, b, kind, low, base, Ho, r, near, seed):
    """One bay between giant columns, from the floor to the capitals. `kind`: middle, window, narrow, niche or arch."""
    clear = b - 2 * r
    rail = lambda: o.afford(M, "balconies", 1, 9)

    def door(w, h, arch):
        o.opening(M, a, d, u, w, low - 0.2, low + h, arch, HOLE, frame=w * 0.09, proud=0.3, sill=False, fine=near)
        if near:
            gates(M, a, d, u, w, low, h)

    def window(w, y, h, form, balcony, proud=0.42, blind=False, posts=False):
        o.opening(M, a, d, u, w, y, y + h, 2, BLANK if blind else GLASS, frame=w * 0.09 if blind else 0.12, proud=0.34 if blind else 0.08, fine=near, hollow=blind)
        for m in range(1, 5 if near and not blind else 1):  # its bars
            o.moulding(M, [o.at(a, d, u - w / 2), o.at(a, d, u + w / 2)], [(0.07, y + h * m / 6), (0.07, y + h * m / 6 + 0.07)], ends=False)
        if near:
            for m in () if blind else (-1, 0, 1):
                M.ledge(o.at(a, d, u + m * w / 4 - 0.04), o.at(a, d, u + m * w / 4 + 0.04), y, y + h - (0.067 * w if m else 0) - 0.02, 0.08, ends=False)
            aedicule(M, a, d, u, w * 1.05, y, h, form, proud, rail=balcony and rail(), posts=posts)

    def ledge_rail(w, y):  # a short rail before a window, on its sill
        o.balustrade(M, [o.at(a, d, u - w, 0.45), o.at(a, d, u + w, 0.45)], y - 0.1, h=1.15, fine=True, every=9, near_=True)
        o.moulding(M, [o.at(a, d, u - w * 1.12), o.at(a, d, u + w * 1.12)], [(0, y - 0.75), (0.3, y - 0.6), (0.36, y - 0.4), (0.7, y - 0.3), (0.7, y - 0.1), (0, y - 0.1)])

    def portal(w, h):  # small columns by the door, carrying a ledge
        door(w, h, 0)
        if near:
            k = min(w * 0.12, 0.36 * r)  # they are measured against the great ones
            out_, foot = k + 0.16, low + 0.055 * h
            for e in (-1, 1):
                c = o.at(a, d, u + e * (w * 0.56 + k), out_)
                with of_wall(M, False):
                    o.slab(M, o.square(c, d, k * 1.5), low - 0.3, foot, TRIM)
                    o.column(M, c, foot, low + h * 0.94, k, "ionic", d, sides=28, marble=True)
            x, t = w * 0.56 + k * 2.6, out_ + k
            o.moulding(M, [o.at(a, d, u - x), o.at(a, d, u + x)], [(t, low + h * 0.94), (t + 0.06, low + h * 1.0), (t + 0.4, low + h * 1.02), (t + 0.4, low + h * 1.06), (0, low + h * 1.06)])

    y = base + Ho * 0.665  # the sills; the gables over the windows reach the capitals
    with of_wall(M):
        if kind in ("middle", "window", "narrow"):  # a ledge runs from column to column over the doors
            o.moulding(M, [o.at(a, d, u - b / 2), o.at(a, d, u + b / 2)], [(0, base + Ho * 0.397), (0.16, base + Ho * 0.402), (0.2, base + Ho * 0.412), (0.42, base + Ho * 0.418), (0.42, base + Ho * 0.426), (0, base + Ho * 0.43)], ends=False)
        if kind == "middle":
            w = min(clear * 0.48, Ho * 0.128)  # (measured on St Peter's: from the balcony to the top of the frame two fifths of the great column)
            window(w, y, min(Ho * 0.215, w * 2.3), 2, True, 0.6, posts=True)
            portal(min(clear * 0.52, 4.6), Ho * 0.365)
            relief(M, a, d, u, w * 1.25, base + Ho * 0.455, base + Ho * 0.535)
        elif kind == "window":
            w = min(clear * 0.48, Ho * 0.124)
            window(w, y, min(Ho * 0.215, w * 2.3), 2, True, 0.5, posts=True)
            o.opening(M, a, d, u, w * 1.0, base + Ho * 0.468, base + Ho * 0.53, 0, HOLE, frame=0.32, proud=0.18, fine=near)
            portal(min(clear * 0.50, 4.2), Ho * 0.355)
        elif kind == "narrow":
            w = min(clear * 0.58, Ho * 0.105)
            h = min(Ho * 0.215, w * 2.4)
            window(w, y, h, 1, False)
            if near:  # its round head is walled up
                q = [(x, v) for x, v in o.arc(w - 0.1, y + h - w / 2 - 0.32, y + h - 0.05, 2, 12) if v > y + h - w / 2 - 0.33]
                n = o.out(d)
                M.face([(*(v := o.at(a, d, u + x, 0.10))[:1], yy, v[1]) for x, yy in q], (n[0], 0, n[1]), TRIM)
                M.ledge(o.at(a, d, u - w / 2), o.at(a, d, u + w / 2), y + h - w / 2 - 0.42, y + h - w / 2 - 0.26, 0.2, ends=False)
                ledge_rail(w * 0.7, y)
            o.opening(M, a, d, u, w * 1.1, base + Ho * 0.468, base + Ho * 0.53, 0, HOLE, frame=0.30, proud=0.18, fine=near)
            door(min(b * 0.49, clear * 0.8, Ho * 0.135), Ho * 0.26, 2)  # (nearly half the bay, and not twice as high as wide)
            if near:  # over the arch a carved panel, and a mask on the keystone
                scrolls(M, a, d, u, w * 1.15, base + Ho * 0.325, base + Ho * 0.385)
                if o.afford(M, "festoons", 1, 6):
                    o.carved(M, "fs", o.at(a, d, u, 0.3), low + Ho * 0.246, o.out(d), (Ho * 0.045,) * 3)
        elif kind == "niche":
            w = min(b * 0.26, Ho * 0.10)
            window(w, y + Ho * 0.005, min(Ho * 0.21, w * 2.3), 1, False, blind=True)  # a blind one with a gable, behind its own rail
            if near:
                ledge_rail(w * 0.75, y)
            niche(M, a, d, u, w * 1.0, base + Ho * 0.19, Ho * 0.165, seed, near, False)
            if near:
                aedicule(M, a, d, u, w * 1.75, base + Ho * 0.165, Ho * 0.215, 2, 0.5, fine=True)
            o.opening(M, a, d, u, w * 1.25, base + Ho * 0.52, base + Ho * 0.585, 0, BLANK, frame=0.30, proud=0.24, fine=near)
        else:  # the end: a passage the height of a house, and a window over it
            w = min(b * 0.26, Ho * 0.10)
            window(w * 1.15, y, min(Ho * 0.215, w * 2.6), 2, False, 0.45, posts=True)
            if near:
                ledge_rail(w * 0.85, y)
            W = min(b * 0.52, 5.8)
            h = Ho * 0.56 if Ho > 24 else Ho * 0.48
            if not near:
                return o.opening(M, a, d, u, W, low - 0.2, low + h, 2, HOLE, frame=W * 0.11, proud=0.35, sill=False, fine=False)
            foot = passages.behind(M, a, d, u, W, low)["foot"]  # it goes down to the ground before it, though the floor of the front lies higher
            W = min(b * 0.47, max(W * 0.8, (low + h - foot) * 0.37))
            way = passages.behind(M, a, d, u, W, low)
            o.opening(M, a, d, u, W, foot, low + h, 2, None, frame=W * 0.11, proud=0.35, sill=False)
            passages.passage(M, a, d, u, W, low + h, **way)
            M.__dict__.setdefault("ways", []).append((o.at(a, d, u), W, way["foot"]))
            if near:
                v = low + h - W * 0.5
                for e in (-1, 1):  # what the arch springs from: a flat column with its capital and a ledge
                    x = u + e * W * 0.66
                    with of_wall(M, False):
                        o.pilaster(M, a, d, x, W * 0.19, foot, v - W * 0.13, 0.42, rich=True)
                    o.moulding(M, [o.at(a, d, x - W * 0.13), o.at(a, d, x + W * 0.13)], [(0.42, v - W * 0.13), (0.46, v - W * 0.07), (0.5, v - W * 0.06), (0.8, v - W * 0.02), (0.8, v + W * 0.02), (0, v + W * 0.02)])
                M.ledge(o.at(a, d, u - W * 0.05), o.at(a, d, u + W * 0.05), low + h - 0.05, low + h + W * 0.17, 0.62)
                if not way["through"]:
                    k = len(M.P)
                    o.balustrade(M, [o.at(a, d, u - W / 2, -0.5), o.at(a, d, u + W / 2, -0.5)], foot, h=1.2, fine=True, every=9, near_=True)
                    M.bores[-1][-1][1:] = [len(M.P)]


def _room(j, d, F, far: float) -> float:
    """How far it is from a front to the wheels or to the next wall, nine metres at the most; none where the street itself climbs along the front, up to the floor: a theater on Broadway has no flight of steps for that."""
    if j.edges is None:
        return 9.0
    q = np.asarray(j.poly.exterior.coords)
    if len(q) - 1 != len(j.edges):
        return 9.0
    along, mid = np.diff(q, axis=0), (q[1:] + q[:-1]) / 2
    front = (np.abs(along @ d) > .9 * np.hypot(*along.T)) & (np.hypot(*along.T) > 2) & (mid @ F > far - 6)
    if front.any() and np.asarray(j.edges)[front, 2:4].max() > j.ground - .4:
        return 0.0
    return float(min((np.asarray(j.edges)[front, 4] + mid[front] @ F - far).min(), 9.0)) if front.any() else 9.0


def crowned(M, m, s, cols, look) -> bool:
    """What lies on a row of columns: the beam with its frieze, and under a gable the pediment with its mouldings. They were a plain box and the end of a roof."""
    on = [x for x in cols if abs(x.eave - m.foot) < 1.2 and -1 < (u := np.array(x.poly.centroid.coords[0]) - np.array(s.a)) @ np.array(s.d) < s.L + 1 and -4 < u @ np.array(o.out(s.d)) < 1]
    if len(on) < 4 and not (m.kind == roofs.GABLE and len(cols) > 7 and s.L > 2 and len([x for x in cols if abs(x.eave - m.foot) < 1.2 and x.poly.distance(m.poly) < 1]) > 3):
        return False
    a, e = s.a, o.at(s.a, s.d, s.L)
    W = float(np.ptp(np.asarray(m.poly.exterior.coords)[:, :2] @ np.array(s.d)))
    gable = m.kind == roofs.GABLE and m.peak - m.eave > .12 * W and s.peak - s.eave > .1 * s.L
    if not gable and not (s.L > 6 and len(on) > 3 and m.kind == roofs.FLAT and .6 < m.eave - m.foot < 6):
        return False
    if gable:  # one gable from end to end, though the middle of the porch may stand a step before the rest
        d, n = np.array(s.d), np.array(o.out(s.d))
        q = np.asarray(m.poly.exterior.coords)[:, :2]
        if (q @ n).max() - np.array(a) @ n > .15:
            return True
        a, e = (tuple(d * v + n * (np.array(s.a) @ n)) for v in ((q @ d).min(), (q @ d).max()))
    H = min(.22 * max(x.eave - x.foot for x in on), 2.6)
    if not gable:
        h = min(H, m.eave - m.foot)
        if m.eave - h > m.foot + .05:
            M.upright(a, e, m.foot, m.eave - h + .02, m.eave - h + .02, BLANK)
        o.entablature(M, [a, e], m.eave - h, h, .1, dentils=True, own=look.grand)
        return True
    h = min(H, .3 * (m.peak - m.foot))
    o.entablature(M, [a, e], m.foot, h, .3, dentils=True, own=look.grand)
    with of_wall(M):
        o.pediment(M, a, e, m.foot + h, m.peak - m.foot - h - .1, .3, 0, ledge=h * .8)
    return True


def podium(M, j, A, m, S, cols) -> bool:
    """A platform before a great front that carries its columns: one goes up to it by steps, all round where it is round and else on the side
    that looks away from the building. The map draws the platform alone (St Paul's stood behind a bare wall as high as a man)."""
    g = j.ground
    if not (m.role == "body" and m.kind == roofs.FLAT and m.foot < g + .5 and .8 < m.eave - g < 4.5 and m.poly.area > 50):
        return False
    if not any(x.foot < m.eave + 1.5 and x.eave > m.eave + 4 and m.poly.buffer(.6).contains(x.poly.centroid) for x in cols) or m.eave > max(x.eave for x in A) - 8:
        return False
    house = shapely.union_all([x.poly for x in A if x.role == "body" and x.eave > m.eave + 4 and x.foot < g + 1 and x.poly.area > 40])
    if house.is_empty:
        return False
    c = m.poly.centroid
    v = np.array([c.x - house.centroid.x, c.y - house.centroid.y])
    v /= max(float(np.hypot(*v)), 1e-6)
    S = [s for s in S if not s.party]
    broad = max((s for s in S if np.dot(o.out(s.d), v) > .6), key=lambda s: s.L, default=None)
    if broad is None:
        return False
    xy = np.asarray(m.poly.exterior.coords)[:, :2]
    square = sum(s.L for s in S if np.dot(s.d, broad.d) > .95) > .55 * np.ptp(xy @ np.array(broad.d))
    low = j.base  # the ground at its own foot, not at the lowest corner of the whole church
    q = np.asarray(j.poly.exterior.coords)[:, :2]
    if j.edges is not None and len(q) - 1 == len(j.edges) and len(at := [y for y, p_ in zip(np.asarray(j.edges)[:, 2], q) if m.poly.distance(shapely.Point(p_)) < 4]):
        low = max(low, float(min(at)))
    done, drop = False, m.eave - (low - .1)
    n = max(4, int(round(drop / .165)))
    for q in [[broad]] if square else chains(S):
        if q:
            k = max(q, key=lambda s: s.L)
            F, d = np.array(o.out(k.d)), np.array(k.d)
            w = float((xy @ F).max())
            room = max(_room(replace(j, ground=1e9), d, F, w), 5.0) if square else 8.0  # (whoever set columns on a platform left room for its steps)
            tread = min(.34, (room - .6) / n)
            if tread < .24:
                continue
            on = np.array([np.dot(x.poly.centroid.coords[0], d) for x in cols if x.foot < m.eave + 1.5 and m.poly.buffer(.6).contains(x.poly.centroid)])
            path, closed = ([tuple(d * u + F * w) for u in (max((xy @ d).min(), on.min() - 2.6), min((xy @ d).max(), on.max() + 2.6))], False) if square else path_of(q)  # one flight before all its columns, though the middle may stand a step before the rest
            r = drop / n
            turns, M.__dict__["turns"] = M.__dict__.get("turns"), None  # (its ends are cut square)
            o.moulding(M, path, [(tread * n + .3, j.base - .4), (tread * n + .3, low - .1 + r)] + [t for i in range(1, n) for t in ((tread * (n - i), low - .1 + r * i), (tread * (n - i), low - .1 + r * (i + 1)))] + [(-.4, m.eave + .01)], closed)
            M.__dict__["turns"] = turns or []
            done = True
    return done


def steps(M, j, S, F, drop):
    """Broad steps up to a floor that lies above the ground before it, across the whole front."""
    if not S:
        return
    d = np.array([-F[1], F[0]])  # along the front, left to right from outside
    p = np.array([v for s in S for v in (s.a, o.at(s.a, s.d, s.L))])
    u, w = p @ d, p @ F
    if u.max() - u.min() < 6:
        return
    n = int(min(drop / 0.17, 20))
    r, y = drop / n, j.ground - drop
    far = w.max()
    # they end where the sidewalk begins (in New York a flight ran out into the wheels): treads as narrow as stairs may have, and hardly a landing at their foot
    if (room := _room(j, d, F, far) - 1.5) < 0:
        return
    tread, last = max(.28, min(.36, (room - .4) / n)), max(.3, min(1.5, room - .36 * n))
    P = lambda x, y: tuple(d * x + F * y)
    x0, x1 = u.min(), u.max()
    for c, wide, foot in M.__dict__.get("ways", ()):  # they end before a passage that goes in from the ground beside them
        if foot < j.ground - 1 and w.max() - np.dot(c, F) < 6:
            v, k = float(np.dot(c, d)), wide * 0.8 + tread * n + last
            x0, x1 = (max(x0, v + k), x1) if v - x0 < x1 - v else (x0, min(x1, v - k))
    if x1 - x0 < 6:
        return
    if np.dot(P(1, 0), S[0].d) < 0:
        x0, x1 = x1, x0
    q = [P(x0, far - 3), P(x0, far), P(x1, far), P(x1, far - 3)]
    o.moulding(M, q, [(tread * n + last, j.base - 0.4), (tread * n + last, y + r - 0.02)] + [v for i in range(n) for v in ((tread * (n - i) + last * (i == 0), y + r * (i + 1) - 0.02), (tread * (n - i - 1), y + r * (i + 1) - 0.02))][1:])


STEP = 0.55  # how far the ledge over a giant flat column steps out, in half widths of that


def stepped(path, closed: bool, blocks: list[tuple[float, float, float, float]], corners=()):
    """A path that steps out over the columns: `blocks` are (x, z, half the width, how far). `corners` are those a flat column stands beside: (x, z, the way that
    column's wall looks, half its width twice over, how far); the ledge steps out over them too, and what runs round the corner starts that much further out."""
    P = [np.array(p, float) for p in path]
    for i in range(len(P) - 1 if closed else len(P) - 2, 0 if not closed else -1, -1):  # a point on a straight line is none
        a, b = P[i] - P[i - 1], P[(i + 1) % len(P)] - P[i]
        if len(P) > 2 and a @ b > 0 and abs(a[0] * b[1] - a[1] * b[0]) < 0.04 * np.hypot(*a) * np.hypot(*b):
            P.pop(i)
    out_ = []
    k = len(P)
    beside = lambda p: next(((np.array(w), wide, far) for x, z, w, wide, far in corners if math.hypot(p[0] - x, p[1] - z) < 0.3), None)
    many = k if closed else k - 1
    for i in range(many):
        p, r = P[i], P[(i + 1) % k]
        L = float(np.hypot(*(r - p)))
        d = (r - p) / max(L, 1e-9)
        n = np.array(o.out(d))
        far = [0.0, 0.0]  # how far this wall's own ledge stands out at either end
        for e, q in enumerate((p, r)):
            if (c := beside(q)) and L > 0.05:
                if c[0] @ n > 0.9 and L > 2 * c[1]:
                    far[e] = c[2]
                elif abs(c[0] @ d) > 0.9:  # it comes round the corner to that wall
                    if e:
                        r = r + d * c[2]
                    else:
                        p = p - d * c[2]
        if L < 3 and not any(far):
            for q in (p, r):
                if not out_ or math.dist(out_[-1], q) > 0.02:
                    out_.append(tuple(q))
            continue
        L = float(np.hypot(*(r - p)))
        got = []
        for x, z, half, much in blocks:
            v = np.array([x, z]) - p
            if abs(v @ n) < 2.6 and -half < v @ d < L + half:
                got.append((max(float(v @ d) - half, 0.0), min(float(v @ d) + half, L), much))
        ends = 0.0 if not closed and k == 2 else 2.2  # at a corner the ledges of both walls need their room
        cut = {0.0, L, *(u for g in got for u in g[:2] if ends < u < L - ends)}
        for e, u in ((0, 0.0), (1, L)):
            if far[e]:
                wide = beside(p if not e else r)[1]
                cut |= {wide if not e else L - wide}
                got.append((0.0, wide, far[e]) if not e else (L - wide, L, far[e]))
        cut = sorted(cut)
        rise = [max([f for u0, u1, f in got if u0 - 0.01 <= (a + b) / 2 <= u1 + 0.01], default=0.0) for a, b in zip(cut, cut[1:])]
        for i in range(1, len(rise) - 1):
            if cut[i + 1] - cut[i] < 0.9:  # no slit between two that all but touch
                rise[i] = max(rise[i], min(rise[i - 1], rise[i + 1]))
        if ends:
            rise[0] = rise[0] if far[0] else 0.0
            rise[-1] = rise[-1] if far[1] else 0.0
        for a, b, f in zip(cut, cut[1:], rise):
            for u in (a, b):
                q = tuple(p + d * u + n * f)
                if not out_ or math.dist(out_[-1], q) > 0.02:
                    out_.append(q)
    if closed and len(out_) > 2 and math.dist(out_[0], out_[-1]) < 0.02:
        out_.pop()
    return [tuple(float(v) for v in q) for q in out_]


def finish(M, j, C, y1: float, q: Order, look, front_, near=True, rail=True, statues=0.0, seed=0):
    """What runs along a whole chain of walls: plinth, entablature, the cornice at the top, a rail, figures."""
    p, closed = path_of(C)
    g = j.ground
    low = max(max(s.low for s in C), g)
    cy = g + q.columns
    L = sum(s.L for s in C)
    if L < 1.5 or y1 - low < 1.5:
        return
    big = near and L > 4
    if low < g + 1 and near:
        t = min(1.4, q.columns * 0.06)
        with of_wall(M, True if look.grand else M.plain):
            o.moulding(M, p, [(0.22, j.base - 0.4), (0.22, g + t), (0.0, g + t + 0.12)], closed)
        if q.base and y1 > g + q.base:  # (over a low platform it had hung in the air)
            yb = g + q.base
            o.moulding(M, p, [(0, yb - 0.35), (0.16, yb - 0.25), (0.22, yb - 0.05), (0.22, yb), (0, yb + 0.06)], closed)
    elif low < g + 1 and q.base and y1 > g + q.base:  # the plain sides keep the band over the ground storey
        for s in joined(C):
            if s.L > .3:
                M.ledge(s.a, o.at(s.a, s.d, s.L), g + q.base - .3, g + q.base, .16, ends=False)
    if low < cy - 1.5 and y1 > cy - 0.5:
        wings = M.__dict__.get("wings", ()) if look.grand and front_ else ()
        ends = M.__dict__.get("ends", ()) if look.grand else ()
        if wings or ends:  # out over each giant flat column, and round the corner that one stands beside
            p = stepped(p, closed, [(*c, 1.3 * q.r, STEP * q.r) for c in wings], ends)
            M.__dict__.setdefault("turns", []).extend(t for t in (p[0], p[-1]) for c in ends if math.dist(t, (c[0] + c[2][0] * c[4], c[1] + c[2][1] * c[4])) < 0.6)
        M.__dict__.setdefault("friezes", []).append([*p, p[0]] if closed else p)
        o.entablature(M, p, cy, min(q.high, max(y1 - cy, 0.6)), q.r * 0.42, closed, dentils=big and bool(front_), back=STEP * q.r if wings or ends else 0.0, fine=(bool(front_) or L < 60) and L < 420, own=look.grand)
        if y1 - cy - q.high > 1.5:
            k = min(0.09 * (y1 - cy - q.high), 0.9) + 0.2
            o.cornice(M, p, y1, k, k * 0.9, closed)
    else:
        o.cornice(M, p, y1, min(0.6, (y1 - low) * 0.12), 0.4, closed)
    if rail and near:
        h = float(np.clip(0.045 * (y1 - g), 0.9, 1.9))
        r = [tuple(np.array(v) - m * 0.35) for v, m in zip(p, o.mitre(p, closed))]
        o.balustrade(M, r, y1, h, closed, fine=bool(front_), every=max(3.2, q.bay) * (2 if L > 200 else 1))
        if statues:
            for s in C:
                if s.L < 3 or front_ and np.dot(o.out(s.d), front_) < 0.7:
                    continue
                n = max(1, round(s.L / q.bay))
                nn = o.out(s.d)
                own = [(x - s.a[0]) * s.d[0] + (z - s.a[1]) * s.d[1] for x, z in M.__dict__.get("stands", ()) if abs((x - s.a[0]) * nn[0] + (z - s.a[1]) * nn[1]) < 4]
                own = [x for x in own if -0.5 < x < s.L + 0.5]
                for i, x in enumerate(own or [i * s.L / n for i in range(n + 1)]):
                    if i in (0, n) and s.L < 6 and not own or not o.afford(M, "statues", 1, 28):
                        continue
                    c = o.at(s.a, s.d, min(max(x, 0.6), s.L - 0.6), -0.35)
                    stood = M.__dict__.setdefault("stood", [])
                    if any(math.hypot(c[0] - x, c[1] - z) < (0.4 if own else 0.6) * q.bay for x, z in stood):
                        continue
                    stood.append(c)
                    o.statue(M, c, y1 + h, statues, math.atan2(nn[0], nn[1]), seed + M.spent["statues"], fine=statues > 3.5)


def portico(M, j, a, d, L, g, h, look, k=None, deep=2.8, u=None):
    """Columns before a front, with their own steps, entablature, pediment and roof. h is from the ground to the top of the entablature."""
    u = L / 2 if u is None else u
    up = min(0.9, h * 0.08)
    hc = (h - up) / 1.19
    r = hc / 19.5
    k = k or (8 if L > 34 and hc > 9 else 6 if L > 15 else 4)
    W = min(L * 0.96, hc * 0.40 * k)
    y0 = g + up
    for i in range(k):
        o.column(M, o.at(a, d, u + W * ((i + 0.5) / k - 0.5), deep), y0, y0 + hc, r, look.columns, d)
    A0, B0, A1, B1 = (o.at(a, d, u + s * W / 2, t) for s, t in ((-1, 0), (1, 0), (-1, deep + r * 0.9), (1, deep + r * 0.9)))
    o.entablature(M, [A0, A1, B1, B0], y0 + hc, hc * 0.19, 0.02, dentils=True)
    n = max(2, round(up / 0.16))
    for i in range(n):
        t = 0.34 * i
        M.box(o.at(a, d, u, (deep + r * 1.6 + t) / 2), d, (W / 2 + 0.3 + t, (deep + r * 1.6 + t) / 2), j.base - 0.5, y0 - up * i / n, TRIM)
    M.level([A0, A1, B1, B0], y0 + hc, TRIM, up=False)
    y = y0 + hc * 1.19
    rise = W * 0.125
    o.pediment(M, A1, B1, y, rise, 0, hc * 0.055)
    m = o.at(a, d, u, 0)
    for s, e0, e1 in ((-1, A0, A1), (1, B0, B1)):
        q = o.at(a, d, u, deep + r)
        o.pane(M, [(e0[0], y, e0[1]), (e1[0], y, e1[1]), (q[0], y + rise, q[1]), (m[0], y + rise, m[1])], PITCHED, (m[0], y - 50, m[1]))
    for v in (A1, B1):
        o.finial(M, o.at(v, d, 0, -0.3), y, hc * 0.12)


def drums(A: list) -> list:
    """A dome that is mapped as a cap on slices of wall gets the slices for its drum, so that it can have columns round it."""
    for m in [m for m in A if m.role == "drum" and m.cap]:
        while True:
            q = next((q for q in A if q is not m and q.role in ("body", "deck") and q.kind == roofs.FLAT and ms.rounded(q.poly) and abs(q.eave - m.foot) < .7 and .5 < m.poly.area / q.poly.area < 1.3 and q.poly.centroid.distance(m.poly.centroid) < 1.5), None)
            if q is None or q.foot < m.foot - 25:
                break
            m.foot = q.foot
            A = [t for t in A if t is not q]
    return A


def raise_palace(j, M, look, rng):
    near, parts = j.near, j.tags.get("parts")
    measured = False
    if j.laser is not None and len(j.laser[2]) >= 10:
        measured = True
        A = []
        for b in B.shape(j, rng)[0]:
            xy = np.asarray(b.poly.exterior.coords)[:, :2]
            if b.poly.area > 6:
                A.append(ms.Mass(b.poly, j.base - 0.4 if not b.extra else float(b.planes[0][2]) - 3.0, float(np.min(b.top(*xy.T))), b.planes, b.kind))
    elif parts:
        A = ms.from_parts(j, parts, j.height)
    else:
        A = []
        for b in B.shape(j, rng)[0]:
            xy = np.asarray(b.poly.exterior.coords)[:, :2]
            A.append(ms.Mass(b.poly, j.base - 0.4 if not j.min_height else j.ground + j.min_height, float(np.min(b.top(*xy.T))), b.planes, b.kind))
    if measured and parts:  # the laser sees a dome as a bump on the roof; the map knows it for one
        top = max(m.peak for m in A)
        A += [m for m in ms.from_parts(j, parts, j.height) if m.role not in ("column", "body") and m.foot > min(top, j.ground + j.height) - 6 or m.role == "body" and m.foot > j.ground + .6 * j.height and ms.compact(m.poly) > .7 and m.peak > top - 2]
    A = drums(A)
    if not A:
        return None
    if look.what == "colonnade" and not any(m.role == "column" for m in A):
        return stoa(j, M, A, look)
    if (hall := on_piers(j, A)) is not None:
        return broletto(j, M, A, hall, look)
    return raise_masses(j, M, A, look, rng, measured)


def raise_masses(j, M, A, look, rng, measured=False):
    if look.what == "church" and look.grand and j.near and not measured:
        A = porches(j, M, arms(j, M, A, look), look)
    from . import churches
    near, g = j.near, j.ground
    E = ms.outline_edges(j)
    cols = [m for m in A if m.role == "column"]
    cols = cols if len(cols) > 3 else []  # a stray one or two say nothing of where the front is, or how high its order
    spots = np.array([(m.poly.centroid.x, m.poly.centroid.y) for m in cols]) if cols else np.zeros((0, 2))
    solid = [m for m in A if m.role in ("body", "deck")]
    if not solid:
        solid = [m for m in A if m.role not in ("column", "pole")] or A
    main = max(solid, key=lambda m: m.poly.area * max(m.eave - max(m.foot, g), 0.1))
    top = main.eave - g
    low = [m for m in cols if m.foot < g + 5]
    M.__dict__["columns"] = len(cols)  # (nine carved leaf by leaf had left nothing for the Pantheon's other forty)
    colonnade = len(low) > 24 or len(cols) > 24 and not look.grand  # (those round a drum are no colonnade: the Pantheon's porch had bare posts for columns)
    if len(low) > 3 and look.grand:
        spots = np.array([(m.poly.centroid.x, m.poly.centroid.y) for m in low])
    reach = [m.eave - g for m in cols if m.foot < g + 5]
    order = float(np.median(reach)) if reach and not colonnade else None
    q = Order(top, order if order and order < 0.95 * top else None)
    # figures along the top count in a mapped height
    figure = float(np.clip(0.105 * top, 1.8, 5.7)) if look.statues and near and top > 20 and j.tags.get("height") and not measured and not colonnade and not (order and order > .75 * top) else 0.0
    saints = j.tags.get("saints") or ()
    if j.tags.get("arm") and near:  # its height leaves the figures out, as the colonnade's does; those the map knows (landmarks.things) stand there already, and the row goes on
        figure = 3.2
        M.__dict__.setdefault("stood", []).extend(saints)
    elif len(saints) > 2:
        figure = 0.0
    elif figure:
        drop, line = figure + 1.6, main.eave
        for m in A:
            if m.role == "column":
                continue
            if m.foot > line - 1:
                m.foot -= drop
                if m.kind != roofs.FLAT and not m.cap and m.role == "body":  # a roof stands on its walls: it comes down with them, and no gable looks over the front
                    m.eave -= drop
                    m.planes = m.block.planes = [(a, b, c - drop) for a, b, c in m.planes]
            if m.kind == roofs.FLAT and not m.cap and abs(m.eave - line) < 1.5:
                m.eave -= drop
                m.planes = m.block.planes = [(0, 0, m.eave)]
    # which way it faces: to its mapped columns, else to the street
    ctr = np.array([main.poly.centroid.x, main.poly.centroid.y])
    front = j.tags.get("arm")
    if front:
        front = np.array(front)
    elif len(cols) and not colonnade:
        v = spots.mean(0) - ctr
        front = v / max(np.hypot(*v), 1e-6)
    elif j.edges is not None and len(j.edges) == len(E[2]):
        w = E[2] * (j.edges[:, 0] == B.FRONT)
        if w.sum() > 0:
            i = int(np.argmax(w))
            front = np.array(o.out(E[1][i]))
    if front is None:
        a = roofs.principal(j.poly)[0]
        front = np.array([-math.sin(a), math.cos(a)])
    for m in A:
        m.tags = {**m.tags, "front": tuple(front)}
    # what the map hangs in the air stands on the roof under it, if that is close; over columns it is a porch, and may
    for m in A:
        if m.role in ("body", "deck", "drum") and m.foot > g + 6 and not (len(spots) and shapely.contains_xy(m.poly.buffer(1), *spots.T).any()):
            under = [x.eave for x in A if x is not m and x.role in ("body", "deck") and x.eave < m.foot + .3 and x.poly.intersection(m.poly).area > .6 * m.poly.area]
            if under and .3 < m.foot - max(under) < 9:
                m.foot = max(under) - .1
    # a gable on columns has its roof back to the wall behind it, though the map draws its end alone (St Paul's: one saw the sky over the upper porch)
    for m in [m for m in A if cols and m.kind == roofs.GABLE and m.foot > g + 6 and m.peak - m.eave > 1.5 and m.poly.area < 400]:
        if sum(abs(x.eave - m.foot) < 1.2 and x.poly.distance(m.poly) < 1 for x in cols) > 3:
            c = m.poly.centroid
            walls = [x.poly for x in A if x.role == "body" and x is not m and x.foot < g + 1 and x.eave > m.foot - 7 and x.poly.area > 200]
            if walls:
                to = shapely.union_all(walls).centroid
                v = np.array([to.x - c.x, to.y - c.y])
                e = shapely.oriented_envelope(m.poly)
                box = np.asarray(e.exterior.coords)[:3]
                k = max((u / max(float(np.hypot(*u)), 1e-6) * t for u in np.diff(box, axis=0) for t in (1, -1)), key=lambda u: float(u @ v))
                half = float((box @ k).max()) - (c.x * k[0] + c.y * k[1])
                gap = min(q.distance(shapely.Point(c.x + k[0] * half, c.y + k[1] * half)) for q in walls)  # behind its middle: towers may touch its ends
                if .5 < gap < 12 and e.area < 1.25 * m.poly.area:
                    m.poly = shapely.union_all([shapely.affinity.translate(e, *(k * (gap + .6))), m.poly]).convex_hull
    # behind a ring of columns under a dome stands the wall of its drum, though the map leaves it out: one saw the sky through the Pantheon's
    for m in [m for m in A if m.role == "drum" and m.cap]:
        r = math.sqrt(m.poly.area / math.pi)
        ring = [x for x in cols if x.foot > g + 10 and x.eave < m.eave and r * .9 < x.poly.centroid.distance(m.poly.centroid) < 1.7 * r]
        if len(ring) > 7:
            m.foot = min(m.foot, min(x.foot for x in ring))
    # a porch belongs before the dome, or else in the middle of the front
    middle = next((m.poly.centroid for m in sorted(A, key=lambda m: -m.poly.area) if m.role == "drum" and m.cap), main.poly.centroid)
    along = np.array([-front[1], front[0]])
    M.inside = (shapely.union_all([m.poly for m in A if m.role not in ("column", "pole") and m.foot < g + 0.5 * top]), j, E)
    had, temple, runs, doorstep = False, [], [], []
    for m in A:
        c = (m.poly.centroid.x, m.poly.centroid.y)
        if m.role == "pole":
            under = next((x for x in A if x.role == "lantern" and x.poly.distance(m.poly.centroid) < 0.5), None)
            if under is not None and near and (r := math.sqrt(under.poly.area / math.pi) * 0.86) > 2.4:  # the ball is the great lantern's own
                b = min(under.peak, m.eave - 0.85 * r)
                o.cross(M, c, b, m.eave - b, (front[1], -front[0]), "latin" if look.cross == "none" else look.cross, ball=False)
                continue
            b = max((x.peak for x in A if x is not m and x.role != "pole" and x.poly.distance(m.poly.centroid) < 0.5), default=m.foot)
            if m.eave - b > 0.8:
                o.cross(M, c, b - 0.1, m.eave - b, (front[1], -front[0]), "latin" if look.cross == "none" and look.what == "church" else look.cross)
            continue
        if m.role == "column":
            H = m.eave - max(m.foot, g)
            r = max(math.sqrt(m.poly.area / math.pi), H / 20.5)
            foot = m.foot if m.foot > g + 1 or colonnade else g
            if colonnade and (look.what != "church" or not j.near):
                pier(M, c, foot, m.eave, r)
            else:
                o.column(M, c, foot, m.eave, r, look.columns, (front[1], -front[0]))
            continue
        if m.role == "lantern":
            r = math.sqrt(m.poly.area / math.pi) * 0.86
            over = min((x.eave for x in A if x.role == "pole" and x.poly.distance(m.poly.centroid) < 0.5), default=1e9)
            (o.great_lantern(M, c, r, m.foot - 0.6, min(m.peak, over - 0.85 * r) - m.foot + 0.6) if near and r > 2.4 else o.lantern(M, c, r, m.foot - 0.6, m.peak - m.foot + 0.6, 12, o.SHEET, near))
            continue
        if m.role == "tower" and (m.cap or m.kind != roofs.FLAT) or m.role == "drum" and m.cap:
            if m.role == "tower":
                churches.tower(j, M, A, m, look, front, rng)
            else:
                churches.cupola(j, M, A, m, look, front)
            continue
        S = ms.sides(j, A, m, E, M, BLANK)
        M.__dict__.setdefault("turns", []).extend(t.a for s in S for t in S if math.dist(o.at(s.a, s.d, s.L), t.a) < 0.1 and np.dot(o.out(s.d), t.d) < -0.5)
        ms.roof(j, M, m, 0.0, near)
        if m.foot > g + 1:
            with of_wall(M, look.grand or M.plain):
                ms.soffit(M, m)
        if g + 2.4 < m.foot < g + 9 and (m.role == "body" and m.eave - m.foot > 2.5 or m.role == "deck" and colonnade) and (not colonnade or j.where in HALLS):
            undercroft(j, M, A, m, S)
        H = m.eave - max(m.foot, g)
        if colonnade and (m.role == "deck" or m.foot > g + 2.5 and H < 6):
            for C in chains(S):
                p, closed = path_of(C)
                if m.role == "deck":
                    o.entablature(M, p, m.foot, H, 0.12, closed)
                    if look.statues:
                        r = [tuple(np.array(v) - k * 0.5) for v, k in zip(p, o.mitre(p, closed))]
                        o.moulding(M, r, [(0.25, m.eave), (0.25, m.eave + 0.2), (0.12, m.eave + 0.25), (0.12, m.eave + 0.95), (0.25, m.eave + 1.0), (0.25, m.eave + 1.15), (-0.25, m.eave + 1.15), (-0.25, m.eave)], closed)
                else:
                    o.cornice(M, p, m.eave, min(0.7, H * 0.3), 0.4, closed)
            continue
        if near and cols and podium(M, j, A, m, S, cols):
            continue
        runs += [(m, S, C, any(np.dot(o.out(s.d), front) > 0.85 and s.L > 6 for s in C)) for C in chains(S)]
    porch = [(abs(float((np.array(o.at(s.a, s.d, s.L / 2)) - (middle.x, middle.y)) @ along)), id(m), s.a) for m, S, C, ahead in runs for s in joined(C)
             if not s.party and s.L > 15 and s.low < g + 1.5 and float(np.dot(o.out(s.d), front)) > .85 and m.eave - g > .75 * top]
    porch = min(porch, default=None)
    runs.sort(key=lambda r: not r[3])  # the front first: what one building may cost is spent there, and the rest gets plainer
    for m, S, C, ahead in runs:
        y1 = min(s.eave for s in C)
        for s in sorted(joined(C), key=lambda s: -float(np.dot(o.out(s.d), front))):
            if s.party:
                continue
            ahead_ = float(np.dot(o.out(s.d), front)) > 0.85
            near = j.near and (ahead_ or len(M.T) < 15000)
            f = ahead_ and s.L > 5 and (s.face == B.FRONT or len(cols) or m is main) or s.face == B.FRONT and s.L > 9 and not len(cols) and o.afford(M, "fronts", 1, 4)
            if ahead_ and s.low < g + 1 or ahead_ and f and m.foot - g < 0.95 * top:
                doorstep.append(s)
            axes, hollow, t = None, 0.0, s
            if near and cols and m.foot > g + 6 and s.L > 2 and crowned(M, m, s, cols, look):
                continue
            if len(spots) and not colonnade and m.eave - g > (order or 0) + 1:  # columns on this very wall
                rel = spots - np.array(s.a)
                u, off = rel @ np.array(s.d), rel @ np.array(o.out(s.d))
                on = (u > -1.0) & (u < s.L + 1.0) & (np.abs(off) < 2.2)
                axes = sorted(float(np.clip(x, 0, s.L)) for x in u[on]) or None
            deep = axes and len(axes) > 3 and m.eave - m.foot < 4 and min((x.poly.distance(shapely.Point(*o.at(s.a, s.d, s.L * k))) for k in (.3, .5, .7) for x in A if x.role == "body" and x.foot < g + 1 and x.eave > g + 8), default=0) > 2.5  # only a beam lies on them and the nearest wall stands well behind: a porch one walks into (not St Peter's, whose attic is a wall)
            if m.foot > g + 2.5 and f and not deep:
                if order and order > 18 and axes or m.foot - g < 0.45 * top and not axes:
                    # nothing that high stands free: there is a wall behind the columns, or an arch under the wing
                    k = -max(order or 0, 10) / 20.5 * 0.55 if axes else 0.0
                    a = o.at(s.a, s.d, 0, k)
                    M.upright(a, o.at(a, s.d, s.L), j.base - 0.4, m.foot + 0.1, m.foot + 0.1, BLANK)
                    hollow = 0.0 if axes else m.foot - g
                    if hollow and look.grand and near and s.low < g + 1:
                        with of_wall(M):
                            t = min(1.4, q.columns * 0.06)
                            o.moulding(M, [s.a, o.at(s.a, s.d, s.L)], [(0.22, j.base - 0.4), (0.22, g + t), (0.0, g + t + 0.12)])
                    t = Side(a if axes else s.a, s.d, s.L, g, s.eave, s.peak, False, s.face, s.i)
                    if axes:  # the wall over the entablature is dressed where it stands, the wall under it further in
                        wall(M, j, t, m.foot, Order(order, order * 0.999), look, True, near, axes)
                        t = None
                        wall_attic(M, s, g + q.columns + q.high, y1, q, axes, look.grand and near)
                        e = o.at(s.a, s.d, s.L)
                        p, back = [s.a, e], 0.0
                        if look.grand and near and len(axes) > 5:  # it steps out over the columns, and once more over the four in the middle that carry the gable
                            on = [(x, float(v)) for x, v in zip(u[on], off[on])]
                            on.sort()
                            far = float(np.clip(np.median([v for _, v in on]) + 0.43 * q.r, 0.35 * q.r, 1.1 * q.r))
                            k = (len(on) - 4) // 2
                            side = lambda c, half, by: (*o.at(s.a, s.d, (c[0][0] + c[-1][0]) / 2), (c[-1][0] - c[0][0]) / 2 + half * q.r, by)
                            blocks = [side(c, 1.3, far) for c in (on[:k], on[-k:]) if c] + [side(on[k:len(on) - k], 1.6, far + 0.4 * q.r)]
                            p, back = stepped(p, False, blocks), far
                            M.__dict__["steps out"] = far + 0.4 * q.r
                        M.__dict__.setdefault("friezes", []).append(p)
                        o.entablature(M, p, g + q.columns, q.high, q.r * 0.42, dentils=True, back=back, own=look.grand)
                        temple += [(o.at(s.a, s.d, x), y1, s.d) for x in axes if 1 < x < s.L - 1]
                else:
                    axes = None
            if t is not None:
                wall(M, j, t, y1, q, look, f, near, axes, hollow=hollow, rng=rng)
            if f and look.portico and near and not len(cols) and not had and porch and porch[1:] == (id(m), s.a) and q.columns < 17:
                had = True
                portico(M, j, s.a, s.d, s.L, g, q.columns + q.high, look, deep=min(3.2, q.columns * 0.3))
        if ahead and figure and look.grand and (at := M.__dict__.pop("bells", None)):  # a clock on the roof over each window that bells hang in
            for c, y in at:
                c = tuple(np.array(c) - np.array(front) * 0.9)
                M.__dict__.setdefault("stood", []).append(c)
                o.clock_group(M, c, y, figure * 1.85, tuple(front))
        if any(s.eave - max(s.low, g) > 2.4 for s in C):
            near = j.near and (ahead or len(M.T) < 20000)
            finish(M, j, C, y1, q, look, tuple(front) if ahead else None, near, rail=m.kind == roofs.FLAT and m.role != "drum" and y1 - max(min(s.low for s in C), g) > 5, statues=figure if ahead and m.eave > g + 0.8 * top else 0.0, seed=j.seed % 7)
    y = g + q.columns + q.high
    if len(temple) >= 4 and min(t[1] for t in temple) - y > 3:  # a temple front over the four middle columns
        d = np.array(temple[0][2])
        P = np.array([t[0] for t in temple])
        u, w = np.sort(P @ d), P @ np.array(o.out(d))
        x = 1.6 * q.r + 0.5 * (u[len(u) // 2 + 1] - u[len(u) // 2 - 2])
        mid = 0.5 * (u[len(u) // 2 - 1] + u[len(u) // 2]) if len(u) % 2 == 0 else u[len(u) // 2]
        a, b = (tuple(d * v + np.array(o.out(d)) * w.max()) for v in (mid - x, mid + x))
        from .landmarks import inscribed
        if (text := inscribed(j.tags)) and M.__dict__.get("friezes"):
            k = np.array(o.out(d)) * (q.r * 0.42 + 0.06)
            z = np.array(a) @ d
            Q = np.array([*P, *M.__dict__.get("wings", ())]) if look.grand else P  # it runs on over the wings as far as the last giant flat column
            e, n = Q @ d, np.array(o.out(d))
            flush = []  # how far out the ledge the letters stand on is, along the front
            for path in M.__dict__.get("friezes", ()):
                for p, r in zip(path, path[1:]):
                    (u0, v0), (u1, v1) = ((np.array(c) @ d, np.array(c) @ n) for c in (p, r))
                    if u1 - u0 > 0.2 and abs(v1 - v0) < 0.05 * (u1 - u0) and abs(v0 - w.max()) < 4:
                        out_ = float(np.hypot(*k))  # the face stands this far before the line, and is as much wider at a break
                        flush.append((u0 - out_, u1 + out_, v0, v1))

            def depth(x):  # of the pieces there, or nearest to it, the one in front
                u0, u1, v0, v1 = max(flush, key=lambda f: (-max(f[0] - x, x - f[1], 0.0), f[2] + f[3]))
                return v0 + (v1 - v0) * float(np.clip((x - u0) / (u1 - u0), 0, 1))
            far = 1.3 * q.r if look.grand else 1.1 * q.r
            across = float(e.max() - e.min()) + 2 * far
            o.inscribe(M, tuple(np.array(a) + k), d, float(0.5 * (e.max() + e.min()) - z), y - q.high * 0.645, q.high * 0.31, text, room=0.985 * across,
                       back=lambda x: float(w.max() - depth(x + z)))
        beyond = q.r * 0.8 + M.__dict__.get("steps out", 0.0)
        if not (look.grand and j.near):
            o.pediment(M, a, b, y, min(0.36 * x, (min(t[1] for t in temple) - y) * 0.85), beyond, q.high * 0.22)
        else:
            rise = min(0.47 * (x + 0.42 * q.high), (min(t[1] for t in temple) - y) * 0.82) - 0.34 * q.high
            n = np.array(o.out(d))
            with of_wall(M):  # its slopes are of the wall's stone and carry what the ledge under it does
                o.pediment(M, a, b, y, rise, beyond, 0, ledge=q.high)
            e0 = rise * 0.42 * q.high / (x + 0.42 * q.high)  # its field is of the wall's stone
            f = [(*(c := d * v + n * (w.max() + beyond + 0.05)), y + e) for v, e in ((mid - x, 0.02), (mid + x, 0.02), (mid + x, e0), (mid, rise), (mid - x, e0))]
            M.face([(p[0], p[2], p[1]) for p in f], (n[0], 0, n[1]), BLANK, [(0.0, 0.0), (2 * x, 0.0), (2 * x, e0), (x, rise), (0.0, e0)])
            with of_wall(M):
                o.arms(M, tuple(d * mid + np.array(o.out(d)) * (w.max() + beyond + 0.1)), y + 0.01 * rise, 0.97 * rise, o.out(d))
    if j.near and not colonnade and g - j.base > 0.5:
        steps(M, j, doorstep, front, min(g - j.base, 4.5))
    passages.open_all(M)
    tops = [m for m in A if m.role not in ("column", "pole", "lantern") and not m.cap]
    # mostly flat, it is under felt or gravel, not under copper by the acre
    return max(m.peak for m in A), measured, sum(m.poly.area for m in tops if m.kind == roofs.FLAT) > .6 * sum(m.poly.area for m in tops)


def free(M, c, d, y, w) -> bool:
    """Whether nothing hangs yet where something w wide is to hang on an upper wall: masses of one building overlap, and each is dressed by itself."""
    had = M.__dict__.setdefault("hung", [])
    if any(math.hypot(c[0] - x, c[1] - z) < (w + v) / 2 - 0.05 and abs(y - t) < 2 and d[0] * e[0] + d[1] * e[1] > .9 for x, z, e, t, v in had):
        return False
    had.append((*c, d, y, w))
    return True


def wall_attic(M, s: Side, y0, y1, q: Order, axes, grand=False):
    """Over an order that the map placed: square windows between the columns' lines, and flat strips on them."""
    A = y1 - y0
    if A < 2.5:
        return
    if grand:
        pale(M, s.a, s.d, s.L, y0, y1)
    g = [0.0] + [x for x in axes if 1 < x < s.L - 1] + [s.L]
    wide = [x1 - x0 for x0, x1 in zip(g, g[1:]) if x1 - x0 - q.r * 1.8 > 2.2]
    for x0, x1 in zip(g, g[1:]):
        if grand and len(g) > 5 and abs((x0 + x1) / 2 - s.L / 2) < 0.06 * s.L:
            continue  # behind the great gable
        if x1 - x0 - q.r * 1.8 > 2.2 and free(M, o.at(s.a, s.d, (x0 + x1) / 2), s.d, y0, min((x1 - x0) * 0.32, A * 0.36) + 0.7):  # not where the strips on either side leave no wall for it
            eye = A > 6 and x1 - x0 > 0.93 * max(wide) and min(wide) < 0.8 * max(wide)
            w1 = min((x1 - x0) * 0.36, A * 0.42) if eye else min((x1 - x0) * 0.32, A * 0.36)
            attic_window(M, s.a, s.d, (x0 + x1) / 2, w1, y0 + A * (0.25 if eye else 0.24), y0 + A * (0.52 if eye else 0.60), A, PALE if grand else 0.0, grand)
            if eye:
                gable(M, s.a, s.d, (x0 + x1) / 2, w1 + 1.7, y0 + A * 0.60)
    for x in (min(max(x, q.r), s.L - q.r) for x in axes):
        if not free(M, o.at(s.a, s.d, x), s.d, y0, q.r * 1.8):
            continue
        if grand:
            attic_pier(M, s.a, s.d, x, q, y0, y1, A, True)
            continue
        o.pilaster(M, s.a, s.d, x, q.r * 1.8, y0 + 0.05, y1 - A * 0.1, 0.3, rich=False)
        head(M, s.a, s.d, x, q, A, y1 - A * 0.1)


PALE = 0.06  # how far the paler stone of a grand attic lies before the wall


def pale(M, a, d, L, y0, y1):
    """A grand attic is of the columns' stone, not the wall's."""
    n = o.out(d)
    p, q = o.at(a, d, 0, PALE), o.at(a, d, L, PALE)
    M.face([(p[0], y0, p[1]), (q[0], y0, q[1]), (q[0], y1, q[1]), (p[0], y1, p[1])], (n[0], 0, n[1]), TRIM)


def attic_window(M, a, d, u, w, y0, y1, A, off=0.0, grand=False, bells=False):
    """A low window over a great order. A grand one has ears at the corners of its frame, and where bells hang a flat strip on either side of it."""
    f = min(0.36, w * 0.12) if grand else 0.28
    o.opening(M, a, d, u, w, y0, y1, 0, HOLE, frame=f, proud=0.24 if grand else 0.2, o=off)
    if not grand:
        return
    for e in (-1, 1):
        for y in (y0 - f * 0.9, y1 - f * 0.2):
            x = u + e * (w / 2 + f * 1.45)
            M.ledge(o.at(a, d, x - f * 0.5, off), o.at(a, d, x + f * 0.5, off), y, y + f * 1.35, 0.24)
        if bells:
            x = u + e * (w / 2 + f * 3.4)
            o.pilaster(M, a, d, x, f * 1.9, y0 - A * 0.06, y1 + A * 0.12, 0.34, rich=False)
    if bells:
        o.moulding(M, [o.at(a, d, u - w / 2 - f * 4.8), o.at(a, d, u + w / 2 + f * 4.8)], [(0.3, y1 + A * 0.12), (0.36, y1 + A * 0.145), (0.62, y1 + A * 0.16), (0.62, y1 + A * 0.18), (0, y1 + A * 0.185)])
        h, r, c = y1 - y0, w * 0.27, o.at(a, d, u, off + 0.05)  # a great bell and the beam it hangs from; a rail before it
        M.ledge(o.at(a, d, u - w / 2, off), o.at(a, d, u + w / 2, off), y1 - h * 0.17, y1 - h * 0.08, 0.12, kind=TIMBER, ends=False)
        turn = math.atan2(o.out(d)[1], o.out(d)[0]) - math.pi / 2
        o.lathe(M, c, [(r, y0 + h * 0.20), (r * 0.98, y0 + h * 0.24), (r * 0.80, y0 + h * 0.36), (r * 0.66, y0 + h * 0.54), (r * 0.60, y0 + h * 0.70), (r * 0.42, y0 + h * 0.79), (r * 0.12, y0 + h * 0.83)], 18, IRON, start=turn, sweep=math.pi, crease=0.9)
        M.ledge(o.at(a, d, u - w / 2, off), o.at(a, d, u + w / 2, off), y0 + h * 0.13, y0 + h * 0.155, 0.1, kind=IRON, ends=False)
        for i in range(1, 9):
            x = u + w * (i / 9 - 0.5)
            M.ledge(o.at(a, d, x - 0.02, off), o.at(a, d, x + 0.02, off), y0, y0 + h * 0.13, 0.09, kind=IRON, ends=False)


def attic_pier(M, a, d, u, q: Order, ey, y1, A, grand=False):
    """A flat column of a great attic with what is carved on it. On a grand one the cornice steps out over it, and its foot on the ledge below."""
    if not grand:
        o.pilaster(M, a, d, u, q.r * 1.7, ey + 0.05, y1 - A * 0.12, max(0.1, q.r * 0.2), rich=False)
        return head(M, a, d, u, q, A, y1 - A * 0.12)
    w, k = q.r * 1.75, max(0.2, q.r * 0.36)
    y = y1 - A * 0.12
    o.strip(M, a, d, u, w * 1.45, ey + 0.05, y1 - 0.1, k * 0.45)  # it stands before a broader one
    o.pilaster(M, a, d, u, w, ey + 0.05, y, k, rich=False)
    for s in (-1, 1):  # a raised edge round its field
        M.ledge(o.at(a, d, u + s * w * 0.41 - 0.05), o.at(a, d, u + s * w * 0.41 + 0.05), ey + A * 0.12, y - A * 0.05, k + 0.05, ends=True)
    c = min(0.09 * A, 0.9) + 0.2
    o.moulding(M, [o.at(a, d, u - w * 0.6), o.at(a, d, u + w * 0.6)], [(k * 0.9, y), (k * 0.9, y1 - c), (k + c * 0.32, y1 - c), (k + c * 0.36, y1 - c * 0.55), (k + c * 0.72, y1 - c * 0.4), (k + c * 0.9, y1 - c * 0.15), (k + c * 0.9, y1), (0, y1 + 0.02)])
    head(M, a, d, u, q, A, y, k)


def head(M, a, d, u, q: Order, A, y, out=0.3):
    """What is carved under the ledge of a great attic's flat columns; the ledge's top at y."""
    if A > 6 and q.r > 0.8 and o.afford(M, "heads", 1100, 40000):
        h = min(q.r * 1.7, A * 0.2)
        o.carved(M, "fs", o.at(a, d, u, out), y - q.r * 0.5 - h, o.out(d), (h, h, h))


def gable(M, a, d, u, w, y):
    """Over the attic windows of the wide bays: a low gable broken in the middle, where a round eye sits in its wreath, and a moulded sill under it all."""
    r, rise, k, n = w * 0.115, w * 0.22, 0.26, o.out(d)
    P = lambda x, yy, q: (*(v := o.at(a, d, u + x, q))[:1], yy, v[1])
    o.moulding(M, [o.at(a, d, u - w / 2 - 0.2), o.at(a, d, u + w / 2 + 0.2)], [(0.3, y - 0.12), (0.42, y - 0.1), (0.62, y - 0.02), (0.62, y + 0.08), (0, y + 0.1)])
    for e in (-1, 1):
        x0, x1 = e * (w / 2 + 0.22), e * r * 1.75
        y0, y1 = y + 0.08, y + 0.08 + rise * (1 - 3.5 * r / w)
        M.face([P(x0, y0, 0.32), P(x1, y0, 0.32), P(x1, y1, 0.32)][::e * -1], (n[0], 0, n[1]), TRIM)
        q = [(0.34, 0), (0.62, k * 0.35), (0.72, k), (0, k * 1.15)]
        A, B = [P(x0, y0 + v, t) for t, v in q], [P(x1, y1 + v, t) for t, v in q]
        for i in range(3):
            o.pane(M, [A[i], B[i], B[i + 1], A[i + 1]], TRIM, P((x0 + x1) / 2, (y0 + y1) / 2 + k * 0.4, 0.1))
        M.face([P(x1, y0, 0), P(x1, y0, 0.32), P(x1, y1, 0.34), *B[1:]][::e], (-d[0] * e, 0, -d[1] * e), TRIM)  # where it breaks off
    c, m = y + 0.1 + r * 1.42, 18
    R = lambda t, rr, q: P(math.cos(t) * rr, c + math.sin(t) * rr, q)
    T = [i * o.TAU / m for i in range(m)]
    M.face([R(t, r, 0.2) for t in T], (n[0], 0, n[1]), IRON)  # open to the dark behind it: a pane that small would only flash
    ring = [(1.0, 0.2), (1.0, 0.46), (1.12, 0.5), (1.16, 0.62), (1.34, 0.68), (1.50, 0.58), (1.54, 0.3), (1.54, 0)]
    for i, (t, z) in enumerate(zip(T, T[1:] + T[:1])):
        f, g = (1 + 0.035 * (j % 2) for j in (i, i + 1))  # the leaves of the wreath
        for h, ((r0, q0), (r1, q1)) in enumerate(zip(ring, ring[1:])):
            f0, g0, f1, g1 = (v if 3 <= x <= 5 else 1.0 for v, x in ((f, h), (g, h), (f, h + 1), (g, h + 1)))
            mid = (t + z) / 2 if z > t else t + math.pi / m
            o.pane(M, [R(t, r * r0 * f0, q0), R(z, r * r0 * g0, q0), R(z, r * r1 * g1, q1), R(t, r * r1 * f1, q1)], TRIM, R(mid, r * 1.27, 0.2) if h else R(mid, r * 1.3, 0.33))


def pier(M, c, y0, y1, r, sides=10):
    """One of hundreds of columns: a square foot, a smooth shaft, a capital, and no more."""
    H = y1 - y0
    M.box(c, (1, 0), (r * 1.35, r * 1.35), y0 - 0.3, y0 + r * 0.45, TRIM)
    o.lathe(M, c, [(r * 1.28, y0 + r * 0.45), (r, y0 + r * 0.9), (r * 0.84, y1 - r * 0.75), (r * 1.2, y1 - r * 0.35)], sides, TRIM, crease=0.5)
    M.box(c, (1, 0), (r * 1.25, r * 1.25), y1 - r * 0.38, y1, TRIM, under=True)


HALLS = {"east_europe", "germany", "low", "france", "alps", "italy"}  # where a market hall's columns carry arches, and no beam (Bernini's in Rome have their own outline, and none of this)


def on_piers(j, A):
    """The storey of a hall that stands on open arches, if the map says so: nearly the whole outline hangs in the air, and under it are a few piers and nothing else."""
    big = max(A, key=lambda m: m.poly.area)
    A[:] = [m for m in A if not (m is not big and m.poly.area > .6 * big.poly.area and m.eave < big.foot - .8 and len(A) > 5)]  # (what was put there because the map left the ground empty)
    rest = [m for m in A if m is not big and m.foot < j.ground + 1]
    if not (j.where in B.fa.OLD_WORLD and 2.4 < big.foot - j.ground < 9 and big.poly.area > .8 * j.poly.area and 3 < big.eave - big.foot < 22):
        return None
    ok = len(rest) >= 4 and all(m.poly.area < 40 and m.eave < big.foot + .8 for m in rest) and sum(m.poly.area for m in rest) < .35 * big.poly.area
    return big if ok and len(rest) >= len(A) - 3 else None


def broletto(j, M, A, big, look):
    """The town halls of the Middle Ages, and the market halls: arches one walks through, over them one great room with a broad window of three lights in every bay, and a low roof."""
    from types import SimpleNamespace
    from . import gothic
    W0 = SimpleNamespace(w=lambda u, v: (u, v), y=0.0, e=np.array([1.0, 0.0]))
    y0, T = j.base - .4, 1.1
    posts = [np.asarray(m.poly.exterior.coords)[:, :2] for m in A if m is not big and m.foot < j.ground + 1]
    for m in A:
        if m is not big:
            ms.sides(j, [m], m, None, M, BLANK)
    big.poly = big.poly.simplify(.6)  # (it has a corner at every pier)
    for s in ms.sides(j, [big], big):
        W = gothic.Wall(M, W0, s.a, o.at(s.a, s.d, s.L))
        xs = np.linspace(0, s.L, 33)
        line = shapely.LineString([(x, float(big.top(*o.at(s.a, s.d, x, -.05)))) for x in xs]).simplify(.05)
        wall = shapely.Polygon([(0, y0), (s.L, y0), *np.asarray(line.coords)[::-1]])
        if s.party or s.L < 3.5:
            W.plate(wall, 0, -T, BLANK)
            continue
        taken = [(0.0, 1.0), (s.L - 1.0, s.L)]  # where piers stand along this side
        for q in posts:
            u, off = (q - np.array(s.a)) @ np.array(s.d), (q - np.array(s.a)) @ np.array(o.out(s.d))
            if off.max() > -1.8 and u.max() > 0 and u.min() < s.L:
                taken.append((max(u.min() - .05, 0), min(u.max() + .05, s.L)))
        taken.sort()
        gaps, far = [], 0.0
        for a, b in taken:
            if a - far > 1.8:
                gaps.append((far, a))
            far = max(far, b)
        if not gaps or max(b - a for a, b in gaps) > 11:
            n = max(1, round(s.L / 7.5))
            gaps = [(i * s.L / n + .75, (i + 1) * s.L / n - .75) for i in range(n)]
        holes, rooms = [], []
        for l, r in gaps:
            holes.append(gothic.lancet((l + r) / 2, r - l, y0 - .5, big.foot - .45, 11))
            c, H = (l + r) / 2, s.eave - big.foot
            w = min(.62 * (r - l), .72 * H, 4.8)
            if w > 1.3:
                rooms.append((c, w, big.foot + .2 * H, s.eave - .13 * H))
        W.plate(wall.difference(shapely.union_all(holes + [gothic.lancet(*q) for q in rooms])), 0, -T, BLANK)
        for g in holes:
            W.plate(gothic.rib(g, .38).intersection(shapely.box(-1, big.foot - 3.4, s.L + 1, big.foot)), .1, 0, TRIM)
        for q in rooms:
            gothic.window(W, *q, many=3 if q[1] > 2.2 else 2, deep=.7)
        W.ledge(big.foot + .1, .22, .3)
        W.plate(shapely.box(0, y0, s.L, big.foot).difference(shapely.union_all(holes)), -T, -T - .02, BLANK)
        n = max(2, round(s.L / .8))
        if j.near and s.peak < s.eave + .6:  # little arches carry the eaves
            for i in range(n):
                W.box((i + .3) * s.L / n, (i + .7) * s.L / n, s.eave - .75, s.eave - .3, 0, .28, TRIM)
            W.box(0, s.L, s.eave - .3, s.eave, 0, .34, TRIM)
    ms.roof(j, M, big, .5, j.near)
    ms.soffit(M, big)
    return big.peak, False, True


def undercroft(j, M, A, m, S) -> None:
    """The openings under a storey that the map hangs in the air over a way through: arches on piers, all along, and no square hole (Cracow's Cloth Hall)."""
    from types import SimpleNamespace
    from . import gothic
    under = shapely.union_all([x.poly for x in A if x is not m and x.foot < j.ground + 1 and x.role not in ("column", "pole") and x.eave > m.foot - 1] or [shapely.Polygon()])
    W0 = SimpleNamespace(w=lambda u, v: (u, v), y=0.0, e=np.array([1.0, 0.0]))
    y0, y1 = j.base - .4, m.foot + .05
    posts = np.array([x.poly.centroid.coords[0] for x in A if x.role == "column"]).reshape(-1, 2)
    for s in S:
        rel = posts - np.array(s.a)
        off = rel @ np.array(o.out(s.d))
        us = np.sort((rel @ np.array(s.d))[(np.abs(off) < 1.6) & (rel @ np.array(s.d) > -.6) & (rel @ np.array(s.d) < s.L + .6)])
        us = us[np.r_[True, np.diff(us) > 1.2]] if len(us) else us
        if len(us) > 1:  # columns the map knows: from one to the next
            back = float(np.median(off[np.abs(off) < 1.6]))
            for u0, u1 in zip(us, us[1:]):
                b = u1 - u0
                if b > 9:
                    continue
                W = gothic.Wall(M, W0, o.at(s.a, s.d, u0, back + .3), o.at(s.a, s.d, u1, back + .3))
                spring = y1 - .4 - (b - .6) / 2
                W.plate(shapely.box(0, spring, b, y1).difference(gothic.round_(b / 2, b - .6, spring - 1, y1 - .4)), 0, -.6, BLANK)
            continue
        n = max(2, int(s.L / .4))
        free = [not under.intersects(shapely.Point(*o.at(s.a, s.d, (i + .5) * s.L / n, -.6))) for i in range(n)]
        i = 0
        while i < n:
            k = i
            while k < n and free[k]:
                k += 1
            L = (k - i) * s.L / n
            if L > 2.2:
                W = gothic.Wall(M, W0, o.at(s.a, s.d, i * s.L / n), o.at(s.a, s.d, k * s.L / n))
                bays = max(1, round(W.L / min(max(3.0, .8 * (y1 - y0)), 4.6)))
                b = W.L / bays
                pier_ = min(.24 * b, .9)
                holes = [gothic.round_((q + .5) * b, b - pier_, y0 - .1, y1 - .45) for q in range(bays)]
                W.plate(shapely.box(0, y0, W.L, y1).difference(shapely.union_all(holes)), 0, -.7, BLANK)
                if j.near:
                    for q in range(bays + 1):
                        c = o.at(W.a, W.d, min(max(q * b, pier_ / 2), W.L - pier_ / 2), .02)
                        spring = y1 - .45 - (b - pier_) / 2
                        M.box(c, tuple(W.d), (pier_ / 2 + .07, .12), spring - .22, spring, TRIM, under=True)
            i = max(k, i + 1)


def arms(j, M, A, look) -> list:
    """A long thin bent strip of a great church's outline is a colonnade with the sky between its columns, no wall (the Kazan Cathedral's reach round a whole square)."""
    out = []
    for m in A:
        if m.role not in ("nave", "body") or m.poly.area < 2500 or m.foot > j.ground + 2:
            out.append(m)
            continue
        cut = m.poly.difference(m.poly.buffer(-8).buffer(8.4))
        bent = [g for g in getattr(cut, "geoms", [cut]) if g.area > 250 and g.length > 90 and g.convex_hull.area > 1.2 * g.area]
        if not bent:
            out.append(m)
            continue
        for g in bent:
            g = g.simplify(.15)
            stoa(replace(j, poly=g, height=min(.86 * (m.eave - j.ground), 17.0)), M, [], look)
        left = m.poly.difference(shapely.union_all(bent)).buffer(-.3).buffer(.3, join_style="mitre").simplify(.7)
        body = max(getattr(left, "geoms", [left]), key=lambda g: g.area)
        c, way = body.centroid, shapely.union_all(bent).convex_hull.centroid
        way = np.array([way.x - c.x, way.y - c.y]) / max(math.hypot(way.x - c.x, way.y - c.y), .1)
        ring = np.asarray(body.exterior.coords)[:, :2]
        ends = []
        for a, b in zip(ring, ring[1:]):
            L = float(np.hypot(*(b - a)))
            if L > 12:
                d = (b - a) / L
                if body.contains(shapely.Point(o.at(a, d, L / 2, .5))):
                    a, d = b, -d
                if np.array(o.out(d)) @ way > .8:
                    ends.append((float((a + d * L / 2) @ way), a, d, L))
        if len(bent) > 1 and ends:  # what they lead to: columns under a gable, in the middle of the square
            _, a, d, L = max(ends, key=lambda q: q[0])
            portico(M, j, tuple(a), tuple(d), L, j.ground, .97 * (m.eave - j.ground), look, deep=5.0)
        out += [replace(m, poly=g) for g in sorted(getattr(left, "geoms", [left]), key=lambda g: -g.area) if g.area > 40]
    return out


def porches(j, M, A, look) -> list:
    """Broad shallow blocks under gables, set against a domed church's walls from the ground up, are its porticoes (all four of St Isaac's had been solid)."""
    out = []
    for m in A:
        q = np.asarray(m.poly.minimum_rotated_rectangle.exterior.coords)[:4, :2]
        e = np.hypot(*(np.roll(q, -1, 0) - q).T)
        k = int(np.argmax(e))
        W, deep = float(e[k]), float(e[(k + 1) % 4])
        rest = shapely.union_all([n.poly for n in A if n is not m and n.foot < j.ground + 2 and n.eave > j.ground + .7 * (m.eave - j.ground)])
        if m.role in ("body", "nave") and m.kind != roofs.FLAT and m.foot < j.ground + 2 and W > 20 and 5 < deep < 22 and W > 1.7 * deep and m.poly.area > .93 * W * deep and rest.area > 4 * m.poly.area:
            sides = ((q[k], q[(k + 1) % 4]), (q[(k + 2) % 4], q[(k + 3) % 4]))
            for a, b in sides + tuple((b, a) for a, b in sides):  # the long side at the church's wall; the other three stand free
                d = (b - a) / W
                if m.poly.contains(shapely.Point(o.at(a, d, W / 2, deep / 2))) and rest.distance(shapely.Point(o.at(a, d, W / 2, -1.5))) < .3 and rest.distance(shapely.Point(o.at(a, d, W / 2, deep + 2))) > 1:
                    h = min(.9 * (m.eave - j.ground), .5 * W)
                    up = min(.9, h * .08)
                    hc = (h - up) / 1.19
                    n = 8 if W > 34 else 6
                    wide, front = min(W * .96, hc * .4 * n), deep - 1.6 - hc / 19.5
                    portico(M, j, tuple(a), tuple(d), W, j.ground, h, look, k=n, deep=front)
                    for t in np.arange(front - hc * .3, 2.2, -hc * .3):  # two more rows behind the first, at its ends
                        for i in (0, 1, n - 2, n - 1):
                            o.column(M, o.at(a, d, W / 2 + wide * ((i + .5) / n - .5), float(t)), j.ground + up, j.ground + up + hc, hc / 19.5, look.columns, tuple(d))
                    M.__dict__.setdefault("fronts", []).append((tuple(a), tuple(d), W, h))
                    break
            else:
                out.append(m)
            continue
        out.append(m)
    return out


def stoa(j, M, A, look):
    """A colonnade the map drew as one outline: rows of columns along its edges under an entablature and a low roof."""
    g, H = j.ground, max(j.height, 4.0)
    hc = H * 0.82
    r = hc / 17
    L = 0.0
    for ring in roofs.rings(j.poly.buffer(-r * 1.6)) if not j.poly.buffer(-r * 1.6).is_empty and j.poly.buffer(-r * 1.6).geom_type == "Polygon" else []:
        ln = shapely.LinearRing(ring)
        L += ln.length
        n = max(4, round(ln.length / max(hc * 0.36, 1.8)))
        for i in range(min(n, 160)):
            p = ln.interpolate(i * ln.length / n)
            pier(M, (p.x, p.y), g, g + hc, r) if n > 30 else o.column(M, (p.x, p.y), g, g + hc, r, look.columns)
    m = ms.flat(j.poly, g + hc, g + H)
    ms.sides(j, [m], m, None, M, TRIM)
    ms.roof(j, M, m, 0.0, j.near)
    ms.soffit(M, m)
    for ring in roofs.rings(j.poly):
        o.entablature(M, ring, g + hc, H - hc, 0.05, True)
    return g + H, False, True
