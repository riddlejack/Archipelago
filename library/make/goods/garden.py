"""A flower shop: heads built petal by petal, on stems, in buckets; pots, posies and wrapped bunches."""

from __future__ import annotations

import math

import bpy
import numpy as np
from mathutils import Matrix

import kit
from figures import cord, _join
from kit import ball, block, lathe, mesh, stuff
from stage import Thing, everything, haven, paint
from things import card, lin, planks, shelving

PI = math.pi
GOLDEN = 2.39996


# ------------------------------------------------------------------------------------------------ petals

def tinted(name: str, foot, tip, rough: float = .55, sheen: float = .25, veins: float = .12):
    """From the foot of a petal to its tip by its uv; no two flowers quite alike."""
    m = stuff(name, tip, rough, sheen=sheen, sub=.05, sub_scale=.004)
    t = m.node_tree
    n, l, b = t.nodes, t.links, t.nodes["Principled BSDF"]
    uv, one, ra, st, mp, mi, hs, info, rg = (n.new(k) for k in ("ShaderNodeUVMap", "ShaderNodeSeparateXYZ", "ShaderNodeValToRGB", "ShaderNodeTexNoise", "ShaderNodeMapping", "ShaderNodeMath", "ShaderNodeHueSaturation", "ShaderNodeObjectInfo", "ShaderNodeMapRange"))
    l.new(uv.outputs[0], one.inputs[0]); l.new(uv.outputs[0], mp.inputs[0])
    mp.inputs["Scale"].default_value = (9, .8, 1)
    st.inputs["Scale"].default_value = 3
    l.new(mp.outputs[0], st.inputs["Vector"])
    mi.operation = "MULTIPLY_ADD"
    mi.inputs[1].default_value = veins * 2
    l.new(st.outputs[0], mi.inputs[0]); l.new(one.outputs[1], mi.inputs[2])
    e = ra.color_ramp.elements
    e[0].color, e[1].color, e[0].position, e[1].position = (*foot, 1), (*tip, 1), .10 + veins, .75 + veins
    l.new(mi.outputs[0], ra.inputs[0]); l.new(ra.outputs[0], hs.inputs["Color"])
    l.new(info.outputs["Random"], rg.inputs[0])
    rg.inputs["To Min"].default_value, rg.inputs["To Max"].default_value = .82, 1.12
    l.new(rg.outputs[0], hs.inputs["Value"]); l.new(hs.outputs[0], b.inputs["Base Color"])
    return m


class Petals:
    """Many petals or leaves as one mesh."""

    def __init__(self):
        self.v, self.f, self.uv = [], [], []

    def add(self, r, z, wide, around: float, wrap: float = 0, cup: float = 0, ruffle: float = 0, seed: float = 0, nu: int = 9, nv: int = 12, twist: float = 0, at=(0, 0, 0)):
        """`r`, `z`, `wide`: along its length, a few points each. `wrap` 1: it lies round the flower's middle as on a barrel; 0: flat across."""
        s, u = np.linspace(0, 1, nv)[:, None], np.linspace(-.5, .5, nu)[None]
        k = np.linspace(0, 1, len(r)), np.linspace(0, 1, len(z)), np.linspace(0, 1, len(wide))
        smooth = lambda a, g: np.interp(np.linspace(0, 1, nv), np.linspace(0, 1, 40), np.convolve(np.pad(np.interp(np.linspace(0, 1, 40), g, a), 3, "edge"), np.ones(7) / 7, "valid"))[:, None]
        R, Z, B = smooth(r, k[0]), smooth(z, k[1]), smooth(wide, k[2])
        B = B * np.where(s > .9, np.sqrt(np.clip(1 - ((s - .9) / .1) ** 2 * .85, 0, 1)), 1)
        side = u * B
        wave = ruffle * s ** 2 * (np.sin(u * 13 + seed * 7) + .6 * np.sin(u * 29 + seed * 3))
        phi = side / np.maximum(R, .3 * B.max()) * wrap
        flat = side * (1 - wrap)
        rr = R + wave * .5 - cup * (u * 2) ** 2 * B * (1 if wrap else 0)
        zz = Z + wave * .5 + cup * (u * 2) ** 2 * B * (0 if wrap else 1)
        a = around + phi + twist * s
        x, y = np.cos(a) * rr - np.sin(a) * flat, np.sin(a) * rr + np.cos(a) * flat
        b = sum(len(q) for q in self.v)
        self.v.append(np.stack([x + at[0], y + at[1], np.broadcast_to(zz, x.shape) + at[2]], -1).reshape(-1, 3))
        self.uv.append(np.stack([np.broadcast_to(u + .5, x.shape), np.broadcast_to(s, x.shape)], -1).reshape(-1, 2))
        self.f += [(b + j * nu + i, b + j * nu + i + 1, b + (j + 1) * nu + i + 1, b + (j + 1) * nu + i) for j in range(nv - 1) for i in range(nu - 1)]

    def mesh(self, name, mat):
        return mesh(name, np.concatenate(self.v), self.f, mat, True, np.concatenate(self.uv))


def one(*parts, name: str = "thing") -> Thing:
    """Many small pieces grown into one, so that putting it down a hundred times costs little."""
    all_ = [o for p in parts for o in everything(p) if o.type == "MESH"]
    all_[0].data = all_[0].data.copy()
    o = _join(all_)
    at = o.matrix_world.copy()
    o.parent = None
    o.matrix_world = at
    return Thing(o, name=name)


# ------------------------------------------------------------------------------------------------ heads: the stem meets them at the origin, they look up

def green(k: int = 0):
    return tinted(f"leaf{k}", ((.10, .20, .05), (.08, .17, .07), (.16, .22, .13))[k], ((.05, .15, .03), (.035, .10, .03), (.20, .29, .20))[k], .5, .1)


def rose(rng, foot, tip, r: float = .034, open_: float = .5) -> list:
    p = Petals()
    n = 24
    for i in range(n):
        t = i / (n - 1)
        q = r * (.10 + .90 * t ** .75)
        lay, h = open_ * t ** 2.2, r * (1.65 - .35 * t)
        p.add([q * .5, q * .95, q * 1.0, q * (1 + .30 * lay), q * (1 + 1.1 * lay)], [0, h * .22, h * .55, h * .88, h * (1 - .20 * lay)], [q * .9, q * 1.9, q * 2.3, q * 2.1, q * 1.2], i * GOLDEN + rng.normal(0, .1), 1, 0, r * .035, rng.random() * 9)
    c = Petals()
    for i in range(5):
        c.add([.003, r * .7, r * 1.15], [0, -.002, -.006], [.006, .010, .002], i * 1.2566, 0, .1, nu=5, nv=6)
    return [p.mesh("rose", tinted("rose", foot, tip)), c.mesh("sepals", green(0)), ball("hip", r * .22, green(0), (0, 0, 0), n=16)]


def tulip(rng, foot, tip, r: float = .024) -> list:
    p = Petals()
    for i in range(6):
        k = 1 if i % 2 else .88
        p.add([.003, r * k, r * 1.08 * k, r * .92 * k, r * .55 * k], [0, r * .35, r * 1.2, r * 2.0, r * 2.65 + rng.normal(0, .001)], [r * .8, r * 1.6, r * 1.9, r * 1.5, r * .25], i * PI / 3, 1, .04, .0006, rng.random() * 9)
    return [p.mesh("tulip", tinted("tulip", foot, tip, .4, .3))]


def daisy(rng, foot, tip, eye=(.55, .30, .02), r: float = .042, n: int = 26, layers: int = 2, disc: float = .30, up: float = .1) -> list:
    """A daisy, a gerbera or a sunflower."""
    p = Petals()
    for l in range(layers):
        R = r * (1 - .16 * l)
        for i in range(n):
            a = (i + .5 * l) * 2 * PI / n + rng.normal(0, .03)
            z = R * (up + .16 * l) + rng.normal(0, r * .03)
            p.add([r * disc * .6, R * .6, R * float(rng.uniform(.93, 1.03))], [.002, z * .9, z * float(rng.uniform(.4, 1.1))], [r * .06, 2 * PI * r / n * .95, 2 * PI * r / n * .9, r * .05], a, 0, .10, nu=5, nv=8)
    m = stuff("eye", eye, .8)
    out = [p.mesh("rays", tinted("rays", foot, tip)), lathe("eye", [(0, -.002), (r * disc, 0), (r * disc * .96, r * .10), (r * disc * .5, r * .13), (0, r * .10)], m, 32, round_=.002)]
    q, seeds, bead = [], [], ball("bead", r * .030, m, (0, 0, 0), (1, 1, 1.6), 8)
    for i in range(90):
        t = math.sqrt((i + .5) / 90)
        o = bead.copy()
        bpy.context.collection.objects.link(o)
        o.location = (math.cos(i * GOLDEN) * t * r * disc * .95, math.sin(i * GOLDEN) * t * r * disc * .95, r * (.115 - .02 * abs(t - .5)))
        seeds.append(o)
    bead.location = (0, 0, r * .1)
    return out + seeds + [bead, ball("calyx", r * disc * .9, green(0), (0, 0, -r * disc * .42), (1, 1, .5), 20)]


def ruffled(rng, foot, tip, r: float = .034, n: int = 60) -> list:
    """A carnation, or a peony when large."""
    p = Petals()
    for i in range(n):
        t = (i + .5) / n
        e = t ** .8 * 1.75  # from straight up to a little below level
        q = r * float(rng.uniform(.85, 1.08))
        b = [0, .4, .75, 1]
        bend = [e * .55, e * .8, e, e * 1.12]
        p.add([.002 + math.sin(x) * q * s for s, x in zip(b, bend)], [math.cos(x) * q * s for s, x in zip(b, bend)], [r * .12, r * .55, r * .95, r * .75], i * GOLDEN, 0, .10, r * .10, rng.random() * 9, 9, 8)
    return [p.mesh("ruffled", tinted("ruffled", foot, tip)), lathe("cup", [(0, -r * .55), (r * .2, -r * .5), (r * .30, 0), (r * .36, r * .22)], green(0), 20)]


def cloud(rng, foot, tip, r: float = .070, n: int = 70, dot: float = .013, flat: float = .75) -> list:
    """A hydrangea: small crosses on a ball. Or, tiny, gypsophila."""
    p = Petals()
    parts, m = [], tinted("cloud", foot, tip)
    for i in range(4):
        p.add([.0005, dot * .6, dot], [0, dot * .10, dot * .05], [dot * .3, dot * 1.0, dot * .9, dot * .5], i * PI / 2, 0, .05, nu=5, nv=5)
    one = p.mesh("cross", m)
    for i in range(n):
        z = 1 - 1.35 * (i + .5) / n
        q = math.sqrt(max(0, 1 - z * z))
        a = i * GOLDEN
        o = one.copy()
        bpy.context.collection.objects.link(o)
        R = r * float(rng.uniform(.92, 1.04))
        o.location = (math.cos(a) * q * R, math.sin(a) * q * R, r * .35 + z * R * flat)
        o.rotation_euler = (0, math.acos(max(-1, min(1, z))) + float(rng.normal(0, .12)), a)
        parts.append(o)
    one.location = (0, 0, r * .35 + r * flat)
    return parts + [one, ball("inside", r * .85, green(1), (0, 0, r * .35), (1, 1, flat), 20)]


def spike(rng, foot, tip, h: float = .15, r: float = .012, n: int = 46) -> list:
    """Lavender, larkspur, stock: florets round a stalk."""
    p = Petals()
    for i in range(n):
        t = i / n
        q = r * (1 - .75 * t)
        for k in range(3):
            p.add([.002, q * .7, q], [0, q * .4, q * .3], [q * .3, q * .9, q * .4], i * GOLDEN + k * 1.1 - 1.1, 0, .1, nu=4, nv=4, at=(0, 0, t * h + rng.normal(0, .001)))
    return [p.mesh("spike", tinted("spike", foot, tip)), lathe("stalk", [(0, 0), (.0018, 0), (.0010, h), (0, h)], green(0), 8)]


def leafy(rng, k: int, stem: float, n: int, long_: float, wide: float, up: float = .7, low: float = .25, high: float = .85) -> list:
    """Leaves up a stem that ends at the origin."""
    p = Petals()
    for i in range(n):
        t = low + (high - low) * (i + .5) / n
        L = long_ * float(rng.uniform(.75, 1.15))
        p.add([.001, L * .55, L * .95], [0, L * up * .6, L * up * .5], [wide * .25, wide, wide * .85, wide * .1], i * GOLDEN + rng.normal(0, .3), 0, .12, 0, nu=5, nv=9, at=(0, 0, -stem * (1 - t)))
    return [p.mesh("leaves", green(k))]


def stem(length: float, r: float = .0022):
    return lathe("stem", [(0, -length), (r, -length), (r * .9, 0), (0, 0)], green(0), 8)


def spray(rng, foot, tip, stem_: float = .34) -> list:
    """Gypsophila: many threads with a white dot at each end."""
    parts, dot = [], ball("dot", .0042, tinted("dot", foot, tip), n=8)
    thread = green(0)
    for i in range(60):
        a, q, z = i * GOLDEN, .085 * math.sqrt((i + .5) / 60), float(rng.uniform(-.05, .035))
        z += .03 - q * .35
        o = dot.copy()
        bpy.context.collection.objects.link(o)
        o.location = (math.cos(a) * q, math.sin(a) * q, z)
        parts.append(o)
        if i % 3 == 0:
            parts.append(cord([(0, 0, -.10), (math.cos(a) * q * .5, math.sin(a) * q * .5, z * .5 - .04), (math.cos(a) * q, math.sin(a) * q, z)], .0006, thread, res=2))
    dot.location = (0, 0, .03)
    return parts + [dot]


# name: how it is made; its colours from foot to tip
C = dict(red=((.20, .004, .006), (.42, .008, .012)), pink=((.72, .50, .42), (.74, .16, .24)), blush=((.76, .62, .40), (.80, .48, .42)), white=((.70, .74, .52), (.86, .85, .80)), yellow=((.70, .32, .01), (.82, .55, .02)), orange=((.70, .26, .01), (.80, .16, .01)),
         purple=((.40, .22, .40), (.20, .04, .28)), blue=((.42, .44, .60), (.12, .16, .50)), cerise=((.70, .30, .36), (.60, .02, .14)), lilac=((.62, .55, .60), (.42, .28, .56)))
LEN = .40
NODS = dict(sunflower=52, gerbera=40, daisy=34)  # degrees


def flower(rng, kind: str, colour: str, length: float = LEN, bare: bool = False) -> Thing:
    """Stem and all (`bare`: leaves only near the head); its head is at z = `length`, its foot at 0."""
    c = C[colour]
    head, leaves = {
        "rose": lambda: (rose(rng, *c, r=float(rng.uniform(.028, .036)), open_=float(rng.uniform(.25, .75))), (1, 7, .055, .034)),
        "tulip": lambda: (tulip(rng, *c), (2, 3, .17, .035)),
        "gerbera": lambda: (daisy(rng, *c, eye=(.10, .06, .02), r=.046, n=30, layers=3), None),
        "sunflower": lambda: (daisy(rng, *C["yellow"], eye=(.055, .025, .008), r=.075, n=26, layers=2, disc=.50), (1, 5, .10, .080)),
        "daisy": lambda: (daisy(rng, *c, eye=(.70, .42, .02), r=.026, n=18, layers=1), (0, 6, .05, .012)),
        "carnation": lambda: (ruffled(rng, *c, r=.030), (2, 5, .08, .007)),
        "peony": lambda: (ruffled(rng, *c, r=.048, n=90), (1, 6, .10, .035)),
        "hydrangea": lambda: (cloud(rng, *c), (1, 5, .12, .075)),
        "lavender": lambda: (spike(rng, *c, h=.07, r=.008, n=24), (2, 6, .06, .005)),
        "larkspur": lambda: (spike(rng, *c, h=.19, r=.026, n=44), (0, 7, .06, .020)),
        "spray": lambda: (spray(rng, *c), (2, 6, .04, .005)),
        "gum": lambda: ([], (2, 26, .042, .036)),
        "fern": lambda: ([], (0, 40, .090, .012)),
    }[kind]()
    parts = head + [stem(length, .0036 if kind in ("sunflower", "hydrangea", "gerbera") else .0022)]
    if leaves:
        k, n, long_, wide = leaves
        parts += leafy(rng, k, length, n, long_, wide, low=.80 if bare else .45 if kind not in ("gum", "fern") else .30, high=.90 if head else 1.0)
    if kind in NODS:  # they turn their faces to the street
        for o in head:
            tilt = Matrix.Rotation(math.radians(NODS[kind]), 4, "X")
            bpy.context.view_layer.update()
            o.matrix_world = tilt @ o.matrix_world
    t = one(*parts, name=kind)
    return one(t.put(0, 0, length), name=kind)


def bucket(k: int = 0, h: float = .21, r: float = .088) -> Thing:
    m = paint("zinc", (.46, .47, .48), .42, metal=.9) if k == 0 else paint(f"pail{k}", ((.03, .035, .04), (.62, .60, .54), (.20, .30, .25))[k - 1], .45, coat=.2)
    if k == 0:
        kit.grain(m, 40, .15, .002, rough=.12)
    b = lathe("bucket", [(0, 0), (r * .78, 0), (r * .78, .006), (r * .92, h * .62), (r * .95, h * .63), (r * .95, h * .67), (r * .925, h * .68), (r, h - .008), (r * 1.04, h - .004), (r * 1.04, h), (r * .97, h), (r * .90, h * .75), (0, h * .75)], m, 56, round_=.002)
    return Thing(b, name="bucket")


def bunch(rng, some: list, x: float, y: float, z: float, n: int, lean: float = 26, scale: float = 1):
    """Stems standing in something whose mouth is at z: they part as they rise, the outer ones lower, none straight behind another."""
    for i in range(n):
        q = math.sqrt((i + .5) / n)
        a = i * GOLDEN + rng.normal(0, .15)
        t = some[int(rng.integers(len(some)))]
        s = scale * float(rng.uniform(.94, 1.05))
        th = lean * q + rng.normal(0, 2)
        way = (th, 0, math.degrees(a) + 90) if t.root.name.split(".")[0] not in NODS else (-th * math.sin(a), th * math.cos(a), float(rng.uniform(-30, 30)))
        t.put(x + math.cos(a) * q * .045, y + math.sin(a) * q * .045, z - .02 * q, way, s)


def wrapped(rng, some: list, paper, n: int = 11, length: float = LEN) -> Thing:
    """A bunch in a cone of paper, tied."""
    parts = []
    f = kit.noise2(int(rng.integers(1e6)), 14, 1, 4)

    def cone(u, v):
        a = (u - .5) * 2 * PI * 1.08 - PI / 2
        r = .020 + .085 * np.maximum(v - .22, 0) / .78 + .012 * (np.maximum(.22 - v, 0) / .22) + .006 * f(u * 5, v) * v
        return np.cos(a) * r, np.sin(a) * r + .004 * u, v * length * .92 + .035 * np.abs(((u * 4) % 1) - .5) * 2 * (v > .97)
    parts.append(kit.sheet("paper", cone, 70, 24, paper))
    parts.append(lathe("tie", [(.0215, .085), (.0235, .088), (.0235, .098), (.0215, .101)], paint("ribbon", (.45, .05, .08), .4, sheen=.5), 32))
    for i in range(n):
        q, a = math.sqrt((i + .5) / n), i * GOLDEN
        parts.append(some[int(rng.integers(len(some)))].put(0, 0, .02 + .02 * (1 - q), (13 * q, 0, math.degrees(a) + 90)))
    return one(*parts, name="wrapped")


def clay(r: float = .07) -> Thing:
    m = paint("clay", (.46, .19, .09), .85)
    kit.grain(m, 60, .3, .0015)
    h = r * 1.7
    return Thing(lathe("pot", [(0, 0), (r * .68, 0), (r * .92, h * .74), (r * 1.02, h * .75), (r * 1.06, h), (r * .95, h), (r * .88, h * .85), (0, h * .85)], m, 48, round_=.002), ball("soil", r * .88, paint("soil", (.035, .022, .014), 1), (0, 0, h * .84), (1, 1, .12), 24), name="clay")


def potted(rng, kind: str, colour: str = "pink", r: float = .065) -> Thing:
    """A plant in a clay pot."""
    pot, h = clay(r), r * 1.55
    parts = [pot.put()]
    p = Petals()
    if kind == "primrose":
        for i in range(16):
            L = r * float(rng.uniform(1.1, 1.6))
            p.add([.005, L * .6, L], [0, L * .35, L * .15], [.012, r * .55, r * .60, r * .2], i * GOLDEN, 0, .12, .003, i, at=(0, 0, h))
        heads = [one(*daisy(rng, C["yellow"][1], C[colour][1], (.70, .45, .02), .017, 5, 1, .22), name="p") for _ in range(2)]
        for i in range(17):
            q, a = r * .85 * math.sqrt((i + .5) / 17), i * GOLDEN
            parts.append(heads[i % 2].put(math.cos(a) * q, math.sin(a) * q, h + .055 - q * .25, (28 * q / r, 0, math.degrees(a) + 90)))
    elif kind == "echeveria":
        for i in range(34):
            t = i / 33
            L = r * (.18 + .95 * t)
            p.add([.002, L * .6, L], [.012 + .03 * (1 - t), .028 + .030 * (1 - t), .020 + .042 * (1 - t) ** .8], [r * .10, r * .42, r * .46, r * .06], i * GOLDEN, 0, .10, 0, nu=7, nv=8, at=(0, 0, h - .01))
        parts.append(p.mesh("rosette", tinted("echeveria", (.24, .36, .26), (.36, .34, .30) if colour == "pink" else (.18, .34, .28), .5, .2)))
        return one(*parts, name="potted")
    elif kind == "aspidistra":
        for i in range(13):
            L, e = float(rng.uniform(.20, .32)), float(rng.uniform(.25, .75))
            p.add([.006, L * e * .4, L * e], [0, L * .65, L * (1 - .3 * e)], [.008, .030, .042, .036, .003], i * GOLDEN, 0, .12, .002, i, nu=7, nv=16, at=(0, 0, h - .01))
    elif kind == "string":  # hangs over the rim
        for i in range(20):
            L = float(rng.uniform(.12, .26))
            a = i * GOLDEN
            for k in range(12):
                t = k / 12
                p.add([0, .010, .016], [0, .003, -.002], [.004, .014, .012, .002], a + k * 2.2, 0, .1, nu=4, nv=5, at=(math.cos(a) * r * (.5 + .75 * min(1, t * 3)), math.sin(a) * r * (.5 + .75 * min(1, t * 3)), h + .025 - max(0, t - .22) * L * 1.2))
    parts.append(p.mesh("leaves", green(1 if kind != "string" else 0)))
    return one(*parts, name="potted")


# ------------------------------------------------------------------------------------------------ the panels

def _stock(rng, which, bare: bool = False):
    return {(k, c): [flower(rng, k, c, bare=bare) for _ in range(n)] for k, c, n in which}


PAPER = [(.42, .30, .18), (.66, .62, .54), (.50, .36, .40), (.10, .14, .11)]


def florist_low(S):
    S.floor()
    rng = S.rng
    f = _stock(rng, (("rose", "blush", 3), ("daisy", "white", 2), ("lavender", "purple", 2), ("spray", "white", 1), ("rose", "cerise", 2), ("gum", "white", 1)))
    pots = [potted(rng, "primrose", "yellow"), potted(rng, "echeveria", "pink"), potted(rng, "primrose", "cerise"), potted(rng, "echeveria", "blue", .055), potted(rng, "primrose", "purple"), potted(rng, "string", r=.06)]
    tray = planks("box", (.42, .29, .16))
    x = -S.wide / 2 + .02
    for k, w in enumerate((.52, .42, .50, .40, .52)):  # crates of little pots, and between them posies in jars
        m = x + w / 2
        if k % 2 == 0:
            for a, b, c, d in ((0, .010, w - .02, .012), (0, .29, w - .02, .012), (-w / 2 + .012, .15, .012, .28), (w / 2 - .012, .15, .012, .28)):
                block("side", (c, d, .085), tray, .001, (m + a, b, .045))
            for j in range(2):
                for i in range(3):
                    pots[(k + (0 if j else 1) + 2 * (i % 2)) % 5].put(m + (i - 1) * .155 + rng.normal(0, .004), .085 + j * .135, .008, float(rng.uniform(0, 360)), float(rng.uniform(.93, 1.05)))
        else:
            for i, (dx, y, h, kinds) in enumerate(((-.12, .10, .13, (("rose", "blush"), ("spray", "white"))), (.10, .12, .11, (("daisy", "white"), ("lavender", "purple"))), (0, .27, .19, (("rose", "cerise"), ("gum", "white"))))):
                g = stuff("glass", (.80, .88, .86), .03, glass=.85, ior=1.33, coat=1)
                r = h * .30
                lathe("jar", [(0, 0), (r, 0), (r, h * .72), (r * .78, h * .82), (r * .82, h), (r * .76, h), (r * .72, h * .83), (r * .92, h * .70), (r * .92, .006), (0, .006)], g, 40, round_=.003).location = (m + dx, y, 0)
                some = [t for q in kinds for t in f[q]]
                bunch(rng, some, m + dx, y, h * .15, 13 if i < 2 else 15, 30, (.50, .48, .72)[i])
        card(rng, .07, .045).put(m + rng.uniform(-.12, .12), -.004, .0)
        x += w + .008


def _buckets(S, row, f, z: float, y: float, n: int, scale: float, stems=(16, 24), short: float = 0, x0: float = 0):
    rng, pails = S.rng, [bucket(k) for k in range(4)]
    for k, q in enumerate(row):
        x = -S.wide / 2 + (k + .5 + x0) * S.wide / n
        pails[(0, 0, 1, 0, 2, 3)[k % 6]].put(x, y, z)
        big = q[0] in ("sunflower", "hydrangea", "peony")
        bunch(rng, f[q], x, y, z + .06 - short, int(rng.integers(*stems)) // (2 if big else 1) + (2 if big else 0), 24, scale)


def florist_tall(S):
    S.floor()
    rng = S.rng
    wood = planks("step", (.30, .20, .12), .6)
    row0 = [("tulip", "pink"), ("rose", "red"), ("daisy", "white"), ("carnation", "cerise"), ("gerbera", "orange"), ("rose", "blush"), ("lavender", "purple")]
    row1 = [("hydrangea", "blue"), ("sunflower", "yellow"), ("larkspur", "lilac"), ("rose", "white"), ("gum", "white"), ("peony", "pink"), ("tulip", "yellow")]
    f = _stock(rng, [(k, c, 3 if k in ("rose", "tulip") else 2) for k, c in row0 + row1])
    for z, y in ((.22, .17), (.52, .42)):
        block("board", (S.wide, .24, .022), wood, .002, (0, y, z - .011))
        block("face", (S.wide, .01, z), wood, 0, (0, y + .11, z / 2 - .02))
    _buckets(S, row0, f, .22, .16, 7, .92)
    _buckets(S, row1, f, .52, .42, 7, 1.12)


def florist_wall(S):
    rng, W = S.rng, S.wide
    boards = [.10, .66, 1.24, 1.68, 2.04]
    shelving(S, boards, .38, (.34, .23, .14), (.52, .54, .47), wood=True)
    rows = [[("rose", "red"), ("gerbera", "pink"), ("rose", "white"), ("sunflower", "yellow"), ("tulip", "cerise"), ("fern", "white"), ("daisy", "white"), ("carnation", "pink"), ("rose", "yellow"), ("larkspur", "blue"), ("tulip", "orange"), ("gum", "white")],
            [("hydrangea", "lilac"), ("rose", "blush"), ("gum", "white"), ("peony", "white"), ("lavender", "purple"), ("rose", "cerise"), ("hydrangea", "blue"), ("tulip", "white"), ("carnation", "red"), ("gerbera", "orange"), ("fern", "white"), ("spray", "white")]]
    f = _stock(rng, sorted({(k, c, 2) for r in rows for k, c in r}))
    for r, z in zip(rows, boards):
        _buckets(S, r, f, z, .17, 12, .90, (15, 22), .01)
    plants = [potted(rng, "aspidistra", r=.075), potted(rng, "echeveria", "blue", .07), potted(rng, "primrose", "cerise", .065), potted(rng, "primrose", "purple", .07), potted(rng, "aspidistra", r=.065), potted(rng, "echeveria", "pink", .075)]
    vases = [haven(k, s) for k, s in (("ceramic_vase_01", .24), ("ceramic_vase_02", .24), ("ceramic_vase_03", .22), ("ceramic_vase_04", .20), ("antique_ceramic_vase_01", .26))]
    for z, some, n in ((1.24, plants, 5), (1.68, vases + plants[1:4], 5)):
        for bay in range(3):
            for i in range(n):
                t = some[int(rng.integers(len(some)))]
                t.put(-W / 2 + bay * W / 3 + .03 + (i + .5) * (W / 3 - .06) / n, .17 + rng.normal(0, .02), z, float(rng.uniform(0, 360)) if some is plants else float(rng.normal(0, 20)), .95)
    for i in range(20):  # rolls of paper and ribbon on top
        c = PAPER[int(rng.integers(4))] if i % 3 else ((.45, .05, .08), (.05, .20, .14), (.70, .55, .20))[i // 3 % 3]
        o = lathe("roll", [(.012, 0), (.036, 0), (.036, .30 if i % 3 else .05), (.012, .30 if i % 3 else .05)], stuff("roll", c, .7), 32, close=True)
        o.rotation_euler, o.location = (-PI / 2, 0, 0), (-W / 2 + (i + .5) * W / 20 + (.012 if i % 7 == 0 else 0), .02, 2.04 + .038)


def florist_low2(S):
    """Wrapped bunches standing in a long trough, and moss balls at their feet."""
    S.floor()
    rng = S.rng
    f = _stock(rng, (("rose", "red", 3), ("rose", "white", 2), ("tulip", "yellow", 2), ("gerbera", "pink", 2), ("spray", "white", 1), ("gum", "white", 1), ("daisy", "white", 1), ("carnation", "blush", 2)), True)
    papers = [stuff("paper", c, .8) for c in PAPER]
    zinc = paint("zinc", (.46, .47, .48), .42, metal=.9)
    mixes = [(("rose", "red"), ("spray", "white")), (("tulip", "yellow"), ("gum", "white")), (("gerbera", "pink"), ("daisy", "white")), (("rose", "white"), ("gum", "white")), (("carnation", "blush"), ("spray", "white"))]
    done = [wrapped(rng, [t for q in m for t in f[q]], papers[k % 4], 13) for k, m in enumerate(mixes)]
    for a, b, c, d in ((0, .08, S.wide, .008), (0, .27, S.wide, .008)):
        block("trough", (c, d, .17), zinc, .002, (a, b, .095))
    for k in range(10):
        done[(k * 3) % 5].put(-S.wide / 2 + (k + .5) * S.wide / 10, .175 + rng.normal(0, .01), .035, (float(rng.uniform(4, 12)), float(rng.normal(0, 5)), float(rng.uniform(-40, 40))), 1.12)
    for k in range(9):
        card(rng, .07, .05).put(-S.wide / 2 + (k + .5) * S.wide / 9 + rng.normal(0, .03), .055, .02 + .05 * (k % 2))


def florist_tall2(S):
    """Green things: great leaves in pots, and one large vase of flowers among them."""
    S.floor()
    rng = S.rng
    wood = planks("step", (.30, .20, .12), .6)
    for x, w, z, y in ((-.86, .62, .34, .36), (0, .46, .46, .36), (.84, .66, .30, .36)):
        block("table", (w, .40, .03), wood, .004, (x, y, z - .015))
        for sx in (-1, 1):
            for sy in (-1, 1):
                block("leg", (.035, .035, z - .03), wood, .002, (x + sx * (w / 2 - .035), y + sy * .16, (z - .03) / 2))
    haven("potted_plant_01", .74).put(-1.02, .38, .34, 20)
    haven("potted_plant_04", .46).put(1.04, .36, .30, 0)
    haven("potted_plant_02", .84).put(-.46, .52, 0, 10)
    # what has no pot of its own gets one of ours
    for name, part, size, r, x, y, z, turn in (("pachira_aquatica_01", "_c", .92, .11, .43, .50, 0, 40), ("anthurium_botany_01", "_01_b", .52, .085, .70, .33, .30, 200), ("calathea_orbifolia_01", "_01_a", .44, .085, -.70, .30, .34, 70)):
        clay(r).put(x, y, z)
        haven(name, size, only=part).put(x, y, z + r * 1.45, turn)
    f = _stock(rng, (("peony", "blush", 2), ("rose", "white", 3), ("larkspur", "blue", 2), ("gum", "white", 2), ("hydrangea", "lilac", 1), ("rose", "cerise", 2)))
    v = lathe("vase", [(0, 0), (.055, 0), (.085, .06), (.090, .12), (.060, .20), (.050, .225), (.058, .24), (.048, .24), (0, .20)], stuff("glaze", (.62, .63, .60), .12, coat=1), 64, round_=.004)
    v.location = (0, .34, .46)
    bunch(rng, [t for q in f.values() for t in q], 0, .34, .50, 34, 46, 1.18)
    small = [potted(rng, "aspidistra", r=.065), potted(rng, "string", r=.06), potted(rng, "echeveria", "pink", .06)]
    for k, x in enumerate((-1.12, -.92, -.18, .17, .60, .80, 1.12)):
        small[k % 3].put(x, .15, 0 if abs(x) > .3 else .02, float(rng.uniform(0, 360)), 1.25)
