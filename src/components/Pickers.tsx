import {useEffect,useRef,useState,type ReactNode} from 'react'
import {CalendarDays,ChevronLeft,ChevronRight} from 'lucide-react'
import {malaysiaToday} from '../lib/clientSettings'

const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
const FULL=['January','February','March','April','May','June','July','August','September','October','November','December']
const pad=(n:number)=>String(n).padStart(2,'0')

/** Popover that closes on outside click or Escape. */
function Pop({label,open,setOpen,children,width}:{label:ReactNode;open:boolean;setOpen:(o:boolean)=>void;children:ReactNode;width:number}){
 const box=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  if(!open)return
  const out=(e:MouseEvent)=>{if(box.current&&!box.current.contains(e.target as Node))setOpen(false)}
  const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)}
  document.addEventListener('mousedown',out);document.addEventListener('keydown',esc)
  return()=>{document.removeEventListener('mousedown',out);document.removeEventListener('keydown',esc)}
 },[open])
 return <div ref={box} className="ui-picker">
  <button type="button" className="ui-input ui-picker__btn" aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(!open)}><CalendarDays size={15}/>{label}</button>
  {open&&<div className="ui-picker__pop ui-rise" role="dialog" style={{width}}>{children}</div>}
 </div>
}

/** Pick a month ("YYYY-MM"). */
export function MonthPicker({value,onChange,placeholder='Choose month',ariaLabel}:{value:string;onChange:(m:string)=>void;placeholder?:string;ariaLabel?:string}){
 const today=malaysiaToday().slice(0,7)
 const [open,setOpen]=useState(false),[year,setYear]=useState(Number((value||today).slice(0,4)))
 useEffect(()=>{if(open)setYear(Number((value||today).slice(0,4)))},[open])
 const label=value?`${FULL[Number(value.slice(5,7))-1]} ${value.slice(0,4)}`:placeholder
 return <Pop label={<span aria-label={ariaLabel}>{label}</span>} open={open} setOpen={setOpen} width={260}>
  <div className="ui-picker__head">
   <button type="button" className="ui-picker__nav" aria-label="Previous year" onClick={()=>setYear(y=>y-1)}><ChevronLeft size={16}/></button>
   <strong>{year}</strong>
   <button type="button" className="ui-picker__nav" aria-label="Next year" onClick={()=>setYear(y=>y+1)}><ChevronRight size={16}/></button>
  </div>
  <div className="ui-picker__months">{MONTHS.map((m,i)=>{const v=`${year}-${pad(i+1)}`;return <button type="button" key={m} className={`${v===value?'active':''}${v===today?' today':''}`} onClick={()=>{onChange(v);setOpen(false)}}>{m}</button>})}</div>
  <div className="ui-picker__foot"><button type="button" onClick={()=>{onChange(today);setOpen(false)}}>This month</button></div>
 </Pop>
}

/** Pick a day ("YYYY-MM-DD"). */
export function DatePicker({value,onChange,min,max,placeholder='Choose date'}:{value:string;onChange:(d:string)=>void;min?:string;max?:string;placeholder?:string}){
 const today=malaysiaToday()
 const [open,setOpen]=useState(false),[view,setView]=useState((value||today).slice(0,7))
 useEffect(()=>{if(open)setView((value||today).slice(0,7))},[open])
 const [y,m]=view.split('-').map(Number)
 const first=new Date(Date.UTC(y,m-1,1)).getUTCDay(),days=new Date(Date.UTC(y,m,0)).getUTCDate()
 const lead=(first+6)%7 // weeks start on Monday
 const shift=(n:number)=>{const d=new Date(Date.UTC(y,m-1+n,1));setView(`${d.getUTCFullYear()}-${pad(d.getUTCMonth()+1)}`)}
 const label=value?`${Number(value.slice(8,10))} ${MONTHS[Number(value.slice(5,7))-1]} ${value.slice(0,4)}`:placeholder
 const off=(d:string)=>Boolean((min&&d<min)||(max&&d>max))
 return <Pop label={label} open={open} setOpen={setOpen} width={280}>
  <div className="ui-picker__head">
   <button type="button" className="ui-picker__nav" aria-label="Previous month" onClick={()=>shift(-1)}><ChevronLeft size={16}/></button>
   <strong>{FULL[m-1]} {y}</strong>
   <button type="button" className="ui-picker__nav" aria-label="Next month" onClick={()=>shift(1)}><ChevronRight size={16}/></button>
  </div>
  <div className="ui-picker__days">
   {['Mo','Tu','We','Th','Fr','Sa','Su'].map(d=><span key={d}>{d}</span>)}
   {Array.from({length:lead},(_,i)=><i key={`b${i}`}/>)}
   {Array.from({length:days},(_,i)=>{const d=`${view}-${pad(i+1)}`;return <button type="button" key={d} disabled={off(d)} className={`${d===value?'active':''}${d===today?' today':''}`} onClick={()=>{onChange(d);setOpen(false)}}>{i+1}</button>})}
  </div>
  <div className="ui-picker__foot"><button type="button" disabled={off(today)} onClick={()=>{onChange(today);setOpen(false)}}>Today</button></div>
 </Pop>
}
