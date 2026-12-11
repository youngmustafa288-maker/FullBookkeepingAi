import {useState} from 'react'
import {ChevronDown,Pencil,Plus,Trash2} from 'lucide-react'
import {useApp} from '../context/AppContext'
import {useBookkeeping} from '../bookkeeping/context'
import {RuleSuggestions} from '../components/RuleSuggestions'
import {MAX_RULES,readRules,writeRules} from '../lib/clientSettings'
import baseRules from '../../workflow/references/rules.md?raw'

/** The built-in rules AI follows for every client, read from the same file the AI gets. */
const builtIn=(()=>{
 const out:{title:string;rules:string[]}[]=[]
 let cur:{title:string;rules:string[]}|null=null
 for(const line of baseRules.split(/\r?\n/)){
  const h=line.match(/^##\s+(.+)$/)
  if(h){cur={title:h[1].trim(),rules:[]};out.push(cur);continue}
  const b=line.match(/^\s*-\s+(.+)$/)
  if(b&&cur)cur.rules.push(b[1].replace(/`/g,'').trim())
  else if(cur&&line.trim()&&!/^#/.test(line)&&cur.title==='Document type')cur.rules.push(line.trim())
 }
 return out.filter(s=>s.rules.length)
})()

export function Rules(){
 const {activeClientId,clients}=useApp()
 const {state,act,busy,error:bookError}=useBookkeeping()
 const client=clients.find(c=>c.id===activeClientId)
 const rules=readRules(state.contexts.policies)
 const [rule,setRule]=useState(''),[editing,setEditing]=useState(-1),[draft,setDraft]=useState(''),[problem,setProblem]=useState(''),[showBase,setShowBase]=useState(false)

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
   <p className="ui-hint">AI follows these on every document for this client. Your rules come first.</p></div>
  </div>

  {problem&&problem!==bookError&&<div className="ui-alert" role="alert">{problem}</div>}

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
    {!rules.length&&<div className="ui-empty">No rules yet. Add one below, or add the ones AI suggests from your answers.</div>}
   </div>
   <form className="ui-row" onSubmit={e=>{e.preventDefault();void add()}}>
    <input className="ui-input ui-grow" value={rule} maxLength={200} onChange={e=>setRule(e.target.value)} placeholder='e.g. "Grab is always 6200 Travel"' aria-label="New rule"/>
    <button className="ui-btn ui-btn--soft" disabled={busy||!rule.trim()||rules.length>=MAX_RULES}><Plus size={15}/>Add rule</button>
   </form>
  </div>

  <div className="ui-card ui-form">
   <button className="ui-spread" style={{background:'none',border:0,padding:0,textAlign:'left',cursor:'pointer',width:'100%'}} onClick={()=>setShowBase(o=>!o)} aria-expanded={showBase}>
    <div><h2 className="ui-h2">Built-in rules</h2><p className="ui-hint">What AI does for every client. You can't change these, but your rules win.</p></div>
    <ChevronDown size={18} style={{transform:showBase?'rotate(180deg)':undefined,transition:'transform .2s'}}/>
   </button>
   {showBase&&builtIn.map(s=><div key={s.title}>
    <p className="ui-kicker" style={{margin:'6px 0'}}>{s.title}</p>
    <div className="ui-filelist">{s.rules.map((r,i)=><div key={i} className="ui-rule"><span>{r}</span></div>)}</div>
   </div>)}
   {showBase&&<p className="ui-hint">AI also uses the chart of accounts, key accounts, suppliers and customers from Client setup.</p>}
  </div>
 </div>
}
