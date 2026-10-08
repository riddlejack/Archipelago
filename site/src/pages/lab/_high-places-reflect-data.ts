// The reflection under the foot of the Sixty-eight frames photograph (High places room): where the image that carries
// it on lies against the photograph. The lake (lab/_high-places-dawn.ts) draws its head from it, and the room
// (photography/high-places/_lake.ts) sets the lake stack's story down where it is complete.
//
// The image (public/_lab/high-places-still/reflect.avif, 3600 x 1460) is made by pipeline/high_places_reflect.py:
// its row 0 is the photograph's row 1296; down to the photograph's foot (row 2264) it is the photograph's own water;
// from there to `complete` it is the rest of the reflection, computed from the picture above the shoreline through
// the mirror measured on the photograph and streaked and coloured as his reflection is; then `tail` rows of the
// last colours carried on. The measurements behind it are beside it, in reflect.json.
//
// Printed by `pipeline/high_places_reflect.py --print-ts`; paste over this block. Rows are rows of the 3600 x 2264
// photograph.
export const REFLECT = {
  base: '/_lab/high-places-still',
  v: '1',
  file: 'reflect.avif',
  w: 3600,
  h: 1460,
  top: 1296, // the photograph's row at the image's row 0
  foot: 2264, // the photograph ends; the computed reflection begins (image row 968)
  complete: 2692, // the mirrored picture has run out in every column (image row 1396)
  tail: 64, // rows after that: the last colours carried on
  farPoint: [1007.4, -286556.0], // the fold's lines run through it
  farAxis: [1323.1, -0.003011], // mountain: row at column w / 2, rows per px
  towerAxis: 1337.83,
  nearAxis: 1340.0, // the village's median
  stretchAtFoot: 1.00654, // at the foot: rows below the far axis over the picture's rows above it
  streak: [37.23, -0.00606, 4.33], // sigma (rows) at column w / 2, per px across, sideways sigma (px)
  shoreStep: 8,
  shore: [1357, 1357, 1357, 1357, 1357, 1357, 1357, 1358, 1363, 1363, 1363, 1364, 1364, 1364, 1364, 1364, 1364, 1364, 1364, 1364, 1364, 1364, 1364, 1364, 1364, 1364, 1366, 1366, 1366, 1365, 1365, 1365, 1365, 1365, 1343, 1339, 1340, 1340, 1339, 1337, 1339, 1339, 1339, 1339, 1340, 1340, 1340, 1340, 1341, 1341, 1342, 1342, 1342, 1341, 1341, 1341, 1341, 1341, 1341, 1341, 1341, 1340, 1340, 1340, 1340, 1340, 1340, 1346, 1346, 1346, 1346, 1346, 1345, 1346, 1346, 1346, 1346, 1346, 1346, 1344, 1344, 1364, 1364, 1364, 1364, 1366, 1366, 1364, 1363, 1364, 1364, 1364, 1363, 1363, 1363, 1363, 1363, 1363, 1363, 1363, 1364, 1363, 1361, 1361, 1361, 1360, 1360, 1360, 1360, 1360, 1360, 1360, 1360, 1359, 1360, 1360, 1360, 1360, 1360, 1359, 1359, 1357, 1350, 1344, 1340, 1341, 1341, 1341, 1343, 1343, 1343, 1341, 1343, 1348, 1349, 1349, 1349, 1349, 1348, 1348, 1348, 1348, 1348, 1349, 1348, 1348, 1348, 1348, 1348, 1348, 1348, 1348, 1348, 1349, 1356, 1357, 1357, 1358, 1358, 1358, 1357, 1357, 1356, 1356, 1356, 1356, 1356, 1356, 1357, 1357, 1356, 1356, 1356, 1356, 1356, 1357, 1357, 1357, 1359, 1359, 1359, 1354, 1355, 1356, 1356, 1350, 1349, 1350, 1351, 1351, 1350, 1350, 1351, 1352, 1349, 1343, 1343, 1343, 1343, 1349, 1349, 1349, 1349, 1349, 1349, 1349, 1349, 1349, 1349, 1349, 1349, 1349, 1349, 1349, 1349, 1349, 1349, 1350, 1350, 1350, 1350, 1350, 1350, 1353, 1353, 1352, 1352, 1352, 1353, 1353, 1353, 1353, 1352, 1347, 1346, 1346, 1346, 1346, 1346, 1346, 1346, 1346, 1346, 1346, 1346, 1346, 1346, 1346, 1346, 1346, 1346, 1346, 1346, 1345, 1345, 1346, 1346, 1345, 1346, 1346, 1345, 1345, 1348, 1348, 1348, 1348, 1349, 1354, 1354, 1354, 1354, 1354, 1354, 1355, 1355, 1354, 1355, 1355, 1355, 1355, 1355, 1357, 1357, 1357, 1349, 1350, 1350, 1350, 1350, 1349, 1349, 1350, 1356, 1357, 1358, 1358, 1357, 1357, 1357, 1357, 1363, 1363, 1358, 1359, 1359, 1360, 1360, 1360, 1355, 1355, 1356, 1356, 1350, 1350, 1339, 1337, 1336, 1337, 1337, 1337, 1337, 1338, 1338, 1338, 1338, 1338, 1338, 1338, 1338, 1338, 1338, 1338, 1338, 1340, 1340, 1349, 1349, 1350, 1352, 1353, 1354, 1354, 1354, 1349, 1349, 1349, 1349, 1349, 1349, 1349, 1349, 1349, 1349, 1350, 1348, 1343, 1348, 1350, 1350, 1350, 1350, 1350, 1343, 1343, 1343, 1343, 1343, 1343, 1343, 1343, 1343, 1348, 1348, 1348, 1346, 1346, 1349, 1349, 1349, 1349, 1350, 1350, 1350, 1350, 1349, 1349, 1350, 1350, 1350, 1350, 1353, 1359, 1359, 1359, 1359, 1359, 1359, 1359, 1359, 1353, 1353, 1353, 1353, 1354, 1354, 1354, 1354, 1354, 1354, 1356, 1357, 1357, 1358, 1358, 1358, 1358, 1358, 1357, 1359, 1359, 1359, 1359, 1359, 1370, 1373, 1374, 1374, 1374, 1374, 1374, 1371, 1362, 1362, 1365, 1365, 1365, 1363, 1367, 1367, 1367, 1366, 1366, 1366, 1366, 1364, 1361, 1361, 1361, 1361, 1364, 1364],
} as const;
