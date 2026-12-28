import json,urllib.request,math,sys
def near(lat,lon,r,limit=2000,extra=''):
    dy=r/111320;dx=dy/math.cos(math.radians(lat))
    u=f"https://graph.mapillary.com/images?fields=id,merge_cc,computed_geometry,geometry,computed_compass_angle,compass_angle,computed_rotation,computed_altitude,camera_parameters,camera_type,is_pano,captured_at,sequence,thumb_1024_url,width,height,creator&bbox={lon-dx},{lat-dy},{lon+dx},{lat+dy}&limit={limit}{extra}"
    for i in range(4):
        try:return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'photo-research/1.0'}),timeout=60).read())['data']
        except Exception as e: err=e
    print('fail',str(err)[:100],file=sys.stderr);return []
