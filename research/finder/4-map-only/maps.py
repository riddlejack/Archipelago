# houses and streets around each start, in meters from the start (x east, y north). python maps.py IN.json OUTDIR ; IN: {id:[lat,lon,half]}
import sys,json,os;sys.path.insert(0,'/tmp/w/pc')
from photocopy.geo import Frame
from photocopy.sources import overture
from shapely.geometry import mapping
idx=overture.index(log=lambda *a:None)
def ring(g):
    m=mapping(g);t=m['type'];P=[m['coordinates']] if t=='Polygon' else m['coordinates'] if t=='MultiPolygon' else []
    return [[[round(q[0],2),round(-q[1],2)] for q in p[0]] for p in P]
def line(g):
    m=mapping(g);L=[m['coordinates']] if m['type']=='LineString' else m['coordinates'] if m['type']=='MultiLineString' else [];return [[[round(q[0],2),round(-q[1],2)] for q in l] for l in L]
for i,(la,lo,HF) in json.load(open(sys.argv[1])).items():
    f=Frame(la,lo);H=[];S=[]
    for b in overture.query('building',f,HF,idx):
        p=b.props
        if p.get('is_underground'):continue
        for r in ring(b.geom):H.append(dict(id=f'H{len(H)}',height=p.get('height'),floors=p.get('num_floors'),name=b.name,outline=r))
    for s in overture.query('segment',f,HF,idx):
        for l in line(s.geom):S.append(dict(name=s.name,kind=s.props.get('class') or s.props.get('subtype'),line=l))
    P=[dict(name=p.name,kind=p.props.get('basic_category') or 'place',x=round(p.geom.x,1),y=round(-p.geom.y,1)) for p in overture.query('place',f,HF,idx) if p.name and p.props.get('operating_status')!='permanently_closed'] if HF else []
    os.makedirs(f'{sys.argv[2]}/{i}',exist_ok=True);json.dump(dict(houses=H,streets=S,places=P),open(f'{sys.argv[2]}/{i}/map.json','w'));print(i,len(H),'houses',sum(bool(h['height']) for h in H),'with height',len(S),'streets',len(P),'places',flush=True)
