"""The few hundred places on Earth where there is always a crowd, and how thick it is.

folk.py works out how busy a town's pavements are from what the town is. That holds for nearly every street there is, and falls
short by ten times in Times Square, on the crossing at Shibuya or before the Trevi fountain, which are what they are because of
their crowds. Those stand in PLACES by hand: how many go by in the busiest hour of a usual day, how thickly people stand about,
and the clock they keep. Counts are used where a city or a trade body publishes them, and said so; the rest is judged beside those.

Whoever makes a world can say it of any other place, in a line of a file in WORLD/touches/ (touches.py):

    {"footfall": 6000, "at": "LAT,LON", "to": "LAT,LON", "within": 40, "standing": 0.1, "clock": "shops", "why": "the city's counter there"}

`footfall` is people in the busiest hour past a line across one pavement, or across the whole of a street without cars; `to` the
other end of a street; `standing` people to a square metre of open pavement. The viewer has them walk (viewer/src/crush.ts) and
stand (viewer/src/throng.ts).

A big square looks full with far fewer than one thinks: 0.05 to a square metre is one small company every five to ten metres, and seen from
the side at a hundred metres already a loose row of them. 0.2 is a crowd one has to thread; only the likes of Times Square have it all over.
"""

from __future__ import annotations

import math
import sys

import numpy as np

# the share of the busiest hour, by local hour
CLOCKS = {k: [int(v) / 100 for v in s.split()] for k, s in {
    "bright": "35 20 12 7 6 8 15 28 42 50 60 70 80 85 88 90 92 97 100 100 98 95 85 60",  # lights, shows and restaurants
    "station": "18 7 4 4 6 15 32 62 85 62 56 66 76 78 78 80 86 95 100 98 90 80 64 40",  # on the way to work and home
    "shops": "3 2 1 1 1 2 5 12 22 38 56 75 88 95 100 100 100 97 84 58 34 22 14 7",
    "sights": "6 3 2 1 2 5 9 16 32 58 82 97 95 90 94 100 98 92 82 72 66 58 38 16",
    "nights": "72 52 34 16 8 6 8 12 16 20 26 32 40 42 42 45 52 62 74 86 96 100 97 86",
    "market": "2 1 1 2 6 18 34 55 76 92 100 98 90 84 82 86 90 88 68 42 26 15 8 4",
}.items()}
SPEED = 1.15  # metres a second in a crowd
LEAST = .12

# where (a street from one end to the other); within how many metres; people past in the busiest hour; people standing to a square metre;
# clock; what it is; who counted
PLACES = """
40.7580,-73.9855 170 3900 .24 bright|Times Square|Times Square Alliance: 220,000 people a day, 330,000 on the busiest
40.7496,-73.9878 90 5000 .032 shops|Herald Square
40.7587,-73.9787 100 3800 .035 sights|Rockefeller Center
40.7625,-73.9740>40.7527,-73.9812 40 3600 .02 shops|Fifth Avenue
40.7359,-73.9906 90 3000 .04 bright|Union Square
40.7255,-73.9967>40.7195,-74.0019 32 3000 .02 shops|Broadway in SoHo
41.8980,-87.6242>41.8895,-87.6245 40 2600 .02 shops|the Magnificent Mile
41.8827,-87.6233 55 1500 .12 sights|the Bean
41.88269,-87.62334 18 1500 .38 sights|the foot of the Bean
41.88149,-87.62374 42 1000 .042 sights|Crown Fountain
41.8858,-87.6279>41.8769,-87.6275 32 2600 .02 shops|State Street
41.8880,-87.6262>41.8870,-87.6336 14 1000 .10 sights|the Chicago Riverwalk
41.888301,-87.625611>41.888664,-87.624696 10 2000 .05 sights|the Chicago Riverwalk by Michigan Avenue
41.8915,-87.6120>41.8918,-87.6002 30 2400 .10 sights|Navy Pier
37.7844,-122.4079 70 2800 .04 bright|Powell and Market
37.7880,-122.4075 90 2000 .024 shops|Union Square
37.8087,-122.4098 110 2800 .035 sights|Pier 39
37.80214,-122.41805>37.80197,-122.41940 17 1800 .10 sights|the crooked block of Lombard Street|San Francisco County Transportation Authority, July 2015: 7,600 to 9,600 people a day on foot, 1,875 in the busiest hour, 529 there at once
36.1126,-115.1730 220 3800 .032 nights|the Strip
36.1707,-115.1430 150 4200 .072 nights|Fremont Street
34.1017,-118.3405 110 2800 .046 sights|Hollywood Boulevard
29.9545,-90.0690>29.9605,-90.0630 25 4000 .12 nights|Bourbon Street
39.16654,-86.52703>39.16651,-86.52592 12 900 .004 shops|the Sample Gates
39.16660,-86.5340>39.16656,-86.52745 10 600 .004 shops|Kirkwood Avenue
36.1622,-86.7745>36.1600,-86.7785 30 4500 .06 nights|Lower Broadway
42.3600,-71.0545 80 2500 .035 sights|Quincy Market
47.6090,-122.3420 80 3400 .025 sights|Pike Place
43.6561,-79.3802 80 4500 .08 bright|Yonge-Dundas Square
19.4340,-99.1405>19.4330,-99.1345 25 9000 .02 shops|Calle Madero
19.4326,-99.1332 130 3000 .015 sights|the Zocalo
-34.6000,-58.3752>-34.6085,-58.3752 25 5000 .02 shops|Calle Florida
-23.5425,-46.6310 140 7500 .04 market|Rua 25 de Marco
-22.9130,-43.1800 80 3000 .12 nights|Lapa
-12.0465,-77.0310>-12.0510,-77.0345 25 5000 .02 shops|Jiron de la Union
-33.4380,-70.6505>-33.4430,-70.6520 25 5000 .02 shops|Paseo Ahumada
35.6595,139.7005 85 6200 .50 station|Shibuya crossing|Shibuya Redevelopment Association: 260,000 people a day, 390,000 on days off; a thousand to three thousand at each green light
35.6599,139.6996>35.6614,139.6975 25 5000 .05 bright|Center-gai
35.6922,139.7008 85 4500 .08 station|Shinjuku, the east gate
35.6945,139.7015 110 3500 .04 nights|Kabukicho
35.6725,139.7655>35.6702,139.7632 40 3000 .03 shops|Ginza
35.6716,139.7033>35.6702,139.7055 20 4600 .06 shops|Takeshita Street
35.6987,139.7713 110 3000 .02 shops|Akihabara
35.7111,139.7964>35.7145,139.7967 35 4500 .14 sights|Senso-ji
34.6687,135.5013 85 5600 .36 bright|Dotonbori
34.6752,135.5013>34.6690,135.5013 22 5200 .02 shops|Shinsaibashi-suji
34.7030,135.4985 90 5000 .024 station|Umeda
34.9980,135.7808>34.9950,135.7830 25 2600 .08 sights|the way up to Kiyomizu
35.0037,135.7688 90 3000 .04 shops|Shijo Kawaramachi
34.9672,135.7727 90 2500 .03 sights|Fushimi Inari
37.5636,126.9850 140 4500 .04 bright|Myeongdong
37.5551,126.9235 130 4000 .072 nights|Hongdae
37.4980,127.0276 110 4000 .02 station|Gangnam
31.2378,121.4830>31.2347,121.4735 35 8000 .10 bright|Nanjing Road
31.2425,121.4895>31.2360,121.4925 45 5500 .27 bright|the Bund
39.9170,116.4110>39.9115,116.4115 30 5000 .05 shops|Wangfujing
30.6570,104.0780 130 5500 .04 bright|Chunxi Road
34.2630,108.9400 120 4800 .032 nights|the Muslim Quarter of Xi'an
29.5588,106.5770 110 5000 .056 bright|Jiefangbei
29.5633,106.5790 90 4800 .14 nights|Hongyadong
22.2803,114.1840 120 5800 .028 bright|Causeway Bay
22.3190,114.1703 140 5000 .024 bright|Mong Kok
22.2935,114.1722 110 2400 .08 bright|the promenade of Tsim Sha Tsui
25.0424,121.5080 120 4500 .04 bright|Ximending
25.0880,121.5245 120 4500 .032 nights|Shilin night market
13.7456,100.5341 110 4000 .02 bright|Siam
13.7594,100.4960>13.7583,100.4985 25 3600 .14 nights|Khao San Road
13.7415,100.5085>13.7385,100.5125 30 3400 .08 nights|Yaowarat
21.0350,105.8520 90 3000 .096 nights|the old quarter of Hanoi
10.7762,106.7015>10.7728,106.7050 40 3000 .13 nights|Nguyen Hue
10.7680,106.6925>10.7662,106.6955 22 3600 .14 nights|Bui Vien
1.3050,103.8300>1.3020,103.8370 40 3400 .02 bright|Orchard Road
1.2868,103.8545 75 2400 .13 bright|the Merlion
3.1466,101.7113 110 3400 .04 bright|Bukit Bintang
28.6562,77.2370>28.6563,77.2270 35 6000 .10 market|Chandni Chowk
18.9400,72.8355 100 7500 .032 station|the Victoria Terminus
18.9220,72.8345 85 2500 .18 sights|the Gateway of India
31.6200,74.8765 100 2800 .12 sights|the Golden Temple
26.9239,75.8267 80 2400 .025 sights|the Hawa Mahal
27.1713,78.0422>27.1744,78.0422 17 3000 .18 sights|the Taj Mahal
27.17502,78.04219 47 1000 .055 sights|the platform of the Taj Mahal
13.41245,103.86236>13.41245,103.86527 10 1500 .12 sights|the causeway of Angkor Wat
30.3223,35.4517 21 1000 .13 sights|the Treasury at Petra
-7.60796,110.20446>-7.60796,110.20540 10 1100 .06 sights|the way up to Borobudur
-7.60727,110.20340>-7.60727,110.20440 11 900 .05 sights|the north side of Borobudur
-7.60872,110.20382>-7.60960,110.20382 10 1000 .05 sights|the south side of Borobudur
-7.75200,110.49140 22 1000 .05 sights|the court of Prambanan
29.97500,31.13905 45 1100 .035 sights|the square before the Sphinx
29.97487,31.13760>29.97492,31.13835 12 1200 .10 sights|the way along the Sphinx
29.98045,31.13421 60 1100 .035 sights|the entrance of the Great Pyramid
29.97770,31.13330>29.97640,31.13290 25 1000 .02 sights|between the pyramids of Khufu and Khafre
39.88150,116.40663>39.88210,116.40661 34 2600 .04 sights|the court before the Hall of Prayer for Good Harvests
37.97170,23.72560>37.97190,23.72680 26 2400 .05 sights|the Acropolis|Greek ministry of culture, 2023: up to 23,000 visitors a day
37.97205,23.72655 24 1200 .05 sights|the Erechtheion
37.97158,23.72500 14 2400 .10 sights|the Propylaia
51.17890,-1.82668>51.17846,-1.82600 12 1000 .06 sights|the path round Stonehenge
20.68350,-88.56870 60 1800 .03 sights|the great lawn of Chichen Itza
40.43059,116.56521>40.43017,116.56579 10 1200 .05 sights|the Great Wall at Mutianyu
40.43154,116.56452>40.43093,116.56451 10 1200 .05 sights|the Great Wall at Mutianyu
40.42982,116.56595>40.42933,116.56641 10 1200 .05 sights|the Great Wall at Mutianyu
40.43090,116.56453>40.43059,116.56520 10 1200 .05 sights|the Great Wall at Mutianyu
22.5600,88.3520 110 4800 .032 market|New Market
27.7075,85.3123 90 4000 .032 market|Asan
41.0365,28.9850>41.0285,28.9740 28 9000 .03 bright|Istiklal Street|Daily Sabah, 2025: 240,000 people on weekdays, 427,000 at weekends
41.0370,28.9850 90 4500 .048 bright|Taksim Square
41.0173,28.9712 110 5500 .056 station|Eminonu
41.0062,28.9770 110 2400 .025 sights|Sultanahmet
30.0477,31.2623 100 4000 .04 nights|Khan el-Khalili
31.6258,-7.9891 110 4500 .08 nights|Jemaa el-Fnaa
6.4560,3.3880 130 6000 .048 market|Balogun market
5.5480,-0.2080 120 5000 .048 market|Makola market
25.1960,55.2750 120 3000 .15 bright|the Dubai Fountain
31.7767,35.2345 50 1500 .19 sights|the Western Wall
51.5101,-0.1345 75 4600 .11 bright|Piccadilly Circus
51.5104,-0.1302 65 4000 .096 bright|Leicester Square
51.5165,-0.1310>51.5140,-0.1520 32 6800 .02 shops|Oxford Street|BNP Paribas Real Estate: 13,560 people an hour
51.5119,-0.1230 70 3000 .096 bright|Covent Garden
51.5080,-0.1281 85 2500 .04 sights|Trafalgar Square
51.5010,-0.1240>51.5008,-0.1190 30 3400 .06 sights|Westminster Bridge
51.50450,-0.11900>51.50215,-0.11950 15 2200 .06 sights|the Queen's Walk by the London Eye
51.50334,-0.11932 26 900 .12 sights|the foot of the London Eye
51.5395,-0.1427>51.5418,-0.1455 30 3400 .06 shops|Camden High Street
51.5055,-0.0910 60 3400 .062 sights|Borough Market
48.8725,2.3005>48.8690,2.3095 55 4500 .02 bright|the Champs-Elysees
48.8620,2.2885 80 2000 .12 sights|the Trocadero
48.8583,2.2945 110 2400 .08 sights|the Eiffel Tower
48.8573,2.2961>48.8529,2.3028 70 1900 .01 sights|the Champ de Mars
48.8862,2.3431 60 2500 .18 sights|the steps of Sacre-Coeur
48.8865,2.3408 40 2500 .13 sights|Place du Tertre
48.8610,2.3358 90 2500 .054 sights|the Louvre
48.8533,2.3488 50 2400 .17 sights|Notre-Dame
48.8735,2.3340>48.8740,2.3270 32 5000 .03 shops|Boulevard Haussmann
48.8620,2.3465 90 4400 .04 station|Les Halles
48.8565,2.3520>48.8600,2.3370 26 3000 .01 shops|Rue de Rivoli|BNP Paribas Real Estate: 36,000 people a day
41.9009,12.4833 38 3400 1.0 sights|the Trevi Fountain
41.9058,12.4822 60 3400 .12 sights|the Spanish Steps
41.8992,12.4768 45 2500 .2 sights|the Pantheon
41.8990,12.4731 100 2000 .03 sights|Piazza Navona
41.8905,12.4915 100 1100 .046 sights|the Colosseum
41.9060,12.4785>41.8985,12.4810 26 4500 .01 shops|Via del Corso
41.9022,12.4568 120 1500 .018 sights|St Peter's Square
43.7731,11.2555 60 3000 .089 sights|the cathedral of Florence
43.7680,11.2531 45 3400 .06 sights|Ponte Vecchio
43.7696,11.2558 50 2000 .13 sights|Piazza della Signoria
45.4341,12.3388 80 2500 .054 sights|St Mark's Square
45.4380,12.3359 55 3400 .084 sights|the Rialto
45.4642,9.1895 85 4000 .062 sights|the cathedral of Milan
45.4648,9.1925>45.4665,9.1975 26 5000 .02 shops|Corso Vittorio Emanuele
40.8495,14.2530>40.8480,14.2590 18 3400 .03 bright|Spaccanapoli
40.4169,-3.7035 60 5600 .11 bright|Puerta del Sol
40.4215,-3.7090>40.4195,-3.6990 34 5200 .04 bright|Gran Via|BNP Paribas Real Estate: 60,800 people on the day it counted
40.4172,-3.7038>40.4200,-3.7052 22 6400 .02 shops|Calle de Preciados
40.4155,-3.7074 60 1500 .056 bright|Plaza Mayor
41.3865,2.1700>41.3765,2.1770 30 5000 .03 bright|the Rambla
41.4036,2.1744 100 2500 .062 sights|the Sagrada Familia
41.3862,2.1712>41.3838,2.1735 20 5400 .02 shops|Portal de l'Angel
38.7135,-9.1392>38.7085,-9.1368 22 3400 .03 sights|Rua Augusta
41.1405,-8.6130 85 2000 .072 bright|the Ribeira of Porto
48.1373,11.5755 50 4500 .13 sights|Marienplatz
48.1390,11.5665>48.1374,11.5735 25 8600 .02 shops|Kaufingerstrasse|FashionUnited, 2026: 30.0 million people a year
50.1140,8.6790>50.1150,8.6870 28 7600 .02 shops|the Zeil|FashionUnited, 2026: 22.7 million people a year
50.9375,6.9570>50.9360,6.9495 22 7400 .02 shops|Schildergasse|FashionUnited, 2026: 21.6 million people a year
50.9410,6.9565 60 3000 .035 sights|the cathedral of Cologne
52.5218,13.4132 110 3400 .028 shops|Alexanderplatz
52.5163,13.3785 65 1800 .046 sights|the Brandenburg Gate
53.5515,10.0050>53.5505,9.9950 32 5600 .02 shops|Monckebergstrasse
48.7825,9.1805>48.7750,9.1745 28 6200 .02 shops|Konigstrasse
52.3748,9.7395>52.3725,9.7350 26 6800 .02 shops|Georgstrasse|FashionUnited, 2026: 22.7 million people a year
48.2085,16.3725 60 4600 .04 sights|Stephansplatz
48.2078,16.3720>48.2040,16.3695 24 5000 .02 shops|Karntner Strasse
50.0872,14.4212 70 2500 .089 sights|the Old Town Square of Prague
50.0863,14.4137>50.0867,14.4085 15 3800 .10 sights|Charles Bridge
47.3765,8.5395>47.3705,8.5388 28 4000 .01 shops|Bahnhofstrasse
47.4965,19.0510>47.4895,19.0555 20 2600 .03 bright|Vaci Street
50.0617,19.9373 90 2000 .018 sights|the Main Square of Krakow
50.8467,4.3525 45 2500 .17 sights|the Grand-Place
51.2087,3.2247 50 1800 .072 sights|the Markt of Bruges
52.3731,4.8926 65 4400 .056 bright|the Dam
52.3725,4.8917>52.3675,4.8922 16 5400 .01 shops|Kalverstraat
52.3725,4.8985 90 3000 .028 nights|the Wallen
55.6763,12.5695>55.6795,12.5850 24 4500 .02 shops|Stroget
55.6798,12.5910 80 2400 .03 sights|Nyhavn
59.3345,18.0590>59.3285,18.0650 22 4000 .01 shops|Drottninggatan
53.3440,-6.2592>53.3405,-6.2605 20 4000 .03 shops|Grafton Street
53.3455,-6.2642 65 3000 .088 nights|Temple Bar
55.9495,-3.1930>55.9505,-3.1860 28 2500 .06 sights|the Royal Mile
55.9533,-3.1893>55.9500,-3.2078 30 1500 .012 shops|Princes Street
37.9761,23.7257 60 3400 .056 bright|Monastiraki
37.9757,23.7345>37.9765,23.7265 22 4500 .02 shops|Ermou
42.6417,18.1070>42.6408,18.1100 18 2500 .06 sights|the Stradun
55.7539,37.6208 130 1500 .04 sights|Red Square
-33.8612,151.2110 100 3000 .02 sights|Circular Quay
-33.8685,151.2085>-33.8705,151.2083 25 5400 .02 shops|Pitt Street Mall
-37.8138,144.9630>-37.8132,144.9665 28 3600 .03 shops|Bourke Street Mall
-37.8181,144.9680 80 3600 .032 station|Flinders Street
"""


# where all cars stop at once and everybody crosses every which way
SCRAMBLE = {"Shibuya crossing": (35.65950, 139.70050), "Oxford Street": (51.51523, -0.14187), "Yonge-Dundas Square": (43.65610, -79.38040), "Ginza": (35.67170, 139.76500)}


# Streets that are themselves the place to take the picture from, so that people stand in the road all day, and what cars there are wait or keep away:
# from one end to the other of where they stand, the bearing of what they look at, how many at the busiest hour, name. Judged from photos.
ROADS = """
40.70343,-73.98960>40.70388,-73.98958 0 18|Washington Street, before the Manhattan Bridge
42.35776,-71.06862>42.35760,-71.06920 250 9|Acorn Street
"""


def roads(w) -> list[tuple]:
    """Those near by: both ends, which way they look (as people's yaw is told, 0 to the south), how many, name."""
    out = []
    for line in ROADS.strip().splitlines() if hasattr(w, "frame") else ():
        head, name = line.split("|")
        where, look, n = head.split()
        a, b = (tuple(float(v) for v in w.frame.xz(*(float(v) for v in q.split(",")))) for q in where.split(">"))
        if _far((0, 0), a, b) < 1500:
            out.append((a, b, math.pi - math.radians(float(look)), float(n), name))
    return out


def _table() -> list[tuple]:
    out = []
    for line in PLACES.strip().splitlines():
        head, name, who = (line.split("|") + [""])[:3]
        where, r, flow, stand, clock = head.split()
        out.append(([tuple(float(v) for v in q.split(",")) for q in where.split(">")], float(r), float(flow), float(stand), clock, name, who))
    return out


KNOWN = _table()


def said() -> dict:
    """All of them on a usual fine day, for drafts made in a browser: name, where, metres round it, walking, standing, clock, and a crossing where all go at once."""
    return dict(clocks=CLOCKS, places=[[name, [v for q in at for v in q], r, round(min(flow, 11000) / 3600 / SPEED, 2), stand, clock, *([list(SCRAMBLE[name])] if name in SCRAMBLE else [])]
                                       for at, r, flow, stand, clock, name, _ in KNOWN])


def _far(a, b=(0., 0.), c=None) -> float:
    """How far a point is from a place, which may be a street from b to c."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    if c is None:
        return float(np.hypot(*(a - b)))
    d = np.asarray(c, float) - b
    t = np.clip(np.dot(a - b, d) / max(float(np.dot(d, d)), 1e-6), 0, 1)
    return float(np.hypot(*(b + d * t - a)))


def day(p, a, clock: str) -> float:
    """How this day is beside a usual one there: the calendar and the weather. They come in most weathers, for they have come far."""
    from . import folk_tables as T
    from .folk import ease
    k = 1.
    if p.rest:
        k = T.SHUT.get(p.cc, .9) if clock == "shops" and p.week == 0 and 0 in p.off else .7 if clock == "station" else 1.25
        # where nearly everything is shut on a Sunday people still look into the windows
        k = max(k, .3)
    elif p.week in (5, 6):
        k = 1.15
    k *= float(np.clip(p.crowd, .3, 1.6)) * (.35 + .65 * float(ease(p, a).max()))
    k *= float(np.interp(a.wet, [0, .3, 2, 6, 15], [1, .85, .65, .45, .3]))
    return k * float(np.interp(a.wind, [0, 10, 15, 20], [1, 1, .7, .3]))


def sights(w, reach: float = 150) -> list[tuple]:
    """The great sights near by, each as the ends of its crowd and how far round it people behave as at a sight: nobody fishes in a temple's pond."""
    here = lambda q: tuple(float(v) for v in w.frame.xz(*q))
    return [(here(at[0]), here(at[1]) if len(at) > 1 else None, r + reach) for at, r, _, _, clock, *_ in KNOWN if clock == "sights"]


def round_the(w, x: float, z: float, least: float = .05) -> str | None:
    """The clock of the crowd that stands about at this spot, or None where nobody does so in numbers."""
    for at, r, _, stand, clock, *_ in KNOWN if hasattr(w, "frame") else ():
        if stand >= least and _far((x, z), *(tuple(float(v) for v in w.frame.xz(*q)) for q in at)) < r + 20:
            return clock
    return None


def axes(w) -> list[tuple]:
    """The great walks up to a sight near by, from end to end: the best of its lawns lie along them."""
    ends = [[tuple(float(v) for v in w.frame.xz(*q)) for q in at] for at, _, _, stand, clock, *_ in KNOWN if clock == "sights" and len(at) > 1 and stand < .02] if hasattr(w, "frame") else []
    return [(a, b) for a, b in ends if _far((0, 0), a, b) < 1500]


def drawn(w, poly) -> float:
    """How many an hour a great sight brings within a walk of a lawn, for those who sit down on it to look: the sight that has most to say about it."""
    if not hasattr(w, "frame"):
        return 0.
    mid, most = poly.centroid, 0.
    for at, r, flow, stand, clock, *_ in KNOWN:
        if clock == "sights" and (len(at) == 1 or stand < .02):
            d = _far((mid.x, mid.y), *(tuple(float(v) for v in w.frame.xz(*q)) for q in at)) - r
            most = max(most, flow * math.exp(-max(d, 0) / 250)) if d < 700 else most
    return most


def find(w, p, a) -> list[dict]:
    """The crowds in reach, for the viewer: where, how many walk past in an hour and how many stand to a square metre at the busiest hour of this day, and the hours."""
    out, half = [], w.grids[0].half if getattr(w, "grids", None) else 200.
    here = lambda q: tuple(float(v) for v in w.frame.xz(*q))

    def add(at, r, flow, stand, clock, name, who, how):
        xz = [here(q) for q in at]
        if _far((0, 0), *xz) > r + half:
            return
        k = day(p, a, clock)
        walk, still = min(flow * k, 11000) / 3600 / SPEED, min(stand * k, 1.6)
        if walk < LEAST and still < .01:
            return
        out.append(dict(name=name, at=[round(v, 1) for q in xz for v in q], r=round(r), walk=round(walk, 2), stand=round(still, 3), hours=CLOCKS[clock]))
        if name in SCRAMBLE:
            out[-1]["scramble"] = [round(v, 1) for v in here(SCRAMBLE[name])]
        w.note("a crowd", how, who, f"{name}: about {round(flow * k, -2):,.0f} people an hour past each side at its busiest on such a day"
               + (f", and {still:.2f} standing about to a square metre of open pavement" if still > .01 else "") + "; who they are and where each one is, is made up")

    lat, lon = p.lat, p.lon
    for at, r, flow, stand, clock, name, who in KNOWN:
        if abs(at[0][0] - lat) < .03 and abs(at[0][1] - lon) < .05:
            add(at, r, flow, stand, clock, name, who, "surveyed" if who else "inferred")
    for t in w.data.get("touches") or []:
        if "footfall" not in t:
            continue
        try:
            at = [tuple(float(v) for v in t[k].split(",")) for k in ("at", "to") if t.get(k)]
            clock = t.get("clock", "shops")
            add(at, float(np.clip(float(t.get("within", 30 if len(at) > 1 else 60)), 8, 250)), max(float(t["footfall"]), 0), float(np.clip(float(t.get("standing", 0)), 0, 2)),
                clock if clock in CLOCKS else "shops", str(t.get("name") or "the crowd there"), t.get("why") or "whoever looked it up", "surveyed")
        except (KeyError, TypeError, ValueError, AttributeError) as e:
            print(f"  touch left out: footfall needs a number of people an hour and at ({type(e).__name__}: {e}): {t}", file=sys.stderr)
    out = out[:8]
    if out and w.data.get("touches"):
        from . import things
        for q in things.mirrors(w):  # nobody close under polished steel, or a giant lies in its curve
            for c in out:
                if _far((q.centroid.x, q.centroid.y), c["at"][:2], c["at"][-2:]) < c["r"] + 40:
                    c.setdefault("off", []).append([round(float(v), 1) for xz in list(q.simplify(.3).exterior.coords)[:-1] for v in xz])
    return out
