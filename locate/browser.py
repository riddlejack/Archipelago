"""The same search for a web page, where the photo never leaves the browser (viewer/src/street):

    python -m locate.browser OUT FOLDER --index INDEX     the first area, from an index of locate.make
    python -m locate.browser OUT FOLDER --list LIST.json  another one added to it, from a list as locate.make takes it: about a second a photo and core

FOLDER holds the pictures as ID.jpg. OUT gets plain files that any web host can serve, none over 25 MB:

  street.json        the tiles there are and how many photos each holds: one small file that says where there is nothing to look for
  print.onnx         a photo's fingerprint, 128 numbers (EigenPlaces, ResNet-50, MIT), its weights in bytes
  points.onnx        its best 256 points and what each looks like, 64 numbers (ALIKED, BSD-3)
  t/TILE.bin         a record a photo: fingerprint (128 signed bytes), where in the tile (two unsigned shorts, north and east)
  t/TILE.json        whose each is: [page, author, license], and where it was worked out which way it looked, how long its
                     lens is by the long side, and how wide the photo is when the long side is 640
  p/TILE-N.bin       twenty photos' points: for each photo x, y (shorts, a 64th of a pixel on a long side of 640), then the numbers of each, four bits apiece

A tile is a hundredth of a degree. Alike photos lie side by side, so that the closest few need few files. Needs what locate.find needs and `pip install onnx`."""

from __future__ import annotations

import argparse
import hashlib
import heapq
import json
import math
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image

from .index import Index, metres
from .nets import HOME, Nets

PRINT, LOOKS, POINTS, TOGETHER, TILE, REACH = 128, 64, 256, 20, 100, 2.5  # REACH: 1/2.5 is the largest number four bits hold
EIGEN = "https://github.com/gmberton/EigenPlaces/releases/download/v1.0/ResNet50_512_eigenplaces.pth"
SHA = "886a2fbd910e961d02e5c74ccc5e11cc1fe9a049a4fe290b9514878c691ce491"
MEAN, SPREAD = torch.tensor([0.485, 0.456, 0.406])[:, None, None], torch.tensor([0.229, 0.224, 0.225])[:, None, None]


class Print(nn.Module):
    """From a photo (0 to 1) to its fingerprint."""

    def __init__(self):
        import torchvision
        super().__init__()
        r = torchvision.models.resnet50()
        self.backbone, self.p, self.fc = nn.Sequential(*list(r.children())[:-2]), nn.Parameter(torch.ones(1)), nn.Linear(2048, 512)
        self.register_buffer("mean", torch.zeros(512))
        self.register_buffer("turn", torch.eye(512))
        at = HOME / "eigenplaces-r50-512.pth"
        if not at.exists():
            HOME.mkdir(parents=True, exist_ok=True)
            part = at.with_suffix(".part")
            urllib.request.urlretrieve(EIGEN, part)
            if hashlib.file_digest(open(part, "rb"), "sha256").hexdigest() != SHA:
                part.unlink()
                raise RuntimeError(f"{EIGEN} is not the file this was written for")
            part.replace(at)
        s = torch.load(at, map_location="cpu", weights_only=True)
        self.load_state_dict({**self.state_dict(), **{("p" if k.endswith(".p") else "fc." + k.split(".")[-1]) if k.startswith("aggregation") else k: v for k, v in s.items()}})

    def forward(self, x):
        x = F.normalize(self.backbone((x - MEAN) / SPREAD), dim=1).clamp(min=1e-6).pow(self.p).mean((2, 3)).pow(1 / self.p)
        return F.normalize((F.normalize(self.fc(x), dim=1) - self.mean) @ self.turn, dim=1)


def seen(im: Image.Image) -> torch.Tensor:
    """As the page does it: the short side 384, no more than 640 of the long one, about the middle."""
    s = 384 / min(im.size)
    im = im.convert("RGB").resize((round(im.width * s), round(im.height * s)), Image.BICUBIC)
    x, y = max(0, (im.width - 640) // 2), max(0, (im.height - 640) // 2)
    im = im.crop((x, y, x + min(im.width, 640), y + min(im.height, 640)))
    return torch.from_numpy(np.asarray(im).copy()).permute(2, 0, 1).float()[None] / 255


def _bent(x, offset, weight, bias, k: int):
    """torchvision's deform_conv2d out of plainer parts, because browsers don't have it: look where each of the k x k arms was moved to, then weigh."""
    h, w = x.shape[2:]
    b = k // 2
    at_y, at_x = torch.arange(h, dtype=x.dtype)[:, None], torch.arange(w, dtype=x.dtype)[None]
    got = []
    for i in range(k * k):
        py, px = at_y + (i // k - b) + offset[0, 2 * i], at_x + (i % k - b) + offset[0, 2 * i + 1]
        got.append(F.grid_sample(x, torch.stack([px * 2 / (w - 1) - 1, py * 2 / (h - 1) - 1], -1)[None], align_corners=True))
    return F.conv2d(torch.cat(got, 1), weight.permute(0, 2, 3, 1).reshape(weight.shape[0], -1)[:, :, None, None], bias)


class Points(nn.Module):
    """From a photo (0 to 1, sides that 32 divides) to its best points, their scores and looks. ALIKED, told again so that it can be written down."""

    def __init__(self, aliked, mean, turn):
        super().__init__()
        self.m = aliked
        self.register_buffer("mean", torch.as_tensor(mean, dtype=torch.float32))
        self.register_buffer("turn", torch.as_tensor(turn, dtype=torch.float32))
        for c in [q for q in aliked.modules() if type(q).__name__ == "DeformableConv2d"]:
            def one(x, c=c):
                far = max(x.shape[2], x.shape[3]) / 4.0
                return _bent(x, c.offset_conv(x).clamp(-far, far), c.regular_conv.weight, c.regular_conv.bias, c.regular_conv.kernel_size[0])
            c.forward = one

    def forward(self, x):
        m = self.m
        x1 = m.block1(x)
        x2 = m.block2(m.pool2(x1))
        x3 = m.block3(m.pool4(x2))
        x4 = m.block4(m.pool4(x3))
        up = [m.gate(m.conv1(x1)), m.upsample2(m.gate(m.conv2(x2))), m.upsample8(m.gate(m.conv3(x3))), m.upsample32(m.gate(m.conv4(x4)))]
        f = torch.cat(up, 1)
        s = torch.sigmoid(m.score_head(f))
        f = F.normalize(f, dim=1)
        h, w = x.shape[2:]
        # no two points within two pixels of each other
        top = lambda a: F.max_pool2d(a, 5, 1, 2)  # noqa: E731
        keep = (s == top(s)).float()
        for _ in range(2):
            free = 1 - (top(keep) > 0).float()
            rest = s * free
            keep = torch.maximum(keep, (rest == top(rest)).float() * free)
        inner = (s * keep)[0, 0, 2:h - 2, 2:w - 2]
        score, k = torch.topk(inner.reshape(-1), POINTS)
        kx, ky = k % (w - 4) + 2, torch.div(k, w - 4, rounding_mode="floor") + 2
        # a little to the side, where the peak really is
        g = torch.arange(-2, 3)
        gy, gx = g.repeat_interleave(5), g.repeat(5)
        e = ((s.reshape(-1)[(ky[:, None] + gy) * w + kx[:, None] + gx] - s.reshape(-1)[ky * w + kx][:, None]) / 0.1).exp()
        px, py = kx + (e * gx).sum(1) / e.sum(1), ky + (e * gy).sum(1) / e.sum(1)
        # what it looks like: sixteen places around it, chosen by what is there
        d, n, flat = m.desc_head, len(m.desc_head.agg_weights), f[0].reshape(f.shape[1], -1)
        cx, cy = (px.long() - 0.5).long().clamp(0, w - 4), (py.long() - 0.5).long().clamp(0, h - 4)
        o = torch.arange(3)
        patch = flat[:, ((cy[:, None] + o.repeat_interleave(3)) * w + cx[:, None] + o.repeat(3)).reshape(-1)].reshape(-1, POINTS, 3, 3).transpose(0, 1)
        far = max(h, w) / 4.0
        off = d.offset_conv(patch).clamp(-far, far)[:, :, 0, 0].reshape(POINTS, 2, n)
        at = torch.stack([(px[:, None] + off[:, 0]) * 2 / (w - 1) - 1, (py[:, None] + off[:, 1]) * 2 / (h - 1) - 1], -1)
        q = F.selu(d.sf_conv(F.grid_sample(f, at.reshape(1, POINTS * n, 1, 2), align_corners=True)))[0, :, :, 0].reshape(-1, POINTS, n).permute(1, 2, 0)
        look = F.normalize(q.reshape(POINTS, -1) @ d.agg_weights.reshape(-1, d.agg_weights.shape[2]), dim=1)
        return torch.stack([px, py], 1), score, F.normalize((look - self.mean) @ self.turn, dim=1)


def bytes_(path: Path) -> None:
    """The weights of a network in bytes, one scale a filter: a quarter of the size, and unpacked when it is opened."""
    import onnx
    from onnx import helper, numpy_helper
    m = onnx.load(str(path))
    new = []
    for t in list(m.graph.initializer):
        a = numpy_helper.to_array(t)
        if a.dtype != np.float32 or a.size < 2048 or a.ndim < 2:
            continue
        s = np.maximum(np.abs(a.reshape(len(a), -1)).max(1), 1e-12).astype("f4") / 127
        q = np.round(a / s.reshape(-1, *[1] * (a.ndim - 1))).astype("i1")
        m.graph.initializer.remove(t)
        m.graph.initializer.extend([numpy_helper.from_array(q, t.name + "_b"), numpy_helper.from_array(s, t.name + "_s"), numpy_helper.from_array(np.zeros(len(a), "i1"), t.name + "_z")])
        new.append(helper.make_node("DequantizeLinear", [t.name + "_b", t.name + "_s", t.name + "_z"], [t.name], axis=0))
    nodes = new + list(m.graph.node)
    del m.graph.node[:]
    m.graph.node.extend(nodes)
    onnx.checker.check_model(m)
    onnx.save(m, str(path))


def write(net: nn.Module, x: torch.Tensor, path: Path, names: list[str]) -> None:
    torch.onnx.export(net.eval(), (x,), str(path), input_names=["photo"], output_names=names, dynamic_axes={"photo": {2: "h", 3: "w"}}, dynamo=False, opset_version=17)
    bytes_(path)


def side_by_side(prints: np.ndarray) -> np.ndarray:
    """An order in which each is followed by the one most like it that is left."""
    left, out = np.ones(len(prints), bool), [0]
    left[0] = False
    while left.any():
        out.append(int(np.where(left, prints @ prints[out[-1]], -9).argmax()))
        left[out[-1]] = False
    return np.array(out)


def axes(some: np.ndarray, n: int) -> tuple[np.ndarray, np.ndarray]:
    mean = some.mean(0)
    return mean, np.linalg.svd(some - mean, full_matrices=False)[2][:n].T


def tiles(out: Path, photos: list[dict], place: np.ndarray, prints: np.ndarray, xy: np.ndarray, looks: np.ndarray, look: np.ndarray | None = None, wide: list[int] | None = None, tile: int = TILE, together: int = TOGETHER) -> dict:
    """The index as files. `xy` in pixels of a long side of 640, `looks` as long as one; both POINTS a photo."""
    (out / "t").mkdir(parents=True, exist_ok=True)
    (out / "p").mkdir(exist_ok=True)
    at = np.floor(place * tile).astype(int)
    held = {}
    for key in sorted({(int(a), int(b)) for a, b in at}):
        k = np.flatnonzero((at == key).all(1))
        k = k[side_by_side(prints[k])]
        name = f"{key[0]}_{key[1]}"
        held[name] = len(k)
        r = np.zeros(len(k), [("print", "i1", PRINT), ("at", "<u2", 2)])
        r["print"], r["at"] = np.round(prints[k] * 254).clip(-127, 127), np.clip((place[k] * tile - key) * 65536, 0, 65535)
        (out / "t" / f"{name}.bin").write_bytes(r.tobytes())
        (out / "t" / f"{name}.json").write_text(json.dumps([[photos[i].get(q) for q in ("page", "author", "license")] + ([round(float(look[i, 0]), 1), round(float(look[i, 2]), 3), wide[i]] if look is not None and np.isfinite(look[i, 0]) else []) for i in k], ensure_ascii=False, separators=(",", ":")))
        for j in range(0, len(k), together):
            b = b""
            for i in k[j:j + together]:
                q = np.round(looks[i] * 7 * REACH).clip(-7, 7).astype("i1") & 15
                b += np.round(xy[i] * 64).clip(0, 65535).astype("<u2").tobytes() + (q[:, ::2] | q[:, 1::2] << 4).astype("u1").tobytes()
            (out / "p" / f"{name}-{j // together}.bin").write_bytes(b)
    return held


def first(out: Path, index: Index, folder: Path, kept: Path | None, keep: int | None = None) -> dict:
    net, nets = Print().eval(), Nets()
    if kept and kept.exists():
        full = np.load(kept)
    else:
        def one(p: dict) -> np.ndarray:
            with torch.inference_mode():
                return net(seen(Image.open(folder / f"{p['id']}.jpg")))[0].numpy()

        with ThreadPoolExecutor(torch.get_num_threads(), initializer=torch.set_num_threads, initargs=(1,)) as pool:
            full = np.stack(list(pool.map(one, index.photos)))
        if kept:
            np.save(kept, full)
    mean, turn = axes(full[:: max(1, len(full) // 6000)], PRINT)
    prints = (full - mean) @ turn
    prints /= np.linalg.norm(prints, axis=1, keepdims=True)
    net.mean, net.turn = torch.from_numpy(mean), torch.from_numpy(turn)
    look_mean, look_turn = axes(np.concatenate([index.points(i, 512)["d"][::4] for i in range(0, len(index), max(1, len(index) // 300))]), LOOKS)
    xy, looks = np.zeros((len(index), POINTS, 2), "f4"), np.zeros((len(index), POINTS, LOOKS), "f4")
    for i in range(len(index)):
        p = index.points(i, POINTS)
        d = (p["d"] - look_mean) @ look_turn
        xy[i, :len(d)], looks[i, :len(d)] = p["xy"] * (640 / p["size"].max()), d / np.linalg.norm(d, axis=1, keepdims=True)
    place, solved, look = index.place.copy(), index.folder / "space.npz", None
    if solved.exists():  # where a photo was really taken, if that was worked out
        from .space import Space
        s = Space(solved)
        k = np.flatnonzero(s.model >= 0)
        place[k], look = np.stack(s.place(s.at[k, 0].astype(float), s.at[k, 1].astype(float)), 1), s.look
    wide, k = [round(640 * float(w) / max(w, h)) for w, h in index.size.tolist()], np.arange(len(index))
    if keep:
        k = worth_keeping(prints, place, np.array([p["author"] for p in index.photos]), keep)
    held = tiles(out, [index.photos[i] for i in k], place[k], prints[k], xy[k], looks[k], None if look is None else look[k], [wide[i] for i in k])
    write(net, torch.rand(1, 3, 384, 512), out / "print.onnx", ["print"])
    nets.points(Image.new("RGB", (64, 64), "gray"))
    write(Points(nets._points, look_mean, look_turn), torch.rand(1, 3, 480, 640), out / "points.onnx", ["xy", "score", "looks"])
    return dict(tile=TILE, print=PRINT, points=POINTS, looks=LOOKS, together=TOGETHER, reach=REACH, photos=0, tiles=held)


def worth_keeping(prints: np.ndarray, place: np.ndarray, who: np.ndarray, most: int, alike: float = 0.45, near: float = 150.0) -> np.ndarray:
    """The photos that show what other people's photos of the same spot show, chosen so that together they stand for as many as possible. Meals, faces, rooms and
    photos with a wrong place find no such company. In Chicago 4,000 chosen this way of 11,533 did as well as all, and 4,000 at random clearly worse."""
    n = min(30, len(prints) - 1)
    who, found, by = np.asarray(who), np.zeros(len(prints)), [[] for _ in prints]
    for i in range(0, len(prints), 1000):
        s = prints[i:i + 1000] @ prints.T
        s[who[i:i + 1000, None] == who[None]] = -9
        best = np.argpartition(-s, n, 1)[:, :n]
        for a, row in enumerate(best):
            v = s[a, row]
            for j, w in zip(row[(v > alike) & (metres(place[i + a][None], place[row]) < near)], v[(v > alike) & (metres(place[i + a][None], place[row]) < near)]):
                by[j].append((i + a, float(w)))
    out, line = [], [(-sum(w for _, w in b), j) for j, b in enumerate(by) if b]
    heapq.heapify(line)
    while line and len(out) < most:
        _, j = heapq.heappop(line)
        now = -sum(w * 0.4 ** found[i] for i, w in by[j])  # whoever is stood for already counts for less
        if line and now > line[0][0] + 1e-9:
            heapq.heappush(line, (now, j))
            continue
        out.append(j)
        for i, _ in by[j]:
            found[i] += 1
    return np.array(out, int)


def another(out: Path, photos: list[dict], folder: Path, keep: int | None = None) -> dict:
    """With the networks the page uses, unpacked, because they run twice as fast here that way."""
    import onnx
    from onnx import numpy_helper
    said = {n: {t.name: numpy_helper.to_array(t) for t in onnx.load(str(out / f"{n}.onnx")).graph.initializer} for n in ("print", "points")}
    axes_ = {n: (q["mean"].copy(), q["turn_b"] * q["turn_s"][:, None]) for n, q in said.items()}  # how the numbers of the first area were squeezed
    nets, eye = Nets(), Print()
    eye.mean, eye.turn = map(torch.from_numpy, axes_["print"])
    nets.points(Image.new("RGB", (64, 64), "gray"))
    eye, hand = (m.eval().to(memory_format=torch.channels_last) for m in (eye, Points(nets._points, *axes_["points"])))

    def fingerprint(p: dict) -> np.ndarray | None:
        try:
            im = seen(Image.open(folder / f"{p['id']}.jpg")).contiguous(memory_format=torch.channels_last)
        except OSError:
            return None
        with torch.inference_mode(), torch.autocast("cpu", dtype=torch.bfloat16):
            v = eye(im)[0].float().numpy()
        return v / np.linalg.norm(v)

    def points(p: dict) -> tuple[np.ndarray, np.ndarray]:
        im = Image.open(folder / f"{p['id']}.jpg").convert("RGB")
        k = 640 / max(im.size)
        big = torch.from_numpy(np.asarray(im.resize([max(32, round(v * k / 32) * 32) for v in im.size], Image.BICUBIC), "f4").transpose(2, 0, 1)[None] / 255)
        with torch.inference_mode():
            xy, score, looks = hand(big.contiguous(memory_format=torch.channels_last))
        return xy.numpy(), (looks * (score > 0.01)[:, None]).numpy()

    with ThreadPoolExecutor(torch.get_num_threads(), initializer=torch.set_num_threads, initargs=(1,)) as pool:
        prints = list(pool.map(fingerprint, photos))
        photos, prints = [p for p, v in zip(photos, prints) if v is not None], np.stack([v for v in prints if v is not None])
        if keep:
            k = worth_keeping(prints, np.array([[p["lat"], p["lon"]] for p in photos]), np.array([p["author"] for p in photos]), keep)
            print(f"{len(k)} of {len(photos)} kept")
            photos, prints = [photos[i] for i in k], prints[k]
        xy, looks = map(np.stack, zip(*pool.map(points, photos)))
    known, place = json.loads((out / "street.json").read_text()), np.array([[p["lat"], p["lon"]] for p in photos])
    if had := {"{}_{}".format(*k) for k in np.floor(place * known["tile"]).astype(int).tolist()} & set(known["tiles"]):
        raise ValueError(f"these tiles hold photos already: {sorted(had)[:4]}")
    held = tiles(out, photos, place, prints, xy, looks, tile=known["tile"], together=known["together"])
    return {**known, "tiles": {**known["tiles"], **held}}


def main() -> None:
    a = argparse.ArgumentParser(prog="python -m locate.browser", description="An index for a web page that keeps the photo to itself")
    a.add_argument("out", type=Path)
    a.add_argument("folder", type=Path)
    a.add_argument("--index", type=Path)
    a.add_argument("--list", type=Path)
    a.add_argument("--keep", type=int, metavar="N", help="at most so many, the ones that show what other people's photos of the same spot show")
    a.add_argument("--prints", type=Path, help="with --index: fingerprints kept from an earlier run (made here if missing)")
    o = a.parse_args()
    if bool(o.index) == bool(o.list):
        a.error("give --index for the first area, --list for another")
    known = first(o.out, Index(o.index), o.folder, o.prints, o.keep) if o.index else another(o.out, json.loads(o.list.read_text()), o.folder, o.keep)
    known["photos"] = sum(known["tiles"].values())
    (o.out / "street.json").write_text(json.dumps(known, separators=(",", ":")))
    print(f"{known['photos']} photos in {len(known['tiles'])} tiles, {sum(f.stat().st_size for f in o.out.rglob('*') if f.is_file()) / 1e6:.0f} MB")


if __name__ == "__main__":
    main()
