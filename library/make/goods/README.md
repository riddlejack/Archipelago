# What stands in the shop windows

`viewer/public/goods/` holds one picture for each kind of shop (bakery, bar, books, butcher, chemist, clothes, electric, fabrics, fish, florist,
general, grocer, hardware, jewels, luggage, shoes, toys; and for places to eat dining, kebab and snack), 50 to 200 KB each. A world loads only those it has shops for. On each picture are

- the **front row**: what stands right behind the pane, 2.4 m of it. Low things (up to 0.6 m) and tall ones (up to 1.2 m) are apart,
  so that the page can set one before the other; a clothes shop has figures 1.8 m high instead.
- the **wall**: 3 m of shelves, 2.25 m high, in three bays, with how deep every point of it lies, so that the page can look round
  the edge of a shelf. The same wall, cut to one bay, stands as a rack in the middle of the floor.

`NAME-2.webp` is a second front row, so that two shops of a kind are not dressed alike: every other one has it. It is loaded only where
there are two of that kind.

Both go on without a seam to the left and right. `viewer/src/goods.ts` says which shop sells what, from its name and from what the map
calls it; `facade.ts` hangs the pictures behind the glass and lights them.

## Making them

```
pip install --target /tmp/bl bpy numpy pillow opencv-python-headless scipy     # Blender without its window
export PYTHONPATH=/tmp/bl
python library/make/goods/cut.py                            # clothes hung on a body and let fall; some minutes, kept in ~/.cache
python library/make/goods/build.py /tmp/shots               # all of them; or `grocer`, or `grocer.wall`
python library/make/goods/pack.py /tmp/shots viewer/public/goods
```

`QUICK=.4 SAMPLES=20` draws a panel in seconds, to look at; those in the repo were drawn with `QUICK=.6 SAMPLES=32`, about a minute each.
`THREADS` says how many cores to use, `DEPTH=1` measures only how deep a wall is.

| file | what is in it |
| --- | --- |
| `prints.py` | labels, book covers and spines, price cards and cloth patterns, drawn by rules from made-up makers and titles |
| `things.py` | tins, cartons, bottles, jars, books, loaves, fruit, trays, shelves, and how a shelf is filled |
| `figures.py`, `cut.py` | tailor's dummies and what they wear, shoes, bags, hangers, folded cloth |
| `food.py`, `dress.py`, `house.py`, `fine.py` | the panels, one function each |
| `garden.py` | flowers petal by petal, pots and wrapped bunches; the flower shop |
| `meat.py`, `play.py` | steaks, hams and cheese; bears, trains and boats; the butcher's and the toy shop |
| `fish.py` | whole fish drawn from their outline and their markings, fillets, shellfish, crushed ice; the fishmonger's |
| `eat.py` | tables laid for guests, a room with a bench along its wall; the counter, the spit and the boards of a take-away |
| `again.py` | the second front rows |
| `stage.py` | the camera (looking straight on, everything at its true size), the lamps, and depth |
| `pack.py` | how the sheet is laid out |

**One more kind of shop**: write `NAME_low(S)`, `NAME_tall(S)` and `NAME_wall(S)` (and `NAME_low2`, `NAME_tall2`), put them in `PANELS` in `build.py`, and give the kind
a line in `GOODS` and its words in `SELLS` in `viewer/src/goods.ts`.

Every maker, title and price is made up. Please keep it so: no real maker's name, badge or packet. The models named in `haven("...")`
are [Poly Haven](https://polyhaven.com)'s, CC0; everything else is made here. The pictures are CC0 too.
