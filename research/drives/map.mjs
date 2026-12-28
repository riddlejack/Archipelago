// node map.mjs NAME LAT LON HALF : the map's building outlines in metres (x east, z south), with height or 0
import { writeFileSync } from 'node:fs'; const {survey,Frame}=await import('./survey-bundle.mjs');
const [n,a,o,h]=process.argv.slice(2),f=new Frame(+a,+o),H=+h+60,l=(await survey(f,'buildings',['building'],H,14,false,H)).filter(s=>s.kind===3);
writeFileSync(n+'.map.json',JSON.stringify(l.map(s=>({h:Number(s.props.height)||0,fl:Number(s.props.num_floors)||0,src:s.props['@geometry_source'],p:s.p.map(r=>Array.from(r))}))));console.log(n,l.length,'buildings');
