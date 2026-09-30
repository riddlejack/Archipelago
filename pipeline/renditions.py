"""Web renditions: sRGB, correctly oriented, every metadata block stripped.

Each photo gets AVIF and WebP at each target width that is narrower than the
source, plus one at min(source width, largest target), never upscaled. Output
files carry no EXIF, XMP or ICC data at all: camera serials and GPS cannot leak,
and exposure fields live in content.json instead. Colour is converted to sRGB
from any embedded non-sRGB profile (e.g. the Adobe RGB TIFF), so browsers that
assume sRGB for untagged images show the intended colour.
"""

import io
import json
import os
from pathlib import Path

from PIL import Image, ImageCms, ImageOps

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


def plan_widths(src_w: int, widths) -> list:
    widths = sorted(set(int(w) for w in widths))
    out = [w for w in widths if w < src_w]
    cap = min(src_w, widths[-1])
    if cap not in out:
        out.append(cap)
    return sorted(set(out))


def _atomic_save(img: Image.Image, dest: Path, fmt: str, opts: dict):
    tmp = dest.with_name(dest.name + ".tmp")
    img.save(tmp, fmt, **opts)
    os.replace(tmp, dest)


class RenditionCache:
    def __init__(self, cache_dir: Path):
        self.path = Path(cache_dir) / "renditions.json"
        try:
            self.data = json.loads(self.path.read_text())
        except (FileNotFoundError, json.JSONDecodeError):
            self.data = {}

    def key(self, sha256: str, widths) -> str:
        return f"{sha256}:{PARAMS_VERSION}:{','.join(str(w) for w in widths)}"

    def fresh(self, photo_id: str, key: str, files) -> bool:
        return self.data.get(photo_id) == key and all(Path(f).is_file() for f in files)

    def mark(self, photo_id: str, key: str):
        self.data[photo_id] = key

    def save(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps(self.data, indent=1, sort_keys=True))


def write_renditions(img, photo_id, sha256, out_dir: Path, url_prefix: str, widths, cache: RenditionCache):
    """Return (sizes, encoded_count). sizes is the schema's renditions.sizes list."""
    ws = plan_widths(img.width, widths)
    photo_dir = Path(out_dir) / photo_id
    files = []
    sizes = []
    for w in ws:
        avif, webp = photo_dir / f"{w}.avif", photo_dir / f"{w}.webp"
        files += [avif, webp]
        sizes.append(
            {"w": w, "avif": f"{url_prefix}/{photo_id}/{w}.avif", "webp": f"{url_prefix}/{photo_id}/{w}.webp"}
        )
    key = cache.key(sha256, ws)
    if cache.fresh(photo_id, key, files):
        return sizes, 0
    photo_dir.mkdir(parents=True, exist_ok=True)
    encoded = 0
    for w in sorted(ws, reverse=True):
        h = max(1, round(img.height * w / img.width))
        r = img if w == img.width else img.resize((w, h), Image.Resampling.LANCZOS)
        _atomic_save(r, photo_dir / f"{w}.avif", "AVIF", AVIF_OPTS)
        _atomic_save(r, photo_dir / f"{w}.webp", "WEBP", WEBP_OPTS)
        encoded += 2
    cache.mark(photo_id, key)
    return sizes, encoded
