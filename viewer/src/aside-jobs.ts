// What aside.ts can run in a worker, by name. Each is a function of the viewer's own: plain data in, plain data (typed arrays,
// numbers, objects of them) out, and nothing else read from the page. Its file may not bring in three or the shaders, or every
// worker would read all of them: keep the sums apart from what draws them (ground-sums.ts beside terrain.ts).
import { airTables } from './atmosphere';
import { bulge, standing } from './bulge';
import { cliffTiles } from './cliff-sums';
import { coarser } from './coarser-sums';
import { goodsPixels } from './goods-sums';
import { ground } from './ground-sums';
import { bubblePixels, heapPixels, noisePixels, strandPixels } from './noise-sums';
import { streetSheet } from './outskirt-sums';
import { patternPixels } from './pattern-sums';
import { lampsCast } from './lamp-sums';
import { letterEdges } from './edge-sums';
import { paved } from './paving-sums';
import { bakePoses } from './person-gait';
import { sprayPixels } from './plant-sheet';
import { turnedPicture } from './season-sums';
import { unturn } from './squeeze-sums';
import { cutLayers, surface } from './surface-sums';
import { heap, pebbles } from './sward-sums';
import { thrownCast, thrownOpen, townPlan } from './thrown-sums';
import { treeField } from './tree-field-sums';
import { barkPixels, treeSheet, treeWood } from './tree-sums';
import { leans } from './relief-sums';
import { soundOf } from './sound-bake';
import { lacePixels, ripplePixels } from './wave-sums';

export const JOBS = {
  ground, surface, cutLayers, goodsPixels, cliffTiles, coarser, bulge, standing, treeWood, treeSheet, barkPixels, sprayPixels, heap, pebbles, patternPixels, bakePoses,
  airTables, soundOf, noisePixels, bubblePixels, heapPixels, strandPixels, ripplePixels, lacePixels, unturn, thrownOpen, thrownCast, townPlan, treeField, turnedPicture, lampsCast, letterEdges, paved, leans, streetSheet,
};
