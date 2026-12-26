"""Finished pictures of a place file while one is at it: `place see`. A program of its own keeps the world and a browser open between one
asking and the next, because opening them is what takes long: without a graphics card the first picture of a place takes minutes, each one
after it well under one. Whoever asked is answered within place.WAIT seconds, with the sheet or with how far it is.

What only houses, things and trees change is laid over the world that is there. A road, a patch or another fact about the ground is built anew.
"""

from __future__ import annotations

import hashlib
import json
import math
import shutil
import subprocess
import sys
import time
from pathlib import Path

from . import earth, look

IDLE = 900  # seconds after which nobody is coming back
SIZE, SAMPLES = (960, 540), 4  # without a graphics card; the sheet shows them hardly larger
FINE = ((1280, 720), 12)
MOST = 6
GREEN = ("grove", "plant", "clear trees")
LIGHT = (*GREEN, "house", "thing", "story")  # what can be laid over a built world


def _sort(t: dict) -> str:
    k = earth.kind(t)
    return f"clear {t['clear']}" if k == "clear" else k


def light(t: dict) -> bool:
    """Whether a touch leaves the ground as it is."""
    if "fact" in t:
        return t["fact"].partition(".")[0] in ("house", "flats", "work") and t["fact"] != "house.plot"
    return _sort(t) in LIGHT and not any(p.get("is") == "ground" for p in t.get("parts") or [])


def lines(frame, stand: list[str], at: list[str], hour: float | None) -> list[str]:
    """The spots somebody asked for, in the words of viewer/src/still.ts."""
    out = []
    for s in stand:
        v = [float(q) for q in s.split(",")]
        if not 3 <= len(v) <= 6:
            raise ValueError(f"not LAT,LON,BEARING[,UP[,TILT[,ANGLE]]]: {s}")
        la, lo, yaw, up, tilt, lens = [*v, *(1.65, 0.0, 55.0)[len(v) - 3:]]
        x, z = (round(float(q), 2) + 0.0 for q in frame.xz(la, lo))
        out.append(f"at={x:.2f},0,{z:.2f},{yaw:g},{tilt:g},{lens:g} over={up:g}")
    out += [s if s.startswith("at=") else f"at={s}" for s in at]
    return [f"{s} hour={hour:g}" if hour is not None and "hour=" not in s else s for s in out]


def hour(q: dict) -> float | None:
    """The hour on the clock at which the place's own view is shown."""
    when = (q.get("view") or {}).get("when")
    return None if not when else int(when[11:13]) + int(when[14:16]) / 60


# ------------------------------------------------------------------------------------------------ the world

def _less(a: list[dict], b: list[dict]) -> list[dict]:
    say = lambda t: json.dumps(t, sort_keys=True)
    there = {say(t) for t in b}
    return [t for t in a if say(t) not in there]


def alike(was: list[dict], now: list[dict]) -> bool:
    """Whether a world that was built with the one can be made into that of the other without building it from the ground up."""
    gone = _less(was, now)
    return all(light(t) for t in gone + _less(now, was)) and not any(_sort(t) in GREEN for t in gone)  # a tree that was felled does not come back


def over(w, was: list[dict], now: list[dict]) -> None:
    """Lay the touches of a file over a world that was built with others."""
    look.lay(w, now, whole=True, green=[t for t in _less(now, was) if _sort(t) in GREEN])


def world(f: Path, out: Path, say) -> Path:
    """A folder with the place as the file has it now."""
    from . import bundle, place, referee
    from .__main__ import load
    q, before = place.without(f, out)
    after = out / "earth-after"
    shutil.rmtree(after, ignore_errors=True)
    shutil.copytree(before, after)
    own = after / Path(place.path_of(f)).relative_to("earth")
    own.parent.mkdir(parents=True, exist_ok=True)
    own.write_bytes(place.signed(f.read_bytes(), "somebody"))
    mark, full, quick = look.told(q, after), out / "after", out / "quick"
    touches = lambda: earth.laid(*q["at"], home=after)[0]
    if look.kept(full, mark):
        return full
    if (quick / "of.txt").is_file() and (quick / "of.txt").read_text() == mark:
        return quick
    if look.being_made(out):
        say("waiting for the world without your file, which is being built already")
        look.ready(f, out, 900)
    for base in (full, out / "before"):
        if not (base / "laid.json").is_file() or not (base / "build.pkl").is_file() or (had := json.loads((base / "laid.json").read_text()))["code"] != look.code():
            continue
        now = touches()
        if not alike(had["touches"], now):
            continue
        say("laying what is new over the world that is there")
        w = load(base)
        over(w, had["touches"], now)
        doc = json.loads((base / "world.json").read_text())
        shutil.rmtree(quick, ignore_errors=True)
        bundle.write(w, quick, doc["title"], doc["id"])
        (quick / "of.txt").write_text(mark)
        return quick
    say("building the place with your file: some minutes, because it changes the ground, or for the first time")
    shutil.rmtree(full, ignore_errors=True)
    referee.make(q, after, full, referee.hour(q), out / "gathered.pkl")
    look.laid(full, q["at"], after)
    (full / "of.txt").write_text(mark)
    return full


def spots(f: Path, out: Path, there: Path, only: list[int]) -> tuple[list[str], list[str], list[Path | None]]:
    """Where to look from when nobody says: a visitor's round (visit.py). Each view, what to say of it, and the photos of what is seen there."""
    from . import referee, visit
    from .__main__ import load
    w = load(next(p for p in (there, out / "after", out / "before") if (p / "build.pkl").is_file()))
    views, known = visit.round_(w, out)
    h, lines, words, photos = hour(json.loads(f.read_bytes())), [], [], []
    for i, v in enumerate(views, 1):
        if only and i not in only:
            continue
        lines.append(referee.line(v) + (f" hour={h:g}" if h is not None else ""))
        n, also = visit.hidden(w, v, known), [known[k]["name"] for k in v["of"] if known[k]["name"] != v["what"]]
        x, _, z, yaw, tilt = v["at"][:5]
        spot = f"{','.join(f'{float(q):.6f}' for q in w.frame.latlon(x, z))},{yaw:.0f},{v.get('up', visit.EYE):.4g},{tilt:.0f}"
        words.append(f"{i}. {v['what']}" + (f", with {' and '.join(also[:3])}" if also else "") + (f"; {n} tree{'s stand' if n > 1 else ' stands'} before it: do they in the photos? (`clear`)" if n else "") + f"\n     {spot}")
        photos.append(visit.photos(out, v, known))
    return lines, words, photos


# ------------------------------------------------------------------------------------------------ the program that stays

def stay(f: Path, out: Path, soft: bool) -> None:
    """Do what is asked in see.json, again and again, until nobody asks for IDLE seconds."""
    from . import sketch, still, visit
    say = lambda line: print(line, flush=True)
    ask, done = out / "see.json", out / "see.done"
    studio, shown, last = None, None, time.monotonic()
    size, samples = (SIZE, SAMPLES) if soft else FINE
    try:
        while time.monotonic() - last < IDLE:
            try:
                job = json.loads(ask.read_text())
            except (OSError, ValueError):
                time.sleep(.3)
                continue
            if done.is_file() and done.read_text() == job["id"]:
                time.sleep(.3)
                continue
            say(f"## {job['id']}")
            (out / "see.at").write_text(job["mark"])
            going = lambda: json.loads(ask.read_text())["id"] == job["id"]
            there = world(f, out, say)
            (out / "see.at").unlink(missing_ok=True)
            views, told, beside = (job["views"], [], []) if job["views"] else spots(f, out, there, job.get("only") or [])
            fresh = studio is None
            if fresh:
                studio = still.Studio(there, size, samples, soft)
            elif shown != (there, (there / "of.txt").read_text()):
                studio.show(there)
            shown = there, (there / "of.txt").read_text()
            say(f"drawing {len(views)} view{'s' if len(views) > 1 else ''}" + (", the first some minutes, because the place is opened for it" if soft and fresh else ""))
            files, words, shown_of = [], [], []
            for i, (v, got) in enumerate(zip(views, studio.take(views, going=going)), 1):
                if isinstance(got, bytes):
                    files.append(out / f"see-{i}.jpg")
                    files[-1].write_bytes(got)
                    words.append(f"  {told[i - 1]}" if told else f"  {i}. {v}")
                    shown_of.append(beside[i - 1] if told else None)
                    say(f"view {i} is drawn")
                else:
                    words.append(f"  {i}. {v}: {got}")
            if not going():
                continue
            if files and told:  # three to a sheet: ours, and the photos of it
                sheets = [sketch.sheet([[p, *(visit.side_by_side(q) if q else [])] for p, q in list(zip(files, shown_of))[i:i + 3]], out / f"see{'' if not i else '-more'}.jpg", 480, 1500) for i in range(0, len(files), 3)]
                words.insert(0, f"{' and '.join(map(str, sheets))}: what a visitor sees who makes the round, ours to the left and photos of it to the right. Name the greatest difference in each row, and put those right first. (Below each its spot, as --from takes it.)")
            elif files:
                side = 1 if len(files) == 1 else 2
                sheet = sketch.sheet([files[i:i + side] for i in range(0, len(files), side)], out / "see.jpg", 500, 1500)
                words.insert(0, f"{sheet}: {len(files)} finished picture{'s' if side > 1 else ''} of the place with your file{', in rows of 2' if side > 1 else ''}")
            (out / "see.said").write_text("\n".join(words))
            done.write_text(job["id"])
            last = time.monotonic()
    finally:
        if studio:
            studio.close()


def asked(a, out: Path, frame) -> None:
    """What `place see` does: put it to the program that stays, and wait for the answer as long as is wise."""
    from . import place
    pid, log = out / "see.pid", out / "see.txt"
    if a.stop:
        if look.at_work(pid):
            look.end(pid)
        return print("it is ended")
    if a.at_it:
        return stay(a.file, out, a.soft)
    q = json.loads(a.file.read_bytes())
    views = lines(frame(*q["at"]), a.stand, a.at, hour(q))
    if views and a.only:
        sys.exit("--only picks from the round, and --from and --at look from elsewhere: one or the other")
    if len(views) > MOST:
        sys.exit(f"at most {MOST} spots at a time")
    out.mkdir(parents=True, exist_ok=True)
    mark = hashlib.sha256(a.file.read_bytes() + look.code().encode()).hexdigest()
    ident = hashlib.sha256((mark + json.dumps([views, a.only])).encode()).hexdigest()[:16]
    if look.at_work(out / "try.pid"):
        sys.exit("a `place try` is at work here, and this machine draws one thing at a time: ask that one again, or end it with --stop")
    if look.at_work(pid) and (out / "see.at").is_file() and (out / "see.at").read_text() != mark:
        look.end(pid)  # it is building an older state of the file
        while look.at_work(pid):
            time.sleep(.2)
    (out / "see.new").write_text(json.dumps(dict(id=ident, mark=mark, views=views, only=a.only)))
    (out / "see.new").replace(out / "see.json")
    done = lambda: (out / "see.done").is_file() and (out / "see.done").read_text() == ident
    if not done() and not look.at_work(pid):
        (out / "see.at").unlink(missing_ok=True)
        with open(log, "w") as f:
            p = subprocess.Popen([sys.executable, "-m", "photocopy", "place", "see", str(a.file.resolve()), "--out", str(out.resolve()), "--at-it", *(["--soft"] if a.soft else [])], stdout=f, stderr=subprocess.STDOUT, start_new_session=True, cwd=Path(__file__).resolve().parent.parent)
        pid.write_text(str(p.pid))
    place.patience(out, a.wait, lambda: not done() and look.at_work(pid))
    if done():
        n = place.round_(out, "see", mark)
        return print((out / "see.said").read_text() + ("" if n < 2 else f"\nRound {n} of finished pictures. " + ("One more is what most places need." if n == 2 else "Most places gain nothing that a visitor notices after the third: put right what is left in one go, and then `place try`.")))
    said = [s for s in log.read_text(encoding="utf-8").splitlines() if s and not s.startswith(("##", "["))]
    if not look.at_work(pid):
        sys.exit("\n".join(["it came to nothing:", *said[-12:]]))
    print(f"still at it: {said[-1] if said else 'getting ready'}. {place.AGAIN}")
