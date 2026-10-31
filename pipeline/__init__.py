"""Build-time photography pipeline.

Reads reviewed photographs from the private archive (by path, read-only),
writes content/photography/content.json, content/photography/review.csv and
AVIF/WebP renditions for the site. See docs/photography-run/LAYOUT.md.
"""

PIPELINE_VERSION = "0.1.0"
