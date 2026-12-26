"""Which houses stand where, finer than a country: the ways of building that a region is known by, and the streets that wear them.

facades.py knows the whole world roughly, a mix of families for every country. Here are the places where that is not good
enough: a fishing village in Lofoten is not Oslo, a Ligurian harbour is not Rome, the New Forest is not London. A `Local`
gives such a place its own mix, how wide a house in a row is where the map drew the whole row as one, and whether houses
stand on posts at the water. The first that fits is taken. What was counted (how many are of brick or timber, thatched, two
floors high) is not written here: the almanac knows it for every quarter degree, and `counted` leans the mixes toward it.

To make a region look right, look at a few dozen photos of its ordinary streets, not of its sights, and write down what most
houses share: walls, roof and pitch, storeys, windows, which side faces the street. Colours are those of the wall in
plain daylight. A colour written twice is twice as common.
"""

from __future__ import annotations

import hashlib
import math
import re
from dataclasses import dataclass, replace
from types import SimpleNamespace

import numpy as np
import shapely

from . import almanac, facades as fa, oldtowns
from .facades import (ASHLAR, BRICK, CLAPBOARD, CONCRETE, DECK, DRYSTONE, EVEN, FELT, FRAME, HOOD, JULIET, LINTEL, LONG, NONE, OUTSIDE, PANE, SOLID, BARS, PAIRS, RUBBLE, RUNNING, SEAM, SLAB, SLABS, SLATE, STUCCO, THATCH, TILE, TIMBER, TURNS, F)

_COTTAGE = "#1d2a3a #17261f #4f1a1a #e9e6dc #2a2a2c"
_THATCH = "#6f6351 #7a6d58 #5d5446 #857660"
_CLAY = "#8a5a48 #7d4a3a #94614b #6f4a40"
_SPANISH = "#a8623f #b57350 #9a5a3c #8e5238"
_TIN = "#8f9496 #a4a8ab #7d8184 #8a6a55 #7a5a48"

HOUSES = (
    # --- the north
    F("rorbu", "#8c2a25 #842521 #93302a #7d2320 #8c2a25 #9a352c #b98a3c #d8d4c8", skin=DECK, trim="#eeebe1 #e8e4d8", sash="#f2f0e8", accent="#8c2a25 #e8e4d8 #2f4a3a", fh=2.45, gh=2.5, bay=3.4, ww=1.05, wh=1.15, sill=.85, panes=(2, 3), surround=FRAME, reveal=.05, cornice=(0, 0),
      pitched=1, pitch=.68, eaves=.35, knee=.35, chimney=.35, corners=.13, gable=.5, shore=.95, boards=(.75, 1.0), roof="#55585a #6b6d6e #7a7572 #4a4c4f #7d5a48 #6a5148", roof_skin=SEAM),
    F("sea house", "#8c2a25 #7d2320 #93302a #e6e2d6 #e6e2d6 #c79a45 #8a8577", skin=DECK, trim="#eeebe1", sash="#f2f0e8", accent="#2f4a3a #e8e4d8 #4a3a2c", fh=2.6, gh=2.7, bay=3.9, ww=1.0, wh=1.1, sill=.9, panes=(2, 2), surround=FRAME, reveal=.05, cornice=(0, 0),
      pitched=1, pitch=.8, eaves=.3, knee=.4, corners=.14, gable=.8, shore=.95, boards=(.75, 1.0), roof="#55585a #6b6d6e #7a7572 #7d5a48", roof_skin=SEAM),
    F("nordland house", "#ebe8de #ebe8de #e6e2d6 #ded8c6 #d9bf7c #cfae62 #8c2a25 #9a4a38 #a9b3b0 #8d9a92 #c9c2ae", skin=CLAPBOARD, trim="#f1efe7", sash="#f4f2ea", accent="#2f4a3a #5b231d #22303f #6b4a30", fh=2.6, gh=2.7, bay=2.9, ww=1.05, wh=1.3, sill=.8, panes=(2, 3), surround=FRAME, reveal=.05, cornice=(0, 0),
      pitched=1, pitch=.85, eaves=.4, knee=.7, chimney=.8, corners=.14, porch=.25, full=.1, roof="#4b4d52 #3f4145 #6b4a40 #7d4634 #5b5f63", roof_skin=SLATE),
    F("falu cottage", "#7d2f25 #842f25 #75291f #8a3428 #7d2f25 #d9bf7c #e6e2d6", skin=DECK, trim="#f1efe7", sash="#f4f2ea", accent="#2f4a3a #22303f #4a3a2c", fh=2.5, gh=2.6, bay=3.0, ww=1.0, wh=1.2, sill=.85, panes=(2, 3), surround=FRAME, reveal=.05, cornice=(0, 0),
      pitched=1, pitch=.8, eaves=.4, knee=.6, chimney=.85, corners=.15, porch=.4, full=.15, roof="#8a4a38 #7d4634 #9a5a48 #3f4145", roof_skin=TILE),
    # (what Reykjavik and Akureyri built of cement and sea sand from the 1930s on: smooth walls, square windows, a low roof of corrugated iron)
    F("iceland concrete", "#dcd8cc #cfcabc #e3dccb #c6c2b6 #d9cfae #d3d6d4 #c9b79a #b9bfc0", skin=STUCCO, trim="#e9e6dc #c9c4b8", sash="#f0ede4 #5b4030", accent="#7a2f28 #35604f #22405f", fh=2.8, gh=3.3, bay=2.9, ww=1.45, wh=1.35, sill=.9, panes=(2, 1), surround=NONE, reveal=.1, band=.15, cornice=(.1, .3),
      pitched=.65, pitch=.36, kind="hipped", eaves=.25, balcony=SLAB, balconies=.35, shops=.6, chimney=.4, stain=.25, roof="#8e3a2c #4a5a4c #55585a #7a3a30", roof_skin=SEAM),
    F("iron clad house", "#e6e3da #d9d6cc #b9c4c6 #8d3a32 #c9a75a #5c7a86 #7f9585 #a9a79e #3f4a52", skin=SEAM, trim="#f1efe7", sash="#f4f2ea", accent="#5b231d #22303f #2f4a3a", fh=2.7, gh=2.8, bay=2.7, ww=1.0, wh=1.35, sill=.8, panes=(2, 2), surround=FRAME, reveal=.05, cornice=(0, 0),
      pitched=1, pitch=.8, eaves=.2, knee=.4, chimney=.5, corners=.11, roof="#8d3a32 #7d4a40 #55585a #4a6a5a #3f5a78 #8f9496", roof_skin=SEAM),
    F("arctic cabin", "#8d3a32 #c9a040 #4a6f8f #4f7a5c #b5623a #7d2f28 #5f8a9a", skin=DECK, trim="#f1efe7", sash="#f4f2ea", fh=2.6, gh=2.6, bay=2.9, ww=1.0, wh=1.15, sill=.9, panes=(2, 1), surround=FRAME, reveal=.05, cornice=(0, 0), pitched=1, pitch=.85, eaves=.25, knee=.5, corners=.12, roof="#3f4145 #55585a #6b6d6e", roof_skin=FELT),
    F("tarred house", "#2b2622 #332c26 #241f1c #e6e3da #7d2f25", skin=DECK, trim="#efece2", sash="#f4f2ea", accent="#5b231d #2f4a3a #f0ece0", fh=2.4, gh=2.5, bay=2.7, ww=.9, wh=1.05, sill=.8, panes=(2, 3), surround=FRAME, reveal=.05, cornice=(0, 0), pitched=1, pitch=.9, eaves=.25, chimney=.7, roof="#5c6b3a #66743f #55585a", roof_skin=STUCCO),
    F("log izba", "#6b5138 #5f4631 #7a5f44 #8a6a3c #4f7a6a #a8762f #5c7a94", skin=DECK, trim="#e9e4d6 #6fa0b4 #dfe3df", sash="#f2efe6", fh=2.7, gh=2.8, bay=1.9, ww=.85, wh=1.25, sill=.8, panes=(2, 2), surround=HOOD, reveal=.06, cornice=(0, 0), pitched=1, pitch=.8, eaves=.45, chimney=.8, gable=.8, corners=.18, roof="#77797b #8a4a38 #4a6a5a #7d8184", roof_skin=SEAM),
    # --- Britain and Ireland
    F("forest cottage", "#8f5a47 #96604b #864f3e #a06a54 #9a6650 #e3ddcc #ddd5c0", skin=BRICK, trim="#efeadd", sash="#f2efe7", accent=_COTTAGE, fh=2.45, gh=2.5, bay=2.7, ww=1.05, wh=1.1, sill=.8, panes=(2, 3), arch=1, surround=LINTEL, reveal=.08, cornice=(0, 0),
      pitched=1, kind="hipped", pitch=.95, eaves=.3, knee=.3, chimney=.95, porch=.45, full=.05, roof=_CLAY + " #4f5256", roof_skin=SLATE),
    F("thatched cottage", "#e9e4d6 #ece8dc #e6dfcc #e3d8bd #e9e4d6 #efe6d0", skin=STUCCO, trim="#3a2c22 #efeadd", sash="#f2efe7 #3a2c22", accent=_COTTAGE, fh=2.35, gh=2.3, bay=2.9, ww=.95, wh=.95, sill=.8, panes=(2, 3), surround=NONE, reveal=.14, cornice=(0, 0),
      pitched=1, kind="hipped", pitch=1.15, eaves=.55, knee=.2, thick=.42, thatch=True, chimney=.95, frame=.4, boards=(0, 0, .1), roof=_THATCH, roof_skin=THATCH),
    F("village villa", "#8f5a47 #96604b #864f3e #a06a54 #d9cdb2 #e3ddcc", skin=BRICK, trim="#efeadd", sash="#f2efe7", accent=_COTTAGE, fh=2.7, gh=2.8, bay=2.8, ww=1.15, wh=1.5, sill=.75, panes=(2, 2), arch=1, surround=LINTEL, reveal=.1, cornice=(0, 0), pitched=1, pitch=.85, eaves=.35, projecting=.4, chimney=.95, porch=.4, full=.05, gable=.4, roof="#4b4e54 #55575b #7d4a3a #8a5a48", roof_skin=SLATE),
    F("cotswold", "#c3ab7c #b89f70 #cbb489 #ad9569 #bfa87c", skin=RUBBLE, trim="#d3c096 #c6b083", sash="#efeae0 #cfc8b4 #6f7f6a", accent="#4f5f4a #3a4a52 #6f7f6a #e9e6dc", fh=2.6, gh=2.6, bay=3.0, ww=1.2, wh=1.15, sill=.8, panes=(3, 2), surround=HOOD, reveal=.18, cornice=(0, 0), pitched=1, pitch=1.15, eaves=.12, knee=.3, chimney=.95, gable=.1, thick=.09, roof="#8f8469 #7d735c #9a8f76 #6f6a58", roof_skin=SLABS),
    F("dales stone", "#8d8270 #7d7363 #988c78 #6f6759", skin=RUBBLE, trim="#a89b84 #b5a88f", sash="#f2efe7", accent=_COTTAGE, fh=2.6, gh=2.6, bay=2.9, ww=1.0, wh=1.25, sill=.8, panes=(2, 2), surround=LINTEL, reveal=.16, cornice=(0, 0), pitched=1, pitch=.7, eaves=.1, chimney=.95, gable=.05, thick=.09, roof="#6f6a5e #5f5c54 #7a7466", roof_skin=SLATE),
    F("whitewashed cottage", "#eceae2 #efede6 #e6e3d8 #eceae2 #d9c9a0 #c9d2cf #c9a79c", skin=STUCCO, trim="#eceae2 #2b2b2d #dcd6c6", sash="#f2efe7", accent="#22405f #2f5a4a #6b2320 #2b2b2d #c0a040", fh=2.5, gh=2.5, bay=3.0, ww=.9, wh=1.15, sill=.8, panes=(2, 2), surround=NONE, reveal=.18, cornice=(0, 0), pitched=1, pitch=.85, eaves=.08, dado=(0, .3, .45), chimney=.95, gable=.05, thick=.09, roof="#4b4e54 #55575b #43464b", roof_skin=SLATE),
    F("harled house", "#e6e2d6 #dcd6c6 #d3cbb8 #cfc8ba #e6d9bc", skin=STUCCO, trim="#a89f8f #8d8577", sash="#f2efe7", accent=_COTTAGE, fh=2.8, gh=2.8, bay=3.1, ww=1.0, wh=1.55, sill=.75, panes=(2, 2), surround=FRAME, reveal=.14, cornice=(0, 0), pitched=1, pitch=.9, eaves=.06, knee=.2, chimney=.95, gable=.05, thick=.09, roof="#4b4e54 #43464b #55575b", roof_skin=SLATE),
    F("scots tenement", "#a8957a #9a8469 #8a7a66 #a0614c #b09c80 #94543f", skin=ASHLAR, trim="#b8a68a #a8957a", sash="#f2efe7 #3a3f3c", accent=_COTTAGE, fh=3.4, gh=3.6, bay=2.5, ww=1.1, wh=2.0, sill=.7, panes=(1, 2), surround=FRAME, reveal=.18, band=.4, cornice=(.35, .4), pitched=.85, pitch=.7, eaves=.1, projecting=.45, chimney=.95, gable=0, roof="#4b4e54 #55575b", roof_skin=SLATE),
    # the shopping streets cut through London after 1880: red brick banded with cream stone, and the white stone of the banks
    F("red london brick", "#a5523f #96493a #b0634a #8d4a3c #b5735a #9c5a48", skin=BRICK, trim="#e6d9c0 #d9c3a4 #e9e2d2", sash="#f2efe7 #e9e4d6", accent="#1d2a3a #17261f #4f1a1a #141416", fh=3.35, gh=4.1, bay=1.9, ww=1.05, wh=1.95, sill=.7, panes=(2, 2), arch=1, surround=FRAME, band=.7, base=.5, cornice=(.4, .55), pitched=.75, pitch=.95, gable=.35, eaves=.05, projecting=.3, chimney=.95, roof="#4b4e54 #55575b #7d4634", roof_skin=SLATE),
    F("portland stone", "#dedbd1 #d3cfc3 #e4e1d8 #c9c5b8", skin=fa.ASHLAR, trim="#e4e1d8 #d6d2c6", sash="#3a3f3c #e9e6dc", accent="#1d2a3a #17261f #141416", fh=3.5, gh=4.6, bay=2.3, ww=1.2, wh=2.1, sill=.6, panes=(2, 2), surround=FRAME, band=.8, base=.9, cornice=(.5, .7), pitched=.4, kind="mansard", roof="#4b4e54 #55575b", roof_skin=SLATE),
    F("half timbered", "#e9e2d0 #e3d6b8 #e6dcc4 #d9b98a #c98f6b #d3a878 #b9c0a4 #e9e2d0", skin=STUCCO, trim="#3a2c22 #4a3728", sash="#efece2", accent="#4a6a4a #6b3a24 #3f5a6a #7a2f28", fh=2.6, gh=2.7, bay=2.0, ww=.85, wh=1.15, sill=.85, panes=(2, 2), surround=NONE, reveal=.08, shutters=.35, cornice=(0, 0),
      pitched=1, pitch=1.15, eaves=.3, knee=.3, gable=.6, frame=1, jetty=.28, chimney=.6, boards=(0, 0, .15), roof="#8e5238 #7d4634 #94614b #6f4a40", roof_skin=TILE),
    # Alsace paints its timbered houses in full colors side by side: ochre, salmon, brick red, sky blue, leaf green, white
    F("alsatian house", "#dcae58 #d38c6e #b75f49 #a3bdcc #a9b98a #efe8d8 #e8cb7c #dba896 #cf8542 #e9dcc0 #92adc0 #f0e6cc #e6c08c", skin=STUCCO, trim="#3a2c22 #4a3728", sash="#efece2", accent="#4a6a4a #6b3a24 #3f5a6a #7a2f28", fh=2.6, gh=2.7, bay=2.0, ww=.85, wh=1.15, sill=.85, panes=(2, 2), surround=NONE, reveal=.08, shutters=.7, cornice=(0, 0),
      pitched=1, pitch=1.15, eaves=.3, knee=.3, gable=.6, frame=1, jetty=.28, chimney=.6, boards=(0, 0, .15), roof="#8e5238 #7d4634 #94614b #6f4a40", roof_skin=TILE),
    # the plastered houses that stand between the timbered ones in Colmar and Strasbourg: windows framed in the pink sandstone of the Vosges, wooden shutters, the same steep roof
    F("alsatian town house", "#e4c98f #dba97c #ead9b4 #c98468 #d6b06a #b4bfae #a3b5c2 #efe4cc #cc9156 #b5675a #e2bda4", skin=STUCCO, trim="#cfab9b #c49f90 #d8bbab #d9cdb8", sash="#efece2", accent="#4a6a4a #6b3a24 #3f5a6a #7a2f28 #8a8478", fh=2.85, gh=3.3, bay=2.2, ww=1.0, wh=1.6, sill=.75, panes=(2, 2), surround=FRAME, reveal=.11, shutters=.8, band=.18, cornice=(.18, .28),
      pitched=1, pitch=1.05, eaves=.3, gable=.25, chimney=.8, roof="#8e5238 #7d4634 #94614b #6f4a40", roof_skin=TILE),
    # the plastered houses of Franconia's and Swabia's old towns: their gable to the street, storey over storey of small attic windows in it, under very steep red beaver tails (Rothenburg, Dinkelsbuehl)
    F("franconian town house", "#e8dcc0 #dfc9a0 #e3cfae #d9b48c #d8a58a #cdd0b8 #c8d0d0 #ece6d6 #d4a96c #e6d6c4", skin=STUCCO, trim="#e9e2d2 #d9cdb8 #cfc0a4 #d8c8b4", sash="#efece2", accent="#4a6a4a #5a4030 #6b3a24 #7a2f28 #4a5a5a", fh=2.75, gh=3.2, bay=2.0, ww=.95, wh=1.4, sill=.8, panes=(2, 3), surround=FRAME, reveal=.1, shutters=.4, band=.12, cornice=(.14, .16),
      pitched=1, pitch=1.4, eaves=.22, gable=.78, chimney=.6, roof="#9a4a32 #a3573c #8e4430 #ab6246 #84503c", roof_skin=TILE),
    # --- France and the Low Countries
    F("old french town", "#e3dccb #d9d1bf #ece6d8 #d6cfc2 #e6d9bc #cfcabf #dfd6c6 #e8e2d6", skin=STUCCO, trim="#e3dccb #d9d1bf", sash="#eeeade #d9d4c6 #cfd2cf", accent="#d6d2c6 #b9bdb9 #8f958f #6f6a60 #e3dfd4", fh=2.95, gh=3.7, bay=2.2, ww=1.0, wh=2.0, sill=.3, panes=(2, 3), surround=NONE, reveal=.2, shutters=.6, band=.3, cornice=(.28, .3), pitched=.95, pitch=.8, kind="mansard", eaves=0, balcony=JULIET, balconies=.75, chimney=.9, sides=.15, shops=.45, thick=.1, roof="#7b838a #6d757d #8a5a48 #7a4e3e", roof_skin=SEAM),
    # the small houses round Paris, built by the hundred thousand from 1900 to 1940: cream render, or the rough rusty millstone of the Marne with bands of brick, under steep flat tiles
    F("pavillon", "#e6dfcd #ddd3bd #e9e4d8 #d6cab2 #e3d6b8 #cfc6b4 #d9c9a8", skin=STUCCO, trim="#e9e4d8 #ece6d8 #d9d1bf #a5806a", sash="#eeeade #e9e6dc #8a8f8c", accent="#8f958f #5f6f66 #7a4a38 #e3dfd4 #6f6a60", fh=2.8, gh=2.9, bay=3.0, ww=1.1, wh=1.4, sill=.85, panes=(2, 3), surround=LINTEL, reveal=.18, shutters=.75, cornice=(0, 0), pitched=1, pitch=.95, eaves=.35, gable=.45, knee=.3, chimney=.95, roof="#8a4f3a #7d4634 #94614b #6f4a40 #55585c", roof_skin=TILE),
    F("millstone pavillon", "#a8794f #9a6e4a #b08a5f #94683f #a3835c", skin=RUBBLE, trim="#a5553f #e3dccb #b8674e", sash="#eeeade #e9e6dc", accent="#8f958f #5f6f66 #7a4a38 #e3dfd4", fh=2.9, gh=3.0, bay=2.9, ww=1.1, wh=1.6, sill=.8, panes=(2, 3), arch=1, surround=LINTEL, reveal=.2, shutters=.7, band=.6, cornice=(0, 0), pitched=1, pitch=1.0, eaves=.4, gable=.6, knee=.35, chimney=.95, roof="#8a4f3a #7d4634 #94614b #55585c", roof_skin=TILE),
    # (what most of France's towns are of, beyond Paris: two or three plain floors of render or pale stone, tall windows with shutters, slates or flat tiles, hardly a balcony)
    # (Dijon, Beaune, Auxerre: cut stone from the quarries behind the vineyards)
    F("burgundian town house", "#d8cbae #cfc0a0 #dccfb4 #c8b896 #d3c4a4 #bfb294", skin=ASHLAR, trim="#ded3bc #d0c3a8", sash="#efece4 #e3dfd4 #cfd2cf #b3b9b2", accent="#8f9aa0 #6f8796 #a7b0ab #c9ccc6 #7d8a80 #e6e2d8", fh=2.8, gh=3.2, bay=2.6, ww=.95, wh=1.8, sill=.5, panes=(2, 3), surround=FRAME, reveal=.2, shutters=.75, band=.2, cornice=(.16, .2), pitched=1, pitch=.95, eaves=.3, knee=.15, gable=.08, chimney=.95, balcony=JULIET, balconies=.07, sides=.12, shops=.4, thick=.09, roof="#4f535a #5c6067 #7a4e3e #8a5a48 #6b4a3e", roof_skin=SLATE),
    F("french town house", "#e2d9c6 #d8cdb6 #eae2d0 #d3c6ac #dfd2ba #ccc3b0 #e6d9bd #d6cfc2", skin=STUCCO, trim="#ded3bc #d0c3a8", sash="#efece4 #e3dfd4 #cfd2cf #b3b9b2", accent="#e6e2d8 #c9ccc6 #a7b0ab #8f9aa0 #b7a78c #7d8a80 #8a5a48", fh=2.8, gh=3.2, bay=2.6, ww=.95, wh=1.8, sill=.5, panes=(2, 3), surround=FRAME, reveal=.2, shutters=.75, band=.2, cornice=(.16, .2), pitched=1, pitch=.95, eaves=.3, knee=.15, gable=.08, chimney=.95, balcony=JULIET, balconies=.07, sides=.12, shops=.4, thick=.09, roof="#4f535a #5c6067 #7a4e3e #8a5a48 #6b4a3e", roof_skin=SLATE),
    F("breton granite", "#9a9486 #8a8478 #a59f90 #7f7a6e #e6e3da", skin=RUBBLE, trim="#aaa496 #b5af9f", sash="#eeece2", accent="#3a5f7a #4f7a8a #7a2f28 #e6e3da", fh=2.7, gh=2.7, bay=3.3, ww=.95, wh=1.35, sill=.75, panes=(2, 3), surround=LINTEL, reveal=.2, shutters=.35, cornice=(0, 0), pitched=1, pitch=1.05, eaves=.2, knee=.3, chimney=.95, gable=0, thick=.09, roof="#4b4e54 #43464b #55575b", roof_skin=SLATE),
    F("provence", "#d0b188 #dabf9b #c59b70 #d5a77f #cbb08e #c7b490 #e1cfac", skin=STUCCO, trim="#d8c9a8 #c9b48c", sash="#e8e2d2 #8fa3a0", accent="#8fa3a0 #7f9aa8 #9aa88a #a5b0a8 #7a5a48", fh=2.9, gh=3.1, bay=2.9, ww=.95, wh=1.5, sill=.7, panes=(2, 3), surround=FRAME, reveal=.25, shutters=.95, cornice=(.18, .2), pitched=.97, pitch=.32, eaves=.3, gable=.05, chimney=.6, thick=.09, roof="#b57f5a #a87350 #c08f6a #a0694a", roof_skin=TILE),
    F("basque house", "#efece2 #ece8dc #efece2 #e6e0d0", skin=STUCCO, trim="#7a2a22 #3f5a3a #7a2a22", sash="#efece2", accent="#7a2a22 #7a2a22 #3f5a3a", fh=2.8, gh=2.9, bay=2.8, ww=1.0, wh=1.35, sill=.8, panes=(2, 2), surround=NONE, reveal=.14, shutters=.9, cornice=(0, 0), pitched=1, pitch=.45, eaves=.7, gable=.8, frame=.35, thick=.09, roof="#a8623f #9a5a3c", roof_skin=TILE),
    # (Delft, Leiden, Haarlem, Utrecht: lower than Amsterdam's canals and browner. Many fronts were painted or given a straight cornice, hardly one is black, few keep their hoist, and a window stands under a flat arch of brick, not under a stone)
    F("dutch town house", "#ac9276 #9e6b4d #96786e #8a5a46 #b07a5a #7d4e3c #a5826a #9c6248 #4a3c36 #ece5d9 #dfdad1 #dccfbb #ece9e1", skin=BRICK, trim="#efeadd #e4dcc8", sash="#f4f1e8 #f4f1e8 #2b3a34", accent="#17301f #1d2a3a #4f1a1a #2b3a34", fh=3.15, gh=3.6, bay=1.85, ww=1.1, wh=1.9, sill=.6, panes=(2, 3), surround=NONE, reveal=.08, cornice=(.4, .6), pitched=.95, pitch=1.15, eaves=.08, gable=.7, chimney=.7, roof="#bd5f35 #b35730 #c46e44 #a2583c #5f4a42 #4e4a49", roof_skin=TILE),
    F("flemish house", "#a56955 #ad7560 #9a604e #a87362 #b88568 #94604f #ece4d6 #e6d9c5 #ece7dc #dfc8a6", skin=BRICK, trim="#efeadd", sash="#e6dcc8 #ddd2ba #f4f1e8 #2b3a34", accent="#17301f #1d2a3a #4f1a1a", fh=3.0, gh=3.3, bay=1.9, ww=1.0, wh=1.75, sill=.7, panes=(2, 2), surround=NONE, reveal=.1, cornice=(.15, .25), pitched=.95, pitch=1.1, eaves=.08, gable=.7, chimney=.7, roof="#8a5240 #6b3f33 #4b4d52", roof_skin=TILE),
    # --- the Alps and the middle of Europe
    F("salzkammergut", "#efeade #f1ede2 #ece7da #f1ede2 #e3cf9f #dcbf86 #c9a79c #d8d2c0", skin=STUCCO, trim="#e6e0d0 #5a493b", sash="#efece2 #6b4a30", accent="#2f4034 #3f2c20 #4a5f4a #54392a #2f4034", thick=.1, fh=2.6, gh=2.7, bay=2.3, ww=.85, wh=1.15, sill=.8, panes=(2, 3), surround=FRAME, reveal=.18, shutters=.6, cornice=(0, 0),
      pitched=1, pitch=.95, eaves=.95, knee=.4, gable=.9, balcony=TIMBER, balconies=.6, chimney=.8, band=3, boards=(0, .1, .25, .5), roof="#6a645c #5c5650 #746d64 #57504a #7d766c", roof_skin=SLATE),
    F("salzkammergut barn", "#6f4a30 #7d5436 #5c3f2a #8a5f3e #6b5a4a #7a6a58", skin=DECK, trim="#57473a #665445", sash="#e6e0d0 #5c3f2a", accent="#54392a #2f4034", fh=2.5, gh=2.6, bay=2.5, ww=.8, wh=1.0, sill=.85, panes=(2, 2), surround=FRAME, reveal=.06, cornice=(0, 0), thick=.1, pitched=1, pitch=.95, eaves=.9, knee=.3, gable=.85, balcony=TIMBER, balconies=.5, chimney=.5, boards=(0, .2, .5), roof="#6a645c #5c5650 #746d64", roof_skin=SLATE),
    F("walser chalet", "#5a3f2a #4a3322 #6b4e35 #3f2c1f #6f5a46", skin=DECK, trim="#4a3322", sash="#efece2", accent="#7a2f28 #3f5a3a #e6e0d0", fh=2.4, gh=2.7, bay=1.7, ww=.8, wh=1.0, sill=.8, panes=(2, 2), surround=FRAME, reveal=.06, shutters=.7, cornice=(0, 0), pitched=1, pitch=.5, eaves=1.3, gable=.9, balcony=TIMBER, balconies=.9, chimney=.8, boards=(0, .1, .3), roof="#6f6a62 #5c5852 #7d776d", roof_skin=SLABS),
    # the same houses on a whitewashed ground floor of stone, where kitchen, cellar or shop is: boards begin a floor up (band=3)
    F("walser chalet on stone", "#ece8dc #e6e0d0 #dcd6c8 #f1ede2", skin=STUCCO, trim="#6b4e35 #5a3f2a #57422f", sash="#efece2", accent="#7a2f28 #3f5a3a #e6e0d0", fh=2.4, gh=2.7, bay=1.7, ww=.8, wh=1.0, sill=.8, panes=(2, 2), surround=FRAME, reveal=.14, shutters=.7, band=3, cornice=(0, 0), pitched=1, pitch=.5, eaves=1.3, gable=.9, balcony=TIMBER, balconies=.9, chimney=.8, boards=(0, .1, .3), roof="#6f6a62 #5c5852 #7d776d", roof_skin=SLABS),
    # round the Jungfrau: broad low gables of honey to red-brown boards under clay tiles, small panes in rows, a balcony along every floor; and the pale hotels of 1900
    F("oberland chalet", "#5e4735 #6a503a #4b3a2d #7a5f42 #44362b #8a6c48 #5a4535", skin=DECK, trim="#4f3726 #5f4632", sash="#efece2", accent="#3f5a3a #7a2f28 #2f4a34 #8a3a2a", fh=2.5, gh=2.7, bay=1.9, ww=.95, wh=1.15, sill=.8, panes=(2, 2), surround=FRAME, reveal=.06, shutters=.85, cornice=(0, 0), pitched=1, pitch=.45, eaves=1.4, gable=.95, balcony=TIMBER, balconies=.95, chimney=.85, boards=(0, 0, .1), roof="#6b4d40 #755645 #5f4a40 #7d5f4e #5f5852 #6f6a62", roof_skin=SLATE),
    F("oberland chalet on stone", "#ece8dc #e9e4d6 #f1ede2 #e3dccb #ddd8cc", skin=STUCCO, trim="#6b4e35 #5a3f2a #57422f", sash="#efece2", accent="#3f5a3a #7a2f28 #2f4a34 #8a3a2a", fh=2.5, gh=2.7, bay=1.9, ww=.95, wh=1.15, sill=.8, panes=(2, 2), surround=FRAME, reveal=.14, shutters=.85, band=3, cornice=(0, 0), pitched=1, pitch=.45, eaves=1.4, gable=.95, balcony=TIMBER, balconies=.95, chimney=.85, boards=(0, 0, .1), roof="#6b4d40 #755645 #5f4a40 #7d5f4e #5f5852 #6f6a62", roof_skin=SLATE),
    F("oberland hotel", "#efe9dc #e8dcc0 #e3cf9f #f1ece0 #dfe0d6 #e6d3b4", skin=STUCCO, trim="#f1ece0 #d8cdb4 #7a5637", sash="#efece2", accent="#3f5a3a #5f7a5a #6b3a24 #4f6a78", fh=3.0, gh=3.4, bay=2.7, ww=1.05, wh=1.7, sill=.6, panes=(2, 2), surround=FRAME, reveal=.18, shutters=.7, band=.25, cornice=(.1, .2), pitched=1, pitch=.6, eaves=.9, balcony=TIMBER, balconies=.8, chimney=.8, roof="#654b40 #5f5852 #55504b #75564a", roof_skin=SLATE),
    # the towns on the valley floors, which grew with the railway and its guests: three to five floors under render, white and cream, shutters at every window, a broad roof of brown tiles
    F("swiss town house", "#f1ede2 #ece6d6 #f3f0e8 #e8dcc0 #efe3c4 #e2ddd0 #ead2b0 #dcdcd4", skin=STUCCO, trim="#e6dfcf #d8cdb4 #c9bca0", sash="#efece2", accent="#3f5a3a #5f7a5a #6b3a24 #4f6a78 #7a7a72", fh=2.95, gh=3.4, bay=2.6, ww=1.05, wh=1.55, sill=.75, panes=(2, 2), surround=FRAME, reveal=.18, shutters=.85, cornice=(.1, .2), pitched=1, pitch=.62, eaves=.75, gable=.5, balcony=SLAB, balconies=.45, chimney=.85, shops=.5, roof="#7d5a48 #6f4a3c #85604c #5f5852", roof_skin=SLATE),
    F("engadine house", "#e9e2d0 #e3d6b8 #dcc9a0 #e6dcc4 #d3b98a", skin=STUCCO, trim="#d8cdb4 #a89a80", sash="#e6e0d0 #54392a", accent="#54392a #3f5a3a", fh=2.7, gh=3.1, bay=3.0, ww=.85, wh=.95, sill=.95, panes=(2, 2), surround=FRAME, reveal=.42, shutters=.3, cornice=(0, 0), pitched=1, pitch=.45, eaves=.5, gable=.85, chimney=.8, roof="#6f6a62 #5c5852", roof_skin=SLABS),
    # Riga beyond its old town: five and six floors from 1900 to 1914, tall windows with a cross of brown wood, bays that run up to a gable, sheet metal roofs
    F("riga tenement", "#cfc7b2 #b9b5a8 #d8cda6 #a5afae #c6ad8f #dfd9c8 #b99c7c #9aa294 #d9c3a6 #8f9698", skin=STUCCO, trim="#e2dccb #d2c9b4 #b7b2a5", sash="#5b4030 #6a4a36 #e9e5da #3f4a40", accent="#4a3426 #2f3f38 #5b231d", fh=3.6, gh=4.0, bay=2.35, ww=1.15, wh=2.15, sill=.7, panes=(2, 3), rhythm=(EVEN, PAIRS), surround=HOOD, reveal=.2, band=.45, base=.9, cornice=(.45, .6), brackets=True, pitched=.75, kind="hipped", pitch=.45, eaves=.2, projecting=.35, canted=True, balcony=JULIET, balconies=.3, chimney=.8, stain=.25, sides=.05, roof="#6f7477 #5b6063 #7d3f33 #868b8c", roof_skin=SEAM),
    # Lodz, Katowice, the streets of Poznan: three and four floors of plaster gone gray with a century of coal, hoods over tall windows, one iron balcony over the gate, a bare brick fire wall at each side, tar on the roof
    F("polish tenement", "#b9ad97 #a69b87 #c8bca3 #99917f #cfbd97 #8e8b83 #b79977 #c4a68a #aeb0a2", skin=STUCCO, trim="#cfc5b0 #b5aa95 #ddd4c0", sash="#ece9e0 #6a4a36 #e2ddd0", accent="#4a3426 #35473d #5a4a3c", fh=3.5, gh=3.8, bay=2.3, ww=1.1, wh=2.0, sill=.75, panes=(2, 3), surround=HOOD, reveal=.18, band=.6, base=.5, cornice=(.5, .6), brackets=True, pitched=.5, pitch=.3, eaves=.12, balcony=JULIET, balconies=.22, chimney=.95, stain=.5, sides=.03, roof="#3f4144 #54575a #6b4a3c", roof_skin=FELT),
    F("town of the middle", "#e3cf9f #d9b98a #e6dcc4 #c9b7a0 #d9a98a #c9cdb4 #b9c4c0 #e2c3a8 #d3d6cb #cf9a7a", skin=STUCCO, trim="#efe9d9", sash="#efeadd", accent="#4a3a2c #2f4a3a #5b231d", fh=3.1, gh=3.5, bay=2.3, ww=1.05, wh=1.65, sill=.75, panes=(2, 2), surround=HOOD, reveal=.16, band=.5, cornice=(.4, .45), pitched=1, pitch=.85, eaves=.2, gable=.35, chimney=.8, roof="#8e5238 #7d4634 #94614b", roof_skin=TILE),
    # --- Italy and its islands
    F("ligurian tower", "#e2bca6 #dfb09a #e6c6b2 #ead9bd #e8d2ac #e0d0b8 #d2c7b2 #d9cbae #d6d6d2 #e0dcd2 #e8cb94 #e3c086 #d0c8a4 #d2a65c #cf9470 #a9523f #cb8c78", skin=STUCCO, trim="#e9dfc8 #dfd0b0", sash="#e8e2d2 #5b4030", accent="#24402f #2b4a36 #3d6b4c #2f4f3c #3f7358 #28503a #4d7d5a #35604a #a0623a #8a5a30", fh=2.85, gh=2.95, bay=2.9, ww=.88, wh=1.5, sill=.8, panes=(2, 3), surround=FRAME, reveal=.18, shutters=.95, band=.32,
      cornice=(.16, .22), pitched=.64, pitch=.26, eaves=.34, gable=.15, sides=.9, balcony=LONG, balconies=.93, chimney=.5, stain=.3, thick=.14, roof="#8f887a #7f786b #9a9181 #746e63 #a56a4c #b07a5a #9a6044", roof_skin=SLABS),
    F("ligurian tiled", "#e8d3b0 #dfb29c #e8ca98 #e9dbc3 #d4c8b2 #e5c3ae #d9d8d2 #dcbd8e #cf9672 #cda258 #dda791 #c9917c", skin=STUCCO, trim="#e9dfc8 #dfd0b0", sash="#e8e2d2 #5b4030", accent="#24402f #2b4a36 #3d6b4c #2f4f3c #3f7358 #28503a #4d7d5a #35604a #a0623a #8a5a30", fh=2.85, gh=2.95, bay=2.9, ww=.88, wh=1.5, sill=.8, panes=(2, 3), surround=FRAME, reveal=.18, shutters=.95, band=.32,
      cornice=(.16, .22), pitched=.64, pitch=.26, eaves=.34, gable=.15, sides=.9, balcony=LONG, balconies=.93, chimney=.5, stain=.3, thick=.14, roof="#b07050 #a56a4c #bd7f5c #9a6044 #b98a68", roof_skin=TILE),
    # Positano, Amalfi, Capri: limewashed boxes that climb the cliff, a terrace on every roof, arches to the sea; white and cream most of them, the rest in rose, ochre and brick faded by salt
    F("amalfi white", "#f1ede2 #eee7d6 #f3f0e8 #ece2cc #efe9dc #e9dcc2", skin=STUCCO, trim="#f1ede2 #e6dcc4", sash="#5b4030 #efeadd #3f6a5a", accent="#3f6a5a #5b4030 #4f7f8f #2f5a48", fh=3.1, gh=3.2, bay=3.0, ww=1.05, wh=1.9, sill=.35, panes=(2, 2), arch=1, surround=NONE, reveal=.26, shutters=.45, cornice=(.06, .55),
      balcony=RUNNING, balconies=.5, pitched=.12, pitch=.34, eaves=.2, sides=.7, chimney=.35, thick=.09, stain=.18, roof="#d8c6a8 #cdb594 #c98f6b #dcd2be", roof_skin=TILE),
    F("amalfi pastel", "#e3b9a0 #e6c48e #d99f82 #e8cfa6 #cf8a6c #e2b7ae #d9ac62 #e9d6b4", skin=STUCCO, trim="#f1ede2 #e9dfc8", sash="#5b4030 #efeadd", accent="#3f6a5a #5b4030 #2f5a48", fh=3.1, gh=3.2, bay=2.9, ww=1.0, wh=1.9, sill=.35, panes=(2, 2), arch=1, surround=FRAME, reveal=.24, shutters=.7, cornice=(.08, .5),
      balcony=RUNNING, balconies=.5, pitched=.25, pitch=.34, eaves=.25, sides=.7, chimney=.35, thick=.09, stain=.22, roof="#d8c6a8 #cdb594 #b07050 #a56a4c", roof_skin=TILE),
    F("venetian house", "#ac6853 #ba7d62 #9f5846 #c28c6c #cea980 #c8b190 #935d4d #d6c1a5", skin=STUCCO, trim="#e3dac4 #d8ceb8", sash="#5b4030 #e8e2d2", accent="#2f4a3a #4a3a2c #35503c", fh=3.3, gh=3.3, bay=2.3, ww=.95, wh=1.95, sill=.55, panes=(2, 3), arch=2, surround=FRAME, reveal=.16, shutters=.7, band=.2, base=.3, cornice=(.25, .25), pitched=.98, kind="hipped", pitch=.36, eaves=.25, chimney=.9, balcony=JULIET, balconies=.3, thick=.09, roof="#a8623f #9a5a3c #b57350 #8e5238", roof_skin=TILE),
    F("burano house", "#c2402f #2f6fa8 #d99a2f #4f9a5a #b04f8a #d96a35 #e6c83f #5fa8b8 #8a4fa0 #d98aa0 #efeade", skin=STUCCO, trim="#efece2", sash="#efece2 #5b4030", accent="#2f5a3f #4a3a2c #22405f", fh=2.8, gh=2.9, bay=2.5, ww=.95, wh=1.45, sill=.8, panes=(2, 2), surround=FRAME, reveal=.14, shutters=.85, cornice=(0, 0), pitched=1, pitch=.36, eaves=.2, gable=0, chimney=.7, thick=.09, roof="#a8623f #9a5a3c #b57350", roof_skin=TILE),
    # what is left of the towers that great families lived in: sheer rough stone, a small window here and there, the top taken down long ago and tiled over
    F("tower house", "#b8925c #ae8852 #bf9b66 #a88452", skin=RUBBLE, trim="#b8a27c #ae9670", sash="#5b4030 #4a3a2c", accent="#4a3a2c #5b4030", fh=3.9, gh=4.6, bay=4.2, ww=.85, wh=1.55, sill=1.0, panes=(2, 2), arch=1, surround=LINTEL, reveal=.32, shutters=.1, sides=.4, cornice=(0, 0),
      pitched=1, kind="hipped", pitch=.3, eaves=.35, chimney=.2, roof="#a56a4c #9a6044 #b07a5a", roof_skin=TILE),
    F("tuscan stone", "#b8a27e #a8936f #c4b08c #9a8664 #d9bd8c #d3b083", skin=RUBBLE, trim="#c9b48c #a88a66", sash="#5b4030 #6f5a44", accent="#5b4030 #35503c #6b4a30", fh=3.0, gh=3.2, bay=3.3, ww=.95, wh=1.45, sill=.85, panes=(2, 2), arch=1, surround=LINTEL, reveal=.28, shutters=.45, cornice=(0, 0), pitched=1, pitch=.34, eaves=.45, gable=.1, chimney=.7, thick=.09, roof="#a56a4c #9a6044 #b07a5a #8e5840", roof_skin=TILE),
    F("apulian white", "#efece4 #f1efe8 #ece8dc #efece4 #e6dcc4", skin=STUCCO, trim="#d8c9a8 #e6dcc4", sash="#5b6f5a #7a5a3a #e8e2d2", accent="#4f6a5a #35608a #7a5a3a", fh=3.4, gh=3.5, bay=3.0, ww=.95, wh=1.75, sill=.3, panes=(2, 2), surround=FRAME, reveal=.28, cornice=(.12, .3), balcony=JULIET, balconies=.6, roof="#cfc8b8 #bdb6a6 #d8d2c4"),
    # --- Spain, Portugal and the islands
    F("andalusian white", "#f1efe8 #efece4 #f3f1ea #efece4 #ece6d6", skin=STUCCO, trim="#f1efe8 #d8b06a #7f8f9a", sash="#5b4030 #4a3a2c", accent="#5b4030 #35503c #3a5f7a", fh=2.9, gh=3.1, bay=3.1, ww=.95, wh=1.6, sill=.3, panes=(2, 2), surround=NONE, reveal=.25, cornice=(0, 0), pitched=.7, pitch=.34, eaves=.18, gable=.05, balcony=JULIET, balconies=.7, dado=(0, 0, .6, .9), sides=.4, chimney=.5, thick=.09, roof="#a87350 #b58460 #9a6044 #8e5840", roof_skin=TILE),
    F("mallorcan stone", "#c4ab80 #b89f74 #cdb68c #d9c59c #c9a878", skin=RUBBLE, trim="#d3c096 #c4ab80", sash="#5b4030 #35503c", accent="#35503c #2f4a36 #5b4030", fh=3.0, gh=3.2, bay=3.3, ww=.95, wh=1.6, sill=.6, panes=(2, 2), surround=LINTEL, reveal=.28, shutters=.95, cornice=(0, 0), pitched=1, pitch=.32, eaves=.3, gable=.05, chimney=.6, thick=.09, roof="#b57f5a #a87350 #c08f6a", roof_skin=TILE),
    F("portuguese town", "#efece4 #e9e4d6 #efece4 #d9c07a #cfd8d8 #a8bcc4 #d3a08c #b9c9b0 #8fa9ba", skin=STUCCO, trim="#d8d0be #c9bfa8", sash="#efeae0 #2f4a3a #6b2320", accent="#2f4a3a #6b2320 #22405f", fh=3.0, gh=3.2, bay=2.1, ww=.95, wh=1.85, sill=.12, panes=(2, 3), surround=FRAME, reveal=.16, band=.2, cornice=(.2, .3), pitched=.95, pitch=.42, eaves=.18, gable=0, sides=.3, balcony=JULIET, balconies=.75, chimney=.3, thick=.09, roof="#a8623f #b57350 #9a5a3c", roof_skin=TILE),
    F("granite village", "#9a9282 #8a8272 #a89f8e #b3a992", skin=RUBBLE, trim="#aaa290 #b8af9b", sash="#f1efe8 #7a2f28 #2f4a3a", accent="#7a2f28 #2f4a3a #22405f", fh=2.7, gh=2.8, bay=3.1, ww=.9, wh=1.2, sill=.85, panes=(2, 2), surround=LINTEL, reveal=.24, cornice=(0, 0), pitched=1, pitch=.42, eaves=.2, chimney=.6, thick=.09, roof="#a56a4c #9a6044 #b07a5a", roof_skin=TILE),
    # --- the Balkans, Greece, Turkey, the Caucasus
    F("dalmatian stone", "#cbbd9f #d3c6aa #bfb092 #d9cdb2 #c4b596", skin=ASHLAR, trim="#ddd3bc #cbbd9f", sash="#e8e2d2 #35503c", accent="#35503c #2f4a36 #4a6f60 #35503c", fh=2.9, gh=3.1, bay=2.7, ww=.9, wh=1.35, sill=.8, panes=(2, 2), surround=FRAME, reveal=.24, shutters=.95, cornice=(.1, .15), pitched=1, kind="hipped", pitch=.45, eaves=.18, chimney=.6, thick=.09, roof="#b0694a #a56044 #bf7f5c", roof_skin=TILE),
    # what most of a village on the Greek mainland is: two plain floors of whitewash or cream over concrete and old stone alike, shutters, a tiled roof, a balcony on every third house
    F("greek village house", "#efe9da #f3efe4 #eadfc4 #f1ebe0 #e9d8b0 #efe6d2 #ecd6c0 #e6cf9e #f3efe4 #d9c3a4", skin=STUCCO, trim="#efeadd #f3efe4 #d8cdb6", sash="#6b4a30 #e8e4da #5b4030 #2f5a4a", accent="#6b4a30 #5b4030 #2f5a4a #35608a #7a5a40", fh=2.95, gh=3.1, bay=3.0, ww=1.05, wh=1.35, sill=.85, panes=(2, 1), surround=NONE, reveal=.16, shutters=.7,
      band=.15, cornice=(0, 0), pitched=.95, kind="hipped", pitch=.38, eaves=.4, gable=.3, balcony=SLAB, balconies=.38, ac=.12, sides=.4, chimney=.7, thick=.09, roof="#b0643f #a56044 #bd7550 #9a5a3c #b86c48", roof_skin=TILE),
    # Epirus: gray stone from the wall to the roof
    F("zagori stone", "#a39c8c #979082 #b0a896 #8d877a", skin=RUBBLE, trim="#b4ac9a #a39c8c", sash="#5b4030 #6b4a30", accent="#5b4030 #4a3322 #6b4a30", fh=2.8, gh=2.9, bay=3.0, ww=.85, wh=1.3, sill=.8, panes=(2, 2), arch=1, surround=LINTEL, reveal=.32, shutters=.6, sides=.5, cornice=(0, 0), pitched=1, kind="hipped", pitch=.5, eaves=.45, chimney=.9, roof="#8f8c85 #7f7d77 #9a978f", roof_skin=SLATE),
    # the Mani: families at war with their neighbors built up, not out
    F("maniot tower", "#b9a888 #ad9c7c #c4b496 #a39272", skin=RUBBLE, trim="#c8b99c #b9a888", sash="#5b4030 #35608a", accent="#5b4030 #35608a", fh=3.2, gh=3.4, bay=3.6, ww=.65, wh=1.05, sill=1.1, panes=(2, 2), arch=1, surround=LINTEL, reveal=.34, shutters=.35, sides=.5, cornice=(0, 0), pitched=.55, kind="hipped", pitch=.3, eaves=.12, chimney=.3, roof="#a86c4c #b57b5a #9a6044", roof_skin=TILE),
    F("ottoman house", "#ece6d6 #efeade #e6dcc4 #dcc79a #c99a7a #b9c0b0 #efeade", skin=STUCCO, trim="#4a3322 #5b4030 #efeade", sash="#4a3322 #efece2", accent="#4a3322 #5b4030", fh=2.8, gh=2.7, bay=1.6, ww=.8, wh=1.5, sill=.75, panes=(2, 3), surround=FRAME, reveal=.06, cornice=(0, 0), pitched=1, kind="hipped", pitch=.4, eaves=.75, jetty=.6, frame=.35, boards=(0, .1), chimney=.6, roof="#a05a40 #94523a #ad6a4c", roof_skin=TILE),
    F("tbilisi yard house", "#d9b9ac #c9a0a0 #b9c4cc #9fb0bd #d8cba8 #e0c98f #c9a582 #b7bfa9 #cdb7a3 #ae7058 #d3c6b4", skin=STUCCO, trim="#e6e0d0 #d8cfba #9fb0b4", sash="#5b4030 #e2dac6 #6b4a30", accent="#ece8dc #9fb4c0 #6f8f86 #6b4a30 #ece8dc #7a5a3a", fh=3.1, gh=3.0, bay=2.2, ww=.95, wh=1.9, sill=.55, panes=(2, 3), arch=1, surround=FRAME, reveal=.16,
      band=.2, cornice=(.25, .3), pitched=.97, kind="hipped", pitch=.36, eaves=.5, sides=.15, balcony=TIMBER, balconies=.85, ac=.12, chimney=.3, roof="#8a3f36 #7a4a42 #8f9496 #77797b #a05a42 #94604a", roof_skin=SEAM),
    # --- the big cities between Copenhagen and Ulaanbaatar, where a region's cottages would be out of place
    # Rome's own: limewash of faded ocher, salmon and cream over tall floors, frames of travertine or painted like it, brown and grey-green shutters
    F("roman stucco", "#d9994f #e2b06a #cf8450 #e8cc98 #dba35e #c8714a #e0b880 #d6955c #c46c44 #dfb08e #e4bd72", skin=STUCCO, trim="#e0d6c2 #d6cab4", sash="#5b4a3c #e6e0d2", accent="#6b5a48 #5a4a3c #5f6a5c #857c6c #4f5a4c", fh=3.55, gh=4.5, bay=2.75, ww=1.1, wh=1.9, sill=.8, panes=(2, 2), surround=FRAME, reveal=.22, shutters=.8, band=.35, base=.6, cornice=(.55, .5),
      pitched=.85, kind="hipped", pitch=.34, eaves=.5, balcony=JULIET, balconies=.2, chimney=.5, shops=.5, roof="#b56c46 #a86040 #bd7850 #9c5a3e", roof_skin=TILE),
    # Florence and the towns down the Arno: straw, cream and pale yellow, frames and sills of gray sandstone, green or brown shutters, and rafters that reach a meter over the street
    F("florentine stucco", "#e6d3a4 #ecdfc2 #dfc68e #e9dbb8 #e3cf9e #efe6d0 #d9bd86 #e5d2b2 #dcc9a0", skin=STUCCO, trim="#a59c8a #978f80 #b0a692", sash="#5b4a3c #e6e0d2", accent="#3f5243 #4a5a48 #5b4a3c #35483c", fh=3.6, gh=4.5, bay=2.9, ww=1.05, wh=1.9, sill=.85, panes=(2, 2), surround=FRAME, reveal=.22, shutters=.85, band=.22, base=.5, cornice=(0, 0),
      pitched=.98, kind="hipped", pitch=.32, eaves=.95, chimney=.5, shops=.5, roof="#b0694a #a56044 #b87654 #985840", roof_skin=TILE),
    # (toward the coast the plaster turns from cream to yellow, ocher and pink)
    F("luccan stucco", "#e0bd80 #e6cb98 #dcae72 #e2b79a #dba88a #ecdcbc #e8c8ae #d8a270 #e4c48c", skin=STUCCO, trim="#a59c8a #978f80 #b0a692", sash="#5b4a3c #e6e0d2", accent="#3f5243 #4a5a48 #5b4a3c #35483c", fh=3.6, gh=4.5, bay=2.9, ww=1.05, wh=1.9, sill=.85, panes=(2, 2), surround=FRAME, reveal=.22, shutters=.85, band=.22, base=.5, cornice=(0, 0),
      pitched=.98, kind="hipped", pitch=.32, eaves=.95, chimney=.5, shops=.5, roof="#b0694a #a56044 #b87654 #985840", roof_skin=TILE),
    # the town palaces of Italy: a plain broad block, floors half as tall again as those next door, a gable over every window and a cornice that shades the top one
    F("palazzo", "#d9bf98 #dfc8a8 #d2aa86 #d8b592 #e2d2b6 #cba480 #d8c2a4", skin=STUCCO, trim="#ddd3c0 #d4c9b4", sash="#5b4a3c #4a4038", accent="#4a3a2c #5b4a38", fh=4.5, gh=5.4, bay=3.6, ww=1.35, wh=2.4, sill=.95, panes=(2, 3), surround=HOOD, reveal=.3, shutters=.2, band=.5, base=1.0, cornice=(.95, .9), brackets=True,
      pitched=.95, kind="hipped", pitch=.3, eaves=.55, chimney=.4, roof="#b56c46 #a86040 #bd7850 #9c5a3e", roof_skin=TILE),
    # what the bombed cities of Germany were built again with in the 1950s: smooth plaster, wide windows without frames, shops below, a plain tiled roof
    F("fifties plaster", "#d9d0b8 #cfc6b0 #d6c9a4 #c9c3b6 #dcd6c6 #cdb79a #bfc2b4 #d3bfa6", skin=STUCCO, trim="#d8d1bf #c4bdac", sash="#efece2 #e6e2d6 #6b5a48", accent="#3f4145 #5b4a38 #35503c", fh=2.85, gh=3.7, bay=2.5, ww=1.4, wh=1.4, sill=.85, panes=(2, 1), surround=NONE, reveal=.1, base=.4, cornice=(.12, .2),
      pitched=1, pitch=.6, eaves=.35, gable=.05, chimney=.6, shops=.55, balcony=SLAB, balconies=.2, stain=.3, roof="#7d4634 #8a4a38 #5c4a42 #4b4d52", roof_skin=TILE),
    F("copenhagen block", "#8c5244 #a5604a #7d463a #c9a56c #d3b27c #dac896 #b98a5a #e0ded4", skin=BRICK, trim="#d8cfba #e6e0d0 #b9b1a0", sash="#efece2 #2f3a34", accent="#22303f #2f4a3a #4a2a22", fh=3.05, gh=3.3, bay=2.2, ww=1.15, wh=1.65, sill=.75, panes=(2, 2), surround=LINTEL, reveal=.1, band=.3, base=.7, cornice=(.25, .35), pitched=1, kind="mansard", pitch=.9, eaves=.25, gable=0, chimney=.9, shops=.4, sides=.1, roof="#8e4a34 #7d4634 #4b4d52 #3f4145", roof_skin=TILE),
    F("oslo block", "#d8c08c #cfa777 #e3d3ac #b9785a #c9b8a0 #a9664c #dcd6c6 #b7a98c #9c4a3a", skin=STUCCO, trim="#ece4cf #dcd2ba", sash="#efeadd #3f4a42 #6b4a30", accent="#2f3a34 #4a3a2c #22303f", fh=3.2, gh=3.6, bay=2.35, ww=1.1, wh=1.75, sill=.75, panes=(2, 2), surround=HOOD, reveal=.14, band=.45, base=.8, cornice=(.4, .5), brackets=True, pitched=1, kind="mansard", pitch=.7, eaves=.2, gable=0, chimney=.85, shops=.4, sides=.1, balcony=SLAB, balconies=.2, roof="#3f4145 #4b4d52 #6b4a40", roof_skin=SLATE),
    F("dutch row house", "#85543f #a57768 #74483a #b99680 #96603f #d2b48a #6a4438", skin=BRICK, trim="#efece2 #e2ddd0", sash="#f2efe7 #f2efe7 #3f4a42", accent="#22303f #2f4a3a #6b2a24 #efece2", fh=2.75, gh=2.75, bay=2.7, ww=1.95, wh=1.5, sill=.65, panes=(2, 1), surround=LINTEL, reveal=.07, base=.2, cornice=(0, 0), pitched=1, pitch=.85, eaves=.35, gable=0, chimney=.85, sides=.15, roof="#8a4a34 #7d4634 #4b4a4c #3f4042 #6a4438", roof_skin=TILE),
    # (Barcelona's grid of 1860 and what Valencia built after it: six floors of pale render scored like stone, a balcony of iron before every tall window)
    F("eixample house", "#e6dcc4 #d9c7a2 #e9e2d2 #d6b896 #cfc3a8 #dcc0a4 #c9b28c #d9d4c6", skin=STUCCO, trim="#e2d8c2 #d3c6aa #c9b998", sash="#5b4030 #4a3a2c #35503c #efeae0", accent="#3a2c22 #35503c #4a3a2c", fh=3.45, gh=4.3, bay=2.75, ww=1.1, wh=2.45, sill=.08, panes=(2, 2), surround=HOOD, reveal=.24, shutters=.12, band=.3, base=.6, cornice=(.45, .75), balcony=JULIET, balconies=1, shops=.8, sides=.2, stain=.15, pitched=0),
    F("madrid brick", "#a55a42 #94503c #b48877 #b06a4c #c98f6e #946a57 #d3ab97", skin=BRICK, trim="#d8d2c4 #e6e0d2 #c9c0ae", sash="#cfcdc6 #8d9194 #6b4a30", accent="#3f6a4a #55585a #7a4a36", infill="#d8d2c4 #a55a42", fh=2.85, gh=3.6, bay=3.1, ww=1.5, wh=1.4, sill=.85, panes=(2, 1), surround=NONE, reveal=.12, band=.2, base=.5, cornice=(.1, .25), rhythm=(EVEN, TURNS), slab=.16, loggia=(2, 3), loggias=.75, rail=(BARS, SOLID), ac=.3, shops=.65, stain=.1, roof="#a86a4c #b0937a #9a8f84"),
    F("moscow plaster", "#e3d7aa #d5c28e #e2e0d8 #c98f6b #d8b48c #b9c4b4 #c8c5c1 #dfc48c", skin=STUCCO, trim="#f0ece0 #ece3cd", sash="#efeadd #6a5442", accent="#4a3a2c #2f3a34 #5b231d", fh=3.3, gh=3.5, bay=2.5, ww=1.1, wh=1.85, sill=.7, panes=(2, 2), surround=HOOD, reveal=.12, band=.5, base=.7, cornice=(.45, .55), pitched=1, kind="hipped", pitch=.35, eaves=.25, chimney=.5, shops=.45, sides=.2, roof="#5f7a68 #77797b #8a4a38 #6f7f76", roof_skin=SEAM),
    F("steppe house", "#ece8dc #e6ddc6 #cfdde4 #d8c49a #b9cbd4 #c9a27c #a5644c", skin=STUCCO, trim="#f0ece0 #6f9ab8", sash="#6f9ab8 #f2efe7 #4f7a88", accent="#4f7a98 #6b4a30 #3f6a5a", fh=2.8, gh=2.9, bay=2.5, ww=1.05, wh=1.35, sill=.8, panes=(2, 2), surround=FRAME, reveal=.08, base=.35, cornice=(0, 0), pitched=1, kind="hipped", pitch=.55, eaves=.45, chimney=.7, sides=.6, roof="#8d9194 #9a9c98 #a3a6a5 #7a4a3c #5f7a68", roof_skin=SEAM),
    F("tuff block", "#c6876c #d99a80 #b9786a #cfa58c #a88578 #8f6f66 #d8b49c", skin=ASHLAR, trim="#d3a58c #c08a76 #e0c4ae", sash="#efeadd #8d9194 #5b4a40", accent="#5b4030 #4a3a32", fh=3.2, gh=3.9, bay=2.8, ww=1.35, wh=1.75, sill=.75, panes=(2, 1), arch=1, surround=HOOD, reveal=.16, band=.4, base=.8, cornice=(.35, .5), balcony=SLAB, balconies=.6, ac=.15, shops=.6, pitched=.5, kind="hipped", pitch=.3, roof="#8d8a84 #77797b #8a5a48", roof_skin=SEAM),
    F("persian walk-up", "#e4e0d2 #dcd3be #cfbf9e #c4ab80 #e8e4da #b99b6d #a9785a #bfb6a8", skin=ASHLAR, trim="#e8e4da #c4ab80 #b0a48e", sash="#8d9194 #cfcdc6 #4a4a48", infill="#c4ab80 #8a5f48 #dcd3be", accent="#6b6e70 #7a5a40 #3f4c54", fh=3.05, gh=2.9, bay=3.2, ww=2.0, wh=1.6, sill=.6, panes=(3, 1), surround=NONE, reveal=.1, band=.2, cornice=(.08, .3), rhythm=(EVEN, TURNS), slab=.14, loggia=(2, 3, 3), loggias=.6, rail=(BARS, SOLID, PANE), ac=.25, shops=.3, stain=.15, sides=.08, roof="#8d8a84 #6f6d69 #a59d90"),
    F("mesopotamian house", "#d3c499 #c9b684 #dccfa8 #c0ab6e #e0d6b8 #cbb78e", skin=BRICK, trim="#e0d6b8 #c9b684 #dcd6c6", sash="#8d9194 #6b5a44 #d8d4c8", accent="#4a5a66 #6b4a30 #7a7d7f", fh=3.2, gh=3.3, bay=3.5, ww=1.5, wh=1.5, sill=.85, panes=(2, 1), surround=LINTEL, reveal=.15, band=.25, cornice=(.12, .45), balcony=SLAB, balconies=.45, ac=.4, tank=0, shops=.25, sides=.25, stain=.1, roof="#c4b08a #b5a27e #cdbd9a"),
    F("punjab house", "#e5e2d9 #d8cdb4 #dfc785 #b9a78a #9a4f3c #a5604a #c9b48e #d8b1a4", skin=STUCCO, trim="#ece7db #b5a78e #9a4f3c", sash="#6b4a30 #8d9194 #4a3a2c", accent="#6b4a30 #55585a #3f5a4a", fh=3.2, gh=3.3, bay=3.1, ww=1.35, wh=1.5, sill=.8, panes=(2, 1), surround=LINTEL, reveal=.12, band=.3, cornice=(.3, .3), balcony=SLAB, balconies=.65, ac=.35, shops=.35, sides=.2, stain=.45, roof="#a8876a #b0937a #9a8f84"),
    # --- North Africa and the Near East
    # (what Morocco's towns are of outside their old walls: three to five floors in cream and ochre, shops below, a balcony here and there)
    F("maroc walk-up", "#e8dcc2 #dcc9a0 #e6d6b8 #d3b58a #ece4d2 #cf9f7c #d9b48c #e2d0b0", skin=STUCCO, trim="#f1ebdc #ece4d2 #c9a87a", sash="#8d9194 #f0ece0 #5b4030", accent="#35604f #35608a #5b4030 #6b6e70", fh=3.0, gh=4.1, bay=2.8, ww=1.2, wh=1.5, sill=.8, panes=(2, 1), surround=FRAME,
      reveal=.16, band=.3, cornice=(.14, .4), shutters=.35, balcony=SLAB, balconies=.6, ac=.08, shops=.85, stain=.35, sides=.12, roof="#cfc6b4 #bdb3a0 #d8d2c4"),
    F("rose walk-up", "#c98c68 #c07f5e #d19b76 #b87554 #cf9f7c", skin=STUCCO, trim="#d9b48c #c98c68", sash="#5b4030 #35604f #8d9194", accent="#35604f #5b4030", fh=3.0, gh=4.1, bay=2.9, ww=1.15, wh=1.5, sill=.8, panes=(2, 1), surround=FRAME, reveal=.18, band=.3, cornice=(.12, .4), shutters=.35, balcony=SLAB,
      balconies=.5, ac=.08, shops=.8, stain=.3, sides=.12, roof="#b07a5c #a56f52 #bf8a6a"),
    F("medina rose", "#c07f5e #b87554 #c98c68 #ad6c4e #c4906e", skin=STUCCO, trim="#c98c68 #b87554", sash="#5b4030 #35604f", accent="#5b4030 #35604f #3f6f8a", fh=3.2, gh=3.4, bay=4.0, ww=.7, wh=1.0, sill=1.3, panes=(2, 2), arch=2, surround=NONE, reveal=.3, cornice=(.05, .25), sides=.2, roof="#b07a5c #a56f52 #bf8a6a", roof_skin=STUCCO),
    F("medina white", "#ece8dc #efece2 #e6e0d0 #dfe3e0 #ece8dc #dcc9a0", skin=STUCCO, trim="#ece8dc #cfd8dc", sash="#35608a #5b4030 #4f7a88", accent="#35608a #3f7a9a #5b4030 #35604f", fh=3.0, gh=3.2, bay=3.6, ww=.75, wh=1.15, sill=1.1, panes=(2, 2), arch=1, surround=NONE, reveal=.28, cornice=(.05, .2), sides=.25, roof="#d8d2c4 #c9c2b2 #dcd8cc"),
    F("medina blue", "#6fa3da #86b4e2 #5f96d2 #a9c9e8 #5a90ce #7badde", skin=STUCCO, trim="#4f88cb #5b93d2 #6b9fdb", sash="#35608a #5b4030", accent="#2f6aa0 #35608a #5b4030", fh=2.9, gh=3.0, bay=3.4, ww=.75, wh=1.1, sill=1.1, panes=(2, 2), arch=1, surround=NONE, reveal=.28, cornice=(0, 0), pitched=.4, pitch=.35, eaves=.2, dado=(0, 1.1, 1.9), sides=.25, thick=.09, roof="#a56a4c #94604a #b07a5a", roof_skin=TILE),
    F("medina blue foot", "#ece9e2 #e6e8e8 #f0eee8 #dfe6ea #e9e2d2", skin=STUCCO, trim="#5f96d2 #6fa3da #7badde", sash="#35608a #5b4030", accent="#2f6aa0 #35608a #5b4030", fh=2.9, gh=3.0, bay=3.4, ww=.75, wh=1.1, sill=1.1, panes=(2, 2), arch=1, surround=NONE, reveal=.28, cornice=(0, 0), pitched=.4, pitch=.35, eaves=.2, dado=(1.7, 2.0, 2.3), sides=.25, thick=.09, roof="#a56a4c #94604a #b07a5a", roof_skin=TILE),
    # Júzcar, painted for a film in 2011 and left so; Izamal, all ocher yellow for the pope's visit in 1993
    F("blue village house", "#4f93d6 #5b9bd8 #4688cc #66a3dc", skin=STUCCO, trim="#f1efe8 #66a3dc", sash="#5b4030 #f1efe8", accent="#5b4030 #4a3a2c", fh=2.9, gh=3.1, bay=3.1, ww=.95, wh=1.5, sill=.5, panes=(2, 2), surround=NONE, reveal=.25, cornice=(0, 0), pitched=.9, pitch=.34, eaves=.18, gable=.05, balcony=JULIET, balconies=.6, sides=.4, chimney=.5, thick=.09, roof="#a87350 #b58460 #9a6044", roof_skin=TILE),
    F("yellow town house", "#e2ac3c #dca535 #e6b548 #d99f30", skin=STUCCO, trim="#f3efe4 #f1ece0", sash="#5b4030 #f1ece0 #35604f", accent="#5b4030 #4a3322 #35604f", fh=4.0, gh=4.5, bay=3.3, ww=1.05, wh=2.5, sill=.2, panes=(2, 3), surround=FRAME, reveal=.3, band=.4, base=.5, cornice=(.2, .3), sides=.3, roof="#bdb6a6 #c9c2b2"),
    # --- China, Korea and Taiwan as most of them live: walk-ups, villas and row houses of the last fifty years
    F("chinese walk-up", "#d3cabb #c6baa6 #cbbcac #d6c4b2 #b7b2a7 #c0a68f #a5654e #dcd6ca", skin=CONCRETE, trim="#b9b4a8 #cdc6b8", sash="#8d9194 #55585a #cfcdc6", infill="#74838a #7f8a88 #8f8a80", fh=2.9, gh=3.4, bay=3.2, ww=1.75, wh=1.5, sill=.85, panes=(3, 1), surround=NONE, reveal=.08, cornice=(0, 0), proud=.06, slab=.14, loggia=(2, 3), loggias=.8, rail=(SOLID, BARS), ac=.8, stain=.7, shops=.6, pitched=.2, pitch=.4, roof="#8d8a84 #77746e #8a5a48 #5f6b78"),
    F("chinese tiled house", "#e2ddd2 #dad0c4 #d6b9aa #cdd3cf #c9c4b8 #e6e3dc #cbb79c", skin=CONCRETE, trim="#efece4 #d8d2c4", sash="#8d9194 #cfcdc6 #4f6f78", accent="#7a2a26 #6a4a36 #8d9194", fh=3.3, gh=3.7, bay=3.5, ww=1.9, wh=1.7, sill=.8, panes=(3, 1), surround=NONE, reveal=.08, band=.2, cornice=(.12, .25), sides=.1, balcony=SLAB, balconies=.6, ac=.45, stain=.45, shops=.35, pitched=.35, pitch=.45, roof="#8d8a84 #6b6b6a #77746e #8a4a3a"),
    F("korean villa", "#8c4a37 #97543f #7d4131 #a2654a #8c4a37 #b39b7d #8d7b6c #c4b8a4", skin=BRICK, trim="#b8b2a4 #cfc9bc #a59f92", sash="#cfcdc6 #8d9194 #55585a", accent="#55585a #7a4a36 #3f4c54", fh=2.85, gh=2.95, bay=3.4, ww=1.95, wh=1.35, sill=.85, panes=(2, 1), surround=NONE, reveal=.1, band=.35, base=.3, cornice=(.1, .22), loggia=(3, 4), loggias=.45, rail=(SOLID, BARS), ac=.15, stain=.15, shops=.25, roof="#4f8468 #5a8f70 #5f8f78 #8d8a84 #77746e"),
    F("korean shop block", "#b9b4a8 #8f8c86 #cfc9bc #a79a88 #70706e #8c5a46 #d6d2c8", skin=ASHLAR, trim="#a5a199 #cfc9bc #70706e", sash="#55585a #3a3f3c", infill="#5b6467 #6f7f84", fh=3.3, gh=3.9, bay=3.0, ww=2.5, wh=1.7, sill=.8, panes=(3, 1), surround=NONE, reveal=.07, cornice=(0, 0), ac=.3, stain=.2, shops=.95, roof="#4f8468 #8d8a84 #5a8f70"),
    F("korean flats", "#dcd8ce #cfcabf #cdd0d1 #d8cfbf #b9b4aa #c6b9a5", skin=CONCRETE, trim="#c9c4b8 #b0aca2 #8fa0a8", sash="#cfcdc6 #8d9194", infill="#6b7a82 #7d8a8e", fh=2.8, gh=3.2, bay=3.7, ww=2.7, wh=1.95, sill=.35, panes=(4, 1), surround=NONE, reveal=.06, cornice=(0, 0), proud=.05, slab=.14, loggia=(1, 2), loggias=.6, rail=(PANE, SOLID), stain=.2, roof="#8d8a84 #4f8468"),
    F("tong lau", "#cdc4ae #b7bfb1 #cfb6a4 #a8b4b8 #c6b688 #d3cdc0 #b38f7c #bfb3a0", skin=STUCCO, trim="#d8d2c4 #b8b2a4", sash="#8d9194 #55585a", fh=3.0, gh=4.3, bay=2.7, ww=1.9, wh=1.45, sill=.9, panes=(3, 1), surround=NONE, reveal=.08, cornice=(0, 0), slab=.14, proud=.08, loggia=(2, 3), loggias=.5, rail=(SOLID, BARS), ac=.9, stain=.85, shops=.95, sides=.15, roof="#8d8a84 #77746e"),
    F("taiwan row house", "#c7bfae #b5ae9e #d0c9ba #a6a59a #bda792 #8e9992 #c5b5a6 #d6d2c8", skin=CONCRETE, trim="#d8d2c4 #b5ae9e", sash="#8d9194 #cfcdc6 #4a4f52", accent="#8d9194 #6a4a36 #7a2a26", fh=3.05, gh=3.8, bay=2.6, ww=1.9, wh=1.5, sill=.85, panes=(2, 1), surround=NONE, reveal=.1, cornice=(0, 0), slab=.14, proud=.06, loggia=(2, 1), loggias=.6, rail=(SOLID, BARS), ac=.55, stain=.6, shops=.55, sides=.1, pitched=.25, pitch=.22, roof="#8a4a3a #5f8a74 #8d8a84 #77746e #8f9698", roof_skin=SEAM),
    F("gulf villa", "#e4dccb #d9ccb4 #ece7db #cfc0a4 #dcd3c2 #e8dfcc #c9b79a", skin=STUCCO, trim="#ece7db #d9ccb4 #b8a584", sash="#4a4f52 #6b5a48 #8d9194", accent="#6b4a34 #4a3628 #7d6a55", fh=3.5, gh=3.7, bay=3.7, ww=1.35, wh=1.9, sill=.6, panes=(2, 1), arch=.5, surround=FRAME, reveal=.18, band=.2, cornice=(.12, .3), balcony=SLAB, balconies=.35, ac=.1, garage=.3, pitched=.22, pitch=.42, roof="#c9bfa9 #b8a98f #a86a4c"),
    F("gulf flats", "#d8cab0 #cdbda0 #e2d9c6 #c4ac88 #d6cfc0 #b99f7e", skin=STUCCO, trim="#ece7db #cdbda0 #a89878", sash="#4a5558 #8d9194", infill="#6f8a94 #5d7480 #8a7a62", fh=3.2, gh=4.4, bay=3.4, ww=2.0, wh=1.7, sill=.6, panes=(2, 1), surround=NONE, reveal=.12, cornice=(.06, .3), rhythm=(EVEN, TURNS), proud=.1, slab=.18, balcony=SLAB, balconies=.6, ac=.2, stain=.1, shops=.6, roof="#c9bfa9 #b8a98f"),
    F("red brick frame", "#9a5a42 #a5674c #8d5140 #a87258 #94604a #b9a68a", skin=BRICK, trim="#a59f92 #b0aa9c", sash="#7a5a3a #8d9194", accent="#4f6a5a #6a4a36 #3b4a55", fh=3.0, gh=3.4, bay=2.9, ww=1.05, wh=1.25, sill=.95, panes=(2, 2), surround=NONE, reveal=.12, cornice=(0, 0), proud=.05, slab=.22, pier=.13, every=(1, 2), sides=.15, balcony=SLAB, balconies=.55, ac=.2, stain=.5, shops=.4, roof="#a59d8e #8d8678"),
    F("yemen tower", "#a5714f #94634a #b08262 #8a5a44", skin=BRICK, trim="#efece2", sash="#efece2 #5b4030", accent="#5b4030", fh=2.9, gh=3.2, bay=2.4, ww=.85, wh=1.3, sill=.9, panes=(2, 2), arch=2, surround=FRAME, reveal=.2, band=.8, cornice=(.05, .3), roof="#c9b08a #b89f7c", roof_skin=STUCCO),
    # --- south and east of Asia
    F("male block", "#e9e7e0 #e2dfd6 #efede7 #d8d6cf #dcd8cc #cfcdc6 #e9e7e0 #c2bfb7 #efede7 #e3dcc8 #e6e2d8 #d9d2c0 #b5b2aa #a9a79f #dedbd2 #efede7 #c9c2b2 #b9c4c6 #d3b9a4 #a8c0c0 #c08a78 #9a9a96 #e0c48c", skin=STUCCO, trim="", sash="#55585a #8d9194 #3e4244 #d8d6ce", accent="#6a4a36 #3b4a55 #55585a #dcdad2", fh=2.95, gh=3.3, bay=2.5, ww=1.55, wh=1.5, sill=.75, panes=(2, 1), surround=NONE, reveal=.14, band=.25, cornice=(.05, .25),
      rhythm=(EVEN, PAIRS, TURNS), pitched=.06, pitch=.18, eaves=.2, sides=.18, balcony=SLAB, balconies=.8, ac=.4, shops=.6, stain=.6, roof="#a4a8ab #8f9496 #4f7f9a", roof_skin=SEAM),
    F("coral house", "#ece8dc #e3dcc8 #cfe0e2 #a9cfc4 #e6cf9a #d9b4a8 #ece8dc", skin=STUCCO, trim="#efece2", sash="#6a4a36 #4f7a88", accent="#4f7a88 #6a4a36 #4a7a58", fh=2.7, gh=2.8, bay=2.9, ww=1.05, wh=1.2, sill=.9, panes=(2, 2), surround=FRAME, reveal=.14, cornice=(0, 0), pitched=1, pitch=.35, kind="hipped", eaves=.5, porch=.35, roof=_TIN + " #5b8198 #94493c", roof_skin=SEAM),
    F("khmer row house", "#ead9b8 #e6c9a4 #efe4cc #e3b893 #d9b48c #ece6d6 #e0c0a8", skin=STUCCO, trim="#efe6d2 #e9dcc0", sash="#6a4a36 #8d9194 #4a6a4a", accent="#6a4a36 #35604f #7a3a2c", fh=3.4, gh=3.7, bay=2.1, ww=1.25, wh=1.75, sill=.5, panes=(2, 2), surround=NONE, reveal=.12, cornice=(0, 0), pitched=.75, pitch=.5, eaves=.35, gable=.95, sides=.05, gallery=1.6, skirt=1.7, ac=.12, shops=.55, thick=.1, roof="#a5523c #94493c #8a5a48 #8f9496 #5b8198", roof_skin=SEAM),
    # (what a town in Egypt builds when there is money for plaster: beige and grey under the dust, brown louvred shutters, a balcony to each flat)
    F("nile flats", "#d2c2a4 #c8b796 #dccfb6 #bfae92 #cfc0aa #c2b7a4 #d8c6a0 #b9ab95", skin=STUCCO, trim="#ddd2bd #c9bda6", sash="#6a4e36 #7a5a3a #8d8a82", accent="#6a4a32 #5b4a38 #4f5a4a", fh=3.05, gh=3.6, bay=3.0, ww=1.25, wh=1.5, sill=.85, panes=(2, 1), surround=NONE, reveal=.14, shutters=.5, cornice=(.05, .3), band=.12, sides=.15, balcony=SLAB, balconies=.7, ac=.4, stain=.4, shops=.45, roof="#a59d8e #8d8678"),
    F("tube house", "#e6dcc4 #d9c9a0 #cfdcd2 #e3cf9f #e9e4d6 #c9b48c #b9c9d2 #dcb9a0", skin=STUCCO, trim="#efece2 #e6e0d0", sash="#6a4a36 #8d9194 #d8d6ce", accent="#6a4a36 #3b4a55 #35604f", fh=3.3, gh=3.7, bay=2.0, ww=1.5, wh=2.2, sill=.12, panes=(2, 2), surround=NONE, reveal=.14, band=.7, cornice=(.15, .35), pitched=.2, pitch=.3, sides=.05, balcony=RUNNING, balconies=.95, ac=.25, shops=.6, roof="#94493c #a4a8ab #a8a59e", roof_skin=SEAM),
    F("stilt house", "#7a5f46 #6b5138 #8a6f54 #94836c #a87f54 #cfc9b8 #7f9a94", skin=DECK, trim="#efece2 #6b5138", sash="#6b4a30 #efece2", accent="#4f7a88 #6b4a30 #35604f", fh=2.6, gh=2.6, bay=2.4, ww=.9, wh=1.25, sill=.7, panes=(2, 2), surround=FRAME, reveal=.05, shutters=.6, cornice=(0, 0), pitched=1, pitch=.6, eaves=.7, gable=.5, legs=1.9, shore=1, porch=.7, boards=(.5, .8, 1), roof=_TIN + " #94604a", roof_skin=SEAM),
    F("javanese house", "#ece8dc #e3dcc8 #d9d6c6 #cfe0d6 #e6d9b0", skin=STUCCO, trim="#efece2 #6b4a30", sash="#6b4a30 #5b4030", accent="#6b4a30 #35604f", fh=2.9, gh=3.0, bay=3.0, ww=1.2, wh=1.4, sill=.8, panes=(3, 1), surround=FRAME, reveal=.1, cornice=(0, 0), pitched=1, kind="hipped", pitch=.62, eaves=.9, porch=.5, roof="#94503a #8a4a38 #a05c44 #7a4436", roof_skin=TILE),
    F("balinese house", "#d08a62 #c98058 #d6966e #c47a55", skin=BRICK, trim="#8b8981 #7a7870", sash="#5b4030 #6b4a30", accent="#6b4a30 #8a5a2a", fh=3.0, gh=3.1, bay=3.0, ww=1.2, wh=1.5, sill=.75, panes=(3, 1), surround=FRAME, reveal=.12, band=.2, cornice=(.14, .3), pitched=1, kind="hipped", pitch=.66, eaves=.9, roof="#bf6a48 #b36142 #c87653 #9c573e", roof_skin=TILE),
    F("balinese shop", "#e6dac0 #e3d2ab #d6c8aa #cdc6b6 #dcb98c", skin=STUCCO, trim="#8b8981 #a9654a #7a7870", sash="#5b4030 #6b4a30", accent="#6b4a30 #8a5a2a", fh=3.1, gh=3.5, bay=3.0, ww=1.4, wh=1.5, sill=.75, panes=(3, 1), surround=FRAME, reveal=.12, band=.2, cornice=(.14, .3), pitched=.85, kind="hipped", pitch=.62, eaves=.85, roof="#bf6a48 #b36142 #c87653 #9c573e", roof_skin=TILE),
    F("newari house", "#94543f #8a4c3a #a0614a #7d4436", skin=BRICK, trim="#4a3322 #5b4030", sash="#4a3322", accent="#4a3322", fh=2.5, gh=2.6, bay=2.0, ww=.95, wh=1.15, sill=.75, panes=(3, 3), surround=HOOD, reveal=.12, cornice=(0, 0), pitched=.7, pitch=.6, eaves=.9, gable=0, sides=.1, boards=(0, .1), roof="#94604a #8a5240 #7a4a3c", roof_skin=TILE),
    F("hutong house", "#8d8a84 #807d77 #98948c #757169 #a59f94", skin=BRICK, trim="#7a2f28 #8d8a84", sash="#7a2f28 #3f5f4f", accent="#7a2320 #6b1f1c #4a3322", fh=3.0, gh=3.1, bay=3.0, ww=1.5, wh=1.5, sill=.85, panes=(4, 3), surround=NONE, reveal=.1, cornice=(0, 0), pitched=1, pitch=.62, eaves=.4, gable=0, sides=.05, thick=.09, roof="#6b6b6a #5f605f #77766f", roof_skin=TILE),
    F("huizhou house", "#e6e3da #dcd8cc #efece4 #cfcabc", skin=STUCCO, trim="#4a4a4a #5b5b59", sash="#4a3322", accent="#4a3322 #2b2622", fh=3.0, gh=3.2, bay=3.4, ww=.8, wh=.95, sill=1.2, panes=(3, 2), surround=HOOD, reveal=.14, cornice=(.1, .3), pitched=.95, pitch=.55, eaves=.25, gable=0, sides=.1, thick=.09, roof="#4a4c4e #55565a #404244", roof_skin=TILE),
    F("machiya", "#5a4636 #4a3a2e #6b5644 #3f3229", skin=DECK, trim="#4a3a2e #3f3229", sash="#4a3a2e #6b5644", accent="#3f3229 #4a3a2e", fh=2.6, gh=2.8, bay=1.9, ww=1.6, wh=1.35, sill=.6, panes=(8, 1), surround=NONE, reveal=.08, cornice=(0, 0), skirt=.95, pitched=1, pitch=.45, eaves=.8, gable=0, sides=.05, boards=(0, .3), roof="#4a4d52 #55585c #3f4246", roof_skin=TILE),
    F("machiya plaster", "#d8ccb0 #cbb98f #e0d8c6 #b89f78 #d2c3a2", skin=STUCCO, trim="#4a3a2e #3f3229", sash="#4a3a2e #6b5644", accent="#3f3229 #4a3a2e", fh=2.6, gh=2.8, bay=1.9, ww=1.6, wh=1.35, sill=.6, panes=(8, 1), surround=NONE, reveal=.08, cornice=(0, 0), skirt=.95, pitched=1, pitch=.45, eaves=.8, gable=0, sides=.05, roof="#4a4d52 #55585c #3f4246", roof_skin=TILE),
    # --- Africa south of the Sahara
    # (the main street of any town from Dakar to Mombasa: poured frames of two to four floors with a parapet, a gallery in front, shops all along below)
    F("duka block", "#e9dfc6 #dcc9a0 #cfd8cc #e6c9a4 #c9d6dc #d9a98a #e3d09a #b9c9b8 #efe8d8 #a9bfc9", skin=STUCCO, trim="#efe8d8 #b9ab92 #cdbfa5", sash="#6b6e70 #3b4a55 #6a4a36", accent="#35604f #3f6f8a #7a2f28 #6a4a36", fh=3.0, gh=3.6, bay=3.2, ww=1.45, wh=1.25, sill=.95, panes=(3, 1), surround=NONE,
      reveal=.12, band=.2, cornice=(.1, .7), dado=(0, .9, 1.2), balcony=SLAB, balconies=.65, slab=.12, shops=.92, ac=.06, stain=.6, sides=.06, roof="#8a8780 #a39c90 #9a8a78"),
    # Lagos, Ibadan, Benin City, Port Harcourt: blocks of flats and shops of two to four floors, a balcony of pierced concrete all along the front, brown sliding panes behind bars, rust or red long-span sheet on a low hipped roof, the paint streaked black under every sill
    F("lagos walk-up", "#e6d7b2 #d8c08c #cbb58a #ece6d2 #c9b9a0 #d9a682 #bfc6b4 #e0c79a #c98f6f", skin=STUCCO, trim="#ece4cf #c4b494 #8a5a42 #e0d3b4", sash="#5b4636 #8d8f8c #3f3a36", accent="#6a3a2a #3a3f44 #35604f #7a6a55", fh=3.0, gh=3.5, bay=3.0, ww=1.5, wh=1.2, sill=.95, panes=(2, 1), surround=NONE, reveal=.12, band=.15, cornice=(.35, .22), pitched=.7, kind="hipped", pitch=.28, eaves=.6, sides=.35, balcony=RUNNING, balconies=.65, ac=.18, shops=.6, stain=.75, thick=.16, roof="#7a4a38 #8a4636 #9a6a4c #8f8a83 #6b3a30 #a4a8ab", roof_skin=SEAM),
    F("block and tin", "#cdbfa5 #b9ab92 #d9cdb2 #a9a498 #c9a07a #b9c9b8 #d3b98a", skin=STUCCO, trim="#b9ab92 #cdbfa5", sash="#6a4a36 #3b4a55", accent="#3f6f8a #6a4a36 #4a6a4a", fh=2.7, gh=2.7, bay=3.2, ww=1.1, wh=1.05, sill=1.0, panes=(3, 1), surround=NONE, reveal=.1, cornice=(0, 0), pitched=1, pitch=.28, eaves=.35, stain=.6, roof="#a4a8ab #8f8a83 #8a6a55 #94604a #7a5a48", roof_skin=SEAM),
    F("banco house", "#a97f56 #b88d63 #9a7048 #c49a70", skin=STUCCO, trim="#a97f56", sash="#5b4030", accent="#5b4030 #4f7a88", fh=2.8, gh=2.9, bay=4.2, ww=.6, wh=.8, sill=1.3, panes=(1, 1), surround=NONE, reveal=.32, cornice=(0, .3), sides=.3, roof="#a97f56 #b88d63 #9a7048", roof_skin=STUCCO),
    F("swahili house", "#e3dcc8 #ece8dc #d3c9b0 #c9bda0 #dcc9a0", skin=STUCCO, trim="#d8cfba #c9bda0", sash="#4a3322 #5b4030", accent="#4a3322 #5b4030 #35604f", fh=3.3, gh=3.5, bay=2.8, ww=.9, wh=1.7, sill=.5, panes=(2, 3), surround=FRAME, reveal=.32, shutters=.7, cornice=(.1, .3), pitched=.6, kind="hipped", pitch=.4, eaves=.4, balcony=TIMBER, balconies=.3, sides=.3, stain=.7, roof=_TIN, roof_skin=SEAM),
    F("cape dutch", "#f1efe8 #efece4 #f1efe8 #ece6d6", skin=STUCCO, trim="#f1efe8", sash="#f1efe8 #35503c #4a3322", accent="#35503c #2f4a36 #4a3322", fh=3.2, gh=3.3, bay=2.9, ww=1.1, wh=1.75, sill=.6, panes=(3, 4), surround=FRAME, reveal=.18, shutters=.8, cornice=(0, 0), pitched=1, pitch=1.0, eaves=.35, thick=.3, thatch=True, gable=0, chimney=.4, roof=_THATCH, roof_skin=THATCH),
    # --- North America
    # (William Levitt's, and ten thousand builders' after him: a room and a half deep, a steep roof with bedrooms in it, two small dormers over the front)
    F("cape cod house", "#ece9e0 #efece4 #f0ead2 #e6d9b0 #cfd3d2 #b9c3c8 #a9b9c4 #b7bfa8 #dcd3c0 #9fa6a6", skin=CLAPBOARD, trim="#f4f2ea", sash="#f4f2ea", accent="#1f1f21 #17261f #4f1a1a #1d2a3a #6b2a24", fh=2.6, gh=2.6, bay=2.7, ww=1.05, wh=1.35, sill=.85, panes=(2, 3), surround=FRAME, reveal=.05, shutters=.5, cornice=(0, 0), pitched=1, pitch=1.0, eaves=.2, gable=.05, corners=.14, chimney=.75, garage=.1, dormers=4.0, roof="#55524e #4a4a4c #6b6660 #5a5652 #6b5a50", roof_skin=SLATE),
    F("new england house", "#ece9e0 #efece4 #ece9e0 #c9c2ae #8d3a32 #a9b3b0 #8f9aa0 #d9c78f #7d8a86 #9c958a", skin=CLAPBOARD, trim="#f4f2ea", sash="#f4f2ea", accent="#1f1f21 #17261f #4f1a1a #1d2a3a", fh=2.7, gh=2.75, bay=2.35, ww=.9, wh=1.45, sill=.7, panes=(3, 4), surround=FRAME, reveal=.06, shutters=.55, cornice=(0, 0), pitched=1, pitch=.8, eaves=.2, gable=.3, corners=.16, chimney=.9, porch=.3, full=.4, roof="#55524e #4a4a4c #6b6660 #5a5652", roof_skin=SLATE),
    F("shingle cottage", "#8f887a #9c9588 #7f786c #a59f92 #8f887a", skin=SLATE, trim="#f1efe7", sash="#f4f2ea", accent="#1d2a3a #2f4a3a #f1efe7", fh=2.6, gh=2.65, bay=2.6, ww=.95, wh=1.35, sill=.75, panes=(3, 4), surround=FRAME, reveal=.06, shutters=.2, cornice=(0, 0), pitched=1, pitch=.9, eaves=.2, knee=.2, corners=.14, chimney=.8, porch=.25, roof="#7d776c #6b665c #8a8478", roof_skin=SLATE),
    F("craftsman bungalow", "#7f8a72 #8a7a62 #a08f74 #6f7a78 #c9bda0 #9a8a70 #5f6b5a #b5a88f #87715c", skin=CLAPBOARD, trim="#ece6d6 #efece2", sash="#ece6d6 #3a2c22", accent="#4a3322 #5b231d #2f3a2e", fh=2.7, gh=2.85, bay=3.0, ww=1.25, wh=1.35, sill=.8, panes=(2, 2), surround=FRAME, reveal=.07, cornice=(0, 0), pitched=1, pitch=.42, eaves=.75, gable=.65, corners=.12, chimney=.7, porch=.95, full=.85, roof="#5f5a52 #6b655c #4f4d4a #7a7266", roof_skin=SLATE),
    F("southern porch house", "#ece9e0 #efece4 #d9c78f #c9d2c0 #b9c9d2 #e3c4b0 #ece9e0 #a8b9ae", skin=CLAPBOARD, trim="#f4f2ea", sash="#f4f2ea", accent="#17261f #1f2f3a #2f4a3a #4f1a1a", fh=3.2, gh=3.3, bay=2.2, ww=.95, wh=2.0, sill=.35, panes=(2, 3), surround=FRAME, reveal=.07, shutters=.75, cornice=(0, 0), pitched=1, pitch=.6, eaves=.4, gable=.5, corners=.14, chimney=.6, porch=.95, full=.95, roof="#6b6660 #8f9496 #55524e #7d8184", roof_skin=SEAM),
    F("creole house", "#d9a05a #b5553f #7fa08a #8fb0b8 #d9c07a #c98a7a #e6dcc4 #6f8fa0 #a8b98a #cf8f5f", skin=STUCCO, trim="#efece2", sash="#efece2", accent="#1f3a2c #17261f #22405f #4a1f1a", fh=3.6, gh=3.6, bay=1.9, ww=1.0, wh=2.3, sill=.1, panes=(2, 4), surround=FRAME, reveal=.14, shutters=.95, band=.3, cornice=(.4, .5), brackets=True, pitched=.85, pitch=.6, eaves=.5, balcony=RUNNING, balconies=.6, roof="#6b6660 #55524e #8a5240", roof_skin=SLATE),
    F("adobe", "#b98f68 #ad8059 #c49c74 #a5764f #b98a62 #cdaa80", skin=STUCCO, trim="#b98f68 #5b4030", sash="#4f8a94 #5b4030 #6f9aa0", accent="#3f7a8a #5b4030 #4f8a94", fh=2.9, gh=3.0, bay=3.6, ww=1.0, wh=1.2, sill=.85, panes=(2, 3), surround=NONE, reveal=.3, cornice=(0, .3), porch=.35, full=.7, boards=(.2, .5, .7), roof="#a8947a #998670", roof_skin=STUCCO),
    F("florida block", "#ece6d6 #e3cfae #d9c4a0 #c9d8d2 #e6c4ae #d8dcc9 #f0ece0", skin=STUCCO, trim="#f1efe8", sash="#f1efe8 #8d9194", accent="#4f7a88 #5b4030 #f1efe8", fh=2.8, gh=2.8, bay=3.4, ww=1.6, wh=1.25, sill=.8, panes=(2, 2), surround=NONE, reveal=.08, cornice=(0, 0), pitched=1, pitch=.36, kind="hipped", eaves=.55, garage=.3, porch=.25, full=.4, roof="#7a736a #a8a59e #a8623f #6b6660", roof_skin=SLATE),
    F("prairie brick", "#8d5a45 #9a6a50 #a87f62 #7d4c3c #b59a7a", skin=BRICK, trim="#d8cfba #c9bfa8", sash="#ece6d6 #2b2b2d", accent="#1f1f21 #2f3a2e #5b231d", fh=2.8, gh=3.0, bay=2.6, ww=1.1, wh=1.5, sill=.75, panes=(1, 2), surround=LINTEL, reveal=.1, cornice=(0, 0), pitched=1, kind="hipped", pitch=.5, eaves=.55, chimney=.8, porch=.5, full=.6, roof="#5f5a52 #6b655c #7d5a4c", roof_skin=SLATE),
    # (what has been built round every town of North America since the car: tract.py says where)
    F("suburb house", "#e6e1d4 #d8cfbc #c8bea8 #d2d1ca #b8bbb7 #c3cace #a7b2b8 #ded3b4 #b1b6a6 #cbb99c #ebe8e0 #9d968b #bfae93 #e0d8c6 #a08f7a", skin=CLAPBOARD, trim="#f0eee7 #f3f1eb #e9e4d8", sash="#f1efe9 #f1efe9 #4a4038", accent="#22303f #2b2b2d #5b231d #2f3f33 #4a3a30 #6a7078 #efece4", fh=2.7, gh=2.75, bay=3.2, ww=1.1, wh=1.4, sill=.8, panes=(1, 2), surround=FRAME, reveal=.05, shutters=.5, cornice=(0, 0), pitched=1, pitch=.5, eaves=.38, gable=.2, corners=.1, chimney=.45, porch=.5, full=.22, roof="#5d5852 #6b645b #4b4a4a #736a5f #57504a #7a7268 #64594e", roof_skin=SLATE),
    F("suburb brick", "#8e5847 #9a6652 #7f4c3e #a57a62 #875f50 #b08d74 #96604c", skin=BRICK, trim="#ece7da #f0ede4", sash="#f1efe9 #ece6da #3a3230", accent="#22303f #2b2b2d #5b231d #2f3f33 #4a3a30 #efece4", fh=2.7, gh=2.8, bay=3.2, ww=1.1, wh=1.45, sill=.75, panes=(1, 2), surround=LINTEL, reveal=.1, shutters=.45, cornice=(0, 0), pitched=1, kind="hipped", pitch=.55, eaves=.4, chimney=.4, porch=.4, full=.12, roof="#5d5852 #6b645b #4b4a4a #736a5f #57504a", roof_skin=SLATE),
    F("texas brick", "#a9745a #b98b6c #9a6248 #c6a888 #8b5a48 #cdb79a #b07f66", skin=BRICK, trim="#e6dfd0 #d9cfbb #efeae0", sash="#ebe6da #3a3230", accent="#4a2f22 #22303f #5b231d #2b2b2d", fh=2.75, gh=2.8, bay=3.1, ww=1.15, wh=1.55, sill=.6, panes=(2, 2), surround=LINTEL, reveal=.1, cornice=(0, 0), pitched=1, kind="hipped", pitch=.62, eaves=.4, chimney=.4, garage=.3, roof="#6b6258 #5f5a54 #7b6a5a #57534f", roof_skin=SLATE),
    # --- Latin America and the Caribbean
    F("colonial town", "#c98a4f #b5523f #d9b45a #e6dcc4 #8fa9b8 #c97f6a #a5b08a #e3cf9f #9a4a42 #d98f5f #efece2", skin=STUCCO, trim="#ece6d6 #efece2", sash="#4a3322 #efece2", accent="#4a3322 #5b4030 #22405f #2f4a3a", fh=3.5, gh=3.9, bay=3.0, ww=1.05, wh=2.2, sill=.35, panes=(2, 3), surround=FRAME, reveal=.28, base=.5, cornice=(.18, .35), pitched=.35, pitch=.35, eaves=.3, gable=0, sides=.1, balcony=JULIET, balconies=.6, thick=.09, roof="#a56a4c #94604a #b07a5a", roof_skin=TILE),
    # Buenos Aires, Montevideo, Rosario: what Italian builders put up for everybody from 1870 to 1930, tall French windows under a heavy cornice and a flat roof behind it; and the flats that took its place
    F("river plate house", "#d8cfbd #c9bfae #e2d8c4 #cbb891 #d9c7a4 #bdb5a6 #e6dfd0 #c7a98a", skin=STUCCO, trim="#e2dac8 #d6ccb8 #cfc6b4", sash="#4a3a2c #2f3a33 #e6e0d2", accent="#2b2f2c #3a2c22 #24382e", fh=4.0, gh=4.3, bay=2.4, ww=1.05, wh=2.7, sill=.1, panes=(2, 3), surround=HOOD, reveal=.22, band=.6, base=.5, cornice=(.38, .7), sides=.1, balcony=JULIET, balconies=.95),
    F("river plate flats", "#d9d4c6 #cfc8b8 #c7beab #b98a66 #e4dfd3 #a9a396 #d2c4a8", skin=STUCCO, trim="#d9d4c6 #c9c3b5", sash="#e8e4da #55585a #6b4a30", accent="#2b2f2c #4a3a2c #5c6064", fh=2.85, gh=3.7, bay=3.3, ww=1.9, wh=2.15, sill=.08, panes=(2, 1), surround=NONE, reveal=.14, band=.25, cornice=(.1, .25), sides=.1, balcony=RUNNING, balconies=.9),
    F("brazilian colonial", "#f1efe8 #efece4 #f1efe8 #efece4 #e6d3a0", skin=STUCCO, trim="#2f5f8a #c9a040 #7a2f28 #35604f #22405f", sash="#f1efe8", accent="#2f5f8a #35604f #7a2f28 #c9a040", fh=3.3, gh=3.5, bay=2.3, ww=1.05, wh=1.9, sill=.6, panes=(3, 4), arch=1, surround=FRAME, reveal=.18, cornice=(.2, .25), pitched=1, pitch=.42, eaves=.55, gable=0, dado=(0, .5, .8), sides=.1, thick=.09, roof="#a56a4c #94604a #8a5240", roof_skin=TILE),
    F("andean adobe", "#e6dfcc #d9c9a8 #b98f68 #a87f5a #ece6d6 #c9a078", skin=STUCCO, trim="#d8cfba #5b4030", sash="#4a3322 #35608a", accent="#35608a #4a3322 #35604f", fh=2.8, gh=3.0, bay=3.1, ww=.95, wh=1.35, sill=.85, panes=(2, 2), surround=NONE, reveal=.3, cornice=(0, 0), pitched=1, pitch=.45, eaves=.55, gable=0, sides=.15, balcony=TIMBER, balconies=.25, thick=.09, roof="#94604a #8a5240 #a56a4c", roof_skin=TILE),
    F("unfinished brick", "#b0694a #a86044 #ba7656 #a05a40 #b8836a #c9bfae", skin=BRICK, trim="#a59f92 #b0aa9c", sash="#8d9194 #55585a #6a4a36", accent="#8d9194 #6a4a36 #3b4a55", fh=2.65, gh=2.8, bay=2.9, ww=1.2, wh=1.1, sill=.95, panes=(2, 1), surround=NONE, reveal=.1, cornice=(0, 0), proud=.03, slab=.2, pier=.11, every=(1, 2), sides=.3, stain=.5, roof="#a59d8e #8d8678 #a4a8ab"),
    F("iron hill house", "#c2583f #3f7a9a #d9a040 #4f8a6a #c98a9a #8a9ab0 #e6dcc4 #b04a42 #6fa0a8 #d9c07a", skin=SEAM, trim="#efece2", sash="#efece2", accent="#4a3322 #22405f #2f4a3a", fh=3.0, gh=3.1, bay=2.2, ww=.95, wh=1.75, sill=.55, panes=(2, 2), surround=FRAME, reveal=.06, cornice=(.3, .35), pitched=.8, pitch=.45, eaves=.2, projecting=.25, roof="#94604a #8f9496 #7a4a42 #a4a8ab", roof_skin=SEAM),
    F("caribbean cottage", "#e6cf7a #7fc0c0 #e69a9a #a8d0a0 #efece2 #8fb0d9 #e6a86a #c99ac0", skin=CLAPBOARD, trim="#f4f2ea", sash="#f4f2ea", accent="#2f7a8a #c2583f #35604f #f4f2ea", fh=2.8, gh=2.9, bay=2.2, ww=.95, wh=1.6, sill=.5, panes=(2, 3), surround=FRAME, reveal=.06, shutters=.9, cornice=(0, 0), pitched=1, pitch=.7, kind="hipped", eaves=.35, corners=.12, porch=.8, full=.9, roof="#a4a8ab #94493c #8f9496 #6f9a8a", roof_skin=SEAM),
    # --- the towns of the north between the wars: narrow blocks of plaster among pines
    F("slender house", "#e2c48c #d9b277 #e8dcc0 #dfc9a4 #cfd0bd #e6cfae #d8b89a #ece6d6", skin=STUCCO, trim="#ece6d8 #d9d3c4", sash="#ece8de #5b4a38 #7a4a38", accent="#5b3b2c #2f4a3a #7a5a3c", fh=2.85, gh=3.0, bay=3.0, ww=1.55, wh=1.4, sill=.85, panes=(2, 1), surround=NONE, reveal=.05, base=.5, cornice=(0, 0), pitched=.95, pitch=.42, eaves=.35, balcony=SLAB, balconies=.4, roof="#8a4a38 #7d4634 #4b4d52", roof_skin=TILE),
    F("funkis villa", "#ece6d6 #e8dcc0 #e2c48c #d8d4c8 #cfd0bd", skin=STUCCO, trim="#ece6d8 #6f665c", sash="#5b4a38 #ece8de #3f4145", accent="#5b3b2c #2f4a3a", fh=2.75, gh=2.8, bay=3.1, ww=1.6, wh=1.35, sill=.85, panes=(2, 1), surround=NONE, reveal=.05, base=.5, cornice=(0, 0), pitched=.75, pitch=.38, kind="hipped", eaves=.3, chimney=.8, roof="#8a4a38 #4b4d52 #3f4145", roof_skin=TILE),
    # --- the south seas
    F("queenslander", "#e9e6dd #d7dcd8 #c9d2c0 #e5dcc9 #b9c4c0 #d9cba8", skin=CLAPBOARD, trim="#f4f2ea", sash="#f4f2ea", accent="#5b231d #2f4a3a #22303f", fh=3.0, gh=3.1, bay=2.4, ww=.95, wh=1.75, sill=.5, panes=(2, 2), surround=FRAME, reveal=.06, cornice=(0, 0), pitched=1, pitch=.6, kind="hipped", eaves=.4, corners=.12, legs=2.0, porch=1, full=1, roof="#a4a8ab #8f9496 #7a3f34 #6b7f78", roof_skin=SEAM),
    F("federation brick", "#94503a #8a4836 #a05c44 #7d4032", skin=BRICK, trim="#ece6d6 #e6dcc4", sash="#ece6d6", accent="#2f4a3a #4f1a1a #22303f", fh=3.1, gh=3.2, bay=3.0, ww=1.2, wh=1.6, sill=.7, panes=(2, 2), surround=FRAME, reveal=.1, cornice=(0, 0), pitched=1, pitch=.65, kind="hipped", eaves=.5, porch=.8, full=.55, chimney=.9, roof="#a05c40 #94523a #8a4a38 #6b6d6e", roof_skin=TILE),
)


def _bare(colours: tuple, keep: float = .74) -> tuple:
    """The table's colours are those photos show, and a camera's curve deepens them. The viewer has such a curve of its own, so
    paint goes in paler than it comes out."""
    out = []
    for h in colours:
        c = _rgb(h)
        grey = float(c @ (.3, .59, .11))
        out.append("#%02x%02x%02x" % tuple(int(round(v)) for v in grey + (c - grey) * keep))
    return tuple(out)


def _rgb(h: str) -> np.ndarray:
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)


HOUSES = tuple(replace(f, walls=_bare(f.walls), roof=_bare(f.roof), accent=_bare(f.accent)) for f in (*HOUSES, *oldtowns.HOUSES))
fa.FAMILIES.update((f.name, f) for f in HOUSES)


@dataclass(frozen=True)
class Local:
    name: str
    cc: str  # countries; empty for any
    boxes: tuple  # south, north, west, east; empty for the whole country
    low: tuple  # houses of a few floors
    high: tuple  # the walk-up streets of a town
    lone: tuple  # open country and farms
    half: float  # share of the two-storey houses whose upper floor is under the slope of the roof
    plot: float  # metres of street to a house where the map drew a row as one; 0 leaves outlines alone
    most: float  # storeys; a house measured from space as higher than this was not seen well
    tall: tuple = ()  # homes over 27 m; empty for what the wider region builds
    work: tuple = ()  # shops and offices up to that height; empty for those of any town in the wider region

    def holds(self, cc: str, lat: float, lon: float) -> bool:
        return (not self.cc or cc in self.cc.split()) and (not self.boxes or any(s <= lat <= n and w <= lon <= e for s, n, w, e in self.boxes))


def _mix(text: str) -> tuple:
    """'rorbu 5; sea house 1' as pairs of a family and its weight."""
    return tuple((n.rsplit(" ", 1)[0].strip(), float(n.rsplit(" ", 1)[1])) for n in text.split(";")) if text else ()


def L(name, cc, boxes, low, high="", lone="", half=0.0, plot=0.0, most=3.0, tall="", work=""):
    low = _mix(low)
    return Local(name, cc, boxes if not boxes or isinstance(boxes[0], tuple) else (boxes,), low, _mix(high) or low, _mix(lone) or low, half, plot, most, _mix(tall), _mix(work))


LOCALS = (
    # --- single towns with a face of their own
    *(L(q.name, "", q.boxes, q.low, q.high, plot=q.plot, most=q.most) for q in oldtowns.TOWNS if q.name),
    # --- the north
    L("Júzcar", "ES", (36.6205, 36.6285, -5.1755, -5.1655), "blue village house 1", "blue village house 1", "", 0, 6.0, 3),
    L("Izamal", "MX", (20.920, 20.942, -89.030, -89.006), "yellow town house 8; flat concrete 1", "yellow town house 1", "yellow town house 1", 0, 9.0, 2),
    L("the coast of northern Norway", "NO", (65.0, 71.4, 10.5, 31.5), "nordland house 6; rorbu 2.5", "nordland house 4; sea house 2; nordic town 1", "nordland house 5; rorbu 2; falu cottage 1", 0.7, most=2.5),
    L("the Norwegian west", "NO", (57.8, 65.0, 4.0, 7.6), "nordland house 6; sea house 1; nordic timber 2", "nordland house 4; nordic town 3; sea house 1", "nordland house 4; falu cottage 2", 0.5, most=3),
    L("Iceland", "IS", (), "iron clad house 7; iceland concrete 2", "iron clad house 4; iceland concrete 4; modern infill .7", "iron clad house 3; iceland concrete 2", 0.5, most=3),
    L("the Faroes", "FO", (), "tarred house 5; iron clad house 3", "iron clad house 3; tarred house 2", "tarred house 5; iron clad house 2", 0.8, most=2.5),
    L("Greenland and Svalbard", "GL SJ", (), "arctic cabin 1", "arctic cabin 2; panel slab 1", "arctic cabin 1", 0.8, most=3),
    # (five floors of red and yellow brick round courts, not half timber)
    L("Copenhagen, Aarhus and Odense", "DK", ((55.60, 55.74, 12.45, 12.66), (56.13, 56.18, 10.16, 10.24), (55.38, 55.41, 10.36, 10.42)), "canalside north 2; copenhagen block 3; funkis villa 1; forest cottage 1", "copenhagen block 8; canalside north 1; modern infill 1", "forest cottage 1; funkis villa 1", 0, 9.0, 6),
    L("Oslo and Trondheim", "NO", ((59.88, 59.96, 10.66, 10.84), (63.41, 63.44, 10.36, 10.44)), "oslo block 2; nordic timber 3; funkis villa 1.5", "oslo block 7; nordic town 1; modern infill 1.5", "nordic timber 3; funkis villa 1", 0, 0, 6),
    L("Denmark's old towns", "DK", (), "half timbered 2; harled house 2; german house 2; forest cottage 1", "town of the middle 4; half timbered 1; flemish house 1", "thatched cottage 1; harled house 2; german house 2", 0.6, 7.5),
    # (three floors of ochre and cream plaster in rows between pines, and villas of wood or plaster among them)
    L("the cities round the Baltic", "SE FI", ((59.15, 59.5, 17.7, 18.3), (57.6, 57.8, 11.8, 12.15), (55.5, 55.72, 12.9, 13.3), (60.1, 60.35, 24.6, 25.3), (59.8, 59.9, 17.55, 17.75)), "funkis villa 4; nordic timber 2; slender house 2; falu cottage .3", "slender house 5; nordic town 4; modern infill 1; panel slab .6", "nordic timber 2; falu cottage 1", 0.2, most=4),
    L("the Swedish country", "SE FI AX", (), "falu cottage 6; nordic timber 2", "nordic town 5; panel slab 1; modern infill 1", "falu cottage 1", 0.7, most=3),
    # (the middle of a Russian city is plaster, from merchants' two floors to Stalin's eight; the log houses begin outside)
    L("the cities of Russia and Belarus", "RU BY", ((55.55, 55.92, 37.35, 37.88), (59.80, 60.08, 30.10, 30.55), (53.83, 53.97, 27.40, 27.70), (54.93, 55.10, 82.80, 83.10), (56.75, 56.92, 60.45, 60.75), (55.70, 55.86, 49.00, 49.25), (56.25, 56.36, 43.80, 44.10), (56.26, 56.33, 43.95, 44.08), (53.15, 53.30, 50.05, 50.30), (47.18, 47.32, 39.60, 39.80), (54.65, 54.85, 55.85, 56.15), (55.95, 56.08, 92.75, 93.00), (57.95, 58.05, 56.10, 56.35), (51.62, 51.75, 39.10, 39.30), (48.65, 48.80, 44.40, 44.60), (56.80, 56.90, 53.10, 53.30), (54.90, 55.05, 73.25, 73.50), (55.10, 55.22, 61.30, 61.50), (43.55, 43.62, 39.68, 39.78), (54.68, 54.74, 20.44, 20.58)), "moscow plaster 6; stalinka 1; log izba .25", "moscow plaster 2; stalinka 3.5; panel slab 5; modern infill .5", "log izba 2; steppe house 1", 0, 0, 9, tall="panel slab 5; point block 3; rendered tower 1; glass flats .5"),
    L("the towns of the Russian north", "RU", ((66.5, 74.0, 60.0, 180.0), (66.5, 70.0, 28.0, 60.0), (61.8, 62.3, 129.3, 130.2), (59.4, 59.7, 150.6, 151.0)), "panel slab 4; stalinka 2; log izba 1", "panel slab 7; stalinka 3", "log izba 1; shed 1", 0, 0, 9, tall="panel slab 1"),
    L("the Russian Far East", "RU", (42.0, 56.0, 127.0, 163.0), "steppe house 4; stalinka 1.5; log izba 2", "panel slab 6; stalinka 3; moscow plaster .7; modern infill .5", "log izba 2; steppe house 2", 0, 0, 9, tall="panel slab 5; point block 2; rendered tower 1; glass flats 1"),
    L("the south of Russia", "RU", (41.0, 50.0, 36.0, 48.5), "steppe house 7; german house 1", "panel slab 4; stalinka 2; moscow plaster 1", "steppe house 1", 0, 0, 6),
    L("Belarus", "BY", (), "steppe house 4; german house 2; log izba 2", "panel slab 5; stalinka 3; moscow plaster 1", "log izba 2; steppe house 2", 0, 0, 9),
    L("the Russian village", "RU BY", (50.0, 70.0, 27.0, 140.0), "log izba 5; german house 1", "panel slab 5; stalinka 2; log izba .5", "log izba 1", 1, most=5),
    # --- Britain and Ireland, by the stone under them
    L("the Cotswolds", "GB", ((51.5, 52.12, -2.42, -1.45), (52.45, 52.75, -.75, -.42)), "cotswold 1", "cotswold 12; london stock 1", "cotswold 1", 0.3, 6.5),
    L("the mill towns", "GB", ((53.33, 53.66, -2.72, -1.98), (53.70, 53.88, -1.72, -1.32), (53.32, 53.46, -1.56, -1.30)), "red london brick 6; british semi 4", "red london brick 5; postwar brick 1.5; modern infill 1.5", "dales stone 2; british semi 1", 0, 5.0, 5),
    L("the Dales and the Peak", "GB", ((53.1, 54.7, -2.7, -1.45),), "dales stone 7; british semi 2", "dales stone 5; london stock 1; british semi 1", "dales stone 1", 0, 5.0),
    L("Cornwall and the Welsh coast", "GB", ((49.8, 50.95, -6.5, -4.15), (51.6, 53.5, -5.4, -3.9), (54.3, 54.95, -3.7, -2.75)), "whitewashed cottage 5; dales stone 3; british semi 1", "harled house 3; whitewashed cottage 3; dales stone 2", "whitewashed cottage 3; dales stone 2", 0.2, 5.0),
    L("the northeast of England", "GB", ((54.45, 55.12, -1.9, -1.1),), "red london brick 5; british semi 4", "red london brick 4; craigleith tenement 3; postwar brick 1; modern infill 1", "dales stone 2; british semi 1", 0, 5.0, 5),
    L("Lothian", "GB", ((55.85, 56.0, -3.45, -2.9),), "harled house 3; craigleith tenement 2; british semi 1", "craigleith tenement 8; modern infill 1", "harled house 1", 0, most=5),
    L("the Scottish cities", "GB", ((55.7, 56.0, -4.7, -3.9),), "harled house 3; scots tenement 2; british semi 2", "scots tenement 8; modern infill 1", "harled house 1", 0, most=5),
    L("Scotland", "GB", (54.95, 61.0, -8.0, -0.5), "harled house 4; whitewashed cottage 3; dales stone 1", "harled house 2; craigleith tenement 3", "whitewashed cottage 3; harled house 3", 0.6, 6.0),
    L("inner London", "GB", (51.43, 51.575, -.24, .03), "london stock 9; red london brick 1", "london stock 4; red london brick 4; portland stone 1.2; postwar brick .8; modern infill .8", "london stock 3; british semi 1", 0, 5.5, 6),
    # (the inter-war belt round it, semi-detached and in short rows: brick below, often render or pebbledash above)
    L("outer London", "GB", (51.27, 51.71, -.53, .3), "british semi 6; red london brick 1; london stock 1.5; village villa 2.5; half timbered 1", "red london brick 4; london stock 4; british semi 2; modern infill 1", "british semi 1", .2, 7.5, 5),
    L("Bristol", "GB", (51.41, 51.51, -2.68, -2.50), "bath stone terrace 3; harled house 3; british semi 3; red london brick 1", "bath stone terrace 4; harled house 1; modern infill 1", "british semi 1", .1, 5.5, 4),
    L("the brick towns of the south", "GB", ((51.42, 51.49, -1.03, -.89), (50.88, 50.96, -1.47, -1.34), (50.78, 50.85, -1.12, -1.03), (51.54, 51.60, -1.83, -1.73)), "red london brick 5; british semi 4; village villa 2", "red london brick 4; london stock 2; postwar brick 1; modern infill 1", "british semi 1", .1, 5.0, 4),
    L("the brick and thatch of the south", "GB", ((50.5, 51.5, -3.0, -.9),), "forest cottage 4; village villa 4; british semi 2; thatched cottage 1.6", "village villa 4; london stock 2; harled house 1", "forest cottage 4; thatched cottage 2.5; village villa 2", 0.4, 8.0, 2.5),
    L("the Weald and the east", "GB", ((50.7, 53.0, -.9, 1.8),), "forest cottage 3; village villa 3; british semi 3; half timbered .8; thatched cottage .4", "london stock 5; village villa 2; half timbered .6", "forest cottage 4; thatched cottage 1; half timbered 1", 0.2, 8.0),
    L("Ireland", "IE", (), "whitewashed cottage 4; harled house 3; british semi 1", "harled house 3; london stock 2; whitewashed cottage 1", "whitewashed cottage 3; harled house 1", 0.2, 6.0),
    # --- France
    L("Paris inside its boulevards", "FR", (48.814, 48.903, 2.252, 2.416), "old french town 3; haussmann 2", "haussmann 7; old french town 4; modern infill .3", "haussmann 1", 0, 14.0, 9),
    L("the suburbs of Paris", "FR", (48.4, 49.2, 1.6, 3.0), "pavillon 7; millstone pavillon 2.4; old french town .6", "haussmann 2; old french town 3; modern infill 2; postwar brick 1", "pavillon 3; stone village 2", .1, 9.0, 5),
    L("Brittany and the granite end of Normandy", "FR", ((47.2, 48.95, -5.2, -1.6), (48.45, 49.75, -1.96, -1.15)), "breton granite 6; harled house 2", "breton granite 5; harled house 1", "breton granite 1", 0.6, 6.5),
    L("the Amalfi coast, Capri and Procida", "IT", ((40.53, 40.70, 14.18, 14.76), (40.74, 40.77, 13.98, 14.05)), "amalfi white 7; amalfi pastel 2.4; stone village .2", "amalfi white 7; amalfi pastel 2.6", "amalfi white 4; stone village 1", most=4),
    L("Alsace", "FR", ((47.5, 49.1, 6.9, 8.3),), "alsatian house 7; alsatian town house 2; german house 1", "alsatian house 7; alsatian town house 4.5", "alsatian house 3; german house 2", 0.4, 6.5, 4),
    L("Normandy", "FR", ((48.6, 50.1, -1.0, 1.7),), "half timbered 7; french town house 2", "half timbered 7; french town house 3", "half timbered 2; stone village 1; french town house 1", 0.4, 6.5, 4),
    L("the Basque country", "FR ES", (42.9, 43.55, -2.6, -1.0), "basque house 1", "basque house 3; spanish town 2", "basque house 1", 0, 8.0, 4),
    L("Provence and the Riviera", "FR MC", (43.0, 44.5, 3.0, 7.7), "provence 6; stone village 1", "provence 6; italian stucco 2; apartment tower .5", "provence 3; stone village 1", 0, 6.0, 5),
    L("Flanders", "BE FR", (50.6, 51.4, 2.2, 4.6), "flemish house 6; british semi 1", "flemish house 5; canal house 1; modern infill 1", "flemish house 1", 0, 5.5, 4),
    L("Wallonia and Luxembourg", "BE LU", (), "flemish house 4; german house 2; stone village 2", "flemish house 4; town of the middle 2; modern infill 1", "stone village 2; flemish house 1", .2, 6.0, 5),
    L("the canal towns of Holland", "NL", ((52.355, 52.392, 4.868, 4.935), (52.372, 52.392, 4.622, 4.652), (52.150, 52.168, 4.475, 4.505), (52.003, 52.020, 4.348, 4.370), (52.080, 52.100, 5.108, 5.132), (52.006, 52.018, 4.700, 4.722), (52.626, 52.638, 4.738, 4.760), (52.636, 52.646, 5.050, 5.072)), "canal house 1", "canal house 12; modern infill .5", "canal house 1", 0, 5.5, 5),
    # --- the Alps and the middle of Europe
    L("the Netherlands beside its canals", "NL", (), "dutch row house 8; canal house 1.2; modern infill .5", "canal house 4; dutch row house 3; modern infill 1.5", "dutch row house 3; forest cottage 1", 0, 5.6, 5),
    L("the Salzkammergut", "AT", (47.4, 47.95, 13.1, 14.0), "salzkammergut 6; salzkammergut barn 2.5", "salzkammergut 1", "salzkammergut 3; alpine timber 2; salzkammergut barn 1", 0.4, 0, 4),
    L("the Bernese Oberland", "CH", ((46.45, 46.80, 7.10, 8.36),), "oberland chalet on stone 4; oberland chalet 3; walser chalet 1; oberland hotel .7", "oberland hotel 4; oberland chalet on stone 3; alpine 1", "oberland chalet 3; walser chalet 2", 0, 0, 4),
    L("the Valais and the Bernese Oberland", "CH", ((45.9, 46.75, 7.0, 8.5),), "walser chalet on stone 4; walser chalet 2.5; alpine 1", "walser chalet on stone 4; alpine 3", "walser chalet 1", 0, 0, 4),
    L("the Engadine", "CH", (46.3, 47.0, 9.5, 10.5), "engadine house 5; walser chalet 1", "engadine house 1", "engadine house 1; walser chalet 1", 0, 0, 4),
    L("the towns of the Swiss plain", "CH", ((46.12, 46.60, 5.95, 6.75), (46.70, 47.75, 6.80, 7.55), (46.90, 47.85, 7.35, 8.60), (47.20, 47.75, 8.45, 9.50)), "german house 5; funkis villa 1.5; modern infill 1", "town of the middle 4; gruenderzeit 3; modern infill 2.5", "german house 2; alpine 2", .2, 0, 6),
    L("the German cities built anew", "DE", ((50.09, 50.15, 8.62, 8.75), (50.91, 50.97, 6.91, 7.00), (51.29, 51.34, 9.45, 9.54), (52.35, 52.40, 9.69, 9.78), (51.49, 51.54, 7.42, 7.51), (51.43, 51.48, 6.97, 7.05), (51.46, 51.50, 7.18, 7.26), (48.88, 48.91, 8.68, 8.73),
      (48.76, 48.80, 9.15, 9.21), (49.13, 49.155, 9.20, 9.24), (49.47, 49.51, 8.44, 8.50), (51.03, 51.06, 13.71, 13.77), (52.11, 52.15, 11.61, 11.67)), "fifties plaster 5; german house 1.5; gruenderzeit 1.5", "fifties plaster 5; gruenderzeit 2.5; modern infill 1.5; panel slab .5", "german house 1", 0, 0, 8),
    L("the brick north of Germany", "DE", ((52.6, 55.1, 6.6, 12.6), (51.4, 52.6, 5.9, 8.2)), "german house 4; dutch row house 3; forest cottage 1.5", "gruenderzeit 5; copenhagen block 2; postwar brick 1.5; modern infill 1", "german house 2; dutch row house 1; half timbered 1", .3, 0, 5),
    L("the half timbered towns of Germany", "DE", ((49.2, 52.2, 8.2, 11.5),), "german house 4; half timbered 3", "town of the middle 2; half timbered 3; gruenderzeit 3", "german house 2; half timbered 1", 0.4, 7.0),
    L("the old towns between the Elbe and the Danube", "CZ SK PL HU LT LV EE SI", (), "german house 5; town of the middle 1", "town of the middle 4; gruenderzeit 4; panel slab 1", "german house 1", 0.5, 9.0),
    L("the towns of France", "FR", (), "french town house 5; stone village 1.5; pavillon 1", "french town house 6; old french town 1; haussmann 1.5; modern infill .7", "stone village 2; french town house 1", 0, 0, 6),
    # --- Italy
    L("the Ligurian coast", "IT", ((43.95, 44.55, 8.35, 9.95), (43.75, 44.1, 7.5, 8.35)), "ligurian tower 4; ligurian tiled 4; italian stucco 1", "ligurian tower 1; ligurian tiled 1", "ligurian tower 1; ligurian tiled 2; italian stucco 2; stone village 1", 0, 5.6, 6),
    L("Burano", "IT", (45.480, 45.490, 12.405, 12.425), "burano house 1", "burano house 1", "", 0, 5.0, 3),
    L("Venice", "IT", (45.35, 45.60, 12.2, 12.6), "venetian house 1", "venetian house 1", "venetian house 1", 0, 8.0, 5),
    L("Rome", "IT", (41.79, 42.0, 12.36, 12.62), "roman stucco 1", "roman stucco 8; apartment tower 1; modern infill .5", "italian stucco 2; stone village 1", 0, 0, 7),
    L("Florence and the lower Arno", "IT", (43.65, 43.97, 10.25, 11.36), "florentine stucco 5; tuscan stone 1.2", "florentine stucco 9; tuscan stone .7", "tuscan stone 2; florentine stucco 1", 0, 0, 7),
    L("Tuscany and Umbria", "IT", (42.3, 44.1, 9.9, 13.0), "tuscan stone 5; italian stucco 3", "italian stucco 4; tuscan stone 2", "tuscan stone 1", 0, 7.0, 5),
    L("Apulia and the white south", "IT MT", ((39.7, 41.95, 16.0, 18.6), (35.7, 36.2, 14.1, 14.7)), "apulian white 5; stone village 1", "apulian white 5; modern infill .5", "apulian white 2; stone village 1", 0, 6.0, 4),
    L("the towns of Italy's south", "IT", (36.0, 41.3, 8.0, 18.6), "italian stucco 5; stone village 1.5; aegean block 1", "italian stucco 8; aegean block 2; modern infill .3", "stone village 1; italian stucco 1", 0, 0, 7, tall="sunny tower 1"),
    # --- Spain and Portugal
    L("Madrid", "ES", (40.25, 40.58, -3.90, -3.48), "spanish town 4; madrid brick 3", "madrid brick 6; spanish town 3.5; modern infill .5", "spanish town 1; stone village 1", 0, 9.0, 9),
    L("Barcelona", "ES", (41.32, 41.47, 2.05, 2.24), "spanish town 3; eixample house 3", "eixample house 8; spanish town 1.5; modern infill .8; apartment tower .8", "spanish town 1", 0, 11.0, 6),
    L("Catalonia and Valencia", "ES", ((40.5, 42.6, .1, 3.35), (38.7, 40.5, -0.8, .35)), "spanish town 5; stone village 1", "spanish town 5; eixample house 2; apartment tower 1", "stone village 2; spanish town 1", 0, 6.5, 5),
    L("the white towns of Andalusia", "ES", ((36.0, 37.6, -7.4, -1.6),), "andalusian white 7; spanish town 1", "andalusian white 4; spanish town 3; apartment tower 1", "andalusian white 1", 0, 6.0, 4),
    L("the Balearics", "ES", (38.6, 40.2, 1.1, 4.4), "mallorcan stone 5; andalusian white 1; spanish town 1", "mallorcan stone 2; spanish town 4; apartment tower 1", "mallorcan stone 1", 0, 6.5, 4),
    L("Galicia and the north of Portugal", "ES PT", ((41.4, 43.8, -9.4, -7.2),), "granite village 5; portuguese town 2", "granite village 2; portuguese town 4", "granite village 1", 0, 6.0, 4),
    L("Portugal", "PT", (), "portuguese town 5; andalusian white 2", "portuguese town 1", "andalusian white 2; portuguese town 1", 0, 5.5, 5),
    # --- the Balkans, the Aegean, the Caucasus
    L("the eastern shore of the Adriatic", "HR ME SI", (41.8, 45.6, 13.4, 19.4), "dalmatian stone 1", "dalmatian stone 5; panel slab .4", "dalmatian stone 1", 0, 6.5, 5),
    L("Croatia inland and Bosnia", "HR BA", (44.2, 46.6, 15.2, 19.5), "german house 6; italian stucco 1", "town of the middle 3; gruenderzeit 2; panel slab 2; aegean block 1.5", "german house 1", .2, 0, 6),
    L("Transylvania", "RO", (45.45, 47.9, 22.3, 26.0), "town of the middle 4; german house 3", "town of the middle 3; gruenderzeit 3; panel slab 4", "german house 1", .3, 9.0, 7, tall="panel slab 1"),
    L("the towns of Romania", "RO", (), "steppe house 5; german house 1.5; modern infill .5", "panel slab 5; gruenderzeit 2.5; stalinka 2; aegean block 1; modern infill .5", "steppe house 1", 0, 0, 8, tall="panel slab 5; rendered tower 1; glass flats .5"),
    L("Zagori and the Pindus", "GR", ((39.72, 40.12, 20.6, 21.12), (39.45, 39.75, 21.0, 21.3)), "zagori stone 5; greek village house 1.5", "zagori stone 2; greek village house 2", "zagori stone 1", 0, 0, 3),
    L("the Mani", "GR", (36.38, 36.86, 22.22, 22.52), "maniot tower 4; greek village house 2", "maniot tower 1; greek village house 1", "maniot tower 1", 0, 0, 4),
    L("the Ionian islands", "GR", (37.6, 39.85, 19.3, 20.95), "greek village house 5; italian stucco 2", "greek village house 3; italian stucco 3; aegean block 1.5", "greek village house 3; stone village 1", 0, 0, 5),
    L("Athens and Piraeus", "GR", (37.83, 38.12, 23.55, 23.90), "greek village house 2; aegean block 3", "aegean block 8; modern infill .5", "greek village house 1", 0, 0, 8),
    L("Thessaloniki", "GR", (40.56, 40.70, 22.86, 23.02), "greek village house 2; aegean block 3", "aegean block 8; modern infill .5", "greek village house 1", 0, 0, 9),
    # (not the Cyclades, Crete or the Dodecanese, whose roofs are flat)
    L("the Greek mainland", "GR", ((37.95, 41.8, 19.3, 26.7), (36.35, 37.95, 21.0, 24.1)), "greek village house 6; stone village .6; aegean block .4", "greek village house 3; aegean block 4", "greek village house 4; stone village 1", 0, 0, 4),
    L("the Ottoman towns", "AL MK XK BA BG TR", ((40.9, 41.6, 31.5, 33.2), (39.9, 44.4, 17.2, 25.5)), "ottoman house 3; german house 2; stone village 1", "ottoman house 1; panel slab 1; aegean block 3", "stone village 1; ottoman house 1", 0, 9.0, 4),
    L("Armenia", "AM", (), "tuff block 4; steppe house 2; stone village 1", "tuff block 6; panel slab 2; modern infill .7", "stone village 2; steppe house 1", 0, 0, 9, tall="tuff block 4; panel slab 3; rendered tower 1.5"),
    L("Azerbaijan", "AZ", (), "levant stone 4; steppe house 2", "levant stone 4; stalinka 2; panel slab 2; modern infill .5", "steppe house 1", 0, 0, 9),
    # --- the steppe and the oases
    L("Riga", "LV", (56.90, 57.02, 24.02, 24.25), "nordic timber 2; german house 1; riga tenement 2", "riga tenement 8; modern infill .5; gruenderzeit .5", "german house 1", 0, 12.0, 6),
    L("Lviv", "UA", (49.78, 49.90, 23.92, 24.12), "town of the middle 4; german house 3", "town of the middle 5; gruenderzeit 4; panel slab .5", "german house 1", 0, 9.0, 6),
    L("Ukraine", "UA", (), "steppe house 6; german house 2", "gruenderzeit 3; stalinka 3; panel slab 3; modern infill .5", "steppe house 1", 0, 0, 9),
    L("the steppe towns", "KZ KG MD", (), "steppe house 7; german house 1; modern infill .3", "stalinka 3; panel slab 4; moscow plaster 1.5; modern infill .5", "steppe house 1", 0, 0, 9, tall="panel slab 5; point block 2; rendered tower 1.5; glass flats 1"),
    L("the oases of Central Asia", "UZ TJ TM", (), "steppe house 5; buff brick house 2; arid earth 1.5", "stalinka 2; panel slab 5; buff brick house 1", "arid earth 2; steppe house 1", 0, 0, 9, tall="panel slab 5; rendered tower 2; glass flats .7"),
    L("Mongolia", "MN", (), "steppe house 4; log izba 1", "stalinka 3; panel slab 4; chinese walk-up 1; modern infill .5", "steppe house 1", 0, 0, 6, tall="point block 3; panel slab 2; rendered tower 1"),
    L("the cities of Iran", "IR", (), "buff brick house 4; persian walk-up 3; arid earth 1", "persian walk-up 8; modern infill .7", "arid earth 3; buff brick house 1", 0, 9.0, 8, tall="rendered tower 2; mansion tower 2; desert tower 2"),
    L("Iraq", "IQ", (), "mesopotamian house 6; arid earth 1", "mesopotamian house 3; gulf flats 2; tropical concrete 1", "arid earth 2; mesopotamian house 1", 0, 10.0, 8, tall="desert tower 3; painted tower 2; glass flats 1"),
    L("the towns of Pakistan", "PK", (), "punjab house 6; red brick frame 1; arid earth 1", "punjab house 5; painted concrete 2; tropical concrete 1", "arid earth 2; punjab house 1; red brick frame 1", 0, 7.5, 8, tall="painted tower 5; glass flats 1"),
    L("Afghanistan", "AF", (), "arid earth 6; punjab house 2", "punjab house 4; tiled front 2", "arid earth 1", 0, 0, 6),
    L("old Tbilisi", "GE", (41.66, 41.72, 44.76, 44.84), "tbilisi yard house 5; old tbilisi 3", "old tbilisi 4; tbilisi yard house 3; stalinka 1; modern infill .3", "tbilisi yard house 1", 0, 0, 6),
    # --- North Africa and the Near East
    L("Chefchaouen", "MA", (35.15, 35.19, -5.29, -5.24), "medina blue foot 6.5; medina blue 3", "medina blue foot 6; medina blue 3", "", 0, 6.0, 3),
    L("the Moroccan south", "MA", (29.0, 32.6, -10.0, -4.0), "medina rose 1; rose walk-up 1.2", "rose walk-up 5; medina rose 1.5", "medina rose 1", 0, 8.0, 5),
    L("the new towns of Morocco", "MA", (), "maroc walk-up 3; medina white 1", "maroc walk-up 7; tropical concrete .7", "arid earth 1", 0, 8.0, 6),
    L("the Maghreb's coast", "DZ TN LY", (), "medina white 3; maroc walk-up 1.5; arid earth .5", "medina white 2; maroc walk-up 3; tropical concrete 1", "arid earth 1", 0, 8.0, 6),
    L("Oman", "OM", (), "gulf villa 7; medina white 1.5; arid earth .5", "gulf villa 3; gulf flats 4", "arid earth 2; gulf villa 1", most=5),
    L("the Gulf", "AE QA KW BH SA", (), "gulf villa 5; aegean block 1; arid earth .8", "gulf flats 5; modern infill 1; levant stone .7", "gulf villa 2; arid earth 3", most=9, tall="glass flats 3; glass tower 3; rendered tower 1.5; banded glass tower 1.5; desert tower 1.5"),
    L("the Nile", "EG", (), "nile flats 4; red brick frame 2.5; arid earth .7", "nile flats 7; red brick frame 2; tropical concrete .5", "arid earth 2; red brick frame 2", 0, 9.0, 12),
    L("the towns of the Sudan", "SD SS MR", (), "arid earth 5; painted concrete 2; block and tin 1", "tropical concrete 4; painted concrete 3; arid earth 1", "arid earth 2; banco house 1", 0, 0, 7, tall="painted tower 4; glass flats 1"),
    L("Asmara", "ER", (), "italian stucco 5; tropical concrete 1; block and tin 1", "italian stucco 5; tropical concrete 1; modern infill .3", "stone village 1; block and tin 1", 0, 0, 5),
    L("the shores of the Horn", "SO DJ", (), "tropical concrete 3; swahili house 2; tin roof house 2; medina white 1", "tropical concrete 4; painted concrete 2", "block and tin 1; stilt house .3", 0, 0, 5),
    L("the highlands of Yemen", "YE", (), "yemen tower 1", "yemen tower 1", "yemen tower 1", 0, 0, 8),
    # --- Africa south of the Sahara
    L("the mud towns of the Sahel", "ML NE BF TD", (), "banco house 5; block and tin 1", "tropical concrete 2; banco house 1", "banco house 1", 0, 0, 3),
    # (old Mombasa is a corner of its island; the rest is concrete)
    L("Mombasa", "KE", ((-4.10, -4.071, 39.60, 39.72), (-4.071, -4.052, 39.60, 39.671), (-4.052, -3.95, 39.60, 39.76)), "duka block 3; tropical concrete 3; swahili house 1; tin roof house 1", "painted concrete 3; tropical concrete 3; duka block 1", "block and tin 1", 0, 0, 6),
    L("the Swahili coast", "KE TZ", ((-6.2, -6.1, 39.1, 39.3), (-2.3, -2.25, 40.85, 40.95), (-4.08, -4.03, 39.65, 39.70)), "swahili house 1", "swahili house 1", "block and tin 1", 0, 0, 4),
    L("the towns of southern Nigeria", "NG BJ", (4.2, 8.3, 1.6, 9.6), "block and tin 4; lagos walk-up 3; duka block 1", "lagos walk-up 7; duka block 1; tropical concrete 1; painted concrete 1", "block and tin 1", 0, 0, 5),
    L("Africa between the tropics", "KE TZ UG RW BI ET SS CF CM GA CG CD AO ZM MW MZ NG BJ TG GH CI LR SL GN GW GM SN CV ST GQ MG KM", (), "block and tin 4; duka block 3; tropical concrete 1", "duka block 5; tropical concrete 2; painted concrete 2", "block and tin 1", 0, 0, 6),
    L("the Cape winelands", "ZA", (-34.8, -33.5, 18.3, 20.5), "ranch stucco 4; cape dutch 1.5", "", "cape dutch 3; ranch stucco 1", 0, 0, 6),
    # --- south and east of Asia
    L("Male", "MV", (4.165, 4.182, 73.495, 73.545), "male block 5; coral house 1", "male block 9; tiled front 1", "coral house 1", 0, 9.0, 14),
    L("the atolls", "MV", (), "coral house 1", "coral house 2; male block 1", "coral house 1", 0, 0, 4),
    L("the valley of Kathmandu", "NP", (27.6, 27.8, 85.2, 85.5), "newari house 5; painted concrete 2", "painted concrete 4; newari house 3; red brick frame 1", "newari house 1", 0, 6.0, 6),
    L("the towns of Vietnam", "VN", (), "tube house 5; tin roof house 1", "tube house 1", "tin roof house 2; javanese house 1", 0, 4.4, 7),
    L("Cambodia", "KH", (), "khmer row house 5; stilt house 1; tropical concrete 1", "khmer row house 4; tropical concrete 2; tube house 1", "stilt house 4; tropical concrete 1", 0, 4.6, 5),
    L("the river and forest villages of south-east Asia", "KH LA MM TH MY BN", (), "stilt house 3; tropical concrete 3; shophouse 2", "", "stilt house 3; tropical concrete 1", 0, 0, 6),
    L("the Philippines", "PH", (), "tin roof house 4; tropical concrete 4; painted concrete 1", "tropical concrete 5; painted concrete 2; shophouse .5", "tin roof house 3; stilt house 1", 0, 7.0, 6),
    L("Malaysia", "MY BN", (), "tropical concrete 5; shophouse 2; tin roof house 1", "shophouse 4; tropical concrete 3; modern infill .5", "stilt house 3; tropical concrete 1", 0, 6.5, 6),
    L("Bali", "ID", (-8.9, -8.05, 114.42, 115.73), "balinese shop 5; balinese house 1.5; tropical concrete 1", "balinese shop 6; balinese house 1; tropical concrete 1.5", "balinese shop 3; balinese house 1.5", 0, 0, 3),
    L("Java", "ID", (-9.0, -5.7, 105.0, 116.0), "javanese house 5; tropical concrete 1", "", "javanese house 1", 0, 0, 6),
    L("Indonesia's outer islands", "ID", (), "stilt house 2; block and tin 2; tropical concrete 1", "", "stilt house 1", 0, 0, 5),
    L("the lanes of Beijing", "CN", (39.88, 39.96, 116.35, 116.44), "hutong house 1", "", "hutong house 1", 0, 0, 2),
    L("south of the Yangtze", "CN", (28.5, 31.6, 116.5, 121.2), "huizhou house 4; tropical concrete 1", "", "huizhou house 1", 0, 0, 6),
    L("Hong Kong and Macau", "HK MO CN", (22.10, 22.51, 113.52, 114.45), "tong lau 3; chinese tiled house 3", "tong lau 7; chinese walk-up 1", "chinese tiled house 1", 0, 5.5, 12, tall="point block 6; mansion tower 2; glass flats 1"),
    L("Taiwan", "TW", (), "taiwan row house 8; modern infill .5", "taiwan row house 6; mansion block 1; modern infill .5", "taiwan row house 2; tin roof house 1", 0, 5.0, 6, tall="mansion tower 4; point block 2; glass flats 1"),
    L("South Korea", "KR", (), "korean villa 7; korean shop block 1; hanok .25", "korean villa 4; korean shop block 3; modern infill .4", "korean villa 3; tin roof house 1", 0, 0, 6, tall="korean flats 7; mansion tower 1; glass flats 1"),
    L("North Korea", "KP", (), "chinese tiled house 4; hanok 1; steppe house 1", "panel slab 5; stalinka 2; chinese walk-up 2", "chinese tiled house 3; hanok 1", 0, 0, 8, tall="panel slab 3; point block 4; rendered tower 2"),
    L("the towns of China", "CN", (), "chinese tiled house 5; chinese walk-up 1.5", "chinese walk-up 7; korean shop block .7", "chinese tiled house 5; stone village .5", 0, 0, 8, tall="point block 5; korean flats 1.5; rendered tower 1.5; mansion tower 1; glass flats 1"),
    L("old Kyoto", "JP", (34.96, 35.06, 135.70, 135.80), "machiya 3; machiya plaster 3; japan house 3", "tokyo pencil 3; mansion block 3", "japan house 1", 0, 5.5, 5),
    # (a black glaze keeps the wet snow off the tiles there, and boards keep it off the walls)
    L("the snowy coast of Japan", "JP", (35.9, 37.6, 136.0, 137.9), "japan house 5; machiya 2; machiya plaster 1.5", "japan house 4; machiya 1.5; machiya plaster 1.5; tokyo pencil 2; mansion block 1.5", "japan house 3; machiya 1", 0, 6.0, 4),
    # --- North America
    L("Cape Cod and the islands", "US", (41.2, 42.1, -71.2, -69.9), "shingle cottage 5; new england house 3", "new england house 2; shingle cottage 2", "shingle cottage 1", 0.5, 0, 3),
    # (small houses of a floor and a half on their own lawns, thousands to one plan)
    # (one builder, 1947 to 1958: small houses of boards or shingles painted pale, the long side to the street, rooms under the roof, and three generations of owners who built on)
    L("the Levittowns", "US", ((40.695, 40.765, -73.555, -73.475), (40.10, 40.21, -74.97, -74.78)), "cape cod house 6; us house 3; new england house 1", "rowhouse brick 2; postwar brick 1", "cape cod house 1", .6, 0, 3),
    L("Long Island", "US", ((40.55, 41.05, -73.73, -71.8),), "us house 5; shingle cottage 2.5; new england house 2", "rowhouse brick 2; postwar brick 1; modern infill 1", "us house 1; shingle cottage 1", .5, 0, 3),
    L("Philadelphia, Baltimore and Washington", "US", ((39.86, 40.09, -75.27, -75.02), (39.23, 39.36, -76.69, -76.53), (38.84, 38.96, -77.08, -76.95)), "rowhouse brick 8; us house 1", "rowhouse brick 5; prewar apartments 1.5; modern infill 1", "us house 1", 0, 5.0, 4),
    L("New England", "US", ((41.0, 45.4, -73.4, -66.9),), "new england house 7; us house 1", "new england house 3; rowhouse brick 3; tenement 1", "new england house 1", 0.2, 0, 4),
    L("New Orleans", "US", (29.85, 30.1, -90.2, -89.9), "southern porch house 5; creole house 2", "creole house 1", "southern porch house 1", 0, 0, 4),
    L("Charleston and Savannah", "US", ((32.7, 32.85, -80.0, -79.85), (32.0, 32.1, -81.2, -81.0)), "southern porch house 4; rowhouse brick 1; creole house 1", "creole house 2; rowhouse brick 2", "southern porch house 1", 0, 0, 4),
    L("Florida", "US", (24.4, 30.6, -83.5, -79.8), "florida block 6; southern porch house 1", "florida block 1; tropical concrete 1; modern infill 1", "florida block 1", 0, 0, 5),
    L("the mountain South", "US", (35.0, 37.4, -84.4, -80.7), "craftsman bungalow 3; us house 3.5; southern porch house 2; prairie brick .7", "rowhouse brick 3; prairie brick 1; modern infill .5", "southern porch house 2; log cabin 1; us house 1", .3, 0, 3),
    L("the South", "US", (29.0, 36.6, -95.0, -75.5), "southern porch house 2; us house 3; prairie brick 1", "rowhouse brick 2; prairie brick 1", "southern porch house 1; us house 1", 0, 0, 4),
    # (seven of ten new houses between Texas and Louisiana are faced with brick, nine of ten in the desert with stucco: Census, Characteristics of New Housing)
    L("Texas and Oklahoma", "US", ((25.8, 36.6, -100.5, -95.0), (36.6, 37.0, -100.0, -94.6)), "texas brick 7; us house 1.5; ranch stucco .5", "rowhouse brick 2; postwar brick 2; modern infill 1", "us house 2; texas brick 1", 0, 0, 4),
    L("the desert cities", "US", ((31.3, 35.2, -115.0, -109.1), (35.0, 37.0, -115.9, -114.0)), "ranch stucco 9; adobe 1", "modern infill 2; postwar brick 1", "ranch stucco 3; us house 1", 0, 0, 4),
    L("the adobe towns of New Mexico", "US", (31.3, 37.0, -109.1, -103.6), "adobe 5; ranch stucco 1", "adobe 1", "adobe 1", 0, 0, 4, work="adobe 5; ranch stucco 1"),
    # (the fields west of Chicago that were built over since 1975: two floors of pale siding with bricks on some fronts, not the bungalows of the city)
    L("the new suburbs west of Chicago", "US", ((41.45, 42.40, -88.60, -88.02),), "suburb house 5; suburb brick 3", "rowhouse brick 3; modern infill 1", "us house 1", 0.1, 0, 3),
    L("Chicago, Milwaukee and Detroit", "US", ((41.3, 42.55, -88.6, -87.0), (42.55, 43.35, -88.4, -87.7), (41.95, 42.85, -83.7, -82.4)), "us house 3; prairie brick 4; new england house 1", "rowhouse brick 3; tenement 1; prewar apartments 1", "us house 1", 0.4, 0, 4),
    L("the towns between the Appalachians and the Lakes", "US", ((38.4, 40.4, -82.4, -73.4), (40.4, 41.0, -82.4, -74.3), (41.0, 45.1, -82.4, -73.4)), "us house 5; new england house 2; prairie brick 1.5; rowhouse brick .6", "rowhouse brick 4; tenement 1; postwar brick 1", "us house 1", .3, 0, 4),
    L("the Midwest", "US", (36.6, 49.1, -104.0, -82.4), "us house 5; craftsman bungalow 2; prairie brick 1.5", "rowhouse brick 3; postwar brick 1; modern infill 1", "us house 1", .3, 0, 4),
    L("Denver and Salt Lake City", "US", ((38.65, 40.75, -105.30, -104.55), (40.35, 41.35, -112.12, -111.68)), "prairie brick 3.5; craftsman bungalow 2; us house 3; ranch stucco .6", "rowhouse brick 3; postwar brick 1; modern infill 2", "us house 1", .2, 0, 4),
    # (its towns lie on the dry plains between the mountains: no logs there)
    L("the towns of the dry West", "US", ((43.35, 43.80, -117.1, -116.0), (47.45, 47.85, -117.7, -117.0), (45.9, 46.75, -120.9, -118.2), (45.70, 45.86, -108.75, -108.35), (46.80, 46.95, -114.15, -113.90), (39.35, 39.70, -120.0, -119.60), (42.75, 43.60, -112.65, -111.85), (47.45, 47.56, -111.45, -111.15), (41.08, 41.20, -104.90, -104.70), (42.78, 42.90, -106.45, -106.20), (43.95, 44.20, -121.45, -121.10), (39.0, 39.15, -108.70, -108.40), (42.40, 42.70, -114.65, -114.30), (46.55, 46.65, -112.10, -111.95)),
      "craftsman bungalow 3; us house 4; ranch stucco 2", "rowhouse brick 3; modern infill 1.5; postwar brick 1", "us house 1", .2, 0, 3),
    L("the bungalow streets of the West Coast", "US CA", ((33.6, 34.4, -118.7, -117.0), (37.2, 38.1, -122.35, -121.7), (45.3, 49.4, -123.4, -121.9)), "craftsman bungalow 4; ranch stucco 1.5; us house 2; modern infill .3", "", "us house 1", 0.5, 0, 3),
    L("California's sunny towns", "US", ((32.5, 35.6, -121.0, -114.3), (35.6, 37.2, -121.6, -118.6), (37.2, 38.1, -121.7, -118.6), (38.1, 40.8, -122.6, -120.6)), "ranch stucco 5; craftsman bungalow 2; us house 1.5", "sf stucco 2; modern infill 2; postwar brick 1", "us house 1; ranch stucco 1", 0, 0, 3),
    L("Ontario", "CA", (41.6, 46.6, -83.2, -74.4), "prairie brick 4.5; us house 3; new england house 1", "rowhouse brick 4; modern infill 1.5; postwar brick 1", "us house 2; prairie brick 1", .3, 0, 4),
    L("the Canadian prairie", "CA", (48.9, 56.0, -114.8, -95.0), "us house 6; craftsman bungalow 1.5; ranch stucco 1", "rowhouse brick 2; modern infill 2; postwar brick 1", "us house 1", .1, 0, 3),
    L("the Yukon and the Northwest Territories", "CA", (60.0, 69.0, -141.1, -112.0), "us house 5; log cabin 1; modern infill .7", "modern infill 2; postwar brick 2; us house 2", "log cabin 2; us house 1", .3, 0, 3),
    L("the Canadian Arctic", "CA", ((60.0, 84.0, -112.0, -60.0), (69.0, 80.0, -141.0, -112.0), (55.0, 63.0, -79.5, -62.0)), "arctic cabin 1", "arctic cabin 3; panel slab .5; shed .5", "arctic cabin 1", .8, 0, 3),
    L("the towns of Alaska", "US", (51.0, 72.0, -180.0, -130.0), "us house 5; ranch stucco .5; log cabin .7", "modern infill 2; postwar brick 2; us house 2", "log cabin 2; us house 2", .4, 0, 3),
    # (stations, not towns: halls of sheet metal on legs)
    L("Antarctica", "AQ", (), "shed 3; arctic cabin 1", "shed 1", "shed 2; arctic cabin 1", most=4),
    # --- Latin America and the Caribbean
    L("the dry north of Mexico", "MX", ((22.3, 32.8, -117.2, -98.9),), "flat concrete 6; ranch stucco 1; colonial town .7", "flat concrete 4; colonial town 1.5; modern infill 1; postwar brick .5", "flat concrete 2; block and tin 1", 0, 8.0, 5, tall="glass flats 2; slab edge tower 1; painted tower 1"),
    L("the colonial towns of Mexico and Central America", "MX GT NI SV HN CU", (), "colonial town 5; tropical concrete 3", "colonial town 4; tropical concrete 2; modern infill .5", "tropical concrete 2; block and tin 1", 0, 8.0, 5),
    L("the desert coast of Peru and Ecuador", "PE EC", ((-9.0, -3.4, -81.5, -78.6), (-13.2, -9.0, -78.9, -76.6), (-15.6, -13.2, -76.6, -74.9), (-18.4, -16.4, -73.6, -70.2), (-3.4, 1.5, -81.2, -79.4)), "tropical concrete 5; unfinished brick 2.5; painted concrete 2; spanish town 1", "painted concrete 4; tropical concrete 3; unfinished brick 1.5; modern infill 1", "tropical concrete 2; unfinished brick 2", 0, 8.0, 7),
    L("the lowlands of Bolivia", "BO", (-22.0, -10.0, -65.0, -57.4), "tropical concrete 3; painted concrete 2.5; unfinished brick 2; spanish town 1", "painted concrete 3; tropical concrete 3; unfinished brick 1", "tropical concrete 1; block and tin 1", 0, 8.0, 6),
    # (Quito's new quarters are rendered and painted)
    L("the cities of highland Ecuador", "EC", ((-.40, .05, -78.60, -78.35), (-1.30, -1.20, -78.67, -78.58), (-2.94, -2.86, -79.06, -78.95)), "painted concrete 3; tropical concrete 2; unfinished brick 2; spanish town .7", "painted concrete 4; tropical concrete 2; modern infill 1; unfinished brick 1", "andean adobe 1", 0, 8.0, 7),
    L("the Andes", "PE BO EC", (), "andean adobe 3; unfinished brick 4", "unfinished brick 4; tropical concrete 2; andean adobe 1", "andean adobe 1", 0, 8.0, 7),
    # (Bogotá and Medellín are built of good red brick, flats and houses alike; the bare hollow kind is for the hills round them)
    L("the brick cities of Colombia", "CO", ((4.45, 4.85, -74.25, -73.98), (6.10, 6.36, -75.68, -75.50), (7.05, 7.20, -73.17, -73.05), (4.75, 4.86, -75.78, -75.64), (5.02, 5.10, -75.54, -75.44)), "postwar brick 3; madrid brick 2; unfinished brick 2.5; painted concrete 2; colonial town .7", "madrid brick 5; postwar brick 2; painted concrete 2; unfinished brick 1", "colonial town 1; block and tin 1", 0, 7.0, 7),
    L("Colombia", "CO", (), "colonial town 2; painted concrete 3; unfinished brick 2.5", "painted concrete 4; unfinished brick 1.5; tropical concrete 1.5", "colonial town 1; block and tin 1", 0, 7.0, 7),
    L("Venezuela", "VE", (), "painted concrete 3; spanish town 2; unfinished brick 2; tropical concrete 1", "painted concrete 4; tropical concrete 2; unfinished brick 1", "colonial town 1; block and tin 1", 0, 7.0, 7),
    # (streets of São Paulo, Curitiba or Fortaleza are rendered and painted; bare brick is for the hills and the edges of town, and the arched windows in colored frames for the old towns: br-colonial in oldtowns.py)
    L("Brazil", "BR", (), "painted concrete 3.5; tropical concrete 3; unfinished brick 1.5; brazilian colonial .25", "painted concrete 4; tropical concrete 3; modern infill .7; unfinished brick .3", "brazilian colonial 1; block and tin 1", 0, 7.0, 7),
    L("Valparaiso and the Chilean coast", "CL", (-43.5, -32.5, -74.5, -71.3), "iron hill house 5; tin roof house 2", "iron hill house 3; tropical concrete 2", "tin roof house 1", 0, 0, 5),
    # (rows of one floor behind a cornice, and flats of the nineteen-tens to seventies with a balcony to each)
    # (the count finds brick everywhere, and it is there, under render: no brown brick of New York stands in these streets)
    L("the towns of the Plate", "AR UY", (-39.5, -21.8, -72.0, -53.0), "river plate house 6; flat concrete 3; spanish town .4", "river plate flats 4; river plate house 3.5; flat concrete 1; painted concrete 1; haussmann .7; modern infill 1", "flat concrete 1", 0, 8.7, 9, tall="painted tower 3; concrete grid tower 2; slab edge tower 1.5; rendered tower 1; glass flats 1"),
    L("the towns of the Chilean north and middle", "CL", (-32.5, -17.4, -72.0, -66.9), "flat concrete 4; spanish town 2; tin roof house 1", "flat concrete 4; spanish town 1; modern infill 1", "flat concrete 1; tin roof house 1", 0, 0, 6, tall="rendered tower 3; slab edge tower 2; glass flats 2"),
    L("Santiago", "CL", (-34.4, -32.5, -71.3, -70.2), "spanish town 3; flat concrete 3; ranch stucco 1", "flat concrete 3; spanish town 2; modern infill 1.5; haussmann .5", "flat concrete 1; tin roof house 1", 0, 0, 9, tall="rendered tower 3; slab edge tower 2; glass flats 2"),
    L("Easter Island", "CL", (-27.3, -27.0, -109.6, -109.1), "tin roof house 5; painted concrete 1", "tin roof house 3; painted concrete 1", "tin roof house 1", .3, 0, 2),
    L("Patagonia", "CL AR FK", (-56.0, -43.5, -76.0, -57.0), "iron clad house 1", "", "iron clad house 1", 1, 0, 3),
    L("the Caribbean", "BM BS TC KY JM HT AG AI BB BL BQ CW AW DM GD GP KN LC MF MQ MS SX TT VC VG VI", (), "caribbean cottage 4; tin roof house 3; coral house 1", "creole house 2; tropical concrete 2; caribbean cottage 1", "caribbean cottage 1", 0, 0, 4),
    # --- the south seas
    L("New Zealand's towns", "NZ", (), "australian weatherboard 5; postwar brick 1.5; modern infill 1", "modern infill 2; postwar brick 2; terrace lace .5; australian weatherboard 1", "australian weatherboard 1", .2, 0, 3),
    L("Queensland", "AU", (-29.2, -10.0, 138.0, 154.0), "queenslander 4; ranch stucco 2; australian weatherboard 1", "", "queenslander 1", 0, 0, 3),
    L("Australia's cities", "AU", (), "federation brick 3; australian weatherboard 2; ranch stucco 2; terrace lace 1", "", "australian weatherboard 1", 0, 0, 3),
)


def local(place: dict, lat: float, lon: float) -> Local | None:
    """The region with houses of its own that a place lies in."""
    cc = (place or {}).get("cc") or ""
    return next((q for q in LOCALS if q.holds(cc, lat, lon)), None)


GRANITE = {"breton granite", "granite village"}


# What lies on the steep roofs of north-western Europe: slate where it is quarried or came by river, small flat tiles of brown clay elsewhere, and hollow ones only in the
# lowlands to the north. (countries, box, how much of it is slate; the rest is flat tile.) A house of timber or plaster wears its region's roof, whatever its kind has at home:
# under one brown tile for all, Monschau and Dinan were towns of Alsace.
COVERS = (
    ("FR", (47.15, 51.0, -5.3, .35), .95),  # Brittany, Anjou, Maine, the west of Normandy
    ("FR", (48.6, 50.2, .35, 1.75), .8),  # Rouen and the country of Caux
    ("FR", (49.5, 50.3, 4.0, 5.4), .92),  # the Ardennes
    ("FR", (46.5, 48.05, .35, 2.75), .5),  # Touraine, Berry, the Sologne
    ("FR", (46.4, 48.75, 2.75, 5.7), .1),  # Burgundy and Champagne
    ("FR", (47.4, 49.1, 6.8, 8.35), .03),  # Alsace
    ("DE", (49.9, 50.62, 6.0, 8.35), .93),  # the Eifel, the Moselle, the Hunsrueck, the Taunus and the Lahn
    ("DE", (50.62, 51.45, 7.15, 8.6), .93),  # Siegerland, Sauerland, the hills of Berg
    ("DE", (50.45, 50.70, 6.1, 6.65), .95),  # Monschau and its valley
    ("DE", (51.75, 51.95, 10.25, 10.75), .5),  # Goslar and the Harz
    ("DE", (50.25, 50.75, 10.6, 11.8), .85),  # the forest of Thuringia
    ("DE", (47.3, 49.9, 8.35, 13.9), .03),  # Swabia, Franconia, Bavaria
    ("GB", (50.6, 54.9, -3.0, 1.8), .12),  # England: small flat tiles of clay (its ribbed ones, by the North Sea, are no rule for York, Stratford and Lavenham)
    ("LU", (49.4, 50.2, 5.7, 6.6), .93),
    ("BE", (49.4, 50.45, 4.3, 6.5), .9),
)
ENGLISH_TILES = ("#6f5a4c", "#7a5f50", "#66544a", "#80614f", "#5f5048")
SLATES, FLAT_TILES = ("#4a5058", "#525960", "#5b626b", "#50565c", "#585d63"), ("#7a5a48", "#8a5a45", "#84604c", "#96543e", "#6f5446")


def covered(f: Family, cc: str, lat: float, lon: float) -> Family:
    """The family under the roof of its region (COVERS), and between the timbers of the Eifel and the Sauerland the white they are limed with there."""
    if cc == "FR" and f.name == "half timbered":  # (between French timbers lies lime with sand in it, cream and buff; one panel in nine is a faded rose, none is orange)
        f = replace(f, walls=("#e9e2d0", "#e3d6b8", "#e6dcc4", "#d8c8a8", "#e4dccb", "#cfbd9f", "#c6c5b2", "#e9e2d0", "#cfb5a2"), panes=(2, 3), wh=1.45, sill=.65)  # (and a tall casement of two leaves)
        f = replace(f, trim=("#3a2c22", "#54402f", "#6b5643", "#4a3f36", "#5f4a38"))  # oak that nobody tarred: brown, gray and pale beside each other
    if cc == "GB" and f.name == "half timbered":  # rows of lights with small panes in lead
        f = replace(f, bay=2.4, ww=1.5, wh=1.15, panes=(6, 4), sash=("#4a443c", "#5b5348", "#3f3a34", "#cfc6b2"))
    if cc == "GB" and f.name == "village villa":  # (an arch of bricks on edge over the window; a white hood over every one was a railway town's)
        f = replace(f, surround=fa.NONE)
    share = next((s for c, (a, b, u, v), s in COVERS if c == cc and a <= lat <= b and u <= lon <= v), None)
    if share and share >= .5 and f.name == "church" and f.roof_skin in (TILE, SLATE):  # (where the houses have slate the church has)
        return replace(f, roof_skin=SLATE, roof=SLATES)
    if share is None or f.roof_skin not in (TILE, SLATE) or f.wall != fa.PUNCHED or not f.pitched or f.pitch < .6 or f.roofed or f.kind == "mansard":
        return f
    n, tiles = round(20 * share), ENGLISH_TILES if cc == "GB" else FLAT_TILES
    f = replace(f, roof_skin=SLATE, roof=tuple(SLATES[i % len(SLATES)] for i in range(n)) + tuple(tiles[i % len(tiles)] for i in range(20 - n)))
    if f.name == "half timbered" and cc == "DE" and share > .8:
        f = replace(f, walls=("#ece8dc", "#e9e4d6", "#f0ece2", "#e6e0d0"), trim=("#2b2624", "#2f2824", "#332a24", "#5c2a24"), accent=("#3a5a40", "#7a2a26", "#8a3028", "#41584a"))
    return f


def quarried(home: Local | None, f: Family) -> Family:
    """A church, a castle or a town's wall in the stone its houses are built of: in Brittany and Galicia all of them are grey granite, whatever
    the country's other churches are."""
    if home is None or home.low[0][0] not in GRANITE or f.skin not in (ASHLAR, RUBBLE):
        return f
    return replace(f, walls=("#a39d90", "#989286", "#aca698"), trim=("#b3ad9f", "#a8a294"))


def waterside(home: Local) -> Local:
    """The same region at the edge of the water, where most houses are of the kinds that stand on posts."""
    own = tuple((n, q) for n, q in home.low if fa.FAMILIES[n].shore)
    if not own:
        return home
    k = 4 * sum(q for _, q in home.low) / sum(q for _, q in own)
    mix = lambda old: (*((n, q * k) for n, q in own), *(o for o in old if not fa.FAMILIES[o[0]].shore))
    return replace(home, low=mix(home.low), high=mix(home.high), lone=mix(home.lone))


OF_SKIN = {BRICK: "brick", STUCCO: "render", CONCRETE: "render", ASHLAR: "stone", RUBBLE: "stone", DRYSTONE: "stone", CLAPBOARD: "wood", DECK: "wood", SLATE: "wood", SEAM: "metal"}


def _swatch(name: str) -> str:
    """The colour that a word stands for; who told one outright means that one."""
    return name if name.startswith("#") else almanac.SWATCH[name]


class Counted:
    """What the almanac counted round a place, as this module uses it."""

    def __init__(self, lat: float, lon: float, fact=lambda name: None):
        """`fact` is the world's own (World.fact): it has the map round the spot and what agents corrected, and comes first."""
        ask = lambda table, kind: fact(f"{kind}.{table}") or almanac.likely(table, kind, lat, lon)
        self.wall, self.roof, self.floors, self.shape = ({k: ask(t, k) for k in ("house", "flats")} for t in ("wall", "roof", "floors", "roof_shape"))
        # colours only as told: a mapper's word for one is too rough to paint a street with, that of somebody who compared is not
        self.colours = {k: f.shares for k in ("house", "flats") if (f := fact(f"{k}.wall_colour")) and f.how == "told"}
        self.covers = {k: f.shares for k in ("house", "flats") if (f := fact(f"{k}.roof_colour")) and f.how == "told"}

        self.roofs = any(getattr(t[k], "how", "") == "told" for t in (self.roof, self.shape) for k in t)

    def painted(self, f: fa.Family, kind: str, seed: int, seen: list | None = None) -> fa.Family:
        """A house in one of the colours somebody saw here, if it is of a kind that is painted at all, and under a roof of one. `seen`: its roof from above, linear
        r, g, b against that of the roofs round here (1 is like most): which of them is the redder one, or the paler, is known, and only the rest is drawn by lot."""
        if (roof := self.covers.get(kind) or self.covers.get("house")) and not f.thatch:
            if seen and len(roof) > 1:
                C, s = np.array([fa.linear(_swatch(k)) for k in roof]), np.array(list(roof.values()), float) / sum(roof.values())
                off = np.log(C / np.exp(s @ np.log(C))) - np.log(np.clip(seen, .2, 5))
                p = s * np.exp(-(off ** 2).sum(1) / .08)
                roof = dict(zip(roof, p / p.sum())) if p.sum() > 1e-9 else {list(roof)[int(np.argmin((off ** 2).sum(1)))]: 1.0}
            word = fa.pick(tuple(roof.items()), float(np.random.default_rng(seed + 37).random()))
            one = _swatch(word)
            red = lambda c: (v := fa.linear(c))[0] > 2.1 * v[2] and v[0] > 1.5 * v[1]
            if not word.startswith("#") and f.roof_skin == TILE and red(one) and (own := [c for c in f.roof if red(c)]):  # "red" on a chart is any tile; the region knows which red: Delft's are orange, and came out as brown as a barn
                one = own[seed % len(own)]
            f = replace(f, roof=(one,))
        mix = self.colours.get(kind) or self.colours.get("house")
        if not mix or f.skin not in (STUCCO, CONCRETE, CLAPBOARD):
            return f
        return replace(f, walls=(_swatch(fa.pick(tuple(mix.items()), float(np.random.default_rng(seed + 31).random()))),))

    def lean(self, mix: tuple, kind: str, most: float = .7) -> tuple:
        """A mix of families with the shares of its walls, and of thatch, moved toward the counted ones, as far as those are sure and no
        farther than `most`: a quarter degree holds the brick town next door as well as the stone village."""
        wall, roof = self.wall[kind], self.roof[kind]
        shares = {"render": wall.shares["plaster"] + wall.shares["concrete"], **{k: wall.shares[k] for k in ("brick", "stone", "wood", "metal")}}
        told = getattr(wall, "how", "") == "told"  # somebody looked: that is no count to be leaned on, it is so
        mix = _toward(mix, lambda f: OF_SKIN.get(f.skin, "render"), shares, 1.1 if told else wall.sure, 1.0 if told else most)
        if any(fa.FAMILIES[n].thatch for n, _ in mix):
            t = roof.shares["thatch"]
            mix = _toward(mix, lambda f: f.thatch, {True: t, False: 1 - t}, roof.sure, .7)
        return mix

    def storeys(self, home: Local | None, area: float, dense: bool, rng) -> float:
        """How many floors a house nobody measured has; a half is a floor under the roof. Huts have one, and in the thick of a
        town few houses have only that."""
        if area < 28:
            return 1.0
        flats = float(np.clip((area - 50) / 150, 0, 1)) if dense else 0  # the smaller the plot, the likelier a house, in a town too
        low, high = self.floors["house"].shares, self.floors["flats"].shares
        s, most = {k: low[k] * (1 - flats) + high[k] * flats for k in low}, home.most if home else (6 if dense else 3)
        q = [(n, s[k] * (.25 if dense and n == 1 else 1)) for n, k in ((1, "1"), (2, "2"), (3, "3"), (4, "4"), (5, "5-6")) if n <= most]
        n = float(fa.pick(q, float(rng.random())))
        return 1.5 if n == 2 and home and rng.random() < home.half else n


# what a counted roof is drawn as, and its colours where the family's own are of another stuff
STUFF = {"tiles": (TILE, "#8a4f3a #9a6044 #7a4838 #a56a4c #83604e"), "slate": (SLATE, "#4b4e54 #55575b #43464b #5d5f66"), "metal": (SEAM, "#8f9496 #7d8184 #8a5a48 #6b7d86 #9a9c98 #7a4a3e"),
         "fibre cement": (SEAM, "#8f8e88 #7f7d78 #9b9a93 #76746e"), "concrete": (TILE, "#7d756c #6f6a64 #8a7a6e #67625e"), "felt": (SLATE, "#6b6660 #55524e #7a726a #5f5a55"), "thatch": (THATCH, "#8a7a58 #7a6c50 #94855f")}
SHINGLED = {"US", "CA"}  # where a roof written down as concrete or felt is asphalt shingles


UNSAID = 6  # to each flat roof that a mapper wrote down where all are flat, so many went without a word


def _unsaid(shares: dict) -> dict:
    """Where a region builds flat roofs a mapper notes the one that slopes: round Agra eight of ten that anybody had written down were gabled, and the town
    beside the Taj Mahal stood under pitched roofs."""
    more = {k: v * (UNSAID if k == "flat" else 1) for k, v in shares.items()}
    return {k: v / sum(more.values()) for k, v in more.items()}


def roofed(f: Family, known: Counted, height: float, cc: str, rng) -> Family:
    """A house of a country that has no region here, with a roof as they were counted round it. Tried on places left out of the
    count, that is right for 58 houses of 100, and the country's own mix of families for 37. Where somebody has told what the
    roofs are, that goes before what a region's houses usually wear."""
    if f.wall != fa.PUNCHED or f.name in ("church", "civic", "shed") or height > 24 or f.brackets or f.cornice[0] >= .5:  # a grand front and its roof are one design
        return f
    kind = "house" if height < 10 else "flats"
    draw = lambda a, u: next((k for k, c in zip(a.shares, np.cumsum(list(a.shares.values()))) if u < c), max(a.shares, key=a.shares.get))
    u = rng.random(4)
    of_told = lambda t: next((t[k] for k in (kind, "house") if getattr(t[k], "how", "") == "told"), None)
    form, stuff = (of_told(t) if known.roofs else t[kind] for t in (known.shape, known.roof))
    if form and f.pitched < .3 and getattr(form, "how", "") != "told":
        form = None if form.sure < .7 else SimpleNamespace(sure=form.sure, shares=_unsaid(form.shares))
    if form and u[0] < min(.95, form.sure * 1.6):
        k = draw(form, u[1])
        f = replace(f, pitched=0.0) if k == "flat" else replace(f, pitched=1.0, kind={"pyramidal": "hipped", "round": "gabled"}.get(k, k), pitch=f.pitch if f.pitched > .5 else .5, eaves=max(f.eaves, .3), cornice=(0, 0))
    if stuff and u[2] < min(.95, stuff.sure * 1.6):
        k = draw(stuff, u[3])
        if k in STUFF and not (known.roofs and k in ("concrete", "felt")):  # those lie on flat roofs there
            skin, colours = STUFF["felt" if cc in SHINGLED and k == "concrete" else k]
            if skin != f.roof_skin or k in ("concrete", "felt", "fibre cement"):
                f = replace(f, roof_skin=skin, roof=_bare(tuple(colours.split())), thatch=k == "thatch", thick=.32 if k == "thatch" else f.thick)
    return f


def _toward(mix: tuple, of, shares: dict, sure: float, most: float) -> tuple:
    """Recent kinds of building keep the share they had: what the count finds in an old street is not theirs, even where they are
    the only ones of that stuff in the mix."""
    new = lambda n: fa.SINCE.get(n, 0) >= 1980
    have: dict = {}
    for n, w in mix:
        if not new(n):
            k = of(fa.FAMILIES[n])
            have[k] = have.get(k, 0) + w
    total, known = sum(have.values()), sum(shares.get(k, 0) for k in have)
    if len(have) < 2 or known < .15:  # it counted none of what is built here
        return mix
    t = min(most, max(0.0, (sure - .45) * 1.7))
    return tuple((n, w if new(n) else w * (1 - t + t * shares.get(k := of(fa.FAMILIES[n]), 0) / known / (have[k] / total))) for n, w in mix)


def told(home: Local | None, fact, where: str | None = None) -> Local | None:
    """A region whose houses somebody has looked at and named: the facts house.family, flats.family and work.family (shops and offices), shares by
    the name of a family, and house.plot, how many metres of street a house has where the map draws a row as one. `where` is the wider region
    (facades.py), whose houses stay where only its shops were looked at."""
    if (f := fact("house.plot")) and home:
        home = replace(home, plot=float(f.value))
    low, high, work = (tuple(f.shares.items()) if (f := fact(f"{k}.family")) else None for k in ("house", "flats", "work"))
    if work and not home and not low and not high and where in fa.MIX:
        home = Local("here", "", (), fa.MIX[where], fa.MIX.get(where + "+", fa.MIX[where]), fa.MIX[where], 0.0, 0.0, 6)
    if not low and not high:
        return replace(home, work=work) if work and home else home
    home = home or Local("here", "", (), low or high, high or low, low or high, 0.0, float(f.value) if f else 0.0, 6)
    return replace(home, work=work or home.work, low=low or home.low, high=high or low or home.high, lone=low or home.lone, most=max(home.most, 6) if low else home.most)


def counted(home: Local, c: Counted) -> Local:
    """A region with its counts. The counts are a quarter degree wide or wider, so a country leans on them and a valley hardly does."""
    wide = max((max(n - s, e - w) for s, n, w, e in home.boxes), default=90)
    most = float(np.clip(.05 * wide, .06, .35))
    return replace(home, low=c.lean(home.low, "house", most), high=c.lean(home.high, "flats", most), lone=c.lean(home.lone, "house", most))


PALACE = re.compile(r"\b(palaz|palác|palac|palais|palast|paleis|palau|paço|pałac|casa d|ca')", re.I)  # one house, however long
WORKS = re.compile(r"\b(brew ?house|brewery|warehouse|wharf|granary|malt ?house|maltings|cannery|cotton mill|flour mill|roller mill|pakhuis|speicher)\b|speicher$", re.I)
BRICKED = {"GB", "IE", "US", "CA", "NL", "BE", "DE", "DK", "SE", "NO", "PL", "AU", "NZ"}


def works(p: dict, area: float, cc: str) -> dict:
    """An old wharf, brewery or warehouse, by its name, whatever is in it today: one tall block of brick under many small arched windows, no row of
    cottages. Where nobody has told its height it has five to seven floors."""
    if cc not in BRICKED or area < 260 or p.get("facade_material") not in (None, "brick") or p.get("what") or p.get("part") or not WORKS.search(p.get("name") or (p.get("names") or {}).get("primary") or ""):
        return p
    high = p.get("height") or p.get("seen_height")
    if (high or 3.4 * (p.get("num_floors") or 5)) > 34 or (p.get("num_floors") or 9) < 3 or (high or 99) < 9:
        return p  # a new tower that kept the name, or the low sheds of a yard
    return {**p, "works": True, **({} if high or p.get("num_floors") else {"num_floors": 5 + (area > 420) + (area > 900)})}


def of_works(cc: str) -> fa.Family:
    if cc in ("GB", "IE"):
        return replace(fa.FAMILIES["london stock"], bay=3.0, ww=1.35, fh=3.4, wh=1.9, band=0, pitched=.3)
    return fa.FAMILIES["brick loft"]


def plots(raw: list[tuple], home: Local, read: dict) -> list[tuple]:
    """Rows of houses that the map draws as one outline, cut to the width one house has there. A front that a photo has
    read stays as it is, and so do halls, churches and blocks of flats."""
    out = []
    pairs = shapely.STRtree([r[1] for r in raw]).query([r[1] for r in raw], predicate="dwithin", distance=.6)
    joined = np.bincount(pairs[0], minlength=len(raw)) > 1
    for (p, poly, near, xy), touches in zip(raw, joined):
        c, s, high = p.get("class"), p.get("subtype"), p.get("height") or (p.get("num_floors") or 0) * 3.1
        whole = c in fa.HOLY | fa.CIVIC | fa.SHED | {"school", "hospital", "hotel", "office", "retail"} or s in ("civic", "religious", "industrial", "agricultural", "education", "medical", "outbuilding", "entertainment", "military", "transportation") or bool(PALACE.search((p.get("names") or {}).get("primary") or ""))
        if whole or p.get("castle") or p.get("works") or high > 22 or p["id"] in read or p.get("look") or p.get("what") or p.get("part") or poly.area < 11 * home.plot or poly.area > 6000 or (not near and math.hypot(poly.centroid.x, poly.centroid.y) > 1500):
            out.append((p, poly, near, xy))
            continue
        rng = np.random.default_rng(int(hashlib.sha1(p["id"].encode()).hexdigest()[:8], 16) + 7)
        cells = _cut(poly, home.plot, rng, 1.9 * home.plot if touches else 18.0)
        if len(cells) < 2:
            out.append((p, poly, near, xy))
            continue
        for i, q in enumerate(cells):
            t = {**p, "id": f"{p['id']}/{i}", "row": True}
            step = float(rng.choice([-1, 0, 0, 0, 1])) + float(rng.uniform(-.12, .12))
            if t.get("num_floors"):
                t["num_floors"] = max(1, t["num_floors"] + round(step))
            for k in ("height", "seen_height"):
                if t.get(k):
                    t[k] = max(2.6, t[k] + step * (2.9 if t[k] > 7 else .9))
            out.append((t, q, near, np.asarray(q.exterior.coords)[:-1, :2]))
    return out


def _cut(poly, plot: float, rng, alone: float) -> list:
    """An outline cut across its length into houses, and once down its middle where two rows stand back to back."""
    from .roofs import principal
    ang, long, wide = principal(poly)
    c, s = math.cos(ang), math.sin(ang)
    P = np.asarray(poly.exterior.coords)[:, :2]
    u, v = P @ (c, s), P @ (-s, c)
    if long < alone:  # what stands by itself and is no longer than this is one house
        return [poly]
    n = max(2, round(long / plot))
    A = np.linspace(u.min(), u.max(), n + 1)
    A[1:-1] += rng.uniform(-.14, .14, n - 1) * long / n
    A[0] -= 1
    A[-1] += 1
    rows = max(1, round(wide / 13.0))
    B = np.linspace(v.min(), v.max(), rows + 1)
    B[0] -= 1
    B[-1] += 1
    good, scraps = [], []
    for a0, a1 in zip(A, A[1:]):
        for b0, b1 in zip(B, B[1:]):
            box = shapely.Polygon([(a * c - b * s, a * s + b * c) for a, b in ((a0, b0), (a1, b0), (a1, b1), (a0, b1))])
            cell = poly.intersection(box)
            for g in getattr(cell, "geoms", [cell]):
                if g.geom_type == "Polygon" and g.area > .5:
                    (good if g.area > 5 * plot * .7 else scraps).append(g)
    for q in scraps:  # what is left over goes to the neighbour it shares most wall with
        if not good:
            return [poly]
        k = max(range(len(good)), key=lambda i: good[i].buffer(.02).intersection(q.buffer(.02)).area)
        g = shapely.union_all([good[k].buffer(.01, join_style="mitre"), q.buffer(.01, join_style="mitre")]).buffer(-.01, join_style="mitre")
        if g.geom_type != "Polygon":
            return [poly]
        good[k] = g
    return good


def settle(f: fa.Family, r) -> fa.Family:
    """What houses of one family differ in, beyond the numbers in the building's record."""
    if f.told:  # somebody has seen it
        return f
    if f.name.startswith("ligurian") and r.random() < .72:  # most windows there are a dark hole between two open shutters, with nothing painted round them (Manarola: photographs)
        return replace(f, surround=NONE, trim=(str(r.choice(["#b3aa98", "#a49c8d", "#c2b8a4"])),))  # (and the edge of a roof of slabs is stone)
    if f.name == "salzkammergut":  # plaster to the eaves, a boarded gable, or boards from the first or second floor up
        return replace(f, band=float(r.choice([0, 2, 3, 3, 4, 4])))
    if f.name == "male block":  # no two owners bought the same windows, and the newer the house the more of it is glass
        kind = r.integers(8)
        ww, wh, sill, panes = ((1.9, 1.35, .9, (3, 1)), (1.2, 1.3, .9, (2, 1)), (.9, 1.2, .95, (1, 1)), (1.7, 2.1, .15, (2, 1)), (2.3, 1.6, .7, (4, 1)), (2.6, 2.2, .1, (3, 1)), (.7, 1.9, .5, (1, 2)), (1.5, .6, 1.7, (3, 1)))[kind]
        f = replace(f, ww=ww, wh=wh, sill=sill, panes=panes, bay=float(max(ww + .45, r.uniform(2.2, 3.4))), fh=float(r.uniform(2.75, 3.15)), balcony=int(r.choice([SLAB, RUNNING, RUNNING, JULIET])),
                    surround=int(r.choice([NONE, NONE, FRAME, HOOD])), sash=(str(r.choice(["#3e4244", "#8d9194", "#e6e4dc", "#5a4a40", "#2b2b2d"])),))
        look = r.random()
        if look < .35:  # the frame shows, and between it another colour
            f = replace(f, slab=float(r.uniform(.15, .3)), pier=float(r.uniform(.08, .2)), proud=float(r.uniform(.04, .1)), every=(int(r.choice([1, 1, 2])),),
                        infill=(str(r.choice(["#8f9ba0", "#b9b1a0", "#c9a58c", "#7f8f94", "#d9d4c4", "#a0655a", "#9fb0a4", "#5f6a70"])),))
        elif look < .5:
            f = replace(f, rhythm=(fa.RIBBON,))
        return f
    return f


def _ranked(jobs: list, least: int = 24) -> dict[int, str]:
    """Which roof has which of its family's colours, by job. A satellite's pixel holds shade, street and roof, so that the orange tiles of Delft came down as brown, and the browns
    nearest to that were what was laid. But which of two roofs is the redder one it does know: the family says how many are red, and the picture from above says which."""
    kin: dict[tuple, list[tuple[float, int]]] = {}
    for i, j in enumerate(jobs):
        seen, f = j.tags.get("roof_seen"), j.family
        if seen and seen[3] > .5 and len(f.roof) > 1 and not f.roofed and f.roof_skin == TILE:
            kin.setdefault(f.roof, []).append((float(seen[0]) / max(float(seen[2]), 1e-3), i))
    red = lambda c: (v := fa.linear(c))[0] / max(v[2], 1e-3)
    out = {}
    for roof, some in kin.items():
        if len(some) >= least:
            order = sorted(roof, key=red)
            for n, (_, i) in enumerate(sorted(some)):
                out[i] = order[n * len(order) // len(some)]
    return out


def repaint(jobs: list, pairs, hood) -> None:
    """Give every house one of its family's colours, and never that of the house beside it. Where a family names no trim,
    its mouldings are painted with the wall."""
    near: list[list[int]] = [[] for _ in jobs]
    for a, b in zip(*pairs):
        if a != b:
            near[a].append(int(b))
    done: dict[int, np.ndarray] = {}
    redder = _ranked(jobs)
    for i, j in enumerate(jobs):
        f = j.family
        if j.tags.get("look") or j.tags.get("thing") or f.name not in OWN and f.trim:
            continue
        if len(f.walls) == 1:  # a photo or a person has said which
            done[i] = _rgb(f.walls[0]) if f.walls[0].startswith("#") and len(f.walls[0]) == 7 else np.zeros(3)
            continue
        taken = [done[k] for k in near[i] if k in done]
        r = np.random.default_rng(j.seed + 8)
        order = [f.walls[k] for k in r.permutation(len(f.walls))]
        best = next((c for c in order if all(np.abs(_rgb(c) - t).sum() > 34 for t in taken)), order[0])
        done[i] = _rgb(best)
        roof, seen = f.roof, j.tags.get("roof_seen")
        if i in redder:
            roof = (redder[i],)
        elif seen and seen[3] > .5 and len(roof) > 1 and not f.roofed:  # of the colours this kind of roof has, the one nearest to what a satellite saw
            roof = (min(roof, key=lambda c: float(np.abs(np.array(fa.linear(c)) - seen[:3]).sum())),)
        pale = f.skin == BRICK and done[i] @ (.3, .59, .11) > 172  # brick that has been painted: no brick keeps its own shade
        j.family = replace(f, walls=(best,), trim=f.trim or (best,), roof=roof, skin=STUCCO if pale else f.skin)


OWN = {f.name for f in HOUSES}
