"""Old towns with a face of their own: Jaipur is pink, Bath is honey stone, Hoi An is yellow, and none of them looks like the country round it.

vernacular.py tells regions apart, a few hundred kilometres each. These are single towns, most of them the reason why somebody travels there, and
their streets stop at a wall or a ring road: so each is a circle of a few kilometres. A row gives the circle its mix of houses (families of
facades.py and vernacular.py, or the ones below) and names the kit that rough drafts use inside it (kits.py; it is made at the row's first spot).
A row may also lend a kit made elsewhere, where a town is built like another one nearby.

Colours are those of the wall in plain daylight, as in vernacular.py; one written twice is twice as common. (Import `facades` before this module: that
one asks vernacular.py, which asks this.)
"""

from __future__ import annotations

import functools
import math
from dataclasses import dataclass

from .facades import (ASHLAR, BRICK, CLAPBOARD, DECK, F, FRAME, HOOD, JULIET, LINTEL, NONE, RUBBLE, RUNNING, SEAM, SLAB, SLATE, STUCCO, TILE, TIMBER)

_TILES = "#a8623f #b57350 #9a5a3c #8e5238"
_GREYS = "#4a4c4e #55565a #5e5f61 #45474a"
_TERRACE = "#b9a78e #a9997f #c4b59c"

HOUSES = (
    # --- India
    F("pink haveli", "#c86a4a #c4623f #cd7757 #bf5f44 #d08468 #c86a4a", skin=STUCCO, trim="#f0e4d4 #ecdcc8", sash="#5b4030 #7a5a40 #efe4d4", accent="#5b4030 #3f8078 #4a7a6a #7a4a36", fh=3.3, gh=3.7, bay=2.3, ww=.85, wh=1.55, sill=.7, panes=(2, 2), arch=2, surround=NONE, reveal=.2, band=0, base=.2,
      cornice=(.08, .3), balcony=JULIET, balconies=.08, shops=.92, sides=.3, stain=.35, roof=_TERRACE, roof_skin=STUCCO),
    F("blue haveli", "#7ea3cf #8db0d8 #6f96c6 #9dbcdd #a9c3de #7ea3cf #d8d3c6 #c29a72", skin=STUCCO, trim="#cfdbe6 #d8c4a4", sash="#5b4030 #35608a", accent="#5b4030 #2f5f8f #35604f", fh=3.1, gh=3.3, bay=2.7, ww=.8, wh=1.35, sill=.8, panes=(2, 2), arch=1, surround=FRAME, reveal=.2, band=.3,
      cornice=(.35, .22), balcony=JULIET, balconies=.3, shops=.35, sides=.3, stain=.4, roof=_TERRACE, roof_skin=STUCCO),
    F("khedive block", "#cfbf9f #c4b392 #d9ccb2 #b8a98e #c9b69a #d2c3aa #bdb19c", skin=STUCCO, trim="#dccfb6 #c9bb9f", sash="#6a4e36 #5b4030 #7d7568", accent="#5b4634 #4a4a40 #35403a", fh=3.7, gh=4.6, bay=2.9, ww=1.15, wh=2.3, sill=.35, panes=(2, 2), arch=1, surround=HOOD, reveal=.22, shutters=.6, band=.45, base=.6,
      cornice=(.6, .7), brackets=True, balcony=JULIET, balconies=.6, ac=.35, stain=.45, shops=.85, sides=.2, roof=_TERRACE, roof_skin=STUCCO),
    F("golden haveli", "#cfa565 #c79b5a #d8b176 #c29657 #d3aa6e", skin=ASHLAR, trim="#d8b176 #cfa565", sash="#5b4030 #4a3322", accent="#5b4030 #35604f #35608a", fh=3.2, gh=3.4, bay=2.3, ww=.8, wh=1.5, sill=.6, panes=(2, 2), arch=2, surround=NONE, reveal=.26, band=0, cornice=(.08, .3),
      balcony=JULIET, balconies=.08, shops=.4, sides=.3, roof="#c4a878 #b89b6c", roof_skin=STUCCO),
    F("white haveli", "#efeae0 #ebe5d9 #f2eee5 #e6dfd0 #efeae0 #dcc9a8", skin=STUCCO, trim="#f2eee5 #e6dfd0", sash="#5b4030 #35608a", accent="#5b4030 #35608a #35604f", fh=3.2, gh=3.5, bay=2.4, ww=.85, wh=1.5, sill=.7, panes=(2, 2), arch=2, surround=NONE, reveal=.22, band=0, cornice=(.08, .3),
      balcony=JULIET, balconies=.08, shops=.55, sides=.35, stain=.35, roof=_TERRACE, roof_skin=STUCCO),
    F("bazaar house", "#d3a26c #c98a5f #dcbf8c #c4745a #b9a38c #d8cebb #8fadb2 #a9b594 #e0cfa8 #b5654a", skin=STUCCO, trim="#e6dcc8 #d3c4a8", sash="#5b4030 #7a6a58 #3f5f56", accent="#5b4030 #35604f #35608a #7a3a2c", fh=3.2, gh=3.6, bay=2.4, ww=.95, wh=1.6, sill=.6, panes=(2, 2), arch=0, surround=FRAME, reveal=.16, band=.3,
      cornice=(.35, .28), balcony=RUNNING, balconies=.55, ac=.12, shops=.92, sides=.25, stain=.6, roof=_TERRACE, roof_skin=STUCCO),
    F("ochre colonial house", "#dfb052 #d9a848 #e6bd66 #e3b85c #efe9da #ead2a0", skin=STUCCO, trim="#f2efe6 #f2efe6", sash="#efece2 #5b4030", accent="#5b4030 #6b5a44 #35604f #8a8f8c", fh=3.8, gh=4.1, bay=2.8, ww=1.05, wh=2.1, sill=.5, panes=(2, 3), arch=1, surround=FRAME, reveal=.22, shutters=.85, band=.5, base=.25,
      cornice=(.35, .35), balcony=JULIET, balconies=.35, pitched=.25, kind="hipped", pitch=.45, eaves=.35, sides=.5, stain=.2, roof=_TILES, roof_skin=TILE),
    F("goa house", "#dba83c #4f86b0 #c4563f #efe9da #6f9f76 #e0c078 #b5455a #efe9da", skin=STUCCO, trim="#f2efe6", sash="#efece2 #5b4030", accent="#f2efe6 #5b4030 #35608a", fh=3.4, gh=3.6, bay=2.6, ww=1.0, wh=1.8, sill=.6, panes=(2, 3), arch=1, surround=FRAME, reveal=.18, shutters=.6, band=.4, cornice=(.2, .25),
      balcony=JULIET, balconies=.55, pitched=1, kind="hipped", pitch=.5, eaves=.55, sides=.5, stain=.3, roof=_TILES, roof_skin=TILE),
    F("fort house", "#efeadd #ece6d6 #e6d3a0 #dcb868 #efeadd #d9cfba", skin=STUCCO, trim="#efeadd #f2efe6", sash="#5b4030 #efece2", accent="#5b4030 #35604f #4f6a5a", fh=3.6, gh=3.6, bay=3.0, ww=1.1, wh=1.75, sill=.7, panes=(2, 3), surround=FRAME, reveal=.24, shutters=.85, cornice=(.1, .2), pitched=1, kind="hipped",
      pitch=.55, eaves=.7, porch=.35, full=.8, shops=.3, sides=.5, stain=.35, roof=_TILES, roof_skin=TILE),
    # --- North Africa and the Near East
    F("ochre walk-up", "#d8b888 #cfa978 #e2c9a0 #c99f6e #e8d6b4 #d4b48a #dcc096 #c8a57c", skin=STUCCO, trim="#e6d3ae #dcc398", sash="#5b4030 #8d9194 #35604f", accent="#5b4030 #35604f #6b6e70", fh=3.05, gh=4.0, bay=3.0, ww=1.1, wh=1.35, sill=.9, panes=(2, 1), surround=NONE, reveal=.18, cornice=(.08, .2), balcony=SLAB, balconies=.3, ac=.08, shops=.6, stain=.35, sides=.3),
    F("mill town brick", "#a5593f #98513a #ad6447 #8e4c38 #b06e50 #9f5a42 #b97a5a", skin=BRICK, trim="#cbb894 #d8cbb0 #bfae8c #e6e0d0", sash="#f2efe7 #e9e4d6 #2a2a2c", accent="#1d2a3a #17261f #4f1a1a #141416", fh=3.3, gh=4.0, bay=2.25, ww=1.02, wh=1.75, sill=.75, panes=(2, 2), surround=LINTEL, band=.35, cornice=(.18, .3), pitched=.95, pitch=.72, gable=.12, eaves=.12, chimney=.95, stain=.5, roof="#4b4e54 #55575b #454a50 #5a5d62", roof_skin=SLATE),
    F("medina ochre", "#c6a97e #bd9e70 #d0b88e #b18f64 #d6c3a0 #c9ae84", skin=STUCCO, trim="#d6c19b #cbb189", sash="#5b4030 #35604f", accent="#5b4030 #6b4a30 #35604f", fh=3.2, gh=3.4, bay=4.2, ww=.65, wh=.95, sill=1.4, panes=(2, 2), arch=1, surround=NONE, reveal=.3, cornice=(.05, .2), sides=.2, shops=.5, stain=.6,
      roof="#c9b590 #b8a47e", roof_skin=STUCCO),
    F("white and blue house", "#f1efe9 #efece5 #f3f1ec", skin=STUCCO, trim="#f1efe9 #2f73b5", sash="#2f73b5 #2a68a8", accent="#2f73b5 #2a68a8 #3a80c0", fh=3.0, gh=3.2, bay=3.2, ww=.85, wh=1.2, sill=.9, panes=(2, 2), arch=1, surround=NONE, reveal=.26, shutters=.6, cornice=(.05, .15), balcony=JULIET, balconies=.35, sides=.3,
      roof="#e6e2d8 #dcd6c8", roof_skin=STUCCO),
    F("holy city stone", "#d3c19c #cab790 #dccba9 #c4b088 #d8c7a2", skin=ASHLAR, trim="#dccba9 #cab790", sash="#5b4030 #35604f #6f8f9a", accent="#35604f #3f7a8a #5b4030", fh=3.3, gh=3.6, bay=3.1, ww=.9, wh=1.45, sill=.8, panes=(2, 2), arch=2, surround=LINTEL, reveal=.3, cornice=(.08, .15), sides=.4, shops=.5,
      roof="#cdbd9c #c0b08e", roof_skin=STUCCO),
    F("mountain city stone", "#cda869 #c49d5e #d6b479 #bb9558", skin=ASHLAR, trim="#d9bb84 #cda869", sash="#5b4030 #efece2", accent="#5b4030 #35604f", fh=3.4, gh=3.5, bay=3.0, ww=.9, wh=1.6, sill=.7, panes=(2, 2), arch=2, surround=FRAME, reveal=.28, band=.4, cornice=(.12, .2), sides=.5, shops=.4,
      roof="#c4ab80 #b89f74", roof_skin=STUCCO),
    F("buff brick house", "#c8ac7e #bfa274 #d1b78c #b99b6d", skin=BRICK, trim="#d1b78c #c8ac7e", sash="#5b4030 #7a5a40", accent="#5b4030 #35608a #3f6f8a", fh=3.2, gh=3.6, bay=2.9, ww=1.1, wh=1.5, sill=.7, panes=(2, 2), arch=1, surround=LINTEL, reveal=.18, band=.3, cornice=(.1, .25), shops=.6, sides=.3, ac=.1,
      roof="#c4ad86 #b39c76", roof_skin=STUCCO),
    # (what bankers and merchants built on the Grande Rue de Pera after the fire of 1870: Paris and Vienna on lots of seven metres)
    F("pera house", "#cfc4b0 #d8cdb8 #bfae95 #d6bda0 #b9a68c #c9a893 #dcd6c8 #b7b0a2", skin=STUCCO, trim="#e0d7c4 #cfc4b0", sash="#5b4030 #efeadd #3a3f3c", accent="#3f3a34 #35503c #5b4030", fh=3.7, gh=4.8, bay=2.2, ww=1.15, wh=2.3, sill=.4, panes=(2, 3), surround=HOOD,
      reveal=.22, band=.8, base=.8, cornice=(.55, .7), brackets=True, projecting=.35, balcony=JULIET, balconies=.7, pitched=.3, kind="hipped", pitch=.4, eaves=.15, shops=.95, sides=.25, stain=.35, roof="#a5674a #8a5240 #8d8a84", roof_skin=TILE),
    # --- Britain
    F("bath stone terrace", "#d3b984 #cbb07a #dcc594 #c2a873 #d6be8c", skin=ASHLAR, trim="#dcc594 #d3b984", sash="#f2efe7", accent="#141416 #1d2a3a #17261f #4f1a1a", fh=3.3, gh=3.6, bay=2.1, ww=1.0, wh=1.95, sill=.6, panes=(3, 4), surround=FRAME, reveal=.16, band=.5, base=.4, cornice=(.35, .4), pitched=.9, pitch=.75,
      eaves=.08, chimney=.95, thick=.09, shops=.35, sides=.3, roof="#4b4e54 #55575b #5d5f66", roof_skin=SLATE),
    # --- Scotland builds in the stone below it: gray and honey sandstone in the east, red and blond in the west, granite in the northeast
    F("craigleith tenement", "#9d9384 #8b8478 #a99c86 #7c756b #b3a68e #948b7c #857c6d", skin=ASHLAR, trim="#b3a68e #a0968a", sash="#f2efe7 #f2efe7 #3a3f3c", accent="#1d2a3a #17261f #4f1a1a #141416 #35608a", fh=3.2, gh=3.7, bay=2.4, ww=1.0, wh=1.85, sill=.65, panes=(2, 2), surround=FRAME, reveal=.18, band=.3, cornice=(.3, .3),
      pitched=1, pitch=.9, eaves=.08, knee=.2, projecting=.15, chimney=.98, gable=.25, thick=.09, shops=.75, sides=.35, stain=.45, roof="#4b4e54 #55575b #43464b", roof_skin=SLATE),
    F("new town terrace", "#a2988a #b1a48c #968d7f #bbae95 #a99f90", skin=ASHLAR, trim="#b6a98f #a79c8b", sash="#f2efe7", accent="#141416 #1d2a3a #17261f #4f1a1a", fh=3.6, gh=3.9, bay=2.5, ww=1.05, wh=2.15, sill=.5, panes=(3, 4), surround=FRAME, reveal=.18, band=.6, base=.5, cornice=(.4, .5), pitched=.9, pitch=.6,
      eaves=.08, chimney=.95, thick=.09, shops=.4, sides=.3, stain=.35, roof="#4b4e54 #55575b #5d5f66", roof_skin=SLATE),
    F("glasgow tenement", "#a4614a #96533f #b4745a #b8a582 #c4b28e #ab9877", skin=ASHLAR, trim="#b8a582 #a4614a", sash="#f2efe7 #3a3f3c", accent="#1d2a3a #17261f #4f1a1a", fh=3.5, gh=3.8, bay=2.5, ww=1.1, wh=2.0, sill=.65, panes=(1, 2), surround=FRAME, reveal=.18, band=.4, cornice=(.35, .4), pitched=.85, pitch=.7, eaves=.1,
      projecting=.5, chimney=.95, thick=.09, shops=.6, sides=.3, stain=.35, roof="#4b4e54 #55575b", roof_skin=SLATE),
    F("granite terrace", "#9b9d9c #8b8e90 #a8a9a6 #7f8285 #b1b0aa", skin=ASHLAR, trim="#b1b0aa #a8a9a6", sash="#f2efe7", accent="#1d2a3a #17261f #4f1a1a", fh=3.2, gh=3.5, bay=2.6, ww=1.05, wh=1.85, sill=.65, panes=(1, 2), surround=FRAME, reveal=.18, band=.2, cornice=(.25, .25), pitched=1, pitch=.8, eaves=.1, knee=.2,
      chimney=.95, gable=.1, thick=.09, shops=.5, sides=.3, roof="#4b4e54 #55575b", roof_skin=SLATE),
    # --- the harbours of the north
    F("hanse house", "#c98048 #d9ab48 #b5442f #93a588 #e6dcc6 #8d949a #cf9a80 #e0cc94 #a83f34 #c0ad8c #d08a3a", skin=STUCCO, trim="#efe6d2 #e0d2b4", sash="#efeadd #4a3a2c", accent="#4a3a2c #2f4a3a #5b231d", fh=3.0, gh=3.7, bay=1.75, ww=.95, wh=1.75, sill=.65, panes=(2, 3), surround=FRAME, reveal=.12, band=.5, base=.3, cornice=(.2, .3),
      pitched=1, pitch=1.25, eaves=.1, gable=.95, shops=.6, stoop=.06, sides=.2, roof="#8a4f3c #7d4634 #94594a #6f4238", roof_skin=TILE),
    F("gamla stan house", "#c98a42 #bf6f3c #d6a44c #b0543a #dfc084 #c97f4a #d8b06a #c4614a", skin=STUCCO, trim="#d9c39a #cdb48a", sash="#efeadd #5b3b2c", accent="#3f5a4a #5b3b2c #4a3a2c", fh=3.1, gh=3.6, bay=2.0, ww=.95, wh=1.6, sill=.75, panes=(2, 3), surround=FRAME, reveal=.1, base=.25, cornice=(.15, .2), pitched=1, pitch=.85,
      eaves=.15, gable=.35, chimney=.7, shops=.6, sides=.2, roof="#7d4634 #4b4e54 #6b4a40", roof_skin=TILE),
    F("canalside north", "#d6a03e #3f6d95 #b0483a #e6dcc4 #7a9a80 #c97a4a #dfc48c #8f3a34 #b9c4c6", skin=STUCCO, trim="#efece2", sash="#f2efe7", accent="#22303f #2f4a3a #5b231d", fh=2.9, gh=3.3, bay=1.8, ww=.95, wh=1.6, sill=.7, panes=(2, 3), surround=FRAME, reveal=.07, base=.2, cornice=(.15, .2), pitched=1, pitch=1.0,
      eaves=.12, gable=.12, chimney=.8, shops=.6, sides=.2, roof="#9a5a48 #8a4a38 #a5674c", roof_skin=TILE),
    F("wharf house", "#a5432f #c98a3c #e6dcc4 #b5523a #efe9da #d6a04c #8f3a2c", skin=CLAPBOARD, trim="#efe9da #e6dcc4", sash="#f2efe7", accent="#2f4a3a #5b231d #22303f", fh=2.8, gh=3.1, bay=1.9, ww=.9, wh=1.35, sill=.8, panes=(2, 3), surround=FRAME, reveal=.06, cornice=(0, 0), pitched=1, pitch=1.05, eaves=.3, gable=1, corners=.14,
      shops=.6, sides=.1, roof="#8a4a38 #55585a #7d4634", roof_skin=TILE),
    # --- France, Spain and the south
    # (the hill villages of the Luberon and the Alpilles: gray and cream limestone out of the hill itself, laid dry or pointed with lime, under pale canal tiles)
    F("luberon stone", "#c6baa0 #bbae92 #d0c5ab #b1a68c #cabd9f #bdb29a", skin=RUBBLE, trim="#d6ccb4 #cbbfa4", sash="#e8e2d2 #8fa3a0 #7a6a55", accent="#8fa3a0 #7f9aa8 #9aa88a #a5b0a8 #7a6a55", fh=2.8, gh=3.0, bay=3.1, ww=.9, wh=1.35, sill=.8, panes=(2, 3), surround=LINTEL, reveal=.28, shutters=.8,
      cornice=(.12, .15), pitched=.97, pitch=.32, eaves=.25, gable=.1, chimney=.6, shops=.45, thick=.09, roof="#b8946e #a8825c #c4a27c #b08a66", roof_skin=TILE),
    F("perigord house", "#c9aa70 #bf9f64 #d3b681 #b5965e #d9c08e", skin=RUBBLE, trim="#d9c08e #d3b681", sash="#efe9da #6f5a44 #8f958f", accent="#6f5a44 #5f6f66 #7a4a38 #8f958f", fh=2.9, gh=3.2, bay=2.7, ww=.95, wh=1.5, sill=.7, panes=(2, 3), surround=LINTEL, reveal=.24, shutters=.7, cornice=(.08, .1), pitched=1, pitch=1.15, eaves=.2,
      gable=.35, chimney=.7, shops=.5, sides=.3, roof="#7d6a54 #8a7358 #6f5f4c", roof_skin=SLATE),
    F("sevillian house", "#f0ece2 #efe9da #dcae55 #c4603f #f0ece2 #e6cf9c", skin=STUCCO, trim="#d8a23f #d8a23f #f0ece2 #b5523a", sash="#5b4030 #35503c", accent="#35503c #5b4030", fh=3.3, gh=3.7, bay=2.5, ww=1.0, wh=2.0, sill=.15, panes=(2, 3), surround=FRAME, reveal=.18, band=.35, base=.3, cornice=(.2, .25), balcony=JULIET, balconies=.9,
      pitched=.45, pitch=.35, eaves=.2, shops=.5, sides=.3, roof="#a8623f #b57350 #c49a7a", roof_skin=TILE),
    F("golden stone town", "#d0a05c #c89654 #d9ad6c #c08d4c", skin=ASHLAR, trim="#d9ad6c #d0a05c", sash="#efe9da #5b4030", accent="#5b4030 #35503c", fh=3.4, gh=3.9, bay=2.5, ww=1.05, wh=2.0, sill=.3, panes=(2, 3), surround=FRAME, reveal=.2, band=.4, cornice=(.3, .35), balcony=JULIET, balconies=.85, pitched=.85, pitch=.36, eaves=.3,
      shops=.6, sides=.3, roof=_TILES, roof_skin=TILE),
    F("toledan house", "#b08a62 #a57e58 #bd9a72 #a8764f #c4a57c", skin=BRICK, trim="#c4a57c #bd9a72", sash="#5b4030 #4a3a2c", accent="#5b4030 #4a3322", fh=3.1, gh=3.5, bay=2.7, ww=.95, wh=1.75, sill=.4, panes=(2, 3), surround=LINTEL, reveal=.24, cornice=(.12, .2), balcony=JULIET, balconies=.75, pitched=.9, pitch=.36, eaves=.4,
      shops=.45, sides=.3, roof=_TILES, roof_skin=TILE),
    F("maltese house", "#d4bb8a #cab07d #ddc79a #c4a873 #d8c190", skin=ASHLAR, trim="#ddc79a #d4bb8a", sash="#35604f #5b4030 #efece2", accent="#2f5a46 #7a2a26 #22508a #2f6a5a #5b4030", fh=3.5, gh=3.7, bay=2.6, ww=.95, wh=1.95, sill=.3, panes=(2, 3), surround=FRAME, reveal=.2, band=.3, cornice=(.25, .3), balcony=TIMBER, balconies=.85,
      shops=.35, sides=.3, roof="#d3c3a0 #c6b592", roof_skin=STUCCO),
    F("neapolitan house", "#d9a865 #c98a5e #b8604a #e0c89a #d8cdb4 #cfae82 #b9af9c #dcb682 #c47a5a", skin=STUCCO, trim="#d8cfba #b9b2a4 #9a948a", sash="#5b4a3a #8a8478 #e6e0d2", accent="#4a5a48 #5a4636 #6b5a48 #7a7468", fh=3.7, gh=4.6, bay=2.7, ww=1.1, wh=2.45, sill=.08, panes=(2, 3), surround=FRAME, reveal=.2, shutters=.35, band=.3, cornice=(.35, .4), pitched=.35, kind="hipped", pitch=.33,
      balcony=JULIET, balconies=.92, shops=.8, sides=.3, eaves=.2, roof="#a5674a #9a5a40 #b07a5c #8d8a84", roof_skin=TILE),
    F("sienese house", "#bd8a66 #b8825e #c49470 #b07a56 #c79c7c #b58c68", skin=BRICK, trim="#a89680 #b5a48e #9c8570", sash="#5b4030 #6f5a44", accent="#35503c #4a3a2c #3f5a48", fh=3.3, gh=3.8, bay=2.7, ww=1.0, wh=1.75, sill=.75, panes=(2, 2), arch=1, surround=NONE, reveal=.1, shutters=.8, cornice=(.15, .15), pitched=.95, pitch=.33, eaves=.7,
      shops=.55, sides=.35, roof="#a5674a #9a5a40 #b07a5c", roof_skin=TILE),
    F("bolognese house", "#c4683f #b8573a #cf8448 #cc7850 #d9a25c #bf6244 #dcb27a", skin=STUCCO, trim="#d9bd92 #cda87a", sash="#5b4030 #6f5a44", accent="#35503c #5b4030 #6b3a28", fh=3.4, gh=4.3, bay=2.7, ww=1.0, wh=1.85, sill=.7, panes=(2, 2), surround=FRAME, reveal=.18, shutters=.9, band=.5, cornice=(.35, .3), brackets=True, pitched=.95,
      pitch=.33, eaves=.6, shops=.75, sides=.35, roof=_TILES, roof_skin=TILE),
    F("aegean white", "#f1efe9 #efece5 #f3f1ec #f1efe9", skin=STUCCO, trim="#f1efe9 #e6e2d8", sash="#2f6aa0 #efece2 #5b4030", accent="#2f6aa0 #35608a #5b4030 #6f8f86", fh=2.9, gh=3.0, bay=3.1, ww=.95, wh=1.25, sill=.85, panes=(2, 2), surround=NONE, reveal=.24, shutters=.5, cornice=(0, .1), sides=.5, porch=.2, shops=.25,
      roof="#e6e2d8 #dcd6c8", roof_skin=STUCCO),
    # --- China, Tibet, Korea, Vietnam
    F("bank street house", "#8d8a84 #827f79 #979389 #787570", skin=BRICK, trim="#6b4a34 #4a3322", sash="#5b3a28 #4a3322", accent="#5b2a20 #4a3322", fh=3.0, gh=3.3, bay=2.7, ww=1.5, wh=1.6, sill=.75, panes=(4, 3), surround=NONE, reveal=.12, cornice=(0, 0), pitched=1, pitch=.62, eaves=.5, gable=0, sides=.05, thick=.09, shops=.75,
      roof=_GREYS, roof_skin=TILE),
    F("snow mountain house", "#6b4a34 #7a5640 #5b3f2e #a59a86 #8d8474", skin=DECK, trim="#4a3322 #5b3b2a", sash="#4a3322 #5b3b2a", accent="#5b2a20 #4a3322", fh=2.8, gh=3.0, bay=2.2, ww=1.4, wh=1.4, sill=.7, panes=(4, 3), surround=FRAME, reveal=.08, cornice=(0, 0), pitched=1, pitch=.55, eaves=.8, gable=.25, thick=.1, boards=(0, .1), shops=.7,
      sides=.05, roof=_GREYS, roof_skin=TILE),
    F("lhasa house", "#efebe1 #ece6d8 #f1eee6 #e3dac6 #efebe1", skin=STUCCO, trim="#2f2824 #241f1c", sash="#7a3a2a #5b4030 #c9a050", accent="#7a2a22 #5b231d #c9a050", fh=3.0, gh=3.2, bay=2.9, ww=1.25, wh=1.5, sill=.7, panes=(3, 3), surround=FRAME, reveal=.22, band=.3, cornice=(.2, .35), shops=.6, sides=.4,
      roof="#a99a84 #998a74", roof_skin=STUCCO),
    F("hanok", "#e6e0d2 #dfd8c8 #ebe6da #d8cfbc", skin=STUCCO, trim="#5b4030 #6b4a34 #4a3628", sash="#6b4a34 #e6dfcc", accent="#5b4030 #4a3628", fh=2.7, gh=2.9, bay=2.4, ww=1.4, wh=1.3, sill=.8, panes=(4, 4), surround=FRAME, reveal=.07, cornice=(0, 0), frame=1, pitched=1, pitch=.6, eaves=1.05, gable=0, thick=.16, sides=.1,
      shops=.3, roof="#4a4c50 #55575b #3f4145", roof_skin=TILE),
    F("yellow shophouse", "#dfa632 #daa02e #e4b144 #d99b2c #cf9330 #e3ba62 #dfa632 #8fa4cc", skin=STUCCO, trim="#e6c67c #dcac50 #efe6d2", sash="#5b3b28 #6b4a30", accent="#5b3b28 #4a3322 #3f8fb5 #35604f", fh=3.0, gh=3.3, bay=2.2, ww=1.1, wh=1.6, sill=.6, panes=(2, 2), surround=NONE, reveal=.14, shutters=.8, band=.3, cornice=(.05, .12), pitched=1, pitch=.6, eaves=.6,
      gable=0, balcony=TIMBER, balconies=.5, shops=.92, sides=.1, stain=.5, roof="#7a5a48 #6b5040 #85634f #5f4a3e", roof_skin=TILE),
    # --- Africa's coasts
    F("cape malay house", "#5f9fc0 #d9628a #8abf6a #e6a03c #7a5fa8 #e6d25a #4fae9a #d9503f #efe9da #f08a5c", skin=STUCCO, trim="#f2efe6", sash="#f2efe6 #5b4030", accent="#5b4030 #f2efe6 #22405f", fh=3.4, gh=3.5, bay=2.6, ww=1.05, wh=1.75, sill=.7, panes=(3, 4), surround=NONE, reveal=.14, shutters=.2, cornice=(.18, .4), stoop=.5, sides=.2,
      roof="#a4a8ab #8f9496", roof_skin=SEAM),
    # --- the Americas
    F("spanish main house", "#5a9fb8 #e0b04c #db8468 #87b898 #efe6d2 #c95f4a #e6c98a #8fa8d0 #efe6d2 #d98aa0", skin=STUCCO, trim="#f2efe6", sash="#f2efe6 #5b4030", accent="#5b4030 #35604f #22405f #6b2a22", fh=3.8, gh=4.2, bay=2.7, ww=1.1, wh=2.3, sill=.15, panes=(2, 3), surround=FRAME, reveal=.24, band=.4, base=.2, cornice=(.3, .35),
      balcony=TIMBER, balconies=.85, pitched=.4, pitch=.4, eaves=.35, shops=.5, sides=.2, roof="#a8623f #b57350 #b9a78e", roof_skin=TILE),
    F("silver town house", "#c4633c #d0803e #b04a36 #dba448 #c97a5a #8fa870 #5f8fa8 #e0c48a #a8443a #d99a8a", skin=STUCCO, trim="#d9c3a0 #e6d6b8 #c9a888", sash="#5b4030 #4a3322", accent="#5b4030 #4a3322 #35604f", fh=3.5, gh=3.8, bay=2.6, ww=1.0, wh=1.95, sill=.35, panes=(2, 3), surround=FRAME, reveal=.24, base=.35, cornice=(.2, .3),
      balcony=JULIET, balconies=.7, shops=.45, sides=.35, roof="#b59a80 #a88a6e #c4a88c", roof_skin=STUCCO),
    F("inca town house", "#eeeae0 #ebe5d8 #f0ece3 #e6dcc6 #eeeae0", skin=STUCCO, trim="#8a7d6c #7a6e60 #eeeae0", sash="#2f5f93 #5b4030 #35604f", accent="#2f5f93 #2a5588 #5b4030 #35604f", fh=3.1, gh=3.5, bay=2.7, ww=1.0, wh=1.6, sill=.5, panes=(2, 3), surround=NONE, reveal=.26, dado=(0, 1.3, 1.8, 0, 2.4), cornice=(0, 0), pitched=1, pitch=.45, eaves=.7, gable=.1,
      balcony=TIMBER, balconies=.7, shops=.6, sides=.15, roof=_TILES, roof_skin=TILE),
    # (Quito and Cuenca rebuilt their fronts around 1900 for the railway's Europe: taller floors, moulded frames and cornices, and a color on every other one)
    F("quito town house", "#efebe1 #ebe5d8 #efebe1 #eeeae0 #e9e3d6 #f0ece3 #e6d09a #d9b39a #b9c9d3 #d8cdb8", skin=STUCCO, trim="#f2efe6 #e9e3d5", sash="#5b4030 #35608a #efece2", accent="#2f5f93 #5b4030 #35604f #4a3322", fh=3.6, gh=4.0, bay=2.5, ww=1.05, wh=2.2, sill=.2, panes=(2, 3), surround=FRAME, reveal=.22, band=.3, base=1.1, cornice=(.5, .4), pitched=1, pitch=.42, eaves=.75, gable=.05,
      balcony=JULIET, balconies=.65, shops=.7, sides=.15, stain=.2, roof=_TILES, roof_skin=TILE),
    F("sillar house", "#e9e4d8 #e2dccd #efebe1 #d9d1c0 #ece6da #e4ddcf #f0ece4 #ddd5c6 #e9e4d8 #e2dccd #efebe1 #d2906f #9db0bf", skin=ASHLAR, trim="#efebe1 #e2dccd", sash="#5b4030 #35604f", accent="#5b4030 #35604f #22508a", fh=3.8, gh=4.2, bay=2.8, ww=1.05, wh=2.1, sill=.3, panes=(2, 3), arch=1, surround=FRAME, reveal=.28, cornice=(.3, .4), balcony=JULIET, balconies=.6, shops=.6, sides=.2,
      roof="#cfc8b8 #bdb6a6", roof_skin=STUCCO),
    F("antillean gable house", "#d99a3c #5fa0b0 #c4553f #e6c65a #6fa87a #d98a9a #e6b070 #4f7fa8", skin=STUCCO, trim="#f2efe6", sash="#f2efe6", accent="#35604f #f2efe6 #22405f", fh=3.4, gh=3.8, bay=2.0, ww=1.0, wh=1.75, sill=.65, panes=(2, 3), surround=FRAME, reveal=.16, shutters=.6, band=.4, cornice=(.25, .3), pitched=1, pitch=1.0,
      eaves=.1, gable=.8, shops=.65, sides=.3, roof=_TILES, roof_skin=TILE),
    F("quebec stone house", "#928c80 #878176 #a59f92 #e3ddd0 #9b9488 #7d776c", skin=RUBBLE, trim="#efece2 #e6e1d4", sash="#f2efe7", accent="#7a2a22 #22405f #2f5a46 #1f1f21", fh=2.9, gh=3.2, bay=2.5, ww=1.0, wh=1.65, sill=.7, panes=(2, 4), surround=FRAME, reveal=.2, shutters=.25, cornice=(.15, .2), pitched=1, pitch=1.15, eaves=.35,
      chimney=.9, shops=.55, sides=.4, roof="#8a3a32 #3f7f6f #55585a #7d4a40 #8f9496", roof_skin=SEAM),
    # (the Vieux Carre after its fires: plastered brick to the pavement, French doors with green shutters on every floor, and galleries of cast iron over the walk)
    F("creole townhouse", "#c9a47a #b56a50 #d8cdb0 #a9b09a #c98f70 #e6dcc4 #9a5f4c #bfae8c #d9b98a #a87f6a #cfd0c0", skin=STUCCO, trim="#efece2 #e2dccb", sash="#efece2", accent="#1f3a2c #24483a #17261f #22405f #3a2a20", fh=3.6, gh=4.1, bay=1.95, ww=1.05, wh=2.5, sill=.05, panes=(2, 4), surround=LINTEL,
      reveal=.16, shutters=.95, cornice=(.3, .5), pitched=.7, pitch=.55, eaves=.25, gable=.5, chimney=.7, gallery=1.9, shops=.55, stain=.4, sides=.12, roof="#6b6660 #55524e #7a5a4a", roof_skin=SLATE),
    # (the shopping streets that American towns from Berkeley to Tacoma built between the railroad and the war: three to eight floors with wide windows)
    F("downtown brick", "#8f4f3b #a0614a #7d4636 #b08a68 #c19a74 #94563f", skin=BRICK, trim="#dccfb4 #cdbb99 #e2d9c6", sash="#2b2f30 #4a4038 #e2dfd5", fh=3.7, gh=4.7, bay=2.7, ww=1.65, wh=2.0, sill=.75, panes=(2, 2), surround=LINTEL, reveal=.2, band=.5,
      cornice=(.5, .75), brackets=True, shops=.92, sides=.3, roof="#8d8a84 #a8a59e #75736f"),
    # (what the towns of the Sonoran desert put up between 1890 and 1960: one floor or two, plastered in sand and cream or of burnt adobe, a parapet and nothing over it)
    F("desert storefront", "#e2d3b8 #d8c2a0 #cfae88 #efe6d6 #c99a78 #e6d9c4 #b98563 #dccbb0", skin=STUCCO, trim="#efe6d6 #b98563 #8a6a52", sash="#3a3f3c #5b4030 #cfd2cf", accent="#2f6f73 #7a3a2c #3a3f3c", fh=3.4, gh=4.3, bay=3.4, ww=1.3, wh=1.35, sill=.95, panes=(2, 1), surround=NONE, reveal=.24,
      cornice=(.05, .3), shops=.95, sides=.25, ac=0, stain=.12, roof="#dcd8ce #cfcabf"),
    F("terracotta block", "#dccfb4 #cdbb99 #e2d9c6 #c7ad8b #d5c2a0 #cfc6b6", skin=STUCCO, trim="#e9e1cf #dccfb4", sash="#2b2f30 #4a4038", fh=3.7, gh=4.9, bay=2.9, ww=1.95, wh=2.1, sill=.7, panes=(3, 2), surround=FRAME, reveal=.24, band=.7, base=.6,
      cornice=(.6, .85), brackets=True, shops=.92, sides=.3, roof="#8d8a84 #a8a59e #75736f"),
    F("london stucco", "#efe9da #f2eee2 #ebe4d2 #efe9da #f4f1e8 #e6dfcd", skin=STUCCO, trim="#f4f1e8 #efe9da", sash="#f2efe7", accent="#1a1a1c #17261f #1d2a3a #4f1a1a", fh=3.5, gh=3.9, bay=2.3, ww=1.05, wh=2.15, sill=.45, panes=(2, 3), surround=FRAME, reveal=.16, band=.8, base=.9,
      cornice=(.45, .6), brackets=True, balcony=RUNNING, balconies=.7, porch=.8, pitched=.55, kind="mansard", pitch=.7, eaves=.05, chimney=.95, shops=.12, stain=.15, roof="#4b4e54 #55575b #3f4145", roof_skin=SLATE),
    # (Lübeck, Stralsund, Wismar, Lüneburg: gables of dark red brick up in steps, some whitewashed or plastered since)
    F("hanse brick house", "#8a4334 #7c3b2e #97503c #6f362b #a05a44 #8d4a3a #ddd5c2 #7a4032 #cfc3a8", skin=BRICK, trim="#8a4a3a #d8cfba #6f3a2e", sash="#efeadd #e6e0d0 #2f4a3a", accent="#2f4a3a #4a3a2c #1d2a3a #5b231d", fh=3.1, gh=3.8, bay=1.9, ww=.98, wh=1.7, sill=.7, panes=(2, 3), arch=1, surround=NONE, reveal=.16, band=.2, base=.25, cornice=(.12, .2),
      pitched=1, pitch=1.3, eaves=.1, gable=.9, shops=.6, stoop=.06, sides=.2, stain=.2, roof="#8a4f3c #7d4634 #94594a #6f4238", roof_skin=TILE),
    # (what Brussels built from 1840 to 1914, plot after plot of six metres: three windows across, tall below and lower above, a cornice of painted wood on brackets; plastered in cream, or brick with bands of bluestone and lime)
    # (Long Street, Kloof Street, Woodstock: plastered shops of the 1890s with a moulded parapet, a verandah of iron on posts over the pavement, and a roof of corrugated iron behind)
    F("cape victorian", "#efece2 #e6dfcf #d9c9a8 #c9d3d3 #e8d3c0 #d3b98a #b7c4b0 #f1efe8 #c98f7a #dcdcd6", skin=STUCCO, trim="#f4f2ea #efece2", sash="#f4f2ea #2f4a3a #5a3b2a", accent="#2f4a3a #2a3f55 #6b2a24 #22303f", fh=3.4, gh=3.7, bay=2.5, ww=1.0, wh=2.0, sill=.5, panes=(2, 2), surround=HOOD, reveal=.15, band=.5, base=.4,
      cornice=(.28, .75), balcony=RUNNING, balconies=.6, chimney=.4, shops=.8, sides=.1, stain=.1, roof="#8f9496 #7d3f34 #5f6f66 #a3a5a3", roof_skin=SEAM),
    F("brussels house", "#e9e4d8 #e2dccb #ddd6c6 #efece4 #d3c8b2 #c9bfae #e6ddc8", skin=STUCCO, trim="#efeae0 #e2dccb", sash="#f1eee6 #5a3b2a #2e3a35", accent="#2b2320 #1f3a30 #3a1c18", fh=3.5, gh=3.7, bay=2.0, ww=1.05, wh=2.15, sill=.45, panes=(2, 2), surround=HOOD, reveal=.16, band=.5, base=.8,
      cornice=(.32, .3), balcony=JULIET, balconies=.35, pitched=.95, pitch=.95, gable=0, dormers=3.0, projecting=.3, eaves=.2, chimney=.7, shops=.5, sides=.15, stain=.2, roof="#4b4e54 #55575b #43464c #5a5a5c #6a4a40", roof_skin=SLATE),
    F("brussels brick", "#9b5a44 #8a4a38 #b9845f #c2a27c #7d4336 #a86a50 #d8d0be", skin=BRICK, trim="#d9d2c2 #cfc6b4 #8d9294", sash="#f1eee6 #5a3b2a #2e3a35", accent="#2b2320 #1f3a30 #3a1c18", fh=3.4, gh=3.7, bay=2.0, ww=1.08, wh=2.05, sill=.5, panes=(2, 2), arch=1, surround=LINTEL, reveal=.18, band=.8, base=.9,
      cornice=(.3, .3), balcony=JULIET, balconies=.4, pitched=.95, pitch=.95, gable=0, dormers=3.0, projecting=.3, eaves=.2, chimney=.7, shops=.5, sides=.15, stain=.2, roof="#4b4e54 #55575b #43464c #5a5a5c #6a4a40", roof_skin=SLATE),
    # (the houses of the guilds round the great squares of Brabant and Flanders, most of them put up again after 1695: narrow, of pale sandstone, an order of pilasters to each floor, hardly any wall between them but glass, a scrolled gable, gilding)
    F("guild house", "#d9cfb8 #cfc4aa #e0d8c4 #c8bb9f #d4c7ab #ddd2bd", skin=ASHLAR, trim="#d9d2c3 #cdc5b5 #e0dace #d6c7a4", sash="#3b2f28 #efe9dc #2b3a34", accent="#2b2320 #1f3a30 #5a1f1c", fh=3.6, gh=4.2, bay=1.75, ww=1.22, wh=2.45, sill=.55, panes=(2, 4), surround=NONE, reveal=.14, band=.2, base=.6,
      cornice=(.2, .3), pitched=1, pitch=1.25, eaves=.05, gable=1, chimney=.6, shops=.8, sides=.15, stain=.15, roof="#8a4f3c #6f4238 #55575b", roof_skin=TILE),
    # (Antwerp's stand on narrower lots, a floor or two higher, and are more glass than stone)
    F("guild house of antwerp", "#d0cfcc #b8a997 #c6bfb2 #cdc3ae #b5aa98 #d6d0c2", skin=ASHLAR, trim="#cfccc4 #c2beb4 #d8d5cd #c9c3b6 #d3cfc6 #d9c9a2", sash="#3b2f28 #efe9dc #2b3a34", accent="#2b2320 #1f3a30 #5a1f1c", fh=3.15, gh=4.1, bay=1.5, ww=1.14, wh=2.35, sill=.55, panes=(2, 4), surround=NONE, reveal=.14, band=.2, base=.6,
      cornice=(.2, .3), pitched=1, pitch=1.25, eaves=.05, gable=1, chimney=.6, shops=.8, sides=.15, stain=.15, roof="#8a4f3c #6f4238 #55575b", roof_skin=TILE),
    # (and two of seven in red brick, with every band and frame of stone)
    F("guild house in brick", "#a3604b #96543f #ab6a54 #8f5442", skin=BRICK, trim="#d8d2c4 #cbc4b4 #ddd8cc", sash="#3b2f28 #efe9dc #2b3a34", accent="#2b2320 #1f3a30 #5a1f1c", fh=3.15, gh=4.1, bay=1.5, ww=1.14, wh=2.35, sill=.55, panes=(2, 4), surround=NONE, reveal=.14, band=.2, base=.6,
      cornice=(.2, .3), pitched=1, pitch=1.25, eaves=.05, gable=1, chimney=.6, shops=.8, sides=.15, stain=.15, roof="#8a4f3c #6f4238 #55575b", roof_skin=TILE),
    # (the streetcar streets of Portland and Seattle: one or two floors of boards or plaster behind a flat false front, painted again by every shop)
    F("west storefront", "#c9c4b4 #6f827e #3a464c #b8a07a #8a5a44 #dcd6c8 #5d6b58 #a04c3c #2f3436 #d0b070", skin=CLAPBOARD, trim="#efeadd #2f3436 #d9d2c2", sash="#f0ece1 #26292b #4a3a2c", accent="#26292b #7a2f24 #2f4a42", fh=3.3, gh=4.2, bay=2.7, ww=1.25, wh=1.55, sill=.8, panes=(1, 2), surround=FRAME, reveal=.1, band=.15,
      cornice=(.25, .45), shops=.95, sides=.3, ac=.05, stain=.12, roof="#8d8a84 #a8a59e #75736f"),
    # (every other old tenement of Manhattan has been painted once, and wears its fire escape in the same color or in black)
    F("painted tenement", "#e2dccb #c9c2b2 #a9a59a #b98a5e #cdb48a #6b6f70 #3a3a3a #b7604a #d8cdb6", skin=BRICK, trim="#e6dfcf #b7a184 #55524c #c9b998", sash="#e8e5dc #2a2f2c #4a4038", fh=3.15, gh=3.8, bay=2.1, ww=.98, wh=1.75, sill=.75, surround=HOOD, reveal=.11, band=.4, cornice=(.6, .9), brackets=True, escape=.95, ac=.22,
      shops=.7, stain=.3, roof="#8d8a84 #a8a59e #bdbab3 #5e5c5a"),
)


@dataclass(frozen=True)
class Old:
    kit: str
    spots: tuple  # latitude, longitude, how many kilometres round it; the kit is made at the first
    kind: str = "town"
    name: str = ""  # with houses of its own, else they are the region's
    low: str = ""
    high: str = ""
    plot: float = 0.0
    most: float = 4.0
    core: bool = False  # the middle of a big city, which is not old and has towers: it has its own kit and houses, and no other rule for old towns counts there

    @property
    def boxes(self) -> tuple:
        out = []
        for la, lo, km in self.spots:
            b = km / 111.2
            out.append((la - b, la + b, lo - b / math.cos(math.radians(la)), lo + b / math.cos(math.radians(la))))
        return tuple(out)


O = Old
TOWNS = (
    # --- India and Ceylon
    O("in-jaipur", ((26.9239, 75.8230, 3.2),), "city", "the pink city", "pink haveli 1", "pink haveli 12; painted concrete .5", 6.0),
    O("in-jodhpur", ((26.2985, 73.0200, 2.5),), "town", "the blue city", "blue haveli 1", "blue haveli 6; bazaar house 1", 7.0),
    O("in-jaisalmer-fort", ((26.9130, 70.9130, 2.0),), "town", "the golden city", "golden haveli 1", "golden haveli 1", 7.0),
    O("in-udaipur", ((24.5790, 73.6830, 2.5),), "town", "the white city on the lake", "white haveli 1", "white haveli 6; bazaar house 1", 7.0),
    O("in-varanasi", ((25.3070, 83.0080, 3.5), (28.6560, 77.2300, 2.2), (31.6200, 74.8770, 1.8), (27.1810, 78.0210, 2.0), (23.0260, 72.5890, 1.2)), "city", "the old bazaars of northern India", "bazaar house 1", "bazaar house 6; painted concrete 2", 5.0, 6),
    O("in-pondicherry", ((11.9340, 79.8340, 1.5),), "town", "the French streets of Pondicherry", "ochre colonial house 1", "ochre colonial house 5; painted concrete 1", 0, 3),
    O("in-goa", ((15.4970, 73.8310, 1.5), (15.2730, 73.9580, 3.0)), "town", "the Latin quarters of Goa", "goa house 1", "goa house 4; painted concrete 1", 0, 3),
    O("in-kochi-fort", ((9.9650, 76.2430, 2.5),), "town", "Fort Kochi", "fort house 1", "fort house 4; painted concrete 1", 0, 3),
    O("lk-galle-fort", ((6.0260, 80.2170, .8),), "town", "the fort of Galle", "fort house 1", "fort house 1", 0, 3),
    # --- North Africa and the Near East
    O("ma-fes", ((34.0640, -4.9780, 2.6), (33.8930, -5.5665, .85)), "town", "the medinas of Fes and Meknes", "medina ochre 1", "medina ochre 1", 7.0, 5),
    # (what the khedives had built by French and Italian architects, and Alexandria behind its Corniche: blocks of five to eight floors, sand colored under the dust)
    O("eg-khedive", ((30.0490, 31.2420, 1.3), (31.1985, 29.9010, 1.4)), "city", "the downtown of the khedives", "khedive block 5; nile flats 3", "khedive block 7; nile flats 2.5; modern infill .4", 14.0, 9, True),
    # (what the French laid out beside them, and what has been built there since: cubes of four floors in the ochre and cream of the earth round them, no shutters)
    O("ma-meknes", ((33.8950, -5.5440, 1.9), (34.0330, -5.0030, 2.2), (32.3370, -6.3500, 1.6), (32.9390, -5.6690, 1.2), (34.2140, -4.0100, 1.2), (34.6830, -1.9090, 2.0)), "city", "the new towns of Morocco's inland", "ochre walk-up 1", "ochre walk-up 6; tropical concrete .6", 8.5, 5),
    O("ma-marrakesh-old", ((31.6310, -7.9870, 1.7), (30.4710, -8.8770, .9), (31.6170, -7.9820, .8)), "town", "the medina of Marrakech", "medina rose 1", "medina rose 1", 7.0, 5),
    O("ma-essaouira", ((31.5130, -9.7700, 1.5), (35.7870, -5.8120, .7), (36.7870, 3.0600, .7), (34.0270, -6.8350, .8), (34.0390, -6.8230, .6), (35.5710, -5.3680, .6), (23.6200, 58.5670, .4)), "town", "the white harbours of the Maghreb", "medina white 1", "medina white 1", 7.0, 5),
    O("tn-sidi-bou-said", ((36.8700, 10.3430, 1.2), (36.3960, 10.6140, 1.5), (36.7990, 10.1700, .8), (35.6790, 10.1000, .8), (35.8260, 10.6385, .4), (34.7360, 10.7610, .4)), "town", "Sidi Bou Said", "white and blue house 1", "white and blue house 1", 0, 3),
    O("tz-zanzibar", ((-6.1620, 39.1880, 1.6), (-2.2700, 40.9020, 1.0), (-4.0625, 39.6795, .4), (21.4840, 39.1870, .5)), "town"),
    O("il-jerusalem", ((31.7780, 35.2310, 5.0), (31.7050, 35.2030, 3.0), (32.0540, 34.7520, .3), (32.9215, 35.0685, .4), (32.7030, 35.2975, .4), (32.9650, 35.4920, .4), (35.1740, 33.3640, .8), (40.3665, 49.8340, .35)), "town", "Jerusalem", "holy city stone 1", "holy city stone 1", 0, 6),
    O("tr-mardin", ((37.3130, 40.7350, 3.0), (37.4100, 41.3700, 3.0)), "town", "Mardin and Midyat", "mountain city stone 1", "mountain city stone 5; aegean block 1", 0, 4),
    O("tr-bodrum", ((37.0340, 27.4280, 9.0), (38.2830, 26.3740, 3.0)), "town", "Bodrum", "aegean white 1", "aegean white 1", 0, 3),
    O("ir-isfahan", ((32.6570, 51.6780, 9.0), (29.6100, 52.5400, 7.0), (33.9850, 51.4400, 4.0)), "city", "Isfahan and Shiraz", "buff brick house 5; arid earth 2", "buff brick house 5; painted concrete 1", 8.0, 6),
    # --- Britain
    O("gb-bath", ((51.3830, -2.3600, 4.0), (51.7520, -1.2570, 1.4), (52.6520, -.4800, .4)), "city", "Bath and Oxford", "bath stone terrace 1", "bath stone terrace 1", 6.0, 5),
    O("gb-old-edinburgh", ((55.9490, -3.1920, 1.5), (55.9545, -3.2080, 1.3), (55.9390, -3.2000, 1.6), (55.9400, -3.1800, 1.2), (56.1200, -3.9400, .8), (56.3400, -2.7950, .4)), "city", "Edinburgh and Stirling", "craigleith tenement 5; new town terrace 3", "craigleith tenement 5; new town terrace 4", 7.0, 6),
    O("gb-glasgow", ((55.8620, -4.2600, 5.0),), "city", "Glasgow", "glasgow tenement 6; harled house 1", "glasgow tenement 8; modern infill 1", 7.0, 6, True),
    O("gb-aberdeen", ((57.1470, -2.1000, 4.0),), "city", "Aberdeen", "granite terrace 7; harled house 1", "granite terrace 8", 7.0, 5),
    O("gb-york", ((53.9590, -1.0820, 1.8), (53.1910, -2.8910, 1.2), (52.2020, .1190, 1.2), (52.7075, -2.7540, .6), (52.6290, 1.2960, .6), (53.2320, -.5380, .4), (54.7760, -1.5750, .4), (54.4880, -.6120, .3), (52.1925, -1.7075, .5), (52.3675, -2.7190, .4), (52.1080, .7960, .4), (52.2815, -1.5870, .4), (51.9920, -2.1590, .4)), "town", "the walled towns of England", "village villa 4; half timbered 2; harled house 1", "village villa 5; half timbered 2.5; harled house 1", 6.0),
    # --- the north
    O("pl-gdansk", ((54.3490, 18.6530, 1.3), (53.0100, 18.6050, 1.0), (51.1100, 17.0320, .7), (56.9480, 24.1070, .7), (59.4370, 24.7450, .6)), "city", "the towns of the Hanse", "hanse house 1", "hanse house 1", 6.5, 5),
    O("de-luebeck", ((53.8670, 10.6860, 1.3), (54.3150, 13.0900, 1.0), (53.8910, 11.4650, .8), (53.2490, 10.4090, 1.0), (51.9620, 7.6270, .6), (53.0750, 8.8070, .5), (55.3290, 8.7640, .5)), "city", "the brick towns of the Hanse", "hanse brick house 6; hanse house 2", "hanse brick house 6; hanse house 1.6; modern infill .4", 7.0, 5),
    O("be-brussels", ((50.8330, 4.3600, 4.6),), "city", "Brussels", "brussels house 5; brussels brick 5; guild house 1.4", "brussels house 5; brussels brick 5; guild house 1.4; modern infill .8; curtain wall .2", 6.0, 8, True),
    O("se-gamla-stan", ((59.3250, 18.0710, .6),), "city", "Gamla Stan", "gamla stan house 1", "gamla stan house 1", 8.0, 6),
    O("dk-nyhavn", ((55.6800, 12.5900, .45), (55.6720, 12.5930, .6)), "city", "Nyhavn and Christianshavn", "canalside north 1", "canalside north 1", 7.0, 5),
    O("no-bergen", ((60.3960, 5.3240, 1.2), (63.4280, 10.4040, .3), (58.9720, 5.7280, .4)), "town", "old Bergen", "wharf house 3; nordland house 3", "wharf house 4; nordic town 2", 6.0, 4),
    # --- the middle of Europe
    # (white between black timbers under slate, from the Eifel to the Sauerland)
    O("de-monschau", ((50.5545, 6.2410, .4), (49.9162, 7.0760, .4), (50.8975, 7.8730, .3), (50.3885, 8.0660, .5), (50.1470, 7.1660, .4), (50.0410, 7.7660, .3)), "town", "the slate towns of the Eifel and the Moselle", "half timbered 5; german house 1", "half timbered 5; german house 1.5; gruenderzeit .7", 7.0),  # and Bernkastel, Freudenberg, Limburg, Cochem, Bacharach
    O("de-rothenburg", ((49.3770, 10.1790, 1.6), (49.0690, 10.3180, 1.5), (51.7880, 11.1410, 2.0), (52.1520, 9.9510, 1.0), (52.6240, 10.0810, 1.0), (51.5330, 9.9350, .75), (51.9060, 10.4270, .9), (50.8090, 8.7700, .6), (51.8340, 10.7850, .9), (51.4160, 9.6520, .6), (51.8170, 9.8680, .6), (48.5200, 9.0550, .6), (48.7420, 9.3070, .6), (49.1120, 9.7370, .6), (49.7035, 9.2530, .5), (52.1035, 9.3570, .5), (50.7515, 9.2710, .4), (51.1310, 9.2745, .4)), "town", "the half timbered old towns", "half timbered 5; franconian town house 2; german house 1", "half timbered 5; franconian town house 4.5", 8.0),
    # (Vienna inside its ring, Pest and the old middle of Bucharest: five floors of the emperor's time, no slabs)
    O("at-vienna-innere", ((48.2085, 16.3720, 1.0), (47.4985, 19.0580, 1.2), (44.4320, 26.1010, .5)), "city", "the middle of Vienna, Pest and Bucharest", "gruenderzeit 3; town of the middle 1", "gruenderzeit 5; town of the middle 1", 14.0, 6),
    O("at-salzburg", ((47.8000, 13.0450, 2.2), (47.2680, 11.3930, 1.5), (47.0710, 15.4380, 1.5), (50.0870, 14.4150, 1.5), (48.8110, 14.3150, .7), (49.5940, 17.2510, .6), (48.1435, 17.1080, .5), (46.0490, 14.5070, .6), (47.0520, 8.3070, .5), (47.3720, 8.5420, .5), (46.9480, 7.4500, .7), (49.0190, 12.0970, .7), (49.4120, 8.7100, .6), (47.9960, 7.8520, .5), (51.1550, 14.9900, .7), (48.5740, 13.4640, .6), (54.6800, 25.2870, .8), (48.4590, 18.8930, .5), (47.6860, 16.5910, .4), (45.8155, 15.9735, .4), (49.8420, 24.0310, .7), (49.1940, 16.6080, .6), (47.5020, 19.0340, .5), (47.6690, 19.0760, .5), (47.5570, 7.5890, .7), (46.8060, 7.1610, .6), (49.4550, 11.0770, .7), (58.3800, 26.7220, .4), (48.2910, 25.9350, .6)), "city", "Salzburg", "town of the middle 1", "town of the middle 5; gruenderzeit 1", 10.0, 5),
    O("ro-transylvania", ((46.2190, 24.7920, 3.0), (45.7980, 24.1520, 3.0), (45.6410, 25.5890, 3.0))),
    O("fr-luberon", ((43.9115, 5.2003, 1.6), (43.8235, 5.3070, 1.0), (43.8330, 5.2050, 1.0), (43.8320, 5.2735, .7), (43.7440, 4.7953, .8), (43.6965, 7.1215, .7), (43.7280, 7.3615, .7)), "town", "the stone villages of the hills of Provence", "luberon stone 1", "luberon stone 1", 7.0),
    O("fr-sarlat", ((44.8900, 1.2160, 12.0), (44.8000, 1.6180, 5.0), (44.4480, 1.4410, 2.0), (43.2065, 2.3640, .3)), "town", "the golden stone of Perigord", "perigord house 1", "perigord house 1", 7.0),
    # --- Spain, Italy, the islands
    O("es-sevilla", ((37.3860, -5.9920, 3.5), (37.8790, -4.7790, 1.5)), "city", "Seville", "sevillian house 4; andalusian white 2", "sevillian house 6; spanish town 1", 8.0, 5),
    O("es-toledo", ((39.8580, -4.0230, 1.8), (40.9500, -4.1180, 1.0), (40.6560, -4.7000, .5), (40.0780, -2.1300, .4)), "town", "Toledo", "toledan house 1", "toledan house 1", 8.0, 5),
    # (Madrid inside its ring: render in cream, ocher and rose with an iron balcony at every window; the brick is all outside)
    O("es-madrid-centro", ((40.4150, -3.7050, 1.5),), "city", "the middle of Madrid", "spanish town 1", "spanish town 9; madrid brick .5", 9.0, 6),
    O("es-salamanca", ((40.9650, -5.6640, 1.5), (39.4740, -6.3700, 1.0), (42.3410, -3.7040, .5), (42.5990, -5.5690, .5)), "city", "Salamanca", "golden stone town 1", "golden stone town 5; spanish town 1", 9.0, 5),
    O("mt-valletta", ((35.8980, 14.5130, 4.0), (35.8860, 14.4030, 2.0)), "city", "Valletta", "maltese house 1", "maltese house 1", 7.0, 6),
    O("it-lucca", ((43.8430, 10.5030, 1.5), (43.7160, 10.4010, 1.5), (43.9330, 10.9170, .7)), "city", "Lucca, Pisa and Pistoia", "luccan stucco 7; tuscan stone 1", "luccan stucco 9; tuscan stone 1", 8.0, 5),
    O("it-firenze", ((43.7700, 11.2550, 3.0),), "city", "Florence", "florentine stucco 5; tuscan stone 1", "florentine stucco 9; tuscan stone 1", 9.0, 6),
    O("it-siena", ((43.3190, 11.3310, 1.8),), "town", "Siena", "sienese house 5; florentine stucco 2.6; tuscan stone .5", "sienese house 5; florentine stucco 2.6; tuscan stone .5", 8.0, 5),
    O("it-bologna", ((44.4940, 11.3430, 2.0), (44.8380, 11.6200, 1.5), (44.6460, 10.9260, 1.3), (44.4170, 12.2010, .7)), "city", "Bologna", "bolognese house 1", "bolognese house 1", 9.0, 5),
    O("it-burano", ((45.4853, 12.4167, .8),), "town"),
    # (old centers whose houses the kit of their city or region has already: they lend it, and only the rules for old towns are new to them. Rome's lends to
    # Verona and to the pastel fronts under tiles of Nafplio and Corfu, which are nothing like the concrete round them)
    # the valley towns of the Bernese Oberland: hotels and rendered town houses, among them a chalet here and there. Interlaken, Thun, Spiez, Meiringen
    O("ch-interlaken", ((46.6863, 7.8590, 2.2), (46.7560, 7.6260, 1.9), (46.6880, 7.6790, 1.1), (46.7275, 8.1860, .9)), "town", "the valley towns of the Bernese Oberland", "swiss town house 6; oberland hotel 1.5; oberland chalet on stone 1.5",
      "swiss town house 6; oberland hotel 4.5; modern infill .4", 0.0, 5, True),
    O("gr-saronic", ((37.3500, 23.4660, .5),), "town"),  # Hydra: captains' houses of two and three floors, not the flats of Athens
    O("gr-athens", ((37.9738, 23.7285, .45),), "city"),  # Plaka and Monastiraki: cream and white under tiles, not the ochers of Rome
    O("gr-athens", ((37.0389, 22.1142, 2.5), (37.5089, 22.3794, 1.6)), "city", core=True),  # Kalamata and Tripoli are towns of flats, though the villages round them are built as Hydra is
    O("it-lazio", ((41.8965, 12.4745, 2.0), (45.4420, 10.9980, 1.0), (37.5660, 22.8000, .5), (39.6240, 19.9240, .6), (35.5170, 24.0170, .4)), "city"),
    O("it-venezia", ((45.4375, 12.3350, 3.0), (45.4080, 11.8760, .8), (45.5470, 11.5460, .7), (45.1590, 10.7940, .7), (45.6660, 12.2450, .6), (45.5280, 13.5680, .4), (45.0820, 13.6340, .4)), "city"),
    # (a small balcony of iron before most windows, one over the other up five and six floors, plaster in ochre and the red of Pompeii)
    O("it-napoli", ((40.8495, 14.2575, 1.2),), "city", "old Naples", "neapolitan house 1", "neapolitan house 9; italian stucco 1", 11.0, 7),
    O("it-genova", ((44.4090, 8.9300, .8),), "city"),
    O("it-sicilia", ((38.1155, 13.3615, 1.0), (37.0600, 15.2930, .7), (37.5020, 15.0880, .9), (37.8525, 15.2880, .5), (38.0390, 14.0230, .4), (39.2170, 9.1170, .5)), "city"),
    O("it-puglia", ((40.3520, 18.1700, .8), (40.7310, 17.5780, .6), (40.6660, 16.6110, .8), (40.7830, 17.2380, .5)), "town"),
    O("pt-lisboa", ((38.7125, -9.1360, 1.3), (41.1425, -8.6130, 1.1), (40.2080, -8.4260, .6), (38.7970, -9.3900, .4), (41.5500, -8.4260, .5), (41.4430, -8.2930, .5), (32.6480, -16.9050, .4)), "city"),
    O("pt-alentejo", ((38.5710, -7.9090, .8), (39.3620, -9.1570, .4)), "country"),
    O("es-barcelona", ((41.3830, 2.1770, .9), (41.9870, 2.8250, .6), (39.4750, -.3770, .7), (43.3240, -1.9850, .3), (43.2570, -2.9240, .3), (41.6550, -.8790, .6)), "city"),
    O("es-andalucia", ((37.1810, -3.5920, .9), (36.5310, -6.2980, .8), (36.7400, -5.1650, .8), (36.7210, -4.4210, .6), (38.9070, 1.4370, .4)), "town"),
    O("es-mallorca", ((39.5690, 2.6500, .8),), "city"),
    O("fr-loire", ((47.7930, 1.0660, .6), (47.5860, 1.3340, .6), (47.9020, 1.9060, .8), (48.4470, 1.4880, .6), (46.5800, .3410, .8), (46.1590, -1.1520, .7), (45.6490, .1560, .5), (44.8400, -.5720, 1.2),
        (47.2160, -1.5530, .6), (45.8290, 1.2620, .6), (48.9600, 4.3600, .5), (48.7360, -.0020, .4), (48.5120, 2.6600, .5), (48.6930, 6.1830, .6)), "city"),
    O("de-frankfurt", ((49.8920, 10.8860, .8),), "city"),
    O("gb-norfolk", ((51.2790, 1.0800, .6), (50.9500, .7340, .5)), "town"),
    O("fr-alsace", ((48.0770, 7.3580, .6), (48.5810, 7.7490, .8), (48.0430, 7.3060, .3), (48.1669, 7.2975, .35), (48.1387, 7.2635, .4), (48.1950, 7.3190, .5), (48.4622, 7.4815, .4)), "town"),  # Colmar, Strasbourg, Eguisheim, Riquewihr, Kaysersberg, Ribeauville, Obernai
    O("fr-rouen", ((49.4410, 1.0930, .7), (49.4190, .2330, .4), (48.1110, -1.6800, .6)), "town"),  # and Honfleur, Rennes
    # (timbered houses beside granite ones in Brittany, beside plastered ones along the Loire and in Burgundy: without these rows Dinan was all gray stone and Troyes all plaster)
    O("fr-dinan", ((48.4545, -2.0450, .6), (47.6570, -2.7565, .5), (47.9955, -4.1020, .5), (48.1240, -1.2130, .4), (48.5785, -3.8280, .4), (47.6650, -2.9790, .4), (47.6990, -2.3365, .3), (48.0075, -2.0900, .3)), "town", "the timbered towns of Brittany", "half timbered 4; breton granite 4; harled house 1", "half timbered 5; breton granite 3.5; harled house 1", 6.5, 5),  # Dinan, Vannes, Quimper, Vitre, Morlaix, Auray, Rochefort
    # (flat brown tile there, where the Loire and the coast have slate)
    O("fr-troyes", ((48.2975, 4.0750, .7), (47.9540, 3.3950, .3), (47.4910, 3.9080, .4)), "town", "the timbered towns of Champagne", "half timbered 7; french town house 2.6; stone village .2", "half timbered 7; french town house 2.6", 6.0, 5),  # Troyes, Joigny, Noyers
    O("fr-dijon", ((47.3220, 5.0410, .7), (47.7980, 3.5680, .5)), "town", "the old towns of Burgundy", "burgundian town house 4.4; french town house 2.4; half timbered 2; stone village .4", "burgundian town house 5; french town house 2.6; half timbered 2.4", 6.0, 5),  # Dijon, Auxerre
    O("fr-tours", ((47.3950, .6830, .8), (47.0820, 2.3980, .7), (47.4700, -.5540, .7), (48.0090, .1970, .6)), "town", "the old towns of the Loire", "half timbered 4; french town house 5; stone village 1", "half timbered 6; french town house 6; old french town .4", 6.5, 5),  # Tours, Bourges, Angers, Le Mans
    O("fr-provence", ((43.9490, 4.8070, .8), (43.5290, 5.4490, .6), (43.6965, 7.2760, .5), (43.6770, 4.6290, .6), (43.6110, 3.8770, .6), (43.6010, 1.4430, 1.0), (43.9280, 2.1420, .5), (42.6990, 2.8950, .5)), "town"),
    O("fr-lyon", ((45.7625, 4.8275, .7), (45.8990, 6.1270, .5), (49.6110, 6.1310, .5)), "city"),
    O("fr-brittany", ((48.6490, -2.0260, .5),), "country"),
    O("be-antwerpen", ((51.0540, 3.7230, .8), (51.2090, 3.2240, 1.4), (51.2205, 4.4010, .7), (50.8790, 4.7010, .6), (51.0280, 4.4800, .6), (50.8490, 5.6890, .7), (50.6390, 3.0640, .7), (50.2900, 2.7770, .5), (51.1310, 4.5700, .4), (50.8280, 3.2650, .5)), "town", "the old towns of Flanders and Brabant", "flemish house 6; canal house .6; guild house of antwerp 1.5; guild house in brick .7", "flemish house 6; canal house .6; guild house of antwerp 1.5; guild house in brick .7; modern infill .3", 6.0, 5),
    O("al-berat", ((40.7050, 19.9470, .7), (40.0740, 20.1390, .7), (41.1130, 20.7960, .6), (43.8595, 18.4310, .5), (42.1480, 24.7520, .4), (41.2440, 32.6930, .8), (43.0840, 25.6440, .5), (42.6590, 27.7350, .4), (42.2090, 20.7410, .4), (42.0010, 21.4370, .4), (36.8850, 30.7050, .4)), "town"),
    O("cu-havana", ((23.1380, -82.3520, .9), (21.8020, -79.9840, .6)), "city"),
    O("gt-antigua", ((14.5570, -90.7340, 1.0), (11.9300, -85.9540, .8), (12.4350, -86.8790, .8), (18.5560, -99.6050, .7)), "town"),
    O("mx-yucatan", ((20.9670, -89.6240, .8), (20.6890, -88.2020, .6), (19.8450, -90.5370, .5)), "town"),
    # (the medinas and bazaars from Tunis to Lahore: the kit of the city has their houses, and without a row they were laid out like its new quarters)
    O("sy-damascus", ((33.5110, 36.3070, .9), (36.1990, 37.1580, .9), (34.4360, 35.8450, .5)), "town"),
    # (plastered white, on three and four floors with long balconies: the stone is Jaffa's and Jerusalem's)
    O("il-tel-aviv", ((32.0800, 34.7800, 2.9), (32.0830, 34.8120, 1.4)), "city", "Tel Aviv", "aegean block 1", "aegean block 1", 6.0, 5, True),
    O("ye-sanaa", ((15.3550, 44.2140, .9),), "town"),
    O("ge-tbilisi", ((41.6905, 44.8075, .6),), "city"),
    O("ir-yazd", ((31.9000, 54.3680, .9),), "town"),
    O("ml-djenne", ((13.9050, -4.5550, .7), (16.7735, -3.0070, .8)), "town"),
    O("pk-lahore", ((31.5830, 74.3170, 1.1),), "city"),
    O("mx-oaxaca", ((17.0610, -96.7250, .9), (16.7370, -92.6380, .9), (20.5930, -100.3900, .8), (19.7020, -101.1920, .8), (19.3500, -99.1620, .6)), "town"),
    O("es-galicia", ((42.8800, -8.5445, .5),), "town"),
    O("ma-chefchaouen", ((35.1690, -5.2620, .7),), "town"),
    O("my-penang", ((5.4170, 100.3380, .9), (2.1960, 102.2480, .5), (1.2830, 103.8440, .4), (1.3020, 103.8590, .3), (1.3060, 103.8510, .4), (7.8850, 98.3880, .4)), "city"),
    O("uz-samarkand", ((39.7750, 64.4150, .9), (41.3780, 60.3590, .5)), "city"),
    O("np-kathmandu", ((27.6720, 85.4280, .6), (27.6730, 85.3250, .4), (27.7040, 85.3070, .4)), "city"),
    O("it-amalfi", ((40.6280, 14.4850, 3.0), (40.6340, 14.6030, 5.0), (40.5510, 14.2430, 4.0), (40.7600, 14.0200, 2.5))),
    O("it-liguria", ((44.1200, 9.7100, 8.0), (44.3030, 9.2100, 4.0))),
    O("gr-santorini", ((36.4200, 25.4310, 9.0), (37.4460, 25.3280, 9.0), (37.1050, 25.3760, 14.0), (36.7240, 25.2820, 9.0))),
    O("gr-crete", ((36.4440, 28.2250, 3.0),)),
    O("hr-dalmatia", ((42.6410, 18.1090, 4.0), (42.4245, 18.7710, .4), (42.2780, 18.8380, .2), (43.3370, 17.8150, .4), (43.5080, 16.4400, .4), (44.1150, 15.2240, .4), (43.5170, 16.2510, .3), (43.1725, 16.4420, .4))),
    # (and centers that were laid out like the quarters round them for want of a line here)
    O("it-toscana", ((43.1110, 12.3890, .8), (43.0700, 12.6170, .6), (42.7185, 12.1110, .6), (43.4677, 11.0430, .4), (43.2750, 11.9850, .4),
                      # Volterra, Gubbio, Montepulciano, Montalcino, Pienza, Todi, Spoleto, Massa Marittima, Spello, Monteriggioni
                      (43.4020, 10.8600, .5), (43.3525, 12.5780, .6), (43.0925, 11.7810, .5), (43.0585, 11.4890, .3), (43.0767, 11.6788, .25), (42.7815, 12.4075, .4), (42.7365, 12.7375, .45), (43.0497, 10.8925, .35), (42.9925, 12.6710, .35), (43.3900, 11.2235, .15)), "town"),
    O("it-milano", ((45.0710, 7.6850, 1.2), (45.4640, 9.1900, 1.3), (45.7040, 9.6630, .5)), "city"),
    O("nl-delft", ((52.0110, 4.3590, .7), (52.1590, 4.4920, .9), (52.0900, 5.1210, .9), (52.3810, 4.6370, .8), (52.0110, 4.7110, .6), (52.6320, 4.7480, .6), (52.6420, 5.0600, .6), (52.1550, 5.3880, .5), (52.2550, 6.1600, .5), (51.8120, 4.6660, .6)), "town", "the old towns of Holland", "dutch town house 9; canal house .8", "dutch town house 9; canal house .8; modern infill .3", 5.6, 5),
    O("fr-paris", ((48.8580, 2.3590, .9), (48.8865, 2.3400, .6), (48.8505, 2.3470, .5)), "city"),
    O("pt-acores", ((38.6550, -27.2180, .6),), "town"),
    O("gb-cornwall", ((50.2130, -5.4800, .3),), "town"),
    O("ie-galway", ((53.2720, -9.0530, .3), (51.7060, -8.5220, .3)), "town"),
    O("dk-copenhagen", ((55.6790, 12.5750, .8), (56.1570, 10.2090, .5)), "city"),
    O("fi-tampere", ((60.3960, 25.6590, .3), (61.1290, 21.5120, .4)), "town"),
    O("kh-siem-reap", ((13.3540, 103.8550, .3),), "town"),
    O("cn-xian", ((34.2650, 108.9390, .5),), "city"),
    O("cn-beijing", ((39.9370, 116.4020, 1.2), (39.8960, 116.3930, .7)), "city"),
    O("us-philadelphia", ((42.3580, -71.0680, .4), (39.9520, -75.1440, .4), (38.9050, -77.0640, .4), (38.8050, -77.0450, .4), (38.9780, -76.4910, .3)), "city"),
    O("us-santa-fe", ((35.6870, -105.9380, .4),), "town"),
    O("ar-buenos-aires", ((-34.6200, -58.3720, .6), (-34.9070, -56.2080, .5)), "city"),
    O("mx-mexico-city", ((19.4330, -99.1360, 1.1),), "city"),
    # --- the far east
    O("cn-pingyao", ((37.2020, 112.1810, 2.0),), "town", "Pingyao", "bank street house 1", "bank street house 1", 9.0, 3),
    O("cn-lijiang", ((26.8720, 100.2340, 4.0), (25.6930, 100.1630, 2.5), (27.8190, 99.7060, 2.0), (27.9490, 109.6010, 2.0)), "town", "Lijiang", "snow mountain house 1", "snow mountain house 1", 8.0, 3),
    O("cn-lhasa", ((29.6530, 91.1320, 4.0),), "town", "Lhasa", "lhasa house 1", "lhasa house 1", 0, 4),
    O("cn-huizhou", ((31.3170, 120.6250, 2.5), (30.7450, 120.4900, 2.0), (31.1140, 120.8500, 1.5), (31.1100, 121.0550, 1.5))),
    O("jp-takayama", ((36.1420, 137.2590, 1.2), (36.5720, 136.6660, .8), (36.5640, 136.6500, .45), (34.6780, 135.8300, .8), (35.0030, 135.7765, .45), (34.9980, 135.7810, .4), (34.5960, 133.7720, .4), (36.2380, 137.1860, .4), (35.9230, 139.4830, .3)), "town", "the old streets of Takayama and Kanazawa", "machiya 4; machiya plaster 2", "machiya 3; machiya plaster 2; japan house 1", 6.0, 3),
    O("kr-hanok", ((35.8150, 127.1530, .9), (37.5825, 126.9850, .6), (35.8350, 129.2100, 1.5)), "town", "the hanok quarters", "hanok 1", "hanok 4; painted concrete 1", 0, 3),
    # (rows of shophouses under a pitched roof of tile, Vietnamese and Chinese shopkeepers' of the 1920s to 1950s, and the plastered villas of the French)
    O("la-savannakhet", ((16.5650, 104.7510, 1.6), (17.3930, 104.8010, 1.4), (15.1160, 105.7990, 1.4), (17.9640, 102.6060, 2.2)), "town", "the towns on the Mekong in Laos", "khmer row house 4; ochre colonial house 1.5; tropical concrete 2; painted concrete 1", "khmer row house 5; ochre colonial house 1.5; tropical concrete 2; painted concrete 2", 5.0, 3),
    O("la-luang-prabang", ((19.8900, 102.1370, 1.5),), "town", "Luang Prabang", "ochre colonial house 2; khmer row house 2; stilt house 2", "khmer row house 5; ochre colonial house 2", 5.0, 3),
    O("vn-hoi-an", ((15.8780, 108.3290, 2.0),), "town", "Hoi An", "yellow shophouse 1", "yellow shophouse 1", 6.0, 3),
    # --- Africa's south, the Americas
    O("za-bo-kaap", ((-33.9205, 18.4150, .5),), "town", "the Bo-Kaap", "cape malay house 1", "cape malay house 1", 8.0, 3),
    O("za-capetown-old", ((-33.9270, 18.4140, 2.4), (-33.9290, 18.4470, 1.2), (-33.9370, 18.8600, 1.0), (-34.1920, 18.4310, .8)), "city", "Cape Town's Victorian streets", "cape victorian 6; cape dutch .4", "cape victorian 6; modern infill 1.6; postwar brick .6; glass flats .5", 0, 5, True),
    O("co-cartagena-old", ((10.4240, -75.5500, 1.3), (18.4730, -69.8840, .6), (4.5970, -74.0730, .5), (8.9520, -79.5350, .4)), "town", "the walled city of Cartagena", "spanish main house 1", "spanish main house 1", 9.0, 4),
    O("pr-san-juan", ((18.4660, -66.1170, 1.5),), "town", "old San Juan", "spanish main house 1", "spanish main house 1", 8.0, 4),
    O("mx-guanajuato", ((21.0170, -101.2550, 2.5), (20.9140, -100.7440, 3.0), (22.7730, -102.5730, 2.0), (19.0430, -98.1980, 2.5)), "town", "the silver towns of Mexico", "silver town house 1", "silver town house 1", 9.0, 4),
    O("ec-quito-old", ((-.2200, -78.5120, 1.2), (-2.8970, -79.0045, .9)), "city", "the old towns of Ecuador", "quito town house 5; inca town house 3", "quito town house 7; inca town house 2; modern infill .3", 10.0, 4),
    O("pe-cusco-old", ((-13.5160, -71.9780, 1.6), (-19.0480, -65.2600, .9), (-19.5890, -65.7530, .8), (2.4420, -76.6060, .6), (5.6330, -73.5240, .5)), "town", "old Cusco", "inca town house 1", "inca town house 6; colonial town 1", 10.0, 4),
    O("pe-arequipa", ((-16.3980, -71.5370, 1.5),), "town", "Arequipa", "sillar house 1", "sillar house 1", 12.0, 3),
    O("cw-willemstad", ((12.1060, -68.9340, 2.0),), "town", "Willemstad", "antillean gable house 1", "antillean gable house 1", 8.0, 4),
    O("ca-quebec", ((46.8130, -71.2060, 1.6), (45.5060, -73.5540, .4)), "town", "old Quebec", "quebec stone house 1", "quebec stone house 1", 9.0, 5),
    O("us-charleston", ((32.0770, -81.0920, 2.5), (32.7760, -79.9310, .7))),
    # --- the middles of big cities, built otherwise than the streets round them
    # (London's great estates of the 1840s in cream stucco, with a red brick later on; then the West End and the City, offices in white Portland stone)
    # (Poland's mill city is all tenements of the 1870s to 1910s, three to five high floors under heavy cornices)
    # (rendered houses of three and four floors round a market square, under steep tiles or a parapet: spared in the war, unlike Warsaw)
    O("pl-krakow", ((50.0617, 19.9373, 1.15), (51.2480, 22.5690, .6), (50.7170, 23.2530, .6), (50.0373, 22.0047, .5), (49.6217, 20.6970, .5), (50.6790, 21.7490, .5), (52.2497, 21.0122, .4)), "city", "the market towns of Lesser Poland", "town of the middle 1", "town of the middle 6; gruenderzeit 1.5", 8.5, 5),
    O("pl-lodz", ((51.7690, 19.4570, 2.6), (50.2590, 19.0220, 1.6), (52.4070, 16.9200, 1.8), (53.1230, 18.0030, 1.4), (53.4290, 14.5530, 1.6)), "city", "the tenement cities of Poland", "polish tenement 6; town of the middle 1; stalinka .5", "polish tenement 8; gruenderzeit 1.5; modern infill .5", 6.0, 12, True),
    O("tr-pera", ((41.0320, 28.9765, 1.2), (41.0310, 28.9480, .6), (41.0060, 28.9760, .6), (41.0110, 28.9680, .6), (40.9900, 29.0260, .4)), "city", "the Grande Rue de Pera", "pera house 5; painted concrete 1", "pera house 9; painted concrete 1; modern infill .5", 7.0, 12, True),
    O("us-vieux-carre", ((29.9588, -90.0650, .85),), "city", "the Vieux Carre", "creole townhouse 1", "creole townhouse 9; rowhouse brick 1", 7.0, 6, True),
    # (the towns of coffee and sugar in the uplands behind Sao Paulo: rendered boxes with a shop under them, a marquee over the pavement and towers of flats between, and nothing left of the colony)
    # (the towns of the gold and of the sugar: Ouro Preto, Mariana, Tiradentes, São João del Rei, Diamantina, Goiás, Paraty, Olinda, Salvador's Pelourinho, São Luís: white walls, tall windows in colored frames, tiles)
    O("br-colonial", ((-20.3856, -43.5035, 1.4), (-20.3778, -43.4160, .8), (-21.1100, -44.1780, .8), (-21.1360, -44.2610, 1.0), (-18.2440, -43.6000, 1.0), (-15.9340, -50.1400, .9), (-23.2195, -44.7135, .5), (-8.0135, -34.8500, .9), (-12.9715, -38.5085, .9), (-2.5290, -44.3050, .9), (-34.4710, -57.8520, .5), (5.6330, -73.5240, .6), (-22.9080, -43.1810, .5)), "town", "Brazil's old gold and sugar towns", "brazilian colonial 1", "brazilian colonial 1", 7.0, 3),
    O("br-interior", ((-21.1775, -47.8103, 3.0), (-22.9056, -47.0608, 3.0), (-20.8113, -49.3758, 2.5), (-22.3246, -49.0871, 2.5), (-18.9186, -48.2772, 2.5), (-16.6799, -49.2550, 3.0), (-23.3103, -51.1628, 2.5), (-23.4210, -51.9331, 2.5), (-20.4640, -54.6160, 3.0), (-15.6010, -56.0970, 2.5)), "city", "the towns of Brazil's uplands", "tropical concrete 4; painted concrete 3; unfinished brick 1", "painted concrete 5; tropical concrete 3; modern infill 1", 8.0, 5, True),
    # (Lancashire's cotton towns and Stockport, and the streets of terraces round the middles of Leeds, Manchester, Liverpool, Sheffield, Nottingham and Middlesbrough: dark red brick with stone lintels under Welsh slate, a stack on every house)
    O("gb-mill-towns", ((53.4084, -2.1536, 1.5), (53.5409, -2.1114, 1.2), (53.6136, -2.1610, 1.2), (53.5785, -2.4299, 1.3), (53.5933, -2.2966, 1.0), (53.7486, -2.4877, 1.3), (53.7590, -2.6990, 1.6), (53.7893, -2.2405, 1.1), (53.5448, -2.6318, 1.2), (53.2587, -2.1255, .9), (53.8130, -1.5640, 1.5), (53.8110, -1.5150, 1.0), (53.7960, -1.5850, .9), (53.4530, -2.2250, 1.6), (53.4000, -2.9350, 1.8), (53.4330, -2.9620, 1.3), (53.3690, -1.4850, 1.2), (52.9670, -1.1650, 1.1), (54.5700, -1.2400, 1.2)), "town", "the mill towns of north-west England", "mill town brick 5; red london brick 1", "mill town brick 7; postwar brick 1", 5.6, 4),
    # (what the gold rush left round the middles of Sydney and Melbourne: rows of rendered terraces with iron lace on their balconies, shops with a roof over the footpath along the high streets)
    O("au-terraces", ((-33.8975, 151.1790, 1.3), (-33.8840, 151.2270, 1.0), (-33.8850, 151.2120, .9), (-33.8930, 151.2020, .8), (-33.8790, 151.1850, .8), (-33.8580, 151.1800, .9), (-37.7960, 144.9670, .9), (-37.7990, 144.9800, 1.0), (-37.8190, 144.9990, 1.1), (-37.8000, 144.9480, .8), (-37.8380, 144.9600, .9)), "city",
      "the terraces of inner Sydney and Melbourne", "terrace lace 6; federation brick 2; australian weatherboard .5", "terrace lace 5; federation brick 2.5; postwar brick .7; modern infill .7", 5.4, 5),
    # (the brownstone belt of Brooklyn and Harlem: four floors of brown sandstone over a high stoop, tree beside tree; tenements and flats on the avenues)
    O("us-brownstones", ((40.6710, -73.9790, 1.3), (40.6845, -73.9950, 1.0), (40.6960, -73.9950, .6), (40.6880, -73.9690, 1.0), (40.6830, -73.9420, 1.4), (40.6760, -73.9560, .9), (40.8085, -73.9475, 1.0)), "city",
      "the brownstone blocks of Brooklyn and Harlem", "brownstone 7; rowhouse brick 2.5; tenement .5", "brownstone 5; rowhouse brick 2; tenement 2; prewar apartments 1.5; modern infill .2", 5.9, 6, True),
    # (the Lower East Side, the East Village, Hell's Kitchen, Yorkville and East Harlem: five or six floors of brick, a cornice of pressed tin, iron stairs down the front)
    O("us-tenements", ((40.7265, -73.9850, 1.1), (40.7180, -73.9900, 1.1), (40.7630, -73.9910, .9), (40.7760, -73.9510, 1.0), (40.7970, -73.9400, 1.1), (40.7130, -73.9580, 1.0), (42.3645, -71.0545, .35)), "city",
      "the tenement quarters of New York", "tenement 5; painted tenement 3; rowhouse brick 1.5; brownstone .5", "tenement 5; painted tenement 3; rowhouse brick 1; brick loft .5; modern infill .3; postwar brick .3", 7.6, 7, True),
    # (the high streets of the bungalow quarters: Hawthorne, Alberta, Mississippi, Ballard Avenue)
    O("us-west-streets", ((45.5130, -122.6300, 3.0), (45.5570, -122.6600, 3.0), (47.6600, -122.3550, 3.2)), "city",
      "the streetcar streets of Portland and Seattle", "craftsman bungalow 5; us house 2.5; west storefront .6; modern infill .4", "west storefront 6; downtown brick 1.4; modern infill 1; postwar brick .6", 0, 5, True),
    O("us-west-downtown", ((37.8705, -122.2680, .8), (37.8050, -122.2705, 1.1), (37.3350, -121.8895, .7), (37.4455, -122.1615, .5), (38.5795, -121.4935, 1.0), (45.5200, -122.6765, 1.0), (47.2530, -122.4390, .7), (47.6015, -122.3335, .5)), "city",
      "the old downtowns of the West Coast", "downtown brick 4; terracotta block 1; postwar brick .5", "downtown brick 4; terracotta block 4; brick loft 1; modern infill .5; postwar brick .4", 10.0, 14, True),
    O("us-desert-downtown", ((33.4150, -111.8315, 1.0), (33.4255, -111.9400, .7), (33.3035, -111.8410, .7), (33.3540, -111.7900, .6), (33.4935, -111.9240, .8), (33.5385, -112.1860, .7), (32.2220, -110.9690, 1.0), (32.8795, -111.7575, .7), (32.7255, -114.6190, .7), (32.3120, -106.7780, .8), (31.3405, -110.9340, .7)), "city",
      "the downtowns of the Sonoran desert", "desert storefront 5; downtown brick 1; postwar brick 1", "desert storefront 5; downtown brick 1.2; postwar brick 1; modern infill .7", 6.5, 5, True),
    O("gb-stucco-london", ((51.4968, -.1545, .75), (51.4893, -.1420, .7), (51.4955, -.1800, 1.1), (51.5135, -.1850, 1.1), (51.5290, -.1480, .6)), "city", "the stucco squares of London", "london stucco 5; red london brick 2; london stock 2",
      "london stucco 5; red london brick 3; london stock 1; portland stone .5", 6.0, 12, True),
    O("gb-central-london", ((51.5110, -.1420, 1.9), (51.4985, -.1300, 1.1), (51.5140, -.0880, 1.4), (51.5150, -.1130, 1.3)), "city", "central London", "london stock 4; portland stone 2; red london brick 2; london stucco 1",
      "portland stone 5; red london brick 2; london stock 1.5; office grid .8; modern infill .8; london stucco .5; postwar brick .3", 7.0, 60, True),
)


@functools.lru_cache(maxsize=256)
def at(lat: float, lon: float) -> Old | None:
    """The old town whose middle a place is, or None."""
    return next((q for q in TOWNS if not q.core and any(math.hypot(la - lat, (lo - lon) * math.cos(math.radians(lat))) * 111.2 < km for la, lo, km in q.spots)), None)


def old(lat: float, lon: float) -> bool:
    """Whether a place is the old middle of one of these towns: signs are small there, doors stand in stone and shops behind piers (`old` in the viewer)."""
    return at(lat, lon) is not None
