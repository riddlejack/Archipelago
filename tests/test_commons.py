"""Photos other people gave away."""

import io
import json

import pytest
from PIL import Image

from photocopy import geo, photo
from photocopy.sources import commons


def page(n, lic="CC BY-SA 4.0", lat=44.1070, lon=9.7270, **meta):
    return dict(title=f"File:Harbour {n}.jpg", coordinates=[dict(lat=lat, lon=lon, type="camera")], imageinfo=[dict(
        mime="image/jpeg", width=4032, height=3024, url=f"https://x/full{n}.jpg", thumburl=f"https://x/{n}.jpg", descriptionurl=f"https://c/{n}",
        extmetadata=dict(LicenseShortName=dict(value=lic), Artist=dict(value='<a href="//u">Ann &amp; Bo</a>')),
        commonmetadata=[dict(name=k, value=v) for k, v in dict(FocalLengthIn35mmFilm=26, GPSImgDirection="367855/1122", GPSImgDirectionRef="T", DateTimeOriginal="2022:08:29 15:28:33", **meta).items()])])


def test_only_what_anybody_may_use_is_taken():
    got = commons.parse(dict(query=dict(pages=[page(1), page(2, "CC BY-NC 2.0"), page(3, "Fair use"), page(4, "CC0"), page(5, "Public domain"), page(6, "CC BY-ND 4.0")])))
    assert [p.title for p in got] == ["Harbour 1", "Harbour 4", "Harbour 5"]
    assert got[0].credit == "Ann & Bo, Wikimedia Commons, CC BY-SA 4.0" and got[0].bearing == pytest.approx(327.86, abs=.01)
    assert commons.parse({}) == []


def test_the_choice_is_spread_out():
    same = [page(i) for i in range(5)]
    got = commons.choose(commons.parse(dict(query=dict(pages=same + [page(9, lat=44.1090)]))), geo.Frame(44.107, 9.727), 2)
    assert len(got) == 2 and "Harbour 9" in [p.title for p in got]


def test_what_the_camera_wrote_goes_back_into_the_file(tmp_path, monkeypatch):
    b = io.BytesIO()
    Image.new("RGB", (400, 300), (90, 120, 150)).save(b, "JPEG")
    monkeypatch.setattr(commons.net, "get", lambda *a, **k: b.getvalue())
    s = photo.read(commons.fetch(commons.parse(dict(query=dict(pages=[page(1)])))[0], tmp_path))
    assert (s.lat, s.lon) == pytest.approx((44.1070, 9.7270), abs=1e-5) and s.bearing == pytest.approx(327.86, abs=.02)
    assert s.fov_from == "exif35" and s.utc.startswith("2022-08-29T13:28:33")


def test_a_picture_is_fetched_from_where_all_sizes_are():
    p = page(1)
    p["imageinfo"][0] |= dict(thumburl="https://thumb.wikimedia.org/wikipedia/commons/thumb/4/44/A.jpg/1920px-A.jpg?utm_source=x", url="https://upload.wikimedia.org/wikipedia/commons/4/44/A.jpg?utm_source=x")
    got = commons.parse(dict(query=dict(pages=[p])))[0]
    assert got.file == "https://upload.wikimedia.org/wikipedia/commons/thumb/4/44/A.jpg/1920px-A.jpg" and got.full == "https://upload.wikimedia.org/wikipedia/commons/4/44/A.jpg"


def test_being_busy_is_not_finding_nothing(monkeypatch):
    said = [b'{"error":{"code":"cirrussearch-too-busy-error","info":"Search is currently too busy."}}'] * 2 + [json.dumps(dict(query=dict(pages=[page(1)]))).encode()]
    monkeypatch.setattr(commons.net, "get", lambda *a, **k: said.pop(0))
    monkeypatch.setattr(commons.time, "sleep", lambda s: None)
    assert len(commons.near(1, 2)) == 1


def test_only_wikimedia_is_told_where_the_program_lives():
    from photocopy import net
    assert "github.com" in net.agent(commons.API) and "github.com" in net.agent("https://upload.wikimedia.org/a.jpg")
    for u in ("https://example.org/wikimedia.org", "https://wikimedia.org.example.com/x", "https://overturemaps.org/a"):
        assert "github.com" not in net.agent(u)


def test_a_busy_archive_is_asked_again_only_by_those_who_have_time(monkeypatch):
    busy, fine = b'{"error": {"info": "too many requests"}}', b'{"query": {"geosearch": [{"lat": 48.81, "lon": 14.31, "type": "camera"}, {"lat": 1, "lon": 1, "type": "object"}, {"lat": 48.82, "lon": 14.32}]}}'
    said = []
    monkeypatch.setattr(commons.time, "sleep", lambda s: None)
    monkeypatch.setattr(commons.net, "get", lambda *a, **k: said.append(1) or (fine if len(said) > 2 else busy))
    with pytest.raises(commons.net.Unavailable):
        commons.cameras(48.81, 14.31)
    assert len(said) == 1
    said.clear()
    monkeypatch.setattr(commons, "patient", True)
    assert commons.cameras(48.81, 14.31) == [[48.81, 14.31], [48.82, 14.32]] and len(said) == 3  # where people stood, not what they photographed
