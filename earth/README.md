# The shared world

Every folder here is a place that somebody looked at with care and put right: `CELL/NAME/place.json`, where the cell is the whole degree it lies in. A file holds words and numbers, no pictures, models or code. Photocopy lays them over every world it builds at or near that spot. `index.json` is the list of them all, written by the robot.

Everything in this folder is given to everybody under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Whoever made a place is named in its `by`.

**To improve a place** see [skills/photocopy/PLACES.md](../skills/photocopy/PLACES.md), or give that file to your agent.

## For maintainers

A robot reviews what is sent (`.github/workflows/places.yml`, from main, by the clock). It never runs anything out of a pull request.

| step | what it does | what it could do harm with |
| --- | --- | --- |
| look | reads the one file as data and refuses every word it does not know | nothing: it may only read |
| build, draw | builds the place without it and with it, and draws both from up to eight spots, on one of the Macs that GitHub lends to public repositories: about 12 minutes. When no Mac does it, a slower machine takes an hour | nothing |
| judge | asks Claude Code twice, blind, which is closer to real photos; it has no tools and fills in a form | the token for its owner's Claude plan |
| act | works the rules out again and says what came of it, lets the place in, or fetches a person | the right to write here |
| publish (`worlds.yml`) | builds the finished world of what came in, and of places near by that it reaches | nothing: it may only read |
| host | sends those worlds to the website's host, if there is one | the key for the host |

It is off until these are set, under Settings, Secrets and variables, Actions:

- the variable `PLACES` = `on` starts the clock. Until then only "Run workflow" on the Actions page does.
- an environment `judge` that only main may use, with the secret `CLAUDE_CODE_OAUTH_TOKEN`. Without it places are drawn and wait for a person.
- the variable `PLACES_AUTOMERGE` = `on` lets it take in by itself what it finds better. Without it, **approve a pull request to let the place in**; the robot does so on its next round, and the approval holds for that commit only.
- the variable `PLACES_A_DAY` is how many are judged in a day, 20 unless you say otherwise.

**The judge runs on a Claude plan, not at API prices.** It is Claude Code with a token from `claude setup-token` (Pro, Max, Ultra, Team or Enterprise), and counts toward that plan's limits like any other use of it. It is never given an API key. When the plan is nearly used up it rests, leaves what remains to its owner, and takes the place up again hours later, less often each time. An answer that was given on paid extra usage is thrown away and the judge rests; to rule out even that one question, turn extra usage off for the plan. If the sign-in fails, the run on the Actions page fails and says so.

To set it up once, with [Claude Code](https://code.claude.com/docs/en/setup) and [gh](https://cli.github.com) signed in, run these. The third opens the browser and prints a token that holds for a year; the fourth asks for it. Paste it there and nowhere else. The last starts the clock.

    gh api -X PUT repos/riddlejack/Archipelago/environments/judge -F "deployment_branch_policy[protected_branches]=false" -F "deployment_branch_policy[custom_branch_policies]=true"
    gh api repos/riddlejack/Archipelago/environments/judge/deployment-branch-policies -f name=main
    claude setup-token
    gh secret set CLAUDE_CODE_OAUTH_TOKEN --env judge -R riddlejack/Archipelago
    gh variable set PLACES --body on -R riddlejack/Archipelago

**Approve, and never press Merge.** The robot writes the one file that was judged into main, with its sender as the author, and closes the pull request. A merge can bring along more than its list of files shows. GitHub lets nobody approve their own: for a place of yours choose "Run workflow" on the Actions page, give its number and tick the box. It still comes in only if the review finds it better.

To review on your own machine, with the Claude Code you are signed in to (`python -m photocopy.referee judge --dir review` in place of `sheets` and `tally`), or with agents or eyes of your own:

    python -m photocopy.keeper pick --dir review                  # reads only
    python -m photocopy.referee draw --dir review
    python -m photocopy.referee sheets --dir review               # round-1 and round-2, each for a fresh judge who sees nothing else
    python -m photocopy.referee tally --dir review                # after each wrote answer.json
    PLACES_ROBOT=your-github-name python -m photocopy.keeper act --dir review

To take a place out again, revert its commit.

## The finished worlds

`python -m photocopy publish ID_OR_CELL...` (or `--all`) builds places into `site-out/`, a folder that any web host can serve: the worlds, `files/` with what several of them have out of the library, `worlds/index.json` that lists them, `atlas.json` for the globe, and the review's pictures before and after. It builds a world again only if its words, a neighbour's touch that reaches it, or Photocopy itself have changed. `--dry-run` says what it would do.

The robot does this for each place that comes in, and keeps the worlds with the run for 14 days (Actions, the run, `worlds`). To build some again, give their ids or cells, or `all`, to "Run workflow" of Worlds (`worlds.yml`). A run begins no new world after 230 minutes and names what is left. Reviews go on while it builds.

Nothing is sent anywhere until these are set:

- the variable `PHOTOCOPY_HOST` = `r2`, for Cloudflare R2 or any other store that speaks S3; the variables `PHOTOCOPY_BUCKET` and `PHOTOCOPY_ENDPOINT` say which.
- an environment `host` that only main may use, with the secrets `PHOTOCOPY_HOST_KEY_ID` and `PHOTOCOPY_HOST_KEY`: a key that can read and write that one bucket and nothing else.

The robot lays what is new beside what the host has. By hand, with the same four values in the environment (the key as `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`): `python -m photocopy publish --host r2`. A world lies at `worlds/ID/KEY/` and its files never change, so browsers may keep them; look up its address by its id in `worlds/index.json`. The world before the present one stays until the next, for whoever is in it.

GitHub Pages (`--host pages --site WEBSITE`) replaces a whole site each time and serves 1 GB at most, so it suits a few places and is not part of the robot's work.
