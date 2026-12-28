# free fix for the camera step: let every street sequence shift and turn a little (they disagree by meters), solved together with the photo's camera
import json,numpy as np,math,cv2,itertools,poselib,sys,os
from scipy.optimize import least_squares
from scipy.sparse import lil_matrix
rv=lambda r:cv2.Rodrigues(np.asarray(r,float))[0]
def rod(w):  # batch rotvec->R
    t=np.linalg.norm(w,axis=1)[:,None,None]+1e-12;k=w[:,None,:]/t;K=np.zeros((len(w),3,3));x,y,z=(w/t[:,:,0]).T;K[:,0,1]=-z;K[:,0,2]=y;K[:,1,0]=z;K[:,1,2]=-x;K[:,2,0]=-y;K[:,2,1]=x;return np.eye(3)+np.sin(t)*K+(1-np.cos(t))*K@K
def tri(C,L,th,ang):
    best=None
    for (i,y),(j,w) in itertools.combinations(L[:9],2):
        if np.linalg.norm(C[i][1]-C[j][1])<.7:continue
        A=[]
        for g,v in((i,y),(j,w)):P=np.c_[C[g][0],-C[g][0]@C[g][1]];A+=[v[0]*P[2]-P[0],v[1]*P[2]-P[1]]
        h=np.linalg.svd(np.array(A))[2][-1]
        if abs(h[3])<1e-9:continue
        x=h[:3]/h[3];ok=[]
        for g,v in L:
            e=C[g][0]@(x-C[g][1])
            if e[2]>.5 and np.linalg.norm(e[:2]/e[2]-v)<th:ok.append(g)
        if i in ok and j in ok:
            r1,r2=x-C[i][1],x-C[j][1];an=math.degrees(math.acos(min(1,r1@r2/np.linalg.norm(r1)/np.linalg.norm(r2))))
            if an>ang and (best is None or len(ok)>best[0]):best=(len(ok),x,ok)
    return best
def pnp(U,X,size,F,err,known=None):
    b=None;W=max(size)
    for f in ([known] if known else F):
        ps,inf=poselib.estimate_absolute_pose(U,X,{'model':'SIMPLE_PINHOLE','width':size[0],'height':size[1],'params':[f*W,size[0]/2,size[1]/2]},{'max_reproj_error':err,'max_iterations':3000},{})
        if b is None or inf['num_inliers']>b[0]:b=(int(inf['num_inliers']),f,ps.R,-ps.R.T@ps.t,np.array(inf['inliers']))
    return b
def run(tracks,C0,seq,size,known=None,rounds=3,maxp=350,near=None):
    """tracks: list of (xy in photo, [(ref, normalized xy)...]); C0 ref->(R,c); seq ref->sequence"""
    W=max(size);S=sorted({seq[i] for i in C0});si={s:n for n,s in enumerate(S)};corr=np.zeros((len(S),6));mid={s:np.mean([C0[i][1] for i in C0 if seq[i]==s],0) for s in S};F=np.geomspace(.92,1.08,7)*near if near else np.geomspace(.4,4,34);out=None;fnow=known
    for rd in range(rounds):
        C={}
        for i,(R,c) in C0.items():
            k=corr[si[seq[i]]];Q=rv(k[:3]);C[i]=(R@Q.T,Q@(c-mid[seq[i]])+mid[seq[i]]+k[3:])
        th=(.03,.018,.012)[min(rd,2)];er=(12.,8.,6.)[min(rd,2)];X=[];U=[];TR=[]
        for x0,L in tracks:
            b=tri(C,L,th,1.0)
            if b:X.append(b[1]);U.append(x0);TR.append([(i,v) for i,v in L if i in b[2]])
        if len(X)<12:return out
        X=np.array(X);U=np.array(U,float);b=pnp(U,X,size,F,er,known)
        if b[0]<10:return out
        out={'inl':b[0],'f':b[1],'R':b[2].tolist(),'xy':b[3].tolist(),'pts':len(X),'corr':corr[:,3:].round(1).tolist(),'depth':float(np.median(np.linalg.norm(X[b[4]]-b[3],axis=1)))}
        if rd==rounds-1:break
        idx=np.flatnonzero(b[4]);
        if len(idx)>maxp:idx=np.random.default_rng(0).choice(idx,maxp,False)
        X=X[idx];U=U[idx];TR=[TR[i] for i in idx];O=[(p,i,v) for p,t in enumerate(TR) for i,v in t];pi=np.array([o[0] for o in O]);sq=np.array([si[seq[o[1]]] for o in O]);V=np.array([o[2] for o in O]);RR=np.array([C0[o[1]][0] for o in O]);CC=np.array([C0[o[1]][1] for o in O]);MM=np.array([mid[seq[o[1]]] for o in O]);n=len(X);m=len(S);w0=cv2.Rodrigues(b[2])[0].ravel()
        D=np.linalg.norm(X-b[3],axis=1)
        p0=np.concatenate([corr.ravel(),w0,b[3],[math.log(b[1])],X.ravel()]);nc=6*m+7;ctr=(np.array(size)/2)
        def res(p):
            k=p[:6*m].reshape(m,6);Q=rod(k[:,:3]);x=p[nc:].reshape(-1,3);c=np.einsum('nij,nj->ni',Q[sq],CC-MM)+MM+k[sq,3:];d=x[pi]-c;d=np.einsum('nij,nj->ni',RR,np.einsum('nji,nj->ni',Q[sq],d));z=np.maximum(d[:,2],.1);a=(d[:,:2]/z[:,None]-V)/.003
            R=rv(p[6*m:6*m+3]);e=(x-p[6*m+3:6*m+6])@R.T;z=np.maximum(e[:,2],.1);f=math.exp(p[6*m+6]);q=(e[:,:2]/z[:,None]*f*W+ctr-U)/2.
            return np.concatenate([a.ravel(),q.ravel(),(k[:,:3]/math.radians(1.5)).ravel()*3,(k[:,3:]/np.array([4.,4.,2.])).ravel()*3,[(p[6*m+6]-math.log(near or b[1]))/(.03 if near else .3)]])
        N=len(O);J=lil_matrix((2*N+2*n+6*m+1,len(p0)),dtype=np.int8)
        r=np.arange(N)
        for a in(0,1):
            for t in range(6):J[2*r+a,6*sq+t]=1
            for t in range(3):J[2*r+a,nc+3*pi+t]=1
        r=np.arange(n)
        for a in(0,1):
            J[2*N+2*r+a,6*m:nc]=1
            for t in range(3):J[2*N+2*r+a,nc+3*r+t]=1
        r=np.arange(6*m);J[2*N+2*n+np.r_[[3*(i//3)*1+0 for i in range(0)]].astype(int) if 0 else 2*N+2*n+np.arange(3*m),(6*np.repeat(np.arange(m),3)+np.tile(np.arange(3),m))]=1;J[2*N+2*n+3*m+np.arange(3*m),(6*np.repeat(np.arange(m),3)+3+np.tile(np.arange(3),m))]=1;J[-1,6*m+6]=1
        s=least_squares(res,p0,jac_sparsity=J.tocsr(),loss='soft_l1',method='trf',x_scale='jac',max_nfev=25,ftol=1e-4);corr=s.x[:6*m].reshape(m,6)
    return out
def tracks(G):
    T=[]
    for l in G.values():
        if len(l)<2:continue
        x0=np.median([v[0] for v in l.values()],0);L=[(i,v[1]) for i,v in l.items() if np.linalg.norm(v[0]-x0)<3.5]
        if len(L)>=2:T.append((x0,L))
    return T
