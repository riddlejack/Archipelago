# python run.py PART OF odd|even|ctrl-odd|ctrl-even
from m3d import *
import random
torch.set_num_threads(1);cv2.setNumThreads(1)
def solve2(M,x,l,ph,xy):
    L=[]
    for s in [(0,0),(8,0),(0,8),(-8,0),(0,-8),(12,12),(-12,12),(12,-12),(-12,-12)]:
        if L and max(a[0] for a in L)>=40:break      # a clear start is enough
        c=np.array([xy[0]+s[0],xy[1]+s[1],0.]);c[2]=M.ground(c[:2])[0]+1.6
        for yaw in range(0,360,30):
            p,X=pts(M,x,ph,look(yaw,5),c);r=pnp(p,X)
            if r and np.linalg.norm(r[1][:2]-xy)<60 and abs(r[1][2]-c[2])<8:L.append((len(r[2]),yaw,r))
    L.sort(key=lambda a:-a[0]);o={'first':[a[0] for a in L[:5]]};B=None
    for a in L[:3]:            # the three best starts are drawn again and matched with LoMa
        p,X=pts(M,l,ph,a[2][0],a[2][1]);q=pnp(p,X)
        if q and (B is None or len(q[2])>B[0]):B=(len(q[2]),q,float(np.linalg.norm(q[1]-a[2][1])))
        if q and len(q[2])>=200:break
    if 0:                       # second try: LoMa itself looks around, small pictures, from the start and from 4 m up
        o['second']=1;H,W=ph.shape[:2];sm=cv2.resize(ph,(W*5//8//16*16,H*5//8//16*16),interpolation=cv2.INTER_AREA);L=[]
        g=M.ground(xy)[0]
        for up in(1.6,4.):
            for yaw in range(0,360,40):
                p,X=pts(M,l,sm,look(yaw,5),np.array([xy[0],xy[1],g+up]));q=pnp(p,X)
                if q and np.linalg.norm(q[1][:2]-xy)<60 and abs(q[1][2]-g)<12:L.append((len(q[2]),q))
            if L and max(a[0] for a in L)>=60:break
        L.sort(key=lambda a:-a[0]);o['first2']=[a[0] for a in L[:4]]
        for n_,q0 in L[:2]:
            p,X=pts(M,l,ph,*q0[:2]);q=pnp(p,X)
            if q and (B is None or len(q[2])>B[0]):B=(len(q[2]),q,0.)
            if q and len(q[2])>=200:break
    if not B:return o
    r=B[1];p,X=pts(M,l,ph,*r[:2]);q=pnp(p,X)
    if not q:return o
    I=q[2];h=[];x_=p[:,0];y_=p[:,1]
    for g in(x_<np.median(x_[I]),x_>=np.median(x_[I]),y_<np.median(y_[I]),y_>=np.median(y_[I])):
        g=g&np.isin(np.arange(len(p)),I);s=pnp(p[g],X[g]);h.append(float(np.linalg.norm(s[1]-q[1])) if s else 99.)
    o.update(inl=len(I),all=len(p),move=float(np.linalg.norm(q[1]-r[1])),half=h,c=q[1].tolist(),R=q[0].tolist());return o
if __name__=='__main__':
    part,of,mode=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3];A=rd('val_android_poses.csv');K=pick(4,30);ONLY=[int(v) for v in sys.argv[4].split(',')] if len(sys.argv)>4 else None;J=[(i,*k) for i,k in enumerate(K,1) if i%2==(mode.endswith('odd'))][part::of];J=[j for j in J if not ONLY or j[0] in ONLY]
    P=np.array([k[1][:2] for k in K])-O[:2];x=Match('xfeat');l=Match('loma');out={};TAG='_x' if ONLY else '';M=None;import gc
    lo=np.array([np.load(f)['v'][:,:2].min(0) for f in glob.glob(C+'*.npz')]).min(0)+60;hi=np.array([np.load(f)['v'][:,:2].max(0) for f in glob.glob(C+'*.npz')]).max(0)-60
    if os.path.exists(f'r_{mode}_{part}{TAG}.json'):out=json.load(open(f'r_{mode}_{part}{TAG}.json'))
    for i,n,p,h in J:
        if str(i) in out:continue
        p=np.array(p)-O;s=np.array(A[n][4:6])-O[:2]
        if 'ctrl' in mode:
            r=random.Random(i)
            while 1:
                a,d=r.uniform(0,2*math.pi),r.uniform(150,400);s=p[:2]+d*np.array([math.cos(a),math.sin(a)])
                if not((s>lo).all() and (s<hi).all()):continue
                M=None;gc.collect();M=Model(s,130);g,_,z=M.ground(s)
                if np.median(z)-g<1.5:break
        else:M=None;gc.collect();M=Model(s,130)
        ph=np.asarray(Image.open(B+'val/'+n).convert('RGB').resize((600,800),Image.LANCZOS));t=time.time();o=solve2(M,x,l,ph,s);o['start']=float(np.linalg.norm(s-p[:2]))
        if 'c' in o:
            R=np.array(o['R']);o['err']=float(np.linalg.norm(np.array(o['c'])[:2]-p[:2]));o['dz']=o['c'][2]-p[2];o['yaw']=abs((math.degrees(math.atan2(R[2][0],R[2][1]))-h+180)%360-180)
        out[i]=o;print(i,'start',round(o['start'],1),'first',o['first'][:3],*(('inl',o['inl'],'move',round(o['move'],2),'half',[round(v,2) for v in o['half']],'ERR',round(o['err'],2),'yaw',round(o['yaw'],2)) if 'err' in o else ()),round(time.time()-t),'s',flush=True);json.dump(out,open(f'r_{mode}_{part}{TAG}.json','w'))
