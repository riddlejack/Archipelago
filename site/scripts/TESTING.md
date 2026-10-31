# Testing the site

The site's tests are the `*.test.mjs` files in this folder. They use Node's built-in test runner and add no test
dependencies.

## Run them

From `site/`:

```sh
npm ci
npm test
```

`npm test` runs `node --test 'scripts/*.test.mjs'`. To run one file, use `node --test scripts/sky.test.mjs`.

You need Node 22.18 or newer, because the tests import the TypeScript sources directly through Node's type stripping.
The render tests compile the real `.astro` components through Astro's own Vite pipeline, with no browser and no build.
A full run takes under a minute.

## What they need, and what skips without it

The repository holds code, data records and the generated outputs the site reads. It does not hold the photographs.
A test that needs something missing skips and prints the reason. It does not fail.

| Missing | Effect |
|---|---|
| `pipeline/.venv` | The tests that run the Python pipeline beside the site skip. These are the analytics cross-checks and the relief step. To create the venv, run `pipeline/test.sh` once (see `pipeline/tests/TESTING.md`). |
| `site/public/photos/` | The tests that hash or copy real renditions skip. The pipeline writes these files from the photographs. They are not in the repository. |
| A built site in `ROOM_DIST`, plus Chrome | The browser tests in `room-browser.test.mjs` skip. The header of that file gives the build command. Chrome always runs headless; set `CHROME_PATH` if it is not in a standard place. |
| The story's source records | Two story-text checks compare the published sentences with the record they were approved from. That record is not public, so those checks skip. |

The other tests run on the committed data alone:

- `content/photography/content.json` and its schema;
- the story and ledger files;
- the generated sky, relief and island records;
- the components and modules themselves.

## Conventions

- **Real data first.** Tests read the committed content set as it is. Where a test needs a case the real data does not
  have, it changes an in-memory or temp-folder copy, and says so with "planted" or "constructed" in its name.
- **Temp folders only.** Nothing is written into the repository, and nothing is written to `site/dist`.
- **Known bugs as `todo`.** A test marked `todo` checks behaviour the product does not have yet. It runs and reports, but
  it does not fail the run. The reason is printed beside it.
