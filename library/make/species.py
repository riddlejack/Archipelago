"""The recipes. One entry a species, in metres and in colours as a camera sees a leaf held up in daylight.

`h`, `r`, `trunk`: a grown one's height, crown radius and trunk radius at breast height.   `form`: see crowns.FORMS.
`crown`: its outline, (share of the way up the crown, share of its widest).   `spray`: a twig's length; `long`: one leaf's.
The rest is explained where it is read, in crowns.py and leaves.py.  `for`: what else it may stand for, best first.
"""

from leaves import linear as c

SPECIES: dict[str, dict] = {
    "quercus-robur": dict(
        name="English oak", latin="Quercus robur", look="oak", h=20, r=8.2, trunk=.55, form="broad", base=.20, leader=.42, uneven=.7, climb=.05, wild=.26, crook=.02, droop=.05, sprays=2800, spray=1.05, breadth=.5, loose=.9, tufts=70, gather=.45, flat=.8,
        crown=[(0, .45), (.10, .82), (.30, 1), (.55, .97), (.78, .78), (.93, .42), (1, .05)], shape="~lobed", wide=1.15, colour=c("#5a7534"), twig=c("#6b5a45"), long=.115, open=1.0, hang=.12, stalk=.05, twigs=dict(many=10, side=.42, sub=2, gap=.40), bark=("#8d8171", "#3d352c")),
    "acer-platanoides": dict(
        name="Norway maple", latin="Acer platanoides", look="oak", h=17, r=5.8, trunk=.32, form="broad", base=.18, leader=.62, uneven=.3, climb=.30, wild=.12, sprays=2700, spray=1.0, loose=.7, crown=[(0, .4), (.12, .82), (.35, 1), (.6, .9), (.82, .6), (.95, .25), (1, .03)],
        shape="maple", colour=c("#507331"), twig=c("#6a5946"), long=.16, opposite=True, open=.9, hang=.35, stalk=.35, twigs=dict(many=5, side=.42, sub=1, gap=.55), bark=("#7c7468", "#3b352e")),
    "picea-abies": dict(
        name="Norway spruce", latin="Picea abies", look="spruce", h=28, r=3.9, trunk=.28, form="spire", base=.05, sprays=2800, spray=1.25, breadth=.42, bough=dict(many=170, low=-.32, high=.55, sag=.22, tip=.26, hang=.42), colour=c("#36512f"), twig=c("#6b4a2c"), long=.16, open=.75, hang=.05,
        needle=dict(many=130, long=.13, wide=.012, open=.95), twigs=dict(many=16, side=.5, sub=2, gap=.75, bare=.1, clear=.1, shape=.2), bark=("#7d6553", "#3b2c22")),
    "pinus-sylvestris": dict(
        name="Scots pine", latin="Pinus sylvestris", look="pine", h=22, r=4.0, trunk=.27, form="broad", base=.42, leader=.8, uneven=.75, climb=.06, wild=.24, crook=.022, sprays=1700, spray=.85, breadth=.5, loose=.7, lift=.5, tufts=38, gather=.7, flat=1.2, leafy=3, flat_spread=.45,
        crown=[(0, .35), (.15, .8), (.45, 1), (.7, .9), (.88, .6), (1, .1)], colour=c("#4f6b4d"), twig=c("#8a6242"), long=.20, open=.7, hang=-.15, needle=dict(many=130, long=.34, wide=.011, open=1.15, lie="tuft", bare=.2), twigs=dict(many=8, side=.4, sub=1, gap=1.3, bare=.7, clear=.6, end=2), bark=("#b8714a", "#5a3a2a")),
    "jacaranda-mimosifolia": dict(
        name="jacaranda", latin="Jacaranda mimosifolia", look="oak", h=12, r=6.5, trunk=.28, form="broad", base=.24, leader=.25, uneven=.6, climb=.12, wild=.2, crook=.03, sprays=1900, spray=1.05, loose=.8, tufts=45, gather=.45, crown=[(0, .35), (.2, .78), (.5, 1), (.75, .88), (.92, .5), (1, .08)],
        colour=c("#5f8a3c"), twig=c("#77675a"), long=.38, opposite=True, open=.9, hang=.15, compound=dict(pairs=11, size=.24, twice=11), twigs=dict(many=4, side=.4, gap=.6), bark=("#8b8074", "#463d35")),
    "cupressus-sempervirens": dict(
        name="Italian cypress", latin="Cupressus sempervirens", look="cypress", h=15, r=1.25, trunk=.17, form="column", base=.03, sprays=2700, spray=.62, breadth=.36, uneven=.25, crown=[(0, .5), (.08, .85), (.3, 1), (.6, .85), (.85, .5), (1, .03)],
        colour=c("#3c5533"), twig=c("#6b4a2c"), long=.22, open=.45, hang=-.2, scale=dict(wide=.022, side=(9, 5)), twigs=dict(many=10, side=.45, gap=.45, bare=.1, angle=.45), bark=("#83705d", "#40352c")),
}
