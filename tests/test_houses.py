"""What somebody tells of a house goes before what the region's habits say of it."""

import json
from dataclasses import replace
from pathlib import Path
from types import SimpleNamespace as NS

import numpy as np
import pytest
import shapely

from photocopy import buildings, classical, facades as fa, facing, houses, library, once


class W:
    def __init__(self):
        self.data = {"footprint_keys": ["1d38e925-aa", "075137a2-bb"], "footprints": [(shapely.box(0, 0, 8, 20), 17.0, True), (shapely.box(8, 0, 16, 20), 20.0, True)]}


def job(f, **k):
    return buildings.Job(shapely.box(0, 0, 8, 20), 0, 0, 16.5, 0, None, None, f, 7, True, {}, **k)


def test_words_become_a_house():
    w = W()
    assert houses.tell(w, [{"house": "1d38e925", "family": "tenement", "height": 17.4, "floor": 3.5, "window": [.9, 2.0, .8], "wall": "#c79c60", "laid": "brick-buff-face", "cornice": [.8, 2.0], "top": "#241d18", "blind": 2}]) == []
    t = w.data["fronts"]["told"]["1d38e925-aa"]
    f = houses.dressed(t, fa.FAMILIES["cast iron loft"])
    assert (f.name, f.fh, f.ww, f.wh, f.sill, f.skin, f.cornice, f.blind, f.told) == ("tenement", 3.5, .9, 2.0, .8, fa.BRICK, (.8, 2.0), 2, True)
    assert t["height"] == 17.4 and t["laid"] == "brick-buff-face"


def test_hoods_belts_and_a_band_fit_in_one_number():
    w = W()
    assert houses.tell(w, [{"house": "1d38e925", "hoods": "peak", "belts": True, "frieze": .5, "blind": 2, "arched": 3}]) == []
    f = houses.dressed(w.data["fronts"]["told"]["1d38e925-aa"], fa.FAMILIES["tenement"])
    say = int(buildings.assemble([job(f)], ["a"])["facts"][0, 55])
    assert f.surround == fa.HOOD and (say % 8, say >> 3 & 1, say >> 4 & 7, say >> 7 & 1, say >> 8 & 1, (say >> 9) / 10) == (2, 0, 3, 1, 1, .5)


def test_a_row_of_old_houses_goes_on_over_the_lot_of_a_tower():
    street = NS(geom=shapely.LineString([(-40, -5), (80, -5)]), props={"subtype": "road", "class": "residential"})
    w = NS(data={"near": {"segment": [street]}, "fronts": {}})
    row = [(dict(id=f"h{i}", height=17.0 + i % 2), shapely.box(x, 0, x + 8, 20), True) for i, x in enumerate((0, 8, 38, 46))]
    tower = (dict(id="tower", height=64.0), shapely.box(16, 0, 38, 22), True)
    got = once.rows(w, [*row, tower], {"tower": {"gone": True}})
    assert len(got) == 3 and all(15 < p["height"] < 19 for p, _, _ in got)
    assert all(q.distance(street.geom) < 5.1 for _, q, _ in got) and shapely.union_all([q for _, q, _ in got]).difference(tower[1]).area < 1e-6
    assert once.rows(w, [*row, tower], {}) == []  # it stands
    w.data["fronts"]["told"] = {"tower": {"gone": True}}
    assert once.rows(w, [*row, tower], {"tower": {"gone": True}}) == []  # somebody knows the lot was empty


def test_a_lot_is_meant_not_the_first_house_put_on_it():
    w = W()
    w.data["footprint_keys"] = ["d951-aa/once0", "d951-aa/once1", "075137a2-bb"]
    assert houses.find(w, "d951") == "d951-aa" and houses.find(w, "d951-aa/once1") == "d951-aa/once1"


def test_what_is_not_understood_is_said():
    wrong = houses.tell(W(), [{"house": "nowhere"}, {"house": "075137a2", "colour": "red", "family": "castle in the air"}])
    assert len(wrong) == 3 and "nowhere" in wrong[0] and "colour" in wrong[1] and "castle in the air" in wrong[2]


def test_a_house_nobody_told_of_is_left_alone():
    f = fa.FAMILIES["tenement"]
    assert houses.dressed(None, f) is f and houses.dressed({"wall": [.1, .1, .1]}, f) is f


def test_a_record_carries_it():
    f = replace(fa.FAMILIES["tenement"], crown="#ffffff", blind=2, stripes=True, arched=1, told=True)
    mesh = buildings.assemble([job(f)], ["a"])
    assert mesh["facts"].shape[1] == buildings.FACTS == facing.BUILT
    assert np.allclose(mesh["facts"][0, 52:56], [1, 1, 1, 2 + 8 + 16])
    assert buildings.assemble([job(fa.FAMILIES["tenement"])], ["a"])["facts"][0, 52] == -1


def test_a_round_gable_stands_on_the_cornice():
    f = replace(fa.FAMILIES["tenement"], cornice=(.7, 1.0), escape=0.0)
    edges = np.array([[buildings.FRONT, -1e9, 0, 0, 0]] * 4, float)
    high = [int((buildings.assemble([job(replace(f, pediment=p), edges=edges)], ["a"])["position"][:, 1] > 17.5).sum()) for p in ("", "arch")]
    assert high[1] > high[0] + 50


def test_the_example_is_understood():
    words = json.loads((Path(__file__).parents[1] / "docs/photocopy/examples/ludlow-1995-houses.json").read_text())
    known = {q["id"] for q in library.surfaces(facing.PACK)["kinds"]}
    assert len(words) >= 9 and all(set(q) <= set(houses.WORDS) and q.get("laid", "brick-red-common") in known and q.get("family", "tenement") in fa.FAMILIES for q in words)


def test_two_of_the_map_can_be_one_house_and_stand_a_little_elsewhere():
    a, b, c = shapely.box(0, 0, 7.5, 15), shapely.box(7.6, 0, 15, 15), shapely.box(40, 0, 50, 10)
    part = ({"height": 72.0, "min_height": 48.0, "roof_height": None}, c)
    said = {"aa1": {"told": {"with": "bb"}}, "cc1": {"told": {"height": 54.0, "cross": False, "moved": [2, 3]}}}
    got = houses.placed([({"id": "aa1"}, a, True), ({"id": "bb1"}, b, True), ({"id": "cc1", "parts": [part]}, c, False)], said)
    assert [q[0]["id"] for q in got] == ["aa1", "cc1"]
    assert abs(got[0][1].area - 225) < .5 and len(got[0][1].simplify(.01).exterior.coords) == 5
    p = got[1][0]
    assert p["crossless"] and p["parts"][0][0]["height"] == 54 and p["parts"][0][0]["min_height"] == 36 and p["parts"][0][0]["roof_height"] is None
    assert got[1][1].bounds == (42, -3, 52, 7) and part[0]["height"] == 72


def test_what_is_of_the_wall_s_own_stone_says_so():
    M = buildings.Mesh()
    with classical.of_wall(M):
        M.box((0, 0), (1, 0), (1, 1), 0, 1)
    M.box((5, 0), (1, 0), (1, 1), 0, 1)
    U = np.array(M.U)
    assert (U[:20, 0] == buildings.OWN).all() and (np.abs(U[20:, 0] - buildings.OWN) > 50).all()


def test_a_museum_that_somebody_knows_for_an_adobe_house_is_one():
    found = [({"id": i}, shapely.box(0, 0, 9, 9), True) for i in "abcd"]
    marks = {0: dict(what="palace"), 1: dict(what="church"), 2: dict(what="church")}
    said = {"a": {"told": {"family": "adobe"}}, "b": {"told": {"wall": "#aabbcc"}}, "d": {"told": {"as": "castle"}}}
    assert houses.held(found, marks, said) == {1: dict(what="church"), 2: dict(what="church"), 3: dict(what="castle")}
    assert marks[0] == dict(what="palace")


def test_a_landmark_takes_the_colours_told_of_it_and_keeps_its_make():
    f = replace(fa.FAMILIES["tenement"], fh=9.0)
    g = houses.painted({"told": {"wall": "#aabbcc", "floor": 3.0}}, f)
    assert g.fh == 9.0 and g.walls != f.walls
    assert houses.painted({"told": {"height": 12}}, f) is f and houses.painted(None, f) is f


def test_a_spot_beside_a_house_means_the_house_and_not_the_fountain():
    w = W()
    w.frame = NS(xz=lambda lat, lon: (lat, lon))
    w.data["footprint_keys"].append("fountain/20.0/10.0")
    w.data["footprints"].append((shapely.box(19, 9, 21, 11), 1.0, True))
    assert houses.find(w, "18.5,10.0") == "075137a2-bb"
    assert houses.find(w, "20.0,10.0") == "fountain/20.0/10.0"


def test_what_is_told_of_a_whole_tower_goes_for_its_parts():
    from photocopy import houses
    t = {"area": 1e9, "height": 80.0, "told": {"height": 80.0, "wall": "#b3a896", "piers": [.7, .65, 1]}}
    k = houses.kin(t)
    assert "height" not in k and "height" not in k["told"] and k["told"]["wall"] == "#b3a896" and houses.kin(None) == {}
    from photocopy import facades as fa
    f = houses.dressed(k, fa.FAMILIES["glass tower"])
    assert f.pier == .7 and f.proud == .65 and f.every == (1,) and f.walls == ("#b3a896",)


def test_a_corner_house_has_its_door_where_it_is_told():
    from photocopy import earth
    said = earth.grammar()["house"][1]["entrance"]
    assert said("east") == "east" and said({"east": 7}) == {"east": 7}
    for wrong in ("left", {"left": 1}, 3):
        with pytest.raises(Exception):
            said(wrong)


def test_each_front_of_a_house_may_have_its_own_windows():
    from photocopy import buildings, earth, masses
    from photocopy import facades as fa
    said = earth.grammar()["house"][1]
    window = {"south": [2.05, 2.4, 0.75], "east": [1.3, 2.4, 0.75]}
    assert said["window"](window) == window and said["window"]([1, 2, 1]) and said["bay"]({"south": 3.2, "east": 2.7})
    f = houses.dressed(dict(told=dict(window=window, bay={"south": 3.2, "east": 2.7})), fa.FAMILIES["brick loft"])
    assert (f.ww, f.wh, f.sill, f.bay) == (2.05, 2.4, 0.75, 3.2)  # the first named goes for the fronts nobody spoke of
    assert buildings.faces(1, 0) == "south" and masses.own(1.3, 2.4, .75, 1) == -(26 + 512 * 48 + 262144 * 3 + 4194304)


def test_cream_brick_stays_cream_and_red_brick_is_held_back():
    from photocopy import buildings
    from photocopy.facades import linear
    for named in ("#d9d2c4", "#e8dcc0", "#cbb189", "#c9a877", "#d8a59b"):
        r, g, b = buildings._fired(linear(named))
        assert r > g > b
    r, g, _ = buildings._fired(np.array([.8, .1, .05]))
    assert r < .45 and g > .13


def test_an_old_street_is_of_every_age():
    """All of one age, a village was a model of one: some fronts are fresh, some streaked, and in a tidy country none is falling apart."""
    from types import SimpleNamespace

    from photocopy import buildings
    from photocopy import facades as fa
    f = next(q for q in fa.FAMILIES.values() if q.skin == fa.STUCCO and not q.stain and fa.SINCE.get(q.name, 1900) < 1950)
    of = lambda where: [buildings._years(f, SimpleNamespace(seed=s * 7, where=where)) for s in range(101)]
    alps, south = of("alps"), of("italy")
    assert min(alps) > .1 and max(alps) < .28 and max(south) > .4 and len({round(v, 2) for v in south}) > 12


def test_what_the_map_draws_twice_stands_once():
    """Two parts alike flicker, and so does a house that is drawn as a part of its neighbor too."""
    from types import SimpleNamespace as N
    import shapely
    from photocopy import buildings
    f = lambda i, b, **p: N(props={"id": i, **p}, geom=shapely.box(*b))
    whole = [f("tower", (0, 0, 40, 40), has_parts=True), f("lodge", (10, 10, 20, 20), height=9.0), f("shop", (60, 0, 70, 10)), f("hall", (0, 0, 40, 40))]
    parts = {"tower": [f("a", (10, 10, 20, 20), building_id="tower"), f("b", (0, 0, 40, 9), building_id="tower", height=30.0), f("c", (0, 0, 40, 9), building_id="tower", height=30.0, roof_shape="gabled"),
                       f("d", (0, 0, 40, 9), building_id="tower", height=50.0, min_height=30.0)]}
    assert buildings._twice(parts, whole) == {"lodge"}
    assert [q.props["id"] for q in parts["tower"]] == ["a", "b", "d"]
    assert parts["tower"][0].props["height"] == 9.0 and parts["tower"][1].props["roof_shape"] == "gabled"


def test_a_house_inside_itself_stands_once():
    """The map had the university's hall at Utrecht twice, once with its name: the ledges of the one ran across the windows of the other."""
    from types import SimpleNamespace as N
    import shapely
    from photocopy import buildings
    f = lambda i, b, name=None, **p: N(props={"id": i, **p}, geom=shapely.box(*b), name=name)
    school, hall = f("school", (0, 0, 28, 28), height=15.5), f("hall", (0, 0, 28, 26.5), "Academiegebouw", num_floors=2)
    others = [f("next", (28, 0, 56, 28)), f("shed", (2, 2, 8, 8)), f("bridge", (0, 0, 28, 28), min_height=20.0), school]
    assert buildings._twice({}, [school, hall, *others]) == {"school"}
    assert hall.props["height"] == 15.5


def test_offices_about_yards_are_of_stone():
    import numpy as np
    from photocopy import facades as fa
    kind = lambda **p: {fa.choose({"class": "office", "subtype": "commercial", **p}, 24.0, 5000, "britain", np.random.default_rng(i), i / 9, False, True).name for i in range(9)}
    assert kind(yards=True) == {"civic"}
    assert "civic" not in kind() | kind(yards=True, facade_material="glass")


def test_what_is_taken_away_whole_leaves_no_part():
    from types import SimpleNamespace as N
    import shapely
    from photocopy import buildings, houses
    a, b = shapely.box(0, 0, 10, 10), shapely.box(10, 0, 20, 10)
    frame = N(xz=lambda lat, lon: (lon, lat))
    w = N(frame=frame, data={"footprints": [(a, 5, 0), (b, 9, 0)], "footprint_keys": ["hall/1", "hall/2"], "footprint_kin": {"hall/1": "hall", "hall/2": "hall"}})
    assert not houses.tell(w, [{"house": "5, 5", "gone": True, "whole": True}])
    said = w.data["fronts"]["told"]
    assert said["hall"]["gone"] and buildings._without([({"id": "hall"}, shapely.union(a, b), True), ({"id": "next"}, b, True)], said)[0][0][0]["id"] == "next"


def test_a_helper_lost_for_want_of_memory_costs_no_town(monkeypatch):
    from concurrent.futures.process import BrokenProcessPool
    from photocopy import buildings

    class Pool:
        def __init__(self, n): pass
        def __enter__(self): return self
        def __exit__(self, *_): return False
        def map(self, f, jobs, chunksize):
            yield from map(f, jobs[:7])
            raise BrokenProcessPool("killed")
    monkeypatch.setattr(buildings, "ProcessPoolExecutor", Pool)
    one = buildings.build_one(job(fa.FAMILIES["tenement"]))
    monkeypatch.setattr(buildings, "build_one", lambda j: (*one[:6], one[6].copy(), *one[7:]))
    monkeypatch.setattr(buildings, "_RAISED", {})
    assert len(buildings.assemble([job(fa.FAMILIES["tenement"])] * 300, [str(i) for i in range(300)], workers=2)["facts"]) == 300
