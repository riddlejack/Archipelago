from types import SimpleNamespace

import pytest

from photocopy import lanes, road_tables, traffic_tables


def street(c, wide, way=0):
    said = [{"access_type": "denied", "when": {"heading": "backward" if way > 0 else "forward"}}] if way else []
    return SimpleNamespace(props={"class": c, "fits": wide, "access_restrictions": said}, geom=None)


@pytest.mark.parametrize("cc", ["US", "GB", "JP", "IT", "IN", "KE", "NL"])
@pytest.mark.parametrize("c", ["primary", "tertiary", "residential", "service"])
@pytest.mark.parametrize("wide", [2.8, 4.5, 6.0, 8.0, 11.0, 17.0, 24.0])
def test_a_section_fills_the_street_and_each_keeps_to_its_side(cc, c, wide):
    t = traffic_tables.traffic(cc)
    for way in (0, 1, -1):
        for town in (True, False):
            for u in (.1, .5, .9):
                x = lanes.section(street(c, wide, way), t, town, lambda n: (u + .37 * n) % 1)
                assert x[0][0] == pytest.approx(-wide / 2, abs=.02) and x[-1][1] == pytest.approx(wide / 2, abs=.02)
                assert all(b[0] == pytest.approx(a[1], abs=.02) for a, b in zip(x, x[1:]))
                driven = [q for q in x if q[2] in ("cars", "bus")]
                assert driven and all(q[1] - q[0] > 2.3 for q in driven)
                if way:
                    assert {q[3] for q in driven} == {way}
                else:
                    keep = -1 if t.left else 1
                    for q in driven:
                        assert q[3] == 0 or q[3] == keep * (1 if q[0] + q[1] > sum(sum(p[:2]) for p in driven) / len(driven) else -1)


def test_every_country_has_a_look_and_traffic():
    for cc in road_tables.LOOKS:
        assert road_tables.look(cc).tar[0] > 0
        assert abs(sum(traffic_tables.traffic(cc).bodies.values()) - 1) < .01


def test_a_city_is_known_by_any_name_its_place_has():
    w = SimpleNamespace(place={"cc": "US", "rc": "US-NY", "locality": "Manhattan", "county": "New York County"})
    assert lanes.traffic(w).livery["taxi"][0][1] == "yellow"
