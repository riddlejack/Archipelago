import { useEffect, useRef, useState } from 'react';
import { photoById, photos, placeById } from '../data/collection';
import type { Photo } from '../lib/types';
import { PhotoImage } from './PhotoImage';
import { Arrow, Close, Info, Share, Zoom } from './Icons';
export function Viewer({id,sequence,onChange,onClose}:{id:string;sequence:Photo[];onChange:(id:string)=>void;onClose:()=>void}){
 const photo=photoById[id];
 const list=sequence.some(p=>p.id===id)?sequence:photos;
 const index=list.findIndex(p=>p.id===id);
 const dialog=useRef<HTMLDialogElement>(null);
 const stage=useRef<HTMLDivElement>(null);
 const touch=useRef<{x:number;y:number}|null>(null);
 const [info,setInfo]=useState(false);
 const [zoom,setZoom]=useState(false);
 const [shareStatus,setShareStatus]=useState('');
 const [fallbackUrl,setFallbackUrl]=useState('');
 const [imageFailed,setImageFailed]=useState(false);
 const closeRef=useRef(onClose);closeRef.current=onClose;
 function next(delta:number){onChange(list[(index+delta+list.length)%list.length].id);}
 useEffect(()=>{
  const previous=document.activeElement as HTMLElement|null;
  const node=dialog.current;if(!node)return;
  node.showModal();node.querySelector<HTMLButtonElement>('.close-viewer')?.focus();document.body.classList.add('viewer-open');
  return()=>{node.close();document.body.classList.remove('viewer-open');previous?.focus({preventScroll:true});};
 },[]);
 useEffect(()=>{setZoom(false);setShareStatus('');setFallbackUrl('');setImageFailed(false);},[id]);
 useEffect(()=>{
  const selected=dialog.current?.querySelector(`[data-photo="${id}"]`) as HTMLElement|null;
  if(selected){const parent=selected.parentElement!;parent.scrollTo({left:selected.offsetLeft-parent.clientWidth/2+selected.clientWidth/2,behavior:'instant'});}
  if(list.length>1){const preload=new Image();preload.src=list[(index+1)%list.length].sources['1280'];}
 },[id,index,list]);
 useEffect(()=>{if(zoom&&stage.current){const s=stage.current;s.scrollTo((s.scrollWidth-s.clientWidth)/2,(s.scrollHeight-s.clientHeight)/2);}},[zoom]);
 async function share(){
  try{await navigator.clipboard.writeText(window.location.href);setShareStatus('Link copied');setTimeout(()=>setShareStatus(''),3000);}
  catch{setFallbackUrl(window.location.href);}
 }
 if(!photo)return null;
 const place=placeById[photo.place];
 return <dialog ref={dialog} className="viewer" aria-label={`${photo.title} — photograph viewer`} onCancel={e=>{e.preventDefault();closeRef.current();}} onKeyDown={e=>{
  if((e.target as HTMLElement).tagName==='INPUT')return;
  if(e.key==='ArrowRight'){e.preventDefault();next(1);}
  if(e.key==='ArrowLeft'){e.preventDefault();next(-1);}
 }}><div className="viewer-shell"><header className="viewer-header"><div className="viewer-title"><span>{photo.title}</span><span>{place.name}</span></div><div className="viewer-tools"><span className="viewer-counter" aria-live="polite">{String(index+1).padStart(2,'0')} <span>/ {list.length}</span></span><button className="icon-button" aria-label={zoom?'Fit photograph to screen':'Zoom photograph'} aria-pressed={zoom} onClick={()=>setZoom(!zoom)}><Zoom/></button><button className="icon-button" aria-label="Photograph information" aria-expanded={info} onClick={()=>setInfo(!info)}><Info/></button><button className="icon-button" aria-label="Copy link to photograph" onClick={share}><Share/></button><button className="icon-button close-viewer" aria-label="Close photograph" onClick={onClose} autoFocus><Close/></button></div></header>
 <div className={`viewer-body ${info?'with-info':''}`}><div className={`viewer-stage ${zoom?'zoomed':''}`} ref={stage} onTouchStart={e=>{if(e.touches.length===1)touch.current={x:e.touches[0].clientX,y:e.touches[0].clientY};else touch.current=null;}} onTouchEnd={e=>{if(!zoom&&touch.current){const dx=e.changedTouches[0].clientX-touch.current.x,dy=e.changedTouches[0].clientY-touch.current.y;if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*1.5)next(dx>0?-1:1);}touch.current=null;}}>
 {imageFailed?<div className="viewer-load-error"><p>This photograph couldn’t load.</p><button onClick={()=>setImageFailed(false)}>Try again</button></div>:<img key={id} className="viewer-image" src={photo.sources['2560']} width={photo.width} height={photo.height} alt={photo.alt} onError={()=>setImageFailed(true)} onDoubleClick={()=>setZoom(!zoom)}/>}
 </div>{info&&<aside className="viewer-info"><h2>{photo.title}</h2><p>{photo.alt}</p><dl><div><dt>Place</dt><dd>{place.name}<br/><span>{place.region}</span></dd></div><div><dt>Date</dt><dd>{photo.date?new Date(photo.date+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'}):photo.dateLabel}</dd></div>{photo.camera&&<><div><dt>Camera</dt><dd>{photo.camera.model.replace('NIKON','Nikon')}</dd></div><div><dt>Exposure</dt><dd>{photo.camera.shutter}s · {photo.camera.aperture}<br/>{photo.camera.focal} · ISO {photo.camera.iso}</dd></div></>}</dl><p className="metadata-note">{photo.camera?'Capture date and settings from the source file. Place is assigned at collection level.':'Camera metadata is not available for this export.'}</p><span className="photo-id">{photo.id}</span></aside>}</div>
 <div className="viewer-bottom"><div className="viewer-navigation"><button onClick={()=>next(-1)} aria-label="Previous photograph"><Arrow className="reverse"/><span>Previous</span></button><span>{zoom?'Scroll to explore · Double-click to fit':photo.dateLabel}</span><button onClick={()=>next(1)} aria-label="Next photograph"><span>Next</span><Arrow/></button></div><div className="filmstrip" aria-label="Photographs in this view">{list.map((p,i)=><button key={p.id} data-photo={p.id} aria-label={`View photograph ${i+1}: ${p.title}`} aria-current={p.id===id?'true':undefined} onClick={()=>onChange(p.id)}><PhotoImage photo={p} sizes="100px"/></button>)}</div></div>
 <div className="share-toast" role="status">{shareStatus}</div>{fallbackUrl&&<div className="share-fallback"><label>Copy this photograph link<input readOnly value={fallbackUrl} onFocus={e=>e.target.select()}/></label><button onClick={()=>setFallbackUrl('')}><Close/><span className="sr-only">Dismiss link</span></button></div>}
 </div></dialog>;
}
