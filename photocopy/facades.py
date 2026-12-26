"""How buildings look, by where they stand, when they were likely built and what they are for.

A family is one way of building: its walls, windows, trim, ground floor and roof. The numbers are ordinary measures off
ordinary streets of that kind. `choose` picks one for a building from its tags, height and size and from the country's
mix, and varies it with the building's own seed; everything downstream (the mesh, the viewer's shader, the trimmings)
reads the numbers and knows no country.
"""

from __future__ import annotations

from dataclasses import dataclass, replace

import math
import re

import numpy as np

# close-up layers, in viewer/public/detail's order
DECK, BRICK, CLAPBOARD, STUCCO, ASHLAR, TILE, SLATE, SEAM, CONCRETE, FELT, RUBBLE, DRYSTONE = 15, 16, 17, 18, 19, 20, 21, 22, 23, 14, 24, 25
THATCH, SLABS = 26, 27  # roofs that only the library's materials know (facing.py)
PUNCHED, CURTAIN, SHEDS, CHURCH, CLASSICAL = range(5)  # what kind of wall the shader draws
# round windows and doors
NONE, FRAME, LINTEL, HOOD = range(4)
# balconies
JULIET, SLAB, RUNNING, TIMBER, LOGGIA, LONG = 1, 2, 3, 4, 5, 6
# how windows share a wall: one in the middle of each bay, two drawn together, a wide one and a narrow one by turns, a strip
# all along, a strip round the corners only
EVEN, PAIRS, TURNS, RIBBON, CORNERS = range(5)
SLEEVE = 8  # added to it: a grille through the wall under each window, for its air conditioner
# the front of a balcony cut into the wall
SOLID, PANE, BARS, OUTSIDE = range(4)  # the last stands out from the wall, a mesh of its own
# what the ground floor may be
HOUSE_DOOR, GARAGE, LOBBY = 0, 2, 3


@dataclass(frozen=True)
class Family:
    name: str
    walls: tuple
    skin: int = STUCCO
    trim: tuple = ("#e8e4da",)
    sash: tuple = ("#efece4",)
    accent: tuple = ("#3b2a20", "#2c3a34", "#22303f", "#5b231d")
    roof: tuple = ("#6d6a66", "#8d8a84", "#5b5856")
    roof_skin: int = FELT
    wall: int = PUNCHED
    fh: float = 3.2  # floor to floor, metres
    gh: float = 3.4  # the same for the ground floor
    bay: float = 2.9  # wall per window
    ww: float = 1.05
    wh: float = 1.7
    sill: float = 0.85  # above the floor
    arch: int = 0  # 0 flat, 1 a shallow curve, 2 round
    panes: tuple = (1, 2)
    reveal: float = 0.16
    surround: int = LINTEL
    pair: int = 1  # windows side by side in a bay
    shutters: float = 0.0  # chance
    band: float = 0.0  # how strong the line between floors is
    base: float = 0.0  # a rusticated or painted ground floor
    cornice: tuple = (0.25, 0.4)  # how far it stands out and how tall, metres
    brackets: bool = False
    pitched: float = 0.0  # chance
    kind: str = "gabled"
    pitch: float = 0.6
    eaves: float = 0.35
    projecting: float = 0.0  # chance of bay windows
    canted: bool = True
    balcony: int = 0
    balconies: float = 0.0  # chance
    stoop: float = 0.0
    escape: float = 0.0  # fire escapes
    iron: int = 0  # and their paint, where somebody has seen it: 1 black, 2 rust, 3 as the trim
    ac: float = 0.0  # window units, by window
    garage: float = 0.0
    chimney: float = 0.0
    tank: float = 0.0  # a timber water tank on tall roofs
    shops: float = 0.0  # chance that a front on the street is a shop, named on the map or not
    # the frame of a tall building, which stands out from what fills it
    rhythm: tuple = (EVEN,)  # any of these
    proud: float = 0.0  # metres it stands out
    slab: float = 0.0  # height of the floors' edges
    pier: float = 0.0  # half the width of the piers between bays
    every: tuple = (1,)  # bays between piers
    infill: tuple = ()  # what is between, where it is not the wall's own colour
    stain: float = 0.0  # rain on bare concrete
    loggia: tuple = ()  # every how many bays there is a balcony; a building draws one of these
    loggias: float = 0.0  # chance
    rail: tuple = (SOLID,)
    steps: float = 0.0  # chance of setbacks
    # what a region's own houses have (vernacular.py says where they stand)
    gable: float | None = None  # chance that the gable looks at the street; None: the ridge follows the long side
    sides: float = 0.7  # chance of windows in a side wall that others stand close to
    knee: float = 0.0  # wall over the top floor under the slope of the roof: a storey and a half
    corners: float = 0.0  # width of the boards down the corners of a timber house
    thick: float = 0.17  # depth of the roof's edge; under 0.12 the tiles end with no board before them
    thatch: bool = False  # that edge is the roof's own stuff
    jetty: float = 0.0  # metres the upper floors stand out over the ground floor
    frame: float = 0.0  # chance that the timbers show
    porch: float = 0.0  # chance of a roofed porch along the front
    full: float = 0.6  # chance that the porch takes the whole front
    flight: float = 0.0  # chance of steps up the front to a door on the floor above
    legs: float = 0.0  # it stands on posts this high, on level ground too
    shore: float = 0.0  # chance that it stands on posts where the ground falls away or lies under water
    skirt: float = 0.0  # metres a small roof over the ground floor stands out, all along the front
    gallery: float = 0.0  # metres a balcony across the whole front stands out, on every floor, between columns
    dado: tuple = ()  # metres of wall painted in the trim's colour from the ground up; a building draws one
    boards: tuple = ()  # how its bare timber has weathered: 0 brown, 1 grey, over 1 new
    row_front: bool = False  # its narrow fronts are built a row at a time, all to one plan (victorian.py)
    dormers: float = 0.0  # metres from one gabled dormer to the next along the eaves of a steep roof; 0 none
    steep: str = ""  # the kind of house it is after all where the laser saw a steep roof on it
    # what somebody who has seen the house says of it (houses.py)
    crown: str = ""  # the colour of the cornice, or of a bare top with no cornice, where it is not that of the trim
    pediment: str = ""  # "arch": a round gable over the middle of the cornice
    blind: int = 0  # every how many windows one is bricked up; 0 none
    blinds: float | None = None  # the share of windows with a blind drawn, where somebody has seen it
    stripes: bool = False  # string courses of a darker brick
    told: bool = False  # its colours are to be taken as they are
    roofed: bool = False  # and so is the colour of its roof, and what that is covered with
    head: float = 0.0  # how high over the pavement the top row of windows ends, where a photo shows it (fronts.py)
    stairhead: bool = True  # boxes and tanks nobody saw may stand on its roof
    arched: int = 0  # the floor, from the top, whose windows have round heads; 0 none
    peaked: bool = False  # the hoods over its windows are cut to a low peak
    belts: bool = False  # darker courses at the feet and heads of the windows
    frieze: float = 0.0  # metres of smooth band right over the top row of windows, in the trim's colour


def F(name, walls, **k):
    return Family(name, tuple(walls.split()), **{a: tuple(b.split()) if isinstance(b, str) and a in ("trim", "sash", "accent", "roof", "infill") else b for a, b in k.items()})


GREY_ROOF = "#4a4a4c #5a5652 #3d3e42 #6b5f55"
FAMILIES = {f.name: f for f in (
    # --- North America
    F("sf victorian", "#e9e2d2 #d8dedb #bccbd2 #e8d3b0 #b9c4b0 #f1ede4 #cdb7a3 #93a7b3 #dbb7a0 #a6b09d #d9c27e #8c98a8 #c4877a #6f8a86", skin=CLAPBOARD, trim="#f4f1e8 #f0ece0 #e9e3d3", sash="#f2efe6 #3a3230", accent="#5b231d #22303f #8a6a2c #2c3a34 #3b2a20",
      fh=3.35, gh=3.2, bay=2.1, ww=1.36, wh=2.1, sill=0.76, surround=FRAME, reveal=0.10, cornice=(0.55, 0.75), brackets=True, pitched=.35, pitch=.75, eaves=.4, projecting=.92, stoop=.55, garage=.45, flight=.8, corners=.13, gable=.9, sides=.25, row_front=True, roof=GREY_ROOF, roof_skin=SLATE),
    F("sf edwardian", "#e7dfcd #d9d3c4 #cfd6d2 #e2cda6 #c9b28e #efe9dc #b9bfb6 #d8b69a #a9b6bd", skin=CLAPBOARD, trim="#f0ece1", sash="#ece8dd", fh=3.1, gh=3.0, bay=2.3, ww=1.0, wh=1.65, sill=.75, surround=FRAME, reveal=.10, cornice=(.5, .5), brackets=True, projecting=.85, garage=.6, stoop=.3, flight=.4, corners=.12, sides=.25, escape=.12, steep="sf victorian", row_front=True, roof=GREY_ROOF),
    F("sf stucco", "#e9dfc8 #e3cfae #dcd6c8 #d6b99a #e8d9d0 #cfd5cd #c9d2d6 #efe6d2 #d7c08f", skin=STUCCO, sash="#e9e6dc #4a4d50", fh=2.9, gh=2.8, bay=2.6, ww=1.5, wh=1.35, sill=.85, panes=(2, 2), surround=NONE, cornice=(.18, .3), projecting=.5, garage=.85, steep="sf victorian", row_front=True, roof="#8a8782 #a8a59e #a8623f", ),
    F("us house", "#e9e6dd #d7dcd8 #c4cfd2 #e5dcc9 #b8c2ae #f0ece3 #c9b9a6 #9fb0b8 #8f9a93 #7f8d98 #a88b6d", skin=CLAPBOARD, sash="#f2f0ea #2a2a2c", accent="#5b231d #22303f #2f3a2e #1f1f21", fh=2.8, gh=2.8, bay=2.8, ww=1.0, wh=1.45, sill=.8, surround=FRAME, reveal=.07, shutters=.3, cornice=(0, 0), pitched=1, pitch=.55, eaves=.45, garage=.15, chimney=.5, roof="#5a5652 #4a4a4c #6b5f55 #57534f #7b736a", roof_skin=SLATE),
    F("ranch stucco", "#e2d3b8 #d8c4a2 #e9dfcd #cbb492 #dcc9b4", sash="#ebe8df #4b4038", fh=2.8, gh=2.8, bay=3.4, ww=1.5, wh=1.2, sill=.95, panes=(2, 1), surround=NONE, cornice=(0, 0), pitched=.9, pitch=.32, kind="hipped", eaves=.5, garage=.3, roof="#a8623f #9a5a3c #7b736a #8a6a55", roof_skin=TILE),
    F("log cabin", "#6b4a30 #7a5637 #5c4030 #845f3e #4e392b", skin=DECK, trim="#4a3524 #5f4530", sash="#3c5a42 #7b2f26 #e4ddcc #3a2b20", fh=2.6, gh=2.6, bay=3.0, ww=1.05, wh=1.0, sill=.95, panes=(2, 2), surround=FRAME, reveal=.1, cornice=(0, 0), pitched=1, pitch=.65, eaves=.7, chimney=.6, roof="#5a4a3c #46423e #54604e #6b5a48", roof_skin=SEAM),
    F("brownstone", "#7b5544 #6f4c3d #86604d #8f6b56 #75503f #9a7a63", skin=ASHLAR, trim="#6a4839 #84604e #5e4336", sash="#2d2320 #3a2c26 #1f2426", accent="#2b1a14 #1d2a2a #3a1c18", fh=3.5, gh=3.3, bay=1.95, ww=1.0, wh=2.05, sill=.6, surround=HOOD, reveal=.2, cornice=(.6, .8), brackets=True, stoop=.95, ac=.05, chimney=.4, roof="#8d8a84 #a8a59e #75736f"),
    F("rowhouse brick", "#8c4b3a #9b5743 #7a4437 #a4624b #6f4036 #94705c", skin=BRICK, trim="#d9d2c2 #b9aa93 #8a7d6b", sash="#eceae2 #1f2426 #2b2320", fh=3.2, gh=3.2, bay=1.95, ww=.98, wh=1.8, sill=.75, surround=LINTEL, cornice=(.45, .55), brackets=True, stoop=.7, ac=.1, chimney=.5, roof="#8d8a84 #a8a59e #75736f"),
    F("tenement", "#8f4a38 #a35b44 #7d4236 #b98d68 #c5a37c #9c6a52 #87564a #c8b79e", skin=BRICK, trim="#d8cdb6 #b7a184 #c9b998 #8c6e58", sash="#e8e5dc #2a2f2c #4a4038", fh=3.15, gh=3.8, bay=2.1, ww=.98, wh=1.75, sill=.75, arch=0, surround=HOOD, reveal=.11, band=.5, cornice=(.6, .9), brackets=True, escape=.9, ac=.22, roof="#8d8a84 #a8a59e #bdbab3 #5e5c5a"),
    F("cast iron loft", "#d9d3c4 #c9c5ba #e4dfd2 #b7b8b2 #a8a69c #cdbfa5", skin=STUCCO, trim="#e6e1d4 #cfcabc", sash="#2a2f33 #3b3f41 #d6d1c4", fh=4.1, gh=4.8, bay=1.95, ww=1.5, wh=2.75, sill=.55, panes=(2, 2), surround=FRAME, reveal=.32, band=1.0, cornice=(.8, 1.1), brackets=True, escape=.5, tank=.6, arch=0, roof="#8d8a84 #a8a59e #75736f"),
    F("brick loft", "#8a4a38 #97593f #7b4537 #a0705a #b48e6c", skin=BRICK, trim="#a79a83 #c4b79e", sash="#23282b #3e4a45 #5c6b66", fh=3.9, gh=4.5, bay=3.4, ww=2.45, wh=2.35, sill=.8, panes=(4, 3), surround=LINTEL, reveal=.25, arch=1, band=.35, cornice=(.35, .6), pier=.42, proud=.14, every=(1, 1, 2), escape=.3, tank=.6),
    F("prewar apartments", "#b98f6b #a87558 #c7ab86 #9d6b52 #cbb596 #8f5c48 #d2c2a6", skin=BRICK, trim="#d9cfb9 #cdc0a6", sash="#e2dfd5 #3a3f3c #51463c", fh=3.0, gh=4.0, bay=2.7, ww=1.25, wh=1.6, sill=.8, panes=(2, 2), surround=LINTEL, band=.25, base=.8, cornice=(.45, .8), ac=.2, tank=.75, roof="#8d8a84 #a8a59e #75736f"),
    F("postwar brick", "#b8ab92 #a37059 #c2bbab #94553f #ae9478 #c6bfb0", skin=BRICK, trim="#d8d4c8", sash="#d8d8d4 #6b6f70", fh=2.75, gh=3.3, bay=3.3, ww=1.9, wh=1.35, sill=.85, panes=(3, 1), surround=NONE, reveal=.1, cornice=(0.06, .25), balcony=SLAB, balconies=.45, rhythm=(EVEN, PAIRS, TURNS, CORNERS), stain=.25, ac=.3, tank=.3),
    # --- Britain, Ireland, the Low Countries, the North
    F("london stock", "#b39b74 #a58d69 #c0ab86 #9a8261 #8d7458 #b7a27c", skin=BRICK, trim="#efeadd #e9e3d3", sash="#f2efe7", accent="#1d2a3a #17261f #4f1a1a #141416", fh=3.1, gh=3.3, bay=2.0, ww=.98, wh=1.75, sill=.7, panes=(2, 2), arch=1, surround=LINTEL, base=.6, cornice=(.22, .35), pitched=.5, pitch=.6, eaves=.05, projecting=.25, chimney=.95, roof="#4b4e54 #55575b #3f4145", roof_skin=SLATE),
    F("british semi", "#a4553d #b7694c #8d4a38 #c9a988 #e8e2d2 #96503c", skin=BRICK, trim="#efeadd", sash="#f4f2ec", accent="#1d2a3a #4f1a1a #17261f #e9e6dc", fh=2.7, gh=2.7, bay=3.0, ww=1.6, wh=1.25, sill=.85, panes=(3, 1), surround=LINTEL, cornice=(0, 0), pitched=1, pitch=.75, kind="hipped", eaves=.35, projecting=.55, chimney=.9, roof="#7d4634 #5c4a42 #4b4d52 #8a5040", roof_skin=SLATE),
    F("canal house", "#6b3a2e #7d4636 #4e3029 #8d5a45 #3b302c #a4705a #d8cbb2", skin=BRICK, trim="#efeadd #e4dcc8", sash="#f4f1e8", accent="#17301f #1d2a3a #4f1a1a", fh=3.3, gh=3.9, bay=1.75, ww=1.12, wh=2.1, sill=.55, panes=(2, 3), surround=LINTEL, reveal=.08, cornice=(.4, .7), pitched=.8, pitch=1.2, eaves=.05, gable=.78, roof="#a05a42 #5c4a42 #6b3f33", roof_skin=TILE),
    F("nordic timber", "#8e3527 #a5452f #d9b25f #e9e4d6 #c7a25a #5c7079 #c9c5b8 #7b2f25", skin=DECK, trim="#f2efe6", sash="#f4f2ea", fh=2.7, gh=2.7, bay=2.9, ww=1.05, wh=1.35, sill=.85, panes=(2, 3), surround=FRAME, reveal=.05, cornice=(0, 0), pitched=1, pitch=.8, eaves=.45, chimney=.9, roof="#3f4145 #7d4634 #4b4d52 #8a4a38", roof_skin=TILE),
    F("nordic cabin", "#7b2f25 #8e3527 #5a3f2c #6b4a33 #4a3a2e #c79a45 #7a2c22 #64503c", skin=DECK, trim="#f2efe6 #ece7da", sash="#f4f2ea", accent="#2f4a3a #22303f #5b231d #e9e4d6", fh=2.5, gh=2.5, bay=3.1, ww=1.0, wh=1.1, sill=.9, panes=(2, 2), surround=FRAME, reveal=.05, cornice=(0, 0), pitched=1, pitch=.5, eaves=.5, chimney=.75, roof="#3f4145 #55585a #6b3026 #4a5a4c #2f3133", roof_skin=SEAM),
    F("nordic town", "#e3c48f #d9a66a #e9dcc0 #c98f6b #d8cbb2 #b7694c #e6d3a8", skin=STUCCO, trim="#eee6d2", sash="#f0ece0 #5b4a38", fh=3.3, gh=3.8, bay=2.5, ww=1.15, wh=1.8, sill=.75, panes=(2, 2), surround=FRAME, band=.4, base=.6, cornice=(.4, .5), pitched=.7, kind="mansard", roof="#5c4a42 #3f4145 #6f7f76", roof_skin=SEAM),
    # --- the Continent
    F("haussmann", "#d8cfbf #d2c8b6 #ded6c9 #c9beab #e2dcd1", skin=ASHLAR, trim="#dfd7c8", sash="#eeeade #d9d4c6", accent="#1c2a26 #26201c #17222f", fh=3.2, gh=4.2, bay=2.35, ww=1.2, wh=2.25, sill=.12, panes=(2, 3), surround=FRAME, reveal=.22, band=.7, base=.9, cornice=(.55, .6), brackets=True, pitched=.97, kind="mansard", eaves=0, balcony=RUNNING, balconies=.95, shutters=.12, chimney=.9, roof="#7b838a #6d757d #8a9197", roof_skin=SEAM),
    F("gruenderzeit", "#e3cf9f #d8b98a #e6dcc4 #c9b7a0 #d9a98a #bfc4b2 #cfd0c6 #e2c3a8 #b8a68c", skin=STUCCO, trim="#ece5d3 #e3d9c2", sash="#efeadd #6a5442", fh=3.6, gh=4.1, bay=2.5, ww=1.2, wh=2.1, sill=.7, panes=(2, 3), surround=HOOD, reveal=.2, band=.7, base=1.0, cornice=(.6, .7), brackets=True, pitched=.85, kind="hipped", pitch=.6, eaves=.15, projecting=.1, canted=False, balcony=JULIET, balconies=.3, chimney=.8, roof="#8e5238 #7d4634 #5c4a42", roof_skin=TILE),
    F("german house", "#efe9dc #e8dfc8 #f3f0e8 #e3d6b8 #d8d6cc #dcc7a4", skin=STUCCO, trim="#efe9dc", sash="#f4f2ea #6b4a30", fh=2.75, gh=2.75, bay=3.0, ww=1.25, wh=1.35, sill=.85, panes=(2, 1), surround=NONE, shutters=.25, cornice=(0, 0), pitched=1, pitch=.85, eaves=.5, chimney=.8, balcony=SLAB, balconies=.3, roof="#8e5238 #7d4634 #4b4d52 #9a5a3c", roof_skin=TILE),
    F("panel slab", "#b8b2a6 #aca89f #bdb29c #a9adac #c0baac #b3a793 #a39d91", skin=CONCRETE, trim="#b7b3a9", sash="#f0efea #8a8d8c", fh=2.75, gh=2.9, bay=3.1, ww=1.55, wh=1.4, sill=.85, panes=(2, 1), surround=NONE, reveal=.1, band=0, cornice=(0.05, .3), balcony=LOGGIA, balconies=.85, proud=.03, slab=.05, pier=.03, stain=.7, ac=.12, roof="#5e5c5a #75736f"),
    F("alpine", "#efe9dc #f1ece0 #f4f1ea #ece8de #e5d9c0 #e8d5a8 #e0c288 #d9b678 #d8c7a4 #e6cdb4 #d5d3c6", skin=STUCCO, trim="#6b4a30 #7a5637 #54392a", sash="#efece2 #6b4a30", accent="#4a6a4a #6b3a24 #5b4030 #3f5a3a", fh=2.75, gh=2.8, bay=2.5, ww=.98, wh=1.25, sill=.85, panes=(2, 2), surround=FRAME, reveal=.2, shutters=.75, cornice=(0, 0), pitched=1, pitch=.62, eaves=1.15, balcony=TIMBER, balconies=.85, chimney=.85, roof="#4e443e #453d3a #3e4043 #55504b #5a4a40 #4a4c4e", roof_skin=SLATE),
    F("alpine timber", "#6b645a #7c756a #5a5148 #877d70 #6f665a #5c4632 #503d2c #6b4e35 #8a6846", skin=DECK, trim="#4a3322 #5b4029", sash="#efe9dc #5b4029", accent="#7b2f26 #3f5a3a", fh=2.6, gh=2.7, bay=2.4, ww=.95, wh=1.15, sill=.85, panes=(2, 2), surround=FRAME, reveal=.08, shutters=.5, cornice=(0, 0), pitched=1, pitch=.6, eaves=1.2, balcony=TIMBER, balconies=.9, chimney=.8, roof="#4e443e #453d3a #5a5550 #4a4643", roof_skin=SLATE),
    # --- round the Mediterranean and east of it
    F("italian stucco", "#d9a679 #e0b98a #c98f6b #e3c9a0 #d6a45f #e8d9bd #c77f5a #dcc39a #e2d2b0", skin=STUCCO, trim="#e6dcc6 #d8c8a8", sash="#5b4030 #e8e2d2", accent="#35503c #4a3a2c #5c6f5a #6b5a44", fh=3.35, gh=3.8, bay=2.8, ww=1.05, wh=1.8, sill=.8, panes=(2, 2), surround=FRAME, reveal=.22, shutters=.85, band=.35, base=.3, cornice=(.5, .4), pitched=.9, kind="hipped", pitch=.36, eaves=.55, balcony=JULIET, balconies=.3, chimney=.5, roof="#a8623f #9a5a3c #b57350 #8e5238", roof_skin=TILE),
    F("spanish town", "#efe6d2 #e8d7b0 #e3c08a #f2eee4 #d9a67c #e6cfa6 #dcd0b8", skin=STUCCO, trim="#e9dfc8 #d8b06a", sash="#5b4030 #35503c #efeae0", accent="#4a3a2c #35503c", fh=3.3, gh=3.8, bay=2.7, ww=1.05, wh=2.15, sill=.12, panes=(2, 2), surround=FRAME, reveal=.22, shutters=.25, band=.3, cornice=(.35, .4), pitched=.55, pitch=.36, kind="hipped", balcony=JULIET, balconies=.95, roof="#a8623f #b57350 #9a5a3c", roof_skin=TILE),
    # (cloister.py: a wing of a monastery on the Greek mainland, of rough stone and much lime, small windows with bricks over them, a wooden balcony under the eaves)
    F("greek cloister", "#a49687 #9b8e7e #ad9e8b #958979", skin=RUBBLE, trim="#7d6350 #735a48 #846c58", sash="#4a3a2d #544434", accent="#45372b #4f4032", fh=2.95, gh=3.3, bay=2.5, ww=.74, wh=1.12, sill=.95, panes=(2, 2), arch=1, surround=LINTEL, reveal=.4, cornice=(0, 0), pitched=1, kind="hipped", pitch=.36, eaves=.5, sides=1, balcony=TIMBER, balconies=0, chimney=0, thick=.12, roof="#a8623f #b0704c #9a5a3c #b57a56", roof_skin=TILE),
    F("castle", "#cbbfa6 #bfb49e #d3c9b2 #b8ab93", skin=ASHLAR, trim="#d8d0be #c4b9a3", sash="#3a332c #4a4138", accent="#3b2a1f #4a3526", fh=4.1, gh=4.6, bay=3.9, ww=1.0, wh=1.9, sill=1.05, panes=(2, 3), arch=2, surround=FRAME, reveal=.38, cornice=(.18, .35), pitched=1, kind="hipped", pitch=1.15, eaves=.2, roof="#43464b #4d4f52 #54524f", roof_skin=SLATE, chimney=.9, dormers=7.8),
    F("castle hall", "#cbbfa6 #bfb49e #d3c9b2 #b8ab93", skin=ASHLAR, trim="#d8d0be #c4b9a3", sash="#3a332c #4a4138", accent="#3b2a1f #4a3526", fh=5.2, gh=5.4, bay=2.5, ww=1.05, wh=2.55, sill=1.15, panes=(2, 3), arch=2, rhythm=(PAIRS,), band=.6, surround=FRAME, reveal=.38, cornice=(.18, .35), pitched=1, kind="hipped", pitch=1.15, eaves=.2, roof="#43464b #4d4f52 #54524f", roof_skin=SLATE, chimney=.9),
    # (the town halls of Brabant, Flanders and Picardy, from the days of cloth: tall windows close together on every floor, rows of small dormers in a steep roof)
    F("cloth hall", "#cbbfa6 #bfb49e #d3c9b2 #b8ab93", skin=ASHLAR, trim="#d8d0be #c4b9a3", sash="#3a332c #4a4138", accent="#3b2a1f #4a3526", fh=5.4, gh=6.0, bay=2.45, ww=1.3, wh=3.5, sill=1.0, panes=(2, 4), arch=2, band=.7, surround=HOOD, reveal=.42, cornice=(.55, .7), brackets=True, pitched=1, kind="hipped", pitch=1.3, eaves=.2, roof="#43464b #4d4f52 #54524f", roof_skin=SLATE, chimney=0, dormers=3.4),
    F("castle tower", "#cbbfa6 #bfb49e #d3c9b2 #b8ab93", skin=ASHLAR, trim="#d8d0be #c4b9a3", sash="#3a332c #4a4138", accent="#3b2a1f #4a3526", fh=5.4, gh=6.2, bay=5.5, ww=.62, wh=1.6, sill=1.5, panes=(1, 2), arch=2, surround=FRAME, reveal=.38, cornice=(.18, .35), pitched=1, kind="hipped", pitch=1.15, eaves=.2, roof="#43464b #4d4f52 #54524f", roof_skin=SLATE, chimney=.5),
    F("railway chateau", "#a5714f #a87a58 #9c6b4c", skin=BRICK, trim="#c9bfa8", sash="#e4e0d4", accent="#3a2f28", fh=3.35, gh=5.2, bay=2.6, ww=1.1, wh=1.85, sill=.75, panes=(2, 2), surround=LINTEL, reveal=.22, band=.8, base=5.0, cornice=(.3, .5), pitched=1, kind="hipped", pitch=1.35, eaves=.25, roof="#6f9583", roof_skin=SEAM, dormers=3.6, chimney=.8),
    F("stone village", "#c9b48c #bfa77f #d3c09a #b59d78 #cdbb97 #a8967a", skin=ASHLAR, trim="#d8c9a8 #b8a27c", sash="#5b4030 #6f7f6a #7d95a0", accent="#4f6a5a #5c7a88 #5b4030", fh=2.9, gh=3.0, bay=3.2, ww=.9, wh=1.25, sill=.9, panes=(2, 2), surround=LINTEL, reveal=.32, shutters=.7, cornice=(0, 0), pitched=.95, pitch=.38, eaves=.25, chimney=.6, roof="#b57350 #a8623f #c08a60", roof_skin=TILE),
    F("cycladic", "#f6f4ee #f3f1ea #f7f6f1 #efeae0 #f6f4ee #f1e6d6", skin=STUCCO, trim="#f6f4ee #efeae0", sash="#2f5f94 #3a78a8 #4a86a0 #6b7f86 #7a5a3a", accent="#2f5f94 #3a78a8 #27527f #5a93ab", fh=2.8, gh=2.8, bay=2.9, ww=.85, wh=1.3, sill=.95, panes=(2, 1), arch=1, surround=NONE, reveal=.28, shutters=.3, cornice=(0, 0), roof="#efece4 #e4dfd3 #f3f1ea #dcd6c8"),
    F("aegean block", "#efece4 #e8e3d6 #dcd6c8 #f3f1ea #d9d2c0 #e6dcc8", skin=STUCCO, trim="#e6e2d8", sash="#8a8d8c #d8d6ce", fh=3.0, gh=3.6, bay=3.2, ww=1.9, wh=2.0, sill=.1, panes=(2, 1), surround=NONE, reveal=.12, cornice=(0, 0), balcony=RUNNING, balconies=.95, ac=.3, roof="#bdbab3 #cfcabf"),
    F("old tbilisi", "#b98a6a #a5694f #c9a582 #d8c3a0 #9c6450 #c4b49a #8fa39a #d2a878 #a8b0a8", skin=BRICK, trim="#d8c9a8 #8a6a4a #6f8a86", sash="#5b4030 #e2dac6 #4f6a66", accent="#6b4a30 #4f7a78 #7a5a3a #8a3a2c", fh=3.3, gh=3.2, bay=2.3, ww=1.05, wh=1.95, sill=.65, panes=(2, 3), arch=1, surround=HOOD, reveal=.22, band=.4, cornice=(.4, .5), pitched=.85, kind="hipped", pitch=.38, eaves=.45, balcony=TIMBER, balconies=.75, ac=.12, chimney=.3, roof="#8a4a38 #7a5a4a #8f9496 #6b7f78 #a05a42 #77797b", roof_skin=SEAM),
    F("stalinka", "#d8c3a0 #cdb48c #e0d2b4 #c9a98a #d6cdb8", skin=STUCCO, trim="#ece3cd", sash="#efeadd #6a5442", fh=3.4, gh=4.1, bay=2.9, ww=1.4, wh=1.85, sill=.75, panes=(2, 2), surround=HOOD, band=.5, base=.9, cornice=(.7, .8), brackets=True, pitched=.5, kind="hipped", pitch=.35, balcony=JULIET, balconies=.5, ac=.2, roof="#77797b #8a4a38"),
    F("arid earth", "#d8bf98 #cdb087 #e3d2b4 #c19f78 #e9ddc6 #c9a77c", skin=STUCCO, trim="#d8c4a0", sash="#6b4a30 #4f7a88 #e4dcc8", accent="#4f7a88 #6b4a30 #35604f", fh=3.0, gh=3.1, bay=3.6, ww=.75, wh=1.1, sill=1.1, panes=(2, 2), surround=NONE, reveal=.3, cornice=(0, 0), roof="#b89f7c #a58d6e #c4ad8b", roof_skin=STUCCO),
    F("levant stone", "#e3d6bc #d8c9a8 #e8dfca #cfbd98 #dccdae", skin=ASHLAR, trim="#e6dcc6", sash="#8a8d8c #4a4038", fh=3.1, gh=3.4, bay=3.3, ww=1.35, wh=1.45, sill=.85, panes=(2, 1), arch=1, surround=LINTEL, cornice=(.1, .3), balcony=SLAB, balconies=.6, ac=.25, roof="#cfc8ba #bdb6a6"),
    # --- Asia, the tropics, the south
    F("tokyo pencil", "#d9d6cf #c8c3b8 #e6e3dc #a89f94 #8a7a6c #cfd2d2 #b9a58c #70706e", skin=CONCRETE, trim="#c9c6bd", sash="#8d9194 #3e4244", fh=3.1, gh=3.6, bay=2.4, ww=1.7, wh=1.4, sill=.8, panes=(2, 1), surround=NONE, reveal=.1, cornice=(0, 0), ac=.25, roof="#6a6c6e #8a8c8c"),
    F("japan house", "#d9d3c4 #c9bfa9 #b7ac98 #e4dfd2 #8f8272 #a7a59c #6f665c", skin=STUCCO, trim="#6f665c", sash="#4a4643 #9a9c9c", fh=2.8, gh=2.8, bay=2.9, ww=1.7, wh=1.15, sill=.9, panes=(2, 1), surround=NONE, reveal=.06, cornice=(0, 0), pitched=1, pitch=.45, kind="hipped", eaves=.6, balcony=SLAB, balconies=.6, ac=.15, roof="#474a50 #55585c #3c3f44 #6a4a40", roof_skin=TILE),
    F("mansion block", "#d9d2c4 #c9b9a2 #e2ddd2 #b9a58c #cdc6b8 #a88f78", skin=CONCRETE, trim="#d8d4c8", sash="#8d9194 #55585a", fh=2.9, gh=3.4, bay=3.3, ww=2.1, wh=1.95, sill=.1, panes=(2, 1), surround=NONE, reveal=.1, cornice=(0, 0), balcony=RUNNING, balconies=.95, ac=.25, roof="#7a7f80 #6a6c6e"),
    F("shophouse", "#e8d6b0 #c6d2c0 #efe4cf #d59e7a #bfcad0 #e3b9a4 #d9d2a8 #a9c4c0", skin=STUCCO, trim="#f1ece0", sash="#4f7a68 #e9e4d6 #5b4030", accent="#35604f #7a3a2c #2f4f6a", fh=3.5, gh=3.7, bay=1.75, ww=.95, wh=2.1, sill=.3, panes=(2, 3), arch=2, surround=FRAME, reveal=.2, shutters=.8, band=.6, cornice=(.35, .5), pitched=.75, pitch=.5, eaves=.2, ac=.2, roof="#9a6a4d #8a5a45 #b57350", roof_skin=TILE),
    F("tropical concrete", "#e4d7ba #d3bd98 #cfd6cc #efe8d8 #d9a98a #bfcad0 #cdb79a #e0c36a #9fc0b4 #c9877a", skin=STUCCO, trim="#e6e0d0", sash="#8a8d8c #4a4038", fh=3.0, gh=3.3, bay=3.1, ww=1.35, wh=1.3, sill=.9, panes=(3, 1), surround=NONE, reveal=.12, cornice=(0.05, .25), pitched=.25, pitch=.3, balcony=SLAB, balconies=.6, ac=.25, roof="#8a8780 #a39c90 #8a5a45", ),
    # (the same frame and render where it hardly rains: a parapet round a flat roof one can sit on, small windows, sun-bleached walls)
    F("flat concrete", "#e6dccb #d8c9b0 #efe9dc #cbb89c #c4bcae #e9e4d8 #bfb5a4 #dfd2c0 #d3a98c #d9cfae", skin=STUCCO, trim="#e2dacb #d2c7b4", sash="#8a8d8c #55585a #4a4038", fh=2.9, gh=3.2, bay=3.3, ww=1.3, wh=1.25, sill=.95, panes=(2, 1), surround=NONE, reveal=.14, cornice=(.03, .5), balcony=SLAB, balconies=.4, ac=.25, roof="#b5aea2 #a39c90 #c2bbae"),
    F("painted concrete", "#efece4 #e6e1d5 #e2dac4 #ece9e2 #d6dad8 #dfd8ca #d1ccc0 #c3bfb5 #e8e2d2 #dedad0 #b5b0a5 #d9cdb4 #c6d6da #cfdcd2 #9fc3c9 #8fbfb2 #b9cb98 #e6cf8c #dfa877 #d08e82 #d9b4b4 #c9ab8b #86a9c2", skin=STUCCO, trim="#f1efe8 #e4e0d6 #c9c4b8 #8fa9b8", sash="#8d9194 #d8d6ce #55585a #6a4a36", accent="#6a4a36 #3b4a55 #8a5a3a #dcdad2",
      fh=3.0, gh=3.5, bay=2.7, ww=1.65, wh=1.5, sill=.8, panes=(3, 1), surround=NONE, reveal=.14, band=.45, cornice=(.12, .3), pitched=.12, pitch=.18, eaves=.2, balcony=SLAB, balconies=.85, ac=.35, shops=.55, roof="#4f7f9a #5d8a72 #9a4a3c #a4a8ab #8f9496", roof_skin=SEAM),
    F("tiled front", "#e6e2d8 #dcd5c6 #cfc1ab #c6d1d4 #b6c6be #d2b39d #a9bac6 #b89c84 #a8a49b", skin=STUCCO, trim="#f1efe8 #d8d4c8 #a9b4ba", sash="#8d9194 #3e4244 #c9c7c0", accent="#6a4a36 #3b4a55 #55585a",
      fh=3.05, gh=3.7, bay=2.3, ww=1.85, wh=2.1, sill=.12, panes=(2, 1), surround=NONE, reveal=.12, band=.6, cornice=(.1, .35), balcony=RUNNING, balconies=.95, ac=.3, shops=.65, roof="#a8a59e #b9b6ae #8d8a84"),
    F("tin roof house", "#f1efe8 #e9e2cc #cfe0e6 #8fc3cf #a9cfae #efd584 #e6b9bf #d9d5ca #c9a988", skin=STUCCO, trim="#f1efe8 #d8d4c8", sash="#6a4a36 #4f7a88 #d8d6ce #8d9194", accent="#4f7a88 #6a4a36 #4a7a58",
      fh=2.8, gh=2.9, bay=2.9, ww=1.2, wh=1.25, sill=.9, panes=(2, 2), surround=FRAME, reveal=.12, shutters=.25, cornice=(0, 0), pitched=1, pitch=.32, kind="hipped", eaves=.45, ac=.15, roof="#5b8198 #5d8a72 #94493c #a4a8ab #8f8a83 #7a5a48", roof_skin=SEAM),
    F("australian weatherboard", "#e9e6dd #d7dcd8 #c9d2d0 #e5dcc9 #b8c2ae #f0ece3 #a9b6bd", skin=CLAPBOARD, sash="#f2f0ea", fh=3.0, gh=3.1, bay=3.0, ww=1.0, wh=1.6, sill=.75, surround=FRAME, reveal=.07, cornice=(0, 0), pitched=1, pitch=.45, kind="hipped", eaves=.5, chimney=.6, roof="#8f9496 #6b7f78 #7a3f34 #a7a9a8", roof_skin=SEAM),
    F("terrace lace", "#d8cbb2 #b9c0b6 #c9a988 #94685a #e6dcc4 #9aa8ac #cfc8ba", skin=STUCCO, trim="#efeadd", sash="#efeae0", accent="#1f2f28 #22303f #3a1c18", fh=3.4, gh=3.5, bay=2.3, ww=1.05, wh=2.05, sill=.3, arch=1, surround=FRAME, reveal=.15, cornice=(.35, .8), balcony=RUNNING, balconies=.85, chimney=.8, roof="#8f9496 #6b7f78", roof_skin=SEAM),
    # --- everywhere
    F("curtain wall", "#5f7480 #6d7f86 #54656f #7f8c8f #4a5a63 #3f5560 #788a90", skin=CONCRETE, proud=.12, pier=.035, every=(1, 1, 2), trim="#3d4245 #8f9498 #2a2d30", sash="#2f3336 #a4a8ab", wall=CURTAIN, fh=3.9, gh=5.2, bay=1.5, ww=1.44, wh=2.85, sill=.95, panes=(1, 1), surround=NONE, reveal=.03, cornice=(0, 0), roof="#8d8a84 #a8a59e"),
    F("office ribbon", "#a8a195 #b8b1a3 #8f8a83 #8d5c48 #a39c90 #a58f74 #7d6a5c", skin=CONCRETE, trim="#8f8a83 #b9b3a7", sash="#34383b #5a5f62", fh=3.7, gh=4.6, bay=2.9, ww=2.55, wh=1.75, sill=.95, panes=(2, 1), surround=NONE, reveal=.22, cornice=(0, 0), rhythm=(RIBBON,), stain=.4, roof="#8d8a84 #77746e"),
    F("office grid", "#b3aca0 #a8957a #7e6a5c #bdb6a8 #9a9288 #a0785e", skin=ASHLAR, trim="#a39c90", sash="#2c3033 #4a4f52", fh=3.8, gh=5.0, bay=3.0, ww=1.75, wh=2.25, sill=.8, panes=(2, 1), surround=NONE, reveal=.14, cornice=(0.05, .5), proud=.38, slab=.5, pier=.42, every=(1, 1, 2), stain=.4, infill="#5f5a54 #7a746a #4a4d4e", roof="#8d8a84 #77746e"),
    F("apartment tower", "#b8b0a0 #a37c5c #c0b9ab #94644c #b3a68f #9a9288 #8a7060", skin=BRICK, trim="#c9c4ba", sash="#8d9194 #34383b", fh=2.95, gh=4.4, bay=3.2, ww=2.0, wh=1.6, sill=.8, panes=(2, 1), surround=NONE, reveal=.12, cornice=(0, 0), balcony=SLAB, balconies=.55, rhythm=(EVEN, TURNS, CORNERS), stain=.3, ac=.1, roof="#8d8a84 #a8a59e"),
    F("modern infill", "#e6e3dc #5a5c5e #b7a58c #8a6a4e #d8d4c8 #3f4346 #c9b9a6", skin=STUCCO, trim="#3f4346", sash="#23272a", fh=3.05, gh=3.4, bay=2.9, ww=2.1, wh=2.2, sill=.2, panes=(2, 1), surround=NONE, reveal=.14, cornice=(0, 0), balcony=SLAB, balconies=.6, garage=.3, roof="#8d8a84 #bdbab3"),
    # --- tall ones, over nine storeys or so. Brick and concrete are darker than they are remembered: a sunlit white one reflects half its light
    F("white brick tower", "#bdb5a5 #c6bfb0 #b0a898 #a9a49a #c9c1ae", skin=BRICK, trim="#98928a #aaa396", sash="#8d9194 #3e4244 #6b6f70", fh=2.75, gh=3.9, bay=3.5, ww=2.2, wh=1.45, sill=.8, panes=(3, 1), surround=NONE, reveal=.1, cornice=(0, 0),
      rhythm=(TURNS, CORNERS, TURNS + SLEEVE, EVEN + SLEEVE), loggia=(3, 4, 5), loggias=.55, rail=(OUTSIDE,), ac=.3, tank=.35, stain=.35, roof="#6a6864 #8d8a84"),
    F("red brick tower", "#7d4a3a #8a5341 #73443a #8f5f4a #6d4438", skin=BRICK, trim="#a59d8f #8f887c", sash="#8d9194 #c9c7c0 #3e4244", fh=2.7, gh=3.4, bay=2.9, ww=1.45, wh=1.4, sill=.85, panes=(2, 2), surround=NONE, reveal=.1, cornice=(0, 0),
      rhythm=(PAIRS, PAIRS + SLEEVE, TURNS, CORNERS), ac=.45, tank=.3, stain=.25, roof="#6a6864 #8d8a84 #55534f"),
    F("slab edge tower", "#9a7d62 #87694f #a8937a #6f5446 #8b8276 #a5714f", skin=BRICK, trim="#a49d90 #b3aca0 #948e84", sash="#3e4244 #8d9194", fh=2.8, gh=3.9, bay=3.3, ww=2.1, wh=1.5, sill=.7, panes=(3, 1), surround=NONE, reveal=.08, cornice=(0, 0),
      rhythm=(EVEN, TURNS, CORNERS), proud=.10, slab=.24, loggia=(2, 3, 4), loggias=.7, rail=(OUTSIDE,), ac=.25, tank=.2, stain=.5, roof="#6a6864 #8d8a84"),
    F("concrete grid tower", "#a19a8d #aea699 #938c80 #a89a86", skin=CONCRETE, trim="#a19a8d #aea699 #938c80", sash="#34383b #55585a", infill="#8d867a #7a746a #6f6a62", fh=2.9, gh=4.6, bay=2.9, ww=2.45, wh=2.0, sill=.62, panes=(2, 1), surround=NONE, reveal=.08, cornice=(0, 0),
      proud=.6, slab=.36, pier=.24, every=(1, 1, 2), stain=.8, tank=.1, roof="#8d8a84 #77746e"),
    F("deco tower", "#a68a6b #97795c #7f5e49 #b39d80 #8d7c6b #a99c88", skin=BRICK, trim="#b8ab95 #a59880", sash="#3a3f3c #51463c #23282b", infill="#5c483b #6a5a4a #7d705e", fh=3.35, gh=5.0, bay=2.15, ww=1.2, wh=1.85, sill=.75, panes=(1, 2), surround=NONE, reveal=.16, base=.7,
      cornice=(.14, .9), rhythm=(EVEN, PAIRS), proud=.24, pier=.36, every=(2, 2, 3, 1), steps=.85, ac=.12, tank=.8, stain=.3, roof="#6a6864 #55534f"),
    F("prewar tower", "#a58467 #8f6750 #b09a7c #7d5443 #a0907a #b8a68c", skin=BRICK, trim="#c2b69f #b0a48c", sash="#3a3f3c #51463c #cfcabc", fh=3.05, gh=4.6, bay=2.6, ww=1.5, wh=1.85, sill=.7, panes=(2, 2), surround=LINTEL, band=0, base=.9, cornice=(.5, .9), brackets=True,
      rhythm=(PAIRS, TURNS, EVEN), steps=.6, ac=.22, tank=.85, stain=.25, roof="#6a6864 #8d8a84 #55534f"),
    F("glass flats", "#a3a29b #b5b1a6 #8f9290 #c2beb3 #777b7b", skin=CONCRETE, trim="#b5b2aa #a3a097 #8f8f8b", sash="#23272a #3e4244 #8d9194", infill="#5b6467 #77807f #8f8a80", fh=3.0, gh=5.0, bay=2.9, ww=2.75, wh=2.45, sill=.08, panes=(3, 1), surround=NONE, reveal=.05, cornice=(0, 0),
      rhythm=(RIBBON,), proud=.28, slab=.27, loggia=(2, 3, 4), loggias=.8, rail=(OUTSIDE, PANE), stain=.1, roof="#a8a59e #8d8a84"),
    # homes behind glass from floor to floor, sea green or blue, with the bare edge of every slab showing: Vancouver's own, and since then Toronto's and Seattle's
    F("window wall tower", "#6f9490 #7b9ba3 #5f8580 #86a3a8 #6d8b97", skin=CONCRETE, trim="#c9ccc6 #bfc3bf #d3d5cf", sash="#8d9194 #cfcdc6", wall=CURTAIN, fh=2.85, gh=5.2, bay=1.45, ww=1.4, wh=2.45, sill=.1, panes=(1, 1), surround=NONE, reveal=.03, cornice=(0, 0),
      proud=.3, slab=.32, pier=.05, every=(2, 3, 4), loggia=(4, 5, 6), loggias=.9, rail=(PANE,), blinds=.16, roof="#a8a59e #8d8a84"),
    F("frame and brick tower", "#8d6650 #7d5444 #9b8064 #6f5a4c", skin=BRICK, trim="#9d968a #aca598 #8b857b", sash="#cfcdc6 #8d9194", fh=2.65, gh=3.2, bay=2.8, ww=1.8, wh=1.35, sill=.8, panes=(3, 1), surround=NONE, reveal=.08, cornice=(0, 0),
      rhythm=(EVEN, PAIRS), proud=.12, slab=.28, pier=.16, every=(3, 2, 4), loggia=(3, 4), loggias=.6, rail=(SOLID, BARS), stain=.65, roof="#6a6864 #8d8a84"),
    F("rendered tower", "#cbbfa8 #b9b2a4 #c4ab86 #bfb7a0 #a9b0ac #c49a7a #d0c7b4", skin=STUCCO, trim="#b0a898 #c9c1b0", sash="#cfcdc6 #55585a", fh=2.8, gh=3.4, bay=3.1, ww=1.6, wh=1.4, sill=.85, panes=(2, 1), surround=NONE, reveal=.14, cornice=(0, 0),
      rhythm=(EVEN, TURNS), loggia=(2, 3), loggias=.85, rail=(SOLID, BARS, OUTSIDE), ac=.1, stain=.4, roof="#6a6864 #8d8a84"),
    F("sunny tower", "#cdbf9f #d2c6ae #c2a57d #bf9a78 #d6cdb9 #b9a68a", skin=STUCCO, trim="#cfc7b6 #b8ab95", sash="#8d9194 #cfcdc6 #55483c", fh=2.95, gh=3.8, bay=3.2, ww=1.8, wh=2.1, sill=.1, panes=(2, 1), surround=NONE, reveal=.14, cornice=(0, 0),
      proud=.10, slab=.2, loggia=(1, 2, 2, 3), loggias=.97, rail=(SOLID, BARS, OUTSIDE, PANE), ac=.4, stain=.45, roof="#a08d76 #a86a4c #8d8a84"),
    F("white tower", "#ebe8df #e4dfd3 #f0eee8 #dcd5c5 #e6e2d9 #d3ccbd", skin=STUCCO, trim="#e8e4da #cfcabf", sash="#8d9194 #cfcdc6 #55483c", fh=2.95, gh=3.8, bay=3.2, ww=1.8, wh=2.1, sill=.1, panes=(2, 1), surround=NONE, reveal=.14, cornice=(0, 0),
      proud=.10, slab=.2, loggia=(1, 2, 2, 3), loggias=.97, rail=(SOLID, BARS, OUTSIDE, PANE), ac=.4, stain=.45, roof="#cfcabf #bdb8ad"),
    F("mansion tower", "#b3a593 #9a8b7a #c2b8a8 #8a7463 #aaa59b #7c6d60", skin=BRICK, trim="#c2bdb1 #aaa59b", sash="#8d9194 #55585a", fh=2.95, gh=3.8, bay=3.4, ww=2.4, wh=2.0, sill=.08, panes=(2, 1), surround=NONE, reveal=.1, cornice=(0, 0),
      proud=.06, pier=.13, slab=.16, loggia=(1, 1, 1, 2), loggias=.97, rail=(SOLID, PANE, BARS), ac=.2, stain=.2, roof="#6f8f7c #7a7f80 #8d8a84"),
    F("point block", "#c2ab97 #b4b9ab #c4b1a6 #c9c2b2 #ad9f8e #a9b4ba #c7a78f", skin=BRICK, trim="#b7b0a3 #c9c2b2", sash="#8d9194 #55585a #6f8a86", fh=2.8, gh=4.2, bay=2.3, ww=1.45, wh=1.45, sill=.8, panes=(2, 1), surround=NONE, reveal=.1, cornice=(0, 0),
      rhythm=(EVEN, TURNS, PAIRS), proud=.08, slab=.12, loggia=(3, 4, 5), loggias=.8, rail=(SOLID, BARS, PANE), ac=.75, stain=.6, roof="#6f8f7c #8d8a84 #77746e"),
    F("painted tower", "#c9bd9f #b7c0b0 #c79c7a #aeb9c0 #cfc8b8 #b98d6f #a8b09a #c8b07a", skin=STUCCO, trim="#c4beb0 #a8a296", sash="#8d9194 #55483c", fh=2.85, gh=3.6, bay=3.0, ww=1.5, wh=1.3, sill=.9, panes=(3, 1), surround=NONE, reveal=.12, cornice=(0, 0),
      rhythm=(EVEN, TURNS), proud=.08, slab=.2, loggia=(2, 3, 4), loggias=.85, rail=(SOLID, BARS, OUTSIDE), ac=.5, stain=.8, roof="#8a8780 #77746e #a08d76"),
    F("andean brick tower", "#a5653f #96583a #b0734d #8b5238", skin=BRICK, trim="#a59d8f #96583a", sash="#55585a #3a3f3c", fh=2.7, gh=3.4, bay=3.0, ww=2.2, wh=1.6, sill=.6, panes=(3, 1), surround=NONE, reveal=.12, cornice=(0, 0),
      rhythm=(EVEN, CORNERS, TURNS), proud=.06, slab=.16, loggia=(3, 4), loggias=.6, rail=(SOLID, OUTSIDE), stain=.3, roof="#8a8780 #a0603f"),
    F("desert tower", "#c4b08f #b8a27f #cdbda0 #bda98b #d0c4ac", skin=CONCRETE, trim="#c4b08f #cdbda0 #b8a27f", sash="#4a5558 #6b5a44", infill="#a8926f #8f7f66", fh=3.1, gh=4.6, bay=2.8, ww=1.5, wh=1.75, sill=.7, panes=(2, 1), surround=NONE, reveal=.2, cornice=(0, 0),
      rhythm=(EVEN, PAIRS), proud=.3, slab=.3, pier=.34, every=(1, 2), loggia=(3, 4), loggias=.4, rail=(SOLID, PANE), ac=.2, stain=.15, roof="#b8a98f #a08d76"),
    F("glass tower", "#5d7480 #5b6e74 #4a5a63 #6f7f80 #3f4c54 #4f6f78 #6a7a88 #5a5148", skin=CONCRETE, trim="#8f9498 #2a2d30 #a4a8ab #4a4f52", sash="#2f3336 #a4a8ab", wall=CURTAIN, fh=3.95, gh=6.0, bay=1.5, ww=1.46, wh=2.9, sill=.9, panes=(1, 1), surround=NONE, reveal=.03, cornice=(0, 0),
      proud=.16, pier=.045, every=(1, 1, 2, 3), slab=0, roof="#8d8a84 #a8a59e"),
    F("banded glass tower", "#5d7480 #4a5a63 #6f7f80 #3f4c54", skin=CONCRETE, trim="#b0aca2 #a4a8ab #9a9288 #c0bbb0", sash="#2f3336", wall=CURTAIN, fh=3.9, gh=5.6, bay=1.5, ww=1.46, wh=2.7, sill=1.0, panes=(1, 1), surround=NONE, reveal=.03, cornice=(0, 0), proud=.22, slab=.85, roof="#8d8a84 #a8a59e"),
    F("stone pier tower", "#b3a68f #a5977f #c0b49e #9a8f80 #8d7a68 #b7aea0", skin=ASHLAR, trim="#a5977f #b3a68f", sash="#2c3033 #3f382f", infill="#3b3f41 #4a453e #57504a", fh=3.8, gh=6.2, bay=1.7, ww=1.3, wh=2.35, sill=.75, panes=(1, 1), surround=NONE, reveal=.08, cornice=(.05, .6),
      proud=.42, pier=.24, every=(1, 1, 2), stain=.2, steps=.3, roof="#8d8a84 #77746e"),
    F("shed", "#a7a9a8 #b9b4a8 #8f9698 #c2bfb7 #8a9aa0 #a09a8c", skin=SEAM, trim="#8f9698", sash="#8d9194", wall=SHEDS, fh=6.0, gh=4.0, bay=6.0, ww=3.2, wh=1.1, sill=3.0, panes=(4, 1), surround=NONE, reveal=.05, cornice=(0, 0), pitched=.35, pitch=.18, eaves=.1, roof="#a4a8ab #8f9496 #77797b", roof_skin=SEAM),
    F("civic", "#cfc5b1 #c4b69c #d8d0c0 #b7ac98 #ddd6c6", skin=ASHLAR, trim="#ddd5c2 #cfc5b1", sash="#3a3f3c #5b4a3a", accent="#3b2a20 #1c2a26", wall=CLASSICAL, fh=4.8, gh=5.0, bay=3.6, ww=1.5, wh=2.9, sill=.9, panes=(3, 4), arch=0, surround=HOOD, reveal=.4, band=.6, base=1.0, cornice=(.8, 1.1), brackets=True, roof="#8a8f90 #7fa592 #77797b", roof_skin=SEAM),
    F("church", "#cbbfa6 #b9ab90 #d8cdb6 #a89a80 #c2b69f", skin=ASHLAR, trim="#d8cdb6 #b9ab90", sash="#3c3f42 #4a4038", accent="#3b2418 #4a2a1c", wall=CHURCH, fh=9.0, gh=0, bay=4.2, ww=1.35, wh=4.6, sill=2.2, panes=(2, 6), arch=2, surround=FRAME, reveal=.45, cornice=(.3, .45), pitched=1, pitch=1.0, eaves=.25, roof="#4b4e54 #5c4a42 #55585c", roof_skin=SLATE),
)}

MAIN_STREET = (("rowhouse brick", 3), ("brick loft", 2), ("postwar brick", 1.2))
# a country's ordinary streets: low (a house or two or three floors), middle (a walk-up street) and the flats of the last seventy years
MIX = {
    "us_west": (("us house", 4), ("ranch stucco", 3), ("modern infill", .6)), "us_west+": (("sf edwardian", 2), ("sf stucco", 3), ("postwar brick", 1), ("modern infill", 1)),
    "sf": (("sf victorian", 5), ("sf edwardian", 4), ("sf stucco", 2.5), ("modern infill", .5)), "sf+": (("sf edwardian", 5), ("sf stucco", 3), ("sf victorian", 1.5), ("prewar apartments", 1)),
    "us_east": (("us house", 5), ("rowhouse brick", 1), ("modern infill", .4)), "us_east+": (("rowhouse brick", 3), ("tenement", 2), ("postwar brick", 2), ("prewar apartments", 1)),
    "nyc": (("brownstone", 4), ("rowhouse brick", 4), ("tenement", 1.5), ("modern infill", .4)), "nyc+": (("tenement", 6), ("cast iron loft", 1.6), ("brick loft", 1.5), ("prewar apartments", 1.5), ("modern infill", .5), ("postwar brick", .6)),
    "mountain": (("log cabin", 3), ("us house", 2)), "mountain+": (("us house", 1), ("log cabin", 1)),
    "britain": (("british semi", 4), ("london stock", 2)), "britain+": (("london stock", 6), ("modern infill", 1), ("postwar brick", 1)),
    "low": (("canal house", 3), ("british semi", 2)), "low+": (("canal house", 5), ("modern infill", 1), ("gruenderzeit", 1)),
    "north": (("nordic timber", 6), ("modern infill", .5)), "north+": (("nordic town", 5), ("modern infill", 1), ("panel slab", 1)),
    "france": (("stone village", 3), ("old french town", 2), ("german house", 1), ("italian stucco", 1)), "france+": (("haussmann", 7), ("old french town", 4), ("modern infill", .6), ("gruenderzeit", .5)),
    "germany": (("german house", 6), ("modern infill", .6)), "germany+": (("gruenderzeit", 6), ("panel slab", 1), ("modern infill", 1)),
    "alps": (("alpine", 5), ("alpine timber", 3)), "alps+": (("alpine", 6), ("gruenderzeit", 1)),
    "east_europe": (("german house", 5), ("modern infill", .4)), "east_europe+": (("gruenderzeit", 4), ("stalinka", 2), ("panel slab", 2)),
    "italy": (("italian stucco", 5), ("stone village", 3)), "italy+": (("italian stucco", 8), ("modern infill", .5), ("apartment tower", .4)),
    "iberia": (("spanish town", 5), ("stone village", 3)), "iberia+": (("spanish town", 7), ("apartment tower", 1), ("modern infill", .7)),
    "balkans": (("stone village", 3), ("german house", 2), ("italian stucco", 2)), "balkans+": (("aegean block", 4), ("italian stucco", 2), ("panel slab", 1)),
    "greece": (("stone village", 2), ("aegean block", 3)), "greece+": (("aegean block", 8), ("modern infill", .5)),
    "cyclades": (("cycladic", 1),), "cyclades+": (("cycladic", 1),),
    "caucasus": (("old tbilisi", 6), ("stone village", 1)), "caucasus+": (("old tbilisi", 4), ("stalinka", 2), ("panel slab", 1.5), ("modern infill", .7)),
    "arid": (("arid earth", 4), ("flat concrete", 2)), "arid+": (("arid earth", 1), ("flat concrete", 4), ("levant stone", 2), ("aegean block", 1)),
    "levant": (("levant stone", 5), ("aegean block", 1)), "levant+": (("levant stone", 5), ("aegean block", 2)),
    "japan": (("japan house", 7), ("tokyo pencil", 1)), "japan+": (("tokyo pencil", 4), ("mansion block", 4)),
    "china": (("tropical concrete", 3), ("chinese tiled house", 3)), "china+": (("chinese walk-up", 6), ("panel slab", 1), ("korean shop block", 1)),
    "se_asia": (("shophouse", 3), ("tropical concrete", 3)), "se_asia+": (("shophouse", 3), ("tropical concrete", 3), ("painted concrete", 2), ("tiled front", 1)),
    "s_asia": (("painted concrete", 6), ("tiled front", 1), ("unfinished brick", 1.2), ("tin roof house", .5)), "s_asia+": (("painted concrete", 6), ("tiled front", 2), ("unfinished brick", .8), ("modern infill", .2)),
    "tropics": (("tropical concrete", 4), ("tin roof house", 3), ("painted concrete", 1)), "tropics+": (("tropical concrete", 4), ("painted concrete", 2), ("tiled front", 1), ("modern infill", .4)),
    "caribbean": (("australian weatherboard", 2), ("tin roof house", 4), ("tropical concrete", 1)), "caribbean+": (("tropical concrete", 3), ("painted concrete", 2), ("spanish town", 1)),
    "south_africa": (("ranch stucco", 5), ("australian weatherboard", .5), ("flat concrete", 1)), "south_africa+": (("flat concrete", 2), ("postwar brick", 2), ("modern infill", 1), ("terrace lace", .5)),
    "latin": (("tropical concrete", 4), ("spanish town", 4)), "latin+": (("tropical concrete", 3), ("spanish town", 2), ("painted concrete", 1.5), ("modern infill", .7)),
    "australia": (("australian weatherboard", 4), ("ranch stucco", 2), ("terrace lace", 1)), "australia+": (("terrace lace", 3), ("postwar brick", 1), ("modern infill", 1)),
}
# tall ones: (homes, offices), and what may stand over seventy-five metres
_WEST, _EURO = (("glass flats", 2), ("slab edge tower", 1.5), ("white brick tower", 1), ("concrete grid tower", 1)), (("rendered tower", 3), ("slab edge tower", 1.5), ("frame and brick tower", 1), ("concrete grid tower", 1), ("glass flats", 1))
_WORK = (("office ribbon", 2.5), ("office grid", 2.5), ("stone pier tower", 1.5), ("glass tower", 1.5), ("banded glass tower", 1), ("concrete grid tower", 1))
TALL = {
    "nyc": (("white brick tower", 2.5), ("red brick tower", 2.5), ("prewar tower", 3), ("slab edge tower", 2), ("deco tower", 1), ("concrete grid tower", 1), ("glass flats", 1)),
    "sf": (*_WEST, ("prewar tower", 1.5)), "us_west": _WEST, "us_east": (*_WEST, ("red brick tower", 2), ("prewar tower", 1)), "mountain": _WEST,
    "britain": (("frame and brick tower", 4), ("concrete grid tower", 2), ("rendered tower", 1.5), ("glass flats", 1.5)), "low": (("frame and brick tower", 2), ("slab edge tower", 2), ("rendered tower", 1), ("concrete grid tower", 1), ("glass flats", 1)),
    "north": (("rendered tower", 3), ("panel slab", 1), ("slab edge tower", 1), ("glass flats", 1.5)), "france": (("panel slab", 1), ("rendered tower", 2), ("concrete grid tower", 2), ("sunny tower", 1)),
    "germany": _EURO, "alps": _EURO, "east_europe": (("panel slab", 5), ("frame and brick tower", 1), ("rendered tower", 1.5), ("glass flats", 1)), "caucasus": (("panel slab", 4), ("rendered tower", 2), ("painted tower", 1), ("glass flats", 1.5)),
    "italy": (("sunny tower", 5), ("slab edge tower", 1)), "iberia": (("sunny tower", 4), ("slab edge tower", 2)), "balkans": (("sunny tower", 3), ("panel slab", 2)), "greece": (("sunny tower", 1),), "cyclades": (("sunny tower", 1),),
    "arid": (("desert tower", 4), ("sunny tower", 1.5), ("painted tower", 1)), "levant": (("sunny tower", 2), ("white tower", 2.5), ("desert tower", .8), ("glass flats", .7)), "japan": (("mansion tower", 5), ("point block", 1)), "china": (("point block", 5), ("mansion tower", 1.5), ("rendered tower", 1.5), ("glass flats", 1)),
    "se_asia": (("painted tower", 3), ("point block", 2), ("glass flats", 1.5)), "tropics": (("painted tower", 4), ("glass flats", 1)),
    "s_asia": (("painted tower", 5), ("painted concrete", 2), ("glass flats", .7)), "caribbean": (("painted tower", 3), ("sunny tower", 1), ("glass flats", 1)), "south_africa": (("slab edge tower", 2), ("frame and brick tower", 1.5), ("rendered tower", 1.5), ("glass flats", 1)),
    "latin": (("painted tower", 3), ("andean brick tower", 1), ("sunny tower", 2), ("rendered tower", 1), ("glass flats", 1.5)), "australia": (("slab edge tower", 2), ("glass flats", 2.5), ("rendered tower", 1.5)),
}
HIGH = (("glass tower", 3), ("banded glass tower", 1.5), ("stone pier tower", 1.5), ("office grid", 1.5), ("concrete grid tower", .5))
REGION = {
    **dict.fromkeys("GB IE IM JE GG FK SH".split(), "britain"), **dict.fromkeys("NL BE LU".split(), "low"), **dict.fromkeys("SE NO FI DK IS FO GL EE AX SJ PM".split(), "north"),
    **dict.fromkeys("FR MC".split(), "france"), **dict.fromkeys("DE".split(), "germany"), **dict.fromkeys("AT CH LI SI".split(), "germany"),
    **dict.fromkeys("PL CZ SK HU LV LT UA BY RO RU MD KZ KG".split(), "east_europe"), **dict.fromkeys("IT SM VA MT".split(), "italy"), **dict.fromkeys("ES PT AD GI".split(), "iberia"),
    **dict.fromkeys("HR BA RS ME MK AL BG XK".split(), "balkans"), **dict.fromkeys("GR CY TR".split(), "greece"), **dict.fromkeys("GE AM AZ".split(), "caucasus"),
    **dict.fromkeys("IL PS JO LB SY".split(), "levant"),
    **dict.fromkeys("MA DZ TN LY EG SA AE QA OM YE IQ IR KW BH ML NE TD SD MR AF PK TM UZ TJ DJ SO ER EH".split(), "arid"),
    **dict.fromkeys("JP".split(), "japan"), **dict.fromkeys("CN KR TW HK MO KP MN".split(), "china"), **dict.fromkeys("SG MY TH VN KH LA ID PH MM BN TL".split(), "se_asia"),
    **dict.fromkeys("IN BD LK MV NP BT IO".split(), "s_asia"), **dict.fromkeys("ZA LS SZ NA BW ZW".split(), "south_africa"),
    **dict.fromkeys("BM BS TC KY JM HT AG AI BB BL BQ CW AW DM GD GP KN LC MF MQ MS SX TT VC VG VI BZ GY SR GF".split(), "caribbean"),
    **dict.fromkeys("MX GT HN SV NI CR PA CU DO PR CO EC PE BO VE AR UY CL PY BR".split(), "latin"), **dict.fromkeys("AU NZ NF CX CC".split(), "australia"),
}
WEST = {"CA", "OR", "WA", "NV", "AZ", "UT", "NM", "HI", "TX"}
MOUNTAIN = {"WY", "MT", "ID", "CO", "AK", "UT"}


def region(place: dict, lat: float, lon: float, elevation: float) -> str:
    """Which mix of families this place's streets are drawn from."""
    cc, rc = place.get("cc"), (place.get("rc") or "").split("-")[-1]
    if cc == "US":
        if 37.2 < lat < 38.1 and -122.7 < lon < -121.8:
            return "sf"
        if 40.4 < lat < 41.0 and -74.3 < lon < -73.6 or rc in ("MA", "PA", "NJ", "MD", "DC") and 39 < lat < 42.5 and lon > -77.2:
            return "nyc"
        if rc in MOUNTAIN and elevation > 900 or elevation > 1500:
            return "mountain"
        return "us_west" if rc in WEST else "us_east"
    if cc == "CA":
        return "mountain" if elevation > 900 else "us_west" if lon < -110 else "us_east"
    alps = 43.6 < lat < 48.0 and 5.5 < lon < 16.2
    if cc in ("AT", "CH", "LI") and elevation > 380 or alps and cc in ("DE", "IT", "FR", "SI") and elevation > 700:
        return "alps"
    if cc == "GR" and rc == "L" and lat < 38 and lon < 26.6:
        return "cyclades"
    if cc in REGION:
        return REGION[cc]
    return "tropics" if abs(lat) < 30 else "east_europe" if lat > 0 else "australia"


HOLY = {"church", "cathedral", "chapel", "basilica", "monastery", "wayside_shrine", "religious", "kingdom_hall"}
LATELY = {"concrete", "cement_block", "glass", "metal"}  # walls of the last hundred years
CIVIC = {"castle", "government", "civic", "monument", "library", "museum", "palace", "townhall", "courthouse", "theatre", "opera", "university", "train_station", "public", "parliament"}
SHED = {"warehouse", "hangar", "garage", "garages", "shed", "barn", "greenhouse", "roof", "carport", "industrial", "manufacture", "hut", "storage_tank", "stable", "farm_auxiliary", "cowshed", "sty", "supermarket"}
FLATS = {"apartments", "dormitory", "residential", "hotel"}


def pick(mix, r: float) -> str:
    total = sum(w for _, w in mix)
    r *= total
    for name, w in mix:
        r -= w
        if r <= 0:
            return name
    return mix[-1][0]


# when what was built lately began: a world as an old photo shows it has none of these
SINCE = {"modern infill": 2000, "glass flats": 2000, "window wall tower": 1992, "frame and brick tower": 1996, "rendered tower": 1990, "glass tower": 1984, "banded glass tower": 1980, "curtain wall": 1958, "office ribbon": 1958, "office grid": 1955,
         "concrete grid tower": 1955, "slab edge tower": 1955, "sunny tower": 1955, "white tower": 1955, "desert tower": 1965, "painted tower": 1960, "point block": 1960, "mansion tower": 1975, "aegean block": 1950, "stalinka": 1933, "fifties plaster": 1948, "stone pier tower": 1925, "white brick tower": 1950, "red brick tower": 1938, "postwar brick": 1946, "panel slab": 1958, "apartment tower": 1950, "mansion block": 1962, "tokyo pencil": 1970}


MASONRY = ("stone", "limestone", "sandstone", "granite", "marble", "terracotta")
NEW_WORLD = ("nyc", "sf", "us_east", "us_west", "mountain", "canada")


def standing(mix, year: int | None):
    """Of a list to pick from, what there was by then."""
    return [q for q in mix if SINCE.get(q[0], 0) <= (year or 9999)] or list(mix)


STEEPLE = 60.0  # metres: whatever stands higher in an old center and is no church was put there lately
SUBURBAN = {"german house", "british semi", "dutch row house", "pavillon", "funkis villa", "forest cottage", "village villa", "steppe house"}  # houses with a garden round them, which came to the edge of town
OLD_WORLD = {"britain", "low", "north", "france", "germany", "alps", "italy", "iberia", "balkans", "east_europe"}
SLOPED = {"gabled", "hipped", "half-hipped", "half_hipped", "mansard", "gambrel", "side_hipped", "side_half_hipped", "saltbox"}


TOWN_PALACE = re.compile(r"palazz(o|etto)\b(?!.*\b(ducale|pubblico|vecchio|signori|comunale|civiltà|sport|congressi|esposizioni|mare|laterano|apostolico)\b)", re.I)  # a great family's house on a street


def choose(p: dict, height: float, area: float, where: str, rng, block: float, lone: bool = False, town: bool = True, year: int | None = None, home=None, lean=lambda mix, kind: mix, fall: float = 0, old: bool = False) -> Family:
    """What a building looks like, by what is known of it; `year` where the world is to be as it was, `home` the region with
    houses of its own that it lies in, `lean` moves a mix toward what was counted there (both vernacular.py); `old` where it stands in a town's
    old center (quarters.py)."""
    f = _choose(p, height, area, where, rng, block, lone, town, home, lean, fall)
    new = lambda n: SINCE.get(n, 0) > 1914 or n in SUBURBAN
    if old and new(f.name) and p.get("facade_material") not in ("glass", "concrete", "metal") and height < STEEPLE:
        # nothing says that it is new, and round it hardly anything is: what a street there was made of before the First World War
        if where == "italy" and p.get("num_floors") and height > max(13, 4.9 * p["num_floors"]) and area > 400 and (home is None or home.name != "Venice"):
            return FAMILIES["palazzo"]  # floors so tall are a palace's, or those of the great houses put up round the squares after 1860
        if height > 27 and height > 1.9 * math.sqrt(area) and area < 260 and not p.get("num_floors"):  # the tower of a town hall or of a family that is long gone
            return FAMILIES["castle tower"]
        for mix in (*((home.high, home.low) if home else ()), MIX[where + "+"], MIX[where]):
            if mix := [q for q in mix if not new(q[0])]:
                f = FAMILIES[pick(mix, float((rng.random() * .55 + block * .45) % 1))]
                break
    if year and SINCE.get(f.name, 0) > year:
        f = FAMILIES[pick(standing(TALL[where] if height > 27 else MIX[where + "+" if height > 10 else where], year), float(rng.random()))]
    if f.name in ("half timbered", "alsatian house") and (area > 420 or height > 17) and p.get("facade_material") != "timber_framing" and not (p.get("class") in SHED or p.get("roof_shape") in SLOPED):
        # carpenters built a town house, not a block: five floors of beams under a flat roof stood in Strasbourg
        rest = [q for q in home.high if q[0] != f.name] if home else []
        f = FAMILIES[pick(rest or MIX[where + "+"], float(rng.random()))]
    return f


CLAY = {"france", "germany", "low", "alps", "britain", "east_europe", "north"}  # where steep roofs of small flat clay tiles are at home


def _tiled(p: dict) -> bool:
    """Is its roof the red of burnt clay as the satellite sees it (above.py)? Offices and flats of the last hundred years have flat ones, of gravel or felt."""
    seen = p.get("roof_seen")
    return bool(seen) and seen[3] > .7 and seen[0] < .5 and seen[0] > 1.55 * seen[2] and seen[1] < .82 * seen[0]


def _choose(p: dict, height: float, area: float, where: str, rng, block: float, lone: bool, town: bool, home=None, lean=lambda mix, kind: mix, fall: float = 0) -> Family:
    """`block` is a number shared by neighbours, so that a street has a character and not one of everything. `lone` buildings
    stand in open country: no town blocks there, and in the north all is timber. Outside a `town`
    the villages keep to houses, large ones too."""
    c, s, m = p.get("class"), p.get("subtype"), p.get("facade_material")
    r = float((rng.random() * 0.55 + block * 0.45 + rng.random() * 0.12) % 1)
    if p.get("railway"):  # (castles.railway)
        return FAMILIES["railway chateau"]
    if p.get("monastic"):  # (cloister.py)
        return FAMILIES["greek cloister"]
    if p.get("castle"):  # (castles.py)
        # its great halls have few and tall floors, with windows two by two; its towers a slit here and there
        f = FAMILIES["castle tower" if height > 1.9 * math.sqrt(area) and area < 260 else "cloth hall" if p.get("cloth") and height > 12 else "castle hall" if height > 15 and area > 150 else "castle"]
        if where in ("iberia", "italy", "greece", "balkans", "latin", "levant"):  # low roofs of clay there, and no windows in them (under steep slate the Alhambra was a castle on the Loire)
            f = replace(f, pitch=.38, roof=("#a8623f", "#b0704c", "#9a5a3c", "#a56a48"), roof_skin=TILE, dormers=0, chimney=.3)
        return f
    if where == "italy" and m in (None, "plaster", "stucco", "brick", "stone") and (home is None or home.name != "Venice") and TOWN_PALACE.match(p.get("name") or (p.get("names") or {}).get("primary") or "") and 6 < height < STEEPLE and area > 150:
        if home is not None and home.name.startswith("Florence") and m in (None, "stone"):
            # the great ones there are of brown sandstone in blocks, windows round-headed under a cornice as deep as a balcony; the lesser of straw-colored plaster
            if m or area > 550:
                return replace(FAMILIES["palazzo"], skin=ASHLAR, walls=("#bda67d", "#b39b72", "#c6b088"), trim=("#b5a07a", "#aa956e"), arch=2, surround=FRAME, eaves=1.3)
            f = FAMILIES["florentine stucco"]
            return replace(FAMILIES["palazzo"], walls=f.walls, trim=f.trim, accent=f.accent, eaves=1.2, cornice=(0, 0), brackets=False)
        return replace(FAMILIES["palazzo"], skin=ASHLAR, walls=("#cfc0a2", "#c9b896", "#d3c7b0")) if m == "stone" else FAMILIES["palazzo"]
    if c in HOLY or s == "religious" and c not in ("mosque", "temple", "synagogue", "shrine", "presbytery") and where not in ("s_asia", "arid"):
        return FAMILIES["church"]
    if home and p.get("old_town"):  # within the walls all are the region's own, however high they climb the hill: no flats, no offices
        home = replace(home, high=home.high if home.high and home.high[0][0] == home.low[0][0] else home.low, most=max(home.most, 9), work=(), lone=())
        lone = False
        if p["old_town"] == "stone":  # where the rock is at the door nearly every wall is of it
            own = lambda kinds: tuple(q for q in kinds if FAMILIES[q[0]].skin in (RUBBLE, ASHLAR, DRYSTONE)) or kinds
            home = replace(home, low=own(home.low), high=own(home.high))
    if home:
        low, high = (home.lone if lone else home.low), home.high
        lead = FAMILIES[low[0][0]]
        wooden = lead.skin in (DECK, CLAPBOARD)
        if (c in CIVIC or s == "civic") and c not in ("castle", "palace") and area < 700 and height < 14:
            return FAMILIES[pick(high, r)]
        if c == "boathouse" and "sea house" in {n for n, _ in (*low, *high)}:
            return FAMILIES["sea house"]
        if (c in SHED or s in ("agricultural", "outbuilding")) and area < 500 and (wooden or where in ("alps", "north")):  # barns of the region's own boards
            own = next((FAMILIES[n] for n, _ in (*low, *high) if FAMILIES[n].skin == DECK), lead)
            return replace(FAMILIES["shed"], walls=own.walls, trim=own.trim, roof=own.roof, roof_skin=own.roof_skin, skin=DECK, pitched=1, pitch=own.pitch, corners=own.corners, shore=own.shore, boards=own.boards)
        if home.work and height < 27 and m is None and c not in SHED and (s == "commercial" or c in ("office", "retail", "commercial", "hotel") or s is None and c is None and area > 420):
            return FAMILIES[pick(home.work, r)]
    if where == "alps" and area < 1200 and height < 16 and c not in ("castle", "palace") and (c in CIVIC or s == "civic"):
        return FAMILIES["alpine"]  # a village's museum and council sit in a house like the others
    if m in LATELY and area > 250 and height > 6 and c not in ("castle", "palace", "monument", "museum", "theatre", "opera") and (c in CIVIC or s == "civic"):
        return FAMILIES["office grid" if m != "glass" else "curtain wall"]
    if c in CIVIC and area > 250 and height > 6 or s in ("civic", "religious") and area > 400:
        return FAMILIES["civic"]
    if where == "alps" and area < 500 and (c in SHED or s in ("agricultural", "outbuilding")):  # hay barns and boathouses, never painted
        return replace(FAMILIES["shed"], walls=FAMILIES["alpine timber"].walls, trim=("#5a5148", "#54392a"), roof=FAMILIES["alpine"].roof, skin=DECK, pitched=.95, pitch=.6)
    if c in SHED or s in ("industrial", "agricultural", "outbuilding") or s == "commercial" and area > 1800 and height < 11 and c != "hotel" and not (p.get("old") and where in OLD_WORLD):  # (nobody put a metal shed in an old center: under Krakow's castle one had stood for a hotel)
        return replace(FAMILIES["shed"], walls=FAMILIES["nordic timber" if where == "north" else "log cabin"].walls, trim=FAMILIES["nordic timber" if where == "north" else "shed"].trim, skin=DECK, pitched=.9, pitch=.5) if where in ("mountain", "north") and area < 500 else FAMILIES["shed"]
    if not home and lone and where == "north" and height < 13 and m in (None, "wood") and s not in ("commercial", "transportation", "education", "medical"):
        f = FAMILIES["nordic cabin" if area < 75 or r < .45 else "nordic timber"]
        f = replace(f, roof_skin=SEAM, roof=FAMILIES["nordic cabin"].roof, pitch=.55)
        return replace(f, roof=("#5f6b3c", "#6a7040"), roof_skin=STUCCO, chimney=.4) if f.name == "nordic cabin" and rng.random() < .16 else f  # turf
    if not home and lone and where == "mountain" and height < 13 and m in (None, "wood") and s not in ("commercial", "transportation", "education", "medical") and rng.random() < .88:
        return FAMILIES["log cabin"]  # a lodge by a lake and the cabins about it, a ranch: the painted boards are the towns'
    if m == "glass":
        return FAMILIES["curtain wall"]
    if (c == "office" or s == "commercial" and c is None) and area > 1500 and 13 < height < 36 and m is None and where in OLD_WORLD and p.get("yards"):
        return FAMILIES["civic"]  # light by yards is older than light by lamps: the ministries and custom houses of London were slabs of glass
    if c == "office" and area > 2200 and 13 < height < 75 and m is None and where not in ("nyc", "us_east"):  # floors so deep came with air conditioning, and most of them behind glass
        return FAMILIES[pick((("curtain wall", 5), ("office ribbon", 2), ("office grid", 1)), float((rng.random() * .8 + block * .2) % 1))]
    if 27 < height < 42 and where in OLD_WORLD and m is None and (p.get("sloped") or p.get("roof_shape") in SLOPED or _tiled(p)):
        # nobody has put a pitched roof on a tower: a big old house, a warehouse or a hotel from before the war
        return FAMILIES[pick(standing(MIX[where + "+"], 1914), r)]
    if height > 27:
        # homes, unless the map says work; downtown, the higher the likelier an office
        there = home and getattr(home, "tall", ()) or TALL[where]
        homes = c in FLATS or s == "residential"
        work = s in ("commercial", "medical", "education") or c in ("office", "commercial") or not homes and rng.random() < (.22 if height < 45 else .4 if height < 75 else .7)
        r = float((rng.random() * .8 + block * .2) % 1)
        if m == "brick":
            return FAMILIES[pick([q for q in there if FAMILIES[q[0]].skin == BRICK] or [("red brick tower", 1)], r)]
        if m in MASONRY and where in NEW_WORLD:  # there nobody has built so high of cut stone since the war
            return FAMILIES["deco tower" if height > 110 or work and r < .3 else "prewar tower"]
        if m == "concrete":
            return FAMILIES[pick((("concrete grid tower", 2), ("office ribbon", 1), ("panel slab", 1)), r)]
        if work:
            old = where in ("nyc", "sf", "us_east") and rng.random() < .35
            return FAMILIES["deco tower" if old else pick(HIGH if height > 75 else _WORK, r)]
        return FAMILIES[pick((*there, ("glass flats", 2), ("glass tower", 1)) if height > 75 else there, r)]
    if where == "cyclades" and height < 14 and m is None:
        return FAMILIES["cycladic"]
    if (s in ("commercial", "medical", "education") or c == "office") and height > 13 and area > 500 and rng.random() < 0.6 and not (where in OLD_WORLD and _tiled(p)):
        return FAMILIES[pick((("office ribbon", 2), ("office grid", 2), ("curtain wall", 1)), r)]
    if where in ("us_east", "us_west", "mountain", "canada") and not lone and height < 16 and (s == "commercial" or s is None and c is None and area > 420):
        return FAMILIES[pick(MAIN_STREET, r)]  # its blocks of shops are of brick where its houses are of boards
    if home:
        plain = c in ("house", "detached", "bungalow", "cabin", "farm", "semidetached_house", "static_caravan", "boathouse")
        small = plain or lone and height < 12 or area < 180 and height < 10.5 or not town and area < 700 and height < 10.5
        if height > home.most * 3.3 + 2 and where + "+" in MIX:  # higher than anything of the region's own
            return FAMILIES[pick(lean(tuple(q for q in MIX[where + "+"] if q[0] != "canal house"), "flats"), r)]  # (no canal house has seven floors)
        mix = low if small else high
        grand = not wooden and (area > 240 or c in ("apartments", "dormitory", "hotel", "public", "government", "school"))
        if height + fall > (11 if wooden else 8.5) or grand:  # nobody builds as high or as wide as that of boards; `fall` is how far the ground drops under it
            mix = [q for q in mix if FAMILIES[q[0]].skin != DECK] or mix
        return FAMILIES[pick(mix, r)]
    if c in ("house", "detached", "bungalow", "cabin", "farm", "semidetached_house", "static_caravan"):
        return FAMILIES[pick(lean(MIX[where], "house"), r)]
    small = lone and height < 12 or area < 180 and height < 9.5 if where not in ("sf", "nyc") else height < 13.5
    if where == "alps" and (area > 320 or height > 11):
        return FAMILIES[pick(MIX["alps+"], r)]  # what is built all of timber is small
    small = small or not town and area < 700 and height < 10.5
    return FAMILIES[pick(lean(MIX[where if small else where + "+"], "house" if small else "flats"), r)]


def settle(f: Family, seed: int) -> Family:
    """One building's own draw of whatever its family leaves open."""
    r = np.random.default_rng(seed + 4)
    one = lambda t: (t[int(r.integers(len(t)))],) if t else t
    rhythm, every, rail, own = one(f.rhythm), one(f.every), one(f.rail), one(f.loggia)
    f = replace(f, rhythm=rhythm, every=every, rail=rail, loggia=own if r.random() < f.loggias else ())
    return vernacular.settle(f, r)


# places with a front on the street, by the words in Overture's category
SHOP_WORDS = {
    0: "restaurant food diner bistro pizza sushi noodle burger steak eatery buffet deli sandwich",
    1: "cafe coffee tea bakery ice_cream dessert patisserie donut juice smoothie",
    2: "bar pub brewery wine nightlife lounge cocktail beer",
    3: "grocery supermarket convenience market butcher fishmonger liquor food_store greengrocer",
    4: "clothing fashion boutique apparel department_store accessories",
    5: "salon barber beauty nail spa hair massage tattoo",
    6: "pharmacy drugstore optician optical post_office laundr cleaner",
    7: "store shop shoe jewelry watch book hardware furniture flower florist gift toy electronics antique bicycle retail art_gallery gallery pet print",
    8: "bank atm hotel hostel theatre cinema gym fitness yoga",
}
FASCIA = {0: "#6b1f1a #1f2a24 #2a211b #8a4a1c #18181a", 1: "#e3d7bd #3b2a20 #2f4a44 #d8c4a4 #7a4a30", 2: "#17261f #1a1a1d #3a1c18 #22303f", 3: "#1f5a34 #a5261d #d9a21b #1d4a7a", 4: "#141416 #e6e3dc #2b2b2d #8a7a68",
          5: "#caa9a4 #2a2a2c #e6e0d4 #5a7a7a", 6: "#1d3a6a #1f5a4a #a5261d #e6e3dc", 7: "#22303f #7a5a2c #2f4a3a #4a2030 #c9b48c", 8: "#1a1a1d #3a2c1e #22303f"}

# slips of whoever typed a name into the map: a sign painter would have caught them
SLIPS = {"loungue": "lounge", "louge": "lounge", "restaraunt": "restaurant", "restuarant": "restaurant", "resturant": "restaurant", "restarant": "restaurant", "pharmcy": "pharmacy", "phamacy": "pharmacy", "jewlery": "jewelry", "jewelery": "jewelry",
         "jewlers": "jewelers", "delicatesen": "delicatessen", "bakey": "bakery", "accesories": "accessories", "stationary store": "stationery store", "cofee": "coffee", "coffe": "coffee", "sandwhich": "sandwich", "expresso": "espresso", "cusine": "cuisine", "hardwear": "hardware"}
_SLIP = re.compile(r"\b(" + "|".join(SLIPS) + r")\b", re.I)


def spelled(name: str) -> str:
    def right(m):
        was, now = m[0], SLIPS[m[0].lower()]
        return now.upper() if was.isupper() else now.capitalize() if was[0].isupper() else now
    return _SLIP.sub(right, name)


# what a shop's sign said before its name was on a map
TRADES = {0: ("LUNCHEONETTE", "PIZZA", "COMIDAS CHINAS", "RESTAURANT", "COFFEE SHOP"), 1: ("COFFEE SHOP", "BAKERY", "DONUTS", "BAGELS"), 2: ("BAR", "BAR & GRILL", "TAVERN"),
          3: ("DELI GROCERY", "MEAT MARKET", "FRUIT & VEGETABLES", "BODEGA", "PICKLES", "LIQUORS", "WINES & LIQUORS"), 4: ("HOSIERY", "LEATHER GOODS", "SHOES", "MENS WEAR", "FABRICS"), 5: ("BARBER SHOP", "BEAUTY SALON", "UNISEX HAIR"),
          6: ("PHARMACY", "LAUNDROMAT", "DRY CLEANERS", "CHECKS CASHED", "TRAVEL"), 7: ("HARDWARE", "FURNITURE", "LAMPS", "LUGGAGE", "ELECTRICAL SUPPLIES", "SHOE REPAIR", "PRINTING"), 8: ("HOTEL", "ROOMS", "REAL ESTATE")}

PLAIN = "#d8d4c8 #b9b6ae #8d9194 #55585a #2b2b2d #6a4a36 #e6e3dc #7d8f99 #2f4a55 #7a2f28"  # fronts whose owner no map names


def shop_kind(category: str | None) -> int | None:
    c = (category or "").lower()
    own = c.split("_")  # (a short word has to be one of its words: every public plaza, fountain and toilet was a pub with its name over the door)
    for k, words in SHOP_WORDS.items():
        if any(w in own or len(w) > 3 and w in c for w in words.split()):
            return k
    return None


def linear(hexcol: str) -> list[float]:
    h = hexcol.lstrip("#")
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))]


def paint(options, rng, spread=0.10) -> np.ndarray:
    """One of a family's colours, a little aged: no two houses mixed the same pot."""
    c = np.array(linear(options[int(rng.integers(len(options)))]))
    warm = rng.uniform(-.035, .035)  # warmer or cooler, never greener
    return np.clip(c * rng.uniform(1 - spread, 1 + spread) * np.array([1 + warm, 1, 1 - warm]), 0.01, 0.85)


from . import vernacular  # noqa: E402,F401  (adds its families to FAMILIES)
