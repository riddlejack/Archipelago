import duckdb
c=duckdb.connect()
c.execute("""create table p as select id, xmin lon, ymin lat, "view:azimuth" az, "quality:horizontal_accuracy" acc, collection, "datetime" dt, license, "pers:interior_orientation".camera_model cam,"pers:interior_orientation".field_of_view fov, providers[2].name a2, providers[1].name a1, instance.name inst from (select *, bbox.xmin xmin, bbox.ymin ymin from 'rg/*.parquet')""")
print(c.execute("select fov=360 pano,inst,count(*),count(distinct collection) from p group by all order by 3 desc").fetchall())
c.execute("copy (select * from p where fov=360 and az is not null) to 'pano.parquet'")
print(c.execute("select round(lon,0) x, round(lat,0) y, inst, a1, a2, cam, min(acc), count(*) n, count(distinct collection) c, count(distinct (round(lon,3),round(lat,3))) cells from p where fov=360 group by all order by cells desc limit 60").df().to_string())
# thin the panoramas to one per ~25 m cell and per walk, tag with region
import duckdb,numpy as np,pandas as pd
c=duckdb.connect()
d=c.execute("select * from 'pano.parquet' where acc>0").df()
d['k']=(d.lat*4000).round().astype(int).astype(str)+'_'+(d.lon*4000*np.cos(np.radians(d.lat))).round().astype(int).astype(str)
d=d.sample(frac=1,random_state=1).drop_duplicates('k')
d['tx']=((d.lon+180)/360*2**14).astype(int); d['ty']=((0.5-np.log(np.tan(np.pi/4+np.radians(d.lat)/2))/(2*np.pi))*2**14).astype(int)
d.to_parquet('thin.parquet'); print(len(d), d.groupby(['tx','ty']).ngroups)
d['reg']=(d.lon.round(0)).astype(int).astype(str)+'_'+(d.lat.round(0)).astype(int).astype(str)
print(d.groupby('reg').agg(n=('id','size'),tiles=('tx',lambda s:len(set(zip(s,d.loc[s.index,'ty']))))).sort_values('n',ascending=False).head(40).to_string())
