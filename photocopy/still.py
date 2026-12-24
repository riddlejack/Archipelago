"""Pictures of a world, drawn as finely as one likes and saved to files, with no window open.

The page does the drawing (viewer/src/still.ts); this opens it in whatever Chrome, Edge or Chromium the machine has, out of
sight, and takes the pictures back. A machine without a graphics card manages too, at a minute or so a megapixel.
"""

from __future__ import annotations

import http.server
import os
import shutil
import signal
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


SILENT, AGAIN = 120, 2  # seconds without a sign of life from the page after which it is dead (as a rule for want of memory), and how often it is opened anew


def take(world: Path, views: list[str], size: tuple[int, int] = (1920, 1200), samples: int = 24, wait: float = 1800, soft: bool = False) -> Iterator[bytes | str]:
    """Each view as it is ready: a JPEG, or the words of what went wrong with it. `soft` draws with the processor, by WebGL 2."""
    got: dict[int, bytes | str] = {}
    beat, first = [0.0], [0]  # when the page was last heard of, and which of the views is the first it was opened for
    more = threading.Condition()

    class Handler(serve.Handler):
        def do_POST(self):
            body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
            n = self.path.rsplit("/", 1)[-1]
            ok = "/still/" in self.path and (n.isdigit() or n == "alive")
            self.send_response(204 if ok else 404)
            self.end_headers()
            if n == "alive":
                beat[0] = time.monotonic()
            elif ok:
                with more:
                    got[first[0] + int(n)] = body if body[:2] == b"\xff\xd8" else body.decode("utf-8", "replace")
                    more.notify()

    Handler.world = Path(world)
    flags = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] if soft else []
    if hasattr(os, "geteuid") and os.geteuid() == 0:
        flags.append("--no-sandbox")
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler) as s, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as own:
        threading.Thread(target=s.serve_forever, daemon=True).start()

        def open_from(n: int) -> subprocess.Popen:
            first[0], beat[0] = n, 0.0
            q = urlencode([("world", "world/"), ("still", f"{size[0]}x{size[1]}x{samples}"), *([("webgl", "")] if soft else []), *(("view", v) for v in views[n:])])
            return subprocess.Popen([browser(), "--headless=new", f"--user-data-dir={own}/{len(opened)}", "--no-first-run", "--hide-scrollbars", "--mute-audio", "--disable-background-networking", "--disable-component-update", f"--window-size={size[0]},{size[1]}", *flags,
                                     f"http://127.0.0.1:{s.server_port}/?{q}"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

        def end(run: subprocess.Popen) -> None:
            run.terminate()
            try:
                run.wait(10)
            except subprocess.TimeoutExpired:
                run.kill()

        opened: list[int] = []
        # whoever stops this program stops its browser too, which would draw on for nobody with gigabytes in hand
        here = threading.current_thread() is threading.main_thread()
        before = signal.signal(signal.SIGTERM, lambda *_: sys.exit(143)) if here else None
        run = open_from(0)
        try:
            for i in range(len(views)):
                until, dead = time.monotonic() + wait, False
                with more:
                    while i not in got and run.poll() is None and time.monotonic() < until:
                        more.wait(1)
                        # the browser goes on without the page when the machine kills that for its memory, and says nothing
                        if dead := i not in got and beat[0] > 0 and time.monotonic() - beat[0] > SILENT:
                            if len(opened) == AGAIN:
                                break
                            opened.append(i)
                            end(run)
                            run, dead, until = open_from(i), False, time.monotonic() + wait
                yield got.get(i, "the page died while it was drawing, as a rule because the machine ran out of memory: draw fewer at a time, or smaller" if dead else "the browser gave no picture")
        finally:
            end(run)
            s.shutdown()
            if here:
                signal.signal(signal.SIGTERM, before)
