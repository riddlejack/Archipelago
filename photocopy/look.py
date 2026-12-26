"""What a place file changes, seen in about half a minute: the world as it is without the file is built once and kept, the file's words are laid
over it, and sketch.py draws both from the same spots into one picture.

Houses, facts about houses, things, groves, trees and what is cleared are shown as the build will have them. What the ground is made of (a
road, a patch) and what the page itself draws (lamps, crowds, stories) waits for `place try`, which goes the whole way.
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import signal
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

from . import earth

WAITS = ("road", "patch", "lamps", "gathering", "footfall", "logs", "story")  # kinds of touches this doesn't draw


def spare() -> float:
    """Gigabytes of memory that are free, or a guess where nobody says."""
    try:
        return int(next(line for line in Path("/proc/meminfo").read_text().splitlines() if line.startswith("MemAvailable")).split()[1]) / 1e6
    except (OSError, StopIteration, ValueError):
        return 16.0


def code() -> str:
    """A mark for the builder as it is now: a world made by another one is made again."""
    h = hashlib.sha256()
    here = Path(__file__).resolve().parent
    for p in sorted([*here.glob("*.py"), *(here / "sources").glob("*.py")]):
        if p.name not in ("sketch.py", "look.py", "plan.py", "scout.py", "place.py", "referee.py", "review.py", "see.py", "visit.py", "still.py", "export.py", "publish.py", "__main__.py"):
            h.update(p.read_bytes())
    return h.hexdigest()[:16]


def told(place: dict, home: Path) -> str:
    """A mark for all that a world is made of besides the open data: the spot, and every place file round it."""
    from .referee import ground
    return f"{place['at']} {ground(place['at'], home)} {code()}"


def kept(world: Path, mark: str) -> bool:
    try:
        return (world / "build.pkl").is_file() and (world / "of.txt").read_text() == mark
    except OSError:
        return False


def at_work(note: Path) -> bool:
    """Whether the program whose number is written there still runs."""
    try:
        pid = int(note.read_text())
        if os.name == "nt":  # there `os.kill(pid, 0)` presses Ctrl+C
            return str(pid) in subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/FO", "CSV", "/NH"], capture_output=True, text=True).stdout
        os.kill(pid, 0)
        p = Path(f"/proc/{pid}")  # one that ended and that nobody asked after still has a number
        return (b"photocopy" in (p / "cmdline").read_bytes()) if p.parent.is_dir() else os.waitpid(pid, os.WNOHANG) == (0, 0)
    except ChildProcessError:
        return True  # it runs, and was begun by an earlier one of us
    except (OSError, ValueError):
        return False


def end(note: Path) -> None:
    """End the program whose number is written there. It leads a group of its own: what it began goes with it."""
    pid = int(note.read_text())
    if os.name == "nt":
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(pid)], capture_output=True)
    else:
        os.killpg(pid, signal.SIGTERM)


def being_made(out: Path) -> bool:
    """Whether another program is at the world without the file just now (`begin`)."""
    return at_work(out / "making.pid")


def begin(f: Path, out: Path) -> None:
    """Have the world without the file built meanwhile, by a program that goes on when this one ends."""
    out.mkdir(parents=True, exist_ok=True)
    if being_made(out):
        return
    with open(out / "making.txt", "w") as log:
        p = subprocess.Popen([sys.executable, "-m", "photocopy", "place", "ready", str(f), "--out", str(out)], stdout=log, stderr=subprocess.STDOUT, start_new_session=True, cwd=Path(__file__).resolve().parent.parent)
    (out / "making.pid").write_text(str(p.pid))


def ready(f: Path, out: Path, most: float = 0) -> Path:
    """The world without the file: as it was kept, or built now. `most`: how long to wait for another program that is at it, in seconds."""
    from . import place, referee
    q, home = place.without(f, out)
    mark = told(q, home)
    mine = (out / "making.pid").is_file() and (out / "making.pid").read_text() == str(os.getpid())
    until = time.monotonic() + most
    while not mine and being_made(out) and not kept(out / "before", mark):
        if time.monotonic() > until:
            raise Wait(f"the world without your file is still being built, {out / 'before'}: go on with something else and ask again in a minute or two")
        time.sleep(2)
    if not kept(out / "before", mark):
        referee.make(q, home, out / "before", referee.hour(q), out / "gathered.pkl")
        laid(out / "before", q["at"], home)
        (out / "before" / "of.txt").write_text(mark)
    return out / "before"


def laid(world: Path, at: list, home: Path) -> None:
    """Leave word in a world of the touches it was built with, so that others can be laid over it (see.py)."""
    (world / "laid.json").write_text(json.dumps(dict(code=code(), touches=earth.laid(*at, home=home)[0])))


class Wait(RuntimeError):
    pass


def lay(w, touches: list[dict], whole: bool = False, green: list[dict] | None = None):
    """A built world with other touches than it was built with. `whole`: every house to the edge, not only those a sketch shows. `green`: plant and clear only these."""
    from . import build, spans
    from . import touches as T
    for k in ("feet", "things_base", "touches_wrong", "lamps", "grounds"):
        w.data.pop(k, None)
    (w.data.get("fronts") or {}).pop("touches", None)
    w.data["touches"] = touches
    there = set(w.data.get("footprint_keys") or [])
    back = {k: p for k, p in (w.data.get("lots") or {}).items() if k not in there}  # houses that are gone from this world already have to be told so again, or they come back
    w.data["footprints"] = [*(w.data.get("footprints") or []), *((p, 8.0, True) for p in back.values())]
    w.data["footprint_keys"] = [*(w.data.get("footprint_keys") or []), *back]
    T.correct(w)
    T.houses(w)
    w.data["sketched"] = None if whole else 900
    build.restand(w)
    spans.raise_all(w)
    w.data["touches"] = touches if green is None else green
    T.green(w)
    w.data["touches"] = touches
    return w.data.pop("touches_wrong", [])


def fit(w, t: dict) -> str | None:
    """How a thing stands against what the laser measured there: which way it wants to go, and how tall each is."""
    from . import things
    s, g = w.data["scans"][0], w.grids[0]
    if s is None or not s.measured.any():
        return None
    x, z = things._spot(w, t)
    P, T = things.shell_of(t, (x, 0.0, z))
    if not len(T) or not g.contains(x, z, 30):
        return None
    from . import solid
    H = solid.roofs(P, T, g)
    H = np.where(np.isfinite(H), H, 0)
    rr, cc = np.nonzero(H > 2.5)
    D = 8
    if len(rr) < 12 or rr.min() < D or cc.min() < D or rr.max() >= g.n - D or cc.max() >= g.n - D:
        return None
    r0, r1, c0, c1 = rr.min(), rr.max() + 1, cc.min(), cc.max() + 1
    H, m = H[r0:r1, c0:c1], H[r0:r1, c0:c1] > 2.5
    top = np.asarray(s.surface - s.ground, float)
    off = lambda a, b: float(np.mean(np.minimum(np.abs(np.where((S := top[r0 + a:r1 + a, c0 + b:c1 + b]) > 2.5, S, 0)[m] - H[m]) / np.maximum(H[m], 3), 1)))
    now = off(0, 0)
    best, a, b = min((off(a, b), a, b) for a in range(-D, D + 1) for b in range(-D, D + 1))
    says = f"tallest {H.max():.1f} m, laser {np.percentile(top[r0:r1, c0:c1][m], 99.5):.1f} m; {1 - now:.0%} of it agrees"
    return says + (f", {1 - best:.0%} if moved {b * g.cell:+.1f} m east and {a * g.cell:+.1f} m south" if now - best > .04 and math.hypot(a, b) > 1.5 else "")


def front(w, t: dict) -> list[float]:
    """Before the middle of a thing's front, as far off as shows all of it, at eye height; nearer or to a side where a house is in the way."""
    from . import referee, things
    import shapely
    x, z = things._spot(w, t)
    b, a = things.reach(things.make(t["parts"])), math.radians(float(t.get("turn", 0)))
    far = min(max(1.25 * (b[3] - b[0]) / 2 / .8, .95 * b[4] / .5, 5), 150) + b[5]
    foot, half = float(w.height(x, z)[0]), max(b[3] - b[0], b[5] - b[2]) / 2
    walls = shapely.STRtree([q[0] for q in w.data.get("footprints") or []])
    first = None
    for near in (1, .8, .65, .5, .4):
        for aside in (0, 20, -20, 40, -40):
            c, d = a + math.radians(aside), max(far * near, b[5] + 4)
            px, pz = x - d * math.sin(c), z + d * math.cos(c)
            if len(walls.query(shapely.Point(px, pz).buffer(1), predicate="intersects")):
                continue
            y = w.footing(px, pz) + 1.65
            spot = [px, y, pz, math.degrees(c) % 360, math.degrees(math.atan2(foot + .45 * b[4] - y, d)), 55.0]
            first = first or spot
            if referee._sees(w, np.array([[px, y, pz]]), dict(x=x, z=z, tall=b[4], wide=2 * half, own=None))[0]:
                return spot
    if first:
        return first
    px, pz = x - far * math.sin(a), z + far * math.cos(a)
    y = w.footing(px, pz) + 1.65
    return [px, y, pz, math.degrees(a) % 360, math.degrees(math.atan2(foot + .45 * b[4] - y, far)), 55.0]


def inside(w, t: dict) -> str | None:
    """Whether the map's own building still stands where a thing is put."""
    from . import things
    import shapely
    if t.get("instead"):
        return None
    x, z = things._spot(w, t)
    P, T = things.shell_of(t, (x, 0.0, z))
    if len(T) < 4 or P[:, 1].max() < 3:
        return None
    own = shapely.MultiPoint(P[P[:, 1] < max(3, .5 * P[:, 1].max())][:, [0, 2]]).convex_hull
    for poly, tall, _ in w.data.get("footprints") or []:
        if own.area > 9 and poly.intersects(own) and poly.intersection(own).area > .5 * own.area and tall > .5 * P[:, 1].max():
            return 'the map\'s own building still stands round it, and shows through. {"instead": true} takes that away, "part" only what lies under the thing'
    return None


def look(f: Path, out: Path, of: str | None = None, at: list[str] = (), most: int = 3, wait: float = 240, stand: list[str] = ()) -> tuple[Path, list[str]]:
    """One picture of what the file changes, and a few lines about it. `of`: only the touches whose words hold this; `at`: views as `still` has them."""
    from . import place, referee, sketch
    from .__main__ import load
    q = earth.kept(place.signed(f.read_bytes(), "somebody"), place.path_of(f))
    base = ready(f, out, wait)
    home = out / "earth-before"
    old = json.loads((home / Path(place.path_of(f)).relative_to("earth")).read_text())["touches"] if (home / Path(place.path_of(f)).relative_to("earth")).is_file() else []
    news = [t for t in q["touches"] if t not in old]
    seen_ = out / "looked.json"
    was = json.loads(seen_.read_text()) if seen_.is_file() else []
    say = lambda t: json.dumps(t, sort_keys=True)
    if of:
        speaks = lambda keys: [t for t in q["touches"] if of.casefold() in " ".join(str(t[k]) for k in keys if k in t).casefold()]
        some = speaks(("thing", "house", "road", "plant", "grove", "fact", "patch", "story")) or speaks(("why", "at"))
        if not some:
            raise earth.Refused([f"no touch of this file speaks of {of!r}"])
    else:
        some = [t for t in news if say(t) not in was] or news
    w = load(base)
    before = sketch.Shots(w, out / "seen", (base / "of.txt").read_text())
    shared = [t for p in earth.near(*q["at"], 600, home) if earth.apart(p["at"], q["at"]) > 1 or p["name"] != q["name"] for t in p["touches"]]
    wrong = lay(w, shared + q["touches"])
    shown = [t for t in some if earth.kind(t) not in WAITS]
    if stand:
        spots = []
        for s in stand:
            la, lo, yaw, up, tilt = [float(v) for v in s.split(",")] + [1.65, 0.0][max(len(s.split(",")) - 3, 0):]
            x, z = (float(v) for v in w.frame.xz(la, lo))
            spots.append([x, w.footing(x, z) + up, z, yaw, tilt, 55.0])
    elif at:
        spots = [[float(v) for v in s.removeprefix("at=").split(",")] for s in at]
    else:
        views, _, _ = referee.stands(w, shown or some, None if of or not q.get("view") else q["view"], most=most + 3 if of else most)
        near_ = [v["at"] for v in views if v["of"] or not of]
        spots = ([front(w, t) for t in shown if "parts" in t][:1] if of else []) + near_
        spots = (spots or [v["at"] for v in views])[:most]
    alone = [t for t in shown if "parts" in t][:2 if of else 0]
    rows = [sketch.alone(t) for t in alone]
    if beside := next(iter(sorted((out / "scout").glob("*.jpg"), key=lambda p: -_alike(p.stem, of or ""))), None) if of else None:
        rows += [[beside]] if _alike(beside.stem, of or "") > 0 else []
    ours = sketch.views(w, [sketch.lens(s) for s in spots])
    rows += [before.take([sketch.lens(s) for s in spots]), ours]
    into = sketch.sheet(rows, out / "look.jpg")
    seen_.write_text(json.dumps([say(t) for t in news]))
    lines = [f"{into}: " + ("the thing alone from four sides (the red figure is 1.75 m tall), " if alone else "") + ("photos, " if len(rows) > 2 + len(alone) else "") + f"then {len(spots)} views without your file, and under them the same with it"]
    lines += [f"  view {i + 1}: at={','.join(f'{v:.1f}' for v in s)}" for i, s in enumerate(spots)]
    for t in alone:
        if says := fit(w, t):
            lines.append(f"  {t['thing']}: {says}")
    lines += [f"  {t['thing']}: {says}" for t in shown if "parts" in t and (says := inside(w, t))]
    lines += [f"  it found nothing there to change: {line}" for line in wrong]
    if left := sorted({earth.kind(t) for t in some} & set(WAITS)):
        lines.append(f"  not in a sketch, only in `place try`: {', '.join(left)}")
    lines.append(f"  the file holds {f.stat().st_size / 1000:.0f} of {earth.BYTES // 1000} kB")
    return into, lines


def _alike(stem: str, of: str) -> int:
    from .scout import COMMON, words
    return len((set(words(stem)) - COMMON) & set(words(of)))
