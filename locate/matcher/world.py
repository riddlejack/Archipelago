# The world round a spot as the page's own map has it, and what is seen of it from any place: a cylinder of kinds and distances
import numpy as np,cv2,numba as nb,ov
A,E=512,56; EL0,DEL=-28.0,1.40625      # columns round the circle; rows from 28 degrees below the horizon upward
KINDS=['sky','house','house, height unknown','wall or hedge','trees','grass','road','path','water','other ground']
R=256                                   # half the square
WIDE={'motorway':12,'trunk':10,'primary':9,'secondary':8,'tertiary':7,'residential':6,'unclassified':5.5,'service':4,'living_street':5,'pedestrian':6}
def merc(la,lo): return (lo+180)/360*2**14,(0.5-np.log(np.tan(np.pi/4+np.radians(la)/2))/(2*np.pi))*2**14
def world(la,lo):
    """segments (x1,y1,x2,y2,z0,z1,kind) in meters east and north of the spot, and the ground's kinds at one meter"""
    u,v=merc(la,lo); m=40075016.686*np.cos(np.radians(la))/2**14; r=(R+40)/m; S=[]; T=[]
    ground=np.full((2*R,2*R),9,np.uint8); draw={5:[],8:[],4:[],7:[],6:[]}; lines=[]; seen=set()
    house=np.zeros((2*R,2*R),np.uint8); rings=[]
    for x in range(int(u-r),int(u+r)+1):
        for y in range(int(v-r),int(v+r)+1):
            t=ov.tile(x,y)
            def xy(p): return np.stack([(p[:,0]+x-u)*m,-(p[:,1]+y-v)*m],-1).astype(np.float32)
            for lay in ('building','building_part'):
                for ty,rs,p in t.get(lay,[]):
                    if ty!='Polygon' or p.get('is_underground') or (lay=='building' and p.get('has_parts')): continue
                    q=[xy(k) for k in rs]; o=q[0]
                    if (o.min(0)>R).any() or (o.max(0)<-R).any(): continue
                    h=p.get('height') or (p['num_floors']*3.1+1 if p.get('num_floors') else 0); kd=1 if h else 2; h=h or 6.5; z0=p.get('min_height') or (p.get('min_floor') or 0)*3.1
                    rings.append(q[0]) if z0<2 else None
                    for k in q:
                        a,b=k,np.roll(k,-1,0); e=np.hypot(*(a-b).T)>.05
                        # edges cut at a tile's border are no walls
                        ua,va=a[:,0]/m+u,-a[:,1]/m+v; ub,vb=b[:,0]/m+u,-b[:,1]/m+v
                        for lim in (x-64/4096,x+1+64/4096): e&=~((abs(ua-lim)<2e-3)&(abs(ub-lim)<2e-3))
                        for lim in (y-64/4096,y+1+64/4096): e&=~((abs(va-lim)<2e-3)&(abs(vb-lim)<2e-3))
                        if e.any(): S.append(np.concatenate([a[e],b[e],np.full((e.sum(),1),z0),np.full((e.sum(),1),h),np.full((e.sum(),1),kd)],1))
            for lay in ('land_cover','land_use','land','water','infrastructure'):
                for ty,rs,p in t.get(lay,[]):
                    c=p.get('class'); s=p.get('subtype')
                    if lay=='land_cover': continue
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
                        a,b=q[0][:-1],q[0][1:]; S.append(np.concatenate([a,b,np.zeros((len(a),1)),np.full((len(a),1),z),np.full((len(a),1),k)],1))
                    elif lay=='water': draw[8].append(q)
                    elif c in('wood','forest','scrub') or s=='forest':
                        draw[4].append(q)
                        for k in q: b=np.roll(k,-1,0); S.append(np.concatenate([k,b,np.zeros((len(k),1)),np.full((len(k),1),10. if c!='scrub' else 3.),np.full((len(k),1),4)],1))
                    elif s in('agriculture','park','recreation','cemetery','horticulture','grass') or c in('grass','meadow','grassland','park','garden','farmland'): draw[5].append(q)
            for ty,rs,p in t.get('segment',[]):
                if ty!='LineString': continue
                c=p.get('class'); q=xy(rs[0]); w=WIDE.get(c)
                if p.get('subtype')=='road': lines.append((q,w,6) if w else (q,2,7))
    px=lambda q:np.round((np.stack([q[:,0]+R,R-q[:,1]],-1)-.5)*16).astype(np.int32)
    for k in (5,4,8):
        for q in draw[k]: cv2.fillPoly(ground,[px(a) for a in q],k,shift=4)
    for w in (8,7,6):
        for q,b,k in lines:
            if k==w: cv2.polylines(ground,[px(q)],False,k,max(1,round(b)),shift=4)
    if rings: 
        for q in rings: cv2.fillPoly(house,[px(q)],1,shift=4)
    for t in T:                          # a single tree: two crossed boards
        for d in ((2,0),(0,2)): S.append(np.array([[t[0]-d[0],t[1]-d[1],t[0]+d[0],t[1]+d[1],2.,8.,4]],np.float32))
    S=np.concatenate(S).astype(np.float32) if S else np.zeros((0,7),np.float32)
    return S,ground,house
@nb.njit(cache=True,fastmath=True)
def seen(P,eye,S,ground,far):
    """for every place P (x, y): kinds (n,A,E), one over the distance in bytes (n,A,E), and per column the skyline's height and the first house's distance"""
    n=len(P); K=np.zeros((n,A,E),np.uint8); D=np.zeros((n,A,E),np.uint8); X=np.zeros((n,A,3),np.float32)
    step=2*np.pi/A; rows=np.zeros(E)
    for e in range(E): rows[e]=np.tan(np.radians(EL0+(e+.5)*DEL))
    dep=np.zeros((A,E),np.float32)
    for i in range(n):
        px,py=P[i,0],P[i,1]
        for a in range(A):
            s,c=np.sin(a*step),np.cos(a*step)
            for e in range(E):
                t=rows[e]
                if t<0:
                    d=-eye/t; gx=int(px+d*s+R); gy=int(R-(py+d*c)); dep[a,e]=d
                    K[i,a,e]=ground[gy,gx] if 0<=gx<2*R and 0<=gy<2*R else 9
                else: dep[a,e]=1e6; K[i,a,e]=0
            X[i,a,0]=0; X[i,a,1]=1e6; X[i,a,2]=0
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
            i0=int(np.ceil(a1/step)); i1=int(np.floor((a1+w)/step)); cr=x1*dy-y1*dx; ln=np.sqrt(L)
            for b in range(i0,i1+1):
                a=b%A; s,c=np.sin(b*step),np.cos(b*step); q=s*dy-c*dx
                if abs(q)<1e-6: continue
                d=cr/q
                if d<=0 or d>far: continue
                lo,hi=(S[j,4]-eye)/d,(S[j,5]-eye)/d
                e0=max(0,int(np.ceil((np.degrees(np.arctan(lo))-EL0)/DEL-.5))); e1=min(E-1,int(np.floor((np.degrees(np.arctan(hi))-EL0)/DEL-.5)))
                for e in range(e0,e1+1):
                    if d<dep[a,e]: dep[a,e]=d; K[i,a,e]=k
                if k<=2:
                    if hi>X[i,a,0]: X[i,a,0]=hi
                    if d<X[i,a,1]: X[i,a,1]=d; X[i,a,2]=abs(q)/ln
        for a in range(A):
            for e in range(E): D[i,a,e]=0 if dep[a,e]>5e5 else int(min(255.,max(1.,255-28*np.log2(max(1.,dep[a,e])/1.))))
            X[i,a,0]=np.degrees(np.arctan(X[i,a,0]))/50; X[i,a,1]=0 if X[i,a,1]>5e5 else 1-np.log2(max(1.,X[i,a,1]))/8
    return K,D,X
