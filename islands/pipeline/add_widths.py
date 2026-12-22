"""Add the extra widths renditions.json names to photos already in content.json, without a full pipeline run.

Run from the repo root: pipeline/.venv/bin/python pipeline/add_widths.py <id> [<id> ...]
For each id: the source file named in content.json must still have the sha256 recorded there (else it is a new
export of Jack's and is skipped: his next pipeline run makes it); its renditions are written at the default widths
plus renditions.json's extra widths into the worktree's site/public/photos/<id>/, and only that photo's
renditions.sizes and renditions.sha256 are replaced in content.json. Every other byte of content.json is kept.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path.cwd()))
from pipeline import paths, renditions  # noqa: E402

content_path = paths.DEFAULT_CONTENT_OUT
text = content_path.read_text(encoding="utf-8")
doc = json.loads(text)
extra = renditions.load_extra_widths(paths.DEFAULT_RENDITIONS_CONFIG)
cache = renditions.RenditionCache(paths.DEFAULT_CACHE_DIR)
by_id = {p["id"]: p for p in doc["photos"]}
changed = 0
for pid in sys.argv[1:]:
    p = by_id[pid]
    src = paths.source_path(paths.DEFAULT_ARCHIVE, p["file"])
    sha = renditions.file_sha256(src)
    if sha != p["sha256"]:
        print(f"SKIP {pid}: {src.name} changed since content.json ({sha[:12]} vs {p['sha256'][:12]}): a new export")
        continue
    img = renditions.load_srgb(src)
    widths = [*paths.DEFAULT_WIDTHS, *extra.get(pid, [])]
    sizes, n, hashes = renditions.write_bound_renditions(
        img, pid, sha, paths.DEFAULT_RENDITIONS_DIR, paths.DEFAULT_RENDITIONS_URL, widths, cache)
    old = [s["w"] for s in p["renditions"]["sizes"]]
    p["renditions"]["sizes"] = sizes
    p["renditions"]["sha256"] = hashes
    changed += 1
    print(f"{pid}: {img.width}x{img.height}, widths {old} -> {[s['w'] for s in sizes]}, {n} files encoded")
cache.save()
if changed:
    indent = 1 if text.startswith("{\n ") and not text.startswith("{\n  ") else 2
    out = json.dumps(doc, indent=indent, ensure_ascii=False) + ("\n" if text.endswith("\n") else "")
    content_path.write_text(out, encoding="utf-8")
    print(f"content.json: {changed} photo(s) updated (indent {indent})")
