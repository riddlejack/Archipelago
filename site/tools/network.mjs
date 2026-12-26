// Fetches the depth network that lining up a photo uses: Depth Anything V2, small (Apache 2.0), 19 MB, checked against its known sum.
// The second one, which tells house, tree, water, road and sky apart, lies in this repository (nets/kinds.onnx, 10 MB: EfficientViT-B1 on ADE20K, Apache 2.0,
// its 150 answers added up to five) and is laid beside it, as does the third, which tells the lens and the tilt (nets/lens.onnx in two pieces, 33 MB: GeoCalib, Apache 2.0, as
// exported to ONNX by mprib/geocalib-fields-onnx, its weights packed to eight bits).
//   node tools/network.mjs DATA      puts them in DATA/lineup/
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const FROM = 'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_q4f16.onnx';
const SUM = 'eca72971aea64216d767c70c534160de53b5435b588d362bac6dbd5a73f9bf1e';
const to = join(process.argv[2] ?? 'data', 'lineup', 'near.onnx'), right = (b) => createHash('sha256').update(b).digest('hex') === SUM;
if (right(await readFile(to).catch(() => Buffer.alloc(0)))) console.log(`${to} is there`);
else {
  const got = await fetch(FROM);
  if (!got.ok) throw new Error(`${got.status} ${FROM}`);
  const bytes = Buffer.from(await got.arrayBuffer());
  if (!right(bytes)) throw new Error('not the file it should be');
  await mkdir(join(to, '..'), { recursive: true });
  await writeFile(to, bytes);
  console.log(`${to}, ${(bytes.length / 1e6).toFixed(1)} MB`);
}
for (const name of ['kinds.onnx', 'lens.onnx.0', 'lens.onnx.1']) await copyFile(fileURLToPath(new URL(`../nets/${name}`, import.meta.url)), join(to, '..', name));
