import {useEffect,useMemo,useRef,useState} from 'react'
import {Check,Loader2,Upload,X} from 'lucide-react'
import {findMatch,hasPendingProposal,paymentProposal} from '../bookkeeping/bankmatch.mjs'
import type {BankRow} from '../bookkeeping/engine.mjs'
import {useApp} from '../context/AppContext'
import {useBookkeeping} from '../bookkeeping/context'
import {useProcessor,acceptedFiles} from '../context/ProcessorContext'
import {bankReconciliations,cashbook} from '../bookkeeping/reconciliation.mjs'
import {candidates} from '../bookkeeping/engine.mjs'
import {BankReviewPanel} from '../components/BankReviewPanel'
import {AiMark} from '../components/AiButton'
import {rm} from '../lib/clientSettings'
import type {PageId} from '../types'

const statusText={balanced:'Balanced',difference:'Has a difference',incomplete:'Still matching',unmapped:'Bank account not linked to a GL code'} as const

export function BankRecon({navigate}:{navigate?:(p:PageId)=>void}){
 const {activeClientId,clients,stageCase}=useApp()
 const {state,act,busy,error:bookError}=useBookkeeping()
 const {upload,send,processing,stage,progress}=useProcessor()
 const client=clients.find(c=>c.id===activeClientId)
 const currency=client?.currency||'MYR'
 const fileRef=useRef<HTMLInputElement>(null)
 const [drag,setDrag]=useState(false),[showDetail,setShowDetail]=useState(false),[problem,setProblem]=useState('')

 const recs=useMemo(()=>bankReconciliations(state,'9999-12-31',currency).sort((a,b)=>b.endDate.localeCompare(a.endDate)),[state,currency])
 const latest=recs[0]
 const unmatchedBooks=useMemo(()=>latest?cashbook(state,latest.endDate,currency,latest.account).filter(d=>!d.matched).length:0,[state,latest,currency])
 const pct=latest&&latest.rowCount?Math.round(latest.matched/latest.rowCount*100):0

 const matchedIds=new Set(state.matches.map(m=>m.bankId))
 const open=state.bankRows.filter(r=>!matchedIds.has(r.id)).sort((a,b)=>a.date.localeCompare(b.date)).map(row=>({row,found:candidates(state,row)[0]}))
 const matchedCount=state.bankRows.length-open.length
 const match=async(bankId:string,documentId:string)=>{setProblem('');try{await act('bank-match',{bankId,documentId,reviewNote:'AI suggested: same account, amount and date range.'})}catch(e){setProblem(e instanceof Error?e.message:'Could not match.')}}
 const askAi=(row:{date:string;amount:number;reference:string;account:string;currency:string})=>{setProblem('');void send(`This bank line has no matching receipt or payment: ${row.date}, ${row.reference||'no description'}, ${row.amount<0?'money out':'money in'} ${rm(Math.abs(row.amount),row.currency)} on ${row.account}. What is it likely to be (bank charge, transfer, missing receipt)? Suggest the entry.`,'bank-reconciliation').catch(e=>setProblem(e instanceof Error?e.message:'AI could not answer.'))}
 const drop=(files:FileList|null)=>{if(files?.length)void upload(files,'bank-reconciliation')}

 // Live matching: goes through each open line on screen, one by one.
 type Live={row:BankRow;status:'waiting'|'checking'|'matched'|'paid'|'proposed'|'none';text:string}
 const [live,setLive]=useState<Live[]>([]),[running,setRunning]=useState(false)
 const stateRef=useRef(state);stateRef.current=state
 const tried=useRef(new Set<string>())
 const runMatch=async(force=false)=>{
  if(running)return
  const rows=stateRef.current.bankRows.filter(r=>!stateRef.current.matches.some(m=>m.bankId===r.id)&&(force||!tried.current.has(r.id))).sort((a,b)=>a.date.localeCompare(b.date))
  if(!rows.length)return
  rows.forEach(r=>tried.current.add(r.id))
  setRunning(true);setProblem('')
  setLive(rows.map(row=>({row,status:'waiting',text:''})))
  const mark=(id:string,patch:Partial<Live>)=>setLive(l=>l.map(x=>x.row.id===id?{...x,...patch}:x))
  for(const row of rows){
   mark(row.id,{status:'checking',text:'Checking…'})
   await new Promise(r=>setTimeout(r,140))
   try{
    const now=stateRef.current
    if(hasPendingProposal(now,row)){mark(row.id,{status:'proposed',text:'Payment waiting in the Inbox'});continue}
    const found=findMatch(now,row)
    if(found.kind==='cash'){
     await act('bank-match',{bankId:row.id,documentId:found.doc.id,date:row.date>found.doc.date?row.date:found.doc.date,reviewNote:'Matched by amount, date and party name.'},undefined,true)
     mark(row.id,{status:'matched',text:`Matched to ${found.doc.party} ${found.doc.reference}`})
    }else if(found.kind==='invoice'){
     const p=paymentProposal(now,row,found.doc)
     await stageCase('bank-reconciliation',p,p.source)
     const done=stateRef.current.matches.some(m=>m.bankId===row.id)
     mark(row.id,{status:done?'paid':'proposed',text:done?`Paid ${found.doc.reference} (${found.doc.party})`:`Payment for ${found.doc.reference} sent to Inbox`})
    }else mark(row.id,{status:'none',text:found.reason})
   }catch(e){mark(row.id,{status:'none',text:e instanceof Error?e.message:'Could not match'})}
  }
  setRunning(false)
 }
 // Start by itself when new statement lines show up.
 useEffect(()=>{if(!processing&&state.bankRows.some(r=>!tried.current.has(r.id)&&!state.matches.some(m=>m.bankId===r.id)))void runMatch()},[state.bankRows.length,processing])
 const liveDone=live.filter(l=>l.status!=='waiting'&&l.status!=='checking').length
 const count=(k:Live['status'][])=>live.filter(l=>k.includes(l.status)).length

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

  {live.length>0&&<div className="ui-card ui-live">
   <div className="ui-spread">
    <div className="ui-row" style={{gap:10}}><span className="ui-ai-mark">{running?<Loader2 size={14} className="spin"/>:<AiMark/>}</span><div><strong>{running?`Matching ${liveDone} of ${live.length}…`:'Matching done'}</strong><small className="ui-hint" style={{display:'block'}}>{count(['matched','paid'])} matched · {count(['proposed'])} sent to Inbox · {count(['none'])} need you</small></div></div>
    {!running&&<button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label="Close" onClick={()=>setLive([])}><X size={16}/></button>}
   </div>
   <div className="ui-progress"><i style={{width:`${Math.max(4,Math.round(liveDone/live.length*100))}%`}}/></div>
   <div className="ui-live__list">{live.map(l=><div key={l.row.id} className={`ui-live__row is-${l.status}`}>
    <span className="ui-live__icon">{l.status==='checking'?<Loader2 size={13} className="spin"/>:l.status==='matched'||l.status==='paid'?<Check size={13}/>:l.status==='proposed'?'→':l.status==='none'?'•':''}</span>
    <span className="ui-live__desc"><b>{l.row.reference||'No description'}</b><small>{l.row.date.slice(8)}/{l.row.date.slice(5,7)} · {l.text}</small></span>
    <span className={`ui-mono${l.row.amount<0?' out':''}`}>{l.row.amount<0?'−':'+'}{rm(Math.abs(l.row.amount),l.row.currency)}</span>
   </div>)}</div>
  </div>}

  {state.bankRows.length>0&&<>
   <div className="ui-spread"><div><h2 className="ui-h2">Lines to check</h2><p className="ui-hint">Lines the matcher could not settle. Upload the receipt, ask AI, or match by hand.</p></div><button className="ui-btn ui-btn--white ui-btn--sm" disabled={running||!open.length} onClick={()=>void runMatch(true)}>Match again</button></div>
   {problem&&problem!==bookError&&<div className="ui-alert">{problem}</div>}
   <div className="ui-card ui-filelist">
    {open.map(({row,found})=><div key={row.id} className="ui-bankline">
     <div className="ui-bankline__main"><strong>{row.reference||'No description'}</strong><small>{row.date} · {row.account}</small></div>
     <span className={`ui-mono ui-bankline__amt${row.amount<0?' out':''}`}>{row.amount<0?'−':'+'}{rm(Math.abs(row.amount),row.currency)}</span>
     <div className="ui-bankline__ai">
      {found?<><span className="ui-ai-mark"><AiMark/></span><span>Matches <b>{found.party}</b> {found.reference}</span><button className="ui-btn ui-btn--primary ui-btn--sm" disabled={busy} onClick={()=>match(row.id,found.id)}>Confirm</button></>
      :<><span className="ui-hint">No receipt or payment found.</span><button className="ui-btn ui-btn--soft ui-btn--sm" disabled={processing} onClick={()=>askAi(row)}>Ask AI</button><button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>navigate?.('inbox')}>Upload receipt</button></>}
     </div>
    </div>)}
    {!open.length&&<div className="ui-empty">Every statement line is matched.</div>}
   </div>
   <div className="ui-spread"><span className="ui-hint">{matchedCount} line{matchedCount===1?'':'s'} matched</span><button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>setShowDetail(v=>!v)}>{showDetail?'Hide':'Show'} full table (for accountants)</button></div>
   {showDetail&&<div className="ui-legacy"><BankReviewPanel currency={currency}/></div>}
  </>}
 </div>
}
