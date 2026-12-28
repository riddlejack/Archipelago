# Evidence

One row for each photo or place, with the reason it stopped where it did. Raw values first; read them before anybody's averages, ours included.

| File | What it holds |
|---|---|
| `photos-63.csv` | 63 fresh phone photos by strangers: what each shows, every step of the street photo chain, and why it stops. The columns `gemini_with_map...` are the later test with only the map |
| `why-63-photos.md` | The same in words, grouped by cause |
| `cameras-63.csv` | 63 other street photos whose camera is known: how far off each answer was |
| `why-drafts-fail.md` | 82 random places: what the photo shows, what the draft shows, and where the missing fact could come from |

**Measured or judged?** Distances, points and counts are measured. `group`, `shows`, `sources_that_show_it`, `person_could_match`, `gemini_with_map_why` and `reason_street_photos_stop` are one reader's judgment by eye, and so is the sorting of the 82 places. An empty cell means that the step wasn't run.

**"Exact" is not surveyed.** For the four photos called exact, our rule was sure and the answer lies 3 to 10 m from the phone's own position, which is itself typically 5 m off. The only answers checked to under a meter are in Braunschweig, against surveyed positions.

**These photos are used up.** They served for tuning and for finding causes, so they prove nothing about a new method. Whoever wants to test one on them should not read these files first. The 63 come from Wikimedia Commons, where people document things: signs, graves, lockers, buses. Visitors may bring other pictures.
