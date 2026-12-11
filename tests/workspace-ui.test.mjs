import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdir,readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {join,resolve} from 'node:path'
import {build} from 'esbuild'
import {JSDOM} from 'jsdom'
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {Simulate} from 'react-dom/test-utils'

test('inbox: upload → AI proposal → correct and approve → files, export, setup, reports and audit',async()=>{
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost'})
 for(const name of ['window','document','HTMLElement','HTMLInputElement','FileReader','File','Blob','Event','MouseEvent','localStorage'])Object.defineProperty(globalThis,name,{value:dom.window[name],configurable:true,writable:true})
 Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true})
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;dom.window.HTMLElement.prototype.scrollIntoView=function(){}
 await mkdir('node_modules/.cache/bookai',{recursive:true})
 const outfile=resolve('node_modules/.cache/bookai/ui-test.mjs')
 await build({stdin:{contents:"export {default as App} from './src/App';export {AuthProvider} from './src/context/AuthContext';export {supabase} from './src/lib/supabase'",resolveDir:process.cwd(),loader:'tsx'},outfile,bundle:true,jsx:'automatic',platform:'node',format:'esm',packages:'external',define:{'import.meta.env':JSON.stringify({VITE_BOOKKEEPING_MODE:'local'})},logLevel:'silent',plugins:[{name:'raw',setup(b){b.onResolve({filter:/\?raw$/},a=>({path:join(a.resolveDir,a.path.replace(/\?raw$/,'')),namespace:'raw'}));b.onLoad({filter:/.*/,namespace:'raw'},async a=>({contents:await readFile(a.path,'utf8'),loader:'text'}))}}]})
 const {App,AuthProvider,supabase}=await import(pathToFileURL(outfile).href+'?test='+Date.now())
 supabase.auth.getSession=async()=>({data:{session:{access_token:'test-token',user:{id:'test-user',email:'reviewer@example.test'}}},error:null})
 supabase.auth.onAuthStateChange=()=>({data:{subscription:{unsubscribe(){}}}})
 const originalFetch=globalThis.fetch;const calls=[]
 globalThis.fetch=async(url,options)=>{calls.push(String(url));const body=JSON.parse(options.body);if(String(url).endsWith('/api/ocr'))return Response.json({data:{reference:'P100',total:1000},evidence:'Test invoice source',filename:'invoice.pdf',mimeType:'application/pdf'});if(String(url).endsWith('/api/process'))return Response.json({model_used:'test-model',confidence:.95,result:{message:'Prepared a supplier invoice for review.',confidence:.95,extracted_fields:{reference:'P100',party:'Supplier',amount:'1000.00',date:'2026-11-01',currency:'MYR'},warnings:[],missing_evidence:[],blocked:false,actions:[{type:'document',payload:{kind:'purchase-invoice',reference:'P100',party:'Supplier',amount:'1000.00',date:'2026-11-01',currency:'MYR'}}]}});if(String(url).endsWith('/api/generate-config'))return Response.json({message:'Here is the supported chart draft.',markdown:'# Chart of accounts\n- 6100: Office expenses',configs:{glCodes:'# Chart of accounts\n- 6100: Office expenses'},questions:[],saved:false});throw Error('Unexpected network request: '+url)}
 const root=createRoot(document.getElementById('root'));const flush=()=>act(async()=>{await new Promise(r=>setTimeout(r,40))})
 const button=(text,exact=true)=>{const found=[...document.querySelectorAll('button')].find(b=>exact?b.textContent.trim()===text:b.textContent.includes(text));assert.ok(found,'Button missing: '+text);return found}
 const click=async b=>{await act(async()=>b.dispatchEvent(new MouseEvent('click',{bubbles:true})));await flush()}
 try{
  await act(async()=>root.render(React.createElement(AuthProvider,null,React.createElement(App))));await flush()
  assert.ok(document.querySelector('.ui-drop'),'Inbox drop zone is the home screen')
  assert.ok(!document.querySelector('aside'),'No side panels')
  assert.ok(!/\.md\b/.test(document.body.textContent),'Internal md files are never shown')
  assert.ok(button('Export to your accounting system',false))
  const input=document.querySelector('input[type=file]');Object.defineProperty(input,'files',{value:[new File(['invoice text'],'invoice.pdf',{type:'application/pdf'})],configurable:true})
  await act(async()=>input.dispatchEvent(new Event('change',{bubbles:true})));for(let i=0;i<5;i++)await flush()
  let state=JSON.parse(localStorage.getItem('bookai-v2:suria'));assert.equal(state.documents.length,0);assert.equal(state.cases.length,1)
  await click(button('Ready to approve',false))
  const row=[...document.querySelectorAll('.ui-item__row')].find(b=>b.textContent.includes('Supplier'));if(row.getAttribute('aria-expanded')!=='true')await click(row)
  await click(button('Change'))
  assert.ok(document.querySelector('[role=dialog]'))
  const reference=document.querySelector('input[aria-label=reference]');await act(async()=>Simulate.change(reference,{target:{value:'P100-CORRECTED'}}))
  await click([...document.querySelector('[role=dialog]').querySelectorAll('button')].find(b=>b.textContent.trim()==='Approve'))
  state=JSON.parse(localStorage.getItem('bookai-v2:suria'));assert.equal(state.documents.length,1);assert.equal(state.documents[0].reference,'P100-CORRECTED');assert.equal(state.documents[0].status,'approved')
  await click(button('Files'));assert.ok(document.body.textContent.includes('2026-11-01_Supplier_P100-CORRECTED'),'Files are renamed date_party_reference')
  await click(button('Export'));assert.ok(button('Xero',false))
  await click(button('Client setup'));assert.ok(document.body.textContent.includes('Chart of accounts'));assert.ok(document.body.textContent.includes('Key accounts'))
  await click(button('Month-end'));assert.ok(document.body.textContent.includes('Recurring entries'))
  await click(button('Bank recon'));assert.ok(button('Upload statement',false))
  await click(document.querySelector('[aria-label="Account and more"]'));await click(button('Reports'));assert.ok(document.body.textContent.includes('General Ledger'))
  await click(document.querySelector('[aria-label="Account and more"]'));await click(button('Audit log'));assert.ok(document.body.textContent.includes('approve-case'))
  assert.ok(calls.includes('/api/ocr'));assert.ok(calls.includes('/api/process'))
 }finally{await act(async()=>root.unmount());await supabase.auth.dispose();globalThis.fetch=originalFetch;dom.window.close();globalThis.IS_REACT_ACT_ENVIRONMENT=false}
})
