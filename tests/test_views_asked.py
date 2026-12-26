"""What somebody asked for by giving its very spot is what the first look shows (photocopy/views.py)."""

from datetime import datetime, timezone

import numpy as np
import pytest
import shapely

from photocopy import build, geo, raster, views
from photocopy.sources.overture import Feature


def feature(cls, geom, name, **p):
    return Feature(geom, {"class": cls, "names": {"primary": name}, **p})


@pytest.fixture
def square():
    """A square 80 m wide among houses 20 m high, with a fountain against its northern side."""
    g = raster.Grid(400, 800)
    X, Z = g.centres()
    w = build.World(frame=geo.Frame(41.9, 12.48), when=datetime(2026, 7, 9, 15, 0, tzinfo=timezone.utc), look=None, grids=[g])
    w.ground = [np.zeros(X.shape, np.float32)]
    w.top = [np.where((np.abs(X) < 40) & (np.abs(Z - 30) < 40), 0, 20).astype(np.float32)]
    w.data = {"near": {"infrastructure": [feature("fountain", shapely.box(-15, -9, 15, 5), "Fontana"), feature("artwork", shapely.Point(10, 12), "Nereid"), feature("bench", shapely.Point(0, 1), "Bench")]}}
    return w


def test_nobody_stands_in_a_fountain_or_in_its_spray(square):
    """Piazza Navona: the first view was from inside the basin of the Four Rivers."""
    x, z = np.array([0.0, 17.0, 0.0, 25.0]), np.array([0.0, 0.0, 7.5, 0.0])  # in it, two metres from it on two sides, ten metres off
    assert list(views._open(square, x, z)) == [False, False, False, True]


def test_a_fountain_is_looked_at_from_its_square(square):
    [(_, x, z, yaw, up, _, name)] = views._thing(square, 380)
    assert name == "Fontana" and abs(x) < 40 and 12 < z < 70
    assert abs((yaw - np.degrees(np.arctan2(-x, z + 2)) + 180) % 360 - 180) < 3 and -10 < up < 30


def test_a_street_with_no_such_thing_has_none(square):
    square.data["near"]["infrastructure"] = square.data["near"]["infrastructure"][2:]
    assert views._thing(square, 380) == []


def test_a_palace_that_is_only_an_outline_on_the_map_is_as_high_as_it_stands(square):
    X, Z = square.grids[0].centres()
    square.ground = [np.where(Z < 0, 30, 0).astype(np.float32)]
    square.top = [np.where(np.abs(Z) < 20, 60, square.ground[0]).astype(np.float32)]
    assert views._above(square, shapely.box(-50, -20, 50, 20)) > 55


def test_a_relief_on_a_great_arch_is_part_of_the_arch(square):
    near = square.data["near"]
    near["infrastructure"] = near["infrastructure"][1:]  # the statue alone
    assert views._thing(square, 380)[0][-1] == "Nereid"
    near["building"] = [feature(None, shapely.box(-11, 0, 11, 20), "Arch")]
    assert views._thing(square, 380) == []


def _rim(square, far_wall):
    """A plain cut 120 m deep by a river 80 m wide, 60 m off to the north; without its far wall the water runs on as a sea."""
    square.grids.append(raster.Grid(8000, 1600))
    square.data["wet"], square.ground = {}, []
    for r, g in enumerate(square.grids):
        _, Z = g.centres()
        square.data["wet"][r] = (Z < -60) & ((Z > -140) | (not far_wall))
        square.ground.append(np.where((Z < -20) & ((Z > -180) | (not far_wall)), -120, 0).astype(np.float32))
    square.top = square.ground
    square.data["near"] = {"water": [feature("river", shapely.box(-400, -140, 400, -60), "Colorado River")]}
    at = 0.0, -18.0
    return [(*at, views._score(square, *at)[2])]


def test_from_the_rim_of_a_gorge_one_looks_down_at_its_river(square):
    [(v, _, _, yaw, up, _, name, down)] = views._gorges(square, _rim(square, True), 380)
    assert name == "Colorado River far below" and down and v > 3
    assert min(yaw, 360 - yaw) < 50 and up <= -9


def test_from_a_cliff_by_the_sea_one_looks_out(square):
    assert views._gorges(square, _rim(square, False), 380) == []


def test_a_windmill_is_known_by_its_name():
    from photocopy import landmarks
    assert {landmarks.told(n) for n in ("Nederwaard Molen No.2", "De Adriaan windmolen", "Moulin à vent de Moidrey", "Rose Hill Windmill")} == {"windmill"}
    assert landmarks.told("Museum") == "palace" and landmarks.told("Smolensk") is None and landmarks.told("Restaurant De Molen") is None


def test_a_chapel_inside_the_castle_is_no_reason_to_stand_in_its_yard(square):
    near = square.data["near"]
    chapel = feature("church", shapely.box(-10, -8, 10, 8), "Chapel", height=22)
    near.update(building=[chapel], infrastructure=[], place=[])
    stood = [(x, z, views._score(square, x, z)[2]) for x, z in ((0.0, 55.0), (-30.0, 50.0))]
    assert views._sights(square, stood, 380)[0][-1] == "Chapel"
    near["building"] += [feature("castle", shapely.box(-60, -40, 60, -20), "Castle"), feature("castle", shapely.box(-60, 72, 60, 90), "Castle")]
    assert views._sights(square, stood, 380) == []


def test_a_mountain_that_stands_by_itself_is_looked_at_though_the_slope_across_is_higher():
    """The Matterhorn over Zermatt: 17 degrees up at the valley's end, beside a wooded slope of 28."""
    from types import SimpleNamespace
    az = np.arange(0, 360, views.STEP)
    off = lambda a: np.abs((az - a + 180) % 360 - 180)
    sky = np.maximum(11 + 6 * np.clip(1 - off(230) / 7, 0, 1), np.where(off(290) < 38, 28, 0)).astype(float)
    d = np.array([100.0, 1500.0, 8000.0])
    far = np.where(off(290) < 38, 1, 2)
    elev = np.full((len(az), 3), -5.0)
    elev[np.arange(len(az)), far] = sky
    f = SimpleNamespace(az=az, skyline=sky, d=d, elev=elev, best=np.full(elev.shape, -10.0))
    v = views._horn(f, np.zeros(len(az), bool))
    assert v[off(230) < 6].min() > .5 and v[off(290) < 30].max() == 0 and v[off(60) < 60].max() == 0


def test_a_long_church_is_seen_whole_and_by_the_height_of_its_towers(square):
    """130 m long, ten metres high on the map, with towers of 69: from the end of the street, not from under its flank."""
    X, Z = square.grids[0].centres()
    square.top = [np.where((np.abs(X) < 65) & (np.abs(Z + 40) < 20), 45, 0).astype(np.float32)]
    church = feature("cathedral", shapely.box(-65, -60, 65, -20), "Notre-Dame", height=10.5)
    square.data["near"] = {"building": [church], "building_part": [feature(None, shapely.box(-65, -60, -50, -20), "", height=69.0)]}
    spots = [(0.0, 34.0), (0.0, 110.0)]
    stood = [(*p, views._score(square, *p)[2]) for p in spots]
    [(v, x, z, *_, name)] = views._sights(square, stood, 380)
    assert name == "Notre-Dame" and (x, z) != spots[0] and v > 4


def test_a_summit_with_a_name_in_many_languages_turns_the_first_look():
    """The Matterhorn has a name in eighteen; the slope before one, higher in the sky, has none."""
    from types import SimpleNamespace
    az = np.arange(0, 360, views.STEP)
    fan = lambda roofs: SimpleNamespace(az=az, eye=np.array([0.0, 1600.0, 0.0]), sees=lambda P, by: np.array([P[0, 2] < 0]), d=np.array([10.0, 100.0, 1000.0, 5000.0]), best=np.full((len(az), 4), roofs))
    f = fan(1.0)
    horn, behind = dict(x=0.0, y=4478.0, z=-8500.0, known=18), dict(x=0.0, y=4478.0, z=8500.0, known=18)
    assert views._famed([horn], fan(16.0))[0] < .4 * views._famed([horn], f)[0]  # (only its tip looks over a hotel's roof)
    v = views._famed([horn], f)
    assert v[0] > 1 and v[views._between(az, 0) > 40].max() == 0 and views._famed([behind], f).max() == 0  # (hidden from here)


def test_a_house_right_before_the_eye_bars_the_look_and_one_far_off_does_not():
    az, d = np.arange(0, 360, 1.0), np.arange(1.5, 200, 1.0)
    def fan(at, high):
        e = np.full((len(az), len(d)), -5.0, np.float32)
        e[:, d > at] = high
        return views.sight.Fan(np.zeros(3), az, d, e, e)
    assert views._barred(fan(12, 16), 20, 40) == 1
    assert views._barred(fan(90, 16), 20, 40) == 0
    assert views._barred(fan(12, 1), 350, 40) == 0  # (a garden wall below the eye)


def test_a_cathedral_is_as_high_as_it_stands_and_not_as_its_spire(square):
    """Strasbourg: with one spire of 142 metres the sky beside it had counted as cathedral, and the first look was at a hotel with the spire's tip over it."""
    X, Z = square.grids[0].centres()
    body, spire = (np.abs(X) < 60) & (np.abs(Z + 40) < 20), (np.abs(X + 52) < 8) & (np.abs(Z + 40) < 8)
    church = feature("cathedral", shapely.box(-60, -60, 60, -20), "Notre-Dame", height=140.0, subtype="religious")
    square.data["near"] = {"building": [church], "building_part": [feature(None, shapely.box(-60, -48, -44, -32), "", height=140.0)]}
    names = []
    for hotel in (0, 45):  # a house between
        square.top = [np.where(spire, 140, np.where(body, 30, np.where((np.abs(Z - 160) < 6) & (np.abs(X) < 150), hotel, 0))).astype(np.float32)]
        names.append([r[1:3] == (0.0, 190.0) for r in views._sights(square, [(0.0, 190.0, views._score(square, 0.0, 190.0)[2])], 380)])
    assert not any(names[1])  # nobody stands behind the hotel


def test_a_look_toward_a_mountain_turns_to_the_highest_of_them():
    from types import SimpleNamespace

    from photocopy import views
    az, d = np.arange(0, 360, 1.5), np.array([100.0, 1000, 5000, 20000])
    f = SimpleNamespace(eye=(0.0, 0.0, 0.0), sees=lambda P, by: np.ones(len(P), bool), az=az, d=d, elev=np.tile([-20.0, -10, -2, 4], (len(az), 1)), best=np.tile([-90.0, -20, -10, -2], (len(az), 1)))
    peak = lambda name, bearing, d, y: dict(name=name, x=d * np.sin(np.radians(bearing)), z=-d * np.cos(np.radians(bearing)), y=y)
    w = SimpleNamespace(data=dict(peaks=[peak("Moraine Dome", 80, 6000, 200), peak("Half Dome", 63, 3900, 490), peak("Behind", 200, 3000, 900)]))
    name, yaw = views._highest(w, f, 81.0, "Towards Moraine Dome")
    assert name == "Towards Half Dome" and abs(yaw - 70) < .1
    assert views._highest(w, f, 60.0, "Towards Half Dome") == ("Towards Half Dome", 60.0)
    assert views._highest(w, f, 81.0, "Looking east") == ("Looking east", 81.0)  # nothing was named there, and nothing is turned
    f.elev[(az > 55) & (az < 72)] = [12, 13, 14, 15]  # the slope beside one rises there, and hides all but the top (Zion's Canyon Overlook)
    f.best[(az > 55) & (az < 72)] = [-90, 12, 13, 14.9]
    assert views._highest(w, f, 86.0, "Towards Moraine Dome") == ("Towards Moraine Dome", 86.0)


def test_the_one_tower_a_town_is_known_by():
    """The Space Needle stands by itself; a skyscraper among others, and a mast without a name, are nothing to turn to."""
    from types import SimpleNamespace

    import shapely

    from photocopy import views
    house = lambda x, z, h, name=None: SimpleNamespace(geom=shapely.Point(x, z).buffer(15), props={"height": h}, name=name)
    w = SimpleNamespace(data={"mid": {"building": [house(800, 1000, 184, "Space Needle"), house(900, 1100, 70), house(2000, 0, 200, "First Tower"), house(2100, 0, 180, "Second Tower"), house(-900, 0, 120)]}},
                        height=lambda x, z: np.array([10.]))
    assert [tuple(round(v) for v in q) for q in views._masts(w)] == [(800, 194, 1000, 184)]


def test_an_old_towns_steeples_count_one_a_church():
    """Tallinn's first view had its back to all of them. A church drawn in parts has several towers and is one church; a porch is none."""
    from types import SimpleNamespace

    from photocopy import views
    towers = {"olaf": [(400., -390., 9., 0., 60., 130.), (380., -390., 9., 0., 20., 35.)], "porch": [(0., 0., 4., 0., 12., 18.)]}
    w = SimpleNamespace(data={"towers": towers}, height=lambda x, z: np.array([10.]))
    assert not len(views._steeples(w))  # (one church is a village)
    towers |= {k: [(x, 0., 8., 0., 40., 60.)] for k, x in (("nicholas", 100.), ("dome", -80.))}
    assert [tuple(round(v) for v in q) for q in views._steeples(w)] == [(400, 130, -390, 120), (100, 60, 0, 50), (-80, 60, 0, 50)]
    assert not len(views._steeples(SimpleNamespace(data={}, height=w.height)))


def test_the_town_hall_with_its_great_tower_goes_before_a_loggia(square):
    """Siena: from the middle of its Campo one had looked at a roof on posts, with the back to the Torre del Mangia."""
    X, Z = square.grids[0].centres()
    hall, tower, roof = (np.abs(X) < 30) & (np.abs(Z + 70) < 12), (np.abs(X - 24) < 4) & (np.abs(Z + 70) < 4), (np.abs(X) < 9) & (np.abs(Z - 90) < 6)
    square.top = [np.where(tower, 90, np.where(hall, 25, np.where(roof, 29, 0))).astype(np.float32)]
    square.data["near"] = {"building": [feature("public", shapely.box(-30, -82, 30, -58), "Palazzo Pubblico", subtype="civic"),
                                        feature("roof", shapely.box(-9, 84, 9, 96), "Loggia", subtype="outbuilding", height=29.0)],
                           "building_part": [feature(None, shapely.box(20, -74, 28, -66), "", height=90.0)],
                           "place": [feature(None, shapely.Point(0, 90), "Loggia", basic_category="monument", confidence=.95)]}
    stood = [(*p, views._score(square, *p)[2]) for p in ((0.0, 20.0), (0.0, 40.0))]
    assert [r[-1] for r in views._sights(square, stood, 380)] == ["Palazzo Pubblico"]


def test_a_house_reaches_to_its_own_walls():
    """A coarse survey has a house begin some steps behind its front, and Utrecht's first look along its canal stood with an elbow at the bricks. A gate that the survey sees through stays open."""
    from types import SimpleNamespace as N

    import numpy as np
    import shapely

    from photocopy import views
    from photocopy.raster import Grid
    g = Grid(50, 100)
    x, z = np.meshgrid(np.arange(100) - 49.5, np.arange(100) - 49.5)
    ground = np.zeros((100, 100), np.float32)
    top = np.where((abs(x) < 7) & (abs(z) < 7), 9, ground).astype(np.float32)
    w = N(grids=[g], ground=[ground], top=[top], data=dict(footprints=[(shapely.box(-9, -9, 9, 9), 10.0, True), (shapely.box(20, 20, 40, 40), 12.0, True), (shapely.box(-40, -40, -30, -20), 7.0, True)],
                                                           footprint_keys=["house", "gate", "embankment/3"]))
    new = views._to_the_walls(w)[0]
    assert new[(abs(x) < 8.9) & (abs(z) < 8.9)].min() == 9 and (new > 0).sum() == 18 * 18
    assert top.max() == 9 and (top > 0).sum() == 14 * 14


def test_a_wall_at_the_elbow_costs():
    from types import SimpleNamespace as N

    import numpy as np

    from photocopy import waterlane
    w = N(height=lambda x, z, what="ground": np.where((what == "top") & (np.asarray(x) > 1), 9.0, 0.0))
    assert waterlane.at_elbow(w, 0, 0, 90) == 1 and waterlane.at_elbow(w, 0, 0, 270) == 0 and .3 < waterlane.at_elbow(w, 0, 0, 0) < .6


def test_a_walled_village_of_clay_is_one_castle(square):
    """Aït Benhaddou: from its own roofs one looked out on a plain, and the village was behind the camera."""
    g = square.grids[0]
    X, Z = g.centres()
    square.ground = [(40 * np.exp(-(np.hypot(X - 160, Z) / 60) ** 2)).astype(np.float32)]
    square.top = [square.ground[0].copy()]
    square.place = {"cc": "MA"}
    near = square.data["near"]
    near["building"] = [feature("house", shapely.box(100 + 12 * i, -48 + 12 * j, 109 + 12 * i, -39 + 12 * j), "") for i in range(8) for j in range(8)]
    near["place"] = [feature("", shapely.Point(130, -40), "Kasbah Inn", basic_category="hotel"), feature("", shapely.Point(130, -40), "Ksar of the Test", basic_category="national_park")]
    houses, name = views._ksar(square)
    assert name == "Ksar of the Test" and len(houses) > 55
    assert views._castle(square).name == "Ksar of the Test"
    square.place = {"cc": "FR"}
    assert views._ksar(square) == ([], None)
