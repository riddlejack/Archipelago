"""The quick look a helper's branch gets."""
from affected import SLOW, picked


def test_what_changed_and_whoever_names_it():
    tests = {"test_a.py": "from photocopy import a", "test_b.py": "from photocopy import cliffs, a", "test_c.py": "from photocopy import cliffs", "test_d.py": "open('towns.json')"}
    assert picked(["photocopy/a.py"], tests) == ["test_a.py", "test_b.py"]
    assert picked(["tests/test_c.py", "docs/x.md"], tests) == ["test_c.py"]
    assert picked(["photocopy/data/towns.json", "photocopy/web/app.js"], tests) == ["test_d.py"]
    assert picked(["README.md"], tests) == []


def test_it_stays_quick():
    tests = {f"test_{k}{i}.py": "from photocopy import build" for i in range(50) for k in "ab"}
    assert len(picked(["photocopy/build.py"], tests)) == SLOW
