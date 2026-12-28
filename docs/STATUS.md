# Where this repository stands

2026-12-28. Read this before anything else here. The other documents describe how a part works; this one says which parts are alive, which are half finished and which were tried and dropped.

## The goal

Upload any outdoor photo, taken anywhere on Earth: the page finds the exact spot and direction, lines the photo up with a 3D copy of the place, and you walk out of the frame. Without a photo, click anywhere and get a draft of that place at once. When it can't place a photo, or isn't sure, it says so. It has to work without a paid service and without the author's own AI account.

## What a visitor gets today

- **A clicked place:** a 3D draft in the browser, anywhere, without AI. Streets, water and the outlines of houses are mostly right. Kind, age, color and often the height of a house are guesses. Beside a real photo of the same spot, blind judges gave such drafts about 3 of 10 for likeness (70 random places), and most show plainly the wrong kind of building.
- **An uploaded photo of one of 454 famous sights:** its spot and direction, without AI, for about two in three typical tourist pictures (202 of 300). Ordinary street photos taken near a sight mostly get no answer.
- **Any other photo:** the visitor says where it was, or copies a prepared question into their own AI and pastes the answer. Then they can drag the drawing until it fits.

## Three engines draw places

They grew one after another and draw the same kinds of things in three ways.

| Engine | Where | Draws | State |
|---|---|---|---|
| **Drafts** | `viewer/src/draft/`, TypeScript, in the browser, seconds | anywhere, from open maps | **Live, and the one that improves.** Behind the site |
| **Builder** | `photocopy/`, Python, minutes | one place from laser surveys, solved against a photo | Works, tested, and at rest. Best where there are mountains, a skyline or a shore |
| **Islands** | `islands/` | six islands made by hand | Finished. Shares no code with the rest |

`viewer/` shows what the first two make, and `photocopy/web/` is its built page. `site/` is the website; `locate/` finds photos at famous sights; `tools/spot/` is a kit with which an agent finds a spot from maps; `earth/` holds places people improved; `skills/` tells agents how to use all this; `tools/gate/` judges drafts blind against photos.

## Half finished

| What | Where | What is missing |
|---|---|---|
| **A draft drawn from what a photo shows** ([FACTS.md](photocopy/FACTS.md)) | main | **Nothing on the site makes the facts file.** An agent wrote each one, for about 113,000 tokens. With such facts, drafts went from 2.8 to 6.6 of 10 (12 places, drawn with test code; the version on main was checked by eye only). Signs, leaf state, window frames and thirteen named parts came later (569) and weren't judged. From a rough spot an agent finds the camera and the facts in one go, for about 140,000 tokens ([`research/reading/rough/`](../research/README.md)). No visitor gets this yet |
| Finding any photo by matching street photos | [`research/finder/`](../research/finder/README.md) | Not in the site. Reaches the exact spot for 4 of 63 fresh photos with GPS, 3 without, and is no longer the main road; [why, photo by photo](../research/evidence/why-63-photos.md) |
| **Finding the spot from the map's houses alone, by an agent** | [`research/finder/4-map-only/`](../research/finder/README.md), and the older `tools/spot/` | **The best road so far.** Without GPS it placed 13 of 63 fresh photos and was given only 23 of them, typically 4 m from the phone's GPS; ten look-alike wrong maps were all refused. Typically 330,000 tokens and 18 minutes. Missing: the other 40, a better guess of the area, and the steps as code |
| Placing a photo on a city's open aerial 3D model | [`research/finder/5-model3d/`](../research/finder/README.md) | The most exact step there is: 17 of 20 phone photos within 0.9 m from GPS; without it, 13 of 20 sure in one neighborhood, all within 0.7 m, and never sure at 44 wrong places. One phone and one walk. Few cities publish such a model |
| Correcting street photos' positions with the map | [`research/drives/`](../research/drives/README.md) | Works; nothing calls it |
| Direction from GPS and skyline | [`research/lineup/`](../research/lineup/README.md) | Sure for 41 of 127, and wrong for 3 of those; nothing calls it |
| Measured houses, roofs and trees from laser data, for the draft engine | commit 3413dec on `claude/project-thread-5vilsi`: `photocopy/evidence.py`, `passersby.py` | Should write the facts file; needs Python somewhere |
| Clean fronts from many photos | commit ccd6df7 on the same branch: `draft/great/measured*.ts` | Two buildings, chosen by hand |
| Kind, wall and roof of houses from street photos | commit bb8e573 on the same branch: `photocopy/looks.py` | Reads 80 to 87% right, but photos reached 12 of 93 houses in view |
| A live line from the page to the visitor's own AI | pull requests 531 and 545 | Never tried with a real AI; in conflict with main |

## Tried and dropped

Don't build these again without a new reason.

- Better guesses from the map alone: three rounds judged blind, -0.04, -0.14 and +0.08 of 10. Only the trees were kept (567).
- Photos projected onto buildings: good from afar, broken up close.
- Shopfronts read from many photos: 1 of 20 fresh shops.
- The census as a guess for a house's age: worse than the guess without it.
- More street photos at higher resolution, other matchers (Cross3R, VGGT-μ) and the camera's height and level, to win the last meters: no new exact spot.
- One photo matched to one aerial picture: 8.5 m off, though its direction was within 3 degrees.
- The map's walls as proof for a single photo: accepts 8% of spots moved by 8 to 15 m.

## Open pull requests

| | What | State |
|---|---|---|
| 531, 545 | Page and the visitor's own AI | Wait for the decision how the page may ask an AI. 545 sits on 531, both on an old base |
| 543 | A photo's angle from its roofs, a network for lens and tilt | Draft, in conflict with main |
| 539 | A model that matches a photo to the map | Code only, never trained; advised against for now (about $150 for perhaps 1 to 3 more photos in 100) |
| 544 | Tools for filming worlds | Draft, in conflict with main; films are off the plan for now |
| 325 | A story for the Eiffel Tower | One file; stories are no longer part of the plan |

## Branches

51 besides main. 44 hold nothing that isn't in the history of main or of the old lead branch, whose last state is the same as main's at round 211. Seven hold work that was never merged: the six pull requests above and `claude/smaller-building-steps` (12 files, marked "Not merged", merges cleanly). Keep three more whatever happens: `claude/project-thread-5vilsi` (the commits named above), `history` (how the islands were made) and `claude/project-thread-gvxt3m` (base of 531). Nothing has been deleted.

## The next person's traps

- A draft that looks like the photo doesn't prove the place. One was drawn in a wrong street 440 m away and still scored 5.2 of 10 beside the photo. Only the fit of the outlines can say "you stood here".
- The numbers in older documents use different scales: "within 25 m of the phone's GPS" isn't "exact", and "sure" isn't "right".
- The 63 fresh photos and all judged places are used up. They show faults; they can't prove a new method.
- "How well it works" at famous sights says nothing about ordinary photos.
- A draft without a graphics card takes 5 to 8 minutes to picture. The gate knows how to queue them.
