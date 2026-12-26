"""What the program has never heard of, told in parts: a tower, a gate, a fountain, a petrol station, as plain words in a touch.

    {"thing": "Coit Tower", "at": "37.80240,-122.40582", "turn": 12, "instead": true, "why": "...", "parts": [
      {"is": "round", "of": "concrete", "colour": "#d8d2c4", "line": [[8.6, 0], [8.2, 50]], "lobes": 24, "deep": 0.05},
      {"is": "wall", "of": "concrete", "colour": "#d8d2c4", "from": [-7, -8], "to": [7, -8], "foot": 50, "tall": 7, "thick": 0.8,
       "holes": {"wide": 1.6, "tall": 4.5, "foot": 1, "every": 2.4, "head": "round"}},
      {"is": "bar", "of": "metal", "colour": "#444444", "from": [0, 64, 0], "to": [0, 70, 0], "wide": 0.12}]}

A thing has its own axes: metres to the right (x), up from the ground at `at` (y) and towards whoever looks at its front (z). With `turn`
0 its front faces south; `turn` goes clockwise. "instead" takes away what the map has standing there ("part": only what lies under the thing). The parts (PARTS has every word):

    wing    a whole building or a wing of one: `size` [across, deep], the middle of its foot on `at`, `floors` of `floor` metres each (the lowest `ground`), walls
            `of` and in `colour`, rows of `windows` {wide, tall, every, foot, head, rise, panes, bars, frame} on every floor and side (or only on `sides`: front,
            right, back, left), `roof` {tall, hip, eave, of, colour}, or flat with a `parapet`; `cornice` [proud, tall] in the colour `trim`. `foot` metres
            of its walls go into the ground, for a slope. Say this first, and add only what makes the building itself: it is a dozen parts in one
    block   a box: `size` [across, up, deep], standing with the middle of its foot on `at` [x, y, z]; `top` 0.6 draws it in towards the top
    prism   any outline `line` [[x, z], ...] raised from `foot` by `tall`; `top` as for a block; "walked": true if visitors go about on top of it,
            as on the platform of a tomb (lay a patch of stone there too, so that they know it for pavement)
    round   a turned thing: `line` [[radius, height], ...] from the bottom up, round `at` [x, z]; `sweep` for a part of the round, `lobes` and `deep` for flutes
    dome    `wide` across and `tall`, on `at` [x, y, z]; "shape": round, pointed or onion
    column  `wide` at the foot, `tall`, with a base and a capital: "order" doric, ionic or corinthian
    roof    over `size` [across, deep] at `at`, `tall` to the ridge, which runs across; `hip` 0 (gables) to 1 (a pyramid or a full hip), `eave` how far it hangs over;
            `sag` 0 to 1 hollows its slopes and `lift` turns its corners up by so many metres, as on a temple or a Chinese gate
    loft    a skin drawn over `rings` [[height, across, deep, x, z], ...] from the bottom up, each round, square or a `plan` [[x, z], ...] of its own from -1 to 1: a
            tower that narrows, leans or twists (a sixth number turns a ring), an egg, a sail
    skin    a smooth sheet through a `grid` of points, rows of [[x, y, z], ...], bent on between them (`smooth` 1 to 8 steps from point to point): a bean, a shell, a steel ribbon.
            `closed` true joins each row's end to its beginning, and a row whose points are all one is a tip; else `thick` is how thick the sheet is, to both sides of the points
    seats   rows of seats rising from an `inner` [across, deep] to an `outer` one, `foot`, `tall`, `rows`; `corner` 1 an oval to 0 a box, `start` and `sweep` for a part of it
    wall    `from` [x, z] `to` [x, z], `foot`, `tall`, `thick`, and a row of `holes`: `wide`, `tall`, `foot`, `every`, "head" flat, round or pointed. Of a
            hole: `rise` how steep its head is, in half widths (1 a half circle, 1.45 a pointed one, .6 a low Tudor arch); `panes` [across, up] glazes
            it, with bars `bar` wide of the wall's own stone or in the colour `bars`; `set` how far behind the outer face the glass lies; `ring`
            [wide, proud] a moulding round its head, down to where the arch springs, and with "sides": true to its foot. `bend` curves a wall round a middle so many metres
            behind it (as long as `from` to `to`; a full ring of radius 5 is 31.4 long). `turn` turns it about its own middle: a wall goes from where to where it should
            Its mouldings and glass look away from the thing's own middle; `out` true: to the left of whoever goes `from` `to`, and it has no back
    clock   a dial `wide` across on `at` [x, y, z], facing front, in the colour `of` its plate; it tells the world's own hour, or "time" [hour, minute]
    figure  a carved statue `tall` from its feet up, on `at` [x, y, z], looking to the front; `who`: cross (a robed man with a cross), blessing (an arm raised, a book), scholar
            (a book), keys (two great keys), praying (a woman, hands folded), coat (a man of the last centuries), rider, dog, lion or merlion (Singapore's, half lion and half fish). Nobody's likeness; its plinth is a block
    jet     water thrown from `from` [x, y, z] to `to`, `tall` over the higher of the two at its top, `wide` at its foot
    flowers a bed planted full: the outline `line` [[x, z], ...] on `foot`, cushions `wide` across and `tall`, in the `colours` of its blossom, leaves in `colour`.
            `kind` says what stands there: mum (the florist's chrysanthemum, a close dome in one colour; if not told) or fountain grass (arching tufts under feathery plumes);
            "slope" [a, b] lets the soil rise by so many metres for each metre along x and z, as a bed on a hill does
    bar     one straight piece `from` [x, y, z] `to`, `wide` (and `deep`); "sort": box, laced, open, rolled, rope, cable, rod, plank; or rail, net, fence, a panel `wide` tall
    screen  a wall of light, `size` [across, up], the middle of its foot on `at`, that `shows` one of SHOWS after another: faces are portraits of nobody
            (our own modelled people), a new one every minute and a half. Its light lies just behind `at`
    flag    a flag on its pole, in the day's own wind: `whose` is a country's two letters ("us", "fr"), one of the United States' ("us-ca"), "eu" or "un", and only one that belongs where the place lies flies; the pole is `tall`
            long with its foot on `at`, the cloth `wide` (a quarter of the pole if not told), and `tilt` leans the pole forward by so many degrees, as from a wall
    car     a parked car, the middle of its wheels on `at`, its nose to the front; `turn` turns it. With `times` a floor of them, or with `rows` every floor
            of an open garage. Which cars they are the country's own streets say, so it has no `of` and no `colour`; one bay in nine stays empty
    bulbs   a string of round lamps along `line` ([x, y, z] from end to end), one every `apart` metres and each `wide` across, as round a theatre's sign
            or a carousel. They burn by day too; `colour` is that of their light (warm white if not told)
    saying  words brushed on a board, `tall` each, the middle of their foot on `at`; `says` is one of SAYINGS, read from right to left

`turn` turns a part about its own spot. `times` repeats one: {"n": 12, "step": [2.4, 0, 0]} in a row, or {"n": 28, "round": [0, 0], "through": 180} about a
point; "rows": [4, 3.2] besides sets that row four times, 3.2 m higher each time. A part `of` storeys may say how its windows are laid out: "front": {"bay": 1.5, "pier": 0.5, "storey": 3.9, "band": 1.1, "foot": 9, "deep": 0.4, "sunk": 0.7,
"bars": 2, "glass": "#5b5046", "bands": "#3a3632"}, metres all but `sunk`: from pier to pier and how wide one is, from floor to floor and how much of that is wall,
how high up the rows begin (below is a lobby, all glass), how far back the glass stands and what share of that the bands do, sheets of glass between two piers, and
the colours of the glass and of the bands. Stone towers of the twenties have piers and sunk bands; `pier` 0 gives ribbon windows, `band` 0 glass from top to bottom.
`of` is one of STUFF, `colour` its colour in plain daylight, `stones` how large its blocks are (5.1: it is all one stone).

    letters the name on a sign: `says` in capitals, `tall`, `at` [x, y, z] the middle of its foot, `wide` and `deep` a stroke; "down": true writes it downward.
            It may say only words of the place's own name; whatever else a sign says is left out.
    statue  a robed figure `tall` high on a low block, the middle of its foot on `at` [x, y, z], one of the library's: `which`;
            or "shows": "lion", "dog" or "rider", on a plinth of its own. It looks to the front, `turn` turns it
    ground  makes no stone but shapes the land: inside the outline `line` it lies `foot` above the ground at `at`, by `soft` metres of slope at its edge.
            `only` "up" or "down" leaves alone what is higher or lower already, `wild` makes its edge wander by so many metres, as natural rock does, `rough` raises
            ledges and hollows of so many metres on it, "within": true keeps it inside the first `ground` of the same thing. For a terrace,
            a court cut into a hill, a gorge the survey was too coarse to see. Cliffs, roads and water follow the shaped ground

    teocalli  a stepped temple pyramid of Mexico or Guatemala: `size` [across, deep] at its foot, `tall` to the platform, `top` [across, deep] of that, so many `tiers`, each with
            `panels` sunk in its longest face; `stairs` {"sides": ["front", ...], "wide", "rail", "out", "heads"}; `ruined` {"back": .8} for a side nobody rebuilt;
            `steps` "framed" for Teotihuacan's: on each terrace a low slope and over it an upright panel in a frame of slabs: teocalli.py
    theatre   a Greek or Roman one: `inner` radius of its floor, `rows` of seats of `rise` and `deep`, `sweep` in degrees, `wedges` [below, above] the `walk`th row, `wall` round the back, `ruined`: theatre.py
    mandala, candi   Java's old temples, which stand by themselves on the map's outlines: Borobudur's kind, `rings` [[half how wide, foot, top], ...], and Prambanan's, `size` [across, deep], `tall`, `stairs` its sides with steps: chandi.py
    altar, roundhall   the round marble terraces and round halls of Beijing, with their stairs, balustrades and glazed roofs one over another: heaven.py
    lean    makes no stone but leans every part told before it `by` so many degrees over the foot of the thing, to the front, or with `way` so many degrees clockwise from there: Pisa's
            and Bologna's towers
    stones  the standing stones that the map has there, one by one: `heights` [[x, z, tall], ...] says of the one at that spot how high it is, or
            [x, z, tall, uprights, thick] of so many that carry lintels so thick, their tops at `tall`. It makes no stone the map does not have: standing.py

Whole kinds of building that stand in many places have words of their own:

    amphitheatre   a Roman one, whole or in ruins, from its two ovals and its number of bays: arena.py
    iwan, chattri, cupola    the great niche, the domed kiosk and the swelling dome of Mughal India and Persia: mughal.py
    podium, gallery, prasat, stair, naga    platform, vaulted gallery, lotus tower, steep stair and snake railing of the Khmer: khmer.py
    slot    the two walls of a cleft that water has smoothed, along the way `line` [[x, z], ...] through it, `wide` at its floor (one number, or one for each point) and `tall`:
            slot.py. `waves` how deep its hollows are (1), `lean` how far it closes towards the sky, `side` left or right for one wall alone; cut the land wider with `ground`
    pyramid  of cut stone in level courses as it stands today: `size` [across, deep] at its foot, `tall` as it was built, `now` how high it still is, `course` [the lowest's height,
            the others']. `casing` where its smooth outside still holds: [{"from": metres up, "to": metres up, "colour": .., "proud": how far before the steps, "torn": how ragged}].
            `gash` a hole in one side, `rubble` 0 to 1 the bank of fallen blocks round its foot, `rough` 1, `steps` 6 for one built in stages. pyramid.py
    sphinx   a lion with a king's head, lying down, `tall` to the crown and 3.9 times as long, looking to the front; `worn` 1 as the wind has left Giza's (0 for one of an avenue),
            `head` and `clad` the colours of its head and of the small stones round its lower half. sphinx.py
    mastaba  a tomb of the Nile: a bench of rough stone `size` [across, deep] and `tall`, its sides leaning in, its top worn. The map's own in Egypt become these by themselves. necropolis.py
    peristyle  a Greek temple of the Doric order, standing or in ruins: `size` [across, deep] of its floor, `columns` [in front, along a side], how `wide` one is at its foot and how `tall`
            with its capital; `steps` [how many, height, depth]. What stands is told for front, right, back and left, from left to right: "stands": {"left": "WWW6300WW"} (W whole, 6 six tenths,
            0 gone), "load": {"left": "33210003"} what lies over each gap (1 the beam, 2 and the frieze, 3 and the cornice), "gable": {"front": [0.2, 0.1]} how much of it holds from
            either end. `worn` 1, `new` how many stones are new and white, `which` another throw of the dice. hellas.py
    colonnade  one row of such columns `from` [x, z] `to` [x, z] on `foot`, its front to the right of that way, with `stands` and `load`
    oldwall  a wall of long squared blocks `from` [x, z] `to` [x, z], `thick`, its top come down in steps: `tops` [height, ...] from end to end, `course` the height of a block
    caryatid  a long-robed woman of stone, `tall`, who carries a roof on her head, as on the Erechtheion's porch; `knee` left or right is the one she bends: hellas.py
    truss, girder, arch    the open ironwork of towers, masts, piers and station halls: shafts, flat webs and rings with fans in them: ironwork.py
    wheel   an observation wheel, whole, from its `radius` and its number of `capsules`: `tall` to its top, `rim` truss or pair, `legs` back or both, `stance`, `stays`, `cabin`: wheels.py

and stuffs: "marble" (slabs rubbed smooth, pale or red; `stones` a course's height, 2.5 more for joints laid in black), "inlay" (writing, vines or a
cresting let into it), "lattice" (a pierced marble screen) and "carved" (stone cut all over in low relief) "weathered" (cut stone black with lichen, as in wet heat),
"fieldstone" and "lavastone" (boulders of `stones` metres as the fields gave them, of limestone or of black, brown and red lava, set in pale mortar: pyramids of Mexico, the hearts of
ruined walls), "lit" (glass or paper with lamps behind it: its own colour by day, and it shines after sunset) and "soil" (dug earth or bark in a bed; its colour
is that of the earth). A `skin` or a `slot` of "cliff" is no built thing: it joins the cliffs there, and has their stone, blocks and beds (livingrock.py).
"""

from __future__ import annotations

import copy
import json
import math
from contextvars import ContextVar
from functools import lru_cache
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import shapely
from . import nd as ndimage

from . import arena
from . import floodlight, fountains
from . import hellas
from . import standing
from . import ironwork
from . import khmer
from . import pyramid
from . import slot
from . import sphinx
from . import chandi, heaven, teocalli, theatre
from . import kit as K
from . import livingrock
from . import mughal
from . import necropolis
from . import ornament as o
from . import paifang
from . import towers
from . import wheels
from .buildings import BLANK, TRIM, triangles

STUFF = {"rock": K.ROCK, "stone": K.STONE, "concrete": K.CONCRETE, "plate": K.PLATE, "slate": K.SLATE, "metal": K.METAL, "gold": K.GOLD, "glass": K.PANE, "wood": K.WOOD, "brick": K.BRICK, "rubble": K.RUBBLE, "fieldstone": K.RUBBLE, "lavastone": K.RUBBLE,
         "plaster": K.PLASTER, "tile": K.TILE, "glazing": K.GLAZING, "storeys": K.STOREYS, "precast": K.PRECAST, "mirror": K.MIRROR, "steel": K.STEEL, "marble": K.MARBLE, "inlay": K.INLAY, "lattice": K.JALI, "carved": K.CARVED, "weathered": K.LICHEN, "soil": K.SOIL, "lit": K.LIT, "cliff": K.ROCK}  # painted walls, rows of roof tiles, the glass skin of an office tower, a wall of it with rows of windows, smooth panels of concrete or sawn stone, steel polished or brushed (`stones` is how far one pane, tile or window is from the next)
SORTS = {"box": K.BOX, "laced": K.LACED, "open": K.OPEN, "rolled": K.ROLLED, "rope": K.ROPE, "cable": K.CABLE, "rod": K.ROD, "plank": K.PLANK, "rail": K.RAIL, "net": K.NET, "fence": K.FENCE}
STONES = {K.ROCK: .5, K.STONE: .6, K.RUBBLE: .35, K.GLAZING: 1.5, K.STOREYS: 3.0, K.TILE: .24, K.PRECAST: 2.4, K.MARBLE: .8, K.INLAY: 2.8, K.JALI: .2, K.CARVED: 1.0, K.LICHEN: .55}
FIELDS = {"fieldstone": -1.6e4, "lavastone": -1.61e4}  # what the page reads on boulders set in mortar (oldstone.ts): of which rock they are
UNRIVETED = (*STONES, K.CONCRETE, K.SLATE, K.WOOD, K.BRICK, K.PLASTER, K.SOIL, K.LIT)
DRESSED = {K.MARBLE, K.CARVED, K.LICHEN}  # looks that only a wall's faces wear, not a member's
PLANS = {"round": [(math.cos(a), math.sin(a)) for a in np.linspace(0, 2 * math.pi, 49)[:-1]], "square": [(-1, -1), (1, -1), (1, 1), (-1, 1)]}
MOST, TIMES, PIECES = 160, 200, 60_000  # parts to a thing, times a part may be repeated, triangles to a thing (a member counts for twelve)
BARE = ("ground", "car", "bulbs", "people", "stones", "lean")  # parts of no stuff, that make no stone
PARKED, STRUNG = 1400, 24_000  # cars and lamps on strings to a world, as told by its things
KEPT: ContextVar[float] = ContextVar("kept", default=1.0)  # how far over the limits a thing may go: 1.4 for what was let in once, for a column or a capital may have been drawn finer since; endless where it is only listed
SHOWS = {"faces": 6}  # what a screen may show: the shape of board in screens.ts that shows it
FLAGS = {p.stem for p in (Path(__file__).parent / "web" / "flags").glob("*.webp")} | {p.stem for p in (Path(__file__).parents[1] / "viewer" / "public" / "flags").glob("*.webp")}  # whose flags there are
SAYINGS = {"天下為公": paifang.WORDS}  # the few that gates all over the world bear; each character's strokes
FIGURES = {"cross": "0", "blessing": "1", "scholar": "2", "keys": "3", "praying": "4", "coat": "m", "rider": "r", "dog": "d", "lion": "l", "merlion": "e"}  # whom a figure may show: its name in library/make/carved.py
POTTED = {"mum": dict(form="mum", name="florist's chrysanthemum", latin="Chrysanthemum × morifolium", months=(8, 11), winter="gone", round=.7),
          "fountain grass": dict(form="fountain", name="fountain grass", latin="Cenchrus setaceus", months=(6, 11), winter="gone", round=.72)}  # what a bed may be told to hold: how the viewer grows it, and how far that spreads in its own heights
WIDE, TALL = 400, 850  # metres: how far a thing may reach from its spot, and how high


# How each letter is written, in single strokes, on a sheet 4 wide and 6 high: right and up of its lower left corner.
STROKES = {c: [[(int(p[0]) / 4, int(p[1]) / 6) for p in line.split()] for line in t.split("|")] for c, t in {
    "A": "00 26 40|12 32", "B": "00 06 36 45 44 33 03|33 42 41 30 00", "C": "45 36 16 05 01 10 30 41", "D": "00 06 26 44 42 20 00", "E": "46 06 00 40|03 33",
    "F": "46 06 00|03 33", "G": "45 36 16 05 01 10 30 41 43 23", "H": "00 06|40 46|03 43", "I": "20 26", "J": "46 41 30 10 01", "K": "00 06|46 03 40",
    "L": "06 00 40", "M": "00 06 22 46 40", "N": "00 06 40 46", "O": "10 01 05 16 36 45 41 30 10", "P": "00 06 36 45 44 33 03", "Q": "10 01 05 16 36 45 41 30 10|22 40",
    "R": "00 06 36 45 44 33 03|23 40", "S": "45 36 16 05 04 13 33 42 41 30 10 01", "T": "06 46|26 20", "U": "06 01 10 30 41 46", "V": "06 20 46", "W": "06 10 24 30 46",
    "X": "00 46|06 40", "Y": "06 23 46|23 20", "Z": "06 46 00 40", "0": "10 01 05 16 36 45 41 30 10", "1": "15 26 20", "2": "05 16 36 45 44 00 40", "3": "05 16 36 45 44 33 42 41 30 10 01|33 13",
    "4": "30 36 02 42", "5": "46 06 03 33 42 41 30 10 01", "6": "45 36 16 05 01 10 30 41 42 33 03", "7": "06 46 10", "8": "13 04 05 16 36 45 44 33 13 02 01 10 30 41 42 33",
    "9": "01 10 30 41 45 36 16 05 04 13 43", "&": "40 05 16 26 35 01 10 20 42", "-": "13 33"}.items()}
NARROW = {"I": .3, "1": .6, " ": .6, "-": .7}  # of a common letter's breadth


def words() -> tuple[dict, dict[str, tuple[dict, dict]]]:
    """What every part may say, and for each sort of part what it must and what else it may."""
    from .earth import No, among, colour, number, several
    m, at3, at2 = number(-WIDE, WIDE), several(number(-WIDE, WIDE), number(-30, TALL), number(-WIDE, WIDE)), several(number(-WIDE, WIDE), number(-WIDE, WIDE))
    size = lambda top=WIDE: number(.02, top)

    def line(kind, least, most):
        def f(v):
            if not isinstance(v, list) or not least <= len(v) <= most:
                raise No(f"is a list of {least} to {most} points")
            return [kind(p) for p in v]
        return f

    def plan(v):
        p = shapely.Polygon(line(at2, 3, 80)(v))
        if not p.is_valid or p.area < 1e-3:
            raise No("has to be an outline that doesn't cross itself")
        return v

    def times(v):
        if not isinstance(v, dict) or set(v) - {"rows"} not in ({"n", "step"}, {"n", "round"}, {"n", "round", "through"}):
            raise No("is a n and a step, or a n and a round (and a through); and may add rows, [how many, metres from one up to the next]")
        number(2, TIMES, True)(v["n"])
        several(number(2, 80, True), number(.05, 60))(v["rows"]) if "rows" in v else None
        several(m, number(-TALL, TALL), m)(v["step"]) if "step" in v else at2(v["round"])
        number(-360, 360)(v.get("through", 360))
        return v

    def holes(v):
        kinds = {"wide": size(60), "tall": size(120), "foot": number(0, 200), "every": size(100), "head": among("flat", "round", "pointed"), "rise": number(.15, 4),
                 "panes": several(number(1, 12, True), number(1, 24, True)), "bar": size(1), "bars": colour, "set": number(0, 5), "ring": several(size(3), size(2)), "sides": among(True, False)}
        if not isinstance(v, dict) or not {"wide", "tall"} <= set(v) <= set(kinds):
            raise No("has a wide and a tall, and may have: " + ", ".join(k for k in kinds if k not in ("wide", "tall")))
        for k, q in v.items():
            kinds[k](q)
        return v

    def windows(v):
        kinds = {"wide": size(12), "tall": size(12), "every": size(40), "foot": number(0, 8), "head": among("flat", "round", "pointed"), "rise": number(.15, 4), "panes": several(number(1, 12, True), number(1, 24, True)), "bar": size(1), "bars": colour, "set": number(0, 1), "frame": size(1)}
        if not isinstance(v, dict) or not {"wide", "tall"} <= set(v) <= set(kinds):
            raise No("has a wide and a tall, and may have: " + ", ".join(k for k in kinds if k not in ("wide", "tall")))
        for k, q in v.items():
            kinds[k](q)
        return v

    def path(v):
        if not isinstance(v, list) or not 2 <= len(v) <= 80:
            raise No("is 2 to 80 points")
        return [at3(q) for q in v]

    def faces(v):
        if not isinstance(v, list) or not 1 <= len(v) <= 4 or len(set(map(str, v))) != len(v):
            raise No("is a list of the sides that have windows: front (south, before any turn), right, back, left")
        return [among("front", "right", "back", "left")(q) for q in v]

    def cover(v):
        kinds = {"tall": number(.2, 60), "hip": number(0, 1), "eave": number(0, 6), "of": among(*STUFF), "colour": colour}
        if not isinstance(v, dict) or not v or not set(v) <= set(kinds):
            raise No(f"may have {', '.join(kinds)}; without a tall it is flat")
        for k, q in v.items():
            kinds[k](q)
        return v

    def front(v):
        kinds = {"bay": number(.4, 40), "pier": number(0, 20), "storey": number(2, 40), "band": number(0, 30), "foot": number(0, 200), "deep": number(0, 3), "sunk": number(0, 1), "bars": number(1, 12, True), "glass": colour, "bands": colour}
        if not isinstance(v, dict) or not v or not set(v) <= set(kinds):
            raise No(f"may have {', '.join(kinds)}")
        for k, q in v.items():
            kinds[k](q)
        if v.get("pier", .6) > .95 * v.get("bay", 3) or v.get("band", 1.2) > .95 * v.get("storey", 3.7):
            raise No("leaves no room for windows")
        return v

    def form(v):
        if isinstance(v, str):
            return among(*PLANS)(v)
        p = shapely.Polygon(line(several(number(-1, 1), number(-1, 1)), 3, 64)(v))
        if not p.is_valid or p.area < 1e-2:
            raise No("has to be an outline that doesn't cross itself")
        return v

    def rings(v):
        if not isinstance(v, list) or not 2 <= len(v) <= 40:
            raise No("is a list of 2 to 40 rings")
        for q in v:
            if not isinstance(q, list) or len(q) not in (3, 5, 6):
                raise No("has rings of a height, across and deep, and may add x, z and a turn")
            for k, w in zip((number(-30, TALL), number(0, WIDE), number(0, WIDE), m, m, number(-720, 720)), q):
                k(w)
        if any(b[0] - a[0] < 1e-3 for a, b in zip(v, v[1:])):
            raise No("has to rise from ring to ring")
        return v

    def grid(v):
        if not isinstance(v, list) or not 2 <= len(v) <= 48 or not isinstance(v[0], list) or not 2 <= len(v[0]) <= 64 or any(not isinstance(r, list) or len(r) != len(v[0]) for r in v):
            raise No("is 2 to 48 rows, each of the same 2 to 64 points")
        return [[at3(q) for q in r] for r in v]

    def yes(v):
        if not isinstance(v, bool):
            raise No("is true or false")
        return v

    def says(v):
        if not isinstance(v, str) or not 1 <= len(v) <= 24 or v.strip() != v or any(c != " " and c not in STROKES for c in v):
            raise No("is 1 to 24 capital letters, numbers and spaces")
        return v

    def flag(v):
        if not isinstance(v, str) or v not in FLAGS:
            raise No('is a country\'s two letters, "us"; or one of the United States\', "us-ca"; or "eu", "un"')
        return v

    def blossom(v):
        if not isinstance(v, list) or not 1 <= len(v) <= 8:
            raise No("is a list of 1 to 8 colours")
        return [colour(q) for q in v]
    up, tall = number(-30, TALL), size(TALL)
    anywhere = {"of": among(*STUFF), "colour": colour}, {"stones": number(.05, 5.1), "turn": number(-360, 360), "times": times, "front": front}
    return anywhere, {
        "block": ({"size": several(size(), tall, size())}, {"at": at3, "top": number(0, 3)}),
        "prism": ({"line": plan, "tall": tall}, {"foot": up, "top": number(0, 3), "walked": among(True, False)}),
        "round": ({"line": line(several(number(0, WIDE), up), 2, 60)}, {"at": at2, "sweep": number(5, 360), "lobes": number(3, 96, True), "deep": number(0, .5)}),
        "dome": ({"wide": size(), "tall": tall}, {"at": at3, "shape": among("round", "pointed", "onion")}),
        "column": ({"wide": size(12), "tall": tall}, {"at": at3, "order": among("doric", "ionic", "corinthian")}),
        "roof": ({"size": several(size(), size()), "tall": tall}, {"at": at3, "hip": number(0, 1), "eave": number(0, 6), "sag": number(0, 1), "lift": number(0, 6)}),
        "loft": ({"rings": rings}, {"plan": form}),
        "skin": ({"grid": grid}, {"closed": yes, "smooth": number(1, 8, True), "thick": number(.01, 5)}),
        "seats": ({"inner": several(size(), size()), "outer": several(size(), size()), "tall": tall, "rows": number(1, 60, True)}, {"foot": up, "at": at2, "corner": number(0, 1), "start": number(-360, 360), "sweep": number(5, 360)}),
        "wall": ({"from": at2, "to": at2, "tall": tall}, {"foot": up, "thick": size(30), "holes": holes, "bend": number(.5, WIDE), "out": yes}),
        "wing": ({"size": several(number(1.5, WIDE), number(1.5, WIDE)), "floors": number(1, 40, True)},
                 {"at": at3, "floor": number(2, 12), "ground": number(2, 15), "foot": number(0, 30), "windows": windows, "sides": faces, "roof": cover, "cornice": several(number(.05, 3), number(.05, 4)), "trim": colour, "parapet": number(.1, 6)}),
        "clock": ({"wide": size(30)}, {"at": at3, "time": several(number(0, 23, True), number(0, 59, True))}),
        "figure": ({"who": among(*FIGURES), "tall": size(30)}, {"at": at3}),
        "flowers": ({"line": plan, "tall": size(3), "colours": blossom}, {"foot": up, "wide": number(.1, 3), "kind": among(*POTTED), "slope": several(number(-.4, .4), number(-.4, .4))}),
        "jet": ({"from": at3, "to": at3, "tall": size(80)}, {"wide": size(2)}),
        "screen": ({"size": several(size(), size(TALL)), "shows": among(*SHOWS)}, {"at": at3}),
        "flag": ({"whose": flag, "tall": size(90)}, {"at": at3, "wide": size(30), "tilt": number(0, 89)}),
        "car": ({"at": at3}, {"turn": number(-360, 360), "times": times}),
        "bulbs": ({"line": path, "apart": number(.04, 20), "wide": number(.01, 1)}, {"colour": colour}),
        "people": ({"line": path}, {"apart": number(1.4, 30)}),
        "lean": ({"by": number(-20, 20)}, {"way": number(-360, 360)}),
        "saying": ({"says": among(*SAYINGS), "tall": size(6), "at": at3}, {}),
        "bar": ({"from": at3, "to": at3, "wide": size(30)}, {"deep": size(30), "sort": among(*SORTS)}),
        "amphitheatre": arena.words(number, several, among, colour, size),
        "ground": ({"line": plan, "foot": number(-120, 160)}, {"soft": number(0, 80), "wild": number(0, 30), "rough": number(0, 3), "within": among(True, False), "only": among("up", "down")}),
        **mughal.words(number, several, among, colour, size),
        **khmer.words(number, several, among, colour, size, plan),
        **ironwork.words(number, several, among, colour, size), **wheels.words(number, several, among, colour, size),
        **slot.words(number, several, among, colour, size),
        **pyramid.words(number, several, among, colour, size),
        **sphinx.words(number, several, among, colour, size),
        **hellas.words(number, several, among, colour, size),
        **teocalli.words(number, several, among, colour, size), **theatre.words(number, several, among, colour, size), **heaven.words(number, several, among, colour, size),
        **standing.words(number, several, among, colour, size),
        **necropolis.words(number, several, among, colour, size), **chandi.words(number, several, among, colour, size),
        "statue": ({"tall": size(60)}, {"at": at3, "which": number(0, 99, True), "shows": among("saint", "lion", "dog", "rider")}),
        "letters": ({"says": says, "tall": size(30)}, {"at": at3, "wide": size(5), "deep": size(5), "down": yes}),
    }


def unfold(p: dict) -> list[dict]:
    """A wing as the walls, floors, windows and roof it is short for."""
    if p.get("is") != "wing":
        return [p]
    (w, d), floors, at = (float(v) for v in p["size"]), int(p["floors"]), [float(v) for v in p.get("at", (0, 0, 0))]
    each, foot, thick = float(p.get("floor", 3.4)), float(p.get("foot", 0)), .4
    ground = float(p.get("ground", each))
    look = {k: p[k] for k in ("of", "colour", "stones") if k in p}
    turn, own = float(p.get("turn", 0)), (at[0], at[2])
    trim = p.get("trim", p["colour"])
    out: list[dict] = []
    put = out.append
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    lay = lambda x, z: [round(own[0] + x * c - z * s, 4), round(own[1] + x * s + z * c, 4)]
    win = p.get("windows") or {}
    levels = [(at[1] - foot, foot + ground)] + [(at[1] + ground + i * each, each) for i in range(floors - 1)]
    top = at[1] + ground + (floors - 1) * each
    k = (w - thick) / 2, (d - thick) / 2
    sides = dict(front=((-1, 1), (1, 1)), right=((1, 1), (1, -1)), back=((1, -1), (-1, -1)), left=((-1, -1), (-1, 1)))
    seen = p.get("sides", list(sides))
    for name, (a, b) in sides.items():
        for i, (y, tall) in enumerate(levels):
            more = {}
            if win and name in seen:
                h = {q: win[q] for q in ("wide", "tall", "every", "head", "rise", "panes", "bars", "bar", "set") if q in win}
                h.setdefault("panes", [2, 3])
                h.setdefault("set", .14)
                h["foot"] = round(float(win.get("foot", .9)) + (foot if i == 0 else 0), 3)
                room = tall - h["foot"] - .15
                h["tall"] = round(min(float(h["tall"]), room), 3)
                if win.get("frame"):
                    h["ring"], h["sides"] = [float(win["frame"]), .05], True
                if h["tall"] > .3:
                    more["holes"] = h
            put({"is": "wall", **look, "from": lay(a[0] * (w / 2), a[1] * k[1]) if a[1] == b[1] else lay(a[0] * k[0], a[1] * (d / 2 - thick)), "to": lay(b[0] * (w / 2), b[1] * k[1]) if a[1] == b[1] else lay(b[0] * k[0], b[1] * (d / 2 - thick)),
                 "foot": round(y, 3), "tall": round(tall, 3), "thick": thick, "out": True, **more})  # its own middle is behind it, not the thing's
    dark = {"of": "concrete", "colour": "#5b564e"}
    for i in range(1, floors):  # so that nobody looks through the windows into the sky
        put({"is": "block", **dark, "size": [w - thick, .2, d - thick], "at": [at[0], round(levels[i][0] - .1, 3), at[2]], "turn": turn})
    if win:
        put({"is": "block", "of": "plaster", "colour": "#4a463f", "size": [round(w * .97 - 1.6, 3), round(top - at[1] - .2, 3), max(round(d * .22, 3), .1)], "at": [at[0], at[1], at[2]], "turn": turn})
    r = p.get("roof") or {}
    if r.get("tall"):
        put({"is": "roof", "of": r.get("of", "tile"), "colour": r.get("colour", "#8a4a35"), "size": [w, d], "tall": r["tall"], "hip": r.get("hip", 0), "eave": r.get("eave", .4), "at": [at[0], round(top, 3), at[2]], "turn": turn})
        if not r.get("hip"):  # the gables are of the wall
            put({"is": "roof", **look, "size": [w - .1, d - .1], "tall": round(float(r["tall"]) - .12, 3), "at": [at[0], round(top, 3), at[2]], "turn": turn})
    else:
        put({"is": "block", "of": r.get("of", "concrete"), "colour": r.get("colour", "#8d877b"), "size": [w - .1, .25, d - .1], "at": [at[0], round(top - .25, 3), at[2]], "turn": turn})
    if p.get("cornice"):
        deep, high = (float(v) for v in p["cornice"])
        for x, z, a, b in ((0, d / 2 + deep / 2, w + 2 * deep, deep), (0, -d / 2 - deep / 2, w + 2 * deep, deep), (w / 2 + deep / 2, 0, deep, d), (-w / 2 - deep / 2, 0, deep, d)):
            q = lay(x, z)
            put({"is": "block", "of": p["of"], "colour": trim, "size": [round(a, 3), high, round(b, 3)], "at": [q[0], round(top - high, 3), q[1]], "turn": turn})
    if p.get("parapet") and not r.get("tall"):
        for a, b in sides.values():
            put({"is": "wall", **look, "from": lay(a[0] * k[0], a[1] * k[1]), "to": lay(b[0] * k[0], b[1] * k[1]), "foot": round(top, 3), "tall": p["parapet"], "thick": thick})
    return [{**q, "times": p["times"]} for q in out] if "times" in p else out


def check(parts) -> list[dict]:
    """The parts, if every word of them is known; and if they come to something a page can draw."""
    from .earth import No
    if not isinstance(parts, list) or not 1 <= len(parts) <= MOST:
        raise No(f"is a list of 1 to {MOST}")
    (must, may), sorts = words()
    for i, p in enumerate(parts):
        s = p.get("is") if isinstance(p, dict) else None
        if not isinstance(s, str) or s not in sorts:
            raise No(f"{i + 1}: is has to be one of {', '.join(sorts)}")
        need, can = (sorts[s] if s in BARE else (must | sorts[s][0], may | sorts[s][1]))
        if lost := [k for k in need if k not in p]:
            raise No(f"{i + 1}: a {s} needs {', '.join(lost)}")
        if any(k not in need and k not in can and k != "is" for k in p):
            raise No(f"{i + 1}: a {s} may have only: {', '.join([*need, *can])}")
        for k, v in p.items():
            if s in ("screen", "flag") and k == "times":
                raise No(f"{i + 1}: a {s} is told one by one")
            if k != "is":
                try:
                    (need | can)[k](v)
                except No as e:
                    raise No(f"{i + 1}: {k} {e}") from None
    if KEPT.get() == math.inf:  # only listed, not drawn: earth.listed
        return parts
    much, b, _ = measured(parts)
    if much > most(parts) * KEPT.get():
        each = sorted(((_measured(json.dumps([p]))[0], i, p["is"]) for i, p in enumerate(parts, 1) if p["is"] not in BARE), reverse=True)[:3]
        raise No(f"come to more than {most(parts):,} triangles; most of them are in part {', '.join(f'{i} ({s}: {n:,})' for n, i, s in each)}")
    if b is None:
        if any(p["is"] in BARE for p in parts):
            return parts
        raise No("come to nothing")
    if max(map(abs, (b[0], b[2], b[3], b[5]))) > WIDE or b[1] < -40 or b[4] > TALL:
        raise No(f"reach further than {WIDE} m from the middle or {TALL} m up")
    return parts


def most(parts: list[dict]) -> int:
    """The triangles a thing may come to: a whole building told in one word may have more."""
    whole = {p["is"] for p in parts}
    return arena.MOST if "amphitheatre" in whole else heaven.MOST if {"altar", "roundhall"} & whole else chandi.MOST if {"mandala", "candi"} & whole else sphinx.MOST if "sphinx" in whole else wheels.MOST if "wheel" in whole else PIECES


def measured(parts: list[dict]) -> tuple[int, tuple | None, float]:
    """What a thing comes to: triangles, how far it reaches (`reach`), and the square metres of ground its outermost points stand round."""
    return _measured(json.dumps(parts))


@lru_cache(512)
def _measured(parts: str) -> tuple[int, tuple | None, float]:
    M = make(json.loads(parts))
    b = reach(M)
    return weight(M), b, float(shapely.MultiPoint(_foot(M)).convex_hull.area) if b else 0.0


def _foot(M: K.Kit) -> np.ndarray:
    return np.array([(q[0], q[2]) for q in M.P] + [q for m in M.members for q in ((m[0], m[2]), (m[4], m[6]))], float)


def weight(M: K.Kit) -> int:
    return len(M.T) + 12 * len(M.members)


def reach(M: K.Kit) -> tuple | None:
    """Least and most x, y, z."""
    P = np.array(M.P + [q for m in M.members for q in (m[:3], m[4:7])], float).reshape(-1, 3)
    return (*P.min(0), *P.max(0)) if len(P) else None


# ------------------------------------------------------------------------------------------------ building it

def _turned(x, z, a: float, c=(0.0, 0.0)):
    """Turned clockwise from above by `a` degrees about c."""
    k, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    x, z = x - c[0], z - c[1]
    return c[0] + x * k - z * s, c[1] + x * s + z * k


def moved(M: K.Kit, turn: float, by=(0.0, 0.0, 0.0), about=(0.0, 0.0)) -> K.Kit:
    """The same kit, turned about an upright line and then shifted."""
    if M.P:
        P, N = np.asarray(M.P, float), np.asarray(M.N, float)
        x, z = _turned(P[:, 0], P[:, 2], turn, about)
        M.P = [tuple(q) for q in np.column_stack([x + by[0], P[:, 1] + by[1], z + by[2]]).tolist()]
        M.F = [f + by[1] if isinstance(s, K.Front) or s in (K.INLAY, K.FAIENCE) and f > -9e3 else f for s, f in zip(M.S, M.F)]
        x, z = _turned(N[:, 0], N[:, 2], turn)
        M.N = [tuple(q) for q in np.column_stack([x, N[:, 1], z]).tolist()]
    old, M.members = M.members, []
    for m in old:
        a, b = ((*_turned(q[0], q[2], turn, about), q[1]) for q in (m[:3], m[4:7]))
        M.members.append((a[0] + by[0], a[2] + by[1], a[1] + by[2], m[3], b[0] + by[0], b[2] + by[1], b[1] + by[2], *m[7:]))
    return M


def _drawn_in(M, line, y0: float, y1: float, top: float, c) -> None:
    """An outline raised, its upper end `top` times the size of its foot about c; `top` 0 is a point."""
    p = [tuple(map(float, q)) for q in line]
    if shapely.Polygon(p).exterior.is_ccw:
        p = p[::-1]
    q = [(c[0] + (x - c[0]) * top, c[1] + (z - c[1]) * top) for x, z in p]
    inside = np.mean(p, 0)
    for i in range(len(p)):
        j = (i + 1) % len(p)
        a, b = p[i], p[j]
        pts = [(a[0], y0, a[1]), (b[0], y0, b[1]), (q[j][0], y1, q[j][1]), (q[i][0], y1, q[i][1])]
        d = np.array([b[0] - a[0], b[1] - a[1]])
        # a point just within this side, since an outline may be hollow
        mid = np.array([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) + np.array([-d[1], d[0]]) / max(np.hypot(*d), 1e-9) * 1e-2
        if not shapely.Polygon(p).contains(shapely.Point(*mid)):
            mid = 2 * np.array([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) - mid
        o.pane(M, pts if top > 1e-3 else [*pts[:2], (c[0], y1, c[1])], BLANK, (mid[0], y0 + 1e-5, mid[1]) if len(p) > 4 else (inside[0], (y0 + y1) / 2, inside[1]))
    if top > 1e-3:
        M.level(q, y1, BLANK)
    M.level(p, y0, BLANK, up=False)


def _roof(M, at, size, tall: float, hip: float, eave: float) -> None:
    (x, y, z), (w, d) = at, (size[0] / 2 + eave, size[1] / 2 + eave)
    r = max(w - hip * (d if w > d else w), 0) if hip else w  # half the ridge
    A, B, C, D = (x - w, y, z + d), (x + w, y, z + d), (x + w, y, z - d), (x - w, y, z - d)
    L, R = (x - r, y + tall, z), (x + r, y + tall, z)
    mid = (x, y, z)
    o.pane(M, [A, B, R, L] if r > .01 else [A, B, R], BLANK, mid)
    o.pane(M, [C, D, L, R] if r > .01 else [C, D, L], BLANK, mid)
    o.pane(M, [B, C, R], BLANK, mid)
    o.pane(M, [D, A, L], BLANK, mid)
    M.level([(A[0], A[2]), (B[0], B[2]), (C[0], C[2]), (D[0], D[2])], y, BLANK, up=False)


def _head(wide: float, foot: float, top: float, head: int, rise: float | None, n: int = 10) -> tuple[list, float]:
    """The outline of an opening, and the height its arch springs from."""
    if not head or rise is None:
        return o.arc(wide, foot, top, head, n), top - (min(wide / 2 * (1 if head == 2 else 1.45), (top - foot) * .8) if head else 0)
    a = wide / 2
    h = min(rise * a, (top - foot) * .95)
    full = max(h, a * (1.0 if head == 2 else 1.12))  # a lower arch is that one pressed flat
    c = 0.0 if head == 2 else (full * full - a * a) / (2 * a)  # each side is part of a circle whose middle lies so far past the middle of the opening
    t = np.linspace(0, math.acos(c / (a + c)), n + 1)
    side = [((a + c) * math.cos(k) - c, top - h + (a + c) * math.sin(k) * h / full) for k in t]
    return [(-a, foot), (a, foot), *side, *((-x, y) for x, y in side[-2::-1])], top - h


def _skin(M, P: np.ndarray, U: np.ndarray, out: np.ndarray) -> None:
    """A bent sheet, rows by columns of points, with normals of its own that look away from `out`."""
    du, dv = np.gradient(P, axis=1), np.gradient(P, axis=0)
    N = np.cross(du, dv)
    l = np.linalg.norm(N, axis=2)
    for i in np.flatnonzero(l.max(1) < 1e-9):  # a tip has no way of its own: it takes the next row's
        j = i + 1 if i + 1 < len(P) else i - 1
        N[i], l[i] = N[j], l[j]
    N /= np.maximum(l, 1e-9)[..., None]
    if float((N * (P - out)).sum()) < 0:
        P, N, U = P[:, ::-1], -N[:, ::-1], U[:, ::-1]
    Q = np.cross(P[:, 1:][:-1] - P[:, :-1][:-1], P[1:, :-1] - P[:-1, :-1])
    if float((Q * N[:-1, :-1]).sum()) > 0:  # sheets are wound rows first
        P, N, U = P[::-1], N[::-1], U[::-1]
    o.sheet(M, P, N, BLANK, U)


def _loft(M, p: dict) -> None:
    form = p.get("plan", "round")
    plan = np.array(PLANS[form] if isinstance(form, str) else form, float)
    if not shapely.Polygon(plan).exterior.is_ccw:
        plan = plan[::-1]
    R = np.array([[*q, 0, 0, 0][:6] if len(q) < 6 else q for q in p["rings"]], float)
    k = np.radians(R[:, 5])[:, None]
    x, z = plan[None, :, 0] * R[:, 1:2] / 2, plan[None, :, 1] * R[:, 2:3] / 2
    P = np.stack([R[:, 3:4] + x * np.cos(k) - z * np.sin(k), np.repeat(R[:, :1], len(plan), 1), R[:, 4:5] + x * np.sin(k) + z * np.cos(k)], 2)
    mid = np.column_stack([R[:, 3], R[:, 0], R[:, 4]])[:, None]
    e = np.roll(plan, -1, 0) - plan
    e /= np.hypot(e[:, 0], e[:, 1])[:, None]
    corners = np.flatnonzero((np.roll(e, 1, 0) * e).sum(1) < math.cos(.5))  # where the outline turns sharply, and where the sides do
    d = np.diff(P, axis=0)
    d /= np.maximum(np.linalg.norm(d, axis=2), 1e-9)[..., None]
    folds = [0, *(i + 1 for i in range(len(d) - 1) if float((d[i] * d[i + 1]).sum(1).min()) < math.cos(.5)), len(P) - 1]
    n, widest = len(plan), int(np.argmax(R[:, 1] + R[:, 2]))
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.concatenate([P[widest], P[widest][:1]]), axis=0), axis=1))])
    runs = [(a, b if b > a else b + n) for a, b in zip(corners, np.roll(corners, -1))] if len(corners) else [(0, n)]
    for a, b in runs:
        cols = np.arange(a, b + 1)
        u = along[cols % n] + (cols // n) * along[-1]
        for f, g in zip(folds, folds[1:]):
            Q = P[f:g + 1][:, cols % n]
            _skin(M, Q, np.stack([np.repeat(u[None], len(Q), 0), Q[..., 1]], 2), mid[f:g + 1])
    for i, over in ((0, False), (len(P) - 1, True)):
        if min(R[i, 1:3]) > 1e-3:
            M.level([(q[0], q[2]) for q in P[i]], float(R[i, 0]), BLANK, up=over)


def sheet(p: dict) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """A smooth sheet through a grid of points, those normals, and how far along and across it each point lies. The normals are the curve's own, and run on over the seam and over a tip."""
    from scipy.interpolate import CubicSpline
    G, k, closed = np.array(p["grid"], float), int(p.get("smooth", 4)), bool(p.get("closed"))
    if closed:
        G = np.concatenate([G, G[:, :1]], 1)
    m, n = G.shape[:2]
    end = lambda c: "not-a-knot" if c > 3 else "natural"
    rows, cols = CubicSpline(np.arange(m), G, axis=0, bc_type=end(m)), lambda A: CubicSpline(np.arange(n), A, axis=1, bc_type="periodic" if closed else end(n))
    v, u = np.linspace(0, m - 1, (m - 1) * k + 1), np.linspace(0, n - 1, (n - 1) * k + 1)
    A, S = cols(rows(v)), cols(rows(v, 1))
    P, N = A(u), np.cross(S(u), A(u, 1))
    if closed:  # the seam's two edges are one line
        P[:, -1], N[:, -1] = P[:, 0], N[:, 0]
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-12)
    for i, j in ((0, 1), (-1, -2)):
        if np.ptp(P[i], axis=0).max() < 1e-6:  # a tip: one normal, the mean of those round it
            q = N[j].mean(0)
            N[i] = q / max(np.linalg.norm(q), 1e-9)
    far = np.linalg.norm(np.diff(P, axis=1), axis=2).sum(1).argmax()
    U = np.stack(np.broadcast_arrays(np.concatenate([[0], np.linalg.norm(np.diff(P[far], axis=0), axis=1).cumsum()])[None], np.concatenate([[0], np.linalg.norm(np.diff(P.mean(1), axis=0), axis=1).cumsum()])[:, None]), 2)
    return P, N, U


def _sheet(M, p: dict) -> None:
    P, N, U = sheet(p)
    if p.get("closed"):
        if float((N * (P - P.mean(1, keepdims=True))).sum()) < 0:
            P, N, U = P[:, ::-1], -N[:, ::-1], U[:, ::-1]
        o.sheet(M, P, N, BLANK, U)
        for i, s in ((0, -1), (-1, 1)):
            if np.ptp(P[i], axis=0).max() > 1e-6:  # an open end gets a lid
                o.pane(M, P[i, :-1], BLANK, P[1 if i == 0 else -2].mean(0))
        return
    t = float(p.get("thick", .05)) / 2
    A, B = P + N * t, P - N * t
    o.sheet(M, A, N, BLANK, U)
    o.sheet(M, B[:, ::-1], -N[:, ::-1], BLANK, U[:, ::-1])
    for a, b, q in ((A[0], B[0], P[1] - P[0]), (A[-1], B[-1], P[-2] - P[-1]), (A[:, 0], B[:, 0], P[:, 1] - P[:, 0]), (A[:, -1], B[:, -1], P[:, -2] - P[:, -1])):
        out = -q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9)
        E, W = np.stack([a, b]), np.stack([out, out])
        if float((np.cross(E[1, :-1] - E[0, :-1], E[1, 1:] - E[0, :-1]) * out[:-1]).sum()) < 0:
            E = E[::-1]
        o.sheet(M, E, W, BLANK)


def _bent_roof(M, at, size, tall: float, hip: float, eave: float, sag: float, lift: float) -> None:
    """The slopes hollow, the corners turned up: a sheet to each side, boards under it, and a fat ridge along every edge."""
    (x, y, z), (w, d) = at, (size[0] / 2 + eave, size[1] / 2 + eave)
    r = max(w - hip * (d if w > d else w), 0) if hip else w
    t, s = np.linspace(0, 1, 9)[:, None], np.linspace(-1, 1, 25)[None]
    rise = tall * (t * (1 - sag) + sag * t * t) + lift * np.abs(s) ** 4 * (1 - t) ** 3
    thick, faces = min(.3, .06 * d + .05), [(1, False), (-1, False), *([(1, True), (-1, True)] if hip else [])]
    for way, end in faces:
        half = (w + (r - w) * t) if not end else d * (1 - t)
        a, b = s * half, np.repeat((d * (1 - t) if not end else w + (r - w) * t) * way, s.shape[1], 1)
        P = np.stack([x + (b if end else a), y + rise, z + (a if end else b)], 2)
        U = np.stack([np.repeat(s * (d if end else w), len(t), 0), rise], 2)
        _skin(M, P, U, np.array([x, y - 9 * tall - 9, z]))
        _skin(M, P - np.array([0, thick, 0]), U, np.array([x, y + 9 * tall + 99, z]))
        o.sheet(M, *(lambda E, n: (np.stack([E - [0, thick, 0], E]) if n[0] - n[2] > 0 else np.stack([E, E - [0, thick, 0]]), np.broadcast_to(np.array(n, float), (2, *E.shape))))(P[0], (way, 0, 0) if end else (0, 0, way)), BLANK)
        if end or not hip:
            for c in (0, -1):
                for p, q in zip(P[:-1, c], P[1:, c]):
                    M.bar(p + [0, .06, 0], q + [0, .06, 0], thick * 1.3, thick * 1.5, K.BOX, BLANK)
    if r > .05:
        M.bar((x - r, y + tall + .1, z), (x + r, y + tall + .1, z), thick * 1.5, thick * 2.6, K.BOX, BLANK)


def _seats(M, p: dict) -> None:
    (a, b), (c, d), n = p["inner"], p["outer"], int(p["rows"])
    x, z = (float(v) for v in p.get("at", (0, 0)))
    y0, H, soft = float(p.get("foot", 0)), float(p["tall"]), 2 / (.12 + .88 * float(p.get("corner", 1)))
    sweep = float(p.get("sweep", 360))
    g = np.radians(float(p.get("start", 0)) + np.linspace(0, sweep, max(int(72 * sweep / 360), 6) + 1))
    far = (np.abs(np.cos(g)) ** soft + np.abs(np.sin(g)) ** soft) ** (-1 / soft)
    unit = np.column_stack([np.cos(g) * far, np.sin(g) * far])
    ring = lambda k: np.array([x, z]) + unit * (np.array([a, b]) + (np.array([c, d]) - [a, b]) * k) / 2
    inward = lambda q: -np.column_stack([unit[:, 0], np.zeros(len(unit)), unit[:, 1]]) / np.hypot(unit[:, 0], unit[:, 1])[:, None]
    put = lambda q, y: np.column_stack([q[:, 0], np.full(len(q), y), q[:, 1]])
    for i in range(n):
        lo, hi, p0, p1 = y0 + H * i / n, y0 + H * (i + 1) / n, ring(i / n), ring((i + 1) / n)
        o.sheet(M, np.stack([put(p0, hi), put(p0, lo)]), np.stack([inward(p0)] * 2), BLANK)
        o.sheet(M, np.stack([put(p1, hi), put(p0, hi)]), np.broadcast_to(np.array([0, 1.0, 0]), (2, len(p0), 3)), TRIM)
    o.sheet(M, np.stack([put(ring(1), y0), put(ring(1), y0 + H)]), np.stack([-inward(0)] * 2), TRIM)
    if sweep < 359.9:
        for k in (0, -1):
            for i in range(n):
                q0, q1 = ring(i / n)[k], ring((i + 1) / n)[k]
                o.pane(M, [(q0[0], y0, q0[1]), (q1[0], y0, q1[1]), (q1[0], y0 + H * (i + 1) / n, q1[1]), (q0[0], y0 + H * (i + 1) / n, q0[1])], TRIM, (*np.insert(ring(.5)[len(g) // 2], 1, y0 + H / 2),))


def _wall(M, p: dict) -> None:
    a, b = np.array(p["from"], float), np.array(p["to"], float)
    L, y0, H, t = float(np.hypot(*(b - a))), float(p.get("foot", 0)), float(p["tall"]), float(p.get("thick", .4)) / 2
    if L < .02:
        return
    d = (b - a) / L
    n = np.array([-d[1], d[0]])
    face, cuts = shapely.box(0, 0, L, H), []
    h = p.get("holes")
    if h:
        every = max(float(h.get("every", L)), h["wide"] * 1.02)
        many = max(int((L - h["wide"]) / every + 1e-6) + 1, 0) if h["wide"] < L else 0
        head, foot = dict(flat=0, round=2, pointed=3)[h.get("head", "flat")], float(h.get("foot", 0))
        if foot + h["tall"] < H:
            line, springs = _head(h["wide"], foot, foot + h["tall"], head, h.get("rise"), 8 if h["wide"] < 1.6 else 12 if h["wide"] < 5 else 20)
            for i in range(min(many, TIMES)):
                u = L / 2 + (i - (many - 1) / 2) * every
                cuts.append([(u + x, y) for x, y in line])
    if cuts:
        face = face.difference(shapely.MultiPolygon([shapely.Polygon(c) for c in cuts]))
    R = float(p.get("bend", 0))

    def put(u, y, s):
        if not R:
            return a[0] + d[0] * u + n[0] * s, y0 + y, a[1] + d[1] * u + n[1] * s
        q = a + d * L / 2 + n * ((R + s) * math.cos((u - L / 2) / R) - R) + d * (R + s) * math.sin((u - L / 2) / R)
        return q[0], y0 + y, q[1]
    k = max(math.ceil(L / max(.35, .13 * R)), 2) if R else 1
    strips = [shapely.box(-1 if i == 0 else L * i / k, -9, L + 1 if i == k - 1 else L * (i + 1) / k, H + 20) for i in range(k)] if R else None
    _slab(M, face, put, t, -t, strips, bool(p.get("out")))
    if not cuts or not (h.get("panes") or h.get("ring")):
        return
    # the outer face is the one that looks away from the thing's own middle; a wall through the middle looks to the front
    m = (a + b) / 2
    out = 1.0 if p.get("out") or (float(m @ n) if abs(float(m @ n)) > .05 else n[1]) >= 0 else -1.0
    if r := h.get("ring"):
        wide, proud = float(r[0]), float(r[1])
        for c in cuts:
            q = shapely.Polygon(c)
            band = q.buffer(wide, join_style="mitre", mitre_limit=3).difference(q)
            low = 0.0 if h.get("sides") else springs - (.0 if head else wide)
            band = band.intersection(shapely.box(-1, max(low, foot if h.get("sides") else 0), L + 1, H + 20))
            _slab(M, band, put, out * (t + proud), out * (t - .01), strips, True)
    if h.get("panes"):
        nx, ny = (int(v) for v in h["panes"])
        w = float(h.get("bar", .07))
        back = out * (t - float(h.get("set", t)))
        stuff, colour, stones = M.wear[BLANK]
        glass = (K.PANE, "#20272b", 2.4)
        bars = (K.METAL, h["bars"], 0) if h.get("bars") else (stuff, colour, 5.1 if stuff in STONES else stones)
        deep = min(.12, w * 1.2) if h.get("bars") else min(max(w * 1.3, .1), .3)
        for c in cuts:
            q = shapely.Polygon(c)
            M.wear = {BLANK: glass, TRIM: glass}
            for g in _cut(q, strips):
                for tri in triangles(g):
                    o.pane(M, [put(x, y, back) for x, y in tri], BLANK, put(float(np.mean([v[0] for v in tri])), float(np.mean([v[1] for v in tri])), back - out))
            x0, z0, x1, z1 = q.bounds
            lines = [shapely.box(x0 + (x1 - x0) * i / nx - w / 2, z0, x0 + (x1 - x0) * i / nx + w / 2, z1) for i in range(1, nx)]
            lines += [shapely.box(x0, z0 + (z1 - z0) * i / ny - w / 2, x1, z0 + (z1 - z0) * i / ny + w / 2) for i in range(1, ny)]
            net = shapely.union_all([q.difference(q.buffer(-w * .8)), *[v.intersection(q) for v in lines]])
            M.wear = {BLANK: bars, TRIM: bars}
            _slab(M, net, put, back + out * deep, back, strips, True)
        M.wear = {BLANK: (stuff, colour, stones), TRIM: (stuff, colour, stones)}


def _cut(face, strips) -> list:
    """A flat shape as the polygons it is of, cut into the strips of a bent wall if there are any."""
    return [g for q in ([face] if strips is None else [face.intersection(s) for s in strips]) for g in shapely.get_parts(q) if g.geom_type == "Polygon" and g.area > 1e-5]


def _slab(M, face, put, t: float, back: float, strips=None, blind: bool = False) -> None:
    """A flat shape with thickness, from `t` to `back` along the way the wall faces. `blind`: its back lies against something, and is not made."""
    for g in _cut(face, strips):
        for tri in triangles(g):
            for s, off in ((t, back), (back, t))[:1 if blind else 2]:
                away = put(sum(q[0] for q in tri) / 3, sum(q[1] for q in tri) / 3, off)
                o.pane(M, [put(q[0], q[1], s) for q in tri], BLANK, away)
        for ring in (g.exterior, *g.interiors):  # its edges, and the cheeks of its openings
            q = np.array(ring.coords)
            for e, f in zip(q, q[1:]):
                m = (e + f) / 2
                k = np.array([-(f - e)[1], (f - e)[0]]) / max(np.hypot(*(f - e)), 1e-9) * 1e-3
                k = k if g.contains(shapely.Point(*(m + k))) else -k
                if np.hypot(*(f - e)) > 1e-4 and not (strips and face.contains(shapely.Point(*(m - k)))):  # (where one strip of a bent wall meets the next there is no edge)
                    o.pane(M, [put(*e, t), put(*f, t), put(*f, back), put(*e, back)], BLANK, put(*(m + k), (t + back) / 2))


def _clock(M, at, wide: float, time) -> None:
    """A dial with a ring, twelve strokes and two hands, facing front."""
    (x, y, z), r = at, wide / 2
    turn = lambda k, q: [(x + a * math.cos(k) + b * math.sin(k), y - a * math.sin(k) + b * math.cos(k)) for a, b in q]
    disc = [(x + r * math.cos(k), y + r * math.sin(k)) for k in np.linspace(0, o.TAU, 41)[:-1]]
    put = lambda u, v, s: (u, v, z + s)
    _slab(M, shapely.Polygon(disc), put, .04, 0)
    M.wear = {BLANK: (K.METAL, "#17191a", 0), TRIM: (K.METAL, "#17191a", 0)}
    p = shapely.Point(x, y)
    _slab(M, p.buffer(r * 1.05).difference(p.buffer(r * .965)), put, .09, .0)
    _slab(M, p.buffer(r * .70).difference(p.buffer(r * .685)), put, .05, .03)
    for i in range(12):
        w = r * (.045 if i % 3 else .07)
        _slab(M, shapely.Polygon(turn(i * o.TAU / 12, [(-w, r * .72), (w, r * .72), (w, r * .92), (-w, r * .92)])), put, .055, .03)
    h, m = time
    for k, far, w in (((h % 12 + m / 60) / 12, .5, .055), (m / 60, .8, .035)):
        _slab(M, shapely.Polygon(turn(k * o.TAU, [(-r * w, -r * .16), (r * w, -r * .16), (r * w * .35, r * far), (-r * w * .35, r * far)])), put, .085, .06)


def _jet(M, a, b, tall: float, wide: float) -> None:
    """Water in the air: it leaves in one rope, breaks up at the top and falls as a loose one."""
    a, b = np.array(a, float), np.array(b, float)
    top = max(a[1], b[1]) + tall
    up, down = math.sqrt(top - a[1]), math.sqrt(top - b[1])
    n = 14
    P = []
    for k in np.linspace(0, 1, n + 1):  # by time, as a thing thrown goes
        s = k * (up + down) - up
        c = a + (b - a) * k
        P.append((c[0], top - s * s, c[2]))
    for i in range(n):
        k = (i + .5) / n
        M.bar(P[i], P[i + 1], wide * (1 + 2.6 * k), None, K.ROPE, BLANK)


def _bedding(line, tall: float, wide: float, n: int) -> list[tuple[float, float, float, float, int]]:
    """Where in a bed each plant stands, how high and how broad it is, and which of its `n` colours it has: set out a little closer than they grow wide, as gardeners do it, the colours mixed."""
    bed, rng = shapely.Polygon(line), np.random.default_rng(int(abs(line[0][0] * 131 + line[1][1] * 977) * 100) % 2**31)
    x0, z0, x1, z1 = bed.bounds
    step = wide * .82  # (by October no soil is left to be seen between them)
    P = np.array([(x + (j % 2) * step / 2, z) for j, z in enumerate(np.arange(z0 + step * .32, z1, step * .87)) for x in np.arange(x0 + step * .32, x1, step)]).reshape(-1, 2)
    P = P + rng.normal(0, .06 * wide, P.shape)
    inner = bed.buffer(-.3 * wide)
    if inner.area <= 0 or not shapely.contains_xy(inner, P[:, 0], P[:, 1]).any():
        P = np.array([bed.representative_point().coords[0]])
    else:
        P = P[shapely.contains_xy(inner, P[:, 0], P[:, 1])][:2000]
    out, last = [], []
    for x, z in P:
        near = [c for a, b, c in last if (a - x) ** 2 + (b - z) ** 2 < (1.3 * step) ** 2]
        free = [c for c in range(n) if near.count(c) < 2] or list(range(n))  # hardly ever three of one colour side by side
        c = int(rng.choice(free))
        last.append((x, z, c))
        out.append((float(x), float(z), tall * float(rng.uniform(.76, 1.16)), wide * float(rng.uniform(.80, 1.26)), c))  # (some grow into their neighbours)
    return out


def _flowers(M, line, foot: float, tall: float, wide: float, colours: list, slope=(0, 0)) -> None:
    """A bed as it is seen from far off, a plain dome for each plant. Near the middle of a world real ones are grown in their stead (`potted`)."""
    leaf = M.wear[BLANK]
    for x, z, h, d, c in _bedding(line, tall, wide, len(colours)):
        r, look, y = d / 2, (leaf[0], colours[c], leaf[2]), foot + x * slope[0] + z * slope[1]
        M.wear = {BLANK: look, TRIM: look}
        o.lathe(M, (x, z), [(r * .9, y - .02), (r, y + h * .36), (r * .72, y + h * .8), (0, y + h)], 8, BLANK, x * 7 % 6, crease=2)
    M.wear = {BLANK: leaf, TRIM: leaf}


def _grown(w, x: float, z: float, p: dict) -> bool:
    """Is this a bed near enough to the middle of the world for its plants to be grown one by one?"""
    return p["is"] == "flowers" and not p.get("turn") and not p.get("times") and w.grids[0].contains(x, z, 12)


def potted(w) -> list[dict]:
    """The beds of things, plant by plant: what is grown there, its leaf and its colour, and `stand`, for each x, z, the height of the soil, how high and how broad it is."""
    from .earth import No
    out = []
    for t in said(w):
        try:
            x, z = _spot(w, t)
            beds = [p for p in check(t["parts"]) if _grown(w, x, z, p)]
        except (No, KeyError, TypeError, ValueError):
            continue  # `stand` says what is wrong with it
        for p in beds:
            wide, turn, y = float(p.get("wide", .5)), float(t.get("turn", 0)), _base(w, x, z) + float(p.get("foot", 0))
            for c, colour in enumerate(p["colours"]):
                at = [(x + a, z + b, y + q * p.get("slope", (0, 0))[0] + r * p.get("slope", (0, 0))[1], h, d) for q, r, h, d, k in _bedding(p["line"], float(p["tall"]), wide, len(p["colours"])) if k == c for a, b in [_turned(q, r, turn)]]
                if at:
                    out.append(dict(kind=p.get("kind", "mum"), leaf=p["colour"], bloom=colour, tall=float(p["tall"]), stand=at))
    return out


def _beam(M: K.Kit, a, b, wide: float, deep: float) -> None:
    """A straight piece of stone from one point to another."""
    d = (b - a) / max(float(np.linalg.norm(b - a)), 1e-6)
    side = np.cross(d, (0, 1, 0) if abs(d[1]) < .985 else (0, 0, 1))
    side /= np.linalg.norm(side)
    up, m = np.cross(side, d) * deep / 2, (a + b) / 2
    side = side * wide / 2
    for u, v in ((side, up), (up, side)):
        for s in (-1, 1):
            o.pane(M, [a + u * s - v, b + u * s - v, b + u * s + v, a + u * s + v], BLANK, m)
    for e in (a, b):
        o.pane(M, [e - side - up, e + side - up, e + side + up, e - side + up], BLANK, m)


def _part(p: dict, plain: int = 0) -> K.Kit:
    stuff = STUFF[p["of"]]
    if stuff == K.STOREYS and p.get("front"):
        stuff = K.Front(**p["front"])
    look = (stuff, p["colour"], float(p.get("stones", 0 if isinstance(stuff, K.Front) else STONES.get(stuff, 0))))
    M, s = K.Kit({BLANK: look, TRIM: look}, FIELDS.get(p["of"])), p["is"]
    at = [float(v) for v in p.get("at", (0, 0, 0))]
    own = (at[0], at[-1])
    if s == "block":
        w, h, d = (float(v) for v in p["size"])
        _drawn_in(M, [(own[0] + i * w / 2, own[1] + j * d / 2) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], at[1], at[1] + h, float(p.get("top", 1)), own)
    elif s == "prism":
        c = shapely.Polygon(p["line"]).centroid
        own, y = (c.x, c.y), float(p.get("foot", 0))
        _drawn_in(M, p["line"], y, y + float(p["tall"]), float(p.get("top", 1)), own)
    elif s == "round":
        line = [(max(float(r), 0), float(y)) for r, y in p["line"]]
        far, n = max(r for r, _ in line), int(p.get("lobes", 0))
        turn = math.radians(float(p.get("sweep", 360)))
        sides = max(int(max(o.sides_for(far), 8 if far < 1 else 24) * turn / o.TAU), 4)  # (eight are round to the eye once light runs over their edges: see the crease)
        sides = max(sides, min(n * 6, 384)) if n else sides
        if turn < 6.28:  # what a cut round shows of its inside
            line = line + line[::-1][1:] if len(line) > 1 and line[0] != line[-1] and line[0][0] != 0 else line
        elif line[-1][0] > 0:
            line = line + [(0, line[-1][1])]
        o.lathe(M, own, line, sides, BLANK, -math.pi / 2, turn, max(.6, 1.05 * o.TAU / sides) if turn > 6.28 and not n else .6, n, float(p.get("deep", .06)) if n else 0)
    elif s == "dome":
        r, h, shape = float(p["wide"]) / 2, float(p["tall"]), p.get("shape", "round")
        line = o.onion_profile(r, at[1], h) if shape == "onion" else [(r * (1 - k) ** .62, at[1] + h * k) for k in np.linspace(0, 1, 12)] if shape == "pointed" else o.dome_profile(r, at[1], h, 12)
        o.lathe(M, own, line, o.sides_for(r) if r < 6 else 48, BLANK, sweep=o.TAU, crease=1.2)
    elif s == "column":
        o.column(M, own, at[1], at[1] + float(p["tall"]), float(p["wide"]) / 2, p.get("order", "doric"), fine=plain < 2 and p.get("times", {}).get("n", 1) <= 6, leaves=not plain)
    elif s == "amphitheatre":
        own = tuple(float(v) for v in p.get("at", (0, 0)))
        arena.build(M, p)
    elif s == "statue":
        if (who := p.get("shows", "saint")) != "saint":
            towers.beast(M, own, (0.0, 1.0), at[1], float(p["tall"]), who[0])
        else:
            o.statue(M, own, at[1], float(p["tall"]), 0.0, int(p.get("which", 0)))
    elif s in ("iwan", "chattri", "cupola"):
        own = mughal.build(M, p)
    elif s in ("podium", "gallery", "prasat", "stair", "naga"):
        own = khmer.build(M, p)
    elif s == "slot":
        own = slot.build(M, p)
    elif s == "pyramid":
        own = pyramid.build(M, p)
    elif s == "sphinx":
        own = sphinx.build(M, p)
    elif s in ("altar", "roundhall"):
        own = (heaven.altar if s == "altar" else heaven.hall)(M, p)
    elif s == "theatre":
        own = theatre.build(M, p)
    elif s == "teocalli":
        own = teocalli.build(M, p)
    elif s in ("mandala", "candi"):
        own = chandi.build(M, p)
    elif s == "mastaba":
        own = necropolis.build(M, p)
    elif s in ("peristyle", "colonnade", "oldwall", "caryatid"):
        own = hellas.build(M, p)
    elif s in ironwork.WORDS:
        own = ironwork.build(M, p)
    elif s in wheels.WORDS:
        own = wheels.build(M, p)
    elif s == "screen":  # its dark back; screens.ts puts the light on it (`screens`)
        w, h = (float(v) for v in p["size"])
        _drawn_in(M, [(at[0] + i * w / 2, at[2] + z) for i, z in ((-1, -.07), (1, -.07), (1, -.02), (-1, -.02))], at[1], at[1] + h, 1, own)
    elif s == "flag":  # what its pole stands in; flags.ts puts up the pole and the cloth (`flags`)
        r, up = .03 + .012 * float(p["tall"]), min(.35, .06 * float(p["tall"]))
        o.lathe(M, own, [(r, at[1]), (r, at[1] + up * .8), (r * .7, at[1] + up), (0, at[1] + up)], 10, BLANK, sweep=o.TAU, crease=.6)
    elif s == "saying":
        signs, h = SAYINGS[p["says"]], float(p["tall"])
        F = SimpleNamespace(M=M, at=lambda x, y, z: (at[0] + x, y, at[2] + z), way=lambda x, y, z: (x, y, z))
        for i, word in enumerate(signs):
            paifang._word(F, word, ((len(signs) - 1) / 2 - i) * h * 1.15, at[1], h, .015, 1, BLANK)
    elif s == "loft":
        own = (float(p["rings"][0][3]), float(p["rings"][0][4])) if len(p["rings"][0]) > 3 else (0.0, 0.0)
        _loft(M, p)
    elif s == "skin":
        own = tuple(np.array(p["grid"], float).reshape(-1, 3).mean(0)[[0, 2]])
        _sheet(M, p)
    elif s == "seats":
        M.wear[TRIM] = (K.CONCRETE, "#b4b0a6", 0)
        _seats(M, p)
    elif s == "roof" and (p.get("sag") or p.get("lift")):
        _bent_roof(M, at if len(at) == 3 else (0, 0, 0), [float(v) for v in p["size"]], float(p["tall"]), float(p.get("hip", 0)), float(p.get("eave", 0)), float(p.get("sag", 0)), float(p.get("lift", 0)))
    elif s == "roof":
        _roof(M, at if len(at) == 3 else (0, 0, 0), [float(v) for v in p["size"]], float(p["tall"]), float(p.get("hip", 0)), float(p.get("eave", 0)))
    elif s == "wall":
        own = tuple((np.array(p["from"], float) + p["to"]) / 2)
        _wall(M, p)
    elif s == "letters":
        own = tuple(float(v) for v in np.array(p.get("at", (0, 0, 0)), float)[[0, 2]])
        _letters(M, p)
    elif s == "clock":
        _clock(M, at if len(at) == 3 else (0, 0, 0), float(p["wide"]), p.get("time", (10, 10)))
    elif s == "figure":
        who, h = FIGURES[p["who"]], float(p["tall"])
        k = h * (2 if who in "lr" else 1)  # the long ones are kept at half their size
        o.carved(M, ("n" if p.get("times", {}).get("n", 1) <= 4 else "f") + who, own, at[1] if len(at) == 3 else 0.0, (0, 1), (k, k, k), BLANK)
    elif s == "flowers":
        own = tuple(shapely.Polygon(p["line"]).centroid.coords[0])
        _flowers(M, [[float(q) for q in v] for v in p["line"]], float(p.get("foot", 0)), float(p["tall"]), float(p.get("wide", .5)), p["colours"], p.get("slope", (0, 0)))
    elif s == "jet":
        a, b = ([float(v) for v in p[k]] for k in ("from", "to"))
        own = ((a[0] + b[0]) / 2, (a[2] + b[2]) / 2)
        _jet(M, a, b, float(p["tall"]), float(p.get("wide", .05)))
    else:
        a, b = (np.array(p[k], float) for k in ("from", "to"))
        own = tuple(((a + b) / 2)[[0, 2]])
        if stuff in DRESSED and p.get("sort", "box") == "box":  # these looks are drawn on faces
            _beam(M, a, b, float(p["wide"]), float(p.get("deep", p["wide"])))
        else:
            M.bar(a, b, float(p["wide"]), float(p.get("deep", p["wide"])), K.HEWN if p.get("sort", "box") == "box" and stuff in UNRIVETED else SORTS[p.get("sort", "box")], BLANK)
    if isinstance(stuff, K.Front) and M.T:
        _whole_bays(M, stuff.bay)
    return moved(M, float(p["turn"]), about=own) if p.get("turn") else M


def _letters(M: K.Kit, p: dict) -> None:
    """A line of letters whose middle and foot stand at `at`, to be read from the front; or one under the other, `at` the foot of the lowest."""
    x0, y0, z0 = (float(v) for v in p.get("at", (0, 0, 0)))
    h, b = float(p["tall"]), .62 * float(p["tall"])
    w = float(p.get("wide", .16 * h))
    deep, gap = float(p.get("deep", .6 * w)), w + .16 * h
    b, h_ = b - w, h - w  # a stroke has its breadth on both sides of its line
    if p.get("down"):
        spots = [(c, 0.0, (len(p["says"]) - 1 - i) * 1.14 * h) for i, c in enumerate(p["says"])]
    else:
        wide = [b * NARROW.get(c, 1) + gap for c in p["says"]]
        left = np.cumsum([0, *wide])[:-1] - (sum(wide) - gap) / 2
        spots = [(c, float(x) + b * NARROW.get(c, 1) / 2, 0.0) for c, x in zip(p["says"], left)]
    for c, x, y in spots:
        for line in STROKES.get(c, []):
            q = [np.array([x0 + x + (u - .5) * b, y0 + y + w / 2 + v * h_, z0]) for u, v in line]
            for i, (a, e) in enumerate(zip(q, q[1:])):
                d = (e - a) / max(np.linalg.norm(e - a), 1e-6)
                M.bar(a - d * w * .42, e + d * w * .42, w, deep * (1 + .02 * (i % 2)), kind=BLANK, up=(0, 0, 1))  # where two meet neither flickers through the other


def _whole_bays(M: K.Kit, bay: float) -> None:
    """Count along every face from its own corner, and stretch the count a little so that a whole number of bays fits."""
    T, U = np.array(M.T), np.array(M.U, float)
    own = np.arange(len(U))
    for _ in range(64):  # corners that hang together are one face
        low = own[T].min(1)
        new = own.copy()
        np.minimum.at(new, T.ravel(), np.repeat(low, 3))
        if (new == own).all():
            break
        own = new
    for k in np.unique(own):
        at = own == k
        a, L = U[at, 0].min(), np.ptp(U[at, 0])
        U[at, 0] = (U[at, 0] - a) * (max(round(L / bay), 1) * bay / max(L, 1e-6))
    M.U = [tuple(q) for q in U.tolist()]


def _copy(M: K.Kit) -> K.Kit:
    """The same kit once more: its lists are its own, and what stands in them never changes."""
    q = copy.copy(M)
    for k, v in vars(M).items():
        if isinstance(v, (list, dict)):
            setattr(q, k, v.copy())
    return q


def make(parts: list[dict], least: float = 0) -> K.Kit:
    """All of a thing, in its own axes. One that is too much is not made to its end, only far enough to weigh too much. `least`: from far off, without
    whatever is not so many metres large."""
    return _copy(_make(json.dumps(parts), least))


@lru_cache(256)
def _make(parts: str, least: float = 0) -> K.Kit:
    """(a world asks for its things several times: what they weigh, what they cover, what they stand on)"""
    parts = [q for p in json.loads(parts) for q in unfold(p)]
    out = _put_together(parts, least=least)
    if weight(out) > most(parts) and any(p["is"] == "column" for p in parts):  # too much with every leaf of its capitals: then as they are in a long row
        out = _put_together(parts, plain=1, least=least)
        if weight(out) > most(parts):  # and only if that is still too much, with shafts of few sides
            out = _put_together(parts, plain=2, least=least)
    return out


def _large(M: K.Kit, least: float) -> K.Kit:
    """A piece as it is seen from far off: its members that are `least` metres long, and its body if that is."""
    M.members = [m for m in M.members if math.dist(m[:3], m[4:7]) >= least]
    if M.P and np.ptp(np.asarray(M.P, float), axis=0).max() < least:
        for k in "PNUKRSCGFT":
            setattr(M, k, [])
    return M


def _leaned(M: K.Kit, by: float, way: float) -> K.Kit:
    """All of a thing turned about the ground at its foot, so that its top moves towards `way`."""
    a, d = math.radians(way), math.radians(by)
    to = np.array([-math.sin(a), 0, math.cos(a)])  # (clockwise from the front, seen from above)
    side = np.cross([0, 1, 0], to)
    R = np.column_stack([np.cross(to, side), to, side])  # its own axes: up, the way it leans, across
    R = R @ np.array([[math.cos(d), -math.sin(d), 0], [math.sin(d), math.cos(d), 0], [0, 0, 1]]) @ R.T
    if M.P:
        M.P = [tuple(q) for q in np.asarray(M.P, float) @ R.T]
        M.N = [tuple(q) for q in np.asarray(M.N, float) @ R.T]
    M.members = [(*(R @ m[:3]), m[3], *(R @ m[4:7]), *m[7:]) for m in M.members]
    return M


def _put_together(parts: list[dict], plain: int = 0, least: float = 0) -> K.Kit:
    out = K.Kit()
    for p in parts:
        if p["is"] == "lean":
            out = _leaned(out, float(p["by"]), float(p.get("way", 0)))
        if p["is"] in BARE:  # it shapes the land itself (`floors`), or the viewer draws it (`cars`, `bulbs`, `people`)
            continue
        one, t = _part(p, plain), p.get("times")
        if least:
            _large(one, least)
        n = min(int(t["n"]), TIMES) if t else 1
        many, up = t["rows"] if t and "rows" in t else (1, 0)
        if weight(out) + n * int(many) * weight(one) > 1.4 * most(parts):
            out.T += [(0, 0, 0)] * (2 * most(parts))
            return out
        if not t:
            out.join(one)
            continue
        turn = float(t.get("through", 360))
        each = turn / (n if abs(turn) == 360 else n - 1)
        for i, k in ((i, k) for k in range(int(many)) for i in range(n)):
            q = _copy(one)
            by = (0, k * float(up), 0)
            out.join(moved(q, i * each, by, t["round"]) if "round" in t else moved(q, 0, [i * float(v) + u for v, u in zip(t["step"], by)]))
    return out


# ------------------------------------------------------------------------------------------------ in a world

def said(w) -> list[dict]:
    return [t for t in w.data.get("touches") or [] if "thing" in t]


def _spot(w, t: dict) -> tuple[float, float]:
    x, z = w.frame.xz(*(float(v) for v in t["at"].split(",")))
    return float(x), float(z)


def _base(w, x: float, z: float) -> float:
    """How high the ground lay at a thing's spot before its own floors were laid into it."""
    return w.data.setdefault("things_base", {}).setdefault((round(x, 2), round(z, 2)), float(w.height(x, z)[0]))


def _away(w, x: float, z: float) -> float:
    """The size of what is too small to be told at a spot by whoever stands in the middle of the world: nothing within 1,200 m, then a metre, and twice
    as much at twice the way."""
    d = math.hypot(x, z)
    return 0.0 if d < 1200 else 2.0 ** math.floor(math.log2(d / 1200))


def lands(w) -> None:
    """The land that things shape (`ground`), before anything is built or found on it: roads, water and cliffs all see it as it is told."""
    from .earth import No
    shaped = []
    for i, t in enumerate(said(w)):
        first = None
        for p in t["parts"] if isinstance(t.get("parts"), list) else []:
            try:
                if p["is"] == "ground" and check([p, {"is": "block", "of": "stone", "colour": "#888888", "size": [1, 1, 1]}]):
                    x, z = _spot(w, t)
                    r = next((r for r, g in enumerate(w.grids[:2]) if g.contains(x, z, 0)), None)  # (a pier across the harbor lies on the coarser ground)
                    if r is not None:
                        g = w.grids[r]
                        line = shapely.Polygon([(x + a, z + b) for a, b in (_turned(*q, float(t.get("turn", 0))) for q in p["line"])])
                        _level(w, g, line, _base(w, x, z) + float(p["foot"]), float(p.get("soft", 3)), float(p.get("wild", 0)), p.get("only"), i, r=r, rough=float(p.get("rough", 0)), within=first if p.get("within") else None)
                        first = first or line
                        w.data.setdefault("told_land", []).append(line.buffer(float(p.get("soft", 3))))  # (known by whoever looked: no rule may lay it anew)
                        if float(p.get("soft", 3)) <= 3 and float(p.get("wild", 0)) <= 2:
                            w.data.setdefault("told_level", []).append(line)  # a floor or a top with its edge: no guess about cliffs lifts it
                        if float(p.get("soft", 3)) <= 1 and not p.get("wild"):
                            w.data.setdefault("cut", []).append(line)  # no edge of nature's: the rock beside it was cut too
                        shaped.append(str(t["thing"]))
            except (No, KeyError, TypeError, ValueError):
                break  # `stand` says what is wrong with it
    if shaped:
        w.note("land shaped by hand", "inferred", "whoever looked", "where the survey is too coarse: " + ", ".join(dict.fromkeys(shaped)))


def drowned(w) -> list:
    """Outlines of `ground` told to lie a metre or more under the sea: water under a pier that the map draws as land. The coast is made round them."""
    from .earth import No
    out = []
    for t in said(w):
        try:
            deep = [p for p in t["parts"] if p["is"] == "ground" and float(p["foot"]) < -1 and not p.get("only")]
            if deep:
                x, z = _spot(w, t)
                y = float(w.height(x, z)[0]) + w.origin_elevation  # (over the sea)
                out += [shapely.Polygon([(x + a, z + b) for a, b in (_turned(*q, float(t.get("turn", 0))) for q in p["line"])]).buffer(0) for p in deep if y + float(p["foot"]) < -1]
        except (No, KeyError, TypeError, ValueError):
            continue  # `stand` says what is wrong with it
    return out


LAID = .10  # metres: how far the ground stays under a floor it is raised to. The map's own path along it is laid up to 8 cm thick on that ground, and showed through as gray stains


STOREY = 3.5  # metres: a floor lies farther below than this at the foot of a wall that holds the ground up. The top of that wall was taken for a stair of the floor, and the street's sidewalk behind it fell into the river's walk (Wacker Drive)


def floors(w) -> None:
    """Where a thing brings a pavement, a pool or a floor of its own, the ground makes room for it: a hand's breadth lower, and not
    standing through it in lumps."""
    from .earth import No
    g, low, up, pits = w.grids[0], None, None, []
    treads, crests = np.full((g.n, g.n), 1e4, np.float32), np.full((g.n, g.n), -1e4, np.float32)  # the lowest step in each cell, and the highest
    slabs = np.full((g.n, g.n), -1e4, np.float32)  # the broad top that one sees in the middle of each cell
    borne = np.full((g.n, g.n), -1e4, np.float32)  # the top of what the ground fills from below, whatever terrace carries it: else one walked into it as into a hall
    for t in said(w):
        try:
            x, z = _spot(w, t)
            if not g.contains(x, z, 60):
                continue
            M = moved(make([{**p, "smooth": 1} if p["is"] == "skin" else p for p in check(t["parts"])]), float(t.get("turn", 0)), (x, _base(w, x, z), z))  # (a sheet in its own few large faces: in small ones a walk is no broader than a sill)
        except (No, KeyError, TypeError, ValueError):
            continue  # `stand` says what is wrong with it
        for p in t["parts"]:
            if p["is"] == "prism" and p.get("walked"):  # the ground itself comes up inside it, to carry people: a step in from its edge, or its slope would show outside
                line = shapely.Polygon([(x + a, z + b) for a, b in (_turned(*q, float(t.get("turn", 0))) for q in p["line"])]).buffer(-1.0 - g.cell)
                if not line.is_empty:
                    on = _raster([(line, 1)], g)
                    borne[on] = np.maximum(borne[on], _base(w, x, z) + float(p.get("foot", 0)) + float(p["tall"]) - .06)
            if p["is"] == "amphitheatre" and (hole := arena.pit(p)):  # the cellars under the sand lie open
                line = shapely.Polygon([(x + a, z + b) for a, b in (_turned(*q, float(t.get("turn", 0))) for q in hole[0])])
                pits.append((line, _base(w, x, z) - hole[1]))
        if not len(M.T):
            continue
        A, B, C = (np.asarray(M.P, float)[np.asarray(M.T)[:, i]] for i in range(3))
        n = np.cross(B - A, C - A)
        area = np.linalg.norm(n, axis=1) / 2
        level = np.abs(n[:, 1]) > 1.94 * area
        rim = np.linalg.norm(B - A, axis=1) + np.linalg.norm(C - B, axis=1) + np.linalg.norm(A - C, axis=1)
        flat = level & (area > 1.5) & (2 * area > .1 * rim)  # (the foot of a thin facing, however long, is no floor)
        cut = lambda which: [(shapely.Polygon(q[:, [0, 2]]), float(q[:, 1].min())) for q in _parted(np.stack([A, B, C], 1)[which])]
        if flat.any():
            low = np.full((g.n, g.n), -1e4, np.float32) if low is None else low
            near_by = level & (area > .05) & (np.abs(A[:, 1] - w.height(A[:, 0], A[:, 2])) < 4)
            under = lambda q: [(p, math.floor(y * 20 + .02) / 20) for p, y in q]  # never above the floor itself: rounded up, the ground came through it in rags
            tops = list(_heights(under(cut(near_by & (n[:, 1] > 0)) + _copings(M, w)), g, True, fine=2))
            P = np.asarray(M.P, float)
            r, c = g.rc(P[:, 0], P[:, 2])
            here = np.s_[max(int(r.min()) - 6, 0):max(int(r.max()) + 7, 0), max(int(c.min()) - 6, 0):max(int(c.max()) + 7, 0)]  # the rest of the land is not asked
            slim = 2 * area < 1.0 * np.sqrt(np.max([((A - B)**2).sum(1), ((B - C)**2).sum(1), ((C - A)**2).sum(1)], axis=0))  # the sill of a window, a tread
            crown = np.full((g.n, g.n), -1e4, np.float32)  # the highest top it has in each cell
            for y, at in _heights(under(cut(flat & slim & (n[:, 1] > 0))), g, fine=2):
                crown[at] = np.maximum(crown[at], y)
                at &= np.abs(w.ground[0] - y) < 1.8
                treads[at], crests[at] = np.minimum(treads[at], y), np.maximum(crests[at], y)
            for y, at in _heights(under(cut(flat & ~slim & (n[:, 1] > 0))), g, fine=2):
                crown[at] = np.maximum(crown[at], y)
                at &= np.abs(w.ground[0] - y) < 1.8
                slabs[at] = np.maximum(slabs[at], y)
            crown = ndimage.maximum_filter(crown, 3)
            for y, at, narrow, back in [(*q, k, b) for k in (False, True) for b in (True, False) for q in _heights(under(cut(flat & (slim == k) & ((n[:, 1] < 0) == b))), g, fine=2)]:
                if back:  # nor is the underside of a block that is let into a slope: the ground went down to it before the wall, and that was a trench (Old Jaffa)
                    at &= crown < y + .02
                if narrow:  # a sill high over a floor is not one to stand on, nor what lies between the floor's end and the sill
                    walk = ndimage.minimum_filter(np.where(low[here] > -1e3, low[here], 1e4), 5)
                    over = at[here] & (walk < y - 1.4) & (walk > w.ground[0][here] - STOREY)
                    low[here] = np.where(over, walk, low[here])
                    at[here] &= ~over
                near = at & (np.abs(w.ground[0] - y) < 1.8)  # a roof or a deck over it is no floor
                if not near.any():
                    continue
                for top, on in tops:  # nor is the underside of a kerb, or the top of a wall that has a coping on it
                    if y + .15 < top < y + 1.2:
                        near &= ~on
                near[here] |= ndimage.binary_dilation(near[here], iterations=max(round(3 / g.cell), 1)) & at[here] & (w.ground[0][here] > y)  # at the foot of a wall the laser's grid has a slope
                low[near] = np.maximum(low[near], y - .12)  # the top of a slab, not its underside
                up = np.full((g.n, g.n), -1e4, np.float32) if up is None else up
                onto = at & (w.ground[0] < y - LAID) & (w.ground[0] > y - 1.4)  # a pavement laid over lower ground: people and flowers stand on it, not in it
                if onto.any():  # with its kerb; but a rail, a bench or a table top is not broad enough for one
                    onto[here] = ndimage.binary_opening(np.logical_or.reduce([at[here], *(on[here] for top, on in tops if -.01 < top - y < .25)]), np.ones((3, 3)))  # (not a floor that lies lower, or along a sloping walk the ground came through its lower end)
                    if t.get("instead"):  # of a house the outermost step stays low: from there the ground would slope down outside its walls, as a heap against them
                        onto[here] &= ndimage.binary_erosion(at[here], np.ones((3, 3))) | (w.ground[0][here] > y - .3)
                    onto &= (w.ground[0] < y - LAID) & (w.ground[0] > y - 1.4)
                up[onto] = np.maximum(up[onto], y - LAID)
    if low is not None:
        # A cell is as broad as three steps: laid under the highest of them, or level with its neighbour, the ground came through those below
        foot = ndimage.minimum_filter(treads, 3)
        steps = (foot < 1e3) & ((treads < 1e3) | (low > -1e3)) & (ndimage.maximum_filter(crests, 3) - foot > .1) & (foot > w.ground[0] - STOREY)
        low[steps] = np.where(low[steps] > -1e3, np.minimum(low[steps], foot[steps] - .04), foot[steps] - .04)
        if up is not None:
            up[steps] = np.where(up[steps] > -1e3, np.minimum(up[steps], foot[steps] - .04), -1e4)
        # So too where slabs lie on each other as steps, each broader than the one it carries: of these no tread is a face of its own, and
        # the edge of the next one up hides from a cell what it stands on
        open_ = slabs > -1e3
        low[open_] = np.maximum(low[open_], slabs[open_] - .12)
        if up is not None:
            up[open_] = np.minimum(up[open_], slabs[open_] - LAID)
        broad = np.where(low > -1e3, low + .12, 1e4)
        below = ndimage.minimum_filter(broad, 3)
        stack = (broad < 1e3) & (broad - below > .08) & (broad - below < 1.8)  # (a house's own floor by a yard outside it, or the ground pokes through the foot of its wall in a row of tilted slabs)
        low[stack] = np.minimum(low[stack], below[stack] - .04)
        if up is not None:
            up[stack] = np.minimum(up[stack], low[stack])
    if (borne > -1e3).any():
        up = np.maximum(borne, up if up is not None else -1e4)
    if up is not None:
        if (wet := (w.data.get("wet") or {}).get(0)) is not None:
            up[wet] = -1e4
        w.ground[0] = np.maximum(w.ground[0], up).astype(w.ground[0].dtype)
        low = np.where(up > -1e3, np.maximum(low, up), low)
    for y, at in _heights(pits, g):
        low = np.full((g.n, g.n), -1e4, np.float32) if low is None else low
        low[at] = y
    if low is not None:
        w.data["floored"] = low > -1e3  # `apron` leaves it as it is
        was = w.ground[0]
        w.ground[0] = np.where(low > -1e3, np.minimum(was, low), was).astype(was.dtype)
        _unpaved(w, was - w.ground[0])


def _unpaved(w, sunk: np.ndarray | None = None) -> None:
    """A square of the map's that lies where a thing brings a floor is under that floor: its slabs came through it as gray stains. `sunk`: how much lower the ground is laid there."""
    if not w.data.get("squares"):
        return
    P, tri = w.data["squares"]
    P, tri, g = np.array(P), np.asarray(tri).reshape(-1, 3), w.grids[0]
    r, c = (np.rint(q).astype(int) for q in g.rc(P[:, 0], P[:, 1]))
    inside = (r >= 0) & (c >= 0) & (r < g.n) & (c < g.n)
    under = np.zeros(len(P), bool)
    under[inside] = ndimage.binary_dilation(w.data["floored"], np.ones((3, 3)))[r[inside], c[inside]]  # (a wall's coping at its edge is of the floor too)
    if under.any():
        rise = g.sample(sunk, P[under, 0], P[under, 1]).clip(0, .05) if sunk is not None else 0.  # (most of the way up to that floor again: all the way down, there was a dark slit along its whole edge)
        P[under, 2] = np.minimum(P[under, 2], .02) + rise  # over the ground, which lies lower there: at the floor's edge a slab goes down under it (but at 0 it is none to the viewer, and the ground stood through it in shards)
        deep = np.zeros(len(P), bool)  # what is taken out lies well inside: taken out up to the very edge, its cells left a gap beside the floor in zigzags
        deep[inside] = ndimage.binary_erosion(w.data["floored"], np.ones((3, 3)))[r[inside], c[inside]]
        w.data["squares"] = P, tri[~deep[tri].all(1)].astype(w.data["squares"][1].dtype).reshape(-1, *np.shape(w.data["squares"][1])[1:])


def _levels(w, houses: bool = True) -> dict:
    """The level faces that things bring, by thing and height, but for sills and the like."""
    from .earth import No
    g, by = w.grids[0], {}
    for t in said(w):
        if t.get("instead") and not houses:
            continue
        try:
            x, z = _spot(w, t)
            if not g.contains(x, z, 60):
                continue
            M = moved(make(check(t["parts"])), float(t.get("turn", 0)), (x, (w.data.get("things_base") or {}).get((round(x, 2), round(z, 2)), float(w.height(x, z)[0])), z))
        except (No, KeyError, TypeError, ValueError):
            continue
        if not len(M.T):
            continue
        q = np.asarray(M.P, float)[np.asarray(M.T)]
        n = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
        area, longest = np.linalg.norm(n, axis=1) / 2, np.linalg.norm(q - np.roll(q, 1, 1), axis=2).max(1)
        for f in q[(np.abs(n[:, 1]) > 1.94 * area) & (area > 1.5) & (2 * area > longest)]:  # level, and not as slim as a sill
            by.setdefault((round(x, 2), round(z, 2), round(float(f[:, 1].min()), 1)), []).append(shapely.Polygon(f[:, [0, 2]]).buffer(.01))
    return by


def walks(w) -> np.ndarray:
    """The cells on which a thing lays a walk or a yard of its own, about as high as the ground there. It brings its own edge as well."""
    g, floors = w.grids[0], [(shapely.union_all(q), y) for (*_, y), q in _levels(w, houses=False).items()]
    out = np.zeros((g.n, g.n), bool)
    for y in sorted({y for q, y in floors if q.area > 20}):
        out |= _raster([(q, 1) for q, v in floors if v == y and q.area > 20], g) & (np.abs(w.ground[0] - y) < 1.8)
    return out


def gutters(w, wide: float = 1.5) -> None:
    """The tar runs up to a sidewalk that a thing brings. The street's own edge keeps off the wall such a sidewalk hangs on (`hems`), and between the
    two a strip of the ground showed, paved in another stone and ragged (Wacker Drive). Where the street has a kerb of its own there is none."""
    from . import surface
    g, k, tar = w.data["fine"], w.data["classes"][0], w.data.get("tar")
    walks = [q for (*_, y), faces in _levels(w).items() for q in [shapely.union_all(faces)] if q.area > 20 and _lies(w, q, y)]
    if tar is None or tar.is_empty or not walks:
        return
    walks = shapely.union_all(walks)
    gap = walks.buffer(wide).intersection(tar.buffer(wide)).difference(shapely.union_all([walks, tar]))
    if len(kerbs := np.asarray(w.data.get("kerbs", np.zeros((0, 2))))):
        at = shapely.points(kerbs[:, :2])
        at = at[shapely.STRtree(at).query(gap, predicate="dwithin", distance=1.0)] if not gap.is_empty else at[:0]
        gap = gap.difference(shapely.union_all(shapely.buffer(at, 1.5)))
    if gap.area < 1:
        return
    k[(surface.rasterize([(gap.buffer(g.cell / 2), 1)], g) > 0) & np.isin(k, (surface.PAVING, surface.COBBLE))] = surface.ASPHALT


def _lies(w, q, y: float) -> bool:
    """Whether a floor lies on the ground, and not over a cellar or in a house."""
    p = q.representative_point()
    return abs(float(w.height(p.x, p.y)[0]) - y) < .5


def hems(w) -> None:
    """Where a floor that a thing brings lies at the foot of a wall that holds up the street above it: the strip of it along the wall, and
    the wall. No street or pavement is laid there, or it would hang down over the wall as a cloth does, for the map draws many a street too
    broad. `paving` asks for it, so this comes before the streets are laid, and `floors` after."""
    g, by, w.data["hems"] = w.grids[0], _levels(w), []
    ground = w.ground[0]
    for (*_, y), q in by.items():
        if (floor := shapely.union_all(q)).area < 20:
            continue
        for part in getattr(floor, "geoms", [floor]):
            in_ = shapely.get_coordinates(shapely.segmentize(part.buffer(-1.5).boundary, 2.))
            if not len(in_) or abs(np.median(g.sample(ground, in_[:, 0], in_[:, 1])) - y) > 1.5:
                continue  # a cellar's, or a storey's
            at = shapely.get_coordinates(shapely.segmentize(part.buffer(3).boundary, 2.))
            at = at[g.sample(ground, at[:, 0], at[:, 1]) > y + 2.5]
            if len(at) > 2:
                w.data["hems"].append(part.buffer(2.2, join_style="mitre").intersection(shapely.union_all(shapely.buffer(shapely.points(at), 5.5))))


def backs(w) -> None:
    """Told walls that hold up the ground behind them keep it behind them. A survey a metre wide sees no upright step but a slope, whose upper end
    stands behind the wall and whose foot lies before it: it would come through the wall as a gray cone. What lies before the wall lies as low as
    the ground a few steps on. Comes before the streets are laid (they hang on the ground), and leaves each thing standing as high as it did."""
    from .earth import No
    g, G = w.grids[0], w.ground[0]
    new = G.copy()
    for t in said(w):
        try:
            x, z = _spot(w, t)
            if not g.contains(x, z, 60):
                continue
            y, turn, walls = float((w.data.get("things_base") or {}).get((round(x, 2), round(z, 2)), w.height(x, z)[0])), float(t.get("turn", 0)), []
            for p in (q for p in check(t["parts"]) for q in unfold(p)):
                if p["is"] == "wall" and "times" not in p and not p.get("bend"):
                    line = shapely.LineString([p["from"], p["to"]]).buffer(max(float(p.get("thick", .3)), .1) / 2, cap_style="flat")
                elif p["is"] == "prism" and "times" not in p and p.get("top", 1) == 1:
                    line = shapely.Polygon(p["line"])
                else:
                    continue
                if float(p["tall"]) < 1 or not line.is_valid or 2 * line.area > .9 * line.length or line.length < 4:
                    continue
                own = p.get("at", (0, 0, 0))
                q = np.column_stack(_turned(*np.array(line.exterior.coords).T, float(p.get("turn", 0)), (own[0], own[-1])))
                walls.append((shapely.Polygon(np.column_stack(_turned(*q.T, turn)) + (x, z)), y + float(p.get("foot", 0)) + float(p["tall"]), 2 * line.area / line.length))
        except (No, KeyError, TypeError, ValueError):
            continue  # `stand` says what is wrong with it
        for wall, top, thick in walls:
            (x0, z0, x1, z1) = wall.buffer(2.6).bounds
            r, c = g.rc(np.array([x0, x1]), np.array([z0, z1]))
            r0, r1, c0, c1 = (int(np.clip(v, 0, g.n)) for v in (r.min(), r.max() + 2, c.min(), c.max() + 2))
            R, C = (v.ravel() for v in np.mgrid[r0:r1, c0:c1])
            if not len(R):
                continue
            X, Z = g.cx - g.half + (C + .5) * g.cell, g.cz - g.half + (R + .5) * g.cell
            at = shapely.points(X, Z)
            in_, off = shapely.contains(wall, at), shapely.distance(wall, at)
            m = ~in_ & (off < 1.9) & (off > .02)
            if not m.any():
                continue
            foot = shapely.get_coordinates(shapely.line_interpolate_point(wall.exterior, shapely.line_locate_point(wall.exterior, at[m])))
            out = (np.column_stack([X, Z])[m] - foot) / off[m][:, None]
            here = np.median([g.sample(G, *(foot + out * d).T) for d in (1.6, 2.1, 2.6, 3.1)], 0)
            there = np.median([g.sample(G, *(foot - out * (thick + d)).T) for d in (1., 1.6, 2.2)], 0)
            low = (there > here + 1) & (top > here + .8)
            if not low.any():
                continue
            i, j = R[m][low], C[m][low]
            new[i, j] = np.minimum(new[i, j], here[low] + .05)
            back = (here > there + 1) & (top > there + .8) & (off[m] + thick < g.cell)  # so near behind a thin wall that the step would begin there and end before it
            new[R[m][back], C[m][back]] = np.minimum(new[R[m][back], C[m][back]], there[back] + .05)
            if in_.any():  # and under the wall itself: its back hides the step
                near, far = np.column_stack([X, Z])[in_], np.column_stack([X, Z])[m][low]
                d = np.hypot(*(near[:, None] - far[None]).transpose(2, 0, 1))
                k = d.argmin(1)
                ok = d.min(1) < 1.6 * g.cell
                new[R[in_][ok], C[in_][ok]] = np.minimum(new[R[in_][ok], C[in_][ok]], here[low][k[ok]] + .05)
    gone = G - new > .01
    if not gone.any():
        return
    wide = ndimage.binary_dilation(gone, iterations=2)
    for t in said(w):  # who stood on what is taken away stands as high as before
        try:
            x, z = _spot(w, t)
        except (KeyError, ValueError):
            continue
        if g.contains(x, z, 0) and wide[tuple(int(np.clip(v, 0, g.n - 1)) for v in np.rint(g.rc(x, z)))]:
            _base(w, x, z)
    w.ground[0] = new


def _thin(p: dict) -> bool:
    """A prism that is a wall along a bent line: long, upright, no broader than one."""
    q = shapely.Polygon(p["line"])
    return p.get("top", 1) == 1 and q.is_valid and q.length >= 4 and 2 * q.area <= .9 * q.length


def _walked_over(w, runs: list) -> list:
    """A surveyed wall ends under a walk that a place tells of before its face and as high as its top: its coping and its parapet stood in the
    middle of the pavement."""
    from .earth import No
    g, floors = w.grids[0], []
    for t in said(w):
        try:
            x, z = _spot(w, t)
            walks = [{**p, "smooth": 1} for p in check(t["parts"]) if p["is"] == "skin"] if g.contains(x, z, 60) else []
            if not walks:
                continue
            M = moved(make(walks), float(t.get("turn", 0)), (x, (w.data.get("things_base") or {}).get((round(x, 2), round(z, 2)), float(w.height(x, z)[0])), z))
        except (No, KeyError, TypeError, ValueError):
            continue  # `stand` says what is wrong with it
        q = np.asarray(M.P, float)[np.asarray(M.T)]
        n = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
        floors += [(shapely.Polygon(f[:, [0, 2]]), float(f[:, 1].mean())) for f in q[(n[:, 1] > 1.94 * np.linalg.norm(n, axis=1) / 2) & (n[:, 1] > .1)]]
    if not floors:
        return runs
    tree, high, out = shapely.STRtree([q for q, _ in floors]), np.array([y for _, y in floors]), []
    for q, top, foot, *rest in runs:
        q, top, foot = (np.asarray(v, float) for v in (q, top, foot))
        far = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
        s = np.unique(np.r_[far, np.linspace(0, far[-1], int(far[-1] / .5) + 2)])
        at, y1, y0 = np.column_stack([np.interp(s, far, q[:, k]) for k in (0, 1)]), np.interp(s, far, top), np.interp(s, far, foot)
        d = np.gradient(at, s, axis=0) if len(s) > 1 else np.zeros_like(at)
        out_ = shapely.points(at + 1.2 * np.column_stack([-d[:, 1], d[:, 0]]) / np.maximum(np.hypot(*d.T), 1e-6)[:, None])  # before its face, where the ground is low (see `faced`)
        i, j = tree.query(out_, predicate="intersects")
        m = (high[j] > y1[i] - .5) & (high[j] < y1[i] + 1) & (high[j] > y0[i] + .7)
        over = np.full(len(s), np.inf)
        np.minimum.at(over, i[m], high[j[m]])
        under = np.isfinite(over)
        if not under.any():
            out.append((q, top, foot, *rest))
            continue
        for hid in (True, False):
            parts, n = ndimage.label(under == hid)
            for k in range(1, n + 1):
                e = np.flatnonzero(parts == k)
                if not hid:
                    e = np.arange(max(e[0] - 1, 0), min(e[-1] + 2, len(s)))  # as far as where the walk begins
                if len(e) > 1:
                    out.append((at[e], np.minimum(y1[e], over[e] - .25), y0[e], rest[0], True, *rest[2:]) if hid else (at[e], y1[e], y0[e], *rest))
    return out


def faced(w) -> None:
    """Where the survey saw a wall and a place tells the same one in parts, the told one stands: the survey's, a step off, came through its face as a
    slab of concrete. Only what a told wall (or a thin prism) without openings hides from foot to top is taken out; what goes on past its ends stays.
    The ground follows: high as far as the back of the told wall (embank.moved)."""
    from . import embank
    from .earth import No
    if w.data.get("embanked"):
        w.data["embanked"] = _walked_over(w, w.data["embanked"])
    runs = w.data.get("embanked")
    if not runs:
        return
    g, told = w.grids[0], []
    for t in said(w):
        try:
            x, z = _spot(w, t)
            if not g.contains(x, z, 60):
                continue
            y, turn = float((w.data.get("things_base") or {}).get((round(x, 2), round(z, 2)), w.height(x, z)[0])), float(t.get("turn", 0))
            for p in (q for p in check(t["parts"]) for q in unfold(p)):
                if p["is"] == "wall" and not p.get("bend") and not p.get("holes"):
                    line, make, thick = [p["from"], p["to"]], shapely.LineString, float(p.get("thick", .3)) / 2  # (measured from its middle)
                elif p["is"] == "prism" and _thin(p):
                    line, make = p["line"], shapely.Polygon
                    thick = 2 * make(line).area / make(line).length
                else:
                    continue
                if "times" in p or float(p["tall"]) < 1:
                    continue
                own = p.get("at", (0, 0, 0))
                q = np.column_stack(_turned(*np.array(line, float).T, float(p.get("turn", 0)), (own[0], own[-1])))
                foot = y + float(p.get("foot", 0))
                told.append((make(np.column_stack(_turned(*q.T, turn)) + (x, z)), foot, foot + float(p["tall"]), thick))
        except (No, KeyError, TypeError, ValueError):
            continue  # `stand` says what is wrong with it
    if not told:
        return
    tree, foots, tops, deep = shapely.STRtree([q for q, *_ in told]), *(np.array(v) for v in list(zip(*told))[1:])
    left, moved = [], []
    for q, top, foot, *rest in runs:
        q, top, foot = (np.asarray(v, float) for v in (q, top, foot))
        far = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
        if far[-1] < .5:
            left.append((q, top, foot, *rest))
            continue
        s = np.unique(np.r_[far, np.linspace(0, far[-1], int(far[-1] / .5) + 2)])
        at, y1, y0 = np.column_stack([np.interp(s, far, q[:, k]) for k in (0, 1)]), np.interp(s, far, top), np.interp(s, far, foot)
        hidden = np.zeros(len(s), bool)
        i, j = tree.query(shapely.points(at), predicate="dwithin", distance=1.6)
        hidden[i[(tops[j] > y1[i] - .5) & (foots[j] < y0[i] + .3)]] = True
        hidden = ndimage.binary_opening(np.pad(hidden, 4, mode="edge"), np.ones(9))[4:-4]  # (a wall that only crosses it hides nothing)
        if not hidden.any():
            left.append((q, top, foot, *rest))
            continue
        d = np.gradient(at, s, axis=0)
        low = at + 1.6 * np.column_stack([-d[:, 1], d[:, 0]]) / np.maximum(np.hypot(*d.T), 1e-6)[:, None]  # out from the wall: the high ground is where z falls as x grows along it
        parts, n = ndimage.label(hidden)
        for k in range(1, n + 1):
            e = np.flatnonzero(parts == k)
            by = shapely.points(low[e])
            at_ = tree.nearest(by)
            face = shapely.get_coordinates(shapely.get_point(shapely.shortest_line([told[m][0] for m in at_], by), 0))
            keep = [0]
            for m in range(1, len(e)):  # onward only: round a corner of the told wall the nearest point goes back and forth
                if (face[m] - face[keep[-1]]) @ d[e[m]] > .2:
                    keep.append(m)
            if len(keep) > 1:
                moved.append((face[keep], y1[e][keep], y0[e][keep], deep[at_][keep]))
        parts, n = ndimage.label(~hidden)
        for k in range(1, n + 1):
            e = np.flatnonzero(parts == k)
            if s[e[-1]] - s[e[0]] > .6:
                e = e[np.isin(s[e], far) | (e == e[0]) | (e == e[-1])]
                left.append((at[e], y1[e], y0[e], *rest))
    w.data["embanked"] = left
    embank.moved(w, moved)


def treads(w, n: int = 2048) -> np.ndarray | None:
    """How far the floor a thing brings lies over the ground, in 2 mm, `n` cells a side of the nearest ring: `floors` lays the ground a hand's
    breadth lower, and whoever stood on that would be in the floor up to the ankles. Seats, kerbs and tables are not broad enough to count."""
    from .earth import No
    g = w.grids[0]
    cell, left, up = 2 * g.half / n, (g.cx - g.half, g.cz - g.half), None
    for t in said(w):
        try:
            x, z = _spot(w, t)
            if not g.contains(x, z, 60):
                continue
            M = moved(make(check(t["parts"])), float(t.get("turn", 0)), (x, _base(w, x, z), z))
        except (No, KeyError, TypeError, ValueError):
            continue
        if not len(M.T):
            continue
        q = np.asarray(M.P, float)[np.asarray(M.T)]
        u = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
        q, u = (a[(u[:, 1] > .97 * np.linalg.norm(u, axis=1)) & (u[:, 1] > .1)] for a in (q, u))  # level, and looking up
        mid = q.mean(1)
        near = np.abs(mid[:, 1] - w.height(mid[:, 0], mid[:, 2])) < .6
        for (a, b, c), v in zip(q[near], u[near]):
            f = np.stack([a, b, c])[:, [0, 2]]
            (i0, j0), (i1, j1) = (np.clip(k, 0, n).astype(int) for k in (np.floor((f.min(0) - left) / cell), np.ceil((f.max(0) - left) / cell)))
            if i1 <= i0 or j1 <= j0:
                continue
            X, Z = left[0] + (np.arange(i0, i1) + .5) * cell, left[1] + (np.arange(j0, j1)[:, None] + .5) * cell
            in_ = np.logical_and.reduce([(Z - p[2]) * (r[0] - p[0]) - (X - p[0]) * (r[2] - p[2]) <= 1e-6 for p, r in ((a, b), (b, c), (c, a))])
            if in_.any():
                up = np.full((n, n), -1e4, np.float32) if up is None else up
                y = a[1] - (v[0] * (X - a[0]) + v[2] * (Z - a[2])) / v[1]
                up[j0:j1, i0:i1] = np.maximum(up[j0:j1, i0:i1], np.where(in_, y, -1e4))
    if w.data.get("sunk") is not None:  # and the steps, whose ground lies out of sight under them
        from . import stairs
        climbs = stairs.treads(w, *np.meshgrid(left[0] + (np.arange(n) + .5) * cell, left[1] + (np.arange(n) + .5) * cell))
        up = climbs if up is None else np.maximum(up, climbs)
    if w.data.get("ghats"):
        from . import ghats
        climbs = ghats.treads(w, *np.meshgrid(left[0] + (np.arange(n) + .5) * cell, left[1] + (np.arange(n) + .5) * cell))
        up = climbs if up is None else np.maximum(up, climbs)
    if up is None:
        return None
    r, c = np.nonzero(up > -1e3)
    over = np.zeros((n, n), np.float32)
    over[r, c] = up[r, c] - w.height(left[0] + (c + .5) * cell, left[1] + (r + .5) * cell)
    good = ndimage.binary_opening((over > .01) & (over < .5), np.ones((3, 3)))
    if not good.any():
        return None
    far, near = ndimage.distance_transform_edt(~good, return_indices=True)
    over = np.where(good, over, np.where((over >= .01) & (far * cell < 1.6), over[tuple(near)], 0))  # under a bench the floor goes on
    return np.round(over * 500).astype(np.uint8)


def _level(w, g, line, y: float, soft: float, wild: float = 0, only: str | None = None, seed: int = 0, r: int = 0, rough: float = 0, within=None) -> None:
    """The land brought to one height inside an outline, and led back to its own within `soft` metres round it: a garden, a terrace, or a gorge
    that the survey is too coarse to know. Its edge wanders by up to `wild` metres, as rock does; `only` up fills and never digs, down the reverse."""
    from . import surface
    inside = surface.rasterize([(line, 1)], g) > 0
    if not inside.any():  # told beyond the edge of the finest survey: nothing to lay, and no distance to it either
        return
    away = (ndimage.distance_transform_edt(~inside) - ndimage.distance_transform_edt(inside)) * g.cell + .5 * g.cell
    if wild:  # bays and noses of three sizes
        rng, sway = np.random.default_rng(seed + 11), 0
        for size, much in ((26, .55), (11, .3), (4.5, .15)):
            n = ndimage.gaussian_filter(rng.standard_normal(away.shape), size / g.cell / 2.4)
            sway = sway + much * n / max(float(n.std()), 1e-9)
        away = away + np.clip(sway * wild * .5, -wild, wild)
    k = np.clip(1 - away / max(soft, g.cell), 0, 1)
    k = k * k * (3 - 2 * k)
    if within is not None:
        k = k * (surface.rasterize([(within, 1)], g) > 0)
    h = w.ground[r]
    if rough:  # bare limestone: humps, and shelves that break off along their beds
        rng, lay = np.random.default_rng(seed + 29), 0
        for size, much in ((17, .5), (6, .3), (2.4, .2)):
            n = ndimage.gaussian_filter(rng.standard_normal(h.shape), max(size / g.cell / 2.4, .5))
            lay = lay + much * n / max(float(n.std()), 1e-9)
        step = lay * 2.2
        shelf = np.clip((step - np.floor(step)) * 3 - 1, 0, 1)
        y = y + rough * np.clip(.35 * lay + .65 * (np.floor(step) + shelf * shelf * (3 - 2 * shelf)) / 2.2, -1.6, 1.6) * .5
    new = h * (1 - k) + y * k
    w.ground[r] = (np.maximum(h, new) if only == "up" else np.minimum(h, new) if only == "down" else new).astype(h.dtype)


def docks(w) -> None:
    """Where a building goes down to the water it stands in, with a dock under it or a round foot of its own, the bank under its edge
    gives way: the survey saw its terrace from above, as high as the street, and would stand before the dock as a cliff."""
    from .earth import No
    g, wet = w.grids[0], w.data["wet"].get(0) if w.data.get("wet") else None
    if wet is None or not wet.any() or not w.data.get("water_level") or w.data["water_level"][0] is None:
        return
    lab, n = ndimage.label(wet)
    broad = np.r_[False, np.bincount(lab.ravel(), minlength=n + 1)[1:] * g.cell**2 > 3000][lab]  # not the pool on a square
    if not broad.any():
        return
    level, under = w.data["water_level"][0], np.zeros((g.n, g.n), bool)
    far, (i, j) = ndimage.distance_transform_edt(~broad, return_indices=True)
    for t in said(w):
        try:
            x, z = _spot(w, t)
            if not t.get("instead") or not g.contains(x, z, 60):
                continue
            M = moved(make(check(t["parts"])), float(t.get("turn", 0)), (x, _base(w, x, z), z))
        except (No, KeyError, TypeError, ValueError):
            continue
        P0 = np.asarray(M.P, float)
        P = P0[np.unique(np.asarray(M.T))] if len(M.T) else np.zeros((0, 3))
        r, c = (np.clip(np.rint(q).astype(int), 0, g.n - 1) for q in g.rc(P[:, 0], P[:, 2]))
        deep = P[:, 1] < level[i[r, c], j[r, c]] - 1
        low = P[deep]
        if (far[r, c][deep] * g.cell < 12).any() and (hull := shapely.MultiPoint(low[:, [0, 2]]).convex_hull).area > 60:
            edge = _raster([(hull.buffer(2.5), 1)], g) & ~wet & (far * g.cell < 7)
            if edge.any() and np.median((w.ground[0] - level[i, j])[edge]) > 4:  # (a low quay in front of it is one that people walk on)
                under |= edge
                q = np.stack([P0[np.asarray(M.T)[:, k]] for k in range(3)], 1)  # and a spur of the bank left standing before the dock's own floor
                flat = (np.ptp(q[..., 1], axis=1) < .05) & (np.abs(q[:, 0, 1] - np.median(level[broad]) - 1) < 3)
                foot = [(p, 1) for t_ in q[flat] if (p := shapely.Polygon(t_[:, [0, 2]])).area > 1.5]
                if foot:
                    spur = (w.ground[0] - level[i, j] > 1.5) & _raster([(hull.buffer(9), 1)], g)  # (looked at by itself: at its end it may hang on the next lot's bank)
                    left, m = ndimage.label(~wet & ~under & ~(floor := _raster(foot, g)) & spur)
                    small, by = np.bincount(left.ravel(), minlength=m + 1) * g.cell**2 < 400, np.zeros(m + 1, bool)
                    by[np.unique(left[ndimage.binary_dilation(edge, iterations=3)])] = True
                    shore = np.isin(np.arange(m + 1), left[ndimage.binary_dilation(~wet & ~under & ~floor & (left == 0))])  # what hangs on the land behind is the land,
                    by &= np.isin(np.arange(m + 1), left[ndimage.binary_dilation(wet)]) | ~shore  # unless there is water before it
                    by[0] = False
                    under |= (small & by)[left]
    if not under.any():
        return
    bed = level[i, j] - 2.5
    for q in (w.ground[0], w.data["survey"]):
        q[under] = np.minimum(q, bed)[under]
    level[under] = level[i, j][under]
    w.data["wet"][0] = wet | under
    if w.data.get("water_wet") and w.data["water_wet"][0] is not None:
        w.data["water_wet"][0] = w.data["water_wet"][0] | under
    w.data["docked"] = under


def _raster(shapes: list[tuple], g) -> np.ndarray:
    from . import surface
    return surface.rasterize(shapes, g) > 0


def _copings(M, w) -> list[tuple]:
    """The tops of the level bars that lie near the ground: the edge of a quay, a kerb."""
    out = []
    for px, py, pz, wide, qx, qy, qz, high, *_ in M.members:
        run = math.hypot(qx - px, qz - pz)
        if wide > .3 and run > .5 and abs(qy - py) < .1 * run and abs(py - float(w.height(px, pz)[0])) < 4:
            out.append((shapely.LineString([(px, pz), (qx, qz)]).buffer(wide / 2, cap_style="flat"), (py + qy + high) / 2))
    return out


def _parted(q: np.ndarray, most: float = .1) -> np.ndarray:
    """Triangles cut in two until none goes up by more than `most`: a walk told in slabs of a dozen metres climbs by half a metre in each, and the ground
    laid under the lowest corner of it was a trench beside it."""
    done = []
    for _ in range(14):
        steep = np.ptp(q[:, :, 1], axis=1) > most
        done.append(q[~steep])
        if not (q := q[steep]).size:
            break
        k = np.argmax([((q[:, i] - q[:, (i + 1) % 3])**2).sum(1) for i in range(3)], axis=0)
        a, b, c = (q[np.arange(len(q)), (k + i) % 3] for i in range(3))
        m = (a + b) / 2
        q = np.concatenate([np.stack([a, m, c], 1), np.stack([m, b, c], 1)])
    return np.concatenate([*done, q])


def _heights(shapes: list[tuple], g, whole: bool = False, fine: int = 1):
    """The cells under flat pieces, by height to so many decimals: (height, which cells)."""
    from . import surface
    by: dict[float, list] = {}
    for p, y in shapes:
        by.setdefault(round(y, fine), []).append((p, 1))
    for y, q in by.items():
        yield y, surface.rasterize(q, g, all_touched=whole) > 0


def grounds(w) -> list[tuple]:
    """What each thing that stands instead of the map's own covers of the ground, its middle, and whether it is only part of what stood there."""
    said_ = [t for t in said(w) if t.get("instead")]
    kept = getattr(w, "_grounds", None)  # it is asked of every house
    if kept and len(kept[0]) == len(said_) and all(a is b for a, b in zip(kept[0], said_)):
        return kept[1]
    out = []
    for t in said_:
        try:
            x, z = _spot(w, t)
            M = moved(make(t["parts"]), float(t.get("turn", 0)), (x, 0, z))
        except (KeyError, TypeError, ValueError):
            continue  # `stand` says what is wrong with it
        foot = _foot(M)
        if t.get("_low"):  # a shaft with a pod over the roofs: it takes the ground its shaft stands on (teletowers.py)
            foot = np.array([(q[0], q[2]) for q in [*M.P, *(e for m in M.members for e in (m[:3], m[4:7]))] if q[1] < t["_low"]], float).reshape(-1, 2)
        if len(foot):
            out.append((shapely.MultiPoint(foot).convex_hull.buffer(.5), shapely.Point(x, z), t["instead"] == "part"))
    w._grounds = said_, out
    return out


def mirrors(w) -> list:
    """Where nobody stops round each large thing in polished steel, a sculpture's: within 4 m of it, or he lies in its curve as a giant. Under an arch
    of it people do stand, in the middle, 3 m from where the steel comes down."""
    out = []
    for t in said(w):
        if any(p.get("is") == "skin" and p.get("of") == "mirror" for p in t["parts"]):
            try:
                x, z = _spot(w, t)
                M = moved(make([p for p in t["parts"] if p.get("of") == "mirror"]), float(t.get("turn", 0)), (x, 0, z))
            except (KeyError, TypeError, ValueError):
                continue  # `stand` says what is wrong with it
            whole = shapely.MultiPoint(_foot(M)).convex_hull
            if whole.area > 20:
                out += _round_steel(np.asarray(M.P, float), whole)
    return out


def _round_steel(P, whole) -> list:
    keep = whole.buffer(4, quad_segs=2)
    low = P[P[:, 1] < P[:, 1].min() + 1][:, [0, 2]]
    feet = shapely.union_all(shapely.buffer(shapely.points(low), .6))
    feet = [q.convex_hull for q in getattr(feet, "geoms", [feet])]
    if len(feet) > 1:
        near = shapely.union_all([q.buffer(2.4) for q in feet])  # (the feet are .6 m wide of the steel already)
        way = max(shapely.get_parts(shapely.union_all(feet).convex_hull.difference(near)), key=lambda q: q.area, default=None)
        if way is not None:
            a, b = (np.array(q.centroid.coords[0]) for q in sorted(feet, key=lambda q: -q.area)[:2])
            to = np.array([a[1] - b[1], b[0] - a[0]]) / max(np.hypot(*(b - a)), 1e-6) * 20  # through under it and out on both sides
            keep = keep.difference(shapely.union_all([shapely.transform(way, lambda p, k=k: p + to * k) for k in (-1, 1)]).convex_hull)
    return [q for q in getattr(keep, "geoms", [keep]) if q.area > 1]


def covered(w, shape, name: str | None = None) -> bool:
    """Whether a thing stands in the place of this: a statue, a fountain or a pool of the map's, `name` as the map calls it."""
    at = shape.centroid  # (a map's point for a statue may lie a step before its foot)
    if name and any(name.lower() in str(t.get("thing", "")).lower() and at.distance(shapely.Point(*_spot(w, t))) < 40 for t in said(w)):
        return True  # a large sculpture on three thin feet may have its point well outside them
    # (a row of spouts down the middle of a canal does not stand in the place of the canal)
    much = lambda hull: hull.intersection(shape).area / shape.area if shape.area > 0 else 1.0
    return any(hull.intersects(shape) and much(hull) > (.35 if hull.contains(at) else .5) or hull.area < 400 and hull.distance(at) < 6 and (shape.area < 30 or hull.length ** 2 < 60 * hull.area and shape.area < 2.5 * hull.area) for hull, *_ in grounds(w))


def buried(w, at) -> bool:
    """Whether a floor that somebody told of lies over this point: a broad block that stands out of the ground there. The map's jets in the tank of the Taj Mahal's garden came up through the
    marble of the platform."""
    for t in said(w):
        for q in t["parts"]:
            if q.get("is") == "prism" and len(q.get("line") or []) > 2 and float(q.get("foot", 0)) + float(q.get("tall", 0)) > .3 and "at" not in q and "times" not in q:
                line = np.asarray(q["line"], float)
                poly = shapely.Polygon(np.column_stack(_turned(line[:, 0], line[:, 1], float(t.get("turn", 0)))) + _spot(w, t))
                if poly.is_valid and poly.area > 40 and poly.contains(at):
                    return True
    return False


def bare(w) -> list:
    """The ground of the smaller things that stand instead of the map's own, a fountain's pool among it: no lamp post is put up there."""
    return [hull for hull, _, part in grounds(w) if not part and hull.geom_type == "Polygon" and hull.area < 5000]


def cut(w, outline):
    """An outline of the map's without what a thing stands in the place of a part of."""
    for hull, _, part in grounds(w):
        if part and hull.intersects(outline):
            outline = outline.difference(hull)
    return outline


def over(w) -> list[tuple]:
    """The ground that each thing takes which is to stand in the place of what the map has: its spot and its outline."""
    return [(middle, hull) for hull, middle, _ in grounds(w)]


def screens(w) -> list[list[float]]:
    """The walls of light among the things: rows as those of screens.py."""
    from .screens import LIT
    out = []
    for t in said(w):
        try:
            x, z = _spot(w, t)
            if not w.grids[0].contains(x, z, 0):
                continue
            for i, p in enumerate(q for q in check(t["parts"]) if q["is"] == "screen"):
                (a, y, b), (wide, tall), turn = (float(v) for v in p.get("at", (0, 0, 0))), (float(v) for v in p["size"]), float(t.get("turn", 0))
                a, b = _turned(a, b, turn)
                right = _turned(1.0, 0.0, turn + float(p.get("turn", 0)))
                out.append([x + a, _base(w, x, z) + y + tall / 2, z + b, *right, wide, tall, SHOWS[p["shows"]], LIT, 1 + i])
        except (ValueError, KeyError, TypeError):
            continue  # `stand` says what is wrong with it
    return out


def shell_of(t: dict, at) -> tuple[np.ndarray, np.ndarray]:
    """One thing as plain corners and triangles with its spot at `at`: what is water or blossom, or thinner than a hand, is left out."""
    return _shell(json.dumps([p for p in t["parts"] if p["is"] not in ("jet", "flowers")]), float(t.get("turn", 0)), tuple(float(v) for v in at))


@lru_cache(128)
def _shell(parts: str, turn: float, at: tuple) -> tuple[np.ndarray, np.ndarray]:
    P, T, _ = K.solid(K.pack(moved(make(json.loads(parts)), turn, at)), .1)
    return P, T


def shell(w) -> tuple[np.ndarray, np.ndarray] | None:
    """Every thing of a world as plain corners and triangles, where it stands: for whoever asks what is in the way of a look."""
    P, T, n = [], [], 0
    for t in said(w):
        try:
            x, z = _spot(w, t)
            check(t["parts"])
            p, q = shell_of(t, (x, _base(w, x, z), z))
        except (ValueError, KeyError, TypeError):
            continue  # `stand` says what is wrong with it
        if len(q):
            P.append(p)
            T.append(q + n)
            n += len(p)
    return (np.vstack(P), np.vstack(T)) if P else None


def _flags_here(w) -> set[str]:
    """Whose flags may fly in a world: those of where it lies."""
    cc, rc = (str(w.place.get(k) or "").lower() for k in ("cc", "rc"))
    return {cc, rc, "eu", "un", *(("us-sf", "us-chicago") if cc == "us" else ())}


def flags(w) -> list[list]:
    """The flags among the things: rows as those of flags.py. One stands on a pole `tall` metres long, whose foot is at `at`; `tilt` leans it toward
    whoever looks at the front of the thing. Only the flags of where the place lies fly: its country's, its state's, the union's, the United Nations'."""
    out = []
    for t in said(w):
        try:
            x, z = _spot(w, t)
            if not w.grids[0].contains(x, z, 0):
                continue
            for p in check(t["parts"]):
                if p["is"] != "flag" or p["whose"] not in _flags_here(w):
                    continue
                (a, y, b), tall, turn, lean = (float(v) for v in p.get("at", (0, 0, 0))), float(p["tall"]), float(t.get("turn", 0)), math.radians(float(p.get("tilt", 0)))
                a, b = _turned(a, b, turn)
                dx, dz = _turned(0.0, math.sin(lean), turn + float(p.get("turn", 0)))
                dy = math.cos(lean)
                out.append([x + a + dx * tall, _base(w, x, z) + y + dy * tall, z + b + dz * tall, dx, dy, dz, tall, float(p.get("wide", max(1.0, min(6.0, tall * .26)))), p["whose"]])
        except (ValueError, KeyError, TypeError):
            continue  # `stand` says what is wrong with it
    return out


def jets(w) -> list[dict]:
    """The water that things throw: a fountain of the page's (fountains.ts) for each thing with a `jet`, as fountains.py has those of the map."""
    out = []
    for t in said(w):
        try:
            x, z = _spot(w, t)
            if not w.grids[0].contains(x, z, 0) or not any(p["is"] == "jet" for p in t["parts"]):
                continue
            turn, y, thrown = float(t.get("turn", 0)), _base(w, x, z), []
            for p in check(t["parts"]):
                if p["is"] != "jet":
                    continue
                (a, u, b), (c, v, d) = ([float(q) for q in p[k]] for k in ("from", "to"))
                (a, b), (c, d), up = _turned(a, b, turn), _turned(c, d, turn), max(u, v) + float(p["tall"]) - u
                thrown.append(fountains._arch((x + a, y + u, z + b), (x + c, y + v, z + d), up, float(p.get("wide", .05))))
            far = max(math.hypot(q[0] - x, q[2] - z) for q in thrown)
            out.append(dict(at=[round(x, 2), round(y, 2), round(z, 2)], r=round(max(far, 1.0), 2), jets=[[round(float(v), 3) for v in q] for q in thrown[:fountains.MOST]], veils=[], pools=[]))
        except (ValueError, KeyError, TypeError):
            continue  # `stand` says what is wrong with it
    return out


def bulbs(w) -> np.ndarray | None:
    """The lamps on strings among the things: the middle of each, its radius, and the colour of its light."""
    out = []
    for t in said(w):
        try:
            x, z = _spot(w, t)
            if not w.grids[0].contains(x, z, -300) or not any(p["is"] == "bulbs" for p in t["parts"]):
                continue
            turn, y = float(t.get("turn", 0)), _base(w, x, z)
            for p in check(t["parts"]):
                if p["is"] != "bulbs":
                    continue
                P = np.asarray(p["line"], float)
                s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
                shut = np.linalg.norm(P[0] - P[-1]) < .3 * float(p["apart"])  # round and back to where it began: no two lamps there
                n = max(int(round(s[-1] / float(p["apart"]))), 1)
                q = np.linspace(0, s[-1], n + 1)[:-1 if shut else None]
                a, h, b = (np.interp(q, s, P[:, i]) for i in range(3))
                a, b = _turned(a, b, turn)
                c = np.array([int(p.get("colour", "#ffd8a0")[i:i + 2], 16) / 255 for i in (1, 3, 5)]) ** 2.2
                out.append(np.column_stack([x + a, y + h, z + b, np.full(len(q), float(p["wide"]) / 2), np.tile(c, (len(q), 1))]))
        except (ValueError, KeyError, TypeError):
            continue  # `stand` says what is wrong with it
    return np.concatenate(out)[:STRUNG].astype(np.float32) if out else None


def rails(w) -> list:
    """Where people stand on a floor that a thing brings, at the rail of a stage or a balcony (`people`): its name, how high the floor is, and the spots,
    each with the way one looks from there, to the right of the line as it runs."""
    out = []
    for t in said(w):
        try:
            if not any(p["is"] == "people" for p in t["parts"]):
                continue
            (x, z), turn = _spot(w, t), float(t.get("turn", 0))
            for p in check(t["parts"]):
                if p["is"] != "people":
                    continue
                P, at = np.asarray(p["line"], float), []
                for (a, _, b), (c, _, d) in zip(P[:-1], P[1:]):
                    long = math.hypot(c - a, d - b)
                    for k in range(n := max(int(long / float(p.get("apart", 2.3))), 1)):
                        u, v = _turned(a + (c - a) * (k + .5) / n, b + (d - b) * (k + .5) / n, turn)
                        fx, fz = _turned((b - d) / max(long, 1e-6), (c - a) / max(long, 1e-6), turn)
                        at.append((x + float(u), z + float(v), math.atan2(float(fx), float(fz))))
                out.append((str(t["thing"]), _base(w, x, z) + float(P[:, 1].mean()), at))
        except (ValueError, KeyError, TypeError):
            continue  # `stand` says what is wrong with it
    return out


def cars(w) -> list:
    """The parked cars among the things: x, z, the way each looks (as in w.data["bays"]), 1 for there it stands, and how high its wheels are."""
    out: list = []
    for t in said(w):
        try:
            x, z = _spot(w, t)
            if not w.grids[0].contains(x, z, -300) or not any(p["is"] == "car" for p in t["parts"]):
                continue
            turn, y, rng = float(t.get("turn", 0)), _base(w, x, z), np.random.default_rng(int(abs(x) * 7 + abs(z) * 13))
            for p in check(t["parts"]):
                if p["is"] != "car":
                    continue
                r = p.get("times") or {"n": 1, "step": [0, 0, 0]}
                (many, up), n, (a, h, b), own = r.get("rows", (1, 0)), min(int(r["n"]), TIMES), (float(v) for v in p["at"]), float(p.get("turn", 0))
                through = float(r.get("through", 360))
                for k, i in ((k, i) for k in range(int(many)) for i in range(n)):
                    if "round" in r:
                        q = i * through / (n if abs(through) == 360 else max(n - 1, 1))
                        (c, d), e = _turned(a, b, q, r["round"]), 0.0
                    else:
                        q, (c, e, d) = 0.0, (v + i * float(s) for v, s in zip((a, 0.0, b), r["step"]))
                    if rng.random() < .11 and n * many > 8:
                        continue
                    c, d = _turned(c, d, turn)
                    out.append([x + c, z + d, -math.radians(turn + own + q), 1, y + h + e + k * float(up)])
        except (ValueError, KeyError, TypeError):
            continue  # `stand` says what is wrong with it
    return sorted(out, key=lambda q: math.hypot(q[0], q[1]))[:PARKED]


def solid(w, over: float = .5) -> list:
    """The ground under what each thing has standing higher than a person's knee (`over`, in metres), part by part: no tree comes up through
    it. What the laser met on a pier or a spire looks to it much like a tree."""
    if (feet := w.data.get("feet")) is None:  # (it is asked twice, and takes its time)
        feet = w.data["feet"] = []
        for t in said(w):
            try:
                x, z = _spot(w, t)
                if _away(w, x, z):
                    continue  # no tree is so well known out there
                for p in t["parts"]:
                    if p["is"] in ("flowers", "jet", "flag", *BARE):
                        continue
                    k = moved(make([p]), float(t.get("turn", 0)), (x, 0, z))
                    if len(f := _foot(k)):
                        feet.append((max((v[1] for v in k.P), default=0), shapely.MultiPoint(f).convex_hull))
            except (KeyError, TypeError, ValueError, AttributeError):
                continue
    return [q for top, q in feet if top > over]


def mistaken(w, trees: np.ndarray) -> np.ndarray:
    """Which of the trees the laser found are no trees but a thing told in parts, a gate tower or a tall statue: as tall as that part of it, and
    their foot, which is only the middle of what the laser met, less than a crown's half away from it."""
    out = np.zeros(len(trees), bool)
    solid(w)
    if tall := [(top, q) for top, q in w.data["feet"] if top > 3 and max(q.bounds[2] - q.bounds[0], q.bounds[3] - q.bounds[1]) < 5]:  # (beside a wall a real tree may be as tall as it)
        near = np.clip(trees[:, 4] * .6, .5, 1.5)
        i, j = shapely.STRtree([q for _, q in tall]).query(shapely.points(trees[:, 0], trees[:, 2]), predicate="dwithin", distance=near)
        tops = np.array([top for top, _ in tall])
        out[i[np.abs(trees[i, 3] - tops[j]) < .25 * tops[j]]] = True
    return out


def instead(w) -> list[str]:
    """The keys of the houses that a thing stands in the place of: those it covers half of, or that it stands in the middle of."""
    return [k for hull, at, part in grounds(w) if not part for (p, *_), k in zip(w.data.get("footprints") or [], w.data.get("footprint_keys") or [])
            if p.intersects(hull) and (p.intersection(hull).area > .5 * p.area or p.contains(at))]


def _roofed(M: K.Kit, hole: np.ndarray, x0: float, z0: float, cell: float) -> float:
    """How much of what a thing closes in lies under something of it."""
    from PIL import Image, ImageDraw
    if not M.T:
        return 0.
    q = (np.asarray(M.P, float)[np.asarray(M.T)][..., [0, 2]] - (x0, z0)) / cell
    a, b = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]
    q = q[np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) > .1]
    im = Image.new("1", hole.shape[::-1])
    pen = ImageDraw.Draw(im)
    for t in q:
        pen.polygon([tuple(v) for v in t], fill=1)
    return float(np.asarray(im)[hole].mean())


def in_the_way(M: K.Kit, height, most: float = 130, beds=()) -> list[tuple[float, float, float]]:
    """Where a thing leaves nobody room to walk or stand: circles (x, z, how wide) over whatever of it is between the shin and the head. What it closes in, as
    the kerb of a flower bed does the bed, is no place to stand either, unless it is as large as a court and open to the sky. One larger than `most` metres is a building, which the map knows. Nobody stands in a flower bed (`beds`, outlines), however low its kerb."""
    from . import nd as ndimage
    if not M.P and not M.members and not beds:
        return []
    ends = np.concatenate([np.asarray(M.P, float).reshape(-1, 3), *(np.array([m[:3], m[4:7]], float) for m in M.members), *(np.insert(shapely.get_coordinates(b), 1, 0, 1) for b in beds)])
    wide = max(np.ptp(ends[:, 0]), np.ptp(ends[:, 2]))
    cell = .4 if wide < 20 else .8  # round a hall half a step more or less is nothing
    if wide > most:
        return []
    some = [np.zeros((0, 3))]
    if M.T:
        P = np.asarray(M.P, float)[np.asarray(M.T)]
        X, Z = np.meshgrid(*(np.linspace(ends[:, k].min(), ends[:, k].max(), 48) for k in (0, 2)))
        land = np.asarray(height(X.ravel(), Z.ravel()))
        P = P[(P[..., 1].min(1) < land.max() + 2.5) & (P[..., 1].max(1) > land.min() - .5)]  # (a tower of seventy floors was looked at a hand's breadth at a time up to its top: 14 million spots)
        long = np.sqrt(np.maximum.reduce([((P[:, i] - P[:, i - 1]) ** 2).sum(1) for i in range(3)]))
        for n in sorted({*(k := np.clip(np.ceil(long / cell * 1.4), 1, 256).astype(int)).tolist()}):
            i, j = np.nonzero(np.add.outer(np.arange(n + 1), np.arange(n + 1)) <= n)
            some.append(np.einsum("kc,tcx->tkx", np.column_stack([i, j, n - i - j]) / n, P[k == n]).reshape(-1, 3))
    for m in M.members:
        a, b = np.array(m[:3], float), np.array(m[4:7], float)
        some.append(a + (b - a) * np.linspace(0, 1, 2 + int(np.linalg.norm(b - a) / cell * 1.4))[:, None])
    q = np.concatenate(some)
    up = q[:, 1] - height(q[:, 0], q[:, 2])
    q = q[(up > .28) & (up < 1.75)]
    for bed in beds:
        a, b, c, d = bed.bounds
        x, z = (v.ravel() for v in np.meshgrid(np.arange(a, c, cell * .7), np.arange(b, d, cell * .7)))
        inside = shapely.contains_xy(bed, x, z)
        q = np.concatenate([q, np.column_stack([x, x * 0, z])[inside]])
    if not len(q):
        return []
    x0, z0 = q[:, 0].min() - cell * 2, q[:, 2].min() - cell * 2
    full = np.zeros((int(np.ptp(q[:, 2]) / cell) + 5, int(np.ptp(q[:, 0]) / cell) + 5), bool)
    full[((q[:, 2] - z0) / cell).astype(int), ((q[:, 0] - x0) / cell).astype(int)] = True
    inside, n = ndimage.label(ndimage.binary_fill_holes(full) & ~full)
    for i in range(1, n + 1):
        if (hole := inside == i).sum() * cell ** 2 < 60 or _roofed(M, hole, x0, z0, cell) > .7:  # (a terrace is stone all through)
            full |= hole
    deep = ndimage.distance_transform_edt(full)
    out, left = [], full.copy()
    for r, c in sorted(zip(*np.nonzero(full)), key=lambda v: -deep[v]):
        if left[r, c]:  # the widest first, and then what those leave
            k = int(d := deep[r, c])
            a, b = slice(max(r - k, 0), r + k + 1), slice(max(c - k, 0), c + k + 1)
            y, x = np.ogrid[a.start - r:min(a.stop, len(full)) - r, b.start - c:min(b.stop, full.shape[1]) - c]
            left[a, b] &= y * y + x * x > (d - .3) ** 2
            left[r, c] = False
            out.append((round(float(x0 + (c + .5) * cell), 1), round(float(z0 + (r + .5) * cell), 1), round(float(d) * cell * .9, 2)))
    return out


def stand(w, out: K.Kit) -> list[str]:
    """Put every thing on its spot, among what carries the bridges. The names of those that stand."""
    from .bundle import zone
    from .earth import No
    local = w.when.astimezone(zone(w.frame.lat, w.frame.lon))
    now, names = [local.hour, local.minute], []
    for t in said(w):
        try:
            x, z = _spot(w, t)
            if not w.grids[1].contains(x, z, 50) and not t.get("_afar"):
                continue
            parts = [{"time": now, **p} if p["is"] == "clock" else p for p in check(t["parts"])]
            turn, spot = float(t.get("turn", 0)), (x, _base(w, x, z), z)
            told = [p for p in parts if p["is"] != "jet" and not _grown(w, x, z, p) and not (w.data.get("livingrock") and livingrock.its(p))]
            M = moved(make(told, _away(w, x, z)), turn, spot) if told else K.Kit()
            out.join(M)
            if not any(p["is"] in ("bulbs", "jet") for p in parts):  # (one with lights of its own needs none)
                floodlight.add(w, str(t["thing"]), M, spot[1])
            if w.grids[0].contains(x, z, 0):
                beds = [p["line"] for p in parts if p["is"] == "flowers" and not p.get("turn") and not p.get("times")]
                beds = [shapely.Polygon([(x + a, z + b) for a, b in (_turned(*q[:2], turn) for q in line)]) for line in beds]
                w.data.setdefault("in_the_way", []).extend(in_the_way(M, w.height, beds=beds))
            names.append(str(t["thing"]))
            for k in sorted({p["whose"] for p in parts if p["is"] == "flag"} - _flags_here(w)):
                w.data.setdefault("touches_wrong", []).append(f"the thing {str(t['thing'])[:40]!r}: the flag {k!r} does not belong here")
        except (No, KeyError, TypeError, ValueError) as e:
            w.data.setdefault("touches_wrong", []).append(f"the thing {str(t.get('thing'))[:40]!r}: {e}")
    return names
