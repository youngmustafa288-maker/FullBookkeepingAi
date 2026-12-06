import {useMemo,useState} from 'react'
import {Plus,Trash2} from 'lucide-react'
import {useApp} from '../context/AppContext'
import {useBookkeeping} from '../bookkeeping/context'
import {useProcessor} from '../context/ProcessorContext'
import {closingReadiness,monthEnd} from '../bookkeeping/closing.mjs'
import {parseChart} from '../bookkeeping/ledger.mjs'
import {MonthEndClosePanel} from '../components/MonthEndClosePanel'
import {ReviewDrawer} from '../components/ReviewDrawer'
import {AiMark} from '../components/AiButton'
import {caseKind} from '../lib/docTypes'
import {malaysiaToday,monthName,readSetting,rm,writeSetting} from '../lib/clientSettings'
import type {Schedule} from '../bookkeeping/engine.mjs'
import type {PageId,ReviewItem} from '../types'

const kinds:{id:Schedule['kind'];label:string;hint:string}[]=[
 {id:'prepayment',label:'Prepayment',hint:'Paid upfront, spread over months (insurance, rent)'},
 {id:'depreciation',label:'Depreciation',hint:'Fixed asset cost spread over its life'},
 {id:'accrual',label:'Recurring accrual',hint:'Cost used but not billed yet (utilities, fees)'},
 {id:'deferred-income',label:'Deferred income',hint:'Paid in advance by customer, earned over months'},
]
const addMonths=(ym:string,n:number)=>{const [y,m]=ym.split('-').map(Number);const d=new Date(Date.UTC(y,m-1+n,1));return d.toISOString().slice(0,7)}
const monthsBetween=(a:string,b:string)=>{const [y1,m1]=a.split('-').map(Number),[y2,m2]=b.split('-').map(Number);return (y2-y1)*12+(m2-m1)}
const blankForm={name:'',kind:'prepayment' as Schedule['kind'],debit:'',credit:'',monthly:'',months:'12',startMonth:''}

export function MonthEnd({navigate}:{navigate:(p:PageId)=>void}){
 const {reviews,approveReview,rejectReview,editReview,stageCase,activeClientId,clients}=useApp()
 const {state,act,busy,error:bookError}=useBookkeeping()
 const {send,processing,stage}=useProcessor()
 const client=clients.find(c=>c.id===activeClientId)
 const currency=client?.currency||'MYR'
 const [month,setMonth]=useState(()=>addMonths(malaysiaToday().slice(0,7),-1))
 const [form,setForm]=useState<typeof blankForm|null>(null),[drawer,setDrawer]=useState<ReviewItem|null>(null),[problem,setProblem]=useState(''),[showClose,setShowClose]=useState(false)
 const asOf=monthEnd(month)
 const basis=readSetting(state.contexts.profile,'basis')||'accrual'
 const accounts=useMemo(()=>{try{return [...parseChart(state.contexts.glCodes).values()].filter(a=>a.active)}catch{return []}},[state.contexts.glCodes])
 const readiness=useMemo(()=>{try{return closingReadiness(state,asOf,currency)}catch{return null}},[state,asOf,currency])
 const schedules=state.schedules||[]

 const caseRef=(id:string)=>{const c=state.cases.find(x=>x.id===id);return String(c?.actions.find(a=>a.type==='journal')?.payload.reference||'')}
 const pending=reviews.filter(r=>r.clientId===activeClientId&&!r.readOnly).filter(r=>{const c=state.cases.find(x=>x.id===r.id);return c&&caseKind(c)==='adjustment'})
 const posted=state.journals.filter(j=>j.kind==='adjustment'&&j.date.startsWith(month))
 const known=new Set([...posted.map(j=>j.reference),...state.journals.map(j=>j.reference),...pending.map(r=>caseRef(r.id))])
 const due=schedules.map(s=>({s,n:monthsBetween(s.startMonth,month)})).filter(({s,n})=>n>=0&&n<s.months).map(({s,n})=>({s,n,ref:`SCH-${s.id.slice(0,8)}-${month}`})).filter(x=>!known.has(x.ref))

 const run=async(f:()=>Promise<unknown>)=>{setProblem('');try{await f()}catch(e){setProblem(e instanceof Error?e.message:'That did not work.')}}
 const setBasis=(v:string)=>run(()=>act('context',{slot:'profile',content:writeSetting(state.contexts.profile,'basis',v)}))
 const askAi=()=>run(()=>send(`Suggest the month-end adjustments for ${monthName(month)} (${basis} basis).`,'month-end',{period:month,period_end:asOf,basis}))
 const draft=()=>run(async()=>{
  for(const {s,n,ref} of due){
   const amount=(s.monthly/100).toFixed(2)
   await stageCase('reporting',{message:`${s.name}: month ${n+1} of ${s.months}. ${rm(s.monthly,s.currency)} from the schedule.`,confidence:1,
    extracted_fields:{reference:ref,party:s.name,amount,date:asOf,currency:s.currency},
    actions:[{type:'journal',payload:{kind:'adjustment',reference:ref,date:asOf,currency:s.currency,evidence:`Schedule: ${s.name} (${n+1}/${s.months})`,description:s.name,lines:[{code:s.debit,debit:amount},{code:s.credit,credit:amount}]}}]},{filename:'Schedule'})
  }
 })
 const approve=(r:ReviewItem)=>run(async()=>{if(!r.reviewed)await editReview(r.id,r.fields,true);await approveReview(r.id)})
 const save=()=>run(async()=>{
  if(!form)return
  await act('schedule',{schedule:{name:form.name,kind:form.kind,debit:form.debit,credit:form.credit,monthly:form.monthly,months:Number(form.months),startMonth:form.startMonth||month,currency}})
  setForm(null)
 })
 const nameOf=(code:string)=>accounts.find(a=>a.code===code)?.name||code
 const checks=readiness?.checks||[]
 const blocks=checks.filter(c=>c.status==='block').length,reviewsLeft=checks.filter(c=>c.status==='review').length

 return <div className="ui-section">
  <div className="ui-head">
   <div><p className="ui-kicker">{client?.name} · {basis==='cash'?'Cash':'Accrual'} basis</p><h1 className="ui-h1">Month-end</h1></div>
   <div className="ui-row">
    <input className="ui-input" type="month" value={month} onChange={e=>e.target.value&&setMonth(e.target.value)} aria-label="Month"/>
    <div className="ui-pills">{['accrual','cash'].map(v=><button key={v} className={basis===v?'active':''} disabled={busy} onClick={()=>setBasis(v)}>{v==='accrual'?'Accrual':'Cash'}</button>)}</div>
   </div>
  </div>

  <div className="ui-grid">
   <div className={`ui-stat ${readiness?.ready?'ui-stat--dark':''}`}><span>{monthName(month)}</span><strong className="ui-stat__word">{readiness?.ready?'Ready to close':'Not ready'}</strong></div>
   <div className="ui-stat"><span>Blocking checks</span><strong>{blocks}</strong></div>
   <div className="ui-stat"><span>To review</span><strong>{reviewsLeft}</strong></div>
   <div className="ui-stat ui-stat--accent"><span>Adjustments waiting</span><strong>{pending.length}</strong></div>
  </div>

  {problem&&problem!==bookError&&<div className="ui-alert">{problem}</div>}

  {basis==='accrual'?<div className="ui-card ui-recon-ai">
   <span className="ui-ai-mark"><AiMark/></span>
   <div><strong>{processing?`${stage||'Thinking'}…`:'Let AI check for accruals, prepayments and deferred income'}</strong><p>It reads this month's bills, receipts and last months, then proposes entries with a reversal on the 1st. You approve each one.</p></div>
   <button className="ui-btn ui-btn--primary" disabled={processing} onClick={askAi}>Ask AI</button>
  </div>:<div className="ui-alert ui-alert--info">Cash basis: income and costs are booked when money moves, so accruals are skipped. Depreciation schedules still run.</div>}

  <div className="ui-spread"><h2 className="ui-h2">Adjustments to approve</h2>{due.length>0&&<button className="ui-btn ui-btn--dark ui-btn--sm" disabled={busy} onClick={draft}>Draft {due.length} from schedules</button>}</div>
  <div className="ui-card ui-filelist">
   {pending.map(r=><div key={r.id} className="ui-file ui-file--adj">
    <div className="ui-file__icon">ADJ</div>
    <div className="ui-file__main"><strong>{r.party}</strong><small>{r.explanation||r.reference}</small></div>
    <span className="ui-mono ui-file__amt">{rm(Math.round(r.amount*100),r.currency)}</span>
    <button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>setDrawer(r)}>Check</button>
    <button className="ui-btn ui-btn--primary ui-btn--sm" disabled={busy} onClick={()=>approve(r)}>Approve</button>
   </div>)}
   {!pending.length&&<div className="ui-empty">{due.length?`${due.length} schedule entr${due.length===1?'y is':'ies are'} due. Press "Draft" to add them.`:'Nothing waiting for this month.'}</div>}
  </div>

  {posted.length>0&&<><h2 className="ui-h2">Posted for {monthName(month)}</h2>
  <div className="ui-card ui-filelist">{posted.map(j=><div key={j.id} className="ui-file">
   <div className="ui-file__icon">JNL</div>
   <div className="ui-file__main"><strong className="ui-mono">{j.reference}</strong><small>{j.description||j.evidence} · {j.lines.map(l=>`${l.code} ${l.debit?'Dr':'Cr'}`).join(' / ')}</small></div>
   <span className="ui-mono ui-file__amt">{rm(j.debitTotal,j.currency)}</span>
   <span className="ui-tag ui-tag--dark">Posted</span><span/>
  </div>)}</div></>}

  <div className="ui-spread"><h2 className="ui-h2">Schedules</h2>{!form&&<button className="ui-btn ui-btn--white ui-btn--sm" onClick={()=>setForm({...blankForm,startMonth:month})}><Plus size={15}/>Add schedule</button>}</div>
  {form&&<div className="ui-card ui-form">
   <div className="ui-chips">{kinds.map(k=><button key={k.id} className={form.kind===k.id?'active':''} onClick={()=>setForm({...form,kind:k.id})}>{k.label}</button>)}</div>
   <p className="ui-hint">{kinds.find(k=>k.id===form.kind)?.hint}</p>
   <div className="ui-form__grid">
    <label className="ui-field">Name<input className="ui-input" value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="e.g. Office insurance 2027"/></label>
    <label className="ui-field">Debit account<select className="ui-select" value={form.debit} onChange={e=>setForm({...form,debit:e.target.value})}><option value="">Choose</option>{accounts.map(a=><option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</select></label>
    <label className="ui-field">Credit account<select className="ui-select" value={form.credit} onChange={e=>setForm({...form,credit:e.target.value})}><option value="">Choose</option>{accounts.map(a=><option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</select></label>
    <label className="ui-field">Each month (RM)<input className="ui-input" inputMode="decimal" value={form.monthly} onChange={e=>setForm({...form,monthly:e.target.value})} placeholder="500.00"/></label>
    <label className="ui-field">Months<input className="ui-input" type="number" min={1} max={600} value={form.months} onChange={e=>setForm({...form,months:e.target.value})}/></label>
    <label className="ui-field">Start month<input className="ui-input" type="month" value={form.startMonth} onChange={e=>setForm({...form,startMonth:e.target.value})}/></label>
   </div>
   <div className="ui-row"><button className="ui-btn ui-btn--primary" disabled={busy||!form.name||!form.debit||!form.credit||!form.monthly} onClick={save}>Save schedule</button><button className="ui-btn ui-btn--ghost" onClick={()=>setForm(null)}>Cancel</button></div>
  </div>}
  <div className="ui-card ui-filelist">
   {schedules.map(s=>{const n=Math.min(s.months,Math.max(0,monthsBetween(s.startMonth,month)+1));return <div key={s.id} className="ui-file">
    <div className="ui-file__icon">{s.kind==='depreciation'?'DEP':s.kind==='accrual'?'ACC':s.kind==='prepayment'?'PRE':'DEF'}</div>
    <div className="ui-file__main"><strong>{s.name}</strong><small>Dr {nameOf(s.debit)} · Cr {nameOf(s.credit)} · {n}/{s.months} months</small><div className="ui-progress"><i style={{width:`${n/s.months*100}%`}}/></div></div>
    <span className="ui-mono ui-file__amt">{rm(s.monthly,s.currency)}/mo</span>
    <span className="ui-tag">{addMonths(s.startMonth,s.months-1)}</span>
    <button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label={`Remove ${s.name}`} disabled={busy} onClick={()=>run(()=>act('schedule',{remove:s.id}))}><Trash2 size={15}/></button>
   </div>})}
   {!schedules.length&&<div className="ui-empty">No schedules. Add insurance, rent paid in advance or depreciation once, and AI drafts the entry every month.</div>}
  </div>

  <div className="ui-spread"><h2 className="ui-h2">Close the month</h2><button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>setShowClose(v=>!v)}>{showClose?'Hide':'Show'} checks and lock</button></div>
  {showClose&&<div className="ui-legacy"><MonthEndClosePanel currency={currency} companyId={activeClientId}/></div>}
  {!showClose&&checks.length>0&&<div className="ui-card ui-filelist">{checks.filter(c=>c.status!=='pass').slice(0,5).map(c=><div key={c.id} className="ui-check-row"><span className={`ui-dot${c.status==='block'?' ui-dot--danger':' ui-dot--accent'}`}/><strong>{c.label}</strong><small>{c.detail}</small></div>)}
   {checks.every(c=>c.status==='pass')&&<div className="ui-empty">All checks pass. Open "checks and lock" to close {monthName(month)}.</div>}
   {checks.some(c=>c.status==='block')&&<button className="ui-btn ui-btn--soft ui-btn--sm ui-check-link" onClick={()=>navigate('inbox')}>Go to Inbox</button>}
  </div>}

  {drawer&&<ReviewDrawer item={drawer} onClose={()=>setDrawer(null)} onApprove={async()=>{await approveReview(drawer.id);setDrawer(null)}} onReject={async(note?:string)=>{await rejectReview(drawer.id,note);setDrawer(null)}}/>}
 </div>
}
