"""Search the street photos around several possible places per holiday photo with MegaLoc on an NVIDIA card, and pack the best for LoMa.

  python3 ranked_search.py --list ranked.jsonl.gz --photos photos_ranked.tar --out pairs24.tar

ranked.jsonl.gz has one line per place: {"place": "p501-0", "photos": ["p501.jpg", "p540.jpg"], "refs": [[id, is_panorama, picture address], ...]}.
Each street photo is downloaded once and compared with every photo listed for its place. Panoramas are cut into six views.
Per photo and place the 20 most alike go into the tar, plus whatever else is among the 40 most alike over all places of that photo.
Rerun to resume: finished places are skipped.
"""
import argparse, gzip, io, json, math, pathlib, tarfile, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

parser = argparse.ArgumentParser(formatter_class=argparse.RawDescriptionHelpFormatter, description=__doc__)
parser.add_argument("--list", required=True)
parser.add_argument("--photos", required=True)
parser.add_argument("--out", required=True)
parser.add_argument("--keep", type=int, default=40, help="most alike per photo over all its places")
parser.add_argument("--each", type=int, default=20, help="most alike per photo and place")
parser.add_argument("--limit", type=int, default=10**9, help="street photos per place, for a trial")
parser.add_argument("--only", type=int, default=10**9, help="places, for a trial")
parser.add_argument("--threads", type=int, default=64)
parser.add_argument("--device", default="cuda")
args = parser.parse_args()

work = pathlib.Path(args.out).parent / "ranked"
(work / "views").mkdir(parents=True, exist_ok=True)
model = torch.hub.load("gmberton/MegaLoc", "get_trained_model", trust_repo=True).eval().to(args.device)
mean = torch.tensor([0.485, 0.456, 0.406], device=args.device)[:, None, None]
std = torch.tensor([0.229, 0.224, 0.225], device=args.device)[:, None, None]


def fetch(ref):
    """Download one street photo. Returns None when it can't be read."""
    for _ in range(3):
        try:
            request = urllib.request.Request(ref[2], headers={"User-Agent": "photo-research/1.0"})
            return ref, Image.open(io.BytesIO(urllib.request.urlopen(request, timeout=30).read())).convert("RGB")
        except Exception:
            time.sleep(0.5)
    return ref, None


def view_grid(yaw, wide=85, width=800, height=608):
    """Where each pixel of a flat view lies in a panorama, for grid_sample."""
    focal = width / 2 / math.tan(math.radians(wide / 2))
    x, y = np.meshgrid(np.arange(width) - width / 2 + 0.5, np.arange(height) - height / 2 + 0.5)
    lon = np.arctan2(x, focal) + math.radians(yaw)
    lat = np.arctan2(y, np.hypot(x, focal))
    lon = (lon + math.pi) % (2 * math.pi) - math.pi
    return torch.tensor(np.stack([lon / math.pi, lat / (math.pi / 2)], -1), dtype=torch.float32, device=args.device)


YAWS = range(-180, 180, 60)
GRIDS = torch.stack([view_grid(yaw) for yaw in YAWS])


def tensor(image):
    return torch.from_numpy(np.asarray(image).copy()).to(args.device).permute(2, 0, 1).float() / 255


def views(ref, image):
    """Cut a panorama into six flat views, or pass a flat photo through. Yields (yaw or None, picture tensor)."""
    if ref[1]:
        flat = F.grid_sample(tensor(image)[None].expand(len(GRIDS), -1, -1, -1), GRIDS, align_corners=False)
        yield from zip(YAWS, flat)
    else:
        yield None, tensor(image)


@torch.no_grad()
def describe(pictures):
    small = [F.interpolate(p[None], (322, 322), mode="bicubic", antialias=True)[0].clamp(0, 1) for p in pictures]
    with torch.autocast(args.device, dtype=torch.float16, enabled=args.device == "cuda"):
        return model((torch.stack(small) - mean) / std).float()


with tarfile.open(args.photos) as archive:
    photos = {pathlib.Path(m.name).name: archive.extractfile(m).read() for m in archive if m.isfile()}

for row in [json.loads(line) for line in gzip.open(args.list, "rt")][: args.only]:
    place = row["place"]
    done = work / f"{place}.json"
    if done.exists():
        continue
    start = time.time()
    queries = describe([tensor(Image.open(io.BytesIO(photos[p])).convert("RGB")) for p in row["photos"]])
    best, batch, failed, count = [[] for _ in queries], [], 0, 0

    def flush():
        if not batch:
            return
        likeness = (describe([b[2] for b in batch]) @ queries.T).cpu().numpy()
        for (ref, yaw, picture), scores in zip(batch, likeness):
            for which, score in enumerate(scores.tolist()):
                if len(best[which]) < args.keep or score > best[which][-1][0]:
                    best[which] = sorted(best[which] + [(score, ref[0], yaw, (picture * 255).byte().cpu())], key=lambda b: -b[0])[: args.keep]
        batch.clear()

    refs = row["refs"][: args.limit]
    with ThreadPoolExecutor(args.threads) as pool:
        for at in range(0, len(refs), 512):
            for ref, image in pool.map(fetch, refs[at : at + 512]):
                if image is None:
                    failed += 1
                    continue
                for yaw, picture in views(ref, image):
                    batch.append((ref, yaw, picture))
                    count += 1
                if len(batch) >= 64:
                    flush()
    flush()
    kept = {}
    for photo, found in zip(row["photos"], best):
        kept[photo] = []
        for rank, (score, ref, yaw, picture) in enumerate(found):
            file = f"{photo[:-4]}-at-{place}-w{rank:02d}"
            Image.fromarray(picture.permute(1, 2, 0).numpy()).save(work / "views" / f"{file}.jpg", quality=88)
            kept[photo].append([file, ref, yaw, round(score, 4)])
    done.write_text(json.dumps(kept))
    print(place, count, "views,", failed, "failed, best", [k[0][3] for k in kept.values() if k], round(time.time() - start), "s", flush=True)

ranks = {p.stem: json.loads(p.read_text()) for p in sorted(work.glob("p*.json"))}
# A photo's own places and the places of its control are two separate searches, so the 40 best are counted for each.
search = {}
for place, kept in ranks.items():
    for photo, found in kept.items():
        search.setdefault((photo, place.split("-")[0]), []).append(found)
pairs = []
for (photo, _), places in sorted(search.items()):
    top = {k[0] for k in sorted((k for found in places for k in found), key=lambda k: -k[3])[: args.keep]}
    pairs += [{"id": k[0], "a": photo, "b": f"{k[0]}.jpg"} for found in places for rank, k in enumerate(found) if rank < args.each or k[0] in top]
with tarfile.open(args.out, "w") as archive:
    def add(file, data):
        info = tarfile.TarInfo(file)
        info.size = len(data)
        archive.addfile(info, io.BytesIO(data))
    add("pairs.json", json.dumps(pairs).encode())
    add("ranks.json", json.dumps(ranks).encode())
    for photo in sorted({pair["a"] for pair in pairs}):
        add(photo, photos[photo])
    for pair in pairs:
        add(pair["b"], (work / "views" / pair["b"]).read_bytes())
pathlib.Path(args.out).with_suffix(".ranks.json").write_text(json.dumps(ranks))
print(len(pairs), "pairs written to", args.out)
