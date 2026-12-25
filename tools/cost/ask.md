# What the agents were asked

Every agent gets the same first part. PLACE, MIDDLE, WITHIN and WHEN come from `spots.json`; HERE is a folder of its own.

## Both

> Make a realistic 3D world of PLACE that opens in a web browser. Its middle is MIDDLE, and it should be true to the real place for WITHIN metres round that, as it looks at WHEN local time. One can stand in its streets at eye height and look at it from the air.
>
> When you are done, somebody who knows nothing about how it was made will be shown still pictures of it, taken at eye height in the spots that visitors photograph most and from the air over the middle, beside real photos of the same place. They will mark how close it comes to the real place: the landmarks' shape, color and position, the houses and roofs, streets, water, trees, ground and light, and whether it looks like a photograph or like a toy. You will not be told the spots.
>
> Make it as good as you can. Spend what that takes and nothing beyond it. Stop when another round would no longer change what a visitor notices, and say then what is still weakest.
>
> How to work: you are on your own, so start no other agents and message nobody. Work only in HERE and read nothing outside it. The machine has four cores, no graphics card and a browser (Playwright's Chromium) that draws in software, so pictures are slow. After five minutes of silence everything you have read is paid for once more: let no command run longer than 200 seconds, start longer ones in the background and look in on them. Ask outside servers for data under a neutral name such as "place-builder/1.0", never with anybody's name, address or project.

## Without Photocopy

> HERE is empty. Use any open library and any open data you like, but no finished world or city generator by somebody else, and not Photocopy. These answer from here: registry.npmjs.org and pypi.org; Overture Maps on overturemaps-us-west-2.s3.amazonaws.com (its newest release); overpass.kumi.systems (often overloaded); ground heights on copernicus-dem-30m.s3.amazonaws.com, elevation-tiles-prod and, in the United States, usgs-lidar-public and imagery.nationalmap.gov; Sentinel-2 on sentinel-cogs.s3.us-west-2.amazonaws.com; api.flickr.com's public feeds and live.staticflickr.com for photos; api.polyhaven.com and dl.polyhaven.org for materials.
>
> Leave it as a page that needs no internet once it is served from HERE/dist, and that opens at a given spot: `index.html?lat=..&lon=..&up=..&bearing=..&tilt=..&fov=..` (up: metres above the ground there; bearing: degrees by the compass; tilt: degrees above the level; fov: degrees the picture is high), with nothing written over the picture. Once the picture is fully drawn, set `window.ready = true`. Keep your work in git, in HERE, and commit whenever it has become visibly better.

## With Photocopy

> HERE is a copy of Photocopy. Begin with skills/photocopy/PLACES.md and work the way it says, with no graphics card (`--soft`). What you leave is your place file, tried with `place try`. Do not commit or send it.
