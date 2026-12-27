"""The files that let a web page tell a photo's very camera at the world's much photographed sights (viewer/src/sight):

    python -m locate.sights lay WORK [--first N]     lays sights on the map, the most photographed first
    python -m locate.sights read WORK [--photos 50]               fetches the chosen photos and works out their points: about a second a photo and core
    python -m locate.sights write WORK STREET OUT                 writes the files; STREET is a folder of locate.browser, whose networks the page uses

The photos and their cameras are MegaScenes' (Tung et al. 2024, CC BY 4.0): two million pictures from Wikimedia Commons, each under its own open license, solved
against each other in 83,000 sights. A sight has its own scale and lies any way round, so it is laid on the map by the places its photographers gave: most are tens
of metres off, but hundreds together tie it down to a few metres. Sights whose photos tell too little are left out.

One photographer in ten (`unseen`) is never indexed: their photos are there to test with. The order is by how many photos a sight has and nothing else. Each step
can be stopped and started again. Needs what locate.solve needs, and onnx for the last step."""

from __future__ import annotations

import argparse
import hashlib
import heapq
import io
import json
import math
import mmap
import os
import pickle
import re
import struct
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace

import numpy as np

from .index import EARTH
from .solve import lay, upward

FROM = "https://megascenes.s3.us-west-2.amazonaws.com/"
KEEP, TESTS = 100, 8  # photos of a sight that are chosen, best first, and photos to test with
SEEN = 80  # solved points, below which a photo is no help
POINTS = 256


def get(key: str) -> bytes | None:
    for wait in (0.5, 1, 2, 4):
        try:
            return urllib.request.urlopen(FROM + urllib.parse.quote(key), timeout=60).read()
        except urllib.error.HTTPError as e:
            if e.code in (403, 404):
                return None
        except OSError:
            pass
        time.sleep(wait)
    return None


def save(key: str, to: Path) -> bool:
    """Fetched in pieces, straight to disk: the largest sights are over a gigabyte."""
    try:
        size = int(urllib.request.urlopen(urllib.request.Request(FROM + urllib.parse.quote(key), method="HEAD"), timeout=60).headers["content-length"])
    except OSError:
        return False
    piece, out = 16 << 20, os.open(to, os.O_CREAT | os.O_RDWR)

    def one(a: int) -> None:
        for wait in (1, 2, 4, 8, 0):
            try:
                ask = urllib.request.Request(FROM + urllib.parse.quote(key), headers={"Range": f"bytes={a}-{min(size, a + piece) - 1}"})
                os.pwrite(out, urllib.request.urlopen(ask, timeout=60).read(), a)
                return
            except OSError:
                time.sleep(wait)
        raise OSError(f"{key} did not arrive")

    try:
        with ThreadPoolExecutor(10) as pool:
            list(pool.map(one, range(0, size, piece)))
    finally:
        os.close(out)
    return True


def solved(folder: Path) -> SimpleNamespace:
    """A sight as COLMAP solved it, read without the picture points that belong to nothing: pycolmap needs ten times the memory for a large one, and
    refuses the few whose points name photos that are missing."""
    def mapped(name: str) -> mmap.mmap:
        with open(folder / name, "rb") as f:
            return mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)

    size = {0: 3, 1: 4, 2: 4, 3: 5, 4: 8, 5: 8, 6: 12, 7: 5, 8: 4, 9: 5, 10: 12}  # numbers per kind of lens
    b, o, cams, photos = mapped("cameras.bin"), 8, {}, []
    for _ in range(struct.unpack_from("<Q", b)[0]):
        i, kind, w, h = struct.unpack_from("<IiQQ", b, o)
        cams[i] = (w, h, *struct.unpack_from(f"<{size[kind]}d", b, o + 24))
        o += 24 + 8 * size[kind]
    b, o = mapped("images.bin"), 8
    for _ in range(struct.unpack_from("<Q", b)[0]):
        q0, q1, q2, q3, *t, cam = struct.unpack_from("<7dI", b, o + 4)
        end = b.find(b"\0", o + 64)
        name, n = b[o + 64:end].decode(), struct.unpack_from("<Q", b, end + 1)[0]
        o = end + 9 + 24 * n
        rows = np.frombuffer(b[end + 9:o], "<f8").reshape(-1, 3)
        ids = rows[:, 2].copy().view("<i8")
        turn = np.array([[1 - 2 * (q2 * q2 + q3 * q3), 2 * (q1 * q2 - q3 * q0), 2 * (q1 * q3 + q2 * q0)],
                         [2 * (q1 * q2 + q3 * q0), 1 - 2 * (q1 * q1 + q3 * q3), 2 * (q2 * q3 - q1 * q0)],
                         [2 * (q1 * q3 - q2 * q0), 2 * (q2 * q3 + q1 * q0), 1 - 2 * (q1 * q1 + q2 * q2)]])
        photos.append(SimpleNamespace(name=name, cam=cams[cam], turn=turn, at=-turn.T @ np.array(t), uv=rows[ids != -1, :2].astype("f4"), ids=ids[ids != -1]))
    b, o = mapped("points3D.bin"), 8
    n = struct.unpack_from("<Q", b)[0]
    ids, points = np.zeros(n, "i8"), np.zeros((n, 3))
    for k in range(n):
        ids[k], *points[k] = struct.unpack_from("<Q3d", b, o)
        o += 51 + 8 * struct.unpack_from("<Q", b, o + 43)[0]
    order = np.argsort(ids)
    return SimpleNamespace(photos=photos, ids=ids[order], points=points[order])


MAIL = re.compile(r"([\w.+-]+)@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}")  # some sign their pictures with their address: the name before the @ is credit enough


def unseen(author: str) -> bool:
    return hashlib.md5(f"{author}|x".lower().encode()).digest()[0] < 26


def ranked() -> list[tuple[int, str, list[str], int]]:
    """Number, name, its solved groups of photos (the four largest) and the largest's size in bytes, the largest sight first."""
    def listed(prefix: str) -> list[tuple[str, int]]:
        out, more = [], None
        while True:
            q = {"list-type": 2, "prefix": prefix} | ({"continuation-token": more} if more else {})
            page = urllib.request.urlopen(f"{FROM}?{urllib.parse.urlencode(q)}", timeout=60).read().decode()
            out += [(k, int(n)) for k, n in re.findall(r"<Key>([^<]*images\.bin)</Key>.*?<Size>(\d+)</Size>", page, re.S)]
            if not (m := re.search("<NextContinuationToken>([^<]*)", page)):
                return out
            more = m[1]

    names = {v: k for k, v in json.loads(get("metadata/categories.json")).items()}
    groups: dict[int, list[tuple[int, str]]] = {}
    with ThreadPoolExecutor(32) as pool:
        for part in pool.map(listed, [f"reconstruct/{i:03d}/" for i in range(459)]):
            for key, size in part:
                _, a, b, _, model, _ = key.split("/")
                groups.setdefault(int(a + b), []).append((size, model))
    rows = [(i, sorted(g, reverse=True)[:4]) for i, g in groups.items()]
    return [(i, names.get(i, str(i)), [m for n, m in g if n > 8e6 or m == g[0][1]], g[0][0]) for i, g in sorted(rows, key=lambda q: -q[1][0][0])]


def _told(folder: str) -> dict:
    """Of each photo in a folder of Commons: author, uploader, license, date, place."""
    out = {}
    plain = lambda s: " ".join(re.sub("<[^>]*>", "", str(s or "")).split())  # noqa: E731
    try:
        rows = json.loads(get(folder + "/raw_metadata.json") or b"{}").get("elements", [])
    except ValueError:
        return out
    for v in (v for e in rows for v in e.values() if isinstance(v, dict) and v.get("imageinfo")):
        info = v["imageinfo"][0]
        more = info["extmetadata"] if isinstance(info.get("extmetadata"), dict) else {}
        word = lambda k: plain((more.get(k) or {}).get("value"))  # noqa: E731, B023
        try:
            gps = float(word("GPSLatitude")), float(word("GPSLongitude"))
        except ValueError:
            gps = None
        out[v["title"][5:].replace(" ", "_")] = dict(author=word("Artist")[:80] or info.get("user"), user=info.get("user"), license=word("LicenseShortName"), date=word("DateTimeOriginal")[:19], gps=gps if gps != (0.0, 0.0) else None)
    return out


def sight(number: int, name: str, model: str) -> dict:
    """One sight laid on the map, with the photos that together show most of it."""
    a, b = f"{number:06d}"[:3], f"{number:06d}"[3:]
    with tempfile.TemporaryDirectory() as t:
        for f in ("cameras.bin", "images.bin", "points3D.bin"):
            if not save(f"reconstruct/{a}/{b}/colmap/{model}/{f}", Path(t, f)):
                return dict(why="files missing")
        g = solved(Path(t))
    im = g.photos
    keys = [f"images/{a}/{b}/commons/{x.name.removeprefix('commons/')}" for x in im]
    folders = sorted({k.split("/0/pictures/")[0] for k in keys})
    with ThreadPoolExecutor(24) as pool:
        told = dict(zip(folders, pool.map(_told, folders)))
    info = [told[k.split("/0/pictures/")[0]].get(k.split("/0/pictures/")[-1].replace(" ", "_")) or {} for k in keys]
    gps = np.array([k.get("gps") or (np.nan, np.nan) for k in info], float)
    if np.isfinite(gps[:, 0]).sum() < 8:
        return dict(why="too few places")
    origin = np.nanmedian(gps, 0)
    given = ((gps[:, 1] - origin[1]) * math.cos(math.radians(origin[0])) + 1j * (gps[:, 0] - origin[0])) * EARTH
    use = np.abs(np.nan_to_num(given, nan=1e9)) < 8000
    if use.sum() < 8:
        return dict(why="too few places")
    turns = np.stack([x.turn for x in im])
    up = upward(turns)
    e = np.cross([0, 0, 1.0] if abs(up[2]) < 0.9 else [1.0, 0, 0], up)
    e /= np.linalg.norm(e)
    axes = np.stack([e, np.cross(up, e), up])
    c = np.stack([x.at for x in im]) @ axes.T
    flat = c[:, 0] + 1j * c[:, 1]
    f = lay(flat[use], given[use])
    luck = max(lay(flat[use], np.random.default_rng(k).permutation(given[use]), k)["worth"] for k in range(3))
    if not (f["told"] > 0.6 and f["worth"] > 1.5 * luck and f["turn"] < 4):
        return dict(why="their places don't say how they lie")
    who, halves = np.array([k.get("user") or "" for k in info])[use], []
    people = np.unique(who)
    for r in range(6 if len(people) >= 6 else 0):  # how firmly: laid again by half of the photographers
        h = np.isin(who, np.random.default_rng(r).permutation(people)[:len(people) // 2])
        if h.sum() >= 5:
            q = lay(flat[use][h], given[use][h], r)
            halves.append(q["s"] * flat + q["b"])
    if not halves:
        return dict(why="too few photographers")
    halves = np.array(halves)
    loose = float(np.median(abs(halves - np.median(halves.real, 0) - 1j * np.median(halves.imag, 0))))
    s, big = f["s"], abs(f["s"])
    ground = np.percentile(c[:, 2], 25) * big - 1.6  # most who photograph it stand there
    at = s * flat + f["b"]
    ids, p = g.ids, g.points @ axes.T
    z = s * (p[:, 0] + 1j * p[:, 1]) + f["b"]
    world = np.stack([z.real, z.imag, p[:, 2] * big - ground], 1).astype("f4")
    uv, of = [], []
    for x in im:
        n = np.minimum(np.searchsorted(ids, x.ids), len(ids) - 1)
        uv.append(x.uv[ids[n] == x.ids])
        of.append(n[ids[n] == x.ids])
    fit = [j for j, k in enumerate(info) if k.get("license") and k.get("author") and len(of[j]) >= SEEN and abs(at[j]) < 5000]
    shown, order = np.zeros(len(ids)), []
    line = [(-1e9, j) for j in fit if not unseen(info[j]["author"])]
    heapq.heapify(line)
    while line and len(order) < KEEP:  # each time the photo that adds most to what the others show
        _, j = heapq.heappop(line)
        now = -float((0.5 ** shown[of[j]]).sum())
        if line and now > line[0][0] + 1e-9:
            heapq.heappush(line, (now, j))
            continue
        order.append(j)
        shown[of[j]] += 1
    tests = [j for j in np.random.default_rng(0).permutation(fit).tolist() if unseen(info[j]["author"])][:TESTS]

    def row(j: int, test: bool) -> dict:
        r, m = axes @ turns[j].T, s / big
        way = lambda v: ((q := m * (v[0] + 1j * v[1])).real, q.imag, v[2])  # noqa: E731
        return dict(info[j], key=keys[j], test=test, at=(at[j].real, at[j].imag, c[j, 2] * big - ground), look=way(r[:, 2]), right=way(r[:, 0]), cam=im[j].cam, uv=uv[j], xyz=world[of[j]])

    return dict(number=number, name=name.replace("_", " "), origin=origin.tolist(), loose=loose, photos=[row(j, False) for j in order] + [row(j, True) for j in tests])


def lift(photo: dict, points: dict) -> np.ndarray:
    """Where in the world each of a photo's points is: as far off as the solved points right beside it (nan where there are none, or they disagree)."""
    from scipy.spatial import cKDTree
    w, h, f, cx, cy, *bent = photo["cam"]
    small, k = 640 / max(w, h), bent[0] if bent else 0.0
    uv, at = points["xy"] * (max(w, h) / points["size"].max()), np.array(photo["at"])
    ahead, right = (np.array(photo[q], float) / np.linalg.norm(photo[q]) for q in ("look", "right"))
    far, i = cKDTree(photo["uv"] * small).query(uv * small, k=min(4, len(photo["uv"])), distance_upper_bound=7)
    depth = np.append((photo["xyz"] - at) @ ahead, np.nan)
    xy = (uv - (cx, cy)) / f
    flat = xy.copy()
    for _ in range(8):
        flat = xy / (1 + k * (flat**2).sum(1, keepdims=True))
    out = np.full((len(uv), 3), np.nan, "f4")
    for n in range(len(uv)):
        ok = np.isfinite(far[n])
        z, near = depth[i[n][ok]], far[n][ok]
        if not len(z) or (z <= 0).any() or (len(z) < 2 and near[0] >= 1.5):
            continue
        if z.max() > 1.06 * z.min():  # an edge: only a solved point right here will do
            if near[0] > 1.2:
                continue
            z, near = z[:1], near[:1]
        share = 1 / (near + 0.3)
        out[n] = at + (ahead + flat[n, 0] * right + flat[n, 1] * np.cross(ahead, right)) * share.sum() / (share / z).sum()
    return out


def read(work: Path, photos: int) -> None:
    import torch
    from PIL import Image

    from .browser import Print, seen
    from .nets import Nets
    nets, eye = Nets(), Print().eval().to(memory_format=torch.channels_last)
    nets.points(Image.new("RGB", (640, 480), "gray"))

    def picture(p: dict) -> Image.Image | None:
        try:
            im = Image.open(io.BytesIO(get(p["key"]) or b""))
            shape = im.width / im.height
            im.draft("RGB", (960, 960))
            im = im.convert("RGB")
        except (OSError, ValueError):
            return None
        im.thumbnail((960, 960), Image.BICUBIC, reducing_gap=2)
        return im if abs(shape - p["cam"][0] / p["cam"][1]) < 0.02 else None

    def one(path: Path) -> int:
        s, out = pickle.loads(path.read_bytes()), work / "read" / path.name
        if s.get("loose", 99) > 15 or out.exists():
            return 0
        todo = [p for p in s["photos"] if not p["test"]][:photos] + [p for p in s["photos"] if p["test"]]
        with ThreadPoolExecutor(12) as pool:
            ims = list(pool.map(picture, todo))
        rows = []
        for p, im in zip(todo, ims):
            if im is None:
                continue
            with torch.inference_mode():
                print_ = eye(seen(im).contiguous(memory_format=torch.channels_last))[0].numpy()
            q = nets.points(im)
            world = lift(p, q)
            k = np.flatnonzero(np.isfinite(world[:, 0]))[:POINTS]
            rows.append({k: v for k, v in p.items() if k not in ("uv", "xyz")} | dict(print=print_, xy=q["xy"][k] * (640 / q["size"].max()), d=q["d"][k], world=world[k]))
        out.write_bytes(pickle.dumps({**s, "photos": rows}))
        return len(rows)

    (work / "read").mkdir(exist_ok=True)
    rank = {r[0]: n for n, r in enumerate(json.loads((work / "ranked.json").read_text()))}
    todo = sorted((work / "laid").glob("*.pkl"), key=lambda f: rank[int(f.stem)])
    with ThreadPoolExecutor(torch.get_num_threads(), initializer=torch.set_num_threads, initargs=(1,)) as pool:
        for f, n in zip(todo, pool.map(one, todo)):
            if n:
                print(f.stem, n, "photos", flush=True)


def astray(photo: dict, origin: list) -> bool:
    """Whether its photographer says it was taken from the other side of what it shows: bridges and palaces look alike from both, and that also fooled whoever solved them."""
    if not photo.get("gps") or len(photo["world"]) < 20:
        return False
    lat, lon = photo["gps"]
    seen, at = np.median(photo["world"][:, :2], 0), np.array(photo["at"][:2])
    said = np.array([(lon - origin[1]) * math.cos(math.radians(origin[0])), lat - origin[0]]) * EARTH - seen
    far, told = np.linalg.norm(at - seen), np.linalg.norm(said)
    return bool(far > 40 and 0.4 * far < told < 2.5 * far and said @ (at - seen) < -0.5 * far * told)


def shifted(fix: dict, photo: dict) -> dict:
    """A photo of a sight whose walls were laid over the house maps: turned (degrees), scaled and moved with it."""
    c, s = math.cos(math.radians(fix["turn"])), math.sin(math.radians(fix["turn"]))
    turn = np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]])
    put = lambda v: fix["scale"] * np.asarray(v, float) @ turn.T + (fix["x"], -fix["z"], fix["y"])  # noqa: E731
    return photo | dict(at=put(photo["at"]), world=put(photo["world"]), look=turn @ photo["look"], right=turn @ photo["right"])


def write(work: Path, street: Path, out: Path, maps: Path | None = None) -> tuple[int, int]:
    import onnx
    from onnx import numpy_helper
    said = {n: {t.name: numpy_helper.to_array(t) for t in onnx.load(str(street / f"{n}.onnx")).graph.initializer} for n in ("print", "points")}
    squeeze = {n: (q["mean"], q["turn_b"] * q["turn_s"][:, None]) for n, q in said.items()}

    def small(v: np.ndarray, net: str) -> np.ndarray:
        v = (v - squeeze[net][0]) @ squeeze[net][1]
        return v / np.linalg.norm(v, axis=-1, keepdims=True)

    out.mkdir(parents=True, exist_ok=True)
    prints, sights = [], []
    for path in sorted((work / "read").glob("*.pkl"), key=lambda f: int(f.stem)):
        s, blob, whose = pickle.loads(path.read_bytes()), b"", []
        photos = [p for p in s["photos"] if not p["test"] and len(p["xy"]) >= 60 and not astray(p, s["origin"])]
        if len(photos) < 5:
            continue
        fix = json.loads(f.read_text()) if maps and (f := maps / f"{path.stem}.json").exists() else {}
        if fix.get("good"):
            photos, s["loose"] = [shifted(fix, p) for p in photos], max(0.5, fix["two_halves_apart_m"])
        for p in photos:
            n = len(p["xy"])
            xy, looks, where = np.zeros((POINTS, 2), "<u2"), np.zeros((POINTS, 32), "u1"), np.zeros((POINTS, 4), "<u2")
            q = np.round(small(p["d"], "points") * 17.5).clip(-7, 7).astype("i1") & 15
            xy[:n], looks[:n] = np.round(p["xy"] * 64).clip(0, 65535), (q[:, ::2] | q[:, 1::2] << 4).astype("u1")
            way = p["world"] - np.array(p["at"])
            far = np.linalg.norm(way, axis=1)
            where[:n, :3] = np.round((way / far[:, None] + 1) * 32767)
            where[:n, 3] = np.round(np.log(np.clip(far, 0.05, 2e4) / 0.05) / math.log(4e5) * 65535).clip(1, 65535)
            blob += xy.tobytes() + looks.tobytes() + where.tobytes()
            prints.append(np.round(small(p["print"], "print") * 127).astype("i1").tobytes())
            page = urllib.parse.quote("https://commons.wikimedia.org/wiki/File:" + p["key"].split("/pictures/")[-1], safe=":/")
            whose.append([page, MAIL.sub(r"\1", p["author"]), p["license"], *(round(float(v), 2) for v in p["at"]), round(math.degrees(math.atan2(p["look"][0], p["look"][1])) % 360, 1)])
        head = json.dumps(dict(name=s["name"], org=s["origin"], loose=round(s["loose"], 1), photos=whose), ensure_ascii=False, separators=(",", ":")).encode()
        head += b" " * (-len(head) % 4)
        (out / f"{path.stem}.bin").write_bytes(struct.pack("<I", len(head)) + head + blob)
        sights.append([int(path.stem), round(s["origin"][0], 5), round(s["origin"][1], 5), len(photos)])
    (out / "prints.bin").write_bytes(b"".join(prints))
    (out / "sight.json").write_text(json.dumps(dict(print=128, points=POINTS, looks=64, reach=2.5, photos=len(prints), sights=sights), separators=(",", ":")))
    return len(sights), len(prints)


def main() -> None:
    a = argparse.ArgumentParser(prog="python -m locate.sights", description="Exact cameras at much photographed sights, for the page")
    a.add_argument("step", choices=("lay", "read", "write"))
    a.add_argument("work", type=Path)
    a.add_argument("street", type=Path, nargs="?")
    a.add_argument("out", type=Path, nargs="?")
    a.add_argument("--first", type=int, default=1000, help="how many sights to look at")
    a.add_argument("--photos", type=int, default=50, help="photos kept of each")
    a.add_argument("--maps", type=Path, help="folder of NUMBER.json (x, y, z, turn, scale, good): how a sight has to move to lie on the house maps")
    o = a.parse_args()
    o.work.mkdir(parents=True, exist_ok=True)
    if o.step == "lay":
        listed = o.work / "ranked.json"
        if not listed.exists():
            listed.write_text(json.dumps(ranked(), ensure_ascii=False))
        (o.work / "laid").mkdir(exist_ok=True)
        for i, name, groups, _ in json.loads(listed.read_text())[:o.first]:
            to = o.work / "laid" / f"{i}.pkl"
            if not to.exists():
                for group in groups:  # the largest may be the inside, or say nothing of how it lies
                    if "photos" in (s := sight(i, name, group)):
                        break
                to.write_bytes(pickle.dumps(s))
                print(name, s.get("why") or f"{len(s['photos'])} photos, firm to {s['loose']:.1f} m", flush=True)
    elif o.step == "read":
        read(o.work, o.photos)
    else:
        if not (o.street and o.out):
            a.error("write needs STREET and OUT")
        print("{} sights, {} photos".format(*write(o.work, o.street, o.out, o.maps)))


if __name__ == "__main__":
    main()
