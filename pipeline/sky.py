"""Computed sky and plate solving (T7). Enrich stage and CLI.

    python -m pipeline.sky fetch [--refresh]
        network, no account or key: the HYG v4.4 star catalogue and ESA's Gaia DR2
        all-sky map. Derives the star subset and the Milky Way grid into sky_cache/.
    python -m pipeline.sky fetch-index [--index-dir DIR]
        network: astrometry.net's 4200-series index files 4210-4219 (built from
        2MASS, published under GPL-2.0), md5-checked. Needed only to solve.
    python -m pipeline.sky solve PHOTO_ID [--index-dir DIR] [--archive PATH]
        a local astrometry.net solve-field run on the archive file, blind (a scale
        range from the EXIF focal length, no position hint). Writes
        sky_cache/solves/<id>.json. Needs solve-field on PATH.
    python -m pipeline.sky check PHOTO_ID [--archive PATH]
        the catalogue drawn through the solve's own WCS against the stars
        image2xy detects in the frame, and the Milky Way grid against the frame's
        own glow, each beside planted negatives. Prints; writes nothing.
    python -m pipeline.sky clock PHOTO_ID --viewpoint LAT,LON [...]
        the frame's skyline against the terrain horizon from T8's Copernicus tile:
        a candidate capture time, printed (and written to --out if given). It is
        never applied and never written to pipeline/config/.
    python -m pipeline.sky build [--out DIR]
        offline: writes site/src/atmosphere/sky/generated/ from the committed cache.
    (pipeline/run.sh runs `build` through enrich(doc, ctx).)

What the site gets, in site/src/atmosphere/sky/generated/ (or PHOTO_SKY_OUT):

* stars.json: HYG v4.4 stars to V 7.0, J2000 positions, V magnitude, B-V.
* milkyway.png + milkyway.json: a 0.5 degree grid in J2000 RA/Dec of the
  brightness of ESA's Gaia DR2 all-sky map (integrated starlight, dust lanes
  included), resampled from its Hammer-Aitoff galactic projection.
* solves/<photo id>.json: each plate solve's TAN-SIP WCS, its matched stars,
  the sha256 of the file it was made on, and what it does not claim.

No clock is written here. The site reads the corrected time and the location
from content.json and renders a photo's sky only when its time was corrected
(correction_source iphone-anchor, gps-exif or manual) and the solve was made on
the same file (sha256). A photo with correction_source none gets no sky.

A solve fixes where the camera pointed on the sky. It does not date the frame,
and it says nothing about what else is in the frame (an aurora, a cloud).
"""

import argparse
import gzip
import hashlib
import io
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import time as _time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

from PIL import Image, ImageFilter

from . import paths

CACHE_ENV = "PHOTO_SKY_CACHE"
OUT_ENV = "PHOTO_SKY_OUT"
INDEX_ENV = "PHOTO_SKY_INDEX"
DEFAULT_CACHE = paths.PIPELINE_DIR / "sky_cache"
DEFAULT_OUT = paths.REPO_ROOT / "site" / "src" / "atmosphere" / "sky" / "generated"
DEFAULT_INDEX = DEFAULT_CACHE / "index"  # gitignored; 38 MB

PARAMS_VERSION = "s1"  # bump when a derived product's parameters change
USER_AGENT = "photography-site-build/0.1 (sky stage; build-time fetch of open data)"
HTTP_TIMEOUT_S = 120

STAR_MAG_LIMIT = 7.0
MW_STEP_DEG = 0.5
MW_BLUR_PX = 1.5  # Gaussian radius on the 4300 px Gaia map (about 0.14 degree at its centre)
MW_EDGE_DEG = 179.5  # |l| and |b| clamp: keeps samples 4 px inside the ellipse edge, off the black frame

HYG = {
    "name": "HYG star database v4.4 (Hipparcos, Yale Bright Star, Gliese)",
    "url": "https://codeberg.org/astronexus/hyg/media/branch/main/data/hyg/CURRENT/hyg_v44.csv.gz",
    "repo": "https://codeberg.org/astronexus/hyg",
    "sha256": "00b349893b9a53106dd488d8371e8d2fa586043e500bb3cdb8bff3931682197d",  # the Git LFS object id
    "file": "hyg_v44.csv.gz",
    "licence": "CC BY-SA 4.0",
    "licence_url": "https://creativecommons.org/licenses/by-sa/4.0/",
    "notice": "Star positions and magnitudes: HYG database v4.4 (astronexus, codeberg.org/astronexus/hyg), CC BY-SA 4.0",
}
GAIA = {
    "name": "Gaia's sky in colour (ESA, Gaia Data Release 2, 25 April 2018), HI-RES JPG",
    "url": "https://www.esa.int/var/esa/storage/images/esa_multimedia/images/2018/04/gaia_s_sky_in_colour2/17475368-10-eng-GB/Gaia_s_sky_in_colour.jpg",
    "page": "https://www.esa.int/ESA_Multimedia/Images/2018/04/Gaia_s_sky_in_colour2",
    "sha256": "47b0daff232d986251a380fe3db87e60144c0235f3f5492c24411687d01fbd36",
    "file": "gaia_s_sky_in_colour.jpg",
    "licence": "CC BY-SA 3.0 IGO (ESA offers it under that licence or the ESA Standard Licence)",
    "licence_url": "https://creativecommons.org/licenses/by-sa/3.0/igo/",
    "notice": "Milky Way brightness derived from ESA/Gaia/DPAC, CC BY-SA 3.0 IGO",
    "projection": "Hammer-Aitoff, galactic coordinates, l = 0 at the centre, l increasing to the left",
}
INDEX_SERIES = {
    "name": "astrometry.net 4200-series index files (built from 2MASS)",
    "base_url": "http://data.astrometry.net/4200/",
    "licence": "GPL-2.0 (http://data.astrometry.net/4200/LICENSE); 2MASS catalogue public domain",
    "notice": ("Plate solving: astrometry.net (Lang et al. 2010), index files built from 2MASS. "
               "This publication makes use of data products from the Two Micron All Sky Survey, which is a "
               "joint project of the University of Massachusetts and the Infrared Processing and Analysis "
               "Center/California Institute of Technology, funded by the National Aeronautics and Space "
               "Administration and the National Science Foundation."),
    # md5 from http://data.astrometry.net/4200/md5sums.txt
    "files": {
        "index-4210.fits": "1e4e04320b7a188b6a8618060096d52b",
        "index-4211.fits": "a1d1ef557482cf9f9003c74a5c6dad66",
        "index-4212.fits": "ae1b8ea7628ffe109f3595ea566c4f6f",
        "index-4213.fits": "2573d536f83596ebaf58ea4d30091e1b",
        "index-4214.fits": "befdfa0ccf520f0113d54fe88a2721aa",
        "index-4215.fits": "2ffdbb967d94ea7677bbf61cf126727b",
        "index-4216.fits": "6aa8013950d0f69416c29b0e1f6678b3",
        "index-4217.fits": "28877a3da074f948ceaec51e83231aa3",
        "index-4218.fits": "4505d4005f19bdb6ca71fb3bb52e6adf",
        "index-4219.fits": "4346ea1a93d9c39bdc07de8abdde4915",
    },
}
SOLVE_CLAIM = ("The solve fixes where the camera pointed on the sky, from the stars in the frame. "
               "It does not date the frame, and it says nothing about anything else in it (an aurora, a cloud).")
CORRECTED_SOURCES = ("iphone-anchor", "gps-exif", "manual")


class SkyError(Exception):
    pass


# --- small helpers -------------------------------------------------------------------------


def sha256_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def md5_file(path: Path) -> str:
    h = hashlib.md5()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _atomic_write_bytes(path: Path, data: bytes):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        os.chmod(tmp, 0o644)
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def _write_if_changed(path: Path, data: bytes) -> bool:
    try:
        if path.read_bytes() == data:
            return False
    except FileNotFoundError:
        pass
    _atomic_write_bytes(path, data)
    return True


def _json_bytes(doc) -> bytes:
    return (json.dumps(doc, indent=2, ensure_ascii=False) + "\n").encode("utf-8")


def _compact_json_bytes(doc) -> bytes:
    return (json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def _now():
    return datetime.now(timezone.utc).replace(microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")


def _http(url, attempts=3):
    last = None
    for i in range(attempts):
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT_S) as r:
                return r.read(), dict(r.headers)
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code} from {url}"
            if e.code not in (429, 502, 503, 504):
                break
        except (urllib.error.URLError, TimeoutError) as e:
            last = f"{url}: {e}"
        if i + 1 < attempts:
            _time.sleep(10 * (i + 1))
    raise SkyError(f"download failed: {last}")


# --- vectors and rotations -----------------------------------------------------------------


def radec_to_vec(ra_deg, dec_deg):
    a, d = math.radians(ra_deg), math.radians(dec_deg)
    cd = math.cos(d)
    return (cd * math.cos(a), cd * math.sin(a), math.sin(d))


def vec_to_radec(v):
    x, y, z = v
    r = math.hypot(x, y)
    return math.degrees(math.atan2(y, x)) % 360.0, math.degrees(math.atan2(z, r))


def mat_vec(m, v):
    return tuple(m[i][0] * v[0] + m[i][1] * v[1] + m[i][2] * v[2] for i in range(3))


def mat_mul(a, b):
    return tuple(tuple(sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)) for i in range(3))


def mat_t(m):
    return tuple(tuple(m[j][i] for j in range(3)) for i in range(3))


def rot_x(deg):
    """Frame rotation about x (IAU R1)."""
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return ((1.0, 0.0, 0.0), (0.0, c, s), (0.0, -s, c))


def rot_y(deg):
    """Frame rotation about y (IAU R2)."""
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return ((c, 0.0, -s), (0.0, 1.0, 0.0), (s, 0.0, c))


def rot_z(deg):
    """Frame rotation about z (IAU R3)."""
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return ((c, s, 0.0), (-s, c, 0.0), (0.0, 0.0, 1.0))


# --- time and the celestial sphere ---------------------------------------------------------

J2000_JD = 2451545.0

# ICRS (J2000) to galactic, Hipparcos catalogue vol. 1 section 1.5.3 (the transpose of A_G).
ICRS_TO_GAL = (
    (-0.0548755604162154, -0.8734370902348850, -0.4838350155487132),
    (+0.4941094278755837, -0.4448296299600112, +0.7469822444972189),
    (-0.8676661490190047, -0.1980763734312015, +0.4559837761750669),
)


def julian_date(dt: datetime) -> float:
    if dt.tzinfo is None:
        raise SkyError("a naive datetime has no instant; give a UTC offset")
    return dt.timestamp() / 86400.0 + 2440587.5


def parse_utc(s: str) -> datetime:
    dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise SkyError(f"time {s!r} has no UTC offset")
    return dt.astimezone(timezone.utc)


def gmst_deg(jd: float) -> float:
    """Greenwich mean sidereal time (IAU 1982; Meeus eq. 12.4). UT1 is taken as UTC (|DUT1| < 0.9 s)."""
    d = jd - J2000_JD
    t = d / 36525.0
    return (280.46061837 + 360.98564736629 * d + 0.000387933 * t * t - t ** 3 / 38710000.0) % 360.0


def precession_matrix(jd: float):
    """Mean J2000 equator and equinox to the mean equator and equinox of date (IAU 1976, Lieske 1977)."""
    t = (jd - J2000_JD) / 36525.0
    zeta = (2306.2181 * t + 0.30188 * t * t + 0.017998 * t ** 3) / 3600.0
    z = (2306.2181 * t + 1.09468 * t * t + 0.018203 * t ** 3) / 3600.0
    theta = (2004.3109 * t - 0.42665 * t * t - 0.041833 * t ** 3) / 3600.0
    return mat_mul(rot_z(-z), mat_mul(rot_y(theta), rot_z(-zeta)))


def horizon_matrix(jd: float, lat_deg: float, lon_deg: float):
    """J2000 unit vector -> local (east, north, up) at this instant and place.

    Mean sidereal time and precession; nutation (up to 17") and annual aberration
    (up to 20") are left out, both under one pixel of a 28"/px frame."""
    lst = gmst_deg(jd) + lon_deg
    phi = math.radians(lat_deg)
    s, c = math.sin(phi), math.cos(phi)
    # after R3(lst): x toward the meridian (hour angle 0), y toward hour angle -6 h (east).
    enu = ((0.0, 1.0, 0.0), (-s, 0.0, c), (c, 0.0, s))
    return mat_mul(enu, mat_mul(rot_z(lst), precession_matrix(jd)))


def separation_deg(p, q):
    a, b = radec_to_vec(*p), radec_to_vec(*q)
    c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
    x = (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
    return math.degrees(math.atan2(math.sqrt(x[0] ** 2 + x[1] ** 2 + x[2] ** 2), c))


def enu_to_altaz(v):
    e, n, u = v
    return math.degrees(math.asin(max(-1.0, min(1.0, u)))), math.degrees(math.atan2(e, n)) % 360.0


def altaz_from_lst(ra_deg, dec_deg, lat_deg, lst_deg):
    """Altitude and azimuth (from north through east) of an of-date position, given the local sidereal time."""
    h = math.radians(lst_deg - ra_deg)
    d, p = math.radians(dec_deg), math.radians(lat_deg)
    alt = math.asin(math.sin(p) * math.sin(d) + math.cos(p) * math.cos(d) * math.cos(h))
    az = math.atan2(-math.cos(d) * math.sin(h), math.cos(p) * math.sin(d) - math.sin(p) * math.cos(d) * math.cos(h))
    return math.degrees(alt), math.degrees(az) % 360.0


def refraction_deg(true_alt_deg, pressure_kpa=101.0, temp_c=10.0):
    """Astronomical refraction for a true (airless) altitude (Saemundsson 1986, Meeus eq. 16.4)."""
    h = max(true_alt_deg, -1.0)
    r_arcmin = 1.02 / math.tan(math.radians(h + 10.3 / (h + 5.11)))
    return r_arcmin / 60.0 * (pressure_kpa / 101.0) * (283.0 / (273.0 + temp_c))


def galactic_to_icrs_vec(l_deg, b_deg):
    v = radec_to_vec(l_deg, b_deg)
    return mat_vec(mat_t(ICRS_TO_GAL), v)


def icrs_to_galactic(ra_deg, dec_deg):
    return vec_to_radec(mat_vec(ICRS_TO_GAL, radec_to_vec(ra_deg, dec_deg)))


# --- FITS (headers and binary tables, as astrometry.net writes them) ------------------------


def _card_value(raw: str):
    raw = raw.strip()
    if raw.startswith("'"):
        end = raw.find("'", 1)
        while end != -1 and end + 1 < len(raw) and raw[end + 1] == "'":
            end = raw.find("'", end + 2)
        return raw[1:end].replace("''", "'").rstrip()
    val = raw.split("/", 1)[0].strip()
    if val == "T":
        return True
    if val == "F":
        return False
    try:
        return int(val)
    except ValueError:
        pass
    try:
        return float(val.replace("D", "E"))
    except ValueError:
        return val


def _read_header(data: bytes, pos: int):
    hdr = {}
    while True:
        block = data[pos:pos + 2880]
        if len(block) < 2880:
            raise SkyError("truncated FITS header")
        pos += 2880
        for i in range(0, 2880, 80):
            card = block[i:i + 80].decode("ascii", "replace")
            key = card[:8].strip()
            if key == "END":
                return hdr, pos
            if card[8:10] == "= ":
                hdr[key] = _card_value(card[10:])


def read_fits(path: Path):
    """[(header, table rows or None)] for every HDU. Tables: list of dicts, scalar columns only."""
    data = Path(path).read_bytes()
    hdus, pos = [], 0
    while pos < len(data):
        if not data[pos:pos + 80].strip(b"\0 "):
            break
        hdr, pos = _read_header(data, pos)
        naxis = hdr.get("NAXIS", 0)
        size = 0
        if naxis:
            size = abs(hdr.get("BITPIX", 8)) // 8
            for i in range(1, naxis + 1):
                size *= hdr.get(f"NAXIS{i}", 0)
            size += hdr.get("PCOUNT", 0) * (abs(hdr.get("BITPIX", 8)) // 8 if hdr.get("XTENSION") != "BINTABLE" else 1)
        rows = None
        if hdr.get("XTENSION") == "BINTABLE":
            rows = _read_bintable(hdr, data[pos:pos + hdr["NAXIS1"] * hdr["NAXIS2"]])
        hdus.append((hdr, rows))
        pos += size + (-size % 2880)
    return hdus


_TFORM = {"D": (">d", 8), "E": (">f", 4), "J": (">i", 4), "I": (">h", 2), "K": (">q", 8), "B": (">B", 1), "L": (">?", 1)}


def _read_bintable(hdr, raw):
    cols, off = [], 0
    for i in range(1, hdr["TFIELDS"] + 1):
        form = str(hdr[f"TFORM{i}"]).strip()
        rep = int(form[:-1] or 1)
        code = form[-1]
        name = str(hdr.get(f"TTYPE{i}", f"col{i}")).strip()
        if code == "A":
            cols.append((name, off, None, rep))
            off += rep
            continue
        if code not in _TFORM:
            raise SkyError(f"unsupported FITS column format {form}")
        fmt, size = _TFORM[code]
        cols.append((name, off, fmt, rep))
        off += size * rep
    width = hdr["NAXIS1"]
    rows = []
    for r in range(hdr["NAXIS2"]):
        base = r * width
        row = {}
        for name, o, fmt, rep in cols:
            if fmt is None:
                row[name] = raw[base + o:base + o + rep].decode("ascii", "replace").rstrip("\0 ")
            elif rep == 1:
                row[name] = struct.unpack_from(fmt, raw, base + o)[0]
            else:
                size = struct.calcsize(fmt)
                row[name] = [struct.unpack_from(fmt, raw, base + o + k * size)[0] for k in range(rep)]
        rows.append(row)
    return rows


def write_fits_image_u8(path: Path, im: Image.Image):
    """An 8-bit FITS image whose first row is the JPEG's top row, so FITS y = JPEG row + 1."""
    w, h = im.size
    cards = [("SIMPLE", "T"), ("BITPIX", 8), ("NAXIS", 2), ("NAXIS1", w), ("NAXIS2", h)]
    head = b"".join(f"{k:<8}= {str(v):>20}".ljust(80).encode("ascii") for k, v in cards)
    head += b"END".ljust(80)
    head += b" " * (-len(head) % 2880)
    body = im.tobytes()
    Path(path).write_bytes(head + body + b"\0" * (-len(body) % 2880))


# --- WCS: TAN with SIP distortion, FITS 1-based pixels, as astrometry.net writes it -----------


class Wcs:
    """Pixel (x, y), FITS convention: the first pixel's centre is (1, 1), y grows down the JPEG."""

    def __init__(self, crval, crpix, cd, width, height, a=None, b=None, ap=None, bp=None):
        self.crval = (float(crval[0]), float(crval[1]))
        self.crpix = (float(crpix[0]), float(crpix[1]))
        self.cd = ((float(cd[0][0]), float(cd[0][1])), (float(cd[1][0]), float(cd[1][1])))
        det = self.cd[0][0] * self.cd[1][1] - self.cd[0][1] * self.cd[1][0]
        if det == 0:
            raise SkyError("singular CD matrix")
        self.cdinv = ((self.cd[1][1] / det, -self.cd[0][1] / det), (-self.cd[1][0] / det, self.cd[0][0] / det))
        self.width, self.height = int(width), int(height)
        self.a, self.b, self.ap, self.bp = (dict(a or {}), dict(b or {}), dict(ap or {}), dict(bp or {}))

    @classmethod
    def from_header(cls, h):
        def poly(prefix):
            order = h.get(f"{prefix}_ORDER")
            if not order:
                return {}
            return {(p, q): float(h.get(f"{prefix}_{p}_{q}", 0.0))
                    for p in range(order + 1) for q in range(order + 1 - p)}
        return cls((h["CRVAL1"], h["CRVAL2"]), (h["CRPIX1"], h["CRPIX2"]),
                   ((h["CD1_1"], h["CD1_2"]), (h["CD2_1"], h["CD2_2"])),
                   h.get("IMAGEW"), h.get("IMAGEH"), poly("A"), poly("B"), poly("AP"), poly("BP"))

    @classmethod
    def from_dict(cls, d):
        def poly(lst):
            return {(int(p), int(q)): float(c) for p, q, c in (lst or [])}
        sip = d.get("sip") or {}
        return cls(d["crval"], d["crpix"], d["cd"], d["width"], d["height"],
                   poly(sip.get("a")), poly(sip.get("b")), poly(sip.get("ap")), poly(sip.get("bp")))

    def to_dict(self):
        def poly(p):
            return [[k[0], k[1], v] for k, v in sorted(p.items()) if v != 0.0]
        return {
            "ctype": ["RA---TAN-SIP", "DEC--TAN-SIP"] if self.a else ["RA---TAN", "DEC--TAN"],
            "pixel_convention": "FITS: the first pixel's centre is (1, 1); x to the right, y down the JPEG",
            "crval": list(self.crval), "crpix": list(self.crpix), "cd": [list(r) for r in self.cd],
            "width": self.width, "height": self.height,
            "sip": {"a": poly(self.a), "b": poly(self.b), "ap": poly(self.ap), "bp": poly(self.bp)},
        }

    @staticmethod
    def _poly(coeffs, u, v):
        return sum(c * u ** p * v ** q for (p, q), c in coeffs.items())

    def pix2sky(self, x, y):
        u, v = x - self.crpix[0], y - self.crpix[1]
        uu = u + self._poly(self.a, u, v)
        vv = v + self._poly(self.b, u, v)
        xi = math.radians(self.cd[0][0] * uu + self.cd[0][1] * vv)
        eta = math.radians(self.cd[1][0] * uu + self.cd[1][1] * vv)
        a0, d0 = math.radians(self.crval[0]), math.radians(self.crval[1])
        dec = math.asin((math.sin(d0) + eta * math.cos(d0)) / math.sqrt(1 + xi * xi + eta * eta))
        ra = a0 + math.atan2(xi, math.cos(d0) - eta * math.sin(d0))
        return math.degrees(ra) % 360.0, math.degrees(dec)

    def sky2pix(self, ra, dec):
        """None when the point is 90 degrees or more from the tangent point."""
        a0, d0 = math.radians(self.crval[0]), math.radians(self.crval[1])
        a, d = math.radians(ra), math.radians(dec)
        den = math.sin(d) * math.sin(d0) + math.cos(d) * math.cos(d0) * math.cos(a - a0)
        if den <= 1e-9:
            return None
        xi = math.degrees(math.cos(d) * math.sin(a - a0) / den)
        eta = math.degrees((math.sin(d) * math.cos(d0) - math.cos(d) * math.sin(d0) * math.cos(a - a0)) / den)
        uu = self.cdinv[0][0] * xi + self.cdinv[0][1] * eta
        vv = self.cdinv[1][0] * xi + self.cdinv[1][1] * eta
        u = uu + self._poly(self.ap, uu, vv)
        v = vv + self._poly(self.bp, uu, vv)
        return u + self.crpix[0], v + self.crpix[1]

    def scale_arcsec(self):
        det = abs(self.cd[0][0] * self.cd[1][1] - self.cd[0][1] * self.cd[1][0])
        return math.sqrt(det) * 3600.0

    def parity(self):
        det = self.cd[0][0] * self.cd[1][1] - self.cd[0][1] * self.cd[1][0]
        return "neg" if det > 0 else "pos"  # astrometry.net's naming: det > 0 is "neg" parity

    def orientation_deg(self):
        """astrometry.net's "up is N degrees E of N" (tan_get_orientation), with FITS up = +y."""
        det = self.cd[0][0] * self.cd[1][1] - self.cd[0][1] * self.cd[1][0]
        par = 1.0 if det >= 0 else -1.0
        t = par * self.cd[0][0] + self.cd[1][1]
        a = par * self.cd[1][0] - self.cd[0][1]
        return -math.degrees(math.atan2(a, t))

    def rotated(self, deg):
        """The same WCS turned by deg about its reference pixel (a planted negative)."""
        c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
        cd = ((c * self.cd[0][0] - s * self.cd[1][0], c * self.cd[0][1] - s * self.cd[1][1]),
              (s * self.cd[0][0] + c * self.cd[1][0], s * self.cd[0][1] + c * self.cd[1][1]))
        return Wcs(self.crval, self.crpix, cd, self.width, self.height, self.a, self.b, self.ap, self.bp)

    def shifted(self, dra, ddec):
        return Wcs((self.crval[0] + dra, self.crval[1] + ddec), self.crpix, self.cd, self.width, self.height,
                   self.a, self.b, self.ap, self.bp)


# --- cache: sources, derived products, manifest --------------------------------------------


def cache_dir() -> Path:
    return Path(os.environ.get(CACHE_ENV) or DEFAULT_CACHE)


def out_dir() -> Path:
    return Path(os.environ.get(OUT_ENV) or DEFAULT_OUT)


def derive_stars(hyg_gz: bytes, mag_limit=STAR_MAG_LIMIT):
    """HYG rows with V <= mag_limit, Sol excluded, brightest first; J2000 positions (proper motion not applied)."""
    import csv
    text = gzip.decompress(hyg_gz).decode("utf-8")
    rows = []
    for r in csv.DictReader(io.StringIO(text)):
        if r["id"] == "0" or r["proper"] == "Sol":
            continue
        try:
            mag = float(r["mag"])
        except ValueError:
            continue
        if mag > mag_limit:
            continue
        ra = float(r["ra"]) * 15.0
        dec = float(r["dec"])
        bv = float(r["ci"]) if r["ci"].strip() else None
        rows.append((round(mag, 2), int(r["id"]), round(ra, 4) % 360.0, round(dec, 4),
                     None if bv is None else round(bv, 2), r["hip"] or None))
    rows.sort(key=lambda t: (t[0], t[1]))
    return rows


STARS_HEADER = "hyg_id,hip,ra_deg,dec_deg,vmag,bv"


def stars_csv_gz(rows) -> bytes:
    lines = [STARS_HEADER]
    for mag, hid, ra, dec, bv, hip in rows:
        lines.append(f"{hid},{hip or ''},{ra:.4f},{dec:.4f},{mag:.2f},{'' if bv is None else f'{bv:.2f}'}")
    raw = ("\n".join(lines) + "\n").encode("ascii")
    buf = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=buf, mtime=0, compresslevel=9) as f:
        f.write(raw)
    return buf.getvalue()


def read_stars(path: Path):
    """[(ra, dec, vmag, bv or None, hyg_id)] from the committed subset."""
    text = gzip.decompress(path.read_bytes()).decode("ascii")
    lines = text.splitlines()
    if lines[0] != STARS_HEADER:
        raise SkyError(f"{path}: unexpected header {lines[0]!r}")
    out = []
    for ln in lines[1:]:
        hid, hip, ra, dec, mag, bv = ln.split(",")
        out.append((float(ra), float(dec), float(mag), float(bv) if bv else None, int(hid)))
    return out


def gaia_ellipse(lum: Image.Image, threshold=12):
    """(cx, cy, a, b): the Hammer-Aitoff ellipse inside the black frame, from its extents on the centre lines."""
    w, h = lum.size
    px = lum.load()
    row, col = h // 2, w // 2
    xs = [x for x in range(w) if px[x, row] > threshold]
    ys = [y for y in range(h) if px[col, y] > threshold]
    if not xs or not ys:
        raise SkyError("Gaia map: no sky found inside the frame")
    x0, x1, y0, y1 = xs[0] - 0.5, xs[-1] + 0.5, ys[0] - 0.5, ys[-1] + 0.5
    cx, cy, a, b = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    if abs(a / b - 2.0) > 0.02:
        raise SkyError(f"Gaia map: ellipse axes {a:.1f} x {b:.1f} are not 2:1; not a Hammer-Aitoff all-sky map")
    return cx, cy, a, b


def hammer_xy(l_deg, b_deg):
    """Hammer-Aitoff: x in [-2 sqrt2, 2 sqrt2] (positive toward increasing l), y in [-sqrt2, sqrt2]."""
    lam = math.radians(((l_deg + 180.0) % 360.0) - 180.0)
    phi = math.radians(b_deg)
    den = math.sqrt(1 + math.cos(phi) * math.cos(lam / 2))
    return 2 * math.sqrt(2) * math.cos(phi) * math.sin(lam / 2) / den, math.sqrt(2) * math.sin(phi) / den


def gaia_pixel(l_deg, b_deg, ellipse):
    cx, cy, a, b = ellipse
    x, y = hammer_xy(l_deg, b_deg)
    return cx - x / (2 * math.sqrt(2)) * a, cy - y / math.sqrt(2) * b  # l grows to the left, b up


def _bilinear(px, w, h, x, y):
    x = min(max(x - 0.5, 0.0), w - 1.0)
    y = min(max(y - 0.5, 0.0), h - 1.0)
    x0, y0 = min(int(x), w - 2), min(int(y), h - 2)
    fx, fy = x - x0, y - y0
    return (px[x0, y0] * (1 - fx) * (1 - fy) + px[x0 + 1, y0] * fx * (1 - fy)
            + px[x0, y0 + 1] * (1 - fx) * fy + px[x0 + 1, y0 + 1] * fx * fy)


def derive_milkyway(gaia_jpg: bytes, step=MW_STEP_DEG, blur=MW_BLUR_PX):
    """Gaia map brightness resampled to a J2000 RA/Dec grid. Returns (8-bit L image, meta).

    Each cell is the mean of 3 x 3 bilinear samples spread over the cell. Galactic longitude is clamped
    to |l| <= 179.5 and latitude to |b| <= 89.5 so no sample reaches the black frame around the ellipse
    (the map's l = 180 seam lies on its left and right edges)."""
    with Image.open(io.BytesIO(gaia_jpg)) as im:
        lum = im.convert("L")
    ellipse = gaia_ellipse(lum)
    lum = lum.filter(ImageFilter.GaussianBlur(blur))
    w, h = lum.size
    px = lum.load()
    nx, ny = round(360 / step), round(180 / step)
    subs = (-step / 3, 0.0, step / 3)
    lim_b = MW_EDGE_DEG - 90.0
    vals = []
    for j in range(ny):
        dec_c = 90.0 - (j + 0.5) * step
        for i in range(nx):
            ra_c = (i + 0.5) * step
            acc = 0.0
            for dd in subs:
                dec = dec_c + dd
                cosd = max(math.cos(math.radians(dec)), 1e-3)
                for dr in subs:
                    l, b = icrs_to_galactic(ra_c + dr / cosd, dec)
                    l = ((l + 180.0) % 360.0) - 180.0
                    l = max(-MW_EDGE_DEG, min(MW_EDGE_DEG, l))
                    b = max(-lim_b, min(lim_b, b))
                    x, y = gaia_pixel(l, b, ellipse)
                    acc += _bilinear(px, w, h, x, y)
            vals.append(acc / 9.0)
    ordered = sorted(vals)
    lo = ordered[int(0.05 * (len(ordered) - 1))]
    hi = ordered[int(0.999 * (len(ordered) - 1))]
    out = bytes(max(0, min(255, round(255 * (v - lo) / (hi - lo)))) for v in vals)
    grid = Image.frombytes("L", (nx, ny), out)
    meta = {
        "grid": {"step_deg": step, "width": nx, "height": ny, "frame": "J2000 (ICRS) RA/Dec, plate carree",
                 "cell": "column i covers RA [i*step, (i+1)*step), row j covers Dec [90-(j+1)*step, 90-j*step]"},
        "values": f"Gaia map luminance (Pillow L), Gaussian blur radius {blur} px on the {w} x {h} map, mean of "
                  f"3 x 3 bilinear samples per cell, |l| and |b| clamped to {MW_EDGE_DEG} and {lim_b} degrees; "
                  f"linear stretch: 0 at the 5th percentile ({lo:.2f}), 255 at the 99.9th ({hi:.2f})",
        "ellipse_px": [round(v, 2) for v in ellipse],
        "what": "integrated starlight from Gaia DR2 (1.7 billion stars) with its dust lanes; brightness only, "
                "not a photograph of the sky and not colour-calibrated",
    }
    return grid, meta


def _png_bytes(im: Image.Image) -> bytes:
    buf = io.BytesIO()
    im.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def fetch(cache: Path, refresh=False, log=print):
    src = cache / "source"
    src.mkdir(parents=True, exist_ok=True)
    manifest_path = cache / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.is_file() else {}
    sources = {}
    for key, spec in (("hyg", HYG), ("gaia", GAIA)):
        path = src / spec["file"]
        if path.is_file() and not refresh and sha256_file(path) == spec["sha256"]:
            log(f"{key}: {path.name} cached and intact; nothing downloaded")
            fetched_at = (manifest.get("sources", {}).get(key) or {}).get("fetched_at") or _now()
        else:
            log(f"{key}: downloading {spec['url']}")
            body, headers = _http(spec["url"])
            got = sha256_bytes(body)
            if got != spec["sha256"]:
                raise SkyError(f"{key}: downloaded bytes have sha256 {got}, expected {spec['sha256']}; "
                               "the source changed; review it before trusting it")
            _atomic_write_bytes(path, body)
            fetched_at = _now()
        sources[key] = {k: v for k, v in spec.items()} | {"bytes": path.stat().st_size, "fetched_at": fetched_at}
    stars = derive_stars((src / HYG["file"]).read_bytes())
    stars_bytes = stars_csv_gz(stars)
    _write_if_changed(cache / "stars-v7.csv.gz", stars_bytes)
    grid, mw_meta = derive_milkyway((src / GAIA["file"]).read_bytes())
    mw_bytes = _png_bytes(grid)
    _write_if_changed(cache / "milkyway-j2000-0.5deg.png", mw_bytes)
    manifest = {
        "stage": "pipeline/sky.py (T7)",
        "params_version": PARAMS_VERSION,
        "sources": sources,
        "derived": {
            "stars": {"file": "stars-v7.csv.gz", "sha256": sha256_bytes(stars_bytes), "count": len(stars),
                      "mag_limit": STAR_MAG_LIMIT, "from": "hyg",
                      "what": "HYG v4.4 rows with V <= 7.0 (Sol excluded), J2000 positions as published "
                              "(proper motion not applied), V magnitude, B-V colour index",
                      "licence": HYG["licence"]},
            "milkyway": {"file": "milkyway-j2000-0.5deg.png", "sha256": sha256_bytes(mw_bytes), "from": "gaia",
                         **mw_meta, "licence": GAIA["licence"]},
        },
        "solves": manifest.get("solves", {}),
    }
    _atomic_write_bytes(manifest_path, _json_bytes(manifest))
    log(f"stars: {len(stars)} to V {STAR_MAG_LIMIT}; milky way grid {grid.size[0]} x {grid.size[1]}; manifest written")
    return manifest


def load_cache(cache: Path):
    """Manifest plus hash-checked derived files and solve records. Raises SkyError on anything missing or altered."""
    manifest_path = cache / "manifest.json"
    how = "run: python -m pipeline.sky fetch"
    if not manifest_path.is_file():
        raise SkyError(f"no sky cache at {cache} (looked for {manifest_path}); {how}")
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise SkyError(f"{manifest_path}: {e}") from None
    for key in ("stars", "milkyway"):
        rec = (manifest.get("derived") or {}).get(key)
        if not rec:
            raise SkyError(f"sky cache manifest has no {key!r} entry; {how}")
        p = cache / rec["file"]
        if not p.is_file():
            raise SkyError(f"sky cache lacks {p}; {how}")
        got = sha256_file(p)
        if got != rec["sha256"]:
            raise SkyError(f"{p} does not match its manifest hash ({got[:12]} vs {rec['sha256'][:12]}); {how} --refresh")
    solves = {}
    for pid, rec in sorted((manifest.get("solves") or {}).items()):
        p = cache / rec["file"]
        if not p.is_file():
            raise SkyError(f"sky cache lacks the solve record {p} named in the manifest")
        got = sha256_file(p)
        if got != rec["sha256"]:
            raise SkyError(f"{p} does not match its manifest hash ({got[:12]} vs {rec['sha256'][:12]}); "
                           f"re-run: python -m pipeline.sky solve {pid}")
        solves[pid] = json.loads(p.read_text(encoding="utf-8"))
        if solves[pid].get("photo") != pid:
            raise SkyError(f"{p} is a solve for {solves[pid].get('photo')!r}, not {pid!r}")
    extra = sorted(q.stem for q in (cache / "solves").glob("*.json") if q.stem not in solves) if (cache / "solves").is_dir() else []
    if extra:
        raise SkyError(f"solve records not in the manifest: {extra}; re-run python -m pipeline.sky solve for each")
    return manifest, solves


# --- build: the site's generated files -----------------------------------------------------


def site_stars(rows):
    flat = []
    for ra, dec, mag, bv, _hid in rows:
        flat += [round(ra * 1e4), round(dec * 1e4), round(mag * 100), 9999 if bv is None else round(bv * 100)]
    return {
        "catalogue": HYG["name"], "licence": HYG["licence"], "notice": HYG["notice"],
        "epoch": "J2000.0 positions as published; proper motion not applied",
        "mag_limit": STAR_MAG_LIMIT, "count": len(rows),
        "encoding": "flat integer array, four per star, brightest first: RA in 1e-4 degree, Dec in 1e-4 degree, "
                    "V magnitude x 100, B-V x 100 (9999 when unknown)",
        "data": flat,
    }


def site_solve(solve):
    """The solve as the site reads it: no timings or command lines, so re-solving to the same WCS changes nothing."""
    keep = ("photo", "image_sha256", "width", "height", "solved", "wcs", "summary", "matched_stars", "claim",
            "attribution")
    out = {k: solve[k] for k in keep if k in solve}
    sv = solve.get("solver") or {}
    out["solver"] = {k: sv[k] for k in ("program", "version", "index_series", "index_licence", "position_hint") if k in sv}
    return out


def attribution(manifest):
    return [manifest["sources"]["hyg"]["notice"], manifest["sources"]["gaia"]["notice"]]


def build(cache: Path, out: Path, log=print):
    manifest, solves = load_cache(cache)
    stars = read_stars(cache / manifest["derived"]["stars"]["file"])
    mw_png = (cache / manifest["derived"]["milkyway"]["file"]).read_bytes()
    with Image.open(io.BytesIO(mw_png)) as im:
        size = im.size
    mw = manifest["derived"]["milkyway"]
    written = []
    files = {
        "stars.json": _compact_json_bytes(site_stars(stars)),
        "milkyway.png": mw_png,
        "milkyway.json": _json_bytes({
            "image": "milkyway.png", "width": size[0], "height": size[1], "grid": mw["grid"], "values": mw["values"],
            "what": mw["what"], "licence": GAIA["licence"], "notice": GAIA["notice"], "source": GAIA["page"],
        }),
        "sources.json": _json_bytes({
            "stage": "pipeline/sky.py (T7)", "attribution": attribution(manifest),
            "sources": {k: {f: v[f] for f in ("name", "url", "licence", "licence_url", "notice", "sha256") if f in v}
                        for k, v in manifest["sources"].items()},
            "plate_solving": {"notice": INDEX_SERIES["notice"], "licence": INDEX_SERIES["licence"]},
        }),
    }
    for pid, solve in solves.items():
        files[f"solves/{pid}.json"] = _json_bytes(site_solve(solve))
    for name, data in files.items():
        if _write_if_changed(out / name, data):
            written.append(name)
    stale = sorted(p.name for p in (out / "solves").glob("*.json") if f"solves/{p.name}" not in files) if (out / "solves").is_dir() else []
    if stale:
        raise SkyError(f"{out / 'solves'} holds solve files with no record in the cache: {stale}; "
                       "a solve's generated file is removed only by hand, after review")
    log(f"sky: {len(stars)} stars, milky way {size[0]} x {size[1]}, {len(solves)} solve(s); "
        + (f"wrote {', '.join(written)}" if written else "outputs current; nothing written"))
    return manifest, solves


def sky_status(photo, solve):
    """One line saying whether the site will render this photo's sky, and why not."""
    t = photo.get("time") or {}
    src = t.get("correction_source")
    head = f"{photo['id']}: "
    if not solve.get("solved"):
        return head + "the solve failed; the site renders no frame-aligned sky"
    if solve.get("image_sha256") != photo.get("sha256"):
        return (head + f"the solve was made on a different file ({str(solve.get('image_sha256'))[:12]} vs "
                f"{str(photo.get('sha256'))[:12]}); the site will not use it; re-run python -m pipeline.sky solve {photo['id']}")
    s = solve["summary"]
    solved = (f"solved, centre RA {s['ra_deg']:.3f} Dec {s['dec_deg']:+.3f}, {s['fov_deg'][0]:.2f} x {s['fov_deg'][1]:.2f} deg, "
              f"up is {s['orientation_deg']:.2f} deg E of N")
    if src not in CORRECTED_SOURCES:
        return head + f"{solved}; time correction_source {src}: the site renders no sky until the clock is corrected"
    return head + f"{solved}; time {t.get('corrected_utc')} ({src}): the site renders its sky"


def enrich(doc: dict, ctx: dict) -> list:
    """Enrich stage: build the site's sky files from the committed cache. Adds nothing to content.json."""
    try:
        _manifest, solves = build(cache_dir(), out_dir())
    except SkyError as e:
        return [str(e)]
    for p in doc.get("photos", []):
        if p["id"] in solves:
            print(f"sky: {sky_status(p, solves[p['id']])}")
    return []


# --- solving (local astrometry.net) --------------------------------------------------------


def find_photo(photo_id: str, content_path: Path = None):
    content_path = content_path or paths.DEFAULT_CONTENT_OUT
    doc = json.loads(Path(content_path).read_text(encoding="utf-8"))
    for p in doc["photos"]:
        if p["id"] == photo_id:
            return p
    raise SkyError(f"no photo {photo_id!r} in {content_path}")


def source_file(photo, archive: Path) -> Path:
    rel = photo["file"]
    if rel.split("/", 1)[0] == "research" or "/research/" in rel:
        raise SkyError(f"{photo['id']}: refusing a file under research/")
    p = paths.source_path(archive, rel)
    if not p.is_file():
        raise SkyError(f"{photo['id']}: archive file not found: {p}")
    got = sha256_file(p)
    if got != photo.get("sha256"):
        raise SkyError(f"{photo['id']}: {p} has sha256 {got[:12]}, content.json says {str(photo.get('sha256'))[:12]}")
    return p


def check_index(index_dir: Path):
    have = {}
    missing = []
    for name, md5 in INDEX_SERIES["files"].items():
        p = Path(index_dir) / name
        if not p.is_file():
            missing.append(name)
            continue
        got = md5_file(p)
        if got != md5:
            raise SkyError(f"{p} has md5 {got}, expected {md5}")
        have[name] = md5
    if missing:
        raise SkyError(f"index files missing from {index_dir}: {missing}; run: python -m pipeline.sky fetch-index "
                       f"--index-dir {index_dir}")
    return have


def fetch_index(index_dir: Path, log=print):
    index_dir.mkdir(parents=True, exist_ok=True)
    for name, md5 in INDEX_SERIES["files"].items():
        p = index_dir / name
        if p.is_file() and md5_file(p) == md5:
            log(f"{name}: cached and intact")
            continue
        log(f"{name}: downloading")
        body, _ = _http(INDEX_SERIES["base_url"] + name)
        got = hashlib.md5(body).hexdigest()
        if got != md5:
            raise SkyError(f"{name}: md5 {got}, expected {md5}")
        _atomic_write_bytes(p, body)
    return check_index(index_dir)


def scale_range(photo, width):
    """Arcsec per pixel from the EXIF 35 mm equivalent focal length (a 36 mm wide frame), +-25 percent."""
    f35 = (photo.get("exposure") or {}).get("focal_35mm")
    if not f35:
        return 5.0, 300.0, "no focal length: 5 to 300 arcsec/px"
    fov = 2 * math.degrees(math.atan(18.0 / f35))
    s = fov * 3600.0 / width
    return s * 0.75, s * 1.33, f"EXIF 35 mm equivalent {f35} mm: {s:.1f} arcsec/px, searched {s * 0.75:.1f} to {s * 1.33:.1f}"


def solver_version(exe):
    r = subprocess.run([exe, "--version"], capture_output=True, text=True)
    return (r.stdout.strip() or r.stderr.strip()).splitlines()[0]


def solve(photo_id, archive: Path, index_dir: Path, cache: Path, work: Path = None, cpulimit=300, log=print):
    photo = find_photo(photo_id)
    src = source_file(photo, archive)
    exe = shutil.which("solve-field")
    if not exe:
        raise SkyError("solve-field not found on PATH (brew install astrometry-net)")
    index = check_index(index_dir)
    version = solver_version(exe)
    with Image.open(src) as im:
        width, height = im.size
    lo, hi, scale_note = scale_range(photo, width)
    work_ctx = tempfile.TemporaryDirectory(prefix="sky-solve-") if work is None else None
    tmp = Path(work_ctx.name) if work_ctx else Path(work)
    try:
        tmp.mkdir(parents=True, exist_ok=True)
        img = tmp / f"{photo_id}.jpg"
        shutil.copyfile(src, img)
        cfg = tmp / "astrometry.cfg"
        cfg.write_text(f"cpulimit {cpulimit}\n" + "".join(f"index {Path(index_dir).resolve() / n}\n" for n in sorted(index)))
        outdir = tmp / "out"
        args = ["--config", str(cfg), "--dir", str(outdir), "--overwrite", "--no-plots",
                "--scale-units", "arcsecperpix", "--scale-low", f"{lo:.2f}", "--scale-high", f"{hi:.2f}",
                "--downsample", "4", "--crpix-center", "--tweak-order", "3", "--objs", "400",
                "--cpulimit", str(cpulimit), str(img)]
        log(f"solve-field ({version}), blind: {scale_note}")
        started = _time.time()
        r = subprocess.run([exe] + args, capture_output=True, text=True)
        elapsed = _time.time() - started
        for ln in r.stdout.splitlines():
            if ln.startswith(("Field center", "Field size", "Field rotation", "Field parity", "Field 1: solved", "  log-odds")):
                log("  " + ln.strip())
        if r.returncode != 0:
            sys.stderr.write(r.stderr)
            raise SkyError(f"solve-field exited {r.returncode}")
        stem = outdir / photo_id
        public_args = [a.replace(str(tmp), "<work>") for a in args]
        record = {
            "photo": photo_id, "image_sha256": photo["sha256"], "width": width, "height": height,
            "solver": {"program": "astrometry.net solve-field", "version": version,
                       "command": "solve-field " + " ".join(public_args),
                       "input": "a byte copy of the archive file named by content.json (sha256 above)",
                       "index_series": INDEX_SERIES["name"], "index_licence": INDEX_SERIES["licence"],
                       "index_files": index, "scale_hint": scale_note, "position_hint": "none (blind)",
                       "seconds": round(elapsed, 1)},
            "solved_at": _now(),
            "claim": SOLVE_CLAIM,
            "attribution": [INDEX_SERIES["notice"]],
        }
        if not (stem.with_suffix(".solved")).is_file():
            record["solved"] = False
            log(f"{photo_id}: did not solve")
        else:
            (hdr, _), = read_fits(stem.with_suffix(".wcs"))[:1]
            wcs = Wcs.from_header(hdr)
            corr = read_fits(stem.with_suffix(".corr"))[1][1]
            match = read_fits(stem.with_suffix(".match"))[1][1][0]
            cra, cdec = wcs.pix2sky((width + 1) / 2, (height + 1) / 2)
            record.update({
                "solved": True,
                "wcs": wcs.to_dict(),
                "summary": {
                    "ra_deg": round(cra, 6), "dec_deg": round(cdec, 6),
                    "fov_deg": [round(separation_deg(wcs.pix2sky(0.5, (height + 1) / 2), wcs.pix2sky(width + 0.5, (height + 1) / 2)), 3),
                                round(separation_deg(wcs.pix2sky((width + 1) / 2, 0.5), wcs.pix2sky((width + 1) / 2, height + 0.5)), 3)],
                    "fov_meaning": "angle between the midpoints of opposite edges",
                    "scale_arcsec_per_px": round(wcs.scale_arcsec(), 4),
                    "orientation_deg": round(wcs.orientation_deg(), 4),
                    "orientation_meaning": "astrometry.net's 'up is N degrees E of N', where up is +y in FITS pixels "
                                           "(toward the bottom of the JPEG)",
                    "parity": wcs.parity(),
                    "log_odds": round(float(match["LOGODDS"]), 3),
                    "quad_index": int(match["INDEXID"]),
                    "verified_matches": int(match["NMATCH"]), "distractors": int(match["NDISTRACT"]),
                    "conflicts": int(match["NCONFLICT"]),
                },
                "matched_stars": {
                    "what": "stars image2xy detected in the frame (field_x, field_y, FITS pixels) matched by the solver to "
                            "2MASS index stars (ra, dec, J2000); the WCS was tweaked to these",
                    "fields": ["field_x", "field_y", "index_ra", "index_dec"],
                    "rows": [[round(c["field_x"], 3), round(c["field_y"], 3), round(c["index_ra"], 6), round(c["index_dec"], 6)]
                             for c in corr],
                },
            })
            log(f"{photo_id}: solved; {len(corr)} matched stars; log-odds {record['summary']['log_odds']}")
    finally:
        if work_ctx:
            work_ctx.cleanup()
    data = _json_bytes(record)
    rel = f"solves/{photo_id}.json"
    _atomic_write_bytes(cache / rel, data)
    manifest_path = cache / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.is_file() else {}
    manifest.setdefault("solves", {})[photo_id] = {"file": rel, "sha256": sha256_bytes(data)}
    _atomic_write_bytes(manifest_path, _json_bytes(manifest))
    return record


# --- checks against the frame --------------------------------------------------------------


def detect_stars(img_path: Path, work: Path, downsample=2):
    """image2xy (astrometry.net) on the frame's luminance: [(x, y, flux)] in FITS pixels."""
    exe = shutil.which("image2xy")
    if not exe:
        raise SkyError("image2xy not found on PATH (brew install astrometry-net)")
    with Image.open(img_path) as im:
        lum = im.convert("L")
    fits = work / "lum.fits"
    write_fits_image_u8(fits, lum)
    out = work / "lum.xy.fits"
    r = subprocess.run([exe, "-O", "-d", str(downsample), "-o", str(out), str(fits)], capture_output=True, text=True)
    if r.returncode != 0:
        sys.stderr.write(r.stderr)
        raise SkyError(f"image2xy exited {r.returncode}")
    rows = read_fits(out)[1][1]
    return [(row["X"], row["Y"], row["FLUX"]) for row in rows], lum


def open_sky_mask(lum: Image.Image, factor=8, box=5, threshold=30):
    """Downsampled mask of open sky: a median background brighter than the near-black ridge and tree."""
    small = lum.reduce(factor).filter(ImageFilter.MedianFilter(box))
    px = small.load()
    w, h = small.size

    def is_sky(x, y):
        i = min(max(int((x - 1) / factor), 0), w - 1)
        j = min(max(int((y - 1) / factor), 0), h - 1)
        return px[i, j] > threshold
    return is_sky


class _Grid2D:
    def __init__(self, pts, cell):
        self.cell = cell
        self.bins = {}
        for p in pts:
            self.bins.setdefault((int(p[0] // cell), int(p[1] // cell)), []).append(p)

    def nearest(self, x, y, r):
        best, bd = None, r * r
        ci, cj = int(x // self.cell), int(y // self.cell)
        for i in (ci - 1, ci, ci + 1):
            for j in (cj - 1, cj, cj + 1):
                for p in self.bins.get((i, j), ()):
                    d = (p[0] - x) ** 2 + (p[1] - y) ** 2
                    if d <= bd:
                        best, bd = p, d
        return best, math.sqrt(bd) if best else None


def catalogue_match(wcs: Wcs, stars, detections, is_sky, radius=4.0, mag_limit=6.5, margin=20):
    """Share of catalogue stars (in open sky, inside the frame) with an image2xy detection within radius px."""
    grid = _Grid2D(detections, 16.0)
    n = hit = 0
    res = []
    by_mag = {}
    for ra, dec, mag, _bv, _hid in stars:
        if mag > mag_limit:
            continue
        p = wcs.sky2pix(ra, dec)
        if p is None:
            continue
        x, y = p
        if not (margin < x < wcs.width - margin and margin < y < wcs.height - margin) or not is_sky(x, y):
            continue
        n += 1
        best, d = grid.nearest(x, y, radius)
        k = min(int(mag), 6)
        b = by_mag.setdefault(k, [0, 0])
        b[0] += 1
        if best:
            hit += 1
            b[1] += 1
            res.append(d)
    res.sort()
    return {"stars": n, "matched": hit, "share": hit / n if n else 0.0,
            "median_px": res[len(res) // 2] if res else None, "by_mag": {k: by_mag[k] for k in sorted(by_mag)}}


def chance_match(wcs: Wcs, detections, is_sky, radius=4.0, n=4000, seed=7):
    """Share of random open-sky points with a detection within radius: the coincidence floor."""
    import random
    rng = random.Random(seed)
    grid = _Grid2D(detections, 16.0)
    tried = hit = 0
    while tried < n:
        x, y = rng.uniform(20, wcs.width - 20), rng.uniform(20, wcs.height - 20)
        if not is_sky(x, y):
            continue
        tried += 1
        if grid.nearest(x, y, radius)[0]:
            hit += 1
    return hit / tried


def mw_sampler(grid_img: Image.Image, step=MW_STEP_DEG):
    px = grid_img.load()
    w, h = grid_img.size

    def sample(ra, dec):
        x = (ra % 360.0) / step
        y = (90.0 - dec) / step
        xi = x - 0.5
        x0 = math.floor(xi)
        fx = xi - x0
        yi = min(max(y - 0.5, 0.0), h - 1.0)
        y0 = min(int(yi), h - 2)
        fy = yi - y0
        a, b = x0 % w, (x0 + 1) % w
        return (px[a, y0] * (1 - fx) * (1 - fy) + px[b, y0] * fx * (1 - fy)
                + px[a, y0 + 1] * (1 - fx) * fy + px[b, y0 + 1] * fx * fy)
    return sample


def _solve_linear(A, b):
    n = len(A)
    M = [row[:] + [b[i]] for i, row in enumerate(A)]
    for c in range(n):
        piv = max(range(c, n), key=lambda r: abs(M[r][c]))
        M[c], M[piv] = M[piv], M[c]
        if abs(M[c][c]) < 1e-15:
            raise SkyError("singular least-squares system")
        for r in range(n):
            if r != c:
                f = M[r][c] / M[c][c]
                for k in range(c, n + 1):
                    M[r][k] -= f * M[c][k]
    return [M[i][n] / M[i][i] for i in range(n)]


def _residualise(y, X):
    """y minus its least-squares fit on the columns of X."""
    k = len(X[0])
    A = [[sum(X[i][p] * X[i][q] for i in range(len(y))) for q in range(k)] for p in range(k)]
    b = [sum(X[i][p] * y[i] for i in range(len(y))) for p in range(k)]
    beta = _solve_linear(A, b)
    return [y[i] - sum(beta[p] * X[i][p] for p in range(k)) for i in range(len(y))]


def _corr(a, b):
    n = len(a)
    ma, mb = sum(a) / n, sum(b) / n
    sa = math.sqrt(sum((x - ma) ** 2 for x in a))
    sb = math.sqrt(sum((x - mb) ** 2 for x in b))
    return sum((x - ma) * (y - mb) for x, y in zip(a, b)) / (sa * sb)


def milkyway_correlation(wcs: Wcs, lum: Image.Image, sample, is_sky, factor=16, top_frac=1.0):
    """Partial correlation of the frame's star-free glow with the Gaia grid through the WCS, after removing
    a quadratic gradient in x and y (light pollution rises toward the horizon)."""
    small = lum.reduce(factor).filter(ImageFilter.MedianFilter(5))
    px = small.load()
    w, h = small.size
    ys, gs, X = [], [], []
    for j in range(2, int(h * top_frac) - 2):
        for i in range(2, w - 2):
            x, y = factor * i + (factor + 1) / 2, factor * j + (factor + 1) / 2
            if not is_sky(x, y):
                continue
            ra, dec = wcs.pix2sky(x, y)
            u, v = x / wcs.width - 0.5, y / wcs.height - 0.5
            ys.append(float(px[i, j]))
            gs.append(sample(ra, dec))
            X.append([1.0, u, v, u * u, u * v, v * v])
    return _corr(_residualise(ys, X), _residualise(gs, X)), len(ys)


def run_check(photo_id, archive: Path, cache: Path, log=print):
    photo = find_photo(photo_id)
    manifest, solves = load_cache(cache)
    solve = solves.get(photo_id)
    if not solve or not solve.get("solved"):
        raise SkyError(f"{photo_id}: no successful solve in the cache")
    if solve["image_sha256"] != photo["sha256"]:
        raise SkyError(f"{photo_id}: the solve was made on a different file")
    src = source_file(photo, archive)
    wcs = Wcs.from_dict(solve["wcs"])
    stars = read_stars(cache / manifest["derived"]["stars"]["file"])
    with Image.open(cache / manifest["derived"]["milkyway"]["file"]) as g:
        grid = g.convert("L")
        grid.load()
    sample = mw_sampler(grid)
    result = {"photo": photo_id, "wcs_orientation_deg": wcs.orientation_deg()}
    with tempfile.TemporaryDirectory(prefix="sky-check-") as tmp:
        dets, lum = detect_stars(src, Path(tmp))
    is_sky = open_sky_mask(lum)
    log(f"image2xy: {len(dets)} detections (downsample 2)")
    # 1. matched stars: the solve's own WCS against its own correspondences
    rows = solve["matched_stars"]["rows"]
    offs = []
    for fx, fy, ra, dec in rows:
        x, y = wcs.sky2pix(ra, dec)
        offs.append(math.hypot(x - fx, y - fy))
    offs.sort()
    result["solver_matches"] = {"n": len(rows), "median_px": offs[len(offs) // 2], "max_px": offs[-1]}
    log(f"solver's matched stars through its WCS: n {len(rows)}, median {offs[len(offs) // 2]:.2f} px, max {offs[-1]:.2f} px")
    # 2. the HYG catalogue (V band, a different catalogue from the 2MASS index) against image2xy's detections
    floor = chance_match(wcs, dets, is_sky)
    result["chance_share"] = floor
    trials = [("solve", wcs)] + [(f"rotated {d:+g} deg", wcs.rotated(d)) for d in (0.5, 1.0, 2.0, -2.0, 5.0)] + \
             [("shifted +0.5 deg RA", wcs.shifted(0.5 / math.cos(math.radians(wcs.crval[1])), 0.0)),
              ("mirrored (parity flipped)", Wcs(wcs.crval, wcs.crpix, ((-wcs.cd[0][0], -wcs.cd[0][1]), wcs.cd[1]),
                                                wcs.width, wcs.height))]
    result["catalogue"] = {}
    log(f"HYG stars to V 6.5 in open sky vs detections within 4 px (chance floor {100 * floor:.1f} percent):")
    for name, w_ in trials:
        m = catalogue_match(w_, stars, dets, is_sky)
        result["catalogue"][name] = m
        med = f"{m['median_px']:.2f} px" if m["median_px"] is not None else "n/a"
        log(f"  {name:<28} {m['matched']:>4}/{m['stars']:<4} = {100 * m['share']:5.1f} percent, median offset {med}")
        if name == "solve":
            log("    by V magnitude (floor): " + ", ".join(f"{k}: {b[1]}/{b[0]}" for k, b in m["by_mag"].items()))
    # 3. Milky Way: the Gaia grid through the WCS against the frame's glow
    result["milkyway"] = {}
    log("Gaia Milky Way grid vs the frame's star-free glow (partial correlation after a quadratic gradient):")
    variants = [("solve", wcs, sample),
                ("grid turned 180 deg in RA", wcs, lambda ra, dec: sample(ra + 180.0, dec)),
                ("grid mirrored in galactic l", wcs, _mirror_l(sample)),
                ("WCS rotated 90 deg", wcs.rotated(90.0), sample)]
    for name, w_, s_ in variants:
        r, n = milkyway_correlation(w_, lum, s_, is_sky)
        result["milkyway"][name] = {"r": r, "n": n}
        log(f"  {name:<28} r = {r:+.3f} over {n} cells")
    return result


def _mirror_l(sample):
    def s(ra, dec):
        l, b = icrs_to_galactic(ra, dec)
        return sample(*vec_to_radec(galactic_to_icrs_vec(-l, b)))
    return s


# --- the clock: skyline against the terrain horizon -----------------------------------------


def extract_skyline(lum: Image.Image, x_range, y_band, factor=4, k=3, min_contrast=25):
    """[(x, y)] FITS pixels of the sky-to-ground edge per column: the steepest downward drop in the
    star-free luminance inside y_band, refined to the half-way crossing between sky and ground levels."""
    small = lum.reduce(factor).filter(ImageFilter.MedianFilter(5))
    px = small.load()
    w, h = small.size
    c0, c1 = int((x_range[0] - 1) / factor), int((x_range[1] - 1) / factor)
    r0, r1 = int((y_band[0] - 1) / factor), int((y_band[1] - 1) / factor)
    out = []
    for c in range(max(c0, 0), min(c1, w - 1) + 1):
        col = [px[c, r] for r in range(h)]
        best, br = 0, None
        for r in range(max(r0, k + 12), min(r1, h - k - 13)):
            d = col[r - k] - col[r + k]
            if d > best:
                best, br = d, r
        if br is None or best < min_contrast:
            continue
        sky = sorted(col[br - 12:br - 4])[4]
        ground = sorted(col[br + 4:br + 12])[4]
        if sky - ground < min_contrast:
            continue
        mid = (sky + ground) / 2
        yy = None
        for r in range(br - 4, br + 4):
            if col[r] >= mid > col[r + 1]:
                yy = r + (col[r] - mid) / (col[r] - col[r + 1])
                break
        if yy is None:
            continue
        out.append((factor * c + (factor + 1) / 2, factor * yy + (factor + 1) / 2))
    return out


def terrain_profiles(grid, lat, lon, azimuths, max_m=30000.0, k_refr=0.13):
    """Per azimuth, the terrain along the ray: [(distance m, height m less Earth curvature)].
    Curvature uses a terrestrial refraction coefficient k; the DEM is a surface model (trees included)."""
    from .terrain import metres_per_degree
    mx, my = metres_per_degree(lat)
    R = 6371000.0
    out = []
    for az in azimuths:
        sa, ca = math.sin(math.radians(az)), math.cos(math.radians(az))
        d = 20.0
        ray = []
        while d <= max_m:
            try:
                z = grid.sample_bilinear(lon + d * sa / mx, lat + d * ca / my)
            except Exception:
                break
            ray.append((d, z - d * d / (2 * R) * (1 - k_refr)))
            d += max(10.0, d * 0.002)
        out.append(ray)
    return out


def horizon_from_profiles(profiles, eye_m):
    """[(apparent altitude of the skyline in degrees, its distance in m)] for an eye height above the datum."""
    out = []
    for ray in profiles:
        best, bd = -90.0, None
        for d, z in ray:
            ang = math.degrees(math.atan2(z - eye_m, d))
            if ang > best:
                best, bd = ang, d
        out.append((best, bd))
    return out


def terrain_horizon(grid, lat, lon, eye_m, azimuths, max_m=30000.0, k_refr=0.13):
    return horizon_from_profiles(terrain_profiles(grid, lat, lon, azimuths, max_m, k_refr), eye_m)


class HorizonTable:
    """Terrain skyline altitude by azimuth, linear between samples; wraps at 360 when it spans the circle."""

    def __init__(self, az0, step, values):
        self.az0, self.step, self.values = az0, step, values
        self.full = abs(step * len(values) - 360.0) < 1e-6

    def at(self, az):
        i = ((az - self.az0) % 360.0 if self.full else az - self.az0) / self.step
        n = len(self.values)
        if self.full:
            i0 = int(i) % n
            f = i - int(i)
            return self.values[i0][0] * (1 - f) + self.values[(i0 + 1) % n][0] * f
        if not (0 <= i <= n - 1):
            return None
        i0 = min(int(i), n - 2)
        f = i - i0
        return self.values[i0][0] * (1 - f) + self.values[i0 + 1][0] * f


def skyline_radec(wcs: Wcs, skyline):
    return [wcs.pix2sky(x, y) for x, y in skyline]


def skyline_altaz(radec, jd, lat, lon, pressure_kpa, temp_c):
    """Apparent (refracted) altitude and azimuth, at this instant, of the sky directions the skyline pixels map to."""
    M = horizon_matrix(jd, lat, lon)
    out = []
    for ra, dec in radec:
        alt, az = enu_to_altaz(mat_vec(M, radec_to_vec(ra, dec)))
        out.append((alt + refraction_deg(alt, pressure_kpa, temp_c), az))
    return out


def fit_cost(radec, table: HorizonTable, jd, lat, lon, pressure_kpa, temp_c, clip_deg=0.3):
    """Residuals (skyline apparent altitude minus terrain altitude at the same azimuth): their median (a
    vertical bias) and the RMS about that median after clipping at clip_deg (the shape misfit)."""
    res = []
    for alt, az in skyline_altaz(radec, jd, lat, lon, pressure_kpa, temp_c):
        h = table.at(az)
        if h is not None:
            res.append(alt - h)
    if len(res) < 0.8 * len(radec):
        return None
    med = sorted(res)[len(res) // 2]
    kept = [r - med for r in res if abs(r - med) <= clip_deg]
    if len(kept) < 0.5 * len(res):
        return {"bias": med, "rms": float("inf"), "kept": len(kept), "n": len(res)}
    rms = math.sqrt(sum(r * r for r in kept) / len(kept))
    return {"bias": med, "rms": rms, "kept": len(kept), "n": len(res)}


def _score(c, free_bias):
    if c is None or c["rms"] == float("inf"):
        return float("inf")
    return c["rms"] if free_bias else math.hypot(c["bias"], c["rms"])


def search_time(radec, table, jd_lo, jd_hi, step_s, lat, lon, pressure_kpa, temp_c, free_bias):
    best = (float("inf"), None, None)
    curve = []
    n = int(round((jd_hi - jd_lo) * 86400 / step_s))
    for k in range(n + 1):
        jd = jd_lo + k * step_s / 86400.0
        c = fit_cost(radec, table, jd, lat, lon, pressure_kpa, temp_c)
        s = _score(c, free_bias)
        curve.append((jd, s, c))
        if s < best[0]:
            best = (s, jd, c)
    return best, curve


def _jd_to_iso(jd):
    return (datetime(1970, 1, 1, tzinfo=timezone.utc) + timedelta(seconds=(jd - 2440587.5) * 86400)).isoformat(timespec="seconds")


def run_clock(photo_id, archive: Path, cache: Path, viewpoints, eye_offsets, x_range, y_band, dem_path: Path,
              pressure_kpa, temp_c, span_h=6.0, out=None, log=print):
    """Fit the capture instant by matching the frame's skyline, placed on the sky by the solve's WCS, to the
    terrain horizon seen from each candidate viewpoint. Prints; writes only --out. Never applies anything."""
    from .terrain import read_dem
    photo = find_photo(photo_id)
    _manifest, solves = load_cache(cache)
    solve = solves.get(photo_id)
    if not solve or not solve.get("solved") or solve["image_sha256"] != photo["sha256"]:
        raise SkyError(f"{photo_id}: no solve for this file")
    wcs = Wcs.from_dict(solve["wcs"])
    src = source_file(photo, archive)
    with Image.open(src) as im:
        lum = im.convert("L")
    skyline = extract_skyline(lum, x_range, y_band)
    if len(skyline) < 50:
        raise SkyError(f"only {len(skyline)} skyline columns found; not enough to fit")
    radec = skyline_radec(wcs, skyline)
    coarse_radec = radec[::4]
    t = photo["time"]
    cam_utc = parse_utc(t["corrected_utc"]) - timedelta(seconds=t.get("offset_applied_s", 0))
    shutter = (photo.get("exposure") or {}).get("shutter_s") or 0.0
    jd_cam = julian_date(cam_utc)
    jd_mid = julian_date(cam_utc + timedelta(seconds=shutter / 2))
    log(f"skyline: {len(skyline)} columns, x {skyline[0][0]:.0f} to {skyline[-1][0]:.0f} (FITS px); "
        f"camera DateTimeOriginal read as UTC {cam_utc.isoformat()} (camera_offset {t.get('camera_offset')}); "
        f"mid-exposure +{shutter / 2:.0f} s")
    grid = read_dem(dem_path)
    report = {"photo": photo_id, "camera_utc": cam_utc.isoformat(), "shutter_s": shutter,
              "skyline_columns": len(skyline), "x_range": list(x_range), "y_band": list(y_band),
              "pressure_kpa": pressure_kpa, "temp_c": temp_c, "dem": str(Path(dem_path).name), "fits": []}
    coarse_step = 0.25
    coarse_az = [i * coarse_step for i in range(int(360 / coarse_step))]
    for lat, lon, label in viewpoints:
        ground = grid.sample_bilinear(lon, lat)
        prof = terrain_profiles(grid, lat, lon, coarse_az)
        table = HorizonTable(0.0, coarse_step, horizon_from_profiles(prof, ground + eye_offsets[0]))
        (s0, jd0, c0), _ = search_time(coarse_radec, table, jd_mid - span_h / 24, jd_mid + span_h / 24, 120.0,
                                       lat, lon, pressure_kpa, temp_c, free_bias=True)
        if jd0 is None:
            log(f"{label}: no time in +-{span_h} h puts the skyline on this horizon")
            report["fits"].append({"viewpoint": label, "lat": lat, "lon": lon, "coarse": None})
            continue
        # fine: the azimuths the skyline spans within 30 min of the coarse best, padded
        azs = [az for jd in (jd0 - 1 / 48, jd0, jd0 + 1 / 48) for _a, az in skyline_altaz(radec, jd, lat, lon, pressure_kpa, temp_c)]
        a0, a1 = math.floor(min(azs)) - 3.0, math.ceil(max(azs)) + 3.0
        fine_step = 0.02
        fine_az = [a0 + i * fine_step for i in range(int((a1 - a0) / fine_step) + 1)]
        fprof = terrain_profiles(grid, lat, lon, fine_az)
        for eo in eye_offsets:
            ftable = HorizonTable(a0, fine_step, horizon_from_profiles(fprof, ground + eo))
            row = {"viewpoint": label, "lat": lat, "lon": lon, "ground_m": round(ground, 1), "eye_offset_m": eo,
                   "coarse_utc": _jd_to_iso(jd0)}
            for free in (True, False):
                (s, jd, c), curve = search_time(radec, ftable, jd0 - 1 / 48, jd0 + 1 / 48, 5.0, lat, lon,
                                                pressure_kpa, temp_c, free_bias=free)
                if jd is None:
                    continue
                # the interval where the score stays within 10 percent of its minimum
                ok = [cjd for cjd, cs, _c in curve if cs <= s * 1.1]
                key = "shape" if free else "shape+height"
                row[key] = {"mid_exposure_utc": _jd_to_iso(jd),
                            "capture_utc": _jd_to_iso(jd - shutter / 2 / 86400),
                            "offset_s": round((jd - jd_mid) * 86400, 1),
                            "rms_deg": round(c["rms"], 4), "bias_deg": round(c["bias"], 4),
                            "kept": c["kept"], "n": c["n"],
                            "within_10pct_s": [round((min(ok) - jd_mid) * 86400), round((max(ok) - jd_mid) * 86400)]}
            report["fits"].append(row)
            sh, sb = row.get("shape"), row.get("shape+height")
            log(f"{label} (ground {ground:.1f} m, eye {eo:+g} m): "
                + (f"shape fit {sh['offset_s']:+.0f} s (rms {sh['rms_deg']:.3f} deg, bias {sh['bias_deg']:+.3f}, "
                   f"10% band {sh['within_10pct_s'][0]:+d}..{sh['within_10pct_s'][1]:+d} s); " if sh else "")
                + (f"shape+height {sb['offset_s']:+.0f} s (rms {sb['rms_deg']:.3f}, bias {sb['bias_deg']:+.3f})" if sb else ""))
    report["offset_meaning"] = ("seconds to add to the camera's DateTimeOriginal (read with its own +01:00 tag) to "
                                "reach the fitted instant; a candidate for Jack to confirm, never applied")
    if out:
        _atomic_write_bytes(Path(out), _json_bytes(report))
    return report


# --- CLI -----------------------------------------------------------------------------------


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.sky", description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    sp = sub.add_parser("fetch")
    sp.add_argument("--cache-dir", default=str(cache_dir()))
    sp.add_argument("--refresh", action="store_true")
    sp = sub.add_parser("fetch-index")
    sp.add_argument("--index-dir", default=os.environ.get(INDEX_ENV) or str(DEFAULT_INDEX))
    for name in ("solve", "check", "clock"):
        sp = sub.add_parser(name)
        sp.add_argument("photo_id")
        sp.add_argument("--archive", default=str(paths.DEFAULT_ARCHIVE))
        sp.add_argument("--cache-dir", default=str(cache_dir()))
        if name == "solve":
            sp.add_argument("--index-dir", default=os.environ.get(INDEX_ENV) or str(DEFAULT_INDEX))
            sp.add_argument("--work", help="keep solve-field's files in this folder (default: a temp folder, removed)")
        if name == "clock":
            sp.add_argument("--viewpoint", action="append", required=True, metavar="LAT,LON[,LABEL]",
                            help="a candidate camera position; repeat for several")
            sp.add_argument("--eye", default="1.5", help="eye heights above the DEM surface in m, comma-separated")
            sp.add_argument("--x-range", default="1,5568", help="skyline columns to use, FITS px (exclude occluders)")
            sp.add_argument("--y-band", default="2500,3600", help="rows to search for the skyline, FITS px")
            sp.add_argument("--dem", default=str(paths.PIPELINE_DIR / "terrain_cache" / "source" /
                                                 "Copernicus_DSM_COG_10_N47_00_E013_00_DEM.tif"),
                            help="a Copernicus GLO-30 tile (T8's cache) covering 30 km around the viewpoints")
            sp.add_argument("--pressure-kpa", type=float, default=91.7, help="air pressure for refraction")
            sp.add_argument("--temp-c", type=float, default=5.0, help="air temperature for refraction")
            sp.add_argument("--span-h", type=float, default=6.0, help="search the camera time +- this many hours")
            sp.add_argument("--out", help="also write the fit as JSON here (never under pipeline/config/)")
    sp = sub.add_parser("build")
    sp.add_argument("--cache-dir", default=str(cache_dir()))
    sp.add_argument("--out", default=str(out_dir()))
    args = ap.parse_args(argv)
    try:
        if args.cmd == "fetch":
            fetch(Path(args.cache_dir), refresh=args.refresh)
        elif args.cmd == "fetch-index":
            fetch_index(Path(args.index_dir))
        elif args.cmd == "solve":
            solve(args.photo_id, Path(args.archive), Path(args.index_dir), Path(args.cache_dir),
                  work=Path(args.work) if args.work else None)
        elif args.cmd == "check":
            run_check(args.photo_id, Path(args.archive), Path(args.cache_dir))
        elif args.cmd == "clock":
            if args.out and Path(args.out).resolve().is_relative_to((paths.PIPELINE_DIR / "config").resolve()):
                raise SkyError("the clock estimate is a candidate for Jack; it is never written to pipeline/config/")
            vps = []
            for v in args.viewpoint:
                parts = v.split(",")
                vps.append((float(parts[0]), float(parts[1]), parts[2] if len(parts) > 2 else f"{parts[0]},{parts[1]}"))
            run_clock(args.photo_id, Path(args.archive), Path(args.cache_dir), vps,
                      [float(e) for e in args.eye.split(",")],
                      tuple(float(v) for v in args.x_range.split(",")), tuple(float(v) for v in args.y_band.split(",")),
                      Path(args.dem), args.pressure_kpa, args.temp_c, span_h=args.span_h, out=args.out)
        elif args.cmd == "build":
            build(Path(args.cache_dir), Path(args.out))
    except SkyError as e:
        print(f"error: sky: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
