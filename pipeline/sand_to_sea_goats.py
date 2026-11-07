"""The sand-to-sea island's goats: the two feral goats Jack saw grazing a grassy ledge of the Cap de Formentor cliff
(his frame mallorca-20250406-009, 6 April 2025, 19:09, 65 mm, from 64 to 68 m above and behind them), as one goat
mesh with the weights its grazing is played from (site/src/islands/sand-to-sea/goats.ts).

    pipeline/.venv/bin/python -m pipeline.sand_to_sea_goats [--src MODEL.glb] [--preview DIR]

Reads   pipeline/terrain_cache/source/sketchfab/goat-tolibjon/model.glb   ("Goat" by Tolibjon,
        https://sketchfab.com/3d-models/goat-15692d6248564a19bf2514ce2344ce70, CC BY 4.0: one static mesh, 49,999
        triangles, 32,126 vertices, a 1024 PNG base colour of a white goat with long scimitar horns, no rig; a
        downloaded file, gitignored, read here as data only. From a worktree pass the main checkout's with --src.)
Writes  site/public/_islands/sand-to-sea/goat.bin   a binary glTF (named .bin as the island's other baked files are;
                                                    about 1 MB): the goat, its weights, one WebP colour map

THE GOAT'S FRAME. x forward, y up, z to its right, metres; the origin on the ground (its hooves' soles at y 0) under
the middle of its back (half way between its fore and hind hooves), on its midline. The file stands facing +z with y
up (after its node matrices: millimetres, two axis swaps); x = the file's z, z = -the file's x (a turn, not a mirror).

SIZE. The file's goat is a big one: 1.332 m at the withers (the back's high point over the shoulders on the midline).
Mallorcan feral goats stand about 0.55 to 0.65 m at the withers (Seguí et al. 2005, the Mallorcan wild goat's
morphology, Animal Genetic Resources Information 37; the Balearic boc is a small goat), and in his frame the two read
about 0.7 m nose to tail: so WITHERS below, 0.62 m, which makes it 0.69 m nose to tail.

THE HORNS. The file's long scimitar horns (a buck's) are drawn in toward their bases to HORN_KEEP of their length
past the base ring, the ring kept, so the horns are a doe's or a young buck's short swept horns (in his frame no horn
can be made out at 70 px a goat).

THE COAT (his frame: both goats ginger-tan in the low evening sun, a dark dorsal stripe, dark lower legs, a darker face
and beard; the Mallorcan feral goat's "roja" coat). The file's white paint is regraded by region on the goat's own
shape (each texel's point on the mesh, rasterised from the triangles' UVs, as pipeline/wyoming_elk.py does): each
region's colour (COAT) times the paint's own light and dark there (its hair at a 6-texel blur's scale whole, its
broad shading at a third), so the hair, the folds, the eyes, the nostrils and the hooves' marks are the file's own.
The regions: the coat; the dorsal stripe along the spine from the poll to the tail; the lower legs from the knees and
hocks down; the face and the beard under the chin; the belly a shade darker; the horns a weathered grey-brown; the
hooves near black. The colours are albedo (what the island's sun, sky fill and bounce light then show), set so the lit
coat comes out near his frame's sRGB 190 110 50 under the cape's evening light and the shade side near 110 60 30.

THE WEIGHTS (the runtime bends the static mesh in its vertex stage; goats.ts):
  _NECK  (vec4) the neck's base joint, its middle joint, the head (the poll) and the jaw: how much of each joint's turn
         a vertex takes, 0 to 1, each a smooth ramp across a plane through the joint (the head's and the jaw's across
         the poll and the jaw's hinge; the horns and the ears all head). The joints' places are in the file's extras.
  _LEG   (vec4) the leg (0 fore left, 1 fore right, 2 hind left, 3 hind right), how much of that leg's swing about its
         top a vertex takes (0 at the body, 1 from the elbow or the stifle down), how much of its knee's (carpus,
         hock) fold (1 from the knee down), and the tail (1 at its tip).
The mesh is simplified to about half its triangles with meshoptimizer (zeux, MIT; the site's own node_modules, run by
node: it keeps the vertices it keeps as they are, so every attribute above stays exact, and it keeps the texture's
seams).

Deterministic; offline; reads only the model file (and runs node on meshoptimizer).
"""
from __future__ import annotations

import argparse
import io
import json
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "pipeline/terrain_cache/source/sketchfab/goat-tolibjon/model.glb"
OUT = ROOT / "site/public/_islands/sand-to-sea/goat.bin"
MESHOPT = ROOT / "site/node_modules/meshoptimizer/index.js"

# metres at the withers (SIZE above)
WITHERS = 0.62
# the horns past their base ring: this share of their length kept (THE HORNS)
HORN_KEEP = 0.42
# the simplified mesh's triangles, as a share of the file's
KEEP_TRIANGLES = 0.5
TEX = 1024

# sRGB albedo of each region (THE COAT)
COAT = {
    "coat": (205, 132, 64),
    "shade": (170, 108, 56),  # the belly, a shade darker
    "stripe": (52, 34, 22),   # the dorsal stripe
    "legs": (48, 33, 24),     # the lower legs
    "face": (110, 68, 38),    # the face
    "beard": (44, 31, 23),    # the beard and the muzzle's underside
    "horn": (104, 94, 80),    # weathered horn
    "hoof": (34, 28, 24),
}

CT = {5126: ("<f4", 4), 5123: ("<u2", 2), 5121: ("u1", 1), 5125: ("<u4", 4)}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def ss(a, b, v):
    t = np.clip((np.asarray(v, dtype=np.float64) - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------------------------------------------- the file
def load(src: Path):
    from PIL import Image

    b = src.read_bytes()
    n = struct.unpack_from("<I", b, 12)[0]
    j = json.loads(b[20:20 + n])
    BIN = b[20 + n + 8:]

    def read(k: int) -> np.ndarray:
        a = j["accessors"][k]
        bv = j["bufferViews"][a["bufferView"]]
        dt, sz = CT[a["componentType"]]
        nc = NC[a["type"]]
        assert bv.get("byteStride", sz * nc) == sz * nc
        off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        return np.frombuffer(BIN, dtype=dt, count=nc * a["count"], offset=off).reshape(a["count"], nc).copy()

    prim = j["meshes"][0]["primitives"][0]
    P = read(prim["attributes"]["POSITION"]).astype(np.float64)
    N = read(prim["attributes"]["NORMAL"]).astype(np.float64)
    UV = read(prim["attributes"]["TEXCOORD_0"]).astype(np.float64)
    I = read(prim["indices"]).reshape(-1, 3).astype(np.int64)

    # the node chain down to the mesh (each node's matrix, column-major)
    parent = {c: i for i, nd in enumerate(j["nodes"]) for c in nd.get("children", [])}
    k = next(i for i, nd in enumerate(j["nodes"]) if nd.get("mesh") == 0)
    M = np.eye(4)
    while True:
        nd = j["nodes"][k]
        if "matrix" in nd:
            M = np.array(nd["matrix"]).reshape(4, 4).T @ M
        assert not any(t in nd for t in ("translation", "rotation", "scale"))
        if k not in parent:
            break
        k = parent[k]
    Q = (np.c_[P, np.ones(len(P))] @ M.T)[:, :3]
    R = M[:3, :3] / np.cbrt(np.linalg.det(M[:3, :3]))
    Nq = N @ R.T
    # to the goat's frame: x forward (the file's z), y up, z to its right (-the file's x)
    G = np.c_[Q[:, 2], Q[:, 1], -Q[:, 0]]
    Ng = np.c_[Nq[:, 2], Nq[:, 1], -Nq[:, 0]]
    Ng /= np.maximum(np.linalg.norm(Ng, axis=1, keepdims=True), 1e-9)
    im = j["images"][0]
    bv = j["bufferViews"][im["bufferView"]]
    tex = np.asarray(Image.open(io.BytesIO(BIN[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]])).convert("RGB"))
    return G, Ng, UV, I, tex


def welded(G: np.ndarray, I: np.ndarray):
    """each vertex's welded index (the texture's seams split a point into several vertices) and the welded edges"""
    key = np.round(G * 1e5).astype(np.int64)
    _, w = np.unique(key, axis=0, return_inverse=True)
    w = w.reshape(-1)
    T = w[I]
    E = np.unique(np.sort(np.r_[T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]], 1), axis=0)
    return w, E


def smooth(vals: np.ndarray, w: np.ndarray, E: np.ndarray, n: int) -> np.ndarray:
    """vals (per vertex) averaged over the welded mesh's neighbours n times"""
    nw = w.max() + 1
    v = np.bincount(w, vals, nw) / np.maximum(np.bincount(w, None, nw), 1)
    deg = np.bincount(E[:, 0], None, nw) + np.bincount(E[:, 1], None, nw)
    for _ in range(n):
        s = np.bincount(E[:, 0], v[E[:, 1]], nw) + np.bincount(E[:, 1], v[E[:, 0]], nw)
        v = 0.5 * v + 0.5 * s / np.maximum(deg, 1)
    return v[w]


# ---------------------------------------------------------------------------------------------------- the shape
def shape(G, N, UV, I, tex):
    """the goat to WITHERS, its horns drawn in, and its landmarks (all in the goat's frame, metres)"""
    mid = G[np.abs(G[:, 2]) < 0.03]
    withers_file = float(mid[(mid[:, 0] > 0.0) & (mid[:, 0] < 0.25), 1].max())
    S = WITHERS / withers_file
    G = G * S
    # the hooves (soles within 2 cm of the ground): front x > 0
    sole = G[:, 1] < 0.02
    fx = float(G[sole & (G[:, 0] > -0.05), 0].mean())
    hx = float(G[sole & (G[:, 0] < -0.05), 0].mean())
    G[:, 0] -= (fx + hx) / 2
    G[:, 1] -= G[:, 1].min()
    # ---- the horns: everything standing above the skull's top (the forehead between them kept), not the ears' pink
    col = tex[np.clip((UV[:, 1] * (tex.shape[0] - 1)).round().astype(int), 0, tex.shape[0] - 1),
              np.clip((UV[:, 0] * (tex.shape[1] - 1)).round().astype(int), 0, tex.shape[1] - 1)].astype(np.float64) / 255
    lum = col @ np.array([0.2126, 0.7152, 0.0722])
    sat = (col.max(1) - col.min(1)) / np.maximum(col.max(1), 1e-3)
    x, y, z = G[:, 0], G[:, 1], G[:, 2]
    pink = (col[:, 0] > 0.3) & (col[:, 0] > 1.25 * col[:, 1])
    horn = (y > 0.772) & ~((np.abs(z) < 0.03) & (y < 0.835)) & (x < 0.36) & (x > 0.12)
    w, E = welded(G, I)
    # the label smoothed over the mesh (a vertex is horn when most of its neighbours are)
    h = (smooth(horn.astype(np.float64), w, E, 3) > 0.5) | (horn & (y > 0.8))
    hornw = np.zeros(len(G))
    bases = []
    for side in (-1, 1):
        m = h & (np.sign(G[:, 2]) == side)
        if m.sum() < 50:
            continue
        P = G[m]
        y0 = P[:, 1].min()
        ring = P[P[:, 1] < y0 + 0.012]
        b = ring.mean(0)
        r0 = float(np.linalg.norm(ring - b, axis=1).max())
        d = np.linalg.norm(G - b, axis=1)
        f = 1 - (1 - HORN_KEEP) * ss(r0, r0 + 0.07, d)
        sel = m
        G[sel] = b + (G[sel] - b) * f[sel, None]
        bases.append([round(float(x), 4) for x in b])
        hornw[sel] = 1.0
        print(f"horn {side:+d}: base {np.round(b, 3)}, ring radius {r0:.3f} m, {int(m.sum())} vertices, tip {np.round(P[np.argmax(np.linalg.norm(P - b, axis=1))], 3)}")
    return G, N, S, withers_file, hornw, bases, (w, E), lum


# ---------------------------------------------------------------------------------------------------- the weights
# the joints in the goat's frame (x forward, y up; metres at WITHERS), read off the file's side profile at 0.62 m: each
# joint's pivot (the neck's base low in the chest at the point of the shoulder, the neck's middle, the poll behind the
# skull where the head nods, the jaw's hinge) and its cut: a plane (a point on it and its normal, x and y) that
# separates what turns from what stays, and the ramp's half-width across it. The neck's cross-sections stand nearly
# upright (it is deep at its base: the withers' front to the brisket), so the cuts do.
JOINTS = {
    "base": {"pivot": (0.17, 0.40), "cut": (0.205, 0.47), "n": (0.995, 0.10), "ramp": 0.035},
    "mid": {"pivot": (0.225, 0.56), "cut": (0.245, 0.57), "n": (0.99, 0.13), "ramp": 0.03},
    "poll": {"pivot": (0.282, 0.70), "cut": (0.288, 0.67), "n": (0.99, 0.135), "ramp": 0.016},
    "jaw": {"pivot": (0.30, 0.655), "cut": (0.33, 0.632), "n": (0.25, -0.97), "ramp": 0.01},
}
# the legs: each leg's axis below the body (x, z at 0.25 m up), the height its swing starts at (the body's underside
# over it; the swing whole 7 cm lower) and its knee (the carpus in front, the hock behind)
LEGS = [(0.153, -0.086), (0.148, 0.065), (-0.184, -0.091), (-0.184, 0.078)]
LEG_TOP = {"fore": 0.34, "hind": 0.36}
KNEE = {"fore": 0.19, "hind": 0.215}


def weights(G: np.ndarray, hornw: np.ndarray, we):
    w, E = we
    x, y, z = G[:, 0], G[:, 1], G[:, 2]

    def plane(k):
        J = JOINTS[k]
        n = np.array(J["n"], dtype=np.float64)
        n /= np.linalg.norm(n)
        d = (x - J["cut"][0]) * n[0] + (y - J["cut"][1]) * n[1]
        return ss(-J["ramp"], J["ramp"], d)

    # the neck and the head stand above the brisket and in front of the withers
    w0 = plane("base") * ss(0.24, 0.30, y)
    w1 = plane("mid") * w0
    w2 = plane("poll") * w1
    # the ears and the horns are the head's (they stand behind the poll's plane), and all of the head's crown
    ear = (y > 0.68) & (np.abs(z) > 0.045) & (x > 0.2)
    w2 = np.maximum(w2, np.maximum(hornw, ear.astype(np.float64)))
    w2 = np.maximum(w2, ((y > 0.76) & (x > 0.2)).astype(np.float64))
    w1 = np.maximum(w1, w2)
    w0 = np.maximum(w0, w1)
    wj = plane("jaw") * w2 * ss(0.30, 0.33, x) * (1 - hornw)
    # a few rings of smoothing over the welded mesh, so no ramp makes a crease
    w0, w1, w2, wj = (smooth(v, w, E, 3) for v in (w0, w1, w2, wj))
    # ---- the legs: each vertex its nearest leg's (by its axis), the swing's share falling off away from the axis
    # above the body's underside (so the chest and the belly between the legs stay), whole from 7 cm under the top
    L = np.array(LEGS)
    dxz = np.hypot(x[:, None] - L[None, :, 0], z[:, None] - L[None, :, 1])
    leg = np.argmin(dxz, 1)
    dl = dxz[np.arange(len(G)), leg]
    fore = leg < 2
    top = np.where(fore, LEG_TOP["fore"], LEG_TOP["hind"])
    knee = np.where(fore, KNEE["fore"], KNEE["hind"])
    wl = ss(top, top - 0.07, y) * np.maximum(1 - ss(0.04, 0.075, dl), ss(top - 0.07, top - 0.12, y))
    wk = ss(knee + 0.015, knee - 0.015, y)
    # the tail (the file's short tail: behind the rump, above the hocks)
    tail = ss(-0.235, -0.265, x) * ss(0.44, 0.50, y) * (1 - ss(0.02, 0.04, np.abs(z)))
    wl, wk, tail = (smooth(v, w, E, 2) for v in (wl, wk, tail))
    NECK = np.c_[w0, w1, w2, wj].astype(np.float32)
    LEG = np.c_[leg, wl, wk, tail].astype(np.float32)
    return NECK, LEG


# ---------------------------------------------------------------------------------------------------- the coat
def lin_of(c):
    v = np.array(c, dtype=np.float64) / 255.0
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def raster(UV: np.ndarray, I: np.ndarray, A: np.ndarray, S: int) -> np.ndarray:
    """each texel of an S x S map the per-vertex values A interpolated on the triangle that covers it (the UVs' v down
    the image, glTF's); texels no triangle covers take their nearest covered texel's (no seam in the mips); the last
    channel 1 where covered"""
    from scipy import ndimage

    uv = UV * S
    out = np.full((S, S, A.shape[1]), np.nan)
    for t in I:
        a, b, c = uv[t]
        x0, y0 = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int), 0)
        x1, y1 = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int), S - 1)
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if x1 < x0 or y1 < y0 or abs(d) < 1e-12:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        l1 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / d
        l2 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / d
        l3 = 1 - l1 - l2
        inside = (l1 >= -0.01) & (l2 >= -0.01) & (l3 >= -0.01)
        q = l1[..., None] * A[t[0]] + l2[..., None] * A[t[1]] + l3[..., None] * A[t[2]]
        sub = out[y0:y1 + 1, x0:x1 + 1]
        sub[inside] = q[inside]
    hole = ~np.isfinite(out[..., 0])
    _, (iy, ix) = ndimage.distance_transform_edt(hole, return_indices=True)
    return np.concatenate([out[iy, ix], (~hole)[..., None].astype(np.float64)], axis=-1)


def coat(tex: np.ndarray, G: np.ndarray, N: np.ndarray, UV: np.ndarray, I: np.ndarray, hornw: np.ndarray) -> np.ndarray:
    from PIL import Image
    from scipy import ndimage

    S = TEX
    rgb = np.asarray(Image.fromarray(tex).resize((S, S), Image.LANCZOS)).astype(np.float64) / 255
    lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    L = lin @ np.array([0.2126, 0.7152, 0.0722])
    M = raster(UV, I, np.c_[G, N[:, 1], hornw], S)
    x, y, z, ny, hw, cov = M[..., 0], M[..., 1], M[..., 2], M[..., 3], M[..., 4], M[..., 5] > 0.5
    head = ss(0.235, 0.26, x) * ss(0.5, 0.56, y)
    # regions (weights 0..1), each blended over the last
    stripe = (1 - ss(0.010, 0.026, np.abs(z))) * ss(0.2, 0.55, ny) * ss(0.44, 0.52, y) * ss(-0.34, -0.30, x) * (1 - ss(0.2, 0.25, x)) * (1 - hw)
    # (the stripe up the neck's crest to the poll)
    crest = (1 - ss(0.008, 0.02, np.abs(z))) * ss(0.13, 0.17, x) * (1 - ss(0.25, 0.27, x)) * ss(0.55, 0.62, y) * (1 - hw) * ss(-0.2, 0.3, ny)
    stripe = np.maximum(stripe, crest * 0.85)
    belly = (1 - ss(0.27, 0.36, y)) * ss(-0.2, -0.6, ny) * ss(-0.24, -0.15, x) * (1 - ss(0.1, 0.16, x))
    legs = 1 - ss(np.where(x > 0, 0.17, 0.2), np.where(x > 0, 0.23, 0.26), y)
    face = head * (1 - hw)
    beard = face * (1 - ss(0.585, 0.63, y)) * ss(0.25, 0.29, x)
    hoof = 1 - ss(0.025, 0.045, y)
    layers = [("shade", belly), ("stripe", stripe), ("legs", legs), ("face", face), ("beard", beard), ("hoof", hoof), ("horn", hw)]

    def med(mask):
        m = mask & cov
        return float(np.median(L[m])) if m.sum() > 50 else float(np.median(L[cov]))

    body = cov & (belly < 0.05) & (stripe < 0.05) & (legs < 0.05) & (face < 0.05) & (hw < 0.05)
    col = np.broadcast_to(lin_of(COAT["coat"]), lin.shape).copy()
    Lexp = np.full_like(L, med(body))
    for k, wt in layers:
        col = col + (lin_of(COAT[k]) - col) * wt[..., None]
        Lexp = Lexp + (med(wt > 0.9) - Lexp) * wt
    # the paint's fine light and dark whole (its hair), its broad shading within a region at a third
    sig = 6.0 * S / 1024.0
    Ls = ndimage.gaussian_filter(np.where(cov, L, 0.0), sig) / np.maximum(ndimage.gaussian_filter(cov.astype(np.float64), sig), 1e-3)
    Ls = np.maximum(np.where(cov, Ls, L), 1e-4)
    detail = np.clip((L / Ls) ** 0.85 * (Ls / np.maximum(Lexp, 1e-4)) ** 0.35, 0.45, 1.5)
    out = col * detail[..., None]
    # the mouth's inside and the eyes keep the file's (dark already; the pink of the ears' insides goes to the coat)
    o = np.where(out <= 0.0031308, out * 12.92, 1.055 * np.clip(out, 0, 1) ** (1 / 2.4) - 0.055)
    print("coat: the paint's median luminance, body", round(med(body), 3), {k: round(med(wt > 0.9), 3) for k, wt in layers})
    return np.clip(o * 255.0 + 0.5, 0, 255).astype(np.uint8)


# ---------------------------------------------------------------------------------------------------- simplify
def simplify(G: np.ndarray, I: np.ndarray, keep: float) -> np.ndarray:
    """meshoptimizer's simplify (node, the site's own copy): the index buffer of a mesh of about keep of the triangles,
    over the same vertices"""
    with tempfile.TemporaryDirectory() as td:
        td = Path(td)
        (td / "p.bin").write_bytes(G.astype("<f4").tobytes())
        (td / "i.bin").write_bytes(I.astype("<u4").tobytes())
        js = f"""
import {{ MeshoptSimplifier as S }} from {json.dumps(MESHOPT.as_uri())};
import {{ readFileSync, writeFileSync }} from 'node:fs';
await S.ready;
const p = new Float32Array(readFileSync({json.dumps(str(td / 'p.bin'))}).buffer.slice(0));
const i = new Uint32Array(readFileSync({json.dumps(str(td / 'i.bin'))}).buffer.slice(0));
const target = Math.floor(i.length * {keep} / 3) * 3;
const [out, err] = S.simplify(i, p, 3, target, 0.002, []);
writeFileSync({json.dumps(str(td / 'o.bin'))}, Buffer.from(out.buffer, out.byteOffset, out.byteLength));
console.log(JSON.stringify({{ triangles: out.length / 3, error: err * S.getScale(p, 3) }}));
"""
        (td / "s.mjs").write_text(js)
        r = subprocess.run(["node", str(td / "s.mjs")], capture_output=True, text=True, check=True)
        print("meshoptimizer:", r.stdout.strip())
        return np.frombuffer((td / "o.bin").read_bytes(), dtype="<u4").reshape(-1, 3).astype(np.int64)


# ---------------------------------------------------------------------------------------------------- the file out
def write(P, N, UV, NECK, LEG, I, tex_rgb, extras) -> bytes:
    from PIL import Image

    out = bytearray()
    views, accs = [], []

    def put(arr: np.ndarray, ctype: int, typ: str, target: int | None, bounds: bool = False) -> int:
        while len(out) % 4:
            out.append(0)
        data = np.ascontiguousarray(arr).tobytes()
        v = {"buffer": 0, "byteOffset": len(out), "byteLength": len(data)}
        if target:
            v["target"] = target
        out.extend(data)
        views.append(v)
        a = {"bufferView": len(views) - 1, "componentType": ctype, "count": int(arr.shape[0]), "type": typ}
        if bounds:
            a["min"] = [float(t) for t in arr.min(0)]
            a["max"] = [float(t) for t in arr.max(0)]
        accs.append(a)
        return len(accs) - 1

    attrs = {
        "POSITION": put(P.astype("<f4"), 5126, "VEC3", 34962, True),
        "NORMAL": put(N.astype("<f4"), 5126, "VEC3", 34962),
        "TEXCOORD_0": put(UV.astype("<f4"), 5126, "VEC2", 34962),
        "_NECK": put(NECK.astype("<f4"), 5126, "VEC4", 34962),
        "_LEG": put(LEG.astype("<f4"), 5126, "VEC4", 34962),
    }
    idx = put(I.reshape(-1).astype("<u2" if len(P) < 65536 else "<u4"), 5123 if len(P) < 65536 else 5125, "SCALAR", 34963)
    buf = io.BytesIO()
    Image.fromarray(tex_rgb).save(buf, "WEBP", quality=84, method=6)
    while len(out) % 4:
        out.append(0)
    views.append({"buffer": 0, "byteOffset": len(out), "byteLength": len(buf.getvalue())})
    out.extend(buf.getvalue())
    while len(out) % 4:
        out.append(0)
    doc = {
        "asset": {"version": "2.0", "generator": "pipeline/sand_to_sea_goats.py", "extras": extras},
        "extensionsUsed": ["EXT_texture_webp"], "extensionsRequired": ["EXT_texture_webp"],
        "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"name": "goat", "mesh": 0}],
        "meshes": [{"name": "goat", "primitives": [{"attributes": attrs, "indices": idx, "material": 0}]}],
        "materials": [{"name": "goat", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0, "roughnessFactor": 0.95}}],
        "textures": [{"sampler": 0, "extensions": {"EXT_texture_webp": {"source": 0}}}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
        "images": [{"bufferView": len(views) - 1, "mimeType": "image/webp"}],
        "accessors": accs, "bufferViews": views, "buffers": [{"byteLength": len(out)}],
    }
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    return b"glTF" + struct.pack("<II", 2, 12 + 8 + len(js) + 8 + len(out)) + struct.pack("<I", len(js)) + b"JSON" + js + struct.pack("<I", len(out)) + b"BIN\x00" + bytes(out)


def build(src: Path):
    G, N, UV, I, tex = load(src)
    tris0 = len(I)
    G, N, S, withers_file, hornw, bases, we, lum = shape(G, N, UV, I, tex)
    NECK, LEG = weights(G, hornw, we)
    rgb = coat(tex, G, N, UV, I, hornw)
    I2 = simplify(G, I, KEEP_TRIANGLES)
    used = np.unique(I2)
    remap = np.full(len(G), -1, np.int64)
    remap[used] = np.arange(len(used))
    P, Nn, U, NK, LG = G[used], N[used], UV[used], NECK[used], LEG[used]
    I3 = remap[I2]
    # the hooves (each leg's soles' middle) and the legs' tops above them
    hooves = []
    for k in range(4):
        m = (LG[:, 0] == k) & (P[:, 1] < 0.02)
        hooves.append([round(float(v), 4) for v in P[m].mean(0)])
    nose = P[np.argmax(P[:, 0])]
    extras = {
        "frame": "x forward, y up, z right; metres; origin on the ground under the middle of the back",
        "withers_m": WITHERS, "scale_from_file": round(S, 5), "file_withers_m": round(withers_file, 4),
        "length_m": round(float(P[:, 0].max() - P[:, 0].min()), 4), "height_m": round(float(P[:, 1].max()), 4),
        "triangles": int(len(I3)), "file_triangles": int(tris0), "vertices": int(len(P)), "texture": TEX,
        "joints": {k: list(v["pivot"]) for k, v in JOINTS.items()},
        "legs": [list(v) for v in LEGS], "legTop": LEG_TOP, "knee": KNEE, "hooves": hooves, "horns": bases, "nose": [round(float(v), 4) for v in nose],
        "tailRoot": [-0.30, 0.52],
        "attributes": {"_NECK": "base, mid, head (poll), jaw: each joint's share of its turn", "_LEG": "leg (0 FL, 1 FR, 2 HL, 3 HR), swing, knee fold, tail"},
        "source": "Goat by Tolibjon (https://sketchfab.com/3d-models/goat-15692d6248564a19bf2514ce2344ce70), CC BY 4.0; recoated, horns drawn in, scaled, simplified",
    }
    return P, Nn, U, NK, LG, I3, rgb, extras


def preview(P, N, U, NK, LG, I, rgb, out: Path) -> None:
    """side, top and front splats of the goat: its coat, and its weights as colours (lab use)"""
    from PIL import Image

    out.mkdir(parents=True, exist_ok=True)
    col = rgb[np.clip((U[:, 1] * (TEX - 1)).round().astype(int), 0, TEX - 1), np.clip((U[:, 0] * (TEX - 1)).round().astype(int), 0, TEX - 1)]
    sh = np.clip(0.35 + 0.65 * (N @ np.array([0.3, 0.8, 0.5]) / np.linalg.norm([0.3, 0.8, 0.5])), 0.15, 1)
    wcol = np.c_[NK[:, 0] * 0.3 + NK[:, 2] * 0.7, NK[:, 1], NK[:, 3] + LG[:, 3]] * 255
    lcol = np.c_[LG[:, 1] * 255, LG[:, 2] * 255, (LG[:, 0] / 3) * 255]

    def view(a, b, c, colors, name, S=700):
        lo, hi = P.min(0), P.max(0)
        sc = (S - 20) / max(hi - lo)
        X = ((P[:, a] - lo[a]) * sc + 10).astype(int)
        Y = (S - 10 - (P[:, b] - lo[b]) * sc).astype(int)
        img = np.full((S, S, 3), 255, np.uint8)
        for i in np.argsort(P[:, c]):
            img[max(0, Y[i] - 1):Y[i] + 2, max(0, X[i] - 1):X[i] + 2] = colors[i]
        return Image.fromarray(img)

    lit = np.clip(col * sh[:, None], 0, 255).astype(np.uint8)
    tiles = [view(0, 1, 2, lit, "side"), view(0, 1, 2, wcol.astype(np.uint8), "w"), view(0, 1, 2, lcol.astype(np.uint8), "l"),
             view(0, 2, 1, lit, "top"), view(2, 1, 0, lit, "front")]
    sheet = Image.new("RGB", (700 * len(tiles), 700), "white")
    for i, t in enumerate(tiles):
        sheet.paste(t, (700 * i, 0))
    sheet.save(out / "goat-preview.png")
    Image.fromarray(rgb).save(out / "goat-coat.png")


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--src", type=Path, default=SRC, help="the downloaded model.glb (a worktree: the main checkout's)")
    p.add_argument("--out", type=Path, default=OUT)
    p.add_argument("--preview", type=Path, default=None, help="a folder for side, top and front splats (lab)")
    a = p.parse_args(argv)
    P, N, U, NK, LG, I, rgb, extras = build(a.src)
    glb = write(P, N, U, NK, LG, I, rgb, extras)
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_bytes(glb)
    print("WROTE", a.out, len(glb), "bytes;", extras["triangles"], "triangles (file", extras["file_triangles"], "),", extras["vertices"],
          "vertices; withers", extras["withers_m"], "m; nose to tail", extras["length_m"], "m; height with horns", extras["height_m"], "m; texture", TEX)
    print("hooves", extras["hooves"], "nose", extras["nose"])
    if a.preview:
        preview(P, N, U, NK, LG, I, rgb, a.preview)
    return 0


if __name__ == "__main__":
    sys.exit(main())
