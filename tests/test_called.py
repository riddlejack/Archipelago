"""What a place is called when nobody gave it a name."""
from types import SimpleNamespace

import shapely

from photocopy.__main__ import _called
from photocopy.sources.overture import Feature


def test_out_of_any_town_a_place_has_its_parks_name():
    park = Feature(shapely.box(-9e4, -9e4, 9e4, 9e4), {"class": "national_park", "names": {"primary": "Grand Canyon National Park"}})
    w = lambda **place: SimpleNamespace(place=place, data={"near": {"land_use": [park]}})
    far = w(county="Coconino County", region="Arizona")
    assert _called(far) == far.place["park"] == "Grand Canyon National Park"
    assert _called(w(locality="Torres del Paine", county="Última Esperanza Province")) == "Torres del Paine"
    assert _called(SimpleNamespace(place={"county": "Coconino County"}, data={"near": {}})) == "Coconino County"
