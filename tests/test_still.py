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
