"""Where the land really stops. A map draws one line for the coast; beaches come and go in front of it, stacks stand off it,
and surveys run out somewhere past it. The satellite saw which of it was dry sand, so that is what decides.
"""

from __future__ import annotations

import numpy as np
from . import nd as ndimage

from . import cliffs, geo, strand, surface, things, water
from .raster import Grid, closed, fill

OUT = 260.0  # metres of beach to look for in front of the map's coast
SLOPE = .055  # how a beach climbs from the water; most lie between .02 and .12


def _curve(g: Grid) -> np.ndarray:
    x, z = g.centres()
    return geo.drop(x * x + z * z)


def _stacks(h: np.ndarray, sea: np.ndarray, cell: float) -> np.ndarray:
    """Rock standing out of the sea that the map left out: small, and well above whatever is round it."""
    k = max(3, int(60 / cell) | 1)
    low = ndimage.grey_opening(np.where(sea, h, np.minimum(h, 3)), k)
    up = sea & (h - low > 4) & (h > 4)
    up = ndimage.binary_opening(up, iterations=max(1, int(2 / cell)))
    lab, n = ndimage.label(up)
    if not n:
        return up
    size = ndimage.sum_labels(up, lab, np.arange(n + 1)) * cell**2
    # what touches the shore is the survey's own ragged rim, not a stack
    shore = np.unique(lab[ndimage.binary_dilation(~sea, iterations=2)])
    keep = (size > 30) & (size < 4e4)
    keep[shore] = False
    keep[0] = False
    return ndimage.binary_dilation(keep[lab], iterations=1) & sea


def _flanks(h: np.ndarray, sea: np.ndarray, cell: float) -> np.ndarray:
    """The low sides of a rock in the sea. The map draws round its top, and cut off there it stood in the harbour like a tree stump; a fine survey has it whole."""
    isle, _ = ndimage.label(~sea)
    small = (np.bincount(isle.ravel())[isle] * cell**2 < 5e3) & (isle > 0)
    if not small.any():
        return small
    up = sea & (h > .5) & (ndimage.distance_transform_edt(~small) * cell < 18)
    return ndimage.binary_propagation(small, mask=small | up) & sea


def _range(w) -> float:
    """How far the tide goes up and down, metres."""
    from . import bridges
    cc = (w.place.get("cc") or "").upper()
    return .4 if cc in bridges.STILL or cc in ("FR", "ES") and w.frame.lon > 3 and w.frame.lat < 45 else bridges.TIDES.get(cc, 1.4)


def tideline(w) -> None:
    """Rock by the sea is dark as high as the tide wets it: brown weed below, and a black crust above that, where only the spray comes. A skerry without it is a bank of sand."""
    if not w.data.get("ocean"):
        return
    top = float(np.clip(.3 * _range(w), .45, 1.3))  # (where there is hardly a tide the waves still wash it)
    rng, any_ = np.random.default_rng(int(abs(w.frame.lat * 1e4)) + 5), False
    for r in (0, 1):
        g, h, cls = w.grids[r], w.ground[r] + w.origin_elevation, w.data["classes"][r]
        near = ndimage.distance_transform_edt(h > 0) * g.cell < max(25, 2 * g.cell)
        k = len(cls) // g.n
        big = lambda a, o=1: ndimage.zoom(a, k, order=o, grid_mode=True, mode="nearest") if k > 1 else a
        on = (cls == surface.ROCK) & big(near, 0)
        if g.cell > 4 or not on.any():  # (a line that thin is lost in wide cells)
            continue
        high = ndimage.maximum_filter(h, int(16 / g.cell) | 1)
        up = np.minimum(top, .45 * np.maximum(high, .4))  # (what the highest tide covers whole isn't on the map)
        n = len(cls)
        rough = sum(a * ndimage.zoom(rng.standard_normal((n // m + 2,) * 2), m, order=1)[:n, :n] for a, m in ((.35, 24), (.3, 7), (.2, 2)))
        y, up = big(h).astype(np.float32), big(up)
        t = (np.clip((up * (1 + .5 * rough) - y) / (.25 * up + .06) + .5, 0, 1) * on)[..., None] * .86
        low = np.clip((.45 * up - y) / (.3 * up) + .5, 0, 1)[..., None]
        dark = low * water.KELP * 1.15 + (1 - low) * np.array([.050, .050, .044])
        w.data["colours"][r] = (w.data["colours"][r] * (1 - t) + dark * t).astype(w.data["colours"][r].dtype)
        any_ = True
    if any_:
        w.note("tide line", "inferred", "", f"rock by the sea is dark with weed and lichen to about {top:.1f} m above the water; how far the tide goes is known by country")


def _reef(h: np.ndarray, out: np.ndarray, sea: np.ndarray, cell: float) -> np.ndarray:
    """Which of what stands out of the sea is rock: what no beach joins to the shore, and what rises out of a beach by more than waves heap up."""
    lab, _ = ndimage.label(out | ~sea)
    size = np.bincount(lab.ravel())
    lone = (size[lab] * cell**2 < 5e4) & out
    k = max(3, int(24 / cell) | 1)
    low = np.where(sea, h, np.minimum(h, 1))
    up = out & (h - ndimage.gaussian_filter(ndimage.grey_opening(low, k), 3 / cell) > .9)
    up &= ndimage.distance_transform_edt(sea) * cell > 6  # the shore's own foot is the shore's
    # rock has a side to it somewhere; a bank of dry sand, however high, lies no steeper than sand does
    side = np.hypot(*np.gradient(ndimage.gaussian_filter(h, .7), cell)) > .6
    lab, n = ndimage.label(up)
    up &= np.concatenate([[False], ndimage.sum_labels(side, lab, np.arange(1, n + 1)) * cell**2 > 3])[lab]
    return lone | (ndimage.binary_dilation(up, iterations=max(1, int(3 / cell))) & out)


def _slivers(h: np.ndarray, sea: np.ndarray, cell: float) -> np.ndarray:
    """Banks the survey never saw: where it ran out short of the map's coast, a strip of high nothing stands between the beach
    and the water. A real headland hangs on to high ground, a real stack has water all round it."""
    high = ~sea & (h > 2.5)
    k = max(1, int(12 / cell))
    main = ndimage.binary_opening(high, iterations=k)
    main = ndimage.binary_propagation(main, mask=ndimage.binary_dilation(main, iterations=k) & high)
    isle, _ = ndimage.label(~sea)
    main |= high & (np.bincount(isle.ravel())[isle] * cell**2 < 5e4)  # a mapped islet is what it says it is
    lab, n = ndimage.label(high & ~main & (ndimage.distance_transform_edt(~sea) * cell < 60))
    out = np.zeros_like(sea)
    for i, box in enumerate(ndimage.find_objects(lab)):
        box = tuple(slice(max(0, b.start - 2), b.stop + 2) for b in box)
        m = lab[box] == i + 1
        rim = ndimage.binary_dilation(m, iterations=2) & ~m
        if main[box][rim].mean() < .15 and .1 < sea[box][rim].mean() < .7:
            out[box] |= m
    return ndimage.binary_dilation(out, iterations=2) & ~sea & ~main


def _sand(sat: np.ndarray, cover: np.ndarray | None, sea: np.ndarray, cell: float) -> np.ndarray:
    """Dry sand in front of the coast. Sand sends back more red than blue whatever its colour; water and surf never do."""
    s = 7 / cell if cell < 7 else .6
    r, g, b = (ndimage.gaussian_filter(sat[..., i], s) for i in range(3))
    warm = r / np.maximum(b, .004)
    lum = (r + g + b) / 3
    dry = (warm > 1.13) & (r > .039)
    if cover is not None:
        dry |= np.isin(cover, (60,)) & (warm > 1.0) & (lum > .05)
        dry &= ~((cover == 80) & (warm < 1.25))
    d = ndimage.distance_transform_edt(sea) * cell
    dry &= d < OUT
    # it has to hang together with the shore, and be more than a brown wave
    dry = ndimage.binary_opening(dry, iterations=max(1, int(4 / cell)))
    land = ~sea
    lab, _ = ndimage.label(dry | land)
    main = np.unique(lab[land & ndimage.binary_dilation(sea, iterations=2)])
    out = dry & sea & np.isin(lab, main[main > 0])
    soft = ndimage.gaussian_filter((out | land).astype(np.float32), 5 / cell if cell < 5 else .7) > .5
    return soft & sea


def hard(w) -> bool:
    """Whether the coast is of rock that the sea hardly wears down, so that its low shores are humps of bare rock."""
    kind = w.fact("rock")
    return bool(kind) and kind.value in ("granite", "gneiss")


def washed(w, r: int, k: np.ndarray) -> np.ndarray:
    """A ring's classes with the hem of a hard coast bare: the winter's seas leave no turf within some steps of the water, and a skerry is hardly anything else. In cells of eight metres the map of land
    cover had grass down to the waterline, and Reine's islets lay on the sea like pancakes."""
    sea, g = (w.data.get("sea") or {}).get(r), w.grids[r]
    if not r or g.cell > 12 or sea is None or not sea.any() or not hard(w):
        return k
    off = ndimage.distance_transform_edt(~sea) * g.cell
    lab, n = ndimage.label(~sea)
    small = (np.bincount(lab.ravel(), minlength=n + 1) * g.cell**2 < 2e4)[lab]
    roofs = [(f.geom.buffer(12), 1) for f in (w.data.get("mid") or {}).get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon")]
    wild = ~(surface.rasterize(roofs, g) > 0) if roofs else True
    return np.where((off <= g.cell * (1 + small)) & ~sea & wild & np.isin(k, (surface.GRASS, surface.SOIL, surface.SCRUB)), surface.ROCK, k).astype(k.dtype)


BESIDE, FREE, STRIP = 90.0, 12.0, 45.0  # metres: from the bare rock that makes a shore stony, from a mapped beach, and across the strip


def rocky(w, r: int, sand: np.ndarray) -> np.ndarray:
    """Which of a ring's sand is the foot of bare rock. Whoever drew the rock and the cliffs of a shore on the map would have drawn its beaches too: a pale strip before them where no beach is
    drawn is the same rock going down into the sea. (Dubrovnik stood on a brown beach.)"""
    g, none = w.grids[r], np.zeros_like(sand)
    drawn = [(f.geom if f.geom.area > 0 else f.geom.buffer(4), 1) for f in w.data["near"].get("land", []) if (f.props.get("class") or f.props.get("subtype")) in ("bare_rock", "rock", "cliff", "stone")]
    if not sand.any() or not drawn:
        return none
    thin = ndimage.distance_transform_edt(sand) * g.cell < STRIP / 2
    if (beach := water._strand(w, g)).any():
        thin &= ndimage.distance_transform_edt(~beach) * g.cell > FREE
    if r:  # farther off no rock is drawn: there the shore is what most of it is here
        near = w.data["sand"].get(0)
        return sand & thin if near is not None and near.any() and rocky(w, 0, near).sum() > .5 * near.sum() else none
    return sand & thin & (ndimage.distance_transform_edt(surface.rasterize(drawn, g) == 0) * g.cell < BESIDE)


def stony(w, r: int, sand: np.ndarray) -> np.ndarray:
    """Which of a ring's sand is none: shore as dark as rock, weed and pebbles are, with nothing as bright as dry sand anywhere near and no beach on the map."""
    g, sat = w.grids[r], w.data["sats"][r]
    if sat is None or not sand.any():
        return np.zeros_like(sand)
    red = sat[..., 0] if sat.shape[0] == g.n else ndimage.zoom(sat[..., 0], g.n / sat.shape[0], order=1, grid_mode=True, mode="nearest")
    # (a strip of sand no wider than the satellite's squares is half sea: what lies beside it on land has a say too)
    roofs = surface.rasterize([(f.geom, 1) for f in w.data["near" if r == 0 else "mid"].get("building", [])], g) > 0
    if roofs.any():
        roofs = ndimage.distance_transform_edt(~roofs) * g.cell <= 8
    red = np.where(ndimage.binary_dilation(sand, iterations=max(1, int(6 / g.cell))) & ~roofs, ndimage.gaussian_filter(red, 6 / g.cell), 0)
    near = ndimage.maximum_filter(red, int(110 / g.cell) | 1)
    # skerries of granite and gneiss are pale, and the ice left no sand on them: there only what is as white as a beach, or is one on the map, is one
    return sand & (near < (.21 if hard(w) else .123)) & ~ndimage.binary_dilation(water._strand(w, g), iterations=max(1, int(20 / g.cell)))


def _decks(w, ocean) -> list:
    """Bridges and piers over the sea. From above they are as pale and dry as sand."""
    out = []
    for scope in ("near", "mid"):
        for f in w.data[scope].get("segment", []) + w.data[scope].get("infrastructure", []):
            over = any("is_bridge" in (r.get("values") or []) for r in f.props.get("road_flags") or [])
            if (over or f.props.get("class") in ("bridge", "pier")) and f.geom.intersects(ocean):
                out.append(f.geom.buffer(16))  # its own breadth, and as much again of a pixel's blur
    return out


def _spanned(stacks: np.ndarray, decks: list, g: Grid, native: np.ndarray) -> np.ndarray:
    """What of the rocks in the sea is a bridge. A survey from the air that nobody cleared of houses has its deck for ground, smeared as broad as
    its own cells are: Copenhagen's harbour bridge stood on a cliff from quay to quay. A rock that a bridge goes over to is broader than the bridge."""
    if not decks or not stacks.any():
        return np.zeros_like(stacks)
    on, coarse = surface.rasterize([(d, 1) for d in decks], g) > 0, stacks & (native > 2.5)
    if coarse.any():
        on |= coarse & (surface.rasterize([(d.buffer(float(native[coarse].max())), 1) for d in decks], g) > 0)
    lab, n = ndimage.label(stacks, np.ones((3, 3)))
    under = np.bincount(lab[on], minlength=n + 1) / np.maximum(np.bincount(lab.ravel(), minlength=n + 1), 1)
    return stacks & (under > .6)[lab]


QUAY = 2.0  # metres that a town's edge stands over the sea, at the least


def _trodden(w, g: Grid, sea: np.ndarray) -> np.ndarray:
    """Where cars drive and stand beside the sea lies no beach, however bare the satellite saw it: a harbour's streets and its yard, whose lanes lie a few steps apart, were all painted as
    shore rock, bumps and all (Reine). A track that is told to be sand or dirt stays the beach's."""
    said = lambda f: {q.get("value") for q in f.props.get("road_surface") or [] if not q.get("guessed")}
    near = w.data["near"]
    lanes = [(f.geom.buffer(surface.width_of(f) / 2 + .7), 1) for f in near.get("segment", []) if f.props.get("class") in surface.CARRIAGE and not surface.raised(f) and not said(f) & {"dirt", "sand", "unpaved", "ground"}]
    lanes += [(f.geom, 1) for key in ("land_use", "infrastructure") for f in near.get(key, []) if f.geom.area > 0 and f.props.get("class") in ("parking", "quay", "dock")]
    walks = [(f.geom.buffer(surface.width_of(f) / 2 + .3), 1) for f in near.get("segment", []) if f.props.get("class") in ("footway", "cycleway", "pedestrian") and not surface.raised(f) and said(f) & {"paved", "gravel", "paving_stones"}]
    on = surface.rasterize(lanes, g) > 0 if lanes else np.zeros_like(sea)
    on |= closed(on, max(1, round(7 / g.cell)))
    return (on | (surface.rasterize(walks, g) > 0) if walks else on) & ~sea


def _town(w, g, sea) -> tuple[np.ndarray, np.ndarray]:
    """Where a town comes down to the sea and no beach is mapped: there the land ends at a wall, and what is as pale as sand from above is
    concrete. And the piers, where houses stand out over the water."""
    built = surface.rasterize([(f.geom, 1) for f in w.data["mid"].get("building", [])], g) > 0
    if not (built & ndimage.binary_dilation(sea, iterations=max(2, int(60 / g.cell)))).any():
        return np.zeros_like(sea), np.zeros_like(sea)
    dense = ndimage.uniform_filter(built.astype(np.float32), int(240 / g.cell) | 1) / np.maximum(ndimage.uniform_filter((~sea).astype(np.float32), int(240 / g.cell) | 1), .15) > .22
    free = ndimage.distance_transform_edt(~(water._strand(w, g))) * g.cell > 90
    town = dense & free
    return town, ndimage.binary_dilation(built & sea & town, iterations=max(1, int(6 / g.cell))) & sea


def _face(w, d: np.ndarray) -> np.ndarray:
    """How high a beach nobody measured lies at least, `d` metres from the water: up its face to the berm the waves have heaped, and hardly any higher behind that. Where a great tide comes and goes the
    face is a flat that falls dry."""
    much = float(np.clip((_range(w) - 1.2) / 3, 0, 1))
    return np.maximum(np.minimum(.12 + (.05 - .035 * much) * d, 1.0 + .006 * d), .15 + .012 * d)


def shape(w) -> None:
    """Beaches and stacks put back in front of the map's coast, and everything else out there taken down to the sea.
    Leaves, for each ring, `w.data["dry"]`: what the sea must keep off though the map calls it ocean; `w.data["sea"]`; and `w.data["sand"]`."""
    w.data["dry"], w.data["sand"], w.data["sea"], w.data["reef"], w.data["mole"] = {}, {}, {}, {}, {}
    _, ocean = water._bodies(w)
    if ocean is None:
        return
    level = -w.origin_elevation
    beach, laid = 0.0, False
    # breakwaters are heaps of stone in the sea, however pale the satellite saw them
    moles = [f.geom for f in w.data["near"].get("infrastructure", []) + w.data["mid"].get("infrastructure", []) if f.props.get("class") in surface.MOLES and f.geom.area > 0]
    decks = _decks(w, ocean)
    for r in (0, 1, cliffs.WIDE):
        g = cliffs.grid(w, r)
        if r == cliffs.WIDE:
            sat, cover = cliffs.over_sheet(w, w.data["sats"][1]), cliffs.over_sheet(w, w.data["covers"][1])
        else:
            sat, cover = w.data["sats"][r], w.data["covers"][r]
        sea = surface.rasterize([(ocean, 1)], g) > 0
        if not sea.any() or sea.all():
            continue
        curve = _curve(g)
        h = cliffs.ground(w, r) + curve - level  # above the sea
        stacks = _stacks(h, sea, g.cell)  # (rocks no map has, found by their steep tops)
        stacks &= ~_spanned(stacks, decks, g, cliffs.native(w, r))
        rock = stacks.copy()
        mole = surface.rasterize([(m, 1) for m in moles], g) > 0 if moles else np.zeros_like(sea)
        rock |= mole & sea
        if (sharp := cliffs.native(w, r) <= 2.5).any():
            rock |= _flanks(h, sea & ~stacks, g.cell) & sharp
        beside, was = np.zeros_like(sea), h
        if out_ := w.data.get("piers_out"):  # the survey blurs a pier, or has it two metres off: what stands out of the sea right beside one is that, not a rock
            beside = sea & (surface.rasterize([(q.buffer(6), 1) for q in out_], g) > 0)
            rock &= ~beside
        town, pier = _town(w, g, sea)
        rock |= pier
        if raft := w.data.get("pontoons"):
            town &= surface.rasterize([(q, 1) for q in raft], g) == 0
        if sunk := [(q, 1) for q in things.drowned(w)]:  # somebody has told that there is water under it
            sunk = surface.rasterize(sunk, g) > 0
            rock, town, pier, h = rock & ~sunk, town & ~sunk, pier & ~sunk, np.where(sunk, np.minimum(h, 0), h)
        sand = np.zeros_like(sea) if sat is None else _sand(sat, cover, sea & ~rock, g.cell)
        if decks and sand.any():
            sand &= surface.rasterize([(d, 1) for d in decks], g) == 0
        sand &= ~town
        scan = w.data["scans"][r] if r in (0, 1) else None
        if scan is not None and scan.measured.shape == sand.shape:  # what the laser met lower than the sea was water
            sand &= ~(scan.measured & (h < 0))
            lab, _ = ndimage.label(ndimage.binary_opening(sand, iterations=max(1, int(2 / g.cell))))
            sand = (np.bincount(lab.ravel())[lab] * g.cell**2 > 800) & (lab > 0)
        fine = cliffs.native(w, r) <= 2.5
        walked = sea & fine
        under = bool(walked.any() and (h[walked] < -.5).mean() > .5)
        if under:  # a survey that went on under the water says itself where the water starts
            out = walked & (h > .1) & ~beside
            if scan is not None and scan.measured.shape == out.shape:  # under a bridge or a pier it saw nothing, which is no bank
                out &= closed(scan.measured, 2)
            reef = _reef(h, out, sea, g.cell)
            rock = np.where(fine, reef | (mole & sea), rock)
            w.data["reef"][r] = reef & fine
            sand = np.where(fine, ndimage.binary_opening(out & ~reef, iterations=1) & ~town, sand)
        dry = ~sea | rock | sand
        told = strand.shore(w, g, sea, dry, rock | (~sea & (h > 3.5)))
        if told is not None:
            dry = told[0] | ~sea
            sand = dry & sea & ~rock
        h = np.where(_slivers(h, sea, g.cell), 0, h)
        d = ndimage.distance_transform_edt(dry) * g.cell
        # from the ground behind down to the waterline, no steeper than sand lies
        known = np.where(sea & ~rock, np.where(sand, np.nan, 0), np.where(h < 4, h, np.nan)).astype(np.float32)
        known[~sea & ~ndimage.binary_dilation(sand, iterations=max(2, int(30 / g.cell)))] = 0
        lie = np.minimum(fill(known), SLOPE * d + .12) if sand.any() else np.zeros_like(h)
        lie = np.maximum(ndimage.gaussian_filter(lie, 3 / g.cell), _face(w, d))
        # a fine survey walked the beach itself; what lies at nought it never saw
        met = sand & fine & (h > .1) & (h < 8)
        new = np.where(sand, np.where(ndimage.binary_opening(met, iterations=2), h, lie), h)
        new = np.where(sea & ~rock & ~sand, np.minimum(h, 0), new)
        if told is not None:  # up from where the last wave reached, no steeper than sand lies
            up = told[1]
            new = np.where(sand & (up < 60), np.minimum(np.maximum(new, .1 + .03 * up), .15 + .085 * np.maximum(up, 0)), new)
        # sand the map knows and nobody scanned has a step of metres at the sea, since a cell there is wider than the slope
        shelf, dl = water._strand(w, g), ndimage.distance_transform_edt(~(sea & ~sand & ~rock)) * g.cell
        shelf &= ndimage.binary_propagation(shelf & (dl < 3 * g.cell + 4), mask=shelf)
        if shelf.any():
            off = ndimage.distance_transform_edt(~shelf) * g.cell
            wave = np.minimum(dl * .066, 1.9 + dl * .012) + np.maximum(off - g.cell, 0) * .45
            cut = ~sea & (off < 25) & (dl < 150) & (new > wave)
            if r in (0, 1) and w.data["scans"][r] is not None:
                cut &= ~w.data["scans"][r].measured
            if under:
                cut &= ~fine
            new = np.where(cut, wave, new)
            flat = ~sea & shelf & (dl < 150) & (new < 2)  # nor is it level with the sea for a street's breadth, as a survey of thirty metres has it: every wave ran up all of it, and it lay wet and brown
            if r in (0, 1) and w.data["scans"][r] is not None:
                flat &= ~w.data["scans"][r].measured
            if under:
                flat &= ~fine
            new = np.where(flat, np.maximum(new, _face(w, dl)), new)
            laid |= bool(cut.any())
        # the map's own strip of shore is as low as the survey's last returns; let the beach run on through it
        back = ndimage.distance_transform_edt(~sand) * g.cell if sand.any() else np.full(h.shape, 1e9)
        low = ~sea & ~town & (h < SLOPE * d) & (h < 3) & (back < 60) & ~(under & fine)
        new = np.where(low, np.maximum(h, np.minimum(SLOPE * d, 3) * np.clip(1.5 - back / 40, 0, 1)), new)
        # no step where the map's line was
        seam = ndimage.gaussian_filter((ndimage.binary_dilation(sea, iterations=1) & ~sea & (back < 60) & (new < 4)).astype(np.float32), 5 / g.cell)
        seam = np.clip(seam / max(float(seam.max()), 1e-6) * 2.5, 0, 1) * dry * np.clip((5 - new) / 2, 0, 1)
        new = new * (1 - seam) + ndimage.gaussian_filter(np.minimum(new, 5), 5 / g.cell) * seam
        if mole.any():  # heaped as steep as big stones lie, with a lumpy top a man's height or two above the sea
            lump = ndimage.gaussian_filter(np.random.default_rng(3).standard_normal(h.shape), max(1.6 / g.cell, .6))
            heap = np.minimum(ndimage.distance_transform_edt(mole) * g.cell * .7, 2.6) * (1 + .22 * lump / max(float(lump.std()), 1e-6))
            w.data["mole"][r] = mole
            new = np.where(mole, np.where(h > 3.5, h, np.maximum(heap, .2)), new)
        if town.any():  # up to the brink as high as its quays, not down to the water as a shore lies
            new = np.where((~sea & town | pier) & (h < 30), np.maximum(np.maximum(new, np.where(sea, 0, h)), QUAY), new)
        if out_:  # (nor does a pier come down to the water as a beach does)
            on = ~sea & (surface.rasterize([(q, 1) for q in out_], g) > 0)
            new = np.where(on, np.maximum(new, was), new)
        cliffs.put(w, r, new - curve + level)
        w.data["dry"][r], w.data["sea"][r] = (rock | sand) & sea, sea & ~rock & ~sand
        if r == 0:
            w.data["skerry"] = rock & sea & ~pier & ~mole  # rock that stands out in what the map calls the sea, and nobody built
        gy, gx = np.gradient(ndimage.gaussian_filter(new, 1), g.cell)
        foot = ~sea & ~town & (new < 6) & (np.hypot(gx, gy) < .4) & (back < 80)  # and sand all the way in to whatever stops it
        if cover is not None:
            foot &= np.isin(cover, (30, 60, 80, 90, 100))
        w.data["sand"][r] = (ndimage.binary_opening(sand | low | foot, iterations=1) | sand | shelf) & ~mole & ~_trodden(w, g, sea)
        if r == 0:
            beach = float(sand.sum()) * g.cell**2
    if beach > 200:
        w.note("beach", "surveyed", "Sentinel-2", f"{beach / 1e4:.1f} ha of dry sand seen in front of the mapped coast; its slope is inferred")
    if w.data.get("strand"):
        w.note("the water's edge", "surveyed", "your photo", "beaches change with every storm: this is where the sea stood when the photo was taken")
    if laid:
        w.note("beach", "inferred", "Overture Maps", "mapped sand laid at the slope waves leave it; the survey's cells are wider than the beach's edge")
