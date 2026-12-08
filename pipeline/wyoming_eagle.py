"""The Wyoming island's eagle: the bird of prey in his cover photograph, soaring over the river bend.

    pipeline/.venv/bin/python -m pipeline.wyoming_eagle [--model-only | --path-only] [--side belly|back]

His cover ("The river bend under the range", wyoming-20250808-001, his phone at 16:08 MDT on 8 August 2025) has a
large dark bird in a banked glide over the river, left of the Grand Teton: at about (972.5, 586) in the 3200 px
rendition (his full frame, IMG_2375 at 8064 x 4536, (2450, 1474)), its long axis about 31.6 px of the full frame
(12.5 px of the rendition) rising to the right at about 72 degrees. Its head and tail are not resolved against the
bright sky, as an adult bald eagle's white head and tail would not be. It is drawn as an adult bald eagle
(Haliaeetus leucocephalus), which nests and fishes along this reach of the Snake in Grand Teton National Park; the
species is a reading of a silhouette 31 px long, not a certainty, and is said so wherever it is named.

Reads   pipeline/terrain_cache/source/sketchfab/eagle-asim3d/model.glb   ("animated EAGLE" by Asim3d (Asim3d on
        Sketchfab), CC BY 4.0, https://sketchfab.com/3d-models/8fb150270adb45aa9653e857f3fa351b: a rigged bald eagle,
        3,858 triangles, one 1024 px colour map with cut-out feather edges, one clip of continuous flapping flight
        ("motion4", 8.67 s); fetched through the Sketchfab download API with the key in ~/.config/sketchfab/token, as
        the elk's and the horses' were; read here as data only)
        site/public/_islands/wyoming/bend/ (bed.bin, surface0.bin, trees.bin: the bend's ground, water and crowns)
        site/src/islands/wyoming/data/bend.json (his pose, the cut, the wind)
Writes  site/public/_islands/wyoming/eagle.bin   a binary glTF (.bin, so the folder's ignore rule keeps it out of git;
                                                 about 0.25 MB): the eagle, its skeleton and clip, its map as WebP
        site/src/islands/wyoming/data/eagle.json  the flight: one loop over the bend sampled at 5 a second, the moment
                                                 of it that is his photograph's, and the checks

THE MODEL (numpy and PIL on the glTF itself; the file's rig, inverse binds and clip are kept as they are). Kept: the
positions, normals, first UVs, joints and weights (the second to fourth UV sets are dropped). The map's cut-out edges
are drawn as a mask (alpha test at 0.5), not blended, so the feathers never sort wrongly; its texels outside the UV
islands take the nearest island's colour, so no white padding bleeds into a far mip (the eagle is a few pixels across
from the start view). The file's clip is one flapping cycle after another (1.300 s of the clip, two beats whose
strokes differ a little); the glide is a frame of it: of one cycle, the frame where the wings are spread widest with their tips a
little above the body (an eagle soars on flat wings, the hand's primaries splayed and lifted), measured here by
skinning the file at 240 frames of the cycle. The skinned glide also gives the eagle's frame in the file's (forward,
up, right: from the tail to the head, the wing tips) and its span, which eagle.ts scales to SPAN.

THE FLIGHT (MODELLED). One loop of about 153 s, in the bend's frame (east, north, up metres from the ranch gate), as
a bald eagle hunts and rides thermals over a river in a summer afternoon (Buehler 2000, "Bald Eagle", The Birds of
North America 506: they forage by gliding low over the water and by soaring; Stalmaster 1987, The Bald Eagle):
  A  THE THERMAL over the river's lower reach west of the bend's foot: 2.9 laps to the left, 15.8 m round in the air at
     11 m/s (banked 38 degrees, the turn's own: tan = v^2 / g r), climbing 1.16 m/s from 35 m over the water to 66 m,
     the circle carried down the wind of his minute (bend.json `wind`, 3.1 m/s from 291 at 10 m; 3.6 m/s at the
     thermal's height, a seventh-power profile). Its top is the cut (THE CUT).
  P  THE PEEL-OFF: rolled hard over to the left, on round and down in a dive onto the lower reach, gathering speed.
  F  low and fast up the river round the bend's foot, a bout of beats, the gravel bar on its left.
  D  up the river's middle 15 to 18 m over the water past his bluff (the start view looks across it), two short bouts.
  C  a turn over the north reach, beating up, to the west.
  B  a long glide south-west over the floodplain inside the loop, down into the thermal's foot.
The track is a periodic cubic spline in time (the thermal exactly, every quarter second; the legs a centripetal
Catmull-Rom curve through their waypoints, walked at each leg's air speed in the wind, a knot a second), so the loop has
no seam; its heading the air's (the ground's velocity less the wind's: the bird crabs into the wind), its bank the turn's
(the lift tilted to carry the acceleration across the heading against gravity less the path's own fall: tan = a_lat /
(g + a_up)), its pitch a third of the path's angle to the air. The beats: bouts of whole cycles (two beats each) at
BEAT_HZ, each starting and ending on the glide frame (no blend needed); between bouts the wings hold the glide.

THE CUT. His photograph's bird is a streak 12.5 px long and 1.5 to 2 px wide rising right at 71.6 degrees: a bird seen
nearly edge-on with its wings' line steep. A soaring turn's 38 degrees cannot make it (the planner's first cut, banked
38, drew a blob 10.6 x 8.4 px whose long axis lay at 35 degrees): the eagle is rolled over to 70 degrees, as a bird rolls
before it turns, peeling off the top of the thermal into the dive. The heading is the one at which its own skinned glide
frame, rolled so and projected through his pose (bend.json `pose`), makes the streak at its angle with the least width
(12.5 x 2.7 px at 70.6 degrees, heading 261.75: flying away from him, seen from below, --side belly; or rolled right,
seen from above, --side back); its place is on the ray through the photograph's bird at the distance where the streak
is 12.5 px long (377 m). The roll leads the turn: the bank is the turn's, plus the roll to the cut's 70 degrees eased in
and out over about a second either side. eagle.ts makes the island's clock put the eagle there at the frame Enter cuts
to the photograph.
"""
from __future__ import annotations

import io
import json
import math
import struct
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "pipeline/terrain_cache/source/sketchfab/eagle-asim3d/model.glb"
BEND = ROOT / "site/public/_islands/wyoming/bend"
BEND_JSON = ROOT / "site/src/islands/wyoming/data/bend.json"
OUT_BIN = ROOT / "site/public/_islands/wyoming/eagle.bin"
OUT_JSON = ROOT / "site/src/islands/wyoming/data/eagle.json"
SOURCE = "animated EAGLE by Asim3d (Asim3d on Sketchfab), CC BY 4.0, sketchfab 8fb150270adb45aa9653e857f3fa351b"

CT = {5126: ("<f4", 4), 5123: ("<u2", 2), 5121: ("u1", 1), 5125: ("<u4", 4), 5122: ("<i2", 2), 5120: ("i1", 1)}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}

# the bird
SPAN = 2.0          # m, an adult bald eagle's wingspan (1.8 to 2.3 m, the female the larger; Buehler 2000)
BEAT_HZ = 2.4       # beats a second in flapping flight (a 4 to 6 kg eagle of 2 m span: about 2 to 3)
V_SOAR = 11.0       # m/s air speed circling in a thermal
V_GLIDE = 12.5      # m/s air speed between thermals and low over the water

# the photograph's bird (3200 px rendition), MEASURED on his frame
PHOTO_BIRD_PX = (972.5, 586.0)
PHOTO_BIRD_LEN_PX = 12.5
PHOTO_BIRD_TILT_DEG = 71.6

# the bend's grids (pipeline/wyoming_bend.py)
W0, S0, NG = -2150.0, 1060.0, 1481
SURF_W, SURF_S = -2130.0, 1239.0
RECT = {"west": -2130.0, "east": -1430.0, "south": 1080.0, "north": 1780.0}


# ---------------------------------------------------------------------------------------------------- the glTF
def read_glb(p: Path):
    b = p.read_bytes()
    n = struct.unpack_from("<I", b, 12)[0]
    j = json.loads(b[20:20 + n])
    BIN = b[20 + n + 8:]

    def view(k: int) -> bytes:
        bv = j["bufferViews"][k]
        o = bv.get("byteOffset", 0)
        return BIN[o:o + bv["byteLength"]]

    def read(k: int) -> np.ndarray:
        a = j["accessors"][k]
        bv = j["bufferViews"][a["bufferView"]]
        dt, sz = CT[a["componentType"]]
        nc = NC[a["type"]]
        st = bv.get("byteStride", sz * nc)
        off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        if st != sz * nc:
            return np.stack([np.frombuffer(BIN, dtype=dt, count=nc, offset=off + i * st) for i in range(a["count"])])
        return np.frombuffer(BIN, dtype=dt, count=nc * a["count"], offset=off).reshape(a["count"], nc).copy()

    return j, view, read


def quat_mat(q: np.ndarray) -> np.ndarray:
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def slerp(a: np.ndarray, b: np.ndarray, f: float) -> np.ndarray:
    d = float(np.dot(a, b))
    if d < 0:
        b, d = -b, -d
    if d > 0.9995:
        r = a + (b - a) * f
        return r / np.linalg.norm(r)
    th = math.acos(d)
    return (math.sin((1 - f) * th) * a + math.sin(f * th) * b) / math.sin(th)


class Skinner:
    """the file's skin evaluated at a clip time: every node's local TRS from the clip (linear, slerp), the world
    matrices down the hierarchy, the skinned positions"""

    def __init__(self, j, read):
        self.j = j
        self.nodes = j["nodes"]
        self.parent = {c: i for i, nd in enumerate(self.nodes) for c in nd.get("children", [])}
        self.tracks: dict[tuple[int, str], tuple[np.ndarray, np.ndarray]] = {}
        an = j["animations"][0]
        for ch in an["channels"]:
            s = an["samplers"][ch["sampler"]]
            self.tracks[(ch["target"]["node"], ch["target"]["path"])] = (read(s["input"])[:, 0], read(s["output"]))
        self.duration = max(float(v[0][-1]) for v in self.tracks.values())
        mi = next(i for i, nd in enumerate(self.nodes) if "mesh" in nd)
        self.mesh_node = mi
        prim = j["meshes"][self.nodes[mi]["mesh"]]["primitives"][0]
        at = prim["attributes"]
        self.P = read(at["POSITION"]).astype(np.float64)
        self.J = read(at["JOINTS_0"]).astype(int)
        self.Wt = read(at["WEIGHTS_0"]).astype(np.float64)
        sk = j["skins"][self.nodes[mi].get("skin", 0)]
        self.joints = sk["joints"]
        self.ibm = read(sk["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)

    def local(self, i: int, t: float) -> np.ndarray:
        nd = self.nodes[i]
        if "matrix" in nd and not any((i, p) in self.tracks for p in ("translation", "rotation", "scale")):
            return np.array(nd["matrix"], dtype=np.float64).reshape(4, 4).T
        T = np.array(nd.get("translation", [0, 0, 0]), dtype=np.float64)
        R = np.array(nd.get("rotation", [0, 0, 0, 1]), dtype=np.float64)
        S = np.array(nd.get("scale", [1, 1, 1]), dtype=np.float64)
        for path in ("translation", "rotation", "scale"):
            if (i, path) not in self.tracks:
                continue
            ts, vs = self.tracks[(i, path)]
            k = int(np.clip(np.searchsorted(ts, t) - 1, 0, len(ts) - 2))
            f = float(np.clip((t - ts[k]) / max(ts[k + 1] - ts[k], 1e-9), 0, 1))
            if path == "rotation":
                R = slerp(vs[k].astype(np.float64), vs[k + 1].astype(np.float64), f)
            elif path == "translation":
                T = vs[k] * (1 - f) + vs[k + 1] * f
            else:
                S = vs[k] * (1 - f) + vs[k + 1] * f
        M = np.eye(4)
        M[:3, :3] = quat_mat(R) * S
        M[:3, 3] = T
        return M

    def world(self, t: float) -> list[np.ndarray]:
        out: dict[int, np.ndarray] = {}

        def w(i: int) -> np.ndarray:
            if i not in out:
                L = self.local(i, t)
                out[i] = (w(self.parent[i]) @ L) if i in self.parent else L
            return out[i]

        return [w(i) for i in range(len(self.nodes))]

    def skin(self, t: float) -> np.ndarray:
        Wm = self.world(t)
        M = np.stack([Wm[jn] @ self.ibm[k] for k, jn in enumerate(self.joints)])
        Ph = np.c_[self.P, np.ones(len(self.P))]
        out = np.zeros((len(self.P), 3))
        for c in range(4):
            out += self.Wt[:, c:c + 1] * np.einsum("nij,nj->ni", M[self.J[:, c]], Ph)[:, :3]
        return out


def bird_frame(sk: Skinner, t: float):
    """the skinned eagle at clip time t: forward (tail to head), right (left tip to right tip, made square to forward),
    up, the span, the tips' height over the body's plane (a share of the half span), the centre"""
    P = sk.skin(t)
    names = {i: (nd.get("name") or "") for i, nd in enumerate(sk.nodes)}
    jn = [names[j] for j in sk.joints]
    dom = sk.J[np.arange(len(P)), np.argmax(sk.Wt, 1)]
    head = P[np.isin(dom, [k for k, n in enumerate(jn) if "Head" in n])].mean(0)
    tail = P[np.isin(dom, [k for k, n in enumerate(jn) if "Tail" in n])].mean(0)
    fwd = head - tail
    fwd /= np.linalg.norm(fwd)
    body = P[np.isin(dom, [k for k, n in enumerate(jn) if any(s in n for s in ("Spine", "Pelvis", "Neck"))])]
    c = body.mean(0)
    # the wing tips: the vertices farthest from the body's axis on either side
    rel = P - c
    lat = rel - np.outer(rel @ fwd, fwd)
    d = np.linalg.norm(lat, axis=1)
    a = P[np.argmax(d)]
    side = (P - c) @ ((a - c) - ((a - c) @ fwd) * fwd)
    b = P[np.argmin(side)]
    right0 = a - b
    right0 -= (right0 @ fwd) * fwd
    span = float(np.linalg.norm(right0))
    right = right0 / span
    up = np.cross(right, fwd)
    up /= np.linalg.norm(up)
    # which tip is the right one: the bird's right is forward x up (right-handed, y up)... decided by the file's naming
    tipsH = float((((a + b) / 2 - c) @ up) / (span / 2))
    return fwd, right, up, span, tipsH, c


LEG_TUCK_DEG = -8.0  # the thighs turned about the bird's lateral axis (negative: the trailing feet up against the tail)


def tuck(sk: Skinner, node: int, tq: np.ndarray, R_: np.ndarray, right: np.ndarray) -> np.ndarray:
    """THE FEET. The file flies with its feet trailing back a hand's width under its tail; an eagle on the wing
    carries them drawn up against the tail's underside (at -25 degrees they came up over its back: the legs already
    trail almost level, so a small turn lifts the feet). Each thigh's rotation, every frame of the clip, turned
    by LEG_TUCK_DEG about the bird's lateral axis as its parent (the spine) holds it then: q' = rot(R_parent^T a) q."""
    par = sk.parent[node]
    out = R_.astype(np.float64).copy()
    th = math.radians(LEG_TUCK_DEG)
    for k, t in enumerate(tq):
        Mp = sk.world(float(t))[par][:3, :3]
        Rp = Mp / np.linalg.norm(Mp, axis=0)
        ax = Rp.T @ right
        ax /= np.linalg.norm(ax)
        dq = np.r_[ax * math.sin(th / 2), math.cos(th / 2)]
        x1, y1, z1, w1 = dq
        x2, y2, z2, w2 = out[k]
        out[k] = [w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
                  w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2, w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2]
    return out.astype(np.float32)


def model() -> dict:
    from PIL import Image, ImageDraw
    from scipy import ndimage

    j, view, read = read_glb(SRC)
    sk = Skinner(j, read)

    # ---- the clip's cycle: the shortest lag at which every moving bone's rotation comes back (the worst channel's angle
    # between the pose at t and at t + lag, averaged over the clip's moving stretch), every channel resampled at 240 a
    # second (the file's keys are uneven and differ by bone, so a lag in keys is not a lag in time). The file's cycle is
    # two wing beats, not one: the second beat's stroke is not the first's (the wing's main bone reaches 75 degrees,
    # then 82), so the cycle is the clip and a bout is an even number of beats.
    HZ_A = 240
    tt = np.arange(0.0, sk.duration, 1 / HZ_A)

    def resample(ts_: np.ndarray, vs_: np.ndarray) -> np.ndarray:
        k = np.clip(np.searchsorted(ts_, tt) - 1, 0, len(ts_) - 2)
        f = np.clip((tt - ts_[k]) / np.maximum(ts_[k + 1] - ts_[k], 1e-9), 0, 1)[:, None]
        a, b = vs_[k].astype(np.float64), vs_[k + 1].astype(np.float64)
        b[np.sum(a * b, 1) < 0] *= -1
        r = a * (1 - f) + b * f
        return r / np.linalg.norm(r, axis=1)[:, None]

    Q = np.stack([resample(*sk.tracks[key]) for key in sk.tracks
                  if key[1] == "rotation" and np.ptp(sk.tracks[key][1], axis=0).max() > 1e-6])

    def ang(a: np.ndarray, b: np.ndarray) -> np.ndarray:
        return np.degrees(2 * np.arccos(np.clip(np.abs(np.sum(a * b, -1)), 0, 1)))

    speed = np.r_[0.0, ang(Q[:, 1:], Q[:, :-1]).max(0)]
    moving = int(np.nonzero(speed > 1e-3)[0][-1])  # the file holds its last pose for its last 0.15 s
    cands = []
    for lag in range(int(0.4 * HZ_A), int(2.0 * HZ_A)):
        cands.append((float(ang(Q[:, :moving - lag], Q[:, lag:moving]).max(0).mean()), lag))
    lag = next(l for (s, l) in cands if s < 0.5)
    period = lag / HZ_A
    print(f"the cycle: {period:.3f} s of the clip (worst bone {min(cands)[0]:.3f} deg off over the clip, mean)")
    # ---- the glide: of one beat, the frame with the wings spread widest, its tips 0 to 12% of the half span above
    # the body (a soaring eagle's flat wing, the primaries lifted)
    best = None
    rows = []
    for t in np.linspace(0.0, period, 241)[:-1]:
        fwd, right, up, span, tipsH, c = bird_frame(sk, float(t))
        rows.append((float(t), span, tipsH))
    spans = np.array([r[1] for r in rows])
    for t, span, tipsH in rows:
        if 0.0 <= tipsH <= 0.12 and (best is None or span > best[1]):
            best = (t, span, tipsH)
    if best is None:
        k = int(np.argmax(spans))
        best = rows[k]
    glide_t = best[0]
    fwd, right, up, span, tipsH, centre = bird_frame(sk, glide_t)
    print(f"cycle {period:.3f} s of the clip (two beats); glide at {glide_t:.3f} s: span {span:.2f} (file units), tips {tipsH:+.3f} of the half span; max span {spans.max():.2f}")

    # ---- the new file
    out = bytearray()
    views: list[dict] = []
    accs: list[dict] = []

    def put(arr: np.ndarray, src: dict | None, target: int | None = None) -> int:
        while len(out) % 4:
            out.append(0)
        data = np.ascontiguousarray(arr).tobytes()
        v = {"buffer": 0, "byteOffset": len(out), "byteLength": len(data)}
        if target is not None:
            v["target"] = target
        out.extend(data)
        views.append(v)
        a = {k: src[k] for k in ("componentType", "type", "normalized") if src and k in src}
        a["bufferView"] = len(views) - 1
        a["count"] = int(arr.shape[0])
        if a["type"] == "VEC3" and a["componentType"] == 5126 or a["type"] == "SCALAR" and target is None:
            a["min"] = [float(x) for x in arr.min(0)]
            a["max"] = [float(x) for x in arr.max(0)]
        accs.append(a)
        return len(accs) - 1

    memo: dict[int, int] = {}

    def copy(k: int, target: int | None = None) -> int:
        if k not in memo:
            memo[k] = put(read(k), j["accessors"][k], target)
        return memo[k]

    mi = sk.mesh_node
    m = j["meshes"][j["nodes"][mi]["mesh"]]
    p = m["primitives"][0]
    at = p["attributes"]
    na = {"POSITION": copy(at["POSITION"], 34962), "NORMAL": copy(at["NORMAL"], 34962), "TEXCOORD_0": copy(at["TEXCOORD_0"], 34962),
          "JOINTS_0": copy(at["JOINTS_0"], 34962), "WEIGHTS_0": copy(at["WEIGHTS_0"], 34962)}
    idx = copy(p["indices"], 34963)
    tris = accs[idx]["count"] // 3
    meshes = [{"name": "eagle", "primitives": [{"attributes": na, "indices": idx, "material": 0}]}]
    nodes = []
    for i, nd in enumerate(j["nodes"]):
        c = {k: v for k, v in nd.items() if k not in ("mesh", "skin")}
        if i == mi:
            c["mesh"] = 0
            c["skin"] = 0
            c["name"] = "eagle"
        nodes.append(c)
    s0 = j["skins"][j["nodes"][mi].get("skin", 0)]
    skin = {"joints": s0["joints"], "inverseBindMatrices": copy(s0["inverseBindMatrices"])}
    if "skeleton" in s0:
        skin["skeleton"] = s0["skeleton"]
    # ---- the clip: one cycle (two beats), from the glide's frame to the same frame a cycle on, at 60 frames a second;
    # channels that never move are left out (the node keeps the file's rest). The seam (the cycle's last frame against
    # its first, before it is closed) is printed: the file's cycles repeat, so it is under a tenth of a degree.
    a = j["animations"][0]
    n_f = int(round(period * 60))
    tq = glide_t + np.arange(n_f + 1) * (period / n_f)
    t_in = put((tq - glide_t).astype(np.float32).reshape(-1, 1), {"componentType": 5126, "type": "SCALAR"})
    samplers, channels = [], []
    seam = 0.0
    for ch in a["channels"]:
        node, pth = ch["target"]["node"], ch["target"]["path"]
        ts_, vs_ = sk.tracks[(node, pth)]
        if np.ptp(vs_, axis=0).max() < 1e-6:
            continue
        rows_ = []
        for t in tq:
            k = int(np.clip(np.searchsorted(ts_, t) - 1, 0, len(ts_) - 2))
            f_ = float(np.clip((t - ts_[k]) / max(ts_[k + 1] - ts_[k], 1e-9), 0, 1))
            if pth == "rotation":
                rows_.append(slerp(vs_[k].astype(np.float64), vs_[k + 1].astype(np.float64), f_))
            else:
                rows_.append(vs_[k] * (1 - f_) + vs_[k + 1] * f_)
        R_ = np.array(rows_, dtype=np.float32)
        if pth == "rotation" and "Thigh" in (j["nodes"][node].get("name") or ""):
            R_ = tuck(sk, node, tq, R_, right)
        if pth == "rotation":
            seam = max(seam, float(np.degrees(2 * np.arccos(min(1.0, abs(float(R_[0] @ R_[-1])))))))
            R_[-1] = R_[0]
        else:
            R_[-1] = R_[0]
        o = put(R_, {"componentType": 5126, "type": {3: "VEC3", 4: "VEC4"}[R_.shape[1]]})
        samplers.append({"input": t_in, "output": o, "interpolation": "LINEAR"})
        channels.append({"sampler": len(samplers) - 1, "target": {"node": node, "path": pth}})
    anims = [{"name": "flap", "samplers": samplers, "channels": channels}]
    print(f"clip: one cycle, {n_f} frames, {len(channels)} channels of {len(a['channels'])}; the seam {seam:.2f} deg at most (closed)")

    # ---- the map: RGBA, the cut-out kept; texels outside the UV islands take the nearest island texel's colour
    im = Image.open(io.BytesIO(view(j["images"][j["textures"][0]["source"]]["bufferView"]))).convert("RGBA")
    S = im.size[0]
    uv = read(at["TEXCOORD_0"]).astype(np.float64)
    I = read(p["indices"]).reshape(-1, 3)
    cover = Image.new("L", (S, S), 0)
    dr = ImageDraw.Draw(cover)
    for tri in I:
        pts = [(float(uv[k, 0] * S), float(uv[k, 1] * S)) for k in tri]
        dr.polygon(pts, fill=255)
    cov = ndimage.binary_dilation(np.asarray(cover) > 0, iterations=2)
    rgba = np.asarray(im).copy()
    _, (ii, jj) = ndimage.distance_transform_edt(~cov, return_indices=True)
    rgba = rgba[ii, jj]
    buf = io.BytesIO()
    Image.fromarray(rgba, "RGBA").save(buf, "WEBP", quality=88, alpha_quality=100, method=6)
    while len(out) % 4:
        out.append(0)
    views.append({"buffer": 0, "byteOffset": len(out), "byteLength": len(buf.getvalue())})
    out.extend(buf.getvalue())
    image = {"bufferView": len(views) - 1, "mimeType": "image/webp"}
    print(f"map {S} px, {len(buf.getvalue())} bytes; {cov.mean():.2%} of it under the UV islands")

    extras = {
        "source": SOURCE, "triangles": tris, "file_clip_s": round(sk.duration, 4), "cycle_s": round(period, 4), "beats_per_cycle": 2,
        "glide_s_in_file": round(glide_t, 4), "clip": "one cycle (two wing beats) from the glide frame (its time 0) to the same a cycle on", "span_file": round(span, 4), "tips_share": round(tipsH, 4),
        # the eagle's frame in the file's (world, y up) at the glide: forward (tail to head), up, right; its centre
        "forward": [round(float(x), 5) for x in fwd], "up": [round(float(x), 5) for x in up], "right": [round(float(x), 5) for x in right],
        "centre": [round(float(x), 4) for x in centre],
    }
    doc = {
        "asset": {"version": "2.0", "generator": "pipeline/wyoming_eagle.py", "extras": extras},
        "extensionsUsed": ["EXT_texture_webp"],
        "scene": 0, "scenes": [{"nodes": j["scenes"][j.get("scene", 0)]["nodes"]}],
        "nodes": nodes, "meshes": meshes, "skins": [skin], "animations": anims,
        "materials": [{"name": "eagle", "alphaMode": "MASK", "alphaCutoff": 0.5, "doubleSided": True,
                       "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0, "roughnessFactor": 1}}],
        "textures": [{"sampler": 0, "extensions": {"EXT_texture_webp": {"source": 0}}}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
        "images": [image],
        "accessors": accs, "bufferViews": views, "buffers": [{"byteLength": 0}],
    }
    while len(out) % 4:
        out.append(0)
    doc["buffers"][0]["byteLength"] = len(out)
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    glb = b"glTF" + struct.pack("<II", 2, 12 + 8 + len(js) + 8 + len(out)) + struct.pack("<I", len(js)) + b"JSON" + js + struct.pack("<I", len(out)) + b"BIN\x00" + bytes(out)
    OUT_BIN.parent.mkdir(parents=True, exist_ok=True)
    OUT_BIN.write_bytes(glb)
    print("WROTE", OUT_BIN, len(glb), "bytes", tris, "triangles")
    return extras


# ---------------------------------------------------------------------------------------------------- the flight
def glide_points() -> np.ndarray:
    """the eagle's skinned glide frame, every vertex in its own (forward, up, right) metres at SPAN"""
    j, view, read = read_glb(SRC)
    sk = Skinner(j, read)
    ex = json.loads(OUT_BIN.read_bytes()[20:20 + struct.unpack_from("<I", OUT_BIN.read_bytes(), 12)[0]])["asset"]["extras"]
    t = float(ex["glide_s_in_file"])
    fwd, right, up, span, _, c = bird_frame(sk, t)
    return ((sk.skin(t) - c) * (SPAN / span)) @ np.stack([fwd, up, right]).T


def bearing_vec(b_deg: float) -> np.ndarray:
    b = math.radians(b_deg)
    return np.array([math.sin(b), math.cos(b)])


def camera(pose: dict):
    h, p, r = (math.radians(v) for v in pose["camera_x"][:3])
    f = pose["camera_x"][3]
    cx, cy = pose["camera_x"][4], pose["camera_x"][5]
    fwd = np.array([math.sin(h) * math.cos(p), math.cos(h) * math.cos(p), math.sin(p)])
    right = np.array([math.cos(h), -math.sin(h), 0.0])
    up = np.cross(right, fwd)
    right, up = right * math.cos(r) + up * math.sin(r), up * math.cos(r) - right * math.sin(r)
    eye = np.array([pose["east"], pose["north"], pose["eye_up_m"]])

    def project(X: np.ndarray) -> tuple[float, float]:
        d = X - eye
        z = d @ fwd
        return cx + f * (d @ right) / z, cy - f * (d @ up) / z

    def ray(px: float, py: float) -> np.ndarray:
        d = fwd + ((px - cx) / f) * right + ((cy - py) / f) * up
        return d / np.linalg.norm(d)

    return eye, fwd, right, up, f, project, ray


def wings(heading_deg: float, bank_deg: float) -> np.ndarray:
    """the right wing's direction (east, north, up) of a bird heading so, banked so (positive: right wing down)"""
    h = math.radians(heading_deg)
    b = math.radians(bank_deg)
    rgt = np.array([math.cos(h), -math.sin(h), 0.0])
    return rgt * math.cos(b) + np.array([0, 0, -1.0]) * math.sin(b)


def bird_up(heading_deg: float, bank_deg: float) -> np.ndarray:
    h = math.radians(heading_deg)
    b = math.radians(bank_deg)
    rgt = np.array([math.cos(h), -math.sin(h), 0.0])
    return np.array([0, 0, 1.0]) * math.cos(b) + rgt * math.sin(b)


def path(side: str = "belly") -> dict:
    from scipy.interpolate import CubicSpline
    from scipy import ndimage

    bend = json.loads(BEND_JSON.read_text())
    pose = bend["pose"]
    eye, cfwd, cright, cup, f, project, ray = camera(pose)
    wind10 = bend["wind"]["models"]["ecmwf_ifs"]["at_1608"]
    wind_dir = np.array(wind10["toward_enu"][:2])
    W = wind_dir * wind10["speed_ms"] * (50 / 10) ** (1 / 7)

    # ---- the ground, the water and the crowns. Both rasters are (rows east, columns north), as their json's `layout`
    # says: bed.bin 1481 x 1481 at 0.5 m, surface0.bin 530 rows x 542 columns at 1 m (its dry cells carry the bed). The
    # water's height anywhere is the nearest wet cell's (wet: the surface 1.5 cm or more over the bed, as
    # wyoming_bend.py's bar() reads it), so a point over the bank reads the river beside it, not the bank's top.
    gj = json.loads((BEND / "bed.json").read_text())
    g = np.fromfile(BEND / "bed.bin", dtype="<u2").reshape(gj["height"], gj["width"]).astype(np.float32) * float(gj["step_m"]) + float(gj["min_m"])
    sj = json.loads((BEND / "surface0.json").read_text())
    surf = np.fromfile(BEND / "surface0.bin", dtype="<u2").reshape(sj["height"], sj["width"]).astype(np.float32) * float(sj["step_m"]) + float(sj["min_m"])
    assert (gj["rect_en_m"]["west"], gj["rect_en_m"]["south"]) == (W0, S0) and (sj["rect_en_m"]["west"], sj["rect_en_m"]["south"]) == (SURF_W, SURF_S)
    trees = np.fromfile(BEND / "trees.bin", dtype="<f4").reshape(-1, 13)

    def ground(e: float, n: float) -> float:
        a = int(np.clip(round((e - W0) * 2), 0, g.shape[0] - 1))
        c = int(np.clip(round((n - S0) * 2), 0, g.shape[1] - 1))
        return float(g[a, c])

    jj, ii = np.meshgrid(np.arange(surf.shape[0]), np.arange(surf.shape[1]), indexing="ij")
    bed_on_surf = g[np.clip(((SURF_W + jj) - W0) * 2, 0, g.shape[0] - 1).astype(int), np.clip(((SURF_S + ii) - S0) * 2, 0, g.shape[1] - 1).astype(int)]
    wet = (surf - bed_on_surf) > 0.015
    _, (wj, wi) = ndimage.distance_transform_edt(~wet, return_indices=True)
    wet_dist = ndimage.distance_transform_edt(~wet)

    def water(e: float, n: float) -> float:
        a = int(np.clip(round(e - SURF_W), 0, surf.shape[0] - 1))
        c = int(np.clip(round(n - SURF_S), 0, surf.shape[1] - 1))
        return float(surf[wj[a, c], wi[a, c]])

    def from_water(e: float, n: float) -> float:
        a = int(np.clip(round(e - SURF_W), 0, surf.shape[0] - 1))
        c = int(np.clip(round(n - SURF_S), 0, surf.shape[1] - 1))
        return float(wet_dist[a, c])

    def top_under(e: float, n: float, r: float) -> float:
        """the highest of the ground and the crowns' tops within r metres (a crown counts out to its own radius)"""
        hi = max(ground(e + de, n + dn) for de in (-r, 0, r) for dn in (-r, 0, r))
        d = np.hypot(trees[:, 0] - e, trees[:, 1] - n)
        near = trees[d < r + trees[:, 4]]
        if len(near):
            hi = max(hi, float((near[:, 2] + near[:, 3]).max()))
        return hi

    # ---- THE CUT: the photograph's bird. Its streak in his frame (12.5 px long, 1.5 to 2 px wide, rising right at 71.6
    # degrees) is a bird seen nearly edge-on, its wings' line steep: an eagle rolled hard over, about 70 degrees, as it
    # peels off the top of a thermal into a dive (the roll comes first; the turn and the dive follow it). The heading is
    # the one at which the eagle's own skinned glide, rolled so and projected through his pose, makes the photograph's
    # streak: its long axis at the streak's angle and its width the least; the distance the one at which that streak is
    # 12.5 px long. --side: seen from below, its belly, rolled left (the default); or its back, rolled right.
    BANK_CUT = -70.0 if side == "belly" else 70.0
    loc = glide_points()
    d_ray = ray(*PHOTO_BIRD_PX)

    def frame_of(h: float, b: float, p: float = 0.0):
        h, b, p = (math.radians(v) for v in (h, b, p))
        F_ = np.array([math.sin(h) * math.cos(p), math.cos(h) * math.cos(p), math.sin(p)])
        R0 = np.array([math.cos(h), -math.sin(h), 0.0])
        U0 = np.cross(R0, F_)
        return F_, U0 * math.cos(b) + R0 * math.sin(b), R0 * math.cos(b) - U0 * math.sin(b)

    def streak(D: float, h: float, b: float):
        F_, U_, R_ = frame_of(h, b)
        X = eye + d_ray * D
        Wp = X + loc[:, 0:1] * F_ + loc[:, 1:2] * U_ + loc[:, 2:3] * R_
        dW = Wp - eye
        z_ = dW @ cfwd
        xy = np.c_[(dW @ cright) / z_, (dW @ cup) / z_] * f
        xy -= xy.mean(0)
        w_, v_ = np.linalg.eigh(np.cov(xy.T))
        a_ = v_[:, 1]
        ang_ = (math.degrees(math.atan2(a_[1], a_[0])) + 90) % 180 - 90
        pr, pq = xy @ a_, xy @ v_[:, 0]
        return X, float(pr.max() - pr.min()), float(pq.max() - pq.min()), ang_, float(U_ @ (eye - X))

    best = None
    for hd in np.arange(0, 360, 0.25):
        _, L_, Wd, ang_, toward = streak(300.0, float(hd), BANK_CUT)
        if ("back" if toward > 0 else "belly") != side or abs(ang_ - PHOTO_BIRD_TILT_DEG) > 1.0:
            continue
        if best is None or Wd / L_ < best[0]:
            best = (Wd / L_, float(hd))
    heading_cut = best[1]
    Ds = np.linspace(150, 480, 1101)
    Ls = np.array([streak(float(D), heading_cut, BANK_CUT)[1] for D in Ds])
    D_cut = float(Ds[np.argmin(np.abs(Ls - PHOTO_BIRD_LEN_PX))])
    P_cut, L_cut, W_cut, tilt_cut, _ = streak(D_cut, heading_cut, BANK_CUT)
    print(f"the cut: heading {heading_cut:.2f}, rolled {BANK_CUT:+.0f}, seen from its {side}; {D_cut:.1f} m out; at "
          f"({P_cut[0]:.1f}, {P_cut[1]:.1f}, {P_cut[2]:.2f}), {P_cut[2] - water(P_cut[0], P_cut[1]):.1f} m over the river; "
          f"its streak {L_cut:.1f} x {W_cut:.1f} px at {tilt_cut:.1f} deg (his: {PHOTO_BIRD_LEN_PX} x 1.5 to 2 at {PHOTO_BIRD_TILT_DEG})")

    # ---- A, the thermal: the air's circle (left: anticlockwise from above) carried by the wind, banked 38 (the turn's
    # own: tan = v^2 / g r), climbing from its foot to the cut at its top. Its first lap begins heading south-west (B comes
    # into it down the floodplain), its last ends at the cut's heading. Exact in time (on_A), sampled every quarter
    # second, the cut its last knot.
    BANK = 38.0
    V = V_SOAR
    r_air = V * V / (9.81 * math.tan(math.radians(BANK)))
    omega = V / r_air
    T_LAP = 2 * math.pi / omega
    H_IN = 220.0
    LAPS = 2 + ((H_IN - heading_cut) % 360) / 360
    t_cut_in_A = LAPS * T_LAP
    Z_FOOT = -8.0
    CLIMB = (P_cut[2] - Z_FOOT) / t_cut_in_A
    hv = bearing_vec(heading_cut)
    th0 = math.atan2(-hv[0], hv[1])  # the radius's angle (from east, anticlockwise) at the cut: velocity = radius turned +90
    C_cut = P_cut[:2] - r_air * np.array([math.cos(th0), math.sin(th0)])

    def on_A(t: float) -> np.ndarray:
        dt = t - t_cut_in_A
        th = th0 + omega * dt
        c = C_cut + W * dt
        return np.r_[c + r_air * np.array([math.cos(th), math.sin(th)]), P_cut[2] + CLIMB * dt]

    def vel_A(t: float) -> np.ndarray:
        th = th0 + omega * (t - t_cut_in_A)
        return np.r_[r_air * omega * np.array([-math.sin(th), math.cos(th)]) + W, CLIMB]

    tA = t_cut_in_A
    tk = sorted(set(np.round(np.r_[np.arange(0.0, tA, 0.25), tA], 6)))
    knots: list[tuple[float, np.ndarray]] = [(float(t), on_A(float(t))) for t in tk]
    print(f"the thermal: {LAPS:.2f} laps of {T_LAP:.1f} s, climbing {CLIMB:.2f} m/s from {Z_FOOT} to {P_cut[2]:.1f}; its foot at "
          f"({on_A(0.0)[0]:.0f}, {on_A(0.0)[1]:.0f})")

    # ---- P to B: the legs' waypoints (east, north, height: a number is up in the frame, ("w", h) is h over the river
    # beside it), a centripetal Catmull-Rom curve through them from the cut back into the thermal's foot (its ends'
    # tangents the thermal's own), walked at each leg's air speed (the ground speed along the curve that makes that air
    # speed in the wind), its knots every LEG_KNOT_S seconds, so the loop's spline is as smooth as the curve and its
    # speed the legs'
    legs = [
        # P: the peel-off: on round to the left and down, a dive onto the river's lower reach, gathering speed
        ("P", [(-2010, 1256, 18), (-2004, 1228, 10), (-1972, 1240, ("w", 36)), (-1928, 1268, ("w", 22))], 15.0),
        # F: low and fast up the river round the bend's foot, beating, the bar on its left
        ("F", [(-1870, 1272, ("w", 14)), (-1820, 1268, ("w", 14)), (-1772, 1286, ("w", 14))], V_GLIDE),
        # D: a lazy circle and a quarter to the left over the water at the bend's foot, 100 to 130 m off the start view
        # and in the open middle of it, low over the water (7 to 10 m: hunting), against it (November 6; Jack, that morning: "I did not notice a bald
        # eagle over the bend": before, the leg went straight on up the river and passed nearest behind the pine at the
        # view's right), then up the river's middle past his bluff; two short bouts of beats
        ("D", [(-1728, 1290, ("w", 10)), (-1706, 1310, ("w", 8)), (-1726, 1334, ("w", 7)), (-1750, 1314, ("w", 7)),
               (-1730, 1292, ("w", 8)), (-1708, 1318, ("w", 10)), (-1700, 1362, ("w", 14)), (-1676, 1415, ("w", 15)),
               (-1660, 1475, ("w", 15)), (-1655, 1535, ("w", 16)), (-1662, 1595, ("w", 18))], V_GLIDE - 1.5),
        # C: the turn over the north reach, beating up, to the west
        ("C", [(-1672, 1660, ("w", 24)), (-1700, 1712, -4), (-1748, 1732, 2), (-1794, 1710, 2)], V_GLIDE - 1.5),
        # B: a glide south-west over the floodplain inside the loop, down into the thermal's foot
        ("B", [(-1850, 1640, 0), (-1925, 1545, -2), (-1990, 1440, -4), (-2040, 1360, -6)], V_GLIDE),
    ]
    LEG_KNOT_S = 1.0
    a_end, a_start = on_A(tA), on_A(0.0)
    wp = [a_end - vel_A(tA) * 1.0, a_end, a_end + vel_A(tA) * 0.8]
    wv = [V_SOAR, V_SOAR, 13.0]
    wname = ["A", "A", "P"]
    for name, pts_, v in legs:
        for (e, n, h) in pts_:
            u = water(e, n) + h[1] if isinstance(h, tuple) else h
            wp.append(np.array([e, n, u], dtype=float))
            wv.append(v)
            wname.append(name)
    wp += [a_start - vel_A(0.0) * 2.5, a_start, a_start + vel_A(0.0) * 1.0]
    wv += [V_GLIDE - 1.0, V_SOAR, V_SOAR]
    wname += ["B", "A", "A"]
    wp = [np.asarray(x, dtype=float) for x in wp]

    def catmull(p0, p1, p2, p3, n_: int) -> np.ndarray:
        def tj(ti, a, b):
            return ti + max(float(np.linalg.norm(b - a)) ** 0.5, 1e-6)
        t0 = 0.0
        t1 = tj(t0, p0, p1)
        t2 = tj(t1, p1, p2)
        t3 = tj(t2, p2, p3)
        out = []
        for t in np.linspace(t1, t2, n_, endpoint=False):
            A1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
            A2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
            A3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
            B1 = (t2 - t) / (t2 - t0) * A1 + (t - t0) / (t2 - t0) * A2
            B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3
            out.append((t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2)
        return np.array(out)

    dense, dv, dn = [], [], []
    for k in range(1, len(wp) - 2):
        seg = catmull(wp[k - 1], wp[k], wp[k + 1], wp[k + 2], 80)
        dense.append(seg)
        dv += list(np.linspace(wv[k], wv[k + 1], 80, endpoint=False))
        dn += [wname[k + 1]] * 80
    dense.append(wp[-2][None])
    dv.append(wv[-2])
    dn.append("A")
    dense = np.concatenate(dense)
    dv = np.array(dv)
    # time along the curve: the ground speed s along each step's direction d that makes the air speed v: |s d - W| = v
    step = np.diff(dense, axis=0)
    ds = np.linalg.norm(step[:, :2], axis=1)
    dd = step[:, :2] / np.maximum(ds, 1e-9)[:, None]
    dW = dd @ W
    v_ = (dv[:-1] + dv[1:]) / 2
    s_ = dW + np.sqrt(v_ ** 2 - W @ W + dW ** 2)
    t_curve = np.r_[0.0, np.cumsum(ds / s_)]
    t_BE = float(t_curve[-1])
    # the loop's length on the 5 a second grid, the cut on a sample: B to E stretched by under a tenth of a second
    HZ = 5
    L_raw = tA + t_BE
    n_s = int(round(L_raw * HZ))
    L = n_s / HZ
    t_curve *= (L - tA) / t_BE
    stride = max(1, int(round(LEG_KNOT_S / float(np.mean(np.diff(t_curve))))))
    idx = list(range(stride, len(dense) - 1 - stride // 2, stride))
    for k in idx:
        knots.append((tA + float(t_curve[k]), dense[k]))
    seg_t = [(0.0, "A"), (tA, "P")]
    for k in range(1, len(dn)):
        if dn[k] != dn[k - 1] and dn[k] != "A":
            seg_t.append((tA + float(t_curve[k]), dn[k]))
    T = np.array([t for t, _ in knots] + [L])
    X = np.array([x for _, x in knots] + [knots[0][1]])
    spl = CubicSpline(T, X, bc_type="periodic")

    # ---- sampled at 5 a second, from an origin that puts the cut on a sample; the json's time is the samples'
    off = t_cut_in_A - math.floor(t_cut_in_A * HZ) / HZ
    k_cut = int(round((t_cut_in_A - off) * HZ))
    t_cut = k_cut / HZ
    ts_A = (off + np.arange(n_s) / HZ) % L
    P = spl(ts_A)
    Vg = spl(ts_A, 1)
    Ag = spl(ts_A, 2)
    Va = Vg.copy()
    Va[:, :2] -= W
    sp = np.linalg.norm(Va[:, :2], axis=1)
    heading = np.degrees(np.arctan2(Va[:, 0], Va[:, 1])) % 360
    hh = Va[:, :2] / sp[:, None]
    lat = Ag[:, 0] * hh[:, 1] - Ag[:, 1] * hh[:, 0]  # the acceleration to the right of the heading
    # the bank is the turn's: the lift tilted to carry the acceleration across the heading against gravity less the
    # path's own fall (tan = a_lat / (g + a_up): a bird pushing over into a dive banks steeper for the same turn),
    # smoothed over 0.6 s (a bird rolls into and out of a turn over about a second; circular). At the cut the roll
    # leads the turn: the eagle rolls over to the cut's bank over about a second and the dive's turn takes it on
    bank = ndimage.gaussian_filter1d(np.degrees(np.arctan2(lat, np.maximum(9.81 + Ag[:, 2], 2.0))), 0.6 * HZ, mode="wrap")
    dtc = (ts_A - t_cut_in_A + L / 2) % L - L / 2
    bank += (BANK_CUT - bank[k_cut]) * np.exp(-(dtc / 0.8) ** 2)
    gamma = np.degrees(np.arctan2(Va[:, 2], sp))
    pitch = gamma / 3

    # ---- the beats: bouts of whole cycles (two beats each), from the glide frame back to it
    seg = np.array([next(nm for (t0, nm) in reversed(seg_t) if tt >= t0) for tt in ts_A])
    bouts = [("F", 0.1, 6), ("D", 0.15, 4), ("D", 0.62, 4), ("C", 0.08, 10)]
    beat = np.zeros(n_s)
    ts = np.arange(n_s) / HZ
    for s, at_, n_beats in bouts:
        k = np.nonzero(seg == s)[0]
        if not len(k):
            continue
        t0 = ts[k[0]] + at_ * (ts[k[-1]] - ts[k[0]])
        dur = n_beats / BEAT_HZ
        beat += np.clip((ts - t0) / dur, 0, 1) * n_beats
    flapping = (np.diff(beat, append=beat[0]) > 1e-6).astype(float)
    pitch += 4 * ndimage.gaussian_filter1d(flapping, 0.5 * HZ, mode="wrap")

    # ---- checks
    px, py = project(P[k_cut])
    above = np.array([P[k, 2] - top_under(P[k, 0], P[k, 1], 8.0) for k in range(n_s)])
    above_wide = np.array([P[k, 2] - top_under(P[k, 0], P[k, 1], 22.0) for k in range(n_s)])
    inside = np.minimum.reduce([P[:, 0] - RECT["west"], RECT["east"] - P[:, 0], P[:, 1] - RECT["south"], RECT["north"] - P[:, 1]])
    over_water = np.array([P[k, 2] - water(P[k, 0], P[k, 1]) for k in range(n_s)])
    in_D = seg == "D"
    roll_rate = np.abs(np.diff(bank, append=bank[0])) * HZ
    checks = {
        "loop_s": L, "samples": n_s,
        "cut_px_3200": [round(px, 2), round(py, 2)], "photo_bird_px_3200": list(PHOTO_BIRD_PX),
        "cut_heading_deg": round(float(heading[k_cut]), 2), "cut_heading_wanted_deg": round(heading_cut, 2),
        "cut_bank_deg": round(float(bank[k_cut]), 2), "cut_bank_wanted_deg": BANK_CUT,
        "cut_streak_px_3200": [round(L_cut, 2), round(W_cut, 2), round(tilt_cut, 2)],
        "air_speed_ms_min_max": [round(float(sp.min()), 2), round(float(sp.max()), 2)],
        "bank_deg_abs_max": round(float(np.abs(bank).max()), 1),
        "roll_rate_deg_s_max": round(float(roll_rate.max()), 1),
        "climb_ms_min_max": [round(float(Va[:, 2].min()), 2), round(float(Va[:, 2].max()), 2)],
        "clear_of_ground_and_crowns_within_8m_m_min": round(float(above.min()), 1),
        "clear_of_ground_and_crowns_within_22m_m_min": round(float(above_wide.min()), 1),
        "inside_slab_m_min": round(float(inside.min()), 1),
        "over_water_m_min_in_D": round(float(over_water[in_D].min()), 1),
        "over_water_m_max_in_D": round(float(over_water[in_D].max()), 1),
        "from_water_m_max_in_D": round(float(max(from_water(P[k, 0], P[k, 1]) for k in np.nonzero(in_D)[0])), 1),
    }
    print(json.dumps(checks))
    legs_out = [{"name": nm, "t": round(float(((t0 - off) % L)), 2)} for (t0, nm) in seg_t]

    doc = {
        "$comment": "Written by pipeline/wyoming_eagle.py; do not edit by hand. MODELLED: the flight; MEASURED: the photograph's bird.",
        "what": "the eagle's loop over the bend: per sample east, north, up (the bend's frame), heading (the air's, degrees from north), bank (degrees, positive right wing down), pitch (degrees, nose up), beats (cumulative; even numbers outside a bout: the clip is one cycle of two beats)",
        "hz": HZ, "loop_s": L, "span_m": SPAN, "beat_hz": BEAT_HZ, "beats_per_cycle": 2,
        "cut": {"t": t_cut, "what": "the loop's moment that is his photograph's: the eagle at his frame's bird (THE CUT)",
                "east": round(float(P_cut[0]), 2), "north": round(float(P_cut[1]), 2), "up": round(float(P_cut[2]), 2),
                "heading": round(heading_cut, 2), "bank": BANK_CUT,
                "distance_m": round(D_cut, 1), "seen": side, "photo_px_3200": list(PHOTO_BIRD_PX)},
        "legs": legs_out,
        "wind_ms": [round(float(W[0]), 3), round(float(W[1]), 3)],
        "checks": checks,
        "samples": [[round(float(P[k, 0]), 2), round(float(P[k, 1]), 2), round(float(P[k, 2]), 2), round(float(heading[k]), 2),
                     round(float(bank[k]), 2), round(float(pitch[k]), 2), round(float(beat[k]), 3)] for k in range(n_s)],
    }
    OUT_JSON.write_text(json.dumps(doc, separators=(",", ":")) + "\n")
    print("WROTE", OUT_JSON, OUT_JSON.stat().st_size, "bytes")
    return doc


def main() -> None:
    args = sys.argv[1:]
    side = args[args.index("--side") + 1] if "--side" in args else "belly"
    if "--path-only" not in args:
        model()
    if "--model-only" not in args:
        path(side)


if __name__ == "__main__":
    main()
