import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import sharp from 'sharp';
import exifr from 'exifr';

const input=process.argv[2];
if(!input)throw new Error('Usage: npm run import:photos -- /absolute/path/selection.json [--replace]');
const file=path.resolve(input);
const entries=JSON.parse(await fs.readFile(file,'utf8'));
if(!Array.isArray(entries)||!entries.length)throw new Error('Selection must be a nonempty array.');
const current=JSON.parse(await fs.readFile('src/data/photos.json','utf8'));
const ids=new Set();
for(const p of entries){
 if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.id)||!p.title||!p.alt||!p.place||!p.file)throw new Error('Each photo needs a lowercase hyphenated id, title, alt, place, and source file.');
 if(ids.has(p.id))throw new Error(`Duplicate photo id: ${p.id}`);ids.add(p.id);
 if(current.some(c=>c.id===p.id)&&!process.argv.includes('--replace'))throw new Error(`${p.id} already exists. Use --replace explicitly to replace its exports.`);
 const source=path.resolve(path.dirname(file),p.file);await fs.access(source);
 if(!/\.(jpg|jpeg|png|webp|tif|tiff)$/i.test(source))throw new Error(`Export ${p.id} from Lightroom as JPEG or TIFF first. RAW files are not silently reinterpreted.`);
}
const staging=await fs.mkdtemp(path.join(os.tmpdir(),'photography-import-'));
const additions=[];
try{
 for(const p of entries){
  const source=path.resolve(path.dirname(file),p.file);
  const exif=await exifr.parse(source,{pick:['DateTimeOriginal','Make','Model','ExposureTime','FNumber','FocalLength','ISO'],reviveValues:false}).catch(()=>null)||{};
  const {data,info}=await sharp(source).rotate().toColourspace('srgb').raw().toBuffer({resolveWithObject:true});
  const image=()=>sharp(data,{raw:{width:info.width,height:info.height,channels:info.channels}});
  const sources={};
  for(const width of [640,1280,2560]){
   const filename=`${p.id}-${width}.webp`;
   await image().resize({width,withoutEnlargement:true}).webp({quality:87}).toFile(path.join(staging,filename));
   sources[width]=`/media/photos/${filename}`;
  }
  const capture=typeof exif.DateTimeOriginal==='string'?exif.DateTimeOriginal.match(/^(\d{4}):(\d{2}):(\d{2})/):null;
  const date=p.date??(capture?`${capture[1]}-${capture[2]}-${capture[3]}`:null);
  const stats=await image().stats();
  const color='#'+[stats.dominant.r,stats.dominant.g,stats.dominant.b].map(c=>c.toString(16).padStart(2,'0')).join('');
  const exposure=exif.ExposureTime;
  const camera=p.camera??(exif.Model?{model:exif.Model,shutter:exposure?(exposure<1?`1/${Math.round(1/exposure)}`:String(exposure)):'—',aperture:exif.FNumber?`f/${exif.FNumber}`:'—',focal:exif.FocalLength?`${exif.FocalLength} mm`:'—',iso:String(exif.ISO||'—')}:null);
  additions.push({id:p.id,place:p.place,title:p.title,alt:p.alt,width:info.width,height:info.height,color,sources,date,dateLabel:p.dateLabel||(date?new Date(date+'T12:00:00Z').toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'}):'Date unknown'),camera});
 }
 await fs.mkdir('public/media/photos',{recursive:true});
 for(const p of additions)for(const url of Object.values(p.sources))await fs.copyFile(path.join(staging,path.basename(url)),`public${url}`);
 const updated=current.filter(p=>!ids.has(p.id)).concat(additions);
 await fs.writeFile('src/data/photos.json',JSON.stringify(updated,null,2)+'\n');
 console.log(`Imported ${additions.length} photographs. Source originals unchanged. Assign their places and editorial positions in src/data/collection.ts, then run npm run check:content.`);
}finally{await fs.rm(staging,{recursive:true,force:true});}
