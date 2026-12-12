import {useEffect,useRef,useState} from 'react'
import {ArrowRight,Check,Loader2,UploadCloud} from 'lucide-react'
import {useBookkeeping} from '../bookkeeping/context'
import {useAuth} from '../context/AuthContext'
import {acceptedFiles,useProcessor,type BatchFile} from '../context/ProcessorContext'
import {setupProgress} from '../lib/setupProgress'
import {ClientSetup} from '../pages/ClientSetup'
import {NewClient} from './NewClient'
import type {PageId} from '../types'

/** First-login guide: welcome → client setup checklist → guided upload → results. */
const stepNames=[
 {label:'Welcome',sub:'Quick intro'},
 {label:'Client setup',sub:'Checklist'},
 {label:'Upload documents',sub:'Guided by type'},
 {label:'Review',sub:'Only the guesses'},
]

export function Onboarding({step,setStep,onFinish}:{step:number;setStep:(n:number)=>void;onFinish:(page:PageId)=>void}){
 const {user}=useAuth()
 const book=useBookkeeping()
 const hasClient=book.clients.length>0
 const progress=setupProgress(book.state.contexts)
 const first=String(user?.user_metadata?.full_name||'').trim().split(/\s+/)[0]
 const results=useRef<Record<number,BatchFile[]>>({})
 // A file dropped outside the drop area should not open in the browser tab.
 const stopDrop={onDragOver:(e:React.DragEvent)=>e.preventDefault(),onDrop:(e:React.DragEvent)=>e.preventDefault()}

 return <div className="ui-ob" {...stopDrop}>
  <header className="ui-ob__top">
   <span className="ui-brand"><span className="ui-brand__mark"><i/></span>bookai</span>
   <button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>onFinish('inbox')}>Skip for now</button>
  </header>
  <div className="ui-ob__body">
   <nav className="ui-ob__rail" aria-label="Setup steps">
    <p className="ui-ob__label">Getting started</p>
    {stepNames.map((s,i)=>{const past=i<step&&(i!==1||progress.ready);return <button key={s.label} className={`ui-ob__step${i===step?' is-current':''}${past?' is-done':''}`} disabled={!hasClient&&i>0} aria-current={i===step?'step':undefined} onClick={()=>setStep(i)}>
     <span className="ui-ob__dot">{past?<Check size={14}/>:i+1}</span>
     <span><strong>{s.label}</strong><small>{i===1&&hasClient?`${progress.done} of ${progress.steps.length} done`:s.sub}</small></span>
    </button>})}
   </nav>
   <main className="ui-ob__main">
    {step===0&&<div className="ui-card ui-ob__card ui-rise">
     <p className="ui-kicker">{first?`Welcome, ${first}`:'Welcome'}</p>
     <h1 className="ui-ob__h1">Let's get your first client ready</h1>
     <p className="ui-ob__lead">Three short steps. Set up the client, upload their documents, and the AI does the rest. You only check items where it had to guess.</p>
     <div className="ui-ob__three">
      <div><b>1</b>Client setup checklist</div>
      <div><b>2</b>Guided document upload</div>
      <div><b>3</b>AI processes, you review</div>
     </div>
     {hasClient
      ?<div className="ui-row"><button className="ui-btn ui-btn--primary ui-btn--lg" onClick={()=>setStep(1)}>Start setup<ArrowRight size={16}/></button><span className="ui-hint">About 5 minutes</span></div>
      :<NewClient inline onCreated={()=>setStep(1)}/>}
    </div>}

    {step===1&&hasClient&&<div className="ui-ob__wide ui-rise">
     <ClientSetup navigate={p=>onFinish(p)}/>
     <div className="ui-ob__foot">
      <button className="ui-btn ui-btn--ghost" onClick={()=>setStep(0)}>Back</button>
      <div className="ui-row">
       {!progress.ready&&<button className="ui-btn ui-btn--ghost" onClick={()=>setStep(2)}>Finish later</button>}
       <button className="ui-btn ui-btn--primary ui-btn--lg" disabled={!progress.ready} onClick={()=>setStep(2)}>{progress.ready?'Next: upload documents':'Finish the checklist to continue'}{progress.ready&&<ArrowRight size={16}/>}</button>
      </div>
     </div>
    </div>}

    {step===2&&hasClient&&<UploadStep results={results.current} onBack={()=>setStep(1)} onNext={()=>setStep(3)}/>}

    {step===3&&hasClient&&<DoneStep results={results.current} onMore={()=>setStep(2)} onFinish={onFinish}/>}
   </main>
  </div>
 </div>
}

const docTypes=[
 {id:'bank',label:'Bank statements',task:'bank-reconciliation',note:'',tip:'One PDF per month, straight from online banking. No need to rename.'},
 {id:'sales',label:'Sales invoices',task:'auto',note:'These are sales invoices this client issued.',tip:'Invoices this client issued. A batch PDF is fine.'},
 {id:'bills',label:'Supplier bills',task:'auto',note:'These are supplier bills or e-invoices this client received.',tip:'Supplier bills and e-invoices. Photos work too.'},
 {id:'receipts',label:'Receipts and claims',task:'auto',note:'These are receipts or staff claims.',tip:'Snap them on your phone. Keep the total visible.'},
] as const

const statusText:Record<BatchFile['status'],string>={queued:'Waiting',reading:'Reading',checking:'Checking',done:'Done ✓',needs:'Needs a check',failed:'Could not read',stopped:'Stopped'}

function UploadStep({results,onBack,onNext}:{results:Record<number,BatchFile[]>;onBack:()=>void;onNext:()=>void}){
 const {upload,batch,processing,stage}=useProcessor()
 const [type,setType]=useState<typeof docTypes[number]['id']>('bank'),[over,setOver]=useState(false),[counts,setCounts]=useState<Record<string,number>>({})
 const input=useRef<HTMLInputElement>(null)
 const cur=docTypes.find(t=>t.id===type)!
 // Keep each finished batch, so files from every type show together.
 useEffect(()=>{if(batch)results[batch.id]=batch.files},[batch,results])
 const send=(files:FileList|File[]|null)=>{
  if(!files?.length||processing)return
  const list=Array.from(files)
  setCounts(c=>({...c,[type]:(c[type]||0)+list.length}))
  void upload(list,cur.task,cur.note)
 }
 const all=Object.entries(results).sort(([a],[b])=>Number(b)-Number(a)).flatMap(([,f])=>f)
 return <div className="ui-card ui-ob__card ui-rise">
  <div><h1 className="ui-ob__h2">Upload documents</h1><p className="ui-hint">Pick a type, then drop the files. Start with one month.</p></div>
  <div className="ui-chips ui-chips--wrap ui-ob__tabs" role="tablist">
   {docTypes.map(t=><button key={t.id} role="tab" aria-selected={t.id===type} className={t.id===type?'active':''} onClick={()=>setType(t.id)}>{t.label}{counts[t.id]?<small>{counts[t.id]}</small>:null}</button>)}
  </div>
  <div className="ui-alert ui-alert--info"><strong>Tip:</strong> {cur.tip}</div>
  <button className={`ui-ob__drop${over?' over':''}`} disabled={processing} onClick={()=>input.current?.click()}
   onDragOver={e=>{e.preventDefault();e.stopPropagation();setOver(true)}}
   onDragLeave={()=>setOver(false)}
   onDrop={e=>{e.preventDefault();e.stopPropagation();setOver(false);send(e.dataTransfer.files)}}>
   {processing?<Loader2 size={30} className="ui-spin"/>:<UploadCloud size={30}/>}
   <strong>{processing?(stage||'Reading files…'):`Drop ${cur.label.toLowerCase()} here, or click to browse`}</strong>
   <small>{processing?'You can switch type when this batch is done.':'PDF, JPG, PNG, CSV or Excel · up to 50 files'}</small>
  </button>
  <input ref={input} type="file" hidden multiple accept={acceptedFiles} onChange={e=>{send(e.target.files);e.target.value=''}}/>
  {all.length>0&&<div className="ui-ob__files">
   {all.map((f,i)=><div key={i} className="ui-ob__file">
    <span><strong>{f.name}</strong>{f.detail&&<small>{f.detail}</small>}</span>
    <em className={`is-${f.status}`}>{statusText[f.status]}</em>
   </div>)}
  </div>}
  <div className="ui-ob__foot">
   <button className="ui-btn ui-btn--ghost" onClick={onBack}>Back</button>
   <button className="ui-btn ui-btn--primary ui-btn--lg" disabled={!all.length||processing} onClick={onNext}>{processing?'AI is reading…':all.length?'See results':'Add at least one file'}{all.length>0&&!processing&&<ArrowRight size={16}/>}</button>
  </div>
 </div>
}

function DoneStep({results,onMore,onFinish}:{results:Record<number,BatchFile[]>;onMore:()=>void;onFinish:(p:PageId)=>void}){
 const all=Object.values(results).flat()
 const auto=all.filter(f=>f.status==='done').length,needs=all.filter(f=>f.status==='needs').length,failed=all.filter(f=>f.status==='failed').length
 return <div className="ui-card ui-ob__card ui-rise">
  <span className="ui-ob__ok"><Check size={28}/></span>
  <h1 className="ui-ob__h1">You're all set</h1>
  <p className="ui-ob__lead">The AI has read {all.length} file{all.length===1?'':'s'}. Everything it was sure about is already posted. Only the items it had to guess need a quick look.</p>
  <div className="ui-ob__stats">
   <div className="is-good"><b>{auto}</b>Done automatically</div>
   <div className="is-warn"><b>{needs}</b>Need your check</div>
   {failed>0&&<div className="is-bad"><b>{failed}</b>Could not read</div>}
  </div>
  <div className="ui-row" style={{flexWrap:'wrap'}}>
   {needs>0
    ?<button className="ui-btn ui-btn--primary ui-btn--lg" onClick={()=>onFinish('inbox')}>Review {needs} item{needs===1?'':'s'}<ArrowRight size={16}/></button>
    :<button className="ui-btn ui-btn--primary ui-btn--lg" onClick={()=>onFinish('inbox')}>Go to dashboard<ArrowRight size={16}/></button>}
   <button className="ui-btn ui-btn--white ui-btn--lg" onClick={onMore}>Upload more</button>
  </div>
 </div>
}
