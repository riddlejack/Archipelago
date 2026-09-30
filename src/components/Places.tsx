import { geoMercator, geoPath } from 'd3-geo';
import { useMemo } from 'react';
import land from '../data/land.json';
import { collection, filterPhotos, photoById, placeById, places } from '../data/collection';
import type { Navigate, Route } from '../lib/types';
import { PhotoImage } from './PhotoImage';
import { Photograph } from './Gallery';
import { Arrow } from './Icons';
import { NavLink } from './Layout';
export default function Places({route,navigate,open}:{route:Route;navigate:Navigate;open:(id:string)=>void}) {
 const selected=placeById[route.place]||places[0];
 const items=filterPhotos(selected.id);
 const {projection,path}=useMemo(()=>{
  const features=land.features.filter(f=>places.some(p=>p.country===f.properties.name));
  const geography={type:'FeatureCollection' as const,features} as unknown as GeoJSON.FeatureCollection;
  const projection=geoMercator().fitExtent([[35,25],[495,420]],geography);
  return {projection,path:geoPath(projection)(geography)};
 },[]);
 function select(id:string){navigate({place:id},{scroll:false});}
 return <main id="main" className="page places-page"><div className="page-heading"><h1>Places</h1><span className="heading-note">{collection.name} · {collection.period}</span></div><div className="atlas"><div className="atlas-map"><svg viewBox="0 0 530 470" role="group" aria-label="Regional map of photographed places"><path d={path||''} className="land"/><text x="237" y="240" className="map-country">{[...new Set(places.map(p=>p.country).filter(Boolean))].length===1?places[0].country.toUpperCase():''}</text>{places.filter(p=>p.coordinates).map(p=>{
 const xy=projection(p.coordinates!); if(!xy)return null;
 return <g key={p.id} className={`map-marker ${selected.id===p.id?'selected':''}`} onClick={()=>select(p.id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(p.id);}}} tabIndex={0} role="button" aria-label={`Show ${p.name} photographs`} aria-pressed={selected.id===p.id}><circle cx={xy[0]} cy={xy[1]} r="15" className="marker-hit"/><circle cx={xy[0]} cy={xy[1]} r={selected.id===p.id?6:4} className="marker-dot"/>{selected.id===p.id&&<circle cx={xy[0]} cy={xy[1]} r="12" className="marker-ring"/>}</g>;
 })}</svg><div className="map-key"><button className="map-selection" onClick={()=>document.getElementById('place-title')?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'})}>{selected.name} <span aria-hidden="true">↓</span></button><span><i/> Places photographed</span><p>Regional locations, not exact camera positions.</p></div></div><div className="place-list">{places.map((p,i)=><button key={p.id} onClick={()=>select(p.id)} aria-pressed={selected.id===p.id} className={`place-row ${selected.id===p.id?'active':''}`}><span className="place-number">0{i+1}</span><PhotoImage photo={photoById[p.cover]} sizes="180px" priority/><span className="place-description"><span className="place-name">{p.name}</span><span className="place-region">{p.region}{p.country?`, ${p.country}`:''}</span><span className="place-count">{filterPhotos(p.id).length} {filterPhotos(p.id).length===1?'photograph':'photographs'}</span></span><Arrow/></button>)}</div></div><section className="place-collection" aria-labelledby="place-title"><div className="chapter-heading"><div><h2 id="place-title">{selected.name}</h2><p>{selected.description}</p></div><NavLink navigate={navigate} to={{view:'photographs',mode:'index',place:selected.id}}>All {items.length} photographs <Arrow/></NavLink></div><div className="place-preview">{[photoById[selected.cover],...items.filter(p=>p.id!==selected.cover)].slice(0,2).map(p=><Photograph key={p.id} photo={p} open={open}/>)}</div></section></main>;
}
