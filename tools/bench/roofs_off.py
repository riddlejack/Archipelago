"""Which houses near by stand higher or lower than the laser saw them: raises the houses of a built world and lays every outline under the survey.

    python3 tools/bench/roofs_off.py worlds/chicago [metres, 3]

Told: place, our height, the survey's, and how uneven the roof is there. New towers and torn down ones stay in the list: the survey and the map are not of one year."""

import sys
from pathlib import Path

import numpy as np
import shapely

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from photocopy import build, skyline  # noqa: E402
from photocopy.__main__ import load  # noqa: E402


def main(world: str, far: float = 3.0) -> None:
    w = load(Path(world))
    s, g = w.data["scans"][0], w.grids[0]
    if s is None or not s.measured.any():
        sys.exit("no laser flew there")
    w.data.setdefault("giants", {}) or w.data.update(giants=skyline.giants(w))
    build.restand(w)
    over = s.surface - s.ground
    x, z = g.centres()
    off, n = [], 0
    bent = [q["g"] for q in w.data.get("sheer") or [] if "g" in q] + [r[2] for q in w.data.get("sheer") or [] for r in q.get("rings") or []]
    for poly, high, near in w.data["footprints"]:
        if not near or poly.area < 60 or any(g_.contains(poly.centroid) for g_ in bent):  # (a low foot under a slanted tower's own sheets)
            continue
        r0, c0 = (int(max(v, 0)) for v in g.rc(poly.bounds[0], poly.bounds[1]))
        r1, c1 = (int(v) + 1 for v in g.rc(poly.bounds[2], poly.bounds[3]))
        on = shapely.contains_xy(poly.buffer(-1), x[r0:r1, c0:c1], z[r0:r1, c0:c1]) & np.isfinite(over[r0:r1, c0:c1])
        if on.sum() < 12:
            continue
        n += 1
        h = over[r0:r1, c0:c1][on]
        if abs(float(np.median(h)) - high) > far:
            off.append((high - float(np.median(h)), poly.centroid, high, float(np.median(h)), float(np.subtract(*np.percentile(h, (90, 10))))))
    print(f"{Path(world).name}: {len(off)} of {n} houses are off by more than {far:g} m")
    for d, c, high, seen, rough in sorted(off, key=lambda q: -abs(q[0])):
        lat, lon = map(float, w.frame.latlon(c.x, c.y))
        print(f"  {d:+7.1f}  ours {high:6.1f}  laser {seen:6.1f}  uneven {rough:5.1f}  {lat:.6f},{lon:.6f}")


if __name__ == "__main__":
    main(sys.argv[1], *(float(v) for v in sys.argv[2:3]))
