# Code from elsewhere

## slop-newyork

https://github.com/mrdoob/slop-newyork. Adapted from it: the people's
walk and ways of standing (`src/person-gait.ts`), body profiles (`src/person-body.ts`) and painted clothes and faces (`src/person-look.ts`).

MIT License

Copyright (c) 2026 Mr.doob

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## ONNX Runtime Web

https://github.com/microsoft/onnxruntime, an npm package (`onnxruntime-web`), used by `src/lineup/net.ts` to run the depth network. MIT License, Copyright (c) Microsoft Corporation.

## Depth Anything V2 (small)

https://github.com/DepthAnything/Depth-Anything-V2 (Yang et al. 2024), Apache License 2.0, in the form https://huggingface.co/onnx-community/depth-anything-v2-small
made of it. Not in this repository: `site/tools/network.mjs` fetches it.

## EfficientViT-B1, segmentation (ADE20K)

https://github.com/mit-han-lab/efficientvit (Cai et al. 2023), Apache License 2.0, weights from https://huggingface.co/han-cai/efficientvit-seg (`efficientvit_seg_b1_ade20k.pt`).
Changed: turned into ONNX, its 150 answers added up to five (sky, houses, trees and hills, road and grass, water), its numbers kept in 16 bits. In this repository as `site/nets/kinds.onnx`.

## GeoCalib, lens and tilt of a photo

https://github.com/cvg/GeoCalib (Veicht, Sarlin, Lindenberger, Pollefeys 2024, ETH Zurich), Apache License 2.0, as turned into ONNX by https://huggingface.co/mprib/geocalib-fields-onnx.
Changed: its numbers packed to eight bits. In this repository in two pieces as `site/nets/lens.onnx.0` and `site/nets/lens.onnx.1`.
