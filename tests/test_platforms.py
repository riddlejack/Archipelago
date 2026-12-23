from types import SimpleNamespace as NS

import numpy as np
import pytest
import shapely

from photocopy import kit, platforms


def town(tracks):
    return NS(data={"near": {"segment": [NS(props={"subtype": "rail", "class": "standard_gauge"}, geom=shapely.LineString(t)) for t in tracks]}})


def parts(deck=8.0):
    out = [({"height": deck, "facade_material": "brick"}, shapely.box(-150, -20, 150, 20))] if deck else []
    return out + [({"height": deck + 4.0}, shapely.box(-120, z - 4, 120, z + 4)) for z in (-10, 10)]


TRACKS = [[(-300, z), (300, z)] for z in (-16.5, -3.5, 3.5, 16.5)]


@pytest.mark.parametrize("deck", [8.0, 0.0])
def test_roofs_over_platforms_stand_on_posts(deck):
    kept, s = platforms.sort(town(TRACKS), parts(deck), 5.0)
    assert len(s["roofs"]) == 2 and s["deck"] == deck and len(s["tracks"]) == 4
    assert all(q["height"] <= max(deck, 0) for q, _ in kept)
    if deck:
        assert kept[0][0]["deck"]
    out = kit.Kit()
    trains = platforms.raise_(out, s, "britain", 3)
    assert 0 < trains <= 4
    P = np.asarray(out.P)
    assert P[:, 1].min() >= 5 + deck and P[:, 1].max() <= 5 + deck + 4.5
    assert len(out.C) == len(P) and np.isfinite(np.asarray(out.N)).all()


def test_trains_keep_to_their_tracks():
    _, s = platforms.sort(town(TRACKS), parts(), 0.0)
    out = kit.Kit()
    platforms.raise_(out, s, "", 5)
    P, dark = np.asarray(out.P), np.asarray([c == "#1f2326" for c in out.C])
    assert dark.any()
    assert (np.abs(P[dark][:, 2][:, None] - np.array([-16.5, -3.5, 3.5, 16.5])).min(1) < 1.45).all()


def test_with_no_track_a_station_stays_as_it_was():
    p = parts()
    assert platforms.sort(town([]), p, 0.0) == (p, None)
