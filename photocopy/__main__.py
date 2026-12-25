"""python -m photocopy: turn any photo into the real place in 3D."""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import subprocess
import sys
from dataclasses import asdict, replace
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from . import __version__, store

OLD = 15  # years after which a street is likely to have new houses in it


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
    d = {k: v for k, v in w.__dict__.items() if k[0] != "_"}  # what a search keeps for itself is not part of the world
    d["frame"] = (w.frame.lat, w.frame.lon)
    store.write(out / "build.pkl", d)
    (out / "dossier.json").write_text(_facts(w), encoding="utf-8")


def _facts(w) -> str:
    from . import dossier
    return json.dumps({**(w.data.get("dossier") or {}), **{k: dossier.fact(w, k)._asdict() for k in w.data.get("told") or {}}}, ensure_ascii=False, indent=1)


def load(out: Path):
    """The world as it was built, for solving more photos against. Only ever read back from your own folder."""
    from . import geo
    from .build import World
    f = Path(out) / "build.pkl"
    if not f.is_file():
        sys.exit(f"{out} has no build.pkl; build it again with: python -m photocopy make …")
    d = {k: v for k, v in store.read(f).items() if k[0] != "_"}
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


def _winter(path: Path, la: float) -> datetime | None:
    """The middle of the last winter, for a photo that nobody dated and that shows its ground under snow: on a summer's day no snow would lie in its world."""
    from . import match, photo, snowline, surface
    now, month = datetime.now(timezone.utc), 1 if la >= 0 else 7
    if surface.warmth(la, month, np.zeros(1))[0] > 6:  # white sand
        return None
    arr = np.asarray(photo.load(path))
    likely = None if match.colourless(arr) else _likely(arr)
    if likely is None:
        return None
    _, share, much = snowline.lying(arr, likely)
    return datetime(now.year - (now.month <= month), month, 20, 13, 0) if share > .6 and much >= .1 else None


def _there(la: float, lo: float, t: datetime) -> datetime:
    """The same moment by the clocks of a place."""
    from .bundle import zone
    return t.astimezone(zone(la, lo))


def _pins(w, items: list[str], fit_size: tuple[int, int], spot: tuple[float, float] = (0.0, 0.0), eye: float = 1.6) -> list[dict]:
    """'Grand Teton=395,582' by name, or '43.7412,-110.8024=395,582', or '43.7412,-110.8024,3.5=…' with a height above the ground,
    or 'skyline 252=395,582': the far skyline as it stands on that bearing, as the plate draws it."""
    from . import sight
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
        ray = re.fullmatch(r"skyline (\d+(?:\.\d+)?)°?", what.strip().lower())
        if ray:
            b, y0, name = float(ray[1]), float(w.height(spot[0], spot[1])[0]) + eye, what
            F = sight.fan(w, np.array([spot[0], y0, spot[1]]), b, b + 0.1, 0.1, start=sight.FAR)
            r = float(F.skyline_distance()[0])
            x, y, z = spot[0] + math.sin(math.radians(b)) * r, y0 + r * math.tan(math.radians(float(F.skyline[0]))), spot[1] - math.cos(math.radians(b)) * r
        elif q and len(q) >= 2:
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


def _depth(arr):
    """How near everything in the photo is, or None without the network: the solver does without, only less well."""
    from . import unfold
    from .net import Unavailable
    try:
        return unfold.nearness(arr)
    except Unavailable as e:
        print(f"  the depth network could not be fetched, so the solver goes by edges alone: {e}")


def _likely(arr, close=False):
    """What each part of the photo shows, or None without that network."""
    from . import parts
    from .net import Unavailable
    try:
        v = None if close else parts.likely(arr, close=False)
        return parts.likely(arr) if close or .04 < (v.argmax(-1) == parts.WATER).mean() else v  # a shore to go by is worth a closer look
    except Unavailable as e:
        print(f"  the network that names a photo's parts could not be fetched, so the solver goes without: {e}")


def _solve(w, path: Path, a):
    """Read a photo, find its camera in the world, and put it in the bundle."""
    from PIL import Image

    from . import corners, photo, shots, solve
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
    at = getattr(a, "at", None) or ((s.lat, s.lon) if s.lat is not None else (w.frame.lat, w.frame.lon))
    at = tuple(float(v) for v in w.frame.xz(*at))
    if math.hypot(*at) > 3500:
        sys.exit(f"{path.name} was taken {math.hypot(*at) / 1000:.1f} km from the middle of this world; make it one of its own")
    pins = _pins(w, a.pin or [], im.size, at, a.eye)
    taken = s.utc or (json.loads((Path(a.out) / "world.json").read_text())["time"]["utc"] if a.fn is make else None)
    year = int(taken[:4]) if taken else w.when.year
    if not a.old and year < datetime.now().year - OLD:
        print(f"  taken in {year}: some of what the map shows may have been built since (as --old)")
        a = argparse.Namespace(**{**vars(a), "old": True})
    who, ignore, likely = None, mask(a.ignore), None
    if not a.no_people:
        from . import people
        from .net import Unavailable
        try:
            busy, who = people.find(arr)
            if who is not None and not a.people:
                from . import unfold
                from .parts import PERSON
                likely = _likely(arr, close=True)
                who = people.whole(who, unfold.nearness(arr), None if likely is None else likely[..., PERSON])
            if a.people:
                who = np.asarray(Image.open(a.people).convert("L").resize(im.size), np.float32) / 255
            ignore = (busy > 0.5) | (0 if ignore is None else ignore) | (0 if who is None else who > 0.5)
        except Unavailable as e:
            print(f"  people not looked for: {e}")
    likely = _likely(arr) if likely is None else likely
    near = _depth(arr)
    fit = solve.solve(w, arr, near=near, likely=likely, at=at, vfov=vfov, fov_known=known, bearing=a.bearing if a.bearing is not None else s.bearing, accuracy=a.accuracy or min(max(s.accuracy_m or 8, 3), 60),
                      eye=a.eye, sky=mask(a.sky), ignore=ignore, pins=pins, lens=a.lens, tilt=a.tilt, roll=a.roll, old=a.old, straightened=a.straightened)
    if fit.confidence in ("low", "none") and s.lat is None and near is not None and not pins and a.tilt is None and not getattr(a, "strict", False):
        print("  it was not taken from the spot given; looking from all round it, in case that is the place of the thing in the picture")
        other = solve.about(w, arr, near=near, likely=likely, at=at, vfov=vfov, fov_known=known, eye=a.eye, sky=mask(a.sky), ignore=ignore, log=lambda t: print(f"  {t}"))
        fit = other if other and other.confidence not in ("low", "none") else fit
    if getattr(a, "strict", False) and fit.confidence in ("low", "none"):
        print(f"{path.name}: does not line up, left out")
        return fit
    ident = _ident(path)
    out = Path(a.out)
    from . import build, bundle, close
    if fit.confidence not in ("low", "none") and likely is not None and getattr(w, "_fresh", None):
        from . import match, parts, snowline, strand
        colourless = match.colourless(arr)
        shore = strand.read(w, fit.camera, parts.kinds(arr), who)
        deep = None if a.old or colourless else snowline.told(w, arr, likely, who)[0]
        asked = ({"strand": shore} if shore else {}) | ({} if deep is None else {"weather": w.data["weather"] | {"snow_depth": deep, "snow_seen": True}})
        if asked and build.again(w, **asked):
            if shore:
                print(f"  the shore is laid where the photo has it, with {len(shore['rocks'])} rocks in the surf")
            if deep is not None:
                print("  snow lies on the ground, as the photo has it" if deep else "  no snow on the ground, as the photo has it")
            doc = json.loads((out / "world.json").read_text())
            bundle.write(w, out, doc["title"], precise=doc["anchor"]["precise"])
            save(w, out)
        if not a.old:
            w._fresh = None
    nearer = fit.confidence not in ("low", "none") and close.follow(w, fit.camera.x, fit.camera.z)
    Image.fromarray(solve.overlay(fit)).save(out / f"check-{ident}.jpg", quality=88)
    if fit.camera.kx or fit.camera.ky:  # from here on, what the lens saw
        from .camera import unstraighten
        fit.camera, turn = unstraighten(fit.camera)
        arr, who, ignore, likely = turn(arr), *(None if v is None else turn(np.ascontiguousarray(v, np.float32), 1) for v in (who, ignore, likely))
        ignore, im = None if ignore is None else ignore > .5, Image.fromarray(arr)
        print("  the photo is shown as the lens saw it, with the straightening taken back")
    d = shots.embed(out, im, fit, ident, title=a.title, when=taken, credit=a.credit, licence=a.licence, url=a.url, old=a.old, shutter=a.shutter or s.shutter)
    if own := corners.clear(w, fit.camera):
        d["pose"]["clear"] = own
    if who is not None and not getattr(a, "strangers", False):
        c = fit.camera
        people.cut(im, who).save(out / f"photo-{ident}-people.webp", quality=88, method=5)
        d["people"] = dict(file=f"photo-{ident}-people.webp", distance=a.people_at or people.distance(who, people.focal(c.vfov, arr.shape[0])))
        print(f"  people: cut out, standing {d['people']['distance']} m off")
    up = pixels = None
    if not a.flat and fit.confidence not in ("low", "none"):
        from . import channel, unfold
        from .parts import BUSH, EARTH, GRASS, HILL, ROAD, ROCK, SAND, TREE, WATER
        from .net import Unavailable
        try:
            with Image.open(out / d["file"]) as flat:
                pixels = np.asarray(flat.convert("RGB"))
            stood = lambda: unfold.unfold(w, replace(fit.camera, k1=0.0), pixels, people=who, eye=a.eye, water=None if likely is None else likely[..., WATER],
                                          open_ground=None if likely is None else likely[..., [WATER, ROAD, EARTH, SAND]].sum(-1))
            up = stood()
            if a.old and (ran := channel.read(w, up, pixels)):  # rivers move
                if getattr(w, "_fresh", None) and ran["much"] and build.again(w, channel={k: ran[k] for k in ("grid", "wet", "dry")}):
                    print(f"  the river runs where the photo has it: {ran['much']:,.0f} square metres of its banks were elsewhere then")
                    doc = json.loads((out / "world.json").read_text())
                    bundle.write(w, out, doc["title"], precise=doc["anchor"]["precise"])
                    save(w, out)
                    nearer = close.follow(w, fit.camera.x, fit.camera.z) or nearer
                    up = stood()
                up["river"], up["bed"] = ran["seen"], channel.bed(w, up)
            w._fresh = None
            if up["near"] is not None and likely is not None:
                import cv2
                up["leafy"] = cv2.resize(likely[..., [TREE, BUSH, GRASS, EARTH, ROCK, HILL]].sum(-1).astype(np.float32), up["near"].shape[::-1])
        except Unavailable as e:
            print(f"  the photo stays flat: {e}")

    from . import geo, match, skies, snowline
    then = datetime.fromisoformat(d["when"].replace("Z", "+00:00")) if d.get("when") else w.when
    straight = np.asarray(Image.open(out / d["file"]).convert("RGB"))
    above = up["above"] if up else None
    if above is None:
        from . import unfold
        from .net import Unavailable
        try:
            above = unfold.heavens(straight)
        except Unavailable:
            pass
    night = False
    grey = match.colourless(straight)  # black and white: it says nothing of colours, and stands nowhere in a world that has them
    if above is not None and above.mean() < 0.04:
        d["skyless"] = True
    alt = geo.sun(w.frame.lat, w.frame.lon, then)[0]
    sky = skies.of(w, fit, straight, alt, above=above, bare=grey)
    if grey and sky is None:
        print("  sky: black and white, so the weather of that day says what it was like")
    elif sky is None and (sky := skies.guess(straight, alt, w.data.get("weather"), above)) is not None:
        sky.kind = a.clouds or sky.kind
        d["sky"] = sky.doc()
        print("  sky: too little of it to read, but the light is " + ("that of an overcast day" if sky.cover > 0.9 else "plain sun"))
    elif sky is None and (sky := skies.scrap(straight, alt, above)) is not None:
        d["sky"] = sky.doc()
        print("  sky: a scrap of it, at dusk")
    elif sky is not None:
        night = sky.glow is not None
        sky.kind = a.clouds or sky.kind
        d["sky"] = sky.doc() | dict(file=f"photo-{ident}-sky.webp")
        if sky.paint is not None:
            d["sky"]["paint"] = f"photo-{ident}-heaven.webp"
        Image.fromarray(sky.picture()).save(out / d["sky"]["file"], lossless=True, method=5)
        if sky.paint is not None:
            Image.fromarray(sky.paint).save(out / d["sky"]["paint"], quality=90, method=5)
        print(f"  sky: night, aurora {100 * sky.glow:.0f}%" if night else f"  sky: {sky.kind}, {100 * sky.cover:.0f}% cloud, {100 * sky.high:.0f}% thin" + (", its shapes read from black and white and its colours our own" if grey else ""))
    doc = json.loads((out / "world.json").read_text())
    low = unfold.in_the_way(up, w) if up and not a.old else None
    from . import brink
    if up and not a.old and fit.confidence not in ("low", "none") and (lip := brink.jut(w, up)):
        w.data["close"]["jut"] = lip[0]
        print(f"  the lip of the bank stands {lip[1]:.2g} m further out, as the photo has it")
        nearer = True
    if nearer:
        doc["close"] = close.pack(w, bundle.Writer(out))
        doc["receipt"] = [r for r in doc["receipt"] if r["part"] != close.PART] + [r for r in w.receipt if r["part"] == close.PART][-1:]
        save(w, out)
    if low is not None:
        print(f"  the ground near the camera comes down by up to {low.max():.1f} m, where the photo sees over it")
        build.carve(w, low, (up["camera"].x, up["camera"].z))
        doc = bundle.write(w, out, doc["title"], doc["id"], doc["photos"], precise=doc["anchor"]["precise"])
        save(w, out)
    chart = named = None
    apart = who  # what says nothing of the ground's own colour: people, and snow
    if likely is not None and not grey and (white := snowline.told(w, arr, likely, who)[1]) is not None:
        apart = np.maximum(white.astype(np.float32), 0 if who is None else who)
    if up and geo.sun(w.frame.lat, w.frame.lon, then)[0] > -2:  # later the lamps have coloured it
        from . import dress
        from .net import Unavailable
        try:
            from . import parts
            named = parts.kinds(pixels)
        except Unavailable:
            named = None
        from . import flats, tread
        if a.old and fit.confidence not in ("low", "none") and flats.lay(w, ident, up, pixels):
            doc = bundle.write(w, out, doc["title"], doc["id"], doc["photos"], precise=doc["anchor"]["precise"])
            save(w, out)
        if fit.confidence not in ("low", "none") and tread.lay(w, ident, up, pixels, named, apart):
            doc = bundle.write(w, out, doc["title"], doc["id"], doc["photos"], precise=doc["anchor"]["precise"])
            save(w, out)
        from . import retrace
        if fit.confidence not in ("low", "none") and not a.old and retrace.lay(w, ident, up["camera"], pixels, named, apart):
            doc = bundle.write(w, out, doc["title"], doc["id"], doc["photos"], precise=doc["anchor"]["precise"])
            save(w, out)
        from . import posted
        if fit.confidence not in ("low", "none") and not a.old and posted.lay(w, ident, replace(fit.camera, k1=0.0).scaled(straight.shape[1]), straight):
            doc = bundle.write(w, out, doc["title"], doc["id"], doc["photos"], precise=doc["anchor"]["precise"])
            save(w, out)
        chart = dress.learn(w, up, pixels, apart, named, geo.sun(w.frame.lat, w.frame.lon, then))
    chart = None if grey else chart
    if sky is not None and (red := skies.blush(sky, chart)) is not None:
        d["sky"]["blush"] = red
        print(f"  its clouds " + ("do not burn" if red < 0.15 else f"burn {100 * red:.0f}% as red as the last light can make them"))
    if fit.confidence not in ("low", "none") and _fronts(w, ident, fit, straight, up, above, who, then, a.old, chart):
        from . import bundle
        doc = bundle.write(w, out, doc["title"], doc["id"], doc["photos"], precise=doc["anchor"]["precise"])
        save(w, out)
    doc["photos"] = [p for p in doc["photos"] if p.get("id") != ident] + [d]
    seen = w.data.setdefault("seen", {})
    had = seen.pop(ident, None)
    w.data.setdefault("seen_rock", {}).pop(ident, None)
    if chart is not None and not a.old:
        from . import cliffs, strata, surface, verge
        seen[ident] = chart
        w.data.setdefault("seen_rock", {})[ident] = stone = dress.rock(w, up, pixels, apart, geo.sun(w.frame.lat, w.frame.lon, then))
        stood, grown = strata.hold(w, ident, up, pixels, apart, named, geo.sun(w.frame.lat, w.frame.lon, then)[0]), verge.lay(w, ident, up, pixels, sun=geo.sun(w.frame.lat, w.frame.lon, then))
        if stood or grown:
            if stood:
                cliffs.skin(w)
            doc = bundle.write(w, out, doc["title"], doc["id"], doc["photos"], precise=doc["anchor"]["precise"])
            save(w, out)
            if stood:
                print("  the cliffs are laid in the stone this photo shows")
        t = dress.tints(seen)
        print("  colours from the photo: " + (", ".join(k if k == "trees" else surface.NAMES[k] for k in t) or "none") + (", the cliffs' rock" if stone else ""))
    from . import snowline
    sees = fit.confidence not in ("low", "none") and alt > 0
    moved, white = snowline.settle(w, ident, abs((then - w.when).total_seconds()) / 3600, replace(fit.camera, k1=0.0) if sees else None, straight, who, up["free"] if up else None)
    if moved:
        doc = bundle.write(w, out, doc["title"], doc["id"], doc["photos"], precise=doc["anchor"]["precise"])
        save(w, out)
        if white:
            print(f"  snow on the mountains as this photo has it: {100 * white['mean']:.0f}% of the high ground it shows")
    elif had or seen.get(ident):
        bundle.repaint(w, bundle.Writer(out))
    if had or seen.get(ident):  # and a photo that shows a road says what its tar is like
        from . import lanes
        doc["roads"] = asdict(lanes.look(w))
    if _clear(w, ident, up, a.old, pixels, abs((then - w.when).days) < 25, None if named is None else named[0]):
        bundle.growing(w, bundle.Writer(out), doc)
        save(w, out)
    if up and up["near"] is not None and "people" in d and (lots := people.apart(who, up["free"], up["camera"], w.height, d["people"]["distance"])):
        Image.fromarray(lots[0]).save(out / f"photo-{ident}-apart.png")
        d["people"]["apart"] = dict(file=f"photo-{ident}-apart.png", distances=lots[1])
        print("  they stand " + ", ".join(f"{v:g}" for v in lots[1]) + " m off")
    if up and up["near"] is not None and not grey:
        from . import sticks, touches
        logs, wrong = sticks.pointed(touches.read(out / "touches")[0] or w.data.get("touches") or [], ident)
        for line in wrong:
            print(f"  {line}")
        d["unfold"] = unfold.write(out / f"unfold-{ident}.gzb", up, w, straight, chart, geo.sun(w.frame.lat, w.frame.lon, then), logs)
    if sky is not None and night:
        doc["receipt"] = [r for r in doc["receipt"] if r["part"] != "aurora"] + [dict(part="aurora", how="inferred", source="your photo",
                          detail="the sky in the frame is its own; " + ("aurora as strong as in it is made up all round" if sky.glow else "it shows none, so there is none"))]
    elif sky is not None and sky.cover is None:
        doc["receipt"] = [r for r in doc["receipt"] if r["part"] != "afterglow"] + [dict(part="afterglow", how="inferred", source="your photo",
                          detail="the scrap of sky in the frame has no red in it, so no cloud burns" if d["sky"]["blush"] < 0.15 else "as red as the scrap of sky in the frame")]
    elif sky is not None and sky.cloud is None:
        doc["receipt"] = [r for r in doc["receipt"] if r["part"] != "clouds"] + [dict(part="clouds", how="inferred", source="your photo",
                          detail="hardly any sky in the frame; " + ("no sun and shade on anything, so overcast" if sky.cover > 0.9 else "sun and shade on things, so the sun was out") + "; the clouds are made up")]
    elif sky is not None:
        name = dict(heap="heaped", sheet="layered", flock="small high", veil="thin high")[sky.kind]
        doc["receipt"] = [r for r in doc["receipt"] if r["part"] != "clouds"] + [dict(part="clouds", how="inferred", source="your photo",
                          detail=f"those in the frame are its own, {100 * sky.cover:.0f}% of its sky; {name} cloud like them is made up all round")]
    from . import calm
    still = w.data.setdefault("calm", {})
    had = still.pop(ident, None)
    if fit.confidence not in ("low", "none") and above is not None and named is not None:
        got = calm.read(w, replace(fit.camera, k1=0.0), straight, above, people=who, named=named)
        if got:
            still[ident] = got
            print("  a breeze ripples the water, as it does in the photo" if got["slope"] is None else
                  f"  the water mirrors as it does in the photo: ripples lean {math.degrees(math.atan(got['slope'])):.1f}°")
    if still:
        calm.lay(w, doc)
    if still or had:
        save(w, out)
    bundle.lends(w, doc["photos"])
    (out / "world.json").write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False, default=float))
    c = fit.camera
    how = f"{fit.street:.0%} of the roof lines found" if fit.street is not None else f"median {fit.median_px or 0:.1f} px of {solve.WORK}"
    print(f"\n{path.name}: {fit.method}, confidence {fit.confidence}, {how}")
    print(f"  bearing {c.yaw % 360:.1f}°, tilt {c.pitch:.1f}°, roll {c.roll:.1f}°, {c.hfov:.0f}° across, {fit.moved_m:.1f} m from the given spot")
    if s.bearing is not None and fit.confidence != "low" and abs((c.yaw - s.bearing + 180) % 360 - 180) > 15:
        print(f"  the phone's compass said {s.bearing:.0f}°; the place itself says {c.yaw % 360:.0f}°")
    print(f"  look at {out / f'check-{ident}.jpg'}: the drawn lines should sit on the photo's own")
    if fit.rough_ground and fit.confidence == "medium":
        print(f"  the ground here was only measured every {fit.survey_m:.0f} m, so the eye may be some metres too high or low, however well the far lines sit")
        print("  to settle it, pin something within 400 m of the camera: a point on a shoreline or the foot of a building, --pin \"LAT,LON=x,y\"")
    if fit.confidence in ("low", "none"):
        print("  NOT LOCKED. Find two or more landmarks in the photo and pin them: --pin \"Name=x,y\" (pixels in the photo)")
        lm = landmarks(w)
        if lm:
            print("  landmarks here: " + ", ".join(p["name"] for p in sorted(lm, key=lambda p: math.hypot(p["x"], p["z"]))[:24]))
    return fit


def _fronts(w, ident: str, fit, image, up: dict | None, above, people, then, old: bool, chart: dict | None = None) -> bool:
    """What this photo shows of the buildings. True if that changes them."""
    from . import build, fronts, geo
    every = w.data.setdefault("fronts", {})
    had = every.pop(ident, None)
    if any("gone" in t or "height" in t or "towers" in t for t in (had or {}).values()):
        build.restand(w)  # what it took away before has to stand again to be looked at
    if not w.data.get("footprints"):
        return False
    u = up or (dict(above=above, free=np.ones(above.shape, np.float32), near=None, share=0.0, camera=fit.camera.scaled(above.shape[1])) if above is not None else None)
    t = fronts.read(w, fit.camera, image, u, people, geo.sun(w.frame.lat, w.frame.lon, then)[:2], old, chart)
    for key, some in fronts.towers(w, u).items():
        t.setdefault(key, {})["towers"] = some
    from . import buildings
    eras, was = w.data.setdefault("eras", {}), buildings.era(w)
    eras[ident] = then.year if old else 9999
    if not t and not had and was == buildings.era(w):
        return False
    if t:
        every[ident] = t
        say = [(sum("wall" in q for q in t.values()), "painted as the photo has them"), (sum("bay" in q for q in t.values()), "with their windows counted"),
               (sum("height" in q for q in t.values()), "made as tall as it shows them"), (sum("towers" in q for q in t.values()), "with a tower measured in it"), (sum("gone" in q for q in t.values()), "taken away")]
        print("  buildings: " + ", ".join(f"{n} {what}" for n, what in say if n))
    build.restand(w)
    return True


def _clear(w, ident: str, up: dict | None, old: bool = False, image=None, today: bool = False, named=None) -> bool:
    """Take away what grows only by guesswork where this photo sees past it. True if that changes the world. `today`: it was taken at the world's own time of the year."""
    gone = w.data.setdefault("gone", {})
    had = gone.pop(ident, None)
    if up is None:
        return had is not None
    from . import library, needles, stipple, treetops, unfold
    T = w.data["trees"]
    lost = unfold.gone(up, T, (w.data.get("scans") or [None])[0] is not None, old) if len(T) else np.zeros(0, bool)
    if old:
        from . import flats
        lost |= flats.bared(w, ident, T)
    gone[ident] = dict(trees=lost, low=unfold.bare(up, w), over=unfold.overlooked(up, w), bushes=unfold.bushes(up, w, image=image) if not old else [], ceiling=unfold.ceiling(up, w))
    if not old and len(bed := unfold.reeds(up, w, image)):
        near = gone[ident]["bushes"]
        if len(near):
            near = near[np.min(np.hypot(near[:, None, 0] - bed[None, :, 0], near[:, None, 1] - bed[None, :, 1]), 1) > 1.0]
        gone[ident].update(bushes=near, reeds=bed)
        print(f"  a bed of reeds at the water's edge, {np.median(bed[:, 2]):.1f} m tall")
    from . import touches
    gone[ident]["set"], wrong = touches.in_front(w.data.get("touches") or [], ident, up["camera"], lambda x, z: w.height(x, z, "ground"))
    for line in wrong:
        print(f"  {line}")
    if old and len(T):  # the woods of its own day
        share, lost = unfold.as_they_were(up, T, lost, image=image)
        gone[ident].update(trees=lost, share=share, stood=unfold.as_they_stood(up, w, T[~lost], image, share=share[~lost]) if image is not None else None)
        if (n := len(gone[ident]["stood"] if image is not None else ())):
            print(f"  {n} trees put back where the photo shows a wood and none stands now")
        if image is not None and len(low := stipple.grown(up, w, T, image)):
            gone[ident]["stood"] = np.concatenate([gone[ident]["stood"], low])
            print(f"  {len(low)} bushes on open ground, each where the photo has it")
        if image is not None:  # none stands in the light of a glade
            open_, q = unfold.glades(image, up["free"].shape, up.get("river")), gone[ident]
            then_ = T.copy()
            then_[:, 3] *= share
            k = np.where(lost, 1, unfold.below_the_light(up, then_, open_))
            lost, share = lost | (k == 0), np.where(k > 0, share * k, share)
            k2 = unfold.below_the_light(up, q["stood"], open_)
            q["stood"][:, 3] *= k2
            q["stood"][:, 4] *= np.sqrt(k2)
            q.update(trees=lost, share=share, stood=q["stood"][k2 > 0])
            print(f"  {int((k < 1).sum() + (k2 < 1).sum())} trees and bushes make way for the open ground the photo shows behind them")
        if (n := int((share < .97).sum())):
            print(f"  {n} trees no taller than they were then, {share[share < .97].mean():.0%} of today on average")
    print(f"  {int(lost.sum())} trees taken away where the photo sees past them")
    if not old and named is not None and len(T) and up.get("above") is not None and (w.data.get("scans") or [None])[0] is None:  # (a laser knows it to the hand's breadth)
        by = treetops.grown(up, np.where(lost[:, None], 0, T), named)
        if by is not None and (much := by[np.abs(by - 1) > .1]).size:
            gone[ident]["tops"] = by
            print(f"  {much.size:,} trees made {np.median(much):.1f} times as tall, by the line the wood draws against the sky")
    if image is not None and len(T):  # needles or leaves, as the photo has them
        q, more = gone[ident], gone[ident].get("stood")
        now = treetops.lay(w, T).copy()
        if "share" in q:
            now[:, 4] *= unfold.slim(q["share"], T[:, 3], T[:, 4])
            now[:, 3] *= q["share"]
        now[lost, 3] = 0
        every = now if more is None else np.concatenate([now, more])
        told, new = needles.tell(up, every, image, w.data.get("library") or [], light=old)
        if new.any():
            at = np.flatnonzero(new[:len(T)] & ~lost)
            q["kinds"] = dict(at=at, look=np.column_stack([T[at, 4] * told[at, 4] / np.maximum(every[at, 4], 1e-3), told[at][:, [5, 6, 7, 8, 11]]]).astype(np.float32))
            if more is not None:
                q["stood"] = told[len(T):]
            print(f"  {int((told[:, 11] != every[:, 11]).sum())} trees given needles or leaves, as the photo has them")
        if today and not old and (w.when.month - 1 + (6 if w.frame.lat < 0 else 0)) % 12 in (7, 8, 9, 10) and (far := needles.turned(up, told, image, w.data.get("library") or [], library.assets(), w.origin_elevation)):
            q["turned"] = far
            print(f"  the woods are {far[0]:.0%} into their autumn colours, as in the photo")
    if old and image is not None and len(T):
        q = gone[ident]
        more = unfold.thicket(up, w, told, w.data.get("library") or [])
        if len(more := more[unfold.below_the_light(up, more, open_) == 1]):
            q["stood"] = np.concatenate([q["stood"], more])
            print(f"  {len(more)} second stems and brush at their feet, for young woods")
        if len(edge := unfold.along_the_edge(up, w, np.concatenate([T[~q["trees"]], q["stood"]]), image)):  # (their kind is told by their outline, so after the needles)
            q["stood"] = np.concatenate([q["stood"], edge])
            print(f"  {len(edge)} trees and bushes on the near bank, as tall as their line across the water")
    if len(T):
        more, room, wrong = touches.trees_in(w.data.get("touches") or [], ident, up["camera"], lambda x, z: w.height(x, z, "ground"), T, w.data.setdefault("library", []))
        for line in wrong:
            print(f"  {line}")
        if len(more):
            had = gone[ident].get("stood")
            gone[ident].update(trees=gone[ident]["trees"] | room, stood=more if had is None else np.concatenate([had, more]))
            print(f"  {len(more)} trees by hand where the photo has them")
    return True


def _f35(path):
    from PIL import ExifTags, Image
    return float(Image.open(path).getexif().get_ifd(ExifTags.IFD.Exif).get(ExifTags.Base.FocalLengthIn35mmFilm) or 28)


def _ask_others(w, a) -> None:
    """What colour things here really are, from the photos of others. The world does without if they can't be had."""
    from . import witness
    from .net import Unavailable
    if a.no_others:
        return
    if not a.others:
        print("  asking photos on Wikimedia Commons what color things are here; a minute or two, and --no-others leaves it out", flush=True)
    try:
        if witness.gather(w, a.others) < 3:
            print("  too few photos by others here to check the colours by")
    except Unavailable as e:
        print(f"  colours not checked against others' photos: {e}")


def _meant(at: tuple[float, float]) -> tuple[float, float]:
    from . import earth, overlook, shifted
    from .net import Unavailable
    try:
        if earth.near(*at):
            return at
        at = shifted.meant(*at)
        if view := overlook.lot(*at):
            print(f"  this is the car park of {view[0]}: the world stands at the lookout itself (say --here to have it where you said)")
            at = view[1:]
        return at
    except (Unavailable, OSError):
        return at


def _overlook(at: tuple[float, float], alone: bool) -> dict | None:
    """Where one sees the mountain from whose own top was given; nobody has made a place of it yet."""
    from . import earth, overlook
    from .net import Unavailable
    if not alone and earth.near(*at):
        return None
    try:
        seen = overlook.find(*at) or overlook.bridge(*at) or overlook.stronghold(*at) or overlook.bay(*at)
    except (Unavailable, OSError):  # the world is built without knowing
        return None
    if seen:
        print(f"  this is {'on' if seen.get('bridge') else 'open water a way from' if seen.get('bay') else 'inside' if seen.get('walls') else 'the top of'} {seen['name']}: the world stands where it is seen from, {seen['off'] / 1000:.1f} km off at {seen['at'][0]},{seen['at'][1]}{', a viewpoint on the map' if seen['viewpoint'] else ''}. For one on the spot itself add --here", flush=True)
    return seen


def make(a):
    from . import build, bundle, photo
    if a.photo and not a.at and not Path(a.photo).exists() and re.match(r"-?\d+(\.\d+)?,\s*-?\d", a.photo):  # a place where a photo would go
        a.at, a.photo = _place(a.photo), None
    s = photo.read(a.photo) if a.photo else None
    at = a.at or ((s.lat, s.lon) if s and s.lat is not None else None)
    if at is None:
        sys.exit(f"{a.photo or 'This'} does not say where it was taken. Find out (ask, or work it out from what it shows) and pass --at LAT,LON")
    look = a.bearing if a.bearing is not None else (s.bearing if s else None)
    if a.at and not getattr(a, "here", False) and not getattr(a, "alone", False):
        at = _meant(at)
    seen = None if s or look is not None or getattr(a, "stand", None) or getattr(a, "here", False) else _overlook(at, getattr(a, "alone", False))
    if seen:
        at, look = seen["at"], seen["bearing"]
    t = a.when or (datetime.fromisoformat(s.utc) if s and s.utc else None)
    if t is None and not s and (look is None or seen) and not getattr(a, "alone", False):  # the hour that people chose for this very place
        from . import earth
        if q := next((q for q in reversed(earth.near(*at)) if (q.get("view") or {}).get("when")), None):
            t = datetime.fromisoformat(q["view"]["when"])
            print(f"  no hour was asked for: {q['name']} as the shared world shows it, {t.day} {t:%B %Y, %H:%M}")
    if t is None and s and (t := _winter(Path(a.photo), at[0])):
        print(f"  the photo has lost its date, and snow lies in it: {t.day} {t:%B %Y} (say --when if you know it)")
    when, chosen = _local(*at, t), False
    if t is None and not s:  # nobody has said when: a real day with weather worth seeing the place in
        from .sources import weather
        if day := weather.fair(*at, when):
            when, chosen = day, True
            print(f"  no hour was asked for: a fair day it really had, {when.day} {when:%B %Y}")
    stand = getattr(a, "stand", None)
    kept, mark = getattr(a, "gathered", None), [*at, when.isoformat(), look, bool(a.no_lidar), [str(q) for q in a.ground or []], *([list(stand)] if stand else [])]
    if kept and kept.is_file() and (d := store.read(kept))["_mark"] == mark:
        from . import geo
        w = build.World(**{**{k: v for k, v in d.items() if k[0] != "_"}, "frame": geo.Frame(*at)})
    else:
        w = build.gather(*at, when, look, use_lidar=not a.no_lidar, own=a.ground, chosen=chosen, stand=stand)
        if kept:
            store.write(kept, {**{k: v for k, v in w.__dict__.items() if k[0] != "_"}, "frame": at, "_mark": mark})
    w.data["wall_files"] = [str(q) for q in getattr(a, "wall", None) or []]
    w.data["overlook"] = seen
    name = a.title or (seen or {}).get("name") or w.place.get("village") or w.place.get("locality") or w.place.get("county") or w.place.get("region") or "World"
    a.out = a.out or Path("worlds") / _slug(a.name or (Path(a.photo).stem if a.photo else name))
    out = Path(a.out)
    from . import touches
    w.data["touches"], wrong = touches.read(getattr(a, "touches", None) or out / "touches")
    if not getattr(a, "alone", False):
        from . import earth
        shared, places = earth.laid(*at, _there(*at, when))
        w.data["places"], w.data["asked"] = places, not s  # (with no photo, the spot itself is what somebody asked for)
        w.data["touches"] = shared + w.data["touches"]  # whoever builds the world has the last word
        for q in places:
            wrong += [f"{q['id']}, {line}" for line in q.get("lost") or []]
        if wrong:  # said at once as well as at the end: whoever wrote it need not wait for a whole world to see it
            print(f"  ATTENTION: {len(wrong)} touches are not as they should be and are left out: " + "; ".join(wrong), file=sys.stderr)
        if shared:
            who = list(dict.fromkeys(h for q in reversed(places) for h in q["by"]))
            w.note("put right by people who looked", "surveyed", "the shared world", f"{len(shared)} touches from {', '.join(q['name'] for q in reversed(places))}, by {', '.join(who)}")
            print(f"  from the shared world: {len(shared)} touches, by {', '.join(who)}")
    if getattr(a, "rock", None):
        w.data["told"] = {**(w.data.get("told") or {}), "rock": a.rock}
    if getattr(a, "beds", None):
        w.data["told"] = {**(w.data.get("told") or {}), "beds": a.beds}
    build.build(w)
    if a.houses:  # before the photo is looked at: what stands up in it is told from the houses behind it
        from . import houses
        houses.tell(w, houses.read(a.houses))
        build.restand(w)
    left = wrong + w.data.pop("touches_wrong", [])
    for line in left:
        print(f"  touch left out: {line}", file=sys.stderr)
    _ask_others(w, a)
    doc = bundle.write(w, out, a.title or name, precise=not a.coarse)
    save(w, out)
    (out / "left-out.json").write_text(json.dumps(left, ensure_ascii=False), encoding="utf-8")
    print(f"\n{out}: {doc['bytes'] / 1e6:.1f} MB")
    if a.photo:
        _solve(w, Path(a.photo), a)
        if a.houses:  # the photo may have taken some away, and what stood there before them can be told of too
            _tell(w, a.houses, out)
    print(f"\nopen it: python -m photocopy view {out}")


def add(a):
    w = load(a.out)
    for p in a.photo:
        _solve(w, Path(p), a)


def nearby(a):
    """Photos others took here and gave away, each lined up from its own spot, with its credit. Only those that lock are kept."""
    import copy

    from .net import Unavailable
    from .sources import commons
    w = load(a.out)
    doc = json.loads((a.out / "world.json").read_text())
    found = commons.near(w.frame.lat, w.frame.lon, a.reach)
    have = {p.get("url") for p in doc["photos"]}
    took = [(p["pose"]["position"][0], p["pose"]["position"][2], p["pose"]["yaw"] % 360) for p in doc["photos"]]
    pick = commons.choose([p for p in found if p.page not in have], w.frame, a.most * 3, took)
    print(f"{len(found)} photos on Wikimedia Commons within {a.reach:.0f} m that anybody may use; trying up to {len(pick)}")
    good, shut = 0, 0
    for p in pick:
        if good == a.most or shut == 2:
            break
        b = copy.copy(a)
        b.title, b.credit, b.licence, b.url, b.strict, b.strangers = p.title, p.credit, p.licence, p.page, True, True
        b.accuracy = 12 if p.bearing is not None else 40
        try:
            file = commons.fetch(p, a.out / "commons")
        except (Unavailable, OSError) as e:
            print(f"  {p.title}: {e}")
            shut += 1
            continue
        try:
            good += _solve(w, file, b).confidence not in ("low", "none")
        except Exception as e:  # one bad picture should not cost the rest
            print(f"  {p.title}: {type(e).__name__}: {e}")
    print(f"\n{good} lined up. Their makers are named on each")


def album(a):
    """A folder of photos into as few worlds as will hold them, each lined up from its own spot."""
    import copy

    from . import atlas, build, bundle, photo
    shots, lost = [], []
    for p in atlas.photos_in(a.photo):
        try:
            s = photo.read(p)
        except OSError:
            continue
        s.path = p
        (shots if s.lat is not None else lost).append(s)
    if not shots:
        sys.exit("none of these photos say where they were taken; give each its place with: make PHOTO --at LAT,LON")
    groups = atlas.sort(shots)
    print(f"{len(shots)} photos in {len(groups)} places" + (f"; {len(lost)} have no location and were left out: " + ", ".join(s.path.name for s in lost[:8]) if lost else ""))
    a.out.mkdir(parents=True, exist_ok=True)
    loose = []
    for i, g in enumerate(groups):
        la, lo = sum(s.lat for s in g) / len(g), sum(s.lon for s in g) / len(g)
        g.sort(key=lambda s: s.utc or "")
        out = a.out / f"{la:.4f}_{lo:.4f}".replace("-", "m").replace(".", "p")
        print(f"\n[{i + 1} of {len(groups)}] {len(g)} photo{'s' if len(g) > 1 else ''} at {la:.5f},{lo:.5f}")
        try:
            if not (out / "build.pkl").is_file():
                w = build.gather(la, lo, _local(la, lo, datetime.fromisoformat(g[0].utc) if g[0].utc else None), g[0].bearing if len(g) == 1 else None)
                build.build(w)
                _ask_others(w, a)
                bundle.write(w, out, w.place.get("village") or w.place.get("locality") or w.place.get("county") or w.place.get("region") or "World")
                save(w, out)
            w = load(out)
            have = {p["id"] for p in json.loads((out / "world.json").read_text())["photos"]}
            for s in g:
                if _ident(s.path) in have:
                    continue
                b = copy.copy(a)
                b.out = out
                if _solve(w, s.path, b).confidence in ("low", "none"):
                    loose.append((out, s.path))
        except Exception as e:  # one bad place should not cost the rest of the album
            print(f"  left out: {type(e).__name__}: {e}")
    if loose:
        print("\nplaced only roughly; pin two landmarks in each to lock it:")
        for out, p in loose:
            print(f"  python -m photocopy add {out} {p} --pin \"Name=x,y\" --pin \"Name=x,y\"")
    print(f"\nopen the map: python -m photocopy view {a.out}")


def show_landmarks(a):
    w = load(a.world)
    for p in sorted(landmarks(w), key=lambda p: math.hypot(p["x"], p["z"])):
        d = math.hypot(p["x"], p["z"])
        print(f"{p['name']:40s} {d / 1000:7.2f} km  bearing {math.degrees(math.atan2(p['x'], -p['z'])) % 360:5.1f}°")


def make_plate(a):
    from . import photo, plate
    w, s, im = load(a.out), photo.read(a.photo), photo.load(a.photo)
    at = a.at or ((s.lat, s.lon) if s.lat is not None else (w.frame.lat, w.frame.lon))
    bearing = a.bearing if a.bearing is not None else s.bearing
    f = photo.vfov_from_35(a.f35 or _f35(a.photo), im.width, im.height)
    hfov = math.degrees(2 * math.atan(math.tan(math.radians(f) / 2) * im.width / im.height))
    to = a.out / f"plate-{_ident(a.photo)}.jpg"
    plate.draw(w, im, tuple(float(v) for v in w.frame.xz(*at)), bearing, hfov, landmarks(w), a.eye).save(to, quality=90)
    print(f"{to}\nfind two or three of the drawing's things in the photo, read their pixels off the grid, then:")
    print(f"  python -m photocopy add {a.out} {a.photo} --pin \"Name=x,y\" --pin \"Name=x,y\"")


def view(a):
    from . import serve
    serve.run(Path(a.world), a.port)


def still(a):
    from . import still as st
    if not (a.world / "world.json").is_file():
        sys.exit(f"{a.world} is not a world")
    views = a.view or ["photo" if json.loads((a.world / "world.json").read_text())["photos"] else "view=1"]
    out = a.out or Path(f"{a.world.resolve().name}.jpg")
    out.parent.mkdir(parents=True, exist_ok=True)
    bad = 0
    for i, got in enumerate(st.take(a.world, views, a.size, a.samples, soft=a.soft)):
        f = out if len(views) == 1 else out.with_stem(f"{out.stem}-{i + 1}")
        if isinstance(got, bytes):
            f.write_bytes(got)
            print(f"{f}  ({views[i]})")
        else:
            bad += 1
            print(f"{views[i]}: {got}", file=sys.stderr)
    if bad:
        sys.exit(1)


def _tell(w, file: Path, out: Path):
    from . import build, bundle, houses
    for line in houses.tell(w, houses.read(file)):
        print("  " + line, file=sys.stderr)
    build.restand(w)
    doc = json.loads((out / "world.json").read_text())
    bundle.write(w, out, doc["title"], doc["id"], doc["photos"], precise=doc["anchor"]["precise"])
    save(w, out)
    print(f"{len(w.data['fronts']['told'])} houses stand as you say")


def tell_houses(a):
    """Lay the fronts a photo shows flat, to be looked at; or stand the houses again as somebody who has looked says they are."""
    from PIL import Image

    from . import houses
    from .camera import Camera
    w = load(a.world)
    doc = json.loads((a.world / "world.json").read_text())
    if a.sheet:
        d = next((p for p in doc["photos"] if a.photo in (None, p["id"])), None)
        if d is None:
            sys.exit("this world has no such photo")
        q = d["pose"]
        cam = Camera(d["width"], d["height"], *q["position"], q["yaw"], q["pitch"], q["roll"], d["height"] / 2 / math.tan(math.radians(q["vfov"]) / 2))
        keys = houses.sheet(w, cam, np.array(Image.open(a.world / d["file"]).convert("RGB")), a.sheet)
        print(f"{a.sheet}: {len(keys)} fronts, a line at the side every metre, the key of its house over each")
        print("write what you see of each into a file, and give it to `photocopy houses WORLD FILE.json`. The words it knows:")
        for k, v in houses.WORDS.items():
            print(f"  {k:9} {v}")
    if a.file:
        _tell(w, a.file, a.world)


def show_dossier(a):
    """The sheet of facts: of a built world, or in some ten seconds of any place on Earth."""
    from . import dossier
    if a.world:
        w = load(a.world)
    elif a.at:
        w = dossier.scout(*a.at, _local(*a.at, a.when))
    else:
        sys.exit("which place? A world, or --at LAT,LON")
    if a.json:
        print(_facts(w))
    else:
        print(dossier.brief(w))


def show_review(a):
    """Where a careful look at a built world pays most, with real photos beside it."""
    from . import review
    from . import still as st
    w = load(a.world)
    shots = []
    if a.draw:
        at = a.world / "review"
        at.mkdir(exist_ok=True)
        for i, got in enumerate(st.take(a.world, [f"view={k + 1}" for k in range(a.draw)], (960, 640), 4)):
            if isinstance(got, bytes):
                shots.append(at / f"view-{i + 1}.jpg")
                shots[-1].write_bytes(got)
    print(review.sheet(w, a.world, a.most, shots, not a.no_photos))


def show_folk(a):
    from . import folk, folk_show
    if a.world:
        w = load(a.world)
        w.when = _local(w.frame.lat, w.frame.lon, a.when) if a.when else w.when
    elif a.at:
        w = folk_show.glance(*a.at, _local(*a.at, a.when))
    else:
        sys.exit("give a world, or a place with --at")
    q = folk.gather(w)
    print(folk_show.told(q))
    if a.map:
        folk_show.picture(w, q).save(a.map)


def cliff(a):
    """photocopy cliff: the real rock of a place, out of many photos of it or a laser scan."""
    from . import crag, geo
    try:
        import contourpy  # noqa: F401
        if a.photos:
            import pycolmap  # noqa: F401
    except ImportError:
        sys.exit("this needs one more package: pip install 'photocopy-3d[cliffs]'")
    if a.photos and not a.photos.is_dir():
        sys.exit(f"{a.photos} is not a folder of photos")
    if a.scan and not a.scan.is_file():
        sys.exit(f"there is no file {a.scan}")
    where = a.place
    if Path(where).is_dir():
        d = load(Path(where)).frame
        lat, lon = d.lat, d.lon
    else:
        lat, lon = _place(where)
    frame = geo.Frame(lat, lon)
    survey = crag.survey(frame, a.reach, a.ground)
    if a.scan:
        from . import scan
        out = a.out or (Path(where) / "rock" if Path(where).is_dir() else Path("rock"))
        try:
            faces = scan.recover(a.scan, out, frame, survey, cell=a.cell or .25, credit={"license": a.license} if a.license else None)
        except ValueError as e:
            sys.exit(str(e))
        if not faces:
            sys.exit("the scan reaches no cliff that the survey knows")
        print(f"{len(faces)} walls and {sum(int((f.data['many'] > 0).sum()) * f.cell ** 2 for f in faces):.0f} square metres of measured rock in {out}")
        return
    credits = {}
    f = a.photos / "credits.json"
    if f.is_file():
        credits = {c["file"]: {k: v for k, v in c.items() if k != "file"} for c in json.loads(f.read_text())}
    out = a.out or (Path(where) / "rock" if Path(where).is_dir() else Path("rock"))
    faces = crag.recover(a.photos, out, frame, survey, cell=a.cell or .1, credits=credits)
    if not faces:
        sys.exit("no cliff could be recovered: it takes several photos of the same rock from different spots, at least three of which know where they were taken")
    print(f"{len(faces)} walls and {sum(int((f.data['sure'] > .4).sum()) * f.cell ** 2 for f in faces):.0f} square metres of real rock in {out}")


def show_library(a):
    from . import library
    rows = library.belongs(*a.at, a.elevation) if a.at else [dict(asset=k, exact=True, **{q: v[q] for q in ("name", "latin", "look", "h", "r", "size")}) for k, v in library.assets().items()]
    if a.find:
        like = a.find.lower()
        rows = [r for r in rows if like in f"{r['name']} {r['latin']} {r['asset']} {' '.join(library.assets().get(r['asset'], {}).get('for', []))}".lower()]
    if a.json:
        print(json.dumps(rows, ensure_ascii=False, indent=1))
    else:
        for r in rows:
            shares = "  ".join(f"{k} {r[k]:4.0%}" for k in ("land", "river", "town")) + "   " if a.at else f"{r['h']:3} m   "
            print(f"{shares}{r['name']} ({r['latin']})" + ("" if r["exact"] else f", planted as {library.assets()[r['asset']]['name']}" if r["asset"] else ", grown from its outline"))
    if a.glb:
        a.glb.mkdir(parents=True, exist_ok=True)
        for k in dict.fromkeys(r["asset"] for r in rows if r["asset"]):
            n = library.glb(k, a.glb / f"{k}.glb", sprays=a.sprays, leaves=a.leaves)
            print(f"{a.glb / k}.glb: {n:,} triangles", file=sys.stderr)


def main(argv=None):
    if os.name == "nt" and argv is None and not sys.flags.utf8_mode:  # every file here is UTF-8, and Windows takes them for its own code page
        os.environ["PYTHONUTF8"] = "1"
        sys.exit(subprocess.run([sys.executable, "-m", "photocopy", *sys.argv[1:]]).returncode)
    p = argparse.ArgumentParser(prog="photocopy", description="Turn any photo into the real place in 3D.")
    p.add_argument("--version", action="version", version=__version__)
    sub = p.add_subparsers(dest="cmd", required=True)

    def camera_options(q):
        g = q.add_argument_group("the camera, where the photo doesn't say or says it wrong")
        g.add_argument("--bearing", type=float, help="compass bearing it faced, degrees")
        g.add_argument("--f35", type=float, help="35 mm equivalent focal length")
        g.add_argument("--vfov", type=float, help="vertical field of view, degrees")
        g.add_argument("--tilt", type=float, help="how far up it looked, degrees. With this the camera is taken as given, and nothing is worked out")
        g.add_argument("--roll", type=float, default=0.0, help="how far it was turned clockwise, degrees; goes with --tilt")
        g.add_argument("--uncropped", type=lambda s: tuple(int(v) for v in s.split("x")), help="the frame's size before it was cropped, e.g. 5712x4284")
        g.add_argument("--eye", type=float, default=1.6, help="lens height above the ground, metres")
        g.add_argument("--accuracy", type=float, help="how far out the given spot may be, metres")
        g.add_argument("--pin", action="append", help="'Name=x,y' or 'lat,lon[,height]=x,y' or 'skyline BEARING=x,y': a landmark and its pixel in the photo; repeat")
        g.add_argument("--sky", help="mask image, white where the photo is sky")
        g.add_argument("--ignore", help="mask image, white over people and other things that are not the place")
        g.add_argument("--straightened", action="store_true", help="its perspective was straightened while editing (uprights made upright, a side pulled out): find by how much, and take it back")
        g.add_argument("--lens", action="store_true", help="also work out the lens's distortion")
        g.add_argument("--shutter", type=float, metavar="SECONDS", help="how long the shutter stood open, if the photo does not say: half a second or more is shown as it was, with streaks and smooth water")
        g.add_argument("--old", action="store_true", help="a historical photo: things may have changed")
        g.add_argument("--clouds", choices=("heap", "sheet", "flock", "veil"), help="the sort in the photo, if the guess is wrong: heaped, layered, small high dapples, or thin ice only")
        g = q.add_argument_group("people in the photo, who go on standing in the place")
        g.add_argument("--people", help="your own mask of them, white over people")
        g.add_argument("--people-at", type=float, help="how far from the camera they stand, metres")
        g.add_argument("--no-people", action="store_true", help="do not look for people")
        q.add_argument("--others", type=Path, metavar="FOLDER", help="photos of the same place by other people, to learn its true colours from, instead of asking Wikimedia Commons")
        q.add_argument("--no-others", action="store_true", help="do not look at openly licensed photos others took near by for the true colours of the place")
        q.add_argument("--flat", action="store_true", help="leave the photo a flat picture; do not stand up what it shows")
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
    q.add_argument("--ground", type=Path, action="append", metavar="FILE.tif", help="a survey of the bare ground you have yourself, as a GeoTIFF; it goes before every other (repeat for more tiles)")
    q.add_argument("--wall", type=Path, action="append", metavar="FILE.npz", help="a cliff's face as it was matched across many photos (repeat for more)")
    q.add_argument("--beds", type=lambda s: tuple(float(v) for v in s.split(",")), metavar="DIP,TOWARD", help="how the rock's beds stand, where they were folded: degrees from level, and the compass bearing they go down to")
    q.add_argument("--rock", choices=("granite", "limestone", "karst", "sandstone", "basalt", "gneiss", "slate", "turbidite", "conglomerate", "tuff", "chalk"), help="the kind of rock the cliffs are made of, where the world's rock map has it wrong")
    q.add_argument("--touches", type=Path, metavar="FOLDER", help="corrections to lay over the build, if not in the world's own touches/ (photocopy/touches.py says what they can be)")
    q.add_argument("--houses", type=Path, metavar="FILE.json", help="what you have seen of some of the houses, to stand them by from the start (the words `photocopy houses` knows)")
    q.add_argument("--alone", action="store_true", help="leave out what others have put right here (the shared world, earth/)")
    q.add_argument("--gathered", type=Path, metavar="FILE", help="keep there what was fetched of the place, or begin with what is kept there: the next build of the same spot and hour is some minutes shorter")
    q.add_argument("--stand", type=_place, metavar="LAT,LON", help="where one looks at the place from, if not from its middle; goes with --bearing, and has the finest ground lie between the two")
    q.add_argument("--here", action="store_true", help="stay on the very spot: on a mountain given by its own position, not where it is seen from; and in China where it was typed, though maps there lay their pins off")
    q.add_argument("--coarse", action="store_true", help="round the world's latitude and longitude to about a kilometre")
    camera_options(q)
    q.set_defaults(fn=make)

    q = sub.add_parser("add", help="line more photos up with a world you built")
    q.add_argument("out", type=Path, metavar="WORLD")
    q.add_argument("photo", nargs="+")
    q.add_argument("--at", type=_place, metavar="LAT,LON", help="where it was taken, if the photo does not say")
    camera_options(q)
    q.set_defaults(fn=add)

    q = sub.add_parser("nearby", help="line up openly licensed photos others took here, from Wikimedia Commons")
    q.add_argument("out", type=Path, metavar="WORLD")
    q.add_argument("--most", type=int, default=4, help="how many to keep")
    q.add_argument("--reach", type=float, default=400, help="how far from the middle of the world to look, metres")
    camera_options(q)
    q.set_defaults(fn=nearby)

    q = sub.add_parser("album", help="a folder of photos into a map of places to jump between")
    q.add_argument("photo", nargs="+", type=Path, help="photos, or folders of them")
    q.add_argument("--out", type=Path, default=Path("worlds"))
    camera_options(q)
    q.set_defaults(fn=album)

    q = sub.add_parser("landmarks", help="named things a photo can be pinned to")
    q.add_argument("world", type=Path)
    q.set_defaults(fn=show_landmarks)

    q = sub.add_parser("plate", help="draw a photo over what stands round its spot, to find landmarks to pin")
    q.add_argument("out", type=Path, metavar="WORLD")
    q.add_argument("photo", type=Path)
    q.add_argument("--at", type=_place, metavar="LAT,LON")
    camera_options(q)
    q.set_defaults(fn=make_plate)

    q = sub.add_parser("view", help="open a world, or a folder of worlds as a map")
    q.add_argument("world", type=Path)
    q.add_argument("--port", type=int, default=4173)
    q.set_defaults(fn=view)

    q = sub.add_parser("houses", help="lay the house fronts in a photo flat to look at, and stand the houses again as you say they are")
    q.add_argument("world", type=Path)
    q.add_argument("file", nargs="?", type=Path, metavar="FILE.json", help="what you saw, a list with an entry for each house")
    q.add_argument("--sheet", type=Path, metavar="FILE.jpg", help="draw the fronts there, square on and with a metre rule; also says which words a file may use")
    q.add_argument("--photo", metavar="ID", help="which photo, if the world has more than one")
    q.set_defaults(fn=tell_houses)

    q = sub.add_parser("still", help="fine pictures of a world, saved to files with no window open")
    q.add_argument("world", type=Path)
    q.add_argument("--view", action="append", metavar="WORDS", help="where from: 'photo', 'photo=ID', 'view=2', 'beside=elk' (an animal that is there) or 'at=x,y,z,yaw,pitch,vfov', then how far aside: right= up= back= (metres), "
                   "over= (metres above the ground), turn= down= vfov= (degrees), hour=, later= (seconds on, for whatever moves), lay=1 (the photo on the place), colours=photo, life=off (no animals); repeat for more")
    q.add_argument("--out", type=Path, metavar="FILE.jpg", help="more than one view: FILE-1.jpg, FILE-2.jpg ...")
    q.add_argument("--size", type=lambda s: tuple(int(v) for v in s.split("x")), default=(1920, 1200), metavar="WxH")
    q.add_argument("--samples", type=int, default=24, help="how many times each pixel is drawn")
    q.add_argument("--soft", action="store_true", help="draw without a graphics card: slow, and the same picture")
    q.set_defaults(fn=still)

    q = sub.add_parser("dossier", help="what is known of a place before anybody looks: walls, roofs, roads, rock, plants, each with how sure it is; of a built world, or in ten seconds of any place on Earth")
    q.add_argument("world", nargs="?", type=Path)
    q.add_argument("--at", type=_place, metavar="LAT,LON")
    q.add_argument("--when", type=_when, help="local time, e.g. 2025-07-15T16:30")
    q.add_argument("--json", action="store_true", help="every number, for a program")
    q.set_defaults(fn=show_dossier)

    q = sub.add_parser("review", help="where a careful look at a world pays most: what fills the picture and is least sure, beside real photos from round there")
    q.add_argument("world", type=Path)
    q.add_argument("--most", type=int, default=8, help="how many things to ask about")
    q.add_argument("--draw", type=int, default=0, metavar="N", help="also draw the world's N best views, to look at beside the photos")
    q.add_argument("--no-photos", action="store_true", help="don't ask Wikimedia Commons")
    q.set_defaults(fn=show_review)

    q = sub.add_parser("folk", help="who would be about in a place, what they do and where; of a built world, or of any place without building it")
    q.add_argument("world", nargs="?", type=Path)
    q.add_argument("--at", type=_place, metavar="LAT,LON")
    q.add_argument("--when", type=_when, help="local time, e.g. 2025-07-15T16:30")
    q.add_argument("--map", type=Path, metavar="PNG", help="also draw them on a plan of the place")
    q.set_defaults(fn=show_folk)

    q = sub.add_parser("cliff", help="the real rock of a cliff, its shape and its own colour, out of many photos of it or a laser scan")
    q.add_argument("place", metavar="WORLD or LAT,LON")
    how = q.add_mutually_exclusive_group(required=True)
    how.add_argument("--scan", type=Path, metavar="FILE.las", help="a laser scan of the cliff, .las or .laz; it need not say where it was made")
    how.add_argument("--photos", type=Path, metavar="FOLDER", help="photos of the cliff by anybody, from as many spots as possible; a credits.json beside them says whose they are")
    q.add_argument("--reach", type=float, default=1000, help="how far from the middle to look for cliffs, metres")
    q.add_argument("--cell", type=float, help="how fine to lay the rock out, metres (0.1 from photos, 0.25 from a scan)")
    q.add_argument("--license", help="whose the scan is and on what terms, to be kept with the rock")
    q.add_argument("--ground", type=Path, action="append", metavar="FILE.tif", help="a survey of your own")
    q.add_argument("--out", type=Path)
    q.set_defaults(fn=cliff)
    q = sub.add_parser("library", help="the finished trees that come with Photocopy: list them, ask what belongs in a place, or take one out for another program")
    q.add_argument("at", nargs="?", type=_place, metavar="LAT,LON", help="what grows here, and what each is planted as")
    q.add_argument("--elevation", type=float, default=0.0, metavar="M", help="how high the place lies; the woods change with height")
    q.add_argument("--find", metavar="WORDS", help="only those whose name, Latin name or kin match")
    q.add_argument("--json", action="store_true", help="for programs")
    q.add_argument("--glb", type=Path, metavar="FOLDER", help="also write them there as .glb files, for Blender, Unity, Unreal, Godot or three.js")
    q.add_argument("--leaves", type=int, default=130_000, help="the most leaves a tree in those files may have, each of 4 triangles")
    q.add_argument("--sprays", type=int, help="the most twigs a tree in those files may have (at most 2800)")
    q.set_defaults(fn=show_library)

    from . import export, place, publish
    export.register(sub)
    place.register(sub, _place)
    publish.register(sub)

    argv = list(sys.argv[1:] if argv is None else argv)
    for i in range(len(argv) - 1, 0, -1):  # the southern half of the world begins with a minus sign, which is not a flag
        if argv[i - 1].startswith("--") and "=" not in argv[i - 1] and re.match(r"-\d", argv[i]):
            argv[i - 1:i + 1] = [f"{argv[i - 1]}={argv[i]}"]
    a = p.parse_args(argv)
    from .net import Unavailable
    try:
        a.fn(a)
    except Unavailable as e:
        sys.exit(f"photocopy could not reach a source it cannot do without: {e}")


if __name__ == "__main__":
    main()
