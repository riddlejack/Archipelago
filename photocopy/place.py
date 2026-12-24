"""Improving a place for everybody: begin its file, check it, see it as the review will, and send it (skills/photocopy/PLACES.md).

    python -m photocopy place new 35.16905,-5.2612 --name Chefchaouen     begin earth/n35w006/chefchaouen/place.json, or go on with it
    python -m photocopy place start 35.16905,-5.2612 --name Chefchaouen   the same, with its landmarks, open photos of them, and its world built meanwhile
    python -m photocopy place look FILE                                   what the file changes, in one picture and half a minute
    python -m photocopy place check FILE                                  say what is wrong with it, and put it in order
    python -m photocopy place try FILE                                    build and draw the place without it and with it
    python -m photocopy place send FILE --yes                             open the pull request, from your own GitHub account
"""

from __future__ import annotations

import base64
import json
import re
import shutil
import subprocess
import sys
import time
import unicodedata
from pathlib import Path
from urllib.parse import quote

from . import earth, net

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


def check(f: Path, world: Path | None = None) -> list[str]:
    """What is wrong with a file, and nothing if it can go. A good file is put in order on the way."""
    raw = f.read_bytes()
    try:
        q = earth.read(signed(raw, "somebody"), path_of(f))
    except earth.Refused as e:
        return e.wrong
    tidy = earth.write(q if signed(raw, "somebody") == raw else dict(q, by=[]))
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
    from . import look, referee
    path = path_of(f)
    if look.being_made(into):
        say("waiting for the world without your file, which is being built already")
        look.ready(f, into, 900)
    _, before = without(f, into, home)
    now = (before / Path(path).relative_to("earth")).read_bytes() if (before / Path(path).relative_to("earth")).is_file() else None
    job = referee.look(signed(f.read_bytes(), "somebody"), path, now, now, home=before)
    if job["state"] != "draw":
        raise earth.Refused(job["why"])
    drawn = referee.draw(job, before, into, soft, photos=photos, say=say)
    return dict(drawn, ask=job["ask"])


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
    q = earth.read(signed(f.read_bytes(), me), path)
    if me.lower() not in {h.lower() for h in q["by"]}:
        q["by"] = [*q["by"], me]
        earth.read(earth.write(q).encode(), path)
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
    q.add_argument("--out", type=Path)
    q = s.add_parser("look", help="what the file changes, sketched in half a minute without a browser: one picture, without it above and with it below")
    q.add_argument("file", type=Path)
    q.add_argument("--of", metavar="NAME", help="only the touches that speak of this; a thing is shown alone from four sides as well")
    q.add_argument("--at", action="append", default=[], metavar="x,y,z,yaw,pitch,vfov", help="from here instead; repeat for more")
    q.add_argument("--most", type=int, default=3, help="how many views")
    q.add_argument("--out", type=Path)
    q = s.add_parser("ready", help="build the world without the file and keep it (`start` does this)")
    q.add_argument("file", type=Path)
    q.add_argument("--out", type=Path)
    q = s.add_parser("send", help="open the pull request from your own GitHub account; needs the gh program, signed in")
    q.add_argument("file", type=Path)
    q.add_argument("--yes", action="store_true", help="the person whose account it is has said yes: the file and their GitHub name become public, for good")
    s.add_parser("index", help="write earth/index.json, the list of all places")
    p.set_defaults(fn=run)


def run(a):
    if a.do == "index":
        n = earth.keep_index()
        return print(f"{n} places")
    folder = lambda f: getattr(a, "out", None) or Path("worlds") / f"try-{f.resolve().parent.name}"
    if a.do == "start":
        from . import look, scout
        from .__main__ import _local
        f, had = new(a.at, a.name, a.by)
        out = folder(f)
        look.begin(f, out)
        print(f"{f}" + ("  (somebody has been here before: go on from what they wrote, and leave standing what is right)" if had else "") + f"\n{out}: its world is being built there meanwhile, some minutes; `place look` uses it\n")
        return print(scout.look(a.at, _local(*a.at, None), out / "scout", photos=not a.no_photos))
    if a.do == "scout":
        from . import scout
        from .__main__ import _local
        at = tuple(json.loads(a.file.read_text(encoding="utf-8"))["at"])
        return print(scout.look(at, _local(*at, None), folder(a.file) / "scout", a.most, only=a.of))
    if a.do == "ready":
        from . import look
        return print(look.ready(a.file, folder(a.file)))
    if a.do == "new":
        f, had = new(a.at, a.name, a.by)
        print(f"{f}\n  somebody has been here before: go on from what they wrote, and leave standing what is right" if had else f"{f}\n  write what you see under touches; skills/photocopy/PLACES.md tells how")
        return
    if wrong := check(a.file, getattr(a, "world", None)):
        sys.exit("\n".join([f"{a.file} is not ready:", *(f"  {w}" for w in wrong)]))
    if a.do == "check":
        print(f"{a.file} is in order")
    elif a.do == "look":
        from . import look
        try:
            print("\n".join(look.look(a.file, folder(a.file), a.of, a.at, a.most)[1]))
        except (earth.Refused, look.Wait) as e:
            sys.exit(str(e) if isinstance(e, look.Wait) else "\n".join(e.wrong))
    elif a.do == "try":
        out = folder(a.file)
        try:
            d = rehearse(a.file, out, a.soft, a.photos, say=lambda line: print(line, flush=True))
        except (earth.Refused, RuntimeError) as e:
            sys.exit("\n".join(["it would be turned back:", *(f"  {w}" for w in e.wrong)]) if isinstance(e, earth.Refused) else str(e))
        print(f"{len(d['views'])} views: {out}/before-1.jpg beside {out}/after-1.jpg, and so on; {len(d['photos'])} real photos in {out}/photos")
        for t in d["ask"]:
            print(f"  a person will have to look at it: {t}")
        if d["left_out"]:
            print("  these found nothing there to change:", *json.loads((out / "left-out.json").read_text(encoding="utf-8")), sep="\n    ")
        if d["unseen"]:
            print(f"  no view shows {len(d['unseen'])} of its touches: send it in smaller parts")
    elif not a.yes:
        print(f"This would open a pull request at github.com/{REPO} from the GitHub account that `gh` is signed in to.\nThe file and that account's name become public for good, under CC0-1.0. Ask whose account it is, then add --yes.")
    elif shutil.which("gh") is None:
        print(f"The gh program is not here. This page does the same, signed in as the sender:\n{by_hand(a.file)}")
    else:
        try:
            print(send(a.file))
        except RuntimeError as e:
            sys.exit(f"it was not sent: {e}\nThis page does the same: {by_hand(a.file)}")
