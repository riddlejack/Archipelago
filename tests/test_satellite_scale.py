"""The satellite's picture ends at a reflectance of a quarter, and what is brighter is told by its bands."""
import numpy as np

from photocopy import surface
from photocopy.sources import imagery


def test_one_scale():
    assert surface.FULL == imagery.FULL == .2505


def test_line_and_scale_agree():
    a, b = imagery.LINE  # the picture's number is a * DN + b, and DN is ten thousandths of reflectance
    assert abs((255 - b) / a / 1e4 - imagery.FULL) < .001
