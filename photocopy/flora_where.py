"""The floras of the world: which ecoregions share one, how thickly its brush stands, what its grass is and which trees.

A flora here is a set of plants that grow together, wide enough to be learned and narrow enough to be true. `flora.py`
reads these tables, `flora_plants.py` says which plants belong to each. Numbers for cover and height follow what field
guides and vegetation surveys give for the type; they are typical, not measured here.
"""

# An ecoregion is named in full, or by a pattern with *, or by realm and biome (`Nearctic/6`); a full name anywhere beats
# patterns, and patterns beat a biome. `=.5` says the flora is only half at home there, beside another one.
#
# name | the climate's word | flora above the trees | treeline as latitude:metres | cover of brush on scrub, open ground and forest floor, percent
#      | its grass | how tall trees grow, 1 as in the field guide | the low tree of open country | town trees | ecoregions
FLORAS = """
sagebrush   | steppe | rockalp   | 36:3450 40:3400 44:3050 49:2200 | 30 16 14 | fescue    | .95 | dry | na | Snake-Columbia shrub steppe; Wyoming Basin shrub steppe; Great Basin shrub steppe; South Central Rockies forests =1..0@2350..2750; Colorado Rockies forests =.6..0@2600..3000; Wasatch and Uinta montane forests =.9..0@2150..2600; Great Basin montane forests =1..0@2500..3000; Blue Mountains forests =.8..0@1200..1800; Okanogan dry forests =.8..0@700..1300; Eastern Cascades forests =.9..0@1000..1700
palouse     | steppe | rockalp   | 44:3000 49:2200 | 25 10 25 | bluebunch | .95 | dry | na | Palouse prairie; Montana Valley and Foothill grasslands
rockies     | steppe | rockalp   | 36:3500 40:3450 44:3050 49:2200 | 45 10 26 | fescue    | .95 | dry | na | South Central Rockies forests; Colorado Rockies forests; Wasatch and Uinta montane forests; Great Basin montane forests; Blue Mountains forests; Okanogan dry forests; Eastern Cascades forests
nrockies    | temperate | rockalp | 47:2350 49:2150 52:2150 55:1700 | 65 12 40 | pinegrass | .95 | shrub | na | Northern Rockies conifer forests; Alberta-British Columbia foothills forests; Central British Columbia Mountain forests; Fraser Plateau and Basin conifer forests
rockalp     | alpine | rockalp   | 0:0 | 45 12 40 | alpinesedge | .4 | shrub | na |
arizona     | steppe | rockalp   | 33:3600 36:3500 | 42 7 14 | grama     | .85 | juniper | sw | Arizona Mountains forests
coplateau   | desert | rockalp   | 36:3600 40:3500 | 20 14 22 | galleta   | .8 | juniper | sw | Colorado Plateau shrublands
mojave      | desert | coplateau | 34:3000 38:3100 | 17 11 20 | desertbunch | .7 | dry | sw | Mojave desert
sonoran     | desert | arizona   | 30:3000 | 24 15 25 | desertbunch | .7 | dry | sw | Sonoran desert; Gulf of California xeric scrub; Baja California desert; San Lucan xeric scrub; Sonoran-Sinaloan subtropical dry forest
chihuahua   | desert | madrean   | 30:3400 | 25 15 25 | grama     | .7 | dry | sw | Chihuahuan desert; Tamaulipan*; Edwards Plateau savanna =.4
mexico      | desert | madrean   | 20:3900 | 38 18 30 | grama     | .7 | dry | neo | Central Mexican matorral; Meseta Central matorral; Tehuac* Valley matorral; Motagua Valley thornscrub; Bajío dry forests
madrean     | temperate | zacaton | 16:3900 20:4000 28:3500 | 45 12 22 | muhly     | .9 | shrub | neo | Sierra Madre Occidental pine-oak forests; Sierra Madre Oriental pine-oak forests; Trans-Mexican Volcanic Belt pine-oak forests; Sierra Madre d* pine-oak forests; Sierra de la Laguna pine-oak forests; Central American pine-oak forests
zacaton     | alpine | zacaton   | 0:0 | 30 25 20 | muhly     | .5 | shrub | neo |
chaparral   | mediterranean | sierra | 33:3000 38:2800 | 80 9 24 | wildoats  | .72 | dry | cal | California*chaparral*; Santa Lucia Montane Chaparral & Woodlands; California Central Valley grasslands =.6
calgrass    | mediterranean | sierra | 37:3000 | 40 3 15 | wildoats  | .72 | dry | cal | California Central Valley grasslands
sierra      | temperate | sierralp | 36:3300 38:3050 41:2500 | 75 14 16 | mountainbrome | 1.1 | dry | cal | Sierra Nevada forests; Klamath-Siskiyou forests
sierralp    | alpine | sierralp  | 0:0 | 30 10 30 | alpinesedge | .4 | shrub | na |
redwood     | temperate | pnw    | 40:2300 | 80 18 48 | wildoats  | 1.4 | shrub | cal | Northern California coastal forests
pnw         | temperate | cascade | 42:2300 45:1950 48:1700 52:1300 57:850 61:500 | 70 12 55 | pinegrass | 1.4 | shrub | nap | Central Pacific Northwest coastal forests; Puget lowland forests; Willamette Valley oak savanna; North Cascades conifer forests; Central-Southern Cascades Forests; British Columbia coastal conifer forests; Queen Charlotte Islands conifer forests; Northern Pacific Alaskan coastal forests; Klamath-Siskiyou forests =.5
cascade     | alpine | cascade   | 0:0 | 55 22 45 | showysedge | .4 | shrub | nap |
shortgrass  | steppe | rockalp   | 40:3400 48:2300 | 22 5 18 | bluegrama | .7 | dry | na | Western shortgrass prairie; Northern Shortgrass prairie; Central-Southern US mixed grasslands; Nebraska Sand Hills mixed grasslands; Tamaulipan* =.3
tallgrass   | temperate | tundra | 40:4000 | 50 4 28 | bluestem  | .9 | shrub | nae | Central Tallgrass prairie; Flint Hills tallgrass prairie; Northern Tallgrass prairie; Central US forest-grasslands transition; Upper Midwest US forest-savanna transition; Canadian Aspen forests and parklands; Cross-Timbers savanna-woodland =.7; Western Gulf coastal grasslands =.7
texas       | temperate | madrean | 30:4000 | 50 8 28 | littlebluestem | .7 | juniper | tx | Edwards Plateau savanna; Cross-Timbers savanna-woodland; Texas blackland prairies; East Central Texas forests; Western Gulf coastal grasslands
eastern     | temperate | tundra | 35:2400 40:1700 | 65 2.5 22 | meadow    | 1.05 | shrub | nae | Appalachian Piedmont forests; Eastern Great Lakes lowland forests; Interior Plateau US Hardwood Forests; Mississippi lowland forests; Northeast US Coastal forests; Ozark*; Southern Great Lakes forests; Bermuda subtropical conifer forests =.4
barrens     | temperate | tundra | 40:1700 | 75 12 50 | littlebluestem | .7 | shrub | nae | Atlantic coastal pine barrens; Northeast US Coastal forests =.5
appalachia  | temperate | tundra | 35:2400 40:1700 | 75 6 32 | mountainoat | 1.05 | shrub | nae | Appalachian mixed mesophytic forests; Appalachian-Blue Ridge forests; Allegheny Highlands forests
northwoods  | temperate | tundra | 42:1500 45:1350 48:1000 | 70 6 35 | meadow    | .95 | shrub | nae | New England-Acadian forests; Eastern Canadian Forest-Boreal transition; Western Great Lakes forests; Gulf of St. Lawrence lowland forests
southeast   | temperate | tundra | 32:3000 | 60 7 38 | wiregrass | .95 | shrub | se | Southeast US*; Piney Woods; Mid-Atlantic US coastal savannas
florida     | tropic | tundra  | 26:4000 | 65 8 42 | sawgrass  | .8 | shrub | se | Everglades flooded grasslands; Bahamian pineyards; Bahamian-Antillean mangroves =.4
borealna    | boreal | tundra    | 48:1100 52:1100 58:1050 62:1000 65:850 68:600 | 85 18 60 | taigagrass | .75 | willow | bor | Nearctic/6
tundra      | alpine | tundra    | 0:0 | 62 28 40 | tundrasedge | .35 | willow | bor | Nearctic/11; Palearctic/11; Kamchatka* =.5; Torngat Mountain tundra
polar       | alpine | polar     | 0:0 | 4 3 0 | polardesert | .2 | willow | bor | Russian Arctic desert; Novosibirsk Islands Arctic desert; Wrangel Island Arctic desert; Canadian High Arctic tundra =.8; Kalaallit Nunaat High Arctic tundra =.8
aleutian    | boreal | tundra    | 53:200 | 60 25 40 | tuftedhair | .4 | willow | bor | Aleutian Islands tundra; Beringia lowland tundra =.4; Kamchatka-Kurile meadows and sparse forests =.5

antilles    | tropic | neocloud  | 18:4000 | 60 10 30 | guineagrass | .55 | shrub | trop | Caribbean shrublands; Cuban cactus scrub; *Antillean dry forests; Cuban dry forests; Hispaniolan dry forests; Jamaican dry forests; Puerto Rican dry forests; Trinidad and Tobago dry forest; Neotropic/13; La Costa xeric shrublands; Bahamian-Antillean mangroves =.6; Cuban pine forests; Hispaniolan pine forests; Cuban wetlands; Enriquillo wetlands; Puerto Rican moist forests; Hispaniolan moist forests; Jamaican moist forests; Cuban moist forests
neodry      | tropic | neocloud  | 10:3300 20:3900 | 60 10 28 | guineagrass | .7 | shrub | trop | Neotropic/2; Clipperton Island shrub and grasslands
neowet      | tropic | neocloud  | 0:3400 10:3300 | 72 8 38 | carpetgrass | 1 | shrub | trop | Neotropic/1; Belizian pine savannas; Miskito pine forests; Orinoco wetlands; Neotropic/14; Neotropic/9
neocloud    | tropic | paramo    | -20:3300 -5:3500 5:3400 10:3200 20:3900 | 75 10 52 | carpetgrass | .8 | shrub | neo | Neotropic:*montane forests; *Yungas; Pantepui forests & shrublands
atlantica   | tropic | campos    | -23:2100 | 72 7 45 | carpetgrass | .95 | shrub | trop | Serra do Mar coastal forests; Alto Paran* Atlantic forests; Bahia*; Pernambuco*; Atlantic Coast restingas; Northeast Brazil restingas; Araucaria moist forests; Caatinga Enclaves moist forests =.6; Brazilian Atlantic dry forests =.6; Southern Atlantic Brazilian mangroves; Trindade-Martin Vaz Islands tropical forests; Fernando de Noronha*
araucaria   | temperate | campos | -26:2500 | 60 8 45 | pampas    | .95 | shrub | neo | Araucaria moist forests
restinga    | tropic | campos    | -23:3000 | 60 12 40 | carpetgrass | .6 | shrub | trop | Atlantic Coast restingas; Northeast Brazil restingas; Southern Atlantic Brazilian mangroves =.5
campos      | tropic | campos    | 0:0 | 45 18 30 | cerrado   | .4 | shrub | trop | Campos Rupestres montane savanna
cerrado     | tropic | campos    | -15:3000 | 42 12 25 | cerrado   | .45 | dry | trop | Cerrado; Campos Rupestres montane savanna =.7; Beni savanna; Guianan savanna; Llanos; Pantanal =.6; Apure-Villavicencio dry forests =.6
caatinga    | tropic | campos    | -10:3000 | 58 14 35 | dryannual | .4 | dry | trop | Caatinga; Caatinga Enclaves moist forests =.4
chaco       | tropic | puna      | -24:3500 | 55 10 35 | guineagrass | .6 | dry | trop | *Chaco; Chiquitano dry forests; Bolivian montane dry forests =.6; Pantanal; Paran* flooded savanna; Southern Cone Mesopotamian savanna; Espinal =.6
pampas      | temperate | pampas | 0:4000 | 30 7 25 | pampas    | .7 | shrub | sa | Humid Pampas; Uruguayan savanna; Espinal; Southern Cone Mesopotamian savanna =.6; Paran* flooded savanna =.5
patagonia   | steppe | andes     | -38:1750 -45:1350 -50:1050 | 34 24 20 | coiron    | .5 | dry | sa | Patagonian steppe; Magellanic subpolar forests =.6; Valdivian temperate forests =.2
monte       | desert | andes     | -34:3000 | 32 12 18 | coiron    | .5 | dry | sa | Low Monte; High Monte; Southern Andean steppe =.4
valdivia    | temperate | andes  | -36:2000 -41:1650 -45:1350 -50:1050 -55:600 | 80 14 55 | hairgrass | .9 | shrub | sa | Valdivian temperate forests; Magellanic subpolar forests; Juan Fern* Islands temperate forests; San F* Islands temperate forests
andes       | alpine | andes     | 0:0 | 35 15 30 | coiron    | .4 | shrub | sa | Southern Andean steppe
matorral    | mediterranean | andes | -33:2200 | 60 11 30 | wildoats  | .6 | dry | sa | Chilean Matorral
atacama     | desert | puna      | -20:3000 | 6 2 5 | dryannual | .4 | dry | sa | Atacama desert; Sechura desert
quechua     | steppe | puna      | -15:3750 0:3550 5:3400 | 30 9 22 | ichu      | .8 | dry | andean | 
puna        | alpine | puna      | -15:3600 -30:3000 | 28 10 25 | ichu      | .35 | shrub | andean | Central Andean*puna; Southern Andean steppe =.6
paramo      | alpine | paramo    | 0:0 | 50 25 45 | paramo    | .35 | shrub | sa | Neotropic:*ramo
galapagos   | desert | neocloud  | 0:3000 | 28 8 25 | dryannual | .4 | dry | trop | Gal*pagos Islands xeric scrub

heath       | heath | scotalp    | 51:700 54:620 57:600 60:400 | 78 34 45 | molinia   | .75 | shrub | eu | Caledon conifer forests; North Atlantic moist mixed forests; Faroe Islands boreal grasslands; Celtic broadleaf forests =.35..1.2@80..400
celtic      | temperate | scotalp | 51:700 55:600 | 80 5 45 | bentgrass | .9 | shrub | eu | Celtic broadleaf forests =1..0.4@150..500; Caledon conifer forests =.7..0.2@100..400; North Atlantic moist mixed forests =.7..0.2@50..350
scotalp     | alpine | scotalp   | 0:0 | 50 20 30 | matgrass  | .3 | shrub | eu |
england     | temperate | scotalp | 51:900 | 75 6 40 | lowmeadow | 1 | shrub | eu | English Lowlands beech forests
atlheath    | temperate | cantabria | 43:1700 47:1500 | 78 6 38 | lowmeadow | .9 | shrub | eu | European Atlantic mixed forests =.4; Cantabrian mixed forests; Northwest Iberian montane forests; Azores temperate mixed forests =.4
europe      | temperate | alpalp  | 45:1800 48:1400 51:1100 | 75 2.5 26 | meadow    | 1 | shrub | eu | Western European broadleaf forests; Central European mixed forests; Baltic mixed forests; Po Basin mixed forests; Pannonian mixed forests; Sarmatic mixed forests; European Atlantic mixed forests; Balkan mixed forests =.5
balkans     | temperate | alpalp  | 40:2100 43:1850 | 65 6 22 | drymeadow | .85 | shrub | eu | Balkan mixed forests; Rodope montane mixed forests; Dinaric Mountains mixed forests; Appenine deciduous montane forests; Crimean Submediterranean forest complex; Pindus Mountains mixed forests; Illyrian deciduous forests =.6; Pannonian mixed forests =.4; South Apennine mixed montane forests; Northern Anatolian conifer and deciduous forests; Anatolian conifer and deciduous mixed forests =.6; Corsican montane broadleaf and mixed forests =.4
alps        | temperate | alpalp  | 42:2300 45:2200 46.3:2250 47.4:1900 49:1650 | 70 5 32 | haymeadow | 1 | shrub | alp | Alps conifer and mixed forests; Carpathian montane forests; Pyrenees conifer and mixed forests; Dinaric Mountains mixed forests =.5; Mediterranean conifer and mixed forests =.4; Appenine deciduous montane forests =.4
alpalp      | alpine | alpalp    | 0:0 | 58 14 40 | curvedsedge | .4 | shrub | alp |
cantabria   | temperate | alpalp  | 43:1800 | 72 14 35 | drymeadow | .8 | shrub | eu | Cantabrian mixed forests =.7; Northwest Iberian montane forests =.7; Iberian conifer forests =.6
taiga       | boreal | tundra    | 60:950 63:700 66:550 69:350 | 88 14 68 | hairgrass | .8 | shrub | bor | Scandinavian and Russian taiga; Scandinavian coastal conifer forests; Western Siberian hemiboreal forests =.6; Sarmatic mixed forests =.4; Baltic mixed forests =.2; Urals montane forest and taiga; Kola Peninsula tundra =.4
fell        | boreal | tundra    | 60:1100 62:1050 65:800 68.3:680 70:400 | 85 30 60 | hairgrass | .5 | willow | bor | Scandinavian Montane Birch forest and grasslands
iceland     | boreal | tundra    | 64:350 66:250 | 68 26 50 | mossfescue | .3 | willow | bor | Iceland boreal birch forests and alpine tundra; Kalaallit Nunaat Arctic steppe =.4
siberia     | boreal | tundra    | 50:1900 55:1500 62:900 68:400 | 85 14 58 | siberiangrass | .75 | shrub | bor | Palearctic/6; Da Hinggan-Dzhagdy Mountains conifer forests; Trans-Baikal Bald Mountain tundra =.5; Altai montane forest and forest steppe =.6; Sayan montane conifer forests

medwest     | mediterranean | medmont | 36:2300 40:2100 43:1900 | 68 9 34 | brachypodium | .66 | dry | med | Northeast Spain and Southern France Mediterranean forests; Italian sclerophyllous and semi-deciduous forests; Tyrrhenian-Adriatic sclerophyllous and mixed forests; Corsican montane broadleaf and mixed forests; Mediterranean woodlands and forests; Illyrian deciduous forests; South Apennine mixed montane forests =.4; Iberian sclerophyllous and semi-deciduous forests =.6
iberia      | mediterranean | medmont | 37:2400 41:2100 | 66 9 32 | wildoats  | .62 | dry | med | Iberian sclerophyllous and semi-deciduous forests; Southwest Iberian Mediterranean sclerophyllous and mixed forests; Iberian conifer forests; Northwest Iberian montane forests =.4
espart      | mediterranean | medmont | 37:2400 | 40 12 26 | esparto   | .5 | dry | med | Southeast Iberian shrubs and woodlands; Mediterranean dry woodlands and steppe; Mediterranean Acacia-Argania dry woodlands and succulent thickets =.4
aegean      | mediterranean | medmont | 35:2000 40:2000 | 62 13 32 | medannual | .6 | dry | med | Aegean and Western Turkey sclerophyllous and mixed forests; Crete Mediterranean forests; Cyprus Mediterranean forests; Southern Anatolian montane conifer and deciduous forests =.6; Pindus Mountains mixed forests =.4
levant      | mediterranean | medmont | 33:2200 | 55 10 30 | medannual | .55 | dry | med | Eastern Mediterranean conifer-broadleaf forests; Syrian xeric grasslands and shrublands =.5; Southern Anatolian montane conifer and deciduous forests =.5; Mediterranean woodlands and forests =.3
argania     | mediterranean | medmont | 30:3000 | 32 9 20 | dryannual | .5 | dry | med | Mediterranean Acacia-Argania dry woodlands and succulent thickets
medmont     | steppe | medmont   | 0:0 | 38 14 24 | esparto   | .6 | juniper | med | Mediterranean High Atlas juniper steppe; Mediterranean conifer and mixed forests; Iberian conifer forests =.6; Southern Anatolian montane conifer and deciduous forests =.6; Pindus Mountains mixed forests =.4
canary      | mediterranean | teide | 28:2050 33:1500 | 45 14 40 | medannual | .6 | dry | med | Canary Islands dry woodlands and forests; Madeira evergreen forests =.6; Cape Verde Islands dry forests =.5
teide       | desert | teide     | 0:0 | 18 10 15 | dryannual | .5 | dry | med |
laurel      | temperate | teide   | 28:1400 33:1500 38:1200 | 80 12 55 | azorebent | .8 | shrub | med | Madeira evergreen forests; Azores temperate mixed forests

caucasus    | temperate | caucalp | 41:2400 44:2300 | 65 5 28 | drymeadow | .95 | shrub | eu | Caucasus mixed forests; Euxine-Colchic broadleaf forests; Caspian Hyrcanian mixed forests; Northern Anatolian conifer and deciduous forests =.6; Eastern Anatolian deciduous forests =.5
transcauc   | steppe | caucalp    | 41:2400 | 52 8 26 | beardgrass | .7 | dry | med | Azerbaijan shrub desert and steppe; Caucasus mixed forests =.4; Crimean Submediterranean forest complex =.6
caucalp     | alpine | caucalp   | 0:0 | 50 9 40 | alpinemeadow | .4 | shrub | eu |
anatolia    | steppe | caucalp   | 38:2300 | 28 13 20 | feathergrass | .6 | dry | med | Central Anatolian*; Eastern Anatolian*; Zagros Mountains forest steppe; Elburz Range forest steppe; Kopet Dag*; Kuh Rud and Eastern Iran montane woodlands; Anatolian conifer and deciduous mixed forests; Paropamisus xeric woodlands; Central Afghan Mountains xeric woodlands; Afghan Mountains semi-desert; Ghorat-Hazarajat alpine meadow; Gissaro-Alai open woodlands; Syrian xeric grasslands and shrublands; Badghyz and Karabil semi-desert =.6; Baluchistan xeric woodlands =.6; Sulaiman Range alpine meadows
pontic      | steppe | tianalp   | 45:2300 50:2000 | 45 7 24 | feathergrass | .8 | shrub | eu | Pontic steppe; East European forest steppe; Kazakh forest steppe; Kazakh steppe; Kazakh upland steppe; Altai steppe and semi-desert; South Siberian forest steppe; Emin Valley steppe; Western Siberian hemiboreal forests =.5; Pannonian mixed forests =.3; Kazakh semi-desert =.5
turan       | desert | tianalp   | 40:3000 | 20 11 16 | dryannual | .5 | dry | ca | Caspian lowland desert; Central Asian*; Kazakh semi-desert; Badghyz and Karabil semi-desert; Junggar Basin semi-desert; Tarim Basin deciduous forests and steppe; Taklimakan desert; Registan-North Pakistan sandy desert; Central Persian desert basins; Azerbaijan shrub desert and steppe =.2; Kopet Dag semi-desert =.5
tianshan    | steppe | tianalp   | 38:3300 42:2900 45:2500 | 45 9 30 | feathergrass | .8 | shrub | ca | Tian Shan*; Alai-Western Tian Shan steppe; Gissaro-Alai open woodlands =.6
tianalp     | alpine | tianalp   | 0:0 | 38 9 30 | altaiturf  | .4 | shrub | ca | Pamir alpine desert and tundra; Hindu Kush alpine meadow; Tian Shan montane steppe and meadows =.3
mongolia    | steppe | altaialp  | 44:2500 50:2200 | 28 10 28 | mongolgrass | .75 | willow | ca | Mongolian-Manchurian grassland; Daurian forest steppe; Selenge-Orkhon forest steppe; Khangai*; Sayan Intermontane steppe; Ordos Plateau steppe; Altai montane forest and forest steppe; Altai steppe and semi-desert =.5; Great Lakes Basin desert steppe =.6; Helanshan montane conifer forests; Amur meadow steppe =.6; Nenjiang River grassland; Central China Loess Plateau mixed forests =.4
gobi        | desert | altaialp  | 43:3000 | 13 7 14 | gobigrass | .5 | dry | ca | *Gobi*; Gobi Lakes Valley desert steppe; Great Lakes Basin desert steppe; Alashan Plateau semi-desert; Qaidam Basin semi-desert; Taklimakan desert =.5; Junggar Basin semi-desert =.5; Tarim Basin deciduous forests and steppe =.5
altaialp    | alpine | altaialp  | 0:0 | 55 18 45 | altaiturf  | .4 | willow | ca | Altai alpine meadow and tundra; Sayan alpine meadows and tundra; Khangai Mountains alpine meadow; Trans-Baikal Bald Mountain tundra =.6
tibet       | alpine | tibet     | 0:0 | 24 8 25 | purplefeather | .4 | juniper | ca | Central Tibetan Plateau alpine steppe; Karakoram-West Tibetan Plateau alpine steppe; North Tibetan Plateau-Kunlun Mountains alpine desert; Yarlung Zanbo arid steppe; Qilian*; Southeast Tibet shrublands and meadows =.5
tibetmeadow | alpine | tibetmeadow | 30:4300 | 48 10 40 | kobresia  | .5 | shrub | ca | Tibetan Plateau alpine shrublands and meadows; Southeast Tibet shrublands and meadows; Qilian Mountains*; Qionglai-Minshan conifer forests =.6
hengduan    | temperate | himalp  | 26:4000 30:4200 34:3700 | 72 14 50 | himgrass | 1 | shrub | ch | Hengduan Mountains subalpine conifer forests; Nujiang Langcang Gorge alpine conifer and mixed forests; Qionglai-Minshan conifer forests; Northeast Himalayan subalpine conifer forests; Eastern Himalayan subalpine conifer forests; Eastern Himalayan broadleaf forests; Northern Triangle temperate forests; Yunnan Plateau subtropical evergreen forests =.5
himwest     | temperate | himalp  | 28:3900 34:3500 | 65 10 32 | himgrass | 1 | shrub | ind | Western Himalayan*forests; Himalayan subtropical pine forests; East Afghan montane conifer forests; Eastern Himalayan broadleaf forests =.3
himalp      | alpine | himalp    | 28:4000 | 55 20 50 | kobresia  | .4 | shrub | ind | *Himalayan alpine shrub and meadow*

japan       | temperate | japalp  | 34:2700 36:2500 38:2000 43.5:1500 | 80 9 50 | miscanthus | 1 | shrub | jp | Taiheiyo*; Nihonkai*; Hokkaido*; Honshu alpine conifer forests; Southern Korea evergreen forests =.4; Kamchatka-Kurile meadows and sparse forests =.3; Sakhalin Island taiga =.4
japalp      | alpine | japalp    | 0:0 | 75 20 50 | showysedge | .4 | shrub | jp |
korea       | temperate | japalp  | 38:1900 42:1900 | 72 5 32 | miscanthus | .9 | shrub | jp | Central Korean deciduous forests; Southern Korea evergreen forests; Manchurian mixed forests; Changbai Mountains mixed forests; Ussuri broadleaf and mixed forests; Suiphun-Khanka meadows and forest meadows; Amur meadow steppe; Northeast China Plain deciduous forests
chinanorth  | temperate | altaialp | 36:3000 40:2700 | 62 6 24 | beardgrass | .8 | shrub | ch | Huang He Plain mixed forests; Central China Loess Plateau mixed forests; Qin Ling Mountains deciduous forests; Bohai Sea saline meadow; Yellow Sea saline meadow; Northeast China Plain deciduous forests =.6; Helanshan montane conifer forests =.4
chinasouth  | temperate | hengduan | 28:3300 | 75 8 45 | miscanthus | .9 | shrub | ch | Changjiang Plain evergreen forests; Daba Mountains evergreen forests; Sichuan Basin evergreen broadleaf forests; Guizhou Plateau broadleaf and mixed forests; Yunnan Plateau subtropical evergreen forests; Jian Nan subtropical evergreen forests; South China-Vietnam subtropical evergreen forests; Taiwan subtropical evergreen forests; Nansei Islands subtropical evergreen forests; Northern Triangle subtropical forests; Northern Indochina subtropical forests =.6; Ogasawara subtropical moist forests; Meghalaya subtropical forests =.6; Qin Ling Mountains deciduous forests =.4

sahara      | desert | sahara    | 0:9000 | 3 1.5 6 | panicgrass | .5 | dry | me | *Sahar*; Red Sea coastal desert; Tibesti-Jebel Uweinat montane xeric woodlands; Saharan halophytics
northsahara | desert | medmont   | 32:3500 | 13 7 12 | panicgrass | .5 | dry | me | North Saharan Xeric Steppe and Woodland; Mediterranean dry woodlands and steppe =.3
arabia      | desert | arabia    | 0:9000 | 9 5 10 | panicgrass | .5 | dry | me | *Arabian*; Mesopotamian shrub desert; South Iran Nubo-Sindian desert and semi-desert; Al-Hajar*; Hobyo grasslands and shrublands; Baluchistan xeric woodlands; Tigris-Euphrates alluvial salt marsh; Djibouti xeric shrublands; Eritrean coastal desert
nile        | desert | sahara    | 0:9000 | 45 10 30 | reedgrass | .7 | dry | me | Nile Delta flooded savanna
escarpment  | tropic | arabia    | 15:3500 | 42 14 30 | redoat    | .5 | dry | me | Southwest Arabian Escarpment shrublands and woodlands; Southwest Arabian highland xeric scrub; Southwest Arabian montane woodlands and grasslands; South Arabian fog woodlands, shrublands, and dune; Somali montane xeric woodlands; Djibouti xeric shrublands =.5
socotra     | desert | socotra   | 0:9000 | 34 12 25 | dryannual | .5 | dry | me | Socotra Island xeric shrublands
sahel       | tropic | sahel     | 0:9000 | 24 6 20 | dryannual | .5 | dry | af | Sahelian Acacia savanna; Lake Chad flooded savanna; Inner Niger Delta flooded savanna; South Sahara desert =.3; Horn of Africa xeric bushlands =.5
horn        | tropic | afalp     | 0:3300 | 38 9 28 | redoat    | .5 | dry | af | Horn of Africa xeric bushlands; Northern Acacia-Commiphora bushlands and thickets; Somali Acacia-Commiphora bushlands and thickets; Masai xeric grasslands and shrublands; Southern Acacia-Commiphora bushlands and thickets =.4; Hobyo grasslands and shrublands
eastafrica  | tropic | afmont    | 0:2300 | 34 4 28 | redoat    | .6 | dry | af | Southern Acacia-Commiphora bushlands and thickets; Serengeti volcanic grasslands; Victoria Basin forest-savanna; Itigi-Sumbu thicket; East African halophytics; Zambezian flooded grasslands =.3; Masai xeric grasslands and shrublands =.5; Northern Acacia-Commiphora bushlands and thickets =.6
sudan       | tropic | afmont    | 0:2300 | 45 7 28 | thatchgrass | .65 | dry | af | *Sudanian savanna; *forest-savanna; Northern Congolian Forest-Savanna; Mandara Plateau woodlands; Jos Plateau forest-grassland; Sudd flooded grasslands; Inner Niger Delta flooded savanna =.5
miombo      | tropic | afmont    | -12:2500 | 45 7 28 | thatchgrass | .75 | dry | af | *miombo woodlands; Angolan*; Zambezian evergreen dry forests; Zambezian Baikiaea woodlands; Zambezian*flooded*; Southern Congolian forest-savanna; Western Congolian forest-savanna
bushveld    | tropic | highveld  | -24:2300 | 38 8 26 | redoat    | .55 | dry | af | *mopane woodlands; Central bushveld; Limpopo lowveld; Zambezian-Limpopo mixed woodlands; Drakensberg Escarpment savanna and thicket; Makgadikgadi halophytics =.6
kalahari    | desert | highveld  | -24:9000 | 27 8 18 | kalaharigrass | .55 | dry | af | Kalahari*; Namibian savanna woodlands; Etosha Pan halophytics; Makgadikgadi halophytics
namib       | desert | namib     | 0:9000 | 4 1.5 6 | bushmangrass | .5 | dry | af | Namib Desert; Kaokoveld desert
karoo       | desert | highveld  | -31:9000 | 32 24 20 | bushmangrass | .4 | dry | af | Gariep Karoo; Nama Karoo shrublands; Albany thickets =.4
succkaroo   | mediterranean | fynbos | -32:9000 | 38 28 20 | bushmangrass | .4 | dry | af | Succulent Karoo xeric shrublands; Namaqualand-Richtersveld steppe
fynbos      | mediterranean | fynbos | -34:9000 | 82 30 40 | restio    | .45 | dry | cape | Fynbos shrubland; Renosterveld shrubland =.6
renoster    | mediterranean | fynbos | -34:9000 | 62 22 35 | restio    | .4 | dry | cape | Renosterveld shrubland
albany      | mediterranean | highveld | -33:9000 | 85 14 60 | redoat  | .45 | shrub | cape | Albany thickets; Kwazulu Natal-Cape coastal forests =.4
highveld    | temperate | highveld | -29:2900 | 40 10 28 | redoat    | .5 | shrub | cape | Highveld grasslands; Drakensberg grasslands
natal       | tropic | highveld  | -31:2500 | 70 9 45 | redoat    | .8 | shrub | cape | Kwazulu Natal-Cape coastal forests; Maputaland coastal forests and woodlands; Knysna-Amatole montane forests; Southern Africa mangroves; Drakensberg Escarpment savanna and thicket =.4
afmont      | tropic | afalp     | 0:3200 10:3300 | 65 12 48 | kikuyu    | .9 | shrub | af | East African montane forests; Albertine Rift montane forests; Ethiopian montane forests; Ethiopian montane grasslands and woodlands; Eastern Arc forests; Cameroon Highlands forests; Mount Cameroon and Bioko montane forests; Guinean montane forests; Southern Rift Montane forest-grassland; Nyanga-Chimanimani Montane forest-grassland; Mulanje Montane forest-grassland; Angolan montane forest-grassland; Jos Plateau forest-grassland =.5
afalp       | alpine | afalp     | 0:3900 | 48 26 45 | afalptussock | .4 | shrub | af | *montane moorlands
guinea      | tropic | afmont    | 0:2300 | 72 9 42 | guineagrass | 1 | shrub | trop | Afrotropic/1; Afrotropic/14
madagwet    | tropic | madagalt  | -18:2300 | 70 9 42 | guineagrass | .8 | shrub | trop | Madagascar humid forests; Madagascar subhumid forests; Madagascar mangroves; Comoros forests; Mascarene forests; Granitic Seychelles forests
madagalt    | tropic | madagalt  | 0:0 | 65 15 40 | redoat    | .4 | shrub | trop | Madagascar ericoid thickets
madagdry    | tropic | madagalt  | -20:9000 | 55 9 32 | dryannual | .5 | dry | trop | Madagascar spiny thickets; Madagascar succulent woodlands; Madagascar dry deciduous forests; Aldabra Island xeric scrub; Ile Europa*

indiadry    | tropic | indiawet  | 20:4000 | 48 9 30 | speargrass | .65 | shrub | ind | Indomalayan/2; Deccan thorn scrub forests; Terai-Duar savanna and grasslands; East Deccan moist deciduous forests; Upper Gangetic Plains moist deciduous forests; Lower Gangetic Plains moist deciduous forests; Orissa semi-evergreen forests; Godavari-Krishna mangroves =.6; Himalayan subtropical broadleaf forests =.6
thar        | desert | thar      | 0:9000 | 22 8 18 | dryannual | .45 | dry | ind | Thar desert; Indus Valley desert; Aravalli west thorn scrub forests; Rann of Kutch seasonal salt marsh; Khathiar-Gir dry deciduous forests =.4; Indus River Delta-Arabian Sea mangroves
indiawet    | tropic | shola     | 8:2000 11:2100 | 72 9 42 | carpetgrass | .95 | shrub | ind | *Western Ghats*; Malabar Coast moist forests; Sri Lanka lowland rain forests; Sri Lanka montane rain forests; Maldives*; Brahmaputra Valley semi-evergreen forests; Meghalaya subtropical forests; Mizoram-Manipur-Kachin rain forests; Sundarbans*
shola       | tropic | shola     | 0:0 | 60 14 42 | sholagrass | .6 | shrub | ind |
seasia      | tropic | malesmont | 5:3600 | 74 9 44 | cogon     | 1.1 | shrub | trop | Indomalayan/1; Indomalayan/14; Banda*; Lesser Sundas deciduous forests; Sumba deciduous forests; Timor and Wetar deciduous forests; Sulawesi lowland rain forests; Halmahera rain forests; Seram rain forests; Buru rain forests; Luzon tropical pine forests; Sumatran tropical pine forests
indochina   | tropic | malesmont | 15:3000 | 62 10 38 | cogon     | .85 | shrub | trop | Central Indochina dry forests; Southeast Indochina dry evergreen forests; Southern Vietnam lowland dry forests; Irrawaddy*; *moist deciduous forests =.5; Northern Thailand-Laos moist deciduous forests; Northern Khorat Plateau moist deciduous forests; Chao Phraya*; Tonle Sap*; Northern Indochina subtropical forests; Kayah-Karen montane rain forests; Luang Prabang montane rain forests; Northern Vietnam lowland rain forests; *Annamites*; Northeast India-Myanmar pine forests; Red River freshwater swamp forests; Hainan Island monsoon rain forests; Indochina mangroves
malesmont   | tropic | malesalp  | 5:3500 | 78 14 55 | cogon     | .7 | shrub | trop | *montane rain forests =.8; Kinabalu montane alpine meadows =.6
malesalp    | alpine | malesalp  | 0:0 | 55 22 45 | papuagrass | .4 | shrub | trop | Kinabalu montane alpine meadows; Papuan Central Range sub-alpine grasslands
papua       | tropic | malesmont | -5:3700 | 74 10 44 | cogon     | 1.05 | shrub | trop | Australasia/1; Australasia/14; New Caledonia rain forests

aucoast     | temperate | aualp   | -36:1800 -42:1150 | 82 30 48 | coastpoa  | .75 | dry | au | Southeast Australia temperate forests; Tasmanian temperate forests =.7; Naracoorte woodlands =.6
aueast      | temperate | aualp   | -30:9000 -36:1800 | 80 9 46 | kangaroograss | 1 | dry | au | Eastern Australian temperate forests; Southeast Australia temperate forests =.6; Lord Howe Island subtropical forests =.3; Norfolk Island subtropical forests =.3
aualp       | alpine | aualp     | 0:0 | 55 16 40 | snowgrass | .45 | shrub | au | Australian Alps montane grasslands
auwoodland  | temperate | aualp   | -34:9000 | 45 5 22 | kangaroograss | .8 | dry | au | Southeast Australia temperate savanna; Brigalow tropical savanna; Naracoorte woodlands
mallee      | mediterranean | auwoodland | -34:9000 | 58 14 34 | spearwallaby | .5 | dry | au | Murray-Darling woodlands and mallee; Eyre and York mallee; Flinders-Lofty montane woodlands; Coolgardie woodlands; Hampton mallee and woodlands; Esperance mallee =.6; Southwest Australia savanna =.5
kwongan     | mediterranean | kwongan | -33:9000 | 78 25 42 | spearwallaby | .75 | dry | au | Southwest Australia*; Southwest Australia savanna; Jarrah-Karri forest and shrublands; Esperance mallee
spinifex    | desert | spinifex  | -24:9000 | 42 34 28 | wanderrie | .5 | dry | au | Gibson desert; Great Sandy-Tanami desert; Great Victoria desert; Pilbara shrublands; Central Ranges xeric scrub; Simpson desert =.8; Carnarvon xeric shrublands =.6; Western Australian Mulga shrublands =.4; Kimberly tropical savanna =.5
mulga       | desert | spinifex  | -27:9000 | 24 12 20 | wanderrie | .5 | dry | au | Western Australian Mulga shrublands; Eastern Australia mulga shrublands; Central Ranges xeric scrub =.8; Simpson desert; Tirari-Sturt stony desert; Carnarvon xeric shrublands; Nullarbor Plains xeric shrublands =.5
chenopod    | desert | mallee    | -31:9000 | 32 24 20 | wanderrie | .4 | dry | au | Nullarbor Plains xeric shrublands; Tirari-Sturt stony desert; Hampton mallee and woodlands =.4
topend      | tropic | topend    | -14:9000 | 42 7 30 | sorghum   | .75 | shrub | autrop | Arnhem Land tropical savanna; Cape York Peninsula tropical savanna; Carpentaria tropical savanna; Einasleigh upland savanna; Kimberly tropical savanna; Victoria Plains tropical savanna; Trans Fly savanna and grasslands; Mitchell Grass Downs =.3
mitchell    | tropic | topend    | -21:9000 | 12 3 15 | mitchellgrass | .5 | dry | autrop | Mitchell Grass Downs
wettropics  | tropic | wettropics | -17:9000 | 74 9 46 | cogon     | .95 | shrub | autrop | Queensland tropical rain forests
tasmania    | temperate | tasalp  | -42:1150 | 82 24 50 | buttongrass | 1 | shrub | au | Tasmanian*
tasalp      | alpine | tasalp    | 0:0 | 72 28 50 | buttongrass | .4 | shrub | au |

nznorth     | temperate | nzalp   | -36:9000 -39:1450 | 82 10 52 | nzpasture | 1 | shrub | nz | Northland temperate kauri forests; New Zealand North Island temperate forests; Kermadec Islands subtropical moist forests; Chatham Island temperate forests; Nelson Coast temperate forests; Richmond temperate forests =.6
nzsouth     | temperate | nzalp   | -41:1400 -44:1200 -47:900 | 82 14 55 | nzpasture | .95 | shrub | nz | Westland temperate forests; Fiordland temperate forests; Rakiura Island temperate forests; New Zealand South Island temperate forests; Richmond temperate forests; Nelson Coast temperate forests =.6; Antipodes Subantarctic Islands tundra =.4
nztussock   | steppe | nzalp     | -44:1250 | 45 28 35 | hardtussock | .7 | shrub | nz | Canterbury-Otago tussock grasslands; New Zealand South Island montane grasslands; New Zealand South Island temperate forests =.4
nzalp       | alpine | nzalp     | 0:0 | 58 38 45 | snowtussock | .4 | shrub | nz | New Zealand South Island montane grasslands =.8

hawaiiwet   | tropic | hawaiialp | 20:2700 | 74 14 55 | carpetgrass | .8 | shrub | trop | Hawai'i tropical moist forests
hawaiidry   | tropic | hawaiialp | 20:2700 | 42 12 28 | pili      | .55 | dry | trop | Hawai'i tropical dry forests; Hawai'i tropical low shrublands; Northwest Hawai'i scrub
hawaiialp   | alpine | hawaiialp | 0:0 | 32 14 25 | pili      | .4 | shrub | trop | Hawai'i tropical high shrublands
pacific     | tropic | malesmont | 0:9000 | 70 10 42 | carpetgrass | .8 | shrub | trop | Oceania/1; Oceania/2; Oceania/7; Christmas and Cocos Islands tropical forests; Maldives*; Cocos Island moist forests; South China Sea Islands; Lord Howe Island subtropical forests; Norfolk Island subtropical forests; New Caledonia*
rapanui     | temperate | rapanui | 0:9000 | 25 3 20 | ricegrass | .6 | shrub | trop | Rapa Nui*

subantarctic | alpine | subantarctic | 0:0 | 30 26 0 | subtussock | .3 | willow | none | Southern Indian Ocean Islands tundra; Antipodes Subantarctic Islands tundra; Amsterdam-Saint Paul Islands temperate grasslands; Tristan Da Cunha-Gough Islands shrub and grasslands
antarctica  | alpine | antarctica | 0:0 | 0 0 0 | none | .2 | willow | none | Antarctica/11
stormisles  | tropic | stormisles | 0:9000 | 35 8 30 | bermudagrass | .5 | shrub | trop | Ascension scrub and grasslands; St. Helena scrub and woodlands
"""

# name | the grass that rules it | on open ground, then on scrub: height m, blades (1 is a full sward), blade mm, tussocks 0..1, bend,
#      | share in seed, share of dead straw | how much of its green is grey, and how much is new leaf | dead straw against the year's mean: winter, spring, summer, autumn
SWARDS = """
fescue        | Idaho fescue, Festuca idahoensis          | .32 .86 3.6 .55 .45 .14 .25 | .28 .68 3.0 .72 .42 .18 .42 | .75 0 | 1.6 .5 .9 1.5
bluebunch     | bluebunch wheatgrass, Pseudoroegneria spicata | .42 .80 3.2 .72 .38 .18 .30 | .38 .48 3.0 .85 .36 .20 .50 | .6 0 | 1.6 .4 1.1 1.5
pinegrass     | pinegrass, Calamagrostis rubescens        | .32 .90 4.0 .40 .60 .06 .20 | .28 .50 3.6 .55 .55 .06 .30 | .2 0 | 1.6 .6 .8 1.4
alpinesedge   | blackroot sedge, Carex elynoides          | .09 .80 2.4 .40 .50 .06 .20 | .11 .45 2.4 .60 .50 .06 .28 | .25 0 | 1.6 1 .7 1.4
grama         | blue grama, Bouteloua gracilis            | .24 .55 2.6 .65 .50 .16 .45 | .22 .24 2.6 .80 .45 .16 .55 | .5 0 | 1.4 1.2 .8 .9
galleta       | James' galleta, Hilaria jamesii           | .24 .20 2.6 .85 .42 .18 .60 | .22 .09 2.6 .92 .40 .16 .68 | .6 0 | 1.3 .8 1 1.1
desertbunch   | big galleta, Hilaria rigida               | .26 .12 2.8 .92 .40 .18 .72 | .22 .05 2.8 .92 .40 .15 .75 | .6 0 | 1 .8 1.1 1.1
muhly         | deergrass, Muhlenbergia macroura          | .55 .72 3.6 .85 .55 .15 .35 | .50 .45 3.6 .90 .55 .15 .40 | .3 0 | 1.5 1.5 .6 .7
wildoats      | wild oats, Avena fatua                    | .45 .86 3.6 .25 .45 .30 .50 | .36 .30 3.2 .50 .45 .25 .60 | .3 0 | .5 .35 1.7 1.7
mountainbrome | mountain brome, Bromus carinatus          | .40 .75 4.6 .50 .50 .14 .28 | .30 .28 3.6 .70 .48 .12 .40 | .3 0 | 1.5 .5 .8 1.6
showysedge    | showy sedge, Carex spectabilis            | .24 .95 3.8 .40 .60 .06 .12 | .22 .60 3.6 .55 .58 .05 .20 | .1 0 | 1.8 1 .5 1.4
bluegrama     | blue grama, Bouteloua gracilis            | .20 .85 2.6 .35 .50 .16 .35 | .20 .45 2.6 .60 .48 .16 .48 | .5 0 | 1.5 .9 .7 1.2
bluestem      | big bluestem, Andropogon gerardi          | .95 .95 5.0 .35 .45 .14 .20 | .70 .60 4.2 .55 .45 .12 .32 | .08 0 | 1.9 .7 .5 1.3
littlebluestem | little bluestem, Schizachyrium scoparium | .50 .75 3.6 .72 .40 .16 .35 | .45 .45 3.2 .80 .40 .16 .45 | .35 0 | 1.6 .8 .6 1.2
meadow        | false oat-grass and cocksfoot, Dactylis glomerata | .34 .95 5.4 .35 .50 .06 .18 | .27 .34 3.4 .75 .45 .12 .45 | 0 0 | 1.4 .7 .9 1.1
mountainoat   | mountain oatgrass, Danthonia compressa    | .30 .95 3.4 .45 .55 .08 .20 | .28 .45 3.2 .65 .50 .08 .35 | .1 0 | 1.7 .7 .6 1.2
wiregrass     | wiregrass, Aristida stricta               | .45 .75 1.8 .80 .65 .12 .35 | .42 .55 1.8 .85 .62 .12 .42 | .3 0 | 1.4 .8 .8 1.1
sawgrass      | sawgrass, Cladium jamaicense              | 1.1 .72 6.5 .50 .40 .10 .30 | .60 .50 3.6 .65 .50 .10 .35 | .25 .1 | 1.2 1.2 .8 .9
taigagrass    | bluejoint, Calamagrostis canadensis       | .40 .85 4.4 .40 .55 .08 .22 | .24 .50 3.2 .60 .52 .05 .30 | .05 0 | 1.8 1.1 .5 1.2
siberiangrass | purple reedgrass, Calamagrostis purpurea  | .40 .85 4.4 .40 .55 .08 .22 | .24 .50 3.2 .60 .52 .05 .30 | .05 0 | 1.8 1.1 .5 1.2
tundrasedge   | Bigelow's sedge, Carex bigelowii          | .13 .85 2.8 .50 .50 .06 .25 | .14 .50 2.8 .65 .50 .05 .32 | .15 0 | 1.5 1.3 .6 1.2
polardesert   | polar foxtail, Alopecurus borealis        | .06 .10 2.4 .85 .45 .10 .40 | .06 .08 2.4 .90 .45 .08 .45 | .2 0 | 1.4 1.3 .6 1.2
tuftedhair    | beach wildrye, Leymus mollis              | .55 .90 6.0 .50 .55 .10 .18 | .32 .60 4.2 .60 .52 .06 .26 | .15 0 | 1.8 1.2 .5 1.1
guineagrass   | guinea grass, Megathyrsus maximus         | .75 .82 8.0 .55 .60 .10 .28 | .60 .60 7.0 .60 .60 .10 .34 | .1 .3 | 1.3 1.4 .7 .7
carpetgrass   | carpet grass, Axonopus compressus         | .42 .88 7.5 .40 .62 .06 .12 | .55 .74 7.0 .50 .60 .07 .15 | 0 .55 | 1 1 1 1
bermudagrass  | Bermuda grass, Cynodon dactylon           | .42 .88 7.5 .40 .62 .06 .12 | .55 .74 7.0 .50 .60 .07 .15 | 0 .55 | 1 1 1 1
ricegrass     | ricegrass, Paspalum scrobiculatum         | .42 .88 7.5 .40 .62 .06 .12 | .55 .74 7.0 .50 .60 .07 .15 | 0 .55 | 1 1 1 1
pampas        | flechilla, Nassella neesiana              | .38 .92 3.4 .55 .52 .16 .28 | .36 .55 3.2 .70 .50 .15 .36 | .25 0 | 1.2 .8 1 1
cerrado       | trachypogon, Trachypogon spicatus         | .50 .70 3.6 .75 .48 .15 .38 | .45 .55 3.4 .80 .48 .14 .42 | .2 .2 | .7 .9 1.4 1
dryannual     | three-awn, Aristida adscensionis          | .22 .30 2.4 .70 .45 .20 .62 | .20 .14 2.4 .80 .42 .18 .68 | .3 0 | 1.1 1.2 .9 .8
coiron        | coirón, Pappostipa speciosa               | .28 .42 2.4 .92 .38 .16 .52 | .28 .30 2.4 .94 .36 .15 .56 | .55 0 | 1.3 .8 1 1
hairgrass     | wavy hair-grass, Deschampsia flexuosa     | .30 .92 3.0 .50 .60 .10 .20 | .20 .55 2.6 .60 .55 .08 .28 | .05 0 | 1.6 1 .7 1.1
ichu          | ichu, Jarava ichu                         | .38 .60 2.2 .92 .42 .18 .50 | .36 .40 2.2 .94 .40 .16 .55 | .3 0 | .6 1 1.4 1.1
paramo        | feather reed grass of the páramo, Calamagrostis effusa | .55 .90 2.8 .92 .50 .12 .45 | .50 .70 2.6 .94 .48 .12 .48 | .15 0 | 1.1 1 .9 1
molinia       | purple moor-grass, Molinia caerulea       | .32 .92 3.4 .55 .50 .08 .30 | .32 .42 3.4 .70 .48 .08 .45 | .2 0 | 1.8 1.2 .5 1.2
matgrass      | mat-grass, Nardus stricta                 | .14 .88 2.0 .60 .45 .08 .30 | .14 .55 2.0 .70 .45 .06 .35 | .25 0 | 1.6 1.2 .6 1.1
lowmeadow     | common bent and red fescue, Agrostis capillaris | .22 .96 4.0 .30 .50 .08 .16 | .28 .38 3.2 .70 .48 .10 .42 | .05 0 | 1.2 .7 1 1.1
azorebent     | highland bent, Agrostis castellana        | .22 .96 4.0 .30 .50 .08 .16 | .28 .38 3.2 .70 .48 .10 .42 | .05 0 | 1.2 .7 1 1.1
bentgrass     | sheep's fescue and bent, Festuca ovina    | .16 .97 3.2 .30 .50 .06 .14 | .26 .50 3.2 .65 .48 .08 .35 | .05 0 | 1.4 .8 .8 1.1
drymeadow     | upright brome, Bromus erectus             | .32 .88 3.6 .50 .46 .14 .26 | .28 .40 3.2 .72 .45 .14 .46 | .2 0 | 1.3 .5 1.2 1.2
haymeadow     | golden oat-grass, Trisetum flavescens     | .30 .97 5.0 .28 .52 .08 .12 | .26 .42 3.6 .65 .48 .08 .32 | 0 0 | 1.8 .9 .6 1.2
curvedsedge   | mat-grass and curved sedge, Nardus stricta | .11 .90 2.4 .45 .52 .06 .18 | .12 .50 2.4 .60 .50 .05 .26 | .1 0 | 1.7 1.2 .5 1.4
mossfescue    | red fescue among woolly fringe-moss, Festuca richardsonii | .13 .60 2.6 .55 .48 .08 .22 | .13 .36 2.6 .65 .46 .06 .30 | .2 0 | 1.6 1.2 .6 1.1
brachypodium  | branched false-brome, Brachypodium retusum | .30 .70 3.2 .50 .46 .14 .30 | .26 .30 3.0 .75 .45 .14 .48 | .35 0 | .9 .5 1.4 1.3
esparto       | esparto, Macrochloa tenacissima           | .42 .42 2.0 .94 .50 .14 .45 | .40 .28 2.0 .95 .50 .12 .50 | .5 0 | .9 .6 1.3 1.2
medannual     | wild barley and brome, Hordeum murinum    | .26 .62 3.2 .40 .46 .22 .42 | .22 .28 2.8 .65 .45 .18 .55 | .35 0 | .5 .45 1.7 1.6
beardgrass    | yellow bluestem, Bothriochloa ischaemum   | .32 .70 3.0 .62 .42 .16 .36 | .28 .40 2.8 .75 .42 .15 .48 | .45 0 | 1.5 .5 .9 1.2
alpinemeadow  | variegated fescue, Festuca varia          | .24 .95 3.2 .50 .55 .08 .15 | .20 .55 3.0 .60 .52 .06 .24 | .1 0 | 1.7 1.1 .5 1.3
feathergrass  | feather grass, Stipa capillata            | .42 .68 2.2 .82 .55 .22 .40 | .36 .42 2.2 .86 .52 .20 .50 | .45 0 | 1.3 .4 1.1 1.4
altaiturf     | bog sedge turf, Kobresia myosuroides      | .10 .90 2.0 .40 .48 .05 .18 | .12 .50 2.2 .55 .50 .05 .26 | .15 0 | 1.6 1.3 .5 1.2
papuagrass    | tussock hairgrass, Deschampsia klossii    | .38 .88 2.4 .90 .48 .12 .38 | .34 .60 2.4 .92 .46 .12 .42 | .15 0 | 1 1 1 1
kobresia      | pygmy sedge turf, Kobresia pygmaea        | .06 .90 1.8 .35 .45 .04 .20 | .10 .50 2.0 .55 .48 .05 .28 | .2 0 | 1.6 1.4 .5 1
mongolgrass   | Krylov's needlegrass, Stipa krylovii      | .24 .62 2.2 .72 .48 .16 .40 | .22 .38 2.2 .80 .46 .15 .46 | .45 0 | 1.5 1.2 .5 1.2
gobigrass     | Gobi feather grass, Stipa caucasica glareosa | .15 .14 2.0 .92 .42 .14 .60 | .14 .07 2.0 .93 .40 .12 .64 | .5 0 | 1.2 1.1 .7 1.1
purplefeather | purple feather grass, Stipa purpurea      | .12 .26 1.8 .88 .45 .14 .45 | .12 .18 1.8 .90 .44 .12 .50 | .35 0 | 1.4 1.4 .6 .9
himgrass      | tufted oatgrass, Danthonia cachemyriana   | .32 .90 3.4 .55 .55 .10 .22 | .28 .50 3.4 .65 .52 .08 .30 | .05 .1 | 1.7 1.2 .4 1.1
sholagrass    | golden beard grass, Chrysopogon nodulibarbis | .40 .88 3.4 .70 .50 .14 .32 | .38 .60 3.4 .75 .50 .12 .36 | .15 .1 | 1.4 1.4 .6 .7
miscanthus    | silver grass, Miscanthus sinensis         | .80 .92 7.5 .55 .55 .10 .18 | .65 .60 6.0 .65 .55 .10 .28 | .05 .05 | 1.9 .8 .5 1.1
panicgrass    | desert panic grass, Panicum turgidum      | .30 .035 2.8 .95 .40 .14 .72 | .26 .025 2.8 .95 .40 .12 .75 | .6 0 | .9 .9 1.1 1.1
reedgrass     | halfa, Imperata cylindrica                | .70 .92 6.0 .35 .45 .10 .15 | .55 .60 5.0 .50 .48 .10 .25 | .1 .2 | 1 .9 1 1.1
redoat        | red oat grass, Themeda triandra           | .52 .80 3.4 .65 .48 .20 .42 | .42 .45 3.2 .75 .46 .18 .50 | .15 .05 | .9 .7 1.3 1.2
thatchgrass   | thatching grass, Hyparrhenia rufa         | 1.1 .78 4.6 .60 .45 .16 .42 | .85 .55 4.4 .65 .45 .15 .46 | .1 .1 | 1 .8 1.1 1
kalaharigrass | Lehmann lovegrass, Eragrostis lehmanniana | .32 .34 2.4 .85 .50 .20 .55 | .30 .22 2.4 .88 .48 .18 .60 | .4 0 | 1.4 1 .7 .9
bushmangrass  | bushman grass, Stipagrostis ciliata       | .28 .10 2.0 .94 .45 .20 .72 | .24 .07 2.0 .95 .44 .18 .74 | .4 0 | 1 .9 1.1 1
restio        | Cape restios, Restio capensis             | .55 .62 1.8 .82 .28 .16 .25 | .50 .38 1.8 .88 .28 .15 .28 | .3 0 | .8 .7 1.2 1.2
kikuyu        | highland kikuyu grass, Cenchrus clandestinus | .22 .94 4.4 .35 .55 .05 .18 | .40 .60 4.4 .60 .55 .10 .26 | 0 .2 | 1.3 .8 .9 .9
afalptussock  | tussock fescue, Festuca pilgeri           | .42 .88 2.4 .92 .46 .12 .42 | .38 .60 2.4 .94 .45 .12 .46 | .2 0 | 1.2 .9 .9 1
speargrass    | spear grass, Heteropogon contortus        | .42 .70 3.2 .60 .48 .16 .42 | .38 .42 3.2 .68 .46 .15 .48 | .1 .15 | 1.2 1.6 .7 .5
cogon         | cogon grass, Imperata cylindrica          | .65 .90 8.0 .35 .55 .08 .16 | .60 .74 7.5 .45 .58 .08 .18 | 0 .5 | 1.2 1.2 .8 .8
coastpoa      | coast tussock grass, Poa poiformis        | .30 .55 3.0 .80 .50 .10 .35 | .28 .35 2.8 .85 .50 .10 .40 | .35 0 | .7 .7 1.3 1.3
kangaroograss | kangaroo grass, Themeda triandra          | .38 .78 3.2 .68 .48 .18 .38 | .32 .40 3.0 .78 .46 .15 .46 | .25 0 | .9 .7 1.2 1.2
snowgrass     | snow grass, Poa hiemata                   | .22 .94 2.0 .70 .52 .10 .30 | .20 .55 2.0 .80 .50 .08 .35 | .2 0 | 1.3 1 .7 1.1
spearwallaby  | spear and wallaby grasses, Austrostipa scabra | .28 .30 2.2 .80 .46 .20 .55 | .25 .14 2.2 .86 .44 .16 .60 | .4 0 | .6 .6 1.4 1.4
wanderrie     | woollybutt and wanderrie grass, Eragrostis eriopoda | .24 .16 2.4 .90 .44 .18 .66 | .22 .09 2.4 .92 .42 .16 .70 | .5 0 | 1 1 1 1
sorghum       | annual sorghum, Sorghum intrans           | .95 .72 4.6 .45 .45 .16 .42 | .80 .50 4.4 .55 .45 .15 .46 | .05 .2 | 1.6 1.4 .4 .7
mitchellgrass | curly Mitchell grass, Astrebla lappacea   | .42 .42 3.0 .90 .42 .16 .58 | .38 .28 3.0 .92 .42 .15 .62 | .3 0 | 1.1 1.2 .8 .9
buttongrass   | buttongrass, Gymnoschoenus sphaerocephalus | .55 .90 2.4 .90 .55 .12 .35 | .45 .55 2.4 .92 .52 .12 .40 | .15 0 | 1.1 1 .9 1
nzpasture     | browntop and danthonia, Agrostis capillaris | .28 .95 4.4 .35 .50 .08 .18 | .30 .50 3.6 .65 .50 .08 .30 | .05 0 | .9 .8 1.2 1.1
hardtussock   | hard tussock, Festuca novae-zelandiae     | .36 .68 2.2 .92 .42 .14 .50 | .34 .42 2.2 .94 .40 .12 .55 | .35 0 | 1.1 .9 1 1
snowtussock   | blue tussock, Poa colensoi                | .18 .78 2.0 .85 .46 .08 .36 | .18 .48 2.0 .88 .46 .08 .40 | .3 0 | 1.3 1 .7 1.1
pili          | pili grass, Heteropogon contortus         | .42 .45 3.0 .72 .46 .16 .50 | .38 .24 3.0 .80 .45 .15 .56 | .15 .05 | .8 .8 1.2 1.2
subtussock    | tussac, Poa flabellata                    | .32 .90 4.6 .80 .55 .06 .25 | .28 .60 3.6 .80 .55 .06 .30 | .1 0 | 1.2 1 .8 1
none          | Antarctic hair grass, Deschampsia antarctica | .03 .004 1.6 .95 .45 .02 .30 | .03 .002 1.6 .95 .45 .02 .30 | .1 0 | 1 1 1 1
"""

# what fringes fresh water, by realm: the reed, then the sedge or rush
EDGES = """
Nearctic: broadleaf cattail, Typha latifolia; beaked sedge, Carex utriculata
Neotropic: southern cattail, Typha domingensis; California bulrush, Schoenoplectus californicus
Palearctic: common reed, Phragmites australis; bottle sedge, Carex rostrata
Afrotropic: papyrus, Cyperus papyrus; matting rush, Cyperus involucratus
Indomalayan: narrowleaf cattail, Typha angustifolia; nutgrass, Cyperus iria
Australasia: common reed, Phragmites australis; tall sedge, Carex appressa
Oceania: great bulrush, Schoenoplectus tabernaemontani; umbrella sedge, Cyperus javanicus
Antarctica: ; Antarctic hair grass, Deschampsia antarctica
"""
