import {useState} from 'react'
import {ArrowUp,Loader2,Pencil,Plus,Trash2} from 'lucide-react'
import {useApp} from '../context/AppContext'
import {useBookkeeping} from '../bookkeeping/context'
import {RuleSuggestions} from '../components/RuleSuggestions'
import {MAX_RULES,readRules,writeRules} from '../lib/clientSettings'
import {apiPost} from '../lib/api'
import {AiMark} from '../components/AiButton'

export function Rules(){
 const {activeClientId,clients}=useApp()
 const {state,act,busy,error:bookError}=useBookkeeping()
 const client=clients.find(c=>c.id===activeClientId)
 const rules=readRules(state.contexts.policies)
 type Proposed={text:string;replaces:string}
 type Msg={role:'user'|'assistant';content:string;rules?:Proposed[];remove?:string[];options?:string[]}
 const [chat,setChat]=useState<Msg[]>([]),[question,setQuestion]=useState(''),[asking,setAsking]=useState(false)
 const ask=async(text:string)=>{
  const q=text.replace(/\s+/g,' ').trim();if(!q||asking)return
  const next=[...chat,{role:'user' as const,content:q}];setChat(next);setQuestion('');setAsking(true);setProblem('')
  try{
   const r=await apiPost('generate-config',{clientId:activeClientId,mode:'rules',conversation:next.map(m=>({role:m.role,content:m.content+(m.rules?.length?`\nProposed rules: ${m.rules.map(x=>x.text).join(' | ')}`:'')}))})
   setChat([...next,{role:'assistant',content:String(r.reply||'Done.'),rules:Array.isArray(r.rules)?r.rules:[],remove:Array.isArray(r.remove)?r.remove:[],options:Array.isArray(r.answer_options)?r.answer_options:[]}])
  }catch(e){setChat(next);setProblem(e instanceof Error?e.message:'AI could not answer. Try again.')}
  finally{setAsking(false)}
 }
 /** Add AI's rules; a rule that replaces an old one takes its place. */
 const take=async(list:Proposed[])=>{
  let next=[...rules]
  for(const r of list){
   if(next.some(x=>x.toLowerCase()===r.text.toLowerCase()))continue
   const at=r.replaces?next.indexOf(r.replaces):-1
   if(at>=0)next[at]=r.text;else next.push(r.text)
  }
  if(next.length>MAX_RULES){setProblem(`That makes more than ${MAX_RULES} rules. Remove some first.`);return}
  await save(next)
 }
 const [rule,setRule]=useState(''),[editing,setEditing]=useState(-1),[draft,setDraft]=useState(''),[problem,setProblem]=useState('')

 const save=async(next:string[])=>{
  setProblem('')
  try{await act('context',{slot:'policies',content:writeRules(state.contexts.policies,next)});return true}
  catch(e){setProblem(e instanceof Error?e.message:'Could not save the rules.');return false}
 }
 const clean=(t:string)=>t.replace(/\s+/g,' ').trim()
 const add=async()=>{
  const r=clean(rule);if(!r)return
  if(rules.some(x=>x.toLowerCase()===r.toLowerCase())){setProblem('You already have this rule.');return}
  if(rules.length>=MAX_RULES){setProblem(`You have ${MAX_RULES} rules. Remove one first.`);return}
  if(await save([...rules,r]))setRule('')
 }
 const update=async(i:number)=>{
  const r=clean(draft);if(!r)return
  if(await save(rules.map((x,j)=>j===i?r:x)))setEditing(-1)
 }

 return <div className="ui-section">
  <div className="ui-head">
   <div><p className="ui-kicker">{client?.name}</p><h1 className="ui-h1">Rules</h1>
   <p className="ui-hint">How AI handles this client's documents.</p></div>
  </div>

  {problem&&problem!==bookError&&<div className="ui-alert" role="alert">{problem}</div>}

  <div className="ui-card ui-form">
   <div className="ui-row" style={{gap:10,flexWrap:"nowrap",alignItems:"flex-start"}}><span className="ui-ai-mark" style={{flex:"none",marginTop:2}}><AiMark size={14}/></span><div><h2 className="ui-h2">Ask AI</h2><p className="ui-hint">Tell AI how this client works, in your own words. It writes the rule for you.</p></div></div>
   {chat.length>0&&<div className="ui-askrules">{chat.map((m,i)=><div key={i} className={`ui-askrules__msg ${m.role==='user'?'you':''}`}>
    <span>{m.content}</span>
    {m.rules?.map((r,j)=>{const added=rules.some(x=>x.toLowerCase()===r.text.toLowerCase())
     return <div key={j} className="ui-learned">
      <span className="ui-grow">{r.replaces&&<small>Replaces: {r.replaces}</small>}{r.text}</span>
      <button className="ui-btn ui-btn--dark ui-btn--sm" disabled={busy||added} onClick={()=>void take([r])}>{added?'Added':r.replaces?'Update rule':'Add rule'}</button>
     </div>})}
    {m.rules&&m.rules.filter(r=>!rules.some(x=>x.toLowerCase()===r.text.toLowerCase())).length>1&&<div className="ui-row"><button className="ui-btn ui-btn--soft ui-btn--sm" disabled={busy} onClick={()=>void take(m.rules!)}>Add all</button></div>}
    {m.remove?.map((r,j)=><div key={`r${j}`} className="ui-learned"><span className="ui-grow"><small>Remove</small>{r}</span><button className="ui-btn ui-btn--dark ui-btn--sm" disabled={busy||!rules.includes(r)} onClick={()=>void save(rules.filter(x=>x!==r))}>{rules.includes(r)?'Remove':'Removed'}</button></div>)}
    {i===chat.length-1&&m.options&&m.options.length>0&&<div className="ui-chips ui-chips--wrap">{m.options.map(o=><button key={o} disabled={asking} onClick={()=>void ask(o)}>{o}</button>)}</div>}
   </div>)}
    {asking&&<div className="ui-askrules__msg"><span className="ui-muted"><Loader2 size={14} className="spin"/> Thinking…</span></div>}
   </div>}
   <form className="ui-composer" onSubmit={e=>{e.preventDefault();void ask(question)}}>
    <input value={question} onChange={e=>setQuestion(e.target.value)} maxLength={600} placeholder='e.g. "Petrol and toll go to motor vehicle" or "What do you do with SST?"' aria-label="Ask AI about rules"/>
    <button className="ui-btn ui-btn--dark ui-btn--sm" disabled={asking||!question.trim()} aria-label="Send"><ArrowUp size={15}/></button>
   </form>
  </div>

  <RuleSuggestions/>

  <div className="ui-card ui-form">
   <div className="ui-spread">
    <div><h2 className="ui-h2">Your rules</h2><p className="ui-hint">{rules.length} of {MAX_RULES}. Changes apply to documents read from now on.</p></div>
   </div>
   <div className="ui-filelist">
    {rules.map((r,i)=><div key={i} className="ui-rule">
     {editing===i
      ?<form className="ui-grow ui-row" onSubmit={e=>{e.preventDefault();void update(i)}}>
        <input className="ui-input ui-grow" autoFocus value={draft} maxLength={200} onChange={e=>setDraft(e.target.value)} aria-label="Change the rule"/>
        <button className="ui-btn ui-btn--dark ui-btn--sm" disabled={busy||!draft.trim()}>Save</button>
        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>setEditing(-1)}>Cancel</button>
       </form>
      :<>
        <span className="ui-grow">{r}</span>
        <button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label="Change the rule" title="Change" onClick={()=>{setEditing(i);setDraft(r)}}><Pencil size={14}/></button>
        <button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label="Remove rule" title="Remove" disabled={busy} onClick={()=>void save(rules.filter((_,j)=>j!==i))}><Trash2 size={14}/></button>
       </>}
    </div>)}
    {!rules.length&&<div className="ui-empty">No rules yet. Ask AI above, or type one below.</div>}
   </div>
   <form className="ui-row" onSubmit={e=>{e.preventDefault();void add()}}>
    <input className="ui-input ui-grow" value={rule} maxLength={200} onChange={e=>setRule(e.target.value)} placeholder='e.g. "Grab is always 6200 Travel"' aria-label="New rule"/>
    <button className="ui-btn ui-btn--soft" disabled={busy||!rule.trim()||rules.length>=MAX_RULES}><Plus size={15}/>Add rule</button>
   </form>
  </div>

 </div>
}
