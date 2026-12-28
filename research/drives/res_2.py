# joins the test towns and holds them against the mark in RULES.md
import sys,os,json,numpy as np;sys.path.insert(0,'.')
src=open('join.py').read();exec(compile(src.split("if __name__")[0],'j','exec'))
sure1=sure
def sure(o): return sure1(o) and o['half']<=2.5
R=join('test2.json');G=[o for o in R if 't' in o and o['t']['gold']];S=[o for o in G if o['sure']];U=[o for o in G if not o['sure']]
towns=sorted({o['town'] for o in R})
print(len(towns),'towns',len(R),'pieces;',sum(o['sure'] for o in R),'sure;',len(G),'firm truth;',len(S),'both, in',len({o['town'] for o in S}),'towns')
def say(n,L):
    if not L: print(n,'none');return
    a=np.array([o['after'] for o in L]);b=np.array([o['before'] for o in L]);d=np.array([abs(o['map']['turn']-o['tturn']) for o in L])
    print(f"{n}: n {len(L)} before {np.median(b):.1f} after {np.median(a):.1f} m; within 2 m {np.mean(b<=2):.0%} -> {np.mean(a<=2):.0%}; over 4 m {np.mean(b>4):.0%} -> {np.mean(a>4):.0%}; nearer {np.mean(a<b):.0%}; facing within 2 deg {np.mean(d<=2):.0%}")
say('SURE',S);say('unsure',U)
for k in sorted({o['kind'] for o in S}): say('  sure '+k,[o for o in S if o['kind']==k])
rng=np.random.default_rng(1);T=sorted({o['town'] for o in S});m=[]
for _ in range(4000):
    a=[o['after'] for t in rng.choice(T,len(T)) for o in S if o['town']==t];m.append((np.median(a),np.mean(np.array(a)<=2),np.mean(np.array(a)>4)))
if T: print('95% by towns: middle',np.percentile([q[0] for q in m],[2.5,97.5]).round(1),'within 2',np.percentile([q[1] for q in m],[2.5,97.5]).round(2),'over 4',np.percentile([q[2] for q in m],[2.5,97.5]).round(2))
for o in sorted(S,key=lambda o:-o['after']): print(o['town'],o['id'][-5:],o['kind'],'n',o['t']['n'],'before %.1f after %.1f laser walls %.1f turn %.1f/%.1f left %.2f margin %.2f'%(o['before'],o['after'],o['tlas'],o['map']['turn'],o['tturn'],o['map']['left'],o['map']['second']-o['map']['left']))
if len(sys.argv)>1:
    from collections import Counter
    print('after<=2:',sum(o['after']<=2 for o in S),'of',len(S),' both 2 m and 2 deg: before',np.mean([o['before']<=2 and abs(o['tturn'])<=2 for o in S]).round(2),'after',np.mean([o['after']<=2 and abs(o['map']['turn']-o['tturn'])<=2 for o in S]).round(2),'facing before within 2',np.mean([abs(o['tturn'])<=2 for o in S]).round(2))
    mv=lambda o:np.hypot(*o['mshift'])
    for lo,hi in((0,1),(1,2),(2,3),(3,20)): L=[o for o in S if lo<=mv(o)<hi];say(f'moved {lo} to {hi} m',L)
    say('recorded over 2 m off',[o for o in S if o['before']>2]);say('recorded within 2 m',[o for o in S if o['before']<=2])
    print('by town'); 
    for t in sorted({o['town'] for o in S}): L=[o for o in S if o['town']==t];print('  ',t,len(L),'before %.1f after %.1f'%(np.median([o['before'] for o in L]),np.median([o['after'] for o in L])))
    print('worst: map against laser walls',[(o['id'][-5:],round(o['after'],1),round(o['lasoff'],1),round(o['tlas'],1),o['half'].__round__(1),o['photos']) for o in sorted(S,key=lambda o:-o['after'])[:9] if 'lasoff' in o])
    N=[o for o in R if o['sure'] and not('t' in o and o['t']['gold']) and 'lasoff' in o];print('sure without firm truth',len(N),'map to laser walls: middle %.1f, within 2 m %.0f%%, over 4 m %.0f%%'%(np.median([o['lasoff'] for o in N]),100*np.mean([o['lasoff']<=2 for o in N]),100*np.mean([o['lasoff']>4 for o in N])))
    Z=[o for o in S if 'lasoff' in o];print('with firm truth: map to laser walls middle %.1f within 2 %.0f%% over 4 %.0f%%'%(np.median([o['lasoff'] for o in Z]),100*np.mean([o['lasoff']<=2 for o in Z]),100*np.mean([o['lasoff']>4 for o in Z])))
    print('sure pieces by town',Counter(o['town'] for o in R if o['sure']).most_common());print('towns with none sure',len(towns)-len({o['town'] for o in R if o['sure']}))
