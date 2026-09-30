import { useCallback, useEffect, useState } from 'react';
import type { Route, Navigate } from './types';
export const defaults:Route = {view:'photographs',mode:'selected',place:'',story:'water',photo:'',q:''};
export function readRoute():Route {
 const p=new URLSearchParams(window.location.search);
 return {view:['places','making'].includes(p.get('view')||'')?p.get('view') as Route['view']:'photographs',mode:p.get('mode')==='index'?'index':'selected',place:p.get('place')||'',story:p.get('story')||'water',photo:p.get('photo')||'',q:p.get('q')||''};
}
export function hrefFor(updates:Partial<Route>,base:Route=defaults) {
 const route={...base,...updates}; const p=new URLSearchParams();
 for (const key of Object.keys(defaults) as (keyof Route)[]) if(route[key]!==defaults[key]&&route[key])p.set(key,route[key]);
 return `/photography/${p.size?'?'+p:''}`;
}
export function useRoute():[Route,Navigate] {
 const [route,setRoute]=useState(readRoute);
 useEffect(()=>{const listener=()=>setRoute(readRoute());window.addEventListener('popstate',listener);return()=>window.removeEventListener('popstate',listener);},[]);
 const navigate:Navigate=useCallback((updates,options={})=>{
  const next={...readRoute(),...updates};
  window.history[options.replace?'replaceState':'pushState']({},'',hrefFor(next));
  setRoute(next);
  if(options.scroll)window.scrollTo({top:0,behavior:'instant'});
 },[]);
 return [route,navigate];
}
