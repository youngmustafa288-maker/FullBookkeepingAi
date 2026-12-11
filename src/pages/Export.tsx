import {useMemo,useState} from 'react'
import {ArrowRight,Check,ChevronDown,Download,FileText} from 'lucide-react'
import {useApp} from '../context/AppContext'
import {useBookkeeping} from '../bookkeeping/context'
import {AiMark} from '../components/AiButton'
import {DocViewer} from '../components/DocViewer'
import {labelFor,kindOrder} from '../lib/docTypes'
import {monthName,readSetting,rm,softwareName,softwares,writeSetting} from '../lib/clientSettings'
import {planExport,partyList,toBlob,type ExportFile,type ExportIssue} from '../lib/exporters'
import {partyTable} from '../lib/listImport'
import {readSection,writeSection} from '../lib/clientSettings'
import {ListViewer} from '../components/ListViewer'
import {makeZip,saveBlob} from '../lib/zip'
import type {PageId} from '../types'

export function ExportPage({navigate}:{navigate:(p:PageId)=>void}){
 const {reviews,activeClientId,clients}=useApp()
 const {state,act,busy,error:bookError}=useBookkeeping()
 const client=clients.find(c=>c.id===activeClientId)
 const software=readSetting(state.contexts.profile,'accounting_software')||''
 const [onlyNew,setOnlyNew]=useState(true),[month,setMonth]=useState('all'),[off,setOff]=useState<Set<string>>(new Set()),[open,setOpen]=useState(''),[working,setWorking]=useState(false),[problem,setProblem]=useState(''),[done,setDone]=useState(''),[openType,setOpenType]=useState<string|null>(null),[viewing,setViewing]=useState<Entry|null>(null)

 const exportedDocs=useMemo(()=>new Set((state.exports||[]).flatMap(e=>e.documentIds)),[state.exports])
 const exportedJournals=useMemo(()=>new Set((state.exports||[]).flatMap(e=>e.journalIds)),[state.exports])
 const months=[...new Set(state.documents.filter(d=>d.status==='approved'&&!d.opening).map(d=>d.date.slice(0,7)))].sort().reverse()
 const inScope=(date:string)=>month==='all'||date.startsWith(month)
 const docs=state.documents.filter(d=>d.status==='approved'&&!d.opening&&inScope(d.date)&&(!onlyNew||!exportedDocs.has(d.id)))
 const adjustments=state.journals.filter(j=>j.kind==='adjustment'&&inScope(j.date)&&(!onlyNew||!exportedJournals.has(j.id)))
 const docMonths=[...docs.reduce((m,d)=>m.set(d.date.slice(0,7),(m.get(d.date.slice(0,7))||0)+1),new Map<string,number>())].sort((x,y)=>y[0].localeCompare(x[0]))
 const kinds=kindOrder.filter(k=>docs.some(d=>d.kind===k))
 const tiles=[...kinds.map(k=>({id:k,label:labelFor(k),count:docs.filter(d=>d.kind===k).length,total:docs.filter(d=>d.kind===k).reduce((n,d)=>n+d.amount,0)})),
  ...(adjustments.length?[{id:'adjustment',label:labelFor('adjustment'),count:adjustments.length,total:adjustments.reduce((n,j)=>n+j.debitTotal,0)}]:[])]

 type Entry={id:string;date:string;party:string;reference:string;evidence:string;page:number|null;amount:number;accounts:string}
 const control=new Set([state.controlAccounts?.customer,state.controlAccounts?.supplier,...Object.values(state.controlAccounts?.banks||{})].filter(Boolean) as string[])
 const lineText=(lines:{code:string;name:string;debit:number;credit:number}[])=>lines.map(l=>`${l.debit?'Dr':'Cr'} ${l.code} ${l.name}`).join(' · ')
 const entriesFor=(id:string):Entry[]=>id==='adjustment'
  ?adjustments.map(j=>({id:j.id,date:j.date,party:j.description||'Month-end entry',reference:j.reference,evidence:'',page:null,amount:j.debitTotal,accounts:lineText(j.lines)}))
  :docs.filter(d=>d.kind===id).sort((x,y)=>x.date.localeCompare(y.date)).map(d=>{const j=state.journals.find(x=>x.sourceDocumentId===d.id);return {id:d.id,date:d.date,party:d.party,reference:d.reference,evidence:d.evidence,page:d.page??null,amount:d.amount,accounts:j?lineText([...j.lines].sort((x,y)=>Number(control.has(x.code))-Number(control.has(y.code)))):''}})
 const chosenDocs=docs.filter(d=>!off.has(d.kind)).map(d=>d.id)
 const chosenJournals=off.has('adjustment')?[]:adjustments.map(j=>j.id)

 const plan=useMemo(()=>software?planExport(state,software,chosenDocs,chosenJournals,client?.name):null,[state,software,chosenDocs.join(),chosenJournals.join(),client?.name])
 const waiting=reviews.filter(r=>r.clientId===activeClientId&&!r.readOnly).length
 const unmatched=state.bankRows.filter(r=>!state.matches.some(m=>m.bankId===r.id)).length
 const blocks=plan?.issues.filter(i=>i.level==='block')||[],warns=plan?.issues.filter(i=>i.level==='warn')||[]
 const checklist=[
  {ok:waiting===0,text:waiting?`${waiting} item${waiting===1?'':'s'} still in the Inbox`:'Inbox is clear',go:'inbox' as PageId},
  {ok:unmatched===0,text:unmatched?`${unmatched} bank line${unmatched===1?'':'s'} not matched yet`:'Bank lines all matched',go:'bank' as PageId},
  {ok:blocks.length===0,text:blocks.length?`${blocks.length} document${blocks.length===1?' has':'s have'} no journal`:'Every document has a journal',go:'inbox' as PageId},
  {ok:!plan?.newSuppliers.length&&!plan?.newCustomers.length,text:plan&&(plan.newSuppliers.length+plan.newCustomers.length)?`${plan.newSuppliers.length+plan.newCustomers.length} new supplier or customer to create first`:'All suppliers and customers known',go:'setup' as PageId},
 ]

 const pick=(id:string)=>run(()=>act('context',{slot:'profile',content:writeSetting(state.contexts.profile,'accounting_software',id)}))
 async function run(f:()=>Promise<unknown>){setProblem('');try{await f()}catch(e){setProblem(e instanceof Error?e.message:'That did not work.')}}
 const generate=()=>run(async()=>{
  if(!plan?.files.length)return
  setWorking(true);setDone('')
  try{
   const blobs=await Promise.all(plan.files.map(async f=>({f,blob:await toBlob(f)})))
   if(blobs.length===1)saveBlob(blobs[0].blob,blobs[0].f.name)
   else saveBlob(makeZip(await Promise.all(blobs.map(async b=>({name:b.f.name,data:new Uint8Array(await b.blob.arrayBuffer())})))),`${(client?.name||'client').replace(/[^\w-]+/g,'-')}_export.zip`)
   const documentIds=[...new Set(plan.files.flatMap(f=>f.documentIds))]
   const linked=state.journals.filter(j=>j.sourceDocumentId&&documentIds.includes(j.sourceDocumentId)).map(j=>j.id)
   await act('export',{software,documentIds,journalIds:[...new Set([...plan.files.flatMap(f=>f.journalIds),...linked])],files:plan.files.map(f=>f.name)})
   setDone(`Downloaded ${plan.files.length} file${plan.files.length===1?'':'s'}. Import ${plan.files.length===1?'it':'them'} into ${softwareName(software)}.`)
  }finally{setWorking(false)}
 })

 return <div className="ui-section">
  <div className="ui-head">
   <div><p className="ui-kicker">{client?.name} · {docs.length+adjustments.length} ready</p><h1 className="ui-h1">Export</h1></div>
   <div className="ui-row">
    <select className="ui-select" value={month} onChange={e=>setMonth(e.target.value)} aria-label="Period"><option value="all">All months</option>{months.map(m=><option key={m} value={m}>{monthName(m)}</option>)}</select>
    <button className={`ui-toggle${onlyNew?' on':''}`} onClick={()=>setOnlyNew(v=>!v)}><i>{onlyNew&&<Check size={12}/>}</i>Only new</button>
   </div>
  </div>

  {docMonths.length>1&&<div className="ui-small ui-muted">Includes {docMonths.map(([m,n])=>`${monthName(m)} (${n})`).join(' · ')}. Each entry keeps its own date, so it lands in the right month in {softwareName(software)}.</div>}

  <div className="ui-card ui-form">
   <h2 className="ui-h2"><b>1</b>Your accounting software</h2>
   <div className="ui-chips ui-chips--wrap">{softwares.map(s=><button key={s.id} className={software===s.id?'active':''} disabled={busy} onClick={()=>pick(s.id)}>{s.name}<small>{s.file}</small></button>)}</div>
   {!software&&<p className="ui-hint">Pick one. It is saved for this client.</p>}
  </div>

  {software&&<>
   <div className="ui-card ui-form">
    <h2 className="ui-h2"><b>2</b>Before you export</h2>
    <div className="ui-checklist">{checklist.map(c=><div key={c.text} className={`ui-checklist__item${c.ok?' ok':''}`}>
     <span className="ui-checklist__tick">{c.ok?<Check size={13}/>:'!'}</span><span>{c.text}</span>
     {!c.ok&&<button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>navigate(c.go)}>Fix<ArrowRight size={14}/></button>}
    </div>)}</div>
   </div>

   <div className="ui-card ui-form">
    <div className="ui-spread"><h2 className="ui-h2"><b>3</b>What to export</h2><span className="ui-hint">Tick what goes in. Open a type to see each entry and its document.</span></div>
    {tiles.length?<div className="ui-types">{tiles.map(t=>{const isOpen=openType===t.id,on=!off.has(t.id);return <div key={t.id} className={`ui-type${on?' on':''}${isOpen?' open':''}`}>
     <div className="ui-type__row">
      <button className="ui-type__tick" aria-label={`${on?'Leave out':'Include'} ${t.label}`} onClick={()=>setOff(s=>{const n=new Set(s);n.has(t.id)?n.delete(t.id):n.add(t.id);return n})}>{on&&<Check size={12}/>}</button>
      <button className="ui-type__name" aria-expanded={isOpen} onClick={()=>setOpenType(isOpen?null:t.id)}>
       <strong>{t.label}</strong><small>{t.count} entr{t.count===1?'y':'ies'}</small>
       <span className="ui-mono">{rm(t.total,client?.currency)}</span><ChevronDown size={16} className="ui-step-chev"/>
      </button>
     </div>
     {isOpen&&<div className="ui-type__entries">{entriesFor(t.id).map(e=><div key={e.id} className="ui-type__entry">
      <span className="ui-mono ui-ledger__date">{e.date}</span>
      <span className="ui-ledger__desc"><strong>{e.party}</strong>
       {e.evidence?<button className="ui-doclink" onClick={()=>setViewing(e)}><FileText size={13}/>{e.reference}{e.page?` · p.${e.page}`:''}</button>:<small>{e.reference}</small>}
      </span>
      <span className="ui-type__acct">{e.accounts||<em>No journal yet</em>}</span>
      <span className="ui-mono">{rm(e.amount,client?.currency)}</span>
     </div>)}</div>}
    </div>})}</div>:<div className="ui-empty">{onlyNew?'Everything approved is already exported. Untick "Only new" to see it.':'Nothing approved yet.'}</div>}
   </div>
   {viewing&&<DocViewer evidence={viewing.evidence} page={viewing.page} title={`${viewing.party} · ${viewing.reference}`} onClose={()=>setViewing(null)}/>}

   {plan&&plan.files.length>0&&<div className="ui-card ui-form">
    <h2 className="ui-h2"><b>4</b>Files for {softwareName(software)}</h2>
    {!plan.confirmed&&<p className="ui-hint">Do one test import first and check the columns match your {softwareName(software)} template.</p>}
    <div className="ui-filelist">{plan.files.map(f=><FileRow key={f.name} f={f} open={open===f.name} toggle={()=>setOpen(open===f.name?'':f.name)}/>)}</div>
    {warns.map(w=>/^(sup|cus)-/.test(w.id)?<PartyFix key={w.id} issue={w}/>:<div key={w.id} className="ui-alert ui-alert--info">{w.text}</div>)}
    {blocks.length>0&&<div className="ui-alert">Left out until they have a journal: {blocks.map(b=>b.text.split(' has no journal')[0]).join(', ')}.</div>}
    {problem&&problem!==bookError&&<div className="ui-alert">{problem}</div>}
    <div className="ui-row"><button className="ui-btn ui-btn--primary ui-btn--lg" disabled={working||busy} onClick={generate}><Download size={17}/>{working?'Preparing…':`Export to ${softwareName(software)}`}</button></div>
   </div>}
  </>}

  {done&&<div className="ui-card ui-recon-ai"><span className="ui-ai-mark"><AiMark/></span><div><strong>{done}</strong><p>Marked as exported, so they will not be exported twice.</p></div></div>}
  {(state.exports||[]).length>0&&<><h2 className="ui-h2">Export history</h2>
   <div className="ui-card ui-filelist">{(state.exports||[]).slice().reverse().map(e=><div key={e.id} className="ui-file">
    <div className="ui-file__icon">{e.files.length}</div>
    <div className="ui-file__main"><strong>{softwareName(e.software)} · {e.documentIds.length} documents{e.journalIds.length?` · ${e.journalIds.length} journals`:''}</strong><small>{e.files.join(', ')}</small></div>
    <span className="ui-mono ui-file__amt">{e.exportedAt.slice(0,10)}</span><span className="ui-tag">{e.exportedBy}</span><span/>
   </div>)}</div></>}
 </div>
}

function FileRow({f,open,toggle}:{f:ExportFile;open:boolean;toggle:()=>void}){
 const rows=f.rows.map(r=>Object.fromEntries(f.columns.map(c=>[c,String(r[c]??'')])))
 return <div className="ui-exportfile">
  <button className="ui-file" onClick={toggle}>
   <div className="ui-file__icon">{f.format.toUpperCase()}</div>
   <div className="ui-file__main"><strong className="ui-mono">{f.name}</strong><small>{f.rows.length} row{f.rows.length===1?'':'s'} · {f.columns.length} columns</small></div>
   <span/><span className="ui-tag">Preview</span><span/>
  </button>
  {open&&<ListViewer title={f.name} subtitle={`${f.rows.length} row${f.rows.length===1?'':'s'} · as it will be exported`} columns={f.columns} rows={rows} right={f.columns.filter(c=>/amount|debit|credit|total|tax|price/i.test(c))} fileName={f.name.replace(/\.[a-z]+$/i,'')} onClose={toggle}/>}
 </div>
}

/** "X is not in the supplier list": add it with the code the client uses in their software. */
function PartyFix({issue}:{issue:ExportIssue}){
 const {state,act,busy}=useBookkeeping()
 const supplier=issue.id.startsWith('sup-'),heading=supplier?'Suppliers':'Customers'
 const name=issue.id.replace(/^(sup|cus)-/,'')
 const list=partyList(state.contexts.vendors,heading)
 const next=()=>{const prefix=supplier?'S':'C';let n=list.size+1;const codes=new Set(list.values());while(codes.has(`${prefix}${String(n).padStart(3,'0')}`))n++;return `${prefix}${String(n).padStart(3,'0')}`}
 const [editing,setEditing]=useState(false),[code,setCode]=useState(next),[err,setErr]=useState('')
 const save=async()=>{
  setErr('')
  try{
   // Add one row to the list as saved (names keep their own spelling).
   const section=readSection(state.contexts.vendors,heading).trim()
   const row=`| ${code.trim().replace(/\|/g,'/')} | ${name.replace(/\|/g,'/')} |`
   await act('context',{slot:'vendors',content:writeSection(state.contexts.vendors,heading,section?`${section}\n${row}`:partyTable([{code:code.trim(),name}]))})
  }catch(e){setErr(e instanceof Error?e.message:'Could not save.')}
 }
 return <div className="ui-alert ui-alert--info" style={{display:'grid',gap:8}}>
  <div className="ui-spread" style={{gap:8,flexWrap:'wrap'}}><span>{issue.text}</span>
   {!editing&&<button className="ui-btn ui-btn--white ui-btn--sm" onClick={()=>setEditing(true)}>Add to {supplier?'supplier':'customer'} list</button>}</div>
  {editing&&<div className="ui-row" style={{gap:8,flexWrap:'wrap',alignItems:'end'}}>
   <label className="ui-field" style={{width:200}}>Code in your software<input className="ui-input" value={code} onChange={e=>setCode(e.target.value)} placeholder="e.g. 400-K001"/></label>
   <span className="ui-hint" style={{paddingBottom:10}}>for <b>{name}</b></span>
   <button className="ui-btn ui-btn--primary ui-btn--sm" disabled={busy||!code.trim()} onClick={()=>void save()}>Save</button>
   <button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>setEditing(false)}>Cancel</button>
  </div>}
  {err&&<div className="ui-card-error">{err}</div>}
 </div>
}
