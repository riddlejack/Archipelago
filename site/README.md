# The shared world's site

One page: a globe with a search, a rough draft of any place made in the visitor's own browser, and a prompt that hands the place to somebody's coding agent to be made better. All of it is static files. There is no server of ours, no account and no counting of visitors.

    npm ci && (cd ../viewer && npm ci)
    npm run build                     # dist/
    node tools/serve.mjs --data DIR   # http://127.0.0.1:8080, DIR holding kits/, lib/ and places/

What a host has to serve, beside `dist/`:

| where | what | made by |
| --- | --- | --- |
| `data/kits/`, `data/lib/` | what each region has in common, and the files it names | `python -m photocopy.kits all` |
| `data/places/` | the place search | `tools/places.py` |
| `worlds/index.json`, `worlds/…` | places built in full: `[{id, name, at, within, path, picture, version, built}]`, `path` from the page | `python -m photocopy publish` |
| `earth/index.json` | places people have worked on, and who; `earth/<id>/before-1.jpg` and `after-1.jpg` if there are pictures of the difference | the review of places |

The last two may be missing. `VITE_DATA=https://elsewhere/data/ npm run build` looks for the data on another host, which then has to allow this one (CORS).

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
