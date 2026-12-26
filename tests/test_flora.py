"""Which plants live where: the right ecoregion, what anybody would look for there, and nothing from the wrong side of the world."""

import json
import re
from pathlib import Path

import numpy as np
import pytest

from photocopy import flora, plants, trees
from photocopy.sources import ecoregions, natives
from photocopy.surface import FOREST, GRASS, ROCK, SAND, SCRUB, SOIL

MIXED = {GRASS: .35, SCRUB: .30, FOREST: .20, SOIL: .10, ROCK: .05}
DRY = {SOIL: .70, SCRUB: .20, GRASS: .05, ROCK: .05}
SHORE = {SAND: .15, GRASS: .30, SCRUB: .30, FOREST: .15, ROCK: .10}
OLD_WORLD = "Cact|Yucca|Opuntia(?! ficus)|Larrea|Agave"  # and prickly pear only round the Mediterranean, where it was planted and stayed

# lat, lon, metres up, the calendar's month, what covers the ground, words of the ecoregion's name;
# species that must be there, and what must not be, anywhere on the whole list of what could grow here
PLACES = {
    "Jackson Hole": (43.80, -110.56, 2050, 8, MIXED, "South Central Rockies", "Artemisia tridentata; Populus angustifolia; Pinus contorta; Picea engelmannii; Festuca idahoensis", "Eucalyptus|Carnegiea|Calluna|Larrea|Ulex"),
    "Jackson Hole in June": (43.80, -110.56, 2050, 6, MIXED, "South Central Rockies", "Artemisia tridentata; Balsamorhiza sagittata", "Eucalyptus|Carnegiea|Calluna"),
    "Tucson": (32.25, -111.20, 800, 3, DRY, "Sonoran", "Carnegiea gigantea; Cylindropuntia; Parkinsonia microphylla", "Yucca brevifolia|Artemisia tridentata|Calluna|Picea"),
    "Joshua Tree": (33.90, -116.20, 1250, 4, DRY, "Mojave", "Yucca brevifolia; Larrea tridentata", "Carnegiea|Calluna|Picea"),
    "Arches": (38.70, -109.50, 1350, 5, DRY, "Colorado Plateau", "Coleogyne ramosissima; Juniperus osteosperma", "Carnegiea|Larrea|Calluna|Eucalyptus"),
    "Monument Valley": (36.983, -110.112, 1708, 4, DRY, "Colorado Plateau", "Juniperus osteosperma", "Carnegiea|Calluna|Eucalyptus"),
    "Boulder": (40.00, -105.30, 1800, 7, MIXED, "", "Pinus scopulorum", "Calluna|Erica |Carnegiea|Eucalyptus"),
    "Loveland Pass": (39.66, -105.88, 3650, 7, MIXED, "Colorado Rockies", "Dryas hookeriana; Silene acaulis", "Calluna|Carnegiea|Eucalyptus|Yucca"),
    "Big Sur": (36.20, -121.70, 150, 5, SHORE, "California|Santa Lucia", "Adenostoma fasciculatum; Eschscholzia californica", "Carnegiea|Calluna|Artemisia tridentata"),
    "Mount Rainier": (46.79, -121.73, 1650, 8, MIXED, "Cascades", "Tsuga mertensiana; Vaccinium", "Eucalyptus|Carnegiea|Calluna"),
    "Smokies": (35.60, -83.50, 1300, 6, MIXED, "Appalachian", "Rhododendron catawbiense", "Eucalyptus|Carnegiea|Artemisia tridentata|Calluna"),
    "Everglades": (25.30, -80.90, 1, 2, MIXED, "", "Serenoa repens; Cladium", "Picea|Calluna|Carnegiea|Eucalyptus"),
    "Denali": (63.50, -150.00, 900, 7, MIXED, "Alaska", "Picea glauca", "Eucalyptus|Carnegiea|Calluna|Artemisia tridentata"),
    "Rannoch Moor": (56.622, -4.80, 438, 8, {GRASS: 1.0}, "Caledon", "Calluna vulgaris; Molinia caerulea; Betula pubescens; Pinus sylvestris", "Artemisia tridentata|Eucalyptus|Carnegiea|Olea"),
    "New Forest": (50.865, -1.615, 32, 6, {FOREST: .75, GRASS: .21}, "English Lowlands", "Fagus sylvatica; Quercus robur; Ilex aquifolium", "Eucalyptus|Olea|Artemisia tridentata"),
    "Buttermere": (54.541, -3.275, 121, 6, MIXED, "Celtic", "Pteridium aquilinum; Quercus petraea", "Eucalyptus|Olea|Artemisia tridentata"),
    "Hallstatt": (47.564, 13.65, 508, 4, MIXED, "Alps", "Picea abies; Fagus sylvatica; Larix decidua", "Eucalyptus|Olea|Artemisia tridentata"),
    "Zermatt": (46.00, 7.75, 2300, 7, MIXED, "Alps", "Rhododendron ferrugineum; Larix decidua; Pinus cembra", "Eucalyptus|Olea|Fagus"),
    "Abisko": (68.354, 18.84, 342, 7, MIXED, "Scandinavian Montane Birch", "Betula pubescens; Empetrum nigrum", "Eucalyptus|Olea|Fagus|Quercus"),
    "Koli": (63.096, 29.806, 305, 7, {FOREST: .94, GRASS: .04}, "taiga", "Vaccinium myrtillus; Picea abies; Pinus sylvestris", "Eucalyptus|Olea|Fagus"),
    "Thingvellir": (64.25, -21.10, 110, 7, MIXED, "Iceland", "Betula pubescens; Empetrum nigrum", "Fagus|Olea|Eucalyptus"),
    "Formentor": (39.959, 3.209, 180, 4, MIXED, "Mediterranean", "Pistacia lentiscus; Pinus halepensis; Ampelodesmos mauritanicus", "Picea|Betula|Carnegiea|Artemisia tridentata"),
    "Santorini": (36.461, 25.375, 124, 6, DRY, "Aegean", "Pistacia lentiscus", "Picea|Betula|Carnegiea|Artemisia tridentata"),
    "Tbilisi": (41.694, 44.81, 391, 6, MIXED, "Azerbaijan", "Paliurus spina-christi", "Picea|Eucalyptus|Haloxylon"),
    "Wadi Rum": (29.60, 35.40, 950, 4, DRY, "", "Haloxylon salicornicum", "Picea|Betula|Eucalyptus"),
    "Teide": (28.25, -16.60, 2200, 6, DRY, "Canary", "Spartocytisus supranubius", "Picea|Betula|Olea"),
    "Serengeti": (-2.30, 34.80, 1550, 2, MIXED, "Acacia-Commiphora", "Vachellia tortilis; Themeda triandra", "Eucalyptus|Calluna|Picea"),
    "Kilimanjaro": (-3.10, 37.40, 3800, 1, MIXED, "East African montane", "Dendrosenecio kilimanjari", "Eucalyptus|Calluna|Picea"),
    "Table Mountain": (-33.96, 18.40, 700, 10, MIXED, "Fynbos", "Protea", "Calluna|Picea|Artemisia tridentata"),
    "Sossusvlei": (-24.70, 15.30, 600, 6, {SAND: .8, SOIL: .2}, "Namib", "Stipagrostis sabulicola", "Calluna|Picea|Eucalyptus"),
    "Uluru": (-25.35, 131.03, 520, 8, {SCRUB: .5, SAND: .2, SOIL: .3}, "Great Sandy-Tanami", "Triodia; Allocasuarina decaisneana", "Calluna|Picea|Artemisia tridentata|Quercus"),
    "Twelve Apostles": (-38.664, 143.104, 48, 3, SHORE, "Southeast Australia", "Leucophyta brownii; Melaleuca lanceolata; Allocasuarina verticillata", "Calluna|Picea|Quercus|Angophora"),
    "Kosciuszko": (-36.45, 148.27, 1950, 1, MIXED, "Australian Alps", "Eucalyptus pauciflora; Poa", "Calluna|Picea|Quercus"),
    "Cradle Mountain": (-41.65, 145.95, 950, 12, MIXED, "Tasmanian", "Gymnoschoenus sphaerocephalus; Nothofagus cunninghamii", "Calluna|Picea|Quercus|Banksia serrata"),
    "Lake Tekapo": (-44.00, 170.50, 720, 12, MIXED, "Canterbury-Otago", "Festuca novae-zelandiae; Discaria toumatou; Lupinus polyphyllus", "Eucalyptus|Artemisia tridentata|Banksia"),
    "Cotopaxi": (-.60, -78.40, 3900, 6, MIXED, "", "Calamagrostis; Chuquiraga jussieui", "Calluna|Picea|Artemisia tridentata"),
    "Uyuni": (-20.10, -67.60, 3700, 1, DRY, "Central Andean", "Leucostele atacamensis", "Calluna|Picea|Carnegiea"),
    "Arenal": (10.471, -84.725, 708, 6, MIXED, "Talamancan", "Heliconia; Cecropia", "Calluna|Picea|Eucalyptus|Carnegiea"),
    "Paine": (-50.95, -73.00, 200, 12, MIXED, "Magellanic", "Nothofagus pumilio; Embothrium coccineum", "Calluna|Picea|Eucalyptus"),
    "Everest": (27.90, 86.80, 4300, 6, MIXED, "Himalayan alpine", "Rhododendron; Juniperus indica", "Calluna|Eucalyptus|Artemisia tridentata"),
    "Gobi": (43.70, 102.30, 1300, 7, DRY, "", "Haloxylon ammodendron", "Calluna|Picea|Eucalyptus"),
    "Hakone": (35.20, 139.00, 750, 5, MIXED, "Taiheiyo", "Fagus; Rhododendron", "Calluna|Eucalyptus|Artemisia tridentata"),
    "Haleakala": (20.72, -156.22, 2800, 7, DRY, "Hawai", "Argyroxiphium sandwicense", "Calluna|Picea|Carnegiea"),
}
EUROPE_AFRICA_ASIA = lambda lat, lon: -25 < lon < 180 and not (lat < -10 and lon > 110)


def _chosen(lat, lon, elev, month, there, seen=None, water=dict(fresh=True, sea=False)):
    season = (month - 1 + (6 if lat < -12 else 0)) % 12 + 1
    p = flora.at(lat, lon)
    return p, *flora.choose(p, elev, season, there, water, seen), flora.likely(p, elev, season, there, water)


@pytest.mark.parametrize("where", PLACES)
def test_what_belongs_and_what_does_not(where):
    lat, lon, elev, month, there, region, some, none = PLACES[where]
    p, brush, flowers, pool = _chosen(lat, lon, elev, month, there, water=dict(fresh=True, sea=there is SHORE))
    assert re.search(region, p.region.name)
    assert 3 <= len([q for q in brush if not q.known.get("fed")]) <= 6 or there == {SAND: .8, SOIL: .2}
    assert len(flowers) <= 5
    wood = flora.trees(p, elev)
    here = [q.latin for q in brush + flowers] + [t.latin for part in ("land", "river") for t, s in wood[part] if s > .02] + [g["latin"] for g in flora.grass(flora.zones(p, elev), 7)["names"]]
    for want in some.split("; "):
        assert any(re.match(want, v) for v in here), (want, here)
    every = [q.latin for _, _, q in pool] + [t.latin for part in ("land", "river") for t, _ in wood[part]]
    assert not [v for v in every if re.match(none, v)]
    if EUROPE_AFRICA_ASIA(lat, lon):
        assert not [v for v in every if re.match(OLD_WORLD, v)]
    if "Opuntia ficus-indica" in every:
        assert not EUROPE_AFRICA_ASIA(lat, lon) or 27 < lat < 46 or lat < 0


def test_every_ecoregion_has_a_flora():
    regions = ecoregions.regions()
    assert len({r.name for r in regions}) == 847  # 846 and the ice
    homes = flora._homes()
    assert not [r.name for r in regions if not homes[r.name] and r.name != ecoregions.ICE]
    for r in regions:
        for f, _ in homes[r.name]:
            assert flora.floras()[f].high in flora.floras() and flora.floras()[f].sward in flora.swards()
            assert f in flora.woods() and flora.floras()[f].town in flora.towns()


def test_the_catalogue_says_only_what_the_viewer_can_grow():
    every = flora.catalogue()
    assert len(every) > 900
    homes = set(flora.floras())
    for q in every:
        assert q.form in flora.BUSH or q.form in flora.FLOWER
        assert set(q.floras) <= homes and q.per and 0 < q.h[0] < q.h[1]
        assert re.match(r"[A-Z][a-z-]+( |$)", q.latin), q.latin
        assert not q.flowers or "m" in q.known
    looks = {t.look for w in flora.woods().values() for part in w.values() for t in part} | {t.look for T in (*flora.towns().values(), *(c[-1] for c in flora._cities())) for t in T}
    assert looks <= set(trees.NAMES)
    assert all(f.low in trees.NAMES and f.kind in "mediterranean alpine desert steppe boreal heath temperate tropic".split() for f in flora.floras().values())


def test_a_famous_city_has_its_own_street_trees():
    def town(lat, lon, elev):
        return [t.latin for t, _ in flora.trees(flora.at(lat, lon), elev)["town"]]
    seville, washington, hongkong, orleans, pretoria, atlanta = (town(*w) for w in ((37.39, -5.99, 10), (38.9, -77.03, 10), (22.29, 114.17, 10), (29.96, -90.07, 1), (-25.76, 28.23, 1371), (33.75, -84.39, 320)))
    assert seville[0] == "Citrus x aurantium" and hongkong[0] == "Ficus microcarpa" and orleans[0] == "Quercus virginiana" and pretoria[0] == "Jacaranda mimosifolia"
    assert "Sabal palmetto" not in washington and "Acer platanoides" not in atlanta and "Platanus x hispanica" not in hongkong
    assert not {"Mangifera indica", "Delonix regia"} & set(pretoria)  # frost


def test_brush_covers_as_much_as_it_should():
    """Sage country is a third open, a moor is closed, a desert is mostly bare."""
    def cover(where, c):
        lat, lon, elev, month, there, *_ = PLACES[where]
        p, brush, *_ = _chosen(lat, lon, elev, month, there)
        d = flora.densities(brush, flora.zones(p, elev))
        return 1 - np.exp(-sum(d[q].get(c, 0) * flora.footprint(q) * .7 for q in brush))
    assert .15 < cover("Jackson Hole", SCRUB) < .6
    assert .5 < cover("Rannoch Moor", SCRUB)
    assert cover("Tucson", SCRUB) < .35 and cover("Sossusvlei", SAND) < .08


def test_up_a_mountain_one_flora_gives_way_to_the_next():
    p = flora.at(46.0, 7.75)
    low, high = flora.trees(p, 700), flora.trees(p, 2100)
    share = lambda T, latin: sum(s for t, s in T["land"] if t.latin.startswith(latin))
    assert share(low, "Fagus") > .1 and not share(high, "Fagus") and share(high, "Larix") > .2 and high["tall"] < low["tall"]
    assert next(iter(flora.zones(p, 700))) != next(iter(flora.zones(p, 2700)))
    assert flora.climate(46.0, 7.75, 2700, {}) == "alpine" and flora.climate(46.0, 7.75, 700, {}) == "temperate"
    # the look the viewer draws is the sum of the real ones
    g = trees.growing(p, 700)
    assert all(abs(g[k].sum() - 1) < 1e-6 for k in ("land", "river", "town"))


def test_the_months_turn_things():
    lat, lon, elev, _, there, *_ = PLACES["Rannoch Moor"]
    heather = next(q for q in flora.catalogue() if q.latin == "Calluna vulgaris")
    assert flora.dressed(heather, 8, .5)[1] and not flora.dressed(heather, 4, .5)[1]
    fern = next(q for q in flora.catalogue() if q.latin == "Pteridium aquilinum")
    green, brown = flora.dressed(fern, 7, .5)[0], flora.dressed(fern, 1, .5)[0]
    assert green[1] > green[0] and brown[0] > brown[1]
    assert not [q for q in _chosen(lat, lon, elev, 1, there)[2]]  # nothing flowers on the moor in January


def test_a_bush_has_turned_as_far_as_the_photo_of_that_day_shows():
    hawthorn = next(q for q in flora.catalogue() if "aut" in q.known and q.known.get("bare"))
    red = lambda c: c[0] / c[1]
    some = [red(flora.dressed(hawthorn, 10, .5, t)[0]) for t in (None, .1, .5, .9)]
    assert some[1] < some[2] < some[3] and some[1] < some[0]
    assert flora.dressed(hawthorn, 11, .5)[0] == flora.TWIG != flora.dressed(hawthorn, 11, .5, .4)[0]


def test_what_people_recorded_counts_for_more():
    """A made-up list of records: what was met rises, its genus a little, and what many people never met falls."""
    lat, lon, elev, month, there, *_ = PLACES["Jackson Hole"]
    rank = lambda pool: {q.latin: w for w, _, q in pool}
    p = flora.at(lat, lon)
    ask = lambda seen: rank(flora.likely(p, elev, month, there, dict(fresh=True), seen))
    before = ask(None)
    seen = [("Purshia tridentata (Pursh) DC.", "antelope bitterbrush", "Rosaceae", 60), ("Lupinus sericeus", "silky lupine", "Fabaceae", 25), ("Homo sapiens", None, None, 900)]
    after = ask(seen)
    assert after["Purshia tridentata"] > 1.5 * before["Purshia tridentata"]
    lupin = next(v for v in before if v.startswith("Lupinus") and v != "Lupinus sericeus")
    assert before[lupin] < after[lupin] < 1.5 * before[lupin]
    assert after["Berberis repens"] < .7 * before["Berberis repens"]
    few = ask([("Purshia tridentata", None, None, 4)])
    assert few["Berberis repens"] > .95 * before["Berberis repens"]  # a handful of records says nothing about what is not there
    # and one that no table puts here, but people did, gets in
    assert "Calluna vulgaris" not in before and "Calluna vulgaris" in ask([("Calluna vulgaris", "heather", "Ericaceae", 400)])
    brush, _ = flora.choose(p, elev, month, there, {}, [("Purshia tridentata", None, None, 300), ("Artemisia tridentata", None, None, 500)])
    assert {"Purshia tridentata", "Artemisia tridentata"} <= {q.latin for q in brush}


def test_nobody_to_ask_is_no_trouble():
    assert flora._seen(None) == ({}, {}, 0) and flora.reeds("Nowhere") == flora.reeds("Palearctic")
    out_at_sea = flora.at(0.0, -30.0)
    assert out_at_sea.homes and flora.choose(out_at_sea, 0, 6, MIXED)


def test_the_valleys_between_the_andes_are_dry():
    """The map of ecoregions has them in cloud forest: Cusco stood in a jungle with palms, and Machu Picchu, a day's walk on, does."""
    named = lambda lat, lon, elev, part="land": {t.latin for t, _ in flora.trees(flora.at(lat, lon), elev)[part]}
    for lat, lon, elev in ((-13.516, -71.979, 3400), (-13.305, -72.115, 2870), (-.22, -78.51, 2820), (4.6, -74.08, 2640), (-9.53, -77.53, 3050), (-19.05, -65.26, 2800)):
        assert set(flora.zones(flora.at(lat, lon), elev)) == {"quechua"}
        assert "Eucalyptus globulus" in named(lat, lon, elev) and "Podocarpus oleifolius" not in named(lat, lon, elev)
        assert not {t for t in named(lat, lon, elev, "town") if t.split()[0] in ("Syagrus", "Phoenix", "Ficus")}
    assert "neocloud" in flora.zones(flora.at(-13.163, -72.545), 2430)
    assert "atacama" in flora.zones(flora.at(-16.399, -71.537), 2330)
    assert "Phoenix canariensis" not in named(-15.84, -70.028, 3830, "town")


def _tables():
    """(species, flora, common name) of every plant, wild tree and ruling grass."""
    yield from ((q.latin, f, q.name) for q in flora.catalogue() for f in q.floras)
    yield from ((t.latin, f, t.name) for f, w in flora.woods().items() for part in w.values() for t in part)
    yield from ((flora.swards()[f.sward]["latin"], f.name, flora.swards()[f.sward]["name"]) for f in flora.floras().values())


def test_every_name_is_one_the_published_flora_knows():
    known = natives.species()
    assert not ({latin for latin, *_ in _tables()} | {t.latin for T in (*flora.towns().values(), *(c[-1] for c in flora._cities())) for t in T}) - set(known)
    assert known["Artemisia tridentata"][1] > {"WYO", "NEV"} and not known["Artemisia tridentata"][3]


def test_no_species_stands_in_a_flora_that_kew_has_it_nowhere_in():
    """Run viewer/tools/natives.py after adding one."""
    _, grid, names, known = natives._all()
    _, ny, nx, starts, to, regions = ecoregions._map()
    eco = np.repeat(np.r_[np.uint16(0), to], np.diff(np.r_[0, starts, ny * nx])).reshape(ny, nx)[::2, ::2]
    lands = {f: set() for f in flora.floras()}
    for pair in np.unique(eco.astype(np.int64) * 1000 + grid):
        r, v = divmod(int(pair), 1000)
        if r and v:
            for f, _ in flora._homes()[regions[r - 1].name]:
                lands[f].add(names[v - 1][0])
                lands[flora.floras()[f].high].add(names[v - 1][0])
    for lat, lon, _ in flora._lee():  # (no ecoregion has the dry valleys of the Andes)
        lands["quechua"] |= {*natives.lands(round(lat, 2), round(lon, 2))}
    wrong = {(latin, f) for latin, f, name in _tables() if not name.startswith("planted ") and not (known[latin][1] | known[latin][2]) & lands[f]}
    assert not wrong


def test_the_published_flora_has_the_last_word():
    jackson, uinta = flora.at(43.6, -110.7), flora.at(40.7, -110.9)
    assert natives.name(jackson.lands[0]) == "Wyoming" and jackson.status("Artemisia tridentata") == "native"
    assert jackson.status("Calluna vulgaris") == "absent" and jackson.status("Bellis imaginaria") == "unlisted"
    # where a species stops at a border, a cousin native beyond it takes its place, under its own name
    fell = next(t for t in flora.woods()["tundra"]["land"] if t.latin == "Betula pubescens czerepanovii")
    near = flora.at(70.0, 100.0).ours(fell)
    assert near.latin.startswith("Betula ") and near.latin != fell.latin and near.name == "kin of mountain birch"
    # and nothing that is chosen anywhere is something Kew has nowhere near
    for lat, lon, elev, month, there, *_ in PLACES.values():
        p, brush, flowers, _ = _chosen(lat, lon, elev, month, there)
        wood = [t for part in ("land", "river") for t, _ in flora.trees(p, elev)[part] if not t.planted]
        asked = [q for q in brush + flowers + wood if q.latin in natives.species()]
        assert asked and not [q.latin for q in asked if p.status(q.latin) == "absent"]
    assert uinta.lands[0] == "UTA"


def test_a_world_says_what_grows_in_it(world, bundle):
    w = world
    p = w.data["plants"]
    names = p["flora"]
    assert names["ecoregion"] == "Alps conifer and mixed forests" and names["how"] == "inferred"
    assert {"Picea abies", "Fagus sylvatica"} <= {t["latin"] for t in names["trees"]}
    assert [b["name"] for b in p["bushes"] if b.get("name")] == [q["name"] for q in names["shrubs"]]
    assert all({"form", "leaf", "h", "per", "wide", "bloom", "wet", "slope", "fed"} <= set(b) for b in p["bushes"])
    assert all({"form", "colour", "h", "per", "months", "eye", "size"} <= set(b) for b in p["flowers"])
    assert len(p["sward"]) == plants.MOWN + 1 and min(map(len, p["sward"])) == 9
    said = next(r for r in w.receipt if r["part"] == "kinds of plants")
    assert said["how"] == "inferred" and "Picea abies" in said["detail"]
    assert w.credits["ecoregions"] == ecoregions.CREDIT
    doc = json.loads((bundle / "world.json").read_text())
    assert doc["flora"]["shrubs"] == names["shrubs"] and "flora" not in doc["plants"]
    assert ecoregions.CREDIT[0] in [c["name"] for c in doc["credits"]]


def test_no_trunk_stands_in_the_road():
    import shapely
    road = shapely.LineString([(-50, 0), (50, 0)])
    T = np.array([[0, 2.9, 18, 5], [10, -.5, 18, 5], [20, 6, 18, 5], [30, 2.9, 18, 9]], np.float32)
    P = trees.off_road(T, np.array([True, True, True, False]), [(road, 4.1)])
    assert abs(P[0, 1] - 4.15 - .022 * 18) < 1e-3 and P[0, 3] == 5
    assert P[1, 3] == 0
    assert (P[2:] == T[2:]).all()
    bush = np.array([[0, 3, 3, 2], [10, 3, 9, 4]], np.float32)  # and no bush hangs over a drive, though a crown may
    P = trees.off_road(bush, np.array([True, True]), [(road, 2.5, True)])
    assert P[0, 1] > 2.5 + .8 * 2 and (P[1] == bush[1]).all()
    assert (trees.off_road(bush, np.array([True, True]), [(road, 2.5)]) == bush).all()


def test_no_tree_on_tundra_or_high_ice_but_in_high_towns():
    kinds = lambda lat, lon, up, part: [t.name for t, _ in flora.trees(flora.at(lat, lon), up)[part]]
    for lat, lon, up in ((78.22, 15.63, 10), (63.75, -68.5, 20), (28.004, 86.857, 5300), (-77.85, 166.68, 20)):
        assert not kinds(lat, lon, up, "land") and not kinds(lat, lon, up, "town")
    assert kinds(-16.5, -68.17, 3800, "town") and kinds(29.65, 91.1, 3650, "town") and kinds(33.2, 103.9, 2500, "land")


def test_streets_are_planted_with_what_lives_there():
    street = lambda lat, lon, up: {t.name for t, _ in flora.trees(flora.at(lat, lon), up)["town"]}
    assert "olive" not in street(34.555, 69.21, 1800) and "olive" not in street(39.93, 32.86, 900) and "olive" in street(41.12, 16.87, 10)
    assert "jacaranda" in street(9.03, 38.74, 2350) and "mango" not in street(9.03, 38.74, 2350) and "mango" in street(6.5, 3.4, 10)
    assert "London plane" not in street(55.03, 82.92, 150) and "date palm" in street(31.63, -7.98, 460)


def test_nothing_roots_at_the_foot_of_a_quay():
    from types import SimpleNamespace
    import shapely
    from photocopy import plants
    canal = dict(poly=shapely.box(-10, -300, 10, 300))
    w = lambda **k: SimpleNamespace(data=k, grids=[SimpleNamespace(half=256.0, cx=0.0, cz=0.0)])
    side = lambda x: (np.array([[x, -300.0], [x, 300.0]]), None, None)
    assert plants._quayed(w(), [canal]) == 0
    assert plants._quayed(w(embanked=[side(-10), side(10)]), [canal]) > .95
    assert .4 < plants._quayed(w(embanked=[side(-10)]), [canal]) < .55


def test_every_form_is_one_the_viewer_grows_and_fits_its_genus():
    src = Path(__file__).parent.parent / "viewer" / "src"
    drawn = "".join((src / f).read_text() for f in ("plant-grow.ts", "plant-bush.ts", "plants.ts"))
    assert not [f for f in flora.BUSH if f"'{f}'" not in drawn and not re.search(rf"\b{f}: ", drawn)]
    genus = {"Phormium": "flax", "Dicksonia": "treefern", "Cyathea": "treefern", "Cibotium": "treefern", "Agave": "rosette", "Dasylirion": "swords"}
    for q in flora.catalogue():  # New Zealand's flax stood before Mitre Peak as an agave, and Tasmania's tree ferns as yuccas
        assert q.form == genus.get(q.latin.split()[0], q.form), q.latin
