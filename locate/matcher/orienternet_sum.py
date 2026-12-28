import json,numpy as np
R=sum([json.load(open(f'bench/on{s}.json')) for s in range(4) if __import__('os').path.exists(f'bench/on{s}.json')],[])
def p(n,S):
    if not S: return
    for k in ('e','e10'): v=np.array([r[k] for r in S]); print(n,len(S),k,'within 1/3/5/10 m',[int(100*(v<t).mean()) for t in (1,3,5,10)],'median',round(np.median(v),1))
p('all',R)
for t in ('caen','ireland','beziers'): p(t,[r for r in R if r['town']==t])
p('built',[r for r in R if r['nb']>.12]); da=np.array([r['da'] for r in R]); print('bearing<5',(abs(da)<5).mean())
