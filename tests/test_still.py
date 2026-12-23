"""The pictures `photocopy still` takes, with a stand-in for the browser that answers as the page would."""

import sys
import time
from pathlib import Path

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


def test_a_page_that_died_is_not_waited_for(tmp_path: Path, monkeypatch):
    (tmp_path / "world.json").write_text("{}")
    b = tmp_path / "browser"
    b.write_text(f"""#!{sys.executable}
import sys, time
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
urlopen(Request(f"http://{{urlsplit(sys.argv[-1]).netloc}}/still/alive", b"", method="POST"))
time.sleep(60)
""")
    b.chmod(0o755)
    monkeypatch.setenv("PHOTOCOPY_BROWSER", str(b))
    began = time.monotonic()
    got, = still.take(tmp_path, ["at=1,2,3,4,5,48"], (64, 40), 3, wait=50, quiet=1)
    assert "memory" in got and time.monotonic() - began < 20
