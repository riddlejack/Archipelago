"""Match photo pairs with several models on an NVIDIA card. Second job, after run_open_models.py.

  python3 compare_matchers.py --pairs pairs.tar --out matches

pairs.tar holds pairs.json and the pictures. For every pair and model this keeps the matched points that
agree with one camera movement (at most 1,000), so the result stays small enough to copy.
Rerun to resume. It installs vismatch 1.6.0 first if needed.
"""
import argparse, json, pathlib, subprocess, sys, tarfile, time

MODELS = ["loma", "romav2", "master"]  # LoMa (MIT), RoMa v2 (MIT, uses DINOv3), MASt3R (non-commercial, private test only)

parser = argparse.ArgumentParser(formatter_class=argparse.RawDescriptionHelpFormatter, description=__doc__)
parser.add_argument("--pairs", required=True)
parser.add_argument("--out", required=True)
parser.add_argument("--models", nargs="+", default=MODELS)
parser.add_argument("--limit", type=int, default=10**9)
parser.add_argument("--device", default="cuda")
args = parser.parse_args()

try:
    import vismatch
except ImportError:
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "vismatch==1.6.0"], check=True)
import cv2
import numpy as np
import torch
from PIL import Image
from torchvision.transforms.functional import to_tensor
from vismatch import get_matcher

out = pathlib.Path(args.out)
out.mkdir(parents=True, exist_ok=True)
data = out.parent / "pairs"
if not (data / "pairs.json").exists():
    with tarfile.open(args.pairs) as archive:
        archive.extractall(data, filter="data")
pairs = json.loads((data / "pairs.json").read_text())[: args.limit]


def load(path, longest):
    """Read a picture and shrink it so both sides divide by 16. Returns it with the scale back to the original."""
    image = Image.open(data / path).convert("RGB")
    scale = longest / max(image.size)
    size = [max(16, round(side * scale / 16) * 16) for side in image.size]
    return to_tensor(image.resize(size, Image.BICUBIC)).to(args.device), np.array(image.size) / size


def agreeing(first, second):
    """Return which matches fit one camera movement between the two pictures."""
    if len(first) < 8:
        return np.zeros(len(first), bool)
    _, mask = cv2.findFundamentalMat(first, second, cv2.USAC_MAGSAC, 2.0, 0.9999, 5000)
    return np.zeros(len(first), bool) if mask is None else mask.ravel().astype(bool)


for name in args.models:
    longest = 512 if name == "master" else 800
    folder = out / name
    folder.mkdir(exist_ok=True)
    todo = [pair for pair in pairs if not (folder / f"{pair['id']}.npz").exists()]
    print(f"{name}: {len(todo)} pairs to do", flush=True)
    if not todo:
        continue
    matcher = get_matcher(name, device=args.device)
    start, failed = time.time(), 0
    for number, pair in enumerate(todo, 1):
        try:
            (first, scale_a), (second, scale_b) = load(pair["a"], longest), load(pair["b"], longest)
            with torch.inference_mode():
                result = matcher(first, second)
            points_a = np.asarray(result["matched_kpts0"], np.float64).reshape(-1, 2) * scale_a
            points_b = np.asarray(result["matched_kpts1"], np.float64).reshape(-1, 2) * scale_b
            good = np.flatnonzero(agreeing(points_a, points_b))
            keep = good[np.linspace(0, len(good) - 1, min(len(good), 1000)).astype(int)]
            # Positions are stored in 1/32 pixel steps.
            np.savez_compressed(folder / f"{pair['id']}.npz", matches=len(points_a), agreeing=len(good),
                                a=np.uint16(np.clip(points_a[keep], 0, 2047) * 32),
                                b=np.uint16(np.clip(points_b[keep], 0, 2047) * 32))
        except Exception as problem:
            failed += 1
            print(pair["id"], "failed:", repr(problem)[:200], flush=True)
            if failed > 20:
                raise SystemExit("Too many failures, stopping.")
        if number % 50 == 0:
            print(f"{name}: {number}/{len(todo)}, {(time.time() - start) / number:.2f} s each", flush=True)
    del matcher
    if args.device == "cuda":
        torch.cuda.empty_cache()
with tarfile.open(out.parent / "matches.tar", "w") as archive:
    archive.add(out, "matches")
print("Done. Send back", out.parent / "matches.tar", flush=True)
