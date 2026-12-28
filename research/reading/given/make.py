#!/usr/bin/env python3
"""make.py ID reading.json out.json : a reading of a photo (street coordinates, plain words) turned into the draft's facts file. No choices by hand, the same rules for every place."""
import sys,json,math
from place import *
SURF=dict(brick_red='brick-red-common',brick_yellow='brick-buff-face',brick_brown='brick-dutch',brick_white='brick-white-face',brick_painted='brick-painted',brick_modern='brick-modern',plaster='plaster-render',lime='plaster-lime',siding='wood-clapboard',boards='wood-boards',stone='limestone-ashlar',sandstone='stone-sandstone',rubble='rubble-coursed',granite='granite-ashlar',concrete='concrete-precast',metal='roof-corrugated',zinc='roof-zinc')
NEAR=[{'brick-red-common','brick-red-english','brick-modern','brick-dutch','brick-tuscan'},{'brick-buff-face','brick-london-stock','brick-dutch'},{'plaster-render','plaster-lime','plaster-roughcast','plaster-whitewash'},{'limestone-ashlar','stone-paris-limestone','portland-stone','stone-sandstone','granite-ashlar'},{'rubble','rubble-coursed'},{'concrete-precast','concrete-board'},{'wood-clapboard','wood-boards'},{'roof-corrugated','roof-zinc'}]
ROOF=dict(tile='roof-pantile',flat_tile='roof-plain-tile',s_tile='roof-pantile-s',slate='roof-slate',shingle='roof-asphalt-shingle',metal='roof-corrugated',zinc='roof-zinc',felt='roof-felt',gravel='roof-gravel',stone='roof-stone-slab',wood='roof-wood-shingle',thatch='roof-thatch')
SHAPE=dict(flat='flat',gable='gabled',hip='hipped',mansard='mansard')
T=json.load(open(os.path.join(HERE,'table.json')));NBR={}
CONT={k:n for n,s in enumerate(['dk se no fi is ee lv lt','de at ch cz pl sk hu nl be lu','gb ie','fr es pt it gr mt cy hr si al me mk rs ba bg ro','us ca','mx gt hn sv ni cr pa cu do pr co ve ec pe bo cl ar uy py br','jp kr tw','cn hk th vn la kh mm my sg id ph','in lk np bd pk','au nz','ru ua by kz ge am az tr','ma dz tn eg jo il lb sa ae ir iq','ng gh sn ci ke tz ug et rw za na bw zm zw mz ao cm mg']) for k in s.split()}
rgb=lambda h:[int(h[i:i+2],16) for i in(1,3,5)];dc=lambda a,b:math.sqrt(sum((p-q)**2 for p,q in zip(rgb(a),rgb(b))))/60
dim=lambda h,k:'#%02x%02x%02x'%tuple(max(0,min(255,round(v*k))) for v in rgb(h))
WEST={0,1,2,3,4,5,9,10}
def land(a,b):
    p,q=CONT.get(a.lower(),-1),CONT.get(b.lower(),-2);return 0 if a.lower()==b.lower() else 1 if p==q else 2.2 if p in WEST and q in WEST else 5
def near(a,b): return 0 if a==b else .8 if any(a in s and b in s for s in NEAR) else 3
PORCHED={'nordland house','falu cottage','forest cottage','village villa','coral house','stilt house','javanese house','new england house','shingle cottage','fort house','craftsman bungalow','southern porch house','adobe','florida block','prairie brick','suburb house','suburb brick','caribbean cottage','queenslander','federation brick','machiya','machiya plaster'} # (these are given a porch by the engine, some or all)
def paint(h):  # the engine takes the nearest of its twelve paints, and a gray white came out green
    r,g,b=rgb(h);return '#e0b030' if min(r,g)-b>45 else h if max(r,g,b)-min(r,g,b)>70 else '#dcdcd8'
def pick(h,cc,row):
    ws=SURF.get(h.get('wall'));rs=ROOF.get(h.get('roof_cover'));sh=SHAPE.get(h.get('roof','flat'),'flat');fl=h.get('floors',2);use={'church':'church','shed':'shed','garage':'shed','tower':'tower','flats':'flats','shop':'shop','civic':'civic'}.get(h.get('use'),'house');win=h.get('window');st=h.get('storey')
    def cost(t):
        c=2.4*land(t['cc'],cc)+1.5*min(3,abs(t['floors']-fl))+(0 if t['roof']==sh else .8)+(0 if t['use']==use else 2.5 if 'shed' in(t['use'],use) or 'church' in(t['use'],use) else 2.5 if 'shop' in(t['use'],use) else .8)+(.7 if bool(t['row'])!=row else 0)
        c+=(4 if t['family'] in PORCHED and not h.get('porch') else -2 if t['family'] in PORCHED and h.get('porch') else 0)+(3 if t['use']=='civic' or t['family']=='civic' else 0) # (town halls and schools have a plan of their own, and don't take what is told of windows)
        if ws: c+=.45*near(t['surf'],ws) # (another wall and another roof can be lent, so style and country count for more)
        if h.get('panes'): c+=.4*(abs(t['panes'][0]-h['panes'][0])+abs(t['panes'][1]-h['panes'][1]))
        if h.get('wall_color'): c+=.2*min(3,dc(t['wall'],h['wall_color']))
        if win: c+=.6*abs(math.log(max(.3,t['win'][0])/max(.3,win[0])))+.5*abs(math.log(max(.3,t['win'][1])/max(.3,win[1])))
        if st: c+=.3*abs(t['storey']-st)
        if h.get('bay') and t['bay']: c+=.3*abs(math.log(t['bay']/h['bay']))
        return c
    b=min(T['houses'],key=cost);o={'like':b['like']}
    if ws and b['surf']!=ws:
        q=min((t for t in T['houses'] if t['surf']==ws),key=lambda t:land(t['cc'],cc)+(dc(t['wall'],h['wall_color']) if h.get('wall_color') else 0));o['wall_like']=q['like']
    if rs and b['rsurf']!=rs:
        q=min((t for t in T['houses'] if t['rsurf']==rs),key=lambda t:land(t['cc'],cc)+(dc(t['roofc'],h['roof_color']) if h.get('roof_color') else 0));o['roof_like']=q['like']
    return o,b
KC={t['like'].split('/')[0]:t['cc'] for t in T['houses']}
def tree(k,cc,say):
    c=[t for t in T['trees'] if t.split('/')[1]==k]
    if not c: say.append(f'no tree called {k}: a lime instead');c=[t for t in T['trees'] if t.endswith('/tilia-cordata')]
    return min(c,key=lambda t:(land(KC.get(t.split('/')[0],''),cc),t))
KERBS={'asphalt','concrete','paving_stones','sett','cobblestone','gravel','dirt','unpaved','compacted'}
def make(I,rd):
    c=Cam(I,rd.get('camera'));cc=json.load(open(AT(I,'job.json'))).get('cc') or rd.get('country','').lower();say=[];W=lambda q:[k for a,l in q for k in c.xz(a,l)];b=c.axis%360;R=rd.get('reach',120);know={n:(p,f) for n,p,f in c.houses()}
    kind=[];hs=[];add=[];gone=[]
    for n,h in enumerate(rd.get('houses',[])):
        i=h.get('id','')
        if i.startswith('H') and i not in know: say.append(f'no house {i}');continue
        ident=know[i][0]['id'] if i in know else f'added{n}'
        if h.get('gone'): gone.append({'id':ident});continue
        if i not in know and not h.get('box') and not h.get('outline'): say.append(f'house {i or n} has no box');continue
        if 'eaves' not in h: say.append(f'house {i or n} has no eaves');continue
        flat=h.get('roof','flat')=='flat';r=0 if flat else h.get('rise') or 2.5;e=dict(id=ident,eaves=h['eaves'],height=round(h['eaves']+r,1),floors=h.get('floors') or max(1,round(h['eaves']/3)))
        if h.get('outline'): e['outline']=W(h['outline'])
        elif h.get('box'): a0,a1,l0,l1=h['box'];e['outline']=W([(a0,l0),(a1,l0),(a1,l1),(a0,l1)])
        (hs if i in know else add).append(e)
        if h.get('use')=='church' and i in know: kind.append({k:v for k,v in dict(id=ident,wall_color=h.get('wall_color'),infill_color=h.get('wall_color'),roof_color=h.get('roof_color'),pieces=True).items() if v});continue
        o,b0=pick(h,cc,bool(h.get('row')));k=dict(id=ident,**o,roof=SHAPE.get(h.get('roof','flat'),'flat'))
        if r: k['rise']=r
        if h.get('wall_color'): u=dim(h['wall_color'],1.1 if h.get('wall','').startswith('brick') or h.get('wall')=='rubble' else 1);k['wall_color']=k['infill_color']=u
        for q in('roof_color','frame_color','trim_color','shutter_color'):
            if h.get(q): k[q]=h[q]
        f={};pl={}
        if h.get('window'): f['20'],f['21']=h['window']
        sill,gs,sty=h.get('sill'),h.get('ground_storey'),h.get('storey')
        if sill is not None and sill>1.3: gs=(gs or sty or 2.9)+sill-.95 if (gs or 0)-(sty or 2.9)<.5 else gs;sill=.95 # (a raised ground floor: its windows stand high over the ground, those above don't)
        if sill is not None and h.get('window') and sty: sill=max(.05,min(sill,sty-h['window'][1]-.3))
        if h.get('window') and h['floors' if 'floors' in h else 'eaves'] and sty and h['window'][1]>sty-.35: sty=None if h.get('floors',2)>1 else sty
        if sill is not None: f['22']=round(sill,2)
        if gs: f['31']=round(gs,2);pl['first']=round(gs,2)
        if h.get('panes'): f['24'],f['25']=h['panes']
        for q in('bay','storey'):
            if h.get(q): pl[q]=h[q]
        if h.get('blank'): f.update({'20':0,'21':0});pl.update(front=[0]*5,side=[0]*5,back=[0]*5)
        if f:k['facts']=f
        if pl:k['house']=pl
        kind.append(k)
    X={'kind':dict(no_shops_within=80 if 'shops' in rd else 0,houses=kind),'layout':dict(radius=R,only=False,gone=gone,houses=hs,add=add)}
    if rd.get('shops'): X['kind']['shops']=[dict(at=list(c.xz(s['a'],s['l'])),name=s['name'],category=s.get('category','shop')) for s in rd['shops']]
    tl=[]
    for t in rd.get('trees',[]):
        x,z=c.xz(t['a'],t['l']);e=dict(x=x,z=z,h=t['h'],r=t['r'],kind=tree(t.get('kind','tilia-cordata'),cc,say))
        if t.get('color'): e['color']=t['color']
        tl.append(e)
    bu=[]
    for t in rd.get('bushes',[]): x,z=c.xz(t['a'],t['l']);bu.append(dict(x=x,z=z,h=t['h'],w=t.get('w',t['h']),form=t.get('kind') if t.get('kind') in('sclero','briar','hydrangea','lavender','aster','geranium','twigs') else 'sclero',**({'bloom':t['bloom']} if t.get('bloom') else {})))
    X['trees']=dict(radius=R,list=tl,hedges=[dict(line=W(q['line']),h=q['h'],color=q.get('color','#4c5c36')) for q in rd.get('hedges',[])],bushes=bu)
    X['road']=dict(radius=R,roads=[],crossings=[[*c.xz(a,l),'zebra'] for a,l in rd.get('crossings',[])],ground=[],yards=False);RS=roads(rd);sh=None
    for st in RS:
        L=st['line'];pts=[p for A,B in zip(L,L[1:]) for p in ((A[0]+(B[0]-A[0])*k/8,A[1]+(B[1]-A[1])*k/8,(B[0]-A[0],B[1]-A[1])) for k in range(9))]
        if sh is None:  # the map's line lies beside the middle of the street: all lines are moved by what the first one is off, square to it
            g=sorted((q[0],p[0]-q[1][0],p[1]-q[1][1]) for p,q in ((p,c.near(*p)) for p in pts if math.hypot(*p[:2])<60) if q[0]<9)
            if g: g=g[len(g)//2];sh=g[1:]
            else: sh=(0,0);say.append('the first street is not on the map within 9 m: draw it as ground too')
            X['road']['shift']=[round(sh[0]*c.A[0]+sh[1]*c.L[0],2),round(sh[0]*c.A[1]+sh[1]*c.L[1],2)]
        ok=[];nm=None;best=99
        for p in pts:
            q=c.near(p[0]-sh[0],p[1]-sh[1],p[2]);d=q[0]
            if d<5:
                ok.append(list(c.xz(*p[:2])))
                if d<best: best=d;nm=q[2]['props'].get('names');nm=nm.get('primary') if isinstance(nm,dict) else nm
        if not ok: say.append(f'a street of yours is not on the map: {L}. Draw it as ground');continue
        da,dl=L[-1][0]-L[0][0],L[-1][1]-L[0][1];q=dict(at=ok[:12],w=st['width'],surface=st.get('surface','asphalt'),kerb=bool(st.get('kerb',True)),facing=round((b+math.degrees(math.atan2(dl,da)))%360,1),walk=st.get('walk',[0,0]),parking=st.get('parking',[0,0]),marks=False,lanes=st.get('lanes',2),oneway=bool(st.get('oneway')),age=st.get('age',.7),lines=[{'at':round(l['at'],2),'w':l.get('w',.12),'color':paint(l.get('color','#dcdcd8')),**({'dash':l['dash']} if l.get('dash') else {})} for l in st.get('lines',[])])
        if nm and nm not in [r.get('name') for r in X['road']['roads']]: q['name']=nm
        if st.get('to_wall'): q['to_wall']=True
        X['road']['roads'].append(q)
    X['road']['ground']=[dict(ring=W(g['ring']),**{'class':g['class']}) for g in rd.get('ground',[])]
    F=dict(radius=R,keep=['cover'],lamps=[],poles=[],wires=[],things=[],signs=[],fences=[])
    def tow(a,l):  # the compass way to the nearest street
        g=min((((A[0]+(B[0]-A[0])*k/20),(A[1]+(B[1]-A[1])*k/20)) for st in RS for A,B in zip(st['line'],st['line'][1:]) for k in range(21)),key=lambda p:math.hypot(p[0]-a,p[1]-l),default=(a,0));return round((b+math.degrees(math.atan2(g[1]-l,g[0]-a)))%360,1)
    back=round((b+180)%360,1)
    for t in rd.get('lamps',[]): x,z=c.xz(t['a'],t['l']);F['lamps'].append(dict(x=x,z=z,yaw=tow(t['a'],t['l']),kind=t.get('kind','cobra'),**({'color':t['color']} if t.get('color') else {})))
    for t in rd.get('poles',[]):
        x,z=c.xz(t['a'],t['l'])
        F['poles'].append(dict(x=x,z=z,yaw=tow(t['a'],t['l']),can=1) if t.get('transformer') else dict(x=x,z=z,h=t.get('h',9),r=t.get('r',.14),color=t.get('color','#6b5a48')))
    for t in rd.get('wires',[]):
        n=t.get('n',3)
        for A,B in zip(t['line'],t['line'][1:]):
            (xa,za),(xb,zb)=c.xz(*A[:2]),c.xz(*B[:2]);ha=A[2] if len(A)>2 else t.get('h',8);hb=B[2] if len(B)>2 else t.get('h',8)
            for k in range(n): dl=((k%4)-(min(n,4)-1)/2)*.28;dh=(k//4)*.35+.06*(k%4);F['wires'].append(dict(a=[round(xa+dl*c.L[0],2),round(ha-dh,2),round(za+dl*c.L[1],2)],b=[round(xb+dl*c.L[0],2),round(hb-dh,2),round(zb+dl*c.L[1],2)],sag=round(.4+.1*(k%5),2)))
    for t in rd.get('signs',[]): x,z=c.xz(t['a'],t['l']);F['signs'].append(dict(x=x,z=z,yaw=back if t.get('faces','me')=='me' else round(b,1) if t['faces']=='away' else tow(t['a'],t['l']),h=t.get('h',2.4),shape=t.get('shape','rect'),w=t.get('w',.7),tall=t.get('tall',.7),color=t.get('color','#c8ccce')))
    for t in rd.get('signals',[]): x,z=c.xz(t['a'],t['l']);h=t.get('h',3.5);F['poles'].append(dict(x=x,z=z,h=h,r=.07,color='#3a3c3c'));F['signs'].append(dict(x=x,z=z,yaw=back,h=h-1.0,shape='rect',w=.35,tall=1.0,color='#202222'))
    for t in rd.get('signals',[]):
        if t.get('arm'): x,z=c.xz(t['a'],t['l']);x2,z2=c.xz(t['a'],t['l']+t['arm']);h=t.get('h',5.5);F['wires'].append(dict(a=[x,h-.15,z],b=[x2,h-.1,z2],sag=0,r=.06));F['signs'].append(dict(x=x2,z=z2,yaw=back,h=h-.6,shape='rect',w=.35,tall=1.0,color='#202222'))
    for t in rd.get('things',[]): x,z=c.xz(t['a'],t['l']);F['things'].append(dict(kind=t['kind'],x=x,z=z,yaw=tow(t['a'],t['l'])))
    F['fences']=[dict(line=W(q['line']),h=q['h'],style=q.get('style','boards'),color=q.get('color','#8a7a68')) for q in rd.get('fences',[])]
    X['furniture']=F
    if rd.get('boxes'): X['solids']=[dict(shape='box',x=c.xz(t['a'],t['l'])[0],z=c.xz(t['a'],t['l'])[1],yaw=round(b,1),w=t['w'],d=t['d'],h=t['h'],up=t.get('up',0),color=t.get('color','#a0a0a0')) for t in rd['boxes']]
    return X,c,say
def dense(l):
    for (x0,z0),(x1,z1) in zip(l,l[1:]):
        n=max(1,int(math.hypot(x1-x0,z1-z0)/2))
        for i in range(n+1): yield x0+(x1-x0)*i/n,z0+(z1-z0)*i/n
if __name__=='__main__':
    I=sys.argv[1];X,c,say=make(I,json.load(open(sys.argv[2])))
    if len(sys.argv)>3: json.dump(X,open(sys.argv[3],'w'),indent=1)
    print(I,{k:sum(len(q) for q in v.values() if isinstance(q,list)) if isinstance(v,dict) else len(v) for k,v in X.items()},'looks:',[(k['id'][:6],k.get('like'),k.get('wall_like'),k.get('roof_like')) for k in X['kind']['houses']]);print('\n'.join(say))
