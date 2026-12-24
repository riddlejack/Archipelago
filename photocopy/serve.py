"""A small local server: the built viewer, with one world behind it or a folder of them."""

from __future__ import annotations

import http.server
import json
import sys
from pathlib import Path
from urllib.parse import unquote

from . import atlas

DIST = Path(__file__).parent / "web"


class Handler(http.server.SimpleHTTPRequestHandler):
    world: Path | None = None
    many: Path | None = None
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".webp": "image/webp", ".gzb": "application/octet-stream"}

    def translate_path(self, path):
        p = unquote(path.split("?")[0].split("#")[0])
        if self.world and p.startswith("/world/"):
            root, rest = self.world, p[len("/world/"):]
        elif self.world and p.startswith("/files/") and len(up := self.world.resolve().parents) > 3:  # a world as `publish` lays it out: what it shares with others lies four folders up
            root, rest = up[3] / "files", p[len("/files/"):]
        elif self.many and p.startswith("/worlds/"):
            root, rest = self.many, p[len("/worlds/"):]
        else:
            root, rest = DIST, p.lstrip("/") or "index.html"
        f = (root / rest).resolve()
        return str(f) if root.resolve() in f.parents and f.name != "build.pkl" and f.is_file() else str(root / "missing")

    def do_GET(self):
        if self.many and self.path.split("?")[0] == "/atlas.json":
            body = json.dumps(atlas.index(self.many), ensure_ascii=False).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *a):
        pass


def run(world: Path, port: int):
    if (world / "world.json").is_file():
        Handler.world = world
    elif next(world.glob("*/world.json"), None):
        Handler.many = world
    else:
        sys.exit(f"{world} is not a world, nor a folder of them")
    if not (DIST / "index.html").is_file():
        sys.exit("the viewer is not built: cd viewer && npm ci && npm run build")
    for p in range(port, port + 20):
        try:
            with http.server.ThreadingHTTPServer(("127.0.0.1", p), Handler) as s:
                print(f"{world.name} is at http://127.0.0.1:{p}/  (Ctrl-C to stop)", flush=True)
                s.serve_forever()
        except OSError:
            continue
        except KeyboardInterrupt:
            return
