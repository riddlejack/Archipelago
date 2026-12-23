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
| judge | asks Claude Code twice, blind, which is closer to real photos; it has no tools and fills in a form | the token for its owner's Claude plan |
| act | works the rules out again and says what came of it, lets the place in, or fetches a person | the right to write here |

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

**Approve, and never press Merge.** The robot writes the one file that was judged into main, with its sender as the author, and closes the pull request. A merge can bring along more than its list of files shows. Only a pull request of your own is yours to merge: GitHub lets nobody approve their own.

To review on your own machine, with the Claude Code you are signed in to (`python -m photocopy.referee judge --dir review` in place of `sheets` and `tally`), or with agents or eyes of your own:

    python -m photocopy.keeper pick --dir review                  # reads only
    python -m photocopy.referee draw --dir review
    python -m photocopy.referee sheets --dir review               # round-1 and round-2, each for a fresh judge who sees nothing else
    python -m photocopy.referee tally --dir review                # after each wrote answer.json
    PLACES_ROBOT=your-github-name python -m photocopy.keeper act --dir review

To take a place out again, revert its commit.
