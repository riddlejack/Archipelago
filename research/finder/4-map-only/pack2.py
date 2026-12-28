import json,random,math,os,shutil,subprocess,glob,urllib.request,io,sys
import numpy as np
from PIL import Image,ImageOps
sys.path.insert(0,'/tmp/w/pc')
from photocopy.geo import Frame
from photocopy.sources import overture
q=random.Random('agent23');J=lambda f:json.load(open(f))
def res(p):r={};[r.update(J(f)) for f in glob.glob(p)];return r
L,Sb,Dc=J('/tmp/w/ly/lyon.json'),J('/tmp/w/sb/sb.json'),J('/tmp/w/dc/dc.json');Rl,Rs,Rd=res('/tmp/w/ly/r_own_*.json'),res('/tmp/w/sb/r_own_*.json'),res('/tmp/w/dc/r_own_*.json')
S1=lambda r:'inl' in r and r['inl']>=100 and max(r['half'])<=1 and r['move']<=1
al=sorted(q.sample(range(24),7));as_=sorted(q.sample(range(28),7))
cl=q.sample([k for k in range(24) if k not in al and S1(Rl.get(str(k),{}))],0) if 0 else [k for k in range(24) if k not in al and S1(Rl.get(str(k),{}))];q.shuffle(cl);cl=cl[:5]
r1=set(k['photo'] for k in J('/tmp/w/ag/key1.json').values())|{2};cs=[k for k in range(28) if k not in r1 and S1(Rd.get(str(k),{}))];q.shuffle(cs);cs=cs[:10-len(cl)]
print('A lyon',al,'strasbourg',as_,'C lyon',cl,'strasbourg',cs)
gj=lambda d,k='computed_geometry':d[k]['coordinates'][::-1]
idx=overture.index(log=lambda *a:None)
def segs(f,half):
    E=[]
    for b in overture.query('building',f,half,idx):
        if b.props.get('is_underground'):continue
        g=b.geom
        for p in (g.geoms if g.geom_type=='MultiPolygon' else [g] if g.geom_type=='Polygon' else []):
            c=np.array(p.exterior.coords)[:,:2];E.append(np.c_[c[:-1],c[1:]])
    return np.concatenate(E)
def prof(E,x,y):
    a=E[:,:2]-(x,y);e=E[:,2:]-E[:,:2];o=[]
    for k in range(36):
        d=np.array([math.sin(k*math.pi/18),-math.cos(k*math.pi/18)]);den=d[0]*e[:,1]-d[1]*e[:,0];den=np.where(abs(den)<1e-9,1e-9,den);t=(a[:,0]*e[:,1]-a[:,1]*e[:,0])/den;u=(a[:,0]*d[1]-a[:,1]*d[0])/den;v=t[(t>0)&(u>=0)&(u<=1)];o.append(min(60,v.min()) if len(v) else 60)
    return np.array(o)
def twin(la,lo,far):
    f=Frame(la,lo);E=segs(f,2000);P0=prof(E[np.hypot(*(E[:,:2]).T)<150],0,0);C=[]
    st=[np.array(s.geom.coords)[:,:2] for s in overture.query('segment',f,2000,idx) if s.geom.geom_type=='LineString' and s.props.get('subtype')=='road'];st=[s for s in st]
    while len(C)<150:
        s=q.choice(st);p=s[q.randrange(len(s))]
        if not far<=np.hypot(*p)<=2000:continue
        n=E[np.hypot(E[:,0]-p[0],E[:,1]-p[1])<150]
        if len(n)<30:continue
        b=prof(n,*p);C.append((min(np.abs(np.roll(b,k)-P0).mean() for k in range(36)),tuple(p)))
    C.sort();x,z=C[0][1];print('  twin differs by %.1f m of house distance (middle of 150: %.1f), %d m away'%(C[0][0],C[75][0],math.hypot(x,z)),flush=True);la2,lo2=f.latlon(np.array([x]),np.array([z]));return [float(la2[0]),float(lo2[0])]
U=J('/tmp/w/f/w/ranked.json');F={s['n']:s for s in J('/tmp/w/f/SEALED.json')};A=[]
for s,D,R,ks in(('lyon',L,Rl,al),('sb',Sb,Rs,as_)):
    for k in ks:A.append(dict(kind='A',set=s,photo=k,at=[*gj(D[k],'geometry'),140]))
for k in U:
    if U[k] and U[k][0][1]>=80:A.append(dict(kind='B',set='fresh',photo=int(k),at=[U[k][0][2],U[k][0][3],400]))
for s,D,ks in(('lyon',L,cl),('dc',Dc,cs)):
    for n,k in enumerate(ks):h=140 if n<3 else 400;A.append(dict(kind='C',set=s,photo=k,at=[*twin(*gj(D[k]),700 if h==140 else 1000),h]))
q.shuffle(A);P='/tmp/w/ag/round2';shutil.rmtree(P,ignore_errors=True);os.makedirs(P);K={}
for n,a in enumerate(A,1):
    i=f'K{n:02d}';K[i]=a;os.makedirs(f'{P}/{i}');s,k=a['set'],a['photo'];give=.03
    if s=='fresh':
        im=ImageOps.exif_transpose(Image.open(f'/tmp/w/f/img/{k:03d}.jpg'));w,h=F[k]['w'],F[k]['h'];r=max(w,h)/min(w,h);f35=float(F[k].get('f35') or 0);ok=min(abs(r-4/3),abs(r-16/9))<.02
        fo=(f35 or 26)/35.3;give=.03 if ok and f35 else .4;up=1.6,.4;truth=[F[k]['lat'],F[k]['lon']]
    else:
        D={'lyon':L,'sb':Sb,'dc':Dc}[s][k];up=(2.2,.8) if 'crop' in D else (1.5,.4);truth=gj(D);fo=D['camera_parameters'][0]
        if s=='dc':im=Image.open(f'/tmp/w/dc/im/{k:02d}.jpg')
        else:
            u=J_url[D['id']] if 0 else json.load(urllib.request.urlopen(f"https://graph.mapillary.com/{D['id']}?fields=thumb_2048_url"))['thumb_2048_url'];im=Image.open(io.BytesIO(urllib.request.urlopen(u).read()))
    im=im.convert('RGB');im.thumbnail((1600,1600));o=Image.new('RGB',im.size);o.paste(im);o.save(f'{P}/{i}/photo.jpg',quality=92);W,H=im.size;a['truth']=truth
    json.dump(dict(width=W,height=H,focal=round(fo*max(W,H),1),focal_give=give,up=up[0],up_give=up[1],reach=a['at'][2]),open(f'{P}/{i}/job.json','w'))
json.dump({i:a['at'] for i,a in K.items()},open('/tmp/w/ag/s2.json','w'));json.dump(K,open('/tmp/w/ag/key2.json','w'),indent=1)
