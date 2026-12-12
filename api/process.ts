import type {VercelRequest,VercelResponse} from '@vercel/node'
import {authorise} from '../server/bookkeeping-auth.js'
import {runProcess,taskFiles} from '../server/process-core.js'
export default async function handler(req:VercelRequest,res:VercelResponse){
 res.setHeader('Cache-Control','no-store');if(req.method!=='POST')return res.status(405).json({error:'Method not allowed.'})
 try{
  const {task,companyId,ocrData,conversation}=req.body||{}
  if(typeof task!=='string'||!Object.hasOwn(taskFiles,task)||typeof companyId!=='string'||JSON.stringify({ocrData,conversation}).length>220000)return res.status(400).json({error:'Choose an existing workflow, company and supported input.'})
  const {userDb}=await authorise(req,companyId);const {data,error}=await userDb.from('bookkeeping_workspaces').select('state').eq('company_id',companyId).maybeSingle();if(error)throw error
  return res.json(await runProcess(task,data?.state,ocrData,conversation))
 }catch(e){const err=e as Error&{status?:number};return res.status(err.status||400).json({error:err.name==='AbortError'?'AI timed out. No records were approved.':err.message})}
}
