import json,glob,numpy as np
def L(p):
    R={}
    for f in glob.glob(p):R.update(json.load(open(f)))
    return R
S=[]
for n,p in(('B-odd','/tmp/w/eg/r_odd_[0-9].json'),('B-even','/tmp/w/eg/r_even_[0-9].json')):
    for k,r in L(p).items():
        if 'c' in r:S.append((n,k,r['err']<2,r))
bad={'8','11','13','17'}   # Lyon by eye: 8 and 11 wrong, 13 and 17 not clear enough to call right
for k,r in L('/tmp/w/ly/r_own_?.json').items():
    if 'c' in r:S.append(('L',k,k not in bad,r))
for n,p in(('B-ctrl','/tmp/w/eg/r_ctrl-*_[0-9].json'),('L-ctrl','/tmp/w/ly/r_wrong_?.json')):
    for k,r in L(p).items():
        if 'c' in r:S.append((n,k,False,r))
for n,k,ok,r in sorted(S,key=lambda a:(a[2],-a[3]['inl'])):
    h=sorted(r['half']);print(n,k,'RIGHT' if ok else 'wrong',r['inl'],'of',r.get('all'),'share',round(r['inl']/max(r.get('all',1),1),2),'move',round(r['move'],2),'halves',[round(v,2) for v in h])
