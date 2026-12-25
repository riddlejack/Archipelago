# What a place costs, with and without Photocopy

Measured on December 25, 2026, on two places: the old town of Český Krumlov and the Plaza of Santa Fe. One Claude Opus 5.6 agent a place and a way, one run each, so read the numbers as examples and not as averages. The dollars are what the same tokens cost over the API at list prices, whoever paid for them. The model's hidden thinking is not in the records and not in the sums, for any of the ways.

| Way | Český Krumlov | Santa Fe |
|---|---|---|
| Rough copy in the browser, no agent | 14 s, $0, marks 3.6 | 14 s, $0, 4.6 |
| The whole program (`make`), no agent | 7 min, $0, 4.8, then 3.4 | 6 min, $0, 4.7, then 3.7 |
| One agent that begins with nothing | 100 min, 17.9 million tokens, $10.94, **6.4**, then **6.0** | 88 min, 14.4 million, $8.93, **6.5**, then **5.9** |
| One agent with Photocopy, first run | 174 min, 21.5 million, $13.62, **6.4** | 118 min, 18.9 million, $16.42, **6.6** |
| Second run | 319 min, 24.7 million, $39.69, then **5.7** | 249 min, 31.7 million, $21.48, then **6.4** |
| Third run | 195 min, 20.3 million, $10.11, then **5.9** | 158 min, 21.1 million, $17.91, then **6.1** |

There were two rounds of judging, by other reviewers each time: the marks after "then" are from the second. It saw the worlds of the second and third run, and two of the first round's again, which it marked lower. So compare marks only within a round. Tokens are nearly all of them the reading again of what an agent has read before, which costs a twentieth of new input.

Marks are out of ten, for how close a picture comes to the real place and how much it looks like a photo of it, by two reviewers who saw each world from six spots, shuffled and unnamed, beside real photos. The agents never knew the spots.

## What it says

- **The program alone gets half to three quarters of the way for nothing.** Without an agent and without a token, the rough copy in the browser is there after 14 seconds, and the full build after six or seven minutes.
- **One agent that begins with nothing does as well for less.** It wrote a small world with code of its own, for $9 to $11 a town. Photocopy saved no tokens in any run, and dollars only once, by a hair. Its worlds came a little closer to a photo, those from nothing a little closer to the place.
- **What Photocopy's agents pay for is largely silence.** An agent that hears nothing for five minutes pays for all it has read once more. On a machine without a graphics card a finished picture takes minutes, and such silences were 40 to 86 of every 100 dollars spent with Photocopy, 22 to 29 of those spent without. With none, the third run would have cost about $6.50 a town, and beginning with nothing $7 to $8. That is worked out and not measured. Their last known cause was put right after that run.
- **What the marks leave out:** the world that begins with nothing is one page for one town. What an agent writes for Photocopy is a file of words and numbers that corrects a world everybody can open, ride through, change the hour and the weather of, and go on from.

## The same request for all

The words are in [tools/cost/ask.md](../../tools/cost/ask.md), the spots in [tools/cost/spots.json](../../tools/cost/spots.json). To do it again:

    python tools/cost/draw.py cesky-krumlov worlds/try-cesky-krumlov/after --out pictures/with       # the six pictures of a world
    python tools/cost/draw.py cesky-krumlov ../alone/dist --page --out pictures/alone                 # of a page that somebody made without Photocopy
    python tools/cost/count.py ~/.claude/projects/FOLDER/SESSION.jsonl                                # what the agent spent, and how much of it for silences

What was not even: all agents ran on four cores without a graphics card, two at a time, and the machine was started anew once in the third run. Two spots in Santa Fe were moved before anybody judged, because they lay inside a building on the map. The sky over Krumlov was made the same in all of Photocopy's worlds, because the real day was overcast and the other world's was not.

## What makers of other worlds have said

These are their figures and not ours; nobody has checked them, and the places are larger than ours: whole cities to ride through.

| World | What its maker said |
|---|---|
| San Francisco, Asadbek Noyibjonov | "Made in 23.7 hours with Claude Opus 5.6 and 69 agents, most of which had one small job." ([README](https://github.com/asadbekdev/ride-around-sf)); $1,260 ([post](https://x.com/asadbek/status/2135543819357819005)) |
| London, altan tutar | more than 250 agents, over $1,000, under 24 hours ([post](https://x.com/altantutar/status/2135851152570749261)) |
| Noosa Heads, Scott Tonges | 30 hours, 13.2 billion tokens ([post](https://x.com/Tongesy/status/2135864456773292532)) |
| Singapore, Rajiv Cheriyan | "with a crew of about 50 Claude Opus 5.6 agents. Most had one small job and a name borrowed from local food" ([README](https://github.com/rajivjc/singaride)) |
| Bangkok, praneel | 68 agents, 20 hours ([post](https://x.com/praneelmkdir/status/2136263982868472102)) |
| Seoul, project7 | 36 agents, 28 hours ([post](https://x.com/heyproject7/status/2135835551534137500)) |
| Tokyo, Kunal | 30 agents, 13 hours ([post](https://x.com/kunal_twts/status/2135676978179240257)) |
| Amsterdam, Gijs | 9 agents, 7 hours ([post](https://x.com/GijsCO_/status/2136127197064921222)) |
