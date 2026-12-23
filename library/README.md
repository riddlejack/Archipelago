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
