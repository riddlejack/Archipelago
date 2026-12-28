# python score2.py KEY.json DIR [USAGE.json]   DIR/Kxx/answer.json: x east, y north in meters from the map's middle
import json,sys,os,math,glob,statistics as st
K=json.load(open(sys.argv[1]));U=json.load(open(sys.argv[3])) if len(sys.argv)>3 else {}
D3={}
ST={'lyon':json.load(open('/tmp/w/ly/starts.json')),'sb':json.load(open('/tmp/w/sb/starts.json'))}
for s,n in(('ly','lyon'),('sb','sb')):
    for f in glob.glob(f'/tmp/w/{s}/r_own_*.json'):
        for k,v in json.load(open(f)).items():D3[n,int(k)]=v
def sure3(r):
    if 'c' not in r:return ''
    h=sorted(r['half']);n=r['inl'];return 'S1' if n>=100 and len(h)==4 and h[3]<=1 and r['move']<=1 else 'S2' if n>=60 and len(h)>=3 and h[2]<=1 and r['move']<=.7 else ''
rows=[]
for i,k in sorted(K.items()):
    p=f'{sys.argv[2]}/{i}/answer.json';a=json.load(open(p)) if os.path.exists(p) else {}
    la,lo=k['at'][:2];t=k['truth'];tx,ty=(t[1]-lo)*111320*math.cos(math.radians(la)),(t[0]-la)*111200
    r=dict(job=i,kind=k['kind'],set=k['set'],photo=k['photo'],start=math.hypot(tx,ty),half=k['at'][2],fits=a.get('fits','none'),within=a.get('within_m'),truth='gps' if k['kind']=='B' else 'mapillary')
    s=D3.get((k['set'],k['photo']))
    if s and sure3(s) and k['kind']=='A':q=ST[k['set']]['%02d-own'%k['photo']];tx=(q[1]-lo)*111320*math.cos(math.radians(la))+s['c'][0];ty=(q[0]-la)*111200+s['c'][1];r['truth']='3d '+sure3(s)
    if a.get('x') is not None:r['err']=math.dist((a['x'],a['y']),(tx,ty));r['facing']=a.get('facing')
    lim=5 if r['truth'][:2]=='3d' else 25;r['ok']='err' in r and r['err']<=lim;r['sure']=r['fits']=='sure' and 'err' in r;rows.append(r)
    print(i,k['kind'],k['set'],k['photo'],'start %.0f'%r['start'],('off %.1f'%r['err']) if 'err' in r else 'no answer',r['fits'],r['within'],'truth',r['truth'],'RIGHT' if r['ok'] else '',a.get('note','')[:160] if isinstance(a.get('note'),str) else '')
json.dump(rows,open('/tmp/w/ag/rows2.json','w'))
for g in 'ABC':
    q=[r for r in rows if r['kind']==g];s=[r for r in q if r['sure']];print(g,'jobs',len(q),'answers',sum('err' in r for r in q),'sure',len(s),'sure and right',sum(r['ok'] for r in s),'right, sure or not',sum(r['ok'] for r in q))
f=[r['err'] for r in rows if r['sure'] and r['truth'][:2]=='3d'];print('A sure, firm truth',len(f),'median',st.median(f) if f else None,sorted(round(x,1) for x in f))
print('sure and beyond the limit (look by eye):',[(r['job'],r['kind'],r['photo'],round(r['err'],1)) for r in rows if r['sure'] and (not r['ok'] or r['kind']=='C')])
