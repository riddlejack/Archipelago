# reading + job.json + map.json -> facts file format 1
import json,sys,os
sys.path.insert(0,'/home/user/work/fx')
R='/mnt/project-files/findings/quality-gate/reading/'
import place
place.AT=lambda I,f:f'{R}places/{I}/{f}'
import math
D=math.pi/180;A_=6378137.0;E2=0.00669437999014
def inv(lat,lon,x,z):
    N=A_/math.sqrt(1-E2*math.sin(lat*D)**2);M=N*(1-E2)/(1-E2*math.sin(lat*D)**2);la=lat-z/M/D;return la,lon+x/(A_/math.sqrt(1-E2*math.sin(la*D)**2)*math.cos(la*D))/D
def pack(I,rd):
    job=json.load(open(place.AT(I,'job.json')));v=job['views'][0];c=place.Cam(I,rd.get('camera'));at=job['at'];la,lo=inv(at[0],at[1],v.get('x',0),v.get('z',0))
    know={n:(p,f) for n,p,f in c.houses()}
    o={'format':1,'at':{'lat':round(la,7),'lon':round(lo,7)},'photo':{'yaw':v['yaw'],'pitch':v['pitch'],'roll':v.get('roll',0),'vfov':v['vfov'],'up':v['up'],'shape':round(v['w']/v['h'],4)},'axis':round(c.axis%360,2),**{k:x for k,x in rd.items() if k not in('street','houses','streets')}}
    o['streets']=[{'lines':[],'parking':[0,0],**s} for s in place.roads(rd)]
    for k in 'crossings hedges bushes fences lamps poles wires signs signals things boxes ground trees'.split(): o.setdefault(k,[])
    o['houses']=[]
    for n,h in enumerate(rd.get('houses',[])):
        h=dict(h);i=h.get('id','')
        if i in know:
            p,f=know[i];h['id']=p['id']
        o['houses'].append(h)
    return o
if __name__=='__main__':
    json.dump(pack(sys.argv[1],json.load(open(sys.argv[2]))),open(sys.argv[3],'w'),indent=1)
