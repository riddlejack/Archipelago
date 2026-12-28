# cmp.py LIST OUT : for each drive piece the map-only fit, the fit to the laser's walls, and the photos' own skylines against the laser
import sys,json,pickle,os,math,numpy as np,cv2
from scipy.ndimage import distance_transform_edt
from concurrent.futures import ProcessPoolExecutor
from lay import *
class Laser(Map):
    def __init__(s,name,half):
        L=np.load(name+'.laser.npz');top,gr=L['top'],L['ground'];top=np.nan_to_num(top,nan=np.nanmedian(top));gr=np.nan_to_num(gr,nan=np.nanmedian(gr));h=float(L['half'])
        up=np.maximum(top-gr,0).astype(np.float32);k=np.ones((3,3),np.uint8);step=((cv2.dilate(up,k)-cv2.erode(up,k)>2.5)&(cv2.dilate(up,k)>2.5)).astype(np.uint8)
        s.R=h;s.n=int(2*h/CELL);E=cv2.resize(step,(s.n,s.n),interpolation=cv2.INTER_NEAREST)
        s.d=distance_transform_edt(1-E).astype(np.float32)*CELL;s.deep=distance_transform_edt(cv2.resize((up>2.5).astype(np.uint8),(s.n,s.n),interpolation=cv2.INTER_NEAREST)).astype(np.float32)*CELL*0
def move(f,mid,p):
    a=math.radians(f['turn']);R=np.array([[math.cos(a),-math.sin(a)],[math.sin(a),math.cos(a)]]);return (p-mid)@R.T+mid+[f['dx'],f['dz']]-p
def town(n):
    cv2.setNumThreads(1);out=[]
    try: r=pickle.load(open(n+'.pkl','rb'));M=Map(n,r['half'])
    except Exception as e: return [dict(town=n,err=repr(e)[:80])]
    L=Laser(n,r['half']) if os.path.exists(n+'.laser.npz') else None
    S=json.load(open(n+'.sky.json')) if os.path.exists(n+'.sky.json') else {}
    for c in r['clouds']:
        k=[i for i in c['photos'] if i in r['photos']]
        if len(k)<6: continue
        A=c['A'][:,:2]
        if np.hypot(*A.T).min()>r['half']: continue
        W,w=walls(c,r['half']);d=r['photos'][k[0]];o=dict(town=n,id=c['id'],kind=d['camera_type'][:5],make=d.get('make'),seq=d['sequence'],photos=len(k),walls=len(W),span=float(np.hypot(*np.ptp(A,0))))
        G=np.array([[r['photos'][i]['gx']-r['photos'][i]['x'],r['photos'][i]['gz']-r['photos'][i]['z']] for i in k]);o['gps']=np.median(G,0).tolist()
        if len(W)>=40:
            mid=A.mean(0);f=lay(M,W,w,A);o['map']=f
            i=np.random.default_rng(0).random(len(W))<.5
            # (two halves of the street, not every other wall: each must say the same)
            v=(W-W.mean(0));u=np.linalg.svd(v,full_matrices=False)[2][0];i=v@u>np.median(v@u);H=[lay(M,W[q],w[q],A,turn=2) for q in(i,~i)]
            o['half']=float(np.max(np.hypot(*(move(H[0],mid,A)-move(H[1],mid,A)).T)));o['halfd']=[float(np.median(np.hypot(*(move(h,mid,A)-move(f,mid,A)).T))) for h in H]
            m=move(f,mid,A);o['mshift']=np.median(m,0).tolist()
            if L is not None: g=lay(L,W,w,A);o['las']=g;o['lasoff']=float(np.median(np.hypot(*(move(g,mid,A)-m).T)));o['lshift']=np.median(move(g,mid,A),0).tolist()
            q=[v for v in S.get(c['id'],[]) if len(v)>7]
            if q:
                q=np.array(q);dl=q[:,:2]-move(f,mid,q[:,6:8]);t=np.median(dl,0);o['skyn']=len(q);o['skyoff']=float(np.hypot(*t));o['skyspread']=float(np.median(np.hypot(*(dl-t).T)));o['skyshift']=np.median(q[:,:2],0).tolist()
                if 'las' in o: t2=np.median(q[:,:2]-move(o['las'],mid,q[:,6:8]),0);o['skylas']=float(np.hypot(*t2))
        out.append(o)
    return out
if __name__=='__main__':
    N=[l.split()[0] for l in open(sys.argv[1])]
    with ProcessPoolExecutor(4) as p: R=[o for r in p.map(town,N) for o in r]
    json.dump(R,open(sys.argv[2],'w'))
