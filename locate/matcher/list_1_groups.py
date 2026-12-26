import duckdb,time
c=duckdb.connect(); c.execute("load httpfs; set enable_progress_bar=false; set threads=16")
P="read_parquet('https://api.panoramax.xyz/data/geoparquet/panoramax.parquet', file_row_number=true)"
t=time.time()
c.execute(f"""create table g as select file_row_number//122880 rg, instance.name inst, license, "pers:interior_orientation".field_of_view=360 pano,
 count(*) n, count(*) filter ("quality:horizontal_accuracy"<=0.1) a01, count(*) filter ("quality:horizontal_accuracy"<=0.5) a05, count(*) filter ("quality:horizontal_accuracy"<=1.0) a1 from {P} group by all""")
c.execute("copy g to 'g.parquet'")
print(time.time()-t)
print(c.execute("select inst,license,pano,sum(n),sum(a01),sum(a05),sum(a1),count(distinct rg) filter (a05>0) from g group by all order by 6 desc limit 40").df().to_string())
