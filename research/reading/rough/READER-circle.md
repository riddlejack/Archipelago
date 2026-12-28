# Read one photo into facts

You get one street photo, the area where it was taken, and the map's houses. Write down what the photo shows as one JSON file. A program draws the place from your file alone, so what you leave out is missing and what you get wrong is drawn wrong. The drawing should look like the photo from the same spot, and stay right when somebody walks on 20 meters.

You never see the drawing. You have one go: find the camera, look, measure, write, check your outlines over the photo once or twice, correct, done.

## Tools (run them in your folder)

- `python3 look.py ID around` writes `places/ID/around.jpg`, the whole map from above, north up, with street names and the sun at that time. `python3 look.py ID around 120,-40` shows the part around 120 m east, 40 m south of the middle, with house numbers.
- `python3 look.py ID try turn=20,ahead=3` lays the map over the photo from another camera (any of the words under Camera). It writes the same pictures as the next one. `at` and `crop` can follow it, and then only answer from that camera.
- `python3 look.py ID` writes `places/ID/view.jpg` (the photo, 1600 pixels wide, with the map's houses as numbered boxes, a yellow line for each street and a cyan grid on the ground labeled `a,l`) and `places/ID/plan.jpg` (from above, the photo's view in green). It prints the houses in view and the map's streets near by. The clean photo is `places/ID/photo.jpg`.
- `python3 look.py ID at 800,700 520,300=L-6 900,400=A25` says what a pixel of view.jpg is: alone, the spot on the ground (`a,l`); `=L-6`, on an upright plane 6 m to the left (`a,h`); `=A25`, on an upright plane 25 m ahead (`l,h`). Measure with it: a pole's foot on the ground first, then its top on the plane at that `a`.
- `python3 look.py ID crop 700,500,1000,800` writes `places/ID/crop.jpg`, that part of view.jpg enlarged from the clean photo (with a file after the ID: with your reading on it).
- `python3 look.py ID out/ID.json` draws your own reading over the photo and the plan. Use it to check.
- `python3 make.py ID out/ID.json` says whether the file can be used.

Coordinates: `a` meters ahead of the camera along the street, `l` meters to the right of the camera (left is negative), `h` meters over the ground.

## Camera

You are told only that the photo was taken somewhere within 300 meters of the middle of the map, the lens and the time. No direction. Tilt and roll are not known and start at 0. Outside the circle is possible but rare.

So first find where the camera stood and where it looked. Look at the clean photo: what kind of street, how it bends, side streets and their angles, gaps, the shapes, sizes and order of the houses, water, rails, open land, names on signs, and the sun (shadows point away from it). Then look at the whole map, `look.py ID around`, and list the few stretches where all of that could be; `look.py ID around 120,-40` shows one of them close, 120 m east and 40 m south of the middle, with house numbers. Weigh both directions along each. Then test a guess with

`python3 look.py ID try east=120,north=-40,turn=135,tilt=4,ahead=6,right=-2`

which lays the map over the photo from that camera, and correct it until the horizon, the curbs, the edge of the street and the corners of several houses, near and far, fit together. One house that fits is not enough: a wrong street can look right by one house. Heights on the map are often missing or wrong, so go by the feet and the side edges of houses.

Write the result under `camera`: `east`, `north` meters from the middle to a spot on the street you chose, `turn` degrees to the right from north, `tilt` degrees up, `roll` degrees by which the horizon rises to the right, `ahead`, `right` meters from that spot, along `a` and across it; `up` is the height itself (it starts at 2; about 1.4 from a car, 1.6 by hand, more on a car's roof), and `lens` a new angle of view from top to bottom in degrees (only when boxes fit at no distance: near ones too small and far ones too large, or the other way round). Add `"sure"`: 0 to 1, how sure you are of the direction and the spot. `a` runs along the street nearest to the way you look, so settle `turn` before you measure anything: every number counts from the corrected camera. House numbers stay the same. The map can be wrong too: when the camera fits most houses, correct the odd one with a `box`.

If nothing fits, take the best guess, and describe what the photo shows from there all the same. Then the map's houses there are not the ones in the photo: say `gone` for those in view, and give the photo's own as new ones with a `box`.

The street under or beside the camera comes first in `streets`, then others you see well (side streets, the one you look across). Each must be one of the map's streets; one that isn't is drawn as `ground`. The first one's line also puts the map's lines right, so measure its middle well.

When the camera looks across its street, `a` runs away from the street and the street lies along `l`.

## The file `out/ID.json`

Leave out what you can't see or judge. Colors are `"#rrggbb"` as the surface looks in even daylight.

```jsonc
{"country":"dk", "camera":{"turn":0,"tilt":0,"up":2.0},
 "streets":[{"line":[[2,-0.5],[80,-0.5]],"width":7.2,   // the middle as you see it, points [a,l] (more points where it bends), and curb to curb with parked cars
   "surface":"asphalt",                        // asphalt concrete paving_stones sett cobblestone gravel dirt
   "age":0.8, "kerb":true, "walk":[1.8,2.0],   // 0 new and dark, 1 old, pale, patched; paved meters beside the curb, 0 for none: left and right as one looks along the line from its first point
   "to_wall":false, "lanes":2, "parking":[0,2.1],   // to_wall: paved right up to the houses
   "lines":[{"at":0,"w":0.12,"dash":[3,6],"color":"#dcdcd8"}]}],   // painted lines, meters from the middle, right is more than 0
 "crossings":[[22,-0.5]],                      // zebra crossings, [a,l]
 "ground":[{"class":"grass","ring":[[0,-9],[60,-9],[60,-5],[0,-5]]}],   // beside the street: grass soil gravel paving asphalt sand rock field forest scrub cobble snow; later ones on top
 "houses":[                                    // every house you can see, near ones with care, far ones roughly; hidden ones may be left out
  {"id":"H1","eaves":7.4,"floors":2,"roof":"gable","rise":3.5,   // flat gable hip mansard; rise from eaves to ridge
   "wall":"brick_yellow","wall_color":"#a08c60","roof_cover":"tile","roof_color":"#6a4a40",
   "window":[1.3,1.5],"panes":[1,2],"sill":0.9,"bay":3.1,"storey":3.0,"ground_storey":3.9,   // window width and height; its sill over the floor; from window to window; floor to floor; the ground to the floor above it (a raised ground floor makes this one higher)
   "frame_color":"#f0f0ee","shutter_color":"#506050","trim_color":"#d0c8b8","use":"flats","row":false},   // house flats shop civic church shed garage tower; row: wall to wall with its neighbors; "porch":true if it has one
  {"id":"H4","gone":true},                     // on the map but not there
  {"id":"H7","box":[38,44,9,18],"eaves":3,"roof":"flat"},   // [a from, a to, l from, l to] if its place is wrong
  {"id":"new1","box":[60,72,-20,-9],"eaves":6}],   // there but not on the map. "blank":true for walls without windows
 "shops":[{"a":14,"l":8,"name":"BAKERY","category":"bakery"}],   // every shop with a sign and a shop window, and only those: the whole ground floor there becomes a shopfront; [] if there is none
 "trees":[{"a":24,"l":7,"h":13,"r":4.5,"kind":"pinus-sylvestris","color":"#2c3c30"}],   // r of the crown; kind from trees.txt, the nearest in shape; color of its leaves if you see it
 "hedges":[{"line":[[4,-7],[30,-7]],"h":1.4,"color":"#5a4a38"}],
 "bushes":[{"a":9,"l":-6,"h":1.2,"w":1.6,"kind":"sclero"}],      // sclero (evergreen) twigs briar hydrangea lavender geranium
 "fences":[{"line":[[4,6],[40,6]],"h":1.8,"style":"boards","color":"#706050"}],   // walls too: brick stone plaster block boards both slats rails railings mesh gate
 "lamps":[{"a":13,"l":-5.5,"kind":"crook"}],   // cobra (plain mast with an arm over the street) led blade slim saucer (plain modern ones) twin span (hung over the street) wall bracket (on a house) acorn globe column crook candelabrum (old ones with ornament); with its color
 "poles":[{"a":20,"l":5,"h":9,"r":0.15,"color":"#6b5a48"}], "wires":[{"line":[[20,5,8.6],[55,5,8.6]],"n":4}],   // line of [a,l,h]
 "signs":[{"a":18,"l":-5,"h":2.6,"shape":"round","w":0.7,"tall":0.7,"color":"#a0a4a8","faces":"me"}],   // rect round triangle diamond octagon; faces me, away or street
 "signals":[{"a":30,"l":4,"h":5.5,"arm":-4.5}],   // arm: how far it reaches over the street, if it has one
 "things":[{"kind":"bin","a":8,"l":5}],        // hydrant bench bin bollard post racks shelter stop mailbox cone cabinet cabinet_large basket bicycle
 "boxes":[{"a":12,"l":7,"w":1.5,"d":0.5,"h":1.1,"color":"#c03020"}]}   // anything else solid worth having, awnings, balconies and bright sign boards too: w along l, d along a, up over the ground
```

`wall`: brick_red brick_yellow brick_brown brick_white brick_painted brick_modern plaster lime siding boards stone sandstone rubble granite concrete metal zinc.
`roof_cover`: tile flat_tile s_tile slate shingle metal zinc felt gravel stone wood thatch.

Cars, people and the sky are not yours to write.

## What matters most

Whoever compares the drawing with the photo sees first: where the houses stand and how high they are, what they are made of, roofs, the width and edges of the street, large trees, hedges and walls beside it, poles and wires. Go in that order. Roof ridges run along a house's longer side. Trees are drawn as the season has them, bare in winter. Measure positions, don't guess them. List repeated things (lamps, poles, trees of a row) as far as you can see them.
