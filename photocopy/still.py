"""Pictures of a world, drawn as finely as one likes and saved to files, with no window open.

The page does the drawing (viewer/src/still.ts); this opens it in whatever Chrome, Edge or Chromium the machine has, out of
sight, and takes the pictures back. A machine without a graphics card manages too, at a minute or so a megapixel.
"""

from __future__ import annotations

import http.server
import json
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


def _window(address: str, own: str, size: tuple[int, int], soft: bool) -> subprocess.Popen:
    """A browser out of sight, with a memory of its own, at that address."""
    flags = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] if soft else []
    if hasattr(os, "geteuid") and os.geteuid() == 0:
        flags.append("--no-sandbox")
    return subprocess.Popen([browser(), "--headless=new", f"--user-data-dir={own}", "--no-first-run", "--hide-scrollbars", "--mute-audio", "--disable-background-networking", "--disable-component-update", f"--window-size={size[0]},{size[1]}", *flags, address], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def _shut(run: subprocess.Popen) -> None:
    run.terminate()
    try:
        run.wait(10)
    except subprocess.TimeoutExpired:
        run.kill()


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
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler) as s, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as own:
        threading.Thread(target=s.serve_forever, daemon=True).start()

        def open_from(n: int) -> subprocess.Popen:
            first[0], beat[0] = n, 0.0
            q = urlencode([("world", "world/"), ("still", f"{size[0]}x{size[1]}x{samples}"), *([("webgl", "")] if soft else []), *(("view", v) for v in views[n:])])
            return _window(f"http://127.0.0.1:{s.server_port}/?{q}", f"{own}/{len(opened)}", size, soft)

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
                            _shut(run)
                            run, dead, until = open_from(i), False, time.monotonic() + wait
                yield got.get(i, "the page died while it was drawing, as a rule because the machine ran out of memory: draw fewer at a time, or smaller" if dead else "the browser gave no picture")
        finally:
            _shut(run)
            s.shutdown()
            if here:
                signal.signal(signal.SIGTERM, before)


class Studio:
    """A page that stays open between one picture and the next. Without a graphics card a place takes minutes to open and well under one to draw from another spot."""

    def __init__(self, world: Path, size: tuple[int, int] = (960, 540), samples: int = 4, soft: bool = False):
        self.size, self.samples, self.soft = size, samples, soft
        self.asked: dict[int, str] = {}  # what the page has yet to draw
        self.got: dict[int, bytes | str] = {}
        self.said = threading.Condition()
        self.n = self.sent = self.beat = 0
        self.turn = False  # whether the page has to open what lies there now
        studio = self

        class Handler(serve.Handler):
            def do_GET(self):
                return studio._more(self) if self.path.endswith("/still/more") else super().do_GET()

            def do_POST(self):
                body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
                self.send_response(204)
                self.end_headers()
                studio._heard(self.path.rsplit("/", 1)[-1], body)

        Handler.world = Path(world)
        self.handler = Handler
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        self.server.handle_error = lambda *_: None  # a page that was shut in the middle of an answer
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.own = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.run: subprocess.Popen | None = None
        self.opened = 0

    def _more(self, h) -> None:
        until = time.monotonic() + 20
        with self.said:
            self.beat = time.monotonic()
            while not (self.turn or len(self.asked) > self.sent) and time.monotonic() < until:
                self.said.wait(1)
            some = [] if self.turn else list(self.asked.items())[self.sent:][:1]  # one at a time, so that a later wish need not wait for all of an earlier one
            body = json.dumps({"again": True} if self.turn else {"views": some}).encode()
            self.sent, self.turn = 0 if self.turn else self.sent + len(some), False
        h.send_response(200)
        h.send_header("Content-Type", "application/json")
        h.send_header("Content-Length", str(len(body)))
        h.end_headers()
        h.wfile.write(body)

    def _heard(self, what: str, body: bytes) -> None:
        with self.said:
            self.beat = time.monotonic()
            if what == "broken":
                self.got.update(dict.fromkeys(self.asked, body.decode("utf-8", "replace")))
                self.asked, self.sent = {}, 0
            elif what.isdigit() and self.asked.pop(int(what), None) is not None:
                self.got[int(what)] = body if body[:2] == b"\xff\xd8" else body.decode("utf-8", "replace")
                self.sent = max(self.sent - 1, 0)
            self.said.notify_all()

    def _open(self) -> None:
        if self.run:
            _shut(self.run)
        q = urlencode([("world", "world/"), ("still", f"{self.size[0]}x{self.size[1]}x{self.samples}"), *([("webgl", "")] if self.soft else []), ("more", "")])
        self.opened, self.sent, self.turn, self.beat = self.opened + 1, 0, False, 0
        self.run = _window(f"http://127.0.0.1:{self.server.server_port}/?{q}", f"{self.own.name}/{self.opened}", self.size, self.soft)

    def show(self, world: Path) -> None:
        """Another world, or the same folder built anew. Opened at once, in the browser that is there."""
        with self.said:
            self.handler.world, self.asked, self.sent = Path(world), {}, 0
            self.turn = self.run is not None and self.run.poll() is None
            self.said.notify_all()

    def take(self, views: list[str], wait: float = 1800, going=lambda: True) -> Iterator[bytes | str]:
        """Each view as it is ready, as the other `take` has it. `going` is asked now and then whether anybody still wants them."""
        with self.said:
            mine = list(range(self.n, self.n + len(views)))
            self.n += len(views)
            self.asked.update(zip(mine, views))
            self.said.notify_all()
        again = AGAIN
        if self.run is None or self.run.poll() is not None:
            self._open()
        for k in mine:
            until = time.monotonic() + wait
            with self.said:
                while k not in self.got and time.monotonic() < until and going():
                    self.said.wait(1)
                    if self.run.poll() is not None or self.beat and time.monotonic() - self.beat > SILENT:
                        if not again:
                            break
                        again -= 1
                        self._open()
                if k not in self.got:
                    self.asked, self.sent = {i: v for i, v in self.asked.items() if i not in mine}, 0
                    yield "nobody waits for it any more" if not going() else "the page died while it was drawing, as a rule because the machine ran out of memory: draw fewer at a time, or smaller"
                    return
                got = self.got.pop(k)
            yield got

    def close(self) -> None:
        if self.run:
            _shut(self.run)
        self.server.shutdown()
        self.server.server_close()
        self.own.cleanup()
