"""The musher and Jack on the Abisko island's sled, as glTF: real garments from open-licensed models, rigged,
posed onto the sled and baked to the island's vertex format.

    blender -b --python-exit-code 1 -P pipeline/abisko_figures.py -- site/public/_islands/abisko/figures.bin

(a binary glTF; named .bin so the folder's ignore rule keeps it out of git.)

Needs Blender (brew install --cask blender; for this pipeline only, never the site's build) and two Sketchfab
downloads (glTF archives, unzipped; see site/src/islands/SOURCES.md), under pipeline/terrain_cache/source/sketchfab/:
- arctic-explorer/: "Arctic Explorer Male Character" by chloerobyn, CC BY 4.0: a textured man in a canvas smock,
  insulated trousers, mukluk boots, leather mitts with fur cuffs, a knitted cap and a fur ruff round the face.
- black-puffy-jacket/: "men s black puffy jacket" by funlab117, CC BY 4.0: a hooded goose-down jacket, its
  baffles modelled as cloth (a garment simulator's drape).

The musher is the explorer as he is (less the man-hauling harness and the beard's alpha cards). Jack is the
explorer's trousers, boots, mitts and face under the down jacket, hood up, coloured as the expedition suit he
wore at Abisko (his photograph abisko-20250323-006: royal blue over black, a reflective band on the forearm).

What it does, per figure:
1. imports the parts, stands the man on the ground facing +x at his height;
2. finds his joints from the meshes (the boots, the trouser legs, the mitts, the eyes) and builds a small rig
   (hips, spine, chest, neck, head; clavicle, upper arm, forearm, hand; thigh, shin, foot);
3. weights it by bone heat on a watertight proxy of the whole figure (a voxel remesh) and carries the weights
   to every part by the nearest point of the proxy (so loose cloth follows the limb it hangs on);
4. poses it onto the sled by two-bone IK: the musher on the runner tails with his hands on the handlebar, Jack
   sitting on the reindeer skin with his legs out along the bag and his camera at his eye (the targets are the
   drawn figures' joints, dogs-sled.ts), and skins it (linear blend) in numpy; Jack's weight then settles onto
   the skin and his heels onto the bag (seat);
5. bakes the garments' textures to the vertices of a once-subdivided mesh: the albedo (sRGB to linear, the
   darkest cloth lifted so night never crushes it to black) and the normal map folded into the vertex normals
   (the cloth's folds and seams live in the shading, as the texture had them); the ruff's alpha cards are cut
   to their tufts and made two-sided;
6. writes a binary glTF: per figure one mesh, POSITION and NORMAL as floats, COLOR_0 as normalized unsigned
   shorts (rgb the linear albedo, alpha the material kind of dogs-sled.ts KIND as kind / 8).

The sled's frame (x forward, y up, z to the right, the origin under the middle of the basket) is glTF's frame
here, so the meshes drop straight onto the sled. Prints the musher's head frame and brow (the headlamp) and
Jack's eye (the camera), which dogs-sled.ts takes.
"""
import json
import math
import os
import struct
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "figures.glb"
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "terrain_cache", "source", "sketchfab")
EXPLORER = os.path.join(SRC, "arctic-explorer")
JACKET = os.path.join(SRC, "black-puffy-jacket")

# kinds, as figures.ts FIG (cloth, skin, the eyes, leather and rubber, fur)
CLOTH, SKIN, EYE, RUBBER, FUR = 0, 1, 2, 3, 6
# the darkest albedo anything may have (linear), the whole range lifted to it so the texture's variation stays:
# under the night sky and the lamp the folds of dark cloth on the side away from both must not crush to black
FLOOR = 0.05


def S(x, y, z):
    """the sled's frame (x fwd, y up, z right) to Blender's (z up)"""
    return Vector((x, -z, y))


def to_sled(v):
    return (v[0], v[2], -v[1])


FIGURES = {
    "musher": dict(
        stature=1.77,
        pelvis=(-1.28, 0.97, 0.0), chest=(-1.04, 1.38, 0.0), head=(-0.93, 1.6, 0.0), look=0.14,
        ankle=lambda s: (-1.2, 0.15, s * 0.26), knee_pole=(1.0, 0.1, 0.25), toe=(1.0, -0.05, 0.0),
        hand=lambda s, eye: (-0.905, 1.075, s * 0.2), elbow_pole=lambda s: (-0.6, -0.35, s * 1.0),
        # the wrist from the grip: behind the bar, so the mitt closes over it
        wrist=lambda s: (-0.07, 0.0, 0.0),
    ),
    # Jack in the long sit a passenger takes in a basket sled: on the reindeer skin, his legs out along the bag,
    # knees a little up and fallen out, heels resting on the bag before its front, toes up and turned out, leaning
    # a few degrees into the camera. (Round three sat him knees up, the pelvis at 0.66 over the skin's top at
    # 0.51: the hip bent about 130 degrees, which linear blend skinning cannot hold, so the seat of his trousers
    # folded up into the thigh and his bottom hung 6 cm over the skin; his review 3 saw it.) The
    # hips at 0.603 put the trousers' lowest point 1 cm into the skin and the heels 2 cm into the bag's top, which
    # seat() then settles onto them; the thighs' sections stay within a tenth of the standing leg's.
    "jack": dict(
        stature=1.8,
        pelvis=(-0.045, 0.603, 0.0), chest=(0.001, 1.043, 0.0), head=(0.055, 1.273, 0.0), look=0.03,
        ankle=lambda s: (0.755, 0.633, s * 0.15), knee_pole=(0.0, 1.0, 0.3), toe=lambda s: (0.8, 0.6, s * 0.25),
        # the camera's grip in the right mitt, the lens cradled in the left (relative to his right eye: the camera
        # of dogs-sled.ts is built from SLED.eye, 12 mm in front of the eyeball's centre)
        hand=lambda s, eye: (eye[0] + 0.085, eye[1] - 0.0585, eye[2] + 0.088) if s > 0 else (eye[0] + 0.165, eye[1] - 0.0885, eye[2] - 0.022),
        elbow_pole=lambda s: (0.1, -1.0, s * 0.9),
        # the wrists below and behind the grip and the lens, so the mitts hold the camera and do not swallow it
        wrist=lambda s: (-0.04, -0.07, 0.03) if s > 0 else (-0.07, -0.06, -0.02),
    ),
}


# ---------------------------------------------------------------- import

def clear():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)


def import_parts(path, strip_root=False):
    """the glTF's meshes with their world transforms applied, by node name (with `strip_root`, less the turn the
    viewer's root node gives the model)"""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    bpy.context.view_layer.update()
    new = [o for o in bpy.data.objects if o not in before]
    root = Matrix()
    if strip_root:
        r = next(o for o in new if o.name.startswith("Sketchfab_model"))
        root = r.matrix_world.inverted()
    parts = {}
    for o in new:
        if o.type == "MESH":
            me = o.data.copy()
            me.transform(root @ o.matrix_world)
            parts[o.name] = me
    for o in new:
        bpy.data.objects.remove(o)
    return parts


def verts(me):
    a = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", a)
    return a.reshape(-1, 3).astype(np.float64)


def set_verts(me, P):
    me.vertices.foreach_set("co", P.astype(np.float32).ravel())
    me.update()


def transform_all(parts, M):
    for me in parts.values():
        me.transform(M)
        me.update()


TEX = {}


def texture(path, size, alpha=False):
    """an image as a float array (rows from the bottom, as Blender's UVs), box-filtered down to `size`"""
    key = (path, size, alpha)
    if key in TEX:
        return TEX[key]
    im = bpy.data.images.load(path, check_existing=True)
    im.colorspace_settings.name = "Non-Color"
    w, h = im.size
    px = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    f = w // size
    px = px.reshape(size, f, size, f, 4)
    if alpha:
        # premultiplied, so a tuft's colour is not dragged toward the transparent background's
        a = px[..., 3:4]
        rgb = (px[..., :3] * a).mean(axis=(1, 3))
        cov = a.mean(axis=(1, 3))
        out = np.concatenate([rgb / np.maximum(cov, 1e-4), cov], axis=-1)
    else:
        out = px.mean(axis=(1, 3))
    bpy.data.images.remove(im)
    TEX[key] = out
    return out


def sample(img, uv):
    """bilinear, wrapping"""
    h, w = img.shape[:2]
    x = (uv[:, 0] % 1.0) * w - 0.5
    y = (uv[:, 1] % 1.0) * h - 0.5
    x0 = np.floor(x).astype(int)
    y0 = np.floor(y).astype(int)
    fx = (x - x0)[:, None]
    fy = (y - y0)[:, None]
    x0 %= w
    y0 %= h
    x1 = (x0 + 1) % w
    y1 = (y0 + 1) % h
    return (img[y0, x0] * (1 - fx) * (1 - fy) + img[y0, x1] * fx * (1 - fy) + img[y1, x0] * (1 - fx) * fy + img[y1, x1] * fx * fy)


def srgb_to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


# ---------------------------------------------------------------- mesh helpers

def subdivide(me, levels):
    """simple (shape-keeping) subdivision; UVs interpolate"""
    if levels <= 0:
        return me
    o = bpy.data.objects.new("tmp", me)
    bpy.context.collection.objects.link(o)
    m = o.modifiers.new("sub", "SUBSURF")
    m.subdivision_type = "SIMPLE"
    m.levels = m.render_levels = levels
    dg = bpy.context.evaluated_depsgraph_get()
    out = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
    bpy.data.objects.remove(o)
    return out


def decimate(me, ratio):
    if ratio >= 1:
        return me
    o = bpy.data.objects.new("tmp", me)
    bpy.context.collection.objects.link(o)
    m = o.modifiers.new("dec", "DECIMATE")
    m.ratio = ratio
    m.use_collapse_triangulate = True
    dg = bpy.context.evaluated_depsgraph_get()
    out = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
    bpy.data.objects.remove(o)
    return out


def mean_edge(me):
    P = verts(me)
    e = np.empty(len(me.edges) * 2, np.int32)
    me.edges.foreach_get("vertices", e)
    e = e.reshape(-1, 2)
    return float(np.linalg.norm(P[e[:, 0]] - P[e[:, 1]], axis=1).mean()) if len(e) else 0.0


def cut_cards(me, img, centres, keep=0.42):
    """alpha cards to opaque tufts: subdivided once, the faces whose texels are empty dropped, and each vertex on
    a thin edge of the hair drawn in toward the hair beside it by how empty it is, so a tuft tapers to its tips;
    each face turned to face out from the nearest of `centres` (the head, the wrists), so one side serves"""
    me = subdivide(me, 1)
    bm = bmesh.new()
    bm.from_mesh(me)
    # the ruff round the face only: the cuffs' cards, at 1.5 m, read as crumpled foil round the wrists
    head = Vector(centres[0])
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if (f.calc_center_median() - head).length > 0.3], context="FACES")
    bm.verts.ensure_lookup_table()
    uvl = bm.loops.layers.uv.active
    lv, uv = [], []
    for f in bm.faces:
        for l in f.loops:
            lv.append(l.vert.index)
            uv.append((l[uvl].uv.x, l[uvl].uv.y))
    lv = np.array(lv)
    cov = sample(img, np.array(uv))[:, 3]
    a = np.zeros(len(bm.verts))
    n = np.zeros(len(bm.verts))
    np.add.at(a, lv, cov)
    np.add.at(n, lv, 1)
    a /= np.maximum(n, 1)
    gone = [f for f in bm.faces if max(a[v.index] for v in f.verts) < keep]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bm.verts.ensure_lookup_table()
    moves = {}
    for v in bm.verts:
        if a[v.index] >= keep or not v.link_faces:
            continue
        strong = [e.other_vert(v) for e in v.link_edges if a[e.other_vert(v).index] >= keep]
        if strong:
            c = sum((s.co for s in strong), Vector()) / len(strong)
            moves[v] = v.co.lerp(c, 0.85 * (1 - a[v.index] / keep))
    for v, co in moves.items():
        v.co = co
    C = [Vector(c) for c in centres]
    flip = []
    for f in bm.faces:
        m = f.calc_center_median()
        ref = min(C, key=lambda c: (c - m).length)
        if f.normal.dot(m - ref) < 0:
            flip.append(f)
    bmesh.ops.reverse_faces(bm, faces=flip)
    out = bpy.data.meshes.new("cards")
    bm.to_mesh(out)
    bm.free()
    return out


# ---------------------------------------------------------------- the rig

BONES = ["hips", "spine", "chest", "neck", "head",
         "clav.L", "upper.L", "fore.L", "hand.L", "thigh.L", "shin.L", "foot.L",
         "clav.R", "upper.R", "fore.R", "hand.R", "thigh.R", "shin.R", "foot.R"]
PARENT = {"spine": "hips", "chest": "spine", "neck": "chest", "head": "neck",
          "clav": "chest", "upper": "clav", "fore": "upper", "hand": "fore", "thigh": "hips", "shin": "thigh", "foot": "shin"}


def landmarks(parts, side_of):
    """joints from the meshes, the man standing at z = 0 facing +x, his left at +y"""
    J = {}
    allp = np.concatenate([verts(me) for me in parts.values()])
    top = verts(parts["head"])[:, 2].max()
    H = top
    for s, name in ((1, "L"), (-1, "R")):
        B = verts(parts["boots"])
        B = B[np.sign(B[:, 1]) == s]
        band = B[(B[:, 2] > 0.06) & (B[:, 2] < 0.13)]
        ankle = Vector((np.percentile(band[:, 0], 35), band[:, 1].mean(), 0.085))
        T = verts(parts["trousers"])
        T = T[np.sign(T[:, 1]) == s]
        def leg(z, w=0.02):
            sl = T[np.abs(T[:, 2] - z) < w]
            return Vector((sl[:, 0].mean(), sl[:, 1].mean(), z))
        knee = leg(0.285 * H)
        knee.x += 0.015
        crotch = leg(0.46 * H)
        hip = Vector((crotch.x, crotch.y * 0.85, 0.525 * H))
        G = verts(parts["gloves"])
        G = G[np.sign(G[:, 1]) == s]
        c = G.mean(axis=0)
        u, sv, vt = np.linalg.svd(G - c, full_matrices=False)
        ax = vt[0] if vt[0][2] > 0 else -vt[0]
        t = (G - c) @ ax
        wrist = Vector(G[t > np.percentile(t, 82)].mean(axis=0))
        tip = Vector(G[t < np.percentile(t, 8)].mean(axis=0))
        shoulder = Vector((0.0, s * 0.175 * H / 1.77, 0.815 * H))
        J["ankle." + name], J["knee." + name], J["hip." + name] = ankle, knee, hip
        J["wrist." + name], J["tip." + name], J["shoulder." + name] = wrist, tip, shoulder
        J["ball." + name] = ankle + Vector((0.14, 0, -0.06))
    E = verts(parts["eyes"])
    J["eye"] = Vector(E.mean(axis=0))
    # his right eye (at -y), the one at the viewfinder
    J["eye.R"] = Vector(E[E[:, 1] < J["eye"].y].mean(axis=0))
    T = allp[np.abs(allp[:, 2] - 0.72 * H) < 0.02]
    J["pelvis"] = (J["hip.L"] + J["hip.R"]) / 2
    J["chest"] = Vector((T[:, 0].mean() if len(T) else 0, 0, 0.72 * H))
    J["neckbase"] = Vector((J["chest"].x - 0.01, 0, 0.835 * H))
    J["headbase"] = Vector((J["eye"].x - 0.085, 0, J["eye"].z - 0.07))
    J["top"] = Vector((J["eye"].x - 0.07, 0, H))
    for name in ("L", "R"):
        sh, wr = J["shoulder." + name], J["wrist." + name]
        J["shoulder." + name].x = J["chest"].x
        J["elbow." + name] = sh.lerp(wr, 0.5) + Vector((-0.025, 0, 0))
    return J


def build_rig(J):
    arm = bpy.data.armatures.new("rig")
    rig = bpy.data.objects.new("rig", arm)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.edit_bones
    def bone(name, a, b, parent=None, connect=False):
        e = eb.new(name)
        e.head, e.tail = a, b
        if parent:
            e.parent = eb[parent]
            e.use_connect = connect
        return e
    bone("hips", J["pelvis"], J["pelvis"] + Vector((0, 0, 0.08)))
    bone("spine", J["pelvis"] + Vector((0, 0, 0.0)), J["chest"], "hips")
    bone("chest", J["chest"], J["neckbase"], "spine", True)
    bone("neck", J["neckbase"], J["headbase"], "chest", True)
    bone("head", J["headbase"], J["top"], "neck", True)
    for n in ("L", "R"):
        bone("clav." + n, J["neckbase"] + Vector((0, 0, -0.03)), J["shoulder." + n], "chest")
        bone("upper." + n, J["shoulder." + n], J["elbow." + n], "clav." + n, True)
        bone("fore." + n, J["elbow." + n], J["wrist." + n], "upper." + n, True)
        bone("hand." + n, J["wrist." + n], J["tip." + n], "fore." + n, True)
        bone("thigh." + n, J["hip." + n], J["knee." + n], "hips")
        bone("shin." + n, J["knee." + n], J["ankle." + n], "thigh." + n, True)
        bone("foot." + n, J["ankle." + n], J["ball." + n], "shin." + n, True)
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def heat_weights(rig, proxy_meshes):
    """bone heat on a watertight proxy of the figure: an array (proxy vertices x bones) and the proxy's BVH"""
    o = bpy.data.objects.new("proxy", bpy.data.meshes.new("proxy"))
    bpy.context.collection.objects.link(o)
    bm = bmesh.new()
    for me in proxy_meshes:
        bm.from_mesh(me)
    bm.to_mesh(o.data)
    bm.free()
    rm = o.modifiers.new("rm", "REMESH")
    rm.mode = "VOXEL"
    rm.voxel_size = 0.012
    dec = o.modifiers.new("dec", "DECIMATE")
    dec.ratio = 0.35
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
    o.modifiers.clear()
    o.data = me
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    names = {g.index: g.name for g in o.vertex_groups}
    W = np.zeros((len(me.vertices), len(BONES)))
    for v in me.vertices:
        for g in v.groups:
            n = names[g.group]
            if n in BONES:
                W[v.index, BONES.index(n)] = g.weight
    empty = int((W.sum(axis=1) < 1e-6).sum())
    print(f"PROXY {len(me.vertices)} verts, {empty} unweighted")
    # unweighted proxy vertices take their neighbours' weights
    if empty:
        e = np.empty(len(me.edges) * 2, np.int32)
        me.edges.foreach_get("vertices", e)
        e = e.reshape(-1, 2)
        for _ in range(30):
            z = W.sum(axis=1) < 1e-6
            if not z.any():
                break
            acc = np.zeros_like(W)
            np.add.at(acc, e[:, 0], W[e[:, 1]])
            np.add.at(acc, e[:, 1], W[e[:, 0]])
            W[z] = acc[z]
    W /= np.maximum(W.sum(axis=1, keepdims=True), 1e-9)
    me.calc_loop_triangles()
    P = verts(me)
    tris = np.array([t.vertices[:] for t in me.loop_triangles])
    bvh = BVHTree.FromPolygons([Vector(p) for p in P], [tuple(t) for t in tris])
    o.parent = None
    return W, bvh, P, tris


def carry_weights(me, W, bvh, P, tris, only=None):
    """each vertex takes the proxy's weights at its nearest point (barycentric)"""
    V = verts(me)
    out = np.zeros((len(V), len(BONES)))
    for i, p in enumerate(V):
        loc, nrm, fi, d = bvh.find_nearest(Vector(p))
        a, b, c = P[tris[fi]]
        v0, v1, v2 = b - a, c - a, np.array(loc) - a
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        den = d00 * d11 - d01 * d01 or 1e-12
        y = (d11 * d20 - d01 * d21) / den
        z = (d00 * d21 - d01 * d20) / den
        x = 1 - y - z
        out[i] = W[tris[fi][0]] * x + W[tris[fi][1]] * y + W[tris[fi][2]] * z
    if only is not None:
        out[:] = 0
        for b, w in only.items():
            out[:, BONES.index(b)] = w
    out /= np.maximum(out.sum(axis=1, keepdims=True), 1e-9)
    return out


# ---------------------------------------------------------------- posing (two-bone IK and aims, as before)

def update():
    bpy.context.view_layer.update()


def aim(rig, name, target):
    pb = rig.pose.bones[name]
    mw = rig.matrix_world
    head, tail = mw @ pb.head, mw @ pb.tail
    q = (tail - head).normalized().rotation_difference((target - head).normalized())
    R = mw.to_3x3().normalized()
    rot = R.inverted() @ q.to_matrix() @ R @ pb.matrix.to_3x3()
    M = rot.to_4x4()
    M.translation = pb.matrix.translation
    pb.matrix = M
    update()


def world_head(rig, name):
    return rig.matrix_world @ rig.pose.bones[name].head


def world_tail(rig, name):
    return rig.matrix_world @ rig.pose.bones[name].tail


def two_bone(a, t, l1, l2, pole):
    d = t - a
    dist = max(1e-3, min(d.length, (l1 + l2) * 0.999))
    dn = d.normalized()
    cos_a = max(-1.0, min(1.0, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)))
    p = pole - dn * pole.dot(dn)
    p.normalize()
    return a + dn * (l1 * cos_a) + p * (l1 * math.sqrt(max(0.0, 1 - cos_a * cos_a))), a + dn * dist


def pose(rig, f, J):
    """returns the eye's posed position (the eye rides the head bone)"""
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="POSE")
    hips = (world_head(rig, "thigh.L") + world_head(rig, "thigh.R")) / 2
    rig.location += S(*f["pelvis"]) - hips
    update()
    pelvis, chest, head = S(*f["pelvis"]), S(*f["chest"]), S(*f["head"])
    torso = (chest - pelvis).normalized()
    aim(rig, "spine", world_head(rig, "spine") + torso)
    aim(rig, "chest", world_head(rig, "chest") + torso)
    aim(rig, "neck", head)
    look = f["look"]
    aim(rig, "head", world_head(rig, "head") + S(math.sin(look), math.cos(look), 0))
    hb = rig.pose.bones["head"]
    rest_eye = rig.data.bones["head"].matrix_local.inverted() @ J["eye.R"]
    eye = rig.matrix_world @ hb.matrix @ rest_eye
    eye_s = to_sled(eye)
    seg = lambda b: rig.data.bones[b].length
    for n, s in (("L", -1), ("R", 1)):
        # the character's left is the sled's -z
        hip = world_head(rig, "thigh." + n)
        kp = f["knee_pole"]
        knee, ankle = two_bone(hip, S(*f["ankle"](s)), seg("thigh." + n), seg("shin." + n), S(kp[0], kp[1], s * kp[2]))
        aim(rig, "thigh." + n, knee)
        aim(rig, "shin." + n, ankle)
        toe = f["toe"](s) if callable(f["toe"]) else f["toe"]
        aim(rig, "foot." + n, world_head(rig, "foot." + n) + S(*toe))
        sh = world_head(rig, "upper." + n)
        hand = S(*f["hand"](s, eye_s)) + S(*f["wrist"](s))
        elbow, wrist = two_bone(sh, hand, seg("upper." + n), seg("fore." + n), S(*f["elbow_pole"](s)))
        aim(rig, "upper." + n, elbow)
        aim(rig, "fore." + n, wrist)
        aim(rig, "hand." + n, wrist + (wrist - elbow).normalized())
    bpy.ops.object.mode_set(mode="OBJECT")
    return eye


# Jack's seat: what he sits and rests on, the packed bag and the reindeer skin over it (dogs-sled.ts, the sled's frame)
SLED_BAG = dict(x0=-0.6, x1=0.8, y=0.355, h=0.29, w=0.47)
SLED_SKIN = dict(x0=-0.22, x1=0.62, y0=0.497, y1=0.487, h=0.03, w=0.5)
# how far his weight presses the cloth into the skin's fur (and the boots' heels into the bag), and the contact's
# soft shoulder (metres)
SEAT_PRESS, SEAT_SOFT = 0.004, 0.008


def sled_top(x, z):
    """the top of the bag or of the skin at (x, z), -1 off both: the bag's sag, its wobble and its rounded ends as
    dogs-sled.ts sweeps them"""
    b = SLED_BAG
    t = np.clip((x - b["x0"]) / (b["x1"] - b["x0"]), 0, 1)
    a = np.minimum(t, 1 - t) * (b["x1"] - b["x0"])
    size = 0.62 + 0.38 * np.sqrt(np.maximum(0, 1 - (1 - np.minimum(1, a / 0.05)) ** 2))
    sag = 0.025 * np.exp(-(((x - 0.25) / 0.22) ** 2))
    bag = b["y"] - sag * 0.5 + 0.006 * np.sin(x * 23) + b["h"] / 2 * size
    bag = np.where((x >= b["x0"]) & (x <= b["x1"]) & (np.abs(z) < b["w"] / 2), bag, -1)
    k = SLED_SKIN
    u = (x - k["x0"]) / (k["x1"] - k["x0"])
    skin = np.where((u >= 0) & (u <= 1) & (np.abs(z) < k["w"] / 2), k["y0"] + (k["y1"] - k["y0"]) * u + k["h"] / 2, -1)
    return np.maximum(bag, skin)


def seat(me):
    """his weight on the skin: whatever the pose sinks into the skin or the bag comes up onto it, pressed a few
    millimetres into the fur with a soft shoulder (a softplus, so the cloth keeps its order and never folds), so the
    seat and the heels flatten where they bear and nothing shows through. Linear blend skinning gives a seated
    figure a round bottom that touches at a point; a real one spreads."""
    P = verts(me)
    x, y, z = P[:, 0], P[:, 2], -P[:, 1]
    floor = sled_top(x, z) - SEAT_PRESS
    d = y - floor
    soft = SEAT_SOFT * np.log1p(np.exp(np.minimum(d / SEAT_SOFT, 30)))
    P[:, 2] = np.where((floor > 0) & (d < 6 * SEAT_SOFT), floor + soft, y)
    set_verts(me, P)


def skin(me, Wv, rig):
    """linear blend skinning of a rest mesh by the posed rig"""
    V = verts(me)
    Vh = np.concatenate([V, np.ones((len(V), 1))], axis=1)
    out = np.zeros_like(V)
    for i, b in enumerate(BONES):
        w = Wv[:, i]
        if not w.any():
            continue
        M = rig.matrix_world @ rig.pose.bones[b].matrix @ rig.data.bones[b].matrix_local.inverted()
        M = np.array(M)
        out += w[:, None] * (Vh @ M.T)[:, :3]
    set_verts(me, out)


# ---------------------------------------------------------------- baking to vertices

def grade(col, target, ref, lo=0.85, hi=0.45):
    """a garment's albedo set to a real value with the texture's variation kept: the luminance's median `ref` goes to
    `target`, what is darker keeps nearly all its spread (power `lo`), what is lighter (frost, salt, wear) is pressed
    toward the median (power `hi`); each vertex keeps its own chroma"""
    lum = col @ LUM
    r = np.maximum(lum, 1e-5) / ref
    r2 = np.where(r < 1, r ** lo, r ** hi)
    out = col * (target * r2 / np.maximum(lum, 1e-5))[:, None]
    # the texture's near-black texels (its own painted fold shadows and the seams' padding) are lifted toward the
    # garment's median colour: the folds' shade is the light's and the ao's job now, and a canvas is never black
    # (left as they were, a fifth of the smock's texels sat under 0.01 and crushed to black at 1.5 m)
    med = np.median(out, axis=0)
    med = med * (target / max(float(med @ LUM), 1e-5))
    w = (np.clip(1 - r2, 0, 1) ** 2 * DARK_LIFT)[:, None]
    return out * (1 - w) + med * w


def one_cloth(col, lo=0.12, hi=0.35):
    """a garment's colour made one cloth's: a texel whose colour (its rgb over its own luminance) strays from the
    garment's median colour by more than `lo` is drawn back to it, wholly by `hi`, its luminance kept. The smock's
    sleeve carries a compass badge and a flag patch and its elbows two green patches, each a few centimetres across:
    baked to vertices 12 mm apart they came out as a smear of orange and green on the sleeve (Oct 9, b9a)"""
    lum = np.maximum(col @ LUM, 1e-5)[:, None]
    c = col / lum
    m = np.median(c, axis=0)
    d = np.linalg.norm(c - m, axis=1)
    w = np.clip((d - lo) / (hi - lo), 0, 1)
    w = (w * w * (3 - 2 * w))[:, None]
    return col * (1 - w) + m * lum * w


LUM = np.array([0.2126, 0.7152, 0.0722])
# how far the darkest texels are lifted toward the garment's median colour (a black texel ends at this share of it)
DARK_LIFT = 0.3
# what a garment's albedo is set to (linear luminance, the median), and the part whose texture's median it is set
# from (so a collar and its smock, cut from one canvas, keep one colour); parts not named keep the texture's own
# values with the floor under them. Measured from figures.bin before (Oct 8): the smock's median was 0.084 after the
# floor (0.036 in the texture), the trousers' about the same, the face read as cloth. A third number keeps that share
# of the colour's saturation: the musher's trousers are a strong mustard in the texture, which under the aurora's
# cyan light fell to an olive black with no form (Oct 9, b9a); at half it is a dark khaki that reads as cloth.
GRADE = {
    "musher": {"jacket": (0.2, "jacket"), "neck": (0.2, "jacket"), "trousers": (0.11, "trousers", 0.5),
               "hat": (0.12, "hat"), "ties": (0.12, "hat"), "head": (0.25, "head")},
    "jack": {"head": (0.25, "head")},
}
REF = {}


def bake(me, colour, normal=None, kind=CLOTH, tint=None, graded=None):
    """per vertex: linear albedo and kind (rgba), and the normal with the normal map folded in; `graded` is
    (target, the part whose median it is set from, this part's name), see GRADE"""
    if any(len(p.vertices) > 4 for p in me.polygons):
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        bm.to_mesh(me)
        bm.free()
    me.calc_loop_triangles()
    n = len(me.vertices)
    nl = len(me.loops)
    lv = np.empty(nl, np.int32)
    me.loops.foreach_get("vertex_index", lv)
    uv = np.empty(nl * 2, np.float32)
    me.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2).astype(np.float64)
    cnt = np.bincount(lv, minlength=n)[:, None].astype(np.float64)
    if isinstance(colour, np.ndarray):
        c = srgb_to_linear(np.clip(sample(colour, uv)[:, :3], 0, 1))
        col = np.zeros((n, 3))
        np.add.at(col, lv, c)
        col /= np.maximum(cnt, 1)
    else:
        col = np.tile(np.array(colour, np.float64), (n, 1))
    if tint is not None:
        col = tint(col, verts(me))
    if graded is not None:
        target, ref, own, sat = graded
        if ref == own:
            REF[own] = float(np.median(col @ LUM))
        col = grade(col, target, REF[ref])
        if own != "head":
            col = one_cloth(col)
        if sat != 1:
            lum = (col @ LUM)[:, None]
            col = np.maximum(lum + (col - lum) * sat, 0)
    else:
        col = FLOOR + col * (1 - FLOOR)
    # normals
    sn = np.empty(nl * 3, np.float32)
    me.calc_normals_split() if hasattr(me, "calc_normals_split") else None
    me.corner_normals.foreach_get("vector", sn) if hasattr(me, "corner_normals") else me.loops.foreach_get("normal", sn)
    N = sn.reshape(-1, 3).astype(np.float64)
    if normal is not None:
        me.calc_tangents()
        T = np.empty(nl * 3, np.float32)
        me.loops.foreach_get("tangent", T)
        T = T.reshape(-1, 3).astype(np.float64)
        sg = np.empty(nl, np.float32)
        me.loops.foreach_get("bitangent_sign", sg)
        B = np.cross(N, T) * sg[:, None]
        t = sample(normal, uv)[:, :3] * 2 - 1
        N = T * t[:, :1] + B * t[:, 1:2] + N * t[:, 2:3]
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    nv = np.zeros((n, 3))
    np.add.at(nv, lv, N)
    # a vertex whose corners face opposite ways (two-sided cloth panels sewn on one vertex) cancels out: it takes
    # the mesh's own vertex normal
    ln = np.linalg.norm(nv, axis=1)
    weak = ln < 0.3 * cnt[:, 0]
    if weak.any():
        vn = np.empty(n * 3, np.float32)
        me.vertices.foreach_get("normal", vn)
        nv[weak] = vn.reshape(-1, 3)[weak]
    nv /= np.maximum(np.linalg.norm(nv, axis=1, keepdims=True), 1e-9)
    rgba = np.concatenate([col, np.full((n, 1), kind / 8.0)], axis=1)
    return rgba, nv


# ---------------------------------------------------------------- ambient occlusion

AO_RAYS, AO_REACH = 16, 0.35


def bake_ao(P, N, I, blocks):
    """per vertex, the share of its sky that its own figure leaves open within AO_REACH: AO_RAYS cosine-weighted rays
    (four rings of four, turned by a hash of the vertex) cast from just off the surface against the figure's faces
    (`blocks`, a mask on the triangles: the fur's cards are left out, being thin and half open). Cast about the normal
    and about its opposite, keeping the more open: a cloth panel's winding may face it inward, and the people are
    drawn two-sided. Smoothed twice over the mesh's edges (sixteen rays are coarse)."""
    T = I[blocks]
    bvh = BVHTree.FromPolygons([Vector(p) for p in P], [tuple(int(x) for x in t) for t in T])
    k = np.arange(AO_RAYS)
    u = ((k % 4) + 0.5) / 4
    v = ((k // 4) + 0.5) / 4
    # cosine-weighted: radius sqrt(u), angle 2 pi (v + u / 4) (the rings staggered)
    r = np.sqrt(u)
    a = 2 * np.pi * (v + u / 4)
    local = np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(np.maximum(0, 1 - u))], axis=1)
    out = np.empty(len(P))
    for i in range(len(P)):
        n = N[i]
        if not np.all(np.isfinite(n)) or np.linalg.norm(n) < 1e-6:
            out[i] = 1.0
            continue
        t = np.cross(n, (1.0, 0.0, 0.0) if abs(n[0]) < 0.9 else (0.0, 1.0, 0.0))
        t /= np.linalg.norm(t)
        b = np.cross(n, t)
        turn = (i * 0.6180339887) % 1.0 * 2 * np.pi
        c, sn = math.cos(turn), math.sin(turn)
        t, b = t * c + b * sn, b * c - t * sn
        best = 0
        for sgn in (1, -1):
            D = local[:, :1] * t + local[:, 1:2] * b + local[:, 2:3] * (n * sgn)
            o = P[i] + n * sgn * 0.003
            free = 0
            for d in D:
                dv = Vector(d)
                if bvh.ray_cast(Vector(o) + dv * 0.004, dv, AO_REACH)[0] is None:
                    free += 1
            best = max(best, free)
            if best == AO_RAYS:
                break
        out[i] = best / AO_RAYS
    e = np.concatenate([I[:, [0, 1]], I[:, [1, 2]], I[:, [2, 0]]])
    for _ in range(2):
        acc = out.copy()
        cnt = np.ones(len(P))
        np.add.at(acc, e[:, 0], out[e[:, 1]])
        np.add.at(cnt, e[:, 0], 1)
        np.add.at(acc, e[:, 1], out[e[:, 0]])
        np.add.at(cnt, e[:, 1], 1)
        out = acc / cnt
    return out


# ---------------------------------------------------------------- the figures

def reduce(me, rgba, nv, ratio):
    """fewer vertices once the textures are baked: the albedo and the folded normals ride the collapse"""
    if ratio >= 1:
        return me, rgba, nv
    ca = me.attributes.new("bake_c", "FLOAT_COLOR", "POINT")
    ca.data.foreach_set("color", rgba.astype(np.float32).ravel())
    na = me.attributes.new("bake_n", "FLOAT_VECTOR", "POINT")
    na.data.foreach_set("vector", nv.astype(np.float32).ravel())
    me = decimate(me, ratio)
    n = len(me.vertices)
    c = np.empty(n * 4, np.float32)
    me.attributes["bake_c"].data.foreach_get("color", c)
    v = np.empty(n * 3, np.float32)
    me.attributes["bake_n"].data.foreach_get("vector", v)
    v = v.reshape(-1, 3).astype(np.float64)
    v /= np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)
    c = c.reshape(-1, 4).astype(np.float64)
    c[:, 3] = np.round(c[:, 3] * 8) / 8
    return me, c, v


def explorer(stature):
    """the explorer's parts, standing at z = 0, facing +x, scaled to `stature` (crown of the head)"""
    raw = import_parts(os.path.join(EXPLORER, "scene.gltf"))
    pick = {"boots": "Boots_LP", "ties": "ButtonTies_LP", "ruffbase": "CollarBase_LP", "eyes": "Eyes_LP", "fur": "Fur_LP",
            "gloves": "Gloves_LP", "hat": "Hat_LP", "head": "Head_LP", "jacket": "Jacket_LP", "neck": "JacketNeck_LP",
            "trousers": "Trousers_LP"}
    parts = {}
    for k, pre in pick.items():
        parts[k] = next(me for name, me in raw.items() if name.startswith(pre))
    allp = np.concatenate([verts(me) for me in parts.values()])
    floor = verts(parts["boots"])[:, 2].min()
    crown = verts(parts["head"])[:, 2].max()
    s = stature / (crown - floor)
    e = verts(parts["eyes"]).mean(axis=0)
    h = verts(parts["head"]).mean(axis=0)
    yaw = math.atan2(e[1] - h[1], e[0] - h[0])
    c = verts(parts["trousers"]).mean(axis=0)
    M = Matrix.Rotation(-yaw, 4, "Z") @ Matrix.Scale(s, 4) @ Matrix.Translation(Vector((-c[0], -c[1], -floor)))
    transform_all(parts, M)
    return parts


def jacket_parts():
    raw = import_parts(os.path.join(JACKET, "scene.gltf"), strip_root=True)
    bm = bmesh.new()
    for me in raw.values():
        bm.from_mesh(me)
    me = bpy.data.meshes.new("puffy")
    bm.to_mesh(me)
    bm.free()
    return me


def fit_jacket(me, J):
    """the down jacket onto the explorer's body: its up, its front, its size by the shoulders, its collar at his neck"""
    P = verts(me)
    # as downloaded (less the viewer's turn) the jacket hangs along -y with its front to -z: turned to stand
    # along +z facing +x, his left at +y
    Q = np.stack([-P[:, 2], P[:, 0], -P[:, 1]], axis=1)
    Q -= np.array([np.median(Q[:, 0]), (Q[:, 1].max() + Q[:, 1].min()) / 2, 0])
    # size: the sleeve ends (the extremes in y) to the explorer's wrists
    span = np.percentile(Q[:, 1], 99.7) - np.percentile(Q[:, 1], 0.3)
    target = (J["wrist.L"] - J["wrist.R"]).length + 0.06
    k = target / span
    Q *= k
    # height: the shoulders' line (the highest sleeve points) to the explorer's shoulders
    body = Q[np.abs(Q[:, 1]) < 0.12]
    hood_top = body[:, 2].max()
    dz = (J["top"].z + 0.03) - hood_top
    Q[:, 2] += dz
    Q[:, 0] += J["chest"].x - np.median(body[:, 0]) - 0.005
    set_verts(me, Q)
    print(f"JACKET fitted: scale {k:.3f}, span {span * k:.3f} m, hood top {hood_top + dz:.3f}")
    return me


def blue_suit(W):
    """Jack's colours on the down jacket by the bone each vertex rides: blue body and upper sleeves, black forearms
    with a reflective band, black hood and collar"""
    fore = W[:, BONES.index("fore.L")] + W[:, BONES.index("fore.R")] + W[:, BONES.index("hand.L")] + W[:, BONES.index("hand.R")]
    hood = W[:, BONES.index("head")] + W[:, BONES.index("neck")]
    def tint(col, V):
        lum = col.mean(axis=1, keepdims=True)
        shade = np.clip(lum / max(np.median(lum), 1e-4), 0.6, 1.4)
        blue = np.array([0.028, 0.05, 0.3])
        black = np.array([0.034, 0.035, 0.04])
        out = np.where((fore > 0.5)[:, None] | (hood > 0.55)[:, None], black, blue) * shade
        return out
    return tint


def build(name, f):
    clear()
    jack = name == "jack"
    parts = explorer(f["stature"])
    J = landmarks(parts, None)
    rig = build_rig(J)
    tex = lambda m, kind="baseColor", size=1024: texture(os.path.join(EXPLORER, "textures", f"{m}_{kind}.png"), size)
    body_keys = ["boots", "trousers", "gloves", "head", "hat", "jacket", "ruffbase"]
    proxy = [parts[k] for k in body_keys]
    puffy = None
    if jack:
        # (the proxy stays the explorer's whole figure: the down jacket lies inside his smock, and takes the
        # weights of the smock's surface nearest it)
        puffy = fit_jacket(jacket_parts(), J)
    if os.environ.get("FIGURES_DEBUG") == "rest":
        for k, me in list(parts.items()) + ([("puffy", puffy)] if puffy else []):
            o = bpy.data.objects.new(k, me)
            bpy.context.collection.objects.link(o)
        bpy.ops.wm.save_as_mainfile(filepath=OUT + ".rest.blend")
        sys.exit(0)
    W, bvh, P, tris = heat_weights(rig, proxy)
    # what each figure wears, with its texture, subdivision and kind
    # (part, texture, subdivision levels before the bake, the share kept after it, kind)
    plan = [("boots", "TrousersHatBoots", 0, 1, RUBBER), ("trousers", "TrousersHatBoots", 1, 0.32, CLOTH),
            ("gloves", "JacketGloves", 1, 0.6, RUBBER), ("head", "Face", 0, 0.6, SKIN), ("eyes", "JacketGloves", 0, 0.5, EYE)]
    if not jack:
        plan += [("jacket", "JacketGloves", 1, 0.5, CLOTH), ("neck", "JacketGloves", 0, 1, CLOTH), ("hat", "TrousersHatBoots", 1, 0.5, CLOTH),
                 ("ruffbase", "Face", 1, 1, FUR), ("ties", "TrousersHatBoots", 0, 0.25, CLOTH), ("fur", None, 0, 1, FUR)]
    eye = pose(rig, f, J)
    out_P, out_N, out_C, out_I, out_F = [], [], [], [], []
    spans = []
    base = 0
    rigid = {"gloves": None, "eyes": {"head": 1.0}, "hat": {"head": 1.0}}
    posed = {}
    for key, mat, sub, ratio, kind in plan:
        if jack and key == "gloves":
            G = verts(parts[key])
            for n in ("L", "R"):
                w = np.array(J["wrist." + n])
                side = np.sign(G[:, 1]) == (1 if n == "L" else -1)
                G[side] = w + (G[side] - w) * 0.74
            set_verts(parts[key], G)
        me = subdivide(parts[key], sub)
        if key == "fur":
            me = cut_cards(me, texture(os.path.join(EXPLORER, "textures", "NewFur_baseColor.png"), 1024, alpha=True),
                           [J["headbase"].lerp(J["top"], 0.4), J["wrist.L"], J["wrist.R"]], keep=0.6)
        Wv = carry_weights(me, W, bvh, P, tris, only=rigid.get(key))
        skin(me, Wv, rig)
        if jack:
            seat(me)
        tint = None
        if jack and key in ("trousers", "boots", "gloves"):
            dark = {"trousers": (0.034, 0.035, 0.04), "boots": (0.045, 0.042, 0.04), "gloves": (0.036, 0.036, 0.04)}[key]
            tint = (lambda d: lambda col, V: np.array(d) * np.clip(col.mean(axis=1, keepdims=True) / max(np.median(col.mean(axis=1)), 1e-4), 0.6, 1.4))(dark)
        if key == "fur":
            img = texture(os.path.join(EXPLORER, "textures", "NewFur_baseColor.png"), 1024, alpha=True)
            rgba, nv = bake(me, img, None, kind)
            # hair cards shade as the volume they make, not as flakes: their normals turned out from the head and
            # the wrists they stand round
            pp = lambda b, p: np.array(rig.matrix_world @ rig.pose.bones[b].matrix @ rig.data.bones[b].matrix_local.inverted() @ p)
            C = np.array([pp("head", J["headbase"].lerp(J["top"], 0.4)), pp("hand.L", J["wrist.L"]), pp("hand.R", J["wrist.R"])])
            V = verts(me)
            d = V[:, None, :] - C[None]
            k = np.argmin(np.linalg.norm(d, axis=2), axis=1)
            radial = d[np.arange(len(V)), k]
            radial /= np.maximum(np.linalg.norm(radial, axis=1, keepdims=True), 1e-9)
            nv = radial * 0.75 + nv * 0.25
            nv /= np.maximum(np.linalg.norm(nv, axis=1, keepdims=True), 1e-9)
        else:
            g = GRADE[name].get(key)
            rgba, nv = bake(me, tex(mat), tex(mat, "normal"), kind, tint, g and (g[0], g[1], key, g[2] if len(g) > 2 else 1))
        me, rgba, nv = reduce(me, rgba, nv, ratio)
        posed[key] = me
        me.calc_loop_triangles()
        I = np.array([t.vertices[:] for t in me.loop_triangles], np.int64)
        out_P.append(verts(me)); out_N.append(nv); out_C.append(rgba); out_I.append(I + base); out_F.append(np.full(len(I), key == "fur"))
        spans.append((key, base, base + len(me.vertices)))
        base += len(me.vertices)
        L = rgba[:, :3] @ LUM
        print(f"  {name} {key}: {len(me.vertices)} verts {len(I)} tris, edge {mean_edge(me) * 1000:.1f} mm, "
              f"albedo p5 {np.percentile(L, 5):.3f} p50 {np.median(L):.3f} p95 {np.percentile(L, 95):.3f}")
    if jack:
        me = decimate(puffy, 0.36)
        Wv = carry_weights(me, W, bvh, P, tris)
        skin(me, Wv, rig)
        seat(me)
        # the jacket's own shading is its modelled baffles; its texture is a flat black, so the colour is set here
        rgba, nv = bake(me, (0.04, 0.04, 0.045), None, CLOTH, blue_suit(Wv))
        me.calc_loop_triangles()
        I = np.array([t.vertices[:] for t in me.loop_triangles], np.int64)
        out_P.append(verts(me)); out_N.append(nv); out_C.append(rgba); out_I.append(I + base); out_F.append(np.zeros(len(I), bool))
        spans.append(("jacket", base, base + len(me.vertices)))
        base += len(me.vertices)
        print(f"  {name} jacket: {len(me.vertices)} verts {len(I)} tris")
    # the head's frame, for the lamp and the camera
    hb = rig.pose.bones["head"]
    Mh = rig.matrix_world @ hb.matrix
    up = (Mh.to_3x3() @ Vector((0, 1, 0))).normalized()
    centre = Mh @ (rig.data.bones["head"].matrix_local.inverted() @ (J["headbase"].lerp(J["top"], 0.45) + Vector((0.01, 0, 0))))
    mid = Mh @ (rig.data.bones["head"].matrix_local.inverted() @ J["eye"])
    fwd = (mid - centre)
    fwd = (fwd - up * fwd.dot(up)).normalized()
    hat = verts(posed["hat"]) if not jack else None
    rnd = lambda v: tuple(round(x, 4) for x in to_sled(v))
    print(f"POINTS {name}: eye {rnd(eye)} head {rnd(centre)} up {rnd(up)} fwd {rnd(fwd)}")
    if hat is not None:
        # the brow of the cap, straight in front of the head's centre a little above the eyes
        d = hat - np.array(centre)
        a = d @ np.array(fwd)
        b = d @ np.array(up)
        front = hat[(b > 0.035) & (b < 0.075) & (np.abs(d @ np.array(up.cross(fwd))) < 0.02)]
        brow = Vector(front[np.argmax((front - np.array(centre)) @ np.array(fwd))])
        r_f = max(a)
        r_s = max(np.abs(d @ np.array(up.cross(fwd))))
        print(f"BROW {name}: {rnd(brow)} cap reach fwd {r_f:.3f} side {r_s:.3f}")
        side = up.cross(fwd)
        for hgt in (0.03, 0.05, 0.07):
            reach = []
            for k in ("hat", "jacket", "ruffbase"):
                d = verts(posed[k]) - np.array(centre)
                band = d[np.abs(d @ np.array(up) - hgt) < 0.01]
                band = band[np.linalg.norm(band, axis=1) < 0.25]
                if len(band):
                    reach.append([(band @ np.array(fwd)).max(), -(band @ np.array(fwd)).min(), np.abs(band @ np.array(side)).max()])
            r = np.max(np.array(reach), axis=0)
            print(f"BAND {name} at {hgt}: front {r[0]:.3f} back {r[1]:.3f} side {r[2]:.3f}")
    m = dict(P=np.concatenate(out_P), N=np.concatenate(out_N), C=np.concatenate(out_C), I=np.concatenate(out_I))
    import time
    t0 = time.time()
    m["A"] = bake_ao(m["P"], m["N"], m["I"], ~np.concatenate(out_F))
    A = m["A"]
    print(f"AO {name}: p5 {np.percentile(A, 5):.2f} p50 {np.median(A):.2f} p95 {np.percentile(A, 95):.2f} ({time.time() - t0:.0f} s)")
    for key, a, b in spans:
        print(f"  ao {name} {key}: p5 {np.percentile(A[a:b], 5):.2f} p25 {np.percentile(A[a:b], 25):.2f} p50 {np.median(A[a:b]):.2f} p95 {np.percentile(A[a:b], 95):.2f}")
    return m


# ---------------------------------------------------------------- the glTF

def write_glb(path, meshes):
    bin_ = bytearray()
    views, accessors, gl_meshes, nodes = [], [], [], []
    def add(arr, target, ctype, typ, normalized=False, minmax=False, stride=None):
        while len(bin_) % 4:
            bin_.append(0)
        off = len(bin_)
        b = arr.tobytes()
        bin_.extend(b)
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(b), **({"target": target} if target else {}), **({"byteStride": stride} if stride else {})})
        acc = {"bufferView": len(views) - 1, "componentType": ctype, "count": int(arr.shape[0]) if typ != "SCALAR" else int(arr.size), "type": typ}
        if normalized:
            acc["normalized"] = True
        if minmax:
            acc["min"] = [float(x) for x in arr.min(axis=0)]
            acc["max"] = [float(x) for x in arr.max(axis=0)]
        accessors.append(acc)
        return len(accessors) - 1
    for name, m in meshes:
        P = np.array([to_sled(p) for p in m["P"]], np.float32)
        # the normal as signed shorts (KHR_mesh_quantization; padded to 8 bytes a vertex, as glTF aligns them), which
        # pays for the ambient occlusion's float: the file stays the size it was
        N = np.array([to_sled(n) for n in m["N"]], np.float64)
        N = np.concatenate([np.round(np.clip(N, -1, 1) * 32767), np.zeros((len(N), 1))], axis=1).astype(np.int16)
        C = np.clip(np.round(m["C"] * 65535), 0, 65535).astype(np.uint16)
        big = len(P) > 65535
        I = m["I"].astype(np.uint32 if big else np.uint16).ravel()
        a_p = add(P, 34962, 5126, "VEC3", minmax=True)
        a_n = add(N, 34962, 5122, "VEC3", normalized=True, stride=8)
        accessors[a_n]["count"] = len(N)
        a_c = add(C, 34962, 5123, "VEC4", normalized=True)
        a_o = add(np.asarray(m["A"], np.float32), 34962, 5126, "SCALAR")
        a_i = add(I, 34963, 5125 if big else 5123, "SCALAR")
        gl_meshes.append({"name": name, "primitives": [{"attributes": {"POSITION": a_p, "NORMAL": a_n, "COLOR_0": a_c, "_AO": a_o}, "indices": a_i}]})
        nodes.append({"name": name, "mesh": len(gl_meshes) - 1})
        print(f"MESH {name}: {len(P)} verts {len(I) // 3} tris")
    while len(bin_) % 4:
        bin_.append(0)
    gltf = {"asset": {"version": "2.0", "generator": "pipeline/abisko_figures.py"}, "scene": 0,
            "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"],
            "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": gl_meshes,
            "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(bin_)}]}
    js = json.dumps(gltf, separators=(",", ":")).encode()
    while len(js) % 4:
        js += b" "
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)))
        fh.write(struct.pack("<II", len(js), 0x4E4F534A))
        fh.write(js)
        fh.write(struct.pack("<II", len(bin_), 0x004E4942))
        fh.write(bin_)
    print("WROTE", path, len(bin_) + len(js), "bytes")


only = os.environ.get("FIGURE")
done = [(name, build(name, f)) for name, f in FIGURES.items() if not only or only == name]
write_glb(OUT, done)
