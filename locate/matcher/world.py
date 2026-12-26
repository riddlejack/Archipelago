# The world round a spot as the page's own map has it, and what is seen of it from any place: a cylinder of kinds and distances
import numpy as np,cv2,numba as nb,ov,zlib,pickle,hills,os
from concurrent.futures import ThreadPoolExecutor
NEAR=ThreadPoolExecutor(6)
A=512                                   # columns round the circle
EL=np.r_[np.linspace(-28,-8,14,endpoint=False),np.linspace(-8,8,24,endpoint=False),np.linspace(8,50.6,19)]; E=len(EL)-1   # the rows' edges in degrees, finest round the horizon
KINDS=['sky','house','house, height unknown','wall or hedge','trees','grass','road','path','water','other ground','far land']
R=384                                   # half the square
LAND={'forest':4,'mangrove':4,'shrub':5,'grass':5,'crop':5,'wetland':5,'moss':5}
WIDE={'motorway':12,'trunk':10,'primary':9,'secondary':8,'tertiary':7,'residential':6,'unclassified':5.5,'service':4,'living_street':5,'pedestrian':6}
def merc(la,lo): return (lo+180)/360*2**14,(0.5-np.log(np.tan(np.pi/4+np.radians(la)/2))/(2*np.pi))*2**14
@nb.njit(cache=True,fastmath=True)
def up(G,x,y):
    n=len(G); u=min(n-1.001,max(0.,x/8.+(n-1)/2)); v=min(n-1.001,max(0.,(n-1)/2-y/8.)); a,b=int(u),int(v); u-=a; v-=b
    return (G[b,a]*(1-u)+G[b,a+1]*u)*(1-v)+(G[b+1,a]*(1-u)+G[b+1,a+1]*u)*v
def whole(a,b,x,y,n,m,u,v):
    """which edges are real: a tile n wide cuts its outlines a little outside its border, and those cuts are no walls"""
    ua,va,ub,vb=a[:,0]/m+u,-a[:,1]/m+v,b[:,0]/m+u,-b[:,1]/m+v; w=n*64/4096; e=np.ones(len(a),bool)
    for l in (x-w,x+n+w): e&=~((abs(ua-l)<2e-3*n)&(abs(ub-l)<2e-3*n))
    for l in (y-w,y+n+w): e&=~((abs(va-l)<2e-3*n)&(abs(vb-l)<2e-3*n))
    return e
def world(la,lo):
    """segments (x1,y1,x2,y2,z0,z1,kind,height of the land they stand on) in meters east and north of the spot, the ground's kinds at one meter, where houses stand, and the land (see hills.py)"""
    u,v=merc(la,lo); m=40075016.686*np.cos(np.radians(la))/2**14; r=(R+40)/m; S=[]; T=[]
    ground=np.full((2*R,2*R),9,np.uint8); draw={5:[],8:[],4:[]}; cover=[]; edges=[]; lines=[]; done=set()
    house=np.zeros((2*R,2*R),np.uint8); rings=[]
    list(NEAR.map(lambda t:os.path.exists(f'ov/14_{t[0]}_{t[1]}.pkl') or ov.tile(*t),[(x,y) for x in range(int(u-r),int(u+r)+1) for y in range(int(v-r),int(v+r)+1)]))      # fetched side by side
    for x in range(int(u-r),int(u+r)+1):
        for y in range(int(v-r),int(v+r)+1):
            t=ov.tile(x,y); par=(x>>1,y>>1); base=par not in done; done.add(par)      # land and water come in tiles twice as wide: take each once
            def xy(p): return np.stack([(p[:,0]+x-u)*m,-(p[:,1]+y-v)*m],-1).astype(np.float32)
            for lay in ('building','building_part'):
                for ty,rs,p in t.get(lay,[]):
                    if ty!='Polygon' or p.get('is_underground') or (lay=='building' and p.get('has_parts')): continue
                    q=[xy(k) for k in rs]; o=q[0]
                    if (o.min(0)>R).any() or (o.max(0)<-R).any(): continue
                    h=p.get('height') or (p['num_floors']*3.1+1 if p.get('num_floors') else 0); kd=1 if h else 2; h=h or 6.5; z0=p.get('min_height') or (p.get('min_floor') or 0)*3.1
                    rings.append(q) if z0<2 else None
                    for k in q:
                        a,b=k,np.roll(k,-1,0); e=np.hypot(*(a-b).T)>.05
                        e&=whole(a,b,x,y,1,m,u,v)
                        if e.any(): S.append(np.concatenate([a[e],b[e],np.full((e.sum(),1),z0),np.full((e.sum(),1),h),np.full((e.sum(),1),kd)],1))
            for lay in ('land_cover','land_use','land','water','infrastructure') if base else ():
                for ty,rs,p in t.get(lay,[]):
                    c=p.get('class'); s=p.get('subtype')
                    if lay=='land_cover':
                        if s in LAND and ty=='Polygon': cover.append((LAND[s],s=='forest',[xy(k) for k in rs],x>>1<<1,y>>1<<1))
                        continue
                    if ty=='Point':
                        if s=='tree' or c=='tree': T.append(xy(rs[0])[0])
                        continue
                    q=[xy(k) for k in rs]
                    if ty=='LineString':
                        if s=='barrier' or c in('fence','wall','hedge','retaining_wall','city_wall'): z={'fence':1.3,'hedge':1.7,'wall':1.8,'retaining_wall':1.5,'city_wall':6}.get(c); k=3
                        elif c=='tree_row': z=8; k=4
                        elif lay=='water': lines.append((q[0],3 if c in('stream','ditch','drain') else 8,8)); continue
                        else: continue
                        if z is None: continue
                        a,b=q[0][:-1],q[0][1:]
                        if len(a): S.append(np.concatenate([a,b,np.zeros((len(a),1)),np.full((len(a),1),z),np.full((len(a),1),k)],1))
                    elif lay=='water': draw[8].append(q)
                    elif c in('wood','forest','scrub') or s=='forest':
                        draw[4].append(q)
                        for k in q: b=np.roll(k,-1,0); e=whole(k,b,x>>1<<1,y>>1<<1,2,m,u,v); k,b=k[e],b[e]; S.append(np.concatenate([k,b,np.zeros((len(k),1)),np.full((len(k),1),10. if c!='scrub' else 3.),np.full((len(k),1),4)],1))
                    elif s in('agriculture','park','recreation','cemetery','horticulture','grass') or c in('grass','meadow','grassland','park','garden','farmland'): draw[5].append(q)
            for ty,rs,p in t.get('segment',[]):
                if ty!='LineString': continue
                c=p.get('class'); q=xy(rs[0]); w=WIDE.get(c)
                if p.get('subtype')=='road': lines.append((q,w,6) if w else (q,2,7))
    px=lambda q:np.round((np.stack([q[:,0]+R,R-q[:,1]],-1)-.5)*16).astype(np.int32)
    for k,_,q,_,_ in sorted(cover,key=lambda t:-t[0]): cv2.fillPoly(ground,[px(a) for a in q],k,shift=4)       # what satellites saw, where nobody has mapped more
    known=np.zeros_like(ground)
    for k in (5,4,8):
        for q in draw[k]: cv2.fillPoly(known,[px(a) for a in q],1,shift=4)
    for _,wood,q,tx,ty in cover:
        for k in q if wood else ():
            b=np.roll(k,-1,0); c=np.floor((k+b)/2).astype(int); e=whole(k,b,tx,ty,2,m,u,v)&(abs(c)<R-1).all(1); e[e]=known[R-1-c[e,1],c[e,0]+R]==0; k,b=k[e],b[e]
            if len(k): S.append(np.concatenate([k,b,np.zeros((len(k),1)),np.full((len(k),1),9.),np.full((len(k),1),4)],1))
    for k in (5,4,8):
        for q in draw[k]: cv2.fillPoly(ground,[px(a) for a in q],k,shift=4)
    for w in (8,7,6):
        for q,b,k in lines:
            if k==w: cv2.polylines(ground,[px(q)],False,k,max(1,round(b)),shift=4)
    if rings: 
        for q in rings: cv2.fillPoly(house,[px(a) for a in q],1,shift=4)
    for t in T:                          # a single tree: two crossed boards
        for d in ((2,0),(0,2)): S.append(np.array([[t[0]-d[0],t[1]-d[1],t[0]+d[0],t[1]+d[1],2.,8.,4]],np.float32))
    grid,ridge=hills.land(la,lo,A); S=[q for q in S if len(q)]; mid=lambda q:(q[:,:2]+q[:,2:4])/2
    S=[q[(abs(mid(q))<R+300).all(1)] if q[0,6]>2 else q for q in S]; S=[np.c_[q,np.full(len(q),up(grid,*mid(q).mean(0))) if q[0,6]<=2 else [up(grid,*p) for p in mid(q)]] for q in S if len(q)]      # a house stands level, a hedge follows the land
    S=np.concatenate(S).astype(np.float32) if S else np.zeros((0,8),np.float32)
    return S,ground,house,grid,ridge
def save(w,f): S,g,h,G,r=w; open(f,'wb').write(zlib.compress(pickle.dumps((S,g,np.packbits(h),G.astype(np.float32),r),4),3))
def load(f): S,g,h,G,r=pickle.loads(zlib.decompress(open(f,'rb').read())); return S,g,np.unpackbits(h).reshape(2*R,2*R),G,r
def flat(w): S,g,h,G,r=w; S=S.copy(); S[:,7]=0; return S,g,h,G*0,r*0-1
DS=np.geomspace(1.,250.,56); FIRST=int(np.searchsorted(EL,0.))
@nb.njit(cache=True,fastmath=True,nogil=True)
def seen(P,eye,S,ground,G,ridge,far):
    """for every place P (x, y): kinds (n,A,E), one over the distance in bytes (n,A,E), and per column the houses' skyline, the first house's distance and how it faces, the land's skyline"""
    n=len(P); K=np.zeros((n,A,E),np.uint8); D=np.zeros((n,A,E),np.uint8); X=np.zeros((n,A,4),np.float32)
    step=2*np.pi/A; rows=np.zeros(E); dep=np.zeros((A,E),np.float32)
    for e in range(E): rows[e]=np.tan(np.radians((EL[e]+EL[e+1])/2))
    for i in range(n):
        px,py=P[i,0],P[i,1]; z=up(G,px,py)+eye
        for a in range(A):
            s,c=np.sin(a*step),np.cos(a*step); e=0; d0=.8; t0=-eye/.8; tm=-9.
            for d1 in DS:                 # outward over the land, row after row
                t1=(up(G,px+d1*s,py+d1*c)-z)/d1; tm=max(tm,t1)
                while e<E and rows[e]<=t1:
                    w=(rows[e]-t0)/(t1-t0) if t1>t0 else 1.
                    d=1/((1-w)/d0+w/d1) if w>0 else d0
                    gx=int(np.floor(px+d*s+R)); gy=int(np.floor(R-(py+d*c))); dep[a,e]=d; K[i,a,e]=ground[gy,gx] if 0<=gx<2*R and 0<=gy<2*R else 9; e+=1
                d0=d1; t0=t1
            top=max(ridge[a],tm) if ridge[a]>-.9 else max(tm,0.)
            while e<E and rows[e]<=top: dep[a,e]=1500.; K[i,a,e]=10; e+=1
            while e<E: dep[a,e]=1e6; K[i,a,e]=0; e+=1
            X[i,a,0]=-1e6; X[i,a,1]=1e6; X[i,a,2]=0; X[i,a,3]=np.degrees(np.arctan(top))/10
        for j in range(len(S)):
            x1,y1,x2,y2=S[j,0]-px,S[j,1]-py,S[j,2]-px,S[j,3]-py; k=int(S[j,6])
            dx,dy=x2-x1,y2-y1; L=dx*dx+dy*dy
            if L<1e-4: continue
            u=min(1.,max(0.,-(x1*dx+y1*dy)/L)); near=np.hypot(x1+u*dx,y1+u*dy)
            if near>far or near<.3 or (k==4 and S[j,4]>1 and near<5): continue
            a1,a2=np.arctan2(x1,y1),np.arctan2(x2,y2); w=a2-a1
            if w>np.pi: w-=2*np.pi
            if w<-np.pi: w+=2*np.pi
            if w<0: a1=a1+w; w=-w
            i0=int(np.ceil(a1/step)); i1=int(np.floor((a1+w)/step)); cr=x1*dy-y1*dx; ln=np.sqrt(L); zb=S[j,4]+S[j,7]-z-(3. if S[j,4]<.5 else 0.); zt=S[j,5]+S[j,7]-z
            for b in range(i0,i1+1):
                a=b%A; s,c=np.sin(b*step),np.cos(b*step); q=s*dy-c*dx
                if abs(q)<1e-6: continue
                d=cr/q
                if d<=0 or d>far: continue
                lo,hi=zb/d,zt/d
                e=FIRST if lo>=0 else 0; hit=False
                while e<E and rows[e]<lo: e+=1
                while e<E and rows[e]<=hi:
                    if d<dep[a,e]: dep[a,e]=d; K[i,a,e]=k; hit=True
                    e+=1
                if k<=2 and hit:
                    if hi>X[i,a,0]: X[i,a,0]=hi
                    if d<X[i,a,1]: X[i,a,1]=d; X[i,a,2]=abs(q)/ln
        for a in range(A):
            for e in range(E): D[i,a,e]=0 if dep[a,e]>5e5 else int(min(255.,max(1.,255-22*np.log2(max(1.,dep[a,e])))))
            X[i,a,0]=0 if X[i,a,0]<-1e5 else np.degrees(np.arctan(X[i,a,0]))/50; X[i,a,1]=0 if X[i,a,1]>5e5 else 1-np.log2(max(1.,X[i,a,1]))/8
    return K,D,X
