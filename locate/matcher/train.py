# python train.py NAME LIST --steps 20000 [--batch 16 --places 28 --tune 0 --out DIR --test LIST]   goes on from DIR/NAME.pt if it is there; takes whatever prep.py has made so far
import argparse,torch,numpy as np,pandas as pd,os,time,math,threading,queue,copy,cv2,numba,json,world as W
from net import Both,Eye
from view import view
CELL=360/512
def cands(rng,house,ground,N):
    """places to tell apart: the true one, a third within 9 m, a quarter within 80, the rest up to 200, mostly along roads and paths, seldom inside a house"""
    y,x=np.nonzero((ground==6)|(ground==7)); P=[rng.normal(0,.1,2)]; r=np.hypot(x+.5-W.R,W.R-y-.5); near,far=np.flatnonzero((r>8)&(r<80)),np.flatnonzero((r>50)&(r<200))
    while len(P)<N:
        z=len(P)/N; a=rng.uniform(0,2*np.pi); w=near if z<.6 else far
        if z<.35: q=rng.uniform(.8,9); p=np.r_[q*np.cos(a),q*np.sin(a)]
        elif len(w)>20 and rng.random()<.65: k=rng.choice(w); p=np.r_[x[k]+rng.random()-W.R,W.R-y[k]-rng.random()]
        else: q=(80 if z<.6 else 200)*math.sqrt(rng.random()); p=np.r_[q*np.cos(a),q*np.sin(a)]
        if house[int(W.R-p[1]),int(p[0]+W.R)] and rng.random()<.95: continue
        P.append(p)
    return np.array(P,np.float32)
def mirror(w): S,g,h,G,r=w; S=S.copy(); S[:,[0,2]]*=-1; return S,np.ascontiguousarray(g[:,::-1]),h[:,::-1],np.ascontiguousarray(G[:,::-1]),np.roll(r[::-1],1).copy()
def one(i,rng,N,fresh=True,hills=True):
    st=cv2.imread(f'st/{i}.jpg'); w=W.load(f'wd/{i}.z'); w=w if hills else W.flat(w); y=rng.uniform(0,360)
    if fresh and rng.random()<.5: st=st[:,::-1]; w=mirror(w)
    S,g,h,G,r=w; p=cands(rng,h,g,N); im,m=view(st,y,rng); return (*W.seen(p,float(rng.uniform(1.5,2.6)),S,g,G,r,250.),im,m,np.float32(y),p)
class Feed:
    def __init__(s,d,B,N,threads,seed,hills=True): s.d,s.B,s.N,s.h=d,B,N,hills; s.acc=d.acc.values if 'acc' in d else np.zeros(len(d)); s.lat,s.lon,s.ids=d.lat.values,d.lon.values,list(d.id); s.ok=[]; s.built={}; s.t=0; s.q=queue.Queue(threads+2); s.L=threading.Lock(); s.look(); [threading.Thread(target=s.run,args=((seed,k),),daemon=True).start() for k in range(threads)]
    def look(s):
        with s.L:
            if time.time()-s.t>120 and len(s.ok)<len(s.ids): a,b=set(os.listdir('st')),set(os.listdir('wd')); s.ok=[k for k,i in enumerate(s.ids) if f'{i}.jpg' in a and f'{i}.z' in b]; s.t=time.time()
    def draw(s,rng):
        """places with houses near come up more often than motorways and fields"""
        I=[]
        while len(I)<s.B:
            i=int(rng.choice(s.ok))
            if i in I: continue
            if i not in s.built: h=W.load(f'wd/{s.ids[i]}.z')[2]; s.built[i]=h[W.R-60:W.R+60,W.R-60:W.R+60].mean()>.02
            if s.built[i] or rng.random()<.5: I.append(i)
        return I
    def make(s,rng,I,fresh=True):
        v=[one(s.ids[i],rng,s.N,fresh,s.h) for i in I]; la,lo=s.lat[I],s.lon[I]; same=np.hypot((la[:,None]-la)*111195,(lo[:,None]-lo)*111195*np.cos(np.radians(la[:,None])))<800
        z=list(zip(*v)); return [torch.from_numpy(np.concatenate(k)) for k in z[:3]]+[torch.from_numpy(np.stack(k)) for k in z[3:]]+[torch.from_numpy(same),torch.from_numpy(s.acc[I].astype(np.float32))]
    def run(s,seed):
        rng=np.random.default_rng(seed)
        while 1:
            s.look()
            if len(s.ok)<8*s.B: time.sleep(5); continue
            try: s.q.put(s.make(rng,s.draw(rng)))
            except Exception as e: print('a batch failed',repr(e)[:200],flush=True); time.sleep(1)
ROW=torch.tensor(np.clip(np.searchsorted(W.EL,50.625-(np.arange(28)+.5)*78.75/28)-1,0,W.E-1))      # the map's row behind each row of tokens
def target(y,P,acc):
    """how likely the camera really was at each place and direction, given how exact the list's position is; 1 at the stated one"""
    q=torch.where(acc<=.5,.8,torch.where(acc<=2,1.3,2.5))[:,None]; u=torch.where(acc<=.5,1.,torch.where(acc<=2,1.5,3.))[:,None]
    c=(y/CELL-63.5)%512; a=torch.arange(512,device=y.device); da=(a-c[:,None]+256)%512-256; return -(da/u)[:,None]**2/2-((P**2).sum(-1)/q**2)[...,None]/2
def loss(net,eye,b,amp):
    K,Z,X,im,m,y,P,same,acc=b; n=len(im); N=P.shape[1]; dev=y.device
    with amp(): f,see=net.p(eye(im),im,m,True); g=net.m(K,Z,X)
    s=net.score(f,g).view(n,n,-1,512); i=torch.arange(n,device=dev); lo=s[i,i].flatten(1); good=torch.logsumexp(lo+target(y,P,acc).flatten(1),1); L1=(torch.logsumexp(lo,1)-good).mean()
    # against the other pictures' places too: is it this town at all?
    s2=s.masked_fill((same&~torch.eye(n,dtype=torch.bool,device=dev))[...,None,None],-1e4).flatten(1); L2=(torch.logsumexp(s2,1)-good).mean()
    # a lesson on the way: what stands in each patch, and how near, as the map has it
    col=((y/CELL-63.5)[:,None]+4*torch.arange(32,device=dev)+1.5).round().long()%512; k0=K[::N][i[:,None],col][:,:,ROW.to(dev)].transpose(1,2).long(); z0=Z[::N][i[:,None],col][:,:,ROW.to(dev)].transpose(1,2).float()/255; w=m.view(n,28,32,4).mean(-1)
    L3=((torch.nn.functional.cross_entropy(see[:,:-1],k0,reduction='none')+4*(see[:,-1]-z0).abs())*w).sum()/w.sum()
    with torch.no_grad(): k=lo.argmax(1); q=P[i,k//512]; r=q.norm(dim=1); da=(k%512-(y/CELL-63.5)+256)%512-256; e=[(r<2).float().mean(),(r<10).float().mean(),(da.abs()<7).float().mean(),(s2.argmax(1)//(512*N)==i).float().mean()]
    return .5*L1+.5*L2+.2*L3,torch.stack([L1.detach(),L2.detach(),L3.detach(),*e])
if __name__=='__main__':
    a=argparse.ArgumentParser(); a.add_argument('name'); a.add_argument('list'); a.add_argument('--steps',type=int,default=20000); a.add_argument('--batch',type=int,default=16); a.add_argument('--places',type=int,default=28); a.add_argument('--tune',type=int,default=0); a.add_argument('--out',default='.'); a.add_argument('--test'); a.add_argument('--threads',type=int,default=2); a.add_argument('--lr',type=float,default=1.5e-3); a.add_argument('--flat',action='store_true'); a.add_argument('--every',type=int,default=500); a.add_argument('--stop',type=int,default=0); a.add_argument('--hours',type=float,default=1e9); a=a.parse_args()
    dev='cuda' if torch.cuda.is_available() else 'cpu'; bf=dev=='cpu' or torch.cuda.is_bf16_supported(including_emulation=False); amp=lambda: torch.autocast(dev,torch.bfloat16,enabled=bf); numba.set_num_threads(1); cv2.setNumThreads(1)
    torch.manual_seed(0); net=Both().to(dev); eye=Eye(a.tune).to(dev); ema=copy.deepcopy(net); emaeye=copy.deepcopy(eye) if a.tune else eye; f=f'{a.out}/{a.name}.pt'; st=0; os.makedirs(a.out,exist_ok=True); learn=[p for p in eye.parameters() if p.requires_grad]
    if dev=='cuda': torch.backends.cuda.matmul.allow_tf32=True
    opt=torch.optim.AdamW([dict(params=net.parameters(),k=1.),dict(params=learn,k=.05)] if learn else [dict(params=net.parameters(),k=1.)],a.lr,weight_decay=.02)
    if os.path.exists(f):
        c=torch.load(f,map_location=dev,weights_only=False); net.load_state_dict(c['net']); ema.load_state_dict(c['ema']); st=c['step']; print('goes on from step',st)
        if a.tune and 'eye' in c: eye.load_state_dict(c['eye']); emaeye.load_state_dict(c['emaeye'])
        if len(c['opt']['param_groups'])==len(opt.param_groups): opt.load_state_dict(c['opt'])
        else: print('another choice of what learns: the optimizer starts afresh')
    def save(): c=dict(net=net.state_dict(),ema=ema.state_dict(),opt=opt.state_dict(),step=st,args=vars(a)); c.update(dict(eye=eye.state_dict(),emaeye=emaeye.state_dict()) if a.tune else {}); torch.save(c,f+'.t'); os.replace(f+'.t',f)
    d=pd.read_parquet(a.list); feed=Feed(d,a.batch,a.places,a.threads,st+1,not a.flat); print(sum(p.numel() for p in net.parameters())/1e6,'M weights,',len(feed.ok),'of',len(d),'pictures ready, on',dev,flush=True); tests=None; t0=time.time(); s0=st; H=[]; last=time.time()
    if a.test:
        e=pd.read_parquet(a.test).sample(frac=1,random_state=0); q=Feed(e,16,28,0,0,not a.flat); tests=[q.make(np.random.default_rng(j),(q.ok+q.ok)[j:j+16],False) for j in range(0,len(q.ok),16)]
    while st<a.steps and not (a.stop and st-s0>=a.stop) and time.time()-t0<a.hours*3600:
        lr=min(1,(st+1)/300)*(.02+.98*(.5+.5*math.cos(math.pi*st/a.steps)))*a.lr
        for g in opt.param_groups: g['lr']=lr*g['k']
        b=[v.to(dev,non_blocking=True) for v in feed.q.get()]; L,i=loss(net,eye,b,amp); opt.zero_grad(); L.backward(); st+=1; n=torch.nn.utils.clip_grad_norm_(net.parameters(),1.)+(torch.nn.utils.clip_grad_norm_(learn,1.) if learn else 0)
        if not (torch.isfinite(L) and torch.isfinite(n)): print('step',st,'left out: not a finite number',flush=True); continue
        opt.step(); H.append(i); m=min(.999,(st+1)/(st+20))
        with torch.no_grad():
            for x,y in [(ema,net)]+([(emaeye,eye)] if a.tune else []):
                for u,v in zip(x.parameters(),y.parameters()):
                    if v.requires_grad: u.lerp_(v,1-m)
        if st%50==0 and H: print(st,f'{(time.time()-t0)/(st-s0):.2f} s a step, waiting {feed.q.qsize()} | near %.2f town %.2f see %.2f | <2m %.2f <10m %.2f dir %.2f town %.2f'%tuple(torch.stack(H[-50:]).mean(0).tolist()),f'| {net.t.exp().item():.2f}',flush=True)
        if st%a.every==0 or st==a.steps:
            if tests:
                with torch.no_grad(): v=torch.stack([loss(ema,emaeye,[k.to(dev) for k in b],amp)[1] for b in tests]).mean(0).tolist()
                print('TEST',st,'near %.3f town %.3f see %.2f | <2m %.2f <10m %.2f dir %.2f town %.2f'%tuple(v),flush=True)
        if st%a.every==0 or st==a.steps or time.time()-last>600: save(); last=time.time()
    save(); print('stopped at',st,f'{time.time()-t0:.0f}s')
