"""One species, made and packed for the viewer: `python library/make/pack.py [id ...]` (all of them without names).

What comes out, in photocopy/library/:

    <id>.bin.gz    three specimens and the leaves of each twig, as whole numbers (see `Layout` in viewer/src/tree-bank.ts)
    <id>.webp      two twigs and one leaf, side by side: their colour, and under it their outline. Colours are shares of the usual
                   leaf's, twig's or flower's (half grey is as usual), since the world has its own say in how green its trees
                   are, and since nothing then shows where one runs into the other
    <id>.n.webp    the same half as large: red and green say which way each point faces, and blue what it is: twig, leaf, flower
    index.json     what there is, for whoever chooses: names, size, what it stands for, how much of the world it covers
"""

from __future__ import annotations

import gzip
import hashlib
import json
import multiprocessing
import os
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

OUT = HERE.parents[1] / "photocopy" / "library"
SPECIMENS, PICTURES, PX = 3, 2, 512
UNITS = 120  # most leaves of one twig that are drawn one by one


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
        for p, r in T:
            d = np.gradient(p, axis=0)
            d /= np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
            side = np.cross(d[0], [.31, .2, .93])
            run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
            sides = []
            for t in d:
                side = side - t * (side @ t)
                side /= max(np.linalg.norm(side), 1e-9)
                sides.append(side)
            P.append(p * share); D.append(d); S.append(sides); W.append(r / scale); L.append(run / scale); O.append(look(p)[1])
        return [i16(np.vstack(P), 8000), i16(np.column_stack([np.concatenate(W) * 200000, np.concatenate(L) * 4000]), 1)], [np.column_stack([_s8(np.vstack(D)), _u8(np.concatenate(O))]), np.column_stack([_s8(np.vstack(S)), np.zeros(sum(map(len, L)), np.uint8)])]

    t2, t1 = tubes([tree.trunk] + [tree.limbs[i] if i < len(tree.limbs) else None for i in range(0)])
    l2, l1 = tubes(tree.limbs) if tree.limbs else ([np.zeros((0, 3), "<i2"), np.zeros((0, 2), "<i2")], [np.zeros((0, 4), np.uint8)] * 2)
    head = struct.pack("<4H", len(C), len(tree.limbs), 0, 0)
    # like with like, columns apart: it packs smaller
    return head + b"".join(x.T.tobytes() for x in (*a, *t2, *l2, *b, *t1, *l1))


def fitted(m: leaves.Mesh, s) -> tuple:
    """A twig moved and shrunk so that its picture is full: x from -1/2 to 1/2, y from 0 to 1."""
    lo, hi = np.percentile(m.v, .4, 0), np.percentile(m.v, 99.6, 0)
    k = min(.985 / max(hi[0] - lo[0], 1e-6), .985 / max(hi[1], 1e-6))
    mid = (lo[0] + hi[0]) / 2
    f = lambda p: (np.asarray(p, float) - [mid, 0, 0]) * k + [0, .004, 0]
    m.v = f(m.v).astype(np.float32)
    if s is not None:
        s.at = f(s.at)
        s.turn = s.turn * k
        s.wood = [(f(p), r * k) for p, r in s.wood]
    return m, s, k


def picture(shots: dict, usual: list) -> tuple[np.ndarray, np.ndarray]:
    lin = lambda v: (v / 255.0) ** 2.2
    a = shots["what"][..., 3:] / 255.0
    what = shots["what"][..., 0] / 255.0  # Blender leaves colours as they are under what is clear
    part = np.select([what > .85, what > .52], [2, 0], 1)  # twig, leaf, flower: a leaf lies between, so that a twig's edge never passes for a flower
    rgb = np.clip(lin(shots["colour"][..., :3]) / np.maximum(np.asarray(usual)[part], 1e-4) * .5, 0, 1) ** (1 / 2.2)
    n = shots["facing"][..., :2] / 255.0
    solid = a[..., 0] > .5
    # what is clear takes the colour of what is nearest, so that no edge bleeds
    from scipy import ndimage
    if solid.any():
        i = ndimage.distance_transform_edt(~solid, return_distances=False, return_indices=True)
        rgb, n, what = rgb[tuple(i)], n[tuple(i)], what[tuple(i)]
    # twig 90, leaf 178, flower 255: far enough apart to live through being squeezed
    kind = np.select([what > .85, what > .52], [1.0, .70], .353)
    half = lambda v: v.reshape(PX // 2, 2, PX // 2, 2, -1).mean((1, 3))
    return np.vstack([_u8(rgb), np.repeat(_u8(a), 3, 2)]), _u8(half(np.dstack([n, kind]))), a[..., 0]


def make(ident: str, sp: dict, tmp: Path) -> dict:
    import bake
    rng = np.random.default_rng(seeded(ident))
    twigs, leafy, colours, facts = [], [], [], []
    bake.begin(20)
    mats = bake.looks(.45 if "shape" in sp and not sp.get("compound") else .15)
    raw = []
    for k in range(PICTURES):
        if sp["form"] == "palm":
            m, s, scale = fitted(leaves.frond(sp, rng, dead=k == 1), None)
            m.v[:, 0] *= .985 / np.ptp(m.v[:, 0])  # a frond is long and narrow: its picture is drawn as broad as it is long, and narrowed again by its card
        else:
            # the first twig is the one that flowers: out of season the viewer has the second in its place
            s = leaves.spray(sp if k == 0 else {q: v for q, v in sp.items() if q != "flower"}, rng)
            m = leaves.assemble(sp, s, rng)
            m, s, scale = fitted(m, s)
        twigs.append(s)
        leafy.append(m)
        o = bake.put(m)
        raw.append(bake.shoot(o, mats, (-.5, 0, .5, 1), (PX, PX), tmp))
        bake.drop(o)
    # one leaf by itself, foot at the left
    one = leaves.piece(sp, np.random.default_rng(5)) if sp["form"] != "palm" else leaves.blade("~lance", sp["colour"])
    reach = float(np.abs(one.v[:, 1]).max() * 2.04)
    side = max(reach, .02)
    v = one.v.copy()
    one.v = np.column_stack([v[:, 1] / side, v[:, 0] * .98 + .01, v[:, 2]]).astype(np.float32)  # upright, and as broad as it is long: the viewer narrows it again
    o = bake.put(one)
    raw.append(bake.shoot(o, mats, (-.5, 0, .5, 1), (PX, PX), tmp))
    bake.drop(o)
    lin = lambda v: (v / 255.0) ** 2.2
    usual = []
    for low, high in ((133, 217), (0, 133), (217, 256)):  # leaf, twig, flower
        px = np.vstack([lin(r["colour"][..., :3])[(r["what"][..., 0] >= low) & (r["what"][..., 0] < high) & (r["what"][..., 3] > 200)] for r in raw[:PICTURES]])
        usual.append(px.mean(0) if len(px) else np.full(3, .2))
    cover = []
    for r in raw:
        a, b, c = picture(r, usual)
        colours.append(a); facts.append(b); cover.append(float((c > .5).mean()))
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.hstack(colours)).save(OUT / f"{ident}.webp", quality=78, method=6)
    Image.fromarray(np.hstack(facts)).save(OUT / f"{ident}.n.webp", quality=86, method=6)
    # specimens: one from the open field, one between, one from a closed wood
    body = b""
    n = []
    for k in range(SPECIMENS):
        t = FORMS[sp["form"]](sp, np.random.default_rng(seeded(ident) + 7 * k), [1.0, .55, .15][k])
        t.cards = t.cards[:SPRAYS]
        body += specimen(t)
        n.append(len(t.cards))
    near = []
    for s in twigs:
        if s is None:
            near.append(b"")
            continue
        pick = np.arange(len(s.at)) if len(s.at) <= UNITS else np.sort(np.random.default_rng(2).choice(len(s.at), UNITS, replace=False))
        grow = np.cbrt(len(s.at) / len(pick))
        q = np.column_stack([s.at[pick], s.turn[pick][:, :, 0] * grow, s.turn[pick][:, :, 1] * grow * side])
        near.append(np.clip(np.rint(q * 20000), -32767, 32767).astype("<i2").T.tobytes() + _u8(s.light[pick] / 2).tobytes() + s.bloom[pick].astype(np.uint8).tobytes())
    head = json.dumps(dict(v=1, specimens=SPECIMENS, units=[len(x) // 20 for x in near], pad=0), separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    (OUT / f"{ident}.bin.gz").write_bytes(gzip.compress(struct.pack("<I", len(head)) + head + body + b"".join(near), 9, mtime=0))
    tidy = lambda v: [round(float(q), 4) for q in v]
    lin_hex = lambda h: [round(float(v), 4) for v in leaves.linear(h)]
    size = sum((OUT / f"{ident}{e}").stat().st_size for e in (".bin.gz", ".webp", ".n.webp"))
    row = dict(name=sp["name"], latin=sp["latin"], kind="tree", look=sp["look"], h=sp["h"], r=sp["r"], sprays=min(n), leaf=tidy(usual[0]), twig=tidy(usual[1]), gloss=sp.get("gloss", .4), through=sp.get("through", .5), base=sp.get("base", .2), frond=sp["form"] == "palm",
               bark=[lin_hex(sp["bark"][0]), lin_hex(sp["bark"][1])], skin=sp.get("skin", 0), size=size, cover=[round(c, 3) for c in cover])
    if "autumn" in sp:
        row["autumn"] = [lin_hex(q) for q in sp["autumn"]]
    if "flower" in sp:
        row["flower"] = tidy(usual[2])
        if sp["flower"].get("months"):
            row["months"] = sp["flower"]["months"]
    row["for"] = sp["stands_for"]
    return row


def _one(ident: str) -> tuple[str, dict]:
    from species import SPECIES
    with tempfile.TemporaryDirectory() as tmp:
        return ident, make(ident, SPECIES[ident], Path(tmp))


def main(names: list[str]) -> None:
    from species import SPECIES
    f = OUT / "index.json"
    index = json.loads(f.read_text()) if f.is_file() else dict(photocopy_library=1, licence="CC0-1.0", assets={})
    # Blender keeps one scene a process, so several species are several processes, and none does more than one
    with multiprocessing.get_context("spawn").Pool(min(len(names or SPECIES), os.cpu_count() or 1), maxtasksperchild=1) as pool:
        for ident, row in pool.imap_unordered(_one, names or list(SPECIES)):
            index["assets"][ident] = row
            print(f"{ident}: {row['size'] / 1024:.0f} KB, {row['sprays']} sprays, cover {row['cover']}", flush=True)
            index["assets"] = dict(sorted(index["assets"].items()))
            f.write_text(json.dumps(index, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main(sys.argv[1:])
