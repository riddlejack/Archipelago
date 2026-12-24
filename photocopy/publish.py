"""The finished worlds of the shared world: every improved place in earth/ built, in one folder that any web host can serve.

    python -m photocopy publish n35w006/chefchaouen n37w123     a place, or all in a cell; and those near by that its touches reach
    python -m photocopy publish --all                           every place there is
    python -m photocopy publish --all --dry-run                 only say what would be built, and why
    python -m photocopy publish --only n35w006/chefchaouen      that one alone, for machines that share the work between them
    python -m photocopy publish --join FOLDER...                lay together what several machines built
    python -m photocopy publish --host r2                       hand over what lies in the folder already

    site-out/worlds/<id>/<key>/     a finished world, as `make` writes it, without what only its builder needs; picture.jpg in it
    site-out/files/<hash>.webp      pictures and shapes out of the library, once for all the worlds that name them in their world.json;
                                    <hash>.half.webp beside the large ones, for phones and slow lines (`halves` in world.json)
    site-out/worlds/index.json      the list of them: id, name, at, within, ground, path, picture, version, built
    site-out/earth/index.json       the list of improved places (earth.py), and earth/<id>/before-N.jpg, after-N.jpg from the review
    site-out/atlas.json             the same worlds for the globe, and for going on from one into the next (viewer/src/stage.ts)

The key is made of the words a world was built from and of the Photocopy that built it. So a world that is there already is not
built again, and its files never change once they lie at an address: a browser may keep them, and nobody who is in a world while a
newer one takes its place gets half of each. Look a world up by its id in worlds/index.json; never link to a key.

Nothing leaves the machine unless a host is named with --host, and its keys are in the environment (HOSTS, below).
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from . import __version__, atlas, earth, geo, squeeze

ID = re.compile(r"[ns]\d\d[ew]\d\d\d/[a-z0-9]+(-[a-z0-9]+){0,9}")
CELL = re.compile(r"[ns]\d\d[ew]\d\d\d")
LISTS = ("worlds/index.json", "atlas.json", "earth/index.json")
FILES = "files"  # beside worlds/: what several worlds have in common
LENT = re.compile(r"(tree|build|stone|brush|ground|bark|tuft|masonry|loose|growth)[-_][\w.-]+\.(webp|gzb)")  # names of the library's own (library.py): its materials and plants
REACH = 4096  # metres round a world's middle within which touches are laid over it (earth.laid)
HOLDS = 450  # metres from a world's middle to where a place may lie and still be shown in it: its streets and houses go 512 m out
EYE = 1.65
PICTURE, SAMPLES = (1200, 630), 12  # what a chat or a feed shows of a link
SPARE = 3_000_000_000  # bytes that have to be free before a world is begun: what one takes while it is being built
PATIENCE = 45 * 60  # seconds a place may take to build
PAGES = 1_000_000_000  # bytes GitHub Pages serves of one site


class Cannot(Exception):
    """What stopped it, in words for whoever ran it."""


# ------------------------------------------------------------------------------------------------ what there is to do

def places(home: Path) -> dict[str, dict]:
    """Every place in earth/ that can be read, by its id."""
    out = {}
    for f in sorted(home.glob("*/*/place.json")):
        i = f"{f.parent.parent.name}/{f.parent.name}"
        try:
            out[i] = earth.listed(f.read_bytes(), f"earth/{i}/place.json")
        except (earth.Refused, OSError):  # as earth.index has it: from an older or a newer Photocopy than this
            print(f"{i}: cannot be read; left as it is", file=sys.stderr)
    return out


def code(root: Path = Path(__file__).parent) -> str:
    """What of Photocopy decides how a world comes out: all its programs to the letter, and its tables and models by name and size."""
    h = hashlib.sha256()
    for f in sorted(root.rglob("*")):
        n = f.relative_to(root).as_posix()
        if not f.is_file() or n.startswith("web/") or "__pycache__" in n or f.name == Path(__file__).name:
            continue
        h.update(n.encode() + (f.read_bytes() if f.suffix == ".py" else str(f.stat().st_size).encode()))
    return h.hexdigest()


def key(q: dict, home: Path, made_by: str) -> str:
    """The same for as long as the same world would come out: the place, every touch laid over it (its neighbours' too), and the program."""
    when = (q.get("view") or {}).get("when")
    touches, _ = earth.laid(*q["at"], datetime.fromisoformat(when) if when else None, REACH, home)
    return hashlib.sha256(json.dumps([made_by, q["name"], q["at"], q.get("view"), touches], sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:12]


def asked(names: list[str], every: dict[str, dict], known: dict[str, dict], all_: bool = False) -> list[str]:
    """The places meant, and those near by that a touch of theirs may lie in. One that was taken out again counts by where it was."""
    if all_:
        return list(every)
    some = set()
    for n in names:
        n = n.strip("/").removeprefix("earth/").removesuffix("/place.json")
        if CELL.fullmatch(n):
            some |= {i for i in (*every, *known) if i.startswith(n + "/")}
        elif ID.fullmatch(n):
            if n not in every and n not in known:
                raise Cannot(f"there is no place {n} in earth/")
            some.add(n)
        else:
            raise Cannot("a place is named by its id, such as n35w006/chefchaouen, or by its cell, such as n35w006")
    spot = [every.get(i) or known[i] for i in some]
    return [i for i, q in every.items() if i in some or any(earth.apart(q["at"], o["at"]) < REACH + o["within"] for o in spot)]


def homes(every: dict[str, dict]) -> dict[str, str]:
    """Which world shows each place: its own, but where a town has places marked `"world": true` close by, the nearest of those. A town's landmarks
    are then small files that anybody can put right, and not forty worlds that are nearly the same."""
    whole = {i: q for i, q in every.items() if q.get("world")}
    out = {}
    for i, q in every.items():
        d, best = min(((earth.apart(q["at"], o["at"]), j) for j, o in whole.items()), default=(math.inf, i))
        out[i] = best if i not in whole and d < HOLDS else i
    return out


# ------------------------------------------------------------------------------------------------ the lists

def listed(raw: bytes | None, what: str) -> list[dict]:
    """A list of worlds as it was written here. Each id and path in it leads to files that are taken away, so none may lead elsewhere."""
    if raw is None:
        return []
    try:
        L = json.loads(raw)
        ok = all(ID.fullmatch(q["id"]) and re.fullmatch(rf"worlds/{q['id']}/[0-9a-f]{{12}}/", p) for q in L for p in (q["path"], q.get("was") or q["path"]))
    except (ValueError, KeyError, TypeError):
        ok = False
    if not ok:
        raise Cannot(f"{what} was not written by publish; name another folder")
    return L


def lines(L: list[dict]) -> str:
    return "[" + ",".join("\n" + json.dumps(q, ensure_ascii=False) for q in L) + "\n]\n"


def _read(f: Path) -> bytes | None:
    return f.read_bytes() if f.is_file() else None


def _write(f: Path, text: str):
    f.parent.mkdir(parents=True, exist_ok=True)
    part = f.with_name(f.name + ".part")
    part.write_text(text, encoding="utf-8")
    part.replace(f)


def globe(raw: bytes | None) -> dict[str, dict]:
    return {w["id"]: w for w in (json.loads(raw)["worlds"] if raw else [])}


def gone(L: list[dict], home: Path) -> set[str]:
    """Worlds whose place was taken out of earth/. A file that is there and cannot be read keeps its world."""
    if L and not any(home.glob("*/*/place.json")):
        raise Cannot(f"{home} has no places at all, and {len(L)} worlds are listed: this looks like the wrong folder, so none is taken away")
    return {q["id"] for q in L if not (home / q["id"] / "place.json").is_file()}


# ------------------------------------------------------------------------------------------------ one world

def ground(world: Path, doc: dict, x: float, z: float) -> float | None:
    """How high the ground is there, out of the finest square of a finished world that has the spot; None outside them all."""
    for r in doc["rings"]:
        n, h = r["height"]["n"], r["height"]
        i, j = math.floor((z - r["cz"] + r["half"]) / r["cell"]), math.floor((x - r["cx"] + r["half"]) / r["cell"])
        if 0 <= i < n and 0 <= j < n:
            break
    else:
        return None
    b = np.frombuffer(squeeze.unpack((world / h["file"]).read_bytes()), np.uint8).astype(np.int64)
    row = ((b[i * n:i * n + j + 1] << 8) + b[n * n + i * n:n * n + i * n + j + 1]).sum() & 65535
    return float(h["min"] + row * (h["max"] - h["min"]) / 65535)


def _stood(world: Path, doc: dict, q: dict):
    """The place's own view goes first: it is where a visitor lands, and what the picture shows."""
    v = q.get("view") or {}
    if "at" not in v and "bearing" not in v:
        return
    x, z = (float(k) for k in geo.Frame(doc["anchor"]["lat"], doc["anchor"]["lon"]).xz(*v.get("at", q["at"])))
    y = ground(world, doc, x, z)
    first = (doc.get("views") or [{}])[0]
    if first.get("told") and math.hypot(first["x"] - x, first["z"] - z) < .1:  # (`make` has put it there by itself)
        return
    if y is not None:
        doc["views"] = [dict(name=q["name"], x=round(x, 2), z=round(z, 2), y=round(y + v.get("up", EYE), 2), yaw=float(v.get("bearing", 0)), pitch=float(v.get("tilt", 3)), **({"clear": v["clear"]} if "clear" in v else {})), *(doc.get("views") or [])]


def make(q: dict, home: Path, out: Path, patience: float = PATIENCE):
    """The world of a place, built as anybody would build it, in a process of its own. Tests put another in its place."""
    la, lo = q["at"]
    v = q.get("view") or {}
    cmd = [sys.executable, "-m", "photocopy", "make", f"--at={la},{lo}", f"--title={q['name']}", "--no-others", f"--out={out}"]
    cmd += [f"--when={v['when']}"] if "when" in v else []
    cmd += [f"--bearing={v['bearing']}"] if "bearing" in v else []
    cmd += ["--stand={},{}".format(*v["at"])] if "at" in v else []
    try:
        got = subprocess.run(cmd, env={**os.environ, "PHOTOCOPY_EARTH": str(home.resolve()), "PHOTOCOPY_THOROUGH": "1"}, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=patience,
                             cwd=Path(__file__).resolve().parent.parent)
    except subprocess.TimeoutExpired:
        raise Cannot(f"it was not built within {patience / 60:.0f} minutes") from None
    for line in got.stdout.splitlines():
        if line.startswith("    | no "):  # it stands without something that belongs to it
            print(line, file=sys.stderr)
    if got.returncode:
        raise Cannot("\n".join(["it could not be built:", *(f"    | {line}" for line in got.stdout.strip().splitlines()[-12:])]))


def picture(world: Path, soft: bool) -> bytes | None:
    """What it looks like from its first view, or None where there is no browser to draw it."""
    from . import still
    try:
        got = next(iter(still.take(world, ["view=1"], PICTURE, SAMPLES, soft=soft)))
    except (Exception, SystemExit) as e:  # noqa: BLE001 - a world without a picture is a world all the same
        got = str(e)
    if isinstance(got, bytes):
        return got
    print(f"    | no picture: {got}", file=sys.stderr)
    return None


def lend(world: Path, doc: dict, out: Path):
    """What a world has out of the library lies once for all worlds, by what is in it, so that who has seen one place has most of the next.
    world.json says where (`files`, viewer/src/load.ts). None of these is ever taken away: nobody here knows which other worlds have them."""
    at, up = {}, "../" * 4  # worlds/CELL/SLUG/KEY/
    for f in sorted(world.iterdir()):
        if not LENT.fullmatch(f.name):
            continue
        name = hashlib.sha256(f.read_bytes()).hexdigest()[:20] + f.suffix
        to = out / FILES / name
        to.parent.mkdir(exist_ok=True)
        if to.is_file():
            f.unlink()
        else:
            f.replace(to)
        at[f.name] = f"{up}{FILES}/{name}"
    if at:
        doc["files"], doc["halves"] = at, small(at, out)
        (world / "world.json").write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")


def small(at: dict[str, str], out: Path) -> list[str]:
    """Lays a copy at half the size beside each large picture of a world's `files`, for phones and slow lines, and says which have one."""
    from . import library
    got = []
    for name, path in at.items():
        f = out / FILES / Path(path).name
        half = f.with_name(f"{f.stem}.half.webp")
        if f.suffix == ".webp" and f.is_file() and f.stat().st_size > library.LARGE and (half.is_file() or library.halve(f, half)):
            got.append(name)
    return got


def finish(i: str, q: dict, k: str, home: Path, out: Path, made_by: str, draw=picture, soft: bool = False) -> dict:
    """Build one world and put it in its place, whole or not at all. Returns its line in the list."""
    from . import export
    if (free := shutil.disk_usage(out).free) < SPARE:
        raise Cannot(f"only {free / 1e9:.1f} GB of the disk are free, and a world takes up to {SPARE / 1e9:.0f} while it is built")
    with tempfile.TemporaryDirectory(prefix=".making-", dir=out, ignore_cleanup_errors=True) as tmp:
        raw, done = Path(tmp) / "raw", Path(tmp) / "done"
        make(q, home, raw)
        doc, files = export.shareable(raw, "exact")  # what world.json names and nothing else; pictures without what is hidden in them
        doc["id"] = i
        _stood(raw, doc, q)
        done.mkdir()
        for n, b in files.items():
            (done / n).parent.mkdir(parents=True, exist_ok=True)
            (done / n).write_bytes(b)
        (done / "world.json").write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
        shutil.rmtree(raw)
        if draw and doc.get("views") and (jpg := draw(done, soft)):
            (done / "picture.jpg").write_bytes(jpg)
        lend(done, doc, out)
        to = out / "worlds" / i / k
        shutil.rmtree(to, ignore_errors=True)
        to.parent.mkdir(parents=True, exist_ok=True)
        done.replace(to)
    for old in to.parent.iterdir():
        if old != to:
            shutil.rmtree(old, ignore_errors=True)
    path, near = f"worlds/{i}/{k}/", doc["rings"][0]
    return dict(id=i, name=q["name"], at=q["at"], within=q["within"], ground={v: near[v] for v in ("half", "cx", "cz")}, path=path, picture=f"{path}picture.jpg" if (to / "picture.jpg").is_file() else None,
                version=f"{__version__}+{made_by[:8]}", built=f"{datetime.now(timezone.utc):%Y-%m-%dT%H:%M:%SZ}", key=k, bytes=sum(f.stat().st_size for f in to.rglob("*") if f.is_file()))


# ------------------------------------------------------------------------------------------------ all of them

def pairs(review: Path, out: Path, every: dict[str, dict], home: Path) -> str | None:
    """The review's pictures, before and after, beside the id of the place they are of. Drawn by our own program from words, but looked at again here,
    and only taken if the words they were drawn from are the ones that came in: the review also draws what it then turns back."""
    from PIL import Image
    f = review / "drawn.json"
    drawn = json.loads(f.read_text(encoding="utf-8")) if f.is_file() else {}
    i = drawn.get("id")
    if i not in every or drawn.get("of") != hashlib.sha256((home / i / "place.json").read_bytes()).hexdigest():
        return None
    to, n = out / "earth" / i, 0
    shutil.rmtree(to, ignore_errors=True)
    to.mkdir(parents=True)
    while (review / f"before-{n + 1}.jpg").is_file() and (review / f"after-{n + 1}.jpg").is_file():
        n += 1
        for side in ("before", "after"):
            with Image.open(review / f"{side}-{n}.jpg") as im:
                im.convert("RGB").save(to / f"{side}-{n}.jpg", quality=88)
    return i


def publish(names: list[str], out: Path, home: Path | None = None, all_: bool = False, jobs: int = 1, dry: bool = False, draw=picture, soft: bool = False, review: Path | None = None,
            minutes: float = math.inf, say=print, only: bool = False) -> dict[str, str]:
    """Bring the folder up to date for these places. Returns what went wrong, by place: one that fails keeps the world it had, and never stops the rest."""
    home, began = home or earth.HOME, time.monotonic()
    every, L = places(home), listed(_read(out / LISTS[0]), str(out / LISTS[0]))
    known, made_by, lost = {q["id"]: q for q in L}, code(), gone(L, home)
    shown = homes(every)
    todo = {i: key(every[i], home, made_by) for i in dict.fromkeys(shown[i] for i in asked(names, every, known, all_) if not only or i in names)}
    have = {i for i, k in todo.items() if i in known and known[i]["key"] == k and (out / known[i]["path"] / "world.json").is_file()}
    for i in sorted(lost):
        say(f"{i}: its place is gone, so its world goes too")
    for i in sorted(i for i in known if shown.get(i, i) != i):
        say(f"{i}: seen in {shown[i]} from now on")
    for i in todo:
        say(f"{i}: " + ("as it was" if i in have else "to be built" + (", because its words or Photocopy have changed" if i in known and i not in have else "")))
    if dry:
        return {}
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob(".making-*"):  # from a run that was broken off
        shutil.rmtree(old, ignore_errors=True)
    wrong: dict[str, str] = {}
    hold = threading.Lock()

    def keep():
        """The lists as they stand: written after every world, so that a run that is broken off loses only what it was at."""
        rows = [known[i] for i in sorted(known)]
        worlds = globe(_read(out / LISTS[1]))
        worlds = {i: w for i, w in worlds.items() if i in known and w["path"] == known[i]["path"]}
        for q in rows:
            if q["id"] not in worlds and (out / q["path"] / "world.json").is_file():
                w = next(w for w in atlas.index(out / "worlds" / q["id"], f"worlds/{q['id']}/")["worlds"] if w["path"] == q["path"])
                worlds[q["id"]] = {**w, "id": q["id"], "title": q["name"]}
        _write(out / LISTS[1], json.dumps(dict(atlas=1, title=None, worlds=[worlds[i] for i in sorted(worlds)]), ensure_ascii=False))
        _write(out / LISTS[0], lines(rows))

    def one(i):
        if (time.monotonic() - began) / 60 > minutes:
            wrong[i] = f"not begun: {minutes:.0f} minutes were up"
            return
        t = time.monotonic()
        try:
            row = finish(i, every[i], todo[i], home, out, made_by, draw, soft)
        except Exception as e:  # noqa: BLE001 - one place never stops the rest
            wrong[i] = str(e) if isinstance(e, Cannot) else f"{type(e).__name__}: {e}"
            say(f"{i}: {wrong[i]}")
            return
        with hold:
            was = known.get(i)
            known[i] = {**row, **({"was": was["path"]} if was and was["path"] != row["path"] else {}), **({"pairs": was["pairs"]} if was and "pairs" in was else {})}
            keep()
        say(f"{i}: built in {(time.monotonic() - t) / 60:.1f} minutes, {row['bytes'] / 1e6:.0f} MB")
    for i in lost:
        shutil.rmtree(out / "worlds" / i, ignore_errors=True)
        shutil.rmtree(out / "earth" / i, ignore_errors=True)
        known.pop(i)
    with ThreadPoolExecutor(max(1, jobs)) as ex:
        list(ex.map(one, [i for i in todo if i not in have]))
    for i in [i for i in known if shown.get(i, i) != i and shown[i] in known]:  # only now that there is the other to go to
        shutil.rmtree(out / "worlds" / i, ignore_errors=True)
        known.pop(i)
    if review:
        pairs(review, out, every, home)
    for i, q in known.items():
        if n := len(list((out / "earth" / i).glob("after-*.jpg"))):
            q["pairs"] = n
        if i in every:  # words that change nothing in how it is built
            far = [earth.apart(every[i]["at"], every[j]["at"]) + 40 for j, k in shown.items() if k == i and j != i]
            q.update(name=every[i]["name"], within=round(max([every[i]["within"], *far])))
    keep()
    _write(out / LISTS[2], lines(earth.index(home)))
    return wrong


def join(parts: list[Path], out: Path, home: Path | None = None, say=print):
    """Lay together the folders that several machines made, each of other places. Of a world that two of them have, the newer one counts."""
    home = home or earth.HOME
    here = [out, *parts] if (out / LISTS[0]).is_file() else parts
    known, there = {}, {}
    for d in here:
        rows, round_ = listed(_read(d / LISTS[0]), str(d / LISTS[0])), globe(_read(d / LISTS[1]))
        for q in rows:
            i = q["id"]
            if not (d / q["path"] / "world.json").is_file() or i in known and known[i]["built"] >= q["built"]:
                continue
            if d != out:
                shutil.rmtree(out / "worlds" / i, ignore_errors=True)
                shutil.copytree(d / q["path"], out / q["path"])
                if (d / "earth" / i).is_dir():
                    shutil.copytree(d / "earth" / i, out / "earth" / i, dirs_exist_ok=True)
            known[i], there[i] = {k: v for k, v in q.items() if k != "was"}, round_[i]
        if d != out and (d / FILES).is_dir():  # named by what is in them, so one that is there is the same
            shutil.copytree(d / FILES, out / FILES, dirs_exist_ok=True)
    for q in known.values():  # one from before there were small copies gets them here
        f = out / q["path"] / "world.json"
        doc = json.loads(f.read_text("utf-8"))
        if doc.get("files") and "halves" not in doc:
            doc["halves"] = small(doc["files"], out)
            f.write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    _write(out / LISTS[1], json.dumps(dict(atlas=1, title=None, worlds=[there[i] for i in sorted(there)]), ensure_ascii=False))
    _write(out / LISTS[0], lines([known[i] for i in sorted(known)]))
    _write(out / LISTS[2], lines(earth.index(home)))
    say(f"{len(known)} worlds in {out}, {sum(f.stat().st_size for f in out.rglob('*') if f.is_file()) / 1e6:.0f} MB")


# ------------------------------------------------------------------------------------------------ hosts

def folder(out: Path, home: Path, say=print):
    """Stops here: the folder can be served by any web host, or looked at with one's own."""
    say(f"{out} is ready to be put on a host; nothing was sent")


def pages(out: Path, home: Path, say=print):
    """GitHub Pages takes a whole site at a time, by its own two actions (upload-pages-artifact, deploy-pages). This makes sure that the folder is one."""
    if not (out / "index.html").is_file():
        raise Cannot("GitHub Pages replaces the whole site each time, so the folder has to hold the website too: --site FOLDER")
    if some := [q["id"] for q in listed(_read(out / LISTS[0]), LISTS[0]) if not (out / q["path"] / "world.json").is_file()]:
        raise Cannot(f"these worlds are listed and not in the folder, so they would vanish: {', '.join(some)}")
    if some := [f for f in out.rglob("*") if f.is_symlink()]:
        raise Cannot(f"GitHub Pages does not take links: {some[0].relative_to(out)}")
    n = sum(f.stat().st_size for f in out.rglob("*") if f.is_file())
    if n > PAGES:
        raise Cannot(f"the site is {n / 1e9:.2f} GB, and GitHub Pages serves 1 GB at most")
    (out / ".nojekyll").touch()
    say(f"{out} is ready for GitHub Pages, {n / 1e6:.0f} MB; its deploy action sends it")


class Bucket:
    """Cloudflare R2, or any store that speaks S3. PHOTOCOPY_BUCKET, PHOTOCOPY_ENDPOINT, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY
    say which and let us in; the program `aws` or `rclone` does the sending. The keys go by the environment, never on a command line."""

    def __init__(self, env=None, run=subprocess.run):
        env = dict(os.environ if env is None else env)
        if lost := [k for k in ("PHOTOCOPY_BUCKET", "PHOTOCOPY_ENDPOINT", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY") if not env.get(k)]:
            raise Cannot(f"no host is set up, so nothing was sent; missing: {', '.join(lost)}")
        self.tool = next((t for t in ("aws", "rclone") if shutil.which(t, path=env.get("PATH"))), None)
        if self.tool is None:
            raise Cannot("sending needs the program aws or rclone, and neither is here")
        self.bucket, self.end, self.run = env["PHOTOCOPY_BUCKET"], env["PHOTOCOPY_ENDPOINT"], run
        self.env = {**env, "AWS_DEFAULT_REGION": env.get("AWS_DEFAULT_REGION") or "auto", "AWS_REQUEST_CHECKSUM_CALCULATION": "when_required", "AWS_RESPONSE_CHECKSUM_VALIDATION": "when_required",
                    "RCLONE_S3_PROVIDER": "Other", "RCLONE_S3_ENDPOINT": self.end, "RCLONE_S3_ENV_AUTH": "true", "RCLONE_S3_NO_CHECK_BUCKET": "true"}

    def call(self, *args) -> subprocess.CompletedProcess:
        cmd = ["aws", "--endpoint-url", self.end, "s3", *args] if self.tool == "aws" else ["rclone", *args]
        return self.run(cmd, env=self.env, stdin=subprocess.DEVNULL, capture_output=True)

    def at(self, path: str) -> str:
        return f"s3://{self.bucket}/{path}" if self.tool == "aws" else f":s3:{self.bucket}/{path}"

    def _must(self, got, what: str):
        if got.returncode:
            raise Cannot(f"{what}: {got.stderr.decode('utf-8', 'replace').strip()[-300:]}")

    def get(self, path: str) -> bytes | None:
        """A small file, or None if it is not there. Not being able to tell is an error: a list taken for empty would be written over."""
        got = self.call("cp", self.at(path), "-", "--only-show-errors") if self.tool == "aws" else self.call("cat", self.at(path))
        said = got.stderr.decode("utf-8", "replace")
        if got.returncode and re.search(r"\(404\)|NoSuchKey" if self.tool == "aws" else r"object not found|directory not found", said):
            return None
        self._must(got, f"{path} could not be read from the host")
        return got.stdout

    def put(self, here: Path, path: str, keep: int):
        """A file or a folder, which browsers may hold on to for `keep` seconds."""
        for_ = f"public, max-age={keep}" + (", immutable" if keep > 86400 else "")
        if self.tool == "aws":
            got = self.call("cp", str(here), self.at(path), *(["--recursive"] if here.is_dir() else []), "--only-show-errors", "--cache-control", for_)
        else:
            got = self.call("copy" if here.is_dir() else "copyto", str(here), self.at(path), "--header-upload", f"Cache-Control: {for_}")
        self._must(got, f"{path} could not be sent")

    def fill(self, here: Path, path: str):
        """What of a folder is not there yet. Its files are named by what is in them, so one that is there is the same."""
        for_ = "public, max-age=31536000, immutable"
        if self.tool == "aws":
            got = self.call("sync", str(here), self.at(path), "--size-only", "--only-show-errors", "--cache-control", for_)
        else:
            got = self.call("copy", str(here), self.at(path), "--ignore-existing", "--header-upload", f"Cache-Control: {for_}")
        self._must(got, f"{path} could not be sent")

    def drop(self, path: str):
        """Everything in a folder. That there was nothing left is as good."""
        if not re.fullmatch(rf"(worlds/{ID.pattern}(/[0-9a-f]{{12}})?|earth/{ID.pattern})/", path):
            raise Cannot("that is no world of ours")
        self.call("rm", self.at(path), "--recursive", "--only-show-errors") if self.tool == "aws" else self.call("purge", self.at(path))


def bucket(out: Path, home: Path, say=print, store: Bucket | None = None):
    """What is new here is laid beside what the host has: worlds first, then the lists that lead to them, and only then is anything old taken away."""
    store = store or Bucket()
    ours, theirs = (listed(raw, f"{LISTS[0]} {where}") for raw, where in ((_read(out / LISTS[0]), "here"), (store.get(LISTS[0]), "at the host")))
    round_, there = globe(_read(out / LISTS[1])), globe(store.get(LISTS[1]))
    now, drop = {q["id"]: q for q in theirs}, []
    lost = gone(theirs, home)
    if (out / FILES).is_dir():
        store.fill(out / FILES, f"{FILES}/")
    for q in ours:
        i, had = q["id"], now.get(q["id"])
        if i in lost or not (out / q["path"] / "world.json").is_file():
            continue
        shots = out / "earth" / i
        if shots.is_dir():
            store.put(shots, f"earth/{i}/", 3600)
        if had and (had["key"] == q["key"] or had["built"] > q["built"]):
            now[i] = {**had, **{k: q[k] for k in ("name", "within", "pairs") if k in q and had["built"] <= q["built"]}}
            continue
        store.put(out / q["path"], q["path"], 31536000)
        if had and had.get("was") not in (None, q["path"]):  # the last one stays a while for those who are in it; the one before goes
            drop.append(had["was"])
        now[i] = {**{k: v for k, v in q.items() if k != "was"}, **({"was": had["path"]} if had else {}), **({"pairs": had["pairs"]} if had and "pairs" in had and "pairs" not in q else {})}
        there[i] = round_[i]
        say(f"{i}: sent, {q['bytes'] / 1e6:.0f} MB")
    for i in lost:
        now.pop(i), there.pop(i, None)
        drop += [f"worlds/{i}/", f"earth/{i}/"]
        say(f"{i}: its place is gone, so its world goes too")
    with tempfile.TemporaryDirectory() as tmp:
        for name, text in ((LISTS[2], lines(earth.index(home))), (LISTS[1], json.dumps(dict(atlas=1, title=None, worlds=[there[i] for i in sorted(there) if i in now]), ensure_ascii=False)),
                           (LISTS[0], lines([now[i] for i in sorted(now)]))):
            _write(Path(tmp) / name, text)
            store.put(Path(tmp) / name, name, 60)
    for path in drop:
        store.drop(path)
    say(f"{len(now)} worlds are at the host")


HOSTS = {"folder": folder, "pages": pages, "r2": bucket}


def site(built: Path, out: Path):
    """A website laid round the worlds. Its own files only: what is ours in the folder stays."""
    if not (built / "index.html").is_file():
        raise Cannot(f"{built} is not a built website: it has no index.html")
    out.mkdir(parents=True, exist_ok=True)
    for f in built.iterdir():
        if f.name in ("worlds", "earth", "atlas.json", FILES) or f.name.startswith("."):
            continue
        shutil.copytree(f, out / f.name, dirs_exist_ok=True) if f.is_dir() else shutil.copy2(f, out / f.name)


# ------------------------------------------------------------------------------------------------ the command

def register(sub):
    q = sub.add_parser("publish", help="build the finished worlds of the shared world's places into one folder for a web host")
    q.add_argument("what", nargs="*", metavar="CELL_OR_ID", help="places that have changed: n35w006/chefchaouen, or all in a cell, n35w006. Those near by that they reach are looked at too")
    q.add_argument("--all", action="store_true", help="every place in earth/")
    q.add_argument("--only", action="store_true", help="those named and none near by")
    q.add_argument("--join", type=Path, nargs="+", metavar="FOLDER", help="lay together what other machines built, into --out")
    q.add_argument("--out", type=Path, default=Path("site-out"))
    q.add_argument("--jobs", type=int, default=1, help="how many to build at once; each takes 2 cores and up to 6 GB")
    q.add_argument("--dry-run", action="store_true", help="only say what would be done")
    q.add_argument("--host", choices=HOSTS, default="folder", help="hand the folder over: `folder` stops there and is what happens unless you say so, `pages` makes it fit for GitHub Pages, `r2` sends it to Cloudflare R2 or any S3 store")
    q.add_argument("--site", type=Path, metavar="FOLDER", help="a built website to lay round the worlds")
    q.add_argument("--review", type=Path, metavar="FOLDER", help="where a review or `place try` drew a place: its pictures before and after come along")
    q.add_argument("--minutes", type=float, default=math.inf, help="begin no more worlds after so long")
    q.add_argument("--soft", action="store_true", help="draw the pictures without a graphics card")
    q.add_argument("--no-pictures", action="store_true")
    q.set_defaults(fn=run)


def run(a):
    if not a.what and not a.all and not a.site and not a.join and a.host == "folder":
        sys.exit("which places? Name them or their cells, or say --all")
    try:
        if a.join:
            join(a.join, a.out)
        wrong = publish(a.what, a.out, None, a.all, a.jobs, a.dry_run, None if a.no_pictures else picture, a.soft, a.review, a.minutes, only=a.only) if a.what or a.all else {}
        if a.dry_run:
            return
        if a.site:
            site(a.site, a.out)
        HOSTS[a.host](a.out, earth.HOME)
    except Cannot as e:
        sys.exit(str(e))
    if wrong:
        sys.exit("\n".join([f"{len(wrong)} of the places could not be brought up to date:", *(f"  {i}: {why.splitlines()[0]}" for i, why in wrong.items())]))
