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
import { ProcessorProvider } from './context/ProcessorContext'
import type { PageId } from './types'
import { Loader2 } from 'lucide-react'

function BookAIApp() {
  const { user, loading, signOut } = useAuth()
  const book=useBookkeeping()
  const [page, setPage] = useState<PageId>('inbox')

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
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: '#eef0f3', padding: 20 }}>
        <div className="panel" style={{ padding: 32, maxWidth: 540, width: '100%', background: '#fff', borderRadius: 8, boxShadow: '0 4px 12px rgba(0,0,0,0.06)' }}>
          <h2 style={{ fontSize: 22, color: '#1f2de6', marginBottom: 12 }}>Company records unavailable</h2>
          <p style={{ color: '#555', marginBottom: 20, lineHeight: 1.5 }}>
            {book.error || "No company is currently assigned to your account in Supabase."}
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button 
              className="btn btn--primary" 
              style={{ background: '#173b37', color: '#fff', padding: '10px 18px', borderRadius: 6, border: 'none', cursor: 'pointer', fontWeight: 600 }}
              onClick={() => window.location.reload()}
            >
              Retry Connection
            </button>
            <button 
              className="btn btn--secondary" 
              style={{ background: '#e5eee9', color: '#1f2de6', padding: '10px 18px', borderRadius: 6, border: '1px solid #c2dbd1', cursor: 'pointer', fontWeight: 600 }}
              onClick={() => {
                localStorage.setItem('bookai-mode', 'local')
                window.location.reload()
              }}
            >
              Load Sample Malaysian Companies
            </button>
          </div>
        </div>
      </div>
    )
  }

  const renderPage = () => {
    switch (page) {
      case 'files': return <Files />
      case 'bank': return <BankRecon navigate={setPage} />
      case 'month-end': return <MonthEnd navigate={setPage} />
      case 'export': return <ExportPage navigate={setPage} />
      case 'setup': return <ClientSetup />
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
