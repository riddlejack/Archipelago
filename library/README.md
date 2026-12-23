# The library

Finished trees for any place on Earth, made once in Blender so that nobody who builds a world has to wait for Blender, or have it.
They are ours and in the public domain (CC0): use them here, in a game, in a film, without asking.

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

A species is one entry in [`make/species.py`](make/species.py): its height, its outline, how it branches, its leaf, its colours. Then

```
pip install bpy pillow scipy matplotlib       # Blender 5, as a Python package
python library/make/pack.py fagus-sylvatica   # about ten seconds
python -m pytest tests/test_library.py
```

and look at it: `cd viewer && npx vite`, then a world of yours with `&treerow=64` in its address for its first library tree, `&treerow=0,64` for that
beside the shape it takes the place of.

| file | what it does |
| --- | --- |
| `make/leaves.py` | leaves, needles, petals, and twigs set with them, as plain meshes |
| `make/bake.py` | Blender takes three pictures of a twig: its colour, the way each point faces, and what each point is |
| `make/crowns.py` | whole trees: a trunk, limbs that reach for light in the outline the species has, and a place for every twig |
| `make/pack.py` | three specimens (from a field, from the edge of a wood, from inside one), two twigs and a leaf, squeezed into about 350 KB |
| `make/portrait.py` | a whole tree with every leaf, lit by the sun, for looking at |

## What a pack is

`index.json` names them all: size, colours, and `for`, the kin each may stand in for, as patterns of Latin names. Beside it, three files each:

* `<id>.webp`: two twigs and one leaf, side by side. The upper half is colour, as a share of the usual colour of that part (half grey is
  as usual), because the world has its own say in how green its trees are. The lower half is the outline.
* `<id>.n.webp`, half as large: red and green, the way each point faces; blue, what it is (90 twig, 178 leaf, 255 flower).
* `<id>.bin.gz`: the specimens and the leaves of each twig as whole numbers. `read` in `photocopy/library.py` and `unpack` in
  `viewer/src/tree-bank.ts` say what follows what.

The viewer draws a twig as one flat card while it is a few metres off. Closer than that every leaf on it is its own small card, standing
where it stood when the picture was taken, so nothing moves when one gives way to the other.

## Shrubs and great-leaved herbs

`photocopy/library/brush/` holds what tells one bush from the next at arm's length: two twigs in leaf, or two single leaves of a banana or a taro,
and a truss of its flowers. The viewer grows the body itself (`viewer/src/plant-bush.ts`, `plant-great.ts`), so a bush costs the same
triangles with them as without, and a file is about 60 KB. Recipes are in [`make/brush.py`](make/brush.py): one line a species.

```
python library/make/brush.py rosa-canina      # a few seconds; without a name, all of them
```

`brush.json` says for each which body it goes on, how long its twigs are, how much it flowers, and `for`, its kin. The pictures lie side by side.
Upper half: light, half grey being as usual, and the outline. Leaves have no hue of their own, because `photocopy/flora_plants.py` says what
colour a species is in each month. Lower half: which way each point leans (red right, green up) and how it shines (blue).

## Carved figures and capitals

`photocopy/library/carved.npz` holds six robed figures, as they stand along the tops and in the niches of churches and palaces, and a leafy
(Corinthian) capital, each twice: about 2,400 triangles for near, 700 for far. Every corner also knows how much daylight reaches it, which is what
keeps the folds dark. They are modelled in [`make/carved.py`](make/carved.py) as solids that melt into one another, copied from nobody:

```
pip install numpy scipy fast-simplification
python library/make/carved.py        # half a minute
```

A new figure is one line in `CAST`: the leg it stands on, what either hand does, a beard or a veil. `ornament.carved` puts them on a building.
