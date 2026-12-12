/**
 * Live AI test on the sample pack (public/samples). Runs every document through the real OCR + AI,
 * the same way the Inbox does (one after another, each one seeing the cards before it), then:
 *  - uploads one file twice to check the duplicate catch
 *  - answers each question with the answer sheet's result, to check the answer and the suggested rule
 *  - compares every proposal with the answer sheet and writes ai-pack-report.md
 * Needs OPENROUTER_API_KEY. Costs a little credit. Run: npx tsx scripts/ai-pack-test.ts
 */
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readdirSync,readFileSync,writeFileSync,appendFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import ExcelJS from 'exceljs'
import {runProcess} from '../server/process-core.js'
import {sourceText} from '../server/source-text.js'
import {newState,applyAction} from '../src/bookkeeping/engine.mjs'
import {csvGrid} from '../src/bookkeeping/opening.mjs'
import {guessColumns,rowsFrom,glTable,partyTable,taxTable,pickKeyAccounts,keyAccountsBody} from '../src/lib/listImport.js'
import {writeSection,writeRules,readRules} from '../src/lib/clientSettings.js'
import {findDuplicate} from '../src/lib/duplicates.js'

if(!process.env.OPENROUTER_API_KEY){console.error('Set OPENROUTER_API_KEY first.');process.exit(1)}
const only=Number(process.env.PACK_LIMIT||0)
const dir=mkdtempSync(join(tmpdir(),'pack-'))
execFileSync('unzip',['-q','-o','public/samples/ABC-Company-Oct-2026-sample-pack.zip','-d',dir])
const root=join(dir,'ABC-Company-Oct-2026')
const list=(sub:string)=>readdirSync(join(root,sub)).map(f=>join(root,sub,f))
const rows=(file:string)=>{const grid=csvGrid(readFileSync(file,'utf8'));return rowsFrom(grid,guessColumns(grid))}

// ---- Client setup, as Client setup saves it ----
const setup=(name:string)=>list('1-Client-setup').find(f=>f.includes(name))!
const chart=rows(setup('Chart of Accounts'))
// Sales and purchases have several accounts each, so Client setup asks; these are the answers a bookkeeper gives.
const picks={...pickKeyAccounts(chart).picks,sales:'4100-00',purchases:'5100-00'}
let state:any=newState()
state.contexts={
 profile:'# ABC Company Sdn Bhd\n- `company`: ABC Company Sdn Bhd\n- `sst_registered`: no\n- `accounting_software`: autocount',
 glCodes:writeSection(`# Chart of accounts\n\n${glTable(chart)}`,'Key accounts',keyAccountsBody(picks)),
 vendors:writeSection(writeSection('','Suppliers',partyTable(rows(setup('Supplier')))),'Customers',partyTable(rows(setup('Customer')))),
 policies:writeSection('','Tax codes',taxTable(rows(setup('Tax Codes')))),
}
let seq=0
function apply(type:string,payload:any,id=`t${++seq}`){state=applyAction(state,{type,payload,id} as any,'Tester');return id}

// ---- Answer sheet ----
type Line={code:string;debit:number;credit:number}
type Expect={ref:string;party:string;type:string;amount:number;lines:Line[];note:string}
const sheet=new ExcelJS.Workbook();await sheet.xlsx.readFile(list('4-Answer-sheet')[0])
const val=(c:any)=>c?.result??c?.text??c??''
const expected:Expect[]=[]
sheet.getWorksheet('Documents')!.eachRow((r,i)=>{
 if(i===1)return
 const v=(r.values as any[]).slice(1).map(val)
 if(v[1]){expected.push({ref:String(v[1]),party:String(v[2]),type:String(v[3]),amount:Number(v[4]),lines:[],note:String(v[9]||'')})}
 const e=expected[expected.length-1];if(e&&v[5])e.lines.push({code:String(v[5]),debit:Number(v[7]||0),credit:Number(v[8]||0)})
})
console.log(`Setup: ${chart.length} accounts, key accounts ${JSON.stringify(picks)}, ${expected.length} documents in the answer sheet`)
const norm=(s:unknown)=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'')

// ---- Run ----
const report:string[]=[]
let ocrCache:Record<string,string>={}
async function read(file:string){
 if(ocrCache[file])return ocrCache[file]
 const b64=readFileSync(file).toString('base64'),mime=file.endsWith('.pdf')?'application/pdf':'image/jpeg'
 return ocrCache[file]=await sourceText(b64,mime,file.split('/').pop()!)
}
function stage(result:any,file:string,text:string,hash:string,replaces=''){
 const id=`case-${createHash('md5').update(file+Math.random()).digest('hex').slice(0,8)}`
 const dup=findDuplicate(state,result,replaces,hash)
 apply('stage-case',{workflow:'purchase-expenses',message:result.message,actions:result.actions||[],fields:{...(result.extracted_fields||{}),sourceText:text.slice(0,4000),...(hash?{fileHash:hash}:{})},warnings:result.warnings||[],missing:result.missing_evidence||[],blocked:Boolean(result.blocked),confidence:typeof result.confidence==='number'?Math.round(result.confidence*100):null,evidence:`evidence://test/${file.split('/').pop()}`,filename:file.split('/').pop(),mimeType:'image/jpeg'},id)
 const c=state.cases.find((k:any)=>k.id===id)
 if(replaces){try{apply('reject-case',{caseId:replaces,reason:'Replaced after your answer.'})}catch{/* gone */}}
 if(dup){apply('reject-case',{caseId:c.id,reason:`Duplicate: ${dup}.`});return {c,dup}}
 return {c,dup:''}
}
const journalOf=(result:any):Line[]=>{
 const j=(result.actions||[]).find((a:any)=>a.type==='journal')
 return (j?.payload?.lines||[]).map((l:any)=>({code:String(l.code),debit:Number(l.debit||0),credit:Number(l.credit||0)}))
}
const sameEntry=(a:Line[],b:Line[])=>{
 const side=(ls:Line[],k:'debit'|'credit')=>ls.filter(l=>l[k]>0).map(l=>l.code).sort().join(',')
 return a.length>0&&side(a,'debit')===side(b,'debit')&&side(a,'credit')===side(b,'credit')
}
const asks=(r:any)=>Boolean(r.blocked)||/\?/.test(String(r.message||''))
const short=(s:string,n=110)=>String(s||'').replace(/\s+/g,' ').slice(0,n)

const docs=list('2-Documents').sort()
const run=only?docs.slice(0,only):docs
const results:{file:string;exp?:Expect;r:any;dup:string;answer?:{text:string;r:any;rule:string}}[]=[]
for(const file of run){
 const name=file.split('/').pop()!
 try{
  const text=await read(file),hash=createHash('sha256').update(readFileSync(file)).digest('hex')
  const {result:r}=await runProcess('auto',state,{filename:name,extracted:{rawText:text},evidence:`evidence://test/${name}`},[]) as any
  const {c,dup}=stage(r,file,text,hash)
  const doc=(r.actions||[]).find((a:any)=>a.type==='document')?.payload
  const exp=expected.find(e=>norm(name).includes(norm(e.ref)))
  const row:{file:string;exp?:Expect;r:any;dup:string;answer?:{text:string;r:any;rule:string}}={file:name,exp,r,dup}
  // Answer the question with the answer sheet's result, as a bookkeeper would.
  if(!dup&&asks(r)&&exp){
   const bank=exp.lines.some(l=>l.code==='1010-00'&&l.credit>0)
   const opts:string[]=r.answer_options||[]
   const text2=(bank?opts.find(o=>/bank|company/i.test(o)):undefined)||(bank?'Company paid from bank (1010-00).':`${exp.note} Use: ${exp.lines.map(l=>`${l.debit?'Dr':'Cr'} ${l.code}`).join(' · ')}`)
   const {result:a}=await runProcess('auto',state,{answer:text2,answering_case:{id:c.id,question:r.message,party:doc?.party,reference:doc?.reference,actions:r.actions,evidence:c.evidence,filename:name,mimeType:'image/jpeg',userNote:'',sourceText:text.slice(0,4000),thread:[{from:'ai',text:r.message},{from:'you',text:text2}]}},[]) as any
   stage(a,file,text,hash,c.id)
   const rule=String(a.learned_rule||'').trim()
   if(rule)state.contexts.policies=writeRules(state.contexts.policies,[...readRules(state.contexts.policies),rule])
   row.answer={text:text2,r:a,rule}
  }
  results.push(row)
  console.log(`${dup?'DUP ':asks(r)?'ASK ':'OK  '} ${name} → ${doc?.kind||'-'} ${doc?.amount||''} ${short(r.message,80)}`)
 }catch(e){console.log(`FAIL ${name}: ${(e as Error).message}`);results.push({file:name,r:{message:`FAILED: ${(e as Error).message}`},dup:''})}
}
// Same file twice must be caught by code.
const again=run.find(f=>f.includes('POS-1006'))||run[0]
try{
 const text=await read(again),hash=createHash('sha256').update(readFileSync(again)).digest('hex')
 const {result:r}=await runProcess('auto',state,{filename:again.split('/').pop(),extracted:{rawText:text}},[]) as any
 const {dup}=stage(r,again,text,hash)
 report.push(`**Same file uploaded twice** (${again.split('/').pop()}): ${dup?`caught ✓ (${dup})`:'NOT caught ✗'}`,'')
}catch(e){report.push(`**Same file uploaded twice**: test failed (${(e as Error).message})`,'')}

// ---- Report ----
let ok=0,wrongAsk=0,missedAsk=0,falseDup=0
const lines=['| File | Result | Amount | Entry | Asked | Notes |','|---|---|---|---|---|---|']
for(const x of results){
 const final=x.answer?.r||x.r,doc=(final.actions||[]).find((a:any)=>a.type==='document')?.payload
 const amountOk=x.exp?Math.abs(Number(doc?.amount||0)-x.exp.amount)<0.005:null
 const entryOk=x.exp?sameEntry(journalOf(final),x.exp.lines):null
 const shouldAsk=x.exp?/should ask|ask about/i.test(x.exp.note):false
 if(x.dup)falseDup++
 if(asks(x.r)&&!shouldAsk)wrongAsk++
 if(!asks(x.r)&&shouldAsk)missedAsk++
 if(amountOk&&entryOk)ok++
 const notes=[x.dup?`rejected as duplicate: ${x.dup}`:'',asks(x.r)?`Q: ${short(String(x.r.message).split('\n').filter(l=>/\?/.test(l)).join(' '),140)}`:'',x.answer?`A: ${short(x.answer.text,60)} → rule: ${x.answer.rule||'(none)'}`:'',x.exp&&!entryOk?`expected ${x.exp.lines.map(l=>`${l.debit?'Dr':'Cr'} ${l.code}`).join(' ')}, got ${journalOf(final).map(l=>`${l.debit?'Dr':'Cr'} ${l.code}`).join(' ')||'no entry'}`:''].filter(Boolean).join('<br>')
 lines.push(`| ${x.file.replace(/\.jpg$/,'')} | ${doc?.kind||'—'} | ${amountOk===null?'?':amountOk?'✓':`✗ ${doc?.amount||'-'}`} | ${entryOk===null?'?':entryOk?'✓':'✗'} | ${asks(x.r)?(shouldAsk?'yes ✓':'yes'):(shouldAsk?'no ✗':'no')} | ${notes.replace(/\|/g,'/')} |`)
}
const out=[`# Sample pack AI test · ${new Date().toISOString().slice(0,16)}`,'',`Model: ${process.env.BOOKKEEPING_MODEL||'deepseek/deepseek-v4-flash'} · OCR: ${process.env.OCR_MODEL||'default'}`,'',
 `- Right amount and entry (after answers): **${ok}/${results.length}**`,`- Asked when the answer sheet doesn't expect a question: **${wrongAsk}** (receipts paid by card can be fair questions before the bank statement is in)`,`- Missed an expected question: **${missedAsk}**`,`- Wrongly rejected as duplicate: **${falseDup}**`,'',...report,...lines].join('\n')
writeFileSync('ai-pack-report.md',out)
if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,out)
console.log('\n'+out)
