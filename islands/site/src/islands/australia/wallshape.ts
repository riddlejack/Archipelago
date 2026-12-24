// (the cliff lane, November 19, round two) ?wallshape=1 on the lookout cut: the clifftop behind wall A's brink lowered
// onto the wall measured from his full-size frames (pipeline/australia_wallshape_heights.py writes
// lookout/heights-shape.bin: the same grid and quantisation as heights.bin, so heights.json's numbers hold for it; only
// samples at least 15 m over the still level and 6 m from any cell the sea wets change). The sea's warm start is keyed
// by every bed cell of its domain, dry land included, so the sea under these heights finds a bake only where
// warm-states.ts lists one for this bed (water_warm.mjs --variant 'wallshape=1').
//
// Found by glob, so a build without the file has none: WALLSHAPE_HEIGHTS is then false, def.ts keeps heights.bin and
// cliff.ts keeps round one's sheet under ?wallshape=1 (face-lookout-shape.*, which stops on the bake's wall).
const found = Object.values(import.meta.glob<string>('./lookout/heights-shape.bin', { eager: true, query: '?url', import: 'default' }));

/** heights-shape.bin's URL, or null where the build has no such file. */
export const SHAPE_HEIGHTS_URL: string | null = found[0] ?? null;

/** The reshape on the lookout cut, with the lowered clifftop in the build. THE DEFAULT since Jack approved the island
 *  on November 21, 2026 (the cliff lane's wrap-up, PATCH-WRAP.md): with it ?wallmap= and ?apron= (cliff.ts, def.ts,
 *  heath.ts); `?wallshape=0` is the island before (with the sea's own warm start for the old bed). Every "?wallshape=1"
 *  in the comments of these files is now the default. */
export const WALLSHAPE_HEIGHTS: boolean =
  SHAPE_HEIGHTS_URL !== null &&
  typeof location !== 'undefined' &&
  ((q) => q.get('wallshape') !== '0' && q.get('cut') !== 'near')(new URLSearchParams(location.search));
