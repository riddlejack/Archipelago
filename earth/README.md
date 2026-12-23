# The shared world

Every folder here is a place that somebody looked at with care and put right: `CELL/NAME/place.json`, where the cell is the whole degree it lies in. A file holds words and numbers, no pictures, models or code. Photocopy lays them over every world it builds at or near that spot. `index.json` is the list of them all, written by the robot.

Everything in this folder is given to everybody under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Whoever made a place is named in its `by`.

**To improve a place** see [skills/photocopy/PLACES.md](../skills/photocopy/PLACES.md), or give that file to your agent.

## For maintainers

A robot reviews what is sent (`.github/workflows/places.yml`, from main, by the clock). It never runs anything out of a pull request.

| step | what it does | what it could do harm with |
| --- | --- | --- |
| look | reads the one file as data and refuses every word it does not know | nothing: it may only read |
| draw | builds the place without it and with it, and draws both from up to eight spots | nothing |
| judge | asks a model twice, blind, which is closer to real photos; the model has no tools and fills in a form | the key for the model |
| act | works the rules out again and says what came of it, lets the place in, or fetches a person | the right to write here |

It is off until these are set, under Settings, Secrets and variables, Actions:

- the variable `PLACES` = `on` starts the clock. Until then only "Run workflow" on the Actions page does.
- an environment `judge` that only main may use, with the secret `ANTHROPIC_API_KEY`. Without it places are drawn and wait for a person.
- the variable `PLACES_AUTOMERGE` = `on` lets it take in by itself what it finds better. Without it, **approve a pull request to let the place in**; the robot does so on its next round, and the approval holds for that commit only.
- the variable `PLACES_A_DAY` is how many are judged in a day, 20 unless you say otherwise.

**Approve, and never press Merge.** The robot writes the one file that was judged into main, with its sender as the author, and closes the pull request. A merge can bring along more than its list of files shows.

To judge without a key, with agents or eyes of your own:

    python -m photocopy.keeper pick --dir review                  # reads only
    python -m photocopy.referee draw --dir review
    python -m photocopy.referee sheets --dir review               # round-1 and round-2, each for a fresh judge who sees nothing else
    python -m photocopy.referee tally --dir review                # after each wrote answer.json
    PLACES_ROBOT=your-github-name python -m photocopy.keeper act --dir review

To take a place out again, revert its commit.
