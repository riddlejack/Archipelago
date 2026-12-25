"""What an agent needs to tell a place in few words: landmarks found for it, short words that say much, and a picture of them in seconds."""

import json
from pathlib import Path
from types import SimpleNamespace as NS

import numpy as np
import pytest
import shapely

from photocopy import earth, facades as fa, geo, houses, kerbside, look, scout, sketch, things, touches
from photocopy.dossier import Fact
from photocopy.sources import commons, flickr

WING = {"is": "wing", "of": "plaster", "colour": "#c99c70", "size": [24, 12], "floors": 3, "floor": 3.5, "windows": {"wide": 1.1, "tall": 1.8, "every": 3, "frame": .2}, "roof": {"tall": 3, "hip": .4}}


# ------------------------------------------------------------------------------------------------ a wing, and rows

def test_a_wing_is_a_whole_building_in_one_part():
    things.check([WING])
    b = things.reach(things.make([WING]))
    assert b[3] - b[0] == pytest.approx(24.9, abs=.4) and b[5] - b[2] == pytest.approx(12.9, abs=.4)  # its eaves hang over
    assert b[4] == pytest.approx(13.5, abs=.2)


def test_the_windows_of_every_wing_look_outward_wherever_it_stands():
    """(a wall by itself looks away from the middle of its thing, and that of a wing round a court would look into the wing)"""
    for at in ((0, 0, 0), (0, 0, -40), (30, 0, 10)):
        front = next(q for q in things.unfold({**WING, "at": list(at)}) if q["is"] == "wall")
        M = things.make([front])
        assert things.reach(M)[5] > at[2] + 6.02  # the frames stand proud of the outer face, z 6 before its middle


def test_rows_set_a_row_again_higher_up():
    one = {"is": "block", "of": "stone", "colour": "#aaaaaa", "size": [1, 1, 1], "at": [0, 0, 0]}
    M = things.make([{**one, "times": {"n": 3, "step": [2, 0, 0], "rows": [4, 3]}}])
    assert things.reach(M)[3:5] == pytest.approx([4.5, 10], abs=.01) and things.weight(M) == 12 * things.weight(things.make([one]))


# ------------------------------------------------------------------------------------------------ a grove

def world():
    g = geo.Frame(35.0, -106.0)
    return NS(frame=g, data={}, height=lambda x, z, *_: np.zeros(np.shape(np.atleast_1d(x))), footing=lambda x, z: 0.0)


def test_a_grove_is_many_trees_in_one_line_and_always_the_same_ones():
    t = {"grove": {"Ulmus pumila": .7, "Picea pungens": .3}, "at": "35.0,-106.0", "within": 30, "count": 24, "height": [9, 15], "why": "the plaza"}
    earth.touch(t)
    held = [shapely.box(-5, -5, 5, 5)]
    area, trees = touches._grove(world(), t, held)
    assert 12 <= len(trees) <= 24 and {q[1] if isinstance(q[1], str) and " " in q[1] else q[0] for q in trees} == {"Ulmus pumila", "Picea pungens"}
    spots = [shapely.Point(*[v for v in q if isinstance(v, (int, float))][:2]) for q in trees]
    assert all(area.contains(p) and not held[0].contains(p) for p in spots)
    assert min(a.distance(b) for i, a in enumerate(spots) for b in spots[:i]) > 1.5
    assert touches._grove(world(), t, held)[1] == trees


def test_a_grove_that_cannot_be_is_turned_back():
    for wrong in ({"count": 900}, {"within": 500}, {"grove": {"Nosuchia plantii": 1}}):
        with pytest.raises(earth.No):
            earth.touch({"grove": "Ulmus pumila", "at": "35,-106", "why": "seen there", **wrong})


# ------------------------------------------------------------------------------------------------ houses and streets

def test_the_shape_of_a_roof_can_be_told():
    w = NS(data={"footprint_keys": ["a1"], "footprints": [(shapely.box(0, 0, 8, 20), 17.0, True)]})
    assert houses.tell(w, [{"house": "a1", "shape": "flat", "belfry": False}]) == []
    assert w.data["fronts"]["told"]["a1"]["told"]["shape"] == "flat"
    assert houses.tell(w, [{"house": "a1", "shape": "wavy"}])


def test_roofs_take_the_colour_that_was_told():
    from photocopy import vernacular
    said = {"house.roof_colour": Fact("red", "told", "", 1.0, {"red": 1.0})}
    known = vernacular.Counted(35, -106, said.get)
    from photocopy import almanac
    assert known.painted(fa.FAMILIES["adobe"], "house", 3).roof == (almanac.SWATCH["red"],)
    assert vernacular.Counted(35, -106).painted(fa.FAMILIES["adobe"], "house", 3).roof == fa.FAMILIES["adobe"].roof


def test_no_palms_on_a_high_plateau():
    none = np.ones(len(kerbside.NAMES)) / len(kerbside.NAMES)
    palm = kerbside.NAMES.index("palm") if "palm" in kerbside.NAMES else kerbside.PALM
    assert kerbside.planted("US", 33.45, -112.07, none, 330)[palm] > .1  # Phoenix
    assert kerbside.planted("US", 35.69, -105.94, none, 2130)[palm] < .01  # Santa Fe


# ------------------------------------------------------------------------------------------------ a picture without a browser

def test_a_sketch_shows_a_thing_from_four_sides(tmp_path):
    from PIL import Image
    ims = sketch.alone({"parts": [WING]}, size=(160, 120))
    assert len(ims) == 4 and all(im.shape == (120, 160, 3) for im in ims)
    wall = (np.abs(ims[1].astype(int) - ims[1][60, 80]).sum(-1) < 60).mean()
    assert wall > .1  # it fills the frame, and is not lost in it
    f = sketch.sheet([ims, ims[:2]], tmp_path / "s.jpg")
    assert Image.open(f).width <= 1900


def test_what_stands_nearer_hides_what_is_behind_it():
    s = sketch.Soup()
    for z, c in ((-20, (0, 0, .8)), (-10, (.8, 0, 0))):
        s.add([[[-9, -9, z], [9, -9, z], [9, 9, z]], [[-9, -9, z], [9, 9, z], [-9, 9, z]]], c)
    im = sketch.picture(s, sketch.lens((0, 0, 0, 0, 0), (40, 30)), shade=False)
    assert im[15, 20, 0] > im[15, 20, 2] + 60


# ------------------------------------------------------------------------------------------------ a world kept, and what is asked of it

def test_a_world_is_built_again_when_what_it_is_made_of_changed(tmp_path):
    p = {"at": [35.0, -106.0]}
    (tmp_path / "home").mkdir()
    mark = look.told(p, tmp_path / "home")
    assert not look.kept(tmp_path, mark)
    (tmp_path / "build.pkl").write_bytes(b"")
    (tmp_path / "of.txt").write_text(mark)
    assert look.kept(tmp_path, mark) and not look.kept(tmp_path, look.told({"at": [35.1, -106.0]}, tmp_path / "home"))


def test_a_file_that_names_nobody_yet_is_read_where_it_is_written(tmp_path):
    f = tmp_path / earth.cell(35.0, -106.0) / "here" / "place.json"
    f.parent.mkdir(parents=True)
    f.write_text(json.dumps({"photocopy": 1, "name": "Here", "at": [35.0, -106.0], "within": 300, "by": [], "terms": "CC0-1.0", "sources": [], "touches": [{"road": "35.0,-106.0", "surface": "gravel", "why": "seen there"}]}))
    assert [q["name"] for q in earth.near(35.0, -106.0, 0, tmp_path)] == ["Here"]


# ------------------------------------------------------------------------------------------------ landmarks and their photos

def house(i, box, name=None, **p):
    return NS(name=name, geom=shapely.box(*box), props={"id": i, "names": {"primary": name}, **p})


def test_the_best_known_come_first_with_the_name_people_file_them_by():
    w = NS(frame=geo.Frame(48.8, 14.3), place={"locality": "Krumlov"}, data={"near": {"building": [
        house("a", (0, 0, 9, 9)), house("b", (40, 0, 70, 20), "Church of Saint Vitus", height=30), house("c", (-60, 0, -40, 20), "Town hall")]}})
    la, lo = w.frame.latlon(55, 10)
    top = scout.rank(w, [dict(name="Church of Saint Vitus (Krumlov)", files=300, lat=float(la), lon=float(lo)), dict(name="2019 in Krumlov", files=900, lat=float(la), lon=float(lo))], 5)
    assert top[0]["name"] == "Church of Saint Vitus" and top[0]["files"] == ["Church of Saint Vitus (Krumlov)"]
    assert not any("2019" in q["name"] for q in top)


def test_a_draft_is_a_thing_that_can_be_sent_and_measures_what_the_map_does():
    for p, kind in (({"height": 14.0, "num_floors": 4, "class": "hotel"}, "wing"), ({"height": 14.0, "class": "church"}, "prism")):
        poly = shapely.affinity.rotate(shapely.box(-15, -6, 15, 6), -20, origin=(0, 0))
        t = scout.draft("The hall", p, poly, "48.8,14.3", 340.0, (0.0, 0.0))
        assert [q["is"] for q in t["parts"]] == [kind]
        earth.touch({**t, "why": "seen there"})
        b = things.reach(things.make(t["parts"]))
        assert min(b[3] - b[0], b[5] - b[2]) == pytest.approx(12, abs=.3) or max(b[3] - b[0], b[5] - b[2]) > 33  # square to its own axes one way round


def test_flickr_lends_only_what_its_maker_gave_away():
    entry = lambda n, lic: f'''<entry><title>Plaza {n}</title><link rel="alternate" type="text/html" href="https://www.flickr.com/photos/a/{n}/"/><link rel="license" href="{lic}"/>
      <link rel="enclosure" type="image/jpeg" href="https://live.staticflickr.com/1/{n}_x_b.jpg"/><author><name>Ann</name></author><category term="plaza"/></entry>'''
    raw = f'''<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">{entry(1, "https://creativecommons.org/licenses/by/2.0/deed.en")}{entry(2, "https://creativecommons.org/licenses/by-nc/2.0/deed.en")}{entry(3, "https://creativecommons.org/publicdomain/zero/1.0/deed.en")}{entry(4, "")}</feed>'''
    got = flickr.parse(raw.encode())
    assert [(p.title, p.licence, p.by) for p in got] == [("Plaza 1", "CC BY 2.0", "Ann"), ("Plaza 3", "CC0", "Ann")]


def test_names_that_pictures_are_filed_under_come_with_their_spot(monkeypatch):
    said = {"query": {"pages": [{"title": "Category:Small", "coordinates": [{"lat": 1, "lon": 2}], "categoryinfo": {"files": 3}}, {"title": "Category:Great", "coordinates": [{"lat": 1, "lon": 2}], "categoryinfo": {"files": 90}}, {"title": "Category:Nowhere"}]}}
    monkeypatch.setattr(commons.net, "get", lambda *a, **k: json.dumps(said).encode())
    assert [(q["name"], q["files"]) for q in commons.known(1, 2)] == [("Great", 90), ("Small", 3)]


def test_a_host_that_turns_us_away_is_left_in_peace(monkeypatch):
    asked = []

    def busy(p):
        asked.append(p)
        raise scout.net.Unavailable("429")
    found = [NS(page=str(i), by=str(i)) for i in range(9)]
    monkeypatch.setattr(scout, "listed", lambda w, q, shut, most: [] if "commons" in shut else [(p, busy, "commons") for p in found])
    shut: set = set()
    assert scout.pictures(None, [{}, {}], shut, wait=5) == [[], []]
    assert len(asked) == 3 and shut == {"commons"}


# ------------------------------------------------------------------------------------------------ asked in words, and tried by a program of its own

def test_every_kind_and_part_can_be_asked_for():
    for k in (*earth.grammar(), *things.words()[1]):
        said = earth.words(k)
        assert len(said) > 40 and "object" not in said and "()" not in said, k
    assert "floors: whole, between 1 and 40" in earth.words("wing")
    assert "house|flats|work|shed.wall" in earth.words("fact")
    with pytest.raises(earth.No):
        earth.words("dragon")


def test_a_try_goes_on_by_itself_and_is_found_again(tmp_path, monkeypatch, capsys):
    from photocopy import place
    f = tmp_path / "place.json"
    f.write_text("{}")
    a = NS(file=f, soft=True, photos=None, wait=0, at_it=False, stop=False)
    begun = []
    monkeypatch.setattr(place.subprocess, "Popen", lambda *q, **k: begun.append(q) or NS(pid=1))
    monkeypatch.setattr(look, "at_work", lambda note: note.is_file())
    place.tried(a, tmp_path)
    place.tried(a, tmp_path)
    assert len(begun) == 1 and capsys.readouterr().out.count("still at it") == 2


def test_a_picture_that_is_there_is_not_drawn_again(tmp_path):
    n = []
    shots = sketch.Shots.__new__(sketch.Shots)
    shots.w, shots.folder, shots.mark = None, tmp_path, "one"
    import photocopy.sketch as S
    old, S.views = S.views, lambda w, cams: n.append(len(cams)) or [np.zeros((4, 4, 3), np.uint8) for _ in cams]
    try:
        cams = [sketch.lens((0, 0, 0, a, 0)) for a in (0, 90)]
        shots.take(cams[:1])
        shots.take(cams)
        shots.take(cams)
    finally:
        S.views = old
    assert n == [1, 1]


# ------------------------------------------------------------------------------------------------ the houses by number, and what two agents had to do by hand

def _town(houses):
    flat = lambda x, z, *_: np.zeros(np.broadcast(np.atleast_1d(x), np.atleast_1d(z)).shape)

    def height(x, z, which="ground"):
        h = flat(x, z)
        if which == "top":
            for g, tall in houses:
                h = np.where(shapely.contains_xy(g, *np.broadcast_arrays(np.atleast_1d(x), np.atleast_1d(z))), tall, h)
        return h
    keys = [str(i) for i in range(len(houses))]
    return NS(frame=geo.Frame(48.8, 14.3), height=height, footing=lambda x, z: 0.0, data=dict(footprints=[(g, tall, True) for g, tall in houses], footprint_keys=keys, faces=["adobe"] * len(houses), buildings={"spans": [[k] for k in keys]}, near={}))


def test_the_plan_numbers_every_house_and_says_where_it_is(tmp_path):
    from photocopy import plan
    w = _town([(shapely.box(20, -5, 30, 5), 6.0), (shapely.box(-30, -5, -20, 5), 9.0), (shapely.box(0, 0, 2, 2), 3.0), (shapely.box(300, 0, 320, 20), 9.0)])
    said = plan.plan(w, (48.8, 14.3), 100, tmp_path / "plan.png").splitlines()
    assert (tmp_path / "plan.png").is_file() and len(said) == 3  # neither the kiosk nor what is far off
    assert said[1].startswith("1 48.8") and "9m adobe" in said[1]  # from west to east
    la, lo = map(float, said[1].split()[1].split(","))
    assert w.data["footprints"][1][0].contains(shapely.Point(*map(float, w.frame.xz(la, lo))))


def test_a_view_of_a_things_front_is_not_from_inside_a_house():
    t = {"thing": "A block", "at": "48.8,14.3", "parts": [{"is": "block", "of": "stone", "colour": "#aaaaaa", "size": [10, 10, 10], "at": [0, 0, 0]}]}
    free = look.front(_town([]), t)
    house = shapely.box(free[0] - 8, free[2] - 6, free[0] + 8, free[2] + 6)
    x, _, z, *_ = look.front(_town([(house, 8.0)]), t)
    assert not house.buffer(.9).contains(shapely.Point(x, z)) and np.hypot(x, z) > 6


def test_many_houses_in_one_touch_are_as_many_in_the_file():
    from photocopy import place
    raw = json.dumps({"touches": [{"houses": ["1,2", "3,4"], "family": "adobe", "why": "seen"}, {"road": "Main", "why": "seen"}]}).encode()
    assert json.loads(place.spread(raw))["touches"] == [{"house": "1,2", "family": "adobe", "why": "seen"}, {"house": "3,4", "family": "adobe", "why": "seen"}, {"road": "Main", "why": "seen"}]
    assert place.spread(b"[") == b"["


def test_shops_follow_the_fact_about_them_with_and_without_a_region():
    from photocopy import vernacular
    fact = lambda k: NS(shares={"adobe": 1.0}) if k == "work.family" else None
    home = vernacular.told(None, fact, "us_main" if "us_main" in fa.MIX else next(iter(fa.MIX)))
    f = fa._choose({"class": "retail"}, 7, 300, "italy", np.random.default_rng(1), .5, False, True, home)
    assert f.name == "adobe"
    assert vernacular.told(None, lambda k: None, "italy") is None


def test_a_grove_told_from_a_height_to_a_height_can_be_looked_at():
    from photocopy import referee
    got = referee._targets(_town([]), [{"grove": {"Ulmus pumila": 1}, "at": "48.8,14.3", "within": 20, "height": [4, 9], "why": "seen"}])
    assert got[0]["tall"] == 9


def test_an_earlier_tries_views_are_kept_where_they_show_the_same():
    from photocopy import referee
    w = _town([])
    view = lambda what, x, yaw=10.0: dict(at=[x, 1.65, 0.0, yaw, 0.0, 60.0], of=[], what=what)
    ground, own = "what was changed, from the ground", "the place's own view"
    got = referee.steady(w, [view(own, 1), view(ground, 1), view(ground, 40)], [view(own, 0), view(ground, 0), view(ground, 60)])
    assert [v["at"][0] for v in got] == [1, 0, 40]


def test_a_try_never_keeps_an_agent_waiting_for_long(tmp_path, monkeypatch, capsys):
    from photocopy import place
    f = tmp_path / "place.json"
    f.write_text("{}")
    now = [0.0]
    monkeypatch.setattr(place.subprocess, "Popen", lambda *q, **k: NS(pid=1))
    monkeypatch.setattr(look, "at_work", lambda note: note.is_file())
    monkeypatch.setattr(place, "time", NS(time=__import__("time").time, monotonic=lambda: now[0], sleep=lambda s: now.__setitem__(0, now[0] + s)))
    monkeypatch.setattr(place, "BEGAN", 0.0)
    place.tried(NS(file=f, soft=True, photos=None, wait=570, at_it=False, stop=False), tmp_path)
    assert now[0] <= place.WAIT + 1 and "alone" in capsys.readouterr().out
    place.tried(NS(file=f, soft=True, photos=None, wait=200, at_it=False, stop=False), tmp_path)  # once more in the same breath
    assert now[0] <= place.WAIT + 1


def test_a_spot_tells_its_ground_and_the_corners_of_its_house():
    from photocopy import plan
    w = _town([(shapely.box(20, -5, 30, 5), 6.0)])
    w.grids, w.origin_elevation = [NS(contains=lambda x, z, m: abs(x) < 400)], 100.0
    said = plan.spot(w, w.frame.latlon(25, 0))
    assert "100.0 m over the sea" in said and "6.0 m high, 10.0 x 10.0 m" in said and "[5.0,-5.0]" in said
    assert "no house" in plan.spot(w, w.frame.latlon(0, 0)) and "too far" in plan.spot(w, w.frame.latlon(900, 0))


def test_two_narrow_houses_side_by_side_may_both_be_told():
    house = lambda lon: {"house": f"48.800000,{lon:.6f}", "height": 7, "why": "seen in a photo"}
    head = {"photocopy": 1, "name": "Here", "at": [48.8, 14.3], "within": 100, "by": ["somebody"], "terms": "CC0-1.0"}
    say = lambda *T: json.dumps({**head, "touches": list(T)}).encode()
    assert len(earth.read(say(house(14.3), house(14.30005)))["touches"]) == 2  # 3.7 m apart
    with pytest.raises(earth.Refused) as e:
        earth.read(say(house(14.3), house(14.30001)))
    assert "14.300010" in str(e.value.wrong)


def test_a_mapper_who_says_red_means_the_tiles_of_the_country():
    from photocopy import buildings
    job = lambda c: NS(family=fa.FAMILIES["town of the middle"], tags={"roof_color": c}, seed=3)
    got = {c: buildings.colours(job(c), np.random.default_rng(1), True)["roof"] for c in (None, "red", "#FF0000", "#6b4a3a")}
    assert np.allclose(got[None], got["red"]) and np.allclose(got[None], got["#FF0000"]) and not np.allclose(got[None], got["#6b4a3a"])


def test_no_stone_is_as_white_as_paper():
    """The map calls Burgos' cathedral #FFFFFF: it is of pale limestone, and white marble or limewash may stay white."""
    from photocopy import buildings
    job = lambda m: NS(family=fa.FAMILIES["church"], tags={"facade_color": "#FFFFFF", "facade_material": m}, seed=3)
    wall = {m: buildings.colours(job(m), np.random.default_rng(1), True)["wall"] for m in ("stone", "plaster", "marble")}
    assert max(wall["stone"]) < .75 and wall["stone"][0] > wall["stone"][2] and min(wall["plaster"]) > .75 and min(wall["marble"]) > .75


def test_a_short_town_wall_is_plain_and_a_long_one_is_not():
    from photocopy import landmarks
    line = lambda n, z: NS(props={"class": "city_wall", "id": str(z)}, geom=shapely.LineString([(0, z), (n, z)]), name=None)
    grid = NS(contains=lambda x, z, m: True, cx=0, cz=0, half=512)
    w = NS(place={}, frame=NS(latlon=lambda x, z: (44.0, 8.0), lat=44.0, lon=8.0), grids=[grid], data={"near": {"infrastructure": [line(40, 0), line(300, 100), line(300, 101)]}})
    high = {t.props["wall_of"]: t.props["height"] for t in landmarks.things(w, []) if t.what == "city wall"}
    assert high["0"] < 5 < high["100"] == high["101"]


def test_only_the_outermost_wall_of_a_town_has_teeth():
    from photocopy import landmarks
    ring = shapely.box(-150, -150, 150, 150).exterior
    piece = lambda k, g, c="city_wall": NS(props={"class": c, "id": k}, geom=g, name=None)
    sides = [piece("outer", shapely.LineString([a, b])) for a, b in zip(ring.coords, ring.coords[1:])]
    grid = NS(contains=lambda x, z, m: True, cx=0, cz=0, half=512)
    w = NS(place={}, frame=NS(latlon=lambda x, z: (44.0, 8.0), lat=44.0, lon=8.0), grids=[grid], data={"near": {"infrastructure": [*sides, piece("inner", shapely.LineString([(-150, 0), (60, 10)])), piece("tower", shapely.Point(150, 0).buffer(4), "watchtower")]}})
    T = landmarks.things(w, [])
    assert {t.props.get("battlements") for t in T if t.props.get("wall_of") == "inner"} == {False}
    assert {t.props.get("battlements") for t in T if t.props.get("wall_of") == "outer"} == {None}
    assert [t.props["height"] for t in T if t.what == "castle tower"] == [9.5]


def test_a_town_s_wall_is_of_stones_as_they_came():
    from photocopy import landmarks
    skin = lambda what, where: landmarks.look(what, {}, where, 400, 3, "FR", 48.6)[1].skin
    assert skin("city wall", "france") == skin("castle tower", "france") == fa.RUBBLE != skin("bell tower", "france")
    assert skin("city wall", "arid") != fa.RUBBLE  # there it is of clay


def test_a_roof_over_nothing_is_no_error():
    from photocopy import roofs
    assert roofs.facets(shapely.Polygon(), [(1, 0, 3), (-1, 0, 3)]) == []
    assert roofs._one(shapely.box(0, 0, 0, 5), shapely.box(0, 0, 0, 5)) is None


# ------------------------------------------------------------------------------------------------ finished pictures while one is at it

def test_silences_of_one_step_add_up_and_a_new_step_begins_afresh(tmp_path, monkeypatch):
    from photocopy import place
    now = [1000.0]
    monkeypatch.setattr(place, "time", NS(time=lambda: now[0], monotonic=lambda: now[0], sleep=lambda s: now.__setitem__(0, now[0] + s)))
    def ask(wish, going=lambda: True, loading=0.0):  # `loading`: what the program takes before it gets here
        monkeypatch.setattr(place, "BEGAN", now[0])
        now[0] += loading
        place.patience(tmp_path, wish, going)
    ask(120)
    assert now[0] == 1120
    now[0] += 1
    ask(200, loading=9)  # in the same breath, on a busy machine: what is left
    assert 1000 + place.WAIT <= now[0] <= 1002 + place.WAIT
    now[0] += 1
    t = now[0]
    ask(200)
    assert now[0] == t
    now[0] += 9
    ask(200, lambda: now[0] < t + 60)
    assert t + 60 <= now[0] < t + 62

    def ended():  # `timeout 60` before the command, as agents like to write
        if now[0] > t + 160:
            raise SystemExit
        return True
    now[0] = t + 100
    with pytest.raises(SystemExit):
        ask(200, ended)
    ask(200)
    assert now[0] <= t + 101 + place.WAIT


def test_a_house_that_a_thing_took_the_place_of_does_not_come_back(monkeypatch):
    from photocopy import build, spans, touches
    w, seen = NS(data=dict(footprints=[("a", 5, True)], footprint_keys=["a"], lots={"palace": "ground"})), []
    monkeypatch.setattr(touches, "houses", lambda w: seen.append((w.data["footprint_keys"], len(w.data["footprints"]))))
    for m, k in ((touches, "correct"), (touches, "green"), (build, "restand"), (spans, "raise_all")):
        monkeypatch.setattr(m, k, lambda w: None)
    look.lay(w, [])
    assert seen == [(["a", "palace"], 2)]  # it can be found again, and told that it is gone


def test_whoever_asks_is_told_how_often_they_have_been_round(tmp_path):
    from photocopy import place
    assert [place.round_(tmp_path, "see", m) for m in ("a", "a", "b", "c", "b")] == [1, 1, 2, 3, 3]


def test_what_only_houses_and_trees_change_is_laid_over_the_world_that_is_there(monkeypatch):
    from photocopy import see
    house, wall = dict(house="1,2", wall="#ffffff"), dict(fact="house.wall_colour", value="#eeeeee")
    road, elm, gone = dict(road="Main Street", width=6), dict(plant="Ulmus", at="1,2"), dict(clear="trees", at="1,2")
    laid = []
    monkeypatch.setattr(look, "lay", lambda w, now, whole, green: laid.append((len(now), green)))
    now = [road, elm, house, wall, gone]
    assert see.alike([road, elm], now) and see.alike(now, [road, elm, gone])
    see.over(None, [road, elm], now)
    assert laid == [(5, [gone])]
    assert not see.alike([road, elm], [elm]) and not see.alike([], [road])  # the ground is another
    assert not see.alike([road, elm], [road])  # that elm took the place of a tree
    assert not see.alike([], [dict(thing="Mound", at="1,2", parts=[{"is": "ground"}])])


def test_a_spot_on_the_ground_is_said_as_the_page_wants_it():
    from photocopy import see
    from photocopy.geo import Frame
    q = dict(view=dict(at=[1, 2], when="2026-05-14T16:30"))
    got = see.lines(Frame(48.81, 14.315), ["48.81,14.315,90", "48.81,14.315,350,20,-5,40"], ["1,2,3,4,5,55"], see.hour(q))
    assert got == ["at=0.00,0,0.00,90,0,55 over=1.65 hour=16.5", "at=0.00,0,0.00,350,-5,40 over=20 hour=16.5", "at=1,2,3,4,5,55 hour=16.5"]
    with pytest.raises(ValueError):
        see.lines(Frame(48.81, 14.315), ["48.81,14.315"], [], None)
