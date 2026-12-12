import {createContext,useContext,useEffect,useState,useRef,type ReactNode} from 'react'
import {applyAction,newState,type BookState} from './engine.mjs'
import {supabase} from '../lib/supabase'
import {fetchRetry} from '../lib/api'
import {clients as exampleClients} from '../data/mockData'
import type {Client} from '../types'
// Demo mode (no sign-in, data in this browser) only exists on a developer's machine. The live site always needs a login.
if(typeof window!=='undefined'){try{localStorage.removeItem('bookai-mode')}catch{/* storage blocked */}}
export const localMode=import.meta.env.DEV&&import.meta.env.VITE_BOOKKEEPING_MODE==='local'
const key=(id:string)=>`bookai-v2:${id}`
const localClientsKey='bookai-local-clients'
const colors=['#1f2de6','#e8a33d','#0b0c0e','#d9442f','#2f9e6f','#7a5af8']
export function clientCard(id:string,name:string,currency:string,taxRegime:'SST'|'Exempt',i:number):Client{
 return {id,name,shortName:name.split(' ').filter(Boolean).map(v=>v[0]).join('').slice(0,2).toUpperCase()||'CO',color:colors[i%colors.length],status:'attention',currency,taxRegime,entityNumber:''}
}
const activeKey='bookai-active-client'
const savedClient=()=>{try{return localStorage.getItem(activeKey)||''}catch{return ''}}
function localClients():Client[]{try{return JSON.parse(localStorage.getItem(localClientsKey)||'[]')}catch{return []}}
function load(id:string):BookState { try { const text=localStorage.getItem(key(id));if(text){const value=JSON.parse(text);if(value.version===1)return {...newState(),...value}} }catch{/* Keep an invalid saved file intact; start an empty in-memory workspace. */}return newState() }
async function request(body?:unknown) {
 const {data:{session}}=await supabase.auth.getSession();if(!session)throw Error('Sign in before accessing company records.')
 const response=await fetchRetry('/api/bookkeeping',{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`},...(body?{body:JSON.stringify(body)}:{})});
 const text=await response.text();
 let data:any;
 try{data=JSON.parse(text)}catch{throw Error(response.ok?'Invalid response from server.':`Server error (${response.status}): ${text.slice(0,120)}`)}
 if(!response.ok)throw Error(data.error||'Could not save records.');
 return data
}
export interface NewClientInput{name:string;currency:string;taxRegime:'SST'|'Exempt'}
interface Value {createClient:(input:NewClientInput)=>Promise<string>;renameClient:(id:string,name:string)=>Promise<void>;clients:Client[];activeClientId:string;setActiveClientId:(id:string)=>void;state:BookState;act:(type:string,payload:Record<string,unknown>,requestId?:string,quiet?:boolean)=>Promise<void>;error:string;busy:boolean;ready:boolean}
const Context=createContext<Value|null>(null)
export function BookkeepingProvider({children}:{children:ReactNode}) {
 const [clients,setClients]=useState<Client[]>(localMode?[...exampleClients.map(c=>({...c,status:'attention' as const})),...localClients()]:[])
 const [activeClientId,setActive]=useState(localMode?exampleClients[0].id:'')
 const [states,setStates]=useState<Record<string,BookState>>(()=>localMode?Object.fromEntries([...exampleClients,...localClients()].map(c=>[c.id,load(c.id)])):{})
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[ready,setReady]=useState(localMode)
 useEffect(()=>{if(localMode)return;let active=true;const refresh=async()=>{try{const data=await request();if(active){setClients(data.clients);setStates(Object.fromEntries(Object.entries(data.states).map(([id,value])=>[id,{...newState(),...(value as BookState)}])));setActive(old=>{if(old)return old;const saved=savedClient();return data.clients.some((c:Client)=>c.id===saved)?saved:data.clients[0]?.id||''});setError('');setReady(true)}}catch(e){if(active){setError(e instanceof Error?e.message:'Connection failed');setReady(true)}}};void refresh();let userId:string|null|undefined;void supabase.auth.getSession().then(({data})=>{userId=data.session?.user.id??null});const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{const next=session?.user.id??null;if(event==='SIGNED_OUT'){userId=null;setClients([]);setStates({});setActive('');setReady(true);return}if(event!=='SIGNED_IN'||next===userId)return;userId=next;setReady(false);setClients([]);setStates({});setActive('');setTimeout(()=>void refresh(),0)});return()=>{active=false;subscription.unsubscribe()}},[])
 // Remember the open client so a page refresh keeps it.
 const pick=(id:string)=>{setActive(id);try{localStorage.setItem(activeKey,id)}catch{/* storage blocked */}}
 const state=states[activeClientId]||newState()
 const statesRef=useRef(states);statesRef.current=states
 const pendingRequest=useRef<{signature:string;id:string}|null>(null)
 // Saves show on screen at once; the server confirms in the background, one action at a time, in order.
 const base=useRef<Record<string,BookState>>({}),queued=useRef<Record<string,{id:string;type:string;payload:Record<string,unknown>}[]>>({}),chain=useRef<Promise<void>>(Promise.resolve())
 const show=(client:string,value:BookState)=>{statesRef.current={...statesRef.current,[client]:value};setStates(statesRef.current)}
 const act=async(type:string,payload:Record<string,unknown>,requestId?:string,quiet=false)=>{
  const client=activeClientId
  setError('');const signature=JSON.stringify({client,type,payload});if(!requestId){if(pendingRequest.current?.signature===signature)requestId=pendingRequest.current.id;else{requestId=crypto.randomUUID();pendingRequest.current={signature,id:requestId}}}
  const action={id:requestId,type,payload}
  const fail=(e:unknown)=>{const message=e instanceof Error?e.message:'Save failed';if(!quiet)setError(message);return e}
  const before=statesRef.current[client]||newState()
  if(localMode){
   try{const updated=applyAction(before,action,'Local bookkeeper');localStorage.setItem(key(client),JSON.stringify(updated));show(client,updated);pendingRequest.current=null}catch(e){throw fail(e)}
   return
  }
  // Same rules as the server, so most mistakes are caught here instantly.
  let optimistic:BookState
  try{optimistic=applyAction(before,action,'You')}catch(e){throw fail(e)}
  const list=queued.current[client]||=[]
  if(!list.length)base.current[client]=before
  list.push(action);show(client,optimistic);setBusy(true)
  const run=chain.current.then(async()=>{
   const server=base.current[client]||before
   const response=await request({companyId:client,revision:server.revision,action})
   base.current[client]=response.state
  })
  chain.current=run.catch(()=>{})
  try{await run;if(pendingRequest.current?.id===requestId)pendingRequest.current=null}
  catch(e){throw fail(e)}
  finally{
   queued.current[client]=(queued.current[client]||[]).filter(x=>x!==action)
   // Show the server's state plus anything still waiting. A failed action simply drops out.
   let shown=base.current[client]||before
   for(const next of queued.current[client])try{shown=applyAction(shown,next,'You')}catch{/* will fail on the server too */}
   show(client,shown)
   if(!Object.values(queued.current).some(q=>q.length))setBusy(false)
  }
 }
 const createClient=async(input:NewClientInput)=>{
  const name=input.name.trim().replace(/\s+/g,' ')
  if(name.length<2)throw Error('Enter the company name.')
  if(clients.some(c=>c.name.toLowerCase()===name.toLowerCase()))throw Error('A client with this name already exists.')
  setBusy(true);setError('')
  try{
   if(localMode){
    const card=clientCard(`local-${crypto.randomUUID().slice(0,8)}`,name,input.currency,input.taxRegime,clients.length)
    const saved=[...localClients(),card];localStorage.setItem(localClientsKey,JSON.stringify(saved))
    setClients(list=>[...list,card]);setStates(old=>({...old,[card.id]:newState()}));pick(card.id);return card.id
   }
   const {created}=await request({create:{name,currency:input.currency,taxRegime:input.taxRegime}})
   const data=await request()
   setClients(data.clients);setStates(Object.fromEntries(Object.entries(data.states).map(([id,value])=>[id,{...newState(),...(value as BookState)}])));pick(created)
   return created as string
  }catch(e){const message=e instanceof Error?e.message:'Could not create the client.';setError(message);throw e}finally{setBusy(false)}
 }
 /** Keeps the client's name (switcher, list) the same as the company name in Client setup. */
 const renameClient=async(id:string,input:string)=>{
  const name=input.trim().replace(/\s+/g,' ')
  if(name.length<2||name.length>120)throw Error('Enter a company name (2 to 120 characters).')
  if(clients.some(c=>c.id!==id&&c.name.toLowerCase()===name.toLowerCase()))throw Error('Another client already has this name.')
  if(localMode)localStorage.setItem(localClientsKey,JSON.stringify(localClients().map(c=>c.id===id?{...c,name}:c)))
  else await request({rename:{companyId:id,name}})
  setClients(list=>list.map(c=>c.id===id?{...c,name}:c))
 }
 return <Context.Provider value={{createClient,renameClient,clients,activeClientId,setActiveClientId:pick,state,act,error,busy,ready}}>{children}</Context.Provider>
}
export function useBookkeeping(){const value=useContext(Context);if(!value)throw Error('BookkeepingProvider is required');return value}
