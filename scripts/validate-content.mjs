import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

// Load the actual collection definition, removing only TypeScript and its JSON import.
export async function loadContent(){
 const photos=JSON.parse(await fs.readFile('src/data/photos.json','utf8'));
 const source=(await fs.readFile('src/data/collection.ts','utf8')).replace("import records from './photos.json';",`const records=${JSON.stringify(photos)};`);
 const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}
export async function validate(content){
 const errors=[];const ids=new Set();const placeIds=new Set(content.places.map(p=>p.id));
 for(const p of content.photos){
  if(ids.has(p.id))errors.push(`Duplicate photo id ${p.id}`);ids.add(p.id);
  if(!placeIds.has(p.place))errors.push(`Unknown place ${p.place} for ${p.id}`);
  if(!p.alt?.trim()||!p.title?.trim()||p.width<=0||p.height<=0)errors.push(`Incomplete photograph ${p.id}`);
  if(p.date&&!/^\d{4}-\d{2}-\d{2}$/.test(p.date))errors.push(`Invalid date ${p.id}`);
  for(const width of ['640','1280','2560']){
   const url=p.sources[width];
   if(!url||!url.startsWith('/media/photos/')||url.includes('..')){errors.push(`Invalid derivative ${p.id}/${width}`);continue;}
   try{await fs.access(`public${url}`);}catch{errors.push(`Missing derivative ${url}`);}
  }
 }
 const references=[content.editorial.hero,...content.editorial.chapters.flatMap(c=>c.images),...content.places.map(p=>p.cover)];
 for(const s of content.stories){
  references.push(s.cover,...(s.photoIds||[]),...(s.stages||[]).map(stage=>stage.photoId));
  if(s.kind==='comparison'&&s.photoIds?.length!==2)errors.push(`Comparison ${s.id} requires two photographs`);
  if(s.kind==='comparison'&&s.photoIds?.length===2){const [a,b]=s.photoIds.map(id=>content.photoById[id]);if(a&&b&&Math.abs(a.width/a.height-b.width/b.height)>.002)errors.push(`Comparison ${s.id} needs aligned images with the same aspect ratio`);}
  if(['stages','setup'].includes(s.kind)&&!s.stages?.length)errors.push(`Story ${s.id} has no stages`);
 }
 for(const id of references)if(!ids.has(id))errors.push(`Missing referenced photograph ${id}`);
 for(const c of content.editorial.chapters)if(!placeIds.has(c.place))errors.push(`Unknown editorial place ${c.place}`);
 for(const p of content.places)if(p.coordinates&&(Math.abs(p.coordinates[0])>180||Math.abs(p.coordinates[1])>90))errors.push(`Invalid coordinates for ${p.id}`);
 for(const n of content.studyCounts){try{await fs.access(`public${content.studySource(n)}`);}catch{errors.push(`Missing study average ${n}`);}}
 for(let n=1;n<=204;n++){try{await fs.access(`public/media/study/frame-${String(n).padStart(4,'0')}.webp`);}catch{errors.push(`Missing study frame ${n}`);}}
 return errors;
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){const content=await loadContent();const errors=await validate(content);if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}else console.log(`Validated ${content.photos.length} photographs, ${content.places.length} places, ${content.stories.length} stories and all study assets.`);}
