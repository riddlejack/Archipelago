"""Sand to sea island: the figures Mallorca's people at the lighthouse are drawn from (site/src/islands/sand-to-sea/life.ts
and life-people.ts).

    pipeline/.venv/bin/python -m pipeline.sand_to_sea_people --people PEOPLE.bin

Writes site/public/_islands/sand-to-sea/people.bin: sixteen of the Holy Cities crowd's MakeHuman figures (CC0;
pipeline/holy_cities_people.py makes them, and its header says how and why they are CC0), all eight bodies (men of
about 22, 40, 60 and 72, women of about 22, 35, 55 and 70) in two of the crowd's poses: `rest`, standing easy, which
the cape's standing people and its strollers are drawn from (life-people.ts walks them: their legs swung about the
hips), and `phone`, a phone held up to film, for the people at the balustrades photographing the sea and the
lighthouse. Copied out in the crowd's own format (HCP2, which people.ts loadPeople reads) by the Australia lookout's
subset_people (pipeline/australia_lookout.py), so the island fetches about 840 KB rather than the crowd's 2.2 MB of 42
figures. The crowd's file is gitignored; pass the main checkout's site/public/_islands/holy-cities/people.bin.
Deterministic (a copy of bytes in a fixed order); offline; reads only that file. The figures' sprigs and fronds are the
crowd's own meshes and are not in the file, so a hand that held one is a hand at rest.
"""

import argparse
import sys
from pathlib import Path

from . import paths
from .australia_lookout import subset_people

OUT = paths.REPO_ROOT / "site" / "public" / "_islands" / "sand-to-sea" / "people.bin"
BODIES = ["m22", "m40", "m60", "m72", "w22", "w35", "w55", "w70"]
POSES = ["rest", "phone"]
FIGURES = [f"{b}-{p}" for p in POSES for b in BODIES]


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--people", required=True, help="the crowd's people.bin (site/public/_islands/holy-cities/people.bin of the main checkout)")
    args = p.parse_args(argv)
    subset_people(Path(args.people), FIGURES, out=OUT, note="Mallorca's people at the lighthouse copied out by pipeline/sand_to_sea_people.py")
    return 0


if __name__ == "__main__":
    sys.exit(main())
