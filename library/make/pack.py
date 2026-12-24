"""One species, made and packed for the viewer: `python library/make/pack.py [id ...]` (all of them without names).
With SHAPE=1 only how the tree stands is made again, which takes seconds. With ELSEWHERE=FOLDER a tree doesn't come with
Photocopy: its files go to that folder, to be put where `away` in index.json says, and worlds fetch it when they want it.

What comes out, in photocopy/library/:

    <id>.bin.gz    three specimens, the leaves and the wood of each twig, and where on its pictures each side of it is (see
                   `Layout` in viewer/src/tree-bank.ts)
    <id>.webp      a sheet of 4 x 4 pictures for each twig (two sheets for a kind that flowers: with and without): the twig from
                   thirteen sides, then single leaves; their colour, and under it their outline. Colours are shares of the usual
                   leaf's, twig's or flower's (half grey is as usual), since the world has its own say in how green its trees
                   are, and since nothing then shows where one runs into the other. A palm's two twigs are a length of a live frond and of a dead one (or whole fans)
    <id>.n.webp    the same half as large: red and green say which way each point faces, and blue what it is: twig, leaf, flower
    index.json     what there is, for whoever chooses: names, size, what it stands for, how much of the world it covers

Why thirteen sides: a picture on a flat card is only right from in front. A twig is drawn on whichever of thirteen
crossed cards faces the eye best, each with its own picture, so from below, from the end or edge on it is still a twig.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import math
import multiprocessing
import os
import shutil
import struct
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE)]
if os.environ.get("BPY"):  # where pip put Blender, if not with the rest
    sys.path.append(os.environ["BPY"])

import numpy as np
from PIL import Image

import leaves
from crowns import FORMS, LIMBS, LRINGS, RINGS, SPRAYS, lit

OUT = Path(os.environ.get("OUT") or HERE.parents[1] / "photocopy" / "library")  # OUT: somewhere else, to try things
SPECIMENS, PX, SHEET = 3, 256, 4
UNITS = 240  # most leaves of one twig that are drawn one by one


def seeded(ident: str) -> int:
    return int(hashlib.sha1(ident.encode()).hexdigest()[:8], 16)


def _u8(v):
    return np.clip(np.rint(np.asarray(v) * 255), 0, 255).astype(np.uint8)


def _s8(n):
    return _u8(np.asarray(n) * .5 + .5)


def specimen(tree) -> bytes:
    """Lengths in shares of the crown's radius (x, z), the height (y) and the cube root of h r r (everything else)."""
    H, R = tree.h, tree.r
    scale = np.cbrt(H * R * R)
    look = lit(tree)
    C = np.array([c[0] for c in tree.cards])
    n, o = look(C)
    out = np.array([c[7] if c[7] is not None else (0, 0, 0) for c in tree.cards])
    palm = np.array([c[6] > 0 for c in tree.cards])
    face = np.where(palm[:, None], out, n + out * .9)
    face /= np.maximum(np.linalg.norm(face, axis=1), 1e-6)[:, None]
    order = np.random.default_rng(1).permutation(len(C))
    i16 = lambda v, k: np.clip(np.rint(np.asarray(v) * k), -32767, 32767).astype("<i2")
    col = lambda j: np.array([c[j] for c in tree.cards])
    share = np.array([1 / R, 1 / H, 1 / R])
    a = [i16(C * share, 8000)[order], i16(col(1) / scale, 60000 / 2)[order], i16(col(2) / scale, 60000 / 2)[order]]
    b = [np.column_stack([_u8(o), _u8(col(3)), _u8(col(4)), (col(5) + 16 * col(6)).astype(np.uint8)])[order], np.column_stack([_s8(face), np.zeros(len(C), np.uint8)])[order]]

    def tubes(T):
        P, D, S, W, L, O = [], [], [], [], [], []
        ends = {tuple(p[-1]): j for j, (p, *_) in enumerate(T)}
        done = {}

        def turned(j):  # which way each ring's first corner points, and how far along it is: a length takes both from the one it goes on from, or a gap shows at the bend
            if j not in done:
                p, r, *t = T[j]
                d = t[0] if t else np.gradient(p, axis=0)
                d = d / np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
                before = ends.get(tuple(p[0]), j)
                side, on = (np.cross(d[0], [.31, .2, .93]), 0) if before == j else (turned(before)[1][-1], turned(before)[2][-1])
                sides = []
                for t in d:
                    side = side - t * (side @ t)
                    side = side / max(np.linalg.norm(side), 1e-9)
                    sides.append(side)
                done[j] = d, sides, on + np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
            return done[j]
        for j, (p, r, *_) in enumerate(T):
            d, sides, run = turned(j)
            P.append(p * share); D.append(d); S.append(sides); W.append(r / scale); L.append(run / scale); O.append(look(p)[1])
        return [i16(np.vstack(P), 8000), i16(np.column_stack([np.concatenate(W) * 100000, np.concatenate(L) * 4000]), 1)], [np.column_stack([_s8(np.vstack(D)), _u8(np.concatenate(O))]), np.column_stack([_s8(np.vstack(S)), np.zeros(sum(map(len, L)), np.uint8)])]

    t2, t1 = tubes([tree.trunk])
    l2, l1 = tubes(tree.limbs) if tree.limbs else ([np.zeros((0, 3), "<i2"), np.zeros((0, 2), "<i2")], [np.zeros((0, 4), np.uint8)] * 2)
    head = struct.pack("<4H", len(C), len(tree.limbs), 0, 0)
    # like with like, columns apart: it packs smaller
    return head + b"".join(x.T.tobytes() for x in (*a, *t2, *l2, *b, *t1, *l1))


def fitted(m: leaves.Mesh, s) -> tuple:
    """A twig moved and shrunk so that its picture is full: x from -1/2 to 1/2, y from 0 to 1."""
    lo, hi = np.percentile(m.v, .4, 0), np.percentile(m.v, 99.6, 0)
    k = min(.985 / max(hi[0] - lo[0], 1e-6), .985 / max(hi[1], 1e-6), .985 / max(hi[2] - lo[2], 1e-6))
    mid = (lo[0] + hi[0]) / 2
    f = lambda p: (np.asarray(p, float) - [mid, 0, 0]) * k + [0, .004, 0]
    m.v = f(m.v).astype(np.float32)
    if s is not None:
        s.at = f(s.at)
        s.turn = s.turn * k
        s.wood = [(f(p), r * k) for p, r in s.wood]
    return m, s, k


def sides() -> list[np.ndarray]:
    """The thirteen ways a twig is looked at, each as rows: right, up, toward the eye. Six round it, six from before it, one at its tip."""
    out = []
    for k in range(6):
        a = k * math.pi / 6
        out.append(np.array([[math.cos(a), 0, -math.sin(a)], [0, 1, 0], [math.sin(a), 0, math.cos(a)]]))
    q = math.sqrt(.5)
    for k in range(6):
        a = k * math.pi / 3
        out.append(np.array([[math.cos(a), 0, -math.sin(a)], [-math.sin(a) * q, q, -math.cos(a) * q], [math.sin(a) * q, q, math.cos(a) * q]]))
    out.append(np.array([[-1, 0, 0], [0, 0, 1], [0, 1, 0]], float))
    return out


def picture(shots: dict, usual: list) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    n = shots["what"].shape[0]
    lin = lambda v: (v / 255.0) ** 2.2
    a = shots["what"][..., 3:] / 255.0
    what = shots["what"][..., 0] / 255.0  # Blender leaves colours as they are under what is clear
    part = np.select([what > .85, what > .52], [2, 0], 1)  # twig, leaf, flower: a leaf lies between, so that a twig's edge never passes for a flower
    rgb = np.clip(lin(shots["colour"][..., :3]) / np.maximum(np.asarray(usual)[part], 1e-4) * .5, 0, 1) ** (1 / 2.2)
    face = shots["facing"][..., :2] / 255.0
    solid = a[..., 0] > .5
    # what is clear takes the colour of what is nearest, so that no edge bleeds
    from scipy import ndimage
    if solid.any():
        i = ndimage.distance_transform_edt(~solid, return_distances=False, return_indices=True)
        rgb, face, what = rgb[tuple(i)], face[tuple(i)], what[tuple(i)]
    # twig 90, leaf 178, flower 255: far enough apart to live through being squeezed
    kind = np.select([what > .85, what > .52], [1.0, .62], .30)  # far apart: small pictures packed hard bleed into each other
    half = lambda v: v.reshape(n // 2, 2, n // 2, 2, -1).mean((1, 3))
    return _u8(rgb), _u8(a[..., 0]), _u8(half(np.dstack([face, kind])))


def turned(m: leaves.Mesh, F: np.ndarray, mid) -> tuple[np.ndarray, list[float]]:
    """What turns a twig so that it is seen along F's last row and fills the picture, and that picture's middle (right and up from `mid`) and half its sides."""
    v = (m.v - mid) @ F.T
    lo, hi = np.percentile(v[:, :2], .15, 0), np.percentile(v[:, :2], 99.85, 0)
    c, half = (lo + hi) / 2, np.maximum((hi - lo) / 2 / .97, .02)
    M = np.eye(4)
    M[:3, :3] = F * np.array([.5 / half[0], .5 / half[1], 1])[:, None]
    M[:3, 3] = M[:3, :3] @ -np.asarray(mid) + [-c[0] / half[0] / 2, .5 - c[1] / half[1] / 2, 0]
    return M, [*c.tolist(), *half.tolist()]


def standing(ident: str, sp: dict) -> tuple[bytes, list[int]]:
    """Its specimens: one from the open field, one between, one from a closed wood; and how many twigs each has."""
    body, n = b"", []
    for k in range(SPECIMENS):
        t = FORMS[sp["form"]](sp, np.random.default_rng(seeded(ident) + 7 * k), [1.0, .55, .15][k])
        t.cards = t.cards[:SPRAYS]
        body += specimen(t)
        n.append(len(t.cards))
    return body, n


def make(ident: str, sp: dict, tmp: Path) -> dict:
    import bake
    rng = np.random.default_rng(seeded(ident))
    dry = sp.get("form") == "palm"  # its second kind of twig is a withered one
    twigs, boxes = [], []
    bake.begin(20)
    # how long one blade is in its unit's picture, and so how high it is pleated there, and in the whole twig's
    blade = (sp["compound"]["size"] if sp.get("compound") else 1 - sp.get("stalk", .15)) * sp.get("sprig", {}).get("leaf", 1) / sp.get("sprig", {}).get("reach", sp.get("past", 1))
    high = sp.get("pleat", .007) * blade if "shape" in sp else 0
    look = lambda k: bake.looks(sp.get("veins", .50 if not sp.get("compound") else .30) if "shape" in sp else .15, sp.get("ribs", 8), under=under(sp), pleat=high * k, rise=sp.get("rise", .27))
    mats = look(1)
    raw: list[list] = []  # by sheet: (shots, column, row)

    def shoot(m, px):
        o = bake.put(m)
        got = bake.shoot(o, mats, (-.5, 0, .5, 1), (px, px), tmp)
        bake.drop(o)
        return got

    def alone(one):
        """One leaf by itself, upright and as broad as it is long: whoever draws it narrows it again."""
        side = max(float(np.abs(one.v[:, 1]).max() * 2.04), .02)
        v = one.v
        return leaves.Mesh(np.column_stack([v[:, 1] / side, v[:, 0] * .96 + .02, v[:, 2]]).astype(np.float32), one.f[:, ::-1], one.uv, one.tint, one.what), side  # turned over in the swap, so its faces are too

    def ended(one):
        """A tuft of needles seen from its end, a star; and how far it reaches from its shoot."""
        v = one.v
        far = float(np.percentile(np.hypot(v[:, 1], v[:, 2]), 98))
        return leaves.Mesh(np.column_stack([.5 + v[:, 2] / far / 2, -v[:, 1] / far / 2, v[:, 0] / far / 2]).astype(np.float32), one.f, one.uv, one.tint, one.what), far

    star = sp.get("needle", {}).get("lie") == "tuft"
    for k in range(2 if dry or "flower" in sp else 1):
        # the first twig is the one that flowers: out of season the viewer has the second in its place
        bare = sp if k == 0 else {q: v for q, v in sp.items() if q != "flower"} | dict(dry=dry)
        s = leaves.spray(bare, rng)
        m, s, _ = fitted(leaves.assemble(bare, s, rng), s)
        mid = np.array([0, .5, float(np.percentile(m.v[:, 2], [1, 99]).mean())])
        twigs.append(s)
        sheet, box = [], []
        ways = [turned(m, F, mid) for F in sides()]
        o = bake.put(m)
        for j, got in enumerate(bake.shoot(o, look(sp.get("long", sp["spray"]) / sp["spray"]), (-.5, 0, .5, 1), (PX, PX), tmp, [w for w, _ in ways])):
            sheet.append((got, j % SHEET, j // SHEET))
            box.append([round(q, 4) for q in ways[j][1]])
        bake.drop(o)
        boxes.append(dict(lift=round(float(mid[2]), 4), sides=box))
        wide = []
        still = dry and not sp["frond"].get("fern")  # a palm's leaflets each hang in a bow, so what is drawn of one is three lengths of it, and every one stays in its place
        for j in range(3) if still else ():
            one, side = leaves.joint(bare, j)
            v = one.v
            one = leaves.Mesh(np.column_stack([v[:, 1] / side, v[:, 0] * .96 + .02, v[:, 2]]).astype(np.float32), one.f[:, ::-1], one.uv, one.tint, one.what)
            sheet.append((shoot(one, PX), (13 + j) % SHEET, 3))
            wide.append(round(side, 4))
        if still:
            boxes[-1]["still"] = 1
        for j in range(0 if still else 3):  # single leaves, no two alike; the last is a truss where there are flowers
            one = leaves.petals(sp, np.random.default_rng(5)) if j == 2 and k == 0 and "flower" in sp else leaves.piece(bare, np.random.default_rng(5 + j))
            if j == 2 and star:
                one, reach = ended(one)
            one, side = alone(one)
            sheet.append((shoot(one, PX), (13 + j) % SHEET, 3))
            wide.append(round(side, 4))
        boxes[-1]["wide"] = wide
        raw.append(sheet)
    lin = lambda v: (v / 255.0) ** 2.2
    usual = []
    for low, high in ((133, 217), (0, 133), (217, 256)):  # leaf, twig, flower
        px = np.vstack([lin(r["colour"][..., :3])[(r["what"][..., 0] >= low) & (r["what"][..., 0] < high) & (r["what"][..., 3] > 200)] for sheet in raw[:1 if dry else 2] for r, x, y in sheet[:6]])
        usual.append(px.mean(0) if len(px) else .93 * leaves.linear(sp["frond"]["stem"]) if dry and low == 0 else np.full(3, .2))  # (a palm's midribs are limbs, not twigs)
    W = PX * SHEET
    colours, facts, cover = [], [], []
    for sheet in raw:
        rgb, a, n = np.full((W, W, 3), 186, np.uint8), np.zeros((W, W), np.uint8), np.full((W // 2, W // 2, 3), 128, np.uint8)
        for r, x, y in sheet:
            c, o, t = picture(r, usual)
            q = len(c)
            at = slice(y * PX, y * PX + q), slice(x * PX, x * PX + q)
            rgb[at], a[at], n[y * PX // 2:(y * PX + q) // 2, x * PX // 2:(x * PX + q) // 2] = c, o, t
            cover.append(float((o > 127).mean()))
        colours.append(np.vstack([rgb, np.repeat(a[..., None], 3, 2)])); facts.append(n)
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.hstack(colours)).save(OUT / f"{ident}.webp", quality=76, method=6)
    Image.fromarray(np.hstack(facts)).save(OUT / f"{ident}.n.webp", quality=84, method=6)
    body, n = standing(ident, sp)
    near = []
    for d, s in enumerate(twigs):
        if boxes[d].get("still"):
            kind, r = sp | dict(dry=bool(d)), np.random.default_rng(2)
            pick = np.arange(len(s.at)) if len(s.at) <= UNITS // 3 else np.sort(r.choice(len(s.at), UNITS // 3, replace=False))
            at, much = np.array(leaves.joints(kind)), r.uniform(.65, 1.35, len(pick))
            bend = np.stack([leaves.falls(kind, at, float(u)) for u in much])  # leaflet, joint, (back, down)
            P = np.stack([at[None] - bend[..., 0], np.zeros(bend.shape[:2]), -bend[..., 1]], -1)
            P = s.at[pick][:, None] + np.einsum("nij,nkj->nki", s.turn[pick], P)
            q = np.concatenate([P[:, :-1], np.diff(P, axis=1), np.repeat(s.turn[pick][:, None, :, 1], 3, 1)], 2).reshape(-1, 9)
            light = np.repeat(s.light[pick], 3)
            near.append(np.clip(np.rint(q * 20000), -32767, 32767).astype("<i2").T.tobytes() + _u8(light / 2).tobytes() + bytes(len(q)))
            continue
        brush = "needle" in sp and sp["needle"].get("lie") != "flat" and not s.bloom.any()
        most = int(UNITS * (1.6 if "needle" in sp else 1) / (3 if star else 2 if brush else 1 + 2.3 * s.bloom.mean()))  # needles drawn too large to make up for the missing ones are seen
        pick = np.arange(len(s.at)) if len(s.at) <= most else np.sort(np.random.default_rng(2).choice(len(s.at), most, replace=False))
        grow = np.cbrt(len(s.at) / len(pick)) * np.ones((len(pick), 1))
        grow = grow * np.where(s.bloom[pick], sp.get("flower", {}).get("grow", 1), 1)[:, None]
        F, bloom = s.turn[pick] * grow[..., None], s.bloom[pick]
        # a truss of flowers is no leaf: three pictures of it, crossed, so that it is round from everywhere; a shoot with needles all round it is two
        across = [F[:, :, 1]] + [F[bloom][:, :, 1] * math.cos(t) + F[bloom][:, :, 2] * math.sin(t) for t in (math.pi / 3, 2 * math.pi / 3)]
        again = np.concatenate([np.arange(len(pick)), np.tile(np.nonzero(bloom)[0], 2)])
        if brush:
            across, again = [F[:, :, 1], F[:, :, 2]], np.tile(np.arange(len(pick)), 2)
        q = np.column_stack([s.at[pick][again], F[again][:, :, 0], np.vstack(across)])
        if star:  # and one square to its shoot, near its end: from there a pine's tuft is a star. A viewer gives every third the third picture.
            t = np.random.default_rng(4).uniform(0, math.pi, len(pick))[:, None]
            a, b = F[:, :, 1] * np.cos(t) + F[:, :, 2] * np.sin(t), F[:, :, 2] * np.cos(t) - F[:, :, 1] * np.sin(t)
            foot = s.at[pick]
            q = np.stack([np.column_stack([foot, F[:, :, 0], a]), np.column_stack([foot, F[:, :, 0], b]), np.column_stack([foot + F[:, :, 0] * .74 - b * reach, b * 2 * reach, -a * 2 * reach])], 1).reshape(-1, 9)
            again = np.repeat(np.arange(len(pick)), 3)
        near.append(np.clip(np.rint(q * 20000), -32767, 32767).astype("<i2").T.tobytes() + _u8(s.light[pick][again] / 2).tobytes() + bloom[again].astype(np.uint8).tobytes())
    wood = [[[round(float(q), 4) for i in np.linspace(0, len(p) - 1, 4).astype(int) for q in (*p[i], r[i])] for p, r in sorted(s.wood, key=lambda w: -w[1][0] * len(w[0]))[:18]] for s in twigs]
    head = json.dumps(dict(v=2, specimens=SPECIMENS, rings=RINGS, lrings=LRINGS, units=[len(x) // 20 for x in near], twigs=boxes, wood=wood), separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    (OUT / f"{ident}.bin.gz").write_bytes(gzip.compress(struct.pack("<I", len(head)) + head + body + b"".join(near), 9, mtime=0))
    tidy = lambda v: [round(float(q), 4) for q in v]
    lin_hex = lambda h: [round(float(v), 4) for v in leaves.linear(h)]
    size = sum((OUT / f"{ident}{e}").stat().st_size for e in (".bin.gz", ".webp", ".n.webp"))
    row = dict(name=sp["name"], latin=sp["latin"], kind="tree", look=sp["look"], h=sp["h"], r=sp["r"], sprays=min(n), leaf=tidy(usual[0]), twig=tidy(usual[1]), gloss=sp.get("gloss", .4), through=sp.get("through", .5), base=sp.get("base", .2), dry=dry,
               **clad(sp), under=tidy(under(sp)), **(dict(backs=True) if "back" in sp else {}), skin=sp.get("skin", 0), size=size, cover=round(sum(cover[:6]) / 6, 3))
    if "autumn" in sp:
        row["autumn"] = [lin_hex(q) for q in sp["autumn"]]
    if "flower" in sp:
        row["flower"] = tidy(usual[2])
        if sp["flower"].get("months"):
            row["months"] = sp["flower"]["months"]
    row["for"] = sp["stands_for"]
    return row


def scan(sp: dict) -> str:
    """Which photographed bark it wears (photocopy/library/bark): its own, or what its look and skin come nearest to."""
    return sp.get("scan") or {1: "zelkova", 3: "palm_ringed", 4: "bluegum"}.get(sp.get("skin", 0)) or {"spruce": "pine_knotted", "pine": "pine", "cypress": "cypress", "juniper": "cedar", "oak": "ridged", "willow": "willow", "cottonwood": "willow_old", "palm": "palm"}.get(sp["look"], "furrowed")


def under(sp: dict) -> list[float]:
    """The back of a leaf against its face: `back` if the species is known for it, else a little paler and greyer, as most are."""
    return (leaves.linear(sp["back"]) / sp["colour"]).tolist() if "back" in sp else [1.18, 1.12, 1.35]


def clad(sp: dict) -> dict:
    """What its trunk wears: a bark, its colours, and where another colour takes over higher up (`upper`, a height below nought where its edge is level and sharp)."""
    lin = lambda h: [round(float(v), 4) for v in leaves.linear(h)]
    up = sp.get("upper")
    return dict(bark=[lin(sp["bark"][0]), lin(sp["bark"][1])], scan=scan(sp), flute=sp.get("flute", .03)) | {k: sp[k] for k in ("slim", "stretch", "broad") if k in sp} | (dict(fruit="truss" if sp["flower"].get("many", 1) > 1 else True) if sp.get("flower", {}).get("ball") else {}) | (dict(upper=[*lin(up["colour"]), up["above"] * (-1 if up.get("level") else 1)]) if up else {})


def reshape(ident: str, sp: dict) -> dict:
    """Only how the tree stands, its twigs and pictures as they were: a few seconds, for trying things."""
    f = OUT / f"{ident}.bin.gz"
    raw = gzip.decompress(f.read_bytes())
    head = json.loads(raw[4:4 + struct.unpack_from("<I", raw)[0]])
    near = raw[len(raw) - 20 * sum(head["units"]):]
    body, _ = standing(ident, sp)
    f.write_bytes(gzip.compress(raw[:4 + struct.unpack_from("<I", raw)[0]] + body + near, 9, mtime=0))
    row = json.loads((OUT / "index.json").read_text())["assets"][ident]
    row.pop("upper", None), row.pop("slim", None), row.pop("sums", None)
    return row | dict(h=sp["h"], r=sp["r"], base=sp.get("base", .2)) | {"for": sp["stands_for"]} | clad(sp)


def pitched(ident: str, sp: dict) -> dict:
    """How steep its twigs stand on the tree, as the sine of the angle: what hangs, hangs to the ground, not to the back of its twig."""
    if "strands" in sp or sp.get("form") == "palm":
        return sp
    t = FORMS[sp["form"]](sp, np.random.default_rng(seeded(ident)), 1.0)
    v = np.array([c[2] for c in t.cards])
    return dict(pitch=float(np.clip(np.median(v[:, 1] / np.linalg.norm(v, axis=1)), -.98, .98))) | sp


def _one(ident: str) -> tuple[str, dict]:
    from species import SPECIES
    if os.environ.get("SHAPE"):
        return ident, reshape(ident, SPECIES[ident])
    with tempfile.TemporaryDirectory() as tmp:
        return ident, make(ident, leaves.grouped(pitched(ident, SPECIES[ident])), Path(tmp))


def main(names: list[str]) -> None:
    from species import SPECIES
    f = OUT / "index.json"
    index = json.loads(f.read_text()) if f.is_file() else dict(photocopy_library=1, licence="CC0-1.0", assets={})
    # Blender keeps one scene a process, so several species are several processes, and none does more than one
    with multiprocessing.get_context("spawn").Pool(min(len(names or SPECIES), os.cpu_count() or 1), maxtasksperchild=1) as pool:
        for ident, row in pool.imap_unordered(_one, names or list(SPECIES)):
            if away := os.environ.get("ELSEWHERE"):
                row["sums"] = {}
                for part, end in dict(shape=".bin.gz", image=".webp", facts=".n.webp").items():  # as PARTS in photocopy/library.py
                    made = OUT / f"{ident}{end}"
                    row["sums"][part] = hashlib.sha256(made.read_bytes()).hexdigest()
                    shutil.move(made, Path(away) / made.name)
            index["assets"][ident] = row
            print(f"{ident}: {row['size'] / 1024:.0f} KB, {row['sprays']} sprays, cover {row['cover']}", flush=True)
            index["assets"] = dict(sorted(index["assets"].items()))
            f.write_text(json.dumps(index, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main(sys.argv[1:])
