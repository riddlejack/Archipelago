"""What a photo file says about itself."""

from datetime import datetime

import pytest
from PIL import ExifTags, Image

from photocopy import photo

B, G = ExifTags.Base, ExifTags.GPS


def jpeg(path, size=(400, 300), base=None, exif=None, gps=None):
    e = Image.Exif()
    for k, v in (base or {}).items():
        e[k] = v
    if exif:
        e.get_ifd(ExifTags.IFD.Exif).update(exif)
    if gps:
        e.get_ifd(ExifTags.IFD.GPSInfo).update(gps)
    Image.new("RGB", size, (90, 120, 60)).save(path, exif=e)
    return path


SYDNEY = {G.GPSLatitudeRef: "S", G.GPSLatitude: (33.0, 51.0, 24.48), G.GPSLongitudeRef: "E", G.GPSLongitude: (151.0, 12.0, 54.0), G.GPSImgDirectionRef: "T", G.GPSImgDirection: 214.5,
          G.GPSHPositioningError: 4.7}


def test_place_time_bearing_and_lens(tmp_path):
    s = photo.read(jpeg(tmp_path / "a.jpg", base={B.Make: "Apple", B.Model: "iPhone"}, gps=SYDNEY,
                        exif={B.DateTimeOriginal: "2025:01:02 18:30:00", B.OffsetTimeOriginal: "+11:00", B.FocalLengthIn35mmFilm: 26}))
    assert s.lat == pytest.approx(-33.8568) and s.lon == pytest.approx(151.215)
    assert s.bearing == 214.5 and s.accuracy_m == pytest.approx(4.7, abs=0.01)
    assert s.utc.startswith("2025-01-02T07:30:00") and s.clock == "offset"
    assert s.fov_from == "exif35" and s.vfov == pytest.approx(photo.vfov_from_35(26, 400, 300))


def test_nothing_is_made_up_when_the_photo_says_nothing(tmp_path):
    s = photo.read(jpeg(tmp_path / "a.jpg"))
    assert s.lat is None and s.utc is None and s.bearing is None and s.clock == "missing" and s.fov_from == "assumed"


def test_null_island_and_magnetic_bearings_are_not_believed(tmp_path):
    zero = {G.GPSLatitudeRef: "N", G.GPSLatitude: (0.0, 0.0, 0.0), G.GPSLongitudeRef: "E", G.GPSLongitude: (0.0, 0.0, 0.0)}
    assert photo.read(jpeg(tmp_path / "a.jpg", gps=zero)).lat is None
    assert photo.read(jpeg(tmp_path / "b.jpg", gps=SYDNEY | {G.GPSImgDirectionRef: "M"})).bearing is None


def test_a_photo_on_its_side_is_stood_up(tmp_path):
    p = jpeg(tmp_path / "a.jpg", base={B.Orientation: 6})
    assert (photo.read(p).width, photo.read(p).height) == (300, 400) == photo.load(p).size


def test_a_clock_with_no_zone_uses_the_place(tmp_path):
    s = photo.read(jpeg(tmp_path / "a.jpg", gps=SYDNEY, exif={B.DateTimeOriginal: "2025:01:02 18:30:00"}))
    assert s.clock == "inferred" and datetime.fromisoformat(s.utc).hour in (7, 8)


def test_35mm_equivalent_is_measured_on_the_diagonal():
    assert photo.vfov_from_35(24, 36, 24) == pytest.approx(53.13, abs=0.01)
    assert photo.vfov_from_35(24, 24, 36) == pytest.approx(73.74, abs=0.01)
