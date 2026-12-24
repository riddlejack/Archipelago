"""What is asked of the archives, without asking them."""
from photocopy import geo
from photocopy.sources import imagery


def test_the_edge_of_a_zone_is_looked_for_next_door():
    door = lambda *at: imagery._next_door(geo.Frame(*at))
    assert door(45.42183, .31684) == ["30TYR"]  # the archive holds no 31TBL
    assert door(51.5, -.1) == ["31UBT"] and door(51.48, .1) == ["30UYC"]
    assert door(-33.9, 18.4) == ["33HZC"]
    assert door(45.4, 3.0) == [] and door(85, 0) == []


def test_a_house_that_is_a_plain_rectangle_keeps_its_roof():
    import shapely
    from photocopy import roofs
    p = shapely.Polygon([(169.29374876768, 2.0990157347329963), (168.79011101652176, 13.547943589148424), (177.7414542604625, 13.94171272094402), (178.24509201162073, 2.492784866528665)])
    for kind in ("gabled", "hipped"):  # GEOS says that this one and its own box meet in a point
        assert sum(b.poly.area for b in roofs.inferred(p, 5.0, kind, .4)) > 100


def test_a_world_for_everybody_waits_out_a_bad_day_of_the_aerial_pictures(monkeypatch, capsys):
    from photocopy import build, net
    from photocopy.raster import Grid
    asked = []

    def bad_day(fr, grid, patience):
        asked.append(patience)
        if len(asked) < 3:
            raise net.Unavailable("too slow just now")
        return "picture"
    monkeypatch.setattr(build.imagery, "naip", bad_day)
    monkeypatch.delenv("PHOTOCOPY_THOROUGH", raising=False)
    assert build._picture_of(None, Grid(512, 64), 20) is None and asked == [20] and "no aerial picture 1024 m wide" in capsys.readouterr().err  # at home nobody waits, but it is said
    monkeypatch.setenv("PHOTOCOPY_THOROUGH", "1")
    asked.clear()
    assert build._picture_of(None, Grid(512, 64), 20) == "picture" and asked == [80] * 3
