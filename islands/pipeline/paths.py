"""Repository-relative default locations. Every one can be overridden on the CLI."""

import os
from pathlib import Path

PIPELINE_DIR = Path(__file__).resolve().parent
REPO_ROOT = PIPELINE_DIR.parent

DEFAULT_ARCHIVE = Path(
    os.environ.get("PHOTO_ARCHIVE", str(Path.home() / "Pictures" / "Photography Travel Archive"))
)
# The second source root: Jack's Lightroom exports that are not in the archive (Abisko room, October 1).
# A selection row whose archive_path starts with EXPORTS_PREFIX names a file under this folder instead.
DEFAULT_EXPORTS = Path(
    os.environ.get("PHOTO_EXPORTS", str(Path.home() / "Pictures" / "Lightroom Exports"))
)
EXPORTS_PREFIX = "@exports/"
DEFAULT_SELECTION = PIPELINE_DIR / "config" / "selection.csv"
DEFAULT_TRIPS = PIPELINE_DIR / "config" / "trips.json"
DEFAULT_SCHEMA = REPO_ROOT / "content" / "photography" / "photo-schema.json"
DEFAULT_CONTENT_OUT = REPO_ROOT / "content" / "photography" / "content.json"
DEFAULT_REVIEW_OUT = REPO_ROOT / "content" / "photography" / "review.csv"
DEFAULT_RENDITIONS_DIR = REPO_ROOT / "site" / "public" / "photos"
DEFAULT_RENDITIONS_URL = "/photos"
DEFAULT_CACHE_DIR = PIPELINE_DIR / ".cache"
DEFAULT_WIDTHS = (480, 960, 1440, 2200)
# Per-photo extra rendition widths, opt-in (renditions.json: {"extra_widths": {"<photo id>": [3200]}}):
# for a photograph shown at full column width on large 2x screens. Never upscaled past the source.
DEFAULT_RENDITIONS_CONFIG = PIPELINE_DIR / "config" / "renditions.json"


def is_export(rel: str) -> bool:
    return str(rel).startswith(EXPORTS_PREFIX)


def source_path(archive: Path, rel: str, exports: Path = None) -> Path:
    """The file a selection row or a content.json `file` names: under the archive, or, with the
    EXPORTS_PREFIX, under the Lightroom exports root."""
    if is_export(rel):
        return Path(exports or DEFAULT_EXPORTS).expanduser() / str(rel)[len(EXPORTS_PREFIX):]
    return Path(archive) / rel
