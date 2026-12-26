# The shared world's site

One page: a globe with a search, a rough draft of any place made in the visitor's own browser, and a prompt that hands the place to somebody's coding agent to be made better. All of it is static files. There is no server of ours, no account and no counting of visitors.

    npm start                         # all of it: what it is built with, its data, the page, http://127.0.0.1:8080

It needs Node 20.19 or later. What is there already is not done again. The same in single steps:

    npm ci && (cd ../viewer && npm ci)
    npm run data                      # site/data/, some 580 MB to download, 790 MB on the disk
    npm run build                     # dist/
    npm run serve                     # --data DIR for data that lies elsewhere, --port 8081 for another port

`npm run data` fetches the packs that `data.json` names, from a release of this repository, and checks each against its sum. `-- --only region,sights` takes only those, `-- --check` says what is missing and what doesn't work without it, `-- --from DIR` takes the packs from a folder or another address. Only `region` has to be there. The rest can be left out: the server says at its start what that costs, and the page says it to whoever asks for it.

| pack | download | holds | without it |
| --- | --- | --- | --- |
| `region` | 239 MB | `kits/`, `lib/`, `half/`, `skies/` | no place can be drawn |
| `search` | 48 MB | `places/` | names of towns and sights aren't found |
| `buildings` | 57 MB | `tall/` | no far towers and no landmarks made with care; houses in Latin America, Africa and South Asia come out at guessed heights |
| `reading` | 31 MB | `eye/` | churches, castles and palaces are drawn without a look at their photos |
| `sights` | 206 MB | `sight/`, `street/print.onnx`, `street/points.onnx` | a photo of a famous sight isn't recognized |
| `lineup` | 19 MB, from Hugging Face | `lineup/` | a photo is lined up by its edges and sky alone |

Whose work is in them stands in the `CREDITS.txt` of each folder (`credits/` here) and in [CREDITS.md](../CREDITS.md). To send out new data: `node tools/data.mjs DATA --pack OUT` writes the packs and prints their sizes and sums for `data.json`; put them on a release with a new name, and that name into `from`. A release that has gone out is never changed, so that an older copy of the repository goes on working.

What a host has to serve, beside `dist/`:

| where | what | made by |
| --- | --- | --- |
| `data/kits/`, `data/lib/`, `data/half/` | what each region has in common, the files it names, and those in half size for phones | `python -m photocopy.kits all`; after a change to `photocopy/library`, `python -m photocopy.kits renew`, or trees of the old kind stop drafts from opening. A kit that isn't in `kits/index.json` is passed over, and its towns get another region's houses: `python -m photocopy.kits index --out DATA` writes the index anew |
| `data/lineup/` | the depth network with which a photo is lined up (viewer/src/lineup), 19 MB; without it sky and edges have to do | `node tools/network.mjs DATA` |
| `data/skies/` | which satellite pictures are the clearest, by square and month; without it each visitor's browser asks the archive, a second or more | `node tools/skies.mjs --data DATA`, once a year |
| `data/tall/` | every tall building (`*.bin`), where measured house heights lie (`rise/`), landmarks people have made (`made/`), cobbled and paved streets (`laid/`), and what is known of great buildings (`known/`) | `python -m photocopy.tall --out DATA`, `python -m photocopy.rise --out DATA` (two minutes; without it houses in Latin America come out far too tall), `viewer/tools/great/known.py` |
| `data/eye/` | the network that reads a great building's photo, and our small table on top | TinyCLIP; nothing in this repository makes these two files |
| `data/sight/`, `data/street/` | the famous sights, and the two networks that look for them. `street/` can hold an index of a town's streets as well ([locate/](../locate/README.md)); none comes with the packs | `python -m locate.sights`, `python -m locate.browser` |
| `data/places/` | the place search | `tools/places.py` |
| `worlds/index.json`, `worlds/…` | places built in full: `[{id, name, at, within, path, picture, version, built}]`, `path` from the page | `python -m photocopy publish` |
| `earth/index.json` | places people have worked on, and who; `earth/<id>/before-1.jpg` and `after-1.jpg` if there are pictures of the difference | the review of places |

The last two may be missing. `VITE_DATA=https://elsewhere/data/ npm run build` looks for the data on another host, which then has to allow this one (CORS). `VITE_HOME=https://photocopy.world npm run build` puts the picture of a link (`card.jpg`, made by `tools/card.py`) into the page's head.

| file | |
| --- | --- |
| `src/main.ts` | the three states of the page (the globe, on the way, in the place), its addresses, the lamp that turns the drawing into the place |
| `src/earth.ts`, `map.ts`, `map-worker.ts` | the globe (viewer/src/atlas.ts) with lights on it, and closer in a map of every street out of Overture's own tiles |
| `src/finder.ts`, `search.ts` | the search: names from our own files, street addresses from Photon, only when Enter is pressed |
| `src/world.ts` | from straight above down to where one stands; what a finger points at in a place |
| `src/panel.ts`, `prompt.ts` | "Make it better" |
| `view.html` | the viewer, opened in a frame by viewer/src/stage.ts; going past the edge of a place asks for a draft of the next one |

Addresses: `/?at=LAT,LON&name=NAME`, with `#v=…` for an exact view and hour (Share makes these), and `&ride=led` to be taken along the streets. Names that come in an address may have been written by anybody. They are cut down to letters, numbers and plain points before they go into the page or the prompt (`plain` in `src/places.ts`), and always set as text.

`?stub` plays a draft with a finished world: `node tools/serve.mjs --stub WORLD`.

## Putting it up

`node tools/pack.mjs out --data DIR` lays everything a host serves in `out/site`. `host/` has the settings for Cloudflare (Workers static assets):

| | |
| --- | --- |
| `host/wrangler.jsonc` | a private preview. `gate.js` stands before every file and lets in only who opens `https://HOST/?key=KEY` once; a cookie remembers it for 30 days. `KEY` is a secret of 20 letters or more (`wrangler secret put KEY`). Without one the door stays shut |
| `host/wrangler.public.jsonc` | the public site: files only, no code, so requests cost nothing |
| `host/_headers` | how long browsers keep what |
| `host/sources.json` | goes along as `data/sources.json` and is read each time somebody opens the site: whether rough copies are made (`"drafts": "resting"` stops them, and visitors are shown the nearest finished places), at which address each open map is read (`"moved": { "https://their.store/": "https://a.copy/" }`), which release of the map, and how many copies one visitor makes in an hour (60). To change it, edit `site/data/sources.json` in the pack and send the pack again: only that file goes up |

    npx wrangler@4 login                                            # once; press Allow on the page that opens
    node host/up.mjs preview PACK                                   # sends it, looks whether the door is shut, prints the link
    node host/up.mjs public PACK --go                               # for everybody; without --go it only says what would happen
    npx wrangler dev -c host/wrangler.jsonc                         # here, with KEY=… in host/.dev.vars (not in git)

`PACK` is what `tools/pack.mjs` made. "Finished places" beside it goes along, and so does "Finished places for phones", the small pictures that a download leaves out. Only one run at a time: a second one stops at once. Files that are there already are not sent again. The free plan takes 20,000 files of up to 25 MiB each; `up.mjs` counts first. When the finished places outgrow that, `python -m photocopy publish --host r2` sends them to a bucket (earth/README.md).
