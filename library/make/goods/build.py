#!/usr/bin/env python3
"""Make the goods in the shop windows: `python library/make/goods/build.py OUT [grocer ...]` photographs, `pack.py` packs. README.md says more."""

from __future__ import annotations

import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import stage  # noqa: E402

import again  # noqa: E402
import dress  # noqa: E402
import eat  # noqa: E402
import fine  # noqa: E402
import fish  # noqa: E402
import food  # noqa: E402
import garden  # noqa: E402
import house  # noqa: E402
import meat  # noqa: E402
import play  # noqa: E402

PANELS = {
    "grocer": dict(low=food.grocer_low, tall=food.grocer_tall, wall=food.grocer_wall),
    "clothes": dict(full=dress.clothes_full, wall=dress.clothes_wall),
    "shoes": dict(low=dress.shoes_low, tall=dress.shoes_tall, wall=dress.shoes_wall),
    "fabrics": dict(low=dress.fabrics_low, tall=dress.fabrics_tall, wall=dress.fabrics_wall),
    "bakery": dict(low=food.bakery_low, tall=food.bakery_tall, wall=food.bakery_wall),
    "bar": dict(low=food.bar_low, tall=food.bar_tall, wall=food.bar_wall),
    "books": dict(low=house.books_low, tall=house.books_tall, wall=house.books_wall),
    "chemist": dict(low=house.chemist_low, tall=house.chemist_tall, wall=house.chemist_wall),
    "hardware": dict(low=house.hardware_low, tall=house.hardware_tall, wall=house.hardware_wall),
    "general": dict(low=house.general_low, tall=house.general_tall, wall=house.general_wall),
    "jewels": dict(low=fine.jewels_low, tall=fine.jewels_tall, wall=fine.jewels_wall),
    "electric": dict(low=fine.electric_low, tall=fine.electric_tall, wall=fine.electric_wall),
    "luggage": dict(low=dress.luggage_low, tall=dress.luggage_tall, wall=dress.luggage_wall),
    "florist": dict(low=garden.florist_low, tall=garden.florist_tall, wall=garden.florist_wall, low2=garden.florist_low2, tall2=garden.florist_tall2),
    "butcher": dict(low=meat.butcher_low, tall=meat.butcher_tall, wall=meat.butcher_wall, low2=meat.butcher_low2, tall2=meat.butcher_tall2),
    "fish": dict(low=fish.fish_low, tall=fish.fish_tall, wall=fish.fish_wall, low2=fish.fish_low2, tall2=fish.fish_tall2),
    "dining": dict(full=eat.dining_full, wall=eat.dining_wall, full2=eat.dining_full2),
    "kebab": dict(full=eat.takeaway_full, wall=eat.takeaway_wall, full2=eat.window_bar),
    "snack": dict(full=eat.window_bar, wall=eat.takeaway_wall, full2=eat.snack_full2),
    "toys": dict(low=play.toys_low, tall=play.toys_tall, wall=play.toys_wall, low2=play.toys_low2, tall2=play.toys_tall2),
}
for _kind, _panels in PANELS.items():  # a second front row for each
    for _what in ("low2", "tall2", "full2"):
        if hasattr(again, f"{_kind}_{_what}"):
            _panels[_what] = getattr(again, f"{_kind}_{_what}")

if __name__ == "__main__":
    out = Path(sys.argv[1])
    for name in sys.argv[2:] or PANELS:
        kind, _, only = name.partition(".")
        for what, lay in PANELS[kind].items():
            if only and only != what:
                continue
            t = time.time()
            stage.fresh()
            S = stage.Set(what, sum(map(ord, kind + what)))
            lay(S)
            t1 = time.time()
            S.shoot(out, f"{kind}-{what}")
            print(f"{kind}-{what}: laid out in {t1 - t:.0f} s, drawn in {time.time() - t1:.0f} s", flush=True)
