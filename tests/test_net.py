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
