import {supabase} from './supabase'
export async function apiPost(path:string,body:unknown){const {data:{session}}=await supabase.auth.getSession();if(!session)throw Error('Sign in to a connected company to use AI processing.');const res=await fetch(`/api/${path}`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`},body:JSON.stringify(body)});const raw=await res.text();let result
try{result=JSON.parse(raw)}catch{
 console.error('Non-JSON API response:',{path,status:res.status,contentType:res.headers.get('content-type')})
 throw Error(`${path.toUpperCase()} server returned a non-JSON response (HTTP ${res.status}). Check Vercel Function Logs.`)
}
if(!res.ok)throw Error(typeof result?.error==='string'?result.error:`${path.toUpperCase()} request failed (HTTP ${res.status})`)
return result}
export const runOCR=(imageBase64:string,mimeType:string,companyId:string,filename:string)=>apiPost('ocr',{imageBase64,mimeType,companyId,filename})
export const processDocument=(params:{task:string;companyId:string;ocrData?:unknown;conversation?:{role:string;content:string}[]})=>apiPost('process',params)
export function fileToBase64(file:File):Promise<string>{return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file)})}
