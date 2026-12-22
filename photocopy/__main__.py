"""python -m photocopy: turn any photo into the real place in 3D."""

from __future__ import annotations

import argparse
import json
import math
import pickle
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from . import __version__


def _place(text: str) -> tuple[float, float]:
    """'37.77602,-122.43385', a maps link with coordinates in it, or degrees with N/S/E/W."""
    m = re.search(r"@(-?\d+\.\d+),(-?\d+\.\d+)", text) or re.search(r"!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)", text) or re.match(r"\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$", text)
    if m:
        la, lo = float(m[1]), float(m[2])
    else:
        m = re.match(r"\s*(\d+(?:\.\d+)?)\s*°?\s*([NSns])[, ]+(\d+(?:\.\d+)?)\s*°?\s*([EWew])", text)
        if not m:
            raise argparse.ArgumentTypeError(f"{text!r} is not a place: give latitude,longitude in degrees")
        la, lo = float(m[1]) * (-1 if m[2] in "Ss" else 1), float(m[3]) * (-1 if m[4] in "Ww" else 1)
    if not (-90 <= la <= 90 and -180 <= lo <= 180):
        raise argparse.ArgumentTypeError(f"{la},{lo} is not on Earth")
    return la, lo


def _when(text: str) -> datetime:
    t = datetime.fromisoformat(text.replace("Z", "+00:00"))
    return t


def _slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:48] or "world"


def _ident(path: Path) -> str:
    return _slug(path.stem)


def save(w, out: Path):
    d = dict(w.__dict__)
    d["frame"] = (w.frame.lat, w.frame.lon)
    (out / "build.pkl").write_bytes(pickle.dumps(d, protocol=pickle.HIGHEST_PROTOCOL))


def load(out: Path):
    """The world as it was built, for solving more photos against. Only ever read back from your own folder."""
    from . import geo
    from .build import World
    f = Path(out) / "build.pkl"
    if not f.is_file():
        sys.exit(f"{out} has no build.pkl; build it again with: python -m photocopy make …")
    d = pickle.loads(f.read_bytes())
    d["frame"] = geo.Frame(*d["frame"])
    return World(**d)


def _local(la: float, lo: float, t: datetime | None) -> datetime:
    from .photo import civil_offset
    if t is None:  # a clear summer afternoon, three hours after noon by the sun
        now = datetime.now(timezone.utc)
        month = 7 if la >= 0 else 1
        t = datetime(now.year - (now.month < month), month, 15, 16, 30)
    if t.tzinfo is None:
        t = (t - civil_offset(la, lo, t)).replace(tzinfo=timezone.utc)
    return t.astimezone(timezone.utc)


def _pins(w, items: list[str], fit_size: tuple[int, int]) -> list[dict]:
    """'Grand Teton=395,582' by name, or '43.7412,-110.8024=395,582', or '43.7412,-110.8024,3.5=…' with a height above the ground."""
    out = []
    for it in items:
        what, _, at = it.rpartition("=")
        px = [float(v) for v in at.split(",")]
        if max(px) <= 1.0:
            px = [px[0] * fit_size[0], px[1] * fit_size[1]]
        nums = [v.strip() for v in what.split(",")]
        try:
            q = [float(v) for v in nums]
        except ValueError:
            q = None
        if q and len(q) >= 2:
            x, z = (float(v) for v in w.frame.xz(q[0], q[1]))
            y = float(w.height(x, z)[0]) + (q[2] if len(q) > 2 else 0)
            name = what
        else:
            found = [p for p in landmarks(w) if p["name"].lower() == what.strip().lower()] or [p for p in landmarks(w) if what.strip().lower() in p["name"].lower()]
            if not found:
                sys.exit(f"no landmark called {what!r} here; `python -m photocopy landmarks` lists them")
            x, y, z, name = found[0]["x"], found[0]["y"], found[0]["z"], found[0]["name"]
        out.append(dict(name=name, world=[x, y, z], px=px))
    return out


def landmarks(w) -> list[dict]:
    from .bundle import _labels
    seen, out = set(), []
    for p in (w.data.get("peaks") or []) + _labels(w):
        if p["name"] not in seen:
            seen.add(p["name"])
            out.append(p)
    return out


def _solve(w, path: Path, a):
    """Read a photo, find its camera in the world, and put it in the bundle."""
    from PIL import Image

    from . import photo, shots, solve
    s = photo.read(path)
    im = photo.load(path)
    arr = np.asarray(im)
    vfov, known = s.vfov, s.fov_from == "exif35"
    if a.f35:
        vfov, known = photo.vfov_from_35(a.f35, s.width, s.height), True
    if a.vfov:
        vfov, known = a.vfov, True
    if a.uncropped and known and not a.vfov:
        ow, oh = a.uncropped
        k = ow / s.width if ow / s.width < oh / s.height else oh / s.height
        vfov = math.degrees(2 * math.atan(s.height * k / 2 / ((a.f35 or _f35(path)) / photo.DIAGONAL_35 * math.hypot(ow, oh))))
    mask = lambda f: None if not f else np.asarray(Image.open(f).convert("L").resize(im.size)) > 127
    pins = _pins(w, a.pin or [], im.size)
    fit = solve.solve(w, arr, vfov=vfov, fov_known=known, bearing=a.bearing if a.bearing is not None else s.bearing, accuracy=a.accuracy or min(max(s.accuracy_m or 8, 3), 60),
                      eye=a.eye, sky=mask(a.sky), ignore=mask(a.ignore), pins=pins, lens=a.lens)
    ident = _ident(path)
    out = Path(a.out)
    Image.fromarray(solve.overlay(fit)).save(out / f"check-{ident}.jpg", quality=88)
    d = shots.embed(out, im, fit, ident, title=a.title, when=s.utc, credit=a.credit, licence=a.licence, url=a.url, old=a.old)
    doc = json.loads((out / "world.json").read_text())
    doc["photos"] = [p for p in doc["photos"] if p.get("id") != ident] + [d]
    cover = shots.clouds(fit.debug["seen"]) if fit.debug.get("seen") is not None and len(doc["photos"]) == 1 else None
    if cover is not None:
        doc["weather"] = {**(doc.get("weather") or {}), "cloud_cover_low": cover, "cloud_cover_mid": 0, "cloud_cover_high": 25}
        doc["receipt"] = [r for r in doc["receipt"] if r["part"] != "clouds"] + [dict(part="clouds", how="inferred", source="your photo", detail=f"{cover:.0f}% of its sky is cloud; their shapes are made up")]
    (out / "world.json").write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False, default=float))
    c = fit.camera
    print(f"\n{path.name}: {fit.method}, confidence {fit.confidence}, median {fit.median_px or 0:.1f} px of {solve.WORK}")
    print(f"  bearing {c.yaw % 360:.1f}°, tilt {c.pitch:.1f}°, roll {c.roll:.1f}°, {c.hfov:.0f}° across, {fit.moved_m:.1f} m from the given spot")
    if s.bearing is not None and fit.confidence != "low" and abs((c.yaw - s.bearing + 180) % 360 - 180) > 15:
        print(f"  the phone's compass said {s.bearing:.0f}°; the place itself says {c.yaw % 360:.0f}°")
    print(f"  look at {out / f'check-{ident}.jpg'}: the drawn lines should sit on the photo's own")
    if fit.confidence in ("low", "none"):
        print("  NOT LOCKED. Find two or more landmarks in the photo and pin them: --pin \"Name=x,y\" (pixels in the photo)")
        lm = landmarks(w)
        if lm:
            print("  landmarks here: " + ", ".join(p["name"] for p in sorted(lm, key=lambda p: math.hypot(p["x"], p["z"]))[:24]))
    return fit


def _f35(path):
    from PIL import ExifTags, Image
    return float(Image.open(path).getexif().get_ifd(ExifTags.IFD.Exif).get(ExifTags.Base.FocalLengthIn35mmFilm) or 28)


def make(a):
    from . import build, bundle, photo
    s = photo.read(a.photo) if a.photo else None
    at = a.at or ((s.lat, s.lon) if s and s.lat is not None else None)
    if at is None:
        sys.exit(f"{a.photo or 'This'} does not say where it was taken. Find out (ask, or work it out from what it shows) and pass --at LAT,LON")
    look = a.bearing if a.bearing is not None else (s.bearing if s else None)
    t = a.when or (datetime.fromisoformat(s.utc) if s and s.utc else None)
    w = build.gather(*at, _local(*at, t), look, use_lidar=not a.no_lidar)
    build.build(w)
    name = a.title or w.place.get("locality") or w.place.get("county") or w.place.get("region") or "World"
    a.out = a.out or Path("worlds") / _slug(a.name or (Path(a.photo).stem if a.photo else name))
    out = Path(a.out)
    doc = bundle.write(w, out, a.title or name, precise=not a.coarse)
    save(w, out)
    print(f"\n{out}: {doc['bytes'] / 1e6:.1f} MB")
    if a.photo:
        _solve(w, Path(a.photo), a)
    print(f"\nopen it: python -m photocopy view {out}")


def add(a):
    w = load(a.out)
    for p in a.photo:
        _solve(w, Path(p), a)


def show_landmarks(a):
    w = load(a.world)
    for p in sorted(landmarks(w), key=lambda p: math.hypot(p["x"], p["z"])):
        d = math.hypot(p["x"], p["z"])
        print(f"{p['name']:40s} {d / 1000:7.2f} km  bearing {math.degrees(math.atan2(p['x'], -p['z'])) % 360:5.1f}°")


def view(a):
    from . import serve
    serve.run(Path(a.world), a.port)


def main(argv=None):
    p = argparse.ArgumentParser(prog="photocopy", description="Turn any photo into the real place in 3D.")
    p.add_argument("--version", action="version", version=__version__)
    sub = p.add_subparsers(dest="cmd", required=True)

    def camera_options(q):
        g = q.add_argument_group("the camera, where the photo doesn't say or says it wrong")
        g.add_argument("--bearing", type=float, help="compass bearing it faced, degrees")
        g.add_argument("--f35", type=float, help="35 mm equivalent focal length")
        g.add_argument("--vfov", type=float, help="vertical field of view, degrees")
        g.add_argument("--uncropped", type=lambda s: tuple(int(v) for v in s.split("x")), help="the frame's size before it was cropped, e.g. 5712x4284")
        g.add_argument("--eye", type=float, default=1.6, help="lens height above the ground, metres")
        g.add_argument("--accuracy", type=float, help="how far out the given spot may be, metres")
        g.add_argument("--pin", action="append", help="'Name=x,y' or 'lat,lon[,height]=x,y': a landmark and its pixel in the photo; repeat")
        g.add_argument("--sky", help="mask image, white where the photo is sky")
        g.add_argument("--ignore", help="mask image, white over people and other things that are not the place")
        g.add_argument("--lens", action="store_true", help="also work out the lens's distortion")
        g.add_argument("--old", action="store_true", help="a historical photo: things may have changed")
        g = q.add_argument_group("the label")
        for k in ("title", "credit", "licence", "url"):
            g.add_argument("--" + k)

    q = sub.add_parser("make", help="build a world from a photo, or from a place alone")
    q.add_argument("photo", nargs="?")
    q.add_argument("--at", type=_place, metavar="LAT,LON")
    q.add_argument("--when", type=_when, help="local time, e.g. 2025-07-15T16:30")
    q.add_argument("--out", type=Path)
    q.add_argument("--name")
    q.add_argument("--no-lidar", action="store_true")
    q.add_argument("--coarse", action="store_true", help="round the world's latitude and longitude to about a kilometre")
    camera_options(q)
    q.set_defaults(fn=make)

    q = sub.add_parser("add", help="line more photos up with a world you built")
    q.add_argument("out", type=Path, metavar="WORLD")
    q.add_argument("photo", nargs="+")
    camera_options(q)
    q.set_defaults(fn=add)

    q = sub.add_parser("landmarks", help="named things a photo can be pinned to")
    q.add_argument("world", type=Path)
    q.set_defaults(fn=show_landmarks)

    q = sub.add_parser("view", help="open a world in the browser")
    q.add_argument("world", type=Path)
    q.add_argument("--port", type=int, default=4173)
    q.set_defaults(fn=view)

    a = p.parse_args(argv)
    from .net import Unavailable
    try:
        a.fn(a)
    except Unavailable as e:
        sys.exit(f"photocopy could not reach a source it cannot do without: {e}")


if __name__ == "__main__":
    main()
