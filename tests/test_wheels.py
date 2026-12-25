"""Observation wheels: told in a word, and found on the map."""
import types

import numpy as np
import pytest
import shapely

from photocopy import earth, things, wheels
from photocopy.geo import Frame
from photocopy.sources.overture import Feature

EYE = {"is": "wheel", "of": "metal", "colour": "#e6e9e9", "radius": 67.4, "capsules": 32, "tall": 135, "legs": "back", "stance": [20, 32]}


@pytest.mark.parametrize("part", [EYE, {**EYE, "radius": 75, "legs": "both", "tall": 165}, {**EYE, "radius": 20, "capsules": 24, "tall": 42, "legs": "both"}])
def test_a_wheel_is_as_high_and_as_wide_as_told(part):
    M = things.make(things.check([part]))
    x0, y0, z0, x1, y1, z1 = things.reach(M)
    assert y1 == pytest.approx(part["tall"], abs=.06 * part["radius"]) and x1 == pytest.approx(part["radius"], rel=.03) and x0 == pytest.approx(-x1, rel=.02)
    assert things.weight(M) < wheels.MOST
    P, N, T = np.array(M.P), np.array(M.N), np.array(M.T)
    out = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    assert ((out * N[T[:, 0]]).sum(1) > 0).all()  # every face looks the way its light says


def test_on_one_leg_it_leaves_the_front_free():
    M = things.make([EYE])
    P = np.array([*M.P, *(q for m in M.members for q in (m[:3], m[4:7]))])
    assert P[P[:, 1] < 20][:, 2].max() < 5 and P[:, 2].min() < -60  # nothing before the wheel; ropes far behind it
    assert things.reach(things.make([{**EYE, "legs": "both"}]))[5] > 10


def strip(x, z, long, wide, way):
    a = np.radians(way)
    u, v = np.array([np.sin(a), -np.cos(a)]), np.array([np.cos(a), np.sin(a)])
    return shapely.Polygon([np.array([x, z]) + u * i * long / 2 + v * j * wide / 2 for i, j in ((1, 1), (1, -1), (-1, -1), (-1, 1))])


def world(*buildings, touches=()):
    f = Frame(51.5, -.12)
    fs = [Feature(g, {"id": str(i), "names": {"primary": n}, **p}) for i, (n, g, p) in enumerate(buildings)]
    notes = []
    return types.SimpleNamespace(frame=f, data={"near": {"building": fs, "building_part": [Feature(fs[0].geom, {"building_id": "0"})]}, "touches": list(touches)}, note=lambda *a: notes.append(a), notes=notes)


def test_the_map_s_wheel_stands_as_one_and_no_house():
    w = world(("London Eye", strip(30, 40, 135, 8.6, 7.3), {"height": 136.5, "roof_shape": "round"}), ("Eye Clinic", strip(200, 0, 60, 8, 0), {"height": 50}), ("Wheel House", strip(-90, 0, 30, 6, 0), {"height": 30}))
    assert wheels.find(w) == ["London Eye"]
    assert [f.name for f in w.data["near"]["building"]] == ["Eye Clinic", "Wheel House"] and not w.data["near"]["building_part"]
    t, = w.data["touches"]
    p, = things.check(t["parts"])
    assert p["capsules"] == 32 and p["legs"] == "back" and p["radius"] == pytest.approx(67.3) and t["turn"] == pytest.approx(97.3, abs=.2)
    x, z = w.frame.xz(*map(float, t["at"].split(",")))
    assert (float(x), float(z)) == pytest.approx((30, 40), abs=.2) and w.notes


def test_a_wheel_of_no_fame_is_as_large_as_its_strip():
    w = world(("Riesenrad am Kai", strip(0, 0, 44, 6, 100), {}))
    wheels.find(w)
    p = w.data["touches"][0]["parts"][0]
    assert p["radius"] == pytest.approx(22, abs=.1) and p["tall"] > 44 and p["legs"] == "both"


def test_one_told_by_hand_is_not_doubled():
    eye = ("Centennial Wheel", strip(0, 0, 58, 4, 0), {"height": 59.7, "roof_shape": "round"})
    by_hand = {"thing": "The wheel", "at": "51.5,-0.12", "instead": True, "parts": [{"is": "bar", "of": "metal", "colour": "#ffffff", "from": [0, 0, 0], "to": [0, 9, 0], "wide": 1}]}
    w = world(eye, touches=[by_hand])
    assert not wheels.find(w) and len(w.data["touches"]) == 1 and w.data["near"]["building"]  # his thing says itself what goes
    w = world(eye, touches=[{**by_hand, "parts": [EYE]}])
    assert not wheels.find(w) and len(w.data["touches"]) == 1 and not w.data["near"]["building"]


def test_its_legs_go_with_it():
    """Legs and stage that the map draws as nameless houses in slices are the wheel's; the shop beside them stays."""
    near_by = shapely.box(-6, 5, 6, 30)
    w = world(("London Eye", strip(0, 0, 134, 8, 7), {"height": 136.5, "roof_shape": "round"}), ("", near_by, {"has_parts": True}), ("Tickets", near_by, {"has_parts": True}), ("", near_by, {"has_parts": True}))
    near = w.data["near"]
    near["building_part"] = [Feature(near_by, {"building_id": i, "min_height": 5. * k, "height": 5. * k + 5}) for i, n in (("1", 12), ("2", 12), ("3", 3)) for k in range(n)]
    before = list(near["building"])
    wheels.find(w)
    near["building"] = before  # as when the ships are put back
    wheels.find(w)
    assert len(w.data["touches"]) == 1 and {f.props["id"] for f in near["building"]} == {"2", "3"} and {p.props["building_id"] for p in near["building_part"]} == {"2", "3"}


def test_nonsense_is_refused():
    with pytest.raises((earth.No, ValueError)):
        things.check([{**EYE, "capsules": 900}])
