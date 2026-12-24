# What the lit boards show

Pictures for the boards of Times Square, Shibuya, Piccadilly and the like (`viewer/src/screens-art.ts` sets the words over them, `viewer/src/screens.ts`
hangs them). They load only in a world that has such boards.

All of them are our own or made from Poly Haven's panoramas and models, which are CC0; so are these: use them for anything. Every
name on them (Solenne, Yuza, Halden, Murmur ...) is made up. Please keep it so: no real maker's name, badge or product, no real person.

| picture | what it is | made from |
| --- | --- | --- |
| `fire` | sunset over the sea | panorama `the_sky_is_on_fire` |
| `bund` | a city's towers over a river by night | panorama `shanghai_bund` |
| `beach` | sunrise on a beach | panorama `umhlanga_sunrise` |
| `piazza` | an Italian square at night after rain | panorama `vignaioli_night` |
| `stage` | a theatre's curtain | panorama `theater_01` |
| `ring` | a circus before the show | panorama `circus_arena` |
| `pines` | pines in mist | panorama `misty_pines` |
| `falls` | a waterfall and its pool | panorama `blue_grotto` |
| `hills` | green mountains at dawn | panorama `champagne_castle_1` |
| `football` | a ball kicked in a stadium | model `football`, grass and earth ours, before panorama `stadium_01` |
| `nightdrive` | a car on a wet road | ours: `viewer/public/vehicles/executive.bin` |
| `veiled` | a car under a cloth | model `covered_car` |
| `lounge` | a chair in the evening sun | models `mid_century_lounge_chair`, `potted_plant_04`, `side_table_01` |
| `boombox` | a radio on a plinth | model `boombox` |
| `pocketwatch` | a watch before green cloth | model `pocket_watch`, lit by `studio_small_09` |
| `shades` | sunglasses at sundown | model `round_spectacles`, lit by `the_sky_is_on_fire` |
| `cake` | strawberries on chocolate | model `strawberry_chocolate_cake`, stand ours |
| `coffee` | breakfast by a window | model `croissant`, cup, plates and cloth ours |
| `citrus` | lemons and limes in the air | models `lemon`, `food_lime_01`, water ours |
| `tower` | fruit on fruit | models `food_pomegranate_01`, `food_apple_01`, `food_kiwi_01`, `lemon`, `food_lime_01`, `food_lychee_01` |
| `iced` | a glass of iced tea | ours, with model `lemon` |
| `jewel` | a ring with a diamond | ours, lit by `studio_small_09` |
| `perfume`, `soda`, `lipstick`, `macarons`, `headphones`, `phone` | what they say | ours |
| `caramel`, `ribbon`, `pour` | caramel, and thick shining colour | ours |
| `wristwatch`, `sneaker`, `burger`, `icecream`, `handbag`, `serum`, `sparkling`, `vinyl`, `curtain`, `piano`, `dunes` | what they say; the shoe lands in a puddle | ours |
| `train` | a red train under a snowy peak | train, forest and tracks ours, under panorama `kloofendal_48d_partly_cloudy_puresky`; the peak is the Matterhorn as measured, from Mapzen's Terrain Tiles (AWS Open Data) |
| `poolside` | a hotel's pool at dusk | ours, under panorama `qwantani_dusk_2_puresky` |
| `windowseat` | a wing at sunset through a plane's windows | ours, before panorama `belfast_sunset_puresky` |
| `balloons` | hot-air balloons at dawn | ours, before panorama `kiara_1_dawn` |
| `quietmoon` | a house on a hill before the moon | ours |
| `roses` | a round bunch of roses | ours, with the flowers of `library/make/goods` |
| `chess` | a king and his pieces | model `chess_set` |

`faces/` holds what a wall of faces shows (a part `screen` in a place file, such as Crown Fountain's in Chicago): portraits of nobody, taken of our
own modelled people (`viewer/public/people`, from MakeHuman's CC0 base mesh) by `viewer/tools/faces.mjs`.

`say/` holds the lettering as outlines, a file for each language, so that it looks the same whatever fonts a visitor has. It was set in
Jost, Archivo, Bodoni Moda, Anton, Zen Kaku Gothic, Zen Old Mincho, Noto Sans, Noto Serif and Kanit (SIL Open Font License, from
github.com/google/fonts); the fonts themselves are not here.

## Making them again

```
cd tools/screens
pip install bpy numpy pillow fonttools skia-pathops opencv-python-headless scikit-image
python scenes.py /tmp/shots               # path traced in Blender, some minutes each; QUICK=.4 for a rough look; a name for one of them
python places.py /tmp/shots               # cut out of the panoramas
python pack.py /tmp/shots ../../viewer/public/screens
python letters.py ../../viewer/public/screens/say
```

`scenes.py` also draws what is in `adverts.py`. A new picture is a function in either, or a line in `places.py`, and a line in `PLAY` in `viewer/src/screens-art.ts`. The whole set should stay under 3 MB.
