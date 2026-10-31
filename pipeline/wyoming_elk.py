"""The Wyoming island's elk: a small group of Rocky Mountain elk (Cervus canadensis nelsoni) grazing a meadow opening
in the floodplain's cottonwood inside the river bend, as one skinned elk and the places it grazes.

    pipeline/.venv/bin/python -m pipeline.wyoming_elk [--model-only | --places-only]

Reads   pipeline/terrain_cache/source/sketchfab/elk-wildmesh/model.glb   ("Realistic Animated Elk 3D Model" by
        WildMesh 3D (WildMesh_3D on Sketchfab), CC BY 4.0, https://sketchfab.com/3d-models/787834f9caa2474d9f1814b807c072d7:
        a rigged bull elk, 7,886 triangles, 53 clips; a downloaded file, read here as data only; fetched through the
        Sketchfab download API as pipeline/wyoming_riders.py's horse was)
        site/public/_islands/wyoming/bend/ (bed.bin, wet.png, bank.png, meadow.png, trees.bin: the bend's sheets)
        site/src/islands/wyoming/data/riders.json (the riders' trail, kept clear)
Writes  site/public/_islands/wyoming/elk.bin   a binary glTF (named .bin so the folder's ignore rule keeps it out of git;
                                               about 0.3 MB): the elk's body, head, eyes and antlers, its skeleton,
                                               four clips, one WebP atlas
        site/src/islands/wyoming/data/elk.json  the group: each elk's home and its day on a loop (elk.ts reads it)

THE MODEL (numpy and PIL on the glTF itself, no Blender: the file's own rig and its inverse binds are kept as they are,
so nothing is re-bound). Kept: the body, head and eyes (skinned) and the antlers (a plain mesh on the head's bone);
their positions, normals, first UVs, joints and weights (the tangents and the second and third UV sets are dropped:
no normal maps on the island, as the riders). Four clips of the 53: "WalkSlow" (1.33 s a cycle, in place),
"Walk" (1 s), "Stand_Eating_01" (10.67 s: head down, cropping and chewing, a step of the forefeet) and
"Stand_Breathing_01" (5.33 s: standing, head up). The four colour maps go into one atlas (1024 x 1536: the body
1024, the head 512, the antlers 256, the eye 128) with each mesh's UVs moved into its place; the normal maps are
dropped. The body's and the head's paint are regraded to an August elk's coat (round seven: the file's orange-red brown
read as cattle; coat() and COAT below: the fawn body, the dark umber head, neck, belly and legs, the creamy buff rump
patch edged dark, each region found on the bind pose and blended smoothly, the paint's own hair and shading kept). The file is a bull at true size: its withers (the back's high point over the shoulders, midline) stand
1.49 m in the bind pose (a bull elk 1.4 to 1.5 m at the shoulder, Geist 1998 and NPS Rocky Mountain), so the file's
unit is the metre; elk.ts sets each animal's own size.

THE PLACES (numpy, scipy). The open ground near the trees' edge where elk graze in summer (Skovlin et al. 2002, elk
foraging near cover; Grand Teton's summer elk on the floodplain meadows and sage near timber): cells of the bend's
1 m grid at least 3 m outside every crown (trees.bin's radius), within 30 m of one, at least 20 m from the water, not
on a cut bank, under 12 degrees of slope, at least 40 m from the riders' trail, and in his start view (inside its frame,
an elk's back seen from his eye over the ground and past the crowns as the island draws them: seen_from_start); the
ground chosen is the grass meadow inside the bend across the river from his eye (HOME below; round seven, October 12). Each elk keeps to a small disc of that opening
(its home and a radius), and its day there is a loop of bouts drawn once from a seeded generator: mostly grazing
(15 to 50 s a bout), now and then a step (1 to 2 m, at PACE), a head up to look round (4 to 9 s), and now and then a walk
of 3 to 8 m. The five share one 15-minute loop, drawn together in time order so that no walk ends within 3 m of
another elk or passes within 2.5 m of one; each one's last walk takes it home before the loop's end, so the loop
repeats without a jump. A bout's place is always on the open ground. The calf keeps within 2.5 m of a home 5 m from
its mother's; the bull grazes on his own about 70 m apart, farther into the meadow.
"""
from __future__ import annotations

import io
import json
import struct
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "pipeline/terrain_cache/source/sketchfab/elk-wildmesh/model.glb"
BEND = ROOT / "site/public/_islands/wyoming/bend"
TRAIL = ROOT / "site/src/islands/wyoming/data/riders.json"
OUT_BIN = ROOT / "site/public/_islands/wyoming/elk.bin"
OUT_JSON = ROOT / "site/src/islands/wyoming/data/elk.json"

KEEP_MESHES = {"sm_2_0_1_Body_0": "body", "sm_2_0_1_Head_0": "head", "sm_2_0_1_Eye_0": "eye", "Chifre_Chifre_0": "antlers"}
KEEP_CLIPS = ["WalkSlow", "Walk", "Stand_Eating_01", "Stand_Breathing_01"]
# the atlas: mesh -> (source image index, x, y, size) in a 1024 x 1536 sheet
ATLAS_W, ATLAS_H = 1024, 1536
ATLAS = {"body": (3, 0, 0, 1024), "head": (0, 0, 1024, 512), "antlers": (5, 512, 1024, 256), "eye": (2, 768, 1024, 128)}

CT = {5126: ("<f4", 4), 5123: ("<u2", 2), 5121: ("u1", 1), 5125: ("<u4", 4), 5122: ("<i2", 2), 5120: ("i1", 1)}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


# ---------------------------------------------------------------------------------------------------- the model
def model() -> dict:
    from PIL import Image

    b = SRC.read_bytes()
    n = struct.unpack_from("<I", b, 12)[0]
    j = json.loads(b[20:20 + n])
    BIN = b[20 + n + 8:]

    def view(k: int) -> bytes:
        bv = j["bufferViews"][k]
        o = bv.get("byteOffset", 0)
        return BIN[o:o + bv["byteLength"]]

    def read(k: int) -> np.ndarray:
        a = j["accessors"][k]
        assert "sparse" not in a
        bv = j["bufferViews"][a["bufferView"]]
        dt, sz = CT[a["componentType"]]
        nc = NC[a["type"]]
        st = bv.get("byteStride", sz * nc)
        off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        rows = [np.frombuffer(BIN, dtype=dt, count=nc, offset=off + i * st) for i in range(a["count"])] if st != sz * nc else None
        if rows is not None:
            return np.stack(rows)
        return np.frombuffer(BIN, dtype=dt, count=nc * a["count"], offset=off).reshape(a["count"], nc).copy()

    out = bytearray()
    views: list[dict] = []
    accs: list[dict] = []

    def put(arr: np.ndarray, src: dict | None, target: int | None = None) -> int:
        """append an accessor (its data packed, 4-byte aligned) and return its index"""
        while len(out) % 4:
            out.append(0)
        data = np.ascontiguousarray(arr).tobytes()
        v = {"buffer": 0, "byteOffset": len(out), "byteLength": len(data)}
        if target is not None:
            v["target"] = target
        out.extend(data)
        views.append(v)
        a = {k: src[k] for k in ("componentType", "type", "normalized") if src and k in src}
        if not src:
            a = {"componentType": 5126, "type": {1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4", 16: "MAT4"}[arr.shape[1]]}
        a["bufferView"] = len(views) - 1
        a["count"] = int(arr.shape[0])
        if a["type"] in ("VEC3",) and a["componentType"] == 5126 or a["type"] == "SCALAR" and target is None:
            a["min"] = [float(x) for x in arr.min(0)]
            a["max"] = [float(x) for x in arr.max(0)]
        accs.append(a)
        return len(accs) - 1

    memo: dict[int, int] = {}

    def copy(k: int, target: int | None = None) -> int:
        if k not in memo:
            memo[k] = put(read(k), j["accessors"][k], target)
        return memo[k]

    # ---- meshes
    meshes = []
    mesh_of: dict[int, int] = {}
    tris = 0
    parts = {}
    for mi, m in enumerate(j["meshes"]):
        key = KEEP_MESHES.get(m["name"])
        if not key:
            continue
        p = m["primitives"][0]
        at = p["attributes"]
        uv = read(at["TEXCOORD_0"]).astype(np.float32)
        _, x0, y0, s = ATLAS[key]
        uv = np.c_[(x0 + uv[:, 0] * s) / ATLAS_W, (y0 + uv[:, 1] * s) / ATLAS_H].astype(np.float32)
        na = {"POSITION": copy(at["POSITION"], 34962), "NORMAL": copy(at["NORMAL"], 34962),
              "TEXCOORD_0": put(uv, j["accessors"][at["TEXCOORD_0"]], 34962)}
        if "JOINTS_0" in at:
            na["JOINTS_0"] = copy(at["JOINTS_0"], 34962)
            na["WEIGHTS_0"] = copy(at["WEIGHTS_0"], 34962)
        idx = copy(p["indices"], 34963)
        tris += accs[idx]["count"] // 3
        parts[key] = accs[idx]["count"] // 3
        mesh_of[mi] = len(meshes)
        meshes.append({"name": key, "primitives": [{"attributes": na, "indices": idx, "material": 0}]})

    # ---- nodes: the hierarchy kept whole (the skin and the clips address nodes by index); meshes renumbered, the dropped
    # meshes' nodes kept as empty nodes
    nodes = []
    for nd in j["nodes"]:
        c = {k: v for k, v in nd.items() if k not in ("mesh", "skin")}
        if "mesh" in nd and nd["mesh"] in mesh_of:
            c["mesh"] = mesh_of[nd["mesh"]]
            if "skin" in nd:
                c["skin"] = 0
            c["name"] = KEEP_MESHES[j["meshes"][nd["mesh"]]["name"]]
        nodes.append(c)
    sk = j["skins"][0]
    skin = {"joints": sk["joints"], "inverseBindMatrices": copy(sk["inverseBindMatrices"])}
    if "skeleton" in sk:
        skin["skeleton"] = sk["skeleton"]

    # ---- the clips
    anims = []
    clips = {}
    for a in j["animations"]:
        if a["name"] not in KEEP_CLIPS:
            continue
        samplers = [{"input": copy(s["input"]), "output": copy(s["output"]), "interpolation": s.get("interpolation", "LINEAR")} for s in a["samplers"]]
        anims.append({"name": a["name"], "samplers": samplers, "channels": a["channels"]})
        clips[a["name"]] = round(max(accs[s["input"]]["max"][0] for s in samplers), 4)

    # ---- the atlas (the body and the head regraded to an August elk's coat, coat() below)
    sheet = Image.new("RGB", (ATLAS_W, ATLAS_H), (90, 70, 50))
    for key, (im, x0, y0, s) in ATLAS.items():
        img = Image.open(io.BytesIO(view(j["images"][im]["bufferView"]))).convert("RGB").resize((s, s), Image.LANCZOS)
        if key in ("body", "head"):
            src_mesh = next(m for m in j["meshes"] if KEEP_MESHES.get(m["name"]) == key)["primitives"][0]
            sa = src_mesh["attributes"]
            pos = posmap(read(sa["POSITION"]), read(sa["TEXCOORD_0"]), read(src_mesh["indices"]).reshape(-1, 3), s)
            img = Image.fromarray(coat(np.asarray(img), pos, key))
        sheet.paste(img, (x0, y0))
    buf = io.BytesIO()
    sheet.save(buf, "WEBP", quality=82, method=6)
    while len(out) % 4:
        out.append(0)
    views.append({"buffer": 0, "byteOffset": len(out), "byteLength": len(buf.getvalue())})
    out.extend(buf.getvalue())
    image = {"bufferView": len(views) - 1, "mimeType": "image/webp"}

    # ---- the withers: the back's high point over the shoulders on the midline (bind pose, the body mesh)
    body = next(m for m in meshes if m["name"] == "body")
    P = np.frombuffer(bytes(out), dtype="<f4", count=accs[body["primitives"][0]["attributes"]["POSITION"]]["count"] * 3,
                      offset=views[accs[body["primitives"][0]["attributes"]["POSITION"]]["bufferView"]]["byteOffset"]).reshape(-1, 3)
    mid = P[np.abs(P[:, 0]) < 0.05]
    band = mid[(mid[:, 2] > 0.05) & (mid[:, 2] < 0.35)]
    withers = float(band[:, 1].max())

    extras = {
        "unit_m": 1.0, "withers_m": round(withers, 3), "triangles": tris, "parts": parts, "clips": clips,
        "source": "Realistic Animated Elk 3D Model by WildMesh 3D (WildMesh_3D), CC BY 4.0, sketchfab 787834f9caa2474d9f1814b807c072d7",
    }
    doc = {
        "asset": {"version": "2.0", "generator": "pipeline/wyoming_elk.py", "extras": extras},
        "extensionsUsed": ["EXT_texture_webp"],
        "scene": 0, "scenes": [{"nodes": j["scenes"][j.get("scene", 0)]["nodes"]}],
        "nodes": nodes, "meshes": meshes, "skins": [skin], "animations": anims,
        "materials": [{"name": "elk", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0, "roughnessFactor": 1}}],
        "textures": [{"sampler": 0, "extensions": {"EXT_texture_webp": {"source": 0}}}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
        "images": [image],
        "accessors": accs, "bufferViews": views, "buffers": [{"byteLength": len(out)}],
    }
    while len(out) % 4:
        out.append(0)
    doc["buffers"][0]["byteLength"] = len(out)
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    glb = b"glTF" + struct.pack("<II", 2, 12 + 8 + len(js) + 8 + len(out)) + struct.pack("<I", len(js)) + b"JSON" + js + struct.pack("<I", len(out)) + b"BIN\x00" + bytes(out)
    OUT_BIN.parent.mkdir(parents=True, exist_ok=True)
    OUT_BIN.write_bytes(glb)
    print("WROTE", OUT_BIN, len(glb), "bytes", tris, "triangles", parts, "withers", round(withers, 3), clips)
    return extras


# ---------------------------------------------------------------------------------------------------- the coat
# An August Rocky Mountain elk (round seven: the file's paint, a saturated orange-red brown all over, read as cattle at
# the start view): the body light buffy fawn, the head, neck, belly and legs dull rusty brown to dark umber, the legs
# blackish toward the hooves, the rump patch creamy buff edged dark (Bailey 1935, the type description of C. c. nelsoni,
# Proc. Biol. Soc. Wash. 48: summer "light buffy fawn ... rump patch creamy buff or whitish ... head, neck, legs and
# belly dull rusty brown to dark umber and blackish"; Missouri Dept. of Conservation field guide, Elk: "a dark brown
# head, neck, legs, and belly ... a light-colored rump"). sRGB targets; the bull's paler body and the cows' darker are
# elk.ts's per-animal tint on the light coat only.
COAT = {"body": (202, 166, 116), "rump": (232, 216, 178), "neck": (74, 51, 35), "belly": (86, 62, 43), "legs": (58, 42, 31)}


def posmap(P: np.ndarray, UV: np.ndarray, I: np.ndarray, S: int) -> np.ndarray:
    """each texel of an S x S map its point on the mesh (bind pose, metres), rasterised from the triangles' UVs; texels no
    triangle covers take their nearest covered texel's, so the regrade runs past the islands' edges (no seam in the mips)"""
    from scipy import ndimage

    P = P.astype(np.float64)
    UV = UV.astype(np.float64) * S
    out = np.full((S, S, 3), np.nan)
    for t in I:
        a, b, c = UV[t]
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
        q = l1[..., None] * P[t[0]] + l2[..., None] * P[t[1]] + l3[..., None] * P[t[2]]
        sub = out[y0:y1 + 1, x0:x1 + 1]
        sub[inside] = q[inside]
    hole = ~np.isfinite(out[..., 0])
    _, (iy, ix) = ndimage.distance_transform_edt(hole, return_indices=True)
    filled = out[iy, ix]
    return np.concatenate([filled, (~hole)[..., None].astype(np.float64)], axis=-1)


def coat(rgb: np.ndarray, pos: np.ndarray, key: str) -> np.ndarray:
    """the file's paint regraded by region: each texel the region's colour (COAT, blended smoothly on the bind pose's
    height y and length z, front +z) times the paint's own light and dark there (its luminance over the paint's median in
    that region, held down), so the hair, the folds, the shading and the eye's and the muzzle's marks are the file's own"""
    from scipy import ndimage

    srgb = rgb.astype(np.float64) / 255.0
    lin = np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)
    L = lin @ np.array([0.2126, 0.7152, 0.0722])
    y, z, cov = pos[..., 1], pos[..., 2], pos[..., 3] > 0.5
    S = rgb.shape[0]

    def lin_of(c):
        v = np.array(c, dtype=np.float64) / 255.0
        return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)

    def ss(a, b, v):
        t = np.clip((v - a) / (b - a), 0.0, 1.0)
        return t * t * (3 - 2 * t)

    def med(mask):
        return float(np.median(L[mask & cov])) if (mask & cov).sum() > 50 else float(np.median(L[cov]))

    if key == "head":
        # the head dark umber all over (the neck's, so the join does not show); the mouth's pink inside kept
        col = np.broadcast_to(lin_of(COAT["neck"]), lin.shape).copy()
        Lexp = np.full_like(L, med(cov))
        keep = (srgb[..., 0] > 0.35) & (srgb[..., 0] > 1.6 * srgb[..., 1]) & (srgb[..., 2] > 0.8 * srgb[..., 1])
    else:
        # the rump patch where the file paints it (its cream, behind the hips and above the thigh's foot), its edge dark
        cream = cov & (L > 0.17) & ((srgb.max(-1) - srgb.min(-1)) / (srgb.max(-1) + 1e-6) < 0.35)
        cream &= (z < -0.45) & (y > 0.85)
        cream = ndimage.binary_opening(cream, iterations=2)
        wr = ndimage.gaussian_filter(cream.astype(np.float64), 2.0 * S / 1024.0)
        dist = ndimage.distance_transform_edt(~cream)
        edge = (1 - ss(14.0 * S / 1024.0, 40.0 * S / 1024.0, dist)) * (z < -0.3)
        wb = 1 - ss(0.78, 0.92, y)
        wn = ss(0.26, 0.44, z)
        wl = 1 - ss(0.62, 0.84, y)
        body = (wb < 0.05) & (wn < 0.05) & (wl < 0.05) & (edge < 0.05) & (wr < 0.05)
        # each region's colour, and the paint's median luminance there (the dark edge is painted as the body's coat)
        layers = ((COAT["belly"], wb, med((wb > 0.9) & (wn < 0.1) & (wl < 0.1))), (COAT["neck"], wn, med((wn > 0.9) & (wl < 0.1))),
                  (COAT["legs"], wl, med(wl > 0.9)), (COAT["neck"], edge, med(body)), (COAT["rump"], wr, med(cream)))
        col = np.broadcast_to(lin_of(COAT["body"]), lin.shape).copy()
        Lexp = np.full_like(L, med(body))
        for c, wt, m in layers:
            col = col + (lin_of(c) - col) * wt[..., None]
            Lexp = Lexp + (m - Lexp) * wt
        print("elk coat: the paint's median luminance, body", round(med(body), 3), "belly, neck, legs, edge, rump", [round(m, 3) for _, _, m in layers])
        keep = np.zeros_like(cov)
    # the paint's fine light and dark (the hair, at a 6-texel blur's scale) whole, and its broad shading within the region
    # at a third (the file paints the mane's and the legs' hair near-black to orange: 47 times from the darkest tenth to
    # the lightest in the neck, so the broad term is held down or the dark coat comes out mottled)
    sig = 6.0 * S / 1024.0
    Ls = ndimage.gaussian_filter(np.where(cov, L, 0.0), sig) / np.maximum(ndimage.gaussian_filter(cov.astype(np.float64), sig), 1e-3)
    Ls = np.maximum(np.where(cov, Ls, L), 1e-4)
    detail = np.clip((L / Ls) ** 0.8 * (Ls / np.maximum(Lexp, 1e-4)) ** 0.3, 0.55, 1.5)
    out = col * detail[..., None]
    out = np.where(keep[..., None], lin, out)
    o = np.where(out <= 0.0031308, out * 12.92, 1.055 * np.clip(out, 0, 1) ** (1 / 2.4) - 0.055)
    return np.clip(o * 255.0 + 0.5, 0, 255).astype(np.uint8)


# ---------------------------------------------------------------------------------------------------- the places
W0, S0, NG = -2150.0, 1060.0, 1481
CUT = {"west": -2130.0, "east": -1430.0, "south": 1080.0, "north": 1780.0}
# the cows' ground (round seven, Jack, October 12: he could not spot them; his start view, page/starts.ts, October 12 17:50:
# the eye at east -1619.5, north 1329.2, heading 7.5, looking west over the bend): the grass meadow inside the bend across
# the river, 165 to 185 m out and 8 to 17 degrees right of the view's middle, seen over the water with nothing between
# (the eye stands 4 to 8 m above them on the east bluff), left of the big spruce at the view's right; 95 to 125 m off the
# riders' trail on the near crest, and above the file's path through the frame on the screen. The sage in front of his
# eye is all within 40 m of the trail, so the frame's open ground beyond the trail's 40 m is across the river. Until
# then the cows grazed the terrace behind his bluff (east -1544, north 1422: the def's own opening looked over them, his
# start view has them behind it), and before that the floodplain meadow deeper in the loop (-1867, 1550). Gate frame,
# east, north.
HOME = (-1814.0, 1338.0)
SEED = 20260808
# m/s, a walk between grazing places: the clip (WalkSlow, a 1.57 m stride in 1.33 s, 1.18 m/s at its own rate, measured on
# elk.ts's bake) run at 0.75 of its rate, a feeding elk's unhurried walk (an elk walks about 1 to 1.5 m/s), and 0.6 s more
# for the ease in and out
PACE = 0.9


# his start view (page/starts.ts, October 12: "wyoming -100.80,-21.71,160.48 h7.5 p-7.9 f32"; world x = north - 1430,
# z = east + 1780): the eye in the gate frame (east, north, up) and its heading, pitch and vertical lens, at 2000 x 1200
START_EYE = (-1619.52, 1329.2, -21.71)
START_HPF = (7.5, -7.9, 32.0)
# a frame's margin (fraction of its half-width and half-height) an elk keeps inside, and the height on its back that the
# eye must see (a grazing elk's back is about 1.2 m up; 1.0 m keeps the shoulders in sight too)
START_MARGIN = 0.88
START_BACK_M = 1.0
# a crown as the island draws it, against the lidar's: its radius times the library tree's widest stretch (1.35,
# trees/field.ts) plus 0.3 m of branch tips, its top 10 % higher (the big spruce at the view's right, 5 m from the eye,
# hid elk 13 degrees inside where the lidar's cone ends)
START_CROWN = (1.35, 1.1, 0.3)


def seen_from_start(h: np.ndarray, t: np.ndarray) -> np.ndarray:
    """cells of the 1 m grid an elk standing there shows in his start view: inside its frame (START_MARGIN) and its back
    (START_BACK_M up) seen from the eye over the ground and past every crown (each crown a cone from its base to its top
    at START_CROWN's radius, round its trunk, and a cylinder below its base: a crown's shade hides as well as its needles)"""
    ex, en, ey = START_EYE
    hd, pd, fv = (np.radians(v) for v in START_HPF)
    tv = np.tan(fv / 2)
    th = tv * 2000 / 1200
    # the camera's axes in (east, north, up)
    fwd = np.array([-np.cos(hd) * np.cos(pd), -np.sin(hd) * np.cos(pd), np.sin(pd)])
    right = np.array([-np.sin(hd), np.cos(hd), 0.0])
    up = np.cross(right, fwd)
    E, N = np.meshgrid(W0 + np.arange(h.shape[0]), S0 + np.arange(h.shape[1]), indexing="ij")
    Y = h + START_BACK_M
    D = np.stack([E - ex, N - en, Y - ey], -1)
    z = D @ fwd
    with np.errstate(divide="ignore", invalid="ignore"):
        sx = (D @ right) / z / th
        sy = (D @ up) / z / tv
    inframe = (z > 1) & (np.abs(sx) < START_MARGIN) & (np.abs(sy) < START_MARGIN) & (np.hypot(E - ex, N - en) < 300)
    jj, ii = np.nonzero(inframe)
    ce, cn, cy = E[jj, ii], N[jj, ii], Y[jj, ii]
    clear = np.ones(len(jj), bool)

    def bed(pe: np.ndarray, pn: np.ndarray) -> np.ndarray:
        a = np.clip(pe - W0, 0, h.shape[0] - 1.001)
        c = np.clip(pn - S0, 0, h.shape[1] - 1.001)
        a0, c0 = a.astype(int), c.astype(int)
        fa, fc = a - a0, c - c0
        return (h[a0, c0] * (1 - fc) + h[a0, c0 + 1] * fc) * (1 - fa) + (h[a0 + 1, c0] * (1 - fc) + h[a0 + 1, c0 + 1] * fc) * fa

    for f in np.linspace(0.01, 0.985, 240):
        clear &= ey + (cy - ey) * f >= bed(ex + (ce - ex) * f, en + (cn - en) * f)
    de, dn = ce - ex, cn - en
    dd = de * de + dn * dn
    near = (np.hypot(t[:, 0] - ex, t[:, 1] - en) < 320)
    for r in t[near]:
        u = np.clip(((r[0] - ex) * de + (r[1] - en) * dn) / dd, 0, 0.995)
        qy = ey + (cy - ey) * u
        rr = np.hypot(r[0] - (ex + de * u), r[1] - (en + dn * u))
        top, ground = r[2] + r[3] * START_CROWN[1], r[2]
        base = ground + min(float(r[5]), float(r[3]) * 0.5)
        cone = np.clip((top - qy) / max(top - base, 0.1), 0, 1)
        clear &= ~((qy < top) & (qy > ground) & (rr < (r[4] * START_CROWN[0] + START_CROWN[2]) * np.where(qy > base, cone, 1.0)))
    seen = np.zeros(h.shape, bool)
    seen[jj[clear], ii[clear]] = True
    return seen


def places() -> dict:
    from PIL import Image
    from scipy import ndimage

    gj = json.loads((BEND / "bed.json").read_text())
    g = np.fromfile(BEND / "bed.bin", dtype="<u2").reshape(NG, NG).astype(np.float32) * float(gj["step_m"]) + float(gj["min_m"])
    sl = (slice(0, NG, 2), slice(0, NG, 2))
    h = g[sl]

    def png(name: str) -> np.ndarray:
        return np.asarray(Image.open(BEND / f"{name}.png").convert("L"), dtype=np.float32)[sl] / 255

    wet = png("wet") > 0.1
    bank = png("bank") > 0.3
    ge, gn = np.gradient(h, 1.0)
    slope = np.degrees(np.arctan(np.hypot(ge, gn)))
    dwater = ndimage.distance_transform_edt(~wet)
    t = np.fromfile(BEND / "trees.bin", dtype="<f4").reshape(-1, 13)
    jj, ii = np.meshgrid(np.arange(h.shape[0]), np.arange(h.shape[1]), indexing="ij")
    crown = np.zeros_like(wet)
    for r in t:
        cj, ci, rad = r[0] - W0, r[1] - S0, float(r[4])
        j0, j1 = int(max(0, cj - rad - 1)), int(min(h.shape[0], cj + rad + 2))
        i0, i1 = int(max(0, ci - rad - 1)), int(min(h.shape[1], ci + rad + 2))
        if j0 < j1 and i0 < i1:
            crown[j0:j1, i0:i1] |= (jj[j0:j1, i0:i1] - cj) ** 2 + (ii[j0:j1, i0:i1] - ci) ** 2 <= rad * rad
    dcrown = ndimage.distance_transform_edt(~crown)
    trail = np.zeros_like(wet)
    for e, nn in json.loads(TRAIL.read_text())["points"]:
        a, c = int(round(e - W0)), int(round(nn - S0))
        if 0 <= a < trail.shape[0] and 0 <= c < trail.shape[1]:
            trail[a, c] = True
    dtrail = ndimage.distance_transform_edt(~trail)
    ok = (dcrown >= 3) & (dcrown <= 30) & (dwater >= 20) & ~bank & (slope < 12) & (dtrail >= 41)  # (41 to its 2 m samples: 40 m off its line)
    seen = seen_from_start(h, t)
    ok &= seen

    def free(e: float, nn: float) -> bool:
        a, c = int(round(e - W0)), int(round(nn - S0))
        return 0 <= a < ok.shape[0] and 0 <= c < ok.shape[1] and bool(ok[a, c])

    def segment_free(a: tuple[float, float], b: tuple[float, float]) -> bool:
        k = max(2, int(np.hypot(b[0] - a[0], b[1] - a[1]) * 2))
        return all(free(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f) for f in np.linspace(0, 1, k))

    rng = np.random.default_rng(SEED)

    def settle(e: float, nn: float, r: int = 15) -> tuple[float, float]:
        """the nearest open cell to (e, n)"""
        best, bd = None, 1e9
        for de in range(-r, r + 1):
            for dn in range(-r, r + 1):
                if free(e + de, nn + dn) and de * de + dn * dn < bd:
                    best, bd = (e + de, nn + dn), de * de + dn * dn
        if best is None:
            raise SystemExit(f"no open ground near {e}, {nn}")
        return best

    # the group: three cows, a calf by the first, and a bull on his own 70 m off, farther into the meadow toward the
    # loop's trees (in August the bulls keep apart from the cows and calves until the rut in September; Geist 1998,
    # Grand Teton NP). (who, withers m, antlers, home offset m, radius m)
    herd = [("cow", 1.40, 0, (0.0, 0.0), 5.5), ("cow", 1.37, 0, (11.0, 5.0), 5.5), ("cow", 1.42, 0, (-7.0, 9.0), 5.5),
            ("calf", 1.02, 0, (3.0, -4.0), 2.5), ("bull", 1.50, 1, (-66.0, 22.0), 6.0)]
    home0 = settle(*HOME)
    # all five on one loop, drawn together in time order, so no elk walks into another: a walk's end at least 3 m from
    # every other elk's station (or a walking one's end) and its path at least 2.5 m from them; the last walk of each
    # takes it home before the loop's end, where the loop began
    CYCLE = 900.0
    G = []
    for who, size, antlers, off, rad in herd:
        home = settle(home0[0] + off[0], home0[1] + off[1], 8)
        G.append({"who": who, "size": size, "antlers": antlers, "home": home, "rad": rad, "here": home, "t": float(rng.uniform(0, 25)),
                  "bouts": [[0.0, 0, home[0], home[1], home[0], home[1]]], "walk": None, "done": False})

    def seg_d(p, a, b):
        ab = np.subtract(b, a); ap = np.subtract(p, a)
        u = float(np.clip(np.dot(ap, ab) / max(1e-9, np.dot(ab, ab)), 0, 1))
        return float(np.hypot(*(np.asarray(a) + ab * u - p)))

    def clear(k, a, b, t0, t1):
        for m, o in enumerate(G):
            if m == k:
                continue
            w = o["walk"]  # (t0, t1, from, to) of its walk under way, if any
            spots = [o["here"]] if not (w and w[1] > t0) else [w[2], w[3]]
            for s in spots:
                if np.hypot(b[0] - s[0], b[1] - s[1]) < 3.0 or seg_d(s, a, b) < 2.5:
                    return False
            if w and w[1] > t0 and seg_d(b, w[2], w[3]) < 3.0:
                return False
        return True

    while not all(o["done"] for o in G):
        k = min((m for m, o in enumerate(G) if not o["done"]), key=lambda m: G[m]["t"])
        o = G[k]
        tt, here, home = o["t"], o["here"], o["home"]
        if tt > CYCLE - 75:
            if np.hypot(here[0] - home[0], here[1] - home[1]) < 0.05:
                o["done"] = True
                continue
            d = float(np.hypot(home[0] - here[0], home[1] - here[1]))
            if clear(k, here, home, tt, tt + d / PACE + 0.6) or tt > CYCLE - 20:
                o["bouts"].append([tt, 2, here[0], here[1], home[0], home[1]])
                o["walk"] = (tt, tt + d / PACE + 0.6, here, home)
                o["t"] = tt + d / PACE + 0.6
                o["here"] = home
            else:
                o["bouts"].append([tt, 0, here[0], here[1], here[0], here[1]])
                o["t"] = tt + 6.0
            continue
        r = rng.random()
        if r < 0.5:
            o["bouts"].append([tt, 0, here[0], here[1], here[0], here[1]])
            o["t"] = tt + float(rng.uniform(15, 50))
            continue
        if r < 0.68:
            o["bouts"].append([tt, 1, here[0], here[1], here[0], here[1]])
            o["t"] = tt + float(rng.uniform(4, 9))
            continue
        to = None
        for _ in range(40):
            d = float(rng.uniform(1.0, 2.0)) if rng.random() < 0.45 else float(rng.uniform(3.0, 8.0))
            a = float(rng.uniform(0, 2 * np.pi))
            c = (here[0] + d * np.sin(a), here[1] + d * np.cos(a))
            dur = d / PACE + 0.6
            if np.hypot(c[0] - home[0], c[1] - home[1]) <= o["rad"] and segment_free(here, c) and clear(k, here, c, tt, tt + dur):
                to = c
                break
        if to is None:
            o["bouts"].append([tt, 0, here[0], here[1], here[0], here[1]])
            o["t"] = tt + 10.0
            continue
        dur = float(np.hypot(to[0] - here[0], to[1] - here[1])) / PACE + 0.6
        o["bouts"].append([tt, 2, here[0], here[1], to[0], to[1]])
        o["walk"] = (tt, tt + dur, here, to)
        o["t"] = tt + dur
        o["here"] = to
    animals = []
    for o in G:
        # a last graze to the loop's end (bout 0 again from there)
        if o["t"] < CYCLE:
            o["bouts"].append([o["t"], 0, o["home"][0], o["home"][1], o["home"][0], o["home"][1]])
        walks = [b for b in o["bouts"] if b[1] == 2]
        animals.append({"who": o["who"], "withers_m": o["size"], "antlers": o["antlers"], "home": [round(o["home"][0], 2), round(o["home"][1], 2)],
                        "radius_m": o["rad"], "loop_s": CYCLE,
                        "bouts": [[round(b[0], 2), b[1], round(b[2], 2), round(b[3], 2), round(b[4], 2), round(b[5], 2)] for b in o["bouts"]]})
        print(o["who"], "home", [round(x, 1) for x in o["home"]], "bouts", len(o["bouts"]), "walks", len(walks),
              "of 3 m or more", sum(1 for b in walks if np.hypot(b[4] - b[2], b[5] - b[3]) >= 3), "ends", round(o["t"]), "s")
    # from his start view: each elk's home as distance (m) and degrees off the view's middle (+ right), and the nearest
    # any bout place comes to the riders' trail
    ex, en, _ = START_EYE
    mid = np.degrees(np.arctan2(-np.sin(np.radians(START_HPF[0])), -np.cos(np.radians(START_HPF[0]))))
    seen_by = []
    for o in G:
        e, nn = o["home"]
        b = np.degrees(np.arctan2(nn - en, e - ex))
        P = [(q[2], q[3]) for q in o["bouts"]] + [(q[4], q[5]) for q in o["bouts"]]
        seen_by.append({"who": o["who"], "dist_m": round(float(np.hypot(e - ex, nn - en)), 1), "off_middle_deg": round(float((mid - b + 180) % 360 - 180), 1),
                        "least_dtrail_m": round(float(min(dtrail[int(round(q[0] - W0)), int(round(q[1] - S0))] for q in P)), 1)})
    return {"home": [home0[0], home0[1]], "animals": animals,
            "checks": {"open_cells_m2": int(ok.sum()), "home_dtrail_m": float(dtrail[int(home0[0] - W0), int(home0[1] - S0)]),
                       "from_start_view": seen_by}}


def main() -> None:
    args = sys.argv[1:]
    if "--places-only" not in args:
        model()
    if "--model-only" not in args:
        doc = places()
        OUT_JSON.write_text(json.dumps({
            "$comment": "Written by pipeline/wyoming_elk.py (its docstring is the manual); do not edit by hand.",
            "what": "the elk: each one's home in the gate's frame (east, north), its size and its loop of bouts [t0 s, kind 0 graze 1 look 2 walk, e0, n0, e1, n1]",
            **doc,
        }, separators=(",", ":")) + "\n")
        print("wrote", OUT_JSON)


if __name__ == "__main__":
    main()
