"""The rock, drawn: an engraving of Jack's Meteora photograph as pen strokes (High places room, piece 5).

A CLI, not an enrich stage: `PIPELINE_MODULE=pipeline.high_places_rock pipeline/run.sh [--preview DIR]`.
Needs NumPy, Pillow and OpenCV from the pipeline's venv (nothing else). It reads one photograph from the
archive (DSC_7832, 4 May 2025) and writes two files under site/src/atmosphere/records/generated/high-places/:

- rock.json   what the page needs at once: the sheet's size, the colours sampled from the photograph (ink, roof
              red; the ground is kept as a record, the page paints none), the outline and the far ridges as
              SVG paths with the tails they run out in (in the page's markup, so the stage is never empty),
              the kinds of stroke with their counts, the pens, the checks.
- rock.bin    every other stroke, in drawing order (see `encode`): about 100 KB.

It touches no content file, so it needs no pipeline lock. The rock, the scrub, the far ridges, the trees and
every tone are placed by the photograph's own pixels. Set by hand: which photograph; the box the buildings
stand in (BUILT); a rough line along the near rock's edge (NEAR_EDGE); the numbers that say how a pen behaves
(widths, spacings, lengths, the tone curve, the fade at the sheet's edges); and, since the second pass, the
monastery's main lines, read off the photograph at full size by eye (the block of M_ tables under BUILT):
  M_SKY      the skyline over the buildings, from the long wing's first chimney to the right wing's roof
  M_INK      wall corners and feet, the shadow under each eave, ledges, chimneys, the balcony, crosses, terraces
  M_RED      eaves, hips, verges and the ridges not against the sky, in the tiles' red
  M_WINDOWS  every window and door, as a box (left, right, top, foot)
  M_TILES    each roof face as a polygon and the way its tiles run (the thin red lines down it are then laid
             by rule, with a seeded chance in their lengths)
  M_SHADE    the faces in shade that the tone does not separate from lit stone, as polygons with their ink
What the finders still do inside BUILT: the skyline either side of the monastery (rock, trees, cypresses), the
upright hatching of stone in shade and of the cypresses (by the photograph's tone; it now stops at the
hand-set lines and keeps clear of them), the scrub's marks, the tiles' and the ink's colours.

How the strokes are made:

1. Outline (on the sheet from the first frame, with the far ridges). The sky and the far ridges are the
   cool, light part of the frame joined to its top; the boundary of everything else is the skyline of rock,
   roofs and cypresses, traced to a fraction of a pixel (inside BUILT with a finer pen; over the monastery
   itself the traced line gives way to the hand-set M_SKY, joined to it at both ends). The near rock at the lower right is found by GrabCut from a
   rough line along its edge (NEAR_EDGE, by eye); its edge against the lit wall is the second outline.
   The far ridges are the two or three strongest tonal steps inside the haze, each followed as one thin line.
2. Structure. Cracks and the narrow water streaks are dark lines: the ridge of the image's second derivative
   across them, followed along its own direction from the strongest point outwards while it lasts (so each
   is one long stroke, not a chain of pixels). The edges of shaded faces are followed the same way along the
   gradient's crest. Only long, strong, calm ones are kept (a line that shivers or curls is dropped); in the
   deep shade they are looked for again with the shadows lifted. The beds are the same thing lying across
   the wall. Where lit stone meets leaves, the stone's edge is drawn too (the boulders at the foot).
3. Hatching. The grain down the wall (the streaks) is measured as a direction field: the direction of
   least change in a window, averaged over the places where the rock shows edges that run that way. The tone
   of the photograph says how much ink a place wants (`tone_of`: lit faces none, a streak on a lit face a
   little, shade more; in deep shade the tone is taken part way towards the shade's own range, so a dark mass
   keeps its form). Lines are laid along the streak field, evenly spaced at the distance that gives that ink
   (Jobard and Lefer's evenly spaced streamlines, the spacing varying over the sheet), then cut into pen
   strokes. Nothing piles up: a line stops where the next would touch it, and no two lie closer than
   PEN / INK_MAX. Beyond that spacing, deeper shade is carried by a heavier pen (up to HEAVY), not by more
   lines. (A second set along the beds can be switched on with CROSS_INK; it made a mesh, and is off.)
4. Scrub. Where the frame is green, short broken marks along the leaves' own edges, closer in shade.
5. The buildings: the hand-set lines (`monastery`), walls and windows in ink, the tiles' edges and the lines
   down each roof in the tiles' red; stone in shade and the cypresses hatched upright (`buildings` reads the
   tone), the deepest shade and the cypresses with a heavier pen.
6. The sheet's edges (`fade_edges`, the last step, over the finished strokes): where the photograph's frame cut
   the rock (left, right, foot) the drawing runs out over about a tenth of the sheet. Strokes are only
   trimmed, thinned or dropped; none is found or ordered again. The outline, the near rock's edge and the far
   ridges end in tails that thin to a point.

Order: from the foot of the frame upwards (a stroke's lowest point, with a slow unevenness so the front is not
a ruled line), structure a little ahead of hatching, then the buildings from left to right and the roofs last.

Checks printed and stored: counts and ink length by kind, the file sizes, the ink the hatching lays in each
band of tone (density carries tone).
"""

import argparse
import collections
import json
import math
import struct
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from pipeline import paths

Image.MAX_IMAGE_PIXELS = None

SOURCE = "By Location/2025 Abroad/Greece - Athens and Meteora/2025-05-04/DSC_7832__0C6BB785-8D57-481E-9C9A-4F0AAC5951DE.jpg"
PHOTO_ID = "athens-meteora-20250504-007"
FRAME = "DSC_7832"
OUT_DIR = paths.REPO_ROOT / "site" / "src" / "atmosphere" / "records" / "generated" / "high-places"

W = 1104  # the working width, px: a third of the photograph's; every length below is in these px
FINE = 2  # the skyline and the buildings are read at FINE x W
UNIT = 8192  # stored coordinates: UNIT to the sheet's width

# The box the buildings and their garden stand in (working px): everything inside it that is not sky is drawn
# by `buildings`, and the rock's hatching keeps out. Corners clockwise from the top left; the top is the sky.
BUILT = [(338, 380), (912, 380), (912, 492), (742, 500), (724, 512), (716, 540), (640, 548), (540, 532), (470, 520), (392, 514), (338, 502)]

# ----------------------------------------------------------------------------- the monastery, set by hand
#
# Everything from here to `monastery()` is read off the photograph at full size by eye (a grid in working px
# laid over it), because the finders left the buildings a loose sketch at 2x: the wall faces fragmentary, the
# tower's corners soft, the roofs floating. Each line is one pen stroke: "weight  x,y  x,y ..." in working px.
# Ink lines are walls, corners, the shadow under an eave, ledges, chimneys, posts and window frames; red lines
# are the tiles' edges: eaves, hips, verges and the ridges that are not against the sky.


def _chimney(xl, xr, top, cap, yl, yr=None):
    """A chimney against the sky: its shaft xl..xr standing up from the ridge (at yl, yr), its cap from `cap`
    up to `top`."""
    yr = yl if yr is None else yr
    xm = (xl + xr) / 2
    return [(xl, yl), (xl, cap), (xl - 0.8, cap), (xl - 0.5, cap - 1.3), (xm, top), (xr + 0.5, cap - 1.3), (xr + 0.8, cap), (xr, cap), (xr, yr)]


# The skyline where it is architecture, from the long wing's first chimney to the right wing's roof, left to
# right: the long wing's ridge and three chimneys, the dark roof, the church's drum and its roof, the roof
# behind it, the apse, the small drum, the hipped roof, the right wing's ridge with the cypress behind it. It
# replaces the traced skyline over that span (the traced line rounds every corner); either side of it the
# skyline stays as traced (rock, trees, the hill behind).
M_SKY = [
    (455.2, 442.6), (455.5, 441.3), (457.55, 439.5), (459.6, 441.3), (459.9, 442.6), (459.1, 442.6), (459.1, 447.9),  # the first chimney: the hill behind hides its shaft on the left
    (475.0, 445.3),
    *_chimney(485.5, 488.7, 439.3, 442.3, 445.0),
    *_chimney(497.6, 501.1, 439.9, 442.8, 444.8),
    (508.5, 444.5), (511.8, 444.2), (510.3, 440.2), (523.6, 431.9), (534.6, 431.9), (534.6, 429.8), (537.8, 429.8),
    (537.8, 404.8), (536.4, 404.7), (535.8, 402.9), (555.2, 395.5), (574.7, 403.2), (574.2, 404.9), (573.1, 404.9),
    (573.1, 430.0), (575.7, 430.1), (575.7, 431.9), (587.2, 431.9), (590.8, 435.2), (595.6, 439.9), (596.6, 440.2),
    (599.2, 438.1), (605.1, 437.3), (605.1, 424.8), (603.3, 424.6), (602.6, 422.7), (616.0, 419.1), (630.1, 422.9),
    (629.5, 424.7), (628.6, 424.8), (628.6, 434.6), (629.7, 434.9), (639.7, 425.1), (660.9, 434.2), (660.9, 435.6),
    (660.7, 442.2), (683.0, 442.2), (683.5, 437.5), (684.2, 434.0), (684.9, 437.5), (685.4, 442.2), (710.5, 442.2),
    (735.5, 449.1),
]

M_INK = """
# the long wing: the shadow under its eave, its corner and end face, its foot, its chimneys below the ridge
1.2  444.8,460.0  562.0,459.5
1.0  443.3,459.6  443.3,470.0
0.8  421.4,458.4  421.4,465.0
0.9  421.4,458.9  443.3,460.0
0.8  534.5,494.3  590.0,493.6
1.2  456.0,455.6  456.0,447.5
0.7  459.1,455.4  459.1,447.9
1.2  485.5,455.6  485.5,445.0
0.7  488.7,455.4  488.7,445.0
1.2  497.6,455.2  497.6,444.8
0.7  501.1,455.0  501.1,444.8
1.2  520.7,454.8  520.7,442.6
0.7  524.0,454.6  524.0,442.6
0.7  519.9,442.6  520.2,441.3  522.35,439.8  524.5,441.3  524.8,442.6  519.9,442.6
1.2  538.3,454.8  538.3,443.3
0.7  540.4,454.6  540.4,443.3
0.7  537.5,443.3  537.8,442.2  539.35,441.1  540.9,442.2  541.2,443.3  537.5,443.3
1.2  557.1,454.6  557.1,443.4
0.7  559.1,454.4  559.1,443.4
0.7  556.3,443.4  556.6,442.3  558.1,441.2  559.6,442.3  559.9,443.4  556.3,443.4
# the small chimney by its end, on the low roof
1.0  453.0,472.3  453.0,465.2
0.7  455.8,473.0  455.8,465.2
# the timber balcony on its right end: posts, rail, floor, struts
1.2  567.4,471.5  567.4,460.5
1.2  573.9,471.5  573.9,460.5
1.2  582.5,471.5  582.5,460.3
1.2  563.0,471.6  588.0,471.2
1.0  563.0,475.3  588.0,474.9
0.8  563.3,480.5  566.0,475.5
0.8  577.0,480.3  580.0,475.3
# the dark roof left of the drum: its eave
0.8  510.3,440.2  512.2,443.8  531.5,443.8
# the church's drum: cornice, corners, ledge, cross, the arched niche on its lit face
0.7  537.8,406.5  573.1,406.7
0.75 551.0,429.7  551.0,406.6
1.0  564.7,429.9  564.7,406.6
1.0  534.6,429.8  575.7,430.1
0.7  555.2,395.5  555.2,391.2
0.7  554.0,392.7  556.4,392.7
0.7  566.5,429.9  566.5,413.2  567.2,411.3  568.45,410.5  569.7,411.3  570.4,413.2  570.4,429.9
# the gable under it: the tympanum
0.7  545.0,443.0  566.6,434.1  588.4,443.0
# the apse in shade between the wings
1.0  594.6,480.0  594.6,443.2
# the small drum: cornice, corner, its arched window, cross; the hipped roof's cross
0.7  605.1,426.0  628.6,426.2
1.0  617.7,440.5  617.7,426.1
0.7  619.9,438.3  619.9,432.2  620.6,431.0  621.8,430.5  623.0,431.0  623.7,432.2  623.7,438.3
0.7  616.0,419.1  616.0,416.3
0.7  615.1,417.3  616.9,417.3
0.7  639.6,425.1  639.6,422.2
0.7  638.7,423.2  640.5,423.2
# the right block under the hipped roof: its edges, the fold in its face, the shadow under its eave, the slab it stands on
1.0  612.4,477.5  612.4,446.0
1.0  660.7,468.0  660.7,436.0
1.0  639.4,447.6  639.4,436.0
0.7  639.4,474.5  639.4,447.6
0.7  628.4,439.2  638.9,443.0
1.1  629.8,436.6  660.7,436.2
0.7  616.0,472.0  652.0,480.8
# the right wing: the shadow under its eave, its end, its window's frame
1.1  660.9,454.0  735.3,452.9
0.9  735.3,474.0  735.3,453.0
0.7  713.2,469.4  713.2,461.0  717.8,461.0  717.8,469.4  713.2,469.4
# the small building in front: corners, foot, the shadow under its eaves
1.0  655.7,492.7  655.7,470.0
1.0  672.8,492.6  672.8,470.3
1.0  706.3,492.4  706.3,469.6
0.9  655.7,492.7  706.3,492.3
1.1  673.2,470.9  706.3,470.0
1.1  656.0,470.2  672.8,470.9
# the white block below: top, ends, the two pipes; the walls to its right
0.9  610.2,495.8  661.0,495.5
0.9  610.2,513.0  610.2,495.8
0.9  661.0,521.6  661.0,495.5
0.7  628.7,521.8  628.7,500.8
0.7  643.4,521.6  643.4,500.8
0.8  661.0,495.4  687.5,494.6
0.8  687.5,494.4  719.2,493.5
0.8  719.2,505.0  719.2,493.5
0.8  687.5,516.0  687.5,494.5
# the lower building on the left: corners, foot, the shadow under its eave, its window's frame
1.0  536.2,524.3  536.2,506.9
0.9  562.0,524.6  562.0,508.2
0.8  575.8,525.0  575.8,508.0
0.8  584.2,525.0  584.2,507.8
1.0  600.8,530.0  600.8,507.3
0.9  536.2,524.3  600.8,525.2
1.1  536.2,507.6  561.7,508.9  605.0,507.9
0.8  546.2,520.0  546.2,512.4  550.1,512.4  550.1,520.0  546.2,520.0
# under the lowest roof: the wall, its opening, the low wall with its buttresses
0.9  625.2,536.0  625.2,525.5
0.9  625.2,536.0  654.2,536.2
0.7  630.0,534.2  630.0,530.8  636.7,530.8  636.7,534.2
0.8  654.2,536.2  683.5,535.6
0.8  654.5,541.3  683.5,540.8
0.8  660.8,541.0  660.8,536.5
0.8  668.3,541.0  668.3,536.5
0.8  675.0,541.0  675.0,536.5
0.8  682.5,541.0  682.5,536.5
# the low building on the left: the shadow under its eave where the trees leave the wall showing, its chimney, the awning's post
1.0  365.0,478.9  391.8,479.3
1.0  403.0,479.9  416.0,480.3
1.0  404.9,472.0  404.9,462.3
0.7  409.6,467.6  409.6,462.3
0.8  346.2,496.0  346.2,487.6
# the terraces on the right: wall tops, the lit pier
0.8  795.4,476.9  882.0,476.9
0.8  794.8,488.5  794.8,477.0
0.8  801.2,488.5  801.2,477.0
0.7  791.5,488.8  858.0,489.5
0.7  720.0,490.0  791.5,490.4
0.7  885.8,479.8  911.5,480.0
"""

M_RED = """
# the long wing: eave, the hipped end, the ridge where the hill is behind it, the gable's foot on it
1.0  444.6,458.9  490.0,459.3  545.0,458.7  562.0,458.3  589.0,459.9
0.9  415.6,457.3  449.8,449.4
1.0  415.6,457.3  444.6,458.9
0.8  449.8,449.4  444.6,458.9
0.8  449.8,449.4  456.0,448.4
0.7  531.5,443.9  594.2,443.1
0.8  452.2,465.2  455.3,463.4  458.6,465.0  452.2,465.2
# the drum's roof: eave and hips
1.0  536.4,404.7  574.2,404.9
0.8  555.2,395.5  550.7,403.6
0.8  555.2,395.5  564.9,404.1
# the gable's verges
0.9  531.4,443.7  565.6,432.7
0.9  565.6,432.7  594.3,442.9
# the small drum's roof, the lean-to at its foot, the porch roof by the apse, the hipped roof
1.0  603.3,424.6  629.5,424.7
0.8  613.6,443.2  614.0,441.4  626.9,438.5  628.2,439.5  613.6,443.2
0.8  605.8,446.2  612.6,445.6  612.9,448.0  606.0,448.3  605.8,446.2
0.8  616.0,419.1  617.9,424.6
1.0  629.6,435.7  660.9,435.2
0.8  639.7,425.1  639.7,435.4
# the right wing's eave
1.0  660.8,453.0  741.0,451.8
# the small building's roof
0.9  655.1,468.8  668.0,462.7  697.3,462.0  706.7,468.8
1.0  655.1,469.4  673.2,470.2  706.7,469.4
0.8  668.0,462.7  673.2,470.2
# the lower building on the left
0.9  535.8,505.0  556.7,499.2  586.7,497.5  605.3,505.8
1.0  535.8,506.7  561.7,508.0  605.3,507.0
0.8  556.7,499.2  562.3,508.0
0.8  574.2,498.3  584.2,507.5
0.8  535.8,506.7  535.8,505.0
0.8  605.3,507.0  605.3,505.8
# the lowest roof
0.9  627.5,523.0  656.7,521.7  686.7,533.0  654.2,535.3  627.5,523.0
# the low building on the left: slopes either side of the cypress, hip, eave, the porch roof, the chimney's cap, the awning
0.9  364.4,473.5  392.3,466.5
0.9  402.3,465.3  425.6,465.2  473.4,478.5
0.9  425.6,465.2  416.2,478.6
1.0  364.2,477.9  392.0,478.3
1.0  402.5,478.9  416.2,479.4  473.4,479.3
0.8  416.7,481.1  458.9,480.7  459.4,484.3  420.6,484.5  416.7,481.1
0.8  403.8,462.0  407.2,459.4  411.7,462.0  403.8,462.0
0.8  341.3,485.5  353.3,477.3  353.5,483.8  342.0,487.4  341.3,485.5
"""

# Windows and doors: x0, x1, top, foot (working px). One wider than 2.4 px is a frame with dark strokes in it;
# a narrower one is a single heavy stroke.
M_WINDOWS = """
# the long wing: the upper row, the end face, the lower row and the door
482.7 486.0 463.0 469.7
503.3 506.8 462.6 469.4
525.7 529.1 462.1 469.0
544.0 547.3 461.7 468.6
458.5 461.9 469.0 473.8
435.7 437.9 460.9 466.2
506.7 509.3 484.0 488.3
538.7 540.4 486.0 489.7
553.3 555.0 485.0 488.0
565.0 566.8 482.7 486.7
580.0 582.0 482.3 485.7
# the low building on the left, behind the trees
403.9 406.9 486.6 493.8
408.5 411.5 486.6 493.8
# the drum's three slits, the small drum's two
545.1 546.5 417.4 429.3
557.1 558.7 417.8 429.6
567.9 568.9 418.0 427.4
613.0 614.4 433.4 437.6
621.1 622.5 432.0 438.2
# the apse, the right block, the right wing
597.4 598.6 456.8 460.0
608.6 609.8 457.4 461.3
630.1 632.3 457.0 464.0
714.0 717.0 461.6 468.9
# the small building in front, the white block's four, the lower building on the left
683.2 686.0 475.5 481.2
632.9 634.3 509.2 519.0
637.6 639.0 509.2 519.0
650.1 651.5 508.6 518.6
655.0 656.4 508.3 518.3
546.6 549.8 512.8 519.8
573.4 574.6 512.6 517.4
588.8 590.0 511.8 517.0
"""

# Faces in shade that the photograph's tone alone does not separate from lit stone: a polygon and how much ink
# it wants (as `tone_of`: 0.34 is the hatching's most). They are hatched upright with the rest of the shade.
M_SHADE = [
    (0.26, [(537.8, 406.6), (564.7, 406.6), (564.7, 429.7), (537.8, 429.7)]),  # the drum's two faces in shade
    (0.24, [(421.4, 459.5), (443.3, 460.0), (443.3, 470.0), (421.4, 465.2)]),  # the long wing's end
    (0.26, [(655.7, 470.4), (672.8, 470.9), (672.8, 492.6), (655.7, 492.7)]),  # the small building's side
    (0.22, [(536.2, 508.0), (562.0, 509.0), (562.0, 524.5), (536.2, 524.3)]),  # the lower building's side
    (0.26, [(575.8, 508.3), (584.2, 508.2), (584.2, 525.0), (575.8, 525.0)]),  # its recess
    (0.26, [(605.1, 426.1), (617.7, 426.2), (617.7, 438.3), (605.1, 438.3)]),  # the small drum's face in shade
    (0.28, [(594.6, 444.0), (612.4, 446.0), (612.4, 477.0), (594.6, 480.0)]),  # the apse
    (0.26, [(661.0, 495.6), (687.5, 494.8), (687.5, 516.0), (661.0, 521.5)]),  # the wall under the small building
    (0.45, [(510.3, 440.2), (523.6, 431.9), (534.6, 431.9), (536.0, 437.0), (531.5, 443.8), (512.2, 443.8)]),  # the dark roof
    (0.40, [(562.0, 460.0), (589.0, 460.5), (589.0, 481.0), (562.0, 481.0)]),  # the balcony
]


# The tiles: each roof face as a polygon, how its tiles run (a direction down the slope, or "fan" from the apex
# of a pyramid's face, which is the polygon's first point), the distance between the lines, and boxes the lines
# keep out of (a chimney's shaft, a cypress in front). `monastery` lays thin red lines down each face, each
# starting a little below the ridge and stopping short of the eave by its own amount.
M_TILES = [
    # the long wing's front, its hipped end
    ((0.0, 1.0), 2.9, [(449.8, 449.4), (459.1, 447.9), (475.0, 445.3), (508.5, 444.5), (531.5, 443.9), (562.0, 443.5), (562.0, 458.3), (545.0, 458.7), (490.0, 459.3), (444.6, 458.9)],
     [(455.2, 459.9, 440, 456.2), (484.7, 489.5, 440, 456.2), (496.8, 501.9, 440, 455.8), (519.9, 524.8, 440, 455.4), (537.5, 541.2, 440, 455.4), (556.3, 559.9, 440, 455.2)]),
    ((-0.915, 0.404), 2.6, [(415.6, 457.3), (449.8, 449.4), (444.6, 458.9)], []),
    # the drum's three faces
    ("fan", 2.3, [(555.2, 395.5), (550.7, 403.6), (536.4, 404.7), (535.8, 402.9)], []),
    ("fan", 2.3, [(555.2, 395.5), (564.9, 404.1), (550.7, 403.6)], []),
    ("fan", 2.6, [(555.2, 395.5), (574.7, 403.2), (574.2, 404.9), (564.9, 404.1)], []),
    # the roof behind the drum
    ((0.72, 0.69), 2.6, [(575.7, 431.9), (587.2, 431.9), (595.6, 439.9), (594.3, 442.9), (575.7, 436.3)], []),
    # the small drum, the hipped roof
    ("fan", 2.4, [(616.0, 419.1), (617.9, 424.6), (603.3, 424.6), (602.6, 422.7)], []),
    ("fan", 2.6, [(616.0, 419.1), (630.1, 422.9), (629.5, 424.7), (617.9, 424.6)], []),
    ("fan", 2.4, [(639.7, 425.1), (639.7, 435.4), (629.7, 434.9)], []),
    ("fan", 2.9, [(639.7, 425.1), (660.9, 434.2), (660.9, 435.2), (639.7, 435.4)], []),
    # the right wing
    ((0.0, 1.0), 2.9, [(660.7, 442.2), (710.5, 442.2), (735.5, 449.1), (741.0, 451.8), (660.8, 453.0)], []),
    # the small building in front: its side, its front
    ((-0.5, 0.87), 2.2, [(655.1, 468.8), (668.0, 462.7), (673.2, 470.2), (655.1, 469.4)], []),
    ((0.12, 1.0), 2.7, [(668.0, 462.7), (697.3, 462.0), (706.7, 468.8), (706.7, 469.4), (673.2, 470.2)], []),
    # the lower building on the left: three faces
    ((-0.45, 0.89), 2.2, [(535.8, 505.0), (556.7, 499.2), (562.3, 508.0), (535.8, 506.7)], []),
    ((0.62, 0.78), 2.7, [(556.7, 499.2), (574.2, 498.3), (584.2, 507.5), (562.3, 508.0)], []),
    ((0.80, 0.60), 2.7, [(574.2, 498.3), (586.7, 497.5), (605.3, 505.8), (605.3, 507.0), (584.2, 507.5)], []),
    # the lowest roof
    ((0.92, 0.40), 2.6, [(627.5, 523.0), (656.7, 521.7), (686.7, 533.0), (654.2, 535.3)], []),
    # the low building on the left: its long face either side of the cypress, its hipped end; the awning
    ((0.0, 1.0), 2.9, [(364.4, 473.5), (392.3, 466.5), (401.7, 465.3), (425.6, 465.2), (416.2, 479.4), (402.5, 478.9), (392.0, 478.3), (364.2, 477.9)], [(392.2, 402.4, 450, 480), (404.1, 410.4, 450, 472.4)]),
    ((0.81, 0.59), 2.7, [(425.6, 465.2), (473.4, 478.5), (473.4, 479.3), (416.2, 479.4)], [(452.2, 456.6, 460, 473.4)]),
    ((-0.83, 0.56), 2.2, [(341.3, 485.5), (353.3, 477.3), (353.5, 483.8), (342.0, 487.4)], []),
]


def _tiles(rng):
    """The tiles' lines for M_TILES: [(weight, points)]."""
    out = []
    for how, gap, poly, holes in M_TILES:
        P = np.array(poly, np.float64)
        E = list(zip(P, np.roll(P, -1, axis=0)))

        def inside(a, d):  # the stretches of the line a + t d that lie in the polygon: [(t0, t1)]
            ts = []
            for p0, p1 in E:
                e = p1 - p0
                den = d[0] * e[1] - d[1] * e[0]
                if abs(den) < 1e-9:
                    continue
                t = ((p0[0] - a[0]) * e[1] - (p0[1] - a[1]) * e[0]) / den
                u = ((p0[0] - a[0]) * d[1] - (p0[1] - a[1]) * d[0]) / den
                if 0 <= u < 1:
                    ts.append(t)
            ts.sort()
            return list(zip(ts[::2], ts[1::2]))

        lines = []
        if how == "fan":
            apex = P[0]
            # along the eave (the polygon's other points), a line from the apex to every `gap` of it
            eave = P[1:]
            seg = np.hypot(*np.diff(eave, axis=0).T)
            total = float(seg.sum())
            n = max(2, int(total / gap))
            for i in range(n):
                s = (i + 0.5 + rng.uniform(-0.2, 0.2)) * total / n
                j = 0
                while j < len(seg) - 1 and s > seg[j]:
                    s -= seg[j]
                    j += 1
                q = eave[j] + (eave[j + 1] - eave[j]) * s / max(seg[j], 1e-9)
                lines.append((apex, q - apex, 0.0, 1.0))
        else:
            d = np.array(how, np.float64)
            d /= math.hypot(*d)
            nrm = np.array([-d[1], d[0]])
            o = P @ nrm
            k = float(o.min()) + gap * rng.uniform(0.35, 0.65)
            while k < o.max():
                a = nrm * (k + rng.uniform(-0.22, 0.22) * gap)
                for t0, t1 in inside(a, d):
                    lines.append((a, d, t0, t1))
                k += gap
        for a, d, t0, t1 in lines:
            L = t1 - t0
            # from a little below the ridge to short of the eave, each by its own amount
            t0, t1 = t0 + L * (rng.uniform(0.30, 0.48) if how == "fan" else rng.uniform(0.04, 0.16)), t1 - L * rng.uniform(0.06, 0.38)
            parts = [(t0, t1)]
            for x0, x1, y0, y1 in holes:  # out of the boxes
                nxt = []
                for u0, u1 in parts:
                    ts = np.linspace(u0, u1, max(2, int(abs(u1 - u0) * math.hypot(*d) * 3)))
                    pts = a[None] + ts[:, None] * d[None]
                    ok = ~((pts[:, 0] > x0) & (pts[:, 0] < x1) & (pts[:, 1] > y0) & (pts[:, 1] < y1))
                    i = 0
                    while i < len(ts):
                        if ok[i]:
                            j = i
                            while j + 1 < len(ts) and ok[j + 1]:
                                j += 1
                            nxt.append((ts[i], ts[j]))
                            i = j + 1
                        else:
                            i += 1
                parts = nxt
            for u0, u1 in parts:
                if (u1 - u0) * math.hypot(*d) >= 2.2:
                    out.append((0.7, np.array([a + u0 * d, a + u1 * d])))
    return out


def _strokes(text):
    out = []
    for line in text.splitlines():
        line = line.split("#")[0].split()
        if len(line) >= 3:
            out.append((float(line[0]), np.array([[float(v) for v in p.split(",")] for p in line[1:]], np.float64)))
    return out


def monastery():
    """The hand-set lines as strokes: {'sky': the skyline's piece, 'ink': [(weight, points)], 'red': the same,
    'tiles': the same (the lines down the roofs), 'windows': ink strokes, 'shade': [(ink, polygon)]}."""
    win = []
    for line in M_WINDOWS.splitlines():
        v = [float(t) for t in line.split("#")[0].split()]
        if len(v) != 4:
            continue
        x0, x1, top, foot = v
        if x1 - x0 <= 2.4:
            xm = (x0 + x1) / 2
            win.append((min(1.65, 0.75 + 0.55 * (x1 - x0)), np.array([(xm, foot), (xm, top)])))
        else:
            win.append((0.7, np.array([(x0, foot), (x0, top), (x1, top), (x1, foot), (x0, foot)])))
            n = max(1, int(round((x1 - x0) / 1.45)))
            for i in range(n):
                x = x0 + (x1 - x0) * (i + 0.5) / n
                win.append((1.3, np.array([(x, foot - 0.4), (x, top + 0.4)])))
    return {"sky": np.array(M_SKY, np.float64), "ink": _strokes(M_INK), "red": _strokes(M_RED), "tiles": _tiles(np.random.default_rng(1388)), "windows": win, "shade": M_SHADE}


KINDS = ["outline", "structure", "bed", "hatch", "cross", "scrub", "ridge", "building", "roof"]
FIRST = ("outline", "ridge")  # on the sheet from the first frame: in the page's markup, not in rock.bin
K = {k: i for i, k in enumerate(KINDS)}

# What a pen does (working px).
PEN = 0.74  # the hatching line's width as the tone sums count it
INK_MAX = 0.34  # the most ink one set of hatching lays
CROSS_FROM = 0.30  # tone beyond this goes to the second set
CROSS_INK = 0.0  # how much of that the second set lays (0: none; the deep shade is carried by heavier lines)
HEAVY = 1.6  # the pen's width in the deepest shade, against 1 at the darkest spacing alone
FINE_OUTLINE = 0.62  # the skyline's pen over the buildings, against 1 over the rock
INK_MIN = 0.055  # less than this and the paper is left open
WHITE_PCT = 70  # the land's lightness at this percentile and above is a lit face: open paper
LIGHT_MIN = 0.042  # (candidate B) the open hatching of lit faces: less ink than this and the paper is left open
LIGHT_MAX = 0.085  # the most the open hatching lays where the photograph's own tone asks for none
LIGHT_SMOOTH = (4.0, 6.0)  # the open hatching reads the tone smoothed this far across the wall and down it
LIGHT_BASE, LIGHT_G, LIGHT_Z = 0.030, 0.045, 0.020  # its ink: by how far below the brightest stone, by how far below its own face; the share of a face left open
HAZE_STEP = (1.1, 0.5)  # a nearer range's silhouette: the step in the haze's value per px that starts a line, and that carries it on
HAZE_PEN = (0.72, 1.25)  # the far ridges' pens, farthest to nearest (the three old lines were all 1)
LIGHT_CAP = 0.10  # the open set never asks for more ink than this (more is the first set's to lay)
LIGHT_FORM = 7.0  # the scale, px, at which the open set reads its tone
LIGHT_PEN = 0.7  # its pen at the widest spacing, against the hatching's 0.86 (the finest the encoding holds)
SHADE_LIFT = 0.6  # how far the deep shade's tone goes towards its own range (0: the photograph's, flat and dark)


def log(*a):
    print(*a, file=sys.stderr, flush=True)


# --------------------------------------------------------------------------------------------- reading


def load(archive: Path):
    src = archive / SOURCE
    im = Image.open(src).convert("RGB")
    full = np.asarray(im)
    fh, fw = full.shape[:2]
    H = round(W * fh / fw)
    a = cv2.resize(full, (W, H), interpolation=cv2.INTER_AREA)
    b = cv2.resize(full, (W * FINE, H * FINE), interpolation=cv2.INTER_AREA)
    return {"src": src, "full": full, "a": a, "b": b, "H": H, "fw": fw, "fh": fh}


def lab_of(rgb):
    return cv2.cvtColor(rgb[..., ::-1].copy(), cv2.COLOR_BGR2LAB).astype(np.float32)


def fill_small(mask: np.ndarray, max_area: int) -> np.ndarray:
    """Set to True every False island smaller than max_area."""
    n, lab, stats, _ = cv2.connectedComponentsWithStats((~mask).astype(np.uint8), connectivity=4)
    small = np.where(stats[:, cv2.CC_STAT_AREA] < max_area)[0]
    small = small[small != 0]
    out = mask.copy()
    out[np.isin(lab, small)] = True
    return out


def sky_mask(rgb: np.ndarray, scale: float) -> np.ndarray:
    """The haze: sky and far ridges. Cool and light, joined to the top of the frame (or to its right edge,
    where a strip of the plain shows past the rock)."""
    lab = lab_of(cv2.GaussianBlur(rgb, (0, 0), 0.8 * scale))
    L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
    cool = ((L > 150) & (B < 132) & (A < 131)) | ((L > 108) & (B < 126.5) & (A < 126.5))
    cool = cv2.morphologyEx(cool.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)).astype(bool)
    n, lab_i, stats, _ = cv2.connectedComponentsWithStats(cool.astype(np.uint8), connectivity=4)
    h, w = cool.shape
    keep = np.zeros(n, bool)
    for i in range(1, n):
        x, y, cw, ch, area = stats[i]
        top = y == 0
        right = x + cw == w and y < 0.6 * h and area > 60 * scale * scale
        keep[i] = top or right
    sky = keep[lab_i]
    # birds and specks inside the haze are haze; specks of haze inside the land are land
    sky = fill_small(sky, int(900 * scale * scale))
    land = fill_small(~sky, int(400 * scale * scale))
    # the land is what is joined to the foot of the frame
    n, lab_i, stats, _ = cv2.connectedComponentsWithStats(land.astype(np.uint8), connectivity=8)
    biggest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    return lab_i != biggest


# --------------------------------------------------------------------------------------------- lines


def smooth_line(pts: np.ndarray, sigma: float, closed=False) -> np.ndarray:
    """A polyline's points moved to their Gaussian average along it (ends held)."""
    if len(pts) < 5 or sigma <= 0:
        return pts
    r = max(1, int(3 * sigma))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    out = np.empty_like(pts)
    for c in range(2):
        v = pts[:, c]
        p = np.concatenate([v[-r:], v, v[:r]]) if closed else np.concatenate([2 * v[0] - v[r:0:-1], v, 2 * v[-1] - v[-2:-r - 2:-1]])
        out[:, c] = np.convolve(p, k, mode="valid")
    if not closed:
        out[0], out[-1] = pts[0], pts[-1]
    return out


def length(pts: np.ndarray) -> float:
    return float(np.hypot(*np.diff(pts, axis=0).T).sum()) if len(pts) > 1 else 0.0


def simplify(pts: np.ndarray, tol: float) -> np.ndarray:
    """Douglas-Peucker."""
    if len(pts) < 3:
        return pts
    out = cv2.approxPolyDP(pts.astype(np.float32).reshape(-1, 1, 2), tol, False).reshape(-1, 2)
    return out.astype(np.float64)


def contour_lines(mask: np.ndarray, scale: float, sigma: float, min_len: float, border: float = 1.5):
    """The boundary of a mask as smooth open lines in working px: traced at the mask's own scale, each point
    moved to where the blurred mask crosses a half, then smoothed along the line. Runs along the frame's edge
    are dropped."""
    soft = cv2.GaussianBlur(mask.astype(np.float32), (0, 0), 1.2)
    gx = cv2.Sobel(soft, cv2.CV_32F, 1, 0, ksize=3) / 8
    gy = cv2.Sobel(soft, cv2.CV_32F, 0, 1, ksize=3) / 8
    cs, _ = cv2.findContours((soft > 0.5).astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    h, w = mask.shape
    out = []
    for c in cs:
        p = c.reshape(-1, 2).astype(np.float64)
        if len(p) < 8:
            continue
        xi = p[:, 0].astype(int)
        yi = p[:, 1].astype(int)
        g2 = gx[yi, xi] ** 2 + gy[yi, xi] ** 2 + 1e-6
        d = (0.5 - soft[yi, xi]) / g2
        d = np.clip(d, -1.0 / np.sqrt(g2), 1.0 / np.sqrt(g2))
        p[:, 0] += np.clip(d * gx[yi, xi], -1, 1)
        p[:, 1] += np.clip(d * gy[yi, xi], -1, 1)
        edge = (p[:, 0] < border) | (p[:, 1] < border) | (p[:, 0] > w - 1 - border) | (p[:, 1] > h - 1 - border)
        if edge.all():
            continue
        # open the closed contour at a frame-edge point, then split at the frame's edge
        if edge.any():
            k = int(np.argmax(edge))
            p = np.roll(p, -k, axis=0)
            edge = np.roll(edge, -k)
            runs, cur = [], []
            for q, e in zip(p, edge):
                if e:
                    if len(cur) > 3:
                        runs.append(np.array(cur))
                    cur = []
                else:
                    cur.append(q)
            if len(cur) > 3:
                runs.append(np.array(cur))
            closed = False
        else:
            runs, closed = [p], True
        for r in runs:
            r = smooth_line(r, sigma * scale, closed) / scale
            if closed:
                r = np.vstack([r, r[:1]])
            if length(r) >= min_len:
                out.append(r)
    return out


def square_up(p: np.ndarray, eps=0.3, long=3.0, reach=3.2) -> np.ndarray:
    """A traced line whose straight runs are made straight and whose corners between two straight runs are
    made square: each run of at least `long` px that Douglas and Peucker keep as one side is fitted to the
    traced points along it, and where two such runs meet within `reach` px the rounded corner between them is
    replaced by the point where the fitted lines cross. Everything else (trees, rock) is left as traced."""
    if len(p) < 8:
        return p
    ap = cv2.approxPolyDP(p.astype(np.float32).reshape(-1, 1, 2), eps, False).reshape(-1, 2)
    idx = []
    j = 0
    for q in ap:  # the kept points' places in p, in order
        d = np.abs(p[j:, 0] - q[0]) + np.abs(p[j:, 1] - q[1])
        j = j + int(np.argmin(d))
        idx.append(j)
    cum = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    runs = []  # (i0, i1, line or None)
    for a, b in zip(idx[:-1], idx[1:]):
        line = None
        if cum[b] - cum[a] >= long and b - a >= 6:
            m = max(1, int(round((b - a) * 0.12)))
            vx, vy, x0, y0 = cv2.fitLine(p[a + m : b - m + 1].astype(np.float32), cv2.DIST_L2, 0, 0.01, 0.01).ravel()
            line = (float(x0), float(y0), float(vx), float(vy))
        runs.append((a, b, line))

    def foot(line, q):
        x0, y0, vx, vy = line
        t = (q[0] - x0) * vx + (q[1] - y0) * vy
        return np.array([x0 + t * vx, y0 + t * vy])

    def cross(l1, l2):
        x1, y1, ux, uy = l1
        x2, y2, vx, vy = l2
        den = ux * vy - uy * vx
        if abs(den) < 0.3:
            return None
        t = ((x2 - x1) * vy - (y2 - y1) * vx) / den
        return np.array([x1 + t * ux, y1 + t * uy])

    out = []
    n = len(runs)
    i = 0
    while i < n:
        a, b, line = runs[i]
        if line is None:
            out.extend(p[a:b])
            i += 1
            continue
        if not out:
            out.append(foot(line, p[a]))
        # the next straight run, if the stretch between is only a rounded corner
        j = i + 1
        while j < n and runs[j][2] is None and cum[runs[j][1]] - cum[b] < reach:
            j += 1
        nxt = runs[j] if j < n and runs[j][2] is not None and cum[runs[j][0]] - cum[b] < reach else None
        c = cross(line, nxt[2]) if nxt else None
        if c is not None and math.hypot(*(c - p[(b + nxt[0]) // 2])) < 2.5:
            out.append(c)
            i = j
        else:
            out.append(foot(line, p[b]))
            i += 1
    out.append(p[-1] if runs[-1][2] is None else foot(runs[-1][2], p[-1]))
    return np.array(out)


class Field:
    """A scalar or direction image with nearest-sample lookups for the tracers."""

    def __init__(self, a):
        self.a = a
        self.h, self.w = a.shape[:2]

    def at(self, x, y):
        xi, yi = int(x), int(y)
        if xi < 0 or yi < 0 or xi >= self.w or yi >= self.h:
            return 0.0
        return self.a[yi, xi]

    def bil(self, x, y):
        if x < 0 or y < 0 or x >= self.w - 1 or y >= self.h - 1:
            return 0.0
        x0, y0 = int(x), int(y)
        fx, fy = x - x0, y - y0
        a = self.a
        return (a[y0, x0] * (1 - fx) + a[y0, x0 + 1] * fx) * (1 - fy) + (a[y0 + 1, x0] * (1 - fx) + a[y0 + 1, x0 + 1] * fx) * fy


def follow_lines(strength, tx, ty, *, hi, lo, min_len, max_len=2000, allow=None, gap=4, clear=2, turn=0.72, step=1.0, seeds_step=3):
    """Lines of a strength image followed along a direction field: from the strongest places outwards, each
    step taken along the direction and then moved onto the crest across it, on while the strength holds (short
    weak gaps are bridged). Returns [(points, mean strength)], longest and strongest first."""
    h, w = strength.shape
    S = Field(strength)
    TX, TY = Field(tx), Field(ty)
    taken = np.zeros((h, w), np.uint8)
    # seeds: local maxima above hi, strongest first
    dil = cv2.dilate(strength, np.ones((seeds_step * 2 + 1,) * 2, np.uint8))
    ys, xs = np.where((strength >= dil - 1e-9) & (strength > hi) & (allow if allow is not None else True))
    order = np.argsort(-strength[ys, xs])
    out = []

    def walk(x, y, sgn):
        dx, dy = sgn * TX.at(x, y), sgn * TY.at(x, y)
        pts, vals, weak = [], [], 0
        n = 0
        while n < max_len:
            n += 1
            nx, ny = x + step * dx, y + step * dy
            if nx < 2 or ny < 2 or nx > w - 3 or ny > h - 3:
                break
            if allow is not None and not allow[int(ny), int(nx)]:
                break
            # onto the crest: the strongest of three places across the line, by a parabola
            px, py = -dy, dx
            s0 = S.bil(nx, ny)
            sm = S.bil(nx - px, ny - py)
            sp = S.bil(nx + px, ny + py)
            den = sm - 2 * s0 + sp
            if den < -1e-9:
                o = max(-0.6, min(0.6, 0.5 * (sm - sp) / den))
                nx, ny = nx + o * px, ny + o * py
                s0 = S.bil(nx, ny)
            if taken[int(ny), int(nx)]:
                break
            c, s = TX.at(nx, ny), TY.at(nx, ny)
            dot = c * dx + s * dy
            if dot < 0:
                c, s, dot = -c, -s, -dot
            if dot < turn:
                break
            if s0 < lo:
                weak += 1
                if weak > gap:
                    break
            else:
                weak = 0
            # the pen has some inertia
            dx, dy = 0.5 * dx + 0.5 * c, 0.5 * dy + 0.5 * s
            m = math.hypot(dx, dy) or 1.0
            dx, dy = dx / m, dy / m
            x, y = nx, ny
            pts.append((x, y))
            vals.append(s0)
        if weak:
            pts, vals = pts[: len(pts) - weak], vals[: len(vals) - weak]
        return pts, vals

    for i in order:
        x, y = float(xs[i]), float(ys[i])
        if taken[int(y), int(x)]:
            continue
        f, fv = walk(x, y, 1)
        b, bv = walk(x, y, -1)
        pts = np.array(b[::-1] + [(x, y)] + f, np.float64)
        vals = bv[::-1] + [float(strength[int(y), int(x)])] + fv
        if len(pts) < 3:
            taken[int(y), int(x)] = 1
            continue
        cv2.polylines(taken, [np.round(pts).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=2 * clear + 1)
        if length(pts) >= min_len:
            out.append((pts, float(np.mean(vals))))
    out.sort(key=lambda r: -length(r[0]) * r[1])
    return out


# --------------------------------------------------------------------------------------------- fields


def tensor_angle(L, sigma_d, sigma_i):
    """The direction of least change in a window (radians, modulo pi: along the streak, the bed, the leaf's
    edge), how sure it is (0..1) and how strong (the structure tensor's trace)."""
    g = cv2.GaussianBlur(L, (0, 0), sigma_d)
    gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3)
    jxx = cv2.GaussianBlur(gx * gx, (0, 0), sigma_i)
    jyy = cv2.GaussianBlur(gy * gy, (0, 0), sigma_i)
    jxy = cv2.GaussianBlur(gx * gy, (0, 0), sigma_i)
    ang = 0.5 * np.arctan2(2 * jxy, jxx - jyy) + np.pi / 2  # across the mean gradient
    tr = jxx + jyy
    coh = np.sqrt((jxx - jyy) ** 2 + 4 * jxy * jxy) / (tr + 1e-6)
    return ang.astype(np.float32), coh.astype(np.float32), tr.astype(np.float32)


def hessian_lines(L, sigma):
    """Dark lines at one width: strength (the second derivative across the line, scaled) and the direction
    along it."""
    g = cv2.GaussianBlur(L, (0, 0), sigma)
    dxx = cv2.Sobel(g, cv2.CV_32F, 2, 0, ksize=3)
    dyy = cv2.Sobel(g, cv2.CV_32F, 0, 2, ksize=3)
    dxy = cv2.Sobel(g, cv2.CV_32F, 1, 1, ksize=3) / 4
    # eigenvalues of [[dxx, dxy], [dxy, dyy]]
    tr = dxx + dyy
    df = np.sqrt((dxx - dyy) ** 2 + 4 * dxy * dxy)
    l1 = 0.5 * (tr + df)  # the larger: positive across a dark line
    l2 = 0.5 * (tr - df)
    strength = np.maximum(l1, 0) * sigma * sigma
    # a line, not a blob: the other curvature is small
    strength *= np.clip(1 - np.abs(l2) / (np.abs(l1) + 1e-6), 0, 1)
    # the eigenvector of l1 is across the line; along it is perpendicular
    ax = 0.5 * np.arctan2(2 * dxy, dxx - dyy)
    return strength.astype(np.float32), (ax + np.pi / 2).astype(np.float32)


# --------------------------------------------------------------------------------------------- hatching


_DISCS = {}


def _disc(r: int) -> np.ndarray:
    d = _DISCS.get(r)
    if d is None:
        y, x = np.ogrid[-r : r + 1, -r : r + 1]
        d = _DISCS[r] = (x * x + y * y) <= r * r
    return d


def hatch(angle, sep, allow, barrier, *, sep_max, dtest=0.62, step=1.0, min_len=7.0, min_len_k=0.0, max_steps=900, grid=7, OS=2, seed=7, occ=None, pad=None, seed_test=0.93):
    """Evenly spaced streamlines (Jobard and Lefer, 1997) of a direction field, the spacing varying over the
    sheet: `sep` is the distance wanted between neighbouring lines at each place (more than sep_max: none).
    A line runs on along the field until it leaves `allow`, meets `barrier`, comes within dtest of the wanted
    distance to a line already down, or reaches paper that wants none. Returns the lines (float arrays, n by 2)
    and the occupancy raster (OS x the image), so a later call can keep clear of these."""
    h, w = angle.shape
    PAD = int(sep_max * OS) + 4 if pad is None else pad
    if occ is None:
        occ = np.zeros((h * OS + 2 * PAD, w * OS + 2 * PAD), np.uint8)
    ca, sa = np.cos(angle), np.sin(angle)
    rng = np.random.default_rng(seed)
    lines = []

    def free(x, y, d):
        r = int(d * OS + 0.5)
        if r < 1:
            r = 1
        xi, yi = int(x * OS) + PAD, int(y * OS) + PAD
        return not (occ[yi - r : yi + r + 1, xi - r : xi + r + 1] & _disc(r)).any()

    def run(x, y, sgn, own):
        # `own`: the fine cells this line has passed, with the step at which it did (a line in a field that
        # turns in a ring would otherwise wind round itself for ever)
        xi, yi = int(x), int(y)
        dx, dy = sgn * ca[yi, xi], sgn * sa[yi, xi]
        pts = []
        for n_ in range(max_steps):
            mx, my = x + 0.5 * step * dx, y + 0.5 * step * dy
            mxi, myi = int(mx), int(my)
            if mxi < 0 or myi < 0 or mxi >= w or myi >= h:
                break
            c, s = ca[myi, mxi], sa[myi, mxi]
            if c * dx + s * dy < 0:
                c, s = -c, -s
            nx, ny = x + step * c, y + step * s
            nxi, nyi = int(nx), int(ny)
            if nxi < 1 or nyi < 1 or nxi >= w - 1 or nyi >= h - 1 or not allow[nyi, nxi]:
                break
            if barrier[int(ny * OS), int(nx * OS)]:
                break
            sp = sep[nyi, nxi]
            if sp > sep_max or not free(nx, ny, dtest * sp):
                break
            cx_, cy_ = int(nx * OS), int(ny * OS)
            back = n_ - int(2 * sp * OS / step) - 6
            hit = False
            for oy in (-1, 0, 1):
                for ox in (-1, 0, 1):
                    was = own.get((cx_ + ox, cy_ + oy))
                    if was is not None and (was[0] != sgn or was[1] < back):
                        hit = True
            if hit:
                break
            own[(cx_, cy_)] = (sgn, n_)
            x, y, dx, dy = nx, ny, c, s
            pts.append((x, y))
        return pts

    def lay(x, y):
        xi, yi = int(x), int(y)
        if xi < 1 or yi < 1 or xi >= w - 1 or yi >= h - 1 or not allow[yi, xi]:
            return None
        sp = sep[yi, xi]
        if sp > sep_max or barrier[int(y * OS), int(x * OS)] or not free(x, y, seed_test * sp):
            return None
        own = {}
        f = run(x, y, 1, own)
        b = run(x, y, -1, own)
        pts = np.array(b[::-1] + [(x, y)] + f, np.float64)
        if len(pts) < 3 or length(pts) < max(min_len, min_len_k * sp):
            return None
        cv2.polylines(occ, [np.round(pts * OS + PAD).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=1)
        lines.append(pts)
        return pts

    queue = collections.deque()

    def offer(pts):
        # candidates one spacing to either side, every few steps along the line
        k = 0
        while k < len(pts):
            x, y = pts[k]
            xi, yi = int(x), int(y)
            sp = float(sep[yi, xi])
            if sp <= sep_max:
                nx, ny = -sa[yi, xi], ca[yi, xi]
                queue.append((x + nx * sp, y + ny * sp))
                queue.append((x - nx * sp, y - ny * sp))
            k += max(2, int(min(sp, sep_max) * 0.75))

    # first seeds: a jittered grid, the darkest places first, each then growing its neighbours
    ys, xs = np.mgrid[grid // 2 : h : grid, grid // 2 : w : grid]
    xs = (xs + rng.uniform(-grid / 3, grid / 3, xs.shape)).ravel()
    ys = (ys + rng.uniform(-grid / 3, grid / 3, ys.shape)).ravel()
    ok = allow[np.clip(ys.astype(int), 0, h - 1), np.clip(xs.astype(int), 0, w - 1)]
    xs, ys = xs[ok], ys[ok]
    order = np.argsort(sep[np.clip(ys.astype(int), 0, h - 1), np.clip(xs.astype(int), 0, w - 1)], kind="stable")
    for i in order:
        p = lay(float(xs[i]), float(ys[i]))
        if p is not None:
            offer(p)
        while queue:
            qx, qy = queue.popleft()
            q = lay(qx, qy)
            if q is not None:
                offer(q)
    return lines, occ


def cut(lines, rng, lo, hi, gap, min_len):
    """Long streamlines cut into pen strokes of varying length, a small lift between them."""
    out = []
    for pts in lines:
        d = np.hypot(*np.diff(pts, axis=0).T)
        s = np.concatenate([[0], np.cumsum(d)])
        total = s[-1]
        a = 0.0
        while a < total - 1e-6:
            b = a + rng.uniform(lo, hi)
            if total - b < lo * 0.5:
                b = total
            i0, i1 = np.searchsorted(s, a), np.searchsorted(s, min(b, total), side="right")
            seg = pts[max(0, i0 - (1 if i0 and s[i0] > a else 0)) : i1]
            if len(seg) >= 2 and length(seg) >= min_len:
                out.append(seg)
            a = b + gap * rng.uniform(0.6, 1.4)
    return out


def family_fields(L, sigma_d=1.3, sigma_t=3.0, sigma_f=9.0):
    """The rock's two grains as direction fields: along the streaks (down the wall, up to about 50 degrees
    off the vertical) and along the beds (across it). Each is the windowed direction of least change, averaged
    over the places where that family is the one the rock shows; where it shows neither, straight down and
    straight across."""
    ang, coh, tr = tensor_angle(L, sigma_d, sigma_t)
    wgt = coh * np.sqrt(tr)
    wgt = wgt / (np.percentile(wgt, 99) + 1e-6)
    up = np.abs(np.sin(ang))  # 1: runs straight down the wall
    m_s = np.clip((up - 0.62) / 0.2, 0, 1)
    m_b = np.clip((0.78 - up) / 0.2, 0, 1)
    floor = 0.02

    def fam(m, default):
        c = cv2.GaussianBlur(np.cos(2 * ang) * wgt * m, (0, 0), sigma_f) + floor * math.cos(2 * default)
        s = cv2.GaussianBlur(np.sin(2 * ang) * wgt * m, (0, 0), sigma_f) + floor * math.sin(2 * default)
        return (0.5 * np.arctan2(s, c)).astype(np.float32)

    return fam(m_s, math.pi / 2), fam(m_b, 0.0)


def tone_of(L, land):
    """How much ink each place wants (0..about 0.55): the photograph's tone through a curve that leaves the
    lit faces open, plus a little where a place is darker than the rock around it (a streak on a lit face)."""
    Lb = cv2.bilateralFilter(L, 9, 20, 4)
    # a dark line thinner than a few px (a crack, a bed) is a line for the structure pen, not a tone to hatch
    Lb = cv2.GaussianBlur(cv2.morphologyEx(Lb, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))), (0, 0), 1.2)
    white = float(np.percentile(L[land], WHITE_PCT))
    # in deep shade a draughtsman lets his eye adjust: there the tone is taken part way towards the shade's own
    # range (contrast-limited adaptive equalisation), so a dark mass keeps its form and is not one flat black
    eq = cv2.createCLAHE(clipLimit=2.4, tileGridSize=(5, 4)).apply(np.clip(Lb, 0, 255).astype(np.uint8)).astype(np.float32)
    deep = np.clip((white * 0.75 - Lb) / (white * 0.5), 0, 1)
    Lb = Lb + SHADE_LIFT * deep * (np.minimum(eq, white) - Lb)
    t = np.clip((white - Lb) / (white - 6), 0, 1)
    wide = cv2.GaussianBlur(np.minimum(Lb, white + 20), (0, 0), 14)
    local = np.clip((wide - Lb - 4) / 24, 0, 1)
    return (0.50 * t ** 1.15 + 0.17 * local * (1 - t)).astype(np.float32), white


def light_of(L, rock, T, white):
    """(candidate B) The ink a lit or mid-tone face wants, where `tone_of` asks for none: each face read against
    itself. The lightness is taken relative to the lit rock around it (a windowed mean and spread over the
    lit rock alone, so the dark mass beside a face does not make the whole face read as bright), and a little
    is added for how far the place is below the brightest stone, so a grey shelf carries more than a sunlit
    wall. It is smoothed further down the wall than across it, so a flute keeps its width and a line its
    length. The brightest part of every face stays under LIGHT_MIN: open paper, where the lines break."""
    Lb = cv2.bilateralFilter(L, 9, 20, 4)
    Lb = cv2.morphologyEx(Lb, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    Lb = cv2.GaussianBlur(Lb, (0, 0), sigmaX=LIGHT_SMOOTH[0], sigmaY=LIGHT_SMOOTH[1])
    m = (rock & (T < 0.12)).astype(np.float32)
    sig = 34
    n = cv2.GaussianBlur(m, (0, 0), sig) + 1e-3
    mean = cv2.GaussianBlur(Lb * m, (0, 0), sig) / n
    var = cv2.GaussianBlur((Lb - mean) ** 2 * m, (0, 0), sig) / n
    z = (mean - Lb) / np.maximum(np.sqrt(var), 10.0)  # darker than its face: positive
    top = float(np.percentile(L[rock], 98))
    g = np.clip((top - Lb) / (top - white), 0, 1)  # 0 the brightest stone, 1 where tone_of begins
    light = np.minimum(LIGHT_BASE + LIGHT_G * g + LIGHT_Z * np.clip(z, -1.5, 2.0), LIGHT_MAX)
    return light.astype(np.float32), {"top_L": round(top, 1)}


FIELD = ((0xCD, 0xE4, 0xED), (0xD7, 0xE8, 0xDC))  # the previews' ground, top and foot: the lab page's pale field


def render(strokes, H, px_w, colours, ss=4, kinds=None, dpr=2.0, ref_w=800.0, until=None, tails=()):
    """A picture of the strokes as the page draws them, px_w device px wide (for looking, not for the page):
    drawn ss times larger with whole-pixel pens and reduced, so a pen's width is right to 1/ss of a device px.
    On the lab page's field, since the page paints no ground of its own; the far ridges at their alpha."""
    sc = px_w * ss / W
    h = round(H * sc)
    t = np.linspace(0, 1, h, dtype=np.float32)[:, None, None]
    img = (np.array(FIELD[0][::-1], np.float32) * (1 - t) + np.array(FIELD[1][::-1], np.float32) * t).repeat(px_w * ss, axis=1).astype(np.uint8)
    far = np.zeros(img.shape[:2], np.uint8)
    css = px_w / dpr / ref_w  # the page scales its pens with the drawing
    for kind, pts, weight, t0 in strokes:
        name = KINDS[kind]
        if (kinds and name not in kinds) or (until is not None and t0 > until):
            continue
        w = max(1, round(WIDTHS[name] * weight * css * dpr * ss))
        q = [np.round(pts * sc * 16).astype(np.int32).reshape(-1, 1, 2)]
        if name == "ridge":
            cv2.polylines(far, q, False, 255, w, cv2.LINE_AA, shift=4)
        else:
            cv2.polylines(img, q, False, (colours["roof"] if name == "roof" else colours["ink"])[::-1], w, cv2.LINE_AA, shift=4)
    for kind, poly in tails:
        q = [np.round(poly * sc * 16).astype(np.int32).reshape(-1, 1, 2)]
        if KINDS[kind] == "ridge":
            cv2.fillPoly(far, q, 255, cv2.LINE_AA, shift=4)
        else:
            cv2.fillPoly(img, q, colours["ink"][::-1], cv2.LINE_AA, shift=4)
    a = (far.astype(np.float32) / 255 * RIDGE_INK)[..., None]
    img = (img * (1 - a) + np.array(colours["ink"][::-1], np.float32) * a).astype(np.uint8)
    return cv2.resize(img, (px_w, round(H * sc / ss)), interpolation=cv2.INTER_AREA)


# the pens' widths, CSS px, on a drawing 800 px wide (the page scales them with the drawing)
WIDTHS = {"outline": 1.15, "structure": 0.8, "bed": 0.55, "hatch": 0.5, "cross": 0.45, "scrub": 0.5, "ridge": 0.6, "building": 0.5, "roof": 0.55}
RIDGE_INK = 0.45  # the far ridges are drawn in the ink at this alpha, so they hold on whatever pale ground the band is laid over


# --------------------------------------------------------------------------------------------- the parts

# The near rock (lower right): a rough line along its edge, by eye; the edge itself is then found in the
# photograph (GrabCut between the rock's dark stone and the lit wall behind it).
NEAR_EDGE = [(430, 1528), (470, 1400), (520, 1310), (570, 1270), (640, 1230), (690, 1200), (760, 1175), (800, 1150), (850, 1090), (900, 1040), (940, 990), (1000, 925), (1050, 890), (1104, 862)]


def near_rock(a: np.ndarray) -> np.ndarray:
    h, w = a.shape[:2]

    def poly(off):
        pts = [(x + off, y + off) for x, y in NEAR_EDGE]
        return np.array(pts + [(w + 200, NEAR_EDGE[-1][1] + off), (w + 200, h + 200), (NEAR_EDGE[0][0] + off, h + 200)], np.int32)

    m = np.full((h, w), cv2.GC_BGD, np.uint8)
    cv2.fillPoly(m, [poly(-28)], cv2.GC_PR_BGD)
    cv2.fillPoly(m, [poly(0)], cv2.GC_PR_FGD)
    cv2.fillPoly(m, [poly(30)], cv2.GC_FGD)
    y0, x0 = 780, 350
    img = cv2.GaussianBlur(a[..., ::-1].copy(), (0, 0), 1.0)
    mm = m[y0:, x0:].copy()
    cv2.setRNGSeed(5)
    cv2.grabCut(img[y0:, x0:], mm, None, np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_MASK)
    near = np.zeros((h, w), bool)
    near[y0:, x0:] = (mm == cv2.GC_FGD) | (mm == cv2.GC_PR_FGD)
    near = cv2.morphologyEx(near.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)).astype(bool)
    near = fill_small(near, 3000)
    return ~fill_small(~near, 3000)


def veg_mask(a: np.ndarray, lab: np.ndarray) -> np.ndarray:
    """Leaves: the green and yellow-green of the frame (its shadows are graded teal, so a dark bush in shade
    is not told from dark rock, and is hatched as shade)."""
    A, B = lab[..., 1], lab[..., 2]
    m = ((B - 128) > 13) & ((A - 128) < 0.3 * (B - 128)) & (lab[..., 0] > 38)
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))).astype(bool)
    n, lab_i, stats, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=8)
    small = np.where(stats[:, cv2.CC_STAT_AREA] < 30)[0]
    m[np.isin(lab_i, small[small != 0])] = False
    return m


def ridges(L, sky, count=3):
    """The far ridges: the strongest tonal steps inside the haze, each followed as one line."""
    inner = cv2.erode(sky.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)
    g = cv2.GaussianBlur(L, (0, 0), 2.6)
    gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3) / 8
    gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3) / 8
    # a ridge is darker below: only steps that darken downwards
    gm = np.where(gy < 0, np.hypot(gx, gy), 0).astype(np.float32)
    m = np.hypot(gx, gy) + 1e-6
    v = gm[inner]
    res = follow_lines(gm, -gy / m, gx / m, hi=float(np.percentile(v, 97)), lo=float(np.percentile(v, 86)), min_len=110, allow=inner, gap=10, turn=0.6, clear=5)
    out = []
    for pts, s in res[:count]:
        p = smooth_line(pts, 3.5)
        if p[0, 0] > p[-1, 0]:
            p = p[::-1]
        out.append(p)
    return out


def haze_layers(a, sky, most=6):
    """(candidate B) The far ranges, one silhouette to a layer of haze. Each range is paler and less blue than
    the one in front of it, so the haze is read as one value, lightness and blueness together (`v`: high in the
    open sky, lower with every nearer range). The open sky is cut from the ranges at a level of that value
    (Otsu's cut of the haze, eased towards the sky), and the top of what is left is the farthest silhouette:
    one line, the frame's width. Clouds lie above that line and are never looked at. Below it, a nearer
    range begins where the value steps down going down the sheet; each such step is followed as one line.
    Returns [(points, pen)], the farthest first and lightest, the pen heavier the nearer (darker, bluer) the
    range under the line."""
    lab = lab_of(cv2.GaussianBlur(a, (0, 0), 1.2))
    v = (lab[..., 0] + 2 * (lab[..., 1] - 128) + 2 * (lab[..., 2] - 128)).astype(np.float32)
    h, w = v.shape
    vs = cv2.GaussianBlur(v, (0, 0), 3.0)
    thr, _ = cv2.threshold(np.clip(vs[sky], 0, 255).astype(np.uint8).reshape(-1, 1), 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    m = sky & (vs < thr + 7)
    n, lab_i, stats, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=8)
    if n < 2:
        return []
    ranges = lab_i == 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    # holes (a snow cap as pale as the sky) belong to the range
    inv = (~ranges).astype(np.uint8)
    n, lab_i, stats, _ = cv2.connectedComponentsWithStats(inv, connectivity=4)
    for i in range(1, n):
        x, y, cw, ch, area = stats[i]
        if y > 0 and area < 3000:
            ranges[lab_i == i] = True
    out = []
    cols = np.where(ranges.any(axis=0))[0]
    top = np.array([[x, np.argmax(ranges[:, x])] for x in cols], np.float64)
    # one line, broken only where the silhouette is not there (a column with none, or a jump of an overhang)
    i = 0
    while i < len(top):
        j = i
        while j + 1 < len(top) and top[j + 1, 0] - top[j, 0] == 1 and abs(top[j + 1, 1] - top[j, 1]) < 9:
            j += 1
        if j - i > 80:
            seg = top[i : j + 1]
            out.append((smooth_line(seg, 3.0), 0.0, float(np.mean([vs[min(h - 1, int(y) + 8), int(x)] for x, y in seg[:: max(1, len(seg) // 24)]]))))
        i = j + 1
    # the nearer ranges: where the value steps down, going down
    v2 = cv2.GaussianBlur(v, (0, 0), 2.2)
    gx = cv2.Sobel(v2, cv2.CV_32F, 1, 0, ksize=3) / 8
    gy = cv2.Sobel(v2, cv2.CV_32F, 0, 1, ksize=3) / 8
    gm = np.where(gy < 0, np.hypot(gx, gy), 0).astype(np.float32)
    mag = np.hypot(gx, gy) + 1e-6
    inner = cv2.erode(ranges.astype(np.uint8), np.ones((15, 15), np.uint8)).astype(bool)
    res = follow_lines(gm, -gy / mag, gx / mag, hi=HAZE_STEP[0], lo=HAZE_STEP[1], min_len=110, allow=inner, gap=10, turn=0.6, clear=6)
    for pts, s_ in res[: most - 1]:
        p = smooth_line(pts, 3.5)
        if p[0, 0] > p[-1, 0]:
            p = p[::-1]
        k = p[:: max(1, len(p) // 12)]
        below = float(np.mean([vs[min(h - 1, int(y) + 8), int(x)] for x, y in k]))
        out.append((p, 1.0, below))
    # pens: by the value of the range under each line
    log('haze layers (length, value under the line):', [(round(length(p)), round(b_)) for p, _, b_ in out])
    lo_v = min(o[2] for o in out)
    hi_v = max(o[2] for o in out)
    return [(p, HAZE_PEN[0] + (HAZE_PEN[1] - HAZE_PEN[0]) * (hi_v - b_) / max(1e-6, hi_v - lo_v)) for p, _, b_ in out]


def structure(L, allow, veg, n_dark, n_edges, lift=1.0):
    """Cracks, narrow streaks and beds (dark lines), and the edges of shaded faces (steps), the strongest
    and longest first. `lift` below 1 raises the shadows before looking (for stone that is all in shade)."""
    ok = allow & ~cv2.dilate(veg.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    if not ok.any():
        return [], []
    if lift != 1.0:
        L = (255 * (L / 255) ** lift).astype(np.float32)
    s1, a1 = hessian_lines(L, 1.1)
    s2, a2 = hessian_lines(L, 2.2)
    use2 = s2 > s1
    st = np.where(use2, s2, s1)
    an = np.where(use2, a2, a1)
    v = st[ok]
    dark = follow_lines(st, np.cos(an), np.sin(an), hi=float(np.percentile(v, 98.5)), lo=float(np.percentile(v, 90)), min_len=26, allow=ok, gap=5)
    Lb = cv2.bilateralFilter(L, 9, 22, 5)
    g = cv2.GaussianBlur(Lb, (0, 0), 1.6)
    gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3) / 8
    gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3) / 8
    gm = np.hypot(gx, gy).astype(np.float32)
    v = gm[ok]
    edges = follow_lines(gm, -gy / (gm + 1e-6), gx / (gm + 1e-6), hi=float(np.percentile(v, 98)), lo=float(np.percentile(v, 90)), min_len=55, allow=ok, gap=4)

    def calm(res, sigma, n):
        # a pen line does not shiver: drop the ones that turn back and forth
        out = []
        for pts, sc in res:
            p = smooth_line(pts, sigma)
            dv = np.diff(p[::3], axis=0)
            ang = np.unwrap(np.arctan2(dv[:, 1], dv[:, 0]))
            wig = float(np.abs(np.diff(ang)).sum()) / max(1.0, length(p)) if len(ang) > 2 else 0.0
            # nor does it curl back on itself (a ring round a boulder or a bush is not a crack)
            straight = math.hypot(*(p[-1] - p[0])) / max(1.0, length(p))
            if wig < 0.055 and straight > 0.45:
                out.append(p)
            if len(out) >= n:
                break
        return out

    return calm(dark, 2.0, n_dark), calm(edges, 2.6, n_edges)


def buildings(d, skyB):
    """What the photograph says of the buildings' surfaces, at its full resolution inside BUILT. The frame is
    read there as a few flat things, each by its colour: tile (red), lit stonework (light and warm), stone in
    shade, leaf, deep shade. Returns, in working px, the masks of tile and of deep shade (the cypresses, the
    shadow under an eave) and the tone of the stone in shade, which `build` hatches upright. (The walls', roofs'
    and windows' own lines were found here too in the first pass, as polygons round the patches of tile and of
    lit stone; at 2x they were a loose sketch, and they are now set by hand: `monastery`.)"""
    full, a = d["full"], d["a"]
    h, w = a.shape[:2]
    k = d["fw"] / W  # full px to a working px
    xs = [p[0] for p in BUILT]
    ys = [p[1] for p in BUILT]
    x0, x1, y0, y1 = int(min(xs) * k), int(max(xs) * k), int(min(ys) * k), int(max(ys) * k)
    crop = full[y0:y1, x0:x1]
    ch_, cw_ = crop.shape[:2]
    off = np.array([x0, y0], np.float64)
    lab = lab_of(cv2.GaussianBlur(crop, (0, 0), 1.2))
    L, A, B = lab[..., 0], lab[..., 1] - 128, lab[..., 2] - 128
    zone = np.zeros((ch_, cw_), np.uint8)
    cv2.fillPoly(zone, [np.round((np.array(BUILT, np.float64) * k - off)).astype(np.int32)], 1)
    zone = zone > 0
    sky = cv2.resize(skyB.astype(np.uint8), None, fx=k / FINE, fy=k / FINE, interpolation=cv2.INTER_NEAREST)[y0:y1, x0:x1] > 0
    e5 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    skyD = cv2.dilate(sky.astype(np.uint8), e5).astype(bool)

    def tidy(m):
        return cv2.morphologyEx(cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, e5), cv2.MORPH_CLOSE, e5).astype(bool)

    red = tidy((A > 15) & (B > 14) & (L > 95) & zone & ~sky)
    green = (B > 13) & (A < 0.3 * B) & (L > 38)
    lit = tidy((L > 150) & (B > 5) & ~red & ~green & ~sky & zone)
    darkleaf = cv2.morphologyEx(((L < 72) & zone & ~skyD).astype(np.uint8), cv2.MORPH_OPEN, e5).astype(bool)

    def to_work(mask):
        m = np.zeros((int(math.ceil(h * k)), int(math.ceil(w * k))), np.float32)
        m[y0:y1, x0:x1] = mask
        return cv2.resize(m, (w, h), interpolation=cv2.INTER_AREA)

    # stone in shade: how much ink it wants (none on a lit face, tile, leaf or sky)
    shade = np.where(zone & ~red & ~green & ~sky & ~lit, 0.30 * np.clip((158 - L) / 100, 0, 1), 0).astype(np.float32)
    return to_work(red.astype(np.float32)) > 0.4, to_work(darkleaf.astype(np.float32)) > 0.5, to_work(shade)


def srgb_lin(v):
    v = np.asarray(v, np.float64) / 255
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def lin_srgb(v):
    v = np.clip(np.asarray(v, np.float64), 0, 1)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055) * 255


def colours(a, lab, sky, land, red):
    """The page's three colours, from the photograph's own pixels (means in linear light).
    Ground: the haze over the far ridges (the sky's lower half), lifted to paper: mixed with white until its
    luminance is GROUND_Y, its hue kept. Ink: the rock's shadows (the land's 8th to 22nd percentile of
    lightness). Roof: the reddest third of the tiles' darker half."""
    GROUND_Y = 0.80
    L = lab[..., 0]
    lin = srgb_lin(a)
    rows = np.where(sky.any(axis=1))[0]
    low = np.zeros_like(sky)
    low[int(rows[0] + 0.5 * (rows[-1] - rows[0])) :] = True
    haze = lin[sky & low].mean(0)
    y = float(haze @ [0.2126, 0.7152, 0.0722])
    kk = (GROUND_Y - y) / (1 - y)
    ground = haze + (1 - haze) * kk
    lo, hi = np.percentile(L[land], [8, 22])
    ink = lin[land & (L >= lo) & (L <= hi)].mean(0)
    redness = lab[..., 1] - 128
    roof = lin[red & (redness >= np.percentile(redness[red], 67)) & (L <= np.percentile(L[red], 50))].mean(0)
    to = lambda c: [int(round(float(x))) for x in lin_srgb(c)]
    return {"ground": to(ground), "ink": to(ink), "roof": to(roof), "haze_sampled": to(haze), "ground_mix_to_white": round(kk, 3)}


# --------------------------------------------------------------------------------------------- the drawing


def no_rests(strokes):
    """The strokes in drawing order with no rest in it: where nothing would begin for more than a moment (the lit
    top of the rock is nearly bare), what follows is brought forward, and the whole is stretched back to its
    length. The order is not changed."""
    REST = 0.004
    strokes = sorted(strokes, key=lambda s: s[3])
    out, shift, prev = [], 0.0, None
    for k, p, w, t in strokes:
        if KINDS[k] in FIRST:
            out.append((k, p, w, 0.0))
            continue
        if prev is not None and t - shift - prev > REST:
            shift = t - prev - REST
        prev = t - shift
        out.append((k, p, w, prev))
    end = max(t for k, p, w, t in out)
    return [(k, p, w, t * 0.992 / end if KINDS[k] not in FIRST else 0.0) for k, p, w, t in out]


def build(d, verbose=True, fade=True):
    a, b, H = d["a"], d["b"], d["H"]
    rng = np.random.default_rng(1832)
    lab = lab_of(a)
    L = lab[..., 0]
    skyB = sky_mask(b, FINE)
    sky = cv2.resize(skyB.astype(np.uint8), (W, H), interpolation=cv2.INTER_AREA) > 0
    land = ~sky
    zone = np.zeros((H, W), np.uint8)
    cv2.fillPoly(zone, [np.array(BUILT, np.int32)], 1)
    zone = zone > 0
    bx0, bx1 = min(x for x, _ in BUILT), max(x for x, _ in BUILT)

    # 1. outline: the skyline (over the buildings with a finer pen and squarer corners), the near rock's edge
    soft = contour_lines(~skyB, FINE, 1.0, 60)
    crisp = contour_lines(~skyB, FINE, 0.45, 60)
    outline = []  # (points, weight)

    def runs(lines, inside):
        out = []
        for p in lines:
            m = (p[:, 0] >= bx0) & (p[:, 0] <= bx1)
            if not inside:
                m = ~m
            i = 0
            while i < len(p):
                if m[i]:
                    j = i
                    while j < len(p) and m[j]:
                        j += 1
                    if j - i > 4:
                        out.append(p[max(0, i - 1) : min(len(p), j + 1)] if not inside else p[i:j])
                    i = j
                else:
                    i += 1
        return out

    for p in runs(soft, False):
        outline.append((p, 1.0))
    mon = monastery()
    hand = mon["sky"]
    for p in runs(crisp, True):
        # over the monastery's own span the traced line gives way to the one set by hand, joined to it at
        # both ends (the hand-set piece starts and ends on the traced line's own points)
        q = p if p[0, 0] <= p[-1, 0] else p[::-1]
        inside = (q[:, 0] >= hand[0, 0]) & (q[:, 0] <= hand[-1, 0])
        if not inside.any():
            outline.append((square_up(p), FINE_OUTLINE))
            continue
        i0 = int(np.argmax(inside))
        i1 = len(q) - 1 - int(np.argmax(inside[::-1]))
        left, right = q[:i0], q[i1 + 1 :]
        mid = hand.copy()
        if len(left):
            mid = np.vstack([left[-1:], mid])
        if len(right):
            mid[-1] = right[0]
        for part in (left, right):  # rock, trees and cypresses: left as traced (squaring was for the roofs)
            if len(part) > 4:
                outline.append((part, FINE_OUTLINE))
        outline.append((mid, FINE_OUTLINE))
    skyline = soft
    near = near_rock(a)
    near_edge = sorted(contour_lines(near, 1, 2.2, 60), key=length)[-1:]
    for p in near_edge:
        outline.append((p, 1.0))
    OS = 2
    lines_r = np.zeros((H * OS, W * OS), np.uint8)
    for p in skyline + near_edge:
        cv2.polylines(lines_r, [np.round(p * OS).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=1)
    by_outline = cv2.resize(cv2.dilate(lines_r, np.ones((9, 9), np.uint8)), (W, H), interpolation=cv2.INTER_NEAREST) > 0

    # 2. structure: the lit rock, then the near rock and the deep shade with their shadows lifted
    veg = veg_mask(a, lab) & land
    inner = cv2.erode(land.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    base = inner & ~zone & ~by_outline
    Lw = cv2.GaussianBlur(L, (0, 0), 6)
    shade_all = near | (Lw < 0.5 * float(np.percentile(L[land], WHITE_PCT)))
    dark, edges = structure(L, base & ~shade_all, veg, 200, 80)
    dark_n, edges_n = structure(L, base & shade_all, veg, 110, 50, lift=0.55)
    cracks, beds, steps = [], [], []
    for p in dark + dark_n:
        dx, dy = abs(p[-1, 0] - p[0, 0]), abs(p[-1, 1] - p[0, 1])
        (cracks if dy > dx else beds).append(p)
    steps = edges + edges_n
    barrier = lines_r.copy()
    for p in steps:
        cv2.polylines(barrier, [np.round(p * OS).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=1)

    # 3. hatching along the streaks, the spacing by tone
    T, white = tone_of(L, land)
    ang_s, ang_b = family_fields(L)
    rock = inner & ~zone & ~veg
    # a speck of stone showing through the leaves is not a face to hatch
    n, lab_i, stats, _ = cv2.connectedComponentsWithStats(rock.astype(np.uint8), connectivity=4)
    rock &= ~np.isin(lab_i, np.where(stats[:, cv2.CC_STAT_AREA] < 90)[0])
    c1 = np.minimum(T, INK_MAX)
    sep1 = np.where(c1 >= INK_MIN, PEN / np.maximum(c1, 1e-3), 1e9).astype(np.float32)
    sep_max_l = PEN / LIGHT_MIN
    pad_l = int(sep_max_l * OS) + 4
    occ = np.zeros((H * OS + 2 * pad_l, W * OS + 2 * pad_l), np.uint8)
    h1, occ = hatch(ang_s, sep1, rock, barrier, sep_max=PEN / INK_MIN, min_len=7, min_len_k=1.6, occ=occ, pad=pad_l)
    hatch1 = cut(h1, rng, 55, 190, 1.2, 5)
    # (candidate B) the lit and mid-tone faces: open hatching along the same grain, in the paper the first set left
    light, light_info = light_of(L, rock, T, white)
    # the open set reads its tone at the scale of a face's form, not of its texture: where the wanted ink changes
    # every few px a line has nowhere to run (the first set leaves such places nearly bare for the same reason)
    T2 = np.maximum(np.minimum(T, LIGHT_CAP), light)
    rk = rock.astype(np.float32)
    T2 = (cv2.GaussianBlur(T2 * rk, (0, 0), LIGHT_FORM) / (cv2.GaussianBlur(rk, (0, 0), LIGHT_FORM) + 1e-3)).astype(np.float32)
    sep_l = np.where(T2 >= LIGHT_MIN, PEN / np.maximum(T2, 1e-3), 1e9).astype(np.float32)
    hl, occ = hatch(ang_s, sep_l, rock, barrier, sep_max=sep_max_l, min_len=22, min_len_k=1.5, occ=occ, pad=pad_l, seed=17, seed_test=0.76)
    rng_l = np.random.default_rng(2832)  # its own chance, so the first set's strokes and everything after them are cut as before
    hatch_l = cut(hl, rng_l, 60, 200, 1.6, 18)
    hatch2 = []
    if CROSS_INK > 0:
        # the deepest shade: a second, sparse set along the beds, in short strokes
        c2 = np.clip(T - CROSS_FROM, 0, 0.25) * CROSS_INK
        sep2 = np.where(c2 >= 0.03, PEN / np.maximum(c2, 1e-3), 1e9).astype(np.float32)
        h2, _ = hatch(ang_b, sep2, rock, barrier, sep_max=PEN / 0.03, min_len=10, seed=11)
        hatch2 = cut(h2, rng, 9, 34, 4.0, 5)

    # 4. scrub: short broken marks round the clumps
    ang_v, _, _ = tensor_angle(L, 1.0, 2.2)
    Lb = cv2.GaussianBlur(L, (0, 0), 1.5)
    cv_ = 0.15 + 0.17 * np.clip((140 - Lb) / 95, 0, 1)
    sepv = (PEN / cv_).astype(np.float32)
    vegs = veg & inner
    hv, _ = hatch(ang_v, sepv, vegs, lines_r, sep_max=PEN / 0.14, min_len=3.5, dtest=0.7, seed=3)
    scrub = cut(hv, rng, 3.5, 10, 3.6, 3)

    # the boulders among the scrub: where lit stone meets leaves there is no hatching to give the stone its
    # edge, so that edge is drawn (the leaves' side of it is left to the scrub's marks)
    stones = []
    clump = cv2.morphologyEx(veg.astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))).astype(bool)
    clump = fill_small(clump, 120) & ~fill_small(~clump, 0)
    n, lab_i, stats, _ = cv2.connectedComponentsWithStats(clump.astype(np.uint8), connectivity=8)
    # (only in the scrub slopes: a lone bush on a ledge would get a ring round it, which is a cartoon's bush)
    clump &= ~np.isin(lab_i, np.where(stats[:, cv2.CC_STAT_AREA] < 2500)[0])
    lit_stone = cv2.GaussianBlur(((T < 0.1) & land & ~veg & ~zone).astype(np.float32), (0, 0), 2.0)
    for p in contour_lines(clump, 1, 2.2, 14):
        xi = np.clip(p[:, 0].astype(int), 0, W - 1)
        yi = np.clip(p[:, 1].astype(int), 0, H - 1)
        keep = (lit_stone[yi, xi] > 0.3) & ~by_outline[yi, xi] & ~zone[yi, xi]
        i = 0
        while i < len(p):
            if keep[i]:
                j = i
                while j < len(p) and keep[j]:
                    j += 1
                if length(p[i:j]) >= 16:
                    stones.append(p[i:j])
                i = j
            else:
                i += 1

    # 5. far ridges
    far_was = ridges(L, sky)  # kept only so the first set's chance falls as it did (see the end of build)
    far = haze_layers(a, sky)

    # 6. buildings
    red, darkleaf, tz = buildings(d, skyB)
    # the cypresses and the deep shade under the eaves: close upright hatching, no outline; the stone in shade:
    # open upright hatching by its tone, so the lit faces stand clear
    deep = zone & land & darkleaf & ~red
    n, lab_i, stats, _ = cv2.connectedComponentsWithStats(deep.astype(np.uint8), connectivity=8)
    deep &= np.isin(lab_i, np.where(stats[:, cv2.CC_STAT_AREA] >= 18)[0][1:] if n > 1 else [])
    shade = zone & land & ~red & ~veg & ((tz >= 0.08) | deep)
    # the faces set by hand as in shade want at least their ink
    for ink_, poly in mon["shade"]:
        m = np.zeros((H * 4, W * 4), np.uint8)
        cv2.fillPoly(m, [np.round(np.array(poly) * 4).astype(np.int32)], 1)
        m = cv2.resize(m, (W, H), interpolation=cv2.INTER_AREA) > 0
        tz = np.where(m, np.maximum(tz, ink_), tz).astype(np.float32)
        shade |= m & zone
    sepz = np.where(deep, 1.45, np.where(shade, PEN / np.maximum(tz, 0.08), 1e9)).astype(np.float32)
    # the hand-set lines are down first: the hatching stops at them and keeps its own spacing clear of them
    sep_max_z = PEN / 0.08
    pad = int(sep_max_z * OS) + 4
    occ_z = np.zeros((H * OS + 2 * pad, W * OS + 2 * pad), np.uint8)
    stops = np.zeros_like(lines_r)
    for _, p in mon["ink"] + mon["red"] + mon["windows"] + [(1.0, hand)]:
        cv2.polylines(occ_z, [np.round(p * OS + pad).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=1)
        cv2.polylines(stops, [np.round(p * OS).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=1)
    hz, _ = hatch(np.full((H, W), math.pi / 2, np.float32), sepz, shade, stops, sep_max=sep_max_z, min_len=2.0, grid=2, seed=5, dtest=0.75, occ=occ_z)

    cols = colours(a, lab, sky, land, red)

    # ---- order, weight
    def up(p):  # from the foot
        return p[::-1] if p[0, 1] < p[-1, 1] else p

    def across(p):
        return p[::-1] if p[0, 0] > p[-1, 0] else p

    y_top = min(float(p[:, 1].min()) for p in skyline)
    noise = cv2.resize(rng.uniform(-1, 1, (12, 9)).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC)
    Tf = Field(T)

    def when(p, lead, span=0.80):
        yb = float(p[:, 1].max())
        xc, yc = float(p[:, 0].mean()), float(p[:, 1].mean())
        u = (H - yb) / (H - y_top)
        n = float(noise[min(H - 1, int(yc)), min(W - 1, int(xc))])
        return span * min(1.0, max(0.0, u + 0.06 * n)) + lead + float(rng.uniform(-0.006, 0.006))

    def built_when(p, t0, span):
        return t0 + span * (float(p[:, 0].mean()) - bx0) / (bx1 - bx0) + float(rng.uniform(-0.004, 0.004))

    def weight(p):
        t = float(np.mean([Tf.at(x, y) for x, y in p[:: max(1, len(p) // 6)]]))
        if t <= INK_MAX:
            return 0.86 + 0.14 * max(0.0, (t - 0.1) / (INK_MAX - 0.1))
        return min(HEAVY, 1.0 + (HEAVY - 1.0) * (t - INK_MAX) / (0.5 - INK_MAX))

    strokes = []  # (kind, pts, weight, t0)
    for p, w in outline:
        strokes.append((K["outline"], p, w, 0.0))
    for p in steps:
        strokes.append((K["structure"], up(p), 1.0, when(p, 0.0)))
    for p in cracks:
        strokes.append((K["structure"], up(p), 0.8, when(p, 0.005)))
    for p in beds:
        strokes.append((K["bed"], across(p), 1.0, when(p, 0.012)))
    for p in stones:
        strokes.append((K["structure"], across(p), 0.72, when(p, 0.02)))
    for p in hatch1:
        strokes.append((K["hatch"], up(p), weight(p), when(p, 0.035)))
    for p in hatch2:
        strokes.append((K["cross"], across(p), 1.0, when(p, 0.075)))
    for p in scrub:
        strokes.append((K["scrub"], across(p), 0.85 + 0.5 * float(rng.random()) ** 2, when(p, 0.03)))
    for p in far_was:
        strokes.append((K["ridge"], p, 1.0, 0.0))
    def from_left_or_foot(p):  # a line across from its left end, an upright one from its foot
        dx, dy = p[-1] - p[0]
        if abs(dx) > abs(dy):
            return p[::-1] if dx < 0 else p
        return p[::-1] if dy > 0 else p

    for w, p in mon["ink"] + mon["windows"]:
        strokes.append((K["building"], from_left_or_foot(p), w, built_when(p, 0.835, 0.09)))
    for p in hz:
        # the cypresses and the deep shade: the same close lines with a heavier pen, as the rock's deep shade is
        dk = float(np.mean([deep[min(H - 1, int(y)), min(W - 1, int(x))] for x, y in p[:: max(1, len(p) // 5)]]))
        strokes.append((K["hatch"], up(p), 1.0 + (HEAVY - 1.0) * dk, built_when(p, 0.85, 0.09)))
    for w, p in mon["red"] + mon["tiles"]:
        strokes.append((K["roof"], from_left_or_foot(p), w, built_when(p, 0.935, 0.05)))
    raw = [(k, p, w, min(0.992, max(0.0, t))) for k, p, w, t in strokes]
    strokes = no_rests(raw)

    # (candidate B) Everything above is the drawing as it was, stroke for stroke and in its order. The open set
    # and the new far ridges are added to it with their own chance, so nothing already there moves: the open
    # set's times are the same rule (from the foot up, just after the hatching), carried through the same
    # closing of rests as the strokes around them.
    def time_map(before, after):
        b = sorted(t for k, p, w, t in before if KINDS[k] not in FIRST)
        a_ = sorted(t for k, p, w, t in after if KINDS[k] not in FIRST)
        return lambda t: float(np.interp(t, b, a_))

    rng, keep_rng = rng_l, rng
    T2f = Field(T2)
    light_s = []
    for p in hatch_l:
        t = float(np.mean([T2f.at(x, y) for x, y in p[:: max(1, len(p) // 6)]]))
        light_s.append((K["hatch"], up(p), LIGHT_PEN + (0.86 - LIGHT_PEN) * min(1.0, max(0.0, (t - LIGHT_MIN) / (LIGHT_CAP - LIGHT_MIN))), min(0.992, when(p, 0.04))))
    rng = keep_rng
    m1 = time_map(raw, strokes)
    light_s = [(k, p, w, m1(t)) for k, p, w, t in light_s]
    far_s = [(K["ridge"], p, w, 0.0) for p, w in far]

    # how much ink the hatching lays at each tone (the check that density carries tone)
    ink = np.zeros((H * 2, W * 2), np.float32)
    for k, p, w, t in strokes + light_s:
        if KINDS[k] in ("hatch", "cross"):
            cv2.polylines(ink, [np.round(p * 2).astype(np.int32).reshape(-1, 1, 2)], False, float(w), thickness=1)
    cover = cv2.resize(ink, (W, H), interpolation=cv2.INTER_AREA) * 2 * PEN  # a line one fine px wide: half a px of a line PEN wide
    bands = {}
    for lo, hi in ((0, INK_MIN), (INK_MIN, 0.15), (0.15, 0.3), (0.3, 0.6)):
        m = rock & (T >= lo) & (T < hi)
        bands[f"{lo}-{hi}"] = {"share_of_rock": round(float(m.sum() / rock.sum()), 3), "ink": round(float(cover[m].mean()), 3) if m.any() else 0}
    info = {"white_L": round(white, 1), "tone_bands": bands, "veg_share": round(float(vegs.sum() / land.sum()), 3)}
    if verbose:
        log("tone bands (share of rock, ink laid):", json.dumps(bands))
    tails = []
    if fade:
        faded, tails = fade_edges(strokes, H, rest=False)
        strokes = no_rests(faded)
        m2 = time_map(faded, strokes)
        light_s, _ = fade_edges(light_s, H, seed=7833, rest=False)
        light_s = [(k, p, w, m2(t)) for k, p, w, t in light_s]
        far_s, far_tails = fade_edges(far_s, H, seed=7834, rest=False)
        tails = [t_ for t_ in tails if KINDS[t_[0]] != "ridge"] + far_tails
    strokes = [s_ for s_ in strokes if KINDS[s_[0]] != "ridge"]
    n_first = sum(1 for s_ in strokes if KINDS[s_[0]] in FIRST)
    strokes = strokes[:n_first] + far_s + sorted(strokes[n_first:] + light_s, key=lambda s_: s_[3])
    return {"strokes": strokes, "tails": tails, "colours": cols, "H": H, "info": info}


# ----------------------------------------------------------------------------------- the sheet's edges

EDGE = 0.10  # the fade's depth: about this share of the sheet's width at its sides, of its height at its foot
FRINGE = 0.22  # of that depth: how far in from where a stroke stops its neighbourhood counts as the drawing's fringe


def _wander(rng, shape, cell, octaves=3):
    """Smooth noise that never repeats, 0..1 over the image: random values on a coarse grid, cubic between, three
    sizes of grid summed (no sine in it, so no wave)."""
    h, w = shape
    out = np.zeros((h, w), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        c = cell / 2.3 ** o
        gh, gw = int(h / c) + 4, int(w / c) + 4
        g = rng.uniform(0, 1, (gh, gw)).astype(np.float32)
        big = cv2.resize(g, (int(gw * c), int(gh * c)), interpolation=cv2.INTER_CUBIC)
        oy, ox = int(rng.uniform(0, c)), int(rng.uniform(0, c))
        out += amp * big[oy : oy + h, ox : ox + w]
        tot += amp
        amp *= 0.5
    out /= tot
    lo, hi = np.percentile(out, [1.5, 98.5])
    return np.clip((out - lo) / (hi - lo), 0, 1)


def edge_field(H, rng):
    """Where the pen stops near the frame's left side, right side and foot, which is where the photograph cut
    the rock. Two numbers for every place on the sheet. `E`: how far in from the frame the place is, as a share
    of a fade's depth (EDGE of the sheet, itself wandering between 0.55 and 1.45 of that along each edge; the
    corners rounded): 0 on the frame, 1 a depth in, more beyond. `F`: E less a stop line that wanders between
    0.2 and 0.78 of the depth: 0 where an average stroke stops, negative towards the frame. The top of the sheet
    is sky, and is left alone."""
    x = np.arange(W, dtype=np.float32)[None, :]
    y = np.arange(H, dtype=np.float32)[:, None]
    bl = EDGE * W * (0.55 + 0.9 * _wander(rng, (H, 1), 230, 2))  # the depth down the left side
    br = EDGE * W * (0.55 + 0.9 * _wander(rng, (H, 1), 230, 2))
    bb = EDGE * H * (0.55 + 0.9 * _wander(rng, (1, W), 230, 2))  # along the foot
    cl = np.clip(1 - x / bl, 0, 1)
    cr = np.clip(1 - (W - 1 - x) / br, 0, 1)
    cb = np.clip(1 - (H - 1 - y) / bb, 0, 1)
    inner = np.minimum(np.minimum(x / bl, (W - 1 - x) / br), (H - 1 - y) / bb)
    e = np.where(inner >= 1, inner, 1 - np.sqrt(cl * cl + cr * cr + cb * cb)).astype(np.float32)
    # the stop line: a slow wander pushed towards its ends (bays and tongues, not one even margin) with a quicker
    # one on it (so it never lies flat along the frame where the slow one is at an end)
    wd = 2 * _wander(rng, (H, W), 105) - 1
    stop = 0.20 + 0.58 * (0.7 * (0.5 + 0.5 * np.sign(wd) * np.abs(wd) ** 0.65) + 0.3 * _wander(rng, (H, W), 34, 2))
    return (e - stop).astype(np.float32), e


def fade_edges(strokes, H, seed=7832, rest=True):
    """The last step, over the finished strokes: where the photograph's frame cut the rock (the left side, the
    right side, the foot) the drawing runs out as a pen drawing does. Nothing is found or ordered again: strokes
    are only trimmed, thinned or dropped, and each keeps its place in the order.

    Every stroke has its own stopping place (the stop line of `edge_field`, shifted by the stroke's own chance),
    so ends are ragged and unequal. Hatching that crosses the fade stops there, its last stretch drawn with a
    thinner pen; hatching that runs along the fade (down the sides) is broken into shorter strokes, fewer and
    thinner the nearer the stop line, and none shorter than a dash (no dots). The long structure lines run out a
    little further than the hatching. Scrub is kept or dropped mark by mark, in clumps. The outline, the near
    rock's edge and the far ridges run furthest and end by the pen lifting: their last stretch is returned apart
    as a tapered shape (`tails`: [(kind, closed polygon)]), which the page fills.
    Returns the strokes and the tails."""
    rng = np.random.default_rng(seed)
    F, E = edge_field(H, rng)
    clump = (_wander(rng, (H, W), 30, 2) - 0.5) * 0.44

    def at(img, p):
        xi = np.clip(np.rint(p[:, 0]).astype(int), 0, W - 1)
        yi = np.clip(np.rint(p[:, 1]).astype(int), 0, H - 1)
        return img[yi, xi]

    def resample(p, step):
        d = np.hypot(*np.diff(p, axis=0).T)
        s = np.concatenate([[0], np.cumsum(d)])
        if s[-1] < 1e-6:
            return p, s
        n = max(2, int(math.ceil(s[-1] / step)) + 1)
        t = np.linspace(0, s[-1], n)
        return np.stack([np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])], axis=1), t

    def runs_of(mask):
        out, i, n = [], 0, len(mask)
        while i < n:
            if mask[i]:
                j = i
                while j + 1 < n and mask[j + 1]:
                    j += 1
                out.append((i, j))
                i = j + 1
            else:
                i += 1
        return out

    rules = {  # a stroke's own shift of the stop line (from, to), the shortest piece left (px), broken where it runs along the fade
        "hatch": ((-0.13, 0.14), 9.0, True),
        "cross": ((-0.13, 0.14), 9.0, True),
        "structure": ((-0.22, 0.02), 24.0, False),
        "bed": ((0.04, 0.24), 16.0, False),  # a bed lies across the fade at the sides: it stops inside the hatching, not out beyond it
    }
    clear = 0.24 + FRINGE + 0.02  # a stroke nowhere below this is clear of the fade whatever its chance
    out, tails, scrub = [], [], []
    for kind, pts, weight, t0 in strokes:
        name = KINDS[kind]
        if name == "ridge":
            pass  # a far ridge runs out to nothing at both its ends, wherever they are
        elif name in ("building", "roof") or float(at(F, pts).min()) > clear:
            if name == "scrub":
                m = pts[len(pts) // 2]
                scrub.append((len(out), float(m[0]), float(m[1]), False))
            out.append((kind, pts, weight, t0))
            continue
        if name == "scrub":
            m = pts[len(pts) // 2 : len(pts) // 2 + 1]
            f = float(at(F, m)[0] + at(clump, m)[0]) - rng.uniform(0.0, 0.07)
            if f > 0 and float(at(E, m)[0]) > 0.12 + 0.45 * abs(float(at(clump, m)[0])):
                scrub.append((len(out), float(m[0, 0]), float(m[0, 1]), f < FRINGE))
                out.append((kind, pts, weight * (0.8 + 0.2 * min(1.0, f / FRINGE)), t0))
            continue
        if name in FIRST:
            p, s = resample(pts, 1.0)
            j = rng.uniform(-0.30, -0.20) if name == "outline" else rng.uniform(-0.16, -0.04)
            f = np.minimum(at(F, p) - j, at(E, p) - rng.uniform(0.10, 0.18))  # and never to the frame itself
            pen = WIDTHS[name] * weight * W / 800.0  # sheet px, as the page strokes it
            for a, b in runs_of(f > 0):
                # no hook or barb at a tip: where the fade cut an end, its last 40 px (the hairline of the tail) are
                # walked outwards in 9 px steps, and the line stops at the first turn sharper than about 35 degrees
                for end, step in ((0, -1), (1, 1)):
                    tip = a if end == 0 else b
                    if tip == 0 or tip == len(p) - 1:
                        continue
                    i = tip - step * min(40, (b - a) // 2)
                    while (i + 18 * step - tip) * step <= 0:
                        v0, v1 = p[i + 9 * step] - p[i], p[i + 18 * step] - p[i + 9 * step]
                        if float(v0 @ v1) / (math.hypot(*v0) * math.hypot(*v1) + 1e-9) < 0.82:
                            if end == 0:
                                a = i + 9 * step
                            else:
                                b = i + 9 * step
                            break
                        i += 3 * step
                run_len = s[b] - s[a]
                if run_len < 70:  # a scrap of outline left out beyond the rest is not a line
                    continue
                i0, i1 = a, b
                for end in (0, 1):
                    cut_here = (a > 0) if end == 0 else (b < len(p) - 1)
                    if not cut_here and name != "ridge":
                        continue
                    want = rng.uniform(70, 115) if name == "outline" else rng.uniform(100, 160) if cut_here else rng.uniform(45, 80)
                    ln = min(want, 0.42 * run_len)
                    if end == 0:
                        k = int(np.searchsorted(s, s[a] + ln))
                        q = p[a : k + 1][::-1]  # from the full line out to the tip
                        i0 = k
                    else:
                        k = int(np.searchsorted(s, s[b] - ln))
                        q = p[k : b + 1]
                        i1 = k
                    tails.append((kind, _tail(q, pen)))
                out.append((kind, p[i0 : i1 + 1], weight, t0))
            continue
        (jlo, jhi), min_len, chop = rules[name]
        j = rng.uniform(jlo, jhi)
        if chop and rng.random() < 0.04:  # a stray: a few lines run on a little past their neighbours
            j = rng.uniform(jlo - 0.12, jlo)
        p, s = resample(pts, 1.5)
        f = np.minimum(at(F, p) - j, at(E, p) - rng.uniform(0.06, 0.22))  # and never to the frame itself
        draw = f > 0
        if chop:
            for a, b in runs_of(draw & (f < FRINGE)):
                if s[b] - s[a] <= 46:  # crossing the fade: it stops at its own place, whole
                    continue
                # running along it: shorter strokes, fewer the nearer the stop line
                pos = s[a] - rng.uniform(0, 12)
                while pos < s[b]:
                    i = min(b, int(np.searchsorted(s, max(pos, s[a]))))
                    depth = float(np.clip(f[i] / FRINGE, 0, 1))
                    piece = rng.uniform(0.7, 1.3) * (15 + 40 * depth)
                    gap = rng.uniform(0.6, 1.4) * (17 - 11 * depth)
                    if rng.random() > 0.30 + 0.62 * depth:
                        draw[(s >= pos) & (s < pos + piece + gap) & (np.arange(len(s)) >= a) & (np.arange(len(s)) <= b)] = False
                    else:
                        draw[(s >= pos + piece) & (s < pos + piece + gap) & (np.arange(len(s)) >= a) & (np.arange(len(s)) <= b)] = False
                    pos += piece + gap
        for a, b in runs_of(draw):
            ln = s[b] - s[a]
            if ln < min_len:
                continue
            depth = float(np.clip(f[a : b + 1] / FRINGE, 0, 1).mean())
            if not chop and ln < 50 and depth < 0.6:  # a short scrap of a structure line left alone out in the fringe
                continue
            w = weight * (0.76 + 0.24 * depth)
            # the end that stops at the fade is drawn with the pen lifting: a last stretch apart, thinner
            lo_end = f[a] < 0.05 and a > 0
            hi_end = f[b] < 0.05 and b < len(p) - 1
            i0, i1 = a, b
            if ln > 30 and lo_end:
                k = int(np.searchsorted(s, s[a] + rng.uniform(9, 22)))
                out.append((kind, p[a : k + 1], w * 0.74, t0))
                i0 = k
            if ln > 30 and hi_end:
                k = int(np.searchsorted(s, s[b] - rng.uniform(9, 22)))
                if k > i0 + 2:
                    out.append((kind, p[k : b + 1], w * 0.74, t0))
                    i1 = k
            out.append((kind, p[i0 : i1 + 1], w, t0))
    # no lone marks of scrub left out in the fringe: a mark there stays only with two neighbours within 11 px
    if scrub:
        xy = np.array([(x, y) for _, x, y, _ in scrub])
        drop = set()
        for i, (idx, x, y, fr) in enumerate(scrub):
            if fr and int(((np.abs(xy[:, 0] - x) < 11) & (np.abs(xy[:, 1] - y) < 11)).sum()) < 3:
                drop.add(idx)
        out = [st for i, st in enumerate(out) if i not in drop]
    return (no_rests(out) if rest else out), tails


def _tail(q, pen):
    """A line's last stretch as the pen lifts: the closed outline of a stroke `pen` wide at q[0] that thins to
    a point at q[-1]."""
    q = smooth_line(q, 1.5)
    d = np.hypot(*np.diff(q, axis=0).T)
    s = np.concatenate([[0], np.cumsum(d)])
    keep = [0]
    for i in range(1, len(q) - 1):  # a point every 2.5 px or so
        if s[i] - s[keep[-1]] >= 2.5:
            keep.append(i)
    keep.append(len(q) - 1)
    t = np.gradient(q, axis=0)
    t /= np.hypot(t[:, 0], t[:, 1])[:, None] + 1e-9
    nrm = np.stack([-t[:, 1], t[:, 0]], axis=1)
    half = 0.5 * pen * (1 - 0.93 * s / s[-1]) ** 0.6  # to a fifth of the pen, then the point (thinner is only a dotted smear on a screen)
    left = (q + nrm * half[:, None])[keep]
    right = (q - nrm * half[:, None])[keep]
    return np.vstack([left[:-1], q[-1:], right[:-1][::-1]])


def encode(strokes, H):
    """rock.bin: the strokes after the outline, in drawing order. Each: one byte kind (high four bits) and
    weight (low four: the pen's width is its kind's times 0.7 + 0.065 x), one byte the number of points n,
    u16 when it starts (65535 = the end of the drawing), u16 x, u16 y of its first point (UNIT to the sheet's
    width), then n - 1 steps of two signed bytes. Little-endian. Returns the bytes and the counts."""
    out = bytearray()
    counts = collections.Counter()
    points = 0
    for kind, pts, weight, t0 in strokes:
        if KINDS[kind] in FIRST:
            continue
        p = simplify(pts, 0.1 if KINDS[kind] not in ("building", "roof") else 0.0)
        q = np.round(p * UNIT / W).astype(np.int64)
        # steps of at most 127 units
        full = [q[0]]
        for i in range(1, len(q)):
            dq = q[i] - full[-1]
            n = int(max(1, math.ceil(max(abs(int(dq[0])), abs(int(dq[1]))) / 127)))
            base = full[-1]
            for j in range(1, n + 1):
                full.append(base + np.round(dq * j / n).astype(np.int64))
        full = [f for i, f in enumerate(full) if i == 0 or (f != full[i - 1]).any()]
        if len(full) < 2:
            continue
        wq = int(min(15, max(0, round((weight - 0.7) / 0.065))))
        for s in range(0, len(full) - 1, 254):
            part = full[s : s + 255]
            if len(part) < 2:
                break
            out += struct.pack("<BBHHH", (kind << 4) | wq, len(part), int(round(t0 * 65535)), int(min(65535, max(0, part[0][0]))), int(min(65535, max(0, part[0][1]))))
            for i in range(1, len(part)):
                dq = part[i] - part[i - 1]
                out += struct.pack("<bb", int(dq[0]), int(dq[1]))
            counts[KINDS[kind]] += 1
            points += len(part)
    return bytes(out), counts, points


def svg_paths(strokes, tails=()):
    """What is on the sheet from the first frame (the outline and the far ridges) as SVG paths in sheet px,
    each with its kind and its pen (a multiple of the outline's width); then the tails, where one of them runs
    out to nothing (`fade_edges`), each a closed shape to fill."""
    out = []
    for kind, pts, weight, _ in strokes:
        name = KINDS[kind]
        if name not in FIRST:
            continue
        p = simplify(pts, 0.1)
        out.append({"kind": name, "w": round(weight * WIDTHS[name] / WIDTHS["outline"], 3), "d": "M" + "L".join(f"{x:.2f} {y:.2f}" for x, y in p)})
    for kind, poly in tails:  # where a line runs out: a closed shape the page fills, no stroke
        out.append({"kind": KINDS[kind], "tail": 1, "d": "M" + "L".join(f"{x:.2f} {y:.2f}" for x, y in poly) + "Z"})
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--archive", type=Path, default=paths.DEFAULT_ARCHIVE)
    ap.add_argument("--out", type=Path, default=OUT_DIR)
    ap.add_argument("--preview", type=Path, help="also write pictures of the drawing here (for looking; not used by the page)")
    ap.add_argument("--dry", action="store_true", help="write nothing under --out")
    args = ap.parse_args(argv)
    d = load(args.archive)
    res = build(d)
    strokes, tails, H, cols = res["strokes"], res["tails"], res["H"], res["colours"]
    blob, counts, points = encode(strokes, H)
    outline = svg_paths(strokes, tails)
    for o in outline:
        if "tail" not in o:
            counts[o["kind"]] += 1
    total = sum(counts.values())
    ink_px = {k: 0.0 for k in KINDS}
    for kind, pts, *_ in strokes:
        ink_px[KINDS[kind]] += length(pts)
    hexc = lambda c: "#%02x%02x%02x" % tuple(c)
    record = {
        "$comment": "Written by pipeline/high_places_rock.py; do not edit by hand.",
        "room": "high-places",
        "piece": "rock",
        "source": {"frame": FRAME, "photo": PHOTO_ID, "taken": "2025-05-04", "px": [d["fw"], d["fh"]], "what": "drawn from this photograph alone: the rock, scrub, ridges and tones are placed by its pixels, the monastery's main lines set by hand from it (hand_set)"},
        "sheet": {"w": W, "h": H, "unit": UNIT},
        "colours": {
            "ground": hexc(cols["ground"]),
            "ink": hexc(cols["ink"]),
            "roof": hexc(cols["roof"]),
            "how": f"means in linear light: the haze over the far ridges (the sky's lower half, {hexc(cols['haze_sampled'])}) mixed {cols['ground_mix_to_white']} of the way to white for the ground; the land's 8th to 22nd percentile of lightness for the ink; the reddest third of the tiles' darker half for the roofs",
            "ground_note": "the page paints no ground: the band is transparent and lies on its room's own ground; this colour is kept as the paper the ink was chosen against",
        },
        "kinds": KINDS,
        "pens": WIDTHS,
        "pens_note": "CSS px on a drawing 800 px wide; the page scales them with the drawing",
        "counts": {k: counts.get(k, 0) for k in KINDS},
        "strokes": total,
        "points": points,
        "ink_sheet_px": {k: round(v) for k, v in ink_px.items()},
        "ridge_ink": RIDGE_INK,
        "ridge_ink_note": "the far ridges' alpha: the ink over whatever ground the band lies on",
        "hand_set": "the monastery's main lines (M_SKY, M_INK, M_RED, M_WINDOWS, M_TILES, M_SHADE in the script): read off the photograph by eye; everything else is found in its pixels",
        "edges": {"depth": EDGE, "what": "where the frame cut the rock (left, right, foot) strokes are trimmed, thinned or dropped so the drawing runs out; the outline and the ridges end in tails (outline entries with tail: 1, closed shapes to fill)", "tails": len(tails)},
        "outline": outline,
        "bin": {"file": "rock.bin", "bytes": len(blob), "layout": "per stroke: u8 kind<<4|weight, u8 n, u16 start, u16 x, u16 y, then n-1 x (i8 dx, i8 dy); little-endian; UNIT to the sheet's width; weight w: width x (0.7 + 0.065 w)"},
        "checks": res["info"],
    }
    text = json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n"
    log(f"rock: {total} strokes ({', '.join(f'{k} {counts.get(k, 0)}' for k in KINDS)}), {points} points")
    log(f"rock: rock.bin {len(blob) / 1024:.0f} KB, rock.json {len(text.encode()) / 1024:.0f} KB; colours {record['colours']['ground']} {record['colours']['ink']} {record['colours']['roof']}")
    if not args.dry:
        args.out.mkdir(parents=True, exist_ok=True)
        (args.out / "rock.bin").write_bytes(blob)
        (args.out / "rock.json").write_text(text, encoding="utf-8")
        log(f"rock: wrote {args.out / 'rock.json'} and rock.bin")
    if args.preview:
        args.preview.mkdir(parents=True, exist_ok=True)
        col = {k: tuple(cols[k]) for k in ("ground", "ink", "roof")}
        img = render(strokes, H, 1630, col, tails=tails)
        cv2.imwrite(str(args.preview / "rock-2x.png"), img)
        cv2.imwrite(str(args.preview / "rock-1x.jpg"), cv2.resize(img, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 90])
        log(f"rock: previews in {args.preview}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
