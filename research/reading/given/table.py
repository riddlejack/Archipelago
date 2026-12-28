import json,os
KD='/tmp/w/arch/site/data/kits/'
def sid(L,v):
    if v<1:return ''
    n=1
    for s in L:
        n+=len(s['sizes'])
        if v<n:return s['id']
    return ''
T=[];TR=[]
hx=lambda f:'#%02x%02x%02x'%tuple(round(255*(max(0,min(1,v))**(1/2.2))) for v in f)
for f in sorted(os.listdir(KD)):
    if f=='index.json' or not f.endswith('.json'):continue
    k=json.load(open(KD+f));n=f[:-5]
    if not isinstance(k.get('houses'),list):continue
    L=((k.get('doc') or {}).get('facing') or {}).get('list',[])
    for i,h in enumerate(k['houses']):
        q=h['facts'];T.append(dict(like=f'{n}/{i}',cc=k['cc'],family=h['family'],use=h['use'],floors=h['floors'],h=round(h['h'],1),roof=h['roof'],storey=round(h['storey'],2),bay=round(h.get('bay') or 0,2),surf=sid(L,q[56]) if len(q)>66 else '',rsurf=sid(L,q[62]) if len(q)>66 else '',wall=hx(q[:3]),roofc=hx(q[4:7]),code=q[3],win=[round(q[20],2),round(q[21],2)],panes=q[24:26],row=bool(h.get('row'))))
    for t in k['trees']['library']: TR.append(f"{n}/{t.get('id')}")
json.dump(dict(houses=T,trees=TR),open('/tmp/w/rd/table.json','w'));print(len(T),len(TR))
import collections as c
print(c.Counter((t['code'],t['surf']) for t in T).most_common(45));print(c.Counter(t['rsurf'] for t in T).most_common(14))
