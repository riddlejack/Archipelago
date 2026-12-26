# python evaluate.py NAME.pt LIST [--n 40] [--flat] [--far]: the same cut-outs OrienterNet got (orienternet.py), the spot unknown within 44 m; with --far within 150 m. Writes bench/NAME.json
import argparse,torch,numpy as np,pandas as pd,json,time,cv2,os,world as W
from net import Both,Eye
from view import view
from concurrent.futures import ThreadPoolExecutor
CELL=360/512; POOL=ThreadPoolExecutor(os.cpu_count()); a=argparse.ArgumentParser(); a.add_argument('net'); a.add_argument('list'); a.add_argument('--n',type=int); a.add_argument('--flat',action='store_true'); a.add_argument('--far',action='store_true'); a=a.parse_args(); dev='cuda' if torch.cuda.is_available() else 'cpu'
b=pd.read_parquet(a.list); rng=np.random.default_rng(0); yb=rng.uniform(0,360,len(b)); O=rng.uniform(-24,24,(len(b),2))*(3.5 if a.far else 1); R=[]; t0=time.time()
c=torch.load(a.net,map_location=dev,weights_only=False); net=Both().to(dev).eval(); net.load_state_dict(c['ema']); eye=Eye().to(dev); 'emaeye' in c and eye.load_state_dict(c['emaeye']); print('step',c['step'])
AMP=lambda: torch.autocast(dev,torch.bfloat16,enabled=dev=='cpu' or torch.cuda.is_bf16_supported(including_emulation=False))
def run(f,P,w):
    S,g,h,G,r=w
    with AMP(): return torch.cat([net.score(f,net.m(*[torch.from_numpy(v).to(dev) for v in k]))[0] for k in POOL.map(lambda i:W.seen(P[i:i+128],2.2,S,g,G,r,250.),range(0,len(P),128))])
with torch.inference_mode():
    for i,r in enumerate(b.itertuples()):
        if (a.n and i%max(1,len(b)//a.n)) or not os.path.exists(f'st/{r.id}.jpg'): continue
        w=W.load(f'wd/{r.id}.z'); w=W.flat(w) if a.flat else w; h=w[2]; im,m=[torch.from_numpy(v)[None].to(dev) for v in view(cv2.imread(f'st/{r.id}.jpg'),yb[i])]
        with AMP(): f=net.p(eye(im),im,m)
        L,G=(150,4) if a.far else (44,2); x=np.arange(-L,L+.1,G); P=np.stack(np.meshgrid(x,x),-1).reshape(-1,2); P=P[np.hypot(*P.T)<=L]+O[i]; P=P.astype(np.float32); P=P[h[(W.R-P[:,1]).astype(int),(P[:,0]+W.R).astype(int)]==0]
        s=run(f,P,w); u=yb[i]/CELL-63.5; k=torch.arange(512,device=dev); near=((k-u+256)%512-256).abs()<10/CELL; res=dict(i=i,town=r.town,built=float(h[W.R-64:W.R+64,W.R-64:W.R+64].mean()))
        for n,mask in (('',None),('10',near)):
            q=s if mask is None else s.masked_fill(~mask,-1e9); best=q.max(1).values.topk(20 if a.far else 6).indices.cpu().numpy()
            F=np.concatenate([P[j]+np.stack(np.meshgrid(*[np.arange(-2,2.1,1) if a.far else np.arange(-1.5,1.6,.5)]*2),-1).reshape(-1,2) for j in best]).astype(np.float32); z=run(f,F,w); z=z if mask is None else z.masked_fill(~mask,-1e9); j=int(z.argmax())
            res['e'+n]=float(np.hypot(*F[j//512])); res['da'+n]=float(((j%512-u+256)%512-256)*CELL)
        R.append(res)
json.dump(R,open('bench/'+os.path.basename(a.net)[:-3]+('-far' if a.far else '')+'.json','w')); print(f'{time.time()-t0:.0f}s')
def p(n,S):
    for k in ('e','e10'):
        if S: v=np.array([r[k] for r in S]); print(f'{n:16s} {len(S):4d}','any direction ' if k=='e' else 'within 10 deg ','within 1/3/5/10 m',[int(100*(v<t).mean()) for t in (1,3,5,10)],'within 25 m',int(100*(v<25).mean()),'middle',round(float(np.median(v)),1))
p('all',R)
for t in sorted(set(r['town'] for r in R)): p(t,[r for r in R if r['town']==t])
p('built up',[r for r in R if r['built']>.12]); da=np.array([r['da'] for r in R]); print('direction within 5 degrees',round(float((abs(da)<5).mean()),2),'lean of the good ones',round(float(np.median([r['da'] for r in R if r['e']<5] or [0])),2))
