"""Capture time: parse what the camera wrote, then correct camera clocks from iPhone anchors.

Baseline, per file (T0, unchanged by T1; the GPS rule tightened by G4):

* camera_local is DateTimeOriginal exactly as written, even when it is garbage.
* If the camera wrote a UTC offset (OffsetTimeOriginal), UTC = camera time minus
  that offset; otherwise the camera time is read in the trip's IANA zone.
  corrected_local is that instant shown in the trip's zone.
* correction_source is `gps-exif` only when the file carries GPS coordinates,
  an offset, and a GPS date and time that both parse (gps_clock: GPSDateStamp
  YYYY:MM:DD and GPSTimeStamp H:M:S[.fff], one or two ASCII digits each and in
  range, nothing else) and agree with the camera clock within
  GPS_CLOCK_TOLERANCE_S. Coordinates alone say nothing about the clock: a
  geotagging tool can write coordinates into a camera frame after the fact and
  no GPS time (exiftool does, in tests/test_time.py), and four real iPhone 14
  photos in the Brussels folder carry coordinates and an offset but no GPS
  time. So coordinates with no GPS time, with only a GPS date or only a GPS
  time, or with one that does not parse leave the source `none`, and a camera
  frame in that state goes to the anchor search below like any frame without
  GPS. (Before G4, September 30, 2026, a missing or unparseable GPS time
  counted as agreeing.) Everything else starts as `none`, offset_applied_s 0.
  An agreeing GPS time shows that the two clocks agree within the tolerance,
  not that the capture time is right to the second.
* An iPhone photo with coordinates but no usable GPS time stays `none` for good:
  iPhones are never anchored frames (needs_anchor), and nothing else corrects
  them. The anchor search still counts such a photo as a reference (step 1
  below) when it carries OffsetTimeOriginal, because step 1 trusts the phone's
  network-set clock and rejects a reference only on a GPS time that parses and
  disagrees; G4 left that rule as T1 wrote it.
* A missing or unparseable DateTimeOriginal never stops the run. The asset gets
  correction_source `none`, camera_clock `missing`/`unparseable`, and the
  corrected fields fall back to 00:00 local on the trip's start date with
  basis `trip-start`, the time equivalent of an area-only location.

Anchor correction, per camera body per trip (T1):

A camera without GPS (the Nikon) has a clock nobody checks. An iPhone's clock is
network-set, so an iPhone photo taken in the same session as a camera frame
measures the camera's error: delta = camera UTC (from the camera's own clock and
offset tag) minus iPhone UTC. The offset is the median delta over the anchors.

Nothing says which iPhone photo belongs with which frame, and the error can be
hours (a zone never changed) as well as minutes (drift), so the offset is a
search over hypotheses h, and a coincidence has to be ruled out first. On this
archive that is the hard part: friends' phones photograph all day, so almost
any h lines some frames up with some iPhone photo. On the real Brussels folder
(280 frames, 196 iPhone photos, not a selected trip) the best hypothesis, +58 s,
has 29 anchors and +1h13m has 28, so even the best-covered trip cannot say
which is right.

1. Frames are every file of the same body (make, model, serial) in the trip's
   archive folders, not only the selected ones; identical capture instants
   (re-exports of one frame) count once. References are iPhone photos in the
   same folders with DateTimeOriginal and OffsetTimeOriginal, excluding any
   whose GPS timestamp disagrees with that by more than GPS_CLOCK_TOLERANCE_S.
2. Bursts and stacks are collapsed: times within BURST_GAP_S of the previous
   one extend the same shot, an interval. Seven frames in twenty seconds are
   one piece of evidence, not seven.
3. At hypothesis h, a camera shot and an iPhone shot coincide when the camera
   shot shifted by -h comes within ANCHOR_WINDOW_S of the iPhone shot. anchors(h)
   is the smaller of the number of camera shots and of iPhone shots that take
   part in a coincidence; sessions(h) is the same count over outings (a new
   outing starts when a shot begins more than SESSION_GAP_S after the previous
   shot ended).
4. h runs from -SEARCH_LIMIT_S to +SEARCH_LIMIT_S in SEARCH_STEP_S steps. The
   best h has the most anchors, then sessions, then the smallest |h|. The
   best-scoring range is the run of consecutive grid hypotheses around it with
   the same anchors and sessions. Its rival is the best h more than two windows
   from the centre of that range (not from the grid's best h, which sits at the
   range's edge nearest zero and would let the true peak's own shoulder count
   as its rival). The best h is accepted only with at least MIN_ANCHORS anchors
   in at least MIN_SESSIONS sessions and at least PEAK_RATIO times the rival's
   anchors.
5. The offset is the median (frame - iPhone) over the anchors, one pair per
   camera shot, re-paired once at that median and re-checked. corrected UTC =
   camera UTC - offset, and offset_applied_s = -offset.

Calibration on this archive (pipeline/tests/test_time.py): shifting each of
nine trips' real iPhone times by 1 to 3 days either way breaks every true
pairing; none of those 54 null trials passes the rule, while with PEAK_RATIO
relaxed to 1 a day-shifted Wyoming passes with a -2h52m "offset". No real trip
passes it either as of September 29, 2026: the method says "no offset" when the
data cannot tell, and here it cannot.

When no offset is accepted the frames keep correction_source `none` and
downstream time-derived features must exclude them until Jack confirms a time.
A derived offset is a statement about coincidences between two clocks, not
proof of the capture time.

Manual offsets (T1b): pipeline/config/clock-offsets.json (or the file named by
the PHOTO_CLOCK_OFFSETS environment variable) holds offsets Jack has confirmed
himself, one per trip and camera model. Only Jack fills it; it ships empty. An
entry applies to the same frames the anchor rule would correct, sets
correction_source `manual` and offset_applied_s to his value, and overrides the
anchor rule's result, which is still computed and printed beside it. An empty
list changes nothing. A malformed file, an entry for an unknown trip or an
iPhone, a duplicate, or an entry that would match two bodies of one model in a
trip fails the run; an entry that matches no selected frame is only reported.

Extra keys beyond the schema (allowed; the schema is open): camera_offset,
camera_clock, basis; on a file with coordinates and an offset, gps_clock
(ok | absent | date-only | time-only | unparseable) and, when it is ok,
gps_clock_delta_s (camera minus GPS, seconds); and on camera frames the anchor
provenance anchor_status, anchor_count, anchor_sessions, anchor_median_delta_s,
anchor_window_s, plus manual_basis, manual_confirmed_by and
manual_confirmed_on when a manual offset applies.
"""

import json
import os
import re
import statistics
from bisect import bisect_left
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Optional
from zoneinfo import ZoneInfo

GPS_CLOCK_TOLERANCE_S = 600

ANCHOR_WINDOW_S = 600      # "same session": ten minutes, the same radius as the GPS sidecar step
BURST_GAP_S = 60           # a burst or a stack is one shot
SESSION_GAP_S = 1800       # shots closer than this belong to one outing, so they are one coincidence
MIN_ANCHORS = 3
MIN_SESSIONS = 2
PEAK_RATIO = 2.0           # the best hypothesis needs this many times the anchors of its best rival
SEARCH_LIMIT_S = 14 * 3600  # any zone mistake on Earth
SEARCH_STEP_S = 60

DEFAULT_CLOCK_OFFSETS = Path(__file__).resolve().parent / "config" / "clock-offsets.json"
CLOCK_OFFSETS_ENV = "PHOTO_CLOCK_OFFSETS"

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


_GPS_DATE_RE = re.compile(r"^\s*(\d{4}):(\d{2}):(\d{2})\s*$", re.ASCII)
_GPS_TIME_RE = re.compile(r"^\s*(\d{1,2}):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\s*$", re.ASCII)


def gps_clock(exif):
    """(status, UTC) of the file's own GPS date and time, parsed strictly.

    status is `ok` (UTC is an aware datetime), or `absent`, `date-only`,
    `time-only` or `unparseable` (UTC is None). Strict means exactly
    YYYY:MM:DD (a real calendar date) and H:M:S[.fff] (one or two ASCII
    digits each) with hours < 24, minutes < 60 and seconds < 60: a value such
    as 15:110:36, which a lenient reading would add up to 16:50:36, is
    unparseable, not a time that happens to agree.
    """
    ds, ts = exif.get("gps_datestamp"), exif.get("gps_timestamp")
    ds = None if ds is None or str(ds).strip() == "" else str(ds)
    ts = None if ts is None or str(ts).strip() == "" else str(ts)
    if ds is None and ts is None:
        return "absent", None
    if ts is None:
        return "date-only", None
    if ds is None:
        return "time-only", None
    dm, tm = _GPS_DATE_RE.match(ds), _GPS_TIME_RE.match(ts)
    if not dm or not tm:
        return "unparseable", None
    h, mi, s = int(tm.group(1)), int(tm.group(2)), float(tm.group(3))
    if h > 23 or mi > 59 or s >= 60:
        return "unparseable", None
    try:
        day = datetime(*(int(g) for g in dm.groups()), tzinfo=timezone.utc)
    except ValueError:  # 2025:02:31, 0000:00:00
        return "unparseable", None
    return "ok", day + timedelta(hours=h, minutes=mi, seconds=s)


def _gps_utc(exif):
    """T1's lenient reading of the GPS time, kept for the reference check in
    iphone_utc (anchor rule step 1, unchanged by G4). The gps-exif decision in
    time_for uses gps_clock instead.

    None when the value does not parse. That includes a value too large for a
    date (G5): exiftool reads a GPSTimeStamp of 99999999/1 hours back as
    99999999:00:00, and inf or 1e400 read as floats overflow too; before G5 the
    OverflowError stopped the whole run. Every value that parsed before parses
    to the same instant."""
    ds, ts = exif.get("gps_datestamp"), exif.get("gps_timestamp")
    if not ds or not ts:
        return None
    try:
        y, mo, d = (int(x) for x in ds.split(":"))
        parts = [float(x) for x in ts.replace(" ", ":").split(":")]
        h, mi, s = parts[0], parts[1], parts[2]
        return datetime(y, mo, d, tzinfo=timezone.utc) + timedelta(hours=h, minutes=mi, seconds=s)
    except (ValueError, IndexError, OverflowError):
        return None


def iso_utc(dt):
    return dt.astimezone(timezone.utc).replace(microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")


def iso_local(dt):
    return dt.replace(microsecond=0).isoformat()


def capture_date(exif, trip):
    """Calendar date used in the photo id: the camera's own date, or the trip start."""
    dt = parse_exif_datetime(exif.get("dto"))
    return dt.date() if dt else date.fromisoformat(trip.start)


def camera_utc(exif, tz_name):
    """(UTC instant the camera's own clock and offset tag claim, basis) or (None, None)."""
    dt = parse_exif_datetime(exif.get("dto"), exif.get("subsec"))
    if dt is None:
        return None, None
    off = parse_offset(exif.get("offset"))
    if off is not None:
        return (dt - off).replace(tzinfo=timezone.utc), "camera-offset"
    return dt.replace(tzinfo=ZoneInfo(tz_name)).astimezone(timezone.utc), "trip-zone"


def time_for(exif, trip):
    tz = ZoneInfo(trip.tz)
    raw = exif.get("dto")
    offset_raw = exif.get("offset")
    utc, basis = camera_utc(exif, trip.tz)

    if utc is None:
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

    # gps-exif needs positive evidence: a GPS date and time that parse and agree.
    # Coordinates without one leave the source `none` (G4).
    source = "none"
    gps_status = None
    gps_delta = None
    has_gps = exif.get("gps_lat") is not None and exif.get("gps_lon") is not None
    if has_gps and basis == "camera-offset":
        gps_status, g = gps_clock(exif)
        if g is not None:
            gps_delta = int(round((utc - g).total_seconds()))
            if abs(gps_delta) <= GPS_CLOCK_TOLERANCE_S:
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
    if gps_status is not None:
        out["gps_clock"] = gps_status
    if gps_delta is not None:
        out["gps_clock_delta_s"] = gps_delta
    return out


def assign_times(assets, trips):
    """Baseline per file. The anchor correction runs later, in apply_anchor_offsets,
    because it needs the trip folders scanned (geo.trip_centroids has the archive
    root; build.py calls assign_times without it)."""
    for a in assets:
        a.time = time_for(a.exif, trips[a.trip])


# ---------------------------------------------------------------- anchors

def is_iphone(exif) -> bool:
    return str(exif.get("make") or "").strip().lower() == "apple" and str(exif.get("model") or "").startswith("iPhone")


def iphone_utc(exif):
    """UTC of an iPhone photo, or None when its clock cannot be trusted.

    Needs DateTimeOriginal and OffsetTimeOriginal (the phone's network clock).
    A GPS timestamp, when present, must agree within GPS_CLOCK_TOLERANCE_S.
    """
    dt = parse_exif_datetime(exif.get("dto"), exif.get("subsec"))
    off = parse_offset(exif.get("offset"))
    if dt is None or off is None:
        return None
    utc = (dt - off).replace(tzinfo=timezone.utc)
    g = _gps_utc(exif)
    if g is not None and abs((utc - g).total_seconds()) > GPS_CLOCK_TOLERANCE_S:
        return None
    return utc


def body_key(make, model, serial):
    """One physical camera. Frames without a serial only match frames without one."""
    return (
        str(make or "").strip().upper(),
        str(model or "").strip(),
        None if serial in (None, "") else str(serial).strip(),
    )


def _shots(ts, gap_s):
    """Sorted unique timestamps -> [(start, end)] where consecutive gaps <= gap_s extend a shot."""
    out = []
    for t in ts:
        if out and t - out[-1][1] <= gap_s:
            out[-1][1] = t
        else:
            out.append([t, t])
    return [tuple(x) for x in out]


def _sessions(shots, gap_s):
    """Session index per shot: a new session starts when a shot begins more than gap_s after the last one ended."""
    out, g, prev_end = [], -1, None
    for start, end in shots:
        if prev_end is None or start - prev_end > gap_s:
            g += 1
        out.append(g)
        prev_end = end
    return out


@dataclass
class OffsetResult:
    status: str  # derived | insufficient | no-iphone-photos | no-camera-frames
    frames: int
    references: int
    camera_shots: int = 0
    iphone_shots: int = 0
    offset_s: Optional[int] = None  # median camera-minus-iPhone delta; corrected = camera - offset
    anchor_count: int = 0  # coincidences counted as in the rule (step 3)
    sessions: int = 0
    pairs: list = field(default_factory=list)  # [(camera_utc, iphone_utc)], one per coinciding camera shot
    best_hypothesis_s: Optional[int] = None
    best_anchors: int = 0
    best_sessions: int = 0
    rival_hypothesis_s: Optional[int] = None
    rival_anchors: int = 0
    best_range_s: Optional[tuple] = None  # (lo, hi): grid hypotheses with the best score, around the best h
    reason: str = ""

    @property
    def median_delta_s(self):
        return self.offset_s

    def _range(self) -> str:
        if self.best_range_s is None:
            return ""
        lo, hi = self.best_range_s
        return f"; best-scoring range {fmt_delta(lo)} to {fmt_delta(hi)}, rival measured from its centre"

    def describe(self) -> str:
        head = (f"{self.frames} camera frame(s) in {self.camera_shots} shot(s), "
                f"{self.references} iPhone photo(s) in {self.iphone_shots} shot(s)")
        if self.status == "derived":
            return (f"{head}; offset derived from {self.anchor_count} anchor(s) in {self.sessions} session(s), "
                    f"best rival {self.rival_anchors} at {fmt_delta(self.rival_hypothesis_s)}: "
                    f"median camera-minus-iPhone delta {fmt_delta(self.offset_s)} ({self.offset_s:+d} s); "
                    f"applied {-self.offset_s:+d} s{self._range()}")
        if self.status == "no-iphone-photos":
            return f"{head}; no offset: no iPhone photo with a trustworthy clock in the trip folders"
        if self.status == "no-camera-frames":
            return f"{head}; no offset: no camera frame with a readable clock"
        if self.best_hypothesis_s is None:
            return f"{head}; no offset: no camera shot comes within {ANCHOR_WINDOW_S} s of an iPhone shot at any hypothesis"
        return (f"{head}; no offset: best hypothesis {fmt_delta(self.best_hypothesis_s)} has "
                f"{self.best_anchors} anchor(s) in {self.best_sessions} session(s), best rival "
                f"{self.rival_anchors} at {fmt_delta(self.rival_hypothesis_s)}; {self.reason}{self._range()}")


def fmt_delta(s):
    if s is None:
        return "n/a"
    sign = "-" if s < 0 else "+"
    s = abs(int(round(s)))
    h, rem = divmod(s, 3600)
    m, sec = divmod(rem, 60)
    return f"{sign}{h}h{m:02d}m{sec:02d}s" if h else f"{sign}{m}m{sec:02d}s"


def _coincide(cam, ref, h, window_s):
    """{camera shot index: [iPhone shot index, ...]} for shots that coincide at hypothesis h."""
    ref_starts = [r[0] for r in ref]
    ref_ends = [r[1] for r in ref]
    out = {}
    for ci, (a, b) in enumerate(cam):
        lo, hi = a - h - window_s, b - h + window_s
        j = bisect_left(ref_ends, lo)
        hits = []
        while j < len(ref) and ref_starts[j] <= hi:
            hits.append(j)
            j += 1
        if hits:
            out[ci] = hits
    return out


def _score(hits, cam_session, ref_session):
    if not hits:
        return 0, 0
    refs = {j for js in hits.values() for j in js}
    anchors = min(len(hits), len(refs))
    sessions = min(len({cam_session[i] for i in hits}), len({ref_session[j] for j in refs}))
    return anchors, sessions


def _pairs(frame_ts, ref_ts, cam, hits, h):
    """One (frame, iPhone) pair per coinciding camera shot: the pair closest to agreeing with h."""
    out = []
    for ci in sorted(hits):
        a, b = cam[ci]
        best = None
        for f in frame_ts[bisect_left(frame_ts, a):bisect_left(frame_ts, b) + 1]:
            t = f - h
            k = bisect_left(ref_ts, t)
            for j in (k - 1, k):
                if 0 <= j < len(ref_ts):
                    d = abs(t - ref_ts[j])
                    if best is None or d < best[0]:
                        best = (d, f, ref_ts[j])
        out.append((best[1], best[2]))
    return out


def derive_offset(frames, references, *, window_s=ANCHOR_WINDOW_S, burst_gap_s=BURST_GAP_S,
                  session_gap_s=SESSION_GAP_S, min_anchors=MIN_ANCHORS, min_sessions=MIN_SESSIONS,
                  peak_ratio=PEAK_RATIO, search_limit_s=SEARCH_LIMIT_S, step_s=SEARCH_STEP_S) -> OffsetResult:
    """Offset of one camera clock against iPhone clocks. frames and references are aware UTC datetimes."""
    frame_ts = sorted({f.timestamp() for f in frames})
    ref_ts = sorted({r.timestamp() for r in references})
    cam, ref = _shots(frame_ts, burst_gap_s), _shots(ref_ts, burst_gap_s)
    res = OffsetResult(status="insufficient", frames=len(frame_ts), references=len(ref_ts),
                       camera_shots=len(cam), iphone_shots=len(ref))
    if not frame_ts:
        res.status = "no-camera-frames"
        return res
    if not ref_ts:
        res.status = "no-iphone-photos"
        return res
    cam_session, ref_session = _sessions(cam, session_gap_s), _sessions(ref, session_gap_s)

    scored = []
    for h in range(-search_limit_s, search_limit_s + 1, step_s):
        n, s = _score(_coincide(cam, ref, h, window_s), cam_session, ref_session)
        if n:
            scored.append((n, s, h))
    if not scored:
        res.reason = "nothing coincides"
        return res
    best_n, best_s, best_h = max(scored, key=lambda x: (x[0], x[1], -abs(x[2])))
    # The tie-break puts best_h at the edge of its plateau nearest zero. The
    # rival is measured from the centre of that plateau, the run of consecutive
    # grid hypotheses with the same score, so the true peak's own shoulder
    # (extra frames a few minutes from the same iPhone photos) is not its rival.
    score_at = {h: (n, s) for n, s, h in scored}
    lo = hi = best_h
    while score_at.get(lo - step_s) == (best_n, best_s):
        lo -= step_s
    while score_at.get(hi + step_s) == (best_n, best_s):
        hi += step_s
    centre = (lo + hi) / 2
    res.best_range_s = (lo, hi)
    rivals = [x for x in scored if abs(x[2] - centre) > 2 * window_s]
    rival = max(rivals, key=lambda x: (x[0], x[1], -abs(x[2] - centre))) if rivals else (0, 0, None)
    # The grid keeps the edge of a plateau nearest zero; report its centre, the
    # median delta of the pairs it makes, whether or not it is accepted.
    first = _pairs(frame_ts, ref_ts, cam, _coincide(cam, ref, best_h, window_s), best_h)
    h = statistics.median(f - r for f, r in first)
    res.best_hypothesis_s, res.best_anchors, res.best_sessions = int(round(h)), best_n, best_s
    res.rival_anchors, res.rival_hypothesis_s = rival[0], rival[2]

    def failing(n, s):
        need = []
        if n < min_anchors:
            need.append(f">= {min_anchors} anchors")
        if s < min_sessions:
            need.append(f">= {min_sessions} sessions")
        if n < peak_ratio * max(rival[0], 1):
            need.append(f">= {peak_ratio:g}x the rival's anchors")
        return "needs " + ", ".join(need) if need else ""

    res.reason = failing(best_n, best_s)
    if res.reason:
        return res

    # Re-pair once at the median of the best hypothesis's pairs and check again.
    hits = _coincide(cam, ref, h, window_s)
    n, s = _score(hits, cam_session, ref_session)
    res.reason = failing(n, s)
    if res.reason:
        res.reason = f"re-pairing at the median {fmt_delta(h)} left {n} anchor(s) in {s} session(s); " + res.reason
        return res
    pairs = _pairs(frame_ts, ref_ts, cam, hits, h)
    res.status = "derived"
    res.offset_s = int(round(statistics.median(f - r for f, r in pairs)))
    res.anchor_count = n
    res.sessions = s
    res.pairs = [(datetime.fromtimestamp(f, timezone.utc), datetime.fromtimestamp(r, timezone.utc)) for f, r in pairs]
    return res


def apply_offset(time_dict, exif, tz_name, result: OffsetResult):
    """Return the time dict with the anchor result applied (derived) or recorded (not derived)."""
    t = dict(time_dict)
    if result.status != "derived":
        t["anchor_status"] = result.status
        return t
    utc, _ = camera_utc(exif, tz_name)
    corrected = utc - timedelta(seconds=result.offset_s)
    t["corrected_utc"] = iso_utc(corrected)
    t["corrected_local"] = iso_local(corrected.astimezone(ZoneInfo(tz_name)))
    t["offset_applied_s"] = -result.offset_s
    t["correction_source"] = "iphone-anchor"
    t["anchor_status"] = "derived"
    t["anchor_count"] = result.anchor_count
    t["anchor_sessions"] = result.sessions
    t["anchor_median_delta_s"] = result.offset_s
    t["anchor_window_s"] = ANCHOR_WINDOW_S
    return t


def needs_anchor(a) -> bool:
    """Camera frames whose own clock was readable and that no agreeing GPS time of their own
    confirms (correction_source `none`: no coordinates, no usable GPS time, or one that disagrees).

    iPhone photos are the references, never the frames: one would anchor on itself.
    """
    return (bool(a.time) and a.time.get("camera_clock") == "ok" and a.time.get("correction_source") == "none"
            and not is_iphone(a.exif))


# ---------------------------------------------------------------- manual offsets

class ClockOffsetsError(ValueError):
    pass


@dataclass(frozen=True)
class ManualOffset:
    trip: str
    model: str
    make: Optional[str]  # upper-cased like body_key, or None to match any make
    offset_applied_s: int
    basis: str
    confirmed_by: str
    confirmed_on: str

    def matches(self, tid, body) -> bool:
        return tid == self.trip and body[1] == self.model and (self.make is None or body[0] == self.make)


_MANUAL_REQUIRED = ("trip", "model", "offset_applied_s", "basis", "confirmed_by", "confirmed_on")
_MANUAL_ALLOWED = set(_MANUAL_REQUIRED) | {"make"}


def clock_offsets_path(path=None) -> Path:
    """The manual-offsets file: an explicit path, else $PHOTO_CLOCK_OFFSETS, else the repo default."""
    if path is not None:
        return Path(path)
    env = os.environ.get(CLOCK_OFFSETS_ENV)
    return Path(env) if env else DEFAULT_CLOCK_OFFSETS


def load_clock_offsets(path, trips) -> list:
    """[ManualOffset] from the file, checked strictly. Raises ClockOffsetsError."""
    path = Path(path)
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise ClockOffsetsError(f"{path}: file not found (ship it with an empty 'offsets' list)")
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as e:
        raise ClockOffsetsError(f"{path}: not readable JSON: {e}")
    if not isinstance(raw, dict) or not isinstance(raw.get("offsets"), list):
        raise ClockOffsetsError(f"{path}: expected an object with an 'offsets' list")
    stray = sorted(k for k in raw if k != "offsets" and not k.startswith("_"))
    if stray:
        raise ClockOffsetsError(f"{path}: unknown top-level key(s) {stray}")
    out, seen = [], set()
    for i, e in enumerate(raw["offsets"]):
        where = f"{path}: offsets[{i}]"
        if not isinstance(e, dict):
            raise ClockOffsetsError(f"{where}: expected an object")
        missing = [k for k in _MANUAL_REQUIRED if k not in e]
        unknown = sorted(set(e) - _MANUAL_ALLOWED)
        if missing or unknown:
            raise ClockOffsetsError(f"{where}: missing {missing}, unknown {unknown}")
        trip, model, make = e["trip"], e["model"], e.get("make")
        if trip not in trips:
            raise ClockOffsetsError(f"{where}: unknown trip {trip!r}")
        if not isinstance(model, str) or not model.strip():
            raise ClockOffsetsError(f"{where}: model must be a non-empty string")
        if make is not None and (not isinstance(make, str) or not make.strip()):
            raise ClockOffsetsError(f"{where}: make, when given, must be a non-empty string")
        if model.strip().startswith("iPhone") or (make or "").strip().lower() == "apple":
            raise ClockOffsetsError(f"{where}: iPhone clocks are network-set; a manual offset is for cameras without GPS")
        off = e["offset_applied_s"]
        if isinstance(off, bool) or not isinstance(off, int) or abs(off) > SEARCH_LIMIT_S:
            raise ClockOffsetsError(f"{where}: offset_applied_s must be whole seconds within +-{SEARCH_LIMIT_S}")
        if not isinstance(e["basis"], str) or not e["basis"].strip():
            raise ClockOffsetsError(f"{where}: basis must say how the offset was confirmed")
        if e["confirmed_by"] != "Jack":
            raise ClockOffsetsError(f"{where}: confirmed_by must be 'Jack'; only Jack confirms a clock offset")
        try:
            date.fromisoformat(str(e["confirmed_on"]))
        except ValueError:
            raise ClockOffsetsError(f"{where}: confirmed_on must be YYYY-MM-DD")
        key = (trip, model.strip())
        if key in seen:
            raise ClockOffsetsError(f"{where}: a second entry for trip {trip!r} and model {model.strip()!r}")
        seen.add(key)
        out.append(ManualOffset(trip=trip, model=model.strip(), make=None if make is None else make.strip().upper(),
                                offset_applied_s=off, basis=e["basis"].strip(), confirmed_by=e["confirmed_by"],
                                confirmed_on=str(e["confirmed_on"])))
    return out


def apply_manual(time_dict, exif, tz_name, entry: ManualOffset):
    """Return the time dict with Jack's confirmed offset applied (correction_source `manual`)."""
    t = dict(time_dict)
    utc, _ = camera_utc(exif, tz_name)
    corrected = utc + timedelta(seconds=entry.offset_applied_s)
    t["corrected_utc"] = iso_utc(corrected)
    t["corrected_local"] = iso_local(corrected.astimezone(ZoneInfo(tz_name)))
    t["offset_applied_s"] = entry.offset_applied_s
    t["correction_source"] = "manual"
    t["manual_basis"] = entry.basis
    t["manual_confirmed_by"] = entry.confirmed_by
    t["manual_confirmed_on"] = entry.confirmed_on
    return t


def apply_anchor_offsets(assets, trips, scans, log=print, offsets_path=None):
    """Derive one offset per camera body per trip and apply it to the selected frames.

    scans: {trip_id: [ScanRecord]} from geo.scan_trip (every image in the trip's
    archive folders). A manual entry for the trip and camera model, if any,
    then replaces the anchor result on those frames. Returns
    {(trip_id, body): OffsetResult} for the report.
    """
    path = clock_offsets_path(offsets_path)
    try:
        manual = load_clock_offsets(path, trips)
    except ClockOffsetsError as e:
        for a in assets:
            a.errors.append(f"clock offsets: {e}")
        log(f"clock offsets: {e}")
        manual = []
    else:
        log(f"clock offsets: {len(manual)} manual entr{'y' if len(manual) == 1 else 'ies'} in {path}")

    groups = {}
    for a in assets:
        if not needs_anchor(a):
            continue
        rec = next((r for r in scans.get(a.trip, []) if r.rel == a.sel.archive_path), None)
        serial = rec.serial if rec is not None else a.exif.get("serial")
        key = (a.trip, body_key(a.exif.get("make"), a.exif.get("model"), serial))
        groups.setdefault(key, []).append(a)

    chosen = {}
    for entry in manual:
        keys = [k for k in groups if entry.matches(*k)]
        if not keys:
            log(f"time manual {entry.trip} / {entry.model}: matched no selected frame; nothing applied")
        elif len(keys) > 1:
            msg = (f"clock offsets: the entry for trip {entry.trip!r} and model {entry.model!r} matches "
                   f"{len(keys)} camera bodies in that trip; a manual offset must name one body")
            log(msg)
            for k in keys:
                for a in groups[k]:
                    a.errors.append(msg)
        else:
            chosen[keys[0]] = entry

    results = {}
    for (tid, body), members in sorted(groups.items(), key=lambda kv: (trips[kv[0][0]].sequence, str(kv[0][1]))):
        trip = trips[tid]
        pool = scans.get(tid, [])
        frames = []
        for r in pool:
            if body_key(r.exif.get("make"), r.exif.get("model"), r.serial) != body:
                continue
            utc, _ = camera_utc(r.exif, trip.tz)
            if utc is not None:
                frames.append(utc)
        for a in members:  # the selected files count even if the folder scan missed them
            utc, _ = camera_utc(a.exif, trip.tz)
            frames.append(utc)
        refs = [u for u in (iphone_utc(r.exif) for r in pool if is_iphone(r.exif)) if u is not None]
        res = derive_offset(frames, refs)
        results[(tid, body)] = res
        name = body[1] or body[0] or "unknown camera"
        log(f"time anchors {tid} / {name}: {res.describe()}")
        for a in members:
            a.time = apply_offset(a.time, a.exif, trip.tz, res)
        entry = chosen.get((tid, body))
        if entry is None:
            continue
        line = (f"time manual {tid} / {name}: offset_applied_s {entry.offset_applied_s:+d} s "
                f"({fmt_delta(entry.offset_applied_s)}) confirmed by {entry.confirmed_by} on {entry.confirmed_on}, "
                f"applied to {len(members)} selected frame(s) in place of the anchor rule's result")
        if res.status == "derived" and abs(-res.offset_s - entry.offset_applied_s) > ANCHOR_WINDOW_S:
            line += f"; the anchor rule derived {-res.offset_s:+d} s, which differs by more than {ANCHOR_WINDOW_S} s"
        log(line)
        for a in members:
            a.time = apply_manual(a.time, a.exif, trip.tz, entry)
    return results


# ---------------------------------------------------------------- stated dates

DEFAULT_STATED_DATES = Path(__file__).resolve().parent / "config" / "stated-dates.json"


class StatedDatesError(Exception):
    pass


def apply_stated_dates(assets, trips, path=None, log=print):
    """Files whose DateTimeOriginal is not a capture time (a Lightroom iOS export stamps its own export
    time, and strips the exposure) get the date Jack states for them, or only the month, and no clock
    time at all: correction_source `none`, camera_clock `export-date` (so no anchor search and no
    camera-clock line), basis `stated-date`, `date_label` the words a page prints. corrected_utc is
    00:00 local on the stated day (or the trip's first day for a month), for ordering only. This is
    not a clock offset: no instant is claimed."""
    p = Path(path or DEFAULT_STATED_DATES)
    if not p.is_file():
        return
    try:
        doc = json.loads(p.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise StatedDatesError(f"{p}: not JSON: {e}")
    by_file = {a.sel.archive_path: a for a in assets}
    months = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
              "October", "November", "December"]
    for i, e in enumerate(doc.get("files", [])):
        where = f"{p}: files[{i}]"
        for k in ("file", "date", "basis", "confirmed_by", "confirmed_on"):
            if not isinstance(e.get(k), str) or not e[k].strip():
                raise StatedDatesError(f"{where}: {k} is required")
        a = by_file.get(e["file"])
        if a is None:
            log(f"stated date: {e['file']} is not selected; skipped")
            continue
        trip = trips[a.trip]
        tz = ZoneInfo(trip.tz)
        m = re.fullmatch(r"(\d{4})-(\d{2})(?:-(\d{2}))?", e["date"])
        if not m:
            raise StatedDatesError(f"{where}: date must be YYYY-MM or YYYY-MM-DD")
        y, mo, d = int(m.group(1)), int(m.group(2)), m.group(3)
        if d:
            day = date(y, mo, int(d))
            label = f"{months[mo - 1]} {day.day}, {y}"
        else:
            start = date.fromisoformat(trip.start)
            day = start if (start.year, start.month) == (y, mo) else date(y, mo, 1)
            label = f"{months[mo - 1]} {y}"
        local = datetime(day.year, day.month, day.day, tzinfo=tz)
        a.time = {
            "camera_local": a.time.get("camera_local", "") if a.time else "",
            "corrected_utc": iso_utc(local),
            "corrected_local": iso_local(local),
            "tz": trip.tz,
            "offset_applied_s": 0,
            "correction_source": "none",
            "camera_offset": (a.time or {}).get("camera_offset"),
            "camera_clock": "export-date",
            "basis": "stated-date",
            "date_label": label,
            "date_basis": e["basis"],
        }
        log(f"stated date: {a.id}: {label} ({e['basis']})")


# ---------------------------------------------------------------- zones inside a trip

def apply_trip_zones(assets, trips):
    """A trip that changes zone (trips.json `zones`; Australia: Melbourne, then Sydney from 18 March 2026)
    shows each photo's corrected_local, and names its tz, in the zone of its local day. corrected_utc is
    untouched; a trip without zones is untouched."""
    for a in assets:
        trip = trips.get(a.trip)
        if not trip or not trip.zones or not a.time or not a.time.get("corrected_utc"):
            continue
        utc = datetime.strptime(a.time["corrected_utc"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        day = utc.astimezone(ZoneInfo(trip.tz)).date().isoformat()
        tz = trip.zone_on(day)
        if tz != a.time.get("tz"):
            a.time = {**a.time, "tz": tz, "corrected_local": iso_local(utc.astimezone(ZoneInfo(tz)))}
