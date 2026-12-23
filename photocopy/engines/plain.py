"""For programs that do not read the colours a glTF holds at its corners: the same place with every colour in a picture.

Painted things (people, cars, flowers) get a chart of colours, and each triangle points at its own. Pictures that were tinted
at the corners (far trees, no two alike) are shared out among a few materials of different tints.
"""

from __future__ import annotations

import copy
import io

import numpy as np
from PIL import Image

SIZE = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}
WIDE = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
TINTS = 6


def read(g, i: int) -> np.ndarray:
    a = g.doc["accessors"][i]
    v = np.frombuffer(g.parts[a["bufferView"]], SIZE[a["componentType"]], a["count"] * WIDE[a["type"]]).reshape(a["count"], -1)
    return v.astype(np.float32) / np.iinfo(v.dtype).max if a.get("normalized") else v


def _seen(c):
    return np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)


def _chart(g) -> int:
    """Every colour there is, 32 reds by 64 greens by 32 blues."""
    r, k, b = np.meshgrid(np.arange(32), np.arange(64), np.arange(32), indexing="ij")
    im = np.stack([r * 255 / 31, k * 255 / 63, b * 255 / 31], -1).reshape(256, 256, 3)
    b = io.BytesIO()
    Image.fromarray(np.rint(im).astype(np.uint8)).save(b, "PNG")
    return g.texture(b.getvalue(), "Colours")


def uncolour(g):
    chart, made = None, {}
    for mesh in g.doc["meshes"]:
        new = []
        for p in mesh["primitives"]:
            a = p["attributes"]
            if "COLOR_0" not in a:
                new.append(p)
                continue
            m = g.doc["materials"][p["material"]]
            f = m["pbrMetallicRoughness"]
            tri = read(g, p["indices"]).reshape(-1, 3).astype(np.int64)
            c = (read(g, a["COLOR_0"])[:, :3] * np.float32(f["baseColorFactor"][:3]))[tri].mean(1)
            rest = {k: v for k, v in a.items() if k != "COLOR_0"}
            if "baseColorTexture" not in f:
                if chart is None:
                    chart = _chart(g)
                k = (p["material"], "chart")
                if k not in made:
                    q = copy.deepcopy(m)
                    q["pbrMetallicRoughness"] |= dict(baseColorFactor=[1, 1, 1, 1], baseColorTexture=dict(index=chart))
                    g.doc["materials"].append(q)
                    made[k] = len(g.doc["materials"]) - 1
                s = np.clip(_seen(c), 0, 1)
                at = np.rint(s[:, 0] * 31) * 2048 + np.rint(s[:, 1] * 63) * 32 + np.rint(s[:, 2] * 31)
                both, i = np.unique(tri.ravel() * 65536 + np.repeat(at.astype(np.int64), 3), return_inverse=True)
                corner, hue = both // 65536, both % 65536
                kept = {q: read(g, v)[corner] for q, v in rest.items() if q != "TEXCOORD_0"}
                uv = np.column_stack([hue % 256 + .5, hue // 256 + .5]).astype(np.float32) / 256
                new.append(g.primitive(i.reshape(-1, 3), made[k], **kept, TEXCOORD_0=uv))
                continue
            shade = _seen(np.maximum(c, 0)) @ np.array([.3, .59, .11])
            step = np.unique(np.quantile(shade, np.linspace(0, 1, TINTS + 1)[1:-1]))
            group = np.digitize(shade, step)
            for k in np.unique(group):
                q = copy.deepcopy(m)
                q["name"] += f" {k + 1}"
                q["pbrMetallicRoughness"]["baseColorFactor"] = [*np.clip(c[group == k].mean(0), 0, 1).round(4).tolist(), 1]
                key = (p["material"], *q["pbrMetallicRoughness"]["baseColorFactor"])
                if key not in made:
                    g.doc["materials"].append(q)
                    made[key] = len(g.doc["materials"]) - 1
                use, i = np.unique(tri[group == k], return_inverse=True)
                new.append(g.primitive(i.reshape(-1, 3), made[key], **{q: read(g, v)[use] for q, v in rest.items()}))
        mesh["primitives"] = new
    return tidy(g)


def tidy(g):
    """Leaves out what nothing points at any more."""
    d = g.doc
    mats = sorted({p["material"] for m in d["meshes"] for p in m["primitives"]})
    turn = {o: n for n, o in enumerate(mats)}
    d["materials"] = [d["materials"][i] for i in mats]
    accs = sorted({v for m in d["meshes"] for p in m["primitives"] for v in (*p["attributes"].values(), p["indices"])})
    at = {o: n for n, o in enumerate(accs)}
    d["accessors"] = [d["accessors"][i] for i in accs]
    for m in d["meshes"]:
        for p in m["primitives"]:
            p["material"], p["indices"] = turn[p["material"]], at[p["indices"]]
            p["attributes"] = {k: at[v] for k, v in p["attributes"].items()}
    lights = [n["extras"]["light"] for n in d["nodes"] if "light" in n.get("extras", {})]
    for m in d["materials"]:
        m.pop("extras", None)  # stone for close by, which only open_in_blender.py knows to lay
    views = sorted({a["bufferView"] for a in d["accessors"]} | {i["bufferView"] for i in d["images"]} | {l["sky"] for l in lights})
    to, old, parts, g.parts, g.size = {o: n for n, o in enumerate(views)}, d["bufferViews"], g.parts, [], 0
    d["bufferViews"] = []
    for i in views:
        d["bufferViews"].append(old[i] | dict(byteOffset=g.size))
        g.parts.append(parts[i])
        g.size += len(parts[i])
    for a in d["accessors"] + d["images"]:
        a["bufferView"] = to[a["bufferView"]]
    for l in lights:
        l["sky"] = to[l["sky"]]
    return g
