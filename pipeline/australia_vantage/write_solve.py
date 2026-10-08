"""Writes solve.json from camera_final.json: the camera, the vantage in both datums and both slab frames, residuals, variants."""
import sys, os, json, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.argv = [sys.argv[0], "x.json", "k1"]
import solve3 as S3
from rays import *
S2 = S3.S2
cam = json.load(open("camera_final.json"))
E, N, U, yaw, pitch, roll, f, cx, cy, k1 = cam
g = S3.g; ga = load_dem("ga")
lat, lon = map(float, en_to_ll(E, N))
lat94, lon94 = lat + GDA94_FROM_2020[0], lon + GDA94_FROM_2020[1]
S2.FREE[:] = ["E", "N", "U", "yaw", "pitch", "roll", "f", "k1"]
fixed = dict(cx=cx, cy=cy, k1=k1)
p = [E, N, U, yaw, pitch, roll, f, k1]
import io, contextlib
buf = io.StringIO()
with contextlib.redirect_stdout(buf):
    S3.resid(p, fixed, verbose=True)
def slab(latc, lonc):
    x, z = ll_to_slab(lat94, lon94, latc, lonc); return [round(x, 1), round(z, 1)]
def dirn(u, v):
    d = ray_dirs(cam, [u], [v])[0]
    return [round(math.degrees(math.atan2(d[0], d[1])) % 360, 2), round(math.degrees(math.asin(d[2])), 2)]
variants = {}
for name, fn in [("tied k1 (Lightroom keeps frame corners)", "s3tie.json"), ("scrub 0 m", "s3veg0.json"), ("scrub 2 m", "s3veg2.json"),
                 ("principal point free", "s3pp.json"), ("principal point at image centre, k1 free", "s3B.json"),
                 ("principal point at image centre, no distortion (rejected: rms 11.7, horizon off 30-50 px)", "s3B0.json")]:
    c = json.load(open(fn)); la, lo = map(float, en_to_ll(c[0], c[1]))
    variants[name] = dict(lat=round(la, 6), lon=round(lo, 6), metres_from_final=round(math.hypot(c[0] - E, c[1] - N), 1),
                          eye_ahd=round(c[2], 2), yaw=round(c[3], 2), pitch=round(c[4], 2), roll=round(c[5], 2), f=round(c[6], 1), k1=round(c[9], 3), cx=c[7], cy=c[8])
out = {
    "$comment": "Twelve Apostles cover (australia-20260317-003), camera solved against VCDEM 2021 2.5 m (scripts in this folder: solve3.py on solve2.py, rays.py, cam.py, demlib.py). Pixels are the 3200 px rendition.",
    "vantage": {"lat_gda2020": round(lat, 6), "lon_gda2020": round(lon, 6), "lat_gda94": round(lat94, 6), "lon_gda94": round(lon94, 6),
                "eye_m_ahd": round(U, 2), "ground_m_ahd_vcdem": round(float(sample(g, lat, lon)), 2), "ground_m_ahd_ga5m": round(float(sample(ga, lat94, lon94)), 2),
                "eye_above_vcdem_ground_m": round(U - float(sample(g, lat, lon)), 2),
                "brink": "about 12 m back from the cliff's brink along the line of sight (ground 48 m falling to 38 m at 12 m, 17 m at 16 m)",
                "companion_gps": [-38.664, 143.10405], "metres_from_companion_gps": round(math.hypot(*[a - b for a, b in zip((E, N), map(float, ll_to_en(-38.664, 143.10405)))]), 1),
                "jack_phone_gps": [-38.6642694, 143.1038361], "metres_from_jack_phone_gps": round(math.hypot(*[a - b for a, b in zip((E, N), map(float, ll_to_en(-38.6642694, 143.1038361)))]), 1)},
    "camera": {"yaw_optical_axis_deg": round(yaw, 2), "pitch_optical_axis_deg": round(pitch, 2),
               "roll_deg": round(roll, 2), "roll_convention": "+ = the level horizon rises to the right in the published frame (includes Lightroom's crop rotation, CropAngle -1.339)",
               "image_centre_direction_deg": dirn(1600, 1066.5), "f_px_3200": round(f, 1), "k1": round(k1, 3),
               "distortion_model": "u = cx + f x (1 + k1 r^2), v = cy - f y (1 + k1 r^2), x, y, r = tan-plane coords in units of f",
               "principal_point_px_3200": [cx, cy], "principal_point_source": "frame centre carried through Lightroom's crop (CropLeft 0.145624, CropTop 0.118117, CropRight 0.956084, CropBottom 0.88815, CropAngle -1.339406); a free fit puts it at (1408, 1036)",
               "lightroom": "LensManualDistortionAmount +60, LensProfileEnable 0: a strong pincushion warp; with Lightroom keeping the frame corners fixed it predicts f = 4084 and k1 = 1.14, which the free fit reproduces (f 4085.5, k1 0.99)",
               "hfov_deg_through_pp": 38.6, "vfov_deg_through_pp": 27.7, "left_edge_bearing": dirn(0, cy)[0], "right_edge_bearing": dirn(3200, cy)[0],
               "top_edge_elev": dirn(cx, 0)[1], "bottom_edge_elev": dirn(cx, 2133)[1],
               "pinhole_note": "a pinhole renderer cannot match the photo's periphery (it is stretched up to ~15-20% at the right edge); pinhole equivalents at the centre: hfov 42.8, vfov 29.3 with f 4085"},
    "params_array": cam,
    "slab": {"near_520x380": {"centre": [-38.661903, 143.097768], "xz": slab(-38.661903, 143.097768), "inside": False},
             "coast_900x600": {"centre": [-38.66267, 143.09965], "xz": slab(-38.66267, 143.09965), "inside": True},
             "eye_y": round(U, 2), "heading_in_slab_note": "a bearing B points along (sin(B-40), -cos(B-40)) in (x, z)"},
    "residuals_px": buf.getvalue(),
    "observations": {"stacks": S2.OBS, "horizon": S2.HORIZON, "headland_skyline": S3.HEAD, "near_cliff_skyline_scrub_1m": S3.NEAR, "near_cliff_far_edge_v_u": S3.EDGE},
    "variants": variants,
}
json.dump(out, open("solve.json", "w"), indent=1, default=float)
print(json.dumps({k: out[k] for k in ("vantage", "slab")}, indent=1)); print(out["residuals_px"])
