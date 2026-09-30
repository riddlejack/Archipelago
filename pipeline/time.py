"""Capture time: parse what the camera wrote and record how far it can be trusted.

T0 baseline (T1 replaces the correction step with iPhone-anchor offsets):

* camera_local is DateTimeOriginal exactly as written, even when it is garbage.
* If the camera wrote a UTC offset (OffsetTimeOriginal), UTC = camera time minus
  that offset; otherwise the camera time is read in the trip's IANA zone.
  corrected_local is that instant shown in the trip's zone.
* correction_source is `gps-exif` only when the file carries GPS coordinates and
  an offset, and, where a GPS timestamp exists, the two clocks agree within
  GPS_CLOCK_TOLERANCE_S. Everything else is `none`, offset_applied_s is 0, and
  downstream time-derived features must exclude it until corrected.
* A missing or unparseable DateTimeOriginal never stops the run. The asset gets
  correction_source `none`, camera_clock `missing`/`unparseable`, and the
  corrected fields fall back to 00:00 local on the trip's start date with
  basis `trip-start`, the time equivalent of an area-only location.

Extra keys beyond the schema (allowed; the schema is open): camera_offset,
camera_clock, basis, gps_clock_delta_s.
"""

import re
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

GPS_CLOCK_TOLERANCE_S = 600
_DT_RE = re.compile(r"^\s*(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})\s*$")
_OFF_RE = re.compile(r"^([+-])(\d{2}):(\d{2})$")


def parse_exif_datetime(raw, subsec=None):
    """Strict parse of 'YYYY:MM:DD HH:MM:SS'. Returns a naive datetime or None."""
    if raw is None:
        return None
    m = _DT_RE.match(str(raw))
    if not m:
        return None
    try:
        dt = datetime(*(int(g) for g in m.groups()))
    except ValueError:  # e.g. 2025:02:31 or 25:61:99
        return None
    if dt.year < 1990:  # 0000:00:00 is rejected above; this catches unset camera clocks
        return None
    if subsec and str(subsec).isdigit():
        frac = str(subsec)[:6].ljust(6, "0")
        dt = dt.replace(microsecond=int(frac))
    return dt


def parse_offset(raw):
    if raw is None:
        return None
    s = str(raw).strip()
    if s == "Z":
        return timedelta(0)
    m = _OFF_RE.match(s)
    if not m:
        return None
    sign = -1 if m.group(1) == "-" else 1
    hours, minutes = int(m.group(2)), int(m.group(3))
    if hours > 14 or minutes > 59:
        return None
    return sign * timedelta(hours=hours, minutes=minutes)


def _gps_utc(exif):
    ds, ts = exif.get("gps_datestamp"), exif.get("gps_timestamp")
    if not ds or not ts:
        return None
    try:
        y, mo, d = (int(x) for x in ds.split(":"))
        parts = [float(x) for x in ts.replace(" ", ":").split(":")]
        h, mi, s = parts[0], parts[1], parts[2]
        return datetime(y, mo, d, tzinfo=timezone.utc) + timedelta(hours=h, minutes=mi, seconds=s)
    except (ValueError, IndexError):
        return None


def iso_utc(dt):
    return dt.astimezone(timezone.utc).replace(microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")


def iso_local(dt):
    return dt.replace(microsecond=0).isoformat()


def capture_date(exif, trip):
    """Calendar date used in the photo id: the camera's own date, or the trip start."""
    dt = parse_exif_datetime(exif.get("dto"))
    return dt.date() if dt else date.fromisoformat(trip.start)


def time_for(exif, trip):
    tz = ZoneInfo(trip.tz)
    raw = exif.get("dto")
    offset_raw = exif.get("offset")
    dt = parse_exif_datetime(raw, exif.get("subsec"))

    if dt is None:
        local = datetime.fromisoformat(trip.start).replace(tzinfo=tz)
        return {
            "camera_local": "" if raw is None else str(raw),
            "corrected_utc": iso_utc(local),
            "corrected_local": iso_local(local),
            "tz": trip.tz,
            "offset_applied_s": 0,
            "correction_source": "none",
            "camera_offset": offset_raw,
            "camera_clock": "missing" if raw in (None, "") else "unparseable",
            "basis": "trip-start",
        }

    off = parse_offset(offset_raw)
    if off is not None:
        utc = (dt - off).replace(tzinfo=timezone.utc)
        basis = "camera-offset"
    else:
        utc = dt.replace(tzinfo=tz).astimezone(timezone.utc)
        basis = "trip-zone"

    source = "none"
    gps_delta = None
    has_gps = exif.get("gps_lat") is not None and exif.get("gps_lon") is not None
    if has_gps and off is not None:
        g = _gps_utc(exif)
        if g is not None:
            gps_delta = int(round((utc - g).total_seconds()))
        if gps_delta is None or abs(gps_delta) <= GPS_CLOCK_TOLERANCE_S:
            source = "gps-exif"

    out = {
        "camera_local": str(raw),
        "corrected_utc": iso_utc(utc),
        "corrected_local": iso_local(utc.astimezone(tz)),
        "tz": trip.tz,
        "offset_applied_s": 0,
        "correction_source": source,
        "camera_offset": offset_raw,
        "camera_clock": "ok",
        "basis": basis,
    }
    if gps_delta is not None:
        out["gps_clock_delta_s"] = gps_delta
    return out


def assign_times(assets, trips):
    """Batch entry point. T1 keeps this signature and adds anchor-derived offsets."""
    for a in assets:
        a.time = time_for(a.exif, trips[a.trip])
