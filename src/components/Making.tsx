import { useEffect, useRef, useState } from 'react';
import { collection, photoById, stories, studyCounts, studySource } from '../data/collection';
import type { Navigate, Route, Story } from '../lib/types';
import { NavLink } from './Layout';
import { PhotoImage } from './PhotoImage';
import { Comparison } from './Comparison';
import { Arrow, Pause, Play } from './Icons';

function StackStudy(){
 const [mode,setMode]=useState<'average'|'frames'>('average');
 const [step,setStep]=useState(0);
 const [loaded,setLoaded]=useState({src:studySource(1),number:1,mode:'average'});
 const [error,setError]=useState(false);
 const [retry,setRetry]=useState(0);
 const [playing,setPlaying]=useState(false);
 const [busy,setBusy]=useState(false);
 const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const number=mode==='average'?studyCounts[step]:step+1;
 const src=mode==='average'?studySource(number):`/media/study/frame-${String(number).padStart(4,'0')}.webp`;
 useEffect(()=>{
  let live=true; setBusy(true);setError(false);
  const image=new Image();image.onload=()=>{if(live){setLoaded({src,number,mode});setBusy(false);}};
  image.onerror=()=>{if(live){setBusy(false);setError(true);setPlaying(false);}};image.src=src;
  return()=>{live=false;};
 },[src,number,mode,retry]);
 useEffect(()=>{
  if(!playing||busy||error)return;
  timer.current=setTimeout(()=>setStep(s=>s>=(mode==='average'?8:203)?0:s+1),mode==='average'?850:125);
  return()=>clearTimeout(timer.current);
 },[playing,busy,error,mode,step]);
 useEffect(()=>{const hide=()=>{if(document.hidden)setPlaying(false);};document.addEventListener('visibilitychange',hide);return()=>document.removeEventListener('visibilitychange',hide);},[]);
 function changeMode(next:'average'|'frames'){setPlaying(false);setMode(next);setStep(0);}
 return <div className="study-layout"><div className="study-visual"><div className="study-image" aria-busy={busy}><img src={loaded.src} alt={loaded.mode==='average'?`Waterfall study averaging ${loaded.number} ${loaded.number===1?'frame':'frames'}`:`Waterfall sequence, frame ${loaded.number}`} width="1600" height="1067"/><span className="study-image-label">{loaded.mode==='average'?`${loaded.number} ${loaded.number===1?'frame':'frames'} combined`:`Frame ${String(loaded.number).padStart(3,'0')} / 204`}</span>{error&&<div className="study-error" role="alert">This frame couldn’t load. <button onClick={()=>setRetry(r=>r+1)}>Retry</button></div>}</div><div className="study-thumbnails" aria-label="Jump to a frame average">{[1,4,16,64,204].map(n=><button key={n} aria-label={`Combine ${n} ${n===1?'frame':'frames'}`} aria-pressed={mode==='average'&&number===n} onClick={()=>{setPlaying(false);setMode('average');setStep(studyCounts.indexOf(n));}}><img src={studySource(n)} alt="" loading="lazy" width="160" height="107"/><span>{n} {n===1?'frame':'frames'}</span></button>)}</div></div><aside className="study-details"><span className="small-label">A study in time</span><h2>Many moments.<br/>One frame.</h2><p>A single frame catches the texture of moving water. Combine more moments, and the water begins to soften. The rocks stay.</p><div className="study-mode" aria-label="Study mode"><button className={mode==='average'?'active':''} aria-pressed={mode==='average'} onClick={()=>changeMode('average')}>Combine frames</button><button className={mode==='frames'?'active':''} aria-pressed={mode==='frames'} onClick={()=>changeMode('frames')}>See the sequence</button></div><div className="frame-readout"><label htmlFor="frame-range">{mode==='average'?'Frames combined':'Frame in sequence'}</label><span>{loaded.mode===mode?loaded.number:1}<small>/ 204</small></span></div><input id="frame-range" className="range" type="range" min="0" max={mode==='average'?8:203} value={step} onChange={e=>{setPlaying(false);setStep(Number(e.target.value));}} aria-valuetext={`${number} ${mode==='average'?'frames combined':'of 204 frames'}`}/><span className="study-loading" role="status">{busy?'Loading frame…':error?'Previous frame shown':''}</span><div className="range-ticks"><span>1</span><span>{mode==='average'?'16':'102'}</span><span>204</span></div><div className="play-controls"><button className="primary-control" onClick={()=>setPlaying(!playing)} aria-pressed={playing}>{playing?<Pause/>:<Play/>}{playing?'Pause study':'Play study'}</button><button onClick={()=>{setPlaying(false);setStep(0);}}>Reset</button></div><p className="study-note">An illustrative stack from the Australia archive. These computed averages demonstrate the technique; they are not a recovered edit history or a verified recipe for the finished photograph.</p></aside></div>;
}
function ContactStudy({story,open}:{story:Story;open:(id:string)=>void}){
 const [selected,setSelected]=useState(0);
 const ids=story.photoIds!;
 return <div className="study-layout contact-study"><div className="study-visual"><button className="photo-button" onClick={()=>open(ids[selected])} aria-label={`Open frame ${selected+1}`}><PhotoImage photo={photoById[ids[selected]]} priority/><span className="photo-open">View photograph <Arrow/></span></button><div className="contact-sheet" aria-label="Choose a wave photograph">{ids.map((id,i)=><button key={id} aria-pressed={selected===i} onClick={()=>setSelected(i)}><PhotoImage photo={photoById[id]} sizes="250px"/><span><span>0{i+1}</span><span>+{story.offsets![i]}s</span></span></button>)}</div></div><aside className="study-details"><span className="small-label">A contact sheet</span><h2>{story.title}</h2><p>{story.description}</p><div className="contact-readout"><span>Frame {String(selected+1).padStart(2,'0')}</span><span>+{story.offsets![selected]} seconds</span></div><p className="study-note">Four neighboring captures from the coast, arranged by their recorded capture times. No single frame is designated as the final selection.</p><button className="text-link" onClick={()=>open(ids[selected])}>Look closer <Arrow/></button></aside></div>;
}
function EditStudy({story}:{story:Story}){return <div className="study-layout"><Comparison before={photoById[story.photoIds![0]]} after={photoById[story.photoIds![1]]} labels={story.labels}/><aside className="study-details"><span className="small-label">{story.eyebrow||'An edit comparison'}</span><h2>{story.title}</h2><p>{story.description}</p>{story.note&&<p className="study-note">{story.note}</p>}{story.facts&&<dl className="study-facts">{story.facts.map(f=><div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>}</aside></div>}
// Supports forthcoming camera-setup pairs and exported Lightroom versions without inventing stages.
function StageStudy({story,open}:{story:Story;open:(id:string)=>void}){
 const [selected,setSelected]=useState(0);
 const stages=story.stages||[];
 const current=stages[selected];
 if(!current)return <p>This study has no photographs yet.</p>;
 return <div className="study-layout"><div className="study-visual"><button className="photo-button" onClick={()=>open(current.photoId)} aria-label={`Open ${current.label}`}><PhotoImage photo={photoById[current.photoId]} priority/></button><div className="stage-tabs" aria-label="Photographic stages">{stages.map((stage,i)=><button key={stage.photoId} onClick={()=>setSelected(i)} aria-pressed={i===selected}><span>0{i+1}</span>{stage.label}</button>)}</div>{story.video&&<figure className="process-video"><video controls preload="none" poster={story.video.poster} src={story.video.src} aria-label={story.video.caption}/><figcaption>{story.video.caption}</figcaption></figure>}</div><aside className="study-details"><span className="small-label">{story.eyebrow||'Behind the photograph'}</span><h2>{story.title}</h2><p>{story.description}</p><div className="stage-description" aria-live="polite"><h3>{current.label}</h3><p>{current.description}</p></div>{story.note&&<p className="study-note">{story.note}</p>}</aside></div>
}
export default function Making({route,navigate,open}:{route:Route;navigate:Navigate;open:(id:string)=>void}) {
 const story=stories.find(s=>s.id===route.story)||stories[0];
 return <main id="main" className="page making-page"><div className="page-heading"><h1>The making</h1><p className="heading-note">A closer look at what<br/>goes into a photograph.</p></div><nav className="story-tabs" aria-label="Photography studies">{stories.map((s,i)=><NavLink key={s.id} route={route} navigate={navigate} to={{story:s.id}} aria-current={s.id===story.id?'page':undefined}><span>0{i+1}</span>{s.label}</NavLink>)}</nav><section className="story-content" key={story.id} aria-label={story.label}>{story.kind==='stack'?<StackStudy/>:story.kind==='contact'?<ContactStudy story={story} open={open}/>:story.kind==='comparison'?<EditStudy story={story}/>:<StageStudy story={story} open={open}/>}</section><div className="making-endnote"><span>From the {collection.name} archive</span><p>Time, light, and the choices<br/>between frames.</p><NavLink navigate={navigate} to={{view:'photographs',mode:'index'}}>Back to the photographs <Arrow/></NavLink></div></main>;
}
