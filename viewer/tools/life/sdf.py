"""A small kit for modelling with distances: soft unions of round cones and of skins drawn over a line, meshed on a grid."""
import numpy as np
F=np.float32
def smin(a,b,k):
    h=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-h)+a*h-k*h*(1-h)
def smax(a,b,k): return -smin(-a,-b,k)
def ball(P,c,r):
    r=np.array(r,F)*np.ones(3,F); q=(P-np.array(c,F))/r; l=np.sqrt((q*q).sum(-1)); return (l-1)*r.min()*1.0
def ell(P,c,r,ax=None):
    """ellipsoid with a better distance; ax: angle in the x-y plane"""
    q=P-np.array(c,F)
    if ax: ca,sa=np.cos(ax),np.sin(ax); q=np.stack([q[...,0]*ca+q[...,1]*sa,-q[...,0]*sa+q[...,1]*ca,q[...,2]],-1)
    r=np.array(r,F); k0=np.sqrt(((q/r)**2).sum(-1)); k1=np.sqrt(((q/(r*r))**2).sum(-1)); return k0*(k0-1)/np.maximum(k1,1e-6)
def cone(P,a,b,ra,rb,sz=1.):
    """round cone from a to b; sz squeezes it across (z) about its own line"""
    a=np.array(a,F);b=np.array(b,F);d=b-a;t=np.clip(((P-a)@d)/max(float(d@d),1e-9),0,1); t=t*1.0
    c=a+t[...,None]*d; q=P-c; q=np.stack([q[...,0],q[...,1],q[...,2]/sz],-1); r=ra+(rb-ra)*t
    return (np.sqrt((q*q).sum(-1))-r)*min(1,sz**.5)
def lut(pts):
    x=np.array([p[0] for p in pts],float);y=np.array([p[1] for p in pts],float)
    from scipy.interpolate import PchipInterpolator
    f=PchipInterpolator(x,y); g=np.linspace(0,1,513); v=f(np.clip(g,x[0],x[-1])).astype(F)
    return lambda t:np.interp(t,g,v).astype(F)
def capped(d,o): return np.minimum(np.maximum(d,o),0)+np.hypot(np.maximum(d,0),np.maximum(o,0))
def trunk(P,LEN,top,low,wid,mid,box):
    """skin over a level line: the nearest of the slices round about, so that round ends stay round"""
    x,y,z=P[...,0],P[...,1],np.abs(P[...,2]); best=None
    for o in (0,.02,-.02,.045,-.045,.08,-.08,.13,-.13):
        X=np.clip(x+o,-LEN/2,LEN/2); t=X/LEN+.5; a,b,w=top(t),low(t),wid(t); c=b+(a-b)*mid; u=y-c; r=(c-b)+(a-b-2*(c-b))*(.5+.5*np.tanh(u/.03)); k=((np.abs(u)/r)**box+(z/w)**box)**(1/box)
        l=np.hypot(u,z); d=l*(1-1/np.maximum(k,1e-3)); q=np.maximum(d,-np.minimum(w,r)); dx=X-x
        best=np.where((dx==0),q,1e3) if o==0 else best
        best=np.minimum(best,np.where(q>0,np.hypot(q,dx),np.where(dx==0,1e3,np.abs(dx))))
    return best.astype(F)
def loft(P,axis,up,dn,wide,box=2.,z=0.):
    """skin over a line in the x-y plane (points Nx2), up, dn, wide: functions of 0..1 along it"""
    ax=np.array(axis,F); seg=np.diff(ax,axis=0); L=np.hypot(*seg.T); S=np.r_[0,np.cumsum(L)]; T=S[-1]
    x,y=P[...,0],P[...,1]; best=np.full(x.shape,1e9,F); tt=np.zeros(x.shape,F); uu=np.zeros(x.shape,F); over=np.zeros(x.shape,F)
    for i,(s,l) in enumerate(zip(seg,L)):
        d=s/l; rx=x-ax[i,0]; ry=y-ax[i,1]; a=rx*d[0]+ry*d[1]; ac=np.clip(a,0,l); u=-rx*d[1]+ry*d[0]; e=(a-ac); g_=(np.maximum(-a if i==0 else -1e3,a-l if i==len(L)-1 else -1e3)); m=e*e+u*u
        k=m<best; best=np.where(k,m,best); tt=np.where(k,(S[i]+ac)/T,tt); uu=np.where(k,u,uu); over=np.where(k,g_,over)
    a,b,w=up(tt),dn(tt),wide(tt); g=.5+.5*np.tanh(uu/.010); r=b+(a-b)*g; h=np.abs(uu)/np.maximum(r,1e-4); q=np.abs(P[...,2]-z)/np.maximum(w,1e-4)
    n=(h**box+q**box)**(1/box); rr=np.sqrt((w*r))
    d=(n-1)*np.minimum(rr,np.minimum(w,r)*1.6)
    return capped(d,over),tt,uu
def ring(P,x0,y0,a0,a1,L,up,dn,wide,box=2.):
    """skin over a line that bends evenly: a stretch of a circle"""
    d=a1-a0;R=L/d; cx,cy=x0-R*np.sin(a0),y0+R*np.cos(a0); dx,dy=P[...,0]-cx,P[...,1]-cy
    an=np.arctan2(dx,-dy)-a0; an=(an+np.pi)%(2*np.pi)-np.pi; t=np.clip(an/d,0,1); q=a0+d*t; bx,by=cx+R*np.sin(q),cy-R*np.cos(q)
    ux,uy=-np.sin(q),np.cos(q); u=(P[...,0]-bx)*ux+(P[...,1]-by)*uy; over=np.maximum(-an*R,(an-d)*R)
    a,b,w=up(t),dn(t),wide(t); g=.5+.5*np.tanh(u/.012); r=b+(a-b)*g; h=np.abs(u)/np.maximum(r,1e-4); z=np.abs(P[...,2])/np.maximum(w,1e-4)
    n=(h**box+z**box)**(1/box); e=(n-1)*np.minimum(np.sqrt(w*r),np.minimum(w,r)*1.6)
    return capped(e,over).astype(F)
def grad(f,p,e=.0012):
    p=p.astype(F);o=[]
    for i in range(3):
        d=np.zeros(3,F);d[i]=e;o.append(f(p+d)-f(p-d))
    g=np.stack(o,-1); return g/np.maximum(np.linalg.norm(g,axis=-1,keepdims=True),1e-9)
def look(v,t,n,col,cam,W=900,H=600,span=1.9,mid=(0,.65,0),light=(.35,.8,.5),amb=.42,ao=None):
    """a quick picture: triangles by painter's points, orthographic; cam: (yaw, pitch) degrees"""
    y,p=np.radians(cam[0]),np.radians(cam[1]); f=np.array([np.cos(p)*np.sin(y),np.sin(p),np.cos(p)*np.cos(y)]); r=np.array([np.cos(y),0,-np.sin(y)]); u=np.cross(f,r)
    s=W/span; q=v-np.array(mid)
    # points sprinkled over the triangles, enough for each pixel
    A,B,C=(q[t[:,i]] for i in range(3)); area=np.linalg.norm(np.cross(B-A,C-A),axis=1)/2; k=np.maximum(1,np.ceil(area*s*s*3)).astype(int); I=np.repeat(np.arange(len(t)),k)
    rng=np.random.default_rng(1); a,b=rng.random((2,len(I))); m=a+b>1; a[m]=1-a[m]; b[m]=1-b[m]; w=np.stack([1-a-b,a,b],-1)
    X=(w[...,None]*q[t[I]]).sum(1); N=(w[...,None]*n[t[I]]).sum(1); N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9); K=(w[...,None]*col[t[I]]).sum(1)
    px=(X@r*s+W/2).astype(int); py=(H/2-X@u*s).astype(int); z=X@f; ok=(px>=0)&(px<W)&(py>=0)&(py<H); px,py,z,N,K=px[ok],py[ok],z[ok],N[ok],K[ok]
    o=np.argsort(z,kind='stable'); im=np.full((H,W,3),(.62,.68,.60)); l=np.array(light,float); l/=np.linalg.norm(l); l=l[0]*r+l[1]*np.array([0,1,0])+l[2]*np.array([f[0],0,f[2]]); l/=np.linalg.norm(l); h=l+f; h/=np.linalg.norm(h)
    d=np.clip(N@l,0,1)[:,None]; e=(.5+.5*N[:,1:2])*amb; sp=(np.clip(N@h,0,1)**28)[:,None]*.10
    c=K*(d*.95+e)+sp; im[py[o],px[o]]=c[o]; return (np.clip(im,0,1)**(1/2.2)*255).astype(np.uint8)
