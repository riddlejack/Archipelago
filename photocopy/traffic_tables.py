"""What moves and stands on the roads of every country, how it behaves, and where people may walk among it.

What rests on something counted: how many of a country's vehicles are motorcycles and how fast one may go (WHO's road safety
profiles, Wikipedia's table of limits), how old European cars are (ACEA) and some others (S&P, AIRIA, BITRE, Autostat, Andemos),
what colours cars leave the works in (Axalta, PPG and BASF, 2024 and 2025), where one may turn on red, what colour taxis are.
What no one has counted (jaywalking, how full a street is, how close cars follow, dirt) is judged, and `sure` is held low for it.

A share of the register is not a share of the street: scooters and motorcycles are driven less than trucks and taxis, so where
WHO has 93 in the hundred on two wheels (Vietnam) the street here has about 82. New-car colours are leaned towards silver, blue
and red by the age of the fleet, since those were commoner ten and twenty years ago.

    traffic("TH", city="Bangkok").bodies["scooter"]
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace

KINDS = ("city hatch sedan wagon suv_small suv minivan pickup pickup_big van box_truck truck bus minibus taxi kei keivan rickshaw "
         "cycle_rickshaw motorcycle scooter bicycle cargo_bike ebike tram").split()
PAINTS = "white black grey silver blue red green brown beige yellow orange".split()
STANDS = "parallel angled perpendicular half_on_pavement none".split()
CYCLES = "track lane road pavement".split()


def _one(w: dict) -> dict:
    """The same weights adding up to one, the rounding put on the biggest."""
    s = sum(w.values())
    out = {k: round(v / s, 4) for k, v in w.items() if v > 0}
    big = max(out, key=out.get)
    out[big] = round(out[big] + 1 - sum(out.values()), 4)
    return out


def _over(base: dict, given: dict) -> dict:
    """`given` as it stands, and the rest of `base` shrunk to what is left."""
    rest = {k: v for k, v in base.items() if k not in given}
    left, s = 1 - sum(given.values()), sum(rest.values())
    if left <= 0 or not s:
        return _one(given)
    return _one({**{k: v / s * left for k, v in rest.items()}, **given})


# a street of a town, made into a road through the country: fewer taxis, buses and bicycles, more trucks and pickups
_OUT = dict(city=.5, hatch=.9, taxi=.3, bus=.6, truck=4, box_truck=1.4, pickup=1.5, pickup_big=1.5, tram=0, bicycle=.3, cargo_bike=.05, ebike=.35,
            scooter=.45, motorcycle=.95, rickshaw=.5, cycle_rickshaw=.15, van=1.1)


def _country(town: dict) -> dict:
    return _one({k: v * _OUT.get(k, 1) for k, v in town.items()})


def _livery(s: str) -> tuple:
    """"yellow/black .6, white" to ((.6, "yellow", "black"), (.4, "white", "")): share, body, second colour (roof, doors, wings or stripe)."""
    rows = []
    for part in s.split(","):
        w = part.split()
        rows.append((float(w[1]) if len(w) > 1 else None, *(w[0].split("/") + [""])[:2]))
    left, blank = 1 - sum(r[0] or 0 for r in rows), sum(r[0] is None for r in rows)
    return tuple((round(r[0] if r[0] is not None else left / blank, 3), r[1], r[2]) for r in rows)


# what the colour words in a livery mean, near enough
HEX = dict(white="#eceded", black="#111317", grey="#5a5e63", silver="#a9adb0", blue="#27497d", red="#a5201c", green="#2f6b45", brown="#4e3a2c", beige="#cdbf9f", yellow="#f0b41a",
           orange="#dd6a1c", cream="#e5dcc3", pink="#d9437a", gold="#b99a4a", turquoise="#2a9d9a", purple="#4b2a55", lightblue="#7db2d6", indigo="#17203a", maroon="#5c1a22", lime="#8fbf2f")

# ------------------------------------------------------------------------------------------------ the day
# share of a weekday's busiest hour, hour by hour from midnight, on a weekday and on a day off
HOURS: dict[str, tuple[tuple, tuple]] = {
    "commuter": ((.08, .05, .04, .05, .09, .25, .58, .92, 1.0, .80, .70, .71, .74, .74, .78, .88, .98, 1.0, .86, .62, .45, .36, .26, .15),
                 (.16, .11, .08, .06, .06, .09, .17, .29, .46, .66, .80, .88, .90, .86, .82, .80, .78, .73, .63, .50, .39, .32, .26, .20)),
    "late": ((.18, .11, .07, .06, .08, .18, .45, .84, .98, .88, .80, .80, .84, .90, .86, .78, .80, .90, 1.0, .98, .86, .66, .46, .30),  # Spain, Italy, Latin America
             (.36, .28, .20, .15, .12, .12, .18, .28, .42, .58, .70, .80, .84, .80, .66, .58, .60, .68, .78, .84, .80, .68, .54, .42)),
    "asia": ((.26, .17, .12, .11, .16, .34, .66, .93, 1.0, .92, .86, .85, .82, .82, .84, .88, .95, 1.0, 1.0, .92, .80, .67, .52, .38),  # big cities that sit up
             (.34, .22, .15, .12, .14, .24, .42, .58, .72, .82, .88, .90, .88, .86, .86, .88, .92, .96, .96, .92, .84, .72, .58, .44)),
    "africa": ((.07, .05, .05, .08, .22, .56, .90, 1.0, .95, .86, .82, .80, .80, .80, .82, .88, .96, 1.0, .92, .70, .46, .28, .17, .10),  # up before the sun, home before dark
               (.10, .07, .06, .08, .16, .34, .52, .64, .74, .80, .82, .80, .80, .78, .76, .76, .78, .78, .70, .56, .40, .28, .20, .14)),
    "hot": ((.38, .25, .16, .12, .12, .22, .62, .95, .92, .76, .70, .72, .80, .82, .72, .66, .74, .86, .96, 1.0, .98, .88, .72, .54),  # the Gulf: empty at noon on the day off, full at night
            (.52, .38, .25, .17, .13, .12, .16, .22, .30, .38, .44, .42, .36, .46, .54, .62, .74, .86, .95, 1.0, 1.0, .94, .82, .66)),
}

# ------------------------------------------------------------------------------------------------ what is on four wheels and more
_CARS = {k: _one(v) for k, v in {
    "us": dict(sedan=26, hatch=5, city=.6, wagon=1.6, suv_small=21, suv=17.5, minivan=4, pickup=5, pickup_big=12, van=4.5, box_truck=1.6, truck=1, bus=.8, taxi=.4),
    "canada": dict(sedan=21, hatch=9, city=.8, wagon=1.6, suv_small=26, suv=13, minivan=5, pickup=3.5, pickup_big=12.5, van=4.5, box_truck=1.5, truck=1, bus=1.1, taxi=.6),
    "west": dict(city=8, hatch=33, sedan=10, wagon=13, suv_small=18, suv=3.5, minivan=5, pickup=.4, van=7, box_truck=1.1, truck=1, bus=1, taxi=.8),
    "france": dict(city=10, hatch=37, sedan=5, wagon=5, suv_small=21, suv=2, minivan=6, pickup=.4, van=11, box_truck=1, truck=.8, bus=.9, taxi=.5),
    "italy": dict(city=20, hatch=34, sedan=5, wagon=8, suv_small=17, suv=2.5, minivan=3.5, pickup=.7, van=7.5, box_truck=1, truck=.8, bus=.9, taxi=.6),
    "iberia": dict(city=7, hatch=37, sedan=12, wagon=6, suv_small=20, suv=2.5, minivan=4.5, pickup=.7, van=8, box_truck=1, truck=.8, bus=1, taxi=1.2),
    "britain": dict(city=7, hatch=35, sedan=9, wagon=4.5, suv_small=22, suv=5, minivan=3, pickup=1.4, van=10.5, box_truck=1, truck=.8, bus=1.2, taxi=.8),
    "nordic": dict(city=4, hatch=24, sedan=11, wagon=22, suv_small=22, suv=5.5, minivan=2, pickup=.7, van=7, box_truck=1, truck=1, bus=1.2, taxi=.8),
    "middle": dict(city=5, hatch=29, sedan=17, wagon=17, suv_small=16, suv=3, minivan=4, pickup=.8, van=6, box_truck=1, truck=1.2, bus=1.2, taxi=.8),
    "balkan": dict(city=6, hatch=35, sedan=18, wagon=11, suv_small=13, suv=3, minivan=3, pickup=1, van=6, box_truck=1.2, truck=1.2, bus=1, taxi=1.3),
    "greece": dict(city=18, hatch=39, sedan=12, wagon=2, suv_small=11, suv=2, minivan=1, pickup=5, van=4.5, box_truck=1.2, truck=.8, bus=1, taxi=2.5),
    "soviet": dict(city=3, hatch=17, sedan=41, wagon=7, suv_small=14, suv=6, minivan=2, pickup=.7, van=3, box_truck=1.6, truck=1.5, bus=1, minibus=1.6, taxi=1.6),
    "uzbek": dict(city=24, sedan=48, hatch=5, suv_small=8, suv=2, keivan=7, box_truck=1.5, truck=1.2, bus=1, minibus=.8, taxi=1.5),
    "turkey": dict(city=3, hatch=24, sedan=39, wagon=2, suv_small=11, suv=2, minivan=1, pickup=1.5, van=9, box_truck=1.5, truck=1.2, bus=1.2, minibus=2.2, taxi=1.4),
    "japan": dict(kei=27, keivan=9, city=4, hatch=17, sedan=8, wagon=5, suv_small=9, suv=2, minivan=12, van=3, box_truck=2, truck=.8, bus=.7, taxi=1),
    "korea": dict(city=7, hatch=3, sedan=38, suv_small=17, suv=13, minivan=6, pickup=7.5, van=2.5, box_truck=1.8, truck=.9, bus=1.6, taxi=1.7),
    "china": dict(city=6, hatch=6, sedan=40, wagon=.5, suv_small=25, suv=7, minivan=5, pickup=.8, van=2.4, keivan=1.8, box_truck=1.4, truck=.5, bus=1.6, taxi=2),
    "taiwan": dict(city=2, hatch=13, sedan=37, wagon=3, suv_small=23, suv=3, minivan=4, van=3, pickup=2.8, box_truck=2, truck=.5, bus=1.5, taxi=5.2),
    "india": dict(city=17, hatch=27, sedan=12, suv_small=20, suv=5, minivan=6, pickup=1, keivan=5, box_truck=1.5, truck=1.5, bus=2, taxi=2),
    "pakistan": dict(city=22, hatch=13, sedan=33, suv_small=5, suv=5, keivan=9, pickup=5, box_truck=1.5, truck=2, bus=1, minibus=2, taxi=1.5),
    "thai": dict(city=6, hatch=11, sedan=25, suv_small=9, suv=8, minivan=1.5, pickup=30, van=3.5, box_truck=1.5, truck=1.5, bus=1, taxi=2),
    "malay": dict(city=15, hatch=16, sedan=37, suv_small=12, suv=2.5, minivan=8, pickup=3, van=2.5, box_truck=1.4, truck=1, bus=.9, taxi=.7),
    "indonesia": dict(city=11, hatch=11, sedan=5, suv_small=12, suv=6, minivan=33, pickup=8, van=2, box_truck=4.5, truck=2, bus=1, minibus=3.5, taxi=1),
    "philippines": dict(city=7, hatch=8, sedan=25, suv_small=10, suv=12, minivan=10, pickup=9, van=5, box_truck=2, truck=1.2, bus=1.2, minibus=8, taxi=1.6),
    "vietnam": dict(city=12, hatch=10, sedan=25, suv_small=17, suv=5, minivan=8, pickup=4, van=2, box_truck=5, truck=2, bus=2, minibus=1, taxi=7),
    "mekong": dict(city=3, hatch=5, sedan=24, suv_small=11, suv=17, minivan=5, pickup=22, van=3, box_truck=4, truck=2.5, bus=.6, minibus=2.4, taxi=.5),
    "latin": dict(city=8, hatch=28, sedan=27, wagon=1, suv_small=15, suv=4, minivan=1, pickup=6.5, pickup_big=.6, van=2.5, box_truck=1.6, truck=1, bus=1.8, taxi=2),
    "brazil": dict(city=9, hatch=37, sedan=19, wagon=2, suv_small=15, suv=1.5, minivan=2, pickup=7.5, van=2.5, box_truck=1.2, truck=.9, bus=1.3, taxi=1),
    "mexico": dict(city=5, hatch=17, sedan=33, suv_small=16, suv=6, minivan=2.5, pickup=5, pickup_big=5.5, van=2.5, box_truck=1.6, truck=.9, bus=1.2, minibus=1.4, taxi=2.4),
    "andes": dict(city=7, hatch=14, sedan=28, wagon=5, suv_small=15, suv=6, minivan=2, pickup=8, van=1.5, box_truck=2, truck=1.5, bus=1.5, minibus=5, taxi=3.5),
    "isles": dict(city=9, hatch=20, sedan=25, suv_small=18, suv=8, minivan=3, pickup=8, van=3, box_truck=1.5, truck=1, bus=.7, minibus=1.8, taxi=1.5),
    "maghreb": dict(city=9, hatch=35, sedan=22, wagon=2, suv_small=8, suv=2, minivan=3, pickup=5, van=5.5, box_truck=1.6, truck=1.2, bus=1, minibus=.7, taxi=4),
    "egypt": dict(city=3, hatch=12, sedan=45, wagon=2, suv_small=10, suv=2, pickup=7, van=1.5, box_truck=2, truck=1.5, bus=1.2, minibus=9, taxi=3.8),
    "gulf": dict(city=1.5, hatch=5, sedan=36, suv_small=15, suv=22, minivan=1.5, pickup=6, pickup_big=2.5, van=2.5, box_truck=1.6, truck=1.2, bus=1.3, minibus=.9, taxi=3),
    "levant": dict(city=7, hatch=14, sedan=42, suv_small=11, suv=7, minivan=1, pickup=5, van=3, box_truck=1.5, truck=1, bus=.7, minibus=2.6, taxi=4.2),
    "iran": dict(city=5, hatch=26, sedan=48, suv_small=4, suv=2, pickup=7, van=1, box_truck=1.2, truck=1, bus=1, minibus=.8, taxi=3),
    "israel": dict(city=14, hatch=25, sedan=18, suv_small=24, suv=4, minivan=2.5, pickup=2, van=4.5, box_truck=1.2, truck=.8, bus=1.6, minibus=.6, taxi=1.8),
    "east-africa": dict(city=4, hatch=13, sedan=22, wagon=16, suv_small=10, suv=8, minivan=4, pickup=5, van=1.5, box_truck=2.5, truck=2, bus=1.5, minibus=9, taxi=1.5),
    "ethiopia": dict(city=8, hatch=13, sedan=21, wagon=4, suv_small=5, suv=8, pickup=9, van=2, box_truck=4, truck=4, bus=2.5, minibus=17, taxi=2.5),
    "west-africa": dict(city=4, hatch=18, sedan=33, wagon=5, suv_small=10, suv=9, minivan=2, pickup=4, van=2, box_truck=2, truck=2, bus=.8, minibus=5.5, taxi=2.7),
    "south-africa": dict(city=7, hatch=31, sedan=16, suv_small=14, suv=5, minivan=1.5, pickup=13.5, van=1.5, box_truck=1.5, truck=1.3, bus=.8, minibus=6.4, taxi=.5),
    "bush": dict(city=3, hatch=14, sedan=20, wagon=8, suv_small=9, suv=12, minivan=2, pickup=13, van=1.5, box_truck=3, truck=3.5, bus=1.2, minibus=8, taxi=1.8),
    "australia": dict(city=4, hatch=17, sedan=16, wagon=3, suv_small=24, suv=12, minivan=1.5, pickup=15, pickup_big=1.2, van=3.5, box_truck=1, truck=.7, bus=.7, taxi=.4),
    "newzealand": dict(city=6, hatch=20, sedan=15, wagon=8, suv_small=22, suv=7, minivan=2, pickup=12, van=4, box_truck=1.2, truck=1, bus=.8, taxi=.4),
    "pacific": dict(city=3, hatch=13, sedan=20, wagon=4, suv_small=14, suv=11, minivan=4, pickup=20, van=2.5, box_truck=2.5, truck=1.5, bus=1, minibus=2.5, taxi=1),
    "cuba": dict(city=4, hatch=9, sedan=45, wagon=2, suv_small=3, suv=2, van=3, pickup=2, box_truck=5, truck=6, bus=7, minibus=3, taxi=9),
    "nkorea": dict(sedan=33, suv_small=8, suv=9, van=4, minibus=5, pickup=3, box_truck=8, truck=10, bus=14, taxi=6),
}.items()}

# ------------------------------------------------------------------------------------------------ paint
_PAINT = {k: _one(v) for k, v in {
    "north-america": dict(white=26, black=20, grey=18, silver=14, blue=10, red=8, green=1.8, brown=1, beige=1, yellow=.4, orange=.6),
    "europe": dict(white=21, black=22, grey=24, silver=12, blue=10, red=6.5, green=1.7, brown=1.4, beige=.9, yellow=.6, orange=.7),
    "europe-old": dict(white=17, black=18, grey=21, silver=19, blue=11.5, red=7.5, green=2.6, brown=1.7, beige=1.1, yellow=.5, orange=.4),
    "italy": dict(white=25, black=16, grey=22, silver=14, blue=10, red=8, green=1.6, brown=1.2, beige=1.1, yellow=.7, orange=.6),
    "iberia": dict(white=29, black=13, grey=20, silver=15, blue=9, red=9.5, green=1.7, brown=1.2, beige=.9, yellow=.4, orange=.7),
    "britain": dict(white=18, black=20, grey=22, silver=13, blue=15, red=8.5, green=1.6, brown=.7, beige=.4, yellow=.4, orange=.5),
    "russia": dict(white=22, black=20, grey=16, silver=17, blue=9, red=6.5, green=3.5, brown=2.6, beige=2.6, yellow=.6, orange=.5),
    "japan": dict(white=34, black=22, grey=10, silver=14, blue=7.5, red=3.8, green=2.6, brown=2.6, beige=2.6, yellow=.5, orange=.5),
    "korea": dict(white=34, black=21, grey=21, silver=10, blue=6, red=2.5, green=2, brown=1.6, beige=1, yellow=.5, orange=.4),
    "china": dict(white=45, black=20, grey=11, silver=8, blue=4, red=4, green=2, brown=3, beige=1, yellow=1, orange=1),
    "asia": dict(white=33, black=22, grey=16, silver=14, blue=4, red=5, green=1.6, brown=1.8, beige=1, yellow=.7, orange=.9),
    "india": dict(white=42, black=8, grey=16, silver=14, blue=7, red=8, green=.9, brown=2, beige=.9, yellow=.3, orange=.9),
    "thai": dict(white=30, black=21, grey=15, silver=15, blue=6, red=5, green=2.5, brown=3, beige=.8, yellow=.6, orange=1.1),
    "south-america": dict(white=31, black=14, grey=19, silver=20, blue=5.5, red=7.5, green=1, brown=.8, beige=.7, yellow=.2, orange=.3),
    "gulf": dict(white=43, black=14, grey=12, silver=14, blue=4, red=4.5, green=.9, brown=3, beige=3.5, yellow=.4, orange=.7),
    "africa": dict(white=30, black=12, grey=15, silver=21, blue=8.5, red=6, green=3, brown=1.2, beige=2.3, yellow=.5, orange=.5),
    "south-africa": dict(white=41, black=8, grey=15, silver=15, blue=8, red=7.5, green=1.2, brown=1.2, beige=1.3, yellow=.7, orange=1.1),
    "australia": dict(white=34, black=14, grey=16, silver=14, blue=10, red=7.5, green=1.7, brown=.7, beige=.6, yellow=.6, orange=.9),
    "iran": dict(white=48, black=11, grey=14, silver=14, blue=4, red=2.5, green=1.5, brown=1.5, beige=3, yellow=.3, orange=.2),
    "cuba": dict(white=20, black=6, grey=9, silver=8, blue=19, red=16, green=10, brown=2, beige=4, yellow=4, orange=2),
}.items()}


# ------------------------------------------------------------------------------------------------ a row
@dataclass(frozen=True)
class Traffic:
    bodies: dict = field(default_factory=lambda: dict(_CARS["west"]))  # shares of what moves along a street in a town
    bodies_open: dict = field(default_factory=lambda: _country(_CARS["west"]))  # and along a road through the country
    age: float = 12.0  # years, of a car on the register
    old_share: float = .14  # over twenty years old
    dirt: float = .25
    colours: dict = field(default_factory=lambda: dict(_PAINT["europe"]))
    livery: dict = field(default_factory=dict)  # kind: ((share, body, second colour), ...), words of HEX; a kind not here takes `colours`
    park: dict = field(default_factory=lambda: _stand())
    park_gap: float = .8
    full: float = .6
    busy: float = 1.0  # traffic against what streets of that size carry elsewhere: a lot less where few own a car and fuel is short
    ridden: float = 1.0  # how many of those with a motorcycle or a scooter are out on it that day: `chilled`
    against: float = .1
    lane_discipline: float = .85
    filter: float = .5
    follow: float = 1.6
    speed_town: float = 50
    speed_open: float = 90
    turn_on_red: bool = False  # toward the kerb side, with no sign or arrow to say so
    priority: str = "right"  # right | main | all_way_stop | none
    jaywalk: float = .45
    walk_in_road: float = .15
    pavement_obstructed: float = .2
    cycle: dict = field(default_factory=lambda: _ride())
    cycle_colour: str | None = None
    cycle_where: str = "conflicts"  # is all of a cycle lane coloured, or only where cars cross it: whole | conflicts
    open_shoulder_walk: float = .05
    livestock: tuple = ()
    bus_lane: str | None = None  # colour of its surface; None is bare asphalt with words and lines
    by_hour: tuple = HOURS["commuter"]
    left: bool = False  # traffic keeps left
    wheel_right: float = 0.0  # share of cars with the wheel on the right, whichever side they keep to
    carless: bool = False  # no motor traffic in the old town at all: Venice, Hydra, the medinas
    see: tuple = ()  # what else a visitor would notice, in words
    sure: float = .35  # of the row as a whole: the mix, the age and the limits; how people behave is less sure everywhere


def _stand(parallel=.75, angled=.05, perpendicular=.12, half=.05, none=.03) -> dict:
    return _one(dict(parallel=parallel, angled=angled, perpendicular=perpendicular, half_on_pavement=half, none=none))


def _ride(track=.05, lane=.10, pavement=.05) -> dict:
    """How a street treats a bicycle: its own path behind a kerb, a painted lane, or shared with people on foot; else it is in the road."""
    return {k: v for k, v in dict(track=track, lane=lane, road=round(1 - track - lane - pavement, 3), pavement=pavement).items() if v > 0}


def _old(age: float) -> float:
    """Over twenty, going by the average: near nothing at eight years, a third at eighteen."""
    return round(min(.6, max(.02, .035 * (age - 8))), 3)


def _row(base: Traffic | None = None, cars: str | None = None, mix: dict | None = None, paint: str | None = None, livery: dict | None = None, hours: str | None = None, **more) -> Traffic:
    b = base or Traffic()
    if cars or mix:
        more["bodies"] = _over(_CARS[cars] if cars else b.bodies, mix or {})
        more["bodies_open"] = _country(more["bodies"])
    if paint:
        more["colours"] = dict(_PAINT[paint])
    if livery:
        more["livery"] = {**b.livery, **{k: _livery(v) for k, v in livery.items()}}
    if hours:
        more["by_hour"] = HOURS[hours]
    if "age" in more and "old_share" not in more:
        more["old_share"] = _old(more["age"])
    return replace(b, **more)


# ------------------------------------------------------------------------------------------------ rows that countries share
_TW = dict  # short for a mix of two- and three-wheelers
WEST = _row(None, "west", _TW(motorcycle=.012, scooter=.018, bicycle=.07, ebike=.03, cargo_bike=.004), "europe", age=11, dirt=.22, full=.72, against=.05, filter=.4, follow=1.6, jaywalk=.4,
            walk_in_road=.05, open_shoulder_walk=.03, cycle=_ride(.12, .12, .08), cycle_colour="red", sure=.5)
EAST = _row(None, "middle", _TW(motorcycle=.01, scooter=.008, bicycle=.03, ebike=.006), "europe-old", age=15, dirt=.35, full=.75, against=.12, filter=.4, follow=1.4, jaywalk=.35, walk_in_road=.1,
            park=_stand(.55, .08, .15, .2, .02), cycle=_ride(.08, .05, .08), cycle_colour="red", open_shoulder_walk=.12, pavement_obstructed=.3, sure=.45)
BALKAN = _row(EAST, "balkan", _TW(motorcycle=.012, scooter=.02, bicycle=.02), lane_discipline=.7, against=.2, follow=1.2, jaywalk=.55, walk_in_road=.2, pavement_obstructed=.45, filter=.6,
              park=_stand(.45, .08, .15, .3, .02), cycle=_ride(.03, .03, .04), open_shoulder_walk=.2, livestock=("sheep", "goat", "dog"), hours="late", dirt=.4, sure=.4)
SOUTH = _row(WEST, "iberia", _TW(motorcycle=.03, scooter=.07, bicycle=.02, ebike=.012), "iberia", hours="late", filter=.9, follow=1.3, jaywalk=.55, park_gap=.5, full=.85, dirt=.3, walk_in_road=.1,
             cycle=_ride(.06, .05, .05), park=_stand(.68, .14, .1, .06, .02), pavement_obstructed=.25, livestock=("sheep",))
NORTH = _row(WEST, "nordic", _TW(motorcycle=.008, scooter=.01, bicycle=.05, ebike=.03, cargo_bike=.004), dirt=.3, full=.55, against=.03, filter=.25, follow=1.9, jaywalk=.55, cycle=_ride(.2, .08, .25), lane_discipline=.93)
SOVIET = _row(EAST, "soviet", _TW(motorcycle=.006, scooter=.004, bicycle=.01), "russia", age=15, dirt=.5, lane_discipline=.7, against=.2, follow=1.2, jaywalk=.35, walk_in_road=.15, filter=.5,
              cycle=_ride(.02, .02, .06), cycle_colour=None, park=_stand(.5, .08, .25, .14, .03), open_shoulder_walk=.15, livestock=("cow",), hours="commuter", livery=dict(taxi="yellow .5, white"), sure=.4)
STEPPE = _row(SOVIET, "soviet", _TW(motorcycle=.006, bicycle=.008), livestock=("cow", "sheep", "horse"), open_shoulder_walk=.25, lane_discipline=.6, jaywalk=.5, walk_in_road=.25, pavement_obstructed=.35, full=.5, dirt=.55, sure=.35)
AMERICA = _row(None, "us", _TW(motorcycle=.006, scooter=.002, bicycle=.012, ebike=.006), "north-america", age=12.8, old_share=.18, dirt=.25, full=.5, park=_stand(.78, .08, .09, .01, .04), park_gap=1.0, against=.02,
               filter=.05, follow=1.8, turn_on_red=True, priority="all_way_stop", jaywalk=.45, walk_in_road=.1, pavement_obstructed=.1, cycle=_ride(.02, .1, .05), cycle_colour="green", open_shoulder_walk=.03,
               lane_discipline=.88, livery=dict(taxi="yellow .55, white .2, black .1, green", bus="white .7, blue, green, red"), see=("yellow school buses at eight and at three",), sure=.6)
LATIN = _row(None, "latin", _TW(motorcycle=.16, scooter=.04, bicycle=.02, ebike=.004, cargo_bike=.002), "south-america", hours="late", age=15, dirt=.4, full=.6, against=.12, lane_discipline=.55, filter=.95, follow=1.1,
             priority="right", jaywalk=.65, walk_in_road=.3, pavement_obstructed=.45, cycle=_ride(.03, .02, .03), open_shoulder_walk=.3, livestock=("dog", "cow", "horse"), park=_stand(.7, .06, .1, .1, .04),
             livery=dict(taxi="yellow .6, white"), sure=.4)
CENTRAL = _row(LATIN, "mexico", _TW(motorcycle=.2, scooter=.03, bicycle=.02, rickshaw=.02), age=17, dirt=.45, open_shoulder_walk=.45, walk_in_road=.4, livestock=("dog", "cow", "horse"),
               livery=dict(taxi="white .6, yellow", bus="red .3, blue .2, yellow .2, white"), see=("old American school buses, repainted and chromed, as country buses",), sure=.35)
ANDES = _row(LATIN, "andes", _TW(motorcycle=.08, scooter=.01, bicycle=.01, rickshaw=.03), livestock=("dog", "llama", "sheep", "donkey", "cow"), open_shoulder_walk=.5, walk_in_road=.4, dirt=.55, sure=.4)
CARIB = _row(LATIN, "isles", _TW(motorcycle=.03, scooter=.04, bicycle=.02), "north-america", hours="commuter", full=.35, age=13, priority="main", open_shoulder_walk=.4, livestock=("goat", "dog", "chicken"), walk_in_road=.4, dirt=.3, sure=.3)
MAGHREB = _row(None, "maghreb", _TW(motorcycle=.06, scooter=.06, bicycle=.02, rickshaw=.01), "africa", hours="late", age=17, dirt=.5, lane_discipline=.5, filter=.95, follow=1.0, against=.2, jaywalk=.85, walk_in_road=.45,
               pavement_obstructed=.5, full=.65, park=_stand(.7, .05, .1, .12, .03), cycle=_ride(.01, .01, .02), open_shoulder_walk=.45, livestock=("donkey", "sheep", "goat", "dog"), livery=dict(taxi="white"), sure=.35)
GULF = _row(None, "gulf", _TW(motorcycle=.02, scooter=.005, bicycle=.008), "gulf", hours="hot", age=8, old_share=.06, dirt=.4, full=.6, park=_stand(.3, .15, .45, .07, .03), against=.2, lane_discipline=.6, filter=.6, follow=.9,
            speed_town=60, speed_open=100, priority="main", jaywalk=.4, walk_in_road=.25, pavement_obstructed=.3, cycle=_ride(.02, .01, .02), open_shoulder_walk=.1, livestock=("camel", "goat"), sure=.35)
LEVANT = _row(None, "levant", _TW(motorcycle=.05, scooter=.03, bicycle=.008), "africa", hours="late", age=18, dirt=.5, lane_discipline=.4, filter=.9, follow=.9, against=.25, priority="none", jaywalk=.85, walk_in_road=.5,
              pavement_obstructed=.55, full=.75, park=_stand(.62, .06, .1, .19, .03), cycle=_ride(.005, .005, .01), open_shoulder_walk=.3, livestock=("sheep", "goat", "donkey"), livery=dict(taxi="yellow"), sure=.35)
INDIA = _row(None, "india", _TW(motorcycle=.30, scooter=.16, rickshaw=.11, cycle_rickshaw=.012, bicycle=.05, ebike=.006), "india", hours="asia", age=10, old_share=.06, dirt=.6, full=.55, park=_stand(.5, .08, .17, .2, .05),
             against=.35, lane_discipline=.2, filter=1, follow=.7, priority="none", jaywalk=.95, walk_in_road=.8, pavement_obstructed=.75, cycle=_ride(.005, .005, .01), open_shoulder_walk=.8,
             livestock=("cow", "dog", "goat", "buffalo", "bullock_cart"), livery=dict(taxi="white .6, yellow .2, black/yellow", rickshaw="green/yellow .45, black/yellow .3, yellow/black .25", bus="red .3, blue .25, white .2, green"),
             see=("painted trucks with tassels and a wish to be hooted at",), sure=.5)
MEKONG = _row(None, "mekong", _TW(motorcycle=.22, scooter=.38, rickshaw=.05, bicycle=.03, ebike=.01), "thai", hours="asia", age=14, dirt=.55, full=.5, against=.35, lane_discipline=.3, filter=1, follow=.7, priority="none", jaywalk=.8,
              walk_in_road=.7, pavement_obstructed=.75, cycle=_ride(.002, .003, .01), park=_stand(.45, .08, .17, .27, .03), open_shoulder_walk=.55, livestock=("dog", "cow", "buffalo", "chicken"), sure=.4)
AFRICA_W = _row(None, "west-africa", _TW(motorcycle=.40, scooter=.10, bicycle=.02, rickshaw=.03), "africa", hours="africa", age=19, dirt=.65, full=.35, against=.3, lane_discipline=.35, filter=1, follow=.9, priority="none", jaywalk=.9,
                walk_in_road=.8, pavement_obstructed=.75, cycle=_ride(.003, .005, .01), park=_stand(.45, .08, .2, .2, .07), open_shoulder_walk=.8, livestock=("goat", "sheep", "cow", "donkey_cart"), livery=dict(taxi="yellow", minibus="white .6, blue/white"), sure=.3)
SAHEL = _row(AFRICA_W, "bush", _TW(motorcycle=.45, scooter=.10, bicycle=.06, rickshaw=.04), livestock=("goat", "cow", "donkey_cart", "camel", "sheep"), dirt=.8, age=21, sure=.3)
AFRICA_C = _row(AFRICA_W, "bush", _TW(motorcycle=.28, bicycle=.02), livestock=("goat", "pig", "dog"), age=20, dirt=.75, sure=.25)
AFRICA_E = _row(None, "east-africa", _TW(motorcycle=.24, bicycle=.03, rickshaw=.03), "africa", hours="africa", age=17, dirt=.6, full=.35, against=.25, lane_discipline=.45, filter=1, follow=.9, priority="none", jaywalk=.9, walk_in_road=.75,
                pavement_obstructed=.6, cycle=_ride(.01, .005, .02), park=_stand(.4, .15, .28, .12, .05), open_shoulder_walk=.9, livestock=("cow", "goat", "donkey", "sheep"), livery=dict(taxi="white", minibus="white"), sure=.35)
AFRICA_S = _row(None, "south-africa", _TW(motorcycle=.012, scooter=.004, bicycle=.008), "south-africa", hours="africa", age=12, dirt=.4, full=.35, against=.08, lane_discipline=.75, filter=.8, follow=1.2, priority="all_way_stop", jaywalk=.75,
                walk_in_road=.45, pavement_obstructed=.3, cycle=_ride(.005, .01, .01), park=_stand(.68, .12, .13, .04, .03), open_shoulder_walk=.8, livestock=("cow", "goat", "donkey"), livery=dict(taxi="white", minibus="white"), sure=.35)
AUSTRAL = _row(None, "australia", _TW(motorcycle=.008, scooter=.003, bicycle=.014, ebike=.007), "australia", age=11.1, old_share=.13, dirt=.25, full=.45, park=_stand(.72, .13, .09, .02, .04), against=.02, filter=.5, follow=1.7,
               lane_discipline=.9, priority="right", jaywalk=.5, walk_in_road=.06, pavement_obstructed=.08, cycle=_ride(.02, .09, .04), cycle_colour="green", open_shoulder_walk=.03, livestock=("sheep", "cow"), sure=.5)
PACIFIC = _row(None, "pacific", _TW(motorcycle=.03, scooter=.04, bicycle=.02), "asia", age=14, dirt=.5, full=.2, against=.2, lane_discipline=.6, filter=.5, follow=1.6, priority="main", jaywalk=.8, walk_in_road=.7, pavement_obstructed=.2,
               cycle=_ride(0, .005, .005), park=_stand(.45, .1, .25, .05, .15), open_shoulder_walk=.7, livestock=("dog", "pig", "chicken"), speed_town=40, speed_open=60, sure=.25)


def _tw(m=0., s=0., b=0., e=0., **k) -> dict:
    """motorcycles, scooters, bicycles, electric bicycles, and whatever else by name"""
    return {a: v for a, v in dict(motorcycle=m, scooter=s, bicycle=b, ebike=e, **k).items() if v}


# ------------------------------------------------------------------------------------------------ countries
TRAFFIC: dict[str, Traffic] = {
    # ---- western and northern Europe
    "DE": _row(WEST, mix=_tw(.012, .010, .075, .035, cargo_bike=.006, tram=.004), age=10.9, livery=dict(taxi="cream .85, black, silver, white"), jaywalk=.22, against=.03, filter=.12, lane_discipline=.95,
               park=_stand(.66, .05, .11, .16, .02), cycle=_ride(.17, .10, .18), full=.8, sure=.65),
    "AT": _row(WEST, mix=_tw(.012, .02, .05, .025, tram=.004), age=9.3, jaywalk=.3, park=_stand(.72, .1, .12, .04, .02), sure=.55),
    "CH": _row(WEST, mix=_tw(.015, .025, .055, .035, tram=.004), age=10.7, jaywalk=.3, lane_discipline=.95, cycle_colour="red", cycle=_ride(.08, .2, .08), livestock=("cow",), see=("yellow post buses in the mountains",), livery=dict(bus="yellow .3, red, white, blue"), sure=.6),
    "LI": _row(WEST, mix=_tw(.012, .015, .05, .03), age=10, jaywalk=.3, livery=dict(bus="lime"), sure=.4),
    "FR": _row(WEST, "france", _tw(.02, .035, .035, .015, cargo_bike=.003, tram=.001), age=11.8, livery=dict(taxi="black .45, grey, white, silver"), jaywalk=.75, against=.06, filter=.9, follow=1.3, park_gap=.45, full=.85,
               park=_stand(.72, .08, .12, .07, .01), cycle=_ride(.08, .12, .04), cycle_colour="green", hours="commuter", see=("give way to the right with no sign on small streets",), sure=.6),
    "MC": _row(SOUTH, "france", _tw(.04, .20, .01, .005), age=8, full=.9, paint="europe", sure=.35),
    "BE": _row(WEST, mix=_tw(.01, .012, .08, .045, cargo_bike=.006, tram=.003), age=10.3, jaywalk=.5, cycle=_ride(.18, .2, .04), cycle_colour="red", park=_stand(.8, .04, .1, .04, .02), sure=.55),
    "NL": _row(WEST, mix=_tw(.006, .02, .24, .10, cargo_bike=.02, tram=.003), age=12.2, jaywalk=.6, against=.35, filter=.5, cycle=_ride(.32, .22, .01), cycle_colour="red", cycle_where="whole", park=_stand(.7, .04, .23, .02, .01),
               follow=1.5, livery=dict(taxi="black .6, grey, white"), see=("bicycles left in hundreds by every station and canal rail",), sure=.7),
    "LU": _row(WEST, mix=_tw(.01, .005, .015, .01), age=8.5, sure=.5),
    "DK": _row(NORTH, "west", _tw(.006, .008, .17, .05, cargo_bike=.025), age=10, cycle=_ride(.3, .1, .03), cycle_colour="blue", cycle_where="conflicts", jaywalk=.3, livery=dict(taxi="black .4, white, silver, grey"), sure=.65),
    "SE": _row(NORTH, mix=_tw(.006, .008, .055, .03, cargo_bike=.004, tram=.001), age=12.1, park=_stand(.78, .05, .13, .01, .03), livery=dict(taxi="black .35, white, yellow, silver"), sure=.6),
    "NO": _row(NORTH, mix=_tw(.006, .006, .03, .03, tram=.001), age=11.4, jaywalk=.75, cycle_colour="red", livestock=("sheep", "reindeer"), see=("nearly every newish car is electric",), sure=.6),
    "FI": _row(NORTH, mix=_tw(.006, .01, .045, .015, tram=.001), age=13.2, jaywalk=.4, cycle=_ride(.12, .03, .45), cycle_colour="red", against=.2, livestock=("reindeer",), sure=.55),
    "AX": _row(NORTH, mix=_tw(.01, .01, .04, .02), age=13, full=.2, cycle_colour="red", cycle=_ride(.05, .02, .3), sure=.3),
    "IS": _row(NORTH, "nordic", _tw(.005, .002, .012, .01), age=13, full=.5, dirt=.45, jaywalk=.7, cycle=_ride(.05, .03, .4), livestock=("sheep", "horse"), see=("jeeps on tyres as high as the bonnet",), sure=.5),
    "FO": _row(NORTH, mix=_tw(.005, .002, .005, .004), age=10, full=.3, livestock=("sheep",), sure=.35),
    "GL": _row(NORTH, "nordic", _tw(.004, 0, .005), age=11, full=.3, dirt=.6, walk_in_road=.4, livestock=("dog",), see=("no roads from one town to the next; snowmobiles and dog sledges in winter",), sure=.35),
    "SJ": _row(NORTH, "nordic", _tw(.01), full=.2, dirt=.5, walk_in_road=.5, livestock=("reindeer",), see=("snowmobiles parked in rows",), sure=.35),
    "GB": _row(WEST, "britain", _tw(.012, .008, .025, .012, cargo_bike=.002), "britain", age=9.7, livery=dict(taxi="black .45, white .2, silver, blue, grey", bus="red .3, blue .2, white, green, purple"), jaywalk=.8, against=.4, filter=.85, follow=1.4, priority="main",
               park=_stand(.67, .02, .07, .23, .01), park_gap=.7, full=.75, cycle=_ride(.03, .06, .04), cycle_colour="green", bus_lane="red", walk_in_road=.06, livestock=("sheep",), sure=.65),
    "IE": _row(WEST, "britain", _tw(.008, .005, .03, .012), "europe", age=9.9, jaywalk=.85, against=.3, filter=.7, priority="main", park=_stand(.72, .02, .08, .17, .01), cycle=_ride(.05, .09, .03), cycle_colour="red", livestock=("sheep", "cow"), sure=.55),
    # ---- the south
    "IT": _row(SOUTH, "italy", _tw(.045, .10, .025, .012, tram=.001), "italy", age=13, livery=dict(taxi="white", bus="blue .3, orange .15, white, red, green"), lane_discipline=.55, follow=1.0, jaywalk=.7, against=.15, park_gap=.35, park=_stand(.66, .1, .12, .11, .01), cycle_colour="red",
               walk_in_road=.2, see=("three-wheeled Ape carts in the south and the hills",), sure=.65),
    "SM": _row(SOUTH, "italy", _tw(.03, .05, .01), "italy", age=11, sure=.35), "VA": _row(SOUTH, "italy", _tw(.02, .04, .01), "italy", age=9, full=.7, sure=.3),
    "ES": _row(SOUTH, "iberia", _tw(.035, .065, .02, .012, tram=.0005), age=14.6, livery=dict(taxi="white .9, black/yellow", bus="red .35, white, blue, green"), against=.02, jaywalk=.5, park=_stand(.68, .16, .13, .02, .01), cycle_colour="green", sure=.6),
    "AD": _row(SOUTH, "iberia", _tw(.03, .04, .005), age=12, livestock=("cow", "horse"), sure=.35),
    "PT": _row(SOUTH, "iberia", _tw(.018, .025, .008, .006), age=14.3, livery=dict(taxi="black/green .75, cream"), park=_stand(.64, .1, .12, .13, .01), jaywalk=.65, sure=.55),
    "GI": _row(SOUTH, "britain", _tw(.03, .22, .01), age=9, sure=.35),
    "MT": _row(SOUTH, "britain", _tw(.03, .05, .004), age=16.4, livery=dict(taxi="white", bus="turquoise/white"), full=.9, jaywalk=.7, walk_in_road=.35, cycle=_ride(0, .01, .01), sure=.5),
    "GR": _row(SOUTH, "greece", _tw(.09, .12, .008), "iberia", age=18, livery=dict(taxi="yellow .6, silver, white"), lane_discipline=.5, jaywalk=.75, against=.2, walk_in_road=.4, pavement_obstructed=.55, park=_stand(.62, .06, .08, .23, .01), cycle=_ride(.01, .01, .01),
               cycle_colour=None, livestock=("goat", "sheep"), open_shoulder_walk=.12, sure=.6),
    "CY": _row(SOUTH, "britain", _tw(.025, .03, .006), "iberia", age=14.3, jaywalk=.6, full=.5, priority="main", cycle=_ride(.01, .02, .02), livestock=("goat",), sure=.5),
    # ---- the middle and the east
    "PL": _row(EAST, mix=_tw(.01, .012, .03, .012, tram=.003), age=15.3, jaywalk=.22, against=.2, cycle=_ride(.12, .04, .12), park=_stand(.45, .08, .17, .29, .01), livestock=(), sure=.6),
    "CZ": _row(EAST, mix=_tw(.012, .006, .02, .008, tram=.004), age=16.6, jaywalk=.35, livery=dict(tram="red/cream .7, white", taxi="yellow .3, white, black, silver"), sure=.6),
    "SK": _row(EAST, mix=_tw(.01, .006, .025, .006, tram=.001), age=14.7, sure=.5),
    "HU": _row(EAST, mix=_tw(.01, .012, .05, .008, tram=.002), age=16, livery=dict(taxi="yellow", tram="yellow/white", bus="blue"), jaywalk=.35, sure=.6),
    "SI": _row(EAST, "west", _tw(.012, .02, .05, .015), "europe", age=11.8, dirt=.25, park=_stand(.62, .1, .2, .06, .02), sure=.5),
    "HR": _row(BALKAN, mix=_tw(.015, .045, .02, .005, tram=.001), age=13.4, dirt=.28, lane_discipline=.75, park=_stand(.55, .08, .2, .16, .01), sure=.5),
    "BA": _row(BALKAN, age=17, sure=.35), "ME": _row(BALKAN, age=17, sure=.35), "MK": _row(BALKAN, age=19, livery=dict(bus="red"), sure=.35), "XK": _row(BALKAN, age=18, lane_discipline=.6, sure=.35),
    "RS": _row(BALKAN, mix=_tw(.01, .012, .02, tram=.001), age=17, livery=dict(taxi="white", bus="red .6, blue, yellow", tram="red .7, green"), sure=.45),
    "AL": _row(BALKAN, "balkan", _tw(.03, .05, .04, taxi=.03), age=16, jaywalk=.8, livery=dict(taxi="yellow"), livestock=("goat", "sheep", "donkey", "horse_cart"), open_shoulder_walk=.35, lane_discipline=.5, sure=.4),
    "BG": _row(BALKAN, mix=_tw(.012, .012, .012, tram=.002, taxi=.03), age=18, livery=dict(taxi="yellow"), livestock=("goat", "sheep", "horse_cart"), sure=.45),
    "RO": _row(BALKAN, mix=_tw(.01, .012, .015, tram=.002, taxi=.025), age=15.9, livery=dict(taxi="yellow"), livestock=("cow", "sheep", "horse_cart", "dog"), open_shoulder_walk=.3, sure=.5),
    "MD": _row(BALKAN, "balkan", _tw(.01, .008, .012, minibus=.03), age=18, livery=dict(minibus="white"), livestock=("cow", "goat", "horse_cart"), wheel_right=.01, sure=.35),
    "EE": _row(EAST, "nordic", _tw(.006, .006, .02, .01, tram=.001), "europe", age=17.2, jaywalk=.35, full=.55, park=_stand(.72, .05, .18, .02, .03), against=.05, sure=.5),
    "LV": _row(EAST, "nordic", _tw(.006, .006, .02, .008, tram=.002), "europe-old", age=15.8, full=.6, park=_stand(.7, .06, .18, .03, .03), sure=.5),
    "LT": _row(EAST, "middle", _tw(.007, .006, .02, .008), age=14.7, full=.6, park=_stand(.62, .08, .24, .03, .03), sure=.5),
    "RU": _row(SOVIET, mix=_tw(.006, .006, .008, .003, taxi=.03, tram=.001), age=15.5, wheel_right=.08, livery=dict(taxi="yellow .6, white .35, black", bus="blue .35, white, green", tram="red .5, blue, white"), sure=.55),
    "BY": _row(SOVIET, "middle", _tw(.006, .004, .015, tram=.001), age=16, jaywalk=.15, lane_discipline=.85, dirt=.25, against=.08, park=_stand(.45, .1, .4, .03, .02), cycle=_ride(.05, .02, .35), cycle_colour="red", livestock=("cow", "horse_cart"), sure=.4),
    "UA": _row(SOVIET, "middle", _tw(.008, .01, .012, minibus=.02, tram=.001), age=19, park=_stand(.42, .08, .18, .3, .02), livery=dict(minibus="yellow", taxi="white .5, yellow"), jaywalk=.4, sure=.4),
    "GE": _row(SOVIET, mix=_tw(.012, .015, .004, minibus=.02), age=19, wheel_right=.2, lane_discipline=.4, jaywalk=.65, follow=.9, livery=dict(taxi="white", minibus="blue .6, yellow", bus="green .5, blue"), livestock=("cow", "pig", "sheep"), see=("cars that drive on without their bumpers",), sure=.45),
    "AM": _row(SOVIET, mix=_tw(.006, .003, .004, minibus=.02), age=20, wheel_right=.04, lane_discipline=.5, jaywalk=.55, livery=dict(taxi="white .6, yellow"), livestock=("sheep", "cow"), see=("Nivas, Zhigulis and white Opels, many on gas",), sure=.4),
    "AZ": _row(SOVIET, mix=_tw(.01, .008, .003, taxi=.03), age=18, lane_discipline=.5, livery=dict(taxi="white .5, purple .3, yellow", bus="red"), livestock=("sheep", "cow", "goat"), sure=.4),
    "KZ": _row(STEPPE, mix=_tw(.006, .004, .008), age=16, wheel_right=.04, lane_discipline=.6, sure=.4),
    "KG": _row(STEPPE, mix=_tw(.006, .003, .008, minibus=.04), age=20, wheel_right=.25, livery=dict(minibus="white"), sure=.4),
    "UZ": _row(STEPPE, "uzbek", _tw(.006, .008, .02, .006), "gulf", age=11, colours=_one(dict(white=68, black=11, grey=9, silver=7, blue=2, red=1, green=1, brown=.5, beige=.5)), livery=dict(taxi="white .7, yellow"), livestock=("donkey_cart", "cow", "goat", "sheep"),
               see=("nine cars in ten a Chevrolet built in Asaka, and most of them white",), sure=.5),
    "TM": _row(STEPPE, "soviet", _tw(.003, 0, .004), "gulf", age=14, colours=_one(dict(white=82, silver=10, grey=4, beige=2, blue=1, green=1)), dirt=.05, livestock=("camel", "sheep"), jaywalk=.2, sure=.4,
               see=("Ashgabat lets in light-coloured cars only, and they must be clean",)),
    "TJ": _row(STEPPE, "soviet", _tw(.006, .003, .015, minibus=.05), "gulf", age=19, wheel_right=.05, livestock=("goat", "donkey", "cow", "sheep"), sure=.35),
    "MN": _row(STEPPE, "japan", _tw(.02, .003, .003, suv=.14, truck=.03, kei=.02, keivan=.01, hatch=.24), "asia", age=17, wheel_right=.55, dirt=.7, livestock=("horse", "sheep", "goat", "cow", "camel"), see=("two cars in five a used Toyota Prius",), sure=.45),
    # ---- the Middle East and North Africa
    "TR": _row(LEVANT, "turkey", _tw(.05, .06, .012, .006, rickshaw=.002), "iberia", age=14.1, dirt=.3, livery=dict(taxi="yellow", minibus="white .5, blue .2, lightblue", bus="red .3, white, blue, green"), lane_discipline=.55, priority="right", jaywalk=.75, walk_in_road=.35,
               cycle=_ride(.01, .015, .02), cycle_colour="blue", livestock=("dog", "cat", "sheep"), sure=.5),
    "IL": _row(LEVANT, "israel", _tw(.03, .05, .015, .035), "gulf", age=7.7, dirt=.35, livery=dict(taxi="white", bus="green .6, blue, white"), lane_discipline=.7, priority="right", jaywalk=.35, walk_in_road=.15, pavement_obstructed=.3, against=.08, park=_stand(.7, .04, .14, .1, .02),
               cycle=_ride(.05, .02, .1), livestock=("goat",), see=("kerbs painted blue and white to pay, red and white to keep off",), sure=.55),
    "PS": _row(LEVANT, mix=_tw(.02, .01, .01, taxi=.06), livery=dict(taxi="yellow", minibus="yellow"), sure=.35),
    "LB": _row(LEVANT, mix=_tw(.07, .07, .005), age=19, livery=dict(taxi="silver .4, white, red, black"), turn_on_red=True, follow=.8, sure=.4),
    "SY": _row(LEVANT, mix=_tw(.12, .05, .02, taxi=.06), age=23, sure=.3), "JO": _row(LEVANT, mix=_tw(.006, .003, .003, taxi=.07), age=15, livery=dict(taxi="yellow .8, white"), jaywalk=.75, livestock=("goat", "sheep", "donkey", "camel"), sure=.4),
    "IQ": _row(LEVANT, "gulf", _tw(.05, .03, .006, rickshaw=.05, taxi=.09), "gulf", age=13, livery=dict(taxi="yellow .6, orange/white", rickshaw="yellow .6, red"), sure=.35),
    "IR": _row(LEVANT, "iran", _tw(.17, .03, .006), "iran", age=14, livery=dict(taxi="yellow .75, green, white"), follow=.7, jaywalk=.95, lane_discipline=.25, livestock=("sheep", "goat"), see=("Peugeots, Pride hatchbacks and blue Zamyad pickups, few of anything else",), sure=.45),
    "EG": _row(LEVANT, "egypt", _tw(.12, .05, .015, rickshaw=.06), "africa", age=19, livery=dict(taxi="white/black .7, black/white .15, blue/white", minibus="white .7, blue/white", rickshaw="black/yellow .5, red, blue"), lane_discipline=.15, jaywalk=.98, walk_in_road=.8, pavement_obstructed=.7,
               open_shoulder_walk=.65, livestock=("donkey_cart", "horse_cart", "dog", "goat", "camel", "buffalo"), sure=.5),
    "SA": _row(GULF, mix=_tw(.012, .006, .004), age=10, turn_on_red=True, livery=dict(taxi="white .6, green"), sure=.4),
    "AE": _row(GULF, mix=_tw(.04, .006, .01, .01), age=7, lane_discipline=.75, livery=dict(taxi="cream/red .4, silver/yellow .25, cream/blue, cream/green", bus="red .5, white"), dirt=.15, jaywalk=.15, see=("delivery riders with a box behind the seat",), sure=.45),
    "QA": _row(GULF, mix=_tw(.035, .004, .008), age=6, livery=dict(taxi="turquoise", bus="turquoise/white"), sure=.4), "KW": _row(GULF, mix=_tw(.03, .004, .005), age=9, sure=.35),
    "BH": _row(GULF, mix=_tw(.03, .004, .006), age=9, livery=dict(taxi="white/orange", bus="red"), sure=.35), "OM": _row(GULF, mix=_tw(.012, .003, .005), age=9, livery=dict(taxi="orange/white", bus="red"), dirt=.15, lane_discipline=.75, livestock=("goat", "camel", "donkey"), sure=.4),
    "YE": _row(LEVANT, "gulf", _tw(.22, .02, .005, rickshaw=.01, minibus=.12), "africa", age=22, livery=dict(taxi="white/yellow", minibus="white/yellow"), dirt=.8, open_shoulder_walk=.6, livestock=("goat", "donkey", "camel", "sheep"), sure=.25),
    "MA": _row(MAGHREB, mix=_tw(.09, .09, .025, rickshaw=.02, taxi=.07), age=14, livery=dict(taxi="beige .25, red .25, blue .2, white, turquoise"), turn_on_red=False, livestock=("donkey_cart", "horse_cart", "goat", "sheep", "dog"), see=("small taxis in their town's own colour; big ones that go between towns",), sure=.45),
    "DZ": _row(MAGHREB, mix=_tw(.02, .025, .006), age=17, livery=dict(taxi="yellow", bus="blue/white"), sure=.35), "TN": _row(MAGHREB, mix=_tw(.04, .07, .015), age=16, livery=dict(taxi="yellow", bus="yellow/white .5, white/blue", minibus="white/red"), sure=.4),
    "LY": _row(MAGHREB, "gulf", _tw(.01, .005, .003), age=18, livery=dict(taxi="black/white"), dirt=.7, livestock=("camel", "goat", "sheep"), sure=.25), "EH": _row(MAGHREB, "bush", _tw(.03, .02, .01), age=20, dirt=.8, livestock=("camel", "goat"), sure=.2),
    "SD": _row(AFRICA_E, "egypt", _tw(.06, .02, .01, rickshaw=.16), "gulf", age=21, livery=dict(taxi="yellow", rickshaw="blue .4, green, red"), dirt=.85, livestock=("donkey_cart", "goat", "camel", "cow"), sure=.25),
    "SS": _row(AFRICA_E, "bush", _tw(.42, 0, .02, rickshaw=.04), age=20, dirt=.9, livestock=("cow", "goat"), sure=.2),
    # ---- South Asia
    "IN": INDIA,
    "PK": _row(INDIA, "pakistan", _tw(.52, .01, .03, .002, rickshaw=.09), "gulf", age=16, livery=dict(taxi="yellow .6, white", rickshaw="green/yellow .6, blue, red", minibus="red .3, green, blue, yellow", bus="green .3, red, blue"), livestock=("donkey_cart", "buffalo", "goat", "cow", "camel"),
               see=("trucks and buses painted and carved all over, bells on chains under the bumper",), sure=.5),
    "BD": _row(INDIA, "pakistan", _tw(.20, .01, .04, 0, rickshaw=.17, cycle_rickshaw=.24, bus=.05), "asia", age=16, livery=dict(taxi="yellow", rickshaw="green .7, blue, red", cycle_rickshaw="red .3, blue, green, yellow", bus="red .3, green, blue, white"), jaywalk=.98, walk_in_road=.9,
               lane_discipline=.1, see=("cycle rickshaws with painted backs and pleated hoods, jammed wheel to wheel",), sure=.5),
    "NP": _row(INDIA, mix=_tw(.40, .20, .02, .003, rickshaw=.04, minibus=.03, cycle_rickshaw=.003), age=13, livery=dict(taxi="white", rickshaw="green/white", bus="green .4, blue, white"), dirt=.8, livestock=("cow", "dog", "goat", "buffalo"), sure=.5),
    "LK": _row(INDIA, "pakistan", _tw(.32, .10, .04, 0, rickshaw=.20, bus=.04), "asia", age=16, livery=dict(rickshaw="red .3, blue, green, yellow, black", taxi="white", bus="red .5, white, blue"), lane_discipline=.35, walk_in_road=.6, livestock=("dog", "cow", "buffalo"), sure=.5),
    "BT": _row(INDIA, "india", _tw(.03, .01, .003, taxi=.10), "india", age=11, livery=dict(taxi="white/yellow"), lane_discipline=.65, follow=1.4, jaywalk=.7, walk_in_road=.6, pavement_obstructed=.35, livestock=("cow", "dog", "horse", "yak"), see=("no traffic lights: a policeman in a painted box directs the one crossroads",), sure=.45),
    "MV": _row(INDIA, "malay", _tw(.12, .66, .02, .01, pickup=.03), "asia", age=8, dirt=.2, livery=dict(taxi="white .5, silver, black"), livestock=(), open_shoulder_walk=.6, jaywalk=.95, walk_in_road=.85, park=_stand(.3, 0, .1, .1, .5), see=("streets walled with scooters parked handlebar to handlebar",), sure=.5),
    "AF": _row(INDIA, "pakistan", _tw(.18, .01, .06, 0, rickshaw=.10, taxi=.08, sedan=.24, wagon=.06), "gulf", age=21, livery=dict(taxi="yellow/white", rickshaw="blue .4, red, green"), wheel_right=.12, dirt=.9, livestock=("donkey_cart", "goat", "sheep", "cow"), see=("nothing but Toyota Corollas, most of them white or yellow",), sure=.3),
    # ---- South-East Asia
    "TH": _row(MEKONG, "thai", _tw(.10, .30, .01, .003, rickshaw=.012, minibus=.015), age=12.7, dirt=.25, livery=dict(taxi="yellow/green .3, pink .25, green, blue, orange", rickshaw="blue/yellow .6, green", minibus="red .5, blue, white", bus="red .3, blue, white, orange"), lane_discipline=.6, turn_on_red=True,
               priority="main", jaywalk=.6, walk_in_road=.5, follow=1.0, against=.15, park=_stand(.68, .04, .14, .11, .03), livestock=("dog", "cow", "elephant"), sure=.6),
    "VN": _row(MEKONG, "vietnam", _tw(.09, .73, .02, .035), "asia", age=9, livery=dict(taxi="white .4, green .2, turquoise .4", bus="green .4, red/yellow, blue"), dirt=.3, jaywalk=.95, walk_in_road=.8, pavement_obstructed=.9, priority="right", livestock=("dog", "buffalo", "chicken"),
               see=("scooters stand on the pavement and people walk in the road; the swarm parts round whoever crosses slowly",), sure=.65),
    "LA": _row(MEKONG, mix=_tw(.14, .42, .015, .006, rickshaw=.02), age=13, livery=dict(rickshaw="blue .5, red, green"), livestock=("dog", "buffalo", "cow", "goat"), sure=.45),
    "KH": _row(MEKONG, "mekong", _tw(.18, .42, .02, .006, rickshaw=.10), age=17, livery=dict(rickshaw="green .4, blue, yellow", taxi="white"), sure=.5),
    "MM": _row(MEKONG, "japan", _tw(.36, .18, .06, .03, rickshaw=.04, cycle_rickshaw=.03, sedan=.1), "asia", age=17, wheel_right=.75, livery=dict(taxi="white", bus="red .3, green, yellow, blue"), livestock=("cow", "bullock_cart", "dog", "horse_cart"), see=("right-hand-drive cars from Japan, though the country drives on the right",), sure=.45),
    "MY": _row(MEKONG, "malay", _tw(.10, .16, .005, .002), "asia", age=12, dirt=.25, livery=dict(taxi="red/white .5, blue, yellow", bus="red .3, blue, white"), lane_discipline=.75, priority="main", jaywalk=.6, walk_in_road=.35, pavement_obstructed=.4, follow=1.0, against=.1, filter=.95, cycle_colour="blue",
               park=_stand(.6, .13, .2, .05, .02), livestock=("dog", "cow", "goat"), see=("double-parked cars left in neutral with a phone number on the dash",), sure=.5),
    "SG": _row(MEKONG, "malay", _tw(.05, .035, .012, .01, taxi=.05, bus=.045, box_truck=.03, van=.05), "asia", age=6, old_share=.005, dirt=.05, livery=dict(taxi="blue .55, yellow .15, red .1, green, black, white", bus="green .7, red/white, purple"), lane_discipline=.9, priority="main", jaywalk=.3,
               walk_in_road=.03, pavement_obstructed=.08, follow=1.3, filter=.8, against=.01, cycle=_ride(.05, 0, .3), cycle_colour="red", open_shoulder_walk=.03, livestock=(), park=_stand(.45, .02, .43, 0, .1), full=.5, sure=.6),
    "BN": _row(MEKONG, "malay", _tw(.008, .004, .003), "asia", age=10, dirt=.2, lane_discipline=.85, priority="main", jaywalk=.35, walk_in_road=.2, pavement_obstructed=.15, follow=1.5, park=_stand(.35, .15, .47, .01, .02), livestock=("dog",), sure=.4),
    "ID": _row(MEKONG, "indonesia", _tw(.13, .57, .008, .003, rickshaw=.008, cycle_rickshaw=.004), "asia", age=12, dirt=.35, livery=dict(taxi="lightblue .7, white, silver", minibus="blue .3, green .3, red, yellow", rickshaw="blue", bus="red/white .3, blue, silver"), priority="main", jaywalk=.75, walk_in_road=.75, bus_lane="red", cycle_colour="green",
               livestock=("dog", "goat", "chicken", "horse_cart"), see=("green jackets and helmets of the motorcycle taxis",), sure=.55),
    "TL": _row(MEKONG, "indonesia", _tw(.26, .30, .01, minibus=.05, taxi=.02), age=14, livery=dict(taxi="yellow", minibus="blue .3, green, red"), livestock=("pig", "goat", "dog", "chicken"), sure=.3),
    "PH": _row(MEKONG, "philippines", _tw(.16, .20, .015, .015, rickshaw=.12, cycle_rickshaw=.015), "asia", age=13, livery=dict(taxi="white", minibus="silver/blue .2, silver/red .2, silver/green .1, red/yellow .15, blue/yellow, yellow/red, green/yellow, white/blue", rickshaw="blue/yellow .2, red/yellow .2, green/yellow .15, silver/red .15, yellow/blue, white/green"), turn_on_red=True, lane_discipline=.45, priority="right", cycle=_ride(.01, .04, .02), cycle_colour="green",
               livestock=("dog", "chicken", "cow", "buffalo"), see=("jeepneys with chrome horses and names; motorcycles with sidecars for taxis",), sure=.55),
    # ---- East Asia
    "CN": _row(None, "china", _tw(.03, .05, .05, .20, rickshaw=.02), "china", hours="asia", age=8, old_share=.02, dirt=.25, full=.75, livery=dict(taxi="blue .25, green .2, yellow .2, red, white", bus="green .3, blue, white, red", bicycle="yellow .35, blue .35, lightblue"), park=_stand(.6, .08, .15, .15, .02),
               against=.15, lane_discipline=.6, filter=.9, follow=1.0, turn_on_red=True, priority="right", jaywalk=.55, walk_in_road=.3, pavement_obstructed=.45, cycle=_ride(.35, .2, .05), cycle_colour=None, open_shoulder_walk=.3, livestock=("dog", "goat"), speed_open=80,
               see=("silent electric scooters by the hundred at every light", "shared bicycles in drifts by the metro", "green number plates on electric cars"), sure=.55),
    "HK": _row(None, "china", _tw(.025, .01, .008, .002, taxi=.13, bus=.09, minibus=.045, van=.10, box_truck=.05), "asia", hours="asia", age=9, dirt=.15, full=.85, livery=dict(taxi="red/silver .85, green/white .14, lightblue/white", bus="red .45, white, yellow, gold", minibus="cream/green .7, cream/red"),
               park=_stand(.62, .02, .18, .01, .17), against=.05, lane_discipline=.85, filter=.6, follow=1.1, priority="main", jaywalk=.5, walk_in_road=.2, pavement_obstructed=.35, cycle=_ride(.05, 0, .02), open_shoulder_walk=.05, livestock=("cow",), speed_town=50, speed_open=70, sure=.6,
               see=("double-decker buses nose to tail", "a yellow line and no stopping on nearly every kerb")),
    "MO": _row(None, "china", _tw(.10, .30, .003, 0, taxi=.05, bus=.05), "asia", hours="asia", age=10, dirt=.2, full=.9, livery=dict(taxi="black", bus="blue .5, yellow"), park=_stand(.7, .03, .2, .04, .03), lane_discipline=.75, filter=.95, follow=1.0, priority="main", jaywalk=.55, walk_in_road=.2, pavement_obstructed=.3,
               cycle=_ride(.01, 0, .02), livestock=(), speed_open=60, sure=.45),
    "TW": _row(None, "taiwan", _tw(.05, .43, .02, .012), "asia", hours="asia", age=11, dirt=.35, full=.9, livery=dict(taxi="yellow", bus="blue .3, green, white, red", bicycle="yellow/white .7, orange"), park=_stand(.72, .02, .12, .08, .06), against=.12, lane_discipline=.6, filter=1, follow=1.0, priority="right", jaywalk=.45,
               walk_in_road=.55, pavement_obstructed=.7, cycle=_ride(.04, .01, .2), open_shoulder_walk=.1, livestock=("dog",), speed_open=70, see=("boxes painted at the lights for scooters to wait in front of the cars", "rows of parked scooters under every arcade"), sure=.55),
    "JP": _row(None, "japan", _tw(.018, .025, .10, .025), "japan", hours="commuter", age=9.4, old_share=.08, dirt=.06, full=.1, livery=dict(taxi="indigo .45, black .3, yellow, green, white", bus="white/blue .3, green/white, red/white, cream/red"), park=_stand(.04, 0, .03, 0, .93), against=.02, lane_discipline=.96, filter=.6, follow=1.6,
               priority="main", jaywalk=.12, walk_in_road=.35, pavement_obstructed=.12, cycle=_ride(.02, .06, .32), cycle_colour="blue", cycle_where="conflicts", open_shoulder_walk=.06, bus_lane="brown", speed_town=40, speed_open=60,
               see=("no cars left in the street overnight: one must prove a place to park before buying one", "small streets with a painted line for a pavement", "vans that stop with their hazard lights on"), sure=.65),
    "KR": _row(None, "korea", _tw(.04, .02, .012, .008), "korea", hours="asia", age=9, old_share=.04, dirt=.15, full=.85, livery=dict(taxi="orange .3, silver .4, white, black", bus="blue .45, green .4, red"), park=_stand(.6, .02, .24, .11, .03), against=.3, lane_discipline=.75, filter=.85, follow=1.1, turn_on_red=True,
               priority="right", jaywalk=.25, walk_in_road=.45, pavement_obstructed=.35, cycle=_ride(.03, .02, .22), cycle_colour="red", open_shoulder_walk=.12, bus_lane=None, speed_open=80, see=("foam blocks stuck to car doors", "delivery motorcycles that take the pavement", "bus lanes marked with a blue line"), sure=.6),
    "KP": _row(None, "nkorea", _tw(.03, .01, .30, .06, tram=.01), "asia", hours="africa", age=16, dirt=.2, full=.03, park=_stand(.2, .1, .2, 0, .5), against=.02, lane_discipline=.85, filter=.2, follow=2.5, priority="main", jaywalk=.15, walk_in_road=.4, pavement_obstructed=.05, cycle=_ride(.05, .05, .4), open_shoulder_walk=.9,
               livestock=("cow", "bullock_cart"), see=("wide roads with hardly a car",), sure=.3),
    # ---- North America
    "US": AMERICA, "PR": _row(AMERICA, mix=_tw(.012, .004, .006), livery=dict(taxi="white"), follow=1.3, lane_discipline=.7, jaywalk=.5, open_shoulder_walk=.1, livestock=("horse", "dog", "chicken"), sure=.45),
    "CA": _row(AMERICA, "canada", _tw(.005, .003, .014, .007), age=10.5, old_share=.1, dirt=.32, livery=dict(taxi="yellow .3, white, black, orange/green, blue"), jaywalk=.42, sure=.6),
    "PM": _row(AMERICA, "france", _tw(.01, .005, .005), "north-america", turn_on_red=False, priority="right", full=.3, sure=.25), "BM": _row(CARIB, "isles", _tw(.10, .30, .01, city=.10), age=9, dirt=.1, lane_discipline=.9, livestock=(), see=("one car to a household, and small ones: the law says so",), livery=dict(bus="pink", taxi="white .6, grey"), sure=.45),
    "MX": _row(CENTRAL, "mexico", _tw(.07, .025, .015, .003, rickshaw=.008), "south-america", age=16, livery=dict(taxi="white/pink .2, white .3, yellow, green/white, red/white", bus="white .4, green, blue, red", minibus="white/green .5, grey/green"), turn_on_red=True, priority="all_way_stop", cycle=_ride(.02, .03, .02), cycle_colour="green",
               open_shoulder_walk=.3, livestock=("dog", "horse", "cow", "donkey"), see=("speed humps at the edge of every village", "folding chairs and crates keeping a parking place"), sure=.55),
    # ---- Central America and the Caribbean
    "GT": _row(CENTRAL, mix=_tw(.27, .03, .01, rickshaw=.05), livery=dict(taxi="white .6, yellow", rickshaw="red .6, blue", bus="red .4, green, blue, yellow"), sure=.45), "BZ": _row(CENTRAL, "isles", _tw(.08, .02, .05), priority="main", livery=dict(bus="white .4, yellow, green"), sure=.3),
    "SV": _row(CENTRAL, mix=_tw(.22, .02, .01, rickshaw=.02), livery=dict(taxi="yellow"), sure=.4), "HN": _row(CENTRAL, mix=_tw(.24, .02, .015, rickshaw=.04), livery=dict(taxi="white"), sure=.35),
    "NI": _row(CENTRAL, mix=_tw(.3, .02, .05, rickshaw=.04), livestock=("horse_cart", "cow", "dog", "bullock_cart"), sure=.35), "CR": _row(CENTRAL, "latin", _tw(.17, .02, .015), age=17, livery=dict(taxi="red", bus="white .4, blue, red"), turn_on_red=True, see=("yellow hearts painted on the road where somebody was killed",), sure=.45),
    "PA": _row(CENTRAL, "latin", _tw(.05, .01, .006, taxi=.05), "north-america", age=12, livery=dict(taxi="yellow", bus="white/orange"), sure=.4),
    "CU": _row(LATIN, "cuba", _tw(.10, .05, .08, .10, rickshaw=.02, cycle_rickshaw=.03), "cuba", age=36, old_share=.72, dirt=.45, full=.08, busy=.3, lane_discipline=.6, follow=1.6, jaywalk=.8, walk_in_road=.7, livery=dict(taxi="pink .15, red .15, turquoise .15, yellow .3, blue", bus="white .5, blue, red", rickshaw="yellow"),
               livestock=("horse_cart", "goat", "dog"), see=("American cars of the 1950s and Ladas", "horse carts for buses in country towns"), sure=.5),
    "DO": _row(CARIB, "isles", _tw(.32, .10, .01, minibus=.03), age=17, livery=dict(taxi="green .3, white, yellow"), turn_on_red=True, lane_discipline=.25, filter=1, jaywalk=.85, livestock=("dog", "cow", "horse", "chicken"), hours="late", sure=.5),
    "HT": _row(CARIB, "bush", _tw(.40, .02, .01, pickup=.12, minibus=.08), age=22, dirt=.85, lane_discipline=.2, livery=dict(minibus="red .3, blue, yellow, green"), livestock=("goat", "donkey", "dog", "pig"), open_shoulder_walk=.9, see=("tap-taps: pickups with benches and painted sides",), sure=.35),
    "JM": _row(CARIB, mix=_tw(.04, .01, .01, taxi=.06), age=15, livery=dict(taxi="white .5, silver"), lane_discipline=.45, sure=.4), "TT": _row(CARIB, "malay", _tw(.008, .003, .004, taxi=.04, minibus=.04), "asia", age=13, livery=dict(minibus="white/red .5, white/green, white/yellow"), sure=.35),
    "BB": _row(CARIB, mix=_tw(.01, .008, .01, minibus=.04), livery=dict(bus="blue/yellow", minibus="yellow/blue .6, white/red"), sure=.4), "BS": _row(CARIB, "us", _tw(.01, .01, .006, minibus=.02), wheel_right=.35, sure=.3),
    "PY": _row(LATIN, mix=_tw(.26, .04, .005), age=17, livery=dict(taxi="yellow"), livestock=("cow", "horse_cart", "dog"), sure=.35),
    # ---- South America
    "BR": _row(LATIN, "brazil", _tw(.17, .03, .018, .004), "south-america", age=11.5, livery=dict(taxi="white .5, yellow/blue .2, silver, red, orange", bus="blue .3, red, green, yellow, white"), lane_discipline=.65, follow=1.0, cycle=_ride(.03, .02, .03), cycle_colour="red", jaywalk=.6, sure=.55),
    "AR": _row(LATIN, mix=_tw(.12, .04, .02, .002, pickup=.09, taxi=.03), age=14, livery=dict(taxi="black/yellow .7, white", bus="blue .3, red, green, orange, white"), park_gap=.4, cycle=_ride(.03, .01, .02), jaywalk=.6, livestock=("horse_cart", "dog", "cow", "sheep"), see=("no stop signs at small crossroads: whoever noses in first",), sure=.5),
    "UY": _row(LATIN, mix=_tw(.20, .06, .02, pickup=.08), age=16, livery=dict(taxi="white/yellow", bus="white .4, blue, red"), lane_discipline=.7, livestock=("horse_cart", "dog", "cow"), sure=.4),
    "CL": _row(LATIN, mix=_tw(.035, .015, .022, .006, pickup=.12, taxi=.04, suv_small=.24), age=11.9, dirt=.35, livery=dict(taxi="black/yellow .85, yellow", bus="red/white .4, white, blue, green"), lane_discipline=.75, jaywalk=.45, walk_in_road=.15, bus_lane="red", cycle_colour="blue", cycle=_ride(.06, .02, .04), livestock=("dog",), see=("street dogs asleep on the pavement",), sure=.55),
    "PE": _row(ANDES, mix=_tw(.09, .01, .01, rickshaw=.12, minibus=.08), age=14, livery=dict(taxi="white .5, yellow .3, black", rickshaw="red .5, blue, yellow", minibus="white .5, blue, green"), lane_discipline=.25, follow=.7, sure=.5), "BO": _row(ANDES, mix=_tw(.12, .01, .006, minibus=.16, taxi=.05), age=18, livery=dict(minibus="white", taxi="white .7, yellow", bus="blue .4, red, green"), lane_discipline=.3, see=("Dodge buses of the 1960s, painted", "people in zebra suits teaching drivers to stop"), sure=.45),
    "EC": _row(ANDES, mix=_tw(.10, .01, .012, taxi=.06, bus=.03, minibus=.005, pickup=.12), age=16, livery=dict(taxi="yellow", bus="blue .5, green, red"), sure=.45), "CO": _row(LATIN, mix=_tw(.36, .05, .03, .004, taxi=.06, bus=.025), age=17.5, livery=dict(taxi="yellow", bus="red .35, blue .3, green, white"), turn_on_red=True, cycle=_ride(.06, .02, .05), livestock=("dog", "cow", "horse"), jaywalk=.7, sure=.55),
    "VE": _row(LATIN, mix=_tw(.24, .02, .005, pickup_big=.04, suv=.08), age=22, livery=dict(taxi="white", bus="red .5, white, blue"), full=.4, see=("great American sedans of the 1970s, rusting",), sure=.3),
    "GY": _row(CARIB, "malay", _tw(.10, .03, .03, minibus=.08), "asia", age=15, livery=dict(minibus="white/yellow", taxi="yellow"), livestock=("horse_cart", "cow", "goat", "donkey"), sure=.35), "SR": _row(CARIB, "malay", _tw(.05, .12, .03, minibus=.03), "asia", age=16, livestock=("dog", "cow"), sure=.35),
    "GF": _row(CARIB, "france", _tw(.03, .06, .02), age=11, priority="right", livestock=("dog",), sure=.3), "FK": _row(AUSTRAL, "newzealand", _tw(.01), "britain", age=16, dirt=.7, full=.2, livestock=("sheep", "cow"), cycle=_ride(0, 0, .02), cycle_colour=None, see=("Land Rovers and little else",), sure=.35),
    # ---- eastern Africa and the Horn
    "KE": _row(AFRICA_E, mix=_tw(.26, .005, .02, .002, rickshaw=.05, minibus=.11, bus=.02), age=15, livery=dict(taxi="white/yellow", minibus="white/yellow .6, black, red, blue, purple", bus="green .3, red, blue", rickshaw="yellow .3, blue, red"), see=("matatus painted with footballers and rappers, music loud, a tout at the door",), sure=.5),
    "UG": _row(AFRICA_E, mix=_tw(.42, .005, .02, minibus=.15), age=17, livery=dict(minibus="white/blue", taxi="white"), sure=.45), "TZ": _row(AFRICA_E, mix=_tw(.22, .01, .03, rickshaw=.13, minibus=.09), age=17, livery=dict(minibus="white/blue .3, white/green, white/red, white/yellow", rickshaw="blue .3, red, yellow, green"), sure=.45),
    "RW": _row(AFRICA_E, mix=_tw(.38, 0, .04, .005, minibus=.06), age=18, dirt=.3, lane_discipline=.75, jaywalk=.4, walk_in_road=.4, pavement_obstructed=.15, livery=dict(minibus="white"), livestock=("cow", "goat"), see=("motorcycle taxi riders in numbered bibs, each with a spare helmet",), sure=.45),
    "BI": _row(AFRICA_E, mix=_tw(.26, 0, .15, rickshaw=.06), age=21, livery=dict(minibus="white/blue"), see=("cyclists holding on to trucks going uphill",), sure=.3),
    "ET": _row(AFRICA_E, "ethiopia", _tw(.035, .005, .008, rickshaw=.10), age=20, livery=dict(minibus="blue/white", taxi="blue/white .5, yellow/green", rickshaw="blue", bus="red/yellow .4, blue"), livestock=("donkey", "goat", "sheep", "cow", "horse_cart", "camel"), open_shoulder_walk=1, sure=.45),
    "ER": _row(AFRICA_E, "ethiopia", _tw(.02, .01, .22, minibus=.08), age=26, old_share=.6, livery=dict(taxi="yellow", bus="red", minibus="white"), full=.15, lane_discipline=.6, livestock=("donkey_cart", "goat", "camel"), sure=.35), "DJ": _row(AFRICA_E, "ethiopia", _tw(.03, .02, .005, rickshaw=.04), livery=dict(taxi="green/white", minibus="white"), livestock=("goat", "camel"), sure=.3),
    "SO": _row(AFRICA_E, "bush", _tw(.05, .01, .004, rickshaw=.30), age=20, livery=dict(rickshaw="yellow"), livestock=("camel", "goat", "donkey_cart"), dirt=.8, wheel_right=.6, sure=.25),
    "MG": _row(AFRICA_E, "france", _tw(.09, .05, .06, 0, cycle_rickshaw=.08, rickshaw=.05, minibus=.09), age=24, livery=dict(taxi="cream .7, yellow", minibus="white .5, blue", cycle_rickshaw="red .3, blue, green, yellow"), livestock=("cow", "bullock_cart", "goat"), see=("Renault 4s and Citroën 2CVs for taxis",), sure=.45),
    "MU": _row(CARIB, "malay", _tw(.10, .14, .01, bus=.025), "asia", hours="commuter", age=11, dirt=.15, lane_discipline=.75, livery=dict(taxi="white", bus="red .3, blue, white"), livestock=("dog",), sure=.4), "SC": _row(CARIB, "malay", _tw(.012, .01, .008, bus=.03), "asia", age=9, dirt=.15, livery=dict(bus="blue"), livestock=("dog",), sure=.35),
    "RE": _row(CARIB, "france", _tw(.03, .05, .012), "europe", age=10, priority="right", livestock=("dog",), dirt=.2, sure=.35), "YT": _row(CARIB, "france", _tw(.03, .22, .006), "europe", age=12, priority="right", livestock=("goat", "cow"), sure=.25), "KM": _row(AFRICA_E, "france", _tw(.05, .06, .004), age=20, priority="right", livestock=("goat", "cow"), sure=.2),
    # ---- southern Africa
    "ZA": _row(AFRICA_S, mix=_tw(.012, .004, .006, minibus=.09), age=11, old_share=.2, livery=dict(minibus="white .9, silver", taxi="white .7, yellow, silver"), see=("robots, which is to say traffic lights", "white Toyota minibuses called by hand signs"), sure=.5),
    "NA": _row(AFRICA_S, "south-africa", _tw(.006, 0, .006, pickup=.22, taxi=.05), livestock=("cow", "goat", "donkey_cart"), dirt=.6, lane_discipline=.85, sure=.35), "BW": _row(AFRICA_S, mix=_tw(.004, 0, .004, taxi=.04, pickup=.17), livestock=("cow", "donkey", "goat"), livery=dict(minibus="white/blue"), age=14, sure=.4),
    "LS": _row(AFRICA_S, mix=_tw(.003, 0, .003, taxi=.06), livery=dict(taxi="white/yellow"), livestock=("horse", "cow", "sheep", "donkey"), sure=.3), "SZ": _row(AFRICA_S, mix=_tw(.004, 0, .004), livestock=("cow", "goat"), sure=.3),
    "ZW": _row(AFRICA_S, "bush", _tw(.01, 0, .03, minibus=.12, hatch=.24), "africa", age=17, livery=dict(minibus="white", taxi="white .5, yellow"), livestock=("cow", "goat", "donkey_cart"), see=("everybody weaves: round the potholes",), sure=.35), "ZM": _row(AFRICA_S, "bush", _tw(.02, 0, .06, minibus=.12), "africa", age=16, priority="main", livery=dict(minibus="blue/white", taxi="blue/white"), sure=.35),
    "MW": _row(AFRICA_E, "bush", _tw(.10, 0, .18, minibus=.11), age=18, livery=dict(minibus="white"), see=("bicycle taxis with a cushion over the back wheel",), sure=.35), "MZ": _row(AFRICA_E, "bush", _tw(.13, .02, .05, rickshaw=.05, minibus=.10), age=18, livery=dict(taxi="yellow/green", minibus="white", rickshaw="yellow/green"), sure=.35),
    "AO": _row(AFRICA_C, "bush", _tw(.18, .03, .005, minibus=.17, rickshaw=.02), "gulf", age=15, livery=dict(minibus="lightblue/white", taxi="lightblue/white"), livestock=("goat", "dog", "cow"), sure=.35),
    # ---- western and middle Africa
    "NG": _row(AFRICA_W, mix=_tw(.09, .005, .008, rickshaw=.13, minibus=.13, bus=.015), age=19, livery=dict(taxi="yellow/black .5, green/white, blue", minibus="yellow/black .5, white, red", rickshaw="yellow .8, green"), livestock=("goat", "cow", "dog"), sure=.4),
    "GH": _row(AFRICA_W, mix=_tw(.13, .01, .015, rickshaw=.05, taxi=.13, minibus=.11), age=17, lane_discipline=.5, livery=dict(taxi="white/yellow .4, silver/yellow, blue/yellow, red/yellow", minibus="white .5, blue, red", rickshaw="yellow .7, blue"), see=("taxis of every colour with yellow or orange wings", "a saying across every rear window"), sure=.45),
    "CI": _row(AFRICA_W, mix=_tw(.12, .01, .006, taxi=.17, minibus=.08), age=17, priority="right", livery=dict(taxi="orange .5, yellow, green, blue", minibus="white .4, blue, yellow"), sure=.4), "SN": _row(AFRICA_W, mix=_tw(.13, .06, .01, taxi=.13, minibus=.09), age=19, priority="right", livery=dict(taxi="black/yellow", minibus="white .5, blue/yellow", bus="blue .4, white"), livestock=("sheep", "goat", "horse_cart", "cow"),
               see=("cars rapides, blue and yellow with painted eyes, now fewer each year",), sure=.45),
    "BJ": _row(AFRICA_W, mix=_tw(.45, .20, .01, taxi=.02, rickshaw=.03), priority="right", livery=dict(taxi="white .5, yellow"), see=("motorcycle taxi riders all in yellow shirts", "petrol sold from glass jars at the roadside"), sure=.45), "TG": _row(AFRICA_W, mix=_tw(.48, .16, .01, rickshaw=.02), priority="right", sure=.45),
    "BF": _row(SAHEL, mix=_tw(.42, .26, .09, rickshaw=.03), livery=dict(taxi="green"), see=("streams of mopeds in lanes of their own beside the road",), cycle=_ride(.05, .01, .01), sure=.45), "ML": _row(SAHEL, mix=_tw(.44, .16, .02, rickshaw=.03, taxi=.05, minibus=.08), livery=dict(taxi="yellow", minibus="green"), sure=.35),
    "NE": _row(SAHEL, mix=_tw(.40, .06, .02, taxi=.09, rickshaw=.03), livery=dict(taxi="white/red"), livestock=("camel", "goat", "cow", "donkey_cart", "sheep"), sure=.3), "TD": _row(SAHEL, mix=_tw(.45, .03, .02, rickshaw=.05, taxi=.04), livery=dict(taxi="yellow", minibus="blue/white"), sure=.3), "MR": _row(SAHEL, "bush", _tw(.02, .01, .004, sedan=.38), livery=dict(taxi="yellow .4, green, white"), age=25, livestock=("goat", "camel", "donkey_cart"), see=("old Mercedes saloons without a straight panel",), sure=.3),
    "GN": _row(AFRICA_W, mix=_tw(.33, .02, .005, taxi=.10, rickshaw=.03), priority="right", livery=dict(taxi="yellow"), age=21, sure=.3), "GW": _row(AFRICA_W, mix=_tw(.12, .03, .02, taxi=.14, minibus=.12), livery=dict(taxi="blue/white", minibus="blue/yellow"), age=22, livestock=("goat", "pig", "cow"), sure=.25), "GM": _row(AFRICA_W, mix=_tw(.16, .02, .03, taxi=.18), livery=dict(taxi="yellow/green .8, green/white"), sure=.35),
    "SL": _row(AFRICA_W, mix=_tw(.38, .01, .004, rickshaw=.14, minibus=.10), livery=dict(rickshaw="yellow .4, blue, red", minibus="white .4, blue, red"), sure=.35), "LR": _row(AFRICA_W, mix=_tw(.34, .01, .003, rickshaw=.16, taxi=.10), livery=dict(taxi="yellow", rickshaw="yellow .5, green, red"), sure=.3), "CV": _row(LATIN, "iberia", _tw(.06, .03, .005, pickup=.09, minibus=.06, taxi=.04), age=16, livery=dict(taxi="beige .5, white, black/yellow", minibus="white"), livestock=("dog", "goat", "donkey"), sure=.35),
    "CM": _row(AFRICA_C, "west-africa", _tw(.28, .01, .003, taxi=.22), priority="right", livery=dict(taxi="yellow"), sure=.4), "CF": _row(AFRICA_C, mix=_tw(.45, 0, .02, taxi=.08), livery=dict(taxi="yellow"), sure=.25), "GQ": _row(AFRICA_C, "west-africa", _tw(.05, 0, .002, taxi=.2, suv=.14), livery=dict(taxi="white .6, red"), age=14, sure=.25), "GA": _row(AFRICA_C, "west-africa", _tw(.01, 0, .002, taxi=.22, suv=.14), priority="right", livery=dict(taxi="red/white .6, green/white"), age=15, sure=.3),
    "CG": _row(AFRICA_C, "west-africa", _tw(.12, 0, .002, taxi=.24, minibus=.08), priority="right", livery=dict(taxi="green/white .6, blue/white", minibus="green/white"), sure=.35), "CD": _row(AFRICA_C, mix=_tw(.33, 0, .01, taxi=.12, minibus=.10), livery=dict(taxi="yellow", minibus="yellow", bus="yellow .4, white, blue"), wheel_right=.25, livestock=("goat", "pig", "dog", "cow"), see=("wooden scooters piled with sacks round Goma", "robots in aluminium that direct the traffic of Kinshasa"), sure=.4),
    "ST": _row(AFRICA_C, "bush", _tw(.42, .03, .01, taxi=.08), livery=dict(taxi="yellow"), full=.2, sure=.25), "SH": _row(CARIB, "britain", _tw(.02, .01, .004), "britain", age=15, livestock=("donkey", "chicken"), full=.3, sure=.3),
    # ---- the south seas
    "AU": _row(AUSTRAL, livery=dict(taxi="white .45, yellow .3, silver, black", bus="white/blue .4, blue, green, orange"), bus_lane="red", see=("two and three trailers behind one truck in the outback",), sure=.6),
    "NZ": _row(AUSTRAL, "newzealand", _tw(.008, .003, .016, .01), age=14.7, old_share=.22, bus_lane="green", livestock=("sheep", "cow"), wheel_right=1, sure=.55), "NF": _row(AUSTRAL, "newzealand", age=17, full=.1, livestock=("cow",), sure=.3), "CX": _row(AUSTRAL, "australia", full=.1, livestock=("chicken",), sure=.25), "CC": _row(PACIFIC, mix=_tw(.02, .1, .15), full=.1, livestock=("chicken",), sure=.25),
    "PG": _row(PACIFIC, mix=_tw(.006, 0, .006, minibus=.12, suv=.18), age=14, dirt=.7, livery=dict(minibus="white .8, yellow", taxi="yellow .6, white"), lane_discipline=.4, priority="none", open_shoulder_walk=.95, livestock=("pig", "dog", "chicken"), sure=.35), "FJ": _row(PACIFIC, mix=_tw(.006, .003, .004, taxi=.12, bus=.05, minibus=.04), age=14, livery=dict(taxi="yellow", minibus="yellow", bus="white .3, blue, green, red"), livestock=("cow", "horse", "goat", "dog"), see=("country buses with no glass in the windows",), speed_town=50, speed_open=80, sure=.4),
    "SB": _row(PACIFIC, mix=_tw(.01, 0, .003, taxi=.14, minibus=.10), sure=.25), "VU": _row(PACIFIC, mix=_tw(.02, .02, .004, minibus=.16, taxi=.05), sure=.3), "NC": _row(PACIFIC, "france", _tw(.02, .03, .008, pickup=.16), "europe", age=11, priority="right", speed_town=50, speed_open=110, livestock=("cow", "horse"), sure=.3), "PF": _row(PACIFIC, "france", _tw(.03, .14, .02, pickup=.13), "europe", age=10, priority="right", livestock=("dog", "chicken"), sure=.35),
    "WF": _row(PACIFIC, "france", _tw(.03, .1, .01, pickup=.2), "europe", priority="right", livestock=("pig", "chicken"), sure=.2), "WS": _row(PACIFIC, mix=_tw(.006, .004, .006, taxi=.10, bus=.05), turn_on_red=True, livery=dict(taxi="white", bus="red .3, blue, yellow, green"), livestock=("pig", "dog", "chicken", "horse"), see=("wooden buses with painted sides",), sure=.4), "AS": _row(PACIFIC, "us", _tw(.004, 0, .003, bus=.05, pickup=.2), "north-america", turn_on_red=True, sure=.3),
    "TO": _row(PACIFIC, mix=_tw(.006, .004, .008, minivan=.12), livestock=("pig", "dog", "horse"), sure=.3), "TV": _row(PACIFIC, mix=_tw(.25, .35, .03), full=.05, livestock=("pig", "dog", "chicken"), sure=.35), "KI": _row(PACIFIC, mix=_tw(.08, .10, .04, minibus=.12), livestock=("pig", "dog"), sure=.3), "NR": _row(PACIFIC, mix=_tw(.12, .10, .01), sure=.25), "TK": _row(PACIFIC, mix=_tw(.05, .05, .1), full=.02, sure=.2), "NU": _row(PACIFIC, mix=_tw(.03, .04, .01), sure=.25),
    "CK": _row(PACIFIC, mix=_tw(.08, .42, .01), livestock=("chicken", "dog", "pig", "goat"), see=("everybody on a small scooter, buses marked clockwise and anticlockwise",), sure=.4), "PN": _row(PACIFIC, mix=_tw(.75, 0, .02), full=.02, dirt=.9, park=_stand(.2, 0, .1, 0, .7), see=("quad bikes only",), sure=.35), "FM": _row(PACIFIC, wheel_right=.7, sure=.3), "MH": _row(PACIFIC, mix=_tw(.01, .02, .02, taxi=.12), wheel_right=.3, sure=.3), "PW": _row(PACIFIC, mix=_tw(.004, .006, .004), wheel_right=.75, sure=.35),
    "GU": _row(AMERICA, mix=_tw(.012, .004, .003, pickup=.12), age=12, full=.2, sure=.35), "MP": _row(AMERICA, mix=_tw(.01, .01, .004, pickup=.12), age=13, full=.2, livestock=("dog",), sure=.3), "UM": _row(AMERICA, mix=_tw(.01, .01, .25, pickup=.25), full=.05, sure=.15),
    # ---- not lived in, or hardly
    "AQ": _row(None, "us", _tw(0, 0, 0, truck=.2, van=.2, pickup_big=.3), "north-america", full=.1, dirt=.6, speed_town=25, speed_open=50, jaywalk=.9, walk_in_road=.9, see=("tracked snow vehicles and pickups on tracks or fat tyres",), sure=.2),
}
# islands that take after another place, more or less
for _codes, _like, _much in (
    ("GG JE IM", _row(TRAFFIC["GB"], full=.6, livery=dict(taxi="white .4, black, silver", bus="green .4, red, white")), .35),
    ("AG DM GD KN LC VC AI MS", CARIB, .3), ("TC KY VG", _row(CARIB, "us", _tw(.01, .02, .01), wheel_right=.5), .3), ("VI", _row(CARIB, "us", _tw(.01, .01, .005), turn_on_red=True, see=("traffic keeps left, in cars built to keep right",)), .35),
    ("AW CW SX BQ", _row(CARIB, mix=_tw(.02, .05, .01), priority="right"), .3), ("GP MQ MF BL", _row(CARIB, "france", _tw(.025, .05, .01), "europe", priority="right"), .3),
    ("BV HM GS TF IO", _row(PACIFIC, full=.02, livestock=(), see=("a few station vehicles at most",)), .1),
):
    for _c in _codes.split():
        TRAFFIC[_c] = replace(_like, sure=_much)

# ------------------------------------------------------------------------------------------------ side of the road, limits
LEFT = set(("GB IE IM JE GG MT CY AU NZ JP HK MO TH MY SG ID BN TL PG IN PK BD LK NP BT MV ZA NA BW ZW ZM MZ MW TZ KE UG LS SZ MU SC JM BB TT BS GD LC VC DM KN AG AI VG VI MS KY TC BM GY SR FK SH FJ TO WS "
            "TV KI SB NR CK NU TK PN CX CC NF IO").split())

# usual limit in a town and on a two-way country road, km/h. Wikipedia's table, then WHO's profiles of 2023 and 2015, then OpenStreetMap's defaults
_LIMITS = """
AL 40 80, AD 50 90, AR 50 110, AU 50 100, AT 50 100, AZ 60 90, AM 60 90, BD 40 80, BH 50 90, BY 60 90, BE 50 90, BT 30 50, BA 50 80, BW 60 80, BR 50 100, BN 50 80, BG 50 90, CA 50 80, CL 50 90, CN 50 70, HK 50 70, MO 50 60,
CO 50 90, CR 45 80, HR 50 80, CY 50 80, CZ 50 90, DK 50 80, FO 50 80, GL 50 60, EE 50 90, EG 60 90, FI 50 80, AX 50 70, FR 50 80, GE 60 80, DE 50 100, GR 50 80, HU 50 90, IS 50 90, IN 50 70, ID 50 80, IR 60 95, IE 50 80, IL 50 90,
IT 50 90, JM 50 80, JP 40 60, JO 60 80, KZ 60 100, KR 50 80, LV 50 90, LB 50 80, LI 50 80, LT 50 90, LU 50 90, MK 50 80, MY 60 90, MT 50 80, MX 50 90, MD 50 90, MC 50 50, MA 60 100, NL 50 80, NZ 50 100, KP 40 70, NO 50 80, PK 50 90,
PE 50 90, PH 40 80, PL 50 90, PT 50 90, RO 50 90, RU 60 90, SM 50 70, SA 50 110, RS 50 80, SG 50 60, SK 50 90, SI 50 90, ZA 60 100, ES 50 90, SE 50 80, CH 50 80, TW 50 70, TH 60 90, TR 50 90, UA 50 90, AE 60 100, GB 48 96, GI 50 50,
IM 48 96, JE 48 64, GG 40 56, US 40 88, PR 40 72, VA 30 30, VE 60 90, VN 50 80, ZW 60 120, LK 50 70, NP 40 80, MM 48 80, KH 40 90, LA 40 90, MV 30 30, DO 60 80, KE 50 100, UG 50 80, RW 40 80, NG 50 80, TZ 50 80, PS 50 80, PY 50 110,
SV 50 90, TL 50 90, TN 50 90, TT 50 80, SN 50 90, SD 50 90, TD 60 90, SS 45 90, SH 48 48, PN 48 48, TV 40 40, SX 50 50, AO 60 90, BF 50 90, BI 60 90, CM 60 100, CV 50 80, CF 60 100, KM 30 60, CG 60 90, CD 60 90, ER 60 100, ET 50 80,
GM 50 80, GH 50 90, GW 60 90, LS 50 80, LR 40 72, MG 50 80, MW 50 80, ML 50 90, MR 60 100, MU 50 80, MZ 60 100, NA 60 120, NE 50 90, ST 40 60, SC 40 65, SL 50 80, SZ 60 80, TG 50 90, ZM 50 100, DZ 50 100, CI 60 90, CK 50 50, KI 40 60,
MH 40 40, MN 60 80, PG 60 75, WS 40 56, UZ 60 100, KG 60 90, TJ 60 90, TM 60 90, CU 50 90, EC 50 90, BO 40 80, UY 45 90, IQ 60 100, SY 50 80, LY 50 85, KW 45 80, QA 60 100, OM 60 100, YE 50 100, GT 50 80, HN 40 80, NI 45 80, PA 50 80,
AG 32 64, AI 48 48, AW 50 80, BL 45 50, BQ 40 60, CW 40 80, CX 50 90, DM 48 48, EH 60 100, GD 40 60, GU 40 56, KN 32 64, LC 48 64, MF 50 50, MP 40 56, MS 32 64, NF 50 50, PM 50 70, SJ 50 80, TC 32 64, UM 40 56, VC 32 48, VG 32 64, VI 32 56, AQ 25 50,
BZ 40 88, HT 40 80, BS 40 72, BB 60 80, GY 48 80, SR 40 80, GF 50 80, RE 50 80, YT 50 80, GP 50 80, MQ 50 80, BM 35 35, KY 48 64, FK 40 64, AF 50 90, SO 40 80, DJ 50 80, GA 60 90, GQ 60 90, GN 60 90, BJ 50 90, XK 50 80, ME 50 80
"""
for _p in _LIMITS.replace("\n", " ").split(","):
    _c, _a, _b = _p.split()
    TRAFFIC[_c] = replace(TRAFFIC[_c], speed_town=float(_a), speed_open=float(_b))
for _c, _t in list(TRAFFIC.items()):
    if _c in LEFT:
        TRAFFIC[_c] = replace(_t, left=True, wheel_right=0.0 if _c == "VI" else _t.wheel_right or .97)

# ------------------------------------------------------------------------------------------------ places that differ from their country
# Any field of Traffic, plus `mix`: shares of the street that are laid down as they stand, the rest of the country's own mix shrunk to
# make room. Liveries are in the short form of _livery() and are laid over the country's.
REGIONS: dict[str, dict] = {
    **{k: dict(mix=dict(pickup_big=.19, pickup=.06)) for k in "US-TX US-OK US-KS US-NE US-SD US-ND US-ID US-AR US-LA US-MS US-AL US-NM US-WV US-KY US-TN".split()},
    **{k: dict(mix=dict(pickup_big=.25, pickup=.08), dirt=.4) for k in "US-WY US-MT US-AK".split()},
    "US-CA": dict(mix=dict(pickup_big=.09), filter=.7, dirt=.15, see=("the commonest place in the country for a Tesla",)), "US-NJ": dict(jaywalk=.55), "US-HI": dict(mix=dict(pickup=.13, pickup_big=.05, scooter=.02), dirt=.15, full=.7), "US-DC": dict(turn_on_red=False, full=.75),
    "US-FL": dict(mix=dict(pickup_big=.09, motorcycle=.01), dirt=.12, age=11.5), "US-MI": dict(dirt=.35, see=("rust along the sills from road salt",)),
    "CA-QC": dict(mix=dict(hatch=.14, pickup_big=.09), cycle=dict(track=.05, lane=.12, road=.8, pavement=.03)), "CA-AB": dict(mix=dict(pickup_big=.2)), "CA-SK": dict(mix=dict(pickup_big=.23)),
    "GB-SCT": dict(park=dict(parallel=.85, angled=.03, perpendicular=.1, half_on_pavement=.01, none=.01), see=("pavement parking has been against the law since December 2023",)), "GB-NIR": dict(livery=dict(bus="blue/white .5, purple, white")),
    "RU-PRI": dict(wheel_right=.75, see=("most cars come used from Japan",)), "RU-KHA": dict(wheel_right=.5), "RU-SAK": dict(wheel_right=.8), "RU-KAM": dict(wheel_right=.75), "RU-SA": dict(wheel_right=.5, dirt=.8),
    "IN-MH": dict(livery=dict(rickshaw="black/yellow .93, green/yellow")), "IN-KL": dict(lane_discipline=.35, dirt=.4, livery=dict(rickshaw="black/yellow .9, green/yellow")), "IN-TN": dict(livery=dict(rickshaw="yellow/yellow .7, yellow/black")), "IN-GA": dict(livery=dict(rickshaw="black/yellow"), mix=dict(scooter=.32, motorcycle=.2)), "IN-MZ": dict(lane_discipline=.6, see=("queues that nobody jumps",)), "IN-LA": dict(mix=dict(scooter=.06, motorcycle=.12, truck=.1), dirt=.85),
    "ID-BA": dict(mix=dict(scooter=.66, motorcycle=.1)), "BE-VLG": dict(mix=dict(bicycle=.14, ebike=.09)), "BE-WAL": dict(mix=dict(bicycle=.02, ebike=.01)), "AU-NT": dict(mix=dict(pickup=.24, suv=.2), dirt=.5), "TR-34": dict(follow=.8),
    "CN-HK": {}, "CN-MO": {}, "CN-54": dict(mix=dict(ebike=.12, suv=.16), livestock=("yak", "sheep", "cow")), "CN-65": dict(mix=dict(ebike=.18, rickshaw=.04), livestock=("sheep", "donkey_cart", "goat")),
}
_BIKES = dict(track=.42, lane=.25, road=.31, pavement=.02)
CITIES: dict[str, dict] = {
    # ---- North America
    "US-NY/New York": dict(mix=dict(taxi=.055, suv=.23, bicycle=.05, ebike=.045, scooter=.012, bus=.02, box_truck=.03, pickup_big=.035), livery=dict(taxi="yellow .93, green", bus="white/blue .5, blue/yellow", bicycle="blue .4, black .3, white, grey"), turn_on_red=False, jaywalk=.92, bus_lane="red", full=.97,
                           park_gap=.45, follow=1.2, lane_discipline=.6, speed_town=40, by_hour=HOURS["asia"], cycle=dict(track=.09, lane=.16, road=.74, pavement=.01), see=("Citi Bikes in long docks where cars would stand", "delivery riders on electric bicycles", "black Suburbans and Toyotas with T-plates for hire", "steam from the manholes"), sure=.65),
    "US-CA/San Francisco": dict(mix=dict(taxi=.012, suv_small=.29, bus=.022, tram=.008, bicycle=.03, ebike=.02), livery=dict(taxi="yellow .4, green, white, red/white", bus="silver/red", tram="silver/red .7, green/cream, maroon/cream"), bus_lane="red", full=.92, park=dict(parallel=.62, angled=.12, perpendicular=.23, half_on_pavement=.02, none=.01),
                                 see=("Waymo's white Jaguars with a turning dome on the roof and nobody at the wheel", "cable cars on Powell, Mason, Hyde and California", "wheels turned to the kerb on every hill", "electric trolleybuses under wires"), sure=.6),
    "US-CA/Los Angeles": dict(mix=dict(sedan=.3, suv_small=.25), livery=dict(bus="orange .7, red, silver"), dirt=.12, jaywalk=.25, see=("Waymo cars west of downtown", "Teslas everywhere"), sure=.5), "US-AZ/Phoenix": dict(dirt=.2, see=("Waymo cars",), sure=.45),
    "US-TX/Austin": dict(see=("Waymo cars",), sure=.4), "US-GA/Atlanta": dict(see=("Waymo cars",), sure=.4), "US-IL/Chicago": dict(mix=dict(taxi=.012, bus=.02, bicycle=.02), livery=dict(taxi="yellow .4, blue, green, white", bus="white/blue"), full=.8, park_gap=.6, see=("chairs that keep a dug-out parking place after snow",), sure=.5),
    "US-MA/Boston": dict(mix=dict(taxi=.01, bicycle=.03, tram=.002), livery=dict(taxi="white", bus="white/yellow", tram="green"), jaywalk=.9, full=.9, sure=.5), "US-DC/Washington": dict(mix=dict(taxi=.02, bus=.02, bicycle=.025), livery=dict(taxi="red/grey", bus="red/silver", bicycle="red"), turn_on_red=False, bus_lane="red", full=.8, sure=.5),
    "US-PA/Philadelphia": dict(mix=dict(tram=.004, bus=.02), park=dict(parallel=.82, angled=.05, perpendicular=.05, half_on_pavement=.07, none=.01), full=.92, jaywalk=.75, see=("cars parked down the middle of South Broad Street",), sure=.45), "US-LA/New Orleans": dict(mix=dict(tram=.006), livery=dict(tram="green .6, red"), see=("green streetcars on St Charles", "mule carriages by Jackson Square"), sure=.45),
    "US-OR/Portland": dict(mix=dict(tram=.006, bicycle=.05), jaywalk=.35, livery=dict(tram="white/blue .6, blue, green, orange"), sure=.45), "US-WA/Seattle": dict(jaywalk=.2, bus_lane="red", mix=dict(bus=.02), sure=.4), "US-NV/Las Vegas": dict(mix=dict(taxi=.04), livery=dict(taxi="yellow .3, white, blue, red"), jaywalk=.35, sure=.4),
    "US-HI/Honolulu": dict(mix=dict(scooter=.02, pickup=.1), livery=dict(bus="white/yellow"), full=.8, sure=.4), "CA-ON/Toronto": dict(mix=dict(tram=.008, taxi=.015, bicycle=.03), livery=dict(tram="red/white", bus="red/white", taxi="orange/green .5, white, black"), full=.8, sure=.55),
    "CA-QC/Montreal": dict(turn_on_red=False, mix=dict(bicycle=.05), livery=dict(bus="blue/white", taxi="white .4, black, silver", bicycle="silver .5, blue"), full=.9, jaywalk=.75, sure=.5), "CA-BC/Vancouver": dict(mix=dict(bus=.02, bicycle=.03), livery=dict(taxi="yellow .5, black/white", bus="blue/yellow .6, blue"), dirt=.15, sure=.45),
    "MX-CMX/Mexico City": dict(mix=dict(taxi=.09, bus=.022, minibus=.03, motorcycle=.1), livery=dict(taxi="white/pink .85, red/gold", bus="red .6, purple, green", minibus="green/white .6, purple/white", bicycle="green"), turn_on_red=False, lane_discipline=.5, full=.8, see=("boulders and water bottles that keep parking places",), sure=.55),
    "GT-SA/Antigua Guatemala": dict(mix=dict(rickshaw=.12, bus=.05), see=("chicken buses, chromed and painted, in the yard by the market",), sure=.45), "CU-HAB/Havana": dict(mix=dict(taxi=.17, sedan=.36), livery=dict(taxi="pink .15, red .2, turquoise .2, yellow .2, green, blue"), see=("open American cars of the 1950s waiting by the Capitol", "yellow egg-shaped coco-taxis", "Ladas"), sure=.55),
    # ---- South America
    "BR-RJ/Rio de Janeiro": dict(mix=dict(taxi=.06, bus=.035, tram=.001), livery=dict(taxi="yellow/blue", bus="white .4, blue, red, yellow", tram="yellow", bicycle="orange"), sure=.5), "BR-SP/São Paulo": dict(mix=dict(taxi=.03, bus=.03, motorcycle=.22), livery=dict(taxi="white"), cycle=dict(track=.03, lane=.05, road=.9, pavement=.02), cycle_where="whole", see=("motorcycle couriers down the gap between the lanes, horns going",), sure=.55),
    "BR-PR/Curitiba": dict(mix=dict(bus=.03), livery=dict(taxi="orange", bus="red .4, orange, yellow, silver"), see=("glass tubes for bus stops",), sure=.5), "AR-C/Buenos Aires": dict(mix=dict(taxi=.10, bus=.05), livery=dict(taxi="black/yellow", bus="red .2, blue .2, green .15, orange, white, yellow", bicycle="yellow"), full=.92, park_gap=.3, sure=.55),
    "CO-DC/Bogotá": dict(mix=dict(taxi=.09, bus=.035, bicycle=.06), livery=dict(taxi="yellow", bus="red .4, blue .45, green"), see=("jointed red buses in their own lanes",), sure=.55), "CO-ANT/Medellín": dict(mix=dict(motorcycle=.42, taxi=.08), livery=dict(taxi="yellow"), sure=.5), "PE-LMA/Lima": dict(mix=dict(minibus=.10, taxi=.10), livery=dict(taxi="white .5, yellow .3, silver"), follow=.6, sure=.5),
    "PE-CUS/Cusco": dict(mix=dict(taxi=.16), livery=dict(taxi="white"), sure=.45), "EC-P/Quito": dict(mix=dict(taxi=.10, bus=.04), livery=dict(taxi="yellow", bus="blue .5, green, red"), sure=.5), "BO-L/La Paz": dict(mix=dict(minibus=.27, bus=.03), livery=dict(minibus="white"), see=("cable cars overhead where a metro might be",), sure=.5),
    "CL-RM/Santiago": dict(mix=dict(taxi=.05, bus=.03), livery=dict(taxi="black/yellow", bus="red/white .8, white/green"), bus_lane="red", sure=.5), "UY-MO/Montevideo": dict(livery=dict(taxi="white/yellow"), see=("horse carts collecting waste, fewer each year",), sure=.4), "CR-SJ/San José": dict(mix=dict(taxi=.05), livery=dict(taxi="red"), sure=.5),
    # ---- the British Isles and northern Europe
    "GB-ENG/London": dict(mix=dict(taxi=.055, bus=.045, bicycle=.09, ebike=.03, van=.14, motorcycle=.02, scooter=.02), livery=dict(taxi="black .88, green, blue, silver", bus="red", bicycle="red .3, white/green .4, black"), park=dict(parallel=.93, angled=.01, perpendicular=.04, half_on_pavement=.01, none=.01), full=.85, jaywalk=.9, age=7.5, old_share=.03, speed_town=32,
                          cycle=dict(track=.06, lane=.09, road=.84, pavement=.01), cycle_colour="blue", bus_lane="red", see=("double-deckers", "hire bicycles left on the pavement", "red lines at the kerb: no stopping", "zebra crossings with zigzags and orange globes"), sure=.65),
    "GB-SCT/Edinburgh": dict(mix=dict(taxi=.035, bus=.035, tram=.003), livery=dict(taxi="black", bus="maroon/cream", tram="maroon/cream"), sure=.5), "GB-ENG/Manchester": dict(mix=dict(tram=.005, bus=.03), livery=dict(bus="yellow", tram="yellow/silver", taxi="black"), sure=.5), "GB-ENG/Oxford": dict(mix=dict(bicycle=.2, bus=.03), sure=.45), "GB-ENG/Cambridge": dict(mix=dict(bicycle=.28), cycle_colour="red", sure=.45),
    "IE-D/Dublin": dict(mix=dict(bus=.04, bicycle=.06, taxi=.04, tram=.003), livery=dict(bus="yellow/blue .5, green/yellow", tram="silver/yellow", taxi="silver .3, black, white, grey"), jaywalk=.95, sure=.5),
    "NL-NH/Amsterdam": dict(mix=dict(bicycle=.42, ebike=.09, cargo_bike=.035, tram=.012, scooter=.02, taxi=.02), livery=dict(tram="blue/white", bus="blue/white"), speed_town=30, full=.95, cycle=_BIKES, jaywalk=.85, walk_in_road=.2, see=("cars parked with their wheels a hand from the water", "brown bar cafés with fifty bicycles against the rail"), sure=.65),
    "NL-UT/Utrecht": dict(mix=dict(bicycle=.45, ebike=.09, cargo_bike=.03), cycle=_BIKES, livery=dict(bus="yellow/white"), sure=.55), "NL-ZH/Rotterdam": dict(mix=dict(bicycle=.2, tram=.008), livery=dict(tram="silver/green"), sure=.5), "DK-84/Copenhagen": dict(mix=dict(bicycle=.36, cargo_bike=.05, ebike=.06, bus=.015), livery=dict(bus="yellow/red"), cycle=dict(track=.55, lane=.1, road=.34, pavement=.01), full=.9, see=("everybody waits for the green man", "boxes on three wheels with children in them"), sure=.65),
    "SE-AB/Stockholm": dict(mix=dict(bicycle=.1, bus=.025), livery=dict(bus="red .6, blue"), sure=.5), "SE-O/Gothenburg": dict(mix=dict(tram=.012), livery=dict(tram="blue/white"), sure=.5), "NO-03/Oslo": dict(mix=dict(bicycle=.06, tram=.008), livery=dict(tram="lightblue", bus="red .6, green"), sure=.5), "FI-18/Helsinki": dict(mix=dict(tram=.012), livery=dict(tram="green/yellow", bus="blue/white .6, orange"), sure=.55),
    # ---- the middle of Europe
    "FR-IDF/Paris": dict(mix=dict(bicycle=.16, ebike=.05, cargo_bike=.012, motorcycle=.05, scooter=.06, taxi=.045, bus=.025, van=.13), livery=dict(taxi="black .6, grey, white, silver", bus="white/turquoise", bicycle="green .5, blue"), speed_town=30, full=.97, park_gap=.3, park=dict(parallel=.95, angled=.02, perpendicular=.01, half_on_pavement=.01, none=.01),
                         cycle=dict(track=.18, lane=.12, road=.69, pavement=.01), jaywalk=.92, see=("Vélib' bicycles, green ones to pedal and blue ones that help", "schools' streets closed and planted"), sure=.6), "FR-ARA/Lyon": dict(mix=dict(bicycle=.09, tram=.004), livery=dict(tram="white", bicycle="red"), sure=.45),
    "FR-NAQ/Bordeaux": dict(mix=dict(bicycle=.13, tram=.005), sure=.4), "FR-GES/Strasbourg": dict(mix=dict(bicycle=.17, tram=.006), sure=.45), "BE-BRU/Brussels": dict(mix=dict(bicycle=.07, tram=.01, bus=.02), livery=dict(tram="silver/brown", bus="silver/brown", taxi="black .7, white"), speed_town=30, cycle_colour="red", sure=.5),
    "BE-VLG/Ghent": dict(mix=dict(bicycle=.32, tram=.006), livery=dict(tram="white/yellow"), cycle_colour="red", sure=.45), "DE-BE/Berlin": dict(mix=dict(bicycle=.12, bus=.02, tram=.006, taxi=.015), livery=dict(taxi="cream", bus="yellow", tram="yellow"), full=.92, cycle_colour="green", cycle_where="whole", see=("double-decker yellow buses",), sure=.6),
    "DE-BY/Munich": dict(mix=dict(bicycle=.13, tram=.005, sedan=.13), livery=dict(taxi="cream", bus="blue", tram="blue/white"), age=9, dirt=.12, sure=.5), "DE-HH/Hamburg": dict(mix=dict(bicycle=.12), livery=dict(bus="white/red .7, red"), cycle_colour="red", sure=.5), "DE-NI/Göttingen": dict(mix=dict(bicycle=.24), sure=.4), "DE-NW/Münster": dict(mix=dict(bicycle=.3), cycle_colour="red", cycle_where="whole", sure=.5),
    "AT-9/Vienna": dict(mix=dict(tram=.012, bicycle=.07, taxi=.02), livery=dict(tram="red/white", bus="red/white", taxi="black .5, silver, white"), full=.9, sure=.55), "CH-ZH/Zürich": dict(mix=dict(tram=.015, bicycle=.07, bus=.015), livery=dict(tram="blue/white", bus="blue/white"), cycle_colour="red", sure=.55), "CH-BS/Basel": dict(mix=dict(tram=.015, bicycle=.13), livery=dict(tram="green .6, yellow/red"), sure=.5),
    "CH-VS/Zermatt": dict(carless=True, see=("small box-shaped electric taxis and carts only, and horse sleighs",), sure=.55), "CZ-10/Prague": dict(mix=dict(tram=.018, taxi=.02), livery=dict(tram="red/cream .8, silver/red", bus="red/cream .6, blue/grey", taxi="yellow .4, white, black"), full=.92, sure=.55),
    "HU-BU/Budapest": dict(mix=dict(tram=.012, taxi=.03, bus=.02), livery=dict(tram="yellow/white", bus="blue .8, red", taxi="yellow", bicycle="green"), full=.92, sure=.55), "PL-14/Warsaw": dict(mix=dict(tram=.01, bus=.03), livery=dict(tram="yellow/red", bus="yellow/red", taxi="silver .3, white, black"), sure=.5), "PL-12/Kraków": dict(mix=dict(tram=.012), livery=dict(tram="blue/white", bus="blue/white"), see=("white horse carriages on the square",), sure=.5),
    "RU-MOW/Moscow": dict(mix=dict(taxi=.10, bus=.02, suv=.12), livery=dict(taxi="yellow .75, white", bus="blue", tram="blue/white"), age=11, full=.85, against=.05, park=dict(parallel=.72, angled=.1, perpendicular=.15, half_on_pavement=.02, none=.01), sure=.5), "RU-SPE/Saint Petersburg": dict(mix=dict(taxi=.07, tram=.004), livery=dict(taxi="yellow .6, white", bus="lightblue", tram="red"), sure=.45),
    "UA-30/Kyiv": dict(mix=dict(minibus=.03, bus=.02), livery=dict(minibus="yellow", bus="green .5, yellow", tram="blue/white"), sure=.35), "LV-RIX/Riga": dict(mix=dict(tram=.008), livery=dict(tram="blue/white"), sure=.45),
    # ---- the south of Europe
    "PT-11/Lisbon": dict(mix=dict(taxi=.06, tram=.012, rickshaw=.02, bus=.02), livery=dict(taxi="black/green .85, cream", tram="yellow/white", bus="yellow/white", rickshaw="white .4, green, red"), see=("small yellow trams of the 1930s on the 28, squeezing between walls", "tuk-tuks for visitors", "cars half on the pavement on the hills"), sure=.6), "PT-13/Porto": dict(mix=dict(taxi=.04, tram=.004), livery=dict(tram="brown/cream", taxi="black/green", bus="white/blue"), sure=.5),
    "ES-MD/Madrid": dict(mix=dict(taxi=.10, bus=.02, motorcycle=.05, scooter=.05), livery=dict(taxi="white/red", bus="blue"), full=.95, age=11, sure=.55), "ES-CT/Barcelona": dict(mix=dict(taxi=.10, bus=.02, motorcycle=.10, scooter=.17, bicycle=.06), livery=dict(taxi="black/yellow", bus="red", bicycle="red/white"), full=.93, see=("scooters in ranks at each cut-off corner",), sure=.6),
    "ES-AN/Seville": dict(mix=dict(bicycle=.09), livery=dict(taxi="white/yellow"), cycle=dict(track=.25, lane=.02, road=.7, pavement=.03), cycle_colour="green", cycle_where="whole", see=("horse carriages with yellow wheels",), sure=.5), "IT-62/Rome": dict(mix=dict(scooter=.17, motorcycle=.06, city=.22, taxi=.03, bus=.02, tram=.002), livery=dict(taxi="white", bus="red/grey .7, silver", tram="green .4, white"), full=.97, park_gap=.2, against=.25,
        park=dict(parallel=.62, angled=.12, perpendicular=.12, half_on_pavement=.13, none=.01), see=("cars parked over the crossings and at the corners", "Smarts nose-in to the kerb"), sure=.6),
    "IT-25/Milan": dict(mix=dict(tram=.012, bicycle=.07, scooter=.09), livery=dict(tram="yellow/cream .5, orange, green", bus="yellow/white .3, green", taxi="white", bicycle="yellow"), full=.95, sure=.55), "IT-72/Naples": dict(mix=dict(scooter=.27, motorcycle=.05), lane_discipline=.3, dirt=.45, follow=.7, against=.3, walk_in_road=.5, sure=.55), "IT-82/Palermo": dict(mix=dict(scooter=.2), lane_discipline=.35, see=("painted Ape carts for visitors",), sure=.45),
    "IT-34/Venice": dict(carless=True, full=0, see=("no wheels but handcarts; the vans, buses and taxis are boats",), sure=.7), "IT-52/Florence": dict(mix=dict(scooter=.17, bicycle=.07, tram=.002), sure=.5), "GR-I/Athens": dict(mix=dict(taxi=.10, scooter=.13, motorcycle=.11, tram=.002), livery=dict(taxi="yellow", bus="blue/white", tram="silver/blue"), full=.95, park_gap=.3, sure=.55), "GR-L/Hydra": dict(carless=True, livestock=("donkey", "mule", "cat"), see=("mules and donkeys carry everything",), sure=.6),
    "RS-00/Belgrade": dict(mix=dict(tram=.008, taxi=.04, bus=.03), livery=dict(tram="red .6, green", bus="red .4, yellow, blue"), sure=.45), "HR-21/Zagreb": dict(mix=dict(tram=.012), livery=dict(tram="blue", bus="blue"), sure=.5), "BG-22/Sofia": dict(mix=dict(taxi=.06, tram=.008), livery=dict(tram="yellow/red .5, orange", taxi="yellow", bus="red/yellow .5, white"), sure=.45),
    # ---- the Middle East and North Africa
    "TR-34/Istanbul": dict(mix=dict(taxi=.07, minibus=.045, bus=.03, scooter=.07, motorcycle=.05, tram=.002), livery=dict(taxi="yellow .92, turquoise, black", minibus="lightblue .5, yellow", bus="red .3, yellow, blue, turquoise", tram="red/white"), full=.9, by_hour=HOURS["asia"], see=("the red tram along İstiklal", "simit carts in the road", "cats asleep on warm bonnets"), sure=.55), "IL-TA/Tel Aviv": dict(mix=dict(ebike=.09, bicycle=.04, scooter=.08), full=.97, park_gap=.3, livery=dict(taxi="white", bicycle="green"), sure=.55),
    "IL-JM/Jerusalem": dict(mix=dict(tram=.005, taxi=.03, bus=.035), livery=dict(tram="silver", taxi="white", bus="green/white"), sure=.5), "EG-C/Cairo": dict(mix=dict(taxi=.09, minibus=.10, rickshaw=.015), livery=dict(taxi="white/black", minibus="white .8, blue/white"), follow=.6, full=.95, park_gap=.2, see=("cars parked two deep, handbrakes off, pushed by a man who minds them", "covered cars grey with dust"), sure=.6), "EG-ALX/Alexandria": dict(mix=dict(taxi=.10, tram=.004), livery=dict(taxi="yellow/black", tram="blue/cream"), sure=.5),
    "MA-MAR/Marrakech": dict(mix=dict(scooter=.22, motorcycle=.13, taxi=.09, bicycle=.05), livery=dict(taxi="beige", bus="red"), livestock=("donkey_cart", "horse_cart", "cat"), see=("mopeds inside the medina lanes", "green horse carriages by the square"), sure=.55), "MA-CAS/Casablanca": dict(mix=dict(taxi=.13, tram=.003), livery=dict(taxi="red", tram="silver/red"), sure=.5), "MA-FES/Fes": dict(carless=True, livery=dict(taxi="red"), livestock=("donkey", "mule", "cat"), see=("mules in the old town, whose lanes no car fits",), sure=.55),
    "MA-RAB/Rabat": dict(livery=dict(taxi="blue"), sure=.5), "MA-TNG/Tangier": dict(livery=dict(taxi="turquoise/yellow"), sure=.45), "AE-DU/Dubai": dict(mix=dict(taxi=.09, suv=.28, motorcycle=.05), livery=dict(taxi="cream/red .45, cream/blue, cream/green, cream/orange, cream/pink"), dirt=.05, sure=.5), "AE-AZ/Abu Dhabi": dict(mix=dict(taxi=.08), livery=dict(taxi="silver/yellow"), dirt=.08, sure=.45), "IR-23/Tehran": dict(mix=dict(taxi=.08, motorcycle=.22), livery=dict(taxi="yellow .7, green, white"), see=("motorcycles on the pavement and against the traffic",), sure=.5),
    # ---- Africa south of the Sahara
    "KE-30/Nairobi": dict(mix=dict(minibus=.17, bus=.035, motorcycle=.22, rickshaw=.01), full=.7, by_hour=HOURS["africa"], see=("matatus painted nose to tail, lit inside, horns that sing",), sure=.55), "UG-102/Kampala": dict(mix=dict(motorcycle=.45, minibus=.2), livery=dict(minibus="white/blue"), jaywalk=.95, sure=.5), "TZ-02/Dar es Salaam": dict(mix=dict(rickshaw=.17, minibus=.12, motorcycle=.24, bus=.02), sure=.45), "TZ-15/Zanzibar": dict(mix=dict(scooter=.22, motorcycle=.18, bicycle=.07), carless=False, see=("Vespas with a carrier behind",), sure=.45),
    "ET-AA/Addis Ababa": dict(mix=dict(minibus=.22, taxi=.04, rickshaw=.01, motorcycle=.02), livery=dict(minibus="blue/white", taxi="blue/white .4, yellow/green"), livestock=("goat", "sheep", "donkey"), sure=.5), "RW-01/Kigali": dict(mix=dict(motorcycle=.38, minibus=.06), dirt=.12, sure=.5), "NG-LA/Lagos": dict(mix=dict(minibus=.26, taxi=.02, rickshaw=.1, motorcycle=.05, bus=.02), livery=dict(minibus="yellow/black", taxi="yellow/black", bus="blue .5, red, white"), follow=.6, by_hour=HOURS["asia"], see=("danfos: yellow vans with two black stripes, a boy hanging from the door", "hawkers walking between the lanes"), sure=.55),
    "GH-AA/Accra": dict(mix=dict(taxi=.17, minibus=.16, motorcycle=.09), sure=.45), "SN-DK/Dakar": dict(mix=dict(taxi=.20, minibus=.10), livery=dict(taxi="yellow/black", minibus="blue/yellow .5, white"), livestock=("sheep", "horse_cart", "goat"), sure=.5), "CI-AB/Abidjan": dict(mix=dict(taxi=.24, minibus=.08), livery=dict(taxi="orange .6, yellow, green, blue"), sure=.45), "BJ-LI/Cotonou": dict(mix=dict(motorcycle=.52, scooter=.2), sure=.5), "BF-03/Ouagadougou": dict(mix=dict(motorcycle=.42, scooter=.29, bicycle=.08), sure=.5),
    "CD-KN/Kinshasa": dict(mix=dict(taxi=.17, minibus=.17, motorcycle=.24), livery=dict(taxi="yellow", minibus="yellow"), sure=.45), "MG-T/Antananarivo": dict(mix=dict(taxi=.14, minibus=.12), livery=dict(taxi="cream"), see=("cream Renault 4s and 2CVs", "handcarts pushed uphill"), sure=.5), "ZA-GP/Johannesburg": dict(mix=dict(minibus=.14), sure=.5), "ZA-WC/Cape Town": dict(mix=dict(minibus=.09, bus=.012), livery=dict(bus="blue/white .6, yellow"), sure=.45),
    # ---- South Asia
    "IN-MH/Mumbai": dict(mix=dict(taxi=.10, rickshaw=.09, scooter=.12, motorcycle=.2, bus=.03, hatch=.2), livery=dict(taxi="black/yellow .75, white, blue/silver", bus="red", rickshaw="black/yellow"), full=.85, lane_discipline=.3, see=("small black cabs with yellow roofs; since 2023 no longer Padminis", "no auto-rickshaws south of Bandra and Sion"), sure=.6), "IN-DL/Delhi": dict(mix=dict(rickshaw=.14, cycle_rickshaw=.02, bus=.025, taxi=.03), livery=dict(rickshaw="green/yellow .8, blue/white, red", taxi="white .6, black/yellow", bus="green .35, red .3, blue"), livestock=("cow", "dog", "monkey"), sure=.6),
    "IN-WB/Kolkata": dict(mix=dict(taxi=.12, rickshaw=.1, bus=.04, tram=.001, cycle_rickshaw=.02), livery=dict(taxi="yellow/blue .7, white/blue", bus="blue/yellow .5, blue/white, red", rickshaw="green/yellow", tram="blue/white .5, green"), see=("round yellow Ambassadors, fewer each year", "rickshaws pulled by hand in the old streets"), sure=.6), "IN-KA/Bengaluru": dict(mix=dict(rickshaw=.12, scooter=.24, motorcycle=.26), livery=dict(rickshaw="green/yellow", bus="blue/white .6, green"), sure=.55), "IN-TN/Chennai": dict(livery=dict(rickshaw="yellow/black", bus="red .4, blue, green"), sure=.5), "IN-RJ/Jaipur": dict(mix=dict(rickshaw=.17, cycle_rickshaw=.03), livestock=("cow", "camel", "elephant", "dog", "goat"), sure=.5),
    "IN-UP/Varanasi": dict(mix=dict(rickshaw=.18, cycle_rickshaw=.08), livestock=("cow", "buffalo", "dog", "monkey", "goat"), walk_in_road=.95, sure=.5), "PK-SD/Karachi": dict(mix=dict(motorcycle=.5, rickshaw=.1, bus=.02), see=("W-11 buses covered in chrome and mirrors",), sure=.5), "BD-13/Dhaka": dict(mix=dict(cycle_rickshaw=.32, rickshaw=.16, bus=.06), livery=dict(rickshaw="green"), full=.6, sure=.55), "NP-P3/Kathmandu": dict(mix=dict(scooter=.25, motorcycle=.4), sure=.5), "LK-1/Colombo": dict(mix=dict(rickshaw=.24, bus=.05), sure=.5), "MV-MLE/Malé": dict(mix=dict(scooter=.76, motorcycle=.08), full=1, follow=.7, sure=.6),
    # ---- South-East Asia
    "TH-10/Bangkok": dict(mix=dict(taxi=.13, scooter=.24, motorcycle=.10, rickshaw=.01, pickup=.13, bus=.02), livery=dict(taxi="pink .35, yellow/green .35, green, blue, orange", rickshaw="blue/yellow .4, green, red", bus="red/cream .4, blue, orange"), by_hour=HOURS["asia"], see=("motorcycle taxi riders in orange waistcoats", "scooters that creep to the front at every red light"), sure=.6), "TH-50/Chiang Mai": dict(mix=dict(minibus=.05, scooter=.42, taxi=.005), livery=dict(minibus="red"), see=("red pickups with two benches for buses",), sure=.55),
    "VN-HN/Hanoi": dict(mix=dict(scooter=.75, motorcycle=.08, cycle_rickshaw=.004), livery=dict(cycle_rickshaw="red", bus="yellow/red .5, green"), livestock=("dog",), sure=.6), "VN-SG/Ho Chi Minh City": dict(mix=dict(scooter=.78, motorcycle=.08), livery=dict(taxi="white/green .4, green, turquoise", bus="green .6, blue"), sure=.6), "VN-QNA/Hội An": dict(mix=dict(scooter=.5, bicycle=.3, cycle_rickshaw=.03), see=("the old town shut to motors for most of the day",), sure=.5),
    "ID-JK/Jakarta": dict(mix=dict(scooter=.52, taxi=.025, rickshaw=.015, bus=.012), livery=dict(taxi="lightblue .8, white", rickshaw="blue", bus="blue/white .5, red"), follow=.6, bus_lane="red", sure=.55), "ID-BA/Ubud": dict(mix=dict(scooter=.7), sure=.5), "ID-YO/Yogyakarta": dict(mix=dict(cycle_rickshaw=.03, scooter=.62), livestock=("horse_cart",), sure=.5), "PH-00/Manila": dict(mix=dict(minibus=.12, rickshaw=.09, cycle_rickshaw=.03, motorcycle=.17, taxi=.03), livery=dict(taxi="white"), livestock=("dog", "horse_cart"), sure=.6),
    "MY-14/Kuala Lumpur": dict(mix=dict(taxi=.02, scooter=.12), livery=dict(taxi="red/white .5, blue"), sure=.5), "KH-12/Phnom Penh": dict(mix=dict(rickshaw=.15, scooter=.4, suv=.12), sure=.55), "KH-17/Siem Reap": dict(mix=dict(rickshaw=.17, bicycle=.06), see=("two-wheeled carriages hitched to a scooter",), sure=.55), "MM-06/Yangon": dict(mix=dict(motorcycle=.003, scooter=.002, taxi=.24, bus=.05, cycle_rickshaw=.02), livery=dict(taxi="white"), see=("no motorcycles: they are banned in the city",), sure=.55), "LA-VT/Luang Prabang": dict(mix=dict(rickshaw=.08, bicycle=.05), sure=.4),
    # ---- East Asia
    "JP-13/Tokyo": dict(mix=dict(taxi=.075, kei=.12, bicycle=.13, van=.05, box_truck=.05, bus=.015, sedan=.12), livery=dict(taxi="indigo .7, black .2, yellow/green, orange", bus="green/yellow .4, red/silver, blue/white", bicycle="red .3, black"), age=7.5, dirt=.03, full=.04, see=("JPN Taxis: tall, dark blue, doors that open by themselves", "mothers' bicycles with two child seats", "small trucks with their hazard lights on"), sure=.65), "JP-26/Kyoto": dict(mix=dict(taxi=.09, bus=.03, bicycle=.15, kei=.24), livery=dict(bus="green/cream", taxi="black .7, green, indigo"), sure=.55),
    "JP-27/Osaka": dict(mix=dict(taxi=.06, bicycle=.2), livery=dict(taxi="black .75, indigo"), jaywalk=.3, against=.04, sure=.55), "JP-34/Hiroshima": dict(mix=dict(tram=.015), livery=dict(tram="green/cream .5, white"), sure=.5), "KR-11/Seoul": dict(mix=dict(taxi=.07, bus=.03, motorcycle=.05), livery=dict(taxi="orange .3, silver .35, white, black", bus="blue .45, green .45, red", bicycle="green/white"), bus_lane="red", full=.95, sure=.6), "KP-01/Pyongyang": dict(mix=dict(tram=.02, taxi=.1, bicycle=.15), full=.02, see=("policewomen in blue who turn on a white circle in the crossroads",), sure=.4),
    "CN-BJ/Beijing": dict(mix=dict(motorcycle=.006, ebike=.17, bicycle=.09, taxi=.04, bus=.02), livery=dict(taxi="gold/green .3, gold/blue .3, gold/purple, gold/red", bicycle="yellow .4, blue .4, green"), age=7, sure=.55), "CN-SH/Shanghai": dict(mix=dict(ebike=.22, bicycle=.08, motorcycle=.008, taxi=.05, bus=.02), livery=dict(taxi="turquoise .35, yellow .15, white .2, green, red, blue"), age=6, jaywalk=.35, sure=.55), "CN-GD/Guangzhou": dict(mix=dict(motorcycle=.004, ebike=.2, taxi=.05), livery=dict(taxi="yellow .4, red, blue, green"), sure=.5),
    "CN-GD/Shenzhen": dict(mix=dict(motorcycle=.003, ebike=.17, taxi=.05), livery=dict(taxi="blue/white", bus="blue/white .5, green"), age=5, see=("every bus and every taxi electric",), sure=.55), "HK/Hong Kong": dict(sure=.6), "TW-TPE/Taipei": dict(mix=dict(taxi=.09, scooter=.38), livery=dict(taxi="yellow"), sure=.6), "MN-1/Ulaanbaatar": dict(mix=dict(bus=.03), full=.8, follow=.7, livestock=("dog",), see=("jams at all hours, half the cars with the wheel on the right",), sure=.45),
    # ---- the old Soviet south
    "GE-TB/Tbilisi": dict(mix=dict(taxi=.05, bus=.025), livery=dict(taxi="white", bus="green .4, blue .6", minibus="blue"), bus_lane="red", sure=.45), "AZ-BA/Baku": dict(mix=dict(taxi=.08), livery=dict(taxi="purple .3, white .6, red", bus="red"), sure=.45), "UZ-TK/Tashkent": dict(mix=dict(taxi=.05, bus=.02), livery=dict(taxi="white .5, yellow", bus="green"), sure=.45), "TM-S/Ashgabat": dict(dirt=.01, mix=dict(taxi=.03), livery=dict(taxi="white"), full=.2, jaywalk=.1, sure=.45), "RU-PRI/Vladivostok": dict(wheel_right=.75, sure=.45), "KZ-75/Almaty": dict(mix=dict(bus=.025), livery=dict(bus="green .7, red"), sure=.4),
    # ---- Australia and New Zealand
    "AU-VIC/Melbourne": dict(mix=dict(tram=.012, bicycle=.03), livery=dict(tram="green/white .6, white", taxi="yellow .6, white, silver", bus="orange .5, white/blue"), park=dict(parallel=.72, angled=.14, perpendicular=.11, half_on_pavement=.01, none=.02), full=.7, see=("cars that turn right from the left lane in the middle", "traffic that waits behind a tram's open doors"), sure=.6), "AU-NSW/Sydney": dict(mix=dict(taxi=.015, bus=.018, tram=.002), livery=dict(taxi="white .75, silver/orange, silver/red", bus="blue/white", tram="red/white"), full=.75, bus_lane="red", sure=.55), "NZ-AUK/Auckland": dict(mix=dict(bus=.015), livery=dict(bus="blue/white .7, green, orange", taxi="white .5, green, blue"), sure=.45), "NZ-WGN/Wellington": dict(mix=dict(bus=.02), livery=dict(bus="lime .5, blue"), sure=.4),
}

_PLAIN = str.maketrans("áàâãäåāéèêëíìîïıíóòôõöōúùûüūçćñńłřšśžźĩũ", "aaaaaaaeeeeiiiiiioooooouuuuuccnnlrsszziu")
_ALSO = {"new york city": "new york", "brooklyn": "new york", "queens": "new york", "the bronx": "new york", "bronx": "new york", "greater london": "london", "city of london": "london", "westminster": "london", "rio": "rio de janeiro", "ciudad de mexico": "mexico city",
         "la habana": "havana", "krung thep maha nakhon": "bangkok", "bombay": "mumbai", "new delhi": "delhi", "old delhi": "delhi", "calcutta": "kolkata", "bangalore": "bengaluru", "saigon": "ho chi minh city", "roma": "rome", "milano": "milan", "napoli": "naples", "venezia": "venice", "firenze": "florence",
         "lisboa": "lisbon", "sevilla": "seville", "koebenhavn": "copenhagen", "kobenhavn": "copenhagen", "københavn": "copenhagen", "wien": "vienna", "munchen": "munich", "praha": "prague", "warszawa": "warsaw", "bucuresti": "bucharest", "athina": "athens", "beograd": "belgrade", "bruxelles": "brussels", "gent": "ghent",
         "goteborg": "gothenburg", "marrakesh": "marrakech", "fez": "fes", "denpasar": "ubud", "makati": "manila", "quezon city": "manila", "macau": "macao", "hoi an": "hoi an", "ulan bator": "ulaanbaatar", "washington, d.c.": "washington", "washington dc": "washington", "santiago de chile": "santiago", "wellington city": "wellington"}


def _name(s: str) -> str:
    s = s.strip().lower().translate(_PLAIN)
    return _ALSO.get(s, s)


# the yellow cabs keep to Manhattan, and so do most black cars for hire
CITIES["US-NY/Manhattan"] = {**CITIES["US-NY/New York"], "mix": {**CITIES["US-NY/New York"]["mix"], "taxi": .19, "suv": .27, "box_truck": .035, "bus": .025}, "livery": dict(taxi="yellow", bus="white/blue .5, blue/yellow", bicycle="blue .4, black .3, white, grey")}
# How many cars fill a street is how many come by over how fast they go: where a city's middle crawls, the same street holds twice as many. After the
# speeds navigators measure in the middle of cities (a town at its ease goes at 28 km/h or so); between those told, our estimate.
_CRAWL = {"US-NY/Manhattan": 2, "US-NY/New York": 1.3, "US-CA/San Francisco": 1.3, "US-CA/Los Angeles": 1.2, "US-IL/Chicago": 1.3, "US-MA/Boston": 1.3, "US-DC/Washington": 1.2, "US-PA/Philadelphia": 1.3, "US-HI/Honolulu": 1.2,
          "CA-ON/Toronto": 1.4, "CA-BC/Vancouver": 1.3, "MX-CMX/Mexico City": 1.8, "BR-SP/São Paulo": 1.5, "BR-RJ/Rio de Janeiro": 1.4, "CO-DC/Bogotá": 1.8, "PE-LMA/Lima": 1.9, "AR-C/Buenos Aires": 1.4, "CR-SJ/San José": 1.6, "GB-ENG/London": 1.9, "GB-SCT/Edinburgh": 1.4,
          "IE-D/Dublin": 1.7, "FR-IDF/Paris": 1.6, "BE-BRU/Brussels": 1.5, "DE-BE/Berlin": 1.3, "DE-HH/Hamburg": 1.3, "IT-25/Milan": 1.6, "IT-62/Rome": 1.5, "IT-72/Naples": 1.5, "ES-CT/Barcelona": 1.4, "GR-I/Athens": 1.5, "HU-BU/Budapest": 1.4, "PL-14/Warsaw": 1.3,
          "RU-MOW/Moscow": 1.5, "TR-34/Istanbul": 1.7, "EG-C/Cairo": 1.8, "IR-23/Tehran": 1.6, "KE-30/Nairobi": 1.8, "UG-102/Kampala": 1.8, "NG-LA/Lagos": 2, "GH-AA/Accra": 1.7, "ET-AA/Addis Ababa": 1.4, "IN-MH/Mumbai": 1.8, "IN-DL/Delhi": 1.5, "IN-WB/Kolkata": 2, "IN-KA/Bengaluru": 2,
          "PK-SD/Karachi": 1.6, "BD-13/Dhaka": 2, "NP-P3/Kathmandu": 1.7, "LK-1/Colombo": 1.6, "TH-10/Bangkok": 1.8, "VN-HN/Hanoi": 1.6, "VN-SG/Ho Chi Minh City": 1.7, "ID-JK/Jakarta": 1.7, "PH-00/Manila": 2, "JP-13/Tokyo": 1.5, "JP-27/Osaka": 1.4, "KR-11/Seoul": 1.4, "HK/Hong Kong": 1.5, "TW-TPE/Taipei": 1.4}
for _k, _v in _CRAWL.items():
    CITIES[_k] = {**CITIES[_k], "busy": _v}
_TOWNS: dict[tuple[str, str], str] = {(k[:2], _name(k.split("/", 1)[1])): k for k in CITIES}


def _lay(t: Traffic, over: dict) -> Traffic:
    """One place's differences laid over what is usual around it."""
    d = dict(over)
    mix, liv, see = d.pop("mix", None), d.pop("livery", None), d.pop("see", None)
    if mix:
        d["bodies"] = _over(t.bodies, mix)
        d["bodies_open"] = _country(d["bodies"])
    if liv:
        d["livery"] = {**t.livery, **{k: _livery(v) for k, v in liv.items()}}
    if see:
        d["see"] = tuple(see) + t.see
    if "age" in d and "old_share" not in d:
        d["old_share"] = _old(d["age"])
    return replace(t, **d)


def traffic(cc: str | None, rc: str | None = None, city: str | None = None) -> Traffic:
    """What is on the road there: the country's row, the region's differences over it, the city's over those."""
    cc = (cc or "").upper()
    t = TRAFFIC.get(cc) or replace(Traffic(), sure=.1)
    if rc and rc.upper() in REGIONS:
        t = _lay(t, REGIONS[rc.upper()])
    if city:
        k = _TOWNS.get((cc, _name(city)))
        # a town of the same name in another region is another town, unless the region is a borough or a county the key does not know
        if k and (cc != "US" and cc != "CA" or not rc or k.split("/")[0] == rc.upper()):
            t = _lay(t, CITIES[k])
    return t


# ------------------------------------------------------------------------------------------------ other years
# The rows are of the twenties. What was about in another year is worked back from them by a few lines that hold for most of the
# rich world: how much of today's share a kind of body had then, how old the cars were, what they were painted.
_THEN = {
    "suv": ((1965, .01), (1980, .04), (1990, .10), (1995, .16), (1998, .24), (2002, .36), (2008, .55), (2015, .78), (2021, 1)),
    "minivan": ((1983, 0), (1990, .6), (1996, 1.1), (2005, 1.4), (2021, 1)),
    "pickup_big": ((1960, .6), (1995, .8), (2021, 1)),
    "ebike": ((2005, 0), (2013, .15), (2021, 1)),
    "cargo_bike": ((1995, .1), (2010, .35), (2021, 1)),
    "age": ((1970, .45), (1995, .67), (2010, .87), (2021, 1)),
}
_THEN["suv_small"] = _THEN["suv"]
_ASIA_THEN = {"bicycle": ((1985, 14), (1995, 9), (2005, 3), (2014, 1)), "ebike": ((1998, 0), (2008, .8), (2014, 1))}  # China and Vietnam came to work by bicycle
_PAINTED = {k: _one(v) for k, v in {
    1972: dict(white=17, black=3, grey=4, silver=5, blue=17, red=13, green=14, brown=11, beige=11, yellow=7, orange=4),
    1987: dict(white=20, black=8, grey=11, silver=11, blue=18, red=16, green=2.5, brown=6, beige=7, yellow=.7, orange=.4),
    1995: dict(white=19, black=9, grey=7, silver=8, blue=15, red=17, green=13, brown=3, beige=7.5, yellow=.8, orange=.3),
    2003: dict(white=16, black=13, grey=11, silver=21, blue=14, red=11, green=6, brown=1.6, beige=5, yellow=.8, orange=.6),
}.items()}
# liveries that are younger than the photograph: (country, town), kind, the first year of today's, and what there was before it
_BEFORE = (
    ("US", "new york", "taxi", 2013, "yellow"), ("US", "new york", "bus", 2016, "white/blue"), ("CN", "beijing", "taxi", 2005, "red .8, yellow"), ("JP", "tokyo", "taxi", 2017, "yellow .3, black .25, green, orange, white"),
    ("DE", "", "taxi", 1971, "black"), ("MX", "mexico city", "taxi", 2008, "green/white .8, yellow/white"),
)


def _along(line, year: float) -> float:
    return float(line[0][1] if year <= line[0][0] else next((b + (d - b) * (year - a) / (c - a) for (a, b), (c, d) in zip(line, line[1:]) if year <= c), line[-1][1]))


def chilled(t: Traffic, warmth: float | None, snow: bool = False) -> Traffic:
    """The same on a cold day. Where a motorcycle is a thing for fine weather it is under its cover by the first frost, and most
    bicycles are in the shed; where whole families live by theirs they go out on it whatever the day is like."""
    if warmth is None:
        return t
    needed = min(1.0, (t.bodies.get("motorcycle", 0) + t.bodies.get("scooter", 0)) / .2)
    out = 0.0 if snow else min(1.0, max(0.0, (warmth + 1) / 13))
    motor, pedal = needed + (1 - needed) * out, .35 + .65 * out
    if motor > .99 and pedal > .99:
        return t
    less = dict(motorcycle=motor, scooter=motor, bicycle=pedal, ebike=pedal, cargo_bike=pedal)
    return replace(t, ridden=round(motor, 2), **{k: _one({q: v * less.get(q, 1) for q, v in getattr(t, k).items()}) for k in ("bodies", "bodies_open")})


def dated(t: Traffic, year: int, cc: str | None = None, city: str | None = None) -> Traffic:
    """The same place's traffic as it was in another year."""
    if year >= 2016:
        return t
    cc, then = (cc or "").upper(), dict(_THEN)
    if cc in ("CN", "VN"):
        then |= _ASIA_THEN

    def back(bodies: dict) -> dict:
        new = {k: v * _along(then[k], year) if k in then else v for k, v in bodies.items()}
        # who drives one of those now drove a saloon, a hatchback or an estate
        gone = sum(max(0, bodies[k] - new[k]) for k in ("suv", "suv_small", "minivan", "pickup_big") if k in bodies)
        s, h = new.get("sedan", 0) + .01, new.get("hatch", 0) + .005
        e = max(new.get("wagon", 0), .14 * (s + h))
        for k, v in (("sedan", s), ("hatch", h), ("wagon", e)):
            new[k] = new.get(k, 0) + gone * v / (s + h + e)
        return _one(new)

    d: dict = dict(bodies=back(t.bodies), bodies_open=back(t.bodies_open), livery=dict(t.livery))
    if cc != "CU":  # there the cars of then are the cars of now
        years = sorted(_PAINTED)
        a = max([y for y in years if y <= year], default=years[0])
        b = min([y for y in years if y > a], default=None)
        p, q, u = _PAINTED[a], _PAINTED[b] if b else t.colours, (year - a) / ((b or 2016) - a)
        d["colours"] = _one({k: p.get(k, 0) + (q.get(k, 0) - p.get(k, 0)) * min(1, max(0, u)) for k in {**p, **q}})
        d["age"] = round(t.age * _along(then["age"], year), 1)
        d["old_share"] = min(t.old_share, _old(d["age"]))
    if year < 2007:  # nobody lent bicycles by the hour
        d["livery"].pop("bicycle", None)
    for c, town, kind, since, was in _BEFORE:
        if c == cc and year < since and (not town or town == _name(city or "")):
            d["livery"][kind] = _livery(was)
    return replace(t, **d)


# ------------------------------------------------------------------------------------------------ bridges
def _strips(s: str) -> list[dict]:
    """"foot | motor 2 > | tram 2 | motor 1 <>" from one parapet to the other. > goes toward the end named, < away from it, <> is turned round by the hour, no sign is both ways."""
    out = []
    for part in s.split("|"):
        w = part.split()
        way = next((x for x in w if x in (">", "<", "<>")), "")
        n = next((int(x) for x in w if x.isdigit()), 1)
        out.append(dict(use=w[0], lanes=n, way=way))
    return out


def _bridge(name, cc, lat, lon, toward, across, *decks, foot="", bike="", rail="", barred="", note="", sure=.6) -> dict:
    """decks are (level, strips), 1 over 0; `across` says which parapet the strips start from. foot and bike say where, and are empty where they may not go."""
    rows = [dict(level=lv, across=_strips(s)) for lv, s in decks]
    uses = {q["use"] for d in rows for q in d["across"]}
    return dict(name=name, cc=cc, lat=lat, lon=lon, toward=toward, start=across, decks=rows, motor="motor" in uses, public_only="motor" not in uses and "bus" in uses, walk=bool(foot), foot=foot, cycle=bool(bike), bike=bike,
                rail=rail, barred=barred.split(), note=note, sure=sure)


_FOOT = "the whole width"
# strips are: foot, bike, foot+bike, motor, bus (buses, taxis and those let in with them), moped, tram, metro, rail, bay (empty hard shoulder)
BRIDGES: list[dict] = [
    # ---- New York
    _bridge("Brooklyn Bridge", "US", 40.7061, -73.9969, "Manhattan", "NE", (0, "motor 2 > | bike 2 | motor 3 <"), (1, "foot"), foot="on the wooden promenade, down the middle and above the cars; nobody walks beside a lane", bike="two ways behind a barrier in what was the innermost Manhattan-bound lane, since 14 September 2021; none on the promenade",
            barred="truck box_truck bus foot_on_roadway bicycle_on_promenade", note="five lanes of cars, the bicycles and the towers' piers on one level, the promenade some five metres over them", sure=.9),
    _bridge("Manhattan Bridge", "US", 40.7075, -73.9908, "Manhattan", "NE", (0, "bike 2 | metro 2 | motor 3 <> | metro 2 | foot"), (1, "motor 2 > | motor 2 <"), foot="a path of its own along the south side", bike="a path of its own along the north side", rail="four subway tracks, two each side of the lower roadway", note="the lower roadway's three lanes change with the hour", sure=.7),
    _bridge("Williamsburg Bridge", "US", 40.7136, -73.9724, "Manhattan", "N", (0, "motor 4 > | metro 2 | motor 4 <"), (1, "bike 2 | foot"), foot="on paths above the outer roadways, the south one mostly", bike="on the north path above the roadway", rail="two subway tracks in the middle", barred="truck_on_inner_roadways", sure=.65),
    _bridge("Queensboro Bridge", "US", 40.7569, -73.9545, "Manhattan", "N", (0, "bike 2 | motor 2 > | motor 3 < | foot"), (1, "motor 2 > | motor 2 <"), foot="the south outer roadway, since May 2025", bike="the north outer roadway, alone there since May 2025", note="nine motor lanes on two levels; which of the lower ones go which way is changed for the peaks", sure=.7),
    _bridge("George Washington Bridge", "US", 40.8517, -73.9527, "New Jersey", "N", (0, "motor 3 > | motor 3 <"), (1, "bike 2 | motor 4 > | motor 4 < | foot"), foot="south path, rebuilt and opened for walkers in October 2026", bike="north path, for bicycles alone since then; one path shared from midnight to a quarter to five", barred="truck_on_lower_level", sure=.85),
    _bridge("Verrazzano-Narrows Bridge", "US", 40.6066, -74.0447, "Staten Island", "N", (0, "motor 3 > | motor 3 <"), (1, "motor 3 > | motor 1 <> | motor 3 <"), barred="foot bicycle", note="on foot only on the day of the marathon", sure=.75),
    _bridge("Bow Bridge, Central Park", "US", 40.7758, -73.9718, "the Ramble", "W", (0, "foot"), foot=_FOOT, sure=.8),
    # ---- the rest of North America
    _bridge("Golden Gate Bridge", "US", 37.8199, -122.4783, "Marin", "E", (0, "foot | motor 3 > | motor 3 < | bike 2"), foot="east pavement only, 5:00 to 18:30 in winter and to 21:00 in summer", bike="west pavement at weekends and after 15:30 on weekdays; with the walkers on the east one until then", note="a movable barrier makes it four lanes and two at the peaks; people walk at the level of the cars, behind a rail", sure=.85),
    _bridge("San Francisco-Oakland Bay Bridge", "US", 37.7983, -122.3778, "San Francisco", "N", (0, "motor 5 <"), (1, "motor 5 >"), foot="", bike="", barred="foot bicycle", note="the western crossing. East of Yerba Buena the two roadways lie side by side and a shared path runs along the south one from Oakland to the island", sure=.8),
    _bridge("Mackinac Bridge", "US", 45.8170, -84.7278, "the Upper Peninsula", "E", (0, "motor 2 > | motor 2 <"), barred="foot bicycle", note="inner lanes are open steel grating; on foot on Labor Day only", sure=.75),
    _bridge("Benjamin Franklin Bridge", "US", 39.9529, -75.1336, "Philadelphia", "N", (0, "rail 1 | motor 3 > | motor 1 <> | motor 3 < | rail 1"), (1, "foot+bike"), foot="a path above the roadway, usually the south one", bike="the same path", rail="PATCO trains along both outer edges", sure=.65),
    _bridge("John A. Roebling Bridge, Cincinnati", "US", 39.0922, -84.5096, "Cincinnati", "W", (0, "foot | motor 1 < | motor 1 > | foot"), foot="both sides, outside the trusses", bike="in the road", barred="truck bus", note="a floor of open steel grating that hums", sure=.55),
    _bridge("Tilikum Crossing, Portland", "US", 45.5048, -122.6670, "the west bank", "N", (0, "foot | bike 1 > | tram 1 > | tram 1 < | bike 1 < | foot"), foot="both sides", bike="both sides, one way each", rail="light rail and streetcars, on a track that buses share", barred="car truck motorcycle", note="opened in 2015 without cars", sure=.8),
    _bridge("Zakim Bunker Hill Bridge, Boston", "US", 42.3690, -71.0636, "the north", "E", (0, "motor 6 > | motor 4 <"), barred="foot bicycle", note="two of the northbound lanes hang outside the eastern cables", sure=.65),
    _bridge("DuSable Bridge, Chicago", "US", 41.8889, -87.6245, "the north", "E", (0, "foot | motor 1 > | motor 1 < | foot"), (1, "foot | motor 3 > | motor 3 < | foot"), foot="both sides of both levels", bike="in the road", sure=.5),
    _bridge("Stone Arch Bridge, Minneapolis", "US", 44.9808, -93.2535, "the east bank", "N", (0, "foot | bike 2 | foot"), foot=_FOOT, bike="marked down the middle", sure=.65),
    _bridge("Sunshine Skyway Bridge", "US", 27.6205, -82.6556, "the north", "E", (0, "motor 2 > | motor 2 <"), barred="foot bicycle", sure=.75),
    _bridge("Lions Gate Bridge, Vancouver", "CA", 49.3153, -123.1385, "the north shore", "E", (0, "foot+bike | motor 1 > | motor 1 <> | motor 1 < | foot+bike"), foot="both sides", bike="on the same paths, going with the traffic of that side", barred="truck", sure=.7),
    _bridge("Jacques Cartier Bridge, Montreal", "CA", 45.5219, -73.5411, "Montreal", "E", (0, "foot | motor 2 > | motor 1 <> | motor 2 < | bike 2"), foot="one side", bike="a two-way path on the other side", sure=.5),
    _bridge("Confederation Bridge", "CA", 46.2100, -63.7500, "Prince Edward Island", "E", (0, "motor 1 > | motor 1 <"), barred="foot bicycle", note="walkers and bicycles are carried across in a van", sure=.75),
    # ---- London and Britain (the left)
    _bridge("Tower Bridge", "GB", 51.5055, -.0754, "the north bank", "W", (0, "foot | motor 1 > | motor 1 < | foot"), foot="both sides; the high walkways are a museum", bike="in the road", barred="truck_over_18t", note="20 mph; the road lifts for ships", sure=.8),
    _bridge("London Bridge", "GB", 51.5079, -.0877, "the City", "W", (0, "foot | bus 1 > | motor 1 > | motor 1 < | bus 1 < | foot"), foot="both sides", bike="in the road, the bus lanes with it", barred="car_weekdays_7_to_19 van_weekdays_7_to_19", note="on weekdays from seven to seven only buses, taxis and bicycles", sure=.65),
    _bridge("Millennium Bridge", "GB", 51.5095, -.0985, "St Paul's", "W", (0, "foot"), foot=_FOOT, barred="bicycle", note="bicycles are walked across", sure=.85),
    _bridge("Westminster Bridge", "GB", 51.5008, -.1219, "Parliament", "N", (0, "foot | bike 1 < | motor 2 < | motor 2 > | bike 1 > | foot"), foot="both sides, behind barriers", bike="a track each side", note="20 mph", sure=.6),
    _bridge("Albert Bridge", "GB", 51.4822, -.1667, "Chelsea", "W", (0, "foot | bike 2 | foot"), foot="both sides", bike="on the empty roadway", barred="motor", note="shut to motor traffic since February 2026 for repairs until some time in 2027; before that one lane each way and nothing over three tons", sure=.8),
    _bridge("Hammersmith Bridge", "GB", 51.4883, -.2306, "Hammersmith", "W", (0, "foot | bike 2 | foot"), foot="both sides and on the roadway", bike="on the roadway", barred="motor", note="shut to motor traffic since April 2019, with no date for its return", sure=.85),
    _bridge("Clifton Suspension Bridge", "GB", 51.4549, -2.6278, "Clifton", "N", (0, "foot | motor 1 > | motor 1 < | foot"), foot="both sides", bike="in the road", barred="truck van_over_4t bus", note="a toll and a barrier at each end", sure=.7),
    _bridge("Forth Road Bridge", "GB", 56.0010, -3.4041, "Fife", "W", (0, "foot+bike | bus 2 > | bus 2 < | foot+bike"), foot="both sides, on decks hung outside the cables", bike="with the walkers", barred="car van truck", note="since 2018 for buses, taxis, bicycles and walkers; the cars go by the Queensferry Crossing", sure=.75),
    _bridge("Queensferry Crossing", "GB", 56.0050, -3.4125, "Fife", "W", (0, "bay | motor 2 > | motor 2 < | bay"), barred="foot bicycle", sure=.8),
    _bridge("Forth Bridge", "GB", 56.0004, -3.3886, "Fife", "W", (0, "rail 2"), rail="two tracks and nothing else", barred="foot bicycle motor", sure=.95),
    _bridge("Humber Bridge", "GB", 53.7064, -.4500, "Hessle", "W", (0, "foot+bike | motor 2 > | motor 2 < | foot+bike"), foot="both sides, lower than the roadway", bike="both sides", sure=.7),
    _bridge("Tyne Bridge", "GB", 54.9680, -1.6062, "Newcastle", "W", (0, "foot | motor 2 > | motor 2 < | foot"), foot="both sides", bike="in the road", sure=.6),
    _bridge("High Level Bridge, Newcastle", "GB", 54.9671, -1.6086, "Newcastle", "W", (0, "foot | bus 1 < | foot"), (1, "rail 3"), foot="both sides of the lower deck, outside the columns", bike="in the road or walked", rail="on the upper deck", barred="car van truck", note="buses and taxis go one way only, south", sure=.55),
    _bridge("Gateshead Millennium Bridge", "GB", 54.9698, -1.5992, "Newcastle", "W", (0, "bike 2 | foot"), foot="the inner path, a step higher", bike="the outer path", barred="motor", note="tilts for ships", sure=.75),
    _bridge("Menai Suspension Bridge", "GB", 53.2201, -4.1631, "Anglesey", "W", (0, "foot | motor 1 > | motor 1 < | foot"), foot="both sides", bike="in the road", barred="truck", note="closed at short notice in October 2025; what may cross has changed since then with the repairs", sure=.4),
    _bridge("The Iron Bridge", "GB", 52.6273, -2.4855, "Ironbridge", "W", (0, "foot"), foot=_FOOT, barred="motor", note="no vehicles since 1934", sure=.85),
    _bridge("Ha'penny Bridge, Dublin", "IE", 53.3463, -6.2631, "the north quays", "W", (0, "foot"), foot=_FOOT, barred="motor bicycle", sure=.85),
    # ---- France
    _bridge("Pont des Arts", "FR", 48.8583, 2.3375, "the Louvre", "W", (0, "foot"), foot=_FOOT, barred="motor", note="plank floor", sure=.9),
    _bridge("Pont Alexandre III", "FR", 48.8639, 2.3136, "the Grand Palais", "E", (0, "foot | bike 1 > | motor 2 > | motor 2 < | bike 1 < | foot"), foot="both sides, broad", bike="lanes at the edge", sure=.35),
    _bridge("Pont de Bir-Hakeim", "FR", 48.8556, 2.2875, "Passy", "E", (0, "foot | motor 1 > | foot+bike | motor 1 < | foot"), (1, "metro 2"), foot="both sides, and down the middle under the ironwork", bike="down the middle, between the columns", rail="metro line 6 on the viaduct above", sure=.6),
    _bridge("Viaduc de Millau", "FR", 44.0777, 3.0227, "the north", "E", (0, "bay | motor 2 > | motor 2 < | bay"), barred="foot bicycle", sure=.85),
    _bridge("Pont Saint-Bénézet, Avignon", "FR", 43.9540, 4.8049, "nowhere: it stops in the river", "N", (0, "foot"), foot=_FOOT, barred="motor bicycle", sure=.85),
    _bridge("Pont du Gard", "FR", 43.9475, 4.5350, "the left bank", "N", (0, "foot+bike"), foot="on the bridge built against the lowest arches", bike="walked or ridden slowly", barred="motor", sure=.75),
    # ---- the Low Countries, Germany, the north
    _bridge("Erasmusbrug, Rotterdam", "NL", 51.9091, 4.4869, "the centre", "E", (0, "foot | bike 1 > | motor 2 > | tram 2 | motor 2 < | bike 1 < | foot"), foot="both sides", bike="a red track each side", rail="trams down the middle", sure=.55),
    _bridge("Magere Brug, Amsterdam", "NL", 52.3636, 4.9024, "the east bank", "N", (0, "foot+bike"), foot=_FOOT, bike="with the walkers", barred="motor", note="no cars since 2003", sure=.7),
    _bridge("Oberbaumbrücke, Berlin", "DE", 52.5019, 13.4456, "Friedrichshain", "W", (0, "foot | bike 1 < | motor 1 < | motor 1 > | bike 1 > | foot"), (1, "metro 2"), foot="both sides, one of them in the arcade beneath the railway", bike="lanes in the road", rail="the U-Bahn on a viaduct over the pavement", sure=.55),
    _bridge("Hohenzollernbrücke, Cologne", "DE", 50.9414, 6.9658, "Deutz", "N", (0, "foot+bike | rail 6 | foot+bike"), foot="both sides", bike="both sides, with the walkers", rail="six tracks", barred="motor", note="padlocks all along the rail", sure=.75),
    _bridge("Øresundsbron", "DK", 55.5710, 12.8500, "Sweden", "S", (0, "rail 2"), (1, "motor 2 > | motor 2 <"), rail="beneath the motorway", barred="foot bicycle", sure=.85),
    _bridge("Kapellbrücke, Lucerne", "CH", 47.0517, 8.3075, "the old town", "W", (0, "foot"), foot="under its roof", barred="motor bicycle", sure=.85),
    # ---- middle and eastern Europe
    _bridge("Charles Bridge, Prague", "CZ", 50.0865, 14.4114, "the castle", "N", (0, "foot"), foot=_FOOT, barred="motor", note="stalls, players and painters along both walls; no motors since the 1960s; bicycles are walked in the busy hours", sure=.85),
    _bridge("Széchenyi Chain Bridge, Budapest", "HU", 47.4989, 19.0437, "Buda", "N", (0, "foot | bus 1 > | bus 1 < | foot"), foot="both sides, outside the chains", bike="in the road", barred="car truck", note="buses, taxis, motorcycles, bicycles and scooters only, since it was repaired", sure=.8),
    _bridge("Liberty Bridge, Budapest", "HU", 47.4857, 19.0550, "Buda", "N", (0, "foot | motor 1 > | motor 1 < | foot"), foot="both sides", bike="in the road", rail="two tram tracks in the same lanes the cars use", sure=.65),
    _bridge("Margaret Bridge, Budapest", "HU", 47.5147, 19.0428, "Buda", "N", (0, "foot | motor 2 > | tram 2 | motor 2 < | bike 2 | foot"), foot="both sides", bike="a two-way track on one side", rail="trams down the middle", sure=.5),
    _bridge("Triple Bridge, Ljubljana", "SI", 46.0511, 14.5062, "the old town", "N", (0, "foot"), foot="all three spans", bike="ridden slowly among the walkers", barred="motor", sure=.8),
    _bridge("Stari Most, Mostar", "BA", 43.3373, 17.8150, "the east bank", "N", (0, "foot"), foot="steep, ribbed with stone treads", barred="motor bicycle", sure=.9),
    _bridge("Latin Bridge, Sarajevo", "BA", 43.8577, 18.4290, "the north quay", "W", (0, "foot"), foot=_FOOT, barred="motor", sure=.75),
    _bridge("Palace Bridge, Saint Petersburg", "RU", 59.9411, 30.3083, "Vasilyevsky Island", "N", (0, "foot | motor 3 > | motor 3 < | foot"), foot="both sides", bike="in the road or on the pavement", note="stands open for ships on summer nights", sure=.6),
    _bridge("Bridge of Peace, Tbilisi", "GE", 41.6930, 44.8086, "Rike Park", "N", (0, "foot"), foot=_FOOT, barred="motor", sure=.85),
    # ---- the south of Europe
    _bridge("Ponte Dom Luís I, Porto", "PT", 41.1398, -8.6094, "Gaia", "W", (0, "foot | bus 1 > | bus 1 < | foot"), (1, "foot | tram 2 | foot"), foot="both sides of both decks; on the top one people stray over the tracks", bike="in the road of the lower deck", rail="metro line D on the top deck", barred="car truck", note="since April 2023 the lower deck has been kept for public transport, taxis and bicycles", sure=.7),
    _bridge("Ponte 25 de Abril, Lisbon", "PT", 38.6900, -9.1770, "Almada", "W", (0, "rail 2"), (1, "motor 3 > | motor 3 <"), rail="beneath the roadway", barred="foot bicycle", note="middle lanes are steel grating", sure=.85),
    _bridge("Ponte Vasco da Gama, Lisbon", "PT", 38.7583, -9.0377, "Montijo", "S", (0, "bay | motor 3 > | motor 3 < | bay"), barred="foot bicycle", sure=.8),
    _bridge("Puente Nuevo, Ronda", "ES", 36.7407, -5.1659, "the old town", "W", (0, "foot | motor 1 > | motor 1 < | foot"), foot="both sides, narrow", bike="in the road", sure=.55),
    _bridge("Puente Romano, Córdoba", "ES", 37.8770, -4.7783, "the mosque", "W", (0, "foot"), foot=_FOOT, bike="among the walkers", barred="motor", note="no motors since 2004", sure=.75),
    _bridge("Puente de Vizcaya", "ES", 43.3231, -3.0169, "Getxo", "N", (0, "foot | motor 1 | foot"), (1, "foot"), foot="in the cabins of the gondola, or over the top on the walkway", bike="in the gondola", note="no road at all: a gondola on cables carries half a dozen cars at a time", sure=.75),
    _bridge("Ponte Vecchio, Florence", "IT", 43.7680, 11.2531, "Oltrarno", "E", (0, "foot"), foot="between the jewellers' shops", barred="motor", sure=.85),
    _bridge("Ponte di Rialto, Venice", "IT", 45.4380, 12.3359, "San Polo", "N", (0, "foot"), foot="three flights of steps with shops between", barred="motor bicycle", sure=.95),
    _bridge("Ponte dell'Accademia, Venice", "IT", 45.4316, 12.3289, "Dorsoduro", "E", (0, "foot"), foot="steps up and steps down", barred="motor bicycle", sure=.95),
    _bridge("Ponte Sant'Angelo, Rome", "IT", 41.9018, 12.4664, "the castle", "W", (0, "foot"), foot=_FOOT, barred="motor", sure=.85),
    _bridge("Rio-Antirrio Bridge", "GR", 38.3214, 21.7728, "Antirrio", "E", (0, "foot | bay | motor 2 > | motor 2 < | bay | foot"), foot="along the edge", bike="along the edge", sure=.5),
    # ---- Istanbul, the Middle East
    _bridge("Galata Bridge, Istanbul", "TR", 41.0200, 28.9731, "Karaköy", "E", (0, "foot"), (1, "foot | motor 3 > | tram 2 | motor 3 < | foot"), foot="both sides, a wall of anglers along each rail; fish restaurants on the level beneath", rail="tram T1 down the middle", sure=.65),
    _bridge("15 July Martyrs Bridge, Istanbul", "TR", 41.0453, 29.0340, "Asia", "S", (0, "motor 3 > | motor 3 <"), barred="foot bicycle truck", note="Metrobus coaches run in among the cars", sure=.7),
    _bridge("Fatih Sultan Mehmet Bridge, Istanbul", "TR", 41.0912, 29.0612, "Asia", "S", (0, "motor 4 > | motor 4 <"), barred="foot bicycle", sure=.7),
    _bridge("Golden Horn Metro Bridge, Istanbul", "TR", 41.0229, 28.9666, "Beyoğlu", "E", (0, "foot | metro 2 | foot"), foot="both sides", rail="metro M2, with a station on the bridge", barred="motor", sure=.75),
    _bridge("Chords Bridge, Jerusalem", "IL", 31.7888, 35.1999, "the west", "N", (0, "tram 2 | foot"), foot="on a glass-sided path along one side", rail="light rail", barred="motor", sure=.7),
    _bridge("Si-o-se-pol, Isfahan", "IR", 32.6444, 51.6675, "the south bank", "E", (0, "foot"), foot="between the arcades, and beneath by the water", barred="motor", sure=.8),
    _bridge("Khaju Bridge, Isfahan", "IR", 32.6367, 51.6832, "the south bank", "E", (0, "foot"), foot="on top, and on the steps under the arches", barred="motor", sure=.8),
    _bridge("Tabiat Bridge, Tehran", "IR", 35.7544, 51.4203, "Taleghani Park", "N", (0, "foot"), (1, "foot"), foot=_FOOT, barred="motor", sure=.8),
    _bridge("Qasr El Nil Bridge, Cairo", "EG", 30.0437, 31.2291, "Gezira", "N", (0, "foot | motor 2 > | motor 2 < | foot"), foot="both sides, broad, with tea sellers and couples at the rail", bike="in the road", sure=.45),
    # ---- South Asia (the left)
    _bridge("Howrah Bridge, Kolkata", "IN", 22.5851, 88.3468, "Howrah", "S", (0, "foot | motor 3 > | motor 3 < | foot"), foot="both sides, four and a half metres each and packed, porters with loads on their heads among them", bike="in the road", note="no trams since 1993", sure=.55),
    _bridge("Vidyasagar Setu, Kolkata", "IN", 22.5570, 88.3277, "Howrah", "S", (0, "motor 3 > | motor 3 <"), barred="foot bicycle cycle_rickshaw", sure=.55),
    _bridge("Bandra-Worli Sea Link, Mumbai", "IN", 19.0299, 72.8155, "Worli", "E", (0, "motor 4 > | motor 4 <"), barred="foot bicycle motorcycle scooter rickshaw bullock_cart", sure=.8),
    _bridge("Ram Jhula, Rishikesh", "IN", 30.1233, 78.3143, "Swargashram", "N", (0, "foot"), foot=_FOOT, barred="car truck", note="two metres wide; cows and monkeys too, and scooters when they are let", sure=.45),
    _bridge("Padma Bridge", "BD", 23.4444, 90.2606, "Shariatpur", "E", (0, "rail 1"), (1, "motor 2 > | motor 2 <"), rail="beneath the roadway", barred="foot bicycle rickshaw cycle_rickshaw", note="motorcycles were shut out in June 2022 and let back in April 2023", sure=.75),
    # ---- South-East Asia
    _bridge("Long Biên Bridge, Hanoi", "VN", 21.0433, 105.8597, "Gia Lâm", "S", (0, "foot | moped 1 < | rail 1 | moped 1 > | foot"), foot="a narrow slab along each edge", bike="with the motorbikes", rail="one track between the trusses", barred="car truck bus", note="traffic keeps to the left here, the other way round from the rest of Vietnam; shut for repairs from time to time in 2025 and 2026", sure=.65),
    _bridge("Dragon Bridge, Da Nang", "VN", 16.0611, 108.2270, "the beach", "N", (0, "foot | motor 3 < | motor 3 > | foot"), foot="both sides", bike="in the road", note="shut to traffic for a while on weekend nights when the dragon breathes fire", sure=.55),
    _bridge("Bridge on the River Kwai, Kanchanaburi", "TH", 14.0409, 99.5037, "the west bank", "N", (0, "rail 1"), foot="along the track itself, stepping aside into bays when a train comes", rail="one track, a few trains a day", barred="motor", sure=.7),
    _bridge("Rama VIII Bridge, Bangkok", "TH", 13.7693, 100.4962, "Thonburi", "N", (0, "foot | motor 2 < | motor 2 > | foot"), foot="along the edge", sure=.4),
    _bridge("U Bein Bridge, Amarapura", "MM", 21.8917, 96.0536, "the east shore", "N", (0, "foot"), foot="teak planks without a rail", bike="walked", barred="motor", sure=.8),
    _bridge("Helix Bridge, Singapore", "SG", 1.2877, 103.8607, "Marina Bay Sands", "N", (0, "foot"), foot=_FOOT, barred="motor", note="cars and bicycles have the road bridge beside it", sure=.8),
    _bridge("Penang Bridge", "MY", 5.3540, 100.3530, "the island", "S", (0, "motor 3 > | motor 3 <"), barred="foot bicycle", note="motorcycles go over, along the left edge", sure=.6),
    _bridge("Suramadu Bridge, Surabaya", "ID", -7.1841, 112.7803, "Madura", "W", (0, "moped 1 > | bay | motor 2 > | motor 2 < | bay | moped 1 <"), barred="foot bicycle rickshaw", note="motorcycles have a lane of their own behind a wall on each side", sure=.6),
    # ---- East Asia
    _bridge("Akashi Kaikyō Bridge", "JP", 34.6167, 135.0217, "Awaji", "E", (0, "motor 3 > | motor 3 <"), barred="foot bicycle motorcycle_under_125cc", note="visitors walk a loop inside the truss at the Kobe end", sure=.8),
    _bridge("Rainbow Bridge, Tokyo", "JP", 35.6365, 139.7633, "Odaiba", "N", (0, "foot | motor 2 > | rail 2 | motor 2 < | foot"), (1, "motor 2 > | motor 2 <"), foot="both outer edges of the lower deck, shut at night", bike="pushed, with a trolley under the back wheel", rail="the Yurikamome down the middle of the lower deck", barred="foot_on_upper bicycle motorcycle_under_50cc", note="the upper deck is the Shuto Expressway", sure=.7),
    _bridge("Great Seto Bridge", "JP", 34.3970, 133.8100, "Shikoku", "E", (0, "rail 2"), (1, "motor 2 > | motor 2 <"), rail="beneath the expressway", barred="foot bicycle", sure=.8),
    _bridge("Kintaikyō, Iwakuni", "JP", 34.1676, 132.1783, "the castle", "S", (0, "foot"), foot="over five wooden humps", barred="motor bicycle", sure=.9),
    _bridge("Nihonbashi, Tokyo", "JP", 35.6840, 139.7745, "Kanda", "W", (0, "foot | motor 2 > | motor 2 < | foot"), (1, "motor 2 > | motor 2 <"), foot="both sides", bike="in the road or on the pavement", note="the expressway passes over it until the tunnel that replaces it is done", sure=.5),
    _bridge("Togetsukyō, Kyoto", "JP", 35.0129, 135.6778, "Arashiyama park", "W", (0, "foot | motor 1 < | motor 1 > | foot"), foot="both sides, crowded", bike="in the road", sure=.6),
    _bridge("Nanjing Yangtze River Bridge", "CN", 32.1156, 118.7400, "Pukou", "E", (0, "rail 2"), (1, "foot | motor 2 > | motor 2 < | foot"), foot="both sides of the upper deck", bike="at the edges", rail="on the lower deck", sure=.55),
    _bridge("Waibaidu Bridge, Shanghai", "CN", 31.2457, 121.4854, "Hongkou", "E", (0, "foot | motor 2 > | motor 2 < | foot"), foot="both sides, outside the trusses", sure=.4),
    _bridge("Tsing Ma Bridge", "HK", 22.3514, 114.0741, "Lantau", "S", (0, "bay | rail 2 | bay"), (1, "motor 3 > | motor 3 <"), rail="two tracks in the lower deck, with a lane each side for when typhoons shut the top", barred="foot bicycle", sure=.8),
    _bridge("Hong Kong-Zhuhai-Macao Bridge", "CN", 22.2830, 113.7800, "Zhuhai", "N", (0, "bay | motor 3 > | motor 3 < | bay"), barred="foot bicycle", note="coaches, trucks and cars with a permit; hardly any traffic for its size", sure=.65),
    _bridge("Banpo and Jamsu Bridges, Seoul", "KR", 37.5152, 126.9963, "Yongsan", "E", (0, "foot | bike 2 | foot"), (1, "motor 3 > | motor 3 <"), foot="on Jamsu, the lower one, a few metres off the water", bike="on Jamsu", barred="motor_on_lower", note="Jamsu had two lanes of cars until 26 October 2026; the fountains spray from the upper deck", sure=.75),
    # ---- the south seas
    _bridge("Sydney Harbour Bridge", "AU", -33.8523, 151.2108, "the north shore", "W", (0, "bike 2 | rail 2 | motor 2 > | motor 3 <> | motor 1 < | bus 1 < | motor 1 < | foot"), foot="the east path only", bike="the west path only, with a ramp in place of the northern steps since January 2026", rail="two tracks on the west side", note="eight lanes; the middle ones are turned round for the peaks", sure=.7),
    _bridge("Auckland Harbour Bridge", "NZ", -36.8295, 174.7463, "the north shore", "W", (0, "motor 4 > | motor 4 <"), barred="foot bicycle", note="a movable barrier makes it five and three at the peaks", sure=.75),
    _bridge("Story Bridge, Brisbane", "AU", -27.4636, 153.0357, "Kangaroo Point", "E", (0, "foot+bike | motor 3 > | motor 3 < | foot+bike"), foot="both sides, when open: rusted parts shut them in 2025", bike="with the walkers", sure=.45),
    _bridge("West Gate Bridge, Melbourne", "AU", -37.8296, 144.8981, "the west", "S", (0, "motor 5 > | motor 5 <"), barred="foot bicycle", sure=.75),
    # ---- Africa
    _bridge("Third Mainland Bridge, Lagos", "NG", 6.5000, 3.4000, "Lagos Island", "W", (0, "motor 4 > | motor 4 <"), barred="foot bicycle motorcycle", sure=.55),
    _bridge("Victoria Falls Bridge", "ZW", -17.9283, 25.8571, "Zambia", "E", (0, "rail 1 | motor 1 <> | foot"), foot="along the edge, porters pushing loaded bicycles", bike="pushed or ridden among the walkers", rail="one track", note="trucks take turns, one at a time", sure=.5),
    _bridge("Maputo-Katembe Bridge", "MZ", -25.9730, 32.5560, "Katembe", "E", (0, "motor 2 > | motor 2 <"), barred="foot bicycle", sure=.45),
    _bridge("Sidi M'Cid Bridge, Constantine", "DZ", 36.3740, 6.6155, "the casbah", "N", (0, "foot | motor 1 > | motor 1 < | foot"), foot="both sides, 175 metres above the gorge", barred="truck", sure=.5),
    # ---- South America and the Caribbean
    _bridge("Ponte Rio-Niterói", "BR", -22.8710, -43.1550, "Niterói", "S", (0, "motor 4 > | motor 4 <"), barred="foot bicycle", sure=.75),
    _bridge("Ponte Octávio Frias de Oliveira, São Paulo", "BR", -23.6124, -46.6997, "the west bank", "N", (0, "motor 3 <"), (1, "motor 3 >"), barred="foot bicycle truck", note="two curved decks crossing under one X-shaped mast", sure=.55),
    _bridge("Puente de la Mujer, Buenos Aires", "AR", -34.6079, -58.3650, "Puerto Madero", "N", (0, "foot"), foot=_FOOT, barred="motor", sure=.85),
    _bridge("Bridge of the Americas, Panama", "PA", 8.9432, -79.5650, "the west", "N", (0, "motor 2 > | motor 2 <"), barred="bicycle", sure=.5),
    _bridge("Queen Emma Bridge, Willemstad", "CW", 12.1055, -68.9350, "Otrobanda", "N", (0, "foot"), foot="planks on sixteen floating pontoons; it swings open for ships", barred="motor", sure=.8),
]
del _FOOT


def bridge(lat: float, lon: float, name: str | None = None, reach: float = .012) -> dict | None:
    """The famous bridge here, if there is one within about a kilometre; of several the one whose name fits, else the nearest."""
    near = [b for b in BRIDGES if abs(b["lat"] - lat) < reach and abs(b["lon"] - lon) < reach * 1.6]
    if name:
        n = _name(name)
        near = [b for b in near if _name(b["name"]).split(",")[0] in n or n in _name(b["name"])] or near
    return min(near, key=lambda b: (b["lat"] - lat) ** 2 + (b["lon"] - lon) ** 2, default=None)


# ------------------------------------------------------------------------------------------------ rules
# who: foot, bicycle, car, all. may: yes, no, yield (goes, but gives way). road: classes as in roads.ts; None is any
RULES: list[dict] = [
    # where people may walk
    dict(who="foot", where="motorway", road=("motorway",), may="no", cc=None, say="never, nor on its bridges, ramps or shoulders; only someone broken down stands behind the rail"),
    dict(who="foot", where="motor deck", road=("motorway", "trunk", "primary"), may="no", cc=None, say="a bridge whose footway has a level or a side of its own has nobody on its roadway"),
    dict(who="foot", where="pavement", road=("primary", "secondary", "tertiary", "residential", "unclassified"), may="yes", cc=None, say="wherever there is a pavement that is free people are on it, half a metre off the walls and the kerb"),
    dict(who="foot", where="shoulder", road=("trunk", "primary", "secondary", "tertiary", "unclassified"), may="yes", side="facing", within=1.0, cc=None, say="with no pavement they go in single file on the edge of the road, on the side that faces the traffic: left where cars keep right, right where they keep left"),
    dict(who="foot", where="carriageway", road=("residential", "unclassified", "service"), may="yield", within=1.5, cc=None, say="where the pavement is missing or full they walk along the parked cars, as often as Traffic.walk_in_road says, and step in when a car comes"),
    dict(who="foot", where="shared surface", road=("living_street", "pedestrian"), may="yes", cc=None, say="the whole width, and cars go at the pace of a walk behind them"),
    dict(who="foot", where="cycle track", road=("cycleway",), may="no", cc=None, say="across it, not along it, where a footway lies beside it; along its edge where there is none"),
    dict(who="foot", where="tramway", road=("tram", "rail"), may="no", cc=None, say="across at any place in a street; on grassed or fenced track only at crossings"),
    dict(who="foot", where="crossing", road=None, may="yes", cc=None, say="cars stop where drivers give way (Europe's north, Britain, Japan at zebras only by half); elsewhere people wait for a gap"),
    dict(who="foot", where="near a crossing", metres=50, road=None, may="no", cc="DE AT CH PL CZ HU IT ES GR PT BY RU", say="where a crossing is this near it must be used"),
    dict(who="foot", where="anywhere", road=("residential", "tertiary", "secondary", "primary"), may="yes", cc="GB NO SE NL", say="no law against crossing where one likes, motorways apart"),
    dict(who="foot", where="scooters on the pavement", road=("residential", "secondary", "tertiary"), may="yield", cc="VN TH ID KH TW", say="rows of scooters or stalls fill the pavement, so the walkers have the gutter lane"),
    # where vehicles may not go
    dict(who="car", where="pedestrian, footway, steps, path", road=("pedestrian", "footway", "steps", "path"), may="no", cc=None, say="never; vans before ten or eleven in the morning on shopping streets"),
    dict(who="bicycle", where="motorway", road=("motorway",), may="no", cc=None, say="nor scooters or mopeds"),
    dict(who="bicycle", where="pavement", road=("footway",), may="yes", cc="JP KR FI NO SG", say="with the walkers, slowly: everywhere in Finland and Japan where a sign allows it, in Norway by law"),
    dict(who="motorcycle", where="between the lanes", road=None, may="yes", cc="FR GB IT ES PT GR TR IN ID VN TH BR US-CA AU", say="to the front at every light; elsewhere they queue like cars"),
    # where cars may stand. metres is the least distance kept
    dict(who="car", where="junction", metres=5, may="no", cc="AT BE BR CH CZ DE ES FI FR HU IT KR LU NL NO PT RO RS RU SI SK UA JP", say="the Vienna Convention's five metres, or a home rule like it"),
    dict(who="car", where="junction", metres=8, may="no", cc="DE", say="where a cycle track runs on the right of the road"),
    dict(who="car", where="junction", metres=10, may="no", cc="GB IE DK SE PL AU GR", say="ten; twenty in Australia where there are lights"),
    dict(who="car", where="junction", metres=6, may="no", cc="NZ SG US", say="twenty feet of a crossing at a corner in most states; New York City has no such gap unless a sign says so"),
    dict(who="car", where="crossing", metres=5, may="no", cc="AT BE CH CZ DE DK ES FI FR HU IT LU NL NO PT RO RU SI SK UA JP BR", say="before it, so that children are seen; France since 2019"),
    dict(who="car", where="crossing", metres=6.1, may="no", cc="US US-CA", say="twenty feet; California on the approach to any crossing, painted or not, fined since 2025"),
    dict(who="car", where="crossing", metres=10, may="no", cc="PL SE KR", say="ten before it"), dict(who="car", where="crossing", metres=20, may="no", cc="AU", say="twenty before and ten after"),
    dict(who="car", where="crossing", metres=16, may="no", cc="GB IE HK", say="no stopping on the zigzags, which run two to eight marks of two metres each side of a zebra or a signal"),
    dict(who="car", where="hydrant", metres=4.6, may="no", cc="US", say="fifteen feet in most states and in New York, with or without a painted kerb"),
    dict(who="car", where="hydrant", metres=3, may="no", cc="US-MA US-CT US-NJ US-OH US-MN US-WI CA-ON CA-QC", say="ten feet, or Canada's three metres"),
    dict(who="car", where="hydrant", metres=5, may="no", cc="JP KR RO CA-BC CA-AB", say="five metres"), dict(who="car", where="hydrant", metres=30, may="no", cc="CN", say="thirty metres of a hydrant, bus stop or petrol station; fifty of a junction"),
    dict(who="car", where="hydrant", metres=0, may="yes", cc="GB IE DE FR NL", say="lies under a plate in the ground; cars stand over it, save where a sign or a post says no"),
    dict(who="car", where="bus stop", metres=15, may="no", cc="AT CH CZ DE DK FI FR HU NL NO PL SE SK", say="the length of the marked stop, or fifteen metres"), dict(who="car", where="bus stop", metres=10, may="no", cc="JP KR", say="ten"),
    dict(who="car", where="driveway", metres=1, may="no", cc=None, say="never across one; five feet clear in much of the United States"),
    dict(who="car", where="level crossing", metres=10, may="no", cc=None, say="ten to fifteen metres"),
    dict(who="car", where="bend, brow, bridge, tunnel", may="no", cc=None, say="nobody parks on a bridge or in a tunnel"),
    dict(who="car", where="pavement", may="no", cc="GB-LND GB-SCT ES NL BE AT US CA AU NZ JP SG", say="fined, and mostly kept to"), dict(who="car", where="pavement", may="yes", cc="GB-ENG GB-WLS PL IT RO BG UA GR RS RU TR", say="two wheels or four up on it, where a sign lets them or nobody minds"),
    dict(who="car", where="pavement", may="yes", signed=True, cc="DE", say="only where a sign or a painted bay shows it, half or whole"),
    dict(who="car", where="facing the traffic", may="no", cc="US CA AU DE FR ES IT DK SE NO JP SG TW", say="cars at a kerb all point the way their side runs"), dict(who="car", where="facing the traffic", may="yes", cc="GB IE NL FI PL", say="by day in Britain; in Finland since 2020 in towns"),
    dict(who="car", where="street at night", may="no", cc="JP", say="not over eight hours by night, and every car has a registered place off the street, so kerbs are bare"),
    dict(who="car", where="kerb lines", may="no", cc="GB IE HK SG MY ZA", say="double yellow: never. Red in London: not even to stop"), dict(who="car", where="kerb lines", may="no", cc="US CA", say="red kerb: never; yellow: loading; white: setting down; green: some minutes; blue: disabled"),
    dict(who="car", where="kerb lines", may="no", cc="IL", say="red and white: never; blue and white: pay; grey: free"), dict(who="car", where="kerb lines", may="no", cc="ES FR IT PT", say="yellow line: never; blue: pay (white in France and Italy pays or is free)"),
    dict(who="car", where="hill", may="yes", cc="US-CA", say="San Francisco: wheels turned to the kerb wherever it is steeper than three in a hundred"),
    # who gives way
    dict(who="all", where="junction without signs", may="yield", cc="US CA MX ZA", say="where all roads have a stop sign the first to come goes first"),
    dict(who="all", where="stopped school bus", may="no", cc="US CA", say="both ways stand still while its red lamps flash, on a road without a median"),
    dict(who="all", where="tram at its stop", may="no", cc="AU-VIC AT CZ DE PL HU HR RU CA-ON", say="cars wait behind the doors where passengers step into the road"),
]

# ------------------------------------------------------------------------------------------------ where it comes from
SOURCES: dict[str, list[str]] = {
    "bodies": ["https://cdn.who.int/media/docs/default-source/country-profiles/road-safety/road-safety-2023-ind.pdf  (and -pak -bgd -lka -npl -mmr -tha -vnm -idn -phl -chn -egy -bra -col -tgo -dom -mdv -ita -ken: vehicles by kind, 2021)",
               "https://www.afro.who.int/sites/default/files/2017-06/Road_Safety_AFRO_for_web.pdf", "https://www.afro.who.int/sites/default/files/2017-06/Road_Safety_WPRO_English.pdf", "https://www.itf-oecd.org/sites/default/files/docs/powered-two-wheelers-africa-wb.pdf",
               "https://publications.iadb.org/publications/english/document/Motorcyclists-in-Latin-America-Current-Situation-Lessons-Learned-and-Recommended-Best-Practices-for-the-Protection-of-its-Users.-2nd-Edition.pdf",
               "https://theicct.org/wp-content/uploads/2026/08/ID-641-%E2%80%93-Global-23W-monitor_research-brief_final-2.pdf", "https://www.pewresearch.org/short-reads/2015/04/16/car-bike-or-motorcycle-depends-on-where-you-live/"],
    "age": ["https://www.acea.auto/files/Vehicles-on-European-Roads-December-2026-1.pdf", "https://press.spglobal.com/2025-05-21-U-S-Vehicle-Age-Rises-Again-to-12-8-Years-in-2025%2C-According-to-S-P-Global-Mobility?asPDF=1  (title only)", "https://www.airia.or.jp/publish/file/syarei_2025.pdf",
            "https://goauto.com.au/news/market-insight/market-insight-2025/market-insight-older-vehicles-counter-nves/2025-11-18/97921.html", "https://www.larepublica.co/empresas/colombia-tiene-el-parque-automotor-mas-viejo-de-la-region-con-promedio-de-17-anos-4287689",
            "https://mobile-review.com/all/news/srednij-vozrast-legkovogo-avtomobilya-v-rossii-15-5-let/  (title only)", "https://www.nrso.ntua.gr/wp-content/uploads/UVE.pdf  (UNEP on used imports)"],
    "colours": ["https://www.european-coatings.com/news/axaltas-global-automotive-colour-report-white-remains-top-choice/", "https://www.spieshecker.com/au/en_AU/about-us/news/axalta-releases-73rd-global-automotive-colour-popularity-report-.html", "https://jalopnik.com/2077961/most-popular-car-colors-2025-rankings/  (PPG)",
                "https://www.basf.com/global/en/media/news-releases/2025/01/p-25-006", "https://www.basf.com/global/documents/en/news-and-media/news-releases/2024/01/BASF_Color_Report_2023_Press_Kit_EN.pdf"],
    "livery": ["https://en.wikipedia.org/wiki/Taxi_livery"],
    "speed": ["https://en.wikipedia.org/wiki/Speed_limits_by_country", "https://wiki.openstreetmap.org/wiki/Default_speed_limits", "https://www.afro.who.int/sites/default/files/2017-06/vid_data_on_road_safety_who_african_region.pdf", "https://cdn.who.int/media/docs/default-source/country-profiles/road-safety/road-safety-2023-uga.pdf"],
    "turn_on_red": ["https://en.wikipedia.org/wiki/Turn_on_red"],
    "priority": ["https://en.wikipedia.org/wiki/Priority_to_the_right"],
    "cities": ["https://nyc.streetsblog.org/2026/10/16/cyclists-and-pedestrians-finally-get-their-own-paths-on-the-george-washington-bridge-except-at-night", "https://www.techcrunch.com/2026/02/24/waymo-robotaxis-are-now-operating-in-10-us-cities/  (title only)", "https://en.wikipedia.org/wiki/Taxi_livery"],
    "bridges": ["https://www.nyc.gov/html/dot/html/infrastructure/brooklyn-bridge.shtml", "https://www.nyc.gov/office-of-the-mayor/news/615-21/de-blasio-administration-opens-brooklyn-bridge-protected-bike-lane-permanently-transforming-iconic  (title only)",
                "https://nyc.streetsblog.org/2026/10/16/cyclists-and-pedestrians-finally-get-their-own-paths-on-the-george-washington-bridge-except-at-night", "https://www.timeout.com/newyork/news/the-queensboro-bridge-finally-has-separate-lanes-for-pedestrians-and-cyclists-051425  (title only)",
                "https://goldengate.org/bridge/visiting-the-bridge/bikes-pedestrians", "https://londonist.com/london/latest-news/london-s-bridges-and-what-s-wrong-with-them", "https://www.lbhf.gov.uk/news/2025/04/hammersmith-bridge-main-carriageway-open-pedestrians-and-cyclists  (title only)",
                "https://www.se1.news/london-bridge-weekday-car-ban/  (title only)", "https://portosecreto.co/reabertura-da-ponte-luis-i-limitacoes-transito/", "https://bkk.hu/fejlesztesek/lanchid/miert-szemelyauto-mentes-a-lanchid", "https://en.wikipedia.org/wiki/Sydney_Harbour_Bridge_cycleway",
                "https://www.koreatimes.co.kr/southkorea/20261008/seoul-to-turn-jamsu-bridge-into-1st-pedestrian-only-han-river-bridge", "https://www.tbsnews.net/bangladesh/motorbikes-be-allowed-padma-bridge-618710?amp  (title only)", "https://en.prothomalo.com/bangladesh/people-barred-from-walking-and-taking-pictures-on-the-bridge  (title only)",
                "https://news.laodong.vn/xa-hoi/ha-noi-cho-phep-xe-may-luu-thong-tren-cau-long-bien-tu-0h-ngay-112026-1634132.ldo  (title only)", "https://businesswales.gov.wales/news-and-blog/update-menai-suspension-bridge-9-october-2025  (title only)"],
    "from general knowledge, not looked up": ["how people drive, walk, park and cross; dirt; how full a street is; shares of bicycles; the day's hours", "the bodies of cars country by country; colours of buses, minibuses and rickshaws; colours of cycle and bus lanes", "RULES in the main, distances included",
                                              "bridges not named above: lanes and sides from memory, their places to about a hundred metres", "ages outside Europe, North America, Japan, Australia, New Zealand, Turkey, Israel, Thailand, Russia, Chile and Colombia"],
}
