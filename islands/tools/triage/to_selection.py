#!/usr/bin/env python3
"""Turn triage keeps into pipeline/config/selection.csv rows (appends missing ones; never removes)."""
import csv, json, os
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
idx = json.load(open(os.path.join(HERE, 'cache', 'index.json')))
files = {f['id']: f for f in idx['files']}
marks = {r['id']: r for r in csv.DictReader(open(os.path.join(ROOT, 'content/photography/triage.csv')))}
sel_path = os.path.join(ROOT, 'pipeline/config/selection.csv')
rows = list(csv.DictReader(open(sel_path))); have = {r['archive_path'] for r in rows}
trips = {t['id']: t for t in json.load(open(os.path.join(ROOT, 'pipeline/config/trips.json')))['trips']} if os.path.exists(os.path.join(ROOT, 'pipeline/config/trips.json')) else {}
added = 0
for mid, m in marks.items():
    f = files.get(mid)
    if not f or m.get('mark') != 'keep' or f['source'] != 'archive': continue
    rel = os.path.join('By Location', f['rel'])
    if rel in have: continue
    place = trips.get(f['trip'], {}).get('place') or f['trip_folder'].split(' - ')[-1]
    rows.append({'archive_path': rel, 'trip': f['trip'], 'place': place, 'title': os.path.splitext(f['name'].split('__')[0])[0]}); have.add(rel); added += 1
with open(sel_path, 'w', newline='') as fh:
    w = csv.DictWriter(fh, fieldnames=['archive_path', 'trip', 'place', 'title']); w.writeheader(); w.writerows(rows)
print(f'added {added} rows; selection.csv now has {len(rows)} rows. Lightroom-export keeps are listed but not added (they live outside the archive); run the pipeline next.')
