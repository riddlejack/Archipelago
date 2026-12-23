"""Real rock for the rock library: scans from Poly Haven (polyhaven.com, all of them CC0), brought to the library's form.

    python -I library/make/stone_scan.py marble_cliff_05 --look DIR   a lit picture of one, to choose by

A scan gives a colour, a height picture without a scale and a picture of which way the face looks. The scale comes out of the two: the height is
as deep as makes its slopes those that the other shows."""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from stone_kit import F, Slab  # noqa: E402

HELD = Path(tempfile.gettempdir()) / "photocopy-scans"


def fetch(name: str, res: str = "2k") -> tuple[dict[str, Path], float]:
    """The pictures of a scan, held between runs, and the metres it covers."""
    HELD.mkdir(exist_ok=True)

    def get(url, to):
        if not to.exists():
            part = to.with_suffix(".part")
            subprocess.run(["curl", "-sSfL", "-m", "180", "-o", str(part), url], check=True)
            part.rename(to)
        return to
    files = json.loads(get(f"https://api.polyhaven.com/files/{name}", HELD / f"{name}.files.json").read_text())
    info = json.loads(get(f"https://api.polyhaven.com/info/{name}", HELD / f"{name}.info.json").read_text())
    out = {k: get(files[k][res][e]["url"], HELD / f"{name}-{k}-{res}.{e}") for k, e in (("Diffuse", "jpg"), ("Displacement", "png"), ("nor_gl", "png" if "png" in files["nor_gl"][res] else "jpg"))}
    return out, info["dimensions"][0] / 1000


def picture(path: Path) -> np.ndarray:
    import cv2
    a = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
    a = a.astype(F) / (65535 if a.dtype == np.uint16 else 255)
    return a[..., 2::-1] if a.ndim == 3 else a


def small(a: np.ndarray, n: int) -> np.ndarray:
    k = a.shape[0] // n
    return a if k <= 1 else a[: n * k, : n * k].reshape(n, k, n, k, -1).mean((1, 3)).squeeze()


def scan(name: str, n: int = 1024, res: str = "2k", even: float = .5, turn: int = 0, grey: float = 0.0):
    """Height in metres, linear colour, slope along and up it, as a `Slab` of its own size. `even` takes that much of its broad stains out, or
    a wall would show where the square repeats. `turn` lays it over by quarters, anticlockwise, `grey` takes that much of its colour away."""
    files, metres = fetch(name, res)
    s = Slab(n, metres, 1)
    col = np.maximum(small(picture(files["Diffuse"]), n), .02)
    col = np.where(col <= .04045, col / 12.92, ((col + .055) / 1.055) ** 2.4).astype(F)
    z = picture(files["Displacement"])
    z = small(z if z.ndim == 2 else z[..., 0], n)
    nor = small(picture(files["nor_gl"]), n) * 2 - 1
    up = np.maximum(nor[..., 2], .12)
    gx, gy = -nor[..., 0] / up, -nor[..., 1] / up
    for _ in range(turn % 4):
        z, col, gx, gy = np.rot90(z), np.rot90(col), -np.rot90(gy), np.rot90(gx)
    # deep enough that its slopes are the scan's, judged where they are neither flat nor a sheer edge
    hx, hy = s.slope(z)
    x, y = np.r_[hx.ravel(), hy.ravel()], np.r_[gx.ravel(), gy.ravel()]
    m = np.abs(y) < 1.5
    deep = float((x[m] * y[m]).sum() / max((x[m] ** 2).sum(), 1e-12))
    kin = float(np.corrcoef(x[m], y[m])[0, 1])
    broad = s.blur(col, metres / 7)
    col = col / (broad / broad.mean((0, 1))) ** even
    plain = (col / col.mean((0, 1))) @ np.array([.21, .72, .07], F)
    col = col * (1 - grey) + plain[..., None] * col.mean((0, 1)) * grey
    return s, z * deep, col, (gx, gy), dict(metres=metres, deep=deep * float(np.ptp(z)), kin=kin)


if __name__ == "__main__":
    from PIL import Image
    from stone_kit import lit
    i = sys.argv.index("--look")
    for q in sys.argv[1:i]:
        s, h, col, _, said = scan(q)
        print(q, said, "mean", col.mean((0, 1)).round(3), flush=True)
        Image.fromarray(lit(s, h, col * .33 / col.mean(), exposure=.6)).save(Path(sys.argv[i + 1]) / f"{q}.jpg", quality=92)
