"""The world's frame, and where the sun and moon stand in it.

World metres: x east, y up, z south, the origin at the anchor (the photo's spot, or the place asked for) and y = 0 at
the ground there. The plan is an azimuthal equidistant projection on the anchor, so bearings and distances from the
photographer are exact however far away a mountain is. Heights far off are lowered by the Earth's curve less the air's
refraction, as an eye at the origin sees them.
"""

from __future__ import annotations

import math
from datetime import datetime, timezone

import numpy as np
from pyproj import Transformer

EARTH_R = 6371008.8
REFRACTION = 0.13


class Frame:
    def __init__(self, lat: float, lon: float):
        self.lat, self.lon = float(lat), float(lon)
        proj = f"+proj=aeqd +lat_0={self.lat} +lon_0={self.lon} +datum=WGS84 +units=m"
        self._to = Transformer.from_crs("EPSG:4326", proj, always_xy=True)
        self._from = Transformer.from_crs(proj, "EPSG:4326", always_xy=True)
        self.crs = proj

    def xz(self, lat, lon):
        e, n = self._to.transform(lon, lat)
        return np.asarray(e), -np.asarray(n)

    def latlon(self, x, z):
        quick = self._of_a_lattice(np.asarray(x), np.asarray(z))
        if quick is not None:
            return quick
        lon, lat = self._from.transform(x, -np.asarray(z))
        return np.asarray(lat), np.asarray(lon)

    def _of_a_lattice(self, x: np.ndarray, z: np.ndarray):
        """The same for the cells of a grid, some fifty times sooner: over a few hundred kilometers both are so smooth that a polynomial through 33 x 33 points
        gives every one to within a ten-thousandth of a millimeter. None where these are no rows and columns, or where the fit is not that good (at the date line)."""
        if x.ndim != 2 or x.shape != z.shape or x.size < 20000 or min(x.shape) < 2 or not ((x == x[:1]).all() and (z == z[:, :1]).all()):
            return None
        xs, zs = x[0].astype(float), z[:, 0].astype(float)
        spans = [(q.min(), np.ptp(q)) for q in (xs, zs)]
        if not all(wide > 0 for _, wide in spans):
            return None
        knots = np.cos(np.pi * (np.arange(33) + .5) / 33)
        terms = lambda q: np.cos(np.arange(9) * np.arccos(np.clip(q, -1, 1))[:, None])
        K = terms(knots)
        back, (across, down) = np.linalg.pinv(K), (terms((q - low) / wide * 2 - 1) for q, (low, wide) in zip((xs, zs), spans))
        kx, kz = ((knots + 1) / 2 * wide + low for low, wide in spans)
        lon, lat = self._from.transform(*np.meshgrid(kx, -kz))
        out = []
        for a in (lat, lon):
            c = back @ a @ back.T
            if not np.abs(K @ c @ K.T - a).max() < 1e-10:
                return None
            out.append(down @ c @ across.T)
        return tuple(out)

    def to_crs(self, epsg):
        return Transformer.from_crs(self.crs, epsg, always_xy=True)

    def bbox(self, half: float) -> tuple[float, float, float, float]:
        """west, south, east, north of a square of half-width `half` metres."""
        t = np.linspace(-half, half, 9)
        xs = np.concatenate([t, t, np.full(9, -half), np.full(9, half)])
        zs = np.concatenate([np.full(9, -half), np.full(9, half), t, t])
        la, lo = self.latlon(xs, zs)
        return float(lo.min()), float(la.min()), float(lo.max()), float(la.max())


def drop(d2):
    """How far the ground at squared distance d2 falls below the origin's level plane (curvature less refraction)."""
    return d2 * (1 - REFRACTION) / (2 * EARTH_R)


def _julian(t: datetime) -> float:
    return t.astimezone(timezone.utc).timestamp() / 86400.0 + 2440587.5


def _altaz(ra: float, dec: float, lat: float, lon: float, d: float) -> tuple[float, float]:
    gmst = (280.46061837 + 360.98564736629 * d) % 360
    h = math.radians(gmst + lon) - ra
    la = math.radians(lat)
    alt = math.asin(math.sin(la) * math.sin(dec) + math.cos(la) * math.cos(dec) * math.cos(h))
    az = math.atan2(-math.cos(dec) * math.sin(h), math.sin(dec) * math.cos(la) - math.cos(dec) * math.sin(la) * math.cos(h))
    return math.degrees(alt), math.degrees(az) % 360


def sun(lat: float, lon: float, t: datetime) -> tuple[float, float]:
    """Altitude (with refraction) and compass bearing of the sun, degrees. Good to about 0.01 degrees."""
    d = _julian(t) - 2451545.0
    g = math.radians((357.529 + 0.98560028 * d) % 360)
    q = (280.459 + 0.98564736 * d) % 360
    lam = math.radians(q + 1.915 * math.sin(g) + 0.020 * math.sin(2 * g))
    e = math.radians(23.439 - 0.00000036 * d)
    ra = math.atan2(math.cos(e) * math.sin(lam), math.cos(lam))
    dec = math.asin(math.sin(e) * math.sin(lam))
    alt, az = _altaz(ra, dec, lat, lon, d)
    if alt > -1:
        alt += 1.02 / math.tan(math.radians(alt + 10.3 / (alt + 5.11))) / 60
    return alt, az


def moon(lat: float, lon: float, t: datetime) -> tuple[float, float, float]:
    """Altitude, bearing and lit fraction of the moon (low-precision series, about 0.3 degrees)."""
    d = _julian(t) - 2451545.0
    lm = math.radians((218.316 + 13.176396 * d) % 360)
    m = math.radians((134.963 + 13.064993 * d) % 360)
    f = math.radians((93.272 + 13.229350 * d) % 360)
    lam = lm + math.radians(6.289 * math.sin(m))
    beta = math.radians(5.128 * math.sin(f))
    e = math.radians(23.439)
    ra = math.atan2(math.sin(lam) * math.cos(e) - math.tan(beta) * math.sin(e), math.cos(lam))
    dec = math.asin(math.sin(beta) * math.cos(e) + math.cos(beta) * math.sin(e) * math.sin(lam))
    alt, az = _altaz(ra, dec, lat, lon, d)
    # parallax lowers the moon by up to a degree
    alt -= 0.95 * math.cos(math.radians(alt))
    g = math.radians((357.529 + 0.98560028 * d) % 360)
    ls = math.radians((280.459 + 0.98564736 * d) % 360) + math.radians(1.915) * math.sin(g)
    phase = math.acos(max(-1, min(1, math.cos(beta) * math.cos(lam - ls))))
    return alt, az, (1 - math.cos(phase)) / 2


def direction(alt: float, az: float) -> list[float]:
    """Unit vector in world axes toward an altitude and a compass bearing."""
    a, b = math.radians(alt), math.radians(az)
    return [math.cos(a) * math.sin(b), math.sin(a), -math.cos(a) * math.cos(b)]
