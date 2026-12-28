import json,math,numpy as np,cv2
D2=math.degrees
def smp(a,half,x,y):  # x east,y north
    c=2*half/a.shape[0];j=(x+half)/c-.5;i=(half-y)/c-.5;return cv2.remap(a,j.astype('f4'),i.astype('f4'),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
def near(a,half,x,y):
    c=2*half/a.shape[0];return a[((half-y)/c).astype(int).clip(0,a.shape[0]-1),((x+half)/c).astype(int).clip(0,a.shape[1]-1)]
def polys(z):
    o=[]
    for g,h,fl in json.loads(str(z['bld'])):
        g=json.loads(g);R=[g['coordinates']] if g['type']=='Polygon' else g['coordinates'] if g['type']=='MultiPolygon' else []
        for p in R:o.append((np.array([[q[0],-q[1]] for q in p[0]]),h or (fl*3.2 if fl else None)))
    return o
def bldtop(z):
    G=z['ground'];t=G.copy();half=400;L=polys(z);ht=z['ht'] if 'ht' in z else None;hs=[h for _,h in L if h];med=float(np.median(hs)) if hs else 7.;known=0
    for p,h in L:
        m=np.zeros(G.shape,np.uint8);cv2.fillPoly(m,[np.round(np.c_[p[:,0]+half,half-p[:,1]]*8).astype(np.int32)],1,shift=3);m=m>0
        if not m.any():continue
        if h is None and ht is not None:
            q=float(np.percentile(ht[m],70));h=q if q>=2 else None
        known+=h is not None;h=med if h is None else h
        t[m]=np.maximum(t[m],np.median(G[m])+h)
    return t.astype('f4'),known,len(L)
NAZ=720
A=np.radians((np.arange(NAZ)+.5)*360/NAZ).astype('f4');SA,CA=np.sin(A),np.cos(A)
RN=np.r_[np.arange(1.5,60,1.),np.geomspace(60,395,110)].astype('f4')
def horizon(z,top,gnd,P,up=1.6,terrain_only=False):
    """P: (n,2) east,north. elevation of the sky's edge, (n,NAZ), and distance of what makes it"""
    P=np.asarray(P,'f4');eye=near(gnd,400,P[:,0],P[:,1])+up;out=np.full((len(P),NAZ),-90,'f4');dst=np.zeros((len(P),NAZ),'f4')
    e0=float(np.median(eye));r=RN if not terrain_only else RN[::3]
    src=gnd if terrain_only else top
    for q in r:
        h=near(src,400,P[:,:1]+SA*q,P[:,1:]+CA*q);e=np.degrees(np.arctan2(h-eye[:,None],q));m=e>out;out[m]=e[m];dst[m]=q
    off=float(np.median(near(gnd,400,P[:,0],P[:,1]))-np.median(smp(z['mid'],4000,P[:,0],P[:,1])))
    for k,half,rr in(('mid',4000,np.geomspace(400,3900,70)),('far',40000,np.geomspace(4000,39500,160))):
        for q in rr:
            h=smp(z[k],half,SA[None]*q,CA[None]*q)[0]+(off if abs(off)<30 else 0)-q*q*.87/2/6371008.8;e=np.degrees(np.arctan2(h[None]-eye[:,None],q));m=e>out;out[m]=e[m];dst[m]=q
    return out,dst
