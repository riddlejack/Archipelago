"""Cars, vans, buses and the rest, made once and kept in viewer/public/vehicles/.

  python library/make/vehicles.py [names]      needs numpy scipy scikit-image manifold3d fast-simplification embreex
  node library/make/vehicles_lighter.mjs       afterwards: a third to a half of the triangles say nothing, and go

vehicles_shape.py is how bodywork is worked out, vehicles_kinds.py how it is dressed,
vehicles_cars.py, vehicles_new.py, vehicles_old.py, vehicles_seventies.py and vehicles_work.py every design, vehicles_wheels.py the wheels. Everything is ours,
stands for no maker's car, and is given to the public domain (CC0).

Each design is kept at four levels: near, with gaps, lamps, grille and cabin all cut and built; middle; far, a thousand or two
triangles; and a speck, for down the street. Only the left half of a car is kept, and what is on one side alone.
"""
from __future__ import annotations

import gzip
import json
import struct
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from vehicles_shape import CS, M, F, Body, Skin, Wrap, above, ahead, band, box, lathe, mf, poly, side, tube  # noqa: E402

OUT = Path(__file__).resolve().parents[2] / "viewer" / "public" / "vehicles"

from vehicles_mats import MATS  # noqa: E402
ID = {m: i for i, m in enumerate(MATS)}

NEAR, MID, FAR = 2, 1, 0
SPECK = 3  # built as the far one is, with next to nothing on it
SHINY = {"paint", "paint2", "gloss", "white", "box"}


class Build:
    """One car at one level of detail, being cut and put together."""

    speck = False

    def __init__(self, body: Body, skin: Skin, lod: int, tris=(420, 1500, 3400), most=.2):
        self.most = most  # the longest edge left in paint
        self.b, self.skin, self.lod, self.n = body, skin, lod, tris[lod]
        self.tags: dict[int, tuple[str, bool]] = {}
        self.pieces = [[self.tag(skin.solid(self.n), "paint", True), None]]
        self.half: list = []   # parts of the left half
        self.whole: list = []  # parts there is one of

    def tag(self, m, mat, skin=False):
        m = m.as_original()
        self.tags[m.original_id()] = (mat, skin)
        return m

    # ---------------------------------------------------------------- on the skin
    def flush(self, cut, mat):
        """Another material, level with what is round it."""
        cut = self.tag(cut, "drop")
        out = []
        for m, k in self.pieces:
            inn = m ^ cut
            if inn.is_empty() or inn.volume() < 1e-9:
                out.append([m, k]); continue
            out += [[m - cut, k], [inn, mat]]
        self.pieces = out

    def sink(self, cut, mat, deep, wall=None, coarse=False):
        """Cut in to a depth under the skin; `coarse` where nobody can see how its floor runs."""
        if self.lod == FAR or (self.lod == MID and deep < 0.02):
            return self.flush(cut, mat)
        floor = self.skin.solid(self.n, deep) if deep < 0.02 and not coarse else self.skin.solid(max(300, self.n // 4), level=-deep)
        cut = self.tag(cut, wall or mat) - self.tag(floor, mat, True)
        self.pieces = [[m - cut, k] for m, k in self.pieces]

    def hole(self, cut, wall="gap"):
        cut = self.tag(cut, wall)
        self.pieces = [[m - cut, k] for m, k in self.pieces]

    def cover(self, cut, mat, deep=0.003, level=None):
        """A sheet that follows the skin: glass."""
        s = self.tag(self.skin.solid(level or self.n, deep), mat, True)
        self.half.append(s ^ self.tag(cut, "drop"))

    def rim(self, cut, mat, out=0.004, deep=0.012, div=1):
        """A solid strip that follows the skin and stands a little proud of it."""
        if self.lod == FAR:
            return
        if self.lod == MID:
            return self.flush(cut, mat)
        a, b = self.skin.solid(self.n // div, -out), self.skin.solid(self.n // div, deep)
        self.half.append((self.tag(a, mat, True) - self.tag(b, "drop")) ^ self.tag(cut, mat))

    # ---------------------------------------------------------------- parts beside it
    def add(self, m, mat, whole=False, least=MID):
        if self.lod >= least:
            (self.whole if whole else self.half).append(self.tag(m, mat))

    # ---------------------------------------------------------------- into triangles
    def _tris(self, m, over=None, half=True, skin=True):
        if half:
            m = m.trim_by_plane((1, 0, 0), 0)
        # a cut leaves many needles, and the light comes from the field anyway
        # and the skin's points are where they are for the light's sake
        m = m.simplify(.025 if self.speck else (.010, .0018 if skin else .0045, .00018 if skin else .0008)[self.lod])
        if m.is_empty():
            return []
        q = m.to_mesh()
        v, t, runs, ids = np.asarray(q.vert_properties, float)[:, :3], np.asarray(q.tri_verts), q.run_index, q.run_original_id
        out = []
        for i, o in enumerate(ids):
            mat, skin = self.tags.get(int(o), ("drop", False))
            r = t[runs[i] // 3:runs[i + 1] // 3]
            if mat == "drop" or not len(r):
                continue
            if half:
                r = r[~np.all(np.abs(v[r][:, :, 0]) < 2e-5, axis=1)]
            if len(r):
                out.append((v, r, over if over and skin and mat == "paint" else mat, skin))
        return out

    def corners(self, half=True):
        """Every triangle: corner points, corner normals, material."""
        P, N, K = [], [], []
        todo = [(m, k) for m, k in self.pieces] + [(m, None) for m in self.half] if half else [(m, None) for m in self.whole]
        for m, over in todo:
            if m.is_empty():
                continue
            for v, t, mat, skin in self._tris(m, over, half, any(self.tags.get(int(i), ('', False))[1] for i in m.to_mesh().run_original_id)):
                p = v[t]
                e = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
                a = np.linalg.norm(e, axis=1)
                ok = a > 1e-10
                t, p, e, a = t[ok], p[ok], e[ok], a[ok]
                if not len(t):
                    continue
                f = e / a[:, None]
                if skin:
                    u, inv = np.unique(t, return_inverse=True)
                    # a cut runs along flat triangles, a little inside the skin: the light is the skin's
                    f0 = np.abs(self.b(*v[u].T)) < .003
                    w = v[u].copy(); w[f0] = self.b.onto(w[f0], times=2)
                    g = self.b.grad(w)[0]
                    g[np.abs(v[u, 0]) < 2e-5, 0] = 0
                    n = g[inv.reshape(t.shape)]
                    # what faces the other way was never skin
                    n = np.where((np.einsum("ij,ikj->ik", f, n) < 0.1)[..., None], f[:, None], n)
                else:
                    n = creased(p, f, a, half)
                    if mat in ("box", "white", "trim"):  # a big flat sheet still darkens toward its edges
                        p, n = fuller(p, n, lambda q: (np.zeros_like(q),), 0, .05, (2.0, 1.0, .5)[self.lod], 3)
                    elif mat in ("canvas", "paint") and self.lod:  # (told at its corners alone, which lie under a rail, the whole of it went dark)
                        p, n = fuller(p, n, lambda q: (np.zeros_like(q),), 0, .05, (2.0, .45, .20)[self.lod], 3)
                l = np.linalg.norm(n, axis=2, keepdims=True)
                n = np.where(np.isfinite(l) & (l > 1e-6), n / np.maximum(l, 1e-9), f[:, None]) if len(n) == len(f) else n / np.maximum(l, 1e-9)
                if skin and self.lod and mat in SHINY:
                    p, n = fuller(p, n, self.b.grad, *((1.5, .05, self.most, 3) if self.lod == NEAR else (4.5, .07, self.most * 2, 2)))
                P.append(p); N.append(n); K.append(np.full(len(p), ID[mat]))
        if not P:
            return np.zeros((0, 3, 3)), np.zeros((0, 3, 3)), np.zeros(0, int)
        return np.concatenate(P), np.concatenate(N), np.concatenate(K)


def fuller(p, n, grad, limit, least, most, times):
    """Splits edges whose middle faces elsewhere than its two ends say, so that light runs evenly over big triangles. Points stay on the old
    edges, so nothing opens between neighbours."""
    for _ in range(times):
        a, b = p.reshape(-1, 3), p[:, [1, 2, 0]].reshape(-1, 3)
        na, nb = n.reshape(-1, 3), n[:, [1, 2, 0]].reshape(-1, 3)
        l = np.linalg.norm(a - b, axis=1); long = l > least
        mid, m = (a + b) / 2, na + nb
        m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9)
        g = m.copy()
        if limit:
            g[long] = grad(mid[long])[0]
        dot = np.einsum("ij,ij->i", g, m)
        cut = long & ((dot < np.cos(np.radians(limit))) & (dot > .5) | (l > most)) & (np.abs(mid[:, 0]) > 1e-4)
        if not cut.any():
            break
        # both sides of an edge see the same middle, so they agree unless a crease lies along it
        cut, g, mid = cut.reshape(-1, 3), g.reshape(-1, 3, 3), mid.reshape(-1, 3, 3)
        c = cut.sum(1)
        P, N = [p[c == 0]], [n[c == 0]]

        def put(*tri):
            P.append(np.stack([t[0] for t in tri], 1)); N.append(np.stack([t[1] for t in tri], 1))
        for r in range(3):
            i, j, k = r, (r + 1) % 3, (r + 2) % 3
            V = lambda s_, q: (p[s_, q], n[s_, q])
            E = lambda s_, q: (mid[s_, q], g[s_, q])
            one = (c == 1) & cut[:, i]
            put(V(one, i), E(one, i), V(one, k)); put(E(one, i), V(one, j), V(one, k))
            two = (c == 2) & ~cut[:, i]  # the edge from i to j stays whole
            put(V(two, i), V(two, j), E(two, j)); put(V(two, i), E(two, j), E(two, k)); put(E(two, k), E(two, j), V(two, k))
        al = c == 3
        V = lambda q: (p[al, q], n[al, q]); E = lambda q: (mid[al, q], g[al, q])
        for r in range(3):
            put(V(r), E(r), E((r + 2) % 3))
        put(E(0), E(1), E(2))
        p, n = np.concatenate(P), np.concatenate(N)
    return p, n


def creased(p, f, a, half=False, limit=0.8):
    """Normals shared by neighbours that lie within some 37 degrees of one another."""
    key = np.round(p.reshape(-1, 3) / 2e-5).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    order = np.argsort(inv, kind="stable")
    start = np.flatnonzero(np.r_[True, np.diff(inv[order]) > 0, True])
    fc = np.repeat(np.arange(len(p)), 3)
    # weigh by the angle at the corner, so that slivers do not pull
    e = p[:, [1, 2, 0]] - p; g = p[:, [2, 0, 1]] - p
    ang = np.arccos(np.clip(np.einsum("ijk,ijk->ij", e, g) / np.maximum(np.linalg.norm(e, axis=2) * np.linalg.norm(g, axis=2), 1e-12), -1, 1)).reshape(-1)
    ang = np.nan_to_num(ang)
    out = np.empty((len(p) * 3, 3))
    for s, t in zip(start, start[1:]):
        c = order[s:t]
        n = f[fc[c]]
        w = (n @ n.T > limit) * ang[c][None]
        out[c] = w @ n
    if half:
        q = np.abs(p.reshape(-1, 3)[:, 0]) < 2e-5
        side = np.abs(f[fc][:, 0]) < 0.5
        out[q & side, 0] = 0
    return out.reshape(-1, 3, 3)


# ------------------------------------------------------------------------------------------------ how much light gets in

def occlusion(p, n, sc, rays=48, foot=None, off=.003):
    """Share of the light from all round that reaches each point; the road under a car gives next to none."""
    from embreex import rtcore_scene as rs
    from embreex.mesh_construction import TriangleMesh
    scene = rs.EmbreeScene()
    TriangleMesh(scene, sc.astype(F))
    i = np.arange(rays) + 0.5
    phi, z = i * 2.399963, np.sqrt(1 - i / rays)  # evenly, weighed by the cosine
    s = np.sqrt(1 - z * z)
    d = np.stack([np.cos(phi) * s, np.sin(phi) * s, z], 1)
    up = np.where(np.abs(n[:, 1:2]) < 0.9, [[0, 1, 0]], [[1, 0, 0]])
    a = np.cross(up, n); a /= np.linalg.norm(a, axis=1, keepdims=True)
    b = np.cross(n, a)
    out = np.zeros(len(p))
    # the same rays from everywhere: what error is left changes as smoothly as the skin does
    for k in range(rays):
        v = a * d[k, 0] + b * d[k, 1] + n * d[k, 2]
        o = p + n * off + v * 0.002
        t = scene.run(o.astype(F), v.astype(F))
        free = np.where(np.asarray(t) < 0, 1.0, 0.0)
        if foot:
            down = v[:, 1] < -1e-3
            q = o + v * (o[:, 1] / np.maximum(-v[:, 1], 1e-3))[:, None]
            dx, dz = np.abs(q[:, 0]) - foot[0], np.maximum(q[:, 2] - foot[1], foot[2] - q[:, 2])
            free *= np.where(down, np.clip(0.25 + np.maximum(dx, dz) / 0.7, 0.06, 1), 1)
        out += free
    return out / rays


# ------------------------------------------------------------------------------------------------ keeping them

def weld(p, n, k, ao, unit=4096):
    """Triangles into shared vertices: whole numbers, position to a quarter of a millimetre."""
    q = np.concatenate([np.round(p.reshape(-1, 3) * unit), np.round(n.reshape(-1, 3) * 1000)], 1).astype(np.int64)
    key = np.concatenate([q, np.repeat(k, 3)[:, None]], 1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    A = np.zeros(len(first)); c = np.zeros(len(first))
    np.add.at(A, inv, ao); np.add.at(c, inv, 1)
    idx = inv.reshape(-1, 3)
    # in the order they are first used, which packs better and draws better
    order = np.full(len(first), -1); seen = []
    for i in idx.reshape(-1):
        if order[i] < 0:
            order[i] = len(seen); seen.append(i)
    seen = np.array(seen)
    f = first[seen]
    return p.reshape(-1, 3)[f], n.reshape(-1, 3)[f], np.repeat(k, 3)[f], (A / c)[seen], order[idx]


def near_order(p, k, mats_last):
    """Triangles sorted so that see-through ones come last, and by where they are."""
    c = p.mean(1)
    cell = np.floor(c / 0.25).astype(int)
    return np.lexsort((cell[:, 0], cell[:, 1], cell[:, 2], np.isin(k, mats_last)))


def write(name, info, levels):
    """name.bin: length of the header, the header, then for each block its vertices and triangles, all gzipped."""
    # sixteen bits have to do from one end of it to the other
    unit = next(u for u in (4096, 2048, 1024) if max(np.ptp(v[0], axis=0).max() for _, _, v in levels) * u < 32700)
    head, body, at = dict(info, unit=unit, blocks=[]), [], 0

    def put(a):
        nonlocal at
        b = a.tobytes(); b += b"\0" * (-len(b) % 4); body.append(b); at += len(b)
        return at - len(b)
    for lod, half, (p, n, k, ao, t) in levels:
        # differences between neighbours pack better than places
        d = lambda a: np.diff(a, axis=0, prepend=0)
        v = d(np.round(p * unit).astype(np.int32)).astype("<i2")
        o = octa(n)
        head["blocks"].append(dict(lod=lod, half=half, verts=len(p), tris=len(t), pos=put(v.T.copy()), nor=put(d(o).astype("<i2").T.copy()), mat=put(np.stack([k, np.round(ao * 255)], 0).astype(np.uint8)),
                                   idx=put(np.diff(t.reshape(-1).astype(np.int32), prepend=0).astype("<i2" if len(p) < 32000 else "<i4")), wide=len(p) >= 32000))
    h = json.dumps(head, separators=(",", ":")).encode(); h += b" " * (-len(h) % 4)
    raw = struct.pack("<I", len(h)) + h + b"".join(body)
    OUT.mkdir(parents=True, exist_ok=True)
    z = gzip.compress(raw, 9, mtime=0)
    (OUT / f"{name}.bin").write_bytes(z)
    return len(z), len(raw)


def octa(n):
    """A direction in two numbers of twelve bits."""
    n = n / np.maximum(np.abs(n).sum(1, keepdims=True), 1e-9)
    x, y = n[:, 0], n[:, 1]
    fold = n[:, 2] < 0
    u = np.where(fold, (1 - np.abs(y)) * np.where(x >= 0, 1, -1), x)
    v = np.where(fold, (1 - np.abs(x)) * np.where(y >= 0, 1, -1), y)
    return np.round(np.stack([u, v], 1) * 2047).astype(np.int32)


def finish(b: Build, rays=48, seen=None, right: Build | None = None, shift=0.):
    """Both halves of a level, with their light. `right`: the other half, where it is not the left one's mirror image. `shift`: how far to the left it is all moved in the end."""
    p, n, k = b.corners(True)
    q, m, j = b.corners(False)
    if right:
        c, e, g = right.corners(True)
        q, m, j = np.concatenate([p, (c * [-1, 1, 1])[:, ::-1], q]), np.concatenate([n, (e * [-1, 1, 1])[:, ::-1], m]), np.concatenate([k, g, j])
        p, n, k = p[:0], n[:0], k[:0]
    solid = lambda t: ~np.isin(t, [ID[g] for g in ("glass", "tinted", "lens", "chrome")])  # (what is bright gives back what light it takes: a chrome blade shades no wing behind it)
    sc = [p[solid(k)], (p * [-1, 1, 1])[solid(k)][:, ::-1], q[solid(j)] if right else q] + ([seen] if seen is not None else [])
    sc = np.concatenate([s for s in sc if len(s)])
    B = b.b
    foot = (B.w0 - 0.02, B.zf - 0.1, B.zr + 0.1)
    out = []
    for half, (a, c, g) in ((True, (p, n, k)), (False, (q, m, j))):
        if not len(a):
            continue
        o = near_order(a, g, [ID["glass"], ID["tinted"], ID["lens"]])
        a, c, g = a[o], c[o], g[o]
        # paint is not darkened by its own seams and pressings
        ao = occlusion(a.reshape(-1, 3), c.reshape(-1, 3), sc, rays, foot, np.repeat(np.where(np.isin(g, [ID["paint"], ID["paint2"]]), .012, .003), 3)[:, None])
        # a corner that lies under a rail would darken the whole sheet
        ao = np.maximum(ao, np.where(np.repeat(np.isin(g, [ID["box"], ID["white"]]), 3), .45, 0))
        out.append((SPECK if b.speck else b.lod, half, weld(a + [shift, 0, 0], c, g, ao)))
    return out


def main(argv):
    import vehicles_cars as K
    import vehicles_kinds as D
    import vehicles_local
    import vehicles_new
    import vehicles_old
    import vehicles_seventies
    import vehicles_wheels as W
    import vehicles_work
    K.KINDS.update(vehicles_new.KINDS | vehicles_old.KINDS | vehicles_seventies.KINDS | vehicles_work.KINDS | vehicles_local.KINDS)
    names = argv or [*K.KINDS, *W.WHEELS]
    for name in names:
        t0 = time.time()
        if name in W.WHEELS:
            info, levels = W.make(name)
        else:
            info, levels = D.dress(K.KINDS[name](), name)
        z, raw = write(name, info, levels)
        n = {l: sum(len(v[4]) * (2 if h else 1) for a, h, v in levels if a == l) for l in (2, 1, 0, 3)}
        print(f"{name}: {n[2]} / {n[1]} / {n[0]} / {n[3]} triangles, {z / 1024:.0f} KB, {time.time() - t0:.0f} s", flush=True)
    # what there is, for the page to choose from
    idx = {}
    for f in sorted(OUT.glob("*.bin")):
        raw = gzip.decompress(f.read_bytes()); h = json.loads(raw[4:4 + struct.unpack("<I", raw[:4])[0]])
        idx[f.stem] = {k: v for k, v in h.items() if k != "blocks"}
    (OUT / "index.json").write_text(json.dumps(idx, separators=(",", ":")))


if __name__ == "__main__":
    main(sys.argv[1:])
