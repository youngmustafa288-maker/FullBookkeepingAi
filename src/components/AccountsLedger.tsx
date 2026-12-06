import {useMemo,useState} from 'react'
import {ChevronDown,FileText} from 'lucide-react'
import type {BookState,JournalEntry} from '../bookkeeping/engine.mjs'
import {DocViewer} from './DocViewer'
import {rm} from '../lib/clientSettings'
import {originalName} from '../lib/docTypes'

interface Entry{journal:JournalEntry;debit:number;credit:number;party:string;evidence:string;page:number|null;docRef:string}
interface Account{code:string;name:string;tag:string;debit:number;credit:number;entries:Entry[]}

/** Every account touched by the given journals, AR and AP first, each with its entries and source documents. */
export function AccountsLedger({state,journals,currency}:{state:BookState;journals:JournalEntry[];currency?:string}){
 const [open,setOpen]=useState<string|null>(null),[viewing,setViewing]=useState<Entry|null>(null)
 const accounts=useMemo(()=>{
  const c:{customer?:string;supplier?:string;banks?:Record<string,string>}=state.controlAccounts||{},banks=new Set(Object.values(c.banks||{}))
  const tagOf=(code:string)=>code===c.customer?'AR':code===c.supplier?'AP':banks.has(code)?'Bank':''
  const map=new Map<string,Account>()
  for(const j of journals){
   const doc=j.sourceDocumentId?state.documents.find(d=>d.id===j.sourceDocumentId):undefined
   for(const l of j.lines){
    const a=map.get(l.code)||{code:l.code,name:l.name,tag:tagOf(l.code),debit:0,credit:0,entries:[]}
    a.debit+=l.debit;a.credit+=l.credit
    a.entries.push({journal:j,debit:l.debit,credit:l.credit,party:doc?.party||j.description||'',evidence:doc?.evidence||j.evidence,page:doc?.page??null,docRef:doc?.reference||j.reference})
    map.set(l.code,a)
   }
  }
  const rank=(t:string)=>t==='AR'?0:t==='AP'?1:t==='Bank'?2:3
  return [...map.values()].sort((a,b)=>rank(a.tag)-rank(b.tag)||a.code.localeCompare(b.code))
 },[state,journals])

 if(!accounts.length)return <div className="ui-empty">No entries here yet. Untick "Only new" to see entries already exported.</div>
 return <div className="ui-ledger">
  <div className="ui-ledger__head"><span>Account</span><span>Debit</span><span>Credit</span><span/></div>
  {accounts.map(a=><div key={a.code} className={`ui-ledger__acct${open===a.code?' open':''}`}>
   <button className="ui-ledger__row" aria-expanded={open===a.code} onClick={()=>setOpen(open===a.code?null:a.code)}>
    <span className="ui-ledger__name"><b className="ui-mono">{a.code}</b>{a.name}{a.tag&&<em>{a.tag}</em>}<small>{a.entries.length} entr{a.entries.length===1?'y':'ies'}</small></span>
    <span className="ui-mono">{a.debit?rm(a.debit,currency):'—'}</span><span className="ui-mono">{a.credit?rm(a.credit,currency):'—'}</span>
    <ChevronDown size={16} className="ui-step-chev"/>
   </button>
   {open===a.code&&<div className="ui-ledger__entries">{a.entries.sort((x,y)=>x.journal.date.localeCompare(y.journal.date)).map((e,i)=><div key={i} className="ui-ledger__entry">
    <span className="ui-mono ui-ledger__date">{e.journal.date}</span>
    <span className="ui-ledger__desc"><strong>{e.party||e.journal.reference}</strong>
     {e.evidence?<button className="ui-doclink" onClick={()=>setViewing(e)}><FileText size={13}/>{e.docRef||originalName(e.evidence)}{e.page?` · p.${e.page}`:''}</button>:<small>{e.journal.reference}</small>}
    </span>
    <span className="ui-mono">{e.debit?rm(e.debit,currency):''}</span><span className="ui-mono">{e.credit?rm(e.credit,currency):''}</span><span/>
   </div>)}</div>}
  </div>)}
  {viewing&&<DocViewer evidence={viewing.evidence} page={viewing.page} title={`${viewing.party||viewing.journal.reference} · ${viewing.docRef}`} onClose={()=>setViewing(null)}/>}
 </div>
}
