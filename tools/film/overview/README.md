# The overview film

On hold since December 25, 2026, until the site's features are settled. What is here is the kit and a first timing of 57.5 seconds; nothing in it is final.

- `cut.json`: every shot, caption, wipe and beat, by the second. Cuts fall on half seconds (120 to the minute).
- `strips.mjs`: sets the captions as strips of paper, one picture for each letter that is typed.
- `sound.py`: the photocopier that keeps time, all made by sums, over the places' own sounds (`film.mjs --sound`).
- `cut.py`: puts it together. `--stand-in` shows gray for shots not filmed yet, `--at 1,3.2` gives stills instead of the film.

      node tools/film/overview/strips.mjs tools/film/overview/cut.json STRIPS
      python tools/film/overview/sound.py tools/film/overview/cut.json --places SOUNDS --out sound.wav
      python tools/film/overview/cut.py tools/film/overview/cut.json --films FILMS --photo docs/photocopy/examples/adams-1942.jpg --strips STRIPS --sound sound.wav --out film.mp4

Not made yet: the world shots, the globe with the makers' names (`end`), and those names, which come only from the checked list.
