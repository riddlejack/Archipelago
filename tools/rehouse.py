"""A built world once more with only its houses raised anew, by the code as it is now: a minute instead of a quarter of an hour, for work on buildings.

    python3 tools/rehouse.py worlds/a worlds/b [--parts] [--place earth/CELL/NAME/place.json ...]

--place takes what place files say of their houses as it is now, instead of as it was when a was built.
--parts raises what is built by parts as well: bridges, spires, cathedrals, ships and statues, a minute or two more. Everything else in b is a's own files (hard links), so what a new house does to the ground, the roads or the plants is not in it."""
import json
import os
import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from photocopy import bridges, build, bundle, facing, screens, skyline, spans, things, touches  # noqa: E402
from photocopy.__main__ import load  # noqa: E402


def main(a: Path, b: Path, parts: bool = False, places: list[str] | None = None) -> None:
    if b.exists():
        sys.exit(f"{b} is there already")
    shutil.copytree(a, b, copy_function=os.link)
    for f in [*b.glob("b_*"), *b.glob("build_*"), *(b.glob("br_*") if parts else ()), b / "world.json"]:
        f.unlink()  # (a link: a keeps its own)
    w, doc, W = load(a), json.loads((a / "world.json").read_text()), bundle.Writer(b)
    if places:
        said = [t for f in places for t in json.loads(Path(f).read_text())["touches"] if "house" in t]
        w.data["touches"] = [t for t in w.data.get("touches") or [] if "house" not in t] + said
        print(f"{len(said)} houses told by {', '.join(places)}" if touches.houses(w) else "nothing said there is about a house here")
    if "giants" not in w.data:
        w.data["giants"] = skyline.giants(w)
    build.restand(w)
    facing.dress(w, doc, W.out)
    for f in a.glob("build_*"):
        if not (b / f.name).exists():
            os.link(f, b / f.name)
    doc["buildings"] = bundle._houses(W, w.data["buildings"])
    if lit := [*(w.data.get("screens") or []), *things.screens(w)]:  # what hangs on them
        doc["screens"] = [[round(float(v), 2) for v in q] for q in lit]
        doc["screens_first"] = screens.seen(w, lit)
    if parts:
        for deck in w.data.get("bridges") or []:  # (a world made before the towers' own places were known)
            for name, _, how in bridges.FAMOUS:
                if "stand" in how and re.search(name, (deck.name or "").lower()):
                    deck.more["stand"] = how["stand"]
                    bridges._stand(w, deck)
        spans.raise_all(w)
        doc["bridges"] = bundle._spans(w, W)
    (b / "world.json").write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False))
    print(f"{len(w.data['buildings']['spans']):,} houses, {W.bytes / 1e6:.1f} MB")


if __name__ == "__main__":
    import argparse
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("a", type=Path)
    p.add_argument("b", type=Path)
    p.add_argument("--parts", action="store_true")
    p.add_argument("--place", nargs="+")
    q = p.parse_args()
    main(q.a, q.b, q.parts, q.place)
