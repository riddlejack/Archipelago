import torch,torch.nn as nn,torch.nn.functional as F,math
A,E,KD=512,56,11
class Res1(nn.Module):
    def __init__(s,c,k=5,circ=False): super().__init__(); s.n=nn.GroupNorm(8,c); s.a=nn.Conv1d(c,c,k,padding=k//2,padding_mode='circular' if circ else 'zeros'); s.b=nn.Conv1d(c,c,1)
    def forward(s,x): return x+s.b(F.gelu(s.a(F.gelu(s.n(x)))))
class Photo(nn.Module):
    """the encoder's tokens (28 rows, 32 columns) and the picture itself, for fine edges -> for each of 128 columns of 0.7 degrees what stands there, and how sure"""
    def __init__(s,D=48,C=128,W=192,inp=768):
        super().__init__(); s.inp=nn.Sequential(nn.LayerNorm(inp),nn.Linear(inp,C)); s.row=nn.Parameter(torch.zeros(1,C,28,1)); s.m=nn.Conv2d(1,C,1)
        s.c=nn.ModuleList([nn.Sequential(nn.GroupNorm(8,C),nn.GELU(),nn.Conv2d(C,C,3,padding=1,groups=4),nn.GELU(),nn.Conv2d(C,C,1)) for _ in range(3)])
        s.sq=nn.Conv2d(C,48,1); s.col=nn.Linear(48*28,W); s.up=nn.ConvTranspose1d(W,W,4,4)
        s.f=nn.Sequential(nn.Conv2d(4,24,4,2,1),nn.GroupNorm(8,24),nn.GELU(),nn.Conv2d(24,48,4,2,1),nn.GroupNorm(8,48),nn.GELU(),nn.Conv2d(48,24,(4,3),(2,1),1),nn.GELU()); s.fc=nn.Conv1d(24*49,64,1)
        s.see=nn.Conv2d(C,KD+1,1); s.r=nn.Sequential(nn.Conv1d(W+64,W,1),Res1(W),Res1(W),Res1(W,9)); s.o=nn.Conv1d(W,D+1,1)
    def forward(s,t,im,m,tell=False):
        """t (B,896,768) tokens, im (B,3,392,448) the picture with gray where nothing is, m (B,28,128) how much of it the photo covers. tell: also what each token's patch is taken to show (kind, nearness), a lesson for training only"""
        B=len(t); m4=m.view(B,28,32,4).mean(-1); x=s.inp(t).transpose(1,2).reshape(B,-1,28,32)+s.row+s.m(m4[:,None])
        for c in s.c: x=x+c(x)
        w=s.see(x).float() if tell else None; x=F.gelu(s.sq(x)).permute(0,3,1,2).flatten(2); x=s.up(s.col(x).transpose(1,2))
        f=s.f(torch.cat([im,F.interpolate(m[:,None],(392,448))],1)).flatten(1,2); x=torch.cat([x,F.interpolate(s.fc(f),size=128,mode='linear',align_corners=False)],1); x=s.o(s.r(x)).float()
        f=F.normalize(x[:,:-1],dim=1)*(torch.sigmoid(x[:,-1])*(m.mean(1)*20).clamp(max=1))[:,None]; return (f,w) if tell else f
class Map(nn.Module):
    """what a place sees all round -> the same language, 512 columns; also looks at the whole circle at once, coarsely"""
    def __init__(s,D=48,W=128,V=192):
        super().__init__(); s.i=nn.Linear(E*(KD+1)+4,W); s.register_buffer('kinds',torch.eye(KD),persistent=False); s.a=Res1(W,5,True); s.d1=nn.Conv1d(W,V,4,4); s.b=nn.Sequential(Res1(V,5,True),Res1(V,5,True)); s.d2=nn.Conv1d(V,V,4,4)
        s.c=nn.Sequential(Res1(V,9,True),Res1(V,9,True),Res1(V,9,True)); s.u2=nn.ConvTranspose1d(V,V,4,4); s.e=Res1(V,5,True); s.u1=nn.ConvTranspose1d(V,W,4,4); s.r=Res1(W,5,True); s.o=nn.Conv1d(W,D,1)
    def forward(s,K,Z,X):
        t=torch.get_autocast_dtype(K.device.type) if torch.is_autocast_enabled(K.device.type) else torch.float32; x=s.a(s.i(torch.cat([s.kinds.to(t)[K.int()].flatten(2),Z.to(t)/255,X.to(t)],-1)).transpose(1,2))
        y=s.b(s.d1(x)); y=s.e(y+s.u2(s.c(s.d2(y)))); return F.normalize(s.o(s.r(x+s.u1(y))).float(),dim=1)
class Both(nn.Module):
    def __init__(s,D=48,**k): super().__init__(); s.p=Photo(D,**k); s.m=Map(D); s.t=nn.Parameter(torch.tensor(math.log(.6)))
    def score(s,f,m):
        """f (B,D,128), m (N,D,512) -> (B,N,512): how well photo b fits place n when its first column looks to column k of the circle"""
        if f.device.type=='cpu':          # the same sums, five times faster there than by Fourier
            with torch.autocast('cpu',torch.bfloat16): r=F.conv1d(torch.cat([m,m[...,:127]],-1),f).transpose(0,1).float()
        else: Ff=torch.fft.rfft(F.pad(f.float(),(0,A-128)),dim=-1); Fm=torch.fft.rfft(m.float(),dim=-1); r=torch.fft.irfft(torch.einsum('bdk,ndk->bnk',Ff.conj(),Fm),n=A,dim=-1)
        return r*s.t.exp()
class Eye(nn.Module):
    """Depth Anything V2 small's encoder, the one the page loads already; `tune` last blocks may learn"""
    def __init__(s,tune=0):
        super().__init__(); from transformers import AutoModelForDepthEstimation
        s.b=AutoModelForDepthEstimation.from_pretrained('depth-anything/Depth-Anything-V2-Small-hf').backbone.eval().requires_grad_(False); s.tune=tune; L=[q for n,q in s.b.named_modules() if n.endswith('encoder.layer') or n.endswith('encoder.layers') or n=='layers'][0]
        for q in L[len(L)-tune:] if tune else []: q.requires_grad_(True)
    def forward(s,x):
        with torch.set_grad_enabled(s.tune>0 and torch.is_grad_enabled()): o=s.b(x,output_hidden_states=True).hidden_states
        return torch.cat([o[7][:,1:],o[12][:,1:]],-1).float()
