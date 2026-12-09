import {useState} from 'react'
import {ArrowRight,Pencil,X} from 'lucide-react'
import {useBookkeeping} from '../bookkeeping/context'
import {AiMark} from './AiButton'
import {MAX_RULES,readRules,writeRules} from '../lib/clientSettings'

/** Rules the AI learned from the user's answers. Saved with the client, so they survive a refresh and show on any device. */
export function RuleSuggestions({onOpenRules}:{onOpenRules?:()=>void}){
 const {state,act,busy}=useBookkeeping()
 const list=state.ruleSuggestions||[]
 const [editing,setEditing]=useState(''),[draft,setDraft]=useState(''),[problem,setProblem]=useState('')
 if(!list.length)return null
 const rules=readRules(state.contexts.policies)
 const dismiss=(id:string)=>act('rule-dismiss',{id})
 const save=async(id:string,text:string)=>{
  setProblem('')
  const rule=text.replace(/\s+/g,' ').trim();if(!rule)return
  try{
   if(!rules.some(r=>r.toLowerCase()===rule.toLowerCase())){
    if(rules.length>=MAX_RULES)throw Error(`You have ${MAX_RULES} rules. Remove one first.`)
    await act('context',{slot:'policies',content:writeRules(state.contexts.policies,[...rules,rule])})
   }
   await dismiss(id);setEditing('')
  }catch(e){setProblem(e instanceof Error?e.message:'Could not save the rule.')}
 }
 return <div className="ui-suggest ui-rise">
  <div className="ui-suggest__head">
   <span className="ui-ai-mark" aria-label="AI"><AiMark size={14}/></span>
   <b className="ui-grow">AI suggests {list.length===1?'a rule':`${list.length} rules`} from your answers</b>
   {onOpenRules&&<button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={onOpenRules}>All rules <ArrowRight size={14}/></button>}
  </div>
  {list.map(s=><div key={s.id} className="ui-learned">
   {editing===s.id
    ?<form className="ui-grow ui-row" onSubmit={e=>{e.preventDefault();void save(s.id,draft)}}>
      <input className="ui-input ui-grow" autoFocus value={draft} maxLength={200} onChange={e=>setDraft(e.target.value)} aria-label="Change the rule"/>
      <button className="ui-btn ui-btn--dark ui-btn--sm" disabled={busy||!draft.trim()}>Save</button>
      <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>setEditing('')}>Cancel</button>
     </form>
    :<>
      <span className="ui-grow">{s.party&&<small>From {s.party}</small>}{s.text}</span>
      <button className="ui-btn ui-btn--dark ui-btn--sm" disabled={busy} onClick={()=>void save(s.id,s.text)}>Add rule</button>
      <button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label="Change the rule" title="Change" onClick={()=>{setEditing(s.id);setDraft(s.text)}}><Pencil size={14}/></button>
      <button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label="Dismiss" title="Dismiss" disabled={busy} onClick={()=>void dismiss(s.id)}><X size={15}/></button>
     </>}
  </div>)}
  {problem&&<div className="ui-card-error" role="alert">{problem}</div>}
 </div>
}
