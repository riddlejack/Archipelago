# A place as its photo and the map tell it, in the photo's own words: `a` meters ahead along the street, `l` meters to the right of the camera, heights in meters over the ground.
import json,math,os
HERE=os.path.dirname(os.path.abspath(__file__))
AT=lambda I,f:f'{HERE}/places/{I}/{f}'
class Cam:
    def __init__(s,I,fix=None):
        s.I=I;v=dict(json.load(open(AT(I,'job.json')))['views'][0]);v.setdefault('x',0);v.setdefault('z',0);v.setdefault('roll',0);s.map=json.load(open(AT(I,'map.json')));s.W,s.H=v['w'],v['h'];v['vfov']=(fix or {}).get('lens',v['vfov']);s.foc=s.H/2/math.tan(math.radians(v['vfov'])/2)
        s.hx,s.hz=v['x'],v['z'];v['x']+=(fix or {}).get('east',0);v['z']-=(fix or {}).get('north',0);s.ox,s.oz=v['x'],v['z'];s.axis=s.street(v['yaw']+(fix or {}).get('turn',0));b=math.radians(s.axis);s.A=(math.sin(b),-math.cos(b));s.L=(math.cos(b),math.sin(b))
        f=fix or {};v['yaw']+=f.get('turn',0);v['pitch']+=f.get('tilt',0);v['roll']+=f.get('roll',0);v['up']=f.get('up',v['up']);s.fa,s.fl=f.get('ahead',0),f.get('right',0)
        v['x']+=s.fa*s.A[0]+s.fl*s.L[0];v['z']+=s.fa*s.A[1]+s.fl*s.L[1];s.v=v
        # (roll: how much the horizon rises to the right in the picture, as Mapillary's solution and the engine have it)
        y,p,s.r=(math.radians(v[k]) for k in('yaw','pitch','roll'));s.r=-s.r;F=(math.sin(y)*math.cos(p),math.sin(p),-math.cos(y)*math.cos(p));R=(math.cos(y),0,math.sin(y));s.F,s.R,s.U=F,R,(R[1]*F[2]-R[2]*F[1],R[2]*F[0]-R[0]*F[2],R[0]*F[1]-R[1]*F[0])
    def lines(s,road=True):
        for q in s.map['segment']:
            if road and q['props'].get('subtype')!='road': continue
            g=q['geom']
            for l in ([g['coordinates']] if g['type']=='LineString' else g['coordinates']): yield q,l
    def street(s,yaw):  # the way of the street one stands in, turned to where the photo looks
        best=(1e9,yaw)
        for q,l in s.lines():
            small=q['props'].get('class') in('footway','path','steps','cycleway','service','track','pedestrian')
            for (x0,z0),(x1,z1) in zip(l,l[1:]):
                n=(x1-x0)**2+(z1-z0)**2
                if n<.25: continue
                t=max(0,min(1,((s.ox-x0)*(x1-x0)+(s.oz-z0)*(z1-z0))/n));d=math.hypot(x0+t*(x1-x0)-s.ox,z0+t*(z1-z0)-s.oz)+(12 if small else 0);b=math.degrees(math.atan2(x1-x0,-(z1-z0)))%360
                if abs((b-yaw+180)%360-180)>90: b=(b+180)%360
                if abs((b-yaw+180)%360-180)>45: d+=15
                if d<best[0]: best=(d,b,q)
        s.own=best[2] if len(best)>2 else None;s.off=best[0];b=best[1];e=(b-yaw+180)%360-180;return b if abs(e)<=45 else (b-90 if e>0 else b+90)%360 # (a photo that looks across its street: a runs away from it)
    def near(s,a,l,way=None):  # the piece of a street on the map nearest to a spot (and running that way): how far, the spot on it, the piece
        o=(1e9,)
        for q,L in s.lines():
            P=[s.al(*p) for p in L]
            for (x0,y0),(x1,y1) in zip(P,P[1:]):
                n=(x1-x0)**2+(y1-y0)**2
                if n<.04 or way and abs((x1-x0)*way[1]-(y1-y0)*way[0])>.5*math.sqrt(n)*math.hypot(*way): continue
                t=max(0,min(1,((a-x0)*(x1-x0)+(l-y0)*(y1-y0))/n));u,v=x0+t*(x1-x0),y0+t*(y1-y0);d=math.hypot(u-a,v-l)+(4 if q['props'].get('class') in('footway','path','steps','cycleway') else 0)
                if d<o[0]: o=(d,(u,v),q)
        return o
    def al(s,x,z): x-=s.v['x'];z-=s.v['z'];return x*s.A[0]+z*s.A[1],x*s.L[0]+z*s.L[1]
    def xz(s,a,l): return round(s.v['x']+a*s.A[0]+l*s.L[0],2),round(s.v['z']+a*s.A[1]+l*s.L[1],2)
    def cam(s,a,h,l):
        x,z=s.xz(a,l);q=(x-s.v['x'],h-s.v['up'],z-s.v['z']);return tuple(sum(q[i]*k[i] for i in range(3)) for k in(s.R,s.U,s.F))
    def scr(s,q):
        u,w=q[0]/q[2]*s.foc,q[1]/q[2]*s.foc;k,n=math.cos(s.r),math.sin(s.r);u,w=u*k+w*n,-u*n+w*k;return s.W/2+u,s.H/2-w
    def ray(s,u,v):
        a,c=u-s.W/2,s.H/2-v;k,n=math.cos(s.r),math.sin(s.r);a,c=a*k-c*n,a*n+c*k;d=[s.F[i]*s.foc+s.R[i]*a+s.U[i]*c for i in range(3)];return d[0]*s.A[0]+d[2]*s.A[1],d[1],d[0]*s.L[0]+d[2]*s.L[1]
    def houses(s,far=None):
        far=far or json.load(open(AT(s.I,'job.json'))).get('circle',0)+150
        o=[]
        for b in s.map['building']:
            g=b['geom'];r=(g['coordinates'][0] if g['type']=='Polygon' else g['coordinates'][0][0])[:-1];f=[tuple(round(q,1) for q in s.al(*p)) for p in r]
            d=min(math.hypot(x-s.hx,z-s.hz) for x,z in r) # numbered from the camera as given, so that a corrected one changes no number
            if d<far: o.append((d,b,f)) # (all round: where the photo looks is not sure)
        o.sort(key=lambda q:q[0]);return [(f'H{n+1}',b['props'],f) for n,(d,b,f) in enumerate(o)]
def roads(rd):  # `street` alone is a straight one along a
    o=list(rd.get('streets',[]));t=rd.get('street')
    if t: o.insert(0,{**t,'line':t.get('line') or [[2,t['middle']],[90,t['middle']]]})
    return o
def beside(line,d):  # a line d meters to the right of another
    o=[]
    for i,(a,l) in enumerate(line):
        p,q=line[max(0,i-1)],line[min(len(line)-1,i+1)];m=math.hypot(q[0]-p[0],q[1]-p[1]) or 1;o.append((a-(q[1]-p[1])/m*d,l+(q[0]-p[0])/m*d))
    return o
