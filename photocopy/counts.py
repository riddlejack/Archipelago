"""Famous churches by what is on record of each."""

from __future__ import annotations

# What no map says and everybody counts who has seen the photograph: how many doors, a rose or a window, what the towers end in. (latitude, longitude, facts)
#   middle   "rose", or "window" where a rose would be guessed, and `fill`, how much of its bay it takes; "roses" for one in every bay
#   doors    arches side by side in every bay; none: one carved portal each. `bare`: without a figure in them
#   pierced  its spires are stone lace, whatever the map covers them with
#   crowned  how high two towers go that the map leaves out over the front: a square storey of open columns, and a round one on it
#   lone     only one of its two towers was ever finished: -1 the left one as one stands before the doors, 1 the right one
#   stone    its walls
#   kit      False: what the map draws of it says more than the pattern of gothic.py does
COUNTS = [
    (47.2181, -1.5507, dict(middle="window", fill=.84, stone="#c9c4b8")),  # Nantes: white tuff of the Loire
    (47.9017, 1.9103, dict(middle="roses", doors=(2, 1, 2), bare=True, crowned=82.0, stone="#beb8aa", kit=False)),  # Orleans
    (50.8478, 4.3601, dict(middle="window", doors=(1, 2, 1))),  # Brussels
    (49.2756, -0.7038, dict(middle="window", kit=False)),  # Bayeux
    (48.3000, 4.0817, dict(middle="rose", lone=-1)),  # Troyes
    (47.7979, 3.5727, dict(middle="rose", lone=-1)),  # Auxerre
    (42.5994, -5.5667, dict(middle="rose")),  # Leon
    (42.3407, -3.7043, dict(middle="rose")),  # Burgos
    (49.0195, 12.0982, dict(pierced=True, stone="#a9a599")),  # Regensburg
    (51.1660, 13.4710, dict(pierced=True)),  # Meissen
    (48.2152, 16.3586, dict(pierced=True)),  # Vienna's Votive Church
    (48.8867, 2.3431, dict(stone="#d6d2c7", vaulted=True)),  # Sacre-Coeur: a travertine that the rain washes white, up to the tips of its domes
    (48.8510, 2.3348, dict(stone="#cfc6b2", classical=True, kit=False)),  # Saint-Sulpice: Servandoni's columns between two towers, where a Gothic front with a rose had stood
    (51.0519, 13.7416, dict(stone="#bfae8e", vaulted="domes")),  # Dresden's Frauenkirche: sandstone from the ground to the lantern
    (59.9341, 30.3062, dict(stone="#a5a19a")),  # St Isaac's: gray marble
    (46.9472, 7.4511, dict(pierced=True)),  # Bern
]


def counted(lat: float, lon: float | None) -> dict:
    return next((k for a, b, k in COUNTS if lon is not None and abs(lat - a) < .0012 and abs(lon - b) < .0018), {})
