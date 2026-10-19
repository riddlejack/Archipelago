# Archipelago

**The code behind my photography website: six islands of real terrain, each a way into a room of my photographs.**

<!-- Draft for Jack to edit. Nothing here is in the repository until he approves it (scrub.sh --readme README.draft.md).
     Fill in: the site's address, and a licence for the code. -->

The site opens on six islands you can turn in your hand: Abisko, Australia, High places, Holy Cities, Sand to sea and Wyoming. Each one is built from the place's own survey data where it exists, such as LiDAR and elevation models, Sentinel-2 imagery, OpenStreetMap and weather records. Several are lit by the sun as it stood when I took the photograph. Descending into an island takes you to the room for that trip.

## What is here

- `site/`: the Astro site, the island engine (three.js, WebGPU with a WebGL2 fallback) and the rooms.
- `pipeline/`: the Python that turns open survey data into the islands' ground, water, sky and records, and my archive into the site's renditions.
- `tools/`: page checks, frame-timing checks, deploy, and the curation tools.
- `content/photography/`: the site's content record: each photograph's title, place, time, and the people mark the publication gate reads.

## What is not here

My photographs. They are on the website, not in this repository, and no commit holds one. The only exceptions are a few pieces cut from them that the rooms use as textures: sand, sage, clouds, a spruce, tree lines and the Western Wall's stone.

So the site does not build from this repository alone. Its build checks for every photograph's renditions, which `pipeline/` makes from my archive, and the islands' larger baked data, also made by `pipeline/`, is not committed.

The project notes, briefs and agent logs are not here either. The history starts on September 29, 2026, when the photography site began.

## Credits

Every third-party dataset, model and texture is credited with its licence in [`site/src/islands/SOURCES.md`](site/src/islands/SOURCES.md).

<!-- Licence for the code: Jack to choose (none is granted until he does). -->
