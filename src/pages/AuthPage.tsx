import {useState} from 'react'
import {useAuth} from '../context/AuthContext'
import {Loader2} from 'lucide-react'
import {AuthBackdrop} from '../components/AuthBackdrop'

export function AuthPage(){
 const {signIn,signUp}=useAuth()
 const [isSignUp,setIsSignUp]=useState(false)
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[fullName,setFullName]=useState('')
 const [error,setError]=useState<string|null>(null),[loading,setLoading]=useState(false),[signUpSuccess,setSignUpSuccess]=useState(false)

 const handleSubmit=async(e:React.FormEvent)=>{
  e.preventDefault();setError(null);setLoading(true)
  if(isSignUp){
   if(password.length<6){setError('Password must be at least 6 characters.');setLoading(false);return}
   const {error}=await signUp(email,password,fullName)
   if(error)setError(error);else setSignUpSuccess(true)
  }else{
   const {error}=await signIn(email,password)
   if(error)setError(error)
  }
  setLoading(false)
 }

 return <div className="ui-center ui-center--auth"><AuthBackdrop/><div className="ui-auth">
  <div className="ui-auth__brand"><i/>bookai</div>
  {signUpSuccess?<div className="ui-card">
   <h1 className="ui-h2">Check your email</h1>
   <p className="ui-hint">We sent a link to <strong>{email}</strong>. Open it to activate your account, then sign in.</p>
   <button className="ui-btn ui-btn--dark" onClick={()=>{setIsSignUp(false);setSignUpSuccess(false)}}>Back to sign in</button>
  </div>:<>
   <div><h1 className="ui-h1">{isSignUp?'Create account':'Welcome back'}</h1><p className="ui-hint">AI reads your documents. You export to your accounting system.</p></div>
   <form className="ui-card" onSubmit={handleSubmit}>
    {error&&<div className="ui-alert" role="alert">{error}</div>}
    {isSignUp&&<label className="ui-field">Full name<input className="ui-input" value={fullName} onChange={e=>setFullName(e.target.value)} placeholder="Your name" autoComplete="name" required/></label>}
    <label className="ui-field">Email<input className="ui-input" type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@company.com" autoComplete="email" required/></label>
    <label className="ui-field">Password<input className="ui-input" type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder={isSignUp?'At least 6 characters':'Your password'} autoComplete={isSignUp?'new-password':'current-password'} required/></label>
    <button type="submit" className="ui-btn ui-btn--primary ui-btn--lg" disabled={loading}>{loading&&<Loader2 size={18} className="spin"/>}{isSignUp?'Create account':'Sign in'}</button>
   </form>
   <p className="ui-hint" style={{textAlign:'center'}}>{isSignUp?'Already have an account? ':'New here? '}<button type="button" className="ui-link" onClick={()=>{setIsSignUp(!isSignUp);setError(null)}}>{isSignUp?'Sign in':'Create an account'}</button></p>
  </>}
 </div></div>
}
