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
