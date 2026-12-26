"""The recipes. One entry a species, in metres and in colours as a camera sees a leaf held up in daylight.

`h`, `r`, `trunk`: a grown one's height, crown radius and trunk radius at breast height.   `form`: see crowns.FORMS.
`crown`: its outline, (share of the way up the crown, share of its widest).   `spray`: a twig's length; `long`: one leaf's.
`autumn`: what its leaves turn before they fall; an evergreen has none.   `flower.months`: when it is in flower in the north
(half a year later in the south); without them, always.
`stands_for`: what else it may be planted for where that has no recipe of its own, as patterns of Latin names, nearest first.
The rest is explained where it is read, in crowns.py and leaves.py.
"""

from leaves import linear as c

SPECIES: dict[str, dict] = {}


def tree(name: str, latin: str, look: str, h: float, r: float, trunk: float, colour: str, twig: str, bark: tuple, stands_for: tuple = (), **k) -> None:
    assert isinstance(stands_for, tuple), name  # ("Platanus *") is a word, and its last letter stands for every tree there is
    ident = latin.lower().replace(" x ", " ").replace(" ", "-").replace("'", "")
    k = dict(form="broad", base=.20, leader=.5, uneven=.5, climb=.15, wild=.18, sprays=2700, spray=1.0, loose=.75) | k
    SPECIES[ident] = k | dict(name=name, latin=latin, look=look, h=h, r=r, trunk=trunk, colour=c(colour), twig=c(twig), bark=bark, stands_for=list(stands_for))


def T(many=8, side=.42, gap=.55, sub=1, **k) -> dict:
    return dict(many=many, side=side, gap=gap, sub=sub) | k


ROUND = [(0, .5), (.12, .85), (.35, 1), (.62, 1), (.8, .88), (.92, .66), (1, .25)]
TALL = [(0, .45), (.15, .85), (.4, 1), (.65, .95), (.83, .78), (.94, .52), (1, .2)]
DOME = [(0, .62), (.12, .9), (.35, 1), (.62, .98), (.82, .82), (.94, .55), (1, .18)]
TABLE = [(0, .15), (.3, .55), (.6, .95), (.8, 1), (.93, .7), (1, .1)]
GOLD, YELLOW, RED, BROWN = ("#b98a2c", "#a9702a", "#c0a03c"), ("#d0ae35", "#c29a2e"), ("#a8402a", "#b9632b", "#8f2f26"), ("#96622f", "#7f5230", "#a67a35")

# ------------------------------------------------------------------------------------------------------------ broad leaves that fall

tree("English oak", "Quercus robur", "oak", 20, 9.3, .55, "#4d6a38", "#6b5a45", ("#7a766c", "#2f2b26"), ("Quercus petraea*", "Quercus pubescens*", "Quercus alba", "Quercus macrocarpa", "Quercus cerris*", "Quercus garryana", "Quercus lobata", "Quercus faginea*", "Quercus pyrenaica", "Quercus *", "Castanea *"),
     leader=.3, limbs=6, scan="camphor", uneven=.58, climb=.0, wild=.32, crook=.05, droop=.05, sprays=2800, spray=.9, loose=.8,
     crown=[(0, .5), (.1, .85), (.3, 1), (.6, 1), (.8, .88), (.92, .66), (1, .25)], shape="~robur", wide=1.1, long=.115, open=1.0, hang=.55, stalk=.05, wave=.08, broad=1.9, stretch=1.5,
     twigs=T(8, .42, .6, sub=0, end=8, vary=.32, crook=.22, flat=.25, stray=.34, rosette=.8, bare=.55, clear=.35), autumn=BROWN, heads=.1, fill=.58, tufts=70, gather=.4, gloss=.28, ribs=5, veins=.6, tip=.018, flute=.07,
     elbow=.8, pleat=.011, shoots=.4)
tree("red oak", "Quercus rubra", "oak", 21, 8.0, .40, "#4e7443", "#6a5442", ("#8f8d86", "#33302b"), ("Quercus coccinea", "Quercus palustris", "Quercus velutina", "Quercus falcata", "Quercus texana", "Quercus shumardii", "Quercus buckleyi", "Quercus nigra", "Quercus phellos"),
     leader=.3, uneven=.5, climb=.24, crown=[(0, .5), (.12, .85), (.35, 1), (.65, 1), (.82, .92), (.94, .72), (1, .3)], shape="red oak", wide=.83, long=.195, open=.95, hang=.85,
     stalk=.2, twigs=T(6, .42, .75, end=6, rosette=.75, bare=.55, clear=.4, vary=.25), autumn=RED, scan="camphor", upper=dict(colour="#858279", above=.4), heads=.1, fill=.46, stretch=1.6, ribs=6,
     veins=.6, limbs=6, flute=.07, broad=1.7)
tree("Norway maple", "Acer platanoides", "oak", 17, 5.8, .32, "#55804a", "#6a5946", ("#86817a", "#3f3a34"), ("Acer pseudoplatanus", "Acer macrophyllum", "Acer campestre", "Acer *"),
     base=.18, leader=.4, uneven=.4, climb=.30, wild=.12, loose=.7, crown=[(0, .4), (.12, .82), (.35, 1), (.6, .93), (.8, .68), (.94, .32), (1, .04)], shape="maple", long=.205,
     opposite=True, hang=.9, stalk=.38, ribs=4, twigs=T(5, .42, .8), autumn=YELLOW + ("#b9702c",), scan="camphor", fill=.36, heads=.15, sprays=2300, tufts=60, gather=.4, limbs=6,
     stem=c("#a5784e"))
tree("sugar maple", "Acer saccharum", "oak", 22, 6.0, .38, "#4f7a40", "#6b5444", ("#8d877c", "#443d35"), ("Acer nigrum", "Acer floridanum", "Acer grandidentatum", "Acer leucoderme"),
     leader=.6, uneven=.35, climb=.42, base=.2, wild=.12, crown=[(0, .4), (.12, .78), (.32, 1), (.58, .96), (.8, .72), (.94, .36), (1, .05)], shape="maple", long=.15, opposite=True, hang=.95,
     stalk=.42, ribs=5, stem=c("#a08a58"), twigs=T(5, .42, .8, bare=.1, clear=0), autumn=("#cf6a22", "#d98a2c", "#bf4a1c"), scan="ridged", fill=.36, back="#738f64", spray=.8, heads=.15, open=1.05,
     tufts=60, gather=.35, limbs=6)
tree("red maple", "Acer rubrum", "oak", 19, 5.2, .30, "#4c7340", "#5e3d38", ("#8b867e", "#3b3631"), ("Acer saccharinum", "Acer freemanii", "Acer pictum*", "Acer mono"),
     leader=.66, uneven=.3, climb=.38, crown=TALL, shape="red maple", long=.145, opposite=True, hang=1.0, stalk=.5, stem=c("#96504e"), ribs=5,
     twigs=T(5, .42, .8, bare=.12, clear=0, stray=.35), autumn=RED, scan="cypress", fill=.56, shoots=.32, back="#738f60", upper=dict(colour="#8f8a82", above=.42), spray=.75, heads=.15, open=1.15,
     tufts=60, gather=.35, broad=.8)
tree("Japanese maple", "Acer palmatum", "oak", 6.5, 3.6, .17, "#5a8a3e", "#6f4a3c", ("#857e72", "#4f4a41"), ("Acer japonicum", "Acer amoenum", "Acer sieboldianum", "Acer circinatum"),
     base=.46, leader=.05, uneven=.6, climb=.4, wild=.32, sprays=1500, spray=.48, layer=.65, crown=[(0, .45), (.2, .82), (.45, 1), (.7, .95), (.87, .7), (1, .25)], shape="fingers",
     long=.095, opposite=True, open=1.0, hang=.75, stalk=.3, ribs=5, twigs=T(5, .44, .85), autumn=("#b03320", "#c4562a", "#96261f"), fill=.25, scan="maple", limbs=5, heads=.1,
     tufts=45, gather=.5, fork=.4, crook=.05, stems=4, splay=.55, flat=1.7)
tree("silver birch", "Betula pendula", "aspen", 18, 3.9, .16, "#719550", "#5a4338", ("#6d665d", "#26221e"), ("Betula papyrifera", "Betula platyphylla", "Betula utilis*", "Betula *", "Cercidiphyllum *"),
     base=.3, leader=.93, uneven=.7, climb=.42, droop=.12, crown=[(0, .5), (.12, .8), (.3, 1), (.55, .9), (.76, .64), (.92, .32), (1, .05)], sprays=2300, spray=.85, hang_sprays=.9,
     lift=0, loose=.55, shape="~birch", teeth=11, long=.076, hang=1.1, stalk=.32, twigs=T(4, .45, .7, sub=0, up=-.1, bare=.12, clear=.05), skin=1, scan="birch", autumn=YELLOW,
     wide=1.12, bite=.045, fill=.32, upper=dict(colour="#f4f1ea", above=.03), leafy=3, strands=dict(long=2.8, clear=.12), heads=.15, slim=.05, curl=-.25, ribs=7)
tree("quaking aspen", "Populus tremuloides", "aspen", 16, 2.7, .14, "#7d9f5c", "#6f6555", ("#4d473e", "#17130f"), ("Populus tremula*", "Populus grandidentata", "Populus davidiana", "Betula ermanii"),
     base=.44, tufts=55, gather=.45, leader=.93, uneven=.6, climb=.32, crown=TALL, sprays=1150, fill=.28, spray=.6, shape="~aspen", wide=1.1, teeth=18, bite=.005, long=.09, open=1.0,
     hang=1.15, stalk=.46, twigs=T(6, .42, .75), skin=1, scan="aspen", autumn=("#d9ae2a", "#cf9826", "#dcbc48"), back="#a4b596", heads=.15, crook=.02, lean=.05, rise=.4, ribs=4,
     veins=.4, upper=dict(colour="#d2ccb6", above=.035))
tree("eastern cottonwood", "Populus deltoides", "cottonwood", 24, 10.0, .50, "#5c8242", "#8a7a5c", ("#8d877c", "#241e19"), ("Populus fremontii*", "Populus nigra", "Populus trichocarpa*", "Populus euphratica", "Populus x canadensis", "Populus *"),
     leader=.06, base=.24, fork=.8, uneven=.6, climb=(.62, .30), wild=.3, crown=[(0, .28), (.15, .62), (.4, .92), (.65, 1), (.83, .88), (.95, .6), (1, .2)], spray=1.05, shape="~cottonwood", teeth=14,
     bite=.017, long=.165, open=.9, hang=1.5, stalk=.48, wave=.10, gloss=.6, tufts=80, gather=.42, flat=.4, shoots=.3, leafy=6, twigs=T(8, .42, .55, bare=.25, clear=.1, crook=.12), autumn=("#d3a92e", "#c08f28"), fill=.38, limbs=4, scan="willow_old", broad=1.3, stretch=1.3, elbow=.5,
     flute=.07, stem=c("#a3a866"), upper=dict(colour="#918b7c", above=.55), heads=.22, ribs=5, rise=.34, wide=1.2)
tree("narrowleaf cottonwood", "Populus angustifolia", "cottonwood", 15, 4.0, .22, "#71874f", "#bcb19c", ("#9b968a", "#4d4238"), ("Populus laurifolia", "Populus balsamifera*"),
     base=.18, leader=.3, uneven=.35, tufts=60, gather=.2, climb=.36, wild=.2, crown=TALL, sprays=2600, spray=.6, shape="~narrowleaf", wide=.8, long=.105, open=.95, hang=.8, stalk=.12,
     twigs=T(6, .42, .6, sub=0, end=5, bare=.4, clear=.3), autumn=("#d8a92c", "#cf9a24", "#dcb544"), teeth=16, bite=.006, limbs=7, scan="furrowed",
     upper=dict(colour="#b3ac99", above=.36), fill=.45, stem=c("#9a6a4c"), heads=.2)
tree("Lombardy poplar", "Populus nigra 'Italica'", "cypress", 25, 2.6, .32, "#4f7840", "#8a7a5c", ("#6f685b", "#2b2621"), ("Populus simonii*", "Populus afghanica*", "Populus alba 'Pyramidalis'"),
     form="column", base=.02, uneven=.25, crown=[(0, .5), (.1, .85), (.35, 1), (.7, .93), (.86, .68), (.95, .36), (1, .06)], sprays=2800, spray=.95, fan=.24, shape="~cottonwood",
     long=.12, hang=1.2, stalk=.42, twigs=T(5, .42, .6, sub=0), autumn=YELLOW, wide=.92, teeth=13, bite=.01, scan="rough", flute=.09, fill=.45, breadth=.42, ribs=5, stretch=1.6)
tree("white poplar", "Populus alba", "cottonwood", 20, 7.0, .36, "#54754a", "#9a988a", ("#b4b6a8", "#3a362f"), ("Populus x canescens", "Populus tomentosa"),
     leader=.25, uneven=.6, climb=.36, crown=[(0, .5), (.12, .85), (.35, 1), (.62, 1), (.8, .88), (.92, .66), (1, .3)], shape="white poplar", long=.11, hang=1.0, stalk=.36, ribs=4,
     twigs=T(8, .42, .5, bare=.15, clear=.05, crook=.2), skin=1, autumn=YELLOW, scan="white_poplar", upper=dict(colour="#cfd0c4", above=.14), limbs=5, base=.24, fill=.5,
     back="#c9cec3", heads=.1, spray=.7)
tree("London plane", "Platanus x hispanica", "cottonwood", 24, 9.0, .48, "#668749", "#7f705a", ("#aaa283", "#5b523d"), ("Platanus *",),
     base=.22, leader=.3, uneven=.35, climb=.28, crown=[(0, .45), (.12, .8), (.35, 1), (.6, 1), (.78, .88), (.9, .62), (1, .15)], sprays=2700, spray=1.15, shape="plane", long=.21,
     hang=.85, stalk=.28, ribs=4, twigs=T(5, .42, .55, stray=.18), skin=4, autumn=BROWN + ("#b98f35",), scan="plane_flaking", limbs=5, flute=.05,
     upper=dict(colour="#c6c3ae", above=.1), heads=.12, tufts=45, gather=.3, fill=.48, tip=.026, wild=.24,
     flower=dict(ball=True, colour="#7d6a42", size=.1, many=1, share=.02, grow=1.1, months=[6, 4]), wave=.07, pleat=.01)
tree("pollarded plane", "Platanus x hispanica pollard", "cottonwood", 7.2, 4.1, .20, "#668749", "#7f705a", ("#aaa283", "#5b523d"), (),
     base=.44, leader=.0, uneven=.1, crown=[(0, .6), (.3, 1), (.7, 1), (1, .5)], sprays=1700, spray=.62, shape="plane", long=.09, step=.055,
     spokes=[5, .42, .36], pollard=dict(shoots=16, long=1.9, arm=.24, fork=.75), elbow=.12, droop=.0, wild=.1, leafy=4, shoots=0,
     hang=.85, stalk=.28, ribs=4, twigs=T(9, .42, .5, stray=.18), skin=4, autumn=BROWN + ("#b98f35",), scan="plane_flaking", flute=.05,
     fill=.48, wave=.07, pleat=.01)
tree("European beech", "Fagus sylvatica", "oak", 25, 9.0, .5, "#4c7038", "#6e5a4c", ("#8b8b82", "#5c5c53"), ("Fagus *", "Nothofagus dombeyi", "Nothofagus *", "Fuscospora *", "Lophozonia *"),
     base=.14, leader=.3, uneven=.35, climb=.2, layer=.65, crown=[(0, .55), (.12, .88), (.35, 1), (.6, .97), (.8, .78), (.93, .48), (1, .1)], sprays=2800, shape="~beech", wide=.98,
     long=.105, open=.95, hang=.35, stalk=.11, twigs=T(10, .42, .52, flat=.85), skin=1, autumn=("#b57a30", "#a45f2a", "#c79a3c"), limbs=9, droop=.08, flute=.05, ribs=8, scan="beech",
     spray=1.05, fill=.75, ranks=2, pleat=.005, gloss=.42, veins=.6, shoots=.45, wave=.1)
tree("hornbeam", "Carpinus betulus", "oak", 17, 6.0, .27, "#517b3c", "#6b4a3a", ("#7d776a", "#4f4a3e"), ("Carpinus *", "Ostrya *", "Corylus *"),
     base=.14, leader=.35, uneven=.35, climb=.32, crown=[(0, .55), (.12, .88), (.35, 1), (.6, .97), (.8, .78), (.93, .48), (1, .1)], shape="~hornbeam", wide=.92, teeth=20, bite=.028,
     long=.095, open=1.0, hang=.8, stalk=.13, twigs=T(9, .42, .45, flat=.85), skin=1, autumn=("#c9a53a", "#b07a30", "#9a6430"), droop=.08, flute=.16, ribs=12, scan="hackberry",
     pleat=.023, ranks=2, spray=.95, rise=.33)
tree("lime", "Tilia x europaea", "oak", 22, 7.4, .48, "#4f793b", "#75513f", ("#827f6e", "#35352b"), ("Tilia *", "Davidia *", "Catalpa *", "Paulownia *"),
     base=.14, leader=.55, uneven=.35, climb=.25, droop=.08, crown=[(0, .62), (.12, .93), (.3, 1), (.55, .92), (.76, .7), (.92, .42), (1, .08)], sprays=2800, shape="~lime", wide=1.08,
     teeth=32, bite=.014, long=.135, open=1.0, hang=1.15, stalk=.36, twigs=T(8, .42, .5), autumn=YELLOW, tufts=60, gather=.4, flute=.05, limbs=10, ribs=7, scan="camphor", fill=.53,
     heads=.15, ranks=2, pleat=.003, stretch=1.4, lop=.07, rise=.36, veins=.65, gloss=.3)
tree("ash", "Fraxinus excelsior", "oak", 22, 8.4, .44, "#55773c", "#85836f", ("#868579", "#45453d"), ("Fraxinus angustifolia*", "Fraxinus *", "Sorbus aucuparia", "Rhus *", "Phellodendron *"),
     base=.16, leader=.38, uneven=.4, climb=.38, crown=[(0, .35), (.12, .72), (.35, .97), (.55, 1), (.75, .84), (.9, .55), (1, .12)], sprays=2500, spray=1.1, shape="~ash", wide=.88,
     teeth=14, long=.29, opposite=True, hang=.95, compound=dict(pairs=5, size=.33), twigs=T(3, .38, .6), autumn=("#c4a83a", "#a98f35"), limbs=8, tufts=70, gather=.25, fill=.5, ribs=10,
     scan="camphor", heads=.15, stretch=1.5)
tree("horse chestnut", "Aesculus hippocastanum", "oak", 19, 7.6, .46, "#4a7234", "#6f5a47", ("#8b8177", "#4b423a"), ("Aesculus *",),
     base=.16, leader=.35, uneven=.3, climb=.26, wild=.14, crown=[(0, .62), (.1, .88), (.3, 1), (.55, .97), (.76, .8), (.91, .5), (1, .12)], sprays=2500, spray=1.05, shape="~conker", wide=.98,
     teeth=26, bite=.02, long=.31, ribs=17, opposite=True, open=1.05, hang=.75, compound=dict(pairs=1, size=.62, fingers=7, droop=.55, stalks=.02), twigs=T(3, .4, .6, end=4), tip=.03,
     autumn=("#b0702c", "#96582a", "#bd8a34"), limbs=7, droop=.1, tufts=64, gather=.35, fill=.62, scan="zelkova", heads=.1, pleat=.012, elbow=.7, flute=.05,
     flower=dict(colour="#f3eee2", throat="#dc9a8a", petals=5, size=.075, many=44, share=.085, grow=.95, spike=True, stand=True, girth=.15, months=[4.4, 5.6], twigs=.8))
tree("green ash", "Fraxinus pennsylvanica", "oak", 19, 7.0, .34, "#4b723a", "#857c6a", ("#9b978b", "#45413a"), ("Fraxinus americana", "Fraxinus uhdei", "Fraxinus velutina", "Fraxinus latifolia", "Fraxinus nigra", "Carya *", "Juglans *", "Pterocarya *", "Styphnolobium *", "Cedrela *", "Toona *", "Ailanthus *"),
     leader=.5, uneven=.6, climb=.32, crown=[(0, .45), (.14, .82), (.38, 1), (.62, .93), (.82, .65), (.94, .36), (1, .06)], sprays=2100, spray=1.1, shape="~ash", wide=.95, long=.28,
     opposite=True, hang=.9, compound=dict(pairs=3, size=.44), twigs=T(3, .4, .55), autumn=YELLOW, limbs=7, fill=.36, teeth=9, bite=.01, scan="camphor", back="#7f9968")
tree("alder", "Alnus glutinosa", "oak", 17, 4.5, .22, "#547643", "#65523f", ("#736c60", "#332e27"), ("Alnus *", "Betula alleghaniensis", "Betula lenta"),
     base=.16, leader=.86, uneven=.65, climb=.28, crown=[(0, .5), (.15, .85), (.4, 1), (.65, .9), (.84, .62), (.95, .34), (1, .06)], spray=.9, shape="~alder", wide=1.0, teeth=24,
     long=.1, open=1.0, hang=.6, stalk=.21, twigs=T(8), sprays=1900, tufts=80, gather=.3, bite=.016, ribs=7, scan="furrowed", fill=.37, heads=.12, pleat=.015, gloss=.55, autumn=("#5b6630", "#666237", "#53602c"),
     flower=dict(ball=True, colour="#3d3026", size=.095, many=1, share=.05, grow=1.0, months=[1, 13]))
tree("white willow", "Salix alba", "willow", 21, 6.6, .44, "#7f9a68", "#8b7d4c", ("#8d8577", "#413b34"), ("Salix fragilis*", "Salix nigra", "Salix humboldtiana", "Salix pentandra", "Salix euxina", "Salix gooddingii", "Salix *"),
     base=.14, leader=.2, uneven=.5, climb=.55, wild=.22, crown=[(0, .6), (.15, .88), (.4, 1), (.64, .98), (.83, .78), (.94, .46), (1, .08)], spray=1.0, hang_sprays=.5,
     shape="~willow", wide=.7, long=.1, open=.65, hang=.9, stalk=.07, twigs=T(9, .5, .38, up=-.15), autumn=("#b7ab48", "#a99a40"), limbs=6, tufts=90, gather=.2, droop=.14, ribs=14,
     scan="willow_old", back="#bcc8b4", flare=.4, loose=.7, heads=.32, fill=.8, sprays=2800)
tree("weeping willow", "Salix babylonica", "willow", 13, 6.2, .42, "#7b9550", "#94894a", ("#746d5f", "#2e2a24"), ("Salix x sepulcralis*", "Salix matsudana*"),
     base=.26, leader=.08, limbs=6, scan="willow_old", uneven=.6, climb=.34, droop=.10, crown=[(0, .55), (.2, .8), (.5, .92), (.75, .8), (.92, .56), (1, .25)], reach=900, sprays=2800,
     spray=1.25, breadth=.4, leafy=2, strands=dict(long=5.5, clear=.06, fall=1.4), shape="~willow", wide=.64, long=.22, sprig=dict(many=6, leaf=.48, open=.36, hang=.1, twig=.006),
     open=.32, hang=.25, stalk=.05, twigs=T(3, .28, .6, angle=.12, up=.9, main=.96, bare=.02, clear=.02, sub=0, shape=1, curve=.12, crook=.05, vary=.28, **{"from": .02}),
     autumn=YELLOW, flute=.06, back="#a5b78c", fill=.36, sickle=.25, thick=.0026, tips_up=.02)
tree("zelkova", "Zelkova serrata", "oak", 18, 8.2, .4, "#4b6d37", "#5f4a3c", ("#918c82", "#5d554b"), ("Zelkova *", "Ulmus *", "Aphananthe *", "Trema *"),
     base=.17, leader=.08, uneven=.4, climb=.45, crown=[(0, .25), (.18, .58), (.42, .88), (.66, 1), (.84, .84), (.95, .5), (1, .12)], shape="~zelkova", wide=1.0, teeth=12, bite=.03,
     long=.11, open=1.0, hang=1.1, stalk=.05, twigs=T(10, .42, .45, flat=.85), autumn=("#b06a2c", "#c08a34", "#9c4a28"), limbs=7, droop=.09, flute=.05, layer=.25, ribs=11,
     scan="zelkova", fill=.55, ranks=2, pleat=.009, lop=.03)
tree("American elm", "Ulmus americana", "oak", 24, 8.0, .58, "#4b7235", "#6f5745", ("#766f64", "#352f29"), ("Ulmus glabra", "Ulmus minor*", "Ulmus laevis", "Celtis occidentalis"),
     base=.30, leader=.06, uneven=.28, climb=(1.2, .18), wild=.10, droop=.25, tips_up=-.18, crown=[(0, .04), (.15, .14), (.32, .38), (.5, .66), (.68, .92), (.82, 1), (.93, .86), (1, .5)], shape="~elm", wide=.86,
     teeth=28, bite=.017, long=.12, open=1.0, hang=.6, stalk=.06, twigs=T(10, .42, .45, flat=.92, vary=.16), elbow=.14, autumn=YELLOW, limbs=4, flute=.06, flare=.5, tufts=50, gather=.36, ribs=14, scan="willow_old", broad=1.1, stretch=1.3,
     fill=.44, hang_sprays=.95, heads=.06, ranks=2, pleat=.005, lop=.12, rise=.34, veins=.6, shoots=.10, gloss=.28)
tree("honey locust", "Gleditsia triacanthos", "oak", 17, 6.8, .27, "#628641", "#7b6248", ("#80766a", "#443a31"), ("Gleditsia *", "Styphnolobium japonicum", "Sophora *", "Koelreuteria *", "Albizia julibrissin"),
     base=.2, leader=.35, uneven=.75, climb=.35, wild=.24, layer=.35, loose=.6, crown=[(0, .42), (.15, .78), (.4, 1), (.62, .97), (.8, .8), (.93, .5), (1, .12)], sprays=2300,
     spray=.95, shape="~locust", wide=.82, long=.18, open=1.0, hang=.45, compound=dict(pairs=10, size=.17, end=False, angle=1.45), twigs=T(6, .42, .5, bare=.15, clear=.05, crook=.12),
     through=.6, autumn=("#d9b638", "#cfa62c"), limbs=7, droop=.08, fill=.3, scan="cherry", heads=.25)
tree("tulip tree", "Liriodendron tulipifera", "oak", 28, 6.8, .5, "#5f8741", "#7a624c", ("#87827a", "#4d483e"), ("Liriodendron *", "Magnolia acuminata", "Magnolia obovata", "Nyssa *"),
     base=.32, leader=.84, uneven=.7, climb=.25, crown=[(0, .5), (.14, .85), (.34, 1), (.58, .95), (.8, .72), (.93, .42), (1, .08)], spray=1.05, shape="tulip tree", wide=.98, long=.2,
     open=1.0, hang=.95, stalk=.42, twigs=T(5, .42, .55), autumn=("#d2ab33", "#c0932b"), tufts=70, gather=.4, ribs=6, scan="camphor",
     flower=dict(colour="#cdd08a", petals=6, size=.24, many=1, share=.01, months=[4.8, 6.2]), sprays=2300, veins=.3)
tree("ginkgo", "Ginkgo biloba", "cottonwood", 18, 4.4, .28, "#6f8d48", "#83735c", ("#948b78", "#40392d"), (),
     base=.18, leader=.93, uneven=.75, climb=.45, wild=.14, crown=[(0, .5), (.15, .9), (.35, 1), (.6, .82), (.8, .52), (.93, .26), (1, .06)], sprays=2500, spray=1.0, shape="~ginkgo",
     long=.115, open=1.1, hang=.75, stalk=.46, twigs=T(13, .4, .07, angle=1.25, clear=.8, bare=.95, sub=0, end=5, small=.8), autumn=("#e0b92c", "#dcae24"), wide=.92, fill=.45,
     scan="furrowed", flute=.05)
tree("Yoshino cherry", "Prunus x yedoensis", "oak", 9, 5.4, .24, "#587c3f", "#6a4f44", ("#928981", "#463c35"), ("Prunus serrulata", "Prunus jamasakura", "Prunus avium", "Prunus *", "Malus *", "Pyrus *", "Sorbus *", "Crataegus *"),
     base=.14, leader=.10, uneven=.6, climb=.24, wild=.2, layer=.25, crown=DOME, sprays=2700, spray=.85, shape="~cherry", wide=.98, teeth=20, long=.12, open=.95, hang=.7, stalk=.2,
     twigs=T(8, .44, .5), skin=3, autumn=("#b5552b", "#c27a30", "#a63e28"), flower=dict(colour="#fbf1f3", throat="#efd3da", petals=5, size=.17, many=9, share=1.0, grow=.91, all=True, months=[3.4, 4.5]),
     ribs=10, scan="cherry", limbs=5, fill=.42)
tree("black locust", "Robinia pseudoacacia", "oak", 18, 5.0, .28, "#618649", "#75624c", ("#7d7567", "#2d2820"), ("Robinia *", "Gliricidia *"),
     leader=.5, uneven=.75, climb=.3, wild=.24, crown=TALL, sprays=2300, spray=.95, shape="~leaflet", wide=.92, long=.25, hang=.5, compound=dict(pairs=7, size=.18, angle=1.35),
     twigs=T(4, .4, .55), autumn=YELLOW, fill=.38, tufts=45, gather=.45, scan="rough", flute=.08,
     flower=dict(colour="#f0ecdc", petals=5, size=.075, many=20, share=.2, grow=.7, spike=True, months=[5, 6.2]), crook=.025, stretch=1.6)

# ------------------------------------------------------------------------------------------------------------ evergreen broad leaves, and the tropics

tree("holm oak", "Quercus ilex", "oak", 13, 5.8, .32, "#4a5c3b", "#978d79", ("#7a7163", "#332c24"), ("Quercus rotundifolia", "Quercus suber", "Quercus coccifera*", "Quercus agrifolia*", "Quercus wislizeni*", "Quercus chrysolepis", "Quercus calliprinos", "Quercus glauca", "Quercus acuta", "Quercus myrsinifolia", "Castanopsis *", "Lithocarpus *", "Podocarpus *", "Diospyros *", "Sideroxylon *", "Arbutus *", "Ceratonia *", "Pistacia *", "Ilex *", "Quillaja *", "Rhododendron arboreum"),
     base=.16, leader=.25, uneven=.45, climb=.12, crown=[(0, .6), (.12, .9), (.35, 1), (.62, .98), (.82, .8), (.94, .52), (1, .15)], sprays=2800, spray=.8, shape="~oval", wide=.75,
     long=.07, open=.9, hang=.65, stalk=.13, twigs=T(10, .42, .38), gloss=.5, through=.25, fill=.7, tufts=60, gather=.4, limbs=6, scan="camphor", back="#868e74")
tree("southern live oak", "Quercus virginiana", "oak", 15, 10.5, .62, "#4b6338", "#6b6252", ("#726b61", "#26221d"), ("Quercus geminata", "Quercus fusiformis", "Quercus oleoides", "Quercus oblongifolia"),
     base=.16, leader=.10, uneven=.65, climb=-.02, wild=.3, crook=.03, droop=.10, crown=[(0, .7), (.2, .98), (.45, 1), (.7, .82), (.88, .48), (1, .05)], sprays=2800, spray=1.05,
     shape="~live oak", wide=.92, long=.085, hang=.45, stalk=.07, twigs=T(11, .42, .36), gloss=.45, through=.3, fill=.5, tufts=70, gather=.5, limbs=6, scan="rough", flare=.9,
     flute=.07, stretch=1.2)
tree("bitter orange", "Citrus x aurantium", "olive", 5.0, 1.9, .10, "#446531", "#6f7a44", ("#77716a", "#454039"), ("Citrus *", "Photinia *", "Arbutus *", "Punica *", "Osmanthus *"),
     base=.45, leader=.2, uneven=.18, climb=.35, wild=.14, sprays=2300, spray=.46, crown=DOME, shape="~oval", wide=.82, long=.12, open=.85, hang=.45, stalk=.14, twigs=T(8, .42, .42),
     gloss=.5, through=.25, flower=dict(ball=True, colour="#d9701a", size=.31, many=1, share=.035, grow=1.0, months=[11, 4.5]), fill=.8, scan="eucalyptus")
tree("southern magnolia", "Magnolia grandiflora", "oak", 17, 5.0, .34, "#425a32", "#7d6a4c", ("#7f7c76", "#44413c"), ("Magnolia *", "Michelia *"),
     base=.14, leader=.86, uneven=.4, climb=.18, crown=[(0, .7), (.1, .95), (.25, 1), (.5, .9), (.75, .62), (.92, .3), (1, .06)], sprays=2400, spray=.9, shape="~magnolia", wide=.88,
     long=.2, open=.75, hang=.75, stalk=.12, twigs=T(5, .42, .24, clear=.65, bare=.65, small=.85, end=7, rosette=.85), skin=1, gloss=.75, through=.15,
     flower=dict(colour="#f6f1e2", petals=9, cup=.95, wide=1.25, heart="#c2a850", throat="#e4dcb4", at=.45, size=.42, many=1, share=.02, grow=1.0, months=[5, 7.5]), fill=.7, ribs=10, scan="hackberry_warty", back="#655f3f")
tree("camphor tree", "Camphora officinarum", "oak", 19, 8.6, .55, "#5e7d3c", "#84764a", ("#7f7365", "#352b23"), ("Camphora *", "Cinnamomum *", "Laurus *", "Persea *", "Ocotea *", "Machilus *", "Schima *", "Apollonias *", "Nectandra *", "Phoebe *", "Tristaniopsis *", "Pittosporum *", "Cyrtophyllum *", "Fagraea *"),
     base=.18, leader=.2, uneven=.4, climb=.28, crown=[(0, .6), (.12, .88), (.35, 1), (.62, 1), (.82, .84), (.94, .58), (1, .2)], shape="~camphor", wide=.98, long=.105, open=.9,
     hang=.75, stalk=.25, twigs=T(9, .42, .42), gloss=.6, through=.4, ribs=4, tufts=55, gather=.42, scan="camphor", back="#97a985")
tree("olive", "Olea europaea", "olive", 6.5, 3.0, .26, "#667a5a", "#8d8670", ("#857e70", "#3a332a"), ("Olea *", "Elaeagnus *", "Phillyrea *", "Ziziphus *", "Argania *", "Polylepis *", "Buxus *"),
     base=.20, leader=.14, uneven=.5, climb=.3, wild=.28, crook=.05, crown=ROUND, sprays=2000, spray=.6, loose=.85, shape="~lance", wide=1.3, long=.065, opposite=True, open=.7,
     hang=.25, stalk=.08, twigs=T(5, .5, .5), gloss=.45, through=.2, fill=.45, tufts=40, gather=.22, scan="willow", flute=.12, flare=.5, back="#a3aa92")
tree("Indian laurel", "Ficus microcarpa", "oak", 15, 8.2, .60, "#4b6e35", "#7f7a68", ("#a59f95", "#665f55"), ("Ficus benjamina", "Ficus altissima", "Ficus benghalensis", "Ficus *", "Lophostemon *", "Artocarpus *", "Calophyllum *", "Garcinia *", "Mimusops *", "Manilkara *", "Minquartia *"),
     base=.18, leader=.15, uneven=.45, climb=.25, crown=[(0, .6), (.12, .92), (.35, 1), (.6, 1), (.8, .84), (.93, .56), (1, .2)], sprays=2800, spray=.95, shape="~oval", wide=.85,
     long=.08, open=.9, hang=.4, stalk=.12, twigs=T(10, .42, .38), skin=1, gloss=.65, through=.3, fill=.75, limbs=8, scan="maple", flute=.16, flare=.6)
tree("sacred fig", "Ficus religiosa", "tropical", 20, 8.6, .70, "#55773f", "#8f8873", ("#8f8577", "#4b4136"), ("Ficus rumphii",),
     leader=.25, uneven=.55, climb=.3, crown=[(0, .6), (.12, .9), (.35, 1), (.62, 1), (.82, .85), (.94, .58), (1, .2)], sprays=2600, spray=1.1, shape="~bodhi", wide=.94, long=.22,
     open=1.0, hang=.95, stalk=.38, twigs=T(6, .42, .5), skin=1, gloss=.5, ribs=7, fill=.5, scan="zelkova", flute=.12, flare=.6)
tree("mango", "Mangifera indica", "tropical", 16, 7.4, .48, "#446434", "#75683f", ("#857e73", "#37312a"), ("Mangifera *", "Litchi *", "Dimocarpus *", "Syzygium *", "Pometia *", "Madhuca *", "Mesua *", "Vateria *", "Anacardium *", "Vitellaria *", "Durio *", "Dipteryx *", "Virola *", "Caryocar *", "Moquilea *", "Dracontomelon *", "Monoon *"),
     base=.14, leader=.25, uneven=.35, climb=.12, crown=DOME, sprays=2700, spray=1.0, shape="~mango", wide=.82, long=.25, open=.85, hang=.9, stalk=.13,
     twigs=T(6, .42, .22, clear=.4, bare=.6, end=6, rosette=.9), gloss=.6, through=.3, ribs=20, fill=.75, tufts=60, gather=.5, scan="camphor", flute=.08, curl=.3)
tree("royal poinciana", "Delonix regia", "umbrella", 10, 8.2, .36, "#587c3c", "#8a8270", ("#9c9284", "#6a6153"), ("Butea *", "Erythrina *", "Caesalpinia *", "Libidibia *", "Brachystegia *", "Julbernardia *", "Isoberlinia *", "Spathodea *"),
     base=.45, leader=.05, uneven=.4, climb=.14, wild=.2, layer=.5, crown=[(0, .55), (.2, .9), (.45, 1), (.7, .9), (.88, .58), (1, .12)], sprays=2100, spray=1.15, long=.42, open=.9,
     hang=.38, shape="~oval", compound=dict(pairs=15, size=.27, twice=18, pinna=.065), twigs=T(4, .42, .55), skin=1,
     flower=dict(colour="#d8351c", petals=5, size=.17, many=8, share=.42, grow=.75, months=[4.5, 8], wide=.95), fork=.62, limbs=5, scan="acacia", fill=.3)
tree("rain tree", "Samanea saman", "tropical", 20, 13.5, .75, "#527a3a", "#6c5d4a", ("#8a837a", "#453f39"), ("Peltophorum *", "Enterolobium *", "Albizia *", "Inga *", "Pongamia *", "Tamarindus *", "Parkia *", "Falcataria *", "Pterodon *", "Milletia *", "Koompassia *"),
     base=.44, leader=.06, uneven=.28, climb=.24, wild=.18, crown=[(0, .35), (.2, .78), (.45, 1), (.7, .97), (.88, .75), (1, .28)], sprays=2500, spray=1.6, shape="~oval", wide=.85,
     long=.29, open=.95, hang=.45, compound=dict(pairs=6, size=.2), twigs=T(7, .42, .42), fork=.75, limbs=6, layer=.3, hollow=.42, fill=.48, scan="rough",
     sprig=dict(many=8, leaf=.52, open=1.0, hang=.35, sag=.1, twig=.011))
tree("neem", "Azadirachta indica", "oak", 14, 6.9, .36, "#507a36", "#7a5a44", ("#756a5c", "#2f2923"), ("Melia *", "Khaya *", "Swietenia *", "Cedrela odorata", "Spondias *", "Milicia *", "Bursera *", "Schinopsis *", "Senna *"),
     base=.4, leader=.2, uneven=.38, climb=.2, crown=[(0, .6), (.12, .88), (.35, 1), (.62, .97), (.82, .78), (.94, .5), (1, .18)], sprays=2500, spray=1.0, shape="~neem", wide=.95,
     sickle=.25, teeth=9, long=.30, hang=.62, compound=dict(pairs=6, size=.27), twigs=T(4, .4, .32, bare=.6, clear=.5, end=5), scan="rough", bite=.03)
tree("jacaranda", "Jacaranda mimosifolia", "oak", 12, 6.5, .28, "#50703f", "#77675a", ("#a0968a", "#5f554b"), ("Jacaranda *",),
     base=.34, leader=.08, limbs=5, scan="camphor", tip=.02, uneven=.6, climb=.3, wild=.24, crook=.055, sprays=760, fill=.2, spray=1.0, loose=.8, tufts=54, gather=.5, shape="~oval",
     long=.38, opposite=True, hang=.4, compound=dict(pairs=15, size=.26, twice=16, pinna=.065), twigs=T(4, .4, .6),
     flower=dict(colour="#ab94d2", petals=5, size=.074, many=17, share=.86, grow=.78, spike=True, tube=2.5, neck=.42, cup=1.0, wide=.85, mouth=.42, nod=1.5, months=[4.2, 6.2], girth=.25, twigs=.66),
     crown=[(0, .45), (.2, .85), (.45, 1), (.7, .95), (.88, .7), (1, .25)], fork=.58, flute=.07)
tree("pink trumpet tree", "Handroanthus heptaphyllus", "tropical", 14, 7.4, .30, "#4f7539", "#8a7c69", ("#8d8782", "#4c4540"), ("Handroanthus *", "Tabebuia *", "Pleroma *", "Bauhinia *", "Tecomella *", "Cassia *", "Calodendrum *"),
     base=.44, leader=.25, uneven=.35, climb=.32, crown=[(0, .45), (.2, .85), (.45, 1), (.7, .95), (.88, .7), (1, .25)], sprays=2300, spray=.95, shape="~ovate", wide=.72, long=.25,
     opposite=True, open=1.0, hang=.78, compound=dict(pairs=1, size=.52, fingers=5), twigs=T(4, .4, .55),
     flower=dict(colour="#cf7db0", petals=5, size=.13, many=18, share=.97, grow=.8, months=[1.5, 3.5], tube=1.5, mouth=.38, wide=1.6, cup=.8, nod=.2, throat="#d9a35c"), limbs=7, scan="rough", teeth=11, fill=.5)
tree("Indian almond", "Terminalia catappa", "tropical", 14, 7.4, .32, "#4d7632", "#7a6b57", ("#7d7365", "#3b342b"), ("Terminalia *", "Barringtonia *", "Hernandia *", "Coccoloba *", "Heliotropium arboreum"),
     base=.44, leader=.92, uneven=.35, climb=-.08, layer=.6, crown=DOME, tufts=64, gather=.62, flat=1.2, sprays=2200, spray=1.05, shape="~catappa", wide=1.0, long=.25, open=1.05,
     hang=.3, stalk=.06, twigs=T(5, .42, .18, clear=.62, bare=.7, end=8, rosette=.95), gloss=.5, autumn=None, scan="camphor")
tree("teak", "Tectona grandis", "tropical", 22, 5.4, .30, "#5f7a40", "#8c7d63", ("#98928a", "#56514a"), ("Tectona *", "Dipterocarpus *", "Gmelina *", "Mitragyna *", "Vitex *", "Macaranga *", "Curatella *", "Neolamarckia *"),
     base=.34, leader=.85, uneven=.5, climb=.45, crown=TALL, sprays=1500, spray=1.2, shape="~teak", wide=1.0, long=.4, opposite=True, open=1.0, hang=.85, stalk=.04, twigs=T(3, .4, .5),
     tufts=46, gather=.5, fill=.48, scan="cedar", flute=.06, ribs=10, flower=dict(colour="#d8d2ac", petals=5, size=.026, many=26, share=.03, grow=1.0, spike=True, months=[6.5, 9.5]),
     back="#9dab86", pleat=.010, curl=.25)
tree("sal", "Shorea robusta", "tropical", 28, 9.0, .45, "#567634", "#7a6a55", ("#8b755f", "#43352a"), ("Shorea *", "Rubroshorea *", "Anthoshorea *", "Hopea *", "Parashorea *", "Cariniana *", "Dipterocarpaceae *", "Pterocarpus *", "Agathis *", "Eperua *", "Mora *", "Goupia *", "Lecythis *", "Bertholletia *", "Aspidosperma *"),
     base=.36, leader=.4, uneven=.38, climb=.28, crown=[(0, .55), (.15, .82), (.4, 1), (.65, .95), (.83, .74), (.94, .48), (1, .15)], tufts=70, gather=.35, sprays=2600, spray=1.25,
     shape="~sal", wide=1.0, long=.22, open=.9, hang=.55, stalk=.09, twigs=T(7, .42, .42), gloss=.5, scan="ridged", ribs=13)
tree("kapok", "Ceiba pentandra", "tropical", 34, 14.5, 1.05, "#587d40", "#8a8370", ("#a29d8c", "#6a6653"), ("Ceiba *", "Bombax *", "Sterculia *", "Pachira *", "Hura *", "Ochroma *"),
     base=.46, leader=.62, uneven=.55, climb=-.02, flare=.6, crown=[(0, .55), (.18, .93), (.42, 1), (.68, .86), (.87, .56), (1, .1)], tufts=40, gather=.45, sprays=2500, spray=1.6,
     shape="~finger", wide=.62, long=.28, open=1.0, hang=.8, compound=dict(pairs=1, size=.58, fingers=7), twigs=T(6, .42, .42), skin=1, layer=.2, flute=22.10, fill=.45, scan="acacia")
tree("trumpet tree", "Cecropia peltata", "tropical", 14, 4.4, .16, "#5f8042", "#8a8370", ("#aaa493", "#77705f"), ("Cecropia *", "Musanga *", "Schefflera *", "Carica *"),
     base=.48, leader=.42, uneven=.65, climb=.55, wild=.12, tufts=48, gather=.9, crown=DOME, sprays=460, spray=.95, shape="cecropia", wide=1.0, long=.56, open=1.15, hang=.28,
     twigs=T(0, .3, .12, bare=.72, clear=.7, end=6), skin=3, limbs=9, droop=0, leafy=1.3, reach=800, scan="coconut", stalk=.5, ribs=9, curl=.45, fill=.32, back="#a3ae90", elbow=.1,
     tip=.022, bud=.016)
tree("baobab", "Adansonia digitata", "tropical", 17, 10, 1.9, "#5f7544", "#8d8577", ("#8f857b", "#4e443d"), ("Adansonia *", "Brachychiton *"),
     base=.44, leader=.08, limbs=5, scan="baobab", tip=.035, flute=.012, uneven=.2, climb=-.2, wild=.26, crook=.02, pipe=1.75, bulge=.07, flare=.12, taper=1.6, crown=DOME,
     clouds=dict(many=70, size=.24, near=.35, flat=.7, **{"from": .15}), sprays=1750, fill=.42, spray=.75, shape="~finger", wide=.8, long=.19, open=1.05, hang=1.05,
     compound=dict(pairs=1, size=.6, fingers=5, droop=.4), twigs=T(4, .32, .3, bare=.4, clear=.45, end=5, vary=.12, crook=.12), skin=1, fork=1.0, thick=.012, onward=.3, veins=.12,
     curl=.15)
tree("umbrella thorn", "Vachellia tortilis", "umbrella", 9, 7.2, .24, "#667c4e", "#4a3a30", ("#6a645b", "#26211d"), ("Vachellia *", "Senegalia *", "Acacia raddiana", "Faidherbia *", "Stryphnodendron *", "Mimosa *"),
     base=.36, flare=.35, clouds=dict(many=165, size=.115, near=.15, flat=.075, **{"from": .84}), leader=.05, limbs=8, scan="furrowed", uneven=.25, climb=.05, wild=.24, hollow=.0, spokes=[5, .88, .20],
     crown=[(0, .15), (.3, .5), (.6, .88), (.82, 1), (.94, .97), (1, .85)], sprays=2700, fill=.15, spray=.45, layer=.96, shape="~oval", long=.11,
     sprig=dict(many=11, leaf=.31, open=1.1, thorns=.42, armed=.3, twig=.020, zig=.08, thorn=.011), open=1.1, hang=0, compound=dict(pairs=5, size=.42, twice=8, pinna=.2),
     twigs=T(8, .38, .4, crook=.3, bare=.15, clear=.08), fork=.3, crook=.038, flute=.13, onward=.4, reach=1800, thick=.0046, elbow=.5, broad=1.5, stretch=1.5)
tree("mesquite", "Prosopis glandulosa", "olive", 7, 4.4, .20, "#738a48", "#7d6c58", ("#6c6050", "#2f2820"), ("Prosopis *", "Neltuma *", "Parkinsonia *", "Cenostigma *", "Haloxylon *", "Olneya *", "Acacia *"),
     base=.26, leader=.08, uneven=.7, climb=.05, wild=.3, crook=.05, droop=.08, crown=DOME, sprays=2000, spray=.8, hang_sprays=.2, shape="~lance", long=.14, open=1.0, hang=.9,
     compound=dict(pairs=12, size=.3), twigs=T(6, .44, .5), autumn=None, wide=.6, fill=.38, scan="rough")
tree("pepper tree", "Schinus molle", "olive", 9, 4.8, .4, "#738a5e", "#8a6a60", ("#8c796a", "#3c3128"), ("Schinus *", "Searsia *", "Peumus *", "Agonis *"),
     base=.3, leader=.12, uneven=.5, climb=.2, droop=.10, crown=DOME, sprays=2800, spray=1.0, breadth=.36, hang_sprays=1.9, lift=0, loose=.28, shape="~lance", wide=.85, long=.22,
     open=.55, hang=.9, compound=dict(pairs=14, size=.23, opposite=False), twigs=T(4, .55, .42, angle=.3, up=.8, main=.96, bare=.02, clear=.02, sub=0, shape=1, **{"from": .02}),
     scan="willow_old", flute=.08, limbs=5, reach=900, leafy=3, strands=dict(long=3.0, clear=.09), sickle=.3)
tree("river red gum", "Eucalyptus camaldulensis", "eucalyptus", 24, 10, .75, "#667b56", "#84705a", ("#8b8071", "#4a4238"), ("Eucalyptus globulus*", "Eucalyptus viminalis", "Eucalyptus *", "Corymbia *", "Angophora *", "Grevillea *", "Syncarpia *", "Banksia *"),
     base=.22, leader=.18, uneven=.8, climb=.22, wild=.3, crook=.03, crown=ROUND, tufts=46, gather=.55, sprays=2800, spray=1.1, hang_sprays=.75, lift=0, loose=.6, shape="~gum",
     wide=.8, sickle=.35, long=.15, open=.75, hang=1.15, stalk=.13, twigs=T(8, .46, .48, up=-.2), skin=4, gloss=.45, through=.25, limbs=6, fill=.62, thick=.0032, scan="bluegum", flute=.05,
     upper=dict(colour="#cfc7b6", above=.13))
tree("blue gum", "Eucalyptus globulus", "eucalyptus", 38, 8.0, .8, "#66784f", "#87794f", ("#a08a70", "#5e4d3a"), ("Eucalyptus regnans", "Eucalyptus grandis", "Eucalyptus saligna", "Eucalyptus obliqua", "Eucalyptus pilularis", "Eucalyptus delegatensis", "Eucalyptus diversicolor", "Corymbia maculata", "Corymbia citriodora"),
     base=.46, leader=.6, uneven=.75, climb=.32, wild=.2, crown=[(0, .35), (.2, .68), (.45, .93), (.68, 1), (.85, .78), (.95, .45), (1, .1)], tufts=36, gather=.6, sprays=2600,
     spray=1.5, hang_sprays=.6, lift=0, loose=.55, shape="~gum", wide=1.05, sickle=.45, long=.23, open=.75, hang=1.1, stalk=.15, twigs=T(8, .46, .45, up=-.2), skin=4, gloss=.5,
     through=.22, limbs=8, fill=.62, thick=.0034, scan="bluegum", flute=.05, upper=dict(colour="#d4c8b0", above=.1))
tree("snow gum", "Eucalyptus pauciflora", "eucalyptus", 9, 5.2, .27, "#687c50", "#8a7052", ("#cbc7bb", "#8b887f"), ("Eucalyptus socialis", "Eucalyptus dumosa", "Eucalyptus gracilis", "Eucalyptus oleosa", "Eucalyptus coccifera", "Eucalyptus gunnii*", "Eucalyptus incrassata", "Eucalyptus albens"),
     base=.22, stems=4, splay=.62, leader=.05, uneven=.75, climb=.15, wild=.32, crook=.05, crown=[(0, .35), (.25, .75), (.5, 1), (.72, .95), (.9, .58), (1, .1)], tufts=30, gather=.6,
     sprays=1900, spray=.85, hang_sprays=.25, shape="~snow gum", wide=1.0, sickle=.3, long=.115, open=.85, hang=1.0, stalk=.15, twigs=T(7, .44, .45), skin=4, gloss=.5, through=.22,
     hollow=.45, limbs=6, fill=.62, thick=.0032, scan="sycamore", flute=.06)
tree("coast sheoak", "Casuarina equisetifolia", "pine", 17, 4.8, .24, "#64785a", "#6f6250", ("#82756c", "#43382f"), ("Casuarina *", "Allocasuarina *", "Tamarix *", "Exocarpos *"),
     base=.18, leader=.82, uneven=.7, climb=.3, wild=.22, crown=TALL, sprays=2500, spray=1.0, hang_sprays=.9, lift=0, loose=.5, long=.34, open=.5, hang=.75,
     scale=dict(wide=.0065, side=(12,), angle=.2, less=.88, deep=.12), twigs=T(9, .46, .28, up=-.2), through=.3, tufts=52, gather=.42, scan="camphor", flute=.08)

# ------------------------------------------------------------------------------------------------------------ needles and scales

SPRUCE = dict(many=150, long=.13, wide=.013, open=.95, twig=.012, bare=0)
BOUGH = dict(many=170, low=-.32, high=.55, sag=.22, tip=.26, hang=.42)
FLAT = T(16, .46, .52, sub=3, bare=.05, clear=0, shape=.2, deep=.12, angle=.95)
tree("Norway spruce", "Picea abies", "spruce", 28, 6.8, .36, "#4b6a3f", "#8a5c36", ("#8c6e5a", "#4c382b"), ("Picea orientalis", "Picea obovata", "Picea omorika", "Picea sitchensis", "Picea rubens", "Picea *"),
     form="spire", base=.05, sprays=2800, spray=1.4, breadth=.46, bough=dict(many=190, low=-.3, high=.45, sag=.28, tip=.36, hang=.78, bare=.04, tipward=.95, lost=.04), long=.16,
     open=.42, hang=.05, thick=.0032, needle=SPRUCE, twigs=T(12, .5, .62, sub=1, bare=.05, clear=0, shape=.45, deep=.08, angle=.55, droop=.6), through=.2,
     crown=[(0, .8), (.07, 1), (.2, .94), (.4, .79), (.65, .55), (.85, .28), (.95, .12), (1, .02)], scan="plane", uneven=.25)
tree("white spruce", "Picea glauca", "spruce", 20, 4.3, .26, "#567050", "#8c7758", ("#968e86", "#574d46"), ("Picea mariana", "Picea engelmannii*", "Picea schrenkiana*", "Abies lasiocarpa*", "Abies sibirica"),
     form="spire", base=.04, sprays=2800, spray=1.05, breadth=.46,
     bough=dict(many=210, low=-.12, high=.5, sag=.12, tip=.24, hang=.1, up=.2, dish=.04, bare=.04, tipward=.95, lost=.03, thick=.006), long=.13, open=.42, hang=-.05, thick=.0032,
     needle=dict(many=150, long=.135, wide=.011, open=1.05, twig=.012, bare=0), twigs=T(13, .38, .62, sub=1, bare=.05, clear=0, shape=.4, deep=.2, angle=.8, droop=.2, up=.3),
     through=.2, crown=[(0, .8), (.06, 1), (.2, .92), (.4, .74), (.65, .48), (.85, .24), (.95, .11), (1, .02)], scan="plane", uneven=.2)
tree("Colorado blue spruce", "Picea pungens", "spruce", 18, 4.4, .26, "#50665a", "#94704c", ("#8d8581", "#4c4340"), ("Abies concolor", "Picea pungens*"),
     form="spire", base=.02, sprays=2800, spray=1.15, breadth=.48,
     bough=dict(many=200, low=-.1, high=.6, sag=.1, tip=.2, hang=.06, up=.12, dish=.03, whorl=30, crowd=.8, bare=.05, tipward=.8, lost=.03, thick=.008), long=.15, open=.45, hang=-.15,
     thick=.004, needle=dict(many=130, long=.19, wide=.012, open=1.3, twig=.014, bare=0, young=.45),
     twigs=T(11, .42, .62, sub=1, bare=.05, clear=0, shape=.3, deep=.25, angle=.8, droop=.25), through=.15,
     crown=[(0, .8), (.06, 1), (.2, .9), (.4, .68), (.65, .4), (.85, .17), (.95, .07), (1, .02)], scan="camphor", uneven=.25)
tree("silver fir", "Abies alba", "spruce", 26, 5.4, .36, "#3b5a3b", "#766a58", ("#8f8b84", "#5c5751"), ("Abies balsamea", "Abies nordmanniana*", "Abies *", "Tsuga *"),
     form="spire", base=.06, sprays=2800, spray=1.35, breadth=.5,
     bough=dict(many=230, low=-.14, high=.45, sag=.16, tip=.18, hang=.12, up=.06, dish=-.05, whorl=42, rough=.25, bare=.05, tipward=.9, lost=.06),
     crown=[(0, .75), (.08, 1), (.25, .93), (.5, .72), (.75, .44), (.9, .2), (1, .02)], long=.15, open=.6, hang=0, thick=.005,
     needle=dict(many=90, long=.17, wide=.02, open=1.25, lie="flat", twig=.012),
     twigs=T(12, .46, .6, sub=1, bare=.05, clear=0, shape=.2, deep=.02, angle=.85, flat=.95, stray=.1, droop=.35), through=.2, scan="maple", flute=.03, uneven=.45, flare=.4)
tree("Douglas fir", "Pseudotsuga menziesii", "spruce", 38, 7.6, .62, "#4a6a47", "#7f6a50", ("#85746a", "#40302a"), ("Pseudotsuga *", "Tsuga heterophylla", "Tsuga mertensiana", "Abies grandis", "Abies amabilis", "Abies procera", "Keteleeria *"),
     form="spire", base=.14, uneven=.65, sprays=2800, spray=1.75, breadth=.46,
     bough=dict(many=105, low=-.2, high=.4, sag=.22, tip=.34, hang=.45, dish=-.06, rough=.2, lost=.15, bare=.06, tipward=.95, thick=.013), long=.17, open=.42, hang=.15, thick=.003,
     needle=dict(many=130, long=.16, wide=.012, open=1.2, twig=.011), twigs=T(13, .42, .62, sub=1, bare=.05, clear=0, shape=.35, deep=.1, angle=.75, droop=.75), through=.2,
     crown=[(0, .6), (.08, .95), (.2, 1), (.45, .82), (.7, .58), (.88, .34), (1, .05)], scan="camphor", flute=.09, flare=.42, broad=2.2, stretch=1.7)
tree("Scots pine", "Pinus sylvestris", "pine", 22, 5.3, .32, "#70815f", "#86694f", ("#8d7a6b", "#41332c"), ("Pinus densiflora", "Pinus resinosa", "Pinus thunbergii", "Pinus tabuliformis", "Pinus mugo*", "Pinus uncinata", "Pinus banksiana", "Pinus luchuensis"),
     base=.46, leader=.45, uneven=.8, climb=.14, wild=.36, crook=.022, sprays=1550, spray=.85, loose=.7, lift=.5, tufts=24, gather=.68, flat=.9, leafy=3, flat_spread=.45,
     crown=[(0, .25), (.2, .55), (.45, .85), (.7, 1), (.88, .96), (.97, .7), (1, .4)], long=.20, open=.7, hang=-.15, thick=.006,
     needle=dict(many=90, long=.38, wide=.008, open=1.15, lie="tuft", bare=.08, twig=.014, droop=.03),
     twigs=T(7, .38, .9, sub=1, bare=.6, clear=.35, end=3, up=.5, angle=.75, **{"from": .45}), through=.2, limbs=9, scan="pine", upper=dict(colour="#c08350", above=.36), heads=.5,
     flare=.35, elbow=.45)
tree("pitch pine", "Pinus rigida", "pine", 16, 4.5, .24, "#50633b", "#6b5440", ("#776b62", "#2e2724"), ("Pinus serotina", "Pinus pungens", "Pinus echinata", "Pinus virginiana"),
     base=.24, leader=.82, uneven=.85, climb=.04, wild=.38, crook=.04, sprays=2800, spray=.45, loose=.8, lift=.6, tufts=95, gather=.8,
     crown=[(0, .6), (.12, .92), (.32, 1), (.6, .82), (.82, .55), (.94, .32), (1, .08)], long=.22, open=.7, hang=-.1, thick=.006,
     needle=dict(many=115, long=.44, wide=.008, open=1.5, lie="tuft", bare=.4, twig=.02), twigs=T(7, .42, .9, sub=1, bare=.65, clear=.5, end=2, up=.4), through=.2, droop=.09,
     tips_up=.18, scan="pine", leafy=2)
tree("Aleppo pine", "Pinus halepensis", "pine", 14, 5.8, .28, "#707c4a", "#a09685", ("#8d8078", "#463a34"), ("Pinus brutia*", "Pinus pinaster", "Pinus radiata", "Pinus canariensis", "Pinus sabiniana", "Pinus roxburghii"),
     base=.24, leader=.35, uneven=.65, climb=.3, wild=.28, crook=.03, sprays=2500, spray=.85, loose=.7, lift=.4, tufts=42, gather=.55,
     crown=[(0, .5), (.12, .82), (.35, 1), (.6, .97), (.8, .8), (.92, .56), (1, .2)], long=.22, open=.7, hang=-.05, thick=.0045,
     needle=dict(many=110, long=.42, wide=.0045, open=1.25, lie="tuft", bare=.5, twig=.009, droop=.2),
     twigs=T(8, .42, .9, sub=1, bare=.6, clear=.4, end=2, droop=.6, crook=.2, angle=.7, **{"from": .3}), through=.25, limbs=7, droop=.1, lean=.05, scan="pine", heads=.25, flat=.55,
     leafy=3)
tree("stone pine", "Pinus pinea", "umbrella", 17, 7.4, .36, "#5e7545", "#8d6f52", ("#80604f", "#241813"), ("Pinus pinea*", "Pinus nigra pallasiana", "Pinus heldreichii"),
     base=.45, leader=.02, uneven=.6, climb=.3, wild=.26, layer=.1, crown=[(0, 0), (.42, 0), (.46, .5), (.54, .86), (.63, 1), (.78, .92), (.9, .66), (.97, .36), (1, .12)], sprays=2500,
     spray=.95, loose=.65, lift=.95, long=.22, open=.7, hang=-.2, thick=.006, needle=dict(many=130, long=.54, wide=.006, open=1.15, lie="tuft", bare=.4, twig=.013),
     twigs=T(9, .42, .9, sub=1, bare=.55, clear=.4, end=2), skin=2, through=.2, fork=.85, limbs=6, crook=.026, lean=.11, tufts=58, gather=.64, scan="pine", hollow=.34, heads=.25, leafy=2.5,
     stretch=1.7, broad=1.2, elbow=.6, spokes=[5, .92, .6, .32])
tree("ponderosa pine", "Pinus ponderosa", "pine", 30, 6.4, .48, "#66774f", "#745844", ("#b08468", "#2c1f1a"), ("Pinus jeffreyi", "Pinus nigra*", "Pinus taeda", "Pinus palustris", "Pinus elliottii*", "Pinus massoniana", "Pinus kesiya*", "Pinus merkusii", "Pinus caribaea*", "Pinus oocarpa", "Pinus *"),
     base=.22, leader=.94, uneven=.5, climb=.0, wild=.2, sprays=2800, spray=1.1, loose=.7, lift=.5, tufts=120, gather=.72, flat=.9, leafy=3,
     crown=[(0, .6), (.12, .88), (.3, 1), (.55, .92), (.78, .7), (.92, .42), (1, .12)], long=.27, open=.75, hang=-.05, thick=.006,
     needle=dict(many=170, long=.62, wide=.0052, open=1.5, lie="tuft", bare=.6, twig=.012, droop=.12), twigs=T(6, .40, 1.0, sub=1, bare=.7, clear=.55, end=1), skin=2, through=.2,
     droop=.05, tips_up=.3, taper=1.35, lean=.012, scan="pine", broad=1.4, stretch=1.6)
tree("eastern white pine", "Pinus strobus", "pine", 29, 7.4, .40, "#5f7455", "#7c6e58", ("#6a6058", "#28221d"), ("Pinus wallichiana", "Pinus monticola", "Pinus lambertiana", "Pinus koraiensis", "Pinus armandii", "Pinus cembra*", "Pinus sibirica", "Pinus parviflora", "Pinus flexilis", "Pinus albicaulis"),
     base=.18, leader=.95, uneven=.8, climb=.2, wild=.18, sprays=2800, spray=1.1, loose=.55, lift=.35, tufts=80, gather=.62, flat=1.2, flat_spread=.35, layer=.15,
     crown=[(0, .6), (.12, .9), (.35, 1), (.6, .88), (.82, .62), (.94, .36), (1, .08)], long=.20, open=.7, hang=0, thick=.006,
     needle=dict(many=130, long=.52, wide=.0052, open=1.0, lie="tuft", bare=.45, twig=.011, droop=.14), twigs=T(10, .42, .75, sub=1, bare=.55, clear=.4, end=2), through=.25,
     taper=1.25, lean=.015, tips_up=.24, scan="pine", broad=.75, stretch=1.6, flare=.32, flute=.05)
tree("lodgepole pine", "Pinus contorta", "pine", 18, 3.4, .18, "#5a6b3b", "#8a6c4c", ("#6e5d52", "#2a201c"), ("Pinus contorta*", "Pinus clausa", "Pinus attenuata"),
     base=.13, leader=.97, uneven=.5, climb=.3, wild=.2, sprays=2000, spray=.8, loose=.65, lift=.65, crown=[(0, .7), (.1, .95), (.25, 1), (.5, .78), (.75, .5), (.92, .26), (1, .06)],
     long=.34, open=.7, hang=-.15, thick=.007, needle=dict(many=260, long=.19, wide=.0052, open=1.25, lie="tuft", bare=.04, twig=.014, droop=.02),
     twigs=T(5, .5, .7, sub=1, bare=.35, clear=.05, end=1, up=.6, angle=.7), through=.2, tips_up=.35, lean=.012, tufts=70, gather=.65, scan="plane", broad=.7, stretch=.8)
# one that beetles or a fire killed years ago and that still stands: silver wood with its bark gone, broken boughs, a few dead twigs left on them
tree("standing dead conifer", "Pinus contorta snag", "pine", 16, 2.4, .17, "#8d867b", "#8d867b", ("#a9a297", "#6d665d"), (),
     form="spire", base=.06, uneven=.95, sprays=420, spray=.75, breadth=.6, crown=[(0, .7), (.15, 1), (.4, .85), (.7, .55), (.9, .28), (1, .06)],
     bough=dict(many=95, low=-.25, high=.25, sag=.12, tip=.05, hang=.35, lost=.45, thick=.016, bare=.35, tipward=.6, rough=.8), long=.2, open=.6, hang=0, thick=.004,
     needle=dict(many=3, long=.05, wide=.004, open=.8, bare=.3, twig=.013), twigs=T(9, .5, .8, sub=2, bare=.1, clear=0, crook=.3, angle=.9, vary=.5), through=0,
     lean=.03, crook=.012, scan="cedar", flute=.10, flare=.3, gloss=.05)
tree("European larch", "Larix decidua", "spruce", 25, 5.4, .34, "#6d8647", "#a08a5e", ("#94867b", "#4a3a31"), ("Larix *", "Pseudolarix *"),
     form="spire", base=.12, uneven=.6, sprays=2800, spray=1.1, breadth=.46, bough=dict(many=130, low=-.2, high=.5, sag=.2, tip=.32, hang=.52, up=.1, lost=.1, thick=.012), long=.15,
     open=.6, hang=.35, thick=.0045, needle=dict(many=140, long=.21, wide=.009, lie="bunch", bunches=5, twig=.013),
     twigs=T(13, .5, .58, sub=2, bare=.05, clear=0, shape=.25, up=-.1, droop=.8), through=.55, autumn=("#c9952f", "#c98a28", "#d3a640"), lean=.015, crook=.008, scan="pine")
tree("bald cypress", "Taxodium distichum", "spruce", 24, 6.4, .5, "#6b8547", "#8a6c50", ("#8f7e72", "#4f4037"), ("Taxodium *", "Metasequoia *", "Glyptostrobus *"),
     form="spire", base=.14, uneven=.6, sprays=2800, spray=1.2, breadth=.46, crown=[(0, .62), (.1, .9), (.28, 1), (.55, .9), (.78, .68), (.93, .44), (1, .2)],
     bough=dict(many=105, low=.1, high=.6, sag=.3, tip=.02, hang=.24, up=.16, dish=-.06, lost=.08, thick=.013), long=.13, open=.95, hang=.2, thick=.0045,
     needle=dict(many=76, long=.14, wide=.017, open=1.15, lie="flat", twig=.007, taper=.4, sag=.12), twigs=T(12, .46, .38, sub=2, bare=.1, clear=.05, deep=.15, droop=.8), through=.5,
     autumn=("#a8622f", "#96502a", "#b5783a"), lean=.015, crook=.01, scan="cedar", flute=.13, flare=1.25, taper=1.2)
tree("Italian cypress", "Cupressus sempervirens", "cypress", 15, 1.25, .17, "#536b45", "#5d4a36", ("#7a6d61", "#38302a"), ("Cupressus sempervirens*", "Callitris *", "Juniperus chinensis*"),
     form="column", sprays=2800, base=.045, spray=.72, breadth=.38, skin_share=.92, core=.2, uneven=.12, crown=[(0, .35), (.05, .72), (.22, 1), (.55, .88), (.8, .5), (.93, .17), (1, .01)], long=.22, open=.34,
     hang=-.4, scale=dict(wide=.015, side=(12, 5), angle=.40, round=True, blunt=.85), twigs=T(10, .42, .45, bare=.1, angle=.24, up=.3), through=.15, fan=.08, lean=.008, crook=.005, scan="cedar", limbs=80)
tree("Monterey cypress", "Cupressus macrocarpa", "cypress", 17, 7.0, .50, "#567340", "#7a5c40", ("#8a7c70", "#483d35"), ("Cupressus lusitanica", "Cupressus arizonica*", "Cupressus *", "Austrocedrus *", "Widdringtonia *", "Dacrydium *", "Taxus *", "Torreya *"),
     base=.14, leader=.15, uneven=.55, climb=.36, wild=.24, sprays=2700, spray=1.0, layer=.35, lift=.4,
     crown=[(0, .5), (.12, .72), (.35, .88), (.6, 1), (.8, .98), (.92, .82), (1, .5)], tufts=55, gather=.35, flat=1.2, long=.20, open=.55, hang=-.45,
     scale=dict(wide=.01, side=(12, 5), angle=.6, deep=.9), twigs=T(10, .45, .42, bare=.1, clear=.05, droop=.1, flat=.15, up=.4), through=.15, scan="cypress", heads=.06, flare=.4)
tree("Japanese cedar", "Cryptomeria japonica", "spruce", 27, 4.9, .45, "#5a7046", "#74753f", ("#8a7265", "#45362e"), ("Cryptomeria *", "Cunninghamia *", "Chamaecyparis *", "Sequoia *", "Thuja *", "Calocedrus *", "Sciadopitys *", "Fitzroya *"),
     form="spire", base=.12, uneven=.5, crown=[(0, .68), (.08, .93), (.22, 1), (.5, .82), (.76, .54), (.92, .28), (1, .07)], sprays=2800, spray=1.15, breadth=.46,
     bough=dict(many=130, low=-.12, high=.65, sag=.26, tip=.3, hang=.34, up=.22, dish=-.15), long=.20, open=.6, hang=.05, thick=.006,
     needle=dict(many=150, long=.085, wide=.017, open=.68, twig=.013, droop=-.12), twigs=T(12, .46, .45, sub=2, bare=.05, clear=0, shape=.35, deep=.4, droop=.75), through=.2,
     lean=.012, crook=.006, taper=1.25, flare=.8, scan="cedar")
tree("giant sequoia", "Sequoiadendron giganteum", "spruce", 68, 10.2, 2.5, "#64794f", "#7d6a4a", ("#6b4836", "#26160f"), ("Sequoiadendron *", "Sequoia sempervirens"),
     base=.5, leader=.98, limbs=28, uneven=.9, climb=.10, wild=.2, onward=.4, droop=.05, tips_up=.28, clouds=dict(many=34, size=.38, near=.4, flat=.8), tip=.07,
     crown=[(0, .45), (.1, .7), (.35, .92), (.65, 1), (.85, .95), (.95, .8), (1, .5)], sprays=2800, spray=1.9, breadth=.5, lift=.25, taper=2.3, flare=.75, flute=.13, scan="willow_old", broad=1.5,
     long=.34, open=.55, hang=0, thick=.006, scale=dict(wide=.0068, side=(20, 8), angle=.40, round=True, rough=.5), twigs=T(14, .44, .5, sub=1, bare=0, clear=0, deep=.35, flat=.25, crook=.05),
     through=.15, lean=.01, crook=.004, elbow=.1, hang_sprays=.8, stretch=3.4)
tree("eastern redcedar", "Juniperus virginiana", "juniper", 9, 2.5, .17, "#647647", "#735338", ("#8c7c6b", "#4a392d"), ("Juniperus scopulorum", "Juniperus *", "Thuja occidentalis", "Platycladus *"),
     form="column", base=.04, uneven=1.0, crown=[(0, .7), (.1, 1), (.28, .98), (.5, .74), (.7, .46), (.86, .2), (1, .02)], sprays=1300, spray=.8, breadth=.42, fan=.95, long=.2,
     open=.5, hang=-.15, scale=dict(wide=.014, side=(11, 6)), twigs=T(10, .42, .42, bare=.1, angle=.55), through=.15, scan="cedar", flute=.07)
# short stiff needles all along the shoots, a round low head and dark scaly wood
tree("two-needle pinyon", "Pinus edulis", "pine", 7, 3.1, .19, "#6c7a50", "#7d6a55", ("#7c6455", "#33281f"), ("Pinus edulis", "Pinus monophylla", "Pinus cembroides*", "Pinus quadrifolia", "Pinus nelsonii"),
     base=.10, leader=.55, uneven=.55, climb=.2, wild=.32, crook=.05, sprays=2500, spray=.46, loose=.8, lift=.45, tufts=46, gather=.45, crown=DOME, long=.10, open=.8, hang=-.15, thick=.0045,
     needle=dict(many=300, long=.115, wide=.006, open=.85, bare=.12, twig=.012), twigs=T(8, .42, .62, sub=1, bare=.22, clear=.1, up=.3), through=.15, scan="pine", heads=.25, flute=.08, elbow=.4)
tree("Utah juniper", "Juniperus osteosperma", "juniper", 5, 2.6, .20, "#747a4e", "#7a5c42", ("#a79a86", "#65503f"), ("Juniperus monosperma", "Juniperus occidentalis", "Juniperus ashei", "Juniperus pinchotii", "Juniperus deppeana", "Juniperus excelsa", "Juniperus californica", "Juniperus phoenicea", "Juniperus turbinata", "Juniperus thurifera", "Juniperus oxycedrus"),
     base=.08, stems=3, splay=.5, leader=.05, uneven=.7, climb=.25, wild=.3, crook=.05, crown=DOME, sprays=2600, spray=.42, long=.17, open=.5, hang=-.15,
     scale=dict(wide=.024, side=(8, 5), angle=.7), twigs=T(9, .45, .42, bare=.1), through=.15, scan="cedar", flute=.12, clouds=dict(many=26, size=.36, near=.45, flat=.95), lift=.55,
     loose=1.0)
tree("deodar cedar", "Cedrus deodara", "spruce", 24, 6.0, .42, "#5e7550", "#6b5d48", ("#857b70", "#352b24"), ("Cedrus *",),
     form="spire", base=.20, uneven=.6, sprays=2800, spray=1.35, breadth=.5, crown=[(0, .85), (.1, 1), (.3, .92), (.55, .68), (.8, .38), (.95, .14), (1, .03)],
     bough=dict(many=125, low=.08, high=.5, sag=.15, tip=-.20, hang=.52, dish=.04, lost=.06, tipward=.85, bare=.05), long=.14, open=.7, hang=.15, thick=.0045,
     needle=dict(many=190, long=.34, wide=.007, lie="bunch", bunches=6, twig=.013, droop=.14), twigs=T(14, .48, .6, sub=2, bare=0, clear=0, shape=.25, deep=.15, droop=1.3),
     through=.25, scan="furrowed", broad=1.2, stretch=.9)
tree("Norfolk Island pine", "Araucaria heterophylla", "spruce", 26, 4.4, .36, "#557045", "#5f6d3a", ("#7a7064", "#3c332a"), ("Araucaria cunninghamii", "Araucaria columnaris", "Wollemia *"),
     form="spire", base=.07, uneven=.12, sprays=2400, spray=1.3, breadth=.5, crown=[(0, .9), (.1, 1), (.4, .76), (.7, .44), (.92, .16), (1, .03)],
     bough=dict(many=105, whorl=21, low=.05, high=.5, sag=.08, tip=.22, hang=0, up=.07, dish=.14, splay=.95, lost=.02, tipward=1.0), long=.34, open=.85, hang=-.1, thick=.006,
     needle=dict(many=190, long=.042, wide=.016, open=.6, twig=.016), twigs=T(0, .42, .042, main=.8, bare=.05, clear=0, flat=.9, stray=.12, droop=.3), through=.2, scan="zelkova")
tree("Paraná pine", "Araucaria angustifolia", "umbrella", 26, 6.6, .52, "#4b6342", "#6d5b42", ("#77695c", "#352c26"), ("Araucaria *",),
     base=.7, leader=.93, uneven=.3, climb=0, wild=.12, crown=[(0, .7), (.2, .9), (.5, 1), (.8, .94), (.95, .72), (1, .4)], tufts=30, gather=.92, sprays=2300, spray=.75, loose=.95,
     lift=.5, leafy=3, long=.34, open=.7, hang=-.35, thick=.010, needle=dict(many=120, long=.13, wide=.026, open=.85, twig=.026), twigs=T(6, .42, .7, bare=.4, clear=.3, up=.4),
     through=.12, limbs=40, tips_up=.45, droop=0, clouds=dict(many=34, size=.2, near=.7, flat=.7, **{"from": .05}), scan="palm_ringed", flute=.02)

# ------------------------------------------------------------------------------------------------------------ palms and tree ferns

FEATHER = dict(leaflets=70, leaflet=.17, breadth=.42)
tree("coconut palm", "Cocos nucifera", "palm", 15, 4.2, .15, "#667d3c", "#a5a158", ("#857c70", "#4a4037"), ("Metroxylon *", "Elaeis *", "Attalea *", "Bactris *"),
     form="palm", scan="coconut", base=.72, leader=.80, lean=.22, flare=1.3, crook=.012, keep=.72, sprays=470, spray=1.0,
     frond=dict(leaflets=125, leaflet=.225, breadth=.165, angle=.80, bare=.18, vee=-.26, many=33, long=4.9, open=1.95, young=1.5, arch=.8, twist=1.4, dead=.07, hang=1.05, ruffle=.12, stem="#a5a158", withered="#9c8460", nuts=dict(many=8, each=12, size=.12, out=.75)),
     slim=.075, skin=3, stubs=26, booted=.02, flute=.005)
tree("date palm", "Phoenix dactylifera", "palm", 14, 3.6, .23, "#7b8763", "#a08e5c", ("#7d6650", "#38281d"), ("Phoenix sylvestris", "Phoenix *", "Butia *", "Jubaea *"),
     form="palm", base=.74, leader=.80, lean=.04, flare=.4, keep=.95, sprays=700, spray=1.0,
     frond=dict(leaflets=135, leaflet=.12, breadth=.34, angle=.9, bare=.14, many=60, long=3.9, open=2.15, young=1.45, arch=.65, dead=.06, hang=.12, vee=.42, ruffle=.12, stem="#a39a5e"),
     slim=.075, skin=2, stubs=90, booted=.13, scan="boots", flute=.005, stretch=1.2)
tree("Canary Island date palm", "Phoenix canariensis", "palm", 12, 4.6, .43, "#5f7440", "#a08e5c", ("#82766a", "#3a2f27"), ("Phoenix canariensis*",),
     form="palm", base=.66, leader=.74, lean=.02, flare=.3, keep=1.0, sprays=1000, spray=1.0,
     frond=dict(leaflets=215, leaflet=.115, breadth=.21, angle=.9, bare=.06, many=124, long=4.8, open=2.35, young=1.5, arch=.72, dead=.04, hang=.25, vee=.3, ruffle=.05, twist=.9, withered="#8f7a58", stem="#99a052"),
     slim=.075, skin=2, stubs=130, booted=.12, scan="boots", neck=[.42, 1.1], stretch=.5, flute=.005)
tree("royal palm", "Roystonea regia", "palm", 20, 4.1, .27, "#5c793f", "#7f9a45", ("#c2bdb0", "#a39e92"), ("Roystonea *", "Archontophoenix *", "Syagrus *", "Euterpe *", "Socratea *", "Iriartea *", "Dypsis *", "Areca *", "Caryota *", "Oenocarpus *", "Wodyetia *", "Ceroxylon *", "Rhopalostylis *"),
     form="palm", base=.78, leader=.86, lean=.01, flare=.5, keep=.62, bulge=.14, sprays=380, spray=1.0,
     frond=dict(leaflets=190, leaflet=.19, breadth=.27, angle=1.0, bare=.08, many=19, long=4.8, open=1.5, young=1.45, arch=.85, dead=.03, hang=.85, ruffle=.14, vee=.04, plumy=.24, deep=.7, stem="#8f9c5a"),
     slim=.075, skin=3, stubs=0, booted=.02, scan="palm_ringed", upper=dict(colour="#7d9a4c", above=.765, level=True), flute=.005)
tree("Mexican fan palm", "Washingtonia robusta", "palm", 21, 2.7, .21, "#6b8046", "#8f9055", ("#9a9082", "#56493d"), ("Washingtonia *", "Livistona *", "Copernicia *", "Trachycarpus *", "Chamaerops *", "Brahea *", "Pritchardia *"),
     form="palm", base=.82, leader=.93, lean=.03, flare=.7, keep=.62, sprays=130, spray=1.0,
     frond=dict(fan=True, many=88, long=2.75, held=.43, nods=.45, rolls=.8, keel=.8, leaflets=50, span=3.5, stalk=.06, tips=1.35, open=5.6, young=1.5, dead=.55, old=-1.45, short=.62, skirt=3.2, tucked=.2, stem="#7f9148", withered="#a08c6a", bends=.46, deep=3.4),
     skin=3, stubs=50, booted=.17, scan="palm_ringed", flute=.005)
tree("sugar palm", "Borassus flabellifer", "palm", 21, 2.75, .23, "#66803f", "#8c8a55", ("#625c57", "#292421"), ("Borassus *", "Corypha *", "Hyphaene *", "Bismarckia *"),
     form="palm", base=.757, leader=.874, lean=.03, flare=.9, keep=.72, bulge=.13, sprays=170, spray=1.0,
     frond=dict(fan="star", many=98, long=3.0, held=.48, nods=.95, leaflets=52, pleats=1.1, folds=.30, span=5.0, stalk=.07, tips=.22, open=2.75, young=1.5, dead=.24, old=-.70, short=.72, skirt=.6, stem="#a8904c", withered="#806f50", bends=.42, deep=2.6),
     skin=0, stubs=46, booted=.08, scan="palm_ringed", flute=.004)
tree("cabbage palm", "Sabal palmetto", "palm", 12, 2.5, .20, "#6f8356", "#a08e5c", ("#8f8378", "#4c4039"), ("Sabal *", "Mauritia *", "Cordyline *", "Yucca *", "Pandanus *", "Dracaena *"),
     form="palm", base=.70, leader=.82, lean=.04, flare=.4, keep=.95, sprays=150, spray=1.0,
     frond=dict(fan=True, many=50, long=2.3, leaflets=76, span=4.8, stalk=.45, tips=1.2, open=2.6, young=1.4, dead=.12, old=-1.15, short=.75, skirt=.5, stem="#838c55", withered="#94876f"),
     skin=0, stubs=90, booted=.35, scan="palm_ringed", flute=.005)
tree("tree fern", "Dicksonia antarctica", "palm", 5, 2.5, .18, "#64874c", "#5a4632", ("#5a4234", "#21140e"), ("Cyathea *", "Dicksonia *", "Sphaeropteris *", "Alsophila *", "Cibotium *"),
     form="palm", base=.60, leader=.74, lean=.05, flare=.8, keep=1.0, sprays=440, spray=1.0,
     frond=dict(many=40, long=2.7, open=1.85, young=1.25, arch=1.0, dead=.3, old=-1.3, short=.75, leaflets=38, leaflet=.19, hang=.2, vee=.02, angle=1.4, fern=15, pinna=.078, ends=[.05, .93], swell=.9, bare=.12, ruffle=.04, stem="#8c8a4c", withered="#87593a"),
     skin=0, stubs=70, booted=.35, scan="cedar", flute=.005)

# ------------------------------------------------------------------------------------------------------------ cousins
# Each is told as what sets it apart from a tree above. None takes something away: `autumn=None` is an evergreen.

# Tall bushes, and a tree in its first years: what stands lower than four metres, where a grown tree made small would have leaves like a moss (SMALL in photocopy/library.py)
BUSH = dict(leader=.05, uneven=.7, wild=.34, crook=.07, elbow=.35, fork=.5, loose=.8, tufts=40, gather=.4, crown=[(0, .45), (.25, .82), (.5, 1), (.72, .93), (.9, .62), (1, .25)], thick=.0022)
tree("grey willow", "Salix cinerea", "willow", 3.2, 1.9, .042, "#6f8558", "#7a6a48", ("#8a8274", "#4a4438"),
     ("Salix aurita", "Salix caprea", "Salix atrocinerea", "Salix boothii", "Salix bebbiana", "Salix geyeriana", "Salix planifolia", "Salix lemmonii", "Salix orestera", "Salix scouleriana", "Salix alaxensis", "Salix lasiolepis",
      "Salix phylicifolia", "Salix lapponum", "Salix caesia", "Salix purpurea", "Salix viminalis", "Salix salviifolia", "Salix caucasica", "Salix paraplesia", "Salix cathayana", "Salix sikkimensis", "Salix udensis", "Salix exigua",
      "Salix mucronata", "Salix hastata", "Alnus alnobetula", "Alnus viridis*", "Alnus maximowiczii", "Betula rotundifolia", "Hippophae *", "Elaeagnus *"),
     **BUSH | dict(base=.10, stems=9, splay=.50, climb=.5, sprays=1000, spray=.42, lift=.6, shape="~obovate", wide=.80, long=.062, open=.85, hang=.2, stalk=.12, curl=.10, twigs=T(4, .46, .55, up=.5), back="#a3ad94",
                   ribs=9, veins=.6, gloss=.2, autumn=("#b7a640", "#a08a35"), scan="camphor", fill=.30))
tree("hazel", "Corylus avellana", "shrub", 3.6, 2.1, .045, "#5f8438", "#7d6a4d", ("#8d7f6b", "#54493c"), ("Corylus *", "Viburnum *", "Cornus *", "Hamamelis *", "Rubus *", "Sambucus *", "Lonicera *", "Amelanchier *", "Fraxinus anomala", "Leucosidea *", "Coriaria *"),
     **BUSH | dict(base=.08, stems=10, splay=.42, climb=.55, sprays=950, spray=.46, lift=.12, shape="~elm", wide=1.55, long=.098, teeth=16, bite=.03, open=1.0, hang=.75, stalk=.14, ranks=2, twigs=T(4, .42, .62), ribs=7,
                   veins=.8, pleat=.006, gloss=.12, autumn=("#c9a73a", "#b98f35"), scan="camphor", fill=.3))
tree("hawthorn", "Crataegus monogyna", "shrub", 4.2, 2.2, .075, "#557538", "#6d5a48", ("#7b7063", "#36302a"), ("Crataegus *", "Prunus spinosa", "Prunus mahaleb", "Ribes *", "Rhamnus *", "Berberis *", "Rosa *", "Quercus ilicifolia", "Nothofagus pumilio", "Discaria *"),
     **BUSH | dict(base=.14, stems=3, splay=.36, climb=.30, sprays=1500, spray=.36, lift=.2, shape="~lobed", wide=1.6, long=.046, open=.95, hang=.4, stalk=.3, twigs=T(8, .36, .40, crook=.25), gloss=.3, crook=.09,
                   autumn=("#a8622c", "#b98a34"), scan="rough", fill=.55, flower=dict(colour="#f7f3ea", throat="#d9a7a0", petals=5, size=.10, many=16, share=.5, grow=.72, months=[4.9, 6.1])))
tree("sickle bush", "Dichrostachys cinerea", "olive", 3.0, 1.9, .045, "#74834f", "#7d6d5a", ("#867a69", "#3f372e"),
     ("Vachellia karroo", "Vachellia nilotica", "Vachellia farnesiana", "Vachellia caven", "Senegalia mellifera", "Senegalia senegal", "Mimosa tenuiflora", "Leucaena *", "Calliandra *", "Balanites *", "Boscia *", "Ziziphus *", "Combretum *"),
     **BUSH | dict(base=.12, stems=5, splay=.55, climb=.15, sprays=900, spray=.40, lift=.3, shape="~oval", long=.085, open=1.0, hang=.1, compound=dict(pairs=6, size=.40, twice=9, pinna=.2), twigs=T(6, .40, .5, crook=.3, bare=.15),
                   scan="furrowed", fill=.12, layer=.35, crook=.09))
tree("mastic", "Pistacia lentiscus", "shrub", 2.6, 1.8, .045, "#4f6b34", "#75553f", ("#857a6d", "#453c33"),
     ("Pistacia *", "Rhamnus alaternus", "Phillyrea *", "Myrtus *", "Arbutus *", "Viburnum tinus", "Erica *", "Leptospermum *", "Nerium *", "Searsia *", "Croton *", "Scalesia *", "Protea *", "Leucadendron *", "Coccoloba *", "Lithraea *", "Acacia longifolia*"),
     **BUSH | dict(base=.05, stems=8, splay=.62, climb=.2, sprays=1500, spray=.34, lift=.3, shape="~oval", long=.075, open=.9, hang=.1, compound=dict(pairs=4, size=.46), twigs=T(5, .4, .5, up=.2), gloss=.45, scan="camphor", fill=.62))
tree("young tree", "Tilia cordata sapling", "lime", 3.6, 1.05, .035, "#5f8a3f", "#75513f", ("#8a8372", "#4e483c"), (),
     base=.24, leader=.93, uneven=.75, climb=.35, wild=.26, crook=.035, crown=[(0, .5), (.18, .92), (.4, 1), (.65, .74), (.85, .42), (1, .08)], sprays=420, spray=.42, lift=.05, fill=.2, tufts=30, gather=.35, limbs=16,
     shape="~lime", wide=1.05, teeth=26, bite=.016, long=.085, open=1.0, hang=1.0, stalk=.4, ranks=2, twigs=T(5, .42, .6), autumn=YELLOW, ribs=7, veins=.6, gloss=.25, scan="camphor", thick=.0024)


def like(of: str, name: str, latin: str, look: str, h: float, r: float, trunk: float, colour: str, bark: tuple, stands_for: tuple = (), twig: str | None = None, **k) -> None:
    assert isinstance(stands_for, tuple), name
    base = SPECIES[of] | (dict(twig=c(twig)) if twig else {}) | k | dict(name=name, latin=latin, look=look, h=h, r=r, trunk=trunk, colour=c(colour), bark=bark, stands_for=list(stands_for))
    SPECIES[latin.lower().replace(" x ", " ").replace(" ", "-")] = {q: v for q, v in base.items() if v is not None}


# The columns of a formal garden: the shears keep them as tall as a gardener's ladder, widest near the grass, drawn in to a small round top, with a close skin.
like("cupressus-sempervirens", "clipped cypress", "Cupressus sempervirens clipped", "cypress", 3.6, .39, .045, "#4d6540", ("#7a6d61", "#38302a"), base=.012, uneven=.09, limbs=60, sprays=2800, spray=.145, cut=.03,
     crown=[(0, .76), (.03, .88), (.10, .97), (.18, 1), (.45, .95), (.70, .85), (.87, .73), (.94, .62), (.98, .45), (1, .2)], lean=.02)

# Trees that grew up in a wood: they raced each other for the light, so half their height is bare trunk and the crown is a narrow, ragged brush. CROWDED in
# photocopy/library.py says where they stand.
like("populus-angustifolia", "crowded cottonwood", "Populus angustifolia crowded", "cottonwood", 19, 2.7, .19, "#71874f", ("#9b968a", "#4d4238"), base=.33, leader=.86, uneven=.75, heads=.4, climb=.5, sprays=2100,
     tufts=52, gather=.42, limbs=9, lean=.045, crook=.02, crown=[(0, .3), (.1, .55), (.3, .85), (.55, 1), (.75, .92), (.9, .66), (1, .25)])
like("pinus-contorta", "crowded lodgepole pine", "Pinus contorta crowded", "pine", 20, 1.9, .14, "#5a6b3b", ("#6e5d52", "#2a201c"), base=.48, uneven=.7, sprays=1500, tufts=48, gather=.7, lean=.02,
     crown=[(0, .45), (.1, .75), (.3, 1), (.55, .9), (.78, .62), (.92, .34), (1, .08)])
like("fagus-sylvatica", "crowded beech", "Fagus sylvatica crowded", "oak", 27, 4.6, .36, "#4c7038", ("#8b8b82", "#5c5c53"), base=.46, leader=.6, uneven=.6, climb=.42, sprays=2300, limbs=8,
     crown=[(0, .3), (.12, .6), (.35, .92), (.6, 1), (.8, .88), (.93, .6), (1, .2)])

like("quercus-robur", "crowded oak", "Quercus robur crowded", "oak", 24, 4.7, .36, "#4d6a38", ("#7a766c", "#2f2b26"), base=.42, leader=.62, uneven=.7, climb=.42, limbs=7, sprays=1750, tufts=42, gather=.45, heads=.45, lean=.04,
     crown=[(0, .3), (.12, .6), (.35, .9), (.6, 1), (.8, .9), (.93, .62), (1, .22)])
like("quercus-rubra", "crowded red oak", "Quercus rubra crowded", "oak", 25, 4.3, .30, "#4e7443", ("#8f8d86", "#33302b"), base=.46, leader=.7, uneven=.65, climb=.42, limbs=8, sprays=1750, tufts=42, gather=.45, heads=.45, lean=.03,
     crown=[(0, .3), (.12, .6), (.35, .92), (.6, 1), (.8, .88), (.93, .58), (1, .2)])
like("acer-saccharum", "crowded maple", "Acer saccharum crowded", "oak", 25, 3.9, .28, "#4f7a40", ("#8d877c", "#443d35"), base=.48, leader=.75, uneven=.6, climb=.45, limbs=8, sprays=1750, tufts=42, gather=.45, heads=.45, lean=.02,
     crown=[(0, .35), (.12, .65), (.35, .95), (.6, 1), (.8, .84), (.93, .55), (1, .18)])
like("picea-abies", "crowded Norway spruce", "Picea abies crowded", "spruce", 30, 3.7, .26, "#4b6a3f", ("#8c6e5a", "#4c382b"), base=.34, sprays=2200, spray=1.2, uneven=.35,
     bough=SPECIES["picea-abies"]["bough"] | dict(many=130, dead=.8), crown=[(0, .5), (.12, .8), (.3, 1), (.5, .86), (.72, .58), (.88, .3), (.96, .13), (1, .02)])
like("pinus-sylvestris", "crowded Scots pine", "Pinus sylvestris crowded", "pine", 24, 2.9, .22, "#70815f", ("#8d7a6b", "#41332c"), base=.62, leader=.7, uneven=.8, sprays=1200, tufts=20, limbs=7)

PALE_OAK = ("#8f3f2c", "#a0552f", "#7c3a30")
# North America
like("quercus-virginiana", "coast live oak", "Quercus agrifolia", "oak", 13, 8.0, .48, "#435635", ("#7d766c", "#2b2622"), ("Quercus agrifolia*", "Quercus wislizeni*", "Quercus engelmannii"), base=.12,
     climb=.06, uneven=.55, teeth=None, bite=None, gloss=.6, shape="encina", wide=1.0, long=.055, crook=.06, crown=DOME, scan="camphor", flare=.5, fill=.52, spray=.85, curl=.4, fork=.5, limbs=5, broad=1.8,
     stretch=1.3, cup=.45)
like("quercus-robur", "blue oak", "Quercus douglasii", "oak", 11, 5.0, .26, "#667d68", ("#a8a398", "#5a554d"), ("Quercus lobata",), long=.075, spray=.7, autumn=("#a88a45", "#96733a"), base=.2, gloss=.12,
     elbow=.95, shape="~blue oak", wide=1.1, teeth=None, bite=None, stalk=.09, pleat=.006, fill=.42, tufts=48, gather=.55, climb=.2, leader=.12, limbs=5, crook=.07, tip=.024, sprays=2400)
like("quercus-robur", "white oak", "Quercus alba", "oak", 21, 10.8, .5, "#567541", ("#a6a196", "#5b564e"),
     ("Quercus macrocarpa", "Quercus stellata", "Quercus bicolor", "Quercus montana", "Quercus garryana", "Quercus gambelii"), shape="~white oak", wide=1.1, long=.155, spray=1.05, autumn=PALE_OAK,
     scan="camphor", stretch=1.8, base=.17, gloss=.14, hang=.65, pleat=.008, uneven=.4, climb=.1, tip=.024, heads=.12, fill=.52, teeth=None, bite=None)
like("acer-rubrum", "silver maple", "Acer saccharinum", "oak", 22, 8.0, .45, "#5b7d48", ("#918b80", "#49433b"), ("Acer freemanii", "Acer negundo"), leader=.12, base=.2, climb=(.75, .1), limbs=5, droop=.18,
     crown=[(0, .4), (.14, .7), (.4, .96), (.65, 1), (.83, .86), (.94, .6), (1, .2)], back="#849f73", shape="silver maple", long=.16, autumn=YELLOW, scan="willow_old", tufts=60, wave=.02, stem=c("#a59a6c"),
     hang=1.15, broad=.9, stretch=1.7, flute=.09, flare=.7, tip=.022, twigs=T(5, .42, .8, bare=.12, clear=0, stray=.18), wide=1.1)
like("tilia-europaea", "littleleaf linden", "Tilia cordata", "lime", 17, 5.0, .3, "#4a7139", ("#7b7870", "#3a3731"), ("Tilia japonica", "Tilia mongolica", "Tilia amurensis"), long=.08, spray=.85, uneven=.2,
     teeth=32, crown=[(0, .7), (.12, .96), (.3, 1), (.52, .9), (.74, .66), (.9, .38), (1, .06)], wide=1.24, bite=.011, lop=.05, twig="#75594a", twigs=T(8, .42, .5, stray=.18, crook=.2))
like("picea-abies", "Sitka spruce", "Picea sitchensis", "spruce", 34, 6.6, .62, "#506f5c", ("#7a6c67", "#40352f"), (), base=.1, spray=2.1,
     bough=dict(many=135, low=-.1, high=.45, sag=.2, tip=.26, hang=.32, up=.12, dish=.02, bare=.02, tipward=.85, lost=.04, thick=.009), scan="plane", flare=.8, flute=.06, uneven=.22, back="#8aa39a",
     crown=[(0, .85), (.07, 1), (.2, .95), (.4, .77), (.65, .5), (.85, .24), (.95, .1), (1, .02)], needle=dict(many=130, long=.14, wide=.012, open=1.2, twig=.014, bare=0),
     twigs=T(14, .5, .55, sub=2, bare=.02, clear=0, shape=.45, deep=.16, angle=.7, droop=.3), broad=1.4)
like("pseudotsuga-menziesii", "western hemlock", "Tsuga heterophylla", "spruce", 40, 6.4, .5, "#4d6d40", ("#786a5e", "#352b25"), ("Tsuga *",), spray=1.6,
     bough=dict(many=165, low=.05, high=.4, sag=.46, tip=-.02, hang=.3, dish=-.1, rough=.2, lost=.04, bare=.04, tipward=.9, thick=.008),
     needle=dict(many=80, long=.115, wide=.016, open=1.2, lie="flat", twig=.01, short=.45), flute=.12, twigs=T(15, .46, .55, sub=2, bare=.03, clear=0, shape=.4, deep=.08, angle=.8, droop=1.0), base=.28,
     uneven=.35, long=.12, nod=.09, crown=[(0, .7), (.1, 1), (.35, .8), (.65, .46), (.85, .2), (.95, .07), (1, .02)])
like("picea-glauca", "black spruce", "Picea mariana", "spruce", 10, 1.35, .085, "#4a6148", ("#837468", "#473b33"), (), sprays=1900, spray=.44, base=.2, uneven=.3, lean=.008,
     crown=[(0, .8), (.08, 1), (.3, .78), (.55, .52), (.75, .33), (.86, .3), (.92, .34), (.96, .2), (1, .03)],
     bough=dict(many=150, low=-.5, high=.3, sag=.16, tip=.32, hang=.12, up=.12, bare=.14, tipward=.75, lost=.22, thick=.007, dead=.45), long=.1,
     needle=dict(many=95, long=.115, wide=.013, open=1.1, twig=.014, bare=0))
like("pinus-halepensis", "Monterey pine", "Pinus radiata", "pine", 25, 6.8, .5, "#48693a", ("#6f645a", "#211914"), ("Pinus muricata", "Pinus attenuata", "Pinus patula"), base=.3, leader=.6, spray=.95,
     tufts=48, limbs=9, broad=2.5, stretch=2, twig="#6b543f", thick=.003, sprays=2800, long=.24, gather=.6, climb=.38,
     needle=dict(many=155, long=.52, wide=.0052, open=.95, lie="tuft", bare=.22, twig=.008, droop=.2), twigs=T(7, .42, .75, sub=1, bare=.45, clear=.12, end=3, droop=.4, crook=.12, angle=.7, **{"from": .25}),
     scan="camphor")
# Europe
like("betula-pendula", "downy birch", "Betula pubescens", "aspen", 14, 3.6, .14, "#5d7c40", ("#8f7d70", "#463a32"), ("Betula pubescens*", "Betula ermanii", "Betula alleghaniensis", "Betula neoalaskana"),
     strands=None, hang_sprays=.1, lift=.25, droop=.02, climb=.5, sprays=2100, spray=.7, base=.2, wide=1.42, long=.07, upper=dict(colour="#d9cec1", above=.04), leader=.6, wild=.26, crook=.055, shape="~ovate",
     teeth=15, bite=.02, fill=.22, tufts=55, gather=.45)
like("betula-pubescens", "mountain birch", "Betula pubescens czerepanovii", "aspen", 6.2, 2.4, .10, "#6d9043", ("#b9aea2", "#4a4039"),  # what forms the last woods of Lapland, and Iceland's
     stems=3, splay=.42, leader=.3, base=.32, climb=.36, uneven=.85, wild=.45, crook=.10, elbow=.7, crown=[(0, .5), (.2, .85), (.45, 1), (.7, .85), (.88, .55), (1, .2)], long=.045, spray=.46, sprays=1150, wide=1.25,
     fork=.5, limbs=4, tufts=34, gather=.55, fill=.2, teeth=9, bite=.045, upper=dict(colour="#ddd5ca", above=.05), autumn=("#d08a1e", "#c4641c", "#d9a52a"))
like("populus-deltoides", "black poplar", "Populus nigra", "cottonwood", 25, 9, .55, "#577b3d", ("#6b6358", "#1d1915"), ("Populus nigra", "Populus x canadensis", "Populus trichocarpa*"), wide=.95, long=.105,
     spray=.95, uneven=.5, climb=(.55, .05), droop=.14, leader=.2, limbs=6, scan="rough", broad=1.5, stretch=1.5, flute=.1, tips_up=.2, lean=.07, tip=.024,
     crown=[(0, .48), (.14, .8), (.38, 1), (.62, .98), (.82, .8), (.94, .5), (1, .15)], heads=.15)
like("fraxinus-excelsior", "rowan", "Sorbus aucuparia", "locust", 9, 3.1, .12, "#587c40", ("#8d8b83", "#55534d"), ("Sorbus *",), base=.15, climb=.6, uneven=.4, sprays=1250, spray=.62, shape="~lance",
     wide=1.45, teeth=14, bite=.03, long=.19, fill=.32, compound=dict(pairs=7, size=.27), scan="cherry", stretch=1.0, autumn=("#b5482a", "#c9752c", "#a33c2a"),
     flower=dict(ball=True, colour="#c8371a", size=.034, many=64, girth=.275, share=.05, grow=.68, months=(8, 11)), fork=.5, limbs=7)
tree("yew", "Taxus baccata", "spruce", 12, 5.4, .55, "#34502c", "#6a6a40", ("#7a6254", "#40302a"), ("Taxus *", "Cephalotaxus *", "Torreya *"), base=.098, leader=.45, uneven=.32, climb=.15, wild=.28, crook=.04,
     crown=DOME, sprays=2800, spray=.85, long=.13, open=.95, hang=-.05, thick=.0045, tufts=75, gather=.3, needle=dict(many=68, long=.165, wide=.02, open=1.15, lie="flat", twig=.01),
     twigs=T(11, .46, .42, sub=1, bare=.05, clear=0, droop=.55), through=.1, scan="zelkova", flute=.26, flare=.6, limbs=9, gloss=.55)
# East Asia
like("quercus-robur", "konara oak", "Quercus serrata", "oak", 16, 6.2, .27, "#577a40", ("#7a766d", "#2f2c27"),
     ("Quercus mongolica*", "Quercus acutissima", "Quercus variabilis", "Quercus aliena*", "Quercus dentata", "Quercus crispula"), shape="~konara", teeth=10, bite=.015, wide=.95, long=.115,
     autumn=("#a8622c", "#b57a34", "#8f4a28"), climb=.25, spray=.85, uneven=.45, stalk=.09, hang=.85, ribs=10, fill=.5, scan="ridged", broad=1.3, stretch=1.8,
     twigs=T(7, .42, .6, sub=0, end=7, vary=.2, crook=.2, flat=.25, stray=.28, rosette=.75, bare=.55, clear=.4))
like("fraxinus-pennsylvanica", "Chinese wingnut", "Pterocarya stenoptera", "oak", 22, 9.2, .48, "#4c7437", ("#9a9387", "#433c34"), ("Pterocarya *", "Cyclocarya *"),
     compound=dict(pairs=8, size=.3), long=.36, climb=.2, droop=.15, leader=.3, sprays=2300, spray=1.2, crown=DOME, scan="willow_old", broad=.8, stretch=1.2, flute=.13, flare=.9, wide=.82, teeth=18, bite=.005,
     fork=.6, crook=.04, flower=dict(colour="#9db45c", petals=2, size=.07, many=30, share=.1, grow=1.0, spike=True, girth=.045, wide=1.1, months=(5.3, 9.8), twigs=.45, plumb=True))
like("fraxinus-excelsior", "walnut", "Juglans regia", "oak", 17, 8.2, .42, "#5b7f41", ("#a19b8e", "#4c463c"), ("Juglans *", "Carya *"), base=.17, climb=.25, leader=.3, limbs=5, uneven=.7, crown=DOME, fill=.42, sprays=2100, spray=1.05,
     compound=dict(pairs=3, size=.42), long=.34, shape="~oval", wide=.95, teeth=None, bite=None, scan="camphor", broad=1.5, stretch=1.7, autumn=("#c2a23c", "#a58735"), tip=.024)
like("fraxinus-pennsylvanica", "pagoda tree", "Styphnolobium japonicum", "locust", 17, 7.4, .36, "#4f7739", ("#86806f", "#3c372e"), ("Styphnolobium *", "Maackia *"),
     compound=dict(pairs=6, size=.185, angle=1.25, arch=.42), shape="~oval", wide=.92, teeth=None, bite=None, long=.215, crown=ROUND, leader=.2, twig="#5d7045", tufts=60, gather=.4, stretch=1.3, hang=.6,
     fill=.31, cup=.12, twigs=T(3, .4, .6, vary=.1))
like("pinus-sylvestris", "Japanese black pine", "Pinus thunbergii", "pine", 14, 5.2, .32, "#506b3c", ("#544d46", "#171412"), ("Pinus thunbergii", "Pinus luchuensis", "Pinus tabuliformis"), upper=None, base=.3,
     crook=.08, wild=.5, lean=.1, sprays=1800, spray=.72, tufts=34, elbow=.7, crown=[(0, .45), (.12, .85), (.35, 1), (.6, .86), (.82, .58), (.94, .34), (1, .12)], leader=.6, uneven=.75, heads=.25, gather=.68,
     flat=.7, climb=.08, lift=.6, needle=dict(many=110, long=.5, wide=.0095, open=.95, lie="tuft", bare=.3, twig=.014, droop=.02), twig="#8f7656",
     twigs=T(5, .4, .95, sub=1, bare=.62, clear=.4, end=3, up=.7, angle=.75, **{"from": .45}), broad=.8, scan="pine_grey", layer=.5)
like("taxodium-distichum", "dawn redwood", "Metasequoia glyptostroboides", "spruce", 27, 5.4, .45, "#6c9a50", ("#9c6c52", "#5a3a2c"), ("Metasequoia *",), base=.13, uneven=.35,
     crown=[(0, .8), (.1, 1), (.3, .92), (.55, .7), (.78, .42), (.92, .19), (1, .04)], bough=dict(many=150, low=.1, high=.75, sag=.16, tip=.1, hang=.34, up=.1, dish=-.08, lost=.04, thick=.011),
     autumn=("#b5713a", "#a55c34", "#c08a4c"), flare=1.0, taper=.85, needle=dict(many=52, long=.2, wide=.02, open=1.2, lie="flat", twig=.007, taper=.25, sag=.18), flute=.2)
like("cryptomeria-japonica", "Chinese fir", "Cunninghamia lanceolata", "spruce", 22, 4.2, .3, "#567548", ("#8b6f5e", "#4a372c"), ("Cunninghamia *", "Araucaria angustifolia"),
     needle=dict(many=96, long=.15, wide=.024, open=1.0, lie="flat", twig=.011), bough=dict(many=95, low=-.1, high=.55, sag=.25, tip=.2, hang=.3, up=.1, lost=.1, thick=.012), uneven=.35, base=.22)
# The south
like("fagus-sylvatica", "mountain beech", "Fuscospora cliffortioides", "oak", 16, 4.8, .3, "#465a36", ("#6b665d", "#2b2824"), ("Fuscospora *", "Lophozonia *", "Nothofagus solandri*"), autumn=None,
     shape="~ovate", wide=.95, long=.018, spray=.5, layer=.8, uneven=.5, scan="camphor", twigs=T(13, .4, .34, flat=.9), pleat=None, veins=None, gloss=.45, tufts=110, gather=.4, flat=.45, twig="#5a4a3e",
     cup=.5, fill=.6, stalk=.08)
like("fagus-sylvatica", "coihue", "Nothofagus dombeyi", "oak", 32, 8.0, .75, "#4b6437", ("#5b5955", "#2a2623"), ("Nothofagus betuloides", "Nothofagus *"), autumn=None, shape="~beech", teeth=11, bite=.018,
     wide=.68, long=.034, spray=.95, layer=.55, uneven=.45, scan="camphor", twigs=T(13, .4, .42, flat=.9, crook=.2, stray=.18), pleat=None, base=.25, leader=.35, tufts=120, gather=.28, flat=.45, stalk=.06,
     gloss=.55, cup=.15, climb=.36, limbs=8, tip=.022, broad=1.6, stretch=1.2, flare=.4)
like("fagus-sylvatica", "Antarctic beech", "Nothofagus antarctica", "oak", 8.5, 4.4, .22, "#5a7a3d", ("#7f776d", "#28221e"), ("Nothofagus pumilio", "Nothofagus obliqua"),
     autumn=("#b4532a", "#c07a2c", "#97402a"), shape="~nire", teeth=None, bite=None, long=.034, spray=.6, layer=.55, uneven=.6, crook=.11, wild=.34, scan="willow_old", lean=.05, tufts=75, gather=.4, fill=.38,
     wide=.95, wave=.2, pleat=.012, ribs=6, hang=.55, leader=.12, fork=.45, limbs=5, elbow=.9, sprays=2300, tip=.022, broad=.9, stretch=1.1, twigs=T(8, .42, .6, flat=.75, crook=.28, bare=.15))
like("eucalyptus-globulus", "spotted gum", "Corymbia maculata", "eucalyptus", 33, 7.6, .55, "#748a50", ("#c4bca6", "#857a74"), ("Corymbia citriodora*", "Corymbia *"), upper=None, scan="plane_flaking", skin=4,
     base=.5, long=.23, climb=.45, fill=.3, wide=.95, sickle=.22, hang=1.45, twig="#75634f", thick=.0028, twigs=T(9, .42, .5, up=-.25, crook=.22, bare=.3), uneven=.8, tufts=58, gather=.6, sprays=2100, broad=1.4)
like("ficus-microcarpa", "brush box", "Lophostemon confertus", "fig", 15, 5.6, .38, "#466c36", ("#8c7566", "#45362d"), ("Lophostemon *", "Syncarpia *", "Tristaniopsis *"), long=.14, flute=.05, flare=.3,
     crown=DOME, scan="cypress", base=.24, limbs=6, stem=c("#a9a25c"), stretch=1.5, upper=dict(colour="#c09a7c", above=.28), veins=.3, stalk=.16, fill=.55, fork=.6, tip=.022,
     twigs=T(7, .42, .6, sub=0, end=7, rosette=.85, bare=.55, clear=.4))
# Hot lands
like("ficus-microcarpa", "sycamore fig", "Ficus sycomorus", "oak", 14, 9.8, .95, "#557740", ("#c6b07c", "#8f7a4c"), ("Ficus sur", "Ficus vallis-choudae", "Ficus platyphylla", "Ficus carica*"),
     shape="~sycomore", long=.12, base=.14, leader=.08, climb=.08, crook=.05, gloss=.25, limbs=5, sprays=2500, scan="zelkova", fill=.5, wide=1.0, stalk=.2, hang=.85, cup=.2, wave=.14, ribs=5, veins=.5,
     stem=c("#a98a58"), crown=[(0, .6), (.12, .92), (.35, 1), (.6, .94), (.8, .72), (.93, .42), (1, .12)], heads=.2, fork=.45, flute=.24, flare=.8, tip=.03)
like("shorea-robusta", "yang", "Dipterocarpus alatus", "tropical", 38, 9.8, .75, "#557a3c", ("#998c7e", "#554a41"), ("Dipterocarpus *", "Dryobalanops *", "Koompassia *"), base=.55, long=.21, spray=1.45,
     scan="plane", wave=.05, tufts=34, gather=.68, stretch=1.5, broad=1.1, crown=[(0, .45), (.15, .85), (.4, 1), (.65, .95), (.83, .74), (.94, .48), (1, .15)], uneven=.6, fill=.46, limbs=7, climb=.12,
     wild=.28, crook=.02, tip=.03, elbow=.6, hang=.8)
like("tilia-europaea", "candlenut", "Aleurites moluccanus", "tropical", 15, 6.4, .36, "#66874a", ("#a29c90", "#6a645a"), ("Aleurites *", "Macaranga *", "Mallotus *", "Vernicia *"), autumn=None, back="#aebd9c",
     shape="~ovate", long=.26, crown=DOME, ranks=None, scan="maple", gloss=.45, wide=1.15, wave=.14, stalk=.34, hang=1.4, curl=.15, teeth=None, bite=None, lop=None, ribs=5, fill=.4, tufts=55, gather=.62,
     leader=.12, fork=.55, limbs=5, climb=.35, tip=.026, stem=c("#a6a88a"), twigs=T(4, .42, .6, sub=0, end=8, rosette=.95, bare=.7, clear=.6, stray=.25))
like("azadirachta-indica", "gumbo-limbo", "Bursera simaruba", "tropical", 12, 6.2, .36, "#5b8341", ("#b06a4a", "#7c5a3e"), ("Bursera *", "Commiphora *"), compound=dict(pairs=3, size=.42), shape="~oval",
     sickle=None, teeth=None, bite=None, long=.27, scan="sycamore", base=.3, tip=.026, climb=.35, crook=.07, sprays=1100, limbs=5, broad=.7, stretch=1.0, fill=.27, fork=.5, leader=.1, uneven=.8, elbow=.8,
     tufts=40, gather=.65)
like("quercus-ilex", "ohia", "Metrosideros polymorpha", "oak", 12, 4.0, .26, "#5e6e49", ("#8f897e", "#4b463e"), ("Metrosideros *",), shape="~round", long=.055, spray=.65, uneven=.75, crook=.08, back=None,
     twig="#7c5a48", flower=dict(colour="#c4281c", stamens=110, size=.62, many=1, share=.045, grow=1.35, months=(1, 13), twigs=.4), fork=.4, stretch=1.4)

for _s in SPECIES.values():
    if _s.get("autumn"):
        _s["autumn"] = list(_s["autumn"])
    else:
        _s.pop("autumn", None)

# what the streets of the great cities are planted with (photocopy/flora_towns.py), and nothing here was near enough to
tree("crape myrtle", "Lagerstroemia indica", "oak", 6.5, 2.7, .10, "#4d7035", "#7c5f4c", ("#b8a288", "#85715c"), ("Lagerstroemia *",),
     base=.34, stems=4, splay=.40, leader=.05, limbs=5, uneven=.6, climb=.6, wild=.2, crook=.05, fork=.45, crown=[(0, .4), (.25, .78), (.5, 1), (.75, .92), (.92, .6), (1, .25)], sprays=1250,
     spray=.6, shape="~oval", wide=.98, long=.066, open=.95, hang=.6, stalk=.05, gloss=.35, twigs=T(9, .42, .42), autumn=("#b5482c", "#c7722f", "#a5392b"), scan="sycamore", tufts=42, gather=.5,
     fill=.3, flute=.12, flower=dict(colour="#df5f9e", throat="#c94f86", petals=6, size=.052, many=74, share=.02, grow=3.5, spike=True, stand=True, girth=.27, wide=1.0, months=[6.4, 9.4], twigs=.55))
like("jacaranda-mimosifolia", "tipu", "Tipuana tipu", "tropical", 15, 8.4, .42, "#56773d", ("#6f6153", "#2f2822"), ("Tipuana *", "Dalbergia *", "Schizolobium *"), compound=dict(pairs=8, size=.21, opposite=False),
     shape="~leaflet", wide=.74, long=.25, opposite=False, hang=.7, twigs=T(5, .42, .5), sprays=1700, fill=.36, climb=.26, crook=.08, wild=.3, scan="furrowed", tufts=60, gather=.45, limbs=5, base=.24,
     flower=dict(colour="#e9a623", throat="#c46a1e", petals=5, size=.075, many=13, share=.30, grow=.62, spike=True, girth=.2, wide=1.2, months=[4.3, 6.4], twigs=.6), twig="#6b5a49")
tree("glossy privet", "Ligustrum lucidum", "olive", 8.5, 3.2, .16, "#44662f", "#857a68", ("#8d867a", "#5b554b"), ("Ligustrum *", "Viburnum *", "Syringa *"),
     base=.26, leader=.25, uneven=.35, climb=.4, wild=.14, limbs=6, crown=DOME, sprays=2300, spray=.62, shape="~ovate", wide=.88, long=.115, opposite=True, open=.95, hang=.7, stalk=.12,
     twigs=T(6, .42, .46), gloss=.6, through=.25, fill=.62, scan="beech", tufts=52, gather=.4, back="#8aa06f",
     flower=dict(colour="#eee9d2", petals=4, size=.034, many=70, share=.03, grow=1.6, spike=True, stand=True, girth=.30, months=[5.7, 7.3], twigs=.6))
like("zelkova-serrata", "nettle tree", "Celtis australis", "oak", 18, 7.4, .40, "#547143", ("#96948b", "#6a675d"), ("Celtis *",), shape="~cherry", wide=.74, teeth=17, bite=.026, long=.125, hang=1.35,
     stalk=.1, leader=.3, climb=.36, crown=ROUND, scan="beech", autumn=YELLOW, back="#93a585", ribs=6, uneven=.5, limbs=6, twigs=T(8, .42, .46, flat=.6), layer=.1, flute=.10)
tree("paperbark", "Melaleuca quinquenervia", "eucalyptus", 13, 3.8, .30, "#5f7a4c", "#8a7562", ("#d3c6b0", "#8f7e6a"), ("Melaleuca *", "Callistemon *"),
     base=.24, leader=.5, uneven=.7, climb=.5, wild=.26, crook=.05, crown=TALL, tufts=44, gather=.55, sprays=2300, spray=.68, loose=.6, shape="~lance", wide=1.35, long=.085, open=.6, hang=.35,
     stalk=.05, twigs=T(11, .42, .4), gloss=.3, through=.25, limbs=6, fill=.42, scan="paperbark", flute=.09, tip=.02,
     flower=dict(colour="#e9e2c2", stamens=110, size=.40, many=1, share=.03, grow=.52, months=(8.5, 12.5), twigs=.3))
tree("sweetgum", "Liquidambar styraciflua", "oak", 21, 5.2, .32, "#54803e", "#6b5a48", ("#8a8172", "#40382f"), ("Liquidambar *",),
     base=.16, leader=.9, uneven=.4, climb=.3, crown=[(0, .55), (.12, .85), (.3, 1), (.55, .86), (.78, .55), (.93, .25), (1, .05)], sprays=2500, spray=.85, shape="star", long=.155, open=1.0, hang=.85,
     stalk=.42, ribs=5, twigs=T(6, .42, .6), autumn=("#a8322a", "#c8692a", "#7f2c36"), scan="ridged", limbs=10, tufts=60, gather=.35, fill=.42, gloss=.45, heads=.12, pleat=.008,
     flower=dict(ball=True, colour="#6a5138", size=.10, many=1, share=.04, grow=1.0, months=[8, 4]))
like("ulmus-americana", "Siberian elm", "Ulmus pumila", "oak", 15, 5.8, .38, "#628042", ("#7d766b", "#3c362f"), ("Ulmus parvifolia", "Ulmus davidiana*"), wide=.76, long=.062, spray=.78, base=.2, leader=.2, climb=.42,
     uneven=.65, crown=[(0, .4), (.15, .78), (.4, 1), (.65, .96), (.84, .72), (1, .2)], teeth=16, bite=.02, twigs=T(13, .42, .42, flat=.8), sprays=2600, fill=.46, scan="ridged", droop=.12, tips_up=None, limbs=6,
     hang_sprays=.6)
tree("silky oak", "Grevillea robusta", "eucalyptus", 19, 4.4, .32, "#586f43", "#7a6a55", ("#8d877c", "#3f3830"), ("Grevillea *", "Stenocarpus *", "Macadamia *"),
     base=.2, leader=.88, uneven=.65, climb=.3, wild=.24, crown=[(0, .5), (.12, .8), (.3, 1), (.55, .85), (.78, .56), (.93, .27), (1, .05)], tufts=54, gather=.5, sprays=1900, spray=.9, shape="~lance",
     wide=1.25, long=.26, open=.85, hang=.75, compound=dict(pairs=8, size=.34, opposite=False, angle=.8), twigs=T(5, .4, .5), back="#a5b09c", limbs=9, fill=.42, scan="ridged", stretch=1.3,
     flower=dict(colour="#e2911f", throat="#c4551c", petals=2, size=.06, many=40, share=.14, grow=.55, spike=True, girth=.12, wide=.6, months=[4.2, 6.0], twigs=.55))
tree("frangipani", "Plumeria rubra", "tropical", 5.2, 2.9, .13, "#54803a", "#918a7c", ("#a59e92", "#70685d"), ("Plumeria *",),
     base=.22, stems=1, splay=.4, leader=.05, uneven=.4, climb=.75, wild=.10, crook=.035, crown=DOME, tufts=44, gather=.85, sprays=330, spray=.55, shape="~mango", wide=1.15, long=.29, open=.85,
     hang=.12, stalk=.12, twigs=T(0, .3, .12, bare=.42, clear=.40, end=11), limbs=4, fork=.35, fill=.3, scan="beech", tip=.015, thick=.022, elbow=.35, gloss=.45, ribs=16, skin=3, droop=0, reach=800,
     flower=dict(colour="#f7f2e4", throat="#eebb35", petals=5, size=.17, many=9, share=.12, grow=.72, wide=1.05, months=(4, 11.5), twigs=.75))
like("prunus-yedoensis", "purple plum", "Prunus cerasifera", "oak", 6.6, 3.0, .14, "#5b3038", ("#6d645d", "#332d2a"), ("Prunus cerasifera*",), long=.068, spray=.6, sprays=2300, back="#6d454b", twig="#4a3434",
     autumn=("#7c3a2e", "#6e2f2c"), climb=.42, uneven=.45, crown=ROUND, fill=.5, layer=.05, through=.35,
     flower=dict(colour="#f6dfe4", throat="#d99aae", petals=5, size=.12, many=11, share=.95, grow=.95, all=True, months=[2.6, 3.6]))
tree("white mulberry", "Morus alba", "oak", 10, 5.0, .28, "#537c36", "#7d6b55", ("#8d7d69", "#4a3e33"), ("Morus *", "Broussonetia *", "Maclura *"),
     base=.2, leader=.12, uneven=.45, climb=.32, wild=.22, crook=.05, crown=ROUND, sprays=2300, spray=.85, shape="~heart", wide=.80, teeth=13, bite=.035, long=.135, open=1.0, hang=.95, stalk=.26,
     twigs=T(6, .42, .55), gloss=.45, autumn=YELLOW, limbs=6, fill=.5, scan="ridged", tufts=56, gather=.4, ribs=5, heads=.1)
tree("Judas tree", "Cercis siliquastrum", "oak", 6.8, 3.4, .15, "#628255", "#5d4a40", ("#6f665f", "#38312d"), ("Cercis *",),
     base=.18, stems=3, splay=.45, leader=.08, uneven=.6, climb=.38, wild=.26, crook=.07, crown=ROUND, sprays=1700, spray=.7, shape="~round", wide=1.12, long=.088, open=1.0, hang=.95, stalk=.3,
     twigs=T(7, .42, .5), autumn=YELLOW, limbs=5, fill=.42, scan="rough", tufts=46, gather=.45, ribs=4,
     flower=dict(colour="#d088bd", throat="#b8609f", petals=5, size=.13, many=12, share=.95, grow=1.0, all=True, months=[3.5, 4.7], cup=.7))
tree("angsana", "Pterocarpus indicus", "tropical", 21, 9.2, .55, "#57823a", "#85796a", ("#958b7d", "#5a5146"), ("Pterocarpus *",),
     base=.24, leader=.12, uneven=.4, climb=.34, wild=.2, droop=.2, crown=DOME, sprays=2500, spray=1.15, hang_sprays=.65, shape="~ovate", wide=.92, long=.27, open=.95, hang=1.0,
     compound=dict(pairs=4, size=.33, opposite=False), twigs=T(5, .42, .5), limbs=6, fill=.48, scan="rough", tufts=62, gather=.4, flute=.12, flare=.5, gloss=.4)
tree("blackboard tree", "Alstonia scholaris", "tropical", 17, 5.4, .40, "#4a7033", "#8b8172", ("#9a9284", "#605a4e"), ("Alstonia *", "Dyera *"),
     base=.26, leader=.95, uneven=.3, climb=.06, layer=.65, crown=[(0, .7), (.12, .95), (.3, 1), (.55, .9), (.78, .66), (.93, .36), (1, .08)], sprays=1500, spray=.85, shape="~obovate", wide=.66,
     long=.18, open=1.15, hang=.4, stalk=.08, twigs=T(3, .4, .3, bare=.5, clear=.5, end=8), limbs=11, fill=.5, scan="rough", tufts=60, gather=.6, flute=.10, gloss=.45, ribs=22,
     flower=dict(colour="#dfe3b8", petals=5, size=.05, many=40, share=.10, grow=.75, months=[9.8, 12.2], twigs=.5))
