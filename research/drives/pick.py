# towns by lot that have laser sheets and at least 3 solved drives of 12+ photos within 150 m of the middle
import json,random,urllib.request,urllib.parse,math,collections
from concurrent.futures import ThreadPoolExecutor
T=json.load(open('/mnt/project-files/findings/joined/no-photos/towns.json'));random.seed(28)
W=dict(US=60,FR=48,NL=25,GB=48,BE=25,CH=16,CZ=22,NO=16,CA=48,NZ=10)
L=[]
for cc in W:
    q=[t for t in T if t['cc']==cc and not(cc=='BE' and t['lat']<50.75)];random.shuffle(q);L+=q[:W[cc]]
def n(t):
    a=150/111000;o=a/math.cos(math.radians(t['lat']))
    try: d=json.loads(urllib.request.urlopen(urllib.request.Request('https://graph.mapillary.com/images?'+urllib.parse.urlencode(dict(bbox='%.6f,%.6f,%.6f,%.6f'%(t['lon']-o,t['lat']-a,t['lon']+o,t['lat']+a),limit=1000,fields='id,sequence,computed_geometry,geometry')),headers={'User-Agent':'landmark-test/0.1'}),timeout=60).read())['data']
    except Exception: return None
    c=collections.Counter(q['sequence'] for q in d if q.get('computed_geometry') and q['computed_geometry']['coordinates']!=(q.get('geometry') or {}).get('coordinates'));return sum(v>=12 for v in c.values()),sum(c.values())
with ThreadPoolExecutor(12) as p: R=list(p.map(n,L))
O=[dict(t,drives=r[0],photos=r[1]) for t,r in zip(L,R) if r and r[0]>=3]
print(len(L),'asked',sum(r is None for r in R),'failed',len(O),'fit',collections.Counter(t['cc'] for t in O))
json.dump(O,open('towns.json','w'))
