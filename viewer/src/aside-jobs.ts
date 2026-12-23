// What aside.ts can run in a worker, by name. Each is a function of the viewer's own: plain data in, plain data (typed arrays,
// numbers, objects of them) out, and nothing else read from the page. Its file may not bring in three or the shaders, or every
// worker would read all of them: keep the sums apart from what draws them (ground-sums.ts beside terrain.ts).
import { cliffTiles } from './cliff-sums';
import { ground } from './ground-sums';
import { bubblePixels, heapPixels, noisePixels, strandPixels } from './noise-sums';
import { surface } from './surface-sums';
import { treeSheet, treeWood } from './tree-sums';
import { lacePixels, ripplePixels } from './wave-sums';

export const JOBS = { ground, surface, cliffTiles, treeWood, treeSheet, noisePixels, bubblePixels, heapPixels, strandPixels, ripplePixels, lacePixels };
