"""Great buildings of a finished world that the page raises by rule: which outlines are taken out of the houses' hands, and what their records say."""
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import byrule


@pytest.fixture
def town(monkeypatch):
    monkeypatch.setattr(byrule, "ON", True)
    monkeypatch.setattr(byrule, "known", lambda lat, lon: [dict(lat=0, lon=0, known=dict(kind="church", name="St Martin", styles=["Gothic architecture"], year=1240))])
    frame = SimpleNamespace(lat=47.9, lon=2.1, xz=lambda a, b: (30.0, 0.0), latlon=lambda x, z: (47.9, 2.1))
    w = SimpleNamespace(frame=frame, place=dict(cc="FR"), data=dict(near=dict(segment=[])), notes=[], height=lambda x, z: np.asarray(x) * 0.05)
    w.note = lambda *a: w.notes.append(a)
    row = lambda i, x0, z0, x1, z1, **p: (dict(id=i, **p), shapely.box(x0, z0, x1, z1), True, None)
    return w, [row("a", 20, -9, 64, 9, what="church"), row("b", 20, -4, 28, 4, part=True, height=40), row("c", 70, -5, 80, 5), row("d", 200, 0, 240, 20, what="church")]


def test_a_church_goes_into_the_papers(town):
    w, raw = town
    left = byrule.take(w, raw, {"d": {}})
    assert [r[0]["id"] for r in left] == ["c", "d"]  # (somebody has told of the second church)
    [g] = w.data["great"]
    assert (g["x"], g["z"], g["fine"]) == (42, 0, 2) and g["y"] == pytest.approx(2.32, abs=.9) and g["deep"] >= 1
    s = g["site"]
    r = np.array(s["rings"][0]).reshape(-1, 2)
    assert ((r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1]).sum()) > 0  # +x turns to +z
    assert s["known"]["year"] == 1240 and s["pieces"][0]["high"] == 40 and len(s["round"]) == 1 and w.notes[0][1] == "invented"


def test_nothing_changes_while_it_is_off(town, monkeypatch):
    w, raw = town
    monkeypatch.setattr(byrule, "ON", False)
    assert byrule.take(w, raw, {}) is raw and "great" not in w.data
