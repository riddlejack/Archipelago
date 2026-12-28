# Facts of one place, read off a photo

A draft is made from the map, and guesses what the map doesn't say. Whoever has looked at a photo of the place (an agent, a small model, a person) can write down what it shows, and the draft is drawn from that instead: which houses, how high, what they are made of, the street, its trees and what stands beside it. In a test on twelve new places, drafts drawn from facts that an agent read off one photo were judged 6.6 of 10 beside that photo and 4.7 beside a second one that the reader never saw. Without facts it was 2.8 and 3.1.

`draft(lat, lon, { facts })` in `viewer/src/draft/index.ts` takes the file as it is. To look at one, put it at `site/data/facts/NAME.json` and open the page with `?facts=NAME` and the place.

## Rules

- **A missing entry is a guess, as ever.** So is `null`, and so are "cannot tell", "unknown" and the like, for a single fact as for a whole list.
- **An empty list is a fact**: somebody looked, and there is none. `"lamps": []` takes away the lamps that the draft would have put there, no `lamps` at all leaves them.
- **Nothing in the file is trusted.** Words that are not known here, and numbers that no street has, are left out one by one, and the rest is used. The draft's papers (its receipt) say what was used and what was not, and that it was read by eye.
- **It counts only where the photo looks**: within its angle, as far as `reach`, and up to the first wall. Behind the houses, beside the picture and behind the camera the guesses stay.
- A draft without a file of facts is the same to the last byte as before there were any.

## Coordinates

Meters from the camera, after `camera` has put it right: `a` ahead along the street, `l` to the right (left is less than 0), `h` over the ground. A line or a ring is a list of `[a, l]`. Colors are `"#rrggbb"` as a surface looks in even daylight.

```jsonc
{"format": 1,
 "at": {"lat": 10.0, "lon": 20.0},          // where the camera was said to stand. This and photo.yaw have to be there
 "photo": {"yaw": 88, "pitch": 1, "roll": 0, "vfov": 41, "up": 2, "shape": 1.78, "date": "2020-05-02"},   // how it was said to look: compass degrees, degrees up, how much the horizon rises to the right, angle of view from top to bottom, its height, its width by its height, the day it was taken
 "axis": 86.3,                              // the compass bearing of `a`. Left out: the street one stands in, the way the photo looks; if it looks across its street, away from that
 "camera": {"turn": -1, "tilt": 2.7, "roll": 0, "ahead": 0, "right": 1.5, "up": 2.2, "lens": 69},   // what is wrong with the above: degrees and meters to add; `up` and `lens` are the new height and angle
 "reach": 120,                              // how far the photo shows anything
 "leaves": "young",                         // how the trees that shed their leaves stand: bare, young, full, turning. Left out: as they usually do on the day of the draft
 "streets": [{"line": [[2, -0.5], [80, -0.5]], "width": 7.2, "surface": "asphalt", "age": 0.8, "kerb": true, "walk": [1.8, 2], "to_wall": false, "lanes": 2, "parking": [0, 2.1], "parked": 0.7, "oneway": false,
    "lines": [{"at": 0, "w": 0.12, "dash": [3, 6], "color": "#dcdcd8"}]}],
 "crossings": [[22, -0.5]],
 "ground": [{"class": "grass", "ring": [[0, -9], [60, -9], [60, -5], [0, -5]]}],
 "houses": [{"id": "the map's own number", "spot": [12, 9], "eaves": 7.4, "floors": 2, "roof": "gable", "rise": 3.5, "wall": "brick_yellow", "wall_color": "#a08c60", "roof_cover": "tile", "roof_color": "#6a4a40",
    "window": [1.3, 1.5], "panes": [1, 2], "sill": 0.9, "bay": 3.1, "storey": 3, "ground_storey": 3.9, "frame_color": "#f0f0ee", "shutter_color": "#506050", "trim_color": "#d0c8b8", "arch": "flat", "surround": "frame", "use": "flats", "row": false, "porch": false, "blank": false},
   {"id": "another", "gone": true},
   {"box": [60, 72, -20, -9], "eaves": 6}],
 "shops": [{"a": 14, "l": 8, "name": "BAKERY", "category": "bakery"}],
 "trees": [{"a": 24, "l": 7, "h": 13, "r": 4.5, "kind": "pinus-sylvestris", "color": "#2c3c30", "leaves": "full"}], "hedges": [{"line": [[4, -7], [30, -7]], "h": 1.4, "color": "#5a4a38"}], "bushes": [{"a": 9, "l": -6, "h": 1.2, "w": 1.6, "kind": "sclero"}],
 "fences": [{"line": [[4, 6], [40, 6]], "h": 1.8, "style": "boards", "color": "#706050"}], "lamps": [{"a": 13, "l": -5.5, "kind": "crook"}], "poles": [{"a": 20, "l": 5, "h": 9, "r": 0.15, "color": "#6b5a48"}], "wires": [{"line": [[20, 5, 8.6], [55, 5, 8.6]], "n": 4}],
 "signs": [{"a": 18, "l": -5, "h": 2.6, "shape": "round", "w": 0.7, "tall": 0.7, "color": "#a0a4a8", "faces": "me", "face": "no_parking"}, {"a": 18, "l": -5, "h": 3.4, "w": 1, "tall": 0.2, "color": "#f0f0ee", "text": "MAIN ST"}], "signals": [{"a": 30, "l": 4, "h": 5.5, "arm": -4.5}], "things": [{"kind": "bin", "a": 8, "l": 5}],
 "boxes": [{"a": 12, "l": 7, "w": 1.5, "d": 0.5, "h": 1.1, "up": 0, "color": "#c03020"},
   {"a": 14, "l": 9, "w": 2.4, "d": 1.9, "h": 2.2, "up": 5.6, "color": "#d8d4c8", "color2": "#a8502f", "kind": "dormer", "top": "gable", "faces": "left"}]}
```

What isn't plain:

- **streets**: `line` is the middle of the street as one sees it, `width` from curb to curb with the parked cars. Each has to be one of the map's streets; draw others as `ground`. The first one also moves the map's lines to where it was seen. `age` is 0 for new and dark, 1 for old, pale and patched. `walk` and `parking` are meters on the left and right as one looks along the line from its first point, `to_wall` paves the rest up to the houses, `parked` says how full of cars it is, from 0 to 1. In `lines`, `at` is meters to the right of the middle.
- **houses**: go by their number on the map (`id` in Overture's buildings). `spot` is a point in the house, for the day the map numbers it anew. `box` (`[a from, a to, l from, l to]`) or `outline` (a ring) say where it stands if the map is wrong or doesn't have it. `eaves` is where its walls end, `rise` from there to the ridge. `window` is width and height, `sill` its foot over the floor, `bay` from window to window, `storey` from floor to floor, `ground_storey` from the ground to the floor above it: a raised ground floor makes that higher. `row`: wall to wall with its neighbors. `blank`: no windows. `arch` is the head of its windows (`flat`, `segment`, `round`, `pointed`), `surround` what goes round them (`none`, `frame`, `lintel`, `hood`), in `trim_color`.
- **trees**: `kind` is the name of a species in the kits' libraries (`trees.library[].id`), `r` the radius of the crown, `color` the crown as a whole, sunlit side and shade together. `leaves` on one tree is for one that stands otherwise than the rest, a dead one for example. Leave the color of a bare tree out. Colors and leaves hold for three weeks round the photo's `date`, all year if it has none.
- **signs**: `face` says what a sign shows, and it is drawn as that country's own: `stop`, `yield`, `priority`, `no_entry`, `no_parking`, `no_stopping`, `parking`, `crossing`, `speed:50`, `one_way:left` (or `right`, `ahead`), `keep:right` (or `left`), `chevron:left`, and `warning:` with `bend_left`, `bend_right`, `turn_left`, `turn_right`, `bends`, `people`, `signals`, `hump`, `children`, `deer`, `crossroads`, `junction` or `side_road`. An octagon that says nothing is a stop sign. `text` is one line of words on a plain plate, `ink` their color. With neither it stays a plate of its `shape` and `color`.
- **boxes** are for solid things that nothing else here is: `w` along `l`, `d` along `a`. `made` says of what: `plaster`, `brick`, `stone`, `rubble`, `wood` or `metal` (which is also for anything painted); a broad box of no strong color is plaster if nothing is said. With a `kind` the box is drawn as that thing and filled by it: `dormer` (`top`: `gable`, `flat` or `round`; `color2` its roof), `chimney` (`color2` its pots), `balcony` (floor and rail together; `fill`: `bars`, `glass` or `solid`; `color2` the rail), `railing`, `awning` (`color2` its stripes), `canopy` (`color2` its edge), `board` (`text`, `ink`, `color2` a frame), `shutter` (one that rolls down), `steps`, `planter` (`color2` what grows in it), `window` (`top`: `round` for an arch; `panes`; `color` its frame), `door` (`color2` its frame) and `heap` (of earth or gravel). `faces` is the side one looks at from in front: `me`, `away`, `left`, `right`, or `street`, which it is if nothing is said. One balcony is one box, not a slab and ten bars.

The words that may be used are lists in `viewer/src/draft/facts.ts` (`SURFACES`, `GROUND`, `WALLS`, `COVERS`, `USES`, `LAMP`, `THING`, `FENCES`, `BUSHES`, `ARCH`, `SURROUND`, `FACES`, `WARNED`, `PARTS`, `MADE`).

## What becomes of it

`facts.ts` checks the file. `facts-lay.ts` lays it out in the draft's own meters and picks, for every house, the most similar one of the building kits: of the place's own and the eight nearest in countries that build alike, by its floors, roof, use, windows, wall and color. A wall or a roof that none of them has is borrowed from another kit (`facts-where.ts`, made by `viewer/tools/facts-where.mjs`). `facts-put.ts` puts that into the map before the draft is made, and `hushed.ts`, `told-things.ts`, `told-parts.ts` and `told-walls.ts` do the same for what stands in the street, on the page.

A file of facts holds the exact spot of somebody's photo. Never commit one: `site/data` is ignored.
