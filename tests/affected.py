"""Which test files have to do with what a branch changed: for the quick look a helper's branch gets at every push (.github/workflows/ci.yml).
The branch where all of them come together, and main, run everything.

    python tests/affected.py BASE       one file a line; the last line is `viewer` if the page's own source changed, `site` if the website's did
"""

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SLOW = 40  # more test files than this and it is no quick look: those named after what changed go first


def picked(changed: list[str], tests: dict[str, str]) -> list[str]:
    """`changed`: paths; `tests`: each test file's name and text. Those that changed, those named after a module that did, then those that name it, the ones that name the most first."""
    names = {Path(p).stem for p in changed if p.startswith("photocopy/") and p.endswith(".py")}
    whole = {p for p in changed if p.startswith("photocopy/") and not p.endswith(".py") and not p.startswith("photocopy/web/")}  # tables and pictures: whoever names the file
    sure = {Path(p).name for p in changed if re.fullmatch(r"tests/test_\w+\.py", p)} | {f"test_{n}.py" for n in names}
    out = sorted(t for t in tests if t in sure)
    rest = {}
    for t, text in tests.items():
        n = sum(bool(re.search(rf"\b(from photocopy import [^\n]*|from photocopy\.|import photocopy\.|photocopy\.sources import [^\n]*)\b{re.escape(m)}\b", text)) for m in names) + sum(Path(p).name in text for p in whole)
        if n and t not in sure:
            rest[t] = n
    return (out + sorted(rest, key=lambda t: (-rest[t], t)))[:max(SLOW, len(out))]


def main(base: str) -> None:
    changed = subprocess.run(["git", "diff", "--name-only", f"{base}...HEAD"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split("\n")
    for t in picked(changed, {p.name: p.read_text() for p in sorted((ROOT / "tests").glob("test_*.py"))}):
        print("tests/" + t)
    for part in ("viewer", "site"):
        if any(p.startswith(part + "/") for p in changed) or part == "viewer" and any(p in ("tests/shaders.mjs", "tests/make_world.py", "tests/faults.mjs", "tests/faults-found.mjs", "tests/grave.mjs") for p in changed):
            print(part)


if __name__ == "__main__":
    main(sys.argv[1])
