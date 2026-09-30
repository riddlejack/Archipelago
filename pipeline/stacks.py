"""Stack intermediates for the stack scrubber (T5). Enrich stage: build.py runs enrich(doc, ctx).

A stack is declared in a manifest (default pipeline/config/stacks.json, or the
path in PHOTO_STACKS_MANIFEST). Nothing is inferred from a filename or EXIF:
a photo carries a `stack` only when the manifest says it is one.

    {"stacks": [{
        "file": "<archive-relative path of the final, exactly as in selection.csv>",
        "method": "mean" | "lighten" | "startrail" | ... (schema enum),
        "tool": "Photoshop",                      optional
        "frames_dir": "<folder of the source frames, archive-relative or absolute>",   optional
        "frame_glob": "*.NEF",                    optional filter inside frames_dir
        "frames": 112, "frames_source": "jack"    always required
    }]}

The declared count is required even when the frames are on disk: a folder can
hold part of a stack, and nothing on disk says how many frames the stack had.
When the frames are on disk the stage counts them and refuses the entry unless
the count equals the declared one. It then orders them by capture time,
stacks the first 1, 2, 4, 8, 16, 32, 64, 128 and all of them, and writes each
intermediate as AVIF and WebP beside the photo's renditions
(<renditions>/<id>/stack/<n>/<w>.avif). The record says `frames_available: true`,
`reconstructed: false`, `frames_declared_source` (who declared the matching
count), and carries per-frame shutter, total exposure and span read from the
frames' EXIF.

Never a frame: a .dng (in this archive DNG is Lightroom's or Photoshop's output,
e.g. the stack's own finalhallstattphotostack.dng, an Enhanced-NR or merged
file, or iPhone ProRAW; the D7500's frames are NEF), and the final itself (the
manifest's `file`, by path or by identical bytes). Each file left out is
printed with the reason, and the count check runs on what remains.

When the frames are not on disk the stage writes no image at all. The record
says `frames_available: false`, `reconstructed: true` (what the site can show is
an illustration, never the stack), and the frame count comes from the manifest
with its source. A declared count that disagrees with the frames on disk, a
method this stage cannot stack, or a missing count or source is an error that
fails the run; the stage never substitutes a guess.

Nothing is read from the archive's research/ folder. Before any entry is
stacked, every entry's frame paths are checked with G2's guard (config.py's
names_research and research_reach): frames_dir must be a path that names no
research folder (any case or NFKC spelling) and does not reach the archive's
research/ folder once symlinks are followed (by resolved path or by folder
identity); frame_glob must be a file-name pattern (no '/', '\\' or '..'); and
no entry that frames_dir and frame_glob list may name or reach research/. A
refused entry fails the run, naming the manifest and the entry, before any frame
is listed from a refused folder or read, and no intermediate is written for any
entry. These checks read metadata only (lstat, readlink, stat, and the listing
of a frames folder that passed). They guard paths, not file contents: a copy of
a research file saved in a frames folder is not detected.

Limits, stated in each record: frames are not aligned (`aligned: false`); RAW
frames are decoded from the camera's embedded full-size JPEG
(`frame_decode: embedded-jpeg`), i.e. the camera's rendering, not Jack's edit;
mean is computed on sRGB-encoded values, as Photoshop's mean stack mode does.
"""

import hashlib
import io
import json
import os
import shutil
import statistics
import subprocess
import tempfile
from datetime import datetime, timedelta
from pathlib import Path

from PIL import Image, ImageChops, ImageCms, ImageFilter, ImageMath, ImageOps, ImageStat

from . import exif, paths, renditions
from .config import RESEARCH_DIR, names_research, research_reach

LADDER = (1, 2, 4, 8, 16, 32, 64, 128)
MANIFEST_ENV = "PHOTO_STACKS_MANIFEST"
DEFAULT_MANIFEST = paths.PIPELINE_DIR / "config" / "stacks.json"
PARAMS_VERSION = "s1"  # bump when the stacking or encoding parameters change

# method -> accumulator. Only these produce intermediates; others fail loudly when frames exist.
ACCUMULATORS = {"mean": "mean", "lighten": "max", "startrail": "max"}
SCHEMA_METHODS = {"mean", "median", "lighten", "startrail", "hdr", "panorama", "focus", "other"}
PILLOW_EXT = {".jpg", ".jpeg", ".tif", ".tiff", ".png"}
RAW_EXT = {".nef", ".nrw", ".cr2", ".cr3", ".arw", ".raf", ".orf", ".rw2", ".pef", ".srw"}
FRAME_EXT = PILLOW_EXT | RAW_EXT
# Never a frame, whatever the folder holds: an export or merge format here (see the module docstring).
NOT_FRAME_EXT = {".dng"}
_SRGB = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB"))
TRANSPOSE = {
    2: Image.Transpose.FLIP_LEFT_RIGHT,
    3: Image.Transpose.ROTATE_180,
    4: Image.Transpose.FLIP_TOP_BOTTOM,
    5: Image.Transpose.TRANSPOSE,
    6: Image.Transpose.ROTATE_270,
    7: Image.Transpose.TRANSVERSE,
    8: Image.Transpose.ROTATE_90,
}


class StackError(Exception):
    pass


# --- ladder ---------------------------------------------------------------------


# A ladder stop this close to the whole stack looks the same as it (64 of 68 frames), so it is skipped.
NEAR_ALL = 1.5


def plan_stops(n: int) -> list:
    """Frame counts to precompute for an n-frame stack: the ladder below n (less any stop within
    NEAR_ALL of n), then all n. Same rule as site/src/components/stack/scrubber.ts planStops."""
    if not isinstance(n, int) or n < 2:
        raise StackError(f"a stack needs at least 2 frames, got {n!r}")
    return sorted({s for s in LADDER if s * NEAR_ALL <= n} | {n})


# --- frames on disk -------------------------------------------------------------


def resolve_frames_dir(value, archive: Path):
    if not value:
        return None
    p = Path(os.path.expanduser(str(value)))
    return p if p.is_absolute() else Path(archive) / p


def list_frames(frames_dir: Path, pattern=None) -> list:
    """Image files directly inside frames_dir (not recursive), sidecars, hidden files and .dng excluded."""
    return sort_frames(frames_dir, pattern)[0]


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def sort_frames(frames_dir: Path, pattern=None, final=None) -> tuple:
    """(frames, left_out) for frames_dir. left_out is [(path, reason)] for image files that are never frames:
    a .dng, and the final (`final`, the manifest's file) found by path or by identical bytes."""
    if frames_dir is None or not frames_dir.is_dir():
        return [], []
    files = frames_dir.glob(pattern) if pattern else frames_dir.iterdir()
    frames, left_out = [], []
    final = Path(final).resolve() if final is not None and Path(final).is_file() else None
    final_size = final.stat().st_size if final else None
    final_hash = None
    for f in sorted(files):
        if not f.is_file() or f.name.startswith("."):
            continue
        ext = f.suffix.lower()
        if ext in NOT_FRAME_EXT:
            left_out.append((f, "a .dng is never counted as a frame: Lightroom and Photoshop save merges and finals "
                                 "as DNG, and the D7500's frames are NEF"))
            continue
        if ext not in FRAME_EXT:
            continue
        r = f.resolve()
        if final is not None and r == final:
            left_out.append((f, "it is the final named in the manifest"))
            continue
        if final is not None and r.stat().st_size == final_size:
            if final_hash is None:
                final_hash = _sha256(final)
            if _sha256(r) == final_hash:
                left_out.append((f, "same bytes as the final named in the manifest"))
                continue
        frames.append(r)
    return sorted(frames), left_out


def _capture(e: dict):
    s = e.get("dto")
    if not s:
        return None
    try:
        t = datetime.strptime(str(s).strip()[:19], "%Y:%m:%d %H:%M:%S")
    except ValueError:
        return None
    sub = str(e.get("subsec") or "").strip()
    if sub.isdigit():
        t += timedelta(seconds=int(sub) / (10 ** len(sub)))
    return t


def order_frames(frames: list) -> tuple:
    """Return (ordered paths, normalised EXIF per path). Capture time, then file name."""
    raw = exif.read_batch(frames)
    info = {f: exif.normalise(raw.get(str(f), {})) for f in frames}
    stamped = [(_capture(info[f]), f) for f in frames]
    if all(t is not None for t, _ in stamped):
        ordered = [f for _, f in sorted(stamped, key=lambda x: (x[0], x[1].name))]
    else:
        ordered = sorted(frames, key=lambda f: f.name)
    return ordered, info


def frame_facts(ordered: list, info: dict) -> dict:
    """Per-frame shutter (median), total exposure and wall-clock span, only when every frame has the values."""
    out = {}
    shutters = []
    for f in ordered:
        try:
            shutters.append(float(info[f].get("exposure_time")))
        except (TypeError, ValueError):
            shutters = None
            break
    if shutters:
        out["per_frame_shutter_s"] = round(statistics.median(shutters), 6)
        out["total_exposure_s"] = round(sum(shutters), 3)
    first, last = _capture(info[ordered[0]]), _capture(info[ordered[-1]])
    if first is not None and last is not None and all(_capture(info[f]) is not None for f in ordered):
        span = (last - first).total_seconds() + (shutters[-1] if shutters else 0.0)
        out["span_s"] = round(span, 3)
    return out


# --- decoding -------------------------------------------------------------------


def _extract_embedded(raws: list, workdir: Path) -> dict:
    """RAW path -> extracted full-size JPEG path, via one exiftool call per tag tried."""
    found = {}
    remaining = list(raws)
    exe = shutil.which("exiftool")
    if exe is None:
        raise exif.ExiftoolMissing("exiftool is not on PATH. Install it with `brew install exiftool`.")
    for tag in ("JpgFromRaw", "PreviewImage"):
        if not remaining:
            break
        out_dir = workdir / tag
        out_dir.mkdir(parents=True, exist_ok=True)
        argfile = workdir / f"{tag}.args"
        argfile.write_text("".join(f"{p}\n" for p in remaining), encoding="utf-8")
        proc = subprocess.run(
            [exe, "-b", f"-{tag}", "-w", str(out_dir) + "/%f.%e.jpg", "-charset", "filename=utf8", "-@", str(argfile)],
            capture_output=True, text=True,
        )
        still = []
        for p in remaining:
            cand = out_dir / f"{p.stem}{p.suffix}.jpg"
            if cand.is_file() and cand.stat().st_size > 0:
                found[p] = cand
            else:
                still.append(p)
        remaining = still
        if remaining and proc.returncode not in (0, 1):
            raise StackError(f"exiftool failed extracting {tag}: {proc.stderr.strip()}")
    if remaining:
        raise StackError("no embedded JPEG in RAW frame(s): " + ", ".join(p.name for p in remaining[:5]))
    return found


def decode_frame(path: Path, target_w: int, orientation=None) -> Image.Image:
    """sRGB RGB image of the frame, oriented, resized to target_w wide (never upscaled)."""
    with Image.open(path) as src:
        if src.format == "JPEG":
            src.draft("RGB", (target_w, max(1, round(target_w * src.height / src.width))))
        icc = src.info.get("icc_profile")
        im = ImageOps.exif_transpose(src) if orientation is None else src.copy()
        if orientation in TRANSPOSE:
            im = im.transpose(TRANSPOSE[orientation])
        if icc:
            prof = ImageCms.ImageCmsProfile(io.BytesIO(icc))
            if "srgb" not in (ImageCms.getProfileDescription(prof) or "").lower():
                im = ImageCms.profileToProfile(
                    im.convert("RGB"), prof, _SRGB,
                    renderingIntent=ImageCms.Intent.RELATIVE_COLORIMETRIC, outputMode="RGB",
                )
        im = im.convert("RGB")
    if im.width > target_w:
        im = im.resize((target_w, max(1, round(im.height * target_w / im.width))), Image.Resampling.LANCZOS)
    return Image.frombytes("RGB", im.size, im.tobytes())


class FrameSource:
    """Decodes frames in order. RAW frames go through their embedded JPEG."""

    def __init__(self, ordered: list, info: dict, target_w: int, workdir: Path):
        self.ordered = ordered
        self.target_w = target_w
        raws = [f for f in ordered if f.suffix.lower() in RAW_EXT]
        self.embedded = _extract_embedded(raws, workdir) if raws else {}
        self.orientation = {f: info[f].get("orientation") for f in raws}
        self.decode = "embedded-jpeg" if raws and len(raws) == len(ordered) else ("mixed" if raws else "file")

    def __iter__(self):
        size = None
        for f in self.ordered:
            if f in self.embedded:
                o = self.orientation.get(f)
                im = decode_frame(self.embedded[f], self.target_w, int(o) if o else 1)
            else:
                im = decode_frame(f, self.target_w)
            if size is None:
                size = im.size
            elif im.size != size:
                if abs(im.width / im.height - size[0] / size[1]) > 0.01:
                    raise StackError(f"frame {f.name} is {im.size}, not the {size} of the first frame; frames must share a framing")
                im = im.resize(size, Image.Resampling.LANCZOS)
            yield f, im


# --- stacking -------------------------------------------------------------------


def progressive_stacks(frames, method: str, stops: list):
    """Yield (n, image) for each n in stops: the stack of the first n frames.

    mean: per-channel sum in 32-bit float (exact for 8-bit inputs), divided by n,
    rounded half up. max (lighten, startrail): per-channel maximum, exact.
    """
    acc_kind = ACCUMULATORS.get(method)
    if acc_kind is None:
        raise StackError(f"method {method!r}: this stage cannot compute intermediates for it (supported: {sorted(ACCUMULATORS)}); no other method is substituted")
    want = sorted(set(stops))
    acc = None
    n = 0
    for n_frame, (_, im) in enumerate(frames, start=1):
        n = n_frame
        if acc_kind == "max":
            acc = im if acc is None else ImageChops.lighter(acc, im)
        else:
            bands = [b.convert("F") for b in im.split()]
            acc = bands if acc is None else [
                ImageMath.lambda_eval(lambda a: a["x"] + a["y"], x=s, y=b) for s, b in zip(acc, bands)
            ]
        if want and n == want[0]:
            want.pop(0)
            if acc_kind == "max":
                yield n, acc.copy()
            else:
                out = [ImageMath.lambda_eval(lambda a: a["s"] / a["n"] + 0.5, s=s, n=float(n)).convert("L") for s in acc]
                yield n, Image.merge("RGB", out)
        if not want:
            return
    if want:
        raise StackError(f"only {n} frame(s) decoded; stops {want} not reached")


# --- manifest, cache, stage -----------------------------------------------------


def load_manifest(path: Path):
    if path is None or not Path(path).is_file():
        return None
    try:
        doc = json.loads(Path(path).read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise StackError(f"stack manifest {path} is not valid JSON: {e}")
    entries = doc.get("stacks") if isinstance(doc, dict) else None
    if not isinstance(entries, list):
        raise StackError(f"stack manifest {path} must be an object with a 'stacks' list")
    return entries


def manifest_path(ctx: dict):
    p = ctx.get("stacks_manifest") or os.environ.get(MANIFEST_ENV)
    return Path(p) if p else DEFAULT_MANIFEST


def _frames_dir_problem(value, archive: Path):
    """Why a manifest frames_dir could lead into the archive's research/ folder, or None. Metadata only."""
    if value is None or value == "":
        return None  # no frames_dir: no frame is read
    if not isinstance(value, (str, os.PathLike)):
        return f"frames_dir {value!r} is not a path, so it cannot be shown to lie outside {RESEARCH_DIR}/"
    if names_research(os.fspath(value)):
        return f"frames_dir {os.fspath(value)!r} is in a {RESEARCH_DIR}/ folder"
    folder = resolve_frames_dir(value, archive)
    try:
        reach = research_reach(archive, str(folder))
    except (OSError, RuntimeError) as e:
        return f"cannot resolve frames_dir {os.fspath(value)!r} to rule out the archive's {RESEARCH_DIR}/ folder: {e}"
    if reach:
        return f"frames_dir {os.fspath(value)!r} reaches the archive's {RESEARCH_DIR}/ folder through a symlink ({reach})"
    return None


def _frame_glob_problem(pattern):
    if pattern is None:
        return None
    if not isinstance(pattern, str) or not pattern or "/" in pattern or "\\" in pattern or ".." in pattern:
        return f"frame_glob {pattern!r} is not a file-name pattern inside frames_dir (no '/', '\\' or '..')"
    return None


def entry_path_problems(entry: dict, archive: Path) -> list:
    """Why this manifest entry's frame paths could lead into the archive's research/ folder; [] when they cannot.

    frames_dir and frame_glob are checked first, by name and with symlinks followed,
    without listing anything; only a frames folder that passes is listed, and each
    entry it lists (with frame_glob) must neither name research nor reach the
    archive's research/ folder. Nothing is opened.
    """
    problems = [x for x in (_frames_dir_problem(entry.get("frames_dir"), archive),
                            _frame_glob_problem(entry.get("frame_glob"))) if x]
    if problems:
        return problems
    folder = resolve_frames_dir(entry.get("frames_dir"), archive)
    if folder is None or not folder.is_dir():
        return []
    pattern = entry.get("frame_glob")
    try:
        listed = sorted(folder.glob(pattern) if pattern else folder.iterdir())
    except OSError as e:
        return [f"cannot list frames_dir {str(folder)!r} to rule out {RESEARCH_DIR}/: {e}"]
    for f in listed:
        if names_research(f.name):
            problems.append(f"{f.name!r} in frames_dir {str(folder)!r} is named {RESEARCH_DIR}")
            continue
        try:
            reach = research_reach(archive, str(f))
        except (OSError, RuntimeError) as e:
            problems.append(f"cannot resolve {f.name!r} in frames_dir {str(folder)!r} to rule out {RESEARCH_DIR}/: {e}")
            continue
        if reach:
            problems.append(f"{f.name!r} in frames_dir {str(folder)!r} reaches the archive's {RESEARCH_DIR}/ folder "
                            f"through a symlink ({reach})")
    return problems


def manifest_path_errors(entries: list, archive: Path, path) -> list:
    """One error per manifest entry whose frame paths could lead into research/, naming the manifest and the entry."""
    errors = []
    for i, entry in enumerate(entries):
        if not isinstance(entry, dict):
            continue  # malformed entries are reported by enrich
        for problem in entry_path_problems(entry, archive):
            errors.append(f"stack manifest {path} entry {i} (file {entry.get('file')!r}): {problem}; "
                          f"no frame is read from the archive's {RESEARCH_DIR}/ folder, and no stack is built")
    return errors


def _signature(frames: list, method: str, widths) -> str:
    h = hashlib.sha256()
    h.update(f"{PARAMS_VERSION}|{renditions.PARAMS_VERSION}|{method}|{','.join(map(str, widths))}\n".encode())
    for f in frames:
        st = f.stat()
        h.update(f"{f.name}|{st.st_size}|{st.st_mtime_ns}\n".encode())
    return h.hexdigest()


def _urls_of(intermediate: dict) -> list:
    urls = [intermediate.get("file")]
    for s in intermediate.get("sizes") or []:
        urls += [s.get("avif"), s.get("webp")]
    return urls


def _files_of(intermediates: list, renditions_dir: Path, url_prefix: str) -> list:
    """Local paths of every URL an intermediate references; a URL outside url_prefix maps to None."""
    out = []
    for it in intermediates:
        for u in _urls_of(it):
            ok = isinstance(u, str) and u.startswith(url_prefix + "/")
            out.append(Path(renditions_dir) / u[len(url_prefix) + 1:] if ok else None)
    return out


def build_intermediates(photo_id, ordered, info, method, widths, renditions_dir, url_prefix, cache_dir):
    """Compute and write the intermediates; returns (intermediates, decode kind, files encoded). Cached by frame signature."""
    stops = plan_stops(len(ordered))
    sig = _signature(ordered, method, widths)
    cache_file = Path(cache_dir) / "stacks.json"
    try:
        cache = json.loads(cache_file.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        cache = {}
    hit = cache.get(photo_id)
    if hit and hit.get("key") == sig and all(f is not None and f.is_file() for f in _files_of(hit["intermediates"], renditions_dir, url_prefix)):
        return hit["intermediates"], hit["decode"], 0

    target_w = max(widths)
    rcache = renditions.RenditionCache(Path(cache_dir) / "stack-renditions")
    intermediates, encoded = [], 0
    with tempfile.TemporaryDirectory(prefix="stack-frames-") as work:
        src = FrameSource(ordered, info, target_w, Path(work))
        for n, img in progressive_stacks(iter(src), method, stops):
            rel_id = f"{photo_id}/stack/{n}"
            sizes, k = renditions.write_renditions(img, rel_id, f"{sig}:{n}", renditions_dir, url_prefix, widths, rcache)
            encoded += k
            largest = max(sizes, key=lambda s: s["w"])
            intermediates.append({
                "frames": n,
                "file": largest["webp"],
                "width": img.width,
                "height": img.height,
                "sizes": sizes,
            })
    rcache.save()
    cache[photo_id] = {"key": sig, "intermediates": intermediates, "decode": src.decode}
    cache_file.parent.mkdir(parents=True, exist_ok=True)
    cache_file.write_text(json.dumps(cache, indent=1, sort_keys=True))
    return intermediates, src.decode, encoded


def frame_clock(ordered: list, info: dict, time: dict):
    """First and last frame as local times on the photo's own corrected clock, and the shutter mix.

    The frames come from the same camera as the final, so the final's correction (its tz and
    offset_applied_s) applies to them too. Nothing is returned for a clock that was never corrected."""
    out = {}
    counts = {}
    for f in ordered:
        try:
            s = round(float(info[f].get("exposure_time")), 6)
        except (TypeError, ValueError):
            counts = None
            break
        counts[s] = counts.get(s, 0) + 1
    if counts:
        out["shutter_counts"] = [{"shutter_s": s, "frames": n} for s, n in sorted(counts.items(), key=lambda x: -x[1])]
    if not time or time.get("correction_source") in (None, "none") or not time.get("tz"):
        return out
    from zoneinfo import ZoneInfo
    from . import time as ptime
    ends = []
    for f in (ordered[0], ordered[-1]):
        utc, _ = ptime.camera_utc(info[f], time["tz"])
        if utc is None:
            return out
        ends.append((utc + timedelta(seconds=time.get("offset_applied_s") or 0)).astimezone(ZoneInfo(time["tz"])))
    out["first_frame_local"] = ptime.iso_local(ends[0])
    out["last_frame_local"] = ptime.iso_local(ends[1])
    out["frame_clock"] = time["correction_source"]
    return out


# --- the sequence: every step from 1 frame to all, aligned to the final, as one video ---------

SEQ_VERSION = "q1"  # bump when the sequence's fit, frame size or encoding change
SEQ_FIT_SCALE = 0.2  # fraction of full-frame pixels the fit works at


def _edges(im: Image.Image) -> Image.Image:
    return ImageOps.autocontrast(im.convert("L").filter(ImageFilter.GaussianBlur(1)).filter(ImageFilter.FIND_EDGES))


def _fit_score(frame_e, final_img, rot, dx, dy, margin):
    tw, th = final_img.size
    t = _edges(final_img.rotate(rot, resample=Image.Resampling.BICUBIC)).crop((margin, margin, tw - margin, th - margin))
    c = frame_e.crop((dx + margin, dy + margin, dx + tw - margin, dy + th - margin))
    return ImageStat.Stat(ImageChops.difference(c, t)).mean[0]


def fit_final(mean_full: Image.Image, final: Image.Image, frame_size) -> dict:
    """Where the edited final sits in the frames: a rotation (degrees, PIL's counter-clockwise) and the
    top-left of its box in full-frame pixels, at the same pixel scale (a crop, not a resize). Found by
    matching edges of the all-frames mean against the final, coarse to fine. The score is the mean
    absolute edge difference (0 to 255) at the best fit; it is recorded, not trusted blindly."""
    fw_full, fh_full = frame_size
    tw_full, th_full = final.size

    def search(scale, rots, xs, ys):
        fw, fh = round(fw_full * scale), round(fh_full * scale)
        tw, th = round(tw_full * scale), round(th_full * scale)
        frame_e = _edges(mean_full.resize((fw, fh), Image.Resampling.LANCZOS))
        fin = final.convert("L").resize((tw, th), Image.Resampling.LANCZOS)
        margin = max(2, round(150 * scale))
        best = None
        for rot in rots:
            for dx in xs:
                for dy in ys:
                    if dx < 0 or dy < 0 or dx + tw > fw or dy + th > fh:
                        continue
                    d = _fit_score(frame_e, fin, rot, dx, dy, margin)
                    if best is None or d < best[0]:
                        best = (d, rot, dx, dy)
        return best

    coarse = 0.05
    slack_x = round((fw_full - tw_full) * coarse)
    slack_y = round((fh_full - th_full) * coarse)
    rots = [r / 4 for r in range(-12, 13)]
    d, rot, dx, dy = search(coarse, rots, range(0, slack_x + 1), range(0, slack_y + 1))
    k = SEQ_FIT_SCALE / coarse
    cx, cy = round(dx * k), round(dy * k)
    fine_rots = [round(rot + r / 20, 3) for r in range(-6, 7)]
    d, rot, dx, dy = search(SEQ_FIT_SCALE, fine_rots, range(cx - 5, cx + 6), range(cy - 5, cy + 6))
    return {
        "rotate_deg": rot,
        "offset_px": [round(dx / SEQ_FIT_SCALE), round(dy / SEQ_FIT_SCALE)],
        "scale": 1.0,
        "score": round(d, 3),
        "method": "edge match of the all-frames mean against the final, coarse to fine, at "
                  f"{SEQ_FIT_SCALE:g} of full-frame pixels; rotation is the final's straightening",
    }


def _aligned(frame_img: Image.Image, fit: dict, frame_full_w: int, final_size, out_w: int) -> Image.Image:
    """The frame cut to the final's box: undo the straightening, crop, resize to out_w."""
    k = frame_img.width / frame_full_w
    tw, th = final_size[0] * k, final_size[1] * k
    x0, y0 = fit["offset_px"][0] * k, fit["offset_px"][1] * k
    m = 0.04 * tw
    box = (round(x0 - m), round(y0 - m), round(x0 + tw + m), round(y0 + th + m))
    big = frame_img.crop(box).rotate(-fit["rotate_deg"], resample=Image.Resampling.BICUBIC)
    inner = big.crop((round(m), round(m), round(m + tw), round(m + th)))
    return inner.resize((out_w, max(2, round(out_w * th / tw / 2) * 2)), Image.Resampling.LANCZOS)


def build_sequence(photo_id, ordered, info, method, spec, final_path, renditions_dir, url_prefix, cache_dir):
    """Encode every step, 1 to all frames, as one silent H.264 video in the final's framing (every frame a
    keyframe, so a slider can seek to any step). Cached by frame signature and parameters."""
    exe = shutil.which("ffmpeg")
    if exe is None:
        raise StackError("ffmpeg is not on PATH; the stack sequence needs it (brew install ffmpeg)")
    out_w = int(spec.get("width", 1280))
    seconds = float(spec.get("seconds", 6))
    n = len(ordered)
    sig = hashlib.sha256(f"{SEQ_VERSION}|{method}|{out_w}|{seconds}|{_signature(ordered, method, [out_w])}|"
                         f"{final_path.stat().st_size}|{final_path.stat().st_mtime_ns}".encode()).hexdigest()
    rel_dir = Path(photo_id) / "stack" / "sequence"
    out_dir = Path(renditions_dir) / rel_dir
    video, poster = out_dir / "sequence.mp4", out_dir / "poster.webp"
    cache_file = Path(cache_dir) / "stack-sequences.json"
    try:
        cache = json.loads(cache_file.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        cache = {}
    hit = cache.get(photo_id)
    if hit and hit.get("key") == sig and video.is_file() and poster.is_file():
        return hit["record"], 0

    with Image.open(final_path) as f:
        final = ImageOps.exif_transpose(f).convert("RGB")
    work_w = max(out_w + 200, 1600)
    with tempfile.TemporaryDirectory(prefix="stack-seq-") as work:
        work = Path(work)
        src = FrameSource(ordered, info, work_w, work)
        steps = []
        for k, img in progressive_stacks(iter(src), method, list(range(1, n + 1))):
            steps.append((k, img))
        with Image.open(ordered[0]) as f0:
            fw_full, fh_full = ImageOps.exif_transpose(f0).size
        fit = fit_final(steps[-1][1].resize((fw_full, fh_full), Image.Resampling.BICUBIC), final, (fw_full, fh_full))
        frames_dir = work / "png"
        frames_dir.mkdir()
        for k, img in steps:
            _aligned(img, fit, fw_full, final.size, out_w).save(frames_dir / f"{k:04d}.png")
        out_dir.mkdir(parents=True, exist_ok=True)
        fps = n / seconds
        tmp = video.with_name("sequence.tmp.mp4")
        proc = subprocess.run(
            [exe, "-v", "error", "-y", "-framerate", f"{fps:.6f}", "-i", str(frames_dir / "%04d.png"),
             "-c:v", "libx264", "-preset", "slow", "-crf", "27", "-g", "1", "-pix_fmt", "yuv420p",
             "-movflags", "+faststart", "-an", "-map_metadata", "-1", str(tmp)],
            capture_output=True, text=True,
        )
        if proc.returncode != 0:
            raise StackError(f"ffmpeg failed encoding the stack sequence: {proc.stderr.strip()[:400]}")
        os.replace(tmp, video)
        first = Image.open(frames_dir / "0001.png").convert("RGB")
        first.save(poster, "WEBP", quality=82, method=4)
        w, h = first.size
    url = f"{url_prefix}/{rel_dir.as_posix()}"
    record = {
        "file": f"{url}/sequence.mp4",
        "poster": f"{url}/poster.webp",
        "frames": n,
        "fps": round(n / seconds, 6),
        "seconds": seconds,
        "width": w,
        "height": h,
        "every_frame_a_keyframe": True,
        "aligned_to_final": fit,
    }
    cache[photo_id] = {"key": sig, "record": record}
    cache_file.parent.mkdir(parents=True, exist_ok=True)
    cache_file.write_text(json.dumps(cache, indent=1, sort_keys=True))
    return record, 1


def stack_for(entry: dict, photo_id: str, ctx: dict, widths, time=None) -> dict:
    """The schema `stack` object for one manifest entry. Raises StackError on anything it would have to guess."""
    method = entry.get("method")
    if method not in SCHEMA_METHODS:
        raise StackError(f"method {method!r} is not one of {sorted(SCHEMA_METHODS)}")
    declared = entry.get("frames")
    if declared is not None and (not isinstance(declared, int) or isinstance(declared, bool) or declared < 2):
        raise StackError(f"declared frames {declared!r} must be an integer of at least 2")
    problems = entry_path_problems(entry, ctx["archive"])
    if problems:
        raise StackError("; ".join(problems) + f"; no frame is read from the archive's {RESEARCH_DIR}/ folder")
    frames_dir = resolve_frames_dir(entry.get("frames_dir"), ctx["archive"])
    final = Path(ctx["archive"]) / entry["file"] if entry.get("file") else None
    frames, left_out = sort_frames(frames_dir, entry.get("frame_glob"), final)
    for f, why in left_out:
        print(f"  stack {photo_id}: not counted as a frame: {f.name} ({why})")
    source = entry.get("frames_source")

    stack = {"method": method}
    if entry.get("tool"):
        stack["tool"] = str(entry["tool"])

    if frames:
        if declared is None:
            raise StackError(
                f"{len(frames)} frame(s) are in {frames_dir} but the manifest declares no frame count; "
                "frames_available is never set without a declared count that matches the frames on disk "
                "(add \"frames\": <Jack's count> and \"frames_source\")"
            )
        if not source:
            raise StackError("a declared frame count needs frames_source (who declared it, e.g. 'jack')")
        if declared != len(frames):
            raise StackError(
                f"manifest declares {declared} frames but {len(frames)} are in {frames_dir}"
                + (f" ({len(left_out)} other file(s) not counted as frames)" if left_out else "")
                + "; resolve the count before publishing (no partial or padded ladder is built)"
            )
        if len(frames) < 2:
            raise StackError(f"{frames_dir} holds 1 frame; a stack needs at least 2")
        ordered, info = order_frames(frames)
        intermediates, decode, encoded = build_intermediates(
            photo_id, ordered, info, method, widths, ctx["renditions_dir"], ctx["renditions_url"], ctx["cache_dir"]
        )
        stack.update({"frames": len(frames), "frames_source": "frames-on-disk", "frames_declared_source": str(source)})
        stack.update(frame_facts(ordered, info))
        stack.update(frame_clock(ordered, info, time))
        if entry.get("sequence"):
            seq, made = build_sequence(photo_id, ordered, info, method, entry["sequence"], final,
                                       ctx["renditions_dir"], ctx["renditions_url"], ctx["cache_dir"])
            stack["sequence"] = seq
            print(f"  stack {photo_id}: sequence of {seq['frames']} steps, {seq['width']}x{seq['height']}, "
                  f"fit rotate {seq['aligned_to_final']['rotate_deg']} deg, offset {seq['aligned_to_final']['offset_px']}, "
                  f"score {seq['aligned_to_final']['score']}{', encoded' if made else ', cached'}")
        stack.update({
            "frames_available": True,
            "reconstructed": False,
            "aligned": False,
            "frame_decode": decode,
            "intermediates": intermediates,
        })
        print(f"  stack {photo_id}: {len(frames)} frames from {frames_dir}, {method}, "
              f"intermediates at {[i['frames'] for i in intermediates]}, {encoded} files encoded")
        return stack

    if declared is None:
        where = f"no frames in {frames_dir}" if frames_dir else "no frames_dir"
        raise StackError(f"{where} and no declared frame count; a count must come from Jack, never a guess")
    if not source:
        raise StackError("a declared frame count without frames on disk needs frames_source (e.g. 'jack')")
    stack.update({
        "frames": declared,
        "frames_source": str(source),
        "frames_available": False,
        "reconstructed": True,
    })
    print(f"  stack {photo_id}: frames not on disk ({frames_dir or 'no frames_dir'}); "
          f"{declared} frames per {source}; no intermediates written; site shows the labelled reconstruction")
    return stack


def consistency_errors(doc: dict, renditions_dir: Path, url_prefix: str) -> list:
    """Rules for every photo's stack, whoever wrote it: nothing unlabelled that the frames do not back."""
    errs = []
    for p in doc.get("photos", []):
        st = p.get("stack")
        if not st:
            continue
        pid = p.get("id", "?")
        inter = st.get("intermediates") or []
        avail = st.get("frames_available") is True
        if not avail and inter and st.get("reconstructed") is not True:
            errs.append(f"{pid}: intermediates without frames_available and not marked reconstructed")
        if avail and st.get("reconstructed") is True:
            errs.append(f"{pid}: frames_available and reconstructed cannot both be true")
        if avail and not (isinstance(st.get("frames_declared_source"), str) and st["frames_declared_source"].strip()):
            errs.append(f"{pid}: frames_available without frames_declared_source; the frames on disk must match a declared count")
        if avail:
            if not inter:
                errs.append(f"{pid}: frames_available but no intermediates")
            else:
                got = [i.get("frames") for i in inter]
                want = plan_stops(st.get("frames")) if isinstance(st.get("frames"), int) and st.get("frames") >= 2 else None
                if got != want:
                    errs.append(f"{pid}: intermediates at {got}, expected {want}")
        seq = st.get("sequence")
        if seq:
            for u in (seq.get("file"), seq.get("poster")):
                ok = isinstance(u, str) and u.startswith(url_prefix + "/")
                if not ok:
                    errs.append(f"{pid}: stack sequence references a URL outside {url_prefix}/")
                elif not (Path(renditions_dir) / u[len(url_prefix) + 1:]).is_file():
                    errs.append(f"{pid}: stack sequence file missing: {Path(renditions_dir) / u[len(url_prefix) + 1:]}")
        for it, f in ((it, f) for it in inter for f in _files_of([it], renditions_dir, url_prefix)):
            if f is None:
                errs.append(f"{pid}: intermediate at {it.get('frames')} frames references a URL outside {url_prefix}/")
            elif not f.is_file():
                errs.append(f"{pid}: stack intermediate file missing: {f}")
    return errs


def enrich(doc: dict, ctx: dict) -> list:
    errors = []
    path = manifest_path(ctx)
    try:
        entries = load_manifest(path)
    except StackError as e:
        return [str(e)]
    if entries is None:
        print(f"stacks: no manifest at {path}; no stacks declared")
        return consistency_errors(doc, ctx["renditions_dir"], ctx["renditions_url"])
    # Every entry's frame paths are checked before any entry is stacked, so a refused
    # manifest reads no frame and writes no intermediate, for that entry or any other.
    refused = manifest_path_errors(entries, ctx["archive"], path)
    if refused:
        return refused + consistency_errors(doc, ctx["renditions_dir"], ctx["renditions_url"])
    by_file = {p["file"]: p for p in doc.get("photos", [])}
    seen = set()
    attached = 0
    for i, entry in enumerate(entries):
        f = entry.get("file") if isinstance(entry, dict) else None
        if not f:
            errors.append(f"manifest entry {i}: missing 'file'")
            continue
        if f in seen:
            errors.append(f"manifest entry {i}: {f} declared twice")
            continue
        seen.add(f)
        photo = by_file.get(f)
        if photo is None:
            print(f"stacks: {f} is declared in the manifest but not in this content set; skipped")
            continue
        # Intermediates use the photo's own rendition widths, so a run with --widths 480 stays small.
        widths = list(ctx.get("stack_widths") or [sz["w"] for sz in (photo.get("renditions") or {}).get("sizes", [])]
                      or paths.DEFAULT_WIDTHS)
        try:
            photo["stack"] = stack_for(entry, photo["id"], ctx, widths, photo.get("time"))
        except (StackError, OSError) as e:
            errors.append(f"{photo['id']}: {e}")
            continue
        photo.setdefault("exposure", {})["tripod_inferred"] = True
        attached += 1
    print(f"stacks: {len(entries)} declared in {path}, {attached} attached")
    return errors + consistency_errors(doc, ctx["renditions_dir"], ctx["renditions_url"])
