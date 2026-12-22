"""How disturbed the Earth's magnetic field was: the Kp index, which says how far from the poles aurora reached (GFZ Potsdam, no key)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from .. import net

API = "https://kp.gfz.de/app/json/"
CREDIT = ("Kp index by GFZ Potsdam, doi:10.5880/Kp.0001 (CC BY 4.0)", "https://kp.gfz.de/")


def kp(t: datetime) -> float:
    """Kp, 0 to 9, over the three hours that hold t."""
    t = t.astimezone(timezone.utc)
    if t > datetime.now(timezone.utc):
        raise net.Unavailable("no record of the magnetic field yet")
    start = t.replace(hour=t.hour // 3 * 3, minute=0, second=0, microsecond=0)
    iso = lambda d: d.strftime("%Y-%m-%dT%H:%M:%SZ")
    j = net.get_json(API, params=dict(start=iso(start), end=iso(start + timedelta(hours=2, minutes=59)), index="Kp"))
    v = [float(k) for k in j.get("Kp") or [] if k is not None and 0 <= float(k) <= 9]
    if not v:
        raise net.Unavailable("the magnetic record has a gap at this hour")
    return v[0]


def latitude(lat: float, lon: float) -> float:
    """Degrees from the magnetic equator, either side."""
    import math
    a, b, p, q = (math.radians(v) for v in (lat, lon, 80.8, -72.7))
    return abs(math.degrees(math.asin(math.sin(a) * math.sin(p) + math.cos(a) * math.cos(p) * math.cos(q - b))))
