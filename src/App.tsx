import { useState } from 'react'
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
import type { PageId } from './types'
import { Loader2 } from 'lucide-react'

const pages:PageId[]=['inbox','files','bank','month-end','export','setup','rules','reports','audit']

function BookAIApp() {
  const { user, loading, signOut } = useAuth()
  const book=useBookkeeping()
  const [page, setPageState] = useState<PageId>(()=>{const h=window.location.hash.slice(1);return (pages.includes(h as PageId)?h:'inbox') as PageId})
  const setPage=(p:PageId)=>{setPageState(p);if(window.location.hash!==`#${p}`)window.history.replaceState(null,'',`#${p}`)}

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

  return <ProcessorProvider key={book.activeClientId}><Shell page={page} setPage={setPage} onSignOut={signOut}>{renderPage()}</Shell></ProcessorProvider>
}

export default function App() {
  return <BookkeepingProvider><AppProvider><BookAIApp /></AppProvider></BookkeepingProvider>
}
