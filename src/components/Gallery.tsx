import { useEffect, useState } from 'react';
import { collection, editorial, filterPhotos, photoById, photos, placeById, places } from '../data/collection';
import type { Navigate, Photo, Route } from '../lib/types';
import { PhotoImage } from './PhotoImage';
import { NavLink } from './Layout';
import { Arrow, Search } from './Icons';
export function Photograph({photo,index,open,priority=false,caption='title'}:{photo:Photo;index?:number;open:(id:string)=>void;priority?:boolean;caption?:'place'|'title'}){
 return <figure className="photograph"><button className="photo-button" onClick={()=>open(photo.id)} aria-label={`Open ${photo.title}`}><PhotoImage photo={photo} priority={priority}/><span className="photo-open" aria-hidden="true">View photograph <Arrow/></span></button><figcaption><span>{index!==undefined&&<span className="caption-number">{String(index).padStart(2,'0')} <span aria-hidden="true">—</span> </span>}{caption==='place'?placeById[photo.place].name:photo.title}</span><span>{caption==='place'?`${placeById[photo.place].region}${placeById[photo.place].country?', '+placeById[photo.place].country:''} · `:''}{photo.dateLabel}</span></figcaption></figure>;
}
export function Gallery({route,navigate,open}:{route:Route;navigate:Navigate;open:(id:string)=>void}){
 const [query,setQuery]=useState(route.q);
 useEffect(()=>setQuery(route.q),[route.q]);
 const filtered=filterPhotos(route.place,route.q);
 return <main id="main" className="page gallery-page"><div className="page-heading"><h1>Photographs</h1><div className="view-tabs" aria-label="Gallery view">{(['selected','index'] as const).map(mode=><NavLink key={mode} navigate={navigate} route={route} to={{mode,place:'',q:''}} aria-current={route.mode===mode?'page':undefined}>{mode==='selected'?'Selected':'Index'}{mode==='index'&&<span className="tab-count">{photos.length}</span>}</NavLink>)}</div></div>
 {route.mode==='selected'?<>
 <Photograph photo={photoById[editorial.hero]} index={1} caption="place" open={open} priority/>
 <div className="collection-intro"><p>{collection.intro}</p><span>{collection.name} · {collection.period}</span></div>
 {editorial.chapters.map((chapter,i)=><section className={`chapter chapter-${i}`} key={chapter.place} aria-labelledby={`chapter-${i}`}><div className="chapter-heading"><div><h2 id={`chapter-${i}`}>{chapter.title}</h2><p>{chapter.text}</p></div><NavLink navigate={navigate} to={{view:'photographs',mode:'index',place:chapter.place}}>View collection <Arrow/></NavLink></div><div className="editorial-grid">{chapter.images.map((id,j)=><div className={`editorial-photo editorial-photo-${j}`} key={id}><Photograph photo={photoById[id]} open={open}/></div>)}</div></section>)}
 <section className="making-invitation"><div><span className="small-label">Behind the photographs</span><h2>A closer look.</h2><p>Four wave frames, two finishes of a reading room, and a study of water in motion.</p><NavLink navigate={navigate} to={{view:'making'}}>Explore the studies <Arrow/></NavLink></div><NavLink navigate={navigate} to={{view:'making',story:'frames'}} className="invitation-frames" aria-current={undefined}><PhotoImage photo={photoById['apostles-12']} sizes="(max-width:680px) 90vw, 40vw"/><PhotoImage photo={photoById['apostles-15']} sizes="(max-width:680px) 90vw, 40vw"/></NavLink></section>
 </>:<><div className="index-toolbar"><div className="place-filters" aria-label="Filter by place"><button className={!route.place?'active':''} onClick={()=>navigate({place:''})}>All places</button>{places.map(p=><button key={p.id} className={route.place===p.id?'active':''} onClick={()=>navigate({place:p.id})}>{p.id==='unplaced'?'Elsewhere':p.name}</button>)}</div><form className="search-field" role="search" onSubmit={e=>{e.preventDefault();navigate({q:query},{replace:true});}}><Search/><input aria-label="Search photographs" type="search" placeholder="Find a photograph" value={query} onChange={e=>{setQuery(e.target.value);navigate({q:e.target.value},{replace:true});}}/></form></div><div className="index-summary" aria-live="polite"><span>{filtered.length} {filtered.length===1?'photograph':'photographs'}{route.place&&placeById[route.place]?` · ${placeById[route.place].name}`:''}</span>{(route.place||route.q)&&<button onClick={()=>{setQuery('');navigate({place:'',q:''});}}>Clear filters</button>}</div>
 {filtered.length?<div className="index-grid">{filtered.map((p,i)=><Photograph key={p.id} photo={p} open={open} priority={i<4}/>)}</div>:<div className="empty-state"><h2>No photographs here yet.</h2><p>Try a different word or explore all places.</p><button onClick={()=>{setQuery('');navigate({place:'',q:''});}}>Show all photographs <Arrow/></button></div>}
 </>}
 </main>;
}
