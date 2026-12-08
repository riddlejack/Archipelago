"""Wall A's sheet as the heath reads it under ?wallshape=1 (the plants lane, November 20, 2026).

The thicket in the alcove's mouth stands on the sheet's talus, not on the heightfield: at s 370 to 405 the sheet's
talus runs out to 10 to 15 m in front of the heightfield's wall, so the heightfield's ground there (y 3.4) lies inside
the rock, under the talus. heath.ts (THE ALCOVE'S THICKET) reads this table to root the thicket on the sheet and to
leave out the slump's lobes that the sheet's rock covers. The bank's plants (heath/kit.ts) read the cap's top from
it, so the bank's heath runs down to the cap's edge.

Reads cliff/face-lookout-shape2.json and .bin (make_face.py's sheet on the lowered clifftop) and writes
heath/sheet-shape2.json:
  alcove  wall A's stations S0..S1, each station's x, z, nx, nz, y_ground, o_foot, talus_top and the sheet's offset
          along the normal (metres) at y = Y0, Y0 + DY, ... (bilinear in the sheet's rows, as face.ts offsetAt), and the
          rows' kind there (0 face, 1 cap, 2 bank, 3 talus);
  brow    wall A's stations B0..B1 (the reshape's stretch and its eases), each station's x, z, nx, nz, y_cap, y_hi.

    pipeline/.venv/bin/python -I site/src/islands/australia/heath/sheet_table.py

Re-run it whenever face-lookout-shape2.* is re-made.
"""
import json
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
CLIFF = os.path.join(HERE, '..', 'cliff')
TAG = 'face-lookout-shape2'
S0, S1 = 350, 432
B0, B1 = 280, 482
Y0, Y1, DY = 0.0, 24.0, 1.0


def main() -> None:
    meta = json.load(open(os.path.join(CLIFF, TAG + '.json')))
    buf = open(os.path.join(CLIFF, TAG + '.bin'), 'rb').read()
    fields = meta['station_fields']
    nf = len(fields)
    rows = meta['rows']
    w = next(w for w in meta['walls'] if w['name'] == 'A')
    st = np.frombuffer(buf, np.float32, w['stations'] * nf, w['station_offset']).reshape(-1, nf)
    off = np.frombuffer(buf, np.int16, w['stations'] * rows['n'], w['offsets_offset']).reshape(-1, rows['n']) * 0.01
    kind = np.frombuffer(buf, np.uint8, w['stations'] * rows['n'], w['kind_offset']).reshape(-1, rows['n'])
    fi = {k: i for i, k in enumerate(fields)}
    ys = np.arange(Y0, Y1 + 1e-6, DY)
    out = []
    for s in range(S0, S1 + 1):
        r = st[s]
        o, k = [], []
        for y in ys:
            t = min(rows['n'] - 1.0, max(0.0, (y - rows['y0']) / rows['dy']))
            r0 = min(rows['n'] - 2, int(np.floor(t)))
            f = t - r0
            o.append(round(float(off[s, r0] * (1 - f) + off[s, r0 + 1] * f), 2))
            k.append(int(kind[s, int(round(t))]))
        out.append([s] + [round(float(r[fi[n]]), 3) for n in ('x', 'z', 'nx', 'nz', 'y_ground', 'o_foot', 'talus_top')] + [o, k])
    brow = [[s] + [round(float(st[s][fi[n]]), 3) for n in ('x', 'z', 'nx', 'nz', 'y_cap', 'y_hi')] for s in range(B0, B1 + 1)]
    doc = {
        '$comment': 'Written by heath/sheet_table.py from cliff/' + TAG + '.*; do not edit by hand.',
        'sheet': TAG,
        'alcove': {
            'y': [Y0, DY, len(ys)],
            'fields': ['s', 'x', 'z', 'nx', 'nz', 'y_ground', 'o_foot', 'talus_top', 'offsets', 'kinds'],
            'stations': out,
        },
        'brow': {'fields': ['s', 'x', 'z', 'nx', 'nz', 'y_cap', 'y_hi'], 'stations': brow},
    }
    path = os.path.join(HERE, 'sheet-shape2.json')
    with open(path, 'w') as fh:
        json.dump(doc, fh, separators=(',', ':'))
        fh.write('\n')
    print(f'{path}: the alcove s {S0} to {S1} at {len(ys)} heights, the brow s {B0} to {B1}; {os.path.getsize(path)} bytes')


if __name__ == '__main__':
    main()
