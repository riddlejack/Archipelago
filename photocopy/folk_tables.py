"""What folk.py looks things up in: how people of a place look, what they wear there on an ordinary day now, and the hours they keep.

Heights are NCD-RisC's for people born in 1996; ages, sexes and weight are the UN's and WHO's as the CIA World Factbook
prints them; who lives where is each country's last census. What is worn is counted where somebody has counted it: Pew on India
(2021), on American Muslims (2017) and with Michigan on seven Muslim countries (2014), KONDA on Turkey (2018), INSEE on France
(2020). The rest is judged from street pictures and is held low: when unsure, everyday clothes.

Rates come in pairs, in a city and deep in the country; between the two they are mixed. Whatever a row leaves over is worn plain.
"""

from __future__ import annotations

# ------------------------------------------------------------------------------------------------ how people look
# middle and spread on the nine skin tones (0 palest); weights of black, dark brown, brown, light brown, blond, red hair;
# of straight, wavy, curly, coily; how African, East Asian, European or South Asian the face; usual heights of men and women, cm
LOOKS = {
    "nordic":      (.5, .6, (2, 14, 25, 30, 26, 3), (58, 35, 7, 0), (0, 1, 99), 180, 166),
    "isles":       (.5, .6, (3, 25, 32, 24, 11, 5), (52, 38, 10, 0), (0, 0, 100), 177, 164),
    "west":        (.8, .7, (4, 30, 32, 22, 11, 1), (52, 38, 10, 0), (0, 0, 100), 179, 165),
    "slav":        (.7, .6, (3, 24, 32, 26, 14, 1), (62, 33, 5, 0), (0, 2, 98), 178, 166),
    "south":       (1.6, .8, (13, 45, 29, 9, 4, 0), (42, 44, 14, 0), (0, 0, 100), 176, 163),
    "balkan":      (1.3, .7, (9, 40, 33, 13, 5, 0), (50, 41, 9, 0), (0, 0, 100), 178, 165),
    "caucasus":    (1.6, .7, (22, 50, 21, 5, 2, 0), (42, 46, 12, 0), (0, 2, 98), 173, 160),
    "turk":        (1.9, .8, (22, 48, 22, 6, 2, 0), (45, 43, 12, 0), (0, 4, 96), 174, 161),
    "levant":      (2.3, .8, (35, 47, 14, 3, 1, 0), (35, 45, 20, 0), (2, 0, 98), 172, 159),
    "persian":     (2.4, .8, (42, 45, 11, 2, 0, 0), (42, 46, 12, 0), (0, 3, 97), 173, 160),
    "gulf":        (3.4, 1.1, (68, 28, 4, 0, 0, 0), (32, 42, 24, 2), (10, 0, 90), 170, 158),
    "yemen":       (4.2, 1.0, (78, 20, 2, 0, 0, 0), (22, 40, 36, 2), (14, 0, 86), 162, 154),
    "maghreb":     (2.7, 1.0, (45, 43, 10, 2, 0, 0), (26, 42, 29, 3), (10, 0, 90), 171, 159),
    "nile":        (3.5, 1.1, (62, 34, 4, 0, 0, 0), (22, 42, 33, 3), (15, 0, 85), 168, 157),
    "sahara":      (4.6, 1.4, (80, 19, 1, 0, 0, 0), (15, 35, 40, 10), (35, 0, 65), 167, 158),
    "sudan":       (6.3, .9, (96, 4, 0, 0, 0, 0), (0, 8, 42, 50), (75, 0, 25), 169, 158),
    "horn":        (5.9, .9, (92, 8, 0, 0, 0, 0), (2, 12, 50, 36), (70, 0, 30), 167, 157),
    "west-africa": (7.3, .7, (99, 1, 0, 0, 0, 0), (0, 0, 6, 94), (100, 0, 0), 169, 158),
    "sahel":       (7.0, .8, (99, 1, 0, 0, 0, 0), (0, 2, 13, 85), (96, 0, 4), 170, 160),
    "bantu":       (6.8, .8, (99, 1, 0, 0, 0, 0), (0, 0, 7, 93), (100, 0, 0), 168, 157),
    "nilote":      (7.7, .5, (100, 0, 0, 0, 0, 0), (0, 0, 5, 95), (100, 0, 0), 175, 163),
    "south-africa": (5.9, .9, (98, 2, 0, 0, 0, 0), (0, 0, 9, 91), (97, 0, 3), 168, 158),
    "coloured":    (4.2, 1.1, (68, 28, 4, 0, 0, 0), (12, 30, 38, 20), (45, 10, 45), 168, 157),
    "malagasy":    (4.9, 1.2, (88, 12, 0, 0, 0, 0), (22, 32, 30, 16), (45, 45, 10), 162, 152),
    "afro-american": (5.9, 1.1, (92, 7, 1, 0, 0, 0), (3, 7, 22, 68), (90, 0, 10), 177, 163),
    "caribbean":   (6.6, .9, (96, 4, 0, 0, 0, 0), (0, 3, 17, 80), (94, 0, 6), 174, 162),
    "mixed-latin": (4.0, 1.1, (52, 40, 7, 1, 0, 0), (16, 34, 34, 16), (42, 5, 53), 173, 160),
    "mestizo":     (3.0, .9, (55, 39, 5, 1, 0, 0), (45, 42, 12, 1), (4, 36, 60), 169, 157),
    "latin":       (1.8, .8, (18, 48, 22, 8, 4, 0), (42, 44, 14, 0), (2, 5, 93), 174, 160),
    "andean":      (4.1, .7, (93, 7, 0, 0, 0, 0), (80, 18, 2, 0), (0, 72, 28), 163, 151),
    "maya":        (4.1, .7, (92, 8, 0, 0, 0, 0), (76, 22, 2, 0), (0, 70, 30), 161, 148),
    "native":      (3.5, .8, (82, 17, 1, 0, 0, 0), (74, 23, 3, 0), (0, 66, 34), 174, 161),
    "inuit":       (3.1, .7, (88, 11, 1, 0, 0, 0), (82, 17, 1, 0), (0, 92, 8), 170, 158),
    "punjabi":     (3.6, 1.0, (75, 24, 1, 0, 0, 0), (40, 48, 12, 0), (0, 2, 98), 170, 157),
    "north-india": (4.4, 1.0, (86, 14, 0, 0, 0, 0), (42, 46, 12, 0), (2, 5, 93), 165, 153),
    "bengal":      (4.9, .9, (91, 9, 0, 0, 0, 0), (40, 47, 13, 0), (4, 13, 83), 164, 151),
    "south-india": (5.5, 1.0, (93, 7, 0, 0, 0, 0), (32, 47, 20, 1), (9, 3, 88), 165, 153),
    "pathan":      (2.8, 1.0, (60, 34, 5, 1, 0, 0), (42, 47, 11, 0), (0, 4, 96), 170, 156),
    "nepal":       (3.7, .9, (90, 10, 0, 0, 0, 0), (62, 33, 5, 0), (0, 42, 58), 162, 151),
    "naga":        (3.3, .8, (92, 8, 0, 0, 0, 0), (78, 20, 2, 0), (0, 80, 20), 164, 153),
    "tibetan":     (3.6, .8, (95, 5, 0, 0, 0, 0), (80, 18, 2, 0), (0, 92, 8), 167, 157),
    "kazakh":      (2.1, .8, (74, 23, 3, 0, 0, 0), (82, 16, 2, 0), (0, 82, 18), 170, 159),
    "uzbek":       (2.3, .8, (66, 30, 4, 0, 0, 0), (64, 30, 6, 0), (0, 42, 58), 169, 158),
    "tajik":       (2.3, .8, (62, 33, 5, 0, 0, 0), (52, 39, 9, 0), (0, 16, 84), 171, 158),
    "mongol":      (2.5, .8, (88, 12, 0, 0, 0, 0), (86, 13, 1, 0), (0, 98, 2), 169, 158),
    "han-north":   (1.6, .6, (91, 9, 0, 0, 0, 0), (88, 11, 1, 0), (0, 100, 0), 173, 161),
    "han-south":   (2.1, .7, (92, 8, 0, 0, 0, 0), (84, 14, 2, 0), (0, 100, 0), 170, 159),
    "korean":      (1.3, .5, (74, 22, 4, 0, 0, 0), (80, 18, 2, 0), (0, 100, 0), 174, 162),
    "japanese":    (1.4, .6, (70, 24, 5, 1, 0, 0), (76, 21, 3, 0), (0, 100, 0), 171, 158),
    "viet":        (2.4, .7, (91, 9, 0, 0, 0, 0), (84, 14, 2, 0), (0, 100, 0), 165, 154),
    "thai":        (3.1, .9, (90, 9, 1, 0, 0, 0), (76, 21, 3, 0), (0, 92, 8), 169, 158),
    "khmer":       (4.0, .9, (94, 6, 0, 0, 0, 0), (62, 31, 7, 0), (2, 86, 12), 163, 153),
    "burmese":     (3.7, .9, (93, 7, 0, 0, 0, 0), (72, 25, 3, 0), (0, 80, 20), 165, 154),
    "malay":       (3.7, .9, (93, 7, 0, 0, 0, 0), (62, 32, 6, 0), (2, 86, 12), 166, 154),
    "filipino":    (3.5, .9, (91, 9, 0, 0, 0, 0), (66, 29, 5, 0), (2, 86, 12), 163, 150),
    "papuan":      (7.0, .8, (94, 5, 1, 0, 0, 0), (0, 2, 28, 70), (72, 8, 20), 164, 154),
    "fijian":      (6.0, .8, (95, 5, 0, 0, 0, 0), (0, 10, 42, 48), (65, 15, 20), 176, 164),
    "polynesian":  (3.8, .8, (82, 17, 1, 0, 0, 0), (34, 45, 19, 2), (12, 48, 40), 176, 165),
    "micronesian": (4.4, .8, (92, 8, 0, 0, 0, 0), (45, 42, 12, 1), (8, 72, 20), 168, 155),
    "aboriginal":  (5.9, 1.4, (68, 26, 5, 0, 1, 0), (24, 42, 30, 4), (45, 0, 55), 172, 160),
    "maldivian":   (4.7, .9, (92, 8, 0, 0, 0, 0), (42, 46, 12, 0), (4, 12, 84), 167, 155),
}

# ------------------------------------------------------------------------------------------------ what they wear
# style or cover, then its percentage in a city and deep in the country. f, m what women and men wear; hf, hm what is on their heads
WAYS = {
    "plain":      dict(bright=.40),
    "sober":      dict(bright=.30),
    "sunny":      dict(bright=.62),
    "old-europe": dict(hf="headscarf 0 7", hm="cap 2 14", bright=.34),  # countrywomen over seventy from the Balkans to the Urals
    "caucasus":   dict(hf="headscarf 1 9", hm="cap 2 10", bright=.26),
    "cowboy":     dict(hm="cowboy 1 14, cap 12 26", hf="cap 3 6", bright=.42),
    "american":   dict(hm="cap 11 20", hf="cap 3 5", bright=.42),
    "straw":      dict(hm="cap 12 14, straw 1 22", hf="straw 0 5", bright=.60),  # the American tropics
    "norteno":    dict(hm="cap 14 18, cowboy 1 22", hf="straw 0 3", bright=.55),
    "pampas":     dict(hm="cap 4 22", bright=.42),
    # South Asia. India's women cover their heads outside: north 82, centre 84, south 22, north-east 29 in the hundred, less in towns
    "north-india": dict(f="sari 20 48, salwar 42 36", m="kurta 7 20, sarong 1 10", hf="dupatta 28 70", hm="turban 1 7, cap 3 3", bright=.75),
    "west-india":  dict(f="sari 25 56, salwar 38 26", m="kurta 5 16, sarong 0 7", hf="dupatta 10 45", hm="cap 3 13, turban 0 4", bright=.75),
    "east-india":  dict(f="sari 32 62, salwar 38 22", m="kurta 4 6, sarong 4 26", hf="dupatta 13 48", bright=.74),
    "south-india": dict(f="sari 30 58, salwar 42 26", m="sarong 7 34, kurta 2 2", hf="dupatta 4 10", bright=.80),
    "assam":       dict(f="sarong 10 40, salwar 32 24, sari 12 12", m="sarong 2 16", hf="dupatta 8 22", bright=.66),
    "naga":        dict(f="sarong 4 24", bright=.50),
    "india-muslim": dict(f="abaya 33 30, salwar 46 48, sari 5 14", m="kurta 24 36, sarong 2 10", hf="niqab 22 16, hijab 20 12, dupatta 42 62", hm="skullcap 30 42", bright=.45),
    "sikh":        dict(f="salwar 58 84", m="kurta 10 28", hf="dupatta 26 62", hm="turban 58 70, cap 3 3", bright=.72),
    "kashmir":     dict(f="salwar 74 88, abaya 9 6", m="salwar 32 58", hf="dupatta 40 62, hijab 38 26, niqab 4 2", hm="skullcap 12 24, pakol 3 6", bright=.45),
    "pakistan":    dict(f="salwar 78 90, abaya 16 9", m="salwar 52 84, kurta 4 3", hf="dupatta 46 72, hijab 20 8, niqab 16 13", hm="skullcap 8 13, turban 1 6, cap 2 1", bright=.62),
    "pathan":      dict(f="salwar 60 66, abaya 38 32", m="salwar 82 95", hf="niqab 44 56, dupatta 36 38, hijab 17 5", hm="pakol 10 20, skullcap 18 24, turban 5 16", bright=.42),
    "bangladesh":  dict(f="salwar 52 34, sari 18 46, abaya 23 18", m="sarong 10 46, kurta 8 12", hf="hijab 27 14, dupatta 32 52, niqab 10 8", hm="skullcap 9 16", bright=.70),
    "nepal":       dict(f="salwar 28 36, sari 9 24", m="kurta 1 4", hf="dupatta 4 16", hm="skullcap 3 17, cap 8 10", bright=.62),
    "ceylon":      dict(f="sari 9 11, sarong 1 9", m="sarong 5 30", bright=.62),
    "tamil":       dict(f="sari 22 40, salwar 34 24", m="sarong 8 34", bright=.72),
    "maldives":    dict(f="modest 56 60, abaya 12 14", m="sarong 1 6", hf="hijab 76 84, niqab 4 4", hm="cap 10 10", bright=.46),
    "bhutan":      dict(f="chuba 58 74", m="chuba 46 62", hm="cap 5 7", bright=.62),  # kira and gho, asked for in offices, schools and temples
    # South-east Asia
    "malay":       dict(f="modest 52 62", m="sarong 1 5", hf="hijab 84 92, niqab 1 1", hm="skullcap 5 13, cap 7 9", bright=.62),
    "java":        dict(f="modest 44 52, sarong 0 4", m="sarong 2 11", hf="hijab 70 74, niqab 1 1", hm="skullcap 5 14, cap 9 12", bright=.60),
    "aceh":        dict(f="modest 72 78", m="sarong 2 9", hf="hijab 94 96, niqab 2 2", hm="skullcap 9 16, cap 8 10", bright=.56),
    "bali":        dict(f="sarong 11 32", m="sarong 7 22", hm="cap 7 9", bright=.66),
    "thai":        dict(f="sarong 1 10", m="monk 1 1", hm="cap 8 14", hf="sunhat 1 6", bright=.52),
    "lao":         dict(f="sarong 32 58", m="monk 2 2", hm="cap 7 12", bright=.52),
    "khmer":       dict(f="sarong 5 24", m="monk 1 1, sarong 0 4", hf="headscarf 2 14, sunhat 3 10", hm="cap 10 16", bright=.56),
    "burma":       dict(f="sarong 52 86, monk 1 1", m="sarong 44 78, monk 3 3", hf="straw 1 8, conical 0 6", hm="cap 7 8", bright=.64),
    "viet":        dict(f="aodai 1 0", hf="conical 7 36, sunhat 6 8", hm="cap 12 18, conical 0 9", bright=.52),
    "philippine":  dict(hm="cap 11 18", hf="cap 3 5", bright=.60),
    # East and inner Asia
    "china":       dict(hf="straw 0 9", hm="straw 0 9, cap 5 9", bright=.42),
    "hui":         dict(f="modest 10 14", hf="hijab 12 24, headscarf 5 10", hm="skullcap 14 32", bright=.36),
    "tibet":       dict(f="chuba 38 72, monk 1 1", m="chuba 13 42, monk 5 5", hf="sunhat 14 24, headscarf 4 11", hm="sunhat 14 24, cap 14 14", bright=.55),
    "uyghur":      dict(f="modest 10 24, kaftan 2 7", hf="headscarf 9 28", hm="skullcap 9 26, cap 6 6", bright=.50),
    "mongolia":    dict(f="deel 3 26", m="deel 4 42", hm="cap 10 22", hf="headscarf 0 7", bright=.50),
    "kyrgyz":      dict(f="modest 9 26, kaftan 0 3", hf="headscarf 6 30, hijab 11 9", hm="cap 8 14, skullcap 2 9", bright=.48),
    "kazakh":      dict(f="modest 3 11", hf="hijab 5 5, headscarf 1 14", hm="cap 6 12", bright=.42),
    "uzbek":       dict(f="modest 18 28, kaftan 8 28", hf="headscarf 14 44, hijab 11 9", hm="skullcap 7 22, cap 6 7", bright=.62),
    "tajik":       dict(f="kaftan 32 62, modest 12 14", hf="headscarf 34 70", hm="skullcap 5 19, cap 6 8", bright=.70),
    "turkmen":     dict(f="kaftan 58 80", hf="headscarf 26 62", hm="skullcap 3 9, cap 5 6", bright=.70),
    # the Middle East and North Africa
    "turk":        dict(f="modest 24 48", hf="hijab 27 30, headscarf 9 46, niqab 1 1", hm="cap 3 16, skullcap 1 4", bright=.38),
    "azeri":       dict(f="modest 5 14", hf="hijab 6 5, headscarf 2 26", hm="cap 3 14", bright=.34),
    "iran":        dict(f="modest 58 58, abaya 9 32", hf="headscarf 42 40, hijab 18 52", hm="cap 2 5", bright=.32),
    "iran-pious":  dict(f="modest 42 46, abaya 50 48", hf="headscarf 22 26, hijab 72 70", hm="cap 1 4, turban 2 1", bright=.22),
    "khaleej":     dict(f="abaya 92 96", m="robe 80 90", hf="hijab 66 68, niqab 20 26", hm="keffiyeh 66 78, skullcap 4 5, cap 4 3", bright=.18),
    "saudi":       dict(f="abaya 95 98", m="robe 74 88", hf="hijab 46 28, niqab 38 70", hm="keffiyeh 58 76, skullcap 3 4, cap 5 4", bright=.16),
    "oman":        dict(f="abaya 80 66, kaftan 8 26", m="robe 78 90", hf="hijab 86 88, niqab 7 8", hm="skullcap 58 58, turban 18 30, cap 3 1", bright=.32),
    "yemen":       dict(f="abaya 94 82, kaftan 2 12", m="robe 34 34, sarong 26 48", hf="niqab 84 70, hijab 15 26", hm="keffiyeh 32 44, turban 8 14, skullcap 7 6", bright=.30),
    "iraq":        dict(f="modest 46 26, abaya 28 66", m="robe 5 30", hf="hijab 80 92, niqab 3 5", hm="keffiyeh 3 24", bright=.32),
    "kurd":        dict(f="modest 28 38, kaftan 3 14", hf="hijab 40 52, headscarf 6 24", hm="turban 2 12, cap 3 5", bright=.44),
    "levant":      dict(f="modest 46 48, abaya 17 32", m="robe 2 11", hf="hijab 71 88, niqab 3 4", hm="keffiyeh 3 18, cap 4 4", bright=.34),
    "lebanon":     dict(f="modest 14 26, abaya 3 7", hf="hijab 32 44, headscarf 1 6", hm="cap 4 5", bright=.40),
    "arab-christian": dict(bright=.40),
    "egypt":       dict(f="modest 50 34, abaya 19 56", m="robe 5 48", hf="hijab 74 82, niqab 6 7, headscarf 1 5", hm="turban 1 20, skullcap 1 4, cap 3 1", bright=.48),
    "sudan":       dict(f="sari 26 44, abaya 27 22, modest 32 22", m="robe 32 70", hf="hijab 62 48, headwrap 26 42, niqab 4 2", hm="turban 10 46, skullcap 12 16", bright=.55),  # the toub is one long cloth wound about, as a sari is
    "libya":       dict(f="modest 58 44, abaya 32 48", m="robe 7 24", hf="hijab 92 92, niqab 4 6", hm="skullcap 4 13, cap 4 2", bright=.32),
    "tunisia":     dict(f="modest 28 40, kaftan 0 6", m="djellaba 0 4", hf="hijab 40 40, headscarf 2 26", hm="fez 1 8, cap 5 10", bright=.38),
    "algeria":     dict(f="modest 48 44, djellaba 11 26, abaya 5 7", m="robe 7 15", hf="hijab 70 76, headscarf 2 12, niqab 3 2", hm="skullcap 5 11, cap 8 8", bright=.36),
    "morocco":     dict(f="djellaba 27 46, modest 24 16, kaftan 1 3", m="djellaba 9 30", hf="hijab 50 48, headscarf 8 36, niqab 2 1", hm="skullcap 5 11, cap 8 10, turban 0 6", bright=.50),
    "moor":        dict(f="sari 74 84, abaya 7 3", m="boubou 48 66", hf="hijab 84 90", hm="turban 28 58", bright=.62),  # and so is the melhfa
    # Africa
    "senegal":     dict(f="wrapper 30 58, boubou 11 14", m="boubou 11 20, kaftan 9 9", hf="headwrap 27 54, hijab 12 7", hm="skullcap 9 20, cap 9 6", bright=.82),
    "sahel":       dict(f="wrapper 44 72, boubou 13 10", m="boubou 15 28, kaftan 13 13", hf="headwrap 44 66, hijab 17 16", hm="skullcap 13 22, turban 3 15, cap 6 4", bright=.78),
    "touareg":     dict(f="wrapper 40 50, sari 18 24", m="boubou 42 62", hf="headwrap 32 32, hijab 42 46", hm="turban 40 74", bright=.52),
    "north-nigeria": dict(f="wrapper 46 62, abaya 14 5, modest 14 13", m="kaftan 48 60, boubou 8 11", hf="hijab 68 62, headwrap 20 32, niqab 3 2", hm="skullcap 40 54, turban 1 5, cap 5 3", bright=.72),
    "south-nigeria": dict(f="wrapper 16 38", m="kaftan 9 10", hf="headwrap 13 34, hijab 5 4", hm="skullcap 3 7, cap 9 8", bright=.80),
    "guinea-coast": dict(f="wrapper 26 52", m="kaftan 5 7", hf="headwrap 16 42, hijab 4 5", hm="cap 7 7, skullcap 2 4", bright=.80),
    "congo":       dict(f="wrapper 28 60", m="kaftan 1 1", hf="headwrap 13 42", hm="cap 9 8", bright=.80),
    "east-africa": dict(f="wrapper 5 36", hf="headwrap 9 42, hijab 3 2", hm="cap 9 14", bright=.64),
    "chitenge":    dict(f="wrapper 11 54", hf="headwrap 9 44", hm="cap 8 13", bright=.68),
    "swahili":     dict(f="abaya 36 22, modest 22 14, wrapper 14 46", m="robe 14 13, sarong 2 14", hf="hijab 60 46, headwrap 14 40, niqab 6 2", hm="skullcap 32 38, cap 6 5", bright=.60),
    "tanzania":    dict(f="wrapper 17 55, modest 6 4", m="robe 1 1", hf="headwrap 15 44, hijab 14 10", hm="skullcap 5 7, cap 8 10", bright=.72),
    "maasai":      dict(f="shuka 48 82", m="shuka 48 82", hf="headscarf 4 6", hm="cap 7 6", bright=.88),
    "ethiopia":    dict(f="modest 9 34", hf="headscarf 21 56, hijab 8 14", hm="cap 7 8, turban 0 3", bright=.42),
    "somali":      dict(f="abaya 32 22, modest 56 66", m="sarong 7 36", hf="hijab 82 86, niqab 13 6", hm="skullcap 9 15, cap 4 2", bright=.56),
    "south-sudan": dict(f="wrapper 13 54", hf="headwrap 6 20", hm="cap 8 7", bright=.60),
    "south-africa": dict(f="wrapper 1 9", hf="headwrap 6 30, beanie 2 3", hm="cap 13 18, beanie 5 9", bright=.52),
    "sotho":       dict(f="wrapper 1 5, shuka 4 26", m="shuka 4 34", hf="headwrap 7 32, beanie 9 15", hm="beanie 17 34, cap 12 14, conical 0 2", bright=.55),  # the Basotho blanket
    "madagascar":  dict(f="wrapper 5 38", m="sarong 0 6", hf="straw 9 34", hm="straw 7 36, cap 13 13", bright=.60),
    "comoros":     dict(f="wrapper 40 66, modest 24 11", m="robe 11 20", hf="hijab 46 42, headwrap 30 44", hm="skullcap 27 42", bright=.76),
    # the Americas
    "andes":       dict(f="pollera 14 52", m="poncho 0 5", hf="bowler 9 14, sunhat 9 48", hm="cap 13 18, sunhat 5 24, chullo 2 14", bright=.70),
    "aymara":      dict(f="pollera 26 62", m="poncho 0 5", hf="bowler 20 38, sunhat 8 24", hm="cap 17 20, sunhat 4 18, chullo 4 20", bright=.68),
    "maya":        dict(f="sarong 62 90", hm="cap 16 18, cowboy 5 32", bright=.88),  # corte and huipil; men gave theirs up nearly everywhere
    "ecuador":     dict(f="pollera 18 58", m="poncho 1 13", hf="sunhat 22 66", hm="cap 14 13, sunhat 14 52", bright=.66),
    # the Pacific
    "samoa":       dict(f="sarong 18 42", m="sarong 22 46", hm="cap 8 9", bright=.72),
    "fiji":        dict(f="sarong 5 20", m="sarong 10 21", hm="cap 7 9", bright=.68),
    "melanesia":   dict(f="sarong 2 14", hm="cap 10 10, beanie 2 3", bright=.66),
    # people who live far from where their grandparents did
    "muslim-west": dict(f="modest 24 24, abaya 6 3", m="robe 2 1", hf="hijab 36 34, niqab 1 0", hm="skullcap 3 3, cap 7 7", bright=.35),
    "asian-west":  dict(f="salwar 9 9, sari 1 1", m="kurta 1 1", hf="hijab 11 11, dupatta 3 3", hm="turban 3 3, skullcap 3 3, cap 6 6", bright=.48),
    "indian-gulf": dict(f="salwar 34 30, sari 6 6, modest 10 10", m="work 22 32, salwar 9 14, hivis 7 9", hf="dupatta 8 9, hijab 12 12", hm="cap 13 20, skullcap 3 4", bright=.45),
    "arab-gulf":   dict(f="modest 34 34, abaya 28 34", m="robe 5 7, work 10 14", hf="hijab 70 76, niqab 4 6", hm="cap 6 8", bright=.35),
    "secular":     dict(hm="cap 6 7, kippah 5 5", bright=.42),
    "dati":        dict(f="modest 54 60", hf="headwrap 36 44, headscarf 12 14", hm="kippah 88 90", bright=.40),
    "haredi":      dict(f="modest 96 96", m="smart 94 94", hf="headwrap 44 44, headscarf 18 18", hm="kippah 42 42, bowler 54 54", bright=.08),
}

# ------------------------------------------------------------------------------------------------ who lives where
# share, look and way of dressing of each group there is enough of to be met on any street
PEOPLE = {
    # Europe
    "GB": "84 isles plain; 7 north-india asian-west; 4 west-africa plain; 5 levant muslim-west", "IE": "91 isles plain; 5 slav plain; 4 north-india asian-west", "IM GG JE FK SH PN NF GI": "96 isles plain; 4 north-india plain",
    "FR": "84 west plain; 8 maghreb muslim-west; 6 west-africa plain; 2 viet plain", "BE": "85 west plain; 8 maghreb muslim-west; 4 bantu plain; 3 turk muslim-west", "NL": "82 west plain; 7 maghreb muslim-west; 5 caribbean plain; 6 malay plain", "LU": "92 west plain; 5 south plain; 3 bantu plain",
    "DE": "86 west plain; 9 turk muslim-west; 3 slav plain; 2 bantu plain", "AT": "87 west plain; 8 turk muslim-west; 5 balkan plain", "CH": "88 west plain; 7 balkan plain; 5 bantu plain", "LI": "95 west plain; 5 turk muslim-west", "MC AD SM": "96 south plain; 4 isles plain", "VA": "100 south plain",
    "SE": "84 nordic plain; 9 levant muslim-west; 4 horn muslim-west; 3 slav plain", "NO": "88 nordic plain; 5 slav plain; 4 levant muslim-west; 3 horn muslim-west", "DK": "89 nordic plain; 8 levant muslim-west; 3 slav plain", "FI": "95 nordic plain; 3 slav plain; 2 horn muslim-west", "IS FO AX SJ": "93 nordic plain; 5 slav plain; 2 filipino plain",
    "GL": "86 inuit plain; 14 nordic plain",
    "ES": "86 south plain; 8 mestizo plain; 4 maghreb muslim-west; 2 west-africa plain", "PT": "91 south plain; 5 mixed-latin plain; 2 bantu plain; 2 nepal plain", "IT": "91 south plain; 4 balkan plain; 3 maghreb muslim-west; 2 west-africa plain", "MT": "88 south plain; 6 filipino plain; 6 levant plain", "GR": "93 south old-europe; 5 balkan plain; 2 punjabi plain", "CY": "88 south plain; 6 slav plain; 6 nepal plain",
    "PL CZ SK BY UA": "99 slav old-europe; 1 viet plain", "EE LV LT": "99 slav plain; 1 caucasus plain", "HU SI HR": "98 slav old-europe; 2 balkan plain", "RO MD BG RS ME MK": "98 balkan old-europe; 2 north-india old-europe", "BA": "97 balkan turk-light; 3 balkan plain", "AL": "100 balkan turk-light", "XK": "100 balkan turk-light",
    "RU": "85 slav old-europe; 8 caucasus kazakh; 5 uzbek kazakh; 2 mongol plain", "GE": "100 caucasus caucasus", "AM": "100 caucasus caucasus", "AZ": "100 caucasus azeri",
    # the Middle East and North Africa
    "TR": "93 turk turk; 7 levant levant", "IR": "100 persian iran", "IQ": "82 levant iraq; 18 persian kurd", "SY JO PS": "98 levant levant; 2 levant arab-christian", "LB": "62 levant lebanon; 32 levant arab-christian; 6 bantu plain", "IL": "58 levant secular; 14 west dati; 9 west haredi; 19 levant levant",
    "SA": "56 gulf saudi; 27 north-india indian-gulf; 12 nile arab-gulf; 5 filipino plain", "AE": "12 gulf khaleej; 58 south-india indian-gulf; 13 nile arab-gulf; 9 filipino plain; 8 west plain", "QA": "13 gulf khaleej; 58 bengal indian-gulf; 15 nile arab-gulf; 9 filipino plain; 5 west plain",
    "KW": "32 gulf khaleej; 40 south-india indian-gulf; 21 nile arab-gulf; 7 filipino plain", "BH": "47 gulf khaleej; 42 south-india indian-gulf; 6 nile arab-gulf; 5 filipino plain", "OM": "60 gulf oman; 36 bengal indian-gulf; 4 filipino plain", "YE": "100 yemen yemen",
    "EG": "91 nile egypt; 9 nile arab-christian", "SD": "100 sudan sudan", "LY": "94 maghreb libya; 6 sudan plain", "TN": "100 maghreb tunisia", "DZ": "100 maghreb algeria", "MA": "98 maghreb morocco; 2 west-africa plain", "EH": "70 sahara moor; 30 maghreb morocco", "MR": "68 sahara moor; 32 sahel senegal",
    # Africa south of the desert
    "SN GM": "100 sahel senegal", "ML BF NE TD": "100 sahel sahel", "GN SL": "100 west-africa senegal", "GW LR": "100 west-africa guinea-coast", "CI GH TG BJ": "100 west-africa guinea-coast", "NG": "100 west-africa south-nigeria", "CM": "80 west-africa congo; 20 sahel sahel", "CV": "100 mixed-latin sunny", "ST GQ GA": "98 west-africa congo; 2 south plain",
    "CF CG CD": "100 bantu congo", "AO": "98 bantu congo; 2 south plain", "UG RW BI": "100 bantu chitenge", "KE": "97 bantu east-africa; 2 horn somali; 1 punjabi plain", "TZ": "99 bantu tanzania; 1 north-india plain", "MW ZM MZ ZW": "99 bantu chitenge; 1 isles plain", "SS": "100 nilote south-sudan",
    "ET ER": "100 horn ethiopia", "SO DJ": "100 horn somali",
    "ZA": "81 south-africa south-africa; 9 coloured plain; 7 isles plain; 3 south-india plain", "LS": "100 south-africa sotho", "SZ BW": "97 south-africa south-africa; 3 isles plain", "NA": "90 bantu south-africa; 10 isles plain", "MG": "100 malagasy madagascar", "KM YT": "100 bantu comoros", "MU": "66 north-india asian-west; 30 caribbean plain; 4 han-south plain", "SC": "90 mixed-latin sunny; 10 south-india plain", "RE": "60 mixed-latin sunny; 25 south-india plain; 15 west plain", "IO": "100 isles plain",
    # South and inner Asia
    "IN": "82 north-india north-india; 15 north-india india-muslim; 3 punjabi sikh", "PK": "100 punjabi pakistan", "BD": "91 bengal bangladesh; 9 bengal east-india", "NP": "100 nepal nepal", "BT": "72 tibetan bhutan; 28 nepal nepal", "LK": "78 south-india ceylon; 13 south-india tamil; 9 south-india malay", "MV": "80 maldivian maldives; 20 bengal indian-gulf", "AF": "100 pathan pathan",
    "KZ": "76 kazakh kazakh; 18 slav plain; 6 uzbek uzbek", "KG": "80 kazakh kyrgyz; 14 uzbek uzbek; 6 slav plain", "UZ": "95 uzbek uzbek; 5 slav plain", "TJ": "100 tajik tajik", "TM": "100 uzbek turkmen", "MN": "100 mongol mongolia",
    # East and South-east Asia
    "CN": "99 han-north china; 1 han-north hui", "HK": "93 han-south sober; 4 filipino plain; 3 west plain", "MO": "94 han-south sober; 6 filipino plain", "TW": "98 han-south sober; 2 viet plain", "JP": "98 japanese sober; 2 viet plain", "KR": "97 korean sober; 3 viet plain", "KP": "100 korean sober",
    "VN": "100 viet viet", "TH": "97 thai thai; 3 burmese burma", "LA": "100 thai lao", "KH": "97 khmer khmer; 3 han-south plain", "MM": "100 burmese burma", "MY": "57 malay malay; 24 han-south plain; 7 south-india asian-west; 12 malay plain", "SG": "72 han-south plain; 13 malay malay; 10 south-india asian-west; 5 west plain", "BN": "78 malay malay; 12 han-south plain; 10 bengal indian-gulf",
    "ID": "88 malay java; 9 malay sunny; 3 han-south plain", "PH": "94 filipino philippine; 5 malay malay; 1 han-south plain", "TL": "100 malay sunny", "CX": "65 han-south plain; 20 malay malay; 15 isles plain", "CC": "80 malay malay; 20 isles plain",
    # the Americas
    "US": "58 west american; 19 mestizo american; 12 afro-american american; 6 han-south plain; 5 north-india plain", "CA": "69 west plain; 9 han-south plain; 8 punjabi asian-west; 5 caribbean plain; 5 native plain; 4 levant muslim-west", "PM": "100 west plain", "BM": "58 caribbean sunny; 42 isles plain",
    "MX": "82 mestizo norteno; 10 latin plain; 8 maya norteno", "GT": "60 mestizo norteno; 40 maya maya", "BZ": "56 mestizo straw; 31 caribbean sunny; 10 maya straw; 3 west straw", "HN NI SV": "96 mestizo norteno; 4 caribbean sunny", "CR": "88 latin straw; 12 mestizo straw", "PA": "68 mestizo straw; 16 caribbean sunny; 12 maya maya; 4 latin plain",
    "CU": "62 latin sunny; 38 mixed-latin sunny", "DO": "78 mixed-latin sunny; 14 latin sunny; 8 caribbean sunny", "PR": "62 latin sunny; 38 mixed-latin sunny", "HT": "100 caribbean sunny", "JM BB BS AG DM GD KN LC VC AI MS TC VG VI SX MF": "93 caribbean sunny; 5 mixed-latin sunny; 2 west plain", "KY": "62 caribbean sunny; 38 west plain", "GP MQ": "88 caribbean sunny; 12 west plain", "BL": "92 west plain; 8 caribbean sunny",
    "AW CW BQ": "62 mixed-latin sunny; 22 caribbean sunny; 16 west plain", "TT": "40 caribbean sunny; 38 south-india sunny; 22 mixed-latin sunny", "GY SR": "36 south-india sunny; 36 caribbean sunny; 20 mixed-latin sunny; 8 native straw", "GF": "62 caribbean sunny; 20 mixed-latin sunny; 18 west plain",
    "CO": "82 mestizo straw; 11 caribbean sunny; 7 latin plain", "VE": "62 mestizo straw; 34 latin sunny; 4 caribbean sunny", "EC": "88 mestizo straw; 5 andean ecuador; 7 caribbean sunny", "PE": "94 mestizo plain; 4 caribbean plain; 2 han-south plain", "BO": "72 mestizo straw; 22 andean plain; 6 latin plain", "CL": "78 latin plain; 22 mestizo plain", "AR": "82 latin pampas; 18 mestizo pampas", "UY": "93 latin pampas; 7 mixed-latin pampas", "PY": "92 mestizo straw; 8 latin plain",
    "BR": "44 latin sunny; 45 mixed-latin sunny; 11 caribbean sunny",
    # Oceania
    "AU": "76 isles plain; 10 han-south plain; 6 north-india plain; 3 aboriginal plain; 5 south plain", "NZ": "64 isles plain; 16 polynesian plain; 9 han-south plain; 6 north-india asian-west; 5 polynesian sunny", "PG SB VU": "100 papuan melanesia", "NC": "42 papuan melanesia; 28 west plain; 30 polynesian sunny", "FJ": "62 fijian fiji; 35 north-india sunny; 3 isles plain",
    "WS TO AS TV TK WF": "100 polynesian samoa", "PF CK NU": "88 polynesian sunny; 12 west plain", "KI MH FM NR PW": "100 micronesian sunny", "GU MP": "50 micronesian sunny; 34 filipino plain; 16 west plain", "AQ": "88 west plain; 12 han-north plain",
}
WAYS["turk-light"] = dict(f="modest 5 14", hf="hijab 5 7, headscarf 1 18", hm="cap 2 12, skullcap 0 2", bright=.36)

# parts of countries that are not like the rest, by the region code the map gives. Several codes may share a line
REGIONS = {
    # India's states
    "IN-PB": "60 punjabi sikh; 38 punjabi north-india; 2 punjabi india-muslim", "IN-CH IN-HR IN-HP": "88 punjabi north-india; 6 punjabi sikh; 6 punjabi india-muslim", "IN-DL": "81 north-india north-india; 13 north-india india-muslim; 6 punjabi sikh",
    "IN-UP IN-BR IN-UT IN-UK": "82 north-india north-india; 18 north-india india-muslim", "IN-RJ IN-MP IN-CT IN-CG": "91 north-india north-india; 9 north-india india-muslim", "IN-GJ IN-MH IN-DD IN-DN IN-DH": "87 north-india west-india; 13 north-india india-muslim", "IN-GA": "68 south-india west-india; 26 south-india sunny; 6 south-india india-muslim",
    "IN-WB": "73 bengal east-india; 27 bengal india-muslim", "IN-OR IN-OD IN-JH": "92 bengal east-india; 8 bengal india-muslim", "IN-TN IN-PY IN-AP IN-TG IN-TS IN-KA": "89 south-india south-india; 11 south-india india-muslim", "IN-KL": "73 south-india south-india; 27 south-india india-muslim", "IN-LD": "100 south-india maldives", "IN-AN": "92 south-india south-india; 8 bengal india-muslim",
    "IN-AS IN-TR": "68 bengal assam; 32 bengal india-muslim", "IN-NL IN-MZ IN-AR IN-ML IN-MN IN-SK": "88 naga naga; 12 bengal assam", "IN-JK": "76 pathan kashmir; 24 punjabi north-india", "IN-LA": "52 tibetan tibet; 48 pathan kashmir",
    "PK-KP PK-BA PK-TA": "100 pathan pathan", "PK-SD PK-SB": "100 north-india pakistan", "PK-GB PK-JK PK-AJK": "100 pathan kashmir",
    "LK-4 LK-41 LK-42 LK-43 LK-44 LK-45": "88 south-india tamil; 12 south-india malay", "NP-P1 NP-P2": "70 nepal nepal; 30 north-india north-india",
    # China's
    "CN-XZ": "84 tibetan tibet; 16 han-north china", "CN-QH": "55 han-north china; 25 tibetan tibet; 20 han-north hui", "CN-XJ": "50 uzbek uyghur; 42 han-north china; 8 kazakh kazakh", "CN-NM": "82 han-north china; 18 mongol plain", "CN-NX CN-GS": "78 han-north china; 22 han-north hui",
    "CN-GD CN-GX CN-HI CN-FJ CN-YN CN-GZ CN-SC CN-CQ CN-HN CN-JX CN-ZJ": "100 han-south china",
    # Indonesia's, the Philippines', Thailand's and Malaysia's
    "ID-BA": "86 malay bali; 14 malay java", "ID-AC ID-SB": "100 malay aceh", "ID-NT ID-SA": "90 malay sunny; 10 malay java", "ID-SU ID-KB ID-KT ID-MA": "48 malay java; 50 malay sunny; 2 han-south plain", "ID-PA ID-PB ID-PP ID-PS ID-PT ID-PE ID-PD": "62 papuan melanesia; 38 malay java", "ID-JK": "86 malay java; 8 malay sunny; 6 han-south plain",
    "PH-14 PH-LAS PH-SLU PH-TAW PH-MAG PH-MGS PH-MGN": "88 malay malay; 12 filipino philippine", "TH-94 TH-95 TH-96": "84 malay malay; 16 thai thai",
    "MY-02 MY-03 MY-11 MY-09": "92 malay malay; 6 han-south plain; 2 south-india asian-west", "MY-07": "44 malay malay; 45 han-south plain; 11 south-india asian-west", "MY-14 MY-10": "48 malay malay; 40 han-south plain; 12 south-india asian-west", "MY-12": "42 malay malay; 48 malay plain; 10 han-south plain", "MY-13": "26 malay malay; 50 malay plain; 24 han-south plain", "VN-54": "100 viet viet",
    # Russia's
    "RU-SA": "54 mongol plain; 46 slav plain", "RU-BU RU-AL": "66 slav old-europe; 34 mongol plain", "RU-TY RU-KL": "84 mongol plain; 16 slav plain", "RU-CE RU-IN": "100 caucasus aceh-less", "RU-DA": "100 caucasus dagestan", "RU-KB RU-KC RU-SE RU-AD": "76 caucasus azeri; 24 slav old-europe", "RU-TA RU-BA": "52 slav old-europe; 48 uzbek kazakh", "RU-CHU RU-YAN RU-NEN RU-KAM RU-MAG": "82 slav plain; 18 inuit plain",
    # Africa's
    "ZA-WC": "41 coloured plain; 40 south-africa south-africa; 18 isles plain; 1 south-india asian-west", "ZA-NC": "42 coloured plain; 50 south-africa south-africa; 8 isles plain", "ZA-KZN ZA-NL": "87 south-africa south-africa; 9 south-india asian-west; 4 isles plain", "ZA-GP ZA-GT": "83 south-africa south-africa; 10 isles plain; 4 coloured plain; 3 south-india asian-west",
    "KE-28 KE-14 KE-21 KE-19 KE-40": "66 bantu swahili; 34 bantu east-africa", "KE-24 KE-46 KE-7 KE-07 KE-9 KE-09": "96 horn somali; 4 bantu east-africa", "KE-10 KE-33 KE-37": "56 nilote maasai; 44 bantu east-africa", "KE-43 KE-25": "70 nilote maasai; 30 bantu east-africa",
    "TZ-06 TZ-07 TZ-10 TZ-11 TZ-15": "100 bantu swahili", "TZ-01 TZ-26": "38 nilote maasai; 62 bantu tanzania", "ET-SO": "100 horn somali", "ET-AF": "100 horn somali",
    "ML-6 ML-7 ML-8 ML-TOM NE-1": "50 sahara touareg; 50 sahel sahel", "GH-NP GH-UE GH-UW GH-NE GH-SV": "100 sahel sahel", "CM-EN CM-NO CM-AD": "100 sahel sahel", "TG-S TG-K BJ-AL BJ-BO BJ-AK BJ-DO": "100 sahel sahel", "CI-SV CI-DN CI-WR CI-ZZ": "100 west-africa sahel",
    "EG-LX EG-KN EG-ASN EG-SHG EG-GH": "88 sudan-light egypt; 12 sudan-light arab-christian", "DZ-11 DZ-33 DZ-01 DZ-37 DZ-08 DZ-56 DZ-54 DZ-50": "60 sahara touareg; 40 maghreb algeria",
    # the Middle East's
    "IQ-AR IQ-DA IQ-SU IQ-HA": "88 persian kurd; 12 levant iraq", "TR-21 TR-27 TR-30 TR-47 TR-56 TR-63 TR-65 TR-72 TR-73": "72 turk kurdish-turk; 28 levant levant", "IR-25 IR-09": "100 persian iran-pious", "SA-02 SA-03": "42 gulf saudi; 22 malay arab-gulf; 22 north-india indian-gulf; 14 nile arab-gulf",
    # the Americas'
    "MX-OAX MX-CHP": "50 maya mexico-maya; 50 mestizo norteno", "MX-YUC MX-CAM MX-ROO": "58 maya straw; 42 mestizo straw", "MX-CHH MX-SON MX-SIN MX-NLE MX-COA MX-DUR MX-BCN": "72 mestizo norteno; 28 latin norteno",
    "GT-07 GT-SO GT-08 GT-TO GT-14 GT-QC GT-16 GT-AV GT-04 GT-CM": "90 maya maya; 10 mestizo norteno", "GT-13 GT-HU GT-09 GT-QZ GT-15 GT-BV GT-03 GT-SA": "58 maya maya; 42 mestizo norteno", "GT-01 GT-GU": "84 mestizo plain; 16 maya maya",
    "CO-CHO": "84 caribbean sunny; 16 maya sunny", "CO-BOL CO-ATL CO-MAG CO-SUC CO-COR CO-SAP": "54 mixed-latin sunny; 26 caribbean sunny; 20 mestizo straw", "CO-LAG": "46 maya abya; 54 mixed-latin sunny", "EC-E": "64 caribbean sunny; 36 mestizo straw", "HN-IB NI-AN NI-AS": "60 caribbean sunny; 40 mestizo straw", "PA-NB PA-KY": "100 maya maya",
    "BR-RS BR-SC BR-PR": "77 latin pampas; 19 mixed-latin plain; 4 caribbean plain", "BR-SP": "58 latin plain; 33 mixed-latin plain; 8 caribbean plain; 1 japanese plain", "BR-BA BR-MA": "22 latin sunny; 57 mixed-latin sunny; 21 caribbean sunny", "BR-AM BR-PA BR-AC BR-RR BR-AP BR-RO": "22 latin sunny; 62 mestizo straw; 10 mixed-latin sunny; 6 native sunny", "BR-RJ": "42 latin sunny; 41 mixed-latin sunny; 17 caribbean sunny",
    "BR-CE BR-RN BR-PB BR-PE BR-AL BR-SE BR-PI": "31 latin straw; 60 mixed-latin straw; 9 caribbean sunny", "CA-NU": "86 inuit plain; 14 west plain", "CA-NT": "50 native plain; 44 west plain; 6 filipino plain", "CA-YT": "76 west plain; 24 native plain", "CA-SK CA-MB": "72 west american; 16 native plain; 12 filipino plain", "CA-NL CA-NS CA-NB CA-PE": "91 isles plain; 4 native plain; 5 north-india plain", "CA-QC": "83 west plain; 6 caribbean plain; 6 maghreb muslim-west; 5 han-south plain",
    "AU-NT": "62 isles plain; 28 aboriginal plain; 10 han-south plain", "AU-TAS": "90 isles plain; 5 aboriginal plain; 5 han-south plain",
}
WAYS["aceh-less"] = dict(f="modest 62 74", hf="headscarf 52 58, hijab 32 34", hm="skullcap 9 20, cap 6 9", bright=.36)
WAYS["dagestan"] = dict(f="modest 30 48", hf="hijab 32 28, headscarf 12 46", hm="skullcap 5 14, cap 8 12", bright=.34)
WAYS["kurdish-turk"] = dict(f="modest 36 54", hf="hijab 34 28, headscarf 20 58", hm="cap 4 14, keffiyeh 2 10", bright=.42)
WAYS["mexico-maya"] = dict(f="sarong 24 54", hm="cap 14 13, cowboy 6 28", bright=.76)
WAYS["abya"] = dict(f="kaftan 26 72", hm="cap 13 11, straw 6 22", bright=.80)  # the Wayuu manta
LOOKS["sudan-light"] = (4.9, 1.0, (86, 13, 1, 0, 0, 0), (12, 34, 44, 10), (34, 0, 66), 168, 157)

# the United States by state, 2020: white, black, latin, Asian and Pacific, native, in the hundred
STATES = {k: tuple(float(v) for v in r) for k, *r in (q.split() for q in """
AL 63 26 6 2 1, AK 58 3 7 10 18, AZ 53 5 32 4 5, AR 69 15 9 3 1, CA 35 5 40 16 1, CO 65 4 22 4 1, CT 63 11 18 5 0, DE 59 22 11 5 0, DC 38 41 11 6 0, FL 52 15 27 4 0, GA 50 31 11 5 0,
HI 22 2 11 62 0, ID 79 1 14 2 2, IL 58 14 19 7 0, IN 76 10 9 3 0, IA 83 4 7 3 0, KS 72 6 14 4 1, KY 82 8 5 2 0, LA 56 31 7 2 1, ME 91 2 2 2 1, MD 47 29 12 8 0, MA 68 7 13 8 0,
MI 72 14 6 4 1, MN 76 7 6 6 1, MS 55 37 4 1 1, MO 76 11 5 3 0, MT 84 1 4 1 7, NE 76 5 13 3 1, NV 46 10 30 11 1, NH 88 2 5 3 0, NJ 52 13 22 11 0, NM 36 2 49 2 10, NY 52 14 20 11 0,
NC 60 20 11 4 1, ND 82 4 5 2 6, OH 76 13 5 3 0, OK 61 8 13 3 11, OR 72 2 15 6 1, PA 73 11 9 4 0, RI 68 6 18 4 0, SC 62 25 7 2 0, SD 80 2 5 2 9, TN 71 16 8 2 0, TX 40 12 40 6 0,
UT 76 1 16 4 1, VT 90 2 3 2 0, VA 59 18 11 8 0, WA 64 4 14 12 1, WV 90 4 2 1 0, WI 79 6 8 3 1, WY 82 1 11 1 3""".replace("\n", " ").split(",") if q.strip())}
WEST = set("MT WY ID CO UT NV AZ NM TX OK KS NE SD ND".split())  # where a cowboy hat is somebody's own

# cities whose streets are not like the country round them: latitude, longitude, kilometres it reaches, who lives there
CITIES = {
    "Boudhanath": (27.7215, 85.3620, .7, "52 nepal nepal; 48 tibetan tibet"),
    "London": (51.51, -.12, 24, "54 isles plain; 15 north-india asian-west; 14 west-africa plain; 6 levant muslim-west; 6 slav plain; 5 han-south plain"),
    "Southall": (51.506, -.377, 2.5, "68 punjabi asian-home; 14 isles plain; 10 horn muslim-west; 8 north-india india-muslim"), "Whitechapel": (51.518, -.062, 1.6, "42 isles plain; 40 bengal bengal-london; 8 west-africa plain; 10 han-south plain"),
    "Birmingham": (52.48, -1.9, 12, "50 isles plain; 32 punjabi asian-home; 11 caribbean plain; 7 levant muslim-west"), "Leicester": (52.63, -1.13, 7, "46 isles plain; 44 north-india asian-home; 10 horn muslim-west"), "Bradford": (53.79, -1.75, 7, "60 isles plain; 34 punjabi asian-home; 6 slav plain"), "Manchester": (53.48, -2.24, 9, "62 isles plain; 19 punjabi asian-west; 12 west-africa plain; 7 han-south plain"),
    "Paris": (48.86, 2.34, 20, "68 west sober; 14 west-africa plain; 13 maghreb muslim-west; 5 han-south plain"), "Marseille": (43.3, 5.38, 12, "66 south plain; 24 maghreb muslim-west; 10 west-africa comoros-west"), "Lyon": (45.76, 4.84, 9, "78 west plain; 14 maghreb muslim-west; 8 west-africa plain"),
    "Brussels": (50.85, 4.35, 10, "58 west plain; 23 maghreb muslim-west; 10 bantu plain; 9 turk muslim-west"), "Amsterdam": (52.37, 4.9, 9, "62 west plain; 16 maghreb muslim-west; 14 caribbean plain; 8 malay plain"), "Rotterdam": (51.92, 4.48, 9, "56 west plain; 20 turk muslim-west; 16 caribbean plain; 8 malay plain"),
    "Berlin": (52.52, 13.4, 17, "76 west plain; 15 turk muslim-west; 4 bantu plain; 5 viet plain"), "Frankfurt": (50.11, 8.68, 10, "66 west plain; 20 turk muslim-west; 7 bantu plain; 7 north-india plain"), "Cologne": (50.94, 6.96, 10, "78 west plain; 18 turk muslim-west; 4 bantu plain"), "Vienna": (48.21, 16.37, 12, "72 west plain; 13 balkan plain; 12 turk muslim-west; 3 han-south plain"),
    "Stockholm": (59.33, 18.07, 14, "76 nordic sober; 14 levant muslim-west; 6 horn muslim-west; 4 han-south plain"), "Malmo": (55.6, 13.0, 7, "68 nordic plain; 24 levant muslim-west; 8 balkan plain"), "Oslo": (59.91, 10.75, 9, "74 nordic plain; 14 punjabi muslim-west; 7 horn muslim-west; 5 slav plain"), "Copenhagen": (55.68, 12.57, 11, "82 nordic sober; 14 levant muslim-west; 4 han-south plain"),
    "Madrid": (40.42, -3.7, 13, "78 south plain; 16 mestizo plain; 4 maghreb muslim-west; 2 west-africa plain"), "Barcelona": (41.39, 2.17, 10, "76 south plain; 13 mestizo plain; 5 punjabi asian-west; 6 maghreb muslim-west"), "Lisbon": (38.72, -9.14, 11, "82 south plain; 8 mixed-latin plain; 6 bantu plain; 4 nepal plain"), "Milan": (45.46, 9.19, 9, "80 south sober; 6 nile muslim-west; 6 filipino plain; 5 mestizo plain; 3 west-africa plain"),
    "Moscow": (55.75, 37.62, 24, "86 slav sober; 8 uzbek kazakh; 6 caucasus kazakh"), "Kazan": (55.8, 49.1, 12, "49 slav plain; 51 uzbek kazakh"),
    "New York": (40.73, -73.93, 24, "33 west plain; 27 mixed-latin plain; 21 afro-american plain; 11 han-south plain; 8 north-india asian-west"), "Los Angeles": (34.05, -118.24, 45, "29 west plain; 47 mestizo plain; 8 afro-american plain; 16 filipino plain"), "Chicago": (41.85, -87.68, 20, "34 west plain; 29 mestizo plain; 29 afro-american plain; 8 north-india plain"),
    "Houston": (29.76, -95.37, 30, "26 west american; 44 mestizo american; 22 afro-american american; 8 viet plain"), "Miami": (25.77, -80.2, 18, "14 west sunny; 48 latin sunny; 22 mixed-latin sunny; 16 caribbean sunny"), "Atlanta": (33.75, -84.39, 14, "40 west plain; 47 afro-american plain; 6 mestizo plain; 7 north-india plain"), "Washington": (38.9, -77.03, 10, "40 west plain; 42 afro-american plain; 11 mestizo plain; 7 han-south plain"),
    "Philadelphia": (39.95, -75.16, 12, "35 west plain; 40 afro-american plain; 16 mixed-latin plain; 9 han-south plain"), "Detroit": (42.35, -83.06, 13, "13 west plain; 78 afro-american plain; 9 mestizo plain"), "Baltimore": (39.29, -76.61, 9, "29 west plain; 60 afro-american plain; 11 mestizo plain"), "New Orleans": (29.96, -90.07, 11, "33 west sunny; 57 afro-american sunny; 10 mestizo plain"), "Memphis": (35.15, -90.05, 13, "27 west plain; 64 afro-american plain; 9 mestizo plain"),
    "San Francisco": (37.77, -122.43, 9, "42 west plain; 36 han-south plain; 16 mestizo plain; 6 afro-american plain"), "Oakland": (37.8, -122.25, 7, "31 west plain; 28 mestizo plain; 22 afro-american plain; 19 han-south plain"), "San Jose": (37.34, -121.89, 14, "26 west plain; 31 mestizo plain; 24 viet plain; 19 south-india asian-west"), "Seattle": (47.61, -122.33, 10, "64 west plain; 20 han-south plain; 8 mestizo plain; 8 horn plain"), "Honolulu": (21.31, -157.86, 11, "21 west sunny; 50 japanese sunny; 29 polynesian sunny"),
    "Toronto": (43.68, -79.4, 24, "46 west plain; 16 south-india asian-west; 18 han-south plain; 11 caribbean plain; 9 filipino plain"), "Vancouver": (49.25, -123.1, 14, "45 west plain; 36 han-south plain; 11 punjabi asian-west; 8 filipino plain"), "Surrey": (49.13, -122.85, 8, "34 west plain; 42 punjabi asian-home; 24 han-south plain"), "Montreal": (45.51, -73.57, 13, "66 west plain; 12 caribbean plain; 12 maghreb muslim-west; 5 mestizo plain; 5 han-south plain"),
    "Mexico City": (19.42, -99.13, 26, "84 mestizo plain; 11 latin plain; 5 maya plain"), "Sao Paulo": (-23.55, -46.63, 26, "54 latin plain; 33 mixed-latin plain; 10 caribbean plain; 3 japanese plain"), "Rio": (-22.93, -43.3, 24, "45 latin sunny; 38 mixed-latin sunny; 17 caribbean sunny"), "Salvador": (-12.97, -38.48, 14, "16 latin sunny; 48 mixed-latin sunny; 36 caribbean sunny"),
    "Buenos Aires": (-34.61, -58.42, 18, "88 latin sober; 12 mestizo plain"), "La Paz": (-16.5, -68.13, 12, "68 andean aymara; 28 mestizo plain; 4 latin plain"),
    "Sydney": (-33.87, 151.15, 26, "60 isles plain; 19 han-south plain; 11 north-india asian-west; 6 levant muslim-west; 4 polynesian plain"), "Melbourne": (-37.82, 144.96, 24, "63 isles plain; 16 han-south plain; 12 north-india asian-west; 9 south plain"), "Auckland": (-36.86, 174.77, 20, "46 isles plain; 19 han-south plain; 13 north-india asian-west; 22 polynesian plain"),
    "Johannesburg": (-26.2, 28.05, 18, "81 south-africa plain; 10 isles plain; 5 coloured plain; 4 south-india asian-west"), "Durban": (-29.86, 31.02, 11, "66 south-africa plain; 26 south-india asian-west; 6 isles plain; 2 coloured plain"), "Cape Town": (-33.93, 18.45, 22, "40 coloured plain; 41 south-africa plain; 18 isles plain; 1 south-india asian-west"),
    "Nairobi": (-1.29, 36.82, 14, "92 bantu nairobi; 4 horn somali; 4 north-india plain"), "Zanzibar": (-6.16, 39.2, 8, "97 bantu swahili; 3 north-india india-muslim"), "Mombasa": (-4.05, 39.67, 9, "62 bantu swahili; 34 bantu nairobi; 4 north-india asian-west"), "Dar es Salaam": (-6.8, 39.28, 14, "94 bantu tanzania; 3 north-india asian-west; 3 bantu swahili"),
    "Mumbai": (19.05, 72.87, 22, "76 north-india west-india; 20 north-india india-muslim; 4 south-india plain"), "Hyderabad": (17.39, 78.47, 14, "68 south-india south-india; 32 south-india india-muslim"), "Old Delhi": (28.656, 77.23, 2, "42 north-india north-india; 54 north-india india-muslim; 4 punjabi sikh"), "Srinagar": (34.09, 74.8, 10, "97 pathan kashmir; 3 punjabi north-india"), "Leh": (34.16, 77.58, 9, "78 tibetan tibet; 14 pathan kashmir; 8 north-india plain"),
    "Karachi": (24.86, 67.02, 22, "78 north-india pakistan; 18 pathan pathan; 4 north-india east-india"), "Kabul": (34.53, 69.17, 14, "72 pathan pathan; 28 kazakh kabul"), "Lhasa": (29.65, 91.12, 8, "66 tibetan tibet; 34 han-north china"), "Urumqi": (43.82, 87.6, 14, "76 han-north china; 24 uzbek uyghur"), "Kashgar": (39.47, 75.99, 14, "88 uzbek uyghur; 12 han-north china"),
    "Hong Kong": (22.3, 114.17, 9, "91 han-south sober; 4 filipino plain; 3 west plain; 2 north-india plain"), "Kuala Lumpur": (3.14, 101.69, 12, "46 malay malay; 38 han-south plain; 11 south-india asian-west; 5 bengal indian-gulf"), "Bangkok": (13.75, 100.52, 17, "94 thai plain; 4 burmese plain; 2 north-india plain"), "Jakarta": (-6.2, 106.83, 20, "84 malay java; 9 malay plain; 7 han-south plain"),
    "Tel Aviv": (32.08, 34.78, 7, "90 levant secular; 7 west dati; 3 horn plain"), "Jerusalem": (31.78, 35.22, 6, "27 levant secular; 19 west dati; 22 west haredi; 32 levant levant"), "Old Jerusalem": (31.7785, 35.2335, .55, "68 levant levant; 12 west dati; 12 west haredi; 8 levant secular"), "Istanbul": (41.03, 28.97, 28, "93 turk istanbul; 5 levant levant; 2 uzbek kazakh"), "Izmir": (38.42, 27.14, 14, "100 turk izmir"),
    "Beirut": (33.89, 35.5, 8, "58 levant lebanon; 36 levant arab-christian; 6 horn plain"), "Bethlehem": (31.705, 35.205, 3, "72 levant levant; 28 levant arab-christian"), "Baku": (40.4, 49.87, 12, "98 caucasus azeri; 2 slav plain"), "Almaty": (43.24, 76.92, 14, "66 kazakh plain; 28 slav plain; 6 uzbek uzbek"), "Bishkek": (42.87, 74.59, 10, "76 kazakh kyrgyz; 18 slav plain; 6 uzbek uzbek"), "Tashkent": (41.3, 69.25, 14, "88 uzbek tashkent; 12 slav plain"),
    "Addis Ababa": (9.02, 38.75, 13, "100 horn ethiopia"), "Kampala": (.32, 32.58, 11, "98 bantu nairobi; 2 north-india asian-west"), "Santa Cruz": (-17.78, -63.18, 14, "78 mestizo straw; 16 latin plain; 6 andean aymara"), "Otavalo": (.23, -78.26, 8, "58 andean ecuador; 42 mestizo plain"), "San Cristobal": (16.737, -92.637, 6, "52 maya mexico-maya; 48 mestizo plain"),
}
WAYS["asian-home"] = dict(f="salwar 34 34, sari 3 3, abaya 3 3", m="kurta 4 4", hf="dupatta 20 20, hijab 16 16, niqab 1 1", hm="turban 17 17, skullcap 6 6, cap 6 6", bright=.58)
WAYS["bengal-london"] = dict(f="abaya 32 32, salwar 16 16, modest 16 16", m="robe 8 8", hf="hijab 62 62, niqab 6 6", hm="skullcap 17 17", bright=.36)
WAYS["comoros-west"] = dict(f="wrapper 10 10, modest 12 12", hf="hijab 22 22, headwrap 12 12", hm="skullcap 7 7, cap 10 10", bright=.60)
WAYS["nairobi"] = dict(f="wrapper 2 2", hf="headwrap 5 5, hijab 3 3", hm="cap 8 8", bright=.52)
WAYS["kabul"] = dict(f="salwar 58 62, abaya 34 28", m="salwar 64 84", hf="hijab 68 72, niqab 14 14, dupatta 16 14", hm="skullcap 11 18, cap 4 4", bright=.40)
WAYS["istanbul"] = dict(f="modest 22 22", hf="hijab 27 27, headscarf 5 5, niqab 2 2", hm="cap 3 3, skullcap 1 1", bright=.32)
WAYS["izmir"] = dict(f="modest 9 9", hf="hijab 13 13, headscarf 5 5", hm="cap 4 4", bright=.42)
WAYS["tashkent"] = dict(f="modest 12 12, kaftan 3 3", hf="headscarf 5 5, hijab 9 9", hm="skullcap 3 3, cap 5 5", bright=.46)

# ------------------------------------------------------------------------------------------------ countries in figures
# usual height of men and of women, cm; share under fifteen and over sixty-four; men for every hundred women of working age; share very heavy. 0 is not known
FIGURES = {k: tuple(int(v) for v in r) for k, *r in (q.split() for q in """
AD 176 163 12 20 105 26, AE 170 159 16 2 247 32, AF 165 155 40 3 103 6, AG 173 161 22 10 87 19, AI 173 161 21 12 83 0, AL 173 162 18 15 97 22, AM 172 158 18 15 99 20,
AO 167 157 47 2 93 8, AR 175 159 23 13 101 28, AS 176 165 25 9 97 0, AT 177 165 14 21 100 20, AU 179 166 18 17 101 29, AW 169 157 17 17 93 0, AZ 170 158 22 9 100 20,
BA 181 166 13 19 101 18, BB 176 165 17 16 97 23, BD 164 151 25 8 95 4, BE 182 165 17 20 102 22, BF 169 160 42 3 93 6, BG 178 165 14 21 104 25, BH 168 157 18 4 168 30,
BI 167 154 42 3 98 5, BJ 167 156 45 2 94 10, BL 180 165 14 23 117 0, BM 173 161 16 23 101 0, BN 165 154 22 8 91 14, BO 167 154 28 7 102 20, BR 174 161 20 11 98 22,
BS 173 161 21 9 86 32, BT 165 154 23 7 108 6, BW 172 161 29 6 91 19, BY 178 166 16 18 96 24, BZ 169 157 28 6 96 24, CA 178 164 16 21 101 29, CC 168 156 21 17 100 0,
CD 167 155 46 2 100 7, CF 167 158 38 4 97 8, CG 167 158 38 4 101 10, CH 178 163 15 20 102 20, CI 167 156 36 3 102 10, CK 175 163 18 16 106 56, CL 172 159 19 14 100 28,
CM 168 159 42 3 98 11, CN 172 160 16 14 106 6, CO 169 157 22 11 96 22, CR 169 156 19 11 102 26, CU 172 158 16 17 101 25, CV 173 162 26 6 96 12, CW 173 161 19 18 98 0,
CX 173 160 17 13 100 0, CY 175 162 16 14 111 22, CZ 180 168 16 20 105 26, DE 180 166 14 24 103 22, DJ 167 156 28 4 77 14, DK 181 167 16 21 103 20, DM 176 164 21 14 104 28,
DO 173 159 26 8 103 28, DZ 170 159 31 7 103 27, EC 167 154 27 9 97 20, EE 182 169 15 23 102 21, EG 167 157 34 6 106 32, EH 163 158 36 4 100 0, ER 168 156 36 4 97 5,
ES 177 163 13 21 100 24, ET 166 156 39 3 99 4, FI 180 166 16 24 103 22, FJ 174 162 25 9 105 30, FK 177 164 0 0 100 0, FM 169 156 27 6 94 46, FO 181 167 20 18 112 0,
FR 180 165 17 22 101 22, GA 168 159 35 4 111 15, GB 177 164 17 19 102 28, GD 177 165 22 13 104 21, GE 174 163 21 17 95 22, GG 177 164 14 22 102 0, GH 169 158 37 4 93 11,
GI 177 163 20 18 102 0, GL 175 162 20 12 107 0, GM 165 161 38 4 97 10, GN 168 158 41 4 100 8, GQ 167 157 36 5 122 8, GR 177 165 14 24 100 25, GT 163 149 32 5 97 21,
GU 169 156 26 11 110 0, GW 168 158 42 3 93 10, GY 170 158 24 8 108 20, HK 174 159 13 22 81 0, HN 166 154 29 6 91 21, HR 181 166 14 23 100 24, HT 173 159 30 4 97 23,
HU 177 164 15 22 103 26, ID 164 153 24 8 100 7, IE 179 165 19 16 98 25, IL 177 162 28 12 104 26, IM 177 164 16 22 104 0, IN 165 153 24 7 107 4, IQ 170 159 35 4 101 30,
IR 174 160 23 7 104 26, IS 180 166 20 17 102 22, IT 178 165 12 24 97 20, JE 177 164 17 18 103 0, JM 175 163 24 10 97 25, JO 171 159 31 4 113 36, JP 171 158 12 30 101 4,
KE 170 158 36 3 100 7, KG 171 159 29 7 96 17, KH 163 153 29 5 95 4, KI 169 157 27 5 93 46, KM 166 156 33 5 92 8, KN 170 159 19 13 102 23, KP 172 159 20 11 100 7,
KR 175 162 11 19 107 5, KW 172 159 23 4 151 38, KY 175 163 17 17 96 0, KZ 171 160 28 10 96 21, LA 161 151 30 5 99 5, LB 174 162 19 10 102 32, LC 172 162 18 15 94 20,
LI 178 163 15 21 99 0, LK 166 155 23 12 95 5, LR 164 156 39 3 99 10, LS 166 156 32 5 100 17, LT 179 167 15 22 96 26, LU 178 164 17 16 105 23, LV 181 170 15 22 98 24,
LY 174 162 32 5 105 32, MA 170 158 26 8 99 26, MC 180 165 9 37 102 0, MD 175 163 15 15 94 19, ME 178 165 18 18 100 23, MF 172 162 25 11 92 0, MG 162 151 37 4 101 5,
MH 163 151 30 6 103 53, MK 178 160 16 16 103 22, ML 171 160 47 3 89 9, MM 165 154 24 7 97 6, MN 169 158 26 6 94 21, MO 174 159 14 16 87 0, MP 163 150 22 10 111 0,
MR 163 158 36 4 90 13, MS 173 161 16 8 98 0, MT 173 161 14 23 107 29, MU 170 157 15 14 99 11, MV 168 155 22 6 106 9, MW 162 154 38 4 96 6, MX 169 157 23 8 95 29,
MY 168 156 22 8 106 16, MZ 165 154 45 3 93 7, NA 167 159 34 4 95 17, NC 174 162 21 11 101 0, NE 168 158 50 3 95 6, NF 179 166 0 0 100 0, NG 166 156 40 3 101 9,
NI 167 154 25 6 95 24, NL 183 169 15 21 102 20, NO 180 166 16 19 105 23, NP 162 151 26 6 93 4, NR 168 154 30 4 97 61, NU 176 165 0 0 100 50, NZ 178 165 19 17 102 31,
OM 169 157 30 4 124 27, PA 168 155 25 10 102 23, PE 165 153 26 8 96 20, PF 177 165 20 11 106 0, PG 164 155 37 4 102 21, PH 163 150 30 6 102 6, PK 167 154 34 5 105 9,
PL 177 165 14 20 96 23, PM 178 164 13 25 97 0, PN 177 164 0 0 100 0, PR 172 159 12 25 92 0, PS 172 160 37 4 103 33, PT 173 163 13 22 97 21, PW 168 156 18 11 125 55,
PY 173 160 22 9 101 20, QA 170 159 13 2 429 35, RO 175 163 15 23 100 22, RS 181 168 14 20 101 22, RU 176 165 16 18 95 23, RW 163 155 37 3 95 6, SA 168 156 23 4 142 35,
SB 164 154 31 5 105 22, SC 174 162 18 10 114 14, SD 167 156 40 3 99 7, SE 180 166 17 21 105 21, SG 173 160 15 14 101 6, SH 177 164 14 19 99 0, SI 180 166 14 23 109 20,
SJ 180 166 0 0 100 0, SK 180 167 15 18 98 20, SL 164 157 40 2 96 9, SM 178 165 14 22 94 0, SN 173 163 41 3 94 9, SO 167 156 41 3 104 8, SR 173 161 22 8 100 26,
SS 167 156 42 3 103 7, ST 167 159 36 3 99 12, SV 170 155 25 8 90 25, SX 172 162 18 15 98 0, SY 170 159 33 4 99 28, SZ 168 159 32 4 87 16, TC 173 161 20 6 101 0,
TD 170 160 46 2 96 6, TG 168 158 39 4 96 8, TH 169 158 16 15 96 10, TJ 171 157 37 4 100 14, TK 175 162 0 0 100 0, TL 160 151 39 4 96 4, TM 172 162 24 7 99 19,
TN 174 160 24 10 97 27, TO 177 166 29 7 102 48, TR 174 160 22 10 103 32, TT 174 161 19 14 104 19, TV 170 158 29 8 102 52, TW 175 161 12 19 100 0, TZ 165 156 41 3 100 8,
UA 178 166 12 20 112 24, UG 166 157 47 2 90 5, US 177 164 18 18 100 36, UY 173 162 19 16 99 28, UZ 169 158 30 7 100 17, VA 178 165 0 0 100 0, VC 173 161 19 13 106 24,
VE 172 157 25 9 99 26, VG 173 161 17 12 89 0, VI 173 161 19 22 90 0, VN 164 154 23 8 102 2, VU 168 158 31 5 96 25, WF 174 162 20 13 105 0, WS 174 162 27 7 104 47,
XK 173 162 23 8 110 0, YE 160 154 34 3 103 17, ZA 167 158 27 8 98 28, ZM 167 156 42 3 100 8, ZW 169 158 38 4 92 16, AX 180 166 16 24 101 22, BQ 173 161 17 15 104 0, GF 172 161 31 7 98 0, GP 176 164 18 21 88 0, MQ 176 164 15 24 87 0, RE 171 158 22 13 94 0, YT 166 155 44 4 92 0""".replace("\n", " ").split(",") if q.strip())}

# women in the hundred among grown people out of doors by day, where it is far from half. A time-use survey of India's towns (2019)
# has 47 to 38 women in the hundred leave the house on a day against 88 men; the others are set beside it
WOMEN = {**{k: v for ks, v in {
    "AF": 12, "YE": 20, "PK": 20, "BD": 27, "IN": 32, "SA": 24, "QA": 20, "AE": 28, "KW": 28, "OM": 24, "BH": 30, "IQ": 30, "SD": 38, "EG": 36, "LY": 28, "DZ": 32, "JO": 36, "PS": 38, "SY": 40, "MA": 38, "TN": 42, "MR": 40,
    "IR": 43, "TR": 41, "MV": 38, "SO DJ": 42, "NE ML TD": 44, "TJ": 42, "AZ": 40, "LB": 45, "NP": 45, "LK": 43, "ET ER": 46, "XK AL": 44}.items() for k in ks.split()},
    "IN-KL": 42, "IN-TN": 40, "IN-GA": 42, "IN-NL": 48, "IN-MZ": 50, "IN-ML": 49, "IN-MH": 36, "IN-KA": 37, "IN-WB": 34, "IN-UP": 26, "IN-BR": 25, "IN-HR": 26, "IN-RJ": 27, "PK-KP": 11, "PK-BA": 9, "NG-KN": 32, "NG-SO": 28, "TR-21": 36, "IQ-SU": 36}

# ------------------------------------------------------------------------------------------------ the day
# when people get up, start work, eat at noon, how far they rest after it (0..1), stop work, eat at night, how far the evening is spent out of doors (0..1), go in
CLOCKS = {
    "north": (6.8, 8, 12, 0, 16.3, 17.8, .25, 22.5), "mid": (7, 8.6, 12.4, 0, 17.3, 18.8, .40, 23), "france": (7.3, 8.8, 12.6, .10, 18, 20, .50, 23.5), "east": (6.6, 8, 12.6, 0, 16.6, 18.6, .35, 22.6), "russia": (7.4, 9, 13, 0, 18.2, 19.6, .45, 23.5),
    "italy": (7.2, 8.6, 13.1, .40, 18.6, 20.4, .85, 24), "greece": (7.2, 8.6, 14, .50, 19, 21.6, .90, 25), "spain": (7.8, 9, 14.3, .50, 19.6, 21.6, 1, 25.2), "turk": (7.6, 9, 12.8, .05, 18.4, 19.5, .80, 24.3),
    "arab": (6.8, 8.3, 13.6, .50, 17, 20.6, 1, 24.6), "gulf": (6.2, 7.6, 13, .60, 17, 21, 1, 25.2), "iran": (6.8, 8, 13, .45, 17.6, 21, .95, 24.2), "kabul": (5.3, 8, 12.6, .15, 16.6, 19, .25, 21.2),
    "india": (6, 10, 13.3, .20, 18, 20.8, .90, 22.8), "nepal": (5, 9.3, 12.4, .05, 17.4, 19.4, .60, 21.6), "steppe": (7, 9, 13, .05, 18, 19.6, .45, 22.8), "china": (6.1, 8.5, 12, .25, 17.8, 18.3, .75, 22.8), "japan": (7, 9, 12.3, 0, 18.4, 19.3, .60, 24.3), "korea": (7.2, 9, 12.3, 0, 18.5, 19.3, .85, 25.2),
    "tropics": (5.3, 8, 12, .35, 17, 18.8, .85, 22.5), "viet": (5, 7.5, 11.5, .50, 17, 18.6, .90, 22.6), "africa": (5.4, 8, 13, .10, 17, 19.4, .45, 21.3), "guinea": (5.6, 8, 13, .15, 17.5, 20, .75, 23),
    "mexico": (6.4, 9, 14.6, .05, 18.6, 20.8, .75, 23.4), "andes": (5.8, 8.5, 12.8, .15, 18.2, 19.4, .50, 22.4), "carib": (5.8, 8, 12.5, .10, 16.6, 19, .65, 23), "brazil": (6.2, 8.2, 12.3, 0, 17.8, 20, .70, 24), "plata": (7.4, 9, 13, .10, 18.6, 21.6, .85, 25.5),
}
CLOCK = {k: c for c, ks in {
    "north": "SE NO DK FI IS FO GL NL AX SJ", "france": "FR BE LU MC CH NC PF RE GP MQ GF BL PM YT", "east": "PL CZ SK HU BY EE LV LT RO BG MD RS SI", "russia": "RU UA GE AM", "italy": "IT SM VA MT HR AL ME MK BA XK PT", "greece": "GR CY", "spain": "ES AD GI", "turk": "TR AZ",
    "arab": "EG JO SY LB PS IQ LY DZ TN MA MR EH SD YE", "gulf": "SA AE QA KW BH OM", "iran": "IR", "kabul": "AF", "india": "IN PK BD LK MV", "nepal": "NP BT", "steppe": "KZ KG UZ TJ TM MN", "china": "CN HK MO TW KP", "japan": "JP", "korea": "KR",
    "tropics": "TH LA MM KH MY SG BN ID TL PH PG SB VU FJ KI MH FM NR PW GU MP WS TO TV AS CK NU TK WF CX CC", "viet": "VN", "guinea": "SN GM GW GN SL LR CI GH TG BJ NG CM GQ GA CG CD ML BF NE TD CV ST AO",
    "africa": "KE TZ UG RW BI ET ER SO DJ SS CF ZM MW MZ ZW BW NA LS SZ MG KM SC MU ZA", "mexico": "MX GT HN SV NI", "andes": "PE BO EC CO", "carib": "CU DO HT JM PR BB BS AG DM GD KN LC VC TT GY SR BZ CR PA VE AW CW BQ KY VG VI TC MS AI SX MF BM",
    "brazil": "BR", "plata": "AR UY PY CL"}.items() for k in ks.split()}
SLEEPLESS = {"New York", "Istanbul", "Mumbai", "Bangkok", "Hong Kong", "Sao Paulo", "Buenos Aires", "Madrid", "Berlin", "Kuala Lumpur"}  # with Las Vegas, Cairo, Seoul, Tokyo and Saigon, which folk.py knows by where they are

# days off, 0 Sunday to 6 Saturday; Saturday and Sunday where nothing is said. A second line is worked for half of it
OFF = {k: d for ks, d in {
    "BH BD DZ EG IQ JO KW LY MV OM QA SA SD SY YE IL PS MY-02 MY-03 MY-11": (5, 6), "IR AF DJ SO": (5,), "BN": (5, 0),
    "IN PK LK BT MM LA KH PH VN CO PE BO EC PY MX GT HN SV NI DO HT JM KE UG TZ RW BI MW ZM ZW MZ MG ET ER SS GH NG SN GM ML BF NE TD CI TG BJ CM GA CG CD CF AO GQ GN SL LR GW ST HK": (0,)}.items() for k in ks.split()}
HALF = {"IR": 4, "AF": 4, "DJ": 4, "SO": 4, "AE": 5}  # else Saturday, where only Sunday is off
SHUT = {"DE": .45, "AT": .45, "CH": .45, "LI": .45, "NO": .55, "FR": .72, "PL": .65, "BE": .75, "LU": .6, "GR": .75, "HR": .8, "IT": .9, "NL": .85, "TO": .25, "WS": .45, "CK": .45, "NU": .4, "FO": .5, "IM": .8, "GG": .7}  # how lively a shopping street is on a Sunday with the shops shut

# ------------------------------------------------------------------------------------------------ the year
# the day, where, how busy pavements are against a usual day, how busy sights and parks are, what it is called.
# mm-dd; easter or pascha (the eastern one) plus days; eid, adha, ramadan and ashura plus days; moon:mm-dd:new or full, the first such moon from that date on; nth:month:weekday:number
CHRISTIAN = "GB IE IM GG JE GI FR BE NL LU DE AT CH LI MC AD SM SE NO DK FI IS FO AX GL ES PT IT MT PL CZ SK HU SI HR EE LV LT US CA AU NZ PM NF MX GT BZ HN SV NI CR PA CO VE EC PE BO CL AR UY PY BR CU DO PR HT JM BB BS AG DM GD KN LC VC TT GY SR AW CW BQ KY VG VI TC MS AI SX MF BM GP MQ BL GF RE FK ZA NA BW LS SZ ZW ZM MW MZ AO KE UG RW BI TZ GH NG CI TG BJ CM GA CG CD CF GQ ST LR CV SC MU MG PH TL PG SB VU FJ WS TO TV KI FM MH PW GU MP AS CK NU TK WF PF NC"
ORTHODOX = "GR CY RO BG RS ME MK MD UA BY RU GE ET ER"
MOSLEM = "SA AE QA KW BH OM YE IQ IR SY JO LB PS EG SD LY TN DZ MA EH MR SN GM ML NE GN TD SO DJ KM YT TR AZ AF PK BD MV MY BN ID UZ TJ TM KG KZ AL XK BF SL"
FEASTS = [
    ("12-25", "GB IE IM GG JE FR BE NL LU DE AT CH SE NO DK FI IS FO CA AU NZ PL CZ SK HU SI HR EE LV LT PT", .25, .35, "Christmas Day"), ("12-25", "US IT ES MT GR CY RO BG MX CO CL AR UY PE EC BO CR PA CU DO PR BR ZA", .45, .7, "Christmas Day"), ("12-25", CHRISTIAN + " LB GE ET", .7, .9, "Christmas Day"),
    ("12-24", "GB IE FR BE NL LU DE AT CH SE NO DK FI IS PL CZ SK HU SI HR PT ES IT", .8, .7, "Christmas Eve"), ("12-26", "GB IE DE AT CH SE NO DK FI NL PL CZ SK HU HR SI IT AU NZ CA", .7, 1.1, "the day after Christmas"), ("01-07", "RU BY RS ME MK MD GE ET ER EG", .7, 1.1, "Christmas"),
    ("01-01", CHRISTIAN + " " + ORTHODOX + " JP KR HK SG TW TR", .5, .8, "New Year's Day"), ("01-02", "RU BY JP", .7, 1.3, "New Year"), ("01-03", "RU BY JP", .75, 1.3, "New Year"), ("12-31", CHRISTIAN + " " + ORTHODOX + " JP KR HK SG TH TW", 1.15, 1.2, "New Year's Eve"),
    ("easter-2", CHRISTIAN, .75, 1.1, "Good Friday"), ("easter+0", CHRISTIAN, .7, 1.2, "Easter Day"), ("easter+1", "GB IE FR BE NL LU DE AT CH SE NO DK FI IS IT PL CZ SK HU SI HR AU NZ ES ZA", .7, 1.3, "Easter Monday"), ("easter+39", "FR BE NL LU DE AT CH SE NO DK FI IS ID", .7, 1.3, "Ascension Day"), ("easter+50", "FR BE NL LU DE AT CH NO DK IS HU", .7, 1.3, "Whit Monday"), ("pascha+0", ORTHODOX, .7, 1.2, "Easter Day"), ("pascha+1", "GR CY RO BG RS ME MK MD UA GE", .7, 1.3, "Easter Monday"),
    ("easter-3", "ES GT PE CO MX", 1.7, 1.6, "Holy Week"), ("easter-4", "ES GT", 1.4, 1.4, "Holy Week"), ("easter-49", "BR TT", 2.4, 1.6, "Carnival"), ("easter-48", "BR TT BO CO DE-NW", 2.4, 1.6, "Carnival"), ("easter-47", "BR US-LA TT AR UY", 2.4, 1.6, "Carnival"),
    ("nth:11:4:4", "US", .35, .7, "Thanksgiving"), ("07-04", "US", 1.1, 1.8, "Independence Day"), ("nth:5:1:-1", "US", .8, 1.5, "Memorial Day"), ("nth:9:1:1", "US CA", .8, 1.5, "Labour Day"), ("07-01", "CA", 1.2, 1.6, "Canada Day"), ("nth:10:1:2", "CA", .7, 1.2, "Thanksgiving"), ("01-26", "AU", .9, 1.8, "Australia Day"),
    ("07-14", "FR", 1.3, 1.6, "the Fourteenth of July"), ("04-27", "NL", 2.4, 1.6, "King's Day"), ("05-17", "NO", 2.4, 1.8, "Constitution Day"), ("03-17", "IE", 1.8, 1.4, "Saint Patrick's Day"), ("08-15", "IT ES FR PT GR", .7, 1.6, "the Assumption"), ("05-01", "FR DE IT ES PT BE AT PL CZ SK HU GR RU FI SE NO BR AR MX CU IN VN TR", .85, 1.3, "the First of May"), ("10-03", "DE", .55, 1.2, "Unity Day"), ("10-12", "ES", 1, 1.3, "the National Day"),
    ("05-09", "RU BY KZ", 1.6, 1.6, "Victory Day"), ("11-02", "MX GT", 1.7, 1.7, "the Day of the Dead"), ("11-01", "MX PL IT ES FR", 1.1, 1.1, "All Saints"), ("12-12", "MX", 1.4, 1.4, "Our Lady of Guadalupe"), ("09-16", "MX", 1.5, 1.5, "Independence Day"), ("09-07", "BR", 1, 1.4, "Independence Day"), ("06-24", "PE EC BO", 1.6, 1.8, "Saint John and the Sun"), ("07-28", "PE", 1.4, 1.5, "Independence Day"),
    ("eid+0", MOSLEM, .85, 1.7, "Eid al-Fitr"), ("eid+1", MOSLEM, 1, 1.8, "Eid al-Fitr"), ("eid+2", MOSLEM, 1.05, 1.6, "Eid al-Fitr"), ("adha+0", MOSLEM, .7, 1.4, "Eid al-Adha"), ("adha+1", MOSLEM, .85, 1.6, "Eid al-Adha"), ("adha+2", MOSLEM, .95, 1.5, "Eid al-Adha"), ("ashura+0", "IR IQ LB PK AZ", 1.4, .7, "Ashura"),
    ("moon:01-21:new", "CN TW HK MO", .45, 1.7, "the New Year"), ("moon:01-21:new+1", "CN TW HK MO SG MY", .6, 1.9, "the New Year"), ("moon:01-21:new+2", "CN TW HK MO", .7, 1.9, "the New Year"), ("moon:01-21:new", "VN SG KR", .4, 1.3, "the New Year"), ("moon:01-21:new+1", "VN KR", .55, 1.6, "the New Year"), ("moon:02-05:full", "CN TW HK", 1.3, 1.5, "the Lantern Festival"), ("moon:08-25:new+14", "CN TW HK KR VN SG MY", 1.1, 1.6, "Mid-Autumn"),
    *[(f"10-0{d}", "CN", 1.25, 2.2, "the National Day holiday") for d in range(1, 8)], *[(f"05-0{d}", "CN", 1.2, 2.0, "the May holiday") for d in range(1, 4)], *[(f"05-0{d}", "JP", 1, 1.8, "Golden Week") for d in range(3, 7)], ("08-15", "JP", .8, 1.2, "Obon"), ("08-15", "KR IN", 1.1, 1.4, "Independence Day"),
    ("moon:10-18:new-1", "IN NP SG MU FJ", 1.3, 1.2, "Diwali"), ("moon:03-01:full", "IN NP", 1.2, 1.2, "Holi"), ("moon:09-18:new+10", "IN NP BD", 1.4, 1.3, "Dussehra"), ("01-26", "IN", 1, 1.4, "Republic Day"), ("moon:05-01:full", "LK TH MM LA KH NP BT MY SG", 1.1, 1.4, "Vesak"),
    *[(f"04-1{d}", "TH LA MM KH", 1.6, 1.5, "the New Year") for d in range(3, 6)], ("04-14", "LK", .6, 1.2, "the New Year"), *[(f"03-2{d}", "IR AF AZ TJ UZ TM KG KZ", 1.1, 1.8, "Nowruz") for d in range(1, 4)], ("04-02", "IR", .6, 2.4, "Nature Day"),
    ("01-19", "ET ER", 2, 1.5, "Timkat"), ("09-11", "ET", 1.2, 1.3, "the New Year"), ("09-27", "ET ER", 1.7, 1.4, "Meskel"), ("06-12", "PH", 1, 1.3, "Independence Day"), ("08-17", "ID", 1.4, 1.4, "Independence Day"), ("12-02", "AE", 1.2, 1.6, "the National Day"), ("09-23", "SA", 1.3, 1.6, "the National Day"), ("07-11", "MN", 1.4, 1.8, "Naadam"), ("07-12", "MN", 1.4, 1.8, "Naadam"),
    ("yomkippur+0", "IL", .5, .5, "Yom Kippur"), ("yomkippur-9", "IL", .5, 1.2, "the New Year"), ("yomkippur+5", "IL", .8, 1.6, "Sukkot"), ("yomkippur-172", "IL", .6, 1.6, "Passover"),
]
MIDSUMMER = "SE FI AX"  # the Friday and Saturday of midsummer empty their towns

# ------------------------------------------------------------------------------------------------ strangers
# of the visitors a place gets, how many are of the country itself. Half where nothing is said
# where people put on what their grandparents wore to be seen in it: how near, what, and the share of women and men who do.
# Kimono are hired by the thousand in the old streets of Kyoto and by the temple of Asakusa, and hanbok let you into the palaces of Seoul free
DRESSUP = [(34.998, 135.779, 1.6, "yukata", .13, .04), (35.7125, 139.795, .7, "yukata", .10, .03), (37.579, 126.980, 1.1, "hanbok", .22, .12), (35.815, 127.153, .8, "hanbok", .20, .12)]
# where hardly anybody goes to see the sights just now
SHUNNED = "AF YE SO SS HT LY SD ML BF NE TD CF ER KP SY UA"
HOME = {k: v for ks, v in {
    "CN IN": 96, "US BR RU ID PK BD NG": 86, "JP KR PH AU": 74, "IR AF YE SY SO SS HT LY SD ML BF NE TD CF KP IQ": 94, "DE GB AR MX CO CL": 64, "FR SE NO PL FI CA NZ ZA TR": 54, "IT ES VN TW DZ": 44, "PE UA KZ RO SA EG": 42, "TH MY PT DK NL CZ AT CH HU": 28, "GR HR KE MA TN NP LK IL JO GE AM AL": 18, "KH LA MM IS IE BE CY MT TZ CU DO JM CR PA AE QA UZ KG MN BT": 10,
    "MV SC MU FJ PF AW BS BB AG LC KY TC VG VI GD KN VA MC AD SM CK WS SG HK MO": 5, "AQ": 0,
    "ID-BA ES-IB ES-CN GR-L GR-M PT-08 PT-20 EG-JS EG-BA TH-83 TH-81 TH-84": 26, "MX-ROO MX-BCS TR-07 PE-CUS IN-LA IN-GA": 45, "TZ-13 TZ-02 TZ-07 TZ-11 TZ-06 TZ-08 TZ-10 KE-33 BW-NW": 9, "CN-XZ": 94}.items() for k in ks.split()}
# where the rest come from, by the part of the world they have come to
FROM = {
    "europe": "66 west hike-lite; 17 han-north plain; 9 mestizo plain; 8 north-india plain", "east-asia": "66 han-north plain; 17 west hike-lite; 17 thai plain", "south-east-asia": "46 han-north plain; 34 west sunny; 20 malay sunny", "south-asia": "54 west hike-lite; 28 bengal plain; 18 han-south plain",
    "middle-east": "62 west hike-lite; 20 han-north plain; 18 levant levant", "gulf": "38 west plain; 40 north-india plain; 22 han-north plain", "africa": "78 west hike-lite; 12 bantu plain; 10 han-north plain", "north-america": "52 west plain; 28 han-north plain; 12 north-india plain; 8 mestizo plain", "latin-america": "62 west hike-lite; 30 latin plain; 8 han-north plain",
    "caribbean": "78 west sunny; 14 afro-american sunny; 8 latin sunny", "oceania": "46 west plain; 40 han-south plain; 14 north-india plain", "inner-asia": "50 slav plain; 28 west hike-lite; 22 han-north plain",
}
WAYS["hike-lite"] = dict(hm="cap 14 18, sunhat 5 8", hf="cap 6 8, sunhat 9 12", bright=.45)
PARTS = {k: p for p, ks in {
    "europe": "GB IE IM GG JE GI FR BE NL LU DE AT CH LI MC AD SM VA SE NO DK FI IS FO AX SJ GL ES PT IT MT PL CZ SK HU SI HR EE LV LT GR CY RO BG RS ME MK MD UA BY AL XK BA RU", "east-asia": "CN HK MO TW JP KR KP", "south-east-asia": "TH LA MM KH VN MY SG BN ID TL PH", "south-asia": "IN PK BD NP BT LK MV AF",
    "middle-east": "TR IR IQ SY JO PS LB IL YE EG SD LY TN DZ MA EH MR", "gulf": "SA AE QA KW BH OM", "north-america": "US CA PM BM", "caribbean": "CU DO PR HT JM BB BS AG DM GD KN LC VC TT AW CW BQ KY VG VI TC MS AI SX MF GP MQ BL", "latin-america": "MX GT BZ HN SV NI CR PA CO VE EC PE BO CL AR UY PY BR GY SR GF FK",
    "oceania": "AU NZ PG SB VU NC FJ WS TO AS TV TK WF PF CK NU KI MH FM NR PW GU MP NF CX CC PN", "inner-asia": "KZ KG UZ TJ TM MN GE AM AZ"}.items() for k in ks.split()}

# ------------------------------------------------------------------------------------------------ what they do there
CYCLING = {k: v for ks, v in {"NL": 1, "DK": .75, "DE BE JP FI SE CH AT HU": .4, "CN VN KH MM BD IN UG MW BF": .3, "FR IT NO SI PL CZ LV EE LT GB ES": .22, "US CA AU NZ IE PT KR TW SK HR AR UY CL CO BR MX": .12}.items() for k in ks.split()}
JOGGING = {k: v for ks, v in {"US CA GB IE AU NZ SE NO DK FI NL DE CH AT FR BE IS LU": 1, "ES IT PT PL CZ SI EE LV LT SK HU JP KR SG HK TW IL": .7, "HR GR RO BG RS UA RU CL AR UY BR ZA TR AE CN MX CO CR MT CY": .4, "KE ET": .35}.items() for k in ks.split()}
# hands in the fields: 1 where nearly all of it is done by hand, a trace where one man drives a machine as wide as a road
BY_HAND = {k: v for ks, v in {
    "IN PK BD NP BT LK MM KH LA AF ID TL PG SB VU YE HT MG ET ER KE UG RW BI TZ MW ZM MZ ZW SS CF CD CG CM NG GH TG BJ CI LR SL GN GW GM SN ML BF NE TD SO DJ AO LS KP": 1, "VN PH CN EG SD MA SY TJ UZ KG BO GT HN SV NI": .6, "TH MY IQ IR DZ TN PE EC PY CO MX TM GE AM AZ AL MD MN": .3, "TR LB JO PS LY RO BA RS MK BG XK CU DO JM BR TW KR JP": .12,
    "IT ES PT GR PL UA HR ZA CL": .06}.items() for k in ks.split()}
UNIFORM = {k: v for ks, v in {  # how many of the children to be met on a school day are in one
    "GB IE MT AU NZ ZA IN PK BD LK NP BT MV MM TH LA KH VN MY SG BN ID TL PH HK KE UG TZ RW BI MW ZM ZW MZ BW NA LS SZ GH NG GM SL LR CM ET ER JM BB BS AG DM GD KN LC VC TT GY BZ FJ WS TO PG SB VU TV KI SC MU CU KP TM UZ EG JO PS LY SD YE OM": .8, "CN TW KR JP MX GT HN SV NI CR PA CO VE EC PE BO CL PY DO HT AR UY SN ML BF NE TD CI TG BJ GA CG CD CF AO GN KZ KG TJ AZ SA AE QA KW BH IQ IR TR SY LB MG": .5, "US BR MA TN DZ PT ES IT RU BY UA": .15}.items() for k in ks.split()}
FAMILY_BALL = {"cricket": "IN PK BD LK AF", "basketball": "US PH LT CN PR DO", "baseball": "US CU JP DO VE KR TW"}
