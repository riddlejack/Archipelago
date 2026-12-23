"""A world as an old photo shows it: no building is of a make that came later."""
from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace

import numpy as np

from photocopy import buildings, facades as fa


def _street(year):
    rng = np.random.default_rng(3)
    return {fa.choose({}, h, a, where, rng, float(rng.random()), False, True, year).name
            for where in ("nyc", "france", "japan", "se_asia", "us_west") for h in (7, 12, 19, 40, 95) for a in (90, 260, 900) for _ in range(12)}


def test_nothing_newer_than_the_photo():
    late = [n for n in _street(1995) if fa.SINCE.get(n, 0) > 1995]
    assert not late, late
    assert "modern infill" in _street(None)


def test_the_year_is_that_of_the_photos_when_all_are_old():
    w = SimpleNamespace(data={}, when=datetime(2026, 6, 1, tzinfo=timezone.utc))
    assert buildings.era(w) == 2026
    w.data["eras"] = {"a": 1995}
    assert buildings.era(w) == 1995
    w.data["eras"]["b"] = 9999  # and one of today
    assert buildings.era(w) == 2026


def test_old_streets_are_not_all_alike():
    assert len(_street(1935)) > 8
