# What only some photos need

Read [SKILL.md](SKILL.md) first. All of these are lines in `WORLD/touches/anything.json`; run the same `make` again and they are laid over the new build.

    [{"plant": "Platanus × hispanica", "at": "41.1433,-8.6128", "height": 16},
     {"plant": "musk thistle", "top": [0.51, 0.69], "away": 1.8},
     {"house": "41.14313,-8.61260", "floor": 3.6, "wall": "#c9d2cf", "hoods": "frame"},
     {"gathering": "the cup final on the big screen", "at": "41.1486,-8.6109", "toward": "41.1490,-8.6107", "from": "19:30", "to": "22:15", "people": 8000, "why": "the city's paper of that day"}]

## Crowds and events

People are guessed from the season, the weekday, the weather and the hour. What nobody can guess is what else went on: search the web for the place and the date (a match, a Mass, a concert, a market, a protest) and write it down as a `gathering`; the square fills up for those hours, and the steps up to what all look at stay free. `"seated": 0.3` gives three in ten a chair, `"front": "smart"` puts guests dressed that way at the head of the steps. A few great ones, such as the Pope's Wednesday audience, are known already (photocopy/gatherings.py).

## Flowers, logs and fences close to the lens

A flower or bush right in front of the lens is told by the photo, not by the map: `top` is where its highest point is, across and down `WORLD/photo-ID.webp` from 0 to 1, and `away` how many metres off it stands. What stands further off is told by its `foot`, where it meets the ground in the photo, and its `height`: `{"plant": "log jam", "foot": [0.26, 0.54], "height": 1.8}`. `log jam` and `driftwood` are what a river leaves on its bars.

Rails and posts in the photo become real round wood where the program finds them. An old fence half lost in the grass it may not find: point at each log and it stands, with the photo's own grain. Ends are across and down `WORLD/photo-ID.webp`, from 0 to 1; `foot` is where the fence meets the ground:

    [{"logs": [[[0.31, 0.62], [0.18, 0.63]], [[0.10, 0.63], [0.09, 0.67], 0.15]], "photo": "ID", "foot": [[0.31, 0.70], [0.06, 0.76]], "wide": 0.12}]

## A crowd every day

A street or square that is crowded on every ordinary day is a `footfall`: `{"footfall": 6000, "at": "41.1483,-8.6063", "to": "41.1508,-8.6046", "within": 25, "standing": 0.05, "clock": "shops", "why": "the city's counter there"}`, people past a line across one pavement in the busiest hour (`to` is the other end of a street, `standing` people to a square metre, `clock` one of bright, station, shops, sights, nights, market). Cities and trade bodies publish such counts. Some 150 of the world's busiest places are known already (photocopy/crush.py).

## Houses you can see and the tool cannot

The map knows where a house stands; often only your eyes know that it has a white cornice and every other window bricked up. Say so:

```
python -m photocopy houses WORLD --sheet fronts.jpg     # each front in the photo laid flat, with a line every metre and the key of its house
python -m photocopy houses WORLD what-i-see.json        # stands them again as you say; about a minute and a half
```

The file is a list, one entry a house: `{"house": "1d38e925", "height": 17.4, "floor": 3.55, "bay": 2.05, "window": [0.95, 2.1, 0.9], "wall": "#c79c60",
"laid": "brick-buff-face", "cornice": [0.8, 2.05], "top": "#241d18", "blind": 2}`. Leave out what you cannot tell. The command prints every word it
knows; `docs/photocopy/examples/ludlow-1995-houses.json` is a whole street. Give colours as they are in plain daylight, not as an old print has them.

## People in the photo

People in the photo are found, kept out of the matching, and cut out so they go on standing in the place. All of it happens on this machine. `--people-at 3` sets how many metres off they stand, `--people mask.png` takes a better mask, `--no-people` leaves them out.

Once the camera is locked the photo is also unfolded: each thing in it stands up at its own distance when one steps away from the spot, and guessed trees the photo sees past are taken out. The builder says how much of the ground it could measure by. `--flat` turns this off, for a photo that comes out bent (glass, mirrors, a picture of a picture).

`nearby` asks Wikimedia Commons for openly licensed photos taken within a few hundred metres, keeps only those that line up, and credits each. It sends the place's rough position to Wikimedia, so ask first if the place is somebody's home. People in those photos are strangers and are not cut out.
