import torch,numpy as np,pandas as pd,pickle,sys,time,json,world as W
from net import Both
tag=sys.argv[1]; b=pd.read_parquet('bench/b.parquet'); T=np.load('tok/bench.npy',mmap_mode='r'); M=np.load('tok/bench_m.npy'); Y=np.load('tok/bench_y.npy'); CELL=360/512
rng=np.random.default_rng(0); yb=rng.uniform(0,360,len(b)); O=rng.uniform(-24,24,(len(b),2)); assert np.allclose(yb,Y[:,0],atol=1e-3)
net=Both(); net.load_state_dict(torch.load(f'{tag}.pt')['net']); net.eval(); R=[]; t0=time.time()
def run(f,P,S,g):
    out=[]
    for i in range(0,len(P),256): out.append(net.score(f,net.m(*[torch.from_numpy(v) for v in W.seen(P[i:i+256],2.2,S,g,250.)]))[0])
    return torch.cat(out)
if len(sys.argv)>2: b=b.iloc[:int(sys.argv[2])]
with torch.inference_mode():
    for i,r in enumerate(b.itertuples()):
        S,g,h=pickle.load(open(f'wd/{r.id}.pkl','rb')); f=net.p(torch.from_numpy(T[i:i+1]).float(),torch.from_numpy(M[i:i+1]).float()/255)
        x=np.arange(-44,44.1,2); P=np.stack(np.meshgrid(x,x),-1).reshape(-1,2); P=P[np.hypot(*P.T)<=44]+O[i]*[1,1]; P=P.astype(np.float32); P=P[h[(W.R-P[:,1]).astype(int),(P[:,0]+W.R).astype(int)]==0]
        s=run(f,P,S,g); c=Y[i,0]/CELL-63.5; a=torch.arange(512); near=((a-c+256)%512-256).abs()<10/CELL; res=dict(i=i,town=r.town,nb=float(h[W.R-64:W.R+64,W.R-64:W.R+64].mean()))
        for k,mask in (('',None),('10',near)):
            q=s if mask is None else s.masked_fill(~mask,-1e9); best=q.max(1).values.topk(6).indices.numpy()
            F=np.concatenate([P[j]+np.stack(np.meshgrid(*[np.arange(-1.5,1.6,.5)]*2),-1).reshape(-1,2) for j in best]).astype(np.float32); z=run(f,F,S,g); z=z if mask is None else z.masked_fill(~mask,-1e9); n=int(z.argmax()); p=F[n//512]
            res['e'+k]=float(np.hypot(*p)); res['da'+k]=float(((n%512-c+256)%512-256)*CELL)
        R.append(res)
json.dump(R,open(f'bench/{tag}.json','w')); print(time.time()-t0)
def p(n,S):
    if not S: return
    for k in ('e','e10'): v=np.array([r[k] for r in S]); print(n,len(S),k,'within 1/3/5/10 m',[int(100*(v<t).mean()) for t in (1,3,5,10)],'median',round(np.median(v),1))
p('all',R)
for t in ('caen','ireland','beziers'): p(t,[r for r in R if r['town']==t])
p('built',[r for r in R if r['nb']>.12]); da=np.array([r['da'] for r in R]); print('bearing<5',(abs(da)<5).mean(),'bias of good ones',np.median([r['da'] for r in R if r['e']<5]))
