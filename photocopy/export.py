"""Take a world somewhere else: one HTML file that opens anywhere, a folder for any web host, a Blender scene or a film out of it,
a project to walk around in for Godot, Unity or Unreal, or plain GLB and USD for everything else.

People share these, so an export says less than the world it came from. Pictures lose everything that is not picture
(EXIF, XMP, a phone's hidden video), files lose the names they had on somebody's disk, and the world's latitude and
longitude are rounded to about a kilometre, with the clock and the sun rounded to match, because an exact sun at an
exact minute is a position too. What cannot be hidden is the place itself: anybody who knows it will know it.
"""

from __future__ import annotations

import base64
import copy
import io
import json
import re
import shutil
import struct
import sys
from datetime import datetime, timedelta, timezone
from html import escape
from pathlib import Path

from . import atlas
from .serve import DIST

PLACE = ("coarse", "exact", "hidden")
MIME = {".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".json": "application/json", ".svg": "image/svg+xml",
        ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".wasm": "application/wasm", ".js": "text/javascript"}


class CannotExport(RuntimeError):
    pass


# ------------------------------------------------------------------------------------------------ pictures without a past

def strip_image(raw: bytes) -> bytes:
    """The same picture, bit for bit, without anything a camera or an editor wrote about it."""
    if raw[:3] == b"\xff\xd8\xff":
        return _strip_jpeg(raw)
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return _strip_webp(raw)
    if raw[:8] == b"\x89PNG\r\n\x1a\n":
        return _strip_png(raw)
    return _redraw(raw)


def _redraw(raw: bytes) -> bytes:
    """A format this file does not take apart is drawn again from its pixels."""

    import numpy as np
    from PIL import Image, ImageOps
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw)))
    im = Image.fromarray(np.asarray(im.convert("RGBA" if "A" in im.getbands() else "RGB")))
    b = io.BytesIO()
    im.save(b, "WEBP", quality=92)
    return b.getvalue()


def _strip_jpeg(raw: bytes) -> bytes:
    out, i, turned = bytearray(b"\xff\xd8"), 2, False
    while i + 4 <= len(raw):
        if raw[i] != 0xFF:
            raise CannotExport("a photo's JPEG is damaged")
        m = raw[i + 1]
        if m == 0xFF:  # padding
            i += 1
            continue
        if m == 0xDA:  # the picture itself, up to its own end: phones hang depth maps and films after it
            j = i
            while True:
                j = raw.find(b"\xff", j + 1)
                if j < 0 or j + 1 >= len(raw):
                    return bytes(out + raw[i:] + b"\xff\xd9")
                if raw[j + 1] == 0xD9:
                    out += raw[i:j + 2]
                    return _redraw(raw) if turned else bytes(out)
        n = struct.unpack(">H", raw[i + 2:i + 4])[0]
        seg = raw[i:i + 2 + n]
        if m == 0xE1 and seg[4:8] == b"Exif":
            turned = turned or _orientation(raw) != 1
        # keep what draws the picture: JFIF, colour profile, Adobe's colour flag, tables and frames
        if not (0xE0 <= m <= 0xEF or m == 0xFE) or m in (0xE0, 0xEE) or (m == 0xE2 and seg[4:15] == b"ICC_PROFILE"):
            out += seg
        i += 2 + n
    return bytes(out)


def _orientation(raw: bytes) -> int:

    from PIL import Image
    try:
        return Image.open(io.BytesIO(raw)).getexif().get(274, 1) or 1
    except (OSError, ValueError):
        return 1


def _strip_webp(raw: bytes) -> bytes:
    if _orientation(raw) != 1:
        return _redraw(raw)
    out, i = bytearray(), 12
    while i + 8 <= len(raw):
        tag, n = raw[i:i + 4], struct.unpack("<I", raw[i + 4:i + 8])[0]
        body = raw[i + 8:i + 8 + n]
        if tag == b"VP8X":
            body = bytes([body[0] & ~0x0C]) + body[1:]  # says EXIF and XMP follow; now they do not
        if tag in (b"VP8 ", b"VP8L", b"VP8X", b"ALPH", b"ANIM", b"ANMF", b"ICCP"):
            out += tag + struct.pack("<I", n) + body + b"\0" * (n & 1)
        i += 8 + n + (n & 1)
    return b"RIFF" + struct.pack("<I", len(out) + 4) + b"WEBP" + bytes(out)


def _strip_png(raw: bytes) -> bytes:
    if _orientation(raw) != 1:
        return _redraw(raw)
    out, i = bytearray(raw[:8]), 8
    while i + 12 <= len(raw):
        n, tag = struct.unpack(">I", raw[i:i + 4])[0], raw[i + 4:i + 8]
        if tag not in (b"tEXt", b"zTXt", b"iTXt", b"eXIf", b"tIME"):
            out += raw[i:i + 12 + n]
        i += 12 + n
        if tag == b"IEND":
            break
    return bytes(out)


# ------------------------------------------------------------------------------------------------ a world fit to hand over

_LAT, _LON = {"lat", "latitude", "gpslatitude"}, {"lon", "lng", "long", "longitude", "gpslongitude"}
_PAIR = re.compile(r"-?\d{1,3}\.\d{3,}(?:\s*°?\s*[NSns])?°?\s*[,/ ]\s*-?\d{1,3}\.\d{3,}(?:\s*°?\s*[EWew]\b)?°?")


def _round_places(v, digits: int):
    """Every latitude and longitude anywhere in the document, whoever added it."""
    if isinstance(v, dict):
        return {k: round(q, digits) if k.lower() in _LAT | _LON and isinstance(q, (int, float)) else _round_places(q, digits) for k, q in v.items()}
    if isinstance(v, list):
        return [_round_places(q, digits) for q in v]
    if isinstance(v, str) and _PAIR.search(v):
        return _PAIR.sub("(place removed)", v)
    return v


def _round_time(s: str, minutes: int) -> str:
    try:
        t = datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        return s
    step = timedelta(minutes=minutes)
    zero = datetime(2000, 1, 1, tzinfo=t.tzinfo)
    return (zero + round((t - zero) / step) * step).isoformat()


def files_in(doc, world: Path) -> list[str]:
    """The files a world's document names. Nothing else in the folder travels: not build.pkl, not the solver's check pictures."""
    out: list[str] = []

    def walk(v):
        if isinstance(v, dict):
            for q in v.values():
                walk(q)
        elif isinstance(v, list):
            for q in v:
                walk(q)
        elif isinstance(v, str) and 0 < len(v) < 200 and re.fullmatch(r"[\w\-. /]+\.\w+", v) and v not in out:
            f = (world / v).resolve()
            if world.resolve() in f.parents and f.is_file():
                out.append(v)
    walk(doc)
    return out


def _rename(v, names: dict[str, str]):
    if isinstance(v, dict):
        return {k: _rename(q, names) for k, q in v.items()}
    if isinstance(v, list):
        return [_rename(q, names) for q in v]
    return names.get(v, v) if isinstance(v, str) else v


def shareable(world: Path, place: str = "coarse") -> tuple[dict, dict[str, bytes]]:
    """A world's document and files as they may leave the house."""
    world = Path(world)
    if place not in PLACE:
        raise ValueError(place)
    if not (world / "world.json").is_file():
        raise CannotExport(f"{world} is a folder of worlds; put them on the web together with --to site, or name one of them" if next(world.glob("*/world.json"), None) else f"{world} is not a world")
    doc = json.loads((world / "world.json").read_text())
    names, files = {}, {}
    # a file named after somebody's photo can name the somebody
    for i, p in enumerate(doc.get("photos") or [], 1):
        was = p.get("id")
        for v in files_in(p, world):
            stem, ext = Path(v).stem, Path(v).suffix.lower()
            tail = stem.split(str(was), 1)[1] if was and str(was) in stem else "" if v == p.get("file") else f"-{len(names)}"
            names[v] = f"photo-{i}{re.sub(r'[^a-z0-9-]', '', tail.lower())}{ext}"
        p["id"] = str(i)
    for v in files_in(doc, world):
        raw = (world / v).read_bytes()
        files[names.get(v, v)] = strip_image(raw) if Path(v).suffix.lower() in (".webp", ".jpg", ".jpeg", ".png") else raw
    doc = _rename(doc, names)
    doc["id"] = "world"
    if place == "exact":
        return doc, files

    hide = place == "hidden"
    doc = _round_places(doc, 0 if hide else 2)
    if doc.get("anchor"):
        doc["anchor"]["precise"] = False
        doc["anchor"]["elevation"] = round(doc["anchor"].get("elevation") or 0, -2 if hide else -1)
    step = 60 if hide else 10
    if doc.get("time", {}).get("utc"):
        doc["time"]["utc"] = _round_time(doc["time"]["utc"], step)
    for p in doc.get("photos") or []:
        if p.get("when"):
            p["when"] = _round_time(p["when"], step)
    for k in ("sun", "moon"):
        if doc.get(k):
            doc[k] = {q: round(v, 0 if hide else 1) if q in ("alt", "az") else v for q, v in doc[k].items()}
    where = doc.get("place") or {}
    doc["place"] = {k: where[k] for k in (("country", "cc") if hide else ("village", "locality", "park", "county", "region", "country", "cc", "rc")) if k in where}
    if hide:
        doc["title"] = None
        doc["peaks"], doc["labels"] = [], []
        for i, v in enumerate(doc.get("views") or []):
            v["name"] = f"View {i + 1}"
        for s in doc.get("streets") or []:
            s["n"] = None
        for s in (doc.get("buildings") or {}).get("shops") or []:  # what is painted over a door names its street
            s["n"] = None
        for b in (doc.get("water") or {}).get("bodies") or []:
            b["name"] = None
        for i, g in enumerate(doc.get("great") or []):  # a church's name is an address, and so is its number in the map
            g["site"] |= {"id": str(i), "name": ""}
            (g["site"].get("known") or {}).pop("name", None)
        for s in (doc.get("folk") or {}).get("spots") or []:
            s.pop("name", None)
        for p in doc.get("photos") or []:
            for k in ("title", "url", "credit"):
                p.pop(k, None)
        for r in doc.get("receipt") or []:  # a survey is named after the county it flew over
            r["source"] = re.sub(r"(USGS LiDAR).*", r"\1", r.get("source") or "")
            r["detail"] = re.sub(r",? scenes .*", "", r.get("detail") or "")
    return doc, files


# ------------------------------------------------------------------------------------------------ one HTML file

# Each file is a block of base64 the page never runs. It becomes a blob the first time the viewer asks for it, and its
# text is dropped, so a phone does not hold the world twice.
BOOT = """(()=>{const P={},M=%s;for(const e of document.querySelectorAll('script[data-file]')){const n=e.dataset.file;let u;
Object.defineProperty(P,n,{enumerable:true,get(){if(u)return u;const t=e.textContent;let b;if(Uint8Array.fromBase64)b=Uint8Array.fromBase64(t);
else{const s=atob(t);b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i)}e.remove();
return u=URL.createObjectURL(new Blob([b],{type:M[n]||'application/octet-stream'}))}})}globalThis.__PHOTOCOPY__=P})()"""
# nothing in the file may call out: whoever opens it is not telling anybody
POLICY = "default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src blob: data:; media-src blob: data:; font-src blob: data:; connect-src blob: data:; worker-src blob:"


NOTICE = """Made with Photocopy (MIT, (c) 2026 Jack Riddle). Contains three.js (MIT, (c) 2010-2026 three.js authors).
Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this
permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL
THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT
OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE."""


MASONS = "byrule-worker-"  # the one script beside the page's own: it raises great buildings by rule, in worlds that have them (viewer/src/byrule.ts)


def _inline_viewer(dist: Path) -> tuple[str, str, str, dict[str, bytes]]:
    """The built viewer as head, body and one script, and the other files it reads."""
    if not (dist / "index.html").is_file():
        raise CannotExport("the viewer is not built: cd viewer && npm ci && npm run build")
    page = (dist / "index.html").read_text()
    used, scripts = {"index.html"}, []

    def local(ref):
        f = (dist / ref.split("?")[0]).resolve()
        if dist.resolve() not in f.parents or not f.is_file():
            raise CannotExport(f"the viewer asks for {ref}, which was not built")
        used.add(f.relative_to(dist.resolve()).as_posix())
        return f

    def script(m):
        src = re.search(r'src="([^"]+)"', m[1])
        scripts.append(local(src[1]).read_text() if src else m[2])
        return ""

    def link(m):
        ref = re.search(r'href="([^"]+)"', m[0])
        if not ref or "modulepreload" in m[0]:
            return ""
        if 'rel="stylesheet"' in m[0]:
            return f"<style>{local(ref[1]).read_text()}</style>"
        if 'rel="icon"' in m[0] and not ref[1].startswith("data:"):
            f = local(ref[1])
            return f'<link rel="icon" href="data:{MIME.get(f.suffix, "image/png")};base64,{base64.b64encode(f.read_bytes()).decode()}">'
        return m[0] if ref[1].startswith("data:") else ""

    page = re.sub(r"<script\b([^>]*)>(.*?)</script>", script, page, flags=re.S)
    page = re.sub(r"<link\b[^>]*>", link, page)
    code = "\n".join(scripts)
    chunks = [f for f in dist.rglob("*.js") if f.relative_to(dist).as_posix() not in used and not f.name.startswith(MASONS)]
    if chunks:
        raise CannotExport(f"the viewer was built in pieces ({chunks[0].name}); build it as one script")
    rest = {}
    for f in sorted(dist.rglob("*")):
        n = f.relative_to(dist).as_posix()
        if f.is_file() and n not in used and f.suffix not in (".map", ".css") and not n.startswith("atlas/"):  # the globe is for many worlds
            rest[n] = f.read_bytes()
    head = re.search(r"<head>(.*?)</head>", page, re.S)[1]
    body = re.search(r"<body[^>]*>(.*?)</body>", page, re.S)[1]
    return head, body, code, rest


def html(world: Path, out: Path, place: str = "coarse", dist: Path = DIST) -> Path:
    """The whole world, viewer and all, in one file. It opens from a disk, a mail or any web page, and never calls home."""
    doc, files = shareable(world, place)
    head, body, code, rest = _inline_viewer(Path(dist))
    if not doc.get("screens"):  # what lit boards show is for places that have them
        rest = {n: raw for n, raw in rest.items() if not n.startswith("screens/")}
    else:
        shown = {q[7] == 6 for q in doc["screens"]}  # faces, or what the boards of a bright square show
        rest = {n: raw for n, raw in rest.items() if not n.startswith("screens/") or n.startswith("screens/faces/") in shown}
    if not (doc.get("buildings") or {}).get("shops"):  # and what stands in shop windows, for those that have shops
        rest = {n: raw for n, raw in rest.items() if not n.startswith("goods/")}
    worn = {w for t in (doc.get("folk") or {}).get("throngs") or [] for w in (t.get("stage") or {}).get("wear") or []}
    if not worn & {"vestment", "bishop", "choir"}:  # and robes that fell on somebody who sits, for a Mass (viewer/src/street.ts asks the same)
        rest.pop("people/robes.bin", None)
    if not doc.get("great"):
        rest = {n: raw for n, raw in rest.items() if not Path(n).name.startswith(MASONS)}
    herds = {s.get("form") for s in (doc.get("life") or {}).get("species") or []}  # an animal modelled for close by goes where there is one
    rest = {n: raw for n, raw in rest.items() if not n.startswith("life/") or Path(n).stem in herds}
    title = doc.get("title") or "A place"
    head = re.sub(r"<title>.*?</title>", "", head, flags=re.S)
    files = {"world.json": json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode()} | files | rest
    kinds = {n: MIME[Path(n).suffix.lower()] for n in files if Path(n).suffix.lower() in MIME}
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_name(out.name + ".part")
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(f'<!doctype html>\n<!--\n{NOTICE}\n-->\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="{POLICY}">\n'
                f'<meta name="photocopy-world" content="world/">\n<title>{escape(title)} · Photocopy</title>\n{re.sub(r"<meta charset[^>]*>", "", head).strip()}\n</head>\n<body>{body}\n')
        for n, raw in files.items():
            f.write(f'<script type="application/octet-stream" data-file="{escape(n, quote=True)}">{base64.b64encode(raw).decode()}</script>\n')
        f.write(f"<script>{BOOT % json.dumps(kinds)}</script>\n")
        # a closing tag inside a string would end the script early
        f.write('<script type="module">' + re.sub(r"</(script)", r"<\\/\1", code, flags=re.I) + "</script>\n</body>\n</html>\n")
    tmp.replace(out)
    return out


# ------------------------------------------------------------------------------------------------ a folder for a web host

def _preview(doc: dict, files: dict[str, bytes], out: Path, url: str, title: str) -> str:
    """What a chat or a feed shows when somebody posts the link."""
    from PIL import Image, ImageOps
    p = (doc.get("photos") or [None])[0]
    if not p:
        return ""
    im = Image.open(io.BytesIO(files[p["file"]])).convert("RGB")
    ImageOps.fit(im, (1200, 630), Image.LANCZOS, centering=(0.5, 0.4)).save(out / "preview.jpg", quality=88)
    url = url.rstrip("/") + "/"
    say = {"og:type": "website", "og:url": url, "og:title": title, "og:description": "Photos, and the real places around them in 3D.", "og:image": url + "preview.jpg",
           "og:image:width": "1200", "og:image:height": "630"}
    return "".join(f'<meta property="{k}" content="{escape(v, quote=True)}">\n' for k, v in say.items()) + '<meta name="twitter:card" content="summary_large_image">\n'


def site(world: Path, out: Path, place: str = "coarse", url: str | None = None, dist: Path = DIST) -> Path:
    """One world, or a folder of them with the globe to choose from, as plain files any web host can serve."""
    world, out, dist = Path(world), Path(out), Path(dist)
    if not (dist / "index.html").is_file():
        raise CannotExport("the viewer is not built: cd viewer && npm ci && npm run build")
    one = (world / "world.json").is_file()
    many = [] if one else sorted(f.parent for f in world.glob("*/world.json"))
    if not one and not many:
        raise CannotExport(f"{world} is not a world, nor a folder of them")
    page = out / "index.html"
    if out.exists() and any(out.iterdir()):
        if not page.is_file() or "Made with Photocopy" not in page.read_text(errors="replace"):
            raise CannotExport(f"{out} has other things in it; choose an empty folder")
        for old in ("world", "worlds", "assets"):  # from the last time; anything else there is yours
            shutil.rmtree(out / old, ignore_errors=True)
        for old in ("atlas.json", "preview.jpg"):
            (out / old).unlink(missing_ok=True)
    shutil.copytree(dist, out, dirs_exist_ok=True, ignore=shutil.ignore_patterns("*.map", *(["atlas"] if one else [])))
    first = None
    # numbered, because a world's folder is often named after its photo or its coordinates
    for src, to in [(world, out / "world")] if one else [(w, out / "worlds" / str(i)) for i, w in enumerate(many, 1)]:
        doc, files = shareable(src, place)
        to.mkdir(parents=True)
        for n, raw in files.items():
            (to / n).parent.mkdir(parents=True, exist_ok=True)
            (to / n).write_bytes(raw)
        (to / "world.json").write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False))
        first = first or ((doc, files) if doc.get("photos") else None)
    if not one:
        (out / "atlas.json").write_text(json.dumps(atlas.index(out / "worlds"), ensure_ascii=False))
    head = _preview(*first, out, url, first[0].get("title") or "A place" if one else f"{len(many)} places") if url and first else ""
    if one:
        head += '<meta name="photocopy-world" content="world/">\n'
    text = (dist / "index.html").read_text()
    page.write_text(re.sub(r"(<!doctype html>)", lambda m: f"{m[1]}\n<!--\n{NOTICE}\n-->", text, count=1, flags=re.I).replace("</head>", head + "</head>", 1))
    return out


# ------------------------------------------------------------------------------------------------ commands

TO = {"html": "one page that opens in any browser", "site": "a folder for any web host", "glb": "the place with its cameras, for Blender and most else", "blend": "a Blender scene, lit and ready to render",
      "film": "a short flight from the photo's own frame, rendered in Blender", "godot": "a project to walk around in", "unity": "a folder to drag into Assets", "unreal": "a folder with a script that builds the level",
      "usd": "for Houdini, Maya, Omniverse, and an iPhone's Quick Look when small"}
ENDS = {".html": "html", ".glb": "glb", ".blend": "blend", ".mp4": "film", ".usdz": "usd"}
PROJECTS = ("godot", "unity", "unreal")


def blender() -> list[str]:
    """How to start Blender here: $BLENDER, one on the path, one where installers put it, or the bpy package."""
    import importlib.util
    import os
    homes = [Path("/Applications/Blender.app/Contents/MacOS/Blender"), Path.home() / "Applications/Blender.app/Contents/MacOS/Blender",
             *sorted(Path(os.environ.get("PROGRAMFILES", "/nowhere")).glob("Blender Foundation/Blender */blender.exe"), reverse=True)]
    found = os.environ.get("BLENDER") or shutil.which("blender") or next((str(h) for h in homes if h.is_file()), None)
    if found:
        return [found, "-b", "--factory-startup", "--python-exit-code", "1", "--python"]
    if importlib.util.find_spec("bpy"):
        return [sys.executable]
    raise CannotExport("Blender is not on this computer, or not where I looked. Get it at blender.org, or say where it is: BLENDER=/path/to/blender\n"
                       "Or export a .glb and open it on a computer that has it.")


def _in_blender(glb: Path, *how: str):
    import subprocess
    script = Path(__file__).with_name("open_in_blender.py")
    if subprocess.run([*blender(), str(script), "--", str(glb), *how]).returncode:
        raise CannotExport("Blender stopped before it was done; what it said is above")


def run(world: Path, out: Path | None = None, to: str | None = None, place: str = "coarse", detail: float = 1.0, card: bool = False, url: str | None = None, film: list[str] = [], spot: str | None = None) -> list[Path]:
    world = Path(world)
    to = to or ENDS.get(Path(out).suffix.lower() if out else "") or ("html" if (world / "world.json").is_file() and not out else "site")
    end = next((e for e, t in ENDS.items() if t == to), None)
    out = Path(out) if out else world.parent / f"{world.name}{end or '-' + to}"
    if to == "site":
        return [site(world, out, place, url)]
    if to == "html":
        return [html(world, out, place)]
    from . import engines, gltf
    try:
        spot = gltf.here(spot) if spot else None
    except ValueError:
        raise CannotExport(f"--from {spot}? In the page, \"Link to this exact view\" copies a link: give that, or the numbers x,y,z,yaw,pitch,height behind its v=") from None
    out.parent.mkdir(parents=True, exist_ok=True)
    if to == "glb":
        made = gltf.glb(world, out, place, detail=detail, card=card, spot=spot)
        helper = out.with_name("open_in_blender.py")
        shutil.copyfile(Path(__file__).with_name("open_in_blender.py"), helper)
        return [made, helper]
    if to in ("blend", "film"):
        import tempfile
        blender()  # better to hear that it is missing now than after ten minutes
        with tempfile.TemporaryDirectory() as d:
            _in_blender(gltf.glb(world, Path(d) / f"{engines.slug(world.name)}.glb", place, detail=detail, card=card, spot=spot), "--save" if to == "blend" else "--film", str(out.resolve()), *film)
        frames = out.with_suffix("")
        return [out if out.exists() or not frames.is_dir() else frames]
    if to == "usd":
        from .engines import usd
        try:
            usd.needed()
        except RuntimeError as e:
            raise CannotExport(str(e)) from e
        return [usd.write(gltf.made(world, place, detail=detail, card=card, spot=spot)[0], out)]
    if to not in PROJECTS:
        raise CannotExport(f"to {to}? One of {', '.join(TO)}")
    if out.is_file():
        raise CannotExport(f"{out} is a file; a {to} project is a folder")
    g, doc, files = gltf.made(world, place, detail=detail, walk=True, spot=spot)
    if to == "unreal":  # which leaves out the colours at corners
        from .engines.plain import uncolour
        g = uncolour(g)
    return [engines.lay_out(to, g, doc, files, out, keep=("place.tscn", "project.godot"))]


def register(sub):
    """Add `export` to the command line."""
    import argparse
    q = sub.add_parser("export", help="one HTML file to send to anybody, a website, a Blender scene or film, a Godot, Unity or Unreal project, GLB or USD",
                       formatter_class=argparse.RawDescriptionHelpFormatter, epilog="--to:\n" + "\n".join(f"  {k:8}{v}" for k, v in TO.items()))
    q.add_argument("world", type=Path, help="a world, or a folder of them (as a site)")
    q.add_argument("--to", choices=TO, metavar="WHAT", help="see below. Guessed from --out (.html .glb .blend .mp4 .usdz); html for one world, site for a folder of them")
    q.add_argument("--out", type=Path)
    q.add_argument("--place", choices=PLACE, default="coarse", help="coarse: latitude and longitude to about a kilometre (the default). exact: as built. hidden: no names either")
    q.add_argument("--detail", type=float, default=1.0, help="all but html and site: 2 for twice as fine a ground and more whole trees, 0.5 for half")
    q.add_argument("--from", metavar="LINK", help="all but html and site: the spot to be finest at and to have a camera at, as the link that the page copies for a view (or x,y,z,yaw,pitch,height); else the photo's, or the first of the place's own")
    q.add_argument("--card", action="store_true", help="glb, blend and usd: hang the photo itself in front of its camera")
    q.add_argument("--url", help="site only: where it will be, so that links to it show the photo")
    for k, h in (("seconds", "how long the flight is (10)"), ("size", "how wide its picture is (the photo's shape, up to 1920)"), ("samples", "how clean (64)"), ("engine", "cycles, or eevee, which is faster and plainer")):
        q.add_argument(f"--{k}", help=f"film only: {h}")
    q.set_defaults(fn=_command)


NEXT = {"blend": "open it in Blender: numpad 0 looks through the photo's camera, space plays the flight, F12 renders", "godot": "in Godot 4.3 or later: Import, pick project.godot, F5",
        "unity": "drag the folder into Assets of a Universal 3D project (not yet tried in Unity itself)", "unreal": "File > Execute Python Script, open_in_unreal.py (not yet tried in Unreal itself)"}


def _command(a):
    try:
        made = run(a.world, a.out, a.to, a.place, a.detail, a.card, a.url, [x for k in ("seconds", "size", "samples", "engine") if getattr(a, k) for x in (f"--{k}", getattr(a, k))], getattr(a, "from"))
    except CannotExport as e:
        sys.exit(str(e))
    size = sum(f.stat().st_size for f in made[0].rglob("*") if f.is_file()) if made[0].is_dir() else made[0].stat().st_size
    print(f"{made[0]}: {size / 1e6:.1f} MB")
    to = a.to or ENDS.get(made[0].suffix)
    if to == "film":
        return
    if a.place == "exact":
        print("  it carries the exact latitude and longitude")
    else:
        print("  photo metadata removed, " + ("latitude, longitude and names removed" if a.place == "hidden" else "location rounded to about a kilometre"))
        print("  the place is still itself: anybody who knows it can tell where it is")
    if to == "glb":
        print(f"  in Blender: blender --python {made[1]} -- {made[0]}   (or File > Import > glTF)")
    elif to in NEXT:
        print(f"  {NEXT[to]}")
