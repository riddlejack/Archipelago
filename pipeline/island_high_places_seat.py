"""High places' houses seated on their ground inside the town inlay (November 7, Jack's night review E1, E4, E5: "the
houses are like sunk into the ground"). Stub: hallstatt-real fills it.

    called by pipeline/island_high_places_fabric.py (bake), after the streets (island_high_places_streets.py)
"""


def seat(s, st):
    """The ground round every house seated on its floor: returns the new heights (same grid as s.ground)."""
    return s.ground
