"""A place as USD, the format that film and effects programs hand each other: Houdini, Maya, Omniverse, Cinema 4D, and Apple's
devices. One .usdz with everything in it, or a folder with a .usdc and its pictures. Needs `pip install usd-core`.
"""

from __future__ import annotations

import math
import re
import shutil
import struct
import tempfile
from pathlib import Path

import numpy as np

from .plain import read, uncolour


def _name(s: str, used: set) -> str:
    n = re.sub(r"\W+", "_", s, flags=re.ASCII).strip("_") or "Thing"
    n = n if not n[0].isdigit() else "_" + n
    k, i = n, 2
    while k in used:
        k, i = f"{n}_{i}", i + 1
    used.add(k)
    return k


def _exr(im: np.ndarray) -> bytes:
    """An OpenEXR picture in half floats, not squeezed: a .usdz takes no other kind that holds a sky's light. `im`: rows from the top, RGB."""
    h, w = im.shape[:2]

    def text(s):
        return s.encode() + b"\0"

    def said(name, kind, raw):
        return text(name) + text(kind) + struct.pack("<i", len(raw)) + raw
    box = struct.pack("<4i", 0, 0, w - 1, h - 1)
    channels = b"".join(text(c) + struct.pack("<iB3xii", 1, 0, 1, 1) for c in "BGR") + b"\0"
    head = struct.pack("<ii", 20000630, 2) + said("channels", "chlist", channels) + said("compression", "compression", b"\0") + said("dataWindow", "box2i", box) + said("displayWindow", "box2i", box)
    head += said("lineOrder", "lineOrder", b"\0") + said("pixelAspectRatio", "float", struct.pack("<f", 1)) + said("screenWindowCenter", "v2f", struct.pack("<ff", 0, 0)) + said("screenWindowWidth", "float", struct.pack("<f", 1)) + b"\0"
    row, start = w * 6, len(head) + 8 * h
    lines = np.minimum(im[..., ::-1], 65000).astype("<f2").transpose(0, 2, 1)
    return head + b"".join(struct.pack("<Q", start + y * (row + 8)) for y in range(h)) + b"".join(struct.pack("<ii", y, row) + lines[y].tobytes() for y in range(h))


def needed():
    try:
        import pxr  # noqa: F401
    except ImportError as e:
        raise RuntimeError("USD needs one more package: pip install usd-core") from e


def write(g, out: Path) -> Path:
    needed()
    import cv2
    from pxr import Gf, Kind, Sdf, Usd, UsdGeom, UsdLux, UsdShade, UsdUtils, Vt
    out, d = Path(out), uncolour(g).doc
    whole = out.suffix == ".usdz"
    home = Path(tempfile.mkdtemp()) if whole else out
    (home / "textures").mkdir(parents=True, exist_ok=True)
    file = home / "place.usdc"
    file.unlink(missing_ok=True)
    stage = Usd.Stage.CreateNew(str(file))
    UsdGeom.SetStageUpAxis(stage, UsdGeom.Tokens.y)
    UsdGeom.SetStageMetersPerUnit(stage, 1)
    V3, V2 = (lambda a: Vt.Vec3fArray.FromNumpy(np.ascontiguousarray(a, np.float32))), (lambda a: Vt.Vec2fArray.FromNumpy(np.ascontiguousarray(a, np.float32)))

    pictures = []
    for i, im in enumerate(d["images"]):
        v = d["bufferViews"][im["bufferView"]]
        f = f"textures/{_name(im['name'], set())}_{i}{'.png' if 'png' in im['mimeType'] else '.jpg'}"
        (home / f).write_bytes(g.parts[im["bufferView"]][: v["byteLength"]])
        pictures.append("./" + f)

    top = UsdGeom.Xform.Define(stage, "/Place")
    stage.SetDefaultPrim(top.GetPrim())
    Usd.ModelAPI(top.GetPrim()).SetKind(Kind.Tokens.assembly)
    if d["asset"].get("copyright"):
        top.GetPrim().SetMetadata("comment", d["asset"]["copyright"])

    # ---- what things are made of
    UsdGeom.Scope.Define(stage, "/Place/Materials")
    used, stuff = set(), []
    for m in d["materials"]:
        path = f"/Place/Materials/{_name(m['name'], used)}"
        mat, p = UsdShade.Material.Define(stage, path), m["pbrMetallicRoughness"]
        s = UsdShade.Shader.Define(stage, path + "/Surface")
        s.CreateIdAttr("UsdPreviewSurface")
        mat.CreateSurfaceOutput().ConnectToSource(s.ConnectableAPI(), "surface")
        st = UsdShade.Shader.Define(stage, path + "/Places")
        st.CreateIdAttr("UsdPrimvarReader_float2")
        st.CreateInput("varname", Sdf.ValueTypeNames.String).Set("st")
        st.CreateOutput("result", Sdf.ValueTypeNames.Float2)

        def picture(index: int, name: str, light: bool, scale=None, bias=None):
            t = d["textures"][index]
            q = UsdShade.Shader.Define(stage, f"{path}/{name}")
            q.CreateIdAttr("UsdUVTexture")
            q.CreateInput("file", Sdf.ValueTypeNames.Asset).Set(pictures[t["source"]])
            q.CreateInput("st", Sdf.ValueTypeNames.Float2).ConnectToSource(st.ConnectableAPI(), "result")
            how = d["samplers"][t.get("sampler", 0)]
            for k, w in (("wrapS", "wrapS"), ("wrapT", "wrapT")):
                q.CreateInput(k, Sdf.ValueTypeNames.Token).Set({33071: "clamp", 10497: "repeat", 33648: "mirror"}[how[w]])
            q.CreateInput("sourceColorSpace", Sdf.ValueTypeNames.Token).Set("sRGB" if light else "raw")
            if scale:
                q.CreateInput("scale", Sdf.ValueTypeNames.Float4).Set(Gf.Vec4f(*scale))
            if bias:
                q.CreateInput("bias", Sdf.ValueTypeNames.Float4).Set(Gf.Vec4f(*bias))
            for o, kind in (("rgb", "Float3"), ("r", "Float"), ("g", "Float"), ("b", "Float"), ("a", "Float")):
                q.CreateOutput(o, getattr(Sdf.ValueTypeNames, kind))
            return q.ConnectableAPI()
        colour, glows = p.get("baseColorFactor", [1, 1, 1, 1]), "KHR_materials_unlit" in m.get("extensions", {})
        into = s.CreateInput("emissiveColor" if glows else "diffuseColor", Sdf.ValueTypeNames.Color3f)
        if glows:
            s.CreateInput("diffuseColor", Sdf.ValueTypeNames.Color3f).Set(Gf.Vec3f(0))
        if "baseColorTexture" in p:
            q = picture(p["baseColorTexture"]["index"], "Colour", True, scale=colour if colour != [1, 1, 1, 1] else None)
            into.ConnectToSource(q, "rgb")
            if m.get("alphaMode") == "MASK":
                s.CreateInput("opacity", Sdf.ValueTypeNames.Float).ConnectToSource(q, "a")
                s.CreateInput("opacityThreshold", Sdf.ValueTypeNames.Float).Set(m["alphaCutoff"])
        else:
            into.Set(Gf.Vec3f(*colour[:3]))
        if "metallicRoughnessTexture" in p:
            q = picture(p["metallicRoughnessTexture"]["index"], "Shine", False)
            s.CreateInput("roughness", Sdf.ValueTypeNames.Float).ConnectToSource(q, "g")
            s.CreateInput("metallic", Sdf.ValueTypeNames.Float).ConnectToSource(q, "b")
        else:
            s.CreateInput("roughness", Sdf.ValueTypeNames.Float).Set(p.get("roughnessFactor", 1))
            s.CreateInput("metallic", Sdf.ValueTypeNames.Float).Set(p.get("metallicFactor", 1))
        if "normalTexture" in m:
            s.CreateInput("normal", Sdf.ValueTypeNames.Normal3f).ConnectToSource(picture(m["normalTexture"]["index"], "Relief", False, (2, 2, 2, 1), (-1, -1, -1, 0)), "rgb")
        if "emissiveTexture" in m:
            s.CreateInput("emissiveColor", Sdf.ValueTypeNames.Color3f).ConnectToSource(picture(m["emissiveTexture"]["index"], "Lights", True), "rgb")
        elif max(m.get("emissiveFactor", [0])) > 0:
            s.CreateInput("emissiveColor", Sdf.ValueTypeNames.Color3f).Set(Gf.Vec3f(*m["emissiveFactor"]))
        stuff.append(mat)

    # ---- shapes. One that stands in many places is written once, and the places point at it
    count = np.bincount([n["mesh"] for n in d["nodes"] if "mesh" in n], minlength=len(d["meshes"]))
    names = [_name(m["name"], used) for m in d["meshes"]]

    def shape(path: str, mesh: dict):
        inner: set = set()
        for p in mesh["primitives"]:
            q = UsdGeom.Mesh.Define(stage, f"{path}/{_name(d['materials'][p['material']]['name'], inner)}")
            a, tri = p["attributes"], read(g, p["indices"]).reshape(-1, 3).astype(np.int32)
            tri = tri[(tri != np.roll(tri, 1, 1)).all(1)].ravel()  # a triangle with two corners in one is an error in USD
            P = read(g, a["POSITION"])
            q.CreatePointsAttr(V3(P))
            q.CreateExtentAttr(V3(np.stack([P.min(0), P.max(0)])))
            q.CreateFaceVertexIndicesAttr(Vt.IntArray.FromNumpy(tri))
            q.CreateFaceVertexCountsAttr(Vt.IntArray.FromNumpy(np.full(len(tri) // 3, 3, np.int32)))
            q.CreateSubdivisionSchemeAttr("none")
            q.CreateDoubleSidedAttr(bool(d["materials"][p["material"]].get("doubleSided")))
            if "NORMAL" in a:
                q.CreateNormalsAttr(V3(read(g, a["NORMAL"])))
                q.SetNormalsInterpolation("vertex")
            if "TEXCOORD_0" in a:
                uv = read(g, a["TEXCOORD_0"])
                UsdGeom.PrimvarsAPI(q).CreatePrimvar("st", Sdf.ValueTypeNames.TexCoord2fArray, "vertex").Set(V2(np.column_stack([uv[:, 0], 1 - uv[:, 1]])))
            UsdShade.MaterialBindingAPI.Apply(q.GetPrim()).Bind(stuff[p["material"]])
    stage.CreateClassPrim("/Place/Shapes")
    for i in np.nonzero(count > 1)[0]:
        UsdGeom.Xform.Define(stage, f"/Place/Shapes/{names[i]}")
        shape(f"/Place/Shapes/{names[i]}", d["meshes"][i])

    def stand(i: int, under: str, seen: set):
        n = d["nodes"][i]
        path = f"{under}/{_name(n['name'], seen)}"
        if "camera" in n:
            x = UsdGeom.Camera.Define(stage, path)
            c, e = d["cameras"][n["camera"]]["perspective"], n.get("extras", {})
            w, h = e.get("width", 3), e.get("height", 2)
            high, wide = 24.0, 24.0 * w / h
            x.CreateVerticalApertureAttr(high)
            x.CreateHorizontalApertureAttr(wide)
            x.CreateFocalLengthAttr(high / 2 / math.tan(c["yfov"] / 2))
            x.CreateClippingRangeAttr(Gf.Vec2f(.1, 200000))
            if e.get("shift"):
                x.CreateHorizontalApertureOffsetAttr(-e["shift"][0] * wide)
                x.CreateVerticalApertureOffsetAttr(e["shift"][1] * high)
        elif "KHR_lights_punctual" in n.get("extensions", {}):
            return
        else:
            x = UsdGeom.Xform.Define(stage, path)
        if "translation" in n:
            x.AddTranslateOp().Set(Gf.Vec3d(*n["translation"]))
        if "rotation" in n:
            a, b, c, w = n["rotation"]
            x.AddOrientOp().Set(Gf.Quatf(w, a, b, c).GetNormalized())
        if "scale" in n:
            x.AddScaleOp().Set(Gf.Vec3f(*n["scale"]))
        if "mesh" in n:
            if count[n["mesh"]] > 1:
                x.GetPrim().GetReferences().AddInternalReference(f"/Place/Shapes/{names[n['mesh']]}")
                x.GetPrim().SetInstanceable(True)
            else:
                shape(path, d["meshes"][n["mesh"]])
        if n["name"].startswith("Photo card"):
            UsdGeom.Imageable(x.GetPrim()).MakeInvisible()
        inner: set = set()
        for k in n.get("children", []):
            stand(k, path, inner)
    seen = {"Materials", "Shapes", "Sky", "Sun"}
    for i in d["scenes"][0]["nodes"]:
        stand(i, "/Place", seen)

    # ---- the hour's light, with the picture's exposure in it
    light = next((n["extras"]["light"] for n in d["nodes"] if "light" in n.get("extras", {})), None)
    if light:
        v = d["bufferViews"][light["sky"]]
        (home / "textures/sky.exr").write_bytes(_exr(cv2.imdecode(np.frombuffer(g.parts[light["sky"]][: v["byteLength"]], np.uint8), cv2.IMREAD_UNCHANGED)[..., ::-1]))
        sky, stop = UsdLux.DomeLight.Define(stage, "/Place/Sky"), math.log2(light["exposure"][1])
        sky.CreateTextureFileAttr("./textures/sky.exr")
        sky.CreateTextureFormatAttr("latlong")
        sky.CreateExposureAttr(stop)
        sky.AddRotateYOp().Set(180)  # its middle is north, which is behind the axis a dome begins from
        sun, s = UsdLux.DistantLight.Define(stage, "/Place/Sun"), max(max(light["sun"]), 1e-6)
        sun.CreateAngleAttr(.53)
        sun.CreateNormalizeAttr(True)
        sun.CreateIntensityAttr(s)
        sun.CreateExposureAttr(stop)
        sun.CreateColorAttr(Gf.Vec3f(*(v / s for v in light["sun"])))
        turn = Gf.Rotation(Gf.Vec3d(0, 0, 1), Gf.Vec3d(*light["way"])).GetQuat()
        sun.AddOrientOp().Set(Gf.Quatf(turn))
    stage.GetRootLayer().Save()
    if whole:
        out.parent.mkdir(parents=True, exist_ok=True)
        ok = UsdUtils.CreateNewUsdzPackage(Sdf.AssetPath(str(file)), str(out))
        shutil.rmtree(home)
        if not ok:
            raise RuntimeError(f"could not write {out}")
        return out
    return file
