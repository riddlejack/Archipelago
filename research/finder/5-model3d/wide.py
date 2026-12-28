# python wide.py odd|even|near|lyon N   photos placed in the whole Braunschweig model, no GPS (rules 16)
import sys,pickle;from m3d import *;import m3d,gc
torch.set_num_threads(int(os.environ.get('TH','1')));cv2.setNumThreads(1)
mode,N=sys.argv[1],int(sys.argv[2]);fo=f'w_{mode}.json';LENS=(m3d.F,m3d.PX,m3d.DC)
G=np.load('grid.npy');D={}
for f in glob.glob('views[0-9].npz'):
    if os.path.exists(f'w_{mode}_{N}.pkl') and D:break
    z=np.load(f);D.update({int(a):b for a,b in zip(z['i'],z['d'])})
I=np.array(sorted(D));V=np.stack([D[i] for i in I]).astype('f4').reshape(-1,next(iter(D.values())).shape[1]);print('spots',len(I),'of',len(G),flush=True)
sp=np.repeat(I,12);yw=np.tile(np.arange(0,360,30),len(I));Q=[]
if mode=='lyon':
    for i,d in enumerate(json.load(open('/tmp/w/ly/lyon.json'))):
        im=Image.open(f'/tmp/w/ly/im/{i:02d}.jpg').convert('RGB');w,h=im.size;c=d['camera_parameters'];W=600 if h>=w else 800
        Q.append((i,np.asarray(im.resize((W,round(W*h/w/16)*16),Image.LANCZOS)),(c[0]*max(w,h)/w*960,(480,480*h/w),np.array([*(list(c[1:3])+[0,0])[:2],0,0,0.])),None,None))
else:
    for i,(n,p,h) in enumerate(pick(4,30),1):
        if i%2==(mode=='odd'):Q.append((i,np.asarray(Image.open(B+'val/'+n).convert('RGB').resize((600,800),Image.LANCZOS)),LENS,np.array(p)-O,h))
def lens(l):m3d.F,m3d.PX,m3d.DC=l
PK=f'w_{mode}_{N}.pkl';ready=os.path.exists(PK)
if not ready:import views
x=None if ready else Match('xfeat');need={};info={}
for q in [] if ready else Q:
    i,ph,ln,T,h=q;s=V@views.desc([ph])[0];o=np.argsort(-s)
    if T is not None:
        dd=np.linalg.norm(G[sp,:2]-T[:2],axis=1);good=(dd<15)&(np.abs((yw-h+180)%360-180)<=45);rk=np.flatnonzero(good[o]);info[i]={'rank':int(rk[0])+1 if len(rk) else -1}
        if mode=='near':o=o[dd[o]>100]
    else:info[i]={}
    for r,k in enumerate(o[:N]):need.setdefault(int(k),[]).append((i,r))
P_={q[0]:q for q in Q};L={q[0]:[] for q in Q};cell={k:tuple(np.floor((G[sp[k],:2]+400)/150).astype(int)) for k in need};t=time.time()
print('ranks',{i:v.get('rank') for i,v in info.items()},'views to compare',len(need),flush=True)
for c in [] if ready else sorted(set(cell.values())):
    M=None;gc.collect();M=Model((np.array(c)+.5)*150-400,190)
    for k in need:
        if cell[k]!=c:continue
        lens(LENS);im,X=M.draw(look(yw[k],5),G[sp[k]],(600,800))
        for i,r in need[k]:
            ph=P_[i][1];a,b=x(ph,im)
            if len(a)<8:continue
            g=np.clip(b.astype(int),0,[599,799]);Y=X[g[:,1],g[:,0]];ok=np.isfinite(Y[:,0]);lens(P_[i][2]);R=pnp(a[ok]*960/ph.shape[1],np.float64(Y[ok]))
            if R and np.linalg.norm(R[1][:2]-G[sp[k],:2])<60 and abs(R[1][2]-G[sp[k],2])<8:L[i].append((len(R[2]),r,R))
    print('cell',c,round(time.time()-t),flush=True)
if not ready:pickle.dump((L,info),open(PK,'wb'));sys.exit(3)     # the cameras are solved in a fresh process, to save memory
L,info=pickle.load(open(PK,'rb'));del V,D;gc.collect();l=Match('loma');out={int(a):b for a,b in json.load(open(fo)).items()} if os.path.exists(fo) else {}
for i,ph,ln,T,h in Q:
    if i in out:continue
    lens(ln);A=sorted(L[i],key=lambda a:-a[0]);o=dict(info[i],first=[a[0] for a in A[:5]],frank=[a[1] for a in A[:3]]);B_=None;t=time.time()
    for a in A[:3]:
        M=None;gc.collect();M=Model(a[2][1][:2],130);p,X=pts(M,l,ph,a[2][0],a[2][1]);q=pnp(p,X)
        if q and (B_ is None or len(q[2])>B_[0]):B_=(len(q[2]),q,M)
        if q and len(q[2])>=200:break
    if B_:
        r=B_[1];M=B_[2];p,X=pts(M,l,ph,*r[:2]);q=pnp(p,X)
        if q:
            J=q[2];hv=[];x_,y_=p[:,0],p[:,1]
            for g in(x_<np.median(x_[J]),x_>=np.median(x_[J]),y_<np.median(y_[J]),y_>=np.median(y_[J])):
                g=g&np.isin(np.arange(len(p)),J);s=pnp(p[g],X[g]);hv.append(float(np.linalg.norm(s[1]-q[1])) if s else 99.)
            o.update(inl=len(J),move=float(np.linalg.norm(q[1]-r[1])),half=hv,c=q[1].tolist(),R=q[0].tolist());o['sure']=len(J)>=100 and max(hv)<=1 and o['move']<=1
            if T is not None:R=q[0];o['err']=float(np.linalg.norm(q[1][:2]-T[:2]));o['yaw']=abs((math.degrees(math.atan2(R[2][0],R[2][1]))-h+180)%360-180)
    M=B_=None;out[i]=o;json.dump(out,open(fo,'w'));print(i,{k:(np.round(v,2).tolist() if isinstance(v,(float,list)) else v) for k,v in o.items() if k not in 'cR'},round(time.time()-t),'s',flush=True)
