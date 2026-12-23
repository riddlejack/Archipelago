"""Real places for the boards: photographs, cut as a camera would see them out of Poly Haven's panoramas (CC0).

    python places.py OUT [name ...]
"""

from __future__ import annotations

import math
import os
import sys
import urllib.request
from pathlib import Path

os.environ["OPENCV_IO_ENABLE_OPENEXR"] = "1"
import cv2
import numpy as np
from PIL import Image

CACHE = Path(os.environ.get("SCREENS_CACHE", Path.home() / ".cache/photocopy/screens"))

# name: (panorama, how fine, size, yaw, pitch, degrees across, stops, saturation, contrast, warm(+) or cool(-))
SHOTS = {
    "fire": ("the_sky_is_on_fire", "8k", (1280, 320), 52, 7, 74, -.2, 1.35, 1.15, .02),
    "bund": ("shanghai_bund", "8k", (1280, 320), 40, 5, 62, -.3, 1.2, 1.2, 0),
    "piazza": ("vignaioli_night", "8k", (1152, 576), 150, 6, 74, -.7, 1.2, 1.15, 0),
    "beach": ("umhlanga_sunrise", "8k", (1152, 576), 20, 6, 70, .5, 1.45, 1.15, .06),
    "hills": ("champagne_castle_1", "8k", (1152, 576), -58, 9, 62, -.15, 1.6, 1.25, .05),
    "stage": ("theater_01", "8k", (1152, 576), 0, 16, 92, -.4, 1.2, 1.15, 0),
    "pines": ("misty_pines", "8k", (768, 768), 0, 8, 58, .2, 1.15, 1.25, -.02),
    "ring": ("circus_arena", "8k", (768, 768), 0, 3, 74, -1.0, 1.25, 1.2, -.03),
    "falls": ("blue_grotto", "8k", (576, 1152), -45, 10, 42, .5, 1.25, 1.15, -.02),
}


def panorama(name: str, res: str) -> np.ndarray:
    f = CACHE / "skies" / f"{name}_{res}.hdr"
    if not f.exists():
        f.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(urllib.request.Request(f"https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/{res}/{name}_{res}.hdr", headers={"User-Agent": "Mozilla/5.0"}), timeout=600) as r:
            f.write_bytes(r.read())
    return cv2.imread(str(f), cv2.IMREAD_UNCHANGED)[:, :, ::-1]


def cut(pano: np.ndarray, size, yaw: float, pitch: float, across: float, over: int = 2) -> np.ndarray:
    """What a lens sees that takes in `across` degrees from left to right, `over` times as fine and then brought down."""
    w, h = size[0] * over, size[1] * over
    f = w / 2 / math.tan(math.radians(across) / 2)
    x, y = np.meshgrid(np.arange(w) + .5 - w / 2, h / 2 - np.arange(h) - .5)
    z = np.full_like(x, f)
    p = math.radians(pitch)
    y, z = y * math.cos(p) + z * math.sin(p), z * math.cos(p) - y * math.sin(p)
    lon, lat = np.arctan2(x, z) + math.radians(yaw), np.arctan2(y, np.hypot(x, z))
    H, W = pano.shape[:2]
    u, v = ((lon / (2 * np.pi) + .5) % 1) * W - .5, (.5 - lat / np.pi) * H - .5
    a = cv2.remap(pano, u.astype(np.float32), v.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
    return cv2.resize(np.minimum(np.maximum(a, 0), 60), size, interpolation=cv2.INTER_AREA)


def develop(a: np.ndarray, stops: float, sat: float, contrast: float, warm: float) -> np.ndarray:
    """From light to a picture: the middle to a middle grey, a shoulder that keeps the sun's colour, richer as advertisements are."""
    k = .17 / np.exp(np.log(a.mean(2) + 1e-4).mean()) * 2 ** stops
    a = a * k * np.array([1 + warm, 1, 1 - warm])
    glow = cv2.GaussianBlur(np.maximum(a - 1.2, 0), (0, 0), a.shape[1] / 90)
    a = a + glow * .10
    y = a @ np.array([.2126, .7152, .0722])
    to = y ** contrast * .18 ** (1 - contrast)
    to = to * (1 + to / 16) / (1 + to) * 1.12
    a = a * (to / np.maximum(y, 1e-6))[:, :, None]
    y = to[:, :, None]
    a = np.maximum(y + (a - y) * sat, 0)
    over = np.maximum(a.max(2, keepdims=True), 1)  # what is brighter than the paper goes paler, not another hue
    a = np.where(over > 1, y + (a - y) * np.clip((1 - y) / np.maximum(over - y, 1e-6), 0, 1), a)
    s = np.clip(a, 0, 1)
    s = np.where(s <= .0031308, s * 12.92, 1.055 * s ** (1 / 2.4) - .055)
    fine = s - cv2.GaussianBlur(s, (0, 0), 1.1)
    return (np.clip(s + fine * .45, 0, 1) * 255 + .5).astype(np.uint8)


def main(out: Path, names: list[str]) -> None:
    out.mkdir(parents=True, exist_ok=True)
    res = os.environ.get("RES")
    for n in names or SHOTS:
        pano, fine, size, yaw, pitch, across, stops, sat, contrast, warm = SHOTS[n]
        Image.fromarray(develop(cut(panorama(pano, res or fine), size, yaw, pitch, across), stops, sat, contrast, warm)).save(out / f"{n}.png")


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2:])
