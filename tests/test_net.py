"""A source that keeps saying it is busy does not hold a build up for long."""

import pytest

from photocopy import net


def test_patience_with_a_busy_host_runs_out(monkeypatch):
    slept, asked = [], []

    class Busy:
        def get(self, url, **k):
            asked.append(url)
            return type("R", (), {"status_code": 429, "headers": {"Retry-After": "30"}})()

    monkeypatch.setattr(net, "session", lambda: Busy())
    monkeypatch.setattr(net, "_waited", {})
    monkeypatch.setattr(net.time, "sleep", slept.append)
    for i in range(12):
        with pytest.raises(net.Unavailable):
            net.get(f"https://busy.example/{i}", cache=False)
    assert sum(s for s in slept if s == 30) <= net.PATIENCE and len(asked) < 20


def test_a_piece_of_a_large_file(monkeypatch, tmp_path):
    """A server that answers with all of a file of gigabytes is not listened to, and what was kept of a file that is still being
    written does not outlive its layout."""
    asked, codes = [], [200, 206, 206, 206]

    class Host:
        def get(self, url, **k):
            code = codes[len(asked)]
            asked.append(k)

            def body(size):
                assert code == 206, "read the whole file"
                yield b"%04d" % len(asked)
            return type("R", (), {"status_code": code, "headers": {"Content-Length": "4"}, "iter_content": lambda self, size: body(size), "content": property(lambda self: next(body(1)))})()

    monkeypatch.setattr(net, "session", lambda: Host())
    monkeypatch.setattr(net, "cache_path", lambda name: tmp_path / name.replace("/", "_").replace(":", "_"))
    monkeypatch.setattr(net.time, "sleep", lambda s: None)
    assert net.piece("https://a.example/f", 0, 4) == b"0002" == net.piece("https://a.example/f", 0, 4)
    assert net.piece("https://a.example/f", 0, 4, state="later") == b"0003" == net.piece("https://a.example/f", 0, 4, state="later")
    assert net.piece("https://a.example/f", 0, 4, state=None) == b"0004" and all(k["stream"] for k in asked)


def test_a_host_that_never_answers_is_given_up(monkeypatch):
    import requests
    asked = []

    class Dead:
        def get(self, url, **k):
            asked.append(url)
            raise requests.ReadTimeout("Read timed out.")

    monkeypatch.setattr(net, "session", lambda: Dead())
    monkeypatch.setattr(net, "_silent", {})
    monkeypatch.setattr(net.time, "sleep", lambda s: None)
    for i in range(20):
        with pytest.raises(net.Unavailable):
            net.piece(f"https://dead.example/{i}", 0, 1000 + i)
    assert len(asked) == net.SILENT
    net.rested("dead.example")
    with pytest.raises(net.Unavailable):
        net.get("https://dead.example/again", cache=False)
    assert len(asked) > net.SILENT
