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
    ident = latin.lower().replace(" x ", " ").replace(" ", "-").replace("'", "")
    k = dict(form="broad", base=.20, leader=.5, uneven=.5, climb=.15, wild=.18, sprays=2700, spray=1.0, loose=.75) | k
    SPECIES[ident] = k | dict(name=name, latin=latin, look=look, h=h, r=r, trunk=trunk, colour=c(colour), twig=c(twig), bark=bark, stands_for=list(stands_for))


def T(many=8, side=.42, gap=.55, sub=1, **k) -> dict:
    return dict(many=many, side=side, gap=gap, sub=sub) | k


ROUND = [(0, .45), (.12, .82), (.35, 1), (.6, .93), (.8, .70), (.94, .36), (1, .05)]
TALL = [(0, .45), (.15, .85), (.4, 1), (.65, .82), (.85, .48), (1, .04)]
DOME = [(0, .72), (.15, .95), (.4, 1), (.65, .88), (.85, .55), (1, .06)]
TABLE = [(0, .15), (.3, .55), (.6, .95), (.8, 1), (.93, .7), (1, .1)]
GOLD, YELLOW, RED, BROWN = ("#b98a2c", "#a9702a", "#c0a03c"), ("#d0ae35", "#c29a2e"), ("#a8402a", "#b9632b", "#8f2f26"), ("#96622f", "#7f5230", "#a67a35")

# ------------------------------------------------------------------------------------------------------------ broad leaves that fall

tree("English oak", "Quercus robur", "oak", 20, 8.2, .55, "#5a7534", "#6b5a45", ("#8a7f70", "#3d3429"), ("Quercus petraea*", "Quercus pubescens*", "Quercus alba", "Quercus macrocarpa", "Quercus cerris*", "Quercus garryana", "Quercus lobata", "Quercus faginea*", "Quercus pyrenaica", "Quercus *", "Castanea *"),
     leader=.42, limbs=8, scan="oak", uneven=.7, climb=.05, wild=.26, crook=.02, droop=.05, sprays=2800, spray=1.05, loose=.8, crown=[(0, .45), (.10, .82), (.30, 1), (.55, .97), (.78, .78), (.93, .42), (1, .05)],
     shape="~lobed", wide=1.15, long=.115, open=1.0, hang=.12, stalk=.05, twigs=T(11, .40, .45), autumn=BROWN)
tree("red oak", "Quercus rubra", "oak", 21, 7.0, .40, "#4f7230", "#6a5442", ("#8a857c", "#3a3631"), ("Quercus coccinea", "Quercus palustris", "Quercus velutina", "Quercus falcata", "Quercus texana", "Quercus shumardii", "Quercus buckleyi", "Quercus nigra", "Quercus phellos"),
     leader=.6, uneven=.5, climb=.18, crown=ROUND, shape="pointed", wide=1.0, long=.17, open=.95, hang=.25, stalk=.18, twigs=T(6, .42, .55), autumn=RED)
tree("Norway maple", "Acer platanoides", "oak", 17, 5.8, .32, "#507331", "#6a5946", ("#7c7468", "#3b352e"), ("Acer pseudoplatanus", "Acer saccharum*", "Acer macrophyllum", "Acer campestre", "Acer *"),
     base=.18, leader=.62, uneven=.3, climb=.30, wild=.12, loose=.7, crown=[(0, .4), (.12, .82), (.35, 1), (.6, .93), (.8, .68), (.94, .32), (1, .04)],
     shape="maple", long=.16, opposite=True, hang=.35, stalk=.35, twigs=T(5), autumn=YELLOW + ("#b9702c",))
tree("red maple", "Acer rubrum", "oak", 19, 5.2, .30, "#587a3a", "#7a5548", ("#9a948a", "#4a453e"), ("Acer saccharinum", "Acer freemanii", "Acer pictum*", "Acer mono"),
     leader=.66, uneven=.42, climb=.38, crown=TALL, shape="star", wide=.78, long=.11, opposite=True, hang=.35, stalk=.35, twigs=T(8), autumn=RED)
tree("Japanese maple", "Acer palmatum", "oak", 6.5, 3.6, .11, "#6a8a3a", "#6f4a3c", ("#8b7d6a", "#4a4034"), ("Acer japonicum", "Acer amoenum", "Acer sieboldianum", "Acer circinatum"),
     base=.16, leader=.12, uneven=.6, climb=.05, wild=.24, sprays=2300, spray=.62, layer=.55, crown=DOME, shape="star", wide=.95, long=.065, opposite=True, open=1.0, hang=.2, stalk=.25, twigs=T(8, .44, .5), autumn=("#b03320", "#c4562a", "#96261f"))
tree("silver birch", "Betula pendula", "aspen", 18, 3.9, .16, "#668a3a", "#5a4338", ("#d9d6cd", "#35302b"), ("Betula papyrifera", "Betula platyphylla", "Betula utilis*", "Betula *", "Cercidiphyllum *"),
     base=.16, leader=.88, uneven=.5, climb=.42, droop=.06, crown=TALL, sprays=2700, spray=.85, hang_sprays=.75, lift=0, loose=.55, shape="~birch", teeth=9, long=.055, hang=.5, stalk=.3, twigs=T(9, .5, .62, up=-.1), skin=1, autumn=YELLOW)
tree("quaking aspen", "Populus tremuloides", "aspen", 16, 2.7, .14, "#6f9440", "#6f6555", ("#cfcdb8", "#3b3a33"), ("Populus tremula*", "Populus grandidentata", "Populus davidiana", "Betula ermanii"),
     base=.36, leader=.93, uneven=.42, climb=.32, crown=TALL, sprays=2500, spray=.75, shape="~round", wide=.98, teeth=9, bite=.008, long=.062, open=1.0, hang=.6, stalk=.42, twigs=T(8, .42, .6), skin=1, scan="cherry", autumn=("#d9ae2a", "#cf9826", "#dcbc48"))
tree("eastern cottonwood", "Populus deltoides", "cottonwood", 24, 7.6, .50, "#648a3c", "#8a7a5c", ("#8f887a", "#3f3a32"), ("Populus fremontii*", "Populus nigra", "Populus trichocarpa*", "Populus euphratica", "Populus x canadensis", "Populus *"),
     leader=.45, uneven=.75, climb=.34, wild=.22, crown=ROUND, spray=1.05, shape="~delta", teeth=11, bite=.01, long=.105, open=1.0, hang=.6, stalk=.42, twigs=T(7, .42, .55), autumn=("#d3a92e", "#c08f28"))
tree("narrowleaf cottonwood", "Populus angustifolia", "cottonwood", 15, 2.9, .22, "#6b8c40", "#9a8c68", ("#9c9684", "#4a453a"), ("Populus laurifolia", "Populus balsamifera*"),
     base=.16, leader=.85, uneven=.6, climb=.42, wild=.16, crown=TALL, sprays=2400, spray=.8, shape="~lance", wide=.95, long=.13, open=.95, hang=.3, stalk=.12, twigs=T(9, .42, .5), autumn=("#d8a92c", "#cf9a24", "#dcb544"))
tree("Lombardy poplar", "Populus nigra 'Italica'", "cypress", 25, 2.0, .32, "#577d38", "#8a7a5c", ("#8f887a", "#3f3a32"), ("Populus simonii*", "Populus afghanica*", "Populus alba 'Pyramidalis'"),
     form="column", base=.05, uneven=.35, crown=[(0, .55), (.12, .85), (.4, 1), (.7, .8), (.9, .4), (1, .05)], sprays=2800, spray=1.0, fan=.22, shape="~delta", long=.08, hang=.5, stalk=.4, twigs=T(8, .42, .55), autumn=YELLOW)
tree("white poplar", "Populus alba", "cottonwood", 20, 6.2, .36, "#7f9468", "#9a9484", ("#c9c6b8", "#4a463c"), ("Populus x canescens", "Populus tomentosa"),
     leader=.5, uneven=.6, climb=.28, crown=ROUND, shape="pointed", wide=1.1, long=.085, hang=.4, stalk=.35, twigs=T(8), skin=1, autumn=YELLOW)
tree("London plane", "Platanus x hispanica", "cottonwood", 24, 8.0, .48, "#628337", "#7f705a", ("#c4bb9a", "#74694f"), ("Platanus *", "Liquidambar *"),
     base=.22, leader=.55, uneven=.45, climb=.18, crown=ROUND, sprays=2700, spray=1.15, shape="plane", long=.19, hang=.35, stalk=.28, twigs=T(5, .42, .55), skin=4, autumn=BROWN + ("#b98f35",))
tree("European beech", "Fagus sylvatica", "oak", 25, 7.4, .42, "#54783a", "#6a5546", ("#a9a69c", "#6f6c64"), ("Fagus *", "Nothofagus dombeyi", "Nothofagus *", "Fuscospora *", "Lophozonia *"),
     base=.14, leader=.6, uneven=.4, climb=.22, layer=.4, crown=DOME, sprays=2800, shape="~oval", wide=1.15, long=.085, open=.95, hang=.15, stalk=.08, twigs=T(10, .42, .45), skin=1, autumn=("#b57a30", "#a45f2a", "#c79a3c"))
tree("hornbeam", "Carpinus betulus", "oak", 17, 5.4, .27, "#5c8038", "#6a5848", ("#96938a", "#54514a"), ("Carpinus *", "Ostrya *", "Corylus *"),
     base=.12, leader=.5, uneven=.35, climb=.35, crown=TALL, shape="~oval", wide=1.02, teeth=16, bite=.012, long=.085, open=1.0, hang=.2, stalk=.08, twigs=T(9, .42, .45), skin=1, autumn=YELLOW)
tree("lime", "Tilia x europaea", "oak", 22, 5.8, .40, "#5d8438", "#6d5645", ("#85806f", "#3e3a30"), ("Tilia *", "Davidia *", "Catalpa *", "Paulownia *"),
     base=.10, leader=.68, uneven=.35, climb=.25, droop=.04, crown=TALL, sprays=2800, shape="~heart", wide=1.02, teeth=15, bite=.012, long=.095, open=1.0, hang=.45, stalk=.32, twigs=T(8, .42, .5), autumn=YELLOW)
tree("ash", "Fraxinus excelsior", "oak", 22, 6.4, .38, "#597b3a", "#7d7868", ("#a09a8a", "#4a4539"), ("Fraxinus angustifolia*", "Fraxinus *", "Sorbus aucuparia", "Rhus *", "Phellodendron *"),
     base=.22, leader=.55, uneven=.55, climb=.35, crown=ROUND, sprays=2500, spray=1.1, shape="~lance", wide=1.7, teeth=10, long=.29, opposite=True, hang=.4, compound=dict(pairs=5, size=.36), twigs=T(3, .38, .6), autumn=("#c4a83a", "#a98f35"))
tree("green ash", "Fraxinus pennsylvanica", "oak", 19, 6.2, .30, "#547737", "#837a68", ("#928a79", "#453f34"), ("Fraxinus americana", "Fraxinus uhdei", "Fraxinus velutina", "Fraxinus latifolia", "Fraxinus nigra", "Carya *", "Juglans *", "Pterocarya *", "Styphnolobium *", "Cedrela *", "Toona *", "Ailanthus *"),
     leader=.5, uneven=.45, climb=.25, crown=DOME, sprays=2400, spray=1.1, shape="~oval", wide=.86, long=.27, opposite=True, hang=.35, compound=dict(pairs=3, size=.46), twigs=T(3, .4, .55), autumn=YELLOW)
tree("alder", "Alnus glutinosa", "oak", 17, 3.9, .20, "#4b6c33", "#5a4a3c", ("#75695a", "#332c24"), ("Alnus *", "Betula alleghaniensis", "Betula lenta"),
     base=.16, leader=.86, uneven=.45, climb=.18, crown=TALL, spray=.9, shape="~round", wide=.95, teeth=9, long=.085, open=1.0, hang=.2, stalk=.22, twigs=T(8))
tree("white willow", "Salix alba", "willow", 18, 6.6, .42, "#8a9c62", "#94854a", ("#7d7463", "#38322a"), ("Salix fragilis*", "Salix nigra", "Salix humboldtiana", "Salix pentandra", "Salix euxina", "Salix gooddingii", "Salix *"),
     base=.14, leader=.3, uneven=.6, climb=.38, wild=.22, crown=ROUND, spray=1.0, hang_sprays=.45, shape="~lance", wide=.92, long=.10, open=.65, hang=.45, stalk=.06, twigs=T(9, .5, .38, up=-.15), autumn=("#b7ab48", "#a99a40"))
tree("weeping willow", "Salix babylonica", "willow", 13, 6.2, .36, "#86a045", "#a09347", ("#7d7463", "#38322a"), ("Salix x sepulcralis*", "Salix matsudana*"),
     base=.26, leader=.2, limbs=6, scan="willow", uneven=.5, climb=.34, droop=.10, crown=[(0, .55), (.2, .8), (.5, .9), (.75, .72), (.92, .42), (1, .05)], reach=900, sprays=2800, spray=1.25, breadth=.5, leafy=3, strands=dict(long=6.5, clear=.05), shape="~lance", wide=.85, long=.115, open=.5, hang=.35, stalk=.05,
     twigs=T(5, .75, .55, angle=.22, up=.9, main=.96, bare=.02, clear=.02, sub=0, shape=1, **{"from": .02}), autumn=YELLOW)
tree("zelkova", "Zelkova serrata", "oak", 18, 7.2, .34, "#577a38", "#6e5c4a", ("#98907f", "#5a5244"), ("Zelkova *", "Ulmus *", "Celtis *", "Aphananthe *", "Trema *"),
     base=.20, leader=.08, uneven=.4, climb=.42, crown=[(0, .2), (.2, .55), (.5, .9), (.72, 1), (.9, .72), (1, .1)], shape="~oval", wide=.92, teeth=10, bite=.02, long=.075, open=1.0, hang=.2, stalk=.05, twigs=T(10, .42, .45), autumn=("#b06a2c", "#c08a34", "#9c4a28"))
tree("American elm", "Ulmus americana", "oak", 24, 8.6, .50, "#55772f", "#6b5844", ("#8c8474", "#423b31"), ("Ulmus glabra", "Ulmus minor*", "Ulmus laevis", "Ulmus pumila", "Celtis occidentalis"),
     base=.26, leader=.06, uneven=.45, climb=.55, wild=.18, droop=.10, crown=[(0, .15), (.2, .45), (.5, .85), (.75, 1), (.9, .8), (1, .15)], shape="~oval", wide=1.05, teeth=11, bite=.02, long=.10, open=1.0, hang=.3, stalk=.05, twigs=T(10, .42, .45), autumn=YELLOW)
tree("honey locust", "Gleditsia triacanthos", "oak", 17, 5.8, .27, "#7da043", "#7a6a50", ("#7d756a", "#38322b"), ("Gleditsia *", "Styphnolobium japonicum", "Sophora *", "Koelreuteria *", "Albizia julibrissin"),
     base=.24, leader=.35, uneven=.7, climb=.35, wild=.24, layer=.3, loose=.6, crown=[(0, .3), (.2, .7), (.5, 1), (.75, .92), (.92, .5), (1, .08)], sprays=2300, spray=.95, shape="~oval", wide=.62, long=.17, open=1.0, hang=.25, compound=dict(pairs=11, size=.13), twigs=T(6, .42, .5), through=.6, autumn=("#d9b638", "#cfa62c"))
tree("tulip tree", "Liriodendron tulipifera", "oak", 28, 5.8, .42, "#6b8d3c", "#7a624c", ("#958d7e", "#4a4438"), ("Liriodendron *", "Magnolia acuminata", "Magnolia obovata", "Nyssa *"),
     base=.24, leader=.84, uneven=.45, climb=.25, crown=TALL, spray=1.05, shape="tulip", wide=.95, long=.135, open=1.0, hang=.5, stalk=.42, twigs=T(6, .42, .55), autumn=("#d2ab33", "#c0932b"))
tree("ginkgo", "Ginkgo biloba", "cottonwood", 18, 4.4, .28, "#7e9c42", "#83735c", ("#968c78", "#4b4335"), (),
     base=.18, leader=.82, uneven=.75, climb=.35, wild=.14, crown=TALL, sprays=2500, spray=1.0, shape="~fan", long=.095, open=1.1, hang=.3, stalk=.4, twigs=T(5, .5, .38, clear=.08), autumn=("#e0b92c", "#dcae24"))
tree("Yoshino cherry", "Prunus x yedoensis", "oak", 9, 5.4, .24, "#5f8038", "#6a4f44", ("#8a7468", "#40332c"), ("Prunus serrulata", "Prunus jamasakura", "Prunus avium", "Prunus *", "Malus *", "Pyrus *", "Sorbus *", "Crataegus *"),
     base=.18, leader=.10, uneven=.5, climb=.12, wild=.2, layer=.25, crown=DOME, sprays=2700, spray=.85, shape="~oval", wide=.95, teeth=13, long=.095, open=.95, hang=.4, stalk=.15, twigs=T(8, .44, .5), skin=3, autumn=("#b5552b", "#c27a30", "#a63e28"),
     flower=dict(colour="#f3d9de", petals=5, size=.17, many=9, share=.85, grow=1.15, all=True, months=[3.4, 4.5]))
tree("black locust", "Robinia pseudoacacia", "oak", 18, 5.0, .28, "#6b8f45", "#75624c", ("#80735f", "#372f25"), ("Robinia *", "Gliricidia *"),
     leader=.5, uneven=.75, climb=.3, wild=.24, crown=TALL, sprays=2300, spray=.95, shape="~oval", wide=.95, long=.23, hang=.35, compound=dict(pairs=8, size=.20), twigs=T(4, .4, .55), autumn=YELLOW)

# ------------------------------------------------------------------------------------------------------------ evergreen broad leaves, and the tropics

tree("holm oak", "Quercus ilex", "oak", 13, 5.8, .32, "#4c5f36", "#6b6252", ("#6f675a", "#332e27"), ("Quercus rotundifolia", "Quercus suber", "Quercus coccifera*", "Quercus agrifolia*", "Quercus wislizeni*", "Quercus chrysolepis", "Quercus calliprinos", "Quercus glauca", "Quercus acuta", "Quercus myrsinifolia", "Castanopsis *", "Lithocarpus *", "Metrosideros *", "Podocarpus *", "Diospyros *", "Sideroxylon *", "Arbutus *", "Ceratonia *", "Pistacia *"),
     base=.16, leader=.25, uneven=.55, climb=.12, crown=DOME, sprays=2800, spray=.8, shape="~oval", wide=.82, long=.055, open=.9, hang=.05, stalk=.1, twigs=T(10, .42, .38), gloss=.5, through=.25)
tree("southern live oak", "Quercus virginiana", "oak", 15, 10.5, .62, "#56693a", "#6b6252", ("#7a7062", "#3a332b"), ("Quercus geminata", "Quercus fusiformis", "Quercus oleoides", "Quercus oblongifolia"),
     base=.16, leader=.10, uneven=.65, climb=-.02, wild=.3, crook=.03, droop=.10, crown=[(0, .7), (.2, .98), (.45, 1), (.7, .82), (.88, .48), (1, .05)], sprays=2800, spray=1.05, shape="~obovate", wide=.8, long=.075, hang=.05, stalk=.06, twigs=T(11, .42, .36), gloss=.45, through=.3)
tree("bitter orange", "Citrus x aurantium", "olive", 5.0, 1.9, .10, "#456a2c", "#6f7a44", ("#8d8472", "#4c463b"), ("Citrus *", "Ligustrum *", "Photinia *", "Arbutus *", "Punica *", "Osmanthus *"),
     base=.34, leader=.2, uneven=.18, climb=.35, wild=.14, sprays=2300, spray=.46, crown=DOME, shape="~oval", wide=.95, long=.13, open=.85, hang=.15, stalk=.12, twigs=T(8, .42, .42), gloss=.5, through=.25,
     flower=dict(ball=True, colour="#d8640a", size=.44, many=1, share=.035, grow=1.0, months=[11, 4.5]))
tree("southern magnolia", "Magnolia grandiflora", "oak", 17, 5.0, .34, "#456333", "#7d6a4c", ("#8f8b82", "#55524b"), ("Magnolia *", "Michelia *"),
     base=.08, leader=.86, uneven=.4, climb=.1, crown=TALL, sprays=2400, spray=.9, shape="~oval", wide=.86, long=.19, open=.75, hang=-.1, stalk=.12, twigs=T(5, .42, .34, small=.7), skin=1, gloss=.75, through=.15,
     flower=dict(colour="#f1ecd9", petals=8, size=.62, many=1, share=.05, grow=1.0, months=[5, 7.5]))
tree("camphor tree", "Camphora officinarum", "oak", 19, 8.6, .55, "#688a3c", "#7c8a4a", ("#857b68", "#3c352a"), ("Camphora *", "Cinnamomum *", "Laurus *", "Persea *", "Ocotea *", "Machilus *", "Schima *", "Apollonias *", "Nectandra *", "Phoebe *", "Tristaniopsis *"),
     base=.18, leader=.2, uneven=.55, climb=.15, crown=DOME, shape="~oval", wide=.82, long=.085, open=.9, hang=.25, stalk=.22, twigs=T(9, .42, .42), gloss=.6, through=.4)
tree("olive", "Olea europaea", "olive", 6.5, 3.0, .26, "#7d8a68", "#8d8670", ("#8f8877", "#4a443a"), ("Olea *", "Elaeagnus *", "Phillyrea *", "Ziziphus *", "Argania *", "Polylepis *", "Buxus *"),
     base=.20, leader=.14, uneven=.65, climb=.25, wild=.28, crook=.05, crown=ROUND, sprays=2000, spray=.6, loose=.85, shape="~lance", wide=1.05, long=.058, opposite=True, open=.7, hang=-.05, stalk=.08, twigs=T(5, .5, .5), gloss=.45, through=.2)
tree("Indian laurel", "Ficus microcarpa", "oak", 15, 8.2, .60, "#4c7030", "#7f7a68", ("#a09a8c", "#5d584d"), ("Ficus benjamina", "Ficus altissima", "Ficus benghalensis", "Ficus *", "Lophostemon *", "Artocarpus *", "Calophyllum *", "Garcinia *", "Mimusops *", "Manilkara *", "Minquartia *"),
     base=.18, leader=.15, uneven=.45, climb=.10, crown=DOME, sprays=2800, spray=.95, shape="~oval", wide=1.0, long=.08, open=.9, hang=.1, stalk=.12, twigs=T(10, .42, .38), skin=1, gloss=.65, through=.3)
tree("sacred fig", "Ficus religiosa", "tropical", 20, 8.6, .70, "#6a913f", "#8f8873", ("#a59d8b", "#615a4b"), ("Ficus rumphii",),
     leader=.25, uneven=.55, climb=.2, crown=DOME, sprays=2600, spray=1.1, shape="~peepul", wide=.92, long=.17, open=1.0, hang=.7, stalk=.42, twigs=T(6, .42, .5), skin=1, gloss=.5)
tree("mango", "Mangifera indica", "tropical", 16, 7.4, .48, "#446a30", "#75683f", ("#7d7363", "#3a332a"), ("Mangifera *", "Litchi *", "Dimocarpus *", "Syzygium *", "Pometia *", "Madhuca *", "Mesua *", "Vateria *", "Anacardium *", "Vitellaria *", "Durio *", "Dipteryx *", "Virola *", "Caryocar *"),
     base=.14, leader=.25, uneven=.35, climb=.12, crown=DOME, sprays=2700, spray=1.0, shape="~lance", wide=1.7, long=.21, open=.85, hang=.45, stalk=.12, twigs=T(6, .42, .26, clear=.4, bare=.6, end=3), gloss=.6, through=.3)
tree("royal poinciana", "Delonix regia", "umbrella", 10, 8.0, .36, "#6f9a44", "#8a8270", ("#a8a193", "#66604f"), ("Butea *", "Erythrina *", "Peltophorum *", "Caesalpinia *", "Libidibia *", "Brachystegia *", "Julbernardia *", "Isoberlinia *"),
     base=.34, leader=.05, uneven=.4, climb=-.02, wild=.2, layer=.5, crown=[(0, .5), (.25, .92), (.5, 1), (.75, .8), (.92, .4), (1, .08)], sprays=2300, spray=1.15, long=.42, open=.9, hang=.15, shape="~oval", compound=dict(pairs=12, size=.22, twice=12), twigs=T(4, .42, .55), skin=1,
     flower=dict(colour="#d8351c", petals=5, size=.17, many=13, share=.42, grow=.75, months=[4.5, 8]))
tree("rain tree", "Samanea saman", "tropical", 20, 13.5, .75, "#577c3a", "#6c5d4a", ("#6d6455", "#322c24"), ("Enterolobium *", "Albizia *", "Inga *", "Pongamia *", "Tamarindus *", "Parkia *", "Falcataria *", "Pterodon *", "Milletia *", "Koompassia *"),
     base=.26, leader=.06, uneven=.4, climb=.0, wild=.18, crown=[(0, .45), (.25, .9), (.5, 1), (.72, .85), (.9, .5), (1, .08)], sprays=2800, spray=1.6, shape="~oval", wide=1.2, long=.28, open=.95, hang=.1, compound=dict(pairs=6, size=.42, twice=6), twigs=T(7, .42, .42))
tree("neem", "Azadirachta indica", "oak", 14, 6.2, .36, "#5c8638", "#76654f", ("#7f7565", "#38312a"), ("Melia *", "Khaya *", "Swietenia *", "Cedrela odorata", "Spondias *", "Milicia *", "Bursera *", "Schinopsis *", "Senna *"),
     base=.20, leader=.2, uneven=.5, climb=.15, crown=DOME, sprays=2500, spray=1.0, shape="~lance", wide=1.45, sickle=.25, teeth=8, long=.30, hang=.45, compound=dict(pairs=7, size=.27), twigs=T(4, .4, .32, bare=.6, clear=.5, end=3))
tree("jacaranda", "Jacaranda mimosifolia", "oak", 12, 6.5, .28, "#5f8a3c", "#77675a", ("#8b8074", "#463d35"), ("Jacaranda *",),
     base=.24, leader=.25, limbs=5, scan="hackberry", tip=.02, uneven=.6, climb=.12, wild=.2, crook=.03, sprays=2200, spray=1.05, loose=.8, tufts=45, gather=.35, shape="~oval", long=.38, opposite=True, hang=.15, compound=dict(pairs=11, size=.24, twice=11), twigs=T(4, .4, .6),
     flower=dict(colour="#8f7cc9", petals=5, size=.15, many=26, share=.75, grow=.8, spike=True, months=[4.2, 6.2]))
tree("pink trumpet tree", "Handroanthus heptaphyllus", "tropical", 15, 5.4, .30, "#5d8038", "#7b6b58", ("#8c8272", "#423a30"), ("Handroanthus *", "Tabebuia *", "Lagerstroemia *", "Pleroma *", "Bauhinia *", "Tecomella *", "Cassia *"),
     base=.26, leader=.25, uneven=.55, climb=.25, crown=ROUND, sprays=2300, spray=.95, shape="~oval", wide=.9, long=.21, opposite=True, open=1.0, hang=.25, compound=dict(pairs=1, size=.60, fingers=5), twigs=T(4, .4, .55),
     flower=dict(colour="#c968a6", petals=5, size=.24, many=15, share=.8, grow=.8, months=[1.5, 3.5]))
tree("Indian almond", "Terminalia catappa", "tropical", 14, 6.2, .32, "#557c32", "#7a6b57", ("#8c8475", "#454036"), ("Terminalia *", "Barringtonia *", "Hernandia *", "Coccoloba *"),
     base=.24, leader=.92, uneven=.35, climb=-.08, layer=.75, crown=DOME, tufts=22, gather=.85, flat=1.2, sprays=2200, spray=1.05, shape="~obovate", wide=1.05, long=.24, open=1.05, hang=-.05, stalk=.05, twigs=T(5, .42, .18, clear=.62, bare=.7, end=4), gloss=.5, autumn=None)
tree("teak", "Tectona grandis", "tropical", 22, 5.4, .30, "#6c8a42", "#8c7d63", ("#a0957f", "#5c5342"), ("Tectona *", "Dipterocarpus *", "Gmelina *", "Mitragyna *", "Vitex *", "Macaranga *", "Curatella *", "Neolamarckia *"),
     base=.34, leader=.72, uneven=.5, climb=.3, crown=TALL, sprays=1900, spray=1.2, shape="~oval", wide=1.2, long=.36, opposite=True, open=1.0, hang=.4, stalk=.06, twigs=T(3, .4, .5))
tree("sal", "Shorea robusta", "tropical", 30, 6.6, .45, "#4f7434", "#7a6a55", ("#8a7f6d", "#403829"), ("Shorea *", "Rubroshorea *", "Anthoshorea *", "Hopea *", "Parashorea *", "Cariniana *", "Dipterocarpaceae *", "Pterocarpus *", "Agathis *", "Eperua *", "Mora *", "Goupia *", "Lecythis *", "Bertholletia *", "Aspidosperma *", "Celtis africana"),
     base=.46, leader=.55, uneven=.5, climb=.2, crown=DOME, tufts=40, gather=.5, sprays=2600, spray=1.25, shape="~oval", wide=.95, long=.18, open=.9, hang=.35, stalk=.12, twigs=T(8, .42, .42), gloss=.5)
tree("kapok", "Ceiba pentandra", "tropical", 34, 11, 1.05, "#64873c", "#8a8370", ("#aaa595", "#6c6757"), ("Ceiba *", "Bombax *", "Sterculia *", "Pachira *", "Hura *", "Ochroma *"),
     base=.46, leader=.62, uneven=.55, climb=-.02, flare=1.5, crown=DOME, tufts=40, gather=.45, sprays=2600, spray=1.6, shape="~lance", wide=1.7, long=.24, open=1.0, hang=.35, compound=dict(pairs=1, size=.62, fingers=7), twigs=T(6, .42, .42), skin=1)
tree("trumpet tree", "Cecropia peltata", "tropical", 14, 4.4, .16, "#6f9048", "#8a8370", ("#b3ad9d", "#7a7566"), ("Cecropia *", "Musanga *", "Schefflera *", "Carica *"),
     base=.48, leader=.80, uneven=.6, climb=.35, wild=.12, tufts=14, gather=.92, crown=DOME, sprays=1300, spray=1.0, shape="~oval", wide=.75, long=.46, open=1.15, hang=.25, compound=dict(pairs=1, size=.58, fingers=9), twigs=T(2, .3, .22, bare=.75, clear=.7, end=5), skin=3)
tree("baobab", "Adansonia digitata", "tropical", 17, 8.6, 2.1, "#64853c", "#8d8577", ("#a49a8a", "#6b6255"), ("Adansonia *", "Brachychiton *"),
     base=.42, leader=.25, limbs=7, scan="zelkova", tip=.035, flute=.09, uneven=.7, climb=.12, wild=.26, crook=.02, pipe=1.75, bulge=.25, flare=.15, taper=1.6, crown=DOME, tufts=34, gather=.6, sprays=1700, spray=1.0, shape="~oval", wide=.8, long=.17, open=1.05, hang=.2, compound=dict(pairs=1, size=.60, fingers=5), twigs=T(5, .42, .3, bare=.6, clear=.5, end=3), skin=1)
tree("umbrella thorn", "Vachellia tortilis", "umbrella", 9, 6.4, .24, "#6d8246", "#8d8270", ("#6d6252", "#302922"), ("Vachellia *", "Senegalia *", "Acacia raddiana", "Faidherbia *", "Stryphnodendron *", "Mimosa *"),
     base=.52, leader=.05, limbs=4, scan="ridged", uneven=.35, climb=.25, wild=.22, hollow=.0, crown=TABLE, sprays=2300, spray=.75, layer=.6, shape="~oval", long=.085, open=1.1, hang=0, compound=dict(pairs=6, size=.42, twice=9), twigs=T(8, .44, .38))
tree("mesquite", "Prosopis glandulosa", "olive", 7, 4.4, .20, "#738a48", "#7d6c58", ("#6c6050", "#2f2820"), ("Prosopis *", "Neltuma *", "Parkinsonia *", "Cenostigma *", "Haloxylon *", "Olneya *", "Acacia *"),
     base=.16, leader=.08, uneven=.7, climb=.05, wild=.3, crook=.05, droop=.08, crown=DOME, sprays=2200, spray=.8, hang_sprays=.2, shape="~lance", long=.14, open=1.0, hang=.5, compound=dict(pairs=9, size=.34), twigs=T(6, .44, .5), autumn=None)
tree("pepper tree", "Schinus molle", "olive", 9, 4.8, .34, "#7f9a50", "#8a7c60", ("#8a7a64", "#413728"), ("Schinus *", "Searsia *", "Peumus *"),
     base=.18, leader=.12, uneven=.5, climb=.2, droop=.10, crown=DOME, sprays=2700, spray=1.15, breadth=.36, hang_sprays=1.9, lift=0, loose=.28, shape="~lance", wide=.75, long=.21, open=.55, hang=.5, compound=dict(pairs=12, size=.24, opposite=False), twigs=T(6, .38, .42, angle=.42, up=.4))
tree("river red gum", "Eucalyptus camaldulensis", "eucalyptus", 26, 8.0, .60, "#7a8a5c", "#96705a", ("#d3cbb8", "#94846c"), ("Eucalyptus globulus*", "Eucalyptus viminalis", "Eucalyptus *", "Corymbia *", "Angophora *", "Melaleuca *", "Grevillea *", "Syncarpia *", "Banksia *"),
     base=.32, leader=.35, uneven=.8, climb=.22, wild=.26, crook=.03, crown=ROUND, tufts=46, gather=.55, sprays=2500, spray=1.1, hang_sprays=.55, lift=0, loose=.6, shape="~lance", wide=.86, sickle=.55, long=.15, open=.75, hang=.85, stalk=.12, twigs=T(8, .46, .48, up=-.2), skin=4, gloss=.45, through=.25)
tree("blue gum", "Eucalyptus globulus", "eucalyptus", 38, 8.0, .65, "#6a8060", "#96705a", ("#cfc8b4", "#8c8270"), ("Eucalyptus regnans", "Eucalyptus grandis", "Eucalyptus saligna", "Eucalyptus obliqua", "Eucalyptus pilularis", "Eucalyptus delegatensis", "Eucalyptus diversicolor", "Corymbia maculata", "Corymbia citriodora"),
     base=.42, leader=.72, uneven=.75, climb=.32, wild=.2, crown=TALL, tufts=50, gather=.5, sprays=2600, spray=1.5, hang_sprays=.6, lift=0, loose=.55, shape="~lance", wide=.95, sickle=.6, long=.23, open=.75, hang=.85, stalk=.12, twigs=T(8, .46, .45, up=-.2), skin=4, gloss=.5, through=.22)
tree("snow gum", "Eucalyptus pauciflora", "eucalyptus", 9, 4.6, .24, "#72875a", "#a56a4e", ("#dcd6c4", "#a09a86"), ("Eucalyptus socialis", "Eucalyptus dumosa", "Eucalyptus gracilis", "Eucalyptus oleosa", "Eucalyptus coccifera", "Eucalyptus gunnii*", "Eucalyptus incrassata", "Eucalyptus albens"),
     base=.22, stems=4, splay=.55, leader=.05, uneven=.75, climb=.15, wild=.32, crook=.05, crown=DOME, tufts=30, gather=.6, sprays=2100, spray=.85, hang_sprays=.25, shape="~lance", wide=1.25, sickle=.35, long=.115, open=.85, hang=.55, stalk=.12, twigs=T(7, .44, .45), skin=4, gloss=.5, through=.22)
tree("coast sheoak", "Casuarina equisetifolia", "pine", 17, 4.2, .24, "#6d7c55", "#6f6250", ("#7c7060", "#372f26"), ("Casuarina *", "Allocasuarina *", "Tamarix *", "Exocarpos *"),
     base=.18, leader=.82, uneven=.7, climb=.3, wild=.22, crown=TALL, sprays=2500, spray=1.0, hang_sprays=.9, lift=0, loose=.5, long=.34, open=.5, hang=.75, scale=dict(wide=.010, side=(8,), angle=.32, less=.85, deep=.15), twigs=T(9, .46, .28, up=-.2), through=.3)

# ------------------------------------------------------------------------------------------------------------ needles and scales

SPRUCE = dict(many=150, long=.13, wide=.013, open=.95, twig=.012, bare=0)
BOUGH = dict(many=170, low=-.32, high=.55, sag=.22, tip=.26, hang=.42)
FLAT = T(16, .46, .52, sub=3, bare=.05, clear=0, shape=.2, deep=.12, angle=.95)
tree("Norway spruce", "Picea abies", "spruce", 28, 3.9, .28, "#3e5c34", "#6b4a2c", ("#7d6553", "#3b2c22"), ("Picea orientalis", "Picea obovata", "Picea omorika", "Picea sitchensis", "Picea rubens", "Picea *"),
     form="spire", base=.05, sprays=2800, spray=1.25, breadth=.46, bough=BOUGH, long=.16, open=.75, hang=.05, thick=.0045, needle=SPRUCE, twigs=FLAT, through=.2)
tree("white spruce", "Picea glauca", "spruce", 20, 2.5, .20, "#50684a", "#7d6a50", ("#8a7f72", "#443b32"), ("Picea mariana", "Picea engelmannii*", "Picea schrenkiana*", "Abies lasiocarpa*", "Abies sibirica"),
     form="spire", base=.04, sprays=2700, spray=.85, breadth=.46, bough=dict(many=190, low=-.28, high=.6, sag=.12, tip=.18, hang=.15, dish=-.02), long=.12, open=.75, hang=-.05, thick=.0045, needle=SPRUCE, twigs=FLAT, through=.2)
tree("Colorado blue spruce", "Picea pungens", "spruce", 18, 3.4, .22, "#728c88", "#8f7450", ("#857a6e", "#40372f"), ("Abies concolor", "Picea pungens*"),
     form="spire", base=.02, sprays=2800, spray=.95, breadth=.48, bough=dict(many=170, low=-.05, high=.6, sag=.10, tip=.12, hang=.08, dish=.02, whorl=17), long=.15, open=.75, hang=-.15, thick=.0055, needle=SPRUCE | dict(long=.19, open=1.1, many=130, wide=.015), twigs=T(13, .46, .52, sub=2, bare=.05, clear=0, shape=.25, deep=.25), through=.15)
tree("silver fir", "Abies alba", "spruce", 26, 3.5, .30, "#3f5f38", "#7a6650", ("#a29c90", "#5a554b"), ("Abies balsamea", "Abies nordmanniana*", "Abies *", "Tsuga *"),
     form="spire", base=.06, sprays=2700, spray=1.15, breadth=.5, bough=dict(many=150, low=-.12, high=.5, sag=.10, tip=.08, hang=.05, dish=-.03, whorl=26), crown=[(0, .68), (.08, .95), (.2, 1), (.5, .78), (.78, .48), (.93, .24), (1, .05)], long=.15, open=.75, hang=0, thick=.005,
     needle=dict(many=100, long=.20, wide=.022, open=1.25, lie="flat", twig=.012), twigs=T(12, .46, .5, sub=2, bare=.05, clear=0, shape=.2, deep=.06, angle=.95), through=.2)
tree("Douglas fir", "Pseudotsuga menziesii", "spruce", 38, 4.9, .48, "#4a6638", "#7d5f42", ("#7c6a5a", "#352b23"), ("Pseudotsuga *", "Tsuga heterophylla", "Tsuga mertensiana", "Abies grandis", "Abies amabilis", "Abies procera", "Keteleeria *"),
     form="spire", base=.14, uneven=.6, sprays=2800, spray=1.5, breadth=.46, bough=dict(many=150, low=-.30, high=.6, sag=.16, tip=.30, hang=.30, lost=.14), long=.17, open=.75, hang=.15, thick=.0045, needle=dict(many=130, long=.16, wide=.014, open=1.0, twig=.011), twigs=FLAT, through=.2)
tree("Scots pine", "Pinus sylvestris", "pine", 22, 4.0, .27, "#4f6b4d", "#8a6242", ("#b8714a", "#5a3a2a"), ("Pinus densiflora", "Pinus resinosa", "Pinus thunbergii", "Pinus tabuliformis", "Pinus mugo*", "Pinus uncinata", "Pinus banksiana", "Pinus luchuensis"),
     base=.42, leader=.8, uneven=.75, climb=.06, wild=.24, crook=.022, sprays=1900, spray=.85, loose=.7, lift=.5, tufts=38, gather=.7, flat=1.2, leafy=3, flat_spread=.45, crown=[(0, .35), (.15, .8), (.45, 1), (.7, .9), (.88, .6), (1, .1)],
     long=.20, open=.7, hang=-.15, thick=.006, needle=dict(many=170, long=.34, wide=.012, open=1.15, lie="tuft", bare=.1, twig=.014), twigs=T(9, .4, .9, sub=1, bare=.6, clear=.45, end=2), through=.2)
tree("pitch pine", "Pinus rigida", "pine", 16, 3.3, .24, "#4c6236", "#7d6448", ("#77695c", "#302822"), ("Pinus serotina", "Pinus pungens", "Pinus echinata", "Pinus virginiana"),
     base=.30, leader=.82, uneven=.85, climb=.10, wild=.28, crook=.03, sprays=2000, spray=.8, loose=.8, lift=.45, tufts=46, gather=.7, crown=[(0, .4), (.15, .8), (.4, 1), (.7, .8), (.9, .45), (1, .1)],
     long=.22, open=.7, hang=-.1, thick=.006, needle=dict(many=160, long=.36, wide=.012, open=1.1, lie="tuft", bare=.1, twig=.014), twigs=T(9, .4, .9, sub=1, bare=.6, clear=.45, end=2), through=.2)
tree("Aleppo pine", "Pinus halepensis", "pine", 15, 5.2, .28, "#6e8a45", "#8f8068", ("#9a8c7c", "#54463a"), ("Pinus brutia*", "Pinus pinaster", "Pinus radiata", "Pinus canariensis", "Pinus sabiniana", "Pinus roxburghii"),
     base=.28, leader=.45, uneven=.8, climb=.15, wild=.28, crook=.04, sprays=2400, spray=.85, loose=.7, lift=.4, tufts=48, gather=.55, crown=ROUND, long=.22, open=.7, hang=-.05, thick=.006, needle=dict(many=150, long=.40, wide=.010, open=1.0, lie="tuft", bare=.15, twig=.012), twigs=T(9, .42, .9, sub=1, bare=.6, clear=.45, end=2), through=.25)
tree("stone pine", "Pinus pinea", "umbrella", 17, 6.6, .36, "#58773c", "#8d6f52", ("#a07a60", "#4e3a2d"), ("Pinus pinea*", "Pinus nigra pallasiana", "Pinus heldreichii"),
     base=.68, leader=.06, uneven=.3, climb=.32, wild=.18, layer=.2, crown=[(0, .45), (.25, .90), (.5, 1), (.72, .88), (.9, .52), (1, .1)], sprays=2500, spray=.95, loose=.65, lift=.7, long=.22, open=.7, hang=-.2, thick=.006, needle=dict(many=170, long=.42, wide=.012, open=1.1, lie="tuft", bare=.1, twig=.013), twigs=T(9, .42, .9, sub=1, bare=.55, clear=.4, end=2), skin=2, through=.2)
tree("ponderosa pine", "Pinus ponderosa", "pine", 30, 4.6, .42, "#5b7440", "#96683f", ("#c08a5c", "#4d3527"), ("Pinus jeffreyi", "Pinus nigra*", "Pinus taeda", "Pinus palustris", "Pinus elliottii*", "Pinus massoniana", "Pinus kesiya*", "Pinus merkusii", "Pinus caribaea*", "Pinus oocarpa", "Pinus *"),
     base=.34, leader=.94, uneven=.65, climb=.02, wild=.2, sprays=2000, spray=1.1, loose=.7, lift=.4, tufts=60, gather=.7, flat=1.1, leafy=3, crown=TALL, long=.27, open=.75, hang=-.05, thick=.008, needle=dict(many=170, long=.62, wide=.012, open=1.15, lie="tuft", bare=.35, twig=.018), twigs=T(6, .40, 1.0, sub=1, bare=.7, clear=.55, end=1), skin=2, through=.2)
tree("eastern white pine", "Pinus strobus", "pine", 30, 5.0, .40, "#5c7d58", "#7c6e58", ("#7d766a", "#38332c"), ("Pinus wallichiana", "Pinus monticola", "Pinus lambertiana", "Pinus koraiensis", "Pinus armandii", "Pinus cembra*", "Pinus sibirica", "Pinus parviflora", "Pinus flexilis", "Pinus albicaulis"),
     base=.24, leader=.95, uneven=.8, climb=.10, wild=.18, sprays=2300, spray=1.1, loose=.55, lift=.35, tufts=70, gather=.75, flat=1.5, flat_spread=.35, layer=.3, crown=TALL, long=.20, open=.7, hang=0, thick=.006, needle=dict(many=170, long=.52, wide=.008, open=.8, lie="tuft", bare=.2, twig=.011), twigs=T(10, .42, .75, sub=1, bare=.55, clear=.4, end=2), through=.25)
tree("lodgepole pine", "Pinus contorta", "pine", 20, 1.9, .15, "#4d6838", "#8a6c4c", ("#9b8168", "#4d3f33"), ("Pinus contorta*", "Pinus clausa", "Pinus attenuata"),
     base=.30, leader=.97, uneven=.55, climb=.2, wild=.2, sprays=1900, spray=.7, loose=.65, lift=.5, crown=TALL, long=.16, open=.7, hang=-.15, thick=.007, needle=dict(many=150, long=.36, wide=.014, open=1.0, lie="tuft", bare=.0, twig=.016), twigs=T(8, .42, .8, sub=1, bare=.5, clear=.35), through=.2)
tree("European larch", "Larix decidua", "spruce", 26, 3.6, .28, "#7f9c50", "#a08a5e", ("#8c7462", "#443429"), ("Larix *", "Pseudolarix *"),
     form="spire", base=.12, uneven=.6, sprays=2400, spray=1.1, breadth=.46, bough=dict(many=150, low=-.22, high=.5, sag=.16, tip=.36, hang=.5, lost=.14), long=.15, open=.6, hang=.35, thick=.0045, needle=dict(many=110, long=.20, wide=.013, lie="bunch", bunches=5, twig=.014), twigs=T(13, .5, .62, sub=2, bare=.05, clear=0, shape=.25, up=-.1), through=.55, autumn=("#c9952f", "#c98a28", "#d3a640"))
tree("bald cypress", "Taxodium distichum", "spruce", 26, 4.4, .55, "#7a9a4c", "#8a6c50", ("#9b8471", "#5b4a3c"), ("Taxodium *", "Metasequoia *", "Glyptostrobus *"),
     form="spire", base=.14, uneven=.55, sprays=2600, spray=1.2, breadth=.46, crown=[(0, .7), (.12, .95), (.3, 1), (.55, .78), (.8, .46), (.95, .18), (1, .04)], bough=dict(many=140, low=.05, high=.6, sag=.18, tip=.08, hang=.2), long=.13, open=.95, hang=.2, thick=.0045, needle=dict(many=60, long=.17, wide=.022, open=1.15, lie="flat", twig=.008), twigs=T(12, .46, .5, sub=2, bare=.1, clear=.05, deep=.15), through=.5, autumn=("#a8622f", "#96502a", "#b5783a"))
tree("Italian cypress", "Cupressus sempervirens", "cypress", 15, 1.25, .17, "#435e38", "#6b4a2c", ("#83705d", "#40352c"), ("Cupressus sempervirens*", "Callitris *", "Juniperus chinensis*"),
     form="column", sprays=2700, base=.03, spray=.62, breadth=.36, uneven=.25, crown=[(0, .5), (.08, .85), (.3, 1), (.6, .82), (.85, .42), (1, .04)], long=.22, open=.45, hang=-.2, scale=dict(wide=.022, side=(9, 5)), twigs=T(10, .45, .45, bare=.1, angle=.45), through=.15)
tree("Monterey cypress", "Cupressus macrocarpa", "cypress", 17, 7.0, .50, "#4c6634", "#7a5c40", ("#a3968a", "#5d5148"), ("Cupressus lusitanica", "Cupressus arizonica*", "Cupressus *", "Austrocedrus *", "Widdringtonia *", "Dacrydium *", "Taxus *", "Torreya *"),
     base=.14, leader=.4, uneven=.75, climb=.25, wild=.24, sprays=2700, spray=1.0, layer=.35, lift=.4, crown=DOME, tufts=40, gather=.5, flat=1.2, long=.20, open=.55, hang=-.1, scale=dict(wide=.020, side=(9, 5)), twigs=T(10, .45, .42, bare=.1, clear=.05), through=.15)
tree("Japanese cedar", "Cryptomeria japonica", "spruce", 30, 3.6, .42, "#4c6a3a", "#7a6a44", ("#8d6552", "#48332a"), ("Cryptomeria *", "Cunninghamia *", "Chamaecyparis *", "Sequoia *", "Thuja *", "Calocedrus *", "Sciadopitys *", "Fitzroya *"),
     form="spire", base=.16, uneven=.4, crown=[(0, .6), (.08, .92), (.25, 1), (.55, .82), (.8, .52), (.95, .2), (1, .05)], sprays=2800, spray=1.15, breadth=.46, bough=dict(many=160, low=-.15, high=.7, sag=.24, tip=.34, hang=.30, up=.25, dish=-.15), long=.20, open=.6, hang=.05, thick=.006,
     needle=dict(many=120, long=.11, wide=.020, open=.65, twig=.022), twigs=T(12, .46, .55, sub=2, bare=.05, clear=0, shape=.35, deep=.4), through=.2)
tree("giant sequoia", "Sequoiadendron giganteum", "spruce", 68, 8.2, 2.5, "#5c7a45", "#7d6a4a", ("#a8674a", "#552f22"), ("Sequoiadendron *", "Sequoia sempervirens"),
     base=.40, leader=.98, limbs=46, uneven=.7, climb=.10, wild=.24, onward=.55, droop=.02, tips_up=.2, clouds=dict(many=58, size=.24, near=.35, flat=.8), tip=.05, crown=[(0, .55), (.10, .85), (.35, 1), (.65, .92), (.85, .72), (.96, .42), (1, .12)], sprays=2800, spray=1.9, breadth=.5, lift=.5,
     taper=.75, flare=.75, flute=.10, scan="redwood", long=.34, open=.55, hang=0, thick=.006, scale=dict(wide=.020, side=(9, 5)), twigs=T(12, .44, .5, sub=1, bare=.05, clear=0, deep=.45, flat=.25), through=.15)
tree("eastern redcedar", "Juniperus virginiana", "juniper", 9, 2.3, .17, "#50663c", "#735338", ("#93806d", "#4a3c31"), ("Juniperus scopulorum", "Juniperus *", "Thuja occidentalis", "Platycladus *"),
     form="column", base=.04, uneven=.55, crown=[(0, .6), (.12, .95), (.35, 1), (.6, .78), (.82, .45), (1, .05)], sprays=2600, spray=.62, breadth=.42, fan=.62, long=.22, open=.5, hang=-.15, scale=dict(wide=.024, side=(9, 5)), twigs=T(10, .45, .45, bare=.1, angle=.6), through=.15)
tree("Utah juniper", "Juniperus osteosperma", "juniper", 5, 2.5, .20, "#6a7744", "#7a5c42", ("#a39684", "#584a3c"), ("Juniperus monosperma", "Juniperus occidentalis", "Juniperus ashei", "Juniperus pinchotii", "Juniperus deppeana", "Juniperus excelsa", "Juniperus californica", "Juniperus phoenicea", "Juniperus turbinata", "Juniperus thurifera", "Juniperus oxycedrus", "Pinus edulis", "Pinus monophylla", "Pinus cembroides"),
     base=.08, stems=3, splay=.5, leader=.05, uneven=.6, climb=.25, wild=.3, crook=.05, crown=DOME, sprays=2300, spray=.5, long=.24, open=.5, hang=-.15, scale=dict(wide=.028, side=(9, 5)), twigs=T(9, .45, .42, bare=.1), through=.15)
tree("deodar cedar", "Cedrus deodara", "spruce", 24, 6.0, .42, "#5f7c5e", "#8d7a5c", ("#8a7f72", "#40372f"), ("Cedrus *",),
     form="spire", base=.05, uneven=.7, sprays=2800, spray=1.35, breadth=.5, crown=[(0, .85), (.1, 1), (.3, .92), (.55, .68), (.8, .38), (.95, .14), (1, .03)], bough=dict(many=120, low=-.10, high=.5, sag=.30, tip=-.05, hang=.35, dish=-.12, lost=.12), long=.14, open=.7, hang=.15, thick=.0045, needle=dict(many=130, long=.24, wide=.012, lie="bunch", bunches=5, twig=.013), twigs=T(12, .48, .6, sub=2, bare=.05, clear=0, shape=.25, deep=.15), through=.25)
tree("Norfolk Island pine", "Araucaria heterophylla", "spruce", 26, 4.4, .36, "#4d7038", "#5f6d3a", ("#7c7265", "#3a332b"), ("Araucaria cunninghamii", "Araucaria columnaris", "Wollemia *"),
     form="spire", base=.07, uneven=.12, sprays=2400, spray=1.35, breadth=.40, crown=[(0, .9), (.1, 1), (.4, .76), (.7, .44), (.92, .16), (1, .03)], bough=dict(many=125, whorl=25, low=.0, high=.5, sag=.05, tip=.22, hang=0, dish=.10, splay=.95, lost=.02, tipward=1.0), long=.22, open=.75, hang=-.1, thick=.006, needle=dict(many=120, long=.07, wide=.022, open=.6, twig=.026), twigs=T(18, .42, .7, bare=.95, clear=0, shape=.6, deep=.12, angle=.95), through=.2)
tree("Paraná pine", "Araucaria angustifolia", "umbrella", 26, 6.6, .48, "#3f5c34", "#6d5b42", ("#7d6f61", "#392f27"), ("Araucaria *",),
     base=.72, leader=.55, uneven=.3, climb=.25, wild=.12, crown=[(0, .55), (.2, .95), (.45, 1), (.7, .8), (.9, .4), (1, .08)], tufts=30, gather=.92, sprays=1500, spray=1.0, loose=.6, lift=.7, leafy=3, long=.34, open=.7, hang=-.35, thick=.010, needle=dict(many=110, long=.16, wide=.035, open=.85, twig=.026), twigs=T(6, .42, .7, bare=.4, clear=.3, up=.4), through=.12)

# ------------------------------------------------------------------------------------------------------------ palms and tree ferns

FEATHER = dict(leaflets=70, leaflet=.17, breadth=.42)
tree("coconut palm", "Cocos nucifera", "palm", 15, 4.2, .15, "#6f8f3a", "#8f8a55", ("#a79f90", "#6a6256"), ("Metroxylon *", "Elaeis *", "Attalea *", "Bactris *"),
     form="palm", scan="palm_ringed", base=.72, leader=.80, lean=.16, flare=1.1, crook=.018, keep=.72, sprays=470, spray=1.0, frond=FEATHER | dict(many=26, long=4.6, wide=.17, open=2.15, young=1.35, arch=1.15, fold=.55, dead=.08, hang=.75), skin=3, stubs=14, booted=.02)
tree("date palm", "Phoenix dactylifera", "palm", 14, 3.6, .21, "#7a8c68", "#a08e5c", ("#8c7a62", "#463a2c"), ("Phoenix sylvestris", "Phoenix *", "Butia *", "Jubaea *"),
     form="palm", base=.74, leader=.80, lean=.04, flare=.4, keep=.95, sprays=700, spray=1.0, frond=FEATHER | dict(many=52, long=3.9, wide=.13, open=2.25, young=1.45, arch=.75, fold=.62, dead=.10, hang=.12, vee=.35, ruffle=.12), skin=2, stubs=90, booted=.30)
tree("Canary Island date palm", "Phoenix canariensis", "palm", 12, 4.6, .36, "#5f7f36", "#a08e5c", ("#8c7a62", "#463a2c"), ("Phoenix canariensis*",),
     form="palm", base=.66, leader=.74, lean=.02, flare=.3, keep=1.0, sprays=1000, spray=1.0, frond=FEATHER | dict(many=84, long=5.0, wide=.12, open=2.6, young=1.5, arch=.95, fold=.5, dead=.08, hang=.18, vee=.25), skin=2, stubs=100, booted=.14)
tree("royal palm", "Roystonea regia", "palm", 20, 3.8, .27, "#5d8536", "#7f9a45", ("#c2bdb0", "#928c7f"), ("Roystonea *", "Archontophoenix *", "Syagrus *", "Euterpe *", "Socratea *", "Iriartea *", "Dypsis *", "Areca *", "Caryota *", "Oenocarpus *", "Wodyetia *", "Ceroxylon *", "Rhopalostylis *"),
     form="palm", base=.78, leader=.86, lean=.01, flare=.3, keep=.62, bulge=.14, sprays=380, spray=1.0, frond=FEATHER | dict(many=20, long=3.9, wide=.20, open=2.2, young=1.35, arch=1.2, fold=.35, dead=.05, hang=.8, ruffle=.24), skin=3, stubs=0, booted=.02)
tree("Mexican fan palm", "Washingtonia robusta", "palm", 21, 1.9, .20, "#6a8a3c", "#a08e5c", ("#a3937f", "#5f5243"), ("Washingtonia *", "Livistona *", "Copernicia *", "Trachycarpus *", "Chamaerops *", "Brahea *", "Pritchardia *"),
     form="palm", base=.82, leader=.93, lean=.03, flare=.7, keep=.62, sprays=130, spray=1.0, frond=dict(fan=.52, many=62, long=1.75, leaflets=38, breadth=.62, span=4.3, stalk=.42, tips=.55, open=2.4, young=1.4, dead=.32, old=-1.2, short=.85, skirt=2.2), skin=3, stubs=16, booted=.03)
tree("cabbage palm", "Sabal palmetto", "palm", 12, 2.3, .20, "#6f8c48", "#a08e5c", ("#a0988a", "#5e574b"), ("Sabal *", "Borassus *", "Corypha *", "Mauritia *", "Hyphaene *", "Bismarckia *", "Cordyline *", "Yucca *", "Pandanus *", "Dracaena *"),
     form="palm", base=.70, leader=.82, lean=.04, flare=.4, keep=.95, sprays=150, spray=1.0, frond=dict(fan=.56, many=46, long=2.1, leaflets=40, breadth=.60, span=4.7, stalk=.45, tips=.8, open=2.5, young=1.4, dead=.14, old=-.9, short=.8, skirt=.6), skin=0, stubs=40, booted=.16)
tree("tree fern", "Dicksonia antarctica", "palm", 5, 2.5, .14, "#5b8634", "#5a4632", ("#5c4a38", "#2c221a"), ("Cyathea *", "Dicksonia *", "Sphaeropteris *", "Alsophila *", "Cibotium *"),
     form="palm", base=.60, leader=.74, lean=.05, flare=.8, keep=1.0, sprays=440, spray=1.0, frond=dict(many=26, long=2.6, wide=.21, open=1.75, young=1.25, arch=1.05, fold=.12, dead=.16, leaflets=26, leaflet=.24, breadth=.30, hang=.2, vee=.02, angle=1.3, fern=8), skin=0, stubs=30, booted=.10)

for _s in SPECIES.values():
    if _s.get("autumn"):
        _s["autumn"] = list(_s["autumn"])
    else:
        _s.pop("autumn", None)
