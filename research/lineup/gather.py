"""What stands around a spot, in the layout lineup() reads. Uses the sources of the pipeline's `photocopy` package.

    from gather import gather
    around = gather(48.8584, 2.2945, "FR")      # country only for the national laser surveys; None: map and terrain only
"""
import json
import numpy as np, shapely
from photocopy.geo import Frame
from photocopy.raster import Grid
from photocopy.sources import lidar, sheets, overture, heights, dem, mapterhorn


def gather(lat, lon, country=None, index=None, log=lambda *a: None):
    f, g, z = Frame(lat, lon), Grid(400, 800), {}

    def attempt(name, get):                                         # one source being down must not cost the others
        try:
            return get()
        except Exception as e:
            log(name, repr(e)[:80])
    found = attempt("buildings", lambda: overture.query("building", f, 250, index or overture.index(log=log))) or []
    z["bld"] = json.dumps([(shapely.to_geojson(b.geom), b.props.get("height"), b.props.get("num_floors")) for b in found if not b.props.get("is_underground")])
    a = attempt("ground", lambda: mapterhorn.elevation(f, g)[0])
    z["ground"] = (np.zeros((g.n, g.n)) if a is None else a).astype("f4")
    for name, half, cell in (("mid", 4000, 20), ("far", 40000, 150)):
        G = Grid(half, 2 * half // cell); a = attempt(name, lambda: dem.terrarium(f, G))
        z[name] = (np.zeros((G.n, G.n)) if a is None else a).astype("f4")
    if country == "US":
        for s in (attempt("surveys", lambda: lidar.surveys(f)) or [])[:3]:
            r = attempt(s.name, lambda: lidar.rasterise(lidar.fetch(s, f, g.half, 1.), g))
            if r is not None:
                z["ls"], z["lg"] = r.surface.astype("f4"), r.ground.astype("f4")
                break
    elif country:
        r = attempt("survey", lambda: sheets.scan(f, [g], country))
        if r and r[1][0] is not None:
            z["ls"], z["lg"] = r[1][0].surface.astype("f4"), r[1][0].ground.astype("f4")
    if "ls" not in z:
        h = attempt("heights", lambda: heights.read(f, g))           # Google's 2.5D building heights, where a survey is missing
        if h is not None:
            z["ht"], z["hs"] = h.tall.astype("f4"), h.sure.astype("f4")
    return z
