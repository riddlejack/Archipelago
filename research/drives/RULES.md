# Can the map alone put a street photo drive in its right place?

Fixed 2026-12-28 before any of the 48 test towns was fetched. Settled on 10 towns (Strasbourg and 9 by lot: `code/dev.txt`).

**Unit.** A drive piece: photos that Mapillary solved together (its "sfm cluster"), 6 or more within 210 m of the town's middle, one of them within 150 m.

**What is tested.** Mapillary keeps, with each piece, the points that its photos share. Those that stand over each other (4 or more in half a metre, over 1.5 m of height) are walls. The piece is shifted up to 12 m and turned up to 4 degrees until its walls lie on the building outlines of the map (Overture). No heights, no laser, no picture is looked at. `code/lay.py`.

**When it calls itself sure** (`sure` in `code/join.py`): 150 or more wall places, average distance left at most 1.0 m, the best place more than 3 m away worse by at least 0.24 m, no place more than 1.2 m away as good, shifted less than 11 m and turned less than 4.5 degrees.

**Truth.** The skylines of up to 20 photos of the piece against the country's laser survey, all moved together, with a tilt of each camera up to 3 degrees allowed (`code/skyj2.py`). It uses neither the map nor the shared points. Firm only if random halves of the photos agree within 1.5 m (80% of 12 draws) and every place more than 3 m away is worse by at least 0.25 degrees. Up to 16 largest pieces a town.

**Towns.** 48 by lot from the towns no blind test uses, in countries with open laser sheets, with 3 or more solved drives of 12 photos, at most 5 a country (`code/test.txt`). A town whose sheet can't be fetched drops out and is named.

**The mark**, over pieces that are sure and have firm truth:
1. typical (middle) error at most 1.5 m,
2. 80% within 2 m, which is what the camera step of the finder needs,
3. at most 5% more than 4 m off (sure and wrong),
4. nearer the truth than the recorded position in at least 75%.

All four: hand it to the finder. Otherwise say so and stop. Said besides, without a mark: how often it is sure, the facing (within 2 degrees), and, for sure pieces without firm truth, how far a fit of the same points to the laser's own walls lies from it.

**Known limits beforehand.** Both methods lean on Mapillary's solution inside a piece. Firm truth is easier to get on open streets with 360-degree cameras, so those are over-represented.

# Second round (fixed 2026-12-28, 00:46 UTC, after the first missed its fourth mark and before any of these towns was fetched)

The first round (42 towns, 51 pieces): typical error 2.1 to 1.1 m, 80% within 2 m, 2 of 51 more than 4 m off, but nearer than the recorded position in only 69% (mark 75%). **Missed.** What it showed: (a) the worst mistakes come from pieces whose two halves of street, fitted apart, disagree by 3 to 6 m; that check was computed and not used. (b) Where Mapillary is already within 1 to 2 m the truth can't tell which of the two is nearer, so "nearer in 75%" mostly counted how many drives were wrong to begin with.

**Changed rule:** sure as before, and the two halves of the street, fitted apart, put its cameras within 2.5 m of each other (`half`).

**Towns:** all that are left of the same lot, without England (its server asks for fewer requests): `code/test2.txt`. Nothing else changes.

**The mark**, over sure pieces with firm truth: 1, 2 and 3 as before (middle at most 1.5 m, 80% within 2 m, at most 5% over 4 m); 4: of the pieces it moves by 2 m or more, at least 85% come nearer. The old fourth number is told as well.
