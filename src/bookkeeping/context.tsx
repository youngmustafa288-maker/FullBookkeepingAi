import {createContext,useContext,useEffect,useState,useRef,type ReactNode} from 'react'
import {applyAction,newState,type BookState} from './engine.mjs'
import {supabase} from '../lib/supabase'
import {clients as exampleClients} from '../data/mockData'
import type {Client} from '../types'
export const localMode=import.meta.env.VITE_BOOKKEEPING_MODE==='local' || (typeof window!=='undefined' && localStorage.getItem('bookai-mode')==='local')
const key=(id:string)=>`bookai-v2:${id}`
const localClientsKey='bookai-local-clients'
const colors=['#1f2de6','#e8a33d','#0b0c0e','#d9442f','#2f9e6f','#7a5af8']
export function clientCard(id:string,name:string,currency:string,taxRegime:'SST'|'Exempt',i:number):Client{
 return {id,name,shortName:name.split(' ').filter(Boolean).map(v=>v[0]).join('').slice(0,2).toUpperCase()||'CO',color:colors[i%colors.length],status:'attention',currency,taxRegime,entityNumber:''}
}
function localClients():Client[]{try{return JSON.parse(localStorage.getItem(localClientsKey)||'[]')}catch{return []}}
function load(id:string):BookState { try { const text=localStorage.getItem(key(id));if(text){const value=JSON.parse(text);if(value.version===1)return {...newState(),...value}} }catch{/* Keep an invalid saved file intact; start an empty in-memory workspace. */}return newState() }
async function request(body?:unknown) {
 const {data:{session}}=await supabase.auth.getSession();if(!session)throw Error('Sign in before accessing company records.')
 const response=await fetch('/api/bookkeeping',{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`},...(body?{body:JSON.stringify(body)}:{})});
 const text=await response.text();
 let data:any;
 try{data=JSON.parse(text)}catch{throw Error(response.ok?'Invalid response from server.':`Server error (${response.status}): ${text.slice(0,120)}`)}
 if(!response.ok)throw Error(data.error||'Could not save records.');
 return data
}
export interface NewClientInput{name:string;currency:string;taxRegime:'SST'|'Exempt'}
interface Value {createClient:(input:NewClientInput)=>Promise<string>;clients:Client[];activeClientId:string;setActiveClientId:(id:string)=>void;state:BookState;act:(type:string,payload:Record<string,unknown>,requestId?:string,quiet?:boolean)=>Promise<void>;error:string;busy:boolean;ready:boolean}
const Context=createContext<Value|null>(null)
export function BookkeepingProvider({children}:{children:ReactNode}) {
 const [clients,setClients]=useState<Client[]>(localMode?[...exampleClients.map(c=>({...c,status:'attention' as const})),...localClients()]:[])
 const [activeClientId,setActive]=useState(localMode?exampleClients[0].id:'')
 const [states,setStates]=useState<Record<string,BookState>>(()=>localMode?Object.fromEntries([...exampleClients,...localClients()].map(c=>[c.id,load(c.id)])):{})
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[ready,setReady]=useState(localMode)
 useEffect(()=>{if(localMode)return;let active=true;const refresh=async()=>{try{const data=await request();if(active){setClients(data.clients);setStates(Object.fromEntries(Object.entries(data.states).map(([id,value])=>[id,{...newState(),...(value as BookState)}])));setActive(old=>old||data.clients[0]?.id||'');setError('');setReady(true)}}catch(e){if(active){setError(e instanceof Error?e.message:'Connection failed');setReady(true)}}};void refresh();let userId:string|null|undefined;void supabase.auth.getSession().then(({data})=>{userId=data.session?.user.id??null});const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{const next=session?.user.id??null;if(event==='SIGNED_OUT'){userId=null;setClients([]);setStates({});setActive('');setReady(true);return}if(event!=='SIGNED_IN'||next===userId)return;userId=next;setReady(false);setClients([]);setStates({});setActive('');setTimeout(()=>void refresh(),0)});return()=>{active=false;subscription.unsubscribe()}},[])
 const state=states[activeClientId]||newState()
 const statesRef=useRef(states);statesRef.current=states
 const saving=useRef(false),pendingRequest=useRef<{signature:string;id:string}|null>(null)
 const act=async(type:string,payload:Record<string,unknown>,requestId?:string,quiet=false)=>{
  if(saving.current)throw Error('Wait for the current save to finish.');saving.current=true;setBusy(true);setError('');const signature=JSON.stringify({activeClientId,type,payload});if(!requestId){if(pendingRequest.current?.signature===signature)requestId=pendingRequest.current.id;else{requestId=crypto.randomUUID();pendingRequest.current={signature,id:requestId}}}
  try {const action={id:requestId,type,payload};let updated:BookState
   if(localMode){updated=applyAction(statesRef.current[activeClientId]||newState(),action,'Local bookkeeper');localStorage.setItem(key(activeClientId),JSON.stringify(updated))}
   else {const response=await request({companyId:activeClientId,revision:(statesRef.current[activeClientId]||newState()).revision,action});updated=response.state}
   statesRef.current={...statesRef.current,[activeClientId]:updated};setStates(statesRef.current);pendingRequest.current=null
  }catch(e){const message=e instanceof Error?e.message:'Save failed';if(!quiet)setError(message);throw e}finally{saving.current=false;setBusy(false)}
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
    setClients(list=>[...list,card]);setStates(old=>({...old,[card.id]:newState()}));setActive(card.id);return card.id
   }
   const {created}=await request({create:{name,currency:input.currency,taxRegime:input.taxRegime}})
   const data=await request()
   setClients(data.clients);setStates(Object.fromEntries(Object.entries(data.states).map(([id,value])=>[id,{...newState(),...(value as BookState)}])));setActive(created)
   return created as string
  }catch(e){const message=e instanceof Error?e.message:'Could not create the client.';setError(message);throw e}finally{setBusy(false)}
 }
 return <Context.Provider value={{createClient,clients,activeClientId,setActiveClientId:setActive,state,act,error,busy,ready}}>{children}</Context.Provider>
}
export function useBookkeeping(){const value=useContext(Context);if(!value)throw Error('BookkeepingProvider is required');return value}
