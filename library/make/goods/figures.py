"""Figures in clothes, and shoes, bags, hangers and folded stacks: what a clothes shop is full of.

The figures are the crowd's own body (viewer/public/people, from MakeHuman's CC0 data) made smooth, with an egg for a head.
"""

from __future__ import annotations

import math

import bpy
import numpy as np

import cut
import kit
from cut import F
from kit import block, lathe, mesh, stuff
from prints import INKS, PAPERS, cloth
from stage import Thing, paint, printed
from things import lin

PI = np.pi
up = lambda P: np.stack([P[..., 0], -P[..., 2], P[..., 1]], -1)  # the viewer's y is up and it faces +z; here z is, and -y


def woven(rng, kind: str | None = None, ink=None, repeat: float = .24, rough: float = .85, sheen: float = .35, im=None):
    """Cloth as a material: its uv are metres."""
    m = stuff("cloth", (1, 1, 1), rough, sheen=sheen)
    t = m.node_tree
    n, l = t.nodes, t.links
    tex = kit.drawn(m, cloth(420, rng, kind, ink) if im is None else im)
    uv, mp = n.new("ShaderNodeUVMap"), n.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1 / repeat, 1 / repeat, 1)
    l.new(uv.outputs[0], mp.inputs[0]); l.new(mp.outputs[0], tex.inputs[0])
    return m


def tubed(name, P, mat, turn: float = 0, two: bool = True, thick: float = .0022, drop=None):
    """Rings of points (rows, round, 3) as cloth; uv in metres round and down. `drop` leaves faces out."""
    nr, nc = P.shape[:2]
    if (P[0, 0] - P[0, 1]) @ (P[0, 0] - P[0, 1]) > 1:
        raise ValueError(name)
    Q = np.concatenate([P, P[:, :1]], 1)
    round_ = np.concatenate([np.zeros((nr, 1)), np.cumsum(np.linalg.norm(np.diff(Q, axis=1), axis=-1), 1)], 1)
    round_ = np.broadcast_to(round_[nr // 2], round_.shape)
    down = np.concatenate([np.zeros((1, nc + 1)), np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=-1), 0)], 0)
    down = np.broadcast_to(down.mean(1, keepdims=True), down.shape)
    f = [(r * (nc + 1) + c, (r + 1) * (nc + 1) + c, (r + 1) * (nc + 1) + c + 1, r * (nc + 1) + c + 1) for r in range(nr - 1) for c in range(nc) if drop is None or not drop[r, c]]
    o = mesh(name, Q.reshape(-1, 3), f, mat, True, np.stack([round_, -down], -1).reshape(-1, 2))
    if two:
        s = o.modifiers.new("s", "SOLIDIFY")
        s.thickness, s.offset = thick, -1
    return o


def _join(parts):
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    return bpy.context.view_layer.objects.active


def form(who: str = "f", mat=None) -> list:
    """A tailor's dummy: a body without arms or head, on a post."""
    mat = mat or paint("linen", (.60, .53, .42), .9, sheen=.3)
    a, y = np.meshgrid(np.arange(72) / 72 * 2 * PI, np.arange(1.545, .83, -.012))
    P = F.about(a, F.trunk(who, a, np.maximum(y, .90)) * np.sqrt(np.clip(1 - (np.maximum(.90 - y, 0) / .075) ** 2, .1, 1)), y)
    nr, nc = y.shape
    f = [(r * nc + c, (r + 1) * nc + c, (r + 1) * nc + (c + 1) % nc, r * nc + (c + 1) % nc) for r in range(nr - 1) for c in range(nc)] + [tuple(range(nc)), tuple(reversed(range((nr - 1) * nc, nr * nc)))]
    wood, steel = paint("turned", (.16, .07, .03), .35, coat=.5), paint("steel", (.55, .55, .56), .3, metal=1)
    return [mesh("form", up(P).reshape(-1, 3), f, mat),
            lathe("neck", [(0, 1.50), (.060, 1.50), (.055, 1.550), (.056, 1.565), (0, 1.565)], mat, 48),
            lathe("knob", [(0, 1.560), (.050, 1.560), (.052, 1.572), (.030, 1.582), (.011, 1.592), (.010, 1.606), (.017, 1.618), (.014, 1.634), (0, 1.640)], wood, 48, round_=.003),
            lathe("post", [(0, .02), (.013, .02), (.013, .90), (0, .90)], steel, 24),
            lathe("foot", [(0, 0), (.150, 0), (.150, .008), (.125, .016), (.030, .028), (.020, .060), (0, .062)], steel, 64, round_=.003)]


# ------------------------------------------------------------------------------------------------ garments

def shoulders(who: str, ease: float, first, top: float = 1.485):
    """From the neck's foot to where the hung cloth begins."""
    nc = first.shape[0]
    a = np.arange(nc) / nc * 2 * PI
    y1 = float(first[:, 1].mean())
    rows = []
    for t in np.linspace(0, 1, 9)[:-1]:
        y = top + (y1 - top) * t
        rows.append(F.about(a, F.trunk(who, a, np.full(nc, y)) + ease * (.35 + .65 * t), np.full(nc, y)))
    return np.stack(rows)


def upper(who: str, name: str, mat, ease: float, sleeves: str | None = "long", vee: float = 0, top: float = 1.485, scoop: float = 0):
    """What is worn above the waist, or from the shoulders down: the hung tube, its shoulders and its sleeves grown together.
    `vee`: how low it opens in front; `scoop`: how low it is cut at the neck. The cloth's threads run as the street sees them, straight up and across."""
    C = np.load(cut.AT / f"{name}.npy").astype(float)
    tubes = [np.concatenate([shoulders(who, ease, C[0], top), C])]
    if sleeves:
        S = np.load(cut.AT / f"sleeve-{who}.npy").astype(float)
        nc = S.shape[1]
        a, d = np.meshgrid(np.arange(nc) / nc * 2 * PI, np.linspace(-.050, .044, 12))
        r = (F.arm(who, np.maximum(d, -.05), a) + ease * .9) * np.sqrt(np.clip(1 - (np.minimum(d, 0) / .056) ** 2, .05, 1)) * np.interp(d, [-.05, .044], [.86, 1])
        cap = F.SHOULDER[who] + d[..., None] * F.DOWN + (np.sin(a) * r)[..., None] * F.OUT_ + (np.cos(a) * r)[..., None] * np.array([0, 0, 1.])
        cap -= np.array([.024, .013, 0]) * np.clip((.044 - d[..., None]) / .094, 0, 1)  # set in under the shoulder's own line
        S = np.concatenate([cap, S])
        if sleeves == "short":
            S = S[: int(len(S) * .42)]
        tubes += [S, S[:, ::-1] * [-1, 1, 1]]
    out = []
    for P in tubes:
        nr, nc = P.shape[:2]
        f = [(r * nc + c, (r + 1) * nc + c, (r + 1) * nc + (c + 1) % nc, r * nc + (c + 1) % nc) for r in range(nr - 1) for c in range(nc)] + [tuple(range(nc)), tuple(reversed(range((nr - 1) * nc, nr * nc)))]
        out.append(mesh("cloth", up(P).reshape(-1, 3), f, mat))
    o = out[0]
    if len(out) > 1:
        o = _join(out)
    m = o.modifiers.new("r", "REMESH")
    m.mode, m.voxel_size, m.use_smooth_shade = "VOXEL", .0038, True
    s = o.modifiers.new("s", "CORRECTIVE_SMOOTH")
    s.iterations, s.use_only_smooth, s.smooth_type = 4, True, "SIMPLE"
    bpy.context.view_layer.update()
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    v = np.empty(len(e.vertices) * 3, np.float32)
    e.vertices.foreach_get("co", v)
    v = v.reshape(-1, 3)
    f = np.array([tuple(q.vertices) for q in e.polygons])
    if len(tubes) > 1:  # where a sleeve is set in, the seam is eased till it lies smooth
        ends = np.concatenate([f[:, [k, (k + 1) % f.shape[1]]] for k in range(f.shape[1])])
        many = np.bincount(ends[:, 0], minlength=len(v)).clip(1)[:, None]
        soft = (np.interp(v[:, 2], [1.24, 1.32, 1.47, 1.50], [0, .6, .6, 0]) * np.interp(np.abs(v[:, 0]), [.10, .14], [0, 1]))[:, None]
        for _ in range(90):
            to = np.stack([np.bincount(ends[:, 0], v[ends[:, 1], c], len(v)) for c in range(3)], 1) / many
            v = v + (to - v) * soft
    mid = v[f].mean(1)
    keep = (mid[:, 2] > C[-1][:, 1].max() + .004) | ((np.abs(mid[:, 0]) > np.abs(C[-1][:, 0]).max() + .02) & bool(sleeves))  # open below, along a straight hem
    for P in tubes[1:]:  # and at the wrists
        c, on = up(P[-1]).mean(0), up(P[-1]).mean(0) - up(P[-4]).mean(0)
        on /= np.linalg.norm(on)
        q = mid - c
        far = q @ on
        keep &= ~((np.abs(far) < .012) & (np.linalg.norm(q - far[:, None] * on, axis=1) < .80 * np.linalg.norm(up(P[-1]) - c, axis=1).mean()))
    if scoop:
        keep &= ~((mid[:, 1] < 0) & ((mid[:, 0] / .105) ** 2 + ((top - mid[:, 2]) / scoop) ** 2 < 1))
        keep &= ~((mid[:, 2] > top - .012) & (np.abs(mid[:, 0]) < .105))
    if vee:
        keep &= ~((mid[:, 1] < -.02) & (np.abs(mid[:, 0]) < np.clip((mid[:, 2] - vee) / (1.47 - vee), 0, 1) * .078) & (mid[:, 2] > vee))
        keep &= ~((mid[:, 2] > 1.478) & (np.hypot(mid[:, 0], mid[:, 1]) < .09))
    side = np.where(np.abs(v[:, 0]) > .17, np.sign(v[:, 0]) * (np.abs(v[:, 1]) * .5), 0)
    bpy.data.objects.remove(o)
    return [mesh(name, v, [tuple(q) for q in f[keep]], mat, True, np.stack([v[:, 0] + side, v[:, 2]], -1))]


def front(who: str, low: float, mat, ease: float = .006, wide: float = .75, high: float = 1.50):
    """As much of a shirt as an open coat shows."""
    n = 40
    a, y = np.meshgrid(np.linspace(-wide, wide, n), np.linspace(high, low, 50))
    P = up(F.about(a, F.trunk(who, a % (2 * PI), y) + ease, y)).reshape(-1, 3)
    f = [(i * n + c, (i + 1) * n + c, (i + 1) * n + c + 1, i * n + c + 1) for i in range(49) for c in range(n - 1)]
    return mesh("front", P, f, mat, True, [(p[0], p[2]) for p in P])


def girdle(name: str, y0: float, y1: float, ease: float, mat):
    """A belt round a hung thing, over its folds and not through them."""
    C = np.load(cut.AT / f"{name}.npy").astype(float)
    nc = C.shape[1]
    at = C[np.abs(C[:, :, 1].mean(1) - (y0 + y1) / 2).argmin()]
    o = np.array([0, 0, at[:, 2].mean()])
    r = np.hypot(at[:, 0], at[:, 2] - o[2])
    big = np.max([np.roll(r, k) for k in range(-4, 5)], 0)
    r = np.convolve(np.concatenate([big] * 3), np.hanning(11) / np.hanning(11).sum(), "same")[nc:2 * nc] + ease
    a = np.arctan2(at[:, 0], at[:, 2] - o[2])
    P = np.stack([np.stack([np.sin(a) * r, np.full(nc, y), np.cos(a) * r + o[2]], -1) for y in np.linspace(y1, y0, 5)])
    return tubed("belt", up(P), mat, thick=.004)


def round_at(who: str, y: float, ease: float, a):
    a = np.asarray(a, float)
    return F.about(a, F.trunk(who, a, np.full(a.shape, y)) + ease, np.full(a.shape, y))


def band(who: str, y0: float, y1: float, ease: float, mat, a0: float = 0, a1: float = 2 * PI, n: int = 64):
    a = np.linspace(a0, a1, n)
    P = np.stack([F.about(a, F.trunk(who, a, np.full(n, y)) + ease, np.full(n, y)) for y in np.linspace(y0, y1, 5)])
    f = [(r * n + c, (r + 1) * n + c, (r + 1) * n + c + 1, r * n + c + 1) for r in range(4) for c in range(n - 1)]
    o = mesh("band", up(P).reshape(-1, 3), f, mat)
    s = o.modifiers.new("s", "SOLIDIFY")
    s.thickness, s.offset = .004, 1
    return o


def collar(mat, r: float = .062, low: float = 1.475, high: float = 1.525, spread: float = .55, points: float = .055):
    """A shirt's: up round the neck and folded down, open in front with two points."""
    n = 48
    a = np.linspace(spread * .25, 2 * PI - spread * .25, n)
    rows = []
    t = np.abs(np.abs(a - PI) / PI) ** 6  # toward the points
    for q in np.linspace(0, 1, 8):
        y = low + (high - low) * math.sin(q * PI * .75) / 1 if q < .67 else None
        if q < .5:
            R, h = r + .004 * q, low + (high - low) * q * 2
        else:
            k = (q - .5) * 2
            R, h = r + .010 + .020 * k + .012 * t * k, high - (high - low + points * t * .9) * k
        rows.append(np.stack([np.sin(a) * R, np.full(n, h) if np.isscalar(h) else h, np.cos(a) * R * 1.02 + .0], -1))
    P = np.stack(rows)
    f = [(i * n + c, (i + 1) * n + c, (i + 1) * n + c + 1, i * n + c + 1) for i in range(7) for c in range(n - 1)]
    o = mesh("collar", up(P).reshape(-1, 3), f, mat)
    s = o.modifiers.new("s", "SOLIDIFY")
    s.thickness = .0025
    return o


def lapels(who: str, ease: float, vee: float, mat, wide: float = .075):
    """Two of them, from the neck to where the coat closes."""
    out = []
    for side in (1, -1):
        n, k = 24, 7
        y = np.linspace(1.50, vee - .004, n)
        inner = np.clip((y - vee) / (1.47 - vee), 0, 1) * .078 / .15
        w = wide / .15 * np.interp(y, [vee, vee + .10, 1.40, 1.405, 1.43, 1.50], [0.02, .62, 1.0, .62, .86, .35])
        a = side * (inner[:, None] + w[:, None] * np.linspace(-.04, 1, k)[None])
        yy = np.broadcast_to(y[:, None], a.shape)
        R = F.trunk(who, a % (2 * PI), yy) + ease + .007 + .004 * np.sin(np.linspace(0, PI, k))[None]
        P = F.about(a, R, yy)
        f = [(i * k + c, (i + 1) * k + c, (i + 1) * k + c + 1, i * k + c + 1) for i in range(n - 1) for c in range(k - 1)]
        uv = np.stack([np.broadcast_to(np.linspace(0, wide, k), a.shape), yy], -1).reshape(-1, 2)
        o = mesh("lapel", up(P).reshape(-1, 3), f if side > 0 else [q[::-1] for q in f], mat, True, uv)
        s = o.modifiers.new("s", "SOLIDIFY")
        s.thickness, s.offset = .003, 1
        out.append(o)
    return out


def buttons(who: str, ease: float, ys, mat, r: float = .009):
    out = []
    for y in ys:
        p = up(round_at(who, y, ease + .004, np.array([.0])))[0]
        o = lathe("button", [(0, 0), (r, 0), (r, .003), (r * .7, .0036), (0, .003)], mat, 16)
        o.rotation_euler, o.location = (PI / 2, 0, 0), p
        out.append(o)
    return out


def tie(who: str, vee: float, mat):
    y = np.linspace(1.482, vee - .03, 20)
    w = np.interp(y, [vee - .05, 1.44, 1.452, 1.482], [.040, .017, .013, .021])
    rows = []
    for yy, ww in zip(y, w):
        m = round_at(who, yy, .014, np.array([0.]))[0]
        rows += [m + [-ww, 0, -.004], m + [0, 0, .006], m + [ww, 0, -.004]]
    P = up(np.array(rows))
    f = [(i * 3 + c, (i + 1) * 3 + c, (i + 1) * 3 + c + 1, i * 3 + c + 1) for i in range(19) for c in range(2)]
    return mesh("tie", P, f, mat, True, [(p[0], p[2]) for p in P])


def suit(rng, mat, shirt, tied) -> Thing:
    parts = [*form("m"), front("m", 1.06, shirt), collar(shirt), tie("m", 1.165, tied), *upper("m", "jacket", mat, .020, "long", vee=1.13), *lapels("m", .021, 1.13, mat), *buttons("m", .024, (1.10, 1.00), paint("horn", (.03, .025, .02), .3))]
    for x in (.075, -.075):  # pockets' flaps
        parts.append(_flap("m", .93, np.linspace(np.sign(x) * .55, np.sign(x) * 1.25, 12), .024, mat))
    parts.append(band("m", 1.255, 1.275, .026, paint("white cloth", (.75, .74, .71), .9), .62, 1.12, 10))
    return Thing(*parts, name="suit")


def _flap(who, y, a, ease, mat):
    P = np.stack([F.about(a, F.trunk(who, a, np.full(len(a), q)) + ease + e, np.full(len(a), q)) for q, e in ((y, .001), (y - .02, .005), (y - .05, .005))])
    n = len(a)
    f = [(i * n + c, (i + 1) * n + c, (i + 1) * n + c + 1, i * n + c + 1) for i in range(2) for c in range(n - 1)]
    o = mesh("flap", up(P).reshape(-1, 3), f if a[-1] > a[0] else [q[::-1] for q in f], mat, True, [(q[0], q[2]) for q in up(P).reshape(-1, 3)])
    s = o.modifiers.new("s", "SOLIDIFY")
    s.thickness, s.offset = .004, 1
    return o


def pair(rng, kind: str, x: float, y: float, z: float, turn: float = 0, colour=None, small: bool = False) -> None:
    """Two shoes side by side."""
    t = math.radians(turn)
    for k in (1, -1):
        shoe(rng, kind, colour, side=k, small=small).put(x + math.cos(t) * .055 * k, y + math.sin(t) * .055 * k, z, turn + 6 * k)


# ------------------------------------------------------------------------------------------------ shoes

LEATHER = [(.018, .014, .012), (.10, .035, .013), (.22, .09, .03), (.30, .17, .075), (.20, .015, .015), (.02, .03, .06), (.55, .50, .42), (.70, .68, .64)]


def shoe(rng, kind: str = "oxford", colour=None, side: int = 1, small: bool = False) -> Thing:
    """Toe toward the street. Made of cross sections from heel to toe, its opening pressed in from above."""
    L = .245 if small else .285
    heel, sole, wide, collar_h, front_h, open_to = {"oxford": (.022, .010, .100, .078, .070, .50), "loafer": (.018, .009, .100, .066, .055, .58), "trainer": (.030, .026, .106, .088, .082, .52), "pump": (.075, .005, .080, .062, .030, .70),
                                                   "flat": (.008, .006, .082, .052, .030, .70), "boot": (.034, .014, .102, .235, .10, .42)}[kind]
    if small:
        wide *= .92
    c = colour or LEATHER[int(rng.integers(len(LEATHER)))]
    nt, nq = 64, 61
    t, q = np.meshgrid(np.linspace(0, 1, nt), np.linspace(-1, 1, nq), indexing="ij")
    x_mid = side * .008 * np.sin(PI * np.clip((t - .35) / .65, 0, 1)) * (1 if kind not in ("pump", "flat") else .7)
    w = wide / 2 * np.interp(t, [0, .015, .05, .12, .30, .45, .70, .84, .93, .98, 1], [.34, .46, .56, .64, .66, .68, 1.0, .93, .70, .40, .06])
    if kind == "pump":
        w *= np.interp(t, [0, .75, .9, 1], [1, 1, .82, .8])
    lift = heel * (1 - np.clip((t - .22) / .42, 0, 1)) if kind != "pump" else heel * .5 * (1 + np.cos(PI * np.clip((t - .10) / .58, 0, 1)))
    lift = np.maximum(lift, 0) + sole
    toe_h = {"trainer": .062, "boot": .062, "oxford": .048, "loafer": .046, "pump": .036, "flat": .034}[kind]
    crown = np.interp(t, [0, .05, .45, .62, .80, .93, 1], [collar_h * .96, collar_h, front_h, max(front_h * .82, toe_h * 1.1), toe_h, toe_h * .80, toe_h * .30])
    if kind == "boot":
        crown = np.interp(t, [0, .05, .36, .44, .52, .66, .82, .94, 1], [collar_h, collar_h, collar_h, .16, .105, .076, .062, .050, .02])
    if kind in ("pump", "flat"):
        crown = np.interp(t, [0, .04, .30, .66, .72, .84, .94, 1], [collar_h, collar_h, .032, .030, .034, .034, .026, .008])
    # across: the wall rises and rolls inward, then over the top; where the foot goes in, down inside
    s = np.abs(q)
    k = np.clip((1 - s) / .42, 0, 1)
    prof_x = np.where(s > .58, 1.0 - .16 * k ** 2 + .05 * np.sin(PI * k), (s / .58) * .84)
    top_in = np.interp(t, [0, .05, .5, 1], [.62, .74, .80, .84])
    if kind == "boot":
        prof_x = np.where(t < .42, prof_x * .92, prof_x)
    height = np.where(s > .58, k ** .72 * .90, .90 + .10 * np.cos(s / .58 * PI / 2))
    z = crown * height
    hole = 1 / (1 + np.exp((t - open_to) / .012)) * 1 / (1 + np.exp((s / .58 - .93) / .022)) / (1 + np.exp((.045 - t) / .008))
    z = z * (1 - hole) + hole * np.minimum(.014, z)
    X, Y, Z = x_mid + np.sign(q) * prof_x * w, (.5 - t) * L, z + lift
    P = np.stack([X, Y, Z], -1).reshape(-1, 3)
    m = stuff("leather", c, .32 if kind != "trainer" else .6, coat=.35 if kind != "trainer" else 0)
    kit.grain(m, 380, .12, .0006)
    inside = stuff("lining", (.38, .27, .16) if kind != "trainer" else (.3, .3, .3), .8)
    f, which = [], []
    for i in range(nt - 1):
        for j in range(nq - 1):
            a = i * nq + j
            f.append((a, a + 1, a + nq + 1, a + nq))
            which.append(1 if hole[i, j] > .5 and hole[i + 1, j + 1] > .5 else 0)
    f.append(tuple(range(nq)))  # the back of the heel
    which.append(0)
    up_ = mesh("upper", P, f, m)
    up_.data.materials.append(inside)
    up_.data.polygons.foreach_set("material_index", which)
    parts = [up_]
    # the sole: the outline let down to the ground, a heel under its back
    pale = {"trainer": (.78, .77, .74)}.get(kind, (.05, .035, .025))
    sm = stuff("sole", pale, .5)
    tt = t[:, 0]
    grow = 1.05 if kind in ("trainer", "boot", "oxford") else 1.0
    ww, mm, ll = w[:, 0] * grow + (.0015 if grow > 1 else 0), x_mid[:, 0], lift[:, 0]
    n = nt
    low = np.maximum(ll - sole - (.003 if kind == "trainer" else 0), 0) if kind != "trainer" else np.interp(tt, [0, .06, .8, 1], [.006, 0, 0, .012])
    V = [(mm[i] + sg * ww[i], (.5 - tt[i]) * L * (1.012 if grow > 1 else 1), h) for h_ in (ll + .004, low) for sg in (-1, 1) for i, h in enumerate(h_)]
    g = []
    for i in range(n - 1):
        a, b, c1, d = i, n + i, 2 * n + i, 3 * n + i
        g += [(a, a + 1, b + 1, b), (c1, d, d + 1, c1 + 1), (a, c1, c1 + 1, a + 1), (b, b + 1, d + 1, d)]
    g += [(0, n, 3 * n, 2 * n), (n - 1, 3 * n - 1, 4 * n - 1, 2 * n - 1)]
    parts.append(mesh("sole", V, g, sm, False))
    if kind == "pump":
        parts.append(lathe("heel", [(0, 0), (.0055, 0), (.005, .02), (.008, heel * .7), (.020, heel + .004), (0, heel + .004)], m, 20))
        parts[-1].location = (0, L * .445, 0)
    elif kind in ("oxford", "loafer", "boot"):
        i = int(n * .27)
        V = [(mm[j] + sg * ww[j] * (.97 if h == 0 else 1), (.5 - tt[j]) * L * 1.012, h * ll[j]) for h in (1, 0) for sg in (-1, 1) for j in range(i)]
        g = []
        for j in range(i - 1):
            a, b, c1, d = j, i + j, 2 * i + j, 3 * i + j
            g += [(a, c1, c1 + 1, a + 1), (b, b + 1, d + 1, d)]
        g += [(i - 1, 3 * i - 1, 4 * i - 1, 2 * i - 1), (0, i, 3 * i, 2 * i)]
        parts.append(mesh("heel", V, g, sm, False))
    at = lambda tv, qv: (np.interp(tv, tt, X[:, int((qv + 1) / 2 * (nq - 1))]), (.5 - tv) * L, np.interp(tv, tt, Z[:, int((qv + 1) / 2 * (nq - 1))]))
    if kind in ("oxford", "trainer", "boot"):  # laces, over a tongue
        lace = stuff("lace", (.80, .79, .76) if kind == "trainer" else tuple(v * .5 for v in c), .8)
        rows = np.linspace(open_to + .02, open_to + .17, 5) if kind != "boot" else np.linspace(.40, .60, 7)
        for tv in rows:
            for a, b in ((-.40, .40),):
                p0, p1 = np.array(at(tv, a)), np.array(at(tv + .012, b))
                top = np.array(at(tv, 0.)) + [0, 0, .004]
                pts = [p0 + [0, 0, .002], top, p1 + [0, 0, .002]]
                parts.append(cord(pts, .0022 if kind != "trainer" else .003, lace))
    if kind == "loafer":
        a = [np.array(at(.60, v)) + [0, -.0, .003] for v in (-.62, -.3, 0, .3, .62)]
        b = [np.array(at(.67, v)) + [0, -.0, .003] for v in (-.62, -.3, 0, .3, .62)]
        o = mesh("strap", [*a, *b], [(i, i + 1, i + 6, i + 5) for i in range(4)], m)
        s_ = o.modifiers.new("s", "SOLIDIFY")
        s_.thickness, s_.offset = .003, 1
        parts.append(o)
    if kind == "trainer":  # a slash of another colour on each side, not anybody's mark
        other = stuff("flash", lin(INKS[int(rng.integers(len(INKS)))]), .5)
        for sg in (-1, 1):
            for r0 in (.42, .52):
                v = []
                for e in np.linspace(0, 1, 6):
                    for g_ in (0, .045):
                        p = np.array(at(r0 + g_ + e * .06, sg * (.97 - e * .30)))
                        v.append(p + [sg * .0016, 0, .0008])
                parts.append(mesh("flash", v, [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(5)], other))
    return Thing(*parts, name="shoe")


def cord(points, r: float, mat, cyclic: bool = False, res: int = 6):
    c = bpy.data.curves.new("cord", "CURVE")
    c.dimensions, c.bevel_depth, c.bevel_resolution, c.resolution_u, c.use_fill_caps = "3D", r, 2, res, True
    s = c.splines.new("NURBS" if len(points) > 3 else "POLY" if len(points) < 3 else "NURBS")
    s.points.add(len(points) - 1)
    for p, q in zip(s.points, points):
        p.co = (*[float(v) for v in q], 1)
    s.use_endpoint_u, s.use_cyclic_u, s.order_u = True, cyclic, 3
    o = bpy.data.objects.new("cord", c)
    bpy.context.collection.objects.link(o)
    c.materials.append(mat)
    # a real mesh, so that it is measured with the rest
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    p = bpy.data.objects.new("cord", me)
    bpy.context.collection.objects.link(p)
    bpy.data.objects.remove(o)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    return p


def handbag(rng, w: float = .28, h: float = .20, d: float = .10, colour=None, long_: bool = False) -> Thing:
    c = colour or LEATHER[int(rng.integers(len(LEATHER)))]
    m = stuff("bag", c, .38, coat=.25)
    kit.grain(m, 260, .25, .0008)
    gold = paint("gold", (.72, .50, .18), .25, metal=1)
    b = block("body", (w, d, h), m, .022, (0, 0, h / 2), 5)
    s = b.modifiers.new("t", "SIMPLE_DEFORM")
    s.deform_method, s.factor, s.deform_axis = "TAPER", -.18, "Z"
    parts = [b]
    if rng.random() < .6:
        parts.append(kit.slab("flap", w * .93, h * .56, .006, .03, m, .002, at=(0, -d / 2 - .001, h * .70)))
        parts.append(kit.slab("clasp", .034, .022, .006, .005, gold, .001, at=(0, -d / 2 - .007, h * .46)))
    else:
        parts.append(block("zip", (w * .8, .004, .005), gold, 0, (0, -d / 2 - .001, h * .80)))
    top, a = h * (1.75 if not long_ else 2.4), w * .28
    for y in (-d * .22, d * .22):
        parts.append(cord([(-a, y, h * .92), (-a, y, h * 1.15), (-a * .8, y, top), (a * .8, y, top), (a, y, h * 1.15), (a, y, h * .92)], .0055, m))
        for x in (-a, a):
            parts.append(lathe("ring", [(.006, 0), (.009, 0), (.009, .004), (.006, .004)], gold, 16, close=True))
            parts[-1].rotation_euler, parts[-1].location = (PI / 2, 0, 0), (x, y - .006, h * .95)
    return Thing(*parts, name="handbag")


# ------------------------------------------------------------------------------------------------ on hangers and on shelves

def hanger(mat=None):
    """Its hook at the origin, its arms along x."""
    wood = mat or paint("hanger", (.30, .17, .08), .35, coat=.4)
    return [cord([(0, 0, -.052), (0, 0, -.018), (.012, 0, -.006), (.012, 0, .010), (0, 0, .014), (-.012, 0, .006)], .0016, paint("steel", (.55, .55, .56), .3, metal=1)), cord([(-.21, 0, -.115), (-.10, 0, -.070), (0, 0, -.050), (.10, 0, -.070), (.21, 0, -.115)], .008, wood)]


def edgewise(rng, long_: float, mat, sleeve: float = .56, thick: float = .036, deep: float = .42) -> Thing:
    """A garment on a rail seen from its side: the slope of its shoulder, a sleeve in front, the body behind. Its hook is at the top."""
    n1, n2 = kit.noise2(int(rng.integers(1e6)), 16, .8, 4), kit.noise2(int(rng.integers(1e6)), 16, .8, 4)
    nr, nc = 48, 40

    def tube(z0, z1, cy, half_y, half_x, wob):
        v = np.linspace(0, 1, nr)[:, None]
        a = np.arange(nc)[None] / nc * 2 * PI
        z = z0 + (z1 - z0) * v
        slim = np.clip(v / .05, 0, 1) ** .5
        x = np.sin(a) * half_x * (.75 + .5 * v) * slim + wob * n1(v * 1.2, cy * 3) * v + .004 * n2(a * .8, v * 4) * slim
        y = cy + np.cos(a) * half_y * slim * (1 + .06 * n1(v * 2, a * .3)) + .02 * n2(v * 1.3, 3) * v
        return np.stack([np.broadcast_to(x, (nr, nc)), np.broadcast_to(y, (nr, nc)), np.broadcast_to(z, (nr, nc))], -1)
    body = tube(-.11, -.10 - long_, .0, deep / 2, thick / 2, .010)
    body[..., 2] += np.clip(np.abs(body[..., 1]) / (deep / 2), 0, 1) * -.06 * np.linspace(1, 0, nr)[:, None] ** 4
    parts = [tubed("body", body[:, ::-1], mat, two=False)]
    if sleeve:
        s = tube(-.125, -.125 - sleeve, -deep / 2 - .012, .040, thick * .62, .012)
        s[..., 1] += np.linspace(0, .035, nr)[:, None]
        parts.append(tubed("sleeve", s[:, ::-1], mat, two=False))
    h = hanger()
    for o in h:
        o.rotation_euler = (0, 0, PI / 2)
    t = Thing(*parts, *h, name="edgewise")
    t.thick = thick + .006
    return t


def folded(rng, w: float = .30, d: float = .26, h: float = .038, mat=None) -> Thing:
    """A jumper or a pair of jeans, its fold to the street."""
    n = kit.noise2(int(rng.integers(1e6)), 18, .6, 3)
    a = np.linspace(0, 2 * PI, 40, endpoint=False)
    u = np.linspace(-1, 1, 40)
    ca, sa = np.cos(a), np.sin(a)
    prof_y, prof_z = np.sign(ca) * np.abs(ca) ** .35, np.sign(sa) * np.abs(sa) ** .62
    P = np.empty((40, 40, 3))
    for i, q in enumerate(u):
        e = (1 - abs(q) ** 14) ** .5
        P[i, :, 0] = q * w / 2 * (1 + .012 * n(a * .4, q))
        P[i, :, 1] = prof_y * d / 2 * (1 + .010 * n(q * 2, a * .3))
        P[i, :, 2] = h / 2 + prof_z * h / 2 * (e * .5 + .5) * (1 + .10 * n(q * 1.5, a * .5)) - (np.exp(-((a - PI) / .10) ** 2) * 0)
    # the crease between the two halves, where cloth lies on cloth
    front = prof_y < -.55
    P[:, front, 1] += (np.exp(-(prof_z[front] / .16) ** 2) * h * .22)[None]
    v = P.reshape(-1, 3)
    f = [(i * 40 + j, i * 40 + (j + 1) % 40, (i + 1) * 40 + (j + 1) % 40, (i + 1) * 40 + j) for i in range(39) for j in range(40)] + [tuple(range(39, -1, -1)), tuple(39 * 40 + j for j in range(40))]
    run = np.concatenate([[0], np.cumsum(np.hypot(np.diff(prof_y) * d / 2, np.diff(prof_z) * h / 2))])
    uv = np.stack([np.repeat(u * w / 2, 40), np.tile(run, 40)], -1)
    return Thing(mesh("folded", v, f, mat, True, uv), name="folded")
