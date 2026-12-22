"""Which animals live where: nothing in the wrong half of the world, the wrong month or the wrong hour."""

import json

import pytest

from photocopy import life

# lat, lon, climate, month, the sun's height, what lies about; what may well be there; what must never be
PLACES = {
    "Snake River": (43.8, -110.6, "steppe", 8, 40, dict(river=.1, open=.8, wood=.3), {"elk", "bison", "pronghorn", "mule deer"}, {"NOT", "red deer", "herring gull", "reindeer"}),
    "Great Ocean Road": (-38.7, 143.1, "temperate", 3, 40, dict(sea=.4, open=.5, wood=.2), {"grey kangaroo", "wallaby"}, {"elk", "herring gull", "bald eagle"}),
    "Hallstatt": (47.6, 13.7, "temperate", 6, 40, dict(lake=.4, wood=.4, crag=.4, open=.2, town=.1), {"chamois", "ibex"}, {"bighorn sheep", "moose"}),
    "Serengeti": (-2.5, 34.9, "tropic", 7, 45, dict(open=1.0), {"plains zebra", "wildebeest", "Thomson's gazelle", "giraffe", "impala"}, {"elk", "cow", "reindeer"}),
    "Abisko, summer": (68.4, 18.8, "alpine", 7, 30, dict(lake=.2, open=.5), {"reindeer", "moose"}, {"red deer", "cow", "pigeon"}),
    "Rome": (41.9, 12.5, "mediterranean", 6, 50, dict(town=.9, river=.03), {"pigeon"}, {"wild goat", "roe deer", "cow", "horse"}),
    "Polder": (52.3, 4.9, "temperate", 5, 45, dict(farm=.6, lake=.05, open=.9), {"cow", "sheep", "horse"}, {"bison", "zebu cattle"}),
    "Mongolia": (47.0, 105.0, "steppe", 7, 50, dict(open=1.0), {"steppe horse", "Mongolian gazelle"}, {"pronghorn", "guanaco"}),
    "Patagonia": (-50.9, -73.0, "steppe", 1, 50, dict(open=.9, lake=.2), {"guanaco"}, {"llama", "elk", "bison"}),
    "Delhi": (28.6, 77.2, "tropic", 12, 35, dict(town=.8), {"pigeon"}, {"chital", "zebu cattle"}),
    "Antarctic Peninsula": (-64.8, -62.9, "alpine", 1, 30, dict(sea=.6), {"penguin"}, {"reindeer", "sheep", "pigeon"}),
    "Sahara": (25.0, 5.0, "desert", 3, 45, dict(bare=1.0, open=.12), {"camel", "oryx"}, {"cow", "mallard"}),
    "South Island": (-44.6, 170.0, "temperate", 1, 50, dict(open=.9, lake=.1, farm=.2), {"sheep", "red deer", "cow"}, {"grey kangaroo", "elk"}),
    "Tibet": (31.0, 91.0, "alpine", 7, 50, dict(open=1.0), {"yak"}, {"camel", "bison"}),
}


@pytest.mark.parametrize("where", PLACES)
def test_the_kinds_belong(where):
    *at, some, none = PLACES[where]
    seen = [s["name"] for seed in range(12) for s in life.choose(*at, seed=seed)]
    assert set(seen) & some
    assert not set(seen) & none
    assert any(s["plan"] == "bird" for s in life.choose(*at, seed=1))


def test_the_year_turns_the_other_way_down_there():
    """Antlers fall in the north's early spring, which is the south's early autumn."""
    stag = lambda lat, lon, m: [s["male"].get("horns") for seed in range(30) for s in life.choose(lat, lon, "temperate", m, 40, dict(open=1.0), seed=seed) if s["name"] == "red deer"]
    assert set(stag(57, -4, 10)) == {"elk"} and set(stag(57, -4, 3)) == {None}
    assert set(stag(-44.6, 169, 4)) == {"elk"} and set(stag(-44.6, 169, 10)) == {None}


def test_nobody_is_out_of_season_or_up_too_late():
    fly = lambda lat, m, sun, rain=0.0: {(s["name"], s.get("air")) for seed in range(20) for s in life.choose(lat, 10, "temperate" if abs(lat) < 60 else "boreal", m, sun, dict(farm=.4, open=.9, lake=.1), rain, seed)}
    summer, winter = {n for n, _ in fly(50, 6, 50)}, {n for n, _ in fly(50, 1, 15)}
    assert {"barn swallow", "swift"} & summer and not {"barn swallow", "swift", "white stork"} & winter
    assert any(a == "soar" for _, a in fly(50, 6, 50))
    assert all(a is None for _, a in fly(50, 6, -20)), "nothing flies in the dark"
    assert not any(a == "soar" for _, a in fly(50, 6, 50, 2.0)), "no thermals in the rain"


@pytest.mark.parametrize("lat,lon,want", [(43.8, -110.6, "NA"), (64.1, -21.9, "EU"), (-50.9, -73, "LA"), (-38.7, 143.1, "AU"), (-44.6, 170, "NZ"), (28.6, 77.2, "IN"), (-2.5, 34.9, "AF"), (35.7, 139.7, "EA"), (-65, -63, "AN"), (30, 31, "ME"), (1.3, 103.8, "SE"), (21.3, -157.8, "OC")])
def test_regions(lat, lon, want):
    assert life.region(lat, lon) == want


def test_every_kind_is_fit_to_draw():
    names = [(s["name"], s["months"]) for s in life.SPECIES]  # a gull or a ptarmigan has a summer and a winter dress
    assert len(names) == len(set(names))
    for s in life.SPECIES:
        assert .1 < s["size"] < 3.3 and 1 <= s["group"][0] <= s["group"][1] <= 24
        for part in life._dress({k: v for k, v in s["dress"].items() if isinstance(v, str)}).values():
            assert all(0 <= v <= .9 for v in part), s["name"]


def test_the_whole_earth_has_something():
    assert not life.choose(-75, 0, "alpine", 6, 40, dict(bare=1.0), seed=5), "but not the ice in midwinter"
    for lat in range(-55, 80, 10):
        for lon in range(-180, 180, 20):
            for kind in ("temperate", "tropic", "desert", "alpine"):
                got = life.choose(lat, lon, kind, 6, 40, dict(open=.8, sea=.2), seed=5)
                assert got, (lat, lon, kind)
                assert sum(s["count"] for s in got) <= 100


def test_a_world_says_it_made_them_up(world, bundle):
    doc = json.loads((bundle / "world.json").read_text())
    assert doc["life"]["species"] and doc["life"] == json.loads(json.dumps(world.data["life"]))
    assert [r["how"] for r in world.receipt if r["part"] == "animals"] == ["invented"]
    assert life.choose(43.8, -110.6, "steppe", 8, 40, dict(open=1.0), seed=4) == life.choose(43.8, -110.6, "steppe", 8, 40, dict(open=1.0), seed=4)
