"""Things made `of` the cliff itself: the walls of a gorge that no survey sees, the old face beside a tomb front and the brow over it. A sheet (`skin`) or a cleft (`slot`)
told so is no built stone. It joins the skin of the cliffs (cliffs.py): the same blocks, beds, joints and photographed stone, with no seam where one ends and the other begins.

The shape is told; what is on it, closer than the points that were told, is made up like that of every other cliff here.
"""

from __future__ import annotations

import numpy as np
from . import nd as ndimage

STUFF, KINDS = "cliff", ("skin", "slot")
FINE, WORN, SIDE = .42, .27, 48  # metres between two points, in the walls of a cleft as well, and squares to the side of a tile


def its(p: dict) -> bool:
    return p.get("of") == STUFF and p.get("is") in KINDS


def _normals(P: np.ndarray) -> np.ndarray:
    N = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0))
    return N / np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)


def _spread(P: np.ndarray, *more, fine=FINE) -> list[np.ndarray]:
    """The same sheet with its points `fine` apart, as far as its longest row and column go."""
    m, n = (max(int(np.linalg.norm(np.diff(P, axis=a), axis=2).sum(a).max() / fine), 2) + 1 for a in (0, 1))
    # evenly along the sheet, not by the rows it was told in
    even = lambda a, k: (lambda s: np.interp(np.linspace(0, s[-1], k), s, np.arange(len(s))))(np.r_[0, np.maximum(np.linalg.norm(np.diff(P, axis=a), axis=2).mean(1 - a), 1e-6).cumsum()])
    at = np.meshgrid(even(0, m), even(1, n), indexing="ij")
    return [np.stack([ndimage.map_coordinates(q[..., k], at, order=1) for k in range(q.shape[2])], 2) if q.ndim == 3 else ndimage.map_coordinates(q, at, order=1) for q in (P, *more)]


def sheets(w) -> list[tuple[np.ndarray, np.ndarray, np.ndarray, bool]]:
    """Every such sheet in the world's own axes: its points, which way it looks, how much of the sky it sees, and whether water has cut it."""
    from . import slot, things
    from .earth import No
    out = []
    for t in things.said(w):
        try:
            if not any(its(p) for p in t.get("parts") or []):
                continue
            x, z = things._spot(w, t)
            if not w.grids[0].contains(x, z, 40):
                continue
            by, turn = (x, things._base(w, x, z), z), float(t.get("turn", 0))
            for p in things.check(t["parts"]):
                if not its(p):
                    continue
                if p["is"] == "slot":
                    a, b = things._turned(*slot.along(p["line"], p["wide"], 2.0)[0].T, turn)
                    w.data.setdefault("clefts", []).append(np.column_stack([a + x, b + z]))
                for P, N, sky, *_ in slot.walls(p) if p["is"] == "slot" else [(*things.sheet(p)[:2], None)]:
                    P, N, sky = _spread(P, N, np.ones(P.shape[:2]) if sky is None else sky, fine=WORN if p["is"] == "slot" else FINE)
                    for q, off in ((P, by), (N, (0, 0, 0))):
                        q[..., 0], q[..., 2] = things._turned(q[..., 0], q[..., 2], turn)
                        q += off
                    if p["is"] == "skin":  # it looks to where the air is; a slab that hangs in it has two faces
                        air = [float((w.height(*(P + s * 1.6 * N)[..., [0, 2]].reshape(-1, 2).T) < (P + s * 1.6 * N)[..., 1].ravel()).mean()) for s in (1, -1)]
                        thick = N * float(p.get("thick", .05)) / 2
                        for s, a, b in ((1, *air), (-1, *air[::-1])):
                            if a >= b or a > .6:
                                out.append((P + s * thick, s * N, sky, False))
                    else:
                        out.append((P, N, sky, True))
        except (No, KeyError, TypeError, ValueError):
            continue  # `stand` says what is wrong with it
    return out


def narrowed(w, was):
    """How much of its relief a cliff has room for (cliffs.py `_room`), and less by the walls of a cleft that was told: it is as wide as it was told, and what one sees through it stays in sight."""
    from scipy.spatial import cKDTree
    if not (narrow := w.data.get("clefts")):
        return was
    near = cKDTree(np.vstack(narrow))
    return lambda x, z: np.minimum(was(x, z), np.interp(near.query(np.column_stack([x, z]), distance_upper_bound=9)[0], [5, 9], [.3, 1]))


def scoured(n, x, y, z) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """What floods and falling grit leave of a wall of sandstone: beds that slant, each its own way, stand over the next one down as a lip and are scooped out below it, for some paces and
    then no more; and hollows between, as wide as a table. How far it stands out by that, metres, how much light the hollows lose, and the colour of each bed as a share of the rock's own: rose,
    cream, rust and purple, with thin lines in them that run as the beds do."""
    lies = (y + .17 * x + .08 * z + 1.5 * n[0](x / 13, y / 21, z / 13) + .22 * n[1](x / 2.9, y / 7, z / 2.9)) / 3.1
    lies = lies + .27 * np.sin(lies * 2.3 + 1)  # (thin beds among thick ones)
    k = np.floor(lies)
    f = lies - k
    own = lambda k, a: np.modf(np.abs(np.sin(k * 12.9898 + a) * 43758.5453))[0]
    there = lambda k: (.25 + 1.05 * own(k, 0) ** 1.5) * np.clip(1.1 * n[1](x / 8.3 + 5.1 * k, y / 40, z / 8.3) + .42, 0, 1)
    lip = there(k)
    out = lip * (1 - f) ** 1.5 * np.clip(f / .07, 0, 1) - .30 * lip
    above = there(k + 1)
    under = np.exp(-(1 - f) * 3.1 / .55) * np.clip(above / .7, 0, 1)
    scoop = np.clip(n[2](x / 2.7, y / 1.9, z / 2.7) - .12, 0, 1) * 1.15
    out = out - .22 * under * above - scoop
    hues = np.array([[1.62, 1.66, 1.62], [1.22, 1.02, .98], [1.02, .82, .70], [.70, .60, .70], [1.38, 1.30, 1.16], [.90, .74, .72]])
    fine = lies * 3 + .5 * n[2](x / 1.7, y / 5, z / 1.7)  # (three thin beds to a thick one)
    j = np.floor(fine)
    soft = np.clip((fine - j) / .22, 0, 1)[:, None]
    of = lambda j: hues[(own(j, 7.1) * len(hues)).astype(int) % len(hues)]
    hue = of(j - 1) * (1 - soft) + of(j) * soft
    hue = hue * .5 + .5 * hues[(own(k, 3.7) * len(hues)).astype(int) % len(hues)]
    lines = 1 + .13 * np.sin(fine * 21 + 3 * n[1](x / 2.1, y / 2.1, z / 2.1))
    return out + .12, np.clip(.62 * under + .55 * scoop, 0, .8), hue * lines[:, None]


def tiles(w, rock, tint, room, worn=False) -> list:
    """These sheets as tiles of the cliffs' skin: points, normals, colours, sky and bareness, quads. The walls of a cleft (`worn`) are asked for by themselves: water has rubbed them
    into long hollows, and they are not to be cut in blocks as the rest is."""
    out, had = [], 0
    n = rock.n
    laid = sheets(w)
    room = narrowed(w, room)
    for P, N, sky, cleft in laid:
        if cleft != worn:
            continue
        shape, q = P.shape[:2], P.reshape(-1, 3)
        x, y, z = q.T
        stands, deep, _ = rock.out(x, y, z, WORN if worn else FINE, np.full(len(q), .8))
        rim = np.minimum.reduce([a if s > 0 else a[::-1] if e == 0 else a[:, ::-1] for e in (0, 1) for s in (1, -1) for a in [np.indices(shape)[e]]]) * (WORN if worn else FINE)
        ease = np.clip(rim.ravel() / 2.5, 0, 1) * (.3 if worn else 1)  # where it meets its neighbour it keeps to what was told
        stands = np.clip(stands - 1.0, -1.2, 1.2) * (.1 + .9 * room(x, z)) * ease
        shade = pale = 0
        if worn:
            cut, shade, pale = scoured(n, x, y, z)
            stands = stands + cut * np.clip(rim.ravel() / 2.5, 0, 1)
        P = (q + N.reshape(-1, 3) * stands[:, None]).reshape(P.shape)
        M = _normals(P)
        M *= np.sign((M * N).sum()) or 1
        M = M.reshape(-1, 3)
        top = ndimage.maximum_filter(P[..., 1], 3).max()
        # beds and stains; and the black and rust that a desert's few rains have left in runs from the brink down
        c = np.tile(tint, (len(q), 1)) * (1 + .11 * n[0](x / 5, y / 5, z / 5) + .08 * n[2](x / 1.1, y / 1.1, z / 1.1) + .22 * n[1](x / 31, y / 19, z / 31))[:, None]
        run = np.clip(n[1](x / 2.3, y / 60, z / 2.3) * .9 + n[2](x / 6.5, y / 90, z / 6.5) * .8 - .05, 0, 1) * np.clip(.35 + .65 * (1 - (top - y) / 45), .25, 1) * (M[:, 1] < .5)
        grey = c.mean(1, keepdims=True) * np.array([.62, .54, .50])
        c = c * (1 - .8 * run[:, None]) + grey * .8 * run[:, None]
        c *= (1 - .35 * deep)[:, None]
        A = np.column_stack([np.clip(sky.ravel() * (1 - .5 * deep), .3, 1), np.ones(len(q))])
        if worn:
            above = np.maximum(y - w.height(*(q + 1.6 * N.reshape(-1, 3))[:, [0, 2]].T), 0)  # (over the floor a step out from it: under the wall itself the ground climbs already)
            low = np.exp(-above / .4)  # (damp, dust and the shade of the ground itself lie along its foot)
            up = np.clip((y - P[..., 1].min()) / max(float(np.ptp(P[..., 1])), 1), 0, 1)  # (each metre nearer the strip of sky it is lighter)
            c *= pale * ((1 - .62 * shade) * (1 - .45 * low) * (1.15 + 1.3 * up ** .7) * np.clip(1 + 1.3 * (M[:, 1] - N.reshape(-1, 3)[:, 1]), .45, 2))[:, None]  # (all light falls in from above: on a wall, however it leans, a lip shines and what hangs over is dark)
            ends = np.vstack([q[[0, -1]] for q in w.data["clefts"]])
            c *= 1 + np.exp(-np.hypot(x[:, None] - ends[:, 0], z[:, None] - ends[:, 1]).min(1) / 6)[:, None] * np.array([.60, .42, .28])  # what the open ground before it throws back on its last paces
            sky = sky * (1 - .85 * shade.reshape(sky.shape)) * (1 - .5 * low.reshape(sky.shape))
        c *= np.clip(sky.ravel(), .3, 1)[:, None] ** .5  # (the page knows only the shade that comes from near by)
        if worn:  # sand has drifted against it, over the shoe here and to the ankle there
            drift = np.clip((.22 + .26 * n[1](x / 2.3, y * 0, z / 2.3) - above) / .15, 0, 1)[:, None] * .8
            c = c * (1 - drift) + drift * np.array([.50, .305, .185]) * (.75 + .3 * np.abs(n[2](x / .5, y / .5, z / .5)))[:, None]
        I = np.arange(len(q)).reshape(shape)
        for a in range(0, shape[0] - 1, SIDE):
            for b in range(0, shape[1] - 1, SIDE):
                i = I[a:a + SIDE + 1, b:b + SIDE + 1]
                Q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], 2).reshape(-1, 4)
                p = P.reshape(-1, 3)
                if float((np.cross(p[Q[:, 2]] - p[Q[:, 0]], p[Q[:, 3]] - p[Q[:, 1]]) * M[Q[:, 0]]).sum()) < 0:
                    Q = Q[:, ::-1]
                use, inv = np.unique(Q, return_inverse=True)
                out.append((p[use].astype(np.float32), M[use].astype(np.float32), np.clip(c[use], .008, .85).astype(np.float32), A[use].astype(np.float32), inv.reshape(-1, 4)))
                had += len(Q)
    w.data["livingrock"] = had + (w.data.get("livingrock", 0) if worn else 0)
    return out
