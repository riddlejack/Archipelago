#!/usr/bin/env python3
"""Write one sheet per room from Jack's answers on the sort page: what leads, what is used, what needs an edit
first, what is skipped, and what he has not answered.

Usage: sort_sheet.py            (after tools/triage/sort_build.py)
Reads tools/triage/cache/sort-index.json and content/photography/sort.csv.
Writes docs/photography-run/sheets/picks-<room>.md. Generated: do not edit by hand.
"""
import csv, json, os
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
IDX = json.load(open(os.path.join(HERE, 'cache', 'sort-index.json')))
ANS = {r['id']: r for r in csv.DictReader(open(os.path.join(ROOT, 'content', 'photography', 'sort.csv'), newline=''))}
OUT = os.path.join(ROOT, 'docs', 'photography-run', 'sheets')
PICK = [('star', 'Prominent'), ('use', 'Use'), ('use-edit', 'Use, after an edit'), ('', 'Not answered'), ('skip', 'Skip')]
MARK = {'keep': 'keep', 'edit': 'edits needed', 'maybe': 'maybe', 'stack': 'stack'}
ARCHIVE = '~/Pictures/Photography Travel Archive/By Location/'


def trip_of(f):
    if f['source'] == 'album':
        place = ANS.get(f['id'], {}).get('place', '')
        return IDX['trip_of_place'].get(place, 'other') if place else 'unplaced'
    return f['trip']


def state(f):
    if f['source'] == 'triage':
        return f'finished file on disk (triage: {MARK.get(f.get("mark"), "selected")})'
    return 'RAW on the SD-card album, needs an export' if f['source'] == 'album' else 'RAW in Lightroom, needs an export'


def where(f):
    p = f['path']
    if f['source'] == 'triage' and not p.startswith('/'):
        p = ARCHIVE + p
    return p.replace(os.path.expanduser('~'), '~')


def thumb(f):
    return f'tools/triage/cache/{"thumbs" if f["source"] == "triage" else "sort-thumbs"}/{f["id"]}.jpg'


def main():
    everything = IDX['selected'] + IDX['album'] + IDX['lightroom']
    room_of = IDX.get('room_of', {})
    in_a_room = {t for r in IDX['rooms'] for t in r[2]}
    links = IDX['links']
    by_id = {f['id']: f for f in everything}
    rooms = [(r[0], r[1], r[2]) for r in IDX['rooms']] + [('none', 'Places without a room', None)]
    for rid, rname, trips in rooms:
        def mine(f):
            o = room_of.get(f['id'])
            if o:
                return o == rid
            t = trip_of(f)
            return (t in trips) if trips is not None else (t not in in_a_room and t not in IDX['finished'])
        items = [f for f in everything if mine(f)]
        order = trips or sorted({trip_of(f) for f in items})
        items.sort(key=lambda f: (order.index(trip_of(f)) if trip_of(f) in order else 99, trip_of(f), f.get('dt') or '9', f['name']))
        n = lambda p: sum(1 for f in items if ANS.get(f['id'], {}).get('pick', '') == p)
        lines = [f'# {rname}: what Jack marked on the sort page', '',
                 f'Generated {datetime.now().strftime("%B %-d, %Y, %H:%M")} by `tools/triage/sort_sheet.py` from `content/photography/sort.csv`; do not edit by hand. '
                 'Previews are local (`tools/triage/cache/`, not in git; rebuild with `tools/triage/sort.sh --rebuild`). RAW previews are the camera\'s unedited JPEGs. '
                 'A photograph marked for use that is still a RAW cannot enter the room until Jack exports the edit to `~/Pictures/Lightroom Exports/<trip>/`.', '',
                 f'{len(items)} photographs: {n("star")} prominent, {n("use")} use, {n("use-edit")} use after an edit, {n("skip")} skip, {n("")} not answered.', '']
        for t in sorted({trip_of(f) for f in items}, key=lambda t: (order.index(t) if t in order else 99, t)):
            here = [f for f in items if trip_of(f) == t]
            lines += [f'## {IDX["trip_names"].get(t, t)}', '']
            for p, label in PICK:
                group = [f for f in here if ANS.get(f['id'], {}).get('pick', '') == p]
                if not group:
                    continue
                if p == 'skip':
                    lines += [f'**{label} ({len(group)}):** ' + ', '.join(f['name'].split('__')[0] for f in group), '']
                    continue
                lines += [f'**{label} ({len(group)})**', '', '| file | taken (camera clock) | state | same shot / looks like | Jack\'s note | source | preview |', '|---|---|---|---|---|---|---|']
                for f in group:
                    l = links.get(f['id'], {})
                    rel = '; '.join(filter(None, [
                        'same shot as ' + ', '.join(by_id[i]['name'].split('__')[0] for i in l.get('same', []) if i in by_id) if l.get('same') else '',
                        'looks like ' + ', '.join(by_id[i]['name'].split('__')[0] for i in l.get('near', [])[:4] if i in by_id) if l.get('near') else '']))
                    note = (ANS.get(f['id'], {}).get('note') or '').replace('|', '/').strip()
                    lines.append(f'| {f["name"].split("__")[0]} | {(f.get("dt") or "")[:16]} | {state(f)} | {rel} | {note} | `{where(f)}` | `{thumb(f)}` |')
                lines.append('')
        open(os.path.join(OUT, f'picks-{rid}.md'), 'w').write('\n'.join(lines))
        print(f'picks-{rid}.md: {len(items)} photographs')


if __name__ == '__main__':
    main()
