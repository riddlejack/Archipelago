"""The place's own trees, as the viewer grew them (take.py brought them over): each specimen made once and stood many times.

A tree in reach has every leaf by itself, folded and hung a little its own way. Near ones keep their twigs, as pictures that are cut
out, seen from three sides each, and their wood, as tubes in photographed bark; farther ones keep fewer and larger twigs; the farthest are
two crossed pictures of themselves. A tree that is stood a hundred times is in the file once.
"""

from __future__ import annotations

import math

import numpy as np
from PIL import Image

from . import library
from .gltf import Glb, _cards

#         twigs, sides each is drawn from, limbs, sides of the trunk, every how many of its rings; how far, metres, for a tree of 18 m
LEVELS = ((2800, 0, 900, 40, 1, 12.0), (2000, 3, 170, 16, 1, 36.0), (800, 2, 34, 6, 1, 110.0), (240, 2, 8, 5, 2, 330.0))
NAMES = ("in reach", "near", "middle", "far")
IN_REACH, EVERY_LEAF, HIGH = 6, 60_000, 8.0  # so many different trees, so many leaves on one, and up to so many metres, are drawn leaf by leaf
SIDES, PICTURES = (0, 3, 12), (13, 14, 15)  # of a library twig's pictures: round its stem, across that, and from its end; and single leaves
WAYS, ROUND = 12, 8  # pictures of each specimen on the viewer's own sheet, those from the side first
SNOW = np.array([.74, .77, .82])
BRIGHT = 1.45  # what a leaf's own tone may add


def _three(v: np.ndarray) -> np.ndarray:
    v = np.rint(np.nan_to_num(v)).astype(np.int64)
    return np.stack([v >> 16, v >> 8 & 255, v & 255], -1) / 255


def _step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _srgb(lin: np.ndarray) -> np.ndarray:
    lin = np.clip(lin, 0, 1)
    return (np.where(lin <= .0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - .055) * 255 + .5).astype(np.uint8)


class Grove:
    def __init__(self, t: dict):
        self.t, a = t, t["about"]
        self.G, self.wood, self.names = a["grown"], t["wood"], a["kinds"]
        self.rows, self.long = self.G["rows"], self.G["cards"] * 3 + self.G["rings"] * 2 + self.G["limbs"] * self.G["along"] * 2
        self.facts = self.wood[: len(self.names) * self.G["facts"]].reshape(-1, self.G["facts"], 4)
        S = t["stand"]
        self.pos, self.h, self.r, self.slot, self.spin, self.own, self.crowd = S[:, :3], S[:, 3], np.abs(S[:, 4]), np.rint(S[:, 5]).astype(int), S[:, 7], S[:, 8:11], S[:, 11]
        # a kind under snow is a kind of its own
        self.key = self.slot // self.rows * 2 + (self.spin >= 2 * np.pi)

    def specimen(self, slot: int) -> dict:
        """Its cards and tubes in metres, as large as its kind usually is."""
        G, at = self.G, self.G["head"] + slot * self.long
        r, h, n = self.facts[slot // self.rows, 0, :3]
        T, own, k = self.wood[at:at + self.long], np.array([r, h, r]), float(np.cbrt(h * r * r))
        c = T[: int(n) * 3].reshape(-1, 3, 4)
        c = c[(np.abs(c[:, 1, :3]).max(1) > 0) & (np.abs(c[:, 2, :3]).max(1) > 0)]  # not every specimen has as many as its kind may
        wears = np.rint(c[:, 1, 3]).astype(int)  # which quarter of a sheet, which fifth of a palm frond, and whether it is mirrored
        other, wears = wears >= 8192, wears % 8192
        u, v = c[:, 1, :3] * k, c[:, 2, :3] * k
        face = np.cross(u, v)
        face /= np.maximum(np.linalg.norm(face, axis=1, keepdims=True), 1e-9)
        out = _three(c[:, 2, 3]) * 2 - 1
        out = out + face * np.sign((face * out).sum(1, keepdims=True)) * .24
        like = _three(c[:, 0, 3])
        cards = dict(middle=c[:, 0, :3] * own, breadth=u, length=v, depth=face * np.linalg.norm(v, axis=1, keepdims=True) * np.where(other, -1, 1)[:, None], facing=out, cell=wears % 1024, slice=wears // 1024, open=like[:, 0], tone=like[:, 1])
        w = T[G["cards"] * 3:].reshape(-1, 2, 4)

        def tube(q):
            return dict(line=q[:, 0, :3] * own, thick=q[:, 0, 3] * k, along=_three(q[:, 1, 0]) * 2 - 1, side=_three(q[:, 1, 3]) * 2 - 1, run=q[:, 1, 2] * k, turns=float(_three(q[:1, 1, 1])[0, 1]) * 255 / 16)
        rest = w[G["rings"]:].reshape(-1, G["along"], 2, 4)
        F = self.facts[slot // self.rows]
        return dict(cards=cards, sided=F[7, 0] > .5, flute=float(F[6, 3]), foot=max(float(F[7, 1]) * k, .05), tall=h, tubes=[tube(w[: G["rings"]]), *(tube(q) for q in rest if q[0, 0, 3] > 0)])


def _tubes(S: dict, limbs: int, sides: int, skip: int, metres: float | None):
    """Trunk and limbs. `metres` of bark to a picture, or None where the tree knows it itself (photographed bark)."""
    P, N, U, T, at, bole = [], [], [], [], 0, None
    for j, t in enumerate(S["tubes"][: limbs + 1]):
        joins = bole is not None and t["thick"][0] > .03 and bool((library._off(bole, t["line"])[0] < 1.6 * t["thick"]).any())
        if joins:  # closer rings where it comes out of the trunk
            s = np.linspace(0, len(t["line"]) - 1, 4 * (len(t["line"]) - 1) + 1)
            t = t | {a: library._curve(t[a], s) for a in ("line", "along", "side")} | {a: np.interp(s, np.arange(len(t[a])), t[a]) for a in ("thick", "run")}
        k, step = (sides, skip) if j == 0 else (int(np.clip(t["thick"].max() * 90, 3, max(3, sides // 2))), max(1, skip))
        i = np.unique(np.append(np.arange(0, len(t["line"]), step), len(t["line"]) - 1))
        d, a = t["along"][i], t["side"][i]
        d, a = (v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-6) for v in (d, a))
        b, q = np.cross(d, a), np.arange(k + 1) / k * 2 * np.pi
        ring = a[:, None] * np.cos(q)[None, :, None] + b[:, None] * np.sin(q)[None, :, None]
        r, n = np.repeat(t["thick"][i][:, None], k + 1, 1), ring
        if j == 0 and S["flute"] and sides >= 12:  # the trunk is folded, and spreads into its roots at the foot
            y = np.maximum(t["line"][i][:, 1:2], 0)
            root = np.exp(-y / (S["foot"] * 1.8))
            deep = S["flute"] % 1 * (.6 + .4 * root) + .22 * root * min(1, S["flute"] % 1 / .03)
            plate = np.floor(S["flute"]) / 10 * S["foot"] * np.exp(-y / (S["foot"] * 2.4)) / np.maximum(t["thick"][i][:, None], .01)  # great roots, as in library.py
            pq = 5 * q[None] + .4 + .5 * np.sin(2 * q[None])
            pc = np.maximum(np.cos(pq), 0)
            waves = [(m, w, q[None] * w + p + y * f / S["foot"]) for m, w, p, f in ((.5, 3, 1.1, .10), (.7, 5, .4, -.07), (.6, 7, 2.0, .05), (.16, 11, 5.0, .06))]
            swell = 1 + deep * sum(m * np.cos(c) for m, w, c in waves) + plate * pc**6
            r, across = r * swell, np.cross(d[:, None], ring)
            n = ring + across * ((deep * sum(m * w * np.sin(c) for m, w, c in waves) + plate * pc**5 * np.sin(pq) * 6 * (5 + np.cos(2 * q[None]))) / np.maximum(swell, .4))[..., None]
        p = t["line"][i][:, None] + ring * r[..., None]
        if j == 0:
            if sides >= 12:  # near enough to be looked at
                bole = (t["line"][i], a, b, r, t["run"][i])
            n = n - d[:, None] * np.clip(np.gradient(r, np.maximum.accumulate(t["run"][i] + np.arange(len(i)) * 1e-6), axis=0), -3, 3)[..., None]  # it faces up where it narrows
            n = n / np.linalg.norm(n, axis=2, keepdims=True)
        elif joins:
            p, n, _ = library._fillet(bole, p, n, ring, t["thick"][i])
        P.append(p.reshape(-1, 3))
        N.append(n.reshape(-1, 3))
        round_, up = (t["turns"], -t["run"][i]) if metres is None else (1 if j == 0 else .5, t["run"][i] / metres)
        U.append(np.stack(np.broadcast_arrays(np.arange(k + 1)[None] / k * round_, up[:, None]), -1).reshape(-1, 2))
        x, y = (v.ravel() for v in np.meshgrid(np.arange(k), np.arange(len(i) - 1)))
        o = at + y * (k + 1) + x
        T.append(np.column_stack([o, o + 1, o + k + 1, o + 1, o + k + 2, o + k + 1]).reshape(-1, 3))
        at += len(i) * (k + 1)
    P, N, U, T = (np.concatenate(v) for v in (P, N, U, T))
    out = (np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]) * N[T[:, 0]]).sum(1) < 0
    T[out] = T[out][:, ::-1]
    return P.astype(np.float32), N.astype(np.float32), U.astype(np.float32), T


def _hue(tone: np.ndarray) -> np.ndarray:
    return np.array([1.20, 1.04, .70]) + tone[:, None] * np.array([-.34, -.06, .30])


def _boxes(ident: str, which: int) -> list:
    """Where a twig's thirteen pictures stand in it, middle and half its breadth and height, in shares of its length; and last, how far to the light."""
    t = library.read(ident)["twigs"]
    return [*t[which]["sides"], t[which]["lift"]] if which < len(t) and "sides" in t[which] else []


def _tint(k: dict) -> np.ndarray:
    return _hue(k["tone"]) * (.8 + .4 * k["tone"][:, None]) / BRIGHT * (.55 + .45 * k["open"][:, None])


def _leaves(S: dict, n: int, ways: int, where: dict[tuple, tuple], boxes: list):
    """The first `n` of a specimen's twigs, larger the fewer there are, each as pictures of it from `ways` sides. `where`: the corner of each
    picture on our own sheet, and its size. `boxes`: where each picture of a twig stands in it."""
    n = min(n, len(S["cards"]["middle"]))
    grow = (len(S["cards"]["middle"]) / n) ** .44
    k = {a: v[:n] * (grow if a in ("breadth", "length", "depth") else 1) for a, v in S["cards"].items()}
    N = k["facing"] / np.maximum(np.linalg.norm(k["facing"], axis=1, keepdims=True), 1e-6)
    q = np.array([(-1, -1), (1, -1), (1, 1), (-1, 1)], float)
    along = (q[None, :, 1] + 1) / 2
    P, U, T = [], [], []
    for side in SIDES[:ways] if S["sided"] else (None,):
        if side is None:
            mid, u, v, part = k["middle"], k["breadth"], k["length"], k["slice"][:, None]
            y = np.where(part > 0, (part - 1 + along) / 5, along)
            at = np.array([where[c, None] for c in k["cell"]])
        else:
            turn = side * np.pi / 6
            right, up = (np.array([-1.0, 0, 0]), np.array([0, 0, 1.0])) if side == 12 else (np.array([math.cos(turn), 0, -math.sin(turn)]), np.array([0, 1.0, 0]))
            own = k["cell"] // 4
            box = np.array([boxes[o][side] for o in own])
            M = np.stack([k["breadth"], k["length"], k["depth"]], 2) * 2

            def way(p):
                return np.einsum("nij,nj->ni", M, p)
            mid = k["middle"] + way(right * box[:, :1] + up * box[:, 1:2] + np.column_stack([np.zeros((n, 2)), [boxes[o][-1] for o in own]]))
            u, v, y = way(right * box[:, 2:3]), way(up * box[:, 3:4]), np.repeat(along, n, 0)
            at = np.array([where[o * 4, side] for o in own])
        x0, y0, wide, tall = at.T
        P.append(mid[:, None] + u[:, None] * q[None, :, :1] + v[:, None] * q[None, :, 1:])
        U.append(np.dstack([x0[:, None] + (q[None, :, 0] * .494 + .5) * wide[:, None], y0[:, None] + (1 - (y * .988 + .006)) * tall[:, None]]))
        turned = (np.cross(u, v) * N).sum(1) < 0  # its front is the side that faces out of the crown
        T.append(np.where(turned[:, None], [0, 2, 1, 0, 3, 2], [0, 1, 2, 0, 2, 3]))
    m = len(P)
    P, U, T = (np.concatenate(v) for v in (P, U, T))
    colour = (np.tile(np.repeat(np.column_stack([np.clip(_tint(k), 0, 1), np.ones(n)]), 4, 0), (m, 1)) * 255 + .5).astype(np.uint8)
    return P.reshape(-1, 3).astype(np.float32), np.tile(np.repeat(N, 4, 0), (m, 1)).astype(np.float32), U.reshape(-1, 2).astype(np.float32), colour, (T + np.arange(n * m)[:, None] * 4).reshape(-1, 3)


def _reach(S: dict, ident: str, twigs: list, where: dict[tuple, tuple], boxes: list):
    """The leaves of a tree in reach: every one by itself as high as someone under it sees them so, with the thin wood that holds them, and
    above that its twigs as pictures."""
    k = S["cards"]
    count = np.array([len(t["foot"]) for t in library.read(ident)["twigs"]])[[twigs[o][1] for o in k["cell"] // 4]]
    up = np.argsort(k["middle"][:, 1], kind="stable")
    low = np.zeros(len(up), bool)
    low[up[(np.cumsum(count[up]) <= EVERY_LEAF) & (k["middle"][up, 1] < HIGH)]] = True

    def part(m):
        return S | dict(cards={a: v[m] for a, v in k.items()})
    leaf, wood = _each(part(low), ident, twigs, where) if low.any() else (None, None)
    if not low.all():
        P, N, U, C, T = _leaves(part(~low), math.ceil((~low).sum() * LEVELS[1][0] / LEVELS[0][0]), LEVELS[1][1], where, boxes)
        more = dict(tri=T, POSITION=P, NORMAL=N, TEXCOORD_0=U, COLOR_0=C)
        leaf = more if leaf is None else {a: np.concatenate([v, more[a] + (len(leaf["POSITION"]) if a == "tri" else 0)]) for a, v in leaf.items()}
    return leaf, wood


def _each(S: dict, ident: str, twigs: list, where: dict[tuple, tuple]):
    """Every leaf of these twigs, and the thin wood that holds them."""
    a, like = library.assets()[ident], [t | dict(wood=t["wood"][:3]) for t in library.read(ident)["twigs"]]
    own = S["cards"]["cell"] // 4
    cards = S["cards"] | dict(picture=np.array([twigs[o][1] for o in own]))
    leaf, wood = library._leaves(dict(cards=cards, twigs=like), np.random.default_rng(7), EVERY_LEAF * 2, np.array(a["under"]) if a.get("backs") else None)
    # as bright on the whole as the pictures of the same twigs
    c = leaf["COLOR_0"].astype(np.float32) / 255
    c[:, :3] *= _tint(cards).mean(0) / np.maximum(c[:, :3].mean(0), 1e-3)
    # from the library's sheet to ours
    U, w = leaf["TEXCOORD_0"].astype(float), len(like)
    x = U[:, 0] * w
    j = np.minimum(x.astype(int), w - 1)
    cell = np.stack([(x - j) * 4, U[:, 1] * 4], 1)
    col = np.clip(np.floor(cell), 0, 3).astype(int)
    home = {t: o for o, t in ((o, t[1]) for o, t in enumerate(twigs) if t and t[0] == ident)}
    at = np.zeros((len(U), 4))
    for t in np.unique(j):
        for p in PICTURES:
            m = (j == t) & (col[:, 1] * 4 + col[:, 0] == p)
            if m.any():
                at[m] = where[home[int(t)] * 4, p]
    leaf["TEXCOORD_0"], leaf["COLOR_0"] = (at[:, :2] + (cell - col) * at[:, 2:]).astype(np.float32), (np.clip(c, 0, 1) * 255 + .5).astype(np.uint8)
    return leaf, wood


def _twigs(G: Grove, keys: list[int], reach: set[int], mean: dict[int, np.ndarray], gain: dict[int, float]):
    """Every picture of a twig these kinds use, in its kind's own colours, on one sheet; and how each point of it is turned. `reach`: the kinds
    that are also drawn leaf by leaf."""
    a, sheet, facts = G.t["about"], G.t["sheet"], G.t["facts"]
    px = sheet.shape[1] // a["cols"]
    blocks: list[list[tuple]] = []  # a quarter of a sheet, or four pictures of a sixteenth
    for k in keys:
        cells = np.unique(np.concatenate([G.specimen(k // 2 * G.rows + v)["cards"]["cell"] for v in range(G.rows)])).tolist()
        if G.facts[k // 2, 7, 0] > .5:
            small = [(k, c // 4 * 4, s) for c in cells for s in (*SIDES, *(PICTURES if k in reach else ()))]
            blocks += [small[i:i + 4] for i in range(0, len(small), 4)]
        else:
            blocks += [[(k, c, None)] for c in cells]
    across = math.ceil(math.sqrt(len(blocks)))
    small = 1 if across * px * 2 <= 4096 else 2
    p = px // small
    W, H = across * p * 2, -(-len(blocks) // across) * p * 2
    out, tilt = np.zeros((H, W, 4), np.uint8), np.full((H // 2, W // 2, 3), 128, np.uint8)
    tilt[..., 2] = 255
    where: dict[int, dict[tuple, tuple]] = {k: {} for k in keys}
    sheets = a["cols"] // 4
    for i, block in enumerate(blocks):
        for j, (k, c, s) in enumerate(block):
            big = 2 if s is None else 1
            col, row = (c % 4 % 2 * 2, c % 4 // 2 * 2) if s is None else (s % 4, s // 4)
            x, y = (c // 4 % sheets * 4 + col) * px, (c // 4 // sheets * 4 + row) * px
            e = px * big
            im, f = sheet[y:y + e, x:x + e], facts[y // 2:(y + e) // 2, x // 2:(x + e) // 2]
            z = np.repeat(np.repeat(f[..., 2], 2, 0), 2, 1)[..., None] / 255
            bloom = _step(.78, .92, z)
            leaf = _step(.4, .6, z) * (1 - bloom)
            paint, F = (im[..., :3] / 255 * 1.3704) ** 3.4, G.facts[k // 2]
            lin = paint * (F[5, :3] * (1 - bloom) + F[4, :3] * bloom) * (1 - leaf) + paint * mean[k] * leaf
            if k % 2:
                lin = lin * .4 + SNOW * .6
            im = Image.fromarray(np.dstack([_srgb(lin * BRIGHT * gain[k]), im[..., 3]]))
            Y, X, q = i // across * p * 2 + j // 2 * p, i % across * p * 2 + j % 2 * p, p * big
            out[Y:Y + q, X:X + q] = _spread(np.asarray(im.resize((q, q), Image.BOX) if small > 1 else im))
            n = f[..., :2] / 127.5 - 1.004
            n = np.dstack([n * .75, np.ones(n.shape[:2])])
            n = np.rint(n / np.linalg.norm(n, axis=2, keepdims=True) * 127.5 + 127.5).astype(np.uint8)
            tilt[Y // 2:(Y + q) // 2, X // 2:(X + q) // 2] = np.asarray(Image.fromarray(n).resize((q // 2, q // 2), Image.BOX))
            where[k][c, s] = (X / W, Y / H, q / W, q / H)
    return Image.fromarray(out), Image.fromarray(tilt), where


def _bark(G: Grove, kind: int) -> tuple[Image.Image, Image.Image, float | None]:
    """Its colour, how it leans, and how many metres of it a picture shows, or None if the tree says so itself."""
    ident = G.t["about"].get("library", {})[kind] if G.t["about"].get("library") else None
    if ident and "scan" in library.assets()[ident]:
        colour, lean, _ = library.bark(ident)
        return colour, lean, None
    w, h, metres = G.t["about"]["bark"]
    im = G.t["bark"][::-1, kind * w:(kind + 1) * w]  # its foot is at the top, where a picture's own count begins
    high = im[..., 3].astype(np.float32) / 255 * .010
    dy, dx = np.gradient(high, metres / h, 1.2 / w)
    n = np.dstack([-dx, dy, np.ones_like(dx)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    lin = (im[..., :3] / 255.0) ** 2.2
    return Image.fromarray(_srgb(lin)), Image.fromarray(np.rint(n * 127.5 + 127.5).astype(np.uint8)), metres


def _upper(G: Grove, kind: int, P: np.ndarray) -> np.ndarray | None:
    """A bark's colour from some height up: a birch white over its black foot, a pine orange. The picture holds the lighter of the two."""
    ident = (G.t["about"].get("library") or {kind: None})[kind]
    a = library.assets()[ident] if ident else {}
    if "upper" not in a:
        return None
    low, high = np.array(a["bark"][0]), np.array(a["upper"][:3])
    most = np.maximum(low, high)
    turn = np.arctan2(P[:, 2], P[:, 0])  # it gives way in tongues, not along a line
    y, soft = P[:, 1] / G.facts[kind, 0, 1] / abs(a["upper"][3]) - 1, a["upper"][3] > 0  # below nought: its edge is level and sharp, under a royal palm's crown
    t = (_step(-.12, .12, y + .06 * np.sin(turn * 3 + 1) + .04 * np.sin(turn * 7 + P[:, 1] * 2)) if soft else _step(-.0015, .0015, y))[:, None]
    return (np.column_stack([low / most * (1 - t) + high / most * t, np.ones(len(P))]) * 255 + .5).astype(np.uint8)


def _portraits(G: Grove, keys: list[int], mean: dict[int, np.ndarray], gain: dict[int, float]):
    """Two sides of every specimen, in its kind's colours, on one sheet, and on another which way each part of them faces."""
    import cv2
    A, rows = G.t["atlas"], G.rows
    h, w, W = 224, 128, A.shape[1] // (2 * WAYS)  # on the viewer's sheet a kind has as tall a picture as it is common; here all are alike
    cells = [(k, v, q) for k in keys for v in range(rows) for q in (0, ROUND // 4)]
    across = max(2, math.ceil(math.sqrt(len(cells) * h / w)))
    out, where = np.zeros((-(-len(cells) // across) * h, across * w, 4), np.uint8), {}
    ways = np.full((*out.shape[:2], 3), 128, np.uint8)
    ways[..., 2] = 255
    for i, (k, v, q) in enumerate(cells):
        F = G.facts[k // 2]
        low, tall = np.rint(F[7, 2:4] * A.shape[0]).astype(int)
        y0 = A.shape[0] - low - (v + 1) * tall
        a, b = (cv2.resize(A[y0:y0 + tall, x:x + W], (w, h), interpolation=cv2.INTER_AREA if tall > h else cv2.INTER_LINEAR).astype(np.float32) / 255 for x in (q * W, (q + WAYS) * W))
        al = np.maximum(a[..., 3:], .02)
        tone, leaf, occ, bloom = a[..., :1] / al, np.clip(a[..., 1:2] / al, 0, 1), np.clip(a[..., 2:3] / al, 0, 1), np.clip(b[..., 3:] / al, 0, 1)
        lin = (F[1, :3] * tone * (1 - leaf) + mean[k] * tone * 2 * leaf) * (1 - bloom) + F[4, :3] * tone * 2 * bloom
        if k % 2:
            lin = lin * .4 + SNOW * .6
        # what lies deeper than the leaves about it is in their shade
        deep = b[..., 2] / al[..., 0]
        about = cv2.GaussianBlur(b[..., 2], (0, 0), h / 24) / np.maximum(cv2.GaussianBlur(al[..., 0], (0, 0), h / 24), .02)
        lin = lin * np.clip(1.05 + 5 * (deep - about), .4, 1.3)[..., None]
        im = np.dstack([_srgb(lin * (.45 + .55 * occ) * gain[k]), (np.clip(a[..., 3] * 1.25, 0, 1) * 255).astype(np.uint8)])
        Y, X = i // across, i % across
        out[Y * h:(Y + 1) * h, X * w:(X + 1) * w] = _spread(im)
        n = b[..., :2] / al * 2 - 1
        n = np.dstack([n[..., 0], np.maximum(1 - np.abs(n).sum(2), 0), n[..., 1]])
        n = np.dstack([n[..., 0], n[..., 1], n[..., 2]] if q == 0 else [-n[..., 2], n[..., 1], n[..., 0]])  # to the right, up, and toward whoever looks
        n[..., 2] = np.maximum(n[..., 2], .25 * np.linalg.norm(n, axis=2)) + 1e-3
        n = np.rint(n / np.linalg.norm(n, axis=2, keepdims=True) * 127.5 + 127.5).astype(np.uint8)
        ways[Y * h:(Y + 1) * h, X * w:(X + 1) * w] = _spread(np.dstack([n, im[..., 3]]))[..., :3]
        where[k, v, q] = (X * w / out.shape[1], Y * h / out.shape[0], w / out.shape[1], h / out.shape[0])
    return Image.fromarray(out), Image.fromarray(ways), where


def _spread(im: np.ndarray) -> np.ndarray:
    import cv2
    bare = (im[..., 3] < 100).astype(np.uint8)
    if bare.all() or not bare.any():
        return im
    _, lab = cv2.distanceTransformWithLabels(bare, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    im, of, src = im.copy(), np.zeros(lab.max() + 1, np.int64), np.nonzero(bare.ravel() == 0)[0]
    of[lab.ravel()[src]] = src
    im[..., :3] = im[..., :3].reshape(-1, 3)[of[lab]]
    return im


def add(g: Glb, trees: dict, root: int, eyes: np.ndarray, detail: float) -> dict[str, int]:
    """Plant them. How many were stood as trees and how many as pictures."""
    G = Grove(trees)
    d = np.min([np.linalg.norm(G.pos + np.array([0, 1, 0]) * G.h[:, None] * .4 - e, axis=1) for e in eyes], 0)
    seen, sway = d / np.clip((G.h / 18) ** .75, .3, 1.5), math.sqrt(detail)
    level = np.select([seen < far * sway for *_, far in LEVELS], range(len(LEVELS)), len(LEVELS))
    level[G.slot % G.rows == G.rows - 1] = len(LEVELS)  # a grove stands for far wood
    near = np.nonzero(level < len(LEVELS))[0]
    most = int(4000 * detail)
    if len(near) > most:
        level[near[np.argsort(seen[near])[most:]]] = len(LEVELS)
        near = np.nonzero(level < len(LEVELS))[0]
    far = np.nonzero((level == len(LEVELS)) & (G.h / np.maximum(d, 4) > .0018 / detail))[0]
    most, big = int(260000 * detail), (G.h / np.maximum(d, 4))[far]
    if len(far) > most:  # of a forest too large to hold, all the near edge and then ever fewer, each as wide as those it stands for
        lo, hi = 1e-6, 1e6
        for _ in range(40):
            k = math.sqrt(lo * hi)
            lo, hi = (k, hi) if np.minimum(k * big**1.5, 1).sum() < most else (lo, k)
        share = np.minimum(lo * big**1.5, 1)
        kept = np.random.default_rng(8).random(len(far)) < share
        far, share = far[kept], share[kept]
        wide = np.minimum(share**-.5, 1.6)  # and a little taller, or a wood would be all flat tufts
    else:
        wide = np.ones(len(far))

    # every tree's own colour, by its kind's and one of three shades of that
    keys = np.unique(G.key[np.concatenate([near, far])]).tolist()
    mean, gain, shade, tints = {}, {}, np.zeros(len(G.h), int), {}
    light = G.own @ [.3, .55, .15]
    for k in keys:
        i = np.nonzero(G.key == k)[0]
        mean[k] = np.average(G.own[i], 0, 1 / (30 + d[i]))
        near_k = near[G.key[near] == k]
        if len(near_k):
            shade[near_k] = np.digitize(light[near_k], np.quantile(light[near_k], [1 / 3, 2 / 3]))
            tints[k] = [G.own[j].mean(0) / mean[k] if len(j := near_k[shade[near_k] == s]) else np.ones(3) for s in range(3)]
        gain[k] = float(np.clip(max([1.0, *(v.max() for v in tints.get(k, []))]), 1, 1.6))

    if len(near):
        close = sorted(set(G.key[near].tolist()))
        about = G.t["about"]
        idents, twig_of = about.get("library") or [None] * len(G.names), about.get("twigs") or []
        # in reach are only trees whose every leaf the library knows, and of those not too many different ones
        ours = [bool(idents[int(q) // 2]) and G.facts[int(q) // 2, 7, 0] > .5 for q in G.key[near]]
        level[near[(level[near] == 0) & ~np.array(ours, bool)]] = 1
        first: list[tuple] = []
        for i in near[np.argsort(seen[near])]:
            if level[i] == 0 and (q := (int(G.key[i]), int(G.slot[i]))) not in first:
                if len(first) < IN_REACH * detail:
                    first.append(q)
                else:
                    level[i] = 1
        boxes = [None if t is None else _boxes(*t) for t in twig_of]
        im, tilt, where = _twigs(G, close, {q[0] for q in first}, mean, gain)
        twigs, bumps = g.texture(im, "Leaves"), g.texture(tilt, "Leaves, relief", quality=90)
        made: dict = {}
        stuff: dict = {}
        metres: dict = {}
        top, under = g.node("Trees", root), {}  # by kind
        for i in near[np.argsort(G.key[near], kind="stable")]:
            k, v, lod, s = int(G.key[i]), int(G.slot[i] % G.rows), int(level[i]), int(shade[i])
            kind, name = k // 2, G.names[k // 2] + (", snowed" if k % 2 else "")
            if (k, v, lod) not in made:
                cards, ways, limbs, sides, skip, _ = LEVELS[lod]
                S = G.specimen(kind * G.rows + v)
                if kind not in stuff:
                    a, b, of = _bark(G, kind)
                    stuff[kind] = g.material(f"Bark, {G.names[kind]}", g.texture(a, f"Bark, {G.names[kind]}", True), rough=.93)
                    g.doc["materials"][stuff[kind]]["normalTexture"] = dict(index=g.texture(b, f"Bark, {G.names[kind]}, relief", True))
                    metres[kind] = of
                p, n, u, t = _tubes(S, limbs, sides, skip, metres[kind])
                upper = _upper(G, kind, p)
                wood = [g.primitive(t, stuff[kind], POSITION=p, NORMAL=n, TEXCOORD_0=u, **({} if upper is None else dict(COLOR_0=upper)))]
                if ways:
                    P, N, U, C, T = _leaves(S, cards, ways, where[k], boxes)
                    leaf = g.primitive(T, 0, POSITION=P, NORMAL=N, TEXCOORD_0=U, COLOR_0=C)
                else:
                    if ("twigs", kind) not in stuff:
                        stuff["twigs", kind] = g.material(f"Twigs, {G.names[kind]}", colour=tuple(G.facts[kind, 5, :3].round(4).tolist()), rough=.9)
                    each, thin = _reach(S, idents[kind], twig_of, where[k], boxes)
                    leaf = g.primitive(each.pop("tri"), 0, **each)
                    if thin:
                        wood.append(g.primitive(thin.pop("tri"), stuff["twigs", kind], **thin))
                made[k, v, lod] = [leaf, *wood]
            if (k, s) not in stuff:
                stuff[k, s] = g.material(f"Leaves, {name} {s + 1}", twigs, tuple(np.clip(tints[k][s] / gain[k], 0, 1).round(4).tolist()), rough=.7, cut=True, both=True)
                g.doc["materials"][stuff[k, s]]["normalTexture"] = dict(index=bumps)
            if (k, v, lod, s) not in made:
                leaf, *wood = made[k, v, lod]
                g.doc["meshes"].append(dict(name=f"{name} {v + 1}, {NAMES[lod]}", primitives=[leaf | dict(material=stuff[k, s]), *wood]))
                made[k, v, lod, s] = len(g.doc["meshes"]) - 1
            if k not in under:
                under[k] = g.node(name[:1].upper() + name[1:], top)
            r, h = G.facts[kind, 0, :2]
            a, girth = -float(G.spin[i]) / 2, round(float(G.r[i] / r), 4)
            g.node(name, under[k], mesh=made[k, v, lod, s], translation=[round(float(q), 3) for q in G.pos[i]], rotation=[0, round(math.sin(a), 5), 0, round(math.cos(a), 5)], scale=[girth, round(float(G.h[i] / h), 4), girth])

    if len(far):
        im, ways, where = _portraits(G, keys, mean, gain)
        W = np.array([[where[int(G.key[i]), int(G.slot[i] % G.rows), q] for q in (0, ROUND // 4)] for i in far])
        P, U, N, C = [], [], [], []
        colour = np.clip(G.own[far] / np.array([mean[int(k)] * gain[int(k)] for k in G.key[far]]), 0, 1)
        colour = (np.column_stack([colour, np.ones(len(far))]) * 255 + .5).astype(np.uint8)
        away = d[far] > 700  # from there one picture will do, turned to where the photo was taken from
        near_eye = eyes[np.argmin([np.linalg.norm(G.pos[far] - e, axis=1) for e in eyes], 0)] - G.pos[far]
        own_turn = np.array([1, 0]) * np.cos(G.spin[far])[:, None] + np.array([0, 1]) * np.sin(G.spin[far])[:, None]
        face = np.column_stack([near_eye[:, 2], -near_eye[:, 0]])
        face /= np.maximum(np.linalg.norm(face, axis=1, keepdims=True), 1e-6)
        for q in (0, 1):
            i = np.nonzero(~away)[0] if q else np.arange(len(far))
            t = own_turn if not q else np.column_stack([own_turn[:, 1], -own_turn[:, 0]])  # right of someone looking from that side
            t = np.where(away[:, None], face, t)[i]
            right = np.column_stack([t[:, 0], np.zeros(len(i)), t[:, 1]])
            up = np.column_stack([np.zeros(len(i)), G.h[far[i]] * .525, np.zeros(len(i))])
            tall = (1 + (wide[i] - 1) * .5)[:, None]
            P.append(_cards(G.pos[far[i]] + [0, 1, 0] * G.h[far[i], None] * .5 * tall, right * (G.r[far[i]] * wide[i] * G.facts[G.slot[far[i]] // G.rows, 4, 3])[:, None], up * tall)[0])
            front = np.cross(right, [0, 1.0, 0])
            n = np.repeat(front[:, None], 4, 1) + np.array([0, .25, 0])
            N.append((n / np.linalg.norm(n, axis=2, keepdims=True)).reshape(-1, 3))
            x0, y0, w, h = W[i, q].T
            U.append(np.stack([np.column_stack([x0 + w * (.5 + s * .47), y0 + h * (.5 - t * .48)]) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 1).reshape(-1, 2))
            C.append(np.repeat(colour[i], 4, 0))
        P, N, U, C = (np.vstack(v) for v in (P, N, U, C))
        o = np.arange(len(P) // 4)[:, None] * 4
        m = g.material("Trees far off", g.texture(im, "Trees far off"), rough=.9, cut=True, both=True)
        g.doc["materials"][m]["normalTexture"] = dict(index=g.texture(ways, "Trees far off, relief", quality=88))
        g.doc["materials"][m]["alphaCutoff"] = .3  # shrunk pictures are thinner than large ones, and a wood must not thin with them
        g.node("Trees far off", root, [g.primitive(np.vstack([o + [0, 1, 2], o + [0, 2, 3]]), m, POSITION=P.astype(np.float32), NORMAL=N.astype(np.float32), TEXCOORD_0=U.astype(np.float32), COLOR_0=C)])
    return dict(near=len(near), far=len(far))
