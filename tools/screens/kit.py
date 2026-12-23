"""What the scenes share: Poly Haven's models and skies fetched once, a clean stage, studio lamps, materials, and the drawing itself.

Everything fetched is CC0. It is kept in SCREENS_CACHE (or ~/.cache/photocopy/screens), never in the repository.
"""

from __future__ import annotations

import json
import math
import os
import urllib.request
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

CACHE = Path(os.environ.get("SCREENS_CACHE", Path.home() / ".cache/photocopy/screens"))
QUICK = float(os.environ.get("QUICK", 0))  # a share of the size, to look at a scene in seconds
THREADS = int(os.environ.get("THREADS", 2))


# ------------------------------------------------------------------------------------------------ what is fetched

def fetch(url: str, to: Path) -> Path:
    if not to.exists():
        to.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=300) as r:
            part = to.with_suffix(to.suffix + ".part")
            part.write_bytes(r.read())
            part.rename(to)
    return to


def sky_file(name: str, res: str = "2k") -> Path:
    return fetch(f"https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/{res}/{name}_{res}.hdr", CACHE / "skies" / f"{name}_{res}.hdr")


def model_file(name: str, res: str = "2k") -> Path:
    home = CACHE / "models" / f"{name}_{res}"
    told = json.loads(fetch(f"https://api.polyhaven.com/files/{name}", home / "files.json").read_text())["gltf"]
    told = told.get(res) or told[max(told, key=lambda k: int(k[:-1]) if int(k[:-1]) <= int(res[:-1]) else 0)]
    for rel, f in told["gltf"]["include"].items():
        fetch(f["url"], home / rel)
    return fetch(told["gltf"]["url"], home / f"{name}.gltf")


def model(name: str, res: str = "2k", at=(0, 0, 0), size: float | None = None, turn=(0, 0, 0), only: str | None = None, floor: bool = True, ripe: float = 0):
    """A Poly Haven model as one empty with all of it below. `size` is its longest side; `only` keeps the parts so named; `floor` stands it on z = 0."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(model_file(name, res)))
    new = [o for o in bpy.data.objects if o not in before]
    if only:
        for o in [o for o in new if o.type == "MESH" and only not in o.name]:
            new.remove(o)
            bpy.data.objects.remove(o)
    bpy.context.view_layer.update()
    pts = np.array([o.matrix_world @ Vector(c) for o in new if o.type == "MESH" for c in o.bound_box])
    lo, hi = pts.min(0), pts.max(0)
    mid = (lo + hi) / 2
    if floor:
        mid[2] = lo[2]
    inner = bpy.data.objects.new(name + "-in", None)
    outer = bpy.data.objects.new(name, None)
    for e in (inner, outer):
        bpy.context.collection.objects.link(e)
    inner.parent = outer
    for o in new:
        if o.parent is None:
            o.parent = inner
    inner.location = -Vector(mid)
    outer.scale = [size / float((hi - lo).max())] * 3 if size else (1, 1, 1)
    outer.location = at
    outer.rotation_euler = [math.radians(a) for a in turn]
    return outer


def copy(root, at, turn=(0, 0, 0), scale: float = 1):
    """The same thing again somewhere else."""
    def one(o):
        c = o.copy()
        bpy.context.collection.objects.link(c)
        for k in o.children:
            made = one(k)
            made.parent, made.matrix_parent_inverse = c, k.matrix_parent_inverse
        return c
    c = one(root)
    c.location = at
    c.rotation_euler = [math.radians(a) for a in turn]
    c.scale = [s * scale for s in root.scale]
    return c


# ------------------------------------------------------------------------------------------------ the stage

def stage(size: tuple[int, int], samples: int = 100, look: str = "", exposure: float = 0, seed: int = 0):
    """An empty scene. Colours come out as they are, as on a product shot; with an AgX `look`, as film would have them."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.render.threads_mode, s.render.threads = "FIXED", THREADS
    k = QUICK or 1
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = round(size[0] * k), round(size[1] * k), 100
    c = s.cycles
    c.device, c.samples, c.use_denoising, c.denoiser, c.seed = "CPU", max(24, round(samples * (.6 if QUICK else 1))), True, "OPENIMAGEDENOISE", seed
    c.use_adaptive_sampling, c.adaptive_threshold = True, .015
    c.max_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces, c.volume_bounces = 14, 8, 14, 16, 1
    c.sample_clamp_indirect = 12
    s.view_settings.view_transform = "AgX" if look else "Khronos PBR Neutral"
    if look:
        s.view_settings.look = look
    s.view_settings.exposure = exposure
    s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    back((0, 0, 0))
    return s


def back(colour, strength: float = 1) -> None:
    """Nothing but one colour all round."""
    b = bpy.context.scene.world.node_tree.nodes["Background"]
    b.inputs[0].default_value, b.inputs[1].default_value = (*colour, 1), strength


def sky(name: str, turn: float = 0, strength: float = 1, res: str = "2k", seen: bool = False, sat: float = 1) -> None:
    """Light from a photographed sky or studio. The camera sees it only if `seen`; else black, or the backdrop."""
    t = bpy.context.scene.world.node_tree
    n, l = t.nodes, t.links
    env, map_, at, out, bg, hsv = n.new("ShaderNodeTexEnvironment"), n.new("ShaderNodeMapping"), n.new("ShaderNodeTexCoord"), n["World Output"] if "World Output" in n else n.new("ShaderNodeOutputWorld"), n["Background"], n.new("ShaderNodeHueSaturation")
    env.image = bpy.data.images.load(str(sky_file(name, res)))
    map_.inputs["Rotation"].default_value[2] = math.radians(turn)
    hsv.inputs["Saturation"].default_value = sat
    l.new(at.outputs["Generated"], map_.inputs[0]); l.new(map_.outputs[0], env.inputs[0]); l.new(env.outputs[0], hsv.inputs["Color"]); l.new(hsv.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = strength
    if not seen:
        mix, dark, ray = n.new("ShaderNodeMixShader"), n.new("ShaderNodeBackground"), n.new("ShaderNodeLightPath")
        dark.inputs[0].default_value = (0, 0, 0, 1)
        l.new(ray.outputs["Is Camera Ray"], mix.inputs[0]); l.new(bg.outputs[0], mix.inputs[1]); l.new(dark.outputs[0], mix.inputs[2]); l.new(mix.outputs[0], out.inputs[0])


def camera(at, to, lens: float = 85, f: float = 0, focus=None, shift=(0, 0), roll: float = 0):
    c = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    bpy.context.collection.objects.link(c)
    c.location = at
    q = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y")
    c.rotation_euler = q.to_euler()
    c.rotation_euler.rotate_axis("Z", math.radians(roll))
    d = c.data
    d.lens, d.sensor_width, d.sensor_fit = lens, 36, "AUTO"
    d.shift_x, d.shift_y = shift
    d.clip_start, d.clip_end = .001, 1000
    if f:
        d.dof.use_dof, d.dof.aperture_fstop, d.dof.aperture_blades = True, f, 9
        d.dof.focus_distance = (Vector(focus or to) - Vector(at)).length
    bpy.context.scene.camera = c
    return c


def lamp(at, to, size=(1, 1), power: float = 100, colour=(1, 1, 1), seen: bool = False, spread: float = 180):
    """A softbox: a lit rectangle that shiny things show."""
    d = bpy.data.lights.new("lamp", "AREA")
    d.shape, d.size, d.size_y, d.energy, d.color, d.spread = "RECTANGLE", size[0], size[1], power, colour, math.radians(spread)
    o = bpy.data.objects.new("lamp", d)
    bpy.context.collection.objects.link(o)
    o.location = at
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    o.visible_camera = seen
    return o


def sun(toward, power: float = 3, colour=(1, .95, .88), soft: float = 1):
    """Hard light. `toward` is where it falls to."""
    d = bpy.data.lights.new("sun", "SUN")
    d.energy, d.color, d.angle = power, colour, math.radians(soft)
    o = bpy.data.objects.new("sun", d)
    bpy.context.collection.objects.link(o)
    o.rotation_euler = Vector(toward).to_track_quat("-Z", "Y").to_euler()
    return o


# ------------------------------------------------------------------------------------------------ materials

def stuff(name: str, colour=(.8, .8, .8), rough: float = .5, metal: float = 0, glass: float = 0, ior: float = 1.5, coat: float = 0, coat_rough: float = .03, sub: float = 0, sub_r=(1, .4, .2), sub_scale: float = .01,
          sheen: float = 0, glow: float = 0, film: float = 0, aniso: float = 0, spec: float = .5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    for k, v in {"Base Color": (*colour, 1), "Roughness": rough, "Metallic": metal, "Transmission Weight": glass, "IOR": ior, "Coat Weight": coat, "Coat Roughness": coat_rough, "Subsurface Weight": sub, "Subsurface Radius": sub_r,
                 "Subsurface Scale": sub_scale, "Sheen Weight": sheen, "Emission Color": (*colour, 1), "Emission Strength": glow, "Thin Film Thickness": film, "Anisotropic": aniso, "Specular IOR Level": spec}.items():
        b.inputs[k].default_value = v
    return m


def grain(m, scale: float = 200, strength: float = .2, depth: float = .001, detail: float = 4, stretch=(1, 1, 1), rough: float = 0, kind: str = "noise", at: str = "Object"):
    """The unevenness every real surface has: a bump, and where asked roughness that comes and goes."""
    t = m.node_tree
    n, l, b = t.nodes, t.links, t.nodes["Principled BSDF"]
    co, mp, no, bu = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeMapping"), n.new("ShaderNodeTexNoise" if kind == "noise" else "ShaderNodeTexVoronoi"), n.new("ShaderNodeBump")
    mp.inputs["Scale"].default_value = stretch
    no.inputs["Scale"].default_value = scale
    if kind == "noise":
        no.inputs["Detail"].default_value = detail
    bu.inputs["Strength"].default_value, bu.inputs["Distance"].default_value = strength, depth
    l.new(co.outputs[at], mp.inputs[0]); l.new(mp.outputs[0], no.inputs["Vector"]); l.new(no.outputs[0], bu.inputs["Height"]); l.new(bu.outputs[0], b.inputs["Normal"])
    if rough:
        r = n.new("ShaderNodeMapRange")
        base = b.inputs["Roughness"].default_value
        r.inputs["From Min"].default_value, r.inputs["From Max"].default_value, r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = .3, .7, max(0, base - rough), base + rough
        l.new(no.outputs[0], r.inputs[0]); l.new(r.outputs[0], b.inputs["Roughness"])
    return m


def drawn(m, image, rough_from: bool = False):
    """A picture (path, or an array of rows from the top) as the colour of a material, by the mesh's own uv."""
    t = m.node_tree
    im = t.nodes.new("ShaderNodeTexImage")
    im.image = picture(image)
    t.links.new(im.outputs[0], t.nodes["Principled BSDF"].inputs["Base Color"])
    return im


def picture(a, name: str = "drawn"):
    if isinstance(a, (str, Path)):
        return bpy.data.images.load(str(a))
    h, w = a.shape[:2]
    i = bpy.data.images.new(name, w, h)
    i.pixels.foreach_set(np.dstack([a[::-1, :, :3], np.ones((h, w))]).astype(np.float32).ravel())
    i.pack()
    return i


# ------------------------------------------------------------------------------------------------ shapes

def mesh(name: str, verts, faces, mat=None, smooth: bool = True, uv=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces])
    if uv is not None:
        lay = me.uv_layers.new()
        idx = np.empty(len(me.loops), int)
        me.loops.foreach_get("vertex_index", idx)
        lay.data.foreach_set("uv", np.asarray(uv, np.float32)[idx].ravel())
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    if mat:
        me.materials.append(mat)
    return o


def lathe(name: str, profile, mat=None, n: int = 128, close: bool = False, round_: float = 0):
    """Turned on a wheel round z: (radius, height) from one end to the other."""
    p = np.asarray(profile, float)
    if round_:
        p = _rounded(p, round_, close)
    k, a = len(p), np.linspace(0, 2 * np.pi, n + 1)
    v = np.stack([np.outer(p[:, 0], np.cos(a)), np.outer(p[:, 0], np.sin(a)), np.repeat(p[:, 1:], n + 1, 1)], -1).reshape(-1, 3)
    rows = range(k if close else k - 1)
    f = [((i * (n + 1)) + j, (i * (n + 1)) + j + 1, ((i + 1) % k * (n + 1)) + j + 1, ((i + 1) % k * (n + 1)) + j) for i in rows for j in range(n)]
    run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    uv = np.stack([np.tile(a / (2 * np.pi), k), np.repeat(run / max(run[-1], 1e-9), n + 1)], -1)
    return mesh(name, v, f, mat, uv=uv)


def _rounded(p, r, close=False, n=5):
    """The same outline with its corners taken off."""
    out = []
    m = len(p)
    for i in range(m):
        if not close and i in (0, m - 1):
            out.append(p[i])
            continue
        a, b, c = p[i - 1], p[i], p[(i + 1) % m]
        u, w = a - b, c - b
        lu, lw = np.hypot(*u), np.hypot(*w)
        if lu < 1e-9 or lw < 1e-9 or abs(np.cross(np.append(u / lu, 0), np.append(w / lw, 0))[2]) < .15:
            out.append(b)
            continue
        q = min(r, lu * .45, lw * .45)
        s, e = b + u / lu * q, b + w / lw * q
        for t in np.linspace(0, 1, n):
            out.append((1 - t) ** 2 * s + 2 * t * (1 - t) * b + t * t * e)
    return np.array(out)


def block(name: str, size, mat=None, round_: float = 0, at=(0, 0, 0), segments: int = 6):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at)
    o = bpy.context.object
    o.name, o.scale = name, size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if round_:
        b = o.modifiers.new("b", "BEVEL")
        b.width, b.segments, b.limit_method = round_, segments, "NONE"
        o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))
        w = o.modifiers.new("w", "WEIGHTED_NORMAL")
        w.keep_sharp = False
    if mat:
        o.data.materials.append(mat)
    return o


def slab(name: str, w: float, h: float, d: float, corner: float, mat=None, edge: float = 0, n: int = 16, at=(0, 0, 0)):
    """A plate with round corners standing up, its face toward -y: a phone, a bottle's body."""
    pts = [(sx * (w / 2 - corner) + corner * math.cos(a), sz * (h / 2 - corner) + corner * math.sin(a)) for q, (sx, sz) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]) for a in np.linspace(q * math.pi / 2, (q + 1) * math.pi / 2, n)]
    k = len(pts)
    v = [(x, -d / 2, z) for x, z in pts] + [(x, d / 2, z) for x, z in pts]
    f = [tuple(range(k)), tuple(range(2 * k - 1, k - 1, -1))] + [((i + 1) % k, i, i + k, (i + 1) % k + k) for i in range(k)]
    o = mesh(name, v, f, mat, uv=[(x / w + .5, z / h + .5) for x, z in pts] * 2)
    o.location = at
    if edge:
        b = o.modifiers.new("b", "BEVEL")
        b.width, b.segments, b.limit_method, b.angle_limit = edge, 6, "ANGLE", math.radians(40)
        b.harden_normals = True
    return o


def ball(name: str, r: float, mat=None, at=(0, 0, 0), scale=(1, 1, 1), n: int = 48):
    a = np.linspace(-np.pi / 2, np.pi / 2, n // 2 + 1)
    o = lathe(name, np.column_stack([np.maximum(r * np.cos(a), 1e-6), r * np.sin(a)]), mat, n)
    o.location, o.scale = at, scale
    return o


def cove(mat, wide: float = 20, deep: float = 4, high: float = 10, bend: float = 2, z: float = 0):
    """The paper of a studio: floor and wall in one sweep."""
    prof = [(-wide, z), (deep - bend, z)] + [(deep - bend + bend * math.sin(a), z + bend - bend * math.cos(a)) for a in np.linspace(0, math.pi / 2, 24)] + [(deep, z + high)]
    return mesh("cove", [(x, y, h) for y, h in prof for x in (-wide, wide)], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(prof) - 1)], mat)


def sheet(name: str, fn, nx: int, ny: int, mat=None):
    """A surface over the unit square: `fn(u, v)` gives x, y, z arrays."""
    u, v = np.meshgrid(np.linspace(0, 1, nx), np.linspace(0, 1, ny))
    p = np.stack(fn(u, v), -1).reshape(-1, 3)
    f = [(j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i) for j in range(ny - 1) for i in range(nx - 1)]
    return mesh(name, p, f, mat, uv=np.stack([u, v], -1).reshape(-1, 2))


def drops(target, count: int, size=(.001, .004), seed: int = 1, flat: float = .5, keep=None, mat=None, run: float = 0):
    """Beads of water on a turned or any other smooth mesh: many small, few large, none in another."""
    rng = np.random.default_rng(seed)
    dg = bpy.context.evaluated_depsgraph_get()
    e = target.evaluated_get(dg)
    me = e.to_mesh()
    me.calc_loop_triangles()
    V = np.array([target.matrix_world @ v.co for v in me.vertices])
    T = np.array([t.vertices[:] for t in me.loop_triangles])
    N = np.array([(target.matrix_world.to_3x3() @ Vector(v.normal)).normalized() for v in me.vertices])
    e.to_mesh_clear()
    a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    mat = mat or stuff("water", (1, 1, 1), 0, glass=1, ior=1.33)
    bead = ball("bead", 1, mat, n=20)
    bead.location = (0, 0, -1000)
    got, rad = [], []
    for _ in range(count * 3):
        if len(got) >= count:
            break
        t = rng.choice(len(T), p=area / area.sum())
        u, w = sorted(rng.random(2))
        q = a[t] * u + b[t] * (w - u) + c[t] * (1 - w)
        nn = N[T[t, 0]] * u + N[T[t, 1]] * (w - u) + N[T[t, 2]] * (1 - w)
        r = size[0] * (size[1] / size[0]) ** (rng.random() ** 2.6)
        if keep and not keep(q) or got and (np.linalg.norm(np.array(got) - q, axis=1) < (np.array(rad) + r) * 1.02).any():
            continue
        got.append(q)
        rad.append(r)
        o = bead.copy()
        bpy.context.collection.objects.link(o)
        o.location = q
        o.rotation_mode = "QUATERNION"
        o.rotation_quaternion = Vector(nn).to_track_quat("Z", "Y")
        o.scale = (r * rng.uniform(.85, 1.1), r * rng.uniform(.9, 1.2), r * flat * rng.uniform(.8, 1.1))
    return got


def noise2(seed: int = 0, waves: int = 24, low: float = .4, high: float = 3):
    """Smooth unevenness of x and y, as a sum of waves that run every way."""
    r = np.random.default_rng(seed)
    f = low * (high / low) ** r.random(waves)
    a, ph = r.random(waves) * 2 * np.pi, r.random(waves) * 2 * np.pi
    def at(x, y):
        return sum(np.sin((x * math.cos(q) + y * math.sin(q)) * k * 2 * np.pi + p) / k ** .9 for k, q, p in zip(f, a, ph)) / waves ** .5
    return at


def shoot(name: str, out: Path) -> Path:
    s = bpy.context.scene
    s.render.image_settings.file_format, s.render.image_settings.color_depth = "PNG", "8"
    out.mkdir(parents=True, exist_ok=True)
    s.render.filepath = str(out / f"{name}.png")
    bpy.ops.render.render(write_still=True)
    return out / f"{name}.png"
