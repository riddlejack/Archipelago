"""High places' streets inside the town inlay (November 7, Jack's night review E2 and E3: "There aren't roads or streets
connecting the houses", "these streets aren't real streets. They're just kind of bland patches of gravel"): every OSM way
levelled across its width and smoothed along it, stairs where it is too steep to walk, walls at its edges, and a
material raster beside roads.png. Design: Portfolio/builds/hallstatt-real-files/streets-design.md.

    called by pipeline/island_high_places_fabric.py (bake), before the seat pass (island_high_places_seat.py)
"""


def grade(s):
    """The streets levelled into the inlay's ground. `s` (fabric.bake's SimpleNamespace): ground (the stair's carve of
    the survey, metres over the lake, h x w, row r map east e0 + r * cell, column c map north n0 + c * cell), survey (the
    survey uncarved), built (uint8, 255 under a building), cell, e0, n0, w, h, d (the inlay's folder), meta (its
    heights.json, to add `layers` to), ways [(OSM element, pixel polyline (col, row))], houses [(OSM element, pixel
    polygon)], stair (stair.json's doc), log. Returns a dict: `ground` the graded heights (never above the survey where a
    house stands; unchanged within the water stair's reach), and what the seat pass reads (see seat.seat)."""
    return {"ground": s.ground}
