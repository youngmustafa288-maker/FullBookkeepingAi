import {useMemo,useState} from 'react'
import {Download,Search} from 'lucide-react'
import {useApp} from '../context/AppContext'
import {useBookkeeping} from '../bookkeeping/context'
import {caseKind,fileNameFor,labelFor,originalName} from '../lib/docTypes'
import {evidenceUrl,hasStoredFile} from '../lib/evidence'
import {makeZip,saveBlob} from '../lib/zip'
import {monthName,rm} from '../lib/clientSettings'

type Entry={id:string;name:string;original:string;evidence:string;kind:string;party:string;reference:string;date:string;amount:number;currency:string;status:'Exported'|'Approved'|'In review'}

const slug=(s:string)=>s.replace(/[^\w-]+/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'')

export function Files(){
 const {activeClientId,clients}=useApp()
 const {state}=useBookkeeping()
 const client=clients.find(c=>c.id===activeClientId)
 const [year,setYear]=useState(''),[month,setMonth]=useState(''),[kind,setKind]=useState('all'),[q,setQ]=useState(''),[busy,setBusy]=useState(''),[note,setNote]=useState('')

 const entries=useMemo(()=>{
  const exported=new Set((state.exports||[]).flatMap(e=>e.documentIds))
  const out:Entry[]=state.documents.filter(d=>d.status!=='rejected'&&d.evidence).map(d=>({id:d.id,name:fileNameFor(d,originalName(d.evidence)),original:originalName(d.evidence),evidence:d.evidence,kind:d.kind,party:d.party,reference:d.reference,date:d.date,amount:d.amount,currency:d.currency,status:exported.has(d.id)?'Exported':d.status==='approved'?'Approved':'In review'}))
  for(const c of state.cases.filter(c=>c.status==='pending'&&c.evidence)){
   const d=c.actions.find(a=>a.type==='document')?.payload||{}
   const date=String(d.date||c.fields.date||c.queuedAt.slice(0,10)),party=String(d.party||c.fields.party||'Unknown'),reference=String(d.reference||c.fields.reference||'')
   out.push({id:c.id,name:fileNameFor({date,party,reference},c.filename||originalName(c.evidence)),original:c.filename||originalName(c.evidence),evidence:c.evidence,kind:caseKind(c),party,reference,date,amount:Math.round(Number(d.amount||c.fields.amount||0)*100),currency:String(d.currency||'MYR'),status:'In review'})
  }
  return out.sort((a,b)=>b.date.localeCompare(a.date))
 },[state.documents,state.cases,state.exports])

 const years=[...new Set(entries.map(e=>e.date.slice(0,4)))].sort().reverse()
 const y=year||years[0]||''
 const months=[...new Set(entries.filter(e=>e.date.startsWith(y)).map(e=>e.date.slice(0,7)))].sort().reverse()
 const m=months.includes(month)?month:months[0]||''
 const search=q.trim().toLowerCase()
 const inMonth=search?entries.filter(e=>`${e.name} ${e.party} ${e.reference} ${e.original}`.toLowerCase().includes(search)):entries.filter(e=>e.date.startsWith(m))
 const kinds=[...new Set(inMonth.map(e=>e.kind))]
 const shown=inMonth.filter(e=>kind==='all'||e.kind===kind)

 async function fetchFile(e:Entry){
  const url=await evidenceUrl(e.evidence,120)
  if(!url)return null
  const res=await fetch(url);if(!res.ok)return null
  return new Uint8Array(await res.arrayBuffer())
 }
 async function download(e:Entry){
  setNote('')
  const url=await evidenceUrl(e.evidence,120)
  if(!url){setNote('This file was not stored (demo mode or old record).');return}
  window.open(url,'_blank','noopener')
 }
 async function zipMonth(){
  setBusy('zip');setNote('')
  try{
   const files:{name:string;data:Uint8Array<ArrayBuffer>}[]=[]
   for(const e of shown){const data=hasStoredFile(e.evidence)?await fetchFile(e):null;if(data)files.push({name:`${slug(labelFor(e.kind))}/${e.name}`,data})}
   if(!files.length){setNote('No stored files to download for this month.');return}
   saveBlob(makeZip(files),`${slug(client?.name||'client')}_${m||'files'}.zip`)
   if(files.length<shown.length)setNote(`${shown.length-files.length} file(s) were not stored, so they are not in the ZIP.`)
  }finally{setBusy('')}
 }

 return <div className="ui-section">
  <div className="ui-head">
   <div><p className="ui-kicker">{client?.name} · kept 7 years</p><h1 className="ui-h1">Files</h1></div>
   <label className="ui-search"><Search size={16}/><input className="ui-input" placeholder="Search name, supplier, reference" value={q} onChange={e=>setQ(e.target.value)}/></label>
  </div>

  {!entries.length?<div className="ui-empty">No files yet. Drop documents in the Inbox and they will be filed here by year, month and type.</div>:<>
   {!search&&<>
    {years.length>1&&<div className="ui-pills">{years.map(v=><button key={v} className={v===y?'active':''} onClick={()=>{setYear(v);setMonth('');setKind('all')}}>{v}</button>)}</div>}
    <div className="ui-folders">{months.map(v=>{const n=entries.filter(e=>e.date.startsWith(v)).length;return <button key={v} className={`ui-folder${v===m?' active':''}`} onClick={()=>{setMonth(v);setKind('all')}}>
     <span className="ui-folder__tab"/><strong>{monthName(v)}</strong><small>{n} file{n===1?'':'s'}</small>
    </button>})}</div>
   </>}

   <div className="ui-spread">
    <div className="ui-chips">
     <button className={kind==='all'?'active':''} onClick={()=>setKind('all')}>All<small>{inMonth.length}</small></button>
     {kinds.map(k=><button key={k} className={kind===k?'active':''} onClick={()=>setKind(k)}>{labelFor(k)}<small>{inMonth.filter(e=>e.kind===k).length}</small></button>)}
    </div>
    {!search&&<button className="ui-btn ui-btn--white" disabled={busy==='zip'||!shown.length} onClick={zipMonth}><Download size={16}/>{busy==='zip'?'Preparing…':'Download month (ZIP)'}</button>}
   </div>
   {note&&<div className="ui-alert ui-alert--info">{note}</div>}

   <div className="ui-card ui-filelist">
    {shown.map(e=><div key={e.id} className="ui-file">
     <div className="ui-file__icon">{(e.name.split('.').pop()||'').slice(0,4).toUpperCase()||'FILE'}</div>
     <div className="ui-file__main"><strong className="ui-mono">{e.name}</strong><small>{labelFor(e.kind)} · {e.party}{e.original!==e.name?` · was ${e.original}`:''}</small></div>
     <span className="ui-mono ui-file__amt">{rm(e.amount,e.currency)}</span>
     <span className={`ui-tag${e.status==='Exported'?' ui-tag--dark':e.status==='In review'?' ui-tag--accent':''}`}>{e.status}</span>
     <button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label={`Download ${e.name}`} onClick={()=>download(e)}><Download size={15}/></button>
    </div>)}
    {!shown.length&&<div className="ui-empty">Nothing matches.</div>}
   </div>
  </>}
 </div>
}
