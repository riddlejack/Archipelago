"""What the tables say of roads in other years (photocopy/road_tables.py)."""

from photocopy import road_tables


def test_an_old_photo_has_the_plates_and_the_blind_get_no_studs_before_their_time():
    was = road_tables.dated(road_tables.look("US", "NY"), 1995, "US", "NY").plates
    assert was["rear"][:2] == ("white", "blue") and road_tables.look("US", "NY").plates["rear"][0] == "gold"
    assert road_tables.dated(road_tables.look("FR"), 1985, "FR").plates["stripe"][0] == "none"
    assert road_tables.dated(road_tables.look("FR"), 2020, "FR") == road_tables.look("FR")


def test_new_york_was_grimier_once():
    now = road_tables.look("US", "US-NY")
    then = road_tables.dated(now, 1995, "US", "US-NY")
    assert then.tar[0] < .75 * now.tar[0] and then.patched > now.patched
    assert road_tables.dated(now, 2020, "US", "US-NY").tar == now.tar


def test_gutters_are_as_clean_as_the_country_and_the_year():
    much = lambda cc, rc=None, year=2025: road_tables.dated(road_tables.look(cc, rc), year, cc, rc).litter
    assert much("JP") < much("DE") < much("US", "US-CA") < much("US", "US-NY") < much("US", "US-NY", 1995) < much("IN")
    assert 0 < much("ZZ") < 1
