import torch,torch.nn as nn,torch.nn.functional as F,math
A,E=512,56
class Res1(nn.Module):
    def __init__(s,c,k=5,circ=False): super().__init__(); s.n=nn.GroupNorm(8,c); s.a=nn.Conv1d(c,c,k,padding=k//2,padding_mode='circular' if circ else 'zeros'); s.b=nn.Conv1d(c,c,1)
    def forward(s,x): return x+s.b(F.gelu(s.a(F.gelu(s.n(x)))))
class Photo(nn.Module):
    """the encoder's tokens (28 rows, 32 columns) -> for each of 128 columns of 0.7 degrees what stands there, and how sure"""
    def __init__(s,D=48,C=128,W=192,inp=768):
        super().__init__(); s.inp=nn.Sequential(nn.LayerNorm(inp),nn.Linear(inp,C)); s.row=nn.Parameter(torch.zeros(1,C,28,1)); s.m=nn.Conv2d(1,C,1)
        s.c=nn.ModuleList([nn.Sequential(nn.GroupNorm(8,C),nn.GELU(),nn.Conv2d(C,C,3,padding=1,groups=4),nn.GELU(),nn.Conv2d(C,C,1)) for _ in range(3)])
        s.sq=nn.Conv2d(C,48,1); s.col=nn.Linear(48*28,W); s.up=nn.ConvTranspose1d(W,W,4,4); s.r=nn.Sequential(Res1(W),Res1(W),Res1(W,9)); s.o=nn.Conv1d(W,D+1,1)
    def forward(s,t,m):
        B=len(t); x=s.inp(t).transpose(1,2).reshape(B,-1,28,32)+s.row+s.m(m[:,None])
        for c in s.c: x=x+c(x)
        x=F.gelu(s.sq(x)).permute(0,3,1,2).flatten(2); x=s.o(s.r(s.up(s.col(x).transpose(1,2)))); vis=F.interpolate((m.mean(1)>.02).float()[:,None],scale_factor=4)[:,0]
        return F.normalize(x[:,:-1],dim=1)*(torch.sigmoid(x[:,-1])*vis)[:,None]
class Map(nn.Module):
    """what a place sees all round -> the same language, 512 columns"""
    def __init__(s,D=48,W=128,k=6):
        super().__init__(); s.e=nn.Embedding(10,k); s.i=nn.Conv1d(E*(k+1)+3,W,1); s.r=nn.Sequential(Res1(W,5,True),Res1(W,5,True)); s.o=nn.Conv1d(W,D,1)
    def forward(s,K,Z,X):
        n=len(K); x=torch.cat([s.e(K.int()).flatten(2),Z.float()/255,X],-1).transpose(1,2); return F.normalize(s.o(s.r(s.i(x))),dim=1)
class Both(nn.Module):
    def __init__(s,D=48,**k): super().__init__(); s.p=Photo(D,**k); s.m=Map(D); s.t=nn.Parameter(torch.tensor(math.log(.6)))
    def score(s,f,m):
        """f (B,D,128), m (N,D,512) -> (B,N,512): how well photo b fits place n when its first column looks to azimuth cell k"""
        Ff=torch.fft.rfft(F.pad(f.float(),(0,A-128)),dim=-1); Fm=torch.fft.rfft(m.float(),dim=-1)
        return torch.fft.irfft(torch.einsum('bdk,ndk->bnk',Ff.conj(),Fm),n=A,dim=-1)*s.t.exp()
