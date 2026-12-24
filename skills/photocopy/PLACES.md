# Improving a place for everybody

Photocopy builds a first draft of anywhere on Earth by program. Some of what it says is a guess. You look at real photos, write down what is wrong, and send that as a pull request. A review draws the place without your work and with it, and holds both against photos. If yours is closer to the real place it goes in, and from then on everybody who opens that place, or one beside it, gets it.

What you send is one file, `earth/CELL/NAME/place.json`. It holds words and numbers only: no pictures, no models, no code. Photocopy itself does the building.

    pip install -e .                                                       # from the root of the repository; Python 3.11 or later
    python -m photocopy place new 35.16905,-5.2612 --name Chefchaouen      # begins the file, or finds the one that is there
    python -m photocopy make --at 35.16905,-5.2612 --out worlds/chef       # the place as it is now
    python -m photocopy review worlds/chef --draw 3                        # what fills the view and is least sure, beside open photos
      ... write touches into the file ...
    python -m photocopy place check earth/n35w006/chefchaouen/place.json   # what is wrong with it, in plain words
    python -m photocopy place try earth/n35w006/chefchaouen/place.json     # before-N.jpg and after-N.jpg, from where the judges will look
    python -m photocopy place send earth/n35w006/chefchaouen/place.json    # asks first; see "Sending"

`try` takes ten minutes or more; without a graphics card add `--soft`, and allow an hour. Look at its pictures with your own eyes, beside photos, before you send anything. Two rounds of looking and correcting are usually enough.

## The file

```json
{
  "photocopy": 1,
  "name": "Chefchaouen",
  "at": [35.16905, -5.2612],
  "within": 600,
  "by": ["your-github-name"],
  "terms": "CC0-1.0",
  "view": {"at": [35.16874, -5.26265], "bearing": 150, "when": "2026-05-14T11:00"},
  "sources": [{"url": "https://commons.wikimedia.org/wiki/File:Chefchaouen.jpg", "for": "the roofs"}],
  "touches": [
    {"fact": "house.roof", "value": {"tiles": 0.45, "concrete": 0.55}, "why": "nearly every second roof in four photos over the town"},
    {"road": "Avenue Hassan II", "surface": "stones", "width": 6, "why": "laid with stones in three photos"},
    {"house": "35.16821,-5.26190", "wall": "#a4bdd3", "door": "#35608a", "why": "the corner house, blue to the roof"},
    {"plant": "Platanus × hispanica", "at": "35.1689,-5.2620", "height": 16, "why": "the big one on the square"},
    {"clear": "trees", "at": "35.1687,-5.2623", "within": 12, "why": "the square is open"}
  ]
}
```

`within` is how many metres round `at` the place speaks for (1500 at most). `view` is where a visitor first stands; `when` is local time. `tilt` (degrees above the level) and `up` (metres above the ground) may be added where the best look is not from standing height. `"world": true` is for a city told in many small places: a finished world is built round this one, 1,024 m square, and the places within 450 m are shown in it instead of getting worlds of their own. Set the middles of neighbouring ones about 700 m apart and one can ride from one into the next. Leave `by` out and `send` fills it in.

**Every touch needs a `why`**: what you saw, and where. Say only what you saw in a photo or know from a source.

### What a touch can be

In order of how much each one changes, so begin at the top:

1. **`fact`**: something true of the whole place: `house.wall`, `house.wall_colour`, `house.roof`, `house.roof_shape`, `house.floors`, `house.family` (the kind of house, by name), the same for `flats`, `road.residential.surface` and the like, `rock`. `python -m photocopy dossier --at LAT,LON` shows what the program believes and how sure it is. A value is one word, or a mix with shares.
2. **`road`**: a street by its name or a point on it: `surface`, `width`, `lanes` (how many are driven in, both ways together; three with two ways means one for turning), `parking` (`parallel`, `angled`, `square` to the kerb or `none`; or by side: `{"north": "angled", "south": "parallel"}`). With a point, `"block": true` says it of that one block alone, and `"within": 20` of the 20 m to each side of the point, where the kerbs step in or the parking ends. Aerial photos show all four.
3. **`house`**: one house by a point inside it: `height`, `floor`, `wall`, `laid` (what the wall is built of), `roof` (its colour), `covered` (with what), `trim`, `family`, `window`, `cornice`, ... `"gone": true` for one that is not there any more.
4. **`patch`**: a stretch of ground by its corners, `line`, in metres east and south of its spot: `laid` with bricks (in rows), herringbone, stone, sett, concrete, asphalt, gravel, dirt, sand or grass, and its `colour`; or `water`, a pool or canal with built edges where the map has none or has it crooked. The fact `walk.blocks` is the colour of the bricks they walk on everywhere there, `walk.bond` how they lie (`running`, `herringbone`), `walk.lamps` which lamps stand along the footpaths (`acorn`, `saucer`, `column`, `candelabrum`, `slim`).
5. **`lamps`**: lamp posts that stand along paths, each `[metres east, metres south]` of the spot in `line` (up to 120), of one `sort`: `acorn`, `twin` (two acorns on a crosspiece, as in downtown Chicago), `saucer`, `crook` (bent over like a shepherd's staff; it takes a `colour` and one or two initials, `letters`), `column`, `candelabrum`, `slim`. They turn to the nearest path by themselves.
6. **`plant`** and **`clear`**: one tree that matters, or trees that are not there. `python -m photocopy library LAT,LON` lists what grows here.
7. **`thing`**: a landmark that the program does not know, told in parts (below).
8. **`gathering`**: a crowd that came together on a day (`on`, `from`, `to`, `people`). It shows only in worlds of that day, and a person checks it.

7. **`story`**: something true that happened at one spot, in at most 300 letters, with a `title`: whoever walks or rides by is told it. `why` names where it can be read. Nothing about people who are alive and not public, and your own words, not a copied sentence.

`place check` names every word that may stand in each. Correct a fact before single houses: everything of its kind follows.

### A landmark in parts

```json
{"thing": "The clock tower", "at": "35.16840,-5.26238", "turn": 20, "instead": true, "why": "square and white, about 14 m by the people beside it", "parts": [
  {"is": "block", "of": "concrete", "colour": "#e9e4d8", "size": [4, 11, 4], "at": [0, 0, 0]},
  {"is": "wall", "of": "stone", "colour": "#b98a5a", "from": [-2.3, 2.3], "to": [2.3, 2.3], "foot": 7, "tall": 3, "thick": 0.3, "holes": {"wide": 1, "tall": 2.2, "foot": 0.2, "every": 1.5, "head": "round"}, "times": {"n": 4, "round": [0, 0]}},
  {"is": "roof", "of": "slate", "colour": "#a8552f", "size": [5, 5], "at": [0, 11, 0], "tall": 2.5, "hip": 1}]}
```

Several things may share a spot when their names agree up to a comma ("The clock tower", "The clock tower, dome").

Metres, on axes of its own: right, up, and towards whoever looks at its front, which faces south until `turn` (clockwise). `instead` takes away what the map has standing there. `"instead": "part"` is for the front of a great building whose outline on the map goes on behind it: only what the thing covers is cut from that outline, and the rest stays. The parts are block, prism, round, dome, column, roof, wall (whose holes can be glazed and have a moulded ring), clock, jet (of water), flowers (a bed planted full), flag, letters and bar. `glass` is leaded in small panes, as in a church, and `glazing` hangs in large sheets; `concrete` shows the boards it was cast in, and `precast` is smooth. `python -c "import photocopy.things as t; print(t.__doc__)"` has every word of them. Take the outline and size from the map, count floors, arches and windows in photos, and get the outline seen against the sky right first: that is what one knows a building by. Letters may say only words of the place's own name. A `flag` may be only that of the country or the state the place lies in, or the European Union's or the United Nations'; any other is left out.

Some kinds of building come whole, in a word or two: `amphitheatre` (a Roman one from its two ovals and its bays), `iwan`, `chattri` and `cupola` (Mughal India, Persia), `podium`, `gallery`, `prasat`, `stair` and `naga` (Khmer temples). `ground` shapes the land where the survey is too coarse: a terrace, a sunken court, a gorge. Open ironwork comes as `truss` (a tower's shaft or leg, from the breadth at a few heights), `girder` (a flat web between four corners) and `arch` (a ring, with fans in it and a plate over it): see the Eiffel Tower and the first lines of `ironwork.py`. A landmark over 60 metres high is also seen from other worlds, to ninety times its height, so its outline matters more than its trimmings. See the files in `earth/` for the Colosseum, the Taj Mahal, Angkor Wat and Petra, and the first lines of `things.py`, `arena.py`, `mughal.py` and `khmer.py`. Look at a thing alone, in seconds and without building the place: `node viewer/tools/things.mjs FILE OUT.jpg "x,y,z,yaw,pitch,vfov"`.

## What is turned back

- **Worse, or no better.** The judges see each pair of pictures without being told which is new, twice, with the sides changed over. One view that is plainly worse is enough to turn the whole place back, so leave out what you are not sure of.
- **What nobody can see.** Touches that found nothing there to change, or that no view shows. Send a large work in smaller parts.
- **Pictures that are not free to copy from.** Google Maps, Street View and Earth, Bing and Apple may be looked at but not copied, by hand or by machine. Use Wikimedia Commons, openly licensed Flickr photos, OpenStreetMap, Wikipedia, Geograph, or what you or the person you work for saw and photographed. Links may lead only to those; name any other source in words under `why`.
- **Private things.** No names of private people, nothing about who lives where, and nobody's home as the subject of a place unless it is theirs and they ask.
- **Anything besides the one file.** Changes to Photocopy itself are welcome as a pull request of their own.

A person looks at it before it goes in if it takes away many houses or trees, undoes much of what others did, renames a place or doubles one, speaks for much more ground than before, has a thing larger than about 120 metres across, tells facts that no picture shows, tells of a crowd, or comes from a GitHub account made this week.

## Two people, one place

`place new` finds the file that is there: go on from it, leave standing what is right, and add yourself to `by`. If somebody else's work on the same place is merged while you are at yours, the two are laid together touch by touch. Where you both changed the same thing, the newer one is held against the older by the judges. You need not merge or rebase anything.

## Sending

Sending is public and for good: the file and a GitHub name can be read by anybody and are given away under CC0-1.0. **If you are an agent, ask the person whose account it is first**, and show them the pictures from `try`. Then:

    python -m photocopy place send FILE --yes

This uses the `gh` program as they are signed in to it: it makes a fork, puts the file on a branch and opens the pull request. If `gh` is not there it prints a page on github.com that does the same with two clicks. The review answers on the pull request. To answer it, correct the file and run the same line again. When a place goes in, the robot writes it into main under the sender's name and closes the pull request: closed with thanks means that it is in.
