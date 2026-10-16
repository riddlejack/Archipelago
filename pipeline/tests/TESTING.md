# Testing the pipeline

The pipeline's tests are the `test_*.py` files in this folder, written for the standard library's `unittest`.

## Run them

From the repository root:

```sh
pipeline/test.sh
```

On first use, `test.sh` creates `pipeline/.venv` and installs `pipeline/requirements.txt` into it. After that it runs
`python -m unittest discover` over this folder, and passes any extra arguments to it. You need Python 3.12 or newer
(3.14 is tested).

To run one module:

```sh
PYTHONPATH=. pipeline/.venv/bin/python -m unittest pipeline.tests.test_sky -v
```

## What they need, and what skips without it

Most tests run on what is committed:

- the content set (`content/photography/content.json`) and its schema;
- the pipeline's config;
- the cached public data the stages read: terrain models, star catalogues, weather;
- images the tests generate themselves.

The rest need a photograph, or a tool that is not in Python. Without it they skip, and print the reason.

| Missing | What skips |
|---|---|
| The photo archive (`PHOTO_ARCHIVE`, default `~/Pictures/Photography Travel Archive`) and second source folder (`PHOTO_EXPORTS`) | The end-to-end runs that copy real photographs into a temp archive and run the whole CLI on them: EXIF and serials, clock correction, GPS, ids, clearance binding, curation, and palettes from real files. The photographs are not in this repository. |
| A 204-frame tripod sequence on the author's machine | The stacking runs on real frames (`test_stacks.py`). |
| `exiftool` | Every test that writes or reads metadata with it. |
| GDAL (`gdallocationinfo`, `gdaldem`) | The terrain cross-checks against an independent implementation. |
| astrometry.net's `image2xy` | The sky frame check. |
| `node` | The checks that run the site's own colour module on palettes from this pipeline. |
| The segmentation model (`pipeline/segment_model/segment.sh fetch`, its own venv, 2.3 GB of weights) | The check that reruns the model on one photo. |

With none of the private inputs, 288 of the 430 tests run, and the suite takes about 3 minutes.

With the archive, the full suite takes about 45 minutes, because some tests run the real pipeline over the whole
selection.

## Conventions

- **Read-only.** Tests never write into the repository or the archive. Each works in its own temp folder.
- **Real data first.** Where a test needs a case the real data does not have, it changes a copy and labels it as
  "planted" in its name.
- **Known bugs as expected failures.** A test marked `unittest.expectedFailure` checks behaviour the product does not
  have yet. A comment beside it names the bug. If the bug is fixed, the test reports an unexpected success, which fails
  the run until the marker is removed.
