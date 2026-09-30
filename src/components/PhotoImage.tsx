import { useState } from 'react';
import type { Photo } from '../lib/types';
export function PhotoImage({photo,priority=false,sizes='(max-width: 680px) 100vw, 70vw',className=''}:{photo:Photo;priority?:boolean;sizes?:string;className?:string}){
 const [failed,setFailed]=useState(false);
 return failed?<div className="image-error" style={{aspectRatio:`${photo.width}/${photo.height}`}}><p>This photograph couldn’t load.</p><span>Open the photograph to retry.</span></div>:<img className={className} src={photo.sources['1280']} srcSet={Object.entries(photo.sources).map(([w,url])=>`${url} ${w}w`).join(', ')} sizes={sizes} width={photo.width} height={photo.height} alt={photo.alt} loading={priority?'eager':'lazy'} fetchPriority={priority?'high':'auto'} decoding="async" style={{background:photo.color}} onError={()=>setFailed(true)}/>;
}
