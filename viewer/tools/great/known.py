"""What the world's open catalogue of things knows of great buildings, in squares of a degree, for the rough copies (src/draft/great/known.ts).

    python viewer/tools/great/known.py WD.json SITE

WD.json: { id: { id, kind, name, lat, lon, cc, styles, year, height } } as asked of Wikidata (CC0) for churches, mosques, temples, palaces, castles, town halls,
stations, theatres, museums, parliaments, towers and lighthouses. SITE: the site's data; the files go to SITE/tall/known/, a few kB each. It says what a building is,
its manner, its age and its height, and nothing of how it looks. An entry within a kilometre of a square's edge is in the neighbour's file too.
"""
import json, math, os, sys

def name(la, lo): return f"{'N' if la >= 0 else 'S'}{abs(la):02d}{'E' if lo >= 0 else 'W'}{abs(lo):03d}"

def main(src, site):
    out = os.path.join(site, 'tall', 'known'); os.makedirs(out, exist_ok=True)
    cells = {}
    for v in json.load(open(src)).values():
        la, lo = v['lat'], v['lon']; row = [v['id'], round(la, 6), round(lo, 6), v['kind'], v['name']]
        styles = [s.replace(' architecture', '') for s in v.get('styles') or []]
        try: year = int(float(v['year'])) if v.get('year') else 0
        except ValueError: year = 0
        try: high = round(float(v['height']), 1) if v.get('height') else 0
        except ValueError: high = 0
        row += [styles, year, high]
        while row[-1] in (0, []): row.pop()
        near = 0.01 / max(0.1, math.cos(math.radians(la)))
        for c in {name(math.floor(la + a), math.floor(lo + b)) for a in (-0.01, 0, 0.01) for b in (-near, 0, near)}: cells.setdefault(c, []).append(row)
    for c, rows in cells.items():
        with open(os.path.join(out, c + '.json'), 'w') as f: json.dump(rows, f, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(out, 'index.json'), 'w') as f: json.dump(sorted(cells), f, separators=(',', ':'))
    size = [os.path.getsize(os.path.join(out, c + '.json')) for c in cells]
    print(len(cells), 'squares,', round(sum(size) / 1e6, 2), 'MB, the largest', max(size) // 1000, 'kB, the middle one', sorted(size)[len(size) // 2] / 1000, 'kB')

if __name__ == '__main__': main(*sys.argv[1:3])
