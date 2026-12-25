"""Which animals live here: birds in the air, on the water and on the ground, and beasts that graze.

Nobody saw these ones. The kinds are the ones people have written down round here at this time of year (sources/gbif.py) or,
where few have, the usual ones for this part of the Earth, this height, this month and this hour. The receipt says which. The viewer grows them from a few numbers each (viewer/src/life-shape.ts holds the bodies) and
finds each a place to be: grass for a herd, still water for a duck, a thermal for an eagle.
"""

from __future__ import annotations

import hashlib
import math

import numpy as np

from . import geo, plants, surface
from .buildings import linear
from .surface import ASPHALT, FIELD, FOREST, GRASS, PAVING, ROCK, SAND, SCRUB, SNOW

GREEN_YEAR = (1, 12)
WARM, COLD = "mediterranean tropic desert", "boreal arctic alpine"
MILD = "temperate heath mediterranean steppe"
KINDS = {"steppe", "mediterranean", "heath", "temperate", "alpine", "boreal", "tropic", "desert", "arctic"}


# Where on the map a kind really lives, as boxes of (south, north, west, east), for those whose region, climate and latitude alone
# would put them where a birder would frown: no rough-legged buzzard has nested in Iceland, nor a tern in Yosemite Valley.
RANGE = {
    "common tern": [(38, 62, -106, -52), (34, 71, -11, 180)],
    "arctic tern": [(60, 85, -180, 180), (50, 60, -11, 16), (42, 60, -72, -50)],
    "herring gull": [(45, 71, -25, -5), (47, 71, -5, 45), (30, 70, 100, 180), (30, 70, -170, -121), (30, 62, -98, -50)],
    "yellow-legged gull": [(28, 47, -32, 42)],
    "ring-billed gull": [(24, 56, -125, -52)],
    "gannet": [(48, 71, -25, 12), (42, 48, -12, -1), (30, 52, -77, -50)],
    "rough-legged buzzard": [(60, 76, 10, 180), (56, 76, -170, -55)],
    "buzzard": [(36, 66, -11, 60), (30, 58, 80, 150)],
    "golden eagle": [(25, 72, -170, -98), (36, 71, -11, 180)],
    "osprey": [(24, 68, -170, -52), (36, 70, -11, 180), (-45, 0, 110, 180)],
    "white-tailed eagle": [(50, 72, -25, 180)],
    "red kite": [(36, 58, -10, 26)],
    "griffon vulture": [(35.5, 45.6, -9.6, 7.2), (38.8, 41.4, 8, 10), (39, 45.5, 14.4, 27.5), (34.7, 35.8, 23, 27), (27, 44, 29, 95)],
    "barn swallow": [(18, 66, -170, -52), (28, 68, -11, 180)],
    "swift": [(28, 68, -11, 105)],
    "carrion crow": [(45.8, 58, -5.8, 13), (36, 41.3, -9.6, 0.3), (41.3, 45.8, -9.6, 7.3), (28, 68, 85, 180)],
    "hooded crow": [(36, 45.8, 7.3, 14), (51, 55.5, -11, -5.5), (55.5, 63, -11, -4), (54, 71, 4, 70), (29, 71, 13, 60)],
    "magpie": [(36, 40.8, -9.6, 0.3), (40.8, 71, -11, 180), (37, 40.8, 12, 60), (22, 45, 100, 150), (33, 65, -170, -95)],
    "alpine chough": [(43.5, 47.9, 5.5, 16), (42, 43.6, -6.5, 3), (38, 46, 15, 26), (27, 44, 38, 100)],
    "oystercatcher": [(47, 71, -25, 60), (39, 48, 12, 60), (24, 45, -82, -50), (30, 62, -170, -115), (20, 65, 110, 150), (-48, -10, 110, 180)],
    "shag": [(34, 46, 0, 36), (48, 71, -25, -4), (54, 71, -8, 32), (36, 48.9, -10, 0)],
    "Atlantic puffin": [(60, 71, -25, 32), (49.8, 62, -11, -1), (43, 60, -70, -50)],
    "golden plover": [(60, 71, -25, 90), (53, 60, -11, 12)],
    "common merganser": [(44, 71, -25, 160), (35, 70, -170, -52)],
    "mute swan": [(38, 62, -11, 60)],
    "elk": [(33, 60, -116.8, -100), (38.5, 50, -125, -121.6)],
    "pronghorn": [(39.8, 45, -121.5, -111), (41, 53, -114, -99), (31, 42, -115, -99), (26, 32, -116, -104)],  # sagebrush and short grass, east of the Sierra and the Cascades
    "bighorn sheep": [(27, 60, -121, -102)],
    "moose": [(56, 71, 4, 180), (52, 58, 18, 180), (40, 72, -115.5, -104.5), (47.5, 72, -170, -52), (43, 48, -75, -60)],
    "reindeer": [(63.9, 66.2, -16.6, -13.2), (60, 71.3, 5, 180), (76, 81, 10, 34), (54, 84, -170, -26)],
    "red deer": [(36, 64, -11, 90), (-48, -34, 166, 179)],
    "roe deer": [(50, 64, -5.8, 160), (42, 50, -5, 160), (38.3, 43, -9, 0), (37.5, 46, 10.5, 60)],
    "chamois": [(43.6, 48.3, 5.4, 16.6), (42.2, 43.4, -6.6, 2.9), (41.4, 43.1, 13, 14.4), (38.5, 46.5, 14.4, 27), (39, 44, 38, 49)],
    "ibex": [(44, 47.9, 5.6, 14.6), (36, 43.4, -8.5, 2.0), (12, 34, 32, 60), (30, 52, 66, 110)],
    "wild goat": [(38.6, 40.2, 1, 4.5), (41.3, 43.1, 8.5, 9.7), (34.5, 41, 19.5, 29), (30, 42, 29, 66), (-30, 23, -180, -108), (52, 59, -11, -2)],
}


def region(lat: float, lon: float) -> str:
    """Which of the world's animal kingdoms this is, two letters. Coarse on purpose."""
    if lat < -56:
        return "AN"
    if lon < -30:
        if lat > 58 and lon > -73:
            return "NA"
        if lat > 24 and lon < -50:
            return "NA"
        return "LA" if -118 < lon < -34 or lat < -20 and lon < -65 else "OC"
    if -48 < lat < -33 and lon > 165:
        return "NZ"
    if -45 < lat < -10 and 112 < lon < 155:
        return "AU"
    if lat > 36 and lon < 45 or lat > 45 and lon < 60:
        return "EU"
    if lat >= 17 and lon < 62:
        return "ME"
    if lon < 60:
        return "AF"
    if 5 < lat < 31 and lon < 92:
        return "IN"
    if lat > 24:
        return "EA"
    return "SE" if -11 < lat and 72 < lon < 151 else "OC"


def _dress(d: dict) -> dict:
    return {k: [round(v, 4) for v in linear(c)] for k, c in d.items()}


def bird(name, form, size, slot, where, kinds="*", needs="", months=GREEN_YEAR, group=(1, 1), rank=1.0, air=None, rest=None, on=None, lat=(0, 90), wild=False, night=False, **dress):
    """size: bill to tail, metres. night: an owl, out once it is dusk and only then. air: how it flies (soar, loop, dart, line). rest: the share of them that sit instead, and `on` what."""
    return dict(name=name, plan="bird", form=form, size=size, slot=slot, where=set(where.split()), kinds=KINDS if kinds == "*" else set(kinds.split()), needs=needs, months=months,
                group=group, rank=rank, air=air, rest=rest if rest is not None else (0 if air else 1), on=on, lat=lat, wild=wild, night=night, dress=dress)


def beast(name, form, size, where, kinds="*", needs="open", months=GREEN_YEAR, group=(4, 7), rank=1.0, slot="herd", on="grass", lat=(0, 90), lon=None, horns=None, male=None,
          marks=None, wild=True, dusk=False, **dress):
    """size: height at the shoulder, metres. horns: what all of them wear; male: how one in several differs. marks: a pattern over the coat. dusk: out only when the sun is low or down."""
    return dict(name=name, plan="beast", form=form, size=size, slot=slot, where=set(where.split()), kinds=KINDS if kinds == "*" else set(kinds.split()), needs=needs, months=months,
                group=group, rank=rank, on=on, lat=lat, lon=lon, horns=horns, male=male, marks=marks, wild=wild, dusk=dusk, dress=dress)


GULL = dict(back="#a9b0b6", belly="#f0f0ec", head="#f3f3ef", wing="#a9b0b6", tip="#2a2a2c", under="#e4e6e6", tail="#f2f2ee", bill="#d9a728", leg="#c99a86")
CROW = dict(back="#1b1b1f", belly="#1a1a1d", head="#19191d", wing="#1c1c21", tip="#141417", under="#232327", tail="#17171a", bill="#1e1e20", leg="#1e1e20")
SWAN = dict(back="#eceae2", belly="#efede6", head="#ece6d6", wing="#efeee8", tip="#eceae2", under="#e6e5de", tail="#edebe4")
FAWN = dict(coat="#a27a4e", belly="#ddd2bd", rump="#e6dcc8", neck="#9a7146", face="#8d6840", leg="#8f6d48", muzzle="#33291f", mane="#8a653d", tail="#6d4d2e", horn="#6d5f4b")

SPECIES = [
    # ---- what hangs in the sky
    bird("bald eagle", "eagle", .88, "soar", "NA", needs="river|lake|sea", lat=(33, 72), group=(1, 2), rank=1.6, air="soar",
         back="#33261b", belly="#2e2219", head="#efece2", wing="#3a2c20", tip="#1f1813", under="#392b20", tail="#eeebe2", bill="#dba62c", leg="#d6a42e"),
    bird("golden eagle", "eagle", .84, "soar", "NA EU EA", "alpine steppe heath boreal", group=(1, 2), rank=1.1, air="soar",
         back="#46331f", belly="#3b2a1b", head="#7c5a34", wing="#5a432b", tip="#241b13", under="#46362a", tail="#3a2c20", bill="#3a3733", leg="#c9a03a"),
    bird("osprey", "osprey", .58, "soar", "NA EU EA AU", needs="river|lake|sea", months=(4, 9), group=(1, 2), rank=1.0, air="soar",
         back="#453529", belly="#eeebe2", head="#e9e4d8", mask="#3a2c21", wing="#4b3a2c", tip="#241c16", under="#cfc8ba", tail="#8a7a66", bill="#26241f", leg="#b9b6a8"),
    bird("red-tailed hawk", "hawk", .53, "soar", "NA", "temperate mediterranean steppe desert boreal", group=(1, 2), rank=.9, air="soar",
         back="#5a4430", belly="#d9ccb4", head="#5d452f", wing="#66503a", tip="#2e241b", under="#d3c8b4", tail="#a4582f", bill="#3a3833", leg="#cda43b"),
    bird("buzzard", "hawk", .52, "soar", "EU EA", "temperate heath boreal steppe mediterranean", needs="farm|open|wood", group=(1, 3), rank=1.0, air="soar",
         back="#523d2a", belly="#a48c6c", head="#58422d", wing="#5b4631", tip="#2a2019", under="#b3a28a", tail="#8b755a", bill="#3a3833", leg="#cda43b"),
    bird("red kite", "kite", .63, "soar", "EU", "temperate heath mediterranean", needs="farm|open", group=(1, 3), rank=.8, air="soar",
         back="#7c4526", belly="#96542c", head="#c3bcae", wing="#7f5534", tip="#221b16", under="#8f6b4c", tail="#b5622f", bill="#c7a23c", leg="#cda43b"),
    bird("black kite", "kite", .56, "soar", "AF IN SE ME AU EA", "tropic desert mediterranean temperate steppe", needs="town|farm|river|lake|open", group=(2, 6), rank=1.1, air="soar",
         back="#4a3726", belly="#54402d", head="#6a5642", wing="#54412f", tip="#1f1914", under="#6b5541", tail="#59452f", bill="#33312c", leg="#c9a541"),
    bird("griffon vulture", "vulture", 1.02, "soar", "EU ME IN", "mediterranean alpine desert steppe", needs="crag|open", group=(3, 7), rank=1.0, lat=(0, 47), air="soar",
         back="#8d6d49", belly="#8a6946", head="#dcd3c2", wing="#96764f", tip="#28211b", under="#83684a", tail="#2a221c", bill="#8f8878", leg="#8a8478"),
    bird("white-backed vulture", "vulture", .92, "soar", "AF", "tropic desert steppe mediterranean", needs="open", group=(4, 8), rank=1.5, air="soar",
         back="#7d6549", belly="#8b7355", head="#4b433b", wing="#85694a", tip="#241d18", under="#c0b193", tail="#28211b", bill="#2d2a26", leg="#3a3631"),
    bird("turkey vulture", "vulture", .72, "soar", "NA LA", "temperate mediterranean desert steppe tropic", needs="open|farm|crag", months=GREEN_YEAR, group=(2, 5), rank=.9, lat=(0, 48), air="soar",
         back="#2b2320", belly="#28211d", head="#a34338", wing="#30271f", tip="#4d453e", under="#6a625b", tail="#3a332d", bill="#d9d2c4", leg="#a08c80"),
    bird("Andean condor", "vulture", 1.2, "soar", "LA", "alpine steppe desert", lat=(0, 56), needs="crag|open", group=(1, 3), rank=1.6, air="soar",
         back="#1b1a1c", belly="#1a191b", head="#8c5a50", wing="#c9c7c2", tip="#161517", under="#222022", tail="#1b1a1c", bill="#cfc6b4", leg="#4a4643"),
    bird("wedge-tailed eagle", "eagle", .95, "soar", "AU", "desert steppe temperate mediterranean tropic", group=(1, 2), rank=1.1, air="soar",
         back="#2a211b", belly="#271f1a", head="#4d3422", wing="#3d2e22", tip="#1b1613", under="#33281f", tail="#241c17", bill="#b9b0a0", leg="#c8bfae"),
    bird("white-bellied sea eagle", "eagle", .8, "soar", "AU SE IN", needs="sea", group=(1, 2), rank=1.4, air="soar",
         back="#6f7376", belly="#f1f0ec", head="#f2f1ed", wing="#74787b", tip="#2d2e30", under="#e9e8e3", tail="#ecebe6", bill="#74777a", leg="#d8d2bc"),
    bird("white-tailed eagle", "eagle", .85, "soar", "EU EA", "boreal arctic temperate", needs="sea|lake|river", lat=(50, 75), group=(1, 2), rank=1.4, air="soar",
         back="#6b5740", belly="#5c4936", head="#a8967c", wing="#6d5a45", tip="#2a221b", under="#4d3f32", tail="#ecebe6", bill="#d8b442", leg="#d8b442"),
    bird("white stork", "stork", 1.05, "soar", "EU ME AF", "temperate mediterranean steppe tropic", needs="farm", months=(4, 8), group=(2, 5), rank=.9, lat=(0, 56), air="soar",
         back="#efeee8", belly="#efeee9", head="#f0efe9", wing="#eeede7", tip="#1b1b1e", under="#ecebe5", tail="#ecebe5", bill="#c43f26", leg="#c5452b"),
    bird("rough-legged buzzard", "hawk", .55, "soar", "EU EA NA", "arctic", months=(5, 9), group=(1, 2), rank=1.0, air="soar",
         back="#54422f", belly="#cfc4b0", head="#c9bca4", wing="#5a4734", tip="#241c16", under="#d9d2c4", tail="#e3ddd0", bill="#33312c", leg="#c9a541"),
    bird("frigatebird", "frigate", .95, "soar", "LA OC SE IN AF AU", "tropic", needs="sea", lat=(0, 27), group=(3, 7), rank=1.5, air="soar",
         back="#1b1a1f", belly="#2a282a", head="#1c1b1f", wing="#1f1d22", tip="#17161a", under="#201f22", tail="#19181c", bill="#8f8b88", leg="#7a4a44"),
    bird("swamp harrier", "kite", .55, "soar", "NZ", needs="open|farm", group=(1, 2), air="soar",
         back="#4a3626", belly="#9a7450", head="#573f2b", wing="#594431", tip="#2a2019", under="#a98d6c", tail="#8f7d68", bill="#33312c", leg="#cda43b"),
    bird("skua", "gull", .55, "flock", "AN", needs="sea", months=(3, 9), group=(2, 4), air="loop", rest=.3, on="shore",
         back="#5b4a3b", belly="#75614d", head="#6b5744", wing="#574638", tip="#2c241d", under="#5e4d3e", tail="#4a3b2f", bill="#26231f", leg="#26231f"),

    # ---- what goes about in company
    bird("herring gull", "gull", .60, "flock", "EU NA EA", needs="sea", group=(8, 14), rank=1.8, air="loop", rest=.35, on="shore", **GULL),
    bird("silver gull", "gull", .42, "flock", "AU", needs="sea|lake", group=(8, 14), rank=1.8, air="loop", rest=.4, on="shore",
         **{**GULL, "bill": "#b8341f", "leg": "#b8361f", "tip": "#232325"}),
    bird("kelp gull", "gull", .58, "flock", "NZ LA AF", needs="sea", lat=(16, 60), group=(7, 12), rank=1.7, air="loop", rest=.35, on="shore",
         **{**GULL, "back": "#26272a", "wing": "#28292c", "tip": "#1b1b1d", "under": "#cfd0ce", "leg": "#b9a94a"}),
    bird("yellow-legged gull", "gull", .58, "flock", "EU ME", "mediterranean desert", needs="sea|town", group=(6, 12), rank=1.5, lat=(28, 46), air="loop", rest=.3, on="shore", **{**GULL, "back": "#969ea6", "wing": "#969ea6", "leg": "#c9a12d"}),
    bird("black-headed gull", "gull", .38, "flock", "EU EA", needs="lake|river", group=(6, 11), rank=1.0, months=(3, 8), air="loop", rest=.35, on="shore",
         **{**GULL, "head": "#3a2820", "bill": "#7c2a1e", "leg": "#9c2f20", "tip": "#46474a"}),
    bird("black-headed gull", "gull", .38, "flock", "EU EA", needs="lake|river", group=(6, 11), rank=1.0, months=(9, 2), air="loop", rest=.35, on="shore",
         **{**GULL, "bill": "#a3402e", "leg": "#9c2f20", "tip": "#46474a"}),
    bird("ring-billed gull", "gull", .46, "flock", "NA", needs="lake|river|sea", group=(6, 11), rank=.9, air="loop", rest=.35, on="shore", **GULL),
    bird("common tern", "tern", .34, "flock", "EU NA EA", needs="sea|lake|river", months=(5, 8), group=(4, 7), rank=1.0, air="loop",
         back="#b4babf", belly="#e9eaea", head="#f0f0ee", cap="#18181a", wing="#b9bfc4", tip="#6b7074", under="#eceded", tail="#f0f0ee", bill="#c43c1e", leg="#c43c1e"),
    bird("crested tern", "tern", .46, "flock", "AU SE AF OC IN", needs="sea", group=(4, 8), rank=1.2, air="loop",
         back="#9aa1a6", belly="#f0f0ed", head="#f0f0ec", cap="#1a1a1c", wing="#9da4a9", tip="#5e6468", under="#eceded", tail="#a5abb0", bill="#d9b63a", leg="#222224"),
    bird("arctic tern", "tern", .34, "flock", "EU NA EA", "arctic", needs="sea|lake|river", months=(6, 8), group=(4, 8), rank=1.6, air="loop",
         back="#aeb4ba", belly="#c3c8cc", head="#f0f0ee", cap="#18181a", wing="#b4babf", tip="#7e8488", under="#eceded", tail="#f0f0ee", bill="#b52d1c", leg="#b52d1c"),
    bird("white tern", "tern", .30, "flock", "OC", "tropic", needs="sea", group=(4, 8), rank=1.3, air="loop",
         back="#f2f2ef", belly="#f2f2ef", head="#f2f2ef", wing="#f2f2ef", tip="#e6e6e3", under="#f2f2ef", tail="#f2f2ef", bill="#23262c", leg="#33404c"),
    bird("gannet", "gannet", .92, "flock", "EU NA", needs="sea", lat=(42, 66), months=(3, 9), group=(4, 7), rank=.9, air="loop",
         back="#f0efea", belly="#f1f0eb", head="#e2c88e", wing="#efeee9", tip="#1d1d20", under="#efeee9", tail="#efeee9", bill="#a9b4bd", leg="#33332f"),
    bird("brown pelican", "pelican", 1.2, "flock", "NA LA", WARM + " temperate", needs="sea", lat=(0, 40), group=(4, 7), rank=1.7, air="line",
         back="#75695d", belly="#4a4038", head="#e9dfc4", wing="#7b7064", tip="#2a2522", under="#857a6e", tail="#6b6056", bill="#9a8c78", leg="#33302c"),
    bird("swift", "swift", .17, "flock", "EU ME", months=(5, 8), group=(9, 16), rank=1.5, lat=(28, 62), air="dart", kinds="temperate mediterranean steppe heath boreal desert",
         back="#2b2622", belly="#2b2622", head="#322c28", wing="#2b2622", tip="#1f1b18", under="#2e2925", tail="#26211e", bill="#1b1917", leg="#1b1917"),
    bird("little swift", "swift", .13, "flock", "AF IN SE", "tropic mediterranean desert", group=(8, 14), rank=.8, air="dart",
         back="#26221f", belly="#25211e", head="#2d2825", rump="#e9e7e1", wing="#26221f", tip="#1b1816", under="#2a2623", tail="#211d1b", bill="#1b1917", leg="#1b1917"),
    bird("barn swallow", "swallow", .18, "flock", "EU NA EA ME", needs="farm|open|lake|river", months=(4, 9), group=(6, 10), rank=1.1, lat=(26, 66), air="dart",
         back="#1f2c49", belly="#e6d6bd", head="#1f2c49", breast="#8a3a21", wing="#1f2a42", tip="#1b1f29", under="#cfc3b0", tail="#1c2740", bill="#1b1917", leg="#1b1917"),
    bird("starling", "starling", .21, "flock", "EU NA AU NZ EA", needs="town|farm", group=(12, 18), rank=.9, lat=(28, 63), air="loop", rest=.3, on="grass",
         back="#25262b", belly="#23262b", head="#22252c", wing="#2c2a2a", tip="#211f1f", under="#36322f", tail="#242225", bill="#b9a044", leg="#8c4f38"),
    bird("raven", "crow", .63, "flock", "NA EU EA ME", COLD + " steppe desert heath", group=(2, 4), rank=1.2, air="loop", rest=.35, on="grass", **CROW),
    bird("carrion crow", "crow", .47, "flock", "EU EA", MILD, needs="town|farm|open", group=(4, 8), rank=.9, air="loop", rest=.45, on="grass", **CROW),
    bird("hooded crow", "crow", .47, "flock", "EU ME", needs="town|farm|open", group=(4, 8), rank=1.0, air="loop", rest=.45, on="grass", **{**CROW, "back": "#8f8d88", "belly": "#96938d"}),
    bird("Atlantic puffin", "auk", .28, "flock", "EU NA", "arctic boreal heath temperate", needs="sea", months=(4, 8), group=(6, 12), rank=1.9, air="dart", rest=.4, on="rock",
         back="#1a1a1d", belly="#f0efea", head="#d9d7d1", cap="#1a1a1d", neck="#1a1a1d", wing="#1c1c1f", tip="#161618", under="#6b6a68", tail="#1a1a1c", bill="#d9622a", leg="#d9622a"),
    bird("American crow", "crow", .45, "flock", "NA", "temperate mediterranean boreal", group=(4, 8), rank=.9, air="loop", rest=.45, on="grass", **CROW),
    bird("house crow", "crow", .40, "flock", "IN SE ME", "tropic desert temperate mediterranean", needs="town|farm", group=(6, 10), rank=1.0, air="loop", rest=.4, on="paving",
         **{**CROW, "neck": "#8d8780", "breast": "#7d7770"}),
    bird("pied crow", "crow", .48, "flock", "AF", needs="open|town|farm", group=(3, 6), rank=.8, air="loop", rest=.4, on="grass", **{**CROW, "belly": "#efefea", "neck": "#efefea", "breast": "#efefea"}),
    bird("alpine chough", "crow", .38, "flock", "EU EA", "alpine", needs="crag", group=(6, 12), rank=1.5, air="loop", rest=.2, on="rock", **{**CROW, "bill": "#d9b53a", "leg": "#c2482a"}),
    bird("Canada goose", "goose", .95, "flock", "NA", "temperate boreal steppe", months=(9, 4), needs="farm|lake|river|open", group=(9, 15), rank=.9, air="line",
         back="#6d5c49", belly="#b5a78f", head="#191919", cheek="#efece4", neck="#1a1a1a", wing="#6d5c49", tip="#332a22", under="#8d7f6d", tail="#1d1b19", bill="#1b1b1b", leg="#1f1f1f"),
    bird("greylag goose", "goose", .82, "flock", "EU EA", months=(10, 3), needs="farm|lake|river|open", group=(9, 15), rank=.9, lat=(36, 70), air="line",
         back="#7d7061", belly="#b8ac9b", head="#7d6f5f", neck="#85786a", wing="#8c857c", tip="#38302a", under="#a19a90", tail="#e2ded5", bill="#c77743", leg="#c58a78"),
    bird("scarlet macaw", "parrot", .85, "flock", "LA", "tropic", needs="wood", group=(3, 6), rank=1.5, lat=(0, 18), air="loop",
         back="#b3201b", belly="#b5221c", head="#b9241d", cheek="#eadfce", wing="#c9a51f", tip="#1f4f9c", under="#a63a22", tail="#a8261d", bill="#d9cfb9", leg="#33302e"),
    bird("rose-ringed parakeet", "parrot", .40, "flock", "IN AF", "tropic desert mediterranean temperate", needs="wood|town|farm", group=(5, 10), rank=.9, air="loop",
         back="#5c9a37", belly="#8ab452", head="#6aa53f", wing="#4f8d35", tip="#3a5a30", under="#8a9c52", tail="#4d94a0", bill="#a82a20", leg="#7c7468"),
    bird("sulphur-crested cockatoo", "cockatoo", .50, "flock", "AU", "temperate mediterranean tropic", needs="wood|town|farm|open", group=(5, 9), rank=1.2, air="loop", rest=.45, on="grass",
         back="#f1f0e9", belly="#f1f0ea", head="#f2f1ea", crest="#dcc53a", wing="#f1f0ea", tip="#ecebe2", under="#efe9b9", tail="#eeeccf", bill="#2b2a2a", leg="#4a4845"),
    bird("galah", "cockatoo", .36, "flock", "AU", "desert steppe mediterranean", group=(6, 11), rank=1.3, air="loop", rest=.45, on="grass",
         back="#9a9fa3", belly="#c1637a", head="#e0b3bb", wing="#a3a8ac", tip="#5d6165", under="#b9657a", tail="#7d8286", bill="#d6d2c4", leg="#5f5d59"),
    bird("scarlet ibis", "ibis", .60, "flock", "LA", "tropic", needs="sea|river|lake", lat=(0, 14), group=(5, 9), rank=.9, air="line",
         back="#c4301f", belly="#c6321f", head="#c4301f", wing="#c4301f", tip="#26201f", under="#c6341f", tail="#c4301f", bill="#4a2c26", leg="#b8503c"),

    # ---- on the water
    bird("trumpeter swan", "swan", 1.5, "water", "NA", "steppe boreal alpine temperate arctic", needs="lake|river", lat=(41, 70), group=(2, 4), rank=.9, bill="#1c1b1c", leg="#1c1b1c", **SWAN),
    bird("common merganser", "merganser", .62, "water", "NA EU EA", "steppe boreal temperate alpine arctic", needs="river|lake", lat=(38, 70), group=(3, 6), rank=1.1,
         back="#7d858a", belly="#cdd0ce", head="#7d3a22", breast="#d5d6d2", wing="#80878c", tip="#33343a", tail="#7b8287", bill="#b3301f", leg="#b8442c"),
    bird("mallard", "duck", .56, "water", "EU NA EA NZ ME", needs="lake|river", lat=(24, 68), group=(4, 8), rank=1.1, wild=False,
         back="#8f8a80", belly="#b8b4aa", head="#17452f", neck="#e9e7df", breast="#4d2c1d", wing="#7f776c", tip="#4a4238", tail="#dcdad2", rump="#17181a", bill="#b9a83a", leg="#c8662a",
         female=dict(back="#7a6245", belly="#a58c68", head="#8d7352", breast="#7f6646", wing="#75603f", tip="#46392a", tail="#a89272", bill="#9a6a35", leg="#c0662f")),
    bird("mute swan", "swan", 1.45, "water", "EU", "temperate mediterranean boreal", needs="lake|river", lat=(38, 62), group=(2, 4), rank=1.3, bill="#c65f27", mask="#1b1a1a", leg="#26251f", **SWAN),
    bird("coot", "coot", .38, "water", "EU EA IN AU", needs="lake", group=(3, 7), rank=.6, back="#26272a", belly="#2c2d30", head="#151516", wing="#28292c", tip="#1e1f21", tail="#1e1f21", bill="#efece4", leg="#7d8a6a"),
    bird("great northern diver", "merganser", .80, "water", "NA EU", "boreal arctic", needs="lake", months=(5, 9), group=(1, 2), rank=1.2,
         back="#2a2c2d", belly="#eceae4", head="#15201d", neck="#c9c9c4", breast="#e4e3dd", wing="#2c2e2f", tip="#1c1d1e", tail="#1f2021", bill="#1c1d1f", leg="#1c1d1f"),
    bird("black swan", "swan", 1.25, "water", "AU NZ", needs="lake|river", group=(2, 5), rank=1.3, back="#1f1e20", belly="#222123", head="#1b1a1c", wing="#29272a", tip="#e6e5e0", tail="#232224", bill="#b3261c", leg="#1b1a1c"),
    bird("Pacific black duck", "duck", .55, "water", "AU NZ SE OC", needs="lake|river", group=(3, 7), rank=1.0,
         back="#4a3d31", belly="#6d5a47", head="#c7b79a", mask="#2c241e", cap="#2c241e", breast="#5c4b3b", wing="#473a2f", tip="#2a221c", tail="#3c3128", bill="#5c6468", leg="#8d7a4a"),
    bird("yellow-billed duck", "duck", .54, "water", "AF", needs="lake|river", group=(3, 7), rank=1.0,
         back="#5b5148", belly="#8a7d70", head="#4a433e", breast="#75695d", wing="#574d45", tip="#2f2924", tail="#4d443c", bill="#d6b32c", leg="#5c4a40"),
    bird("spot-billed duck", "duck", .58, "water", "IN SE EA", needs="lake|river", lat=(0, 45), group=(3, 7), rank=.9,
         back="#5a4c3e", belly="#a39682", head="#c9bda6", cap="#3a2f26", breast="#b5a78f", wing="#574a3d", tip="#2b241d", tail="#3f352b", bill="#2a2a2a", leg="#c4562c"),
    bird("whistling duck", "duck", .48, "water", "LA", needs="lake|river", group=(4, 9), rank=1.0,
         back="#5c4630", belly="#241d18", head="#a4937f", breast="#8a5836", wing="#6a5138", tip="#1c1714", tail="#201a16", bill="#c94a2c", leg="#c96a58"),

    # ---- at its edge
    bird("great blue heron", "heron", 1.15, "wade", "NA", needs="river|lake|sea", lat=(18, 52), rank=1.0, on="edge",
         back="#69737c", belly="#8c9297", head="#e9e7e1", cap="#22242a", neck="#a69a93", wing="#69737c", tip="#2f343a", tail="#626b73", bill="#c9a23a", leg="#5b5244"),
    bird("grey heron", "heron", .95, "wade", "EU EA AF ME", needs="river|lake|sea", lat=(0, 64), rank=1.0, on="edge",
         back="#8e979e", belly="#d6d6d2", head="#eceae5", cap="#1f2126", neck="#d2cfc9", wing="#8e979e", tip="#2c2f34", tail="#878f96", bill="#c79f42", leg="#7c6f52"),
    bird("great egret", "heron", .95, "wade", "LA IN SE AU AF OC NZ EA ME", WARM + " temperate steppe", needs="river|lake|sea", lat=(0, 42), group=(1, 3), rank=1.1, on="edge",
         back="#f1f1ed", belly="#f1f1ed", head="#f2f2ee", wing="#f1f1ed", tip="#efefea", tail="#f1f1ed", bill="#d6ae2e", leg="#23221f"),
    bird("flamingo", "flamingo", 1.35, "wade", "AF ME IN", WARM, needs="lake", group=(8, 14), rank=1.3, on="edge",
         back="#e6bdb6", belly="#ecccc5", head="#ecccc5", wing="#d98578", tip="#1f1c1d", tail="#e3b0a8", bill="#2c2526", leg="#c8757a"),
    bird("oystercatcher", "wader", .42, "wade", "EU AU NZ EA NA", needs="sea", group=(3, 6), rank=.9, on="shore",
         back="#1d1c1d", belly="#efeee9", head="#1a191a", breast="#1c1b1c", wing="#201f20", tip="#1a191a", tail="#1d1c1d", bill="#c84a1f", leg="#b9807a"),
    bird("cormorant", "cormorant", .85, "wade", "EU NA EA AF AU NZ SE", needs="sea|lake|river", group=(2, 5), rank=.8, on="shore",
         back="#26251f", belly="#1d1d1e", head="#1e1e1f", cheek="#d9d3c2", wing="#33302a", tip="#1c1b1b", tail="#1c1b1b", bill="#8d8a78", leg="#1c1b1b"),

    bird("shag", "cormorant", .72, "wade", "EU", needs="sea", group=(2, 5), rank=1.0, on="shore",
         back="#1c2a24", belly="#1b2822", head="#18241f", cheek="#c9b23a", wing="#22302a", tip="#161c19", tail="#18211d", bill="#7d7a4a", leg="#1c1b1b"),

    # ---- on the ground
    bird("pigeon", "pigeon", .33, "ground", "EU NA EA IN SE AU NZ LA AF ME OC", needs="town", lat=(0, 64), group=(9, 16), rank=1.5, air="loop", rest=.7, on="paving",
         back="#8d939b", belly="#7d838c", head="#4a505a", neck="#4a5f58", breast="#6a6a78", wing="#9aa0a7", tip="#4a4d53", under="#cfd2d4", tail="#6c7179", bill="#33333a", leg="#a34a42"),
    bird("magpie", "magpie", .45, "ground", "EU EA NA", MILD + " boreal", needs="town|farm|open", lat=(30, 68), group=(2, 4), rank=.8, on="grass",
         back="#17181c", belly="#efeee8", head="#141519", breast="#15161a", wing="#1c2836", tip="#1a2430", tail="#17302e", bill="#17171a", leg="#1a1a1c"),
    bird("Australian magpie", "crow", .41, "ground", "AU NZ", needs="town|farm|open", group=(2, 5), rank=1.1, on="grass", **{**CROW, "back": "#e9e8e2", "neck": "#e9e8e2", "tail": "#d9d8d2", "bill": "#a9b2b8"}),
    bird("ptarmigan", "grouse", .36, "ground", "EU EA NA", "arctic alpine", months=(5, 9), lat=(44, 90), group=(3, 6), rank=1.3, on="grass",
         back="#75624a", belly="#e6e2d8", head="#6d5a44", breast="#7d694e", wing="#d9d4c8", tip="#efeee9", tail="#26221e", bill="#23211f", leg="#e6e4dc"),
    bird("ptarmigan", "grouse", .36, "ground", "EU EA NA", "arctic alpine", months=(10, 4), lat=(44, 90), group=(3, 7), rank=1.3, on="grass",
         back="#efeeea", belly="#f0efeb", head="#efeeea", mask="#23211f", wing="#efeeea", tip="#efeeea", tail="#26221e", bill="#23211f", leg="#eceae4"),
    bird("guineafowl", "grouse", .56, "ground", "AF", "tropic steppe mediterranean", needs="open", group=(6, 11), rank=1.0, on="grass",
         back="#4a4d55", belly="#4d5058", head="#4b7fa3", breast="#5a5c66", wing="#4d5058", tip="#44474f", tail="#474a52", bill="#a8553e", leg="#3a3a3d"),
    bird("myna", "starling", .25, "ground", "IN SE OC", needs="town|farm", group=(4, 8), rank=.9, on="grass",
         back="#5c4030", belly="#8d6b53", head="#1b1a1c", breast="#5c4132", wing="#4d372a", tip="#231c19", tail="#231d1b", bill="#d9b02e", leg="#d6a82e"),
    bird("golden plover", "plover", .27, "ground", "EU EA", "arctic boreal heath alpine", needs="open", months=(4, 9), group=(3, 7), rank=1.2, on="grass",
         back="#8f7a3e", belly="#1b1a1b", head="#8a753c", breast="#1d1c1c", wing="#8a763e", tip="#4a4232", tail="#7d6b3d", bill="#1c1b1b", leg="#3a3a3c"),
    bird("cattle egret", "heron", .50, "ground", "AF IN SE LA AU", "tropic desert mediterranean temperate", needs="farm|open", lat=(0, 36), group=(4, 8), rank=1.0, on="grass",
         back="#f1f0ea", belly="#f1f0eb", head="#ecd9b3", wing="#f1f0ea", tip="#efeee8", tail="#f1f0ea", bill="#d6a836", leg="#5c5a3a"),
    bird("penguin", "penguin", .70, "ground", "AN", needs="sea", months=(4, 9), group=(12, 18), rank=2.0, on="shore",
         back="#1b1d22", belly="#f1f0ec", head="#17181c", wing="#1c1e23", tip="#1c1e23", tail="#1b1c20", bill="#33211c", leg="#c08a7a"),

    # ---- wild herds
    beast("elk", "elk", 1.36, "NA", "steppe boreal alpine", lat=(33, 60), lon=(-125, -100), group=(6, 10), rank=1.4,
          coat="#a88458", belly="#6d5138", rump="#dfcfab", neck="#66482f", face="#6a4d36", leg="#5c432f", muzzle="#211a16", mane="#4d3524", tail="#d8c6a0", horn="#6b5439", male=dict(horns="elk", size=1.13)),
    beast("pronghorn", "pronghorn", .90, "NA", "steppe desert", lat=(26, 53), lon=(-121, -99), group=(3, 6), rank=1.1, horns="prong",
          coat="#b0804c", belly="#efe9dc", rump="#f2eee3", neck="#a97b49", throat="#efe8da", face="#7d5a38", leg="#b99261", muzzle="#211b17", mane="#7d5631", tail="#c9a06a", horn="#201c19"),
    beast("bison", "bison", 1.72, "NA", "steppe", lat=(35, 62), lon=(-118, -96), group=(5, 8), rank=1.0, horns="bison", marks=dict(kind="cape", colour="#000000"),
          coat="#58452f", belly="#2a2016", rump="#5a4934", neck="#2a2017", face="#1f1913", leg="#2c2218", muzzle="#15120f", mane="#604a30", tail="#1d1611", horn="#4a463c"),
    beast("mule deer", "mule", .98, "NA", "mediterranean desert steppe alpine temperate boreal", lat=(22, 60), lon=(-130, -101), group=(3, 6), rank=.8, male=dict(horns="fork", size=1.08), **{**FAWN, "coat": "#8c6c4d", "neck": "#8b6e52", "face": "#94836f", "leg": "#94785a", "mane": "#7d6248", "throat": "#ddd5c6", "rump": "#e4dccb", "tail": "#e0d8c8", "tag": "#1c1815"}),
    beast("white-tailed deer", "deer", .92, "NA LA", "temperate boreal tropic mediterranean", lon=(-106, -34), needs="open|farm|wood", group=(2, 5), rank=.9, male=dict(horns="fork", size=1.08), **{**FAWN, "coat": "#a06f42", "rump": "#b08d66", "throat": "#e2dac9"}),
    beast("reindeer", "reindeer", 1.08, "EU EA NA", "arctic boreal alpine", lat=(60, 90), group=(6, 11), rank=1.6, horns="reindeer",
          coat="#7a6654", belly="#cfc5b4", rump="#e9e4d8", neck="#c6bba8", face="#5b493b", leg="#4a3b30", muzzle="#3d322a", mane="#d9d1c0", tail="#ece8dd", horn="#8a7862"),
    beast("moose", "moose", 1.85, "NA EU EA", "boreal arctic", needs="river|lake|wood", lat=(46, 72), group=(1, 2), rank=.7, male=dict(horns="moose", size=1.05),
          coat="#4a3526", belly="#3f2d21", rump="#4a3728", neck="#443124", face="#59442f", leg="#8d7b66", muzzle="#4a3a2c", mane="#2c2019", tail="#3d2c20", horn="#8d7350"),
    beast("red deer", "elk", 1.18, "EU EA NZ", "heath temperate boreal alpine", needs="open", group=(5, 9), rank=.8, lat=(36, 64), male=dict(horns="elk", size=1.1),
          coat="#8a5634", belly="#a88b68", rump="#d2ae7c", neck="#7d5335", face="#7a5a40", leg="#6d4a31", muzzle="#241c17", mane="#5c3d28", tail="#b98a58", horn="#6d5942"),
    beast("roe deer", "roe", .70, "EU EA", "temperate boreal mediterranean steppe", needs="farm|open|wood", group=(2, 4), rank=.7, lat=(37, 64), male=dict(horns="spike"),
          coat="#8c5d3b", belly="#b08c66", rump="#eee4d0", neck="#87603f", face="#7b5b42", leg="#8a6440", muzzle="#1d1816", mane="#99602f", tail="#eee4d0", horn="#5a4835"),
    beast("chamois", "goat", .80, "EU", "alpine boreal temperate", needs="crag", group=(4, 8), rank=1.2, slot="crag", on="crag", lat=(36, 50), horns="hook",
          coat="#8a6842", belly="#5c432c", rump="#dcc9a4", neck="#8a6a46", face="#e3d3b2", mask="#3a2a1e", leg="#3f2d20", muzzle="#2a211b", mane="#4d3826", tail="#33251b", horn="#1f1b18"),
    beast("ibex", "goat", .92, "EU ME EA", "alpine desert mediterranean", needs="crag", group=(3, 7), rank=.9, slot="crag", on="crag", lat=(12, 52), male=dict(horns="ibex", size=1.12), horns="nanny",
          coat="#85705a", belly="#c9bda6", rump="#a08d74", neck="#7f6a54", face="#7a6550", leg="#4d3d30", muzzle="#33291f", mane="#6a5642", tail="#3a2c21", horn="#5e5548"),
    beast("bighorn sheep", "goat", .98, "NA", "alpine steppe desert", needs="crag", group=(3, 5), rank=1.0, slot="crag", on="crag", lat=(27, 57), lon=(-125, -102), male=dict(horns="ram", size=1.1), horns="nanny",
          coat="#8d7053", belly="#e2d9c6", rump="#efe9dc", neck="#87694d", face="#8a7058", leg="#6d5540", muzzle="#dcd2be", mane="#7d6047", tail="#4d3a2a", horn="#8a7452"),
    beast("mountain goat", "goat", 1.0, "NA", "alpine boreal", needs="crag", group=(2, 5), rank=1.0, slot="crag", on="crag", lat=(44, 62), lon=(-155, -109), horns="nanny",
          coat="#e4dfd0", belly="#e2dccb", rump="#e6e1d3", neck="#e4dfd0", face="#e2dccc", leg="#dfd9c8", muzzle="#3a342e", mane="#e9e4d6", tail="#e4dfd0", horn="#201d1a"),
    beast("wild goat", "goat", .74, "EU ME OC", "mediterranean desert tropic", needs="crag|open", group=(5, 9), rank=.9, slot="crag", on="crag", lat=(0, 46), horns="ibex",
          coat="#8b6b4a", belly="#d2c2a4", rump="#94754f", neck="#7d5f42", face="#5c4532", leg="#4a3828", muzzle="#2c231c", mane="#3a2b1f", tail="#2c2018", horn="#4d453b"),
    beast("Mongolian gazelle", "gazelle", .76, "EA ME", "steppe desert", needs="open", group=(6, 11), rank=.9, horns="lyre", **{**FAWN, "coat": "#b98d5c", "rump": "#efe8da", "belly": "#efe8da"}),
    beast("camel", "camel", 1.85, "ME AF", "desert", needs="open|bare", group=(3, 7), rank=1.0, wild=False, on="bare",
          coat="#b48d5e", belly="#b9966a", rump="#b08a5c", neck="#a98252", face="#b08c60", leg="#b8966a", muzzle="#8a6a4a", mane="#8d6a42", tail="#8d6a42", horn="#444444"),
    beast("Thomson's gazelle", "gazelle", .64, "AF", "tropic steppe", lat=(0, 14), lon=(29, 42), group=(9, 14), rank=1.5, horns="lyre", marks=dict(kind="flank", colour="#241a14"),
          coat="#b07b43", belly="#f0ebe0", rump="#efe9dd", neck="#b07c45", face="#c79c6a", mask="#3a2a1e", leg="#bd9058", muzzle="#33281f", mane="#a87440", tail="#1c1613", horn="#26211d"),
    beast("plains zebra", "zebra", 1.30, "AF", "tropic steppe mediterranean", lat=(0, 32), lon=(13, 42), group=(5, 9), rank=1.4, marks=dict(kind="stripe", colour="#17151a"),
          coat="#dcd6ca", belly="#e2ddd2", rump="#dcd6ca", neck="#dcd6ca", face="#cfc8bb", leg="#dcd6ca", muzzle="#1c1a1b", mane="#4a4542", tail="#2a2726", horn="#444444"),
    beast("wildebeest", "wildebeest", 1.30, "AF", "tropic steppe mediterranean", lat=(0, 30), lon=(12, 41), group=(6, 11), rank=1.3, horns="cow", marks=dict(kind="brindle", colour="#2b2725"),
          coat="#6d655c", belly="#4d4640", rump="#625a51", neck="#5c544c", face="#221e1c", leg="#5a4e42", muzzle="#1b1817", mane="#1e1b1a", tail="#1b1817", horn="#26221e"),
    beast("impala", "gazelle", .90, "AF", "tropic mediterranean steppe", needs="open|wood", lat=(0, 31), lon=(12, 42), group=(6, 11), rank=.9, male=dict(horns="lyre", size=1.08),
          coat="#a7683a", belly="#ebe2d0", rump="#d2b48a", neck="#a76b3e", face="#b07c4e", leg="#b9854f", muzzle="#241c18", mane="#a0633a", tail="#efe8da", horn="#2a2521"),
    beast("springbok", "gazelle", .77, "AF", "desert steppe mediterranean", lat=(14, 35), lon=(12, 30), group=(7, 12), rank=1.4, horns="lyre", marks=dict(kind="flank", colour="#4a2c1a"),
          coat="#b3804e", belly="#f1ece1", rump="#f0ebdf", neck="#b48250", face="#efe8dc", mask="#5a3a24", leg="#c39a66", muzzle="#3a2d24", mane="#b07c48", tail="#efe8dc", horn="#2a2521"),
    beast("oryx", "antelope", 1.18, "AF ME", "desert", group=(3, 7), rank=1.2, horns="spear",
          coat="#a39a8d", belly="#e9e4d9", rump="#a89f92", neck="#a0978a", face="#ece7dc", mask="#1f1b19", leg="#e2dccf", muzzle="#e6e0d3", mane="#2a2421", tail="#1c1817", horn="#26211e"),
    beast("giraffe", "giraffe", 3.0, "AF", "tropic steppe", needs="open|wood", lat=(0, 26), lon=(13, 42), group=(1, 3), rank=.8, horns="knob", marks=dict(kind="mosaic", colour="#7a4b28"),
          coat="#d9c096", belly="#dfcba6", rump="#d9c096", neck="#d9c096", face="#c9ab7d", leg="#e0cfae", muzzle="#8a735a", mane="#7a4b28", tail="#241b16", horn="#3a2b20"),
    beast("chital", "deer", .92, "IN", "tropic temperate desert", needs="open|wood", group=(5, 9), rank=1.0, marks=dict(kind="spot", colour="#e9dfca"), male=dict(horns="fork", size=1.08), **{**FAWN, "coat": "#9d5f33"}),
    beast("sambar", "elk", 1.2, "SE", "tropic temperate", needs="open|wood", group=(2, 5), rank=.8, male=dict(horns="fork", size=1.08), **{**FAWN, "coat": "#5c4532", "belly": "#7a634c", "rump": "#6d543c", "neck": "#4d3a2a"}),
    beast("sika deer", "deer", .85, "EA", "temperate boreal", lat=(22, 50), needs="open|wood", group=(3, 7), rank=.9, marks=dict(kind="spot", colour="#e6d9bf"), male=dict(horns="fork", size=1.1), **{**FAWN, "coat": "#93603a", "rump": "#efe9dc"}),
    beast("guanaco", "llama", 1.12, "LA", "steppe alpine desert", lat=(6, 56), needs="open", group=(5, 9), rank=1.5,
          coat="#b07c4c", belly="#eee6d6", rump="#c9a57c", neck="#b58554", face="#6d6058", leg="#d9bf98", muzzle="#4d443e", mane="#b58554", tail="#a87646", horn="#444444"),
    beast("grey kangaroo", "kangaroo", 1.35, "AU", "temperate mediterranean steppe tropic heath", needs="open|farm|wood", group=(4, 8), rank=1.5,
          coat="#857868", belly="#cfc6b6", rump="#7b6e60", neck="#8d8070", throat="#c2b8a8", face="#7d7062", leg="#a89c8a", muzzle="#2a231e", mane="#857868", tail="#5f5447", horn="#444444"),
    # the dry middle's: the males brick red (`COATS`), the others blue gray, all with pale legs and bellies; through the heat of the day they lie under a bush
    beast("red kangaroo", "kangaroo", 1.42, "AU", "desert steppe", needs="open|bare", group=(3, 6), rank=1.7, dusk=True,
          coat="#8f7d6f", belly="#ddd4c6", rump="#86705f", neck="#9a8a7c", throat="#d8cec0", face="#8f8275", leg="#d6cbba", muzzle="#2a231e", mane="#8f7d6f", tail="#c4b5a2", horn="#444444"),
    beast("wallaby", "kangaroo", .85, "AU", "temperate tropic mediterranean", needs="wood|open", group=(2, 5), rank=.9,
          coat="#75604e", belly="#b99a75", rump="#6c5746", neck="#8a6248", throat="#b89c7c", face="#4f4037", leg="#5a4738", muzzle="#221c19", mane="#75604e", tail="#40342b", horn="#444444"),

    # ---- kept ones
    beast("sheep", "sheep", .72, "EU NZ AU LA ME EA IN", "temperate heath mediterranean alpine boreal steppe", needs="farm|open", group=(9, 15), rank=1.0, wild=False, on="pasture", marks=dict(kind="fleece", colour="#bfb49c"),
          coat="#bfb49c", belly="#a4977f", rump="#b9ad94", neck="#c2b7a0", face="#bdb09b", leg="#94866f", muzzle="#54453d", mane="#bfb49c", tail="#b3a78f", horn="#8a7a5e"),
    beast("cow", "cattle", 1.42, "EU NA NZ AU LA EA", "temperate heath boreal steppe mediterranean", needs="farm|open", group=(5, 9), rank=1.05, wild=False, on="pasture", lat=(20, 66), marks=dict(kind="patch", colour="#1b1819"),
          coat="#e4dfd4", belly="#e6dfd3", rump="#e4dfd4", neck="#e4dfd4", face="#e4dfd4", leg="#e0d9cc", muzzle="#a98d82", mane="#e4dfd4", tail="#e9e4da", horn="#cfc4ac"),
    # the gray brown one of the Alps: dark about the head and shoulders, a chalk white ring round the nose and white hair in the ears
    beast("brown cow", "cattle", 1.38, "EU", "temperate alpine boreal", needs="farm|open", group=(5, 8), rank=1.1, wild=False, on="pasture", lat=(43, 49), horns="cow",
          coat="#76634f", belly="#8f7c66", rump="#725f4c", neck="#5f4e3f", face="#54453a", leg="#5d4d40", muzzle="#25201f", lip="#d2c7b5", mane="#83705b", tail="#3a2d24", horn="#cfc4ac"),
    beast("spotted cow", "cattle", 1.42, "EU", "temperate alpine", needs="farm|open", group=(5, 8), rank=1.08, wild=False, on="pasture", lat=(45, 50), lon=(5, 20), marks=dict(kind="patch", colour="#8a4524"),
          coat="#e2d8c8", belly="#e2d8c8", rump="#e2d8c8", neck="#e2d8c8", face="#e4dccf", leg="#ddd2c1", ear="#8a4524", muzzle="#a06a5c", mane="#e2d8c8", tail="#e6decf", horn="#cfc4ac"),
    beast("range cattle", "cattle", 1.38, "NA LA AU AF", "steppe mediterranean temperate desert tropic", needs="farm|open", group=(5, 9), rank=.75, wild=False, on="pasture",
          coat="#6b3420", belly="#74402a", rump="#6b3420", neck="#6b3420", face="#e2dacb", leg="#6d3a26", muzzle="#b08d80", mane="#74402a", tail="#e2dacb", horn="#cfc4ac"),
    beast("zebu cattle", "zebu", 1.38, "IN AF SE LA", "tropic desert temperate mediterranean", needs="farm|open", group=(4, 8), rank=1.0, wild=False, on="pasture", horns="zebu",
          coat="#cfc8bb", belly="#dad4c8", rump="#cfc8bb", neck="#b3aba0", face="#c9c1b4", leg="#cfc8bc", muzzle="#33302e", mane="#a8a095", tail="#33302e", horn="#4d463e"),
    beast("water buffalo", "cattle", 1.32, "IN SE EA", "tropic temperate", needs="farm", lat=(0, 31), group=(3, 6), rank=.9, wild=False, on="pasture", horns="buffalo",
          coat="#4a4644", belly="#5a5552", rump="#4a4644", neck="#4d4946", face="#454140", leg="#5c5652", muzzle="#2a2726", mane="#4a4644", tail="#3a3635", horn="#3a3633"),
    beast("horse", "horse", 1.52, "EU NA LA AU NZ", "temperate heath steppe mediterranean", needs="farm|open", group=(2, 5), rank=.7, wild=False, on="pasture",
          coat="#6a452e", belly="#6d4a32", rump="#67422b", neck="#6a452e", face="#66422c", leg="#2a1e18", muzzle="#33261f", mane="#1c1614", tail="#1c1614", horn="#444444"),
    beast("steppe horse", "horse", 1.32, "EA", "steppe desert alpine boreal", needs="open", group=(5, 9), rank=1.4, wild=False, on="pasture",
          coat="#a07a4e", belly="#c4a780", rump="#a07a4e", neck="#9a744a", face="#8d6a44", leg="#4a3828", muzzle="#5c4a3a", mane="#33271e", tail="#33271e", horn="#444444"),
    beast("yak", "bison", 1.45, "EA IN", "alpine", lat=(25, 50), needs="open", group=(4, 8), rank=1.6, wild=False, on="pasture", horns="buffalo",
          coat="#2b2320", belly="#211b19", rump="#2b2320", neck="#2a2220", face="#26201e", leg="#241e1c", muzzle="#a39a90", mane="#201a18", tail="#1c1716", horn="#8d8474"),

    # ---- small ones that stand only where people wrote them down: `where` is empty, so no region lends them out
    bird("white wagtail", "wagtail", .18, "ground", "", group=(2, 4), rank=1.3, on="paving", back="#8a8f93", belly="#e2e2dd", head="#e2e2dd", cap="#1a1a1c", breast="#1c1c1e", wing="#5f6468", tip="#2c2d30", tail="#1b1b1d", bill="#1c1b1b", leg="#1c1b1b"),
    bird("house sparrow", "finch", .16, "ground", "", group=(6, 12), rank=1.2, on="paving", back="#7a5436", belly="#b9b2a5", head="#6e4a31", cap="#7d7a74", cheek="#c9c4b8", breast="#a9a196", wing="#7d5638", tip="#3c2d22", tail="#4c3b2e", bill="#2a2624", leg="#9a7a64",
         female=dict(back="#8a7355", belly="#b8ac99", head="#8d7b62", cap="#86735a", cheek="#a8987f", breast="#ada08c", wing="#836a4c", tip="#40332a", tail="#5c4c3c", bill="#8d7650", leg="#9a7a64")),
    bird("tree sparrow", "finch", .14, "ground", "", group=(5, 11), rank=1.1, on="paving", back="#80593a", belly="#c4b9a8", head="#7a4128", cheek="#dedad0", breast="#b9ad9b", wing="#84593a", tip="#3a2b21", tail="#5a4636", bill="#232021", leg="#a78468"),
    bird("rufous-collared sparrow", "finch", .15, "ground", "", group=(2, 5), rank=1.1, on="grass", back="#7d6248", belly="#cfc8ba", head="#8d8a84", cap="#2a2624", neck="#a8562c", breast="#c9c1b2", wing="#77593f", tip="#3a2e25", tail="#5f4c3b", bill="#4a443e", leg="#a58670"),
    bird("dark-eyed junco", "finch", .15, "ground", "", group=(4, 8), rank=1.0, on="grass", back="#6d5648", belly="#dcdad4", head="#33343a", breast="#33343a", wing="#5c5048", tip="#33312f", tail="#3a3a3e", bill="#e0c3b4", leg="#8d6f62"),
    bird("chaffinch", "finch", .15, "ground", "", group=(2, 5), rank=1.0, on="grass", back="#8a5a42", belly="#d3a08a", head="#7d8fa0", breast="#c98c74", wing="#3a3634", tip="#24201f", tail="#3d3f42", bill="#7f8a94", leg="#8d6f62"),
    bird("blackbird", "thrush", .25, "ground", "", group=(1, 3), rank=1.1, on="grass", back="#1b1a1b", belly="#1d1c1d", head="#19181a", wing="#1f1d1d", tip="#191819", tail="#19181a", bill="#d98a1f", leg="#3a2c22",
         female=dict(back="#4d3a2b", belly="#5d4836", head="#4f3c2d", breast="#644e3b", wing="#4d3a2b", tip="#33271e", tail="#3f3025", bill="#7a5c34", leg="#4a382a")),
    bird("American robin", "thrush", .25, "ground", "", group=(2, 5), rank=1.2, on="grass", back="#5c5a56", belly="#b4562c", head="#2b2a2b", breast="#b9572b", wing="#56534f", tip="#33302e", tail="#2c2a2a", bill="#cda43b", leg="#6d5a4a"),
    bird("European robin", "finch", .14, "ground", "", group=(1, 2), rank=1.0, on="grass", back="#7a6a4c", belly="#d9d4c7", head="#b8622a", cap="#7a6a4c", breast="#c1652a", wing="#776548", tip="#4a3e2e", tail="#6d5a40", bill="#2c2724", leg="#6a4a3a"),
    bird("black redstart", "finch", .15, "ground", "", group=(1, 3), rank=1.0, on="rock", back="#54575c", belly="#6a6c70", head="#33353a", breast="#26272a", wing="#4c4a49", tip="#2f2c2b", tail="#a84c22", bill="#1c1b1b", leg="#1c1b1b"),
    bird("alpine accentor", "finch", .18, "ground", "", group=(2, 4), rank=1.0, on="rock", back="#7d746a", belly="#9d6a4c", head="#85888a", breast="#8d8f90", wing="#6d5a4a", tip="#33291f", tail="#5c4a3a", bill="#4a4034", leg="#a5705a"),
    bird("wheatear", "thrush", .15, "ground", "", group=(1, 3), rank=1.0, on="rock", back="#8f959b", belly="#dfd6c6", head="#a2a6aa", cheek="#1d1c1d", breast="#dcc4a0", wing="#1f1d1d", tip="#1a1919", tail="#dcdad4", bill="#1c1b1b", leg="#1c1b1b"),
    bird("white-crowned wheatear", "thrush", .18, "ground", "", group=(1, 2), rank=1.1, on="rock", back="#1a191b", belly="#1c1b1d", head="#1b1a1c", cap="#e2e1dc", wing="#1c1b1d", tip="#171618", tail="#e2e1dc", bill="#19181a", leg="#19181a"),
    bird("blue rock thrush", "thrush", .22, "ground", "", group=(1, 2), rank=1.0, on="rock", back="#3a4f70", belly="#41557a", head="#3f567c", wing="#2c3240", tip="#1f222a", tail="#2a303d", bill="#24211f", leg="#24211f"),
    bird("mockingbird", "thrush", .25, "ground", "", group=(1, 2), rank=1.0, on="grass", back="#8a8780", belly="#d6d2c7", head="#908d86", wing="#4c4946", tip="#33302e", tail="#33302f", bill="#26231f", leg="#33302c"),
    bird("Steller's jay", "magpie", .32, "ground", "", group=(1, 3), rank=1.1, on="grass", back="#24344f", belly="#2f6aa8", head="#1b1d24", crest="#1a1c22", breast="#26436a", wing="#2a62a0", tip="#1f3f68", tail="#2860a0", bill="#1b1b1d", leg="#1b1b1d"),
    bird("nutcracker", "crow", .32, "ground", "", group=(1, 3), rank=1.0, on="grass", **{**CROW, "back": "#a3a19a", "belly": "#a6a49d", "head": "#aeaca5", "breast": "#a8a69f", "tail": "#dcdad4"}),
    bird("blue tanager", "finch", .17, "ground", "", group=(2, 4), rank=1.0, on="grass", back="#7f9aa8", belly="#a6bcc6", head="#a3b9c4", wing="#4a80a6", tip="#335c7a", tail="#4a7fa3", bill="#4a4a4c", leg="#5a5a5c"),
    bird("great kiskadee", "thrush", .24, "ground", "", group=(1, 3), rank=1.0, on="grass", back="#7a6340", belly="#d9bd2f", head="#1d1c1c", cheek="#e0dfd8", breast="#dcc033", wing="#7d5c38", tip="#5a4028", tail="#7a5836", bill="#1c1b1b", leg="#1c1b1b"),
    bird("masked water tyrant", "wagtail", .15, "ground", "", group=(1, 2), rank=1.0, on="grass", back="#b9b2aa", belly="#e0dfda", head="#e0dfda", wing="#5a4a42", tip="#3a2f2a", tail="#33292a", bill="#1c1b1b", leg="#1c1b1b"),
    bird("bulbul", "thrush", .20, "ground", "", group=(2, 4), rank=1.0, on="grass", back="#7d745c", belly="#d3cdbe", head="#33302c", cheek="#dcd7ca", breast="#c9c2b2", wing="#746a52", tip="#4a4234", tail="#5c523f", bill="#1c1b1b", leg="#1c1b1b"),
    bird("honeyeater", "thrush", .19, "ground", "", group=(2, 4), rank=1.0, on="grass", back="#7f7a5c", belly="#a9a695", head="#8f8c74", cheek="#d9b62e", wing="#7a7a4c", tip="#4a4a34", tail="#6f6f4a", bill="#1c1b1b", leg="#4a4a4a"),
    bird("fairywren", "wagtail", .15, "ground", "", group=(2, 5), rank=1.1, on="grass", back="#1c1f33", belly="#d9d7d1", head="#4a8ac9", cap="#4f92d1", breast="#1d2136", wing="#7a6248", tip="#5a4836", tail="#263a63", bill="#1b1a1b", leg="#6a5444",
         female=dict(back="#8d7760", belly="#d3ccbf", head="#8d7760", breast="#cfc6b6", wing="#8a745c", tip="#6a5846", tail="#4f6a78", bill="#a85a34", leg="#8a6a54")),
    bird("kookaburra", "kingfisher", .44, "ground", "", group=(1, 3), rank=1.4, on="grass", back="#4f3d30", belly="#dcd9d0", head="#dcd8ce", mask="#5c4436", cap="#8a745f", wing="#54423a", tip="#2f2723", tail="#9a5a34", bill="#33302f", leg="#8d8a72"),
    bird("Australian white ibis", "ibis", .70, "ground", "", group=(3, 7), rank=1.2, on="grass", back="#dedbd2", belly="#dfdcd3", head="#1f1d1e", neck="#4a4442", wing="#dedbd2", tip="#1b1a1b", tail="#1f1d1e", bill="#1c1b1c", leg="#4a3a3a"),
    bird("white ibis", "ibis", .62, "ground", "", group=(4, 9), rank=1.2, on="grass", back="#e3e2de", belly="#e3e2de", head="#e2e0dc", wing="#e3e2de", tip="#1c1b1d", tail="#e3e2de", bill="#d0633a", leg="#cf6a50"),
    bird("kea", "cockatoo", .48, "ground", "", group=(2, 4), rank=1.8, on="rock", back="#5c6a34", belly="#6d7440", head="#667038", wing="#57702f", tip="#2f5a5c", under="#c4582a", tail="#4a6a4a", bill="#3a3634", leg="#5a5650"),
    bird("marabou stork", "stork", 1.30, "ground", "", group=(2, 4), rank=1.2, on="grass", back="#4d5458", belly="#dfded8", head="#b98674", neck="#c08f7c", wing="#4a5155", tip="#2f3538", tail="#434a4e", bill="#b9a894", leg="#c9c4b8"),
    bird("crested caracara", "hawk", .58, "ground", "", group=(1, 3), rank=1.2, on="grass", back="#33291f", belly="#2f2620", head="#c9582c", cap="#1f1b19", neck="#dcd6c6", breast="#a8977c", wing="#33291f", tip="#d9d0bd", tail="#d6cebd", bill="#a9b4bc", leg="#cda03a"),
    bird("snowcock", "grouse", .55, "ground", "", group=(3, 6), rank=1.2, on="rock", back="#94897b", belly="#d6d2c9", head="#8d9296", cheek="#dcdbd5", breast="#d9d6ce", wing="#988a7a", tip="#5c5248", tail="#7d6e5e", bill="#d08a3a", leg="#b0503a"),
    bird("collared dove", "dove", .32, "ground", "", group=(3, 7), rank=1.0, on="paving", back="#a99c8c", belly="#c0b4a6", head="#c4b9ae", breast="#c5b2a7", wing="#a69a8c", tip="#4c443e", tail="#a89c8e", bill="#26231f", leg="#8d4a44"),
    bird("laughing dove", "dove", .26, "ground", "", group=(3, 7), rank=1.0, on="paving", back="#a0725a", belly="#d3c0b5", head="#b98d84", neck="#a35c44", breast="#b98a7c", wing="#8794a3", tip="#33302f", tail="#6f6a68", bill="#2a2524", leg="#a5525a"),
    bird("spotted dove", "dove", .30, "ground", "", group=(3, 6), rank=1.0, on="paving", back="#8d7362", belly="#b99a90", head="#b0a5a5", neck="#2c2827", breast="#b8928a", wing="#96806c", tip="#3f342c", tail="#5f5048", bill="#2a2524", leg="#a5474c"),
    bird("zebra dove", "dove", .21, "ground", "", group=(4, 8), rank=1.0, on="paving", back="#94826f", belly="#c9a79c", head="#a0aab4", breast="#b79c92", wing="#917f6c", tip="#4f443a", tail="#6d5d50", bill="#8a96a0", leg="#b06a74"),
    bird("crested pigeon", "dove", .33, "ground", "", group=(3, 7), rank=1.1, on="grass", back="#8d857d", belly="#a3a1a3", head="#9ba0a6", crest="#1f1d1e", breast="#a09c9c", wing="#a0958a", tip="#3f6a5c", tail="#4c4746", bill="#2f2c2b", leg="#a8525a"),
    bird("large-billed crow", "crow", .56, "ground", "", group=(2, 5), rank=1.0, on="paving", **CROW),
    bird("collared crow", "crow", .52, "ground", "", group=(1, 3), rank=1.0, on="grass", **{**CROW, "neck": "#dedcd5", "breast": "#d9d8d0"}),
    bird("plush-crested jay", "magpie", .35, "ground", "", group=(3, 6), rank=1.1, on="grass", back="#2c2a42", belly="#d9cfa2", head="#17171d", breast="#1b1b24", wing="#2c2c52", tip="#242445", tail="#d3c999", bill="#19191b", leg="#1c1c1e"),
    bird("black vulture", "vulture", .62, "ground", "", group=(3, 6), rank=1.2, on="common", back="#1f1d1d", belly="#1d1b1b", head="#4a4646", wing="#211f1f", tip="#c9c5bd", tail="#1d1b1b", bill="#5c5652", leg="#a39c94"),
    bird("fulmar", "gull", .48, "flock", "", needs="sea|crag", group=(7, 13), rank=2.0, air="loop", rest=.2, on="shore", **{**GULL, "back": "#969c9f", "wing": "#92989c", "tip": "#5a5e60", "bill": "#b5a26a", "leg": "#9aa0a8"}),
    bird("kittiwake", "gull", .40, "flock", "", needs="sea", group=(8, 14), rank=1.6, air="loop", rest=.25, on="shore", **{**GULL, "bill": "#d6b93a", "leg": "#1f1d1d", "tip": "#1b1b1d"}),
    bird("Egyptian goose", "goose", .68, "wade", "", needs="river|lake", group=(2, 5), rank=1.1, on="edge", back="#8a5f42", belly="#c9b8a0", head="#cdbda4", mask="#6a3a24", neck="#c4ae92", breast="#bda488", wing="#7d5236", tip="#1f2320", tail="#201d1c", bill="#c98a86", leg="#cf8a80"),
    bird("painted stork", "stork", .95, "wade", "", needs="river|lake", group=(2, 5), rank=1.1, on="edge", back="#dfdcd6", belly="#e0ded8", head="#c9562e", neck="#dfdcd6", breast="#8f9490", wing="#d3cfcb", tip="#26302c", tail="#26302c", bill="#d29a34", leg="#c9796a"),
    bird("white-breasted waterhen", "coot", .31, "wade", "", needs="river|lake|sea", group=(1, 2), rank=1.0, on="edge", back="#33383a", belly="#dfded9", head="#dfded9", wing="#33383a", tip="#23282a", tail="#8a4a30", bill="#b5b04a", leg="#b5a43a"),
    bird("cape sparrow", "finch", .15, "ground", "", group=(4, 9), rank=1.0, on="paving", back="#8a6a52", belly="#d3cdc2", head="#1f1d1e", cheek="#1f1d1e", neck="#dcd8d0", breast="#cfc8bc", wing="#94532f", tip="#3a2c24", tail="#4a3a30", bill="#1c1b1b", leg="#5a4a42"),
    bird("white-crowned sparrow", "finch", .17, "ground", "", group=(3, 7), rank=1.0, on="grass", back="#85705a", belly="#c9c4ba", head="#9a9a98", cap="#dddbd6", breast="#a5a5a2", wing="#7a5f48", tip="#3f342b", tail="#6a5644", bill="#c98a4a", leg="#b08a70"),
    bird("Brewer's blackbird", "thrush", .23, "ground", "", group=(3, 8), rank=1.0, on="paving", back="#1d2024", belly="#1b1c20", head="#211d2a", wing="#1d2024", tip="#17181b", tail="#1a1b1f", bill="#1c1b1b", leg="#1c1b1b", female=dict(back="#5a5048", belly="#5f554c", head="#64594f", breast="#655a50", wing="#50473f", tip="#37302a", tail="#40382f", bill="#2a2624", leg="#1c1b1b")),
    bird("rook", "crow", .46, "ground", "", group=(5, 11), rank=1.0, on="grass", **{**CROW, "bill": "#a39c92", "mask": "#8d867d"}),
    bird("red-winged starling", "thrush", .28, "ground", "", group=(3, 7), rank=1.0, on="rock", back="#1b1b20", belly="#1b1b20", head="#1a1a1f", wing="#1d1d22", tip="#8a4a28", tail="#17171a", bill="#1a191a", leg="#1a191a"),
    bird("superb starling", "thrush", .19, "ground", "", group=(4, 9), rank=1.2, on="grass", back="#1f5a78", belly="#b5542c", head="#1a1b20", breast="#1f4f78", wing="#1f6478", tip="#1a3f52", tail="#1b4460", bill="#1a191a", leg="#3a3a3c"),
    bird("noisy miner", "thrush", .26, "ground", "", group=(3, 7), rank=1.0, on="grass", back="#85837c", belly="#bcb9b1", head="#a5a49e", cap="#4a4846", cheek="#33302f", wing="#77746a", tip="#6d6a3a", tail="#6f6c64", bill="#d9a52f", leg="#c99a3a"),
    bird("brown-eared bulbul", "thrush", .28, "ground", "", group=(1, 3), rank=1.0, on="grass", back="#7a7672", belly="#a19d98", head="#94928f", cheek="#8a5236", breast="#918e8a", wing="#6d645c", tip="#4a433d", tail="#5f5852", bill="#1c1b1b", leg="#4a3a36"),
    bird("wood pigeon", "pigeon", .41, "ground", "", group=(2, 6), rank=1.1, on="grass", back="#8a9098", belly="#b0a5a5", head="#8d97a3", neck="#cfd2d0", breast="#b0929a", wing="#878d95", tip="#33343a", tail="#5a5e66", bill="#d08a4a", leg="#a8525a"),
    bird("turtle dove", "dove", .33, "ground", "", group=(1, 4), rank=1.0, on="paving", back="#86705f", belly="#b59c92", head="#a3948d", neck="#5a5a62", breast="#ad938a", wing="#8f6a4c", tip="#40352d", tail="#4f4a48", bill="#6a5f60", leg="#a8525a"),
    bird("Muscovy duck", "duck", .75, "ground", "", needs="river|lake|sea", group=(2, 5), rank=1.0, on="grass", wild=False, back="#23262a", belly="#4a4a4a", head="#cfcdc6", mask="#b5382c", breast="#d3d1ca", wing="#1f2a28", tip="#d9d7d0", tail="#1b1c1e", bill="#b58a80", leg="#5a564a"),
    bird("upland goose", "goose", .65, "ground", "", group=(4, 9), rank=1.3, on="grass", back="#a3a19c", belly="#d9d8d3", head="#dddcd7", neck="#dddcd7", breast="#cfcdc7", wing="#a5a39e", tip="#2a2b2e", tail="#3a3a3c", bill="#1c1b1b", leg="#2a2826", female=dict(back="#7a6a5a", belly="#8d7a68", head="#94583a", neck="#94583a", breast="#7d5f4a", wing="#85786a", tip="#2a2826", tail="#3a332e", bill="#1c1b1b", leg="#cfa03a")),
    bird("weka", "grouse", .53, "ground", "", group=(1, 2), rank=1.3, on="grass", back="#6d4c30", belly="#7a6a5a", head="#6a4a30", cheek="#8d8a84", breast="#75583c", wing="#6f4d30", tip="#3a2a1e", tail="#4f3826", bill="#b59a8a", leg="#a56a58"),
    bird("southern lapwing", "plover", .35, "ground", "", group=(2, 4), rank=1.2, on="grass", back="#857f70", belly="#d9d7d0", head="#8d9296", crest="#1f1d1e", breast="#1f1e20", wing="#6f7a6a", tip="#1c1b1d", tail="#cfcdc7", bill="#c96a5a", leg="#c96a5a"),
    bird("ostrich", "ostrich", 1.55, "ground", "", needs="open", group=(2, 5), rank=2.0, on="grass", back="#1d1b1a", belly="#2a2624", head="#b59a8a", neck="#b8a093", breast="#1f1d1c", wing="#1c1a19", tip="#dcdad4", tail="#cfcabf", bill="#a8876a", leg="#b59a8c", female=dict(back="#6d6052", belly="#7a6d5e", head="#a89a8a", neck="#a39686", breast="#6f6254", wing="#685b4e", tip="#94897a", tail="#a39a8c", bill="#94806a", leg="#a39486")),
    bird("moorhen", "coot", .33, "water", "", needs="lake|river", group=(2, 4), rank=.9, back="#33291f", belly="#2a2c33", head="#1f2024", breast="#2c2f38", wing="#3a2f24", tip="#24201b", tail="#dad8d2", bill="#c43a28", leg="#a3a03a"),
    bird("eider", "duck", .62, "water", "", needs="sea|lake", group=(5, 11), rank=1.3, back="#d9d8d2", belly="#1b1b1d", head="#dcdbd5", cap="#1b1b20", neck="#c9d3bd", breast="#ddcdbb", wing="#cfcec8", tip="#1b1b1d", tail="#1b1b1d", bill="#94996a", leg="#7d7a5a", female=dict(back="#6d5038", belly="#5f4632", head="#80603f", cap="#80603f", neck="#7a5c40", breast="#7a5a3e", wing="#5f4834", tip="#3a2c22", tail="#4a3828", bill="#6a6a5c", leg="#7d7a5a")),
    bird("night heron", "nightheron", .60, "wade", "", needs="river|lake|sea", group=(1, 2), rank=1.1, on="edge", back="#24303a", belly="#d6d4ce", head="#d9d7d1", cap="#1c242c", neck="#cfcfcb", breast="#d3d1cb", wing="#94989c", tip="#7d8286", tail="#94989c", bill="#1c1b1d", leg="#cbb04a"),
    bird("snowy egret", "heron", .60, "wade", "", needs="river|lake|sea", group=(1, 3), rank=1.0, on="edge", back="#e2e1dc", belly="#e2e1dc", head="#e2e1dc", wing="#e2e1dc", tip="#dedcd6", tail="#e2e1dc", bill="#1c1b1d", leg="#1f1e1d"),

    bird("northern cardinal", "finch", .22, "ground", "", group=(1, 3), rank=1.2, on="grass", back="#a02a22", belly="#b9332a", head="#b8302a", mask="#1f1a1a", crest="#b8302a", wing="#8f2d27", tip="#5f3029", tail="#9c2a24", bill="#d9622f", leg="#7a4a40",
         female=dict(back="#94806a", belly="#bfa588", head="#a08a70", mask="#4a4038", crest="#a8584a", breast="#b99f84", wing="#94564a", tip="#5f4a40", tail="#94544a", bill="#d06a3a", leg="#7a4a40")),
    bird("mourning dove", "dove", .31, "ground", "", group=(2, 5), rank=1.0, on="paving", back="#8f8070", belly="#c4ab98", head="#b0988a", breast="#bfa294", wing="#94897c", tip="#4a4540", tail="#7d7468", bill="#2a2624", leg="#b5545a"),
    bird("white-winged dove", "dove", .29, "ground", "", group=(2, 5), rank=1.0, on="paving", back="#94836f", belly="#b3aba3", head="#a8937f", breast="#b09a86", wing="#97897a", tip="#dcdad4", tail="#7a6f63", bill="#1f1d1c", leg="#b8505a"),
    bird("laughing gull", "gull", .41, "flock", "", needs="sea", months=(4, 8), group=(6, 12), rank=1.5, air="loop", rest=.4, on="shore", back="#61676c", belly="#efefeb", head="#24262a", wing="#61676c", tip="#1b1b1d", under="#d3d5d5", tail="#f0f0ec", bill="#8a2a26", leg="#5a2a28"),
    bird("laughing gull", "gull", .41, "flock", "", needs="sea", months=(9, 3), group=(6, 12), rank=1.5, air="loop", rest=.4, on="shore", back="#61676c", belly="#efefeb", head="#dcdcd8", cap="#a9aaaa", wing="#61676c", tip="#1b1b1d", under="#d3d5d5", tail="#f0f0ec", bill="#2a2526", leg="#2a2526"),
    bird("great black-backed gull", "gull", .70, "flock", "", needs="sea", group=(2, 5), rank=1.2, air="loop", rest=.5, on="shore", **{**GULL, "back": "#33353a", "wing": "#33353a", "tip": "#dcdcd8"}),
    bird("royal tern", "tern", .48, "flock", "", needs="sea", group=(4, 9), rank=1.2, air="loop", rest=.4, on="shore", **{**GULL, "head": "#efefeb", "cap": "#1f1f22", "bill": "#d9762a", "leg": "#1f1d1d", "tip": "#5a5e63"}),
    bird("red-winged blackbird", "thrush", .22, "ground", "", needs="open|farm|lake|river", group=(2, 6), rank=1.0, on="grass", back="#1c1b1e", belly="#1b1a1d", head="#1b1a1d", wing="#1e1d20", tip="#17161a", tail="#19181b", bill="#1c1b1b", leg="#1c1b1b",
         female=dict(back="#5c4a3a", belly="#a3937f", head="#5a4838", cheek="#8d7a64", breast="#8a7862", wing="#54443a", tip="#3a2e26", tail="#42352c", bill="#5a5048", leg="#3a322e")),
    bird("red-shouldered hawk", "hawk", .48, "soar", "", needs="wood|open", rank=1.1, air="soar", back="#5f4a3a", belly="#b8764c", head="#7a5a42", breast="#b0683f", wing="#4f4036", tip="#33291f", under="#c99c78", tail="#2f2823", bill="#33302e", leg="#d0a83a"),
    bird("Cooper's hawk", "hawk", .42, "soar", "", needs="wood|open|town", rank=1.0, air="soar", back="#5f6a73", belly="#c99a7a", head="#5a646d", cap="#3f484f", breast="#c08a68", wing="#5a656e", tip="#33393f", under="#d3c3b3", tail="#6d757b", bill="#33302e", leg="#d6b23a"),
    bird("roadside hawk", "hawk", .37, "soar", "", needs="wood|open|town", rank=1.0, air="soar", back="#6d665e", belly="#c9a58a", head="#6a645d", breast="#94806f", wing="#665e56", tip="#8a4a34", under="#d3bfa8", tail="#8d7f70", bill="#33302e", leg="#d0a53a"),
    bird("kestrel", "hawk", .33, "soar", "", needs="open|farm|town|crag", rank=1.0, air="soar", back="#a35f3c", belly="#d3b793", head="#8a8f96", breast="#cfae88", wing="#a05c3a", tip="#33291f", under="#dccbb0", tail="#8d9299", bill="#4a4c50", leg="#d6b23a"),
    bird("blue jay", "magpie", .27, "ground", "", needs="wood|open|town", group=(1, 3), rank=1.2, on="grass", back="#4f74a3", belly="#d3d3cf", head="#5a80ad", crest="#4a70a5", neck="#2a2c33", breast="#c4c6c6", wing="#3f6cab", tip="#26406d", tail="#3a68a8", bill="#1c1b1b", leg="#26262a"),
    bird("scrub jay", "magpie", .29, "ground", "", needs="open|wood|town", group=(1, 3), rank=1.2, on="grass", back="#7a7468", belly="#c4c0b8", head="#3f689c", cheek="#4a5a6d", breast="#cfccc4", wing="#3d6ba5", tip="#2f5285", tail="#3a68a5", bill="#1c1b1b", leg="#26262a"),
    bird("Eurasian jay", "magpie", .34, "ground", "", needs="wood|open", group=(1, 2), rank=1.1, on="grass", back="#a37f6f", belly="#b8948a", head="#a8877a", cheek="#26221f", breast="#b08d80", wing="#33302e", tip="#4f86b8", tail="#1f1d1e", bill="#26221f", leg="#8d6a58"),
    bird("brown jay", "magpie", .41, "ground", "", needs="wood|open", group=(3, 7), rank=1.2, on="grass", back="#4a3a30", belly="#c9c0b3", head="#3a2d26", breast="#54443a", wing="#463830", tip="#33291f", tail="#c4b9a8", bill="#1f1b1a", leg="#26201d"),
    bird("yellow-crowned night heron", "nightheron", .60, "wade", "", needs="river|lake|sea", group=(1, 2), rank=1.1, on="edge", back="#7a828a", belly="#7d858d", head="#1f2024", cap="#dcd3a5", cheek="#dedcd4", neck="#7a828a", breast="#7d858d", wing="#6d757d", tip="#3f454b", tail="#6d757d", bill="#1c1b1d", leg="#c4a23a"),
    bird("green heron", "nightheron", .44, "wade", "", needs="river|lake|sea", group=(1, 1), rank=1.0, on="edge", back="#3f5450", belly="#75706c", head="#26383a", cap="#1c2c2e", neck="#7a3f30", breast="#7d4a3a", wing="#36524d", tip="#263a38", tail="#33504c", bill="#33302e", leg="#c9962f"),
    bird("striated heron", "nightheron", .44, "wade", "", needs="river|lake|sea", group=(1, 2), rank=1.0, on="edge", back="#4f5a5f", belly="#6d747a", head="#26302f", neck="#6d757b", breast="#6a7177", wing="#475452", tip="#2f3a3a", tail="#424e4f", bill="#33302e", leg="#c9962f"),
    bird("little blue heron", "heron", .64, "wade", "", needs="river|lake|sea", group=(1, 2), rank=1.0, on="edge", back="#3f5063", belly="#42526a", head="#6a4254", neck="#654456", wing="#3d4e63", tip="#2f3d50", tail="#3a4a5f", bill="#6d86a0", leg="#4a5a4a"),
    bird("tricolored heron", "heron", .66, "wade", "", needs="river|lake|sea", group=(1, 2), rank=1.0, on="edge", back="#5a6a80", belly="#dcdad4", head="#4f6078", neck="#54657c", wing="#54657a", tip="#3a4a5f", tail="#4f6078", bill="#a89a5a", leg="#a89a5a"),
    bird("white-faced heron", "heron", .67, "wade", "", needs="river|lake|sea", group=(1, 2), rank=1.1, on="edge", back="#8d979f", belly="#a5a9ab", head="#9aa3aa", cheek="#e0dfda", neck="#949da4", breast="#a3958f", wing="#87919a", tip="#4a525a", tail="#7f8992", bill="#26262a", leg="#a8a04a"),
    bird("reef heron", "heron", .62, "wade", "", needs="sea", group=(1, 2), rank=1.0, on="edge", back="#4a5258", belly="#4d555b", head="#4a5258", wing="#454d53", tip="#363d42", tail="#434b51", bill="#8a7f5a", leg="#8d8a4a"),
    bird("pond heron", "nightheron", .45, "wade", "", needs="river|lake|farm", group=(1, 3), rank=1.0, on="edge", back="#4a3f3a", belly="#dcdad3", head="#c4a06d", neck="#c09a68", breast="#b58d5c", wing="#dedcd5", tip="#dedcd5", tail="#dedcd5", bill="#c9a53a", leg="#b8a23f"),
    bird("wood stork", "stork", 1.0, "wade", "", needs="river|lake|sea", group=(1, 4), rank=1.1, on="edge", back="#e0ded8", belly="#e0ded8", head="#5a524c", neck="#5f5750", breast="#dfddd7", wing="#dfddd7", tip="#1c1e20", tail="#1c1e20", bill="#7a6d5c", leg="#4a4440"),
    bird("limpkin", "ibis", .66, "wade", "", needs="river|lake", group=(1, 2), rank=1.0, on="edge", back="#5a4a3c", belly="#6d5c4c", head="#8d7d6c", neck="#8a7867", wing="#544538", tip="#42362c", tail="#4a3d32", bill="#b5964a", leg="#5a564c"),
    bird("hadada ibis", "ibis", .76, "ground", "", needs="open|farm|town", group=(2, 5), rank=1.2, on="grass", back="#6a6358", belly="#7a7268", head="#827a70", wing="#55604f", tip="#33383f", tail="#4a4a4a", bill="#3a2f2c", leg="#33302e"),
    bird("anhinga", "cormorant", .89, "wade", "", needs="river|lake|sea", group=(1, 3), rank=1.2, on="edge", back="#1f2220", belly="#1c1e1d", head="#1f2121", wing="#a3a8a8", tip="#1f2120", tail="#1f201f", bill="#c49a4a", leg="#4a463f", female=dict(back="#26241f", belly="#1f1d1b", head="#a8845c", neck="#a5825c", breast="#a07c56", wing="#a3a8a8", tip="#1f2120", tail="#1f201f", bill="#c49a4a", leg="#4a463f")),
    # those that sit in trees, on the topmost twig or spray where they can see and be seen
    bird("keel-billed toucan", "toucan", .52, "perch", "", needs="wood", group=(1, 3), rank=1.8, on="tree", back="#171615", belly="#191817", head="#171615", cheek="#d9c22e", breast="#d8c133", neck="#26241c", wing="#161514", tip="#121111", tail="#171615", rump="#d5d2c8", bill="#7fa03a", leg="#5f7f94"),
    bird("yellow-throated toucan", "toucan", .54, "perch", "", needs="wood", group=(1, 3), rank=1.8, on="tree", back="#1b1716", belly="#1a1716", head="#1b1716", cheek="#dcc22c", breast="#dac030", neck="#29241c", wing="#181514", tip="#131111", tail="#191616", rump="#d5d2c8", bill="#a88f34", leg="#6f8a99"),
    bird("toco toucan", "toucan", .60, "perch", "", needs="wood|farm|open", group=(1, 3), rank=1.8, on="tree", back="#171616", belly="#191818", head="#1a1918", cheek="#e2dfd6", breast="#e0dcd2", neck="#2a2826", wing="#161515", tip="#121111", tail="#171616", rump="#dcd9d0", bill="#d9782a", leg="#5d7388"),
    bird("pied hornbill", "hornbill", .70, "perch", "", needs="wood", group=(2, 4), rank=1.8, on="tree", back="#1a1b1c", belly="#dedbd3", head="#1b1c1d", breast="#1d1e1f", wing="#191b1c", tip="#1a1b1c", tail="#201f1e", bill="#d8c48a", leg="#4a4f52"),
    bird("great hornbill", "hornbill", 1.0, "perch", "", needs="wood", group=(1, 2), rank=1.9, on="tree", back="#1c1c1c", belly="#d9d6cc", head="#1c1b1a", neck="#d8c488", breast="#1e1d1d", wing="#1e1d1d", tip="#3a3833", tail="#dcd9d0", bill="#d6a638", leg="#5a5a50"),
    bird("yellow-billed hornbill", "hornbill", .50, "perch", "", needs="open|wood", group=(1, 3), rank=1.6, on="tree", back="#4a443e", belly="#dcd9d1", head="#c9c5bc", breast="#cfcbc2", wing="#4d4740", tip="#34302c", tail="#3a3632", bill="#d9a52e", leg="#4a4743"),
    bird("grey hornbill", "hornbill", .50, "perch", "", needs="open|wood|town", group=(1, 3), rank=1.5, on="tree", back="#7d766c", belly="#b5afa4", head="#857d72", breast="#8f887d", wing="#6d665d", tip="#4a453f", tail="#6a635a", bill="#4a443f", leg="#4a4743"),
    bird("blue-and-yellow macaw", "parrot", .84, "perch", "", needs="wood|farm|open", group=(2, 4), rank=1.7, on="tree", back="#2476a8", belly="#d9a52a", head="#2a80a5", cheek="#dedbd2", breast="#dba728", wing="#2272a8", tip="#1f4f88", tail="#1f5f9c", under="#cf9f30", bill="#1c1b1b", leg="#3a3a3c"),
    bird("rainbow lorikeet", "parrot", .29, "perch", "", needs="wood|town|open", group=(3, 7), rank=1.7, on="tree", back="#3f8a34", belly="#2f4a8c", head="#2f4a94", breast="#d9682a", neck="#9ab03a", wing="#3f8a34", tip="#2a4a2c", tail="#4a8f38", bill="#c93f28", leg="#6a665f"),
    bird("rosella", "parrot", .35, "perch", "", needs="wood|town|open", group=(2, 4), rank=1.5, on="tree", back="#8f2a26", belly="#b9302a", head="#b52f2a", cheek="#3a5aa0", breast="#b8302a", wing="#6d2f34", tip="#2f4f94", tail="#3a5fa5", bill="#a5a298", leg="#6a665f"),
    bird("Australian ringneck", "parrot", .37, "perch", "", needs="wood|town|open", group=(2, 4), rank=1.4, on="tree", back="#2f7a4c", belly="#7fa53a", head="#1f2a34", neck="#d9c02e", breast="#2f7f5a", wing="#2f7a4a", tip="#243f5a", tail="#2a6a5a", bill="#a5a298", leg="#6a665f"),
    bird("white-throated kingfisher", "kingfisher", .28, "perch", "", needs="", group=(1, 2), rank=1.6, on="tree", back="#1f7f9c", belly="#6a3524", head="#66331f", breast="#dcd9d0", wing="#1f7a9a", tip="#1c3a4a", tail="#1f7596", bill="#b9382a", leg="#a5402f"),
    bird("sacred kingfisher", "kingfisher", .22, "perch", "", needs="", group=(1, 2), rank=1.5, on="tree", back="#2a7a78", belly="#d9c6a0", head="#2a706f", mask="#1c3034", breast="#dccfb4", wing="#24707f", tip="#1f4a5c", tail="#247080", bill="#2a2826", leg="#6a5f58"),
    bird("belted kingfisher", "kingfisher", .31, "perch", "", needs="river|lake|sea", group=(1, 1), rank=1.5, on="tree", back="#5d7484", belly="#dfddd6", head="#5a7080", crest="#526878", neck="#dddbd4", breast="#6d808c", wing="#5a7080", tip="#30383f", tail="#566a78", bill="#2f3234", leg="#4a4a4a"),
    bird("common kingfisher", "kingfisher", .17, "perch", "", needs="river|lake|sea", group=(1, 1), rank=1.4, on="tree", back="#1f8ab5", belly="#c06a2e", head="#1f708f", cheek="#c26c30", breast="#c2702f", wing="#1f6f88", tip="#1c4a5c", tail="#1f6fa8", bill="#1f1d1c", leg="#b5452f"),
    bird("pied kingfisher", "kingfisher", .26, "perch", "", needs="river|lake|sea", group=(1, 2), rank=1.4, on="tree", back="#5a5a5a", belly="#e0ded8", head="#232323", cheek="#dddbd4", breast="#c9c7c1", wing="#4f4f4f", tip="#232323", tail="#3f3f3f", bill="#1c1b1b", leg="#1f1e1e"),
    bird("bee-eater", "beeeater", .28, "perch", "", needs="open|farm|wood", months=(4, 9), group=(2, 5), rank=1.6, on="tree", back="#a5662f", belly="#3a8f9c", head="#8a4a28", mask="#1f1c1b", cheek="#d9b92e", breast="#3f949f", wing="#5a8a5c", tip="#2f5a5a", tail="#2f7f74", bill="#1c1b1b", leg="#5a4a44"),
    bird("green bee-eater", "beeeater", .23, "perch", "", needs="open|farm|wood", group=(2, 5), rank=1.5, on="tree", back="#5f9a3a", belly="#6fa044", head="#a5803a", mask="#1f1c1b", cheek="#4f9a94", breast="#6aa040", wing="#4f8f3a", tip="#3a5a34", tail="#4a8a3f", bill="#1c1b1b", leg="#4a443f"),
    bird("rainbow bee-eater", "beeeater", .24, "perch", "", needs="open|farm|wood", group=(2, 5), rank=1.5, on="tree", back="#4f8f5a", belly="#7faf6a", head="#a56f34", mask="#1f1c1b", cheek="#d9b230", breast="#8fae4a", wing="#4a8a58", tip="#9a5a2f", tail="#1f2a34", rump="#3a8fb5", bill="#1c1b1b", leg="#5a504a"),
    bird("roller", "crow", .32, "perch", "", needs="open|farm|wood", group=(1, 2), rank=1.6, on="tree", back="#9a6a40", belly="#5aa5ad", head="#5fa5a8", breast="#62a8ad", wing="#3a7fae", tip="#1f3f74", tail="#3a7a94", bill="#1f1d1c", leg="#a5803a"),
    bird("lilac-breasted roller", "crow", .36, "perch", "", needs="open|wood", group=(1, 2), rank=1.7, on="tree", back="#8f6a48", belly="#4f9fb0", head="#6fa080", cheek="#a5688f", breast="#a5709a", wing="#2f6fae", tip="#1f2f64", tail="#3a7f9c", bill="#1f1d1c", leg="#a5a04a"),
    bird("African fish eagle", "eagle", .68, "perch", "", needs="river|lake|sea", group=(1, 2), rank=1.8, on="tree", back="#dedbd3", belly="#5a2f20", head="#e2dfd8", breast="#dedbd4", wing="#2a211d", tip="#1c1816", tail="#e0ddd5", bill="#2a2826", leg="#d6b23a"),
    bird("American kestrel", "hawk", .25, "perch", "", needs="open|farm", group=(1, 1), rank=1.3, on="tree", back="#a8623a", belly="#d3b793", head="#66788a", cheek="#dcd8ce", breast="#c99a6c", wing="#5d7388", tip="#2a2a2c", tail="#a85a30", bill="#4a5058", leg="#d6a52e"),
    bird("shrike", "thrush", .22, "perch", "", needs="open|farm", group=(1, 1), rank=1.2, on="tree", back="#8d9296", belly="#dedcd6", head="#8a8f94", mask="#1c1b1b", breast="#dbd9d3", wing="#232222", tip="#1c1b1b", tail="#201f1f", bill="#1f1e1e", leg="#26262a"),
    bird("kingbird", "thrush", .21, "perch", "", needs="open|farm|wood", months=(3, 10), group=(1, 2), rank=1.2, on="tree", back="#3f4448", belly="#dfddd7", head="#1f2022", breast="#d3d3d0", wing="#3a3d40", tip="#232426", tail="#1c1c1d", bill="#1c1b1b", leg="#1c1b1b"),
    bird("tropical kingbird", "thrush", .22, "perch", "", needs="", group=(1, 2), rank=1.2, on="tree", back="#7f8568", belly="#d9c02e", head="#9a9f9f", breast="#a8a548", wing="#5a5048", tip="#3f3833", tail="#4a4039", bill="#1c1b1b", leg="#1c1b1b"),
    bird("waxwing", "finch", .16, "perch", "", needs="wood|town|farm", group=(4, 9), rank=1.2, on="tree", back="#a5866a", belly="#cfc07a", head="#a88464", crest="#a07c5c", mask="#1c1a19", breast="#a88a6c", wing="#7d7a78", tip="#4a4a4c", tail="#5f6468", bill="#1f1d1c", leg="#26262a"),
    bird("blue tit", "finch", .115, "perch", "", needs="wood|town|farm", group=(2, 4), rank=1.1, on="tree", back="#7a8a5a", belly="#d6c048", head="#e0ded8", cap="#4a80b5", neck="#2f4a74", breast="#d8c244", wing="#4f7fb0", tip="#3a5a80", tail="#4f7ba8", bill="#2a2a2c", leg="#4a5a6a"),
    bird("great horned owl", "owl", .55, "perch", "", needs="", group=(1, 2), rank=1.8, on="tree", night=True, back="#5f4c3a", belly="#a08a6c", head="#6a5540", cheek="#a5744a", breast="#94795a", wing="#5a4836", tip="#3f342a", tail="#665440", bill="#2a2826", leg="#a58f70"),
    bird("eagle owl", "owl", .65, "perch", "", needs="", group=(1, 1), rank=1.8, on="tree", night=True, back="#5a4530", belly="#b08a58", head="#6a5236", cheek="#9a7f5c", breast="#a5804f", wing="#54412e", tip="#3a2e22", tail="#6a5338", bill="#2a2826", leg="#b09468"),
    bird("barred owl", "owl", .50, "perch", "", needs="wood", group=(1, 1), rank=1.7, on="tree", night=True, eye="#15110f", back="#6d5c4c", belly="#c2b8a5", head="#857360", cheek="#a89c8a", breast="#a59782", wing="#665646", tip="#4a3f34", tail="#6d5c4a", bill="#c9a84a", leg="#a89a80"),
    bird("tawny owl", "owl", .39, "perch", "", needs="", group=(1, 1), rank=1.6, on="tree", night=True, eye="#15110f", back="#6d5236", belly="#b09a78", head="#7a5f42", cheek="#a08a6c", breast="#a0845c", wing="#664c32", tip="#4a3826", tail="#705538", bill="#a5a07a", leg="#a8987c"),
    bird("wild turkey", "grouse", 1.05, "ground", "", needs="open|farm|wood", group=(3, 8), rank=1.6, on="grass", back="#3f3028", belly="#3a2e28", head="#8d8f9c", neck="#a5594f", breast="#4a342a", wing="#5f4f42", tip="#a39a8c", tail="#6d4a33", bill="#a89a80", leg="#a8706a"),
    bird("brushturkey", "grouse", .65, "ground", "", needs="wood|open|town", group=(1, 3), rank=1.3, on="grass", back="#24232a", belly="#3f3c3c", head="#b5382c", neck="#d6b02f", breast="#2f2d31", wing="#222128", tip="#1c1b21", tail="#1f1e25", bill="#33302e", leg="#7a6f60"),
    bird("masked lapwing", "plover", .35, "ground", "", needs="open|farm|town", group=(2, 4), rank=1.2, on="grass", back="#94836f", belly="#e0ded8", head="#dfdcd5", cap="#1f1d1f", cheek="#d9bc2f", breast="#dfddd7", wing="#8d7c69", tip="#1f1d1f", tail="#dcdad4", bill="#d9b52f", leg="#8a4a48"),
    bird("killdeer", "plover", .25, "ground", "", needs="open|farm|river|lake", group=(1, 3), rank=1.0, on="grass", back="#8a705a", belly="#e0ded8", head="#85705c", cheek="#dedcd5", neck="#26221f", breast="#33291f", wing="#7f6853", tip="#33291f", tail="#a5663f", bill="#1f1d1c", leg="#b59a80"),
    bird("sanderling", "wader", .20, "wade", "", needs="sea", group=(6, 12), rank=1.2, on="edge", back="#b5b5b0", belly="#efeeea", head="#d3d2cd", breast="#eeede8", wing="#a3a39f", tip="#33332f", tail="#8d8d89", bill="#1f1d1c", leg="#1f1d1c"),
    bird("ruddy turnstone", "plover", .23, "wade", "", needs="sea", group=(3, 8), rank=1.1, on="edge", back="#7a5a42", belly="#e8e6e0", head="#a8a099", breast="#33291f", wing="#80593c", tip="#33291f", tail="#5a4a40", bill="#1f1d1c", leg="#d0662f"),
    bird("willet", "wader", .37, "wade", "", needs="sea|lake", group=(1, 4), rank=1.0, on="edge", back="#94897c", belly="#d9d5cc", head="#9a9084", breast="#b0a698", wing="#8d8276", tip="#26231f", tail="#c4bfb5", bill="#4a4a4c", leg="#7a828a"),
    bird("black-necked stilt", "heron", .37, "wade", "", needs="lake|sea|river", group=(2, 5), rank=1.1, on="edge", back="#1f1f24", belly="#eae8e3", head="#1f1f24", cheek="#e8e6e0", neck="#26262a", breast="#e8e6e0", wing="#1c1c21", tip="#1a1a1e", tail="#a3a3a3", bill="#1a1a1c", leg="#c9647a"),
    bird("house finch", "finch", .14, "ground", "", needs="town|open|farm", group=(2, 5), rank=1.0, on="paving", back="#7d6a5a", belly="#c9bcab", head="#a3483a", cap="#a84438", breast="#a5503f", wing="#6d5a4a", tip="#4a3c32", tail="#5a4a3d", bill="#8d7d6c", leg="#6d564a", female=dict(back="#857362", belly="#c4b9a9", head="#8a7866", breast="#a89a88", wing="#6d5c4d", tip="#4a3e34", tail="#5a4c40", bill="#8d7d6c", leg="#6d564a")),
    bird("song sparrow", "finch", .15, "ground", "", needs="open|farm|lake|river", group=(1, 3), rank=1.0, on="grass", back="#7a5f48", belly="#cfc6b9", head="#85705c", cheek="#94897c", breast="#a8917a", wing="#7a573f", tip="#4a382b", tail="#7d5a42", bill="#6a625c", leg="#b58d78"),
    bird("white-throated sparrow", "finch", .17, "ground", "", needs="wood|open|town", group=(2, 6), rank=1.0, on="grass", back="#7d5f45", belly="#c4bfb6", head="#94928e", cap="#26221f", cheek="#a3a19c", breast="#a5a29c", wing="#7f5a40", tip="#4a382b", tail="#6d5642", bill="#6d757d", leg="#b58d78"),
    bird("American goldfinch", "finch", .125, "ground", "", needs="open|farm|town", months=(4, 9), group=(2, 5), rank=1.0, on="grass", back="#d6b82f", belly="#d9bf3a", head="#d6b82f", cap="#1c1b1d", breast="#d9bc33", wing="#1f1e20", tip="#c4c0b3", tail="#1f1e20", bill="#cf8a4a", leg="#b5806a", female=dict(back="#94895c", belly="#b8a862", head="#a3965a", breast="#bfac55", wing="#33302b", tip="#a39c8d", tail="#33302b", bill="#b58a6a", leg="#a8806c")),
    bird("goldfinch", "finch", .125, "ground", "", needs="open|farm|town", group=(3, 7), rank=1.0, on="grass", back="#a37f5a", belly="#dcd3c4", head="#a82f26", cap="#1f1b1b", cheek="#dcd6cb", breast="#b8926a", wing="#1f1d1d", tip="#d3b02f", tail="#1f1d1d", bill="#cfb8a8", leg="#b58d78"),
    bird("great tit", "finch", .14, "ground", "", needs="wood|town|open", group=(1, 3), rank=1.0, on="grass", back="#7a8a4f", belly="#cfbf4a", head="#1c1d24", cheek="#e2e0da", breast="#c9b845", wing="#647d94", tip="#4a5866", tail="#5a7088", bill="#1f1d1d", leg="#5f6d7a"),
    bird("eastern bluebird", "thrush", .18, "ground", "", needs="open|farm", group=(1, 3), rank=1.1, on="grass", back="#3f6cab", belly="#d9d3c9", head="#4270ad", breast="#a5583a", wing="#3f6cab", tip="#26406d", tail="#3a65a5", bill="#1f1d1d", leg="#26221f"),
    bird("western bluebird", "thrush", .18, "ground", "", needs="open|farm|wood", group=(1, 4), rank=1.1, on="grass", back="#5f4f63", belly="#a5a5a8", head="#36589c", breast="#a0523a", wing="#36589c", tip="#24386a", tail="#335599", bill="#1f1d1d", leg="#26221f"),
    bird("grey catbird", "thrush", .22, "ground", "", needs="wood|town|open", group=(1, 2), rank=1.0, on="grass", back="#5a5d63", belly="#73767b", head="#5f6268", cap="#1f1f23", breast="#73767b", wing="#54575d", tip="#3f4247", tail="#33353a", bill="#1f1d1d", leg="#26221f"),
    bird("northern flicker", "thrush", .31, "ground", "", needs="open|wood|town", group=(1, 2), rank=1.1, on="grass", back="#94806a", belly="#d3c4ae", head="#a38a75", cap="#8d8f94", cheek="#a5866d", breast="#c4b09a", wing="#8d7760", tip="#c99a3a", tail="#26221f", bill="#33302f", leg="#6d757a"),
    bird("clay-coloured thrush", "thrush", .24, "ground", "", needs="open|town|wood", group=(1, 3), rank=1.0, on="grass", back="#86704f", belly="#b89a70", head="#86704f", breast="#a88d66", wing="#7d6749", tip="#5f4e38", tail="#7a6447", bill="#a89a4a", leg="#8d7563"),
    bird("tropical mockingbird", "thrush", .26, "ground", "", needs="open|town", group=(1, 3), rank=1.0, on="grass", back="#8d8f8f", belly="#d6d5d0", head="#94969a", breast="#cccbc6", wing="#5c5a58", tip="#33312f", tail="#33312f", bill="#1f1d1d", leg="#33302e"),
    bird("saffron finch", "finch", .14, "ground", "", needs="open|town|farm", group=(3, 8), rank=1.1, on="grass", back="#a59a3a", belly="#dcbc2f", head="#d98a2a", breast="#dcb82f", wing="#85803f", tip="#4f4c33", tail="#75703a", bill="#8d857a", leg="#b58d78"),
    bird("red-crested cardinal", "finch", .19, "ground", "", needs="open|town", group=(2, 4), rank=1.2, on="grass", back="#7f8489", belly="#e6e5e0", head="#c42f26", crest="#c42f26", cheek="#c42f26", breast="#e2e1dc", wing="#777c82", tip="#4f5459", tail="#4a4e53", bill="#cfc9c0", leg="#4a4a4e"),
    bird("ruddy ground dove", "dove", .17, "ground", "", needs="open|town|farm", group=(3, 7), rank=1.0, on="paving", back="#a0603f", belly="#b87a5c", head="#a3a9b0", breast="#b5785a", wing="#a5623f", tip="#4a332a", tail="#7a4a36", bill="#7a7570", leg="#b8707a"),
    bird("yellow-headed caracara", "hawk", .43, "ground", "", needs="open|farm|town", group=(1, 3), rank=1.1, on="grass", back="#4a382b", belly="#dccfae", head="#e0d3b3", neck="#dfd2b2", breast="#dccfae", wing="#42332a", tip="#c9bca0", tail="#8d7f68", bill="#a3b0b5", leg="#a3b0a0"),
    bird("welcome swallow", "swallow", .15, "flock", "", needs="open|sea|lake|farm|town", group=(4, 8), rank=1.0, air="loop", back="#24304a", belly="#cfcac3", head="#26324c", cheek="#94472f", breast="#a5573a", wing="#26304a", tip="#1c2029", tail="#1f2636", bill="#1c1b1d", leg="#1c1b1d"),
    bird("alpine swift", "swift", .21, "flock", "", needs="crag|sea|town", months=(3, 10), group=(4, 9), rank=1.0, air="loop", back="#6d5c4c", belly="#dfdcd4", head="#6a5949", breast="#6d5c4c", wing="#665545", tip="#54463a", tail="#5f4f42", bill="#1f1d1d", leg="#1f1d1d"),
    bird("Australian pelican", "pelican", 1.65, "water", "", needs="sea|lake|river", group=(2, 6), rank=1.6, back="#dfdedb", belly="#e6e5e2", head="#e4e3df", neck="#e4e3df", wing="#26262a", tip="#1c1c1f", tail="#1c1c1f", bill="#d9a3a0", leg="#6d757d"),
    bird("black guillemot", "auk", .33, "water", "", needs="sea", months=(3, 9), group=(2, 6), rank=1.2, back="#1f1e20", belly="#1f1e20", head="#1f1e20", wing="#e6e5e0", tip="#1c1b1d", tail="#1c1b1d", bill="#1c1b1d", leg="#c4382a"),
    bird("wood duck", "duck", .49, "water", "", needs="lake|river", group=(2, 5), rank=1.3, back="#33383a", belly="#cfc0a5", head="#1f4a3c", mask="#dedcd5", neck="#dedcd5", breast="#7a3a33", wing="#2f3f54", tip="#26304a", tail="#1f2326", bill="#b5452f", leg="#b59a4a", female=dict(back="#6d6052", belly="#c4b9a8", head="#7a7670", neck="#94897c", breast="#85725f", wing="#4f5563", tip="#33405a", tail="#42392f", bill="#5a5854", leg="#a8904a")),
    bird("American coot", "coot", .38, "water", "", needs="lake|river", group=(4, 9), rank=1.0, back="#3a3d42", belly="#4a4d52", head="#1f1f23", neck="#26272b", wing="#36393e", tip="#2a2d31", tail="#26282c", bill="#e2dfd6", leg="#a3a34a"),

    # what comes up to breathe: length from beak to tail
    bird("bottlenose dolphin", "dolphin", 2.8, "swim", "", needs="sea", group=(3, 6), rank=1.4, on="sea", back="#4a5158", belly="#a3a5a5", head="#4a5158", breast="#7d8488", wing="#3f464c", tail="#3f464c"),
    bird("common dolphin", "dolphin", 2.1, "swim", "", needs="sea", group=(5, 9), rank=1.3, on="sea", back="#2c3036", belly="#d3d3cf", head="#2f343a", breast="#b5a57c", wing="#26292e", tail="#26292e"),
    bird("spotted dolphin", "dolphin", 2.0, "swim", "", needs="sea", group=(5, 9), rank=1.2, on="sea", back="#3a4046", belly="#a8aaa9", head="#3d444b", breast="#7a8084", wing="#33383e", tail="#33383e"),
    bird("dusky dolphin", "dolphin", 1.8, "swim", "", needs="sea", group=(5, 9), rank=1.4, on="sea", back="#26292e", belly="#dcdcd8", head="#2c3035", breast="#a3a8aa", wing="#33373c", tail="#1f2226"),
    bird("porpoise", "porpoise", 1.5, "swim", "", needs="sea", group=(1, 3), rank=1.0, on="sea", back="#33363a", belly="#c4c5c2", head="#36393d", breast="#85898b", wing="#2a2d30", tail="#2a2d30"),
    bird("orca", "orca", 6.0, "swim", "", needs="sea", group=(3, 6), rank=2.0, on="sea", back="#17181b", belly="#e4e4e0", head="#17181b", mask="#e4e4e0", breast="#17181b", wing="#16171a", tail="#16171a"),

    beast("grey squirrel", "squirrel", .105, "", needs="wood|open", on="grass", group=(2, 4), rank=1.4, slot="small", coat="#8a8176", belly="#dcd9d1", rump="#8a8074", neck="#8d8171", face="#8f7c64", leg="#94816a", muzzle="#33291f", tail="#a09a90"),
    beast("red squirrel", "squirrel", .09, "", needs="wood|open", on="grass", group=(1, 2), rank=1.4, slot="small", coat="#734530", belly="#d3cabb", rump="#70452f", neck="#7a4a32", face="#7c4d35", leg="#85492b", muzzle="#33291f", tail="#6b3a26"),
    beast("Pallas's squirrel", "squirrel", .10, "", needs="wood|open", on="grass", group=(1, 3), rank=1.3, slot="small", coat="#75664a", belly="#94502f", rump="#75664a", neck="#77674b", face="#7d6b4e", leg="#6d5e44", muzzle="#33291f", tail="#7a6b50"),
    beast("ground squirrel", "gopher", .10, "", needs="open|bare|crag", on="rock", group=(1, 3), rank=1.3, slot="small", coat="#94806a", belly="#d3c5ac", rump="#94806a", neck="#a39a8e", face="#94785a", leg="#b39c7c", muzzle="#33291f", tail="#8f7f6c"),
    beast("rabbit", "rabbit", .17, "", needs="open|farm", on="grass", group=(4, 8), rank=1.3, slot="small", coat="#6c6151", belly="#bdb5a5", rump="#6c6151", neck="#866a4a", face="#6f6453", leg="#7a6d5a", muzzle="#4a3b30", tail="#6d5c48", tag="#dfddd6"),
    beast("mountain hare", "hare", .26, "", needs="open|crag", on="rock", months=(4, 10), group=(1, 3), rank=1.4, slot="small", coat="#7d6c56", belly="#d0c9ba", rump="#8a7a64", neck="#826f57", face="#806a4f", leg="#94836a", muzzle="#3a2f28", tail="#dcd9d1"),
    beast("mountain hare", "hare", .26, "", needs="open|crag", on="rock", months=(11, 3), group=(1, 3), rank=1.4, slot="small", coat="#dedcd6", belly="#e0dfda", rump="#dedcd6", neck="#dcd9d2", face="#d8d4cb", leg="#dedcd6", muzzle="#5a4c42", tail="#e0dfda"),
    beast("brown hare", "hare", .30, "", needs="open|farm", on="grass", group=(1, 3), rank=1.3, slot="small", dusk=True, coat="#7d6a50", belly="#cfc6b4", rump="#7b6c57", neck="#8a7152", face="#816d53", leg="#8f7859", muzzle="#33291f", tail="#dcd9d1"),
    beast("alpine marmot", "marmot", .19, "", needs="open|crag", on="rock", months=(4, 10), group=(2, 5), rank=1.6, slot="small", coat="#8f7a5c", belly="#a8885c", rump="#8f7550", neck="#8a7a64", face="#6d6052", leg="#a5865c", muzzle="#3a322c", tail="#5a4a38"),
    beast("yellow-bellied marmot", "marmot", .18, "", needs="open|crag", on="rock", months=(4, 9), group=(2, 4), rank=1.4, slot="small", coat="#86694a", belly="#b9823f", rump="#86694a", neck="#a58a5c", face="#5c4836", leg="#a87c44", muzzle="#d3cbbb", tail="#6d5238"),
    beast("groundhog", "marmot", .20, "", needs="open|farm", on="grass", months=(3, 10), group=(1, 2), rank=1.2, slot="small", coat="#75624c", belly="#8f6a48", rump="#6d5a45", neck="#7d6a54", face="#5f4f40", leg="#4a3a2e", muzzle="#94877a", tail="#3a2e26"),
    beast("fox", "fox", .38, "", needs="open|farm|wood|town", on="grass", group=(1, 1), rank=1.1, slot="small", dusk=True, coat="#9c6640", belly="#d9d2c5", rump="#966340", neck="#9c6641", throat="#dcd7cd", face="#9f6a45", leg="#33261f", muzzle="#231c18", tail="#8f6040", tag="#dedbd4"),
    beast("jackal", "jackal", .42, "", needs="open|farm|bare", on="rock", group=(1, 3), rank=1.1, slot="small", coat="#a58558", belly="#d3c6aa", rump="#a07f54", neck="#a08058", face="#a87c4c", leg="#b08a58", muzzle="#231c18", tail="#8a6c48", tag="#2a231d"),
    beast("coyote", "jackal", .56, "", needs="open|farm|wood", on="rock", group=(1, 2), rank=1.2, slot="small", coat="#9a8a72", belly="#d6ccb9", rump="#948267", neck="#a08a6c", throat="#dcd3c4", face="#a07f58", leg="#ad8a5c", muzzle="#231c18", tail="#8d7c64", tag="#26211d"),
    beast("street dog", "dog", .50, "", needs="town|farm", on="paving", group=(1, 3), rank=.8, slot="small", wild=False, coat="#b08a5a", belly="#d0bb96", rump="#b08a5a", neck="#ab8454", face="#94704a", leg="#c4a274", muzzle="#231d19", tail="#a37c4e"),
    beast("cat", "cat", .24, "", needs="town|farm", on="paving", group=(1, 2), rank=.7, slot="small", wild=False, coat="#857462", belly="#cfc3b0", rump="#7d6c5a", neck="#8a7966", throat="#d6cebf", face="#8a7862", leg="#94836c", muzzle="#b79c88", tail="#6d5d4c", marks=dict(kind="tabby", colour="#5a4c3f")),
    beast("rhesus macaque", "monkey", .46, "", needs="wood|town|open", on="rock", group=(4, 8), rank=1.6, slot="small", coat="#94805c", belly="#c0b394", rump="#a87c4c", neck="#94835f", face="#b98a74", leg="#94836a", muzzle="#a87a66", tail="#85724f"),
    beast("Japanese macaque", "monkey", .50, "", needs="wood|town|open", on="rock", group=(3, 7), rank=1.6, slot="small", coat="#8f826e", belly="#b9ae9a", rump="#8d7f6a", neck="#998b75", face="#b5564a", leg="#948773", muzzle="#ad5a4c", tail="#8a7c68"),
    beast("wild boar", "boar", .80, "", needs="wood|open", on="grass", group=(3, 6), rank=1.0, slot="small", coat="#4d4338", belly="#4a4036", rump="#4a4035", neck="#463c32", face="#544a3f", leg="#2a231e", muzzle="#4a3d36", mane="#2c2520", tail="#3a312a"),
    beast("grey seal", "seal", .42, "", needs="sea", on="haul", group=(4, 8), rank=1.8, slot="crag", marks=dict(kind="spot", colour="#2c2a28"), coat="#6d6a64", belly="#a39c8d", rump="#66635d", neck="#74706a", face="#67635d", leg="#4a4744", muzzle="#2a2726", tail="#5c5954"),
    beast("harbour seal", "seal", .32, "", needs="sea", on="haul", group=(4, 9), rank=1.8, slot="crag", marks=dict(kind="spot", colour="#3d372f"), coat="#8d8577", belly="#b5ab99", rump="#857d70", neck="#918979", face="#8a8274", leg="#6d665a", muzzle="#2a2726", tail="#7a7266"),
    beast("sea lion", "seal", .60, "", needs="sea", on="haul", group=(5, 10), rank=1.8, slot="crag", coat="#5e5144", belly="#75675a", rump="#554a3f", neck="#6a5c4e", face="#62554a", leg="#332c26", muzzle="#231d19", tail="#4a3625"),
    beast("brown bear", "bear", 1.05, "", needs="open|wood|crag|river", on="grass", months=(4, 11), group=(1, 2), rank=2.0, coat="#574736", belly="#392d24", rump="#4f3f30", neck="#78654e", face="#7c6850", leg="#2c221b", muzzle="#5a493a", mane="#86725a", tail="#4f3f30"),
    beast("black bear", "bear", .80, "", needs="open|wood", on="grass", months=(4, 11), group=(1, 1), rank=1.8, coat="#26211f", belly="#1f1b19", rump="#26211f", neck="#27221f", face="#2f2824", leg="#1d1a18", muzzle="#75593f", tail="#26211f"),
    beast("fallow deer", "deer", .90, "", needs="open|wood", on="grass", group=(4, 8), rank=1.3, male=dict(size=1.08, horns="fork"), marks=dict(kind="spot", colour="#d9cdb8"), **{**FAWN, "coat": "#a0754a"}),
    beast("eland", "antelope", 1.55, "", needs="open", on="grass", group=(3, 6), rank=1.6, horns="spear", coat="#b08d62", belly="#c4a57c", rump="#ad8a60", neck="#a89078", face="#a5825a", leg="#b08f68", muzzle="#33291f", mane="#4a3a2e", tail="#8a6c4c", horn="#4a4036"),
    beast("bontebok", "antelope", .92, "", needs="open", on="grass", group=(4, 8), rank=1.6, horns="lyre", coat="#5f3a2a", belly="#d9d3c9", rump="#dcd8d0", neck="#5a3628", face="#dcd8d0", leg="#d3ccc0", muzzle="#33291f", mane="#4a2c22", tail="#3a2a22", horn="#3f362e"),
    beast("chacma baboon", "monkey", .68, "", needs="open|crag|wood", on="rock", group=(4, 9), rank=1.7, slot="small", coat="#6d6049", belly="#857862", rump="#6a5d47", neck="#6a5c46", face="#4a4038", leg="#54493a", muzzle="#3a322c", tail="#645740"),
    beast("capuchin", "monkey", .26, "", needs="wood|open", on="rock", group=(3, 7), rank=1.6, slot="small", coat="#2b2522", belly="#33291f", rump="#2b2522", neck="#d3c0a0", face="#d9b8a0", leg="#292320", muzzle="#c99f88", tail="#2b2522"),
    beast("tufted capuchin", "monkey", .27, "", needs="wood|open", on="rock", group=(3, 7), rank=1.5, slot="small", coat="#4a3a2d", belly="#6d5642", rump="#46362a", neck="#6d5844", face="#a08a75", leg="#2f2621", muzzle="#7a6656", tail="#33291f"),
    beast("coati", "coati", .30, "", needs="wood|open|town", on="grass", group=(3, 8), rank=1.6, slot="small", coat="#6d4c34", belly="#94714f", rump="#6a4a33", neck="#80603f", face="#54402f", leg="#33271f", muzzle="#26201c", tail="#7d5c40", ring="#3f2f25"),
    beast("raccoon", "raccoon", .26, "", needs="wood|open|town", on="grass", group=(1, 3), rank=1.4, slot="small", dusk=True, coat="#7a736a", belly="#94897c", rump="#756e65", neck="#85796c", face="#938c82", mask="#26231f", leg="#5a534b", muzzle="#26221f", tail="#948a7c", ring="#2a2622"),
    beast("coypu", "coypu", .20, "", needs="river|lake", on="shore", group=(2, 5), rank=1.4, slot="small", coat="#6d5138", belly="#7d6146", rump="#694e36", neck="#75593f", face="#75604c", leg="#4a3a2d", muzzle="#c9c2b8", tail="#54473c"),
    beast("beaver", "coypu", .26, "", needs="river|lake", on="shore", group=(1, 2), rank=1.4, slot="small", dusk=True, coat="#5a3f2c", belly="#5f4734", rump="#573d2b", neck="#5f432f", face="#634936", leg="#33271f", muzzle="#33291f", tail="#2f2a28"),
    beast("muskrat", "coypu", .11, "", needs="river|lake", on="shore", group=(1, 2), rank=1.0, slot="small", coat="#5c4230", belly="#80644a", rump="#583f2e", neck="#604532", face="#634a37", leg="#3a2c22", muzzle="#33291f", tail="#33302e"),
    beast("capybara", "capybara", .55, "", needs="river|lake", on="shore", group=(4, 9), rank=2.0, slot="small", coat="#7d5a3c", belly="#94724f", rump="#7a583b", neck="#7f5c3e", face="#6d4f37", leg="#5a422f", muzzle="#3f3026", tail="#7a583b"),
    beast("agouti", "agouti", .28, "", needs="wood|open", on="grass", group=(1, 2), rank=1.3, slot="small", coat="#7a4f2c", belly="#9c7044", rump="#824f29", neck="#754c2c", face="#6d4a30", leg="#4a3323", muzzle="#33291f", tail="#6d4527"),
    beast("chipmunk", "gopher", .055, "", needs="wood|open|town", on="grass", months=(3, 11), group=(1, 3), rank=1.2, slot="small", coat="#8f5f3c", belly="#dcd6ca", rump="#9c5c34", neck="#85684c", face="#a0744c", leg="#a07a54", muzzle="#33291f", tail="#6d5a48"),
    beast("arctic fox", "fox", .28, "", needs="open|crag|sea|bare", on="rock", months=(5, 10), group=(1, 1), rank=1.6, slot="small", dusk=True, coat="#6a5c50", belly="#c4b8a5", rump="#665a4e", neck="#6d6054", throat="#bfb3a0", face="#6d6053", leg="#54483e", muzzle="#231c18", tail="#6d6156"),
    beast("arctic fox", "fox", .28, "", needs="open|crag|sea|bare", on="rock", months=(11, 4), group=(1, 1), rank=1.6, slot="small", dusk=True, coat="#e2e1dd", belly="#e4e3df", rump="#e2e1dd", neck="#e2e1dd", throat="#e4e3df", face="#dfddd8", leg="#dcdad5", muzzle="#231c18", tail="#e4e3df"),
    beast("grey fox", "fox", .37, "", needs="open|wood", on="grass", group=(1, 1), rank=1.0, slot="small", dusk=True, coat="#8a8680", belly="#dcd3c6", rump="#858079", neck="#a36c48", throat="#dfdbd3", face="#8d867d", leg="#a06a45", muzzle="#231c18", tail="#827d77", tag="#231f1c"),
    beast("rock hyrax", "marmot", .22, "", needs="crag|open", on="rock", group=(3, 7), rank=1.6, slot="small", coat="#75624c", belly="#a08a6c", rump="#705d48", neck="#7a6750", face="#80705c", leg="#6d5c47", muzzle="#33291f", tail="#75624c"),
    beast("viscacha", "rabbit", .21, "", needs="crag|open", on="rock", group=(2, 5), rank=1.6, slot="small", coat="#94897a", belly="#c4b39a", rump="#94897a", neck="#998d7c", face="#948878", leg="#a59884", muzzle="#4a3f36", tail="#5a4a3d", tag="#33291f"),
]
SHED = {"elk": (3, 4), "fork": (1, 4), "spike": (11, 3), "moose": (1, 4), "reindeer": (1, 3)}  # months (as the north has them) when antlers are off
AIRBORNE = {"soar": 1, "dart": 4}  # at once, of one kind
SLOTS = {"herd": 1, "crag": 1, "soar": 1, "flock": 2, "water": 1, "wade": 1, "ground": 2, "small": 2, "swim": 1, "perch": 2}
# what feeds on the ground and rests in a tree: about a third of a flock is up there, if there is one
PERCHES = {"crow", "dove", "finch", "thrush", "magpie", "starling", "cockatoo", "kingfisher"}


def within(m: int, span: tuple) -> bool:
    a, b = span
    return a <= m <= b if a <= b else m >= a or m <= b


LATIN = {  # a genus alone stands for any of its kinds: this body and coat do for them all
    "keel-billed toucan": "Ramphastos sulfuratus", "yellow-throated toucan": "Ramphastos ambiguus|Ramphastos swainsonii|Ramphastos vitellinus|Ramphastos dicolorus", "toco toucan": "Ramphastos toco", "pied hornbill": "Anthracoceros", "great hornbill": "Buceros",
    "yellow-billed hornbill": "Tockus|Lophoceros", "grey hornbill": "Ocyceros", "blue-and-yellow macaw": "Ara ararauna", "rainbow lorikeet": "Trichoglossus", "rosella": "Platycercus elegans",
    "Australian ringneck": "Barnardius zonarius", "white-throated kingfisher": "Halcyon smyrnensis", "sacred kingfisher": "Todiramphus", "belted kingfisher": "Megaceryle alcyon|Megaceryle torquata",
    "common kingfisher": "Alcedo atthis", "pied kingfisher": "Ceryle rudis", "bee-eater": "Merops apiaster", "green bee-eater": "Merops orientalis|Merops viridissimus|Merops cyanophrys|Merops pusillus", "rainbow bee-eater": "Merops ornatus",
    "roller": "Coracias garrulus|Coracias benghalensis|Coracias affinis", "lilac-breasted roller": "Coracias caudatus", "African fish eagle": "Icthyophaga vocifer|Haliaeetus vocifer", "American kestrel": "Falco sparverius",
    "shrike": "Lanius ludovicianus|Lanius excubitor|Lanius borealis|Lanius collaris", "kingbird": "Tyrannus tyrannus", "tropical kingbird": "Tyrannus melancholicus|Tyrannus couchii|Tyrannus verticalis|Tyrannus vociferans",
    "waxwing": "Bombycilla", "blue tit": "Cyanistes caeruleus", "great horned owl": "Bubo virginianus", "eagle owl": "Bubo bubo|Bubo ascalaphus|Bubo bengalensis|Bubo africanus", "barred owl": "Strix varia|Strix occidentalis", "tawny owl": "Strix aluco|Strix uralensis",
    "bald eagle": "Haliaeetus leucocephalus", "golden eagle": "Aquila chrysaetos", "osprey": "Pandion", "red-tailed hawk": "Buteo jamaicensis", "buzzard": "Buteo buteo|Buteo japonicus",
    "red kite": "Milvus milvus", "black kite": "Milvus migrans", "griffon vulture": "Gyps fulvus|Gyps himalayensis", "white-backed vulture": "Gyps africanus|Gyps rueppelli|Gyps rueppellii",
    "turkey vulture": "Cathartes", "Andean condor": "Vultur gryphus", "wedge-tailed eagle": "Aquila audax", "white-bellied sea eagle": "Haliaeetus leucogaster|Icthyophaga leucogaster",
    "white-tailed eagle": "Haliaeetus albicilla", "white stork": "Ciconia ciconia", "rough-legged buzzard": "Buteo lagopus", "frigatebird": "Fregata", "swamp harrier": "Circus approximans",
    "skua": "Stercorarius|Catharacta", "herring gull": "Larus canus|Larus argentatus|Larus smithsonianus|Larus vegae|Larus glaucescens|Larus occidentalis", "silver gull": "Chroicocephalus novaehollandiae|Larus novaehollandiae",
    "kelp gull": "Larus dominicanus", "yellow-legged gull": "Larus michahellis|Larus cachinnans|Ichthyaetus audouinii", "black-headed gull": "Chroicocephalus ridibundus|Larus ridibundus",
    "ring-billed gull": "Larus delawarensis|Larus californicus", "common tern": "Sterna hirundo|Sterna forsteri", "crested tern": "Thalasseus bergii", "arctic tern": "Sterna paradisaea",
    "white tern": "Gygis", "gannet": "Morus bassanus", "brown pelican": "Pelecanus occidentalis|Pelecanus thagus", "swift": "Apus apus|Apus pallidus", "little swift": "Apus affinis|Apus nipalensis",
    "barn swallow": "Hirundo rustica", "starling": "Sturnus vulgaris", "raven": "Corvus corax", "carrion crow": "Corvus corone", "American crow": "Corvus brachyrhynchos", "house crow": "Corvus splendens",
    "pied crow": "Corvus albus", "alpine chough": "Pyrrhocorax graculus", "Canada goose": "Branta canadensis", "greylag goose": "Anser anser", "scarlet macaw": "Ara macao",
    "rose-ringed parakeet": "Psittacula krameri|Alexandrinus krameri", "sulphur-crested cockatoo": "Cacatua galerita", "galah": "Eolophus roseicapilla|Eolophus roseicapillus", "scarlet ibis": "Eudocimus ruber",
    "trumpeter swan": "Cygnus buccinator", "common merganser": "Mergus merganser", "mallard": "Anas platyrhynchos", "mute swan": "Cygnus olor", "coot": "Fulica atra", "great northern diver": "Gavia immer",
    "black swan": "Cygnus atratus", "Pacific black duck": "Anas superciliosa", "yellow-billed duck": "Anas undulata", "spot-billed duck": "Anas poecilorhyncha|Anas zonorhyncha",
    "whistling duck": "Dendrocygna autumnalis", "great blue heron": "Ardea herodias", "grey heron": "Ardea cinerea", "great egret": "Ardea alba|Egretta garzetta", "flamingo": "Phoenicopterus|Phoeniconaias",
    "oystercatcher": "Haematopus", "hooded crow": "Corvus cornix", "Atlantic puffin": "Fratercula arctica", "golden plover": "Pluvialis apricaria", "shag": "Gulosus aristotelis|Phalacrocorax aristotelis",
    "cormorant": "Phalacrocorax|Nannopterum|Gulosus|Microcarbo", "pigeon": "Columba livia", "magpie": "Pica", "Australian magpie": "Gymnorhina tibicen", "ptarmigan": "Lagopus muta",
    "guineafowl": "Numida meleagris", "myna": "Acridotheres tristis", "cattle egret": "Bubulcus|Ardea ibis|Ardea coromanda", "penguin": "Pygoscelis|Aptenodytes|Spheniscus",
    "elk": "Cervus canadensis|Cervus elaphus canadensis", "pronghorn": "Antilocapra", "bison": "Bison bison|Bos bison", "mule deer": "Odocoileus hemionus", "white-tailed deer": "Odocoileus virginianus",
    "reindeer": "Rangifer", "moose": "Alces", "red deer": "Cervus elaphus", "roe deer": "Capreolus", "chamois": "Rupicapra", "ibex": "Capra ibex|Capra pyrenaica|Capra nubiana|Capra sibirica",
    "bighorn sheep": "Ovis canadensis|Ovis dalli", "mountain goat": "Oreamnos", "wild goat": "Capra hircus|Capra aegagrus", "Mongolian gazelle": "Procapra", "Thomson's gazelle": "Eudorcas",
    "plains zebra": "Equus quagga|Equus burchellii", "wildebeest": "Connochaetes", "impala": "Aepyceros", "springbok": "Antidorcas", "oryx": "Oryx", "giraffe": "Giraffa", "chital": "Axis axis",
    "sambar": "Rusa unicolor", "sika deer": "Cervus nippon", "guanaco": "Lama guanicoe", "grey kangaroo": "Macropus giganteus|Macropus fuliginosus", "red kangaroo": "Osphranter rufus|Macropus rufus", "wallaby": "Notamacropus|Wallabia|Petrogale",
    "northern cardinal": "Cardinalis cardinalis", "mourning dove": "Zenaida macroura", "white-winged dove": "Zenaida asiatica", "laughing gull": "Leucophaeus atricilla", "great black-backed gull": "Larus marinus", "royal tern": "Thalasseus maximus",
    "red-winged blackbird": "Agelaius", "red-shouldered hawk": "Buteo lineatus", "Cooper's hawk": "Astur cooperii|Accipiter cooperii", "roadside hawk": "Rupornis", "kestrel": "Falco tinnunculus|Falco sparverius|Falco cenchroides|Falco naumanni",
    "blue jay": "Cyanocitta cristata", "scrub jay": "Aphelocoma", "Eurasian jay": "Garrulus glandarius", "brown jay": "Cyanocorax morio|Psilorhinus morio", "yellow-crowned night heron": "Nyctanassa violacea", "green heron": "Butorides virescens",
    "striated heron": "Butorides striata|Butorides sundevalli|Butorides atricapilla", "little blue heron": "Egretta caerulea", "tricolored heron": "Egretta tricolor", "white-faced heron": "Egretta novaehollandiae", "reef heron": "Egretta sacra", "pond heron": "Ardeola",
    "wood stork": "Mycteria americana", "limpkin": "Aramus", "hadada ibis": "Bostrychia hagedash", "anhinga": "Anhinga", "wild turkey": "Meleagris", "brushturkey": "Alectura", "masked lapwing": "Vanellus miles", "killdeer": "Charadrius vociferus",
    "sanderling": "Calidris alba", "ruddy turnstone": "Arenaria interpres", "willet": "Tringa semipalmata", "black-necked stilt": "Himantopus", "house finch": "Haemorhous", "song sparrow": "Melospiza", "white-throated sparrow": "Zonotrichia albicollis",
    "American goldfinch": "Spinus tristis", "goldfinch": "Carduelis carduelis", "great tit": "Parus major", "eastern bluebird": "Sialia sialis", "western bluebird": "Sialia mexicana", "grey catbird": "Dumetella", "northern flicker": "Colaptes auratus",
    "clay-coloured thrush": "Turdus grayi", "tropical mockingbird": "Mimus gilvus|Mimus parvulus|Mimus trifasciatus|Mimus melanotis", "saffron finch": "Sicalis flaveola", "red-crested cardinal": "Paroaria", "ruddy ground dove": "Columbina",
    "yellow-headed caracara": "Daptrius chimachima|Milvago chimachima|Milvago chimango|Daptrius chimango", "welcome swallow": "Hirundo neoxena", "alpine swift": "Tachymarptis", "Australian pelican": "Pelecanus conspicillatus", "black guillemot": "Cepphus", "wood duck": "Aix sponsa",
    "American coot": "Fulica americana", "bottlenose dolphin": "Tursiops", "common dolphin": "Delphinus", "spotted dolphin": "Stenella", "dusky dolphin": "Aethalodelphis obscurus|Lagenorhynchus|Aethalodelphis|Sagmatias", "porpoise": "Phocoena", "orca": "Orcinus",
    "brown bear": "Ursus arctos", "black bear": "Ursus americanus", "fallow deer": "Dama", "eland": "Tragelaphus oryx|Taurotragus oryx", "bontebok": "Damaliscus pygargus", "chacma baboon": "Papio", "capuchin": "Cebus", "tufted capuchin": "Sapajus",
    "coati": "Nasua", "raccoon": "Procyon lotor", "coypu": "Myocastor", "beaver": "Castor", "muskrat": "Ondatra", "capybara": "Hydrochoerus", "agouti": "Dasyprocta", "chipmunk": "Tamias|Neotamias|Eutamias", "arctic fox": "Vulpes lagopus", "grey fox": "Urocyon",
    "rock hyrax": "Procavia", "viscacha": "Lagidium",
    # the small ones
    "white wagtail": "Motacilla alba", "house sparrow": "Passer domesticus|Passer italiae|Passer hispaniolensis", "tree sparrow": "Passer montanus", "rufous-collared sparrow": "Zonotrichia capensis",
    "dark-eyed junco": "Junco hyemalis", "chaffinch": "Fringilla coelebs", "blackbird": "Turdus merula", "American robin": "Turdus migratorius", "European robin": "Erithacus rubecula",
    "black redstart": "Phoenicurus ochruros", "alpine accentor": "Prunella collaris", "wheatear": "Oenanthe oenanthe|Oenanthe lugens|Oenanthe hispanica|Oenanthe melanoleuca",
    "white-crowned wheatear": "Oenanthe leucopyga", "blue rock thrush": "Monticola solitarius", "mockingbird": "Mimus polyglottos", "Steller's jay": "Cyanocitta stelleri", "nutcracker": "Nucifraga columbiana",
    "blue tanager": "Thraupis episcopus|Thraupis sayaca", "great kiskadee": "Pitangus sulphuratus", "masked water tyrant": "Fluvicola nengeta", "bulbul": "Pycnonotus", "honeyeater": "Gavicalis virescens|Ptilotula",
    "fairywren": "Malurus cyaneus|Malurus splendens", "kookaburra": "Dacelo", "Australian white ibis": "Threskiornis molucca", "white ibis": "Eudocimus albus", "kea": "Nestor notabilis", "marabou stork": "Leptoptilos crumenifer",
    "crested caracara": "Caracara", "snowcock": "Tetraogallus", "collared dove": "Streptopelia decaocto", "laughing dove": "Spilopelia senegalensis", "spotted dove": "Spilopelia chinensis", "zebra dove": "Geopelia",
    "crested pigeon": "Ocyphaps", "large-billed crow": "Corvus macrorhynchos", "collared crow": "Corvus torquatus|Corvus pectoralis", "plush-crested jay": "Cyanocorax chrysops", "black vulture": "Coragyps atratus",
    "fulmar": "Fulmarus glacialis", "kittiwake": "Rissa tridactyla", "Egyptian goose": "Alopochen", "painted stork": "Mycteria leucocephala", "white-breasted waterhen": "Amaurornis phoenicurus",
    "grey squirrel": "Sciurus carolinensis|Sciurus griseus|Sciurus niger", "red squirrel": "Sciurus vulgaris|Tamiasciurus", "Pallas's squirrel": "Callosciurus", "ground squirrel": "Otospermophilus|Urocitellus|Callospermophilus|Xerospermophilus",
    "rabbit": "Oryctolagus cuniculus|Sylvilagus", "mountain hare": "Lepus timidus|Lepus americanus", "brown hare": "Lepus europaeus|Lepus granatensis|Lepus californicus|Lepus capensis", "alpine marmot": "Marmota marmota|Marmota himalayana",
    "yellow-bellied marmot": "Marmota flaviventris|Marmota caligata", "groundhog": "Marmota monax", "fox": "Vulpes vulpes", "jackal": "Canis aureus|Lupulella", "coyote": "Canis latrans", "street dog": "Canis familiaris", "cat": "Felis catus",
    "rhesus macaque": "Macaca mulatta|Macaca fascicularis", "Japanese macaque": "Macaca fuscata", "wild boar": "Sus scrofa",
    "cape sparrow": "Passer melanurus", "white-crowned sparrow": "Zonotrichia leucophrys", "Brewer's blackbird": "Euphagus cyanocephalus|Quiscalus", "rook": "Corvus frugilegus", "red-winged starling": "Onychognathus morio",
    "superb starling": "Lamprotornis superbus", "noisy miner": "Manorina", "brown-eared bulbul": "Hypsipetes amaurotis", "wood pigeon": "Columba palumbus", "turtle dove": "Streptopelia orientalis|Streptopelia turtur",
    "Muscovy duck": "Cairina moschata", "upland goose": "Chloephaga picta", "weka": "Gallirallus australis", "southern lapwing": "Vanellus chilensis", "ostrich": "Struthio", "moorhen": "Gallinula", "eider": "Somateria mollissima",
    "night heron": "Nycticorax", "snowy egret": "Egretta thula", "grey seal": "Halichoerus", "harbour seal": "Phoca vitulina", "sea lion": "Zalophus|Otaria|Neophoca|Phocarctos|Arctocephalus|Eumetopias"}
TWO_COATS = {"ptarmigan", "black-headed gull", "mountain hare", "laughing gull", "arctic fox"}  # in the table twice, for summer and winter
STOCK = {"sheep": .3, "cow": .4, "brown cow": .4, "spotted cow": .4, "range cattle": .3, "zebu cattle": .4}  # the share lying down by day

# herds of more than one colour: the share of each beside the coat named above. In America most of them are black
COATS = {"range cattle": ((.45, "#1d1917"), (.12, "#a9825c")), "brown cow": ((.25, "#4a392d"), (.15, "#94836f")), "zebu cattle": ((.2, "#7a5a42"), (.1, "#4a4441")), "red kangaroo": ((.35, "#8a644e"),),
         "street dog": ((.3, "#2c2622"), (.2, "#cdbb9a"), (.2, "#6b4a30")), "cat": ((.3, "#ab8257"), (.25, "#8b8a86"))}

KEPT = {"sheep": "Ovis aries", "cow": "Bos taurus", "brown cow": "Bos taurus", "spotted cow": "Bos taurus", "range cattle": "Bos taurus", "zebu cattle": "Bos taurus indicus|Bos indicus",
        "horse": "Equus caballus|Equus ferus caballus", "steppe horse": "Equus caballus|Equus ferus caballus"}  # few write stock down, so a record speaks for a kind and none says nothing
SHY = {"bear": .05, "dolphin": .03, "porpoise": .03, "orca": .03}  # what is worth writing home about is met far less often than it is written down: its least share of the most met kind
ENOUGH = dict(bird=400, beast=60)  # records of a class, past which a kind that nobody wrote down is taken not to be there


def lives(name: str, lat: float, lon: float) -> bool:
    return name not in RANGE or any(a <= lat <= b and c <= lon <= d for a, b, c, d in RANGE[name])


def recorded(name: str, records: list) -> int:
    """How often a kind of ours was written down among gbif.Kind records."""
    want = (LATIN.get(name) or KEPT[name]).split("|")
    return sum(r.count for r in records if any(r.name == q or r.name.startswith(q + " ") for q in want))


def choose(lat: float, lon: float, kind: str, month: int, sun: float, near: dict, rain: float = 0.0, seed: int = 0, records: dict | None = None) -> list[dict]:
    """The animals of a place. kind: plants.climate's word. month: the calendar's. sun: its height in degrees.
    near: the shares (0 to 1) of what lies about: sea lake river town farm wood open bare crag.
    records: what people wrote down round here at this time of year, gbif.Kind under birds and mammals. Where there are enough of
    them they outrank the ranges in the table: a kind nobody met stays out, and the ones met most come first."""
    a, reg = abs(lat), region(lat, lon)
    if a > 64 and kind in ("alpine", "boreal", "temperate"):
        kind = "arctic"
    season = (month - 1 + (6 if lat < 0 else 0)) % 12 + 1
    has = lambda need: not need or any(near.get(k, 0) > (.02 if k in ("sea", "lake", "river") else .10) for k in need.split("|"))
    rng, lots = np.random.default_rng(seed), np.random.default_rng((seed, 7))
    slots = dict(SLOTS)
    if reg == "AF" and kind in ("tropic", "steppe") and near.get("town", 0) < .2 and near.get("farm", 0) < .3:
        slots["herd"] = 3  # the plains carry more than one kind together
    if near.get("sea", 0) > .1:
        slots["flock"] = 2
    book = {plan: (records or {}).get(q) or [] for plan, q in (("bird", "birds"), ("beast", "mammals"))}
    book = {plan: rs if sum(r.count for r in rs) >= ENOUGH[plan] else [] for plan, rs in book.items()}
    most = {plan: max((r.count for r in rs), default=0) for plan, rs in book.items()}
    pool: dict[str, list] = {}
    noon = sun > 25 and 5 <= season <= 9
    lies_up = lambda s: noon and s["wild"] and s["form"] in ("deer", "elk", "mule", "roe", "moose")  # through a summer's day deer lie up in the trees
    for s in SPECIES:
        if s.get("dusk") and sun > 10 or s["slot"] == "perch" and s["night"] != (sun < 0):  # by night the rest are asleep among the leaves
            continue
        if s["form"] == "fox" and sun > 10 and near.get("town", 0) > .2:  # a town's foxes are out when its people are not
            continue
        kin = "beast" if s["slot"] == "swim" else s["plan"]  # a dolphin is drawn with the birds and written down with the beasts
        met = recorded(s["name"], book[kin]) if s["name"] in LATIN else 0
        if met < most[kin] * SHY.get(s["form"], .004):  # a stray, or one from the far side of the mountains
            met = 0
        if met and has(s["needs"]) and (within(season, s["months"]) or s["name"] not in TWO_COATS):
            r = s["rank"] ** .5 * (.3 + 1.7 * math.log1p(met) / math.log1p(max(met, *(q.count for q in book[kin])))) * (.9 + .2 * rng.random())
            if s["slot"] == "small" and near.get("town", 0) > .4 and "town" not in s["needs"] and s["form"] != "squirrel":
                continue
            if s["form"] == "grouse" and near.get("town", 0) > .25 and "town" not in s["needs"]:  # a turkey keeps out of a crowd
                continue
            if s["plan"] == "beast" and s["slot"] != "small":  # a squirrel or a cat minds no houses
                if near.get("town", 0) > .03 and s["form"] == "bear" or near.get("town", 0) > (.45 if s["slot"] == "crag" else .12):
                    continue
                r *= 1.15 - .9 * min(1, near.get("farm", 0) * 2)
                r *= .8 if lies_up(s) else 1  # what grazes in the open all day is likelier seen
            pool.setdefault(s["slot"], []).append((r, dict(s, met=met)))
            continue
        if book[kin] and s["name"] in LATIN:
            continue
        if reg not in s["where"] or kind not in s["kinds"] or not s["lat"][0] <= a <= s["lat"][1] or not within(season, s["months"]) or not has(s["needs"]):
            continue
        if not lives(s["name"], lat, lon):
            continue
        if s.get("lon") and not s["lon"][0] <= lon <= s["lon"][1]:
            continue
        if s["slot"] == "soar" and near.get("town", 0) > .5 and "town" not in s["needs"]:  # nothing for it to hunt between tall houses
            continue
        r = s["rank"] * (.8 + .4 * rng.random())
        if s["plan"] == "beast":
            built = near.get("town", 0)
            if built > (.45 if s["slot"] == "crag" else .12 if s["wild"] else .30):  # a village under a crag does not keep the goats off it
                continue
            # stock where the land is worked, wild herds where it is not
            seen = min(1, math.log1p(recorded(s["name"], (records or {}).get("mammals") or [])) / math.log1p(12)) if s["name"] in KEPT else 0
            r *= 1 + seen
            if s["name"] == "sheep" and near.get("crag", 0) > .25 and kind != "alpine":  # rough hills are left to them; high meadows are for cows
                r *= 1.3
            r *= max(seen, .35 + 1.6 * near.get("farm", 0)) if not s["wild"] else 1.15 - .9 * min(1, near.get("farm", 0) * 2)
            r *= 1.4 if s["slot"] == "crag" and near.get("crag", 0) > .25 else 1
            r *= .8 if lies_up(s) else 1
        if s["slot"] == "flock" and "sea" in s["needs"] and near.get("sea", 0) > .1:
            r *= 1.5
        pool.setdefault(s["slot"], []).append((r, s))

    night, low, wet = sun < -5, sun < 8, rain > .5
    out = []
    for slot, n in slots.items():
        got = sorted(pool.get(slot, []), key=lambda t: -t[0])
        names, forms = set(), set()
        for r, s in got:
            if len(names) >= n:
                break
            if s["name"] in names or s["form"] in forms and slot in ("flock", "ground", "small", "perch"):
                continue
            air, rest = s.get("air"), s.get("rest") or 0
            if air and (night or air == "soar" and (sun < 12 or wet) or air == "dart" and (sun < 2 or wet)):
                if rest < .2 or not s["on"]:
                    continue
                air, rest = None, 1  # it sits the dark or the rain out
            names.add(s["name"]); forms.add(s["form"])
            lo, hi = s["group"]
            count = int(rng.integers(lo, hi + 1))
            if lies_up(s):
                count = math.ceil(count * .4)  # the few that don't are what one sees
            if s["on"] == "haul" and s.get("met"):  # where people come on a seal once in a while, one lies there and no colony
                count = min(count, max(1, round(s["met"] / 5)))
            if night and s["plan"] == "bird" and slot != "perch":
                count = max(1, round(count * .4))
            if low and slot == "soar":
                count = 1
            d = dict(name=s["name"], plan=s["plan"], form=s["form"], size=s["size"], count=count, on=s["on"] or ("water" if slot == "water" else "air"), dress=_dress({k: v for k, v in s["dress"].items() if isinstance(v, str)}))
            if s.get("met"):
                d["met"] = s["met"]
            if s["plan"] == "bird":
                d["air"] = air
                d["rest"] = round(count * rest) if air else count
                # a sky has a bird or two in it, and only a sea cliff has it full of them
                aloft = min(count - d["rest"], (9 if near.get("sea", 0) > .1 else 4 if s["size"] < .45 else 2) if air == "loop" else AIRBORNE.get(air, 9))
                if air:
                    d["count"] = d["rest"] + aloft
                if s["form"] in PERCHES and s["on"] in ("grass", "paving") and not night:
                    d["perch"] = int(d["rest"] * .35 + lots.random())
                if isinstance(s["dress"].get("female"), dict):
                    d["female"] = _dress(s["dress"]["female"])
            else:
                if lies_up(s):
                    d["shade"] = True
                horns, male = s["horns"], s["male"]
                off = lambda h: h in SHED and within(season, SHED[h]) and s["form"] in ("deer", "elk", "mule", "roe", "moose", "reindeer")
                if horns and not off(horns):
                    d["horns"] = horns
                if male:
                    d["male"] = dict(size=male.get("size", 1), count=1 if count < 7 else 2, **({} if off(male["horns"]) else dict(horns=male["horns"])))
                if s["marks"]:
                    d["marks"] = dict(kind=s["marks"]["kind"], colour=[round(v, 4) for v in linear(s["marks"]["colour"])])
                if s["name"] in STOCK:  # kept beasts chew half the day away lying down, and nearly all the night
                    d["lying"] = .8 if night else .15 if wet else STOCK[s["name"]]
                if s["name"] == "sheep":
                    if 4 <= season <= 9:  # lambs of the spring run with the flock until autumn
                        lambs = round(count * .35)
                        d["count"] = count = count + lambs // 2
                        d["young"] = dict(count=lambs, size=round(.42 + .07 * (season - 4), 2))
                    if lat > 56 and -26 < lon < 32:
                        d["male"] = dict(size=1.05, count=3, horns="ewe")
                    # the old breeds of the north come in every colour of wool; elsewhere one in thirty is dark
                    north = lat > 56 and -26 < lon < 32
                    d["coats"] = [[share * (.22 if north else .035), [round(v, 4) for v in linear(c)]] for share, c in ((.35, "#54402f"), (.35, "#2b2624"), (.30, "#8d877e"))]
                if s["name"] in COATS:
                    d["coats"] = [[share, [round(v, 4) for v in linear(c)]] for share, c in COATS[s["name"]]]
            out.append(d)
    return out


def about(w) -> dict:
    """Shares of what lies round the origin, from the ground's classes, the water and the buildings."""
    k, g = w.data["classes"][0], w.grids[0]
    wet, sea = w.data.get("water_wet") or [None], w.data.get("water_sea") or [None]
    share = lambda *q: float(np.isin(k, q).mean())
    near = dict(farm=share(FIELD), wood=share(FOREST), open=share(GRASS, SCRUB, FIELD) * 1.5, sea=0.0, lake=0.0, river=0.0)
    if sea[0] is not None:
        near["sea"] = float(sea[0].mean())
    if len(sea) > 1 and sea[1] is not None:  # a cliff walk still has gulls
        m = w.grids[1]
        x, z = m.centres()
        near["sea"] = max(near["sea"], float((sea[1] & (np.hypot(x, z) < 1200)).mean() * (m.half / 1200) ** 2))
    if wet[0] is not None and wet[0].any():
        x0, z0, x1, z1 = g.cx - g.half, g.cz - g.half, g.cx + g.half, g.cz + g.half
        area = dict(river=0.0, lake=0.0)
        for q in w.data.get("water") or []:
            a, b, c, d = q["poly"].bounds
            if a < x1 and c > x0 and b < z1 and d > z0:
                area["river" if q.get("runs") else "lake"] += max(0, min(c, x1) - max(a, x0)) * max(0, min(d, z1) - max(b, z0))
        total, part = sum(area.values()) or 1, float(wet[0].mean())
        near.update({q: part * v / total for q, v in area.items()})
    foot = sum(p.area for p, _, n in w.data.get("footprints", []) if n)
    near["town"] = min(1.0, foot / (4 * g.half * g.half) * 4 + share(PAVING, ASPHALT) * .6)
    cov = (w.data.get("covers") or [None, None])[1]
    if cov is not None:
        near["bare"] = float((cov == 60).mean())
        near["farm"] = max(near["farm"], float((cov == 40).mean()))
    m = w.grids[1]
    gy, gx = np.gradient(w.ground[1], m.cell)
    near["crag"] = float((np.hypot(gx, gy) > .7).mean()) * 2 + share(ROCK) * .5
    return near


def grow(w) -> None:
    lat, lon = w.frame.lat, w.frame.lon
    cov = (w.data.get("covers") or [None, None])[1]
    share = lambda v: 0.0 if cov is None else float((cov == v).mean())
    kind = plants.climate(lat, lon, w.origin_elevation, dict(bare=share(60), scrub=share(20) + share(100), grass=share(30), town=share(50)))
    alt, _ = geo.sun(lat, lon, w.when)
    seed = int(hashlib.sha1(f"{lat:.3f},{lon:.3f}".encode()).hexdigest()[:8], 16)
    near, cold = about(w), surface.warmth(lat, w.when.month, w.origin_elevation)
    if cold < -4:  # the lake is ice, and in a hard winter the river too: nobody swims or wades there
        near["lake"] = 0.0
        near["river"] *= cold > -9
    got = choose(lat, lon, kind, w.when.month, alt, near, float((w.data.get("weather") or {}).get("precipitation") or 0), seed, w.data.get("records"))
    w.data["life"] = dict(seed=seed % 65536, species=got)
    met, usual = [s for s in got if s.get("met")], [s for s in got if not s.get("met")]
    if met:
        w.note("animals", "inferred", "GBIF", ', '.join(f"{s['name']} ({s['met']:,} records)" for s in met) + ": written down round here at this time of year. How many stand here now, and where, is made up")
    if usual:
        w.note("animals", "invented", "", f"{', '.join(s['name'] for s in usual)}: the usual kinds for this region, month and hour. Nobody saw these ones, and where they stand and fly is made up")


def pack(w) -> dict:
    """The bundle's `life` field."""
    if "life" not in w.data:
        grow(w)
    return w.data["life"]
