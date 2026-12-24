"""EXIF extraction through exiftool, one batch call per run.

exiftool is required. There is no silent fallback: if it is missing the run
stops and says how to install it (brew install exiftool).

The camera serial is read for camera identity only (the near-duplicate key, and
telling bodies of one model apart). Nikon writes it only in its maker notes
(group `Nikon` under -G1) in its NEFs and in-camera JPEGs, so that group is
read too. No stage writes the serial to content.json, review.csv or a page, and
renditions carry no metadata at all (renditions.py).
"""

import json
import shutil
import subprocess
import tempfile
from pathlib import Path

TAGS = [
    "DateTimeOriginal",
    "SubSecTimeOriginal",
    "OffsetTimeOriginal",
    "Make",
    "Model",
    "SerialNumber",
    "LensModel",
    "ExposureTime",
    "FNumber",
    "ISO",
    "FocalLength",
    "FocalLengthIn35mmFormat",
    "Composite:GPSLatitude",
    "Composite:GPSLongitude",
    "GPSDateStamp",
    "GPSTimeStamp",
    "GPSImgDirection",
    "Orientation",
]

# First group that has the tag wins. Composite GPS values are signed decimals under -n.
PREFERENCE = {
    "dto": ["ExifIFD:DateTimeOriginal", "XMP-exif:DateTimeOriginal"],
    "subsec": ["ExifIFD:SubSecTimeOriginal"],
    "offset": ["ExifIFD:OffsetTimeOriginal", "XMP-exif:OffsetTimeOriginal"],
    "make": ["IFD0:Make"],
    "model": ["IFD0:Model"],
    "serial": ["ExifIFD:SerialNumber", "MakerNotes:SerialNumber", "XMP-aux:SerialNumber", "Nikon:SerialNumber"],
    "lens": ["ExifIFD:LensModel", "XMP-aux:Lens"],
    "exposure_time": ["ExifIFD:ExposureTime"],
    "fnumber": ["ExifIFD:FNumber"],
    "iso": ["ExifIFD:ISO"],
    "focal": ["ExifIFD:FocalLength"],
    "focal35": ["ExifIFD:FocalLengthIn35mmFormat"],
    "gps_lat": ["Composite:GPSLatitude"],
    "gps_lon": ["Composite:GPSLongitude"],
    "gps_datestamp": ["GPS:GPSDateStamp"],
    "gps_timestamp": ["GPS:GPSTimeStamp"],
    "gps_direction": ["GPS:GPSImgDirection"],
    "orientation": ["IFD0:Orientation"],
}


class ExiftoolMissing(Exception):
    pass


def exiftool_version() -> str:
    exe = shutil.which("exiftool")
    if not exe:
        raise ExiftoolMissing(
            "exiftool is not on PATH. Install it with `brew install exiftool` and re-run."
        )
    out = subprocess.run([exe, "-ver"], capture_output=True, text=True, check=True)
    return out.stdout.strip()


def read_batch(paths: list) -> dict:
    """Return {absolute path string: raw exiftool record with group-prefixed keys}."""
    if not paths:
        return {}
    exe = shutil.which("exiftool")
    if not exe:
        raise ExiftoolMissing("exiftool is not on PATH. Install it with `brew install exiftool`.")
    with tempfile.NamedTemporaryFile("w", suffix=".args", delete=False, encoding="utf-8") as f:
        for p in paths:
            f.write(str(p) + "\n")
        argfile = f.name
    try:
        cmd = [exe, "-j", "-n", "-G1", "-charset", "filename=utf8", "-api", "largefilesupport=1"]
        cmd += ["-" + t for t in TAGS]
        cmd += ["-@", argfile]
        proc = subprocess.run(cmd, capture_output=True, text=True)
    finally:
        Path(argfile).unlink(missing_ok=True)
    if not proc.stdout.strip():
        raise RuntimeError(f"exiftool produced no output (exit {proc.returncode}): {proc.stderr.strip()}")
    records = json.loads(proc.stdout)
    by_path = {}
    for rec in records:
        by_path[str(Path(rec["SourceFile"]).resolve())] = rec
    return by_path


def _pick(rec: dict, keys: list):
    for k in keys:
        if k in rec and rec[k] not in ("", None):
            return rec[k]
    return None


def normalise(rec: dict) -> dict:
    out = {name: _pick(rec, keys) for name, keys in PREFERENCE.items()}
    for k in ("dto", "subsec", "offset", "gps_datestamp", "gps_timestamp"):
        if out[k] is not None:
            out[k] = str(out[k])
    out["error"] = rec.get("ExifTool:Error")
    return out
