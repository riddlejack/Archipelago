import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import sharp from 'sharp';
import {loadContent,validate} from './validate-content.mjs';
const content=await loadContent();
test('all published records and narrative references resolve to real local assets',async()=>{assert.deepEqual(await validate(content),[]);});
test('bad references and source paths are caught before replacing a collection',async()=>{
 const broken={...content,editorial:{...content.editorial,hero:'missing-photo'},photos:content.photos.map((p,i)=>i? p:{...p,place:'missing-place',sources:{...p.sources,640:'/private/original.nef'}})};
 const errors=await validate(broken);assert(errors.some(e=>e.includes('missing-photo')));assert(errors.some(e=>e.includes('missing-place')));assert(errors.some(e=>e.includes('Invalid derivative')));
});
test('all derivatives preserve the supplied compositions and carry no private EXIF',async()=>{
 for(const p of content.photos)for(const [width,url] of Object.entries(p.sources)){
  const meta=await sharp(`public${url}`).metadata();assert.equal(meta.format,'webp');assert(meta.width<=Number(width));assert(Math.abs(meta.width/meta.height-p.width/p.height)<.01,`${p.id}: altered composition`);assert.equal(meta.exif,undefined);assert.equal(meta.xmp,undefined);
 }
});
test('the index supports source-group filtering, titles, regions, and empty searches',()=>{
 assert.equal(content.filterPhotos('library').length,7);assert.equal(content.filterPhotos('','melbourne').length,7);assert.equal(content.filterPhotos('apostles','reading').length,0);assert.equal(content.filterPhotos('','  mist  ').length,2);assert.equal(content.filterPhotos('').length,content.photos.length);
});
test('public assets contain no source originals, research records, or generated concepts',async()=>{
 const paths=await fs.readdir('public',{recursive:true});assert(!paths.some(p=>/\.(nef|psd|tif|xmp|csv|md|png)$/i.test(p)));assert(!paths.some(p=>/research|originals|references/.test(p)));
});
test('the Lightroom-export importer creates portable images and refuses an accidental replacement',async()=>{
 const {execFile}=await import('node:child_process');const {promisify}=await import('node:util');const {default:os}=await import('node:os');const {default:path}=await import('node:path');
 const run=promisify(execFile);const dir=await fs.mkdtemp(path.join(os.tmpdir(),'photo-import-test-'));
 try{
  await fs.mkdir(path.join(dir,'src/data'),{recursive:true});await fs.writeFile(path.join(dir,'src/data/photos.json'),'[]');
  await sharp('public/media/photos/library-03-640.webp').jpeg().toFile(path.join(dir,'export.jpg'));
  await fs.writeFile(path.join(dir,'selection.json'),JSON.stringify([{id:'test-import',file:'export.jpg',title:'Import test',alt:'A reading room',place:'library',date:'2026-03-16'}]));
  const script=path.resolve('scripts/import-photos.mjs');await run(process.execPath,[script,path.join(dir,'selection.json')],{cwd:dir});
  const result=JSON.parse(await fs.readFile(path.join(dir,'src/data/photos.json')));
  assert.equal(result.length,1);assert.equal(result[0].dateLabel,'March 2026');assert.equal(result[0].width,640);assert.equal(result[0].camera,null);assert.equal(result[0].sources['2560'],'/media/photos/test-import-2560.webp');
  const derivative=await sharp(path.join(dir,'public/media/photos/test-import-2560.webp')).metadata();assert.equal(derivative.width,640);assert.equal(derivative.exif,undefined);
  await assert.rejects(()=>run(process.execPath,[script,path.join(dir,'selection.json')],{cwd:dir}),/already exists/);
  await fs.access(path.join(dir,'export.jpg'));
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
