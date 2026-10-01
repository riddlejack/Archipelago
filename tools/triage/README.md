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
- Marks: Keep, Maybe, Edits needed (worth using after a Lightroom edit), Reject, and Stack (process material for a story, not a gallery photo). Keys K, M, E, R, S; Z zooms; Esc clears the selection. Marks write to `content/photography/triage.csv` immediately.
- Selection and batches: click a card to select it, shift-click another to select the range between them, then use the floating bar (or a key) to mark them all at once. Tabs on the right show everything already marked Maybe, Edits needed, Keep, Stack or Rejected, per trip or for all trips.

Trips outside the archive (`TRIP_SOURCES` in `build.py`; so far only Australia, added October 1, 2026): their files are scattered over several folders and read in place. The Desktop finals come first; byte-identical copies elsewhere (the old Lost & Found project's renamed copies, Lightroom's cached originals) fold into that card and are listed in its hint. Near-duplicates collapse only when class, capture second, camera and difference hash all agree; process files never collapse, since each intermediate is a distinct stage. Each card carries a grey "auto hint" line (place, local time from the camera clock, source RAW, old-demo name, copies), which is generated and never Jack's note. Files that are other photographers' pictures are flagged in red and put under Other. Rebuild just that trip without touching the rest of the index:

```bash
pipeline/.venv/bin/python tools/triage/stage_photos.py --trip australia --from 2026-03-14 --to 2026-03-22 --tz 39600 --album Aussie   # Apple Photos items, read-only, copied into cache/sources/
pipeline/.venv/bin/python tools/triage/build.py --only australia      # splices australia into cache/index.json; collapses listed in cache/australia-collapses.tsv
```

Open a trip directly with `http://127.0.0.1:8771/#australia`. After changing `serve.py` or `build.py`, restart the server (`kill` the process on port 8771, then `tools/triage/triage.sh`).

Turning keeps into the pipeline's selection:

```bash
pipeline/.venv/bin/python tools/triage/to_selection.py && pipeline/run.sh
```

Then the existing curation page (`tools/curation/curate.sh`) shows the kept photos with full renditions for the final marks (people, final version).
