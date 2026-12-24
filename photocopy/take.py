"""The finished look of a place, for programs that cannot run the viewer's shaders.

The viewer draws walls, windows, kerbs, railings, plants and people with shaders of its own, which no other program has. So
it is asked what it drew (`viewer/src/take.ts`): a browser opens the world without a window, every corner of everything near
comes back as numbers, this file says which flat piece goes where on which sheet, and the browser paints the sheets, in plain
colour with no light on them. What comes out is ordinary: triangles, pictures, bumps, how things shine, and the sky as light.
`gltf.py` puts it into a .glb.

How fine a piece is painted follows how far it is from where the photo was taken, so the sheets go where a camera will look.
"""

from __future__ import annotations

import functools
import http.server
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import webbrowser
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import cv2
import numpy as np

from . import serve

PAGE = 4096
PAD = 2  # texels left round every piece, so that neighbours do not bleed into it
SHARP = 0.00055  # radians a texel may cover, seen from the photo's spot: a little under a pixel of a 1080 line picture
FINEST = 0.004  # metres
ROCK = "Rock faces"
STUFF = ((.85, 0), (.5, 0), (.16, 0), (.35, 1))  # roughness and metal of the plain materials painted things are sorted into


class NoBrowser(RuntimeError):
    pass


@dataclass
class Piece:
    name: str
    way: str
    index: np.ndarray  # corners of one copy, three a triangle
    corners: int
    instances: int
    place: np.ndarray  # by copy and corner
    facing: np.ndarray
    colour: np.ndarray | None = None  # linear, and how rough
    metal: np.ndarray | None = None
    glow: np.ndarray | None = None  # and how solid
    keep: np.ndarray | None = None  # triangles worth having, counted through all copies
    chart: np.ndarray | None = None  # of each of those
    whole: np.ndarray | None = None  # of leaves, whether the picture's holes are to be shut
    on: np.ndarray | None = None  # and the place of each corner on the sheet of sprays

    @property
    def triangles(self) -> np.ndarray:
        """Corner numbers of every triangle of every copy."""
        return (self.index.reshape(1, -1, 3) + np.arange(self.instances)[:, None, None] * self.corners).reshape(-1, 3)


@dataclass
class Charts:
    """Flat pieces, a rectangle each."""
    piece: np.ndarray
    normal: np.ndarray
    across: np.ndarray
    up: np.ndarray
    low: np.ndarray  # least across and up
    size: np.ndarray  # metres
    far: np.ndarray  # metres from the eye
    kind: np.ndarray  # 0 whole, 1 plants, 2 railings and other things with holes
    texel: np.ndarray = None
    page: np.ndarray = None
    at: np.ndarray = None  # texels, the corner of its rectangle, padding left out
    wide: np.ndarray = None  # texels


@dataclass
class Taken:
    pieces: list[Piece] = field(default_factory=list)
    charts: Charts | None = None
    pages: list[bool] = field(default_factory=list)  # whether each has holes in it
    sheets: dict[tuple[int, str], np.ndarray] = field(default_factory=dict)
    ground: list[dict] = field(default_factory=list)
    walls: list[dict] = field(default_factory=list)  # those scanned from the ground: their colour, and which way they face along, up and out
    sky: np.ndarray | None = None  # light, floats, top row first, north in the middle
    exposure: float = 1.0
    eye: np.ndarray = None
    sun: np.ndarray = None  # its light, and the way to it
    way: np.ndarray = None
    balance: np.ndarray = None  # what a camera makes of that light's colour
    thin: float = 1500.0  # metres up at which a third of the haze is left
    air: np.ndarray = None  # what a metre of clean air takes of the light, and what the haze in it does
    trees: dict = field(default_factory=dict)  # grove.py reads them
    leaves: dict = field(default_factory=dict)  # the sheet that brush and flowers are cut from, and how its leaves lean


# ------------------------------------------------------------------------------------------------ which flat piece goes where

def _unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def _groups(tri: np.ndarray, P: np.ndarray, N: np.ndarray, far: np.ndarray | None = None) -> np.ndarray:
    """Triangles that share an edge and lie in one plane, by number. With `far`, how far off each is, none grows larger than it is far:
    the deck of a bridge that comes from the horizon is not painted all along as finely as where it passes."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    k = np.rint(P[tri.ravel()] * 500).astype(np.int64)
    _, v = np.unique(k[:, 0] * 73856093 ^ k[:, 1] * 19349663 * 4096 ^ k[:, 2] * 83492791 * 64, return_inverse=True)
    v = v.reshape(-1, 3)
    e = np.sort(np.concatenate([v[:, [0, 1]], v[:, [1, 2]], v[:, [2, 0]]]), 1)
    t = np.tile(np.arange(len(tri)), 3)
    o = np.lexsort((e[:, 1], e[:, 0]))
    e, t = e[o], t[o]
    same = (e[1:] == e[:-1]).all(1)
    a, b = t[:-1][same], t[1:][same]
    flat = (N[a] * N[b]).sum(1) > 0.9995
    whole = connected_components(coo_matrix((np.ones(flat.sum()), (a[flat], b[flat])), (len(tri),) * 2), directed=False)[1]
    if far is None:
        return whole
    many = np.bincount(whole)[whole] > 12  # a wall of two triangles would only be painted twice
    cell = 2.0 ** np.ceil(np.log2(np.maximum(far * .5, 4)))
    lot = np.column_stack([cell, np.floor(P[tri].mean(1) / cell[:, None])])
    flat &= ~many[a] | (lot[a] == lot[b]).all(1)
    return connected_components(coo_matrix((np.ones(flat.sum()), (a[flat], b[flat])), (len(tri),) * 2), directed=False)[1]


_SIDES = _unit(np.array([(x, y, z) for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if 0 < abs(x) + abs(y) + abs(z) < 3], float))


def _faces(tri: np.ndarray, P: np.ndarray, N: np.ndarray, eye: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Rock has no planes. Its triangles by patches that face much the same one of eighteen ways, none so large that one part of it
    could lie behind another: the patch of each, and which way each patch is read."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    k = np.rint(P[tri.ravel()] * 200).astype(np.int64)
    v = np.unique(k[:, 0] * 73856093 ^ k[:, 1] * 19349663 * 4096 ^ k[:, 2] * 83492791 * 64, return_inverse=True)[1].reshape(-1, 3)
    n, much = N.copy(), int(v.max()) + 1
    for _ in range(3):  # what is a dent and no more goes with what is round it
        at = np.stack([np.bincount(v.ravel(), np.repeat(n[:, i], 3), much) for i in range(3)], 1)
        n = _unit(at[v].sum(1))
    side = np.argmax(n @ _SIDES.T + 0.15 * (N @ _SIDES.T), 1)
    m = P[tri].mean(1)
    block = 2.0 ** np.ceil(np.log2(np.maximum(np.linalg.norm(m - eye, axis=1) * .1, 6)))
    cell = np.floor(m / block[:, None]).astype(np.int64) + 5000
    kind = (((cell[:, 0] * 10007 + cell[:, 1]) * 10007 + cell[:, 2]) * 32 + np.log2(block).astype(np.int64)) * 18 + side
    e = np.sort(np.concatenate([v[:, [0, 1]], v[:, [1, 2]], v[:, [2, 0]]]), 1)
    t = np.tile(np.arange(len(tri)), 3)
    o = np.lexsort((e[:, 1], e[:, 0]))
    e, t = e[o], t[o]
    same = (e[1:] == e[:-1]).all(1)
    a, b = t[:-1][same], t[1:][same]
    alike = kind[a] == kind[b]
    g = connected_components(coo_matrix((np.ones(alike.sum()), (a[alike], b[alike])), (len(tri),) * 2), directed=False)[1]
    return g, _SIDES[side[np.unique(g, return_index=True)[1]]]


def chart(pieces: list[Piece], eye: np.ndarray, reach: float = 220.0) -> Charts:
    """Lay every triangle that will be painted flat, joined to those in its own plane."""
    rows = []
    for q, p in enumerate(pieces):
        if p.way in ("paint", "leaf", "tuft"):
            continue
        tri = p.triangles
        a, b, c = (p.place[tri[:, i]] for i in range(3))
        x = np.cross(b - a, c - a)
        twice = np.linalg.norm(x, axis=1)
        d = np.linalg.norm((a + b + c) / 3 - eye, axis=1)
        rock = p.name == ROCK
        good = np.isfinite(twice) & (twice > (1e-9 if rock else np.maximum(1e-7, .25 * (.0009 * d) ** 2))) & (np.abs(a).max(1) < 2e5)
        if p.way == "cut":
            good &= (d < reach) | (not p.name.startswith("Plants"))
        p.keep = np.nonzero(good)[0]
        if not len(p.keep):
            p.chart = np.zeros(0, int)
            continue
        tri, N = tri[good], _unit(x[good])
        g, nor = _faces(tri, p.place, N, eye) if rock else (_groups(tri, p.place, N, d[good] if p.way != "cut" else None), None)
        n = g.max() + 1
        first = np.unique(g, return_index=True)[1]
        nor = N[first] if nor is None else nor
        level = np.abs(nor[:, 1]) > .92
        across = _unit(np.where(level[:, None], [1.0, 0, 0] - nor * nor[:, :1], np.cross([0, 1.0, 0], nor)))
        if p.way == "cut":  # leaves and the like lie any way at all: along their own longest side they take least room
            t = p.place[tri[first]]
            sides = np.stack([t[:, 1] - t[:, 0], t[:, 2] - t[:, 1], t[:, 0] - t[:, 2]], 1)
            across = _unit(sides[np.arange(n), np.linalg.norm(sides, axis=2).argmax(1)])
        lo, hi, across = _framed(p.place[tri], g, nor, across, level if p.way != "cut" else None)
        up = np.cross(nor, across)
        # the nearest point of the rectangle to the eye
        o = (p.place[tri[first, 0]] * nor).sum(1)
        flat = np.stack([(eye * w).sum(1) for w in (across, up)], 1)
        off = np.maximum(np.maximum(lo - flat, flat - hi), 0)
        side = (eye * nor).sum(1) - o
        far = np.sqrt((off**2).sum(1) + side**2) * np.where((side < 0) & (p.way != "cut"), 2.0, 1.0)  # what faces away is only seen by going round
        p.chart = g + sum(len(r[0]) for r in rows)
        rows.append((np.full(n, q), nor, across, up, lo, hi - lo, far, np.full(n, 3 if rock else 0 if p.way != "cut" else 1 if p.name.startswith("Plants") else 2)))
    return Charts(*(np.concatenate(c) for c in zip(*rows))) if rows else None


def _framed(at: np.ndarray, g: np.ndarray, nor: np.ndarray, across: np.ndarray, turns: np.ndarray | None):
    """The rectangle round every chart, and which way it runs. A deck or a pavement (`turns`) runs any way at all: of the sides of its
    longest triangle, the one that takes least room."""
    def box(way):
        lo, hi = np.full((len(nor), 2), np.inf), np.full((len(nor), 2), -np.inf)
        for i, w in enumerate((way, np.cross(nor, way))):
            q = (at * w[g][:, None]).sum(2)
            np.minimum.at(lo[:, i], g, q.min(1))
            np.maximum.at(hi[:, i], g, q.max(1))
        return lo, hi
    lo, hi = box(across)
    if turns is None or not turns.any():
        return lo, hi, across
    sides = at[:, [1, 2, 0]] - at
    o = np.lexsort((-np.linalg.norm(sides, axis=2).max(1), g))
    sides = sides[o[np.unique(g[o], return_index=True)[1]]]
    for k in range(3):
        way = _unit(sides[:, k] - nor * (sides[:, k] * nor).sum(1, keepdims=True))
        way = np.where((turns & (np.abs(np.linalg.norm(way, axis=1) - 1) < .01))[:, None], way, across)
        low, high = box(way)
        less = (high - low).prod(1) < (hi - lo).prod(1) * .98
        lo[less], hi[less], across = low[less], high[less], np.where(less[:, None], way, across)
    return lo, hi, across


def pack(c: Charts, sheets: int = 4, cuts: int = 1, size: int = PAGE) -> list[bool]:
    """Give every chart its place. Those that would not fit are painted coarser, all alike."""
    n = len(c.piece)
    c.texel, c.page, c.at, c.wide = np.zeros(n), np.zeros(n, int), np.zeros((n, 2), int), np.zeros((n, 2), int)
    pages: list[bool] = []
    for kind, most in enumerate((sheets, cuts, cuts, sheets)):
        i = np.nonzero(c.kind == kind)[0]
        if not len(i):
            continue
        coarse = (.4, .7, .25, .8)[kind]
        while True:
            t = np.maximum(np.maximum(c.far[i] * SHARP, FINEST) * coarse, c.size[i].max(1) / (size - 2 * PAD - 2))
            w = np.maximum(np.ceil(c.size[i] / t[:, None]).astype(int), 1)
            done = _shelves(w + 2 * PAD, size, most) if ((w + 2 * PAD).prod(1).sum() < .97 * most * size * size) else None
            if done is not None:
                break
            coarse *= 1.12
        c.texel[i], c.wide[i], c.at[i] = t, w, done[0] + PAD
        c.page[i] = done[1] + len(pages)
        pages += [kind in (1, 2)] * (int(done[1].max()) + 1)
    return pages


def _shelves(w: np.ndarray, size: int, most: int):
    order = np.lexsort((-w[:, 0], -w[:, 1]))
    at, page = np.zeros_like(w), np.zeros(len(w), int)
    x = y = high = p = 0
    for i, (a, b) in zip(order.tolist(), w[order].tolist()):
        if x + a > size:
            x, y, high = 0, y + high, 0
        if y + b > size:
            x, y, high, p = 0, 0, 0, p + 1
            if p >= most:
                return None
        high = max(high, b)
        at[i], page[i] = (x, y), p
        x += a
    return at, page


def _fold(n: np.ndarray) -> np.ndarray:
    """A direction in one number: which of 1024 by 1024 steps it is on an octahedron laid flat (take.ts unfolds it)."""
    n = n / np.abs(n).sum(1, keepdims=True)
    x, z = n[:, 0].copy(), n[:, 2].copy()
    under = n[:, 1] < 0
    sx, sz = np.where(x >= 0, 1, -1), np.where(z >= 0, 1, -1)
    x[under], z[under] = ((1 - np.abs(n[:, 2])) * sx)[under], ((1 - np.abs(n[:, 0])) * sz)[under]
    a, b = (np.rint((v + 1) / 2 * 1023).astype(int) for v in (x, z))
    return a + b * 1024


def spread(p: Piece, c: Charts, size: int = PAGE) -> np.ndarray:
    """Where each corner of each kept triangle goes on its sheet, 0 to 1, from the top left."""
    tri, g = p.triangles[p.keep], p.chart
    P = p.place[tri]
    u = ((P * c.across[g][:, None]).sum(2) - c.low[g, :1]) / c.size[g, :1].clip(1e-9)
    v = 1 - ((P * c.up[g][:, None]).sum(2) - c.low[g, 1:]) / c.size[g, 1:].clip(1e-9)
    return np.stack([(c.at[g, :1] + u * c.wide[g, :1]) / size, (c.at[g, 1:] + v * c.wide[g, 1:]) / size], 2)


def lay(p: Piece, c: Charts, size: int = PAGE) -> np.ndarray:
    out = np.zeros((p.instances * len(p.index), 4), np.float32)
    out[:, 2] = -9
    if len(p.keep):
        k = (p.keep[:, None] * 3 + [0, 1, 2]).ravel()
        out[k, :2] = spread(p, c, size).reshape(-1, 2)
        out[k, 2] = np.repeat(c.page[p.chart], 3)
        out[k, 3] = np.repeat(_fold(c.normal)[p.chart], 3)
    return out


# ------------------------------------------------------------------------------------------------ what comes back

def finish(t: Taken):
    """Carry each piece's edge out over its padding, and turn the way things face into bumps on their own piece."""
    c = t.charts
    for k, cut in enumerate(t.pages):
        colour, way, stuff, glow = (t.sheets[k, n] for n in ("colour", "way", "stuff", "glow"))
        n = len(colour)
        bump = np.empty((n, n, 3), np.uint8)
        bump[:] = (128, 128, 255)
        rock = c.kind == 3
        rough = (c.page == k) & (rock | (c.texel < .08) & (c.wide.min(1) > 3))
        for i in np.nonzero(rough)[0]:
            (x, y), (w, h) = c.at[i], c.wide[i]
            s = np.s_[y:y + h, x:x + w]
            v = way[s][..., :3] / 127.5 - 1
            q = np.stack([v @ c.across[i], v @ c.up[i], v @ c.normal[i]], -1)
            q[q[..., 2] < 0] *= -1
            if not rock[i] and q[..., 2].mean() < .75:  # it is lit as something it is not: what stands in the file is the plain truth
                continue
            q[..., 2] = np.maximum(q[..., 2], .2)
            bump[s] = np.rint(_unit(q) * 127.5 + 127.5)
        bare = way[..., 3] < 128
        bump[bare] = (128, 128, 255)
        _hidden(t, k, bare)
        near, lab = cv2.distanceTransformWithLabels(bare.astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
        src = np.nonzero(~bare)
        if len(src[0]):
            of = np.zeros(lab.max() + 1, np.int64)
            of[lab[src]] = src[0] * n + src[1]
            fill = np.nonzero(bare & (near < 24))
            at = of[lab[fill]]
            for a, b in ((colour, 3), (bump, 3), (stuff, 3), (glow, 3)):
                a[..., :b][fill] = a[..., :b].reshape(-1, b)[at]
        t.sheets[k, "bump"] = bump
        del t.sheets[k, "way"]


def _hidden(t: Taken, k: int, bare: np.ndarray):
    """Leave out the triangles that a material hides altogether: nothing was painted anywhere on them."""
    if t.pages[k]:
        return
    c = t.charts
    seen = cv2.dilate((~bare).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0  # one that is a sliver may well lie between the texels
    inside = np.array([[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4], [3, 3, 1], [3, 1, 3], [1, 3, 3]], float)
    inside /= inside.sum(1, keepdims=True)
    for p in t.pieces:
        if p.chart is None or not len(p.chart):
            continue
        on = np.nonzero((c.page[p.chart] == k) & (c.wide[p.chart].min(1) >= 4))[0]
        if not len(on):
            continue
        at = np.clip(np.einsum("sc,tcx->tsx", inside, spread(p, c)[on]) * len(bare), 0, len(bare) - 1).astype(int)
        gone = on[~seen[at[..., 1], at[..., 0]].any(1)]
        if len(gone):
            p.keep, p.chart = np.delete(p.keep, gone), np.delete(p.chart, gone)


class _Server(http.server.ThreadingHTTPServer):
    daemon_threads = True


class _Handler(serve.Handler):
    taken: Taken = None
    ask: dict = {}
    want: dict = {}
    over: threading.Event = None
    say = staticmethod(lambda *_: None)
    trouble: list = []

    def _reply(self, body: bytes, kind="application/octet-stream"):
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        p = urlsplit(self.path).path
        if p == "/take/ask":
            return self._reply(json.dumps(self.ask).encode(), "application/json")
        if p.startswith("/take/plan/"):
            q = self.taken.pieces[int(p.rsplit("/", 1)[1])]
            return self._reply(lay(q, self.taken.charts).tobytes())
        return super().do_GET()

    def do_POST(self):
        u = urlsplit(self.path)
        a = {k: v[0] for k, v in parse_qs(u.query).items()}
        raw = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        try:
            out = getattr(self, "take_" + u.path.rsplit("/", 1)[1])(a, raw)
        except Exception as e:  # the page would only say 500
            self.trouble.append(e)
            self.over.set()
            raise
        self._reply(out or b"", "application/json" if out else "text/plain")

    def take_trouble(self, a, raw):
        raise RuntimeError(raw.decode()[:2000])

    def take_piece(self, a, raw):
        n, copies, tris = int(a["corners"]), int(a["instances"]), int(a["triangles"])
        m, k = n * copies, tris * 12
        num = np.frombuffer(raw, np.float32, offset=k).reshape(-1, m, 4)
        p = Piece(a["name"], a["way"], np.frombuffer(raw, np.uint32, tris * 3).astype(np.int64), n, copies, num[0, :, :3], np.nan_to_num(num[1, :, :3], posinf=0, neginf=0))
        if p.way == "leaf":
            p.whole, p.colour, p.on = num[0, :, 3], num[2, :, :3], num[3, :, :2]
        if p.way == "tuft":
            up = num[1, :, 3]
            p.on = np.column_stack([up >= 5, np.where(up >= 5, up - 10, up), num[0, :, 3]])  # across, up, which picture
            p.colour, p.glow = num[2], num[3]
        if p.way == "paint":
            p.metal, p.colour, p.glow = (np.nan_to_num(v, posinf=0, neginf=0) for v in (num[1, :, 3], num[2], num[3]))
        self.taken.pieces.append(p)
        self.say(f"  {p.name}: {tris * copies:,} triangles")

    def take_plan(self, a, raw):
        t = self.taken
        t.eye = np.array(json.loads(raw)["eye"])
        t.charts = chart(t.pieces, t.eye, self.want["reach"])
        t.pages = pack(t.charts, self.want["sheets"], self.want["cuts"]) if t.charts else []
        self.say(f"  {len(t.charts.piece) if t.charts else 0:,} flat pieces on {len(t.pages)} sheets")
        on = [dict(id=i, pages=np.unique(t.charts.page[p.chart]).tolist()) for i, p in enumerate(t.pieces) if p.chart is not None and len(p.chart)]
        return json.dumps(dict(pages=[dict(cut=c, size=PAGE) for c in t.pages], pieces=on, ground=self.want["ground"], sky=self.want["sky"])).encode()

    def take_sheet(self, a, raw):
        n = int(a["size"])
        self.taken.sheets[int(a["page"]), a["part"]] = np.frombuffer(raw, np.uint8).reshape(n, n, 4).copy()
        if a["part"] == "glow":
            self.say(f"  sheet {int(a['page']) + 1} of {len(self.taken.pages)}")

    def take_ground(self, a, raw):
        n, g = int(a["size"]), self.want["ground"][int(a["n"])]
        if "row" not in g:
            g["row"] = dict(half=g["half"], cx=g["cx"], cz=g["cz"])
            self.taken.ground.append(g["row"])
        # rows come as the page's own pictures do: from the foot up under WebGL
        im = np.frombuffer(raw, np.uint8).reshape(n, n, 4)
        if a["part"] == "colour":
            self.say(f"  ground, {2 * g['half']:,.0f} m wide")
        g["row"][a["part"]] = im[::-1] if self.ask.get("webgl") else im

    def take_wall(self, a, raw):
        i, w, h = int(a["n"]), int(a["width"]), int(a["height"])
        if i == len(self.taken.walls):
            self.taken.walls.append({})
            self.say(f"  scanned wall {i + 1}, {w} by {h}")
        self.taken.walls[i][a["part"]] = np.frombuffer(raw, np.uint8).reshape(h, w, 4).copy()

    def take_trees(self, a, raw):
        T, part, flip = self.taken.trees, a["part"], self.ask.get("webgl")
        if part == "about":
            T["about"] = json.loads(raw)
            return
        about, floats = T["about"], part in ("stand", "wood")
        v = np.frombuffer(raw, np.float32 if floats else np.uint8)
        if part == "stand":
            T[part] = v.reshape(-1, 12)
        elif part == "wood":
            T[part] = v.reshape(-1, 4)
        else:
            w, h = about[part] if part != "bark" else (about["bark"][0] * len(about["kinds"]), about["bark"][1])
            im = v.reshape(h, w, 4)
            T[part] = im[::-1] if flip and part in ("atlas", "bark") else im

    def take_leaves(self, a, raw):
        self.taken.leaves[a["part"]] = np.frombuffer(raw, np.uint8).reshape(-1, int(a["width"]), 4)
        if "even" in a:  # what takes the scan's own green off its blades
            self.taken.leaves["grass-even"] = np.array([float(v) for v in a["even"].split(",")])

    def take_sky(self, a, raw):
        h = int(a["height"])
        im = np.frombuffer(raw, np.float32).reshape(h, 2 * h, 4)[..., :3]
        self.taken.sky, self.taken.exposure = (im[::-1] if self.ask.get("webgl") else im).copy(), float(a["exposure"])
        if not np.nanmax(self.taken.sky) > 0:
            raise RuntimeError("the sky came out black: what take.ts reads of sky.ts has changed")
        self.taken.sun, self.taken.way = (np.array([float(v) for v in a[k].split(",")]) for k in ("sun", "from"))
        self.taken.balance, self.taken.thin = np.array([float(v) for v in a["balance"].split(",")]), float(a["thin"])
        self.taken.air = np.array([float(v) for v in a["air"].split(",")]).reshape(2, 3)

    def take_done(self, a, raw):
        self.over.set()


# ------------------------------------------------------------------------------------------------ a browser to ask

def browser() -> str | None:
    """A Chrome, or anything built on it, that can be run without a window."""
    if os.environ.get("CHROME"):
        return os.environ["CHROME"]
    for n in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome", "microsoft-edge", "msedge", "brave-browser"):
        if f := shutil.which(n):
            return f
    home = Path.home()
    usual = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
             "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser", home / "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
    for e in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"):
        if os.environ.get(e):
            usual += [Path(os.environ[e]) / p for p in ("Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe")]
    for root in (os.environ.get("PLAYWRIGHT_BROWSERS_PATH"), "/opt/pw-browsers", home / ".cache/ms-playwright", home / "Library/Caches/ms-playwright"):
        if root and Path(root).is_dir():
            usual += sorted(Path(root).glob("chromium*/chrome-*/chrome"), reverse=True) + sorted(Path(root).glob("chromium*/chrome-mac*/*.app/Contents/MacOS/*"), reverse=True)
    return next((str(p) for p in usual if Path(p).is_file()), None)


def take(doc: dict, files: dict[str, bytes], eye=None, ground: list[dict] = (), sheets: int = 4, cuts: int = 1, reach: float = 220.0, sky: int = 1024, patience: float = 1500, say=print) -> Taken:
    """Open a world (as `export.shareable` hands it over) in a browser and take what it draws."""
    if not (serve.DIST / "index.html").is_file():
        raise NoBrowser("the viewer is not built: cd viewer && npm ci && npm run build")
    gpu = bool(os.environ.get("PHOTOCOPY_GPU"))
    with tempfile.TemporaryDirectory(prefix="photocopy-") as tmp:
        world = Path(tmp) / "world"
        world.mkdir()
        for n, raw in files.items():
            (world / n).parent.mkdir(parents=True, exist_ok=True)
            (world / n).write_bytes(raw)
        (world / "world.json").write_text(json.dumps(doc), encoding="utf-8")
        H = type("Handler", (_Handler,), dict(world=world, taken=Taken(), over=threading.Event(), trouble=[], say=staticmethod(say), ask=dict(eye=None if eye is None else [float(v) for v in eye], webgl=not gpu),
                                              want=dict(ground=[dict(g) for g in ground], sheets=sheets, cuts=cuts, reach=reach, sky=sky)))
        with _Server(("127.0.0.1", 0), H) as s:
            threading.Thread(target=s.serve_forever, daemon=True).start()
            url = f"http://127.0.0.1:{s.server_port}/?world=world/&hold&take{'' if gpu else '&webgl'}"
            exe, run = browser(), None
            try:
                if exe:
                    soft = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] if sys.platform == "linux" and not Path("/dev/dri").exists() else []
                    # nothing leaves the machine: every name but this one leads nowhere
                    run = subprocess.Popen([exe, "--headless=new", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
                                            f"--user-data-dir={Path(tmp) / 'browser'}", "--window-size=900,600", *soft, *(["--no-sandbox"] if hasattr(os, "geteuid") and os.geteuid() == 0 else []), url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                elif not webbrowser.open(url):
                    raise NoBrowser("no browser was found to draw the place with; set CHROME to where one is")
                else:
                    say("  a page has opened in your browser: leave it in front until this is done")
                for _ in range(int(patience)):
                    if H.over.wait(1):
                        break
                    if run and run.poll() is not None:
                        raise NoBrowser("the browser stopped before it was done")
                else:
                    raise NoBrowser("the browser took too long")
            finally:
                if run and run.poll() is None:
                    run.terminate()
                    try:
                        run.wait(10)
                    except subprocess.TimeoutExpired:
                        run.kill()
                s.shutdown()
        if H.trouble:
            raise H.trouble[0]
    t = H.taken
    if t.charts:
        finish(t)
    return t


# ------------------------------------------------------------------------------------------------ painted things

def _bits(index: np.ndarray) -> np.ndarray:
    """Which blade, leaf or stem each triangle of a mesh belongs to."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    t = index.reshape(-1, 3)
    n = int(t.max()) + 1
    return connected_components(coo_matrix((np.ones(len(t) * 2), (np.concatenate([t[:, 0], t[:, 1]]), np.concatenate([t[:, 1], t[:, 2]]))), (n, n)), directed=False)[1][t[:, 0]]


def painted(t: Taken, most: int = 1_200_000, ground=None) -> dict[tuple[str, int, bool], tuple[np.ndarray, ...]]:
    """Every painted thing by its name, what it is made of and whether it shines by itself: places, ways, linear colours, triangles.
    Of plants, whose blades are past counting, about `most` triangles are kept: all those near, and whole blades of the rest.
    `ground(x, z)`: its height. A blade that the viewer has no use for from where it stands is put away under it."""
    found, green = [], []
    for p in t.pieces:
        if p.way != "paint":
            continue
        tri = p.triangles
        a, b, c = (p.place[tri[:, i]] for i in range(3))
        twice = np.linalg.norm(np.cross(b - a, c - a), axis=1)
        good = np.isfinite(twice) & (twice > 1e-9) & (np.abs(a).max(1) < 2e5) & (p.glow[tri, 3].min(1) > .3)
        good &= ~(np.stack([a, b, c]) == 0).all(2).any(0)  # a corner the viewer sent to nowhere
        if p.name.startswith("Plants") and ground and good.any():
            q = a[good]
            good[good] = q[:, 1] > ground(q[:, 0], q[:, 2]) - 1.2
        if not good.any():
            continue
        found.append([p, tri, good])
        if p.name.startswith("Plants"):
            near = np.maximum(np.linalg.norm(a[good] - t.eye, axis=1), 1.5)
            green.append((len(found) - 1, near, twice[good]))
    # a blade is worth its size as it is seen; which of two alike goes is chance, the same one every time
    if sum(len(n) for _, n, _ in green) > most:
        lo, hi = 1e-9, 1e9
        for _ in range(50):
            k = math.sqrt(lo * hi)
            lo, hi = (k, hi) if sum(np.minimum(k * w / n**2, 1).sum() for _, n, w in green) < most else (lo, k)
        rng = np.random.default_rng(3)
        for i, near, w in green:
            p, tri, good = found[i]
            bit = np.repeat(np.arange(p.instances), len(p.index) // 3)[good] * (p.corners + 1) + np.tile(_bits(p.index), p.instances)[good]
            _, of = np.unique(bit, return_inverse=True)
            share = np.bincount(of, np.minimum(lo * w / near**2, 1)) / np.bincount(of)
            keep = good.copy()
            keep[good] = (rng.random(len(share)) < share)[of]
            found[i][2] = keep
    rows: dict[tuple[str, int, bool], list] = {}
    for p, tri, good in found:
        if not good.any():
            continue
        tri = tri[good]
        rough, metal = p.colour[tri, 3].mean(1), p.metal[tri].mean(1)
        like = np.argmin([np.abs(rough - r) + 1.5 * np.abs(metal - m) for r, m in STUFF], 0)
        lamp = p.glow[tri, :3].max((1, 2)) * t.exposure > .25
        for k in np.unique(like * 2 + lamp):
            rows.setdefault((p.name.split(",")[0], int(k) // 2, bool(k % 2)), []).append((p, tri[like * 2 + lamp == k]))
    out = {}
    for key, parts in rows.items():
        P, N, C, T, n = [], [], [], [], 0
        for p, tri in parts:
            use, i = np.unique(tri, return_inverse=True)
            c = p.glow[use, :3] * t.exposure if key[2] else p.colour[use, :3]
            face = p.facing[use]
            if (lost := np.abs(face).sum(1) < .1).any():  # a corner that says nowhere: the way its triangle lies
                x = np.cross(p.place[tri[:, 1]] - p.place[tri[:, 0]], p.place[tri[:, 2]] - p.place[tri[:, 0]])
                flat_ = np.empty_like(face)
                flat_[i.ravel()] = np.repeat(_unit(x), 3, 0)
                face[lost] = flat_[lost]
            rec = np.column_stack([p.place[use], face, c]).astype(np.float32)
            _, first, back = np.unique(np.ascontiguousarray(np.rint(rec * np.repeat([2000, 100, 500], 3)).astype(np.int32)).view("V36").ravel(), return_index=True, return_inverse=True)
            P.append(rec[first, :3]); N.append(_unit(rec[first, 3:6]).astype(np.float32)); C.append(rec[first, 6:])
            f = back.ravel()[i.ravel()].reshape(-1, 3)
            T.append(f[(f != np.roll(f, 1, 1)).all(1)] + n)  # corners that fell together leave no triangle
            n += len(first)
        out[key] = tuple(np.concatenate(v) for v in (P, N, C, T))
    return out


def sprays(t: Taken) -> dict[bool, tuple[np.ndarray, ...]]:
    """Brush, flowers and reeds, by whether their pictures' holes are shut: places, ways, places on the sheet, linear colours, triangles."""
    rows: dict[bool, list] = {}
    for p in t.pieces:
        if p.way != "leaf":
            continue
        tri = p.triangles
        a, b, c = (p.place[tri[:, i]] for i in range(3))
        twice = np.linalg.norm(np.cross(b - a, c - a), axis=1)
        away = np.maximum(np.linalg.norm(a - t.eye, axis=1), 1)
        good = np.isfinite(twice) & (twice > np.maximum(1e-7, .5 * (.0004 * away) ** 2)) & (np.abs(a).max(1) < 2e5)
        shut = p.whole[tri].min(1) > .5
        for k in (False, True):
            if (m := good & (shut == k)).any():
                use, i = np.unique(tri[m], return_inverse=True)
                rows.setdefault(k, []).append((p.place[use], _unit(p.facing[use]), p.on[use], p.colour[use], i.reshape(-1, 3)))
    out = {}
    for k, r in rows.items():
        at = np.cumsum([0, *(len(q[0]) for q in r)])
        out[k] = *(np.concatenate([q[i] for q in r]).astype(np.float32) for i in range(4)), np.concatenate([q[4] + n for q, n in zip(r, at)])
    return out


def tufts(t: Taken, most: int) -> tuple[np.ndarray, ...] | None:
    """Grass, which is pictures of tufts: places, ways, places on a picture and which, its living colour and how withered it is, its straw and how
    close it stands, triangles. About `most` of those, all the near ones."""
    rows = []
    for p in t.pieces:
        if p.way != "tuft":
            continue
        tri = p.triangles
        a, b, c = (p.place[tri[:, i]] for i in range(3))
        twice = np.linalg.norm(np.cross(b - a, c - a), axis=1)
        good = np.isfinite(twice) & (twice > 1e-6) & (np.abs(a).max(1) < 2e5)
        if good.any():
            bit = np.repeat(np.arange(p.instances), len(p.index) // 3)[good] * (p.corners + 1) + np.tile(_bits(p.index), p.instances)[good]
            rows.append((p, tri[good], np.unique(bit, return_inverse=True)[1], np.maximum(np.linalg.norm(a[good] - t.eye, axis=1), 1.5)))
    if not rows:
        return None
    if (n := sum(len(r[1]) for r in rows)) > most:  # with distance they go by chance, whole tufts at a time
        rng = np.random.default_rng(5)
        far = np.concatenate([r[3] for r in rows])
        lo, hi = 1e-3, 1e6
        for _ in range(50):
            k = math.sqrt(lo * hi)
            lo, hi = (k, hi) if np.minimum(k / far, 1).sum() < most else (lo, k)
        for i, (p, tri, bit, away) in enumerate(rows):
            keep = (rng.random(bit.max() + 1) < np.minimum(lo * np.bincount(bit) / np.bincount(bit, away), 1))[bit]
            rows[i] = p, tri[keep], bit[keep], away[keep]
    out, n = [], 0
    for p, tri, *_ in rows:
        use, i = np.unique(tri, return_inverse=True)
        out.append((p.place[use], _unit(p.facing[use]), p.on[use], p.colour[use], p.glow[use], i.reshape(-1, 3) + n))
        n += len(use)
    return tuple(np.concatenate(v) for v in zip(*out))


def flat(t: Taken) -> dict[tuple[str, int], tuple[np.ndarray, ...]]:
    """Every piece painted on a sheet, by its name and the sheet: places, ways, places on the sheet, triangles."""
    rows: dict[tuple[str, int], list] = {}
    for p in t.pieces:
        if p.chart is None or not len(p.chart):
            continue
        uv, page = spread(p, t.charts), t.charts.page[p.chart]
        P = p.place[p.triangles[p.keep]]
        for k in np.unique(page):
            m = page == k
            rows.setdefault((p.name.split(",")[0], int(k)), []).append(np.concatenate([P[m], np.repeat(t.charts.normal[p.chart[m]][:, None], 3, 1), uv[m]], 2).reshape(-1, 8))
    out = {}
    for key, r in rows.items():
        r = np.concatenate(r).astype(np.float32)
        _, first, back = np.unique(np.column_stack([np.rint(r[:, :3] * 1000), np.rint(r[:, 3:6] * 200), np.rint(r[:, 6:] * 32768)]).astype(np.int32).copy().view(f"V{32}").ravel(), return_index=True, return_inverse=True)
        out[key] = r[first, :3], r[first, 3:6], r[first, 6:], back.reshape(-1, 3)
    return out


@functools.lru_cache(1)
def able() -> bool:
    return bool(browser())
