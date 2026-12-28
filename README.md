# Photocopy: turn a photo into the real place in 3D

Give it a photo and roughly where it was taken, which most phones write into the file. It works out which way the camera faced, builds that place from laser surveys, satellite pictures and open maps, and lines the two up. Where the view has a skyline, a shore or a river to go by, the photo and the world become one picture. Then you can walk out of the frame. [What it can't do yet](#what-it-cant-do-yet) is written down as well.

![One view of the Tetons and the Snake River, split down the middle by a white line. Left, Ansel Adams' photograph of 1942. Right, the 3D model of the same place, in color. The ridges, the terrace and the river run on across the line.](docs/photocopy/pictures/adams-1942.jpg)

*One view, split down the middle. Left: Ansel Adams' photograph, 1942 (public domain). Right: our 3D model of the place, carrying on from it.*

![The photograph; a white line crosses it and leaves the 3D model in the same frame; then the camera leaves the spot, flies out over the river and comes down beside the gravel bar.](docs/photocopy/pictures/adams-1942-flight.webp)

*The same place as he saw it, as we built it, and from where he never stood.*

From the photo and a rough guess at the place, `make` found his spot, his lens and his tilt by itself. It laid the river back where it ran in 1942, cut the woods back to their height then, and set some 23,000 trees and 12,000 bushes where his photo shows them and none stand today. The shapes are measured or read from the photo; the colors are our own, for his are black and white.

No photo? A latitude and longitude is enough for your block or your town. These two began as nothing else:

![The Grand Canyon from the South Rim on a June evening: red and buff walls in their layers, buttes lit from the left, blue shade in the side canyons.](docs/photocopy/pictures/grand-canyon.jpg)

*The Grand Canyon from Mather Point, 17 June, six in the evening. The shape is the survey's, the light is that hour's.*

![Reine in the Lofoten islands: a grey peak streaked with green over a still fjord, red and yellow wooden houses round the harbour, summer clouds.](docs/photocopy/pictures/reine.jpg)

*Reine, Lofoten, 12 June 2025, five in the afternoon, with the clouds the weather record has for that hour.*

A folder of photos becomes a globe, with every picture hanging over the spot it was taken.

## Try it

There are two ways in. **The site** draws a quick copy of anywhere on Earth in your browser, and finds photos of famous sights by itself:

    git clone --depth 1 https://github.com/riddlejack/archipelago photocopy
    cd photocopy/site
    npm start

It needs [Node](https://nodejs.org) 20.19 or later. The first time it downloads some 580 MB of data, builds the page and says at which address it is; after that it starts in seconds. If a piece of the data is missing, it says which, and what doesn't work without it. [More about the site](site/README.md).

**The builder** makes one place as well as it can, from the finest surveys there are:

    cd photocopy
    pip install -e .
    python -m photocopy make holiday.jpg
    python -m photocopy view worlds/holiday

A photo that doesn't carry its place needs `--at LAT,LON`. No photo at hand? The one above comes along:

    python -m photocopy make docs/photocopy/examples/adams-1942.jpg --at 43.754,-110.624 --accuracy 60 --bearing 264 --old --when 1942-06-05T17:30

Python 3.11 or later and about 6 GB of free memory. No accounts, no keys, no graphics card to build with. A world takes minutes, and longer on a slow computer or for an old photo: the one above took 13 on a small cloud machine. The download is some 430 MB: scanned stone, bark, earth and plants that every world draws on, and the six islands.

**With an agent:** point Claude Code, Codex or any coding agent at this repository, hand it a photo and say "make this place". [The skill](skills/photocopy/SKILL.md) tells it how to find out where a photo was taken when the file does not say, how to check the match with its own eyes, and what to do when a photo is hard.

| | |
| --- | --- |
| `make PHOTO` | a world from a photo |
| `make --at 48.8584,2.2945` | a world from a place alone |
| `album FOLDER` | many photos, sorted into places, on one globe |
| `add WORLD PHOTO` | another photo in a world you have |
| `nearby WORLD` | what other people have photographed there: openly licensed pictures from Wikimedia Commons, each lined up and credited |
| `still WORLD --view "photo right=5"` | a fine picture from any spot, saved to a file with no window open |
| `plate WORLD PHOTO` | the photo over a named drawing of the view, to pin a hard one by two landmarks |
| `place start LAT,LON` | [a place made better](#make-a-place-better-for-everybody), for yourself or for everybody |
| `view WORLD` | open one world, or a folder of them |
| `export WORLD` | the place as one HTML file, a website, a Blender scene, a rendered film, a game project, GLB or USD: [see below](#take-it-with-you) |

## What you can do in there

- **Slide between the photo and the place.** Drag the light across. They share every ridge and roofline.
- **Walk out of the frame**, or rise above it, with the photo left hanging where it was taken.
- **Step into the photo.** Walk away from the spot and what you photographed stands up where it stood: the gate, the tower, the tree, each at its own distance. Trees the builder only guessed at make way for the real ones. Snow lies in the gullies where it lay that day.
- **Start from a place alone.** With no photo, it looks out from a hundred spots nearby, keeps the five with the best view, names what they face and opens at the first. Ask for the Eiffel Tower and you stand where the whole of it comes into view; give the spot of your own house and you stand on its street, looking at it; where people have made a place better, you arrive at the view and the hour they chose.
- **See its real colours.** Most photos worth keeping have been edited. On their own spot they look as you left them; draw the photo off, step away or press C, and the edit comes off with it.
- **Leave the people in.** Whoever was in the picture goes on standing there, cut out, in the real place.
- **Walk, ride, fly.** One switch, and the same hands for all three: drag to look around, scroll to go on or back, pinch to go nearer or away. A mouse, a trackpad or a finger will do. Everything else is in one panel behind More. On a phone there is a stick for your thumb, and a game controller works too. The keys, for those who like them, are at the end of this list.
- **Ride through it.** Choose Ride and you are on a bicycle, or on the scooter most people there ride, with the real hills under you and the traffic of that country round you. It follows the streets by itself. Scroll to go faster or to stop, steer to turn off, and it falls in with the next street. A phone on the bars shows the streets around you, the name of the one you are on and your speed. Pinch to see yourself from behind.
- **Ride on.** Come near the edge of one place while its neighbour is in the atlas, and you go over into the next without a stop.
- **Hear it.** The cars that are there, that country's sirens, that region's birds at that hour, leaves, rain, sea, bells. None of it is a recording.
- **Move the sun.** The light is the true light for that hour, day and spot. So are the moon and the dark.
- **Let the day pass.** A whole day goes by in twenty-four minutes.
- **Trams and cable cars.** Where the map has tracks in the street, rails lie in the road and cars run on them: San Francisco's cable cars with people on the running boards, Lisbon's little yellow ones, long low trams elsewhere. They wait at their real stops and at red lights. Hop on a cable car if you like.
- **Boats on the bay.** Off a town by the sea or a great lake, sailing boats cross the wind there and back, motor boats and a ferry go their rounds, and a container ship passes far out. The water is measured; who is out on it is made up.
- **Find stories.** Something true that happened on a corner is told when you come by, on foot or on wheels, and gold dots on the phone show where more are waiting. You and your agents write them, one line each, with where it was read.
- **Run errands.** Somebody a few streets away is waiting for flowers, soup or a forgotten key. The way there shows on your phone, along the real streets, and they wave from the kerb when you come. It works in every town.
- **Film your ride.** A clip of it, or of the place, is saved with its sound, ready to share.
- **See the real weather of any day.** Pick a date back to 1940, or now: the sky, the haze, the wind and the rain of that very hour, out of the public record. If it snowed in the days before, it lies on roofs, cars and branches, the ploughs have been along the streets, and everybody is dressed for it. The hours of that day pass as they did. `&when=2020-12-17T09:30` in the address does the same, by the place's own clock, and so does `&when=now`.
- **Let it rain.** The streets darken, puddles gather where the ground is low, and every lamp and lit window stands in them upside down.
- **Hold the shutter open.** Fifteen seconds of the place go into one picture: water turns smooth and cars draw lines of light. A photo that was itself a long exposure is met with one just as long.
- **Keys, for those who like them.** W A S D go and Shift hurries; Space rises and Q sinks; F walks or flies, R rides; two clicks take you to a spot. In the saddle V shows you from behind, G gives you the handlebars for good, B rings the bell. M sound, K rain, T the passing day, O the panel, N names, E an errand, J a clip, L a long exposure, H hides everything, and the numbers are the views.
- **Go back.** An old photo of a street takes down the towers built since, and one of a valley cuts its woods back to the height they had and plants again the ones that have gone. Black and white works too: the photo stays grey, the place has its colours.
- **Read the names** of the peaks and towers in view.
- **See what is real.** Every world carries a receipt: what was surveyed, what was mapped, what was worked out from its surroundings and what was made up.
- **Take it away** as a side-by-side still, a short film, a link to one exact view, or a single file.

## How it lines a photo up

A phone's compass can be 45 degrees out inside a car. So the compass is only a hint. Photocopy marches rays out from the spot over the surveyed ground, 120 km in every direction, to get the skyline that must be there. It slides that skyline over the photo's edges at every quarter of a degree, every tilt and roll, and takes the one that fits and falls apart on either side. Then the whole outline of the place, ridges, tree tops, roofs, shores and roads, is drawn onto the photo's own edges until position, direction and lens settle. On clear mountain views it ends within a pixel at 1600 across. Every result comes with a picture of the lines over the photo, so you can judge for yourself.

It also reads what each part of the photo shows, water, sand, rock, trees, houses, road, with a small network that runs on your machine, and turns the map under it until the kinds agree. On a river bank or a clifftop that finds the very spot, by how much of the water shows. Given Ansel Adams' 1942 picture of the Snake River and a guess, it walked 45 metres down the slope to where his river lies in the right place.

A street has no skyline worth the name. There it goes by the corners and roof lines of the houses, from every spot nearby and from the windows and roofs above it. It found by itself that a 1995 picture of Ludlow Street in New York was shot from fifteen metres up.

It doesn't find every street, though: see [what it can't do yet](#what-it-cant-do-yet).

A wood, a wall, a hill in cloud: some photos give it too little. Those need two landmarks pinned, which is what `plate` is for. Indoor photos cannot be matched to anything.

## What it can't do yet

- **Find just any photo.** Without a place in the file, only the site can find one by itself, and only at the 454 famous sights it knows. We gave it 285 street photos it had never seen, cut into 523 pictures. Of the 349 cut from photos taken near one of its sights, though many didn't show it, it was sure of 45: 43 within 25 m of where the photo's own GPS put it, the other two 38 and 55 m off. Of ten more it said "maybe", and nine of those were within 30 m. It claimed none of the 174 from elsewhere. For any other photo you say where it was, or ask your own AI. Our best test so far, an agent with nothing but the photo and the open map, placed 13 of 63 strangers' phone photos; it isn't in the site. [Photo by photo](research/evidence/README.md).
- **Line up most streets by itself.** Started 25 to 40 m from the true spot, the site found one of ten ordinary street photos. You can drag the drawing until its lines lie on your photo.
- **Draw great buildings well at once.** The site's quick copy knows a cathedral's outline, height and colors, and guesses the rest. Ordinary towns have their real streets and the outlines of their houses. What kind of house stands there, how old, what color and often how high is a guess, and usually a wrong one: set beside real photos of 70 random places, blind judges gave the drafts about 3 of 10 for likeness.
- **Read a place off your photo by itself.** A draft can be drawn from [a list of facts](docs/photocopy/FACTS.md) that somebody, or an agent, read off a photo, and then comes much closer: from 2.8 to 6.6 of 10 at 12 places. Nothing on the site writes that list for you yet.

## Where the world comes from

| | |
| --- | --- |
| Ground, trees and roofs | Laser surveys of some forty countries, two-metre models of the Arctic and Antarctic, Copernicus elsewhere; tree heights from a 1 m map of the whole world |
| Colour of the land | Sentinel-2, from the photo's own month. Your photo sharpens it once its edit is worked out and taken off, and so do up to 24 openly licensed photos by others, by what they agree on |
| Buildings, roads, water, names | Overture Maps, OpenStreetMap |
| Kind of land | ESA WorldCover |
| Sun, moon, sky | worked out for the minute, the air scattered in physical units |

All open, all fetched for you and credited inside each world. Coverage differs: most of the United States has every tree at its measured height, while much of the world has mapped footprints on a 30 metre survey. The receipt says which you got.

## Make a place better for everybody

The first draft of a place is right in its bones and wrong in a hundred small things: this street is brick, that tower is octagonal, those trees are palms. One file of words and numbers corrects them, and everybody's world of that place gets better:

    python -m photocopy place start 35.16905,-5.2612 --name Chefchaouen

Your agent looks at open photos, writes down what is wrong, looks at the result and sends a pull request. A review draws the place with and without the change and holds both against photos; the closer one goes in. [How it goes, step by step](skills/photocopy/PLACES.md). What people have made so far lies in [`earth/`](earth), and every `make` nearby uses it.

## Take it with you

The browser is only where a place is made. The whole of it, with its finished walls, ground, trees, water and the light of that hour, goes wherever you work:

| | |
| --- | --- |
| `export WORLD --out place.html` | one file anybody can open, with the network off |
| `export WORLD --out place.blend` | a Blender scene with the photo behind the camera that took it, lit and ready to render |
| `export WORLD --out place.mp4` | a film, rendered in Blender: it starts from your photo's own frame, rises and flies round |
| `export WORLD --to godot` | a Godot project: press F5 and walk about on solid ground |
| `export WORLD --to unity` | a folder to drag into a Unity project; it builds the scene by itself |
| `export WORLD --to unreal` | a folder with a script that builds the level |
| `export WORLD --out place.usdz` | USD, for Houdini, Maya, Omniverse or Quick Look (`pip install "photocopy-3d[usd]"`) |
| `export WORLD --out place.glb` | GLB, for nearly everything else |
| `export worlds --to site` | a folder for any web host, many worlds on one globe |

Projects and films are sharpest within about a hundred metres of where the photo was taken: there every tree has its own bark, and those in reach every single leaf. `--detail 0.5` makes any of them lighter, and `--detail 2` finer and sharp for longer. To have it sharpest somewhere else, fly there in the browser, copy the link to that view, and hand it to `--from`: that is where the first camera stands, too. Blender and Godot have been run on whole worlds. Unity's scripts were compiled against Unity's own libraries and Unreal's checked against its published interface, but neither has been opened in the program itself yet: if you try one, please say how it went. Waterfalls and the wind stay in the browser for now.

## Your photos stay yours

Everything runs on your computer, and the photo itself is never sent anywhere. What goes out are requests for map tiles round the spot, which tell those servers what area you are looking at, on the site the words you type into the address search, and a search of Wikimedia Commons for photos of the same few kilometres (`--no-others` leaves that out). Exports remove what the camera wrote into the file and round the location to about a kilometre unless you ask otherwise. A place is still recognisable to anyone who knows it, so think before you publish your own front door.

## Also here

[Where the project stands](docs/STATUS.md): what is live, half finished and dropped. [`research/`](research/README.md) holds experiments that nothing here runs.

[`islands/`](islands/README.md) holds six islands made by hand for [the photography pages](https://jackriddle.com) this grew out of. Their code stands alone.

MIT licensed. The data, the scans and the code it stands on have their own terms, all listed in [CREDITS.md](CREDITS.md); each world carries the credits it needs.
