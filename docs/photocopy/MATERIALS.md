# From a mile off to a hand's breadth

A place is measured at some sizes and not at others. A laser gives the shape of a mountain to a metre, a satellite its colour to
ten, a visitor's photo its cracks to a few centimetres, and nobody has the grain of that one boulder. This page says who fills
which size, so that scans, laser data, photos and the library make one surface and not four laid over one another.

## Who decides what

| what | decided by, the best one there is | never by |
| --- | --- | --- |
| shape down to the survey's own cell | a scan or photogrammetry, then LiDAR, then a coarse elevation model | the library |
| colour, taken as the mean over some metres | the satellite and what many people's photos agree on (`dress.py`, `witness.py`) | the library, or one photo's edit |
| stains, beds, cracks, down to a photo's own pixel | the photos of that wall (`strata.py`, scans) | the library, where a photo has it |
| everything finer | the library, chosen by what the place is made of | |

Two rules follow.

1. **The library adds only what is finer than the measurement under it.** Every measured layer knows its own pixel in metres
   (`px`). A library layer comes in below about four of those, with everything coarser taken out of it, so it never blurs or
   doubles a real crack, and no tile shows from afar.
2. **The library carries no colour of its own.** Its colour is a share of the usual one (half grey is as usual, so `2 x` in the
   shader), and the place's measured colour is multiplied by it. One granite serves Yosemite and Mont Blanc.

## An entry

`photocopy/library/<kind>/<id>.*`, with one `<kind>.json` for the whole pack; `library.lend()` copies what a world uses into the
world. For a surface (rock, bark, earth, plaster, brick):

| field | meaning |
| --- | --- |
| `id`, `name` | |
| `for` | patterns of what it stands for: rock types and ages, regions, species. A place always finds its nearest kin |
| `metres` | how many metres one tile covers |
| `colour` | the usual colour, linear; only used where nothing was measured |
| `files.colour` | share of the usual colour, 8 bit, tiling |
| `files.relief` | red and green the tilt, blue the height, tiling |
| `depth` | metres from the lowest to the highest of that height |
| `rough` | how rough, 0 to 1, or a fourth channel of the relief |
| `beds` | in the `masonry` pack only, and only for walls laid of cut stone: metres up at which each course begins |
| `follows` | loose ground only: `rock` where its stones have broken off the rock near by and take that rock's colour, `own` where they were carried there or are sand |
| `source`, `licence` | if anything in it is not our own work. Our own or CC0 only |

These are plain pictures in plain units, so the page, Blender, Unity and a `.glb` can all make their own material from them. A
world lists what it holds under `materials`, by the same fields.

The `masonry` pack (`library/make/masonry.py`) has two sizes a surface: `courses`, some metres of wall with its joints, x metres along
it and y metres up, its beds level, and `block`, a metre of the stone's own face with no joint. Since the joints between two courses
run straight across, a wall can slide each course sideways by its own amount (`beds` says where one begins), and then nothing tells where the
square repeats. Soot under ledges, streaks and tide lines are left to the shader, which knows what stands above.

## Nearer and nearer

| distance | what draws it |
| --- | --- |
| past 300 m | shape, measured colour, beds and stains. No library |
| 300 to 30 m | the photographed stone, or the library's coarsest tile where there is no photo |
| 30 to 3 m | a tile of several metres, and real shape: ledges, blocks, loose stones |
| 3 m to touching | a tile of a metre or two and one of about thirty centimetres, a pixel a third of a millimetre, with its own shadow in the cracks |

- What counts is how much ground a pixel of the screen covers, not the distance: fade each step by that, and leave its texture
  reads inside an `If`, so nobody pays for a grain they cannot see. The far view must cost what it did before.
- At most 16 textures reach one material under WebGPU, and the ground's outer rings are at 16. New surfaces are further layers of
  the arrays in `load.ts` (`Layers`), not further textures.
- Shape near the eye comes from the finer square and from instances (`rocks.ts`), not from a finer mesh everywhere.
- Never read every side and every size and blend them: choose one by its weight with `dice()` (`viewer/src/pick.ts`), and the picture
  built up over frames is the blend. Rock went from six pairs of reads to one, and looks the same standing still and moving.
- Say what the memory comes to. A world should lend no more than about 4 MB for each kind of thing, and unpack to under 200 MB.

## The ground and its grass

`library/ground` (`library/make/ground.py`) has seventeen squares of living ground, one size each, about a millimetre a texel: soils, turf, needles, moss,
leaves by age and kind. They are the exception to rule 2: under trees and grass nothing was measured, since the satellite saw the crowns, so
`floor.py` says how much of its own colour each square keeps there.

`library/tuft` (`library/make/tufts.py`) has ten tufts, from lawn to savanna, four pictures each, the last two in seed. `<id>.webp` is colour over outline; in
`<id>.n.webp` red and green are the way each point faces and blue is what it is: under a fifth a stem or a seed head, above that a leaf, the lighter the
later it withers. So one picture serves May and August. `cover` is how much of a picture is grass: the viewer plants as many tufts as close the sward, whichever they are.

Three things decide whether grass looks right, and none of them is the blade:

- **Near and far must be one colour.** Blades are coloured by splitting what the satellite saw into live leaf and straw whose mean is what it saw. Ground must not
  shine: at a low angle a flat field mirrors the pale sky and turns grey (`GroundLight` in `leaf-light.ts`).
- **It must close.** Bare soil shows between tussocks and nowhere else, and is dark there.
- **It must be mottled from afar**, at two, eight and thirty metres, or a hillside is a painted wall.

## What houses are faced with

`photocopy/facing.py` picks a material for every wall and roof of a world: by what it is of, the kind of house, the country, the age
of that kind, and for brick the colour of the wall (red clay and buff are not one brick in two paints). It chooses from two packs:

- `library/build`, made by `library/make/build.py`: bricks, plasters, boards, tiles, slates, felt, and three `grit-` surfaces that take
  over within arm's reach. The colour of each house stays its own; the pack brings bonds, joints, chips and grain. An entry's `for` says
  whom it is for: `skin`, and if it is not for everybody `families`, `regions` (`both` asks for the two together), `since`, `to`, and
  `by: "colour"` for one that is only taken where the wall has its colour.
- `library/masonry`: the cut stones that `CUT` in `facing.py` names, with the same words.

To give a region a wall of its own, write a recipe in `library/make/bricks.py`, `walls.py` or `roofs.py`, bake it with
`python3 library/make/build.py ID`, and look at it with `--sheet out.jpg --metres 2 ID` (`DRAWN=1024` keeps the sheet sharp). A world
takes the nine or fewer that cover most of what is in sight. Each building's choice travels in its record (`FACTS` in `facade.ts`): wall,
roof, and the stone of its columns and mouldings.

## Where rock comes from

All three sizes of every kind start from scans (`library/make/stone_scan.py`): of a surface, of a piece of one joined up with itself along the seam where its
sides differ least, or of a whole cliff in the round laid flat. Rock grown from numbers alone looks like clay beside a photo, however much is put into it.
What makes a kind that kind and is not in its scan is then laid over it in true relief (`library/make/stone.py`): the beds of sandstone and soft limestone, the
bands of gneiss, flint in chalk, sand turned to rock between river stones, the bits in tuff. Lay on little: what is grown shows at once where it is strong.

No square of a wall may be found twice. Each kind has two walls from different scans (`other`, as wide and as deep as the first), and pieces next to
each other along a bed never take the same one. Pieces are shifted, and in rock without beds turned upside down, but never mirrored: an eye
finds a mirror at once. Stains wider than a thirtieth of a square are taken out of its colour, and `stain` keeps how far they wandered (a
logarithm for red, green and blue); the viewer lays them over the wall again as a pattern that never comes round.

## How it is judged

Next to a real close-up of the same kind of thing, at 300, 30, 3 and 0.3 m, unlit differences aside: could one tell which is the
photo? And the same frame before and after: what did it cost, in triangles, texture reads and memory?
