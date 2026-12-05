import {supabase} from './supabase'
import {localMode} from '../bookkeeping/context'

const prefix='evidence://bookkeeping-evidence/'
/** Short-lived link to an original upload kept in private storage. */
export async function evidenceUrl(evidence?:string,seconds=300):Promise<string|undefined>{
 if(!evidence||localMode||!evidence.startsWith(prefix))return undefined
 const {data,error}=await supabase.storage.from('bookkeeping-evidence').createSignedUrl(evidence.slice(prefix.length),seconds)
 return error?undefined:data?.signedUrl
}
export const hasStoredFile=(evidence?:string)=>Boolean(evidence?.startsWith(prefix))
