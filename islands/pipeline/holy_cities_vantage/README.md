# Where Jack stood for "The façade before Mass" (DSC_6834, rome-first-20250413-001)

The round-three lead's first solve (October 8, 2026), kept as the making-of and as the instrument for the descent's line-up.
Run from this folder with `../.venv/bin/python -I <script>`; they read the full-resolution export
`~/Pictures/Lightroom Exports/rome-first/DSC_6834_camera.jpg` (5568 x 3128: the D7500's full width, cropped to 16:9) and
write into the current folder.

1. `vp.py`: line segments (OpenCV LSD) on the façade, RANSAC for the two vanishing points: the façade's horizontals
   (377 inliers, at x 20278, y 2694: the façade recedes to the right) and its verticals (59 inliers, x 2155, y -32757).
2. `rect.py [f_px]`: with f = 7582 px (32 mm on the D7500's 4.22 µm pixels; the EXIF focal is a zoom's step, so a few
   per cent either way) and cx at the centre, the two directions being square fixes cy = 1331 (the crop took about 525
   rows off the top). Then the rotation (pitch 12.5° up, the optical axis 24° right of the façade's normal, roll 1.0°)
   and a metric rectification of the façade's plane up to scale (`rect.jpg`), in units of D, the camera's distance
   to the plane measured on.
3. `grid.py a b out.jpg`: the rectified elevation with ticks every 0.01 D, for reading positions by eye.
4. `pose.py D xoff eye [zc]`: the camera in the island's world (x north of the axis, y up from the obelisk's paving, z east
   along the axis from the slab's centre) and the target through the photograph's centre, the roll and the vertical
   field of view (23.31°), as an `island.mjs` `cam:` step.
5. `overlay.py render.png out.jpg`: the render in grey with the photograph's edges in red and its own in blue, and a pair.

What the first solve found (by eye on `grid.py`'s ticks; not a fit):
- The scale: the two columns either side of the middle door are 0.1432 D apart (the model's 10.82 m gives D = 75.6 m to
  the columns' plane) and a column from its capital's top to the sagrato's front edge is consistent with D of 75 to 80 m.
- He stood about 0.225 D (17 m) south of the axis, 75 to 80 m in front of the columns (along -110 to -105 from the
  obelisk, among the seated sectors 5 to 12 m east of the foot of the steps): left of centre, as he recalls.
- Against the model's façade (`facade.ts`, symmetrical about the axis): the middle columns at ±5.41 m hold; the next
  ones read 12.9 and 16.4 m (model 12.39, 16.86), 26.8 (27.08); the gate's opening centres about 47 m out (model 42.9)
  and the pilaster beyond it about 55 m (model 50.3). The outer bays are too narrow in the model by 3 to 5 m.
- The eye height is not settled: the horizon puts the sagrato's front edge about 0.039 D above the eye, which with the
  LiDAR's top step (7.06 m at along -138) makes the eye 5.8 to 6.2 m, against 5.0 for a standing man on the paving
  (3.0 to 3.3 m there). A pitch error of 1° moves it by over a metre; a fit to model points settles it.

Round three, b2 (October 8, 2026, night): the camera fitted to the model.
6. `cam_model.py`: the model's frames (the basilica's, the site's, the world's) and a pinhole camera; `fit.py`: the
   reprojection fit of the columns' silhouette midpoints at rows 1100 and 1600 (±5.41 m held from the model, the next
   two columns free), three capitals' astragals (24.23 m over the floor) and the sagrato's front edge (7.17 m at
   along -138.6), f 7582. With cy free it trades cy against the pitch (1965 and 8.2°); with cy held at 1331 (the
   vanishing points) the residual is 3.3 px rms and the camera stands at along -111.5, 25.2 m south, y 5.94 m, which
   is 2.6 m over the surveyed paving: `def.ts` `descent` carries it. Every variant put the lens 2.6 to 2.9 m over the
   paving (the vanishing points' own rotation: 6.18 m); the horizon and the people standing on the sagrato agree.

November 29, 2026: solved again, the October camera was wrong. Jack, of the walk up: "I think there's almost a 100% chance
that this ramp with the grass on it comes right off the main walkway straight up and is centered", and "it's possible that
my position in the crowd is also wrong". Both were so.
7. The October fit held cy at the vanishing points' 1331, took the model's front from one axis (the door 3.2 m south) and
   the fan from another, and nothing near the ground was in it. Four openly licensed photographs taken square on to the
   front, the LiDAR's fan and OpenStreetMap's arc of bollards (its middle 0.95 m south) put the door, the hanging, the
   canopy, the fan and the aisle on one axis, 0.9 m south of the obelisk's (`site/src/islands/holy-cities/frame.ts`
   AXIS_S; the basilica moved 2.3 m north to stand on it, `cam_model.py` DOME below is the October one). With that, the
   near row of bollards, the fan's wedges and bushes, the canopy's corners and the men's heights in his frame as well as
   the columns: along -110.2, 15.6 m south, y 6.10, 24.09 degrees tall, roll -0.56: 9 m north of the October camera. A
   second solve made apart from it, from the day's broadcast seen from above, gives -110.6 and 14.4 m (its eye 4.7 m up;
   the one kept is the one the front's heights ask for). The optical centre is row 1564: the NEF is the camera's own centred 16:9 crop (Nikon CropHiSpeed 5600x3728 cropped to 5600x3144 at
   pixel 0,292), not a 525-row cut off the top as step 2 took it (the vanishing points with 1564 give 21.9 degrees right and 11.6 up at
   29.8 mm). What is left over: things near the ground (the guests' heads, the
   kneelers, the sagrato's edge) come out 13 to 80 px of 5568 too high: step 8. The work, with its sources and licences, is in
   `docs/photography-run/islands/rome-colour-2026-11-29/LOG.md`.
8. (November 29, 2026, later; built the same night as version 5.) **The lens was about 1.8 m over the paving (range 1.5 to 2.2), not 2.6 or
   2.8.** Three things had held it up: the model's columns stood on the floor and his on plinths about a metre high; his zoom's pincushion
   (3.4 percent in the corner) was in no solve; and step 5's astragal rows are the front of each ring. A pitch-free check for any later
   solve: in his frame nothing of the portico's flight shows over the platform's edge.
   Built: the front on 1.0 m plinths (`facade.ts` LEVELS.base; the published 27.48 m column is measured without its block, his frame shows
   at least 0.75 m of it, the solve puts its top 0.95 m up), and the engine's pinhole camera solved again on that front: along -110.402, 15.308 m south of the
   obelisk's axis (14.408 of the centre line), y 5.05 (1.77 m over the paving), turned 21.23 degrees from the front's normal, 13.07 up,
   rolled -0.91, f 7451 px of 5568 (31.4 mm, 23.708 degrees tall). `def.ts` `descent` carries it.
   `docs/photography-run/islands/rome-colour-2026-11-29/LOG.md` and its `tools/solve/height/` (`engine5/` is this camera's).
