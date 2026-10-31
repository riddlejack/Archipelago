"""Run order: silhouettes.py, bands.py, cliff.py, rubble.py, finish.py EVIDENCE_DIR (all with pipeline/.venv/bin/python).

finish.py EVIDENCE_DIR: writes colours.json, bands.json, cliff.json (from bands_raw.json, cliff_raw.json) and draws the
evidence images silhouettes.jpg, bands.jpg, cliff.jpg into EVIDENCE_DIR (outside the repo)."""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rockcam import *

EV = sys.argv[1]
P = load_photo()
IM = Image.fromarray(P)


def med(box):
    u0, v0, u1, v1 = box
    return [int(x) for x in np.median(P[v0:v1, u0:u1].reshape(-1, 3), 0)]


def colours():
    C = {
        "stacks": {
            "B lit, upper yellow tower": (1225, 610, 1250, 640), "B shaded, upper tower (left)": (1168, 680, 1192, 780),
            "B lit, middle yellow": (1240, 690, 1285, 780), "B lit, pitted marker band": (1250, 800, 1300, 828),
            "B lit, grey lower": (1250, 835, 1300, 880), "B shaded, grey lower (left)": (1150, 835, 1185, 880),
            "B wet foot": (1250, 922, 1300, 938), "B notch interior": (1270, 900, 1320, 930),
            "B cap": (1195, 572, 1225, 595),
            "C lit, upper yellow (right shoulder)": (1570, 600, 1600, 640), "C front, dark-streaked yellow": (1430, 640, 1500, 685),
            "C front, notched band": (1430, 700, 1500, 730), "C front, pitted marker band": (1430, 740, 1500, 758),
            "C front, cream-grey": (1430, 765, 1500, 798), "C front, grey lower": (1450, 805, 1550, 830),
            "C shaded foot (left undercut)": (1385, 805, 1420, 840), "C wet foot": (1450, 838, 1550, 846), "C cap": (1440, 552, 1520, 580),
            "A lit side": (990, 760, 1030, 820), "A shaded side": (960, 760, 985, 820), "A upper block": (955, 668, 990, 700),
            "D lit face": (1400, 1010, 1470, 1050), "D rubbly top": (1420, 960, 1500, 1000), "D wet foot": (1420, 1075, 1480, 1090),
            "far pinnacle (1.4 km, haze)": (1543, 548, 1565, 575),
        },
        "rubble": {"E1 lit face": (700, 1290, 740, 1330), "E1 shaded face": (650, 1320, 690, 1350), "E1 wet base": (680, 1352, 760, 1360),
                   "E10 square block top": (900, 1298, 980, 1310), "E10 square block shaded face": (893, 1315, 930, 1345), "F flat rock": (760, 1140, 880, 1158)},
        "cliff (all in the cliff's own shade, lit by the sky and the beach)": {
            "cap, red-brown (Hesse Clay/soil)": (2150, 605, 2450, 640), "upper gold face": (2400, 700, 2600, 1000),
            "upper gold face near the promontory": (2050, 700, 2150, 1000), "pale bed": (2400, 1045, 2600, 1085),
            "grey lower third": (2300, 1150, 2450, 1250), "dark seep stain": (2250, 830, 2320, 910),
            "flowstone shawl": (2810, 1300, 2870, 1450), "alcove interior (deep shade)": (2450, 1300, 2600, 1340)},
        "green": {"cliff-foot slump, shaded": (2400, 1420, 2600, 1600), "green on face ledge": (2870, 1190, 2930, 1260),
                  "clifftop heath, sunlit shrub": (2815, 597, 2860, 612), "clifftop heath and bare soil, mixed": (2750, 420, 3100, 560), "foreground grass, sunlit (vantage)": (2050, 2000, 2300, 2120),
                  "D top green": (1428, 946, 1452, 958)},
        "ground and water (context)": {"sunlit dry sand": (1500, 1700, 1800, 1900), "beach in the cliff's shadow": (2250, 1750, 2500, 1850),
                                        "wet sand": (1100, 1650, 1250, 1750), "surf foam": (1150, 1150, 1300, 1200)},
    }
    out = {"$comment": "sRGB as shown in the published cover (3200 px webp), median of each box (u0, v0, u1, v1). Measured from his photograph. "
                       "The cliff face is in shade at his minute (sun 341.6 deg, 51 high, behind it): its gold is bounce light from the sunlit beach and sky.",
           "colours": {}}
    for g, d in C.items():
        out["colours"][g] = {k: dict(srgb=med(b), hex="#%02x%02x%02x" % tuple(med(b)), box=list(b)) for k, b in d.items()}
    json.dump(out, open(os.path.join(HERE, "colours.json"), "w"), indent=1)
    return out


def bands():
    raw = json.load(open(os.path.join(HERE, "bands_raw.json")))
    st = raw["stacks"]
    summ = {}
    for sid in "ABC":
        b = {x["band"]: x for x in st[sid]["bands"]}
        summ[sid] = dict(marker_ledge_m_ahd=b["marker ledge"]["bottom_m_ahd"], top_m_ahd=st[sid]["bands"][0]["top_m_ahd"])
    doc = {
        "$comment": raw["$comment"],
        "summary": {
            "sequence": ("Every stack and the cliff show the same order, top down: a red-brown cap (Hesse Clay on the karstified top), "
                         "yellow grainstone (yellow Port Campbell Limestone) bedded every 1-2 m with dark lichen-streaked partings and thin "
                         "hard plates, a hard marker ledge at 19-21 m AHD on A, B and C, a pitted burrowed band 4-7 m thick under it "
                         "(Gallagher's 3 m bioturbated wackestone marker plus the burrowed grainstone below), then grey clay-rich limestone "
                         "to a dark wet foot cut by a notch. The marker ledge is the boundary of the two halves (Gallagher 2026: 'half way "
                         "up most sea stacks')."),
            "marker_ledge_m_ahd": {"A": "18.9-19.4", "B": "20.2-20.8", "C": "20.7-21.4", "cliff (gold-to-grey change, overhang under the pale bed)": "22-27, read at three columns; +-2 m (the survey face is smoothed)"},
            "dip": ("Along the camera-facing faces of B and C (lines 19-43 m long running 20-42 / 200-222 deg, i.e. along the seaward direction), "
                    "bed lines tracked and cast to the surveyed faces are level within 1.4 deg: 0.0, 0.0, 1.1, 1.4, 1.4 deg, and where they "
                    "tilt they fall landward (NNE), not seaward; precision about +-0.5 deg (roll +-0.15 deg, tracking +-1 px). Between "
                    "stacks the marker ledge falls 1.5-2 m from C to A, which stands 107 m SSW (seaward) of C: about 0.9 +-0.4 deg seaward, "
                    "consistent with Gallagher's 1-2 deg seaward. B (206 m SE of C) is 0.5 m lower than C. The cliff's gold-to-grey change "
                    "at 22-27 m, 600 m ESE of C, is 1-6 m higher than the stacks' marker: a gentle WNW fall along the coast. Model the "
                    "beds as level within each stack, with the whole sequence about 1 deg lower per 60 m seaward."),
            "cliff_vs_stacks": ("The same bands can be followed on the cliff at the right of the cover: brown cap 0.6-2.9 m (thick near "
                                "the promontory, thin toward the vantage), gold upper face with dark bed lines at about 38, 35-36 and 33-35 m, "
                                "a pale cream bed at about 25-27 m, the gold-to-grey change and an overhang at 22-27 m, grey lower third "
                                "streaked with seeps and flowstone, an alcove above the green slump. The cliff's limestone brink is 43-44.5 m, "
                                "lower than B's and C's tops (53, 57 m): the stacks stand taller than the cliff face here; the land behind "
                                "the brink rises on a steep heath bank to 46-54 m."),
            "foot_note": "band bottoms below 0 m (B -1.0, C -0.6) are the waterline row read on the face plane: the foot is at the water, 0 +-0.7 m AHD",
            "from_other_photographs": "Frame 06 (DXR, 2023, CC BY-SA 4.0) and 05 show every listed boundary on B and C at matched scale; band rows in 06 are given per band.",
        },
        "stacks": st,
        "cliff": raw["cliff"],
        "dip_tracks_plane": raw["dip"],
        "dip_tracks_on_surveyed_faces": {
            "C bed under the notched band": {"length_m": 43.1, "line_bearing": 32.2, "slope_deg": 0.1, "falls_toward": 212.2, "mean_m_ahd": 21.9},
            "C marker ledge shadow": {"length_m": 34.7, "line_bearing": 20.9, "slope_deg": 1.36, "falls_toward": 20.9, "mean_m_ahd": 19.8},
            "B marker ledge shadow": {"length_m": 18.6, "line_bearing": 41.8, "slope_deg": 0.04, "falls_toward": 41.8, "mean_m_ahd": 20.2},
            "C dark streak at 38 m": {"length_m": 29.3, "line_bearing": 38.5, "slope_deg": 1.36, "falls_toward": 38.5, "mean_m_ahd": 38.5},
            "B lower bed at 15 m": {"length_m": 21.3, "line_bearing": 39.5, "slope_deg": 1.11, "falls_toward": 39.5, "mean_m_ahd": 15.3},
            "note": "the rows of the tracked line cast to VCDEM 2021 (filled) so each point's depth is the surveyed face's, not the plane's",
        },
    }
    json.dump(doc, open(os.path.join(HERE, "bands.json"), "w"), indent=1)
    return doc


def cliff():
    raw = json.load(open(os.path.join(HERE, "cliff_raw.json")))
    st = raw["stations_every_5m_from_promontory"]
    doc = {
        "$comment": raw["comment"],
        "summary": {
            "extent": "about 110 m of face, from the promontory where it leaves the frame (252 m from the vantage, -38.66282, 143.10163) east to where it leaves the frame's right edge (about 140 m from the vantage); the 35 m of cliff between that and the vantage are outside the frame",
            "face_bearing": "the face looks 190-203 deg (SSW) along its western 80 m and 214-216 deg along the eastern 25 m; the bend at station 85 m (the slump's east end) reads 135 deg and is the traced line's kink, not a face",
            "brink": "the photographed top of the limestone face is level at 43.1-44.5 m AHD (falls 1.4 m eastward); the survey's steep edge tops out at 44-54 m, 0.6-5.6 m landward: the survey merges the 2-3 m brown cap and the steep heath bank above it into the face (the 'slumped bank'). Use the photographed line for the limestone and put the bank above it",
            "foot": "the face meets the beach at 3.5-4.9 m AHD; behind the slump (stations 50-85 m) the line given is the slump's foot on the beach, and the face's own foot is hidden",
            "cap": "a dark red-brown band 2.0-2.9 m thick sits directly on the limestone (44.4 to 47 m) over the western 60 m, thinning to 0.6-0.8 m toward the vantage; above it a paler brown band at about 48-49.5 m, then the heath bank to 50-52 m. The whole brown bank is up to about 5 m (Gallagher: Hesse Clay 1-5 m). The bank above the brink is steep (7 m rise over 4-5 m) with a ragged soil-slip edge where the heath begins. Ray-cast heights, +-0.5 m",
            "not_read": "how far the alcove's overhang reaches in (its back is in deep shade and the survey cannot hold an overhang); the face below the slump; anything on the face under 0.3 m (1 px is 4-6 cm here, but the webp's softness limits detail to about 0.3 m)",
        },
        "stations_every_5m_from_promontory": st,
        "features": raw["features"],
        "cap": raw["cap"],
        "brink_line": raw["brink_line"],
        "foot_line": raw["foot_line"],
        "traced_px": raw["traced_px"],
    }
    json.dump(doc, open(os.path.join(HERE, "cliff.json"), "w"), indent=1)
    return doc


def font(sz):
    for p in ["/System/Library/Fonts/Supplemental/Arial.ttf", "/System/Library/Fonts/Helvetica.ttc"]:
        try: return ImageFont.truetype(p, sz)
        except Exception: pass
    return ImageFont.load_default()


def draw_silhouettes():
    S = json.load(open(os.path.join(HERE, "silhouettes.json")))
    x0, y0, x1, y1 = 520, 520, 1720, 1420; s = 2
    im = IM.crop((x0, y0, x1, y1)).resize(((x1 - x0) * s, (y1 - y0) * s), Image.LANCZOS)
    d = ImageDraw.Draw(im); f = font(22); T = lambda u, v: ((u - x0) * s, (v - y0) * s)
    for sid, st in S["stacks"].items():
        rows = st["pixels"]["rows_v_uleft_uright"]
        d.line([T(r[1] - 0.5, r[0]) for r in rows], fill=(255, 40, 40), width=2)
        d.line([T(r[2] + 0.5, r[0]) for r in rows], fill=(255, 40, 40), width=2)
        for u, v in st["pixels"]["top_u_v"]: d.point(T(u, v - 0.5), fill=(255, 230, 0))
        vmax = max(v for u, v in st["pixels"]["bottom_u_v"])
        for u, v in st["pixels"]["bottom_u_v"]:
            if v > vmax - 12: d.rectangle([T(u, v + 0.5), T(u + 0.5, v + 1)], fill=(0, 255, 255))
        c = st["survey"]["centre_en_m"]; O = eye(); los = np.array([c[0] - O[0], c[1] - O[1]]); D = np.linalg.norm(los); los /= D
        xr = max(r[2] for r in rows)
        for h in range(0, int(st["photo_top_m_ahd"]) + 1, 5):
            u, v, _ = project(np.array([O[0] + los[0] * D, O[1] + los[1] * D, h]))
            d.line([T(xr + 4, v), T(xr + 10, v)], fill=(255, 255, 255), width=2); d.text(T(xr + 11, v - 6), str(h), fill=(255, 255, 255), font=font(16))
        d.text(T(rows[0][1] - 10, rows[0][0] - 16), f"{sid} top {st['photo_top_m_ahd']} m", fill=(255, 255, 0), font=f)
    for bid, b in S["blocks"].items():
        u0, v0, u1, v1 = b["px_box"]
        col = (255, 120, 0) if b["group"] == "E" else (0, 255, 120)
        d.rectangle([T(u0, v0), T(u1, v1)], outline=col, width=2)
        d.text(T(u0, v0 - 9), bid, fill=col, font=font(15))
    d.text((10, 10), "red: traced silhouette (left/right edge per 2 px row); yellow: top profile; cyan: waterline; ticks: metres AHD at the surveyed centre; boxes: rubble E (orange), flat rock F and small rocks (green)", fill=(255, 255, 255), font=font(20))
    im.convert("RGB").save(os.path.join(EV, "silhouettes.jpg"), quality=90)


def draw_bands(bd):
    st = bd["stacks"]
    tiles = []
    for sid, box, s in [("B", (1110, 550, 1370, 960), 2), ("C", (1350, 530, 1700, 860), 2), ("A", (920, 640, 1080, 860), 3)]:
        x0, y0, x1, y1 = box
        im = IM.crop(box).resize(((x1 - x0) * s, (y1 - y0) * s), Image.LANCZOS)
        W = im.width + 330
        t = Image.new("RGB", (W, im.height), (18, 18, 18)); t.paste(im, (0, 0)); d = ImageDraw.Draw(t)
        cols = [(255, 80, 80), (255, 200, 0), (0, 220, 255), (120, 255, 120), (255, 120, 255), (255, 160, 60), (180, 180, 255), (255, 255, 255)]
        for i, b in enumerate(st[sid]["bands"]):
            r0, r1 = b["rows_3200"]; c = cols[i % len(cols)]
            d.line([(0, (r0 - y0) * s), (im.width, (r0 - y0) * s)], fill=c, width=2)
            ym = ((r0 + r1) / 2 - y0) * s
            d.text((im.width + 8, ym - 9), f"{b['band']}: {b['bottom_m_ahd']}-{b['top_m_ahd']} m", fill=c, font=font(17))
        d.text((6, 6), sid, fill=(255, 255, 0), font=font(28))
        tiles.append(t)
    # cliff tile: band rows at three columns
    x0, y0, x1, y1 = 2000, 560, 3200, 1400; s = 0.9
    im = IM.crop((x0, y0, x1, y1)).resize((int((x1 - x0) * s), int((y1 - y0) * s)), Image.LANCZOS)
    t = Image.new("RGB", (im.width + 330, im.height), (18, 18, 18)); t.paste(im, (0, 0)); d = ImageDraw.Draw(t)
    cols = [(255, 80, 80), (255, 200, 0), (0, 220, 255), (120, 255, 120), (255, 120, 255), (255, 160, 60)]
    for i, (name, pts) in enumerate(bd["cliff"].items()):
        c = cols[i % len(cols)]
        xy = [((p["px"][0] - x0) * s, (p["px"][1] - y0) * s) for p in pts]
        d.line(xy, fill=c, width=2)
        for (x, y), p in zip(xy, pts): d.ellipse([x - 4, y - 4, x + 4, y + 4], outline=c, width=2); d.text((x + 6, y - 18), f"{p['m_ahd']}", fill=c, font=font(15))
        d.text((im.width + 8, xy[0][1] - 9), name[:44], fill=c, font=font(15))
    d.text((6, 6), "cliff (heights by ray cast to the survey)", fill=(255, 255, 0), font=font(24))
    tiles.append(t)
    W = max(x.width for x in tiles[:2]) + tiles[2].width
    top = Image.new("RGB", (tiles[0].width + tiles[1].width + tiles[2].width, max(x.height for x in tiles[:3])), (18, 18, 18))
    xx = 0
    for x in tiles[:3]: top.paste(x, (xx, 0)); xx += x.width
    out = Image.new("RGB", (max(top.width, tiles[3].width), top.height + tiles[3].height), (18, 18, 18))
    out.paste(top, (0, 0)); out.paste(tiles[3], (0, top.height))
    out.save(os.path.join(EV, "bands.jpg"), quality=88)


def draw_cliff(cd):
    x0, y0, x1, y1 = 1960, 300, 3200, 2133; s = 1.0
    im = IM.crop((x0, y0, x1, y1)).convert("RGB")
    d = ImageDraw.Draw(im); T = lambda u, v: (u - x0, v - y0)
    tp = cd["traced_px"]
    d.line([T(u, v) for u, v in tp["brink_top_of_limestone_face"]], fill=(255, 40, 40), width=3)
    d.line([T(u, v) for u, v in tp["cap_top_soil_slip_edge"]], fill=(255, 160, 0), width=2)
    d.line([T(u, v) for u, v, k in tp["foot"]], fill=(0, 255, 255), width=3)
    for p in cd["brink_line"][::3]:
        u, v = p["px"]; d.text(T(u, v - 22), f"{p['m_ahd']:.1f}", fill=(255, 80, 80), font=font(15))
    for p in cd["foot_line"][::3]:
        u, v = p["px"]; d.text(T(u, v + 4), f"{p['m_ahd']:.1f}", fill=(0, 255, 255), font=font(15))
    cols = [(255, 255, 0), (255, 0, 255), (120, 255, 120), (0, 200, 255), (60, 255, 60), (255, 255, 255), (150, 255, 150), (150, 255, 150), (150, 255, 150), (255, 120, 120), (255, 160, 0)]
    for i, f_ in enumerate(cd["features"]):
        u0, v0, u1, v1 = f_["px_box"]; c = cols[i % len(cols)]
        d.rectangle([T(u0, v0), T(u1, v1)], outline=c, width=2)
        d.text(T(u0 + 4, v0 + 4), f"{i + 1}. {f_['feature'][:38]} ({f_.get('bottom_m_ahd')}-{f_.get('top_m_ahd')} m, {f_['along_face_extent_m']} m)", fill=c, font=font(16))
    d.text((10, 10), "red: top of the limestone face (brink), orange: top of the brown cap, cyan: foot (face or slump); numbers: m AHD by ray cast", fill=(255, 255, 255), font=font(20))
    im.save(os.path.join(EV, "cliff.jpg"), quality=88)


if __name__ == "__main__":
    os.makedirs(EV, exist_ok=True)
    colours(); bd = bands(); cd = cliff()
    draw_silhouettes(); draw_bands(bd); draw_cliff(cd)
    print("ok")
