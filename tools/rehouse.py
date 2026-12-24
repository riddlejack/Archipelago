"""A built world once more with only its houses raised anew, by the code as it is now: a minute instead of a quarter of an hour, for work on buildings.

    python3 tools/rehouse.py worlds/a worlds/b [--parts]

--parts raises what is built by parts as well: bridges, spires, cathedrals, ships and statues, a minute or two more. Everything else in b is a's own files (hard links), so what a new house does to the ground, the roads or the plants is not in it."""
import json
import os
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from photocopy import build, bundle, facing, spans  # noqa: E402
from photocopy.__main__ import load  # noqa: E402


def main(a: Path, b: Path, parts: bool = False) -> None:
    if b.exists():
        sys.exit(f"{b} is there already")
    shutil.copytree(a, b, copy_function=os.link)
    for f in [*b.glob("b_*"), *b.glob("build_*"), *(b.glob("br_*") if parts else ()), b / "world.json"]:
        f.unlink()  # (a link: a keeps its own)
    w, doc, W = load(a), json.loads((a / "world.json").read_text()), bundle.Writer(b)
    build.restand(w)
    facing.dress(w, doc, W.out)
    for f in a.glob("build_*"):
        if not (b / f.name).exists():
            os.link(f, b / f.name)
    doc["buildings"] = bundle._houses(W, w.data["buildings"])
    if parts:
        spans.raise_all(w)
        doc["bridges"] = bundle._spans(w, W)
    (b / "world.json").write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False))
    print(f"{len(w.data['buildings']['spans']):,} houses, {W.bytes / 1e6:.1f} MB")


if __name__ == "__main__":
    names = [q for q in sys.argv[1:] if q != "--parts"]
    if len(names) != 2:
        sys.exit(__doc__)
    main(Path(names[0]), Path(names[1]), "--parts" in sys.argv)
