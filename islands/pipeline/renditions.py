"""Web renditions: sRGB, correctly oriented, every metadata block stripped.

Each photo gets AVIF and WebP at each target width that is narrower than the
source, plus one at min(source width, largest target), never upscaled. Output
files carry no EXIF, XMP or ICC data at all: camera serials and GPS cannot leak,
and exposure fields live in content.json instead. Colour is converted to sRGB
from any embedded non-sRGB profile (e.g. the Adobe RGB TIFF), so browsers that
assume sRGB for untagged images show the intended colour.

Binding to the source bytes (G1). The cache in <cache-dir>/renditions.json records,
per photo, the source sha256 the renditions were made from (inside its key) and
the sha256 of every rendition file as written. A cached set is reused only when
the key matches and every file on disk still hashes to what was recorded, so a
file overwritten since (by a run that failed after rendering, or by hand) is made
again rather than trusted. write_bound_renditions returns those file hashes keyed
by URL; build.py puts them in content.json as renditions.sha256, in the same write
as the photo's own sha256, and a PUBLISH=1 site build refuses a photo whose files
no longer hash to them (site/scripts/validate-content.mjs). An entry in the older
format (key only, no file hashes) is not trusted: the set is encoded again.

Watermark (off unless the run asks: build.py --watermark on). A Watermarker marks the decoded
source once, at the largest width it will be shown (or whole, if smaller), before the widths are
made, so every rendition of the photo carries the same mark at its own scale (pipeline/watermark.py, tools/watermark/README.md). Its tag joins
the cache key, so turning the mark on or off, or changing its version or key, re-encodes the set;
with no marker the key is exactly what it was.
"""

import hashlib
import io
import json
import os
from pathlib import Path

import pillow_heif
from PIL import Image, ImageCms, ImageOps

# iPhone HEIC files. pillow-heif applies the file's own rotation while decoding and reports
# orientation 1, so exif_transpose below leaves a decoded HEIC as it is.
pillow_heif.register_heif_opener()

AVIF_OPTS = {"quality": 62, "speed": 6}
WEBP_OPTS = {"quality": 82, "method": 4}
PARAMS_VERSION = "r1"  # bump when the encoding parameters above change

_SRGB = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB"))


def load_srgb(path: Path) -> Image.Image:
    with Image.open(path) as src:
        im = ImageOps.exif_transpose(src)
        icc = src.info.get("icc_profile") or im.info.get("icc_profile")
        if im.mode not in ("RGB", "L", "RGBA", "LA", "P", "CMYK"):
            im = im.convert("RGB")
        if icc:
            prof = ImageCms.ImageCmsProfile(io.BytesIO(icc))
            desc = (ImageCms.getProfileDescription(prof) or "").lower()
            if "srgb" not in desc:
                base = im.convert("CMYK" if im.mode == "CMYK" else "RGB")
                im = ImageCms.profileToProfile(
                    base,
                    prof,
                    _SRGB,
                    renderingIntent=ImageCms.Intent.RELATIVE_COLORIMETRIC,
                    outputMode="RGB",
                )
        im = im.convert("RGB")
        # Copy pixels only, so no info dict (exif, xmp, icc_profile) follows the image.
        return Image.frombytes("RGB", im.size, im.tobytes())


def load_extra_widths(path: Path) -> dict:
    """photo id -> extra target widths, from the optional per-photo config (absent file: none).

    A photo listed there gets those widths on top of the run's own; plan_widths still caps
    every width at the source's, so a source narrower than the extra width gains nothing and
    its renditions (and cache key) stay exactly as they were.
    """
    try:
        raw = json.loads(Path(path).read_text())
    except FileNotFoundError:
        return {}
    except json.JSONDecodeError as e:
        raise ValueError(f"{path}: {e}")
    extra = raw.get("extra_widths", {}) if isinstance(raw, dict) else None
    if not isinstance(extra, dict):
        raise ValueError(f"{path}: extra_widths must be an object of photo id -> [widths]")
    out = {}
    for pid, ws in extra.items():
        if pid.startswith("_"):
            continue  # a note
        if not isinstance(ws, list) or not all(isinstance(w, int) and 0 < w <= 8000 for w in ws):
            raise ValueError(f"{path}: extra_widths[{pid!r}] must be a list of widths in px")
        out[pid] = ws
    return out


def plan_widths(src_w: int, widths) -> list:
    widths = sorted(set(int(w) for w in widths))
    out = [w for w in widths if w < src_w]
    cap = min(src_w, widths[-1])
    if cap not in out:
        out.append(cap)
    return sorted(set(out))


def file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _atomic_save(img: Image.Image, dest: Path, fmt: str, opts: dict):
    tmp = dest.with_name(dest.name + ".tmp")
    img.save(tmp, fmt, **opts)
    os.replace(tmp, dest)


class RenditionCache:
    """photo id -> {"key": "<source sha256>:<params>:<widths>", "files": {file name: sha256 as written}}."""

    def __init__(self, cache_dir: Path):
        self.path = Path(cache_dir) / "renditions.json"
        try:
            self.data = json.loads(self.path.read_text())
        except (FileNotFoundError, json.JSONDecodeError):
            self.data = {}
        if not isinstance(self.data, dict):
            self.data = {}

    def key(self, sha256: str, widths, tag: str = "") -> str:
        base = f"{sha256}:{PARAMS_VERSION}:{','.join(str(w) for w in widths)}"
        return f"{base}:{tag}" if tag else base

    def fresh(self, photo_id: str, key: str, files) -> bool:
        """True only when the entry was made from this key and every file still has the bytes written then."""
        entry = self.data.get(photo_id)
        if not isinstance(entry, dict) or entry.get("key") != key:
            return False  # another source, other parameters, or the older key-only format
        recorded = entry.get("files")
        if not isinstance(recorded, dict) or set(recorded) != {Path(f).name for f in files}:
            return False
        for f in files:
            f = Path(f)
            if not f.is_file() or file_sha256(f) != recorded[f.name]:
                return False
        return True

    def mark(self, photo_id: str, key: str, hashes: dict):
        self.data[photo_id] = {"key": key, "files": dict(sorted(hashes.items()))}

    def hashes(self, photo_id: str) -> dict:
        entry = self.data.get(photo_id)
        return dict(entry["files"]) if isinstance(entry, dict) and isinstance(entry.get("files"), dict) else {}

    def save(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps(self.data, indent=1, sort_keys=True))


class Watermarker:
    """Marks a photo's decoded source before its renditions are made (see the module docstring)."""

    def __init__(self, key: bytes):
        from . import watermark  # numpy is needed only when marking

        self._wm = watermark
        self.key = key
        self.tag = f"wm{watermark.VERSION}.{watermark.definition_hash()}-{watermark.key_commitment(key)[:12]}"
        self.reports = []

    @classmethod
    def from_key_file(cls, path=None):
        from . import watermark

        return cls(watermark.load_key(path))

    def mark(self, img, photo_id: str, largest: int | None = None):
        """The photo marked, at the largest rendition width when the source is wider: the mark scales
        with the picture, and marking a 155-megapixel source whole took 15 GB of memory."""
        if largest and img.width > largest:
            img = img.resize((largest, max(1, round(img.height * largest / img.width))), Image.Resampling.LANCZOS)
        out, rep = self._wm.embed(img, photo_id, self.key)
        self.reports.append(rep)
        return out


def write_bound_renditions(img, photo_id, sha256, out_dir: Path, url_prefix: str, widths, cache: RenditionCache,
                           marker: "Watermarker | None" = None):
    """Return (sizes, encoded_count, {url: sha256 of that file's bytes}).

    sizes is the schema's renditions.sizes list. The hashes are those of files made
    from `sha256` (the source): either encoded now, or a cached set whose every file
    was checked against the hashes recorded when it was encoded.
    """
    ws = plan_widths(img.width, widths)
    photo_dir = Path(out_dir) / photo_id
    files = []
    sizes = []
    urls = {}
    for w in ws:
        avif, webp = photo_dir / f"{w}.avif", photo_dir / f"{w}.webp"
        files += [avif, webp]
        size = {"w": w, "avif": f"{url_prefix}/{photo_id}/{w}.avif", "webp": f"{url_prefix}/{photo_id}/{w}.webp"}
        sizes.append(size)
        urls[avif.name], urls[webp.name] = size["avif"], size["webp"]
    key = cache.key(sha256, ws, marker.tag if marker else "")
    if cache.fresh(photo_id, key, files):
        recorded = cache.hashes(photo_id)
        return sizes, 0, {urls[f.name]: recorded[f.name] for f in files}  # listing order, as when encoded
    photo_dir.mkdir(parents=True, exist_ok=True)
    if marker is not None:
        img = marker.mark(img, photo_id, max(ws))
    encoded = 0
    for w in sorted(ws, reverse=True):
        h = max(1, round(img.height * w / img.width))
        r = img if w == img.width else img.resize((w, h), Image.Resampling.LANCZOS)
        _atomic_save(r, photo_dir / f"{w}.avif", "AVIF", AVIF_OPTS)
        _atomic_save(r, photo_dir / f"{w}.webp", "WEBP", WEBP_OPTS)
        encoded += 2
    hashes = {f.name: file_sha256(f) for f in files}
    cache.mark(photo_id, key, hashes)
    return sizes, encoded, {urls[f.name]: hashes[f.name] for f in files}


def write_renditions(img, photo_id, sha256, out_dir: Path, url_prefix: str, widths, cache: RenditionCache,
                     marker: "Watermarker | None" = None):
    """Return (sizes, encoded_count); the same files and cache as write_bound_renditions."""
    sizes, encoded, _ = write_bound_renditions(img, photo_id, sha256, out_dir, url_prefix, widths, cache, marker=marker)
    return sizes, encoded
