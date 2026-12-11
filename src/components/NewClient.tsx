import {useState} from 'react'
import {X} from 'lucide-react'
import {useBookkeeping} from '../bookkeeping/context'
import {currencies} from '../lib/currencies'

/** Small form to add a client company. After saving, the new client opens in Client setup. */
export function NewClient({onClose,onCreated,inline=false}:{onClose?:()=>void;onCreated:(id:string)=>void;inline?:boolean}){
 const {createClient,busy}=useBookkeeping()
 const [name,setName]=useState(''),[currency,setCurrency]=useState('MYR'),[sst,setSst]=useState<'SST'|'Exempt'>('Exempt'),[problem,setProblem]=useState('')
 const submit=async(e:React.FormEvent)=>{
  e.preventDefault();setProblem('')
  try{onCreated(await createClient({name,currency,taxRegime:sst}))}catch(err){setProblem(err instanceof Error?err.message:'Could not add the client.')}
 }
 const form=<form className="ui-card ui-form ui-newclient" onSubmit={submit} role={inline?undefined:'dialog'} aria-label="New client">
  <div className="ui-spread"><h2 className="ui-h2">New client</h2>{onClose&&<button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" aria-label="Close" onClick={onClose}><X size={16}/></button>}</div>
  <label className="ui-field">Company name<input className="ui-input" autoFocus value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Suria Retail Sdn Bhd" maxLength={120}/></label>
  <div className="ui-form__grid">
   <label className="ui-field">Currency<select className="ui-select" value={currency} onChange={e=>setCurrency(e.target.value)}>{currencies.map(c=><option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}</select></label>
   <label className="ui-field">SST registered<select className="ui-select" value={sst} onChange={e=>setSst(e.target.value as 'SST'|'Exempt')}><option value="Exempt">No</option><option value="SST">Yes</option></select></label>
  </div>
  {problem&&<div className="ui-alert">{problem}</div>}
  <p className="ui-hint">Next you will pick their accounting software and upload their lists.</p>
  <div className="ui-row"><button className="ui-btn ui-btn--primary" disabled={busy||name.trim().length<2}>{busy?'Adding…':'Add client'}</button></div>
 </form>
 return inline?form:<div className="ui-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose?.()}}>{form}</div>
}
