"""Palm Sunday's people for the Holy Cities island's crowd: MakeHuman bodies, posed, dressed and baked to three
levels of detail in one binary the island loads (site/src/islands/holy-cities/people.ts reads it).

    blender -b --python-exit-code 1 -P pipeline/holy_cities_people.py -- site/public/_islands/holy-cities/people.bin [sheet.png]

(`sheet.png`, if given: every figure at its three levels, rendered with a sample of the crowd's colours, for looking.)

Needs Blender and the MPFB extension, as pipeline/abisko_figures.py (whose header says how they are installed). The
bodies are MakeHuman's base mesh and default rig through MPFB 2: MakeHuman's output is CC0 (the MakeHuman FAQ); MPFB
is GPL and only runs here, nothing of its code ships. No MakeHuman clothing or hair asset is used: the clothes and the
hair are shells made here from the posed body, as Abisko's script makes its parkas.

WHAT IT MAKES. Four bodies (a man of about 35 and one of about 60 and heavier; a woman of about 30 with long hair and
one of about 60, heavier, with a bob; adults only) in five poses (POSES): standing with the weight on one leg; standing
holding a palm frond up in the right hand; standing holding an olive sprig at the chest in both hands; seated on a
plastic chair, hands in the lap; seated leaning forward folding a palm (his frame rome-first-20250413-002). Each is:
1. posed with Abisko's two-bone IK (the pelvis placed, the spine aimed at the chest, the neck and the head at their
   targets, legs and arms onto ankles and wrists with knees and elbows toward their poles, fingers closed round what
   the hand holds);
2. dressed: every vertex classed by the bone that moves it most and then by where it is (shoes; trousers; a hem over
   the upper thigh that the island colours as the coat's or the trousers'; the coat or jacket; a V at the throat that
   is a shirt, scarf or the coat zipped; hands and face bare; hair over the scalp and down the nape, with a mass of
   long hair or a bob for the women; a band over the eyes the island colours dark for sunglasses or as skin) and
   pushed out along its normal by the garment's thickness;
3. fused into one skin by a voxel remesh (fingers become a fist, so a face or a hand has no detail to identify),
   smoothed, and decimated to about 1,500 and 400 triangles; the far level (tens of triangles) is the first body's
   in each pose, decimated again;
4. each triangle given the garment it came from (`part`), its vertices split where the garment changes so colours
   stay crisp, and each vertex an occlusion (the share of 32 rays round its normal that leave the figure and its chair).
The island colours each figure from the crowd's palette (people.ts); nothing here is a colour.

THE FRAME. The island's: metres, y up, the figure facing +z with its right hand toward -x, its feet on y = 0.
Seated figures sit on a chair whose seat is 0.455 m high and centred on the origin (the chair is the island's).

THE FILE. 'HCP1', a uint32 byte length of a JSON header, the header (padded to 4 bytes), then the arrays it points at
(byte offsets from the start of the data): per figure and level, float32 positions (xyz), normals (xyz), part and
occlusion (two floats a vertex), and uint16 triangle indices. The header also gives each figure's anchors: the hand
that holds (its point and the direction a frond or sprig leaves it) and the crown with the head's up and forward (for
a hat).
"""
import json
import math
import os
import struct
import sys
import time

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = ARGS[0] if ARGS else "people.bin"
SHEET = ARGS[1] if len(ARGS) > 1 else None


def B(x, y, z):
    """the island's frame (y up, facing +z) to Blender's (z up, MakeHuman facing -y)"""
    return Vector((x, -z, y))


def T(v):
    return (v.x, v.z, -v.y)


PARTS = dict(skin=0, hair=1, top=2, legs=3, shoes=4, shirt=5, hem=6, eyes=7)
# how far each garment stands off the skin (m)
THICK = dict(top=0.03, shirt=0.024, hem=0.024, legs=0.013, shoes=0.014, hair=0.008, skin=0.0, eyes=0.002)
TARGETS = dict(near=1500, mid=400, far=56)
VOXEL = 0.008

BODIES = {
    "man": dict(macro=dict(gender=1.0, age=0.58, muscle=0.5, weight=0.52, height=0.55, proportions=0.5), hair=None, stoop=0.0),
    "man2": dict(macro=dict(gender=1.0, age=0.78, muscle=0.42, weight=0.8, height=0.42, proportions=0.5), hair=None, stoop=0.035),
    "woman": dict(macro=dict(gender=0.0, age=0.55, muscle=0.45, weight=0.45, height=0.5, proportions=0.5, cupsize=0.5), hair="long", stoop=0.0),
    "woman2": dict(macro=dict(gender=0.0, age=0.8, muscle=0.4, weight=0.76, height=0.38, proportions=0.5, cupsize=0.6), hair="bob", stoop=0.03),
}

# Poses, in the island's frame. pelvis(R) is the hip joints' midpoint (R: the rest body's hipY, ankleY); lean is the
# chest's offset (x, z) over a torso of its rest length; pitch the head's (radians, up +); ankles and wrists are
# points (callables of R for the standing heights) or ('sh', offset) from the posed shoulder; poles are directions.
SEAT_HIP = 0.455 + 0.098
POSES = {
    "rest": dict(
        pelvis=lambda R: (0.035, R["hipY"] - 0.014, 0.0), lean=(-0.03, 0.0), pitch=-0.12,
        ankle=dict(L=lambda R: (0.085, R["ankleY"], 0.0), R=lambda R: (-0.16, R["ankleY"] + 0.012, 0.11)),
        knee_pole=dict(L=(0.1, 0, 1), R=(-0.3, 0, 1)),
        wrist=dict(L=("sh", (0.07, -0.47, 0.03)), R=("sh", (-0.06, -0.45, 0.07))),
        elbow_pole=dict(L=(0.6, 0, -1), R=(-0.6, 0, -1)), curl=dict(L=25, R=30), holds=None,
    ),
    "palm": dict(
        pelvis=lambda R: (0.0, R["hipY"] - 0.006, 0.0), lean=(0.0, 0.0), pitch=0.04,
        ankle=dict(L=lambda R: (0.11, R["ankleY"], 0.02), R=lambda R: (-0.11, R["ankleY"], -0.03)),
        knee_pole=dict(L=(0.1, 0, 1), R=(-0.1, 0, 1)),
        wrist=dict(L=("sh", (-0.02, -0.36, 0.2)), R=("sh", (-0.07, 0.1, 0.3))),
        elbow_pole=dict(L=(0.7, -0.5, -0.5), R=(-0.6, -1.0, -0.1)), curl=dict(L=45, R=70),
        holds=dict(hand="R", dir=(-0.1, 1.0, 0.14)),
    ),
    "olive": dict(
        pelvis=lambda R: (0.0, R["hipY"] - 0.006, 0.0), lean=(0.0, 0.015), pitch=-0.3,
        ankle=dict(L=lambda R: (0.1, R["ankleY"], 0.0), R=lambda R: (-0.1, R["ankleY"], 0.01)),
        knee_pole=dict(L=(0.1, 0, 1), R=(-0.1, 0, 1)),
        wrist=dict(L=("abs", (0.035, -0.26, 0.2)), R=("abs", (-0.035, -0.26, 0.2))),
        elbow_pole=dict(L=(1, -0.7, -0.4), R=(-1, -0.7, -0.4)), curl=dict(L=60, R=60),
        holds=dict(hand="both", dir=(0.0, 1.0, 0.3)),
    ),
    "seated": dict(
        pelvis=lambda R: (0.0, SEAT_HIP, -0.05), lean=(0.0, -0.035), pitch=-0.05, seated=True,
        ankle=dict(L=lambda R: (0.13, R["ankleY"], 0.43), R=lambda R: (-0.12, R["ankleY"], 0.4)),
        knee_pole=dict(L=(0.1, 0.6, 1), R=(-0.1, 0.6, 1)),
        wrist=dict(L=("abs", (0.1, 0.63, 0.2)), R=("abs", (-0.1, 0.64, 0.22))),
        elbow_pole=dict(L=(1, -0.2, -0.6), R=(-1, -0.2, -0.6)), curl=dict(L=40, R=60),
        holds=dict(hand="R", dir=(-0.12, 1.0, -0.22)),
    ),
    "fold": dict(
        pelvis=lambda R: (0.0, SEAT_HIP, -0.03), lean=(0.0, 0.2), pitch=-0.65, seated=True,
        ankle=dict(L=lambda R: (0.17, R["ankleY"], 0.42), R=lambda R: (-0.13, R["ankleY"], 0.47)),
        knee_pole=dict(L=(0.2, 0.6, 1), R=(-0.1, 0.6, 1)),
        wrist=dict(L=("abs", (0.07, 0.69, 0.37)), R=("abs", (-0.1, 0.72, 0.35))),
        elbow_pole=dict(L=(1, -0.3, -0.3), R=(-1, -0.3, -0.3)), curl=dict(L=55, R=55),
        holds=dict(hand="R", dir=(0.55, -0.3, 0.78)),
    ),
}


def update():
    bpy.context.view_layer.update()


def wh(rig, name):
    return rig.matrix_world @ rig.pose.bones[name].head


def wt(rig, name):
    return rig.matrix_world @ rig.pose.bones[name].tail


def aim(rig, name, target):
    """turn a posed bone (world) so it points at `target`, the least turn from where it points now (Abisko's)"""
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


def two_bone(a, t, l1, l2, pole):
    d = t - a
    dist = max(1e-3, min(d.length, (l1 + l2) * 0.999))
    dn = d.normalized()
    cos_a = max(-1.0, min(1.0, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)))
    p = pole - dn * pole.dot(dn)
    p.normalize()
    return a + dn * (l1 * cos_a) + p * (l1 * math.sqrt(max(0.0, 1 - cos_a * cos_a))), a + dn * dist


def pose(rig, P, stoop):
    update()
    hips = (wh(rig, "upperleg01.L") + wh(rig, "upperleg01.R")) / 2
    R = dict(hipY=hips.z, ankleY=wh(rig, "foot.L").z)
    torso_len = (wh(rig, "neck01") - hips).length
    neck_len = (wh(rig, "head") - wh(rig, "neck01")).length
    pel = B(*P["pelvis"](R))
    rig.location += pel - hips
    update()
    lx, lz = P["lean"]
    lz += stoop
    tdir = B(lx, torso_len, lz).normalized()
    for b in ["spine05", "spine04", "spine03", "spine02", "spine01"]:
        aim(rig, b, wh(rig, b) + tdir)
    head_t = wh(rig, "neck01") + B(0, 1.0, 0.18 * stoop / 0.035 if stoop else 0.04).normalized() * neck_len
    for b in ["neck01", "neck02", "neck03"]:
        aim(rig, b, head_t)
    p = P["pitch"]
    aim(rig, "head", wh(rig, "head") + B(0, math.cos(p), -math.sin(p)))
    rest = rig.data.bones
    seg = lambda a, b: (rest[b].head_local - rest[a].head_local).length * rig.scale[0]
    for side in ("L", "R"):
        hip = wh(rig, f"upperleg01.{side}")
        l1, l2 = seg(f"upperleg01.{side}", f"lowerleg01.{side}"), seg(f"lowerleg01.{side}", f"foot.{side}")
        knee, ankle = two_bone(hip, B(*P["ankle"][side](R)), l1, l2, B(*P["knee_pole"][side]))
        for b in ("upperleg01", "upperleg02"):
            aim(rig, f"{b}.{side}", knee)
        for b in ("lowerleg01", "lowerleg02"):
            aim(rig, f"{b}.{side}", ankle)
        out = 0.12 if side == "L" else -0.12
        aim(rig, f"foot.{side}", wh(rig, f"foot.{side}") + B(out, -0.45, 1.0))
        sh = wh(rig, f"upperarm01.{side}")
        kind, off = P["wrist"][side]
        if kind == "sh":
            wrist_t = sh + B(*off)
        else:
            wrist_t = B(off[0], off[1] if off[1] > 0 else wh(rig, "neck01").z + off[1], off[2])
        l1, l2 = seg(f"upperarm01.{side}", f"lowerarm01.{side}"), seg(f"lowerarm01.{side}", f"wrist.{side}")
        elbow, wrist = two_bone(sh, wrist_t, l1, l2, B(*P["elbow_pole"][side]))
        for b in ("upperarm01", "upperarm02"):
            aim(rig, f"{b}.{side}", elbow)
        for b in ("lowerarm01", "lowerarm02"):
            aim(rig, f"{b}.{side}", wrist)
        aim(rig, f"wrist.{side}", wrist + (wrist - elbow).normalized())
        for pb in rig.pose.bones:
            if pb.name.endswith(side) and pb.name.startswith("finger") and not pb.name.startswith("finger1"):
                pb.rotation_mode = "XYZ"
                pb.rotation_euler = (math.radians(P["curl"][side]), 0, 0)
    update()


def region_of_bone(bone):
    for prefixes, r in (
        (("foot", "toe"), "shoes"),
        (("upperleg01",), "hem"),
        (("lowerleg", "upperleg"), "legs"),
        (("pelvis", "root", "spine", "breast", "clavicle", "shoulder", "upperarm", "lowerarm"), "top"),
        (("wrist", "finger", "metacarpal"), "skin"),
        (("neck",), "neck"),
    ):
        if bone.startswith(prefixes):
            return r
    return "head"


def posed_mesh(body, rig):
    """the body as posed, helpers masked off, with each vertex's region by the bone that moves it most"""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(body.evaluated_get(dg), depsgraph=dg)
    names = {g.index: g.name for g in body.vertex_groups}
    mods = [(m, m.show_viewport) for m in body.modifiers if m.type == "MASK"]
    for m, _ in mods:
        m.show_viewport = False
    update()
    dg = bpy.context.evaluated_depsgraph_get()
    full = body.evaluated_get(dg).to_mesh()
    kd = KDTree(len(full.vertices))
    for v in full.vertices:
        kd.insert(v.co, v.index)
    kd.balance()
    bones = set(b.name for b in rig.data.bones)
    reg_full = []
    for v in body.data.vertices:
        best, w = None, 0.0
        for g in v.groups:
            n = names.get(g.group, "")
            if n in bones and g.weight > w:
                best, w = n, g.weight
        reg_full.append(region_of_bone(best) if best else "head")
    body.evaluated_get(dg).to_mesh_clear()
    for m, sv in mods:
        m.show_viewport = sv
    update()
    reg = [reg_full[kd.find(v.co)[1]] for v in me.vertices]
    me.transform(body.matrix_world)
    return me, reg


def link(name, me):
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return o


def ellipsoid(name, centre, axes, radii, region):
    """a soft mass (long hair, a bob) as a UV sphere scaled along the head's axes"""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1.0)
    M = Matrix.Identity(4)
    for k in range(3):
        for j in range(3):
            M[j][k] = axes[k][j] * radii[k]
    M.translation = centre
    bm.transform(M)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(name, me), region


def build(bname, pname):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    body_d, P = BODIES[bname], POSES[pname]
    macro = TargetService.get_default_macro_info_dict()
    macro.update(body_d["macro"])
    macro["race"] = {"asian": 0.2, "caucasian": 0.7, "african": 0.1}
    body = HumanService.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
    rig = HumanService.add_builtin_rig(body, "default")
    pose(rig, P, body_d["stoop"])
    # the head's frame: up along the head bone, forward toward the eyes
    hb, ht = wh(rig, "head"), wt(rig, "head")
    up = (ht - hb).normalized()
    eyes = (wh(rig, "eye.L") + wh(rig, "eye.R")) / 2
    fwd = eyes - hb
    fwd = (fwd - up * fwd.dot(up)).normalized()
    side = up.cross(fwd)
    neck = wh(rig, "neck01")
    tup = (neck - (wh(rig, "upperleg01.L") + wh(rig, "upperleg01.R")) / 2).normalized()
    tfwd = B(0, 0, 1)
    tfwd = (tfwd - tup * tfwd.dot(tup)).normalized()
    tside = tup.cross(tfwd)
    def hand(sd):
        w, e = wh(rig, f"wrist.{sd}"), wh(rig, f"lowerarm02.{sd}")
        return w + (w - e).normalized() * 0.075
    anchors = {}
    if P["holds"]:
        hp = (hand("L") + hand("R")) / 2 if P["holds"]["hand"] == "both" else hand(P["holds"]["hand"])
        anchors["hand"] = [round(c, 4) for c in T(hp)]
        anchors["dir"] = [round(c, 4) for c in T(B(*P["holds"]["dir"]).normalized())]
    rig_pts = dict(shoulder=max(wh(rig, "upperarm01.L").z, wh(rig, "upperarm01.R").z), hip=(wh(rig, "upperleg01.L").z + wh(rig, "upperleg01.R").z) / 2,
                   seated=P.get("seated", False))
    me, reg = posed_mesh(body, rig)

    # ---- dress ----
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    bm.normal_update()
    region = []
    for v in bm.verts:
        r = reg[v.index]
        if r in ("head", "neck"):
            d = v.co - eyes
            u, f, s = d.dot(up), d.dot(fwd), d.dot(side)
            if r == "neck":
                dn = v.co - neck
                r = "shirt" if dn.dot(tup) < 0.05 and dn.dot(tfwd) > 0.0 else "skin"
            elif f > -0.035 and abs(u) < 0.021 and abs(s) < 0.068:
                r = "eyes"
            elif u > 0.05 or (f < -0.07 and u > -0.075) or (abs(s) > 0.062 and u > 0.012 and f < -0.025):
                r = "hair"
            else:
                r = "skin"
        elif r == "top":
            dn = v.co - neck
            u, f, s = dn.dot(tup), dn.dot(tfwd), dn.dot(tside)
            if f > 0.03 and -0.17 < u < 0.04 and abs(s) < 0.008 + 0.22 * (u + 0.17):
                r = "shirt"
        region.append(r)
    cloth = [v for v in bm.verts if region[v.index] in ("top", "shirt", "hem", "legs")]
    for _ in range(6):
        bmesh.ops.smooth_vert(bm, verts=cloth, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * THICK[region[v.index]]
    face_reg = []
    for fc in bm.faces:
        rs = [region[v.index] for v in fc.verts]
        face_reg.append(max(set(rs), key=rs.count))
    bm.to_mesh(me)
    bm.free()
    body_o = link(bname + "_dressed", me)
    for o in list(bpy.data.objects):
        if o is not body_o:
            bpy.data.objects.remove(o)
    parts = [(body_o, face_reg)]
    hair = body_d["hair"]
    if hair == "long":
        o, r = ellipsoid("hair", eyes - fwd * 0.088 - up * 0.1, (side, up, fwd), (0.083, 0.155, 0.052), "hair")
        parts.append((o, [r] * len(o.data.polygons)))
    elif hair == "bob":
        o, r = ellipsoid("hair", eyes - fwd * 0.062 + up * 0.0, (side, up, fwd), (0.088, 0.1, 0.078), "hair")
        parts.append((o, [r] * len(o.data.polygons)))
    srcs = []
    for o, freg in parts:
        verts = [v.co.copy() for v in o.data.vertices]
        polys = [tuple(p.vertices) for p in o.data.polygons]
        srcs.append((BVHTree.FromPolygons(verts, polys), freg))

    # ---- fuse ----
    bpy.ops.object.select_all(action="DESELECT")
    for o, _ in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body_o
    bpy.ops.object.join()
    fig = bpy.context.view_layer.objects.active
    rm = fig.modifiers.new("remesh", "REMESH")
    rm.mode = "VOXEL"
    rm.voxel_size = VOXEL
    bpy.ops.object.modifier_apply(modifier="remesh")
    sm = fig.modifiers.new("smooth", "SMOOTH")
    sm.factor = 0.5
    sm.iterations = 3
    bpy.ops.object.modifier_apply(modifier="smooth")
    fine = BVHTree.FromObject(fig, bpy.context.evaluated_depsgraph_get())
    rig_pts.update(eyes=eyes.copy(), up=up.copy(), fwd=fwd.copy())

    hit = fine.ray_cast(eyes - fwd * 0.03 + up * 0.5, -up, 1.0)
    crown = hit[0] if hit[0] is not None else eyes + up * 0.12
    anchors["crown"] = [round(c, 4) for c in T(crown)]
    anchors["up"] = [round(c, 4) for c in T(up)]
    anchors["fwd"] = [round(c, 4) for c in T(fwd)]

    seated = P.get("seated", False)
    occluders = [fine]
    if seated:
        # the chair, for the occlusion only (people.ts draws it): seat and back
        cb = bmesh.new()
        for (x0, y0, z0, x1, y1, z1) in ((-0.22, 0.42, -0.2, 0.22, 0.455, 0.22), (-0.21, 0.46, -0.245, 0.21, 0.86, -0.215)):
            r = bmesh.ops.create_cube(cb, size=1.0)
            bmesh.ops.transform(cb, matrix=Matrix.Diagonal((x1 - x0, z1 - z0, y1 - y0, 1.0)), verts=r["verts"])
            bmesh.ops.translate(cb, vec=B((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), verts=r["verts"])
        occluders.append(BVHTree.FromBMesh(cb))
        cb.free()

    levels = {}
    for lv, target in TARGETS.items():
        if lv == "far" and bname != "man":
            continue
        cp = fig.copy()
        cp.data = fig.data.copy()
        bpy.context.collection.objects.link(cp)
        bpy.context.view_layer.objects.active = cp
        if lv == "far":
            levels[lv] = bake_far(fig, rig_pts, srcs)
            bpy.data.objects.remove(cp)
            continue
        dm = cp.modifiers.new("dec", "DECIMATE")
        dm.ratio = min(1.0, target / max(1, sum(len(p.vertices) - 2 for p in cp.data.polygons)))
        bpy.ops.object.modifier_apply(modifier="dec")
        levels[lv] = bake(cp, srcs, occluders if lv != "far" else [])
        bpy.data.objects.remove(cp)
    top = max(v.co.z for v in fig.data.vertices)
    print(f"FIGURE {bname}/{pname}: {', '.join(f'{k} {len(v[4]) // 3} tris' for k, v in levels.items())}, top {top:.3f}")
    return levels, anchors, top


def bake_far(fig, R, srcs):
    """the far level: rings of five round the body's slices and a head of two cones, tens of triangles"""
    co = [v.co for v in fig.data.vertices]
    sh, hip = R["shoulder"], R["hip"]
    if R["seated"]:
        hs = [0.02, 0.13, 0.34, 0.47, 0.6, hip + 0.16, sh - 0.17, sh + 0.02]
    else:
        hs = [0.02, 0.12, 0.46, hip - 0.06, hip + 0.13, sh - 0.2, sh + 0.02]
    bm = bmesh.new()
    rings = []
    for h in hs:
        pts = [c for c in co if abs(c.z - h) < 0.035]
        xs, ys = sorted(c.x for c in pts), sorted(c.y for c in pts)
        q = lambda a, f: a[min(len(a) - 1, max(0, int(f * (len(a) - 1))))]
        cx, cy = (q(xs, 0.02) + q(xs, 0.98)) / 2, (q(ys, 0.02) + q(ys, 0.98)) / 2
        rx, ry = (q(xs, 0.98) - q(xs, 0.02)) / 2 * 1.08, (q(ys, 0.98) - q(ys, 0.02)) / 2 * 1.08
        rings.append([bm.verts.new((cx + rx * math.cos(a), cy + ry * math.sin(a), h)) for a in (k * math.tau / 5 + math.pi / 2 for k in range(5))])
    for A, Bv in zip(rings, rings[1:]):
        for k in range(5):
            bm.faces.new((A[k], A[(k + 1) % 5], Bv[(k + 1) % 5], Bv[k]))
    bm.faces.new(list(reversed(rings[0])))
    eyes, up, fwd = R["eyes"], R["up"], R["fwd"]
    side = up.cross(fwd)
    c = eyes - fwd * 0.03 + up * 0.0
    chin, crown = c - up * 0.13, c + up * 0.115
    ring = [bm.verts.new(c + (side * math.cos(a) * 0.088 + fwd * math.sin(a) * 0.1)) for a in (k * math.tau / 5 + math.pi / 2 for k in range(5))]
    lo, hi = bm.verts.new(chin), bm.verts.new(crown)
    for k in range(5):
        bm.faces.new((ring[(k + 1) % 5], ring[k], lo))
        bm.faces.new((ring[k], ring[(k + 1) % 5], hi))
    top = rings[-1]
    cap = bm.verts.new(chin - up * 0.02)
    for k in range(5):
        bm.faces.new((top[k], top[(k + 1) % 5], cap))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new("far")
    bm.to_mesh(me)
    bm.free()
    o = link("far", me)
    lap = 0.53 if R["seated"] else hip - 0.09

    def part_of(c):
        if (c - eyes).length < 0.2:
            return "hair" if (c - eyes).dot(up) > 0.03 else "skin"
        if c.z < 0.1:
            return "shoes"
        if c.z < lap:
            return "legs"
        if c.z < hip + 0.13 and not R["seated"]:
            return "hem"
        return "top"
    out = bake(o, srcs, [], part_of)
    bpy.data.objects.remove(o)
    return out


# 32 directions over a hemisphere about +z, cosine weighted (a Fibonacci spiral)
RAYS = []
for k in range(32):
    r = math.sqrt((k + 0.5) / 32)
    a = k * math.pi * (3 - math.sqrt(5))
    RAYS.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(max(0.0, 1 - r * r)))))


def bake(obj, srcs, occluders, part_of=None):
    """triangles, each with its garment; vertices split where the garment changes; normals smooth; occlusion"""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.normal_update()
    bm.verts.ensure_lookup_table()
    key, pos, nor, part, ao, idx = {}, [], [], [], [], []
    for fc in bm.faces:
        c = fc.calc_center_median()
        best, r = 1e9, "top"
        for tree, freg in (srcs if part_of is None else ()):
            hit = tree.find_nearest(c, 0.12)
            if hit[0] is not None and hit[3] < best:
                best, r = hit[3], freg[hit[2]]
        if part_of is not None:
            r = part_of(c)
        if r == "neck":
            r = "skin"
        p = PARTS[r]
        for v in fc.verts:
            k = (v.index, p)
            if k not in key:
                key[k] = len(part)
                pos.extend(T(v.co))
                n = v.normal
                nor.extend(T(n))
                part.append(p)
                # occlusion: the share of rays that leave (the ground is not counted: the island's sky light has
                # its own ground colour)
                basis = n.to_track_quat("Z", "Y").to_matrix()
                o = v.co + n * 0.02
                free = 0 if occluders else len(RAYS)
                for d in (RAYS if occluders else ()):
                    dd = basis @ d
                    if all(t.ray_cast(o, dd, 0.7)[0] is None for t in occluders):
                        free += 1
                ao.append(free / len(RAYS))
            idx.append(key[k])
    bm.free()
    return pos, nor, part, ao, idx


def main():
    t0 = time.time()
    figures, blobs = [], []
    offset = 0

    def put(arr, fmt):
        nonlocal offset
        b = struct.pack(f"<{len(arr)}{fmt}", *arr)
        if len(b) % 4:
            b += b"\0" * (4 - len(b) % 4)
        at = offset
        blobs.append(b)
        offset += len(b)
        return at

    far = {}
    only = [tuple(x.split(":")) for x in os.environ.get("PEOPLE_ONLY", "").split(",") if x]
    for pname in POSES:
        for bname in BODIES:
            if only and (bname, pname) not in only:
                continue
            levels, anchors, top = build(bname, pname)
            entry = dict(name=f"{bname}-{pname}", body=bname, pose=pname, top=round(top, 4), anchors=anchors, levels={})
            for lv, (pos, nor, part, ao, idx) in levels.items():
                attr = []
                for p, a in zip(part, ao):
                    attr.extend((float(p), round(a, 3)))
                rec = dict(vertices=len(part), triangles=len(idx) // 3, position=put(pos, "f"), normal=put(nor, "f"), attr=put(attr, "f"), index=put(idx, "H"))
                if lv == "far":
                    far[pname] = rec
                else:
                    entry["levels"][lv] = rec
            figures.append(entry)
    header = dict(
        version=1,
        source="pipeline/holy_cities_people.py: MakeHuman (CC0) through MPFB 2; clothes and hair made in the script",
        parts=PARTS,
        figures=figures,
        far=far,
    )
    hb = json.dumps(header, separators=(",", ":")).encode()
    hb += b" " * ((4 - len(hb) % 4) % 4)
    with open(OUT, "wb") as fh:
        fh.write(b"HCP1")
        fh.write(struct.pack("<I", len(hb)))
        fh.write(hb)
        for b in blobs:
            fh.write(b)
    print(f"WROTE {OUT}: {len(figures)} figures, {8 + len(hb) + offset} bytes, {time.time() - t0:.0f} s")
    if SHEET:
        sheet(header, b"".join(blobs), SHEET)


def sheet(header, data, path):
    """every figure at its three levels in a sample of the crowd's colours (Workbench, vertex colours)"""
    import array
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    pal = {0: (0.62, 0.42, 0.33), 1: (0.05, 0.04, 0.035), 2: (0.03, 0.035, 0.06), 3: (0.09, 0.11, 0.2), 4: (0.02, 0.02, 0.02),
           5: (0.75, 0.75, 0.72), 6: (0.03, 0.035, 0.06), 7: (0.01, 0.01, 0.01)}

    def floats(at, n):
        a = array.array("f")
        a.frombytes(data[at:at + 4 * n])
        return a

    def shorts(at, n):
        a = array.array("H")
        a.frombytes(data[at:at + 2 * n])
        return a

    def make(rec, x, z):
        P = floats(rec["position"], rec["vertices"] * 3)
        A = floats(rec["attr"], rec["vertices"] * 2)
        I = shorts(rec["index"], rec["triangles"] * 3)
        me = bpy.data.meshes.new("m")
        me.from_pydata([B(P[3 * i], P[3 * i + 1], P[3 * i + 2]) + Vector((x, 0, z)) for i in range(rec["vertices"])], [], [tuple(I[3 * t:3 * t + 3]) for t in range(rec["triangles"])])
        ca = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        for i in range(rec["vertices"]):
            c, a = pal[int(A[2 * i])], A[2 * i + 1]
            ca.data[i].color = (c[0] * (0.4 + 0.6 * a), c[1] * (0.4 + 0.6 * a), c[2] * (0.4 + 0.6 * a), 1)
        for p in me.polygons:
            p.use_smooth = True
        link("f", me)

    n = len(header["figures"])
    for i, f in enumerate(header["figures"]):
        for j, lv in enumerate(("near", "mid")):
            make(f["levels"][lv], i * 0.8, j * 2.1)
        if f["body"] == "man" and f["pose"] in header["far"]:
            make(header["far"][f["pose"]], i * 0.8, 4.2)
    scn = bpy.context.scene
    scn.render.engine = "BLENDER_WORKBENCH"
    scn.display.shading.light = "STUDIO"
    scn.display.shading.color_type = "VERTEX"
    w = n * 0.8 + 0.4
    scn.render.resolution_x, scn.render.resolution_y = int(w * 250), int(6.6 * 250)
    cam = bpy.data.cameras.new("c")
    cam.type = "ORTHO"
    cam.ortho_scale = max(w, 6.6)
    co = link("cam", cam)
    co.location = (w / 2 - 0.4, -20.0, 3.2)
    co.rotation_euler = (math.radians(90), 0, 0)
    scn.camera = co
    scn.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("SHEET", path)


main()
