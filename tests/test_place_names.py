"""What a place is called, where the map has several divisions of one kind over it."""
import shapely

from photocopy import build


def test_a_city_is_called_by_its_name_and_not_by_an_old_tax_district():
    some = {"a": ("Chicago", shapely.box(0, 0, 9, 9)), "b": ("South Chicago", shapely.box(1, 1, 3, 3))}
    assert build._own(some, {"a": "city", "b": None}) == "Chicago"
    # a village in its township
    some = {"a": ("Hudson", shapely.box(0, 0, 9, 9)), "b": ("Claverack", shapely.box(1, 1, 3, 3))}
    assert build._own(some, {"a": None, "b": "village"}) == "Claverack" and build._own(some, {}) == "Claverack"


def test_the_middle_of_a_city_is_called_by_the_city():
    old = {"county": "Stockholm Municipality", "macrohood": "Gamla stan", "region": "Stockholm County"}
    assert build._seated(old)["locality"] == "Stockholm"
    wild = {"county": "Kiruna Municipality", "region": "Norrbotten County"}  # nobody has been to a municipality to see its mountains
    assert build._seated(wild) == wild and build._seated(old | {"locality": "Solna"})["locality"] == "Solna"
