"""Where the goods of a shop window are set out and photographed: Cycles, straight on, with no perspective, so that one picture
serves a window of any width. Metres; x to the right, y away from the street, z up.

    front row   what stands right behind the pane, cut out: `low` things before, `tall` ones behind, or one row as `full` as a figure
    wall        shelves, rails or hooks and what is on them, with how deep each point lies

Every picture repeats sideways: what sticks out at one edge comes in at the other.
"""

from __future__ import annotations

import math
import os
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[2] / "tools/screens"))
import kit  # noqa: E402
from kit import ball, block, lathe, mesh, sheet, stuff  # noqa: E402,F401

FRONT_W, WALL_W = 2.4, 3.0
HIGH = {"low": 0.6, "tall": 1.2, "full": 1.8, "wall": 2.25}
PITCH = {"low": 14, "tall": 9, "full": 5, "wall": 0}  # the eye looks down on what is low
DEEP = 0.5  # metres that the full swing of a wall's depth stands for
PER = float(os.environ.get("PER", 853))  # pixels a metre before it is made smaller
SAMPLES = int(os.environ.get("SAMPLES", 48))


class Set:
    """One picture being laid out."""

    def __init__(self, what: str, seed: int):
        what = what.rstrip("2")  # (a second front row is set out like the first)
        self.what, self.wide, self.high = what, WALL_W if what == "wall" else FRONT_W, HIGH[what]
        self.rng = np.random.default_rng(seed)
        kit.THREADS = int(os.environ.get("THREADS", 4))
        per = PER * (.8 if what == "wall" else 1)
        self.size = (round(self.wide * per), round(self.high * per))
        s = kit.stage(self.size, SAMPLES)
        s.view_settings.view_transform = "Standard"
        s.view_settings.exposure = EXPOSURE
        s.cycles.max_bounces, s.cycles.transmission_bounces, s.cycles.glossy_bounces, s.cycles.sample_clamp_indirect = 8, 8, 4, 4
        s.cycles.adaptive_threshold = .03
        s.render.film_transparent = what != "wall"
        s.render.use_persistent_data = False
        kit.back((1.0, .97, .93), .26)
        # what shiny things show: a bright street over there, tubes up here
        kit.lamp((0, -2.2, 3.6), (0, .15, .7), (10, 1.0), 330, (1, .97, .92))
        kit.lamp((0, -4, 1.4), (0, 0, .9), (9, 2.2), 120, (.93, .97, 1))
        self.goods = bpy.data.collections.new("goods")
        s.collection.children.link(self.goods)
        bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection.children["goods"]
        self.scene = s

    def floor(self, colour=(.45, .40, .34)):
        """What the row stands on is drawn by the page; here it only throws light back up and takes some away."""
        o = mesh("floor", [(-9, -2, 0), (9, -2, 0), (9, 2, 0), (-9, 2, 0)], [(0, 1, 2, 3)], stuff("floor", colour, .8))
        self.goods.objects.unlink(o)
        self.scene.collection.objects.link(o)
        o.visible_camera = False

    def shoot(self, out: Path, name: str) -> None:
        s, W = self.scene, self.wide
        for side in (-W, W):
            e = bpy.data.objects.new("again", None)
            e.instance_type, e.instance_collection, e.location = "COLLECTION", self.goods, (side, 0, 0)
            s.collection.objects.link(e)
        p = math.radians(PITCH[self.what])
        c = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        s.collection.objects.link(c)
        c.data.type, c.data.ortho_scale, c.data.sensor_fit = "ORTHO", W, "HORIZONTAL"
        c.data.clip_start, c.data.clip_end = .01, 40
        mid = Vector((0, 0, self.high / 2))
        way = Vector((0, math.cos(p), -math.sin(p)))
        c.location = mid - way * 8
        c.rotation_euler = way.to_track_quat("-Z", "Y").to_euler()
        s.camera = c
        s.render.resolution_y = round(self.size[1] * math.cos(p) * (kit.QUICK or 1))
        if not os.environ.get("DEPTH"):  # (only how deep the wall is, once more)
            kit.shoot(name, out)
        if self.what == "wall":
            np.save(out / f"{name}.npy", self.depth(out))

    def depth(self, out: Path, n: int = 512) -> np.ndarray:
        """Metres behind the front of the shelves, rows from the top: the same picture once more, everything in it as bright as it is far."""
        m = bpy.data.materials.new("far")
        m.use_nodes = True
        t = m.node_tree
        t.nodes.clear()
        at, one, lit, end = (t.nodes.new(k) for k in ("ShaderNodeNewGeometry", "ShaderNodeSeparateXYZ", "ShaderNodeEmission", "ShaderNodeOutputMaterial"))
        t.links.new(at.outputs["Position"], one.inputs[0])
        t.links.new(one.outputs["Y"], lit.inputs["Color"])
        t.links.new(lit.outputs[0], end.inputs["Surface"])
        s, r = self.scene, self.scene.render
        bpy.context.view_layer.material_override = m
        s.cycles.samples, s.cycles.use_denoising, s.cycles.use_adaptive_sampling = 1, False, False
        s.cycles.max_bounces = 0
        r.resolution_x, r.resolution_y, r.film_transparent, r.filter_size = n, round(n * self.high / self.wide), False, .01
        r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth = "OPEN_EXR", "RGB", "32"
        if s.world:
            s.world = None
        r.filepath = str(out / "far.exr")
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(r.filepath)
        im.colorspace_settings.name = "Non-Color"
        px = np.empty(len(im.pixels), np.float32)
        im.pixels.foreach_get(px)
        Path(r.filepath).unlink()
        return np.clip(px.reshape(r.resolution_y, n, -1)[::-1, :, 0], 0, DEEP)


EXPOSURE = float(os.environ.get("EXPOSURE", -0.72))  # so that a grey card standing in the row comes out as grey as it is

_mats: dict = {}


def fresh():
    _mats.clear()


def paint(key: str, *a, **k):
    """A material made once a scene."""
    if key not in _mats:
        _mats[key] = stuff(key, *a, **k)
    return _mats[key]


_n = 0


def printed(image, rough: float = .5, coat: float = 0, metal: float = 0, sheen: float = 0, bump=None):
    """A picture (rows from the top, sRGB) on a thing, by its uv."""
    global _n
    _n += 1
    m = stuff(f"print{_n}", (1, 1, 1), rough, metal=metal, coat=coat, sheen=sheen)
    kit.drawn(m, image)
    if bump:
        kit.grain(m, *bump)
    return m


def everything(root):
    yield root
    for k in root.children:
        yield from everything(k)


class Thing:
    """Something made once and put down many times. It stands on z = 0, its middle over the origin, its face to the street."""

    def __init__(self, *parts, name: str = "thing"):
        root = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(root)
        for p in parts:
            p.parent = root
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        pts = []
        for o in everything(root):
            if o.type == "MESH":
                e = o.evaluated_get(dg)
                pts += [e.matrix_world @ Vector(c) for c in e.bound_box]
        pts = np.array(pts)
        self.lo, self.hi = pts.min(0), pts.max(0)
        self.w, self.d, self.h = self.hi - self.lo
        self.root = root
        for o in list(everything(root)):
            for c in list(o.users_collection):
                c.objects.unlink(o)

    def put(self, x: float = 0, y: float = 0, z: float = 0, turn=0, scale: float = 1):
        """`turn`: degrees about z, or about x, y and z."""
        return kit.copy(self.root, (x, y, z), turn if isinstance(turn, tuple) else (0, 0, turn), scale)


def haven(name: str, size: float | None = None, turn=(0, 0, 0), only: str | None = None, res: str = "1k") -> Thing:
    """A model of Poly Haven's (CC0), its longest side `size` metres; `turn` is what brings its face to the street."""
    m = kit.model(name, res, size=size, turn=turn, only=only)
    for o in everything(m):  # panes over dials and pictures come in as thick black glass
        for g in (o.data.materials if o.type == "MESH" else ()):
            if g and "_glass" in g.name.lower() and (b := next((n for n in g.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)):
                for l in list(b.inputs["Alpha"].links):
                    g.node_tree.links.remove(l)
                b.inputs["Alpha"].default_value = .06
    bpy.context.view_layer.update()
    pts = np.array([o.matrix_world @ Vector(c) for o in everything(m) if o.type == "MESH" for c in o.bound_box])
    lo, hi = pts.min(0), pts.max(0)
    m.location = Vector(m.location) - Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]))
    return Thing(m, name=name)
