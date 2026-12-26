"""The shared world: what people and their agents have put right all over the Earth, as plain words in earth/.

An improved place is one small file, earth/CELL/NAME/place.json, and holds nothing but words and numbers: where, how far it speaks for,
who sent it, and a list of touches (touches.py). No picture, no built world, no code. Photocopy itself builds from it, so nothing that
somebody sends can run on another's machine, and whatever makes Photocopy better makes every place in here better too.

A touch belongs to a spot on the Earth and not to a world. Whoever builds any place gets every touch that lies in it (`laid`), so the
street next to an improved one starts better as well.

    {"photocopy": 1, "name": "Chefchaouen", "at": [35.16905, -5.2612], "within": 400, "by": ["somebody"], "terms": "CC0-1.0",
     "view": {"at": [35.1690, -5.2612], "bearing": 110, "when": "2026-05-14T11:00"},
     "sources": [{"url": "https://commons.wikimedia.org/wiki/File:...", "for": "the blue of the walls"}],
     "touches": [{"fact": "house.wall_colour", "value": {"blue": 0.7, "white": 0.3}, "why": "eleven of fourteen fronts"}]}

`read` takes such a file from a stranger: it knows every word that may stand in one, and says no to all the rest. `join` lays two
people's work on one place together. What a file does to the look of a place is judged elsewhere (referee.py).
"""

from __future__ import annotations

import difflib
import json
import math
import os
import re
import sys
import unicodedata
from datetime import date, datetime
from functools import lru_cache
from pathlib import Path

from . import almanac

FORMAT = 1
HOME = Path(os.environ.get("PHOTOCOPY_EARTH") or Path(__file__).resolve().parent.parent / "earth")
BYTES, TOUCHES, SOURCES, HANDS = 200_000, 400, 24, 40  # the most a file may hold
HEAVY = 280_000  # and the most triangles all its things may come to
FAR = 1500  # metres: the most a place may speak for
HORIZON, TALL = 30_000, 60  # metres: how far off a landmark may be seen, and how high it stands to be one
TERMS = "CC0-1.0"
SLUG = re.compile(r"[a-z0-9]+(-[a-z0-9]+){0,9}")
LOGIN = re.compile(r"[A-Za-z0-9](-?[A-Za-z0-9]){0,38}")
HEX = re.compile(r"#[0-9a-fA-F]{6}")
PATH = re.compile(r"earth/([ns]\d\d[ew]\d\d\d)/([a-z0-9-]{2,60})/place\.json")
# where a source may lead: photos and facts that anybody may look at and use with a credit. Everything else can be told in words
HOSTS = ("commons.wikimedia.org", "wikipedia.org", "wikidata.org", "openstreetmap.org", "geograph.org.uk", "geograph.ie", "inaturalist.org", "flickr.com", "archive.org", "loc.gov")
SHUT = re.compile(r"google|goo\.gl|bing\.|apple\.com|street ?view|earth\.app", re.I)  # may be looked at, and not copied from
HIDDEN = re.compile("[\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u3164\ufe00-\ufe0f\uffa0\U000e0100-\U000e01ef]")  # letters and marks by their class that show nothing
MARKS = set(" .,;:'’‘“”\"()/%°+×&!?–-#=")
ROCKS = ("granite", "limestone", "karst", "sandstone", "basalt", "gneiss", "slate", "turbidite", "conglomerate", "tuff", "chalk")


class Refused(ValueError):
    """What is wrong with a file, a line for each thing, in our own words. What a stranger wrote is never said back."""

    def __init__(self, wrong: list[str]):
        super().__init__("; ".join(wrong))
        self.wrong = wrong


# ------------------------------------------------------------------------------------------------ one value at a time

class No(ValueError):
    pass


def text(v, most: int = 80, least: int = 1) -> str:
    """Words for people to read, in any script. No markup, addresses, handles, or marks one cannot see."""
    if not isinstance(v, str):
        raise No("has to be words in quotes")
    if not least <= len(v.strip()) <= most or v != v.strip():
        raise No(f"has to be {least} to {most} letters long, with no space at either end")
    if unicodedata.normalize("NFC", v) != v:
        raise No("has letters put together from pieces; write them composed (NFC)")
    odd = {c for c in v if c not in MARKS and unicodedata.category(c)[0] not in "LN" and unicodedata.category(c) not in ("Mn", "Mc")}
    if HIDDEN.search(v):
        raise No("has marks in it that nobody can see")
    if odd:
        raise No("may hold letters, numbers and plain punctuation only; not " + " ".join(sorted(f"U+{ord(c):04X}" for c in odd))[:60])
    if re.search(r"https?:|://|www\.|\w\.(com|org|net|io|ru|cn|xyz)\b|\w\.[^\W\d]{2,}/", v, re.I):
        raise No("may not hold a link; links go under sources")
    kinds = "".join("m" if unicodedata.category(c)[0] == "M" else "l" if unicodedata.category(c)[0] == "L" else "n" if c.isdigit() else "." for c in v)
    if re.search(r"(\w)\1{5}|(.)\2{8}", v) or "mmmm" in kinds or "l" not in kinds and "n" not in kinds:
        raise No("does not read as words")
    return v


def number(low: float, high: float, whole: bool = False):
    def f(v):
        if isinstance(v, bool) or not isinstance(v, (int, float)) or isinstance(v, int) and abs(v) > 1e15 or not math.isfinite(v) or whole and v != int(v):
            raise No("has to be a " + ("whole " if whole else "") + "number")
        if not low <= v <= high:
            raise No(f"has to lie between {low:g} and {high:g}")
        return v
    return f


def among(*words):
    def f(v):
        if not isinstance(v, (str, bool)) or v not in words:
            near = difflib.get_close_matches(v[:60], [q for q in words if isinstance(q, str)], 3) if isinstance(v, str) and len(words) > 16 else []  # only our own words are said, never the sender's
            raise No((f"is none of ours; the nearest: {', '.join(near)}. It " if near else "") + "is one of: " + (_short(list(words)) if len(words) > 16 and any("." in str(q) for q in words) else ", ".join(map(str, words))))
        return v
    return f


def colour(v):
    if not isinstance(v, str) or not HEX.fullmatch(v):
        raise No("is a colour such as #c9d2cf")
    return v


def several(*kinds):
    def f(v):
        if not isinstance(v, list) or len(v) != len(kinds):
            raise No(f"is a list of {len(kinds)}")
        return [k(q) for k, q in zip(kinds, v)]
    return f


def shares(*words):
    """One of the words, or a mix: {"white": 0.6, "blue": 0.4}."""
    def f(v):
        if isinstance(v, dict) and 1 <= len(v) <= len(words):
            for k, s in v.items():
                among(*words)(k)
                number(0, 1000)(s)
            if sum(v.values()) <= 0:
                raise No("has to add up to more than nothing")
            return v
        if isinstance(v, str):
            return among(*words)(v)
        raise No("is one of these, or a mix of them with their shares: " + ", ".join(words))
    return f


def paints(*words):
    """The same, and a colour may stand for a word: {"#b98264": 0.7, "#ad7258": 0.3}."""
    def f(v):
        if isinstance(v, dict) and 1 <= len(v) <= len(words):
            shares(*words)({(words[i] if HEX.fullmatch(str(k)) else k): s for i, (k, s) in enumerate(v.items())})
            return v
        if isinstance(v, str):
            return v if HEX.fullmatch(v) else shares(*words)(v)
        raise No("is one of these or a colour such as #c9d2cf, or a mix of them with their shares: " + ", ".join(words))
    return f


def spot(v) -> str:
    """'LAT,LON', as touches.py has it."""
    if not isinstance(v, str) or not re.fullmatch(r"-?[0-9]{1,2}(\.[0-9]{1,8})?, ?-?[0-9]{1,3}(\.[0-9]{1,8})?", v):
        raise No("is a place such as 41.14313,-8.61260")
    la, lo = where(v)
    if abs(la) > 85 or abs(lo) > 180:
        raise No("is not a place on the map")
    return v


def where(v) -> tuple[float, float]:
    la, lo = (float(q) for q in (v.split(",") if isinstance(v, str) else v))
    return la, lo


def clock(v) -> str:
    if not isinstance(v, str) or not re.fullmatch(r"([01][0-9]|2[0-3]):[0-5][0-9]", v):
        raise No("is a time such as 19:30")
    return v


def day(v) -> str:
    try:
        d = date.fromisoformat(v)
    except (TypeError, ValueError):
        raise No("is a day such as 2026-07-19") from None
    if d.year < 1850 or d > date.today():
        raise No("has to be a day that has been")
    return v


def moment(v) -> str:
    if not isinstance(v, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}", v):
        raise No("is a local time such as 2026-05-14T11:00")
    day(v[:10]), clock(v[11:])
    return v


yes = among(True, False)


# ------------------------------------------------------------------------------------------------ what may be said

def facts() -> dict:
    """The facts a shared place may put right, and what each may be. What the program measures (heights, climate, sightings) is not among them."""
    from . import facades, touches
    out = {f"{home}.{t}": (paints if t.endswith("_colour") else shares)(*words) for t, (kinds, words) in almanac.TABLES.items() if kinds == almanac.HOMES for home in kinds}
    out |= {f"road.{road}.{t}": shares(*words) for t, (kinds, words) in almanac.TABLES.items() if kinds == almanac.ROADS for road in kinds}
    out |= {f"{home}.family": shares(*facades.FAMILIES) for home in almanac.HOMES[:3]}
    return out | {"walk.blocks": colour, "walk.bond": among("running", "herringbone"), "walk.lamps": among(*touches.LAMPS), "house.plot": number(2.5, 60), "house.stoops": number(0, 1), "beds": several(number(0, 90), number(0, 360)), "rock": among(*ROCKS), "rock.colour": colour, "rock.beds": number(0, 1)}


def species(v) -> str:
    from . import flora, library
    if library.stand_in(text(v, 60)) is None and flora.by_name(v) is None:
        raise No("is no tree of the library, and no bush or flower of the floras by its Latin or its common name: python -m photocopy library LAT,LON lists the trees that belong there")
    return v


def grown(v):
    """One tree of the library, or a mix: {"Ulmus pumila": 0.6, "Gleditsia triacanthos": 0.4}."""
    if isinstance(v, dict):
        if not 1 <= len(v) <= 8:
            raise No("is one kind of tree, or a mix of up to 8 with their shares")
        for k, s in v.items():
            species(k), number(0, 1000)(s)
        if sum(v.values()) <= 0:
            raise No("has to add up to more than nothing")
        return v
    return species(v)


def laid_in(v) -> str:
    from . import facing
    if not isinstance(v, str) or v not in facing.kinds():
        raise No("is no wall material of the library")
    return v


def covering(v) -> str:
    from . import facing
    if not str(v).startswith("roof-") or laid_in(v) not in facing.kinds():
        raise No("is no roof of the library: " + ", ".join(k for k in facing.kinds() if k.startswith("roof-")))
    return v


def outline(v) -> list:
    """Metres east and south of a touch's own spot, corner by corner."""
    import shapely
    if not isinstance(v, list) or not 3 <= len(v) <= 80:
        raise No("is a list of 3 to 80 corners, [metres east, metres south] of the spot")
    around = shapely.Polygon([several(number(-300, 300), number(-300, 300))(q) for q in v])
    if not around.is_valid:
        raise No("has to be an outline that doesn't cross itself")
    if around.area < .05:
        raise No("goes round nothing: its corners are metres from the spot, not latitude and longitude")
    return v


def posts(v) -> list:
    """Where things of one kind stand, in metres east and south of their spot."""
    if not isinstance(v, list) or not 1 <= len(v) <= 120:
        raise No("is a list of 1 to 120 places, [metres east, metres south] of the spot")
    for q in v:
        several(number(-300, 300), number(-300, 300))(q)
    return v


def initials(v) -> str:
    if not isinstance(v, str) or not re.fullmatch(r"[A-Z]{1,2}", v):
        raise No("is one or two capitals, as they are wrought into the arm of a lamp")
    return v


@lru_cache(1)
def grammar() -> dict[str, tuple[dict, dict]]:
    """For each kind of touch: the words it must have, and those it may have."""
    from . import facades, houses, touches
    metres = lambda a, b: number(a, b)

    def parts(v):
        from . import things
        return things.check(v)
    def sided(check):
        def look(v):
            for k in v.values() if isinstance(v, dict) and v and set(v) <= set(touches.SIDES) else [v]:
                check(k)
            return v
        return look
    entrance = lambda v: sided(number(0, 60, True))(v) if isinstance(v, dict) else among(*touches.SIDES)(v)
    house = {"family": among(*facades.FAMILIES), "height": metres(2, 450), "floor": metres(2, 8), "ground": metres(2, 10), "bay": sided(metres(.8, 12)), "window": sided(several(metres(.2, 8), metres(.2, 8), metres(0, 4))),
             "heads": among("flat", "curved", "round"), "panes": several(number(1, 8, True), number(1, 8, True)), "hoods": among("plain", "frame", "lintel", "hood", "peak", "bow"), "wall": colour, "trim": colour, "sash": colour, "door": colour,
             "reveal": metres(.02, .6), "laid": laid_in, "roof": colour, "covered": covering, "cornice": several(metres(0, 2.5), metres(0, 4)), "top": colour, "brackets": yes, "pediment": among("arch"), "gable": among("plain", "step", "neck", "bell", "spout"), "piers": several(metres(.02, 3), metres(0, 2), number(1, 8, True)), "slabs": metres(0, 2), "whole": yes, "blind": number(0, 12, True), "blinds": number(0, 1), "stripes": yes, "belts": yes, "courses": lambda v: [number(2, 60, True)(k) for k in v] if isinstance(v, list) and 0 < len(v) < 5 else number(2, 60, True)(None), "battlements": yes, "frieze": metres(0, 4),
             "arched": number(0, 40, True), "band": number(0, 1), "stairhead": yes, "escape": sided(among(True, False, "black", "rust", "trim")), "landing": sided(number(0, 60, True)), "entrance": entrance, "shop": yes, "stoop": yes, "units": number(0, 1), "gone": yes, "belfry": yes, "shape": among(*houses.SHAPES), "as": among(*houses.AS)}
    return {
        "fact": ({"fact": among(*facts()), "value": lambda v: v}, {}),
        "road": ({"road": lambda v: spot(v) if re.match(r"-?\d", str(v)) and "," in str(v) else text(v, 80)}, {"surface": among(*touches.ROAD), "width": metres(1, 60), "lanes": number(1, 10, True), "parking": sided(among(*touches.PARKING)), "block": yes, "within": metres(5, 500), "wires": yes, "colour": colour}),
        "house": ({"house": spot}, house),
        "patch": ({"patch": spot, "line": outline, "laid": among(*touches.GROUND)}, {"colour": colour, "along": number(-180, 360)}),
        "lamps": ({"lamps": spot, "line": posts, "sort": among(*touches.LAMPS)}, {"colour": colour, "letters": initials}),
        "plant": ({"plant": species, "at": spot}, {"height": metres(.05, 95), "crown": metres(.5, 40)}),
        "grove": ({"grove": grown, "at": spot}, {"line": outline, "within": metres(2, 80), "count": number(1, 200, True), "height": several(metres(.5, 95), metres(.5, 95)), "keep": yes}),
        "clear": ({"clear": among(*touches.CLEAR), "at": spot}, {"within": metres(1, 40)}),
        "thing": ({"thing": lambda v: text(v, 60, 2), "at": spot, "parts": parts}, {"turn": number(-360, 360), "instead": lambda v: v if v == "part" else yes(v)}),
        "story": ({"story": lambda v: text(v, touches.STORY, 12), "at": spot}, {"title": lambda v: text(v, 60, 2)}),
        # a crowd belongs to the day it came together, and is there when a world shows that day
        "gathering": ({"gathering": lambda v: text(v, 70), "at": spot, "on": day, "from": clock, "to": clock, "people": number(20, 500_000, True)}, {"toward": spot, "seated": number(0, 1), "front": among("smart", "formal", "vestment", "vestment smart", "vestment formal")}),
    }


def _says(rule) -> str:
    """What a word may be, in the words with which its own check turns something else away."""
    def asked(v):
        try:
            rule(v)
        except No as e:
            return str(e)
        except (TypeError, ValueError, AttributeError, KeyError, IndexError):
            pass
        return ""
    say = asked(object())
    if say.endswith("number"):
        return re.sub(r"^has to lie", "whole," if "whole" in say else "", asked(10 ** 9)).strip() or "a number"
    if m := re.fullmatch(r"is a list of (\d+)", say):
        return f"[{m[1]} numbers] {re.sub('^has to lie ', 'the first ', asked([10 ** 9] * int(m[1])))}"
    if say.startswith("is one of: True, False"):
        return re.sub("^True, False", "true or false", say[11:])
    return re.sub(r"^(is one of: |is |has to be )", "", say)


def _short(names: list[str]) -> str:
    """house.wall, flats.wall as house|flats.wall"""
    rows: dict = {}
    for n in [q for q in names if "." in q]:
        first, _, last = n.rpartition(".")
        rows.setdefault(last, []).append(first)
    out: dict = {}
    for last, first in rows.items():
        out.setdefault(tuple(first), []).append(last)
    return ", ".join([*(f"{'|'.join(k)}.{'|'.join(v)}" for k, v in out.items()), *(q for q in names if "." not in q)])


def words(of: str) -> str:
    """Every word that a kind of touch, or a part of a thing, may have, and what each may be: made from the rules themselves."""
    from . import things
    said = lambda must, may, skip=(): [f"  {k}{'' if k in must else ' (if you like)'}: {_says(v)}" for k, v in {**must, **may}.items() if k not in skip]
    if of == "fact":
        rows: dict = {}
        for name, rule in facts().items():
            rows.setdefault(_says(rule), []).append(name)
        return "\n".join(["one word, or a mix with shares such as {\"white\": 0.6, \"blue\": 0.4}", *(f"{_short(v)}: {re.sub('^one of these.*?, or a mix of them with their shares: ', 'colours such as #c9d2cf, or ' if 'or a colour' in k else '', k)}" for k, v in rows.items())])
    if of == "thing":
        return things.__doc__
    if of == "house":  # each with what it means beside what it may be
        from . import facing, houses
        must, may = grammar()[of]
        what = {**{k: _says(v) for k, v in {**must, **may}.items()}, "house": "from `place plan`", "laid": ", ".join(k for k in facing.kinds() if not k.startswith("roof-"))}
        return "\n".join(["house (or houses, a list of spots, for many that are alike)", *(f"  {k}: {houses.WORDS.get(k, '')}{'; ' if k in houses.WORDS else ''}{v}" for k, v in what.items())])
    if of in grammar():
        return "\n".join([of, *said(*grammar()[of])])
    anywhere, parts = things.words()
    if of not in parts:
        raise No(f"is one of: {', '.join([*grammar(), *parts])}")
    told = re.search(rf"^    {of} .*?(?=^    [a-z]+ |^$)", things.__doc__, re.M | re.S)
    return "\n".join([re.sub(r"\s+", " ", told[0]).strip() if told else of, *said(*parts[of]), "  and as for any part: of, colour, stones, turn, times"])


def kind(t: dict) -> str | None:
    some = [k for k in grammar() if k in t]
    return some[0] if len(some) == 1 else None


def touch(t) -> dict:
    """One touch, if every word of it is known and means something."""
    if not isinstance(t, dict):
        raise No("has to be an object")
    k = kind(t)
    if k is None:
        raise No("has to have exactly one of: " + ", ".join(grammar()))
    must, may = grammar()[k]
    if lost := [q for q in must if q not in t]:
        raise No(f"a {k} needs {', '.join(lost)}")
    if any(q not in must and q not in may and q != "why" for q in t):
        raise No(f"a {k} may have only: " + ", ".join([*must, *may, "why"]))
    if k in ("road", "house") and not any(q in may and q not in ("block", "within") for q in t):
        raise No(f"says nothing of the {k}")
    for q in sorted(t, key=lambda q: list(must).index(q) if q in must else len(must)):  # what it is about comes before what it says of it
        v = t[q]
        try:
            facts()[t["fact"]](v) if k == "fact" and q == "value" else text(v, 240) if q == "why" else (must | may)[q](v)
        except No as e:
            raise No(f"{q} {e}") from None
    if "why" not in t:
        raise No("needs a why: what was seen, and where")
    if SHUT.search(t["why"]):
        raise No("why: Google, Bing and Apple pictures may be looked at, but not copied from. Use an openly licensed photo or a source of your own")
    return t


# ------------------------------------------------------------------------------------------------ a whole file

def cell(lat: float, lon: float) -> str:
    """The folder of the whole degree a place lies in, by its south-west corner: n35w006."""
    a, b = math.floor(lat), math.floor(lon)
    return f"{'s' if a < 0 else 'n'}{abs(a):02d}{'w' if b < 0 else 'e'}{abs(b):03d}"


def apart(a, b) -> float:
    """Metres between two places."""
    (la, lo), (lb, lp) = where(a), where(b)
    return math.hypot((lb - la) * 111_195, ((lp - lo + 180) % 360 - 180) * 111_195 * math.cos(math.radians((la + lb) / 2)))


def spots(t: dict) -> list[str]:
    """Where on the map a touch points to."""
    k = kind(t)
    own = [t[k]] if k in ("house", "patch", "lamps") or k == "road" and re.match(r"-?\d", t[k]) and "," in t[k] else []
    return own + [t[q] for q in ("at", "toward") if q in t]


def _once(pairs):
    out = {}
    for k, v in pairs:
        if k in out:
            raise ValueError("the same word twice in one object")
        out[k] = v
    return out


def _not(_):
    raise ValueError("NaN and Infinity are not numbers here")


def read(raw: bytes, path: str | None = None, spare: list[str] | None = None) -> dict:
    """A place out of a file that anybody may have written. Raises Refused with everything that is wrong with it. `spare`: a list that is told of every
    touch that is wrong, while the place is given back without them: for what is built, never for what is let in."""
    if len(raw) > BYTES:
        raise Refused([f"the file is larger than {BYTES // 1000} kB"])
    if raw[:400].count(b"[") + raw[:400].count(b"{") > 100:
        raise Refused(["nested too deep"])
    try:
        q = json.loads(raw.decode("utf-8"), object_pairs_hook=_once, parse_constant=_not)
    except (UnicodeDecodeError, RecursionError, ValueError) as e:
        raise Refused([f"not readable as JSON ({type(e).__name__}" + (f", line {e.lineno})" if isinstance(e, json.JSONDecodeError) else ")")]) from None
    if not isinstance(q, dict):
        raise Refused(["the file has to hold one object"])
    wrong = []

    def hold(name, f, must=True):
        if name not in q:
            if must:
                wrong.append(f"{name} is missing")
            return None
        try:
            return f(q[name])
        except (No, TypeError, ValueError, KeyError, ArithmeticError, AttributeError) as e:
            wrong.append(f"{name} {e if isinstance(e, No) else 'is not as it should be'}")

    pair = lambda v: [number(-85, 85)(several(number(-85, 85), number(-180, 180))(v)[0]), v[1]]
    if any(k not in ("photocopy", "name", "at", "within", "by", "terms", "view", "world", "sources", "touches") for k in q):
        wrong.append("there are words at the top of the file that mean nothing here")
    hold("photocopy", among_numbers(FORMAT)), hold("name", lambda v: text(v, 60, 2)), hold("terms", among(TERMS))
    at, reach = hold("at", pair), hold("within", number(30, FAR))

    def hands(v):
        if not isinstance(v, list) or not 1 <= len(v) <= HANDS or len({str(k).lower() for k in v}) != len(v) or not all(isinstance(k, str) and LOGIN.fullmatch(k) for k in v):
            raise No(f"is a list of the GitHub names of those who made it, each once, {HANDS} at most")
    hold("by", hands)

    def view(v):
        if not isinstance(v, dict) or any(k not in ("at", "bearing", "tilt", "up", "when", "clear", "lens") for k in v):
            raise No("may have: at, bearing, tilt, up, when, clear, lens")
        for k, f in (("at", pair), ("bearing", number(0, 360)), ("tilt", number(-60, 45)), ("up", number(0, 150)), ("clear", number(0, 60)), ("lens", number(15, 75)), ("when", moment)):
            if k in v:
                try:
                    f(v[k])
                except No as e:
                    raise No(f"{k}{', how many degrees the picture is high from its lower edge to its upper one,' if k == 'lens' else ''} {e}") from None
        if at and reach and "at" in v and apart(at, v["at"]) > reach:
            raise No("stands outside the place")
    hold("view", view, must=False), hold("world", yes, must=False)

    def sources(v):
        if not isinstance(v, list) or len(v) > SOURCES:
            raise No(f"is a list of {SOURCES} at most")
        for i, s in enumerate(v):
            if not isinstance(s, dict) or "url" not in s or any(k not in ("url", "for") for k in s):
                raise No(f"{i + 1} has a url, and may have a for")
            m = re.fullmatch(r"https://([a-z0-9.-]+)/[A-Za-z0-9%/_.,:;()~+=&?!*'-]{1,300}", s["url"]) if isinstance(s["url"], str) else None
            if not m or "//" in s["url"][8:] or m[1].startswith("web.archive") or not any(m[1] == h or m[1].endswith("." + h) for h in HOSTS):
                raise No(f"{i + 1} has to lead to one of {', '.join(HOSTS)}; any other source can be told in words, under why")
            if "for" in s:
                text(s["for"], 120)
    hold("sources", sources, must=False)

    T = q.get("touches")
    if not isinstance(T, list) or not 1 <= len(T) <= TOUCHES:
        wrong.append(f"touches is a list of 1 to {TOUCHES}")
        T = []
    from .things import KEPT
    good, bad, heavy, most = [], 0, 0, HEAVY * KEPT.get()
    for i, t in enumerate(T):
        if spare is None and (bad >= 12 or heavy > most):  # whoever sends such a thing gets no more of our time than this
            break
        try:
            touch(t)
            if "parts" in t:
                from . import things
                much = things.measured(t["parts"])[0] if most < math.inf else 0
                heavy += much
                if heavy > most:
                    heavy -= much if spare is not None else 0  # (a smaller one after it may still have room)
                    raise No(f"with it, the things of this place come to more than {HEAVY:,} triangles")
                called = set(re.findall(r"[A-Z0-9]+", str(q.get("name", "")).upper()))
                if other := [v for part in t["parts"] if part["is"] == "letters" for v in re.findall(r"[A-Z0-9]+", part["says"]) if v not in called]:
                    raise No(f"writes {other[0]!r}, and a sign may say only words of the place's name")
            if at and reach and any(apart(at, s) > reach for s in spots(t)):
                raise No("points to a spot outside the place")
            if (o := next((o for o in good if same(t, o) and not (kind(t) == "house" and apart(spots(t)[0], spots(o)[0]) > 2)), None)) is not None:  # (two narrow houses stand nearer to each other than two people point at one)
                raise No(f"speaks of the same thing as one before it: {str(t[kind(t)])[:40]!r} and {str(o[kind(o)])[:40]!r} are less than {2 if kind(t) == 'house' else NEAR.get(kind(t), 0)} m apart, or say the same fact")
            good.append(t)
        except (No, TypeError, ValueError, KeyError, ArithmeticError, AttributeError) as e:
            bad += 1
            (wrong if spare is None else spare).append(f"touch {i + 1}: {e if isinstance(e, No) else 'is not as it should be'}")
    if path is not None:
        m = PATH.fullmatch(path)
        if not m or not SLUG.fullmatch(m[2]):
            wrong.append("the file belongs in earth/CELL/NAME/place.json, NAME in small letters, numbers and single dashes")
        elif at and m[1] != cell(*at):
            wrong.append(f"by its place it belongs in earth/{cell(*at)}/")
    if spare and not good:
        wrong += spare
    if wrong:
        raise Refused(wrong[:40])
    return dict(q, touches=good) if spare else q


def among_numbers(*few):
    def f(v):
        if isinstance(v, bool) or v not in few:
            raise No("has to be " + " or ".join(map(str, few)))
        return v
    return f


ORDER = ("fact", "road", "patch", "house", "lamps", "grove", "plant", "clear", "thing", "gathering", "story")


def write(q: dict) -> str:
    """The file as it is kept: the same words always in the same order, a touch a line, so that two people's lines seldom meet."""
    out = _said(q, None)
    return out if len(out.encode()) <= BYTES else _said(q, (",", ":"))  # a file that may just go in must not come back too large


def _said(q: dict, apart: tuple | None) -> str:
    say = lambda v: json.dumps(v, ensure_ascii=False, separators=apart)

    def line(t):  # a part of a thing a line as well
        if "parts" not in t:
            return say(t)
        return say({k: v for k, v in t.items() if k != "parts"})[:-1] + ', "parts": [\n' + ",\n".join(f"      {say(p)}" for p in t["parts"]) + "\n    ]}"
    T = sorted(q["touches"], key=lambda t: (ORDER.index(kind(t)), str(t[kind(t)]), str(t.get("at"))))
    L = [f"  {say(k)}: {say(q[k])}" for k in ("photocopy", "name", "at", "within", "by", "terms", "view", "world") if k in q]
    if q.get("sources"):
        L.append('  "sources": [\n' + ",\n".join(f"    {say(s)}" for s in q["sources"]) + "\n  ]")
    L.append('  "touches": [\n' + ",\n".join(f"    {line(t)}" for t in T) + "\n  ]")
    return "{\n" + ",\n".join(L) + "\n}\n"


# ------------------------------------------------------------------------------------------------ two people, one place

NEAR = {"house": 6, "road": 10, "patch": 2, "lamps": 2, "grove": 8, "plant": 2, "clear": 3, "thing": 12, "gathering": 40, "story": 5}  # metres within which two touches mean the same thing


def same(a: dict, b: dict) -> bool:
    """Whether two touches speak of the same thing, whatever they say of it."""
    k = kind(a)
    if k != kind(b):
        return False
    if k == "fact":
        return a["fact"] == b["fact"]
    p, q = spots(a)[:1], spots(b)[:1]
    if k == "road" and not (p and q):
        return not p and not q and a["road"].casefold() == b["road"].casefold()
    if k == "gathering" and a["on"] != b["on"]:
        return False
    if k == "thing" and (one := a[k].casefold()) != (two := b[k].casefold()) and one.split(",")[0] == two.split(",")[0]:
        return False  # "City Hall" and "City Hall, dome": pieces of one that is too large to be told at once
    if k == "plant" and min(float(a.get("height") or 0), float(b.get("height") or 0)) > 2:
        return apart(p[0], q[0]) < 1  # two old trees may stand with their trunks a stride apart
    return apart(p[0], q[0]) < NEAR[k]


def join(base: dict | None, ours: dict | None, theirs: dict) -> tuple[dict, list[dict]]:
    """What `theirs` changed since `base`, laid over `ours`: two who worked on one place at a time. Also the touches on which both have
    changed their minds, each its own way: there the new one stands, for the judge to hold against the one there was."""
    if ours is None:
        return theirs, []
    was = base["touches"] if base else []
    out, met = list(ours["touches"]), []
    find = lambda T, t: next((i for i, o in enumerate(T) if same(o, t)), None)
    for t in theirs["touches"]:
        if t in was:
            continue
        i = find(out, t)
        if i is None:
            if find(was, t) is not None:  # somebody has taken it out meanwhile
                met.append(t)
            out.append(t)
        elif out[i] != t:
            if out[i] not in was:
                met.append(t)
            out[i] = t
    for t in was:
        if find(theirs["touches"], t) is None and t in out:
            out.remove(t)
    q = dict(ours, touches=out)
    for k in ("name", "within", "view", "world"):
        if k in theirs and theirs[k] != (base or {}).get(k):
            q[k] = theirs[k]
    low = {h.lower() for h in ours["by"]}
    q["by"] = ours["by"] + [h for h in theirs["by"] if h.lower() not in low]
    have = {s["url"] for s in ours.get("sources") or []}
    if some := (ours.get("sources") or []) + [s for s in theirs.get("sources") or [] if s["url"] not in have]:
        q["sources"] = some
    return q, met


# ------------------------------------------------------------------------------------------------ laid over a world

def _round(lat: float, lon: float, reach: float) -> set[str]:
    a, b = reach / 111_195, reach / 111_195 / max(math.cos(math.radians(lat)), .05)
    return {cell(min(max(la, -89.9), 89.9), (lo + 180) % 360 - 180) for la in (lat - a, lat, lat + a) for lo in (lon - b, lon, lon + b)}


def kept(raw: bytes, path: str | None = None, spare: list[str] | None = None) -> dict:
    """A place that was let in once. Columns are drawn finer from time to time, and it must not drop out of the world for that."""
    from .things import KEPT
    was = KEPT.set(1.4)
    try:
        return read(raw, path, spare)
    finally:
        KEPT.reset(was)


def listed(raw: bytes, path: str | None = None) -> dict:
    """A place that was let in once, for a list of them all: every word is read, but its things are not put together to weigh them, which takes a third of a
    second each and minutes for the whole Earth. Whatever draws a place reads it with `kept`, what somebody sends goes through `better`."""
    from .things import KEPT
    was = KEPT.set(math.inf)
    try:
        return read(raw, path)
    finally:
        KEPT.reset(was)


def better(raw: bytes, path: str | None = None, now=None) -> dict:
    """What somebody sends in, by the limits of today. If the place as merged (`now`, or a call that fetches it) is itself over them by now, whoever
    improves it has the room it takes up, and no more."""
    try:
        return read(raw, path)
    except Refused as e:
        if not any("triangles" in w for w in e.wrong):
            raise
        said = e
    from .things import measured
    much = lambda q: sum(measured(t["parts"])[0] for t in q["touches"] if "parts" in t)
    try:
        if (now := now() if callable(now) else now) is None:
            raise said
        read(now, path)
    except Refused as e:
        if e is said:
            raise
    else:
        raise said  # there is nothing old to make room for
    try:
        if much(q := kept(raw, path)) <= much(kept(now, path)):
            return q
    except Refused:
        pass
    raise said


def _whereabouts(raw: bytes) -> tuple[float, float] | None:
    """Where a place says it is, before anything else of it is read."""
    m = re.search(rb'"at"\s*:\s*\[\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\]', raw[:100_000])
    return (float(m[1]), float(m[2])) if m else None


def near(lat: float, lon: float, reach: float = 0, home: Path | None = None) -> list[dict]:
    """The improved places that speak for a spot, or for anything within `reach` metres of it; the nearest last. Each knows its `id`, and under `lost` what is
    wrong with those of its touches that had to be left out."""
    out = []
    for c in _round(lat, lon, reach + FAR):
        for p in sorted((home or HOME).glob(f"{c}/*/place.json")):
            try:
                if (at := _whereabouts(raw := p.read_bytes())) and apart(at, (lat, lon)) > reach + FAR:
                    continue  # (to read a place through takes its time, and a large town has dozens)
                lost: list[str] = []
                q = kept(raw.replace(b'"by": []', b'"by": ["somebody"]', 1), spare=lost)  # one that is being written here and names nobody yet
            except (Refused, OSError) as e:  # merged by an older or a newer Photocopy than this
                print(f"  left out, for this Photocopy cannot read it: {c}/{p.parent.name} ({e})"[:400], file=sys.stderr)
                continue
            d = apart(q["at"], (lat, lon))
            if d < reach + q["within"]:
                out.append((d, dict(q, id=f"{c}/{p.parent.name}", **({"lost": lost} if lost else {}))))
    return [q for _, q in sorted(out, key=lambda v: -v[0])]


def _seen_from(q: dict) -> dict[str, float]:
    """How far off the things of a place are still seen for what they are, by the spot they stand on: a tower to ninety times its height."""
    from .things import measured
    tops: dict[str, float] = {}
    for t in q["touches"]:
        if "parts" in t and (b := measured(t["parts"])[1]):
            tops[t["at"]] = max(tops.get(t["at"], 0), b[4])
    return {k: min(90 * v, HORIZON) for k, v in tops.items() if v >= TALL}


def laid(lat: float, lon: float, when: datetime | None = None, reach: float = 4096, home: Path | None = None) -> tuple[list[dict], list[dict]]:
    """Every touch the shared world has for a place built here, those that go before the others last; and the places they come from.
    A fact holds for the whole of a world, so it is taken only from a place that the world's middle lies in. A great tower is laid over
    every world that sees it (it says `_afar` there), for a town is known by it from many miles away."""
    out, used = [], []
    for q in near(lat, lon, max(reach, HORIZON), home):
        away = apart(q["at"], (lat, lon))
        inside, some = away < q["within"], []
        if away >= reach + q["within"]:  # nothing of it is near, but it may stand on the horizon
            seen = _seen_from(q) if away < HORIZON else {}
            some = [{**t, "_afar": True} for t in q["touches"] if "thing" in t and seen.get(t["at"], 0) > away]
            if some:
                out += some
                used.append(q)
            continue
        tall = _seen_from(q) if away + q["within"] > reach else {}
        for t in q["touches"]:
            k = kind(t)
            if k == "fact" and not inside or k == "gathering" and (when is None or t["on"] != f"{when:%Y-%m-%d}"):
                continue
            if "thing" in t and tall.get(t["at"], 0) > apart(t["at"], (lat, lon)) > reach:
                some.append({**t, "_afar": True})
                continue
            if any(apart(s, (lat, lon)) > reach for s in spots(t)) or k == "road" and not spots(t) and apart(q["at"], (lat, lon)) > reach:
                continue
            some.append(t)
        if some:
            out += some
            used.append(q)
    return out, used


def _told(q: dict) -> list[dict]:
    """A place's stories, so that a rough draft made in a browser can tell them too."""
    out = []
    for t in q["touches"]:
        if "story" in t:
            lat, lon = map(float, t["at"].split(","))
            out.append({"title": t.get("title", ""), "text": t["story"], "at": [lat, lon]})
    return out


def index(home: Path | None = None) -> list[dict]:
    """The list of places for a map of them all, kept as earth/index.json."""
    out = []
    for p in sorted((home or HOME).glob("*/*/place.json")):
        try:
            q = listed(p.read_bytes(), f"earth/{p.parent.parent.name}/{p.parent.name}/place.json")
        except Refused:
            continue
        out.append(dict(id=f"{p.parent.parent.name}/{p.parent.name}", name=q["name"], at=q["at"], within=q["within"], by=q["by"], touches=len(q["touches"]), things=[t["thing"] for t in q["touches"] if "thing" in t],
                         **{k: q[k] for k in ("view", "world") if k in q}, **({"stories": told} if (told := _told(q)) else {})))
    return out


def keep_index(home: Path | None = None) -> int:
    home = home or HOME
    out = index(home)
    home.mkdir(exist_ok=True)
    (home / "index.json").write_text("[" + ",".join("\n" + json.dumps(q, ensure_ascii=False) for q in out) + "\n]\n", encoding="utf-8")
    return len(out)
