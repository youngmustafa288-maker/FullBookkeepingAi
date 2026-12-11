import {useEffect,useState} from 'react'
import {malaysiaToday,monthName} from '../lib/clientSettings'

/** One month picked across Inbox, Bank recon, Month-end, Export and Files. 'all' = every month. */
const store='bookai-month'
const event='bookai:month'
const read=()=>{try{return sessionStorage.getItem(store)||'all'}catch{return 'all'}}
export function useSharedMonth():[string,(m:string)=>void]{
 const [month,setLocal]=useState(read)
 useEffect(()=>{const on=()=>setLocal(read());window.addEventListener(event,on);return()=>window.removeEventListener(event,on)},[])
 const set=(m:string)=>{try{sessionStorage.setItem(store,m)}catch{/* storage blocked */}setLocal(m);window.dispatchEvent(new Event(event))}
 return [month,set]
}
export const inMonth=(month:string,date?:string)=>month==='all'||String(date||'').startsWith(month)

/** "All · Dec 2026 · Nov 2026 …" with counts. Shows the months that have something, plus this month. */
export function MonthChips({dates,month,onChange,allLabel='All months'}:{dates:string[];month:string;onChange:(m:string)=>void;allLabel?:string}){
 const counts=new Map<string,number>()
 for(const d of dates)if(/^\d{4}-\d{2}/.test(d))counts.set(d.slice(0,7),(counts.get(d.slice(0,7))||0)+1)
 const months=[...new Set([...counts.keys(),...(month!=='all'?[month]:[])])].sort().reverse()
 if(!months.length)return null
 const short=(m:string)=>monthName(m).replace(/^(\w{3})\w*/,'$1')
 const thisMonth=malaysiaToday().slice(0,7)
 return <div className="ui-chips" role="tablist" aria-label="Month">
  <button role="tab" aria-selected={month==='all'} className={month==='all'?'active':''} onClick={()=>onChange('all')}>{allLabel}<small>{dates.length}</small></button>
  {months.map(m=><button key={m} role="tab" aria-selected={month===m} className={month===m?'active':''} onClick={()=>onChange(m)} title={m===thisMonth?'This month':undefined}>{short(m)}<small>{counts.get(m)||0}</small></button>)}
 </div>
}
