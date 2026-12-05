import {useEffect,useRef,useState} from 'react'
import {ArrowUp,X} from 'lucide-react'
import {useProcessor} from '../context/ProcessorContext'
import {useApp} from '../context/AppContext'

export function AiMark({size=16}:{size?:number}){
 return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d="M10 3l1.8 5.2L17 10l-5.2 1.8L10 17l-1.8-5.2L3 10l5.2-1.8z" fill="#ffffff"/><path d="M18 14l.9 2.1L21 17l-2.1.9L18 20l-.9-2.1L15 17l2.1-.9z" fill="#7d88ff"/></svg>
}

const quick=["What's left to do this month?",'Which documents need me?','Anything that looks like a duplicate?']

/** Floating AI chat on every screen. Answers and proposals go through the same review queue. */
export function AiButton(){
 const {messages,processing,stage,send}=useProcessor()
 const {reviews,activeClientId}=useApp()
 const [open,setOpen]=useState(false),[text,setText]=useState('')
 const end=useRef<HTMLDivElement>(null)
 const waiting=reviews.filter(r=>r.clientId===activeClientId&&r.exception).length
 useEffect(()=>{end.current?.scrollIntoView({block:'end'})},[messages.length,processing,open])
 const submit=(value:string)=>{const v=value.trim();if(!v||processing)return;setText('');void send(v)}
 return <div className="ui-ai">
  {open&&<div className="ui-ai__panel" role="dialog" aria-label="Ask BookAI">
   <div style={{display:'flex',alignItems:'center',gap:10,padding:'16px 18px',borderBottom:'1px solid var(--canvas)'}}>
    <span className="ui-ai-mark" style={{width:30,height:30,borderRadius:10}}><AiMark/></span>
    <span style={{flex:1,fontSize:15,fontWeight:500}}>Ask BookAI</span>
    <button className="ui-btn ui-btn--sm" style={{width:36,padding:0}} onClick={()=>setOpen(false)} aria-label="Close"><X size={16}/></button>
   </div>
   <div className="ui-ai__msgs" aria-live="polite">
    {messages.length===0&&<div className="ui-msg ui-msg--ai">Hi. Ask me about this client's documents, or tell me a rule like "Grab is always Travel". Anything I propose goes to your Inbox for approval.</div>}
    {messages.map((m,i)=><div key={i} className={`ui-msg ${m.role==='assistant'?'ui-msg--ai':'ui-msg--me'}`}>{m.content}</div>)}
    {processing&&<div className="ui-small ui-muted">{stage||'Thinking'}…</div>}
    <div ref={end}/>
   </div>
   <div style={{padding:'0 18px 10px',display:'flex',flexWrap:'wrap',gap:6}}>
    {quick.map(q=><button key={q} className="ui-btn ui-btn--soft ui-btn--sm" disabled={processing} onClick={()=>submit(q)}>{q}</button>)}
   </div>
   <form className="ui-composer" style={{margin:'0 12px 12px'}} onSubmit={e=>{e.preventDefault();submit(text)}}>
    <input value={text} onChange={e=>setText(e.target.value)} placeholder="Ask anything about this client" aria-label="Message BookAI" disabled={processing}/>
    <button className="ui-send" type="submit" disabled={processing||!text.trim()} aria-label="Send"><ArrowUp size={16}/></button>
   </form>
  </div>}
  <button className="ui-ai__btn" onClick={()=>setOpen(o=>!o)} aria-label={open?'Close BookAI':'Ask BookAI'} style={open?{transform:'rotate(90deg)'}:undefined}>
   <AiMark size={24}/>{!open&&waiting>0&&<em>{waiting}</em>}
  </button>
 </div>
}
