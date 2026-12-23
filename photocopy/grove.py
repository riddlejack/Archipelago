"""The place's own trees, as the viewer grew them (take.py brought them over): each specimen made once and stood many times.

Near trees keep their leaves, as cards that are cut out, and their wood, as tubes; farther ones keep fewer and larger leaves; the
farthest are two crossed pictures of themselves. A tree that is stood a hundred times is in the file once.
"""

from __future__ import annotations

import math

import numpy as np
from PIL import Image

from .gltf import Glb, _cards

#         leaf cards, limbs, sides of the trunk, every how many of its rings; how far, metres, for a tree of 18 m
LEVELS = ((2800, 110, 9, 1, 36.0), (1000, 34, 6, 1, 110.0), (300, 8, 5, 2, 330.0))
WAYS, ROUND = 12, 8  # pictures of each specimen on the viewer's own sheet, those from the side first
SNOW = np.array([.74, .77, .82])
BRIGHT = 1.32  # what a leaf's own tone may add


def _three(v: np.ndarray) -> np.ndarray:
    v = np.rint(v).astype(np.int64)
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
        part = np.floor(c[:, 1, 3] / 64).astype(int)
        like = _three(c[:, 0, 3])
        cards = dict(middle=c[:, 0, :3] * own, breadth=c[:, 1, :3] * k, length=c[:, 2, :3] * k, facing=_three(c[:, 2, 3]) * 2 - 1, cell=np.rint(c[:, 1, 3] - part * 64).astype(int), slice=part, open=like[:, 0], tone=like[:, 1])
        w = T[G["cards"] * 3:].reshape(-1, 2, 4)

        def tube(q):
            return dict(line=q[:, 0, :3] * own, thick=q[:, 0, 3] * k, along=_three(q[:, 1, 0]) * 2 - 1, side=_three(q[:, 1, 3]) * 2 - 1, run=q[:, 1, 2] * k)
        rest = w[G["rings"]:].reshape(-1, G["along"], 2, 4)
        return dict(cards=cards, tubes=[tube(w[: G["rings"]]), *(tube(q) for q in rest if q[0, 0, 3] > 0)])


def _tubes(S: dict, limbs: int, sides: int, skip: int, metres: float):
    P, N, U, T, at = [], [], [], [], 0
    for j, t in enumerate(S["tubes"][: limbs + 1]):
        k, step = (sides, skip) if j == 0 else (max(3, sides // 2), max(1, skip))
        i = np.unique(np.append(np.arange(0, len(t["line"]), step), len(t["line"]) - 1))
        d, a = t["along"][i], t["side"][i]
        d, a = (v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-6) for v in (d, a))
        b, q = np.cross(d, a), np.arange(k + 1) / k * 2 * np.pi
        ring = a[:, None] * np.cos(q)[None, :, None] + b[:, None] * np.sin(q)[None, :, None]
        P.append((t["line"][i][:, None] + ring * t["thick"][i][:, None, None]).reshape(-1, 3))
        N.append(ring.reshape(-1, 3))
        U.append(np.stack(np.broadcast_arrays(np.arange(k + 1)[None] / k * (1 if j == 0 else .5), t["run"][i][:, None] / metres), -1).reshape(-1, 2))
        x, y = (v.ravel() for v in np.meshgrid(np.arange(k), np.arange(len(i) - 1)))
        o = at + y * (k + 1) + x
        T.append(np.column_stack([o, o + 1, o + k + 1, o + 1, o + k + 2, o + k + 1]).reshape(-1, 3))
        at += len(i) * (k + 1)
    P, N, U, T = (np.concatenate(v) for v in (P, N, U, T))
    out = (np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]) * N[T[:, 0]]).sum(1) < 0
    T[out] = T[out][:, ::-1]
    return P.astype(np.float32), N.astype(np.float32), U.astype(np.float32), T


def _hue(tone: np.ndarray) -> np.ndarray:
    return np.array([1.10, 1.02, .80]) + tone[:, None] * np.array([-.16, -.02, .14])


def _leaves(S: dict, n: int, where: dict[int, tuple]):
    """The first `n` of a specimen's leaf cards, larger the fewer there are. `where`: the corner of each picture on our own sheet, and its size."""
    k = S["cards"]
    n = min(n, len(k["middle"]))
    grow = (len(k["middle"]) / n) ** .44
    mid, u, v, N = k["middle"][:n], k["breadth"][:n] * grow, k["length"][:n] * grow, k["facing"][:n]
    N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)
    turned = (np.cross(u, v) * N).sum(1) < 0  # its front is the side that faces out of the crown
    q = np.array([(-1, -1), (1, -1), (1, 1), (-1, 1)], float)
    P = mid[:, None] + u[:, None] * q[None, :, :1] + v[:, None] * q[None, :, 1:]
    along, part = (q[None, :, 1] + 1) / 2, k["slice"][:n, None]
    y = np.where(part > 0, (part - 1 + along) / 5, along)
    x0, y0, wide, tall = np.array([where[c] for c in k["cell"][:n]]).T
    U = np.dstack([x0[:, None] + (q[None, :, 0] * .494 + .5) * wide[:, None], y0[:, None] + (1 - (y * .988 + .006)) * tall[:, None]])
    c = _hue(k["tone"][:n]) * (.8 + .4 * k["tone"][:n, None]) / BRIGHT * (.55 + .45 * k["open"][:n, None])
    quad = np.where(turned[:, None], [0, 2, 1, 0, 3, 2], [0, 1, 2, 0, 2, 3]) + np.arange(n)[:, None] * 4
    colour = (np.repeat(np.column_stack([np.clip(c, 0, 1), np.ones(n)]), 4, 0) * 255 + .5).astype(np.uint8)
    return P.reshape(-1, 3).astype(np.float32), np.repeat(N, 4, 0).astype(np.float32), U.reshape(-1, 2).astype(np.float32), colour, quad.reshape(-1, 3)


def _twigs(G: Grove, keys: list[int], mean: dict[int, np.ndarray], gain: dict[int, float]):
    """Every picture of a twig these kinds use, in its kind's own colours, on one sheet; and how each point of it is turned."""
    a, sheet, facts = G.t["about"], G.t["sheet"], G.t["facts"]
    px = sheet.shape[1] // a["cols"]
    used = [(k, int(c)) for k in keys for c in np.unique(np.concatenate([G.specimen(k // 2 * G.rows + v)["cards"]["cell"] for v in range(G.rows)]))]
    across = math.ceil(math.sqrt(len(used)))
    small = 1 if across * px <= 4096 else 2
    p = px // small
    out, tilt = np.zeros((-(-len(used) // across) * p, across * p, 4), np.uint8), np.full((-(-len(used) // across) * p // 2, across * p // 2, 3), 128, np.uint8)
    tilt[..., 2] = 255
    where: dict[int, dict[int, tuple]] = {k: {} for k in keys}
    for i, (k, c) in enumerate(used):
        y, x = c // a["cols"] * px, c % a["cols"] * px
        im, f = sheet[y:y + px, x:x + px], facts[y // 2:(y + px) // 2, x // 2:(x + px) // 2]
        z = np.repeat(np.repeat(f[..., 2], 2, 0), 2, 1)[..., None] / 255
        bloom = _step(.78, .92, z)
        leaf = _step(.4, .6, z) * (1 - bloom)
        paint, F = (im[..., :3] / 255) ** 2.2 * 2, G.facts[k // 2]
        lin = paint * (F[5, :3] * (1 - bloom) + F[4, :3] * bloom) * (1 - leaf) + paint * mean[k] * leaf
        if k % 2:
            lin = lin * .4 + SNOW * .6
        im = Image.fromarray(np.dstack([_srgb(lin * BRIGHT * gain[k]), im[..., 3]]))
        Y, X = i // across, i % across
        out[Y * p:(Y + 1) * p, X * p:(X + 1) * p] = np.asarray(im.resize((p, p), Image.BOX) if small > 1 else im)
        n = f[..., :2] / 127.5 - 1.004
        n = np.dstack([n * .75, np.ones(n.shape[:2])])
        n = np.rint(n / np.linalg.norm(n, axis=2, keepdims=True) * 127.5 + 127.5).astype(np.uint8)
        tilt[Y * p // 2:(Y + 1) * p // 2, X * p // 2:(X + 1) * p // 2] = np.asarray(Image.fromarray(n).resize((p // 2, p // 2), Image.BOX))
        where[k][c] = (X * p / out.shape[1], Y * p / out.shape[0], p / out.shape[1], p / out.shape[0])
    return Image.fromarray(out), Image.fromarray(tilt), where


def _bark(G: Grove, kind: int) -> tuple[Image.Image, Image.Image]:
    w, h, metres = G.t["about"]["bark"]
    im = G.t["bark"][::-1, kind * w:(kind + 1) * w]  # its foot is at the top, where a picture's own count begins
    high = im[..., 3].astype(np.float32) / 255 * .010
    dy, dx = np.gradient(high, metres / h, 1.2 / w)
    n = np.dstack([-dx, dy, np.ones_like(dx)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    lin = (im[..., :3] / 255.0) ** 2.2
    return Image.fromarray(_srgb(lin)), Image.fromarray(np.rint(n * 127.5 + 127.5).astype(np.uint8))


def _portraits(G: Grove, keys: list[int], mean: dict[int, np.ndarray], gain: dict[int, float]):
    """Two sides of every specimen, in its kind's colours, on one sheet."""
    A, rows = G.t["atlas"], G.rows
    h, w = A.shape[0] // (len(G.names) * rows), A.shape[1] // (2 * WAYS)
    cells = [(k, v, q) for k in keys for v in range(rows) for q in (0, ROUND // 4)]
    across = max(2, math.ceil(math.sqrt(len(cells) * h / w)))
    out, where = np.zeros((-(-len(cells) // across) * h, across * w, 4), np.uint8), {}
    for i, (k, v, q) in enumerate(cells):
        s, F = k // 2 * rows + v, G.facts[k // 2]
        y0 = A.shape[0] - (s + 1) * h
        a, b = (A[y0:y0 + h, x:x + w].astype(np.float32) / 255 for x in (q * w, (q + WAYS) * w))
        al = np.maximum(a[..., 3:], .02)
        tone, leaf, occ, bloom = a[..., :1] / al, np.clip(a[..., 1:2] / al, 0, 1), np.clip(a[..., 2:3] / al, 0, 1), np.clip(b[..., 3:] / al, 0, 1)
        lin = (F[1, :3] * tone * (1 - leaf) + mean[k] * tone * 2 * leaf) * (1 - bloom) + F[4, :3] * tone * 2 * bloom
        if k % 2:
            lin = lin * .4 + SNOW * .6
        im = np.dstack([_srgb(lin * (.45 + .55 * occ) * gain[k]), (np.clip(a[..., 3] * 1.25, 0, 1) * 255).astype(np.uint8)])
        Y, X = i // across, i % across
        out[Y * h:(Y + 1) * h, X * w:(X + 1) * w] = _spread(im)
        where[k, v, q] = (X * w / out.shape[1], Y * h / out.shape[0], w / out.shape[1], h / out.shape[0])
    return Image.fromarray(out), where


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
        im, tilt, where = _twigs(G, close, mean, gain)
        twigs, bumps = g.texture(im, "Leaves"), g.texture(tilt, "Leaves, relief", quality=90)
        made: dict = {}
        stuff: dict = {}
        top, under = g.node("Trees", root), {}  # by kind
        for i in near[np.argsort(G.key[near], kind="stable")]:
            k, v, lod, s = int(G.key[i]), int(G.slot[i] % G.rows), int(level[i]), int(shade[i])
            kind, name = k // 2, G.names[k // 2] + (", snowed" if k % 2 else "")
            if (k, v, lod) not in made:
                cards, limbs, sides, skip, _ = LEVELS[lod]
                S = G.specimen(kind * G.rows + v)
                P, N, U, C, T = _leaves(S, cards, where[k])
                if kind not in stuff:
                    a, b = _bark(G, kind)
                    stuff[kind] = g.material(f"Bark, {G.names[kind]}", g.texture(a, f"Bark, {G.names[kind]}", True), rough=.93)
                    g.doc["materials"][stuff[kind]]["normalTexture"] = dict(index=g.texture(b, f"Bark, {G.names[kind]}, relief", True))
                p, n, u, t = _tubes(S, limbs, sides, skip, G.t["about"]["bark"][2])
                made[k, v, lod] = [g.primitive(T, 0, POSITION=P, NORMAL=N, TEXCOORD_0=U, COLOR_0=C), g.primitive(t, stuff[kind], POSITION=p, NORMAL=n, TEXCOORD_0=u)]
            if (k, s) not in stuff:
                stuff[k, s] = g.material(f"Leaves, {name} {s + 1}", twigs, tuple(np.clip(tints[k][s] / gain[k], 0, 1).round(4).tolist()), rough=.7, cut=True, both=True)
                g.doc["materials"][stuff[k, s]]["normalTexture"] = dict(index=bumps)
            if (k, v, lod, s) not in made:
                leaf, wood = made[k, v, lod]
                g.doc["meshes"].append(dict(name=f"{name} {v + 1}, {('near', 'middle', 'far')[lod]}", primitives=[leaf | dict(material=stuff[k, s]), wood]))
                made[k, v, lod, s] = len(g.doc["meshes"]) - 1
            if k not in under:
                under[k] = g.node(name[:1].upper() + name[1:], top)
            r, h = G.facts[kind, 0, :2]
            a, girth = -float(G.spin[i]) / 2, round(float(G.r[i] / r), 4)
            g.node(name, under[k], mesh=made[k, v, lod, s], translation=[round(float(q), 3) for q in G.pos[i]], rotation=[0, round(math.sin(a), 5), 0, round(math.cos(a), 5)], scale=[girth, round(float(G.h[i] / h), 4), girth])

    if len(far):
        im, where = _portraits(G, keys, mean, gain)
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
            P.append(_cards(G.pos[far[i]] + [0, 1, 0] * G.h[far[i], None] * .5 * tall, right * (G.r[far[i]] * wide[i] * 1.10)[:, None], up * tall)[0])
            front = np.cross(right, [0, 1.0, 0])
            side = np.array([-1, 1, 1, -1])[None, :, None]
            n = front[:, None] * .75 + right[:, None] * side * .6 + np.array([0, .45, 0])
            N.append((n / np.linalg.norm(n, axis=2, keepdims=True)).reshape(-1, 3))
            x0, y0, w, h = W[i, q].T
            U.append(np.stack([np.column_stack([x0 + w * (.5 + s * .47), y0 + h * (.5 - t * .48)]) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 1).reshape(-1, 2))
            C.append(np.repeat(colour[i], 4, 0))
        P, N, U, C = (np.vstack(v) for v in (P, N, U, C))
        o = np.arange(len(P) // 4)[:, None] * 4
        m = g.material("Trees far off", g.texture(im, "Trees far off"), rough=.9, cut=True, both=True)
        g.doc["materials"][m]["alphaCutoff"] = .3  # shrunk pictures are thinner than large ones, and a wood must not thin with them
        g.node("Trees far off", root, [g.primitive(np.vstack([o + [0, 1, 2], o + [0, 2, 3]]), m, POSITION=P.astype(np.float32), NORMAL=N.astype(np.float32), TEXCOORD_0=U.astype(np.float32), COLOR_0=C)])
    return dict(near=len(near), far=len(far))
