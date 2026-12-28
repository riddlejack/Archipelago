import json,math,sys
def hv(a,b,c,d):
    a,b,c,d=map(math.radians,(a,b,c,d));return 12742*math.asin(math.sqrt(math.sin((c-a)/2)**2+math.cos(a)*math.cos(c)*math.sin((d-b)/2)**2))
import mly
from concurrent.futures import ThreadPoolExecutor as P
S={s['n']:s for s in json.load(open('SEALED.json'))};R={int(json.loads(l)['photo'][1:4])-500:json.loads(l)['guesses'] for l in open('/mnt/project-files/gemini-ranked-fresh63.jsonl')};K=sorted(R)
def near100(k):
    r=mly.near(S[k]['lat'],S[k]['lon'],100,2000);g=lambda d:(d.get('computed_geometry') or d['geometry'])['coordinates'];return k,sum(hv(S[k]['lat'],S[k]['lon'],g(d)[1],g(d)[0])<=.1 for d in r)
with P(8) as p:N=dict(p.map(near100,K))
json.dump(N,open('w/near100.json','w'))
A={}
for l in open('guesses.txt'):
    p=l.split()
    if int(p[0]) in R:A[int(p[0])]=(hv(float(p[1]),float(p[2]),S[int(p[0])]['lat'],S[int(p[0])]['lon']),float(p[3]))
W={int(k):v for k,v in json.load(open('w/gptweb.json')).items()}
D={k:[hv(g['lat'],g['lon'],S[k]['lat'],S[k]['lon']) for g in R[k]] for k in K}
U={k:[(d,g['chance'],g['lat'],g['lon'],g['place']) for d,g in zip(D[k],R[k]) if g['chance']>=5][:5] for k in K}
has=[k for k in K if N[k]>0]
for nm,s in(('all',K),('street photo within 100 m',has)):
    print(nm,len(s),'Claude',sum(A[k][0]<=1.5 for k in s),'gem first n',{n:sum(min(D[k][:n])<=1.5 for k in s) for n in(1,3,5,8)},'chance>=5,max5',sum(min([u[0] for u in U[k]] or [9e9])<=1.5 for k in s),'union w Claude',sum(min([u[0] for u in U[k]]+[A[k][0]])<=1.5 for k in s))
gi=lambda k:min([u[0] for u in U[k]] or [9e9])<=1.5
print('gained',[(k,N[k],round(A[k][0],1)) for k in K if gi(k) and A[k][0]>1.5]);print('lost',[(k,N[k],round(A[k][0],2),round(min(D[k]),1)) for k in K if not gi(k) and A[k][0]<=1.5])
print('places to search',sum(len(U[k]) for k in K),[len(U[k]) for k in K]);json.dump({k:U[k] for k in K},open('w/ranked.json','w'))
