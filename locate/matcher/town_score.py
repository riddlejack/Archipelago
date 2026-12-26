import torch,numpy as np,json
Q,_=torch.load('geo_q.pt',weights_only=False); d=np.load('geo_street.npz'); v,p=d['v'],d['p']
def km(a,b): a,b=np.radians(a),np.radians(b); return 12742*np.arcsin(np.sqrt(np.clip(np.sin((a[...,0]-b[...,0])/2)**2+np.cos(a[...,0])*np.cos(b[...,0])*np.sin((a[...,1]-b[...,1])/2)**2,0,1)))
def regions(v,p,bw=60.,sep=75.,n=20,T=.02,K=400):
    v,p=v[:K],p[:K]; w=np.exp((v-v[0])/T); D=km(p[:,None],p[None]); s=(w*np.exp(-D/bw)).sum(1); out=[]
    for j in np.argsort(-s):
        if all(D[j,k]>sep for k in out): out.append(j)
        if len(out)==n: break
    return p[out]
R=[]
for i,(f,kind,la,lo,st) in enumerate(Q):
    if st.startswith('jack'): pass
    e=km(regions(v[i],p[i]),np.array([la,lo])); R.append((st,kind,e))
def show(n,S):
    print(n,len(S),'| first guess within 25/200/750 km',[sum(e[0]<t for *_,e in S) for t in (25,200,750)],'| one of 10 within 25/50/100/200',[sum(e[:10].min()<t for *_,e in S) for t in (25,50,100,200)],'| one of 20',[sum(e.min()<t for *_,e in S) for t in (25,50,100,200)],'median first',round(float(np.median([e[0] for *_,e in S]))))
show('all',R); show('by kind (26)',[r for r in R if r[0]=='kind']); show('open strangers',[r for r in R if r[0].startswith('stranger')]); show('open jack',[r for r in R if r[0].startswith('jack')])
hard={'village','night','snow','field','fields','forest','window','nature','suburb'}; print(sorted({r[1] for r in R})); show('hard kinds',[r for r in R if r[1] in hard])
for r in R:
    if r[0]=='kind': print(r[1],round(r[2][0]),round(r[2][:10].min()),round(r[2].min()),end=' ; ')

L={x['photo']:x['look'] for x in json.load(open(__import__('sys').argv[1]+'open/open.json'))}; print()
a=b=c=n=0
for (f,kind,la,lo,st),r in zip(Q,R):
    k=f.split('/')[-1]
    if k in L and '/open/' in f:
        n+=1; ai=min(km(np.array(l[:2]),np.array([la,lo])) for l in L[k]); us=r[2].min()
        if ai>25: print('AI five miss',k,kind,round(ai),'km; list of 20',round(us),'km')
        a+=ai<25; b+=us<25; c+=min(ai,us)<25
print(n,'open photos: AI five within 25 km',a,'| list of 20',b,'| either',c)
