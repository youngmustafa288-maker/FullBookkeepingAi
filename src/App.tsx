import { useEffect, useState } from 'react'
import {BookkeepingProvider,useBookkeeping,localMode} from './bookkeeping/context'
import { AppProvider } from './context/AppContext'
import { useAuth } from './context/AuthContext'
import { AuthPage } from './pages/AuthPage'
import { Shell } from './components/Shell'
import { Reports } from './pages/Reports'
import { AuditLog } from './pages/AuditLog'
import { Inbox } from './pages/Inbox'
import { Files } from './pages/Files'
import { BankRecon } from './pages/BankRecon'
import { MonthEnd } from './pages/MonthEnd'
import { ExportPage } from './pages/Export'
import { ClientSetup } from './pages/ClientSetup'
import { Rules } from './pages/Rules'
import { ProcessorProvider } from './context/ProcessorContext'
import { NewClient } from './components/NewClient'
import { Onboarding } from './components/Onboarding'
import { setupProgress } from './lib/setupProgress'
import { supabase } from './lib/supabase'
import type { PageId } from './types'
import { Loader2 } from 'lucide-react'

const pages:PageId[]=['inbox','files','bank','month-end','export','setup','rules','reports','audit']

function BookAIApp() {
  const { user, loading, signOut } = useAuth()
  const book=useBookkeeping()
  const [page, setPageState] = useState<PageId>(()=>{const h=window.location.hash.slice(1);return (pages.includes(h as PageId)?h:'inbox') as PageId})
  const setPage=(p:PageId)=>{setPageState(p);if(window.location.hash!==`#${p}`)window.history.replaceState(null,'',`#${p}`)}
  // First-login guide. Decided once per login, so it does not vanish when the checklist turns green halfway.
  const guideKey=`bookai-onboarded:${user?.id||'local'}`
  const [guide,setGuide]=useState<boolean|null>(null),[guideStep,setGuideStep]=useState(0),[guideAsked,setGuideAsked]=useState(false)
  useEffect(()=>{setGuide(null);setGuideStep(0)},[user?.id])
  useEffect(()=>{
   // Still on the welcome screen: decide again when clients finish loading (e.g. right after sign-in).
   if(guideAsked||(guide!==null&&!(guide&&guideStep===0))||!book.ready||(!localMode&&!user))return
   let seen=Boolean(user?.user_metadata?.onboarded)
   try{seen=seen||localStorage.getItem(guideKey)==='1'}catch{/* private mode */}
   // Existing users whose client is already set up are not shown the guide.
   const setUp=book.clients.length>0&&setupProgress(book.state.contexts).ready
   setGuide(!seen&&!setUp)
  },[guide,guideStep,guideAsked,book.ready,user,book.clients.length,book.state])
  const finishGuide=(p:PageId)=>{
   try{localStorage.setItem(guideKey,'1')}catch{/* private mode */}
   if(!localMode&&user&&!user.user_metadata?.onboarded)void supabase.auth.updateUser({data:{onboarded:true}}).catch(()=>{})
   setGuide(false);setGuideAsked(false);setPage(p);window.scrollTo({top:0})
  }
  const openGuide=()=>{setGuideAsked(true);setGuideStep(0);setGuide(true)}

  if (!localMode && loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: '#eef0f3' }}>
        <Loader2 size={32} className="spin" style={{ color: '#1f2de6' }} />
      </div>
    )
  }

  if (!localMode && !user) {
    return <AuthPage />
  }

  if(!book.ready)return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: '#eef0f3' }}><Loader2 size={32} className="spin" style={{ color: '#1f2de6' }} /></div>

  if(guide){
    const ob=<Onboarding step={guideStep} setStep={n=>{setGuideStep(n);window.scrollTo({top:0})}} onFinish={finishGuide}/>
    return book.clients.length?<ProcessorProvider key={book.activeClientId}>{ob}</ProcessorProvider>:ob
  }

  if(!book.clients.length) {
    return <div className="ui-center"><div className="ui-auth">
      <div className="ui-auth__brand"><i/>bookai</div>
      <div><h1 className="ui-h1">Add your first client</h1><p className="ui-hint">{book.error||'Each client gets its own inbox, files and export settings.'}</p></div>
      <NewClient inline onCreated={()=>setPage('setup')}/>
    </div></div>
  }

  const renderPage = () => {
    switch (page) {
      case 'files': return <Files />
      case 'bank': return <BankRecon navigate={setPage} />
      case 'month-end': return <MonthEnd navigate={setPage} />
      case 'export': return <ExportPage navigate={setPage} />
      case 'setup': return <ClientSetup navigate={setPage} />
      case 'rules': return <Rules />
      case 'reports': return <Reports />
      case 'audit': return <AuditLog />
      default: return <Inbox navigate={setPage} />
    }
  }

  return <ProcessorProvider key={book.activeClientId}><Shell page={page} setPage={setPage} onSignOut={signOut} onGuide={openGuide}>{renderPage()}</Shell></ProcessorProvider>
}

export default function App() {
  return <BookkeepingProvider><AppProvider><BookAIApp /></AppProvider></BookkeepingProvider>
}
