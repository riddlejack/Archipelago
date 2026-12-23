"""What the tables say of roads in other years (photocopy/road_tables.py)."""

from photocopy import road_tables


def test_an_old_photo_has_the_plates_and_the_blind_get_no_studs_before_their_time():
    was = road_tables.dated(road_tables.look("US", "NY"), 1995, "US", "NY").plates
    assert was["rear"][:2] == ("white", "blue") and road_tables.look("US", "NY").plates["rear"][0] == "gold"
    assert road_tables.dated(road_tables.look("FR"), 1985, "FR").plates["stripe"][0] == "none"
    assert road_tables.dated(road_tables.look("FR"), 2020, "FR") == road_tables.look("FR")
