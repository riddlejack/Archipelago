# What is different between a real place and a computer drawing of it

You get pictures. In each, the LEFT half is a real photo. The RIGHT half is a computer drawing that is meant to show the same place from the same spot, in the same direction, at the same date, hour and weather. The drawing was made by a program that had maps, heights and local statistics, and had never seen the photo. Some pictures are control pictures; treat every one the same.

Open every picture yourself and look at both halves closely, one by one. Judge each picture alone.

**Ignore:** the exact position of the camera (it can be off by up to 10 m, a little higher or lower, or turned a few degrees), blur, glare, a car's dashboard, windscreen or black edges in the photo, people's faces, which cars and people happen to pass, clouds, exposure and white balance of the photo.
**Don't ignore:** what kinds of things stand there, how many, how they are built, what they are made of, what is missing, what is there that should not be, and whether anything in the drawing looks broken or unreal.

For each picture write one line of JSON to your output file:

{"p":"p01",
 "likeness": 0-10,          // 0 another world, 3 the right sort of region at most, 6 somebody who knows this spot would recognize it, 8 close, 10 could be a photo of it
 "believable": 0-10,        // of the drawing alone: could it be a real place in that country? 10 = yes
 "faults": [                // every difference that matters, the most harmful FIRST, at most 8, none if there is none
   {"cause":"CODE","photo":"what is there","drawing":"what is drawn","kind":"wrong|missing|extra|broken","hurt":1-3}   // 3 = this alone makes it another place, 2 = plain to see, 1 = small
 ],
 "style": {"type":"..","floors":"..","roof":"..","material":"..","color":"..","windows":"..","shopfront":"..","awning":"..","sign":".."},
        // for the buildings one sees best. Every value is exactly one of these four words: "right" (the drawing has what the photo has, also if both have none), "wrong", "unclear" (cannot be told from the photo), "none" (no building in the photo)
 "one_fix":"CODE"           // the one cause whose repair would bring the drawing closest to the photo; "NONE" if they already match
}

CODES, use the one that fits best:
- LAYOUT: buildings stand in the wrong place, are missing, are there though the photo has none, or are the wrong size or height
- TYPE: the wrong sort of building (villa for flats, shop row for a warehouse, the wrong period or region's style)
- ROOF: wrong roof shape or covering
- MATERIAL: wall is of the wrong stuff (brick, plaster, wood, stone, concrete, glass)
- COLOR: right stuff, wrong color of walls
- WINDOWS: windows, balconies, doors, trim or ornament of the wrong kind or rhythm
- SHOPS: shopfronts, awnings, signs, lettering
- WEAR: too clean, too new or too even, or stains, graffiti, clutter and patina missing
- FURNITURE: lamps, poles, wires, traffic signs, lights, bins, benches, stops, bollards
- FENCES: walls, fences, hedges, gates, railings, noise walls at the edge of plots and roads
- ROAD: width, surface, lanes, painted lines, kerbs, crossings, sidewalks, rails
- PARKING: parked cars or bays, lots
- LIFE: people and moving traffic, far too many, too few or of the wrong sort
- GROUND: grass, soil, sand, rock, snow, verge, the ground that is not road
- TREES: trees and bushes, their kind, size, number, place or season
- LANDFORM: hills, cliffs, slopes, water, the shape of the land
- DISTANCE: what is seen far away: skyline, mountains, far buildings
- LIGHT: sun, shade, wetness or haze plainly wrong for the hour
- BROKEN: something floats, is cut, has holes, or looks like a mistake
- OTHER: say what

A cause may appear only once per picture: put everything of one cause into one entry, with the worst "hurt". A different season, wet against dry, or snow counts as a fault under TREES, GROUND or LIGHT. LIFE counts only for a clear difference in amount or sort. For LAYOUT say plainly in "drawing" whether buildings are missing, extra, in the wrong place, or too tall, low, long or short.

Be strict and exact, and use the whole scale. If the two halves match, say so: an empty list is a good answer when it is true. Do not open any other folder, and do not try to find out how the pictures were made.
