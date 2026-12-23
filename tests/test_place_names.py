"""What a place is called, where the map has several divisions of one kind over it."""
import shapely

from photocopy import build


def test_a_city_is_called_by_its_name_and_not_by_an_old_tax_district():
    some = {"a": ("Chicago", shapely.box(0, 0, 9, 9)), "b": ("South Chicago", shapely.box(1, 1, 3, 3))}
    assert build._own(some, {"a": "city", "b": None}) == "Chicago"
    # a village in its township
    some = {"a": ("Hudson", shapely.box(0, 0, 9, 9)), "b": ("Claverack", shapely.box(1, 1, 3, 3))}
    assert build._own(some, {"a": None, "b": "village"}) == "Claverack" and build._own(some, {}) == "Claverack"
