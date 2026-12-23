"""Clothes for the figures in the window: sewn as tubes, hung on the crowd's own figure (viewer/public/people/bodies.bin) and let fall.

    python library/make/goods/cut.py            some minutes; what comes of it stays in the cache for figures.py
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[2] / "viewer/tools")]
import folds as F  # noqa: E402
from prints import CACHE  # noqa: E402

AT = CACHE / "cut"
JOBS = {
    "dress": lambda: F.falls("f", 1.36, 0.58, 0.004, 0.105, 120, mass=0.2, bend=0.25, stiff=22, gap=0.006),
    "slip": lambda: F.falls("f", 1.36, 0.36, 0.004, 0.030, 120, mass=0.25, bend=0.15, stiff=20, gap=0.005),
    "skirt": lambda: F.falls("f", 1.02, 0.56, 0.004, 0.085, 80, mass=0.2, bend=0.3, stiff=20, gap=0.007),
    "coat-f": lambda: F.falls("f", 1.36, 0.42, 0.022, 0.045, 110, mass=0.35, bend=2.5, stiff=25, gap=0.012),
    "coat-m": lambda: F.falls("m", 1.36, 0.46, 0.022, 0.030, 110, mass=0.35, bend=2.5, stiff=25, gap=0.012),
    "jacket": lambda: F.slouch("m", 1.43, 0.80, 0.020, 0.010, False, 0.05, 0.06, 0.03, mass=0.3, bend=3.0, stiff=20, gap=0.010, weight=0.5),
    "jumper": lambda: F.slouch("m", 1.43, 0.88, 0.018, 0.035, True, 0.08, 0.10, 0.05, mass=0.3, bend=1.6, stiff=12, gap=0.008, weight=0.2),
    "blouse": lambda: F.slouch("f", 1.43, 0.94, 0.012, 0.035, True, -0.08, 0.10, 0.05, mass=0.2, bend=0.5, stiff=16, gap=0.005, weight=0.2),
    "sleeve-m": lambda: F.sleeve("m", (0.013, 0.012), 0.03, 0.55, mass=0.2, bend=0.6, stiff=12, gap=0.004),
    "sleeve-f": lambda: F.sleeve("f", (0.009, 0.010), 0.03, 0.75, mass=0.2, bend=0.35, stiff=12, gap=0.004),
    "leg-m": lambda: F.trouser("m", (0.012, 0.016, 0.026), 0.030, 0.10, mass=0.3, bend=0.7, stiff=14, gap=0.004),
    "leg-f": lambda: F.trouser("f", (0.006, 0.010, 0.030), 0.020, 0.10, mass=0.25, bend=0.6, stiff=14, gap=0.004),
}

if __name__ == "__main__":
    AT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or JOBS:
        np.save(AT / f"{name}.npy", JOBS[name]()[-1].astype(np.float32))
        print("::", name, "hangs", flush=True)
