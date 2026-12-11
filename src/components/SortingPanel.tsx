import {useEffect,useRef,useState} from 'react'
import {Check,FileText,Loader2,Square,Upload,X} from 'lucide-react'
import {AiMark} from './AiButton'
import {labelFor,singularFor} from '../lib/docTypes'
import type {Batch} from '../context/ProcessorContext'
import {malaysiaToday,monthName} from '../lib/clientSettings'

/** Live view of an upload: AI reads each file, labels it, and the type counters go up. */
export function SortingPanel({batch,onClose,onMore,onStop}:{batch:Batch;onClose:()=>void;onMore:()=>void;onStop:()=>void}){
 const total=batch.files.length
 const finished=batch.files.filter(f=>f.status==='done'||f.status==='needs'||f.status==='failed')
 const skipped=batch.files.filter(f=>f.status==='stopped').length
 const counts=new Map<string,number>()
 for(const f of finished){const key=f.status==='failed'?'failed':f.status==='needs'?'needs':f.kind||'question';counts.set(key,(counts.get(key)||0)+1)}
 const order=[...counts.keys()].sort((a,b)=>(a==='needs'||a==='failed'?1:0)-(b==='needs'||b==='failed'?1:0))
 const needs=(counts.get('needs')||0),failed=(counts.get('failed')||0),ready=finished.length-needs-failed
 // Clients send old documents too: show which month each file went to.
 const byMonth=new Map<string,number>()
 for(const f of finished)if(f.month)byMonth.set(f.month,(byMonth.get(f.month)||0)+1)
 const thisMonth=malaysiaToday().slice(0,7),months=[...byMonth.entries()].sort((a,b)=>b[0].localeCompare(a[0]))
 const label=(k:string)=>k==='needs'?'Need you':k==='failed'?"Can't read":labelFor(k)

 const [pop,setPop]=useState(''),prev=useRef(new Map<string,number>())
 useEffect(()=>{
  for(const [k,n] of counts)if((prev.current.get(k)||0)<n){setPop(k);const t=setTimeout(()=>setPop(''),700);prev.current=new Map(counts);return()=>clearTimeout(t)}
  prev.current=new Map(counts)
 },[finished.length])

 return <div className="ui-sort ui-rise">
  <div className="ui-sort__head">
   <span className="ui-ai-mark"><AiMark/></span>
   <div style={{flex:1,minWidth:0}}>
    <strong>{batch.stopped?`Stopped · ${finished.length} of ${total} sorted`:batch.done?`All ${total} file${total===1?'':'s'} sorted`:batch.stopping?'Stopping after this file…':`AI is sorting ${total} file${total===1?'':'s'}`}</strong>
    <small>{batch.done?[ready&&`${ready} ready to approve`,needs&&`${needs} need${needs===1?'s':''} you`,failed&&`${failed} can't be read`,skipped&&`${skipped} not processed`].filter(Boolean).join(' · '):`${finished.length} of ${total} done`}</small>
   </div>
   {!batch.done&&<button className="ui-btn ui-btn--white ui-btn--sm" disabled={batch.stopping} onClick={onStop}><Square size={13}/>{batch.stopping?'Stopping…':'Stop'}</button>}
   {batch.done&&<><button className="ui-btn ui-btn--white ui-btn--sm" onClick={onMore}><Upload size={14}/>Add more</button><button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label="Close" onClick={onClose}><X size={15}/></button></>}
  </div>
  <div className="ui-progress"><i style={{width:`${Math.max(4,finished.length/total*100)}%`}}/></div>

  {order.length>0&&<div className="ui-sort__types">{order.map(k=><div key={k} className={`ui-sort__type${pop===k?' pop':''}${k==='needs'||k==='failed'?' warn':''}`}>
   <b>{counts.get(k)}</b><span>{label(k)}</span>
  </div>)}</div>}

  {months.length>1||(months.length===1&&months[0][0]!==thisMonth)?<div className="ui-small ui-muted" style={{padding:'0 4px'}}>Filed by document date: {months.map(([m,n])=>`${monthName(m)} (${n})`).join(' · ')}</div>:null}

  <div className="ui-sort__list">{batch.files.map((f,i)=><div key={i} className={`ui-sort__row is-${f.status}`}>
   <span className="ui-sort__icon">{f.status==='reading'||f.status==='checking'?<Loader2 size={15} className="spin"/>:f.status==='done'?<Check size={15}/>:<FileText size={15}/>}</span>
   <div style={{minWidth:0}}><div className="ui-sort__name">{f.name}</div><small>{f.status==='queued'?'Waiting':f.status==='reading'?'Reading text…':f.status==='checking'?'Working out what it is…':[f.detail,f.month&&f.month!==thisMonth&&f.status!=='needs'?monthName(f.month):''].filter(Boolean).join(' · ')}</small></div>
   <span className={`ui-sort__tag${f.status==='done'?' done':f.status==='needs'||f.status==='failed'?' warn':''}`}>{f.status==='queued'?'Queued':f.status==='reading'||f.status==='checking'?'Reading':f.status==='stopped'?'Skipped':f.status==='failed'?"Can't read":f.status==='needs'?'Needs you':singularFor(f.kind||'question')}</span>
  </div>)}</div>
 </div>
}
