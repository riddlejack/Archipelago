"""How big cars of each class are: what makers publish for the common ones, taken together and rounded. No design is one maker's car, but each
must measure as its class does, or it looks wrong before anybody can say why. tests/test_vehicles.py measures the finished files against this.

length, width without mirrors, height, wheelbase, tyre's diameter, track (between the middles of the tyres), and how high the sill and the
bumpers' lower edges stand over the road, all in metres.
"""
CLASSES = {
    #              long  wide  high  base  tyre  track  sill
    "sedan":        (4.88, 1.85, 1.45, 2.83, .67, 1.58, .17),   # midsize, about 2019
    "executive":    (4.98, 1.88, 1.46, 2.95, .69, 1.61, .17),
    "compact":      (4.62, 1.80, 1.46, 2.69, .64, 1.54, .17),
    "saloon":       (4.54, 1.78, 1.46, 2.61, .63, 1.51, .18),   # compact, about 2006
    "hatch":        (4.27, 1.80, 1.47, 2.63, .64, 1.54, .17),
    "hatch_old":    (4.00, 1.70, 1.45, 2.50, .60, 1.45, .18),   # small, about 2005
    "city":         (3.58, 1.65, 1.49, 2.32, .58, 1.42, .17),
    "wagon":        (4.65, 1.82, 1.48, 2.68, .66, 1.55, .17),
    "suv_small":    (4.60, 1.87, 1.69, 2.69, .73, 1.59, .22),   # compact SUV
    "crossover":    (4.55, 1.87, 1.62, 2.68, .73, 1.59, .22),
    "offroader":    (4.42, 1.82, 1.72, 2.62, .71, 1.56, .25),   # compact SUV, about 2008
    "suv":          (4.98, 1.97, 1.76, 2.93, .76, 1.67, .23),   # midsize SUV
    "suv_big":      (5.24, 2.04, 1.90, 2.97, .80, 1.73, .30),   # full-size, on a frame
    "minivan":      (5.14, 1.99, 1.75, 3.03, .70, 1.70, .18),
    "pickup":       (5.20, 1.87, 1.79, 3.09, .75, 1.55, .31),   # midsize
    "pickup_big":   (5.95, 2.04, 1.95, 3.68, .82, 1.73, .36),   # full-size
    # before 1996
    "cruiser":      (5.39, 1.97, 1.44, 2.91, .68, 1.61, .19),   # full-size American saloon, 1992
    "boulevard":    (5.46, 1.95, 1.42, 2.94, .67, 1.58, .20),   # the same, of the eighties
    "soap":         (4.72, 1.79, 1.40, 2.69, .62, 1.51, .18),   # midsize, 1993
    "square":       (4.66, 1.74, 1.40, 2.65, .62, 1.47, .20),   # midsize, 1989
    "estate":       (4.74, 1.76, 1.43, 2.70, .62, 1.49, .20),
    "hatch_square": (3.97, 1.67, 1.41, 2.48, .59, 1.42, .19),
    "carrier":      (4.56, 1.84, 1.65, 2.85, .62, 1.55, .20),   # the first minivans
    "boxy":         (4.33, 1.79, 1.65, 2.59, .72, 1.49, .32),   # compact off-roader, 1991
    "pickup_old":   (5.45, 1.99, 1.78, 3.34, .74, 1.65, .37),   # full-size American pickup, 1987
    "van_old":      (5.10, 1.99, 2.06, 3.17, .70, 1.65, .33),
    "lada":         (4.08, 1.62, 1.44, 2.42, .59, 1.38, .21),
}
#: how far a design may stand from its class
NEAR = dict(long=.13, wide=.06, high=.05, base=.07, tyre=.03, track=.07, sill=.05)
