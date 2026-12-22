"""Sand to sea island: the cape alone (layouts c and cb), composed for the bake.

    pipeline/.venv/bin/python -m pipeline.island_sand_to_sea bake --layout c      (or cb)
    pipeline/.venv/bin/python -m pipeline.island_sand_to_sea_cape ground --layout c

Jack's fifth review (October 9) made the island the Formentor cape alone, in the sea: the lighthouse, its knoll, the
hairpin road, the hill his tripod stood on. Nothing is drawn on land. The measured cape (the 50 cm survey, through
the slab's frame, as layout t's cape has it) runs from a straight cut through the hill at the slab's land-side edge
(x = 0) to the tip; the engine's skirt shows the hill's section there, as on the other islands' slabs. Round the
cape's other three sides the sea, CAPE_SEA metres to the slab's edges; the bed off the cape is t's (the isobaths'
profile from the coast with a fall at the cliff foot). The roads and buildings are OpenStreetMap's, registered on the
survey (marks only, as on t). Every mask is t's cape's own formula, so the two extents and t's cape read the same
metre the same way: the vegetation from the survey's canopy, no sand, the sea wet, the rock weight 1.
"""

import time

import cv2
import numpy as np


def compose_cape(cape, osm, rec, lid, shift=(0.0, 0.0), log=print):
    """Everything about a cape-alone layout's ground on the fine grid, as compose_t returns it for layout t."""
    from pipeline import island_sand_to_sea as S
    lay = S.LAYOUTS[lid]
    fr = S.Frame(lay)
    L, W, FINE = lay["L"], lay["W"], S.FINE
    smooth = S.smoothstep
    xc = 0.0                                    # the cut: the slab's land-side edge
    xf, zf = np.arange(0, L + FINE / 2, FINE), np.arange(0, W + FINE / 2, FINE)
    t0 = time.time()

    # The measured ground over the whole slab; the sea round it.
    real, real_land = cape.sample(fr, xf, zf)
    n, lab, st, _ = cv2.connectedComponentsWithStats(real_land.astype(np.uint8), connectivity=8)
    main = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    jj, ii = np.nonzero(lab == main)
    margins = {"front": float(zf[jj.min()]), "back": float(W - zf[jj.max()]), "tip": float(L - xf[ii.max()]),
               "landAtTheCut": [float(zf[real_land[:, 0]].min()), float(zf[real_land[:, 0]].max())] if real_land[:, 0].any() else None,
               "otherLandPieces": int(n - 2)}
    log(f"{lid}: the cape alone, cut at t's x {lay['inT'][0]:.0f}; {L:.0f} x {W:.0f} m; sea beyond the land: front "
        f"{margins['front']:.0f} m, back {margins['back']:.0f} m, tip {margins['tip']:.0f} m (asked {lay['sea']:.0f}); "
        f"land on the cut from z {margins['landAtTheCut'][0]:.0f} to {margins['landAtTheCut'][1]:.0f}")
    for k in ("front", "back", "tip"):
        if abs(margins[k] - lay["sea"]) > 15:
            raise S.IslandError(f"layout {lid}: the sea {k} of the cape is {margins[k]:.0f} m, not about {lay['sea']:.0f}: "
                                f"LAYOUTS[{lid!r}]'s land reach wants reading again off the survey")
    h = np.where(real_land, np.maximum(real, 0.3), -6.0).astype(np.float32)

    # The cape's roads and buildings, registered on the survey (marks only: the survey has the real bench).
    ways = S.osm_ways(osm, fr, shift)
    road_px = np.zeros(h.shape, np.float32)
    built_px = np.zeros(h.shape, np.uint8)
    for wy in ways["roads"]:
        h, road_px = S.lay_road(h, road_px, wy, xc, L, W, False)
    for b in ways["buildings"]:
        pts = np.array(b["xz"])
        if pts[:, 0].min() < xc or pts[:, 0].max() > L or pts[:, 1].min() < 0 or pts[:, 1].max() > W:
            continue
        m = np.zeros(h.shape, np.uint8)
        cv2.fillPoly(m, [np.round(pts / FINE * 16).astype(np.int32)], 1, shift=4)
        built_px |= m

    # The shore and the bed: the measured cape's bed everywhere (shore_and_bed's drawn bed lies only west of the cut).
    xx_f = np.repeat(xf[None, :].astype(np.float32), len(zf), 0)
    h, bed_info = S.shore_and_bed(h, xx_f, xc, np.ones(len(xf), bool), log=log)
    del xx_f
    log(f"{lid}: shore and bed {time.time() - t0:.1f} s")

    # Masks, as t's cape has them (compose_t's at t = 1, east of its cut).
    slope = S.slope_deg(h, FINE)
    land = h > 0
    canopy = cape.canopy(fr, xf, zf) if hasattr(cape, "canopy") else np.zeros_like(h)
    cover = smooth(0.06, 0.6, cv2.GaussianBlur(canopy, (0, 0), 0.7 / FINE))
    veg = (0.24 + 0.76 * cover) * smooth(1.5, 4.0, h) * (1 - smooth(0, 1, road_px))
    veg = np.clip(veg, 0, 1) * land
    zeros = np.zeros_like(h)
    log(f"{lid}: masks {time.time() - t0:.1f} s; height {float(h.min()):.1f} to {float(h.max()):.1f} m")

    # the section on the cut: how high the hill stands where it is cut, and how far across
    sec = h[:, 0]
    cut = {"inT": {"x0": lay["inT"][0], "z0": lay["inT"][1]}, "sea": lay["sea"], "margins": margins,
           "sectionTopY": round(float(sec.max()), 1), "sectionLandM": round(float((sec > 0).sum() * FINE), 1),
           "says": "the measured cape cut straight across at x = 0 (t's x = inT.x0); no slope, falloff or join is drawn: "
                   "the engine's skirt shows the hill's section"}
    return {
        "id": lid, "lay": lay, "frame": fr, "xc": xc, "margins": margins, "h": h, "sand": zeros, "land": land,
        "m_sand": zeros, "veg": veg.astype(np.float32), "wet": np.where(land, 0.0, 1.0).astype(np.float32),
        "rock": np.ones_like(h), "road": np.clip(road_px, 0, 1), "built": built_px, "slope": slope, "ways": ways,
        "xf": xf, "zf": zf, "bench": False, "canopy": canopy, "fields": None, "bedInfo": bed_info, "cut": cut,
    }
