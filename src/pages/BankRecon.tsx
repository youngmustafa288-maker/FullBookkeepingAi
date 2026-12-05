import {useMemo,useRef,useState} from 'react'
import {Upload} from 'lucide-react'
import {useApp} from '../context/AppContext'
import {useBookkeeping} from '../bookkeeping/context'
import {useProcessor,acceptedFiles} from '../context/ProcessorContext'
import {bankReconciliations,cashbook} from '../bookkeeping/reconciliation.mjs'
import {BankReviewPanel} from '../components/BankReviewPanel'
import {AiMark} from '../components/AiButton'
import {rm} from '../lib/clientSettings'
import type {PageId} from '../types'

const statusText={balanced:'Balanced',difference:'Has a difference',incomplete:'Still matching',unmapped:'Bank account not linked to a GL code'} as const

export function BankRecon({navigate}:{navigate?:(p:PageId)=>void}){
 const {activeClientId,clients}=useApp()
 const {state}=useBookkeeping()
 const {upload,processing,stage,progress}=useProcessor()
 const client=clients.find(c=>c.id===activeClientId)
 const currency=client?.currency||'MYR'
 const fileRef=useRef<HTMLInputElement>(null)
 const [drag,setDrag]=useState(false),[showDetail,setShowDetail]=useState(true)

 const recs=useMemo(()=>bankReconciliations(state,'9999-12-31',currency).sort((a,b)=>b.endDate.localeCompare(a.endDate)),[state,currency])
 const latest=recs[0]
 const unmatchedBooks=useMemo(()=>latest?cashbook(state,latest.endDate,currency,latest.account).filter(d=>!d.matched).length:0,[state,latest,currency])
 const pct=latest&&latest.rowCount?Math.round(latest.matched/latest.rowCount*100):0

 const drop=(files:FileList|null)=>{if(files?.length)void upload(files,'bank-reconciliation')}

 return <div className="ui-section">
  <div className="ui-head">
   <div><p className="ui-kicker">{client?.name} · {latest?`${latest.account} · up to ${latest.endDate}`:'no statement yet'}</p><h1 className="ui-h1">Bank recon</h1></div>
   <button className="ui-btn ui-btn--dark" onClick={()=>fileRef.current?.click()} disabled={processing}><Upload size={16}/>Upload statement</button>
  </div>

  {latest?<>
   <div className="ui-grid">
    <div className="ui-stat"><span>Bank statement closing</span><strong>{rm(latest.closing,currency)}</strong></div>
    <div className="ui-stat"><span>Books (GL {latest.glCode||'—'})</span><strong>{latest.glClosing===null?'—':rm(latest.glClosing,currency)}</strong></div>
    <div className={`ui-stat ${latest.difference===0?'ui-stat--dark':'ui-stat--accent'}`}><span>Difference</span><strong>{latest.difference===null?'—':rm(latest.difference,currency)}</strong></div>
    <div className="ui-stat"><span>Matched lines</span><strong>{latest.matched} / {latest.rowCount}</strong><div className="ui-progress"><i style={{width:`${pct}%`}}/></div></div>
   </div>

   <div className="ui-card ui-recon-ai">
    <span className="ui-ai-mark"><AiMark/></span>
    <div>
     <strong>{statusText[latest.status]}</strong>
     <p>{latest.status==='balanced'?'Every line on the statement matches the books.':[
      latest.unmatched?`${latest.unmatched} statement line${latest.unmatched===1?'':'s'} still need a match`:'',
      unmatchedBooks?`${unmatchedBooks} payment${unmatchedBooks===1?' in the books is':'s in the books are'} not on the statement yet`:'',
      latest.missingJournals?`${latest.missingJournals} matched item${latest.missingJournals===1?' has':'s have'} no journal yet`:'',
      latest.status==='unmapped'?'Link this bank account to its GL code in Client setup':'',
     ].filter(Boolean).join(' · ')||'Upload the next statement to keep going.'}</p>
    </div>
    {latest.status==='unmapped'&&navigate&&<button className="ui-btn ui-btn--soft ui-btn--sm" onClick={()=>navigate('setup')}>Open Client setup</button>}
   </div>

   {recs.length>1&&<div className="ui-card ui-filelist">
    {recs.map(r=><div key={r.id} className="ui-file ui-file--recon">
     <div className="ui-file__icon">BANK</div>
     <div className="ui-file__main"><strong>{r.account} · up to {r.endDate}</strong><small>{r.rowCount} lines · {r.matched} matched</small></div>
     <span className="ui-mono ui-file__amt">{rm(r.closing,currency)}</span>
     <span className={`ui-tag${r.status==='balanced'?' ui-tag--dark':r.status==='difference'?' ui-tag--danger':' ui-tag--accent'}`}>{statusText[r.status]}</span>
    </div>)}
   </div>}
  </>:
  <div className={`ui-drop${drag?' drag':''}`} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);drop(e.dataTransfer.files)}}>
   <div><h2 className="ui-h2">Drop a bank statement</h2><p>PDF, CSV or Excel from your bank. AI reads every line and matches it to receipts, bills and payments.</p></div>
  </div>}

  {processing&&<div className="ui-card ui-recon-ai"><span className="ui-ai-mark"><AiMark/></span><div><strong>{stage||'Reading statement'}</strong><div className="ui-progress"><i style={{width:`${Math.max(progress,6)}%`}}/></div></div></div>}
  <input ref={fileRef} type="file" hidden multiple accept={acceptedFiles} onChange={e=>{drop(e.target.files);e.target.value=''}}/>

  <div className="ui-spread"><h2 className="ui-h2">Match lines</h2><button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>setShowDetail(v=>!v)}>{showDetail?'Hide':'Show'} matching table</button></div>
  {showDetail&&<div className="ui-legacy"><BankReviewPanel currency={currency}/></div>}
 </div>
}
