"""Compare each photo with every street photo close to one spot, at higher resolution. Fourth kind of job, on an NVIDIA card.

  python3 near_match.py --list near25.jsonl.gz --photos photos_near25.tar --out matches25 --only 1
  python3 near_match.py --list near25.jsonl.gz --photos photos_near25.tar --out matches25

near25.jsonl.gz has one line per search: {"search": "p167-own", "photo": "p167.jpg", "refs": [[id, is_panorama, picture address], ...]}.
Street photos are downloaded here, straight from Mapillary. Panoramas are cut into six flat views from the full file.
Three passes per pair: LoMa at 800 pixels, LoMa at 1280 pixels, RoMa v2 at 800 pixels.
Kept per pair and pass: the matched points that agree with one camera movement (at most 1,000), in one small file per search.
Rerun to resume: finished searches are skipped. At the end everything is in OUT.tar.
"""
import argparse, gzip, io, json, math, pathlib, subprocess, sys, tarfile, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

parser = argparse.ArgumentParser(formatter_class=argparse.RawDescriptionHelpFormatter, description=__doc__)
parser.add_argument("--list", required=True)
parser.add_argument("--photos", required=True)
parser.add_argument("--out", required=True)
parser.add_argument("--only", type=int, default=10**9, help="searches, for a trial")
parser.add_argument("--limit", type=int, default=10**9, help="street photos per search, for a trial")
parser.add_argument("--passes", nargs="+", default=["loma:800", "loma:1280", "romav2:800"])
parser.add_argument("--device", default="cuda")
args = parser.parse_args()

try:
    import vismatch
except ImportError:
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "vismatch==1.6.0"], check=True)
import cv2
import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image
from torchvision.transforms.functional import to_tensor
from vismatch import get_matcher

Image.MAX_IMAGE_PIXELS = None
out = pathlib.Path(args.out)
out.mkdir(parents=True, exist_ok=True)
passes = [(p.split(":")[0], int(p.split(":")[1])) for p in args.passes]
matchers = {name: get_matcher(name, device=args.device) for name in {p[0] for p in passes}}


def fetch(ref):
    """Download one street photo. Returns None when it can't be read."""
    for _ in range(4):
        try:
            request = urllib.request.Request(ref[2], headers={"User-Agent": "photo-research/1.0"})
            image = Image.open(io.BytesIO(urllib.request.urlopen(request, timeout=120).read()))
            image.draft("RGB", (6000, 3000))
            return ref, image.convert("RGB")
        except Exception:
            time.sleep(1)
    return ref, None


def flat(panorama, yaw, wide=85, width=1280, height=960):
    """Cut a flat view out of a panorama, `yaw` degrees right of its middle."""
    focal = width / 2 / math.tan(math.radians(wide / 2))
    x, y = np.meshgrid(np.arange(width) - width / 2 + 0.5, np.arange(height) - height / 2 + 0.5)
    lon = (np.arctan2(x, focal) + math.radians(yaw) + math.pi) % (2 * math.pi) - math.pi
    lat = np.arctan2(y, np.hypot(x, focal))
    grid = torch.tensor(np.stack([lon / math.pi, lat / (math.pi / 2)], -1), dtype=torch.float32, device=args.device)
    picture = to_tensor(panorama).to(args.device)[None]
    cut = F.grid_sample(picture, grid[None], align_corners=False)[0].clamp(0, 1)
    return Image.fromarray((cut * 255).byte().permute(1, 2, 0).cpu().numpy())


def resized(image, longest):
    """Shrink so both sides divide by 16. Never enlarges. Returns the picture with the scale back to the original."""
    scale = min(1, longest / max(image.size))
    size = [max(16, round(side * scale / 16) * 16) for side in image.size]
    return to_tensor(image.resize(size, Image.BICUBIC)).to(args.device), np.array(image.size) / size


def agreeing(first, second):
    """Return which matches fit one camera movement between the two pictures."""
    if len(first) < 8:
        return np.zeros(len(first), bool)
    _, mask = cv2.findFundamentalMat(first, second, cv2.USAC_MAGSAC, 2.0, 0.9999, 5000)
    return np.zeros(len(first), bool) if mask is None else mask.ravel().astype(bool)


with tarfile.open(args.photos) as archive:
    photos = {pathlib.Path(m.name).name: archive.extractfile(m).read() for m in archive if m.isfile()}

for row in [json.loads(line) for line in gzip.open(args.list, "rt")][: args.only]:
    done = out / f"{row['search']}.npz"
    if done.exists():
        continue
    start, keep, info, failed = time.time(), {}, [], []
    photo = Image.open(io.BytesIO(photos[row["photo"]])).convert("RGB")
    with ThreadPoolExecutor(16) as pool:
        for ref, image in pool.map(fetch, row["refs"][: args.limit]):
            if image is None:
                failed.append(ref[0])
                continue
            for yaw in range(-180, 180, 60) if ref[1] else [None]:
                view = image if yaw is None else flat(image, yaw)
                view.thumbnail((1600, 1600), Image.LANCZOS)
                number = len(info)
                info.append([ref[0], yaw, *view.size])
                for name, longest in passes:
                    try:
                        (first, scale_a), (second, scale_b) = resized(photo, longest), resized(view, longest)
                        with torch.inference_mode():
                            result = matchers[name](first, second)
                        points_a = np.asarray(result["matched_kpts0"], np.float64).reshape(-1, 2) * scale_a
                        points_b = np.asarray(result["matched_kpts1"], np.float64).reshape(-1, 2) * scale_b
                        good = np.flatnonzero(agreeing(points_a, points_b))
                        some = good[np.linspace(0, len(good) - 1, min(len(good), 1000)).astype(int)]
                        label = f"{name}{longest}_{number}"
                        keep[label + "_n"] = np.array([len(points_a), len(good)])
                        keep[label + "_a"] = np.uint16(np.clip(points_a[some], 0, 2047) * 32)
                        keep[label + "_b"] = np.uint16(np.clip(points_b[some], 0, 2047) * 32)
                    except Exception as problem:
                        print(row["search"], ref[0], name, longest, "failed:", repr(problem)[:200], flush=True)
    if not info:
        print(row["search"], "has no street photo that could be read, left for a rerun", flush=True)
        continue
    np.savez_compressed(done.with_suffix(".part.npz"), info=json.dumps(info), failed=json.dumps(failed), photo=np.array(photo.size), **keep)
    done.with_suffix(".part.npz").rename(done)
    best = {f"{n}{l}": max([int(keep[f"{n}{l}_{i}_n"][1]) for i in range(len(info)) if f"{n}{l}_{i}_n" in keep], default=0) for n, l in passes}
    print(row["search"], len(info), "views,", len(failed), "not downloaded, best", best, round(time.time() - start), "s", flush=True)

with tarfile.open(f"{args.out}.tar", "w") as archive:
    archive.add(out, out.name)
print("Done. Send back", f"{args.out}.tar", flush=True)
