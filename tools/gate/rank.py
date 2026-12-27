"""rank.py KEY ANSWERS.jsonl [ANSWERS.jsonl ...]: what the drawings get wrong, by how many places it spoils and how badly.

ANSWERS are the judges' files (JUDGE.md); the part of the name before the first "-" is the family of model, and each family counts the same. First comes how
far the judges can be trusted. With two engines in KEY it also says, place by place, which is closer to its photo."""
import json,os,random,statistics as st,sys
from collections import defaultdict

SEEN={'trees':{'TREES'},'life':{'LIFE','PARKING'},'lines':{'ROAD','GROUND','LAYOUT','BROKEN','FURNITURE'},'tall':{'LAYOUT','TYPE'},'float':{'BROKEN','TREES'},'night':{'LIGHT'}}
PARTS='type floors roof material color windows shopfront awning sign'.split()
def answers(f):
    o={}
    for l in open(f):
        if not l.strip().startswith('{'):continue
        r=json.loads(l.strip().rstrip(','))
        if 'likeness' in r:o[r['p']]=r
        elif r['p'] in o:o[r['p']].update(r) # (a later line may correct a part of an earlier one)
    return o
def hurts(r):
    o={}
    for x in r.get('faults',[]):o[x['cause']]=max(o.get(x['cause'],0),x['hurt'])
    return o
mean=lambda v:st.mean(v) if v else float('nan')
def main(key,files):
    K=json.load(open(key));J={os.path.basename(f)[:-6]:answers(f) for f in files};F=defaultdict(list)
    for n in J:F[n.split('-')[0]].append(n)
    of=lambda w,**q:[p for p,k in K.items() if k['what']==w and all(k.get(a)==b for a,b in q.items())]
    def each(f,p,what):
        """what a family says of a picture: the mean over its judges"""
        return mean([what(J[n][p]) for n in F[f] if p in J[n]])
    print('CAN THE JUDGES BE TRUSTED')
    for n,o in J.items():
        S=[p for p in of('spoiled') if p in o];miss=[f"{K[p]['id']} {K[p]['fault']}" for p in S if not SEEN[K[p]['fault']]&{c for c,h in hurts(o[p]).items() if h>=2}]
        print(f'{n}: saw {len(S)-len(miss)} of {len(S)} spoiled views'+(f"; missed {', '.join(miss)}" if miss else ''))
        for w,t in(('same','the same drawing twice'),('twin','two photos of one spot')):
            r=[o[p] for p in of(w) if p in o]
            if r:print(f"   {t}: called unlike {sum(max(hurts(x).values(),default=0)>=2 for x in r)} of {len(r)} times, likeness {mean([x['likeness'] for x in r]):.1f}")
    if len(F)>1:
        a,b=sorted(F)[:2];ps=[p for p in of('place') if any(p in J[n] for n in F[a]) and any(p in J[n] for n in F[b])];x,y=[[each(f,p,lambda r:r['likeness']) for p in ps] for f in(a,b)]
        if len(ps)>2:print(f"{a} and {b} on {len(ps)} places: likeness {mean(x):.1f} and {mean(y):.1f}, correlation {st.correlation(x,y):.2f}")
    twin=of('twin')
    def table(ps,title):
        ps=[p for p in ps if any(p in o for o in J.values())]
        if not ps:return
        f_=[f for f in F if any(p in J[n] for n in F[f] for p in ps)];like=[mean([each(f,p,lambda r:r['likeness']) for f in f_ if any(p in J[n] for n in F[f])]) for p in ps]
        print(f'\n{title}: {len(ps)} places, likeness {mean(like):.1f} of 10');T={}
        for c in sorted({c for o in J.values() for p in ps if p in o for c in hurts(o[p])}):
            per=[mean([each(f,p,lambda r:hurts(r).get(c,0)) for f in f_ if any(p in J[n] for n in F[f])]) for p in ps]
            fix=mean([o[p].get('one_fix')==c for o in J.values() for p in ps if p in o]);no=mean([hurts(o[p]).get(c,0) for o in J.values() for p in twin if p in o])
            T[c]=(mean(per),mean([h>=1.5 for h in per]),fix,no)
        print(f"{'cause':10}{'hurt (0-3)':>11}{'plain in':>10}{'first to fix':>14}{'photo to photo':>16}")
        for c,(h,s,x,no) in sorted(T.items(),key=lambda t:-t[1][0]):print(f'{c:10}{h:11.2f}{s:10.0%}{x:14.0%}{no:16.2f}')
        for k in PARTS:
            v=[str(o[p].get('style',{}).get(k)).lower() for o in J.values() for p in ps if p in o];v=[x for x in v if x in('right','wrong','unclear')]
            if v:print(f"   {k:10} right {v.count('right')/len(v):4.0%}  wrong {v.count('wrong')/len(v):4.0%}  can't tell {v.count('unclear')/len(v):4.0%}")
    E=sorted({K[p]['engine'] for p in of('place')},key=lambda e:(e!='old',e)) # (the old one first, so that a gain is a plus)
    for e in E:
        P=of('place',engine=e);table(P,f'{e}, all')
        for a,b in(('c','cities'),('t','towns'),('v','villages'),('n','nature')):table([p for p in P if K[p]['id'][0]==a],f'{e}, {b}')
        for s in('open','closed'):
            v=[mean([o[p]['likeness'] for o in J.values() if p in o]) for p in P if K[p]['set']==s and any(p in o for o in J.values())]
            if v:print(f'{e}, {s} half: likeness {mean(v):.1f} on {len(v)}')
    if len(E)==2:
        a,b=E;D=[]
        for i in sorted({K[p]['id'] for p in of('place')}):
            def score(e):return mean([o[p]['likeness'] for p in of('place',id=i,engine=e) for o in J.values() if p in o] or [0]) # (not drawn is nothing at all)
            D.append((score(b)-score(a),i))
        R=random.Random(1);d=[x for x,_ in D];boot=sorted(mean(R.choices(d,k=len(d))) for _ in range(4000))
        print(f'\n{b} against {a}, place by place: {mean(d):+.2f} (95% of redraws between {boot[100]:+.2f} and {boot[3899]:+.2f}); better on {sum(x>.5 for x in d)}, worse on {sum(x<-.5 for x in d)} of {len(d)}')
        print('   lost most:',', '.join(f'{i} {x:+.1f}' for x,i in sorted(D)[:5] if x<-.5 and K[of('place',id=i)[0]]['set']=='open') or 'none of the open half')
if __name__=='__main__':main(sys.argv[1],sys.argv[2:])
