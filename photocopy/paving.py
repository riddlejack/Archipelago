"""Streets as they are laid: kerbs, the pavements behind them, and the paint on the road, each as the country does it.

The ground is a grid with a point every metre, too coarse for a step of twelve centimetres or a line of ten. So both go to
the viewer as lines: along every kerb a row of points with how broad the pavement is there and which way it lies, and for
the paint a list of strips."""

from __future__ import annotations

import math
from dataclasses import dataclass, replace
from types import SimpleNamespace

import numpy as np
import shapely
from shapely import ops
from scipy import spatial
from . import nd as ndimage

from . import facades as fa
from . import apron, basins, bridges, carparks, carriage, eastern, embank, garden, joins, lanes as strips, ledge, markings, necropolis, oldtowns, quarters, rampart, road_tables, squares, stairs, suburb, surface

# what a pavement is laid with; viewer/src/paving.ts keeps the order
CONCRETE, SLABS, SMALL, SETTS, TAR, BLOCKS, STONE, HERRING, COBBLES, ROWS = KINDS = range(10)  # (cobbles: stones as they were found; rows: hewn ones on a street, where SETTS are a pavement's mosaic)
LAID = {"paving_stones": BLOCKS, "sett": SETTS, "cobblestone": SETTS, "unhewn_cobblestone": COBBLES, "concrete_plates": CONCRETE, "bricks": BLOCKS, "stone": STONE}
LOOSE = {"unpaved", "gravel", "dirt", "grass", "ground", "sand", "fine_gravel", "compacted", "earth", "mud", "wood"}
WHITE, YELLOW = 0, 1  # the first two of markings.COLOURS
STEP = 1.1
DRIVES_LEFT = set("GB IE IM JE GG MT CY AU NZ JP HK MO TH MY SG ID BN TL PG IN PK BD LK NP BT MV ZA NA BW ZW ZM MZ MW TZ KE UG LS SZ MU SC JM BB TT BS GD LC VC DM KN AG AI VG VI MS KY TC BM GY SR FK SH FJ TO WS TV KI SB".split())


@dataclass
class Habit:
    """How a country lays its streets."""
    walk: tuple = ((TAR, 1), (CONCRETE, 1))  # surfaces and how often
    tint: tuple = ((.29, .28, .265),)
    kerb: tuple = (.36, .35, .33)
    kerb2: tuple | None = None  # painted in bands with this
    band: float = 0.0  # length of a band
    painted: float = 0.0  # how many streets have their kerbs painted
    wide: float = 1.0
    high: float = .12
    middle: int = WHITE
    double: bool = False  # two unbroken lines in the middle of big roads
    zebra: float = .5  # width of a bar; 0 for two lines across
    corners: bool = False  # crossings at the corners of streets whether the map has them or not
    edge: float = 0.0  # how many streets have lines along the kerb
    foot: tuple = ((STONE, 2), (SETTS, 2), (BLOCKS, 1))  # streets for walking, from wall to wall
    shared: float = 0.0  # how many narrow lanes are laid like that too
    setts: int = SETTS  # what a street of stones between kerbs is laid with
    hewn: int = SETTS  # and what the map calls setts
    sett: tuple | None = None  # their colour, where it is not a pavement's
    brick: tuple | None = None  # the colour of bricks on edge, where towns are laid with them from wall to wall
    cobble: tuple | None = None  # and that of stones out of the river or the field, with the earth that is trodden over them; None where the rock tells (FIELD)
    ramps: float = .95  # how many crossings have their kerb let down
    mat: int = 0  # what the blind are told by there (MATS), and whether a line of it runs along big pavements too
    guide: float = 0.0
    slab: tuple | None = None  # the colour of the big slabs an open place is laid with, where they are not a pavement's
    poured: bool = True  # beside a kerb of concrete the channel is concrete too; False: the tar runs up to it


# studs underfoot where a kerb is let down: none, and then the colours viewer/src/mats.ts knows
NONE, YELLOW_MAT, BUFF_MAT, WHITE_MAT, GREY_MAT, RED_MAT = range(6)
OLD_BRICK = (.215, .21, .20)  # the gray bricks of China's palaces and lanes, worn
GREY, PALE, WARM, RED = (.27, .265, .255), (.33, .32, .30), (.30, .265, .22), (.30, .15, .11)
BLACK, YOLK = (.05, .05, .05), (.62, .40, .05)
US = Habit(((CONCRETE, 1),), foot=((SLABS, 3), (BLOCKS, 1), (CONCRETE, 1)), slab=(.21, .205, .195), tint=((.33, .32, .298), (.282, .275, .257), (.306, .294, .269)), kerb=(.30, .294, .282), high=.14, wide=1.15, middle=YELLOW, double=True, zebra=.6, corners=True, mat=YELLOW_MAT)
UK = Habit(((SLABS, 3), (TAR, 1)), ((.245, .228, .198), (.195, .192, .184), (.215, .208, .195)), (.30, .29, .28), high=.11, zebra=.6, edge=.35, foot=((STONE, 3), (SMALL, 1), (BLOCKS, 1)), mat=BUFF_MAT)
SOUTH = Habit(((STONE, 2), (TAR, 2), (SMALL, 1)), ((.27, .26, .25), WARM), (.40, .39, .37), wide=.8, foot=((STONE, 3), (SETTS, 1)), shared=.45, ramps=.7, mat=WHITE_MAT)
CENTRE = Habit(((SMALL, 3), (SETTS, 1), (TAR, 1)), ((.30, .295, .28), (.27, .265, .26)), (.33, .325, .31), foot=((SETTS, 3), (STONE, 1), (SMALL, 1)), shared=.25, mat=WHITE_MAT)
EAST = Habit(((SMALL, 2), (TAR, 2), (BLOCKS, 1)), ((.29, .28, .27), GREY), (.34, .335, .32), wide=1.1, ramps=.7, mat=GREY_MAT)
SOUTH_ASIA = Habit(((BLOCKS, 3), (SMALL, 2)), ((.30, .28, .25), RED, (.29, .265, .215)), (.42, .41, .38), BLACK, .9, .7, wide=.75, high=.17, ramps=.15)
GULF = Habit(((BLOCKS, 1),), ((.40, .35, .28), (.33, .22, .17)), (.48, .47, .44), BLACK, 1.0, .75, high=.16, ramps=.7, mat=YELLOW_MAT)
AFRICA = Habit(((BLOCKS, 2), (CONCRETE, 1)), (WARM, (.30, .27, .24), RED), (.42, .41, .39), BLACK, 1.0, .45, wide=.9, high=.16, ramps=.25)
SE_ASIA = Habit(((SMALL, 2), (BLOCKS, 2), (CONCRETE, 1)), ((.31, .29, .27), RED, (.30, .28, .22)), (.42, .41, .39), BLACK, 1.0, .5, wide=.9, high=.15, ramps=.5, mat=YELLOW_MAT)
LATIN = Habit(((CONCRETE, 2), (SMALL, 2)), ((.31, .30, .28), WARM), (.38, .37, .35), YOLK, 40.0, .3, middle=YELLOW, double=True, high=.15, ramps=.6, mat=YELLOW_MAT)
JAPAN = Habit(((BLOCKS, 2), (TAR, 2)), ((.33, .31, .29), (.30, .21, .17)), (.44, .43, .42), setts=BLOCKS, wide=.85, high=.13, zebra=.45, corners=True, mat=YELLOW_MAT, guide=.5)
CHINA = Habit(((BLOCKS, 2), (SMALL, 2)), ((.32, .31, .29), (.31, .22, .18)), (.40, .39, .38), wide=1.3, middle=YELLOW, zebra=.45, corners=True, setts=BLOCKS, mat=YELLOW_MAT, guide=.7)
HABITS: dict[str, Habit] = {
    **dict.fromkeys("US CA PR".split(), US), **dict.fromkeys("GB IE IM JE GG".split(), UK), **dict.fromkeys("AU NZ".split(), replace(US, middle=WHITE, double=False, zebra=.6, tint=(PALE,))),
    **dict.fromkeys("IT VA SM".split(), replace(SOUTH, sett=(.108, .105, .102))), **dict.fromkeys("MT GR CY HR AL ME FR MC GE AM AZ TR".split(), SOUTH), "FR": replace(SOUTH, walk=((TAR, 3), (STONE, 1)), kerb=(.31, .30, .28)), "MC": replace(SOUTH, walk=((TAR, 1),)), "ES": replace(SOUTH, walk=((SMALL, 4), (STONE, 1)), tint=((.33, .32, .30), WARM), wide=1.0), "AD": SOUTH,
    "PT": replace(SOUTH, walk=((SETTS, 1),), tint=((.46, .45, .42),), kerb=(.45, .44, .42), foot=((SETTS, 1),), shared=.8, setts=ROWS, hewn=ROWS), "BR": replace(LATIN, cobble=(.215, .178, .137), setts=ROWS, hewn=ROWS, walk=((SETTS, 4), (SMALL, 2), (CONCRETE, 1)), tint=((.36, .35, .33), (.28, .27, .25), (.25, .235, .215))),
    **dict.fromkeys("DE AT CH LI LU BE NL DK CZ SI SK HU PL".split(), CENTRE), "PL": replace(CENTRE, walk=((SLABS, 2), (SMALL, 2), (SETTS, 1))), **dict.fromkeys("SE NO FI IS EE LV LT RU UA BY MD RO BG RS BA MK XK KZ KG UZ TJ TM MN".split(), EAST), **dict.fromkeys("SE NO FI IS".split(), replace(EAST, walk=((SMALL, 4), (TAR, 2), (BLOCKS, 1)))),
    # Holland has no stone: lanes, quays and shopping streets are bricks on edge, purple red (measured in photos of the streets of Delft, Leiden and Haarlem: 96,86,86, 98,77,76, 100,86,84)
    "NL": replace(CENTRE, walk=((SMALL, 3), (BLOCKS, 2)), tint=((.31, .305, .29),), setts=BLOCKS, brick=(.144, .097, .083), foot=((BLOCKS, 6), (SMALL, 1)), shared=.8),
    **dict.fromkeys("IN PK BD LK NP BT MV AF".split(), SOUTH_ASIA), "MV": replace(SOUTH_ASIA, walk=((BLOCKS, 1),), tint=((.34, .33, .31), (.33, .22, .17)), painted=.5, wide=.6, foot=((BLOCKS, 1),), shared=1.0),
    **dict.fromkeys("SA AE QA KW BH OM YE IQ IR JO SY LB EG LY TN DZ MA PS IL".split(), GULF), "IR": replace(GULF, sett=(.27, .25, .215)), "IL": replace(GULF, painted=.3, kerb2=(.10, .20, .45)),
    **dict.fromkeys("TH VN LA KH MM MY SG ID PH BN TL TW".split(), SE_ASIA), "TH": replace(SE_ASIA, kerb2=(.45, .05, .04), painted=.45), "SG": replace(SE_ASIA, painted=0, walk=((CONCRETE, 1),)), "ID": replace(SE_ASIA, walk=((BLOCKS, 4), (SMALL, 1))), "VN": replace(SE_ASIA, walk=((SMALL, 4), (BLOCKS, 1)), tint=((.27, .25, .23), (.25, .15, .12), (.25, .24, .20))), "PH": replace(SE_ASIA, walk=((CONCRETE, 2), (BLOCKS, 1)), tint=((.25, .24, .225), (.22, .21, .195))), "MY": replace(SE_ASIA, walk=((BLOCKS, 2), (SMALL, 2))), "TW": replace(SE_ASIA, painted=.2, kerb2=(.45, .05, .04), middle=YELLOW, corners=True),
    **dict.fromkeys("MX GT BZ HN SV NI CR PA CU DO HT JM CO VE EC PE BO CL AR UY PY GY SR TT BB BS LC GD VC DM AG KN AW CW".split(), LATIN),
    # (grooved cement tiles of twenty centimetres along the River Plate, squares of forty in Chile, bricks and squares in the Andes: the poured bays are Mexico's and the Caribbean's)
    **dict.fromkeys("AR UY PY".split(), replace(LATIN, walk=((SMALL, 5), (CONCRETE, 1)), tint=((.285, .27, .235), (.25, .235, .21), (.27, .22, .185)), kerb=(.30, .29, .27))), "CL": replace(LATIN, walk=((SMALL, 4), (CONCRETE, 1)), tint=((.30, .29, .27), (.29, .25, .215))),
    "CO": replace(LATIN, walk=((BLOCKS, 3), (SMALL, 2)), tint=((.235, .13, .095), (.27, .255, .235))), "EC": replace(LATIN, walk=((SMALL, 3), (BLOCKS, 2), (CONCRETE, 1))), **dict.fromkeys("JP KR".split(), JAPAN), "KR": replace(JAPAN, middle=YELLOW, walk=((BLOCKS, 9), (TAR, 1))),
    **dict.fromkeys("CN HK MO".split(), CHINA), "HK": replace(UK, walk=((SMALL, 1),), tint=((.32, .28, .26), GREY), edge=.7), "KP": CHINA,
    **dict.fromkeys("ZA NA BW".split(), replace(AFRICA, painted=.1)), "CV": replace(AFRICA, painted=.1, setts=COBBLES, foot=((COBBLES, 6), (SETTS, 1)), shared=.9, cobble=(.128, .124, .117), sett=(.128, .124, .117)),  # (broken basalt laid by hand: "João Galego street 2 (2012).jpg", "FurnaRuaPrincipal.jpg" and "Cidade Velha-Route.JPG" on Wikimedia Commons, three islands)
}
WALK = {"motorway": 0, "trunk": 2.4, "primary": 4.2, "secondary": 3.8, "tertiary": 3.4, "residential": 2.9, "unclassified": 2.6}
BIG = ("motorway", "trunk", "primary", "secondary", "tertiary")


# what a street of stones between kerbs is laid with, where a part of a country has its own
BRICK = (.128, .077, .068)  # wine red to blue grey, and dark with a century of tyres
STREET = {"US": (BLOCKS, BRICK), **dict.fromkeys(("US-NY", "US-NJ", "US-MA", "US-ME", "US-RI"), (SETTS, GREY))}


# and a part of a country that lays its own pavements: New York's concrete is darkened with lampblack in the busy streets and grey with age in the others
PART = {"US-NY": replace(US, tint=((.262, .256, .245), (.214, .211, .207), (.286, .279, .264), (.238, .234, .226)), slab=(.115, .115, .12), kerb=(.236, .233, .227), poured=False)}


# the middles of towns that keep to a stone of their own: latitude, longitude, kilometres round it
YORK = replace(UK, walk=((STONE, 6), (SLABS, 1)), tint=((.222, .207, .177), (.186, .176, .156), (.24, .224, .193)), kerb=(.27, .265, .26), foot=((STONE, 4), (SETTS, 1)))
OLD_AMERICA = replace(US, walk=((BLOCKS, 3), (CONCRETE, 1)), tint=((.155, .094, .077), (.14, .092, .08), (.17, .107, .086)), kerb=(.236, .233, .227))  # brick laid flat, and worn
BLUESTONE = replace(PART["US-NY"], walk=((STONE, 1), (CONCRETE, 1)), tint=((.172, .18, .186), (.20, .202, .203), (.238, .234, .226)))
MIDDLE = (
    (51.5115, -.1330, 2.6, YORK), (51.5140, -.0880, 1.5, YORK), (51.4960, -.1650, 2.2, YORK),  # London: sawn York stone in three widths, laid in courses across the pavement, the kerb of granite
    (51.3830, -2.3610, 1.0, replace(YORK, tint=((.215, .195, .165), (.185, .172, .152), (.235, .212, .176)))),  # Bath: Pennant stone
    (55.9530, -3.1960, 1.6, replace(YORK, tint=((.215, .208, .19), (.18, .176, .165), (.24, .225, .195)))),  # Edinburgh: Caithness flags and Hailes stone
    # brick underfoot: Philadelphia, Boston, Cambridge, Georgetown, Capitol Hill, Alexandria, Charleston, Fells Point, Portland's Old Port, Annapolis, Savannah, Santa Fe
    *((la, lo, km, OLD_AMERICA) for la, lo, km in ((39.944, -75.153, 1.7), (42.3555, -71.07, 1.1), (42.3735, -71.1175, .7), (38.9075, -77.064, 1.0), (38.886, -76.996, 1.3), (38.8048, -77.043, .9), (32.7785, -79.932, 1.1), (39.283, -76.594, .7), (43.657, -70.254, .6), (38.978, -76.491, .6), (32.076, -81.092, 1.0), (35.687, -105.938, .6))),
    (40.696, -73.995, .7, BLUESTONE), (40.677, -73.985, 1.8, BLUESTONE),  # Brooklyn Heights, Cobble Hill to Park Slope: flags of bluestone among the concrete
    (50.0614, 19.938, 1.0, replace(CENTRE, walk=((STONE, 3), (SETTS, 1)), tint=((.25, .247, .24), (.225, .222, .215)))),  # Kraków
    (-22.975, -43.195, 8, replace(HABITS["BR"], walk=((SETTS, 6), (CONCRETE, 1)))),  # Rio by the sea
    (51.7530, -1.2550, 1.2, YORK), (52.2050, .1180, 1.0, YORK), (53.9590, -1.0810, 1.0, YORK), (53.3440, -6.2620, 1.2, YORK),  # Oxford, Cambridge, York, Dublin
)

# What stones look like that lay about, by the rock of the country they were picked up in
_BROWN, _GREYISH, _PALE = (.215, .178, .137), (.20, .185, .163), (.30, .272, .23)
FIELD = {"gneiss": _BROWN, "slate": _BROWN, "turbidite": _BROWN, "sandstone": _BROWN, "limestone": _PALE, "karst": _PALE, "chalk": _PALE}
WORDS = {"sett", "cobblestone", "unhewn_cobblestone"}  # what streets of stone are called on the map (sources/laid.py)
# Towns the map is silent on, whose streets of such stones are in a photo: latitude, longitude, kilometres round it, and which on Wikimedia Commons. Half of the lanes
# are taken for the like, for a photo shows one. (No town belongs here without one; where the map says the word it needs no help. roads-net.ts has the same.)
SEEN = (
    (19.9440, -103.7590, 1.0, "Tapalpa Street.JPG"), (23.6910, -100.8860, .6, "Street Scene with Banners - Real de Catorce - San Luis Potosi - Mexico (44531754540).jpg"),
    (14.8390, -89.1560, .6, "Copán streets (1) (40008960885).jpg"), (41.2450, 32.6930, .7, "Safranbolu Street.jpg"), (40.1760, 29.1720, .4, "Cumalikizik street 2012-04-12.jpg"),
)
LANES = {"pedestrian", "residential", "living_street", "unclassified", "service", "tertiary", "secondary"}


def rough(w) -> float:
    """How much of the streets hereabouts that anybody described is laid with stones as they were found, by length, where those outdo the
    hewn ones; else 0. (viewer/src/draft/roads-net.ts reckons the same.)"""
    segs = ((getattr(w, "data", None) or {}).get("near") or {}).get("segment") or []
    much: dict[str, float] = {}
    for s in segs:
        said = [r for r in s.props.get("road_surface") or [] if r.get("value") not in (None, "unknown") and not r.get("guessed")]
        if s.props.get("class") in LANES and s.props.get("subtype") == "road":
            for r in said:
                a, b = r.get("between") or (0, 1)
                much[r["value"]] = much.get(r["value"], 0) + ((1 if b is None else b) - (a or 0)) * s.geom.length
    found = much.get("unhewn_cobblestone", 0)
    if found > max(150, much.get("sett", 0)):
        return found / sum(much.values())
    at = getattr(w, "frame", None)
    return .5 if at is not None and any(math.hypot(la - at.lat, (lo - at.lon) * math.cos(math.radians(at.lat))) * 111.2 < km for la, lo, km, _ in SEEN) else 0.


def habit(w) -> Habit:
    h, share = _habit(w), rough(w)
    of = w.fact("rock") if hasattr(w, "fact") else None
    if h.cobble is None:
        h = replace(h, cobble=FIELD.get(of.value, _GREYISH)) if of else h
    if not share:
        return h
    c = h.cobble or _GREYISH
    if share > .5:  # beside them flags out of the same hill, no kerb painted
        h = replace(h, walk=((STONE, 3), (CONCRETE, 1)), tint=(tuple(v * 1.12 for v in c), tuple(v * 1.3 for v in c)), kerb=tuple(v * 1.2 for v in c), high=.11, painted=.0)
    rest = tuple(q for q in h.foot if q[0] != COBBLES)
    return replace(h, setts=COBBLES, foot=((COBBLES, sum(n for _, n in rest) * min(share / max(1 - share, .1), 9)), *rest), shared=max(h.shared, share))


def _aged(w) -> bool:
    """Whether the middle of the place is a town's old center."""
    if "aged" not in w.data:
        w.data["aged"] = bool(quarters.old(w, "low", np.zeros((1, 2)))[0])
    return w.data["aged"]


# Italy's old towns are floored with broad flags, each region's from its own hills: gray sandstone in Tuscany, trachyte in Venice and Bologna, black lava round Vesuvius and Etna, pale limestone in Puglia, dark stone
# in Genoa. Small cubes in fans are Rome's and the north's. (FLAGS in viewer/src/draft/roads.ts)
FLAGS = {**dict.fromkeys(("it-firenze", "it-siena", "it-toscana", "it-lucca"), (.215, .208, .195)), **dict.fromkeys(("it-venezia", "it-burano", "it-bologna"), (.20, .193, .183)), "it-napoli": (.115, .113, .112), **dict.fromkeys(("it-genova", "it-liguria"), (.17, .17, .168)),
         **dict.fromkeys(("it-puglia", "it-sicilia"), (.38, .345, .285))}
LAVA = (.115, .113, .112)


def _flagged(lat: float, lon: float) -> tuple | None:
    """The colour of the flags that an old town is floored with, where that is what it is known for."""
    town_ = oldtowns.at(lat, lon)
    if town_ and town_.kit == "it-sicilia" and math.hypot(lat - 37.55, lon - 15.05) < .45:
        return LAVA  # (Catania and Taormina under Etna)
    return FLAGS.get(town_.kit) if town_ else None


def _bedded(w, at) -> tuple | None:
    """An old town that stands on pale limestone is paved with it, and France has laid it anew in most of its own since the 1990s: warm and pale, and all but white where the sea wind and a million soles
    polish it. (`bedded` in viewer/src/draft/roads.ts)"""
    cc, of = w.place.get("cc") or "", w.fact("rock") if hasattr(w, "fact") else None
    if cc in ("HR", "ME", "MT"):
        return .43, .405, .36
    if cc == "FR" and at.lon < -1 and at.lat > 46.8:
        return .235, .222, .20  # (Brittany and the Cotentin have no limestone: granite)
    if cc == "FR" or cc in ("IT", "ES", "GR", "CY", "PT", "IL", "PS") and of and of.value in ("limestone", "karst", "chalk"):
        return .36, .322, .262
    return None


def _habit(w) -> Habit:
    at = getattr(w, "frame", None)
    for la, lo, km, h in MIDDLE if at is not None else ():
        if math.hypot(la - at.lat, (lo - at.lon) * math.cos(math.radians(at.lat))) * 111.2 < km:
            return h
    if w.place.get("rc") == "US-NY" and strips.year(w) < road_tables.GRIMY:
        return replace(PART["US-NY"], tint=tuple(tuple(v * .58 for v in c) for c in PART["US-NY"].tint), kerb=tuple(v * .7 for v in PART["US-NY"].kerb))
    h = PART.get(w.place.get("rc") or "") or HABITS.get(w.place.get("cc") or "", AFRICA)
    if necropolis.dug(w):  # among Egypt's tombs visitors walk on the same limestone, from the same hills
        h = replace(h, slab=(.40, .335, .235), tint=((.38, .315, .22), (.42, .35, .25)))
    if h.brick and at is not None and hasattr(w, "data") and _aged(w):
        h = replace(h, foot=((BLOCKS, 1),), shared=1.0)
    if at is not None and (flags := _flagged(at.lat, at.lon)):
        return replace(h, tint=(flags,), foot=((STONE, 1),), hewn=STONE, setts=STONE)
    if at is not None and h.brick is None and oldtowns.old(at.lat, at.lon) and (own := _bedded(w, at)):
        h = replace(h, tint=(own,))
    if embank.village(w):  # sawn slabs are for cities: a village has setts or blocks under its feet, and tar beside its road
        h = replace(h, foot=tuple(q for q in h.foot if q[0] in (SETTS, BLOCKS, COBBLES)) or h.foot, walk=tuple(q for q in h.walk if q[0] not in (SLABS, STONE)) or h.walk)
    return h


# what each is made of out of the library (library/make/paving.py), and where that is something of the country's own
SKIN = {CONCRETE: "pave-concrete", SLABS: "pave-slabs", SMALL: "pave-small", SETTS: "pave-setts", TAR: "pave-asphalt-fine", BLOCKS: "pave-brick", STONE: "pave-flagstone", HERRING: "pave-klinker", COBBLES: "pave-cobbles", ROWS: "pave-setts"}
OWN = {**{c: {SETTS: "pave-calcada"} for c in ("PT", "BR", "MO")}, **{c: {SETTS: "pave-setts-fan"} for c in ("DE", "AT", "CZ", "CH", "IT", "VA")}, **dict.fromkeys(("ES", "AR", "UY", "PY"), {SMALL: "pave-panot"}), "CO": {BLOCKS: "pave-brick"}, "NL": {BLOCKS: "pave-klinker"}, **{c: {BLOCKS: "pave-brick", HERRING: "pave-brick-herringbone"} for c in ("US", "CA", "GB", "IE", "BE", "DE", "DK", "FR", "AU", "NZ")}}


MAPPED = {**LAID, "brick": BLOCKS, "herringbone": HERRING, **dict.fromkeys(("marble", "granite", "tiles"), STONE), **dict.fromkeys(("concrete", "concrete:plates"), CONCRETE), "pebblestone": SETTS, "cobblestone:flattened": SETTS}


def laid_in(w) -> list[str | None]:
    """For each kind of pavement, the library's material it is drawn in; None for those not met here."""
    cc, met = w.place.get("cc") or "", {r[2] for r in w.data.get("kerb_runs") or []} | {q[0] for b in w.data.get("bridges") or [] if (q := on_deck(w, b))} | (set(np.unique(w.data["squares"][0][:, 5]).astype(int)) if w.data.get("squares") else set()) | ({CONCRETE} if any(q[1] == carriage.CONCRETE for q in (w.data.get("carriage") or (0, 0, ()))[2]) else set())
    own = {BLOCKS: "pave-block-concrete"} | OWN.get(cc, {})
    if cc == "VA" or w.place.get("rc") == "IT-62":
        own[SETTS] = "pave-sampietrini"
    if cc == "ES" and "arcelona" in (w.place.get("locality") or ""):
        own[SMALL] = "pave-panot-flor"
    return [own.get(k, SKIN[k]) if k in met else None for k in KINDS]


def said_to_be(said: str, h: Habit) -> int:
    """What a street or a square is laid with that the map calls `said`."""
    kind = MAPPED[said]
    if h.setts == COBBLES and said in ("cobblestone", "pebblestone", "paving_stones"):  # where nobody hewed any, cobbles are cobbles, and what is flat is flags
        return STONE if said == "paving_stones" else COBBLES
    return h.hewn if kind == SETTS else kind


def _hue(h: Habit, laid: int) -> tuple | None:
    """The colour of small stones, where they have their own."""
    return (h.cobble or _GREYISH) if laid == COBBLES else (h.sett or GREY) if laid == ROWS else h.sett if laid == SETTS else h.brick if laid == BLOCKS else None


def on_deck(w, b) -> tuple | None:
    """What a bridge's carriageway is laid with where that is stones, and of what colour: a street of setts does not turn to tar over the river."""
    if b.road is None or b.rail or b.more.get("aloft") or b.more.get("floor") or b.more.get("prom") or b.kind in ("boardwalk", "timber", "rope", "covered") or b.length < 3:
        return None
    said, h = b.more.get("laid") or b.tags.get("surface"), habit(w)
    if said not in LAID or said == "concrete_plates":
        return None
    kind = said_to_be(said, h)
    return kind, BRICK if said == "bricks" else _hue(h, kind) or (GREY if kind in (SETTS, ROWS) else town(w, h))


def decked(w, first: int) -> tuple[np.ndarray, list]:
    """The same as rows of points and runs, as `joints` leaves those of a street of stones; but how high it lies is told from the world's zero and not from the ground, which is the river's bed there.
    `first`: how many points come before."""
    P, runs, h = [], [], habit(w)
    for b in w.data.get("bridges") or []:
        if (laid := on_deck(w, b)) is None:
            continue
        n = max(5, round(b.length / .8) + 1)
        s = np.linspace(0, b.length, n)
        wide = np.broadcast_to(np.asarray(b.wide(s), float), n)
        lo, hi = np.maximum(b.road[0], -wide + .2), np.minimum(b.road[1], wide - .2)
        if (hi - lo).min() < 1:
            continue
        a, z = b.at(s, lo), b.at(s, hi)
        out = (z - a) / np.hypot(*(z - a).T)[:, None]
        along = np.gradient(b.at(s), axis=0)
        skew = (out * along).sum(1) / np.maximum(np.hypot(*along.T), 1e-6)
        P.append(np.column_stack([a, out, np.hypot(*(z - a).T), b.deck(s) + .016, s, np.ones(n), np.full(n, ACROSS), skew, np.zeros(n), np.zeros(n)]))
        runs.append([first, n, laid[0], *laid[1], *h.kerb, *h.kerb, 0.0, round(float(abs(b.c[0, 0]) * .37 % 1), 3), 0, 1])
        first += n
    return (np.concatenate(P).astype(np.float32) if P else np.zeros((0, 12), np.float32)), runs


def landings(w, laid: list, far: float = 3.4) -> list:
    """The few steps between the last stones of a bridge and the first of the street: the one ends at its deck, the other begins with a whole piece of its kerb, and between
    the two the bare ground came through, a pale strip from wall to wall (Ghent). (outline, laid with)"""
    out, taken = [], shapely.STRtree(laid) if laid else None
    for b in w.data.get("bridges") or []:
        if b.outline is None or (how := on_deck(w, b)) is None:
            continue
        for k, i in ((0, 1), (-1, -2)):
            way = np.asarray(b.c[k], float) - np.asarray(b.c[i], float)
            way = way / max(float(np.hypot(*way)), 1e-6)
            side, wide = np.array([-way[1], way[0]]), float(b.half[k]) + .3
            p = np.asarray(b.c[k], float)
            g = shapely.Polygon([p - side * wide - way * 1.5, p + side * wide - way * 1.5, p + side * wide + way * far, p - side * wide + way * far]).difference(b.outline)
            if taken is not None and not g.is_empty:
                g = g.difference(shapely.union_all([laid[j] for j in taken.query(g)]))
            out += [(q, how[0]) for q in getattr(g, "geoms", [g]) if q.geom_type == "Polygon" and q.area > .5 and q.buffer(-.1).area > .1]
    return out


def _pick(options, u):
    total = sum(n for _, n in options)
    for v, n in options:
        u -= n / total
        if u < 0:
            return v
    return options[-1][0]


class Plan:
    """The near ring's roads: which have kerbs, where they meet, and the ground they cover."""

    def __init__(self, w):
        g = w.grids[0]
        self.box = shapely.box(g.cx - g.half + 6, g.cz - g.half + 6, g.cx + g.half - 6, g.cz + g.half - 6)
        near = w.data["near"]
        roads = [s for s in near.get("segment", []) if s.props.get("subtype") == "road" and s.props.get("class") in surface.CARRIAGE and s.geom.geom_type == "LineString" and s.geom.length > 1]
        self.up = [s for s in roads if surface.raised(s)]
        self.roads = [s for s in roads if not surface.raised(s)]
        self.main = [s for s in self.roads if s.props["class"] not in ("service", "living_street", "unknown")]
        said = lambda s: {r.get("value") for r in s.props.get("road_surface") or []} & set(surface.SURFACE) - WORDS
        self.kerbed = [s for s in self.main if not s.props.get("country") and surface.width_of(s) >= 4.6 and WALK.get(s.props["class"], 0) and not said(s) - {"paved", "paving_stones"}]
        self.paths = [s for s in near.get("segment", []) if s.props.get("class") in ("footway", "steps", "path", "cycleway") and s.geom.geom_type == "LineString" and not surface.raised(s)]
        self.houses = [q for f in near.get("building", []) if not f.props.get("is_underground") for q in getattr(f.geom, "geoms", [f.geom]) if q.geom_type == "Polygon" and q.area > 12]
        ends: dict[tuple, list] = {}
        for s in self.main:
            for q in (s.geom.coords[0], s.geom.coords[-1]):
                a, b = round(q[0]), round(q[1])  # one place may round two ways
                k = next((k for k in ((a + i, b + j) for i in (0, -1, 1) for j in (0, -1, 1)) if k in ends), (a, b))
                ends.setdefault(k, []).append(s)
        self.knots = {k: v for k, v in ends.items() if len(v) >= 3}
        self.crossings = [f for f in near.get("infrastructure", []) if f.props.get("class") == "crossing" and f.geom.geom_type == "Point"]


def _seed(s) -> float:
    c = s.geom.coords[0]
    n = s.name or f"{c[0]:.0f}{c[1]:.0f}"
    return (sum(ord(ch) * (i * 7 + 3) for i, ch in enumerate(n)) * 0.61803398875) % 1


BORDER = 1.6  # how broad a place's own edge along a kerb is
RETURN = 3.2  # metres that the wall of a bed goes on round the corner of a drive
SUNK = .12  # how far under the road's edge a kerb that ends is let into the ground: no end of one is to be seen
LOW = .2  # the coping that holds a bed, hardly higher than the kerb it goes on from
BAND = .45  # metres of concrete that a brick street ends in
ACROSS = 9.0  # instead of an angle: the courses run square to the way


def beds(plan: Plan, mapped: list = ()) -> list:
    """What lies between the bends of a street that winds is nobody's pavement: it is planted, behind a low wall. Where the map has a garden there
    (`mapped`), it reaches as far as the map says, up to the houses' own pavement."""
    winds = [s for s in plan.kerbed if s.geom.length > 40 and surface.width_of(s) < 8 and _turned(s.geom) > .08]
    if not winds:
        return []
    held = shapely.union_all([s.geom.buffer(30).buffer(-27.5) for s in winds]).difference(plan.asphalt)
    way = shapely.union_all([s.geom for s in winds])
    if own := [q for q in mapped if q.distance(way) < 6]:
        held = held.union(shapely.union_all(own)).buffer(.7).buffer(-.7).difference(plan.asphalt)
    others = [q.geom.buffer(1.1) for q in plan.paths] + [q.buffer(.5) for q in plan.houses]
    if others:
        held = held.difference(shapely.union_all(others))
    return [q for q in getattr(held.buffer(-.4).buffer(.4), "geoms", [held]) if q.geom_type == "Polygon" and q.area > 6]


def planted(w) -> list:
    """The flower beds the map has, and small gardens behind a hedge."""
    return garden.hedged(w) + [q for f in w.data["near"].get("land_use", []) if f.props.get("class") in ("flowerbed", "shrub") for q in getattr(f.geom, "geoms", [f.geom]) if q.geom_type == "Polygon"]


def _turned(line) -> float:
    """How much a way turns, in radians for each metre of it."""
    d = np.diff(shapely.get_coordinates(line)[:, :2], axis=0)
    return float(np.abs(np.diff(np.unwrap(np.arctan2(d[:, 1], d[:, 0])))).sum() / max(line.length, 1))


def ledges(w) -> list:
    """The walls that hold up a bank or a yard (embank.py): paving ends at them, or it would climb up their face as one bent sheet."""
    return [shapely.LineString(q[0]).buffer(.4, cap_style="flat") for q in w.data.get("embanked") or [] if len(q[0]) > 1] + list(w.data.get("hems") or [])


def tapers(roads: list):
    """Where a street goes on broader or narrower than it was, its kerbs draw together over a few metres. The map changes the number at a point, and there both of them jumped sideways by a metre or two."""
    ends, out = {}, []
    for s in roads:
        if s.geom.geom_type == "LineString" and s.geom.length > 6:
            c = shapely.get_coordinates(s.geom)[:, :2]
            for p, q in ((c[0], s.geom.interpolate(4)), (c[-1], s.geom.interpolate(-4))):
                v = np.array([q.x, q.y]) - p
                ends.setdefault(tuple(np.round(p, 1)), []).append((s, p, v / max(np.hypot(*v), 1e-6), surface.width_of(s) / 2))
    for two in ends.values():
        if len(two) != 2 or two[0][0] is two[1][0]:  # (at a crossing the corners see to it)
            continue
        (s, p, v, half), (_, _, u, wide) = sorted(two, key=lambda q: q[3])
        if v @ u > -.9 or wide - half < .3:
            continue
        long, n = min(3 + 5 * (wide - half), .7 * s.geom.length), np.array([-v[1], v[0]])
        out.append(shapely.Polygon([p - v * .1 + n * wide, p + v * long + n * half, p + v * long - n * half, p - v * .1 - n * wide]))
    return shapely.union_all(out) if out else None


def kerbs(w, plan: Plan) -> tuple[np.ndarray, list]:
    """(points, runs). A point: x, z, the way out over the pavement, how broad it is, how high, metres along, 1 where a
    wall ends it, and what `joints` adds: which way the slabs lie there, how far off their first joint is, and how high it is behind a kerb
    let down. A run: first point, how many, surface, its tint, the kerb's two colours and the length of a band."""
    empty = np.zeros((0, 8), np.float32), []
    asphalt, neck = suburb.edge(plan.roads, w.data.get("bulbs") or [])
    plan.asphalt = asphalt
    if plan.knots:  # a corner is rounded for cars to turn
        round_ = rounded(asphalt, [(k, _mouth(v)) for k, v in plan.knots.items()])
        asphalt = asphalt.union(round_).buffer(.05)
        w.data["corners"] = round_
    if neck is not None:
        w.data["corners"] = shapely.union_all([*w.data["bulbs"], neck, *([w.data["corners"]] if plan.knots else [])])
    if (eased := tapers(plan.roads)) is not None:
        asphalt = plan.asphalt = asphalt.union(eased)
        w.data["corners"] = shapely.union_all([eased, *([w.data["corners"]] if w.data.get("corners") is not None else [])])
    foot = shapely.union_all(w.data.get("hems") or [])
    if foot.intersects(asphalt):  # a street over a quay ends at the wall (things.py)
        asphalt = shapely.union_all([q for q in getattr(asphalt.difference(foot), "geoms", [asphalt.difference(foot)]) if q.geom_type == "Polygon" and q.area > 12])
    if (past := _past_walls(w, plan, asphalt)) is not None:
        asphalt = shapely.union_all([q for q in shapely.get_parts(asphalt.difference(past)) if q.geom_type == "Polygon" and q.area > 12])
    asphalt = plan.asphalt = w.data["tar"] = _eased(asphalt.simplify(.012))
    if not plan.kerbed:
        return empty
    h = habit(w)
    c = [np.asarray(r.coords)[:, :2] for q in getattr(asphalt, "geoms", [asphalt]) for r in (q.exterior, *q.interiors)]
    sides = shapely.linestrings(np.concatenate([np.stack([r[:-1], r[1:]], 1) for r in c]))
    edges = shapely.STRtree(sides)
    shapely.prepare(plan.box)
    lifted = shapely.union_all([s.geom.buffer(surface.width_of(s) / 2 + 1.5) for s in plan.up]) if plan.up else shapely.Polygon()
    shapely.prepare(lifted)
    own = shapely.STRtree([s.geom for s in plan.roads])
    ok = {id(s) for s in plan.kerbed}
    grass = np.array([s.props.get("lawn") is not None for s in plan.roads])
    houses = shapely.STRtree(plan.houses) if plan.houses else None
    fronts, banks = (np.asarray(q, object) for q in (plan.houses, ledges(w)))
    held_up = shapely.STRtree(banks) if len(banks) else None
    held = beds(plan, garden.outlines(w))
    w.data.setdefault("laid", []).extend((q, surface.SCRUB) for q in held)
    w.data["walled"] = held  # (`garden` plants them)
    w.data["beds"] = held + planted(w)  # no slab is laid there, nor by `squares`
    held, soil = shapely.union_all(held) if held else None, shapely.union_all(w.data["beds"]) if w.data["beds"] else None
    P, runs = [], []
    count = 0
    for poly in getattr(asphalt, "geoms", [asphalt]):
        if poly.geom_type != "Polygon":
            continue
        poly = shapely.geometry.polygon.orient(poly)
        for ring in (poly.exterior, *poly.interiors):
            if ring.length < 14:
                continue
            s = _bent(ring)
            n = len(s)
            at = _spots(ring, s)
            t = np.roll(at, -1, 0) - np.roll(at, 1, 0)
            t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
            out = np.stack([t[:, 1], -t[:, 0]], 1)
            pts = shapely.points(at)
            i = own.nearest(pts)
            good = np.array([id(plan.roads[k]) in ok for k in i]) & shapely.contains_xy(plan.box, *at.T) & ~shapely.contains_xy(lifted, *at.T)
            if not foot.is_empty:
                good &= shapely.distance(foot, pts) > .3
            if houses is not None:  # open ground between towns has none; a tower's middle may be far off, but not its walls
                near = np.bincount(houses.query(pts, predicate="dwithin", distance=45)[0], minlength=n)
                if embank.village(w):  # nor has the highway past a village, unless they stand right by it
                    broad = np.array([plan.roads[k].props["class"] in BIG for k in i])
                    near = np.where(broad, np.bincount(houses.query(pts, predicate="dwithin", distance=22)[0], minlength=n), near)
                good &= near >= 2
            if held is not None and good.any() and not good.all():  # a bed's wall turns the corner with it, up the side of a drive, and comes down there
                back = np.minimum(np.abs(s[:, None] - s[good][None]), ring.length - np.abs(s[:, None] - s[good][None])).min(1)
                turn = ~good & (back < RETURN) & shapely.contains_xy(plan.box, *at.T) & ~shapely.contains_xy(lifted, *at.T) & shapely.dwithin(held, shapely.points(at + out * .6), .1)
                good |= turn
            if good.sum() < 4:
                continue
            most = np.array([WALK.get(plan.roads[k].props["class"], 2.6) for k in i]) * h.wide
            reach = most * 1.5 + 2.5  # paved to the wall, where one stands not much farther back
            rays = shapely.linestrings(np.stack([at + out * .35, at + out * reach[:, None]], 1))
            wide, wall = most.copy(), np.zeros(n)
            a, b = edges.query(rays, predicate="intersects")
            hit = np.full(n, np.inf)
            np.minimum.at(hit, a, shapely.distance(pts[a], shapely.intersection(rays[a], sides[b])))
            wide = np.minimum(wide, hit / 2 + .02)
            if houses is not None:
                a, b = houses.query(rays, predicate="intersects")
                d = np.full(n, np.inf)
                np.fmin.at(d, a, shapely.distance(pts[a], shapely.intersection(rays[a], fronts[b])))
                wall = (d < np.where(np.isfinite(hit), wide, reach)).astype(float)
                wide = np.where(wall > 0, d + .12, wide)
            if held_up is not None:  # it is no broader for a wall that holds up a yard, but ends there
                a, b = held_up.query(rays, predicate="intersects")
                d = np.full(n, np.inf)
                np.fmin.at(d, a, shapely.distance(pts[a], shapely.intersection(rays[a], banks[b])))
                wall[d + .12 < wide] = 1
                wide = np.minimum(wide, d + .12)
            if n > 5:  # no slivers up the gaps between houses
                wide = np.minimum(wide, ndimage.grey_opening(wide, 5, mode="nearest") + .15)
            # round a corner with more pavement than radius the slabs' rows would cross each other: each ends where it meets the next
            room = np.full(n, np.inf)
            for j in (1, 2, 3):
                run_, bend = np.roll(at, -j, 0) - at, np.roll(out, -j, 0) - out
                shut = -(run_ * bend).sum(1)
                room = np.minimum(room, np.where(shut > 1e-3, (run_ * run_).sum(1) / np.maximum(shut, 1e-3), np.inf))
                room = np.minimum(room, np.roll(room, j))
            over = wide > np.maximum(room, .9) + .12
            wide[over], wall[over] = np.maximum(room[over], .9), 0
            walled = np.zeros(n, bool) if held is None else good & shapely.dwithin(held, shapely.points(at + out * .6), .1)
            if soil is not None:
                d = np.full(n, np.inf)
                near = np.flatnonzero(shapely.dwithin(soil, pts, reach.max()) & np.isfinite(wide))
                d[near] = shapely.distance(pts[near], shapely.intersection(rays[near], soil))
                walled |= good & (d < .45) & (held is not None)
                if walled.any() and not walled.all():  # the wall closes round the sharp end of a bed, where there is no room for one between its sides
                    turn = -int(np.argmax(walled))
                    on = np.roll(walled, turn)
                    at_ = np.unwrap(np.roll(s, turn), period=ring.length)
                    gap, count_ = ndimage.label(~on)
                    for k_ in range(1, count_ + 1):
                        g = np.flatnonzero(gap == k_)
                        if at_[min(g[-1] + 1, n - 1)] - at_[g[0] - 1] < 7 and np.roll(good, turn)[g].all():
                            on[g] = True
                    walled = np.roll(on, -turn)
                wide = np.fmin(wide, np.maximum(d, .5))
                wall[d < wide + .1] = 0
            lawn = good & grass[i] & ~walled  # the kerb alone, and what is mown begins behind it
            good &= (wide > .45) | walled | lawn
            if walled.any() and not good.all():  # the coping runs on past a gap of a step or two, where the bed does
                turn = -int(np.argmax(walled))
                on, own_ = np.roll(good, turn), np.roll(walled, turn)
                at_ = np.unwrap(np.roll(s, turn), period=ring.length)
                gap, count_ = ndimage.label(~on)
                for k_ in range(1, count_ + 1):
                    g = np.flatnonzero(gap == k_)
                    if g[-1] + 1 < n and own_[g[0] - 1] and own_[g[-1] + 1] and at_[g[-1] + 1] - at_[g[0] - 1] < 3.5:
                        on[g] = own_[g] = True
                good, walled = np.roll(on, -turn), np.roll(own_, -turn)
            wide[walled], wall[walled] = .3, 0
            wide[lawn], wall[lawn] = .2, suburb.KERB
            high = np.where(walled, LOW, h.high)
            if (plain := good & ~walled).any() and walled.any():  # and the kerb comes up to it over some metres
                high = np.where(walled, h.high + (LOW - h.high) * np.clip(spatial.cKDTree(at[plain]).query(at)[0] / 5, 0, 1), high)
            if good.all():
                cut = [(0, n + 1)]
            else:
                j = int(np.argmin(good))
                g = np.roll(good, -j)
                e = np.flatnonzero(np.diff(np.concatenate([[0], g.astype(int), [0]])))
                cut = [(a + j, b + j) for a, b in zip(e[::2], e[1::2]) if b - a >= 4]
            for a, b in cut:
                q = np.arange(a, b) % n
                along = np.unwrap(s[q], period=ring.length)
                along -= along[0]
                hi = high[q]
                if not good.all():  # it runs out into the ground at its ends
                    f = np.clip(np.minimum(along, along[-1] - along) / 2, 0, 1)
                    hi = hi * f - SUNK * (1 - f)
                P.append(np.column_stack([at[q], out[q], wide[q], hi, along, wall[q]]))
                road = plan.roads[int(np.bincount(i[q]).argmax())]
                u = _seed(road)
                painted = h.kerb2 is not None and (u * 7.3) % 1 < h.painted
                runs.append([count, b - a, (kind := _pick(h.walk, (u * 3.7) % 1)), *(h.brick if kind == BLOCKS and h.brick else h.tint[int(u * 97) % len(h.tint)]), *h.kerb, *(h.kerb2 if painted else h.kerb), h.band if painted else 0, round(u, 3), int(not h.poured)])
                count += b - a
    return (np.concatenate(P).astype(np.float32), runs) if P else empty


def _mouth(ways: list) -> float:
    """How far from where streets meet their corners are round."""
    a, b = sorted((surface.width_of(s) / 2 for s in ways), reverse=True)[:2]
    return math.hypot(a + 4.7, b) + 2


def rounded(area, mouths: list, turn: float = 4.5, more: float = 6.0):
    """The corners between streets, filled as cars turn there: `mouths` says where streets meet, and how far from there. A corner is filled whole or not at all: where
    the circle about the meeting place ended halfway along it, as beside the hairpins of Lombard Street, its kerb had a notch a foot deep."""
    round_ = area.buffer(turn).buffer(-turn)
    near = shapely.union_all([shapely.Point(k).buffer(r) for k, r in mouths])
    fill = [q for q in shapely.get_parts(round_.difference(area)) if q.geom_type == "Polygon" and q.area > .02 and q.intersects(near)]
    far = shapely.union_all([shapely.Point(k).buffer(r + more) for k, r in mouths])
    whole = [q for q in fill if far.covers(q)]
    return shapely.union_all([round_.intersection(near), *(q.buffer(.02) for q in whole)])


def _past_walls(w, plan, asphalt):
    """What of the tar lies beyond the wall that holds its street. A map draws a street by its middle and gives it a round breadth, and where that is a few
    feet too much beside a quay, a strip of it with its kerb lay in the river. A street that runs down there, or goes over the wall, keeps its own."""
    walls = [shapely.LineString(q[0]) for q in w.data.get("embanked") or [] if len(q[0]) > 1 and np.median(np.asarray(q[1]) - np.asarray(q[2])) > .8]
    if not walls or not plan.roads:
        return None
    walls = shapely.segmentize(walls, 2.0)
    c = [shapely.get_coordinates(q) for q in walls]
    a, b = np.concatenate([q[:-1] for q in c]), np.concatenate([q[1:] for q in c])
    own = [s.geom.buffer(surface.width_of(s) / 2) for s in plan.roads]
    lines, tree, past = np.array([s.geom for s in plan.roads], object), shapely.STRtree(own), []
    for k, on in zip(*tree.query(shapely.linestrings(np.stack([a, b], 1)), predicate="intersects")):
        away = [q - shapely.get_coordinates(lines[on].interpolate(lines[on].project(shapely.Point(q))))[0] for q in (a[k], b[k])]
        far = [float(np.hypot(*q)) for q in away]
        if min(far) > 1:  # nearer than that the street goes over the wall, or through it
            past.append((shapely.Polygon([a[k], b[k], b[k] + away[1] / far[1] * 9, a[k] + away[0] / far[0] * 9]).buffer(.01).intersection(own[on]), on))
    if not past:
        return None
    for on in {on for _, on in past}:
        own[on] = own[on].difference(shapely.union_all([q for q, k in past if k == on]))
    past = shapely.union_all([q for q, _ in past])
    return past.difference(shapely.union_all([own[k] for k in tree.query(past)]))


def _eased(area):
    """The edge of the roads without the corners a map's drawing leaves in a bend: stones there are cut to the curve. What is a corner in truth, by a drive, stays one."""
    def ring(r_):
        c = np.asarray(r_.coords)[:-1, :2]
        for _ in range(3):
            to, by = np.roll(c, -1, 0) - c, c - np.roll(c, 1, 0)
            turn = np.degrees(np.abs(np.arctan2(by[:, 0] * to[:, 1] - by[:, 1] * to[:, 0], (by * to).sum(1))))
            some = (turn > 2.5) & (turn < 33)
            if not some.any():
                break
            a, b = np.maximum(np.hypot(*by.T), 1e-9), np.maximum(np.hypot(*to.T), 1e-9)
            at = np.stack([np.where(some[:, None], c - by * np.minimum(.27, .8 / a)[:, None], c), c + to * np.minimum(.27, .8 / b)[:, None]], 1)
            c = at.reshape(-1, 2)[np.stack([np.ones(len(c), bool), some], 1).ravel()]
        return c
    parts = [shapely.Polygon(ring(q.exterior), [ring(h) for h in q.interiors]) for q in getattr(area, "geoms", [area]) if q.geom_type == "Polygon" and not q.is_empty]
    if not parts:  # (a gorge, a wild shore: no road at all, and shapely makes nothing of nothing)
        return area
    return shapely.make_valid(shapely.multipolygons(parts).simplify(.002))


def _spots(ring, s: np.ndarray) -> np.ndarray:
    """The points `s` metres along a line, in one walk along it. (Shapely starts from the first corner for every one of them: a minute for an old town's kerbs.)"""
    c = shapely.get_coordinates(ring)
    far = np.r_[0, np.hypot(*np.diff(c, axis=0).T).cumsum()]
    return np.stack([np.interp(s, far, c[:, 0]), np.interp(s, far, c[:, 1])], 1)


def _bent(ring) -> np.ndarray:
    """How far along a ring its points are: a step apart where it runs straight, three or six to a step round a corner, that no kerb is seen
    to be made of pieces."""
    n = max(8, round(ring.length / STEP)) * 6
    s = np.arange(n) * ring.length / n
    at = _spots(ring, s)
    way = np.unwrap(np.arctan2(*(np.roll(at, -1, 0) - at).T))
    turn = np.abs(np.roll(way, -4) - np.roll(way, 4))
    turn = np.minimum(turn, np.abs(2 * np.pi - turn))
    turn, k = ndimage.maximum_filter1d(turn, 9, mode="wrap"), np.arange(n)
    return s[(k % 6 == 0) | (turn > .1) & (k % 2 == 0) | (turn > .3)]


def _straights(at: np.ndarray, way: np.ndarray, lean: float = .24, least: float = 5.0) -> np.ndarray:
    """A number for each point of a line: which of its straight pieces it belongs to. A bend goes half to the piece before and half to the
    one after, for a slab is square and nobody lays one round a corner."""
    n, own, first, k = len(at), np.zeros(len(at), int), 0, 0
    turn = lambda a, b: abs(math.remainder(a - b, 2 * math.pi))
    mean = way[0]
    for i in range(1, n):
        if turn(way[i], mean) > lean:
            k, first, mean = k + 1, i, way[i]
        else:
            mean += math.remainder(way[i] - mean, 2 * math.pi) / (i - first + 1)
        own[i] = k
    long = np.array([np.hypot(*(at[own == j][-1] - at[own == j][0])) for j in range(k + 1)])
    good = np.flatnonzero(long >= min(least, long.max()))
    if least < 8:  # what is short between two streets that meet is their corner: the one's slabs run on into it until they meet the other's
        lies = [way[own == j].mean() for j in range(k + 1)]
        good = np.array([j for i, j in enumerate(good) if not (0 < i < len(good) - 1 and long[j] < 8 <= min(long[good[i - 1]], long[good[i + 1]]) and turn(lies[good[i - 1]], lies[good[i + 1]]) > .8)])
    ends = [(np.flatnonzero(own == j)[0], np.flatnonzero(own == j)[-1]) for j in good]
    out = np.empty(n, int)
    for i in range(n):  # what is no piece itself goes to the nearer of its neighbours
        out[i] = min(range(len(good)), key=lambda j: max(ends[j][0] - i, i - ends[j][1], 0))
    return out


CARTS = {"BE", "LU", "DE", "AT", "CH", "LI", "CZ", "PL", "SK", "HU", "SI", "DK", "SE", "EE", "LV", "LT"}  # who laid a lane of setts down the middle of a street of slabs


def gutters(w) -> int:
    """Where the rain runs off an old town's lanes that have no kerbs: a line of flat stones down the middle, or in a broad one two of them a few steps from the houses, with a walk of flat
    slabs behind each; and what it falls into, a grate every ten to fifteen metres (w.data["drains"]). They keep straight, and stop where another street comes in. Laid last, for
    nothing else has to step over them. (viewer/src/draft/roads-kerbs.ts, `gutter` and `grates`, does the same.)"""
    lanes_, k = w.data.pop("lanes_laid", None), w.data.get("kerbs")
    if not lanes_ or k is None or not len(k) or not _aged(w):
        return 0
    h, tree = habit(w), shapely.STRtree([shapely.force_2d(q[0].geom) for q in lanes_])
    whose, count, P, runs, drains = np.array([id(q[0]) for q in lanes_]), len(k), [], [], []
    for s, laid, tint, u, high, at, out, left, right, step in lanes_:
        a, b = float(np.median(left)), float(np.median(right))
        if laid not in (SMALL, SETTS, STONE, BLOCKS, HERRING, ROWS) or not 2.6 <= a + b <= 17:
            continue
        i, j = tree.query(shapely.points(at), predicate="dwithin", distance=3.4)
        free = np.ones(len(at), bool)
        free[i[whose[j] != id(s)]] = False
        shade, narrow = float(np.mean(tint)), a + b < 5.6
        pale = np.array([.2, .197, .19]) if shade > .26 else np.array([.35, .342, .325]) * (.62 if shade > .16 else .5)  # (among black setts so pale a line looks like a driver's dash)
        lines, wide = [(b - a) / 2] if narrow else [-a + min(2.6, (a + b) * .24), b - min(2.6, (a + b) * .24)], .3 if narrow else .4
        walks_ = []
        if a + b > 7.4 and laid == STONE:
            walks_ = [((lines[0] + lines[1]) / 2, lines[1] - lines[0] - wide, SETTS, h.sett or tuple(v * .78 for v in tint), 0)] if w.place.get("cc") in CARTS else []
        elif a + b > 7.4:
            for t, e, room in ((lines[0], -1, a + lines[0]), (lines[1], 1, b - lines[1])):
                broad = min(3.4, room - wide / 2 - .55)
                if broad > .9:
                    walks_.append((t + e * (wide / 2 + broad / 2), broad, BLOCKS if h.brick else STONE, (.172, .139, .12) if h.brick else tuple(min(.46, v * 1.22 + .015) for v in tint), e))
        flat = (.2, .197, .19) if walks_ else tuple(pale)
        for t, W, of, hue, e in [*walks_, *((t, wide, STONE, flat, 0) for t in lines)]:
            if e:  # a walk behind a line is as broad as the houses leave it
                room = (right - lines[1] if e > 0 else left + lines[0]) - wide / 2 - .5
                W = ndimage.gaussian_filter1d(ndimage.minimum_filter1d(np.minimum(W, room), 5, mode="nearest"), 2, mode="nearest")
                ok, start = free & (W > .7), lines[1] + wide / 2 + 0 * W if e > 0 else lines[0] - wide / 2 - W
            else:
                ok, start, W = free & (t - W / 2 > -left + .5) & (t + W / 2 < right - .5), np.full(len(at), t - W / 2), np.full(len(at), W)
            e = np.flatnonzero(np.diff(np.concatenate([[0], ok.astype(int), [0]])))
            for f, g in zip(e[::2], e[1::2]):
                if g - f < 6 or (g - f - 1) * step <= 18:  # (a few steps of it lie there like a dash of paint)
                    continue
                q = np.arange(f, g)
                y = high + .012 + np.clip((left[q] + t - .15) * .012, 0, .05)  # (as high as the lane there, whose stones rise a little from one side to the other)
                row = np.zeros((len(q), k.shape[1]), np.float32)
                row[:, :9] = np.column_stack([at[q] + out[q] * start[q, None], out[q], W[q], y, (q - f) * step, np.zeros(len(q)), np.full(len(q), ACROSS - 1)])  # (which says that it is such a line: paving-sums.ts)
                row[:, 10] = y
                P.append(row)
                runs.append([count, len(q), of, *hue, *hue, *hue, 0.0, round(u, 3)])
                count += len(q)
                if of == STONE and hue is flat:
                    along = 3 + u * 6
                    while along < (len(q) - 1) * step - 2:
                        c = f + along / step
                        p, o = ([np.interp(c, np.arange(len(at)), v) for v in m.T] for m in (at, out))
                        drains += [round(float(p[0] + o[0] * t), 2), round(float(p[1] + o[1] * t), 2), round(float(o[0]), 3), round(float(o[1]), 3)]
                        along += 10 + (u * 7.3 + len(drains) / 4 * .618) % 1 * 5
    if P:
        w.data["kerbs"], w.data["kerb_runs"], w.data["drains"] = np.concatenate([k, *P]).astype(np.float32), [*w.data["kerb_runs"], *runs], drains
    return len(P)


def joints(w, plan: Plan, points: np.ndarray, runs: list) -> np.ndarray:
    """Which way the slabs lie at every point, and where their first joint is. Along a kerb they run with its straight pieces; over a square,
    a terrace or a street for walking with the longest front beside it: dead straight, whatever the edge does."""
    if not len(points):
        return np.zeros((0, 11), np.float32)
    out = np.column_stack([points, np.zeros((len(points), 2)), points[:, 5]])
    fronts = [np.asarray(q.exterior.coords)[:, :2] for q in plan.houses]
    a = np.concatenate([c[:-1] for c in fronts]) if fronts else np.zeros((0, 2))
    d = (np.concatenate([c[1:] for c in fronts]) if fronts else a) - a
    long = np.hypot(*d.T)
    a, d, long = (q[long > 5] for q in (a, d, long))
    mids = spatial.cKDTree(a + d / 2) if len(a) else None
    for first, n, *_ in runs:
        q = slice(first, first + n)
        if first in getattr(plan, "rows", ()):  # a carriageway of stones is laid in rows from kerb to kerb, which turn as it turns
            out[q, 8], out[q, 9] = ACROSS, plan.rows[first]
            continue
        p, o = points[q, :2].astype(float), points[q, 2:4].astype(float)
        way = np.unwrap(np.arctan2(-o[:, 0], o[:, 1]))  # along the line, its right hand being the way out
        loose = points[q, 5].max() < .05
        own = _straights(p, way, *(1.0, 12.0) if loose else ())
        for k in np.unique(own):
            m = own == k
            mid, c, reach = p[m].mean(0), np.median(way[m]), points[q, 4][m].max()
            if m.sum() > 2 and not loose:
                u, v = (p[m] - mid).T
                c += .5 * math.atan2(*(lambda x, y: (2 * (x * y).sum(), ((x * x) - (y * y)).sum()))(u * math.cos(c) + v * math.sin(c), v * math.cos(c) - u * math.sin(c)))
            if loose and mids is not None:
                line = p[m] + o[m] * points[q, 4][m, None] / 2
                i = np.array(mids.query_ball_point(line.mean(0), np.hypot(*(line - line.mean(0)).T).max() + reach / 2 + 18), int)
                if len(i):
                    far = np.min(np.hypot(*((a[i] + d[i] / 2)[:, None] - line[None]).transpose(2, 0, 1)), 1) - long[i] / 2
                    i = i[far < reach / 2 + 6]
                if len(i):
                    f = i[np.argmax(long[i])]
                    e = math.atan2(d[f, 1], d[f, 0])
                    c = e + round((c - e) / (math.pi / 2)) * math.pi / 2
            out[q, 8] = np.where(m, c, out[q, 8])
            off = p[m] @ np.array([-math.sin(c), math.cos(c)])
            out[q, 9] = np.where(m, np.median(off), out[q, 9])
    return out.astype(np.float32)


def ramps(w, plan: Plan, spots: list) -> None:
    """Lets the kerb down at both ends of a crossing, and lays the studs there. `spots`: (way, metres along it) of each. A mat: where on the
    kerb, the way in over the pavement, how long, how deep, how far in it begins, its colour, and 1 for bars in place of studs."""
    k, h = w.data["kerbs"], habit(w)
    w.data["mats"] = []
    if strips.year(w) < road_tables.STUDS.get(w.place.get("cc"), road_tables.STUDS_ELSEWHERE):
        h = replace(h, mat=0, guide=0)
    if not len(k):
        return
    stand = np.flatnonzero(k[:, 5] > .05)
    if not len(stand):
        return
    tree = spatial.cKDTree(k[stand, :2])
    run = np.concatenate([np.full(r[1], i) for i, r in enumerate(w.data["kerb_runs"])])
    taken, walks = [], shapely.STRtree(w.data["walks"])
    for q, at in spots:
        if (q.seed * 11.7 + at * .0137) % 1 > h.ramps:
            continue
        d = q.at(min(at + .5, q.length)) - q.at(max(at - .5, 0))
        for side in (-1, 1):
            p = q.at(at, side * q.half)
            far, i = tree.query(p)
            i = stand[i] if far < 3.2 else -1
            if i < 0 or any(math.dist(p, e) < 2.6 for e in taken):
                continue
            taken.append(p)
            # the spot on the kerb itself, between two of its points
            t = np.array([k[i, 3], -k[i, 2]]) * -1
            c = k[i, :2] + t * np.clip((p - k[i, :2]) @ t, -.7, .7)
            m = np.flatnonzero((run == run[i]) & (np.hypot(*(k[:, :2] - c).T) < 3.4))
            off = np.abs((k[m, :2] - c) @ t)
            k[m, 5] = np.minimum(k[m, 5], .018 + (k[m, 10] - .018) * np.clip((off - .85) / 1.05, 0, 1))
            if h.mat and (k[i, 4] > 1.2 or k[i, 7] == suburb.KERB and len(walks.query(shapely.Point(c + k[i, 2:4] * .5), predicate="within"))):
                # where kerbs are cast on the spot the ramp runs out to the gutter, and the pad with it
                w.data["mats"].append([*c, k[i, 2], k[i, 3], 1.5, *((.78, .03) if h.poured and h.walk[0][0] == CONCRETE else (.61, .2)), h.mat, 0])
    lots = squares.aprons(w, plan)
    if lots:  # a way in and a way out of a filling station
        lots = shapely.union_all(lots)
        front = stand[shapely.dwithin(lots, shapely.points(k[stand, :2].astype(float)), 3.4)]
        for i in np.unique(run[front]):
            m = front[run[front] == i]
            s = k[m, 6]
            for a in (s.min() + 5.5, s.max() - 5.5) if np.ptp(s) > 20 else ((s.min() + s.max()) / 2,):
                q = m[np.abs(s - a) < 4.4]
                k[q, 5] = np.minimum(k[q, 5], .03 + (k[q, 10] - .03) * np.clip((np.abs(k[q, 6] - a) - 3.2) / 1.1, 0, 1))
    if h.guide:  # and a line of bars to follow down the middle of the broad ones
        for first, n, _, *_, u in w.data["kerb_runs"]:
            if (u * 13.7) % 1 < h.guide:
                for i in range(first, first + n - 1):
                    a, b = k[i], k[i + 1]
                    if min(a[4], b[4]) > 2.2 and a[5] > .05:
                        off = min(a[4], b[4]) * .5
                        p, r = a[:2] + a[2:4] * off, b[:2] + b[2:4] * off
                        d, l = (r - p), math.dist(p, r)
                        if .3 < l < 1.6:
                            w.data["mats"].append([*((p + r) / 2 - np.array([d[1], -d[0]]) / l * .15), d[1] / l, -d[0] / l, l, .3, 0, h.mat, 1])


def _seen(w, at: np.ndarray) -> np.ndarray:
    """The light that comes off the ground at these points in the picture from the air."""
    from . import elevated
    g, picture = w.grids[0], w.data["aerial"]
    n = picture.shape[0]
    if len(at) and (roof := elevated.over(w)):  # under an elevated railway it is ties and rust that one sees
        roof = shapely.union_all(roof)
        shapely.prepare(roof)
        at = at[~shapely.contains_xy(roof, at[:, 0], at[:, 1])]
    i = ((at - [g.cx - g.half, g.cz - g.half]) / (2 * g.half) * n).astype(int)
    i = i[((i >= 0) & (i < n)).all(1)]
    return np.maximum(picture[i[:, 1], i[:, 0]].astype(float), .02) ** 2.2


def _along(line) -> np.ndarray:
    """Points over the middle of a street."""
    at = np.arange(2, line.length - 2, .8)
    p, q = (shapely.get_coordinates(shapely.line_interpolate_point(line, at + o))[:, :2] for o in (0, .5))
    t = (q - p) / np.maximum(np.hypot(*(q - p).T), 1e-6)[:, None]
    o = np.stack([-t[:, 1], t[:, 0]], 1)
    return np.concatenate([p + o * k for k in (-1.2, -.6, 0, .6, 1.2)])


def red(w, plan: Plan) -> dict[int, float]:
    """How much redder each carriageway is than the usual one here, in the picture from the air: 1 is as the others. Tar and concrete are all
    but the same, brick is a tenth redder and more."""
    if w.data.get("aerial") is None:
        return {}
    if getattr(plan, "red", None) is None:
        out = {}
        for s in plan.main:
            c = _seen(w, _along(s.geom)) if s.geom.length >= 20 else ()
            if len(c) > 60:
                out[id(s)] = float(np.median(c[:, 0] / c[:, 1]))
        plan.usual = float(np.median([*out.values()])) if len(out) >= 12 else 0.0  # as red as the usual street
        plan.red = {k: v / plan.usual for k, v in out.items()} if plan.usual else {}
    return plan.red


def _brick(w, plan: Plan, place) -> bool:
    """Is an open place as red as brick, seen from the air?"""
    if not red(w, plan) or place.area < 40:
        return False
    a, b, c, d = place.bounds
    step = max(.8, math.sqrt(place.area) / 40)
    x, z = (v.ravel() for v in np.meshgrid(np.arange(a, c, step), np.arange(b, d, step)))
    shapely.prepare(place)
    seen = _seen(w, np.stack([x, z], 1)[shapely.contains_xy(place, x, z)])
    return len(seen) > 30 and float(np.median(seen[:, 0] / seen[:, 1])) / plan.usual > 1.13


def _dyed(s) -> tuple | None:
    """The colour of a street's stones where somebody told it."""
    return tuple(fa.linear(s.props["road_colour"])) if s.props.get("road_colour") else None


def stones(w, plan: Plan) -> dict[int, tuple]:
    """The carriageways between kerbs that are paved with stones or bricks: which of them, and of what colour. The map folds the two together,
    and says nothing of a brick street in America; there the picture from the air tells."""
    if getattr(plan, "stones", None) is not None:
        return plan.stones
    cc, h, told = w.place.get("cc"), habit(w), {}
    usual = h.setts == COBBLES and (COBBLES, _hue(h, COBBLES)) or STREET.get(w.place.get("rc")) or STREET.get(cc) or (h.setts, _hue(h, h.setts) or (GREY if h.setts == SETTS else h.tint[0]))
    redder = red(w, plan) if cc in STREET else {}
    name = lambda s: (s.props.get("names") or {}).get("primary") or id(s)
    said = lambda s: {r.get("value") for r in s.props.get("road_surface") or [] if not (redder and r.get("guessed"))}  # where one can look there is no need to guess
    bricks = {name(s) for s in plan.kerbed if redder.get(id(s), 1) > 1.13 and not said(s) - {"paving_stones", "unknown"}}
    for s in plan.kerbed:
        if "bricks" in said(s) or s.props.get("road_colour") and "paving_stones" in said(s):  # somebody has looked: only they say bricks
            told[id(s)] = BLOCKS if "bricks" in said(s) else usual[0], _dyed(s) or BRICK
            continue
        if (stone := said(s) & WORDS) and not said(s) - stone - {"paving_stones", "unknown"}:
            kind = said_to_be(sorted(stone)[-1], h)
            told[id(s)] = kind, _dyed(s) or _hue(h, kind) or GREY
            continue
        if s.props["class"] in ("motorway", "trunk") or said(s) - {"paving_stones", "unknown"}:
            continue
        if name(s) in bricks:
            told[id(s)] = BLOCKS, BRICK
        elif "paving_stones" in said(s):
            sure = all(r.get("sure") for r in s.props["road_surface"] if r.get("value") == "paving_stones")  # pavers, then, or flags, and no setts
            told[id(s)] = (SETTS, GREY) if redder and h.setts != COBBLES else (STONE if h.setts == COBBLES or h.foot[0][0] == STONE else BLOCKS, h.tint[0]) if sure and usual[0] in (SETTS, ROWS, COBBLES) else usual
        elif h.brick and s.props["class"] in ("residential", "living_street", "unclassified", "pedestrian") and _seed(s) < h.shared:  # nobody said, and most such streets are (only through roads are tarred)
            told[id(s)] = usual
    plan.stones = told
    return told


KERB_PAINT = ("", "red", "yellow", "blue", "green", "white", "brick")  # in the order of viewer/src/paving.ts


def painted(w, plan: Plan) -> None:
    """What is painted along the kerbs, where a country tells drivers so where they may not stand: beside hydrants and stops, round corners,
    and here and there a length of its own. A last number for every point of a kerb, out of KERB_PAINT."""
    k = w.data["kerbs"]
    look = strips.look(w)
    rules = [(c, why, share) for c, why, share in look.kerb_paint if c in KERB_PAINT]
    code = np.zeros(len(k), np.float32)
    low = k[:, 10] > LOW - .02 if len(k) else code > 0
    if len(k) and rules:
        spots = {"fire_hydrant": [], "bus_stop": []}
        for f in w.data["near"].get("infrastructure", []):
            if f.props.get("class") in spots and f.geom.geom_type == "Point":
                spots[f.props["class"]].append((f.geom.x, f.geom.y))
        first, _, most = rules[0]
        stands = k[:, 10] > .05
        for r in w.data["kerb_runs"]:
            q = slice(r[0], r[0] + r[1])
            if r[12] or not stands[q].any():  # banded all along already
                continue
            p, s, u = k[q, :2], k[q, 6], r[13]
            luck = lambda n: (np.sin(np.asarray(n) * 91.7 + u * 57.3) * 4375.85) % 1
            c = code[q]
            way = np.unwrap(np.arctan2(k[q, 3], k[q, 2]))
            for colour, _, share in rules[1:]:  # lengths for loading, for the disabled, for taxis
                cell = np.floor(s / 11 + u * 9)
                c[(luck(cell + 7 * KERB_PAINT.index(colour)) < share) & (np.abs(way - np.interp(s + 3, s, way)) < .08)] = KERB_PAINT.index(colour)
            bend = np.abs(np.interp(s + 1.5, s, way) - np.interp(s - 1.5, s, way)) > .25
            at = s[bend]
            if len(at):
                near = np.abs(s[:, None] - at[None]).min(1)
                which = np.searchsorted(at[1:][np.diff(at) > 12], s)
                c[(near < 5.5) & (luck(which + 3) < min(1, most * 3))] = KERB_PAINT.index(first)
            for name, reach, share in (("fire_hydrant", 4.6, most * 9), ("bus_stop", 12, most * 6)):
                for i, h in enumerate(spots[name]):
                    d = np.hypot(*(p - h).T)
                    j = int(d.argmin())
                    if d[j] < 2.6 and float(luck(i + 11.3)) < share:
                        c[np.abs(s - s[j]) < reach] = KERB_PAINT.index(first)
            c[~stands[q] | low[q] | (k[q, 5] < .05)] = 0
            code[q] = c
    code[low] = 0
    w.data["kerbs"] = np.column_stack([k, code]).astype(np.float32)


def _share(s, said: str) -> float:
    """How much of a street the map says this of."""
    return sum((1 if b[1] is None else b[1]) - (b[0] or 0) for r in s.props.get("road_surface") or [] if r.get("value") == said for b in [r.get("between") or (0, 1)])


def unkerbed(w, plan: Plan) -> list[tuple]:
    """The streets with no kerb that are laid from wall to wall, and with what: those for walking, and the narrow lanes of old towns."""
    h = habit(w)
    tags = lambda s: {r.get("value") for r in s.props.get("road_surface") or []}
    pick = []
    for s in w.data["near"].get("segment", []):
        c = s.props.get("class")
        if s.props.get("subtype") != "road" or s.geom.geom_type != "LineString" or s.geom.length < 6 or surface.raised(s) or s.props.get("country"):
            continue
        said, narrow = tags(s), c in ("residential", "unclassified", "living_street", "service", "tertiary", "secondary") and surface.width_of(s) < 6.5
        stones = next((said_to_be(v, h) for v in sorted(said, key=lambda v: (-_share(s, v), v)) if v in LAID), None)  # (of two kinds on one street, what most of it has)
        if stones is not None and h.setts == COBBLES and all(r.get("guessed") for r in s.props["road_surface"]):
            stones = COBBLES
        if c == "pedestrian" and not said & LOOSE or narrow and s not in plan.kerbed and not said & LOOSE:
            if stones is None:  # tar, but for the streets that never got any
                stones = _pick(h.foot, _seed(s)) if c == "pedestrian" or (_seed(s) * 5.3) % 1 < h.shared * (1.5 if c == "living_street" else 1) else TAR
            pick.append((s, stones))
    return pick


def _less(line, area):
    """What of a line lies outside an area. An area that has points and lines hanging on it, or a line in pieces of several kinds, is more than the library subtracts at once."""
    try:
        return line.difference(area)
    except shapely.errors.GEOSException:
        return shapely.union_all([g.difference(area.buffer(0)) for g in getattr(line, "geoms", [line]) if "LineString" in g.geom_type])


def _within(g, at: np.ndarray, far: np.ndarray) -> np.ndarray:
    """The cells no farther from any of these points than each reaches, and a few more round them. (Drawn as circles and joined, a town's points took five seconds.)"""
    far = np.ceil(np.maximum(far, 0) * 2) / 2
    m = int(far.max() / g.cell) + 2  # (a point outside reaches in)
    r, c = (np.rint(q).astype(int) + m for q in g.rc(*at.T))
    n, out = g.n + 2 * m, np.zeros((g.n, g.n), bool)
    ok = (r >= 0) & (c >= 0) & (r < n) & (c < n)
    for v in np.unique(far[ok]):
        off = np.ones((n, n), np.uint8)
        q = ok & (far == v)
        off[r[q], c[q]] = 0
        out |= ndimage.distance_transform_edt(off)[m:-m, m:-m] * g.cell <= v + g.cell
    return out


def _clear(at, way, far: float, area) -> float:
    """How far one gets from a point before the area ends."""
    ray = shapely.LineString([at, at + way * far]).intersection(area)
    return next((g.length for g in getattr(ray, "geoms", [ray]) if g.distance(shapely.Point(at)) < .01), 0.0)


def _yields(ways: list) -> list[tuple[list, list]]:
    """Streets of stones, each a line and its breadth: for each, the others whose courses run on where they meet, so that its own end beside
    them; and where, the other way about, others end beside it."""
    out: list = [([], []) for _ in ways]
    if len(ways) < 2:
        return out
    lines = [q for q, _ in ways]
    tips, tree = [shapely.Point(q.coords[k][:2]) for q in lines for k in (0, -1)], shapely.STRtree(lines)
    spots = list(tips)
    for a, b in zip(*tree.query(lines, predicate="crosses")):
        m = lines[a].intersection(lines[b]) if a < b else shapely.Point()
        spots += [q for q in getattr(m, "geoms", [m]) if q.geom_type == "Point" and not q.is_empty]
    seen: list = []
    for q in spots:
        if any(q.distance(o) < 1 for o in seen):
            continue
        seen.append(q)
        by, ends = [], []  # what runs on here, as the ways it is made of; and what ends, with the way it looks
        for k in tree.query(q, predicate="dwithin", distance=.5):
            m, L = lines[k].project(q), lines[k].length
            if 3 < m < L - 3:
                by.append([int(k)])
                continue
            for e, at in ((0, 0), (1, L)):
                if tips[2 * k + e].distance(q) < 1:
                    f = lines[k].interpolate(min(4, L / 2) if e == 0 else L - min(4, L / 2))
                    ends.append((int(k), np.array([f.x - tips[2 * k + e].x, f.y - tips[2 * k + e].y])))
        turn = lambda i, j: float(ends[i][1] @ ends[j][1]) / max(np.hypot(*ends[i][1]) * np.hypot(*ends[j][1]), 1e-6)
        gone: set = set()
        for c, i, j in sorted((turn(i, j), i, j) for i in range(len(ends)) for j in range(i)):
            if c < -.8 and not {i, j} & gone:  # the straightest first
                gone |= {i, j}
                by.append([ends[i][0], ends[j][0]])
        if not by:
            continue
        # the broadest goes first, then the longest
        by.sort(key=lambda b: (-max(ways[k][1] for k in b), -sum(lines[k].length for k in b), b))
        rest = [[ends[i][0]] for i in range(len(ends)) if i not in gone]
        for n, b in enumerate(by):
            broad = max(ways[k][1] for k in b)  # over the crossing both halves of it are as broad as the broader
            for k in b:
                m = lines[k].project(q)
                part = SimpleNamespace(geom=ops.substring(lines[k], max(m - 20, 0), min(m + 20, lines[k].length)), wide=broad, props={})  # (only here: elsewhere they may run side by side)
                for o in by[n + 1:] + rest:
                    for i in o:
                        if i not in b:
                            out[i][0].append(part)
                            out[k][1].append((q.x, q.y, broad / 2, ways[i][1] / 2))
    return out


def lanes(w, plan: Plan, first: int = 0, open_=None) -> tuple[np.ndarray, list]:
    """Those streets, written as `kerbs` writes a pavement; but for what lies in an open square (`open_`), which is laid whole."""
    h, pick = habit(w), unkerbed(w, plan)
    told = stones(w, plan)
    setts = [s for s in plan.kerbed if id(s) in told]
    if not pick and not setts or not plan.houses:
        return np.zeros((0, 8), np.float32), []
    houses, solid, plan.brick, plan.rows = shapely.STRtree(plan.houses), np.asarray(plan.houses, object), [], {}
    mine = {id(s) for s, _ in pick}
    road = shapely.union_all([s.geom.buffer(surface.width_of(s) / 2 + .2, cap_style="flat") for s in plan.main if id(s) not in mine] or [shapely.Polygon()])
    if open_ is not None:
        road = road.union(open_)
    if road.geom_type == "GeometryCollection":  # areas that only just meet leave a stray line among them, and nothing can be cut by such a mixture
        road = shapely.union_all([g for g in road.geoms if g.geom_type in ("Polygon", "MultiPolygon")])
    P, runs, count, w.data["lanes_laid"] = [], [], first, []
    banks = np.asarray(ledges(w), object)
    brink = shapely.STRtree(banks) if len(banks) else None
    plan.walled = set()  # those that were laid so; the rest get tar of their own breadth, as any street
    for k, (s, laid) in enumerate(pick):
        line, before, whole, done = _less(s.geom.intersection(plan.box), road), (len(P), len(w.data["laid"]), count, len(w.data["lanes_laid"])), 0.0, 0.0
        for piece in getattr(line, "geoms", [line]):
            if piece.geom_type != "LineString" or piece.length < 5:
                continue
            whole += piece.length
            n = max(5, round(piece.length / 1.4) + 1)
            at = shapely.get_coordinates(shapely.line_interpolate_point(piece, np.linspace(0, piece.length, n)))
            t = ndimage.gaussian_filter1d(np.gradient(at, axis=0), 1.2, axis=0, mode="nearest")
            t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
            out = np.stack([t[:, 1], -t[:, 0]], 1)
            pts = shapely.points(at)
            if laid == TAR and np.bincount(houses.query(pts, predicate="dwithin", distance=30)[0], minlength=n).mean() < 3:
                continue
            good = np.ones(n, bool)
            good[houses.query(pts, predicate="intersects")[0]] = False
            whole -= (~good).mean() * piece.length  # (nobody sees what lies under a house)
            half = surface.width_of(s) / 2
            far, sides, walls = half + (2.2 if laid == TAR else 7), [], []
            for d in (-1, 1):
                rays, hit = shapely.linestrings(np.stack([at, at + out * d * far], 1)), np.full(n, np.inf)
                a, b = houses.query(rays, predicate="intersects")
                np.minimum.at(hit, a, shapely.distance(pts[a], shapely.intersection(rays[a], solid[b])))
                wall = np.isfinite(hit)
                wide = np.where(wall, hit, np.median(hit[wall]) if wall.mean() > .15 else half + .3)
                wide = np.minimum(wide, ndimage.grey_opening(wide, 5, mode="nearest") + .1) + np.where(wall, .2, 0)
                if brink is not None:  # nor does it go on past the wall of a quay, to hang over the water
                    a, b = brink.query(rays, predicate="intersects")
                    d = np.full(n, np.inf)
                    np.fmin.at(d, a, shapely.distance(pts[a], shapely.intersection(rays[a], banks[b])))
                    wide = np.where(d > .5, np.minimum(wide, d + .12), wide)
                sides.append(wide)
                walls.append(wall)
            if laid == TAR and (walls[0] | walls[1]).mean() < .4:  # a drive or a yard
                continue
            e = np.flatnonzero(np.diff(np.concatenate([[0], good.astype(int), [0]])))
            u = _seed(s)
            fired = laid == BLOCKS and any(r.get("value") == "bricks" for r in s.props.get("road_surface") or [])
            tint = _dyed(s) or (BRICK if fired else _hue(h, laid) if _hue(h, laid) else h.tint[int(u * 97) % len(h.tint)] if laid == TAR else town(w, h))
            for a, b in zip(e[::2], e[1::2]):
                if b - a < 4:
                    continue
                q = np.arange(a, b)
                P.append(np.column_stack([at[q] - out[q] * sides[0][q, None], out[q], sides[0][q] + sides[1][q], np.full(b - a, .024 + k % 5 * .004), (q - a) * piece.length / (n - 1), walls[1][q].astype(float)]))
                runs.append([count, b - a, laid, *tint, *h.kerb, *h.kerb, 0.0, round(u, 3)])
                ring = np.concatenate([at[q] - out[q] * sides[0][q, None], (at[q] + out[q] * sides[1][q, None])[::-1]])
                w.data["laid"].append((shapely.Polygon(ring).buffer(0), surface.ASPHALT if laid == TAR else surface.PAVING))
                count += b - a
                done += (b - a) / n * piece.length
                w.data["lanes_laid"].append((s, laid, tint, u, .024 + k % 5 * .004, at[q], out[q], sides[0][q], sides[1][q], piece.length / (n - 1)))
        if done > .7 * whole:
            plan.walled.add(id(s))
        else:  # a bit of it here and there: then it is tar from end to end, as any street
            del P[before[0]:], runs[before[0]:], w.data["laid"][before[1]:], w.data["lanes_laid"][before[3]:]
            count = before[2]
    # a carriageway between kerbs that is paved with stones, from under one kerb to under the other and round its corners
    knots = shapely.STRtree([shapely.Point(k) for k in plan.knots]) if plan.knots and setts else None
    alike: dict = {}
    bands = []
    for s in setts:
        alike.setdefault((told[id(s)], round(surface.width_of(s), 1)), []).append(s)
    tuck = .04 if not h.poured or len(h.walk) > 1 or h.walk[0][0] != CONCRETE else -.29  # under the kerb, or just under the poured channel's lip
    inner = plan.asphalt.buffer(tuck) if setts and getattr(plan, "asphalt", None) is not None else None
    soil_ = shapely.union_all(w.data["beds"]) if w.data.get("beds") else None
    whole = [(q, wide, laid, by[0]) for (laid, wide), by in alike.items() for g in [shapely.line_merge(shapely.union_all([shapely.force_2d(s.geom) for s in by]))] for q in getattr(g, "geoms", [g])]
    yields = _yields([(q, wide) for q, wide, _, _ in whole])
    broad = lambda q: getattr(q, "wide", None) or surface.width_of(q)
    for k, (way, wide, laid, s) in enumerate(whole):
        half, u = wide / 2 + (tuck if s in plan.kerbed else .04), _seed(s)
        # another street runs across the stones, unless it ends beside them and none goes on over there: then its tar stops
        others = [q for q in plan.main if id(q) not in told and q.geom.distance(way) < 1]
        tips = [[shapely.Point(q.geom.coords[k][:2]) for k in (0, -1)] for q in others]
        stops = lambda e: way.distance(e) < 1 and 3 < way.project(e) < way.length - 3 and sum(e.distance(f) < 3 for t in tips for f in t) == 1
        over = [q for q, t in zip(others, tips) if not any(map(stops, t))]
        over += yields[k][0]  # nor do two streets of stones lie one through the other
        cross = [q.geom.buffer(broad(q) / 2, cap_style="flat") for q in over]
        line = way.intersection(plan.box).difference(shapely.union_all(cross) if cross else shapely.Polygon())
        for piece in getattr(line, "geoms", [line]):
            if piece.geom_type != "LineString" or piece.length < 5:
                continue
            n = max(5, round(piece.length / .8) + 1)
            at = shapely.get_coordinates(shapely.line_interpolate_point(piece, np.linspace(0, piece.length, n)))[:, :2]
            t = ndimage.gaussian_filter1d(np.gradient(at, axis=0), 1.2, axis=0, mode="nearest")
            t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
            out = np.stack([t[:, 1], -t[:, 0]], 1)
            if inner is not None:  # (hundreds of looks from side to side: not each through all the tar of the town)
                far = half + 10 + max((q[2] for q in yields[k][1]), default=0)
                about = surface.cut(inner, *(at.min(0) - far), *(at.max(0) + far))
            # its last courses turn to lie along the street it opens into
            for tip, back in ((0, np.arange(n)), (n - 1, np.arange(n)[::-1])):
                e = shapely.Point(at[tip])
                q = min(over, key=lambda q: abs(q.geom.distance(e) - broad(q) / 2), default=None)
                if q is None or abs(q.geom.distance(e) - broad(q) / 2) > .6:
                    continue
                m = q.geom.project(e)
                f, g = (np.array(q.geom.interpolate(r).coords[0][:2]) for r in (min(m + 2, q.geom.length), max(m - 2, 0)))
                v = f - g
                v *= np.sign(v @ out[tip]) / max(np.hypot(*v), 1e-6)
                if v @ out[tip] < .8:
                    continue
                k_ = np.clip(1 - back * piece.length / (n - 1) / 6, 0, 1)[:, None]
                out = out * (1 - k_) + v * k_
                out /= np.hypot(*out.T)[:, None]
            a, b = np.full(n, half), np.full(n, half)  # to the left and to the right
            for x, z, wide_, there in yields[k][1]:
                full, away = half - wide / 2 + wide_, np.hypot(at[:, 0] - x, at[:, 1] - z)
                for i in np.flatnonzero(away < there + 6):
                    for side, d in ((a, -1), (b, 1)):  # (and round the corners as far as the kerb lets it)
                        side[i] = max(side[i], full if away[i] < there + .8 or inner is None else min(full, _clear(at[i], out[i] * d, full, about)))
            if knots is not None and inner is not None:
                # where it opens into a street that crosses, from kerb to kerb round both corners
                near = np.minimum(np.arange(n), np.arange(n)[::-1]) * piece.length / (n - 1) < 12
                near &= shapely.distance(shapely.points(at), shapely.points([*plan.knots])[knots.nearest(shapely.points(at))]) < 26
                if yields[k][1]:  # those that end beside it go round the corners themselves
                    near &= shapely.distance(shapely.points(at), shapely.MultiPoint([q[:2] for q in yields[k][1]])) > 14
                for side, d in ((a, -1), (b, 1)):
                    for i in range(n):  # (and elsewhere the kerb draws back a little beside a drive)
                        free = _clear(at[i], out[i] * d, half + 7, about)
                        if half < free < half + (6.9 if near[i] else 1.2):
                            side[i] = free
                    for i, j in ((0, 1), (n - 1, n - 2)):  # the last lies along the very edge of what it opens into
                        side[i] = max(side[i], side[j])
                    side[:] = np.minimum(side, ndimage.grey_opening(side, 3, mode="nearest") + .3)
            if soil_ is not None:  # and nowhere into the foot of a planted bed
                for side, d in ((a, -1), (b, 1)):
                    q = shapely.distance(shapely.points(at), shapely.intersection(shapely.linestrings(np.stack([at, at + out * (d * side[:, None])], 1)), soil_))
                    q[q + .35 > side] = np.nan  # (one that only reaches under the kerb's own gutter is no bed in the street: the bricks stopped a hand short of the gutter there)
                    side[:] = np.where(q > half * .4, np.fmin(side, q + .03), side)
            row = np.column_stack([at - out * a[:, None], out, a + b, np.full(n, .02 + k % 4 * .003), np.linspace(0, piece.length, n), np.zeros(n)])
            for tip, by in ((0, 1), (n - 1, n - 2)) if tuck < 0 else ():
                # bricks are held at their end by a band poured across the street
                if any(q.geom.distance(shapely.Point(at[tip])) < surface.width_of(q) / 2 + 1 for q in others):
                    f = min(.6, BAND / (piece.length / (n - 1)))
                    ends = np.stack([row[tip], row[tip] + (row[by] - row[tip]) * f])
                    ends[:, 2:4] /= np.hypot(*ends[:, 2:4].T)[:, None]
                    # it goes from gutter to gutter; along the very edge of the other street a kerb that bends away is met far off, or never
                    mid, o = np.stack([at[tip], at[tip] + (at[by] - at[tip]) * f]), ends[:, 2:4]
                    reach = np.array([[_clear(mid[i], o[i] * d, half + 9, about) for i in (0, 1)] for d in (-1, 1)])
                    if (reach[:, 1] > half - 1).all():
                        reach[:, 0] = np.clip(reach[:, 0], reach[:, 1] - .3, reach[:, 1] + 2.5)
                        ends[:, :2], ends[:, 4] = mid - o * reach[0][:, None], reach.sum(0)
                    row[tip] = ends[1]
                    bands.append((ends if tip == 0 else ends[::-1], u))
                    # where the kerb bends away the bricks would run out in a needle: they stop where they are still a hand's length broad, and the rest is poured with the band
                    mid2, o2, end = at[by], ends[1, 2:4], ends[1]
                    for d, w_ in ((-1, a[by]), (1, b[by])):
                        A, B = (float(o2 @ (q - mid[1])) for q in (mid2 + out[by] * d * w_, end[:2] + end[2:4] * (0 if d < 0 else end[4])))
                        if (B - A) * d < .25:
                            continue
                        p, q = np.array(end[:2]), float(end[4])
                        foot, far = mid[1] + o2 * A, mid2 + out[by] * d * w_
                        under = .3  # it goes on under the last bricks
                        lay_ = [np.array([*(p if d < 0 else foot - o2 * under), *o2, abs(B - A) + under, end[5] - .006, end[6], 0]), np.array([*(far - o2 * (under if d > 0 else 0)), *o2, under, end[5] - .006, end[6], 0])]
                        bands.append((np.stack(lay_ if tip == 0 else lay_[::-1]), u))
                        row[tip, :2], row[tip, 4] = (foot if d < 0 else row[tip, :2]), row[tip, 4] - abs(B - A)
                        end = row[tip].copy()
            P.append(row)
            runs.append([count, n, laid[0], *laid[1], *h.kerb, *h.kerb, 0.0, round(u, 3)])
            plan.rows[count] = (out * t).sum(1)  # how far a course that lies askew gets along the street in a metre of its own
            plan.brick.append(shapely.Polygon(np.concatenate([at - out * a[:, None], (at + out * b[:, None])[::-1]])).buffer(0))
            w.data["laid"].append((plan.brick[-1], surface.ASPHALT))
            w.data.setdefault("setts", []).append(plan.brick[-1])
            count += n
    if plan.brick:
        under = shapely.union_all(plan.brick)
        plan.walled |= {id(s) for s in setts if s.geom.intersection(under).length > .3 * s.geom.length}
    for ends, u in bands:
        P.append(ends)
        runs.append([count, 2, CONCRETE, *h.kerb, *h.kerb, *h.kerb, 0.0, round(u, 3)])
        count += 2
    return (np.concatenate(P).astype(np.float32) if P else np.zeros((0, 8), np.float32)), runs


def level(w, plan: Plan) -> None:
    """A street is laid true: the lumps a survey leaves in it, of cars and rubbish it took for ground, are pressed out."""
    walk = [q for q in w.data["near"].get("segment", []) if q.props.get("class") in ("pedestrian", "living_street") and q.geom.geom_type == "LineString" and not surface.raised(q)]
    _pits(w, plan)
    _paths(w)
    _squares(w)
    # a road through open country is laid by a paver too, and takes a rise in one long curve
    wild = [q for q in w.data["near"].get("segment", []) if q.props.get("subtype") == "road" and q.props.get("country") and q.props.get("class") in surface.CARRIAGE and
            q.geom.geom_type == "LineString" and q.geom.length > 6 and not surface.raised(q)]
    for ways, long in (([q for q in wild if q.props["class"] in strips.BUSY], 7), ([q for q in wild if q.props["class"] not in strips.BUSY], 4)):
        _grade(w, [(q, surface.width_of(q) / 2 + .9) for q in ways], 1.9, long, 0)
    if not plan.kerbed and not walk:
        return
    shapes = [(q.geom.buffer(surface.width_of(q) / 2 + 8), 1) for q in plan.kerbed] + [(q.geom.buffer(surface.width_of(q) / 2 + 3), 1) for q in walk]
    g, y = w.grids[0], w.ground[0]
    on = surface.rasterize(shapes, g).astype(np.float32)
    if on.shape != y.shape:
        return
    was = y.copy()
    s = 2.4 / g.cell
    even = lambda on: ndimage.gaussian_filter(y * on, s) / np.maximum(ndimage.gaussian_filter(on, s), 1e-3)
    smooth = even(on)
    foot = embank.below(w)
    if foot is not None:  # what lies under a wall has no say in the street above it
        smooth = np.where(foot, even(on * foot), even(on * ~foot))
    k = ndimage.gaussian_filter(on, 1.2 / g.cell) * on
    w.ground[0] = (y + np.clip(smooth - y, -.5, .5) * k).astype(y.dtype)
    if fine := w.data.get("close"):  # nor do finer points add any
        fine["more"] = fine["more"] * (1 - ndimage.gaussian_filter(surface.rasterize(shapes, fine["grid"]).astype(np.float32), 4))
    _grade(w, [(q, surface.width_of(q) / 2 + 3.2) for q in plan.kerbed] + [(q, surface.width_of(q) / 2 + 5) for q, _ in unkerbed(w, plan)], mouths=True)
    _shelved(w, was, [*plan.kerbed, *(q for q, _ in unkerbed(w, plan))])


def _shelved(w, was: np.ndarray, streets: list, near: float = 2.0, far: float = 3.2) -> None:
    """A paved walk that runs along a street with a strip of green between keeps the height it had: level with itself from one edge to the other. The bank between the two is
    as steep as it must be. Where a street's own levelling ran out in the middle of such a walk, the walk hung down over the bank, with an edge like a wave. `near`, `far`: metres
    from the street's edge to the walk's where the one still says how high the other lies, and where it has no more say."""
    ways = [s for s in w.data["near"].get("segment", []) if s.props.get("class") in ("footway", "cycleway", "pedestrian") and s.props.get("subclass") not in ("sidewalk", "crosswalk", "cycle_crossing") and
            not s.props.get("country") and s.geom.geom_type == "LineString" and s.geom.length > 6 and not surface.raised(s)]
    g, y = w.grids[0], w.ground[0]
    w.data["shelves"] = []
    if not ways or not streets:
        return
    off = ndimage.distance_transform_edt(surface.rasterize([(q.geom.buffer(surface.width_of(q) / 2), 1) for q in streets], g) == 0) * g.cell
    at, up, reach, say = [], [], [], []
    for s in ways:
        n, half = max(5, round(s.geom.length / 1.5) + 1), max(surface.width_of(s) / 2, .7)
        p = shapely.get_coordinates(shapely.line_interpolate_point(s.geom, np.linspace(0, s.geom.length, n)))[:, :2]
        t = np.gradient(p, axis=0)
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        side = np.stack([-t[:, 1], t[:, 0]], 1) * half
        k = np.clip((g.sample(off, *p.T) - half - near) / (far - near), 0, 1) * (np.abs(p) < g.half - 12 * g.cell).all(1)
        if not k.any() or max(np.abs(g.sample(y, *(p + side * o).T) - g.sample(was, *(p + side * o).T))[k > .5].max(initial=0) for o in (-1, 0, 1)) < .12:
            continue
        k = ndimage.gaussian_filter1d(ndimage.minimum_filter1d(k, 9, mode="nearest"), 2, mode="nearest")  # (and goes down to a street it comes to as a ramp does)
        h = np.median([g.sample(was, *(p + side * o).T) for o in (-1, 0, 1)], axis=0)
        at.append(p), up.append(ndimage.gaussian_filter1d(h, 1.5, mode="nearest")), reach.append(np.full(n, half + .7)), say.append(k)
        w.data["shelves"] += [shapely.LineString(p[a:b]).buffer(half + .7, cap_style="flat") for a, b in _spans(k > .5) if b - a > 1]
    if not at:
        return
    at, up, reach, say = (np.concatenate(q) for q in (at, up, reach, say))
    x, z = g.centres()
    by = surface.rasterize([(shapely.MultiPoint(at[a:a + 400]).buffer(reach[a:a + 400].max() + 1), 1) for a in range(0, len(at), 400)], g) > 0
    d, i = spatial.cKDTree(at).query(np.column_stack([x[by], z[by]]), k=4, workers=-1)
    i = np.minimum(i, len(at) - 1)
    k = 1 / np.maximum(d, .3) ** 3
    t = np.clip(((reach[i] * k).sum(1) / k.sum(1) + .9 - d[:, 0]) / .9, 0, 1) * (say[i] * k).sum(1) / k.sum(1)
    y[by] += (((up[i] * k).sum(1) / k.sum(1) - y[by]) * t).astype(y.dtype)


def _spans(on: np.ndarray) -> list[tuple[int, int]]:
    """Where runs of true begin and end."""
    e = np.flatnonzero(np.diff(np.concatenate([[0], np.asarray(on).astype(int), [0]])))
    return list(zip(e[::2], e[1::2]))


def _pits(w, plan: Plan, across: float = 7.0, deep: float = 1.2, most: float = 150.0) -> None:
    """Holes in a street's own sidewalk that nobody could walk round: where a street is carried on arches or lies on a cellar's roof, a survey of the bare ground falls through in places, and the
    kerb broke off there with the tar's edge hanging down into the hole (Wacker Drive, over the river). They are filled to the height of what is round them. Steps down, a way that
    passes underneath, a yard before a cellar's windows and water stay."""
    near, g, y = w.data["near"], w.grids[0], w.ground[0]
    if not plan.kerbed:
        return
    on = surface.rasterize([(q.geom.buffer(surface.width_of(q) / 2 + 6), 1) for q in plan.kerbed], g) > 0
    if on.shape != y.shape:
        return
    n = max(3, round(across / g.cell) | 1)
    # (what is round it is the lower of its two sides: over a river's wall no ground is made)
    full = ndimage.grey_closing(y, size=(n, n))
    hole = full - y > deep
    if not (hole & on).any():
        return
    walked = {id(q) for q in plan.kerbed}
    room = (g.cx - g.half - 9, g.cz - g.half - 9, g.cx + g.half + 9, g.cz + g.half + 9)  # (not every shore of a sea that is broader than this)
    keep = [(q.geom.buffer(max(surface.width_of(q) / 2, 1.3) + 1.5), 1) for q in near.get("segment", []) if q.geom.geom_type == "LineString" and not surface.raised(q) and
            (q.props.get("class") == "steps" or q.props.get("class") in surface.CARRIAGE and id(q) not in walked)]
    keep += [(q.geom.buffer(2), 1) for q in near.get("building", []) if not q.props.get("is_underground")] + [(shapely.make_valid(surface.cut(q.geom, *room)).buffer(3), 1) for q in near.get("water", [])]
    held = surface.rasterize(keep, g) > 0 if keep else np.zeros(y.shape, bool)
    wet = (w.data.get("wet") or {}).get(0)
    if wet is not None:
        held |= wet > 0
    at, count = ndimage.label(hole, np.ones((3, 3)))
    each = np.arange(count + 1)
    size, street, bad = (np.bincount(at.ravel(), weights=v.ravel().astype(float), minlength=count + 1) for v in (np.ones(y.shape), on, held))
    fill = (size * g.cell**2 < most) & (street > .5 * size) & (bad < .1 * size) & (each > 0)
    if not fill.any():
        return
    mask = ndimage.binary_dilation(fill[at], np.ones((3, 3)))  # and its rim, which the survey rounded off
    w.ground[0] = np.where(mask, np.maximum(y, ndimage.gaussian_filter(full, 1 / g.cell)), y).astype(y.dtype)
    if fine := w.data.get("close"):
        fine["more"] = fine["more"] * (1 - np.clip(g.sample(mask.astype(np.float32), *fine["grid"].centres()), 0, 1))
    w.note("holes in sidewalks", "inferred", "", f"{fill.sum()} where the survey fell through a street's deck, {(fill[at]).sum() * g.cell**2:,.0f} m² filled")


DROP = 1.2  # metres: more than this between one cell and the next, by a wall that is known, is that wall


def _squares(w, far: float = 4.0, step: float = .45) -> None:
    """A square is laid by paviors, true to a line from one side to the other: the hand's breadth up and down a survey has in it is planters,
    people and its own error. It keeps the slope it lies on. Where the ground rises more than `step` metres within a pace or two there are steps,
    a wall or the brink of a quay: those stay as they are, and what lies on either side of them is laid by itself."""
    near = w.data["near"]
    shapes = [f.geom.buffer(1) for f in near.get("land_use", []) + near.get("land", []) + near.get("infrastructure", []) if (f.props.get("class") or f.props.get("subtype")) in squares.OPEN and
              f.geom.geom_type in ("Polygon", "MultiPolygon") and (f.props.get("surface") or "") not in ("grass", "dirt", "sand", "gravel", "unpaved", "ground")]
    g, y = w.grids[0], w.ground[0]
    if shapes and (on := surface.rasterize([(q, 1) for q in shapes], g) > 0).shape == y.shape:
        _true(w, on, on, far, step)


def _true(w, on: np.ndarray, mine: np.ndarray, far: float = 4.0, step: float = .45) -> None:
    """The paved ground `on` laid as `_squares` says, wherever it is `mine`: the rest of it is only what that has to meet."""
    g, y = w.grids[0], w.ground[0]
    all_ = mine is on
    if not (on & mine).any():
        return
    n, s = 2 * round(1.5 / g.cell) + 1, far / g.cell
    slope = np.minimum(np.hypot(*np.gradient(ndimage.gaussian_filter(y, s), g.cell)), .12)
    uneven = ndimage.maximum_filter(y, n) - ndimage.minimum_filter(y, n)
    walls = [shapely.LineString(q[0]) for q in w.data.get("embanked") or [] if len(q[0]) > 1]
    held, by = (surface.rasterize([(q.buffer(b), 1) for q in walls], g) > 0 if walls else np.zeros_like(on) for b in (4.5, 6.5))
    if (by & on).any():  # the walk along a quay is laid out to the wall that holds it, whatever the map leaves out: the drop there is no roughness of its own
        rows, cols = (np.arange(k) for k in y.shape)
        beside = lambda q, r, c: q[np.clip(rows - r, 0, len(rows) - 1)[:, None], np.clip(cols - c, 0, len(cols) - 1)]
        for _ in range(round(4 / g.cell)):
            on = on | by & np.any([beside(on, *o) & (np.abs(beside(y, *o) - y) < step) for o in ((0, 1), (1, 0), (0, -1), (-1, 0))], axis=0)
        i, j = np.nonzero(held)
        here = y[i, j]
        high, low = np.zeros_like(here), np.zeros_like(here)
        for r, c in np.ndindex(n, n):
            d = y[np.clip(i + r - n // 2, 0, y.shape[0] - 1), np.clip(j + c - n // 2, 0, y.shape[1] - 1)] - here
            d[np.abs(d) > DROP] = 0
            high, low = np.maximum(high, d), np.minimum(low, d)
        uneven[held] = high - low
    calm = np.clip((step + .2 - (uneven - n * g.cell * slope)) / .2, 0, 1) * on
    off = apron.lies(y, calm > .5, s, step)[0] - y
    count = np.where(held, calm, 1.0)  # it ends at its wall, and does not fade out towards it
    soft = ndimage.gaussian_filter(calm * count, .8 / g.cell) / np.maximum(ndimage.gaussian_filter(count, .8 / g.cell), 1e-3)
    trust = soft * calm * np.clip((step - np.abs(off)) / .15, 0, 1)
    if not all_:
        trust = trust * ndimage.gaussian_filter(ndimage.binary_dilation(mine, iterations=round(1 / g.cell)).astype(np.float32), .8 / g.cell)
    trust = trust.astype(np.float32)
    w.ground[0] = (y + off * trust).astype(y.dtype)
    if fine := w.data.get("close"):  # nor do finer points add any
        fine["more"] = fine["more"] * (1 - np.clip(g.sample(trust, *fine["grid"].centres()), 0, 1))


def _unheld(w) -> None:
    """A ramp for lorries, a shed over the pavement or a row of bins looks like a wall to a survey (embank.py). Where the street has been laid level there it holds nothing up, and is none."""
    left = []
    for q in w.data.get("embanked") or []:
        p = np.asarray(q[0], float)
        line = shapely.LineString(p) if len(p) > 1 else None
        if line is None or q[3] or line.length < 1:
            left.append(q)
            continue
        m = np.linspace(.3, line.length - .3, max(3, int(line.length)))
        a, b = (shapely.get_coordinates(shapely.line_interpolate_point(line, m + e)) for e in (-.25, .25))
        t = (b - a) / np.maximum(np.hypot(*(b - a).T), 1e-6)[:, None]
        o, c = np.stack([-t[:, 1], t[:, 0]], 1) * 1.4, (a + b) / 2
        step = np.median(np.abs(w.height(*(c + o).T) - w.height(*(c - o).T)))
        if step > min(.3, .25 * float(np.median(np.asarray(q[1]) - np.asarray(q[2])))):
            left.append(q)
    if w.data.get("embanked"):
        w.data["embanked"] = left


def _paths(w) -> None:
    """A path across a hillside is a shelf cut into it, which a survey with a point every few metres has smoothed away."""
    out, flights = [], []
    for s in w.data["near"].get("segment", []):
        if s.props.get("class") == "steps" and s.geom.geom_type == "LineString" and 3 < s.geom.length < 140 and not surface.raised(s):
            flights.append((s, max(surface.width_of(s) / 2, 1.3) + .3))  # every step lies level, and so does what is paved beside it
            continue
        if s.props.get("class") not in ("footway", "path", "cycleway", "track", "pedestrian", "living_street") or s.props.get("subclass") in ("sidewalk", "crosswalk", "cycle_crossing") or \
                s.geom.geom_type != "LineString" or s.geom.length < 4 or surface.raised(s):
            continue
        n = max(3, int(s.geom.length / 3) + 1)
        p = shapely.get_coordinates(shapely.line_interpolate_point(s.geom, np.linspace(0, s.geom.length, n)))[:, :2]
        t = np.gradient(p, axis=0)
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        o = np.stack([-t[:, 1], t[:, 0]], 1) * 1.5
        lean = np.abs(w.height(*(p + o).T) - w.height(*(p - o).T)) / 3
        if (steep := float(np.median(lean))) > .45 and not any(r.get("value") for r in s.props.get("width_rules") or []):
            s.props["fits"] = round(min(surface.width_of(s), max(1.6, 2.6 / steep)), 2)  # out of a cliff nobody cuts more than two or three can walk on
        reach = max(surface.width_of(s) / 2, .7) + (.7 if s.props["class"] in ("footway", "cycleway", "pedestrian", "living_street") and not s.props.get("country") else .3)  # (the ground is told metre by metre: a paved walk level only as far as its edge has an edge that wavers)
        if np.quantile(lean, .8) > .14:
            out.append((s, reach))
        else:  # (a long walk through a park that follows a bank for a stretch of it is a shelf there)
            at = np.linspace(0, s.geom.length, n)
            on = ndimage.binary_dilation(ndimage.binary_opening(np.concatenate([[False], lean > .1, [False]]), np.ones(3)), np.ones(5))[1:-1]
            ends = np.flatnonzero(np.diff(np.concatenate([[0], on.astype(int), [0]])))
            out += [(replace(s, geom=ops.substring(s.geom, at[i], at[j - 1])), reach) for i, j in zip(ends[::2], ends[1::2]) if at[j - 1] - at[i] > 6 and lean[i:j].max() > .14]
    if out:
        _smooth(w, [s.geom.buffer(reach) for s, reach in out if reach - max(surface.width_of(s) / 2, .7) > .5])
        _grade(w, out, 1.3, most=2.8, slopes=True)
    if flights:
        _smooth(w, [s.geom.buffer(reach + BESIDE) for s, reach in flights])
        _grade(w, flights, 1.3, beside=BESIDE, but=[s.geom.buffer(reach + 1.3, cap_style="flat") for s, reach in out])


BESIDE = 3.5  # metres from a sidewalk or a flight of steps to a wall whose foot is at its height


def _smooth(w, shapes: list) -> None:
    """The finer survey has no say here: it is of steps, bins, parked cars and the bank behind."""
    if (fine := w.data.get("close")) and shapes:
        fine["more"] = fine["more"] * (1 - ndimage.gaussian_filter(surface.rasterize([(q, 1) for q in shapes], fine["grid"]).astype(np.float32), 1.5))


def _climbs(y: np.ndarray) -> np.ndarray:
    """The nearest heights to these that never come down."""
    kept = []
    for q in y:
        kept.append([float(q), 1])
        while len(kept) > 1 and kept[-2][0] > kept[-1][0]:
            (a, n), (b, m) = kept[-2:]
            kept[-2:] = [[(a * n + b * m) / (n + m), n + m]]
    return np.repeat([q for q, _ in kept], [n for _, n in kept])


def _beyond(w, x: np.ndarray, z: np.ndarray, to: np.ndarray, far: np.ndarray, own: float = 1.2) -> np.ndarray:
    """Which of the places in the streets `to` (some for each spot, `far` metres off) lie beyond a wall, seen from the spots x, z. A street's height ends at its wall: carried on over it, it made a dune
    of the yard below, and the wall, which held nothing up any more, was taken away (`_unheld`). What lies in the street itself is the street, though a wall of the survey's runs through it."""
    out, lines = np.zeros(far.shape, bool), embank.standing(w)
    if not lines or not len(x):
        return out
    g = w.grids[0]
    if (was := getattr(w, "_walled", None)) is None or was[0] != [id(q) for q in lines]:  # (every sort of street asks this)
        was = w._walled = [id(q) for q in lines], lines, np.sign(embank._signed(lines, g, 9.0)[0]).astype(np.int8), shapely.STRtree([shapely.LineString(q) for q in lines])
    _, _, side, walls = was
    at = lambda p, q: side[tuple(np.clip(np.floor((v - o + g.half) / g.cell).astype(int), 0, g.n - 1) for v, o in ((q, g.cz), (p, g.cx)))]
    a, b = at(x, z), at(to[..., 0], to[..., 1])
    i, j = np.nonzero((a[:, None] * b < 0) & (far > own))  # on the two sides of one, or past its end
    if len(i):
        seen = shapely.linestrings(np.stack([np.column_stack([x[i], z[i]]), to[i, j]], 1))
        out_ = np.unique(walls.query(seen, predicate="intersects")[0])
        out[i[out_], j[out_]] = True
    return out


OVER = 3.0  # metres between the heights of two streets at one spot of the map, from which on one runs over the other: they do not meet
APART = 1.5  # and between two that run side by side: one lies above the other along a wall (a lane on a quay by the Eiffel Tower sank to the road into the tunnel beside it, by up to five metres)
MOUTH, WALKED = 6, 2.2  # metres beside a broad street where a narrow one that comes into it still leans as that climbs, and what of that is its pavement


def _broader(streets: list[tuple], g) -> tuple[np.ndarray, np.ndarray]:
    """Where an alley comes into a street that climbs, the street keeps its slope and the alley's mouth is twisted to meet it: each lying level across itself, they met
    in a step as high as the street climbs in the alley's breadth. For every cell half the breadth of the two broadest streets within MOUTH, and how far off their edges are."""
    # (the broadest first, and in a second layer the broadest of the rest: an alley minds them both, or the ground makes a step where the first one's reach ends)
    broadest, off = np.zeros((2, g.n, g.n), np.float32), np.full((2, g.n, g.n), MOUTH, np.float32)
    by = {}
    for q, half in streets:
        if half > 2:
            by.setdefault(round(half * 2) / 2, []).append((q.buffer(half, cap_style="flat"), 1))
    for half in sorted(by, reverse=True):
        d = ndimage.distance_transform_edt(surface.rasterize(by[half], g) == 0) * g.cell
        first = (d < MOUTH) & (broadest[0] == 0)
        then = (d < MOUTH) & ~first & (broadest[1] == 0)
        for k, on in enumerate((first, then)):
            broadest[k][on], off[k][on] = half, d[on]
    return broadest, off


# how steeply a street may lean where another climbs across it, and where one only comes into it from the side; and how fast a lane is brought to the height of the street it meets
LEAN, SIDE, RAMP = .16, .07, .06


def _ease(t):
    t = np.clip(t, 0, 1)
    return 1 - t * t * (3 - 2 * t)


def _might(half: float, kind: str) -> float:
    """How much a street has to say in the height of what it meets: as much as it is broad. A drive has less than a street that is hardly broader: one that ran beside a street up to a yard
    two metres higher took half of the street's tar up with it (Loitzenberg; viewer/src/draft/roads-ground.ts has the same)."""
    return half * (.8 if kind == "service" else 1)


def _crossings(laid: list[tuple]) -> list[np.ndarray]:
    """Where streets meet, the ground is one plane: each leans as the other climbs. (Each lying level across itself, the corner between two that climb had half the
    height of both, and the street that ran on fell off the broad one's edge in a step.) What is narrower is then brought up or down to the broader one, over a length
    that suits the difference. `laid`: of each its points, the way to its left, its heights, half its breadth, its class. Gives new heights and, to the right and to the left, the lean."""
    drives = [half > (2 if kind == "service" else 1.7) for _, _, _, half, kind in laid]
    step = [float(np.median(np.hypot(*np.diff(p, axis=0).T))) or 1 for p, *_ in laid]
    lean = [np.zeros((2, len(y))) for _, _, y, _, _ in laid]
    up = [np.array(y, float) for _, _, y, _, _ in laid]
    which = [np.column_stack([np.full(len(q[0]), a), np.arange(len(q[0]))]) for a, q in enumerate(laid) if drives[a]]
    if len(laid) < 2 or not which:
        return up, lean
    which, tree = np.concatenate(which), spatial.cKDTree(np.concatenate([q[0] for a, q in enumerate(laid) if drives[a]]))
    meets = []
    for b, (p, *_) in enumerate(laid):
        out, last = [], {}
        for i, found in enumerate(tree.query_ball_point(p, 1.3)):
            for e in found:
                a, k = which[e]
                if a == b or abs(up[a][k] - up[b][i]) > OVER:
                    continue
                d, was = math.dist(p[i], laid[a][0][k]), last.get(a)
                if was and i - was[0] < 9:
                    if d < was[3]:
                        was[:] = [i, a, k, d]
                else:
                    last[a] = [i, a, k, d]
                    out.append(last[a])
        meets.append(out)
    rise = [np.gradient(ndimage.uniform_filter1d(y, 3, mode="nearest")) / step[a] for a, y in enumerate(up)]
    for a, (p, side, y, half, kind) in enumerate(laid):
        wants = []
        for i, b, k, _ in meets[a] if drives[a] else ():
            far = max(1, math.ceil((half + 4) / step[b]))
            for e in (-1, 1):
                if not 0 <= (to := k + e * far) < len(laid[b][0]):
                    continue
                v = laid[b][0][to] - laid[b][0][k]
                l = float(np.hypot(*v)) or 1
                cross, along = float(v @ side[i]) / l, float(v[0] * side[i][1] - v[1] * side[i][0]) / l
                if abs(cross) < .5:
                    continue
                more = ((up[b][to] - up[b][k]) / l - rise[a][i] * along) / cross
                wants.append((i, cross > 0, more * min(1, laid[b][3] / (half * .6)) * (.5 if laid[b][4] == "service" else 1), laid[b][3] + 1))
        n = np.arange(len(y))
        for right in (0, 1):
            total, share = np.zeros(len(y)), np.zeros(len(y))
            for i, s, l, long in wants:
                if s != right:
                    continue
                through = any(t != s and abs(j - i) * step[a] < 6 and m * l > 0 for j, t, m, _ in wants)
                f = _ease((np.abs(n - i) * step[a] - long) / 9)
                total += np.clip(l, *((-LEAN, LEAN) if through else (-SIDE, SIDE))) * f
                share += f
            lean[a][right] = total / np.maximum(1, share)
    trees = {}
    for b in sorted(range(len(laid)), key=lambda q: -_might(*laid[q][3:])):
        p, n = laid[b][0], len(up[b])
        total, share = np.zeros(n), np.zeros(n)
        for i, a, k, _ in meets[b]:
            q, side, _, half, _ = laid[a]
            if _might(*laid[b][3:]) >= half - .8:
                continue
            if a not in trees:
                trees[a] = spatial.cKDTree(q)
            d, c = trees[a].query(p)  # (beside which of its points: reckoned from the one where they meet, what met it in a bend climbed with the arm it doesn't touch)
            v = p - q[c]
            off, past = (v * side[c]).sum(1), (v[:, 0] * side[c, 1] - v[:, 1] * side[c, 0]) / step[a]
            tip = np.where(past < 0, c == 0, c == len(q) - 1)
            f = c + np.clip(past, *np.where(tip, [[-1], [1]], [[-.5], [.5]]))
            at = np.arange(len(up[a]))
            high = np.interp(f, at, up[a]) + np.where(off > 0, np.interp(f, at, lean[a][1]), np.interp(f, at, lean[a][0])) * off
            on = np.where(tip, np.abs(off), d) <= half + (WALKED + MOUTH) / 2
            on &= ~tip | (np.abs(past) <= 1)
            for e in (-1, 1):
                j, mouth = i, (half + MOUTH) / step[b]
                while 0 <= j < n and on[j] and (abs(high[j] - up[b][j]) <= APART or abs(j - i) <= mouth):
                    j += e
                if 0 <= j < n and on[j]:  # they run on side by side, but on two levels: it is let go where they begin to part
                    while abs(j - i) > mouth and abs(high[j - e] - up[b][j - e]) > APART / 3:
                        j -= e
                if j == i:
                    continue
                along = np.arange(i, j, e)
                more = high[j - e] - up[b][j - e]
                along = along if e > 0 else along[1:]
                total[along] += (high[along] - up[b][along]) * 50
                share[along] += 50
                far = min(40, max(8, abs(more) / RAMP))
                rest = np.arange(j, n if e > 0 else -1, e)[:int(far / step[b]) + 1]
                f = _ease((np.arange(len(rest)) + 1) * step[b] / far)
                total[rest] += more * f
                share[rest] += f
        up[b] = up[b] + total / np.maximum(1, share)
    # Two that are as broad as each other give way to neither, and one of them may have been brought to a third since: where they meet, they meet half-way. (Two that forked
    # lay a metre and a quarter apart, with a heap between them. Where the survey has more than that between two, one runs above the other along a wall.)
    for _ in range(2):
        for b, those in enumerate(meets):
            for i, a, k, _ in those if drives[b] else ():
                more = up[a][k] - up[b][i]
                if a < b or not .05 <= abs(more) <= APART or _might(*laid[b][3:]) < laid[a][3] - .8 or _might(*laid[a][3:]) < laid[b][3] - .8:
                    continue
                far = min(40, max(8, abs(more) / 2 / RAMP))
                for q, at, by in ((a, k, -more / 2), (b, i, more / 2)):
                    up[q] = up[q] + by * _ease(np.abs(np.arange(len(up[q])) - at) * step[q] / far)
    return up, lean


def _grade(w, streets: list[tuple], soft: float = 2.5, long: float = 2.5, own: float = .15, most: float = 1.6, beside: float = 0, slopes: bool = False, but: list = (), mouths: bool = False) -> None:
    """Streets climb along their length and hardly at all across it, whatever a survey makes of the foot of the walls.
    Each with how far from its middle it is level, and maybe a line beside it that has its height; `soft` metres further out the ground is its own again. `long`: how far a
    rise is drawn out, in steps of 1.5 m; `own`: how much of what the survey has across it stays; `most`: metres dug or filled;
    `slopes`: whether they may run across a hillside as steep as a wall; `beside`: how far off a wall may stand whose foot is levelled as well, where they have no `soft` as broad as a street's; `but`: what is laid level already, where those walls have no say; `mouths`: whether a narrow street that comes into a broad one gives way to it (_broader)."""
    at, up, broad, halves, mights, laid, stop = [], [], [], [], [], [], []
    tips = [(b.c[-e], float(b.y[-e]), float(np.asarray(b.half)[-e])) for b in w.data.get("bridges") or [] if b.road is not None and not b.rail for e in (0, 1)]
    tree_ = shapely.STRtree([shapely.Point(*c) for c, _, _ in tips]) if tips else None

    def decks(s, y):
        if tree_ is None or getattr(s, "props", {}).get("class") not in surface.CARRIAGE:
            return None
        more = np.zeros(len(y))
        for e in (0, -1):
            p = shapely.Point(s.geom.coords[e][:2])
            near = [(abs(tips[i][1] - y[e]), tips[i][1] - y[e]) for i in tree_.query(p, predicate="dwithin", distance=9) if math.dist(tips[i][0], p.coords[0]) < max(tips[i][2] - 1.5, 1.2)]
            if not near:
                continue
            far, off = np.arange(len(y)) * s.geom.length / max(len(y) - 1, 1), min(near)
            far = far if e == 0 else far[::-1]
            if off[0] < 1.2:
                ends_[e] = True
                t = np.clip(far / min(20, max(s.geom.length, 1)), 0, 1)
                more += off[1] * (1 - t * t * (3 - 2 * t))
            elif off[1] > 0 and s.geom.length > 16 and abs(off[1] + y[e] - (inner := float(np.interp(6, far[::e or 1], y[::e or 1])))) < 1.6:  # its last steps, as the survey has them, are down its own abutment
                ends_[e] = True
                more += np.where(far < 6, inner + (off[1] + y[e] - inner) * (1 - far / 6) - y, 0)
        return more
    for s, reach, *by in streets:
        n = max(3, round(s.geom.length / 1.5) + 1)
        brink = np.zeros(n, bool)
        p = shapely.get_coordinates(shapely.line_interpolate_point(s.geom, np.linspace(0, s.geom.length, n)))[:, :2]
        t = np.gradient(p, axis=0)
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        side = np.stack([-t[:, 1], t[:, 0]], 1)
        if by:
            y = w.height(*shapely.get_coordinates(shapely.line_interpolate_point(by[0], shapely.line_locate_point(by[0], shapely.points(p)))).T)
        else:
            y = np.array([w.height(*(p + side * o).T) for o in (-1, 0, 1)])
            brink, y = np.ptp(y, axis=0) > 1.8, np.median(y, axis=0)  # drawn along the top of a wall by a map that is a step off: the street above or the quay below?
            if slopes:  # (a wall ends after a step; a hillside goes on)
                near, far = (np.abs(w.height(*(p + side * o).T) - w.height(*(p - side * o).T)) for o in (1, 3))
                brink &= far < 2.2 * near
            if brink.all():
                continue
            if brink.any():
                y = np.interp(np.arange(n), np.flatnonzero(~brink), y[~brink])
        if slopes and n > 8:  # up a hill or down it, but not over a knob and back within a dozen metres: beside a cliff that is the cliff, which the survey has smeared over the path
            y = ndimage.grey_closing(ndimage.grey_opening(y, 9, mode="nearest"), 9, mode="nearest")
        if slopes and n > 5 and abs(y[-1] - y[0]) > .08 * s.geom.length:  # a lane that climbs goes on climbing: what comes down again by a step or so is rock beside it
            one = _climbs(y if y[-1] > y[0] else -y)
            if np.abs(np.abs(one) - np.abs(y)).max() < 1:
                y = one if y[-1] > y[0] else -one
        ends_ = {0: False, -1: False}
        if (ends := decks(s, y)) is not None:  # it comes to a bridge at the height of the deck
            y = y + ends
        m = min(n - 1, round(long * 3.2))
        y = ndimage.gaussian_filter1d(np.pad(y, m, mode="reflect", reflect_type="odd"), long)[m:-m]  # its ends stay where the next street begins
        plane = np.full((n, 4), np.nan)  # where it goes on over a bridge its ground ends: under the deck another street runs, and was heaped up to it (Washington Street under the expressway in Dumbo)
        for e, those in ((0, np.arange(n) * 2 < n), (-1, np.arange(n) * 2 >= n)):
            if ends_[e]:
                plane[those] = *p[e], *(t[e] * (1 if e else -1))
        stop.append(plane)
        at.append(p), up.append(y), broad.append(np.where(brink, -9, reach)), halves.append(np.full(n, surface.width_of(s) / 2 if mouths else 0)), mights.append(np.full(n, _might(surface.width_of(s) / 2, s.props.get("class")) if mouths else 0))
        laid.append((p, side, y, surface.width_of(s) / 2, s.props.get("class"))) if mouths else None
    if not at:
        return
    if mouths:
        up, leans = _crossings(laid)
        rises = np.concatenate([np.gradient(y) / max(math.dist(q[0][0], q[0][1]), .1) for y, q in zip(up, laid)])
        leans, sides = np.concatenate(leans, axis=1), np.concatenate([q[1] for q in laid])
    at, up, broad, stop = np.concatenate(at), np.concatenate(up), np.concatenate(broad), np.concatenate(stop)
    over = lambda i, x, z: (x[:, None] - stop[i, 0]) * stop[i, 2] + (z[:, None] - stop[i, 1]) * stop[i, 3] > .6  # (none of them past nan)
    g = w.grids[0]
    x, z = g.centres()
    near = _within(g, at, broad + soft)
    x, z = x[near], z[near]
    tree = spatial.cKDTree(at)
    d, i = tree.query(np.column_stack([x, z]), k=6, workers=-1)
    i = np.minimum(i, len(at) - 1)
    hid = _beyond(w, x, z, at[i], d) | over(i, x, z)
    k = np.where(hid, 1e-12, 1 / np.maximum(d, .3) ** 3)

    def high(i, x, z):  # there, by each of the points it is reckoned from
        if not mouths:
            return up[i]
        dx, dz = x[:, None] - at[i, 0], z[:, None] - at[i, 1]
        off, along = dx * sides[i, 0] + dz * sides[i, 1], dx * sides[i, 1] - dz * sides[i, 0]
        return up[i] + rises[i] * np.clip(along, -1.5, 1.5) + leans[(off > 0).astype(int), i] * np.clip(off, -halves[i] - MOUTH, halves[i] + MOUTH)
    halves, mights = np.concatenate(halves), np.concatenate(mights)
    target, reach = (high(i, x, z) * k).sum(1) / k.sum(1), (broad[i] * k).sum(1) / k.sum(1)
    t = np.clip((reach + soft - np.where(hid, np.inf, d).min(1)) / soft, 0, 1)
    if mouths:
        wide, off = (q[:, near] for q in _broader([(s.geom, surface.width_of(s) / 2) for s, *_ in streets], g))
        here = np.flatnonzero((mights[i] < wide[0][:, None] - .8).any(1))
        for a in range(0, len(here), 40000):  # (of so many points some are the broad street's)
            c = here[a:a + 40000]
            d, i = tree.query(np.column_stack([x[c], z[c]]), k=min(60, len(at)), workers=-1)
            say = np.ones(i.shape)
            for q in (0, 1):
                f = np.clip((off[q][c, None] - WALKED) / (MOUTH - WALKED), 0, 1)
                say *= np.where(mights[i] < wide[q][c, None] - .8, f * f * (3 - 2 * f), 1)
            hid = _beyond(w, x[c], z[c], at[i], d) | over(i, x[c], z[c])
            reached = np.where(hid, 0, np.clip((broad[i] + soft - d) / soft, 0, 1))
            k = np.where(hid, 1e-12, np.maximum(reached, 1e-6)) / np.maximum(d, .3) ** 3
            # (what gives way is reckoned by itself and shaded into the other: weighed together, whichever ran nearer won, and there was a step)
            leads, gives = k * (say > .999), k * say * (say <= .999)
            y = high(i, x[c], z[c])
            first, low = ((y * v).sum(1) / np.maximum(v.sum(1), 1e-12) for v in (leads, gives))
            told = np.where((leads * (reached > 0)).any(1), np.where(gives > 0, say * (reached > 0), 0).max(1), 1)
            told = np.where((gives > 0).any(1), told, 0)
            target[c], t[c] = first + (low - first) * told, reached.max(1)
    more = target - w.ground[0][near]
    keep = np.clip(more * own, -.15, .15)
    level = np.clip((most * 2.5 - np.abs(more)) / 2, 0, 1)  # farther off than that it is another street, or the river
    w.ground[0][near] += (np.clip(more - keep, -most, most) * t * t * (3 - 2 * t) * level).astype(w.ground[0].dtype)
    # and on out to the walls that line it, where a survey takes steps, stalls and the foot of a front for a bank of earth
    from . import things
    told = [hull for hull, _, part in things.grounds(w) if not part]  # (what a place tells stands on ground of its own: the base of a lost statue is no front to bring the street up to)
    walls = [(q, 1) for f in w.data["near"].get("building", []) if not f.props.get("is_underground") and not any(hull.contains(f.geom.centroid) for hull in told) for q in (f.geom.buffer(2.6).difference(f.geom.buffer(-2)),) if not q.is_empty]
    if not walls or (soft < 2 and not beside):
        return
    foot = surface.rasterize(walls, g) > 0
    if but:
        foot &= surface.rasterize([(q, 1) for q in but], g) == 0
    x, z = (q[foot] for q in g.centres())
    d, i = tree.query(np.column_stack([x, z]), k=6, workers=-1)
    i = np.minimum(i, len(at) - 1)
    hid = _beyond(w, x, z, at[i], d) | over(i, x, z)
    k, first = np.where(hid, 1e-12, 1 / np.maximum(d, .3) ** 3), np.where(hid, np.inf, d).argmin(1)[:, None]
    level = (up[i] * k).sum(1) / k.sum(1)
    far = np.clip((broad[np.take_along_axis(i, first, 1)[:, 0]] + (beside + 2 if beside else 7.5) - np.take_along_axis(np.where(hid, np.inf, d), first, 1)[:, 0]) / 2, 0, 1)
    lift = np.zeros(w.ground[0].shape, np.float32)
    for turn in range(3 if beside else 1):  # what is smoothed takes a few turns to come down
        more = level - w.ground[0][foot]
        if not turn:
            t = far * np.clip((2.4 - np.abs(more)) / .5, 0, 1)
        lift[foot] = (more - np.clip(more * .15, -.15, .15)) * t
        w.ground[0] += ndimage.gaussian_filter(lift, .8 / g.cell).astype(w.ground[0].dtype)
    if beside and (fine := w.data.get("close")):
        lift[:] = 0
        lift[foot] = t
        fine["more"] = fine["more"] * (1 - np.clip(g.sample(ndimage.gaussian_filter(lift, .5 / g.cell), *fine["grid"].centres()), 0, 1))


def even(w, points: np.ndarray, runs: list) -> None:
    """A sidewalk lies level with the foot of its own kerb, however broad it is: what a survey has there of the bank behind it begins at its far side."""
    out = []
    for r in runs:
        k = points[r[0]:r[0] + r[1]].astype(float)
        on = (k[:, 4] > .9) & (k[:, 10] > .05) & (k[:, 10] < LOW - .02)
        for a, b in zip(*(np.flatnonzero(np.diff(np.concatenate([[0], on, [0]])) == q) for q in (1, -1))):
            wide = np.minimum(k[a:b, 4], 5)
            mid = shapely.LineString(k[a:b, :2] + k[a:b, 2:4] * wide[:, None] / 2) if b - a > 2 else None
            if mid is not None and mid.length > 6:
                out.append((SimpleNamespace(geom=mid), float(np.median(wide)) / 2 + .2, shapely.LineString(k[a:b, :2] - k[a:b, 2:4] * .4)))
    _smooth(w, [q.geom.buffer(reach + .3) for q, reach, _ in out])
    _grade(w, out, .9, 1.8, most=2.8, beside=BESIDE)


def _bed_kept(w, was: np.ndarray) -> None:
    """A street by a river is laid level on its own side of the wall: where its pavement reaches over the water, the river's bed came up with it as humps of gravel."""
    if (wet := (w.data.get("wet") or {}).get(0)) is not None and wet.any():
        w.ground[0] = np.where(wet, np.minimum(w.ground[0], was), w.ground[0]).astype(was.dtype)


def _lonely(s, houses) -> bool:
    """Whether fewer than two houses stand by most of a road: a highway past a village has no pavement."""
    at = shapely.line_interpolate_point(s.geom, np.linspace(0, s.geom.length, max(3, int(s.geom.length / 10))))
    return houses is None or np.median(np.bincount(houses.query(at, predicate="dwithin", distance=22)[0], minlength=len(at))) < 2


def sections(w, plan: Plan) -> None:
    """What every street holds from kerb to kerb (lanes.py), kept in its properties for the paint and the traffic."""
    t, kerbed, small = strips.traffic(w), {id(s) for s in plan.kerbed}, embank.village(w)
    houses = shapely.STRtree(plan.houses) if plan.houses else None
    for s in plan.roads:
        u = _seed(s)
        town = id(s) in kerbed or not s.props.get("country")
        s.props["walked"] = id(s) in kerbed and s.props.get("lawn") is None and not (small and s.props["class"] in BIG and _lonely(s, houses))
        s.props["section"] = strips.section(s, t, town, lambda n: (u * (7.31 + 3.77 * n) + .137 * n) % 1)


def _inlaid(w, found: list) -> list[tuple]:
    """A way of other stone across a square, or a lawn on it, as somebody has told it: it is cut out of the square, and laid as told."""
    parts = lambda g: [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and p.area > 1]
    for q in w.data.get("grounds") or []:
        kind = TAR if q["laid"] == "asphalt" else MAPPED.get(q["laid"])
        bare = kind is None and q["laid"] in ("gravel", "dirt", "sand", "grass", "rock")  # a lawn on a square: no stone lies under it
        if kind is None and not bare or not (on := [g for g, _ in found if g.intersects(q["geom"])]):
            continue
        found = [(p, k) for g, k in found for p in (parts(g.difference(q["geom"])) if g.intersects(q["geom"]) else [g])] + ([] if bare else [(p, kind) for p in parts(shapely.union_all(on).intersection(q["geom"]))])
    return found


def walks(w, plan: Plan, found: list) -> list[tuple]:
    """Footpaths of brick, slabs or concrete, and what somebody has told of the ground: (outline, laid with), none over another."""
    h, out, bond = habit(w), [], w.fact("walk.bond") if hasattr(w, "fact") else None
    for q in w.data.get("grounds") or []:
        kind = TAR if q["laid"] == "asphalt" else MAPPED.get(q["laid"])
        if kind is not None:
            out.append((q["geom"], kind))
    paths = []
    for s in w.data["near"].get("segment", []):
        s.props.pop("walk", None)
        if s.props.get("class") != "footway" or s.props.get("subclass") in ("sidewalk", "crosswalk") or s.props.get("country") or surface.raised(s) or s.geom.geom_type != "LineString":
            continue
        s.props["walk"], wide = True, max(surface.width_of(s), 1.5)
        for line, said in surface.pieces(s, {"paved", *LAID, *LOOSE}):
            if said in LOOSE or line.geom_type != "LineString" or line.length < .5:
                continue
            kind = said_to_be(said, h) if said in LAID else _pick(h.walk, _seed(s))
            if kind == BLOCKS and bond is not None and bond.value == "herringbone":
                kind = HERRING
            # in stretches that are next to straight, so that its joints lie across it
            at, part = shapely.get_coordinates(line.simplify(.12))[:, :2], []
            for p in at:
                if len(part) > 1:
                    a, b = part[-1] - part[0], p - part[-1]
                    if abs(math.remainder(math.atan2(b[1], b[0]) - math.atan2(a[1], a[0]), 2 * math.pi)) > .2:
                        paths.append((kind == CONCRETE, kind, np.array(part), wide))
                        part = [part[-1]]
                part.append(p)
            if len(part) > 1:
                paths.append((kind == CONCRETE, kind, np.array(part), wide))
    for _, kind, part, wide in sorted(paths, key=lambda q: q[0]):  # brick runs on over a plain path that crosses it
        out.append((shapely.LineString(part).buffer(wide / 2, cap_style="square", join_style="mitre"), kind))
    return squares.apart([(shapely.make_valid(g.intersection(plan.box)), k) for g, k in out], [plan.asphalt, *plan.houses, *(g for g, _ in found)])


def _one_floor(w, k: np.ndarray, grid, least: float = 30.0) -> None:
    """A few paces of a footpath with paved ground all round are no path any more, but part of that floor, and are given up for it to be laid like the rest. Else a lone patch of
    pale flags lay in the dark cobbles before the Colosseum."""
    few = [g for g in w.data.get("walks") or [] if 0 < g.area < least]
    if not few or not w.data.get("squares"):
        return
    stone, made = (np.isin(k, q).astype(np.float32) for q in ((surface.PAVING, surface.COBBLE), apron.MADE))
    gone = []
    for g in few:
        at = shapely.get_coordinates(shapely.segmentize(g.buffer(1.0).exterior, .5))
        if grid.sample(stone, *at.T).mean() > .6 and grid.sample(made, *at.T).mean() > .85:
            gone.append(g)
    if not gone:
        return
    lost = {id(g) for g in gone}
    w.data["walks"], w.data["paved"] = ([g for g in w.data[n] if id(g) not in lost] for n in ("walks", "paved"))
    P, tri = w.data["squares"]
    shape, tri = np.shape(tri), np.asarray(tri).reshape(-1, 3)
    at = shapely.points(np.asarray(P, float)[tri][:, :, :2].mean(1))
    hit = np.zeros(len(tri), bool)
    hit[shapely.STRtree(at).query(gone, predicate="contains")[1]] = True
    w.data["squares"] = P, tri[~hit].reshape(-1, *shape[1:])


def trodden(w) -> list[tuple]:
    """Lines no trunk stands on, as `trees.off_road` takes them: a park's walks went round the tree or the tree was felled, where the laser only saw a crown. The rows along a street have pits in its pavement."""
    return [(s.geom, max(surface.width_of(s), 1.5) / 2 + .15) for s in w.data["near"].get("segment", []) if s.props.get("class") in ("footway", "cycleway") and s.props.get("subclass") not in ("sidewalk", "crosswalk")
            and not s.props.get("country") and not surface.raised(s) and s.geom.geom_type == "LineString" and s.geom.length > 2]


def from_orbit(w, found: list) -> None:
    """The colour of the great open places as the satellite measured it, instead of what the country's are like: Delft's market is gray, though the Dutch lay red bricks,
    and Siena's is brick. A dot of its picture is ten metres wide, so only what lies well clear of the houses counts, no lawn or crown, and of the rest
    the lighter half, for the other lies in some house's shade."""
    w.data["seen_stone"], w.data["town_stone"] = [], None
    sat, g = (w.data.get("sats") or [None])[0], w.grids[0]
    if sat is None or not found:
        return
    n = sat.shape[0]
    for q in getattr(p := shapely.union_all([shapely.make_valid(q).buffer(.4) for q in found]), "geoms", [p]):
        core = q.buffer(-5)
        if core.area < 400:
            continue
        on = surface.rasterize([(core, 1)], replace(g, n=n)) > 0
        c = sat[on].astype(float)
        c = c[(c[:, 1] < 1.04 * c[:, 0]) & (c.sum(1) > .2)]
        if len(c) * (2 * g.half / n) ** 2 < max(400, .4 * core.area):
            continue
        light = c.sum(1)
        w.data["seen_stone"].append((core.buffer(7).intersection(q), tuple(float(v) for v in np.clip(np.median(c[light >= np.median(light)], 0), .04, .55))))
    much = [q.area for q, _ in w.data["seen_stone"]]
    if sum(much) > 1500:
        w.data["town_stone"] = tuple(float(v) for v in np.average([c for _, c in w.data["seen_stone"]], axis=0, weights=much))
    if much:
        w.note("colour of the squares", "surveyed", "Sentinel-2", f"{len(much)} wide enough for the satellite to see their stones")


def _unbricked(w, found: list) -> list:
    """No bricks where the satellite sees none, in a country that lays them everywhere: Delft's market is of small gray stones."""
    gray = [g for g, c in w.data["seen_stone"] if c[0] < 1.3 * c[1]]
    return [(g, SETTS if k == BLOCKS and any(q.contains(g.representative_point()) for q in gray) else k) for g, k in found]


def town(w, h: Habit) -> tuple:
    """The colour of the stone that streets and squares for walking are laid with: a town buys it from one quarry, and a seam between two grays down the middle of a square is nobody's."""
    if w.data.get("town_stone"):
        return w.data["town_stone"]
    at = getattr(w, "frame", None)
    return h.tint[int((abs(at.lat) * 61.7 + abs(at.lon) * 37.3) % 1 * len(h.tint))] if at is not None else h.tint[0]


def _stone(w, plan: Plan | None = None):
    """What open places are laid with here where the map does not say, in which colour, and the habits of the country."""
    h = habit(w)
    luck = lambda x, z: (abs(x) * .0137 + abs(z) * .0291) % 1
    of = w.fact("walk.blocks") if hasattr(w, "fact") else None  # somebody has seen the colour of the bricks they walk on here
    blocks = tuple(fa.linear(of.value)) if of else None
    told = [(q["geom"], tuple(fa.linear(q["colour"]))) for q in w.data.get("grounds") or [] if q["colour"]]

    court = eastern.court(w)  # the ground of an old palace

    def tint(laid, x, z):
        for g, c in told:
            if g.contains(shapely.Point(x, z)):
                return c
        if court is not None and court.contains(shapely.Point(x, z)):
            return OLD_BRICK
        if laid in (BLOCKS, HERRING) and blocks:
            return blocks
        for g, c in w.data.get("seen_stone") or ():
            if g.contains(shapely.Point(x, z)):
                return c
        if laid in (BLOCKS, HERRING) and ours:
            return BRICK
        return _hue(h, laid) or (h.slab if laid == SLABS and h.slab else town(w, h))
    small = w.place.get("cc") in surface.SMALL_STONES
    ours = w.place.get("cc") in STREET  # where the picture from the air tells brick from all else

    def pick(place):
        c = place.representative_point()
        if court is not None and court.contains(c):
            return BLOCKS
        if small:
            return SETTS
        if ours and plan is not None:
            return BLOCKS if _brick(w, plan, place) else _pick([q for q in h.foot if q[0] not in (TAR, BLOCKS, COBBLES)] or [(CONCRETE, 1)], luck(c.x, c.y))
        return _pick([q for q in h.foot if q[0] not in (TAR, COBBLES)] or h.foot, luck(c.x, c.y))  # (the squares of a cobbled town were what it had slabs for)

    pick.sees = ours and plan is not None or court is not None  # it knows each piece for itself
    return pick, tint, h


def seen(w, points: np.ndarray, runs: list, tint) -> tuple[np.ndarray, list]:
    """The pavements along the kerbs, cut in pieces where somebody has seen the ground laid with something else right up to the kerb."""
    told = [(q["geom"], TAR if q["laid"] == "asphalt" else MAPPED.get(q["laid"])) for q in w.data.get("grounds") or []]
    told = [q for q in told if q[1] is not None]
    if not told or not len(points):
        return points, runs
    out, P, at = [], [], 0
    for r in runs:
        p = points[r[0]:r[0] + r[1]]
        mid, now = p[:, :2] + p[:, 2:4] * p[:, 4:5] / 2, np.full(len(p), -1)
        for i, (g, _) in enumerate(told):
            now[shapely.contains_xy(g, *mid.T)] = i
        cut = [0, *(np.flatnonzero(np.diff(now)) + 1), len(p) - 1]
        for a, b in zip(cut, cut[1:]):
            if b > a:
                i = now[a]
                out.append([at, b - a + 1, *(r[2:] if i < 0 else [told[i][1], *tint(told[i][1], *mid[(a + b) // 2]), *r[6:]])])
                P.append(p[a:b + 1])  # each piece has its own points, the last of one lying on the first of the next
                at += b - a + 1
    return np.concatenate(P), out


def border(w, points: np.ndarray, runs: list, open_: list, tint) -> tuple[np.ndarray, list]:
    """An open place beside a street ends at the kerb and not over it: there its own stone lies along the kerb as a border, as broad as a
    ramp needs. `open_`: (polygon, what it is laid with)."""
    if not len(points) or not open_:
        return points, runs
    tree, P, out, count = shapely.STRtree([g for g, _ in open_]), [], [], 0
    for r in runs:
        k = points[r[0]:r[0] + r[1]]
        own = np.full(len(k), -1)
        a, b = tree.query(shapely.points((k[:, :2] + k[:, 2:4] * .8).astype(float)), predicate="intersects")
        own[a] = b
        own[k[:, 5] > LOW - .02] = -1  # a bed's wall
        cuts = [0, *(np.flatnonzero(np.diff(own)) + 1), len(k)]
        for i in range(len(cuts) - 2, 0, -1):  # nothing shorter than three points stands by itself
            if cuts[i + 1] - cuts[i] < 3 or cuts[i] - cuts[i - 1] < 3:
                del cuts[i]
        for a, b in zip(cuts, cuts[1:]):
            mine, q, s = int(np.bincount(own[a:b] + 1).argmax()) - 1, k[a:min(b + 1, len(k))].copy(), list(r)
            if mine >= 0:
                g, s[2] = open_[mine]
                s[3:6] = tint(s[2], *g.centroid.coords[0])
                far = q[:, 4] > BORDER
                q[far, 4], q[far, 7] = BORDER, 2
            s[0], s[1] = count, len(q)
            P.append(q)
            out.append(s)
            count += len(q)
    return np.concatenate(P), out


def join(w, laid: list) -> None:
    """A pavement goes on level where a square or a yard lies behind it: its last number but the slabs' says 2 there, and it reaches it."""
    k = w.data.get("kerbs")
    if k is None or not len(k) or not laid:
        return
    tree, p = shapely.STRtree(laid), np.arange(len(k))[(k[:, 7] < .5) & (k[:, 10] > .05) & (k[:, 10] < LOW - .02)]
    if not len(p):
        return
    ends = k[p, :2] + k[p, 2:4] * (k[p, 4:5] - .3)
    rays = shapely.linestrings(np.stack([ends, ends + k[p, 2:4] * 1.2], 1).astype(float))
    a, b = tree.query(rays, predicate="intersects")
    d = np.full(len(p), np.inf)
    np.fmin.at(d, a, shapely.distance(shapely.points(ends[a].astype(float)), shapely.intersection(rays[a], np.asarray(laid, object)[b])))
    near = np.isfinite(d)
    k[p[near], 4] = np.maximum(k[p[near], 4], k[p[near], 4] - .3 + d[near] + .1)
    k[p[near], 7] = 2


def _streets(w, runs: list, first: int) -> list[tuple]:
    """The streets for walking, laid from wall to wall, as `squares.lay` keeps what it has laid: (outline, which way the courses run, where the first joint is, what it is laid with, its colour)."""
    out = []
    for r in runs:
        if r[0] >= first and r[2] != TAR and (k := w.data["kerbs"][r[0]:r[0] + r[1]].astype(float))[:, 8].max() < 7:
            q = np.vstack([k[:, :2], (k[:, :2] + k[:, 2:4] * k[:, 4:5])[::-1]])
            mid = k[len(k) // 2]
            out += [(g, float(mid[8]), float(mid[9]), r[2], tuple(r[3:6])) for g in getattr(shapely.Polygon(q).buffer(0), "geoms", [shapely.Polygon(q).buffer(0)]) if g.area > 1]
    return out


def _slips(w, left: list) -> set:
    """Which yards are the slip of a harbour, where boats are hauled out: it slopes to the sea, and is poured in one piece. Laid with slabs it looked like a net thrown over a rock."""
    sea = (w.data.get("sea") or {}).get(0)
    if sea is None or not sea.any() or not left:
        return set()
    g, out = w.grids[0], set()
    far = ndimage.distance_transform_edt(~sea) * g.cell
    lean = np.hypot(*np.gradient(ndimage.gaussian_filter(w.ground[0], 2 / g.cell), g.cell))
    for i, q in enumerate(left):
        on = surface.rasterize([(q, 1)], g) > 0
        if on.any() and far[on].min() < 25 and np.median(lean[on]) > .07:
            out.add(i)
    return out


def _loose(w, k: np.ndarray, grid, left: list) -> tuple[np.ndarray, list]:
    """Where nobody lives nobody lays stone: bare ground by a highway, which from space is as pale as a pavement, is gravel, and so is a village's strip along its road.
    The ground's classes with that in them, and the yards that are left."""
    walls = [f.geom for f in w.data["near"].get("building", []) if not f.props.get("is_underground") and f.geom.geom_type in ("Polygon", "MultiPolygon") and f.geom.area > 40]
    walls, laid = shapely.STRtree(walls), shapely.STRtree([*(w.data.get("open") or []), *(w.data.get("sidewalks") or [])])
    tar, small, loose = w.data["paved"][0], embank.village(w), []
    for i, g in enumerate(left):
        if len(laid.query(g, predicate="dwithin", distance=1)):
            continue
        strip = small and 2 * g.area / max(g.length, 1) < 3.5 and g.boundary.intersection(tar.buffer(1.5)).length > .3 * g.length
        if strip or not len(walls.query(g, predicate="dwithin", distance=20)):
            loose.append(i)
    if not loose:
        return k, left
    on = surface.rasterize([(left[i], 1) for i in loose], grid, all_touched=True) > 0
    return np.where(on & np.isin(k, (surface.PAVING, surface.COBBLE)), surface.GRAVEL, k).astype(k.dtype), [g for i, g in enumerate(left) if i not in set(loose)]


def _bare(w, k: np.ndarray, grid) -> np.ndarray:
    """The verge of a highway past a village is gravel, where `kerbs` has laid no pavement."""
    if not embank.village(w):
        return k
    houses = shapely.STRtree([f.geom for f in w.data["near"].get("building", []) if not f.props.get("is_underground")])
    spots = []
    for s in w.data["near"].get("segment", []):
        if s.props.get("class") in BIG and s.geom.geom_type == "LineString" and s.geom.length > 1 and not surface.raised(s):
            at = shapely.line_interpolate_point(s.geom, np.arange(0, s.geom.length + 2, 4))
            far = surface.width_of(s) / 2
            lone = np.bincount(houses.query(at, predicate="dwithin", distance=22 + far)[0], minlength=len(at)) < 2
            spots += [(q, 1) for q in shapely.buffer(at[lone], far + 3.6)]
    if not spots:
        return k
    laid = [q for q in w.data["paved"][1:] if not q.is_empty]
    verge = (surface.rasterize(spots, grid) > 0) & (k == surface.PAVING)
    return np.where(verge & ~(surface.rasterize([(q, 1) for q in laid], grid) > 0) if laid else verge, surface.GRAVEL, k).astype(k.dtype)


def _to_the_edge(w, k: np.ndarray, grid, left: list) -> tuple[np.ndarray, list, list]:
    """A court of gravel lies up to the pavement it was strewn beside. What a picture from space, with a point every ten metres, has between the two is neither of them, and becomes gravel.
    The classes, the yards that are left, and the lines where gravel and stone meet."""
    grit = k == surface.GRAVEL
    if not grit.any():
        return k, left, []
    firm = [q for q in [*w.data["paved"], *(q[0] for q in w.data.get("manners") or [])] if not q.is_empty]
    rims = [shapely.points(_spots(g.exterior, np.arange(0, g.exterior.length, .5))) for g in left]
    whose, beside = np.repeat(np.arange(len(left)), [len(r) for r in rims]), np.zeros(sum(map(len, rims)), bool)
    if len(whose):  # (the pavements are asked which points lie by them, not each point which pavement: a tenth of the time)
        beside[shapely.STRtree(np.concatenate(rims)).query(firm, predicate="dwithin", distance=.6)[1]] = True
    on = lambda some, **more: surface.rasterize([(q, 1) for q in some], grid, **more) > 0 if len(some) else np.zeros(k.shape, bool)
    reach, keep = ndimage.binary_dilation(grit, iterations=round(1.5 / grid.cell)), []
    for i, (g, rim) in enumerate(zip(left, rims)):
        x, z = shapely.get_coordinates(rim).T
        loose = reach[tuple(np.clip(((v - c + grid.half) / grid.cell).astype(int), 0, grid.n - 1) for v, c in ((z, grid.cz), (x, grid.cx)))].mean()
        hard = beside[whose == i].mean()
        if 2 * g.area / g.length < 5 and loose > .25 and hard > .25 and g.area < 400:
            k = np.where(on([g], all_touched=True) & np.isin(k, (surface.PAVING, surface.COBBLE)), surface.GRAVEL, k).astype(k.dtype)
        else:
            keep.append(g)
    laid = on(firm + keep)
    raw = np.isin(k, (surface.PAVING, surface.COBBLE)) & ~laid  # and the scraps that were too small to lay
    at, count = ndimage.label(raw)
    if count:
        size = np.bincount(at.ravel(), minlength=count + 1) * grid.cell ** 2
        by = np.bincount((at * ndimage.binary_dilation(k == surface.GRAVEL, iterations=2)).ravel(), minlength=count + 1)
        some = (size < 60) & (by > 0)
        some[0] = False
        k = np.where(some[at], surface.GRAVEL, k).astype(k.dtype)
    # where the two meet lies a row of stones on edge
    grit = ndimage.binary_opening(k == surface.GRAVEL, iterations=2)
    lines = []
    for g in [q for q in [*w.data["paved"][1:], *(q[0] for q in w.data.get("manners") or []), *keep] if q.geom_type == "Polygon" and not q.is_empty]:  # (a street has its kerb)
        ring = g.exterior.simplify(.06)
        for a, b in zip(ring.coords[:-1], ring.coords[1:]):
            a, b = np.array(a[:2]), np.array(b[:2])
            long = float(np.hypot(*(b - a)))
            if long < 2:
                continue
            m = np.arange(.25, long, .5)
            t = (b - a) / long
            out = np.array([t[1], -t[0]]) * (1 if ring.is_ccw else -1)
            p = a + t * m[:, None] + out * 1.1
            i, j = ((p[:, q] - c + grid.half) // grid.cell for q, c in ((1, grid.cz), (0, grid.cx)))
            good = (i >= 0) & (j >= 0) & (i < grid.n) & (j < grid.n)
            good[good] = grit[i[good].astype(int), j[good].astype(int)]
            good = ndimage.binary_opening(ndimage.binary_closing(np.pad(good, 6), iterations=4), iterations=3)[6:-6]
            e = np.flatnonzero(np.diff(np.concatenate([[0], good.astype(int), [0]])))
            lines += [shapely.LineString([a + t * max(m[u] - .25, 0) + out * squares.EDGE / 2, a + t * min(m[v - 1] + .25, long) + out * squares.EDGE / 2]) for u, v in zip(e[::2], e[1::2])]
    if lines:  # it goes on for a step under the stone, whose own color would show through beside it
        rows = surface.rasterize([(q.buffer(1.5), 1) for q in lines], grid) > 0
        k = np.where(rows & ndimage.binary_dilation(k == surface.GRAVEL, iterations=3) & np.isin(k, (surface.PAVING, surface.COBBLE)), surface.GRAVEL, k).astype(k.dtype)
    return k, keep, lines


def yards(w, k: np.ndarray, grid) -> np.ndarray:
    """Lays what the ground's classes say is paved and the map has no outline for. Gives the classes back, tidied."""
    if "paved" not in w.data:
        return k
    _one_floor(w, k, grid)
    k, left = squares.rest(w, _bare(w, k, grid), grid)
    steps = [s.geom.buffer(max(surface.width_of(s) / 2, 1.3) + .1, cap_style="flat") for s in w.data["near"].get("segment", []) if s.props.get("class") == "steps" and s.geom.geom_type == "LineString" and not surface.raised(s)]
    left = [g for g, _ in squares.apart([(g, 0) for g in left], ledges(w) + steps)]  # (no sheet of slabs climbs over a flight of steps)
    k, left = _loose(w, k, grid, left)
    k, left, hems = _to_the_edge(w, k, grid, left)
    k = squares.scraps(k, grid, [q for q in w.data["paved"] if not q.is_empty] + left)
    if left:  # paviors laid these too
        g = w.grids[0]
        on = [surface.rasterize([(q, 1) for q in some if not q.is_empty], g) > 0 for some in (left, [*w.data["paved"], *left])]
        if (told := w.data.get("floored")) is not None:  # (under a floor of a place's own the ground is out of sight)
            on = [q & ~told for q in on]
        if on[0].shape == w.ground[0].shape:
            _true(w, on[1], on[0])
    _, tint, h = _stone(w)
    laid = [q for q in h.foot if q[0] == SETTS and embank.village(w)] or [q for q in h.walk if q[0] != TAR] + [q for q in h.foot if q[0] == STONE] or [(CONCRETE, 1)]
    houses = [q for f in w.data["near"].get("building", []) if not f.props.get("is_underground") for q in getattr(f.geom, "geoms", [f.geom]) if q.geom_type == "Polygon" and q.area > 12]
    ramps_, court = _slips(w, left), eastern.court(w)
    beside, seen_ = [q for q in w.data.pop("manners", None) or [] if q[3] != TAR], [q["geom"] for q in w.data.get("grounds") or []]
    like = {i: q for i, g in enumerate(left) if i not in ramps_ and not any(t.intersects(g) for t in seen_) and (q := squares.goes_on(g, beside)) is not None}
    w.data["manners"] = beside
    kinds = squares.as_beside(left, beside, lambda i, g: _pick(laid, (abs(g.centroid.x) * .0173 + abs(g.centroid.y) * .0237) % 1))
    kinds = [CONCRETE if i in ramps_ else BLOCKS if court is not None and court.contains(g.representative_point()) else k for i, (g, k) in enumerate(zip(left, kinds))]
    squares.lay(w, houses, list(zip(left, kinds)), tint, h.high, poured=ramps_, like=like, edge=tuple(v * .8 for v in h.kerb))
    if hems := [(hems[i], p) for i, p in squares.free_of([q.buffer(squares.EDGE / 2, cap_style="flat") for q in hems], w.data["paved"] + left)]:
        squares.lay(w, houses, [(p, CONCRETE) for _, p in hems], lambda *_: tuple(v * .8 for v in h.kerb), h.high, along=[q for q, _ in hems])
    w.data.pop("manners", None)
    join(w, left)
    if w.data.get("squares"):
        w.note("squares and yards", "inferred", "Overture Maps, WorldCover", f"{len(w.data['open'])} with an outline on the map, {len(left)} traced from the ground; the stone is what such places are laid with there unless the map says, its courses set to the longest front")
    return k


def out_of_water(w, deep: float = .7, long: float = 3.0) -> None:
    """The map draws walks along a quay a few metres out in the river, and streets under a bridge's own line. No way runs on the
    bottom: what lies `deep` under water for more than `long` metres ends at the bank. (A ford is shallower, and a pier is no water.)"""
    wet, level = (w.data.get("wet") or {}).get(0), (w.data.get("water_level") or [None])[0]
    if wet is None or level is None or not wet.any():
        return
    g, near = w.grids[0], w.data["near"]
    under = np.where(wet, np.nan_to_num(level - w.ground[0]), 0).astype(np.float32)
    piers = [f.geom.buffer((f.props.get("half") or 1.5) + 1.5) for f in near.get("infrastructure", []) if f.props.get("class") in ("pier", "dock", "quay", "breakwater", "boardwalk")]
    piers += [shapely.LineString(np.asarray(q["line"], float)[:, :2]).buffer(3) for q in w.data.get("piers") or [] if len(q["line"]) > 1]
    piers, box = shapely.union_all(piers) if piers else None, shapely.box(g.cx - g.half + 1, g.cz - g.half + 1, g.cx + g.half - 1, g.cz + g.half - 1)
    kept = []
    for s in near.get("segment", []):
        if s.props.get("subtype") != "road" or s.geom.geom_type != "LineString" or surface.raised(s) or not s.geom.intersects(box):
            kept.append(s)
            continue
        n = max(2, int(math.ceil(s.geom.length)) + 1)
        at = np.linspace(0, s.geom.length, n)
        q = shapely.line_interpolate_point(s.geom, at)
        x, z = shapely.get_x(q), shapely.get_y(q)
        down = (g.sample(under, x, z) > deep) & shapely.contains_xy(box, x, z)
        if piers is not None and down.any():
            down &= ~shapely.contains_xy(piers, x, z)
        ends = np.flatnonzero(np.diff(np.concatenate([[0], down.astype(int), [0]])))
        runs = [(at[a], at[b - 1]) for a, b in zip(ends[::2], ends[1::2]) if at[b - 1] - at[a] > long]
        if not runs:
            kept.append(s)
            continue
        cuts = [0.0, *(t for r in runs for t in r), s.geom.length]
        kept += [replace(s, geom=ops.substring(s.geom, a, b)) for a, b in zip(cuts[::2], cuts[1::2]) if b - a > 2]
    near["segment"] = kept


def lay(w) -> None:
    """Work both out: w.data gets `kerbs`, `kerb_runs`, `paint` and the rounded `corners` that are road and not pavement."""
    w.data.pop("corners", None)
    out_of_water(w)
    basins.bridged(w)
    suburb.find(w)
    plan = Plan(w)
    before = w.ground[0].copy()
    level(w, plan)
    _bed_kept(w, before)
    if w.data.get("bridges"):  # the street comes up to the deck, and goes no farther
        bridges.dig(w, w.data["bridges"])
        joins.lay(w)
        rampart.lay(w)
    ledge.lay(w, before)
    _unheld(w)
    embank.sharp(w)  # (the fine edge of a wall was reckoned from the ground as it was before: a kerb climbed it by half a man's height)
    strips = embank.brinks(w, [(q.geom, surface.width_of(q) / 2) for q in {id(q): q for q in [q for q, _ in unkerbed(w, plan)] + [q for q in w.data["near"].get("segment", []) if q.props.get("class") in ("pedestrian", "living_street") and
                                                                           q.geom.geom_type == "LineString" and not surface.raised(q) and not q.props.get("country")]}.values()])
    sections(w, plan)
    w.data.pop("setts", None)
    w.data["laid"] = [(q, surface.PAVING) for q in strips]  # ground that is paved now, whatever the picture from space made of it
    points, runs = kerbs(w, plan)
    stone, tint, h = _stone(w, plan)
    found = squares.find(w, plan, {k: said_to_be(k, h) for k in MAPPED if k != "paving_stones" or w.place.get("cc") not in STREET}, stone)
    found = _inlaid(w, found)
    points, runs = border(w, points, runs, found, tint)
    if found and runs:
        edge = shapely.union_all([shapely.Polygon(np.concatenate([k[:, :2], (k[:, :2] + k[:, 2:4] * np.maximum(k[:, 4:5] - .06, .1))[::-1]])).buffer(0) for k in (points[r[0]:r[0] + r[1]].astype(float) for r in runs)])
        found = [(p, k) for g, k in found for q in [g.difference(edge)] for p in getattr(q, "geoms", [q]) if p.geom_type == "Polygon" and p.area > 4]
    from_orbit(w, [g for g, _ in found])
    if h.brick:
        found = _unbricked(w, found)
    if lots := squares.aprons(w, plan):
        found = [(g, CONCRETE) for g in lots] + [(p, k) for g, k in found for p in getattr(g.difference(shapely.union_all(lots)), "geoms", [g.difference(shapely.union_all(lots))]) if p.geom_type == "Polygon" and p.area > 6]
    if banks := ledges(w):
        found = squares.apart(found, banks)
    points, runs = seen(w, points, runs, tint)
    points, yards_, steps = stairs.beside(w, points, runs, plan.houses)
    if steps is not None:
        found = [(p, k) for g, k in found for q in [g.difference(steps)] for p in getattr(q, "geoms", [q]) if p.geom_type == "Polygon" and p.area > .6]
        found += squares.apart(yards_, [g for g, _ in found])
    more, also = lanes(w, plan, len(points), shapely.union_all([g for g, _ in found]) if found else None)
    w.data["kerb_runs"] = runs = runs + also
    w.data["kerbs"] = joints(w, plan, np.concatenate([points, more]).astype(np.float32), runs)
    was = w.ground[0].copy()
    even(w, w.data["kerbs"], runs)
    _bed_kept(w, was)
    suburb.let_down(w, w.data["kerbs"])
    suburb.raise_(w, w.data["kerbs"], plan.asphalt)
    w.data["laid"] += [(g, surface.GRASS) for g in suburb.lawns(w, w.data["kerbs"], plan)]
    w.data.pop("squares", None)
    w.data["manners"] = _streets(w, runs, len(points))
    squares.lay(w, plan.houses, found, tint, h.high, edge=tuple(v * .8 for v in h.kerb))
    join(w, [g for g, _ in found])
    w.data["laid"] += [(g, surface.PAVING) for g, _ in found]
    w.data["open"], strips_ = [g for g, _ in found], []
    trodden = walks(w, plan, found)
    for first, n, *_ in w.data["kerb_runs"]:
        k = w.data["kerbs"][first:first + n]
        strips_.append(shapely.Polygon(np.concatenate([k[:, :2], (k[:, :2] + k[:, 2:4] * k[:, 4:5])[::-1]])))
    w.data["sidewalks"] = [q for q, r in zip(strips_, w.data["kerb_runs"]) if w.data["kerbs"][r[0]:r[0] + r[1], 10].max() > .05]
    trodden = squares.apart(trodden, strips_ + ledges(w))
    squares.lay(w, plan.houses, trodden, tint, h.high)
    if ends := landings(w, [*w.data["open"], *strips_, *(g for g, _ in trodden), *plan.houses, *ledges(w)]):
        squares.lay(w, plan.houses, ends, tint, .012)
        trodden += ends
    beyond = squares.apart(suburb.walks(w, plan), [plan.asphalt, *plan.houses, *w.data["open"], *w.data["sidewalks"], *(g for g, _ in trodden), *ledges(w)])  # (those past a strip of grass)
    squares.lay(w, plan.houses, beyond, tint, -.012, along=w.data.pop("walk_lines", []))
    trodden += beyond
    w.data["laid"] += [(g.buffer(-.75), surface.PAVING) for g, _ in trodden]  # the ground's own cells are too coarse for its edge
    w.data["walks"] = [g for g, _ in trodden]
    w.data["laid"] += [(q["geom"], surface.LAID_WITH[q["laid"]]) for q in w.data.get("grounds") or [] if q["laid"] in ("gravel", "dirt", "sand", "grass", "rock", "asphalt")]
    w.data["paved"] = [plan.asphalt, *w.data["open"], *strips_, *(g for g, _ in trodden)]  # all that is covered already
    mine = getattr(plan, "walled", set())  # (one that was to have stones and got none, among no houses or in too short a piece, was not there at all)
    streets, decks = carriage.ways(w, plan, mine), carriage.over(w)
    w.data["paint"] = markings.lay(w, plan, streets, decks)  # before the tar, which is worn most where cars stop
    parks, broad = carparks.lay(w, plan, [*w.data["open"], *w.data["walks"], *strips_])
    if parks:
        w.data["paint"] = np.concatenate([w.data["paint"], w.data.pop("parks_paint", np.zeros((0, markings.STRIP), np.float32))])
        w.data["laid"] += [(g, surface.ASPHALT) for g in parks]
        w.data["paved"] += parks
    ramps(w, plan, w.data.pop("crossed", []))
    painted(w, plan)
    if parks:
        plan.asphalt = shapely.union_all([plan.asphalt, *parks])
    carriage.lay(w, plan, [*streets, *broad], decks)
    suburb.draw_in(w)
    w._walled = None
    if len(w.data["kerbs"]):
        w.note("kerbs and pavements", "inferred", "Overture Maps", f"{w.data['kerbs'][:, 6][np.r_[np.diff(w.data['kerbs'][:, 6]) < 0, True]].sum() / 1000:.1f} km along mapped streets; how broad and what they are laid with follows the country and the room between road and walls")
    if len(w.data["paint"]):
        w.note("road markings", "invented", "", "crossings where the map has them; the rest as that country paints roads of that size")
