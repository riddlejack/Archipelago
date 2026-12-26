"""Photos other people took near a spot and gave away: Wikimedia Commons (no key).

Only licences that let anybody use a picture with a credit are taken: public domain, CC0, CC BY and CC BY-SA. Each comes with
what its camera wrote down, put back into the file that is saved, so it lines up like any photo of one's own.
"""

from __future__ import annotations

import html
import json
import math
import re
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from .. import net

API = "https://commons.wikimedia.org/w/api.php"
WIDE = 1920  # one of the sizes they keep ready
FREE = re.compile(r"^(cc0|public domain|pdm|no restrictions|cc[ -]by(-sa)?[ -]\d)", re.I)


@dataclass
class Found:
    title: str
    file: str  # where the picture is, at a handy size
    full: str  # and as it was uploaded
    page: str  # where it is described
    by: str
    licence: str
    lat: float
    lon: float
    width: int
    height: int
    f35: float | None = None
    bearing: float | None = None
    when: str | None = None  # local clock, 2022-08-29T15:28:33
    age: float | None = None  # days since this version of it was put up

    @property
    def credit(self) -> str:
        return f"{self.by}, Wikimedia Commons, {self.licence}"


def _num(v) -> float | None:
    """'367855/1122', '26' or 26 as a number."""
    try:
        a, _, b = str(v).partition("/")
        return float(a) / float(b or 1)
    except (ValueError, ZeroDivisionError):
        return None


def _plain(s: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def _plainly(url: str) -> str:
    """The picture's lasting address: on the host that serves full and small ones alike, without what counts its visitors."""
    return url.split("?")[0].replace("//thumb.wikimedia.org/", "//upload.wikimedia.org/")


def parse(doc: dict, anywhere: bool = False) -> list[Found]:
    """What can be used of an answer from Commons; `anywhere`: also what does not say where it was taken."""
    out = []
    for p in (doc.get("query") or {}).get("pages", []):
        i, c = (p.get("imageinfo") or [{}])[0], (p.get("coordinates") or [{}])[0]
        said = {k: v.get("value", "") for k, v in (i.get("extmetadata") or {}).items()}
        lic = _plain(str(said.get("LicenseShortName", "")))
        if i.get("mime") != "image/jpeg" or not FREE.match(lic) or not anywhere and ("lat" not in c or c.get("type") == "object"):
            continue
        m = {q["name"]: q["value"] for q in i.get("commonmetadata") or [] if isinstance(q, dict)}
        t = str(m.get("DateTimeOriginal") or "")
        title = re.sub(r"\.\w+$", "", p["title"].split(":", 1)[-1])
        look = _num(m.get("GPSImgDirection")) if m.get("GPSImgDirectionRef") != "M" else None
        out.append(Found(title=title, file=_plainly(i.get("thumburl") or i["url"]), full=_plainly(i["url"]), page=i.get("descriptionurl", ""), by=_plain(str(said.get("Artist", ""))) or "unknown", licence=lic,
                         lat=float(c.get("lat", 0)), lon=float(c.get("lon", 0)), width=int(i["width"]), height=int(i["height"]), f35=_num(m.get("FocalLengthIn35mmFilm")) or None,
                         bearing=look, when=datetime.strptime(t[:19], "%Y:%m:%d %H:%M:%S").isoformat() if re.match(r"[12]\d{3}:\d\d:\d\d \d\d:\d\d:\d\d", t) else None,
                         age=(datetime.now(timezone.utc) - datetime.fromisoformat(i["timestamp"])).total_seconds() / 86400 if i.get("timestamp") else None))
    return out


patient = False  # whether there is time to wait for the archive: it counts by the minute, and tells an address that has had its share how many seconds are left of it


def _ask(q: dict) -> dict:
    for left in ((3, 2, 1, 0) if patient else (0,)):
        if patient:
            net.rested("commons.wikimedia.org")
        doc = json.loads(net.get(API, params=q, tries=5 if patient else 2, keep=lambda b: b'"error"' not in b[:200]))
        if "error" not in doc:
            return doc
        if left:
            time.sleep(10)
    raise net.Unavailable("Wikimedia Commons is busy: " + str(doc["error"].get("info", ""))[:80])


def near(lat: float, lon: float, reach: float = 400, most: int = 100, patient: bool = True) -> list[Found]:
    """Every usable photo taken within `reach` metres. patient: wait a minute or two where Commons is busy."""
    q = dict(action="query", generator="geosearch", ggscoord=f"{lat:.5f}|{lon:.5f}", ggsradius=int(min(max(reach, 10), 10000)), ggsnamespace=6, ggslimit=most,
             prop="imageinfo|coordinates", colimit="max", coprop="type", iiprop="url|size|mime|timestamp|extmetadata|commonmetadata", iiurlwidth=WIDE,
             iiextmetadatafilter="LicenseShortName|Artist", format="json", formatversion=2, maxlag=5)
    for wait in (4, 12, 30, None) if patient else (4, None):  # it says that it is busy in an ordinary answer, which is not to be kept
        doc = json.loads(net.get(API, params=q, tries=6 if patient else 2, keep=lambda b: b'"error"' not in b[:200]))
        if "error" not in doc:
            return parse(doc)
        if wait is None:
            raise net.Unavailable("Wikimedia Commons is busy: " + str(doc["error"].get("info", ""))[:80])
        time.sleep(wait)
    return []


def known(lat: float, lon: float, reach: float = 500) -> list[dict]:
    """The things round here that people sort their pictures by, each with its spot and how many pictures it has: name, files, lat, lon."""
    q = dict(action="query", generator="geosearch", ggscoord=f"{lat:.5f}|{lon:.5f}", ggsradius=int(min(max(reach, 10), 10000)), ggsnamespace=14, ggslimit=500, prop="categoryinfo|coordinates", colimit="max", format="json", formatversion=2)
    out = []
    for p in _ask(q).get("query", {}).get("pages", []):
        c, n = (p.get("coordinates") or [{}])[0], p.get("categoryinfo") or {}
        if "lat" in c:
            out.append(dict(name=p["title"].split(":", 1)[-1], files=int(n.get("files", 0)), sub=int(n.get("subcats", 0)), lat=float(c["lat"]), lon=float(c["lon"])))
    return sorted(out, key=lambda q: -q["files"])


def cameras(lat: float, lon: float, reach: float = 450) -> list[list[float]]:
    """Where people stood who took the pictures round here, LAT, LON each: a hundred words for five hundred pictures, since only their spots are asked for."""
    q = dict(action="query", list="geosearch", gscoord=f"{lat:.5f}|{lon:.5f}", gsradius=int(min(max(reach, 10), 10000)), gsnamespace=6, gslimit=500, gsprop="type", format="json", formatversion=2)
    doc = _ask(q)
    return [[float(p["lat"]), float(p["lon"])] for p in doc.get("query", {}).get("geosearch", []) if p.get("type") != "object"]


def of(name: str, most: int = 50) -> list[Found]:
    """What can be used of the pictures sorted under a name that `known` gave."""
    q = dict(action="query", generator="categorymembers", gcmtitle=f"Category:{name}", gcmtype="file", gcmlimit=most, prop="imageinfo|coordinates", colimit="max", coprop="type", iiprop="url|size|mime|timestamp|extmetadata|commonmetadata", iiurlwidth=WIDE,
             iiextmetadatafilter="LicenseShortName|Artist", format="json", formatversion=2)
    return parse(_ask(q), anywhere=True)


def glance(p: Found, wide: int = 500) -> bytes:
    """The picture small, only to be looked at. They keep 500, 960 and 1280 ready."""
    small = re.sub(r"/\d+px-", f"/{wide}px-", p.file)
    time.sleep(0.0 if net.kept(small) else 1.0)  # one at a time and in no hurry
    if patient:
        net.rested("upload.wikimedia.org")
    return net.get(small, tries=4 if patient else 2)  # (it says how long to wait, and that is kept to; without patience a world is waiting for it)


def choose(found: list[Found], frame, most: int, have: list[tuple[float, float, float | None]] = ()) -> list[Found]:
    """The ones most likely to line up, spread out over the place and round the compass."""
    def worth(p: Found) -> float:
        a = p.width / p.height
        if not .5 < a < 2.1 or max(p.width, p.height) < 1400 or p.f35 is None:  # stitched, tiny, or with no word on its lens
            return -9
        return 1.0 * (p.bearing is not None) + .5 * (p.when is not None) + .3 * (p.f35 < 45) + .3 * min(max(p.width, p.height) / 4000, 1) + .2 * (a > 1)
    out, taken = [], [(*q,) for q in have]
    pool = [(worth(p), *(float(v) for v in frame.xz(p.lat, p.lon)), p) for p in found]
    pool = [q for q in pool if q[0] > 0]
    while pool and len(out) < most:
        def fresh(q):
            alike = [math.exp(-math.hypot(q[1] - x, q[2] - z) / 40) * (1 if b is None or q[3].bearing is None else math.exp(-abs((b - q[3].bearing + 180) % 360 - 180) / 40)) for x, z, b in taken]
            return q[0] - 2 * max(alike, default=0)
        best = max(pool, key=fresh)
        pool.remove(best)
        out.append(best[3])
        taken.append((best[1], best[2], best[3].bearing))
    return out


def fetch(p: Found, into: Path) -> Path:
    """Save the picture with what is known of it written into the file."""
    import io

    from PIL import ExifTags, Image, ImageOps
    B, G = ExifTags.Base, ExifTags.GPS
    try:
        raw = net.get(p.file, tries=4)
    except net.Unavailable:
        raw = net.get(p.full, tries=4, timeout=120)
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
    im.thumbnail((2560, 2560), Image.LANCZOS)
    ex = Image.Exif()
    sub, gps = ex.get_ifd(ExifTags.IFD.Exif), ex.get_ifd(ExifTags.IFD.GPSInfo)
    if p.f35:
        sub[B.FocalLengthIn35mmFilm] = int(round(p.f35))
    if p.when:
        sub[B.DateTimeOriginal] = p.when.replace("-", ":").replace("T", " ")
    dms = lambda v: (float(int(v)), float(int(v % 1 * 60)), round(v * 60 % 1 * 60, 4))
    gps.update({G.GPSLatitudeRef: "N" if p.lat >= 0 else "S", G.GPSLatitude: dms(abs(p.lat)), G.GPSLongitudeRef: "E" if p.lon >= 0 else "W", G.GPSLongitude: dms(abs(p.lon))})
    if p.bearing is not None:
        gps.update({G.GPSImgDirectionRef: "T", G.GPSImgDirection: round(p.bearing, 2)})
    into.mkdir(parents=True, exist_ok=True)
    name = re.sub(r"[^a-z0-9]+", "-", p.title.lower()).strip("-")[-60:].strip("-") or "photo"
    im.save(into / f"{name}.jpg", quality=93, exif=ex)
    return into / f"{name}.jpg"
