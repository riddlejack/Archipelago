import json,math,sys,numpy as np
from scipy.optimize import least_squares
def grav(L,W,H,F):
    P=lambda u,v:np.c_[(u-W/2)/F,(v-H/2)/F,np.ones(len(u))]
    a,b=P(L[:,0],L[:,1]),P(L[:,2],L[:,3]);m=np.cross(a,b);n=np.linalg.norm(m,axis=1);m/=n[:,None];ln=np.hypot(L[:,2]-L[:,0],L[:,3]-L[:,1])
    v=(abs(L[:,2]-L[:,0])<.25*abs(L[:,3]-L[:,1]))&(ln>30);A=m[v];w=ln[v];best=(-1,None);rg=np.random.default_rng(0)
    for _ in range(600):
        i,j=rg.choice(len(A),2,False,p=w/w.sum());g=np.cross(A[i],A[j]);q=np.linalg.norm(g)
        if q<1e-4:continue
        g/=q;g*=np.sign(g[1]) or 1
        if g[1]<.96:continue
        s=(w*(abs(A@g)<.006)).sum()
        if s>best[0]:best=(s,g)
    g=best[1]
    for _ in range(3):
        k=abs(A@g)<.006;u,s,vt=np.linalg.svd(A[k]*w[k][:,None]);g=vt[2]*np.sign(vt[2][1])
    return g,m,ln
def base(g):       # camera axes: rows = right, down, ahead in a level frame
    f=np.array([0,0,1.])-g[2]*g;f/=np.linalg.norm(f);return np.stack([np.cross(g,f),g,f])
def read(i,d='/tmp/w/cf'):
    z=np.load(f'{d}/{i}.npz');W,H=map(int,z['size']);F=float(z['F']);g,m,ln=grav(z['L'],W,H,F);B=base(g);Z=z['z'].astype('f4');C=z['c'];h,w=Z.shape;L=z['L']
    x,y=np.meshgrid(((np.arange(w)+.5)/w-.5)*W/F,((np.arange(h)+.5)/h-.5)*H/F);r=np.stack([x,y,np.ones_like(x)],-1)@B.T;p=r*Z[...,None]
    az=np.degrees(np.arctan2(r[...,0],r[...,2]));hd=np.hypot(p[...,0],p[...,2]);ok=(C==2)&(p[...,1]>-12)&(hd>1.5)&(hd<90)
    n=int(round((az.max()-az.min())/.75));e=np.linspace(az.min(),az.max(),n+1);k=np.digitize(az,e)-1;D=np.full(n,np.nan)
    for c in range(n):
        s=ok&(k==c)
        if s.sum()>25:D[c]=np.median(hd[s])
    ca=(e[1:]+e[:-1])/2
    # lines: level ones give the wall's direction, upright ones the corners' bearings
    M=m@B.T;mid=np.c_[(L[:,0]+L[:,2])/2,(L[:,1]+L[:,3])/2];on=C[np.clip((mid[:,1]/H*h).astype(int),0,h-1),np.clip((mid[:,0]/W*w).astype(int),0,w-1)]==2
    up=abs(M[:,1])<.008;R=np.c_[(L[:,[0,2]]-W/2)/F];ray=lambda u,v:np.c_[(u-W/2)/F,(v-H/2)/F,np.ones(len(u))]@B.T;ra,rb=ray(L[:,0],L[:,1]),ray(L[:,2],L[:,3]);aa,ab=[np.degrees(np.arctan2(q[:,0],q[:,2])) for q in(ra,rb)]
    lv=on&~up&(ln>35);d=np.cross(M,[0,1.,0]);wall=np.degrees(np.arctan2(d[:,0],d[:,2]))%180
    return dict(ca=ca,D=D,lev=np.c_[np.minimum(aa,ab),np.maximum(aa,ab),wall,ln][lv],upr=np.c_[(aa+ab)/2,ln][up&on],g=g,B=B,W=W,H=H,F=F)
def segs(M):
    A=[];E=[]
    for h in M['houses']:
        o=np.array(h['outline'])
        for a,b in zip(o[:-1],o[1:]):A.append(a);E.append(b)
    return np.array(A),np.array(E)
def cast(A,E,P,az,R=100.):       # nearest wall from P in directions az: distance, wall index
    a=A-P;e=E-A;k=np.abs(a[:,0]*e[:,1]-a[:,1]*e[:,0])/np.maximum(np.hypot(*e.T),1e-6)<R;q=np.flatnonzero(k);a,e=a[k],e[k];d=np.c_[np.sin(np.radians(az)),np.cos(np.radians(az))]
    den=d[:,None,0]*e[None,:,1]-d[:,None,1]*e[None,:,0];den=np.where(abs(den)<1e-9,1e-9,den);t=(a[:,0]*e[:,1]-a[:,1]*e[:,0])[None]/den;u=(a[None,:,0]*d[:,None,1]-a[None,:,1]*d[:,None,0])/den;t=np.where((t>.3)&(u>=0)&(u<=1),t,R)
    j=t.argmin(1);return t[np.arange(len(az)),j],np.where(t.min(1)<R,q[j],-1)
def coarse(o,M,start,reach=12,step=1.,NA=720):
    A,E=segs(M);wa=np.degrees(np.arctan2(*(E-A).T))%180;ca,D=o['ca'],o['D'];n=len(ca);obs=np.isfinite(D)
    # wall direction seen in each column, weighted by line length
    N=np.full(n,np.nan);cw=np.zeros(n)
    for c in range(n):
        L=o['lev'];s=(L[:,0]<=ca[c]+.4)&(L[:,1]>=ca[c]-.4)
        if s.sum()>=2:
            v,w=L[s,2],L[s,3];S=[(w*np.exp(-((((v-t+90)%180-90)/2.5)**2))).sum() for t in v];t=v[int(np.argmax(S))];k=abs((v-t+90)%180-90)<3;N[c]=(t+np.average((v[k]-t+90)%180-90,weights=w[k]))%180;cw[c]=max(S)/w.sum()
    az=np.arange(NA)*360/NA;g=np.arange(-reach,reach+.01,step);P=np.array([(x,y) for x in g for y in g if math.hypot(x,y)<=reach])+start;best=[];ci=np.round(ca/(360/NA)).astype(int);sc=np.zeros((len(P),NA),'f4')
    lD=np.log(np.where(obs,D,1.))
    for i,p in enumerate(P):
        d,j=cast(A,E,p,az);ld=np.log(d);nn=np.where(j>=0,wa[j],np.nan)
        idx=(np.arange(NA)[:,None]+ci[None])%NA;q=ld[idx]-lD[None];hit=j[idx]>=0;q=np.where(obs&hit,q,np.nan)
        with np.errstate(all='ignore'):s=np.nanmedian(q,1)
        s=np.clip(np.nan_to_num(s),-.35,.35);r=np.abs(q-s[:,None]);a=np.where(obs,np.where(hit,np.exp(-(np.nan_to_num(r,nan=9)/.12)**2),0),0).sum(1)
        th=az[:,None];w=np.abs((nn[idx]-th-N[None]+90)%180-90);b=np.where(np.isfinite(N)&hit,np.exp(-(np.nan_to_num(w,nan=99)/3)**2)*cw,0).sum(1);sc[i]=(a+1.5*b)/(obs.sum()+1.5*cw.sum()+1e-6)
    return P,az,sc,N
if __name__=='__main__':
    D=json.load(open('/tmp/w/dc/dc.json'));T={}
    for p in(0,1):T.update(json.load(open(f'/tmp/w/dc/r_own_{p}.json')))
    rg=np.random.default_rng(1);tot=[]
    for k in range(int(sys.argv[1]),int(sys.argv[2])):
        r=T.get(str(k),{})
        if 'c' not in r:continue
        o=read(f'dc{k:02d}');M=json.load(open(f'/tmp/w/cf/maps/dc{k:02d}/map.json'));c=np.array(r['c'][:2]);f=r['R'][2];y=math.degrees(math.atan2(f[0],f[1]))%360;st=c+rg.normal(0,4.5,2)
        P,az,sc,N=coarse(o,M,st);i,j=np.unravel_index(sc.argmax(),sc.shape);it=np.argmin(np.hypot(*(P-c).T));jt=int(round(y*2))%720;tr=sc[it,max(0,jt-4):jt+5].max()
        pr=R=np.array(r['R']);gt=np.array(r['R'])@[0,0,-1.];ge=math.degrees(math.acos(min(1,o['g']@gt)))
        e=np.hypot(*(P[i]-c));tot.append((np.hypot(*(st-c)),e,abs((az[j]-y+180)%360-180)));print(k,'tilt off %.1f'%ge,'start %.1f'%tot[-1][0],'found %.1f m, facing %.1f'%tot[-1][1:],'score %.2f, at truth %.2f'%(sc.max(),tr),'cols',int(np.isfinite(o['D']).sum()),int(np.isfinite(N).sum()),flush=True)
    t=np.array(tot);print('median start %.1f found %.1f facing %.1f'%tuple(np.median(t,0)),'within 2 m',(t[:,1]<=2).sum(),'of',len(t),'facing within 5',(t[:,2]<5).sum())
