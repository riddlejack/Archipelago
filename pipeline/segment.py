"""Composition segmentation (T16): per-photo pixel fractions from one semantic segmentation model.

The model is BEiT-large fine-tuned on ADE20K (the 150-class scene-parsing
benchmark) at 640 x 640: `microsoft/beit-large-finetuned-ade-640-640` on the
Hugging Face Hub, pinned to revision a38fe98, Apache-2.0, published by
Microsoft (Bao, Dong and Wei, "BEiT: BERT Pre-Training of Image Transformers",
2021). It runs locally on the CPU in float32. The weights are downloaded once
over plain HTTPS from the pinned revision (no account, token or Hub client),
checked against their sha256, and loaded from safetensors only.

Two halves, so the pipeline itself never needs torch:

- The model run, in the stage's own venv (pipeline/segment_model/segment.sh):
      segment.sh fetch            download and check the pinned files (network)
      segment.sh run              segment the analysed set; write composition.json
      segment.sh verify           re-run the model and compare with composition.json; writes nothing
      segment.sh overlay --out D  side-by-side photo and label map per photo, for the sample check
  Inference follows the BEiT ADE20K evaluation protocol: resize so the short side
  is 640 (long side at most 2560, bicubic), normalise with mean 0.5 and std 0.5,
  slide 640 x 640 windows with stride 426, average the logits, take the argmax.
  Fractions are counted over every pixel of that resized label map.

- The enrich stage, enrich(doc, ctx), run by build.py after `journey` and before
  `stats`. It reads the committed pipeline/segment_model/composition.json and
  gives each photo in the analysed set (stats.analysed: the photos the site
  shows) a `composition` when its file bytes (sha256) have a result. A photo in
  the set without a result is named on stdout and left without one; the
  analytics count it as not segmented. It never runs the model.

composition on a photo:
  model        repo@revision
  sky water mountain vegetation building road sand person other
               fractions of the photo's pixels, summing to 1 (GROUPS below)
  unavailable  ["snow"]: ADE20K's 150 classes have no snow, so snow is labelled
               as whatever it most resembles and is never reported as a number
  classes      the model's own labels with at least 0.1 percent of the pixels
  linear_rgb   per group, the mean colour of its pixels in linear-light sRGB (0..1),
               from the same resized image; the site tints each group with it
  computed     "model"
  check        the by-eye sample check of this file's label map, when there is one
               (pipeline/segment_model/sample-check.json: verdict right, partly-wrong
               or wrong, a note naming the misread regions, who checked, whether that
               was an AI model or Jack, and when)

Claim boundary: the labels describe pixels as this model sorts them into ADE20K
classes. They say nothing about what a photograph is of or what Jack meant by it.
"""

import argparse
import hashlib
import json
import os
import sys
import urllib.request
from pathlib import Path

from . import paths
from .stats import CHECK_VERDICTS as VERDICTS, analysed

SEG_DIR = Path(os.environ.get("PHOTO_SEGMENT_DIR", str(paths.PIPELINE_DIR / "segment_model")))
RESULTS_NAME = "composition.json"

MODEL = {
    "repo": "microsoft/beit-large-finetuned-ade-640-640",
    "revision": "a38fe98baf3d5a6f69fa1a07a62b698780e5dcb1",
    "licence": "Apache-2.0",
    "publisher": "Microsoft",
    "paper": "Bao, Dong and Wei, BEiT: BERT Pre-Training of Image Transformers, arXiv:2106.08254 (2021)",
    "code": "https://github.com/microsoft/unilm/tree/master/beit",
    "training_data": "ImageNet-21k (self-supervised), ImageNet-1k, then ADE20K SceneParsing (150 classes) at 640 x 640",
    "url": "https://huggingface.co/microsoft/beit-large-finetuned-ade-640-640",
}
FILES = {
    "config.json": (6969, "571891bb54d2fc78c519d06cf426d6041ca274e51257f7edc87eaa5b5313ba79"),
    "preprocessor_config.json": (276, "b96d45f026df0566e5d27b68c71c2b93102cc06bdd332048c377025d71592fc4"),
    "README.md": (5397, "bd1fac542d8a8c56eccf06ecfdceeb5c656a8795dcc60ee02446649c6551c703"),
    "model.safetensors": (2257394552, "49a9dfc6b9d1ee8880886869a6637fe9558fce030e272ecc1cc6b28c408e00be"),
}
URL = "https://huggingface.co/{repo}/resolve/{revision}/{name}"
USER_AGENT = "photography-site-build/0.1 (segment stage; build-time fetch of open model weights)"

INFERENCE = {
    "resize": "short side 640, long side at most 2560, bicubic",
    "normalise": "mean 0.5, std 0.5 per channel",
    "mode": "slide",
    "crop": 640,
    "stride": 426,
    "device": "cpu",
    "dtype": "float32",
    "fractions": "pixel counts of the argmax label map at the resized size",
}
SHORT, LONG, CROP, STRIDE = 640, 2560, 640, 426
MIN_CLASS = 0.001  # classes below this share are summed into the groups but not listed

# ADE20K class -> composition group. Every class not listed is "other".
# Strict by definition: a group holds only classes that are that thing.
GROUPS = {
    "sky": ("sky",),
    "water": ("water", "sea", "river", "lake", "waterfall", "swimming pool"),
    "mountain": ("mountain", "hill"),
    "vegetation": ("tree", "grass", "plant", "flower", "palm"),
    "building": ("building", "house", "skyscraper", "tower", "hovel"),
    "road": ("road", "sidewalk", "path", "dirt track"),
    "sand": ("sand",),
    "person": ("person",),
}
UNAVAILABLE = ("snow",)
GROUP_ORDER = tuple(GROUPS) + ("other",)
SUM_TOLERANCE = 1e-4
VERIFY_TOLERANCE = 0.005  # largest per-class difference `verify` accepts between two runs


class SegmentError(Exception):
    pass


# --- files ---------------------------------------------------------------------------------


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def weights_dir(arg=None) -> Path:
    return Path(arg or os.environ.get("PHOTO_SEGMENT_WEIGHTS") or (SEG_DIR / "weights")).expanduser().resolve()


def check_weights(wdir: Path) -> list:
    problems = []
    for name, (size, sha) in FILES.items():
        p = wdir / name
        if not p.is_file():
            problems.append(f"{p} missing (run segment.sh fetch)")
        elif p.stat().st_size != size:
            problems.append(f"{p} is {p.stat().st_size} bytes, expected {size}")
        elif sha256_file(p) != sha:
            problems.append(f"{p} sha256 differs from the pinned {sha}")
    return problems


def fetch(wdir: Path) -> int:
    wdir.mkdir(parents=True, exist_ok=True)
    for name, (size, sha) in FILES.items():
        dest = wdir / name
        if dest.is_file() and dest.stat().st_size == size and sha256_file(dest) == sha:
            print(f"fetch: {name} present, sha256 ok")
            continue
        url = URL.format(name=name, **MODEL)
        tmp = dest.with_name(dest.name + ".part")
        print(f"fetch: {url}")
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        h = hashlib.sha256()
        n = 0
        with urllib.request.urlopen(req, timeout=120) as r, open(tmp, "wb") as f:
            for chunk in iter(lambda: r.read(1 << 20), b""):
                f.write(chunk)
                h.update(chunk)
                n += len(chunk)
        if n != size or h.hexdigest() != sha:
            tmp.unlink()
            print(f"error: {name}: got {n} bytes, sha256 {h.hexdigest()}; pinned {size} bytes, {sha}", file=sys.stderr)
            return 1
        os.replace(tmp, dest)
        print(f"fetch: {name} {n} bytes, sha256 ok")
    return 0


# --- the model run (torch only here) -------------------------------------------------------


def load_labels(wdir: Path) -> list:
    cfg = json.loads((wdir / "config.json").read_text(encoding="utf-8"))
    id2 = cfg["id2label"]
    return [id2[str(i)].strip() for i in range(len(id2))]


def load_model(wdir: Path):
    problems = check_weights(wdir)
    if problems:
        raise SegmentError("; ".join(problems))
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    import torch
    from transformers import BeitForSemanticSegmentation

    model = BeitForSemanticSegmentation.from_pretrained(str(wdir), local_files_only=True, use_safetensors=True)
    model.eval()
    return torch, model


def label_map(img, torch, model):
    """Argmax ADE20K label map (numpy uint8, H x W at the resized size), the number of windows, and the resized image."""
    import numpy as np
    from PIL import Image
    import torch.nn.functional as F

    w, h = img.size
    scale = min(LONG / max(w, h), SHORT / min(w, h))
    nw, nh = int(w * scale + 0.5), int(h * scale + 0.5)
    im = img.resize((nw, nh), Image.BICUBIC)
    x = torch.from_numpy((np.asarray(im, dtype=np.float32) / 255.0 - 0.5) / 0.5).permute(2, 0, 1).contiguous()
    n_cls = model.config.num_labels
    acc = torch.zeros((n_cls, nh, nw), dtype=torch.float32)
    cnt = torch.zeros((1, nh, nw), dtype=torch.float32)
    rows = max(nh - CROP + STRIDE - 1, 0) // STRIDE + 1
    cols = max(nw - CROP + STRIDE - 1, 0) // STRIDE + 1
    windows = 0
    with torch.inference_mode():
        for r in range(rows):
            for c in range(cols):
                y1, x1 = r * STRIDE, c * STRIDE
                y2, x2 = min(y1 + CROP, nh), min(x1 + CROP, nw)
                y1, x1 = max(y2 - CROP, 0), max(x2 - CROP, 0)
                crop = x[:, y1:y2, x1:x2].unsqueeze(0)
                logits = model(pixel_values=crop).logits
                logits = F.interpolate(logits, size=(y2 - y1, x2 - x1), mode="bilinear", align_corners=False)
                acc[:, y1:y2, x1:x2] += logits[0]
                cnt[:, y1:y2, x1:x2] += 1
                windows += 1
    lab = (acc / cnt).argmax(0).to(torch.uint8).numpy()
    return lab, windows, im


def fractions(lab, labels) -> dict:
    import numpy as np

    counts = np.bincount(lab.ravel(), minlength=len(labels))
    total = int(counts.sum())
    return {labels[i]: int(c) / total for i, c in enumerate(counts) if c}


def srgb_to_linear(x):
    return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4


def class_colours(im, lab, labels) -> dict:
    """Mean colour of each class's pixels, in linear-light sRGB (0..1), from the resized image."""
    import numpy as np

    a = np.asarray(im, dtype=np.float64) / 255.0
    lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4).reshape(-1, 3)
    flat = lab.ravel()
    counts = np.bincount(flat, minlength=len(labels))
    out = {}
    for ch in range(3):
        sums = np.bincount(flat, weights=lin[:, ch], minlength=len(labels))
        for i in np.nonzero(counts)[0]:
            out.setdefault(labels[i], []).append(round(float(sums[i] / counts[i]), 6))
    return out


def _content_photos(content: Path) -> list:
    doc = json.loads(content.read_text(encoding="utf-8"))
    return analysed(doc["photos"])


def _load_source(p: dict, archive: Path):
    from .renditions import load_srgb

    from .paths import source_path

    src = source_path(archive, p["file"])
    if not src.is_file():
        raise SegmentError(f"{p['id']}: source not found in the archive: {p['file']}")
    got = sha256_file(src)
    if got != p.get("sha256"):
        raise SegmentError(f"{p['id']}: archive file sha256 {got} differs from content.json's {p.get('sha256')}; re-run pipeline/run.sh first")
    return load_srgb(src)


def _environment(torch):
    import platform

    import numpy
    import transformers

    return {"python": platform.python_version(), "torch": torch.__version__,
            "transformers": transformers.__version__, "numpy": numpy.__version__,
            "threads": torch.get_num_threads(), "machine": platform.machine()}


def _record(labels, env, photos_block) -> dict:
    return {
        "_about": ("Per-photo ADE20K pixel fractions from pipeline/segment.py (T16), keyed by the source "
                   "file's sha256. Model-computed: the labels describe pixels as the model classes them, "
                   "not what a photograph is of or what Jack meant. Written by `segment.sh run`; never edit by hand."),
        "model": {**MODEL, "files": {k: {"bytes": v[0], "sha256": v[1]} for k, v in FILES.items()}},
        "inference": INFERENCE,
        "environment": env,
        "labels": labels,
        "groups": {g: list(v) for g, v in GROUPS.items()},
        "unavailable": list(UNAVAILABLE),
        "photos": photos_block,
    }


def run(content: Path, archive: Path, wdir: Path, out_dir: Path, labels_dir: Path, force: bool) -> int:
    import numpy as np
    from PIL import Image

    photos = _content_photos(content)
    torch, model = load_model(wdir)
    labels = load_labels(wdir)
    res_path = out_dir / RESULTS_NAME
    prior = json.loads(res_path.read_text(encoding="utf-8")) if res_path.is_file() else None
    same_model = prior is not None and prior.get("model", {}).get("revision") == MODEL["revision"] \
        and prior.get("inference") == INFERENCE and prior.get("labels") == labels
    block = dict(prior["photos"]) if same_model else {}
    labels_dir.mkdir(parents=True, exist_ok=True)
    done = 0
    for p in photos:
        key = p["sha256"]
        if key in block and not force:
            print(f"segment: {p['id']}: result present for this file; skipped")
            continue
        img = _load_source(p, archive)
        lab, windows, small = label_map(img, torch, model)
        fr = fractions(lab, labels)
        colours = class_colours(small, lab, labels)
        Image.fromarray(lab, mode="L").save(labels_dir / f"{key}.png")
        block[key] = {
            "id": p["id"],
            "source_px": [img.size[0], img.size[1]],
            "label_px": [int(lab.shape[1]), int(lab.shape[0])],
            "windows": windows,
            "fractions": {k: round(v, 6) for k, v in sorted(fr.items(), key=lambda kv: -kv[1])},
            "linear_rgb": {k: colours[k] for k, _ in sorted(fr.items(), key=lambda kv: -kv[1])},
        }
        done += 1
        top = ", ".join(f"{k} {v:.1%}" for k, v in list(block[key]["fractions"].items())[:4])
        print(f"segment: {p['id']}: {windows} window(s) over {lab.shape[1]}x{lab.shape[0]}: {top}")
    keep = {p["sha256"] for p in photos}
    dropped = sorted(k for k in block if k not in keep)
    for k in dropped:
        print(f"segment: result for {block[k]['id']} ({k[:12]}) kept; that file is not in the analysed set now")
    env = _environment(torch) if (done or not same_model) else prior.get("environment")
    rec = _record(labels, env, dict(sorted(block.items())))
    text = json.dumps(rec, indent=2, ensure_ascii=False) + "\n"
    if res_path.is_file() and res_path.read_text(encoding="utf-8") == text:
        print(f"segment: {res_path} unchanged")
    else:
        out_dir.mkdir(parents=True, exist_ok=True)
        tmp = res_path.with_name(res_path.name + ".tmp")
        tmp.write_text(text, encoding="utf-8")
        os.replace(tmp, res_path)
        print(f"segment: wrote {res_path} ({done} photo(s) segmented this run, {len(block)} result(s))")
    return 0


def verify(content: Path, archive: Path, wdir: Path, out_dir: Path, ids=()) -> int:
    """Re-run the model over the analysed set (or the given ids in it) and compare with the committed results; write nothing."""
    photos = _content_photos(content)
    if ids:
        unknown = sorted(set(ids) - {p["id"] for p in photos})
        if unknown:
            print(f"error: not in the analysed set: {', '.join(unknown)}", file=sys.stderr)
            return 1
        photos = [p for p in photos if p["id"] in ids]
    rec = json.loads((out_dir / RESULTS_NAME).read_text(encoding="utf-8"))
    torch, model = load_model(wdir)
    labels = load_labels(wdir)
    if rec.get("labels") != labels:
        print("error: the committed labels differ from the model's config", file=sys.stderr)
        return 1
    worst, bad = 0.0, []
    for p in photos:
        prev = rec["photos"].get(p["sha256"])
        if prev is None:
            print(f"verify: {p['id']}: no committed result for this file")
            bad.append(p["id"])
            continue
        lab, _, _ = label_map(_load_source(p, archive), torch, model)
        fr = fractions(lab, labels)
        keys = set(fr) | set(prev["fractions"])
        diff = max(abs(fr.get(k, 0.0) - prev["fractions"].get(k, 0.0)) for k in keys)
        worst = max(worst, diff)
        ok = diff <= VERIFY_TOLERANCE
        if not ok:
            bad.append(p["id"])
        print(f"verify: {p['id']}: largest class difference {diff:.6f} {'ok' if ok else 'FAIL'}")
    print(f"verify: {len(photos)} photo(s), worst {worst:.6f}, tolerance {VERIFY_TOLERANCE}; "
          f"{'PASS' if not bad else 'FAIL ' + ', '.join(bad)}")
    return 0 if not bad else 1


# Twelve well-separated colours for the overlay, assigned by each class's rank in that
# photo; classes below the twelfth share one grey.
OVERLAY_COLOURS = [(230, 25, 75), (60, 180, 75), (255, 225, 25), (0, 130, 200), (245, 130, 48),
                   (145, 30, 180), (70, 240, 240), (240, 50, 230), (210, 245, 60), (250, 190, 212),
                   (0, 128, 128), (170, 110, 40)]
OVERLAY_REST = (128, 128, 128)


def overlay(content: Path, out: Path, out_dir: Path, labels_dir: Path, renditions_dir: Path, ids) -> int:
    """For the sample check: the 960 px rendition beside its label map, with a legend."""
    import numpy as np
    from PIL import Image, ImageDraw

    rec = json.loads((out_dir / RESULTS_NAME).read_text(encoding="utf-8"))
    labels = rec["labels"]
    out.mkdir(parents=True, exist_ok=True)
    for p in _content_photos(content):
        if ids and p["id"] not in ids:
            continue
        r = rec["photos"].get(p["sha256"])
        lp = labels_dir / f"{p['sha256']}.png"
        if r is None or not lp.is_file():
            print(f"overlay: {p['id']}: no result or label map; run segment.sh run")
            continue
        photo = Image.open(renditions_dir / p["id"] / "960.webp").convert("RGB")
        lab = np.asarray(Image.open(lp))
        ranked = list(r["fractions"].items())
        pal = np.array([OVERLAY_REST] * len(labels), dtype=np.uint8)
        for rank, (name, _) in enumerate(ranked[: len(OVERLAY_COLOURS)]):
            pal[labels.index(name)] = OVERLAY_COLOURS[rank]
        col = Image.fromarray(pal[lab]).resize(photo.size, Image.NEAREST)
        blend = Image.blend(photo, col, 0.6)
        shown = ranked[: len(OVERLAY_COLOURS)]
        legend_h = 18 * (len(shown) + (1 if len(ranked) > len(shown) else 0)) + 10
        sheet = Image.new("RGB", (photo.width * 2 + 10, photo.height + legend_h), (20, 20, 20))
        sheet.paste(photo, (0, 0))
        sheet.paste(blend, (photo.width + 10, 0))
        d = ImageDraw.Draw(sheet)
        for i, (name, v) in enumerate(shown):
            y = photo.height + 6 + 18 * i
            d.rectangle([8, y + 2, 20, y + 14], fill=OVERLAY_COLOURS[i])
            d.text((28, y), f"{name}  {v:.1%}", fill=(235, 235, 235))
        if len(ranked) > len(shown):
            y = photo.height + 6 + 18 * len(shown)
            rest = sum(v for _, v in ranked[len(shown):])
            d.rectangle([8, y + 2, 20, y + 14], fill=OVERLAY_REST)
            d.text((28, y), f"{len(ranked) - len(shown)} more classes  {rest:.1%}", fill=(235, 235, 235))
        dest = out / f"{p['id']}.png"
        sheet.save(dest)
        print(f"overlay: {dest}")
    return 0


# --- the enrich stage (no torch) -----------------------------------------------------------


def group(fr: dict) -> dict:
    out, used = {}, 0.0
    for g, members in GROUPS.items():
        v = sum(fr.get(m, 0.0) for m in members)
        out[g] = round(v, 6)
        used += v
    out["other"] = round(max(0.0, 1.0 - used), 6)
    return out


def group_colours(fr: dict, lin: dict) -> dict:
    """Pixel-weighted mean linear-light colour of each group's classes; absent for an empty group."""
    grouped = {c for v in GROUPS.values() for c in v}
    members = dict(GROUPS)
    members["other"] = tuple(c for c in fr if c not in grouped)
    out = {}
    for g, cls in members.items():
        w = sum(fr.get(c, 0.0) for c in cls if c in lin)
        if w <= 0:
            continue
        out[g] = [round(sum(fr[c] * lin[c][k] for c in cls if c in lin and c in fr) / w, 6) for k in range(3)]
    return out


def load_results(out_dir: Path) -> dict:
    path = out_dir / RESULTS_NAME
    if not path.is_file():
        raise SegmentError(f"{path} missing: it is committed; restore it with git or run segment.sh run")
    rec = json.loads(path.read_text(encoding="utf-8"))
    problems = []
    m = rec.get("model", {})
    if m.get("repo") != MODEL["repo"] or m.get("revision") != MODEL["revision"]:
        problems.append(f"{path}: model {m.get('repo')}@{m.get('revision')} is not the pinned {MODEL['repo']}@{MODEL['revision']}")
    if (m.get("files", {}).get("model.safetensors") or {}).get("sha256") != FILES["model.safetensors"][1]:
        problems.append(f"{path}: weights sha256 is not the pinned one")
    labels = rec.get("labels")
    if not isinstance(labels, list) or len(labels) != 150 or len(set(labels)) != 150:
        problems.append(f"{path}: expected the 150 distinct ADE20K labels")
        labels = []
    grouped = {c for v in GROUPS.values() for c in v}
    missing = sorted(grouped - set(labels))
    if labels and missing:
        problems.append(f"{path}: grouped classes not among the model's labels: {missing}")
    if rec.get("groups") != {g: list(v) for g, v in GROUPS.items()}:
        problems.append(f"{path}: groups differ from segment.GROUPS; re-run segment.sh run")
    for sha, r in (rec.get("photos") or {}).items():
        fr = r.get("fractions")
        if not isinstance(fr, dict) or not fr:
            problems.append(f"{path}: {sha[:12]}: no fractions")
            continue
        unknown = sorted(set(fr) - set(labels))
        if unknown:
            problems.append(f"{path}: {r.get('id')}: labels not in the model: {unknown}")
        if any(not isinstance(v, (int, float)) or v < 0 or v > 1 for v in fr.values()):
            problems.append(f"{path}: {r.get('id')}: a fraction outside 0..1")
        elif abs(sum(fr.values()) - 1.0) > SUM_TOLERANCE:
            problems.append(f"{path}: {r.get('id')}: fractions sum to {sum(fr.values()):.6f}, not 1")
        lin = r.get("linear_rgb")
        if not isinstance(lin, dict) or set(lin) != set(fr) or any(
                not isinstance(v, list) or len(v) != 3 or any(not isinstance(x, (int, float)) or x < 0 or x > 1 for x in v)
                for v in lin.values()):
            problems.append(f"{path}: {r.get('id')}: linear_rgb must give three 0..1 values for every class in fractions")
    if problems:
        raise SegmentError("; ".join(problems))
    return rec


CHECK_NAME = "sample-check.json"
CHECKERS = ("ai", "jack")  # who looked: an AI model (named in checked_by) or Jack


def load_check(out_dir: Path) -> dict:
    """The by-eye sample check, keyed by file sha256. Absent file: nothing checked."""
    path = out_dir / CHECK_NAME
    if not path.is_file():
        return {}
    rec = json.loads(path.read_text(encoding="utf-8"))
    problems = []
    if rec.get("model_revision") != MODEL["revision"]:
        problems.append(f"{path}: checked against model revision {rec.get('model_revision')}, "
                        f"not the pinned {MODEL['revision']}; check the new run again")
    for key in ("checked_by", "checked_on"):
        if not isinstance(rec.get(key), str) or not rec[key].strip():
            problems.append(f"{path}: {key} missing")
    if rec.get("checker") not in CHECKERS:
        problems.append(f"{path}: checker {rec.get('checker')!r} is not one of {CHECKERS}")
    for sha, c in (rec.get("photos") or {}).items():
        if c.get("verdict") not in VERDICTS:
            problems.append(f"{path}: {c.get('id')}: verdict {c.get('verdict')!r} is not one of {VERDICTS}")
        if not isinstance(c.get("note"), str) or not c["note"].strip():
            problems.append(f"{path}: {c.get('id')}: note missing")
    if problems:
        raise SegmentError("; ".join(problems))
    return rec


def composition_for(r: dict, check=None, check_rec=None) -> dict:
    fr = r["fractions"]
    comp = {"model": f"{MODEL['repo']}@{MODEL['revision'][:7]}"}
    comp.update(group(fr))
    comp["unavailable"] = list(UNAVAILABLE)
    comp["classes"] = {k: v for k, v in fr.items() if v >= MIN_CLASS}
    comp["linear_rgb"] = group_colours(fr, r["linear_rgb"])
    comp["computed"] = "model"
    if check is not None:
        # a photo checked later than the rest carries its own date (and checker's name); else the file's
        comp["check"] = {"verdict": check["verdict"], "note": check["note"],
                         "checked_by": check.get("checked_by") or check_rec["checked_by"],
                         "checker": check_rec["checker"], "checked_on": check.get("checked_on") or check_rec["checked_on"]}
    return comp


def enrich(doc: dict, ctx: dict) -> list:
    try:
        rec = load_results(SEG_DIR)
        check_rec = load_check(SEG_DIR)
    except (SegmentError, json.JSONDecodeError) as e:
        return [str(e)]
    photos = rec["photos"]
    checks = check_rec.get("photos", {}) if check_rec else {}
    given, missing, unchecked = 0, [], []
    for p in analysed(doc["photos"]):
        r = photos.get(p.get("sha256"))
        if r is None:
            missing.append(p["id"])
            continue
        c = checks.get(p["sha256"])
        if c is None:
            unchecked.append(p["id"])
        p["composition"] = composition_for(r, c, check_rec)
        given += 1
    for pid in missing:
        print(f"segment: not segmented: {pid} (no result for its file in {SEG_DIR / RESULTS_NAME}; "
              f"run pipeline/segment_model/segment.sh run)")
    print(f"segment: composition for {given} photo(s) from {MODEL['repo']}@{MODEL['revision'][:7]}; "
          f"{len(missing)} in the analysed set without a result; "
          f"{given - len(unchecked)} sample-checked, {len(unchecked)} not")
    return []


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.segment", description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("fetch", "run", "verify", "overlay"):
        s = sub.add_parser(name)
        s.add_argument("--weights", help="weights folder (default pipeline/segment_model/weights or PHOTO_SEGMENT_WEIGHTS)")
        if name == "fetch":
            continue
        s.add_argument("--content", default=str(paths.DEFAULT_CONTENT_OUT))
        s.add_argument("--archive", default=str(paths.DEFAULT_ARCHIVE))
        s.add_argument("--labels-dir", default=str(SEG_DIR / "labels"), help="label maps (gitignored)")
        if name == "run":
            s.add_argument("--force", action="store_true", help="re-segment photos that already have a result")
        if name == "overlay":
            s.add_argument("--out", required=True)
            s.add_argument("--renditions-dir", default=str(paths.DEFAULT_RENDITIONS_DIR))
        if name in ("verify", "overlay"):
            s.add_argument("ids", nargs="*", help="photo ids (default: the whole analysed set)")
    a = ap.parse_args(argv)
    wdir = weights_dir(a.weights)
    try:
        if a.cmd == "fetch":
            return fetch(wdir)
        content, archive = Path(a.content), Path(a.archive).expanduser().resolve()
        if a.cmd == "run":
            return run(content, archive, wdir, SEG_DIR, Path(a.labels_dir), a.force)
        if a.cmd == "verify":
            return verify(content, archive, wdir, SEG_DIR, set(a.ids))
        return overlay(content, Path(a.out), SEG_DIR, Path(a.labels_dir), Path(a.renditions_dir), set(a.ids))
    except SegmentError as e:
        print(f"error: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
