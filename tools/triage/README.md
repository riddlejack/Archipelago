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

## Sort and pick (added October 3, 2026)

A second page for what the triage page does not do: placing a loose album whose photographs belong to several trips, seeing everything for a place together, and marking what leads a room.

```bash
tools/triage/sort.sh            # builds the index on first run, then serves http://127.0.0.1:8772/
tools/triage/sort.sh --rebuild  # after the album, the triage marks or Lightroom's originals change
```

- **Everything, by location** (the main view): pick a room; each of its places shows, in the order taken, the photographs already selected in triage (keep, edits needed, maybe, stack), the SD-card album photographs Jack placed there, and the RAW originals the Lightroom app holds locally for those dates that are not selected, not on the SD card and not rejected (`LIGHTROOM_TRIPS`; read-only). RAW previews are the embedded JPEGs, so unedited. A red line marks the same shot twice (same camera file number on the same day); an amber line marks look-alikes (difference hash within 6 bits, or within 20 seconds and 18 bits). Every card has Prominent, Use, Skip and a note. `ROOMS` maps rooms to trips; everything else is under "Places without a room".
- **SD-card album, by day:** every file in `~/Desktop/Additional abroad flicks`, grouped by camera date, each day with a guessed place (`DATE_GUESS`). One button confirms a day; buttons on a card or keys 1 to 9 and 0 fix single photographs (`PLACES`). Other albums: `sort_build.py --album DIR`.
- Answers write to `content/photography/sort.csv` as they are clicked: `source` (triage, album, lightroom), `place` (for album rows the place button: vienna, morocco, mallorca, malta, cinque-terre, rome-vatican, hallstatt, meteora, athens, other; for the rest the triage trip id) and `pick` (star, use, skip). A room thread reads its own rows from there. Nothing is moved or copied; the RAWs stay where they are until Jack edits and exports them.

**Rooms and sheets (October 3, evening).** A trip that feeds two rooms (Barcelona) shows each photograph in one room only: `ROOM_OF_FRAME` and `SPLIT_DEFAULT` in `sort_build.py` name the room per frame (`none` puts it under "Places without a room"). `tools/triage/sort_sheet.py` writes Jack's answers as one readable sheet per room, `docs/photography-run/sheets/picks-<room>.md`; run it after he has marked a room, and read that sheet rather than the CSV.
