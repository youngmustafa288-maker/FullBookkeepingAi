import {csvGrid} from '../bookkeeping/opening.mjs'

/** Reads lists exported from accounting software (chart of accounts, suppliers, customers, tax codes). */
export type ListKind='gl'|'suppliers'|'customers'|'tax'
export const listKinds:{id:ListKind;label:string;how:string}[]=[
 {id:'gl',label:'Chart of accounts',how:'GL codes with name and type'},
 {id:'suppliers',label:'Supplier list',how:'Creditor codes and names'},
 {id:'customers',label:'Customer list',how:'Debtor codes and names'},
 {id:'tax',label:'Tax codes',how:'Optional · SST codes and rates'},
]

const cell=(v:unknown):string=>{
 if(v==null)return ''
 if(v instanceof Date)return v.toISOString().slice(0,10)
 if(typeof v==='object'){
  const o=v as Record<string,unknown>
  if('result' in o)return cell(o.result)
  if('richText' in o)return (o.richText as {text:string}[]).map(t=>t.text).join('')
  if('text' in o)return String(o.text)
  return ''
 }
 return String(v).trim()
}

export async function readGrid(file:File):Promise<string[][]>{
 if(!file.size||file.size>5_000_000)throw Error('Choose a CSV or Excel file under 5 MB.')
 const ext=file.name.toLowerCase().split('.').pop()
 const bytes=await file.arrayBuffer()
 if(ext==='csv'||ext==='txt')return csvGrid(new TextDecoder().decode(bytes)).filter(r=>r.some(c=>c.trim()))
 if(ext!=='xlsx')throw Error('Use CSV or Excel (.xlsx). Old .xls files: open and save as .xlsx first.')
 const ExcelJS=(await import('exceljs')).default
 const book=new ExcelJS.Workbook()
 await book.xlsx.load(new Uint8Array(bytes) as unknown as Parameters<typeof book.xlsx.load>[0])
 const sheet=book.worksheets[0];if(!sheet)throw Error('The workbook is empty.')
 const grid:string[][]=[]
 sheet.eachRow(row=>{const cells:string[]=[];for(let c=1;c<=Math.min(30,row.cellCount);c++)cells.push(cell(row.getCell(c).value));if(cells.some(Boolean))grid.push(cells)})
 return grid.slice(0,5000)
}

/** Finds the header row and the code / name / type / rate columns. */
export function guessColumns(grid:string[][]){
 const headerAt=Math.max(0,grid.slice(0,10).findIndex(r=>r.some(c=>/code|account|name|description/i.test(c))))
 const head=(grid[headerAt]||[]).map(h=>h.toLowerCase())
 const find=(re:RegExp,not?:RegExp)=>head.findIndex(h=>re.test(h)&&!(not&&not.test(h)))
 let code=find(/code|acc(ount)?\s*no|^no\.?$|^id$/,/tax|parent|currency/)
 let name=find(/name|description|title|company/,/short|code/)
 if(code<0)code=0
 if(name<0||name===code)name=code===0?1:0
 return {headerAt,code,name,type:find(/type|class|category|group/),rate:find(/rate|%/)}
}

const typeWords:[RegExp,string][]=[[/asset|bank|cash|receivable|debtor|inventory|stock|prepaid|deposit|equipment/i,'Asset'],[/liabilit|payable|creditor|accrued|loan|tax|sst|gst|deferred/i,'Liability'],[/equity|capital|retained|reserve|drawing/i,'Equity'],[/revenue|income|sales|turnover/i,'Revenue'],[/expense|cost|purchase|cogs|depreciation|charges|salar/i,'Expense']]
/** Plain GL type from the software's type text, or from the account name if no type column. */
export function glType(typeText:string,name:string){
 for(const [re,t] of typeWords)if(re.test(typeText))return t
 for(const [re,t] of typeWords)if(re.test(name))return t
 return 'Expense'
}

export function rowsFrom(grid:string[][],cols:ReturnType<typeof guessColumns>){
 return grid.slice(cols.headerAt+1).map(r=>({code:(r[cols.code]||'').trim(),name:(r[cols.name]||'').trim(),type:cols.type>=0?(r[cols.type]||'').trim():'',rate:cols.rate>=0?(r[cols.rate]||'').trim():''})).filter(r=>r.code&&r.name&&!/^total/i.test(r.code))
}

const esc=(s:string)=>s.replace(/\|/g,'/')
export function glTable(rows:{code:string;name:string;type:string}[]){
 return ['| Code | Name | Type | Active |','|---|---|---|---|',...rows.map(r=>`| ${esc(r.code)} | ${esc(r.name)} | ${glType(r.type,r.name)} | yes |`)].join('\n')
}
export function partyTable(rows:{code:string;name:string}[]){
 return ['| Code | Name |','|---|---|',...rows.map(r=>`| ${esc(r.code)} | ${esc(r.name)} |`)].join('\n')
}
export function taxTable(rows:{code:string;name:string;rate:string}[]){
 return ['| Code | Description | Rate |','|---|---|---|',...rows.map(r=>`| ${esc(r.code)} | ${esc(r.name)} | ${esc(r.rate)} |`)].join('\n')
}

/** Key accounts the AI needs. `tag` spots the software's own account type (AutoCount, SQL Account); `strong` is a sure name match; `re` is a loose one. */
export const keyAccounts=[
 {id:'bank',label:'Main bank account',question:'Which is the main bank account?',tag:/\bbank\b/i,strong:/bank/i,re:/bank|current account|maybank|cimb|public bank|rhb|hong leong|ambank/i,type:'Asset',required:true},
 {id:'debtors',label:'Trade debtors',question:'Which account holds what customers owe?',tag:/debtor|receivable/i,strong:/trade (debtors?|receivables?)|accounts? receivable|debtors? control/i,re:/debtor|receivable/i,type:'Asset',required:true},
 {id:'creditors',label:'Trade creditors',question:'Which account holds what you owe suppliers?',tag:/creditor|payable/i,strong:/trade (creditors?|payables?)|accounts? payable|creditors? control/i,re:/creditor|payable/i,type:'Liability',required:true},
 {id:'sales',label:'Sales',question:'Which is the main sales account?',tag:/^sales$/i,strong:/^(sales|revenue|turnover)$/i,re:/^sales|revenue/i,type:'Revenue',required:true},
 {id:'purchases',label:'Purchases',question:'Which is the main purchases account?',tag:/^purchases?$|cost of (sales|goods)/i,strong:/^(purchases?|cost of (sales|goods sold))$/i,re:/^purchase|cost of (sales|goods)/i,type:'Expense',required:true},
 {id:'sst',label:'SST payable',question:'Which account is SST payable?',tag:null,strong:/\bsst\b|service tax|sales tax/i,re:/sst|service tax|sales tax|gst/i,type:'Liability',required:false},
 {id:'charges',label:'Bank charges',question:'Which account is bank charges?',tag:null,strong:/bank (charges?|fees?)/i,re:/bank charge|bank fee/i,type:'Expense',required:false},
 {id:'claims',label:'Staff claims payable',question:'Which account holds staff claims?',tag:null,strong:/(staff|employee) claims?|claims? payable/i,re:/claim|accrued|other payable/i,type:'Liability',required:false},
] as const
export type KeyQuestion={id:string;label:string;question:string;options:{code:string;name:string}[]}
/** Picks key accounts from a chart. Sure picks are saved; a real choice becomes a question. Optional ones are only taken on a sure match. */
export function pickKeyAccounts(rows:{code:string;name:string;type:string}[]){
 const chart=rows.map(r=>({code:r.code,name:r.name,raw:r.type||'',type:glType(r.type||'',r.name)}))
 const picks:Record<string,string>={},asks:KeyQuestion[]=[]
 const opt=(list:typeof chart)=>list.map(a=>({code:a.code,name:a.name}))
 for(const k of keyAccounts){
  const ofType=chart.filter(a=>a.type===k.type)
  let hits=k.tag?ofType.filter(a=>k.tag.test(a.raw)):[]
  if(hits.length>1){const sure=hits.filter(a=>k.strong.test(a.name));if(sure.length)hits=sure}
  if(!hits.length)hits=ofType.filter(a=>k.strong.test(a.name))
  if(hits.length===1){picks[k.id]=hits[0].code;continue}
  if(!k.required)continue
  if(hits.length>1){asks.push({id:k.id,label:k.label,question:k.question,options:opt(hits)});continue}
  const loose=ofType.filter(a=>k.re.test(a.name))
  if(loose.length===1){picks[k.id]=loose[0].code;continue}
  asks.push({id:k.id,label:k.label,question:loose.length?k.question:`No ${k.label.toLowerCase()} account found. Which one should AI use?`,options:opt(loose.length?loose:ofType.length?ofType:chart)})
 }
 return {picks,asks}
}
/** "Bank - Maybank current" → "Bank - Maybank": the label bank statements are linked by. */
export function bankLabel(name:string){
 return name.replace(/\s*[-–]\s*(current|savings|business).*$/i,'').replace(/\b(current|savings)\s+account\b/i,'').trim()||name
}
export function readKeyAccounts(text:string){
 const out:Record<string,string>={}
 for(const k of keyAccounts){const m=text.match(new RegExp(`^-\\s*${k.label}:\\s*([^\\s(]+)`,'mi'));if(m)out[k.id]=m[1]}
 return out
}
export function keyAccountsBody(map:Record<string,string>){
 return ['AI uses these for the standard sides of an entry.','',...keyAccounts.filter(k=>map[k.id]).map(k=>`- ${k.label}: ${map[k.id]}`)].join('\n')
}
