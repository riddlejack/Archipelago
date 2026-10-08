"""The Abisko island's sled dogs as one skinned glTF: an Alaskan husky made from a CC BY wolf.

    pipeline/.venv/bin/python -m pipeline.abisko_dogs [--debug <folder>]

Reads   pipeline/terrain_cache/source/sketchfab/grey-wolf-rebuilt/gltf/   ("Grey Wolf Rebuilt" by kenchoo, CC BY 4.0;
        scene.gltf, scene.bin and its 2K textures; a downloaded file, read here as data only)
Writes  site/public/_islands/abisko/husky.bin   a binary glTF (named .bin so the folder's ignore rule keeps it out of
                                                git; about 3 MB): the mesh, its skeleton and two WebP textures

What it does:
1. The wolf's bind pose (its inverse bind matrices, not its nodes' rest pose, which is an animation frame) is
   turned into the island's dog frame: x forward, y up, z to the dog's right, metres, the origin on the ground
   under the middle of the back (the team's "station", as dogs-rig.ts has it).
2. It is leaned to an Alaskan husky (his team of 24 March 2025): narrower through the chest and the muzzle, the
   waist tucked, longer in the leg, a lighter brush of a tail, the head a shade smaller; then scaled to 0.58 m
   at the withers. The lean is one smooth field over space applied to the skin and the joints alike, so the
   wolf's weights still hold; the normals go through the field's Jacobian.
3. The skeleton is kept whole but for the rig's helpers (its pole targets and IK controls). Every joint's bind
   frame is the identity rotation at its place, so a pose is written as rotations in the dog's own axes. The
   paws, which the wolf hung on IK controls, become the ends of the leg chains. A jaw is added at the hinge and
   the lower lip, chin and mouth floor weighted to it, so the mouth opens at a run and to howl; a tongue is
   added on its own bone.
4. The coat. The wolf's painted fur keeps its strands and its dark nose, pads and lips; its colour is thrown
   away. Three fields are painted from the body's shape and baked per texel into a mask texture (each texel's
   place and normal carried over its triangle): how far toward the underside (belly, chest, throat, muzzle, the
   insides of the legs), the tan points (lower legs, cheeks, brows), and the husky's face mask (the goggles
   and the stripe up the forehead that the white of the face leaves). Per vertex (COLOR_0): the share the chest
   takes of breathing, and the lips' folds that stretch across the mouth when the jaw drops. The shader (site/src/islands/abisko/dogs-husky.ts) mixes each dog's
   coat from these, so eight coats share one texture.
   The texture (RGBA, WebP): R the fur's fine light and dark (the strands), G the painted coat's broad light
   and dark (the wolf's saddle: darker along the back), B the bare dark skin (nose, pads, lips, eye rims), A
   the part (0 fur, 0.5 mouth and tongue, 1 iris).
   The normal map is the wolf's own (fur strands), re-encoded. The front legs get a wrist (the wolf's forearm
   bone ran from elbow to pastern, so a galloping fore leg could not fold).
5. Triangles are ordered with the trunk and neck first (extras.trunkTriangles).
6. The harness (mesh "harness"): an X-back of webbing with a thickness, laid over the bind pose by rays from the
   trunk's axis and skinned as the skin under it (harness()): the padded neck loop, the breastbone strap, the side
   straps, the two top straps crossing over the back to the tug loop, and a collar. COLOR_0 r is the kind
   (webbing, pad, collar, loop), g the chest's breath; uv is across the band (0..1 on its face) and along it in
   metres. extras.tugLoop and collarRing are where the tug and neck lines clip on, on the bones named.
7. The far body (mesh "husky-far", decimate()): the skin clustered on a 16 mm grid, a sixth of the triangles,
   drawn where a device pixel covers 8 mm or more of the team.

    --out <file>   write somewhere else (a worktree's scratch copy)
"""
from __future__ import annotations

import io
import json
import struct
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "pipeline/terrain_cache/source/sketchfab/grey-wolf-rebuilt/gltf"
OUT = ROOT / "site/public/_islands/abisko/husky.bin"
WITHERS = 0.58
# the far body's grid (pipeline: decimate): the team is drawn with it when the eye is far enough off that a cell
# is a couple of device pixels (dogs.ts FAR)
FAR_CELL = 0.016

CT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def load():
    g = json.loads((SRC / "scene.gltf").read_text())
    blob = (SRC / "scene.bin").read_bytes()

    def acc(i):
        a = g["accessors"][i]
        bv = g["bufferViews"][a["bufferView"]]
        off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        n = NC[a["type"]]
        dt = np.dtype(CT[a["componentType"]])
        stride = bv.get("byteStride", n * dt.itemsize)
        raw = np.frombuffer(blob, dtype=np.uint8, count=stride * (a["count"] - 1) + n * dt.itemsize, offset=off)
        rows = np.lib.stride_tricks.as_strided(raw, shape=(a["count"], n * dt.itemsize), strides=(stride, 1))
        return rows.copy().view(dt).reshape(a["count"], n)

    prim = g["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    ibm = acc(g["skins"][0]["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
    names = [g["nodes"][j]["name"].rsplit("_", 1)[0] for j in g["skins"][0]["joints"]]
    return {
        "P": acc(at["POSITION"]).astype(np.float64),
        "N": acc(at["NORMAL"]).astype(np.float64),
        "UV": acc(at["TEXCOORD_0"]).astype(np.float64),
        "J": acc(at["JOINTS_0"]).astype(np.int64),
        "W": acc(at["WEIGHTS_0"]).astype(np.float64),
        "I": acc(prim["indices"]).reshape(-1, 3).astype(np.int64),
        "joints": {nm: np.linalg.inv(ibm[k])[:3, 3] for k, nm in enumerate(names)},
        "names": names,
    }


# the wolf's frame (nose to +z, its left to +x) to the dog's (x forward, z to its right)
def to_dog(v):
    v = np.asarray(v, dtype=np.float64)
    return np.stack([v[..., 2], v[..., 1], -v[..., 0]], axis=-1)


# ---- the skeleton kept: name, parent ----
SPINE = ["Back", "Torso", "Torso2", "Torso3"]
NECK = ["Neck1", "Neck2"]
HEAD = ["Neck3", "Head", "Jaw", "Tongue"] + [f"Ear{k}.{s}" for s in "LR" for k in range(1, 5)]
TAIL = [f"Tail{k}" for k in range(1, 9)]
SKELETON: list[tuple[str, str | None]] = [("Root", None), ("Back", "Root"), ("Torso", "Back"), ("Torso2", "Torso"),
                                          ("Torso3", "Torso2"), ("Neck1", "Torso3"), ("Neck2", "Neck1"), ("Neck3", "Neck2"),
                                          ("Head", "Neck3"), ("Jaw", "Head"), ("Tongue", "Jaw")]
for s in "LR":
    SKELETON += [(f"Ear1.{s}", "Head"), (f"Ear2.{s}", f"Ear1.{s}"), (f"Ear3.{s}", f"Ear2.{s}"), (f"Ear4.{s}", f"Ear3.{s}")]
for s in "LR":
    SKELETON += [(f"FrontShoulder.{s}", "Torso3"), (f"FrontUpperLeg.{s}", f"FrontShoulder.{s}"),
                 (f"FrontLowerLeg.{s}", f"FrontUpperLeg.{s}"), (f"Wrist.{s}", f"FrontLowerLeg.{s}"), (f"IKFrontLeg.{s}", f"Wrist.{s}"),
                 (f"FF.{s}", f"IKFrontLeg.{s}")]
for s in "LR":
    SKELETON += [(f"BackShoulder.{s}", "Back"), (f"BackLeg.{s}", f"BackShoulder.{s}"), (f"BackUpperLeg.{s}", f"BackLeg.{s}"),
                 (f"BackLowerLeg.{s}", f"BackUpperLeg.{s}"), (f"IKBackLeg.{s}", f"BackLowerLeg.{s}"), (f"FFB.{s}", f"IKBackLeg.{s}")]
SKELETON += [("Tail1", "Back")] + [(f"Tail{k}", f"Tail{k - 1}") for k in range(2, 9)]
NAMES = [n for n, _ in SKELETON]

# ---- landmarks of the wolf, dog frame, its own units (before the lean) ----
JAW_HINGE = np.array([2.12, 1.99, 0.0])
LIP_CORNER = np.array([2.283, 1.967])
LIP_SLOPE = -0.233  # the parting of the lips falls this much a unit forward
YC = 1.62  # the trunk's middle, height


def ramp(x, a, b):
    return np.clip((x - a) / (b - a), 0.0, 1.0)


def smooth(x, a, b):
    t = ramp(x, a, b)
    return t * t * (3 - 2 * t)


def tail_axis(jp):
    pts = np.array([jp[n] for n in TAIL])
    tip = pts[-1] + (pts[-1] - pts[-2]) * 1.4
    return np.vstack([pts, tip])


def closest_on(poly, p):
    best = np.full(p.shape, np.nan)
    bd = np.full(len(p), np.inf)
    for a, b in zip(poly[:-1], poly[1:]):
        ab = b - a
        t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
        q = a + t[:, None] * ab
        d = np.linalg.norm(p - q, axis=1)
        m = d < bd
        bd[m] = d[m]
        best[m] = q[m]
    return best


def lean(p, wh, wt, ws, jp):
    """The wolf to a husky: one field over space; wh, wt, ws are how much a point belongs to the head, tail, trunk."""
    p = p.copy()
    # a lighter brush: the tail's hair drawn in toward its bones
    c = closest_on(tail_axis(jp), p)
    p += wt[:, None] * (c - p) * 0.3
    # the head a shade smaller, about the skull's joint; less narrowed than the body; the muzzle finer
    hj = jp["Head"]
    p[:, 2] *= 1 + wh * 0.1
    p[:, 2] *= 1 - wh * 0.13 * smooth(p[:, 0], 2.15, 2.6)
    p[:, 1] -= wh * 0.03 * smooth(p[:, 0], 2.2, 2.65) * (p[:, 1] > 2.05)
    p = hj + (p - hj) * (1 - wh * 0.05)[:, None]
    # the waist tucked up and the chest a little less deep (the belly rises toward the trunk's middle)
    k = 1 - 0.15 * smooth(p[:, 0], -0.95, -0.35) * (1 - smooth(p[:, 0], 0.35, 0.95)) - 0.05
    below = p[:, 1] < YC
    p[:, 1] += np.where(below, ws * (YC - p[:, 1]) * (1 - k), 0)
    # narrower all through
    p[:, 2] *= 0.86
    # longer in the leg: the band between pastern and elbow stretched
    p[:, 1] += 0.16 * ramp(p[:, 1], 0.3, 1.15)
    return p


def regions(J, W, names):
    idx = {n: k for k, n in enumerate(names)}

    def share(group):
        m = np.zeros(len(J))
        for n in group:
            if n in idx:
                m += (W * (J == idx[n])).sum(1)
        return m

    return share(HEAD), share(TAIL), share(SPINE + ["FrontShoulder.L", "FrontShoulder.R", "BackShoulder.L", "BackShoulder.R"])


def main():
    global OUT
    debug = Path(sys.argv[sys.argv.index("--debug") + 1]) if "--debug" in sys.argv else None
    if "--out" in sys.argv:
        OUT = Path(sys.argv[sys.argv.index("--out") + 1]).resolve()
    w = load()
    P = to_dog(w["P"])
    N = to_dog(w["N"])
    UV, J, W, I = w["UV"], w["J"], w["W"], w["I"]
    names = w["names"]
    jp0 = {n: to_dog(v) for n, v in w["joints"].items()}
    jp0["Jaw"] = JAW_HINGE.copy()

    # ---- weights onto the kept skeleton ----
    keep = {n: k for k, n in enumerate(NAMES)}
    jpos = np.array([jp0.get(n, np.zeros(3)) for n in names])
    inf = [dict() for _ in range(len(P))]
    for v in range(len(P)):
        for j, wt in zip(J[v], W[v]):
            if wt <= 0:
                continue
            n = names[j]
            if n not in keep:
                # a helper's share goes to the nearest kept joint
                cand = [k for k, m in enumerate(names) if m in keep and m != "Root"]
                n = names[cand[int(np.argmin(np.linalg.norm(jpos[cand] - P[v], axis=1)))]]
            inf[v][n] = inf[v].get(n, 0) + wt

    # the jaw: the lower lip, the chin and the floor of the mouth, fading out behind the corner of the mouth
    line = LIP_CORNER[1] + LIP_SLOPE * (P[:, 0] - LIP_CORNER[0])
    jaw = (P[:, 1] < line) * smooth(P[:, 0], 1.98, 2.27) * (1 - smooth(P[:, 1], line - 0.0, line + 0.02))
    for v in np.nonzero(jaw > 0)[0]:
        h = inf[v].get("Head", 0) + inf[v].get("Neck3", 0) * 0.5
        if h <= 0:
            continue
        take = h * jaw[v]
        tot = inf[v].get("Head", 0)
        if tot >= take:
            inf[v]["Head"] = tot - take
        else:
            inf[v]["Head"] = 0
            inf[v]["Neck3"] -= take - tot
        inf[v]["Jaw"] = inf[v].get("Jaw", 0) + take

    # the carpus: the wolf's forearm bone runs from the elbow to the pastern, so a galloping fore leg could not
    # fold at the wrist; a wrist joint goes in three quarters of the way down, and the skin below it moves to it
    for sd in "LR":
        e, f = jp0[f"FrontLowerLeg.{sd}"], jp0[f"IKFrontLeg.{sd}"]
        wpt = e + (f - e) * 0.75
        jp0[f"Wrist.{sd}"] = wpt
        ax = (f - e) / np.linalg.norm(f - e)
        L = np.linalg.norm(f - e)
        for v in range(len(P)):
            fl = inf[v].get(f"FrontLowerLeg.{sd}", 0)
            if fl <= 0:
                continue
            t = ((P[v] - e) @ ax) / L
            mv = fl * smooth(np.array(t), 0.68, 0.8)
            if mv > 0:
                inf[v][f"FrontLowerLeg.{sd}"] = fl - mv
                inf[v][f"Wrist.{sd}"] = inf[v].get(f"Wrist.{sd}", 0) + mv
    J2 = np.zeros((len(P), 4), np.int64)
    W2 = np.zeros((len(P), 4))
    for v, d in enumerate(inf):
        top = sorted(d.items(), key=lambda kv: -kv[1])[:4]
        s = sum(x for _, x in top)
        for k, (n, x) in enumerate(top):
            J2[v, k] = keep[n]
            W2[v, k] = x / s
    wh, wt, ws = regions(J2, W2, NAMES)

    # ---- the lean, with its Jacobian for the normals ----
    P1 = lean(P, wh, wt, ws, jp0)
    eps = 1e-3
    Jac = np.zeros((len(P), 3, 3))
    for a in range(3):
        d = np.zeros(3)
        d[a] = eps
        Jac[:, :, a] = (lean(P + d, wh, wt, ws, jp0) - lean(P - d, wh, wt, ws, jp0)) / (2 * eps)
    N1 = np.einsum("vji,vj->vi", np.linalg.inv(Jac), N)
    N1 /= np.linalg.norm(N1, axis=1, keepdims=True)
    jn = [n for n in NAMES if n in jp0]
    jarr = np.array([jp0[n] for n in jn])
    onehot = lambda grp: np.array([1.0 if n in grp else 0.0 for n in jn])
    J1 = lean(jarr, onehot(HEAD), onehot(TAIL), onehot(SPINE), jp0)
    jp1 = dict(zip(jn, J1))

    # ---- scale to the withers, origin under the middle of the back ----
    near = (np.abs(P1[:, 0] - jp1["Torso3"][0]) < 0.12) & (np.abs(P1[:, 2]) < 0.08)
    ground = P1[:, 1].min()
    s = WITHERS / (P1[near, 1].max() - ground)
    station = (jp1["BackLeg.L"][0] + jp1["FrontUpperLeg.L"][0]) / 2
    off = np.array([station, ground, 0.0])
    P2 = (P1 - off) * s
    jp2 = {n: (v - off) * s for n, v in jp1.items()}
    jp2["Root"] = np.zeros(3)
    jp2["Tongue"] = jp2["Jaw"] + (np.array([2.36, 1.93, 0.0]) - JAW_HINGE) * s
    print(f"scale {s:.4f}; length nose to rump {P2[:, 0].max() - P2[:, 0].min():.3f} m; width {np.ptp(P2[:, 2]):.3f} m")
    for n in ["Back", "Torso3", "Head", "Jaw", "BackLeg.L", "BackUpperLeg.L", "BackLowerLeg.L", "IKBackLeg.L", "FFB.L",
              "FrontUpperLeg.L", "FrontLowerLeg.L", "Wrist.L", "IKFrontLeg.L", "FF.L", "Tail1", "Tail8"]:
        print(f"  {n:16s} {np.round(jp2[n], 4).tolist()}")

    # ---- the tongue: a flat lobe lying on the floor of the mouth, on its own bone ----
    TP, TN, TUV, TJ, TW, TI = tongue(jp2, keep)
    base = len(P2)
    P2 = np.vstack([P2, TP])
    N1 = np.vstack([N1, TN])
    UV = np.vstack([UV, TUV])
    J2 = np.vstack([J2, TJ])
    W2 = np.vstack([W2, TW])
    I = np.vstack([I, TI + base])
    part_tongue = np.zeros(len(P2))
    part_tongue[base:] = 1

    # ---- the coat's fields ----
    S = shares(J2, W2, keep)
    per_vertex = coat_fields(P2, N1, jp2, S)
    # the mouth: the folds of the lips that stretch across the opening when the jaw drops, dark like the lips
    P0 = np.vstack([P, np.zeros((len(P2) - len(P), 3))])
    line0 = LIP_CORNER[1] + LIP_SLOPE * (P0[:, 0] - LIP_CORNER[0])
    mouth = np.exp(-(((P0[:, 1] - line0) / 0.02) ** 2)) * smooth(P0[:, 0], 2.17, 2.27)
    mouth[base:] = 0
    col = np.stack([per_vertex[:, 3], mouth, np.zeros(len(P2)), np.ones(len(P2))], 1)
    # the masks per texel: the vertex's place, normal and shares carried over each triangle in the texture
    MS = 1024
    fur = part_tongue == 0
    tri_fur = fur[I].all(1)
    vals = np.concatenate([P2, N1, S], 1)
    tex, hit = raster(UV, I[tri_fur], vals, MS)
    flat = tex.reshape(-1, vals.shape[1])
    n = flat[:, 3:6] / np.maximum(np.linalg.norm(flat[:, 3:6], axis=1, keepdims=True), 1e-6)
    m = coat_fields(flat[:, :3], n, jp2, flat[:, 6:]).reshape(MS, MS, 4)
    masks = np.concatenate([m[..., :3], np.ones((MS, MS, 1), np.float32)], 2)
    bm = io.BytesIO()
    Image.fromarray((masks * 255 + 0.5).astype(np.uint8), "RGBA").save(bm, "WEBP", quality=90, method=6, exact=True)
    mask_png = bm.getvalue()
    print(f"mask texture {len(mask_png) / 1e6:.2f} MB, {hit.mean() * 100:.0f}% of texels on the skin")

    # ---- trunk first ----
    tri_c = P2[I].mean(1)
    nk = np.zeros(len(P2))
    for n in NECK + SPINE + ["Neck3", "FrontShoulder.L", "FrontShoulder.R", "FrontUpperLeg.L", "FrontUpperLeg.R",
                             "BackShoulder.L", "BackShoulder.R", "BackLeg.L", "BackLeg.R"]:
        nk += (W2 * (J2 == keep[n])).sum(1)
    tri_w = nk[I].min(1)
    trunk = (tri_w > 0.3) & (tri_c[:, 1] > 0.2)
    order = np.concatenate([np.nonzero(trunk)[0], np.nonzero(~trunk)[0]])
    I = I[order]
    trunk_n = int(trunk.sum())
    print(f"vertices {len(P2)}, triangles {len(I)}, trunk first {trunk_n}")

    hx, hy = jp2["Head"][0], jp2["Head"][1]
    fx, fy, fz = flat[:, 0] - hx, flat[:, 1] - hy, np.abs(flat[:, 2])
    eyes = ((np.abs(fx - 0.07) < 0.035) & (np.abs(fy - 0.012) < 0.028) & (fz > 0.01) & hit.reshape(-1)).reshape(MS, MS)
    furred = (flat[:, 7] > 0.25).reshape(MS, MS) & hit
    coat_png, normal_png = textures(eyes, furred)
    hmesh, clips = harness(P2, N1, J2, W2, I, jp2, col[:, 0])
    far = decimate(P2, N1, UV, J2, W2, col, I, FAR_CELL)
    write_glb(P2, N1, UV, J2, W2, col, I, jp2, [coat_png, normal_png, mask_png], {"trunkTriangles": trunk_n, "withers": WITHERS, **clips}, hmesh, far)

    if debug:
        debug.mkdir(parents=True, exist_ok=True)
        np.savez(debug / "husky.npz", P=P2, N=N1, UV=UV, J=J2, W=W2, I=I, col=col, masks=masks,
                 joints=np.array([jp2[n] for n in NAMES]), P0=to_dog(w["P"]))
        (debug / "names.json").write_text(json.dumps(NAMES))


def tongue(jp, keep):
    """A tongue: a lobe 9 cm long lying in the mouth from the floor's back to just behind the lower incisors."""
    t0 = jp["Tongue"]
    rows = []
    L, Wd, T = 0.085, 0.034, 0.009
    nu, nv = 9, 7
    pos, nrm, uv = [], [], []
    for i in range(nu + 1):
        a = i / nu
        x = t0[0] - 0.035 + L * a
        half = Wd / 2 * (0.75 + 0.25 * np.sin(np.pi * min(1, a * 1.3))) * (1 - 0.6 * max(0, a - 0.8) / 0.2)
        for k in range(nv):
            th = 2 * np.pi * k / nv
            pos.append([x, t0[1] + T / 2 * np.sin(th) - 0.004 * a, t0[2] + half * np.cos(th)])
            nrm.append([0, np.sin(th), np.cos(th)])
            uv.append([0.47, 0.975])
        rows.append(i)
    idx = []
    for i in range(nu):
        for k in range(nv):
            a, b = i * nv + k, i * nv + (k + 1) % nv
            idx += [[a, a + nv, b], [b, a + nv, b + nv]]
    # caps
    n0 = len(pos)
    pos.append([t0[0] - 0.035, t0[1], t0[2]]); nrm.append([-1, 0, 0]); uv.append([0.47, 0.975])
    pos.append([t0[0] - 0.035 + L + 0.004, t0[1] - 0.004, t0[2]]); nrm.append([1, 0, 0]); uv.append([0.47, 0.975])
    for k in range(nv):
        idx.append([n0, k, (k + 1) % nv])
        idx.append([n0 + 1, nu * nv + (k + 1) % nv, nu * nv + k])
    P = np.array(pos)
    Jt = np.zeros((len(P), 4), np.int64)
    Wt = np.zeros((len(P), 4))
    Jt[:, 0] = keep["Tongue"]
    Wt[:, 0] = 1
    return P, np.array(nrm, float), np.array(uv), Jt, Wt, np.array(idx)


def shares(J, W, keep):
    """How much each vertex hangs on the head, the ears, the tail, the legs and the jaw."""
    def share(names):
        m = np.zeros(len(J))
        for n in names:
            m += (W * (J == keep[n])).sum(1)
        return m

    ears = [f"Ear{k}.{s}" for s in "LR" for k in range(1, 5)]
    return np.stack([share(["Head", "Jaw", "Neck3"] + ears), share(ears), share(TAIL),
                     share([n for n in NAMES if any(t in n for t in ("Upper", "Lower", "IK", "FF", "BackLeg", "Wrist"))]),
                     share(["Jaw", "Tongue"])], 1)


def coat_fields(P, N, jp, S):
    """0..1 at each point: toward the underside's white, the tan points, the face mask's white, the breath."""
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    ny = N[:, 1]
    head, ear, tail, legs, jaw = S.T
    # the trunk: how far down its side a point is, 0 on the topline .. 1 on the underline
    top = np.interp(x, [-0.45, -0.25, 0.0, 0.2, 0.3], [0.52, 0.565, 0.57, 0.58, 0.6])
    bot = np.interp(x, [-0.45, -0.25, -0.05, 0.12, 0.25, 0.32], [0.42, 0.36, 0.34, 0.31, 0.31, 0.36])
    down = np.clip((top - y) / np.maximum(top - bot, 0.05), 0, 1.3)
    # the white of the underside comes up the lower flank, highest behind the elbow and at the flank's fold
    under = np.clip(smooth(down, 0.45, 1.0) * 0.9 + np.clip(-ny, 0, 1) * 0.35, 0, 1)
    # chest and throat: the front of the chest and the underside of the neck, white on most of his dogs
    chest = smooth(x, 0.17, 0.3) * (1 - smooth(y, 0.46, 0.6)) * np.clip(0.5 - ny * 0.3 + np.abs(N[:, 0]) * 0.3, 0, 1)
    throat = smooth(x, 0.25, 0.42) * np.clip(-ny * 0.9 + 0.3, 0, 1)
    under = np.maximum(under, np.maximum(chest, throat) * 0.95)
    # legs: the insides and the lower legs; socks from the pastern down
    inside = np.clip(-np.sign(z) * N[:, 2] * 0.8, 0, 1)
    leg_u = np.clip(0.15 + inside * 0.45 + (1 - smooth(y, 0.05, 0.3)) * 0.7 + np.clip(-ny, 0, 1) * 0.3, 0, 1)
    under = leg_u * legs + under * (1 - legs)
    # the tail: its underside pale
    under = np.clip(0.15 - ny * 0.7, 0, 1) * tail + under * (1 - tail)
    # the head: the muzzle, cheeks and under the jaw pale; the crown, the stripe up the forehead and the
    # band over the eyes ("goggles") dark; the ears dark outside and pale inside
    hx, hy = jp["Head"][0], jp["Head"][1]
    fwd = x - hx
    muzzle = smooth(fwd, 0.05, 0.12)
    cheek = (1 - smooth(y, hy - 0.04, hy + 0.0)) * smooth(fwd, -0.04, 0.03)
    belowjaw = np.clip(-ny, 0, 1)
    stripe = np.exp(-(z / 0.014) ** 2) * smooth(y, hy - 0.005, hy + 0.04) * (1 - smooth(fwd, 0.09, 0.15))
    goggle = np.exp(-(((y - (hy + 0.01)) / 0.02) ** 2)) * np.exp(-(((fwd - 0.075) / 0.04) ** 2)) * smooth(np.abs(z), 0.008, 0.02)
    # the eyebrow dots: one over the inner corner of each eye (they had merged into one patch on the crown)
    brow = np.exp(-(((y - (hy + 0.025)) / 0.007) ** 2) - (((fwd - 0.068) / 0.012) ** 2) - (((np.abs(z) - 0.027) / 0.008) ** 2))
    # the crown stays dark: only the muzzle, cheeks, the brows and under the jaw take the mask's white
    face = np.clip(0.1 + muzzle * 0.75 + cheek * 0.55 + belowjaw * 0.5 - stripe * 0.9 - goggle * 0.55 + brow * 0.5, 0, 1)
    # the ears: pale furnishings inside the cup (which opens forward as much as in toward the skull), dark outside
    face = np.where(ear > 0.3, np.clip(-np.sign(z) * N[:, 2] * 0.6 + N[:, 0] * 0.8, 0, 1) * 0.9, face) * smooth(head, 0.2, 0.5)
    under = np.clip(belowjaw * 0.9 + jaw * 0.5, 0, 1) * head + under * (1 - head)
    # tan points: the legs above the socks, the cheeks, the brows, the sides of the chest, under the tail
    pts = legs * smooth(y, 0.04, 0.12) * (1 - smooth(y, 0.3, 0.42))
    pts = pts + head * (cheek * 0.7 + brow * 0.9) * (ear < 0.3)
    pts = pts + tail * np.clip(-ny, 0, 1) * 0.6
    pts = pts + smooth(x, 0.12, 0.28) * smooth(down, 0.45, 0.8) * (1 - legs) * 0.6
    # the breath: the ribs and the belly behind them, most at the lower flank
    breath = smooth(x, -0.25, -0.05) * (1 - smooth(x, 0.2, 0.32)) * smooth(down, 0.15, 0.6) * (1 - legs) * (1 - head)
    return np.clip(np.stack([under, pts, face, breath], 1), 0, 1)


def raster(UV, I, vals, size):
    """Per texel, the per-vertex values interpolated over the triangle under it; the gutters filled outward."""
    out = np.zeros((size, size, vals.shape[1]), np.float32)
    hit = np.zeros((size, size), bool)
    T = UV[I] * size - 0.5
    T[..., 1] = (UV[I][..., 1]) * size - 0.5
    for k in range(len(I)):
        t = T[k]
        x0, y0 = np.floor(t.min(0)).astype(int)
        x1, y1 = np.ceil(t.max(0)).astype(int)
        x0, y0 = max(x0, 0), max(y0, 0)
        x1, y1 = min(x1, size - 1), min(y1, size - 1)
        if x1 < x0 or y1 < y0:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        (ax, ay), (bx, by), (cx, cy) = t
        den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-12:
            continue
        l0 = ((by - cy) * (gx - cx) + (cx - bx) * (gy - cy)) / den
        l1 = ((cy - ay) * (gx - cx) + (ax - cx) * (gy - cy)) / den
        l2 = 1 - l0 - l1
        m = (l0 >= -0.02) & (l1 >= -0.02) & (l2 >= -0.02)
        if not m.any():
            continue
        v = vals[I[k]]
        out[gy[m], gx[m]] = l0[m, None] * v[0] + l1[m, None] * v[1] + l2[m, None] * v[2]
        hit[gy[m], gx[m]] = True
    # fill the gutters from their neighbours, so mipmaps do not bleed the background into the seams
    filled = hit.copy()
    for _ in range(12):
        acc = cv2.blur(np.where(filled[..., None], out, 0), (3, 3))
        cnt = cv2.blur(filled.astype(np.float32), (3, 3))
        grow = (~filled) & (cnt > 0)
        out[grow] = acc[grow] / cnt[grow][:, None]
        filled |= grow
    return out, hit


def textures(eyes=None, furred=None):
    tex = SRC / "textures"
    base = np.asarray(Image.open(tex / "1074_baseColor.png").convert("RGB"), dtype=np.float32) / 255.0
    lin = np.where(base <= 0.04045, base / 12.92, ((base + 0.055) / 1.055) ** 2.4)
    lum = lin @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    mx, mn = base.max(2), base.min(2)
    sat = (mx - mn) / np.maximum(mx, 1e-3)
    hue = cv2.cvtColor((base * 255).astype(np.uint8), cv2.COLOR_RGB2HSV_FULL)[..., 0].astype(np.float32) * (360 / 256)
    # B: the bare dark skin (nose, pads, lips, eye rims): dark and unsaturated
    dark = np.clip((0.06 - lum) / 0.04, 0, 1) * np.clip((0.55 - sat) / 0.2, 0, 1)
    if furred is not None:
        # the wolf's ears are painted dark inside, which read as bare skin (black at night): a husky's are furred
        dark *= 1 - cv2.resize(furred.astype(np.float32), (dark.shape[1], dark.shape[0]), interpolation=cv2.INTER_LINEAR)
    dark = cv2.GaussianBlur(dark, (0, 0), 1.0)
    # A: the mouth's pink and the iris's amber
    pink = ((hue > 300) | (hue < 12)) & (sat > 0.22) & (lum > 0.08)
    iris = (hue > 15) & (hue < 45) & (sat > 0.55) & (lum > 0.05)
    if eyes is not None:
        # only in the eyes' own sockets: the wolf's tan crown has the iris's hue too (it drew a blue eye on the head)
        iris &= cv2.resize(eyes.astype(np.uint8), (iris.shape[1], iris.shape[0]), interpolation=cv2.INTER_NEAREST) > 0
    part = np.where(iris, 1.0, np.where(pink, 0.5, 0.0)).astype(np.float32)
    # R: the strands, the fur's own light and dark against its neighbourhood
    fur = np.where(part > 0, np.float32(np.median(lum)), lum)
    broad = cv2.GaussianBlur(fur, (0, 0), 10)
    fine = np.clip(np.log(np.maximum(fur, 1e-4) / np.maximum(broad, 1e-4)) / 1.4 + 0.5, 0, 1)
    # G: the broad light and dark of the painted coat, normalised over the fur
    wide = cv2.GaussianBlur(fur, (0, 0), 28)
    lo, hi = np.percentile(wide[part == 0], [3, 97])
    g = np.clip((wide - lo) / (hi - lo), 0, 1)
    rgba = np.stack([fine, g, dark, part], 2)
    im = Image.fromarray((rgba * 255 + 0.5).astype(np.uint8), "RGBA")
    b1 = io.BytesIO()
    im.save(b1, "WEBP", quality=88, method=6, exact=True)
    nrm = Image.open(tex / "1074_normal.png").convert("RGB")
    b2 = io.BytesIO()
    nrm.save(b2, "WEBP", quality=88, method=6)
    print(f"coat texture {len(b1.getvalue()) / 1e6:.2f} MB, normal {len(b2.getvalue()) / 1e6:.2f} MB")
    return b1.getvalue(), b2.getvalue()


# ---- the harness: an X-back sewn of webbing, laid over the bind pose and skinned as the skin under it ----
# His team's harnesses (abisko-20250324-005, -015): black webbing about 25 mm wide with a reflective trim, a padded
# loop round the base of the neck, a strap down the breastbone to the girth behind the elbows, a side strap from
# there up each flank to the croup, and two straps from the neck loop back over the withers that cross over the
# back (the X) and run to the croup, where everything meets at the tug loop above the root of the tail. A collar
# behind the skull carries the neck line's snap. Each strap is a band of webbing with its own thickness: a
# six-sided section (the outer face, two edges, the inner face) a few millimetres off the coat.
WEB_W, WEB_T = 0.025, 0.0026
PAD_W, PAD_T = 0.034, 0.0085
COL_W, COL_T = 0.02, 0.0035
LIFT = 0.0022
# COLOR_0.r: what a vertex is (the shader in dogs-husky.ts): webbing, the padded neck loop, the collar, the loop
K_WEB, K_PAD, K_COLLAR, K_LOOP = 0.0, 1 / 3, 2 / 3, 1.0


def ray_hits(P, I, o, d):
    """The first hit of each ray o + t d (t > 0) on the mesh: point, triangle and barycentrics, or none."""
    A = P[I[:, 0]]
    E1 = P[I[:, 1]] - A
    E2 = P[I[:, 2]] - A
    out = []
    for r in range(len(o)):
        pv = np.cross(d[r], E2)
        det = (E1 * pv).sum(1)
        ok = np.abs(det) > 1e-14
        inv = np.where(ok, 1 / np.where(ok, det, 1), 0)
        tv = o[r] - A
        u = (tv * pv).sum(1) * inv
        qv = np.cross(tv, E1)
        v = (qv @ d[r]) * inv
        t = (qv * E2).sum(1) * inv
        m = ok & (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6) & (t > 1e-5)
        if not m.any():
            out.append(None)
            continue
        k = np.nonzero(m)[0][np.argmin(t[m])]
        out.append((o[r] + d[r] * t[k], k, np.array([1 - u[k] - v[k], u[k], v[k]])))
    return out


def harness(P, N, J, W, I, jp, breath):
    """The harness and collar as one skinned mesh: positions, normals, uv (across the band 0..1 on its face, along
    it in metres), joints, weights, COLOR_0 (r the kind), indices; and where the tug and neck lines clip on."""
    nj = int(J.max()) + 1
    yc = lambda x: np.interp(x, [-0.26, -0.18, -0.06, 0.06, 0.18, 0.3], [0.48, 0.47, 0.44, 0.44, 0.45, 0.47])

    def trunk(x, th):
        return np.array([x, yc(x), 0.0]), np.array([0.0, np.cos(th), np.sin(th)])

    def ring(c, axis_deg, th):
        a = np.radians(axis_deg)
        u = np.array([-np.sin(a), np.cos(a), 0.0])
        return np.array(c, float), np.cos(th) * u + np.sin(th) * np.array([0.0, 0.0, 1.0])

    def fore(c, deg):
        a = np.radians(deg)
        return np.array(c, float), np.array([np.cos(a), np.sin(a), 0.0])

    def lay(ctrl, step=0.007, closed=False):
        """Rays through the control rays, dense; their hits smoothed along the path: points, normals, weights."""
        O = np.array([c[0] for c in ctrl])
        D = np.array([c[1] for c in ctrl])
        D /= np.linalg.norm(D, axis=1, keepdims=True)
        if closed:
            O = np.vstack([O, O[:1]])
            D = np.vstack([D, D[:1]])
        # a rough length to choose the density: the first hits of the control rays
        rough = ray_hits(P, I, O, D)
        Hc = np.array([h[0] if h else O[k] for k, h in enumerate(rough)])
        seg = np.linalg.norm(np.diff(Hc, axis=0), axis=1)
        n = max(8, int(seg.sum() / step))
        s = np.concatenate([[0], np.cumsum(seg)]) / seg.sum()
        t = np.linspace(0, 1, n + 1)
        if closed:
            t = t[:-1]
        o = np.stack([np.interp(t, s, O[:, a]) for a in range(3)], 1)
        d = np.stack([np.interp(t, s, D[:, a]) for a in range(3)], 1)
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        hits = ray_hits(P, I, o, d)
        keep = [k for k, h in enumerate(hits) if h is not None]
        if len(keep) < len(hits):
            print(f"  harness: {len(hits) - len(keep)} of {len(hits)} rays missed")
        S = np.array([hits[k][0] for k in keep])
        Nn = np.array([(N[I[hits[k][1]]] * hits[k][2][:, None]).sum(0) for k in keep])
        Wt = np.zeros((len(keep), nj + 1))
        for r, k in enumerate(keep):
            tri, bc = hits[k][1], hits[k][2]
            Wt[r, nj] = breath[I[tri]] @ bc
            for c in range(3):
                for j, w in zip(J[I[tri, c]], W[I[tri, c]]):
                    Wt[r, j] += w * bc[c]
        # webbing does not follow every facet: smooth the path, its normals and its weights over a few cm
        for _ in range(6):
            if closed:
                S = (np.roll(S, 1, 0) + 2 * S + np.roll(S, -1, 0)) / 4
                Nn = (np.roll(Nn, 1, 0) + 2 * Nn + np.roll(Nn, -1, 0)) / 4
                Wt = (np.roll(Wt, 1, 0) + 2 * Wt + np.roll(Wt, -1, 0)) / 4
            else:
                S[1:-1] = (S[:-2] + 2 * S[1:-1] + S[2:]) / 4
                Nn[1:-1] = (Nn[:-2] + 2 * Nn[1:-1] + Nn[2:]) / 4
                Wt[1:-1] = (Wt[:-2] + 2 * Wt[1:-1] + Wt[2:]) / 4
        Nn /= np.linalg.norm(Nn, axis=1, keepdims=True)
        return S, Nn, Wt

    parts = []

    def band(S, Nn, Wt, width, thick, lift, kind, closed=False):
        if closed:
            T = np.roll(S, -1, 0) - np.roll(S, 1, 0)
        else:
            T = np.gradient(S, axis=0)
        T /= np.linalg.norm(T, axis=1, keepdims=True)
        B = np.cross(Nn, T)
        B /= np.linalg.norm(B, axis=1, keepdims=True)
        Nn = np.cross(T, B)
        if np.isscalar(lift):
            lift = np.full(len(S), lift)
        lift = lift[:, None]
        inner = S + Nn * lift
        outer = S + Nn * (lift + thick)
        mid = (inner + outer) / 2
        h = width / 2
        e = thick * 0.35
        ring6 = [(outer - B * h, Nn - 0.3 * B, 0.0), (outer + B * h, Nn + 0.3 * B, 1.0), (mid + B * (h + e), B, 1.12),
                 (inner + B * h, -Nn + 0.3 * B, 1.25), (inner - B * h, -Nn - 0.3 * B, -0.25), (mid - B * (h + e), -B, -0.12)]
        n = len(S)
        along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(S, axis=0), axis=1))])
        Pv = np.stack([r[0] for r in ring6], 1).reshape(-1, 3)
        Nv = np.stack([r[1] / np.linalg.norm(r[1], axis=1, keepdims=True) for r in ring6], 1).reshape(-1, 3)
        UVv = np.stack([np.stack([np.full(n, r[2]), along], 1) for r in ring6], 1).reshape(-1, 2)
        Wv = np.repeat(Wt, 6, 0)
        tris = []
        last = n if closed else n - 1
        for i in range(last):
            i2 = (i + 1) % n
            for k in range(6):
                a, b = i * 6 + k, i * 6 + (k + 1) % 6
                c, d = i2 * 6 + k, i2 * 6 + (k + 1) % 6
                tris += [(a, b, c), (b, d, c)]
        if not closed:
            for i in (0, n - 1):
                tris += [(i * 6, i * 6 + 1, i * 6 + 4), (i * 6 + 1, i * 6 + 3, i * 6 + 4), (i * 6 + 1, i * 6 + 2, i * 6 + 3), (i * 6 + 4, i * 6 + 5, i * 6)]
        tris = np.array(tris)
        # wind every triangle outward (its face along its vertices' normals)
        fn = np.cross(Pv[tris[:, 1]] - Pv[tris[:, 0]], Pv[tris[:, 2]] - Pv[tris[:, 0]])
        flip = (fn * Nv[tris].sum(1)).sum(1) < 0
        tris[flip] = tris[flip][:, [0, 2, 1]]
        parts.append((Pv, Nv, UVv, Wv, tris, np.full(len(Pv), kind)))

    PI = np.pi
    # the padded loop round the base of the neck: its top before the withers, its bottom on the breastbone
    nl = [ring((0.29, 0.47, 0), 21, th) for th in np.linspace(0, 2 * PI, 16, endpoint=False)]
    S, Nn, Wt = lay(nl, closed=True)
    band(S, Nn, Wt, PAD_W, PAD_T, LIFT, K_PAD, closed=True)
    # the collar behind the skull
    cl = [ring((0.372, 0.505, 0), 44, th) for th in np.linspace(0, 2 * PI, 16, endpoint=False)]
    S, Nn, Wt = lay(cl, closed=True)
    band(S, Nn, Wt, COL_W, COL_T, LIFT, K_COLLAR, closed=True)
    collar_ring = S[np.argmin(S[:, 1])] + np.array([0.004, -0.012, 0])
    # the breastbone strap: from under the neck loop down between the fore legs to the girth behind the elbows
    br = [fore((0.24, 0.45, 0), -28), fore((0.22, 0.45, 0), -55), fore((0.19, 0.45, 0), -80), fore((0.13, 0.45, 0), -90), fore((0.07, 0.45, 0), -90)]
    S, Nn, Wt = lay(br)
    band(S, Nn, Wt, WEB_W, WEB_T, LIFT, K_WEB)
    for sd in (-1, 1):
        # the side strap: from the girth up behind the elbow and along the flank to the croup
        sdp = [trunk(0.07, sd * (PI - 0.05)), trunk(0.065, sd * 2.6), trunk(0.03, sd * 2.0), trunk(-0.04, sd * 1.5), trunk(-0.11, sd * 1.05), trunk(-0.16, sd * 0.78)]
        S, Nn, Wt = lay(sdp)
        band(S, Nn, Wt, WEB_W, WEB_T, LIFT + 0.0012, K_WEB)
        # the top strap: from the neck loop over the withers on this side, across the back (the X) to the
        # other side of the croup, and on to the tug loop; one strap lies over the other where they cross
        tp = [trunk(0.225, sd * 0.62), trunk(0.16, sd * 0.45), trunk(0.08, sd * 0.24), trunk(0.0, 0.0), trunk(-0.08, -sd * 0.3),
              trunk(-0.15, -sd * 0.72), trunk(-0.2, -sd * 0.4), trunk(-0.235, -sd * 0.08)]
        S, Nn, Wt = lay(tp)
        x = S[:, 0]
        lift = LIFT + 0.0026 + (WEB_T + 0.0006) * (sd > 0) * np.exp(-((x - 0.0) / 0.05) ** 2)
        band(S, Nn, Wt, WEB_W, WEB_T, lift, K_WEB)
    # the tug loop: a short loop of webbing standing up over the root of the tail, on the pelvis
    top = ray_hits(P, I, np.array([[-0.245, 0.45, 0.0]]), np.array([[0.0, 1.0, 0.0]]))[0]
    base = top[0] + np.array([0, 0.004, 0])
    R0 = 0.016
    th = np.linspace(0, 2 * PI, 24, endpoint=False)
    c = base + np.array([0, R0, 0])
    S = np.stack([c[0] + R0 * np.sin(th), c[1] - R0 * np.cos(th), np.zeros_like(th)], 1)
    Nn = np.stack([np.sin(th), -np.cos(th), np.zeros_like(th)], 1)
    Wt = np.zeros((len(S), nj + 1))
    Wt[:, NAMES.index("Back")] = 1
    band(S, Nn, Wt, 0.02, 0.003, 0.0, K_LOOP, closed=True)
    tug_loop = c + np.array([0, R0, 0])

    Pv = np.vstack([p[0] for p in parts])
    Nv = np.vstack([p[1] for p in parts])
    UVv = np.vstack([p[2] for p in parts])
    Wv = np.vstack([p[3] for p in parts])
    hbreath = Wv[:, nj]
    Wv = Wv[:, :nj]
    kind = np.concatenate([p[5] for p in parts])
    base = np.cumsum([0] + [len(p[0]) for p in parts])
    Iv = np.vstack([p[4] + base[k] for k, p in enumerate(parts)])
    order = np.argsort(-Wv, axis=1)[:, :4]
    Jv = order
    Wq = np.take_along_axis(Wv, order, 1)
    Wq /= Wq.sum(1, keepdims=True)
    col = np.stack([kind, np.clip(hbreath, 0, 1), np.zeros(len(Pv)), np.ones(len(Pv))], 1)
    print(f"harness: {len(Pv)} vertices, {len(Iv)} triangles")
    return (Pv, Nv, UVv, Jv, Wq, col, Iv), {"tugLoop": tug_loop.round(4).tolist(), "tugBone": "Back",
                                           "collarRing": collar_ring.round(4).tolist(), "collarBone": "Neck3"}


def decimate(P, N, UV, J, W, col, I, cell):
    """The far body: vertices clustered on a grid of `cell` metres (never across a seam of the texture, so a
    chart keeps its own texels), each cluster at its vertices' mean with their mean normal, weights and colour;
    triangles that collapse are dropped."""
    # the texture's charts: triangles joined by shared vertices
    parent = np.arange(len(P))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    for t in I:
        r0 = find(t[0])
        for v in t[1:]:
            r = find(v)
            if r != r0:
                parent[r] = r0
    chart = np.array([find(v) for v in range(len(P))])
    key = np.floor(P / cell).astype(np.int64)
    keys = np.stack([key[:, 0], key[:, 1], key[:, 2], chart], 1)
    uniq, cid = np.unique(keys, axis=0, return_inverse=True)
    cid = cid.reshape(-1)
    n = len(uniq)
    cnt = np.bincount(cid, minlength=n)[:, None].astype(float)
    avg = lambda A: np.stack([np.bincount(cid, A[:, k], n) for k in range(A.shape[1])], 1) / cnt
    P2, UV2, C2 = avg(P), avg(UV), avg(col)
    N2 = avg(N)
    N2 /= np.maximum(np.linalg.norm(N2, axis=1, keepdims=True), 1e-9)
    nj = int(J.max()) + 1
    Wf = np.zeros((len(P), nj))
    for k in range(4):
        Wf[np.arange(len(P)), J[:, k]] += W[:, k]
    Wc = avg(Wf)
    J2 = np.argsort(-Wc, axis=1)[:, :4]
    W2 = np.take_along_axis(Wc, J2, 1)
    W2 /= W2.sum(1, keepdims=True)
    T = cid[I]
    ok = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])
    T = T[ok]
    T = np.unique(np.sort(T, 1), axis=0, return_index=True)[1]
    T = cid[I][ok][np.sort(T)]
    print(f"far body: cell {cell * 100:.1f} cm, {n} vertices, {len(T)} triangles")
    return P2, N2, UV2, J2, W2, C2, T


def write_glb(P, N, UV, J, W, col, I, jp, images, extras, hmesh=None, far=None):
    chunks = []
    views = []
    accessors = []

    def add(data: bytes, target=None):
        off = sum(len(c) for c in chunks)
        pad = (-len(data)) % 4
        chunks.append(data + b"\0" * pad)
        v = {"buffer": 0, "byteOffset": off, "byteLength": len(data)}
        if target:
            v["target"] = target
        views.append(v)
        return len(views) - 1

    def accessor(arr, ctype, typ, normalized=False, target=34962, minmax=False):
        a = {"bufferView": add(arr.tobytes(), target), "componentType": ctype, "count": len(arr), "type": typ}
        if normalized:
            a["normalized"] = True
        if minmax:
            a["min"] = arr.min(0).tolist()
            a["max"] = arr.max(0).tolist()
        accessors.append(a)
        return len(accessors) - 1

    attrs = {
        "POSITION": accessor(P.astype(np.float32), 5126, "VEC3", minmax=True),
        "NORMAL": accessor(N.astype(np.float32), 5126, "VEC3"),
        "TEXCOORD_0": accessor(UV.astype(np.float32), 5126, "VEC2"),
        "JOINTS_0": accessor(J.astype(np.uint8), 5121, "VEC4"),
        "WEIGHTS_0": accessor(W.astype(np.float32), 5126, "VEC4"),
        "COLOR_0": accessor((col * 255 + 0.5).astype(np.uint8), 5121, "VEC4", normalized=True),
    }
    ind = accessor(I.astype(np.uint16 if len(P) < 65536 else np.uint32).reshape(-1), 5123 if len(P) < 65536 else 5125, "SCALAR", target=34963)
    # joints: identity frames at their places
    nodes = []
    for n, parent in SKELETON:
        t = jp[n] - (jp[parent] if parent else 0)
        nodes.append({"name": n, "translation": [float(v) for v in t]})
    for k, (n, parent) in enumerate(SKELETON):
        kids = [i for i, (_, p) in enumerate(SKELETON) if p == n]
        if kids:
            nodes[k]["children"] = kids
    ibm = np.zeros((len(NAMES), 4, 4), np.float32)
    for k, n in enumerate(NAMES):
        m = np.eye(4)
        m[:3, 3] = -jp[n]
        ibm[k] = m.T  # column-major
    ibm_acc = {"bufferView": add(ibm.tobytes()), "componentType": 5126, "count": len(NAMES), "type": "MAT4"}
    accessors.append(ibm_acc)
    ibm_i = len(accessors) - 1
    mesh_node = len(nodes)
    nodes.append({"name": "husky", "mesh": 0, "skin": 0})
    meshes = [{"name": "husky", "primitives": [{"attributes": attrs, "indices": ind, "material": 0}]}]
    roots = [0, mesh_node]
    if hmesh is not None:
        hP, hN, hUV, hJ, hW, hcol, hI = hmesh
        hattrs = {
            "POSITION": accessor(hP.astype(np.float32), 5126, "VEC3", minmax=True),
            "NORMAL": accessor(hN.astype(np.float32), 5126, "VEC3"),
            "TEXCOORD_0": accessor(hUV.astype(np.float32), 5126, "VEC2"),
            "JOINTS_0": accessor(hJ.astype(np.uint8), 5121, "VEC4"),
            "WEIGHTS_0": accessor(hW.astype(np.float32), 5126, "VEC4"),
            "COLOR_0": accessor((hcol * 255 + 0.5).astype(np.uint8), 5121, "VEC4", normalized=True),
        }
        hind = accessor(hI.astype(np.uint32).reshape(-1), 5125, "SCALAR", target=34963)
        meshes.append({"name": "harness", "primitives": [{"attributes": hattrs, "indices": hind, "material": 1}]})
        roots.append(len(nodes))
        nodes.append({"name": "harness", "mesh": 1, "skin": 0})
    if far is not None:
        fP, fN, fUV, fJ, fW, fcol, fI = far
        fattrs = {
            "POSITION": accessor(fP.astype(np.float32), 5126, "VEC3", minmax=True),
            "NORMAL": accessor(fN.astype(np.float32), 5126, "VEC3"),
            "TEXCOORD_0": accessor(fUV.astype(np.float32), 5126, "VEC2"),
            "JOINTS_0": accessor(fJ.astype(np.uint8), 5121, "VEC4"),
            "WEIGHTS_0": accessor(fW.astype(np.float32), 5126, "VEC4"),
            "COLOR_0": accessor((np.clip(fcol, 0, 1) * 255 + 0.5).astype(np.uint8), 5121, "VEC4", normalized=True),
        }
        find_ = accessor(fI.astype(np.uint32).reshape(-1), 5125, "SCALAR", target=34963)
        meshes.append({"name": "husky-far", "primitives": [{"attributes": fattrs, "indices": find_, "material": 0}]})
        roots.append(len(nodes))
        nodes.append({"name": "husky-far", "mesh": len(meshes) - 1, "skin": 0})
    imgs = [add(b) for b in images]
    gl = {
        "asset": {"version": "2.0", "generator": "pipeline/abisko_dogs.py",
                  "copyright": 'Based on "Grey Wolf Rebuilt" by kenchoo (CC BY 4.0), after "Grey Wolf" by all of life (CC BY 4.0)',
                  "extras": extras},
        "extensionsUsed": ["EXT_texture_webp"],
        "extensionsRequired": ["EXT_texture_webp"],
        "scene": 0,
        "scenes": [{"nodes": roots}],
        "nodes": nodes,
        "skins": [{"joints": list(range(len(NAMES))), "inverseBindMatrices": ibm_i, "skeleton": 0}],
        "meshes": meshes,
        "materials": [{"name": "coat", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0, "roughnessFactor": 0.9},
                       "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}},
                      {"name": "harness", "pbrMetallicRoughness": {"metallicFactor": 0, "roughnessFactor": 0.7}}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
        "images": [{"bufferView": v, "mimeType": "image/webp", "name": nm} for v, nm in zip(imgs, ["coat", "normal", "masks"])],
        "textures": [{"sampler": 0, "extensions": {"EXT_texture_webp": {"source": k}}} for k in range(len(imgs))],
        "accessors": accessors,
        "bufferViews": views,
    }
    blob = b"".join(chunks)
    gl["buffers"] = [{"byteLength": len(blob)}]
    js = json.dumps(gl, separators=(",", ":")).encode()
    js += b" " * ((-len(js)) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob))
    out += struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(blob), 0x004E4942) + blob
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(out)
    print(f"wrote {OUT} ({len(out) / 1e6:.2f} MB)")


if __name__ == "__main__":
    main()
