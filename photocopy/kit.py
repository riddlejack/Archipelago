"""What a bridge is put together from: a mesh of what is solid, and a list of its members.

A member is one straight piece of steel, rope or railing: two ends, a width, a height and a sort. The viewer draws each as one
instance (viewer/src/bridges.ts), lays rivets, lacing or pickets on it, and once it is thinner than a pixel draws it a pixel wide
and as faint as it is thin. So a hanger a mile off is a faint unbroken line, and never a row of dots.

`Kit` takes the same calls as buildings.Mesh, so everything in ornament.py can build with it. What a kind of surface is made of
is looked up in `wear` as each face comes in, and a bridge may change that on the way: granite here, dressed stone there.
"""

from __future__ import annotations

import math
from typing import NamedTuple

import numpy as np

from .buildings import ACCENT, BLANK, BRICKS, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM, Mesh
from .facades import linear

# what a face is made of, as the shader counts them
ROCK, STONE, CONCRETE, PLATE, SLATE, METAL, GOLD, PANE, WOOD, BRICK, RUBBLE, PLASTER, TILE, GLAZING, STOREYS, PRECAST, MIRROR, STEEL, MARBLE, INLAY, JALI, CARVED, LICHEN, SOIL, LIT, FAIENCE = range(26)
# sorts of members. BOX: riveted plates on all sides. LACED: two solid sides, the others flat bars crossing. OPEN: all four sides laced. ROLLED: an I or a channel. PLANK: a board. ROD: round and smooth. PIERCED: a panel of quatrefoils. HEWN: cut from stone or timber, so no rivets and no rust
BOX, LACED, OPEN, ROLLED, BAR, ROPE, CABLE, RAIL, NET, FENCE, PLANK, ROD, PIERCED, HEWN = range(14)
ROUND, FLAT = (ROPE, CABLE, ROD), (RAIL, NET, FENCE)
CELL = 480.0  # metres to a side of what is drawn in one go
MEMBER = 12  # numbers a member
FRONTS = 32  # a stuff from here up is a row of windows laid out by hand: the number of its Front, plus this
MOST_FRONTS = 220  # of them in one world: a stuff is one byte


class Front(NamedTuple):
    """How the windows of a tower are laid out, where STOREYS is too plain: a stuff of its own, so that no wall has to know of it but the shader."""

    bay: float = 3.0  # metres from the middle of one pier to the next. A wall holds a whole number of them, with half a pier at each corner
    pier: float = .6  # how wide a pier is
    storey: float = 3.7
    band: float = 1.2  # how much of a storey is wall, below the window
    foot: float = 0.0  # how high over its own ground the first storey begins
    deep: float = .25  # how far the glass is set back behind the piers
    sunk: float = 0.0  # and the bands: 0 as far out as the piers, 1 as far back as the glass
    bars: int = 1  # sheets of glass between two piers
    glass: str = "#5b6a72"  # what the panes tint the sky they give back
    bands: str = ""  # the colour of the bands, if not the wall's own

    def row(self) -> list[float]:
        g, b = linear(self.glass), linear(self.bands) if self.bands else (-1, -1, -1)
        return [round(float(v), 4) for v in (self.bay, self.pier, self.storey, self.band, self.foot, self.deep, self.sunk, self.bars, *g, 0, *b, 0)]


class Kit(Mesh):
    def __init__(self, wear: dict | None = None, water: float | None = None):
        super().__init__()
        self.wear = dict(wear or {})
        self.water = -1e4 if water is None else float(water)
        self.S, self.C, self.G, self.F = [], [], [], []  # stuff, colour, how large its pieces are (metres), the height of the water it stands in
        self.members: list[tuple] = []
        self.wound: list[tuple] = []  # (first corner, how many) of curved surfaces that say themselves how far across each corner lies, in U

    def dress(self, kind, k):
        stuff, colour, size = self.wear.get(kind) or self.wear.get(BLANK) or (CONCRETE, "#a9a59c", 0)
        self.S += [stuff] * k
        self.C += [colour] * k
        self.G += [size] * k
        self.F += [0.0 if isinstance(stuff, Front) else self.water] * k  # storeys are counted from the ground a tower stands on (things.moved)

    def bar(self, p, q, w, h=None, sort=BOX, kind=ACCENT, up=None, along=0.0, size=0.0):
        """A member from p to q. `up` is the way its height runs, as near as it can; `along` where its rivets start counting."""
        p, q = np.asarray(p, float), np.asarray(q, float)
        d = q - p
        l = float(np.linalg.norm(d))
        if l < .02:
            return
        d /= l
        u = np.array([0, 1.0, 0]) if up is None else np.asarray(up, float)
        if abs(float(u @ d)) > .985:
            u = np.array([1.0, 0, 0]) if abs(d[0]) < .7 else np.array([0, 0, 1.0])
        u = u - d * float(u @ d)
        u /= np.linalg.norm(u)
        # its turn about its own axis, from the way the shader would take by itself
        r0, u0 = frame(d)
        turn = math.atan2(float(u @ -r0), float(u @ u0))
        self.members.append((*p, float(w), *q, float(w if h is None else h), int(sort), (self.wear.get(kind) or (0, "#8a8f90", 0))[1], turn, float(size or along)))

    def join(self, o: "Kit") -> None:
        n = len(self.P)
        self.wound += [(a + n, m) for a, m in getattr(o, "wound", ())]
        for k in ("P", "N", "U", "K", "R", "S", "C", "G", "F"):
            getattr(self, k).extend(getattr(o, k))
        self.T += [(a + n, b + n, c + n) for a, b, c in o.T]
        self.members += o.members


def frame(d):
    """Right and up of a member that runs along d: the shader has the same lines."""
    r = np.array([-d[2], 0.0, d[0]])
    l = np.linalg.norm(r)
    r = np.array([1.0, 0, 0]) if l < 1e-3 else r / l
    return r, np.cross(r, d)


def _cells(x, z):
    return np.floor(np.asarray(x) / CELL).astype(np.int64) * 100003 + np.floor(np.asarray(z) / CELL).astype(np.int64)


def _hue(c) -> int:
    h = c.lstrip("#")
    return int(h[:6], 16)


def lighter(kit: Kit, least: float) -> Kit:
    """What is left of a great work seen from far off: its members that are `least` metres long, and of its body every face and curved sheet that measures as much."""
    kit.members = [m for m in kit.members if math.dist(m[:3], m[4:7]) >= least]
    if not kit.T:
        return kit
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    P, T = np.asarray(kit.P, float), np.asarray(kit.T, np.int64)
    k, of = connected_components(coo_matrix((np.ones(2 * len(T), np.int8), (np.r_[T[:, 0], T[:, 1]], np.r_[T[:, 1], T[:, 2]])), (len(P), len(P))), directed=False)
    low, high = np.full((k, 3), np.inf), np.full((k, 3), -np.inf)
    np.minimum.at(low, of, P)
    np.maximum.at(high, of, P)
    keep = (high - low).max(1)[of] >= least
    new = np.cumsum(keep) - 1
    kit.wound = [(int(new[a]), m) for a, m in kit.wound if keep[a]]
    for name in ("P", "N", "U", "K", "R", "S", "C", "G", "F"):
        setattr(kit, name, [v for v, stays in zip(getattr(kit, name), keep) if stays])
    kit.T = [tuple(t) for t in new[T[keep[T[:, 0]]]].tolist()]
    return kit


def pack(kit: Kit) -> dict | None:
    """Arrays for the bundle: triangles and members, each sorted into squares of the plan so that what is out of sight costs nothing."""
    out: dict = {}
    if kit.T:
        P, T = np.asarray(kit.P, np.float32), np.asarray(kit.T, np.int64)
        mid = P[T].mean(1)
        key = _cells(mid[:, 0], mid[:, 2])
        o = np.argsort(key, kind="stable")
        T, key = T[o], key[o]
        first = np.flatnonzero(np.r_[True, key[1:] != key[:-1]])
        spans = []
        for a, b in zip(first, [*first[1:], len(T)]):
            q = P[T[a:b].ravel()]
            spans.append([a * 3, (b - a) * 3, *q.min(0), *q.max(0)])
        # round shafts tell the shader how far round they each corner is, so that courses and blocks run on from one flat to the next
        N, arc = np.asarray(kit.N, np.float32), np.full(len(P), -1e6, np.float32)
        bend = np.minimum.reduce([(N[T[:, i]] * N[T[:, (i + 1) % 3]]).sum(1) for i in range(3)])
        turns = T[(bend < .9995) & (bend > .85) & (np.abs(N[T][:, :, 1]).max(1) < .85)].ravel()
        arc[turns] = -np.asarray(kit.U, np.float32)[turns, 0]
        for a, m in getattr(kit, "wound", ()):
            arc[a:a + m] = np.asarray(kit.U[a:a + m], np.float32)[:, 0]
        fronts = {f: i for i, f in enumerate(dict.fromkeys(s for s in kit.S if isinstance(s, Front)))}
        S = np.array([(FRONTS + fronts[s] if fronts[s] < MOST_FRONTS else STOREYS) if isinstance(s, Front) else s for s in kit.S])
        own = np.isin(S, (TILE, GLAZING, STOREYS, INLAY, FAIENCE)) | (S >= FRONTS) | (np.asarray(kit.F) < -2.5e4)  # rows of tiles and of panes are told where they lie, whichever way their face looks
        arc[own] = np.asarray(kit.U, np.float32)[own, 0]
        C = {c: linear(c) for c in set(kit.C)}
        col = np.array([C[c] for c in kit.C])
        out |= dict(position=P, normal=np.round(np.asarray(kit.N, float) * 127).astype(np.int8), stuff=S.astype(np.uint8),
                    colour=np.round(np.sqrt(np.clip(col, 0, 1)) * 255).astype(np.uint8), size=np.round(np.asarray(kit.G, float) * 50).clip(0, 255).astype(np.uint8),
                    water=np.asarray(kit.F, np.float32), arc=arc, index=T.astype(np.uint32), spans=np.asarray(spans, np.float32))
        if fronts:
            out["fronts"] = [f.row() for f in fronts][:MOST_FRONTS]
    if kit.members:
        M = np.zeros((len(kit.members), MEMBER), np.float32)
        for i, m in enumerate(kit.members):
            M[i, :8] = m[:8]
            M[i, 8:] = m[8], _hue(m[9]), m[10], m[11]
        sort = M[:, 8].astype(int)
        shape = np.where(np.isin(sort, ROUND), 1, np.where(np.isin(sort, FLAT), 2, 0))
        key = _cells((M[:, 0] + M[:, 4]) / 2, (M[:, 2] + M[:, 6]) / 2)
        thick = np.where(shape == 2, 9.0, np.maximum(M[:, 3], M[:, 7]))
        o = np.lexsort((-thick, key, shape))
        M, shape, key = M[o], shape[o], key[o]
        first = np.flatnonzero(np.r_[True, (key[1:] != key[:-1]) | (shape[1:] != shape[:-1])])
        spans = []
        for a, b in zip(first, [*first[1:], len(M)]):
            q, r = M[a:b][:, [0, 1, 2, 4, 5, 6]].reshape(-1, 3), float(np.max(M[a:b][:, [3, 7]]))
            spans.append([a, b - a, int(shape[a]), *(q.min(0) - r), *(q.max(0) + r)])
        out |= dict(members=M, groups=np.asarray(spans, np.float32))
    return out or None


def solid(m: dict | None, least: float = .1) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """All of it as plain triangles: corners, triples, a linear colour a corner. For exports and for what a camera sees; members thinner than `least` are left out."""
    P, T, C, n = [], [], [], 0
    if m and "index" in m:
        P, T, C, n = [np.asarray(m["position"], float)], [np.asarray(m["index"], np.int64).reshape(-1, 3)], [(np.asarray(m["colour"], float) / 255) ** 2], len(m["position"])
    if m and "members" in m:
        M = np.asarray(m["members"], float)
        M = M[(np.maximum(M[:, 3], M[:, 7]) >= least)]
        if len(M):
            a, b = M[:, :3], M[:, 4:7]
            d = (b - a) / np.linalg.norm(b - a, axis=1)[:, None]
            r = np.column_stack([-d[:, 2], np.zeros(len(d)), d[:, 0]])
            l = np.linalg.norm(r, axis=1)
            r = np.where(l[:, None] < 1e-3, [1.0, 0, 0], r / np.maximum(l, 1e-6)[:, None])
            u = np.cross(r, d)
            c, s = np.cos(M[:, 10])[:, None], np.sin(M[:, 10])[:, None]
            r, u = r * c + u * s, u * c - r * s
            hues = np.array([linear(f"#{int(v):06x}") for v in M[:, 9]])
            sort = M[:, 8].astype(int)
            for flat in (False, True):
                on = np.isin(sort, FLAT) == flat
                if not on.any():
                    continue
                w, h = r[on] * M[on, 3:4] / 2, u[on] * M[on, 7:8] / 2
                e = [(-1, -1), (1, -1), (1, 1), (-1, 1)] if not flat else [(0, -1), (0, 1)]
                Q = np.stack([q + w * i + h * j for q in (a[on], b[on]) for i, j in e], 1)
                t = np.array([[0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]] if not flat else [[0, 2, 3], [0, 3, 1]])
                P.append(Q.reshape(-1, 3))
                T.append((t[None] + np.arange(len(Q))[:, None, None] * Q.shape[1]).reshape(-1, 3) + n)
                C.append(np.repeat(hues[on], Q.shape[1], 0))
                n += len(P[-1])
    if not P:
        return np.zeros((0, 3)), np.zeros((0, 3), int), np.zeros((0, 3))
    return np.concatenate(P), np.concatenate(T), np.concatenate(C)


def skins(family) -> dict:
    """What each kind of surface wears on a bridge of this family (spans.family)."""
    from . import facades as fa
    wall, trim, paint = family.walls[0], family.trim[0], family.accent[0]
    stone = family.skin in (fa.ASHLAR, fa.BRICK)
    skin = {fa.ASHLAR: ROCK, fa.BRICK: BRICK}.get(family.skin, CONCRETE)
    return {BLANK: (skin, wall, .5 if skin == ROCK else 0), TRIM: (STONE if stone else CONCRETE, trim, .6 if stone else 0), LEVEL: (CONCRETE, family.roof[0], 0), ACCENT: (PLATE, paint, 0),
            IRON: (METAL, "#33363a", 0), PITCHED: (SLATE, family.roof[0], 0), SHEET: (METAL, paint, 0), GILT: (GOLD, "#c9962f", 0), GLASS: (PANE, "#1c2226", 0), TIMBER: (WOOD, "#6d5440", 0),
            BRICKS: (BRICK, "#8a4a38", 0)}
