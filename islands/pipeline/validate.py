"""Validate a content document: the JSON Schema, then the publishing rules the schema cannot express.

Format assertions are on. jsonschema only checks `date-time` when
rfc3339-validator is importable, so the validator refuses to run without it
rather than silently skipping the check.
"""

import json
import sys
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

from .config import RESEARCH_DIR, names_research


class ValidatorSetupError(Exception):
    pass


def make_validator(schema_path: Path) -> Draft202012Validator:
    schema = json.loads(Path(schema_path).read_text(encoding="utf-8"))
    Draft202012Validator.check_schema(schema)
    checker = FormatChecker()
    if "date-time" not in checker.checkers:
        raise ValidatorSetupError(
            "jsonschema cannot check format date-time here; install rfc3339-validator (see pipeline/requirements.txt)"
        )
    return Draft202012Validator(schema, format_checker=checker)


def schema_errors(doc: dict, validator: Draft202012Validator) -> list:
    out = []
    for e in sorted(validator.iter_errors(doc), key=lambda e: list(e.absolute_path)):
        loc = "/".join(str(p) for p in e.absolute_path) or "(root)"
        out.append(f"schema: {loc}: {e.message}")
    return out


def policy_errors(doc: dict, renditions_dir: Path = None, url_prefix: str = "/photos") -> list:
    out = []
    photos = doc.get("photos", [])
    trip_ids = {t.get("id") for t in doc.get("trips", [])}
    seen = set()
    for p in photos:
        pid = p.get("id", "?")
        if pid in seen:
            out.append(f"policy: duplicate photo id {pid}")
        seen.add(pid)
        if p.get("trip") not in trip_ids:
            out.append(f"policy: {pid}: trip {p.get('trip')!r} is not in trips")
        # Whatever its curation: nothing from the archive's research/ folder may be in the content set.
        f = p.get("file")
        if not isinstance(f, str):
            out.append(f"policy: {pid}: file {f!r} is not a path, so it cannot be shown to lie outside {RESEARCH_DIR}/")
        elif names_research(f):
            out.append(f"policy: {pid}: file {f!r} is in a {RESEARCH_DIR}/ folder; nothing from the archive's {RESEARCH_DIR}/ folder may be in the content set")
        if p.get("people") == "friends-uncleared" and p.get("curation") != "reject":
            out.append(f"policy: {pid}: people is friends-uncleared but curation is {p.get('curation')!r}, not reject")
        pal = p.get("palette") or []
        if pal and abs(sum(s.get("weight", 0) for s in pal) - 1) > 0.001:
            out.append(f"policy: {pid}: palette weights sum to {sum(s['weight'] for s in pal):.4f}, not 1")
        if renditions_dir is not None:
            for s in (p.get("renditions") or {}).get("sizes", []):
                for fmt in ("avif", "webp"):
                    url = s.get(fmt, "")
                    if not url.startswith(url_prefix + "/"):
                        out.append(f"policy: {pid}: rendition url {url!r} is outside {url_prefix}/")
                        continue
                    f = Path(renditions_dir) / url[len(url_prefix) + 1 :]
                    if not f.is_file():
                        out.append(f"policy: {pid}: rendition file missing: {f}")
    return out


def validate(doc: dict, schema_path: Path, renditions_dir: Path = None, url_prefix: str = "/photos") -> list:
    return schema_errors(doc, make_validator(schema_path)) + policy_errors(doc, renditions_dir, url_prefix)


def main(argv=None):
    """python -m pipeline.validate [content.json] [--renditions-dir DIR]: exit 1 on any error."""
    import argparse

    from . import paths

    ap = argparse.ArgumentParser(prog="python -m pipeline.validate")
    ap.add_argument("content", nargs="?", default=str(paths.DEFAULT_CONTENT_OUT))
    ap.add_argument("--schema", default=str(paths.DEFAULT_SCHEMA))
    ap.add_argument("--renditions-dir", default=None)
    ap.add_argument("--renditions-url", default=paths.DEFAULT_RENDITIONS_URL)
    a = ap.parse_args(argv)
    doc = json.loads(Path(a.content).read_text(encoding="utf-8"))
    errs = validate(doc, Path(a.schema), Path(a.renditions_dir) if a.renditions_dir else None, a.renditions_url)
    for e in errs:
        print(e, file=sys.stderr)
    n = len(doc.get("photos", []))
    print(f"{a.content}: {n} photos, {len(errs)} error(s)")
    return 1 if errs else 0


if __name__ == "__main__":
    raise SystemExit(main())
