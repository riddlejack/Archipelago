"""Repository-relative default locations. Every one can be overridden on the CLI."""

import os
from pathlib import Path

PIPELINE_DIR = Path(__file__).resolve().parent
REPO_ROOT = PIPELINE_DIR.parent

DEFAULT_ARCHIVE = Path(
    os.environ.get("PHOTO_ARCHIVE", str(Path.home() / "Pictures" / "Photography Travel Archive"))
)
DEFAULT_SELECTION = PIPELINE_DIR / "config" / "selection.csv"
DEFAULT_TRIPS = PIPELINE_DIR / "config" / "trips.json"
DEFAULT_SCHEMA = REPO_ROOT / "content" / "photography" / "photo-schema.json"
DEFAULT_CONTENT_OUT = REPO_ROOT / "content" / "photography" / "content.json"
DEFAULT_REVIEW_OUT = REPO_ROOT / "content" / "photography" / "review.csv"
DEFAULT_RENDITIONS_DIR = REPO_ROOT / "site" / "public" / "photos"
DEFAULT_RENDITIONS_URL = "/photos"
DEFAULT_CACHE_DIR = PIPELINE_DIR / ".cache"
DEFAULT_WIDTHS = (480, 960, 1440, 2200)
