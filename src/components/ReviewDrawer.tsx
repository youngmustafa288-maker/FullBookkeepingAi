import {useEffect,useState} from 'react'
import {Check,ExternalLink,Save,X} from 'lucide-react'
import type {ReviewItem} from '../types'
import {useApp} from '../context/AppContext'
import {useBookkeeping} from '../bookkeeping/context'
import {parseChart} from '../bookkeeping/ledger.mjs'
import {evidenceUrl} from '../lib/evidence'
import {singularFor} from '../lib/docTypes'
import {AiMark} from './AiButton'
import {JournalProposalEditor} from './JournalProposalEditor'
import {PdfPages,usePhoneView} from './PdfPages'
import type {JournalCorrection} from '../context/AppContext'

interface Props{item:ReviewItem|null;onClose:()=>void;onApprove:(id:string)=>Promise<void>;onReject:(id:string)=>Promise<void>}

const labels:Record<string,string>={party:'Party',reference:'Reference',date:'Date',dueDate:'Due date',amount:'Amount',currency:'Currency',bankAccount:'Bank account',category:'Category',note:'Note'}
const always=['party','reference','date','dueDate','amount','currency']
const money=(n:number,c='MYR')=>`${c==='MYR'?'RM':c+' '}${Number(n||0).toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2})}`
const clean=(t='')=>t.replace(/\*\*/g,'').trim()
const isQuestion=(l:string)=>/^\d+[.)]\s/.test(l)

/** Full review: the original document on the left, everything to check and change on the right. */
export function ReviewDrawer({item,onClose,onApprove,onReject}:Props){
 const {editReview,recordDetails}=useApp(),{state}=useBookkeeping()
 const phone=usePhoneView()
 const [fields,setFields]=useState<Record<string,string|number>>({}),[journals,setJournals]=useState<Record<number,JournalCorrection>>({}),[reviewNote,setReviewNote]=useState(''),[ack,setAck]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[url,setUrl]=useState<string|undefined>()
 const current=item?(recordDetails.find(r=>r.id===item.id)||item):null
 useEffect(()=>{
  setFields(current?.fields||{});setAck(false);setError('');setReviewNote(current?.reviewNote||'')
  const initial:Record<number,JournalCorrection>={}
  current?.actions?.forEach((action,index)=>{
   if(action.type!=='journal')return
   const p=action.payload
   initial[index]={index,reference:String(p.reference||''),date:String(p.date||''),currency:String(p.currency||'MYR'),evidence:String(p.evidence||''),description:String(p.description||''),lines:Array.isArray(p.lines)?(p.lines as {code?:unknown;debit?:unknown;credit?:unknown}[]).map(line=>({code:String(line.code||''),debit:String(line.debit??'0'),credit:String(line.credit??'0')})):[]}
  })
  setJournals(initial)
 },[current?.id])
 useEffect(()=>{let live=true;setUrl(current?.attachmentUrl);void evidenceUrl(current?.evidence,300).then(u=>{if(live&&u)setUrl(u)});return()=>{live=false}},[current?.id,current?.evidence])
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose()};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[onClose])
 if(!current)return null

 const readOnly=Boolean(current.readOnly),hasJournals=Boolean(current.actions?.some(a=>a.type==='journal')),needsNote=Boolean(current.exception),requiresAcknowledgement=needsNote||hasJournals,approvalBlocked=requiresAcknowledgement&&!ack
 const accounts=(()=>{try{return [...parseChart(state.contexts.glCodes).values()].filter(a=>a.active)}catch{return []}})()
 const mime=current.attachmentMimeType||(/\.pdf$/i.test(current.filename)?'application/pdf':/\.(jpe?g|png|webp)$/i.test(current.filename)?'image/':'')
 const kind=String(current.actions?.find(a=>a.type==='document')?.payload.kind||current.fields?.kind||'')
 const shownFields=Object.keys(labels).filter(k=>k in fields&&(always.includes(k)||k==='note'||String(fields[k]??'').trim()))
 const lines=clean(current.explanation).split('\n').map(l=>l.trim()).filter(l=>l&&!/^Entry\b/i.test(l))
 const others=(current.actions||[]).map((a,i)=>({a,i})).filter(({a})=>a.type!=='journal')
 const describe=(a:{type:string;payload:Record<string,unknown>})=>a.type==='document'?`${singularFor(String(a.payload.kind||''))} ${String(a.payload.reference||'')} · ${money(Number(a.payload.amount||0),String(a.payload.currency||'MYR'))}`
  :a.type==='allocate'?`Match payment to invoice · ${money(Number(a.payload.amount||0))}`
  :a.type==='bank-import'?`Import bank statement · ${Array.isArray(a.payload.rows)?a.payload.rows.length:0} lines`
  :a.type==='bank-match'?'Match bank line':a.type==='schedule'?'Monthly schedule':a.type.replace(/-/g,' ')

 const run=async(what:'save'|'approve'|'reject')=>{setBusy(true);setError('');try{if(what!=='reject')await editReview(current.id,fields,what==='approve'&&(!requiresAcknowledgement||ack),hasJournals?Object.values(journals):undefined,reviewNote);if(what==='approve'){await onApprove(current.id);onClose()}else if(what==='reject'){await onReject(current.id);onClose()}}catch(e){setError(e instanceof Error?e.message:'Review failed.')}finally{setBusy(false)}}

 return <div className="ui-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
  <div className="ui-card ui-review" role="dialog" aria-modal="true" aria-label={`Review ${current.reference}`}>
   <header className="ui-review__head">
    <div style={{minWidth:0}}>
     <p className="ui-kicker">{readOnly?'Details':'Review'}</p>
     <h2 className="ui-review__title">{current.party}</h2>
     <div className="ui-row" style={{gap:6,marginTop:8}}>
      {kind&&<span className="ui-tag">{singularFor(kind)}</span>}
      {current.confidence!==null&&<span className="ui-tag">{current.confidence}% sure</span>}
      <span className={`ui-tag ${readOnly?'ui-tag--dark':current.exception?'ui-tag--accent':''}`}>{readOnly?'Approved':current.exception?'Needs you':'Ready to approve'}</span>
     </div>
    </div>
    <button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={onClose} aria-label="Close"><X size={18}/></button>
   </header>

   <div className="ui-review__body">
    <section className="ui-review__doc">
     <div className="ui-spread"><span className="ui-small ui-muted" style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{current.filename}</span>{url&&<a className="ui-btn ui-btn--white ui-btn--sm" href={url} target="_blank" rel="noreferrer"><ExternalLink size={13}/>Open</a>}</div>
     <div className="ui-review__frame">
      {url&&mime.startsWith('image/')?<img src={url} alt={`Original ${current.filename}`}/>
      :url&&mime==='application/pdf'?(phone?<PdfPages url={url} title={`Original ${current.filename}`}/>:<iframe src={`${url}#view=FitH`} title={`Original ${current.filename}`}/>)
      :<div className="ui-empty">{url?<a href={url} target="_blank" rel="noreferrer">Download the original</a>:'No file stored for this one.'}</div>}
     </div>
    </section>

    <section className="ui-review__form">
     {lines.length>0&&<div className="ui-ai-note"><span className="ui-ai-mark" aria-label="AI"><AiMark size={14}/></span><div className="ui-ai-note__text">
      {lines.filter(l=>!isQuestion(l)).flatMap(l=>l.split(/(?<=\.)\s+(?=[A-Z])/)).map((l,i)=><p key={i}>{l}</p>)}
      {lines.some(isQuestion)&&<ol>{lines.filter(isQuestion).map((l,i)=><li key={i}>{l.replace(/^\d+[.)]\s*/,'')}</li>)}</ol>}
     </div></div>}
     {current.exception&&current.missing&&current.missing.length>0&&<ul className="ui-ai-missing">{current.missing.slice(0,3).map((m,i)=><li key={i}>{clean(m)}</li>)}</ul>}
     {current.userNote&&<div className="ui-note-you"><span>Your note</span>{current.userNote}</div>}
     {error&&<div role="alert" className="ui-alert">{error}</div>}

     <div className="ui-review__block">
      <h3 className="ui-review__h">Details</h3>
      <div className="ui-review__grid">
       {shownFields.map(key=><label key={key} className={`ui-review__field${key==='note'?' ui-review__field--wide':''}`}><span>{labels[key]}</span>
        <input className={`ui-input${key==='amount'?' ui-mono':''}`} type={key==='date'||key==='dueDate'?'date':'text'} value={String(fields[key]??'')} disabled={readOnly||busy} onChange={e=>setFields(old=>({...old,[key]:e.target.value}))}/>
       </label>)}
      </div>
     </div>

     {hasJournals&&<div className="ui-review__block">
      <h3 className="ui-review__h">Accounts</h3>
      {(current.actions||[]).map((a,i)=>a.type!=='journal'||!journals[i]?null:readOnly
       ?<div key={i} className="ui-entry">{journals[i].lines.map((l,j)=>{const dr=Number(l.debit)>0;return <div key={j} className="ui-entry__row"><span className={`ui-entry__side ${dr?'dr':'cr'}`}>{dr?'Debit':'Credit'}</span><span className="ui-entry__acct"><b className="ui-mono">{l.code}</b> {accounts.find(x=>x.code===l.code)?.name||''}</span><span className="ui-mono">{dr?l.debit:l.credit}</span></div>})}</div>
       :<JournalProposalEditor key={i} draft={journals[i]} index={i} accounts={accounts} disabled={busy} onChange={updated=>setJournals(old=>({...old,[i]:updated}))}/>)}
     </div>}

     {others.length>0&&<div className="ui-review__block">
      <h3 className="ui-review__h">Will be recorded</h3>
      <ul className="ui-review__list">{others.map(({a,i})=><li key={i}>{describe(a)}</li>)}</ul>
     </div>}

     {!readOnly&&requiresAcknowledgement&&(current.actions?.length||0)>0&&<div className="ui-review__block">
      {needsNote&&<label className="ui-review__field ui-review__field--wide"><span>Your answer to the AI's questions</span><textarea className="ui-input ui-review__note" rows={3} value={reviewNote} onChange={e=>setReviewNote(e.target.value)} placeholder="e.g. Paid from Bank Contoh. It's a staff claim."/></label>}
      <label className="ui-review__ack"><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/>I checked the document{hasJournals?' and the accounts':''}.</label>
     </div>}
     {!readOnly&&current.exception&&!current.actions?.length&&<div className="ui-alert ui-alert--info">Answer the AI on the Inbox card first. It will then propose the entries.</div>}
    </section>
   </div>

   <footer className="ui-review__foot">
    {readOnly?<button className="ui-btn ui-btn--white" onClick={onClose}>Close</button>:<>
     <button className="ui-btn ui-btn--ghost" disabled={busy} onClick={()=>void run('reject')}><X size={16}/>Reject</button>
     <span style={{flex:1}}/>
     <button className="ui-btn ui-btn--white" disabled={busy} onClick={()=>void run('save')}><Save size={16}/>Save changes</button>
     <button className="ui-btn ui-btn--dark" disabled={busy||approvalBlocked} onClick={()=>void run('approve')}><Check size={16}/>{busy?'Saving…':'Approve'}</button>
    </>}
   </footer>
  </div>
 </div>
}
