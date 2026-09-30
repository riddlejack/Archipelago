"""Server and data layer for the local curation page.

Reads content.json (the curation currently applied), review.csv (Jack's marks)
and the webp renditions that content.json lists. Writes review.csv only, one
row per request, under the lock the pipeline also takes (pipeline/review.py).
It never writes content.json and never opens the private archive.

Binds 127.0.0.1 only. Requests whose Host or Origin is not this server are
refused, so another site open in the browser cannot read the sheet or post a
mark. A photo whose `file` points into the archive's research/ folder (or is
absolute, or climbs with ..) is withheld from the page and only counted.
"""

import argparse
import json
import sys
import traceback
import webbrowser
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit

from .. import paths, review

STATIC_DIR = paths.REPO_ROOT / "tools" / "curation"
STATIC = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/curate.css": ("curate.css", "text/css; charset=utf-8"),
    "/curate.js": ("curate.js", "text/javascript; charset=utf-8"),
}
DEFAULT_PORT = 8770
MAX_BODY = 64 * 1024
MAX_NOTE = 10_000
BOOL_MARKS = ("final_confirmed", "wrong_version")
APPLIED_MARKS = ("curation", "final_confirmed", "people", "wrong_version")  # notes never enter content.json
CSP = ("default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; "
       "base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
RERUN = "pipeline/run.sh"


@dataclass
class Config:
    content: Path
    review: Path
    renditions_dir: Path
    renditions_url: str = paths.DEFAULT_RENDITIONS_URL
    repo_root: Path = field(default=paths.REPO_ROOT)


class MarkError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def withheld_reason(photo: dict):
    """Why a content.json record must not reach the page, or None."""
    f = str(photo.get("file") or "")
    pp = PurePosixPath(f.replace("\\", "/"))
    if pp.is_absolute():
        return "absolute path"
    parts = [x.lower() for x in pp.parts]
    if ".." in parts:
        return "path climbs out of the archive"
    if "research" in parts:
        return "source is in the archive's research folder"
    return None


def _rel(path: Path, root: Path) -> str:
    try:
        return str(Path(path).resolve().relative_to(Path(root).resolve()))
    except ValueError:
        return str(path)


def _webp_sizes(photo: dict, cfg: Config):
    """[(width, url, file)] for every webp rendition content.json lists, smallest first."""
    out = []
    prefix = cfg.renditions_url.rstrip("/") + "/"
    for s in (photo.get("renditions") or {}).get("sizes", []):
        url = s.get("webp") or ""
        if not url.startswith(prefix):
            continue
        f = (Path(cfg.renditions_dir) / url[len(prefix):]).resolve()
        if Path(cfg.renditions_dir).resolve() not in f.parents:
            continue
        out.append((int(s.get("w") or 0), url, f))
    return sorted(out)


def load_doc(cfg: Config) -> dict:
    try:
        return json.loads(Path(cfg.content).read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise MarkError(500, f"{_rel(cfg.content, cfg.repo_root)} not found; run {RERUN} first")
    except json.JSONDecodeError as e:
        raise MarkError(500, f"{_rel(cfg.content, cfg.repo_root)} is not valid JSON: {e}")


def served_photos(doc: dict):
    shown, withheld = [], 0
    for p in doc.get("photos", []):
        if withheld_reason(p):
            withheld += 1
        else:
            shown.append(p)
    return shown, withheld


def photo_view(p: dict, r, cfg: Config) -> dict:
    applied = {
        "curation": p.get("curation") or "candidate",
        "final_confirmed": bool(p.get("final_confirmed")),
        "people": p.get("people") or "",
        "wrong_version": bool(p.get("wrong_version")),
    }
    marks = {k: r[k] for k in review.MARK_COLUMNS} if r else dict(review.DEFAULT_MARKS)
    t = p.get("time") or {}
    local = str(t.get("corrected_local") or "")
    sizes = _webp_sizes(p, cfg)
    present = [(w, url) for w, url, f in sizes if f.is_file()]
    warnings = []
    if marks["people"] == "friends-uncleared" and marks["curation"] != "reject":
        warnings.append("Friends not cleared: the pipeline will stop at validation until this photo is "
                        "marked reject or its people value changes.")
    return {
        "id": p["id"],
        "place": p.get("place", ""),
        "title": p.get("title", ""),
        "trip": p.get("trip", ""),
        "date": local[:10],
        "time": local[11:16],
        "time_corrected": t.get("correction_source") not in (None, "", "none"),
        "file_name": PurePosixPath(str(p.get("file") or "")).name,
        "width": p.get("width"),
        "height": p.get("height"),
        "thumb": present[0][1] if present else None,
        "srcset": ", ".join(f"{url} {w}w" for w, url in present),
        "missing_thumb": None if present else (_rel(sizes[0][2], cfg.repo_root) if sizes else "no webp rendition listed"),
        "same_frame_as": list(p.get("same_frame_as") or []),
        "applied": applied,
        "marks": marks,
        "pending": [k for k in APPLIED_MARKS if marks[k] != applied[k]],
        "warnings": warnings,
    }


def build_state(cfg: Config) -> dict:
    doc = load_doc(cfg)
    try:
        rv = review.read_review(cfg.review)
        review_error = None
    except review.ReviewError as e:
        rv, review_error = review.Review(), str(e)
    shown, withheld = served_photos(doc)
    produced = {p.get("id") for p in doc.get("photos", [])}
    return {
        "photos": [photo_view(p, rv.get(p["id"]), cfg) for p in shown],
        "withheld": withheld,
        "orphan_rows": sorted(pid for pid in rv if pid not in produced),
        "review_error": review_error,
        "review_path": _rel(cfg.review, cfg.repo_root),
        "content_path": _rel(cfg.content, cfg.repo_root),
        "content_generated_at": doc.get("generated_at"),
        "rerun": RERUN,
        "choices": {"curation": list(review.CURATION_ORDER), "people": list(review.PEOPLE_ORDER)},
    }


def _check_changes(changes) -> dict:
    if not isinstance(changes, dict) or not changes:
        raise MarkError(400, "changes must be a non-empty object")
    unknown = sorted(set(changes) - set(review.MARK_COLUMNS))
    if unknown:
        raise MarkError(400, f"unknown field(s) {unknown}; marks are {list(review.MARK_COLUMNS)}")
    out = {}
    for k, v in changes.items():
        if k in BOOL_MARKS:
            if not isinstance(v, bool):
                raise MarkError(400, f"{k} must be true or false")
            out[k] = v
        else:
            if not isinstance(v, str):
                raise MarkError(400, f"{k} must be a string")
            if k == "notes" and len(v) > MAX_NOTE:
                raise MarkError(400, f"note is longer than {MAX_NOTE} characters")
            out[k] = v if k == "notes" else v.strip()
    return out


def save_marks(cfg: Config, pid, changes) -> dict:
    """Apply one photo's changed marks to review.csv. Never touches content.json."""
    if not isinstance(pid, str) or not pid:
        raise MarkError(400, "id must be a photo id")
    changes = _check_changes(changes)
    shown, _ = served_photos(load_doc(cfg))
    photo = next((p for p in shown if p.get("id") == pid), None)
    if photo is None:
        raise MarkError(404, f"no photo {pid!r} on this page")
    with review.review_lock(cfg.review):
        try:
            rows = review.read_rows(cfg.review)[0] if Path(cfg.review).is_file() else []
            for i, row in enumerate(rows, start=2):
                if row["id"].strip():
                    review.parse_marks(row, f"{_rel(cfg.review, cfg.repo_root)}:{i}")
        except review.ReviewError as e:
            raise MarkError(409, f"{e}. Fix that line by hand, then reload; nothing was saved.")
        row = next((r for r in rows if r["id"].strip() == pid), None)
        if row is None:
            row = {**review.pipeline_columns(photo, cfg.repo_root, cfg.renditions_dir),
                   **review.serialise_marks(review.DEFAULT_MARKS)}
            rows.append(row)
        marks = {**review.parse_marks(row, pid), **changes}
        try:
            review.parse_marks(review.serialise_marks(marks), f"mark for {pid}")
        except review.ReviewError as e:
            raise MarkError(400, f"{e}; nothing was saved")
        row.update(review.serialise_marks(marks))
        review.write_rows(cfg.review, rows)
    return build_state(cfg)


class CurationServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, addr, cfg: Config):
        super().__init__(addr, Handler)
        self.cfg = cfg
        port = self.server_address[1]
        self.allowed_hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        self.allowed_origins = {f"http://{h}" for h in self.allowed_hosts}


class Handler(BaseHTTPRequestHandler):
    server_version = "curate"
    sys_version = ""

    def _send(self, status: int, body: bytes, ctype: str):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy", CSP)
        self.end_headers()
        self.wfile.write(body)

    def _json(self, status: int, obj):
        self._send(status, json.dumps(obj, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def _error(self, status: int, message: str):
        self._json(status, {"error": message})

    def _host_ok(self) -> bool:
        return (self.headers.get("Host") or "").lower() in self.server.allowed_hosts

    def do_GET(self):
        if not self._host_ok():
            return self._error(403, "unexpected Host header")
        cfg = self.server.cfg
        path = urlsplit(self.path).path
        try:
            if path in STATIC:
                name, ctype = STATIC[path]
                return self._send(200, (STATIC_DIR / name).read_bytes(), ctype)
            if path == "/api/state":
                return self._json(200, build_state(cfg))
            if path.startswith(cfg.renditions_url.rstrip("/") + "/"):
                shown, _ = served_photos(load_doc(cfg))
                for p in shown:
                    for _, url, f in _webp_sizes(p, cfg):
                        if url == path and f.is_file():
                            return self._send(200, f.read_bytes(), "image/webp")
        except MarkError as e:
            return self._error(e.status, e.message)
        except Exception as e:  # shown on the page and printed here, never swallowed
            traceback.print_exc()
            return self._error(500, f"{type(e).__name__}: {e}")
        return self._error(404, "not found")

    def do_POST(self):
        if not self._host_ok():
            return self._error(403, "unexpected Host header")
        origin = self.headers.get("Origin")
        if origin is not None and origin.lower() not in self.server.allowed_origins:
            return self._error(403, "cross-origin request refused")
        if urlsplit(self.path).path != "/api/marks":
            return self._error(404, "not found")
        if (self.headers.get("Content-Type") or "").split(";")[0].strip().lower() != "application/json":
            return self._error(415, "send application/json")
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = -1
        if length <= 0 or length > MAX_BODY:
            return self._error(413 if length > MAX_BODY else 400, "bad Content-Length")
        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return self._error(400, "body is not JSON")
        if not isinstance(body, dict):
            return self._error(400, "body must be an object")
        try:
            state = save_marks(self.server.cfg, body.get("id"), body.get("changes"))
        except MarkError as e:
            return self._error(e.status, e.message)
        except Exception as e:  # shown on the page and printed here, never swallowed
            traceback.print_exc()
            return self._error(500, f"{type(e).__name__}: {e}")
        return self._json(200, state)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.curate",
                                 description="Local curation page for Jack. Listens on 127.0.0.1 only.")
    ap.add_argument("--content", default=str(paths.DEFAULT_CONTENT_OUT), help="content.json to read (never written)")
    ap.add_argument("--review", default=str(paths.DEFAULT_REVIEW_OUT), help="review.csv to read and write")
    ap.add_argument("--renditions-dir", default=str(paths.DEFAULT_RENDITIONS_DIR))
    ap.add_argument("--renditions-url", default=paths.DEFAULT_RENDITIONS_URL)
    ap.add_argument("--port", type=int, default=DEFAULT_PORT, help=f"default {DEFAULT_PORT}; 0 picks a free port")
    ap.add_argument("--open", action="store_true", help="open the page in the default browser")
    a = ap.parse_args(argv)
    cfg = Config(Path(a.content), Path(a.review), Path(a.renditions_dir), a.renditions_url)
    if not cfg.content.is_file():
        print(f"error: {cfg.content} not found; run {RERUN} first", file=sys.stderr)
        return 2
    try:
        httpd = CurationServer(("127.0.0.1", a.port), cfg)
    except OSError as e:
        print(f"error: cannot listen on 127.0.0.1:{a.port}: {e}", file=sys.stderr)
        return 2
    url = f"http://127.0.0.1:{httpd.server_address[1]}/"
    print(f"curation page: {url}", flush=True)
    print(f"marks are written to {cfg.review}; {cfg.content} changes only when {RERUN} runs again", flush=True)
    if a.open:
        webbrowser.open(url)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
    return 0
