"""The plants of the world's floras, brush first in each part and then what flowers among it.

One a line: common name | latin name | form | leaf colour, or flower colour with the leaf after a stroke | height in m |
how broad for its form | how many to a square metre where it is at home, by ground (S scrub, G open grass, F forest floor,
T soil, A sand, R rock, V gravel, C crops, M mown) | the floras it belongs to (`flora_where.py`), `!` where it is what one
goes there to see, `:.5` where it is less common | what else is known:

  m=6-8          months in flower, as the north has them (a southern November is a 5)      size=.04 eye=#5a3010  a flower's
                 width in m and the colour of its middle      bloom=#c060a0@6-8  a bush's flowers
  aut=#a03010    its colour in autumn      bare  it stands leafless in winter      dry=#a09060  its colour at summer's end
  e=900-2400     metres above the sea      t=-300..100  metres from the treeline      lat=.. lon=..  no farther than that
  wet=.5-8       metres from fresh water   fed  on river bars, as they settle      sea  only by salt water      tide  in mangroves
  salt=.1-1.8    on a sheltered salt shore, metres above the tide
  slope=60       the steepest it holds to  nat  brought by people, and at home now

Colours are what a crown looks like from a few steps off, as sRGB: darker and greyer than a leaf in the hand.
"""

PLANTS = """
# ---- western North America: sage, mountains, deserts
big sagebrush | Artemisia tridentata | sage | #7b8073 | .4-1.3 | 1 | S.6 G.16 T.09 R.02 | sagebrush! coplateau:.5 rockies:.35 palouse:.6 sierra:.15 | e=300-2900
low sagebrush | Artemisia arbuscula | cushion | #666b5b | .18-.40 | 1 | S.30 T.10 R.05 G.03 | sagebrush:.5 | e=900-3000
antelope bitterbrush | Purshia tridentata | shrub | #5f664a | .5-1.5 | 1.1 | S.09 G.018 T.02 R.02 F.02 | sagebrush:.7 rockies:.4 palouse:.5 sierra:.35 | bloom=#cdbf5a@5-6 e=300-2700
rubber rabbitbrush | Ericameria nauseosa | rabbitbrush | #6b7355 | .4-1.2 | 1 | S.10 G.018 T.05 V.02 | sagebrush:.85 coplateau:.7 palouse:.6 shortgrass:.6 arizona:.3 rockies:.2 | bloom=#dcbc24@8-10 e=300-2800
arrowleaf balsamroot | Balsamorhiza sagittata | balsamroot | #dfae17/#5f6b48 | .3-.65 | 1 | S.22 G.20 F.03 | sagebrush! rockies palouse nrockies:.4 | m=5-6 size=.08 eye=#8a5a10
silvery lupine | Lupinus argenteus | lupine | #6c62b4/#5b6b4c | .3-.7 | 1 | G.20 S.18 F.08 | sagebrush rockies coplateau:.3 arizona:.4 nrockies:.5 | m=6-8 size=.014
scarlet paintbrush | Castilleja miniata | paintbrush | #c5371f | .3-.6 | 1 | G.08 S.07 F.03 | rockies nrockies sagebrush:.6 sierra:.5 cascade:.6 | m=6-8
Wyoming paintbrush | Castilleja linariifolia | paintbrush | #c9381c | .3-.8 | 1 | S.08 G.05 T.03 | sagebrush coplateau:.7 | m=6-9
sulphur buckwheat | Eriogonum umbellatum | umbel | #c9b530/#6a6f52 | .15-.35 | 1 | S.14 G.08 R.10 T.08 | sagebrush:.8 rockies:.6 sierra:.6 sierralp:.7 | m=6-8 size=.05
sticky geranium | Geranium viscosissimum | disc | #b06aa8 | .3-.7 | 1 | G.12 F.08 S.06 | rockies nrockies:.7 sagebrush:.4 palouse:.5 | m=6-8 size=.034
showy goldeneye | Heliomeris multiflora | aster | #d9a81a | .4-.9 | 1 | G.08 F.05 S.05 | rockies:.8 arizona sagebrush:.4 | m=7-9 size=.035
scarlet gilia | Ipomopsis aggregata | spike | #c93a28 | .3-.9 | 1 | S.07 G.06 T.05 | sagebrush:.6 rockies:.6 arizona coplateau:.5 | m=6-8 size=.02
roundleaf snowberry | Symphoricarpos rotundifolius | shrub | #55664a | .5-1.2 | 1 | F.10 S.14 G.012 | rockies sagebrush:.35 arizona:.4 | aut=#8a7a3c bare e=1300-3000
Saskatoon serviceberry | Amelanchier alnifolia | shrub | #64734f | 1.0-2.6 | .9 | F.035 S.05 G.004 | rockies:.8 nrockies:.7 palouse:.8 shortgrass:.4 tallgrass:.3 | bloom=#dcdcd6@5-6 aut=#b07a28 bare e=200-2600
grouse whortleberry | Vaccinium scoparium | dwarf | #55702e | .10-.25 | 1.4 | F1.2 S.3 | rockies:.9 | aut=#9a3a20 t=-900..100
thinleaf huckleberry | Vaccinium membranaceum | dwarf | #4c6a2c | .25-.8 | .8 | F.55 S.4 | nrockies! pnw:.7 cascade:.6 rockies:.35 | aut=#a02c1a bare e=700-2300
shrubby cinquefoil | Dasiphora fruticosa | shrub | #55663a | .3-.9 | 1.1 | S.12 G.030 V.02 | rockies:.7 nrockies:.7 tianshan:.4 tibetmeadow! hengduan:.6 altaialp:.5 himalp:.4 siberia:.3 borealna:.3 mongolia:.4 | bloom=#ddb520@6-9 aut=#8a6a30 bare
creeping Oregon grape | Berberis repens | dwarf | #3e5532 | .10-.30 | 1.2 | F.40 S.08 | rockies:.6 arizona:.6 nrockies:.4 coplateau:.2 | bloom=#d8b820@4-6 aut=#7a3428
russet buffaloberry | Shepherdia canadensis | shrub | #566246 | .6-1.8 | 1 | F.08 S.08 | nrockies rockies:.5 borealna:.6 | aut=#8f8040 bare
kinnikinnick | Arctostaphylos uva-ursi | dwarf | #3c5230 | .05-.15 | 1.6 | F.7 S.5 R.2 | nrockies:.8 rockies:.4 borealna:.6 barrens! taiga:.4 alpalp:.4 siberia:.3 scotalp:.3 tundra:.2 | bloom=#d8a8a8@4-6
Rocky Mountain maple | Acer glabrum | shrub | #45632c | 1.4-3 | .9 | F.02 S.02 | rockies:.5 nrockies:.5 | aut=#b05a24 bare e=900-2900
Booth's willow | Salix boothii | shrub | #5a6f3c | .8-2.6 | 1 | G.07 S.07 V.012 | rockies sagebrush:.6 nrockies:.7 | wet=.6-18 aut=#b09232 bare
coyote willow | Salix exigua | wand | #6d7d57 | .3-1.3 | 1 | V.30 G.035 T.02 A.06 | rockies sagebrush coplateau mojave:.8 sonoran:.8 arizona palouse shortgrass texas:.5 nrockies:.6 chihuahua:.7 sierra:.6 calgrass:.6 chaparral:.5 | fed aut=#b8a040
fireweed | Chamaenerion angustifolium | fireweed | #b54fa0 | .6-1.6 | 1 | F.08 S.10 G.05 V.03 | nrockies rockies:.6 borealna! taiga pnw:.7 cascade:.6 siberia celtic:.5 heath:.4 alps:.6 tundra:.3 iceland:.3 caucasus:.4 japan:.2 sierra:.2 appalachia:.2 himwest:.3 | m=7-9 size=.025
beargrass | Xerophyllum tenax | lily | #dcd8c2/#5c6b45 | .6-1.3 | 1 | F.10 S.08 G.08 | nrockies! pnw:.5 cascade:.7 | m=6-8 size=.10
glacier lily | Erythronium grandiflorum | lily | #e2bf1e | .15-.30 | 1 | G.45 F.15 S.15 | nrockies cascade rockies:.6 rockalp:.6 | m=5-7 size=.05
Colorado blue columbine | Aquilegia coerulea | bell | #9aa6d6 | .3-.6 | 1 | F.08 G.06 R.05 S.04 | rockies:.7 rockalp:.7 | m=6-8 size=.055
heartleaf arnica | Arnica cordifolia | disc | #ddb01c | .2-.45 | 1 | F.30 | rockies nrockies:.8 | m=6-7 size=.05 eye=#c08a10
alpine forget-me-not | Eritrichium nanum | mossy | #5a7fd0 | .03-.08 | 1 | G.35 R.15 S.2 | alpalp:.4 | m=6-7 size=.03
hairy forget-me-not | Eritrichium villosum | mossy | #5a7fd0 | .03-.08 | 1 | G.35 R.15 S.2 | altaialp:.4 | m=6-7 size=.03
alpine forget-me-not | Eritrichium argenteum | mossy | #5a7fd0 | .03-.08 | 1 | G.35 R.15 S.2 | rockalp! | m=6-7 size=.03
alpine sunflower | Hymenoxys grandiflora | disc | #e0b21a/#6a7258 | .10-.28 | 1 | G.28 R.12 S.15 | rockalp! | m=6-8 size=.06
moss campion | Silene acaulis | mossy | #cf6aa6 | .03-.06 | 1 | G.30 R.28 S.2 V.1 | rockalp tundra alpalp scotalp iceland fell:.6 cascade:.4 | m=6-8 size=.045
sky pilot | Polemonium viscosum | bell | #6a62b8 | .10-.25 | 1 | R.12 G.10 V.08 | rockalp sierralp:.6 | m=6-8 size=.03
alpine avens | Geum rossii | disc | #dcb41e/#4d6233 | .08-.22 | 1 | G.5 S.3 R.08 | rockalp | m=6-8 size=.03 aut=#a03a1c
planeleaf willow | Salix planifolia | dwarf | #536a38 | .3-1.0 | .8 | G.16 S.4 | rockalp rockies:.3 borealna:.3 | aut=#b08a2c bare t=-500..300
snow willow | Salix nivalis | dwarf | #4c6430 | .03-.08 | 1.8 | G.6 S.8 R.2 | rockalp cascade:.4 | aut=#a8902c bare
white mountain-avens | Dryas octopetala | dwarf | #4a5b36 | .04-.10 | 1.7 | S.9 G.4 R.35 V.2 | tundra! alpalp:.8 iceland:.7 fell:.7 altaialp:.6 tianalp:.3 | bloom=#dedace@6-7 aut=#7a5230
Hooker's mountain-avens | Dryas hookeriana | dwarf | #4a5b36 | .04-.10 | 1.7 | S.9 G.4 R.35 V.2 | rockalp! | bloom=#dedace@6-7 aut=#7a5230
common juniper | Juniperus communis | krummholz | #43563c | .3-.9 | 1 | F.05 S.09 R.05 G.006 | rockalp:.8 rockies:.4 taiga:.6 heath:.35 alps:.5 alpalp:.9 celtic:.25 europe:.4 cantabria:.5 england:.2 nrockies:.4 caucalp:.6 iceland:.4 medmont:.6 scotalp:.7 borealna:.3 fell:.6 balkans:.5 | slope=60
subalpine fir krummholz | Abies lasiocarpa | krummholz | #35482f | .4-1.4 | 1 | S.06 R.02 G.006 | rockalp:.8 cascade:.8 | t=-150..250
greenleaf manzanita | Arctostaphylos patula | sclero | #55693a | .6-1.6 | 1 | S.24 F.05 R.04 | sierra! coplateau:.4 arizona:.3 | bloom=#d8b0b4@4-6 e=700-2900 slope=58
pointleaf manzanita | Arctostaphylos pungens | sclero | #58694a | .8-2.0 | 1 | S.18 R.04 F.06 G.006 | arizona! coplateau:.15 madrean:.5 chihuahua:.2 | bloom=#d9b9bb@1-4 e=900-2300 slope=58
shrub live oak | Quercus turbinella | sclero | #55614a | 1.0-2.6 | 1 | S.16 F.05 R.03 G.005 | arizona! coplateau:.3 | e=700-2100 slope=58
Gambel oak | Quercus gambelii | shrub | #4c6430 | 1.2-3 | 1 | S.09 F.05 G.006 | arizona:.7 rockies:.35 coplateau:.4 | aut=#a8602a bare e=1500-2800
banana yucca | Yucca baccata | swords | #5f694c | .3-.7 | 1 | S.014 R.018 F.012 T.010 G.003 | arizona:.8 coplateau:.6 mojave:.4 chihuahua:.4 | e=700-2400 slope=55
Parry's agave | Agave parryi | rosette | #6f7a6a | .3-.6 | 1 | S.04 R.05 F.01 | arizona:.8 madrean:.5 chihuahua:.4 | e=1100-2500 slope=58
Engelmann's prickly pear | Opuntia engelmannii | pricklypear | #5f7048 | .4-1.2 | 1 | S.05 R.03 T.03 G.012 | arizona:.8 sonoran! chihuahua! texas:.5 mojave:.2 | bloom=#dcb428@4-6 e=0-2000
Mexican cliffrose | Purshia stansburyana | shrub | #4c5636 | .8-2.4 | .9 | S.05 R.04 F.02 | coplateau:.8 arizona:.6 | bloom=#e0d9b8@5-6 e=1000-2500 slope=60
fernbush | Chamaebatiaria millefolium | shrub | #5d684c | .6-1.6 | 1 | S.05 R.03 F.02 | arizona:.4 coplateau:.3 | bloom=#dedace@7-9
orange globemallow | Sphaeralcea munroana | poppy | #cf6a35/#6e7560 | .3-.7 | 1 | S.10 T.10 G.06 | coplateau! sagebrush:.4 mojave:.7 sonoran:.6 | m=4-7 size=.03
spear globemallow | Sphaeralcea hastulata | poppy | #cf6a35/#6e7560 | .3-.7 | 1 | S.10 T.10 G.06 | chihuahua:.4 arizona:.3 | m=4-7 size=.03
blackbrush | Coleogyne ramosissima | sage | #62634d | .3-.9 | 1 | S.22 T.08 R.03 V.01 G.03 | coplateau! mojave:.6 | e=700-2000
fourwing saltbush | Atriplex canescens | saltbush | #7f8574 | .4-1.4 | 1 | S.11 T.06 G.05 A.012 | coplateau! mojave:.5 sagebrush:.4 shortgrass:.5 chihuahua:.6 sonoran:.3 | e=0-2300
shadscale | Atriplex confertifolia | saltbush | #7b7d69 | .25-.7 | 1 | S.16 T.09 G.03 | sagebrush:.4 coplateau:.6 mojave:.4 | e=600-2100
sand sagebrush | Artemisia filifolia | rabbitbrush | #717a68 | .5-1.2 | 1 | A.07 S.05 T.03 | coplateau:.5 shortgrass:.8 chihuahua:.4 | e=600-2000
Mormon tea | Ephedra viridis | broom | #70764f | .3-1.0 | 1 | S.04 R.03 T.03 A.01 | coplateau:.7 mojave:.7 arizona:.2 | slope=58
narrowleaf yucca | Yucca angustissima | swords | #6b7258 | .2-.5 | .9 | S.010 A.012 T.008 G.004 | coplateau:.7 | e=900-2200
claret cup cactus | Echinocereus triglochidiatus | hedgehog | #6b7560 | .08-.25 | 1.3 | R.03 S.025 T.012 | coplateau:.6 arizona:.6 mojave:.3 chihuahua:.4 | bloom=#cf2f22@4-6 e=700-2700 slope=62
plains prickly pear | Opuntia polyacantha | pricklypear | #69704f | .08-.22 | 1.4 | S.025 T.02 G.02 R.015 | coplateau shortgrass! sagebrush:.4 | bloom=#ddc032@5-7 e=300-2500
prince's plume | Stanleya pinnata | goldenrod | #dfc23a/#75806a | .6-1.4 | 1 | S.03 T.05 | coplateau sagebrush:.4 mojave:.5 | m=5-7 size=.05
desert primrose | Oenothera pallida | poppy | #dcdad2/#6d7a5c | .08-.18 | 1 | A.05 T.04 S.02 | coplateau mojave:.6 shortgrass:.3 | m=4-7 size=.06
palmer penstemon | Penstemon palmeri | foxglove | #d8b4bf/#7a8672 | .6-1.4 | 1 | S.04 V.04 T.03 | coplateau:.8 mojave:.5 arizona:.4 | m=5-7 size=.03
Eaton's firecracker | Penstemon eatonii | foxglove | #c8321f/#66743f | .4-.9 | 1 | S.04 R.03 T.02 | coplateau:.6 mojave:.5 arizona:.5 sonoran:.3 | m=2-6 size=.024
creosote bush | Larrea tridentata | creosote | #4f5a2c | .8-2.2 | 1 | S.09 T.05 V.025 G.02 R.01 | mojave! sonoran! chihuahua! | bloom=#d6b42a@3-5 e=-90-1500
Joshua tree | Yucca brevifolia | yucca | #5d6b4a | 2.0-7 | 1 | S.010 T.006 G.003 | mojave! | e=700-2000
Mojave yucca | Yucca schidigera | yucca | #6a7550 | .9-2.6 | 1 | S.018 T.010 R.006 | mojave:.8 sonoran:.15 chaparral:.2 | e=100-1700
white bursage | Ambrosia dumosa | cushion | #7c7d69 | .2-.5 | 1 | S.24 T.14 V.05 R.03 | mojave! sonoran:.6 | e=-60-1300
brittlebush | Encelia farinosa | cushion | #82897a | .4-1.0 | .9 | R.09 S.10 T.05 V.03 | sonoran! mojave:.7 chaparral:.2 | bloom=#e0b020@2-5 e=-60-1000 slope=60 lat=24..35.4
triangle-leaf bursage | Ambrosia deltoidea | cushion | #6a7257 | .25-.6 | 1 | S.22 T.12 R.04 | sonoran | e=0-1000
desert holly | Atriplex hymenelytra | saltbush | #98998a | .2-.6 | 1 | T.05 V.03 S.05 | mojave:.6 | e=-80-900
teddy bear cholla | Cylindropuntia bigelovii | cholla | #8b8a5e | .7-1.8 | 1 | S.03 T.015 R.02 V.01 | sonoran! mojave:.6 | e=0-1100
buckhorn cholla | Cylindropuntia acanthocarpa | cholla | #6f744e | .7-1.8 | 1 | S.02 T.012 R.01 G.006 | sonoran:.8 mojave:.6 arizona:.2 | e=0-1300
saguaro | Carnegiea gigantea | saguaro | #54693f | 1.5-11 | 1 | S.0045 R.0040 T.002 | sonoran:2! | bloom=#dedccc@5-6 e=0-1350 lon=-116..-109 slope=60
ocotillo | Fouquieria splendens | ocotillo | #55683a | 1.8-5 | 1 | S.010 R.008 T.005 | sonoran! chihuahua! mojave:.3 | bloom=#cd3f22@3-6 e=0-1700 slope=60
fishhook barrel cactus | Ferocactus wislizeni | barrel | #5c6c42 | .4-1.3 | 1 | S.008 R.008 T.004 | sonoran:.8 chihuahua:.3 | bloom=#d07a22@7-9 e=0-1400
California barrel cactus | Ferocactus cylindraceus | barrel | #7d6a4a | .4-1.4 | .9 | R.010 S.005 | mojave:.6 sonoran:.4 | e=0-1300 slope=62
jojoba | Simmondsia chinensis | sclero | #5d6b4a | .7-2 | 1 | S.03 R.03 T.01 | sonoran:.7 chaparral:.15 | e=0-1500
fairy duster | Calliandra eriophylla | creosote | #5a6640 | .3-.8 | 1 | S.06 R.04 G.02 | sonoran:.5 arizona:.3 | bloom=#cf7a93@2-5 e=300-1500
Mexican gold poppy | Eschscholzia californica mexicana | poppy | #e08f16/#6a7a5c | .12-.3 | 1 | S.30 T.30 G.25 R.1 | sonoran! mojave:.7 arizona:.3 chihuahua:.4 | m=2-4 size=.045
Coulter's lupine | Lupinus sparsiflorus | lupine | #6a63b8 | .2-.45 | 1 | S.18 T.16 V.05 | sonoran mojave:.6 | m=1-4 size=.01
desert marigold | Baileya multiradiata | disc | #e2b91a/#7f8874 | .2-.45 | 1 | T.09 S.08 V.06 G.05 | sonoran mojave chihuahua arizona:.3 | m=3-10 size=.045
desert dandelion | Malacothrix glabrata | disc | #e3d467 | .1-.35 | 1 | A.25 T.18 S.12 | mojave! sonoran:.4 | m=3-5 size=.04
sand verbena | Abronia villosa | clover | #c25aa8 | .1-.25 | 1 | A.25 T.06 | mojave sonoran | m=2-5 size=.05
desert senna | Senna armata | broom | #7a7c40 | .5-1.1 | 1 | S.02 V.03 T.015 | mojave:.4 | bloom=#dcab1c@4-6 e=0-1000
lechuguilla | Agave lechuguilla | rosette | #66764a | .3-.55 | .9 | R.14 S.12 T.03 | chihuahua! | e=400-2000 slope=62
sotol | Dasylirion wheeleri | swords | #75836e | .8-1.7 | 1 | R.022 S.025 G.006 | chihuahua arizona:.4 madrean:.3 | e=900-2000 slope=62
soaptree yucca | Yucca elata | yucca | #75805f | 1.0-4 | 1 | G.012 A.02 S.010 T.006 | chihuahua! sonoran:.2 | bloom=#dedbc8@5-7 e=500-1900
tarbush | Flourensia cernua | shrub | #59642f | .5-1.4 | .9 | S.07 T.05 | chihuahua:.8 | e=700-1900
candelilla | Euphorbia antisyphilitica | wand | #7f8b70 | .3-.8 | 1 | R.08 S.05 | chihuahua:.7 mexico:.3 | e=200-1500
Texas sage | Leucophyllum frutescens | saltbush | #7d8574 | .6-1.8 | .9 | R.03 S.05 | chihuahua:.7 texas:.3 | bloom=#a878b4@6-10 e=0-1200
guajillo | Senegalia berlandieri | shrub | #5c6e3c | 1-2.6 | .9 | S.05 R.02 | chihuahua:.5 texas:.2 | bloom=#dcd9bc@2-4 e=0-900
curlycup gumweed | Grindelia squarrosa | aster | #d9ae1e | .3-.8 | 1 | G.05 T.08 S.04 | shortgrass sagebrush:.3 rockies:.2 | m=7-9 size=.03
desert rose mallow | Hibiscus denudatus | poppy | #d8b8cf | .2-.6 | 1 | R.04 S.03 | chihuahua:.4 sonoran:.4 | m=2-10 size=.04

# ---- California and the Pacific coast
chamise | Adenostoma fasciculatum | sclero | #4d5732 | .8-2.6 | .9 | S.42 R.12 F.03 G.004 | chaparral! | bloom=#d8d2bd@5-6 e=0-1700 slope=62
bigberry manzanita | Arctostaphylos glauca | sclero | #65725c | 1-3.2 | .9 | S.08 R.03 F.03 | chaparral | bloom=#dcc4c4@1-3 e=200-1700 slope=60
buckbrush | Ceanothus cuneatus | sclero | #525d3a | .8-2.4 | .9 | S.09 F.03 R.02 | chaparral sierra:.4 calgrass:.4 | bloom=#cdd0e0@3-5 e=50-1700 slope=60
blueblossom | Ceanothus thyrsiflorus | sclero | #3d5630 | 1-3.2 | .9 | S.06 F.04 | redwood:.8 chaparral:.3 | bloom=#7f93d0@3-6 e=0-700 slope=60
toyon | Heteromeles arbutifolia | sclero | #42572e | 1.4-3.4 | .8 | S.03 F.02 R.01 | chaparral:.8 calgrass:.3 | bloom=#d8d6c6@6-7 e=0-1300 slope=60
California sagebrush | Artemisia californica | sage | #6d7763 | .5-1.4 | .9 | S.16 R.06 G.014 | chaparral! redwood:.15 | e=0-800 slope=60
coyote brush | Baccharis pilularis | shrub | #4a6134 | .5-2 | 1.1 | S.12 G.018 A.02 | chaparral:.8 redwood! calgrass:.3 | e=0-800
California buckwheat | Eriogonum fasciculatum | cushion | #6c6f4f | .4-1 | .9 | S.12 R.07 T.03 | chaparral:.9 mojave:.2 | bloom=#d8c0b4@5-10 dry=#8a5a3a e=0-1900 slope=60
black sage | Salvia mellifera | lavender | #5c6a4c | .7-1.8 | .8 | S.10 R.04 | chaparral:.8 | bloom=#b4aecf@4-7 e=0-1200
western poison oak | Toxicodendron diversilobum | shrub | #4a662c | .5-1.8 | 1 | F.10 S.06 | chaparral:.6 redwood:.6 sierra:.3 calgrass:.5 | aut=#b0381e bare e=0-1500
chaparral yucca | Hesperoyucca whipplei | swords | #7f8c7c | .5-1.0 | 1 | R.03 S.02 | chaparral:.6 sierra:.15 | bloom=#dcd8c4@4-6 e=0-2000 slope=66
California poppy | Eschscholzia californica | poppy | #e48a12/#6f7f66 | .15-.4 | 1 | G.35 S.12 T.15 A.03 | chaparral! calgrass! redwood:.7 sierra:.4 | m=3-7 size=.05
arroyo lupine | Lupinus succulentus | lupine | #5f58b4 | .3-.8 | 1 | G.16 S.06 T.08 | chaparral calgrass | m=2-5 size=.014
sticky monkeyflower | Diplacus aurantiacus | foxglove | #d68a35 | .4-1 | 1 | S.06 R.05 F.02 | chaparral redwood:.6 | m=3-7 size=.03
seaside daisy | Erigeron glaucus | disc | #b9a6cf | .1-.3 | 1 | G.16 R.12 S.08 | redwood chaparral:.5 | sea m=4-8 size=.045 eye=#c89a1c
goldfields | Lasthenia californica | disc | #e3b81c | .08-.25 | 1 | G.9 T.3 | calgrass! chaparral:.6 | m=3-5 size=.022 eye=#c89010
hummingbird sage | Salvia spathacea | spike | #a8385f | .3-.8 | 1 | F.10 S.04 | chaparral:.6 | m=3-6 size=.025
farewell to spring | Clarkia amoena | poppy | #cf86ab | .2-.6 | 1 | G.14 S.08 | redwood:.8 calgrass:.5 | m=5-8 size=.045
California aster | Corethrogyne filaginifolia | aster | #a898c8 | .2-.7 | 1 | S.06 G.05 R.03 | chaparral redwood:.5 | m=7-10 size=.03 eye=#c8a02a
mountain misery | Chamaebatia foliolosa | cushion | #46592f | .2-.5 | 1 | F.6 S.3 | sierra | bloom=#dcd9cd@5-7 e=700-2100
whitethorn ceanothus | Ceanothus cordulatus | sclero | #6a7a66 | .5-1.4 | 1.2 | S.14 F.05 R.03 | sierra | bloom=#dadad2@5-7 e=1100-2900 slope=58
huckleberry oak | Quercus vacciniifolia | sclero | #4f6038 | .5-1.4 | 1.2 | S.14 R.06 F.05 | sierra:.8 | e=1500-3000 slope=62
Sierra lupine | Lupinus grayi | lupine | #7a70c0/#75806a | .2-.4 | 1 | F.12 S.14 G.10 | sierra | m=5-7 size=.013
mule's ears | Wyethia mollis | balsamroot | #dcae1c/#75806a | .3-.7 | 1 | S.14 G.12 F.05 | sierra! | m=5-7 size=.07
Sierra shooting star | Primula jeffreyi | bell | #b45aa0 | .2-.5 | 1 | G.16 | sierra sierralp | m=5-7 size=.03
mountain pride | Penstemon newberryi | foxglove | #c2365f | .15-.3 | 1 | R.10 V.04 | sierra sierralp:.7 | m=6-8 size=.026
Sierra willow | Salix orestera | dwarf | #6d7c5c | .4-1.4 | .8 | G.10 S.16 | sierralp | wet=.5-25 aut=#b39534 bare
white mountain heather | Cassiope mertensiana | heather | #3f5330 | .10-.28 | 1.2 | S.7 G.2 R.25 | sierralp cascade nrockies:.2 rockalp:.2 | bloom=#dedede@6-8
red mountain heather | Phyllodoce breweri | heather | #46592f | .10-.3 | 1.2 | S.6 G.15 R.2 | sierralp | bloom=#c05a8c@6-8
salal | Gaultheria shallon | sclero | #3c5a2c | .4-1.5 | 1 | F.35 S.20 R.05 | pnw! redwood:.4 | bloom=#d8bcb8@5-6 e=0-900
sword fern | Polystichum munitum | fern | #38561f | .6-1.3 | 1 | F.42 | pnw! redwood! | e=0-1100
dull Oregon grape | Berberis nervosa | broad | #37512c | .3-.6 | 1 | F.25 S.10 | pnw | bloom=#d8bc2a@4-5 e=0-1100
vine maple | Acer circinatum | shrub | #55722e | 1.6-3.4 | 1 | F.030 S.05 | pnw:.8 | aut=#c04a1c bare e=0-1500
salmonberry | Rubus spectabilis | shrub | #4c6a2a | 1-2.4 | .9 | F.05 S.08 G.004 | pnw:.8 redwood:.4 aleutian:.4 | aut=#a08a34 bare e=0-900
devil's club | Oplopanax horridus | broad | #4b6f2a | 1-2.2 | 1 | F.06 | pnw:.6 nrockies:.3 | aut=#c0a030 bare e=0-1300
Pacific bleeding heart | Dicentra formosa | bell | #c07a9c | .2-.4 | 1 | F.25 | pnw redwood:.6 | m=4-6 size=.024
large-leaved lupine | Lupinus polyphyllus | lupine | #6a5cb8 | .6-1.3 | 1 | G.10 S.06 | pnw cascade:.5 | m=5-7 size=.016
foxglove | Digitalis purpurea | foxglove | #b2569c | .7-1.6 | 1 | S.05 F.06 G.02 | celtic! heath:.5 england:.8 pnw:.4 europe:.5 atlheath cantabria:.8 | m=6-7 size=.045
cow parsnip | Heracleum maximum | umbel | #dcdcd2 | .8-1.9 | 1 | G.05 F.05 S.04 | pnw:.7 nrockies:.7 rockies:.4 borealna:.4 cascade:.4 aleutian:.7 | m=6-8 size=.18
broadleaf lupine | Lupinus latifolius | lupine | #6d66bb | .3-.6 | 1 | G.35 S.22 | cascade! | m=7-8 size=.014
magenta paintbrush | Castilleja parviflora | paintbrush | #b8356e | .15-.35 | 1 | G.22 S.10 | cascade | m=7-8
pasqueflower | Anemone occidentalis | poppy | #dedcd0 | .15-.45 | 1 | G.22 S.08 | cascade nrockies:.3 | m=6-7 size=.05 eye=#c0a530
pink mountain heather | Phyllodoce empetriformis | heather | #43582f | .10-.3 | 1.2 | S.7 G.25 R.2 | cascade! nrockies:.25 rockalp:.25 | bloom=#c2548c@6-8
blueleaf huckleberry | Vaccinium deliciosum | dwarf | #55703c | .12-.35 | 1.2 | S.8 G.5 F.3 | cascade! | aut=#b02a18 bare
Sitka alder | Alnus viridis | shrub | #45642c | 1-3 | 1 | S.08 F.03 | pnw:.5 aleutian:.8 borealna:.4 alpalp:.8 tundra:.12 siberia:.3 | aut=#6a6a34 bare t=-900..200

# ---- plains, eastern North America, the South
soapweed yucca | Yucca glauca | swords | #6f7d62 | .4-.9 | .9 | G.030 S.05 T.04 A.05 | shortgrass! tallgrass:.1 texas:.1 | bloom=#d9d8c4@5-7
skunkbush sumac | Rhus trilobata | shrub | #506431 | .6-1.6 | 1.1 | S.06 G.006 T.02 | shortgrass palouse:.3 coplateau:.3 texas:.3 | aut=#b0481e bare
silver buffaloberry | Shepherdia argentea | shrub | #7a8470 | 1-3 | .9 | S.05 G.003 | shortgrass:.6 | wet=1-60 bare
western snowberry | Symphoricarpos occidentalis | shrub | #566b48 | .4-1 | 1 | S.18 G.012 F.10 | shortgrass:.8 tallgrass:.8 palouse! | aut=#80703a bare
prairie sagewort | Artemisia frigida | cushion | #858a78 | .12-.35 | 1.1 | G.14 S.14 T.08 | shortgrass:.8 mongolia:.8 borealna:.05 altaialp:.1 rockies:.2 | 
common sunflower | Helianthus annuus | balsamroot | #e2ac12/#5a6f3a | .8-1.9 | 1 | T.05 G.018 S.03 C.02 | shortgrass! tallgrass:.4 texas:.4 coplateau:.2 | m=7-9 size=.09 eye=#4a2c14
purple prairie clover | Dalea purpurea | clover | #a23f9e | .3-.7 | 1 | G.14 | tallgrass shortgrass:.8 | m=6-8 size=.03
purple coneflower | Echinacea angustifolia | disc | #c08ab8 | .3-.7 | 1 | G.08 S.03 | shortgrass tallgrass! | m=6-7 size=.075 eye=#7a3a14
prairie coneflower | Ratibida columnifera | disc | #dfac18 | .3-.8 | 1 | G.09 S.04 | shortgrass tallgrass:.5 texas | m=6-9 size=.05 eye=#5c3c18
dotted blazing star | Liatris punctata | spike | #a552ac | .25-.7 | 1 | G.09 S.04 | shortgrass tallgrass:.6 | m=8-10 size=.02
smooth sumac | Rhus glabra | broad | #4a6630 | 1-2.6 | 1 | S.10 G.002 F.02 | tallgrass! texas:.4 eastern:.3 | aut=#b8301a bare
leadplant | Amorpha canescens | shrub | #6d7863 | .3-.9 | 1 | G.05 S.10 | tallgrass! | bloom=#6f4f9a@6-8 bare
New Jersey tea | Ceanothus americanus | shrub | #4b6632 | .4-.9 | 1 | G.012 S.10 F.02 | tallgrass:.7 eastern:.5 barrens:.3 | bloom=#dadad4@6-7 bare
grey dogwood | Cornus racemosa | shrub | #4e6a38 | 1-2.6 | 1 | S.10 F.02 G.002 | tallgrass:.8 eastern:.6 northwoods:.4 | aut=#7e3f3c bare
compass plant | Silphium laciniatum | balsamroot | #dfb01a/#5c7040 | 1.2-2.4 | 1 | G.03 | tallgrass | m=7-9 size=.09
black-eyed Susan | Rudbeckia hirta | disc | #e3a812 | .35-.8 | 1 | G.12 S.06 | tallgrass eastern! texas:.7 appalachia:.7 northwoods:.7 southeast:.6 | m=6-9 size=.065 eye=#3a2412
wild bergamot | Monarda fistulosa | thistle | #b287bd | .5-1.1 | 1 | G.09 S.05 | tallgrass eastern:.5 nrockies:.2 | m=7-8 size=.05
stiff goldenrod | Solidago rigida | goldenrod | #dca91a | .5-1.3 | 1 | G.12 S.05 | tallgrass shortgrass:.3 | m=8-10 size=.08
prairie smoke | Geum triflorum | bell | #b06a7c | .15-.4 | 1 | G.12 S.05 | tallgrass:.7 palouse! shortgrass:.5 rockies:.3 | m=4-6 size=.024
Texas bluebonnet | Lupinus texensis | lupine | #4d55b8 | .15-.4 | 1 | G.6 S.2 T.2 | texas! | m=3-5 size=.014
Indian blanket | Gaillardia pulchella | disc | #cf4a1c | .2-.5 | 1 | G.18 T.12 A.05 | texas! shortgrass:.3 chihuahua:.4 southeast:.3 | m=4-8 size=.055 eye=#6a2418
Texas paintbrush | Castilleja indivisa | paintbrush | #cf4524 | .2-.4 | 1 | G.25 | texas | m=3-5
agarita | Berberis trifoliolata | sclero | #6d7d78 | .6-1.6 | 1 | S.07 G.010 R.02 F.03 | texas! chihuahua:.3 | bloom=#d9b928@2-4
twistleaf yucca | Yucca rupicola | swords | #677a4c | .3-.6 | .9 | R.04 S.05 F.03 G.008 | texas | 
Texas prickly pear | Opuntia lindheimeri | pricklypear | #627448 | .5-1.4 | 1 | S.05 G.012 T.02 | texas! | bloom=#dcb22c@4-6
spicebush | Lindera benzoin | shrub | #507030 | 1-2.6 | .9 | F.05 S.03 | eastern! appalachia:.6 | bloom=#cfc545@3-4 aut=#d0a428 bare e=0-1100
mapleleaf viburnum | Viburnum acerifolium | shrub | #4d6a34 | .6-1.6 | .9 | F.07 S.03 | eastern:.8 appalachia:.6 northwoods:.4 | bloom=#dcdace@5-6 aut=#9a5a70 bare
Christmas fern | Polystichum acrostichoides | fern | #37521f | .3-.6 | 1 | F.35 | eastern appalachia northwoods:.4 southeast:.3 | 
hay-scented fern | Dennstaedtia punctilobula | fern | #64803a | .4-.8 | .9 | F.3 S.2 G.01 | appalachia northwoods eastern:.4 | aut=#b89a50 bare
Allegheny blackberry | Rubus allegheniensis | shrub | #4a662e | .7-1.8 | 1.2 | S.15 F.03 G.003 | eastern:.8 appalachia:.7 northwoods:.4 | bloom=#dcdcd8@5-6 aut=#8f3a24 bare
staghorn sumac | Rhus typhina | broad | #4d6c30 | 1.2-3 | 1 | S.06 F.005 | eastern:.6 northwoods:.6 appalachia:.4 | aut=#c0381a bare
New England aster | Symphyotrichum novae-angliae | aster | #8a5cb0 | .6-1.4 | 1 | G.08 S.08 | eastern! northwoods:.8 tallgrass:.7 | m=8-10 size=.035 eye=#d0a01c
Canada goldenrod | Solidago canadensis | goldenrod | #d9ae22 | .6-1.4 | 1 | G.20 S.16 | eastern! northwoods appalachia:.7 tallgrass:.4 | m=8-10 size=.09
common milkweed | Asclepias syriaca | umbel | #b98aa4 | .7-1.4 | 1 | G.05 S.04 | eastern:.8 tallgrass:.7 northwoods:.6 | m=6-8 size=.07
large-flowered trillium | Trillium grandiflorum | poppy | #dedede | .2-.4 | 1 | F.35 | eastern appalachia! northwoods | m=4-5 size=.08 eye=#d0b838
Virginia bluebells | Mertensia virginica | bell | #6f8fd6 | .3-.6 | 1 | F.25 | eastern | m=3-5 size=.026
wood aster | Eurybia divaricata | aster | #d8d8de | .3-.7 | 1 | F.16 | eastern appalachia northwoods:.4 | m=8-10 size=.026 eye=#b89a50
oxeye daisy | Leucanthemum vulgare | disc | #dedede | .3-.65 | 1 | G.30 S.10 | europe! england! celtic alps! balkans:.7 pontic:.4 caucasus taiga:.5 eastern:.4 appalachia:.4 northwoods:.7 pnw:.4 nzsouth:.3 nznorth:.3 atlheath:.8 cantabria:.7 | m=5-8 size=.045 eye=#c79a14 e=0-1900
highbush rhododendron | Rhododendron maximum | broadshrub | #36512b | 1.5-3.5 | 1 | F.07 S.05 | appalachia! | bloom=#d9c3cf@6-7 e=0-1300 slope=60
mountain laurel | Kalmia latifolia | sclero | #3e592f | 1-2.8 | 1 | F.05 S.09 R.02 | appalachia! eastern:.3 barrens:.2 | bloom=#d8b8c4@5-6 e=0-1400 slope=60
Catawba rhododendron | Rhododendron catawbiense | broadshrub | #3a552e | 1-2.8 | 1 | S.18 F.05 G.008 | appalachia! | bloom=#b26ab4@5-7 e=1100-2100
flame azalea | Rhododendron calendulaceum | shrub | #4f6e33 | 1-2.6 | .9 | F.02 S.04 | appalachia:.6 | bloom=#d9782a@5-6 bare e=300-1700
lowbush blueberry | Vaccinium angustifolium | dwarf | #4f6d38 | .15-.45 | 1.1 | S.8 F.45 G.05 R.2 | northwoods! barrens! appalachia:.4 borealna:.6 | aut=#b02c18 bare
bunchberry | Cornus canadensis | dwarf | #4b6b2e | .08-.18 | 1.3 | F.9 S.3 | northwoods borealna! nrockies:.5 pnw:.4 japan:.2 siberia:.15 | bloom=#dedede@5-7 aut=#a03a2a
sheep laurel | Kalmia angustifolia | shrub | #55693e | .3-.9 | .9 | S.12 F.05 | northwoods:.7 barrens:.7 borealna:.3 | bloom=#c0508a@6-7
hobblebush | Viburnum lantanoides | broad | #56763a | 1-2.4 | .9 | F.05 | northwoods:.7 appalachia:.3 | bloom=#dedede@5-5 aut=#8a4038 bare
eastern bracken | Pteridium aquilinum latiusculum | bracken | #7a9032 | .5-1.1 | 1 | F.22 S.35 G.02 | northwoods barrens! eastern:.3 southeast:.7 borealna:.2 texas:.1 | aut=#9a6a34 bare
wild lupine | Lupinus perennis | lupine | #6d63bc | .3-.6 | 1 | G.12 S.10 A.03 | barrens tallgrass:.2 northwoods:.4 | m=5-6 size=.014
beach plum | Prunus maritima | shrub | #4c6436 | .7-2 | 1.2 | A.05 S.05 G.004 | barrens | sea bloom=#dedede@5-5 aut=#9a5a34 bare
black huckleberry | Gaylussacia baccata | dwarf | #526a34 | .3-.9 | .8 | F.45 S.5 | barrens eastern:.2 | aut=#a8301c bare
American beachgrass | Ammophila breviligulata | tussock | #87906a | .5-.95 | .8 | A.45 | barrens! eastern northwoods | sea slope=40
seaside goldenrod | Solidago sempervirens | goldenrod | #d8a41a | .5-1.2 | 1 | A.05 G.06 S.05 | barrens! eastern:.6 southeast:.6 | sea m=8-11 size=.09
saw palmetto | Serenoa repens | fanpalm | #5f7a48 | .7-1.7 | 1 | F.22 S.18 G.015 | southeast! florida! | 
gallberry | Ilex glabra | sclero | #43592f | .6-1.7 | .9 | F.10 S.10 | southeast florida:.4 barrens:.2 | 
wax myrtle | Morella cerifera | shrub | #5c7038 | 1.2-3.2 | .9 | S.06 F.03 G.002 | southeast:.8 florida! | 
beautyberry | Callicarpa americana | shrub | #5f7c3e | .8-1.8 | 1 | F.05 S.04 | southeast:.8 texas:.4 florida:.5 | aut=#a89a48 bare
yaupon | Ilex vomitoria | sclero | #41562e | 1-3 | .9 | S.05 F.05 A.02 | southeast:.7 texas:.5 | 
cinnamon fern | Osmundastrum cinnamomeum | fern | #5a7a34 | .6-1.3 | .9 | F.12 S.03 | southeast northwoods:.5 eastern:.4 florida:.5 appalachia:.4 | aut=#a8743a bare
sea oats | Uniola paniculata | tussock | #96986c | .7-1.4 | .7 | A.4 | southeast! florida! texas:.4 | sea
marsh blazing star | Liatris spicata | spike | #a653b0 | .5-1.1 | 1 | G.09 S.05 F.03 | southeast florida:.6 eastern:.4 | m=7-10 size=.02
tickseed | Coreopsis lanceolata | disc | #e2ab14 | .3-.6 | 1 | G.12 F.05 S.06 | southeast! florida! texas:.4 | m=4-7 size=.05 eye=#c08a10
swamp sunflower | Helianthus angustifolius | aster | #dfa814 | .7-1.5 | 1 | G.06 F.03 | southeast florida | m=9-11 size=.06 eye=#4a2c18
string lily | Crinum americanum | lily | #dedede | .4-.8 | 1 | G.04 F.02 | florida southeast:.3 | wet=.6-20 m=5-11 size=.10
coontie | Zamia integrifolia | fern | #3a5228 | .4-.9 | .9 | F.06 S.04 | florida | 
cocoplum | Chrysobalanus icaco | sclero | #4a6632 | 1-2.6 | 1 | S.08 F.05 A.03 | florida antilles:.4 restinga:.3 | 
common yarrow | Achillea millefolium | umbel | #d8d8d0/#5d6c48 | .3-.6 | 1 | G.10 S.06 | england celtic europe alps balkans:.8 taiga caucasus:.7 pontic transcauc:.7 siberia:.6 iceland:.6 atlheath:.7 cantabria:.7 tianshan:.6 mongolia:.3 nztussock:.3 fell:.4 anatolia:.4 hengduan:.2 | m=6-9 size=.07
northern yarrow | Achillea borealis | umbel | #d8d8d0/#5d6c48 | .3-.6 | 1 | G.10 S.06 | rockies sagebrush:.6 nrockies shortgrass:.6 palouse borealna:.5 pnw:.6 sierra:.5 | m=6-9 size=.07
eastern yarrow | Achillea gracilis | umbel | #d8d8d0/#5d6c48 | .3-.6 | 1 | G.10 S.06 | tallgrass:.4 eastern:.4 northwoods:.5 | m=6-9 size=.07

# ---- north: taiga, tundra
bog Labrador tea | Rhododendron groenlandicum | heather | #4c5c34 | .3-.8 | .8 | F.45 S.5 G.04 | borealna! northwoods:.4 tundra:.1 | bloom=#dedede@6-7
bog blueberry | Vaccinium uliginosum | dwarf | #55694a | .12-.4 | 1.1 | S.7 F.4 G.04 R.1 | borealna:.8 tundra:.7 fell! taiga:.5 iceland! siberia:.7 alpalp:.7 japalp:.6 altaialp:.4 scotalp:.3 aleutian:.5 | aut=#a83a20 bare
lingonberry | Vaccinium vitis-idaea | dwarf | #3f5a2a | .06-.18 | 1.3 | F1.1 S.7 R.2 G.05 | taiga! borealna fell:.7 siberia! alps:.4 alpalp:.4 tundra:.5 japalp:.5 altaialp:.5 heath:.12 scotalp:.4 korea:.05 | bloom=#ddc4c4@6-7
bilberry | Vaccinium myrtillus | dwarf | #55752c | .15-.4 | 1.2 | F1.2 S.8 G.06 R.1 | taiga! alps! alpalp! heath! fell:.7 scotalp! europe:.6 celtic:.6 siberia:.3 caucasus:.3 caucalp:.4 england:.35 cantabria:.5 balkans:.4 | aut=#a8401e bare
crowberry | Empetrum nigrum | heather | #3a4c26 | .08-.22 | 1.4 | S.8 F.4 G.14 R.2 | fell! iceland! tundra taiga:.5 borealna:.5 heath:.4 scotalp! aleutian! alpalp:.3 japalp! siberia:.3 altaialp:.3 | 
dwarf birch | Betula nana | dwarf | #4c6230 | .3-.9 | .8 | S.6 G.02 F.12 | fell! tundra! iceland:.7 taiga:.35 | aut=#a8461c bare
resin birch | Betula glandulosa | dwarf | #4a6132 | .4-1.3 | .7 | S.5 G.08 F.12 | borealna! tundra:.5 | aut=#b0481c bare lon=-180..-20
downy willow | Salix lapponum | shrub | #78846c | .5-1.4 | 1 | S.12 G.035 F.02 | fell! taiga:.3 scotalp:.1 | aut=#a89a50 bare
woolly willow | Salix lanata | dwarf | #868f7a | .3-1 | .8 | S.22 G.012 V.03 | iceland! fell:.4 | aut=#b5a040 bare
downy birch scrub | Betula pubescens czerepanovii | shrub | #5d7434 | .7-2.4 | 1 | S.12 G.02 F.05 R.01 | fell! iceland:.5 taiga:.25 | aut=#c8962c bare t=-900..80
tea-leaved willow | Salix phylicifolia | shrub | #5e7050 | .6-1.9 | 1 | S.09 G.02 V.012 F.02 | iceland fell:.6 taiga:.5 | aut=#c0a030 bare
feltleaf willow | Salix alaxensis | wand | #7a8a68 | .4-1.8 | 1 | V.18 G.03 | borealna tundra:.5 aleutian:.5 | fed aut=#c4a434 lon=-180..-100
diamond-leaf willow | Salix pulchra | dwarf | #52683a | .4-1.2 | .8 | S.30 G.10 | tundra! borealna:.3 aleutian | aut=#b88a2c bare
Arctic willow | Salix arctica | dwarf | #57683c | .04-.14 | 1.5 | G.35 S.6 R.12 V.06 | tundra polar! aleutian:.6 rockalp:.2 | aut=#b0902e bare
Arctic bell-heather | Cassiope tetragona | heather | #4b5532 | .08-.2 | 1.2 | S.6 G.2 R.15 | tundra! polar:.8 | bloom=#dedede@6-7
alpine bearberry | Arctous alpina | dwarf | #4d6430 | .04-.12 | 1.5 | S.6 G.2 R.2 | tundra fell:.6 borealna:.2 taiga:.1 siberia:.2 | aut=#b4261a bare
marsh Labrador tea | Rhododendron tomentosum | heather | #4d5a34 | .3-.9 | .8 | F.35 S.35 G.02 | taiga:.7 siberia! tundra:.4 | bloom=#dedede@6-7
heather | Calluna vulgaris | heather | #4b5a33 | .2-.55 | 1.1 | S1.3 G.55 F.25 R.14 | heath! scotalp:.6 england:.8 celtic:.5 taiga:.4 atlheath:.7 cantabria:.6 europe:.2 fell:.25 iceland:.5 | bloom=#9a6796@8-9
cloudberry | Rubus chamaemorus | clover | #dcdcda/#5a7436 | .08-.2 | 1 | G.3 F.3 S.3 | fell taiga borealna:.6 tundra:.6 scotalp:.4 siberia:.5 heath:.15 | m=6-7 size=.028
twinflower | Linnaea borealis | bell | #d8b0bc | .05-.12 | 1 | F.5 | taiga borealna:.6 siberia:.6 | m=6-8 size=.012
wood cranesbill | Geranium sylvaticum | disc | #9668b4 | .3-.7 | 1 | G.20 F.10 S.05 | alps! taiga fell iceland:.8 balkans:.3 caucasus:.3 celtic:.2 | m=6-8 size=.03
globeflower | Trollius europaeus | tulip | #dcc12a | .3-.7 | 1 | G.12 | alps fell! taiga:.5 balkans:.3 celtic:.15 | m=5-7 size=.035
common cottongrass | Eriophorum angustifolium | cotton | #e0e0dc | .2-.5 | 1 | G.25 S.06 | heath! iceland! tundra! fell taiga borealna aleutian scotalp siberia:.7 celtic:.3 | m=6-8 size=.035
nootka lupine | Lupinus nootkatensis | lupine | #6a62bb | .4-.9 | 1 | G.30 V.45 S.3 T.4 | iceland! aleutian! pnw:.2 | m=6-7 size=.016 nat
wild thyme | Thymus praecox | mossy | #a8589a | .03-.08 | 1 | G.35 R.25 V.12 S.1 | iceland! celtic:.6 scotalp heath:.4 england:.3 alps:.5 | m=6-8 size=.03
harebell | Campanula rotundifolia | bell | #8288d2 | .15-.4 | 1 | G.16 S.08 R.08 | heath! celtic alps taiga:.8 iceland:.6 fell:.6 scotalp england:.5 europe:.6 atlheath:.4 siberia:.3 cantabria:.4 | m=6-9 size=.022
western harebell | Campanula petiolata | bell | #8288d2 | .15-.4 | 1 | G.16 S.08 R.08 | rockies:.5 nrockies:.6 borealna:.3 palouse:.3 | m=6-9 size=.022
mountain harebell | Campanula lasiocarpa | bell | #7a80cc | .05-.15 | 1 | G.12 R.1 | tundra aleutian japalp:.7 | m=6-8 size=.028 lon=130..-110
Arctic poppy | Papaver radicatum | poppy | #dfd05a | .08-.22 | 1 | V.14 R.10 T.12 G.08 | polar! tundra! iceland:.4 fell:.1 | m=6-8 size=.035
purple saxifrage | Saxifraga oppositifolia | mossy | #ae559e | .02-.05 | 1 | R.25 V.18 G.1 T.15 | polar! tundra alpalp:.7 iceland:.5 scotalp:.3 fell:.4 | m=5-7 size=.03
Arctic lupine | Lupinus arcticus | lupine | #5f63bd | .2-.45 | 1 | G.2 S.12 F.08 | borealna! tundra:.8 | m=6-7 size=.014 lon=-180..-100
tall Jacob's ladder | Polemonium acutiflorum | bell | #7070c4 | .3-.6 | 1 | G.12 S.08 F.05 | tundra:.7 borealna:.6 siberia fell:.2 | m=6-8 size=.022
Arctic sweet coltsfoot | Petasites frigidus | umbel | #dcd4d2 | .15-.4 | 1 | G.12 | tundra polar:.3 borealna:.3 aleutian:.5 | m=5-7 size=.05
fringed gentian | Gentianopsis detonsa | bell | #5a62b8 | .1-.3 | 1 | G.08 | tundra:.3 borealna:.3 | m=7-8 size=.025
red campion | Silene dioica | disc | #c86a9c | .3-.8 | 1 | F.12 S.08 G.04 | celtic england:.8 europe:.6 taiga:.4 fell:.7 atlheath:.6 | m=5-8 size=.024

# ---- Britain and Ireland, western and central Europe
bell heather | Erica cinerea | heather | #3e4a2c | .15-.4 | 1.1 | S.7 R.18 G.14 | heath! england:.7 celtic:.35 atlheath! cantabria:.6 | bloom=#a0407c@7-9
cross-leaved heath | Erica tetralix | heather | #55614a | .15-.4 | 1 | S.45 G.18 | heath:.8 england:.5 atlheath:.6 celtic:.2 | bloom=#cf98b0@7-9
bracken | Pteridium aquilinum | bracken | #7a9032 | .5-1.4 | 1 | S.8 F.45 G.05 | celtic! england! heath:.6 atlheath! europe:.4 cantabria iberia:.2 medwest:.15 caucasus:.3 | aut=#96602c bare e=0-650
common gorse | Ulex europaeus | gorse | #46592a | .7-2 | 1 | S.14 G.006 F.01 | celtic! england! atlheath! heath:.35 cantabria:.7 laurel:.4 nzsouth:.25 nznorth:.3 nztussock:.2 | bloom=#e6c42a@2-6 e=0-600
western gorse | Ulex gallii | gorse | #465a2b | .3-.8 | 1.2 | S.22 G.012 | celtic! atlheath:.8 heath:.2 | bloom=#e6c42a@7-10
bramble | Rubus fruticosus | shrub | #44602a | .5-1.4 | 1.4 | S.18 F.09 G.0025 | england! europe! celtic atlheath nznorth:.2 nzsouth:.2 | bloom=#d9cfd4@6-8 aut=#7a4030 e=0-1100
holy bramble | Rubus creticus | shrub | #44602a | .5-1.4 | 1.4 | S.18 F.09 G.0025 | caucasus:.6 transcauc:.4 balkans:.7 | bloom=#d9cfd4@6-8 aut=#7a4030 e=0-1100
elm-leaved bramble | Rubus ulmifolius | shrub | #44602a | .5-1.4 | 1.4 | S.18 F.09 G.0025 | iberia:.2 medwest:.35 cantabria:.7 | bloom=#d9cfd4@6-8 aut=#7a4030 e=0-1100
hawthorn | Crataegus monogyna | shrub | #46622b | 1.2-3.2 | .8 | S.05 F.02 G.0012 | england! europe! celtic! atlheath:.8 balkans! medwest:.3 pontic:.6 caucasus:.7 transcauc:.7 cantabria:.6 iberia:.3 | bloom=#dedede@5-6 aut=#80502c bare e=0-1300
blackthorn | Prunus spinosa | shrub | #44592d | .9-2.4 | 1 | S.07 F.01 G.0012 | england europe! celtic:.8 atlheath balkans pontic! caucasus:.4 transcauc:.4 medwest:.2 | bloom=#dedede@3-4 aut=#8a7434 bare e=0-1100
hazel | Corylus avellana | broadshrub | #55742f | 1.6-3.4 | .9 | F.035 S.03 | england! europe! celtic alps:.7 taiga:.12 balkans caucasus! atlheath:.7 cantabria pontic:.4 | aut=#b89838 bare e=0-1400
elder | Sambucus nigra | broadshrub | #456329 | 1.4-3.2 | .9 | F.008 S.018 | europe:.6 england:.6 celtic:.3 balkans:.5 caucasus:.5 pontic:.4 | bloom=#dcdac8@5-7 aut=#a09a48 bare e=0-1200
holly | Ilex aquifolium | sclero | #2f4722 | .9-2.8 | .7 | F.035 S.012 | england! celtic! atlheath europe:.35 cantabria:.7 heath:.2 | e=0-900
butcher's broom | Ruscus aculeatus | sclero | #324b22 | .3-.7 | .9 | F.12 | england:.45 atlheath:.6 medwest iberia:.6 balkans:.5 aegean:.3 caucasus:.2 | 
Scotch broom | Cytisus scoparius | broom | #4c662b | .8-2 | .9 | S.05 F.008 G.0015 | celtic:.6 heath:.4 europe:.5 atlheath cantabria! england:.5 iberia:.3 pnw:.25 nztussock:.3 | bloom=#dcb01a@4-6 e=0-1200
male fern | Dryopteris filix-mas | fern | #42622a | .5-1.1 | 1 | F.24 S.04 R.01 | europe! england celtic! alps! atlheath:.8 heath:.5 balkans:.7 caucasus! taiga:.35 cantabria | aut=#8a7038 bare
hard fern | Blechnum spicant | fern | #37541f | .2-.45 | 1 | F.25 S.03 | celtic:.7 heath:.6 atlheath:.4 cantabria:.4 laurel:.5 pnw:.3 | 
dog rose | Rosa canina | shrub | #4c6632 | .9-2.2 | .9 | S.035 F.006 G.001 | europe england:.8 celtic:.5 balkans! caucasus:.6 transcauc! pontic:.8 alps:.4 anatolia:.4 atlheath:.5 | bloom=#d9adb8@6-7 aut=#94703a bare e=0-1500
bog myrtle | Myrica gale | shrub | #5d6c48 | .4-1.1 | .8 | G.05 S.14 | heath:.7 celtic:.15 taiga:.1 | aut=#a08044 bare e=0-450
bluebell | Hyacinthoides non-scripta | bell | #6a66c2 | .2-.4 | 1 | F1.0 S.15 | england! celtic! atlheath:.7 heath:.2 | m=4-5 size=.02
primrose | Primula vulgaris | clover | #dfd99a | .06-.16 | 1 | F.3 G.08 S.1 | celtic! england! atlheath europe:.4 caucasus! balkans:.6 cantabria transcauc:.3 | m=3-5 size=.03 eye=#c8a81e
tormentil | Potentilla erecta | clover | #dcb71c | .06-.2 | 1 | G.35 S.25 | heath! celtic! england:.6 scotalp taiga:.5 alps:.4 atlheath:.8 cantabria:.5 | m=5-9 size=.012
heath bedstraw | Galium saxatile | clover | #dcdcd6 | .05-.15 | 1 | G.3 S.15 | heath celtic:.6 scotalp england:.3 | m=6-8 size=.018
bog asphodel | Narthecium ossifragum | spike | #dba51e | .12-.35 | 1 | G.16 S.08 | heath! celtic:.2 england:.15 atlheath:.3 | m=7-8 size=.016
devil's-bit scabious | Succisa pratensis | scabious | #6f62ae | .3-.7 | 1 | G.09 S.05 | heath celtic! england europe:.4 atlheath:.6 | m=7-10 size=.022
sea thrift | Armeria maritima | clover | #cf83ab/#4a5f36 | .08-.22 | 1 | R.4 G.4 S.1 A.05 | celtic! heath! atlheath! england iceland! cantabria:.6 | sea m=4-8 size=.024
meadow buttercup | Ranunculus acris | disc | #dfb813 | .3-.7 | 1 | G.35 | england! europe! celtic! alps! taiga caucasus:.8 balkans:.6 iceland! fell:.6 atlheath cantabria pnw:.3 northwoods:.3 siberia:.4 | m=5-8 size=.022 eye=#c09010
creeping buttercup | Ranunculus repens | disc | #dfb813 | .3-.7 | 1 | G.35 | nznorth:.3 | m=5-8 size=.022 eye=#c09010
cow parsley | Anthriscus sylvestris | umbel | #d8d8d0 | .6-1.1 | 1 | G.12 F.05 S.06 | england! europe! celtic taiga:.7 atlheath:.6 alps:.6 | m=4-6 size=.07
red clover | Trifolium pratense | clover | #b0607f/#4e7030 | .15-.4 | 1 | G.35 | europe england celtic alps! balkans pontic:.4 caucasus atlheath cantabria:.8 taiga:.6 siberia:.3 | m=5-9 size=.026
common knapweed | Centaurea nigra | thistle | #9a4f9c | .3-.7 | 1 | G.13 S.06 | england celtic europe:.7 atlheath cantabria | m=6-9 size=.032
field poppy | Papaver rhoeas | poppy | #c03018 | .3-.6 | 1 | C.22 T.16 G.012 | england europe! atlheath medwest! iberia aegean balkans! transcauc! levant:.6 anatolia espart:.6 pontic:.5 | m=5-7 size=.065 eye=#1c1814
cornflower | Centaurea cyanus | thistle | #4c62bf | .3-.7 | 1 | C.12 T.05 | europe pontic balkans:.7 england:.3 | m=5-8 size=.032
common ragwort | Jacobaea vulgaris | aster | #e4c01c | .4-1 | 1 | G.06 S.05 A.03 | celtic england europe:.5 atlheath:.6 | m=6-10 size=.022 eye=#b88a14
cat's-ear | Hypochaeris radicata | disc | #e4c01c | .4-1 | 1 | G.06 S.05 A.03 | nznorth:.2 | m=6-10 size=.022 eye=#b88a14
mouse-ear hawkweed | Pilosella officinarum | disc | #dfc53a | .08-.25 | 1 | G.06 S.05 A.03 | nzsouth:.2 | m=6-10 size=.022 eye=#b88a14
creeping thistle | Cirsium arvense | thistle | #a27aae | .5-1.1 | 1 | G.05 C.02 S.05 T.05 | england europe celtic:.8 atlheath:.6 taiga:.3 pontic:.4 balkans:.4 | m=7-9 size=.02
chicory | Cichorium intybus | disc | #7f95d6 | .4-1 | 1 | G.06 T.09 | europe balkans! medwest:.6 pontic transcauc! iberia:.5 aegean:.5 levant:.3 anatolia:.5 eastern:.2 | m=6-9 size=.035
meadow sage | Salvia pratensis | spike | #5f55b2 | .3-.6 | 1 | G.12 S.04 | europe:.7 alps:.5 balkans! pontic:.6 | m=5-8 size=.022
wood anemone | Anemone nemorosa | clover | #dedede | .08-.2 | 1 | F1.0 | europe! england celtic taiga alps:.7 balkans:.6 atlheath | m=3-5 size=.035 eye=#cdb83a
wild garlic | Allium ursinum | clover | #dedede/#4e7a2c | .15-.35 | 1 | F.6 | europe:.8 england celtic! alps:.4 caucasus:.4 balkans:.6 | m=4-6 size=.05
marsh marigold | Caltha palustris | tulip | #dfb512 | .15-.4 | 1 | G.09 F.05 | europe england celtic alps taiga! pontic:.4 siberia fell iceland northwoods:.5 borealna:.4 eastern:.3 japan:.2 altaialp:.4 | wet=.4-10 m=3-6 size=.04
meadowsweet | Filipendula ulmaria | umbel | #dcd9c6 | .6-1.2 | 1 | G.09 S.05 | europe england! celtic! taiga! atlheath:.6 fell iceland alps:.6 siberia pontic:.4 | wet=.5-40 m=6-9 size=.09
purple loosestrife | Lythrum salicaria | fireweed | #a8489c | .6-1.3 | 1 | G.06 V.02 | europe england celtic:.4 atlheath balkans pontic medwest:.4 korea:.5 japan:.4 chinanorth:.4 taiga:.2 | wet=.3-8 m=6-9 size=.02
autumn crocus | Colchicum autumnale | tulip | #b68ac4 | .08-.2 | 1 | G.2 | alps:.8 europe:.5 balkans:.7 | m=9-10 size=.05
showy autumn crocus | Colchicum speciosum | tulip | #b68ac4 | .08-.2 | 1 | G.2 | caucasus:.3 | m=9-10 size=.05
marram | Ammophila arenaria | tussock | #808a66 | .5-1.0 | .8 | A.5 | celtic! england! heath! atlheath! europe! medwest! aegean iberia! cantabria! chaparral:.4 redwood:.6 pnw:.7 aucoast:.6 tasmania nzsouth! nznorth nztussock fynbos:.4 transcauc:.1 balkans espart argania:.5 | sea slope=42
sea holly | Eryngium maritimum | thistle | #8b9cc0/#8f9d98 | .2-.5 | 1 | A.05 | celtic england atlheath medwest iberia aegean cantabria balkans espart | sea m=6-9 size=.03

# ---- the Alps and the mountains of Europe
alpenrose | Rhododendron ferrugineum | sclero | #42552c | .3-.9 | 1.1 | S.4 F.12 R.07 G.003 | alpalp! alps:.5 | bloom=#b83e68@6-7 t=-700..200 slope=58
mountain pine | Pinus mugo | krummholz | #3b5228 | .8-2.4 | 1 | S.12 R.05 G.008 F.02 | alpalp! alps:.35 balkans:.3 | t=-600..250 slope=62
spring heath | Erica carnea | heather | #45562c | .12-.3 | 1.2 | F.5 S.5 R.2 | alps! alpalp:.5 balkans:.4 | bloom=#c46a94@2-5 e=400-2500 slope=62
February daphne | Daphne mezereum | shrub | #53702f | .4-1.1 | .8 | F.02 S.015 | alps:.4 europe:.15 caucasus:.15 | bloom=#bd6a9c@2-4 bare e=300-1900
snowy mespilus | Amelanchier ovalis | shrub | #5b7046 | .8-2.4 | .9 | R.03 S.05 F.01 | alps:.6 balkans:.4 cantabria:.2 medmont:.4 | bloom=#dedede@4-5 aut=#b0602c bare e=300-1900 slope=66
yellow foxglove | Digitalis grandiflora | foxglove | #ddd08a | .5-1 | 1 | F.05 S.04 | alps:.7 europe:.4 balkans:.5 | m=6-8 size=.035
stemless gentian | Gentiana acaulis | bell | #2f43b0 | .05-.12 | 1 | G.2 R.06 S.08 | alpalp! alps:.4 | m=5-8 size=.05
spring gentian | Gentiana verna | clover | #3357c8 | .03-.1 | 1 | G.25 R.06 | alpalp alps celtic:.06 caucalp:.5 balkans:.3 | m=4-7 size=.022
alpine pasqueflower | Pulsatilla alpina | poppy | #dedede | .15-.4 | 1 | G.16 S.05 | alpalp! alps:.3 | m=5-7 size=.055 eye=#cfae28
great yellow gentian | Gentiana lutea | spike | #d6b732/#56743a | .6-1.3 | 1 | G.035 S.03 | alpalp alps:.6 balkans:.4 medmont:.3 cantabria:.4 | m=6-8 size=.035 e=700-2500
edelweiss | Leontopodium nivale | everlasting | #d6d6c8 | .05-.18 | 1 | R.07 G.05 | alpalp balkans:.1 | m=7-9 size=.035
arnica | Arnica montana | disc | #e0a21a | .2-.5 | 1 | G.14 S.06 | alpalp alps europe:.15 cantabria:.2 | m=6-8 size=.06 eye=#c08a14
bearded bellflower | Campanula barbata | bell | #97a5da | .12-.35 | 1 | G.12 | alpalp alps:.5 | m=6-8 size=.026
bird's-eye primrose | Primula farinosa | clover | #c67ab0 | .06-.2 | 1 | G.12 | alps:.6 alpalp:.6 | m=4-7 size=.03
spring crocus | Crocus vernus | tulip | #c4b0da | .05-.12 | 1 | G.6 | alps! alpalp! balkans:.6 | m=3-5 size=.035
masterwort | Astrantia major | umbel | #d6c8cc | .3-.8 | 1 | G.07 F.06 | alps balkans:.4 caucasus:.5 | m=6-8 size=.035
white butterbur | Petasites albus | umbel | #d8d8c6 | .15-.4 | 1 | F.12 G.02 | alps! europe:.3 caucasus:.6 | m=3-5 size=.06
hepatica | Hepatica nobilis | clover | #6a7ed0 | .05-.14 | 1 | F.5 | alps! europe:.6 balkans:.6 taiga:.3 | m=3-5 size=.026 eye=#d8d8d8
willow gentian | Gentiana asclepiadea | bell | #4653b4 | .3-.7 | 1 | F.07 S.04 | alps balkans caucasus:.5 | m=8-10 size=.04
sandbar willow | Salix interior | wand | #6f8052 | .3-1.4 | 1 | V.28 G.035 T.02 A.05 | tallgrass northwoods eastern shortgrass:.4 borealna:.3 | fed aut=#b59a3c bare
Sitka willow | Salix sitchensis | wand | #66804f | .3-1.5 | 1 | V.24 G.035 T.02 | pnw cascade redwood aleutian:.4 | fed aut=#a8903c bare
black willow | Salix nigra | wand | #64803f | .3-1.6 | 1 | V.22 G.03 T.03 A.04 | southeast appalachia eastern:.5 barrens:.5 | fed aut=#b59a3c bare lon=-105..-60
almond willow | Salix triandra | wand | #658045 | .3-1.3 | 1 | V.22 G.03 T.02 | taiga fell:.5 heath:.4 pontic:.3 | fed aut=#b09a40 bare
basket willow | Salix viminalis | wand | #6b8052 | .3-1.5 | 1 | V.25 G.03 T.02 | siberia mongolia altaialp:.7 taiga:.4 | fed aut=#b59a3c bare
rosemary willow | Salix eleagnos | wand | #718062 | .3-1.4 | 1 | V.25 G.03 T.02 | espart medmont:.8 alps:.6 iberia:.5 | fed aut=#b59a3c bare lon=-10..25
chaste tree | Vitex agnus-castus | wand | #677a55 | .4-1.8 | 1 | V.12 G.012 T.02 | aegean levant anatolia:.4 medwest:.3 | fed bloom=#8c82bc@6-9 bare e=0-900
false tamarisk | Myricaria bracteata | wand | #7a8c6a | .3-1.4 | 1 | V.20 G.02 T.02 | himwest tianalp tibet:.7 tianshan:.6 himalp:.6 altaialp:.4 | fed bloom=#cfa0b0@6-8 bare e=900-4800
rose-gold pussy willow | Salix gracilistyla | wand | #6f8456 | .4-1.5 | 1 | V.22 G.03 T.02 | japan korea | fed aut=#b59a3c bare
Yangtze willow | Salix variegata | wand | #6e8458 | .3-1.1 | 1 | V.22 G.02 T.02 | chinasouth hengduan:.4 | fed bare
crack willow | Salix fragilis | wand | #667f46 | .4-1.8 | 1 | V.16 G.02 T.02 | nztussock nzsouth:.7 nzalp:.6 valdivia:.8 patagonia | fed aut=#b59a3c bare nat
river bottlebrush | Callistemon sieberi | wand | #5f7048 | .5-1.8 | 1 | V.14 G.012 R.03 | aueast aualp:.6 auwoodland:.7 aucoast:.6 | fed bloom=#d8d0a8@5-8
Cape willow | Salix mucronata | wand | #64804a | .4-1.6 | 1 | V.16 G.02 T.02 | fynbos renoster highveld karoo:.6 albany:.6 | fed bare
brea | Tessaria absinthioides | wand | #7a8a68 | .4-1.4 | 1 | V.16 T.05 G.02 | matorral atacama monte puna:.5 andes:.5 | fed bloom=#a86a9c@5-9 e=0-3600
purple willow | Salix purpurea | wand | #6c8358 | .3-1.4 | 1 | V.25 G.03 T.02 | alps europe balkans medwest:.6 caucasus:.7 england:.4 celtic:.4 atlheath:.5 iberia:.4 cantabria:.5 medmont:.5 pontic:.5 | fed aut=#b8a23c
sea buckthorn | Hippophae rhamnoides | shrub | #7d8b74 | .9-2.8 | .9 | V.05 S.05 A.05 T.02 | caucasus:.7 transcauc:.5 tianshan! mongolia:.2 hengduan:.4 tibetmeadow:.5 himalp:.5 tibet:.3 chinanorth:.4 pontic:.2 | fed bare
black false hellebore | Veratrum album | broad | #58783a | .4-1.1 | .7 | G.02 S.03 | alpalp alps:.4 caucalp! caucasus:.4 altaialp:.4 balkans:.3 siberia:.3 | aut=#a89a50 bare t=-1500..150
Lobel's false hellebore | Veratrum lobelianum | broad | #58783a | .4-1.1 | .7 | G.02 S.03 | tianalp:.2 | aut=#a89a50 bare t=-1500..150
smoke bush | Cotinus coggygria | shrub | #5d7446 | 1-2.6 | 1 | S.07 R.03 F.02 | balkans transcauc:.5 chinanorth:.4 | bloom=#c0a298@6-7 aut=#c0481c bare e=0-1200 slope=60
Cornelian cherry | Cornus mas | shrub | #4f6b30 | 1.4-3.2 | .8 | F.03 S.03 | balkans:.7 caucasus:.5 transcauc:.4 | bloom=#d4bb35@2-4 aut=#964a34 bare e=0-1300

# ---- round the Mediterranean, the Canaries
mastic | Pistacia lentiscus | sclero | #41562a | .6-2.0 | 1.1 | S.15 R.10 F.05 T.03 G.014 A.02 | medwest:1.3! aegean:1.2! iberia:.7 levant:.7 espart:.6 argania:.4 | e=0-700 slope=62
kermes oak | Quercus coccifera | sclero | #42532e | .6-1.8 | 1 | S.12 R.08 F.03 G.004 | aegean! medwest:.7 espart:.8 iberia:.4 | e=0-1200 slope=62
wild olive | Olea europaea sylvestris | sclero | #5f6e50 | .8-2.6 | .9 | S.05 R.05 F.01 G.004 | medwest! aegean:.5 iberia:.7 espart:.3 argania:.3 | e=0-600 slope=62
rosemary | Salvia rosmarinus | lavender | #55624c | .5-1.3 | .9 | S.18 R.12 T.05 F.03 | medwest! espart! iberia:.5 | bloom=#9aa3cf@1-5 e=0-1000 slope=60
Montpellier cistus | Cistus monspeliensis | shrub | #4d5e34 | .4-1.1 | 1 | S.18 R.07 F.06 G.010 T.04 | medwest! iberia:.5 levant:.1 | bloom=#dedede@4-6 e=0-900 slope=58
grey-leaved cistus | Cistus albidus | shrub | #77826a | .4-1 | 1 | S.09 R.05 F.03 | medwest iberia espart:.5 | bloom=#c386b4@3-6 e=0-1100 slope=58
gum rockrose | Cistus ladanifer | shrub | #45562f | .8-2.2 | .8 | S.28 F.08 R.05 G.010 | iberia! | bloom=#dedede@4-6 e=0-1300
Cretan rockrose | Cistus creticus | shrub | #5d6b48 | .3-.9 | 1.1 | S.18 R.08 F.06 T.05 | aegean! levant medwest:.2 | bloom=#bd6aa2@3-6 e=0-1000 slope=58
tree heath | Erica arborea | broom | #45582f | .9-2.6 | .9 | S.09 F.05 | medwest:.8 iberia:.4 aegean:.3 cantabria:.4 | bloom=#dcdad2@2-5 e=0-1700
Canary tree heath | Erica canariensis | broom | #45582f | .9-2.6 | .9 | S.09 F.05 | canary:.4 | bloom=#dcdad2@2-5 e=0-1700
Azores heather | Erica azorica | broom | #45582f | .9-2.6 | .9 | S.09 F.05 | laurel! | bloom=#dcdad2@2-5 e=0-1700
strawberry tree | Arbutus unedo | sclero | #3d5729 | 1.2-3.2 | .8 | S.04 F.04 | medwest iberia:.7 aegean:.3 cantabria:.3 celtic:.03 | e=0-900
Mauritanian grass (càrritx) | Ampelodesmos mauritanicus | tussock | #6d7a42 | .8-1.7 | .9 | S.18 R.08 G.03 F.05 T.05 | medwest:1.3! | dry=#94875a slope=62 e=0-1000
Mediterranean fan palm | Chamaerops humilis | fanpalm | #64794f | .5-1.5 | 1 | R.05 S.07 F.02 | medwest! espart! iberia:.5 argania:.6 | e=0-700 slope=64 lat=34..44
Balearic St John's wort | Hypericum balearicum | shrub | #4b6330 | .4-1.2 | .9 | S.05 R.06 F.03 | medwest! | bloom=#dcaa1c@4-8 e=0-1200 slope=64 lat=38.5..40.2 lon=1.1..4.4
tree spurge | Euphorbia dendroides | cushion | #6a8440 | .5-1.6 | 1 | R.09 S.07 | medwest! aegean:.5 | bloom=#c0bc3a@2-5 dry=#9a5a38 e=0-600 slope=66
Phoenician juniper | Juniperus phoenicea | sclero | #42543a | .8-2.8 | .8 | R.05 S.05 F.02 A.02 | medwest:.7 espart:.5 medmont:.3 | e=0-1200 slope=64
Phoenician juniper | Juniperus turbinata | sclero | #42543a | .8-2.8 | .8 | R.05 S.05 F.02 A.02 | aegean:.5 argania:.3 levant:.3 | e=0-1200 slope=64
Spanish broom | Spartium junceum | broom | #50682f | .9-2.4 | .9 | S.06 R.03 G.002 | medwest! aegean:.5 levant:.4 balkans:.4 iberia:.5 | bloom=#e0b416@4-7 e=0-1100
curry plant | Helichrysum stoechas | everlasting | #cdae34/#7e8874 | .15-.4 | 1 | R.16 S.14 A.09 T.1 | medwest iberia:.7 espart aegean:.5 | m=4-7 size=.03
French lavender | Lavandula stoechas | lavender | #6c7a62 | .3-.8 | 1 | S.16 F.05 R.05 T.04 | iberia! medwest:.7 aegean:.6 | bloom=#7a4c9c@3-6 e=0-1000
true lavender | Lavandula angustifolia | lavender | #75836a | .3-.7 | 1 | S.14 R.09 T.06 | medmont:.6 medwest:.3 alps:.05 | bloom=#7568b4@6-8 e=400-1800 lat=40..45.5
common thyme | Thymus vulgaris | cushion | #636d50 | .1-.3 | 1 | S.4 R.3 T.2 G.05 | medwest espart iberia:.5 medmont:.6 | bloom=#c9a5c0@4-6 e=0-1600
esparto grass | Macrochloa tenacissima | tussock | #7d855c | .5-1.0 | .9 | S.35 R.12 T.14 G.09 | espart! medmont:.3 northsahara:.4 | dry=#9a9468 slope=58
scorpion broom | Genista scorpius | gorse | #5d6c40 | .4-1.2 | 1 | S.12 R.05 | espart:.5 iberia:.5 cantabria:.4 medmont:.5 | bloom=#ddb21e@3-6
retama | Retama sphaerocarpa | broom | #7a8763 | .9-2.4 | .9 | S.06 T.03 G.008 | espart iberia:.7 | bloom=#dabb35@4-6 e=0-1300
thorny burnet | Sarcopoterium spinosum | cushion | #5d6140 | .2-.55 | 1.1 | S.6 R.30 T.20 G.08 F.05 | aegean! levant! medwest:.15 | dry=#8d7350 e=0-1200 slope=60
Cretan thyme | Thymbra capitata | cushion | #575f45 | .15-.4 | 1.1 | S.45 R.32 T.16 G.05 A.04 | aegean! levant:.6 espart:.4 medwest:.25 iberia:.3 | bloom=#b87fb4@6-8 e=0-900 slope=62
Greek spiny spurge | Euphorbia acanthothamnos | cushion | #6f8240 | .15-.4 | 1.2 | R.22 S.2 T.05 | aegean! | bloom=#c9bd35@3-5 dry=#8a7a4c e=0-1500 slope=64
Jerusalem sage | Phlomis fruticosa | lavender | #7a8568 | .5-1.2 | .9 | S.10 R.06 G.006 | aegean levant:.3 medwest:.1 | bloom=#d9b02c@4-6 e=0-1000 slope=60
spiny broom | Genista acanthoclada | gorse | #566440 | .3-1 | 1.1 | S.14 R.09 | aegean | bloom=#ddb322@4-6 slope=60
Greek sage | Salvia fruticosa | lavender | #77836e | .4-1 | .9 | S.09 R.06 | aegean levant | bloom=#b9a4cc@3-5 slope=60
caper bush | Capparis spinosa | shrub | #55704a | .2-.6 | 1.6 | R.05 T.02 | aegean:.7 medwest:.4 levant! transcauc turan:.4 anatolia:.3 himwest:.2 | bloom=#ddd6da@5-8 bare slope=80 e=0-1000
prickly pear | Opuntia ficus-indica | pricklypear | #64794f | .8-2.6 | .9 | R.012 S.010 T.006 | medwest:.5 aegean:.4 iberia:.4 espart:.6 levant:.6 canary:.6 argania:.6 | bloom=#dcaa24@5-7 e=0-600 slope=66 nat
oleander | Nerium oleander | shrub | #4f6a42 | 1-3 | .8 | V.05 G.004 S.006 | aegean:.6 medwest:.3 levant! espart:.6 iberia:.3 argania:.5 | bloom=#d48aa6@5-9 wet=.5-14 e=0-1000
white asphodel | Asphodelus ramosus | lily | #dcd6d0/#66794c | .6-1.2 | 1 | S.12 R.09 G.12 T.08 | medwest! aegean! iberia levant espart argania:.6 | m=2-5 size=.035
crown daisy | Glebionis coronaria | disc | #e0b01c | .3-.8 | 1 | G.22 T.25 C.1 | aegean! levant! medwest espart argania! iberia:.5 | m=3-6 size=.055 eye=#c0901a
crown anemone | Anemone coronaria | poppy | #c23a48 | .1-.35 | 1 | G.2 S.12 T.12 | levant! aegean medwest:.4 | m=1-4 size=.055 eye=#20182c
bear's breech | Acanthus mollis | foxglove | #cfc2cf/#3f5a28 | .6-1.2 | 1 | F.05 G.02 S.03 | medwest:.6 aegean:.4 canary:.3 | m=5-7 size=.05 nat
tree mallow | Malva arborea | broadshrub | #5c7442 | .7-2 | .7 | R.02 G.01 T.02 | medwest aegean celtic:.1 | sea bloom=#b0609c@3-7
sea squill | Drimia maritima | spike | #dcdad4 | .7-1.4 | 1 | R.05 S.06 G.05 A.02 | medwest iberia | m=8-10 size=.018
sea squill | Drimia aphylla | spike | #dcdad4 | .7-1.4 | 1 | R.05 S.06 G.05 A.02 | levant! | m=8-10 size=.018
sea squill | Drimia numidica | spike | #dcdad4 | .7-1.4 | 1 | R.05 S.06 G.05 A.02 | aegean! | m=8-10 size=.018
rock samphire | Crithmum maritimum | cushion | #6d8260 | .15-.4 | 1 | R.10 A.02 | medwest aegean:.8 celtic:.3 atlheath:.5 iberia:.6 espart:.7 cantabria:.7 | sea bloom=#cfcf9a@6-9 slope=75
prickly thrift | Acantholimon echinus | cushion | #7a8468 | .1-.3 | 1.3 | S.4 R.22 T.2 G.10 | medmont anatolia! levant:.2 caucalp:.1 | bloom=#cf8fb0@6-8 e=900-3200 slope=60
goat's thorn | Astragalus angustifolius | cushion | #6f7a5c | .15-.45 | 1.2 | S.35 R.15 G.10 T.12 | medmont aegean:.2 balkans:.1 anatolia:.5 | bloom=#cfc2cc@5-7 e=900-2600 slope=60
hedgehog broom | Erinacea anthyllis | cushion | #6c7a66 | .15-.4 | 1.2 | S.3 R.18 G.08 | medmont! | bloom=#7f6db8@5-7 e=1000-3000 lat=30..44 lon=-10..5 slope=62
tragacanth | Astragalus gummifer | cushion | #737a5c | .2-.6 | 1.2 | S.4 G.18 T.14 R.12 | anatolia! levant:.3 | bloom=#d9ceb4@6-7 e=800-3200 slope=58
young argan | Sideroxylon spinosum | sclero | #56653a | .8-2.6 | 1 | S.03 T.02 R.02 G.01 | argania! | e=0-1300
resin spurge | Euphorbia resinifera | hummock | #6d7f57 | .3-.8 | 1 | R.15 S.12 | argania! | e=500-1500 slope=62
King Juba's spurge | Euphorbia regis-jubae | cushion | #6f8550 | .6-1.7 | .9 | S.11 R.08 T.04 | canary! argania:.7 | bloom=#c5bd42@12-4 dry=#8d7c58 e=0-900 slope=64
Canary Island spurge | Euphorbia canariensis | ocotillo | #66794c | .8-2.6 | 1.6 | R.05 S.05 | canary! | e=0-900 slope=70
verode | Kleinia neriifolia | cushion | #7a8f78 | .5-1.7 | .8 | R.06 S.06 T.02 | canary | e=0-1000 slope=68
tabaiba dulce | Euphorbia balsamifera | cushion | #82957a | .4-1.2 | 1.1 | S.09 R.06 T.05 | canary argania:.3 sahel:.1 | e=0-400 slope=64
Canary bush houseleek | Aeonium arboreum | rosette | #66863f | .3-.8 | .8 | R.05 F.01 | canary:.7 | bloom=#d9bd2c@12-4 e=100-1400 slope=78
Teide white broom | Spartocytisus supranubius | broom | #6d7a52 | .7-2.2 | 1.1 | S.05 T.03 R.03 V.02 | teide! canary:.1 | bloom=#dedad2@4-6 e=1800-3000
Teide wallflower | Erysimum scoparium | aster | #b08fc0 | .3-.7 | 1 | T.05 S.05 R.05 V.04 | teide | m=4-7 size=.014
tower of jewels | Echium wildpretii | spike | #c03a34/#8a9886 | 1.2-2.6 | 1 | T.006 R.006 S.006 V.005 | teide! | m=5-6 size=.05 e=1600-2900
Teide marguerite | Argyranthemum tenerifae | disc | #dedede | .2-.5 | 1 | T.12 R.10 V.08 S.08 | teide | m=5-8 size=.03 eye=#c79a20
rough bugloss | Echium strictum | spike | #8a80c8 | .5-1.3 | 1 | S.05 R.04 F.02 | canary | m=2-6 size=.02
Canary bellflower | Canarina canariensis | bell | #d07a35 | .4-1 | 1 | F.05 | canary:.5 | m=11-4 size=.05
hydrangea | Hydrangea macrophylla | broadshrub | #4c6e2e | .8-1.8 | 1 | S.05 F.02 G.004 | laurel! japan:.4 | bloom=#7d90cc@6-9 bare
ginger lily | Hedychium gardnerianum | broad | #4f7a30 | .8-1.7 | 1 | F.10 S.05 | laurel:.6 hawaiiwet:.35 nznorth:.05 | bloom=#dcc048@7-10 nat
laurel-forest fern | Woodwardia radicans | fern | #4a6e2a | .6-1.3 | 1.1 | F.18 | laurel canary:.3 | 
Madeira cranesbill | Geranium maderense | disc | #b85fa0 | .5-1.1 | 1 | F.05 G.03 R.03 | laurel | m=3-6 size=.04

# ---- the Caucasus, the steppes, central Asia
Christ's thorn | Paliurus spina-christi | shrub | #52682f | .9-2.6 | 1 | S.12 R.03 F.02 G.006 | transcauc! balkans:.4 aegean:.1 levant:.1 | bloom=#c5c14a@5-7 bare e=0-1200 slope=58
oriental hornbeam | Carpinus orientalis | shrub | #4e6a2e | 1.4-3.4 | .8 | F.05 S.06 | transcauc:.8 balkans:.4 caucasus:.3 | aut=#a8823a bare e=200-1400 slope=60
Iberian spiraea | Spiraea hypericifolia | shrub | #55693c | .4-1.1 | 1 | S.18 G.012 F.03 R.03 | transcauc! pontic! tianshan:.6 mongolia:.3 | bloom=#dedede@4-5 bare slope=58
dwarf Russian almond | Prunus tenella | shrub | #55703a | .5-1.3 | .9 | S.08 G.006 | transcauc:.4 pontic! | bloom=#d089a8@4-5 bare
fragrant wormwood | Artemisia lercheana | cushion | #838a78 | .15-.4 | 1 | G.12 T.25 S.25 | turan:.6 pontic:.5 | dry=#8f8a72
fragrant wormwood | Artemisia fragrans | cushion | #838a78 | .15-.4 | 1 | G.12 T.25 S.25 | transcauc! | dry=#8f8a72
Pallas's buckthorn | Rhamnus pallasii | shrub | #55643a | .5-1.6 | 1 | S.07 R.05 | transcauc:.7 | bare slope=62
yellow azalea | Rhododendron luteum | broadshrub | #557430 | 1-2.6 | .9 | F.05 S.07 | caucasus! | bloom=#dfb92a@5-6 aut=#b85a28 bare e=0-2200
Pontic rhododendron | Rhododendron ponticum | broadshrub | #35502a | 1.2-3.2 | 1 | F.10 S.06 | caucasus! celtic:.12 | bloom=#a878bc@5-6 e=0-1900
cherry laurel | Prunus laurocerasus | broadshrub | #3f6428 | 1-2.8 | .9 | F.05 | caucasus:.7 | bloom=#dcdccc@4-5 e=0-1900
Caucasian rhododendron | Rhododendron caucasicum | sclero | #42552f | .4-1.1 | 1.2 | S.4 G.01 R.06 | caucalp! | bloom=#ddd6b8@6-7 slope=58
Sosnowsky's hogweed | Heracleum sosnowskyi | broad | #5a7c36 | .9-2.4 | .9 | G.02 S.05 F.015 | caucalp:.6 caucasus:.5 | bloom=#dadad0@6-8 bare
big betony | Betonica macrantha | spike | #ab5ca8 | .25-.6 | 1 | G.18 | caucalp! caucasus:.6 | m=6-8 size=.035
Caucasian scabious | Lomelosia caucasica | disc | #8f94d0 | .3-.7 | 1 | G.12 | caucalp caucasus:.6 anatolia:.2 | m=6-9 size=.055 eye=#c5c0d5
giant knapweed | Centaurea macrocephala | thistle | #dbb02a | .5-1.1 | 1 | G.05 | caucalp caucasus:.4 | m=7-8 size=.06
oriental poppy | Papaver orientale | poppy | #cf3f1e | .4-.9 | 1 | G.05 S.03 R.02 | caucalp anatolia:.6 caucasus:.3 | m=5-7 size=.11 eye=#1a1420
Anatolian everlasting | Helichrysum graveolens | everlasting | #d9b63a | .15-.4 | 1 | G.10 T.08 R.08 S.08 | transcauc anatolia caucalp:.3 | m=6-9 size=.03
woodland sage | Salvia nemorosa | spike | #6a4fa8 | .3-.7 | 1 | G.16 S.08 | transcauc! pontic! balkans:.5 | m=5-8 size=.016
steppe mullein | Verbascum speciosum | goldenrod | #dcb732 | .8-1.7 | 1 | G.02 T.03 S.03 | transcauc balkans pontic:.4 anatolia:.7 medmont:.4 | m=6-8 size=.09
Turkish wartycabbage | Bunias orientalis | goldenrod | #dcc02a | .5-1 | 1 | G.08 T.08 | transcauc pontic:.5 caucasus:.5 | m=5-7 size=.08
Russian peashrub | Caragana frutex | shrub | #5a7038 | .5-1.6 | .9 | S.12 G.006 | pontic! tianshan:.5 | bloom=#dcb62c@5-6 bare
steppe sagewort | Artemisia repens | cushion | #81887a | .12-.35 | 1.1 | G.16 T.16 S.1 | pontic | 
steppe wormwood | Artemisia sieberi | cushion | #81887a | .12-.35 | 1.1 | G.16 T.16 S.1 | anatolia:.4 arabia:.3 | 
Lessing's wormwood | Artemisia sublessingiana | cushion | #81887a | .12-.35 | 1.1 | G.16 T.16 S.1 | tianshan:.5 | 
steppe tulip | Tulipa suaveolens | tulip | #c8341f | .12-.3 | 1 | G.2 T.08 S.08 | pontic! transcauc:.3 turan:.3 | m=4-5 size=.05
pheasant's eye | Adonis vernalis | disc | #e2bc1a | .12-.35 | 1 | G.16 S.05 | pontic europe:.05 | m=3-5 size=.06
steppe peony | Paeonia tenuifolia | poppy | #a81f2c | .2-.4 | 1 | G.08 S.05 | pontic:.6 transcauc:.3 | m=5-5 size=.08 eye=#d0a828
blue flax | Linum perenne | disc | #7f96dc | .3-.6 | 1 | G.15 | pontic tianshan:.5 europe:.05 mongolia:.3 | m=5-7 size=.028
Siberian statice | Limonium gmelini | umbel | #8f82b8 | .3-.7 | 1 | G.05 T.08 | pontic turan:.6 transcauc:.4 | m=7-9 size=.09
white saxaul | Haloxylon persicum | broom | #7a805f | 1-3 | 1 | A.030 S.03 T.01 | turan! | lon=48..100
sand acacia | Ammodendron conollyi | broom | #8d9785 | 1-2.6 | .9 | A.012 S.01 | turan:.5 | bloom=#6a4a90@4-5
calligonum | Calligonum caput-medusae | broom | #6f7648 | .8-2.2 | 1 | A.030 S.02 | turan gobi:.4 arabia:.1 | bloom=#c07a6a@4-6 bare
white wormwood | Artemisia herba-alba | cushion | #868b7a | .15-.4 | 1 | S.30 T.20 G.12 R.06 V.03 | northsahara! levant:.6 espart:.4 argania:.3 medmont:.4 | 
camelthorn | Alhagi maurorum | gorse | #66773f | .3-.8 | 1 | T.08 A.06 S.06 G.03 | turan arabia:.5 anatolia:.2 transcauc:.3 | bare
Greek camelthorn | Alhagi graecorum | gorse | #66773f | .3-.8 | 1 | T.08 A.06 S.06 G.03 | nile:.5 northsahara:.3 | bare
tamarisk | Tamarix ramosissima | broom | #6a7b56 | 1-3.2 | .9 | V.05 T.02 S.02 A.02 | turan gobi! transcauc:.8 tianshan:.3 anatolia:.4 | wet=.5-80 bloom=#cd9ab0@5-8 bare
red tulip of Turkestan | Tulipa greigii | tulip | #cb3a1c | .15-.35 | 1 | G.16 S.05 T.08 | tianshan! turan:.5 | m=3-5 size=.06
Tatar lily | Ixiolirion tataricum | iris | #6c68bc | .2-.4 | 1 | T.12 G.10 A.05 | turan tianshan:.4 anatolia:.3 levant:.1 | m=3-5 size=.03
foxtail lily | Eremurus robustus | spike | #d9b8b4 | .9-2 | 1 | G.05 S.04 T.03 | tianshan! turan:.4 | m=5-7 size=.03
Fedtschenko's rose | Rosa fedtschenkoana | shrub | #66785a | .9-2.2 | .9 | S.05 F.02 G.004 | tianshan himwest:.2 | bloom=#dedad6@6-7 bare
Tian Shan spiraea | Spiraea tianschanica | shrub | #54693a | .5-1.4 | .9 | S.06 F.05 | tianshan | bloom=#dedede@5-6 bare
savin juniper | Juniperus sabina | krummholz | #42583c | .4-1.2 | 1.1 | S.08 R.05 G.010 F.02 | tianshan! mongolia:.4 medmont:.4 alps:.1 balkans:.1 caucalp:.3 | slope=60
meadow cranesbill | Geranium pratense | disc | #6a78c8 | .3-.8 | 1 | G.12 | tianshan europe:.5 altaialp:.6 mongolia:.5 siberia:.4 england:.4 pontic:.3 himalp:.2 taiga:.2 | m=6-9 size=.035
tuberous Jerusalem sage | Phlomoides tuberosa | spike | #b070ac | .5-1.1 | 1 | G.06 S.05 | tianshan pontic mongolia:.6 | m=6-7 size=.03
Tian Shan edelweiss | Leontopodium ochroleucum | everlasting | #d8d8c4 | .05-.2 | 1 | G.2 R.05 | tianalp! altaialp mongolia! tibet:.5 | m=6-8 size=.026
Asian globeflower | Trollius asiaticus | tulip | #e08d18 | .25-.55 | 1 | G.14 S.05 | altaialp! mongolia:.5 siberia:.6 | m=5-7 size=.04
Altai viola | Viola altaica | clover | #d8c96a | .05-.12 | 1 | G.25 | altaialp tianalp | m=5-8 size=.032
Dzungarian globeflower | Trollius dschungaricus | tulip | #df9c1c | .15-.45 | 1 | G.2 | tianalp! | m=6-7 size=.045
snow gentian | Gentiana algida | bell | #cfd4c4 | .06-.18 | 1 | G.12 | tianalp altaialp rockalp:.3 himalp:.2 japalp:.4 | m=7-9 size=.035
Siberian peashrub | Caragana jubata | cushion | #6b7455 | .4-1.2 | .8 | S.09 R.03 G.008 | tianalp altaialp:.4 tibetmeadow! hengduan:.4 | bloom=#d8b4b8@5-7
round-leaved birch | Betula rotundifolia | dwarf | #4c6230 | .4-1.2 | .8 | S.5 G.08 F.12 | altaialp! siberia:.3 | aut=#b0481c bare
Dahurian rhododendron | Rhododendron dauricum | shrub | #4e5e34 | .7-1.9 | .9 | F.12 S.07 | siberia mongolia:.7 korea:.3 | bloom=#b864ae@4-6 aut=#8a4a30 bare
Siberian dwarf pine | Pinus pumila | krummholz | #42592f | .7-2.2 | 1 | S.22 R.05 F.03 | siberia:.35 japalp! aleutian:.3 tundra:.08 | lon=100..180 t=-500..350 slope=60
small-leaved peashrub | Caragana microphylla | gorse | #64744a | .4-1.2 | 1 | S.12 G.018 T.05 A.03 | mongolia! gobi:.4 chinanorth:.3 | bloom=#d9b82e@5-6 bare
Gobi peashrub | Caragana leucophloea | gorse | #6a744c | .4-1.2 | 1 | S.07 T.03 V.03 G.012 | gobi! turan:.15 | bloom=#d9b62e@5-6 bare
short-leaved anabasis | Anabasis brevifolia | cushion | #6b7a54 | .06-.2 | 1.1 | S.3 T.16 V.12 G.08 | gobi! | aut=#a04a34
saxaul bush | Haloxylon ammodendron | broom | #6a7a4c | .9-3 | 1 | A.016 S.02 T.008 V.005 | gobi! turan:.8 | lon=48..115
nitre bush | Nitraria sibirica | saltbush | #76836a | .3-1 | 1.2 | T.03 A.03 S.05 | gobi turan:.3 | 
Siberian ephedra | Ephedra przewalskii | broom | #7a8450 | .3-1 | 1 | S.05 V.04 T.02 A.02 | gobi tibet:.3 | 
purple steppe onion | Allium polyrhizum | clover | #b390b8 | .1-.25 | 1 | T.12 G.14 S.08 V.05 | gobi! mongolia:.5 | m=6-8 size=.022
tiger iris | Iris tigridia | iris | #7a6abc | .08-.25 | 1 | G.12 S.05 | mongolia pontic:.1 | m=4-6 size=.045
great burnet | Sanguisorba officinalis | scabious | #6d2430 | .5-1 | 1 | G.09 | mongolia! siberia:.6 japan:.5 korea europe:.2 altaialp:.4 hengduan:.2 | m=6-9 size=.018
stellera | Stellera chamaejasme | umbel | #dcc8cc | .15-.35 | 1 | G.09 S.05 | mongolia:.6 tibetmeadow! tibet:.4 hengduan:.6 himalp:.3 chinanorth:.1 | m=5-7 size=.04

# ---- Himalaya, Tibet, China
Tibetan wormwood | Artemisia wellbyi | cushion | #7a8068 | .1-.35 | 1.1 | S.35 G.08 T.10 V.05 | tibet! | 
Tibetan sophora | Sophora moorcroftiana | gorse | #738268 | .4-1.2 | 1 | S.12 V.05 T.05 A.04 G.010 | tibet! | bloom=#8f8ec4@5-7 e=2700-4500 slope=58
Tibetan peashrub | Caragana versicolor | gorse | #6c7556 | .2-.7 | 1.1 | S.14 R.05 G.025 T.04 V.03 | tibet! himalp:.3 tibetmeadow:.2 | bloom=#d9a93a@5-7 slope=58
winterfat | Krascheninnikovia ceratoides | cushion | #8b8f78 | .15-.5 | 1 | S.16 T.09 V.06 G.03 | tibet gobi:.4 anatolia:.2 tianshan:.3 mongolia:.15 | 
cushion sandwort | Arenaria bryophylla | cushion | #66774c | .03-.09 | 1.8 | R.2 V.2 G.25 T.2 | tibet himalp:.4 | bloom=#dedede@6-8 e=4000-6000
black juniper | Juniperus indica | krummholz | #40553a | .4-1.4 | 1 | S.09 R.04 G.008 | himalp! tibet:.3 hengduan:.3 | slope=60
dwarf rhododendron | Rhododendron anthopogon | sclero | #4a5836 | .3-.9 | 1.2 | S.5 G.02 F.12 R.06 | himalp! | bloom=#d9c4bd@5-7 slope=60 e=3300-5000
snowy rhododendron | Rhododendron nivale | dwarf | #575c46 | .15-.5 | 1 | S.7 G.09 R.08 | tibetmeadow! hengduan:.3 himalp:.5 | bloom=#9a72b8@5-7 slope=60 e=3400-5400
tree rhododendron | Rhododendron arboreum | broadshrub | #3f5530 | 1.4-3.6 | .8 | F.05 S.03 | himwest! hengduan:.3 shola! | bloom=#b8283a@2-5 e=1200-3600
bell rhododendron | Rhododendron campanulatum | broadshrub | #45593a | 1-2.8 | 1 | F.10 S.18 | himwest:.4 himalp! | bloom=#c9b4d2@5-7 e=2800-4300
Yunnan rhododendron | Rhododendron rubiginosum | broadshrub | #465a34 | 1.2-3.2 | .9 | F.10 S.09 | hengduan! | bloom=#c48ab8@4-6 e=2300-4200
Himalayan barberry | Berberis aristata | shrub | #4f6533 | .9-2.4 | .9 | S.07 F.03 G.003 | himwest himalp:.2 | bloom=#d6b028@4-6 aut=#b0482a e=1000-3300
Himalayan musk rose | Rosa brunonii | shrub | #55703a | 1.2-3 | 1.1 | S.04 F.02 | himwest | bloom=#dedede@4-6 bare e=800-2600
Himalayan indigo | Indigofera heterantha | shrub | #5a7040 | .6-1.7 | .9 | S.08 F.05 | himwest | bloom=#b86a9c@5-8 bare e=1200-3000
arrow bamboo | Fargesia nitida | bamboo | #5b7538 | 1.4-3.4 | 1 | F.20 S.04 | hengduan! chinanorth:.1 | e=1900-3900
small-leaved cotoneaster | Cotoneaster microphyllus | dwarf | #42562f | .2-.7 | 1.2 | R.16 S.2 G.02 | himalp:.6 himwest:.6 hengduan:.6 tibet:.2 | bloom=#dcd8d6@5-6 slope=66 e=1800-4600
Himalayan blue poppy | Meconopsis horridula | poppy | #6f92d2 | .2-.6 | 1 | R.05 G.03 V.05 S.03 | himalp! tibet:.5 tibetmeadow:.5 | m=6-8 size=.065 eye=#c8a838
yellow poppywort | Meconopsis integrifolia | poppy | #dfd068 | .25-.7 | 1 | G.06 S.05 | tibetmeadow! hengduan:.6 | m=5-7 size=.12 eye=#c8a030
Himalayan primrose | Primula denticulata | clover | #9a7cc4 | .1-.3 | 1 | G.2 F.06 | himwest! himalp hengduan:.4 | m=3-6 size=.05
Sikkim cowslip | Primula sikkimensis | bell | #dcca4a | .2-.6 | 1 | G.12 | himalp hengduan! tibetmeadow! | wet=.3-30 m=5-8 size=.026
Himalayan gentian | Gentiana ornata | bell | #5a78cc | .04-.1 | 1 | G.2 S.08 | himalp hengduan:.5 tibetmeadow:.5 | m=8-10 size=.035
Himalayan cinquefoil | Potentilla atrosanguinea | disc | #c03428/#7a8a68 | .2-.6 | 1 | G.12 F.05 | himwest himalp:.7 | m=6-9 size=.03
Himalayan balsam | Impatiens glandulifera | foxglove | #c077a8 | .8-1.8 | 1 | G.05 F.06 | himwest england:.2 europe:.2 celtic:.2 | wet=.5-25 m=7-9 size=.035
Himalayan knotweed | Bistorta affinis | spike | #cf8494 | .08-.22 | 1 | G.25 R.12 S.1 | himalp! | m=7-9 size=.02
spreading incarvillea | Incarvillea younghusbandii | bell | #c05a92 | .03-.1 | 1 | G.05 V.06 T.05 | tibet! | m=5-8 size=.05
small-leaved locoweed | Oxytropis microphylla | spike | #9a5aa8 | .05-.2 | 1 | V.12 T.12 G.10 S.05 | tibet! | m=5-8 size=.02
showy Himalayan aster | Aster diplostephioides | disc | #8c80c4 | .15-.45 | 1 | G.14 | tibetmeadow hengduan himalp | m=6-9 size=.065 eye=#b07a28
silverweed | Argentina anserina | clover | #dcb81e/#7d8a68 | .04-.12 | 1 | G.3 V.1 | tibetmeadow! tibet:.6 mongolia:.4 europe:.2 taiga:.3 iceland:.3 | m=5-8 size=.024
Sims's azalea | Rhododendron simsii | shrub | #4a6130 | .6-1.8 | 1 | F.08 S.09 | chinasouth! korea:.05 | bloom=#c4414a@3-5 
loropetalum | Loropetalum chinense | shrub | #4c6236 | .8-2.4 | .9 | S.12 F.05 | chinasouth! | bloom=#dcdac6@3-5
tea-oil camellia | Camellia oleifera | sclero | #36522a | 1-2.8 | .8 | F.05 S.05 | chinasouth | bloom=#dedede@10-12
Chinese raspberry | Rubus corchorifolius | shrub | #55713a | .8-2 | 1 | S.09 F.04 | chinasouth:.6 | bloom=#dedede@2-4 bare
moso bamboo | Phyllostachys edulis | bamboo | #67813c | 1.8-4 | 1 | F.10 S.03 | chinasouth! japan:.3 | 
false staghorn fern | Dicranopteris linearis | bracken | #6b8a3c | .4-1 | 1 | S.4 F.22 G.02 | chinasouth! seasia:.8 malesmont:.6 indiawet:.2 papua:.6 hawaiiwet! indochina:.4 pacific:.7 wettropics:.3 guinea:.2 | slope=62
orange daylily | Hemerocallis fulva | lily | #d6802a | .5-1 | 1 | G.05 F.03 | chinasouth japan:.7 korea:.6 | m=6-8 size=.09
wild chrysanthemum | Chrysanthemum indicum | aster | #dfb422 | .3-.8 | 1 | S.09 G.06 | chinasouth! chinanorth korea:.6 | m=9-11 size=.024 eye=#c0941c
red spider lily | Lycoris radiata | lily | #c82a24 | .3-.5 | 1 | G.09 F.06 C.02 | japan! chinasouth korea:.4 | m=9-10 size=.09
shrub bush clover | Lespedeza bicolor | shrub | #587040 | .8-2 | 1 | S.12 F.04 G.003 | korea! chinanorth japan:.7 | bloom=#b0609e@7-9 bare
sour jujube | Ziziphus jujuba spinosa | shrub | #55702f | .7-2 | .9 | S.10 R.03 T.02 | chinanorth! | bare
twoleaf chaste tree | Vitex negundo heterophylla | shrub | #64764e | .8-2.2 | .9 | S.14 R.04 F.03 | chinanorth! chinasouth:.3 | bloom=#a398cc@6-8 bare
Manchu rose | Rosa xanthina | shrub | #526b36 | .9-2.2 | .9 | S.06 F.03 | chinanorth | bloom=#dcbf30@4-6 bare
forsythia | Forsythia suspensa | shrub | #55733a | .9-2.4 | 1 | S.05 F.03 | chinanorth:.6 | bloom=#deb91e@3-4 bare
three-lobed spiraea | Spiraea trilobata | shrub | #546b3c | .5-1.3 | 1 | S.09 F.06 R.03 | chinanorth korea:.6 | bloom=#dedede@5-6 bare
balloon flower | Platycodon grandiflorus | bell | #6f70c4 | .3-.8 | 1 | G.05 S.05 | korea! chinanorth japan:.5 | m=7-9 size=.055
violet orychophragmus | Orychophragmus violaceus | disc | #9a80c8 | .2-.5 | 1 | F.25 G.1 | chinanorth | m=3-5 size=.028

# ---- Japan, Korea, Taiwan
dwarf bamboo | Sasa kurilensis | bamboo | #5a7534 | .7-2 | 1.2 | F.5 S.4 G.02 | japan! japalp:.5 korea:.08 aleutian:.15 | 
kuma-zasa bamboo | Sasa veitchii | broad | #56753a | .4-1 | 1 | F.25 S.12 | japan | 
torch azalea | Rhododendron kaempferi | shrub | #4c6534 | .8-2.2 | .9 | F.05 S.10 | japan! | bloom=#cf5a3f@4-6 aut=#9a4a2c
Korean azalea | Rhododendron mucronulatum | shrub | #4f6636 | .7-2 | .9 | F.09 S.10 R.03 | korea! chinanorth:.3 | bloom=#c06ab4@3-4 aut=#a8502c bare
royal azalea | Rhododendron schlippenbachii | broadshrub | #567236 | .9-2.6 | .9 | F.07 S.05 | korea! | bloom=#d8aec0@4-5 aut=#b0602c bare
Japanese aucuba | Aucuba japonica | broadshrub | #3f6a2a | .7-1.8 | .9 | F.09 | japan:.7 | e=0-900
Miyagi bush clover | Lespedeza thunbergii | shrub | #55703c | .8-1.8 | 1.1 | S.06 G.006 | japan:.6 | bloom=#b05a98@8-10 bare
Japanese pieris | Pieris japonica | sclero | #42592f | .9-2.4 | .8 | F.04 S.05 | japan:.6 | bloom=#dcd8ce@3-5
panicled hydrangea | Hydrangea paniculata | broadshrub | #557338 | 1-2.8 | .9 | F.03 S.05 | japan:.6 | bloom=#dcdacb@7-9 bare e=200-1800
Japanese alpine cherry | Prunus nipponica | shrub | #57703a | .8-2.2 | .9 | S.08 | japalp:.6 | bloom=#ddc6cc@5-7 aut=#c0582a bare
Aleutian mountain heath | Phyllodoce aleutica | heather | #45592f | .1-.25 | 1.3 | S.5 G.2 R.12 | japalp! aleutian:.6 | bloom=#d0d4a8@6-8
Japanese alpine rowan | Sorbus matsumurana | shrub | #55713a | .8-2.2 | .9 | S.09 | japalp | bloom=#dedede@6-7 aut=#c43a1a bare
chinguruma avens | Sieversia pentapetala | dwarf | #4d6630 | .06-.18 | 1.4 | S.5 G.4 R.12 | japalp! aleutian:.2 | bloom=#dedcd0@6-8 aut=#b83418 bare
Asian skunk cabbage | Lysichiton camtschatcensis | tulip | #dedede/#5b8234 | .2-.6 | 1 | G.10 F.05 | japan:.7 aleutian:.3 | wet=.3-25 m=4-6 size=.09
Nikko daylily | Hemerocallis middendorffii | lily | #df9a1c | .4-.8 | 1 | G.2 S.05 | japan japalp! korea:.6 | m=6-8 size=.08
fringed galax | Schizocodon soldanelloides | bell | #cf9ab4 | .06-.15 | 1 | F.12 R.05 | japan:.6 japalp:.6 | m=4-7 size=.024
Japanese gentian | Gentiana triflora | bell | #5058b4 | .3-.8 | 1 | G.06 | japan korea:.4 | m=8-10 size=.03
black lily | Fritillaria camschatcensis | bell | #4a3040 | .15-.4 | 1 | G.08 | japalp aleutian! | m=6-8 size=.03
Weyrich's knotweed | Koenigia weyrichii | umbel | #d8d8ca | .3-.7 | 1 | V.06 R.04 G.03 | japan japalp:.5 | m=7-9 size=.1
fuki butterbur | Petasites japonicus | umbel | #d6dab8 | .12-.35 | 1 | F.10 G.05 | japan! | m=3-4 size=.07
Tatarian aster | Aster tataricus | aster | #9a86c8 | .6-1.3 | 1 | G.08 S.05 | korea chinanorth:.6 japan:.3 siberia:.2 | m=8-10 size=.032 eye=#c8a02c

# ---- north Africa, Arabia, the Horn
retam | Retama raetam | broom | #7d8672 | .8-2.2 | 1 | S.02 A.012 V.012 T.006 | northsahara! arabia:.4 levant:.4 sahara:.2 | bloom=#dcd8d2@1-4
white bean-caper | Tetraena alba | cushion | #75876a | .15-.5 | 1 | S.03 A.012 V.02 T.02 | sahara! arabia:.6 northsahara:.5 | 
cornulaca | Cornulaca monacantha | gorse | #7c8a6c | .2-.6 | 1 | A.02 V.012 S.03 | sahara! arabia:.6 | 
Sodom's apple | Calotropis procera | broadshrub | #7a8b70 | 1-2.8 | .9 | T.004 S.008 A.003 V.004 G.003 | sahara:.6 sahel! arabia:.6 thar! indiadry:.4 nile:.3 horn:.2 | bloom=#b58ab8@1-12
desert date bush | Balanites aegyptiaca | gorse | #67754a | .8-2.6 | .9 | S.02 G.004 T.004 | sahel! horn:.4 sudan:.2 sahara:.2 | bare
toothbrush tree | Salvadora persica | sclero | #5a6e44 | .9-2.8 | 1.1 | S.03 T.005 G.003 A.003 | sahel:.6 horn! arabia:.4 thar:.4 socotra:.2 kalahari:.05 namib:.2 bushveld:.1 | 
rimth saltbush | Haloxylon salicornicum | broom | #7e8468 | .3-.9 | 1.1 | S.06 V.03 T.02 A.02 | arabia! thar:.3 | 
abal | Calligonum comosum | broom | #7c7d5c | .6-1.8 | 1 | A.022 S.012 | arabia! sahara:.4 | bloom=#b85a48@2-4
desert hyacinth | Cistanche tubulosa | spike | #dcc13a | .2-.6 | 1 | A.02 T.02 | arabia! sahara:.5 | m=2-4 size=.03
desert chamomile | Anthemis melampodina | disc | #dedede | .1-.25 | 1 | T.2 V.08 S.1 A.05 | arabia! northsahara levant:.7 | m=2-4 size=.028 eye=#d0a51c
onion-leaved asphodel | Asphodelus tenuifolius | lily | #dcd2d2 | .15-.45 | 1 | T.08 S.06 A.05 | arabia:.6 northsahara! sahara thar:.4 | m=1-4 size=.016
wadi lavender | Lavandula coronopifolia | spike | #8289c6 | .2-.6 | 1 | V.04 S.04 R.03 | arabia sahara:.6 escarpment:.6 | m=1-5 size=.012
black iris | Iris nigricans | iris | #3a2738 | .2-.4 | 1 | G.05 T.03 | levant! | m=2-4 size=.09
halfa grass | Desmostachya bipinnata | tussock | #7f8a56 | .5-1.1 | .8 | T.12 A.05 G.10 S.06 | nile! arabia:.1 thar:.4 indiadry:.1 | 
papyrus sedge | Cyperus papyrus | bamboo | #5f7f38 | 1.6-3.4 | .8 | G.12 T.05 S.08 | nile:.5 | wet=.2-8
desert rose | Adenium obesum | yucca | #6f7a58 | .6-2.4 | 1.1 | R.02 S.015 T.006 | socotra! escarpment! horn:.5 | bloom=#cf5f86@1-6 slope=72
Socotran jatropha | Jatropha unicostata | shrub | #66753f | .6-1.7 | 1 | S.12 R.05 T.04 G.01 | socotra! | bare
young dragon's blood tree | Dracaena cinnabari | yucca | #5f7350 | 1-3 | 1 | R.012 S.010 G.003 | socotra! | e=300-1600 slope=62
Arabian aloe | Aloe vera | rosette | #6f8268 | .3-.7 | 1 | R.04 S.03 T.02 | escarpment! | bloom=#d8a83a@12-4 slope=66
Ethiopian aloe | Aloe trichosantha | rosette | #6e7f62 | .3-.7 | 1 | R.03 S.025 T.015 | horn escarpment:.3 | bloom=#c87a5a@1-12
frankincense bush | Boswellia sacra | shrub | #647748 | 1-3 | .9 | R.02 S.012 | escarpment! arabia:.15 | bare e=0-1300 slope=66
hop bush, sand olive | Dodonaea viscosa | sclero | #5d6f3c | .8-2.4 | .9 | S.12 R.05 F.02 | escarpment! mexico:.3 aueast:.2 mallee:.4 hawaiidry! hawaiiwet:.3 hawaiialp:.6 indiadry:.4 afmont:.3 pacific:.3 matorral:.1 quechua:.6 himwest:.2 nznorth:.2 | 
African wild sage | Lantana viburnoides | shrub | #546a38 | .5-1.4 | 1 | S.07 F.03 G.004 | escarpment horn:.4 eastafrica:.5 | bloom=#d8d0dc@1-12

# ---- Africa south of the Sahara
whistling thorn | Vachellia drepanolobium | gorse | #6a7548 | .9-3 | .8 | G.012 S.05 | eastafrica! horn:.6 | bare
leleshwa | Tarchonanthus camphoratus | shrub | #6f7a5c | 1-3 | .9 | S.09 G.006 | eastafrica:.12 escarpment:.5 horn:.6 kalahari:.6 bushveld:.2 highveld:.2 karoo:.3 | 
white raisin bush | Grewia bicolor | shrub | #5f7044 | .9-2.6 | 1 | S.09 G.008 F.05 | eastafrica! horn! bushveld! sahel:.4 kalahari:.4 miombo:.3 indiadry:.1 | bloom=#d8bb34@1-4 bare
candelabra euphorbia | Euphorbia candelabrum | ocotillo | #56703e | 1.6-5 | 1.4 | S.004 R.005 G.001 | eastafrica:.6 | 
candelabra tree | Euphorbia ingens | ocotillo | #56703e | 1.6-5 | 1.4 | S.004 R.005 G.001 | horn:.4 | 
East African wild sisal | Dracaena hanningtonii | swords | #61754c | .5-1.3 | .9 | S.04 F.07 R.03 T.01 | horn! eastafrica:.5 escarpment:.3 | 
lion's ear | Leonotis nepetifolia | spike | #d4702a | .7-1.8 | 1 | G.008 S.02 T.04 | eastafrica! horn:.5 sudan:.4 miombo:.4 indiadry:.1 | m=3-6 size=.05
fireball lily | Scadoxus multiflorus | clover | #cf3224 | .25-.5 | 1 | G.03 F.05 S.03 | eastafrica! miombo sudan:.6 horn guinea:.2 | m=10-4 size=.16
yellow commelina | Commelina africana | clover | #dcb930 | .1-.3 | 1 | G.12 S.1 F.08 | eastafrica bushveld highveld:.6 miombo | m=3-9 size=.02
African gladiolus | Gladiolus dalenii | lily | #d67a2a | .5-1.1 | 1 | G.03 S.02 | miombo! highveld eastafrica:.4 afmont:.6 natal:.7 sudan:.3 | m=1-6 size=.055
tissue paper flower | Cycnium tubulosum | disc | #dcc9d6 | .1-.35 | 1 | G.12 | eastafrica! miombo:.4 | m=1-12 size=.045
Port Royal senna | Senna italica | clover | #d9b72c/#6d8152 | .1-.4 | 1 | A.05 T.06 G.05 S.04 | sahel! sahara:.4 kalahari:.4 | m=7-11 size=.025
Guiera | Guiera senegalensis | saltbush | #7b8570 | .7-2.2 | .9 | S.13 A.02 G.02 T.03 | sahel! sudan:.5 | 
camel's foot | Piliostigma thonningii | broadshrub | #5c7243 | 1.2-3.2 | .9 | S.05 G.008 F.02 | sudan! miombo eastafrica:.2 sahel:.2 | bare
wild custard apple | Annona senegalensis | broadshrub | #677f50 | .8-2.2 | .9 | S.06 G.010 F.02 | sudan! miombo:.8 guinea:.2 | 
bushwillow | Combretum adenogonium | shrub | #5b7040 | 1.2-3 | .9 | S.07 G.008 F.03 | sudan miombo! bushveld:.5 | aut=#a86a34 bare
African sugarbush | Protea gaguedi | protea | #6d7b5a | .8-2.4 | .9 | S.04 G.006 F.015 | miombo! afmont:.4 highveld:.3 | bloom=#dbd6c6@1-6 e=600-2600
flame lily | Gloriosa superba | lily | #cf3a1e | .6-1.4 | 1 | S.03 F.04 G.012 | miombo! bushveld:.6 indiadry:.6 sudan:.4 eastafrica:.3 indiawet:.3 | m=5-9 size=.07
sickle bush | Dichrostachys cinerea | gorse | #5f6f42 | .9-2.8 | .9 | S.10 G.012 F.03 | bushveld! sudan:.6 miombo:.5 kalahari:.4 sahel:.3 eastafrica:.4 indiadry:.3 horn:.2 | bloom=#c48ab4@4-7 bare
mopane scrub | Colophospermum mopane | shrub | #627a3e | .9-2.8 | .8 | S.13 G.018 F.09 | bushveld! | aut=#b0702c bare e=0-1200 lat=-26..-14
impala lily | Adenium multiflorum | yucca | #75805f | .4-1.6 | 1 | S.008 R.010 | bushveld:.6 | bloom=#d4607c@11-3 bare
bitter aloe | Aloe ferox | yucca | #6f8068 | 1-2.8 | 1 | S.02 R.03 G.004 | albany! karoo:.4 renoster:.4 highveld:.2 natal:.2 | bloom=#cf4f1e@11-3 slope=66
mountain aloe | Aloe marlothii | yucca | #6d7f66 | 1-3.2 | 1 | R.02 S.012 G.002 | bushveld! highveld:.3 natal:.3 | bloom=#d58a24@11-3 slope=66
black thorn | Senegalia mellifera | gorse | #68774f | .8-2.6 | 1.1 | S.06 G.010 T.01 A.005 | kalahari! horn! eastafrica:.6 namib:.3 bushveld:.3 | bloom=#dcd8c0@2-4 bare
velvet raisin | Grewia flava | shrub | #72806a | .7-1.9 | 1 | S.08 G.012 A.01 | kalahari! bushveld:.4 | bloom=#dcbf34@4-8
trumpet thorn | Catophractes alexandri | saltbush | #868d7e | .6-2 | .9 | S.09 R.02 G.01 T.02 | kalahari:.7 namib:.3 | bloom=#dedad2@4-8
devil's thorn | Tribulus zeyheri | clover | #dfbf26 | .05-.2 | 1 | A.12 T.12 G.12 | kalahari! namib:.5 bushveld:.4 | m=6-10 size=.035
desert dollar bush | Tetraena stapffii | cushion | #6f8060 | .3-1 | 1 | V.03 T.02 S.04 R.01 | namib! | 
Namib pencil bush | Arthraerua leubnitziae | cushion | #7f8a6c | .25-.7 | 1 | V.03 T.02 A.01 S.05 | namib! | 
nara melon | Acanthosicyos horridus | gorse | #6e8850 | .6-1.4 | 1.6 | A.008 V.002 | namib! | 
dune bushman grass | Stipagrostis sabulicola | tussock | #8c8c62 | .6-1.5 | .8 | A.025 | namib! | dry=#a39c70 slope=42
Damara milk bush | Euphorbia damarana | ocotillo | #7a8a60 | .7-2 | 1.8 | R.010 V.008 S.015 | namib! karoo:.2 kalahari:.1 | 
Bushman's candle | Monsonia herrei | poppy | #d8a8bc | .1-.3 | 1 | V.03 R.03 T.02 | succkaroo:.4 karoo:.3 | m=1-6 size=.035
Bushman's candle | Sarcocaulon marlothii | poppy | #d8a8bc | .1-.3 | 1 | V.03 R.03 T.02 | namib | m=1-6 size=.035
three-thorn | Rhigozum trichotomum | gorse | #6c7650 | .4-1.2 | 1 | S.16 G.05 T.04 A.01 | karoo! kalahari:.7 | bloom=#dcdac8@3-6 bare
ankerkaroo | Pentzia incana | cushion | #7a816c | .15-.5 | 1 | S.4 G.22 T.10 R.06 | karoo! succkaroo:.3 renoster:.2 albany:.1 | bloom=#d8b634@3-6
bitterbos | Chrysocoma ciliata | cushion | #56693c | .2-.6 | 1 | S.16 G.10 T.05 | karoo succkaroo:.3 renoster:.3 | bloom=#dcb828@2-6
sweet thorn scrub | Vachellia karroo | gorse | #5a7038 | .9-2.8 | .9 | S.04 G.005 T.004 F.02 | karoo:.6 highveld:.6 albany! renoster:.4 bushveld:.2 natal:.3 | bloom=#dcb021@6-9 bare
yellow milk bush | Euphorbia mauritanica | cushion | #7f9450 | .4-1.3 | 1.1 | S.14 R.09 G.02 | succkaroo! karoo:.4 namib:.1 renoster:.3 | bloom=#cdb93a@2-4 slope=62
vygie | Ruschia caroli | cushion | #6c7c66 | .15-.5 | 1 | S.35 T.12 R.12 G.10 V.05 | succkaroo! karoo:.4 renoster:.2 | bloom=#b8509c@2-4 slope=62
botterboom | Tylecodon paniculatus | yucca | #7a8c58 | .5-1.6 | 1.2 | R.03 S.015 | succkaroo:.7 | bloom=#cf6a3a@5-7 slope=68
Namaqualand daisy | Dimorphotheca sinuata | disc | #dd7f18 | .1-.3 | 1 | T.9 G.9 A.35 S.25 V.2 | succkaroo! karoo:.3 | m=1-4 size=.045 eye=#3c2a1c
gousblom | Arctotis fastuosa | disc | #dd9118 | .15-.4 | 1 | T.2 G.2 S.08 A.1 | succkaroo! renoster:.2 | m=1-4 size=.065 eye=#2e2018
rain daisy | Dimorphotheca pluvialis | disc | #dedede | .1-.3 | 1 | G.4 A.2 T.3 | succkaroo renoster! fynbos:.6 | m=1-4 size=.045 eye=#4a3a5c
king protea | Protea cynaroides | protea | #55693f | .5-1.5 | 1 | S.03 R.02 G.006 | fynbos! | bloom=#d49aa0@11-6 slope=62
common sugarbush | Protea repens | protea | #586c44 | 1-2.8 | .9 | S.10 R.02 G.012 | fynbos! albany:.1 | bloom=#d9c0a8@11-5 slope=62
golden conebush | Leucadendron salignum | sclero | #7b8a42 | .5-1.4 | 1 | S.18 G.03 R.04 | fynbos! renoster:.2 | bloom=#d3c04a@10-3 slope=62
tree pincushion | Leucospermum conocarpodendron | protea | #70806a | 1-2.8 | 1 | S.05 R.03 G.005 | fynbos | bloom=#dcae1c@2-6 slope=62 lat=-34.7..-33.5 lon=18.2..18.7
mealie heath | Erica patersonia | heather | #4c5e32 | .3-.9 | .8 | S.35 G.10 R.10 | fynbos! | bloom=#c8506c@11-7 slope=62
Cape thatching reed | Thamnochortus insignis | tussock | #7a8350 | .7-1.7 | .8 | S.22 G.10 A.03 | fynbos! | aut=#85794a
renosterbos | Dicerothamnus rhinocerotis | saltbush | #6d7666 | .5-1.6 | .9 | S.35 G.06 R.05 T.03 | renoster! fynbos:.15 karoo:.2 succkaroo:.2 | 
bietou | Osteospermum moniliferum | shrub | #55713a | .7-2 | 1.1 | S.08 A.05 R.02 G.006 | fynbos:.6 albany:.5 natal:.3 aucoast:.25 aueast:.4 | bloom=#dfb41e@11-6 e=0-600
arum lily | Zantedeschia aethiopica | tulip | #dedede/#456a2a | .4-1 | 1 | G.05 S.02 | fynbos! renoster natal:.6 highveld:.3 nznorth:.05 canary:.05 laurel:.3 | wet=.4-30 m=2-7 size=.09
African lily | Agapanthus africanus | lily | #5f78c8 | .3-.7 | 1 | R.05 S.05 G.02 | fynbos! natal:.5 highveld:.4 | m=6-9 size=.09
African lily | Agapanthus praecox | lily | #5f78c8 | .3-.7 | 1 | R.05 S.05 G.02 | laurel:.3 | m=6-9 size=.09
Cape watsonia | Watsonia borbonica | lily | #c97a9c | .6-1.4 | 1 | S.05 G.04 R.02 | fynbos! renoster:.4 | m=3-7 size=.05
sour fig | Carpobrotus edulis | clover | #dcc870/#66803e | .06-.15 | 1 | A.12 R.06 S.05 | fynbos renoster:.3 albany:.4 medwest:.4 iberia:.7 chaparral:.5 redwood:.4 aucoast:.1 kwongan:.2 atlheath:.2 | sea m=2-5 size=.07 eye=#d0b44a
spekboom | Portulacaria afra | shrub | #6a8a48 | .9-2.6 | 1 | S.22 R.08 F.05 G.012 | albany! | bloom=#c89ab8@4-8 slope=64
num-num | Carissa bispinosa | sclero | #42612c | .8-2.4 | 1 | S.10 F.08 | albany! natal:.6 bushveld:.2 | bloom=#dedede@3-7
crane flower | Strelitzia reginae | iris | #d9791a | .8-1.4 | 1 | S.04 F.02 R.02 | albany! natal:.6 | m=11-5 size=.12
wild dagga | Leonotis leonurus | spike | #d56a1e | .8-1.8 | 1 | S.05 G.02 | albany highveld:.6 natal! bushveld:.2 | m=5-12 size=.05
oldwood scrub | Leucosidea sericea | shrub | #64785a | 1-3 | .9 | S.10 G.004 F.05 | highveld! | e=1000-2700
Drakensberg everlasting bush | Helichrysum splendidum | cushion | #7d8770 | .4-1.2 | 1 | S.12 G.012 R.04 | highveld! afmont:.2 afalp:.4 | bloom=#dcb62a@5-9 slope=60
Drakensberg protea | Protea afra | protea | #687a58 | 1-3 | .9 | S.025 G.004 R.01 | highveld! | bloom=#d4a4a8@5-8 e=900-2200 slope=58
red-hot poker | Kniphofia caulescens | spike | #d4602c | .4-1.1 | 1 | G.05 S.04 | highveld! | m=7-10 size=.06
Drakensberg watsonia | Watsonia densiflora | lily | #cc6f92 | .5-1.1 | 1 | G.05 S.03 | highveld! natal:.6 | m=5-8 size=.045
cosmos | Cosmos bipinnatus | disc | #cf8cb4 | .5-1.2 | 1 | G.05 C.05 T.08 | highveld! mexico! madrean zacaton:.5 | m=8-11 size=.065 eye=#d0a020
Natal wild banana | Strelitzia nicolai | broad | #4c7634 | 1.6-4 | 1 | F.05 S.05 G.002 | natal! | e=0-600
large num-num | Carissa macrocarpa | sclero | #41652c | .8-2.4 | 1 | S.12 F.04 A.03 | natal | sea bloom=#dedede@3-9
African sagewood | Buddleja salviifolia | shrub | #6b7d62 | 1-3 | .9 | S.06 F.03 G.002 | afmont:.5 highveld:.6 natal:.2 | bloom=#b8a0c8@2-4 e=600-3000
giant lobelia | Lobelia deckenii | spike | #7a86b0/#6c8258 | .8-2.6 | 1 | G.03 S.03 | afalp! | m=1-12 size=.06 lat=-5..5
giant groundsel | Dendrosenecio keniodendron | yucca | #6f8060 | 1.5-5 | 1 | S.03 G.012 R.01 | afalp! | lat=-1..1 lon=36.4..38 e=3000-4700
giant groundsel | Dendrosenecio kilimanjari | yucca | #6f8060 | 1.5-5 | 1 | S.03 G.012 R.01 | afalp! | lat=-4..-2 lon=36..38.5 e=3000-4700
giant groundsel | Dendrosenecio adnivalis | yucca | #6f8060 | 1.5-5 | 1 | S.03 G.012 R.01 | afalp! | lat=-3..2 lon=28..35 e=3000-4700
giant heather | Erica arborea | broom | #55664a | .9-3 | 1 | S.18 F.10 G.018 | afalp! afmont:.6 | t=-600..700
alchemilla scrub | Alchemilla argyrophylla | dwarf | #75857a | .15-.45 | 1.2 | S.7 G.30 | afalp! | 
moorland everlasting | Helichrysum newii | everlasting | #dcd4c8 | .1-.4 | 1 | G.14 R.12 S.12 V.06 | afalp! | m=1-12 size=.03
alpine red-hot poker | Kniphofia thomsonii | spike | #d8642a | .5-1.2 | 1 | G.05 S.04 | afalp afmont:.7 | m=1-12 size=.06
Ethiopian giant lobelia | Lobelia rhynchopetalum | yucca | #6a8456 | 1.5-5 | 1 | G.010 S.012 | afalp! | lat=6..14.5 e=3000-4500
Meskel daisy | Bidens macroptera | disc | #e2b31a | .3-.8 | 1 | G.3 S.12 T.2 C.1 | afmont! afalp:.3 | m=8-10 size=.05 eye=#c08a14 lat=4..16
Abyssinian rose | Rosa abyssinica | shrub | #4f6a34 | .9-2.6 | .9 | S.06 F.03 G.003 | afmont:.7 escarpment:.6 | bloom=#dedede@10-3 lat=4..18
St John's wort scrub | Hypericum revolutum | shrub | #587440 | .9-3 | .9 | S.09 F.06 G.004 | afmont! afalp:.7 | bloom=#ddb021@1-12
East African bamboo | Oldeania alpina | bamboo | #5c7c3a | 2-4 | 1.1 | F.12 S.03 | afmont! | e=2200-3300
dyer's balsam | Impatiens tinctoria | foxglove | #d8c4d2 | .6-1.6 | 1 | F.08 | afmont | m=1-12 size=.04
forskohlii coleus | Coleus barbatus | spike | #6a68c0 | .4-1.2 | 1 | S.06 R.05 F.04 | afmont eastafrica:.4 horn:.4 | m=1-12 size=.022
wild ginger | Aframomum angustifolium | broad | #4f7a30 | 1-2.8 | .9 | F.12 S.05 | guinea! madagwet:.5 | 
forest arrowroot | Marantochloa purpurea | broad | #467030 | .8-2 | 1 | F.14 | guinea! | 
elephant grass | Cenchrus purpureus | bamboo | #6b8a40 | 1.5-3.4 | 1.1 | S.12 G.02 | guinea! sudan:.3 eastafrica:.1 afmont:.2 | 
lantana | Lantana camara | shrub | #4d6e30 | .6-2 | 1 | S.14 F.02 G.006 | guinea:.4 indiawet! indiadry! indochina:.6 seasia:.4 hawaiidry:.7 hawaiiwet:.4 pacific:.6 neodry! antilles! neowet:.3 topend:.2 aueast:.3 wettropics:.5 galapagos:.2 shola:.6 himwest:.3 atlantica:.5 | bloom=#d27a3a@1-12 nat
lantana | Lantana x strigocamara | shrub | #4d6e30 | .6-2 | 1 | S.14 F.02 G.006 | natal:.4 madagwet madagdry:.3 stormisles:.4 bushveld:.2 | bloom=#d27a3a@1-12 nat
Siam weed | Chromolaena odorata | shrub | #587c38 | .7-2.2 | 1 | S.18 F.02 G.006 | guinea! indochina! seasia:.7 indiawet:.6 neowet:.5 | bloom=#cfc6da@11-2
African spiral ginger | Costus afer | lily | #ddd4da | .8-2 | 1 | F.09 | guinea! | m=1-12 size=.06
busy lizzie | Impatiens walleriana | clover | #cf4a7c | .2-.5 | 1 | F.16 G.02 | natal:.3 eastafrica:.1 afmont:.7 neocloud! atlantica! hawaiiwet:.5 madagwet:.6 indiawet:.2 laurel:.2 | m=1-12 size=.035 nat
coat buttons | Tridax procumbens | disc | #dedcc0 | .15-.4 | 1 | G.10 T.12 | guinea sudan:.6 indiadry! indochina! seasia indiawet neodry! antilles madagdry:.6 thar:.4 topend:.4 mitchell:.05 sahel:.3 pacific hawaiidry:.5 | m=1-12 size=.018 eye=#c9a020

# ---- Madagascar
traveller's palm shoots | Ravenala madagascariensis | broad | #4a7332 | 1.6-4 | 1 | F.03 S.04 G.004 | madagwet! | e=0-1000
Madagascar heather | Erica bojeri | broom | #50633a | .6-2.2 | .9 | S.18 G.012 F.05 | madagalt! madagwet:.15 | bloom=#c9a4b4@4-8
tapia scrub | Uapaca bojeri | shrub | #54703a | 1-2.8 | .9 | S.05 G.004 F.02 | madagwet:.35 | e=800-1800
Madagascar periwinkle | Catharanthus roseus | disc | #cf86b0 | .2-.6 | 1 | G.08 T.08 S.08 A.04 | madagdry! madagwet:.6 antilles:.7 indiadry:.3 pacific:.4 | m=1-12 size=.035 eye=#a02c5a
octopus tree, young | Didierea trollii | ocotillo | #6a7f4c | 1.4-4 | 1 | S.05 T.01 G.004 | madagdry! | lat=-26..-20
Madagascar ocotillo | Alluaudia procera | ocotillo | #64784a | 1.8-5 | .8 | S.04 F.03 | madagdry! | lat=-26..-23
crown of thorns | Euphorbia milii | gorse | #5f7844 | .3-1.2 | 1 | R.07 S.06 T.02 | madagdry! madagwet:.2 madagalt:.2 | bloom=#c8303a@1-12 slope=66
elephant's foot | Pachypodium rosulatum | yucca | #7b8468 | .4-1.5 | 1.1 | R.03 S.012 | madagdry madagalt:.3 | bloom=#dfc22c@3-6 slope=70
Madagascan aloe | Aloe divaricata | yucca | #6f7a5c | .8-2.4 | 1 | S.04 R.03 T.01 | madagdry! | bloom=#c9402a@11-2

# ---- India and Sri Lanka
neelakurinji | Strobilanthes kunthiana | shrub | #4d6a3a | .4-1.1 | 1 | S.3 G.05 F.08 | shola! indiawet:.3 | bloom=#7f78c4@7-10 e=1300-2700
Nilgiri barberry | Berberis tinctoria | shrub | #526b36 | .9-2.4 | .9 | S.09 G.005 F.03 | shola | bloom=#d8b62c@10-4 
Nilgiri St John's wort | Hypericum mysurense | shrub | #557440 | .6-1.8 | 1 | S.09 G.01 | shola indiawet:.2 | bloom=#deb022@1-12 e=900-2700
Himalayan pearly everlasting | Anaphalis triplinervis | everlasting | #dcdad0 | .15-.5 | 1 | G.14 S.1 R.06 | himwest! himalp! shola:.6 hengduan:.5 tibetmeadow:.3 | m=7-10 size=.022
malabar melastome | Melastoma malabathricum | shrub | #4c6d38 | .7-2.2 | 1 | S.16 F.05 G.008 | indiawet! seasia! malesmont:.7 indochina:.5 wettropics:.4 topend:.1 chinasouth:.3 papua:.6 pacific:.15 | bloom=#a85aa8@1-12
ixora | Ixora coccinea | sclero | #3f6a2c | .7-1.8 | 1 | F.07 S.08 | indiawet! | bloom=#cc3c22@1-12
crepe ginger | Hellenia speciosa | broad | #4a7634 | .8-2.2 | .9 | F.09 S.04 G.004 | indiawet seasia:.6 indochina:.6 indiadry:.2 papua:.3 wettropics:.1 | bloom=#dedede@6-10
wild turmeric | Curcuma aromatica | broad | #5a8238 | .4-1 | 1 | F.14 S.05 | indiawet indochina indiadry:.4 | bare
glory bower | Clerodendrum infortunatum | broadshrub | #4e7434 | .8-2.2 | .9 | F.08 S.08 | indiawet! indiadry:.7 indochina:.2 | bloom=#ddd2d2@2-5
karvi | Strobilanthes callosa | shrub | #4c6c3a | .9-2.4 | .9 | F.10 S.06 | indiawet:.5 indiadry:.3 | bloom=#8a86cc@8-10 lat=14..21
mountain balsam | Impatiens balsamina | foxglove | #c674a4 | .25-.7 | 1 | F.14 G.08 S.08 | indiawet! indiadry:.5 | m=6-10 size=.032
hairy smithia | Smithia hirsuta | clover | #dfb71e | .1-.35 | 1 | G.5 | indiawet! indiadry:.3 | m=8-10 size=.018
pauciflora dayflower | Murdannia pauciflora | clover | #8c7ecc | .1-.3 | 1 | G.2 F.05 | indiawet indochina:.7 | m=7-11 size=.02
flame of the forest scrub | Butea monosperma | broadshrub | #5c7842 | 1.2-3.2 | .8 | S.04 G.004 F.02 | indiadry! | bloom=#d65a1c@2-4 bare
wild jujube | Ziziphus nummularia | shrub | #6f7f55 | .6-2 | 1 | S.10 G.012 T.02 R.02 | indiadry! thar! arabia:.05 | 
karonda | Carissa spinarum | sclero | #4a6632 | .8-2.4 | 1 | S.09 F.06 R.02 | indiadry! indiawet:.3 escarpment:.5 afmont:.3 indochina:.3 eastafrica:.4 | bloom=#dedede@3-6
conkerberry | Carissa lanceolata | sclero | #4a6632 | .8-2.4 | 1 | S.09 F.06 R.02 | topend:.1 | bloom=#dedede@3-6
Indian spurge tree | Euphorbia neriifolia | ocotillo | #5f7e42 | .9-2.8 | 1.3 | R.03 S.02 | indiadry | slope=70
Indian bamboo | Dendrocalamus strictus | bamboo | #6a7f3c | 2-4 | 1.2 | F.05 S.03 | indiadry! himwest:.05 indochina:.5 | 
crown flower | Calotropis gigantea | broadshrub | #788a72 | .9-2.6 | .9 | S.02 T.008 G.004 | indiadry indochina:.3 | bloom=#b49ac4@1-12
Mexican prickly poppy | Argemone mexicana | poppy | #dfc02c/#7f9484 | .3-.8 | 1 | T.10 G.03 S.05 C.03 | indiadry thar mexico! sahel:.2 hawaiidry:.1 stormisles | m=1-5 size=.055
golden prickly poppy | Argemone aenea | poppy | #dfc02c/#7f9484 | .3-.8 | 1 | T.10 G.03 S.05 C.03 | chihuahua:.2 | m=1-5 size=.055
phog | Calligonum polygonoides | broom | #7a8058 | .7-2 | 1.1 | A.025 S.03 | thar! | bloom=#c98a7c@2-4
desert cotton | Aerva javanica | cushion | #8c927f | .3-1 | .9 | S.10 T.04 A.03 G.02 | thar! arabia:.6 sahel:.6 sahara:.3 horn:.3 socotra:.6 | bloom=#dedace@10-4
kair | Capparis decidua | broom | #6a7d4c | .9-2.6 | 1 | S.05 T.006 R.01 | thar! sahel:.2 arabia:.1 | bloom=#cc4a3a@2-4

# ---- south-east Asia, New Guinea
wild banana | Musa acuminata | broad | #5b8a38 | 1.6-4 | 1 | F.05 S.05 G.002 | seasia! indochina! malesmont:.3 papua:.5 indiawet:.3 | e=0-1500
torch ginger | Etlingera elatior | broad | #4a7632 | 1.4-3.6 | .9 | F.09 S.03 | seasia! | bloom=#cc4a5c@1-12
rattan | Calamus caesius | fern | #55793a | 1-3 | 1 | F.08 | seasia! indochina:.5 | 
giant taro | Alocasia macrorrhizos | broad | #4b7a34 | .8-2.4 | 1 | F.08 S.03 G.003 | seasia papua! wettropics pacific! chinasouth:.4 aueast:.05 | 
giant swordfern | Nephrolepis biserrata | fern | #55802f | .5-1.2 | 1 | F.25 S.10 | seasia papua! guinea:.6 pacific! wettropics:.5 neowet:.3 madagwet:.5 atlantica:.3 indiawet:.4 florida:.3 | 
bamboo grass | Bambusa bambos | bamboo | #6a843a | 2-4 | 1.2 | F.05 S.04 G.002 | indochina! indiawet:.6 seasia:.3 | 
pagoda flower | Clerodendrum paniculatum | broadshrub | #456f30 | .8-2 | .9 | F.05 S.05 | seasia indochina:.7 | bloom=#cc4626@1-12
Siam tulip | Curcuma alismatifolia | tulip | #c884b0 | .3-.7 | 1 | G.12 F.08 | indochina! | m=6-9 size=.08
wild gardenia | Gardenia obtusifolia | shrub | #56743a | .8-2.4 | .9 | F.05 S.05 G.005 | indochina:.7 | bloom=#dedec6@2-4 bare
Philippine ground orchid | Spathoglottis plicata | lily | #b45aa4 | .3-.8 | 1 | G.05 S.04 F.02 | seasia! papua! pacific! hawaiiwet! malesmont:.6 wettropics:.3 | m=1-12 size=.035
Malayan balsam | Impatiens platypetala | clover | #cf6aa0 | .2-.5 | 1 | F.12 G.03 | seasia malesmont! | m=1-12 size=.035
Low's rhododendron | Rhododendron lowii | broadshrub | #4b6636 | 1-3 | .9 | S.08 F.04 | malesmont! malesalp:.6 | bloom=#deb24a@1-12 e=1800-3700 lat=4..8
Javanese edelweiss | Anaphalis javanica | cushion | #8c9782 | .5-2 | .9 | S.12 G.014 T.03 V.03 | malesmont! | bloom=#dcd8c4@4-9 e=1700-3500 lat=-10..4
Papuan everlasting | Anaphalis hellwigii | cushion | #8c9782 | .5-2 | .9 | S.12 G.014 T.03 V.03 | malesalp:.6 | bloom=#dcd8c4@4-9 e=1700-3500 lat=-10..4
mountain tea tree | Leptospermum recurvum | sclero | #66745a | .4-1.8 | 1 | S.18 R.05 | malesalp! malesmont:.3 | bloom=#dedede@1-12 e=2400-4000 lat=4..8
Papuan rhododendron | Rhododendron macgregoriae | sclero | #4e6a38 | .8-2.4 | .9 | S.09 F.03 | malesalp:.5 malesmont:.5 | bloom=#db8a2c@1-12 lon=130..152 e=800-3400
Papuan alpine tree fern | Cyathea atrox | treefern | #56743a | 1.2-3 | 1 | G.012 S.02 | malesalp! | lon=130..152 e=2700-3800
Kinabalu buttercup | Ranunculus lowii | disc | #dfb81a | .05-.15 | 1 | G.16 R.05 | malesalp! | m=1-12 size=.025
highland potentilla | Potentilla borneensis | clover | #dfbc26 | .04-.12 | 1 | G.2 R.06 | malesalp! malesmont:.3 | m=1-12 size=.02
caracas rattlebox | Crotalaria micans | spike | #dcb422 | .6-1.6 | 1 | G.05 S.07 T.04 | papua malesmont:.4 | m=1-12 size=.024
sea hibiscus | Talipariti tiliaceum | broadshrub | #54783a | 1.2-3.4 | 1 | S.05 F.03 A.01 | pacific! seasia:.4 papua:.5 madagwet:.2 | sea bloom=#dcc340@1-12
beach naupaka | Scaevola taccada | shrub | #67904a | .7-2.2 | 1.2 | A.08 S.10 R.03 G.006 | pacific! hawaiidry! hawaiiwet! seasia! papua madagwet:.5 madagdry:.5 topend:.4 wettropics:.7 indiawet:.4 | sea bloom=#dedade@1-12
beach morning glory | Ipomoea pes-caprae | clover | #b45aa4/#5e8a3c | .08-.2 | 1 | A.25 G.03 | pacific! seasia! papua! hawaiidry! hawaiiwet! indiawet! antilles! neodry! neowet! florida! topend wettropics! guinea! madagwet! madagdry! atlantica! restinga! aueast:.5 natal! eastafrica horn indochina! southeast:.5 | sea m=1-12 size=.05 lat=-35..35
red mangrove | Rhizophora mangle | mangrove | #4a6a32 | 1.5-4 | 1 | F.12 S.12 | neowet! antilles! florida! neodry! guinea! atlantica galapagos! restinga | tide
Samoan mangrove | Rhizophora samoensis | mangrove | #4a6a32 | 1.5-4 | 1 | F.12 S.12 | pacific:.2 | tide
stilt mangrove | Rhizophora stylosa | mangrove | #4c6c34 | 1.5-4 | 1 | F.12 S.12 | seasia! papua! indochina! wettropics! topend! pacific:.6 indiawet! indiadry chinasouth:.5 | tide
loop-root mangrove | Rhizophora mucronata | mangrove | #4c6c34 | 1.5-4 | 1 | F.12 S.12 | madagwet! madagdry! eastafrica! horn! arabia:.5 natal seasia! indochina! indiawet! indiadry | tide

# ---- Australia
coast beard-heath | Leucopogon parviflorus | sclero | #4e6334 | .7-2.2 | 1.1 | S.20 G.05 F.09 R.03 A.02 | tasmania:.6 | sea bloom=#dedcd2@2-6 slope=58
spike beard-heath | Leucopogon australis | sclero | #4e6334 | .7-2.2 | 1.1 | S.20 G.05 F.09 R.03 A.02 | aucoast! aueast:.4 | sea bloom=#dedcd2@2-6 slope=58
cushion bush | Leucophyta brownii | saltbush | #9ba595 | .25-.75 | 1 | R.14 S.28 G.10 T.08 | aucoast! tasmania:.6 kwongan:.3 mallee:.3 | sea bloom=#cfc88a@6-9 slope=68
coast daisy-bush | Olearia axillaris | saltbush | #818d76 | .6-1.8 | 1 | S.14 G.045 A.03 R.03 | aucoast! kwongan! tasmania:.3 mallee:.4 aueast:.1 | sea slope=56
coast tussock grass | Poa poiformis | tussock | #7c875e | .3-.75 | .8 | G.42 S.24 R.10 A.03 | aucoast! tasmania! | sea dry=#8f8a62 slope=60
coast wattle | Acacia longifolia sophorae | shrub | #5a7038 | .8-2.6 | 1.3 | A.05 S.09 G.012 F.05 | aucoast! aueast! tasmania:.6 | sea bloom=#dfba28@1-4 slope=50
karkalla pigface | Carpobrotus rossii | clover | #c050a0/#6e8848 | .05-.15 | 1 | A.12 R.14 G.12 S.08 | aucoast! tasmania! kwongan:.4 mallee:.6 | sea m=2-8 size=.045 eye=#dcd8d0
sea box | Alyxia buxifolia | sclero | #55683f | .5-1.5 | 1 | S.09 R.04 G.015 | aucoast! tasmania:.5 kwongan:.3 mallee:.2 | sea slope=60
spinifex of the dunes | Spinifex sericeus | tussock | #93a07e | .25-.5 | 1.1 | A.5 | aucoast aueast! tasmania:.7 nznorth! nzsouth:.2 wettropics:.3 | sea slope=40
sweet bursaria | Bursaria spinosa | shrub | #50683a | .9-3 | .9 | S.05 F.05 G.004 | aucoast:.6 auwoodland! aueast:.5 tasmania:.4 mallee:.3 | bloom=#dedccc@6-9
silver banksia | Banksia marginata | banksia | #5e6f4c | .9-3 | .9 | S.07 F.05 G.004 | aucoast tasmania! aualp:.1 mallee:.2 | bloom=#cfc06a@8-12
common heath | Epacris impressa | heather | #4a5f3a | .3-1 | .7 | F.16 S.18 G.02 | aucoast! tasmania:.7 aueast:.2 | bloom=#cc6a88@11-5
austral bracken | Pteridium esculentum | bracken | #7a9032 | .5-1.4 | 1 | F.20 S.18 G.015 | aucoast! aueast! tasmania! nznorth! nzsouth! nztussock:.4 auwoodland:.3 kwongan:.3 aualp:.1 wettropics:.1 pacific:.1 | aut=#8a6d3a
austral grass tree | Xanthorrhoea australis | yucca | #667a4a | .8-2 | 1.2 | F.05 S.05 G.006 | aucoast:.7 aueast! tasmania:.3 | bloom=#dbd4b8@4-6
spiny-headed mat-rush | Lomandra longifolia | tussock | #627c42 | .5-1 | .8 | F.18 S.10 G.05 R.04 | aueast! aucoast:.7 tasmania:.6 auwoodland:.5 wettropics:.1 | 
coastal rosemary | Westringia fruticosa | shrub | #6a7c66 | .6-1.8 | 1.1 | R.06 S.14 G.02 | aueast! | sea bloom=#dedee2@1-12 slope=66
heath banksia | Banksia ericifolia | banksia | #567038 | 1-3 | .9 | S.12 R.03 F.03 G.004 | aueast! | bloom=#d07a28@10-3 e=0-1000
Sydney golden wattle | Acacia longifolia | shrub | #5c7440 | 1-3.2 | .9 | S.05 F.05 | aueast:.7 | bloom=#dfb722@12-3
soft tree fern | Dicksonia antarctica | treefern | #4a6634 | 1.2-3.6 | 1 | F.05 | aueast:.4 tasmania! aucoast:.45 | e=0-1100
waratah | Telopea speciosissima | protea | #4e6a36 | .9-2.6 | .8 | F.02 S.025 | aueast:.4 | bloom=#c22434@3-5 lat=-35..-31.5
flannel flower | Actinotus helianthi | disc | #dcdccc/#8a9880 | .2-.6 | 1 | S.10 R.08 F.05 G.04 | aueast! | m=3-7 size=.055 eye=#a8b890
blue flax-lily | Dianella caerulea | iris | #6a78c8 | .3-.7 | 1 | F.12 S.08 G.03 | aueast! aucoast:.8 | m=2-6 size=.02
Tasman flax-lily | Dianella tasmanica | iris | #6a78c8 | .3-.7 | 1 | F.12 S.08 G.03 | tasmania:.4 aucoast:.5 | m=2-6 size=.02
Christmas bells | Blandfordia nobilis | bell | #d05a24 | .3-.7 | 1 | S.05 G.05 | aueast | m=6-8 size=.03
chocolate lily | Arthropodium strictum | lily | #a88cc8 | .2-.6 | 1 | G.16 F.10 S.06 | auwoodland! aucoast tasmania:.5 | m=3-6 size=.022
yellow buttons | Chrysocephalum apiculatum | everlasting | #ddb01f/#8a957c | .1-.4 | 1 | G.22 S.12 F.08 T.08 | auwoodland! aucoast:.7 mallee! aualp:.4 aueast:.5 mulga:.4 | m=3-8 size=.012
billy buttons | Craspedia gracilis | clover | #dfb21c | .15-.45 | 1 | G.2 S.05 | aualp! tasalp:.6 | m=5-8 size=.028
variable billy buttons | Craspedia variabilis | clover | #dfb21c | .15-.45 | 1 | G.2 S.05 | auwoodland:.4 | m=3-6 size=.026
silver snow daisy | Celmisia asteliifolia | disc | #dedede/#8f9a88 | .1-.35 | 1 | G.35 S.18 R.05 | aualp! tasalp! | m=6-8 size=.05 eye=#cfa21e
alpine mint bush | Prostanthera cuneata | sclero | #4a6338 | .3-1.1 | 1.1 | S.22 G.012 R.03 | aualp! | bloom=#d9d2e0@6-8
yellow kunzea | Kunzea muelleri | sclero | #5d6f46 | .15-.7 | 1.2 | S.35 G.05 R.03 | aualp! | bloom=#dcc84a@6-8
alpine podocarp | Podocarpus lawrencii | krummholz | #475e40 | .3-1.2 | 1.1 | R.10 S.08 | aualp! tasalp:.7 | slope=68
alpine pepper | Tasmannia xerophila | sclero | #48633a | .8-2.4 | .9 | F.10 S.09 | aualp | 
mountain pepper | Tasmannia lanceolata | sclero | #48633a | .8-2.4 | .9 | F.10 S.09 | tasalp:.3 | 
candle heath | Richea continentis | spike | #dcdab8 | .3-.9 | 1 | G.05 S.05 | aualp | wet=.3-30 m=6-8 size=.03
scoparia | Richea scoparia | gorse | #5a6f40 | .5-1.6 | 1 | S.22 G.012 F.05 | tasalp! | bloom=#c0483a@6-8
pandani | Richea pandanifolia | yucca | #4d6a38 | 1.4-4 | 1.1 | F.04 S.05 | tasmania:.7 tasalp:.7 | e=500-1300
cushion plant | Donatia novae-zelandiae | cushion | #5c7c3c | .06-.16 | 2 | G.3 R.12 S.2 | tasalp! nzalp:.6 | 
alpine coral fern | Gleichenia alpina | bracken | #6a8440 | .2-.5 | 1 | S.3 G.08 | tasalp tasmania:.5 | aut=#9a7a40
buttongrass | Gymnoschoenus sphaerocephalus | tussock | #838549 | .5-1.1 | .9 | G.28 S.20 | tasmania! tasalp:.5 | 
manuka tea-tree | Leptospermum scoparium | sclero | #55663c | .8-2.8 | .9 | S.14 F.05 G.012 | tasmania! aucoast:.4 nznorth! nzsouth! nztussock:.4 | bloom=#dcd4d6@4-7
Tasmanian Christmas bells | Blandfordia punicea | bell | #cc4326 | .3-.8 | 1 | G.05 S.05 | tasmania! | m=6-9 size=.03
Tasmanian white flag iris | Diplarrena moraea | iris | #dedede | .3-.7 | 1 | G.09 F.06 S.07 | tasmania! aucoast:.4 | m=4-7 size=.05
golden wattle | Acacia pycnantha | shrub | #5b7440 | 1-3.4 | .9 | S.06 F.05 G.004 | auwoodland! mallee:.7 aucoast:.2 | bloom=#e0b21c@1-4
hop bush | Dodonaea viscosa angustissima | sclero | #617440 | .8-2.4 | .8 | S.09 F.04 G.004 | auwoodland mulga:.6 mallee! | 
ruby saltbush | Enchylaena tomentosa | saltbush | #80856c | .2-.7 | 1.1 | S.12 T.06 G.02 F.08 | mallee mulga:.5 chenopod auwoodland:.3 kwongan:.1 | 
mallee eucalypt | Eucalyptus dumosa | sclero | #61734c | 1.4-3.6 | 1 | S.09 F.08 G.004 | mallee! | 
porcupine grass | Triodia scariosa | hummock | #838758 | .3-.7 | 1 | S.18 F.16 T.05 G.03 A.05 | mallee! auwoodland:.05 | dry=#94905f
broom honey-myrtle | Melaleuca uncinata | broom | #55694a | .9-2.6 | .9 | S.10 F.04 | mallee! kwongan:.6 | bloom=#d8d2a0@4-6
balga grass tree | Xanthorrhoea preissii | yucca | #62774a | 1-3.2 | 1.2 | F.05 S.06 G.006 | kwongan! | bloom=#dbd4b8@3-6
showy dryandra | Banksia formosa | protea | #5b7448 | .9-2.6 | .9 | S.09 R.02 G.005 | kwongan! | bloom=#d9962c@2-5
swan river myrtle | Hypocalymma robustum | sclero | #4f683c | .3-1.1 | 1 | F.14 S.16 G.01 | kwongan! | bloom=#c86a98@1-4
smokebush | Conospermum stoechadis | lavender | #7f8c78 | .5-1.6 | .9 | S.14 A.03 G.012 | kwongan! | bloom=#cfd0cc@2-5
parrot bush | Banksia sessilis | sclero | #5c7644 | .9-2.8 | .8 | S.12 F.06 R.03 | kwongan | bloom=#d8c23c@11-4
zamia | Macrozamia riedlei | fern | #45682f | .7-1.8 | 1 | F.09 S.04 | kwongan | 
red and green kangaroo paw | Anigozanthos manglesii | lily | #a83a2a/#5e7a40 | .5-1.1 | 1 | S.09 F.06 G.06 A.03 | kwongan! | m=2-5 size=.045
pink everlasting | Rhodanthe chlorocephala | everlasting | #d8a4ba | .15-.4 | 1 | G.9 T.9 S.4 A.2 | kwongan! mulga! mallee:.3 | m=1-4 size=.045 eye=#5a3a24
blue leschenaultia | Leschenaultia biloba | clover | #3f7fd0 | .2-.5 | 1 | F.12 S.14 G.06 | kwongan! | m=2-5 size=.03
cowslip orchid | Caladenia flava | lily | #dfc636 | .1-.25 | 1 | F.12 S.08 | kwongan | m=1-5 size=.04
soft spinifex | Triodia pungens | hummock | #8f9660 | .25-.7 | 1.2 | S.42 A.32 T.34 G.34 R.14 V.10 F.10 | spinifex! topend:.15 | dry=#a09a5c lat=-27..-12 slope=58
lobed spinifex | Triodia basedowii | hummock | #868a58 | .25-.7 | 1.1 | S.42 A.36 T.34 G.34 R.10 V.10 F.10 | spinifex! mulga:.15 | dry=#a69c62 slope=58
curly spinifex | Triodia bitextura | hummock | #7f8a55 | .3-.9 | 1 | R.16 S.14 G.03 | topend:.6 | slope=62
mulga scrub | Acacia aneura | shrub | #7c8162 | 1-3.4 | .8 | S.05 G.018 T.012 F.08 | mulga! spinifex:.9 mitchell:.1 | bloom=#d9b83a@1-12
sandhill cane-grass | Zygochloa paradoxa | hummock | #8f9468 | .7-1.6 | 1 | A.09 | spinifex:.6 mulga! | lon=132..145
silver cassia | Senna artemisioides | shrub | #80866a | .6-1.8 | .9 | S.08 G.02 T.02 R.02 | mulga! spinifex mallee:.6 chenopod:.3 mitchell:.1 | bloom=#deb528@1-5
crimson turkey bush | Eremophila latrobei | shrub | #777f60 | .5-1.6 | .9 | S.09 T.02 G.02 R.02 | mulga! spinifex:.6 | bloom=#c04a5c@12-4
honey grevillea | Grevillea eriostachya | shrub | #7c8460 | .9-2.4 | .9 | A.03 S.03 | spinifex! | bloom=#d9b82a@1-6
holly grevillea | Grevillea wickhamii | shrub | #788160 | .9-2.8 | .8 | S.03 R.02 G.004 | spinifex:.8 topend:.5 | bloom=#c84a34@11-4
bladder saltbush | Atriplex vesicaria | saltbush | #8b9484 | .25-.7 | 1 | S.35 T.18 G.24 V.06 | chenopod! mulga:.3 mallee:.4 auwoodland:.05 | 
pearl bluebush | Maireana sedifolia | saltbush | #929b8e | .4-1.1 | 1 | S.18 T.10 G.12 | chenopod! mallee:.5 mulga:.3 kwongan:.05 | 
black bluebush | Maireana pyramidata | saltbush | #6d7a66 | .5-1.4 | .9 | S.10 T.06 G.06 | chenopod mulga:.15 | 
old man saltbush | Atriplex nummularia | saltbush | #8a9484 | .9-2.6 | 1 | S.04 T.02 G.012 | chenopod auwoodland:.1 mitchell:.2 mulga:.2 | 
lignum | Duma florulenta | broom | #6f7d58 | .9-2.4 | 1.2 | G.02 S.05 T.02 | auwoodland:.4 chenopod:.3 mulga:.3 mitchell! | wet=.5-120
Sturt's desert pea | Swainsona formosa | clover | #c01f22 | .1-.25 | 1 | T.10 A.08 S.08 G.06 V.05 | mulga! spinifex! chenopod! | m=1-5 size=.07 eye=#181014
parakeelya | Calandrinia balonensis | clover | #c04aa4 | .1-.25 | 1 | A.16 S.08 T.06 | spinifex! mulga | m=1-4 size=.035
mulla mulla | Ptilotus exaltatus | thistle | #c09abc | .3-.8 | 1 | T.10 S.09 G.09 V.04 | spinifex! mulga! mitchell topend:.2 | m=1-5 size=.06
poached egg daisy | Polycalymma stuartii | everlasting | #dedede | .15-.4 | 1 | A.3 S.14 T.1 | mulga! spinifex:.7 chenopod | m=1-4 size=.035 eye=#d9ae2c
sand palm | Livistona humilis | fanpalm | #64804a | .9-3 | .9 | F.03 S.04 G.006 | topend! | lat=-15..-11 lon=129..137
fern-leaved grevillea | Grevillea pteridifolia | shrub | #7d8f76 | 1.2-3.4 | .8 | S.04 F.02 G.004 | topend! wettropics:.2 | bloom=#d98a22@11-3
kapok bush | Cochlospermum fraseri | broadshrub | #6b8a44 | 1.2-3.4 | .7 | S.03 F.02 R.02 G.003 | topend! | bloom=#e0c02c@11-3 bare
turkey bush | Calytrix exstipulata | broom | #5c7044 | .8-2.6 | .9 | S.06 R.03 F.03 G.004 | topend! | bloom=#c65a96@11-2
pandanus | Pandanus spiralis | yucca | #5e7f44 | 1.4-4 | 1.2 | S.02 F.01 G.004 | topend! wettropics:.3 | wet=.5-90
native lasiandra | Osbeckia australiana | disc | #b060ac | .3-.9 | 1 | G.05 S.05 R.03 | topend! | m=6-10 size=.035
northern crinum | Crinum angustifolium | lily | #dedede | .4-.8 | 1 | G.05 S.03 | topend! mitchell:.2 wettropics:.2 | m=5-9 size=.09
Daintree fan palm | Licuala ramsayi | fanpalm | #467030 | 1.2-3.6 | .9 | F.06 | wettropics! | 
native ginger | Alpinia caerulea | broad | #47702f | .7-2 | 1 | F.12 S.03 | wettropics! aueast:.15 | 
broad-leaved palm lily | Cordyline cannifolia | broad | #44692f | .9-2.6 | .7 | F.07 | wettropics! | 

# ---- New Zealand
snow tussock | Chionochloa rigida | tussock | #97905a | .6-1.3 | 1 | G.35 S.30 R.05 | nzalp! nztussock! nzsouth:.1 | e=450-1900 slope=58
hard tussock | Festuca novae-zelandiae | tussock | #98945f | .25-.55 | .8 | G.6 S.4 V.03 T.10 | nztussock! nzalp:.3 | e=100-1500 slope=54
red tussock | Chionochloa rubra | tussock | #a0803f | .7-1.4 | 1 | G.22 S.12 | nznorth:.4 nzalp:.5 nzsouth:.35 nztussock:.3 | e=250-1500
golden speargrass | Aciphylla aurea | swords | #9b9440 | .4-1 | 1 | G.03 S.03 R.03 V.01 | nztussock! nzalp! | e=300-1700 slope=60
matagouri | Discaria toumatou | gorse | #5d5d44 | .7-2.6 | .9 | S.09 G.014 V.03 T.02 | nztussock! | e=50-1100
harakeke flax | Phormium tenax | flax | #596841 | 1.1-2.6 | .8 | S.06 G.018 F.01 A.01 | nznorth! nzsouth! nztussock:.4 | bloom=#8a3a28@5-7 e=0-1000
oioi, jointed wire rush | Apodasmia similis | rush | #8b6a3f | .6-1.25 | 1 | G2.2 S2.2 T2 A1.2 V.5 R.05 | nznorth! nzsouth! | salt=.05-1.7 e=0-150
toetoe | Austroderia richardii | tussock | #86905e | 1.1-2.6 | .8 | S.05 G.015 V.015 | nzsouth! nztussock:.4 | wet=.5-80 e=0-900
toetoe | Austroderia fulvida | tussock | #86905e | 1.1-2.6 | .8 | S.05 G.015 V.015 | nznorth:.7 | wet=.5-80 e=0-900
mingimingi | Coprosma propinqua | shrub | #565b38 | .7-2.4 | 1 | S.10 G.008 F.03 | nzsouth! nztussock! nznorth:.5 | 
hebe | Veronica salicifolia | sclero | #587c3e | .8-2.4 | 1 | S.09 F.03 R.03 G.005 | nzsouth! nznorth:.4 nztussock:.3 | bloom=#d6cfe0@7-9
mountain flax | Phormium cookianum | flax | #626f43 | .6-1.5 | 1 | S.07 R.04 G.02 | nzalp:.7 nznorth:.5 nzsouth:.4 | bloom=#c9b548@5-7 slope=70
inaka | Dracophyllum longifolium | broom | #6e6a42 | .8-2.6 | .9 | S.09 G.012 F.03 | nzalp! nzsouth:.6 | 
crown fern | Lomaria discolor | fern | #4f742c | .5-1.1 | 1 | F.35 | nzsouth! nznorth! | 
silver fern, young | Cyathea dealbata | treefern | #4c6e34 | 1-3 | 1 | F.03 S.01 | nznorth! | e=0-700
nikau, young | Rhopalostylis sapida | fern | #55803a | 1.2-3 | .8 | F.03 | nznorth:.6 | e=0-300
snow totara | Podocarpus nivalis | krummholz | #55683a | .3-1 | 1.2 | S.14 R.08 G.01 | nzalp! | slope=64
Mount Cook lily | Ranunculus lyallii | disc | #dedede/#4f7a38 | .3-.9 | 1 | G.05 S.06 R.03 V.02 | nzalp! | m=5-7 size=.065 eye=#d0c23a lat=-47..-42.5 e=600-1700
large mountain daisy | Celmisia semicordata | disc | #dedede/#8c9a88 | .2-.55 | 1 | G.14 S.12 R.05 | nzalp! | m=6-8 size=.08 eye=#cfa41e e=500-1900
New Zealand gentian | Gentianella bellidifolia | tulip | #dedede | .05-.2 | 1 | G.2 R.05 | nzalp! nznorth:.1 | m=7-9 size=.024
Russell lupin | Lupinus polyphyllus hybrids | lupine | #9166bc | .6-1.2 | 1 | G.12 V.3 T.1 S.06 | nztussock! nzsouth:.3 | m=5-7 size=.016 nat
viper's bugloss | Echium vulgare | spike | #5b6cc4 | .4-.9 | 1 | V.10 G.05 T.08 S.05 | nztussock balkans:.7 transcauc pontic! europe:.4 anatolia medmont:.5 alps:.2 | m=5-8 size=.018
New Zealand ice plant | Disphyma australe | clover | #ddc4d8/#6f8a50 | .04-.1 | 1 | R.12 A.05 G.05 | nznorth nzsouth | sea m=4-9 size=.03
rengarenga | Arthropodium cirratum | lily | #dedede | .4-.8 | 1 | F.05 R.05 S.03 | nznorth | sea m=5-7 size=.03

# ---- Hawaii and the Pacific
hapuu tree fern, young | Cibotium glaucum | treefern | #55803a | 1-3 | 1 | F.10 S.03 | hawaiiwet! | e=100-1800
ieie | Freycinetia arborea | broad | #4c7634 | .8-2.4 | .8 | F.07 | hawaiiwet:.7 | bloom=#cf5a2c@1-12
ohelo | Vaccinium reticulatum | dwarf | #5c6f3e | .2-.7 | 1 | S.14 V.05 R.05 G.02 T.05 | hawaiiwet:.4 hawaiidry! hawaiialp! | e=600-3400
pukiawe | Leptecophylla tameiameiae | sclero | #52623e | .5-2 | 1 | S.12 R.05 V.03 G.012 F.03 | hawaiidry! hawaiialp! hawaiiwet:.4 | e=300-3200 slope=58
ohia scrub | Metrosideros polymorpha | shrub | #5b7046 | .7-2.8 | .8 | S.06 R.03 V.02 F.05 G.004 | hawaiidry! hawaiiwet! hawaiialp:.2 | bloom=#c22c22@1-12 slope=62
ilima | Sida fallax | cushion | #75855c | .2-.9 | 1.1 | S.09 A.04 G.03 R.03 | hawaiidry! pacific:.2 | bloom=#dfae24@1-12 e=0-600
Haleakala silversword | Argyroxiphium sandwicense | swords | #a0aa9c | .3-.6 | 1 | V.012 T.012 R.004 | hawaiialp! | bloom=#8a3a54@6-9 e=2000-3700 lat=18.5..21.5
mamane | Sophora chrysophylla | shrub | #6c7d56 | 1-3 | .9 | S.07 G.008 V.005 | hawaiialp! hawaiidry:.2 | bloom=#dfb72a@11-5 e=1000-3100
fountain grass | Cenchrus setaceus | tussock | #9a9468 | .5-1 | .9 | G.22 S.18 R.09 V.06 T.08 | hawaiidry! canary:.6 northsahara:.1 arabia:.05 | nat lat=15..31
white ginger | Hedychium coronarium | broad | #4f7c34 | .8-1.8 | 1 | F.08 S.04 G.003 | hawaiiwet:.6 pacific neocloud:.3 atlantica! neowet:.2 madagwet:.3 | bloom=#dedede@6-11 nat
ti plant | Cordyline fruticosa | broad | #4a7434 | .8-2.6 | .8 | F.07 S.04 | pacific! hawaiiwet papua! seasia:.3 | 
red hibiscus | Hibiscus rosa-sinensis | broadshrub | #446c2e | .9-2.6 | .9 | S.04 F.01 | pacific! | bloom=#c8283a@1-12
guava | Psidium guajava | shrub | #59733c | .9-2.8 | .9 | S.10 G.008 F.03 | rapanui! pacific:.4 galapagos:.4 hawaiiwet:.4 neodry:.4 stormisles! madagwet:.4 neowet:.4 atlantica:.3 | nat e=0-1500
beach pea | Vigna marina | clover | #dfc42e | .08-.25 | 1 | A.16 S.04 | pacific hawaiidry:.7 papua:.7 seasia:.5 topend:.3 | sea m=1-12 size=.02

# ---- Mexico, Central America, the Caribbean, tropical South America
garambullo | Myrtillocactus geometrizans | saguaro | #64806a | 1.2-4 | 1.6 | S.012 R.010 T.005 | mexico! | slope=60
organ pipe pitayo | Stenocereus pruinosus | saguaro | #5b7550 | 1.4-5 | 1.2 | S.010 R.010 T.003 | mexico! neodry:.25 | lat=14..24
organ pipe cactus | Stenocereus thurberi | saguaro | #5f7448 | 1.2-4.5 | 1.3 | S.006 R.006 T.002 | sonoran:.7 | lat=22..32.3 lon=-115..-108 e=0-1000 slope=62
cardon | Pachycereus pringlei | saguaro | #63775a | 2-10 | 1.2 | S.007 R.005 T.004 V.002 | sonoran! | lat=22..31 lon=-116..-109 e=0-900
boojum | Fouquieria columnaris | ocotillo | #7a7c56 | 2-9 | .5 | S.012 R.010 T.004 | sonoran! | lat=27..31 lon=-116..-112
maguey | Agave salmiana | rosette | #64806c | .8-2 | 1 | S.03 T.02 R.02 G.012 C.01 | mexico! madrean:.5 | bloom=#d8bc3a@5-8
nopal | Opuntia streptacantha | pricklypear | #5f7a50 | 1-3 | .9 | S.05 T.02 R.03 G.012 | mexico! madrean:.4 | bloom=#dba02c@3-6
palma china | Yucca filifera | yucca | #6a7a54 | 1.8-6 | 1.1 | S.008 T.005 G.003 | mexico! chihuahua:.3 | bloom=#dedbc4@4-6 lat=18..27
huizache | Vachellia schaffneri | gorse | #63753e | .9-2.8 | 1.1 | S.06 G.010 T.008 | mexico! chihuahua:.1 | bloom=#dcaa22@12-3
tejocote | Crataegus mexicana | shrub | #55703a | 1.2-3.2 | .8 | S.05 F.03 G.003 | madrean | bloom=#dedede@2-4 e=1800-3000
willow ragwort | Barkleyanthus salicifolius | shrub | #67824a | .9-2.6 | .9 | S.10 F.04 G.012 T.03 | madrean! mexico:.7 zacaton:.4 | bloom=#dfb626@10-4 e=1200-3400
Texas madrone | Arbutus xalapensis | sclero | #4d6636 | 1.2-3.2 | .8 | S.05 F.04 | madrean | e=1500-3000
bracken of the Americas | Pteridium caudatum | bracken | #7a9032 | .6-1.8 | 1 | S.22 F.09 G.015 | neocloud madrean! neowet:.3 antilles:.05 cerrado:.05 | 
Mexican sunflower | Tithonia tubaeformis | aster | #df9a1c | .8-2 | 1 | T.08 G.05 S.05 C.03 | mexico! madrean neodry:.4 | m=7-11 size=.075 eye=#b07a14
pineapple sage | Salvia elegans | spike | #c62a28 | .5-1.4 | 1 | F.08 S.06 | madrean! zacaton:.3 | m=8-2 size=.028
Mexican lupine | Lupinus montanus | lupine | #6a66b4 | .4-1 | 1 | G.14 F.09 S.08 | zacaton! madrean:.5 | m=6-11 size=.018 e=2800-4200
snow ragwort | Senecio procumbens | disc | #dfb422 | .05-.2 | 1 | G.12 T.09 V.08 R.05 | zacaton | m=6-11 size=.035
mountain thistle | Eryngium proteiflorum | thistle | #a8b0c0 | .4-1 | 1 | G.04 R.02 S.03 | zacaton! | m=7-11 size=.09
alpine Mexican juniper | Juniperus monticola | krummholz | #435a3c | .5-1.6 | 1 | S.12 R.04 G.008 | zacaton! | e=3000-4600 slope=60
bullhorn acacia | Vachellia collinsii | gorse | #5f7a3c | 1.2-3 | .8 | S.06 F.04 G.005 | neodry! | lat=7..23 bare
pinguin, wild pineapple | Bromelia pinguin | swords | #5a7a3c | .6-1.4 | 1 | F.10 S.07 G.004 | neodry! antilles! | bloom=#c04a4a@5-8
sage rose | Turnera ulmifolia | poppy | #dfbd2a | .3-.8 | 1 | S.08 G.05 T.05 R.03 | neodry antilles! | m=1-12 size=.045
white alder | Turnera subulata | poppy | #dfbd2a | .3-.8 | 1 | S.08 G.05 T.05 R.03 | restinga:.6 caatinga:.6 | m=1-12 size=.045
croton scrub | Croton niveus | shrub | #6a7c4e | .8-2.4 | .9 | S.14 F.05 G.006 R.02 | neodry antilles:.6 | bare
Turk's cap cactus | Melocactus intortus | barrel | #5a7448 | .2-.7 | .9 | R.02 S.015 T.006 | antilles! | bloom=#b83a4a@1-12 slope=66
pipe organ cactus | Pilosocereus royenii | saguaro | #64806c | 1.2-4.5 | 1.4 | R.010 S.010 | antilles! | slope=66
Caribbean agave | Agave karatto | rosette | #688058 | .7-1.5 | 1 | R.03 S.03 G.003 | antilles! | bloom=#dcb82c@1-5 slope=66
sea grape scrub | Coccoloba uvifera | broadshrub | #567a3c | .9-3 | 1.1 | A.05 S.07 R.02 | antilles! neodry:.6 neowet:.4 florida! | sea
pau-de-estalador | Coccoloba alnifolia | broadshrub | #567a3c | .9-3 | 1.1 | A.05 S.07 R.02 | restinga:.05 | sea
frangipani | Plumeria alba | broadshrub | #55783a | 1-3 | .7 | R.02 S.02 | antilles | bloom=#dedede@4-10 bare
heliconia | Heliconia latispatha | broad | #4e7e34 | 1.2-3.4 | .9 | F.09 S.07 G.005 | neowet! neocloud:.5 | bloom=#d2562a@1-12 e=0-1600
hot lips | Palicourea elata | shrub | #4c7434 | .7-2.2 | .9 | F.10 S.04 | neowet! neocloud:.6 | bloom=#c42a2c@11-6 e=0-1500
Panama hat plant | Carludovica palmata | fanpalm | #4f7e34 | .9-2.4 | 1 | F.09 S.04 | neowet! | e=0-1200
piper scrub | Piper auritum | broad | #55813a | .9-2.6 | .9 | F.07 S.08 G.005 | neowet! neocloud:.4 neodry:.1 | e=0-1800
elephant ear philodendron | Philodendron radiatum | broad | #44722e | .5-1.6 | 1 | F.09 | neowet | e=0-1200
wild cane | Gynerium sagittatum | bamboo | #6f9248 | 1.8-4 | 1.1 | V.08 G.012 S.05 | neowet! neocloud:.3 neodry:.3 atlantica:.1 | wet=.5-70 e=0-1600
porterweed | Stachytarpheta frantzii | spike | #6a4fb4 | .4-1.2 | 1 | G.05 S.07 F.03 | neowet! neodry:.4 | m=1-12 size=.014
blood flower | Asclepias curassavica | umbel | #d4621e | .4-1 | 1 | G.06 S.06 T.04 | neowet! neodry! antilles neocloud:.4 indiadry:.1 pacific:.3 atlantica:.4 cerrado:.2 | m=1-12 size=.05
wild tibouchina | Chaetogastra longifolia | disc | #b46cae | .4-1.2 | 1 | S.08 F.03 G.03 | neocloud! neowet:.4 | m=1-12 size=.035
wedelia | Sphagneticola trilobata | disc | #dfac18 | .15-.4 | 1 | G.12 S.08 F.04 A.05 | neowet! antilles:.6 atlantica pacific! seasia:.6 hawaiiwet:.6 wettropics:.6 indochina:.3 restinga florida:.4 | m=1-12 size=.025
young Andean tree fern | Cyathea caracasana | treefern | #547a36 | 1-3.2 | 1 | F.06 S.02 | neocloud! | e=1000-3300
climbing bamboo | Chusquea scandens | bamboo | #5f7d3e | 1.4-4 | 1.2 | F.16 S.12 G.003 | neocloud! paramo:.3 | e=1500-3700
poor man's umbrella | Gunnera insignis | broad | #55803a | .8-2 | 1.1 | S.06 F.03 G.004 | neocloud! | lat=7..12 e=900-3000
Bolivian fuchsia | Fuchsia boliviana | shrub | #4f7436 | .8-2.4 | .8 | F.06 S.05 | neocloud | bloom=#c42a48@1-12 e=1000-3200
frailejón | Espeletia grandiflora | yucca | #93a08a | .7-3.2 | 1.1 | G.14 S.16 R.02 | paramo! | bloom=#dcb62a@7-12 e=2900-4500 lat=0.5..11
chuquiraga | Chuquiraga jussieui | sclero | #5a6a40 | .4-1.3 | .8 | S.14 G.02 R.03 | paramo! puna:.2 | bloom=#d8761e@1-12 lat=-10..5 e=2900-4800
romerillo | Hypericum laricifolium | broom | #55693a | .4-1.6 | .9 | S.16 G.02 F.05 | paramo! neocloud:.2 | bloom=#deb626@1-12 e=2600-4200
páramo tussock | Calamagrostis effusa | tussock | #96905c | .4-1 | 1 | G.35 S.22 | paramo! | 
achupalla | Puya hamata | swords | #7f8a68 | .6-1.6 | 1 | G.012 S.018 R.008 | paramo! puna:.15 | e=2900-4400
páramo gentian | Gentianella cerastioides | tulip | #a070bc | .04-.14 | 1 | G.16 S.06 R.04 | paramo! | m=1-12 size=.024
Andean lupine | Lupinus alopecuroides | lupine | #7f7cb0/#8a9684 | .5-1.4 | 1 | G.03 V.02 S.03 T.03 | paramo! | m=1-12 size=.018 e=3600-4700
Andean lupine | Lupinus andicola | lupine | #7f7cb0/#8a9684 | .5-1.4 | 1 | G.03 V.02 S.03 T.03 | puna:.2 | m=1-12 size=.018 e=3600-4700
werneria | Rockhausenia pygmaea | disc | #dedede | .03-.08 | 1 | G.2 | paramo puna:.6 | m=1-12 size=.025 eye=#cfae24
ichu grass | Jarava ichu | tussock | #a89f68 | .4-1 | .8 | G.40 S.30 R.06 T.12 | puna! quechua:.8 | dry=#b3a66e e=2500-4900
tola | Parastrephia lepidophylla | broom | #6a7549 | .3-1.2 | 1 | S.28 G.06 T.08 V.03 A.02 | puna! | bloom=#d0b64a@11-3 lat=-28..-14 e=3300-4900
yareta | Azorella compacta | cushion | #74963f | .15-.6 | 1.8 | R.03 S.012 T.006 G.004 | puna! | e=3500-5000 slope=62 lat=-28..-12
pasacana cardón | Leucostele atacamensis | saguaro | #7a8364 | 1.4-7 | 1.2 | R.008 S.008 T.002 | puna! monte:.7 atacama:.2 | lat=-29..-18 e=1800-4000 slope=62 bloom=#dedede@5-7
qantu | Cantua buxifolia | shrub | #557040 | .9-2.6 | .8 | S.03 R.02 G.002 | puna:.5 quechua:.5 neocloud:.15 | bloom=#c4305c@1-12 lat=-19..-6 e=1200-3900
queen of the Andes | Puya raimondii | yucca | #75866c | 1.2-5 | 1 | S.004 G.0015 R.004 | puna:.35 | lat=-18..-8 e=3200-4600
tarwi | Lupinus mutabilis | lupine | #6f6cc0 | .5-1.4 | 1 | C.10 G.03 S.03 | puna! quechua:.5 | m=6-10 size=.018 lat=-20..3 e=2500-3900
tuna | Opuntia ficus-indica | pricklypear | #64794f | .8-2.4 | .9 | R.012 S.014 T.006 G.002 | quechua! | bloom=#dcaa24@9-2 e=1200-3300 slope=66 nat
retama | Spartium junceum | broom | #50682f | .9-2.6 | .9 | S.05 R.012 G.003 | quechua! | bloom=#e0b416@1-12 e=1800-3600 nat
blue cabuya | Agave americana | rosette | #6d8a84 | .8-1.7 | 1 | R.014 S.016 T.004 G.002 | quechua! | e=1500-3400 slope=66 nat
white chilca | Baccharis latifolia | shrub | #567540 | 1-2.4 | .8 | S.11 G.006 V.02 | quechua! neocloud:.1 | bloom=#d8d2c0@3-9 e=1600-3700
muña | Minthostachys mollis | shrub | #66794a | .4-1.2 | .9 | S.06 R.03 G.004 | quechua! puna:.2 | e=2300-3700
Andean beggartick | Bidens andicola | aster | #dca51c | .15-.5 | 1 | G.05 S.04 T.03 | quechua! puna:.4 | m=1-7 size=.03 e=2200-4200
chachacoma | Senecio nutans | aster | #d9b330 | .2-.7 | 1 | R.05 S.07 T.04 V.03 G.03 | puna! | m=5-9 size=.02
Andean cat's ear | Hypochaeris meyeniana | disc | #dfc62e | .02-.06 | 1 | G.12 T.05 V.05 | puna | m=5-9 size=.03
silverleaf princess flower | Pleroma heteromallum | broadshrub | #6d8466 | .9-2.6 | .9 | S.09 R.04 F.02 | atlantica! campos:.3 | bloom=#7a3ca0@6-10
naked-stem bromeliad | Aechmea nudicaulis | rosette | #5f8248 | .4-.8 | 1 | F.14 R.05 S.06 A.03 | atlantica! restinga! | bloom=#c83a2c@3-8 slope=70
Atlantic forest heliconia | Heliconia velloziana | broad | #4c7c34 | 1-2.6 | .9 | F.10 S.05 | atlantica! | bloom=#cf4a26@6-10
young juçara palm | Euterpe edulis | fern | #4f7a34 | 1-3 | .8 | F.05 | atlantica! araucaria:.2 | e=0-1100
vassoura | Baccharis dracunculifolia | shrub | #5c7844 | .9-2.6 | .8 | S.12 G.010 | atlantica:.7 araucaria! campos:.5 cerrado:.2 pampas:.4 | 
Brazilian tree fern | Dicksonia sellowiana | treefern | #4e7434 | 1.2-3.6 | 1 | F.05 | araucaria! atlantica:.25 | e=500-2200
taquara bamboo | Merostachys multiramea | bamboo | #63823e | 1.6-4 | 1.1 | F.12 S.05 | araucaria! atlantica:.5 | 
restinga clusia | Clusia hilariana | broadshrub | #547840 | .9-3 | .9 | S.10 A.03 F.05 | restinga! | bloom=#d9c0c4@8-1
restinga neoregelia | Neoregelia cruenta | rosette | #6a8a48 | .25-.5 | 1.1 | S.22 A.08 F.12 | restinga! | 
beach cactus | Cereus fernambucensis | cholla | #6a8548 | .4-1.4 | 1 | S.05 A.02 R.03 | restinga! atlantica:.1 | sea slope=68
canela-de-ema | Vellozia squamata | yucca | #69784c | .5-1.8 | .9 | S.10 G.03 R.06 | cerrado! campos! | bloom=#9a78c0@5-9 slope=64
murici | Byrsonima verbascifolia | broadshrub | #67804a | .6-2 | .9 | S.10 G.02 | cerrado! campos:.5 | bloom=#dfb42a@6-10
little cerrado palm | Syagrus petraea | fanpalm | #687f50 | .4-1.1 | .8 | S.07 G.03 | cerrado! | 
acumã palm | Syagrus flexuosa | fanpalm | #687f50 | .4-1.1 | .8 | S.07 G.03 | campos:.3 | 
lobeira, wolf apple | Solanum lycocarpum | broadshrub | #728568 | .9-2.8 | .9 | S.03 G.006 T.008 | cerrado! | bloom=#8468b8@1-12
chaparro | Curatella americana | broadshrub | #6d7f4c | 1.2-3 | .9 | S.05 G.008 | cerrado neodry:.1 | 
sempre-viva | Paepalanthus chiquitensis | clover | #dcdacc | .3-.9 | 1 | G.12 S.09 R.03 | cerrado! campos! | m=8-2 size=.07
cerrado calliandra | Calliandra dysantha | shrub | #55703c | .3-1 | .9 | S.06 G.03 | cerrado campos:.6 | bloom=#c0282e@11-4
tapu chamaecrista | Chamaecrista desvauxii | poppy | #e0b820 | .2-.7 | 1 | G.09 S.08 T.04 | cerrado! campos caatinga:.5 | m=8-1 size=.035
xique-xique | Xiquexique gounellei | cholla | #67805a | .6-2.2 | 1.3 | R.05 S.03 T.015 | caatinga! | slope=66
mandacaru | Cereus jamacaru | saguaro | #59765a | 1.6-6 | 1.6 | S.010 R.006 T.004 G.002 | caatinga! | bloom=#dedede@8-12
velame croton | Croton heliotropiifolius | shrub | #74836a | .5-1.6 | .9 | S.22 T.03 R.03 G.02 F.06 | caatinga! | bare
macambira | Encholirium spectabile | swords | #7a8c66 | .4-1 | 1 | R.16 S.05 T.01 | caatinga! | slope=74
jurema scrub | Mimosa tenuiflora | gorse | #5f7442 | .9-2.8 | .9 | S.09 F.05 G.008 | caatinga! | bloom=#dcd8c8@12-6 bare
tusca | Vachellia aroma | gorse | #62783e | .9-2.8 | 1 | S.09 G.014 F.04 | chaco! pampas:.1 | bloom=#dcab22@3-5
ucle | Cereus forbesii | saguaro | #5f7b62 | 1.4-5 | 1.6 | S.010 F.010 T.003 | chaco! monte:.1 | 
chaguar | Bromelia serra | swords | #63804a | .4-1 | 1 | F.16 S.08 | chaco! | 
quimil | Opuntia quimilo | pricklypear | #708462 | .9-3 | .9 | S.020 F.012 T.005 G.003 | chaco! monte:.1 | bloom=#cf4a24@4-7
red mock vervain | Glandularia peruviana | clover | #c8301f | .1-.3 | 1 | G.12 T.06 S.05 | pampas! chaco:.7 monte:.3 | m=2-9 size=.035
pampas grass | Cortaderia selloana | tussock | #869065 | 1.1-2.6 | .9 | G.018 S.05 V.01 | pampas! cantabria:.1 redwood:.15 nznorth:.1 chaparral:.1 atlheath:.05 | bloom=#dcd6bc@7-11
carqueja | Baccharis crispa | broom | #62803f | .3-.9 | 1 | G.03 S.14 R.03 | pampas! araucaria:.4 | 
chilca | Baccharis salicifolia | shrub | #5f7a40 | .8-2.4 | .9 | S.08 G.006 V.04 | pampas chaco:.6 monte:.3 sonoran:.3 atacama:.3 chaparral:.3 | wet=.5-60 bloom=#d8d2c0@3-9
wild petunia | Petunia integrifolia | poppy | #a03c9c | .1-.35 | 1 | G.08 T.06 A.04 | pampas! araucaria:.3 | m=4-9 size=.035
flor-das-almas | Senecio brasiliensis | goldenrod | #dfb01a | .7-1.5 | 1 | G.06 S.05 | pampas! araucaria! | m=2-6 size=.09
caraguatá | Eryngium pandanifolium | swords | #6e8a58 | .7-1.6 | 1 | G.03 S.04 | pampas araucaria:.5 | wet=.5-60
colapiche | Neosparton aphyllum | broom | #7c8556 | .6-1.6 | .9 | S.06 T.02 A.02 | monte | bloom=#dcd2dc@5-7
jarilla | Larrea divaricata | creosote | #57682f | .9-2.6 | 1 | S.12 T.04 R.02 G.02 V.02 | monte! | bloom=#dcb92c@4-6
retamo | Bulnesia retama | broom | #78895a | 1-3 | .9 | S.03 T.01 V.01 | monte | bloom=#dcb630@4-6
zampa saltbush | Atriplex lampa | saltbush | #86907c | .4-1.4 | 1 | S.09 T.05 G.02 | monte! patagonia:.4 | 
Patagonian prickly tephrocactus | Maihueniopsis darwinii | hedgehog | #75805c | .08-.25 | 1.8 | S.03 T.03 V.03 G.012 | patagonia monte | bloom=#dfb736@5-7
neneo | Azorella prolifera | cushion | #6c7d45 | .3-.9 | 1.2 | S.20 G.10 T.05 R.05 | patagonia! andes:.6 | bloom=#ccc04a@5-7
mata negra | Mulguraea tridens | shrub | #45502f | .4-1.3 | 1 | S.16 G.05 T.04 | patagonia! | bloom=#d8d2d8@5-6 lat=-53..-45
quilembay | Chuquiraga avellanedae | cushion | #66754a | .3-.9 | 1.1 | S.12 G.04 T.05 | patagonia! monte:.2 | bloom=#dcae32@5-7 lat=-48..-40
calafate | Berberis microphylla | shrub | #42552f | .6-2 | 1 | S.08 G.022 F.03 V.01 | patagonia! valdivia! andes:.5 | bloom=#dca01c@4-5 lat=-56..-38
coirón grass | Festuca gracillima | tussock | #a39c68 | .25-.55 | .8 | G.6 S.45 T.12 R.05 V.05 | patagonia! | dry=#aa9f68 lat=-55..-45
firetongue | Anarthrophyllum desideratum | cushion | #6d7c50 | .2-.7 | 1.1 | S.07 G.03 R.04 | patagonia:.7 andes:.3 | bloom=#d2541e@4-6 lat=-53..-43
Patagonian lupin | Lupinus polyphyllus | lupine | #7a66c0 | .6-1.2 | 1 | G.10 V.16 S.06 | valdivia! patagonia:.6 | m=5-7 size=.016 nat
cutleaf anemone | Anemone multifida | poppy | #dedcc6 | .15-.4 | 1 | G.10 S.06 | patagonia! andes valdivia:.6 rockies:.3 nrockies:.3 | m=4-6 size=.026
Darwin's slipper | Calceolaria uniflora | tulip | #dc8a1c | .04-.12 | 1 | G.05 S.05 V.04 | patagonia! andes! | m=5-7 size=.03 lat=-55..-45
Magellan ragwort | Senecio magellanicus | disc | #dfb526/#8c9880 | .1-.3 | 1 | G.09 S.06 R.05 V.05 | patagonia andes! | m=5-7 size=.035
chilco fuchsia | Fuchsia magellanica | shrub | #45682f | .8-2.6 | .9 | F.07 S.08 G.003 | valdivia! celtic:.1 | bloom=#b8284c@4-10 wet=.5-120 lon=-180..-4.9
Chilean firebush | Embothrium coccineum | shrub | #55733a | 1.1-3.4 | .7 | S.05 F.04 G.006 | valdivia! patagonia:.25 | bloom=#cc2a1c@4-6 lat=-56..-37
chaura | Gaultheria mucronata | sclero | #46622f | .4-1.3 | 1 | S.18 F.14 G.02 R.03 | valdivia! andes:.4 patagonia:.3 | bloom=#dcd4d2@4-6 
colihue cane | Chusquea culeou | bamboo | #6f8848 | 1.4-3.8 | 1.1 | F.14 S.08 G.004 | valdivia! | lat=-47..-35
diddle-dee | Empetrum rubrum | heather | #4a4e2c | .15-.45 | 1.3 | S.5 G.09 F.12 R.10 | andes! valdivia:.4 patagonia:.35 subantarctic:.5 | 
nalca | Gunnera tinctoria | broad | #5a8038 | .8-2 | 1.1 | S.05 F.03 G.003 | valdivia! celtic:.02 | wet=.5-60 e=0-900
alstroemeria | Alstroemeria aurea | lily | #dd8f1e | .3-.9 | 1 | F.09 G.08 S.06 | valdivia! | m=6-8 size=.05
espino scrub | Vachellia caven | gorse | #62743e | .9-2.8 | 1.1 | S.05 G.022 T.01 F.03 | matorral! pampas:.3 chaco:.2 | bloom=#dfae20@1-4
litre | Lithraea caustica | sclero | #4e6334 | 1-3 | 1 | S.12 F.06 R.03 G.004 | matorral! | bloom=#d6d0a8@3-5
colliguay | Colliguaja odorifera | sclero | #56694a | .7-2 | .9 | S.12 R.04 | matorral | slope=60
quisco | Leucostele chiloensis | saguaro | #66794c | 1-4 | 1.5 | R.012 S.010 | matorral! | bloom=#dedede@4-6 slope=64 lat=-35..-29
chagual | Puya chilensis | swords | #75875e | .7-1.8 | 1 | R.02 S.015 | matorral! | bloom=#c9c04a@3-5 slope=68
California poppy, gone wild | Eschscholzia californica | poppy | #e48a12/#6f7f66 | .15-.4 | 1 | G.12 T.2 V.09 S.05 | matorral | m=3-6 size=.05 nat
azulillo | Pasithea caerulea | iris | #5a6cc8 | .3-.9 | 1 | G.07 S.08 F.05 | matorral! | m=3-5 size=.03
huanaco's paw | Cistanthe grandiflora | poppy | #c04a98 | .2-.6 | 1 | S.06 R.07 T.12 V.08 A.10 | matorral atacama! | m=3-6 size=.045
Atacama copao | Leucostele deserticola | saguaro | #7a7f5e | .8-2.4 | 1.7 | R.010 S.012 V.003 | atacama! | lat=-30..-22 slope=64 e=0-1200
Atacama nolana | Nolana divaricata | cushion | #78825e | .3-.9 | .9 | S.06 R.02 V.012 T.008 | atacama! | bloom=#7a80c8@3-6
amancaes | Ismene amancaes | lily | #dfc22c | .15-.4 | 1 | G.05 S.04 R.02 | atacama:.5 | m=12-2 size=.09 lat=-14..-8
algarrobo scrub | Neltuma pallida | gorse | #667a48 | .9-2.8 | 1.1 | S.02 A.006 T.004 | atacama:.5 | lat=-15..-3
Galápagos candelabra cactus | Jasminocereus thouarsii | saguaro | #66785a | 1.6-6 | 1.4 | S.010 R.008 V.002 | galapagos! | slope=60
Galapagos prickly pear | Opuntia echios | pricklypear | #6b8052 | 1.2-4.5 | .9 | S.018 R.014 T.004 V.003 | galapagos! | bloom=#dfbb30@1-12
lava cactus | Brachycereus nesioticus | cholla | #a09a58 | .2-.6 | 1.2 | R.02 V.010 | galapagos! | 
muyuyo | Cordia lutea | broadshrub | #67804a | .9-2.8 | .9 | S.08 G.006 T.005 R.01 | galapagos! neodry:.1 atacama:.15 | bloom=#dfc42a@1-6
Galapagos carpetweed | Sesuvium edmonstonei | clover | #dcd2d0/#a04a30 | .05-.15 | 1 | R.18 T.3 V.12 A.05 | galapagos! | m=1-12 size=.016
Galapagos lantana | Lantana peduncularis | shrub | #5a7040 | .6-1.8 | 1 | S.12 R.02 G.008 | galapagos! | bloom=#dedade@1-6

# ---- the islands of the southern ocean
tussac grass | Poa flabellata | tussock | #6f8a4a | .7-1.8 | 1 | G.22 S.3 A.05 R.06 | subantarctic! | sea lon=-70..-30 slope=60
Kerguelen cabbage | Pringlea antiscorbutica | broad | #5e8440 | .2-.5 | 1.1 | G.05 S.08 R.04 V.02 | subantarctic! | lon=30..80
azorella cushion | Azorella selago | cushion | #6d9042 | .1-.35 | 1.6 | G.10 V.12 R.08 S.20 | subantarctic! andes:.3 | lat=-56..-40 
Antarctic burnet | Acaena magellanica | dwarf | #5c7646 | .06-.18 | 1.5 | G.35 S.30 V.05 | subantarctic! patagonia:.3 andes:.3 | aut=#8a4a2c
Macquarie daisy | Pleurophyllum hookeri | disc | #8a5a8c/#8c9a80 | .2-.6 | 1 | G.08 S.08 | subantarctic! | m=6-8 size=.03 lon=150..180

# ---- more that the thinner floras need
mountain muhly | Muhlenbergia macroura | tussock | #8f8c5a | .6-1.4 | .9 | S.12 G.16 F.05 | zacaton! madrean:.7 mexico:.1 | dry=#a0935e e=2300-4200
alpine fescue tussock | Festuca tolucensis | tussock | #96915f | .3-.7 | .9 | G.35 S.2 T.05 | zacaton! | e=3300-4700
angle-leaved ragwort | Roldana angulifolia | broadshrub | #5f7a44 | .7-2 | .9 | F.05 S.06 | madrean:.6 zacaton:.5 | bloom=#dcb428@11-4 e=2400-3600
gentian penstemon | Penstemon gentianoides | foxglove | #7a4aa0 | .4-1.2 | 1 | S.07 F.05 G.04 | zacaton! madrean:.6 | m=6-12 size=.035
Mexican marigold | Tagetes lucida | aster | #dfa51c | .3-.7 | 1 | G.10 T.06 S.06 | mexico! madrean! | m=8-11 size=.02
jimsonweed | Datura wrightii | poppy | #dedede/#5f7258 | .4-1.0 | 1 | T.03 V.02 S.02 | mexico:.5 sonoran:.4 arizona:.4 coplateau:.4 mojave:.5 chihuahua:.4 chaparral:.3 | m=5-10 size=.12
golden heather | Hudsonia ericoides | cushion | #6d7a4a | .1-.25 | 1.2 | A.14 S.16 | barrens! | bloom=#dcb92c@5-6
butterfly weed | Asclepias tuberosa | umbel | #db7a1c | .3-.8 | 1 | G.05 S.05 A.03 | barrens! eastern:.4 tallgrass:.4 southeast:.5 texas:.4 | m=6-8 size=.06
bayberry | Morella pensylvanica | shrub | #55703c | .7-2.2 | 1.1 | S.10 A.05 G.006 | barrens! eastern:.1 | bare
Arctic saxifrage | Micranthes nivalis | clover | #dcdad6 | .05-.18 | 1 | V.10 R.10 G.08 T.10 | polar! tundra:.4 | m=6-8 size=.012
Svalbard poppy | Papaver dahlianum | poppy | #dedcb4 | .06-.2 | 1 | V.14 T.14 R.08 G.05 | polar! fell:.05 | m=6-8 size=.035 lat=68..84 lon=-10..70
polar willow | Salix polaris | dwarf | #55703a | .02-.06 | 1.9 | G.9 S.8 T.3 V.12 | polar! tundra:.4 fell:.4 | aut=#b8982c bare lon=-20..180
Lemmon's paintbrush | Castilleja lemmonii | paintbrush | #b83f8a | .08-.2 | 1 | G.25 | sierralp! sierra:.3 | m=7-8
alpine gold | Hulsea algida | disc | #dfb422 | .1-.35 | 1 | R.07 V.08 T.05 | sierralp! | m=7-9 size=.05
oceanspray | Holodiscus discolor | shrub | #5d7048 | .4-1.8 | .9 | R.05 S.06 F.02 | sierralp:.6 sierra:.4 pnw:.5 arizona:.2 | bloom=#d8d2b8@6-8 bare slope=64
brinco-de-princesa fuchsia | Fuchsia regia | shrub | #4c6c38 | .7-2.2 | .8 | F.05 S.04 | araucaria:.8 atlantica:.2 | bloom=#c02c50@8-4
red hippeastrum | Hippeastrum petiolatum | lily | #cc4a22 | .25-.6 | 1 | G.04 S.05 | chaco! pampas:.3 araucaria:.4 | m=3-6 size=.09
Argentine blue-eyed grass | Sisyrinchium platense | iris | #7478c4 | .1-.35 | 1 | G.14 | pampas! araucaria chaco:.4 | m=2-6 size=.018
blue-eyed grass | Sisyrinchium vaginatum | iris | #7478c4 | .1-.35 | 1 | G.14 | campos:.3 | m=2-6 size=.018
macela everlasting | Achyrocline saturejoides | everlasting | #d8cc8a | .3-.8 | 1 | G.08 S.09 T.05 | pampas! araucaria campos:.6 atlantica:.3 cerrado:.2 | m=7-11 size=.04
blue daze | Evolvulus glomeratus | clover | #5f7fd6 | .08-.3 | 1 | S.12 T.10 G.08 R.05 | caatinga! cerrado campos chaco:.6 restinga:.6 neodry:.3 | m=1-12 size=.022
sand melocactus | Melocactus violaceus | barrel | #64804c | .12-.35 | 1 | A.03 S.03 | restinga! | bloom=#c0405a@1-12
bay bean | Canavalia rosea | clover | #b86aac | .08-.3 | 1 | A.12 S.05 | restinga! pacific:.6 antilles:.6 neodry:.5 guinea:.5 madagdry:.4 | sea m=1-12 size=.025
grahamia | Grahamia bracteata | poppy | #dcc8cc | .15-.5 | 1 | T.05 S.05 V.03 | monte! | m=3-7 size=.035
Jameson's rain lily | Habranthus jamesonii | lily | #d8b8c4 | .12-.3 | 1 | T.06 S.05 G.05 | monte! chaco:.3 | m=4-7 size=.05
Patagonian evening primrose | Oenothera odorata | poppy | #dfcf4a | .2-.7 | 1 | V.06 T.06 G.05 S.04 | patagonia! monte valdivia:.5 andes:.3 | m=4-8 size=.05
Chilean evening primrose | Oenothera picensis | poppy | #dfcf4a | .2-.7 | 1 | V.06 T.06 G.05 S.04 | matorral:.4 | m=4-8 size=.05
blue perezia | Perezia recurvata | disc | #7f98d8 | .04-.15 | 1 | G.08 R.06 V.06 S.05 | andes! patagonia:.8 | m=5-7 size=.03
red ourisia | Ourisia ruellioides | foxglove | #cc3a2c | .1-.3 | 1 | R.05 S.03 | valdivia andes | wet=.2-20 m=5-7 size=.03
copihue | Lapageria rosea | bell | #c4294c | .6-1.6 | 1 | F.05 | valdivia! | m=8-12 size=.045 lat=-42..-33
lily of the Incas | Alstroemeria pelegrina | lily | #d59ab4 | .2-.5 | 1 | R.05 S.05 | matorral | sea m=3-6 size=.05
añañuca | Rhodophiala bagnoldii | lily | #dfb62c | .2-.45 | 1 | T.05 A.05 S.05 | matorral:.2 | m=1-4 size=.06
añañuca | Zephyranthes ananuca | lily | #dfb62c | .2-.45 | 1 | T.05 A.05 S.05 | atacama! | m=1-4 size=.06
stemless calandrinia | Calandrinia acaulis | clover | #dcb8d0 | .02-.06 | 1 | G.12 T.05 | paramo:.7 puna:.7 | m=1-12 size=.035
páramo paintbrush | Castilleja fissifolia | paintbrush | #cf4a2c | .15-.5 | 1 | G.08 S.08 | paramo! | m=1-12
Galápagos cotton | Gossypium darwinii | poppy | #dfd050 | .7-2 | 1 | S.04 T.02 R.015 | galapagos! | m=1-12 size=.07
sea purslane | Sesuvium portulacastrum | clover | #c484ac/#6d8a44 | .05-.15 | 1 | A.10 R.04 | galapagos! antilles! pacific:.5 seasia:.4 indiawet:.4 florida:.5 guinea:.4 | sea m=1-12 size=.014
field marigold | Calendula arvensis | disc | #e0951c | .08-.25 | 1 | G.35 T.3 S.1 | argania! medwest:.6 levant! iberia:.6 espart aegean:.6 northsahara:.5 nile:.3 | m=12-5 size=.026 eye=#c07a14
Cupid's dart | Catananche caerulea | disc | #6f86d0 | .3-.6 | 1 | G.09 S.07 T.05 | medmont! iberia:.5 medwest:.2 | m=5-8 size=.04 eye=#3a3a78
mountain peony | Paeonia broteri | poppy | #c04a7c | .3-.6 | 1 | F.05 S.05 G.03 | medmont! iberia:.4 | m=4-6 size=.1 lon=-10..5
grape hyacinth | Muscari neglectum | clover | #3c3f96 | .08-.2 | 1 | G.2 S.1 T.1 | medmont anatolia! transcauc! balkans! medwest:.6 aegean pontic:.6 levant iberia:.5 espart | m=2-5 size=.02
Teide catmint | Nepeta teydea | spike | #8a7cc4 | .4-1 | 1 | T.05 V.04 S.05 | teide! | m=5-8 size=.018 e=1700-3000
Teide flixweed | Descurainia bourgaeana | cushion | #7c8a52 | .3-.9 | 1 | T.06 S.08 V.04 R.03 | teide! | bloom=#dcc22c@4-7 dry=#9a8658 e=1600-3000
codeso | Adenocarpus viscosus | shrub | #6f7c50 | .5-1.8 | 1 | S.09 T.03 F.05 R.03 | teide! canary:.4 | bloom=#dcab22@4-7 e=1000-2700
alpine aster | Aster alpinus | disc | #8a7cc8 | .06-.25 | 1 | G.16 R.08 | tianalp! altaialp! alpalp! caucalp:.7 mongolia | m=6-8 size=.045 eye=#d4a21c
Karelin's willow | Salix karelinii | dwarf | #5a6c40 | .1-.5 | 1.1 | G.10 S.35 | tianalp | aut=#b8982c bare
golden sea lavender | Limonium aureum | umbel | #dcb42c | .1-.35 | 1 | V.09 T.09 G.05 | gobi! mongolia:.3 turan:.2 tibet:.1 | m=6-8 size=.05
Gobi cancer root | Cistanche deserticola | spike | #d8cc7a | .2-.6 | 1 | A.02 T.012 | gobi | m=5-6 size=.03
milk iris | Iris lactea | iris | #9aa4d4 | .2-.45 | 1 | G.12 T.05 V.03 | gobi mongolia! tianshan:.6 tibet:.4 chinanorth:.4 | m=5-6 size=.05
tiger lily | Lilium lancifolium | lily | #d8661c | .6-1.4 | 1 | G.03 S.05 F.03 | chinasouth japan:.5 korea! chinanorth:.4 | m=7-8 size=.09
Poisson's primrose | Primula poissonii | spike | #b84a94 | .25-.6 | 1 | G.12 | hengduan! chinasouth:.1 | wet=.3-30 m=5-8 size=.026 e=2300-3800
Senegal persicaria | Persicaria senegalensis | spike | #cfa8b0 | .5-1.3 | 1 | G.05 T.03 | nile! sahel:.2 eastafrica:.2 | wet=.3-12 m=1-12 size=.012
sesban | Sesbania sesban | shrub | #5a7a3e | 1-3 | .8 | G.006 S.05 T.006 | nile! eastafrica:.2 sudan:.2 indiadry:.3 | bloom=#dcc03a@7-12 
castor bean | Ricinus communis | broadshrub | #55703a | 1-3 | .9 | T.02 S.04 G.003 | nile! canary:.2 indiadry:.4 eastafrica:.2 argania:.2 stormisles:.6 atlantica:.2 antilles:.2 rapanui:.6 | nat
African butterfly bush | Buddleja polystachya | shrub | #73826a | .9-2.8 | .9 | S.06 F.03 G.003 | escarpment! afmont:.4 | bloom=#d49a3a@10-3
Arabian pavonia | Pavonia arabica | poppy | #d8a8b8 | .2-.6 | 1 | S.06 R.05 T.04 | escarpment! arabia:.4 | m=1-12 size=.03
Persian violet | Exacum affine | clover | #7a68c8 | .15-.4 | 1 | F.06 R.06 G.05 | socotra! | m=10-3 size=.02
Socotran spurge | Euphorbia arbuscula | ocotillo | #6c7f54 | 1.2-3.5 | 1.5 | S.05 R.03 T.012 | socotra! | slope=62
karoo dicoma | Dicoma capensis | thistle | #b48ab0 | .05-.2 | 1 | A.05 T.05 S.05 G.04 | kalahari karoo! | m=4-9 size=.03
bi-coloured gazania | Gazania krebsiana | disc | #dd7a18 | .05-.2 | 1 | G.12 T.10 S.06 V.04 | karoo! kalahari:.6 highveld! succkaroo namib:.1 albany bushveld:.3 fynbos:.3 | m=1-6 size=.055 eye=#20140e
hoodia | Hoodia gordonii | barrel | #7c8464 | .3-.8 | 1 | V.012 S.015 T.008 | namib! karoo:.4 kalahari:.3 | bloom=#c89880@2-4
Madagascar everlasting | Helichrysum cordifolium | everlasting | #dcd8c4 | .2-.7 | 1 | S.09 G.09 R.06 | madagalt! madagwet:.4 | m=1-12 size=.025
Madagascar ground orchid | Cynorkis fastigiata | bell | #c8a0c4 | .15-.4 | 1 | G.09 F.06 R.05 | madagalt madagwet | m=5-10 size=.02
Madagascar bush daisy | Psiadia altissima | shrub | #5c7844 | .8-2.4 | .9 | S.10 G.008 F.04 | madagalt! madagwet | bloom=#dcc44a@4-9
porcupine flower | Barleria prionitis | shrub | #55703a | .4-1.2 | .9 | S.09 F.04 R.02 | thar indiadry! horn:.5 eastafrica:.4 escarpment:.4 | bloom=#dd9a2c@9-3
country kariyat | Exacum bicolor | clover | #8f86cf | .2-.6 | 1 | G.12 S.05 | shola! indiawet:.6 | m=8-10 size=.035
Nepal satyrium | Satyrium nepalense | spike | #d2a0bc | .2-.6 | 1 | G.09 | shola! himwest:.2 hengduan:.2 | m=7-11 size=.016
rose myrtle | Rhodomyrtus tomentosa | shrub | #5c7448 | .8-2.2 | .9 | S.12 G.008 F.03 | shola! seasia:.4 chinasouth:.5 indochina:.4 hawaiiwet:.2 | bloom=#c86a98@3-6
Papuan alpine gentian | Gentiana ettingshausenii | tulip | #7f98d8 | .03-.1 | 1 | G.12 R.04 | malesalp! | m=1-12 size=.024 lon=130..152
sticky everlasting | Xerochrysum viscosum | everlasting | #dfac1e | .2-.6 | 1 | G.10 S.09 T.08 F.05 | auwoodland! mallee aucoast:.4 | m=3-7 size=.032
early nancy | Wurmbea dioica | clover | #dcd4dc | .05-.2 | 1 | G.2 S.08 F.08 | auwoodland mallee aucoast:.5 mulga:.2 aueast:.3 | m=1-4 size=.022
minnie daisy | Minuria leptophylla | disc | #b8a4d0 | .1-.3 | 1 | T.12 S.10 G.09 | chenopod! mallee:.6 mulga:.5 | m=1-6 size=.02 eye=#cfa82a
drumsticks | Pycnosorus globosus | clover | #dfb41f | .4-.9 | 1 | G.05 T.05 | mitchell auwoodland:.7 chenopod | wet=2-300 m=2-6 size=.026
Tasmanian mountain rocket | Bellendena montana | shrub | #5c7048 | .2-.7 | 1 | S.12 R.05 G.015 | tasalp! | bloom=#dcdad2@5-7 aut=#b04a2c
Tasmanian eyebright | Euphrasia collina | spike | #c9b0d4 | .1-.35 | 1 | G.16 S.08 | tasalp! aualp! tasmania:.5 | m=4-7 size=.016
New Zealand eyebright | Euphrasia cuneata | clover | #dedede | .1-.4 | 1 | S.09 R.07 G.05 V.05 | nzalp! nztussock:.4 nznorth:.3 | m=6-9 size=.016
North Island edelweiss | Leucogenes leontopodium | everlasting | #dcdcc8 | .05-.15 | 1 | R.10 V.05 G.05 | nzalp | m=5-7 size=.03
mountain foxglove | Ourisia macrophylla | foxglove | #dedede | .2-.5 | 1 | G.08 F.05 S.04 | nzalp:.8 nznorth:.4 nzsouth:.4 | wet=.3-40 m=4-7 size=.022
Chilean evening primrose | Oenothera stricta | poppy | #dfcd42 | .2-.7 | 1 | V.06 T.06 G.05 S.05 | hawaiialp! hawaiidry:.3 | m=1-12 size=.05 nat e=900-3000
hinahina | Geranium cuneatum | dwarf | #939e8c | .3-.9 | 1 | S.14 R.05 T.04 V.04 G.02 | hawaiialp! | bloom=#dcd4dc@4-9 e=1500-3200
kukaenene | Coprosma ernodeoides | dwarf | #4a6038 | .05-.2 | 1.6 | V.10 S.2 R.08 T.08 | hawaiialp! | e=1200-2700
Graham's rattlebox | Crotalaria grahamiana | spike | #dcb21c | .5-1.4 | 1 | S.08 G.03 T.05 | rapanui! | m=1-12 size=.022 nat
seashore vervain | Verbena litoralis | umbel | #8f7cc4 | .3-.9 | 1 | G.08 T.05 | rapanui! hawaiiwet:.3 pacific:.2 | m=1-12 size=.02 nat
montbretia | Crocosmia x crocosmiiflora | lily | #d96a1c | .4-.8 | 1 | G.05 S.05 | laurel:.5 celtic:.2 | m=6-9 size=.04 nat
Kerguelen buttercup | Ranunculus biternatus | clover | #dcc63a | .03-.08 | 1 | G.12 V.04 | subantarctic! | m=4-7 size=.012
sea cabbage | Senecio candidans | disc | #dfb62c/#a4aea0 | .3-.8 | 1 | A.05 G.02 R.02 | patagonia:.4 valdivia:.2 | sea lat=-56..-45 m=5-8 size=.03
"""

# never sown of itself: weeds and garden plants that a photo shows and somebody sets by hand (touches.py). No flora, no density
BY_HAND = """
musk thistle | Carduus nutans | thistle | #5a2064/#66735a | .6-1.5 | 1 | | | m=6-9 size=.028
driftwood | driftwood | driftwood | #8c857a | .7-3.4 | 1 | | |
log jam | heap of driftwood | jam | #8c857a | .5-2.5 | 1 | | |
"""
