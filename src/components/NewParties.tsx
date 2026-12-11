import {useMemo,useState} from 'react'
import {X} from 'lucide-react'
import {useBookkeeping} from '../bookkeeping/context'
import {AiMark} from './AiButton'
import {readSetting,softwareName} from '../lib/clientSettings'
import {addParties,findNewParties,nextCode,type NewParty,type PartyRole} from '../lib/newParties'

const roles:{id:PartyRole;label:string}[]=[{id:'Suppliers',label:'Supplier'},{id:'Customers',label:'Customer'},{id:'Staff',label:'Staff'}]

/** Names on documents that are not in the client's lists yet: add them now, not at export. */
export function NewParties(){
 const {state,act,busy}=useBookkeeping()
 const found=useMemo(()=>findNewParties(state),[state.documents,state.cases,state.contexts.vendors])
 const [picked,setPicked]=useState<Record<string,PartyRole>>({}),[codes,setCodes]=useState<Record<string,string>>({}),[problem,setProblem]=useState(''),[more,setMore]=useState(false)
 if(!found.length)return null
 const software=softwareName(readSetting(state.contexts.profile,'accounting_software'))
 const vendors=state.contexts.vendors
 const roleOf=(p:NewParty)=>picked[p.name]||p.role
 // Suggested codes don't clash with each other when several are added at once.
 const suggested=(()=>{const taken:string[]=[],out:Record<string,string>={};for(const p of found){const c=nextCode(vendors,roleOf(p),taken);taken.push(c);out[p.name]=c}return out})()
 const codeOf=(p:NewParty)=>codes[p.name]??suggested[p.name]
 const run=async(f:()=>Promise<unknown>)=>{setProblem('');try{await f()}catch(e){setProblem(e instanceof Error?e.message:'Could not save.')}}
 const save=(list:NewParty[])=>run(async()=>{
  let text=vendors
  for(const r of roles){const rows=list.filter(p=>roleOf(p)===r.id).map(p=>({code:codeOf(p).trim(),name:p.name}));if(rows.some(x=>!x.code))throw Error('Give each name a code.');if(rows.length)text=addParties(text,r.id,rows)}
  await act('context',{slot:'vendors',content:text})
 })
 const ignore=(p:NewParty)=>run(()=>act('context',{slot:'vendors',content:addParties(vendors,'Ignored names',[{code:'IGNORED',name:p.name}])}))
 const shown=more?found:found.slice(0,5)
 return <div className="ui-suggest ui-rise">
  <div className="ui-suggest__head">
   <span className="ui-ai-mark" aria-label="AI"><AiMark size={14}/></span>
   <b className="ui-grow">{found.length===1?'1 new name':`${found.length} new names`} not in your lists</b>
   {found.length>1&&<button className="ui-btn ui-btn--dark ui-btn--sm" disabled={busy} onClick={()=>void save(found)}>Add all</button>}
  </div>
  <p className="ui-hint" style={{margin:'0 0 4px'}}>Use the same code as in {software}, and create the name there too before you import.</p>
  {shown.map(p=><div key={p.name} className="ui-learned" style={{flexWrap:'wrap'}}>
   <span className="ui-grow" style={{minWidth:180}}><small>From {p.from}</small>{p.name}</span>
   <span className="ui-chips" style={{paddingBottom:0}}>{roles.map(r=><button key={r.id} className={roleOf(p)===r.id?'active':''} style={{height:32}} onClick={()=>{setPicked({...picked,[p.name]:r.id});setCodes(c=>{const n={...c};delete n[p.name];return n})}}>{r.label}</button>)}</span>
   <input className="ui-input" style={{width:110,height:34}} value={codeOf(p)} onChange={e=>setCodes({...codes,[p.name]:e.target.value})} aria-label={`Code for ${p.name}`}/>
   <button className="ui-btn ui-btn--dark ui-btn--sm" disabled={busy||!codeOf(p).trim()} onClick={()=>void save([p])}>Add</button>
   <button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label={`Ignore ${p.name}`} title="Not a supplier, customer or staff. Don't ask again." disabled={busy} onClick={()=>void ignore(p)}><X size={15}/></button>
  </div>)}
  {found.length>5&&<button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>setMore(m=>!m)}>{more?'Show fewer':`Show ${found.length-5} more`}</button>}
  {problem&&<div className="ui-card-error" role="alert">{problem}</div>}
 </div>
}
