# Which way was a photo taken, without street photos

For an uploaded photo that carries GPS and its lens. It gives the facing, tilt and roll, and says when it isn't sure. **Use it as the starting view that the visitor confirms or drags, not as proof.** It does not improve the position: that stays as good as the phone's GPS, about 5 m.

## Numbers
"Sure" means: the best facing beats any other by 0.15 or more, the leftover is at most 3.5 degrees, and it lies within 45 degrees of the compass in the file. The compass isn't used to find the facing.

| Photos | Sure | Within 5 degrees | Within 12 | Wrong |
|---|---|---|---|---|
| 127 new street photos taken with phones, 127 cities | 41 | 32 | 38 | 3 (12, 34 and 175 degrees off) |
| 63 earlier street photos, half of them used to set the cutoffs | 22 | 16 | 21 | 1 (16 off) |
| 59 phone photos with GPS and no exact spot | 13 | no truth to measure against | | with the outline drawn over the photo 9 fit, 2 look plausible, 2 can't be judged |

On the 41, the typical error is 1.7 degrees; the compass alone is typically 6.9 off on the same photos. Tilt is typically 1 degree off. The test photos started from the recorded position moved by about 5 m, as a phone would.

An earlier rule accepted a very clear lead (0.80) without a compass. It gave 6 more answers on the new photos and 2 were wrong, so it is gone. That choice, and treating 0 and negative compass values as "no compass", came after seeing the results. The error rate of the rule as it stands (3 of 41) therefore needs one more new set.

## Known failures
- A straight street looks alike both ways. That gave the 175 degree error in Seville, where the compass was turned by 180 degrees too, so it agreed. **Show the visitor the view turned round as the second choice.**
- Elevated roads and bridges: the ground model puts the camera on the street below.
- A compass that is far off refuses good answers (Vienna: the outline fits and street photos agree, but the compass is 90 degrees off). Ask the visitor there.
- Views with only trees, or a close wall: seldom sure.
- The survey can be older than the photo. Trees go first.

## Use
```python
from gather import gather            # needs this repository's `photocopy` package
from lineup import Models, lineup
m = Models(sky="skyseg.onnx", tilt="geocalib_fields.onnx", depth="metric3d-vit-small/model.onnx", classes="ade20k_semantic_eomt_large_512")
r = lineup(image, f35 / 35.3, gather(lat, lon, "FR"), compass=123.0, models=m)
```
`image` is upright (EXIF turn applied) and at most 1024 px on its long side. On four processor cores with another job running, one photo took 1 to 2 minutes, and gathering 1 to 10 seconds for the two places timed. No graphics card is needed. Packages: numpy, opencv, scipy, onnxruntime, torch, transformers.

Checked: `gather` gives the same data as the test did on two places, and `lineup` gives the same facing as the test within 1 to 5 degrees on five photos (5 on a mountain view), with the same verdict once the rule above is applied.

| Model | Where | License |
|---|---|---|
| Sky edge | huggingface.co/JianyuanWang/skyseg | MIT |
| Tilt | huggingface.co/mprib/geocalib-fields-onnx, a copy of GeoCalib | labeled Apache 2.0; two other copies of GeoCalib say CC BY 4.0, so credit the authors |
| Building, tree or land | huggingface.co/tue-mps/ade20k_semantic_eomt_large_512 | MIT |
| Wall distances | huggingface.co/onnx-community/metric3d-vit-small | labeled CC0; what it was trained on is not cleared |

Without wall distances the same cutoffs give 7 wrong of 36 instead of 6 of 48 (measured with the earlier rule), so keep them.

Laser helps where it exists (17 of the 63 phone photos). Buildings are mapped near 62 of the 63, but in 7 the photo shows nothing the map or a survey has.

