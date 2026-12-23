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
| publish | builds the finished world of what came in, and of places near by that it reaches | nothing: it may only read |
| host | sends those worlds to the website's host, if there is one | the key for the host |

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

## The finished worlds

`python -m photocopy publish ID_OR_CELL...` (or `--all`) builds places into `site-out/`, a folder that any web host can serve: the worlds, `worlds/index.json` that lists them, `atlas.json` for the globe, and the review's pictures before and after. It builds a world again only if its words, a neighbour's touch that reaches it, or Photocopy itself have changed. `--dry-run` says what it would do.

The robot does this for each place that comes in, and keeps the worlds with the run for 14 days (Actions, the run, `worlds`). To build some again, give their ids or cells, or `all`, to "Run workflow". A run begins no new world after 230 minutes and names what is left. No review starts while it builds.

Nothing is sent anywhere until these are set:

- the variable `PHOTOCOPY_HOST` = `r2`, for Cloudflare R2 or any other store that speaks S3; the variables `PHOTOCOPY_BUCKET` and `PHOTOCOPY_ENDPOINT` say which.
- an environment `host` that only main may use, with the secrets `PHOTOCOPY_HOST_KEY_ID` and `PHOTOCOPY_HOST_KEY`: a key that can read and write that one bucket and nothing else.

The robot lays what is new beside what the host has. By hand, with the same four values in the environment (the key as `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`): `python -m photocopy publish --host r2`. A world lies at `worlds/ID/KEY/` and its files never change, so browsers may keep them; look up its address by its id in `worlds/index.json`. The world before the present one stays until the next, for whoever is in it.

GitHub Pages (`--host pages --site WEBSITE`) replaces a whole site each time and serves 1 GB at most, so it suits a few places and is not part of the robot's work.
