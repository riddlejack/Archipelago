# The lie of the land from the open height tiles (Terrarium, AWS open data): a small grid round the spot, and how high the far land stands all round
import numpy as np,cv2,os,requests,threading
U='https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{}/{}/{}.png'
S=requests.Session(); S.mount('https://',requests.adapters.HTTPAdapter(pool_maxsize=16,max_retries=3)); _c={}; L=threading.Lock()
def tile(z,x,y):
    k=(z,x%2**z,y)
    if k in _c: return _c[k]
    f=f'hi/{z}_{k[1]}_{y}.png'
    if not os.path.exists(f):
        r=S.get(U.format(*k),timeout=60)
        if r.status_code!=200: raise IOError(r.status_code)
        t=f'{f}.{os.getpid()}.{threading.get_ident()}'; open(t,'wb').write(r.content); os.replace(t,f)
    a=cv2.imread(f).astype(np.float32); h=a[...,2]*256+a[...,1]+a[...,0]/256-32768
    with L:
        if len(_c)>120: _c.clear()
        _c[k]=h
    return h
def at(z,la,lo):
    """heights at many spots, bilinear"""
    n=2**z*256; x=(lo+180)/360*n-.5; y=(.5-np.log(np.tan(np.pi/4+np.radians(la)/2))/(2*np.pi))*n-.5; x0,y0=np.floor(x).astype(int),np.floor(y).astype(int); o=np.zeros(np.shape(la),np.float32)
    for dx in (0,1):
        for dy in (0,1):
            X,Y=x0+dx,y0+dy; w=(1-abs(x-X))*(1-abs(y-Y)); tx,ty=X//256,Y//256; v=np.zeros(o.shape,np.float32)
            for a,b in set(zip(tx.ravel().tolist(),ty.ravel().tolist())): m=(tx==a)&(ty==b); v[m]=tile(z,a,b)[Y[m]%256,X[m]%256]
            o+=w*v
    return o
G,GS=105,8.                              # the grid: 105 by 105 heights, 8 m apart
FAR=np.geomspace(250,25000,70)
def land(la,lo,A=512,eye=2.):
    """heights (G,G) above the spot's own ground, rows from north to south; and per column the tangent of the far land's skyline beyond 250 m"""
    k=111195.; c=np.cos(np.radians(la)); q=(np.arange(G)-(G-1)/2)*GS; e,n=np.meshgrid(q,-q); g=cv2.GaussianBlur(at(13,la+n/k,lo+e/k/c),(0,0),1.); h0=g[G//2,G//2]; g=g-h0
    az=np.arange(A)*2*np.pi/A; s,co=np.sin(az)[:,None],np.cos(az)[:,None]; r=np.full(A,-1.,np.float32)
    for z,d in ((12,FAR[FAR<4000]),(10,FAR[FAR>=4000])):
        h=at(z,la+co*d/k,lo+s*d/k/c)-h0-eye-d**2*.87/2/6371000; r=np.maximum(r,(h/d).max(1))
    return g.astype(np.float32),r
