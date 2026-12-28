import json,sys,numpy as np
R=json.load(open(sys.argv[1]));print(len(R))
for o in R:
    if 'map' not in o: continue
    f=o['map'];h=lambda k:'%5.1f'%np.hypot(*o[k]) if k in o else '    -';g=lambda k:'%5.1f'%o[k] if k in o else '    -'
    print(f"{o['town'][:11]:11s} {o['id'][-4:]} {o['kind']} {str(o['make'])[:6]:6s} n{o['photos']:3d} w{o['walls']:4d} span{o['span']:4.0f} | left {f['left']:.2f} was {f['was']:.2f} 2nd {f['second']:.2f} flat {f['flat']:4.1f} turn {f['turn']:+.1f} half {o['half']:4.1f} | shift map {h('mshift')} las {h('lshift')} sky {h('skyshift')} | map-las {g('lasoff')} map-sky {g('skyoff')} (n{o.get('skyn',0)} sp {g('skyspread')}) las-sky {g('skylas')} left las {o['las']['left'] if 'las' in o else -1:.2f}")
