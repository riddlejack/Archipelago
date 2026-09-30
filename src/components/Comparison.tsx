import { useState } from 'react';
import type { Photo } from '../lib/types';
import { PhotoImage } from './PhotoImage';
export function Comparison({before,after,labels=['Edit A','Edit B']}:{before:Photo;after:Photo;labels?:[string,string]}){
 const [position,setPosition]=useState(50);
 return <div className="comparison-wrap"><div className="comparison" style={{aspectRatio:`${before.width}/${before.height}`}}>
 <PhotoImage photo={after} priority/>
 <div className="comparison-layer" style={{clipPath:`inset(0 ${100-position}% 0 0)`}}><PhotoImage photo={before} priority/></div>
 <span className="compare-label label-before">{labels[0]}</span><span className="compare-label label-after">{labels[1]}</span>
 <div className="comparison-rule" style={{left:`${position}%`}}><span aria-hidden="true">‹ ›</span></div>
 <input type="range" min="0" max="100" value={position} onChange={e=>setPosition(Number(e.target.value))} aria-label={`Compare images: amount of ${labels[0]} visible`} aria-valuetext={`${position}% ${labels[0]}, ${100-position}% ${labels[1]}`} />
 </div><div className="comparison-caption"><span>Drag to compare</span><div><button onClick={()=>setPosition(100)}>Show {labels[0]}</button><button onClick={()=>setPosition(50)}>Split</button><button onClick={()=>setPosition(0)}>Show {labels[1]}</button></div></div></div>;
}
