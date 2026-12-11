import {useMemo,useState} from 'react'
import {ChevronRight,Download,Eye,FileSpreadsheet,Search} from 'lucide-react'
import {DocViewer} from '../components/DocViewer'
import {DocThumb} from '../components/DocThumb'
import {useSharedMonth} from '../components/MonthChips'
import {useApp} from '../context/AppContext'
import {useBookkeeping} from '../bookkeeping/context'
import {caseKind,fileNameFor,labelFor,originalName} from '../lib/docTypes'
import {evidenceUrl,hasStoredFile} from '../lib/evidence'
import {makeZip,saveBlob} from '../lib/zip'
import {monthName,rm} from '../lib/clientSettings'

type Status='Exported'|'Approved'|'In review'|'Rejected'
type Entry={id:string;caseId:string;name:string;original:string;evidence:string;kind:string;party:string;reference:string;date:string;amount:number;currency:string;status:Status;uploaded:string;edited:boolean;editedBy:string;approvedBy:string;approvedAt:string;note:string}

const slug=(s:string)=>s.replace(/[^\w-]+/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'')
const when=(t:string)=>t?t.slice(0,16).replace('T',' '):''
const reasonOf=(c:object)=>String((c as Record<string,unknown>).rejectionReason||'')
const XLSX='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export function Files(){
 const {activeClientId,clients}=useApp()
 const {state}=useBookkeeping()
 const client=clients.find(c=>c.id===activeClientId)
 const [picked]=useSharedMonth()
 const [year,setYear]=useState(picked!=='all'?picked.slice(0,4):''),[month,setMonth]=useState(picked!=='all'?picked:''),[kind,setKind]=useState(''),[q,setQ]=useState(''),[busy,setBusy]=useState(''),[note,setNote]=useState(''),[view,setView]=useState<'folders'|'uploads'>('folders'),[viewing,setViewing]=useState<Entry|null>(null)

 /** Every file with its review history: who approved it, whether it was edited, and so on. */
 const entries=useMemo(()=>{
  const exported=new Set((state.exports||[]).flatMap(e=>e.documentIds))
  const audit=state.audit||[]
  const editsFor=(caseId:string,docId:string)=>audit.filter(a=>(a.type==='edit-case'&&a.payload.caseId===caseId)||(a.type==='edit'&&a.payload.documentId===docId))
  const out:Entry[]=[]
  for(const d of state.documents.filter(d=>d.evidence)){
   const caseId=d.id.includes(':action:')?d.id.split(':action:')[0]:''
   const c=state.cases.find(x=>x.id===caseId),edits=editsFor(caseId,d.id)
   const approved=audit.find(a=>a.type==='approve'&&a.payload.documentId===d.id)
   out.push({id:d.id,caseId,name:fileNameFor(d,originalName(d.evidence)),original:c?.filename||originalName(d.evidence),evidence:d.evidence,kind:d.kind,party:d.party,reference:d.reference,date:d.date,amount:d.amount,currency:d.currency,
    status:d.status==='rejected'?'Rejected':exported.has(d.id)?'Exported':d.status==='approved'?'Approved':'In review',
    uploaded:c?.queuedAt||audit.find(a=>a.id===d.id)?.timestamp||'',edited:edits.length>0,editedBy:edits[edits.length-1]?.actor||'',approvedBy:(d.approvedBy||'')+(audit.some(a=>a.type==='approve-case'&&a.payload.caseId===caseId&&a.payload.auto)?' (auto)':''),approvedAt:approved?.timestamp||'',note:d.note||''})
  }
  for(const c of state.cases.filter(c=>c.evidence&&c.status!=='approved')){
   // A card replaced after the user answered the AI is not a separate file.
   if(c.status==='rejected'&&/^Replaced after your answer/.test(reasonOf(c)))continue
   const d=c.actions.find(a=>a.type==='document')?.payload||{},edits=editsFor(c.id,'')
   const date=String(d.date||c.fields.date||c.queuedAt.slice(0,10)),party=String(d.party||c.fields.party||'Unknown'),reference=String(d.reference||c.fields.reference||'')
   out.push({id:c.id,caseId:c.id,name:fileNameFor({date,party,reference},c.filename||originalName(c.evidence)),original:c.filename||originalName(c.evidence),evidence:c.evidence,kind:caseKind(c),party,reference,date,amount:Math.round(Number(d.amount||c.fields.amount||0)*100),currency:String(d.currency||'MYR'),
    status:c.status==='rejected'?'Rejected':'In review',uploaded:c.queuedAt,edited:edits.length>0,editedBy:edits[edits.length-1]?.actor||'',approvedBy:'',approvedAt:'',note:c.status==='rejected'?reasonOf(c):''})
  }
  return out.sort((a,b)=>b.date.localeCompare(a.date))
 },[state.documents,state.cases,state.exports,state.audit])

 const live=entries.filter(e=>e.status!=='Rejected')
 const years=[...new Set(live.map(e=>e.date.slice(0,4)))].sort().reverse()
 const months=year?[...new Set(live.filter(e=>e.date.startsWith(year)).map(e=>e.date.slice(0,7)))].sort().reverse():[]
 const inMonth=month?live.filter(e=>e.date.startsWith(month)):[]
 const kinds=[...new Set(inMonth.map(e=>e.kind))].sort((a,b)=>labelFor(a).localeCompare(labelFor(b)))
 const search=q.trim().toLowerCase()
 const shown=search?live.filter(e=>`${e.name} ${e.party} ${e.reference} ${e.original}`.toLowerCase().includes(search)):kind?inMonth.filter(e=>e.kind===kind):[]
 const uploads=[...new Map(entries.slice().sort((a,b)=>b.uploaded.localeCompare(a.uploaded)).map(e=>[e.evidence,e] as [string,Entry])).values()].sort((a,b)=>b.uploaded.localeCompare(a.uploaded))
 const go=(y='',m='',k='')=>{setYear(y);setMonth(m);setKind(k);setNote('')}

 async function fetchFile(e:Entry){
  const url=await evidenceUrl(e.evidence,120)
  if(!url)return null
  const res=await fetch(url);if(!res.ok)return null
  return new Uint8Array(await res.arrayBuffer())
 }
 async function download(e:Entry){
  setNote('')
  const url=await evidenceUrl(e.evidence,120)
  if(!url){setNote('This file was not stored (old record).');return}
  window.open(url,'_blank','noopener')
 }

 /** The month's log: one row per file, plus every change made to those files. */
 async function buildLog(m:string){
  const ExcelJS=(await import('exceljs')).default
  const book=new ExcelJS.Workbook(),rows=entries.filter(e=>e.date.startsWith(m))
  const sheet=book.addWorksheet('Files')
  sheet.columns=[{header:'Date',key:'date',width:12},{header:'File',key:'name',width:44},{header:'Uploaded as',key:'original',width:30},{header:'Type',key:'type',width:20},{header:'Party',key:'party',width:28},{header:'Reference',key:'reference',width:18},{header:'Amount',key:'amount',width:14},{header:'Currency',key:'currency',width:9},{header:'Status',key:'status',width:11},{header:'Edited',key:'edited',width:8},{header:'Edited by',key:'editedBy',width:22},{header:'Approved by',key:'approvedBy',width:22},{header:'Approved on',key:'approvedAt',width:17},{header:'Uploaded on',key:'uploaded',width:17},{header:'Note',key:'note',width:36}]
  for(const e of rows)sheet.addRow({...e,type:labelFor(e.kind),amount:e.amount/100,edited:e.edited?'Yes':'No',approvedAt:when(e.approvedAt),uploaded:when(e.uploaded)})
  sheet.getColumn('amount').numFmt='#,##0.00'
  const ids=new Set(rows.flatMap(e=>[e.id,e.caseId]).filter(Boolean)),byId=new Map(rows.flatMap(e=>[[e.id,e],[e.caseId,e]] as [string,Entry][]))
  const names:Record<string,string>={'stage-case':'AI read file','edit-case':'Edited','edit':'Edited','approve-case':'Approved','approve':'Approved','reject-case':'Rejected','reject':'Rejected','export':'Exported'}
  const log=book.addWorksheet('Activity')
  log.columns=[{header:'When',key:'when',width:17},{header:'Action',key:'action',width:14},{header:'By',key:'by',width:24},{header:'File',key:'file',width:44},{header:'Details',key:'details',width:50}]
  for(const a of state.audit||[]){
   const p=a.payload as Record<string,unknown>
   const ref=a.type==='stage-case'?a.id:String(p.caseId||p.documentId||'')
   const docs=a.type==='export'&&Array.isArray(p.documentIds)?(p.documentIds as string[]).filter(id=>ids.has(id)):[]
   if(!names[a.type]||(!ids.has(ref)&&!docs.length))continue
   if(a.type==='approve'&&String(p.documentId||'').includes(':action:'))continue // already logged as the case approval
   const e=byId.get(ref)||byId.get(docs[0])
   const details=a.type==='edit-case'||a.type==='edit'?Object.entries((p.fields as object)||p).filter(([k])=>!['caseId','documentId','journals'].includes(k)).map(([k,v])=>`${k}: ${String(v)}`).join(', ').slice(0,300)
    :a.type==='reject-case'||a.type==='reject'?String(p.reason||''):a.type==='export'?`${docs.length} file(s)`:''
   log.addRow({when:when(a.timestamp),action:a.type==='approve-case'&&p.auto?'Auto-approved':names[a.type],by:a.type==='stage-case'?'AI':a.actor,file:e?.name||'',details})
  }
  for(const s of [sheet,log]){s.getRow(1).font={bold:true};s.views=[{state:'frozen',ySplit:1}]}
  return new Uint8Array(await book.xlsx.writeBuffer() as ArrayBuffer)
 }
 const logName=(m:string)=>`Log_${slug(client?.name||'client')}_${m}.xlsx`
 async function downloadLog(m:string){
  setBusy('log');setNote('')
  try{saveBlob(new Blob([await buildLog(m)],{type:XLSX}),logName(m))}
  catch{setNote('Could not build the log. Try again.')}
  finally{setBusy('')}
 }
 async function zipMonth(){
  setBusy('zip');setNote('')
  try{
   const files:{name:string;data:Uint8Array}[]=[{name:logName(month),data:await buildLog(month)}]
   let missing=0
   for(const e of inMonth){const data=hasStoredFile(e.evidence)?await fetchFile(e):null;if(data)files.push({name:`${slug(labelFor(e.kind))}/${e.name}`,data});else missing++}
   saveBlob(makeZip(files),`${slug(client?.name||'client')}_${month}.zip`)
   if(missing)setNote(`${missing} file(s) were not stored, so they are not in the ZIP.`)
  }finally{setBusy('')}
 }

 const folder=(key:string,title:string,count:number,onClick:()=>void)=><button key={key} className="ui-folder active" onClick={onClick}>
  <span className="ui-folder__tab"/><strong>{title}</strong><small>{count} file{count===1?'':'s'}</small>
 </button>

 return <div className="ui-section">
  <div className="ui-head">
   <div><p className="ui-kicker">{client?.name}</p><h1 className="ui-h1">Files</h1></div>
   <label className="ui-search"><Search size={16}/><input className="ui-input" placeholder="Search name, supplier, reference" value={q} onChange={e=>setQ(e.target.value)}/></label>
  </div>

  <div className="ui-pills" role="tablist">
   <button role="tab" aria-selected={view==='folders'} className={view==='folders'?'active':''} onClick={()=>setView('folders')}>Folders</button>
   <button role="tab" aria-selected={view==='uploads'} className={view==='uploads'?'active':''} onClick={()=>setView('uploads')}>My uploads {uploads.length}</button>
  </div>
  {viewing&&<DocViewer evidence={viewing.evidence} title={viewing.original} onClose={()=>setViewing(null)}/>}

  {view==='uploads'?<div className="ui-card ui-filelist">
   {uploads.filter(e=>!search||`${e.original} ${e.name} ${e.party} ${e.reference}`.toLowerCase().includes(search)).map(e=><div key={e.evidence} className="ui-file ui-file--open" role="button" tabIndex={0} title="View file" onClick={()=>setViewing(e)} onKeyDown={k=>{if(k.key==='Enter')setViewing(e)}}>
    <DocThumb evidence={e.evidence} name={e.original}/>
    <div className="ui-file__main"><strong>{e.original}</strong><small>Uploaded {when(e.uploaded)||'—'} · {labelFor(e.kind)} · {e.party}{e.status==='Rejected'&&e.note?` · ${e.note}`:''}</small></div>
    <span className="ui-mono ui-file__amt">{e.amount?rm(e.amount,e.currency):''}</span>
    <span className={`ui-tag${e.status==='Exported'?' ui-tag--dark':e.status==='In review'?' ui-tag--accent':''}`}>{e.status}</span>
    <button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label={`View ${e.original}`} onClick={k=>{k.stopPropagation();setViewing(e)}}><Eye size={15}/></button>
    <button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label={`Download ${e.original}`} onClick={k=>{k.stopPropagation();void download(e)}}><Download size={15}/></button>
   </div>)}
   {!uploads.length&&<div className="ui-empty">No uploads yet. Drop documents in the Inbox.</div>}
  </div>
  :!live.length?<div className="ui-empty">No files yet. Drop documents in the Inbox and they will be filed here by year, month and type.</div>:<>
   {!search&&<div className="ui-spread">
    <nav className="ui-crumbs" aria-label="Folder path">
     {year?<button onClick={()=>go()}>All years</button>:<strong>All years</strong>}
     {year&&<><ChevronRight size={14}/>{month?<button onClick={()=>go(year)}>{year}</button>:<strong>{year}</strong>}</>}
     {month&&<><ChevronRight size={14}/>{kind?<button onClick={()=>go(year,month)}>{monthName(month)}</button>:<strong>{monthName(month)}</strong>}</>}
     {kind&&<><ChevronRight size={14}/><strong>{labelFor(kind)}</strong></>}
    </nav>
    {month&&<button className="ui-btn ui-btn--white" disabled={busy==='zip'} onClick={zipMonth}><Download size={16}/>{busy==='zip'?'Preparing…':'Download month (ZIP)'}</button>}
   </div>}
   {note&&<div className="ui-alert ui-alert--info">{note}</div>}

   {!search&&!year&&<div className="ui-folders">{years.map(y=>folder(y,y,live.filter(e=>e.date.startsWith(y)).length,()=>go(y)))}</div>}
   {!search&&year&&!month&&<div className="ui-folders">{months.map(m=>folder(m,monthName(m),live.filter(e=>e.date.startsWith(m)).length,()=>go(year,m)))}</div>}
   {!search&&month&&!kind&&<div className="ui-folders">
    {kinds.map(k=>folder(k,labelFor(k),inMonth.filter(e=>e.kind===k).length,()=>go(year,month,k)))}
    <button className="ui-folder active ui-folder--log" disabled={busy==='log'} onClick={()=>void downloadLog(month)} title="Excel list of every file this month: approved, edited, rejected, exported">
     <span className="ui-folder__tab"/><strong style={{display:'flex',alignItems:'center',gap:6}}><FileSpreadsheet size={15}/>Log</strong><small>{busy==='log'?'Preparing…':'Excel · approvals & edits'}</small>
    </button>
   </div>}

   {(search||kind)&&<div className="ui-card ui-filelist">
    {shown.map(e=><div key={e.id} className="ui-file ui-file--open" role="button" tabIndex={0} title="View file" onClick={()=>setViewing(e)} onKeyDown={k=>{if(k.key==='Enter')setViewing(e)}}>
     <DocThumb evidence={e.evidence} name={e.original}/>
     <div className="ui-file__main"><strong className="ui-mono">{e.name}</strong><small>{labelFor(e.kind)} · {e.party}{e.edited?' · edited':''}{e.original!==e.name?` · was ${e.original}`:''}</small></div>
     <span className="ui-mono ui-file__amt">{rm(e.amount,e.currency)}</span>
     <span className={`ui-tag${e.status==='Exported'?' ui-tag--dark':e.status==='In review'?' ui-tag--accent':''}`}>{e.status}</span>
     <button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label={`View ${e.name}`} onClick={k=>{k.stopPropagation();setViewing(e)}}><Eye size={15}/></button>
     <button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label={`Download ${e.name}`} onClick={k=>{k.stopPropagation();void download(e)}}><Download size={15}/></button>
    </div>)}
    {!shown.length&&<div className="ui-empty">Nothing matches.</div>}
   </div>}
  </>}
 </div>
}
