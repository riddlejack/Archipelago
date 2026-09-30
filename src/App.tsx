import { lazy, Suspense, useEffect, useMemo, useRef } from 'react';
import { Header, Footer } from './components/Layout';
import { Gallery } from './components/Gallery';
const Places = lazy(()=>import('./components/Places'));
const Making = lazy(()=>import('./components/Making'));
import { Viewer } from './components/Viewer';
import { useRoute } from './lib/navigation';
import { editorial, filterPhotos, photoById, photos, places, stories } from './data/collection';
import type { Photo } from './lib/types';
export default function App(){
 const [route,navigate]=useRoute();
 const opened=useRef(false);
 const sequence=useMemo<Photo[]>(()=>{
  if(route.view==='places')return filterPhotos(route.place||places[0].id);
  if(route.view==='making'){const story=stories.find(s=>s.id===route.story);const ids=story?.photoIds||story?.stages?.map(s=>s.photoId);if(ids?.length)return ids.map(id=>photoById[id]);}
  if(route.view==='photographs'&&route.mode==='index')return filterPhotos(route.place,route.q);
  return [editorial.hero,...editorial.chapters.flatMap(c=>c.images)].map(id=>photoById[id]);
 },[route.view,route.place,route.mode,route.q,route.story]);
 function open(id:string){opened.current=true;navigate({photo:id});}
 function close(){if(opened.current){opened.current=false;window.history.back();}else navigate({photo:''},{replace:true});}
 useEffect(()=>{document.title=route.photo&&photoById[route.photo]?`${photoById[route.photo].title} — Jack Riddle`:`${route.view==='making'?'The making':route.view==='places'?'Places':'Photographs'} — Jack Riddle`;},[route.view,route.photo]);
 useEffect(()=>{if(route.photo&&!photos.some(p=>p.id===route.photo))navigate({photo:''},{replace:true});},[route.photo,navigate]);
 return <><Header route={route} navigate={navigate}/><Suspense fallback={<main id="main" className="page loading-page" aria-busy="true">Opening the collection…</main>}>{route.view==='photographs'?<Gallery route={route} navigate={navigate} open={open}/>:route.view==='places'?<Places route={route} navigate={navigate} open={open}/>:<Making route={route} navigate={navigate} open={open}/>}</Suspense><Footer navigate={navigate}/>{route.photo&&photoById[route.photo]&&<Viewer id={route.photo} sequence={sequence} onChange={photo=>navigate({photo},{replace:true})} onClose={close}/>}</>;
}
