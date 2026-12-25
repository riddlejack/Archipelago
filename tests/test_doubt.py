"""Outlines that only a program saw: believed where few have drawn houses, and not where a person's map shows a garden or a pool."""
from types import SimpleNamespace

import shapely

from photocopy import doubt

PEOPLE, PROGRAM = [{"dataset": "OpenStreetMap"}], [{"dataset": "Microsoft ML Buildings"}]


def house(k, x, z, size=10, who=PROGRAM, **p):
    return SimpleNamespace(props={"id": k, "sources": who, **p}, geom=shapely.box(x - size / 2, z - size / 2, x + size / 2, z + size / 2), name=None)


def shape(cls, geom):
    return SimpleNamespace(props={"class": cls}, geom=geom, name=None)


def town(*more, drawn=90):
    row = [house(f"d{i}", 30 * (i % 10) - 150, 30 * (i // 10) + 60, 12, PEOPLE) for i in range(drawn)]
    notes = []
    d = {"building": row + list(more), "land_use": [shape("park", shapely.box(-100, -100, 100, 0))], "water": [shape("basin", shapely.box(200, -50, 260, 0))],
         "infrastructure": [shape("fountain", shapely.Point(-300 + 3 * i, -40)) for i in range(5)]}
    w = SimpleNamespace(data={"near": d, "mid": {k: list(v) for k, v in d.items()}}, note=lambda *a: notes.append(a), notes=notes)
    return w


def left(w, scope="near"):
    return {f.props["id"] for f in w.data[scope]["building"] if doubt.machine(f.props)}


def test_where_people_have_drawn_every_house_a_guess_needs_a_reason():
    w = town(house("park", 0, -50, 40), house("pool", 230, -25, 30, height=6.), house("jets", -294, -40, 30, height=4.), house("no roof", -200, 100, 12),
             house("tree", -200, 160, 5, height=14.), house("shed", -200, 200, 12, height=4.), house("tower", -200, 250, 20, height=30.))
    assert doubt.clear(w) == 5
    assert left(w) == left(w, "mid") == {"shed", "tower"} and len(w.data["near"]["building"]) == 92
    assert "5 that a program saw" in w.notes[0][3]


def test_where_nobody_has_drawn_houses_the_program_is_believed():
    w = town(house("a", 0, -50, 12), house("b", -200, 160, 5, height=14.), house("wet", 230, -25, 30), drawn=5)
    assert not doubt.clear(w) and left(w) == {"a", "b", "wet"}


def test_houses_on_piles_stand_though_only_the_program_saw_them():
    w = town(*[house(f"villa {i}", 205 + 5 * i, -25, 4) for i in range(10)], drawn=0)
    assert not doubt.clear(w) and len(left(w)) == 10


def test_what_people_drew_is_never_taken_away():
    w = town(house("kiosk", 0, -50, 3, PEOPLE), house("mill", 230, -25, 30, PEOPLE))
    assert doubt.clear(w) == 0 and not w.notes


def test_an_outline_whose_storeys_somebody_drew_is_a_tower():
    w = town(house("tower", -200, 100, 11), house("no roof", -200, 160, 12))
    w.data["near"]["building_part"] = [SimpleNamespace(props={"building_id": "tower", "height": 33.}, geom=shapely.box(-205, 95, -195, 105), name=None)]
    assert doubt.clear(w) == 1 and left(w) == left(w, "mid") == {"tower"}


def test_a_tall_box_alone_in_the_wild_is_a_rock():
    """Five floors that nobody drew, alone on Monument Valley's plain. A low hut there stays, and so does what a person drew."""
    w = SimpleNamespace(data={"near": {"building": [house("rock", 0, 0, 40, height=23.0), house("hut", 900, 0, 9, height=4.0), house("hotel", 0, 900, 40, PEOPLE, height=23.0)]}}, note=lambda *a: None)
    assert doubt.clear(w) == 1 and {f.props["id"] for f in w.data["near"]["building"]} == {"hut", "hotel"}
