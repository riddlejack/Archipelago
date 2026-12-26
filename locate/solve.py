"""Work out where the photos of an index were taken, from each other: python -m locate.solve INDEX FOLDER

FOLDER holds the pictures as ID.jpg. Photos that look alike are compared, groups that show the same buildings are solved
together (COLMAP's structure from motion), and each group is laid on the map by the places its photos were given: one wrong
place among many does no harm. What comes out is space.npz (see space.py). A group whose photos were all taken from one spot,
or whose places tell nothing, is left out, and so are photos that end up hanging above or below the ground around them.

Eleven thousand photos of central Chicago took about an hour on four cores. Needs pycolmap (pip install pycolmap)."""

from __future__ import annotations

import argparse
import math
import shutil
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import TYPE_CHECKING

import numpy as np

from .index import EARTH, MOST, Index

if TYPE_CHECKING:
    from .nets import Nets

ALIKE, KIN = 0.25, 16  # how alike two photos must be to be compared, and with how many each is
GROUP = 12  # photos, below which a group is not kept


def twins(a: np.ndarray, b: np.ndarray) -> float:
    """How many points of two photos are each other's nearest, and clearly: a millisecond that saves most of the matching."""
    s = a @ b.T
    to = s.argmax(1)
    return float(((s.argmax(0)[to] == np.arange(len(a))) * np.clip(s[np.arange(len(a)), to] - 0.6, 0, None)).sum())


def pairs(index: Index) -> list[tuple[int, int]]:
    out = set()
    for i in range(0, len(index), 1000):
        s = index.prints[i:i + 1000] @ index.prints.T
        s[np.arange(len(s)), np.arange(i, i + len(s))] = -9
        k = min(KIN, s.shape[1] - 1)
        for r, o in enumerate(np.argpartition(-s, k, 1)[:, :k]):
            out |= {(min(i + r, j), max(i + r, j)) for j in o.tolist() if s[r, j] > ALIKE}
    return sorted(out)


def matches(index: Index, nets: Nets, todo: list[tuple[int, int]]) -> dict[tuple[int, int], np.ndarray]:
    def one(p):
        a, b = (index.points(i, MOST) for i in p)
        m = nets.match(a, b) if twins(a["d"], b["d"]) >= 1.5 else ()
        return p, np.asarray(m, "u4")

    import torch  # (here, so that whoever lays photos on a map needs no networks)

    out = {}
    with ThreadPoolExecutor(torch.get_num_threads() if nets.device == "cpu" else 1, initializer=torch.set_num_threads, initargs=(1,)) as pool:
        for n, (p, m) in enumerate(pool.map(one, todo)):
            if len(m) >= 20:
                out[p] = m
            if n % 200 == 0:
                print(f"{n} of {len(todo)} pairs compared, {len(out)} show the same", end="\r", flush=True)
    print()
    return out


def groups(index: Index, found: dict, folder: Path, work: Path) -> list:
    import pycolmap as pc
    db, used = work / "photos.db", sorted({i for p in found for i in p})
    name = {i: f"{index.photos[i]['id']}.jpg" for i in used}
    pc.Database.open(db).close()
    o = pc.ImageReaderOptions()
    o.camera_model = "SIMPLE_RADIAL"
    pc.import_images(db, folder, camera_mode=pc.CameraMode.PER_IMAGE, image_names=list(name.values()), options=o)
    d = pc.Database.open(db)
    ids = {x.name: x.image_id for x in d.read_all_images()}
    for i in used:
        d.write_keypoints(ids[name[i]], index.points(i, MOST)["xy"])
    for (a, b), m in found.items():
        d.write_matches(ids[name[a]], ids[name[b]], m)
    d.close()
    (work / "pairs.txt").write_text("".join(f"{name[a]} {name[b]}\n" for a, b in found))
    pc.verify_matches(db, work / "pairs.txt")
    o = pc.IncrementalPipelineOptions()
    o.min_model_size, o.max_num_models, o.extract_colors = GROUP, 200, False
    o.ba_global_frames_ratio = o.ba_global_points_ratio = 1.3
    o.mapper.abs_pose_min_num_inliers, o.mapper.init_min_num_inliers = 20, 60
    (work / "out").mkdir()
    out = pc.incremental_mapping(db, folder, work / "out", options=o)
    return sorted((g for g in out.values() if g.num_reg_images() >= GROUP), key=lambda g: -g.num_reg_images())


def upward(turns: np.ndarray) -> np.ndarray:
    """Which way is up: square to nearly everybody's horizontal, since most people hold a camera level."""
    x, y, w = turns[:, 0], -turns[:, 1], np.ones(len(turns))
    for _ in range(30):
        u = np.linalg.svd(x * w[:, None], full_matrices=False)[2][2]
        w = 1 / np.maximum(np.abs(x @ u), 0.02) ** 0.5
    return u * np.sign((y @ u).sum())


def _like(z: np.ndarray, t: np.ndarray, w: np.ndarray):
    """Turn, scale and shift (complex numbers) that carry z onto t."""
    a, b = (w * z).sum() / w.sum(), (w * t).sum() / w.sum()
    s = (w * (t - b) * np.conj(z - a)).sum() / (w * abs(z - a) ** 2).sum()
    return s, b - s * a


def lay(flat: np.ndarray, given: np.ndarray, seed: int = 0) -> dict:
    """Lay a group on the map: `flat` and `given` are places as complex numbers. `worth` is how much of the given places it
    explains, by how many of them; `err` metres and `turn` degrees say how firmly it lies."""
    rng, best = np.random.default_rng(seed), (-1.0, (1 + 0j, 0j))
    for i, j in rng.integers(0, len(flat), (4000, 2)):
        if abs(flat[i] - flat[j]) < 1e-6 or abs(given[i] - given[j]) < 30:
            continue
        s = (given[i] - given[j]) / (flat[i] - flat[j])
        k = (1 - np.minimum(abs(s * (flat - flat[i]) + given[i] - given) / 80, 1) ** 2).sum()
        if k > best[0]:
            best = (k, (s, given[i] - s * flat[i]))
    mid = np.median(given.real) + 1j * np.median(given.imag)  # a tight group: all within reach of the middle, so counting is no guide
    near = abs(given - mid) < 4 * np.median(abs(given - mid)) + 30
    out = None
    for s, b in (best[1], _like(flat[near], given[near], np.ones(near.sum()))):
        for soft in np.repeat([60.0, 40.0, 30.0], 30):
            w = 1 / (1 + (abs(s * flat + b - given) / soft) ** 2) ** 2
            s, b = _like(flat, given, w)
        d = abs(s * flat + b - given)
        w = 1 / (1 + (d / 30) ** 2) ** 2
        wide = (w * abs(s * (flat - (w * flat).sum() / w.sum())) ** 2).sum() / w.sum()
        off = (w * d**2).sum() / w.sum()
        r = dict(s=s, b=b, told=wide / (wide + off), worth=wide / (wide + off) * w.mean(), err=math.sqrt(off / w.sum()), turn=math.degrees(math.sqrt(off / w.sum() / max(wide, 1e-9))))
        out = r if out is None or r["worth"] > out["worth"] else out
    return out


def space(index: Index, solved: list, path: Path) -> int:
    from scipy.spatial import cKDTree
    n, row = len(index), {f"{p['id']}.jpg": i for i, p in enumerate(index.photos)}
    origin = np.median(index.place, 0)
    given = ((index.place[:, 1] - origin[1]) * math.cos(math.radians(origin[0])) + 1j * (index.place[:, 0] - origin[0])) * EARTH
    of, at, model, look = np.full((n, index.most), -1, "i4"), np.full((n, 3), np.nan), np.full(n, -1, "i2"), np.full((n, 3), np.nan)
    xyz, group, tie = [], [], []
    for g in solved:
        im = [x for x in g.images.values() if x.has_pose and x.name in row]
        i = np.array([row[x.name] for x in im])
        up = upward(np.stack([x.cam_from_world().rotation.matrix() for x in im]))
        e = np.cross([0, 0, 1.0] if abs(up[2]) < 0.9 else [1.0, 0, 0], up)
        e /= np.linalg.norm(e)
        axes = np.stack([e, np.cross(up, e), up])
        c = np.stack([x.projection_center() for x in im]) @ axes.T
        flat = c[:, 0] + 1j * c[:, 1]
        f = lay(flat, given[i])
        luck = max(lay(flat, np.random.default_rng(k).permutation(given[i]), k)["worth"] for k in range(5))
        good = f["told"] > 0.6 and f["worth"] > 1.5 * luck and f["turn"] < 4
        print(f"{len(i)} photos, tied to {f['err']:.1f} m and {f['turn']:.1f} degrees" if good else f"{len(i)} photos left out: their places don't say how they lie")
        if not good:
            continue
        s, b, floor = f["s"], f["b"], np.percentile(c[:, 2], 25) * abs(f["s"]) - 1.6
        ids = sorted(g.points3D)
        p = np.stack([g.points3D[k].xyz for k in ids]) @ axes.T
        z = s * (p[:, 0] + 1j * p[:, 1]) + b
        num = dict(zip(ids, range(sum(map(len, xyz)), sum(map(len, xyz)) + len(ids))))
        xyz.append(np.stack([z.real, z.imag, p[:, 2] * abs(s) - floor], 1))
        group += [len(tie)] * len(ids)
        for j, x, w, h in zip(i, im, s * flat + b, c[:, 2] * abs(s) - floor):
            if model[j] < 0:
                model[j], at[j] = len(tie), (w.real, w.imag, h)
                d, cam = axes @ x.cam_from_world().rotation.matrix()[2], g.cameras[x.camera_id]
                d2 = s * (d[0] + 1j * d[1])
                look[j] = math.degrees(math.atan2(d2.real, d2.imag)) % 360, math.degrees(math.asin(np.clip(d[2], -1, 1))), cam.params[0] / max(cam.width, cam.height)
                for k, q in enumerate(x.points2D):
                    if q.has_point3D():
                        of[j, k] = num[q.point3D_id]
        tie.append(f["err"])
    if not tie:
        return 0
    for g in range(len(tie)):  # where a group bends, its photos hang above or below the ones around the middle
        k = np.flatnonzero(model == g)
        mid = np.median(at[k, 2])
        by = cKDTree(at[k, :2]).query(at[k, :2], k=min(15, len(k)))[1]
        k = k[(abs(np.median(at[k, 2][by], 1) - mid) > 11) | (abs(at[k, 2] - mid) > 11.5)]
        of[k], at[k], model[k], look[k] = -1, np.nan, -1, np.nan
    np.savez_compressed(path, xyz=np.concatenate(xyz).astype("f4"), group=np.array(group, "i2"), of=of, at=at.astype("f4"), model=model, look=look.astype("f4"), origin=origin, tie=np.array(tie))
    return int((model >= 0).sum())


def main() -> None:
    from .nets import Nets

    a = argparse.ArgumentParser(prog="python -m locate.solve", description="Work out where the photos of an index were taken")
    a.add_argument("index", type=Path)
    a.add_argument("folder", type=Path)
    o = a.parse_args()
    index = Index(o.index)
    found = matches(index, Nets(), pairs(index))
    work = Path(tempfile.mkdtemp(prefix="locate-"))
    try:
        n = space(index, groups(index, found, o.folder, work), o.index / "space.npz")
    finally:
        shutil.rmtree(work, ignore_errors=True)
    print(f"{n} of {len(index)} photos placed" if n else "no group could be laid on the map")


if __name__ == "__main__":
    main()
