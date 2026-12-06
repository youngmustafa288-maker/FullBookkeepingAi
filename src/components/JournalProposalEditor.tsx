import {Plus,Trash2} from 'lucide-react'
import type {JournalCorrection} from '../context/AppContext'

export interface AccountChoice {code:string;name:string;type:string}

/** The accounts for one proposed entry: pick an account, put the amount on the debit or credit side. */
export function JournalProposalEditor({draft,index,accounts,disabled,onChange}:{
 draft:JournalCorrection;index:number;accounts:AccountChoice[];disabled:boolean;onChange:(updated:JournalCorrection)=>void
}){
 const lineChange=(row:number,key:'code'|'debit'|'credit',value:string)=>onChange({...draft,lines:draft.lines.map((line,i)=>i===row?{...line,[key]:value}:line)})
 const totals=draft.lines.reduce((sum,line)=>({
  debit:sum.debit+(Number.isFinite(Number(line.debit))?Math.round(Number(line.debit)*100):0),
  credit:sum.credit+(Number.isFinite(Number(line.credit))?Math.round(Number(line.credit)*100):0)
 }),{debit:0,credit:0})
 const validLines=draft.lines.length>=2&&draft.lines.every(line=>{
  const valid=/^\d{1,11}(\.\d{1,2})?$/
  return valid.test(line.debit)&&valid.test(line.credit)&&((Number(line.debit)>0)!==(Number(line.credit)>0))
 })
 const equal=validLines&&totals.debit===totals.credit&&totals.debit>0
 const fmt=(n:number)=>(n/100).toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2})
 return <div className="ui-je" aria-label={`Entry ${index+1}`}>
  <div className="ui-je__head"><span>Account</span><span>Debit</span><span>Credit</span><span/></div>
  {draft.lines.map((line,row)=><div key={row} className="ui-je__row">
   <select className="ui-input" disabled={disabled||!accounts.length} aria-label={`Account line ${row+1}`} value={line.code} onChange={e=>lineChange(row,'code',e.target.value)}>
    {!accounts.some(a=>a.code===line.code)&&<option value={line.code}>{line.code||'Choose an account'}{line.code?' (not in chart)':''}</option>}
    {accounts.map(a=><option key={a.code} value={a.code}>{a.code} {a.name}</option>)}
   </select>
   <input className="ui-input ui-mono" inputMode="decimal" aria-label={`Debit line ${row+1}`} disabled={disabled} value={Number(line.debit)?line.debit:''} placeholder="0.00" onChange={e=>lineChange(row,'debit',e.target.value||'0')}/>
   <input className="ui-input ui-mono" inputMode="decimal" aria-label={`Credit line ${row+1}`} disabled={disabled} value={Number(line.credit)?line.credit:''} placeholder="0.00" onChange={e=>lineChange(row,'credit',e.target.value||'0')}/>
   <button className="ui-btn ui-btn--ghost ui-btn--sm" type="button" disabled={disabled||draft.lines.length<=2} onClick={()=>onChange({...draft,lines:draft.lines.filter((_,i)=>i!==row)})} aria-label={`Remove line ${row+1}`}><Trash2 size={14}/></button>
  </div>)}
  <div className="ui-je__foot">
   <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" disabled={disabled||draft.lines.length>=100} onClick={()=>onChange({...draft,lines:[...draft.lines,{code:accounts[0]?.code||'',debit:'0',credit:'0'}]})}><Plus size={14}/>Add line</button>
   <span className={`ui-tag ${equal?'':'ui-tag--danger'}`}>{equal?'Balanced':'Not balanced'} · {fmt(totals.debit)} / {fmt(totals.credit)}</span>
  </div>
  {!accounts.length&&<div className="ui-alert">No chart of accounts saved. Add one in Client setup first.</div>}
 </div>
}
