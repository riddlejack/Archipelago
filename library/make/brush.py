"""Shrubs: `python library/make/brush.py [id ...]` (all of them without names).

The viewer grows a bush's body itself (viewer/src/plant-bush.ts). What it takes from here is what tells one bush from the next
at arm's length: two of its twigs in leaf, and one truss of its flowers. Out come, in photocopy/library/brush/:

    <id>.webp      three pictures side by side, foot at the bottom: how light each point is, and its outline; and under them which way
                   each point leans (red right, green up, half is flat) and how it shines (blue). Leaves carry no hue of
                   their own, for the tables (photocopy/flora_plants.py) say what colour a species is in each month; twigs and the
                   eyes of flowers are kept as shares of it. All are as light on the whole as the drawings they stand in for
    brush.json     what there is: names, which body it goes on, how that differs from the usual, what else it stands for

`spray` and `long` are a twig's length and a leaf's, metres; `body` is a look in plant-bush.ts; `stands_for`: see species.py.
"""

from __future__ import annotations

import json
import multiprocessing
import os
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE)]
if os.environ.get("BPY"):
    sys.path.append(os.environ["BPY"])

import math

import numpy as np
from PIL import Image

import leaves
from leaves import linear, unit
from species import T

OUT = HERE.parents[1] / "photocopy" / "library" / "brush"
PX, LEAFY, BLOOM = 256, .395, .47  # as light as the drawings of plant-sheet.ts are, on the whole
BUSHES: dict[str, dict] = {}


def bush(name: str, latin: str, body: str, spray: float, long: float, shape: str, wide: float = 1, stands_for: tuple = (), flower: dict | None = None, look: dict | None = None, **k) -> None:
    k = dict(gloss=dict(sclero=.75, shrub=.30, broadshrub=.40, sage=.12, rabbitbrush=.15, dwarf=.35, saltbush=.10, cushion=.20, creosote=.80, protea=.30, gorse=.30, broom=.20, krummholz=.35, lavender=.15)[body]) | k
    ident = latin.lower().replace(" x ", " ").replace(" ", "-")
    k = dict(twig=linear("#6b5743"), open=.95, hang=.2, stalk=.1, fill=.60, thick=.0075, twigs=T(8, .42, .5)) | k
    BUSHES[ident] = k | dict(name=name, latin=latin, body=body, spray=spray, long=long, shape=shape, wide=wide, colour=np.array([.10, .10, .10]), stands_for=list(stands_for), truss=flower, look=look or {})


def F(size: float, many: int = 1, petals: int = 5, shape: str = "~obovate", wide: float = 1.5, share: float = .3, **k) -> dict:
    """A truss `size` metres across: `many` flowers of so many petals. dome: how round it is; eye: the middle's colour as shares of the petals'; long: a tube's or a tuft's length."""
    return dict(size=size, many=many, petals=petals, shape=shape, wide=wide, share=share) | k


def great(name: str, latin: str, long: float, shape: str, wide: float, plan: dict, stands_for: tuple = (), flower: dict | None = None, torn: tuple = (0, 0), **k) -> None:
    """A herb whose every leaf is a great one, drawn by itself: its pictures are two single leaves pulled out to fill the square. `plan` is a Great in
    viewer/src/plant-great.ts, `long` a leaf's length in metres; torn: slits an edge, in the one leaf and in the other."""
    ident = latin.lower().replace(" ", "-")
    k = dict(veins=.35, ribs=16, fold=.3, curl=.1, gloss=.6) | k
    BUSHES[ident] = k | dict(name=name, latin=latin, body="great", spray=long, long=long, shape=shape, wide=wide, stands_for=list(stands_for), truss=flower, look=plan, torn=torn)


def fern(name: str, latin: str, body: str, long: float, pairs: int, half: float, outline: list, pinna: dict, plan: dict, stands_for: tuple = (), **k) -> None:
    """A fern: its pictures are two whole fronds (body "fern") or two side branches of one ("bracken"), pulled straight, foot at the bottom.
    `long` metres; `pairs` of feathers, the longest `half` its length in life, `outline` how long they are from foot to tip. `pinna`: a feather's shape, wide
    and teeth; or cut again into `cut` pairs of those. `plan`: how the viewer holds them (plant-grow.ts, plant-wild.ts)."""
    ident = latin.lower().replace(" ", "-")
    BUSHES[ident] = dict(gloss=.12) | k | dict(name=name, latin=latin, body=body, spray=long, long=long, pairs=pairs, outline=outline, pinna=pinna, stands_for=list(stands_for), truss=None, look=dict(half=half) | plan)


THREE_, FIVE, SEVEN = dict(pairs=1, size=.60, first=.42), dict(pairs=2, size=.50, first=.30), dict(pairs=3, size=.36)
YELLOW = (1.1, .85, .10)

# ---------------------------------------------------------------------------------------- hedges and woods of Europe
bush("hazel", "Corylus avellana", "broadshrub", .34, .10, "~round", 1.0, ("Corylus *", "Alnus viridis", "Hamamelis *", "Carpinus *"), teeth=13, bite=.03, open=1.0, stalk=.10, hang=.3, twigs=T(7, .42, .5))
bush("dog rose", "Rosa canina", "shrub", .24, .085, "~oval", 1.05, ("Rosa *", "Leucosidea *"), F(.055, 1, 5, "~obovate", 1.7, .26, eye=YELLOW, eyed=.24), dict(lead=.30, up=.45), teeth=9, compound=SEVEN, twigs=T(6, .42, .55), hang=.3)
# five toothed leaflets from one point, or three, on long arching canes
bush("bramble", "Rubus fruticosus", "shrub", .28, .135, "~ovate", 1.0, ("Rubus *",), F(.075, 6, 5, "~obovate", 1.5, .26, eye=(.8, .85, .5), eyed=.22), dict(up=.25, out=.85, low=[-1.0, -.5], lead=.26, cards=3, gaps=.30, shoots=[16, .34]), teeth=13, bite=.034, compound=dict(pairs=0, fingers=5, size=.56, stalks=.20, droop=.24), twigs=T(6, .40, .50, sub=0), fill=.42, open=1.0, twig=linear("#7a4a45"), hang=.30, gloss=.45)
bush("hawthorn", "Crataegus monogyna", "shrub", .20, .045, "~lobed", 1.55, ("Crataegus *", "Ribes *"), F(.06, 12, 5, "~round", 1.1, .55, eye=(.8, .7, .5), eyed=.16), twigs=T(11, .42, .45), thick=.009)
bush("blackthorn", "Prunus spinosa", "shrub", .20, .04, "~obovate", 1.0, ("Prunus *", "Cotoneaster *", "Amelanchier *", "Rhamnus *", "Frangula *"), F(.05, 7, 5, "~round", 1.05, .6, eye=(1.1, .9, .3), eyed=.16), twigs=T(12, .40, .5), thick=.010, twig=linear("#4a3c38"))
bush("guelder rose", "Viburnum opulus", "broadshrub", .32, .09, "maple", .85, ("Viburnum *", "Hydrangea *", "Sambucus *", "Acer *", "Oplopanax *", "Malva *", "Roldana *"), F(.10, 26, 5, "~round", 1.1, .30), opposite=True, twigs=T(5, .42, .5), hang=.35, stalk=.18)
bush("red dogwood", "Cornus sanguinea", "shrub", .26, .08, "~oval", 1.1, ("Cornus *", "Lonicera *", "Euonymus *", "Swida *", "Leycesteria *", "Fuchsia *"), F(.055, 22, 4, "~oval", 1.0, .3), opposite=True, twig=linear("#84403a"), twigs=T(5, .42, .55), hang=.3)
# ---------------------------------------------------------------------------------------- the Mediterranean
bush("mastic", "Pistacia lentiscus", "sclero", .20, .075, "~oval", .85, ("Pistacia *", "Schinus *", "Ceratonia *"), compound=dict(pairs=5, size=.30, end=False), twigs=T(8, .42, .45), open=.8, twig=linear("#8a4f3e"))
bush("sage-leaved rockrose", "Cistus salviifolius", "shrub", .17, .038, "~oval", 1.25, ("Cistus *", "Halimium *", "Helianthemum *", "Hypericum *"), F(.055, 1, 5, "~obovate", 1.8, .24, eye=(1.25, .85, .10), eyed=.22), opposite=True, twigs=T(8, .42, .5), hang=.1)
bush("Montpellier rockrose", "Cistus monspeliensis", "shrub", .18, .048, "~lance", 1.1, ("Cistus ladanifer", "Cistus laurifolius", "Cistus clusii"), F(.045, 3, 5, "~obovate", 1.8, .28, eye=(1.2, .85, .15), eyed=.2), opposite=True, twigs=T(8, .42, .42), hang=.15)
bush("strawberry tree", "Arbutus unedo", "sclero", .22, .085, "~oval", .85, ("Arbutus *", "Arctostaphylos *", "Heteromeles *", "Photinia *", "Lithraea *", "Rhamnus alaternus"), teeth=11, twigs=T(6, .42, .42), open=.8, hang=.05, twig=linear("#8c5a48"))
bush("kermes oak", "Quercus coccifera", "sclero", .18, .036, "~oval", 1.25, ("Quercus *", "Banksia *", "Chuquiraga *"), teeth=5, bite=.07, twigs=T(9, .42, .48), open=.8, hang=0, thick=.010)
bush("wild olive", "Olea europaea sylvestris", "sclero", .21, .052, "~lance", 1.15, ("Olea *", "Phillyrea *", "Eremophila *", "Leucadendron *", "Colliguaja *", "Tasmannia *"), opposite=True, twigs=T(8, .42, .45), open=.85, hang=.05, twig=linear("#8a8272"))
bush("caper", "Capparis spinosa", "shrub", .24, .045, "~round", 1.0, ("Capparis *", "Cercocarpus *"), F(.06, 1, 4, "~obovate", 2.2, .14), twigs=T(6, .46, .5), hang=.1)
# ---------------------------------------------------------------------------------------- North America
# grey three-toothed leaves no longer than a fingernail, in tufts up every shoot
bush("big sagebrush", "Artemisia tridentata", "sage", .125, .0185, "~trident", .8, ("Artemisia *", "Seriphidium *"), None, dict(len=[.12, .19], aspect=.38), twigs=T(30, .30, .42, sub=1, bare=.05, clear=0, vary=.3, angle=.5), fill=.62, open=.62, hang=-.05, thick=.0085, twig=linear("#5f594e"))
# switches with leaves like threads, and flat heads of small gold brushes
bush("rubber rabbitbrush", "Ericameria nauseosa", "rabbitbrush", .20, .030, "~needle", 1.0, ("Ericameria *", "Chrysothamnus *", "Artemisia filifolia", "Gutierrezia *"),
     F(.055, 36, 7, "~lance", 1.7, .62), dict(aspect=.42), twigs=T(11, .34, .5, sub=0, bare=.12, clear=.02), fill=.26, open=.50, hang=0, thick=.007, twig=linear("#74765a"), quality=68)
bush("Booth's willow", "Salix boothii", "shrub", .30, .052, "~willow", 1.25, ("Salix *",), None, dict(lead=.26, up=.80, out=.55, stray=.34, gaps=.34), twigs=T(17, .32, .45, sub=0, bare=.1, clear=.05, angle=.55), fill=.5, open=.75, hang=.2, thick=.0065, twig=linear("#55482e"))
bush("western snowberry", "Symphoricarpos occidentalis", "shrub", .17, .030, "~oval", 1.3, ("Symphoricarpos *", "Shepherdia *", "Lespedeza *"), F(.025, 6, 5, "~oval", 1.2, .22), opposite=True, twigs=T(9, .42, .5, sub=1), hang=.15, fill=.5)
bush("spicebush", "Lindera benzoin", "shrub", .28, .10, "~obovate", .95, ("Lindera *", "Litsea *", "Callicarpa *", "Asimina *", "Croton *", "Cotinus *", "Forsythia *", "Daphne *", "Uapaca *"), twigs=T(7, .42, .5), hang=.3)
bush("staghorn sumac", "Rhus typhina", "broadshrub", .52, .42, "~lance", 1.35, ("Rhus typhina", "Rhus glabra", "Rhus copallinum*", "Rhus chinensis", "Aralia *"), F(.14, 60, 5, "~round", 1.0, .16, spike=True), dict(gap=.24, cards=2, up=.35, out=.9, stray=.3, feet=4, low=[.10, .40], lobes=6, twigs=60), teeth=8, compound=dict(pairs=9, size=.24, angle=1.2), twigs=T(3, .30, .30, bare=.35), hang=.25, thick=.010, fill=.5)
bush("skunkbush sumac", "Rhus trilobata", "shrub", .20, .045, "~fan", .9, ("Rhus aromatica", "Toxicodendron *", "Potentilla *", "Dasiphora *"), F(.03, 5, 5, "~round", 1.2, .25), twigs=T(9, .42, .5), compound=THREE_)
bush("antelope bitterbrush", "Purshia tridentata", "shrub", .16, .018, "~fan", .75, ("Purshia *", "Adenostoma *", "Ceanothus cuneatus", "Coprosma *", "Adenocarpus *", "Mulguraea *", "Berberis microphylla", "Leptospermum *", "Kunzea *"), F(.028, 3, 5, "~obovate", 1.5, .4), twigs=T(13, .42, .5, sub=1), fill=.42)
bush("New Jersey tea", "Ceanothus americanus", "shrub", .20, .06, "~oval", 1.35, ("Ceanothus *", "Buddleja *", "Vitex *"), F(.055, 40, 5, "~round", 1.0, .38, spike=True), teeth=12, twigs=T(7, .42, .5))
bush("inkberry", "Ilex glabra", "sclero", .19, .042, "~obovate", 1.0, ("Ilex *", "Morella *", "Myrica *", "Buxus *", "Ruscus *", "Chrysobalanus *"), twigs=T(9, .42, .42), open=.75, hang=0)
bush("mountain laurel", "Kalmia latifolia", "sclero", .22, .085, "~oval", .88, ("Kalmia *", "Gaultheria *", "Leucothoe *", "Rhododendron caucasicum", "Rhododendron macgregoriae", "Rhododendron rubiginosum", "Ixora *"), F(.085, 16, 5, "~round", 1.5, .30), twigs=T(6, .40, .36, small=.7), open=.75, hang=.05)
bush("leadplant", "Amorpha canescens", "shrub", .22, .085, "~oval", 1.05, ("Amorpha *", "Caragana *", "Indigofera *", "Astragalus *", "Colutea *", "Sophora *", "Senna *", "Sesbania *", "Mimosa *", "Sorbus *"), F(.075, 50, 3, "~oval", 1.0, .3, spike=True), compound=dict(pairs=12, size=.11), twigs=T(7, .42, .5), hang=.1)
# ---------------------------------------------------------------------------------------- the Far East, and gardens everywhere
bush("wild azalea", "Rhododendron kaempferi", "shrub", .17, .042, "~oval", 1.1, ("Rhododendron simsii", "Rhododendron mucronulatum", "Rhododendron dauricum", "Rhododendron indicum", "Loropetalum *", "Barleria *", "Rhododendron luteum", "Rhododendron calendulaceum", "Rhododendron schlippenbachii"), F(.078, 5, 5, "~oval", 1.35, .62, eye=(.70, .52, .50), eyed=.17), twigs=T(9, .42, .42), open=.8, hang=.05)
bush("great rhododendron", "Rhododendron ponticum", "broadshrub", .30, .15, "~oval", .66, ("Rhododendron *", "Daphniphyllum *", "Nerium *", "Protea *", "Plumeria *", "Clusia *", "Cochlospermum *", "Prunus laurocerasus"), F(.13, 14, 5, "~obovate", 1.6, .40), dict(up=.6), twigs=T(5, .36, .22, small=.6, bare=.6, clear=.5, end=4), open=.95, hang=.15)
# the low ones of the mountains: leaves no longer than a finger's end, crowded at the tips of upright twigs, and small bells, six to twelve together
bush("alpenrose", "Rhododendron ferrugineum", "sclero", .115, .033, "~oval", .56, ("Rhododendron hirsutum", "Rhododendron anthopogon", "Rhododendron lapponicum", "Rhododendron myrtifolium"), F(.050, 12, 5, "~oval", 1.35, .30, eye=(.70, .58, .62), eyed=.16),
     dict(up=.75, stray=.30, gaps=.14, lead=.16, shoots=[7, .14]), twigs=T(9, .40, .36, sub=1, bare=.15, clear=.1), open=.85, hang=0, gloss=.6, fill=.55, twig=linear("#5a4636"))
bush("camellia", "Camellia japonica", "sclero", .20, .078, "~oval", 1.05, ("Camellia *", "Pittosporum *", "Ligustrum *", "Eurya *", "Gardenia *", "Osmanthus *"), F(.075, 1, 7, "~obovate", 1.9, .22, eye=YELLOW, eyed=.24), teeth=12, twigs=T(7, .42, .42), open=.85, hang=.1)
bush("Japanese pieris", "Pieris japonica", "sclero", .19, .06, "~obovate", .72, ("Pieris *", "Enkianthus *", "Lyonia *", "Berberis *", "Dodonaea *"), F(.07, 44, 5, "~oval", 1.5, .35, spike=True), twigs=T(6, .38, .24, bare=.6, clear=.45, end=4), open=.9, hang=.1)
bush("Japanese aucuba", "Aucuba japonica", "broadshrub", .28, .15, "~oval", .85, ("Aucuba *", "Fatsia *", "Skimmia *", "Coffea *", "Psychotria *", "Palicourea *"), teeth=5, opposite=True, twigs=T(4, .36, .32), open=.85, hang=.2)
# ---------------------------------------------------------------------------------------- the tropics
bush("lantana", "Lantana camara", "shrub", .22, .062, "~delta", .92, ("Lantana *", "Lippia *", "Clinopodium *", "Salvia *", "Cordia *"), F(.036, 22, 4, "~round", 1.3, .55, eye=(1.35, 1.0, .35), eyed=.45, mixed=True), teeth=12, bite=.025, opposite=True, twigs=T(6, .42, .5), hang=.25)
bush("melastome", "Melastoma malabathricum", "shrub", .24, .10, "~lance", 1.9, ("Melastoma *", "Pleroma *", "Tibouchina *", "Miconia *", "Osbeckia *", "Rhodomyrtus *"), F(.07, 1, 5, "~obovate", 1.9, .26, eye=(1.6, 1.5, .25), eyed=.18), opposite=True, twigs=T(5, .42, .45), hang=.3)
bush("Siam weed", "Chromolaena odorata", "shrub", .28, .095, "~delta", .82, ("Chromolaena *", "Baccharis *", "Barkleyanthus *", "Eupatorium *", "Ageratina *", "Pluchea *", "Psiadia *", "Bellendena *"), F(.07, 40, 7, "~lance", .8, .42), teeth=6, bite=.03, opposite=True, twigs=T(5, .44, .5), hang=.35, stalk=.16)
bush("Sodom's apple", "Calotropis procera", "broadshrub", .42, .17, "~oval", 1.15, ("Calotropis *", "Byrsonima *", "Annona *", "Curatella *", "Piliostigma *"), F(.075, 9, 5, "~delta", 1.0, .2, eye=(.75, .45, .75), eyed=.4), dict(up=.7, out=.55, gap=.19, feet=6, low=[.0, .3]), opposite=True, twigs=T(3, .30, .40, bare=.15), open=.9, hang=.0, stalk=.02, thick=.013, twig=linear("#a7a48a"))
bush("pagoda flower", "Clerodendrum paniculatum", "broadshrub", .40, .21, "~heart", .95, ("Clerodendrum *", "Ricinus *", "Hibiscus *", "Solanum *", "Mallotus *", "Macaranga *", "Butea *", "Talipariti *", "Jatropha *"), F(.24, 90, 5, "~oval", 1.0, .16, spike=True), opposite=True, twigs=T(3, .34, .42), hang=.35, stalk=.28)
bush("karonda", "Carissa spinarum", "sclero", .18, .042, "~oval", 1.35, ("Carissa *", "Flacourtia *", "Psidium *", "Scutia *", "Sideroxylon *", "Salvadora *", "Portulacaria *", "Metrosideros *", "Paliurus *"), F(.045, 6, 5, "~lance", 1.7, .28), opposite=True, twigs=T(9, .42, .45), open=.95, hang=.05)
bush("white raisin bush", "Grewia bicolor", "shrub", .24, .055, "~oval", 1.0, ("Grewia *", "Combretum *", "Ziziphus *", "Croton niveus", "Terminalia *", "Colophospermum *", "Tarchonanthus *", "Boswellia *", "Osteospermum *"), F(.03, 4, 5, "~lance", 1.5, .3), teeth=9, twigs=T(8, .44, .5), hang=.25)
bush("sweet bursaria", "Bursaria spinosa", "shrub", .19, .03, "~obovate", .85, ("Bursaria *", "Melaleuca *", "Spiraea *", "Escallonia *", "Holodiscus *"), F(.08, 44, 5, "~oval", 1.1, .5), twigs=T(11, .42, .45), hang=.1)
bush("golden wattle", "Acacia pycnantha", "shrub", .28, .12, "~lance", 1.15, ("Acacia *", "Grevillea *", "Hakea *", "Embothrium *", "Salix *"), F(.09, 60, 9, "~needle", 2.5, .6, spike=True), sickle=.25, twigs=T(8, .42, .5), hang=.45, open=.7)


# ---------------------------------------------------------------------------------------- great leaves
great("wild banana", "Musa acuminata", 1.6, "~paddle", 1.0, dict(stems=2, spread=.10, bare=.42, top=.50, leaves=8, len=.56, half=.15, stalk=.14, up=1.05, droop=.95, stem=.035), ("Musa *", "Ensete *", "Ravenala *", "Strelitzia *"), torn=(9, 20), ribs=40, gloss=.5)
great("torch ginger", "Etlingera elatior", .6, "~oval", .92, dict(stems=9, spread=.16, bare=.18, top=1, leaves=13, ranked=True, len=.24, half=.115, stalk=.03, up=.62, droop=.55, stem=.009, lean=.30), ("Etlingera *", "Alpinia *", "Aframomum *", "Hedychium *", "Hellenia *", "Costus *", "Zingiber *", "Renealmia *", "Marantochloa *", "Sasa *", "Freycinetia *", "Cheilocostus *"),
      F(.13, 44, 3, "~oval", 1.5, .4), ribs=22)
great("heliconia", "Heliconia latispatha", .9, "~paddle", 1.0, dict(stems=7, spread=.14, bare=.30, top=.62, leaves=4, ranked=True, len=.46, half=.13, stalk=.30, up=1.15, droop=.55, stem=.012, lean=.22), ("Heliconia *", "Calathea *", "Canna *", "Cordyline *"),
      F(.34, 18, 2, "~delta", .8, .5, spike=True), torn=(1, 5), ribs=36)
great("wild turmeric", "Curcuma aromatica", .5, "~oval", .95, dict(stems=5, spread=.16, bare=.02, top=.10, leaves=5, len=.95, half=.14, stalk=.32, up=1.25, droop=.45, stem=.010, lean=.2), ("Curcuma *", "Kaempferia *", "Aspidistra *"), F(.12, 30, 3, "~oval", 1.6, .4, spike=True), ribs=26)
great("false hellebore", "Veratrum album", .28, "~oval", 1.55, dict(stems=3, spread=.12, bare=.04, top=.80, leaves=9, len=.34, half=.24, stalk=.01, up=.72, droop=.35, stem=.014, lean=.1), ("Veratrum *", "Lysichiton *", "Gentiana lutea", "Verbascum *"), F(.40, 90, 6, "~oval", 1.2, .6, spike=True), ribs=5, veins=.55, long_ribs=True, gloss=.25)
great("giant taro", "Alocasia macrorrhizos", .8, "~taro", 1.0, dict(stems=2, spread=.08, bare=.06, top=.20, leaves=7, len=.46, half=.36, stalk=.95, up=1.2, droop=.4, flat=.75, stem=.03), ("Alocasia *", "Colocasia *", "Philodendron *", "Xanthosoma *", "Caladium *", "Piper *"), ribs=9, veins=.6, gloss=.7)
great("giant hogweed", "Heracleum mantegazzianum", .9, "maple", 1.05, dict(stems=2, spread=.10, bare=.02, top=.55, leaves=6, len=.42, half=.50, stalk=.70, up=.95, droop=.35, flat=.8, stem=.016), ("Heracleum *", "Angelica *", "Petasites *", "Rheum *"), F(.42, 90, 5, "~round", 1.1, 1), teeth=22, bite=.035, ribs=7, veins=.5, gloss=.25)
great("poor man's umbrella", "Gunnera insignis", 1.1, "maple", 1.15, dict(stems=2, spread=.12, bare=.0, top=.06, leaves=5, len=.62, half=.52, stalk=.95, up=1.15, droop=.25, flat=.85, stem=.04), ("Gunnera *",), teeth=30, bite=.03, ribs=7, veins=.65, gloss=.25)

# ---------------------------------------------------------------------------------------- knee-high and lower: berries, willows and birches of the cold
bush("bilberry", "Vaccinium myrtillus", "dwarf", .075, .021, "~oval", 1.15, ("Vaccinium *", "Gaylussacia *", "Alchemilla *"), teeth=11, bite=.014, twigs=T(9, .46, .5, sub=1, bare=.1), hang=.05, open=.8, fill=.55, twig=linear("#66733a"), quality=72)
bush("bearberry", "Arctostaphylos uva-ursi", "dwarf", .070, .019, "~obovate", 1.0, ("Arctous *", "Vaccinium vitis-idaea", "Vaccinium oxycoccos", "Cotoneaster microphyllus", "Rhododendron nivale", "Gaultheria procumbens", "Berberis repens", "Acaena *"),
     F(.018, 6, 5, "~round", 1.2, .10), gloss=.7, twigs=T(8, .44, .42, sub=1, bare=.05), hang=0, open=.75, twig=linear("#7a4a36"), quality=72)
bush("dwarf birch", "Betula nana", "dwarf", .085, .013, "~round", 1.12, ("Betula glandulosa", "Betula rotundifolia", "Betula *"), teeth=9, bite=.045, twigs=T(12, .42, .55, sub=1, bare=.08), hang=0, open=.9, fill=.5, twig=linear("#5d3a2c"), quality=72)
bush("Arctic willow", "Salix arctica", "dwarf", .085, .032, "~oval", 1.2, ("Salix planifolia", "Salix nivalis", "Salix orestera", "Salix lanata", "Salix pulchra", "Salix polaris", "Salix karelinii", "Salix reticulata", "Salix herbacea"),
     F(.030, 40, 5, "~oval", .8, .12, spike=True), dict(up=.70), twigs=T(7, .40, .5, sub=0, bare=.1), hang=0, open=.7, twig=linear("#6a4c30"), quality=72)
bush("mountain avens", "Dryas octopetala", "dwarf", .060, .020, "~robur", .82, ("Dryas *", "Sieversia *", "Geranium *"), F(.032, 1, 8, "~obovate", 1.45, .16, eye=YELLOW, eyed=.26), twigs=T(7, .38, .4, sub=0, end=4, bare=0), hang=0, open=.9, pleat=.02, gloss=.45, quality=72)
bush("bunchberry", "Cornus canadensis", "dwarf", .080, .046, "~oval", 1.15, (), F(.034, 1, 4, "~oval", 1.7, .22, eye=(.55, .62, .22), eyed=.22), twigs=T(2, .30, .9, sub=0, end=6, bare=.5), hang=.1, open=1.2, quality=72)

# ---------------------------------------------------------------------------------------- salt, drought and wind
bush("fourwing saltbush", "Atriplex canescens", "saltbush", .11, .030, "~lance", .95, ("Atriplex *", "Guiera *", "Krascheninnikovia *"), twigs=T(14, .40, .42, sub=1, bare=.05), hang=0, open=.65, fill=.55, twig=linear("#8d8468"))
bush("shadscale", "Atriplex confertifolia", "saltbush", .085, .014, "~round", .95, ("Atriplex hymenelytra", "Atriplex vesicaria", "Nitraria *", "Olearia *", "Catophractes *"), twigs=T(13, .40, .42, sub=1, bare=.05), hang=0, open=.8, fill=.55, twig=linear("#97907a"))
bush("pearl bluebush", "Maireana sedifolia", "saltbush", .095, .011, "~finger", 1.25, ("Maireana *", "Enchylaena *", "Anabasis *", "Tetraena *", "Arthraerua *", "Ruschia *", "Nolana *"), twigs=T(16, .36, .30, sub=1, bare=.05, clear=0), hang=0, open=.8, fill=.55, twig=linear("#8a8474"))
bush("Texas sage", "Leucophyllum frutescens", "saltbush", .11, .022, "~obovate", 1.05, ("Leucophyllum *", "Westringia *"), F(.024, 1, 5, "~round", 1.4, .34, eye=(1.3, 1.1, 1.2), eyed=.2), twigs=T(12, .40, .42, sub=1, bare=.05), hang=0, open=.8, fill=.55, twig=linear("#857a66"))
bush("renosterbos", "Dicerothamnus rhinocerotis", "saltbush", .12, .0075, "~finger", 1.1, ("Dicerothamnus *", "Leucophyta *", "Chrysocoma *", "Pentzia *", "Hudsonia *", "Azorella prolifera"), F(.022, 26, 5, "~round", 1.0, .10), twigs=T(24, .34, .34, sub=1, bare=.05, clear=0, angle=.5), hang=0, open=.4, fill=.45, twig=linear("#7d7a66"))
bush("creosote bush", "Larrea tridentata", "creosote", .17, .012, "~oval", .95, ("Larrea *",), F(.020, 1, 5, "~obovate", 1.0, .20, eye=(.8, .9, .3), eyed=.22), opposite=True, twigs=T(11, .40, .9, sub=1, bare=.2), hang=0, open=.55, fill=.32, twig=linear("#4f463c"))
bush("white bursage", "Ambrosia dumosa", "cushion", .10, .024, "~robur", 1.1, ("Ambrosia *", "Descurainia *"), F(.030, 26, 5, "~round", 1.0, .10, spike=True), twigs=T(11, .42, .45, sub=1), hang=0, open=.8, gloss=.1, fill=.5, twig=linear("#8f8a7a"))
bush("brittlebush", "Encelia farinosa", "cushion", .16, .058, "~ovate", 1.0, ("Encelia *", "Flourensia *", "Viguiera *"), F(.050, 1, 13, "~lance", 1.5, .42, eye=(.95, .62, .22), eyed=.30), twigs=T(6, .38, .38, sub=0, end=4), hang=.05, open=.9, gloss=.1, fill=.55, twig=linear("#8d8772"))
bush("California buckwheat", "Eriogonum fasciculatum", "cushion", .15, .014, "~lance", 1.0, ("Eriogonum *",), F(.032, 46, 6, "~round", 1.2, .40), twigs=T(13, .34, .32, sub=0, bare=.1, clear=.05), hang=0, open=.55, fill=.45, twig=linear("#75563f"))
bush("mountain misery", "Chamaebatia foliolosa", "cushion", .13, .070, "~oval", 1.0, ("Chamaebatiaria *",), F(.026, 1, 5, "~round", 1.4, .22, eye=YELLOW, eyed=.30), compound=dict(pairs=10, size=.30, twice=8, pinna=.075, angle=1.1), twigs=T(5, .36, .5, sub=0, end=3), hang=.1, open=.8, gloss=.45, fill=.5, twig=linear("#5e4536"))
bush("thyme", "Thymus vulgaris", "cushion", .080, .0075, "~oval", .85, ("Thymus *", "Thymbra *", "Satureja *", "Micromeria *", "Arenaria *", "Donatia *"), F(.016, 14, 4, "~round", 1.1, .30), opposite=True, twigs=T(12, .42, .55, sub=1), hang=0, open=.75, fill=.5, twig=linear("#6e5a46"), quality=72)
bush("tree spurge", "Euphorbia dendroides", "cushion", .15, .044, "~lance", .95, ("Euphorbia *", "Kleinia *"), F(.045, 12, 4, "~round", 1.25, .34), twigs=T(7, .32, .26, sub=0, bare=.35, clear=.3, end=6), hang=.05, open=1.0, gloss=.25, fill=.5, twig=linear("#7c6a50"))
bush("tragacanth", "Astragalus gummifer", "cushion", .095, .034, "~oval", .95, ("Astragalus angustifolius", "Acantholimon *", "Erinacea *", "Sarcopoterium *", "Caragana jubata", "Anarthrophyllum *", "Chuquiraga avellanedae"), F(.020, 8, 5, "~oval", 1.2, .16),
     compound=dict(pairs=6, size=.20, angle=1.0), twigs=T(10, .40, .36, sub=0, end=4), hang=-.1, open=.8, gloss=.15, fill=.5, twig=linear("#8a7a5c"))
bush("everlasting bush", "Helichrysum splendidum", "cushion", .11, .022, "~lance", 1.2, ("Helichrysum *", "Anaphalis *", "Aerva *", "Sida *"), F(.030, 30, 7, "~oval", 1.1, .28), twigs=T(11, .34, .24, sub=0, bare=.05, end=4), hang=0, open=.6, gloss=.08, fill=.55, twig=linear("#98927e"))

# ---------------------------------------------------------------------------------------- hard leaves: chaparral, mallee, coasts and mountain tops of the south
bush("greenleaf manzanita", "Arctostaphylos patula", "sclero", .17, .040, "~round", .92, ("Arctostaphylos *", "Simmondsia *"), F(.034, 16, 5, "~round", 1.3, .26), dict(wood=[.20, .062, .036], twigs=150, foot=.60, crook=.52, up=.80, stray=.36, gaps=.22), twigs=T(8, .40, .46, sub=0, bare=.15), hang=-.1, open=.85, gloss=.35, twig=linear("#8a3a26"))
bush("whitethorn", "Ceanothus cordulatus", "sclero", .15, .022, "~oval", 1.0, ("Ceanothus velutinus", "Ceanothus integerrimus"), F(.045, 44, 5, "~round", 1.0, .36, spike=True), twigs=T(11, .46, .46, sub=1, angle=1.0), hang=0, open=.75, gloss=.35, fill=.5, twig=linear("#777060"))
bush("koromiko", "Veronica salicifolia", "sclero", .22, .075, "~willow", 1.35, ("Veronica *", "Hebe *"), F(.095, 90, 4, "~oval", .9, .26, spike=True), opposite=True, twigs=T(6, .40, .34, sub=0), hang=.15, open=.75, gloss=.5)
bush("white mallee", "Eucalyptus dumosa", "sclero", .25, .085, "~gum", 1.1, ("Eucalyptus *", "Corymbia *", "Alyxia *"), F(.04, 26, 9, "~lance", .8, .14), dict(up=.45, gaps=.30, feet=7, low=[.10, .35], foot=.75), twigs=T(7, .44, .5, sub=1, bare=.2), hang=.75, open=.8, stalk=.15, gloss=.6, fill=.45, twig=linear("#7d4a34"))
bush("sea buckthorn", "Hippophae rhamnoides", "shrub", .21, .052, "~willow", .85, ("Hippophae *", "Elaeagnus *"), twigs=T(14, .36, .34, sub=1, bare=.05), hang=0, open=.75, gloss=.25, fill=.5, twig=linear("#6e6250"))
bush("sea grape", "Coccoloba uvifera", "broadshrub", .42, .135, "~round", 1.02, ("Coccoloba *",), None, dict(gaps=.14, stray=.3, up=.6), twigs=T(3, .42, .5, sub=0, end=2, bare=.2), hang=.05, open=1.1, gloss=.6, twig=linear("#5e4f40"))
bush("beach naupaka", "Scaevola taccada", "shrub", .28, .14, "~obovate", 1.05, ("Scaevola *", "Heliotropium *"), F(.026, 2, 5, "~lance", 1.2, .14), dict(gaps=.12, stray=.3, up=.7), twigs=T(4, .36, .28, sub=0, end=8, bare=.45, clear=.4), hang=.05, open=1.05, gloss=.7, stalk=.02)
bush("Phoenician juniper", "Juniperus phoenicea", "sclero", .17, .080, "~needle", 1.0, ("Juniperus *",), None, dict(up=.75, gaps=.10), scale=dict(wide=.020, side=(11, 5), angle=.55), twigs=T(10, .42, .45, sub=1, bare=.1), hang=0, open=.6, gloss=.2)
bush("coast beard-heath", "Leucopogon parviflorus", "sclero", .15, .019, "~lance", 1.25, ("Leucopogon *", "Leptecophylla *", "Prostanthera *", "Hypocalymma *", "Gaultheria mucronata"), F(.022, 12, 5, "~lance", 1.4, .24, spike=True), twigs=T(12, .42, .32, sub=1), hang=0, open=.65, gloss=.45, fill=.55)
bush("neelakurinji", "Strobilanthes kunthiana", "shrub", .21, .070, "~ovate", 1.0, ("Strobilanthes *", "Cantua *"), F(.055, 9, 5, "~round", 1.3, .44, spike=True), teeth=14, opposite=True, twigs=T(6, .42, .46, sub=0), hang=.25, open=.95, gloss=.25)

# ---------------------------------------------------------------------------------------- thorn scrub, proteas, dwarf pines, rosemary
bush("sweet thorn", "Vachellia karroo", "gorse", .24, .085, "~oval", 1.0, ("Vachellia *", "Senegalia *", "Dichrostachys *", "Mimosa *", "Neltuma *", "Calliandra *"), F(.030, 34, 5, "~lance", .55, .30, dome=1.0), dict(gaps=.26, up=.35, out=.75, low=[-.10, .25], crook=.5),
     sprig=dict(many=9, leaf=.33, open=1.1, thorns=.36, armed=.35, twig=.020, zig=.12, thorn=.012), compound=dict(pairs=4, size=.46, twice=8, pinna=.22), twigs=T(7, .42, .45, sub=0, crook=.3, bare=.1), hang=0, open=1.0, thick=.008, twig=linear("#5e4a3a"))
bush("wild jujube", "Ziziphus nummularia", "gorse", .20, .026, "~round", .95, ("Ziziphus *", "Balanites *", "Rhigozum *", "Discaria *", "Capparis *"), None, dict(gaps=.24, crook=.5), twigs=T(12, .44, .46, sub=1, angle=1.0, crook=.25), hang=.05, open=.95, gloss=.30, twig=linear("#9a8a76"))
bush("peashrub", "Caragana microphylla", "gorse", .22, .055, "~oval", 1.0, ("Caragana *", "Sophora *"), F(.026, 2, 4, "~obovate", 1.1, .30), dict(up=.75, out=.5), compound=dict(pairs=6, size=.22), twigs=T(10, .38, .40, sub=0), hang=.05, open=.75, twig=linear("#8a7a4e"))
bush("saltcedar", "Tamarix ramosissima", "broom", .36, .075, "~needle", 1.0, ("Tamarix *", "Haloxylon *", "Ammodendron *"), F(.055, 110, 5, "~round", 1.0, .40, spike=True), dict(len=[.26, .40], aspect=.46, up=.6, out=.55, stray=.35), scale=dict(wide=.016, side=(11, 5), angle=.42), twigs=T(12, .44, .42, sub=2, bare=.1, droop=.25), hang=.1, open=.55, gloss=.12, twig=linear("#7a4438"), thick=.005)
bush("tree heath", "Erica arborea", "broom", .24, .008, "~lance", .55, ("Erica *", "Calytrix *", "Parastrephia *"), F(.050, 90, 5, "~round", 1.2, .42, spike=True), dict(len=[.20, .30], aspect=.46, up=.8, out=.45), twigs=T(26, .36, .30, sub=1, bare=.03), hang=0, open=.9, gloss=.15, fill=.62, quality=72)
bush("common juniper", "Juniperus communis", "krummholz", .22, .070, "~needle", 1.0, ("Juniperus *",), None, dict(up=.55), needle=dict(many=60, long=.17, wide=.020, open=1.0, twig=.014), twigs=T(11, .42, .44, sub=1, bare=.05, clear=0), hang=0, open=.7, gloss=.35, twig=linear("#54402c"))
bush("dwarf mountain pine", "Pinus mugo", "krummholz", .30, .14, "~needle", 1.0, ("Pinus *",), None, dict(up=1.0, out=.45, stray=.24, len=[.20, .30]), needle=dict(many=110, long=.36, wide=.0085, open=.75, lie="tuft", bare=.10, twig=.024), twigs=T(6, .40, .75, sub=0, bare=.45, clear=.3, end=2, up=.4), hang=-.1, open=.65, gloss=.35, twig=linear("#50402f"))
bush("subalpine fir", "Abies lasiocarpa", "krummholz", .26, .085, "~needle", 1.0, ("Abies *", "Picea *", "Tsuga *", "Podocarpus *"), None, dict(up=.45, out=.85), needle=dict(many=60, long=.26, wide=.020, open=1.0, lie="flat", twig=.018), twigs=T(9, .44, .55, sub=1, bare=.05, clear=0, shape=.35, deep=.15, angle=.8), hang=0, open=.8, gloss=.35, twig=linear("#564a3e"))
bush("rosemary", "Salvia rosmarinus", "lavender", .17, .026, "~needle", 2.6, ("Conospermum *", "Salvia mellifera"), None, dict(aspect=.46), twigs=T(24, .36, .30, sub=0, bare=.05), hang=0, open=.85, gloss=.40, fill=.6, twig=linear("#7a6a54"))
bush("lavender", "Lavandula angustifolia", "lavender", .15, .038, "~lance", .62, ("Lavandula *",), None, dict(aspect=.42), opposite=True, twigs=T(9, .30, .22, sub=0, bare=.05), hang=0, open=.55, gloss=.10, fill=.55, twig=linear("#8a8a6a"))
bush("Jerusalem sage", "Phlomis fruticosa", "lavender", .20, .065, "~ovate", .80, ("Phlomis *", "Salvia fruticosa", "Salvia officinalis"), None, dict(aspect=.48, up=.55, out=.7, stray=.32), opposite=True, twigs=T(6, .36, .34, sub=0), hang=.12, open=.9, gloss=.05, fill=.55, twig=linear("#8f8a70"))
bush("sugarbush", "Protea repens", "protea", .24, .095, "~obovate", .60, ("Protea *", "Leucospermum *", "Leucadendron *", "Telopea *"), None, None, twigs=T(15, .26, .20, sub=0, bare=.12, end=5), hang=-.05, open=.72, gloss=.30, fill=.45, thick=.012, twig=linear("#643f36"))
bush("showy banksia", "Banksia formosa", "protea", .26, .13, "~lance", 1.15, ("Banksia *", "Dryandra *", "Hakea *", "Grevillea *"), None, None, teeth=9, bite=.16, twigs=T(11, .28, .22, sub=0, bare=.2, end=6), hang=-.02, open=.95, gloss=.45, fill=.45, thick=.012, twig=linear("#5c4a3c"))


# ---------------------------------------------------------------------------------------- ferns
LANCE, WEDGE = [(0, .35), (.12, .72), (.35, 1), (.6, .92), (.82, .58), (1, .06)], [(0, 1), (.15, .97), (.4, .78), (.7, .45), (.9, .17), (1, .03)]
fern("male fern", "Dryopteris filix-mas", "fern", .9, 24, .17, LANCE, dict(cut=13, shape="~oval", wide=1.1, half=.125, teeth=5, bite=.03), dict(many=15, out=[.55, 1.1], up=[.72, 1.02]), ("Dryopteris *", "Osmundastrum *", "Osmunda *", "Athyrium *", "Polystichum setiferum", "Dicksonia *", "Cyathea *"))
fern("sword fern", "Polystichum munitum", "fern", 1.0, 44, .085, [(0, .5), (.08, .85), (.3, 1), (.65, .9), (.88, .5), (1, .08)], dict(shape="~sword pinna", wide=1.5, teeth=16, bite=.02), dict(many=24, out=[.45, 1.0], up=[.70, 1.05]), ("Polystichum *", "Nephrolepis *", "Woodwardia *"), gloss=.22)
fern("hard fern", "Blechnum spicant", "fern", .4, 38, .075, [(0, .15), (.15, .5), (.42, 1), (.7, .88), (.9, .45), (1, .08)], dict(shape="~finger pinna", wide=1.9), dict(many=22, out=[.6, 1.15], up=[.45, .9]), ("Blechnum *", "Lomaria *", "Struthiopteris *", "Parablechnum *", "Austroblechnum *"), gloss=.25)
fern("zamia", "Macrozamia riedlei", "fern", 1.6, 46, .13, [(0, .4), (.12, .8), (.35, 1), (.7, .92), (.9, .6), (1, .3)], dict(shape="~sword pinna", wide=.95, angle=.85), dict(many=18, out=[.55, 1.05], up=[.75, 1.05]), ("Macrozamia *", "Zamia *", "Cycas *", "Encephalartos *", "Rhopalostylis *", "Euterpe *", "Calamus *", "Phoenix *"), gloss=.3)
fern("bracken", "Pteridium aquilinum", "bracken", .5, 17, .20, WEDGE, dict(cut=13, shape="~finger pinna", wide=2.3, half=.16, angle=1.25), {}, ("Pteridium *", "Dennstaedtia *", "Dicranopteris *", "Gleichenia *", "Sticherus *", "Hypolepis *"))


def frond(sp: dict, rng) -> leaves.Mesh:
    """A frond pulled straight, a unit long up y, as wide as its picture. Feathers leave the rib nearly square and lean on toward the tip; each is tipped, bent and lit its own way."""
    c, p = np.full(3, .10), sp["pinna"]
    t0, w0 = np.array(sp["outline"], float).T
    stretch = .485 / sp["look"]["half"]  # breadth in life to breadth in its picture
    kinds = [leaves.blade(p["shape"], c, p["wide"], teeth=p.get("teeth", 0), bite=p.get("bite", .012), fold=.22, curl=rng.uniform(.05, .35), wave=.03, fine=3, rng=rng) for _ in range(6)]
    parts = [leaves.rod([(0, 0, 0), (0, .5, 0), (0, .985, 0)], [.020 / stretch, .013 / stretch, .004 / stretch], c * 1.35, 6)]
    n = sp["pairs"]
    for i in range(n):
        t = (i + .55) / n
        L = float(np.interp(t, t0, w0)) * sp["look"]["half"]
        for s in (-1, 1):
            u = min(.985, t + (.25 / n if s > 0 else -.1 / n))
            a = p.get("angle", 1.18) * (1 - .38 * t**3) + rng.normal(0, .035)
            ahead = unit(np.array([s * math.sin(a), math.cos(a), rng.normal(.02, .07)]))
            light = float(np.clip(rng.normal(1, .10), .7, 1.3))
            if "cut" not in p:
                parts.append(kinds[rng.integers(6)].moved(leaves.frame(ahead, [rng.normal(0, .16), rng.normal(.10, .12), 1]) * L, np.array([0, u, .004]), light))
                continue
            across, m = np.array([-s * ahead[1], s * ahead[0], 0]), max(4, round(p["cut"] * (.35 + .65 * L / sp["look"]["half"])))
            parts.append(leaves.rod([(0, u, .002), tuple(np.array([0, u, .002]) + ahead * L)], [.0035 / stretch * 2, .0012], c * 1.25, 4))
            for j in range(m):
                q = (j + .55) / m
                l = p["half"] * L * (1 - q) ** .55 * 1.25 + .004
                for w in (-1, 1):
                    way = unit(ahead * .42 + across * w + np.array([0, 0, rng.normal(.02, .10)]))
                    parts.append(kinds[rng.integers(6)].moved(leaves.frame(way, [rng.normal(0, .2), rng.normal(.08, .15), 1]) * l, np.array([0, u, .004]) + ahead * L * q, light * float(np.clip(rng.normal(1, .07), .8, 1.2))))
    m = leaves.join(parts)
    m.v = (m.v * np.array([stretch, .985, 1]) + np.array([0, .005, 0])).astype(np.float32)
    return m



def one_leaf(sp: dict, slits: int, rng) -> leaves.Mesh:
    """A great leaf stretched to its picture's square, foot at the bottom."""
    c = np.full(3, .10)
    m = leaves.blade(sp["shape"], c, sp["wide"], teeth=sp.get("teeth", 0), bite=sp.get("bite", .012), fold=sp["fold"], curl=sp["curl"], wave=.03, fine=6, rng=rng)
    x, y, z = m.v.T
    lo, hi, half = x.min(), x.max(), np.abs(y).max()
    if sp.get("long_ribs"):  # veins that run its whole length
        o = leaves._smooth(np.array(leaves.OUTLINES[sp["shape"]], float), 6)
        m.uv = np.column_stack([np.abs(m.uv[:, 1]) * o[:, 1].max() / np.maximum(np.interp(m.uv[:, 0], o[:, 0], o[:, 1]), .01), np.full(len(x), 1.0)]).astype(np.float32)
    m.v = np.column_stack([y / half * .492, (x - lo) / (hi - lo) * .985 + .005, z]).astype(np.float32)
    rib = leaves.rod([(0, .0, .02), (0, .5, .03), (0, .97, .02)], [.015, .010, .003], c * 1.35, 6)
    return leaves.join([m, rib])


def tear(p: np.ndarray, slits: int, rng) -> np.ndarray:
    """The wind splits it from the edge along its veins, and what hangs between two splits hangs its own way."""
    n = PX
    y, x = np.mgrid[:n, :n] + .5
    u, up = np.abs(x - n / 2) / (n / 2), 1 - y / n
    for side in (-1, 1):
        here = (x - n / 2) * side > 0
        at = np.sort(rng.uniform(.10, .93, slits))
        along = up - .16 * u  # veins climb a little on their way out
        strip = np.searchsorted(at, along)
        for q in range(slits + 1):
            on = here & (strip == q)
            tilt, k = rng.normal(0, .13) * 255, rng.uniform(.86, 1.12)
            p[n:][on, 1] = np.clip(p[n:][on, 1] + tilt * np.clip(u[on] * 1.6, 0, 1), 0, 255)
            p[:n][on, :3] = np.clip(p[:n][on, :3] * (1 + (k - 1) * np.clip(u[on] * 2, 0, 1))[:, None], 0, 255)
        for t in at:
            deep, wide = rng.uniform(.10, .75), rng.uniform(.004, .022)
            cut = here & (u > deep) & (np.abs(along - t) < wide * (u - deep) / (1 - deep))
            p[:n][cut, 3] = 0
    return p


def truss(k: dict, rng) -> leaves.Mesh:
    """Flowers seen from in front, foot at the bottom, in the picture's own square. Petals are plain grey, and what else there is a share of that."""
    parts, n, white = [], k["many"], np.full(3, .30)
    R = .40 if n > 1 else 0
    one = .47 if n == 1 else min(.30, R * (1.9 if n < 10 else 1.35) / math.sqrt(n))
    for i in range(n):
        q, a = math.sqrt((i + .5) / n), i * 2.39996
        if k.get("spike"):  # a cone of them
            t = (i + .5) / n
            at = np.array([math.cos(a) * .27 * (1.05 - t) ** .8 * rng.uniform(.3, 1), .18 + .78 * t, .25 * (1 - t) * math.sin(a)])
        else:
            at = np.array([math.cos(a) * q * R, .53 + math.sin(a) * q * R, .22 * (1 - q * q)])
        face = unit(np.array([at[0] * 1.1, (at[1] - .5) * 1.1, 1.0]) + rng.normal(0, .16 if n > 1 else .05, 3))
        turn = leaves.frame(face, [0, 1, 0])
        shade = rng.uniform(.82, 1.12)
        tint = white * shade * (np.array(k["eye"]) if k.get("mixed") and q < k["eyed"] * 1.3 else 1)
        b0 = rng.uniform(0, 6.3)
        for p in range(k["petals"]):
            b = b0 + p * 6.283 / k["petals"]
            d = turn @ np.array([rng.uniform(.12, .42), math.cos(b), math.sin(b)])
            m = leaves.blade(k["shape"], tint * rng.uniform(.93, 1.06), k["wide"], fold=.08, curl=.12, fine=2, rng=rng)
            parts.append(m.moved(leaves.frame(d, face) * one, at))
        if k.get("eye") and not k.get("mixed"):
            m = leaves.blade("~round", white * np.array(k["eye"]), 1.05, fold=0, curl=0, fine=2, rng=rng)
            m.v = m.v - np.array([.5, 0, 0], np.float32)
            parts.append(m.moved(leaves.frame(turn[:, 1], face) * one * 2 * k["eyed"], at + face * one * .16))
        parts.append(leaves.rod([(0, .04, 0), (at[0] * .35, .04 + (at[1] - .04) * .5, -.02), at - face * .02], [.010, .007, .006], linear("#5c6b3a") * 1.2, 4))
    parts.append(leaves.rod([(0, 0, 0), (0, .06, 0)], .012, linear("#5c6b3a") * 1.2, 5))
    return leaves.join(parts)


def picture(shot: dict, base: float, light: float, gloss: float, deep: float = 1) -> np.ndarray:
    """Two RGBA pictures, one over the other: colours as shares of `base`, all of it `light` on the whole and its darks as much darker as `deep` says; and
    which way each point leans, right and up, with how it shines."""
    from scipy import ndimage
    a = shot["what"][..., 3] / 255.0
    rgb = (shot["colour"][..., :3] / 255.0) ** 2.2 / base
    solid = a > .5
    rgb = rgb * (rgb.mean(-1, keepdims=True) / rgb[solid].mean()) ** (deep - 1)
    # the drawing sheet is kept as it is read, in even steps of light
    for _ in range(4):  # (white thorns are cut off at white, and the leaves make up for it)
        rgb = np.clip(rgb * light / max(rgb[solid].mean(), 1e-4), 0, 1)
    i = ndimage.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    lean = np.dstack([shot["facing"][..., :2] / 255.0, gloss * (shot["what"][..., 0] > 128), np.ones(a.shape)])[tuple(i)]
    return (np.vstack([np.dstack([rgb[tuple(i)], a]), lean]) * 255 + .5).astype(np.uint8)


def make(ident: str, sp: dict, tmp: Path) -> dict:
    import bake
    from pack import fitted, seeded
    rng = np.random.default_rng(seeded(ident))
    bake.begin(20)
    big, whole = sp["body"] == "great", sp["body"] in ("fern", "bracken")
    mats = bake.looks(.20, shade=.55) if whole else bake.looks(sp["veins"], sp["ribs"], shade=.30) if big else bake.looks(.30 if not sp.get("compound") else .12, shade=.70)
    out, cover = [], []
    for k in range(3 if sp["truss"] else 2):
        m = frond(sp, rng) if whole else one_leaf(sp, k, rng) if big and k < 2 else fitted(leaves.assemble(sp, leaves.spray(sp, rng), rng) if k < 2 else truss(sp["truss"], rng), None)[0]
        o = bake.put(m)
        p = picture(bake.shoot(o, mats, (-.5, 0, .5, 1), (PX, PX), tmp), *((.10, LEAFY, sp["gloss"], 1.25 if big else 1.8) if k < 2 else (.30, BLOOM, .15, 1.3)))
        if big and k < 2 and sp["torn"][k]:
            p = tear(p, sp["torn"][k], rng)
        bake.drop(o)
        out.append(p)
        cover.append(round(float((p[:PX, :, 3] > 127).mean()), 3))
    OUT.mkdir(parents=True, exist_ok=True)
    f = OUT / f"{ident}.webp"
    Image.fromarray(np.hstack(out)).save(f, quality=sp.get("quality", 82), method=6, exact=True, alpha_quality=80)
    L = sp["spray"]
    look = sp["look"] if big or whole else dict(len=[round(L * .78, 3), round(L * 1.2, 3)], gap=round(L * .56, 3), aspect=.5) | sp["look"]
    row = dict(name=sp["name"], latin=sp["latin"], body=sp["body"], look=look, size=f.stat().st_size, cover=cover)
    if sp["truss"]:
        row["bloom"] = dict(share=sp["truss"]["share"], len=sp["truss"]["size"]) | (dict(spike=True) if sp["truss"].get("spike") else dict(dome=True) if sp["truss"]["many"] > 6 else {})
    row["for"] = sp["stands_for"]
    return row


def _one(ident: str) -> tuple[str, dict]:
    with tempfile.TemporaryDirectory() as tmp:
        return ident, make(ident, BUSHES[ident], Path(tmp))


def main(names: list[str]) -> None:
    f = OUT / "brush.json"
    index = json.loads(f.read_text()) if f.is_file() else dict(photocopy_brush=1, licence="CC0-1.0", assets={})
    with multiprocessing.get_context("spawn").Pool(min(len(names or BUSHES), os.cpu_count() or 1), maxtasksperchild=1) as pool:
        for ident, row in pool.imap_unordered(_one, names or list(BUSHES)):
            index["assets"][ident] = row
            print(f"{ident}: {row['size'] // 1024} KB, cover {row['cover']}", flush=True)
    index["assets"] = {k: index["assets"][k] for k in sorted(index["assets"]) if k in BUSHES}
    f.write_text(json.dumps(index, separators=(",", ":"), ensure_ascii=False).replace('},"', '},\n"'), encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1:])
