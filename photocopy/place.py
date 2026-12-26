"""Improving a place for everybody: begin its file, check it, see it as the review will, and send it (skills/photocopy/PLACES.md).

    python -m photocopy place new 35.16905,-5.2612 --name Chefchaouen     begin earth/n35w006/chefchaouen/place.json, or go on with it
    python -m photocopy place start 35.16905,-5.2612 --name Chefchaouen   the same, with its landmarks, open photos of them, and its world built meanwhile
    python -m photocopy place look FILE                                   what the file changes, in one picture and half a minute
    python -m photocopy place see FILE                                    finished pictures of it, from the spots you name
    python -m photocopy place check FILE                                  say what is wrong with it, and put it in order
    python -m photocopy place try FILE                                    build and draw the place without it and with it
    python -m photocopy place send FILE --yes                             open the pull request, from your own GitHub account
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import re
import shutil
import subprocess
import sys
import time
import unicodedata
from pathlib import Path
from urllib.parse import quote

from . import BEGAN, earth, net

REPO = "riddlejack/archipelago"
RAW = "https://raw.githubusercontent.com"
TITLE = "Place: "


def slug(name: str) -> str:
    """The name of a place as a folder. One in a script of its own falls back on nothing, and `new` then uses the spot."""
    flat = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return "-".join(re.findall(r"[a-z0-9]+", flat)[:8])[:60].strip("-")


def path_of(f: Path) -> str:
    """Where a file stands in the shared world, by its own last three folders."""
    f = f.resolve()
    return "/".join(("earth", *f.parts[-3:]))


def merged(path: str, repo: str = REPO, ref: str = "main") -> bytes | None:
    """The file as everybody has it now, or None if the place is new. Asked for afresh each time."""
    return net.get(f"{RAW}/{repo}/{ref}/{path}", cache=False, missing_ok=True)


# ------------------------------------------------------------------------------------------------ new

def new(at: tuple[float, float], name: str, by: str | None = None, home: Path | None = None) -> tuple[Path, bool]:
    """The file to write touches into, and whether it was there already. Whoever has been here before is built upon, not beside."""
    home = home or earth.HOME
    for q in reversed(earth.near(*at, 0, home)):
        if earth.apart(q["at"], at) < max(150, .5 * q["within"]):
            return home / q["id"] / "place.json", True
    earth.text(name, 60, 2)
    s = slug(name)
    s = s if len(s) > 1 else f"at-{abs(at[0]):.3f}-{abs(at[1]):.3f}".replace(".", "-")
    f = home / earth.cell(*at) / s / "place.json"
    if f.exists():
        f = f.parent.with_name(f"{s}-{abs(at[0]) % 1 * 1000:03.0f}{abs(at[1]) % 1 * 1000:03.0f}") / "place.json"
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(earth.write(dict(photocopy=earth.FORMAT, name=name, at=[round(v, 6) for v in at], within=400, by=[by] if by else [], terms=earth.TERMS, touches=[])), encoding="utf-8")
    return f, False


# ------------------------------------------------------------------------------------------------ check

def signed(raw: bytes, who: str) -> bytes:
    """A file that names nobody yet, with `who` as its maker: `send` finds out whose account it is."""
    try:
        q = json.loads(raw)
    except ValueError:
        return raw
    return json.dumps(dict(q, by=[who]), ensure_ascii=False).encode() if isinstance(q, dict) and not q.get("by") else raw


def _there(path: str) -> bytes | None:
    """The merged file, or None too where nobody can be asked."""
    try:
        return merged(path)
    except net.Unavailable:
        return None


def spread(raw: bytes) -> bytes:
    """A touch may be told of many "houses" at once; in the file each house has its own, as everybody else expects."""
    try:
        q = json.loads(raw)
        some = q["touches"]
        if not any("houses" in t for t in some):
            return raw
        q["touches"] = [u for t in some for u in ([{"house": spot, **{k: v for k, v in t.items() if k != "houses"}} for spot in t["houses"]] if isinstance(t.get("houses"), list) else [t])]
    except (ValueError, TypeError, KeyError, AttributeError):
        return raw  # `earth.read` says what is wrong with it
    return json.dumps(q, ensure_ascii=False).encode()


def check(f: Path, world: Path | None = None) -> list[str]:
    """What is wrong with a file, and nothing if it can go. A good file is put in order on the way."""
    raw = spread(f.read_bytes())
    try:
        q = earth.better(signed(raw, "somebody"), path_of(f), lambda: _there(path_of(f)))
    except earth.Refused as e:
        return e.wrong
    tidy = earth.write(q if signed(raw, "somebody") == raw else dict(q, by=[]))
    if (n := len(tidy.encode("utf-8"))) > earth.BYTES:  # put in order it takes more room, and no world would read it
        return [f"put in order, the file is larger than {earth.BYTES // 1000} kB ({n // 1000} kB)"]
    if tidy != f.read_text(encoding="utf-8"):
        f.write_text(tidy, encoding="utf-8")
    if world is None:
        return []
    left = world / "left-out.json"
    if not left.is_file():
        return [f"{world} was not built by `make` with the shared world laid over it"]
    return [f"it found nothing there to change: {line}" for line in json.loads(left.read_text(encoding="utf-8"))]


# ------------------------------------------------------------------------------------------------ try

def without(f: Path, out: Path, home: Path | None = None) -> tuple[dict, Path]:
    """The place, and a folder with the shared world as it is without the file: what stands on the main branch, and the neighbours."""
    path, home, before = path_of(f), home or earth.HOME, out / "earth-before"
    out.mkdir(parents=True, exist_ok=True)
    shutil.rmtree(before, ignore_errors=True)
    shutil.copytree(home, before) if home.is_dir() else before.mkdir(parents=True)
    now, there = merged(path), before / Path(path).relative_to("earth")
    there.unlink(missing_ok=True)
    if now:
        there.parent.mkdir(parents=True, exist_ok=True)
        there.write_bytes(now)
    raw = json.loads(f.read_bytes())
    return {**raw, "at": raw["at"]}, before


def rehearse(f: Path, into: Path, soft: bool = False, photos: Path | None = None, home: Path | None = None, say=lambda _: None) -> dict:
    """The review's own first two steps, on the maker's machine: before-N.jpg and after-N.jpg from the spots the judges will see it from. What an
    earlier try left there and is still right is used again."""
    from . import look, referee, sketch
    path = path_of(f)
    if look.being_made(into):
        say("waiting for the world without your file, which is being built already")
        look.ready(f, into, 900)
    _, before = without(f, into, home)
    now = (before / Path(path).relative_to("earth")).read_bytes() if (before / Path(path).relative_to("earth")).is_file() else None
    job = referee.look(signed(f.read_bytes(), "somebody"), path, now, now, home=before)
    if job["state"] != "draw":
        raise earth.Refused(job["why"])
    drawn = referee.draw(job, before, into, soft, photos=photos, say=say, **(dict(size=(960, 540), samples=4, most=4) if soft else {}))  # as large as a sheet shows them; without a graphics card every picture takes a minute
    n, sheets = len(drawn["views"]), []
    for old in into.glob("views-*.jpg"):
        old.unlink()
    for i in range(0, n, 3):  # three pairs to a picture: they are looked at at once, and nothing is lost that can be seen
        rows = [[into / f"{k}-{j + 1}.jpg" for k in ("before", "after")] for j in range(i, min(n, i + 3))]
        sheets.append(str(sketch.sheet(rows, into / f"views-{i // 3 + 1}.jpg", 500, 1560)))
    return dict(drawn, ask=job["ask"], sheets=sheets)


def summary(d: dict, out: Path) -> str:
    L = [f"{len(d['views'])} views, without your file on the left and with it on the right: {', '.join(d['sheets'])}" + (f"; {len(d['photos'])} real photos in {out}/photos" if d["photos"] else ""), *(f"  {i}. {v['what']}" for i, v in enumerate(d["views"], 1)), *(f"  a person will have to look at it: {t}" for t in d["ask"])]
    if d["left_out"]:
        L += ["  these found nothing there to change:", *(f"    {t}" for t in json.loads((out / "left-out.json").read_text(encoding="utf-8")))]
    if d["unseen"]:
        L.append(f"  no view shows {len(d['unseen'])} of its touches: send it in smaller parts")
    return "\n".join(L)


WAIT = 170  # seconds that `try` and `see` stay with whoever asked. Of what our own trial agents spent, seven parts of ten were for silences over five minutes
BREATH = 4  # seconds between two commands of one step; nobody thinks that fast
AGAIN = f"It goes on by itself. Ask again with the same line, once and alone in its step, until it is done; it never stays longer than {WAIT} seconds. Do not wait for it in any other way: after five minutes without a word from you, all that you have read is paid for once more"


def patience(out: Path, wish: float, going) -> None:
    """Stay while something goes on, for WAIT seconds at most. Commands that follow each other in one step share that time: their silences add up."""
    note, now = out / "waited.json", time.monotonic  # (the same clock for every program until the machine is started anew)
    try:
        began, left = json.loads(note.read_text())
    except (OSError, ValueError, TypeError):
        began = left = 0
    if not 0 <= max(BEGAN, left) - left <= BREATH:  # (counted from when it was called: on a busy machine a program needs longer than a breath to get here)
        began = now()
    until = time.monotonic() + min(wish, WAIT - (now() - began))
    while going() and time.monotonic() < until:
        time.sleep(1)
        note.write_text(json.dumps([began, now()]))  # every second: whoever asks may have set a limit of their own, and end this one before it is through
    note.write_text(json.dumps([began, now()]))


def round_(out: Path, kind: str, mark: str) -> int:
    """The how manieth state of the file is looked at in this way. Whoever is told how often they have been round stops sooner."""
    f = out / "rounds.json"
    had = json.loads(f.read_text()) if f.is_file() else {}
    if mark not in had.setdefault(kind, []):
        had[kind].append(mark)
        f.write_text(json.dumps(had))
    return len(had[kind])


def tried(a, out: Path) -> None:
    """Have the file tried by a program of its own, and follow that for as long as whoever asked can wait. Asked again, it goes on from there."""
    from . import look
    log, pid, of = out / "try.txt", out / "try.pid", out / "try.of"
    mark = hashlib.sha256(a.file.read_bytes() + look.code().encode() + bytes([a.soft])).hexdigest()
    if a.stop:
        if look.at_work(pid):
            look.end(pid)
        return print("it is ended; what was built and drawn is kept")
    if a.at_it:
        try:
            print(summary(rehearse(a.file, out, a.soft, a.photos, say=lambda line: print(line, flush=True)), out))
            (out / "tried").write_text(mark)
        except (earth.Refused, RuntimeError) as e:
            sys.exit("\n".join(["it would be turned back:", *(f"  {w}" for w in e.wrong)]) if isinstance(e, earth.Refused) else str(e))
        return
    out.mkdir(parents=True, exist_ok=True)
    done = lambda: (out / "tried").is_file() and (out / "tried").read_text() == mark
    if look.at_work(pid) and of.is_file() and of.read_text() != mark and "with it" in log.read_text(encoding="utf-8"):
        look.end(pid)  # it is at an older state of the file; the world without the file is there and stays
        while look.at_work(pid):
            time.sleep(.2)
    if not done() and not look.at_work(pid):
        if look.at_work(out / "see.pid"):
            look.end(out / "see.pid")  # its browser holds gigabytes
        of.write_text(mark)
        with open(log, "w") as f:
            more = [*(["--soft"] if a.soft else []), *(["--photos", str(a.photos.resolve())] if a.photos else [])]
            p = subprocess.Popen([sys.executable, "-m", "photocopy", "place", "try", str(a.file.resolve()), "--out", str(out.resolve()), "--at-it", *more], stdout=f, stderr=subprocess.STDOUT, start_new_session=True, cwd=Path(__file__).resolve().parent.parent)
        pid.write_text(str(p.pid))
    patience(out, a.wait, lambda: look.at_work(pid))
    said = [line for line in log.read_text(encoding="utf-8").splitlines() if not line.startswith(("  left out, for", "[", "Use "))]
    if look.at_work(pid):
        return print(f"still at it: {said[-1] if said else 'getting ready'}. {AGAIN}")
    print("\n".join(said if done() else said[-12:]))
    if not done():
        sys.exit(1)


# ------------------------------------------------------------------------------------------------ send

def _gh(*args, body: dict | None = None, method: str | None = None):
    """GitHub, by the sender's own `gh`, signed in as themselves. Photocopy never sees a key."""
    cmd = ["gh", "api", *(["-X", method] if method else []), *args, *(["--input", "-"] if body is not None else [])]
    got = subprocess.run(cmd, input=json.dumps(body) if body is not None else None, capture_output=True, text=True)
    if got.returncode:
        raise RuntimeError(got.stderr.strip().splitlines()[-1] if got.stderr.strip() else "gh failed")
    return json.loads(got.stdout) if got.stdout.strip() else {}


def by_hand(f: Path, repo: str = REPO) -> str:
    """The page on GitHub that does the same with a click: it opens with the file filled in where it is short enough for an address."""
    q = f"https://github.com/{repo}/new/main?filename={quote(path_of(f), safe='')}"
    whole = q + "&value=" + quote(f.read_text(encoding="utf-8"), safe="")
    return whole if len(whole) < 7000 else q


def send(f: Path, repo: str = REPO, gh=_gh) -> str:
    """Open the pull request, or put the new state into the one that is open already. Returns its address."""
    path = path_of(f)
    me = gh("user")["login"]
    q = earth.better(signed(f.read_bytes(), me), path, lambda: _there(path))
    if me.lower() not in {h.lower() for h in q["by"]}:
        q["by"] = [*q["by"], me]
        earth.better(earth.write(q).encode(), path, lambda: _there(path))
    f.write_text(earth.write(q), encoding="utf-8")
    owner = repo.split("/")[0]
    mine = repo if owner.lower() == me.lower() else gh(f"repos/{repo}/forks", body={"default_branch_only": True}, method="POST")["full_name"]
    branch = "place-" + path.split("/")[-2]
    head = f"{mine.split('/')[0]}:{branch}"
    open_ = [p for p in gh(f"repos/{repo}/pulls?state=open&head={head}") if p["head"]["ref"] == branch]
    if not open_:
        for wait in (0, 2, 4, 8, 15):  # a new fork takes a moment to be there
            time.sleep(wait)
            try:
                if mine != repo:
                    gh(f"repos/{mine}/merge-upstream", body={"branch": "main"}, method="POST")
                tip = gh(f"repos/{mine}/git/ref/heads/main")["object"]["sha"]
                break
            except RuntimeError as e:
                last = e
        else:
            raise RuntimeError(f"the fork {mine} is not ready yet; run the same line again in a minute ({last})")
        try:
            gh(f"repos/{mine}/git/refs", body={"ref": f"refs/heads/{branch}", "sha": tip}, method="POST")
        except RuntimeError:  # left over from a place that was sent before
            gh(f"repos/{mine}/git/refs/heads/{branch}", body={"sha": tip, "force": True}, method="PATCH")
    try:
        old = gh(f"repos/{mine}/contents/{path}?ref={branch}")["sha"]
    except RuntimeError:
        old = None
    raw = f.read_bytes()
    gh(f"repos/{mine}/contents/{path}", method="PUT", body={"message": f"{TITLE}{path[6:-11]}", "branch": branch, "content": base64.b64encode(raw).decode(), **({"sha": old} if old else {})})
    if open_:
        return open_[0]["html_url"]
    body = "One place for the shared world, made with Photocopy (skills/photocopy/PLACES.md). It holds words and numbers only, given to everybody under CC0-1.0."
    return gh(f"repos/{repo}/pulls", method="POST", body={"title": TITLE + q["name"], "head": head, "base": "main", "body": body, "maintainer_can_modify": True})["html_url"]


# ------------------------------------------------------------------------------------------------ the command

def register(sub, spot):
    p = sub.add_parser("place", help="improve a place for everybody: begin its file, check it, see it as the review will, and send it as a pull request")
    s = p.add_subparsers(dest="do", required=True)
    q = s.add_parser("new", help="begin a place, or find the file of one that is there already")
    q.add_argument("at", type=spot, metavar="LAT,LON")
    q.add_argument("--name", required=True, help="what people call it")
    q.add_argument("--by", help="your name on GitHub; `send` adds it if you leave it out")
    q = s.add_parser("check", help="what is wrong with a file; a good one is put in order")
    q.add_argument("file", type=Path)
    q.add_argument("--world", type=Path, help="a world built with it: also name the touches that found nothing there to change")
    q = s.add_parser("try", help="build and draw the place without it and with it, from where the review will look")
    q.add_argument("file", type=Path)
    q.add_argument("--out", type=Path, help="default: worlds/try-NAME")
    q.add_argument("--wait", type=float, default=WAIT, metavar="SECONDS", help=f"how long to stay with it, {WAIT} at most; it goes on by itself after that, and the same line again finds it")
    q.add_argument("--stop", action="store_true", help="end the one that is at it, with its browser")
    q.add_argument("--at-it", action="store_true", help=argparse.SUPPRESS)
    q.add_argument("--soft", action="store_true", help="draw without a graphics card, in minutes instead of seconds")
    q.add_argument("--photos", type=Path, metavar="FOLDER", help="open photos of the place with a credits.json, instead of asking Wikimedia Commons")
    q = s.add_parser("start", help="begin a place: its file, its landmarks with their sizes and open photos, and its world built meanwhile")
    q.add_argument("at", type=spot, metavar="LAT,LON")
    q.add_argument("--name", required=True, help="what people call it")
    q.add_argument("--by", help="your name on GitHub; `send` adds it if you leave it out")
    q.add_argument("--out", type=Path, help="default: worlds/try-NAME")
    q.add_argument("--no-photos", action="store_true", help="ask neither Wikimedia Commons nor Flickr")
    q = s.add_parser("scout", help="the landmarks of a place again, or one of them: where, how large, which way it faces, open photos on one sheet")
    q.add_argument("file", type=Path)
    q.add_argument("--of", metavar="NAME", help="only this one")
    q.add_argument("--most", type=int, default=10)
    q.add_argument("--patient", action="store_true", help=argparse.SUPPRESS)
    q.add_argument("--out", type=Path)
    q = s.add_parser("look", help="what the file changes, sketched in half a minute without a browser: one picture, without it above and with it below")
    q.add_argument("file", type=Path)
    q.add_argument("--of", metavar="NAME", help="only the touches that speak of this; a thing is shown alone from four sides as well")
    q.add_argument("--at", action="append", default=[], metavar="x,y,z,yaw,pitch,vfov", help="from here instead; repeat for more")
    q.add_argument("--from", dest="stand", action="append", default=[], metavar="LAT,LON,BEARING[,UP[,TILT]]", help="from this spot instead, UP metres above the ground there (1.65); repeat for more")
    q.add_argument("--most", type=int, default=3, help="how many views")
    q.add_argument("--out", type=Path)
    q = s.add_parser("see", help="finished pictures of the place with the file, at its own hour, from the spots you name; the first take minutes without a graphics card, later ones much less")
    q.add_argument("file", type=Path)
    q.add_argument("--from", dest="stand", action="append", default=[], metavar="LAT,LON,BEARING[,UP[,TILT[,ANGLE]]]", help="from this spot, UP metres above the ground (1.65), looking TILT degrees up; repeat for up to six. Without one: the round a visitor makes, always the same six spots, each beside photos of it")
    q.add_argument("--only", type=lambda v: sorted({int(k) for k in v.split(",")}), default=[], metavar="1,3", help="only these spots of the round")
    q.add_argument("--at", action="append", default=[], metavar="x,y,z,yaw,pitch,vfov", help="from here, in the numbers that `look` prints; repeat for more")
    q.add_argument("--soft", action="store_true", help="draw without a graphics card")
    q.add_argument("--wait", type=float, default=WAIT, metavar="SECONDS", help=f"how long to stay with it, {WAIT} at most")
    q.add_argument("--stop", action="store_true", help="end the program that keeps the place open")
    q.add_argument("--at-it", action="store_true", help=argparse.SUPPRESS)
    q.add_argument("--out", type=Path)
    q = s.add_parser("plan", help="its houses on a numbered map, with a spot inside each and what it is built as now: for telling single houses")
    q.add_argument("file", type=Path)
    q.add_argument("--at", type=spot, metavar="LAT,LON", help="round here instead of the middle")
    q.add_argument("--within", type=float, default=130, metavar="METRES", help="how far round it (default 130)")
    q.add_argument("--out", type=Path)
    q = s.add_parser("spot", help="how high the ground lies at some points, and the corners of the houses that stand there")
    q.add_argument("file", type=Path)
    q.add_argument("at", type=spot, nargs="+", metavar="LAT,LON")
    q.add_argument("--out", type=Path)
    q = s.add_parser("ready", help="build the world without the file and keep it (`start` does this)")
    q.add_argument("file", type=Path)
    q.add_argument("--out", type=Path)
    q = s.add_parser("words", help="what a touch may say: every word of one kind, or of one part of a thing")
    q.add_argument("of", nargs="+", metavar="KIND", help="fact, road, house, patch, lamps, plant, grove, clear, thing, story, gathering; or a part: wing, block, wall, ...")
    q = s.add_parser("send", help="open the pull request from your own GitHub account; needs the gh program, signed in")
    q.add_argument("file", type=Path)
    q.add_argument("--yes", action="store_true", help="the person whose account it is has said yes: the file and their GitHub name become public, for good")
    s.add_parser("index", help="write earth/index.json, the list of all places")
    p.set_defaults(fn=run)


def run(a):
    if a.do == "index":
        n = earth.keep_index()
        return print(f"{n} places")
    if a.do == "words":
        try:
            return print("\n\n".join(earth.words(k) for k in a.of))
        except earth.No as e:
            sys.exit(f"a kind {e}")
    folder = lambda f: getattr(a, "out", None) or Path("worlds") / f"try-{f.resolve().parent.name}"
    if a.do == "start":
        from . import look, scout
        from .__main__ import _local
        f, had = new(a.at, a.name, a.by)
        out = folder(f)
        look.begin(f, out)
        print(f"{f}" + ("  (somebody has been here before: go on from what they wrote, and leave standing what is right)" if had else "") + f"\n{out}: its world is being built there meanwhile, some minutes; `place look` uses it\n")
        print(scout.look(a.at, _local(*a.at, None), out / "scout", photos=not a.no_photos))
        if not a.no_photos:
            with open(out / "photos.txt", "w") as log:
                subprocess.Popen([sys.executable, "-m", "photocopy", "place", "scout", str(f.resolve()), "--out", str(out.resolve()), "--patient"], stdout=log, stderr=subprocess.STDOUT, start_new_session=True, cwd=Path(__file__).resolve().parent.parent)
        return
    if a.do == "scout":
        from . import scout
        from .__main__ import _local
        at = tuple(json.loads(a.file.read_text(encoding="utf-8"))["at"])
        if a.patient:
            return scout.more(at, _local(*at, None), folder(a.file) / "scout")
        return print(scout.look(at, _local(*at, None), folder(a.file) / "scout", a.most, only=a.of))
    if a.do == "ready":
        from . import look
        return print(look.ready(a.file, folder(a.file)))
    if a.do == "new":
        f, had = new(a.at, a.name, a.by)
        print(f"{f}\n  somebody has been here before: go on from what they wrote, and leave standing what is right" if had else f"{f}\n  write what you see under touches; skills/photocopy/PLACES.md tells how")
        return
    if a.do in ("plan", "spot"):  # these ask about the world as it is without the file, which may be empty yet
        from . import look, plan
        from .__main__ import load
        try:
            w = load(look.ready(a.file, folder(a.file), 240))
        except look.Wait as e:
            sys.exit(str(e))
        if a.do == "spot":
            return print("\n\n".join(f"{la},{lo}: {plan.spot(w, (la, lo))}" for la, lo in a.at))
        return print(plan.plan(w, a.at or tuple(json.loads(a.file.read_text(encoding="utf-8"))["at"]), a.within, folder(a.file) / "plan.png"))
    if wrong := check(a.file, getattr(a, "world", None)):
        sys.exit("\n".join([f"{a.file} is not ready:", *(f"  {w}" for w in wrong)]))
    if a.do == "check":
        print(f"{a.file} is in order")
    elif a.do == "look":
        from . import look
        try:
            print("\n".join(look.look(a.file, folder(a.file), a.of, a.at, a.most, stand=a.stand)[1]))
        except (earth.Refused, look.Wait) as e:
            sys.exit(str(e) if isinstance(e, look.Wait) else "\n".join(e.wrong))
    elif a.do == "try":
        tried(a, folder(a.file))
    elif a.do == "see":
        from . import geo, see
        see.asked(a, folder(a.file), geo.Frame)
    elif not a.yes:
        print(f"This would open a pull request at github.com/{REPO} from the GitHub account that `gh` is signed in to.\nThe file and that account's name become public for good, under CC0-1.0. Ask whose account it is, then add --yes.")
    elif shutil.which("gh") is None:
        print(f"The gh program is not here. This page does the same, signed in as the sender:\n{by_hand(a.file)}")
    else:
        try:
            print(send(a.file))
        except RuntimeError as e:
            sys.exit(f"it was not sent: {e}\nThis page does the same: {by_hand(a.file)}")
