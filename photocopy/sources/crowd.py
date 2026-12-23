"""How many people live round a place: Meta's and Columbia University's High Resolution Settlement Layer, a census spread over the houses
that satellites see, 30 m at a time (open data on AWS). Not every country is in it."""

from __future__ import annotations

import re

import numpy as np

from .. import net
from ..geo import Frame
from ..raster import Grid
from .dem import read_cog

HOST = "https://dataforgood-fb-data.s3.amazonaws.com/hrsl-cogs/hrsl_general/"
CREDIT = ("Population: High Resolution Settlement Layer, Meta and CIESIN Columbia University (CC BY 4.0), source imagery © 2016 DigitalGlobe", "https://registry.opendata.aws/dataforgood-fb-hrsl/")
STEP, WEST, NORTH = 1 / 3600, -180.00041666666667, 71.330694444444433


def _files(frame: Frame, half: float) -> list[str]:
    w, s, e, n = frame.bbox(half)
    out = []
    for name, x, y, wide, tall in re.findall(r'<SourceFilename relativeToVRT="1">([^<]+)<.*?<DstRect xOff="([\d.]+)" yOff="([\d.]+)" xSize="([\d.]+)" ySize="([\d.]+)"',
                                             net.get(HOST + "hrsl_general-latest.vrt").decode(), re.S):
        x0, y1 = WEST + float(x) * STEP, NORTH - float(y) * STEP
        if x0 < e and x0 + float(wide) * STEP > w and y1 > s and y1 - float(tall) * STEP < n:
            out.append(HOST + name)
    return out


def per_km2(frame: Frame, half: float) -> np.ndarray | None:
    """People to the square kilometre in cells of 30 m, `half` metres each way. None where the layer has no census or cannot be reached."""
    g = Grid(half, int(2 * half / 30))
    try:
        files = _files(frame, half)
        a = read_cog(files, frame, g, bands=(1,), nodata=np.nan, resampling="nearest") if files else None
    except net.Unavailable:
        return None
    if a is None:
        return None
    # each number is the people in a cell a second of arc wide
    cell = (30.92 * 30.92 * np.cos(np.radians(frame.lat))) / 1e6
    return np.nan_to_num(np.asarray(a)[0]) / cell
