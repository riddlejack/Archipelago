# Improving a place for everybody

Photocopy builds a first draft of anywhere on Earth by program. Some of what it says is a guess. You look at real photos, write down what is wrong, and send that as a pull request. A review draws the place without your work and with it, and holds both against photos. If yours is closer to the real place it goes in, and from then on everybody who opens that place, or one beside it, gets it.

What you send is one file, `earth/CELL/NAME/place.json`. It holds words and numbers only: no pictures, no models, no code. Photocopy itself does the building.

## The way of working

Nothing here needs you to read Photocopy's code or to write a script. If you are about to, look at `python -m photocopy place words` first: it is probably there.

    pip install -e .                                                      # from the root of the repository; Python 3.11 or later
    python -m photocopy place start 35.16905,-5.2612 --name Chefchaouen   # the file, the ten best known landmarks, their photos

**1. Start.** `start` prints where the file is, and for each landmark its spot, its size, the `turn` its front has, and one sheet of open photos to look at. A first draft of each stands in `worlds/try-NAME/scout/`, measured from the map in the landmark's own axes: copy its numbers, do not work them out again. Then it says what the program believes about the place and how sure it is. Meanwhile it builds the world without your file, which takes some minutes; look at the photos while it does. Photos that were slow to come are put on the same sheets in the first quarter of an hour, so look again before you go hunting for your own. `place scout FILE --of "the castle"` fetches one landmark again, or one that was not on the list.

**2. Write.** Facts first, then streets and houses, then the two or three landmarks that people know the place by. `python -m photocopy place words fact` (or `road`, `house`, `thing`, `wing`, `wall`, ...) lists every word a touch may have and what each may be. To speak of single houses, get their numbers and spots:

    python -m photocopy place plan FILE                    # a map of the houses, numbered, and a list: spot, height, what each is built as now

It takes `--at LAT,LON` and `--within METRES` for another part of the place. `python -m photocopy place spot FILE LAT,LON` says how high the ground lies at a point and which way it falls, and gives the corners of the house that stands there in metres, ready for a `thing`. Both work while your file is still empty.

**3. Look.**

    python -m photocopy place look FILE                    # what is new since you last looked, without it above and with it below
    python -m photocopy place look FILE --of "castle"      # one thing: alone from four sides, beside its photos, and in its street

This is a sketch, made in half a minute in one picture: right in shape, size, place and colour, without fine materials, glass or people. Do nearly all your correcting here. It also says where a thing stands against the laser survey, and whether the map's own building still pokes through it. A tower or a steeple that the map has as a part of its own comes through as well, until your thing says `instead`. `--from LAT,LON,BEARING` looks from a spot of your own, such as where a photo was taken.

**4. See** it finished, with materials, glass, plants, people and the light of the hour that your `view` names. Do this as soon as the first file is written, not at the end:

    python -m photocopy place see FILE                     # without a graphics card add --soft

It makes the round of a visitor: always the same six spots, over the roofs if there is such a spot, across the square, before the best known landmarks, and from the air. To the left of each stands your place, to the right photos of what is seen there. **For each row say the one greatest difference, and put that right first.** A place is judged by its worst view as much as by its best, and in our trials each lost most of its marks at spots its maker had never looked from. What was wrong there, most often:

- trees before what people come to see, where the photos show it open (`clear`, or a `grove` where they stand in truth);
- a street without the cars that are parked in it in every photo (`road` with `parking`), with the wrong lamps (`walk.lamps`), or empty where the photos show tables and shades;
- a landmark told with `instead` that has a front and nothing behind it: from the air one sees its back and its roof;
- a colour read from a wall in the shade, which looks blue there and is white or cream in the sun; colours too strong all over;
- large blank walls that have rows of windows in the photos, and gables left plain that are stepped or curved.

`--only 2,5` draws only those of the six again. Your own spots, up to six in one go: `--from 48.81063,14.31525,325 --from 48.8088,14.3174,330,90,-20` (LAT,LON,BEARING, and if you like UP in metres and TILT in degrees). It keeps the place open for a quarter of an hour, so only the first asking is slow (some minutes) and others come at once. Say all you have to say about the houses, things and trees before you ask again: that is laid over the world that is there. A road, a patch or another fact about the ground has the world built anew, so settle those first.

**5. Try**, once, when you like what you see:

    python -m photocopy place try FILE                     # without a graphics card add --soft

It draws both worlds as they really look, from where the judges will stand, and lays them side by side three pairs to a picture (`views-1.jpg` and so on). It goes on by itself and comes back to you after three minutes at most; run the same line again, once and by itself, until it says it is done. With a graphics card that is a few minutes, without one it can be half an hour, so go there only when `look` and `see` leave you nothing to correct. What has been built and drawn is kept, so a second try only makes what changed, and `--stop` ends one that you do not want any more. One try, one round of corrections, and one more are usually enough.

**What it should cost: about forty steps.** Eight to look at photos and learn the ground, one to write the whole first file, ten to correct it by sketches, ten for three or four rounds of the six finished pictures, then one try and one round of corrections. Agents that took a hundred and more steps made places that strangers marked no higher. When a round changes nothing that a visitor would notice, stop.

- **Five or six landmarks, ten to thirty parts each,** and at most 40 kB in all. Get the outline, the roof and the true colours right, then the one thing that everybody knows it by. In one of our trials 237 of 327 touches could be seen in no picture.
- **Write the file by hand, in one go.** A program that writes it for you costs more than it saves. Correct it with small edits, several at a time.
- **Don't tell houses one by one** unless a photo shows that very house. What is true of nearly all is a `fact` (275 touches that took the steps away from 275 doors are one: `house.stoops`, 0), and what is true of a row is one touch with `houses`. Heights, roofs, their colours and the trees come from the national surveys by themselves (the United States, Canada, New Zealand, Great Britain, France, the Netherlands, Flanders, Switzerland, Czechia, Norway): don't read those again.
- **Never be silent for five minutes.** After that most agents pay for everything they have read once more, and that was seven tenths of what our own trials cost. So every command here comes back within three minutes and goes on by itself. Ask again with the same line, one command to a step; no loops, no `sleep`, no second wait in the same step.
- **Take the sheets,** not the single pictures.

**Say each thing with the widest word that is true.** A `fact` corrects a thousand houses, a `grove` plants a park, a `wing` is a whole building with its windows and roof in one line, and a `house` with the word `family`, `shape` or `height` mends one the program got wrong: only what none of these can say has to be a `thing` built up from parts.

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

`within` is how many metres round `at` the place speaks for (1500 at most). `view` is where a visitor first stands; `when` is local time. `tilt` (degrees above the level), `up` (metres above the ground) and `lens` (degrees the picture is high, 48 without a word; 30 draws a far town closer) may be added where the best look is not from standing height (the top of a great building before you is taken in without them). `clear` (60 at most) is how many metres before that spot nobody stands about, for a view of something great that a stranger nearby would spoil; 15 if it is left out. `"world": true` is for a city told in many small places: a finished world is built round this one, 1,024 m square, and the places within 450 m are shown in it instead of getting worlds of their own. Set the middles of neighbouring ones about 700 m apart and one can ride from one into the next. Leave `by` out and `send` fills it in.

**Every touch needs a `why`**: what you saw, and where. Say only what you saw in a photo or know from a source.

### What a touch can be

In order of how much each one changes, so begin at the top. `place words KIND` has every word of each.

1. **`fact`**: something true of the whole place: `house.family` (the kind of house, by name), `house.wall`, `house.wall_colour`, `house.roof`, `house.roof_colour` (a colour too may be a mix, of words or of your own: `{"#b98264": 0.7, "#ad7258": 0.3}`; which house has the redder roof and which the paler one is known from above, so one line does for all roofs), `house.roof_shape`, `house.floors`, `house.stoops` (how many of them have steps up to the door, 0 to 1), the same for `flats` (`work.family` for shops and offices: one line instead of a hundred houses in a town where these look like the homes), `road.residential.surface` and the like, `walk.blocks` (the colour of the bricks they walk on), `walk.lamps`, `rock`. A value is one word, or a mix with shares.
2. **`road`**: a street by its name or a point on it: `surface`, `width`, `lanes` (how many are driven in, both ways together), `parking` (or by side: `{"north": "angled", "south": "parallel"}`). With a point, `"block": true` says it of that one block alone, and `"within": 20` of the 20 m to each side of the point. `"wires": false` for a street without poles and wires. Aerial photos show them all.
3. **`house`**: one house by a point inside it, or many that are alike in one touch (`"houses": ["35.16821,-5.26190", "35.16830,-5.26181"]`): `height` (to the top of its walls, not of its roof), `floor`, `wall`, `laid` (what the wall is built of), `roof` (its colour), `covered` (with what), `shape` (of its roof), `trim`, `family`, `window`, `cornice`, ... `"belfry": false` takes an invented steeple off a church, `"as": "house"` takes a landmark's look away from what is none (a guest house called "Castle"), `"whole": true` speaks to a house that the map draws in several parts, and `"gone": true` is for one that is not there any more.
4. **`patch`**: a stretch of ground by its corners, `line`, in metres east and south of its spot: what it is `laid` with (`sand` and `water` too: a pool or canal with built edges), its `colour`, and `along`: the way by the compass that the long side of its bricks or slabs runs (0 is north). Where two overlap the smaller one lies on top, a path on a lawn for example. `{"clear": "lamps", "at": ..., "within": 6}` takes away lamps that nobody sees there.
5. **`grove`**: a park, an avenue or the trees round a square at once: `{"grove": {"Ulmus pumila": 0.6, "Picea pungens": 0.4}, "at": "35.68720,-105.93820", "within": 35, "count": 24, "height": [9, 16]}`, or in a `line` of corners. It takes the place of what the program grew there (`"keep": true` leaves that), and keeps clear of houses, things and roads. **`plant`** is one tree that matters, **`clear`** takes away trees that are not there. `python -m photocopy library LAT,LON` lists what grows here.
6. **`lamps`**: lamp posts along paths, each `[metres east, metres south]` of the spot in `line`, of one `sort`.
7. **`thing`**: a landmark that the program does not know, told in parts (below).
8. **`story`**: something true that happened at one spot, in at most 300 letters, with a `title`: whoever walks or rides by is told it. `why` names where it can be read. Nothing about people who are alive and not public, and your own words, not a copied sentence.
9. **`gathering`**: a crowd that came together on a day (`on`, `from`, `to`, `people`). It shows only in worlds of that day, and a person checks it.

Correct a fact before single houses: everything of its kind follows.

### A landmark in parts

```json
{"thing": "The clock tower", "at": "35.16840,-5.26238", "turn": 20, "instead": true, "why": "square and white, about 14 m by the people beside it", "parts": [
  {"is": "block", "of": "concrete", "colour": "#e9e4d8", "size": [4, 11, 4], "at": [0, 0, 0]},
  {"is": "wall", "of": "stone", "colour": "#b98a5a", "from": [-2.3, 2.3], "to": [2.3, 2.3], "foot": 7, "tall": 3, "thick": 0.3, "holes": {"wide": 1, "tall": 2.2, "foot": 0.2, "every": 1.5, "head": "round"}, "times": {"n": 4, "round": [0, 0]}},
  {"is": "roof", "of": "slate", "colour": "#a8552f", "size": [5, 5], "at": [0, 11, 0], "tall": 2.5, "hip": 1}]}
```

Metres, on axes of its own: right, up, and towards whoever looks at its front, which faces south until `turn` (clockwise). `instead` takes away what the map has standing there; `"instead": "part"` cuts only what the thing covers out of a greater building's outline. Several things may share a spot when their names agree up to a comma ("The clock tower", "The clock tower, dome").

Begin with the mass: a `wing` for each body of the building (`{"is": "wing", "of": "plaster", "colour": "#c99c70", "size": [24, 12], "floors": 3, "floor": 3.5, "windows": {"wide": 1.1, "tall": 1.8, "every": 3, "head": "round", "frame": 0.2}, "roof": {"tall": 3, "hip": 0.4, "colour": "#8a4a35"}, "cornice": [0.3, 0.4]}`), a block, a round or a loft for a tower. Then what makes it that building and no other: the door, the gable, the arcade, the crown. `times` repeats a part in a row, in rows above each other or round a point; use it instead of saying a window twelve times. Some kinds of building come whole, in a word or two: `amphitheatre`, `iwan`, `chattri` and `cupola` (Mughal India, Persia), `podium`, `gallery`, `prasat`, `stair` and `naga` (Khmer temples); see the files in `earth/` for the Colosseum, the Taj Mahal and Angkor Wat. Open ironwork comes as `truss` (a tower's shaft or leg), `girder` (a flat web between four corners) and `arch` (a ring with fans in it and a plate over it): see the Eiffel Tower. A landmark over 60 metres high is seen from other worlds too, to ninety times its height, so its outline matters more than its trimmings. `ground` shapes the land where the survey is too coarse: a terrace, a sunken court, a gorge. Everything else is block, prism, round, dome, column, roof, loft, skin, wall (with holes glazed and framed), bar, clock, jet, flowers, screen, figure, flag, letters: `place words thing` has them all, `place words dome bar` one or two.

Take outline and size from the draft, count floors, arches and windows in the photos, and get the outline seen against the sky right first: that is what one knows a building by. `glass` is leaded in small panes, as in a church, and `glazing` hangs in large sheets; `concrete` shows the boards it was cast in, and `precast` is smooth. Letters may say only words of the place's own name. `flowers` are planted beds: chrysanthemums, each plant a dome in one of the `colours`, or with `"kind": "fountain grass"` tufts under plumes. A `flag` may be only that of the country or the state the place lies in, or the European Union's or the United Nations'; any other is left out. A file holds 200 kB.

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
