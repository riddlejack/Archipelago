#!/usr/bin/env python3
"""Write one Markdown sheet per trip listing every photo marked keep, edits-needed, maybe or stack,
with thumbnail paths, exposure data and Jack's notes, for design threads to read."""
import csv, json, os, collections
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
idx=json.load(open(os.path.join(HERE,'cache','index.json'))); files={f['id']:f for f in idx['files']}
marks={r['id']:r for r in csv.DictReader(open(os.path.join(ROOT,'content/photography/triage.csv')))}
out=os.path.join(ROOT,'docs/photography-run/sheets'); os.makedirs(out,exist_ok=True)
ORDER=['keep','edit','maybe','stack']; LABEL={'keep':'Keep','edit':'Edits needed','maybe':'Maybe','stack':'Stack'}
by=collections.defaultdict(list)
for mid,m in marks.items():
    f=files.get(mid)
    if f and m['mark'] in ORDER: by[f['trip']].append((m,f))
def ex(f):
    e=f.get('exposure') or {}; t=e.get('t'); parts=[]
    if t: parts.append(f"{t}s" if t>=1 else f"1/{round(1/t)}")
    if e.get('f'): parts.append(f"f/{e['f']}")
    if e.get('iso'): parts.append(f"ISO {e['iso']}")
    if e.get('mm'): parts.append(f"{round(e['mm'])}mm")
    return ' · '.join(parts)
index_lines=['# Sheets: what Jack kept, per trip','','Generated from content/photography/triage.csv and tools/triage/cache/index.json. Thumbnails are 1200 px previews under tools/triage/cache/thumbs/ (absolute paths below); sources are the paths in the archive column. Rejects are not listed.','','| trip | keep | edits needed | maybe | stack |','|---|---|---|---|---|']
for trip in sorted(by, key=lambda t:-len(by[t])):
    rows=by[trip]; c=collections.Counter(m['mark'] for m,_ in rows)
    index_lines.append(f"| [{trip}]({trip}.md) | {c['keep']} | {c['edit']} | {c['maybe']} | {c['stack']} |")
    L=[f"# {trip}",'',f"{len(rows)} photographs: {c['keep']} keep, {c['edit']} edits needed, {c['maybe']} maybe, {c['stack']} stack. Ordered by capture time within each mark. `note` is Jack's own words from the triage page.",'']
    for mk in ORDER:
        sub=sorted([r for r in rows if r[0]['mark']==mk], key=lambda r:(r[1].get('dt') or '', r[1]['name']))
        if not sub: continue
        L+= [f"## {LABEL[mk]} ({len(sub)})",'','| # | file | captured | size | exposure | class | thumbnail | archive path | note |','|---|---|---|---|---|---|---|---|---|']
        for i,(m,f) in enumerate(sub,1):
            name=f['name'].split('__')[0]; dt=(f.get('dt') or '')[:16]; size=f"{f.get('w')}×{f.get('h')}, {f['bytes']/1e6:.1f} MB"
            thumb=os.path.join(HERE,'cache',f['thumb']) if f.get('thumb') else ''
            extra=(f" ({f['sequence_len']}-frame sequence)" if f.get('sequence') else '')+(f" (+{f['dup_count']-1} similar)" if f.get('dup_count',0)>1 and f.get('dup_rank')==0 else '')
            L.append(f"| {i} | {name}{extra} | {dt} | {size} | {ex(f)} | {f['class']} | {thumb} | {f['rel']} | {(m.get('note') or '').replace('|','/')} |")
        L.append('')
    open(os.path.join(out,f"{trip}.md"),'w').write('\n'.join(L))
open(os.path.join(out,'README.md'),'w').write('\n'.join(index_lines)+'\n')
print(f"wrote {len(by)} sheets to {out}")
