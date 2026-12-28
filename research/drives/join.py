import json,sys,numpy as np,os
sys.path.insert(0,'.')
from cmp import move
import pickle
def sure(o):
    f=o['map'];return bool(o['walls']>=150 and f['left']<=1.0 and f['second']-f['left']>=.24 and f['flat']<=1.2 and np.hypot(*o['mshift'])<11 and abs(f['turn'])<4.5)
def join(f):
    R=[o for o in json.load(open(f)) if 'map' in o];T={}
    for n in {o['town'] for o in R}:
        p=n+'.truth2.json'
        if os.path.exists(p): T[n]=json.load(open(p))
    P={n:{c['id']:c for c in pickle.load(open(n+'.pkl','rb'))['clouds']} for n in T}
    for o in R:
        t=T.get(o['town'],{}).get(o['id'])
        o['sure']=sure(o)
        if not t: continue
        mid=P[o['town']][o['id']]['A'][:,:2].mean(0);p=np.array([t['x'],t['z']]).T;o['t']=t;tv=np.array([t['fx'],t['fz']] if t['gold'] else [t['dx'],t['dz']])
        o['before']=float(np.hypot(*tv));o['after']=float(np.hypot(*(np.median(move(o['map'],mid,p),0)-tv)))
        if 'las' in o: o['tlas']=float(np.hypot(*(np.median(move(o['las'],mid,p),0)-tv)))
        o['tturn']=t['fturn'];o['sure']=sure(o)
    return R
if __name__=='__main__':
    for o in join(sys.argv[1]):
        if 't' in o:
            f=o['map'];t=o['t'];print(f"{o['town'][:11]:11s} {o['id'][-4:]} {o['kind']} n{t['n']:3d} w{o['walls']:4d} halves {t['halves']:4.1f} tleft {t['left']:.1f}/{t['was']:.1f}/{t['second']:.1f} | before {o['before']:4.1f} map {o['after']:4.1f} las {o.get('tlas',-1):4.1f} | left {f['left']:.2f} 2nd {f['second']:.2f} was {f['was']:.2f} flat {f['flat']:.1f} half {o['half']:.1f}")
