"""Pictures of a world, drawn as finely as one likes and saved to files, with no window open.

The page does the drawing (viewer/src/still.ts); this opens it in whatever Chrome, Edge or Chromium the machine has, out of
sight, and takes the pictures back. A machine without a graphics card manages too, at a minute or so a megapixel.
"""

from __future__ import annotations

import http.server
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from collections.abc import Iterator
from pathlib import Path
from urllib.parse import urlencode

from . import serve

NAMES = ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome", "msedge", "microsoft-edge", "brave-browser")
PLACES = ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium",
          "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge", "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
          "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
          "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/opt/pw-browsers/chromium")


def browser() -> str:
    """The browser to draw with: PHOTOCOPY_BROWSER if that is set, or the first one found."""
    for b in (os.environ.get("PHOTOCOPY_BROWSER"), *(shutil.which(n) for n in NAMES), *PLACES):
        if b and Path(b).is_file():
            return b
    sys.exit("no Chrome, Edge or Chromium was found; name one in PHOTOCOPY_BROWSER")


def take(world: Path, views: list[str], size: tuple[int, int] = (1920, 1200), samples: int = 24, wait: float = 1800, soft: bool = False, quiet: float = 90) -> Iterator[bytes | str]:
    """Each view as it is ready: a JPEG, or the words of what went wrong with it. `soft` draws with the processor, by WebGL 2."""
    got: dict[int, bytes | str] = {}
    heard = [0.0]  # when the page last said it is alive: one that was killed for want of memory leaves the browser running and says nothing
    more = threading.Condition()

    class Handler(serve.Handler):
        def do_POST(self):
            body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
            n = self.path.rsplit("/", 1)[-1]
            if "/still/" in self.path and n == "alive":
                heard[0] = time.monotonic()
                self.send_response(204)
                self.end_headers()
                return
            ok = "/still/" in self.path and n.isdigit()
            self.send_response(204 if ok else 404)
            self.end_headers()
            if ok:
                with more:
                    got[int(n)] = body if body[:2] == b"\xff\xd8" else body.decode("utf-8", "replace")
                    more.notify()

    Handler.world = Path(world)
    flags = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] if soft else []
    if hasattr(os, "geteuid") and os.geteuid() == 0:
        flags.append("--no-sandbox")
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler) as s, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as own:
        threading.Thread(target=s.serve_forever, daemon=True).start()
        q = urlencode([("world", "world/"), ("still", f"{size[0]}x{size[1]}x{samples}"), *([("webgl", "")] if soft else []), *(("view", v) for v in views)])
        run = subprocess.Popen([browser(), "--headless=new", f"--user-data-dir={own}", "--no-first-run", "--hide-scrollbars", "--mute-audio", "--disable-background-networking", "--disable-component-update", f"--window-size={size[0]},{size[1]}", *flags,
                                f"http://127.0.0.1:{s.server_port}/?{q}"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for i in range(len(views)):
                until, dead = time.monotonic() + wait, False
                with more:
                    while i not in got and run.poll() is None and time.monotonic() < until and not dead:
                        more.wait(1)
                        dead = 0 < heard[0] < time.monotonic() - quiet
                yield got.get(i, "the page died while drawing, most likely for want of memory: close other programs, or ask for a smaller size" if dead else "the browser gave no picture")
        finally:
            run.terminate()
            try:
                run.wait(10)
            except subprocess.TimeoutExpired:
                run.kill()
            s.shutdown()
