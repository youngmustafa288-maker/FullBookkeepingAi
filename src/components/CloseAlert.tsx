import {useMemo} from 'react'
import {ArrowRight} from 'lucide-react'
import type {BookState} from '../bookkeeping/engine.mjs'
import {closingReadiness,monthEnd} from '../bookkeeping/closing.mjs'
import {plainCheck} from '../lib/closeChecks'
import {malaysiaToday,monthName} from '../lib/clientSettings'
import type {PageId} from '../types'

/** Inbox banner: what is still stopping last month from being closed. Hidden once the month is closed or clear. */
export function CloseAlert({state,currency,navigate}:{state:BookState;currency:string;navigate:(p:PageId)=>void}){
 const month=useMemo(()=>{const [y,m]=malaysiaToday().slice(0,7).split('-').map(Number);return new Date(Date.UTC(y,m-2,1)).toISOString().slice(0,7)},[])
 const asOf=monthEnd(month)
 const todo=useMemo(()=>{
  if(state.closedThrough&&state.closedThrough>=asOf)return []
  try{return closingReadiness(state,asOf,currency).checks.filter(c=>c.status!=='pass').map(c=>({...c,...plainCheck(c.id,c.label)})).filter((c,i,all)=>all.findIndex(x=>x.text===c.text)===i)}catch{return []}
 },[state,asOf,currency])
 if(!todo.length||!state.documents.length)return null
 const urgent=todo.filter(c=>c.status==='block')
 const show=(urgent.length?urgent:todo).slice(0,3)
 return <div className="ui-close-alert ui-rise">
  <div className="ui-close-alert__text">
   <strong>{monthName(month)} isn't closed yet</strong>
   <small>{todo.length} thing{todo.length===1?'':'s'} left before you can lock it</small>
  </div>
  <div className="ui-close-alert__items">{show.map(c=><button key={c.id} className="ui-chip-fix" onClick={()=>navigate((c.go&&c.go!=='here'?c.go:'month-end') as PageId)}>
   <span className={`ui-dot${c.status==='block'?' ui-dot--danger':' ui-dot--accent'}`}/>{c.text}
  </button>)}</div>
  <button className="ui-btn ui-btn--white ui-btn--sm" onClick={()=>navigate('month-end')}>Month-end<ArrowRight size={14}/></button>
 </div>
}
