"""A world as one GLB: ground, water, buildings, trees, the sun, and every photo's camera exactly where it was solved.

Read from the bundle, not from the builder, so any world folder can be turned into one. glTF's axes are the world's own
(x east, y up, z south) and its cameras look the way ours do, so nothing is converted and nothing can drift.

What the viewer works out per pixel is baked down here: windows become a small repeating picture per kind of building,
close-up ground grain is painted into the pictures near the camera, and trees are leaf cards near and crossed pictures
farther off, each kept only while it would cover a pixel or two of the photo.
"""

from __future__ import annotations

import copy
import io
import json
import math
import struct
from pathlib import Path
from urllib.parse import unquote

import numpy as np
from PIL import Image, ImageDraw

from . import __version__, squeeze
from .geo import direction, drop
from .trees import NAMES

Image.MAX_IMAGE_PIXELS = None
FAR = 160000.0


class Glb:
    """Just enough of a glTF writer."""

    def __init__(self):
        self.doc = dict(asset=dict(version="2.0", generator=f"Photocopy {__version__}"), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[], textures=[],
                        images=[], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071), dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497),
                                  dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=33648)],
                        accessors=[], bufferViews=[], cameras=[])
        self.parts: list[bytes] = []
        self.size = 0

    def view(self, raw: bytes, target: int | None = None, stride: int | None = None) -> int:
        v = dict(buffer=0, byteOffset=self.size, byteLength=len(raw))
        if target:
            v["target"] = target
        if stride:
            v["byteStride"] = stride
        raw += b"\0" * (-len(raw) % 4)
        self.parts.append(raw)
        self.size += len(raw)
        self.doc["bufferViews"].append(v)
        return len(self.doc["bufferViews"]) - 1

    def accessor(self, a: np.ndarray, index: bool = False) -> int:
        a = np.ascontiguousarray(a)
        kind = {"float32": 5126, "uint32": 5125, "uint16": 5123, "uint8": 5121}[a.dtype.name]
        d = dict(bufferView=self.view(a.tobytes(), 34963 if index else 34962), componentType=kind, count=len(a),
                 type="SCALAR" if a.ndim == 1 else f"VEC{a.shape[1]}")
        if a.dtype == np.uint8 or a.dtype == np.uint16 and a.ndim == 2:
            d["normalized"] = True
        if a.dtype == np.float32 and a.ndim == 2 and a.shape[1] == 3:
            d["min"], d["max"] = a.min(0).tolist(), a.max(0).tolist()
        self.doc["accessors"].append(d)
        return len(self.doc["accessors"]) - 1

    def texture(self, im: Image.Image | bytes, name: str, repeat: bool = False, quality: int = 88, turned: bool = False) -> int:
        """`turned`: it repeats sideways, and upwards the other way up each time."""
        self.doc["textures"].append(dict(source=self.image(im, name, quality), sampler=2 if turned else 1 if repeat else 0))
        return len(self.doc["textures"]) - 1

    def image(self, im: Image.Image | bytes, name: str, quality: int = 88) -> int:
        if isinstance(im, Image.Image):
            b, png = io.BytesIO(), im.mode == "RGBA"
            im.save(b, "PNG") if png else im.save(b, "JPEG", quality=quality, subsampling=0)
            raw, mime = b.getvalue(), "image/png" if png else "image/jpeg"
        else:
            raw, mime = im, "image/png" if im[:4] == b"\x89PNG" else "image/jpeg"
        self.doc["images"].append(dict(name=name, mimeType=mime, bufferView=self.view(raw)))
        return len(self.doc["images"]) - 1

    def material(self, name: str, texture: int | None = None, colour=(1, 1, 1), rough: float = 0.9, rough_texture: int | None = None, cut: bool = False, both: bool = False, unlit: bool = False) -> int:
        p = dict(baseColorFactor=[*colour, 1], metallicFactor=0 if rough_texture is None else 1, roughnessFactor=rough if rough_texture is None else 1)
        if texture is not None:
            p["baseColorTexture"] = dict(index=texture)
        if rough_texture is not None:
            p["metallicRoughnessTexture"] = dict(index=rough_texture)
        m = dict(name=name, pbrMetallicRoughness=p)
        if cut:
            m |= dict(alphaMode="MASK", alphaCutoff=0.45)
        if both:
            m["doubleSided"] = True
        if unlit:
            m["extensions"] = dict(KHR_materials_unlit={})
            self.uses("KHR_materials_unlit")
        self.doc["materials"].append(m)
        return len(self.doc["materials"]) - 1

    def uses(self, ext: str):
        e = self.doc.setdefault("extensionsUsed", [])
        if ext not in e:
            e.append(ext)

    def primitive(self, index: np.ndarray, material: int, **attributes) -> dict:
        n = len(attributes["POSITION"])
        index = index.ravel().astype(np.uint16 if n < 65535 else np.uint32)
        return dict(attributes={k: self.accessor(v) for k, v in attributes.items() if v is not None}, indices=self.accessor(index, True), material=material)

    def node(self, name: str, parent: int | None = None, primitives: list | None = None, **kw) -> int:
        d = dict(name=name, **kw)
        if primitives:
            self.doc["meshes"].append(dict(name=name, primitives=primitives))
            d["mesh"] = len(self.doc["meshes"]) - 1
        self.doc["nodes"].append(d)
        i = len(self.doc["nodes"]) - 1
        if parent is None:
            self.doc["scenes"][0]["nodes"].append(i)
        else:
            self.doc["nodes"][parent].setdefault("children", []).append(i)
        return i

    def write(self, out: Path):
        doc = {k: v for k, v in self.doc.items() if v != []}
        doc["buffers"] = [dict(byteLength=self.size)]
        js = json.dumps(doc, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()
        js += b" " * (-len(js) % 4)
        out.parent.mkdir(parents=True, exist_ok=True)
        tmp = out.with_name(out.name + ".part")
        with open(tmp, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + self.size) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", self.size, 0x004E4942))
            for p in self.parts:
                f.write(p)
        tmp.replace(out)


# ------------------------------------------------------------------------------------------------ the bundle, read back

class Bundle:
    def __init__(self, doc: dict, files: dict[str, bytes]):
        self.doc, self.files = doc, files

    def bin(self, name: str, dtype) -> np.ndarray:
        return np.frombuffer(squeeze.unpack(self.files[name]), dtype)

    def image(self, name: str) -> Image.Image:
        return Image.open(io.BytesIO(self.files[name]))

    def heights(self, h: dict) -> np.ndarray:
        n, b = h["n"], self.bin(h["file"], np.uint8)
        d = (b[: n * n].astype(np.uint16) << 8) + b[n * n:]
        q = np.add.accumulate(d.reshape(n, n), axis=1, dtype=np.uint16)
        return (h["min"] + q * ((h["max"] - h["min"]) / 65535)).astype(np.float32)


class Patch:
    """One ring of ground: a height raster with cell centres as samples."""

    def __init__(self, h: np.ndarray, half: float, cx: float, cz: float):
        self.h, self.half, self.cx, self.cz, self.n = h, half, cx, cz, len(h)
        self.cell = 2 * half / self.n

    def holds(self, x, z, m=0.0):
        return (np.abs(x - self.cx) < self.half - m) & (np.abs(z - self.cz) < self.half - m)

    def at(self, x, z):
        u = np.clip((np.asarray(x) - self.cx + self.half) / self.cell - 0.5, 0, self.n - 1.001)
        v = np.clip((np.asarray(z) - self.cz + self.half) / self.cell - 0.5, 0, self.n - 1.001)
        i, j = u.astype(int), v.astype(int)
        a, b, h = u - i, v - j, self.h
        return (h[j, i] * (1 - a) + h[j, i + 1] * a) * (1 - b) + (h[j + 1, i] * (1 - a) + h[j + 1, i + 1] * a) * b


def height(patches: list[Patch], x, z):
    x, z = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float))
    out, left = np.zeros(x.shape), np.ones(x.shape, bool)
    for i, p in enumerate(patches):
        m = left & (p.holds(x, z, p.cell) if i < len(patches) - 1 else True)
        out[m] = p.at(x[m], z[m])
        left &= ~m
    return out


# ------------------------------------------------------------------------------------------------ ground: triangles where it bends

def bend(H: np.ndarray) -> np.ndarray:
    """How far each vertex of a right-triangle mesh (side 2^k + 1) stands off the line between the two it splits."""
    n, E, s = len(H) - 1, np.zeros_like(H), 2
    while s <= n:
        h = s // 2
        E[::s, h::s] = np.abs(H[::s, h::s] - (H[::s, :-1:s] + H[::s, s::s]) / 2)
        E[h::s, ::s] = np.abs(H[h::s, ::s] - (H[:-1:s, ::s] + H[s::s, ::s]) / 2)
        a, b, c, d = H[:-1:s, :-1:s], H[:-1:s, s::s], H[s::s, :-1:s], H[s::s, s::s]
        j, i = np.indices(a.shape)
        # a square's centre splits the diagonal that runs from its parent's corner to its parent's middle
        E[h::s, h::s] = np.abs(H[h::s, h::s] - np.where((i + j) % 2 == 0, (a + d) / 2, (b + c) / 2))
        s *= 2
    return E


def carry(E: np.ndarray) -> np.ndarray:
    """Give every vertex at least the need of the finer ones that hang from it. Splitting wherever the result passes a
    threshold then leaves no cracks."""
    n, E, s = len(E) - 1, E.copy(), 2
    while s <= n:
        h, q = s // 2, s // 4
        if q:
            C = np.pad(E[q::h, q::h], 1)
            M = np.maximum(np.maximum(C[:-1, :-1], C[:-1, 1:]), np.maximum(C[1:, :-1], C[1:, 1:]))  # at every multiple of h
            E[::s, h::s] = np.maximum(E[::s, h::s], M[::2, 1::2])
            E[h::s, ::s] = np.maximum(E[h::s, ::s], M[1::2, ::2])
        for side in (E[:-1:s, h::s], E[s::s, h::s], E[h::s, :-1:s], E[h::s, s::s]):
            E[h::s, h::s] = np.maximum(E[h::s, h::s], side)
        s *= 2
    return E


def triangulate(E: np.ndarray, tol: float) -> np.ndarray:
    """Triangles as rows of three (row, column) pairs."""
    n = len(E) - 1
    T = np.array([[[0, 0], [n, n], [0, n]], [[n, n], [0, 0], [n, 0]]])  # the long side first, then the corner facing it
    done = []
    while len(T):
        a, b, c = T[:, 0], T[:, 1], T[:, 2]
        fine = (np.abs(a - c).sum(1) <= 1)  # nothing between them
        m = (a + b) // 2
        split = ~fine & (E[m[:, 0], m[:, 1]] > tol)
        done.append(T[~split])
        a, b, c, m = a[split], b[split], c[split], m[split]
        T = np.concatenate([np.stack([c, a, m], 1), np.stack([b, c, m], 1)])
    return np.concatenate(done)


def bed(p: Patch, laid: list[np.ndarray]) -> None:
    """Sink the ground a little under what is laid on it, so that it comes through nowhere. `laid`: triangles, by corner."""
    n, top = p.n, np.full(p.h.shape, np.inf, np.float32)
    for P in laid:
        q = P[(np.abs(P[..., 0] - p.cx).min(1) < p.half) & (np.abs(P[..., 2] - p.cz).min(1) < p.half)].astype(np.float32)
        if not len(q):
            continue
        m = np.clip(np.ceil(np.abs(np.roll(q, 1, 1) - q).max((1, 2)) / (p.cell * .7)).astype(int), 1, 64)
        for k in np.unique(m):  # points all over each triangle, closer together than the grid's own
            i, j = np.meshgrid(np.arange(k + 1), np.arange(k + 1))
            i, j = i[i + j <= k] / k, j[i + j <= k] / k
            t = q[m == k]
            s = (t[:, None, 0] * (1 - i - j)[None, :, None] + t[:, None, 1] * i[None, :, None] + t[:, None, 2] * j[None, :, None]).reshape(-1, 3)
            u, v = np.floor((s[:, 0] - p.cx + p.half) / p.cell).astype(int), np.floor((s[:, 2] - p.cz + p.half) / p.cell).astype(int)
            ok = (u >= 0) & (v >= 0) & (u < n) & (v < n)
            np.minimum.at(top, (v[ok], u[ok]), s[ok, 1])
    from . import nd as ndimage
    whole = ndimage.binary_erosion(np.isfinite(top), np.ones((3, 3)))
    near = whole & (np.abs(top - p.h) < .6)
    low = ndimage.minimum_filter(np.where(np.isfinite(top), top, 1e9), 3)
    p.h = np.where(near, np.minimum(p.h, low - .05), p.h).astype(np.float32)


def ground(p: Patch, inner: Patch | None, eyes: np.ndarray, detail: float, least: float = .05) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Positions, normals, picture coordinates and triangles of one ring, open where the next ring in covers it."""
    k = 1 << round(math.log2(p.n))
    t = np.linspace(-p.half, p.half, k + 1)
    X, Z = np.meshgrid(t + p.cx, t + p.cz)
    H = p.at(X, Z).astype(np.float32)
    d = np.min([np.hypot(X - e[0], Z - e[2]) for e in eyes], 0)
    # worth a vertex: what an eye at a photo's spot could tell apart, and a few centimetres at its feet
    w = (detail / np.maximum(0.0012 * d, least)).astype(np.float32)
    if inner is not None:
        c = np.maximum(np.abs(X - inner.cx), np.abs(Z - inner.cz)) - inner.half
        w[c < -2 * p.cell] = 0
    E = bend(H) * w
    if inner is not None:  # fine along the opening, so the ground can be cut close to it
        E[np.abs(c + p.cell) < 1.5 * p.cell] = 9
    T = triangulate(carry(E), 1.0)
    if inner is not None:
        gone = (c[T[..., 0], T[..., 1]] < -1.5 * p.cell).all(1)
        T = T[~gone]
    ids = T[..., 0] * (k + 1) + T[..., 1]
    used, tri = np.unique(ids, return_inverse=True)
    r, q = np.divmod(used, k + 1)
    x, z, y = X[r, q], Z[r, q], H[r, q].copy()
    if inner is not None:  # what still laps under the next ring stays under it
        y = np.where(c[r, q] < 0, y - 0.12 * p.cell, y)
    gz, gx = np.gradient(H, t[1] - t[0])
    N = np.column_stack([-gx[r, q], np.ones(len(r)), -gz[r, q]])
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    P = np.column_stack([x, y, z])
    UV = np.column_stack([q / k, r / k])
    tri = tri.reshape(-1, 3)
    a, b, c_ = P[tri[:, 0]], P[tri[:, 1]], P[tri[:, 2]]
    down = np.cross(b - a, c_ - a)[:, 1] < 0
    tri[down] = tri[down][:, ::-1]
    # a skirt closes the hairline between this ring and the coarser one round it
    rim = []
    for edge in (r == 0, q == k, r == k, q == 0):
        i = np.flatnonzero(edge)
        rim.append(i[np.argsort(x[i] + z[i])])
    skirt = 0.06 * p.half / 32 + 0.5
    SP, ST = [P], [tri]
    n = len(P)
    SN, SU = [N], [UV]
    for s, i in enumerate(rim):
        if len(i) < 2:
            continue
        low = P[i] - [0, skirt, 0]
        o = np.arange(len(i) - 1)
        A, B = np.column_stack([i[:-1], i[1:], n + o + 1]), np.column_stack([i[:-1], n + o + 1, n + o])
        out = np.array([(0, -1), (1, 0), (0, 1), (-1, 0)][s], float)
        v = np.cross(P[A[0, 1]] - P[A[0, 0]], low[1] - P[A[0, 0]])
        f = np.vstack([A, B])
        ST.append(f if v[0] * out[0] + v[2] * out[1] > 0 else f[:, ::-1])
        SP.append(low); SN.append(N[i]); SU.append(UV[i])
        n += len(i)
    return np.vstack(SP).astype(np.float32), np.vstack(SN).astype(np.float32), np.vstack(SU).astype(np.float32), np.vstack(ST)


# ------------------------------------------------------------------------------------------------ ground: its picture

# metres one tile of each close-up layer covers (viewer/src/terrain.ts keeps the same list)
TILE = np.array([2.6, 2.2, 3.2, 3.0, 3.2, 3.0, 7.0, 1.6, 7.0, 6.0, 3.2, 3.0, 2.0, 1.8, 5.0, 1.2])
DETAIL = Path(__file__).parent.parent / "viewer" / "public" / "detail" / "albedo.webp"


def paint(b: Bundle, half: float, cx: float, cz: float, n: int) -> Image.Image:
    """The near ground's colour for a square of it: measured colour, close-up grain, and painted lines."""
    ring = b.doc["rings"][0]
    R, x0, z0 = ring["half"], ring["cx"] - ring["half"], ring["cz"] - ring["half"]

    def cut(name, mode):
        im = b.image(name).convert(mode)
        k = im.width / (2 * R)
        return np.asarray(im.transform((n, n), Image.AFFINE, (2 * half / n * k, 0, (cx - half - x0) * k, 0, 2 * half / n * k, (cz - half - z0) * k), Image.BILINEAR))

    a = cut(ring["colour"], "RGB")
    cell = 2 * half / n
    if DETAIL.is_file() and cell < 0.6:
        cn = ring["classes"]["n"]
        K = b.bin(ring["classes"]["file"], np.uint8).reshape(cn, cn)
        t = (np.arange(n) + 0.5) * cell
        rng = np.random.default_rng(4)  # borders between materials wander instead of following the raster
        wob = np.asarray(Image.fromarray((rng.random((n // 8, n // 8)) * 255).astype(np.uint8)).resize((n, n), Image.BICUBIC), np.float32) / 255 - 0.5
        i = np.clip(((t + cx - half - x0)[None] + wob * 0.8) / (2 * R) * cn, 0, cn - 1).astype(np.int16)
        j = np.clip(((t + cz - half - z0)[:, None] + wob.T * 0.8) / (2 * R) * cn, 0, cn - 1).astype(np.int16)
        k = K[j, i]
        sheet = Image.open(DETAIL).convert("RGB")
        gain = np.ones((n, n, 3), np.float32)
        for c in map(int, np.unique(k)):
            m = k == c
            tile = sheet.crop(((c % 6) * 512, (c // 6) * 512, (c % 6 + 1) * 512, (c // 6 + 1) * 512))
            px = int(np.clip(TILE[c] / cell, 4, 512))
            q = np.asarray(tile.resize((px, px), Image.BOX), np.float32) / 255
            jj, ii = np.nonzero(m)
            f = (px / TILE[c]) * cell
            gain[m] = q[(jj * f).astype(int) % px, (ii * f).astype(int) % px] ** 2 * 4
        # both are near enough a square root of light, so the grain multiplies as one
        a = np.clip(a * np.sqrt(np.clip(gain, 0.05, 4)), 0, 255)
    if b.doc.get("marks"):
        m = cut(b.doc["marks"], "RGB").astype(np.float32) / 255
        for q, col in ((m[..., 0:1], (206, 206, 203)), (m[..., 1:2], (203, 161, 63))):
            a = a * (1 - q * 0.7) + np.array(col, np.float32) * q * 0.7
    return Image.fromarray(np.asarray(a, np.uint8) if a.dtype != np.uint8 else a)


def squares(doc: dict, eye, size: int = 4096) -> list[dict]:
    """The squares of ground the viewer is asked to paint from above: two at the camera's feet, then every ring. A ring
    eight times as wide as the one in it has squares between them, each twice as wide as the last: what lies near has the finer picture."""
    rings, out = doc["rings"], []
    r0 = rings[0]
    for half in (24.0, 128.0):
        if r0["half"] > 2 * half:
            cx, cz = (float(np.clip(round(v), c - r0["half"] + half + 8, c + r0["half"] - half - 8)) for v, c in ((eye[0], r0["cx"]), (eye[2], r0["cz"])))
            out.append(dict(half=half, cx=cx, cz=cz, size=size))
    out.append(dict(half=r0["half"], cx=r0["cx"], cz=r0["cz"], size=size))
    for r in rings[1:]:
        cell = 2 * r["half"] / r["height"]["n"]
        while (half := 2 * (q := out[-1])["half"]) < r["half"]:
            at = {}
            for k, v in (("cx", eye[0]), ("cz", eye[2])):  # round the eye, as far as it can be with the last one in it, on the ring's own grid
                lo, hi = max(q[k] - half + q["half"], r[k] - r["half"] + half), min(q[k] + half - q["half"], r[k] + r["half"] - half)
                at[k] = r[k] + round((min(max(v, lo + 3 * cell), hi - 3 * cell) - r[k]) / cell) * cell
            out.append(dict(half=half, **at, size=size // 2))
        out.append(dict(half=r["half"], cx=r["cx"], cz=r["cz"], size=size // 2))
    return out


def _drawn(p: Patch, inner: Patch, land: list[Patch]) -> Patch:
    """A square of ground as finely as anything knows it that shows in it. `land`: all there is, the smallest first."""
    away = lambda q, r: max(abs(q.cx - r.cx), abs(q.cz - r.cz))
    shows = [q for q in land if away(q, inner) + q.half > inner.half + 1e-3 and away(q, p) < q.half + p.half]
    own = next(q for q in land if away(q, p) + p.half <= q.half + 1e-3)
    shows = [q for q in shows if q.half < own.half] + [own]
    if len(shows) == 1 and own is p:
        return p
    n = 1 << round(math.log2(min(2048, max(256, 2 * p.half / min(q.cell for q in shows)))))
    t = (np.arange(n) + .5) * 2 * p.half / n - p.half
    x, z = np.meshgrid(t + p.cx, t + p.cz)
    return Patch(height(shows, x, z).astype(np.float32), p.half, p.cx, p.cz)


def add_ground(g: Glb, b: Bundle, root: int, eyes: np.ndarray, detail: float, taken=None) -> list[Patch]:
    patches = [Patch(b.heights(r["height"]), r["half"], r["cx"], r["cz"]) for r in b.doc["rings"]]
    n0, near = patches[0], []
    close = b.doc.get("close")
    fine = [Patch(b.heights(close["height"]), close["half"], close["cx"], close["cz"])] if close else []

    def square(half, cx, cz, n):
        t = np.linspace(-half, half, n + 1)[:-1] + half / n
        x, z = np.meshgrid(t + cx, t + cz)
        return Patch(height([*fine, n0, *patches[-1:]], x, z).astype(np.float32), half, cx, cz)
    if taken:
        near = [square(q["half"], q["cx"], q["cz"], 256 if q["half"] < 50 else 512) for q in taken.ground if q["half"] < n0.half]
        laid = [p.place[p.triangles] for p in taken.pieces if p.name.startswith("Pavement")]
        for p in [*near, n0]:
            bed(p, laid)
    elif n0.half > 100:  # a square of finer picture where the camera stands
        half = 64.0
        e = eyes[0]
        near = [square(half, *(float(np.clip(round(v), c - n0.half + half + 8, c + n0.half - half - 8)) for v, c in ((e[0], n0.cx), (e[2], n0.cz))), 128)]
    names = [("Ground, at the camera", "Ground, round the camera")[i] for i in range(len(near))] + [("Ground, near", "Ground, middle", "Ground, far", "Ground, horizon")[min(i, 3)] for i in range(len(patches))]
    every = near + patches
    if taken:  # with squares between the rings, for whose sake squares() is there
        named, names, every = names[len(near):], names[:len(near)], list(near)
        for q in taken.ground[len(near):]:
            k = next(k for k, p in enumerate(patches) if p.half >= q["half"])
            every.append(patches[k] if patches[k].half == q["half"] else Patch(np.zeros((1, 1), np.float32), q["half"], q["cx"], q["cz"]))
            names.append(named[k] if patches[k].half == q["half"] else f"{named[k]} to {q['half']:.0f} m")
    # between the rings lie finer sheets of some of the land (relief.py)
    sheets = [Patch(b.heights(r["height"]), r["half"], r["cx"], r["cz"]) for r in b.doc.get("reliefs") or [] if r.get("height")]
    land = sorted([*patches, *sheets], key=lambda p: p.half)
    for i in range(len(near) + 1, len(every)):
        every[i] = _drawn(every[i], every[i - 1], land)
    for i, (name, p) in enumerate(zip(names, every)):
        P, N, UV, T = ground(p, every[i - 1] if i else None, eyes, detail, .012 if taken else .05)
        if taken:
            # the picture of its slopes is finer than its triangles, so it alone says how the ground is turned
            q = taken.ground[i]
            N = np.tile(np.array([0, 1, 0], np.float32), (len(P), 1))
            way = q["way"][..., :3].astype(np.float32) / 127.5 - 1
            tilt = np.dstack([way[..., 0], -way[..., 2], np.maximum(way[..., 1], .05)])
            tilt = np.rint(tilt / np.linalg.norm(tilt, axis=2, keepdims=True) * 127.5 + 127.5).astype(np.uint8)
            m = g.material(name, g.texture(_seen(q["colour"]), name, quality=92), rough_texture=g.texture(Image.fromarray(q["stuff"][::2, ::2, :3]), f"{name}, shine", quality=85))
            g.doc["materials"][m]["normalTexture"] = dict(index=g.texture(Image.fromarray(tilt), f"{name}, slopes", quality=92))
        else:
            im = paint(b, p.half, p.cx, p.cz, 2048 if i < len(near) or p.half <= 200 else 4096) if i <= len(near) else b.image(b.doc["rings"][i - len(near)]["colour"]).convert("RGB")
            m = g.material(name, g.texture(im, name), rough=0.95)
        g.node(name, root, [g.primitive(T, m, POSITION=P, NORMAL=N, TEXCOORD_0=UV)])
    return every


# what the viewer hands over is a plain 2.2 power of light; pictures are read by a curve that differs a little in the dark
_CURVE = np.rint(np.where((_v := (np.arange(256) / 255) ** 2.2) <= .0031308, _v * 12.92, 1.055 * _v ** (1 / 2.4) - .055) * 255).astype(np.uint8)


def _seen(im: np.ndarray, holes: bool = False) -> Image.Image:
    rgb = _CURVE[im[..., :3]]
    return Image.fromarray(np.dstack([rgb, im[..., 3]]) if holes else rgb)


# ------------------------------------------------------------------------------------------------ what the viewer's shaders made

def _jpeg(im: Image.Image, quality: int = 90) -> bytes:
    b = io.BytesIO()
    im.save(b, "JPEG", quality=quality, subsampling=0)
    return b.getvalue()


def close_by(b: Bundle) -> list[dict]:
    """The stone of a place's cliffs as the library has it (docs/photocopy/MATERIALS.md), for laying over them where one stands near: a share of
    their colour, one for as usual once `most` is multiplied in, and a relief. A square of a metre or two, and one of a hand or two."""
    kind = (b.doc.get("cliffs") or {}).get("kind")
    it = next((q for q in (b.doc.get("materials") or {}).get("list", []) if q["id"] == kind), None)
    out = []
    for z in (it or {}).get("sizes", [])[1:]:
        share = 4 * (np.asarray(b.image(z["files"]["colour"]).convert("RGB"), np.float32) / 255) ** 2
        r = np.asarray(b.image(z["files"]["relief"]).convert("L"), np.float32) / 255
        n = r.shape[1]
        h = r[2 * n: 3 * n] * z["depth"] * n / z["metres"]  # three pictures one under another, the last the height
        if len(h) != n:
            continue
        h[0], h[-1] = h[1], h[-2]  # where the pictures meet, one has run into the next
        across, down = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
        v = np.dstack([-across, down, np.ones_like(h)])
        if z["metres"] < 1:  # so small a square comes round so often that a spot of colour in it would show
            share = np.repeat(share.mean(2, keepdims=True), 3, 2)
        most = float(np.percentile(share, 99.5))
        out.append(dict(metres=z["metres"], most=round(most, 4), share=Image.fromarray(_shown(share / most)),
                        relief=Image.fromarray(np.rint(v / np.linalg.norm(v, axis=2, keepdims=True) * 127.5 + 127.5).astype(np.uint8))))
    return out


def carried(g: Glb, stone: list[dict]) -> list[dict]:
    """The same, its pictures put into the file."""
    return [dict(metres=q["metres"], most=q["most"], share=g.view(_jpeg(q["share"])), relief=g.view(_jpeg(q["relief"]))) for q in stone]


def _shown(c: np.ndarray) -> np.ndarray:
    c = np.clip(c, 0, 1)
    return np.rint(np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055) * 255).astype(np.uint8)


def _laid(P: np.ndarray, N: np.ndarray) -> np.ndarray:
    """Every corner's place in metres on a picture laid on its face from the side it looks to most, for stone that repeats. Corners of one flat piece share a way."""
    side = np.argmax(np.abs(N) * [1, 1.2, 1], 1)
    s = np.where(np.take_along_axis(N, side[:, None], 1)[:, 0] < 0, -1, 1)
    x, y, z = P.T
    return np.column_stack([np.select([side == 0, side == 1], [-z * s, x], x * s), np.select([side == 1], [z * s], -y)]).astype(np.float32)


def add_finished(g: Glb, taken, root: int, most: int, patches: list[Patch], stone: list[dict] = []):
    """Walls, pavement, plants, railings, animals, people in the street: as take.py brought them over."""
    from . import take
    prims: dict[str, list] = {}
    sheets: dict[int, int] = {}
    near = stone
    rock: dict[int, int] = {}
    for (name, page), (P, N, UV, T) in take.flat(taken).items():
        if page not in sheets:
            cut, k = taken.pages[page], f"Sheet {page + 1}"
            pic = {q: taken.sheets[page, q] for q in ("colour", "bump", "stuff", "glow")}
            m = g.material(k, g.texture(_seen(pic["colour"], cut), k, quality=92), rough_texture=g.texture(Image.fromarray(pic["stuff"][..., :3]), f"{k}, shine", quality=85), cut=cut, both=True)
            g.doc["materials"][m]["normalTexture"] = dict(index=g.texture(Image.fromarray(pic["bump"]), f"{k}, relief", quality=90))
            if pic["glow"][..., :3].max() > 40:
                g.doc["materials"][m] |= dict(emissiveTexture=dict(index=g.texture(_seen(pic["glow"]), f"{k}, lights", quality=85)), emissiveFactor=[1, 1, 1])
            sheets[page] = m
        if near and name == "Rock faces":  # open_in_blender.py knows what to do with it; everyone else sees the sheet alone
            if page not in rock:
                g.doc["materials"].append(copy.deepcopy(g.doc["materials"][sheets[page]]) | dict(name=f"Rock {page + 1}", extras=dict(close=near)))
                rock[page] = len(g.doc["materials"]) - 1
            prims.setdefault(name, []).append(g.primitive(T, rock[page], POSITION=P, NORMAL=N, TEXCOORD_0=UV, TEXCOORD_1=_laid(P, N)))
            continue
        prims.setdefault(name, []).append(g.primitive(T, sheets[page], POSITION=P, NORMAL=N, TEXCOORD_0=UV))
    if (grass := take.tufts(taken, most // 2)) is not None:
        prims.setdefault("Plants", []).append(add_grass(g, taken.leaves, *grass))
    if "sheet" in taken.leaves:
        # light over the leaf's own colour, half of it the usual: brought up to a whole here, and the colour taken down
        im, lean = taken.leaves["sheet"], taken.leaves["lean"]
        lin = np.clip(im[..., :3] / 255 * 2 / BRIGHT, 0, 1)
        picture = g.texture(Image.fromarray(np.dstack([np.rint(np.where(lin <= .0031308, lin * 12.92, 1.055 * np.maximum(lin, 1e-9) ** (1 / 2.4) - .055) * 255).astype(np.uint8), np.clip(im[..., 3] * 1.2, 0, 255).astype(np.uint8)])), "Sprays")
        n = np.dstack([(lean[..., 0] / 127.5 - 1.004) * 1.15, -(lean[..., 1] / 127.5 - 1.004) * 1.15, np.ones(lean.shape[:2])])
        n[lean[..., 2] == 0] = (0, 0, 1)
        n = np.rint(n / np.linalg.norm(n, axis=2, keepdims=True) * 127.5 + 127.5).astype(np.uint8)
        relief = g.texture(Image.fromarray(n), "Sprays, relief", quality=90)
        for shut, (P, N, UV, C, T) in take.sprays(taken).items():
            m = g.material("Leaves of brush, close" if shut else "Leaves of brush", picture, rough=.75, cut=not shut, both=True)
            if not shut:
                g.doc["materials"][m]["alphaCutoff"] = .4
            g.doc["materials"][m]["normalTexture"] = dict(index=relief)
            prims.setdefault("Plants", []).append(g.primitive(T, m, POSITION=P, NORMAL=N, TEXCOORD_0=UV, COLOR_0=(np.clip(np.column_stack([C * BRIGHT, np.ones(len(C))]), 0, 1) * 65535 + .5).astype(np.uint16)))
    plain: dict = {}
    for (name, stuff, lamp), (P, N, C, T) in take.painted(taken, most, lambda x, z: height(patches, x, z)).items():
        if lamp:
            c = np.clip(C.mean(0), 0, None)
            m = g.material(f"{name}, lit", colour=(.05, .05, .05), rough=.5, both=True)
            g.doc["materials"][m]["emissiveFactor"] = np.clip(c / max(float(c.max()), 1), 0, 1).round(4).tolist()
            prims.setdefault(name, []).append(g.primitive(T, m, POSITION=P, NORMAL=N))
            continue
        if stuff not in plain:
            rough, metal = take.STUFF[stuff]
            plain[stuff] = g.material(("Painted, dull", "Painted, satin", "Painted, gloss", "Metal")[stuff], rough=rough, both=True)
            g.doc["materials"][plain[stuff]]["pbrMetallicRoughness"]["metallicFactor"] = metal
        C = np.column_stack([np.clip(C, 0, 1), np.ones(len(C))])
        prims.setdefault(name, []).append(g.primitive(T, plain[stuff], POSITION=P, NORMAL=N, COLOR_0=np.rint(C * 65535).astype(np.uint16)))
    for name, p in prims.items():
        g.node(name, root, p)


def add_grass(g: Glb, sheets: dict, P, N, on, green, straw, T) -> dict:
    """Tufts of grass. In the viewer every blade in a picture is still green or withered by itself; here each picture is laid out four times,
    from green to straw, in the colours grass has in this place, and a tuft wears the one nearest to it, tinted its own way."""
    def step(a, b, x):
        q = np.clip((x - a) / (b - a), 0, 1)
        return q * q * (3 - 2 * q)
    levels = np.array([.06, .33, .62, .92])
    px = sheets["grass-colour"].shape[1]
    pic, facts = (np.asarray(sheets[f"grass-{k}"]).reshape(-1, px, px, 4)[:, ::-1] for k in ("colour", "facts"))
    which, dry = np.rint(on[:, 2]).astype(int), green[:, 3:]
    used, which = np.unique(which, return_inverse=True)
    G, S = (np.maximum(v[:, :3].mean(0), 1e-4) for v in (green, straw))
    full = float(np.clip(straw[:, 3].mean(), 0, 1))
    tint = (green[:, :3] * (1 - dry) + straw[:, :3] * dry) / (G * (1 - dry) + S * dry)
    most = float(np.percentile(tint, 98))
    small = 2 if px > 256 else 1
    p, across = px // small, max(4, math.ceil(math.sqrt(len(used) * 4 / 4)) * 4)
    down = -(-len(used) * 4 // across)
    out = np.zeros((down * p, across * p, 4), np.uint8)
    v = 1 - (np.arange(p)[:, None, None] + .5) / p
    for i, u in enumerate(used):
        a, f = (np.asarray(Image.fromarray(q[u]).resize((p, p), Image.BOX), np.float32) / 255 for q in (pic, facts))
        own, leafy, turn = (a[..., :3] * 2) ** 2 * sheets["grass-even"], step(.14, .26, f[..., 2:3]), np.clip((f[..., 2:3] - .3) / .7, 0, 1)
        for j, some in enumerate(levels):
            dead = step(-.03, .03, some - (1 - turn))
            head = G * [1.6, 1.25, 1.5] * (1 - step(0, .45, some)) + S * [1.02, .96, .74] * step(0, .45, some)
            pale = np.maximum(dead, 1 - leafy)
            c = (head * (1 - leafy) + (G * (1 - dead) + S * dead) * leafy) * (own * (1 - pale) + own @ np.array([[.3], [.6], [.1]]) * pale)
            deep = step(.02, .62, v)  # its own leaves shade its foot
            c = c * (1 + full * (deep * .74 - .55)) * (1 + .4 * full * (deep * .75 - .75))
            k = i * 4 + j
            # the viewer lights living blades through each other, which takes blue out of them; straw lets next to nothing through. Both set by eye against it
            c = c * (np.array([.75, .75, .52]) * (1 - pale) + np.array([.46, .48, .50]) * pale)
            out[k // across * p:(k // across + 1) * p, k % across * p:(k % across + 1) * p] = np.dstack([_shown(c * most), np.clip(a[..., 3] * 1.5 * 255, 0, 255).astype(np.uint8)])
    # a tuft is of one picture and one age, or its corners would lie on different ones
    k = which * 4 + np.abs(dry - levels).argmin(1)
    UV = np.column_stack([(k % across + .004 + on[:, 0] * .992) / across, (k // across + 1 - .004 - on[:, 1] * .992) / down])
    m = g.material("Leaves of grass", g.texture(Image.fromarray(out), "Grass"), rough=.8, cut=True, both=True)
    g.doc["materials"][m]["alphaCutoff"] = .4
    C = (np.clip(np.column_stack([tint / most, np.ones(len(tint))]), 0, 1) * 255 + .5).astype(np.uint8)
    return g.primitive(T, m, POSITION=P.astype(np.float32), NORMAL=N.astype(np.float32), TEXCOORD_0=UV.astype(np.float32), COLOR_0=C)


# ------------------------------------------------------------------------------------------------ cliffs

def add_cliffs(g: Glb, b: Bundle, root: int):
    """Rock faces, whose points carry their own colour."""
    d = b.doc.get("cliffs")
    if not d:
        return
    n = sum(t["points"] for t in d["tiles"])
    P = b.bin(d["position"], np.uint8).reshape(2, 3, n)
    P = (P[0].astype(np.uint16) << 8 | P[1]).T
    N = b.bin(d["normal"], np.int8).reshape(4, n)[:3].T
    C = b.bin(d["colour"], np.uint8).reshape(4, n).T
    Q, at, v = b.bin(d["quads"], np.int32), 0, 0
    pos, idx = [], []
    for t in d["tiles"]:
        k, m = t["points"], t["quads"] * 4
        pos.append(np.cumsum(P[v:v + k], axis=0, dtype=np.uint16) * np.float32(t["step"]) + np.array(t["at"], np.float32))
        q = np.cumsum(Q[at:at + m]).reshape(-1, 4) + v
        idx.append(np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]))
        v, at = v + k, at + m
    N = N.astype(np.float32)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)
    c = ((C[:, :3] / 255.0) ** 2.2 * (C[:, 3:] / 255.0)).astype(np.float32)  # glTF multiplies by linear colour
    P, T = np.concatenate(pos).astype(np.float32), np.concatenate(idx).astype(np.uint32)
    plain, faces = np.ones(len(T), bool), []
    if S := d.get("stone"):
        # the photographed stone: a wall is read along the one of eight directions that runs nearest to it (strata.py)
        way = b.bin(S["way"], np.int8).reshape(-1, n)[:4].T.astype(np.float32) / 127
        k = np.rint((np.arctan2(way[:, 1], way[:, 0]) + math.pi / 2) % math.pi / (math.pi / 8)).astype(int) % 8
        plain = way[T, 2].mean(1) < .5
        pic = (np.asarray(b.image(S["colour"]).convert("RGB"), np.float32) / 255) ** 2.2 / np.array(S["mean"], np.float32)
        most = float(np.percentile(pic, 99.5))
        tex = None if plain.all() else g.texture(Image.fromarray((np.clip(pic / most, 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8)), "Photographed stone", turned=True)
        bare = lambda name, most, turned: g.texture(Image.fromarray((np.clip((np.asarray(b.image(name).convert("RGB"), np.float32) / 255) ** 2.2 / np.array(S["mean"], np.float32) / most, 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8)), "Photographed walls", turned=turned)
        hung = np.zeros(len(T), bool)
        if W := S.get("walls"):  # and those that were photographed hang over it, each with its own part of one picture
            who = b.bin(W["who"], np.uint8).reshape(2, n).T
            own = np.where(way[:, 3] > .5, who[:, 1], who[:, 0])
            own = own[T[:, 0]]
            hung = (own != 255) & ~plain
            m = g.material("Photographed walls", bare(W["colour"], most, False), rough=0.95, both=True) if hung.any() else None
            for q, e in enumerate(W["each"]):
                t = T[hung & (own == q)]
                if not len(t):
                    continue
                use, i = np.unique(t, return_inverse=True)
                along = (P[use, 0] * e["run"][0] + P[use, 2] * e["run"][1] - e["start"]) / e["px"]
                down = np.abs(S["top"] - P[use, 1]) / e["px"]
                uv = np.column_stack([(np.clip(along, .5, e["size"][0] - .5) + e["at"][0]) / W["size"][0], (np.clip(down, .5, e["size"][1] - .5) + e["at"][1]) / W["size"][1]]).astype(np.float32)
                faces.append(g.primitive(i.reshape(-1, 3).astype(np.uint32), m, POSITION=P[use], NORMAL=N[use], TEXCOORD_0=uv, COLOR_0=np.clip(c[use] * most, 0, 1)))
        for q in range(8):
            t = T[(k[T[:, 0]] == q) & ~plain & ~hung]
            if not len(t):
                continue
            use, i = np.unique(t, return_inverse=True)
            a = q * math.pi / 8
            along = P[use, 0] * math.cos(a) + P[use, 2] * math.sin(a) + S["slide"][q]
            along -= S["wide"] * math.floor(float(along.min()) / S["wide"])
            uv = np.column_stack([along / S["wide"], (S["top"] - P[use, 1]) / S["high"]]).astype(np.float32)
            m = g.material("Photographed rock", tex, rough=0.95, both=True)
            faces.append(g.primitive(i.reshape(-1, 3).astype(np.uint32), m, POSITION=P[use], NORMAL=N[use], TEXCOORD_0=uv, COLOR_0=np.clip(c[use] * most, 0, 1)))
    if plain.any():
        use, i = np.unique(T[plain], return_inverse=True)
        faces.append(g.primitive(i.reshape(-1, 3).astype(np.uint32), g.material("Rock face", rough=0.95, both=True), POSITION=P[use], NORMAL=N[use], COLOR_0=c[use]))
    g.node("Rock faces", root, faces)


def add_great(g: Glb, b: Bundle, root: int, eyes: np.ndarray, detail: float, taken=None, stone: list[dict] = []):
    """Walls that were scanned from the ground (bigwall.py): a sheet hung along a line, with triangles where it bends, and pictures of its rock and of
    how that is turned. The viewer adds what was never measured to both; without it they are the scan's own."""
    faces = []
    for n, d in enumerate(b.doc.get("bigwalls") or []):
        C, R = d["columns"], d["rows"]
        L, O = b.bin(d["line"], np.float32).reshape(4, C), b.bin(d["off"], np.uint16).reshape(R, C)
        if not (O > 0).any():
            continue
        k = 1 << math.ceil(math.log2(max(C, R) - 1))
        j, i = np.minimum(np.arange(k + 1), C - 1), np.minimum(np.arange(k + 1), R - 1)
        out = d["out"][0] + (O.astype(np.float32) - 1) * d["out"][1]
        from . import nd as ndimage
        near = ndimage.distance_transform_edt(O == 0, return_distances=False, return_indices=True)
        out = out[tuple(near)][np.ix_(i, j)]
        on = np.zeros((k + 1, k + 1), bool)
        on[:R, :C] = O > 0
        X, Z, Y = L[0][j] + L[2][j] * out, L[1][j] + L[3][j] * out, d["foot"] + i[:, None] * d["step"]
        E = np.hypot(bend(X), bend(Z))
        away = np.min([np.sqrt((X - e[0]) ** 2 + (Y - e[1]) ** 2 + (Z - e[2]) ** 2) for e in eyes], 0)
        E *= (detail / np.clip(.0012 * away, .05, .2)).astype(np.float32)  # it is what one goes there to see, so never coarser than that
        square = np.ones((3, 3), bool)
        E[ndimage.binary_dilation(on, square) & ndimage.binary_dilation(~on, square)] = 9
        E[~ndimage.binary_dilation(on, square)] = 0
        T = triangulate(carry(E), 1.0)
        T = T[on[T[..., 0], T[..., 1]].all(1)]
        used, T = np.unique(T[..., 0] * (k + 1) + T[..., 1], return_inverse=True)
        r, q = np.divmod(used, k + 1)
        T, m = T.reshape(-1, 3), len(used)
        P = np.column_stack([X[r, q], Y[r, 0], Z[r, q]])
        F = np.column_stack([L[2][q], np.zeros(m), L[3][q]])
        a, e = r[T], q[T]
        back = (e[:, 1] - e[:, 0]) * (a[:, 2] - a[:, 0]) - (e[:, 2] - e[:, 0]) * (a[:, 1] - a[:, 0]) < 0
        T[back] = T[back][:, ::-1]
        # where it ends its rim runs back into the land
        S = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]).astype(np.int64)
        key, twin = S[:, 0] * m + S[:, 1], S[:, 1] * m + S[:, 0]
        S = S[~np.isin(key, twin)]
        rim, S = np.unique(S, return_inverse=True)
        S = S.reshape(-1, 2)
        T = np.concatenate([T, np.column_stack([rim[S[:, 0]], m + S[:, 0], m + S[:, 1]]), np.column_stack([rim[S[:, 0]], m + S[:, 1], rim[S[:, 1]]])])
        P, F = np.concatenate([P, P[rim] - F[rim] * d["lid"]]), np.concatenate([F, F[rim]])
        r, q = np.concatenate([r, r[rim]]), np.concatenate([q, q[rim]])
        along, up = q * d["step"], r * d["step"]
        UV = np.column_stack([along / d["width"], 1 - up / d["height"]])
        if taken and n < len(taken.walls):
            colour, turn = _filled(taken.walls[n])
            rough = float(np.median(turn[::8, ::8, 3])) / 255
            colour, turn = _seen(colour), turn[..., :3].astype(np.float32) / 127.5 - 1
        else:
            turn, rough = np.asarray(b.image(d["turn"]).convert("RGB"), np.float32) / 255, .86
            open_ = (.6 + .4 * turn[..., 2:]) ** (1 / 2.2)
            colour = Image.fromarray(np.rint(np.asarray(b.image(d["colour"]).convert("RGB")) * open_).astype(np.uint8))
            x, y = turn[..., 0] * 2 - 1, turn[..., 1] * 2 - 1
            turn = np.dstack([x, y, np.sqrt(np.maximum(1 - x * x - y * y, .02))])
        turn[..., 2] = np.maximum(turn[..., 2], .05)
        turn = np.rint(turn / np.linalg.norm(turn, axis=2, keepdims=True) * 127.5 + 127.5).astype(np.uint8)
        name = f"Rock wall {n + 1}"
        mat = g.material(name, g.texture(colour, name, quality=92), rough=round(rough, 3), both=True)
        g.doc["materials"][mat]["normalTexture"] = dict(index=g.texture(Image.fromarray(turn), f"{name}, relief", quality=92))
        more = {}
        if stone:
            g.doc["materials"][mat]["extras"] = dict(close=stone)
            more = dict(TEXCOORD_1=np.column_stack([along, -up]).astype(np.float32))
        faces.append(g.primitive(T.astype(np.uint32), mat, POSITION=P.astype(np.float32), NORMAL=F.astype(np.float32), TEXCOORD_0=UV.astype(np.float32), **more))
    if faces:
        g.node("Great wall", root, faces)


def _block(seed: int) -> np.ndarray:
    """A piece of broken rock, two across at the most, as triangles: longer one way than the others, its corners knocked off, lying as it came to rest."""
    from scipy.spatial import ConvexHull
    from scipy.spatial.transform import Rotation
    rng = np.random.default_rng(seed)
    corners = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]) + rng.uniform(-.45, .45, (8, 3))
    corners = np.concatenate([corners, rng.normal(size=(5, 3))])
    corners[8:] *= 1.45 / np.linalg.norm(corners[8:], axis=1, keepdims=True)
    corners = Rotation.random(random_state=seed).apply(corners * rng.uniform(.55, 1, 3))
    corners /= np.linalg.norm(corners, axis=1).max()
    h = ConvexHull(corners)
    P = corners[h.simplices]
    back = (np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]) * h.equations[:, :3]).sum(1) < 0
    P[back] = P[back][:, ::-1]
    return P.astype(np.float32)


def add_fallen(g: Glb, b: Bundle, root: int, patches: list[Patch], eyes: np.ndarray, detail: float, taken=None, most: int = 24000):
    """The blocks under a cliff (talus.py), one to a square of ground and of two sizes, as the viewer paints them from afar (`scree` in afar.ts). Of too many,
    those that look largest. At the photographer's feet the viewer's own stones lie already."""
    rows, rng, GRAVEL = [], np.random.default_rng(5), 7
    uneven = rng.random((64, 64))
    for i, r in enumerate(b.doc["rings"][:2]):
        n = r["classes"]["n"]
        kind = b.bin(r["classes"]["file"], np.uint8)[:n * n].reshape(n, n) == GRAVEL
        if not kind.any():
            continue
        cell, (z, x) = 2 * r["half"] / n, np.nonzero(kind)
        x, z = ((v + .5) * cell - r["half"] + r[c] for v, c in ((x, "cx"), (z, "cz")))
        for side, share, salt in ((2.3, .86, 0), (7.4, .42, 17)):
            # the squares of `side` metres that lie on such ground
            k = max(1, math.ceil(cell / side))
            o = (np.arange(k) + .5) / k * cell - cell / 2
            sq = np.unique(np.floor(np.stack([(x[:, None, None] + o[None, :, None]) / side + 0 * o[None, None], (z[:, None, None] + o[None, None]) / side + 0 * o[None, :, None]], -1)).reshape(-1, 2), axis=0)
            c = sq + [salt, 0]
            h = np.sin(np.stack([c @ v for v in ([127.1, 311.7], [269.5, 183.3], [419.2, 371.9], [57.3, 213.1])], 1)) * 43758.5
            h -= np.floor(h)
            radius = (h[:, 3] ** 2 * .34 + .2) * side
            at = (sq + .5 + (h[:, :2] - .5) * .62) * side
            u = (at - [r["cx"], r["cz"]] + r["half"]) / cell
            on = ((u >= 0) & (u < n)).all(1)
            if i:
                q = b.doc["rings"][0]
                on &= (np.abs(at - [q["cx"], q["cz"]]) > q["half"]).any(1)
            on[on] = kind[u[on, 1].astype(int), u[on, 0].astype(int)]
            thick = np.full(len(at), share)
            if salt:
                v = at / 10
                thick = np.minimum(thick * 1.7 * uneven[np.floor(v[:, 1]).astype(int) % 64, np.floor(v[:, 0]).astype(int) % 64], 1)
            on &= h[:, 2] < thick
            rows.append(np.column_stack([at, radius, h[:, 1:3]])[on])
    A = np.concatenate(rows) if rows else np.zeros((0, 5))
    if not len(A):
        return
    y, e = height(patches, A[:, 0], A[:, 1]), 1.5
    up = 1 / np.sqrt(1 + sum(((height(patches, A[:, 0] + a, A[:, 1] + c) - height(patches, A[:, 0] - a, A[:, 1] - c)) / (2 * e)) ** 2 for a, c in ((e, 0), (0, e))))
    away = np.min([np.sqrt((A[:, 0] - q[0]) ** 2 + (y - q[1]) ** 2 + (A[:, 1] - q[2]) ** 2) for q in eyes], 0)
    near = np.hypot(A[:, 0] - eyes[0][0], A[:, 1] - eyes[0][2])
    much = np.clip((.965 - up) / .045, 0, 1) * (np.clip((near - 40) / 90, 0, 1) if taken else 1)
    on = (A[:, 4] % .25 * 4 < much) & (up > .5)
    A, y, away = A[on], y[on], away[on]
    o = np.argsort(-A[:, 2] / away)[:round(most * detail)]
    A, y = A[o], y[o]
    if not len(A):
        return
    # each has the colour of the ground it came down on, which is that of its rock
    C, left = np.full((len(A), 3), .3, np.float32), np.ones(len(A), bool)
    for q in taken.ground if taken else b.doc["rings"][:2]:
        im = q["colour"] if taken else np.asarray(b.image(q["colour"]).convert("RGB"))
        u = ((A[:, :2] - [q["cx"], q["cz"]]) / (2 * q["half"]) + .5) * len(im)
        mine = left & ((u >= 0) & (u < len(im))).all(1)
        j = u[mine].astype(int)
        C[mine] = (im[j[:, 1], j[:, 0], :3] / 255) ** 2.2
        left &= ~mine
    C *= (.95 + .5 * A[:, 3:4])
    shapes, parts = [_block(k) for k in range(24)], []
    for k, S in enumerate(shapes):
        m = np.arange(len(A)) % len(shapes) == k
        n = int(m.sum())
        a, r = rng.uniform(0, 2 * np.pi, n)[:, None, None], A[m, 2][:, None, None]
        P = np.stack([S[None, ..., 0] * np.cos(a) + S[None, ..., 2] * np.sin(a), np.broadcast_to(S[None, ..., 1], (n, *S.shape[:2])), S[None, ..., 2] * np.cos(a) - S[None, ..., 0] * np.sin(a)], -1) * r[..., None]
        N = np.cross(P[:, :, 1] - P[:, :, 0], P[:, :, 2] - P[:, :, 0])
        N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
        P += np.stack([A[m, 0], y[m] + .25 * A[m, 2], A[m, 1]], -1)[:, None, None]
        parts.append((P.reshape(-1, 3), np.repeat(N, 3, 1).reshape(-1, 3), np.repeat(C[m], S.shape[0] * 3, 0)))
    P, N, C = (np.concatenate(v) for v in zip(*parts))
    C = np.rint(np.clip(np.column_stack([C, np.ones(len(C))]), 0, 1) * 65535).astype(np.uint16)
    g.node("Rocks, fallen", root, [g.primitive(np.arange(len(P), dtype=np.uint32), g.material("Fallen rock", rough=.92), POSITION=P.astype(np.float32), NORMAL=N.astype(np.float32), COLOR_0=C)])


def _filled(w: dict) -> tuple[np.ndarray, np.ndarray]:
    """A wall's pictures with what is about them carried out beyond its edge."""
    colour, way = w["colour"], w["way"]
    bare = colour[..., 3] < 128
    if bare.all():
        return colour, way
    from . import nd as ndimage
    near = ndimage.distance_transform_edt(bare, return_distances=False, return_indices=True)
    return colour[tuple(near)], way[tuple(near)]


# ------------------------------------------------------------------------------------------------ water

def add_water(g: Glb, b: Bundle, root: int, patches: list[Patch], taken=None):
    w, prims = b.doc.get("water"), []
    if not w and not b.doc.get("ocean"):
        return
    WAVE = 10  # metres a turn of the picture coordinates, for a game's waves, where the water has no picture of its own
    P = b.bin(w["position"], np.float32).reshape(-1, 3) if w and w.get("position") else np.zeros((0, 3), np.float32)
    T = b.bin(w["index"], np.uint32).reshape(-1, 3) if len(P) else np.zeros((0, 3), np.uint32)
    level = b.doc["ocean"]["level"] if b.doc.get("ocean") else None
    seen = [q for q in taken.ground if "froth" in q] if taken else []
    left = np.ones(len(T), bool)
    for i, q in enumerate(seen):
        # each triangle goes on the finest picture that holds all of it
        mine = left & (np.maximum(np.abs(P[T, 0] - q["cx"]), np.abs(P[T, 2] - q["cz"])).max(1) <= q["half"])
        left &= ~mine
        parts = [(P, T[mine])] if mine.any() else []
        if level is not None:
            p, t = _open_sea(q, seen[i - 1] if i else None, level)
            wet = _bilinear(patches[i], p[:, 0], p[:, 2]) < p[:, 1] + .6
            if (t := t[wet[t].any(1)]).size:
                parts.append((p, t))
        if not parts:
            continue
        colour, rough = _water_picture(b, w or {}, q, patches[i], P, T, level, taken)
        m = g.material(f"Water {i + 1}", g.texture(Image.fromarray(colour), f"Water {i + 1}", quality=90), rough_texture=g.texture(Image.fromarray(rough), f"Water {i + 1}, shine", quality=85))
        for p, t in parts:
            use, k = np.unique(t, return_inverse=True)
            uv = (p[use][:, [0, 2]] - [q["cx"], q["cz"]]) / (2 * q["half"]) + .5
            prims.append(g.primitive(k.reshape(-1, 3).astype(np.uint32), m, POSITION=p[use], **_level(use), TEXCOORD_0=uv.astype(np.float32)))
    if left.any() or level is not None:
        back = (w or {}).get("sea", {}).get("back") or (.012, .035, .042)
        m = g.material("Water", colour=tuple(np.maximum(back, .002)), rough=0.08)
        if left.any():
            use, k = np.unique(T[left], return_inverse=True)
            prims.append(g.primitive(k.reshape(-1, 3).astype(np.uint32), m, POSITION=P[use], **_level(use), TEXCOORD_0=P[use][:, [0, 2]] / WAVE))
        if level is not None:
            # rings of quads that follow the Earth's curve, or what is left of them past the last picture
            if seen:
                p, t = _open_sea(dict(half=seen[-1]["half"] * 1.3, cx=seen[-1]["cx"], cz=seen[-1]["cz"]), seen[-1], level)
            else:
                r = np.concatenate([[0], np.geomspace(60, patches[-1].half * 1.2, 40)])
                a = np.linspace(0, 2 * np.pi, 97)[:-1]
                p = np.array([(q * math.sin(t), level - drop(q * q), -q * math.cos(t)) for q in r for t in a], np.float32)
                i, j = np.meshgrid(np.arange(len(r) - 1), np.arange(96), indexing="ij")
                o, x, q, s = i * 96 + j, i * 96 + (j + 1) % 96, (i + 1) * 96 + j, (i + 1) * 96 + (j + 1) % 96
                t = _up(p, np.concatenate([np.stack([o, s, q], -1).reshape(-1, 3), np.stack([o, x, s], -1).reshape(-1, 3)]))
            prims.append(g.primitive(t.astype(np.uint32), m, POSITION=p, **_level(p), TEXCOORD_0=p[:, [0, 2]] / WAVE))
    g.node("Water", root, prims)


def _level(P) -> dict:
    """Which way water faces and how pictures lie on it, for whoever lays waves on it."""
    n = len(P)
    return dict(NORMAL=np.tile(np.float32([0, 1, 0]), (n, 1)), TANGENT=np.tile(np.float32([1, 0, 0, 1]), (n, 1)))


def _bilinear(p: Patch, x, z):
    return p.at(np.asarray(x, float), np.asarray(z, float))


def _open_sea(q: dict, inner: dict | None, level: float, n: int = 64) -> tuple[np.ndarray, np.ndarray]:
    """A square of sea, open where a finer square lies in it."""
    lines = []
    for c in ("cx", "cz"):
        t = np.linspace(q[c] - q["half"], q[c] + q["half"], n + 1)
        if inner:
            t = np.unique(np.concatenate([t, [inner[c] - inner["half"], inner[c] + inner["half"]]]))
        lines.append(t)
    x, z = lines
    X, Z = np.meshgrid(x, z)
    p = np.column_stack([X.ravel(), (level - drop(X**2 + Z**2)).ravel(), Z.ravel()]).astype(np.float32)
    i, j = np.meshgrid(np.arange(len(x) - 1), np.arange(len(z) - 1))
    if inner:
        out = (np.abs((x[i] + x[i + 1]) / 2 - inner["cx"]) > inner["half"]) | (np.abs((z[j] + z[j + 1]) / 2 - inner["cz"]) > inner["half"])
        i, j = i[out], j[out]
    i, j = i.ravel(), j.ravel()
    o = j * len(x) + i
    t = np.concatenate([np.column_stack([o, o + len(x), o + len(x) + 1]), np.column_stack([o, o + len(x) + 1, o + 1])])
    return p, t


def _water_picture(b: Bundle, w: dict, q: dict, patch: Patch, P, T, level, taken) -> tuple[np.ndarray, np.ndarray]:
    """What comes up out of the water, seen from above: its bed through so much of it, its own colour, and the foam that lies on it.
    The mirror on top is the renderer's to add. Also how rough it is, as glTF wants that (green)."""
    import cv2
    n = len(q["froth"])
    cell = 2 * q["half"] / n
    froth = q["froth"].astype(np.float32) / 255
    bed = cv2.resize(q["colour"][..., :3], (n, n), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    bed = bed**2.2
    t = (np.arange(n, dtype=np.float32) + .5) * cell - q["half"]
    X, Z = np.meshgrid(t + q["cx"], t + q["cz"])
    top = np.full((n, n), level if level is not None else -1e4, np.float32)
    if level is not None:
        top -= drop(X**2 + Z**2).astype(np.float32)
    # whose water it is: 0 the sea's
    who = np.zeros((n, n), np.uint8)
    bodies = w.get("bodies") or []
    if len(T):
        body = b.bin(w["body"], np.uint8)
        near = np.nonzero((np.abs(P[T, 0].mean(1) - q["cx"]) < q["half"] * 1.1) & (np.abs(P[T, 2].mean(1) - q["cz"]) < q["half"] * 1.1))[0]
        at = np.rint(((P[:, [0, 2]] - [q["cx"], q["cz"]]) + q["half"]) / cell * 16).astype(np.int64)
        for k in near:
            c = np.clip(at[T[k]], -(1 << 24), 1 << 24).astype(np.int32)
            cv2.fillConvexPoly(top, c, float(P[T[k], 1].mean()), lineType=cv2.LINE_8, shift=4)
            cv2.fillConvexPoly(who, c, int(min(body[T[k, 0]] + 1, 255)), lineType=cv2.LINE_8, shift=4)
    sea = w.get("sea") or {}
    kinds = [sea, *bodies][:256]
    back = np.array([k.get("back") or (.012, .035, .042) for k in kinds], np.float32)[who]
    takes = np.array([k.get("takes") or (.36, .07, .06) for k in kinds], np.float32)[who]
    ice = np.array([-1 if k.get("ice") is None else k["ice"] for k in kinds], np.float32)[who]
    u = (np.arange(n, dtype=np.float32) + .5) * patch.n / n - .5
    H = cv2.remap(patch.h.astype(np.float32), *np.meshgrid(u, u), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    deep = np.maximum(top - H, 0)[..., None]
    # light goes down slantwise and comes up slantwise to an eye that looks along the water
    slant = [1 / math.sqrt(1 - (1 - s * s) / 1.777) for s in (.35, max(float(taken.way[1]), 0))]
    white, bright, milk = (froth[..., i : i + 1] for i in range(3))
    through = np.exp(-(takes + milk * .9) * deep * (slant[0] + .75 * slant[1]))
    c = bed * through + (back * (1 - milk * .8) + np.array([.085, .19, .205], np.float32) * milk * .8) * (1 - through)
    c = c * (1 - white) + bright * .8 * white
    shine = .05 + .8 * white[..., 0]
    if (ice >= 0).any():
        f = ice[..., None]
        c = np.where(f >= 0, np.array([.30, .38, .43]) * (1 - f) + np.array([.78, .81, .85]) * f, c)
        shine = np.where(ice >= 0, .25 + .6 * ice, shine)
    c = np.clip(np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055), 0, 1)
    rough = np.zeros((n, n, 3), np.uint8)
    rough[..., 1] = np.rint(np.clip(shine, 0, 1) * 255)
    return np.rint(c * 255).astype(np.uint8), rough[::2, ::2]


def _up(P, T):
    d = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])[:, 1] < 0
    T = T.copy()
    T[d] = T[d][:, ::-1]
    return T


# ------------------------------------------------------------------------------------------------ buildings

WALL, TRIM, OWN = 0, 4, 390.0
#         bay m  window share of bay, of floor   panes    frame     (the viewer's many facades, boiled down)
STYLES = [("House", 3.2, 0.40, 0.55, 2, (0.95, 0.95, 0.92)), ("Masonry", 3.2, 0.40, 0.57, 2, (0.92, 0.91, 0.87)), ("Glass", 1.5, 0.93, 0.92, 1, (0.30, 0.32, 0.34)),
          ("Office", 2.3, 0.82, 0.52, 1, (0.34, 0.35, 0.36)), ("Shed", 6.6, 0.55, 0.24, 3, (0.6, 0.6, 0.6)), ("Stone", 3.3, 0.35, 0.57, 2, (0.62, 0.58, 0.5)),
          ("Civic", 4.4, 0.40, 0.66, 2, (0.8, 0.78, 0.72)), ("Tower", 3.2, 0.62, 0.55, 2, (0.5, 0.5, 0.5))]


def _facade(style: int) -> tuple[Image.Image, Image.Image]:
    """Four bays by four floors of wall and window, repeated over every building of a style; and how it shines."""
    _, _, ww, wh, panes, frame = STYLES[style]
    n, k, rng = 512, 4, np.random.default_rng(style)
    im, orm = Image.new("RGB", (n, n), (255, 255, 255)), Image.new("RGB", (n, n), (255, 225, 0))
    d, o = ImageDraw.Draw(im), ImageDraw.Draw(orm)
    c = n / k
    fr = tuple(int(v * 255) for v in frame)
    for j in range(k):
        if style in (1, 5, 6):
            d.rectangle((0, j * c + c * 0.985, n, (j + 1) * c), fill=(214, 212, 208))
        for i in range(k):
            x0, x1 = (i + (1 - ww) / 2) * c, (i + (1 + ww) / 2) * c
            y1 = (j + 1 - (1 - wh) * 0.46) * c
            y0 = y1 - wh * c
            t = c * (0.028 if style not in (2, 3) else 0.012)
            if style != 4:
                d.rectangle((x0 - t, y0 - t, x1 + t, y1 + t * 1.6), fill=fr)
            tone = rng.uniform(0.7, 1.4)
            for y in range(int(y0), int(y1) + 1):  # sky in the upper pane, room in the lower
                f = (y - y0) / (y1 - y0)
                d.line((x0, y, x1, y), fill=tuple(int(np.clip(v * tone * (1.15 - 0.5 * f), 0, 255)) for v in (66, 78, 90)))
            o.rectangle((x0, y0, x1, y1), fill=(255, 26, 0))
            if rng.random() < 0.35 and style not in (2, 4):  # a blind part way down
                d.rectangle((x0, y0, x1, y0 + (y1 - y0) * rng.uniform(0.2, 0.6)), fill=(186, 180, 168))
            for p in range(1, panes):
                x = x0 + (x1 - x0) * p / panes
                d.rectangle((x - t * 0.35, y0, x + t * 0.35, y1), fill=fr)
            if style in (0, 1, 5, 7):
                d.rectangle((x0, (y0 + y1) / 2 - t * 0.35, x1, (y0 + y1) / 2 + t * 0.35), fill=fr)
            d.rectangle((x0, y0, x1, y0 + c * 0.03), fill=(30, 32, 36))  # the reveal's shadow
    return im, orm


def add_bridges(g: Glb, b: Bundle, root: int, taken=None):
    """What carries the bridges, each member as a plain bar. What is solid comes out of the viewer where there is one."""
    from . import kit
    B = b.doc.get("bridges")
    if not B:
        return
    m: dict = {}
    if B.get("mesh") and not (taken and any(p.name.startswith("Bridges") for p in taken.pieces)):
        q = B["mesh"]
        m |= dict(position=b.bin(q["position"], np.float32).reshape(-1, 3), index=b.bin(q["index"], np.uint32), colour=b.bin(q["colour"], np.uint8).reshape(-1, 3))
    if B.get("members"):
        m["members"] = b.bin(B["members"]["file"], np.float32).reshape(-1, kit.MEMBER)
    P, T, C = kit.solid(m, .03 if taken else .06)
    if len(T):
        col = np.column_stack([np.clip(C, 0, 1), np.ones(len(C))])
        g.node("Bridges", root, [g.primitive(T.ravel(), g.material("Bridges", rough=0.75, both=True), POSITION=P.astype(np.float32), COLOR_0=(col * 255 + .5).astype(np.uint8))])


def add_buildings(g: Glb, b: Bundle, root: int):
    m = b.doc.get("buildings")
    if not m:
        return
    kind, bid = b.bin(m["kind"], np.uint8), b.bin(m["building"], np.uint16).astype(int)
    org = b.bin(m["origin"], np.float32).reshape(-1, 4)[bid]
    P = (b.bin(m["position"], np.uint16).reshape(3, -1).T * org[:, 3:] + org[:, :3]).astype(np.float32)
    along = b.bin(m["uv"], np.uint16).reshape(2, -1)[0] / 100
    T = b.bin(m["index"], np.uint32).reshape(-1, 3)
    f = b.bin(m["facts"], np.float32).reshape(-1, m["stride"])[bid]
    w = b.bin(m["rows"], np.float32).reshape(-1, 16)[b.bin(m["row"], np.uint32)]
    skin, walls = np.rint(f[:, 3]).astype(int), np.rint(f[:, 15]).astype(int)
    style = np.select([walls == 1, walls == 2, walls >= 3, np.isin(skin, (15, 17)), skin == 19, skin == 23], [2, 4, 6, 0, 5, 7], 1)
    # the viewer's own bays; its ground floor may be taller than the rest, which one straight wall can only share out evenly
    L, ground_, first, storey, floors, bays = (w[:, i] for i in (1, 2, 3, 4, 5, 6))
    low = (first - ground_ > 0.5).astype(int)
    rise = np.maximum(first - ground_ + floors * storey, 1) / np.maximum(floors + low, 1)
    shift = np.floor(f[:, 39] * 4)
    U = np.where(bays < 1, 0.01, along / np.maximum(L / np.maximum(bays, 1), 0.3) + shift) / 4
    V = -(P[:, 1] - ground_) / rise / 4
    wall = kind == WALL
    dull = np.ones(3, np.float32)
    col = np.select([(kind == k)[:, None] for k in range(1, 13)],
                    [f[:, 4:7], f[:, 4:7], f[:, :3], f[:, 8:11], dull * .05, f[:, 16:19], (.17, .10, .055), f[:, 16:19], (.60, .40, .14), (.8, .7, .5), (.08, .1, .11), (.30, .13, .08)], np.where((kind == 19)[:, None], .012, f[:, :3]))
    col = np.where(((kind == TRIM) & (np.abs(along - OWN) < .02))[:, None], f[:, :3], col)  # mouldings of the wall's own stone
    col = np.concatenate([np.clip(col, 0, 1), np.ones((len(col), 1))], 1)
    col = (col * 255 + 0.5).astype(np.uint8)
    prims = []
    tw = wall[T[:, 0]]
    plain = g.material("Roofs and trim", rough=0.85, both=True)
    for s, mask in [(None, ~tw)] + [(s, tw & (style[T[:, 0]] == s)) for s in range(len(STYLES))]:
        t = T[mask]
        if not len(t):
            continue
        used, inv = np.unique(t, return_inverse=True)
        if s is None:  # corners that meet need storing once
            rec = np.empty(len(used), dtype=[("p", "<f4", 3), ("c", "u1", 4)])
            rec["p"], rec["c"] = P[used], col[used]
            _, first, inv2 = np.unique(rec.view(f"V{rec.dtype.itemsize}"), return_index=True, return_inverse=True)
            prims.append(g.primitive(inv2.ravel()[inv.ravel()], plain, POSITION=P[used[first]], COLOR_0=col[used[first]]))
        else:
            a, r = _facade(s)
            mat = g.material(f"Walls, {STYLES[s][0].lower()}", g.texture(a, f"{STYLES[s][0]} windows", True), rough_texture=g.texture(r, f"{STYLES[s][0]} shine", True, 80), both=True)
            prims.append(g.primitive(inv, mat, POSITION=P[used], COLOR_0=col[used], TEXCOORD_0=np.column_stack([U, V]).astype(np.float32)[used]))
    g.node("Buildings", root, prims)


# ------------------------------------------------------------------------------------------------ trees

BROAD, CONIFER, PALM, CYPRESS, SHRUB, BARE = range(6)
# trees.NAMES as the nearest of these
LIKE = np.array([BROAD, CONIFER, PALM, CYPRESS, SHRUB, BROAD, BROAD, CONIFER, BROAD, BROAD, BROAD, BROAD, SHRUB, SHRUB, SHRUB, *[BROAD] * 9])


def _leaves(kind: int, seed: int, n: int = 256) -> Image.Image:
    """A clump of leaves or needles on clear, light where the sky reaches it. White is the tree's own colour."""
    rng, S = np.random.default_rng(seed), 2
    im = Image.new("RGBA", (n * S, n * S), (120, 120, 120, 0))
    d = ImageDraw.Draw(im)
    N = n * S
    if kind == CONIFER:
        for _ in range(420):
            x, y = rng.uniform(0.04, 0.96), rng.uniform(0.35, 0.6)
            y += 0.18 * abs(x - 0.5)
            a = rng.uniform(0.7, 2.4)
            l = rng.uniform(0.08, 0.17) * (1.25 - abs(x - 0.5))
            v = int(rng.uniform(90, 235))
            d.line((x * N, y * N, (x + math.cos(a) * l) * N, (y + math.sin(a) * l) * N), fill=(v, v, int(v * 0.95), 255), width=int(N * 0.009))
    else:
        for i in range(210):
            r = 0.44 * math.sqrt(rng.random())
            a = rng.uniform(0, 2 * math.pi)
            x, y = 0.5 + r * math.cos(a), 0.5 + r * math.sin(a)
            v = int(np.clip(rng.uniform(95, 215) + 40 * (0.5 - y), 60, 255))
            s, t = rng.uniform(0.018, 0.034), rng.uniform(0, math.pi)
            q = [(x + s * (math.cos(w) * math.cos(t) - 0.55 * math.sin(w) * math.sin(t)), y + s * (math.cos(w) * math.sin(t) + 0.55 * math.sin(w) * math.cos(t))) for w in np.linspace(0, 6.283, 8)[:-1]]
            d.polygon([(u * N, w * N) for u, w in q], fill=(v, v, int(v * 0.92), 255))
    return _bleed(im.resize((n, n), Image.LANCZOS))


def _bleed(im: Image.Image) -> Image.Image:
    """Carry the leaves' colour out under the clear part, so shrinking the picture does not ring it with grey."""
    a = np.asarray(im).copy()
    seen = a[..., 3] > 128
    from . import nd as ndimage
    i = ndimage.distance_transform_edt(~seen, return_distances=False, return_indices=True)
    a[..., :3] = a[..., :3][tuple(i)]
    return Image.fromarray(a)


def _whole(kind: int, seed: int, n: int = 256) -> Image.Image:
    """A whole tree seen from the side, for those far enough away."""
    rng, S = np.random.default_rng(seed), 2
    N = n * S
    im = Image.new("RGBA", (N, N), (120, 120, 120, 0))
    d = ImageDraw.Draw(im)
    bark = (150, 105, 75, 255)
    if kind in (CONIFER, CYPRESS):
        d.rectangle((N * 0.487, N * 0.8, N * 0.513, N), fill=bark)
        lean = 0.86 if kind == CONIFER else 0.55
        for y in np.linspace(0.96 if kind == CYPRESS else 0.92, 0.02, 90):
            w = 0.47 * (1 - (1 - y)) ** lean if kind == CONIFER else 0.42 * math.sin(min(1, y * 1.02) * 2.6 + 0.25)
            w *= rng.uniform(0.72, 1.05)
            for s in (-1, 1):
                for _ in range(7):
                    x = s * w * rng.uniform(0.0, 1)
                    v = int(np.clip(rng.uniform(80, 170) + 60 * abs(x) / max(w, 0.02) - 10, 60, 245))
                    l = rng.uniform(0.02, 0.05)
                    d.line(((0.5 + x) * N, y * N, (0.5 + x + s * l) * N, (y + l * rng.uniform(0.2, 0.9)) * N), fill=(v, v, int(v * 0.96), 255), width=int(N * 0.012))
    elif kind == PALM:
        d.line((N * 0.5, N, N * 0.49, N * 0.2), fill=bark, width=int(N * 0.03))
        for a in np.linspace(0, 2 * math.pi, 22):
            v = int(rng.uniform(110, 230))
            p = [(0.49 + 0.46 * t * math.cos(a), 0.2 - 0.17 * math.sin(a) * t + 0.30 * t * t) for t in np.linspace(0, 1, 9)]
            for (x, y), (u, w) in zip(p, p[1:]):
                d.line((x * N, y * N, u * N, w * N), fill=(v, v, v, 255), width=int(N * 0.02))
                d.line((x * N, y * N, x * N, (y + 0.06) * N), fill=(int(v * .8),) * 3 + (255,), width=int(N * 0.008))
    else:
        if kind != SHRUB:
            d.line((N * 0.5, N, N * 0.5, N * 0.45), fill=bark, width=int(N * 0.035))
        cy, ry = (0.40, 0.38) if kind != SHRUB else (0.56, 0.44)
        for _ in range(26 if kind != SHRUB else 18):
            a, r = rng.uniform(0, 6.283), math.sqrt(rng.random()) * 0.72
            bx, by, br = 0.5 + 0.44 * r * math.cos(a), cy + ry * r * math.sin(a), rng.uniform(0.10, 0.15)
            for _ in range(95):
                q, t = br * math.sqrt(rng.random()), rng.uniform(0, 6.283)
                x, y = bx + q * math.cos(t), by + q * math.sin(t)
                v = int(np.clip(150 - 420 * (y - by) - 90 * (y - cy) + rng.uniform(-28, 28), 55, 250))
                s = rng.uniform(0.007, 0.014)
                d.ellipse(((x - s) * N, (y - s * 0.8) * N, (x + s) * N, (y + s * 0.8) * N), fill=(v, v, int(v * 0.93), 255))
    return _bleed(im.resize((n, n), Image.LANCZOS))


def _cards(centres, right, up, uv=(0, 0, 1, 1)):
    """Quads as positions, picture coordinates and triangles."""
    P = np.stack([centres - right - up, centres + right - up, centres + right + up, centres - right + up], 1)
    U = np.tile(np.array([[uv[0], uv[3]], [uv[2], uv[3]], [uv[2], uv[1]], [uv[0], uv[1]]], np.float32), (len(P), 1, 1))
    o = np.arange(len(P))[:, None] * 4
    return P.reshape(-1, 3), U.reshape(-1, 2), np.vstack([o + [0, 1, 2], o + [0, 2, 3]])


def _model(kind: int, seed: int):
    """One tree a metre high with a crown a metre in radius: leaf cards (positions, coordinates, triangles) and a trunk."""
    rng = np.random.default_rng(seed)
    C, R, U = [], [], []

    def card(c, out, size, flat=0.0):
        out = np.asarray(out, float) + rng.normal(0, 0.45, 3)
        out /= np.linalg.norm(out)
        r = np.cross(out, rng.normal(0, 1, 3) if not flat else [0, 1, 0])
        r /= np.linalg.norm(r)
        C.append(c); R.append(r * size); U.append(np.cross(r, out) * size)

    if kind in (CONIFER, CYPRESS):
        for i in range(84):
            t = 0.08 + 0.90 * (i / 84) ** 0.85
            w = (1 - t) ** 0.9 if kind == CONIFER else 0.9 * math.sin(min(t * 1.05, 1) * 2.7 + 0.2)
            a = i * 2.399963
            o = np.array([math.cos(a), 0, math.sin(a)])
            r = np.array([-o[2], 0, o[0]])
            s = max(w * rng.uniform(0.75, 1.15), 0.10)
            tip = rng.uniform(-0.3, 0.3) * s
            C.append(o * s * 0.5 + [0, t, 0]); R.append(r * s * 0.5 + [0, tip * 0.12, 0])
            U.append(-(o * 0.52 * s + r * tip + [0, -0.03 - rng.uniform(0.02, 0.09) * s, 0]))
    elif kind == PALM:
        for i in range(20):
            a = i * 2.399963
            o = np.array([math.cos(a), 0, math.sin(a)])
            C.append(o * 0.5 + [0, 0.93 - 0.05 * (i % 3), 0]); R.append(np.array([-o[2], 0, o[0]]) * 0.17); U.append(-(o * 0.5 + [0, -0.06 - 0.03 * (i % 3), 0]))
    else:
        shrub = kind == SHRUB
        for i in range(74 if not shrub else 26):
            u = rng.normal(0, 1, 3)
            u /= np.linalg.norm(u)
            if shrub:
                u[1] = abs(u[1])
            k = rng.uniform(0.55, 0.88)
            lump = 1 + 0.16 * math.sin(u[0] * 5 + seed) * math.cos(u[2] * 4 - seed)
            card(np.array([u[0] * k * lump, (0.62 + 0.33 * u[1] * k * lump) if not shrub else 0.08 + 0.7 * u[1] * k, u[2] * k * lump]), u, 0.33 if not shrub else 0.42)
    leaf = [np.asarray(v, float) for v in (C, R, U)]
    r, h = (0.022, 0.72) if kind in (BROAD, BARE) else (0.016, 0.95) if kind != SHRUB else (0, 0)
    a = np.linspace(0, 2 * np.pi, 7)[:-1]
    ring = np.column_stack([np.cos(a), np.zeros(6), np.sin(a)])
    trunk = np.vstack([ring * r + [0, -0.03, 0], ring * r * 0.45 + [0, h, 0]])
    i = np.arange(6)
    j = (i + 1) % 6
    return leaf, trunk, np.vstack([np.column_stack([i, i + 6, j]), np.column_stack([j, i + 6, j + 6])])


def add_trees(g: Glb, b: Bundle, root: int, eyes: np.ndarray, detail: float):
    t = b.doc.get("trees")
    if not t:
        return
    rec = np.frombuffer(squeeze.unpack(b.files[t["file"]]), dtype=[("p", "<f4", 3), ("a", "u1", 4), ("c", "u1", 4)])
    pos, h, crown = rec["p"].astype(float), rec["a"][:, 0] / 3.0, rec["a"][:, 1] / 20.0
    look = rec["a"][:, 2].astype(int)
    for i, a in enumerate(t.get("library", [])):  # finished trees out of the library go by their outline here
        look[look == 64 + i] = NAMES.index(a["look"])
    kind, spin = LIKE[np.minimum(look, len(LIKE) - 1)], rec["a"][:, 3]
    c = rec["c"][:, :3] / 255.0
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    # the pictures average well under white; lift the colour so that leaves come out as measured
    col = np.concatenate([np.clip(lin * 3.4, 0, 1), np.ones((len(c), 1))], 1)
    col = (col * 255 + 0.5).astype(np.uint8)
    d = np.min([np.hypot(pos[:, 0] - e[0], pos[:, 2] - e[2]) for e in eyes], 0)
    big = h / np.maximum(d, 4)
    order = np.argsort(-big)
    near = order[: int(700 * detail)]
    near = near[d[near] < 260]
    rest = order[~np.isin(order, near)]
    rest = rest[big[rest] > 0.0022 / detail][: int(60000 * detail)]
    rng = np.random.default_rng(2)

    prims, bark = [], []
    for k in np.unique(kind[near]):
        P_, U_, K_, T_, n = [], [], [], [], 0
        models = [_model(int(k), 10 * int(k) + s) for s in range(3)]
        for i in near[kind[near] == k]:
            (C, R, U), trunk, tt = models[spin[i] % 3]
            a = spin[i] / 255 * 6.283
            M = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])
            S = np.array([crown[i], h[i], crown[i]])
            p, u, q = _cards((C * S) @ M.T, (R * (crown[i] if k != PALM else h[i] * 0.2)) @ M.T, (U * (S if k in (CONIFER, CYPRESS, PALM) else crown[i])) @ M.T)
            P_.append(p + pos[i]); U_.append(u); T_.append(q + n)
            shade = np.repeat(rng.uniform(0.75, 1.15, len(C)), 4)[:, None] * col[i, :3]
            K_.append(np.column_stack([np.clip(shade, 0, 255), np.full(len(p), 255)]).astype(np.uint8))
            n += len(p)
            if k != SHRUB:
                bark.append((trunk * [h[i], h[i], h[i]] @ M.T + pos[i], tt))
        m = g.material(f"Leaves {k}", g.texture(_leaves(CONIFER if k in (CONIFER, CYPRESS) else BROAD, int(k)), f"Leaves {k}"), rough=0.8, cut=True, both=True)
        prims.append(g.primitive(np.vstack(T_), m, POSITION=np.vstack(P_).astype(np.float32), TEXCOORD_0=np.vstack(U_), COLOR_0=np.vstack(K_)))
    if bark:
        m = g.material("Bark", colour=(0.10, 0.075, 0.055), rough=0.95)
        prims.append(g.primitive(np.vstack([t + 12 * i for i, (_, t) in enumerate(bark)]), m, POSITION=np.vstack([p for p, _ in bark]).astype(np.float32)))
    if prims:
        g.node("Trees, near", root, prims)

    prims = []
    for k in np.unique(kind[rest]):
        i = rest[kind[rest] == k]
        up = np.zeros((len(i), 3))
        up[:, 1] = h[i] * 0.5
        a = spin[i] / 255 * np.pi
        w = crown[i] * (1.05 if k != PALM else 1.6)
        A = [np.column_stack([np.cos(a + q) * w, np.zeros(len(i)), np.sin(a + q) * w]) for q in (0, np.pi / 2)]
        mid = pos[i] + up * 0.97
        P0, U0, T0 = _cards(mid, A[0], up)
        P1, U1, T1 = _cards(mid, A[1], up)
        m = g.material(f"Far trees {k}", g.texture(_whole(int(k), 50 + int(k)), f"Far trees {k}"), rough=0.85, cut=True, both=True)
        prims.append(g.primitive(np.vstack([T0, T1 + len(P0)]), m, POSITION=np.vstack([P0, P1]).astype(np.float32), TEXCOORD_0=np.vstack([U0, U1]), COLOR_0=np.tile(np.repeat(col[i], 4, 0), (2, 1))))
    if prims:
        g.node("Trees, far", root, prims)


# ------------------------------------------------------------------------------------------------ cameras, light, names

def turn(yaw: float, pitch: float, roll: float) -> list[float]:
    """The pose as a quaternion (x, y, z, w)."""
    from .camera import rotation
    R = rotation(yaw, pitch, roll)
    q = np.empty(4)
    t = np.trace(R)
    if t > 0:
        s = math.sqrt(t + 1) * 2
        q[:] = (R[2, 1] - R[1, 2]) / s, (R[0, 2] - R[2, 0]) / s, (R[1, 0] - R[0, 1]) / s, s / 4
    else:
        i = int(np.argmax(np.diag(R)))
        j, k = (i + 1) % 3, (i + 2) % 3
        s = math.sqrt(max(1 + R[i, i] - R[j, j] - R[k, k], 1e-12)) * 2
        q[i], q[j], q[k], q[3] = s / 4, (R[j, i] + R[i, j]) / s, (R[k, i] + R[i, k]) / s, (R[k, j] - R[j, k]) / s
    return (q / np.linalg.norm(q)).tolist()


def add_cameras(g: Glb, b: Bundle, root: int, card: bool):
    for i, p in enumerate(b.doc.get("photos") or [], 1):
        q, a = p["pose"], p["width"] / p["height"]
        name = f"Camera, {p.get('title') or f'photo {i}'}"
        g.doc["cameras"].append(dict(name=name, type="perspective", perspective=dict(yfov=math.radians(q["vfov"]), aspectRatio=a, znear=0.1, zfar=FAR)))
        im = b.image(p["file"]).convert("RGB")
        extras = dict(photocopy="camera", photo=g.image(im, f"photo-{i}", 92), width=p["width"], height=p["height"], shift=list(q.get("shift") or [0, 0]))
        cam = g.node(name, root, camera=len(g.doc["cameras"]) - 1, translation=[float(v) for v in q["position"]], rotation=turn(q["yaw"], q["pitch"], q["roll"]), extras=extras)

        def hang(title, z, picture, **how):
            """A picture that fills this camera's frame, z metres in front of it."""
            t = math.tan(math.radians(q["vfov"]) / 2) * z
            sx, sy = extras["shift"]
            # a lens whose axis is off the photo's middle sees the photo shifted the other way
            x, y = -sx * 2 * t * a, sy * 2 * t
            P = np.array([[x - t * a, y - t, -z], [x + t * a, y - t, -z], [x + t * a, y + t, -z], [x - t * a, y + t, -z]], np.float32)
            U = np.array([[0, 1], [1, 1], [1, 0], [0, 0]], np.float32)
            g.doc["textures"].append(dict(source=picture, sampler=0))
            m = g.material(title.split(" (")[0], len(g.doc["textures"]) - 1, both=True, unlit=True, **how)
            g.node(title, cam, [g.primitive(np.array([[0, 1, 2], [0, 2, 3]]), m, POSITION=P, TEXCOORD_0=U)])

        if card:
            hang(f"Photo card {i} (hide it to see the place)", 1.0, extras["photo"])
        if p.get("people"):
            who = np.asarray(b.image(p["people"]["file"]).convert("RGBA")).copy()
            who[..., 3] = np.clip(who[..., 3].astype(int) * 2 - 255, 0, 255)  # half there is the paper round them, which only the viewer shows
            who[who[..., 3] == 0] = 0
            lots, stood = None, [p["people"]["distance"]]
            if p["people"].get("apart"):  # one holds the camera and the others stand behind: each at their own distance
                lots = np.asarray(b.image(p["people"]["apart"]["file"]).convert("L").resize((who.shape[1], who.shape[0]), Image.NEAREST))
                stood = p["people"]["apart"]["distances"]
            for k, z in enumerate(stood, 1):
                own = who if lots is None else np.where((lots == k)[..., None], who, 0).astype(np.uint8)
                if own[..., 3].any():
                    name = f"{i}" if len(stood) < 2 else f"{i}.{k}"
                    hang(f"People {name}, cut out of the photo", float(z), g.image(Image.fromarray(own), f"people-{name}"), cut=True)


def add_sun(g: Glb, b: Bundle, root: int):
    s = b.doc["sun"]
    if s["alt"] < -1:
        s = b.doc["moon"] | dict(moon=True)
    d = -np.array(direction(max(s["alt"], 1.0), s["az"]))
    # a light shines along its own -z
    az = math.degrees(math.atan2(d[0], -d[2]))
    alt = math.degrees(math.asin(d[1]))
    g.uses("KHR_lights_punctual")
    low = math.exp(-0.12 / max(math.sin(math.radians(max(s["alt"], 1.0))), 0.03))  # reddened and dimmed by the air it crosses
    # Blender divides lux by 683; its own usual sun is a few watts
    light = dict(name="Sun" if "moon" not in s else "Moon", type="directional", intensity=683 * 6 * low if "moon" not in s else 683 * 0.03, color=[1, 0.80 + 0.17 * low, 0.58 + 0.36 * low])
    g.doc.setdefault("extensions", {})["KHR_lights_punctual"] = dict(lights=[light])
    g.node(light["name"], root, rotation=turn(az, alt, 0), extensions=dict(KHR_lights_punctual=dict(light=0)))


def add_names(g: Glb, b: Bundle, root: int):
    names = [(p["name"], p["x"], p["y"], p["z"]) for p in (b.doc.get("peaks") or []) + (b.doc.get("labels") or [])]
    if not names:
        return
    r = g.node("Names", root)
    seen = set()
    for n, x, y, z in names:
        if n not in seen and len(seen) < 120:
            seen.add(n)
            g.node(n, r, translation=[x, y, z])


def add_sky(g: Glb, taken) -> dict:
    """The viewer's own sky as light, inside the file for whoever knows to look (open_in_blender.py does): a glTF has no place for one.
    Below the horizon it holds what the ground throws back, so that it lights a scene from all sides as it is."""
    import cv2
    sky = taken.sky.copy()
    n, w = len(sky), sky.shape[1]
    lie = (np.arange(n) + .5) / n * np.pi
    way = max(float(taken.way[1]), 0)
    round_ = (sky[: n // 2] * (np.sin(lie) * np.cos(lie))[: n // 2, None, None]).sum((0, 1)) * (np.pi / n) * (2 * np.pi / w)
    floor = ((taken.ground[-3]["colour"][::16, ::16, :3] / 255) ** 2.2).mean((0, 1)) * (round_ + taken.sun * way) / np.pi
    t = np.clip((np.arange(n - n // 2) / (n * .03)), 0, 1)[:, None, None]
    sky[n // 2:] = sky[n // 2 - 1] * (1 - t) + floor * t
    raw = cv2.imencode(".hdr", np.ascontiguousarray(sky[..., ::-1], np.float32))[1]
    return dict(sky=g.view(raw.tobytes()), exposure=(taken.exposure * SPEED * taken.balance).round(5).tolist(), sun=taken.sun.round(5).tolist(), way=taken.way.round(6).tolist(), **(dict(air=float(taken.air[0, 1]), haze=float(taken.air[1, 1]), thin=taken.thin, takes=np.asarray(taken.air).tolist()) if taken.air is not None else {}))


def plain_light(g: Glb, doc: dict) -> dict:
    """A clear sky and a sun for that hour, much simplified, where no browser could draw the viewer's own. As add_sky gives it."""
    import cv2
    s, night = doc["sun"], doc["sun"]["alt"] < -4
    if night:
        s = doc.get("moon") or s
    alt = max(s["alt"], 1.0)
    way = np.array(direction(alt, s["az"]))
    clear = np.exp(-np.array([.05, .11, .26]) / max(math.sin(math.radians(alt)), .03))  # what the air leaves of its light
    n = 256
    up = np.cos((np.arange(n) + .5) / n * np.pi)[:, None]
    round_ = (np.arange(2 * n) + .5) / (2 * n) * 2 * np.pi - np.pi  # north in the middle, east to its right
    flat = np.sqrt(1 - up ** 2)
    near = np.clip(flat * np.sin(round_) * way[0] + up * way[1] - flat * np.cos(round_) * way[2], 0, 1)[..., None]
    low = np.exp(-np.maximum(up, 0) * 4)[..., None]
    day = min(1, .25 + math.sin(math.radians(alt)) * 1.5)
    sky = day * ((1 - low) * [.10, .22, .52] + low * [.52, .62, .74]) + (near ** 8 * .25 + near ** 200 * 1.5) * low ** .3 * clear
    sun = 3.2 * clear
    floor = .2 * (sun * way[1] + sky[: n // 2].mean((0, 1)) * np.pi) / np.pi
    below = np.clip(-up / .05, 0, 1)[..., None]
    sky = sky * (1 - below) + floor * below
    dim = .01 if night else 1
    raw = cv2.imencode(".hdr", np.ascontiguousarray((sky * dim)[..., ::-1], np.float32))[1]
    return dict(sky=g.view(raw.tobytes()), exposure=[.8 / (.05 if night else 1)] * 3, sun=(sun * dim).round(5).tolist(), way=way.round(6).tolist())


SPEED = 1.65  # viewer/src/tone.ts
BRIGHT = 1.6  # how much lighter than its plant's own colour a leaf of the sheet may be


def build(doc: dict, files: dict[str, bytes], detail: float = 1.0, card: bool = False, taken=None) -> Glb:
    """`taken`: the finished look, out of the viewer (take.py). Without it everything is worked out again here, more simply."""
    b, g = Bundle(doc, files), Glb()
    credits = "; ".join(c["name"] for c in doc.get("credits") or [])
    g.doc["asset"]["copyright"] = credits
    keep = {k: doc[k] for k in ("title", "place", "anchor", "time", "sun", "moon", "weather", "credits", "receipt") if doc.get(k) is not None}
    keep["light"] = add_sky(g, taken) if taken and taken.sky is not None else plain_light(g, doc)
    root = g.node(doc.get("title") or "Place", extras=dict(photocopy="world", **keep))
    eyes = np.array([p["pose"]["position"] for p in doc.get("photos") or []] or [[0, 1.6, 0]], float)
    if doc.get("here"):
        eyes = np.vstack([doc["here"]["position"], eyes]) if doc.get("photos") else np.array([doc["here"]["position"]], float)
    elif taken and not doc.get("photos"):  # where one stands best, and the spot that was asked for
        s = stand(doc)["position"]
        eyes = np.array([s if s[1] is not None else eyes[0], eyes[0]], float)
    patches = add_ground(g, b, root, eyes, detail, taken)
    if not taken or not any(p.name == "Rock faces" for p in taken.pieces):
        add_cliffs(g, b, root)
    stone = carried(g, close_by(b)) if taken else []
    add_great(g, b, root, eyes, detail, taken, stone)
    add_fallen(g, b, root, patches, eyes, detail, taken)
    add_water(g, b, root, patches, taken)
    if taken:
        from . import grove
        add_finished(g, taken, root, int(1_200_000 * detail), patches, stone)
        add_bridges(g, b, root, taken)
        if taken.trees:
            grove.add(g, taken.trees, root, eyes, detail)
    else:
        add_buildings(g, b, root)
        add_bridges(g, b, root)
        add_trees(g, b, root, eyes, detail)
    if doc.get("here") or not doc.get("photos"):  # somewhere to look from
        s = stand(doc)
        if s["position"][1] is None:
            s["position"][1] = float(height(patches, s["position"][0], s["position"][2])[0]) + 1.7
        g.doc["cameras"].append(dict(name="Camera", type="perspective", perspective=dict(yfov=math.radians(s.get("vfov", 50)), aspectRatio=1.5, znear=0.1, zfar=FAR)))
        g.node("Camera", root, camera=len(g.doc["cameras"]) - 1, translation=s["position"], rotation=turn(s["yaw"], s["pitch"], 0), extras=dict(photocopy="camera", width=1500, height=1000, shift=[0, 0]))
    add_cameras(g, b, root, card)
    add_sun(g, b, root)
    add_names(g, b, root)
    return g


def here(said: str) -> dict:
    """A spot by the link that the viewer copies ("Link to this exact view"), or by the numbers in it: x, y, z, yaw, pitch and how high the view is."""
    v = [float(q) for q in unquote(said).rsplit("v=", 1)[-1].split("&")[0].split(",")]
    if len(v) < 6 or not all(map(math.isfinite, v)):
        raise ValueError(said)
    return dict(position=v[:3], yaw=v[3], pitch=v[4], vfov=v[5])


def stand(doc: dict) -> dict:
    """Where to look from in a world without a photo: where it was asked to be seen from, the first of the views the builder found, or the middle of it."""
    if doc.get("here"):
        return dict(doc["here"], position=list(doc["here"]["position"]))
    if doc.get("views"):
        v = doc["views"][0]
        return dict(position=[float(v[k]) for k in "xyz"], yaw=float(v.get("yaw", 0)), pitch=float(v.get("pitch", 0)))
    lean = doc["rings"][0]
    yaw = math.degrees(math.atan2(lean["cx"], -lean["cz"])) % 360 if (lean["cx"], lean["cz"]) != (0, 0) else 0
    return dict(position=[0.0, None, 0.0], yaw=yaw, pitch=2.0)


def glb(world: Path, out: Path, place: str = "coarse", detail: float = 1.0, card: bool = False, look: bool = True, spot: dict | None = None) -> Path:
    made(world, place, detail, card, look, spot=spot)[0].write(Path(out))
    return Path(out)


def made(world: Path, place: str = "coarse", detail: float = 1.0, card: bool = False, look: bool = True, walk: bool = False, spot: dict | None = None) -> tuple[Glb, dict, dict[str, bytes]]:
    """The place, not written yet, with the world it was made from as it may be shared. `walk`: to go about in, not to look at from its spots. `spot`: a
    place of one's own (`here`) round which it is finest."""
    from .export import shareable
    doc, files = shareable(world, place)
    if spot:
        doc["here"] = spot
    return build(doc, files, detail=detail, card=card, taken=finished(doc, files, detail, walk) if look else None), doc, files


def finished(doc: dict, files: dict[str, bytes], detail: float = 1.0, walk: bool = False):
    """The look of the place out of the viewer, or None, and why, where there is no browser to draw it."""
    from . import take
    s = doc["photos"][0]["pose"] if doc.get("photos") and not doc.get("here") else stand(doc)
    eye = list(s["position"])
    if eye[1] is None:
        eye[1] = float(height([Patch(Bundle(doc, files).heights(r["height"]), r["half"], r["cx"], r["cz"]) for r in doc["rings"]], eye[0], eye[2])[0]) + 1.7
    try:
        return take.take(doc, files, eye=eye, ground=squares(doc, eye, 4096 if detail >= .75 else 2048), sheets=max(1, round((9 if walk else 6) * min(detail, 2))), cuts=1, say=print)
    except take.NoBrowser as e:
        print(f"  {e}\n  so walls, plants and trees are made more simply")
        return None
