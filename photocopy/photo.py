"""What a photo already knows: where, when, which way, how wide."""

from __future__ import annotations

import math
import re
from dataclasses import asdict, dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

from PIL import ExifTags, Image, ImageOps

try:
    import pillow_heif
    pillow_heif.register_heif_opener()
except ImportError:
    pass

DIAGONAL_35 = math.hypot(36, 24)


@dataclass
class Shot:
    file: str
    width: int
    height: int
    lat: float | None = None
    lon: float | None = None
    altitude: float | None = None
    accuracy_m: float | None = None
    bearing: float | None = None  # compass, true north
    utc: str | None = None
    local: str | None = None
    clock: str = "missing"  # offset | gps | inferred | missing
    vfov: float | None = None
    fov_from: str = "assumed"  # exif35 | assumed
    camera: str | None = None
    shutter: float | None = None  # seconds

    def dict(self):
        return asdict(self)


def _deg(v, ref):
    d = float(v[0]) + float(v[1]) / 60 + float(v[2]) / 3600
    return -d if ref in ("S", "W") else d


def _num(v):
    try:
        return float(v)
    except (TypeError, ValueError, ZeroDivisionError):
        return None


def read(path: str | Path) -> Shot:
    path = Path(path)
    im = Image.open(path)
    ex = im.getexif()
    w, h = ImageOps.exif_transpose(im).size
    s = Shot(str(path), w, h)
    sub, gps = ex.get_ifd(ExifTags.IFD.Exif), ex.get_ifd(ExifTags.IFD.GPSInfo)
    G = {ExifTags.GPSTAGS.get(k, k): v for k, v in gps.items()}
    try:
        if "GPSLatitude" in G and "GPSLongitude" in G:
            la, lo = _deg(G["GPSLatitude"], G.get("GPSLatitudeRef")), _deg(G["GPSLongitude"], G.get("GPSLongitudeRef"))
            if math.isfinite(la) and math.isfinite(lo) and (la, lo) != (0.0, 0.0):
                s.lat, s.lon = la, lo
    except (TypeError, ValueError, ZeroDivisionError, IndexError):
        pass
    a = _num(G.get("GPSAltitude"))
    if a is not None:
        s.altitude = -a if G.get("GPSAltitudeRef") in (1, b"\x01") else a
    s.accuracy_m = _num(G.get("GPSHPositioningError"))
    s.bearing = _num(G.get("GPSImgDirection"))
    if s.bearing is not None and G.get("GPSImgDirectionRef") == "M" and s.lat is not None:
        s.bearing = None  # magnetic bearings need a field model; the solver starts from every direction instead
    s.shutter = _num(sub.get(ExifTags.Base.ExposureTime))
    s.camera = " ".join(str(v).strip("\x00 ") for v in (ex.get(ExifTags.Base.Make), ex.get(ExifTags.Base.Model)) if v) or None

    stamp = sub.get(ExifTags.Base.DateTimeOriginal) or ex.get(ExifTags.Base.DateTime)
    if isinstance(stamp, str) and re.match(r"\d{4}:\d\d:\d\d \d\d:\d\d:\d\d", stamp):
        t = datetime.strptime(stamp[:19], "%Y:%m:%d %H:%M:%S")
        s.local = t.isoformat()
        off = sub.get(ExifTags.Base.OffsetTimeOriginal) or sub.get(ExifTags.Base.OffsetTime)
        if isinstance(off, str) and re.match(r"[+-]\d\d:\d\d", off):
            o = timedelta(hours=int(off[1:3]), minutes=int(off[4:6])) * (-1 if off[0] == "-" else 1)
            s.utc, s.clock = (t - o).replace(tzinfo=timezone.utc).isoformat(), "offset"
        elif "GPSTimeStamp" in G and "GPSDateStamp" in G:
            try:
                hh, mm, ss = (float(v) for v in G["GPSTimeStamp"])
                d = datetime.strptime(str(G["GPSDateStamp"]).strip("\x00"), "%Y:%m:%d").replace(tzinfo=timezone.utc)
                s.utc, s.clock = (d + timedelta(hours=hh, minutes=mm, seconds=ss)).isoformat(), "gps"
            except (ValueError, TypeError):
                pass
        if s.utc is None and s.lon is not None:
            s.utc, s.clock = (t - civil_offset(s.lat, s.lon, t)).replace(tzinfo=timezone.utc).isoformat(), "inferred"

    f35 = _num(sub.get(ExifTags.Base.FocalLengthIn35mmFilm))
    if f35:
        s.vfov, s.fov_from = vfov_from_35(f35, w, h), "exif35"
    else:
        s.vfov = vfov_from_35(28, w, h)
    return s


def zone(lat: float, lon: float):
    """The time zone people keep at a place; far out at sea, the one its longitude gives."""
    from zoneinfo import ZoneInfo

    import tzfpy
    z = tzfpy.get_tz(lon, lat)
    return ZoneInfo(z) if z else timezone(timedelta(hours=round(lon / 15)))


def civil_offset(lat: float, lon: float, local: datetime) -> timedelta:
    """What the clock there was ahead of UTC when it showed `local`."""
    return local.replace(tzinfo=zone(lat, lon)).utcoffset()


def vfov_from_35(f35: float, w: int, h: int) -> float:
    """Vertical field of view from a 35 mm equivalent focal length (which is defined on the diagonal)."""
    f_px = f35 / DIAGONAL_35 * math.hypot(w, h)
    return math.degrees(2 * math.atan(h / 2 / f_px))


def load(path: str | Path, long_side: int | None = None) -> Image.Image:
    im = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
    if long_side and max(im.size) > long_side:
        k = long_side / max(im.size)
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    return im
