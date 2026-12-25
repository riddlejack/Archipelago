"""Who is in a place: the weather, the calendar, the people of every country, and where they stand."""

import copy
import json
import math
import re
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import numpy as np
import pytest
import shapely

import place
from photocopy import folk, folk_spots, folk_tables, geo
from photocopy.build import World
from photocopy.raster import Grid
from photocopy.sources import climate
from photocopy.sources.overture import Feature

CONTRACT = (Path(__file__).parent.parent / "viewer" / "src" / "folk.ts").read_text()

# mean temperatures of January and July, looked up city by city, with the height of the station
CITIES = """Algiers 36.8 3.1 50 11.2 25.7;Cairo 30.0 31.2 25 13.6 27.6;Lagos 6.5 3.4 10 27.3 25.3;Nairobi -1.3 36.8 1700 18 15.6;Addis Ababa 9.0 38.7 2350 16 15.5;Cape Town -33.9 18.4 20 20.4 11.9;Johannesburg -26.2 28.1 1750 19.5 10;Dakar 14.7 -17.4 20 22.3 27.7;Timbuktu 16.8 -3.0 262 21.5 32.2;Marrakesh 31.6 -8.0 466 12.2 28.3;Khartoum 15.6 32.5 381 23.2 32.1;Kinshasa -4.3 15.3 300 26 22.2;Antananarivo -18.9 47.5 1280 20.5 14.1;New Delhi 28.6 77.2 216 13.4 29.9;
Mumbai 19.1 72.9 11 23.7 27.6;Kolkata 22.6 88.4 9 20.1 29.1;Bangkok 13.8 100.5 3 27 29;Singapore 1.4 103.8 15 26.8 28.2;Tokyo 35.7 139.7 25 5.2 25;Seoul 37.6 127.0 38 -2.4 24.9;Beijing 39.9 116.4 50 -3.1 26.7;Ulaanbaatar 47.9 106.9 1350 -21.6 18.2;Lhasa 29.6 91.1 3650 -2.1 15.3;Riyadh 24.7 46.7 612 14 36.3;Dubai 25.2 55.3 5 18.7 34.4;Tehran 35.7 51.4 1190 4.7 31.4;Istanbul 41.0 29.0 40 5.7 22.9;Yakutsk 62.0 129.7 100 -38.6 19.5;
London 51.5 -0.1 20 5.2 18.7;Madrid 40.4 -3.7 650 6.5 26.2;Moscow 55.8 37.6 150 -6.5 19.2;Reykjavik 64.2 -21.9 30 -0.5 10.6;New York 40.7 -74.0 10 0.6 24.9;Los Angeles 34.0 -118.2 90 14.4 22.9;San Francisco 37.8 -122.4 20 11.2 16.3;Mexico City 19.4 -99.1 2240 14.6 18.2;Sydney -33.9 151.2 30 23.5 13.4;La Paz -16.5 -68.2 3650 9.3 6.8;Rio de Janeiro -22.9 -43.2 10 26.3 21.3;Lima -12.1 -77.0 150 22.1 16.7;Cusco -13.5 -72.0 3400 12.9 10.8"""


def test_the_weather_of_a_month_is_about_right():
    off = []
    for row in CITIES.replace("\n", "").split(";"):
        name, la, lo, up, jan, jul = re.match(r"(.+?) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)$", row).groups()
        warm = climate.months(float(la), float(lo), float(up))["warm"]
        off += [warm[0] - float(jan), warm[6] - float(jul)]
        assert max(abs(off[-1]), abs(off[-2])) < 4.5, name
    assert np.mean(np.abs(off)) < 1.6


def test_it_rains_where_it_rains():
    """Stations that never report rain must not read as dry ones, and where no gauge stands somebody else must be asked."""
    wet = lambda *at: climate.months(*at)["wet"]
    assert wet(64.13, -21.9, 40).min() > .4 and .5 < wet(60.38, 5.33, 12).mean() < .75, "Reykjavik, Bergen"
    assert .28 < wet(40.78, -73.97, 40).mean() < .45 and .25 < wet(35.69, 139.7, 25).mean() < .45, "New York, Tokyo"
    assert wet(30.05, 31.2, 20).mean() < .08 and wet(-12.05, -77.04, 100).mean() < .12, "Cairo, Lima"
    # no gauge near Kathmandu, and the model smears the Himalaya's winter snow down to it: really a tenth of January's days
    for name, at, dry in (("Mumbai", (19.07, 72.87, 10), .1), ("Kathmandu", (27.7, 85.3, 1330), .3)):
        assert wet(*at)[6] > .55 and wet(*at)[0] < dry, name
    kin = wet(-4.3, 15.3, 280)
    assert kin[6] < .15 and kin[10] > .4, "Kinshasa"


def bare(lat, lon, when, cc="", rc="", town=.6, height=0., near=None):
    """A place with nothing known about it but where it is."""
    w = World(geo.Frame(lat, lon), when, None)
    w.grids, w.origin_elevation = [Grid(512, 64), Grid(4096, 64)], height
    cover = np.full((64, 64), 30, np.uint8)
    cover.ravel()[:int(64 * 64 * 10 ** (town * 1.95 - .45) / 67)] = 50
    w.place, w.data = dict(cc=cc, rc=rc), dict(covers=[cover, cover], near=near or {}, mid={}, weather=None)
    return w


def people(*a, **k):
    return folk.gather(bare(*a, **k))


@pytest.mark.parametrize("rule, days", [
    ("easter+0", "2024-03-31 2025-04-20 2026-04-05"), ("pascha+0", "2024-05-05 2025-04-20 2026-04-12"), ("eid+0", "2024-04-10 2025-03-30 2026-03-20"), ("adha+0", "2024-06-16 2025-06-06 2026-05-27"),
    ("moon:01-21:new", "2024-02-10 2025-01-29 2026-02-17"), ("yomkippur+0", "2024-10-12 2025-10-02 2026-09-21"), ("nth:11:4:4", "2024-11-28 2025-11-27 2026-11-26")])
def test_feasts_fall_when_they_fell(rule, days):
    for d in map(date.fromisoformat, days.split()):
        assert any(folk._falls(rule, d + timedelta(k), 45 if rule[0] in "ea" else 116) for k in (-1, 0, 1)), d  # the moon is seen a day apart from land to land
        assert not any(folk._falls(rule, d + timedelta(k), 45) for k in (-9, 9))


def test_every_country_has_people():
    when = datetime(2025, 5, 14, 9, tzinfo=timezone.utc)
    styles, covers = (set(re.findall(r"'(\w+)'", re.sub(r"//.*", "", CONTRACT.split(f"export const {k} = [")[1].split("] as const")[0]))) for k in ("STYLES", "COVERS"))
    for cc in folk_tables.PEOPLE:
        for c in cc.split():
            q = people(10., 20., when, c)
            assert q.kin and .97 < sum(k["share"] for k in q.kin) < 1.03, c
            for k in q.kin:
                assert len(k["skin"]) == 9 and len(k["hair"]) == 6 and len(k["curl"]) == 4 and len(k["ages"]) == 4 and abs(sum(k["face"]) - 1) < .01
                assert 1.48 < k["tall"][1] < k["tall"][0] < 1.9 and 0 <= k["women"] <= .6
                for who in "fmc":
                    assert set(k["wear"][who]) <= styles and .9 < sum(k["wear"][who].values()) < 1.1, (c, who, k["wear"][who])
                for who in "fm":
                    assert set(k["cover"][who]) <= covers and .9 < sum(k["cover"][who].values()) < 1.1, (c, who)
            assert all(v.shape == (24,) and v.min() >= 0 and v.max() <= 1.0001 for v in q.hours.values())


def test_days_differ():
    t = lambda d, h, off=0: datetime(2025, *d, tzinfo=timezone.utc) + timedelta(hours=h - off)
    riyadh = people(24.63, 46.71, t((10, 17), 12, 3), "SA", town=1)
    assert riyadh.place.rest and riyadh.hours["mosque"].argmax() in (12, 13)
    shut, open_ = people(48.14, 11.58, t((5, 18), 15, 2), "DE", town=.9), people(48.14, 11.58, t((5, 17), 15, 2), "DE", town=.9)
    assert shut.street < .7 * open_.street  # a Sunday in Munich
    dubai = people(25.2, 55.27, t((7, 22), 14, 4), "AE", town=1).hours["street"]
    assert dubai[21] > 2 * dubai[14]
    seville = people(37.39, -5.99, t((8, 13), 16, 2), "ES", town=.9).hours["street"]
    assert seville[21] > 2 * seville[16]
    fast = people(41, 39.7, t((3, 12), 13, 3), "SA", town=.8)
    assert fast.place.fast and fast.hours["meals"][13] < .15 < fast.hours["meals"][18]


def _more_map():
    """What a town by a lake has besides houses."""
    f = lambda g, cls, name=None, **k: Feature(g, dict(id=cls, names=dict(primary=name) if name else None, **{"class": cls}, **k))
    lake = place.LAKE
    return {
        "infrastructure": [f(shapely.Point(-60, 10), "bench"), f(shapely.Point(-54, 12), "bench"), f(shapely.Point(30, -68), "bus_stop"), f(shapely.Point(100, 10), "viewpoint", "The Brow"), f(shapely.LineString([(-150, 120), (-150, 160)]), "pier")],
        "land_use": [f(shapely.box(-130, -45, 100, 60), "park", "Long Meadow"), f(shapely.box(150, 40, 250, 104), "pitch", source_tags=[("sport", "soccer")]), f(shapely.box(20, 100, 80, 160), "plaza", "The Square"),
                     f(shapely.box(-420, -400, -200, -200), "farmland"), f(shapely.box(200, 200, 280, 260), "camp_site", "By the Wood")],
        "land": [f(lake.buffer(14).difference(lake).intersection(shapely.box(-300, 60, 0, 210)), "beach", "Little Strand")],
        "place": [Feature(shapely.Point(x, -52), dict(names=dict(primary=n), basic_category=c, confidence=.9)) for x, n, c in ((-60, "Café Probe", "cafe"), (-16, "Testküche", "restaurant"), (120, "Test Church", "christian_place_of_worship"))],
    }


@pytest.fixture(scope="module")
def town(world):
    w = copy.copy(world)
    w.data, w.receipt, w.credits = dict(world.data), [], dict(world.credits)
    w.data["near"] = {**world.data["near"], **_more_map()}
    w.data["weather"] = dict(place.WEATHER, temperature_2m=24.)
    return w


def test_spots_are_where_people_can_be(town):
    from photocopy.folk_spots import Ground
    q = folk.gather(town)
    land = Ground(town)
    did = {s["do"] for s in q.spots}
    assert {"bench", "wait", "photo", "picnic", "play", "football", "stroll", "camp", "sunbathe", "swim", "fish"} <= did, did
    houses = shapely.unary_union(land.houses)
    road = shapely.LineString([(-400, -74), (110, -74)]).buffer(4)
    for s in q.spots:
        assert s["n"] > 0 and s["hours"] in q.hours
        if "at" in s:
            for x, z, _ in np.reshape(s["at"], (-1, 3)):
                p = shapely.Point(x, z)
                assert not houses.contains(p) and not road.contains(p) and not place.LAKE.buffer(-2).contains(p), (s["do"], x, z)
                assert town.grids[0].contains(x, z, 3)
        elif "area" in s:
            a = shapely.Polygon(np.reshape(s["area"], (-1, 2)))
            assert a.is_valid and len(s["area"]) <= 2 * 24
            assert (a.intersection(place.LAKE).area > .7 * a.area) == (s["do"] in ("swim", "wade", "paddle", "surf")), s["do"]
    for s in q.spots:
        if s["do"] == "fish":  # they look at the water
            for x, z, yaw in np.reshape(s["at"], (-1, 3)):
                if shapely.Point(x, z).distance(place.LAKE) < 4:
                    assert shapely.LineString([(x, z), (x + 12 * np.sin(yaw), z + 12 * np.cos(yaw))]).intersects(place.LAKE)


def test_a_beach_is_dry_where_the_maps_coast_runs_behind_it(town):
    from photocopy.folk_spots import Ground
    w = copy.copy(town)
    n = w.grids[0].n
    w.data = {**town.data, "wet": {0: np.zeros((n, n), bool)}, "near": {**town.data["near"], "water": [Feature(shapely.box(-600, -600, 600, 600), {"subtype": "ocean", "class": "ocean"})]}}
    assert Ground(w).wet.mean() < .5  # that polygon holds the sand and the town behind it


def _moved(town, lat, lon, cc, when, **more):
    """The same ground somewhere else on Earth."""
    w = copy.copy(town)
    w.frame, w.place, w.when = geo.Frame(lat, lon), dict(cc=cc, rc=""), when
    w.data, w.receipt = dict(town.data, near={**town.data["near"], **more}, weather=dict(place.WEATHER, temperature_2m=24.)), []
    return w


def test_a_holy_river_and_a_moroccan_square(town):
    near = town.data["near"]
    ghat = [Feature(shapely.Point(-150, 117), dict(names=dict(primary="Assi Ghat"), basic_category="religious_landmark", confidence=.9))]
    dawn = folk.gather(_moved(town, 25.31, 83.01, "IN", datetime(2025, 11, 5, 1, tzinfo=timezone.utc), place=near["place"] + ghat)).spots
    wade = [s for s in dawn if s["do"] == "wade" and s["hours"] == "temple"]
    assert wade and sum(s["n"] for s in wade) > 1 and any(s["do"] == "sit" for s in dawn)
    assert not [s for s in folk.gather(town).spots if s["hours"] == "temple" and s["do"] == "wade"]
    big = Feature(shapely.box(-130, -45, 100, 60), {"id": "sq", "names": dict(primary="Place"), "class": "plaza"})
    night = folk.gather(_moved(town, 31.63, -7.99, "MA", datetime(2025, 4, 10, 19, tzinfo=timezone.utc), land_use=[big])).spots
    assert [s for s in night if s["do"] == "perform" and s["hours"] == "halqa"]


def test_people_go_where_there_is_much_to_see():
    many = [Feature(shapely.Point(x * 9 - 150, y * 9 - 60), dict(names=dict(primary=f"No {x}{y}"), basic_category=c, confidence=.9)) for x, c in enumerate(["museum", "hotel", "historic_site", "castle"] * 5) for y in range(5)]
    when = datetime(2025, 7, 12, 11, tzinfo=timezone.utc)
    quiet, seen = (people(47.56, 13.65, when, "AT", town=.1, near=dict(place=l)) for l in ([], many))
    assert seen.street > 1.6 * quiet.street and folk.full(seen.place, seen.strangers, seen.fame) > .5 > folk.full(quiet.place, quiet.strangers, quiet.fame)


def test_cold_and_dark_keep_people_in(town):
    w = copy.copy(town)
    w.data = dict(town.data, weather=dict(place.WEATHER, temperature_2m=-4., precipitation=1., snowfall=1.))
    w.when = datetime(2025, 1, 15, 13, tzinfo=timezone.utc)
    q = folk.gather(w)
    did = {s["do"] for s in q.spots}
    assert q.air.snow and not did & {"sunbathe", "swim", "wade", "paddle"}
    assert sum(s["n"] for s in q.spots) < .4 * sum(s["n"] for s in folk.gather(town).spots)


def test_the_wild_is_nearly_empty():
    q = people(23.5, 5.5, datetime(2025, 4, 10, 11, tzinfo=timezone.utc), "DZ", town=0)
    assert q.street <= .3 and not q.spots


def test_other_days_have_others(town):
    """A world made in July knows who would be there in January, and the other way round."""
    d = folk.describe(town)
    of = lambda what: np.sum([s["by"] for s in d["spots"] if s["do"] in what], axis=0)
    assert all(len(s["by"]) == len(folk_spots.WARMTHS) for s in d["spots"])
    lying, chairs, strolling = of(("sunbathe", "swim", "wade")), of(("cafe", "bench")), of(("stroll",))
    assert lying[0] == lying[1] == lying[2] == 0 < lying[3] < lying[4]
    assert chairs[0] < .1 * chairs[3] and strolling[0] > .5 * strolling[3]
    # on the day it was made for both say about the same
    high = folk.gather(town).air.feels.max()
    here, told = sum(s["n"] for s in d["spots"]), sum(np.interp(high, folk_spots.WARMTHS, s["by"]) for s in d["spots"])
    assert abs(here - told) < .15 * here
    assert 0 < d["out"] <= 1 and 0 < d["sit"] <= 1
    ts = (Path(__file__).parent.parent / "viewer/src/folk.ts").read_text()
    assert str(list(folk_spots.WARMTHS)) in ts


def test_the_document(town):
    doc = folk.describe(town)
    assert set(doc) == {"air", "kin", "hours", "street", "day", "out", "sit", "spots"} and set(doc["air"]) == {"feels", "wind", "wet", "sun", "snow"}
    doing = set(re.findall(r"'(\w+)'", re.sub(r"//.*", "", CONTRACT.split("export type Doing =")[1].split(";")[0])))
    assert {s["do"] for s in doc["spots"]} <= doing and {s["hours"] for s in doc["spots"]} <= set(doc["hours"])
    assert {k.get("kin") for k in doc["spots"]} - {None} <= {k["id"] for k in doc["kin"]}
    assert len(doc["spots"]) <= 250 and len(json.dumps(doc)) < 120_000
    assert [r for r in town.receipt if r["part"] == "people"][0]["how"] == "invented"


def test_nobody_goes_about_town_in_bathing_things(town):
    hot = _moved(town, 51.5, -.08, "GB", datetime(2025, 6, 20, 14, tzinfo=timezone.utc))
    hot.data["weather"] = dict(place.WEATHER, temperature_2m=31.)
    doc = folk.describe(hot)
    assert all("beach" not in w for k in doc["kin"] for w in k["wear"].values())
    assert {s["do"] for s in doc["spots"] if s.get("wear") == "beach"} <= {"sunbathe", "swim", "wade", "paddle", "surf", "play", "football", "promenade"}


def test_people_dress_by_the_year_of_the_world(town):
    old, now = _moved(town, 40.72, -73.99, "US", datetime(1995, 10, 14, 20, tzinfo=timezone.utc)), _moved(town, 40.72, -73.99, "US", datetime(2024, 10, 14, 20, tzinfo=timezone.utc))
    assert folk.describe(old)["year"] == 1995 and "usual about 1995" in old.receipt[0]["detail"]
    assert "year" not in folk.describe(now) and "usual now" in now.receipt[0]["detail"]


def test_a_square_fills_up_for_what_goes_on_there(town):
    w = _moved(town, 41.3, 2.1, "ES", datetime(2025, 7, 2, 18, tzinfo=timezone.utc))
    at = lambda x, z: "{:.6f},{:.6f}".format(*w.frame.latlon(x, z))
    w.data["touches"] = [{"gathering": "the final on a big screen", "at": at(50, 130), "toward": at(50, 158), "from": "21:00", "to": "0:15", "people": 3000, "seated": .2, "why": "the paper of the day"},
                         {"gathering": "nobody said when", "at": at(50, 130), "people": 5}]
    one, = folk.describe(w)["throngs"]
    square = shapely.Polygon(np.reshape(one["area"], (-1, 2)))
    assert square.is_valid and square.within(shapely.box(20, 100, 80, 160).buffer(48)) and square.contains(shapely.Point(50, 130))
    assert (one["from"], one["to"], one["n"], one["seated"]) == (21, 24.25, 3000, .2) and abs(one["toward"][1] - 158) < 1
    assert [r["source"] for r in w.receipt if r["part"] == "a gathering"] == ["the paper of the day"]
    assert "throngs" not in folk.describe(town)


def test_broad_steps_before_what_all_look_at_stay_free(town, monkeypatch):
    from photocopy import gatherings, stairs
    square, run = shapely.box(-40, -30, 100, 30), np.stack([np.linspace(0, -20, 60), np.zeros(60)], 1)
    monkeypatch.setattr(stairs, "things", lambda w: [(shapely.box(-20, -25, 0, 25), dict(wide=50, run=(run, None, None))), (shapely.box(60, 28, 64, 30), dict(wide=2, run=(run[::-1], None, None)))])
    low, top, at = gatherings._steps(town, square, (-60, 0))
    assert low.bounds[0] > 0 and low.area > .85 * 100 * 60 and not low.intersects(shapely.box(60.5, 28.5, 63.5, 29.5))
    assert top.within(shapely.box(-40, -25, -20, 25)) and top.contains(shapely.Point(at))
    # nobody clears the square when what they look at is at the foot of the steps
    low, top, _ = gatherings._steps(town, square, (90, 0))
    assert top is None and not low.intersects(shapely.box(-19, -24, -1, 24))


@pytest.mark.parametrize("when, what", [("2025-05-18", "Leo XIV"), ("2025-04-20", "Easter"), ("2025-04-13", "Palm"), ("2025-10-15", "audience"), ("2025-10-12", "Angelus"), ("2025-10-14", None), ("2025-01-15", None)])
def test_what_is_known_to_gather_people(when, what):
    from photocopy import gatherings
    names = [k[8] for k in gatherings.KNOWN if k[0] == gatherings.PETER and gatherings._on(k[3], date.fromisoformat(when), 12.45)]
    assert what in names[0] if what else not names
    assert all(at in {k[0] for k in gatherings.KNOWN} for at in [*gatherings.FLAGS, *gatherings.FRONT])


def test_it_never_fails_a_build():
    w = World(geo.Frame(-45., -140.), datetime(2025, 5, 1, tzinfo=timezone.utc), None)
    assert folk.describe(w) is None and w.receipt[-1]["how"] == "invented"
    assert folk.describe(bare(-45., -140., w.when, town=0))["spots"] == []


def test_one_that_fails_costs_only_itself(town, monkeypatch, capsys):
    from photocopy import folk_spots
    w = copy.copy(town)
    w.receipt = []
    whole = folk.describe(w)["spots"]

    def broken(L, S, p, a, P):
        raise AttributeError("no attribute 'exterior'")

    broken.__name__ = "parks"
    monkeypatch.setattr(folk_spots, "parks", broken)
    left = folk.describe(w)["spots"]
    assert 0 < len(left) < len(whole)
    assert "PEOPLE MISSING, parks" in capsys.readouterr().out and any("some are missing, parks" in r["detail"] for r in w.receipt)


def test_the_valley_has_people(bundle):
    doc = json.loads((bundle / "world.json").read_text())
    assert doc["folk"]["kin"][0]["id"] == "local" and any(r["part"] == "people" and r["how"] == "invented" for r in doc["receipt"])


def test_a_working_harbour_has_people_by_its_boats(town):
    w = copy.copy(town)
    w.receipt = []
    heaps = [(-120., 90.), (-100., 95.), (-80., 100.), (-60., 92.)]
    w.data = {**town.data, "water_sea": [np.zeros((4, 4), bool)], "gear": [dict(what="net", at=(x, 0., z), turn=0., look=1) for x, z in heaps],
              "boats": [dict(at=(x - 6, 0., z + 4), way=(1., 0.), ashore=True) for x, z in heaps] * 5}
    more = [s for s in folk.gather(w).spots if s["do"] == "talk" and any(math.hypot(x - a, z - b) < 14 for x, z, _ in np.reshape(s["at"], (-1, 3)) for a, b in heaps)]
    assert 8 <= sum(s["n"] for s in more) <= 24 and any(s.get("wear") == "work" for s in more)
    w.data["boats"] = w.data["boats"][:2]
    assert not [s for s in folk.gather(w).spots if s.get("wear") == "work" and s["do"] == "talk"]


def test_before_a_great_sight_they_sit_on_the_grass(town, monkeypatch):
    from photocopy import crush
    lawn = shapely.box(-130, -45, 100, 60)
    sitting = lambda: sum(s["n"] for s in folk.gather(copy.copy(town)).spots if s["do"] == "picnic" and shapely.Polygon(np.reshape(s["area"], (-1, 2))).centroid.within(lawn))
    before, spot = sitting(), town.frame.latlon(0, -200)
    monkeypatch.setattr(crush, "KNOWN", [((tuple(float(v) for v in spot),), 40, 2500, .1, "sights", "the great tower", "")])
    assert sitting() > before + 100
    monkeypatch.setattr(crush, "KNOWN", [((tuple(float(v) for v in spot),), 40, 2500, .1, "shops", "the great shop", "")])
    assert sitting() < before + 30  # nobody sits down to look at a shop


def test_a_famous_sight_has_its_visitors(town):
    view = dict(name="The great sight", x=10., z=20., y=1.7, yaw=200., pitch=2., clear=25)

    def seen(**k):
        w = copy.copy(town)
        w.data = dict(town.data, views=[dict(view, **k)])
        return [s for s in folk.gather(w).spots if s["hours"] == "famous"]

    assert not seen()  # only where somebody chose the view
    there = seen(told=True)
    assert sum(s["n"] for s in there) >= 12
    for s in there:
        for x, z, _ in np.reshape(s["at"], (-1, 3)):
            far, ahead = math.hypot(x - 10, z - 20), (x - 10) * math.sin(math.radians(200)) - (z - 20) * math.cos(math.radians(200))
            assert 8 < far < 96 and (ahead < .8 * far or far > 25)


def test_where_the_street_is_the_view_they_stand_in_the_road(town, monkeypatch):
    from photocopy import crush, folk_spots
    assert not [s for s in folk.gather(copy.copy(town)).spots if s.get("road")]
    f = max((f for f in folk_spots.Ground(town).cars if f.geom.length > 60), key=lambda f: -f.geom.distance(shapely.Point(0, 0)))
    ends = [town.frame.latlon(*f.geom.interpolate(s).coords[0]) for s in (5, 55)]
    monkeypatch.setattr(crush, "ROADS", ">".join(f"{lat:.6f},{lon:.6f}" for lat, lon in ends) + " 0 30|the street with the view\n")
    there = [s for s in folk.gather(copy.copy(town)).spots if s.get("road")]
    assert {s["do"] for s in there} == {"photo", "look", "talk"}
    for s in there:
        q = np.reshape(s["at"], (-1, 3))
        assert all(f.geom.distance(shapely.Point(x, z)) < 3.4 for x, z, _ in q) and abs(q[:, 2] - math.pi).max() < .7  # facing north


def test_far_people_have_their_own_trousers_on():
    """Who stands far off is painted from the same row of numbers as who stands near (person-dress.ts), and must take the right one: once it took the shirt's second colour."""
    src = Path(__file__).parents[1] / "viewer/src"
    row = (src / "person-dress.ts").read_text().split("const row = [")[1]
    four = [line.strip() for line in row.splitlines() if line.strip()][3]
    names = re.findall(r"pack\(O\.(\w+)\)", four)
    assert [line.strip() for line in row.splitlines() if line.strip()][5].startswith("cut, low, O.weave,") and "who.row[22]" in (src / "throng.ts").read_text()  # what it knows a pattern by
    far = (src / "throng.ts").read_text()
    for what, name in (("legs", "a"), ("shoe", "shoeHex")):
        assert re.search(rf"{what} = sq\(un\(l3\.{'xyzw'[names.index(name)]}\)\)", far), what


def test_the_table_of_crowded_places_is_sound():
    from photocopy import crush
    assert len(crush.KNOWN) > 150 and len({k[5] + str(k[0]) for k in crush.KNOWN}) == len(crush.KNOWN)
    for at, r, flow, stand, clock, name, _ in crush.KNOWN:
        assert clock in crush.CLOCKS and 10 <= r <= 250 and crush.LEAST * 3600 * crush.SPEED < flow <= 10000 and 0 < stand <= 1.2 and name
        assert all(-90 < lat < 90 and -180 < lon < 180 for lat, lon in at)
        # a square looks full with far fewer than one thinks: only these three are packed from end to end
        assert name in ("Times Square", "Shibuya crossing", "Dotonbori") or r < 60 or stand <= .2, name
        if len(at) > 1:
            (a, b), (c, d) = at
            assert 60 < math.hypot((a - c) * 111e3, (b - d) * 111e3 * math.cos(math.radians(a))) < 1700, name
    assert all(len(v) == 24 and max(v) == 1 for v in crush.CLOCKS.values())
    assert set(crush.SCRAMBLE) <= {k[5] for k in crush.KNOWN}


def test_a_famous_crossing_has_its_crowd_and_a_village_has_none(town):
    from photocopy import crush
    w = _moved(town, 35.6596, 139.7004, "JP", datetime(2026, 6, 18, 9, tzinfo=timezone.utc))
    c = next(c for c in folk.describe(w)["crush"] if c["name"] == "Shibuya crossing")
    assert math.hypot(*c["at"]) < 30 and 1 < c["walk"] < 2.2 and .3 < c["stand"] < .8 and len(c["scramble"]) == 2
    assert any(r["part"] == "a crowd" and "Shibuya" in r["source"] for r in w.receipt)
    assert "crush" not in folk.describe(town)
    # a street: from one end to the other, and thinner when it pours
    q = _moved(town, 48.1381, 11.5700, "DE", datetime(2026, 6, 18, 13, tzinfo=timezone.utc))
    street = next(c for c in folk.describe(q)["crush"] if c["name"] == "Kaufingerstrasse")
    assert len(street["at"]) == 4 and street["walk"] > 1.5
    assert crush._far((0, 5), (-10, 0), (10, 0)) == 5 and crush._far((13, 4), (-10, 0), (10, 0)) == 5


def test_somebody_can_say_how_many_go_by(town):
    w = _moved(town, 41.3, 2.1, "ES", datetime(2025, 7, 2, 16, tzinfo=timezone.utc))
    at = lambda x, z: "{:.6f},{:.6f}".format(*w.frame.latlon(x, z))
    w.data["touches"] = [{"footfall": 4000, "at": at(0, 0), "to": at(0, 120), "standing": .1, "clock": "nights", "why": "the counter by the bridge"}, {"footfall": "many", "at": at(0, 0)}]
    one, = folk.describe(w)["crush"]
    assert one["r"] == 30 and one["at"][3] == pytest.approx(120, abs=1) and one["hours"][21] == 1
    assert [r["source"] for r in w.receipt if r["part"] == "a crowd"] == ["the counter by the bridge"]


def test_an_outline_of_nothing_is_no_place_to_stand():
    from photocopy.folk_spots import ring
    whole = shapely.box(0, 0, 10, 10)
    assert ring(shapely.Polygon()) == [] == ring(shapely.GeometryCollection([shapely.LineString([(0, 0), (5, 0)])]))
    assert ring(shapely.GeometryCollection([whole, shapely.LineString([(0, 0), (5, 0)])])) == ring(whole)


def test_broad_steps_are_sat_on():
    """Steps told in parts, however they are turned and whichever end they are told from, are found with their lowest front and the way down."""
    step = {"is": "block", "of": "stone", "colour": "#aaaaaa", "size": [13, .18, .46], "at": [0, 0, 5.2], "times": {"n": 27, "step": [0, .18, -.385]}}
    top_down = {**step, "at": [0, 26 * .18, 5.2 - 26 * .385], "times": {"n": 27, "step": [0, -.18, .385]}}
    kerb = {**step, "times": {"n": 3, "step": [0, .15, -.4]}}
    ladder = {**step, "times": {"n": 9, "step": [0, .3, -.05]}}
    for part in (step, top_down):
        w = bare(40.758, -73.9855, datetime(2026, 6, 4, 19))
        w.data["touches"] = [{"thing": "steps", "at": "40.758,-73.9855", "turn": 90, "parts": [part, kerb, ladder]}]
        w.height = lambda x, z: (10.,)
        (f,) = folk_spots.flights(w)
        assert abs(f["x"] + 5.43) < .02 and abs(f["z"]) < .02, "turned clockwise, what faced south faces west"
        assert abs(f["yaw"] + np.pi / 2) < .01 and (f["n"], f["wide"]) == (27, 13) and abs(f["y"] - 10.18) < 1e-6
    w.data["touches"][0]["parts"] = [step]
    S, p = folk_spots.Spots(None), SimpleNamespace(clock={}, sit=1., rest=False, full=1., strangers=1.)
    folk_spots.treads(SimpleNamespace(w=w), S, p, None, None)
    (s,) = S.best()
    assert 60 < s["n"] < 110 and s["hours"] in p.clock and len(s["flight"]) == 5, "Times Square's are full when it is"


def test_somebody_serves_behind_a_told_counter():
    front = {"is": "block", "of": "wood", "colour": "#8a6a4a", "size": [4, 1.02, .45], "at": [0, 0, 2], "times": {"n": 2, "step": [6, 0, 0]}}
    top = {"is": "block", "of": "metal", "colour": "#c9ccca", "size": [4.2, .05, .62], "at": [0, 1.02, 2.05], "times": {"n": 2, "step": [6, 0, 0]}}
    w = bare(40.758, -73.9855, datetime(2026, 6, 4, 12))
    w.height = lambda x, z: (10.,)
    w.data["touches"] = [{"thing": "stalls", "at": "40.758,-73.9855", "parts": [front]}]
    assert folk_spots.counters(w) == [], "a planter as high has no thin top"
    w.data["touches"][0]["parts"] = [front, top]
    ((floor, at),) = folk_spots.counters(w)
    assert floor == 10 and len(at) == 2 and all(1.2 < z < 1.6 and abs(yaw) < .01 for _, z, yaw in at), "behind it, looking out over it"
    assert abs(at[1][0] - at[0][0] - 6) < 1.5


def test_nobody_stops_close_under_polished_steel():
    from photocopy import crush
    w = bare(41.88269, -87.62334, datetime(2026, 6, 4, 12))
    w.height, w.note, w.data["touches"] = lambda x, z: (0.,), lambda *a: None, [{"thing": "ball"}]
    with mock.patch.object(crush, "day", lambda *a: 1.), mock.patch("photocopy.things.mirrors", lambda w: [shapely.box(-6, -9, 6, 9)]):
        out = crush.find(w, SimpleNamespace(lat=41.88269, lon=-87.62334), None)
    (q,) = next(c for c in out if c["name"] == "the foot of the Bean")["off"]
    assert max(q[::2]) == 6 and max(q[1::2]) == 9


def test_people_stand_under_an_arch_of_polished_steel_but_not_by_its_feet():
    from photocopy import things
    foot = np.array([[x, y, z] for x in np.arange(-3, 3.1, .5) for y in (0, .9) for z in np.arange(5, 9.1, .5)])
    P = np.vstack([foot, foot * (1, 1, -1), [[x, 6, z] for x in (-6, 6) for z in (-10, 0, 10)]])
    two = things._round_steel(P, shapely.MultiPoint(P[:, [0, 2]]).convex_hull)
    out = lambda x, z: any(q.contains(shapely.Point(x, z)) for q in two)
    assert not out(0, 0) and not out(3, 1) and not out(-9, 0)
    assert out(0, 3) and out(4, 6) and out(8, 9) and not out(0, 15)
    (one,) = things._round_steel(foot, shapely.box(-3, 5, 3, 9))
    assert one.contains(shapely.Point(0, 2)) and not one.contains(shapely.Point(0, 0.5))


def test_visitors_go_up_on_the_terraces_of_an_altar_and_nobody_walks_about_inside_them():
    from photocopy import crush, kit, things
    altar = {"is": "altar", "of": "marble", "colour": "#d6d1c5", "rings": [[20, 2.0], [15, 2.0]], "stairs": [[0, 6.6], [90, 4]]}
    flat = lambda x, z: np.zeros(np.shape(x))
    full = things.in_the_way(things.make(things.check([altar])), flat)
    assert any(np.hypot(x, z) < 2 and r > 12 for x, z, r in full)  # stone all through
    court = [{"is": "wall", "of": "brick", "colour": "#867d70", "from": a, "to": b, "tall": 3, "thick": .4} for a, b in zip([[-9, -9], [9, -9], [9, 9], [-9, 9]], [[9, -9], [9, 9], [-9, 9], [-9, -9]])]
    assert not any(np.hypot(x, z) < 4 for x, z, _ in things.in_the_way(things.make(things.check(court)), flat))  # but not a court under the sky
