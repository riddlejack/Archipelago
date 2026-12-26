import torch,numpy as np,pandas as pd,pickle,os,time,sys,math,threading,queue,numba,world as W
from net import Both
tag,hours=sys.argv[1],float(sys.argv[2]); torch.set_num_threads(3); numba.set_num_threads(1)
d=pd.read_parquet('train.parquet'); T=np.load('tok/train.npy',mmap_mode='r'); M=np.load('tok/train_m.npy',mmap_mode='r'); Y=np.load('tok/train_y.npy',mmap_mode='r'); per=2; ids=list(d.id); lat,lon=d.lat.values,d.lon.values
B,N=16,28; CELL=360/512
def cands(rng,house):
    P=[np.r_[rng.normal(0,.15,2)]]
    while len(P)<N:
        if len(P)<13: r=rng.uniform(.8,9)
        else: r=64*math.sqrt(rng.random())
        a=rng.uniform(0,2*np.pi); p=np.r_[r*np.cos(a),r*np.sin(a)]
        if house[int(W.R-p[1]),int(p[0]+W.R)] and rng.random()<.95: continue
        P.append(p)
    return np.array(P,np.float32)
def batch(rng):
    ok=np.flatnonzero(Y[::per,3]==1); I=[]
    while len(I)<B:
        i=int(rng.choice(ok))
        if i not in I and os.path.exists(f'wd/{ids[i]}.pkl'): I.append(i)
    K,Z,X,tok,m,y,P=[],[],[],[],[],[],[]
    for i in I:
        S,g,h=pickle.load(open(f'wd/{ids[i]}.pkl','rb')); p=cands(rng,h); k,z,x=W.seen(p,float(rng.uniform(1.6,2.6)),S,g,250.); K.append(k); Z.append(z); X.append(x); P.append(p); n=i*per+int(rng.integers(per)); tok.append(T[n]); m.append(M[n]); y.append(Y[n,0])
    la,lo=lat[I],lon[I]; same=np.hypot((la[:,None]-la)*111195,(lo[:,None]-lo)*111195*np.cos(np.radians(la[:,None])))<400
    return [torch.from_numpy(np.concatenate(v)) for v in (K,Z,X)]+[torch.from_numpy(np.stack(tok)).float(),torch.from_numpy(np.stack(m)).float()/255,torch.tensor(np.array(y)),torch.from_numpy(np.stack(P)),torch.from_numpy(same)]
def target(y,P):
    """soft: the true place and direction and what lies right beside them"""
    c=(y/CELL-63.5-.0)%512; a=torch.arange(512); da=((a-c[:,None]+256)%512-256); w=torch.exp(-da**2/2/1.)[:,None]*torch.exp(-(P**2).sum(-1)/2/.8**2)[...,None]; return w/w.sum((1,2),keepdim=True)
def loss(net,b,far=True):
    K,Z,X,t,m,y,P,same=b; n=len(t); f=net.p(t,m); g=net.m(K,Z,X); s=net.score(f,g).view(n,n,-1,512); own=s[torch.arange(n),torch.arange(n)]; w=target(y,P)
    lo=own.flatten(1); L1=-(w.flatten(1)*lo.log_softmax(1)).sum(1).mean()
    # against the other pictures' places too: is it this town at all?
    s2=s.masked_fill((same&~torch.eye(n,dtype=torch.bool))[...,None,None],-1e4).flatten(1); q=torch.logsumexp(own.flatten(1)+torch.log(w.flatten(1)*0+1),1); L2=(torch.logsumexp(s2,1)-torch.logsumexp(lo,1)).mean()
    with torch.no_grad(): k=lo.argmax(1); r=torch.hypot(*P[torch.arange(n),k//512].T); da=((k%512-(y/CELL-63.5))+256)%512-256
    return L1+.5*L2,(L1.item(),L2.item(),(r<2).float().mean().item(),(r<10).float().mean().item(),(da.abs()<7).float().mean().item(),(s2.argmax(1)//(512*N)==torch.arange(n)).float().mean().item())
if __name__=='__main__':
    torch.manual_seed(0); net=Both(); print(sum(p.numel() for p in net.parameters())/1e6,'M'); step0=0
    opt=torch.optim.AdamW(net.parameters(),1e-3,weight_decay=.02); q=queue.Queue(4)
    if os.path.exists(f'{tag}.pt'): c=torch.load(f'{tag}.pt'); net.load_state_dict(c['net']); opt.load_state_dict(c['opt']); step0=c['step']
    def feed(s):
        rng=np.random.default_rng([s,step0])
        while 1: q.put(batch(rng))
    for s in range(2): threading.Thread(target=feed,args=(s,),daemon=True).start()
    t0=time.time(); H=[]; st=step0
    while time.time()-t0<hours*3600:
        fr=(time.time()-t0)/hours/3600; lr=1.5e-3*min(1,(st+1)/100)*(.5+.5*math.cos(math.pi*fr)); 
        for g in opt.param_groups: g['lr']=lr
        L,i=loss(net,q.get()); opt.zero_grad(); L.backward(); torch.nn.utils.clip_grad_norm_(net.parameters(),1.); opt.step(); H.append(i); st+=1
        if st%5==0: print(st,f'{time.time()-t0:.0f}s','near %.2f town %.2f | <2m %.2f <10m %.2f dir %.2f town %.2f'%tuple(np.mean(H[-5:],0)),f'{net.t.exp().item():.2f}',flush=True)
        if st%200==0: torch.save(dict(net=net.state_dict(),opt=opt.state_dict(),step=st),f'{tag}.pt')
    torch.save(dict(net=net.state_dict(),opt=opt.state_dict(),step=st),f'{tag}.pt')
