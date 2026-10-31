"""Shared helpers for the Twelve Apostles vantage solve: DEM grids (north-up lon/lat), a local metric frame.

Grids:
  ga     the island's GA 5 m LiDAR crop (GDA94, EPSG:4283), pipeline/terrain_cache/islands/australia/dem.tif,
         exported here as dem.bin; bare earth, sea coded 0.
  vcdem  VCDEM 2021 2.5 m (Victorian Coastal DEM, LiDAR + bathymetry, 'noblend'), warped by gdalwarp from MGA54
         (EPSG:7854) to GDA2020 lon/lat (EPSG:7844) as vcdem_ll.bin; nodata -9999.
Lat/lon below are in each grid's own datum; GDA2020 = GDA94 + (1.47 m north, 0.54 m east) here."""
import math, os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
GDA94_FROM_2020 = (-0.0000133, -0.0000062)  # (dlat, dlon) to add to a GDA2020 lat/lon to get GDA94 (gdaltransform)

class Grid:
    def __init__(self, path, lon0, lat0, dlon, dlat, ncol, nrow, nodata=None, datum="GDA94"):
        self.a = np.fromfile(path, dtype="<f4").reshape(nrow, ncol).astype(np.float64)
        if nodata is not None:
            self.valid = self.a > nodata + 1
            self.a[~self.valid] = np.nan
        else:
            self.valid = np.ones_like(self.a, bool)
        self.lon0, self.lat0, self.dlon, self.dlat, self.ncol, self.nrow, self.datum = lon0, lat0, dlon, dlat, ncol, nrow, datum

    def centres(self):
        return (self.lat0 - (np.arange(self.nrow) + 0.5) * self.dlat, self.lon0 + (np.arange(self.ncol) + 0.5) * self.dlon)

    def inside(self, lat, lon):
        return ((lon > self.lon0 + self.dlon) & (lon < self.lon0 + (self.ncol - 1) * self.dlon)
                & (lat < self.lat0 - self.dlat) & (lat > self.lat0 - (self.nrow - 1) * self.dlat))

def load_dem(name="ga"):
    if name == "ga":
        return Grid(os.path.join(HERE, "dem.bin"), 143.087, -38.657, 0.000057471264368, 0.000045112781955, 435, 399, datum="GDA94")
    if name == "vcdem":
        return Grid(os.path.join(HERE, "vcdem_ll.bin"), 143.068, -38.65, 2.87356e-05, 2.25564e-05, 2053, 1951, nodata=-9999, datum="GDA2020")
    if name == "vcdem_blend":
        return Grid(os.path.join(HERE, "vcdem_blend_ll.bin"), 143.068, -38.65, 2.87356e-05, 2.25564e-05, 2053, 1951, nodata=-9999, datum="GDA2020")
    raise ValueError(name)

# local tangent frame about a reference point (east, north metres); equirectangular is fine over 3 km
REF_LAT, REF_LON = -38.664, 143.104
M_LAT = 111132.954 - 559.822 * math.cos(2 * math.radians(REF_LAT)) + 1.175 * math.cos(4 * math.radians(REF_LAT))
M_LON = math.pi / 180 * 6378137.0 * math.cos(math.radians(REF_LAT)) / math.sqrt(1 - 0.00669438 * math.sin(math.radians(REF_LAT)) ** 2)

def ll_to_en(lat, lon):
    return (np.asarray(lon) - REF_LON) * M_LON, (np.asarray(lat) - REF_LAT) * M_LAT

def en_to_ll(e, n):
    return REF_LAT + np.asarray(n) / M_LAT, REF_LON + np.asarray(e) / M_LON

def sample(g, lat, lon, fill=0.0):
    """bilinear sample at lat/lon (cell centres); outside the grid or on nodata: fill"""
    a = g.a
    c = (np.asarray(lon, dtype=float) - g.lon0) / g.dlon - 0.5
    r = (g.lat0 - np.asarray(lat, dtype=float)) / g.dlat - 0.5
    c0 = np.clip(np.floor(c).astype(int), 0, g.ncol - 2); r0 = np.clip(np.floor(r).astype(int), 0, g.nrow - 2)
    fc = np.clip(c - c0, 0, 1); fr = np.clip(r - r0, 0, 1)
    v = (a[r0, c0] * (1 - fc) * (1 - fr) + a[r0, c0 + 1] * fc * (1 - fr)
         + a[r0 + 1, c0] * (1 - fc) * fr + a[r0 + 1, c0 + 1] * fc * fr)
    ins = (c >= 0) & (c <= g.ncol - 1) & (r >= 0) & (r <= g.nrow - 1)
    return np.where(ins & np.isfinite(v), v, fill)

# the island's slab frame (pipeline/island_heights.py bake): m_lat 110950, m_lon 111320 cos(lat_c); lat/lon in GDA94
def ll_to_slab(lat, lon, lat_c, lon_c, up_bearing=40.0):
    m_lat = 110950.0
    m_lon = 111320.0 * math.cos(math.radians(lat_c))
    e = (lon - lon_c) * m_lon
    n = (lat - lat_c) * m_lat
    b = math.radians(up_bearing)
    return e * math.cos(b) - n * math.sin(b), -e * math.sin(b) - n * math.cos(b)

def slab_to_ll(x, z, lat_c, lon_c, up_bearing=40.0):
    m_lat = 110950.0
    m_lon = 111320.0 * math.cos(math.radians(lat_c))
    b = math.radians(up_bearing)
    e = x * math.cos(b) - z * math.sin(b)
    n = -x * math.sin(b) - z * math.cos(b)
    return lat_c + n / m_lat, lon_c + e / m_lon
