import {useEffect,useRef,useState,type ReactNode} from 'react'
import {Check,ChevronDown,Compass,LogOut,Plus,Search} from 'lucide-react'
import {localMode,useBookkeeping} from '../bookkeeping/context'
import {useApp} from '../context/AppContext'
import {useAuth} from '../context/AuthContext'
import type {PageId} from '../types'
import {AiButton} from './AiButton'
import {NewClient} from './NewClient'
import {GlobalDrop} from './GlobalDrop'

const nav:Array<{id:PageId;label:string}>=[
 {id:'inbox',label:'Inbox'},
 {id:'files',label:'Files'},
 {id:'bank',label:'Bank recon'},
 {id:'month-end',label:'Month-end'},
 {id:'export',label:'Export'},
 {id:'setup',label:'Client setup'},
 {id:'rules',label:'Rules'},
]

export function Shell({page,setPage,onSignOut,onGuide,children}:{page:PageId;setPage:(page:PageId)=>void;onSignOut:()=>void;onGuide?:()=>void;children:ReactNode}){
 // On phones the tabs scroll sideways: keep the open tab in view.
 const navRef=useRef<HTMLElement>(null)
 useEffect(()=>{navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({block:'nearest',inline:'center'})},[page])
 const {clients,activeClientId,setActiveClientId,reviews}=useApp()
 const book=useBookkeeping()
 const {user}=useAuth()
 const [clientOpen,setClientOpen]=useState(false),[moreOpen,setMoreOpen]=useState(false),[query,setQuery]=useState(''),[adding,setAdding]=useState(false)
 const menuRef=useRef<HTMLDivElement>(null)
 const client=clients.find(c=>c.id===activeClientId)??clients[0]
 const pending=reviews.filter(r=>r.clientId===activeClientId).length
 const name=user?.user_metadata?.full_name||user?.email||'Bookkeeper'
 const initials=String(name).split(/[\s@.]/).filter(Boolean).map((w:string)=>w[0]).join('').slice(0,2).toUpperCase()
 useEffect(()=>{
  const close=(e:MouseEvent)=>{if(menuRef.current&&!menuRef.current.contains(e.target as Node)){setClientOpen(false);setMoreOpen(false)}}
  document.addEventListener('mousedown',close);return()=>document.removeEventListener('mousedown',close)
 },[])
 const go=(id:PageId)=>{setPage(id);setMoreOpen(false);window.scrollTo({top:0})}
 return <div className="ui-app">
  <header className="ui-top ui-rise">
   <button className="ui-brand" onClick={()=>go('inbox')} aria-label="BookAI home"><span className="ui-brand__mark"><i/></span>bookai</button>
   <nav ref={navRef} className="ui-nav" aria-label="Main">
    {nav.map(item=><button key={item.id} className={page===item.id?'active':''} aria-current={page===item.id?'page':undefined} onClick={()=>go(item.id)}>{item.label}{item.id==='inbox'&&pending>0&&<em>{pending}</em>}{item.id==='rules'&&(book.state.ruleSuggestions?.length||0)>0&&<em title="Rules suggested by AI">{book.state.ruleSuggestions!.length}</em>}</button>)}
   </nav>
   <div className="ui-top__right" ref={menuRef}>
    <button className="ui-chip-btn" onClick={()=>{setClientOpen(o=>!o);setMoreOpen(false)}} aria-haspopup="menu" aria-expanded={clientOpen}>
     <span className="ui-avatar" style={{background:client.color}}>{client.shortName}</span>{client.name}<ChevronDown size={14}/>
    </button>
    <button className="ui-chip-btn" onClick={()=>{setMoreOpen(o=>!o);setClientOpen(false)}} aria-label="Account and more" aria-haspopup="menu" aria-expanded={moreOpen}>
     <span className="ui-avatar" style={{background:'#0b0c0e'}}>{initials||'BK'}</span>
    </button>
    {clientOpen&&<div className="ui-menu ui-rise" role="menu">
     <div className="ui-composer" style={{marginBottom:6}}><Search size={15}/><input autoFocus placeholder="Find a client" value={query} onChange={e=>setQuery(e.target.value)} aria-label="Find a client"/></div>
     {clients.filter(c=>c.name.toLowerCase().includes(query.toLowerCase())).map(c=><button key={c.id} role="menuitem" className={c.id===activeClientId?'active':''} onClick={()=>{setActiveClientId(c.id);setClientOpen(false);setQuery('')}}>
      <span className="ui-avatar" style={{background:c.color}}>{c.shortName}</span><span style={{flex:1}}>{c.name}</span>{c.id===activeClientId&&<Check size={15}/>}
     </button>)}
     <hr/>
     <button role="menuitem" className="ui-menu__add" onClick={()=>{setAdding(true);setClientOpen(false);setQuery('')}}><Plus size={16}/>New client</button>
    </div>}
    {moreOpen&&<div className="ui-menu ui-rise" role="menu">
     <div style={{padding:'8px 12px 10px',fontSize:13}}><strong style={{display:'block',fontWeight:500}}>{name}</strong><span className="ui-muted">{localMode?'Local demo · this browser only':'Signed in'}</span></div>
     <hr/>
     {onGuide&&<button role="menuitem" onClick={()=>{setMoreOpen(false);onGuide()}}><Compass size={16}/>Setup guide</button>}
     <button role="menuitem" onClick={onSignOut}><LogOut size={16}/>Sign out</button>
    </div>}
   </div>
  </header>
  {book.error&&<div className="ui-alert" role="alert" style={{maxWidth:1120,margin:'0 auto',width:'100%'}}>{book.error}</div>}
  <main className={`ui-main ${['reports','audit'].includes(page)?'ui-main--wide ui-legacy':''}`}>{children}</main>
  <AiButton/>
  <GlobalDrop page={page} setPage={setPage}/>
  {adding&&<NewClient onClose={()=>setAdding(false)} onCreated={()=>{setAdding(false);setPage('setup')}}/>}
 </div>
}
