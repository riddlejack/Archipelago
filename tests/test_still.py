"""The pictures `photocopy still` takes, with a stand-in for the browser that answers as the page would."""

import os
import subprocess
import sys
import time
from pathlib import Path

import pytest

from photocopy import still

PAGE = f'''#!{sys.executable}
import sys
from urllib.parse import parse_qsl, urlsplit
from urllib.request import Request, urlopen
u = urlsplit(sys.argv[-1])
q = parse_qsl(u.query)
assert dict(q)["still"] == "64x40x3" and urlopen(f"http://{{u.netloc}}/world/world.json").read() == b"{{}}"
for i, v in enumerate(v for k, v in q if k == "view"):
    if v == "gone":
        sys.exit()
    urlopen(Request(f"http://{{u.netloc}}/still/{{i}}", b"no such view" if v == "view=9" else b"\\xff\\xd8" + v.encode(), method="POST"))
'''


def test_each_view_comes_back(tmp_path: Path, monkeypatch):
    (tmp_path / "world.json").write_text("{}")
    b = tmp_path / "browser"
    b.write_text(PAGE)
    b.chmod(0o755)
    monkeypatch.setenv("PHOTOCOPY_BROWSER", str(b))
    got = list(still.take(tmp_path, ["photo right=5 up=1.5", "view=9", "at=1,2,3,4,5,48", "gone"], (64, 40), 3, wait=20))
    assert got == [b"\xff\xd8photo right=5 up=1.5", "no such view", b"\xff\xd8at=1,2,3,4,5,48", "the browser gave no picture"]


FALLS_SILENT = f'''#!{sys.executable}
import pathlib, sys, time
from urllib.parse import parse_qsl, urlsplit
from urllib.request import Request, urlopen
u = urlsplit(sys.argv[-1])
say = lambda n, body=b"": urlopen(Request(f"http://{{u.netloc}}/still/{{n}}", body, method="POST"))
times = pathlib.Path(__file__).with_name("times")
times.write_text(times.read_text() + "." if times.exists() else ".")
say("alive")
for i, v in enumerate(v for k, v in parse_qsl(u.query) if k == "view"):
    if v == "heavy" and len(times.read_text()) < 2 or v == "too heavy":
        time.sleep(60)
    say(i, b"\\xff\\xd8" + v.encode())
'''


def test_a_page_that_died_is_opened_again_and_goes_on_where_it_was(tmp_path: Path, monkeypatch):
    (tmp_path / "world.json").write_text("{}")
    b = tmp_path / "browser"
    b.write_text(FALLS_SILENT)
    b.chmod(0o755)
    monkeypatch.setenv("PHOTOCOPY_BROWSER", str(b))
    monkeypatch.setattr(still, "SILENT", 1.5)
    got = list(still.take(tmp_path, ["light", "heavy", "last"], (64, 40), 3, wait=20))
    assert got == [b"\xff\xd8light", b"\xff\xd8heavy", b"\xff\xd8last"]
    got = list(still.take(tmp_path, ["light", "too heavy"], (64, 40), 3, wait=20))
    assert got[0] == b"\xff\xd8light" and "memory" in got[1]


def test_whoever_stops_it_stops_its_browser(tmp_path: Path):
    (tmp_path / "world.json").write_text("{}")
    b = tmp_path / "browser"
    b.write_text(f"#!{sys.executable}\nimport os, pathlib, time\npathlib.Path({str(tmp_path / 'pid')!r}).write_text(str(os.getpid()))\ntime.sleep(60)\n")
    b.chmod(0o755)
    run = subprocess.Popen([sys.executable, "-c", f"from pathlib import Path; from photocopy import still; list(still.take(Path({str(tmp_path)!r}), ['photo'], (64, 40), 3))"],
                           env=os.environ | {"PHOTOCOPY_BROWSER": str(b)}, cwd=Path(__file__).parents[1])
    pid = tmp_path / "pid"
    for _ in range(200):
        if pid.exists() and pid.read_text():
            break
        time.sleep(.05)
    run.terminate()
    assert run.wait(15) == 143
    with pytest.raises(ProcessLookupError):
        os.kill(int(pid.read_text()), 0)


STAYS = f'''#!{sys.executable}
import json, pathlib, sys
from urllib.parse import parse_qsl, urlsplit
from urllib.request import Request, urlopen
u = urlsplit(sys.argv[-1])
at = f"http://{{u.netloc}}/"
times = pathlib.Path(__file__).with_name("times")
q = dict(parse_qsl(u.query, keep_blank_values=True))
assert q["still"] == "64x40x3" and "more" in q and "view" not in q
while True:
    times.write_text(times.read_text() + "." if times.exists() else ".")
    world = urlopen(at + "world/world.json").read()
    while True:
        next = json.loads(urlopen(at + "still/more").read())
        if next.get("again"):
            break
        for i, v in next["views"]:
            if v == "gone":
                times.write_text(times.read_text() + "x")
                sys.exit()
            urlopen(Request(at + f"still/{{i}}", b"no such view" if v == "view=9" else b"\\xff\\xd8" + world + v.encode(), method="POST"))
'''


def test_a_studio_keeps_its_page_and_opens_another_world_in_it(tmp_path: Path, monkeypatch):
    for k in "ab":
        (tmp_path / k).mkdir()
        (tmp_path / k / "world.json").write_text(k)
    b = tmp_path / "browser"
    b.write_text(STAYS)
    b.chmod(0o755)
    monkeypatch.setenv("PHOTOCOPY_BROWSER", str(b))
    s = still.Studio(tmp_path / "a", (64, 40), 3)
    try:
        assert list(s.take(["one", "view=9"], 20)) == [b"\xff\xd8aone", "no such view"]
        assert list(s.take(["two"], 20)) == [b"\xff\xd8atwo"] and (tmp_path / "times").read_text() == "."
        s.show(tmp_path / "b")
        assert list(s.take(["three"], 20)) == [b"\xff\xd8bthree"] and (tmp_path / "times").read_text() == ".."
        got = list(s.take(["four", "gone", "five"], 20))
        assert got[0] == b"\xff\xd8bfour" and "died" in got[1] and len(got) == 2 and (tmp_path / "times").read_text().count("x") == 3  # opened anew twice
        assert list(s.take(["six"], 1, going=lambda: False)) in ([b"\xff\xd8bsix"], ["nobody waits for it any more"])
    finally:
        s.close()
