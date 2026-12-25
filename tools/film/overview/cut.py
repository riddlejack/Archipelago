"""Puts the overview film together from what was filmed: python cut.py CUT.json --films DIR --photo PHOTO --strips DIR [--sound WAV] --out FILM.mp4 [--at 1.0,3.2 (stills instead)] [--stand-in]

One change of scene stands out from the hard cuts: the copier's lamp goes over the frame, and what it has passed is the next picture.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image

W, H = 1920, 1080
PAPER = np.array([0xF4, 0xF4, 0xF2], np.uint8)


class Film:
    """Frames of a shot, one after the other; the last one stands if more are asked for."""

    def __init__(self, path: Path, start: int):
        self.p = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-ss", f"{start / 60:.5f}", "-i", str(path), "-f", "rawvideo", "-pix_fmt", "rgb24", "-vf", f"scale={W}:{H}:in_color_matrix=bt709", "-"], stdout=subprocess.PIPE, bufsize=W * H * 3)
        self.i, self.last = start - 1, None

    def frame(self, i: int) -> np.ndarray:
        while self.i < i:
            b = self.p.stdout.read(W * H * 3) if self.p else b""
            self.i += 1
            if len(b) == W * H * 3:
                self.last = np.frombuffer(b, np.uint8).reshape(H, W, 3)
        if self.last is None:
            raise SystemExit("a shot has no frames")
        return self.last

    def close(self) -> None:
        self.p.kill()


def bar(x: float) -> tuple[int, int, np.ndarray]:
    """The lamp's light round column x: a hard white-green core, and what it throws on the paper beside it."""
    a, b = max(0, int(x) - 330), min(W, int(x) + 330)
    d = np.arange(a, b) - x
    core = np.clip(1.0 - (np.abs(d) - 15) / 5, 0, 1)
    throw = 0.55 * np.exp(-np.abs(d) / 46) + 0.16 * np.exp(-np.abs(d) / 130)
    k = np.clip(core + throw * np.clip(1 - np.abs(d) / 330, 0, 1), 0, 1)
    return a, b, k


def shine(f: np.ndarray, x: float) -> None:
    a, b, k = bar(x)
    if b <= a:
        return
    part = f[:, a:b].astype(np.uint16)
    k8 = (k * 256).astype(np.uint16)[None, :, None]
    f[:, a:b] = ((part * (256 - k8) + np.array([0xE9, 0xFF, 0xF0], np.uint16) * k8) >> 8).astype(np.uint8)


def main() -> None:
    ask = argparse.ArgumentParser()
    for n in ("cut",):
        ask.add_argument(n)
    for n in ("films", "photo", "strips", "out"):
        ask.add_argument(f"--{n}", required=True)
    ask.add_argument("--sound")
    ask.add_argument("--at")
    ask.add_argument("--stand-in", action="store_true", help="a gray frame for a shot not filmed yet")
    a = ask.parse_args()
    cut = json.loads(Path(a.cut).read_text())
    fps, n = cut["fps"], round(cut["seconds"] * cut["fps"])
    strips = Path(a.strips)

    pic = Image.open(a.photo).convert("L")
    pic = np.asarray(pic.resize((round(H * pic.width / pic.height), H), Image.LANCZOS))
    sheet = np.empty((H, W, 3), np.uint8)
    sheet[:] = PAPER
    x0 = (W - pic.shape[1]) // 2
    sheet[:, x0 : x0 + pic.shape[1]] = pic[:, :, None]
    card = np.asarray(Image.open(strips / "card.png").convert("RGB"))

    marks = []
    for i, s in enumerate(cut["strips"]):
        whole = np.asarray(Image.open(strips / f"{i}.png").convert("RGB"))
        typed = {}
        if s.get("typed"):
            first = max(len(s.get("keep", "")), 1)
            typed = {j: np.asarray(Image.open(strips / f"{i}-{j}.png").convert("RGB")) for j in range(first, len(s["text"]))}
        marks.append((s, whole, typed))

    shots, open_ = cut["shots"], {}

    def shot(s: dict, i: int) -> np.ndarray:
        if s["name"] == "card":
            return card
        path = Path(a.films) / f"{s['name']}.mp4"
        k = i - round(s["from"] * fps) + round(s.get("into", 0) * fps)
        if not path.exists():
            if not a.stand_in:
                raise SystemExit(f"{path} is missing")
            return np.full((H, W, 3), 120, np.uint8)
        if s["name"] not in open_:
            open_[s["name"]] = Film(path, k)
        return open_[s["name"]].frame(k)

    def picture(i: int) -> np.ndarray:
        t = i / fps
        on = [s for s in shots if round(s["from"] * fps) <= i < round(s["to"] * fps)]
        for name in [q for q in open_ if q not in {s["name"] for s in on}]:
            open_.pop(name).close()
        lamp = next(((at, much) for at, much in cut["lamps"] if at <= t < at + much), None)
        if lamp:
            u = (t - lamp[0]) / lamp[1]
            x = -60 + (W + 120) * (u + 0.09 * np.sin(2 * np.pi * u) * -0.6)  # the carriage gets going and comes to rest
            new = shot(on[-1], i)
            old = sheet if lamp[0] == cut["photo"]["lamp"][0] else shot(on[0], i)
            f, c = old.copy(), int(np.clip(x, 0, W))
            f[:, :c] = new[:, :c]
            shine(f, x)
        else:
            f = (shot(on[-1], i) if on else sheet).copy()
        for s, whole, typed in marks:
            if not s["from"] <= t < s["to"]:
                continue
            m, since = whole, t - s["from"]
            if typed:
                m = typed.get(min(typed) + int(since * 32), whole)
            h, w = m.shape[:2]
            if "at" in s:
                x, y = s["at"]
            else:
                x, y = 0, H - 84 - h - (104 + 10 if s.get("row") else 0)
                if not typed and not s.get("still"):  # fed out from the edge, as paper is
                    w = int(w * min(1.0, 1 - (1 - min(1, since / 0.2)) ** 3))
                    m = m[:, m.shape[1] - w :]
            if w > 0:
                f[y : y + h, x : x + w] = m[:, :w]
        return f

    if a.at:
        out = Path(a.out)
        out.mkdir(parents=True, exist_ok=True)
        for t in map(float, a.at.split(",")):
            for q in open_.values():
                q.close()
            open_.clear()
            Image.fromarray(picture(round(t * fps))).save(out / f"{t:05.2f}.jpg", quality=90)
        return
    go = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(fps), "-i", "-"]
    if a.sound:
        go += ["-i", a.sound, "-c:a", "aac", "-b:a", "256k"]
    tags = "-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv".split()
    go += ["-vf", "scale=out_color_matrix=bt709:out_range=tv", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-maxrate", "40M", "-bufsize", "60M", "-pix_fmt", "yuv420p", *tags, "-movflags", "+faststart", "-t", str(cut["seconds"]), a.out]
    to = subprocess.Popen(go, stdin=subprocess.PIPE)
    for i in range(n):
        to.stdin.write(picture(i).tobytes())
    to.stdin.close()
    raise SystemExit(to.wait())


if __name__ == "__main__":
    main()
