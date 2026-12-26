# The library

Finished trees for any place on Earth, made once in Blender so that nobody who builds a world has to wait for Blender, or have it.
They are in the public domain (CC0), and so are the scans of bark they wear: use them here, in a game, in a film, without asking.

```
photocopy library 48.8584,2.2945          what grows in Paris, and what each species is planted as
photocopy library --find maple            what there is, by name
photocopy library 48.8584,2.2945 --glb out   the same trees as .glb files for Blender, Unity, Unreal, Godot or three.js
photocopy library 48.8584,2.2945 --json   for programs
```

`photocopy/library/` holds what a world is built from. `library/make/` is how it was made.

## What to make next

Not by taste. Every place people stay in or go to see (hotels, beaches, waterfalls, temples, parks, from Overture Maps) was counted in
quarter degree squares; a square counts by the square root of what it holds, so that no city and no well mapped country rules. Each
square's trees come from `photocopy/flora.py`, by ecoregion, height, and whether they stand on open land, by a river or in a street. That
gives every species a share of the trees that visitors see. Each world's receipt also says which of its species have no entry yet.

## Making one

Start from photos, not from memory: the whole tree, a branch at arm's length, the bark. A species is then one entry in
[`make/species.py`](make/species.py): its height, its outline, how it branches, its leaf, its colours, its bark. Then

```
pip install bpy pillow scipy matplotlib       # Blender 5, as a Python package
python library/make/pack.py fagus-sylvatica   # about a minute; without a name, all of them
SHAPE=1 python library/make/pack.py fagus-sylvatica   # only how it stands, the pictures of its twigs stay: some seconds
photocopy library --find beech --glb out
python library/make/portrait.py out/fagus-sylvatica.glb beech.jpg whole crown twig trunk below
python -m pytest tests/test_library.py
```

and hold the portrait beside the photos, near and far. `portrait.py` opens the finished file, so what you see is what everybody gets. In a
world: `cd viewer && npx vite`, then a world of yours with `&treerow=64` in its address for its first library tree.

Most species have a near relation that is here already. `like(...)` in the same file begins with that one's recipe and says only what
differs: a coast live oak is a holm oak with a wider, lower crown, a leaning trunk and small toothed leaves. That is the cheap way to many
species, and also the easy way to a lazy one: hold it beside photos of its own, not of its relation's.

| file | what it does |
| --- | --- |
| `make/leaves.py` | leaves, needles, petals, and twigs set with them, as plain meshes. Leaves sit round a twig as they do in nature, a golden angle from one to the next, turn to the light and hang by their own weight, no two alike |
| `make/bake.py` | Blender takes pictures of a twig from thirteen sides, and of single leaves: colour, the way each point faces, and what each point is |
| `make/crowns.py` | whole trees. Shoots grow towards free air inside the outline the species has, and join into boughs and limbs; each is as thick as what it carries asks, sags by its own weight, and twigs stand on its last ends |
| `make/bark.py` | barks: scans made ready, and those that are drawn after photographs (run it with no folder to make only those) |
| `make/pack.py` | three specimens (from a field, from the edge of a wood, from inside one), two twigs and their leaves, squeezed into about a megabyte |
| `make/portrait.py` | a finished `.glb` lit by the sun and the sky, for looking at |

What photos taught, and what is easy to get wrong:

* A tree is few forks and long limbs, thick at the trunk and thin at the twig. Many even branches look like a bottle brush.
* Leaves are never all one way. Most lie to the light, all hang a little, and each has its own size, angle and green.
* A crown has holes. Leaves gather in clumps at the ends of boughs, with sky and dark wood between them.
* No crown is one smooth dome. It has several heads (`uneven`, `heads`), and a wood of them has a ragged top.
* The back of a leaf is paler than its face, on some kinds nearly white (`back`): that is what flickers in a white poplar or an olive.
* A lobed leaf has a rib to every lobe and folds along each (`HANDS` in `leaves.py`: maple, plane, fig). One rib makes every leaf an oak's.
* Bark changes up the trunk: a pine is grey at the foot and orange above, a cottonwood furrowed below and smooth and pale above (`upper`; with `level` its edge is a clean cut, as under a royal palm's crown).
  `stretch` and `broad` say how many times longer and broader than life a bark's picture is laid.
* A limb is not a smooth bow. Where a side branch leaves, the limb turns the other way (`elbow`), and several stems grow out of one foot.
  But it doesn't kink like bent pipe: the grower rounds every turn, and near by the viewer draws the curve through a limb's rings, not the straight lines.
  `climb` says how steeply limbs rise; two numbers are by the trunk and at the crown's edge, for a vase that arches over, as an elm's.
* A feathered leaf is mostly gaps. If its leaflets are as broad as the space between them, from three metres it is a paddle, and the crown is solid.
* A flower is a handful of round petals with a deeper throat, not a ragged scrap; a fruit is a ball (`flower=dict(ball=True, ...)`).
  `twigs` is the share of twigs in flower (half, unless you say), `girth` how stout a spike of flowers stands. A trumpet's lobes begin at its rim (`mouth`), and it hangs its head (`nod`).
  `heart` is the cone in the middle of a magnolia's; every third of its petals lies open.
  `stamens` instead of petals makes a powder puff (an ʻōhiʻa's), a `ball` of which there are `many` a truss of berries (a rowan's), and `plumb` lets a spike hang straight down however its twig lies (a wingnut's strings), `stand` has it stand up (a horse chestnut's candles).
* Twigs don't grow only at the ends. Short shoots stand along the limbs too (`shoots`), or the inside of the crown is bare poles.
* A palm's frond is no picture. It bends in one arch under its own weight, and is made of as many short lengths as its leaflets ask, so that each leaflet hangs
  by itself with sky beside it (`frond`: `leaflets` to a side, each `leaflet` of the frond long, `twist`, `nuts`; `plumy`: leaflets in two planes, as on a royal palm). A fan is one
  pleated sheet to its middle, and then fingers that hang from `bends` on. A sugar palm's are stiff and cut deeper (`fan="star"`), and each blade is bent down from the end of its own stalk
  (`held`: the stalk's share, `nods`: how far), so the head is a ball of fans that face you; `folds`: how far a dead one has shut, `keel`: how far a live one is folded along its midrib, `tucked`: how far up the dead skirt begins.
  Make a palm as tall as it gets: a lower one keeps its whole head and stands with part of its stem under the ground (`rooted` in viewer/src/tree-field-sums.ts). `stubs`, `booted`: how many feet of old fronds, and over what share of the stem; `neck`: how
  far it swells under the crown.
* A hemlock is known from afar by its tip, which bows over: `nod` says how much of it. A black spruce by its lowest boughs, of which some are `dead`.
* A stout limb swells where it leaves the trunk. Without that it looks stuck on, most of all on a baobab.
  The swelling is not a collar, the same all round: near the trunk each point of the limb's skin spreads until it lies on the trunk's bark and takes the trunk's
  light there (`_fillet` in `photocopy/library.py`, `joined` in `viewer/src/trees.ts`), so the two meet as one skin with no edge.
* Twigs begin on wood that is drawn, and a limb's lengths share their rings. A gap of a centimetre is seen from arm's length.
* A column (Italian cypress, Lombardy poplar) wears its twigs on its skin, as evenly as tiles: `skin_share` is how many of them sit there. By chance alone it gets slits one sees through.
* `pollard`: a tree cut back to its knuckles every winter. `spokes` are its arms; each forks once and ends in fists, and straight shoots stand out of
  them. `CUT` in `photocopy/library.py` says where squares and avenues are kept so; only low planes among houses are taken for one.
* A tree that grew up in a wood is another tree than one in a meadow: half its height is bare trunk, and its crown is a narrow, ragged brush. Such a
  recipe is a `like(...)` with a high `base`, a high `leader` and a small `r` (`Populus angustifolia crowded`). `CROWDED` in `photocopy/library.py` names the
  kinds that have one, and `crowded` says which trees of a place are shut in: those at a wood's edge keep their low boughs.
* A standing dead conifer (`Pinus contorta snag`) is a recipe too: `lost` boughs, twigs with next to no needles. `KILLED` beside `CUT` says where they stand.
* A conifer's needles sit along the whole shoot, not in a fan at its end, and most kinds have them all round it. A bough ends in a bud.
  A pine's tuft (`lie="tuft"`) is a star from its end, so close by it wears a third picture, square to its shoot.
* Scales too: on a sequoia they are awls that stand off the shoot (`rough` in `scale`), on a cypress they lie flat. An acacia's leaves sit in bunches
  between its thorns (`sprig`: `thorns`, and on what share of the knots, `armed`).
* An oak's last leaves ring the bud and spread to the light (`rosette`, how far they lean out). Thrown forward they look like a fanned deck of cards.
* A twig is thin and dull. Red or orange wood as bright as in a close photo turns a whole gum or magnolia brown from thirty metres.
* A stone pine is known by the bare limbs that fan out of its fork: `spokes` (how many, how steep, how far out they stay bare).
  All from one point and all alike they are the ribs of an umbrella, and the tree a lollipop. A fourth number, over how much of the trunk's top they
  leave it, sets them off one by one, some low and some steep, none straight; `lean` and few, tight tufts (`gather`) do the rest.
* A clipped tree is an entry of its own (`Cupressus sempervirens clipped`): blunt, and as wide at the shoulder as at the hip. No rule plants it; a place file
  names it, as the garden of the Taj Mahal does.
* A leaf is not paper. Its ribs leave the midrib at a slant and bend toward the tip (`rise`), the blade stands up a little between them (`pleat`: .007 is a
  leaf, .032 is corrugated iron), its edge goes up and down (`wave`), and it shines (`gloss`). On beech, hornbeam and elm the leaves lie in two flat rows (`ranks`).
* A trunk doesn't widen like a skirt. It goes over into separate roots, and a kapok's stand out as plates (the whole part of `flute`, in tenths).

## What a pack is

`index.json` names them all: size, colours, bark, and `for`, the kin each may stand in for, as patterns of Latin names. Beside it, three files each:

* `<id>.webp`: a sheet for each of two twigs (with flowers and without, or two kinds), sixteen cells each: the twig from thirteen sides, then
  three single leaves, or two and a truss of flowers. The upper half is colour, as a share of the usual colour of that part (half grey is as usual),
  because the world has its own say in how green its trees are. The lower half is the outline. A palm's two twigs are a length of a live frond
  and of a dead one (`dry` in the index), or whole fans. What hangs in a bow can't be one flat picture, so each of a palm's leaflets is three
  pictures end to end, its foot, middle and tip (`still` in the head of the `.bin.gz`), and nothing sets them askew.
* `<id>.n.webp`, half as large: red and green, the way each point faces; blue, what it is (76 twig, 158 leaf, 255 flower: far apart, because small pictures packed hard bleed into each other).
* `<id>.bin.gz`: the specimens, and the leaves and wood of each twig, as whole numbers. `read` in `photocopy/library.py` and `unpack` in
  `viewer/src/tree-bank.ts` say what follows what.

### Trees kept elsewhere

A pack is about 0.6 MB, so the common trees come with Photocopy and the rare ones need not. Made with `ELSEWHERE=FOLDER`, a tree has only its line in
`index.json`, with the SHA-256 of each of its files (`sums`), and its files go to that folder. Put them where `away` in `index.json` says, any address that
serves files (`PHOTOCOPY_LIBRARY` names another one). `make` then fetches such a tree the first time a place grows it, checks it against its sums, and keeps
it with the other downloads. Without a network its nearest kin stands in for it, and `make` says so. No tree is kept elsewhere yet.

### Bushes and young trees

A grown tree made small would have leaves like a moss, so nothing lower than four metres wears one. It is a bush (grey willow, hazel, hawthorn, mastic, sickle
bush) or a tree in its first years, each with leaves of their real size. `SMALL` in `photocopy/library.py` says which stands where, by outline, latitude and
longitude. A world holds three such kinds at most, over and above its twelve grown trees. Conifers and palms may be lower themselves (`LEAST_TALL`).

## Clipped hedges

What one sees of a hedge under the shears is the ends of its shoots, hundreds of them, with the dark of the inside between the leaves. So
`photocopy/library/hedge/` has two handfuls of such a face for each kind, seen from in front: box, privet, hawthorn, yew, Italian cypress,
cherry laurel, oleander and hibiscus, true to size (`across` in `hedge.json`: how many metres a picture is wide). The pictures are laid out as
those of the shrubs are. A hedge that has none of its own wears its nearest kin's, by `for`. Recipes: [`make/hedges.py`](make/hedges.py).

```
python library/make/hedges.py buxus      # a few seconds
```

`bark/<id>.webp` is a tile of bark, colour above and height below; `bark/bark.json` says how many metres it covers.

The viewer draws a twig as one card with the picture of the side the eye is on, so that no twig is ever a sheet seen edge on. Within some
metres every leaf on it is its own, folded along its middle, standing where it stood when the pictures were taken, so nothing moves when one
gives way to the other.

Further off a whole tree is one card with a picture of the specimen, taken as the world opens. That picture knows how near each part of the crown
is, and so it shades itself by where the sun is: hollows between boughs are dark, and the side turned from the sun too.
A still (`App.still`) has time, so there trees stay trees twice as far out and carry more of their leaves (`patience` in `viewer/src/trees.ts`).

## Shrubs and great-leaved herbs

`photocopy/library/brush/` holds what tells one bush from the next at arm's length: two twigs in leaf, or two single leaves of a banana or a taro,
and a truss of its flowers. The viewer grows the body itself (`viewer/src/plant-bush.ts`, `plant-great.ts`), so a bush costs the same
triangles with them as without, and a file is about 60 KB. Recipes are in [`make/brush.py`](make/brush.py): one line a species.

```
python library/make/brush.py rosa-canina      # a few seconds; without a name, all of them
```

A world lends its bushes twigs in the order they stand in its list, twelve kinds at most: the viewer's sheet of small drawings holds no more.
A kind past that wears the plain leaves of its body.

Ferns and bracken are made the same way by `fern()` in that file: the pictures are two whole fronds, or two side branches of bracken, and
`many`, `out` and `up` say how the viewer holds the fronds. Cousins may wear each other's twigs only on a like body: what grows as a protea,
gorse, broom, lavender, dwarf pine or fern lends to its own form and borrows from it alone (`STRICT` in `photocopy/library.py`).

`brush.json` says for each which body it goes on, how long its twigs are, how much it flowers, and `for`, its kin. The pictures lie side by side.
Upper half: light, half grey being as usual, and the outline. Leaves have no hue of their own, because `photocopy/flora_plants.py` says what
colour a species is in each month. Lower half: which way each point leans (red right, green up) and how it shines (blue).

## Carved figures and capitals

`photocopy/library/carved.npz` holds six robed figures, as they stand along the tops and in the niches of churches and palaces, what holds up a clock on a roofline, a coat of arms, and a leafy
(Corinthian) capital, each twice: about 2,400 triangles for near, 700 for far. Every corner also knows how much daylight reaches it, which is what
keeps the folds dark. They are modelled in [`make/carved.py`](make/carved.py) as solids that melt into one another, copied from nobody:

```
pip install numpy scipy fast-simplification
python library/make/carved.py        # half a minute
```

A new figure is one line in `CAST`: the leg it stands on, what either hand does, a beard or a veil. `ornament.carved` puts them on a building.

## Ground and grass

`photocopy/library/ground/` is soil, turf, needles, moss and fallen leaves, out of CC0 scans: one line each in [`make/ground.py`](make/ground.py).
`photocopy/library/tuft/` is grass, ten kinds of tuft grown in Blender by [`make/tufts.py`](make/tufts.py): how many blades, how long, how they bend, what
stands in seed. `python library/make/tufts.py CACHE savanna --look DIR` makes one in under a minute and draws a sheet of it to look at. How both are used is
in [`docs/photocopy/MATERIALS.md`](../docs/photocopy/MATERIALS.md).

## Vehicles

`viewer/public/vehicles/` holds the cars, vans, buses and lorries every world draws from: ours, unbranded, CC0.

```
python library/make/vehicles.py sedan bus      # a minute or two each; without a name, all of them
node library/make/vehicles_lighter.mjs         # then takes out the triangles that say nothing, from all that still have them
```

It needs `numpy scipy scikit-image manifold3d fast-simplification embreex`. A body is a list of landmarks (bonnet, screen, roof, waist, wheels) in
`vehicles_cars.py`, `vehicles_new.py` (what was new from 2015 to 2025), `vehicles_old.py` or `vehicles_work.py`; `vehicles_shape.py` turns them into one smooth solid, and `vehicles_kinds.py` cuts the doors, lamps,
grille and windows out of it and builds the cabin inside. Four levels are kept, from about 28,000 triangles at arm's length to 500 down the street.
`vehicles_classes.py` says how long, wide and high cars of each class are, how far apart their wheels and how big their tyres;
`tests/test_vehicles.py` measures the finished files against it: tyres inside the wings, a few centimetres of gap in the arches, bumpers
low enough and no wider than the body. A new design wants a row there.

What one knows a country by is in `vehicles_local.py`: the jeepney and the tricycle of the Philippines, the danfo of Lagos. Such a design says `where` it runs (two letters
a country) and `till` when it was made; it then goes before any other of its `kind` there. If its sides are unlike, `right` says what differs on the right; if its wheels do not stand in
pairs, `rolls` says where each does. How much road it takes goes into `OWN` in `viewer/src/vehicles.ts`, its paint into the country's `livery` in `photocopy/traffic_tables.py`, and what is
lettered on it into `BOARDS` and `OWN` in `viewer/src/vehicle-names.ts`.

## Shop windows

`viewer/public/goods/` holds what shops show and keep on their shelves: a picture for each of sixteen kinds, set up in Blender by
[`make/goods/`](make/goods/README.md) from models of our own and Poly Haven's, all CC0, with makers nobody has heard of on the labels.
