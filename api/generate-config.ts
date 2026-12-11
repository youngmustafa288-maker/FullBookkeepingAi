import type {VercelRequest,VercelResponse} from '@vercel/node'
import {authorise} from '../server/bookkeeping-auth.js'
import {askJson} from '../server/ai.js'
import {sourceText} from '../server/source-text.js'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'

/** The person says in plain words how this client works; AI turns it into short rules (or answers a question about what it does). */
const rulesPrompt=`You help a Malaysian bookkeeper write rules for one client. The AI that reads this client's documents follows these rules.
Return {reply:string,rules:[{text:string,replaces:string}],remove:string[],answer_options:string[]}.
- The user writes in plain words (English or Malay). Turn each instruction into one rule: one short sentence in simple English, under 20 words, e.g. "Grab and taxi receipts go to 6200 Travel." or "Shell, Petronas and Petron receipts go to 6150 Motor vehicle."
- Use only GL codes and names from chart. Write the code then the name. If no account fits or two could fit, ask instead of guessing.
- If a new rule changes or clashes with one in current_rules, set replaces to that rule's exact text; otherwise replaces "". If the user asks to drop a rule, put its exact text in remove.
- Do not repeat what built_in_rules already do, unless the user wants something different for this client.
- No amounts, dates or references from a single document. One rule per idea.
- reply: one or two short sentences. If you made rules, say so briefly. If the user asks a question (e.g. what you do with SST, or a rule's meaning), answer from built_in_rules, current_rules and chart in 1-3 short sentences and return rules [].
- If unclear, ask at most 2 short questions in reply, return rules [], and give 2-4 tap answers in answer_options. Otherwise answer_options [].`
async function writeRules(req:VercelRequest,clientId:string,conversation:unknown){
 const {userDb}=await authorise(req,clientId);const {data,error}=await userDb.from('bookkeeping_workspaces').select('state').eq('company_id',clientId).maybeSingle();if(error)throw error
 const ctx=data?.state?.contexts||{}
 const messages=Array.isArray(conversation)?conversation.slice(-12).map(m=>({role:m.role==='assistant'?'assistant':'user',content:String(m.content||'').slice(0,4000)})):[]
 if(!messages.some(m=>m.role==='user'))throw Error('Type what AI should do first.')
 const chart=String(ctx.glCodes||'').split(/\r?\n/).filter(l=>/^\s*(\||-)/.test(l)&&/\d/.test(l)).slice(0,600).join('\n')
 const policies=String(ctx.policies||''),start=policies.search(/^##\s+Rules\b/im)
 const current=start<0?[]:policies.slice(start).split(/\r?\n/).slice(1).filter(l=>/^\s*-\s+/.test(l)).map(l=>l.replace(/^\s*-\s+/,'').trim())
 const builtIn=await readFile(join(process.cwd(),'workflow/references/rules.md'),'utf8').catch(()=>'')
 const {result,model}=await askJson(rulesPrompt,{chart,suppliers_and_customers:String(ctx.vendors||'').slice(0,20000),current_rules:current,built_in_rules:builtIn,conversation:messages})
 const text=(v:unknown,n:number)=>String(v||'').replace(/\s+/g,' ').trim().slice(0,n)
 const rules=(Array.isArray(result.rules)?result.rules:[]).map((r:{text?:unknown;replaces?:unknown})=>({text:text(r?.text,200),replaces:text(r?.replaces,200)})).filter((r:{text:string})=>r.text).slice(0,10)
 const remove=(Array.isArray(result.remove)?result.remove:[]).map((r:unknown)=>text(r,200)).filter((r:string)=>current.includes(r))
 const options=(Array.isArray(result.answer_options)?result.answer_options:[]).map((o:unknown)=>text(o,120)).filter(Boolean).slice(0,4)
 return {reply:text(result.reply,600)||'Done.',rules,remove,answer_options:options,model_used:model}
}
const slots=['profile','vendors','glCodes','policies']
export default async function handler(req:VercelRequest,res:VercelResponse){
 res.setHeader('Cache-Control','no-store');if(req.method!=='POST')return res.status(405).json({error:'Method not allowed.'})
 try{
  const {clientId,mode,configType='all',documentBase64,mimeType,fileName,conversation}=req.body||{}
  if(mode==='rules')return res.json(await writeRules(req,clientId,conversation))
  if(typeof clientId!=='string'||(!slots.includes(configType)&&configType!=='all'))return res.status(400).json({error:'Select a valid client and configuration type.'})
  const {userDb}=await authorise(req,clientId);const {data,error}=await userDb.from('bookkeeping_workspaces').select('state').eq('company_id',clientId).maybeSingle();if(error)throw error
  const saved=data?.state?.contexts||{}
  const approved=(data?.state?.documents||[]).filter((d:{status:string})=>d.status==='approved')
  let source:string|null=null
  if(mode!=='conversation'){if(!documentBase64||!fileName)throw Error('Choose a source file.');source=await sourceText(documentBase64,mimeType||'',fileName)}
  const messages=Array.isArray(conversation)?conversation.slice(-24).map(m=>({role:m.role==='assistant'?'assistant':'user',content:String(m.content||'').slice(0,15000)})):[]
  if(mode==='conversation'&&!messages.length)throw Error('Enter a configuration question or answer first.')
  const system=`Help the bookkeeper configure one Malaysian client in the existing AI configuration screen. Extract supported company profile, actual chart of accounts, counterparty/vendor mappings and approval/accounting policies from the source or conversation. Use saved context as evidence. Never invent GL codes, tax rates, registrations, payment terms or approval limits; use explicit unknowns and ask up to three focused clarification questions. Distinguish a supplier default from an approved rule. No e-Invoice integration. Return JSON: {message:string,configs:{profile?:markdown,vendors?:markdown,glCodes?:markdown,policies?:markdown},markdown?:string,questions:[{id:string,question:string,context:string}],confidence:{profile?:number,glCodes?:number,vendors?:number,policies?:number},confidence_reasoning:object,summary:{glCodesCount:number,vendorsCount:number}}. Return only supported changed configuration slots; do not replace other slots with empty content. ${configType==='all'?'Prepare supported relevant slots.':`Prepare only the ${configType} slot and include its Markdown as markdown.`} Describe any conflict with saved values; do not silently overwrite conflicting policies. All generated configuration stays draft until explicit human approval. Never claim it was saved.`
  const {result,model}=await askJson(system,{approved_examples:approved.slice(-200).map((d:{party:string;category:string;kind:string;currency:string;reference:string})=>({party:d.party,category:d.category,kind:d.kind,currency:d.currency,reference:d.reference})),approved_examples_are_complete:approved.length<=200,saved_context:saved,draft_context:req.body.draftContext||null,source,source_filename:fileName||null,conversation:messages})
  const raw=result.configs&&typeof result.configs==='object'?result.configs as Record<string,unknown>:{}
  const configs=Object.fromEntries(slots.filter(slot=>typeof raw[slot]==='string'&&(raw[slot] as string).trim()).map(slot=>[slot,String(raw[slot]).slice(0,524288)]))
  if(configType!=='all'&&typeof result.markdown==='string')configs[configType]=result.markdown
  return res.json({...result,configs,markdown:configType==='all'?undefined:configs[configType]||'',model_used:model,status:'draft',saved:false})
 }catch(e){const err=e as Error&{status?:number};return res.status(err.status||400).json({error:err.name==='AbortError'?'Configuration analysis timed out. Saved settings were not changed.':err.message})}
}
