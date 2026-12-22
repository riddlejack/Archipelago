"""The Australia lookout's people (November 6): twelve MakeHuman figures dressed for a March afternoon on the clifftop,
rigged, at three levels of detail, and one texture atlas for all of them, for site/src/islands/australia/lookout-people.ts.

    blender -b --python-exit-code 1 -P pipeline/australia_people.py -- site/public/_islands/australia/people
    (then: magick <out>/atlas.png -quality 92 <out>/atlas.webp; the script does it when magick is on the PATH)

Why not the Holy Cities crowd's figures (pipeline/holy_cities_people.py), which the lookout wore until now: they are
fused into one skin by a voxel remesh and decimated to 1,500 triangles, so fingers are mitts and a face has nothing
on it, and each triangle takes one garment's colour, so every hem is a sawtooth of triangles (Jack, of the horses,
October 13: "they look a little stiff, and they're not modeled with great detail"; "there shouldn't be a limit to how
far someone can zoom", October 9). These are MakeHuman's own pieces, each its own mesh with its own texture: the body
(hm08, with its fingers, its face's form and the skin's painted lips and brows' shadow), the clothes (a garment's hems
are its own edges, so a seam is clean at any distance), the hair as MakeHuman's strand cards, eyebrows and eyelashes
as alpha cards, the eyes (iris and white); and made here: sunglasses, caps, and a phone with a lit screen (his cover
of the Twelve Apostles, australia-20260317-003, on it).

Reads   the MakeHuman hm08 base mesh, its macro targets and the game-engine rig, as shipped with MPFB 2 (the Blender
        extension "mpfb", extensions.blender.org; the base mesh and targets CC0, the extension's code GPL-3.0-or-later,
        used here as a tool and not shipped); pipeline/terrain_cache/source/makehuman-system-assets/pack/ (MakeHuman's
        system assets, CC0, meta.json): clothes (female_casualsuit01/02, male_casualsuit03/04/05/06, shoes01/02/04/05
        ), hair (bob02, long01, ponytail01, short01, short02, short04), eyebrows, eyelashes, eyes (high-poly, its iris
        textures), skins (young caucasian female and male); site/public/photos/australia-20260317-003/480.webp (his).
Writes  <out>/figures.bin (gzipped) and <out>/atlas.webp (gitignored: the folder's .gitignore), and prints each figure's counts.

THE FIGURES (FIGS). Seven who stand at the rails where the lookout's eight stood (lookout-walk.json `people`) and five
who walk (`walkers`): adults of 22 to 65, slim to heavy; t-shirts, a denim shirt, a striped shirt, a field jacket;
jeans, chinos, denim shorts; trainers, leather shoes; caps and sunglasses on some. Colours are the island's choice
(each figure's `top`, `legs`): a garment worn as MakeHuman made it keeps its texture's colour (jeans keep their fades
and seams); a garment given a colour wears its texture's light and shade only (its ambient-occlusion and normal maps:
the folds, the collar, the seams; never MakeHuman's logo, which is on the diffuse only) times that colour.

THE ATLAS (4096 square, sRGB, half-scale: the island reads 2 x texel x tint). Tiles packed as squares: the two skins
2048 (each normalised by its own median, so one skin serves every tone: the tint is the person's), the suits 1024,
the hair 512 to 1024, shoes, eyes, brows, lashes, the phone's screen and a flat grey for what is coloured by tint
alone 256. Hair, brows and lashes carry their alpha (the island cuts at 0.5 through alpha to coverage).

THE RIG. MakeHuman's game-engine skeleton (53 bones: root, pelvis, three spine, neck, head, clavicles, arms, hands and
every finger's three joints, thighs, calves, feet, balls) and a 54th, `phone`, which carries the phone. The island
poses every bone in world space (lookout-people.ts: two-bone IK for legs and arms, the spine, the head, the fingers),
so the file gives each bone its rest head only: in the bind pose every bone's rotation is the identity (its inverse
bind is a translation), and a bone's pose is its rotation from rest. Weights: each vertex's four strongest of
MakeHuman's own (MPFB carries them to the clothes), normalised.

THE FRAME. The island's: metres, y up, the figure facing +z with its left hand toward +x, its soles on y = 0.

THE FILE. 'AUP1', a uint32 byte length of a JSON header, the header (padded to 4), then the arrays it points at (byte
offsets from the data's start). Per figure: bones [[name, parent, x, y, z], ...], anchors (eyes, the crown, the
shoulder width, leg and arm lengths) and three levels (near, mid, low), each: positions int16 x4 (metres times QPOS),
normals int8 x4, uv uint16 x2 (normalised), tint uint8 x4 (sRGB rgb, roughness), joints uint8 x4, weights uint8 x4
(normalised), indices uint16 or uint32. Tint alpha 0 marks the phone's screen (lit).
"""
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Vector

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = ARGS[0] if ARGS else "people"
ONLY = [s for s in os.environ.get("PEOPLE_ONLY", "").split(",") if s]
# PEOPLE_OLD=glasses,cap,capfit: build a piece as it was before November 6's night (the island's ?figures=old file)
OLD = {s for s in os.environ.get("PEOPLE_OLD", "").split(",") if s}
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PACK = os.path.join(HERE, "terrain_cache", "source", "makehuman-system-assets", "pack")
COVER = os.path.join(ROOT, "site", "public", "photos", "australia-20260317-003", "480.webp")

QPOS = 8192.0
ATLAS = 4096
T0 = time.time()


def log(*a):
    print(f"[{time.time() - T0:6.1f}s]", *a, flush=True)


def T(v):
    """Blender's frame (z up, MakeHuman facing -y) to the island's (y up, facing +z)"""
    return (v[0], v[2], -v[1])


# ---- the figures -----------------------------------------------------------------------------------------------------
# macro: MakeHuman's (age 0.5 is 25 years, 1 is 90; gender 1 a man). suit: (name, mode): mode 'top' tints the upper
# garment and keeps the lower's texture colour, 'all' tints both, 'none' keeps both. top/legs: sRGB the tint (None:
# the texture's own). skin: 0 fair to 1 dark. hairc: sRGB. eyes: an iris texture. extras: glasses, cap (sRGB).
FIGS = {
    # the seven at the rails
    "s-w35": dict(macro=dict(gender=0.0, age=0.58, muscle=0.45, weight=0.48, height=0.5, proportions=0.6, cupsize=0.5),
                  suit=("female_casualsuit01", "top"), top="#efede6", shoes="shoes05", hair="ponytail01", hairc="#4a3426",
                  brows="eyebrow002", lashes="eyelashes02", eyes="brown", skin=0.22, glasses=True),
    "s-m40": dict(macro=dict(gender=1.0, age=0.62, muscle=0.5, weight=0.56, height=0.52, proportions=0.5),
                  suit=("male_casualsuit06", "all"), top="#2c3a52", legs="#b3a68a", shoes="shoes01", hair="short02", hairc="#2a221c",
                  brows="eyebrow001", lashes="eyelashes01", eyes="brownlight", skin=0.35, cap="#1c1c1e"),
    "s-m22": dict(macro=dict(gender=1.0, age=0.44, muscle=0.55, weight=0.42, height=0.62, proportions=0.55),
                  suit=("male_casualsuit05", "none"), shoes="shoes05", hair="short04", hairc="#141110",
                  brows="eyebrow006", lashes="eyelashes01", eyes="brown", skin=0.62),
    "s-w22": dict(macro=dict(gender=0.0, age=0.44, muscle=0.45, weight=0.4, height=0.56, proportions=0.6, cupsize=0.45),
                  suit=("female_casualsuit02", "top"), top="#7fa3c4", shoes="shoes02", hair="long01", hairc="#8a6c48",
                  brows="eyebrow002", lashes="eyelashes02", eyes="blue", skin=0.12, glasses=True),
    "s-m60": dict(macro=dict(gender=1.0, age=0.77, muscle=0.42, weight=0.75, height=0.44, proportions=0.5),
                  suit=("male_casualsuit03", "none"), shoes="shoes04", hair="short01", hairc="#9a958d",
                  brows="eyebrow001", lashes="eyelashes01", eyes="grey", skin=0.2, cap="#e3d7bb"),
    "s-w55": dict(macro=dict(gender=0.0, age=0.73, muscle=0.4, weight=0.66, height=0.42, proportions=0.5, cupsize=0.6),
                  suit=("female_casualsuit01", "top"), top="#9a2e2c", shoes="shoes04", hair="bob02", hairc="#3a2c24",
                  brows="eyebrow002", lashes="eyelashes02", eyes="brown", skin=0.1, glasses=True),
    "s-m40b": dict(macro=dict(gender=1.0, age=0.6, muscle=0.6, weight=0.5, height=0.58, proportions=0.55),
                   suit=("male_casualsuit04", "top"), top="#1f2124", shoes="shoes05", hair="short02", hairc="#1c1714",
                   brows="eyebrow006", lashes="eyelashes01", eyes="brown", skin=0.45),
    # the five who walk
    "w-m30": dict(macro=dict(gender=1.0, age=0.54, muscle=0.55, weight=0.5, height=0.6, proportions=0.55),
                  suit=("male_casualsuit06", "all"), top="#8b8f93", legs="#cfc6b2", shoes="shoes02", hair="short04", hairc="#3b2a1e",
                  brows="eyebrow001", lashes="eyelashes01", eyes="blue", skin=0.18),
    "w-w30": dict(macro=dict(gender=0.0, age=0.54, muscle=0.45, weight=0.45, height=0.5, proportions=0.6, cupsize=0.5),
                  suit=("female_casualsuit01", "top"), top="#c46b4a", shoes="shoes02", hair="bob02", hairc="#2a1d16",
                  brows="eyebrow002", lashes="eyelashes02", eyes="brown", skin=0.3, glasses=True),
    "w-w45": dict(macro=dict(gender=0.0, age=0.66, muscle=0.42, weight=0.55, height=0.47, proportions=0.5, cupsize=0.55),
                  suit=("female_casualsuit01", "top"), top="#2f4d6e", shoes="shoes05", hair="ponytail01", hairc="#6e5136",
                  brows="eyebrow002", lashes="eyelashes02", eyes="grey", skin=0.16),
    "w-m50": dict(macro=dict(gender=1.0, age=0.7, muscle=0.5, weight=0.62, height=0.5, proportions=0.5),
                  suit=("male_casualsuit04", "top"), top="#2b3242", shoes="shoes01", hair="short01", hairc="#5d554c",
                  brows="eyebrow001", lashes="eyelashes01", eyes="brownlight", skin=0.5),
    "w-w25": dict(macro=dict(gender=0.0, age=0.47, muscle=0.5, weight=0.42, height=0.53, proportions=0.6, cupsize=0.45),
                  suit=("female_casualsuit02", "top"), top="#e6d6a3", shoes="shoes05", hair="ponytail01", hairc="#16110e",
                  brows="eyebrow006", lashes="eyelashes02", eyes="brown", skin=0.72, cap="#f2efe8"),
}
# what each level keeps of each piece (a decimation's ratio; 0 leaves the piece out of that level)
KEEP = {
    "near": dict(body=0.55, suit=0.7, hair=0.65, shoes=0.35, eyes=0.4, brows=1.0, lashes=1.0, extra=1.0),
    "mid": dict(body=0.11, suit=0.22, hair=0.22, shoes=0.14, eyes=0.0, brows=0.0, lashes=0.0, extra=1.0),
    "low": dict(body=0.035, suit=0.07, hair=0.07, shoes=0.05, eyes=0.0, brows=0.0, lashes=0.0, extra=0.0),
}
# the body's vertex groups the near level's decimation leaves whole: the face and the hands (and its vertices within
# EDGE_KEEP of the suit's open edges: build_figure)
PROTECT = ("head", "neck_01", "hand_l", "hand_r")
EDGE_KEEP = 0.05
# roughness by piece
ROUGH = dict(body=0.62, suit=0.92, hair=0.48, shoes=0.7, eyes=0.12, brows=0.9, lashes=0.9)
HAIR_TILE = dict(long01=512, ponytail01=512, bob01=512, bob02=512, short01=512, short02=512, short03=512, short04=512)


def srgb_to_lin(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(np.asarray(c, dtype=np.float64), 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def hexrgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def skin_tone(t):
    """sRGB skin for a tone 0 (fair) to 1 (dark)"""
    stops = [(0.0, "#e9c6ae"), (0.3, "#d6a587"), (0.55, "#b07b5a"), (0.8, "#7d5038"), (1.0, "#5a3726")]
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        if t <= b:
            f = (t - a) / (b - a)
            return hexrgb(ca) * (1 - f) + hexrgb(cb) * f
    return hexrgb(stops[-1][1])


# ---- images ----------------------------------------------------------------------------------------------------------
_img_cache = {}


def load_image(path, size):
    """rgba float32 (rows top down) of an image file resized to size x size"""
    key = (path, size)
    if key in _img_cache:
        return _img_cache[key]
    im = bpy.data.images.load(path, check_existing=False)
    im.colorspace_settings.name = "Non-Color"  # raw values: sRGB-encoded bytes as 0..1
    if im.size[0] != size or im.size[1] != size:
        im.scale(size, size)
    a = np.empty(size * size * 4, dtype=np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(size, size, 4)[::-1].copy()
    bpy.data.images.remove(im)
    _img_cache[key] = a
    return a


def box_blur(a, r):
    """separable box blur, radius r px, edges clamped (a: h x w [x c])"""
    if r < 1:
        return a
    out = a.astype(np.float64)
    for axis in (0, 1):
        pad = [(0, 0)] * out.ndim
        pad[axis] = (r + 1, r)
        p = np.pad(out, pad, mode="edge")
        c = np.cumsum(p, axis=axis)
        n = out.shape[axis]
        hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis)
        lo = np.take(c, np.arange(0, n), axis=axis)
        out = (hi - lo) / (2 * r + 1)
    return out


def raster_mask(size, tris_uv):
    """a size x size mask (rows top down) of the triangles given in uv (n x 3 x 2), grown 3 px"""
    m = np.zeros((size, size), dtype=bool)
    for tri in tris_uv:
        px = tri[:, 0] * size
        py = (1 - tri[:, 1]) * size
        x0, x1 = int(max(0, math.floor(px.min()) - 1)), int(min(size - 1, math.ceil(px.max()) + 1))
        y0, y1 = int(max(0, math.floor(py.min()) - 1)), int(min(size - 1, math.ceil(py.max()) + 1))
        if x1 < x0 or y1 < y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        (ax, bx, cx), (ay, by, cy) = px, py
        d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(d) < 1e-12:
            continue
        l1 = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / d
        l2 = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / d
        l3 = 1 - l1 - l2
        e = -0.02
        m[y0:y1 + 1, x0:x1 + 1] |= (l1 >= e) & (l2 >= e) & (l3 >= e)
    g = box_blur(m.astype(np.float32), 3) > 0.01
    return g


def lum(rgb):
    return rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722


def shade_from_normal(path, size):
    """the light a tangent-space normal map gives under a light from above and in front: 0.85 + 0.15 n.l"""
    n = load_image(path, size)[..., :3] * 2 - 1
    l = np.array([0.25, 0.45, 0.86])
    l = l / np.linalg.norm(l)
    return 0.85 + 0.15 * np.clip(n @ l, -1, 1)


class Atlas:
    """square power-of-two tiles in a quadtree over ATLAS x ATLAS"""

    def __init__(self):
        self.free = {ATLAS: [(0, 0)]}
        self.tiles = {}
        self.asks = {}
        self.img = np.zeros((ATLAS, ATLAS, 4), dtype=np.float32)
        self.img[..., :3] = 0.5 ** (1 / 2.2)
        self.img[..., 3] = 1

    def alloc(self, size):
        s = size
        while s <= ATLAS and not self.free.get(s):
            s *= 2
        if s > ATLAS:
            raise RuntimeError(f"atlas full: no {size} tile")
        x, y = self.free[s].pop(0)
        while s > size:
            s //= 2
            self.free.setdefault(s, [])
            self.free[s] = [(x + s, y), (x, y + s), (x + s, y + s)] + self.free[s]
        return x, y

    def tile(self, key, size, make):
        """the tile for key (made by make(size): h x w x 4, linear half-scale rgb and alpha): asked for now, packed
        and made by pack(), largest first (so the quadtree packs them without a gap)"""
        if key not in self.asks:
            self.asks[key] = (size, make)
        return key

    def pack(self):
        area = sum(s * s for s, _ in self.asks.values())
        log(f"atlas: {len(self.asks)} tiles, {area / ATLAS ** 2:.0%} of it")
        for key, (size, _) in sorted(self.asks.items(), key=lambda kv: -kv[1][0]):
            log(f"  {size} {[os.path.basename(k) if isinstance(k, str) else k for k in key]}")
        for key, (size, make) in sorted(self.asks.items(), key=lambda kv: -kv[1][0]):
            x, y = self.alloc(size)
            px = make(size)
            self.img[y:y + size, x:x + size, :3] = lin_to_srgb(np.clip(px[..., :3], 0, 1))
            self.img[y:y + size, x:x + size, 3] = px[..., 3]
            self.tiles[key] = (x, y, size)


ATL = Atlas()


def tex_of(o):
    """the diffuse (and normal, ao) image paths of a MakeHuman asset object's material"""
    found = {}
    for m in o.data.materials:
        if m and m.node_tree:
            for nd in m.node_tree.nodes:
                if nd.type == "TEX_IMAGE" and nd.image:
                    p = bpy.path.abspath(nd.image.filepath)
                    nm = os.path.basename(p).lower()
                    if "normal" in nm:
                        found["normal"] = p
                    elif "_ao" in nm:
                        found["ao"] = p
                    else:
                        found.setdefault("diffuse", p)
    return found


# ---- tiles -----------------------------------------------------------------------------------------------------------

def skin_tile(path):
    def make(size):
        a = load_image(path, size)
        rgb = srgb_to_lin(a[..., :3])
        med = np.median(rgb.reshape(-1, 3), axis=0)
        out = np.ones((size, size, 4), dtype=np.float32)
        out[..., :3] = 0.5 * rgb / med
        return out
    return ATL.tile(("skin", path), 2048, make)


def suit_tile(name, mode, top_uv, diffuse, ao, normal):
    def make(size):
        a = load_image(diffuse, size)
        rgb = srgb_to_lin(a[..., :3])
        out = np.ones((size, size, 4), dtype=np.float32)
        out[..., :3] = 0.5 * rgb
        if mode == "none":
            return out
        # a tinted garment: its light and shade only (ao times the normal map's relief), mean 1 over its pixels
        shade = np.ones((size, size))
        if ao:
            shade = shade * srgb_to_lin(load_image(ao, size)[..., 0]) ** 0.8
        if normal and mode != "top":
            # (not on a tinted top: MakeHuman's logo is embossed in its normal map)
            shade = shade * shade_from_normal(normal, size)
        # and the weave: the diffuse's fine luminance (radius 2 against radius 10), faint
        L = lum(rgb)
        weave = np.clip((box_blur(L, 1) + 1e-4) / (box_blur(L, 10) + 1e-4), 0.8, 1.2) ** 0.5
        topmask = raster_mask(size, top_uv)
        mask = topmask if mode == "top" else np.ones((size, size), dtype=bool)
        m = mask & (shade > 0.05)
        mean = float(shade[m].mean()) if m.any() else 1.0
        grey = np.clip(shade / mean * weave, 0, 2)
        # MakeHuman's logo and the trim (printed on the diffuse, embossed on the normal map): where the diffuse's
        # colour stands off its neighbourhood's, the grey is filled in from round it. Only over the upper garment's
        # faces, where the logo is: until November 6 a suit tinted whole ('all', male_casualsuit06, s-m40's chinos)
        # looked for it over the jeans too, whose fades and seams stand off their neighbourhood everywhere, so most of
        # the legs were "logo" and filled from the few pixels left, among them the inner legs' dark occlusion: jagged
        # dark-grey stains down both thighs and in the crotch at 3 m.
        srgb = a[..., :3]
        nb = box_blur(srgb, 18)
        off = np.abs(srgb - nb).max(-1)
        logo = (box_blur((off > 0.06).astype(np.float32), 5) > 0.02) & mask & topmask
        keep = (~logo & mask).astype(np.float64)
        r = 14
        for _ in range(3):
            fill = box_blur(grey * keep, r) / np.maximum(box_blur(keep, r), 1e-4)
            grey = np.where(logo, fill, grey)
            r *= 2
        out[..., :3] = np.where(mask[..., None], 0.5 * grey[..., None], out[..., :3])
        return out
    return ATL.tile(("suit", name, mode), 1024, make)


def keep_tile(kind, path, size):
    def make(s):
        a = load_image(path, s)
        out = np.ones((s, s, 4), dtype=np.float32)
        out[..., :3] = 0.5 * srgb_to_lin(a[..., :3])
        out[..., 3] = a[..., 3]
        return out
    return ATL.tile((kind, path), size, make)


def grey_tile(kind, path, size):
    """hair, brows, lashes: luminance over the opaque mean, with alpha"""
    def make(s):
        a = load_image(path, s)
        rgb = srgb_to_lin(a[..., :3])
        L = lum(rgb)
        al = a[..., 3]
        m = al > 0.5
        mean = float(L[m].mean()) if m.any() else float(L.mean())
        out = np.ones((s, s, 4), dtype=np.float32)
        g = np.clip(L / max(mean, 1e-4), 0, 3) ** (1.7 if kind == "hair" else 1.0)
        out[..., :3] = 0.5 * np.clip(g, 0, 2)[..., None]
        out[..., 3] = al
        return out
    return ATL.tile((kind, path), size, make)


def flat_tile():
    return ATL.tile(("flat",), 64, lambda s: np.dstack([np.full((s, s), 0.5)] * 3 + [np.ones((s, s))]).astype(np.float32))


def screen_tile():
    def make(s):
        # his cover, cropped to a phone's portrait (1 : 2.1), stretched to the square (the screen's uv squeezes it back)
        os.makedirs(OUT, exist_ok=True)
        tmp = os.path.join(OUT, "_cover-screen.png")
        if shutil.which("magick"):
            subprocess.run(["magick", COVER, "-gravity", "center", "-crop", "45%x100%+0+0", "+repage", "-resize", f"{s}x{s}!", tmp], check=True)
            a = load_image(tmp, s)
            os.remove(tmp)
        else:
            a = np.full((s, s, 4), 0.6, dtype=np.float32)
        out = np.ones((s, s, 4), dtype=np.float32)
        out[..., :3] = 0.5 * srgb_to_lin(a[..., :3])
        return out
    return ATL.tile(("screen",), 256, make)


def uv_into(tile, uv):
    x, y, s = tile
    u = (x + uv[:, 0] * s) / ATLAS
    v = 1 - (y + (1 - uv[:, 1]) * s) / ATLAS
    # (a half-texel inset at the tile's edge keeps a neighbour out of the filter)
    return np.stack([u, v], 1)


# ---- meshes ----------------------------------------------------------------------------------------------------------

def mesh_of(o, ratio=1.0, protect=None, hems=False, near=None):
    """o's evaluated mesh (its masks applied; the rig at rest), decimated to ratio (protect: vertex-group names whose
    weight keeps a vertex from the decimation; hems: the mesh's open edges kept too, so a garment's hems and cuffs stay
    the lines MakeHuman drew; near: (points n x 3 island frame, r): the vertices within r of any of them kept too),
    triangulated: (P n x 3 island frame, N, loops' uv m x 3 x 2, tris m x 3, weights
    {group: n})"""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    groups = [g.name for g in o.vertex_groups]
    if ratio < 0.999:
        t = bpy.data.objects.new("tmp.dec", me)
        bpy.context.collection.objects.link(t)
        for g in groups:
            t.vertex_groups.new(name=g)
        md = t.modifiers.new("dec", "DECIMATE")
        md.ratio = ratio
        md.use_collapse_triangulate = True
        if protect or hems or near is not None:
            vg = t.vertex_groups.new(name="__keep")
            idx = [groups.index(g) for g in (protect or ()) if g in groups]
            keep = np.zeros(len(me.vertices))
            for v in me.vertices:
                keep[v.index] = min(1.0, sum(gr.weight for gr in v.groups if gr.group in idx))
            if hems:
                # (November 6: the collapse took vertices off the open edges like any other. The body's open edges are
                # where MPFB masks it under the clothes, so at a cuff the arm's last ring collapsed into slivers that
                # stuck out through the sleeve, and a garment's own hems came out as zigzags; Jack's proxy saw a
                # woman's sleeves end ragged at 3 m.) Each open edge's two vertices and the ring next to them are kept.
                bm = bmesh.new()
                bm.from_mesh(me)
                rim = {v.index for e in bm.edges if e.is_boundary for v in e.verts}
                ring = {w.index for v in bm.verts if v.index in rim for e in v.link_edges for w in e.verts}
                bm.free()
                for i in ring:
                    keep[i] = 1.0
            if near is not None:
                Q, rr = near
                V = np.array([T(v.co) for v in me.vertices])
                for k in range(0, len(Q), 64):
                    d = np.linalg.norm(V[:, None, :] - Q[None, k:k + 64, :], axis=2).min(1)
                    keep[d < rr] = 1.0
            for i in np.nonzero(keep > 0)[0]:
                vg.add([int(i)], float(keep[i]), "REPLACE")
            md.vertex_group = "__keep"
            md.invert_vertex_group = True
            md.vertex_group_factor = 1.0
        d2 = bpy.context.evaluated_depsgraph_get()
        m2 = bpy.data.meshes.new_from_object(t.evaluated_get(d2), preserve_all_data_layers=True, depsgraph=d2)
        bpy.data.objects.remove(t, do_unlink=True)
        me = m2
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    me.calc_loop_triangles() if hasattr(me, "calc_loop_triangles") else None
    n = len(me.vertices)
    P = np.array([T(v.co) for v in me.vertices], dtype=np.float64)
    Nn = np.array([T(v.normal) for v in me.vertices], dtype=np.float64)
    uvl = me.uv_layers.active.data if me.uv_layers.active else None
    tris, uvs = [], []
    for p in me.polygons:
        tris.append(tuple(p.vertices))
        uvs.append([tuple(uvl[li].uv) for li in p.loop_indices] if uvl else [(0.5, 0.5)] * 3)
    W = {}
    for v in me.vertices:
        for g in v.groups:
            if g.group < len(groups) and g.weight > 1e-4:
                W.setdefault(groups[g.group], np.zeros(n))[v.index] = g.weight
    return P, Nn, np.array(uvs, dtype=np.float64).reshape(-1, 3, 2), np.array(tris, dtype=np.int64).reshape(-1, 3), W


class Piece:
    """triangles with per-corner uv (atlas), per-vertex tint (sRGB, roughness) and bone weights, split at uv seams"""

    def __init__(self):
        self.P, self.N, self.UV, self.C, self.J, self.WT, self.I, self.TL = [], [], [], [], [], [], [], []
        self.n = 0

    def add(self, P, Nn, uv, tris, joints, weights, tint, tile=None):
        """uv: m x 3 x 2 the source texture's uv per corner (atlas uv once packed: uvs()); joints/weights: n x 4;
        tint: n x 4 or 4"""
        tint = np.broadcast_to(np.asarray(tint, dtype=np.float64), (len(P), 4)) if np.ndim(tint) == 1 else tint
        key = {}
        for t in range(len(tris)):
            tri = []
            for c in range(3):
                vi = int(tris[t, c])
                u = uv[t, c]
                k = (vi, round(float(u[0]) * 65535), round(float(u[1]) * 65535), tile)
                j = key.get(k)
                if j is None:
                    j = self.n
                    key[k] = j
                    self.n += 1
                    self.P.append(P[vi]); self.N.append(Nn[vi]); self.UV.append(u); self.TL.append(tile)
                    self.C.append(tint[vi]); self.J.append(joints[vi]); self.WT.append(weights[vi])
                tri.append(j)
            self.I.append(tri)


def weights_of(W, n, bones):
    """each vertex's four strongest bones (indices into bones) and their weights, normalised"""
    names = [b for b in W if b in bones]
    if not names:
        J = np.zeros((n, 4), dtype=np.int64)
        J[:, 0] = bones.index("head")
        Wt = np.zeros((n, 4))
        Wt[:, 0] = 1
        return J, Wt
    M = np.stack([W[b] for b in names], 1)
    idx = np.argsort(-M, axis=1)[:, :4]
    w = np.take_along_axis(M, idx, 1)
    if w.shape[1] < 4:
        pad = 4 - w.shape[1]
        w = np.pad(w, ((0, 0), (0, pad)))
        idx = np.pad(idx, ((0, 0), (0, pad)))
    s = w.sum(1, keepdims=True)
    w = np.where(s > 1e-6, w / np.maximum(s, 1e-6), np.array([1, 0, 0, 0]))
    J = np.array([[bones.index(names[i]) for i in row] for row in idx])
    # a vertex with no weight at all rides the pelvis
    J[s[:, 0] <= 1e-6, 0] = bones.index("pelvis")
    return J, w


# ---- made here: sunglasses, a cap, the phone -------------------------------------------------------------------------

class Tris:
    def __init__(self):
        self.P, self.N, self.I = [], [], []

    def tri(self, a, b, c, out=None):
        a, b, c = map(np.asarray, (a, b, c))
        n = np.cross(b - a, c - a)
        ln = np.linalg.norm(n)
        if ln < 1e-12:
            return
        n = n / ln
        if out is not None and n @ np.asarray(out) < 0:
            b, c, n = c, b, -n
        i = len(self.P)
        self.P += [a, b, c]
        self.N += [n, n, n]
        self.I.append([i, i + 1, i + 2])

    def quad(self, a, b, c, d, out=None):
        self.tri(a, b, c, out)
        self.tri(a, c, d, out)


def smooth_normals(t, P0=None, crease=None):
    """vertex normals averaged over coincident points (for curved shells); crease (a cosine): only over the faces
    within that angle of a corner's own, so a fold keeps its edge"""
    P = np.array(t.P)
    N0 = np.array(t.N)
    N = N0.copy()
    key = {}
    for i, p in enumerate(P):
        key.setdefault(tuple(np.round(p, 5)), []).append(i)
    for ids in key.values():
        if crease is None:
            n = N0[ids].sum(0)
            N[ids] = n / (np.linalg.norm(n) + 1e-12)
            continue
        F = N0[ids]
        for k, i in enumerate(ids):
            n = F[F @ F[k] > crease].sum(0)
            N[i] = n / (np.linalg.norm(n) + 1e-12)
    return N


def sunglasses(eyeL, eyeR, head_fwd, ear_half, skin=None):
    """lenses and a frame before the eyes (island frame; eyeL at +x): two rounded lenses wrapping a little round the
    face, a rim round each, a bridge over the nose and the temples back to the ears; the lenses' normals smooth.
    (November 6, night: the lenses' centres were the eyes' own, 19 mm before them, so a lens's inner 8 mm and its rim
    were inside the nose's sides and the bridge, bowed 4 mm up into a '^' and only it clear of the skin, floated alone
    on the brow between two lenses that seemed to stop short of it: Jack's proxy, s-w35 and s-w22 at 1.2 m. A frame's
    centres are wider than the eyes' (a 50 mm lens and a 16-18 mm bridge): the lenses now sit 5 mm wider each, the
    bridge is a bar from rim to rim a third of the way up, arched a little up and forward, and the pair comes forward
    until every point of it near the nose is 2 mm clear of the skin (skin: the body's vertices at rest, island frame;
    at most 8 mm). PEOPLE_OLD=glasses as it was.)"""
    lens, frame = Tris(), Tris()
    up = np.array([0.0, 1.0, 0.0])
    f = head_fwd / np.linalg.norm(head_fwd)
    seg = 24
    old = "glasses" in OLD
    spread = 0.0 if old else 0.005
    inner_top = {}
    outer = {}
    for E, side in ((eyeL, 1), (eyeR, -1)):
        c = E + f * 0.019 + up * 0.003 + np.array([side * spread, 0.0, 0.0])
        w, h = 0.0245, 0.0185
        ring, rim = [], []
        for k in range(seg):
            a = 2 * math.pi * k / seg
            x, y = math.cos(a), math.sin(a)
            px = np.sign(x) * abs(x) ** 0.75 * w
            py = np.sign(y) * abs(y) ** 0.85 * h * (1.08 if y < 0 else 0.92)
            q = c + np.array([px, py, 0.0]) + f * (-0.007 * (px * side / w + 0.3) ** 2)
            ring.append(q)
            rim.append(q + (q - c) * 0.12)
        nl = len(lens.P)
        for k in range(seg):
            a, b = ring[k], ring[(k + 1) % seg]
            lens.tri(c, a, b, f)
            ra, rb = rim[k], rim[(k + 1) % seg]
            frame.quad(a, b, rb, ra, f)
            frame.quad(ra, rb, rb - f * 0.003, ra - f * 0.003, ra - c)
        # (a lens's normals: its forward, bent outward toward its rim, as a curved lens's)
        for i in range(nl, len(lens.P)):
            d = lens.P[i] - c
            n = f + d * 6.0
            lens.N[i] = n / np.linalg.norm(n)
        if old:
            inner_top[side] = c + np.array([-side * w * 0.95, h * 0.55, 0.0])
        else:
            # the rim's middle on the nose's side, 30 degrees above level
            k = round((math.pi - math.radians(30) if side == 1 else math.radians(30)) / (2 * math.pi) * seg) % seg
            inner_top[side] = (ring[k] + rim[k]) / 2
        outer[side] = c + np.array([side * w * 1.05, h * 0.35, 0.0])
    if old:
        # the bridge over the nose, a little bowed up
        a, b = inner_top[1], inner_top[-1]
        mid = (a + b) / 2 + up * 0.004 + f * 0.002
        for p0, p1 in ((a, mid), (mid, b)):
            frame.quad(p0 - up * 0.0018, p1 - up * 0.0018, p1 + up * 0.0018, p0 + up * 0.0018, f)
    else:
        # the bridge: a bar 2.4 mm tall and 2 mm deep along a curve from rim to rim, 1.5 mm up and 1.5 mm forward at
        # its middle
        a, b = inner_top[1], inner_top[-1]
        m = (a + b) / 2 + up * 0.003 + f * 0.003
        path = [(1 - u) ** 2 * a + 2 * (1 - u) * u * m + u ** 2 * b for u in np.linspace(0, 1, 9)]
        hh, dd = 0.0012, 0.002
        for p0, p1 in zip(path[:-1], path[1:]):
            frame.quad(p0 - up * hh, p1 - up * hh, p1 + up * hh, p0 + up * hh, f)
            frame.quad(p0 + up * hh, p1 + up * hh, p1 + up * hh - f * dd, p0 + up * hh - f * dd, up)
            frame.quad(p0 - up * hh, p1 - up * hh, p1 - up * hh - f * dd, p0 - up * hh - f * dd, -up)
            frame.quad(p0 - up * hh - f * dd, p1 - up * hh - f * dd, p1 + up * hh - f * dd, p0 + up * hh - f * dd, -f)
    hinge0 = {s_: outer[s_].copy() for s_ in (1, -1)}
    if not old and skin is not None:
        # forward until the pair clears the nose by 2 mm
        S = np.asarray(skin)
        mid = (eyeL + eyeR) / 2
        S = S[(np.abs(S[:, 0] - mid[0]) < 0.03) & (np.abs(S[:, 1] - mid[1]) < 0.035) & (S[:, 2] > mid[2] - 0.005)]
        need = 0.0
        for Q in (lens.P, frame.P):
            for q in Q:
                if abs(q[0] - mid[0]) > 0.02:
                    continue
                near = S[(np.abs(S[:, 0] - q[0]) < 0.0025) & (np.abs(S[:, 1] - q[1]) < 0.0025)]
                if len(near):
                    need = max(need, float(near[:, 2].max()) + 0.002 - float(q[2]))
        dz = min(need, 0.008)
        lens.P = [q + f * dz for q in lens.P]
        frame.P = [q + f * dz for q in frame.P]
        outer = {s_: outer[s_] + f * dz for s_ in (1, -1)}
        log(f"  glasses forward {dz * 1000:.1f} mm (needed {need * 1000:.1f})")
    # the temples, from the lenses' outer edges back over the ears
    for side in (1, -1):
        hinge = outer[side]
        ear = np.array([side * ear_half, hinge[1] - 0.004, hinge0[side][2] - 0.095])
        sv = np.array([side, 0.0, 0.0])
        frame.quad(hinge, ear, ear + up * 0.0035, hinge + up * 0.0035, sv)
    return lens, frame


def cap_mesh(centre, rx, ry, rz, fwd, peak_len):
    """a cap: a dome (ellipsoid's upper half from the brow line) and a peak forward, both sides"""
    t = Tris()
    f = fwd / np.linalg.norm(fwd)
    r = np.cross(np.array([0.0, 1, 0]), f)
    r /= np.linalg.norm(r)
    up = np.array([0.0, 1, 0])
    seg, rings = 24, 7
    def pt(i, j):
        a = 2 * math.pi * i / seg
        b = (j / rings) * (math.pi / 2)
        # the dome's rim dips at the back (a cap sits lower behind)
        dip = -0.025 * max(0.0, -math.sin(a)) * (1 - j / rings)
        return centre + r * (math.cos(a) * math.cos(b) * rx) + f * (math.sin(a) * math.cos(b) * rz) + up * (math.sin(b) * ry + dip)
    for j in range(rings):
        for i in range(seg):
            p00, p10, p01, p11 = pt(i, j), pt(i + 1, j), pt(i, j + 1), pt(i + 1, j + 1)
            out = (p00 + p11) / 2 - centre
            t.quad(p00, p10, p11, p01, out)
    # a band inside (so the dome reads from below as cloth, not a void); its top edge drawn in with the dome's curve
    # (until November 6's night it stood straight up and its top 2 mm out through the dome, a pale stripe round the cap)
    for i in range(seg):
        p0, p1 = pt(i, 0), pt(i + 1, 0)
        if "cap" in OLD:
            q0, q1 = p0 + up * 0.02, p1 + up * 0.02
        else:
            q0, q1 = (pt(i, 0) - centre) * 0.96 + centre + up * 0.02, (pt(i + 1, 0) - centre) * 0.96 + centre + up * 0.02
        t.quad(p0, p1, q1, q0, centre - (p0 + p1) / 2)
    # the peak
    base = centre + up * 0.004
    for i in range(12):
        a0 = -math.pi / 2 + math.pi * i / 12
        a1 = -math.pi / 2 + math.pi * (i + 1) / 12
        e0 = base + r * (math.sin(a0) * rx * 0.98) + f * (rz * 0.92 + math.cos(a0) * peak_len) - up * (0.018 * math.cos(a0))
        e1 = base + r * (math.sin(a1) * rx * 0.98) + f * (rz * 0.92 + math.cos(a1) * peak_len) - up * (0.018 * math.cos(a1))
        s0 = base + r * (math.sin(a0) * rx * 0.98) + f * (math.cos(a0) * rz * 0.92)
        s1 = base + r * (math.sin(a1) * rx * 0.98) + f * (math.cos(a1) * rz * 0.92)
        if "cap" in OLD:
            t.quad(s0, s1, e1, e0, up)
            t.quad(s0, e0, e1, s1, -up)
            continue
        # (November 6, night: the peak's top and underside were one surface twice, and the smoothing averaged their
        # normals to nothing, so from the front the peak read as a black band cut by tan slashes, Jack's proxy on
        # s-m60's cap at 1.2 m. Now the underside is 2.5 mm under the top with its front edge closed, and the smoothing
        # stops at a fold: cap_normals.)
        th = up * 0.0025
        t.quad(s0, s1, e1, e0, up)
        t.quad(s0 - th, e0 - th, e1 - th, s1 - th, -up)
        t.quad(e0, e1, e1 - th, e0 - th, e0 + e1 - s0 - s1)
    return t


def cap_normals(t):
    """the cap's normals: smooth over the dome, a fold at the peak's edges and the band's (PEOPLE_OLD=cap: smooth over
    every coincident point, as until November 6's night)"""
    return smooth_normals(t) if "cap" in OLD else smooth_normals(t, crease=0.5)


def phone_mesh():
    """a phone in its bone's frame (the screen +z, its long side along y): a rounded slab 71 x 147 x 8 mm, the screen
    inset, a camera bump on the back"""
    body, screen = Tris(), Tris()
    w, h, d, rc = 0.0355, 0.0735, 0.004, 0.009
    outline = []
    for cx, cy, a0 in ((w - rc, h - rc, 0), (-w + rc, h - rc, 90), (-w + rc, -h + rc, 180), (w - rc, -h + rc, 270)):
        for k in range(5):
            a = math.radians(a0 + 90 * k / 4)
            outline.append(np.array([cx + rc * math.cos(a), cy + rc * math.sin(a), 0.0]))
    n = len(outline)
    zf, zb = np.array([0, 0, d]), np.array([0, 0, -d])
    for k in range(n):
        a, b = outline[k], outline[(k + 1) % n]
        body.quad(a + zb, b + zb, b + zf, a + zf, (a + b) / 2)
        body.tri(zb, b + zb, a + zb, -zf)
        # the screen's bezel: the front face, a ring round the screen
        ia, ib = a * 0.93, b * 0.93
        body.quad(a + zf, b + zf, ib + zf, ia + zf, zf)
        screen.tri(zf * 1.02, ia + zf * 1.02, ib + zf * 1.02, zf)
    # the camera bump
    cb = np.array([-w + 0.017, h - 0.018, -d])
    for k in range(4):
        q = [np.array([0.012, 0.012, 0]), np.array([-0.012, 0.012, 0]), np.array([-0.012, -0.012, 0]), np.array([0.012, -0.012, 0])]
        a, b = q[k], q[(k + 1) % 4]
        body.quad(cb + a, cb + b, cb + b - np.array([0, 0, 0.0015]), cb + a - np.array([0, 0, 0.0015]), a + b)
    body.quad(cb + np.array([0.012, 0.012, -0.0015]), cb + np.array([-0.012, 0.012, -0.0015]), cb + np.array([-0.012, -0.012, -0.0015]), cb + np.array([0.012, -0.012, -0.0015]), -zf)
    return body, screen


# ---- one figure ------------------------------------------------------------------------------------------------------

def build_figure(name, F):
    import addon_utils
    addon_utils.enable("bl_ext.blender_org.mpfb", default_set=True, persistent=False)
    from bl_ext.blender_org.mpfb.services.humanservice import HumanService
    from bl_ext.blender_org.mpfb.services.targetservice import TargetService

    before = set(bpy.data.objects)
    md = TargetService.get_default_macro_info_dict()
    md.update(F["macro"])
    h = HumanService.create_human(macro_detail_dict=md)
    HumanService.add_builtin_rig(h, "game_engine")
    rig = h.parent
    rig.data.pose_position = "REST"
    suit, mode = F["suit"]
    parts = {"body": h}
    for key, rel, kind in (("suit", f"clothes/{suit}/{suit}.mhclo", "Clothes"), ("shoes", f"clothes/{F['shoes']}/{F['shoes']}.mhclo", "Clothes"),
                           ("hair", f"hair/{F['hair']}/{F['hair']}.mhclo", "Hair"), ("brows", f"eyebrows/{F['brows']}/{F['brows']}.mhclo", "Eyebrows"),
                           ("lashes", f"eyelashes/{F['lashes']}/{F['lashes']}.mhclo", "Eyelashes"), ("eyes", "eyes/high-poly/high-poly.mhclo", "Eyes")):
        parts[key] = HumanService.add_mhclo_asset(os.path.join(PACK, rel), h, asset_type=kind, subdiv_levels=0, material_type="MAKESKIN")
    bpy.context.view_layer.update()
    bones = [b.name for b in rig.data.bones] + ["phone"]
    Ma = rig.matrix_world
    heads = {b.name: np.array(T(Ma @ b.head_local)) for b in rig.data.bones}
    tails = {b.name: np.array(T(Ma @ b.tail_local)) for b in rig.data.bones}
    parent = [bones.index(b.parent.name) if b.parent else -1 for b in rig.data.bones] + [bones.index("hand_r")]
    # the soles on y = 0
    floor = min(float(mesh_of(h)[0][:, 1].min()), float(mesh_of(parts["shoes"])[0][:, 1].min()))
    for k in heads:
        heads[k][1] -= floor
        tails[k][1] -= floor
    heads["phone"] = heads["hand_r"].copy()

    sex = "f" if F["macro"]["gender"] < 0.5 else "m"
    skin_path = os.path.join(PACK, "skins", "young_caucasian_female" if sex == "f" else "young_caucasian_male")
    skin_file = [os.path.join(skin_path, f) for f in os.listdir(skin_path) if f.endswith(".png")][0]
    skinc = lin_to_srgb(srgb_to_lin(skin_tone(F["skin"])))
    hairc = hexrgb(F["hairc"])
    browc = lin_to_srgb(srgb_to_lin(hairc) * 0.55)
    white = np.array([1.0, 1.0, 1.0])

    # the eyes, for the glasses and the island's anchors (from the eyes' mesh at rest)
    Pe = mesh_of(parts["eyes"])[0]
    Pe[:, 1] -= floor
    eyeL = Pe[Pe[:, 0] > 0].mean(0)
    eyeR = Pe[Pe[:, 0] < 0].mean(0)
    eyeFront = float(Pe[:, 2].max())
    # the head's measures (the scalp: body vertices on the head bone above the brows)
    Pb, _, _, _, Wb = mesh_of(h)
    Pb[:, 1] -= floor
    hw = Wb.get("head", np.zeros(len(Pb)))
    sc = Pb[(hw > 0.9) & (Pb[:, 1] > eyeL[1] + 0.01)]
    Ph = mesh_of(parts["hair"])[0]
    Ph[:, 1] -= floor
    top_y = max(float(sc[:, 1].max()), float(Ph[Ph[:, 1] > eyeL[1]][:, 1].max()) if len(Ph) else 0)
    ear_half = float(np.abs(sc[:, 0]).max())

    # the cap's dome (an ellipsoid's upper half from the brow line, centre (0, cy, cz), radii rx, ry up, rz)
    capd = None
    if F.get("cap"):
        cy = eyeL[1] + 0.035
        cz = float(sc[:, 2].mean()) - 0.004
        rx = float(np.abs(sc[:, 0]).max()) + 0.012
        rz = (float(sc[:, 2].max()) - float(sc[:, 2].min())) / 2 + 0.012
        ry = top_y - cy + 0.012
        def scalp_out(cz, rx, ry, rz):
            # how far out of the dome the scalp's points above the rim reach (1: on it)
            sa = np.clip((sc[:, 2] - cz) / rz, -1, 1)
            over = sc[:, 1] > cy - 0.025 * np.maximum(0.0, -sa)
            Q = sc[over]
            if "capfit" in OLD:
                e = np.sqrt((Q[:, 0] / rx) ** 2 + (np.maximum(0.0, Q[:, 1] - cy) / ry) ** 2 + ((Q[:, 2] - cz) / rz) ** 2)
            else:
                e = dome_e(Q, (cy, cz, rx, ry, rz))[0]
            return float(e.max()) if len(e) else 0.0
        log(f"  cap: scalp out to {scalp_out(cz, rx, ry, rz):.3f} of the dome (cz {cz:.3f}, rx {rx:.3f}, ry {ry:.3f}, rz {rz:.3f})")
        if "capfit" not in OLD:
            # (the dome centred on the scalp's own depth, and grown until the scalp is 6 per cent inside it: until
            # November 6's night it sat on the scalp points' mean depth, toward the face, and the back of s-m60's head
            # stood through it, hidden only by his hair until his hair was drawn in under the cap)
            cz = (float(sc[:, 2].max()) + float(sc[:, 2].min())) / 2
            g = scalp_out(cz, rx, ry, rz) / 0.94
            if g > 1:
                rx, ry, rz = rx * g, ry * g, rz * g
            log(f"  cap fitted: scalp out to {scalp_out(cz, rx, ry, rz):.3f} (cz {cz:.3f}, grown {max(g, 1):.3f})")
        capd = (cy, cz, rx, ry, rz)

    # (November 6, night: with the face alone kept, the near level's collapse joined the neck's last kept ring to the
    # shoulders' 6 cm away in long flat triangles that cut across the trapezius's curve and stood out through s-m60's
    # shirt behind his collar, a skin-coloured hole there from his front right at 1.3 m: Jack's proxy. The body is
    # kept whole within EDGE_KEEP of the suit's open edges, the collar, the cuffs and the hems, where it meets the
    # cloth. PEOPLE_OLD=collar as it was.)
    suit_rim = None
    if "collar" not in OLD:
        Psu, _, _, Tsu, _ = mesh_of(parts["suit"])
        ec = {}
        for t in Tsu:
            for a_, b_ in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                k_ = (min(a_, b_), max(a_, b_))
                ec[k_] = ec.get(k_, 0) + 1
        rimv = sorted({v for e_, c_ in ec.items() if c_ == 1 for v in e_})
        suit_rim = (Psu[rimv], EDGE_KEEP)

    levels = {}
    tile_flat = flat_tile()
    tile_screen = screen_tile()
    for lv, keep in KEEP.items():
        pc = Piece()
        counts = {}
        for key, o in parts.items():
            r = keep[key]
            if r <= 0:
                continue
            P, Nn, uv, tris, W = mesh_of(o, r, protect=PROTECT if key == "body" and lv == "near" else None, hems=key in ("suit", "body", "shoes"),
                                         near=suit_rim if key == "body" and lv == "near" and suit_rim is not None else None)
            counts[key] = len(tris)
            P[:, 1] -= floor
            if key == "hair" and capd is not None and "capfit" not in OLD and F["hair"].startswith("short"):
                P = hair_under_cap(P, capd)
            J, Wt = weights_of(W, len(P), bones)
            tx = tex_of(o)
            rough = ROUGH[key]
            if key == "body":
                tile = skin_tile(skin_file)
                tint = np.r_[skinc, rough]
            elif key == "suit":
                # the upper garment's faces: their loose part's middle above the hips
                top_faces = top_faces_of(P, tris, heads)
                tile = suit_tile(suit, mode, uv[top_faces], tx["diffuse"], tx.get("ao"), tx.get("normal"))
                topc = hexrgb(F["top"]) if F.get("top") else white
                legc = hexrgb(F["legs"]) if F.get("legs") else white
                vt = np.zeros(len(P), dtype=bool)
                vt[np.unique(tris[top_faces])] = True
                cT = topc if mode in ("top", "all") else white
                cL = legc if mode == "all" else white
                tint = np.where(vt[:, None], np.r_[cT, rough], np.r_[cL, rough])
            elif key == "shoes":
                tile = keep_tile("shoes", tx["diffuse"], 256)
                tint = np.r_[white, rough]
            elif key == "hair":
                tile = grey_tile("hair", tx["diffuse"], HAIR_TILE.get(F["hair"], 512))
                tint = np.r_[hairc, rough]
            elif key == "brows":
                tile = grey_tile("brows", tx["diffuse"], 128)
                tint = np.r_[browc, rough]
            elif key == "lashes":
                tile = grey_tile("lashes", tx["diffuse"], 128)
                tint = np.r_[lin_to_srgb(srgb_to_lin(hairc) * 0.3), rough]
            elif key == "eyes":
                iris = os.path.join(PACK, "eyes", "materials", f"{F['eyes']}_eye.png")
                tile = keep_tile("eyes", iris, 128)
                tint = np.r_[white, rough]
            pc.add(P, Nn, uv, tris, J, Wt, tint, tile)
        # what is made here
        if keep["extra"] > 0:
            fwd = np.array([0.0, 0.0, 1.0])
            flatuv = lambda n: np.full((n, 3, 2), 0.5)
            hb = bones.index("head")
            def put(t, tint, bone, uvs=None, smooth=False):
                P = np.array(t.P)
                Nn = (smooth(t) if callable(smooth) else smooth_normals(t)) if smooth else np.array(t.N)
                tris = np.array(t.I)
                J = np.zeros((len(P), 4), dtype=np.int64)
                J[:, 0] = bone
                Wt = np.zeros((len(P), 4))
                Wt[:, 0] = 1
                pc.add(P, Nn, flatuv(len(tris)) if uvs is None else uvs, tris, J, Wt, tint, tile_flat if uvs is None else tile_screen)
            if F.get("glasses") and lv != "low":
                lens, frame = sunglasses(eyeL, eyeR, fwd, ear_half + 0.004, skin=Pb)
                put(lens, np.r_[hexrgb("#141a1c"), 0.05], hb)
                put(frame, np.r_[hexrgb("#151515"), 0.35], hb)
            if F.get("cap"):
                cy, cz, rx, ry, rz = capd
                put(cap_mesh(np.array([0.0, cy, cz]), rx, ry, rz, fwd, 0.075), np.r_[hexrgb(F["cap"]), 0.85], hb, smooth=cap_normals)
            if lv == "near" or lv == "mid":
                body, screen = phone_mesh()
                ph = bones.index("phone")
                for t in (body, screen):
                    t.P = [p + heads["phone"] for p in t.P]
                put(body, np.r_[hexrgb("#1a1b1e"), 0.3], ph)
                # the screen: its uv over the screen tile (x across, y up), tint alpha 0 (lit)
                Ps = np.array(screen.P) - heads["phone"]
                uvs = np.stack([(Ps[:, 0] / 0.033 + 1) / 2, (Ps[:, 1] / 0.068 + 1) / 2], 1).clip(0, 1)
                uvs = uvs[np.array(screen.I).reshape(-1)].reshape(-1, 3, 2)
                put(screen, np.r_[white, 0.0], ph, uvs=uvs)
        levels[lv] = pc
        log(f"{name} {lv}: {len(pc.I)} triangles, {pc.n} vertices; {counts}")

    anchors = {
        "eyeL": eyeL.round(4).tolist(), "eyeR": eyeR.round(4).tolist(), "eyeFront": round(eyeFront, 4),
        "top": round(top_y, 4), "earHalf": round(ear_half, 4),
        "tails": {k: tails[k].round(4).tolist() for k in ("hand_l", "hand_r", "foot_l", "foot_r", "ball_l", "ball_r", "head", "middle_03_l", "middle_03_r")},
    }
    out = dict(name=name, sex=sex, bones=[[b, parent[i], *heads[b].round(5).tolist()] for i, b in enumerate(bones)], anchors=anchors, levels=levels)
    for o in list(bpy.data.objects):
        if o not in before:
            bpy.data.objects.remove(o, do_unlink=True)
    return out


def dome_e(P, capd, dip_back=0.025):
    """each point's place against a cap's dome as cap_mesh draws it (1: on it), and the dome's sag there: the rim dips
    dip_back at the back and the dip fades to nothing at the crown, so the dome's back is lower than the ellipsoid's
    by up to that much. (November 6, night: hair and scalp measured against the bare ellipsoid were drawn to 0.95 of
    it where the sagging dome is 0.92, and s-m60's hair showed through his cap's crown at the back, both screens.)"""
    cy, cz, rx, ry, rz = capd
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    h = np.hypot(x / rx, (z - cz) / rz)
    back = np.maximum(0.0, -((z - cz) / rz) / np.maximum(h, 1e-9))
    dip = -dip_back * back
    for _ in range(6):
        b = np.arctan2(np.maximum(0.0, y - dip - cy) / ry, h)
        dip = -dip_back * back * (1 - b / (math.pi / 2))
    return np.hypot(h, np.maximum(0.0, y - dip - cy) / ry), dip


def hair_under_cap(P, capd, inside=0.95, fade=0.015):
    """short hair kept inside a cap's dome: a strand's point above the cap's rim and out past `inside` of the dome is
    drawn in toward its centre to `inside`, and less so over the `fade` metres under the rim, so the hair under the
    rim still shows. (November 6, night: the dome is the scalp's size and 12 mm more, and s-m60's short grey hair
    stood through its crown and its back from the side at 1.2 m: Jack's proxy. Short hair only; a ponytail keeps its
    shape. PEOPLE_OLD=capfit as it was.)"""
    cy, cz, rx, ry, rz = capd
    P = P.copy()
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    # the rim's height round the head: it dips 25 mm at the back (cap_mesh)
    sa = np.clip((z - cz) / rz, -1, 1)
    rim = cy - 0.025 * np.maximum(0.0, -sa)
    # measured against the dome as drawn, its back sagging with the rim's dip (dome_e)
    e, dip = dome_e(P, capd)
    Y = y - dip
    t = np.clip((y - (rim - fade)) / fade, 0, 1)
    k = np.where(e > inside, inside / np.maximum(e, 1e-9), 1.0)
    k = 1 + (k - 1) * t
    P[:, 0] = x * k
    P[:, 1] = np.where(Y > cy, cy + (Y - cy) * k + dip, y)
    P[:, 2] = cz + (z - cz) * k
    log(f"  hair under the cap: {int(((k < 0.999)).sum())} of {len(P)} points drawn in")
    return P


def top_faces_of(P, tris, heads):
    """the suit's upper garment: faces of loose parts whose middle is above the hips' joints (the jeans and shorts
    below); a part that spans both (a long coat) is split at the hips"""
    n = len(P)
    parent = np.arange(n)
    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    for a, b, c in tris:
        for x, y in ((a, b), (b, c)):
            rx, ry = find(x), find(y)
            if rx != ry:
                parent[rx] = ry
    roots = np.array([find(i) for i in range(n)])
    hip = (heads["thigh_l"][1] + heads["thigh_r"][1]) / 2
    top = np.zeros(len(tris), dtype=bool)
    fc = P[tris].mean(1)
    froot = roots[tris[:, 0]]
    for r in np.unique(froot):
        sel = froot == r
        ys = fc[sel, 1]
        # a shirt is its own loose part, over the trousers' waistband and reaching up the chest: the top whole. (Until
        # November 6 a part reaching under hip - 0.02 was cut at hip + 0.04, and s-m40's shirt reaches hip - 0.025: its
        # last 6 cm took the trousers' colour and, sharing vertices with the rest, faded navy into khaki over his
        # waist.) The trousers, shorts and a belt stay under hip + 0.2; only a part that also reaches down the thighs
        # (a long coat) is cut.
        if ys.max() > hip + 0.2 and ys.min() > hip - 0.2:
            top[sel] = True
        elif ys.max() > hip + 0.25 and np.median(ys) > hip + 0.05:
            top[sel] = fc[sel, 1] > hip + 0.04
        log(f"  suit part {int(sel.sum())} faces, y {ys.min() - hip:+.3f} to {ys.max() - hip:+.3f} m from the hips: {'top' if top[sel].all() else 'cut' if top[sel].any() else 'legs'}")
    return np.nonzero(top)[0]


# ---- the file --------------------------------------------------------------------------------------------------------

def write(figs, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    ATL.pack()
    blob = bytearray()
    head = {"format": "AUP1", "qpos": QPOS, "atlas": {"file": "atlas.webp", "size": ATLAS}, "figures": []}

    def put(a):
        while len(blob) % 4:
            blob.append(0)
        off = len(blob)
        blob.extend(a.tobytes())
        return off

    for f in figs:
        e = {"name": f["name"], "sex": f["sex"], "bones": f["bones"], "anchors": f["anchors"], "levels": {}}
        for lv, pc in f["levels"].items():
            P = np.array(pc.P)
            Nn = np.array(pc.N)
            Nn = Nn / (np.linalg.norm(Nn, axis=1, keepdims=True) + 1e-12)
            raw = np.array(pc.UV)
            UV = np.zeros_like(raw)
            for tk in set(pc.TL):
                sel = np.array([t == tk for t in pc.TL])
                UV[sel] = uv_into(ATL.tiles[tk], raw[sel])
            UV = np.clip(UV, 0, 1)
            C = np.clip(np.array(pc.C), 0, 1)
            J = np.array(pc.J)
            Wt = np.array(pc.WT)
            I = np.array(pc.I, dtype=np.int64).reshape(-1)
            w8 = np.round(Wt * 255).astype(np.int64)
            w8[:, 0] += 255 - w8.sum(1)
            pos = np.zeros((len(P), 4), dtype=np.int16)
            pos[:, :3] = np.round(P * QPOS).astype(np.int16)
            nor = np.zeros((len(P), 4), dtype=np.int8)
            nor[:, :3] = np.round(Nn * 127).astype(np.int8)
            idx = I.astype(np.uint16 if len(P) < 65536 else np.uint32)
            e["levels"][lv] = {
                "vertices": int(len(P)), "indices": int(len(I)), "index32": bool(len(P) >= 65536),
                "pos": put(pos), "nor": put(nor), "uv": put(np.round(UV * 65535).astype(np.uint16)),
                "tint": put(np.round(C * 255).astype(np.uint8)), "joints": put(J.astype(np.uint8)),
                "weights": put(np.clip(w8, 0, 255).astype(np.uint8)), "index": put(idx),
            }
        head["figures"].append(e)
    hb = json.dumps(head, separators=(",", ":")).encode()
    hb += b" " * ((4 - len(hb) % 4) % 4)
    import gzip
    with open(os.path.join(out_dir, "figures.bin"), "wb") as fh:
        # (gzipped: the island inflates it with DecompressionStream)
        fh.write(gzip.compress(b"AUP1" + struct.pack("<I", len(hb)) + hb + bytes(blob), compresslevel=9, mtime=0))
    # the atlas
    img = bpy.data.images.new("atlas", ATLAS, ATLAS, alpha=True)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(ATL.img[::-1].astype(np.float32).reshape(-1))
    png = os.path.join(out_dir, "atlas.png")
    img.filepath_raw = png
    img.file_format = "PNG"
    img.save()
    if shutil.which("magick"):
        subprocess.run(["magick", png, "-quality", "92", "-define", "webp:alpha-quality=100", os.path.join(out_dir, "atlas.webp")], check=True)
        os.remove(png)
    gi = os.path.join(out_dir, ".gitignore")
    if not os.path.exists(gi):
        with open(gi, "w") as fh:
            fh.write("# made by pipeline/australia_people.py (its docstring); not in git\nfigures.bin\natlas.webp\natlas.png\n")
    log(f"wrote {out_dir}/figures.bin ({os.path.getsize(os.path.join(out_dir, 'figures.bin')) // 1024} KB) and the atlas")


def main():
    figs = []
    for name, F in FIGS.items():
        if ONLY and name not in ONLY:
            continue
        figs.append(build_figure(name, F))
    write(figs, OUT)


main()
