import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { feature } from 'topojson-client';

// One-time, explicit import. Website content never depends on this external folder.
const source = process.argv[2] || '~/Desktop/Projects/jack-daniels-australia';
const manifest = JSON.parse(await fs.readFile(path.join(source, 'site/media/manifest.json')));
const alts = JSON.parse(await fs.readFile(path.join(source, 'site/data/photos-alt.json')));
await fs.mkdir('public/media/photos', { recursive: true });
await fs.mkdir('public/media/study', { recursive: true });
const titles = {
 'library-01':'A quiet corner', 'library-02':'Reading room, reflected', 'library-03':'The reading room', 'library-04':'The reading room, another finish', 'library-05':'A room within a room', 'library-06':'One reader', 'library-07':'At the tables',
 'apostles-01':'At the water’s edge', 'apostles-02':'A walk along the shore', 'apostles-03':'Twelve Apostles', 'apostles-04':'Stone and sea haze', 'apostles-05':'The shape of the coast', 'apostles-06':'Lines of surf', 'apostles-07':'Incoming tide', 'apostles-08':'Beyond the headland', 'apostles-09':'Along the coast', 'apostles-10':'Two stacks', 'apostles-11':'Through the scrub', 'apostles-12':'A passing wave · I', 'apostles-13':'A passing wave · II', 'apostles-14':'A passing wave · III', 'apostles-15':'A passing wave · IV', 'apostles-16':'Looking out', 'apostles-17':'Under the overhang', 'apostles-18':'The pink cove', 'apostles-19':'On the road', 'apostles-20':'The arch', 'apostles-21':'Into the gorge', 'apostles-22':'The last of the light',
 'mountains-01':'Water over stone', 'mountains-02':'Against the sky', 'mountains-03':'The long fall', 'mountains-04':'Between boulders', 'mountains-05':'In the spray', 'mountains-06':'Over the ledge', 'mountains-07':'Through the ferns', 'mountains-08':'Following the creek', 'mountains-09':'A forest in the mist', 'unplaced-01':'Traces in the sand'
};
const photos = [];
for (const p of manifest.photos) {
 const input = path.join(source, 'media-src/photos', `${p.id}.jpg`);
 const sources = {};
 for (const width of [640,1280,2560]) {
  const output = `/media/photos/${p.id}-${width}.webp`;
  await sharp(input).rotate().resize({ width, withoutEnlargement:true }).webp({quality:87, effort:4}).toFile(`public${output}`);
  sources[width] = output;
 }
 const rawAlt = typeof alts[p.id] === 'string' ? alts[p.id] : alts[p.id]?.alt;
 photos.push({ id:p.id, place:p.group, title:titles[p.id], alt: rawAlt || titles[p.id], width:p.w,height:p.h,color:p.color,sources, date:p.exif?.taken?.slice(0,10)||null,dateLabel:'March 2026', camera:p.exif ? {model:p.exif.camera, shutter:p.exif.shutter,aperture:p.exif.aperture,focal:p.exif.focal,iso:p.exif.iso}:null });
}
// Correct inherited captions that overstated the historical relationship to a stack.
photos.find(p=>p.id==='mountains-01').alt = 'Water cascades over broad tiers of dark rock into a pool, surrounded by green ferns.';
photos.find(p=>p.id==='apostles-20').alt = 'White surf flows around a limestone arch beneath the cliffs on the Australian coast.';
for(let n=1;n<=204;n++) {
 const id=String(n).padStart(4,'0');
 await sharp(path.join(source,`site/media/stack/s/${id}.jpg`)).webp({quality:83}).toFile(`public/media/study/frame-${id}.webp`);
}
await sharp(path.join(source,'site/media/stack/f/0001.jpg')).webp({quality:88}).toFile('public/media/study/mean-1.webp');
for(const n of [2,4,8,16,32,64,128,204]) {
 await sharp(path.join(source,`site/media/stack/mean-${n}.jpg`)).webp({quality:88}).toFile(`public/media/study/mean-${n}.webp`);
}
await fs.writeFile('src/data/photos.json',JSON.stringify(photos,null,2)+'\n');
const world=JSON.parse(await fs.readFile('node_modules/world-atlas/countries-110m.json'));
await fs.writeFile('src/data/land.json',JSON.stringify(feature(world,world.objects.countries)));
console.log(`Imported ${photos.length} photographs, 204 study frames and 8 computed averages. Originals unchanged.`);
