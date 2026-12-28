import json,glob,csv,math,re,os,sys
sys.path.insert(0,'/tmp/w/why');from notes import R,G
def hv(a,b,c,d):
    a,b,c,d=map(math.radians,(a,b,c,d));return 12742*math.asin(math.sqrt(math.sin((c-a)/2)**2+math.cos(a)*math.cos(c)*math.sin((d-b)/2)**2))
L=lambda g:{k:v for f in glob.glob(g) for k,v in json.load(open(f)).items()}
S={s['n']:s for s in json.load(open('/tmp/w/f/SEALED.json'))};U=json.load(open('/tmp/w/f/w/ranked.json'));N=json.load(open('/tmp/w/f/w/near100.json'));H=json.load(open('/tmp/w/cf/near.json'));A={}
for l in open('/tmp/w/f/guesses.txt'):
    p=l.split()
    if int(p[0]) in S:A[int(p[0])]=hv(float(p[1]),float(p[2]),S[int(p[0])]['lat'],S[int(p[0])]['lon'])
Q=L('/tmp/w/j/sc25_?.json');B=json.load(open('/tmp/w/gp/c/w/bestall.json'));P=L('/tmp/w/gp/c/w/p2L_*.json');M=L('/tmp/w/gp/c/w/monoL_*.json')
import subprocess
gps={};
for l in subprocess.run(['/tmp/w/cm/v/bin/python','rule6.py'],cwd='/tmp/w/gp',capture_output=True,text=True).stdout.splitlines():
    m=re.match(r'own (\d+) .*? gps ([\d.]+) compass (\d+)',l)
    if m:gps[int(m[1])]=(float(m[2]),int(m[3]))
AN={}
if os.path.exists('/tmp/w/ag/res2.json'):AN={int(k):v for k,v in json.load(open('/tmp/w/ag/res2.json')).items()}
rec=set((40,63,9,49,71,64,44,18,100,83,26,6,68,5));nog=set((5,6,26,40,44,49,64,68,83,63,100));r1=lambda x:'' if x is None else round(x,1)
C=[];assert sorted(R)==sorted(map(int,U))
for k in sorted(R):
    w,g,src,per,why=R[k];q=Q.get(f'p{100+k}-own',{});p=P.get(str(100+k),{});u=U[str(k)];r=p if 'apart' in p else {};f35=float(S[k].get('f35') or 0)
    dep=math.dist(r['loma']['xy'][:2],M[str(100+k)]['pool'][2]) if r and str(100+k) in M else None
    C.append({'photo':k,'shows':w,'group':G[g],'lens_35mm':f35 or '','gps_in_file':'yes','claude_first_guess_km':r1(A.get(k)),'gemini_first_guess_km':'' if not u else round(u[0][0],2),'gemini_first_chance_pct':u[0][1] if u else '','gemini_best_of_5_km':'' if not u else round(min(x[0] for x in u),2),
     'street_photos_within_100m':N[str(k)],'best_match_points_first_run':B.get(str(100+k),[''])[0],'best_match_points_closer_run':q.get('best_loma800',''),'sign_guard_points_closer_run':q.get('guard_loma800',''),'recognized_from_gps':'yes' if k in rec else ('closer run only' if k==75 else 'no'),'recognized_without_gps':'yes' if k in nog else 'no',
     'camera_points_loma':r['loma']['inl'] if r else '','camera_points_romav2':r['romav2']['inl'] if r else '','matchers_apart_m':r1(r.get('apart')),'random_halves_80pct_within_m':r1(r.get('s80')),'depth_check_apart_m':r1(dep),'moves_when_one_drive_left_out_m':('one drive decides' if q.get('drive_shift')==99 else r1(q.get('drive_shift'))),
     'camera_to_phone_gps_m':gps.get(k,('',''))[0],'camera_to_compass_deg':gps.get(k,('',''))[1],'exact_with_gps_street_photos':'yes' if g=='S' else 'no','exact_without_gps_street_photos':'yes' if k in(5,40,49) else 'no',
     'map_houses_within_80m':H[str(k)][0],'nearest_mapped_house_m':'' if H[str(k)][1] is None else H[str(k)][1],'sources_that_show_it':src,'person_could_match':per,'gemini_with_map':AN.get(k,{}).get('answer','not tried'),'gemini_with_map_off_from_phone_gps_m':AN.get(k,{}).get('off',''),'gemini_with_map_right':AN.get(k,{}).get('right',''),'gemini_with_map_start_off_m':AN.get(k,{}).get('start',''),'gemini_with_map_why':AN.get(k,{}).get('why',''),'gemini_with_map_tokens':AN.get(k,{}).get('tok',''),'gemini_with_map_minutes':AN.get(k,{}).get('mn',''),'reason_street_photos_stop':why})
o='/mnt/project-files/handoff-2026-12-28/evidence/photos-63.csv';w=csv.DictWriter(open(o,'w',newline=''),C[0].keys());w.writeheader();w.writerows(C)
K=L('/tmp/w/l/m63_?.json');BA=L('/tmp/w/h/w/ba_?.json');J=[]
for i in range(63):
    b=BA.get(str(i),{});v=K.get(str(i),{});l=b.get('loma',{});g=b.get('romav2',{});ok=bool(v) and v['apart']<=8 and v['to']<=12 and v['inl']>=25
    J.append(dict(photo=i+1,camera_error_loma_m=r1(l.get('err')),camera_error_romav2_m=r1(g.get('err')),points_loma=l.get('inl',''),points_romav2=g.get('inl',''),drives_loma=l.get('nseq',''),matchers_apart_m=r1(math.dist(l['xy'][:2],g['xy'][:2]) if l and g else None),depth_camera_error_m=r1(v.get('err')),depth_check_apart_m=r1(v.get('to')),sure_by_depth_rule='yes' if ok else 'no',why_not='' if ok else ('no camera from either matcher' if not l and not g else 'camera from one matcher only' if not l or not g else 'depth check gave no answer' if not v else ', '.join(x for x,t in(('fewer than 25 points',v['inl']<25),('matchers more than 8 m apart',v['apart']>8),('depth check more than 12 m away',v['to']>12)) if t))))
w=csv.DictWriter(open('/mnt/project-files/handoff-2026-12-28/evidence/cameras-63.csv','w',newline=''),J[0].keys());w.writeheader();w.writerows(J);json.dump(C,open('/tmp/w/why/c.json','w'))
import collections,statistics as st;print(collections.Counter(c['group'] for c in C),len(C),len(J),collections.Counter(j['why_not'] for j in J));e=sorted(j['camera_error_loma_m'] for j in J if j['sure_by_depth_rule']=='yes');print(len(e),st.median(e),e)
for g in G.values():print(g,[c['photo'] for c in C if c['group']==g],'houses within 80 m',sum(c['map_houses_within_80m']>0 for c in C if c['group']==g),'gemini<=.3km',sum(c['gemini_first_guess_km']!='' and c['gemini_first_guess_km']<=.4 for c in C if c['group']==g))
