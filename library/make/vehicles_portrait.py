"""Photograph a finished pack in Blender, on asphalt between two rows of houses, to judge its shape: python vehicles_portrait.py NAME OUT.png [view] [paint]"""
import gzip, json, struct, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
from mathutils import Vector
DIR = Path(__file__).resolve().parents[2] / "viewer/public/vehicles"
MATS = None


def read(name):
    raw = gzip.decompress((DIR / f"{name}.bin").read_bytes()); n = struct.unpack("<I", raw[:4])[0]
    h, b = json.loads(raw[4:4 + n]), raw[4 + n:]
    out = []
    for k in h["blocks"]:
        c = k["verts"]
        p = np.cumsum(np.frombuffer(b, "<i2", c * 3, k["pos"]).reshape(3, c).astype(int), 1).T / 4096
        o = np.cumsum(np.frombuffer(b, "<i2", c * 2, k["nor"]).reshape(2, c).astype(int), 1).T / 2047
        z = 1 - np.abs(o).sum(1); q = np.maximum(-z, 0)
        m = np.stack([o[:, 0] - np.where(o[:, 0] >= 0, q, -q), o[:, 1] - np.where(o[:, 1] >= 0, q, -q), z], 1); m /= np.linalg.norm(m, axis=1, keepdims=True)
        a = np.frombuffer(b, "u1", c * 2, k["mat"]).reshape(2, c)
        t = np.cumsum(np.frombuffer(b, "<i4" if k["wide"] else "<i2", k["tris"] * 3, k["idx"]).astype(int)).reshape(-1, 3)
        out.append((k["lod"], k["half"], p, m, a[0], a[1] / 255, t))
    return h, out


PAINT = dict(silver=(.42, .43, .44), white=(.80, .80, .78), black=(.008, .008, .010), red=(.30, .012, .012), blue=(.018, .05, .16), grey=(.07, .075, .08), yellow=(.75, .36, .01), beige=(.4, .34, .24))


def shoot(name, out, view="three", paint="silver", lod=2, wheel="w_five", size=(1100, 690), samples=20):
    from vehicles_mats import MATS as MM
    bpy.ops.wm.read_factory_settings(use_empty=True)
    S = bpy.context.scene
    S.render.engine = "CYCLES"; S.cycles.samples = samples; S.cycles.use_denoising = True; S.cycles.max_bounces = 6; S.render.threads_mode = "FIXED"; S.render.threads = 3
    S.view_settings.view_transform = "AgX"; S.view_settings.exposure = .1
    w = bpy.data.worlds.new("w"); S.world = w; w.use_nodes = True
    bg = w.node_tree.nodes["Background"]; tx = w.node_tree.nodes.new("ShaderNodeTexGradient"); 
    co = w.node_tree.nodes.new("ShaderNodeTexCoord"); sp = w.node_tree.nodes.new("ShaderNodeSeparateXYZ"); ra = w.node_tree.nodes.new("ShaderNodeValToRGB")
    ra.color_ramp.elements[0].color = (.85, .92, 1.0, 1); ra.color_ramp.elements[1].color = (.12, .25, .55, 1)
    w.node_tree.links.new(co.outputs["Generated"], sp.inputs[0]); w.node_tree.links.new(sp.outputs["Z"], ra.inputs[0]); w.node_tree.links.new(ra.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 1.1
    sun = bpy.data.objects.new("s", bpy.data.lights.new("s", "SUN")); sun.data.energy = 3.4; sun.data.angle = .01; sun.rotation_euler = (.75, .25, .9); S.collection.objects.link(sun)

    def mat(n, col, rough, metal=0, coat=0, trans=0, emit=0):
        m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*col, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal; b.inputs["Coat Weight"].default_value = coat; b.inputs["Coat Roughness"].default_value = .02
        if emit: b.inputs["Emission Color"].default_value = (*col, 1); b.inputs["Emission Strength"].default_value = emit
        if trans:
            t = m.node_tree; g = t.nodes.new("ShaderNodeBsdfTransparent"); g.inputs[0].default_value = (*col, 1); gl = t.nodes.new("ShaderNodeBsdfGlossy"); gl.inputs["Roughness"].default_value = .01
            fr = t.nodes.new("ShaderNodeFresnel"); fr.inputs[0].default_value = 1.6; mx = t.nodes.new("ShaderNodeMixShader")
            t.links.new(fr.outputs[0], mx.inputs[0]); t.links.new(g.outputs[0], mx.inputs[1]); t.links.new(gl.outputs[0], mx.inputs[2]); t.links.new(mx.outputs[0], t.nodes["Material Output"].inputs[0])
        return m
    P = PAINT[paint]
    T = dict(paint=(P, .35, .25, 1), paint2=((.8, .8, .78), .35, 0, 1), gloss=((.006, .006, .007), .12, 0, .6), plastic=((.022, .022, .023), .62), rubber=((.014, .014, .014), .8), chrome=((.75, .76, .78), .07, 1), alloy=((.52, .53, .55), .28, .9), gap=((.004,) * 3, .9), trim=((.045, .044, .042), .8),
             liner=((.32, .31, .29), .95), seat=((.05, .05, .052), .85), glass=((.70, .77, .74), .02, 0, 0, 1), tinted=((.10, .11, .11), .02, 0, 0, 1), lens=((.93, .94, .95), .02, 0, 0, 1), reflector=((.75, .76, .78), .16, .95), beam=((.85, .88, .92), .1, .2), drl=((.8, .82, .85), .3), tail=((.22, .006, .008), .12, 0, 1),
             tail_lit=((.45, .012, .014), .2, 0, 1), amber=((.55, .16, .01), .2, 0, 1), reverse=((.6, .6, .6), .2, 0, 1), under=((.01, .01, .01), .9), disc=((.33, .32, .31), .35, .9), skin=((.45, .28, .2), .6), cloth=((.05, .06, .1), .9), sign=((.8, .75, .5), .4), mirror=((.8, .82, .84), .02, 1), steel=((.12, .12, .125), .45, .5),
             plate_f=((.8, .8, .8), .5), plate_r=((.8, .8, .8), .5), white=((.72, .72, .70), .4, 0, .5), dash=((.02, .02, .021), .75), hair=((.02, .015, .01), .8), box=((.72, .72, .70), .45), screen=((.02, .02, .02), .1))
    ms = [mat(n, *T.get(n, T["gap"])) for n in MM]

    def add(p, n, k, t, m4=None):
        me = bpy.data.meshes.new("x"); me.from_pydata([(a, -c, b) for a, b, c in p], [], t.tolist())
        for m in ms: me.materials.append(m)
        me.polygons.foreach_set("material_index", k[t[:, 0]].astype(int)); me.polygons.foreach_set("use_smooth", np.ones(len(t), bool))
        me.update()
        q = np.nan_to_num(np.stack([n[:, 0], -n[:, 2], n[:, 1]], 1))[t.reshape(-1)].astype(np.float32)
        me.attributes.new("custom_normal", "FLOAT_VECTOR", "CORNER").data.foreach_set("vector", q.ravel())
        o = bpy.data.objects.new("x", me); S.collection.objects.link(o)
    h, blocks = read(name)
    isw = h.get("wheel")
    for l, half, p, n, k, ao, t in blocks:
        if l != lod: continue
        add(p, n, k, t)
        if half: add(p * [-1, 1, 1], n * [-1, 1, 1], k, t[:, ::-1])
    if not isw and lod:
        _, wb = read(h.get("wheels", [wheel])[0] if wheel == "w_five" else wheel)
        for z in h["axles"]:
            for l, _, p, n, k, ao, t in wb:
                if l != lod: continue
                s = h["wheelR"] / .33; q = p * [h["wheelW"] / .215, s, s] + [h["wheelX"], h["wheelR"], z]
                add(q, n, k, t); add(q * [-1, 1, 1], n * [-1, 1, 1], k, t[:, ::-1])
    # the street: tar, a kerb, a row of house fronts either side
    def slab(x0, x1, y0, y1, z0, z1, m):
        bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)); o = bpy.context.object; o.scale = (x1 - x0, y1 - y0, z1 - z0); o.data.materials.append(m)
    slab(-300, 300, -300, 300, -1, 0, mat("tar", (.075, .073, .07), .9))
    cols = [(.45, .3, .2), (.6, .55, .45), (.35, .4, .42), (.62, .45, .25), (.3, .12, .09), (.5, .5, .5)]
    if not isw:
        for i in range(-6, 6):
            c = mat("wall", cols[i % 6], .9)
            for s in (-1, 1): slab(*sorted((s * 11, s * 20)), i * 8, i * 8 + 7.8, 0, 9 + (i * 7 % 5), c)
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); S.collection.objects.link(cam); S.camera = cam
    L = 1 if isw else (h["zf"] - h["zr"]) / 4.7
    V = dict(stern=((1.9, 10.6, 1.8), (-.15, 6.3, 1.55), 38), three=((4.6, -5.2, 1.6), (0.1, -.15, .62), 42), rear=((3.6, 6.0, 1.7), (0, .2, .65), 42), side=((9, 0, 1.2), (0, 0, .68), 50), front=((0.6, -7.5, 1.4), (0, 0, .65), 50), low=((2.6, -4.0, .5), (.3, -.8, .55), 32), face=((1.5, -4.3, 1.15), (.35, -2, .62), 40), tail=((1.4, 4.5, 1.2), (.35, 2, .7), 40), top=((3.0, -4.5, 4.2), (0, 0, .7), 40), wheel=((2.6, -2.4, .7), (.85, -1.3, .35), 50), glass=((2.7, -.2, 1.5), (0, .1, 1.05), 28), w=((1.2, -.5, .45), (-.1, 0, .33), 50))[view]
    a, b = Vector(V[0]), Vector(V[1])
    if not isw and view in ("three", "rear", "side", "front", "top"): a = b + (a - b) * L * h.get("tall", 1); b.z *= h.get("tall", 1)
    if isw: slab(-3, 3, -3, 3, -.001, .0, ms[0]) if False else None
    cam.location = a; cam.rotation_euler = (b - a).to_track_quat("-Z", "Y").to_euler(); cam.data.lens = V[2]
    if isw:
        for o in S.collection.objects:
            if o.name.startswith("x"): o.location.z = .33
    S.render.resolution_x, S.render.resolution_y = size; S.render.filepath = out; S.render.image_settings.file_format = "PNG"
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    a = sys.argv[1:]
    shoot(a[0], a[1], a[2] if len(a) > 2 else "three", a[3] if len(a) > 3 else "silver", int(a[4]) if len(a) > 4 else 2, a[5] if len(a) > 5 else "w_five")
