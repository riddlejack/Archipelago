# Why 63 phone photos did or didn't get an exact spot

Written 2026-12-28 for whoever takes the project over. No coordinates and no file names are in here, so it can go in a repository. The raw numbers, one row per photo, are in `photos-63.csv`; `cameras-63.csv` has 63 other photos whose cameras are known.

The photos are ordinary phone pictures by strangers, all with GPS in the file. "Start" below means the GPS. Without GPS the area has to be guessed first; the column "area guess" says how far off Gemini's first guess was.

## The map-only test on ordinary photos: 13 of 63 without GPS, where the old chain had 3

Of these 63 photos, 23 had a first guess that Gemini gave a chance of 80 percent or more. A fresh Gemini reader got each of those with the free map around that guess. It was not told the phone's GPS. The other 40 were not tried and count as no answer.

| | Result |
| --- | --- |
| Said "sure" | 13 of 23 |
| of these, within 25 m of the phone's GPS, the limit fixed beforehand | 12, typically 4 m away |
| the thirteenth, photo 83 | 26 m from the phone. By eye the answer is right and the phone is off |
| Maps of look-alike places in the same town | 10 of 10 refused |
| Photos whose exact place is known from a 3D model | 4 of 4 sure, 0.3 to 3.6 m off |

All three marks fixed beforehand are met. When the photo showed mapped houses and the first guess was within 300 m, 10 of 11 were placed. Photo 38 was the miss.

What the test can't say:

- **Meters, not centimeters.** For the 13 photos the only check is the phone's GPS, itself typically 5 m off. The meter-level claim rests on four photos here and seven in the first round.
- **How rare false answers are.** None of 10 look-alike maps fooled it, which rules out only a rate above about 26 percent. None of the 23 sure answers in the whole test looks wrong by eye, which rules out a rate above about 12 percent.
- **These 63 photos are used up.** The other 40 and the sealed 95 are still to come.
- **Cost:** typically 330,000 tokens and 18 minutes a photo, up to 820,000 and 48.

| Photo | Shows | First guess off by | Answer | From the phone's GPS | Why |
| --- | --- | --- | --- | --- | --- |
| 1 | Football match from the stands | 307 m | sure | 5.1 m | The stadium's name is on the map. The stand's walls and the pitch lines gave the camera, up in the stand. |
| 5 | Tram bus on a wide crossing in a city | 102 m | sure | 0.8 m | Long palace-like front, hotel and side streets all fall on mapped corners. |
| 6 | Straight suburban road with a route sign | 129 m | sure | 2.4 m | Sheds and houses along the road, 16 facts. The street photos had left the distance along the road open. |
| 26 | Station entrance and forecourt | 55 m | sure | 1.1 m | The station building's own corners and feet, close by. |
| 33 | Library with a mural, seen across a crossing | 298 m | sure | 2.8 m | The library's corners. The lens in the file couldn't be used, so it was solved too. |
| 40 | City square with a row of gabled houses | 36 m | sure | 1.6 m | The row of narrow houses, each with its own width on the map. |
| 44 | Tall white facade across a canal | 63 m | sure | 21.7 m | Four narrow old houses and the tower beside them across the canal. The phone's position is rounded to about 30 m here, so 22 m is no contradiction. The street photo answer lies 130 m away and was very likely wrong. |
| 49 | Fountain on a square, church front behind | 49 m | sure | 4.1 m | Church front and the houses behind it. |
| 64 | Modern library building across a lawn | 55 m | sure | 3.2 m | The library's edges and the buildings behind. Street photos had contradicted each other here. |
| 65 | Narrow house with a tiled front | 167 m | sure | 4.9 m | One narrow house, from its two edges, feet and ledges. Everything hangs on that one front. |
| 68 | Hotel tower from the street, looking up | 36 m | sure | 4.6 m | The tower's corners and edges, and a second tower beside it. Street photos had moved by 22 m here. |
| 83 | Long three-story school across a paved yard | 192 m | sure | 26.0 m | The school's name is on the map, and its long front fits at both ends. From the phone's own position the front would not fit at all, so by eye the phone is wrong and the answer right. |
| 98 | Theater front behind scaffolding | 21 m | sure | 8.7 m | The theater's corner and columns behind the scaffolding. |
| 8 | Stadium full of flares at night | 40 m | not sure | 45.3 m | Inside a stadium at night. It fitted the pitch, but the map has no stands, and it said it wasn't sure. 45 m from the phone, and nobody can say which is right. |
| 85 | Train at a platform | 289 m | not sure | 4.5 m | The train hides nearly everything. It worked out the platform and said it wasn't sure. |
| 21 | Tram stop with apartment blocks behind | 736 m | refused |  | The first guess was 736 m off, so the place wasn't on its map. Correctly refused. |
| 22 | Post office door inside a building | 67 m | refused |  | A door inside a building. No outside corner in view. |
| 30 | Mosaic with cartoon figures | 449 m | refused |  | A mosaic close up, at the very edge of its map. Only slivers of wall behind it. |
| 38 | Bus in front of a columned building | 115 m | refused |  | A long lens shows a bus and one clipped corner of one building. It tried ten spots and found no second corner to check with. The place was on its map, so this is a miss. |
| 42 | Station sign | 46 m | refused |  | A sign inside a station. Nothing the map has. |
| 53 | Street name sign against the sky | 950 m | refused |  | Only a street sign against the sky, and the first guess 950 m off. Correctly refused. |
| 60 | Incense burner in a temple | 27 m | refused |  | A flat stone wall close up, no corner or edge in view. |
| 78 | Grandstand and light tower across a lawn | 512 m | refused |  | The first guess was 512 m off, so the place wasn't on its map. Correctly refused, although the stadium itself was on it. |

It also placed 6 of the 10 photos where street photos matched but couldn't pin the camera down (6, 26, 44, 64, 68, 83; the other four weren't tried). That confirms the reason given below: the shapes on the map are better measuring sticks than the street photos' recorded spots.

## Why the street photo method stops

The rest of this page is about the older method, which looks for the place in street photos.

| What happened | Photos | What would fix it |
| --- | --- | --- |
| Exact spot found | 4 | |
| Right street photos found, but the camera can't be pinned down | 10 | Another source with trustworthy positions: the map's houses, or a 3D model |
| A street photo shows the place, but the matcher doesn't notice | 12 | A matcher or a reader that copes with small, blurred, repainted or half-hidden things |
| Something in the picture is on the map, but no street photo shows it | 14 | The map's houses, or a 3D model |
| Nothing in the picture is recorded anywhere | 23 | Nothing we know of. The phone's own GPS is the best there is |

So "95 percent fail" hid three different things. About a third of these photos show a grave, a calf, a sign or trees, and no method can place those to the meter from public data. About a third are of places we have street photos of, and there our method is at fault. The rest show houses that are on the free map, which the street photo method never looks at.

The groups are my own reading of each picture beside its nearest street photos and map. Six of the 23 and five of the 12 are judgment calls; the tables say "perhaps". Photo 1 shows the limit of such a reading: I had filed it under nothing to line up, and the map reader placed it from the stadium's stand and pitch.

## If we get within 8 meters, why not move the camera until it lines up?

Moving the camera until everything lines up is the right idea, and it is what the camera step does. It needs one thing: objects in view whose position in the world is known better than the answer we want. With street photos that is where it breaks, in three ways.

1. **The measuring sticks are themselves off by meters.** A street photo says "I was taken here", and that is typically 2.8 m wrong and up to 6 m (25 checked against Strasbourg's 3D model). Everything seen in it inherits the error. Lining up perfectly with something recorded 5 m off gives a perfect picture 5 m off.
2. **They were nearly all taken from the same line.** A car drives past once. Things seen from one line can be placed sideways, but hardly in depth. Of the 10 photos that matched without a camera, most rest on one or two drives.
3. **What lines up is far away.** In photo 9 it is a mountain village. The two matchers put the camera 54 m apart, and both answers fit the picture. Being 8 m off and being exact look the same.

You don't need an open photo from the same angle. You need the shape of what is in view, from any source. That was tested by swapping the source and keeping the photo:

| What the camera was lined up with | Test | Result |
| --- | --- | --- |
| Street photos at their recorded spots | 63 street photos with known cameras | 23 sure, typically 2.2 m off, worst 19 m |
| The same after moving whole drives onto the map's outlines | 42 of these places | No gain: a drive could be moved at only 5 of them |
| Aerial pictures from above | 44 phone photos | Typically 8.5 m, no better than guessing within the search area |
| The city's 3D model, near start | 20 phone photos with surveyed spots | 17 within 0.9 m, 15 sure, none wrong |
| The city's 3D model, no GPS, 700 x 550 m searched | 20 others, same phone | 13 sure, all within 0.7 m; none of 44 checks at wrong places was sure |
| Only the house outlines of the free map, moved into place by an agent | 7 easy street views in Strasbourg | All 7 found, typically 0.8 m, worst 3.2 m |
| The same on ordinary phone photos, from Gemini's own guess | 23 of the 63 below | 13 sure, 12 within 25 m of the phone's GPS (typically 4 m) and one right by eye |

So the last meters are not a limit of the picture or of the solver. With good shapes the same photos, or easier ones, land within a meter. What was missing is the shapes, and for houses the free map has them almost everywhere. It has corners and outlines, no fronts, so an agent has to work out which corner in the picture is which corner on the map. That costs 200,000 to 630,000 tokens a photo today.


## Photo by photo

Points: how strongly the best street photo matched; 85 counts as recognized. Street photos: how many within 100 m. No area guess means Gemini named no place.

### Exact spot found (4)

| Photo | Shows | Area guess | Street photos | Points | Why it worked |
| --- | --- | --- | --- | --- | --- |
| 5 | Tram bus on a wide crossing in a city | 100 m | 393 | 114 | Solved to a few meters. Both matchers agree within 2.4 m, but leaving out the strongest drive moves the answer 7.6 m. |
| 40 | City square with a row of gabled houses | 40 m | 1775 | 685 | Solved. Hundreds of matching points, many drives. Corrected drives bring the two matchers from 4.9 to 1.2 m apart in the closer run. |
| 49 | Fountain on a square, church front behind | 50 m | 748 | 372 | Solved. Both matchers agree within 0.3 m, though one drive carries the answer. |
| 71 | Mural on the walls of a low building | 503 km | 554 | 232 | Solved from the phone's GPS. Without GPS the area guess was 500 km off, so it fails there. |

### Right street photos, but no sure camera (10)

| Photo | Shows | Area guess | Street photos | Points | Why it stops |
| --- | --- | --- | --- | --- | --- |
| 6 | Straight suburban road with a route sign | 130 m | 22 | 179 | One drive only, and everything that matches is far down a flat road. Sliding the camera along the road hardly changes the picture, so the two matchers put it 3.5 to 14 m apart. |
| 9 | Village and wooded mountains from a path | 54 km | 125 | 402 | What matches is about a kilometer away. The two matchers end 13 to 54 m apart, and both answers fit the picture. |
| 18 | Shrine grounds with trees and banners | 320 km | 222 | 172 | Only two usable street photos. The matchers end 27 m apart. |
| 26 | Station entrance and forecourt | 60 m | 1120 | 151 | The entrance was photographed only from the passing road, from one side. Matchers 7.7 m apart, and random halves of the street photos disagree by 10 m. |
| 44 | Tall white facade across a canal | 60 m | 158 | 415 | One flat facade, far off, from one drive. The matchers agree within 2 m, but nothing independent confirms it. The GPS in the file is rounded and lies 117 m away, so it can't confirm it either. |
| 63 | Corner apartment house, looking up | 9.6 km | 101 | 424 | Two street photos, one of them a cut-out. The file names a lens, but the picture's shape shows it was cropped, so that lens can't be used. |
| 64 | Modern library building across a lawn | 60 m | 275 | 228 | The answer moves 21 m when one drive is left out, so the drives contradict each other. Wrongly recorded drives are the likely cause. |
| 68 | Hotel tower from the street, looking up | 40 m | 1584 | 127 | The answer moves 22 m when one drive is left out, so the drives contradict each other. Looking up at a tower also fixes the distance poorly. |
| 83 | Long three-story school across a paved yard | 190 m | 22 | 156 | A single street photo shows it, and only the far end of the building. One photo gives no camera. |
| 100 | Row of houses in snow, stitched panorama | 166 km | 28 | 165 | Recognized, but a stitched panorama doesn't follow any single lens, and the camera step assumes one. |

A wrongly recorded street photo can't be proven from one place alone. It is the likely cause in 64 and 68, where the drives contradict each other.

### A street photo shows it, the matcher doesn't notice (12)

| Photo | Shows | Area guess | Street photos | Points | Why it stops |
| --- | --- | --- | --- | --- | --- |
| 11 | Railway crossing with signs | 80 m | 613 | 57 | 57 points, 85 needed. The signs are standard ones: the same signs at a crossing 1.1 km away matched better (97), so the bar can't simply be lowered. |
| 33 | Library with a mural, seen across a crossing | 300 m | 3 | 25 | Three street photos within 100 m, and the building is small in all of them. |
| 38 | Bus in front of a columned building | 120 m | 21 | 25 | The bus hides most of the building. |
| 52 | Farmhouse behind a field, seen from the road |  | 124 | 21 | The house is small and far away, most of the picture is field and sky. |
| 65 | Narrow house with a tiled front | 170 m | 20 | 41 | The street photos of it are blurred. |
| 67 | Clubhouse with advertising boards on a gravel lot | 2.8 km | 37 | 70 | 62 points, and 70 with closer matching, where 85 are needed. Few and distant street photos. |
| 75 | Painted cabin on a tram line | 11 km | 704 | 97 | The cabin was repainted since the street photos. Recognized later with closer matching (97 points), but from too few photos for a camera. |
| 78 | Grandstand and light tower across a lawn | 510 m | 10 | 44 | Only the light tower is shared with the street photos. |
| 85 | Train at a platform | 290 m | 83 | 62 | The train hides everything but lamp posts. |
| 91 | City street with parked cars and arcades | 40 m | 72 | 78 | Repeated facades. Only distant towers matched, and the same towers also matched from a wrong start. |
| 95 | Railway crossing with a train passing | 38 km | 9 | 50 | 50 points. A few thin objects in an open field. |
| 102 | Crime watch sign filling the picture |  | 132 | 56 | The sign fills the picture and the street behind it is out of focus. 56 points, 85 needed. |

Photos 33, 65, 78, 85 and 91 are "perhaps": a person might match them, I couldn't be certain.

### On the map, but in no street photo (14)

| Photo | Shows | Area guess | Street photos | What has it | Why it stops |
| --- | --- | --- | --- | --- | --- |
| 4 | Stone house beside a churchyard | 8.8 km | 74 | map houses | 74 street photos nearby, none shows this side. The photo was taken from inside the churchyard. |
| 7 | Manor house through a ruined arch |  | 0 | map houses | No street photo within 100 m. |
| 12 | Ramp up to a school |  | 0 | map houses | No street photo within 100 m. |
| 14 | Yellow village building, fisheye picture | 1.4 km | 0 | map houses | No street photo within 100 m. |
| 21 | Tram stop with apartment blocks behind | 740 m | 0 | map houses | No street photo within 100 m. |
| 37 | Historic house with a columned porch | 1.9 km | 0 | map houses | No street photo within 100 m. |
| 43 | Brick student residence across a lawn | 70 m | 1 | map houses | One street photo within 100 m, and trees hide the building from the road. |
| 46 | Red barn across a lawn |  | 0 | map houses | No street photo within 100 m. |
| 53 | Street name sign against the sky | 950 m | 175 | map (street name) | A close-up. The name gives the street, the crossing would have to be guessed, and nothing in view gives the meters. |
| 56 | Half-timbered house from its garden path | 89 km | 2 | map houses | Two street photos nearby, and the house can't be seen from the road. |
| 89 | Shopping mall entrance at night | 1085 km | 0 | map houses | No street photo within 100 m. The area guess was 1,000 km off. |
| 96 | Running track and sports field from a train | 1.5 km | 214 | map (field outline) | No street photo from the raised railway. The track's outline is on the map. |
| 98 | Theater front behind scaffolding | 20 m | 109 | map houses, 3D model | No street photo shows the front from there. The city's 3D model has it, and matching against it gave no answer: scaffolding covers it. |
| 104 | Stone bridge from the water | 2.0 km | 13 | map (bridge) | Street photos were taken on the bridge, not of it. |

### Nothing to line up (23)

| Photo | Shows | Area guess | Street photos | What has it | Why it stops |
| --- | --- | --- | --- | --- | --- |
| 1 | Football match from the stands | 310 m | 123 | map (stadium) | Street photos stand outside the stadium. The street photo method has nothing, but the stand and the pitch lines are enough for a reader with the map (see above). |
| 3 | Forest floor and trees |  | 0 | none | Trees only. |
| 8 | Stadium full of flares at night | 40 m | 257 | none | Street photos stand outside the stadium. |
| 15 | Parked car in front of bushes | 390 m | 72 | none | A car and bushes. Nothing that stays. |
| 20 | Parcel locker beside a brick wall | 2.1 km | 1467 | none | A standard locker close up. |
| 22 | Post office door inside a building | 70 m | 1378 | none | A door close up, indoors. |
| 28 | Boat on a beach | 19 km | 0 | none | Sand, sea and a boat. |
| 30 | Mosaic with cartoon figures | 450 m | 19 | none | A close-up that no street photo shows. |
| 34 | City at night under red flares, from a height | 1.6 km | 0 | perhaps aerial | Only distant lights. |
| 36 | A single grave | 140 m | 0 | none | A grave close up, under trees. |
| 42 | Station sign | 50 m | 400 | none | A sign close up. |
| 47 | Wooded valley from a rock |  | 0 | perhaps terrain | Trees and a far ridge. |
| 48 | Gravestones | 200 m | 83 | none | Between the graves, no street photo. |
| 57 | Signpost at a forest path | 2.0 km | 0 | none | A signpost and bushes. |
| 58 | Sign on a mountain pass | 820 m | 0 | perhaps aerial | A sign and a road edge. |
| 59 | Flat gravestone in a lawn | 440 m | 0 | none | Grass and one stone. |
| 60 | Incense burner in a temple | 30 m | 481 | none | A close-up inside the temple. |
| 72 | Calf on dry leaves |  | 0 | none | An animal. |
| 79 | Round shelter on a lookout | 130 m | 0 | perhaps aerial | The shelter could be seen from above. No street photo. |
| 80 | Wooded mountain against the sun |  | 0 | perhaps terrain | A tree line. |
| 81 | River bank at sunset | 19 km | 0 | perhaps aerial | Grass, water, sun. |
| 84 | Village road between palms |  | 0 | perhaps aerial | A road and trees, one house. |
| 101 | Palms over the sea | 290 m | 0 | none | Trees and sea. |

Mapped houses stand within 80 m of 16 of these 23, but they are not in the picture.

## What this means for the product

- **With GPS**, every photo can open at the phone's spot, typically 5 m off, with the visitor told so. Street photos improve 4 of 63 beyond that. The map reader hasn't been tried from a GPS start on these.
- **Without GPS**, Gemini puts the first guess within 1.5 km for 35 of 63, and one of up to five guesses for 43. An exact spot follows for 3 with street photos, and for 13 with the free map read by an agent.
- **The honest ceiling** with public data is about 40 of 63, if every photo that shows something recorded could be used. That is a count of what is in view. 13 is the most reached so far, with 40 photos untried.
