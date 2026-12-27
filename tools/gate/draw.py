"""draw.py SEED DIR [--avoid towns.json]: places nobody chose, for tools/gate.

Cities, towns, villages and spots in nature come out of GeoNames by lot, each with one open street photo (Mapillary) whose camera is known. Nobody looks at
anything here: a rule keeps a photo or drops it. Leaves in DIR: lot.json (what was drawn, and how many places had no usable photo), ph/ID.jpg (the photo, through
an ideal lens) and jobs/ID.json (what shoot.mjs draws). Some jobs also ask for the same view with one thing spoiled on purpose, to test the judges with.
DIR holds other people's photos and exact spots: keep it out of the repository.

Needs numpy, opencv-python-headless, shapely, mapbox-vector-tile and timezonefinder, and MAPILLARY_TOKEN."""
import argparse,json,random,math,zipfile,urllib.request,urllib.parse,time,os
from concurrent.futures import ThreadPoolExecutor
from collections import Counter
import numpy as np,cv2
from datetime import datetime
from zoneinfo import ZoneInfo
from shapely.geometry import Point,Polygon
from timezonefinder import TimezoneFinder
E=111319.49;ROUND=('spherical','equirectangular')
F='id,geometry,compass_angle,computed_geometry,computed_rotation,camera_type,captured_at,width,height,camera_parameters,quality_score,sequence,creator,make,model,computed_compass_angle'
def get(u,t=45,tries=3):
    for i in range(tries):
        try:return json.load(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'place-builder/1.0','Authorization':'OAuth '+os.environ.get('MAPILLARY_TOKEN','x')}),timeout=t))
        except Exception as e:err=e;time.sleep(3*(i+1))
    raise err
def sun(lat,lon,ms):
    d=ms/864e5-10957.5;g=math.radians(357.529+.98560028*d);q=280.459+.98564736*d;L=math.radians(q+1.915*math.sin(g)+.02*math.sin(2*g));e=math.radians(23.439)
    ra=math.atan2(math.cos(e)*math.sin(L),math.cos(L));de=math.asin(math.sin(e)*math.sin(L));h=math.radians((280.46061837+360.98564736629*d+lon)%360)-ra;p=math.radians(lat)
    return math.degrees(math.asin(math.sin(p)*math.sin(de)+math.cos(p)*math.cos(de)*math.cos(h)))
def pose(x):
    """Mapillary's angle-axis (world east-north-up to camera right-down-ahead) as yaw from north, pitch, roll, and the upright lens"""
    R=cv2.Rodrigues(np.array(x['computed_rotation'],float))[0];f=R[2];r=R[0];yaw=math.degrees(math.atan2(f[0],f[1]))%360;pitch=math.degrees(math.asin(max(-1,min(1,f[2]))))
    roll=math.degrees(math.asin(max(-1,min(1,-r[2]))));w,h=x['width'],x['height'];o=dict(yaw=yaw,pitch=pitch,roll=roll)
    if x['camera_type'] not in ROUND:o['vfov']=math.degrees(2*math.atan(h/2/(x['camera_parameters'][0]*max(w,h))))
    return o
def good(x,lat0,lon0):
    if not x.get('computed_geometry') or not x.get('computed_rotation') or not x.get('camera_type'):return False
    lo,la=x['computed_geometry']['coordinates'];w,h=x['width'],x['height']
    # (a direction is there for photos too that were never solved: six of 23 pointed the wrong way, by up to 85 degrees. Among those kept by this rule it was one of 11: they have moved off the
    #  phone's own spot, and agree with its compass)
    g=x['geometry']['coordinates'];turn=abs((x.get('compass_angle',0)-x.get('computed_compass_angle',0)+180)%360-180)
    if math.hypot(g[0]-lo,g[1]-la)*E<.05 or turn>20:return False
    if x['captured_at']<1514764800000 or sun(la,lo,x['captured_at'])<8 or (x.get('quality_score') or 0)<.4:return False
    if x['camera_type'] in ROUND:return w>=4000
    if x['camera_type'] not in('perspective','brown') or min(w,h)<700 or w<h or not x.get('camera_parameters'):return False
    p=pose(x);return abs(p['roll'])<8 and -20<p['pitch']<25 and 25<p['vfov']<75
def tiles(la,lo,r=70):
    """the map near a spot: buildings and streets in metres east and north of it (OpenStreetMap, shortbread tiles)"""
    import mapbox_vector_tile as m,gzip;from shapely.geometry import shape;from shapely.affinity import affine_transform
    n=2**14;fx=(lo+180)/360*n;fy=(1-math.asinh(math.tan(math.radians(la)))/math.pi)/2*n;w=40075016.7/n*math.cos(math.radians(la));k=r/w;B,S=[],[]
    for x in range(int(fx-k),int(fx+k)+1):
        for y in range(int(fy-k),int(fy+k)+1):
            for i in range(3):
                try:z=urllib.request.urlopen(urllib.request.Request(f'https://vector.openstreetmap.org/shortbread_v1/14/{x}/{y}.mvt',headers={'User-Agent':'place-builder/1.0'}),timeout=40).read();break
                except Exception as e:
                    if i==2:raise
                    time.sleep(2*i+1)
            d=m.decode(gzip.decompress(z) if z[:2]==b'\x1f\x8b' else z)
            for l,o in(('buildings',B),('streets',S)):
                q=d.get(l) or {};e=q.get('extent',4096)
                for f in q.get('features',[]):
                    g=affine_transform(shape(f['geometry']),[w/e,0,0,w/e,(x-fx)*w,(fy-y-1)*w])
                    if g.distance(HERE)<r:o.append((g,f['properties']))
    return B,S

HERE=Point(0,0);SMALL={'track','path','footway','steps','bridleway','cycleway','pedestrian'}
def fits(k,x):
    """city and town: two houses or more stand in the view within 45 m. nature: no house within 60 m, and not on a road for cars. village: on some road or path, or the spot is wrong"""
    lo,la=x['computed_geometry']['coordinates'];B,S=tiles(la,lo)
    if k=='village':return any(g.distance(HERE)<10 for g,_ in S)
    if k=='nature':return not any(g.distance(HERE)<60 for g,_ in B) and not any(g.distance(HERE)<12 for g,p in S if p.get('kind') not in SMALL)
    if any(g.contains(HERE) for g,_ in B):return False
    a=[math.radians(pose(x)['yaw']+d) for d in(-28,0,28)];V=Polygon([(0,0)]+[(45*math.sin(t),45*math.cos(t)) for t in a])
    return x['camera_type'] in ROUND and sum(g.distance(HERE)<30 for g,_ in B)>=3 or sum(g.intersects(V) for g,_ in B)>=2
def find(k,lat,lon,R,reach):
    """small boxes round the spot in random order until one holds a good photo"""
    n=0;c=math.cos(math.radians(lat))
    for i in range(14):
        a,d=R.random()*2*math.pi,reach*math.sqrt(R.random()) if i else 0;la,lo=lat+d*math.cos(a)/E,lon+d*math.sin(a)/E/c;b=170/E
        D=get('https://graph.mapillary.com/images?'+urllib.parse.urlencode(dict(fields=F,limit=300,bbox=f'{lo-b/c:.6f},{la-b:.6f},{lo+b/c:.6f},{la+b:.6f}')))['data'];n+=len(D)
        G=sorted((x for x in D if good(x,la,lo)),key=lambda x:x['id'])
        if G:
            S={}
            for x in G:S.setdefault(x['sequence'],[]).append(x)
            for q in R.sample(sorted(S),min(len(S),5)):
                x=R.choice(S[q])
                if fits(k,x):return x,n
    return None,n
def one(a):
    s,k,t=a;R=random.Random(s);o=dict(kind=k,name=t[0],cc=t[1],lat=t[2],lon=t[3],pop=t[4],code=t[5])
    try:x,n=find(k,t[2],t[3],R,1800 if k=='nature' else 1000)
    except Exception as e:return dict(o,why='photos did not answer: '+str(e)[:60])
    o['seen']=n
    if not x:return dict(o,why='no usable photo')
    lo,la=x['computed_geometry']['coordinates'];p=pose(x);x['pano']=x['camera_type'] in ROUND
    if x['pano']:p=dict(yaw=(p['yaw']+R.choice([-60,-35,-15,15,35,60]))%360,pitch=2 if k=='nature' else 4,roll=0,vfov=50)
    return dict(o,photo=x,at=[la,lo],pose=p)
TF=TimezoneFinder()
def raw(x):
    """the picture itself, the largest that is given out"""
    for k in(['original','2048'] if x['pano'] else ['2048','original','1024']):
        u=get(f"https://graph.mapillary.com/{x['id']}?fields=thumb_{k}_url").get(f'thumb_{k}_url')
        if u:return cv2.imdecode(np.frombuffer(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'place-builder/1.0'}),timeout=90).read(),np.uint8),1)
    raise IOError('no picture '+x['id'])
def photo(r,d):
    """the place's photo through an ideal lens, 960 wide, and the job that draws the same view; its roll is kept"""
    x,p=r['photo'],r['pose'];f=f"{d}/{r['id']}.jpg";W=960
    im=raw(x)
    if x['pano']:
        H=640;R=cv2.Rodrigues(np.array(x['computed_rotation'],float))[0];y,q=math.radians(p['yaw']),math.radians(p['pitch']);fw=np.array([math.sin(y)*math.cos(q),math.cos(y)*math.cos(q),math.sin(q)]);rt=np.array([math.cos(y),-math.sin(y),0]);dn=np.cross(fw,rt)
        k=H/2/math.tan(math.radians(p['vfov']/2));u,v=np.meshgrid((np.arange(W)+.5-W/2)/k,(np.arange(H)+.5-H/2)/k);D=(fw+u[...,None]*rt+v[...,None]*dn)@R.T;h,w=im.shape[:2]
        a=np.arctan2(D[...,0],D[...,2])/(2*math.pi)+.5;b=.5+np.arcsin(np.clip(D[...,1]/np.linalg.norm(D,axis=-1),-1,1))/math.pi
        im=cv2.remap(im,(a*w-.5).astype(np.float32),(b*h-.5).astype(np.float32),cv2.INTER_AREA,borderMode=cv2.BORDER_WRAP)
    else:
        h,w=im.shape[:2];m=max(w,h);fo,k1,k2=(x['camera_parameters']+[0,0])[:3];K=np.array([[fo*m,0,w/2],[0,fo*m,h/2],[0,0,1.]]);im=cv2.undistort(im,K,np.array([k1,k2,0,0.]),None,K);H=round(W*h/w/2)*2;im=cv2.resize(im,(W,H),interpolation=cv2.INTER_AREA)
    cv2.imwrite(f,im,[1,90])
    # the clock at the place by the sun: near enough for light
    la,lo=r['at'];z=TF.timezone_at(lat=la,lng=lo);t=datetime.fromtimestamp(x['captured_at']/1000,ZoneInfo(z))
    return dict(id=r['id'],at=r['at'],when=t.strftime('%Y-%m-%dT%H:%M'),views=[dict(name='p',x=0,z=0,up=2.0,yaw=round(p['yaw'],2),pitch=round(p['pitch'],2),roll=round(p['roll'],2),vfov=round(p['vfov'],2),w=W,h=H)])
def safe(r,d):
    try:return photo(r,d)
    except Exception as e:print('LOST',r['id'],str(e)[:90])

JS="(()=>{const a=window.photocopySite.app;%s;return 1})()"
def hide(what):return JS%f"window.__h=[{what}].flat().filter(g=>g&&g.visible);window.__h.forEach(g=>g.visible=false)","window.__h.forEach(g=>g.visible=true)"
SCALE="for(const g of [a.buildings.group,a.trimmings.group,a.rooftops.group])g.scale.y="
PLANTS=dict(trees=hide('a.trees.group'),life=hide('...a.street.goers'),lines=hide('a.paving.group'),tall=(JS%(SCALE+'1.7;a.buildings.group.updateMatrixWorld(true)'),JS%(SCALE+'1')),
    float=(JS%'a.trees.group.position.y=2.5',JS%'a.trees.group.position.y=0'),
    night=(JS%'window.__t=a.ms||Date.parse(a.doc.time.utc);const D=new Date(window.__t);D.setUTCHours(0,0,0,0);a.time(D.getTime()+(((23-a.doc.anchor.lon/15)%24+24)%24)*3600e3)','window.photocopySite.app.time(window.__t,true)'))
FAULTS=dict(c=['tall','lines','life','night'],t=['tall','lines','life','trees','float','night'],v=['tall','trees','lines','night'],n=['trees','float','night'])
def spoil(job,R):
    """the same view from a step aside, which nobody should mark down, and twice with a fault, which everybody should see"""
    v=job['views'][0];job['views'].append(dict(v,name='near',x=.6,z=.4,yaw=v['yaw']+.8))
    for k in R.sample(FAULTS[job['id'][0]],2):job['views'].append(dict(v,name='x'+k,plant=PLANTS[k][0],undo=PLANTS[k][1]))
NATURE={'BCH','CAPE','CNYN','CLF','FLLS','GLCR','LK','MT','PK','PRK','FRST','DUNE','VAL','DSRT','HTH','COVE','VLC','MOOR'}
def pool(cache):
    """GeoNames: towns over 5,000 people, villages of 150 to 3,000, and named things in nature"""
    f=f'{cache}/pool.json'
    if os.path.exists(f):return json.load(open(f))
    os.makedirs(cache,exist_ok=True);P=dict(city=[],town=[],village=[]);N={}
    for z in('cities5000','allCountries'):
        if not os.path.exists(f'{cache}/{z}.zip'):urllib.request.urlretrieve(f'https://download.geonames.org/export/dump/{z}.zip',f'{cache}/{z}.zip')
    for l in zipfile.ZipFile(f'{cache}/cities5000.zip').open('cities5000.txt'):
        q=l.decode().split('\t');n=int(q[14]);P['city' if n>=300000 else 'town'].append((q[1],q[8],float(q[4]),float(q[5]),n,q[7]))
    for l in zipfile.ZipFile(f'{cache}/allCountries.zip').open('allCountries.txt'):
        q=l.decode().split('\t');n=int(q[14] or 0);t=(q[1],q[8],float(q[4]),float(q[5]),n,q[7])
        if q[7]=='PPL' and 150<=n<3000:P['village'].append(t)
        elif q[7] in NATURE:N.setdefault(q[7],[]).append(t)
    R=random.Random('kinds');P['nature']=[x for c in sorted(N) for x in R.sample(N[c],min(len(N[c]),2500))] # (or lakes and mountains would be all of it)
    json.dump(P,open(f,'w'));return P
if __name__=='__main__':
    A=argparse.ArgumentParser(description=__doc__,formatter_class=argparse.RawDescriptionHelpFormatter);A.add_argument('seed');A.add_argument('dir');A.add_argument('--avoid',help='JSON list of [town, country code] somebody has tuned on')
    A.add_argument('--want',default='city=10,town=14,village=8,nature=10');A.add_argument('--cache',default='.cache/gate');a=A.parse_args()
    want={k:int(n) for k,n in(w.split('=') for w in a.want.split(','))};avoid={tuple(t) for t in json.load(open(a.avoid))} if a.avoid else set();P=pool(a.cache);lot={}
    for k,n in want.items():
        R=random.Random(f'{a.seed}/{k}');L=[t for t in R.sample(P[k],min(len(P[k]),60*n)) if (t[0],t[1]) not in avoid];got,tried,cc=[],[],Counter()
        with ThreadPoolExecutor(12) as ex:
            for i in range(0,len(L),24):
                for r in ex.map(one,[(f'{a.seed}/{k}/{i+j}',k,t) for j,t in enumerate(L[i:i+24])]):
                    if len(got)>=n:break
                    tried.append(r)
                    if 'photo' not in r:continue
                    if cc[r['cc']]>=max(2,n//8):continue
                    cc[r['cc']]+=1;r['id']=f'{k[0]}{len(got)+1:02d}';got.append(r)
                if len(got)>=n:break
        lot[k]=dict(got=got,tried=len(tried),none=sum(r.get('why')=='no usable photo' for r in tried),failed=sum('answer' in r.get('why','') for r in tried));print(k,len(got),'of',len(tried),'tried;',lot[k]['none'],'had no usable photo',flush=True)
    os.makedirs(f'{a.dir}/ph',exist_ok=True);os.makedirs(f'{a.dir}/jobs',exist_ok=True);json.dump(lot,open(f'{a.dir}/lot.json','w'),indent=0,ensure_ascii=False)
    with ThreadPoolExecutor(6) as ex:J=[j for j in ex.map(lambda r:safe(r,f'{a.dir}/ph'),[r for v in lot.values() for r in v['got']]) if j]
    R=random.Random(f'{a.seed}/faults')
    for j in R.sample(J,len(J)//4):spoil(j,R)
    # half of them stay closed: only sums are ever told of those, so that nobody can tune on them
    ids=[j['id'] for j in J];closed=set(R.sample(ids,len(ids)//2));json.dump(dict(open=[i for i in ids if i not in closed],closed=sorted(closed)),open(f'{a.dir}/split.json','w'))
    for j in J:json.dump(j,open(f"{a.dir}/jobs/{j['id']}.json",'w'))
