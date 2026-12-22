"""A small local server: the built viewer, with one world folder behind it."""

from __future__ import annotations

import functools
import http.server
import sys
from pathlib import Path

DIST = Path(__file__).parent.parent / "viewer" / "dist"


class Handler(http.server.SimpleHTTPRequestHandler):
    world = Path(".")

    def translate_path(self, path):
        p = path.split("?")[0].split("#")[0]
        if p.startswith("/world/"):
            root, rest = self.world, p[len("/world/"):]
        else:
            root, rest = DIST, p.lstrip("/") or "index.html"
        f = (root / rest).resolve()
        return str(f) if root.resolve() in f.parents and f.name != "build.pkl" else str(root / "missing")

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *a):
        pass


def run(world: Path, port: int):
    if not (world / "world.json").is_file():
        sys.exit(f"{world} is not a world")
    if not (DIST / "index.html").is_file():
        sys.exit("the viewer is not built: cd viewer && npm ci && npm run build")
    Handler.world = world
    for p in range(port, port + 20):
        try:
            with http.server.ThreadingHTTPServer(("127.0.0.1", p), functools.partial(Handler)) as s:
                print(f"{world.name} is at http://127.0.0.1:{p}/  (Ctrl-C to stop)", flush=True)
                s.serve_forever()
        except OSError:
            continue
        except KeyboardInterrupt:
            return
