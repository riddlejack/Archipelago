"""The musher and Jack on the Abisko island's sled, as glTF: MakeHuman bodies, posed and dressed for the lake.

    blender -b --python-exit-code 1 -P pipeline/abisko_figures.py -- site/public/_islands/abisko/figures.bin

(a binary glTF; named .bin so the folder's ignore rule keeps it out of git: it is about 2.3 MB.)

Needs Blender (brew install --cask blender; for this pipeline only, never the site's build) and the MPFB
extension (blender --online-mode -c extension install -e mpfb). The bodies are MakeHuman's base mesh and
default rig through MPFB 2: the output of MakeHuman is CC0 (the MakeHuman FAQ); MPFB itself is GPL and is
only run here, nothing of its code ships. No MakeHuman clothing asset is used: the clothes are made here
from the posed body (see `dress`).

What it does, per figure:
1. a MakeHuman body (macro settings: a grown man) with the default rig, turned to face the sled's +x;
2. posed to the joints of the figures the island drew before (dogs-sled.ts): the pelvis placed, the spine
   bent toward the chest, the legs and arms by two-bone IK onto the feet and hands with the knees and elbows
   toward their poles, the head tilted to its look;
3. dressed: every vertex classed by the bone that moves it most (boot, trousers, parka, mitt, head), pushed
   out along its normal by how thick that garment is (a down parka thickest); the head's shell pushed out
   again and opened at the face for a hood; a fur ruff round the musher's hood; a collar;
4. everything fused into one watertight skin by a voxel remesh (fingers become a mitt, toes a boot), folds
   and the parka's quilted baffles put into the skin itself (so they live in the smooth normals, not in
   facets), smoothed, and decimated;
5. each vertex coloured by the garment it came from (linear albedo in COLOR_0's rgb, the material kind of
   dogs-sled.ts KIND in its alpha as kind / 8).

The sled's frame (x forward, y up, z to the right, the origin under the middle of the basket) is glTF's frame
here, so the meshes drop straight onto the sled. Prints the musher's brow (the headlamp) and Jack's eye.
"""
import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "figures.glb"

# kinds, as dogs-sled.ts KIND
CLOTH, RUBBER, FUR = 0, 3, 6


def S(x, y, z):
    """the sled's frame (x fwd, y up, z right) to Blender's (z up): glTF's +z is Blender's -y"""
    return Vector((x, -z, y))


# garments: thickness out from the skin (m), and per figure their colours (linear) and kinds
THICK = {"boot": 0.03, "trousers": 0.024, "parka": 0.042, "collar": 0.05, "mitt": 0.022, "cuff": 0.034, "head": 0.0}

FIGURES = {
    "musher": dict(
        macro=dict(gender=1.0, age=0.55, muscle=0.6, weight=0.62, height=0.55, proportions=0.5),
        pelvis=(-1.28, 0.97, 0.0), chest=(-1.04, 1.38, 0.0), head=(-0.93, 1.6, 0.0), look=0.14,
        ankle=lambda s: (-1.2, 0.15, s * 0.26), knee_pole=(1.0, 0.1, 0.25), toe=(1.0, -0.05, 0.0),
        hand=lambda s: (-0.905, 1.075, s * 0.2), elbow_pole=lambda s: (-0.6, -0.35, s * 1.0),
        coat_hem=0.2, ruff=True,
        colour=dict(parka=(0.36, 0.05, 0.035), collar=(0.3, 0.04, 0.03), trousers=(0.03, 0.034, 0.045), boot=(0.11, 0.1, 0.09),
                    mitt=(0.42, 0.29, 0.14), cuff=(0.2, 0.13, 0.06), hood=(0.32, 0.045, 0.032), ruff=(0.3, 0.25, 0.18),
                    face=(0.62, 0.43, 0.34), gaiter=(0.05, 0.055, 0.07)),
    ),
    "jack": dict(
        macro=dict(gender=1.0, age=0.45, muscle=0.5, weight=0.45, height=0.62, proportions=0.5),
        pelvis=(0.07, 0.66, 0.0), chest=(0.04, 1.1, 0.0), head=(0.075, 1.33, 0.0), look=0.03,
        ankle=lambda s: (0.74, 0.6, s * 0.13), knee_pole=(0.6, 1.0, 0.15), toe=(0.55, 0.8, 0.0),
        hand=lambda s: (0.255, 1.385, 0.12) if s > 0 else (0.335, 1.355, 0.01), elbow_pole=lambda s: (0.1, -1.0, s * 0.9),
        coat_hem=0.06, ruff=False,
        colour=dict(parka=(0.04, 0.115, 0.5), collar=(0.016, 0.03, 0.12), trousers=(0.016, 0.017, 0.022), boot=(0.05, 0.05, 0.055),
                    mitt=(0.03, 0.03, 0.036), cuff=(0.016, 0.017, 0.022), hood=(0.035, 0.1, 0.45), ruff=(0.035, 0.1, 0.45),
                    face=(0.62, 0.43, 0.34), gaiter=(0.62, 0.43, 0.34)),
    ),
}

REGION_OF_BONE = [
    (("foot", "toe"), "boot"),
    (("lowerleg", "upperleg"), "trousers"),
    (("pelvis", "root", "spine", "breast", "clavicle", "shoulder", "upperarm"), "parka"),
    (("lowerarm",), "parka"),
    (("wrist", "finger", "metacarpal"), "mitt"),
    (("neck",), "collar"),
]


def region_of(bone):
    for prefixes, r in REGION_OF_BONE:
        if bone.startswith(prefixes):
            return r
    return "head"


def update():
    bpy.context.view_layer.update()


def aim(rig, name, target, up_hint=None):
    """turn a posed bone (world) so it points at `target`, the least turn from where it points now"""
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


def two_bone(a, t, l1, l2, pole):
    d = t - a
    dist = max(1e-3, min(d.length, (l1 + l2) * 0.999))
    dn = d.normalized()
    cos_a = max(-1.0, min(1.0, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)))
    p = pole - dn * pole.dot(dn)
    p.normalize()
    return a + dn * (l1 * cos_a) + p * (l1 * math.sqrt(max(0.0, 1 - cos_a * cos_a))), a + dn * dist


def pose(rig, f):
    rig.rotation_euler = (0, 0, math.pi / 2)
    update()
    # the pelvis where it was
    hips = (world_head(rig, "upperleg01.L") + world_head(rig, "upperleg01.R")) / 2
    rig.location += S(*f["pelvis"]) - hips
    update()
    # the spine bent toward the chest, the neck toward the head
    pelvis, chest, head = S(*f["pelvis"]), S(*f["chest"]), S(*f["head"])
    torso = (chest - pelvis).normalized()
    for b in ["spine05", "spine04", "spine03", "spine02", "spine01"]:
        aim(rig, b, world_head(rig, b) + torso)
    for b in ["neck01", "neck02", "neck03"]:
        aim(rig, b, head)
    look = f["look"]
    aim(rig, "head", world_head(rig, "head") + S(math.sin(look), math.cos(look), 0))
    # legs and arms by two-bone IK
    rest = rig.data.bones
    seg = lambda a, b: (rest[b].head_local - rest[a].head_local).length * rig.scale[0]
    for side, s in (("L", -1), ("R", 1)):
        # the character's left is the sled's -z
        hip = world_head(rig, f"upperleg01.{side}")
        l1, l2 = seg(f"upperleg01.{side}", f"lowerleg01.{side}"), seg(f"lowerleg01.{side}", f"foot.{side}")
        kp = f["knee_pole"]
        knee, ankle = two_bone(hip, S(*f["ankle"](s)), l1, l2, S(kp[0], kp[1], s * kp[2]))
        for b in ("upperleg01", "upperleg02"):
            aim(rig, f"{b}.{side}", knee)
        for b in ("lowerleg01", "lowerleg02"):
            aim(rig, f"{b}.{side}", ankle)
        aim(rig, f"foot.{side}", world_head(rig, f"foot.{side}") + S(*f["toe"]))
        sh = world_head(rig, f"upperarm01.{side}")
        l1, l2 = seg(f"upperarm01.{side}", f"lowerarm01.{side}"), seg(f"lowerarm01.{side}", f"wrist.{side}")
        elbow, wrist = two_bone(sh, S(*f["hand"](s)) - S(0.06, 0, 0), l1, l2, S(*f["elbow_pole"](s)))
        for b in ("upperarm01", "upperarm02"):
            aim(rig, f"{b}.{side}", elbow)
        for b in ("lowerarm01", "lowerarm02"):
            aim(rig, f"{b}.{side}", wrist)
        aim(rig, f"wrist.{side}", wrist + (wrist - elbow).normalized())
        # fingers closed round the bar (or the camera)
        for pb in rig.pose.bones:
            if pb.name.endswith(side) and pb.name.startswith("finger") and not pb.name.startswith("finger1"):
                pb.rotation_mode = "XYZ"
                pb.rotation_euler = (math.radians(55), 0, 0)
    update()


def posed_mesh(body):
    """the body as posed, helpers gone, as a plain mesh with each vertex's region"""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, depsgraph=dg)
    # the region of each vertex: the bone that moves it most (from the original's groups; the mask keeps
    # vertex order for the vertices it keeps, so match by position)
    names = {g.index: g.name for g in body.vertex_groups}
    src = body.data
    regions = {}
    from mathutils.kdtree import KDTree
    # positions of the posed original, unmasked, to match the masked copy
    body_mods = [(m, m.show_viewport) for m in body.modifiers if m.type == "MASK"]
    for m, _ in body_mods:
        m.show_viewport = False
    update()
    dg = bpy.context.evaluated_depsgraph_get()
    full = body.evaluated_get(dg).to_mesh()
    kd = KDTree(len(full.vertices))
    for v in full.vertices:
        kd.insert(v.co, v.index)
    kd.balance()
    bones = set(b.name for b in bpy.data.objects["Human.rig"].data.bones)
    reg_full = []
    for v in src.vertices:
        best, w = None, 0.0
        for g in v.groups:
            n = names.get(g.group, "")
            if n in bones and g.weight > w:
                best, w = n, g.weight
        reg_full.append(region_of(best) if best else "head")
    body.evaluated_get(dg).to_mesh_clear()
    for m, sv in body_mods:
        m.show_viewport = sv
    update()
    # match
    reg = []
    for v in me.vertices:
        co, i, d = kd.find(v.co)
        reg.append(reg_full[i])
    # the bone positions we need later
    return me, reg


def build(name, f):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    macro = TargetService.get_default_macro_info_dict()
    macro.update(f["macro"])
    macro["race"] = {"asian": 0.2, "caucasian": 0.7, "african": 0.1}
    body = HumanService.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
    rig = HumanService.add_builtin_rig(body, "default")
    rig.name = "Human.rig"
    pose(rig, f)
    head_c = world_head(rig, "head")
    head_t = rig.matrix_world @ rig.pose.bones["head"].tail
    me, reg = posed_mesh(body)
    me.transform(body.matrix_world)
    me.update()
    up = (head_t - head_c).normalized()
    fwd = S(math.cos(f["look"]), -math.sin(f["look"]), 0)
    fwd = (fwd - up * fwd.dot(up)).normalized()
    centre = head_c + up * 0.07

    # ---- dress ----
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    bm.normal_update()
    pelvis_y = S(*f["pelvis"]).z
    hips = S(*f["pelvis"])
    region = []
    for v in bm.verts:
        r = reg[v.index]
        # the coat hangs over the hips and the top of the thighs
        if r == "trousers" and (v.co - hips).length < 0.17 + f["coat_hem"] and v.co.z > pelvis_y - 0.12 - f["coat_hem"] * 0.6:
            r = "parka"
        region.append(r)
    # the mitt's gauntlet over the cuff: forearm vertices near the wrist
    wrists = [world_head(rig, "wrist.L"), world_head(rig, "wrist.R")]
    for v in bm.verts:
        if region[v.index] == "parka" and min((v.co - w).length for w in wrists) < 0.09:
            region[v.index] = "cuff"
    # the face: what lies in front of the head, below the brow
    for v in bm.verts:
        if region[v.index] == "head":
            d = v.co - centre
            # an oval opening, as a hood drawn round the face
            side = up.cross(fwd)
            oval = (d.dot(side) / 0.074) ** 2 + ((d.dot(up) + 0.015) / 0.105) ** 2
            region[v.index] = "face" if d.dot(fwd) > 0.02 and oval < 1 else "head"
    # out along the normal by the garment's thickness (the face stays where it is)
    for v in bm.verts:
        t = THICK.get(region[v.index], 0.0)
        v.co += v.normal * t
    # the hood: a second shell round the head, open at the face, made thick
    hood = bmesh.new()
    vm = {}
    for v in bm.verts:
        r = region[v.index]
        if r in ("head", "collar"):
            d = v.co - centre
            if r == "collar" and (v.co - centre).dot(up) < -0.16:
                continue
            vm[v.index] = hood.verts.new(v.co + v.normal * (0.035 if r != "collar" else 0.015) + up * 0.01)
    for fc in bm.faces:
        if all(v.index in vm for v in fc.verts):
            try:
                hood.faces.new([vm[v.index] for v in fc.verts])
            except ValueError:
                pass
    # the opening's rim, in order round the face, eased into a smooth loop
    hood.verts.index_update()
    hood.verts.ensure_lookup_table()
    nb = {}
    for e in hood.edges:
        if e.is_boundary and all((v.co - centre).dot(up) > -0.135 and (v.co - centre).dot(fwd) > -0.04 for v in e.verts):
            a, b = e.verts
            nb.setdefault(a.index, []).append(b)
            nb.setdefault(b.index, []).append(a)
    hood.verts.ensure_lookup_table()
    rim, seen = [], set()
    for start in list(nb):
        if start in seen:
            continue
        loop, cur, prev = [], hood.verts[start], None
        while cur is not None and cur.index not in seen:
            seen.add(cur.index)
            loop.append(cur.co.copy())
            nxt = [v for v in nb.get(cur.index, []) if v is not prev and v.index not in seen]
            prev, cur = cur, (nxt[0] if nxt else None)
        if len(loop) > len(rim):
            rim = loop
    for _ in range(8):
        rim = [(rim[i - 1] + rim[i] * 2 + rim[(i + 1) % len(rim)]) / 4 for i in range(len(rim))]
    hood_me = bpy.data.meshes.new("hood")
    hood.to_mesh(hood_me)
    hood.free()
    bm.to_mesh(me)
    bm.free()

    parts = []
    body_o = bpy.data.objects.new(name + "_body", me)
    bpy.context.collection.objects.link(body_o)
    parts.append(body_o)
    hood_o = bpy.data.objects.new(name + "_hood", hood_me)
    bpy.context.collection.objects.link(hood_o)
    m = hood_o.modifiers.new("thick", "SOLIDIFY")
    m.thickness = 0.016
    m.offset = 1
    parts.append(hood_o)
    if f["ruff"]:
        # the ruff: a soft roll of fur swept round the hood's opening, standing a little forward of it
        rb = bmesh.new()
        n = len(rim)

        rings = []
        for i in range(n):
            c = rim[i] + fwd * 0.016
            t = (rim[(i + 1) % n] - rim[i - 1]).normalized()
            out = (rim[i] - centre)
            out = (out - t * out.dot(t)).normalized()
            side = t.cross(out)
            r = 0.028
            rings.append([rb.verts.new(c + (out * math.cos(a) * 1.15 + side * math.sin(a)) * r) for a in [k * math.tau / 10 for k in range(10)]])
        for i in range(n):
            A, B = rings[i], rings[(i + 1) % n]
            for k in range(10):
                rb.faces.new([A[k], A[(k + 1) % 10], B[(k + 1) % 10], B[k]])
        ruff_me = bpy.data.meshes.new("ruff")
        rb.to_mesh(ruff_me)
        rb.free()
        ruff_o = bpy.data.objects.new(name + "_ruff", ruff_me)
        bpy.context.collection.objects.link(ruff_o)
        parts.append(ruff_o)

    # the regions as a lookup: nearest surface of what went in -> its garment
    srcs = []
    for o in parts:
        dg = bpy.context.evaluated_depsgraph_get()
        e = o.evaluated_get(dg)
        mm = bpy.data.meshes.new_from_object(e, depsgraph=dg)
        if o is body_o:
            freg = []
            for p in mm.polygons:
                rs = [region[i] for i in p.vertices]
                freg.append(max(set(rs), key=rs.count))
        else:
            freg = ["hood" if o is hood_o else "ruff"] * len(mm.polygons)
        verts = [v.co.copy() for v in mm.vertices]
        polys = [tuple(p.vertices) for p in mm.polygons]
        srcs.append((BVHTree.FromPolygons(verts, polys), freg))

    # ---- fuse ----
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body_o
    for o in parts:
        bpy.context.view_layer.objects.active = o
        for md in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=md.name)
    bpy.context.view_layer.objects.active = body_o
    bpy.ops.object.join()
    fig = bpy.context.view_layer.objects.active
    fig.name = name
    rm = fig.modifiers.new("remesh", "REMESH")
    rm.mode = "VOXEL"
    rm.voxel_size = 0.0055
    bpy.ops.object.modifier_apply(modifier="remesh")

    # ---- folds and baffles, in the skin ----
    me = fig.data
    me.update()
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.normal_update()
    kinds = []
    cols = []
    ruffs = []
    C = f["colour"]
    for v in bm.verts:
        best, r = 1e9, "parka"
        for tree, freg in srcs:
            hit = tree.find_nearest(v.co, 0.05)
            if hit[0] is not None and hit[3] < best:
                best, r = hit[3], freg[hit[2]]
        p = v.co
        n = v.normal
        amp = 0.0
        if r == "parka":
            # a down parka's quilted baffles, about 11 cm apart, plumper across the back and the chest
            # (the period wanders a little, so the rows are sewn, not ruled)
            amp = 0.0036 * (math.cos(2 * math.pi * p.z / (0.11 + 0.012 * math.sin(7 * p.x + 5 * p.y))) ** 2) - 0.0018
        if r in ("parka", "trousers", "cuff", "collar", "hood"):
            # creases: a few sheared waves, so they run as cloth creases do and not as a lattice
            w = (math.sin(41 * p.x + 23 * p.y + 9 * p.z) * math.sin(13 * p.z - 29 * p.x + 3.1)
                 + 0.6 * math.sin(67 * p.y - 31 * p.z + 1.7 + 7 * math.sin(11 * p.x)))
            amp += 0.0035 * w * (0.6 if r == "hood" else 1.0)
        v.co += n * amp
        ruffs.append(r == "ruff")
        if r == "head":
            r = "hood"
        if r == "face" and (p - centre).dot(up) < -0.035:
            r = "gaiter"
        cols.append(C.get(r, C["parka"]))
        kinds.append(FUR if r == "ruff" else RUBBER if r == "boot" else CLOTH)
    # the ruff's beads run together into one soft roll before its tufts go in
    bm.verts.ensure_lookup_table()
    rv = [v for v in bm.verts if ruffs[v.index]]
    if rv:
        for _ in range(12):
            bmesh.ops.smooth_vert(bm, verts=rv, factor=0.6, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bm.normal_update()
        for v in rv:
            # tufts of fur, a couple of centimetres across
            p = v.co
            v.co += v.normal * (0.0022 * math.sin(260 * p.x + 210 * p.y) * math.sin(230 * p.z + 1.3) + 0.0014 * math.sin(380 * p.y - 330 * p.z))
    bm.to_mesh(me)
    bm.free()
    sm = fig.modifiers.new("smooth", "SMOOTH")
    sm.factor = 0.5
    sm.iterations = 2
    bpy.ops.object.modifier_apply(modifier="smooth")
    # colours on the vertices, then decimate (the colours go with the collapse)
    ca = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    for i, c in enumerate(cols):
        ca.data[i].color = (c[0], c[1], c[2], kinds[i] / 8.0)
    me.color_attributes.active_color = ca
    dm = fig.modifiers.new("dec", "DECIMATE")
    dm.ratio = min(1.0, 26000 / max(1, len(me.polygons)))
    bpy.ops.object.modifier_apply(modifier="dec")
    for p in me.polygons:
        p.use_smooth = True
    print(f"FIGURE {name}: {len(me.vertices)} verts {len(me.polygons)} faces")
    brow = centre + fwd * 0.115 + up * 0.075
    eye = centre + fwd * 0.09 + up * 0.02
    sled = lambda v: (round(v.x, 4), round(v.z, 4), round(-v.y, 4))
    print(f"POINTS {name}: brow {sled(brow)} eye {sled(eye)} head {sled(centre)} up {sled(up)} fwd {sled(fwd)}")
    return fig


figs = []
for name, f in FIGURES.items():
    fig = build(name, f)
    # keep it: move it out of the way of the next build's clean-up
    fig.name = name + "_keep"
    data = fig.data.copy()
    figs.append((name, data))
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
for name, data in figs:
    o = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(o)
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True, export_normals=True,
                          export_vertex_color="ACTIVE", export_materials="NONE", export_yup=True)
print("WROTE", OUT)
