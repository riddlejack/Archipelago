# Photo triage

A local page for choosing which photographs go to the site, over **every** file in the recovered archive (and any Lightroom export folder), not just the pipeline's current selection. Nothing here is public; marks are the only output.

```bash
tools/triage/triage.sh            # builds the index and thumbnails on first run, then serves http://127.0.0.1:8771/
tools/triage/triage.sh --rebuild  # after adding Lightroom exports to ~/Pictures/Lightroom Exports/<trip>/
```

What it does:
- Scans `~/Pictures/Photography Travel Archive/By Location/` and `~/Pictures/Lightroom Exports/` (if present), skipping any `research/` folder.
- Reads EXIF in one batch, makes a 1200 px preview per file (embedded previews for NEF/DNG), and classifies each file: **Finals** (Nikon, long side at least 3000 px), **Process** (RAW files and burst/stack sequences of five or more Nikon frames within five seconds of each other), **Phone**, **Small**, **Other** (no camera EXIF, usually shared-album copies or screenshots).
- Collapses near-duplicates (difference hash) to one card and sequences to one card with a frame count, so a hundred-frame stack is one decision.
- Marks: Keep, Maybe, Reject, and Stack (process material for a story, not a gallery photo). Keys K, M, R, S; Z zooms. Marks write to `content/photography/triage.csv` immediately.

Turning keeps into the pipeline's selection:

```bash
pipeline/.venv/bin/python tools/triage/to_selection.py && pipeline/run.sh
```

Then the existing curation page (`tools/curation/curate.sh`) shows the kept photos with full renditions for the final marks (people, final version).
