"""A place as a project somebody can walk around in and build on: Godot, Unity, Unreal.

Each is the same few files (the place as a .glb, its sky, its photos, `place.json` with the numbers) beside a small script of
that program's own, which lights the place, makes it solid and puts somebody in it. The scripts lie in the folders here and are
copied as they are.
"""

from __future__ import annotations

import io
import json
import re
import shutil
from pathlib import Path


HOME = Path(__file__).parent


def facts(doc: dict, light: dict | None) -> dict:
    """What a script needs to know of a place. `light` as gltf.add_sky has it."""
    from ..gltf import stand
    stands = []
    for i, p in enumerate(doc.get("photos") or [], 1):
        q = p["pose"]
        stands.append(dict(name=p.get("title") or f"Photo {i}", at=[round(float(v), 4) for v in q["position"]], yaw=q["yaw"], pitch=q["pitch"], roll=q["roll"], vfov=q["vfov"], shift=list(q.get("shift") or [0, 0]),
                           width=p["width"], height=p["height"], photo=f"photo-{i}.jpg"))
    for v in doc.get("views") or []:
        stands.append(dict(name=v["name"], at=[v["x"], v["y"], v["z"]], yaw=v["yaw"], pitch=v["pitch"], roll=0, vfov=50, shift=[0, 0], width=1600, height=900))
    if not stands:
        s = stand(doc)
        stands.append(dict(name="Here", at=[s["position"][0], s["position"][1] if s["position"][1] is not None else 1.7, s["position"][2]], yaw=s["yaw"], pitch=s["pitch"], roll=0, vfov=50, shift=[0, 0], width=1600, height=900))
    out = dict(title=doc.get("title") or "Place", photos=len(doc.get("photos") or []), stands=stands, sun=doc["sun"], credits=[c["name"] for c in doc.get("credits") or []])
    if light:
        out["light"] = {k: v for k, v in light.items() if k != "sky"}
    return out


def _fill(src: Path, dst: Path, title: str, credits: list[str]):
    dst.parent.mkdir(parents=True, exist_ok=True)
    if src.suffix in (".md", ".godot"):
        s = src.read_text(encoding="utf-8")
        s = s.replace("{title}", title).replace("{credits}", "What it is made of: " + "; ".join(credits) + "." if credits else "")
        if src.suffix == ".godot":
            s = s.replace('config/name="Place"', "config/name=" + json.dumps(title, ensure_ascii=False))
        dst.write_text(s, encoding="utf-8")
    else:
        shutil.copyfile(src, dst)


def lay_out(which: str, g, doc: dict, files: dict[str, bytes], out: Path, assets: str = "", keep: tuple[str, ...] = ()) -> Path:
    """Write a project. `assets`: the folder in it where the place itself goes. Files named in `keep` are left alone where they are there already:
    they are where somebody's own work goes."""
    from PIL import Image
    out = Path(out)
    world = next(n["extras"] for n in g.doc["nodes"] if n.get("extras", {}).get("photocopy") == "world")
    F = facts(doc, world.get("light"))
    for f in sorted(p for p in (HOME / which).rglob("*") if p.is_file()):
        to = out / f.relative_to(HOME / which)
        if not (to.exists() and to.name in keep):
            _fill(f, to, F["title"], F["credits"])
    at = out / assets
    at.mkdir(parents=True, exist_ok=True)
    g.write(at / "place.glb")
    (at / "place.json").write_text(json.dumps(F, indent=1, ensure_ascii=False), encoding="utf-8")
    if "light" in world:
        v = g.doc["bufferViews"][world["light"]["sky"]]
        (at / "sky.hdr").write_bytes(g.parts[world["light"]["sky"]][: v["byteLength"]])
    for i, p in enumerate(doc.get("photos") or [], 1):
        Image.open(io.BytesIO(files[p["file"]])).convert("RGB").save(at / f"photo-{i}.jpg", quality=93)
    return out


def slug(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:40] or "place"
