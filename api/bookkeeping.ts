import type {VercelRequest,VercelResponse} from '@vercel/node'
import {authorise} from '../server/bookkeeping-auth.js'
import {requireSuccessfulRead,requireWorkspaceState} from '../server/bookkeeping-read.mjs'
import {applyAction,newState} from '../src/bookkeeping/engine.mjs'
export default async function handler(req:VercelRequest,res:VercelResponse){
 res.setHeader('Cache-Control','no-store')
 try{
  if(req.method==='GET'){
   const {userDb}=await authorise(req)
   const companies=requireSuccessfulRead(await userDb.from('companies').select('id,name,currency,tax_regime'),'company list')
   const ids=companies.map(c=>c.id)
   let rows:any[]=[]
   if(ids.length){
     rows=requireSuccessfulRead(await userDb.from('bookkeeping_workspaces').select('company_id,state').in('company_id',ids),'company workspaces')
   }
   const states=Object.fromEntries(companies.map(c=>[c.id,requireWorkspaceState(rows.find(r=>r.company_id===c.id),newState)]))
   return res.json({
     clients:companies.map(c=>({
       id:c.id,
       name:c.name||'Company',
       shortName:(c.name||'CO').split(' ').filter(Boolean).map((v:string)=>v[0]).join('').slice(0,2).toUpperCase()||'CO',
       color:'#8aafa2',
       status:'connected',
       currency:c.currency||'MYR',
       taxRegime:c.tax_regime==='SST'?'SST':'Exempt',
       entityNumber:''
     })),
     states
   })
  }
  if(req.method!=='POST')return res.status(405).json({error:'Method not allowed.'})
  if(req.body?.create)return res.json(await createCompany(req))
  if(req.body?.rename)return res.json(await renameCompany(req))
  const {companyId,revision,action}=req.body||{}
  if(typeof companyId!=='string'||!Number.isSafeInteger(revision)||!action||typeof action.id!=='string'||JSON.stringify(action).length>1_500_000)return res.status(400).json({error:'Invalid company, revision or action.'})
  const {user,admin}=await authorise(req,companyId);if(!admin)return res.status(503).json({error:'Configure the server-only service role key to save company records.'})
  // Two people can work on the same client at once. Each action is checked again against the
  // latest records (not the copy the browser had), so a change made by someone else is kept and
  // only a real clash (e.g. the same item already approved) is refused by the rules.
  for(let attempt=0;attempt<4;attempt++){
   const {data,error}=await admin.from('bookkeeping_workspaces').select('state').eq('company_id',companyId).maybeSingle();if(error)throw error
   const current=requireWorkspaceState(data,newState)
   if(current.audit.some((a:{id:string})=>a.id===action.id))return res.json({state:current,idempotent:true})
   const updated=applyAction(current,action,user.id)
   const {error:saveError}=await admin.rpc('save_bookkeeping_workspace',{target_company:companyId,expected_revision:current.revision,new_state:updated})
   if(!saveError)return res.json({state:updated,external_posted:false,merged:current.revision!==revision})
   if(!/revision conflict/i.test(saveError.message||''))throw saveError
   await new Promise(r=>setTimeout(r,150*(attempt+1)))
  }
  return res.status(409).json({error:'Someone else is saving on this client right now. Try again in a moment.'})
 }catch(e){
   console.error('Bookkeeping API handler error:', e)
   const err=e as Error&{status?:number}
   const status=typeof err?.status==='number'&&err.status>=400&&err.status<600?err.status:500
   return res.status(status).json({error:err?.message||'Operation failed.'})
 }
}

/** Renames a client the user has access to, so the client list matches the company name in Client setup. */
async function renameCompany(req:VercelRequest){
 const input=req.body.rename||{}
 if(typeof input.companyId!=='string')throw Object.assign(Error('Choose a client.'),{status:400})
 const {admin}=await authorise(req,input.companyId)
 if(!admin)throw Object.assign(Error('Configure the server-only service role key to rename clients.'),{status:503})
 const name=typeof input.name==='string'?input.name.trim().replace(/\s+/g,' '):''
 if(name.length<2||name.length>120)throw Object.assign(Error('Enter a company name (2 to 120 characters).'),{status:400})
 const {error}=await admin.from('companies').update({name}).eq('id',input.companyId)
 if(error)throw error
 return {renamed:input.companyId,name}
}

/** Creates a client company, makes sure the signed-in user has a profile row, and gives them access. */
async function createCompany(req:VercelRequest){
 const {user,admin}=await authorise(req)
 if(!admin)throw Object.assign(Error('Configure the server-only service role key to create clients.'),{status:503})
 const input=req.body.create||{}
 const name=typeof input.name==='string'?input.name.trim().replace(/\s+/g,' '):''
 if(name.length<2||name.length>120)throw Object.assign(Error('Enter a company name (2 to 120 characters).'),{status:400})
 const currency=typeof input.currency==='string'&&/^[A-Z]{3}$/.test(input.currency)?input.currency:'MYR'
 const taxRegime=input.taxRegime==='SST'?'SST':'exempt'
 const {error:userError}=await admin.from('users').upsert({id:user.id,email:user.email||`${user.id}@unknown`,display_name:String(user.user_metadata?.full_name||user.email||'Bookkeeper')},{onConflict:'id',ignoreDuplicates:true})
 if(userError)throw userError
 const {data:company,error}=await admin.from('companies').insert({name,currency,tax_regime:taxRegime,accounting_url_encrypted:'',accounting_api_key_encrypted:'',accounting_api_secret_encrypted:''}).select('id').single()
 if(error)throw error
 const {error:linkError}=await admin.from('company_users').insert({company_id:company.id,user_id:user.id})
 if(linkError){await admin.from('companies').delete().eq('id',company.id);throw linkError}
 return {created:company.id}
}
